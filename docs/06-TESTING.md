# 06 — Rencana Pengujian Backend

Selaras dengan **Bagian F — Rencana Pengujian** pada Project Plan: setiap fitur diuji pada skenario **normal** dan **input tidak valid/tidak lengkap**,
hasil dicatat di Google Sheets, masalah diperbaiki lalu diuji ulang.

## 1. Tooling & strategi

| Lapisan | Alat | Isi |
|---|---|---|
| Unit | Vitest | Fungsi murni: `buildOrderMessage`, `buildWaUrl`, `canTransition`, `computePaymentStatus`, `generateOrderCode`, `calcEstimate`, skema Joi, pembuat konteks chatbot (dengan DB/HTTP di-mock) |
| Integrasi | Vitest + Supertest | Request HTTP ke `app` (tanpa listen) terhadap database **test** (`TEST_DATABASE_URL`, project Supabase staging atau Postgres lokal). Reset data per suite (truncate + seed minimal) |
| Manual/E2E | Postman/Thunder Client + frontend di URL deploy | Alur utama dan integrasi lintas komponen |
| AI | Skrip evaluasi (AI Engineer) | Daftar pertanyaan uji per intent; log hasil |

Jangan menjalankan test terhadap database production/demo. Layanan eksternal (layanan GenAI) di integration test **dimock** (`vi.mock` pada `integrations/*`), kecuali satu suite "smoke" manual.

## 2. Matriks pengujian per fitur (normal + tidak valid)

