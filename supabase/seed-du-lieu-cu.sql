-- Số liệu cũ từ app Sổ Nhập Hàng (bản trên Claude), chép ngày 20/12/2026.
-- Chạy file này 1 lần, SAU khi đã chạy schema.sql.
insert into public.products (id, name, unit, sale_price, created_at)
values ('mwp6dv7u81lmnw8lpusa', 'Kem vc', 'lọ', 0, 1796145965058)
on conflict (id) do nothing;

-- Lần nhập 02/12/2026 chưa chọn NPP: vào app, mục Nhập hàng, chọn NPP cho lần nhập này.
insert into public.imports (id, date, supplier_id, lines, freight, extra, extra_note, paid_now, note, created_at)
values ('vhrun2nhzgk980id2nkq', '2026-12-02', '', '[{"productId":"mwp6dv7u81lmnw8lpusa","qty":200,"price":18500}]', 35000, 0, '', 0, '', 1796145997001)
on conflict (id) do nothing;

insert into public.receipts (id, date, source, amount, note, created_at)
values ('0al6780dl1nk5muj4usf', '2026-12-02', '', 10000000, '', 1796146376316)
on conflict (id) do nothing;
