# 04 — API Contract (v1)

**Base URL**: lokal `http://localhost:3000/api/v1` · production `https://<project>.vercel.app/api/v1`
Dokumen ini adalah **sumber kebenaran** untuk frontend (Axios), tim Data Science, dan tim AI. Perubahan wajib diinformasikan ke tim.

## 1. Konvensi umum

- Format: JSON (`Content-Type: application/json`), field `snake_case`.
- Auth: header `Authorization: Bearer <jwt>`.
- Waktu: ISO 8601 (`2026-12-10T08:30:00.000Z`). Parameter tanggal laporan: `YYYY-MM-DD`.
- Uang: number dalam Rupiah (`12500000`).
- Pagination: `?page=1&limit=10` (default 10, maks 100).

**Respons sukses**
```json
{ "success": true, "message": "Berhasil", "data": { }, "meta": { "page": 1, "limit": 10, "total": 53, "total_pages": 6 } }
```
`meta` hanya ada pada endpoint list.

**Respons error**
```json
{
  "success": false,
  "message": "Validasi gagal",
  "code": "VALIDATION_ERROR",
  "errors": [ { "field": "items[0].quantity", "message": "Jumlah minimal 1" } ]
}
```
`errors` hanya ada untuk validasi.

| HTTP | `code` | Kapan |
|---|---|---|
| 400 | `VALIDATION_ERROR` | Input tidak lolos Joi / format salah |
| 401 | `UNAUTHORIZED` | Token hilang/tidak valid/kedaluwarsa, akun nonaktif, login salah |
| 403 | `FORBIDDEN` | Role tidak berhak |
| 404 | `NOT_FOUND` | Data/route tidak ada (juga untuk data milik user lain) |
| 409 | `CONFLICT` | Duplikat (email, slug) / dipakai relasi |
| 422 | `BUSINESS_RULE_VIOLATION` | Melanggar aturan bisnis (kode spesifik di `details`/pesan, lihat tabel 11) |
| 429 | `RATE_LIMITED` | Terlalu banyak request |
| 500 | `INTERNAL_ERROR` | Kesalahan server / kegagalan simpan data |
| 503 | `AI_SERVICE_UNAVAILABLE` | Hanya bila layanan AI wajib dan tidak ada fallback (chatbot **tidak** memakai ini; ia mengembalikan 200 dengan `fallback: true`) |

Untuk 422, tambahkan field `reason` (kode spesifik), mis. `"reason": "OVERPAYMENT"`.

## 2. Health

### `GET /health` — publik
```json
{ "success": true, "message": "OK", "data": { "status": "ok", "database": "up", "time": "2026-12-10T08:30:00.000Z" } }
```
Jika DB tidak terjangkau: HTTP 503, `data.database = "down"`.

## 3. Auth

### `POST /auth/register` — publik → 201
Body:
| Field | Aturan |
|---|---|
| `name` | string 2–120, wajib |
| `email` | email valid, maks 150, wajib, unik (case-insensitive) |
| `password` | string 8–72, wajib, harus mengandung huruf & angka |
| `phone_wa` | wajib, regex `^(\+62\|62\|0)8[0-9]{7,12}$` |
| `institution_name` | string ≤150, opsional |
| `address` | string ≤500, opsional |

Respons data: `{ "user": {id,name,email,phone_wa,institution_name,address,role,avatar_url}, "token": "...", "expires_in": 86400 }`. Role selalu `customer`. Email duplikat → 409.

### `POST /auth/login` — publik → 200
Body `{ "email", "password" }` (keduanya wajib). Respons sama dengan register. Salah kredensial/akun nonaktif → 401 `"Email atau password salah"`.
Endpoint yang sama dipakai admin; frontend mengarahkan berdasarkan `user.role`. Rate limit 10/15 menit/IP.

### `POST /auth/logout` — login → 200
Stateless: server mengonfirmasi, **klien menghapus token**. `data: null`.

### `GET /auth/me` — login → 200 `data: { user }`

