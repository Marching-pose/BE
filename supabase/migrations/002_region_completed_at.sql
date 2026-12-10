-- =====================================================================
-- 002_region_completed_at.sql
-- Kebutuhan sales_context chatbot owner (layanan GenAI):
--   * omzet_per_wilayah_bulan_ini -> orders.shipping_province
--   * selesai_bulan_ini           -> orders.completed_at
-- Aman dijalankan setelah 001 (baik 001 baru dijalankan maupun sudah lama).
-- =====================================================================
alter table public.orders add column if not exists shipping_province varchar(100);
alter table public.orders add column if not exists completed_at timestamptz;

create index if not exists orders_completed_at_idx      on public.orders (completed_at);
create index if not exists orders_shipping_province_idx on public.orders (shipping_province);

comment on column public.orders.shipping_province is 'Provinsi tujuan (dipilih di formulir); dasar pengelompokan wilayah laporan';
comment on column public.orders.completed_at is 'Diisi saat order_status berubah menjadi selesai';

-- Backfill untuk data lama
update public.orders set completed_at = updated_at
where order_status = 'selesai' and completed_at is null;
