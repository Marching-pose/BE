# Marching Pose Backend API

Backend REST API untuk Capstone Asah 2026 (Tim **A26-CS056**, UMKM Marching Pose Yogyakarta) dengan topik *Sistem Manajemen Pesanan dan Laporan Penjualan Berbasis AI*.

- **Production Base URL**: `https://marching-pose-be.vercel.app/api/v1`
- **API Explorer (Dashboard Dokumentasi & Uji Endpoint Live)**: `https://marching-pose-be.vercel.app/docs`
- **Kontrak API Lengkap**: [docs/04-API-CONTRACT.md](docs/04-API-CONTRACT.md)
- **Panduan Integrasi Frontend**: [docs/BRIEF_INTEGRASI_FE.md](docs/BRIEF_INTEGRASI_FE.md)

---

## 1. Latar Belakang & Masalah UMKM

**Marching Pose** adalah workshop dan konveksi pengadaan alat musik drumband, marching band, serta kostum/seragam custom untuk sekolah, instansi pemerintahan, dan komunitas di Daerah Istimewa Yogyakarta maupun seluruh Indonesia.

### Pengguna Spesifik
1. **Pelanggan (Pembina Drumband, Sekolah, Instansi, Komunitas, dan Toko Musik)**: Mencari informasi produk, memperkirakan total anggaran (termasuk skema DP 50% atau pelunasan penuh), memesan lewat WhatsApp, dan memantau progres produksi hingga pengiriman.
2. **Owner / Admin UMKM (Ibu Nur Herwiyanti & Tim Operasional)**: Mengelola katalog produk, basis data pelanggan, status pesanan 4 tahap, pencatatan pembayaran DP/pelunasan, import rekap Excel/CSV, notifikasi order baru, serta memantau omzet bulanan dan tahunan bersama Asisten AI Owner.

### Masalah Operasional Sebelumnya & Solusi Sistem
- **Pencatatan order dan rekap penjualan masih manual**: Sering membuat riwayat transaksi, status DP/lunas, dan data pelanggan tersebar. Backend menyatukan seluruh transaksi (termasuk 149 riwayat penjualan asli 2025-2026 senilai Rp 333.231.000 dengan 0 piutang) ke PostgreSQL agar terpantau real-time per periode dan per wilayah.
- **Estimasi harga dan komunikasi WhatsApp berulang**: Pelanggan membutuhkan rincian estimasi sebelum negosiasi harga final di WhatsApp. Endpoint kalkulasi estimasi dan generator pesan WhatsApp otomatis (`POST /whatsapp/preview` dan `POST /orders`) menyusun detail pesanan terstruktur ke nomor owner (`6281251316106`).
- **Pelacakan status dan repeat order lambat**: Pelanggan kini memiliki riwayat pesanan, timeline `order_status_logs`, dan fitur 1-klik `repeat order` yang menyalin item dari pesanan sebelumnya.

---

## 2. Tech Stack & Arsitektur

Aplikasi **Marching Pose** dipisahkan menjadi repositori Frontend dan Backend yang saling terhubung melalui REST API JSON (`https://marching-pose-be.vercel.app/api/v1`) dan di-deploy secara publik ke **Vercel**:

### Backend (`BE_MARCHINGPOSE`)
- **Runtime**: Node.js 20+ (ESM `"type": "module"`)
- **Web Framework**: Express 4.x (`helmet`, `cors`, `morgan`, `express-rate-limit`)
- **Database**: PostgreSQL di Supabase (koneksi `pg` melalui Transaction Pooler port `6543`)
- **Object Storage**: Supabase Storage REST API (`multipart/form-data` untuk avatar pelanggan, foto produk, dan foto testimoni)
- **Import Spreadsheet**: `read-excel-file` (`.xlsx`) + parser CSV RFC-4180 (koma `,`, titik koma `;` Excel Indonesia, dan UTF-8 BOM)
- **Validasi Input**: Joi (`abortEarly: false`, `stripUnknown: true`)
- **Autentikasi & Keamanan**: JWT HS256 (`jsonwebtoken`), hash password `bcryptjs`, RBAC `customer` & `admin`, validasi MIME/magic-bytes upload file, dan batas payload JSON `100kb`
- **HTTP Client GenAI**: `axios` ke layanan FastAPI GenAI (Hugging Face Space)
- **Hosting**: Vercel Serverless Functions (`api/index.js`, `vercel.json`, region `sin1`)
- **Pengujian & Kualitas Kode**: Vitest + Supertest (24 file test / 161 test), ESLint, Prettier

