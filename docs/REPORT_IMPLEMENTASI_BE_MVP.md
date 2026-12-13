# Laporan Implementasi Backend (BE) Penyelarasan MVP

Dokumen ini merupakan laporan penyelesaian atas seluruh 11 item kekurangan Backend pada `docs/REPORT_BE_DAN_REFACTOR.md` agar seluruh fitur sistem **Marching Pose** sesuai Dokumen Spesifikasi MVP dapat terintegrasi penuh dengan Frontend (`FE`).

---

## 1. Ringkasan Eksekutif & Informasi Deployment

- **Status Penyelesaian:** 11 / 11 item selesai dan diverifikasi di produksi.
- **Repository Backend:** `https://github.com/Marching-pose/BE` (branch `main`, commit `cd49928`)
- **Production Base URL:** `https://marching-pose-be.vercel.app/api/v1`
- **API Explorer (Dashboard Pengujian):** `https://marching-pose-be.vercel.app/docs`
- **Postman Collection JSON:** `https://marching-pose-be.vercel.app/docs/collection.json`
- **Status Deployment Vercel:** `READY` (`dpl_8at2KeSrcNNM4NXungwp73R8wVVs`, region `sin1`)

---

## 2. Matriks Penyelesaian 11 Item Gap FE

| No | Prioritas | Kebutuhan dari Report FE | Status | Ringkasan Implementasi BE | File Utama |
| :--- | :--- | :--- | :--- | :--- | :--- |
| 1 | Tinggi | Upload & field foto profil (`avatar_url`) | Selesai | Kolom `avatar_url` dikembalikan di `/auth/register`, `/auth/login`, `GET/PATCH /auth/me`, ditambah endpoint upload file `POST /api/v1/auth/me/avatar` ke Supabase Storage. | `src/modules/auth/auth.routes.js`, `src/modules/auth/auth.controller.js`, `src/utils/imageUpload.js` |
| 2 | Tinggi | Data asli `/store-info` + `email`, `maps_url`, `latitude`, `longitude` | Selesai | Seluruh placeholder `[TODO]` diganti data workshop Yogyakarta Ibu Nur Herwiyanti beserta koordinat peta dan email. | `src/knowledge/store-info.json`, `src/modules/store/store.service.js` |
| 3 | Tinggi | `image_url` pada 13 produk & upload gambar produk admin | Selesai | Seluruh 13 produk di-seed dengan `image_url`, plus endpoint baru `POST /api/v1/admin/products/:id/image`. | `scripts/seedData.js`, `scripts/seed.js`, `src/modules/products/admin.products.routes.js` |
| 4 | Tinggi | Seed testimoni, field foto/role/tanggal, & CRUD Admin | Selesai | Kolom `author_role`, `image_url`, `event_date` ditambahkan, 6 testimoni di-seed ke DB, serta endpoint CRUD `/api/v1/admin/testimonials` dan upload foto `POST /api/v1/admin/testimonials/:id/image`. | `supabase/migrations/003_mvp_enhancements.sql`, `src/modules/testimonials/admin.testimonials.routes.js` |
| 5 | Sedang | Endpoint notifikasi pesanan masuk persisten (`/admin/notifications`) | Selesai | Tabel `admin_notifications` dibuat dengan auto-insert tiap order pelanggan/repeat order + endpoint list & tandai dibaca. | `src/modules/notifications/*`, `src/modules/orders/orders.service.js` |
| 6 | Sedang | Ringkasan `items[]` pada `GET /orders` | Selesai | `GET /api/v1/orders` dan `GET /api/v1/admin/orders` kini menyertakan array `items[]` melalui agregasi SQL tanpa query N+1. | `src/modules/orders/orders.service.js`, `src/modules/orders/admin.orders.service.js` |
| 7 | Sedang | Riwayat timestamp status (`status_logs`) di detail order | Selesai | Tabel `order_status_logs` mencatat pembuatan order & setiap transisi status admin, lalu dikembalikan pada `GET /orders/:id` dan `GET /admin/orders/:id`. | `supabase/migrations/003_mvp_enhancements.sql`, `src/modules/orders/orderStatus.js` |
| 8 | Sedang | Eksplisitkan `institution_name` di template WhatsApp | Selesai | Generator pesan WA menampilkan baris `*Pemesan / Instansi:*` serta menerima `institution_name` opsional pada guest preview & pembuatan order. | `src/utils/whatsapp.js`, `src/modules/orders/orders.schema.js` |
| 9 | Sedang | Dukungan penuh edit spesifikasi `items[]` di `PATCH /admin/orders/:id` | Selesai | Logika `updateAdminOrder` sudah mendukung penggantian `items[]` saat status `menunggu_dp` atau `dalam_produksi`; contoh payload dilengkapi di Postman collection. | `src/modules/orders/admin.orders.service.js`, `docs/postman_collection.json` |
| 10 | Rendah | Simpan `province` pada profil pelanggan | Selesai | Kolom `users.province` ditambahkan dan didukung pada `/auth/register`, `/auth/login`, `GET/PATCH /auth/me`, serta CRUD `/admin/customers`. | `supabase/migrations/003_mvp_enhancements.sql`, `src/modules/auth/auth.service.js`, `src/modules/customers/customers.service.js` |
| 11 | Rendah | Endpoint ringkasan akun pelanggan (`GET /orders/summary`) | Selesai | Agregasi seluruh pesanan pelanggan lintas paginasi (`total_orders`, `active_orders`, `completed_orders`, `total_spent`, `total_paid`, `unpaid_balance`). | `src/modules/orders/orders.routes.js`, `src/modules/orders/orders.controller.js`, `src/modules/orders/orders.service.js` |