### `PATCH /auth/me` — login (P1)
Body (semua opsional, minimal 1): `name`, `institution_name`, `phone_wa`, `address`, `avatar_url`. **`email` tidak dapat diubah** (field `email` di body → 400).

### `PATCH /auth/me/password` — login (P1)
Body `{ "current_password", "new_password" }`. Password lama salah → 401? Gunakan **400** `VALIDATION_ERROR` dengan `field: current_password`.

## 4. Katalog

### `GET /categories` — publik
`data: [ { id, name, slug, description } ]` diurutkan nama.

### `GET /products` — publik
Query: `category` (slug), `q` (cari nama/deskripsi), `available` (`true` default / `all` hanya admin), `sort` (`name`|`price_asc`|`price_desc`|`newest`), `page`, `limit`.
```json
{ "data": [ { "id": 1, "name": "Snare Drum 14\"", "description": "...", "base_price": 1500000,
  "default_material": "Stainless steel", "default_size_info": "14 inch", "image_url": "https://...",
  "is_available": true, "category": { "id": 1, "name": "Alat Musik", "slug": "alat-musik" } } ],
  "meta": { "page": 1, "limit": 10, "total": 24, "total_pages": 3 } }
```
`base_price` boleh `null` (artinya "harga via negosiasi").

### `GET /products/:id` — publik → objek produk di atas; tidak ada → 404.

### Admin katalog (P1) — role admin
- `POST /admin/categories` `{name (wajib 2–100), slug? (auto dari name), description?}` → 201 · `PUT /admin/categories/:id` · `DELETE /admin/categories/:id` (409 bila masih punya produk)
- `POST /admin/products` `{category_id, name, description?, base_price? (≥0), default_material?, default_size_info?, image_url? (URL), is_available?}` → 201
- `PUT /admin/products/:id` (field sama, parsial boleh) · `DELETE /admin/products/:id` (409 bila sudah dipakai `order_items`; sarankan `is_available=false`)

## 5. Pesanan pelanggan & WhatsApp

### `POST /whatsapp/preview` — publik (rate limited)
Body: `{ recipient_name, recipient_phone, shipping_address, payment_scheme, items: [...] }` (sama dengan buat pesanan, `product_id` wajib per item). Tidak menyimpan apa pun.
Respons: `{ "message": "<teks>", "wa_url": "https://wa.me/62812...?text=..." , "estimated_total": ..., "estimated_dp_amount": ... }`. (Order ID belum ada → baris Order ID ditulis `(dibuat setelah pesanan disimpan)`.)

### `POST /orders` — customer → 201
Body:
| Field | Aturan |
|---|---|
| `recipient_name` | string 2–120, wajib |
| `recipient_phone` | wajib, regex nomor Indonesia (seperti `phone_wa`) |
| `shipping_address` | string 10–500, wajib |
| `shipping_province` | string ≤100, opsional di API (FE disarankan mewajibkan; pilih dari daftar provinsi). Dipakai laporan wilayah |
| `payment_scheme` | `dp_50` \| `full_payment`, wajib |
| `items` | array 1–20, wajib |
| `items[].product_id` | integer > 0, wajib (produk harus ada & `is_available`, jika tidak → 422 `PRODUCT_UNAVAILABLE`) |
| `items[].quantity` | integer 1–10000, wajib |
| `items[].material_spec` | string ≤120, opsional (default `default_material`) |
| `items[].size_spec` | string ≤120, opsional (default `default_size_info`) |
| `items[].customer_notes` | string ≤1000, opsional |