### Frontend (`FE_MARCHINGPOSE`)
- **Module Bundler & UI Library**: Vite 6 (`@vitejs/plugin-react`), React 18
- **Styling & Ikon**: Tailwind CSS 3.4 dengan palet warna khusus **Navy** (`#040d1a` sampai `#234f8a`), **Gold** (`#fdfbf0` sampai `#6d4c14`), tipografi **Plus Jakarta Sans** / **Inter**, serta **Lucide React** untuk ikon
- **Hosting Publik**: Vercel (dapat diakses melalui browser desktop maupun ponsel)

---

## 3. Fitur Utama

1. **Katalog Produk, Testimoni, Info Toko & Estimasi Harga WhatsApp (Publik)**
   - Pelanggan melihat kategori, detail produk beserta foto dari Supabase Storage (`GET /categories`, `GET /products`, `GET /products/:id`), testimoni terbit (`GET /testimonials`), dan profil workshop beserta koordinat Google Maps (`GET /store-info`).
   - Kalkulator & pratinjau pesan WhatsApp (`POST /whatsapp/preview`) menghitung estimasi total dan DP 50% tanpa menyimpan ke database, lalu membuat tautan `wa.me` ke nomor WhatsApp owner (`6281251316106`).
2. **Portal Pesanan Pelanggan, Tracking Status & Repeat Order**
   - Registrasi, login, pengelolaan profil + provinsi pengiriman, upload foto profil (`POST /auth/me/avatar`), dan ubah password.
   - Pembuatan pesanan (`POST /orders`), ringkasan metrik pelanggan (`GET /orders/summary`), riwayat transaksi & detail dengan timeline `status_logs` 4 tahap (`menunggu_dp` -> `dalam_produksi` -> `siap_kirim` -> `selesai`), pencatatan klik WA (`POST /orders/:id/wa-redirect`), dan pesan ulang 1 klik (`POST /orders/:id/repeat`).
3. **Dashboard Admin, Manajemen Pesanan, Pembayaran & Laporan Penjualan**
   - **Notifikasi Order Masuk Persisten**: Daftar dan jumlah belum dibaca (`GET /admin/notifications`), tandai dibaca per item maupun sekaligus (`PATCH /admin/notifications/:id/read`, `/read-all`).
   - **CRUD Katalog, Konsumen, Testimoni & Upload Foto**: Manajemen lengkap dengan unggah foto langsung ke Supabase Storage (`POST /admin/products/:id/image`, `POST /admin/testimonials/:id/image`).
   - **Workflow Pesanan & Pembayaran Atomik**: Pembuatan & pengeditan item/harga final pesanan oleh admin (`PATCH /admin/orders/:id`), transisi status tervalidasi (`PATCH /admin/orders/:id/status`) dengan aturan bisnis DP wajib sebelum produksi, pengisian otomatis `completed_at` & `order_status_logs`, serta pencatatan pembayaran (`POST /admin/orders/:id/payments`) menggunakan transaksi `FOR UPDATE`.
   - **Import Massal Excel (`.xlsx`) & CSV (`.csv`) + Download Template CSV**: Tersedia untuk `customers`, `categories`, `products`, `testimonials`, dan import rekap penjualan terpadu di `orders/import` (mendukung kolom `Tanggal`, nomor HP ter-masking historis, pembuatan otomatis pelanggan/kategori/produk/pembayaran/log, mode `skip`/`upsert`, dan simulasi `dry_run=true`).
   - **Laporan & Ekspor CSV**: Ringkasan penjualan (`GET /admin/reports/sales/summary`), tren harian/mingguan/bulanan (`trend`), produk terlaris (`top-products`), dashboard (`GET /admin/dashboard`), ekspor CSV pesanan (`export/orders.csv`), serta dukungan `?period=all` untuk rekap kumulatif lintas tahun.