---

## 3. Rincian Kontrak API Baru & Diperbarui (Untuk Integrasi FE)

Seluruh endpoint di bawah menggunakan prefix `/api/v1` dan membungkus response dengan format standar `{ success, message, data, meta? }`.

### 3.1 Auth & Profil Pelanggan (`avatar_url`, upload avatar, `province`)

#### `POST /api/v1/auth/me/avatar`
- **Auth:** Bearer token (customer atau admin).
- **Content-Type:** `multipart/form-data` dengan field file `avatar` (menerima juga `file` atau `image`), batas upload maksimal 4 MB. Di API Explorer (`/docs`) dan Postman collection sudah tersedia input file beserta pratinjau gambar.
- **Validasi & Penyimpanan:** Magic bytes diverifikasi sebagai `image/jpeg`, `image/png`, atau `image/webp`. File diunggah ke Supabase Storage bucket publik (`SUPABASE_STORAGE_BUCKET`, default `marching-pose-media` yang otomatis dibuat jika belum ada), lalu URL publiknya disimpan ke `users.avatar_url`.
- **Response `200 OK`:** Mengembalikan `{ "user": { "id", "name", "email", "phone_wa", "institution_name", "address", "province", "role", "avatar_url" } }`.

#### `POST /api/v1/auth/register`, `POST /api/v1/auth/login`, `GET /api/v1/auth/me`, `PATCH /api/v1/auth/me`
- Field `province` (`string | null`, maksimal 100 karakter) kini diterima saat register/update profil dan selalu dikembalikan di objek `user`.
- Field `avatar_url` pada `PATCH /api/v1/auth/me` menerima URL `http(s)`, path relatif diawali `/`, atau `""`/`null` untuk menghapus avatar.

### 3.2 Informasi Toko (`GET /api/v1/store-info`)
- **Auth:** Publik.
- **Response `200 OK` (12 field, bebas `[TODO]`):**
```json
{
  "name": "Marching Pose - Drumband & Kostum Yogyakarta",
  "tagline": "Pengadaan alat musik drumband dan seragam marching band sejak 2005",
  "description": "Workshop dan konveksi spesialis pengadaan alat musik drumband...",
  "address": "Jl. Ringroad Selatan No. 88, Panggungharjo, Sewon, Bantul, Daerah Istimewa Yogyakarta 55188",
  "operating_hours": "Senin - Minggu: 08.00 - 20.00 WIB",
  "email": "info@marchingpose.com",
  "maps_url": "https://maps.app.goo.gl/M7oR3MT5PMLJx563A",
  "latitude": -7.839832,
  "longitude": 110.364741,
  "whatsapp_number": "6285117120061",
  "payment_info": "Mendukung pembayaran DP 50% atau pelunasan penuh...",
  "order_flow": ["...", "...", "..."]
}
```

### 3.3 Katalog Produk & Upload Gambar Produk
- `GET /api/v1/products` dan `GET /api/v1/products/:id` kini mengembalikan `image_url` terisi pada seluruh 13 produk seed.
- **`POST /api/v1/admin/products/:id/image`** (Auth: `admin`):
  - Mengirim file foto melalui `multipart/form-data` dengan field file `image` (atau `file`), maksimal 4 MB.
  - Validasi magic bytes JPG/PNG/WebP, diunggah langsung ke Supabase Storage (`products/`), dan URL publiknya disimpan ke `products.image_url`.
  - **Response `200 OK`:** Detail produk terbaru lengkap dengan `image_url` baru.