Respons `data`:
```json
{
  "order": {
    "id": 12, "order_code": "MP-261210-K7QX", "customer_id": 5,
    "recipient_name": "...", "recipient_phone": "...", "shipping_address": "...",
    "payment_scheme": "dp_50", "estimated_total": 12000000, "estimated_dp_amount": 6000000,
    "final_total": null, "paid_amount": 0, "payment_status": "unpaid", "order_status": "menunggu_dp",
    "wa_redirected_at": null, "repeated_from_order_id": null, "created_at": "...",
    "items": [ { "id": 31, "product_id": 1, "product_name_snapshot": "Snare Drum 14\"", "category_name_snapshot": "Alat Musik",
                 "quantity": 10, "material_spec": "...", "size_spec": "...", "customer_notes": "Warna hitam",
                 "unit_price_snapshot": 1200000, "subtotal_snapshot": 12000000 } ]
  },
  "wa_message": "<teks pesan>",
  "wa_url": "https://wa.me/6281234567890?text=..."
}
```
`wa_message_template` disimpan di kolom order.

**Format pesan WhatsApp** (contoh, `utils/whatsapp.js`):
```
Halo Marching Pose, saya ingin konfirmasi pesanan berikut:

*Order ID:* MP-261210-K7QX
*Pemesan:* Budi Santoso (SMAN 1 Semarang)
*Penerima:* Budi Santoso — 081234567890
*Alamat Kirim:* Jl. Pandanaran No. 1, Semarang

*Rincian Pesanan:*
1. Snare Drum 14" — 10 pcs
   Bahan: Stainless steel | Ukuran: 14 inch
   Catatan: Warna hitam

*Skema Pembayaran:* DP 50%
*Estimasi Total:* Rp 12.000.000 (belum final, menunggu kesepakatan harga)
*Estimasi DP:* Rp 6.000.000

Mohon konfirmasi spesifikasi dan harga. Terima kasih.
```

### `GET /orders` — customer
Pesanan milik sendiri. Query: `order_status`, `page`, `limit`. Urut terbaru. Item list menyertakan `items_count`.

### `GET /orders/:id` — customer (milik sendiri; selain itu 404)
Detail lengkap: order + `items` + `payments`.

### `POST /orders/:id/wa-redirect` — customer
Mengisi `wa_redirected_at = now()` (idempoten: tidak menimpa jika sudah ada) → `data: { wa_url, wa_redirected_at }`. Dipanggil frontend saat tombol "Lanjut ke WhatsApp" ditekan.

### `POST /orders/:id/repeat` — customer (P1) → 201
Tanpa body. Aturan BR-06. Respons seperti `POST /orders`. Hanya untuk order milik sendiri.

## 6. Admin — pelanggan

Semua `/admin/*` memerlukan role admin.

### `GET /admin/customers`
Query: `q` (nama/instansi/email/telepon), `is_active`, `page`, `limit`, `sort` (`name`|`newest`).
Item: `{ id, name, institution_name, email, phone_wa, address, is_active, created_at, orders_count, total_spent }`.

### `POST /admin/customers` → 201
Body: `name` (wajib), `email` (wajib), `phone_wa` (wajib), `institution_name?`, `address?`, `password?` (min 8). Tanpa password → dibuat acak dan dikembalikan sekali: `data.temporary_password`. Role dipaksa `customer`.

### `GET /admin/customers/:id` → profil + `orders_count`, `total_spent`, `last_order_at`.
### `PATCH /admin/customers/:id` → ubah `name`, `institution_name`, `phone_wa`, `address`, `is_active`, `email` (admin boleh; unik).

## 7. Admin — pesanan

### `GET /admin/orders`
Query: `q` (kode pesanan / nama pelanggan / instansi / nama penerima), `order_status`, `payment_status`, `customer_id`, `from`, `to` (berdasarkan tanggal dibuat, Asia/Jakarta), `sort` (`newest` default | `oldest` | `total_desc`), `page`, `limit`.
Item: ringkasan order + `customer: { id, name, institution_name, phone_wa }` + `items_count`. Hasil kosong → `data: []` dengan `meta.total = 0` (bukan error).

### `GET /admin/orders/:id` → detail: order + `customer` + `items` + `payments`.

