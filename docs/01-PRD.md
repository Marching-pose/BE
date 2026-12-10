# 01 — PRD Backend: Marching Pose Order Management & Sales Report API

| | |
|---|---|
| Proyek | Asah 2026 Capstone — ID Tim **A26-CS056** |
| UMKM | Marching Pose (peralatan & seragam drumband) |
| Use case | Sistem Manajemen Pesanan dan Laporan Penjualan Berbasis AI |
| Cakupan dokumen | **Backend API** (Express + Supabase + Vercel) |
| Status | Draft v1 |

---

## 1. Latar belakang & tujuan

Marching Pose mencatat pesanan, pelanggan, dan transaksi secara manual (nota + WhatsApp). Akibatnya pencarian riwayat,
repeat order, dan rekap penjualan lambat. Pelanggan juga belum punya katalog terpusat.

**Tujuan backend**: menyediakan API terpusat yang
1. melayani katalog produk dan pembuatan pesanan pelanggan (plus pembuat pesan WhatsApp otomatis),
2. memungkinkan owner mengelola pelanggan, pesanan, status, pembayaran (DP/pelunasan), dan melihat riwayat,
3. menghitung rekap penjualan dari data transaksi,
4. menjembatani chatbot (intent classifier + Gemini) secara aman melalui backend,
5. menyimpan semua data secara persisten di PostgreSQL (Supabase), termasuk riwayat chatbot.

Hasil akhir adalah **MVP untuk demo & validasi owner**, bukan sistem produksi komersial.

## 2. Pengguna & hak akses

| Aktor | Deskripsi | Akses |
|---|---|---|
| Guest | Pengunjung belum login | Katalog, info toko, testimoni, chatbot pelanggan, preview pesan WA, register/login |
| Customer | Pelanggan terdaftar (`role=customer`) | Guest + buat pesanan, lihat riwayat pesanannya sendiri, repeat order, ubah profil |
| Admin/Owner | Pemilik (`role=admin`) | Semua data: pelanggan, pesanan, pembayaran, laporan, chatbot owner, log chatbot |
| Sistem lain | Frontend, layanan GenAI (tim AI Engineer), Streamlit/DS | Konsumsi API sesuai kontrak |

## 3. Ruang lingkup

### 3.1 Termasuk (in scope)
REST API, autentikasi, otorisasi per role, validasi, penanganan error, database + migration + seed, orkestrasi chatbot,
generator pesan WhatsApp, laporan penjualan, ekspor dataset untuk Data Science, deploy ke Vercel + Supabase, dokumentasi API & pengujian.

### 3.2 Tidak termasuk (sesuai Project Plan)
1. Integrasi otomatis dengan jasa pengiriman.
2. Pengelolaan stok bahan baku/inventaris produksi.
3. Otomatisasi proses produksi.
4. Aplikasi mobile Android/iOS.
5. Layanan produksi komersial penuh.

Di luar repo ini: UI/frontend, pelatihan & serving model intent (FastAPI), dashboard Streamlit, analisis Data Science.
Pembayaran **tidak** lewat payment gateway — owner mencatat pembayaran secara manual setelah menerima dana.

## 4. Alur utama

```
Customer buka web → lihat katalog → (login) → isi formulir pesanan
 → backend simpan pesanan (menunggu_dp) + buat pesan WhatsApp → customer chat owner di WhatsApp
 → owner & customer sepakat spesifikasi + harga → owner (dashboard) input harga final
 → customer bayar DP → owner catat pembayaran → status dalam_produksi → siap_kirim → selesai
 → data transaksi masuk rekap penjualan → dipakai DS & chatbot owner
```

## 5. Kebutuhan fungsional

Prioritas: **P0** = wajib MVP (ada di Project Plan / checklist Asah), **P1** = sangat disarankan, **P2** = jika waktu tersisa.
Detail endpoint ada di `04-API-CONTRACT.md`.