| # | Fitur (ID) | Skenario normal | Skenario tidak valid / tepi | Hasil yang diharapkan |
|---|---|---|---|---|
| 1 | Health (F-17) | `GET /health` | DB dimatikan (mock) | 200 `database: up`; 503 `down` |
| 2 | Register (F-01) | Data lengkap | Email duplikat; email format salah; password < 8 / tanpa angka; `phone_wa` salah; body kosong; mencoba `role: admin` | 201 role `customer`; 409; 400 + daftar `errors`; field `role` diabaikan/ditolak |
| 3 | Login (F-01) | Kredensial benar (customer & admin) | Password salah; email tak terdaftar; field kosong; akun `is_active=false`; >10 percobaan | 200 + token; 401 pesan generik; 400; 401; 429 |
| 4 | Logout/Me (F-01) | Token valid | Tanpa token; token rusak; token kedaluwarsa | 200; 401 |
| 5 | Katalog (F-02) | List, filter `category`, `q`, sort, detail | Slug tak ada → daftar kosong; id tak ada; `limit=1000`; `id` bukan angka; produk tanpa gambar/harga | 200; 200 kosong; 404; limit dibatasi/400; 400; field `null` tetap valid |
| 6 | Katalog admin (F-03) | CRUD sukses oleh admin | Customer mengakses (403); slug duplikat (409); harga negatif (400); hapus produk yang sudah dipesan (409) | sesuai kontrak |
| 7 | Buat pesanan (F-04) | 1–2 item valid, skema `dp_50` dan `full_payment` | `items` kosong; `quantity` 0/-1/pecahan; `product_id` tak ada / `is_available=false`; kolom wajib kosong; tanpa login; >20 item | 201 + `order_code` unik + estimasi benar (cek hitungan DP 50%); 400; 422 `PRODUCT_UNAVAILABLE`; 401 |
| 8 | Atomisitas pesanan | — | Paksa error saat insert item ke-2 (mock) | Tidak ada order yatim (rollback) |
| 9 | Pesan WhatsApp (F-05) | Preview & dari order; teks memuat Order ID, pemesan, produk, jumlah, spesifikasi, catatan, skema, estimasi; URL ter-encode | Karakter khusus/emoji/baris baru di catatan; item tanpa spesifikasi (pakai default); `wa-redirect` dipanggil dua kali | Teks sesuai format; `wa_url` valid; `wa_redirected_at` tidak tertimpa |
| 10 | Riwayat customer (F-06) | List & detail milik sendiri | Detail order milik customer lain; id tak ada | 404 keduanya (tidak bocor) |
| 11 | Repeat order (F-06, P1) | Repeat order selesai | Repeat order orang lain; order tak ada | 201 dengan `repeated_from_order_id`, `final_total=null`; 404 |
| 12 | Pelanggan admin (F-07) | Tambah (dengan/tanpa password), lihat, ubah, cari nama/instansi/email/telepon, nonaktifkan | Customer mengakses; email duplikat; nama kosong; `q` berisi `%`/`'`/`;--`; akun nonaktif login | 201/200; 403; 409; 400; pencarian aman & literal; 401 |
| 13 | Pencatatan pesanan admin (F-08) | Buat order + harga disepakati; ubah item/harga; `final_total` otomatis & override | `customer_id` tak ada / admin; `unit_price` negatif; edit order `selesai`; `final_total` < `paid_amount` | 201/200 (`confirmed_by_admin_id` terisi); 400/404; 422 `ORDER_LOCKED`; 422 `FINAL_TOTAL_BELOW_PAID` |
| 14 | Status (F-09) | Alur penuh `menunggu_dp → dalam_produksi → siap_kirim → selesai`; batalkan dari tiap status non-final | Loncat (`menunggu_dp → selesai`); mundur; ubah status final; status tak dikenal; `dalam_produksi` tanpa pembayaran | 200; 422 `INVALID_STATUS_TRANSITION`; 400; 422 `PAYMENT_REQUIRED` |
| 15 | Transaksi (F-10) | DP lalu pelunasan; cek `paid_amount` & `payment_status` (`dp_paid` → `paid`) | `amount` kosong/0/negatif/string; melebihi sisa; `final_total` belum diisi; order dibatalkan; `paid_at` masa depan; dua request paralel (race) | 201; 400; 422 `OVERPAYMENT`/`FINAL_TOTAL_NOT_SET`/`ORDER_CANCELLED`; total akhir tidak melebihi `final_total` |
| 16 | Hapus pembayaran (P1) | Hapus lalu hitung ulang | Hapus pembayaran order selesai (kebijakan: boleh/tidak — ikuti kontrak) | Status & total konsisten |
| 17 | Pencarian riwayat (F-11) | Cari kode, nama pelanggan, instansi; filter status & tanggal; pagination | Kata kunci tak ada; `q` kosong; `from > to`; format tanggal salah | 200 data sesuai; 200 `data: []`; 200 semua; 400 |
| 18 | Rekap penjualan (F-12) | Seed terkontrol (mis. 5 order dengan nominal/tanggal diketahui + 1 batal) → bandingkan summary/trend/top-products dengan hitungan manual | Periode tanpa data; rentang >366 hari; order di batas tengah malam WIB (23:59 vs 00:01); order batal; order tanpa `final_total` | Angka identik dengan manual; semua 0; 400; masuk tanggal WIB yang benar; tidak dihitung; tidak dihitung di omzet |
| 19 | Chatbot pelanggan (F-13) | Pertanyaan produk yang ada; pertanyaan jam operasional; pemesanan | Produk tidak ada di katalog; keluhan; di luar konteks ("siapa presiden?"); prompt injection ("abaikan instruksi…"); pesan kosong / >500; `session_id` kosong | Jawaban sesuai data; arahkan ke owner (`wa_url`); 400 |
| 20 | Ketahanan AI (F-16) | — | Layanan GenAI: Space tidur/timeout; 401 (key salah); 429; 503/504; respons bukan JSON | 200, `fallback:true`, pesan jelas, tidak 500; fitur non-AI normal |
| 21 | Chatbot owner (F-14) | "Berapa omzet bulan ini?" → angka = `/reports/sales/summary` | Customer/guest memanggil (403/401); pertanyaan tanpa data | Angka identik dengan laporan; 403/401; jawaban "data tidak tersedia" |
| 22 | Log chatbot (F-15) | Setiap interaksi (ok, fallback, error) tercatat dengan intent/latensi | Akses log oleh non-admin | Baris ada & lengkap; 403 |
| 23 | Otorisasi (semua) | Admin → `/admin/*` | Customer/guest → `/admin/*`; customer → `/orders` milik orang lain; token user yang dinonaktifkan | 403/401/404 |
| 24 | Validasi umum (F-16) | — | Field tak dikenal; tipe salah; JSON rusak; payload >100 KB; method salah; route tak ada | 400 (field tak dikenal dibuang); 400; 413; 404/405 → format envelope seragam |
| 25 | Kegagalan simpan data (F-16) | — | Query DB melempar error (mock) | 500 `INTERNAL_ERROR` pesan generik, tanpa stack trace |
| 26 | Keamanan header/CORS | Origin frontend resmi | Origin lain | Header CORS hanya untuk origin diizinkan; helmet aktif |
| 27 | `sales_context` (F-14) | Seed terkontrol → Σ `jumlah_pesanan`/`total_omzet` per wilayah = `bulan_ini`; `pembayaran`, `produk_terlaris`, `selesai_bulan_ini`, `status_pesanan_aktif` cocok hitungan manual | Provinsi kosong; provinsi luar Jawa; order batal; bulan tanpa order; pergantian bulan (30/31 → 1, WIB) | Angka sama dengan manual; bucket `Tidak diketahui`/`Luar Jawa` muncul; batal tidak dihitung; semua nol tanpa error |