### `POST /admin/orders` → 201 (owner mencatat pesanan hasil kesepakatan)
Body:
| Field | Aturan |
|---|---|
| `customer_id` | integer, wajib (role customer, aktif) |
| `recipient_name`, `recipient_phone`, `shipping_address`, `shipping_province` | seperti pesanan customer; default dari profil customer jika kosong |
| `payment_scheme` | wajib |
| `items[]` | `product_id?` (jika kosong → `product_name` wajib untuk item custom), `product_name?`, `quantity` (wajib), `unit_price` (wajib ≥0, harga **disepakati**), `material_spec?`, `size_spec?`, `customer_notes?` |
| `final_total` | opsional, default Σ subtotal |
| `admin_notes` | opsional ≤2000 |

Efek: status `menunggu_dp`, `confirmed_by_admin_id = admin.id`, `estimated_total = final_total`, `estimated_dp_amount` mengikuti skema.

### `PATCH /admin/orders/:id`
Body (parsial): `recipient_name`, `recipient_phone`, `shipping_address`, `shipping_province`, `payment_scheme`, `admin_notes`, `items[]` (**mengganti seluruh item**; hanya saat status `menunggu_dp`/`dalam_produksi`; tiap item `{ product_id?, product_name, quantity, unit_price, material_spec?, size_spec?, customer_notes? }`), `final_total` (override; ≥0).
Aturan BR-04. Order `selesai`/`dibatalkan` tidak dapat diubah (422 `ORDER_LOCKED`). Jika `final_total` baru < `paid_amount` → 422 `FINAL_TOTAL_BELOW_PAID`. Setelah perubahan harga, `payment_status` dihitung ulang.

### `PATCH /admin/orders/:id/status`
Body `{ "order_status": "dalam_produksi", "note"?: "..." }` (note ditambahkan ke `admin_notes` dengan stempel waktu).
Saat status menjadi `selesai`, `completed_at` diisi waktu sekarang. Transisi tidak valid → 422 `INVALID_STATUS_TRANSITION`; `dalam_produksi` tanpa pembayaran → 422 `PAYMENT_REQUIRED`.

### `POST /admin/orders/:id/repeat` (P1) — sama seperti repeat customer, `customer_id` mengikuti order asal.

## 8. Admin — transaksi/pembayaran

### `POST /admin/orders/:id/payments` → 201
Body: `amount` (number > 0, wajib), `payment_type` (`dp`|`pelunasan`, wajib), `method?` (`transfer|tunai|qris|lainnya`), `paid_at?` (ISO, default sekarang, tidak boleh di masa depan), `note?` (≤500).
Respons: `{ payment, order: { id, order_code, final_total, paid_amount, payment_status, order_status } }`.
Error 422: `FINAL_TOTAL_NOT_SET`, `ORDER_CANCELLED`, `OVERPAYMENT` (`amount` > sisa tagihan; sertakan `remaining` di respons). Nominal 0/negatif/bukan angka → 400.

### `GET /admin/orders/:id/payments` → daftar pembayaran + `summary: { final_total, paid_amount, remaining }`.
### `DELETE /admin/payments/:id` (P1) — membatalkan pencatatan salah; menghitung ulang `paid_amount`/`payment_status` dalam transaksi.
### `GET /admin/payments` (P1) — Query `from`, `to`, `payment_type`, `page`, `limit`; setiap baris menyertakan `order_code` & `customer_name`.

## 9. Laporan penjualan

Query umum: `from`, `to` (`YYYY-MM-DD`, default bulan berjalan, `from ≤ to`, maks 366 hari; lainnya 400). Definisi angka: PRD **BR-08**.

### `GET /admin/reports/sales/summary`
```json
{ "data": {
  "period": { "from": "2026-12-01", "to": "2026-12-31" },
  "total_orders": 18, "omzet": 154500000,
  "total_transactions": 25, "pemasukan_diterima": 98000000,
  "piutang": 61250000, "average_order_value": 8583333,
  "orders_by_status": { "menunggu_dp": 3, "dalam_produksi": 6, "siap_kirim": 2, "selesai": 6, "dibatalkan": 1 }
} }
```
`average_order_value = omzet / total_orders` (0 jika tidak ada order).