| ID | Fitur | Pri | Akses | Acceptance criteria ringkas |
|---|---|---|---|---|
| F-01 | Autentikasi (register, login, logout, me) | P0 | Guest/All | Register membuat customer; login mengembalikan JWT; kredensial salah/kosong ditolak; logout sukses; role admin tidak bisa dibuat lewat register |
| F-02 | Katalog publik (kategori & produk) | P0 | Guest | List + filter kategori + pencarian + pagination; detail produk; hanya `is_available` secara default |
| F-03 | CRUD katalog oleh admin | P1 | Admin | Admin tambah/ubah/hapus kategori & produk; produk yang sudah dipakai order tidak bisa dihapus (409) |
| F-04 | Buat pesanan (formulir pelanggan) | P0 | Customer | Menyimpan order + items dalam 1 transaksi; `order_code` unik; estimasi total & DP dihitung; status awal `menunggu_dp`; respons memuat pesan WA + `wa_url` |
| F-05 | Generator pesan WhatsApp | P0 | Guest/Customer | Pesan memuat Order ID, identitas, produk, jumlah, spesifikasi, catatan, skema bayar, estimasi; endpoint preview tanpa menyimpan; `wa_redirected_at` tercatat |
| F-06 | Riwayat pesanan customer & repeat order | P0/P1 | Customer | Customer hanya melihat pesanannya; repeat membuat order baru dengan `repeated_from_order_id` (repeat = P1) |
| F-07 | Manajemen data pelanggan | P0 | Admin | Tambah, lihat, ubah, cari (nama/instansi/email/telepon), nonaktifkan |
| F-08 | Pencatatan & pengelolaan pesanan | P0 | Admin | Admin membuat/mengubah pesanan, mengisi spesifikasi, harga satuan, `final_total`, `admin_notes`; `confirmed_by_admin_id` terisi |
| F-09 | Pengelolaan status pesanan | P0 | Admin | Transisi sesuai state machine (BR-03); transisi tidak valid ditolak 422 |
| F-10 | Pengelolaan transaksi (DP/pelunasan) | P0 | Admin | Pembayaran disimpan di tabel `payments`; `paid_amount` & `payment_status` ter-update atomik; nominal tidak valid/melebihi sisa ditolak |
| F-11 | Pencarian riwayat pesanan | P0 | Admin | Cari berdasarkan nama pelanggan, instansi, atau ID pesanan + filter status/tanggal; hasil kosong → daftar kosong (bukan error) |
| F-12 | Rekap laporan penjualan | P0 | Admin | Total pesanan, omzet, pemasukan diterima, piutang, tren, produk terlaris; hasil sama dengan hitungan manual |
| F-13 | Chatbot pelanggan | P0 | Guest/Customer | Pesan diteruskan ke layanan GenAI (`chat/customer`); jawaban, intent, handoff, dan tautan WA dikembalikan; fallback bila layanan gagal; keluhan/di luar konteks diarahkan ke owner |
| F-14 | Chatbot owner | P0 | Admin | Backend mengirim `sales_context` dari database ke `chat/owner`; angka sesuai data DB; fallback jawaban templat bila layanan gagal |
| F-15 | Riwayat chatbot tersimpan | P0 | Sistem/Admin | Setiap percakapan masuk `chatbot_logs` (termasuk intent, status, latensi); admin dapat melihat log |
| F-16 | Validasi & penanganan error | P0 | Semua | Joi di semua input; format error seragam; error DB/AI → pesan jelas |
| F-17 | Health check | P0 | Public | `GET /api/v1/health` melaporkan status API & koneksi DB |
| F-18 | Info toko & testimoni | P1/P2 | Guest | Info toko dari `store-info.json`; testimoni `is_published=true` |
| F-19 | Profil & ganti password | P1 | Customer | Email tidak dapat diubah; ganti password butuh password lama |
| F-20 | Dashboard ringkas admin | P1 | Admin | Hitungan per status, omzet bulan ini, 5 pesanan terbaru |
| F-21 | Ekspor dataset untuk Data Science | P1 | Admin | CSV pesanan/item/pembayaran dengan data pelanggan disamarkan opsional |
| F-22 | Endpoint insight dari Data Science | P2 | Admin | Lihat Keputusan Terbuka D5 |

