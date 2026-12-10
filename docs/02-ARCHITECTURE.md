# 02 — Arsitektur Backend

## 1. Gambaran sistem

```
┌────────────────┐   HTTPS + JWT (Axios)   ┌──────────────────────────┐        ┌────────────────────┐
│ Frontend       │ ───────────────────────►│ Backend API (Express)    │───────►│ Supabase Postgres  │
│ React + Vite   │ ◄───────────────────────│ Vercel serverless        │  pg    │ (pooler :6543)     │
│ (Netlify/etc.) │       JSON envelope     │ /api/v1/*                │        └────────────────────┘
└────────────────┘                         │                          │  HTTPS ┌────────────────────┐
                                           │  modules/chatbot ────────┼───────►│ GenAI service      │
┌────────────────┐                         │  (header X-API-Key)      │        │ (HF Space, FastAPI)│
│ Streamlit (DS) │ ◄── CSV / SQL read ─────│                          │        │ intent + RAG +     │
└────────────────┘                         └──────────────────────────┘        │ Gemini             │
                                                                               └────────────────────┘
```

Prinsip: frontend **tidak** pernah bicara langsung ke database maupun layanan GenAI. Semua lewat backend.

## 2. Keputusan arsitektur

| Keputusan | Alasan |
|---|---|
| Akses DB via `pg` (bukan Supabase Auth / supabase-js) | Skema memakai tabel `users` sendiri (`password_hash`, `role`). Butuh transaksi (order + items, payment + order) dan agregasi SQL untuk laporan — supabase-js/PostgREST tidak mendukung transaksi multi-statement |
| Koneksi lewat **Supabase pooler (transaction mode, port 6543)** | Serverless membuka banyak koneksi singkat; direct connection Supabase hanya IPv6 (Vercel butuh IPv4). Pooler mendukung IPv4 |
| RLS aktif tanpa policy | Data API Supabase (anon key) tidak dapat membaca tabel; hanya backend (role `postgres` via pooler) yang bisa |
| Express diekspor sebagai handler Vercel | Satu kode untuk lokal & serverless |
| JWT di header `Authorization: Bearer` | Frontend dan API beda origin; menghindari masalah cookie lintas-domain |
| Layanan GenAI dipanggil via adapter `integrations/genaiClient.js` | Kontrak dengan AI Engineer terkunci di satu file; Gemini & RAG tetap di sisi mereka |
| `snake_case` di JSON | Konsisten dengan kolom DB & dataset DS |

## 3. Layering & alur request

```
Request → helmet → cors → json(100kb) → requestId/logger → rateLimit
        → router /api/v1/<modul>
            → authenticate? → requireRole? → validate(JoiSchema)
            → controller (tipis) → service (logika + SQL, transaksi)
        → response util  ──► envelope sukses
        ↘ error → errorHandler global ──► envelope error
```

## 4. Konfigurasi Vercel

`api/index.js`
```js
import app from '../src/app.js';
export default app; // Express app adalah handler (req, res)
```

`vercel.json`
```json
{
  "version": 2,
  "regions": ["sin1"],
  "functions": { "api/index.js": { "maxDuration": 30 } },
  "rewrites": [{ "source": "/(.*)", "destination": "/api" }]
}
```

Catatan:
- `src/app.js` **tidak boleh** memanggil `app.listen()`. Listen hanya di `src/server.js` (dev lokal).
- `app.set('trust proxy', 1)` agar `express-rate-limit` membaca IP asli di belakang Vercel.
- Pilih region fungsi (`sin1` = Singapore) **sama dengan region project Supabase** (disarankan Singapore / `ap-southeast-1`) untuk meminimalkan latensi.
- `maxDuration` dibatasi plan Vercel. Batas Hobby dapat berubah — **cek dokumentasi Vercel terbaru** sebelum mengandalkannya. Karena itu timeout Gemini dibatasi 8 detik dan ada fallback.
- Rate limit in-memory bersifat per-instance di serverless (tidak global). Cukup untuk MVP; sebutkan keterbatasan ini di dokumentasi.
- Set environment variable di Vercel Dashboard → Project → Settings → Environment Variables (Production + Preview).
- Hindari import berat di jalur awal agar cold start singkat.
- Cara deploy: hubungkan repo GitHub ke Vercel (auto-deploy dari `main`), framework preset "Other".

## 5. Koneksi database (`src/db/pool.js`)

```js
import pg from 'pg';
import { env } from '../config/env.js';

// numeric/decimal -> number, bigint (COUNT) -> number
pg.types.setTypeParser(1700, (v) => (v === null ? null : parseFloat(v)));
pg.types.setTypeParser(20, (v) => (v === null ? null : parseInt(v, 10)));

export const pool = new pg.Pool({
  connectionString: env.DATABASE_URL,           // pooler, port 6543
  ssl: { rejectUnauthorized: false },           // Supabase pooler
  max: 3,                                       // kecil: serverless
  idleTimeoutMillis: 10_000,
  connectionTimeoutMillis: 5_000,
});

export const query = (text, params) => pool.query(text, params);

export async function withTransaction(fn) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}
```