### `GET /admin/reports/sales/trend` — tambahan `interval` (`day`|`week`|`month`, default `month`)
`data: [ { "period": "2026-11-01", "orders": 14, "omzet": 120000000, "pemasukan": 90000000 } ]` (periode tanpa data tetap muncul dengan nilai 0 — isi dengan `generate_series` atau di service).

### `GET /admin/reports/sales/top-products` — tambahan `limit` (default 5, maks 20), `by` (`quantity`|`value`)
`data: [ { "product_name", "category_name", "total_quantity", "order_count", "total_value" } ]`

### `GET /admin/dashboard` (P1)
`{ orders_by_status, this_month: { total_orders, omzet, pemasukan_diterima }, receivable, latest_orders: [5 item] }`

### `GET /admin/reports/export/orders.csv` (P1)
CSV (`text/csv`, header kolom `snake_case`) satu baris per **item pesanan**: `order_code, created_at, order_status, payment_status, payment_scheme, customer_ref, institution_ref, product_name, category_name, quantity, unit_price, subtotal, final_total, paid_amount`.
Query `mask=true` (default) → `customer_ref`/`institution_ref` berupa hash/inisial (BR-11); `mask=false` hanya admin. Untuk tim DS (dataset + data dictionary di `03-DATABASE.md`).

## 10. Chatbot

Klien membuat `session_id` (UUID v4, disimpan di localStorage/sessionStorage) dan mengirimnya di setiap pesan.
Jawaban dihasilkan layanan GenAI (tim AI Engineer); backend meneruskan, mencatat, dan menyediakan fallback.

### `POST /chatbot/customer` — publik (token opsional; rate limit 20/menit/IP)
Body: `{ "session_id": "string 1–100", "message": "string 1–500" }`
```json
{ "success": true, "message": "OK", "data": {
  "reply": "Kami menyediakan snare drum, bass drum, ...",
  "intent": "tanya_produk", "confidence": 0.93,
  "route": "rag", "handoff": false, "fallback": false,
  "wa_url": null, "sources": [], "session_id": "..."
} }
```
Pemetaan dari GenAI: `answer → reply`, `whatsapp_url → wa_url`; field lain diteruskan. Nilai `intent`/`route` apa adanya dari GenAI (backend tidak memvalidasi isinya).
- `handoff: true` → `wa_url` berisi tautan WhatsApp owner (dari GenAI, atau dari `OWNER_WHATSAPP_NUMBER` bila kosong).
- Layanan GenAI gagal (401/422/429/503/504/timeout) → HTTP **200**, `fallback: true`, `route: "fallback"`, `intent: null`, `reply` pesan ramah + `wa_url`.
- Pesan kosong/terlalu panjang → 400.

### `POST /chatbot/owner` — admin
Body: `{ "message": "string 1–500", "session_id"?: "string" }`. Backend membangun `sales_context` dari database lalu memanggil GenAI.
```json
{ "success": true, "message": "OK", "data": {
  "reply": "Omzet bulan ini sementara Rp12.400.000 dari 9 pesanan ...",
  "fallback": false, "data_used": { "bulan_ini": { } }
} }
```
GenAI gagal → HTTP 200, `fallback: true`, `reply` = ringkasan templat dari angka database.

### `GET /admin/chatbot/logs` — admin
Query: `role` (`guest|customer|admin`), `intent`, `status`, `session_id`, `from`, `to`, `page`, `limit`.
Item: `{ id, session_id, actor_role, user_message, bot_reply, intent, intent_confidence, route, handoff, fallback, sources, status, error_code, latency_ms, created_at }`.

### Kontrak layanan GenAI (dari AI Engineer, sudah deploy)
Base URL: `GENAI_BASE_URL` (Hugging Face Space). Semua endpoint memakai header **`X-API-Key: <GENAI_API_KEY>`**.
Error GenAI berbentuk `{ "error": { "code": "...", "message": "..." } }` dengan status 401 (key tidak valid), 422, 429, 503, 504.