## 6. Aturan bisnis (Business Rules)

**BR-01 Kode pesanan** — Format `MP-YYMMDD-XXXX` (tanggal Asia/Jakarta, `XXXX` 4 karakter acak dari `ABCDEFGHJKLMNPQRSTUVWXYZ23456789`). Unik; jika bentrok (kode error `23505`), generate ulang maksimal 5 kali.

**BR-02 Estimasi** — Saat customer membuat order: `unit_price_snapshot = products.base_price ?? 0`, `subtotal = unit_price × quantity`, `estimated_total = Σ subtotal`.
`estimated_dp_amount = estimated_total × 50%` jika `payment_scheme = dp_50`, selain itu `0`. Estimasi **bukan** harga final. Jika `material_spec`/`size_spec` kosong, isi dari `default_material`/`default_size_info` produk.

**BR-03 State machine status pesanan**

```
menunggu_dp ──► dalam_produksi ──► siap_kirim ──► selesai
     │                │                │
     └────────────────┴────────────────┴──► dibatalkan
```
`selesai` dan `dibatalkan` bersifat final. Transisi ke `dalam_produksi` mensyaratkan `paid_amount > 0` (DP sudah tercatat).
Pesanan `dibatalkan` tidak menerima pembayaran baru dan tidak dihitung di omzet.

**BR-04 Harga final** — Diisi admin setelah kesepakatan di WhatsApp. Saat admin mengubah item/harga: `subtotal = unit_price × quantity`, `final_total = Σ subtotal` kecuali admin mengirim `final_total` eksplisit (misal diskon). Mengisi harga menyetel `confirmed_by_admin_id`.

**BR-05 Pembayaran** — Pembayaran hanya dapat dicatat jika `final_total` sudah terisi (> 0) dan order tidak `dibatalkan`. `amount > 0` dan `amount ≤ final_total − paid_amount`.
Setelah insert: `paid_amount = Σ payments.amount`; `payment_status`: `unpaid` bila 0, `paid` bila `paid_amount ≥ final_total`, selain itu `dp_paid`.
Update dilakukan dalam transaksi dengan `SELECT … FOR UPDATE` pada baris order untuk mencegah race condition.

**BR-06 Repeat order** — Menyalin item (nama, kategori, jumlah, spesifikasi, catatan) dari order lama ke order baru berstatus `menunggu_dp`, mengisi `repeated_from_order_id`. Harga satuan lama dipakai sebagai estimasi; `final_total` dikosongkan (negosiasi ulang). Customer hanya boleh me-repeat pesanannya sendiri.

**BR-07 Snapshot** — `order_items` menyimpan snapshot nama produk, kategori, dan harga; perubahan/hapus produk tidak mengubah riwayat.

**BR-08 Definisi laporan** (harus sama dengan perhitungan tim Data Science — sinkronkan!)
- `total_orders` = jumlah order **bukan `dibatalkan`** dengan `created_at` dalam periode (tanggal Asia/Jakarta, inklusif).
- `omzet` = Σ `final_total` order tersebut (yang `final_total`-nya sudah terisi).
- `total_transactions` = jumlah baris `payments` dengan `paid_at` dalam periode.
- `pemasukan_diterima` = Σ `payments.amount` dengan `paid_at` dalam periode (arus kas).
- `piutang` = Σ (`final_total − paid_amount`) order non-batal berstatus `payment_status ≠ paid` (posisi saat ini, tidak terpengaruh periode).
- Default periode: bulan berjalan. Maksimum rentang 366 hari.

**BR-09 Akses data** — Customer hanya dapat mengakses data miliknya (`customer_id = user.id`); akses ke milik orang lain → **404** (bukan 403) agar ID tidak bisa ditebak.

