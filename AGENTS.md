# AGENTS.md — Marching Pose Backend API

> Instruksi untuk AI coding agent (Claude Code, Cursor, Copilot, dll).
> **Baca file ini lebih dulu**, lalu baca dokumen di `docs/` sesuai urutan di bawah.
> Jika memakai Claude Code, salin/rename file ini menjadi `CLAUDE.md`.

## 1. Konteks singkat

Proyek: **Capstone Asah 2026 — tim A26-CS056 — UMKM Marching Pose** (jasa pengadaan alat & seragam drumband).
Judul use case: *Sistem Manajemen Pesanan dan Laporan Penjualan Berbasis AI*.

Repo ini adalah **backend REST API** saja. Frontend (React + Vite + Tailwind + Axios), layanan model intent
(FastAPI, tim AI Engineer) dan dashboard Streamlit (tim Data Science) berada di repo/layanan terpisah.

| Komponen | Pilihan (TETAP) |
|---|---|
| Runtime | Node.js 20+ |
| Framework | Express 4.x, JavaScript ESM (`"type": "module"`) |
| Database | PostgreSQL di **Supabase** (akses via `pg`, bukan Supabase Auth/PostgREST) |
| Hosting API | **Vercel** (Express sebagai serverless function) |
| Validasi | **Joi** |
| Auth | JWT (HS256) + `bcryptjs` |
| HTTP client (ke layanan AI) | `axios` |
| Test | Vitest + Supertest |
| Gen AI | Layanan GenAI tim AI Engineer (FastAPI di HF Space, header `X-API-Key`), **hanya dipanggil dari backend**. Gemini dipanggil oleh layanan itu, bukan oleh backend |

Jangan mengganti stack di atas tanpa persetujuan eksplisit dari saya (pemilik repo).

## 2. Urutan baca dokumen

1. `docs/01-PRD.md` — apa yang dibangun, aturan bisnis, checklist wajib Asah
2. `docs/02-ARCHITECTURE.md` — struktur proyek, pola kode, konfigurasi Vercel + Supabase
3. `docs/03-DATABASE.md` + `supabase/migrations/*.sql` (jalankan berurutan) — skema database
4. `docs/04-API-CONTRACT.md` — **sumber kebenaran** endpoint, request, response, error
5. `docs/05-TASKS.md` — backlog berurutan; kerjakan dari atas ke bawah
6. `docs/06-TESTING.md` — skenario uji dan format pencatatan

Jika dokumen saling bertentangan, urutan prioritas: **API Contract > Database > PRD > Architecture**.

## 3. Aturan wajib (hard rules)

1. Semua route berada di bawah prefix **`/api/v1`**, nama resource jamak dan huruf kecil (`/api/v1/orders`).
2. **Setiap endpoint yang menerima input harus divalidasi dengan Joi** (`abortEarly: false`, `stripUnknown: true`).
3. **SQL wajib parameterized** (`$1, $2, ...`). Dilarang menyusun SQL dengan string concatenation dari input user.
4. Operasi yang menyentuh lebih dari satu tabel/baris yang saling terkait **wajib dalam transaksi** (`BEGIN/COMMIT`), misalnya membuat order + items, mencatat pembayaran + update order.
5. **Layanan GenAI hanya dipanggil dari backend.** `GENAI_API_KEY` tidak boleh sampai ke frontend atau log.
6. Semua respons memakai **envelope** dari `04-API-CONTRACT.md` (`success`, `message`, `data`/`errors`). Jangan membuat bentuk respons baru.
7. **Pesan error ke klien dalam Bahasa Indonesia** yang jelas. Detail teknis (stack trace) hanya di log server, tidak di respons.
8. Kegagalan layanan AI **tidak boleh** menjatuhkan fitur lain: chatbot harus mengembalikan fallback yang mengarahkan ke owner (WhatsApp).
9. Jangan commit secret. Semua konfigurasi lewat environment variable; update `.env.example` jika menambah variabel baru.
10. Jangan pernah mengembalikan `password_hash` di respons atau mencatat password/token di log.
11. Nominal uang disimpan sebagai `decimal(12,2)` dalam Rupiah dan dikirim ke klien sebagai **number**.
12. Perubahan kontrak API (path, field, kode error) **harus** diikuti update `docs/04-API-CONTRACT.md` pada commit yang sama.
13. Jika ada hal ambigu, pakai **default** di bagian "Keputusan Terbuka" `docs/01-PRD.md`, lalu catat asumsi di deskripsi PR/commit. Jangan berhenti untuk bertanya hal kecil.