**`POST /api/v1/predict-intent`** — "Mengklasifikasikan maksud (intent) pertanyaan pelanggan"
```json
// request
{ "text": "Harga snare drum berapa kak?" }
// response 200
{ "intent": "tanya_produk", "confidence": 1, "probabilities": { "<label>": 0 } }
```
Status: 200, 401, 422, 503. (Tidak dipakai di alur utama.)

**`POST /api/v1/chat/customer`** — "Chatbot pelanggan: intent → RAG / handoff ke owner / penolakan". Kegagalan Gemini **tidak** menjadi error: tetap 200 dengan `fallback=true`.
```json
// request
{ "message": "Bisa custom warna seragam?", "session_id": "string" }
// response 200
{ "answer": "string", "intent": "tanya_produk", "confidence": 1, "route": "rag",
  "handoff": true, "fallback": true, "whatsapp_url": "string", "sources": [], "session_id": "string" }
```
Status: 200, 401, 422, 429, 503, 504.

**`POST /api/v1/chat/owner`** — "Chatbot owner: menjelaskan ringkasan penjualan yang dikirim backend"
```json
// request
{ "question": "Bagaimana omzet bulan ini?",
  "sales_context": {
    "bulan_ini":  { "berjalan": true, "jumlah_pesanan": 9, "periode": "2026-12", "total_omzet": 12400000 },
    "bulan_lalu": { "jumlah_pesanan": 37, "periode": "2026-11", "total_omzet": 48250000 },
    "dihitung_pada": "2026-12-07T14:00:00+07:00",
    "hari_ini":   { "jumlah_pesanan": 2, "tanggal": "2026-12-07", "total_omzet": 1850000 },
    "omzet_per_wilayah_bulan_ini": [
      { "jumlah_pesanan": 3, "total_omzet": 4200000, "wilayah": "D.I. Yogyakarta" },
      { "jumlah_pesanan": 6, "total_omzet": 8200000, "wilayah": "Jawa Non-DIY" }
    ],
    "pembayaran": { "pesanan_belum_lunas": 6, "sisa_pelunasan": 15600000 },
    "produk_terlaris_bulan_ini": [
      { "item": "Seragam Drumband", "jumlah": 60, "omzet": 11340000 },
      { "item": "Topi Drumband", "jumlah": 10, "omzet": 480000 }
    ],
    "selesai_bulan_ini": 5,
    "status_pesanan_aktif": { "dalam_produksi": 9, "menunggu_dp": 4, "siap_kirim": 2 }
  } }
// response 200
{ "answer": "string" }
```
Status: 200, 401, 422, 429, 503, 504. Semua angka dikirim sebagai **number** (bukan string).

**Pemetaan `sales_context` ← database** (zona Asia/Jakarta; definisi mengikuti PRD BR-08). Semua pesanan `dibatalkan` dikecualikan.