**BR-10 Chatbot** — Chatbot dijalankan oleh layanan GenAI tim AI Engineer (intent → RAG / handoff ke owner / penolakan). Backend meneruskan pesan, menyimpan riwayat, dan menyediakan fallback bila layanan gagal. Chatbot owner hanya untuk admin; backend mengirim `sales_context` hasil query database sehingga angka tidak berasal dari model. Semua interaksi dicatat. Kegagalan layanan AI tidak boleh menjatuhkan fitur lain.

**BR-11 Privasi** — Data nota/pelanggan asli disamarkan untuk dataset. Ekspor dataset: nama & telepon pelanggan dimasking secara default. Data dummy diberi label jelas (`is_dummy` tidak ada di skema; gunakan domain email `@example.test` untuk pelanggan dummy).

**BR-12 Akun pelanggan buatan admin** — Jika admin menambah pelanggan tanpa password, sistem membuat password acak dan mengembalikannya satu kali sebagai `temporary_password`.

**BR-13 Wilayah & penyelesaian** — Pesanan menyimpan `shipping_province` (pilihan provinsi di formulir/admin) yang dipetakan ke `wilayah` laporan (lihat `04` §10). `completed_at` diisi otomatis saat status menjadi `selesai`.

## 7. Kebutuhan non-fungsional

- **Keamanan**: `helmet`, CORS allowlist dari env, bcrypt (cost 10), JWT kedaluwarsa 1 hari, rate limit (login 10/15 menit/IP, chatbot 20/menit/IP, umum 200/menit/IP), body limit 100 KB, RLS aktif di semua tabel Supabase, koneksi DB hanya dari backend.
- **Keandalan**: semua error tertangani oleh error handler global; timeout eksternal (intent 4 dtk, Gemini 8 dtk); fallback chatbot; transaksi untuk operasi multi-tabel.
- **Performa**: target p95 < 800 ms untuk endpoint non-AI pada data demo; query list wajib pagination + index (lihat `03-DATABASE.md`).
- **Observabilitas**: log request (tanpa data sensitif), `request_id`, log error terstruktur; `GET /health`.
- **Kompatibilitas**: dapat berjalan lokal (`npm run dev`) dan di Vercel (serverless) dengan kode yang sama.
- **Dokumentasi**: kontrak API (`04`), README, koleksi Postman/Thunder Client, hasil uji di Google Sheets.

## 8. Pemetaan Checklist Teknis Asah (Main Quest) → Deliverable Backend