Catatan transaction pooler: **jangan** memakai prepared statement bernama / `SET` session-level / `LISTEN`. `pg` default (query tanpa `name`) aman.
`DATABASE_URL` disalin dari Supabase Dashboard → **Connect** → *Transaction pooler*. Migration/DDL dijalankan lewat **SQL Editor Supabase** (atau Supabase CLI), bukan lewat aplikasi.

## 6. Autentikasi & otorisasi

- Hash: `bcryptjs`, cost `BCRYPT_ROUNDS` (default 10).
- JWT payload `{ sub: <user.id>, role }`, HS256, `JWT_SECRET` ≥ 32 karakter, kedaluwarsa `JWT_EXPIRES_IN` (1d).
- `authenticate`: verifikasi token → muat user dari DB → tolak jika tidak ada / `is_active=false` (401) → `req.user = { id, role, name, ... }`.
- `authenticateOptional`: dipakai di endpoint publik yang boleh mengenali user (mis. chatbot).
- `requireRole('admin')`: 403 jika role tidak cocok.
- Email dinormalisasi `lower(trim())` sebelum disimpan/dicari.
- Pesan login salah dibuat generik ("Email atau password salah") agar tidak membocorkan keberadaan akun.

Matriks akses:

| Prefix | Akses |
|---|---|
| `/auth/register`, `/auth/login`, `/health`, `/categories`, `/products`, `/store-info`, `/testimonials`, `/whatsapp/preview`, `/chatbot/customer` | Publik |
| `/auth/me`, `/auth/logout`, `/orders*` | Customer (atau admin untuk `/auth/*`) |
| `/admin/*`, `/chatbot/owner` | Admin |

## 7. Format respons & error

Lihat `04-API-CONTRACT.md` bagian 1. Implementasi:

```js
// utils/AppError.js
export class AppError extends Error {
  constructor(status, code, message, errors) {
    super(message); this.status = status; this.code = code; this.errors = errors;
  }
}
```

`errorHandler` memetakan: `AppError` → status/code-nya; error Joi (via `validate`) → 400 `VALIDATION_ERROR`; JWT error → 401; Postgres `23505` → 409 `CONFLICT`,
`23503` → 409/422 (referensi), `23514`/`22P02` → 400; lainnya → 500 `INTERNAL_ERROR` dengan pesan generik (detail hanya ke log). Route tak dikenal → 404 `NOT_FOUND`.

## 8. Modul chatbot & integrasi layanan GenAI

Layanan GenAI dibuat tim AI Engineer (FastAPI di Hugging Face Space). Di sisi mereka: klasifikasi intent, RAG atas basis pengetahuan UMKM,
handoff ke owner, dan pemanggilan Gemini. Backend **tidak** memanggil Gemini langsung; backend memanggil layanan ini dengan header
`X-API-Key` (`GENAI_API_KEY`). Kontrak lengkap: `04-API-CONTRACT.md` §10.

### 8.1 Endpoint layanan GenAI yang dipakai

| Endpoint GenAI | Dipakai oleh | Catatan |
|---|---|---|
| `POST /api/v1/chat/customer` | `POST /chatbot/customer` | Intent → RAG / handoff / penolakan diselesaikan di sisi GenAI |
| `POST /api/v1/chat/owner` | `POST /chatbot/owner` | Backend **wajib** mengirim `sales_context` hasil query database |
| `POST /api/v1/predict-intent` | opsional (evaluasi/debug) | Tidak dibutuhkan di alur utama karena `chat/customer` sudah mengklasifikasi sendiri |

### 8.2 Alur chatbot pelanggan (`POST /chatbot/customer`)

```
1. validate {session_id, message<=500}
2. genaiClient.chatCustomer({ message, session_id })   // axios, timeout GENAI_TIMEOUT_MS, header X-API-Key
3. sukses → petakan: answer→reply, whatsapp_url→wa_url (jika null, pakai OWNER_WHATSAPP_NUMBER saat handoff)
4. gagal/timeout → fallback backend (lihat 8.4): HTTP 200, fallback:true, pesan ramah + wa_url
5. insert chatbot_logs (selalu: ok / fallback / error, plus latency_ms)
6. return envelope sukses
```

### 8.3 Alur chatbot owner (`POST /chatbot/owner`, admin)

