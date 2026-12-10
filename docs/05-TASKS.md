# 05 — Backlog Tugas Backend (urut kerjakan)

Centang `[x]` saat selesai (memenuhi Definition of Done di `AGENTS.md`). Kerjakan berurutan; P0 dulu.
Rujukan: **PRD** (`01`), **Arsitektur** (`02`), **DB** (`03`), **API** (`04`), **Test** (`06`).

> **Catatan jadwal.** Project Plan menargetkan semua fitur utama terhubung pada akhir Minggu 3 (10 Des) dan Minggu 4 (11–20 Des) untuk
> uji, perbaikan, dan dokumentasi. Jika backend baru dimulai sekarang, jadwal di bawah memadatkan pekerjaan ke ±6 hari kerja agar masih ada
> ruang uji. Kerjakan **semua P0 lebih dulu**, P1/P2 hanya jika waktu ada. Tanggal bersifat saran.

## Fase 0 — Fondasi & deploy awal (11 Des)

- [x] **T0.1** Inisialisasi repo `marching-pose-api` (git, `package.json` ESM, ESLint/Prettier, struktur folder `AGENTS.md` §5, `.gitignore`, `.env.example`).
- [x] **T0.2** Install dependency: `express pg joi bcryptjs jsonwebtoken cors helmet express-rate-limit axios dotenv morgan` · dev: `vitest supertest eslint prettier`.
- [x] **T0.3** `config/env.js` (validasi Joi, gagal cepat), `db/pool.js` (+ `withTransaction`), type parser numeric.
- [x] **T0.4** Middleware: `requestId`, `errorHandler`, `notFound`, `validate(schema, 'body'|'query'|'params')`, `authenticate`, `authenticateOptional`, `requireRole`, rate limiter. Util: `AppError`, `asyncHandler`, `response` (envelope), `pagination`.
- [x] **T0.5** `app.js` (helmet, CORS allowlist, json limit 100kb, trust proxy, mount `/api/v1`), `server.js`, `GET /api/v1/health`.
- [x] **T0.6** Buat project Supabase (Singapore), jalankan `001_init.sql` lalu `002_region_completed_at.sql`, isi `DATABASE_URL`.
- [ ] **T0.7** **Deploy awal ke Vercel**: `api/index.js`, `vercel.json`, set env, pastikan `/api/v1/health` live dan `database: "up"`. Bagikan base URL ke tim frontend.

## Fase 1 — Auth, katalog, seed (11–12 Des)

- [x] **T1.1** F-01 Auth: register, login, logout, me (+ schema Joi, bcrypt, JWT, rate limit login). Tes: kredensial benar/salah/kosong, email duplikat, token kedaluwarsa.
- [x] **T1.2** F-02 Katalog publik: `GET /categories`, `GET /products` (filter, q, sort, pagination), `GET /products/:id`.
- [x] **T1.3** `scripts/seed.js` bagian 1–2: admin, kategori, produk contoh (minta data asli ke owner; placeholder dahulu).
- [x] **T1.4** `GET /store-info` + `knowledge/store-info.json` (placeholder yang jelas bertanda TODO).
- [ ] **T1.5** Kirim **kontrak awal** ke tim: link `04-API-CONTRACT.md` ke frontend, AI Engineer (bagian chatbot & FastAPI), DS (BR-08 + CSV). Minta persetujuan tertulis (checklist "kontrak API disepakati").

## Fase 2 — Pesanan pelanggan & WhatsApp (12–13 Des)

- [x] **T2.1** `utils/whatsapp.js` (`buildOrderMessage`, `buildWaUrl`, format Rupiah) + unit test.
- [x] **T2.2** `utils/orderCode.js` + retry saat bentrok.
- [x] **T2.3** F-04 `POST /orders` (transaksi: order + items, estimasi BR-02, default spesifikasi, simpan `shipping_province` & `wa_message_template`) + respons `wa_message`/`wa_url`.
- [x] **T2.4** F-05 `POST /whatsapp/preview`, `POST /orders/:id/wa-redirect`.
- [x] **T2.5** F-06 `GET /orders`, `GET /orders/:id` (hanya milik sendiri → 404 jika bukan).
- [x] **T2.6** *(P1)* `POST /orders/:id/repeat` (BR-06).
- [x] **T2.7** *(P1)* `PATCH /auth/me`, `PATCH /auth/me/password`.

## Fase 3 — Operasional admin (13–15 Des)

- [x] **T3.1** F-07 Customers admin: list+search, create (temporary password), detail, patch.
- [x] **T3.2** F-08 `GET /admin/orders` (cari `q`, filter status/tanggal, pagination) + `GET /admin/orders/:id` — memenuhi F-11 pencarian.
- [x] **T3.3** F-08 `POST /admin/orders` dan `PATCH /admin/orders/:id` (items replace, `final_total`, `confirmed_by_admin_id`, BR-04, `ORDER_LOCKED`).
- [x] **T3.4** F-09 `PATCH /admin/orders/:id/status` (isi `completed_at` saat `selesai`) dengan state machine BR-03 sebagai fungsi murni `canTransition(from,to)` + unit test semua kombinasi.
- [x] **T3.5** F-10 Payments: `POST/GET /admin/orders/:id/payments` (transaksi + `FOR UPDATE`, BR-05), semua error 422.
- [x] **T3.6** *(P1)* `DELETE /admin/payments/:id`, `GET /admin/payments`.
- [x] **T3.7** *(P1)* F-03 CRUD kategori & produk admin.
- [x] **T3.8** `scripts/seed.js` bagian 3–4: pelanggan dummy + **150–300 pesanan sintetis** dengan pembayaran konsisten (pakai service yang sama atau SQL yang menjaga BR-03/05). Kabari tim DS agar dapat menarik dataset.