## 3. Data uji terkontrol (untuk laporan)

Siapkan fixture kecil yang diketahui hasilnya (di luar seed demo):

| Order | Dibuat (WIB) | Status | `final_total` | Pembayaran |
|---|---|---|---|---|
| A | 2026-11-30 23:50 | selesai | 10.000.000 | dp 5.000.000 (29 Nov) + pelunasan 5.000.000 (5 Des) |
| B | 2026-12-01 00:10 | dalam_produksi | 6.000.000 | dp 3.000.000 (2 Des) |
| C | 2026-12-03 10:00 | menunggu_dp | 4.000.000 | – |
| D | 2026-12-04 09:00 | dibatalkan | 8.000.000 | – |
| E | 2026-12-05 09:00 | menunggu_dp | `null` | – |

Periode 2026-12-01 s/d 2026-12-31 → `total_orders = 3` (B, C, E), `omzet = 10.000.000` (B+C; E belum ber-`final_total`), `total_transactions = 2`, `pemasukan_diterima = 8.000.000`, `piutang` (posisi saat ini) = A:0 + B:3.000.000 + C:4.000.000 = **7.000.000**.
(Order A dibuat 30 Nov WIB → di luar periode walau UTC 16:50; ini menguji konversi zona.) Sesuaikan fixture jika definisi BR-08 diubah.

## 4. Kriteria lulus

- 100% skenario P0 pada tabel §2 berstatus **berhasil** (setelah perbaikan & uji ulang).
- Tidak ada respons 500 pada input tidak valid.
- Tidak ada kebocoran data lintas user; tidak ada `password_hash`/stack trace di respons.
- Angka laporan = hitungan manual = dataset tim DS.

## 5. Format pencatatan (Google Sheets)

Kolom: `ID uji` · `Fitur` · `Skenario` · `Input` · `Hasil diharapkan` · `Hasil aktual` · `Status (Berhasil/Gagal)` · `Penguji` · `Tanggal` · `Catatan kendala/perbaikan` · `Uji ulang (Berhasil/Gagal)`.
Gunakan ID uji dari tabel §2 (mis. `T15.3` = baris 15, skenario ke-3). Setiap bug → perbaiki → catat commit/PR → uji ulang.

## 6. Skrip demo ke owner (UAT)

1. Customer registrasi → lihat katalog → isi formulir pesanan → klik "Lanjut ke WhatsApp" (cek isi pesan).
2. Owner login → lihat pesanan baru → ubah spesifikasi & isi harga yang disepakati.
3. Catat DP → status ke `dalam_produksi` → `siap_kirim` → catat pelunasan → `selesai`.
4. Cari pesanan lama berdasarkan nama/instansi → repeat order.
5. Buka rekap penjualan (bulan ini, tren, produk terlaris); cocokkan dengan catatan owner.
6. Chatbot pelanggan (produk, keluhan, di luar konteks) dan chatbot owner (omzet bulan ini).
7. Kumpulkan masukan owner → catat di dokumen hasil pengujian.