4. **Asisten AI Chatbot (Pelanggan & Owner) + Audit Log**
   - `POST /chatbot/customer` untuk FAQ produk/alur pemesanan dengan konteks user opsional, dan `POST /chatbot/owner` yang menyuntikkan `sales_context` langsung dari kueri PostgreSQL ke layanan GenAI agar angka omzet, piutang, produk terlaris, dan sebaran wilayah 100% faktual.
5. **API Explorer Interaktif (`/docs`) & Koleksi Postman**
   - Dashboard web di `GET /` dan `GET /docs` untuk menguji seluruh endpoint langsung dari browser (mendukung upload file gambar/spreadsheet, autofill variabel `token`/`admin_token`, pratinjau URL teresolusi, generator snippet `Axios`/`Fetch`/`cURL`, serta unduh `postman_collection.json`).

---

## 4. Pengalaman Pengguna, Umpan Balik Aksi & Panduan UMKM

- **Respons Konsisten & Indikator Aksi (Berhasil, Gagal, Sedang Diproses)**:
  - Seluruh endpoint mengembalikan format terstandar: `{ success: true, message, data, meta? }` (status `200`/`201`) saat berhasil, dan `{ success: false, message, code, reason?, errors? }` (status `400`, `401`, `403`, `404`, `409`, `413`, `422`, `503`) saat gagal agar frontend mudah menampilkan toast error per field atau alasan aturan bisnis.
  - Pada API Explorer (`/docs`), setiap aksi menampilkan badge status HTTP, durasi respons dalam `ms`, ukuran payload, indikator loading saat request berjalan, tombol `Batal`, pratinjau gambar sebelum upload, dan pesan kesalahan validasi JSON secara real-time.
- **Keputusan Desain Responsif**:
  - Frontend dirancang mobile-first dengan Tailwind CSS (tema Navy-Gold dan tipografi `Plus Jakarta Sans`) serta layout responsif untuk alur belanja pelanggan di ponsel hingga tabel rekap admin di desktop.
  - Halaman dokumentasi `/docs` juga memakai CSS Grid/Flexbox responsif dengan media query (`src/docs-ui/styles.css`) dan tema terang/gelap.
- **Panduan Mudah untuk Pelaku UMKM**:
  - Profil toko (`GET /store-info`) menyediakan panduan 3 langkah pemesanan (`order_flow`) berbahasa Indonesia yang jelas.
  - Template WhatsApp otomatis merangkum kode order, instansi pemesan, daftar item, spesifikasi, alamat, dan estimasi biaya dalam format siap kirim.
  - Admin dapat mengunduh file contoh `.csv` langsung dari 5 endpoint `/import/template`, menjalankan simulasi (`?dry_run=true`) sebelum menyimpan permanen, dan melihat panduan langkah demi langkah di banner serta modal tutorial API Explorer (`/docs`).

---

## Struktur Folder

```text
BE_MARCHINGPOSE/
├─ api/index.js                  # Entry Vercel serverless
├─ scripts/
│  ├─ migrate.js                 # Runner migrasi SQL ke Supabase/PostgreSQL
│  ├─ seed.js                    # Runner seed idempoten (--master default / --demo opsional)
│  ├─ seedData.js                # Data master resmi & generator transaksi demo
│  └─ seedMedia.js               # Upload aset foto produk & avatar ke Supabase Storage
├─ src/
│  ├─ app.js                     # Konfigurasi Express (CORS, Helmet, JSON/multipart limits)
│  ├─ server.js                  # Entry lokal (app.listen + graceful shutdown)
│  ├─ config/env.js              # Validasi environment dengan Joi
│  ├─ db/pool.js                 # pg Pool + withTransaction + numeric parser
│  ├─ docs-ui/                   # Asset API Explorer interaktif CSP-safe (HTML/CSS/JS)
│  ├─ integrations/genaiClient.js# Adapter ke layanan GenAI (FastAPI)
│  ├─ knowledge/store-info.json  # Data profil toko untuk GET /store-info
│  ├─ middlewares/               # auth, requireRole, validate, rateLimit, errorHandler, requestId
│  ├─ modules/                   # auth, categories, chatbot, customers, docs, health,
│  │                             # notifications, orders, payments, products, reports,
│  │                             # store, testimonials
│  ├─ routes/index.js            # Mount seluruh modul di /api/v1
│  └─ utils/                     # AppError, asyncHandler, imageUpload, money, orderCode,
│                                # pagination, region, response, spreadsheetImport, sql, whatsapp
├─ supabase/migrations/          # 001_init.sql, 002_region_completed_at.sql, 003_mvp_enhancements.sql
├─ tests/                        # Unit test, helper XLSX fixture, dan integration test Supertest
└─ docs/                         # PRD, Arsitektur, DB, API Contract, Brief FE, Postman Collection
```