```
1. validate {message} (session_id opsional)
2. salesContext = reportService.buildSalesContext(now)   // query DB, definisi BR-08 (bulan_ini, bulan_lalu, hari_ini, dst.)
3. genaiClient.chatOwner({ question: message, sales_context: salesContext })
4. sukses → reply = answer; return {reply, fallback:false, data_used: salesContext}
5. gagal → jawaban templat deterministik dari angka yang sama
   ("Omzet bulan ini (2026-12): Rp X dari N pesanan; bulan lalu Rp Y; hari ini Rp Z."), fallback:true
6. insert chatbot_logs
```
Angka selalu dari database; model hanya menjelaskan. Skema `sales_context` mengikuti kontrak GenAI (`04` §10).

### 8.4 Pemetaan kegagalan layanan GenAI

| Respons GenAI | Perlakuan backend | `error_code` di log |
|---|---|---|
| 200 dengan `fallback: true` dari GenAI | Teruskan apa adanya | – (status log `fallback`) |
| 401 (`X-API-Key` salah) | Fallback ke klien; **log level error** (konfigurasi key keliru) | `GENAI_UNAUTHORIZED` |
| 422 | Fallback; log (indikasi bug kontrak) | `GENAI_BAD_REQUEST` |
| 429 | Fallback | `GENAI_RATE_LIMITED` |
| 503 / 504 | Fallback | `GENAI_UNAVAILABLE` / `GENAI_TIMEOUT` |
| Timeout Axios / koneksi gagal / bukan JSON | Fallback | `GENAI_TIMEOUT` / `GENAI_NETWORK` |

Pesan fallback pelanggan: "Maaf, asisten sedang tidak dapat menjawab. Silakan hubungi owner Marching Pose lewat WhatsApp." + `wa_url`.
Fitur lain tidak boleh terpengaruh.

### 8.5 Catatan cold start
Space Hugging Face tidur bila 2 jam tidak dipakai; request pertama setelah tidur bisa lambat. `GENAI_TIMEOUT_MS=15000` (maks. aman karena `maxDuration` Vercel 30 dtk; **jangan** retry otomatis). Sebelum demo/uji integrasi, bangunkan Space dengan satu request.

### 8.6 Adapter (`integrations/genaiClient.js`)
```js
export async function chatCustomer({ message, session_id }) -> { answer, intent, confidence, route, handoff, fallback, whatsapp_url, sources, session_id }
export async function chatOwner({ question, sales_context }) -> { answer }
export async function predictIntent(text) -> { intent, confidence, probabilities }   // opsional
```
Memakai `axios.create({ baseURL: GENAI_BASE_URL, timeout, headers: { 'X-API-Key': GENAI_API_KEY } })`; melempar `AppError(503, 'AI_SERVICE_UNAVAILABLE', ...)` dengan `error_code` di atas; modul chatbot menangkapnya dan mengubahnya menjadi fallback.
Mode mock bila `GENAI_BASE_URL` kosong (balasan statis) agar pengembangan frontend tidak terblokir.

## 9. Generator pesan WhatsApp (`utils/whatsapp.js`)

Fungsi murni (mudah di-unit-test): `buildOrderMessage({ order, items, customer }) → string`, `buildWaUrl(number, message) → 'https://wa.me/<number>?text=<encodeURIComponent>'`.
Nomor owner dari `OWNER_WHATSAPP_NUMBER` (format internasional tanpa `+`, mis. `6281234567890`). Format uang `Rp 12.000.000` (`Intl.NumberFormat('id-ID')`).
Contoh format ada di `04-API-CONTRACT.md` bagian 5.

## 10. Environment variables (`.env.example`)

Lihat file `.env.example`. `src/config/env.js` memvalidasi semua variabel dengan Joi saat boot dan gagal cepat bila ada yang hilang (variabel AI boleh kosong → mode mock/fallback).

## 11. CORS

`CORS_ORIGINS` = daftar origin dipisah koma (mis. `http://localhost:5173,https://marching-pose.netlify.app`). Izinkan header `Authorization, Content-Type`, method `GET,POST,PUT,PATCH,DELETE,OPTIONS`. Jangan memakai `*` di production.

## 12. Seed data (`scripts/seed.js`)

1. Akun admin dari `SEED_ADMIN_EMAIL` / `SEED_ADMIN_PASSWORD`.
2. Kategori & produk contoh (placeholder bila data owner belum ada): mis. *Alat Musik Drumband* (snare, bass drum, tenor, cymbal, bell lyra, melodika), *Seragam* (jas drumband, topi/shako, sepatu), *Aksesoris* (stik, kulit snare, harness, tas).
3. 15–20 pelanggan dummy (`@example.test`, nama/telepon sintetis).
4. **Data transaksi sintetis** 150–300 pesanan tersebar 6–12 bulan terakhir (`shipping_province` bervariasi, `completed_at` terisi untuk pesanan selesai), status & pembayaran konsisten dengan aturan BR-03/BR-05, supaya tim DS dan laporan bisa dicoba. Skrip idempoten (aman dijalankan ulang) dan menolak jalan jika `NODE_ENV=production` kecuali `--force`.
5. Contoh 5–10 percakapan `chatbot_logs`.