## 4. Konvensi kode

- Bahasa: identifier, nama file, komentar kode = **English**; pesan ke user & dokumentasi = **Indonesia**.
- Layering: `routes → controller → service`. Query SQL berada di service (atau `*.repository.js` bila rumit). Controller tipis.
- Error: lempar `AppError(statusCode, code, message, errors?)`; satu `errorHandler` global yang memformat respons. Bungkus handler async dengan `asyncHandler`.
- Penamaan DB: `snake_case`. Penamaan JSON API: **`snake_case`** (sama dengan kolom DB, supaya frontend & tim Data Science konsisten).
- Pagination: `?page=1&limit=10` (default 10, max 100). Meta pagination ada di `meta`.
- Waktu: simpan `timestamptz`, kirim ISO 8601 UTC. Perhitungan laporan memakai zona **Asia/Jakarta**.
- Commit: Conventional Commits (`feat:`, `fix:`, `docs:`, `test:`, `chore:`). Satu task = satu commit/PR kecil.
- Format: ESLint + Prettier (single quote, semicolon, 2 spasi).

## 5. Struktur folder target

```
marching-pose-api/
├─ api/index.js                 # entry Vercel: export default app
├─ src/
│  ├─ app.js                    # konfigurasi express (tanpa listen)
│  ├─ server.js                 # listen untuk dev lokal
│  ├─ config/env.js             # validasi env dengan Joi
│  ├─ db/pool.js                # pg Pool + helper transaction()
│  ├─ middlewares/              # auth, requireRole, validate, errorHandler, notFound, rateLimit
│  ├─ utils/                    # AppError, asyncHandler, response, pagination, orderCode, whatsapp, money
│  ├─ modules/
│  │  ├─ auth/  categories/  products/  customers/  orders/
│  │  ├─ payments/  reports/  chatbot/  testimonials/  store/  health/
│  │  └─ (tiap modul: *.routes.js, *.controller.js, *.service.js, *.schema.js)
│  ├─ integrations/             # genaiClient.js (adapter layanan GenAI)
│  ├─ knowledge/store-info.json # data untuk GET /store-info
│  └─ routes/index.js           # mount semua modul di /api/v1
├─ scripts/seed.js              # seed katalog, admin, data dummy transaksi
├─ supabase/migrations/         # SQL migration
├─ tests/                       # unit + integration
├─ docs/                        # dokumen ini
├─ vercel.json  .env.example  package.json
```

## 6. Perintah npm yang harus tersedia

```
npm run dev      # node --watch src/server.js
npm start        # node src/server.js
npm run seed     # isi data awal + data dummy
npm test         # vitest run
npm run lint
```

## 7. Definition of Done (per task)

- [ ] Endpoint sesuai `04-API-CONTRACT.md` (path, method, field, status code)
- [ ] Validasi Joi untuk input; kasus input tidak valid mengembalikan 400 + daftar `errors`
- [ ] Aturan akses (public / customer / admin) ditegakkan dan diuji
- [ ] Minimal 1 tes skenario normal + 1 tes input tidak valid (lihat `06-TESTING.md`)
- [ ] Tidak ada secret/ `console.log` sensitif; lint lolos
- [ ] Task dicentang di `docs/05-TASKS.md`
- [ ] Setelah merge ke `main`, deploy Vercel berhasil dan `GET /api/v1/health` hijau

## 8. Cara bekerja

1. Mulai dari task pertama yang belum dicentang di `docs/05-TASKS.md`.
2. Sebelum menulis kode, ringkas rencana singkat (file yang akan dibuat/diubah).
3. Kerjakan, jalankan test, lalu lanjut ke task berikutnya.
4. Jika repo sudah berisi kode, **audit dulu** (struktur, dependency, endpoint yang sudah ada) dan sesuaikan task — jangan menulis ulang apa yang sudah benar.
5. Di akhir setiap sesi, tulis ringkasan: apa yang selesai, apa yang tertunda, asumsi yang diambil.