## Setup Lokal

1. Pastikan Node.js 20+ terpasang, lalu install dependency:

```bash
npm install
```

2. Salin `.env.example` menjadi `.env` dan isi nilai konfigurasi yang dibutuhkan:

```bash
cp .env.example .env
```

3. Jalankan migrasi SQL secara berurutan di **Supabase SQL Editor** (atau melalui `npm run migrate`):
   - `supabase/migrations/001_init.sql`
   - `supabase/migrations/002_region_completed_at.sql`
   - `supabase/migrations/003_mvp_enhancements.sql`

4. Isi data awal (memerlukan `SEED_ADMIN_PASSWORD` di `.env`):

```bash
npm run seed          # Mode default (master): hanya admin awal, kategori, produk resmi, & testimoni
npm run seed:demo     # Mode demo (khusus lokal/staging): menyertakan pelanggan & pesanan sintetis
npm run seed:media    # Opsional: unggah aset foto workshop ke Supabase Storage
```

5. Jalankan server pengembangan lokal:

```bash
npm run dev
```

6. Buka `http://localhost:3000/docs` untuk API Explorer atau cek `http://localhost:3000/api/v1/health`.

## Daftar Environment Variables

| Variabel | Wajib | Keterangan |
|---|---|---|
| `NODE_ENV` | Tidak (default `development`) | `development`, `test`, atau `production` |
| `PORT` | Tidak (default `3000`) | Port server lokal |
| `CORS_ORIGINS` | Ya di production | Daftar origin dipisah koma. Tidak boleh `*` saat `NODE_ENV=production` |
| `DATABASE_URL` | Ya | Connection string Transaction Pooler Supabase (port `6543`) |
| `TEST_DATABASE_URL` | Tidak | Connection string database terpisah untuk integration test |
| `JWT_SECRET` | Ya | String acak minimal 32 karakter |
| `JWT_EXPIRES_IN` | Tidak (default `1d`) | Masa berlaku token JWT |
| `BCRYPT_ROUNDS` | Tidak (default `10`) | Cost factor `bcryptjs` (4 sampai 15) |
| `OWNER_WHATSAPP_NUMBER` | Disarankan | Nomor WhatsApp owner format internasional tanpa `+` (contoh `6281251316106`) |
| `CHATBOT_ENABLED` | Tidak (default `true`) | Mengaktifkan/menonaktifkan panggilan ke layanan GenAI |
| `GENAI_BASE_URL` | Tidak | Base URL layanan FastAPI GenAI. Jika kosong, backend memakai mode mock |
| `GENAI_API_KEY` | Jika `GENAI_BASE_URL` diisi | API key untuk header `X-API-Key` (hanya di server, jangan di-commit) |
| `GENAI_TIMEOUT_MS` | Tidak (default `20000`) | Timeout panggilan layanan GenAI dalam milidetik |
| `SUPABASE_URL` | Untuk upload foto | URL project Supabase (`https://<ref>.supabase.co`) |
| `SUPABASE_SECRET_KEY` | Untuk upload foto | Secret key Supabase Server (atau `SUPABASE_SERVICE_ROLE_KEY`) |
| `SUPABASE_STORAGE_BUCKET` | Tidak (default `marching-pose-media`) | Nama bucket publik Supabase Storage |
| `SEED_ADMIN_NAME` | Hanya untuk seed | Nama akun admin awal |
| `SEED_ADMIN_EMAIL` | Hanya untuk seed | Email akun admin awal |
| `SEED_ADMIN_PASSWORD` | Wajib saat seed | Password admin awal (min 8 karakter, huruf dan angka) |

