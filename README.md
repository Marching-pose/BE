# Marching Pose Backend API

Backend REST API untuk Capstone Asah 2026 (Tim **A26-CS056**, UMKM Marching Pose) dengan topik *Sistem Manajemen Pesanan dan Laporan Penjualan Berbasis AI*.

Kontrak API lengkap tersedia di [docs/04-API-CONTRACT.md](docs/04-API-CONTRACT.md).

## Tech Stack

- **Runtime**: Node.js 20+ (ESM `"type": "module"`)
- **Framework**: Express 4.x
- **Database**: PostgreSQL di Supabase (koneksi `pg` melalui Transaction Pooler port `6543`)
- **Validasi**: Joi (`abortEarly: false`, `stripUnknown: true`)
- **Autentikasi**: JWT HS256 (`jsonwebtoken`) + `bcryptjs`
- **HTTP Client GenAI**: `axios`
- **Hosting**: Vercel Serverless Functions (`api/index.js`, `vercel.json`)
- **Pengujian & Lint**: Vitest + Supertest, ESLint, Prettier

## Struktur Folder

```text
BE_MARCHINGPOSE/
├─ api/index.js                  # Entry Vercel serverless
├─ scripts/
│  ├─ seed.js                    # Runner seed idempoten
│  └─ seedData.js                # Generator data master & transaksi sintetis
├─ src/
│  ├─ app.js                     # Konfigurasi Express (tanpa app.listen)
│  ├─ server.js                  # Entry lokal (app.listen + graceful shutdown)
│  ├─ config/env.js              # Validasi environment dengan Joi
│  ├─ db/pool.js                 # pg Pool + withTransaction + numeric parser
│  ├─ integrations/genaiClient.js# Adapter ke layanan GenAI (FastAPI)
│  ├─ knowledge/store-info.json  # Data profil toko untuk GET /store-info
│  ├─ middlewares/               # auth, requireRole, validate, rateLimit, errorHandler
│  ├─ modules/                   # auth, categories, chatbot, customers, health, orders, payments, products, reports, store, testimonials
│  ├─ routes/index.js            # Mount seluruh modul di /api/v1
│  └─ utils/                     # AppError, asyncHandler, money, orderCode, pagination, region, response, sql, whatsapp
├─ supabase/migrations/          # 001_init.sql dan 002_region_completed_at.sql
├─ tests/                        # Unit test dan integration test Supertest
└─ docs/                         # PRD, Arsitektur, DB, API Contract, Tasks, Testing, Postman Collection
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

3. Jalankan migrasi SQL secara berurutan di **Supabase SQL Editor**:
   - `supabase/migrations/001_init.sql`
   - `supabase/migrations/002_region_completed_at.sql`

4. Isi data awal dan data transaksi sintetis (memerlukan `SEED_ADMIN_PASSWORD` di `.env`):

```bash
npm run seed
```

5. Jalankan server pengembangan lokal:

```bash
npm run dev
```

6. Cek health endpoint di `http://localhost:3000/api/v1/health`.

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
| `OWNER_WHATSAPP_NUMBER` | Disarankan | Nomor WhatsApp owner format internasional tanpa `+` (contoh `6281234567890`) |
| `CHATBOT_ENABLED` | Tidak (default `true`) | Mengaktifkan/menonaktifkan panggilan ke layanan GenAI |
| `GENAI_BASE_URL` | Tidak | Base URL layanan FastAPI GenAI. Jika kosong, backend memakai mode mock |
| `GENAI_API_KEY` | Jika `GENAI_BASE_URL` diisi | API key untuk header `X-API-Key` (hanya di server, jangan di-commit) |
| `GENAI_TIMEOUT_MS` | Tidak (default `15000`) | Timeout panggilan layanan GenAI dalam milidetik |
| `SEED_ADMIN_NAME` | Hanya untuk seed | Nama akun admin awal |
| `SEED_ADMIN_EMAIL` | Hanya untuk seed | Email akun admin awal |
| `SEED_ADMIN_PASSWORD` | Wajib saat `npm run seed` | Password admin awal (min 8 karakter, huruf dan angka) |

## Deploy ke Vercel + Supabase

1. Hubungkan repository GitHub ke Vercel dengan framework preset **Other**.
2. Konfigurasi fungsi serverless sudah tersedia di `vercel.json` (region `sin1`, `maxDuration: 30`) dan `api/index.js`.
3. Tambahkan seluruh environment variable produksi pada **Vercel Dashboard -> Project -> Settings -> Environment Variables** (`NODE_ENV=production`, `CORS_ORIGINS` berisi domain frontend resmi, `DATABASE_URL` Transaction Pooler port `6543`, `JWT_SECRET`, `OWNER_WHATSAPP_NUMBER`, `GENAI_BASE_URL`, `GENAI_API_KEY`).
4. Setelah deploy selesai, uji `GET https://<project>.vercel.app/api/v1/health` untuk memastikan `database: "up"`.
5. Catatan rate limiter: proyek ini memakai in-memory store pada `express-rate-limit` yang bersifat per-instance pada lingkungan serverless.

## Ringkasan Endpoint & Matriks Akses

Base prefix seluruh API: `/api/v1`.

| Modul | Endpoint | Akses |
|---|---|---|
| Health & Info | `GET /health`, `GET /store-info`, `GET /testimonials` | Publik |
| Auth | `POST /auth/register`, `POST /auth/login` | Publik |
| Auth (Login) | `POST /auth/logout`, `GET /auth/me`, `PATCH /auth/me`, `PATCH /auth/me/password` | Customer / Admin |
| Katalog Publik | `GET /categories`, `GET /products`, `GET /products/:id` | Publik (`available=all` khusus Admin) |
| WhatsApp Preview | `POST /whatsapp/preview` | Publik (rate limited) |
| Pesanan Customer | `POST /orders`, `GET /orders`, `GET /orders/:id`, `POST /orders/:id/wa-redirect`, `POST /orders/:id/repeat` | Customer (milik sendiri; milik orang lain `404`) |
| Pelanggan Admin | `GET/POST /admin/customers`, `GET/PATCH /admin/customers/:id` | Admin |
| Katalog Admin | `POST/PUT/DELETE /admin/categories*`, `POST/PUT/DELETE /admin/products*` | Admin |
| Pesanan Admin | `GET/POST /admin/orders`, `GET/PATCH /admin/orders/:id`, `PATCH /admin/orders/:id/status`, `POST /admin/orders/:id/repeat` | Admin |
| Pembayaran Admin | `POST/GET /admin/orders/:id/payments`, `GET /admin/payments`, `DELETE /admin/payments/:id` | Admin |
| Laporan & CSV | `GET /admin/reports/sales/summary`, `trend`, `top-products`, `GET /admin/dashboard`, `GET /admin/reports/export/orders.csv` | Admin |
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

## Pengujian, Lint & Koleksi Postman

```bash
npm test      # Menjalankan seluruh unit & integration test (Vitest + Supertest)
npm run lint  # Memeriksa aturan ESLint
```

Untuk pengujian manual, import [docs/postman_collection.json](docs/postman_collection.json) ke Postman atau Thunder Client, lalu atur variabel `base_url`, `token`, dan `admin_token`.
