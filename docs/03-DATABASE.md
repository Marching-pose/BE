# 03 — Database (Supabase PostgreSQL)

Sumber: `MarchingPose.sql` + ERD dbdiagram. Migration final: `supabase/migrations/001_init.sql` (jalankan di Supabase SQL Editor).

## 1. Setup Supabase

1. Buat project baru di supabase.com (free tier). **Region: Singapore (`ap-southeast-1`)**. Simpan database password.
2. SQL Editor → jalankan `001_init.sql`, lalu `002_region_completed_at.sql`.
3. Dashboard → **Connect** → salin *Transaction pooler* connection string (port **6543**) ke `DATABASE_URL`.
4. Jangan memakai `anon`/`service_role` key di backend ini; backend hanya butuh `DATABASE_URL`.
5. (Disarankan) buat project Supabase kedua sebagai **staging/test** untuk integration test (`TEST_DATABASE_URL`).

## 2. Ringkasan tabel & relasi

```
users 1──* orders (customer_id)           users 1──* orders (confirmed_by_admin_id)
orders 1──* orders (repeated_from_order_id, self)
orders 1──* order_items                   products 1──* order_items (product_id, nullable)
categories 1──* products
orders 1──* payments                      users 1──* payments (recorded_by_admin_id)
users 1──* testimonials (nullable)        users 1──* chatbot_logs (nullable)
```

| Tabel | Fungsi | Catatan |
|---|---|---|
| `users` | Customer & admin | `role` ∈ `customer|admin`; email unik case-insensitive; `password_hash` tidak pernah dikembalikan API |
| `categories` | Kategori produk | `slug` unik, dipakai filter `?category=` |
| `products` | Katalog | `base_price` nullable (harga nego); `is_available` untuk menyembunyikan produk |
| `orders` | Header pesanan | Lihat state machine & aturan pembayaran di PRD (BR-03, BR-05) |
| `order_items` | Item pesanan | Menyimpan **snapshot** nama/kategori/harga; `product_id` nullable (item custom / produk dihapus) |
| `payments` | **Baru** — transaksi DP/pelunasan | `orders.paid_amount` = Σ `payments.amount`, dijaga di service dalam transaksi |
| `testimonials` | Testimoni landing page | Hanya `is_published = true` yang tampil publik |
| `chatbot_logs` | Riwayat chatbot (Gen AI) | Kolom tambahan: `user_id`, `actor_role`, `intent`, `intent_confidence`, `route`, `handoff`, `fallback`, `sources`, `status`, `error_code`, `latency_ms` |

## 3. Perubahan dari skema dbdiagram (dan alasannya)

| Perubahan | Alasan |
|---|---|
| Tabel `payments` | Project Plan mensyaratkan transaksi **DP maupun pelunasan** dapat dicatat, disimpan, dan ditampilkan kembali per pesanan. Satu kolom `paid_amount` tidak cukup (tidak ada riwayat/tanggal/metode) dan laporan "pemasukan" butuh tanggal bayar |
| `timestamp` → `timestamptz` | Menghindari ambiguitas zona waktu; laporan dihitung di Asia/Jakarta |
| `CHECK` constraint pada kolom enum | DB menjadi garis pertahanan terakhir bila ada bug validasi |
| `chatbot_logs` kolom tambahan | Checklist: riwayat hasil Gen AI tersimpan; butuh intent, status fallback, latensi untuk evaluasi chatbot (deliverable "evaluasi chatbot") |
| Index tambahan | Pencarian riwayat & laporan harus cepat |
| RLS aktif tanpa policy | Data API Supabase publik tidak boleh membuka data |
| `ON DELETE` eksplisit | `restrict` untuk data transaksi (pelanggan/pembayaran), `cascade` hanya untuk `order_items`, `set null` untuk referensi opsional |
| `orders.shipping_province`, `orders.completed_at` (migration 002) | Dibutuhkan `sales_context` chatbot owner: omzet per wilayah dan jumlah pesanan selesai bulan ini |

Opsional jika waktu ada: `analytics_insights` (id, key, title, payload jsonb, generated_at) untuk menyimpan hasil DS (Keputusan D5); ekstensi `pg_trgm` + index GIN untuk mempercepat `ILIKE '%…%'` (tidak perlu untuk data demo).

## 4. Nilai enumerasi

| Kolom | Nilai |
|---|---|
| `users.role` | `customer`, `admin` |
| `orders.payment_scheme` | `dp_50`, `full_payment` |
| `orders.payment_status` | `unpaid`, `dp_paid`, `paid` |
| `orders.order_status` | `menunggu_dp`, `dalam_produksi`, `siap_kirim`, `selesai`, `dibatalkan` |
| `payments.payment_type` | `dp`, `pelunasan` |
| `payments.method` | `transfer`, `tunai`, `qris`, `lainnya` (nullable) |
| `chatbot_logs.actor_role` | `guest`, `customer`, `admin` |
| `chatbot_logs.intent` | Label bebas dari layanan GenAI (contoh `tanya_produk`); tidak dibatasi CHECK |
| `chatbot_logs.route` | Nilai bebas dari layanan GenAI (contoh `rag`) atau `fallback` (dibuat backend) |
| `chatbot_logs.status` | `ok`, `fallback`, `error` |

## 5. Data dictionary singkat (untuk tim DS & AI)