## Deploy ke Vercel + Supabase

1. Hubungkan repository GitHub ke Vercel dengan framework preset **Other**.
2. Konfigurasi fungsi serverless sudah tersedia di `vercel.json` (region `sin1`, `maxDuration: 30`) dan `api/index.js`.
3. Tambahkan seluruh environment variable produksi pada **Vercel Dashboard -> Project -> Settings -> Environment Variables** (`NODE_ENV=production`, `CORS_ORIGINS`, `DATABASE_URL`, `JWT_SECRET`, `OWNER_WHATSAPP_NUMBER`, `GENAI_BASE_URL`, `GENAI_API_KEY`, `SUPABASE_URL`, `SUPABASE_SECRET_KEY`, `SUPABASE_STORAGE_BUCKET`).
4. Setelah deploy selesai, uji `GET https://marching-pose-be.vercel.app/api/v1/health` untuk memastikan `database: "up"`.
5. Catatan rate limiter: proyek ini memakai in-memory store pada `express-rate-limit` yang bersifat per-instance pada lingkungan serverless.

## Ringkasan Endpoint & Matriks Akses

Base prefix seluruh API: `/api/v1` (ditambah `GET /docs` untuk UI Explorer).

| Modul | Endpoint | Akses |
|---|---|---|
| Health & Info | `GET /health`, `GET /store-info`, `GET /testimonials` | Publik |
| Auth | `POST /auth/register`, `POST /auth/login` | Publik |
| Auth (Login) | `POST /auth/logout`, `GET /auth/me`, `PATCH /auth/me`, `PATCH /auth/me/password`, `POST /auth/me/avatar` | Customer / Admin |
| Katalog Publik | `GET /categories`, `GET /products`, `GET /products/:id` | Publik (`available=all` khusus Admin) |
| WhatsApp Preview | `POST /whatsapp/preview` | Publik (rate limited) |
| Pesanan Customer | `POST /orders`, `GET /orders`, `GET /orders/summary`, `GET /orders/:id`, `POST /orders/:id/wa-redirect`, `POST /orders/:id/repeat` | Customer (milik sendiri; milik orang lain `404`) |
| Pelanggan Admin | `GET/POST /admin/customers`, `GET/PATCH /admin/customers/:id`, `GET /admin/customers/import/template`, `POST /admin/customers/import` | Admin |
| Katalog & Testimoni Admin | `POST/PUT/DELETE /admin/categories*`, `POST/PUT/DELETE /admin/products*`, `POST /admin/products/:id/image`, `GET/POST/PUT/PATCH/DELETE /admin/testimonials*`, `POST /admin/testimonials/:id/image`, serta `/import/template` & `/import` pada ketiganya | Admin |
| Pesanan & Notifikasi Admin | `GET/POST /admin/orders`, `GET/PATCH /admin/orders/:id`, `PATCH /admin/orders/:id/status`, `POST /admin/orders/:id/repeat`, `GET /admin/orders/import/template`, `POST /admin/orders/import`, `GET /admin/notifications`, `PATCH /admin/notifications/:id/read`, `PATCH /admin/notifications/read-all` | Admin |
| Pembayaran Admin | `POST/GET /admin/orders/:id/payments`, `GET /admin/payments`, `DELETE /admin/payments/:id` | Admin |
| Laporan & CSV | `GET /admin/reports/sales/summary`, `trend`, `top-products`, `GET /admin/dashboard`, `GET /admin/reports/export/orders.csv` (mendukung `?period=all`) | Admin |
| Chatbot | `POST /chatbot/customer` | Publik (token opsional) |
| Chatbot Owner & Log | `POST /chatbot/owner`, `GET /admin/chatbot/logs` | Admin |

## Contoh Client Axios (Frontend)