### 3.4 Testimoni Publik & CRUD Testimoni Admin
- **`GET /api/v1/testimonials?limit=6`** (Auth: Publik):
  - Mengembalikan array testimoni dengan field: `id`, `author_name`, `author_role`, `institution_name`, `rating`, `content`, `image_url`, `event_date`, `created_at`.
- **Endpoint Admin Testimoni** (Auth: `admin`, prefix `/api/v1/admin/testimonials`):
  - `GET /api/v1/admin/testimonials?q=&is_published=&page=1&limit=10`
  - `POST /api/v1/admin/testimonials` (wajib `author_name` dan `content`; opsional `customer_id`, `author_role`, `institution_name`, `rating` 1..5, `image_url`, `event_date`, `is_published`)
  - `PUT /api/v1/admin/testimonials/:id` dan `PATCH /api/v1/admin/testimonials/:id`
  - `POST /api/v1/admin/testimonials/:id/image` (`multipart/form-data` field `image`, unggah foto dokumentasi testimoni ke Supabase Storage folder `testimonials/`)
  - `DELETE /api/v1/admin/testimonials/:id`

### 3.5 Notifikasi Pesanan Masuk Admin (`/api/v1/admin/notifications`)
- **Auth:** `admin`.
- **`GET /api/v1/admin/notifications?unread_only=false&page=1&limit=20`**
  - Mengembalikan daftar notifikasi terurut (`is_read ASC, created_at DESC`) lengkap dengan detail ringkas pesanan (`order_code`, `order_status`, `payment_status`, `estimated_total`, `final_total`, `recipient_name`) serta `meta.unread_count`.
- **`PATCH /api/v1/admin/notifications/:id/read`**
  - Menandai satu notifikasi sebagai sudah dibaca (`is_read: true`, mengisi `read_at`).
- **`PATCH /api/v1/admin/notifications/read-all`**
  - Menandai semua notifikasi belum dibaca menjadi dibaca dan mengembalikan `{ "updated_count": number }`.

### 3.6 Pesanan Pelanggan, Detail Status Logs, & Template WhatsApp
- **`GET /api/v1/orders/summary`** (Auth: `customer`):
```json
{
  "total_orders": 5,
  "active_orders": 2,
  "completed_orders": 2,
  "cancelled_orders": 1,
  "orders_by_status": {
    "menunggu_dp": 1,
    "dalam_produksi": 1,
    "siap_kirim": 0,
    "selesai": 2,
    "dibatalkan": 1
  },
  "total_spent": 15000000,
  "total_paid": 10000000,
  "unpaid_balance": 5000000
}
```
- **`GET /api/v1/orders`** dan **`GET /api/v1/admin/orders`**:
  - Setiap item pesanan kini menyertakan `items` (array item berisi `id`, `product_id`, `product_name_snapshot`, `category_name_snapshot`, `quantity`, `material_spec`, `size_spec`, `unit_price_snapshot`, `subtotal_snapshot`).
- **`GET /api/v1/orders/:id`** dan **`GET /api/v1/admin/orders/:id`**:
  - Menyertakan array `status_logs` terurut kronologis (`id`, `from_status`, `to_status`, `note`, `created_at`).
- **`POST /api/v1/whatsapp/preview`** dan **`POST /api/v1/orders`**:
  - Menerima field opsional `institution_name` (jika akun login belum memiliki `institution_name` atau pada mode pratinjau tamu).
  - Baris pengirim pada teks WA berformat `*Pemesan / Instansi:* <nama> (<instansi>)`.
- **`PATCH /api/v1/admin/orders/:id`**:
  - Dapat memperbarui `items[]`, `final_total`, `recipient_name`, `recipient_phone`, `shipping_address`, `shipping_province`, `payment_scheme`, dan `admin_notes` selama `order_status` masih `menunggu_dp` atau `dalam_produksi`.

---

## 4. Perubahan Skema Database & Seed

1. **Migrasi `supabase/migrations/003_mvp_enhancements.sql`:**
   - `users`: tambah kolom `province varchar(100)`.
   - `testimonials`: tambah kolom `author_role varchar(120)`, `image_url text`, `event_date varchar(60)`.
   - Tabel baru `order_status_logs`: `id`, `order_id` (FK -> `orders.id` `ON DELETE CASCADE`), `from_status`, `to_status`, `note`, `changed_by_user_id` (FK -> `users.id` `ON DELETE SET NULL`), `created_at`, index `order_status_logs_order_idx`, RLS aktif, serta backfill otomatis untuk seluruh pesanan yang sudah ada.
   - Tabel baru `admin_notifications`: `id`, `order_id` (FK -> `orders.id` `ON DELETE CASCADE`), `type`, `title`, `message`, `is_read`, `read_at`, `created_at`, index `admin_notifications_unread_idx` dan `admin_notifications_order_idx`, RLS aktif, serta backfill notifikasi `new_order` untuk pesanan berstatus `menunggu_dp`.