| Tabel.kolom | Tipe | Arti |
|---|---|---|
| `orders.order_code` | varchar(40) | ID pesanan yang tampil ke pelanggan (`MP-YYMMDD-XXXX`) |
| `orders.estimated_total` | numeric(12,2) | Estimasi dari harga acuan sebelum nego |
| `orders.final_total` | numeric(12,2) null | Harga final kesepakatan; **dasar omzet** |
| `orders.paid_amount` | numeric(12,2) | Total uang masuk terkonfirmasi |
| `orders.created_at` | timestamptz | Waktu pesanan dibuat; dasar periode laporan |
| `orders.shipping_province` | varchar(100) null | Provinsi tujuan; dasar pengelompokan wilayah |
| `orders.completed_at` | timestamptz null | Waktu status menjadi `selesai` |
| `order_items.unit_price_snapshot` | numeric(12,2) | Harga satuan saat transaksi |
| `order_items.subtotal_snapshot` | numeric(12,2) | `unit_price × quantity` |
| `payments.paid_at` | timestamptz | Tanggal uang diterima; dasar "pemasukan diterima" |

## 6. Query referensi (laporan) — zona Asia/Jakarta

Parameter: `$1 = from (date)`, `$2 = to (date)`, inklusif.

**Ringkasan** (dua query terpisah karena basis tanggal berbeda):
```sql
-- pesanan & omzet (basis orders.created_at)
select
  count(*) filter (where order_status <> 'dibatalkan')                          as total_orders,
  coalesce(sum(final_total) filter (where order_status <> 'dibatalkan'), 0)     as omzet
from orders
where (created_at at time zone 'Asia/Jakarta')::date between $1 and $2;

-- transaksi & pemasukan (basis payments.paid_at)
select count(*) as total_transactions, coalesce(sum(amount), 0) as pemasukan_diterima
from payments
where (paid_at at time zone 'Asia/Jakarta')::date between $1 and $2;

-- piutang (posisi saat ini)
select coalesce(sum(final_total - paid_amount), 0) as piutang
from orders
where order_status <> 'dibatalkan' and final_total is not null and payment_status <> 'paid';

-- jumlah per status
select order_status, count(*) from orders
where (created_at at time zone 'Asia/Jakarta')::date between $1 and $2
group by order_status;
```

**Tren** (`interval` ∈ `day|week|month` — whitelist di kode, jangan interpolasi input mentah; gunakan nilai literal hasil mapping):
```sql
select date_trunc('month', created_at at time zone 'Asia/Jakarta')::date as period,
       count(*) as orders,
       coalesce(sum(final_total), 0) as omzet
from orders
where order_status <> 'dibatalkan'
  and (created_at at time zone 'Asia/Jakarta')::date between $1 and $2
group by 1 order by 1;
```
Pemasukan per periode dihitung dari `payments` dengan pola yang sama lalu digabung di service (full outer join pada `period`).

**Produk terlaris**:
```sql
select coalesce(oi.product_name_snapshot, 'Tanpa nama') as product_name,
       oi.category_name_snapshot as category_name,
       sum(oi.quantity) as total_quantity,
       count(distinct oi.order_id) as order_count,
       sum(oi.subtotal_snapshot) as total_value
from order_items oi
join orders o on o.id = oi.order_id
where o.order_status <> 'dibatalkan'
  and (o.created_at at time zone 'Asia/Jakarta')::date between $1 and $2
group by 1, 2
order by total_quantity desc   -- atau total_value desc (whitelist)
limit $3;
```

**Pencarian riwayat pesanan (admin)**:
```sql
select o.*, u.name as customer_name, u.institution_name
from orders o
join users u on u.id = o.customer_id
where ($1::text is null
       or o.order_code ilike '%' || $1 || '%'
       or u.name ilike '%' || $1 || '%'
       or u.institution_name ilike '%' || $1 || '%'
       or o.recipient_name ilike '%' || $1 || '%')
  and ($2::text is null or o.order_status = $2)
  and ($3::text is null or o.payment_status = $3)
order by o.created_at desc
limit $4 offset $5;
```
Escape karakter `%` dan `_` pada input pencarian sebelum dipakai di `ILIKE`.

**Update pembayaran (di dalam transaksi)**:
```sql
select id, final_total, paid_amount, order_status from orders where id = $1 for update;
insert into payments (order_id, amount, payment_type, method, paid_at, note, recorded_by_admin_id)
  values ($1,$2,$3,$4,$5,$6,$7) returning *;
update orders set
  paid_amount = (select coalesce(sum(amount),0) from payments where order_id = $1),
  payment_status = case
    when (select coalesce(sum(amount),0) from payments where order_id = $1) <= 0 then 'unpaid'
    when (select coalesce(sum(amount),0) from payments where order_id = $1) >= final_total then 'paid'
    else 'dp_paid' end
where id = $1 returning *;
```

## 7. Konsistensi data yang harus dijaga service

- `orders.paid_amount` selalu = Σ `payments.amount` (hitung ulang setelah insert/hapus pembayaran).
- `order_items.subtotal_snapshot = unit_price_snapshot × quantity`.
- `orders.final_total` (bila tidak di-override) = Σ `subtotal_snapshot`.
- Tidak ada UPDATE langsung `payment_status`/`paid_amount` dari input klien.