| Field | Sumber backend |
|---|---|
| `bulan_ini.periode` | `YYYY-MM` bulan berjalan |
| `bulan_ini.berjalan` | selalu `true` |
| `bulan_ini.jumlah_pesanan`, `total_omzet` | `total_orders` dan `omzet` (Σ `final_total`) untuk order dibuat tanggal 1 bulan ini s/d hari ini |
| `bulan_lalu.periode`, `jumlah_pesanan`, `total_omzet` | bulan kalender sebelumnya penuh (tanpa key `berjalan`) |
| `dihitung_pada` | waktu sekarang ISO 8601 dengan offset `+07:00` |
| `hari_ini.tanggal`, `jumlah_pesanan`, `total_omzet` | order yang dibuat pada tanggal WIB hari ini |
| `omzet_per_wilayah_bulan_ini[]` | Pengelompokan order bulan ini menurut `orders.shipping_province` → `wilayah` (aturan di bawah). Σ `jumlah_pesanan` dan Σ `total_omzet` **harus sama** dengan `bulan_ini` |
| `pembayaran.pesanan_belum_lunas` | jumlah order non-batal dengan `final_total` terisi dan `payment_status ≠ paid` (posisi saat ini, semua periode) |
| `pembayaran.sisa_pelunasan` | Σ (`final_total − paid_amount`) untuk order yang sama (= `piutang` pada laporan) |
| `produk_terlaris_bulan_ini[]` | Top 5 menurut Σ `quantity` bulan ini dari `order_items` (`item` = `product_name_snapshot`, `jumlah` = Σ quantity, `omzet` = Σ `subtotal_snapshot`) |
| `selesai_bulan_ini` | jumlah order dengan `completed_at` pada bulan ini |
| `status_pesanan_aktif` | jumlah order saat ini per status `dalam_produksi`, `menunggu_dp`, `siap_kirim` (semua periode; status yang 0 tetap dikirim sebagai `0`) |

**Aturan `wilayah`** (fungsi murni `utils/region.js`, wajib di-unit-test). *Nama bucket selain dua contoh di Swagger adalah asumsi — konfirmasi ke AI Engineer.*

| `shipping_province` | `wilayah` |
|---|---|
| D.I. Yogyakarta / DI Yogyakarta / Daerah Istimewa Yogyakarta | `D.I. Yogyakarta` |
| DKI Jakarta, Banten, Jawa Barat, Jawa Tengah, Jawa Timur | `Jawa Non-DIY` |
| provinsi lain | `Luar Jawa` (asumsi) |
| kosong/`null` | `Tidak diketahui` (asumsi; supaya jumlah per wilayah tetap sama dengan total bulan ini) |

Urutan `omzet_per_wilayah_bulan_ini`: `total_omzet` menurun. Wilayah tanpa order tidak perlu dikirim.

## 11. Lain-lain

### `GET /store-info` — publik
Isi `store-info.json` (tanpa FAQ internal): `{ name, tagline, description, address, operating_hours, whatsapp_number, payment_info, order_flow }`.

### `GET /testimonials` — publik (P2)
Query `limit` (default 6). Hanya `is_published = true`. `data: [ { id, author_name, institution_name, rating, content, created_at } ]`.

### Kode `reason` untuk 422
`PRODUCT_UNAVAILABLE` · `ORDER_LOCKED` · `INVALID_STATUS_TRANSITION` · `PAYMENT_REQUIRED` · `FINAL_TOTAL_NOT_SET` · `FINAL_TOTAL_BELOW_PAID` · `ORDER_CANCELLED` · `OVERPAYMENT` · `CUSTOMER_INACTIVE`

## 12. Matriks akses ringkas

| Endpoint | Guest | Customer | Admin |
|---|:-:|:-:|:-:|
| `/auth/register`, `/auth/login`, `/health`, `/categories`, `/products*`, `/store-info`, `/testimonials`, `/whatsapp/preview`, `/chatbot/customer` | ✔ | ✔ | ✔ |
| `/auth/me*`, `/auth/logout` | ✖ | ✔ | ✔ |
| `/orders*` | ✖ | ✔ (milik sendiri) | ✖ (pakai `/admin/orders`) |
| `/admin/*`, `/chatbot/owner` | ✖ | ✖ (403) | ✔ |

## 13. Contoh pemanggilan (Axios, untuk README frontend)

```js
import axios from 'axios';
export const api = axios.create({ baseURL: import.meta.env.VITE_API_BASE_URL }); // https://xxx.vercel.app/api/v1
api.interceptors.request.use((cfg) => {
  const token = localStorage.getItem('token');
  if (token) cfg.headers.Authorization = `Bearer ${token}`;
  return cfg;
});
api.interceptors.response.use((r) => r, (err) => {
  if (err.response?.status === 401) { localStorage.removeItem('token'); /* redirect ke login */ }
  return Promise.reject(err);
});
```