2. **Migration Runner:** `npm run migrate` (`scripts/migrate.js`) untuk mengeksekusi file migrasi secara transaksional.
3. **Seed Idempoten (`scripts/seed.js` & `scripts/seedData.js`):**
   - Backfill `image_url` produk yang masih `NULL` tanpa menimpa gambar custom yang sudah diunggah admin.
   - Backfill `province` pelanggan contoh yang masih `NULL`.
   - Seed 6 data `SEED_TESTIMONIALS` secara idempoten.

---

## 5. Panduan Tindak Lanjut untuk Tim FE & Opsional Storage

1. **Penyesuaian di `FE_MARCHINGPOSE`:**
   - Tambahkan wrapper `authApi.uploadAvatar`, `ordersApi.getSummary`, `adminApi.uploadProductImage`, `adminApi.uploadTestimonialImage`, `adminApi.getNotifications`, `adminApi.markNotificationRead`, `adminApi.markAllNotificationsRead`, serta CRUD `adminApi.*Testimonials` pada `src/services/api.js`.
   - Untuk ketiga endpoint upload foto (`/auth/me/avatar`, `/admin/products/:id/image`, `/admin/testimonials/:id/image`), kirim `FormData` dengan file dari `<input type="file" />` (jangan set header `Content-Type` secara manual agar boundary multipart otomatis terbentuk).
   - Perbarui `mapBackendTestimonial` di `src/utils/mappers.js` untuk membaca `t.author_role`, `t.image_url`, dan `t.event_date` langsung dari BE.
   - Hubungkan input `province` dan upload avatar pada `ProfilePage` ke `PATCH /auth/me` dan `POST /auth/me/avatar`.
   - Hubungkan `CustomerOverview` ke `GET /orders/summary`, `OrderTrackingPage` ke `status_logs`, `WorkshopLocation` ke koordinat `GET /store-info`, dan `AdminDashboard` ke `/admin/notifications`.
2. **Konfigurasi Wajib Supabase Storage (Lokal `.env` & Vercel):**
   - Isi `SUPABASE_URL` (contoh: `https://tlngrdnysdwqmkytzbiq.supabase.co`) dan `SUPABASE_SECRET_KEY` (atau `SUPABASE_SERVICE_ROLE_KEY`) dari Supabase Dashboard menu **Connect -> Server**, serta opsional `SUPABASE_STORAGE_BUCKET` (default `marching-pose-media`).
   - Bucket publik akan dibuat otomatis saat upload pertama kali apabila belum tersedia di Supabase Storage. Tanpa dua env tersebut, endpoint upload akan mengembalikan `503 SERVICE_UNAVAILABLE`.

---

## 6. Hasil Verifikasi & Pengujian

- **ESLint (`npm run lint`):** Lulus dengan exit code `0` (tanpa error maupun warning).
- **Automated Test (`npm test`):** 22 file tes dan 147 tes lulus (menggunakan mock database `pool` pada test suite), termasuk suite baru `tests/integration/mvp.enhancements.test.js` dan pengujian batas payload global 100 KB di `tests/integration/security.test.js`.
- **Database Supabase Live:**
  - `npm run migrate` berhasil mengeksekusi `003_mvp_enhancements.sql` (dijalankan ulang setelah seed untuk memastikan backfill status log dan notifikasi mencakup seluruh data).
  - `npm run seed` selesai dengan hasil `{"admin_created":0,"categories_created":0,"products_created":0,"customers_created":0,"orders_created":19,"orders_skipped":161,"testimonials_created":6,"chatbot_logs_created":0}`.
- **Smoke Test Endpoint Produksi Vercel (`dpl_8at2KeSrcNNM4NXungwp73R8wVVs`, `READY`):**
  - `GET https://marching-pose-be.vercel.app/api/v1/store-info` -> `200 OK` (12 field aktif, bebas `[TODO]`).
  - `GET https://marching-pose-be.vercel.app/api/v1/testimonials` -> `200 OK` (6 testimoni beserta `author_role`, `image_url`, `event_date`).
  - `GET https://marching-pose-be.vercel.app/api/v1/products?limit=20` -> `200 OK` (seluruh 13 produk mengembalikan `image_url` non-null).
  - `GET https://marching-pose-be.vercel.app/docs/collection.json` -> `200 OK` (Postman collection terbaru terbaca lengkap).
