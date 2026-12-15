# Brief Integrasi Frontend (FE) ke Backend API v1

Dokumen ini menjadi panduan praktis bagi tim Frontend (**FE**) untuk menghubungkan seluruh pembaruan Backend (**BE**) hasil penyelesaian [REPORT_BE_DAN_REFACTOR.md](file:///Users/macbookair/04_HOBBY/05_SUBMISSION%20NCHAA/BE_MARCHINGPOSE/docs/REPORT_BE_DAN_REFACTOR.md). Seluruh endpoint sudah aktif di produksi dan siap dipakai.

---

## 1. Informasi Koneksi & Dokumentasi Live

- **Production Base URL:** `https://marching-pose-be.vercel.app/api/v1`
- **API Explorer (uji langsung + form upload file):** `https://marching-pose-be.vercel.app/docs`
- **Postman Collection JSON:** `https://marching-pose-be.vercel.app/docs/collection.json`
- **Catatan Upload Foto:** Endpoint upload foto sekarang menggunakan `multipart/form-data` dan otomatis menyimpan gambar ke bucket publik Supabase Storage (`marching-pose-media`).

---

## 2. Daftar Tugas Integrasi per Bagian di FE

### 2.1 `src/services/api.js` (Tambahan Method API)
Helper `apiRequest` di FE sudah otomatis mendeteksi `body instanceof FormData` dan tidak menimpa header `Content-Type` JSON. Tambahkan method berikut:

```js
// Di dalam authApi:
uploadAvatar: (file) => {
  const formData = new FormData();
  formData.append('avatar', file);
  return apiRequest('/auth/me/avatar', { method: 'POST', body: formData });
},

// Di dalam ordersApi:
getSummary: () => apiRequest('/orders/summary'),

// Di dalam adminApi:
uploadProductImage: (id, file) => {
  const formData = new FormData();
  formData.append('image', file);
  return apiRequest(`/admin/products/${id}/image`, { method: 'POST', body: formData });
},

getNotifications: (params) => apiRequest('/admin/notifications', { params }),
markNotificationRead: (id) =>
  apiRequest(`/admin/notifications/${id}/read`, { method: 'PATCH' }),
markAllNotificationsRead: () =>
  apiRequest('/admin/notifications/read-all', { method: 'PATCH' }),

getTestimonials: (params) => apiRequest('/admin/testimonials', { params }),
createTestimonial: (data) =>
  apiRequest('/admin/testimonials', { method: 'POST', body: data }),
updateTestimonial: (id, data) =>
  apiRequest(`/admin/testimonials/${id}`, { method: 'PATCH', body: data }),
uploadTestimonialImage: (id, file) => {
  const formData = new FormData();
  formData.append('image', file);
  return apiRequest(`/admin/testimonials/${id}/image`, { method: 'POST', body: formData });
},
deleteTestimonial: (id) =>
  apiRequest(`/admin/testimonials/${id}`, { method: 'DELETE' }),
```

---

### 2.2 Autentikasi, Profil Pelanggan, & Upload Avatar (`ProfilePage`, `LoginPage`)
- **`POST /auth/register`, `POST /auth/login`, `GET /auth/me`, `PATCH /auth/me`:**
  - Objek `data.user` kini selalu menyertakan `avatar_url` (`string | null`) dan `province` (`string | null`).
  - Tambahkan input `province` pada form register dan `ProfilePage` (dikirim lewat `PATCH /auth/me`), lalu gunakan `user.province` untuk auto-fill `shipping_province` pada `OrderSummaryDrawer`.
- **`POST /auth/me/avatar`:**
  - Pasang `<input type="file" accept="image/jpeg,image/png,image/webp" />`.
  - Validasi di UI sebelum kirim: format JPG/PNG/WebP dan ukuran maksimal **4 MB**.
  - Setelah response `200 OK`, simpan ulang `res.data.user` ke state auth dan `setStoredUser(res.data.user)` agar foto profil langsung muncul di seluruh portal.

---

### 2.3 Landing Page (`WorkshopLocation`, `Catalog`, `Testimonials`)
- **Lokasi Workshop (`GET /api/v1/store-info`):**
  - Placeholder `[TODO]` sudah dihapus. Endpoint mengembalikan 12 field siap pakai: `name`, `tagline`, `description`, `address`, `operating_hours`, `email`, `maps_url`, `latitude`, `longitude`, `whatsapp_number`, `payment_info`, `order_flow`.
  - Gunakan `maps_url`, `latitude`, dan `longitude` langsung dari BE (tidak perlu menimpa lewat fallback `WORKSHOP_INFO`).
- **Katalog Produk (`GET /api/v1/products`):**
  - Seluruh 13 produk awal sudah memiliki `image_url` terisi dari BE (`https://images.unsplash.com/...`), tetap pertahankan fallback gambar di `mapBackendProduct` sebagai pengaman jika admin membuat produk baru tanpa gambar.
- **Testimoni (`GET /api/v1/testimonials?limit=6`):**
  - Kini mengembalikan 6 data terbit dengan field: `id`, `author_name`, `author_role`, `institution_name`, `rating`, `content`, `image_url`, `event_date`, `created_at`.
  - Perbarui `mapBackendTestimonial` di `src/utils/mappers.js` agar membaca `t.author_role`, `t.image_url`, dan `t.event_date` langsung dari BE sebelum jatuh ke fallback:
    ```js
    role: t.author_role || t.institution_name || fallback?.role || 'Instansi / Sekolah',
    image: t.image_url || fallback?.image || '/testimonials/testi-aba-karanganyar.jpg',
    eventDate: t.event_date || fallback?.eventDate || '',
    ```

---

### 2.4 Portal Pelanggan (`CustomerOverview`, `OrderHistory`, `OrderTrackingPage`, `OrderSummaryDrawer`)
- **Ringkasan Akun (`CustomerOverview` -> `GET /api/v1/orders/summary`):**
  - Gunakan `ordersApi.getSummary()` untuk menampilkan angka akurat di dashboard akun tanpa terpotong limit paginasi `GET /orders`:
    - `total_orders`, `active_orders`, `completed_orders`, `cancelled_orders`
    - `orders_by_status` (`menunggu_dp`, `dalam_produksi`, `siap_kirim`, `selesai`, `dibatalkan`)
    - `total_spent`, `total_paid`, `unpaid_balance`
- **Kartu Riwayat Pesanan (`OrderHistory` -> `GET /api/v1/orders`):**
  - Setiap order pada list `GET /orders` sudah membawa array `items` (`product_name_snapshot`, `quantity`, `material_spec`, `size_spec`, `unit_price_snapshot`, `subtotal_snapshot`). Kartu riwayat di daftar sekarang langsung menampilkan nama produk tanpa perlu membuka detail order.
- **Pelacakan Status (`OrderTrackingPage` -> `GET /api/v1/orders/:id`):**
  - Response detail kini selalu menyertakan `status_logs`:
    ```json
    [
      { "id": 1, "from_status": null, "to_status": "menunggu_dp", "note": "Pesanan dibuat oleh pelanggan", "created_at": "..." },
      { "id": 2, "from_status": "menunggu_dp", "to_status": "dalam_produksi", "note": "DP diterima", "created_at": "..." }
    ]
    ```
  - Gunakan `created_at` dan `note` dari tiap entri `status_logs` untuk mengisi timeline pelacakan status 4 tahap.
- **Template WhatsApp (`OrderSummaryDrawer` -> `POST /api/v1/whatsapp/preview` & `POST /api/v1/orders`):**
  - Payload bisa menyertakan field opsional `institution_name` (penting untuk pratinjau tamu atau saat akun pelanggan belum mengisi instansi di profil).
  - Format teks WA dari BE kini otomatis mencetak baris `*Pemesan / Instansi:*`.

---

### 2.5 Dashboard Admin (`AdminDashboard`)
- **Notifikasi Pesanan Masuk Persisten:**
  - Muat badge & daftar notifikasi dari `GET /api/v1/admin/notifications?unread_only=false&page=1&limit=20`.
  - Jumlah belum dibaca tersedia di `res.meta.unread_count`.
  - Saat admin klik satu notifikasi, panggil `PATCH /api/v1/admin/notifications/:id/read`. Untuk tombol tandai semua dibaca, panggil `PATCH /api/v1/admin/notifications/read-all`.
- **Upload Foto Produk & Testimoni:**
  - Setelah membuat/mengedit produk via `POST /admin/products` atau `PUT /admin/products/:id`, panggil `adminApi.uploadProductImage(product.id, file)` bila admin memilih file foto.
  - Untuk manajemen testimoni di tab CMS/Testimoni Admin, gunakan CRUD `/api/v1/admin/testimonials` dan `adminApi.uploadTestimonialImage(testi.id, file)` bila admin mengunggah dokumentasi foto.
- **Edit Item Pesanan (`PATCH /api/v1/admin/orders/:id`):**
  - Selain `final_total` dan `admin_notes`, modal edit pesanan dapat langsung mengirim array `items[]` (selama `order_status` bernilai `menunggu_dp` atau `dalam_produksi`):
    ```json
    {
      "final_total": 5600000,
      "admin_notes": "Penyesuaian material hasil diskusi WA",
      "items": [
        {
          "product_id": 1,
          "quantity": 4,
          "unit_price": 1400000,
          "material_spec": "Stainless steel tebal",
          "size_spec": "14 inch",
          "customer_notes": "Warna hitam & emas"
        }
      ]
    }
    ```
- **List Order Admin (`GET /api/v1/admin/orders`) & Detail (`GET /api/v1/admin/orders/:id`):**
  - List sudah menyertakan array `items[]` sehingga kolom spesifikasi ringkas di tabel admin otomatis terisi, dan detail order menyertakan `status_logs[]`.
- **Laporan Kumulatif Semua Waktu (`?period=all` atau `?all_time=true`):**
  - `GET /api/v1/admin/reports/sales/summary?period=all`
  - `GET /api/v1/admin/reports/sales/top-products?period=all&limit=20&by=value`
  - `GET /api/v1/admin/reports/export/orders.csv?period=all&mask=false`
  - Tanpa parameter, laporan tetap memakai rentang default bulan berjalan (WIB) agar backward-compatible. Dengan `period=all`, batas 366 hari tidak berlaku dan seluruh data historis (`2025` sampai sekarang) dikembalikan sekaligus.
- **Perbaikan `PATCH /api/v1/admin/orders/:id/status`:**
  - Bug PostgreSQL `42P08` pada transisi status ke `selesai` (maupun status lain) sudah diperbaiki sehingga `200 OK` kembali normal lengkap dengan pengisian `completed_at` dan `order_status_logs`.

### 2.6 Import Data Excel (`.xlsx`) & CSV (`.csv`) untuk Admin
Lima entitas data admin kini mendukung unduh template CSV serta import massal via `multipart/form-data` (nama field `file`, maksimal **4 MB**):
- **Pelanggan (`Customers`):**
  - Template: `GET /api/v1/admin/customers/import/template`
  - Import: `POST /api/v1/admin/customers/import?mode=skip&dry_run=false` (maks 100 baris/upload; mengembalikan `created_accounts[]` berisi password sementara bila kolom `password` dikosongkan)
- **Kategori (`Categories`):**
  - Template: `GET /api/v1/admin/categories/import/template`
  - Import: `POST /api/v1/admin/categories/import?mode=skip&dry_run=false` (maks 500 baris/upload)
- **Produk (`Products`):**
  - Template: `GET /api/v1/admin/products/import/template`
  - Import: `POST /api/v1/admin/products/import?mode=skip&dry_run=false` (kolom `category` menerima ID, slug, atau nama kategori)
- **Testimoni (`Testimonials`):**
  - Template: `GET /api/v1/admin/testimonials/import/template`
  - Import: `POST /api/v1/admin/testimonials/import?mode=skip&dry_run=false`
- **Pesanan & Rekap Penjualan Terpadu (`Orders / Sales Import`):**
  - Template: `GET /api/v1/admin/orders/import/template`
  - Import: `POST /api/v1/admin/orders/import?mode=skip&dry_run=false`
  - Mendukung dua format sekaligus:
    1. Format standar (`customer_email`, `order_code`, `product_name`, `quantity`, `unit_price`, `order_status`, `paid_amount`, `payment_scheme`).
    2. Format rekap penjualan gabungan seperti `data_asli.csv` (`ID_Pesanan`, `Tanggal`, `Nama_Pelanggan`, `Kategori_Pelanggan`, `Alamat`, `No_HP` termasuk nomor ter-masking `XXXX`, `Kategori_Produk`, `Item_Pesanan`, `Jumlah`, `Detail_Custom`, `Harga_Satuan`, `Total_Harga`, `Status_Pembayaran` = `Lunas`/`DP`/`Belum Lunas`, `Keterangan_Order`, `Momen_Kebutuhan`, `Wilayah`, `Sumber_Data`). Data otomatis masuk dan ter-tracking ke **Pelanggan**, **Kategori**, **Produk**, **Pesanan**, **Pembayaran** (sesuai `Tanggal`), **Log Status**, serta **Dashboard & Laporan Penjualan**.
  - Field tambahan pada `data` respons import order: `customers_created`, `categories_created`, `products_created`, dan `payments_created`.
- **Query Params & Format Respons:**
  - `?mode=skip` (default, lewati data duplikat) atau `?mode=upsert` (perbarui data eksisting untuk pelanggan/kategori/produk/testimoni).
  - `?dry_run=true` melakukan simulasi validasi tanpa menyimpan perubahan ke database.
  - Mendukung CSV koma (`,`) maupun titik koma (`;` hasil ekspor Excel regional Indonesia) serta format `.xlsx` (tidak mendukung `.xls` biner lama).
  - Contoh `data` respons `200 OK`:
    ```json
    {
      "format": "xlsx",
      "entity": "customers",
      "mode": "skip",
      "dry_run": false,
      "total_rows": 12,
      "created": 10,
      "updated": 0,
      "skipped": 1,
      "failed": 1,
      "errors": [{ "row": 5, "field": "phone_wa", "message": "Nomor WhatsApp Indonesia tidak valid" }],
      "created_accounts": [{ "row": 2, "email": "budi@sman1.sch.id", "temporary_password": "..." }]
    }
    ```

---

## 3. Aturan Error & Validasi yang Perlu Ditangani UI

- **Upload Gambar (`400 VALIDATION_ERROR`):** Muncul jika bukan `multipart/form-data`, file kosong, format bukan JPG/PNG/WebP, atau ukuran > **4 MB**.
- **Storage Belum Siap (`503 SERVICE_UNAVAILABLE`):** Muncul jika konfigurasi storage server bermasalah; tampilkan toast gagal unggah tanpa menghapus form lain.
- **Payload JSON Normal (`413 PAYLOAD_TOO_LARGE`):** Rute JSON non-upload tetap dibatasi maksimal 100 KB (jangan pernah mengirim base64 gambar di dalam payload JSON biasa).
- **Edit Order Terkunci (`422 ORDER_LOCKED`):** `PATCH /admin/orders/:id` ditolak jika `order_status` sudah `siap_kirim`, `selesai`, atau `dibatalkan`; nonaktifkan tombol edit item di UI untuk status tersebut.

---

## 4. Checklist Pengujian Integrasi End-to-End (FE <-> BE)

- [ ] `Store Info` tampil di Landing Page & Google Maps memakai `latitude`, `longitude`, dan `maps_url` dari BE.
- [ ] `Testimonials` di Landing Page merender 6 testimoni live dari DB lengkap dengan foto, role, dan tanggal event.
- [ ] `Catalog` menampilkan gambar produk dari `image_url` BE pada semua 13 produk awal.
- [ ] Pelanggan dapat mengedit `province` dan mengunggah foto profil baru via `<input type="file">`, lalu URL Supabase Storage tersimpan di `user.avatar_url`.
- [ ] `CustomerOverview` memuat angka dari `GET /orders/summary`.
- [ ] `OrderHistory` menampilkan ringkasan nama item pada daftar pesanan, dan `OrderTrackingPage` menampilkan timestamp tiap tahap dari `status_logs`.
- [ ] `POST /whatsapp/preview` & `POST /orders` menampilkan `*Pemesan / Instansi:*` pada pratinjau pesan WA.
- [ ] Admin melihat notifikasi pesanan baru dari `GET /admin/notifications`, dapat menandai dibaca (`/:id/read` & `/read-all`), dapat mengunggah foto produk & mengelola testimoni + fotonya, serta mengedit `items[]` pesanan via `PATCH /admin/orders/:id`.
