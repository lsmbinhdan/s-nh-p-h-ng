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