```js
import axios from 'axios';

export const api = axios.create({
  baseURL: import.meta.env.VITE_API_BASE_URL,
});

api.interceptors.request.use((config) => {
  const token = localStorage.getItem('token');
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response?.status === 401) {
      localStorage.removeItem('token');
    }
    return Promise.reject(error);
  }
);
```

## Integrasi AI & Evaluasi Chatbot

### Desain Arsitektur
- Backend tidak memanggil Gemini secara langsung. Seluruh pemanggilan intent classifier, RAG, dan LLM dilakukan oleh layanan FastAPI tim AI Engineer melalui `src/integrations/genaiClient.js` dengan header `X-API-Key`.
- Pada `POST /api/v1/chatbot/owner`, backend terlebih dahulu menghitung `sales_context` langsung dari PostgreSQL (`buildSalesContext()` di `src/modules/reports/reports.service.js`, zona waktu `Asia/Jakarta`, pengecualian pesanan `dibatalkan`, pengelompokan wilayah oleh `src/utils/region.js`) sehingga seluruh angka penjualan berasal dari database, bukan dari model AI.
- Setiap interaksi chatbot (baik `ok` maupun `fallback`) dicatat ke tabel `chatbot_logs` beserta `intent`, `intent_confidence`, `route`, `handoff`, `fallback`, `error_code`, dan `latency_ms`.

### Ketahanan & Pemetaan Fallback
Kegagalan layanan GenAI tidak mengembalikan HTTP `500` ke klien dan tidak mengganggu modul lain:

| Kondisi Kegagalan GenAI | Kode Log (`error_code`) | Perilaku Backend ke Klien |
|---|---|---|
| API key tidak valid (`401`) | `GENAI_UNAUTHORIZED` | HTTP `200`, `fallback: true`, log error di server tanpa mencetak key |
| Request tidak valid (`422`) | `GENAI_BAD_REQUEST` | HTTP `200`, `fallback: true` |
| Kuota/rate limit (`429`) | `GENAI_RATE_LIMITED` | HTTP `200`, `fallback: true` |
| Space tidak siap (`503`) | `GENAI_UNAVAILABLE` | HTTP `200`, `fallback: true` |
| Timeout (`504` / Axios timeout) | `GENAI_TIMEOUT` | HTTP `200`, `fallback: true` |
| Respons bukan JSON valid | `GENAI_INVALID_RESPONSE` | HTTP `200`, `fallback: true` |
| Gangguan jaringan | `GENAI_NETWORK` | HTTP `200`, `fallback: true` |

Untuk pelanggan, pesan fallback mengarahkan langsung ke WhatsApp owner (`wa_url`). Untuk owner, backend membangun jawaban templat deterministik (`buildOwnerFallbackReply`) dari angka `sales_context` yang sudah dihitung dari database.

### Hasil Uji Integrasi Langsung ke Hugging Face Space
Pengujian smoke test langsung ke layanan GenAI (`T5.8`, kondisi Space aktif):
- `chat/customer` (`"Harga snare drum berapa kak?"`): sukses, `1901 ms`, `intent: "tanya_produk"`, `confidence: 0.9974`, `route: "rag"`, `sources: 4`.
- `chat/customer` (`"Bisa custom warna seragam?"`): sukses, `1704 ms`, `intent: "tanya_produk"`, `confidence: 0.9924`, `route: "rag"`, `sources: 4`.
- `chat/owner` (`"Bagaimana omzet bulan ini?"`): sukses, `1774 ms`, mengembalikan penjelasan yang konsisten dengan angka `sales_context`.

Catatan operasional: Hugging Face Space tidur setelah 2 jam tidak aktif sehingga request pertama setelah tidur dapat mengalami cold start. Bangunkan Space dengan satu request sebelum demo dimulai.

## Pengujian, Lint & API Explorer

```bash
npm test      # Menjalankan seluruh unit & integration test (24 file test, 161 test Vitest + Supertest)
npm run lint  # Memeriksa aturan ESLint
```

Untuk pengujian interaktif tanpa install aplikasi tambahan, buka `https://marching-pose-be.vercel.app/docs` atau import [docs/postman_collection.json](docs/postman_collection.json) ke Postman, lalu atur variabel `base_url`, `token`, dan `admin_token`.