## Fase 4 — Laporan (15–16 Des)

- [x] **T4.1** F-12 `GET /admin/reports/sales/summary` (BR-08) + validasi `from/to`.
- [x] **T4.2** `GET /admin/reports/sales/trend` (day/week/month, periode kosong = 0).
- [x] **T4.3** `GET /admin/reports/sales/top-products`.
- [ ] **T4.4** Verifikasi angka: bandingkan hasil API dengan hitungan manual (SQL/Excel) pada seed; dokumentasikan; samakan dengan perhitungan tim DS.
- [x] **T4.5** *(P1)* `GET /admin/dashboard`, `GET /admin/reports/export/orders.csv` (masking default).

## Fase 5 — Chatbot & integrasi AI (15–17 Des, paralel dengan Fase 4)

- [x] **T5.1** `integrations/genaiClient.js` (Axios, `baseURL=GENAI_BASE_URL`, header `X-API-Key`, timeout; fungsi `chatCustomer`, `chatOwner`, `predictIntent` opsional; mode mock jika env kosong).
- [x] **T5.2** `utils/region.js` (provinsi → wilayah, unit test) dan `reportService.buildSalesContext()` sesuai pemetaan `04` §10 (semua field sudah jelas). Tambah tes: Σ wilayah = `bulan_ini`; fallback templat deterministik bila GenAI gagal.
- [x] **T5.3** `modules/chatbot`: validasi, pemetaan request/response GenAI (`04` §10), pemetaan error→fallback (`02` §8.4), logging.
- [x] **T5.4** F-13 `POST /chatbot/customer` + F-15 simpan `chatbot_logs` (juga saat fallback/error; hitung `latency_ms`).
- [x] **T5.5** F-14 `POST /chatbot/owner` (bangun `sales_context` dari DB → `chat/owner`; fallback templat).
- [x] **T5.6** `GET /admin/chatbot/logs`.
- [x] **T5.7** Uji kegagalan: `GENAI_BASE_URL` salah, `GENAI_API_KEY` salah (401), timeout buatan, Space tidur → 200 + `fallback:true` dan log tercatat.
- [x] **T5.8** Uji integrasi dengan layanan GenAI asli (**bangunkan Space dulu & koordinasi dengan AI Engineer**); ukur latensi saat dingin vs hangat; cocokkan label intent.

## Fase 6 — Hardening, pengujian, dokumentasi (17–20 Des)

- [ ] **T6.1** Integration test Supertest untuk semua endpoint P0 (lihat `06-TESTING.md`), jalankan di `TEST_DATABASE_URL`.
- [x] **T6.2** Uji keamanan dasar: akses lintas role (matriks `04` §12), customer mengakses order orang lain, SQL injection pada `q`, token kedaluwarsa, payload besar, rate limit.
- [ ] **T6.3** Uji integrasi dengan frontend di URL deploy (CORS, header Authorization, alur utama end-to-end).
- [ ] **T6.4** Catat seluruh hasil uji di Google Sheets (format `06` §5); perbaiki bug; uji ulang.
- [x] **T6.5** Koleksi Postman/Thunder Client (atau OpenAPI sederhana) + `README.md` (setup lokal, env, deploy, contoh Axios, daftar endpoint, cara seed, struktur folder).
- [x] **T6.6** README bagian AI: perbandingan model/konfigurasi (dari AI Engineer), desain chatbot, evaluasi chatbot (sampel pertanyaan, hasil, fallback).
- [ ] **T6.7** Dokumen "Panduan penggunaan untuk owner" bagian API/Dashboard bersama frontend (alur: tambah pelanggan → catat pesanan → status → pembayaran → laporan).
- [ ] **T6.8** Demo ke owner; catat masukan; perbaiki.
- [ ] **T6.9** Cek akhir deploy: env production benar, `NODE_ENV=production`, seed tidak jalan otomatis, tidak ada secret di repo, `/health` hijau, CORS hanya origin resmi.

## Ringkasan ketergantungan

```
T0.* ─► T1.1 ─► T2.* ─► T3.* ─► T4.* ─┐
   └──► T1.2 ──────────────────────────┼─► T6.*
T0.4 ─► T5.1/5.2 (mock dulu) ─► T5.3..5.8 ┘
T3.8 (seed transaksi) ─► dibutuhkan T4.4, tim DS, T5.5
```

## Risiko khusus backend & mitigasi

| Risiko | Mitigasi |
|---|---|
| Timeout/cold start Vercel di panggilan layanan GenAI | Timeout 8 dtk, fallback, region `sin1` sama dengan DB, impor ringan |
| Koneksi DB habis di serverless | Pooler 6543, `max: 3`, tanpa prepared statement bernama |
| Kontrak API berubah saat frontend sudah jalan | Kontrak dikunci di `04`; perubahan = update dokumen + info tim |
| Definisi omzet berbeda dengan DS | Sepakati BR-08 sebelum Fase 4 selesai |
| Data owner (produk/foto/nota) belum ada | Seed placeholder + data sintetis berlabel; ganti saat data asli tiba |
| Kuota Gemini habis saat demo | Fallback FAQ statis + mode mock; siapkan skenario demo tanpa AI |