| Checklist | Status awal* | Deliverable backend |
|---|---|---|
| Front-end & Back-end terpisah, terhubung via networking call | ☐ | Repo backend terpisah, CORS allowlist, base URL via env di frontend |
| Back-end Express + URL API sesuai konvensi (`/api/v1/resource`) | ☐ | Semua route di `/api/v1/*` (aturan #1) |
| Networking calls menggunakan Axios | ☐ | Sisi frontend; backend menyediakan contoh pemanggilan Axios di README. Adapter ke layanan AI juga memakai Axios |
| Data tersimpan persisten | ☐ | Supabase PostgreSQL + migration + seed |
| Layanan Gen AI diakses melalui Backend | ☐ | Modul `chatbot` + `integrations/genaiClient.js` memanggil layanan GenAI dengan `X-API-Key`; key hanya di env server |
| Hasil tim Data Science tampil pada fitur relevan | ☐ | Rekap penjualan (F-12), ekspor dataset (F-21), insight (F-22/D5) |
| Riwayat hasil layanan Gen AI tersimpan di database | ☐ | Tabel `chatbot_logs` (F-15) |
| Backend memvalidasi data dengan schema validation (Joi) | ☐ | Middleware `validate(schema)` di semua endpoint |
| Menangani kegagalan aplikasi, Gen AI, DS dengan pesan jelas | ☐ | `errorHandler` global + fallback chatbot (F-16) |
| Kontrak API/format data disepakati dengan tim Gen AI & DS | ☐ | `04-API-CONTRACT.md` bagian 10 (kontrak layanan GenAI) + definisi laporan BR-08 → kirim ke tim, minta persetujuan |
| Aplikasi di-deploy ke free tier | ☐ | Vercel (API) + Supabase (DB) |

\* Status awal mengacu pada screenshot checklist yang kamu kirim (item Vite, CSS framework, mockup, responsif, Git sudah tercentang — itu milik frontend).

## 9. Pemetaan ke fitur Project Plan (Bagian B)

Landing page & profil → F-18 (data) · Katalog → F-02/F-03 · Formulir pemesanan → F-04 · Autentikasi pelanggan/admin → F-01 · Manajemen pelanggan → F-07 · Pencatatan pesanan → F-08 · Status → F-09 · Transaksi → F-10 · Pencarian riwayat → F-11 · Rekap penjualan → F-12 · Chatbot → F-13/F-14/F-15 · REST API model AI → konsumsi di modul chatbot · Validasi & error → F-16 · Generator WA → F-05 · Integrasi & pengujian → `05`, `06`.

## 10. Asumsi & Keputusan Terbuka (dengan default)

Pakai default di bawah kecuali saya mengubahnya. Tandai di PR jika default dipakai.

| ID | Pertanyaan | Default |
|---|---|---|
| D1 | Apakah customer wajib login untuk membuat pesanan? | **Ya** (`orders.customer_id` NOT NULL). Preview pesan WA boleh tanpa login |
| D2 | Definisi omzet | Lihat BR-08. Konfirmasi ke tim DS |
| D3 | Pelanggan buatan admin tanpa email | Email **tetap wajib** (skema `UNIQUE NOT NULL`); owner mengisi email atau placeholder `nama@example.test` |
| D4 | Syarat ke `dalam_produksi` | Wajib ada pembayaran (`paid_amount > 0`) |
| D5 | Cara menampilkan hasil DS di web utama | MVP: tautan ke Streamlit + endpoint `GET /admin/reports/*` dari data DB. Jika DS menyediakan JSON insight, simpan di tabel `analytics_insights` (opsional, belum ada di migration) |
| D6 | Kontrak layanan GenAI | **Sudah ada** dari AI Engineer (`04` §10). Menunggu: skema lengkap `sales_context` dan daftar label intent |
| D7 | Info toko (alamat, jam operasional, nomor WA owner, profil) | Placeholder di `store-info.json` + `OWNER_WHATSAPP_NUMBER`; **minta data asli ke owner** |
| D8 | Upload gambar produk | Hanya simpan `image_url` (URL gambar). Supabase Storage = P2 |
| D9 | Gemini | Dipanggil oleh layanan GenAI, bukan backend; backend tidak butuh `GEMINI_API_KEY` |
| D10 | Tipe waktu | `timestamptz` (menyimpang dari diagram `timestamp` agar aman lintas zona) |
| D11 | Session login | JWT stateless 1 hari tanpa refresh token; logout = klien membuang token |
| D12 | Sumber `omzet_per_wilayah_bulan_ini` & `selesai_bulan_ini` | **Diputuskan**: kolom baru `orders.shipping_province` dan `orders.completed_at` (migration `002`). Bucket wilayah: `D.I. Yogyakarta`, `Jawa Non-DIY` (dari contoh GenAI), `Luar Jawa` & `Tidak diketahui` (asumsi, konfirmasi ke AI Engineer). FE perlu menambah pilihan provinsi di formulir |

## 11. Kriteria keberhasilan MVP (backend)

- Seluruh fitur P0 berjalan end-to-end bersama frontend di URL deploy (Vercel + Supabase).
- Alur utama (bagian 4) dapat didemokan ke owner tanpa error.
- Semua skenario uji di `06-TESTING.md` untuk P0 berstatus berhasil dan tercatat.
- Angka laporan cocok dengan hitungan manual dan dataset tim Data Science.
- Layanan AI dimatikan → aplikasi tetap berfungsi, chatbot menampilkan fallback.
