-- Sổ Nhập Hàng: chạy toàn bộ file này 1 lần trong Supabase > SQL Editor > New query > Run
create extension if not exists pg_net;

-- ===== Tài khoản =====
-- role: owner = chủ app (toàn quyền), manager = quản lý (xem Đơn hàng & QC, xoá số liệu), staff = nhân viên (xem và ghi số liệu)
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  username text unique not null,
  name text not null,
  role text not null default 'staff' check (role in ('owner','manager','staff')),
  avatar text default '',
  seen_at bigint default 0,
  created_at bigint default (extract(epoch from now())*1000)::bigint
);

create or replace function public.my_role() returns text
language sql stable security definer set search_path = public as
$$ select role from public.profiles where id = auth.uid() $$;
create or replace function public.is_member() returns boolean
language sql stable security definer set search_path = public as
$$ select exists(select 1 from public.profiles where id = auth.uid()) $$;
create or replace function public.can_manage() returns boolean
language sql stable security definer set search_path = public as
$$ select coalesce(public.my_role() in ('owner','manager'), false) $$;

alter table public.profiles enable row level security;
drop policy if exists profiles_read on public.profiles;
create policy profiles_read on public.profiles for select using (public.is_member());
drop policy if exists profiles_update_self on public.profiles;
create policy profiles_update_self on public.profiles for update
  using (id = auth.uid())
  with check (id = auth.uid() and role = public.my_role() and username = (select p.username from public.profiles p where p.id = auth.uid()));
-- Tạo / xoá / đổi quyền tài khoản chỉ làm qua máy chủ app (api/users), không làm từ trình duyệt.

-- ===== Số liệu =====
create table if not exists public.products (
  id text primary key default gen_random_uuid()::text,
  name text not null, unit text default 'lọ', sale_price bigint default 0,
  stock bigint, min_stock bigint default 0,
  by uuid, created_at bigint default (extract(epoch from now())*1000)::bigint
);
create table if not exists public.suppliers (
  id text primary key default gen_random_uuid()::text,
  name text not null, phone text default '', opening_debt bigint default 0,
  by uuid, created_at bigint default (extract(epoch from now())*1000)::bigint
);
create table if not exists public.imports (
  id text primary key default gen_random_uuid()::text,
  date text not null, supplier_id text default '', lines jsonb not null default '[]',
  freight bigint default 0, extra bigint default 0, extra_note text default '', paid_now bigint default 0, note text default '',
  by uuid, created_at bigint default (extract(epoch from now())*1000)::bigint
);
create table if not exists public.payments (
  id text primary key default gen_random_uuid()::text,
  date text not null, supplier_id text not null, amount bigint not null, note text default '',
  by uuid, created_at bigint default (extract(epoch from now())*1000)::bigint
);
create table if not exists public.receipts (
  id text primary key default gen_random_uuid()::text,
  date text not null, source text default '', amount bigint not null, note text default '',
  by uuid, created_at bigint default (extract(epoch from now())*1000)::bigint
);
create table if not exists public.notifs (
  id text primary key default gen_random_uuid()::text,
  type text not null, title text not null, body text default '',
  by uuid, created_at bigint default (extract(epoch from now())*1000)::bigint
);

do $$
declare t text;
begin
  foreach t in array array['products','suppliers','imports','payments','receipts','notifs'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists %I on public.%I', t||'_read', t);
    execute format('create policy %I on public.%I for select using (public.is_member())', t||'_read', t);
    execute format('drop policy if exists %I on public.%I', t||'_insert', t);
    execute format('create policy %I on public.%I for insert with check (public.is_member() and by = auth.uid())', t||'_insert', t);
    execute format('drop policy if exists %I on public.%I', t||'_update', t);
    execute format('create policy %I on public.%I for update using (public.is_member()) with check (public.is_member())', t||'_update', t);
    execute format('drop policy if exists %I on public.%I', t||'_delete', t);
    execute format('create policy %I on public.%I for delete using (public.can_manage())', t||'_delete', t);
  end loop;
end $$;

-- Realtime: máy khác thấy ngay khi có thay đổi
do $$
declare t text;
begin
  foreach t in array array['profiles','products','suppliers','imports','payments','receipts','notifs'] loop
    begin
      execute format('alter publication supabase_realtime add table public.%I', t);
    exception when duplicate_object then null;
    end;
  end loop;
end $$;

-- ===== Thông báo đẩy =====
-- Bảng cấu hình chỉ trigger đọc được (không có policy nào => trình duyệt không đọc được)
create table if not exists public.push_config (id int primary key default 1, url text not null, secret text not null);
alter table public.push_config enable row level security;

create or replace function public.notify_push() returns trigger
language plpgsql security definer set search_path = public as $$
declare cfg record; recips text[];
begin
  select * into cfg from public.push_config where id = 1;
  if cfg is null then return new; end if;
  select coalesce(array_agg(id::text), '{}') into recips from public.profiles where id::text is distinct from (to_jsonb(new)->>'by');
  if array_length(recips, 1) is null then return new; end if;
  perform net.http_post(
    url := cfg.url,
    body := jsonb_build_object('record', to_jsonb(new), 'recipients', to_jsonb(recips)),
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-webhook-secret', cfg.secret)
  );
  return new;
end $$;

drop trigger if exists notifs_push on public.notifs;
create trigger notifs_push after insert on public.notifs for each row execute function public.notify_push();

-- ===== Quyền truy cập cho Data API (project mới của Supabase không tự cấp) =====
grant usage on schema public to anon, authenticated, service_role;
grant select, insert, update, delete on public.profiles, public.products, public.suppliers, public.imports, public.payments, public.receipts, public.notifs to authenticated, service_role;
grant all on public.push_config to service_role;
grant execute on all functions in schema public to authenticated, service_role;

-- ===== Cửa hàng Pancake (mỗi page một cửa hàng). Khoá API chỉ máy chủ đọc được =====
create table if not exists public.pancake_shops (
  id text primary key, name text not null default '', api_key text not null,
  created_at bigint not null default (extract(epoch from now()) * 1000)::bigint
);
alter table public.pancake_shops enable row level security;
revoke all on public.pancake_shops from anon, authenticated;
grant all on public.pancake_shops to service_role;

-- Bảng quy đổi sản phẩm/combo trên Pancake ra sản phẩm trong app và số lọ (để tính giá vốn, lãi lỗ).
-- Chỉ chủ app và quản lý đọc/ghi được.
create table if not exists public.item_map (
  name text primary key,
  product_id text not null default '',
  jars integer not null default 1,
  updated_at bigint not null default (extract(epoch from now()) * 1000)::bigint
);
alter table public.item_map enable row level security;
drop policy if exists item_map_all on public.item_map;
create policy item_map_all on public.item_map for all using (public.can_manage()) with check (public.can_manage());
revoke all on public.item_map from anon;
grant select, insert, update, delete on public.item_map to authenticated, service_role;
