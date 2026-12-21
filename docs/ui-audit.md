# Audit UI/UX — Purchase App

**Tanggal audit:** 10 Desember 2026
**Metode:** Playwright headless (Chromium), viewport 1440×1000 dan 390×844, ditambah pengukuran DOM untuk overflow, lebar tabel, dan target sentuh.
**Baseline:** `main` setelah commit CRUD master data (`3490469`).
**Screenshot baseline:** `docs/ui-screenshots/before/`. **Screenshot akhir:** `docs/ui-screenshots/after/`.

## Ringkasan

Aplikasi berfungsi, tetapi tampilan masih memakai shell starter kit dan belum siap dipakai di HP.

| Temuan lintas halaman | Dampak |
|---|---|
| Topbar + subnav horizontal, bukan sidebar | Navigasi terpotong di 390 px; item “Pembelian” keluar layar |
| Tabel desktop dipertahankan di HP | Overflow horizontal 549–911 px; kolom aksi dan status terpotong |
| Tidak ada tampilan kartu untuk daftar | Data utama tidak bisa dipindai di HP |
| Tidak ada filter/search di daftar transaksi | Pengguna harus mencari manual di 434 supplier purchase |
| Loading hanya spinner tabel | Layout shift dan state kosong tidak informatif |
| Aksi Edit/Hapus berupa tombol kecil berulang | Target sentuh 24 px, jauh di bawah 44 px |
| Status memakai `Tag` AntD default | Warna dan istilah tidak konsisten antar halaman |
| Form modal satu kolom tanpa pengelompokan | Field panjang, label teknis, validasi bawaan berbahasa Inggris |
| Dashboard masih placeholder starter | Tidak memberi gambaran pekerjaan yang harus dilakukan |
| Login masih membawa copy marketing starter | Tidak sesuai konteks aplikasi internal, campur bahasa Inggris/Indonesia |

**Overflow horizontal terukur (viewport 390 px):**

| Halaman | `scrollWidth` | Tabel (`client`/`scroll`) |
|---|---:|---|
| Dashboard | 549 px | — |
| Purchase Request | 615 px | 358 / 599 px |
| Purchase Batch | 735 px | 358 / 719 px |
| Pembelian | 911 px | 358 / 895 px |
| Master Data | 549 px | 358 / 358 px (tabs yang melebar) |

## Temuan per halaman

### Login

| Severity | Temuan |
|---|---|
| Tinggi | Copy masih dari starter kit (“Auth, kept intentionally minimal…”, “Looking for production-ready auth?”), tidak relevan untuk aplikasi purchase. |
| Tinggi | Bahasa campur: judul Indonesia, tombol “Sign in”, pesan proses “One moment…”. |
| Sedang | Tidak ada state error yang menonjol; error hanya teks kecil di bawah field. |
| Sedang | Tidak ada tombol lihat password dan tidak ada petunjuk password manager selain atribut autocomplete. |
| Rendah | Panel kanan memakan 50% layar desktop untuk konten marketing yang tidak dipakai. |

### Dashboard

| Severity | Temuan |
|---|---|
| Tinggi | Masih placeholder “Your dashboard is ready” dan menyuruh membuka file source. |
| Tinggi | Tidak ada ringkasan pekerjaan: PR menunggu, batch aktif, draft pembelian, atau master data. |
| Sedang | Tidak ada quick action sesuai role. |
| Rendah | Empty state memakai markup khusus yang tidak konsisten dengan halaman lain. |

### Purchase Request

| Severity | Temuan |
|---|---|
| Tinggi | Tabel 599 px di dalam layar 390 px; kolom status/aksi terpotong. |
| Tinggi | Aksi Cancel/Hapus/Approve/Reject berupa deretan tombol kecil; target sentuh 24 px. |
| Tinggi | Tidak ada konfirmasi yang menyebut nomor request dan konsekuensi untuk cancel/delete. |
| Sedang | Konfirmasi memakai “Batalkan request ini?” tanpa identitas objek. |
| Sedang | Tidak ada pencarian atau filter status. |
| Sedang | Form create tidak dikelompokkan; gudang pemohon/sumber, divisi, produk, qty, catatan tampil sebagai satu daftar panjang. |
| Sedang | Validasi memakai pesan bawaan AntD (Inggris) dan tidak fokus ke error pertama. |
| Rendah | Status masih `approved`/`submitted`, bukan label Indonesia yang konsisten. |

### Purchase Batch

| Severity | Temuan |
|---|---|
| Tinggi | Tabel 719 px di layar 390 px; target CBM/total/dibuat/aksi terpotong. |
| Tinggi | 34 target sentuh berukuran di bawah 44 px pada satu halaman. |
| Tinggi | Hapus batch memakai Popconfirm pendek; konsekuensi menghapus compatibility row `purchases` tidak terlihat jelas di HP. |
| Sedang | Tidak ada pencarian/filter tipe batch. |
| Sedang | Form modal mencampur identitas batch, negara, tanggal, kurs, dan target CBM tanpa seksi. |
| Sedang | Input tanggal memakai `input[type=date]` native tanpa styling dan tanpa helper format. |
| Rendah | Angka CBM tidak konsisten jumlah desimalnya (0, 0,005, 3,957). |

### Pembelian (Supplier Purchase)

| Severity | Temuan |
|---|---|
| Tinggi | Tabel 895 px di layar 390 px; nama supplier dan total terpotong. |
| Tinggi | `Kelola` hanya tombol kecil 24 px; tidak ada menu aksi yang ringkas. |
| Tinggi | Drawer detail lebar tetap 720 px; di HP menjadi sempit/terpotong. |
| Tinggi | Form tambah item memakai layout inline dengan lima field; di HP berdesakan dan tidak bisa dipakai. |
| Sedang | Finalisasi memakai Popconfirm singkat; tidak menjelaskan bahwa detail dan snapshot BOM dibuat permanen. |
| Sedang | Tidak ada peringatan bahwa destination harus lengkap sebelum finalisasi. |
| Sedang | Tidak ada pencarian/filter status pada 434 baris. |
| Sedang | Ringkasan detail memakai `Descriptions bordered`, terasa kotak-kotak dan tidak punya hierarki angka. |
| Rendah | `Cancel`, `Finalisasi`, `Kelola` bercampur bahasa dan gaya. |

### Master Data

| Severity | Temuan |
|---|---|
| Tinggi | Tabs melebar 549 px; tab Warehouse/Division/Category/Type/Unit/Pengajuan tidak terjangkau tanpa scroll halaman. |
| Tinggi | Tabel produk memaksa 11 kolom; di HP hanya Nama dan Foto yang terlihat, kolom lain terpotong. |
| Tinggi | Semua baris produk menampilkan dua tag “Front kosong/Side kosong”, memenuhi layar dengan informasi berulang. |
| Sedang | Search global di header tidak konsisten dengan tab: placeholder “Cari di tab aktif” tetapi posisinya di atas tabs. |
| Sedang | CRUD divisi/tipe/satuan/gudang memakai modal yang sama tanpa pengelompokan field. |
| Sedang | Baris tabel bisa diklik untuk edit tanpa affordance; di HP tidak ada aksi eksplisit. |
| Sedang | Empty/error/loading per tab tidak konsisten; error hanya Alert, loading spinner tabel. |
| Rendah | Status foto “Lengkap/Belum lengkap” memakai warna success/warning default AntD, bukan status tag bersama. |

### Halaman yang belum ada

Saat audit awal, halaman detail Purchase, Marking Code, Audit Event, dan Rekonsiliasi **belum memiliki route/UI**. Keempat halaman tersebut kemudian ditambahkan pada tahap lanjutan (11 Desember 2026) dan sekarang tercakup dalam screenshot akhir.

## Temuan di luar scope

1. **Halaman detail Purchase, Marking Code, Audit Event, dan Rekonsiliasi awalnya belum ada.** Sudah ditambahkan pada tahap lanjutan. Fitur tulis marking code (generator, PDF/QR, hapus) sekarang tersedia untuk detail yang memiliki `supplier_purchase_id`; 38 detail legacy belum terhubung.
2. **API daftar mengembalikan seluruh data tanpa pagination server-side.** UI melakukan pagination dan pencarian client-side; untuk 846 produk dan 434 pembelian ini cukup untuk sekarang, tetapi akan berat saat data bertambah.
3. **Data received/remaining/stored belum tersedia di API purchase.** Progress monitoring belum bisa ditampilkan tanpa endpoint baru.
4. **Kontrak README vs CRUD master data:** README menyatakan master data existing read-only, tetapi CRUD Divisi/Tipe/Satuan/Gudang menulis langsung. Perlu keputusan arsitektur; sudah di-commit terpisah sebelum pekerjaan UI.
5. **CI GitHub Actions tidak menyediakan service PostgreSQL.** Job test kemungkinan gagal di CI.
6. **Build warning chunk >500 kB.** Halaman sudah di-lazy-load per route oleh Inertia; chunk besar berasal dari vendor AntD/React Query/Tuyau. Pemecahan vendor lebih lanjut tidak dilakukan karena berisiko mengubah perilaku tanpa manfaat langsung.
7. **Tidak ada global search.** Header hanya menampilkan breadcrumb dan menu user; pencarian tetap per halaman.
8. **Tidak ada mekanisme reset password.** Login tidak menampilkan tautan yang menyesatkan.

## Arah desain

- **Product:** Ruang kerja purchase internal untuk staf procurement dan gudang mengelola request, batch, pembelian supplier, dan master data.
- **Character:** Tenang, presisi, sedikit utilitarian.
- **World:** Buku besar gudang, manifest pengiriman, dan dokumen yang diberi stempel.
- **Moments:** Ringkasan status di dashboard dan ringkasan nilai/status di drawer pembelian; foto produk di master data.
- **Signature:** Angka tabular monospace, status berbentuk titik stempel, dan judul halaman serif tipis di atas permukaan kertas hangat.

## Keputusan desain

| Keputusan | Alasan |
|---|---|
| Sidebar 248 px yang bisa collapse di desktop, Drawer di mobile | Navigasi saat ini tidak scalable dan terpotong di HP. |
| Tabel desktop + kartu mobile, bukan tabel scroll horizontal | Data utama harus terbaca tanpa scroll dua arah. |
| Filter inline di desktop, Drawer di mobile | Menjaga tabel tetap lapang dan kontrol tetap terjangkau jempol. |
| `StatusTag` dengan label Indonesia | Menghilangkan istilah campuran dan warna status yang tidak konsisten. |
| Ant Design `ConfigProvider` + token terpusat | Sesuai aturan; menghindari override CSS tersebar. |
| Dark mode lewat token AntD + CSS variables | Sudah ada toggle dan cookie; biaya implementasi rendah. |
| Font sistem + judul serif | Tidak menambah dependency font; memberi karakter dokumen/ledger. |
| Angka monospace tabular | Nomor batch, CBM, dan nilai uang lebih mudah dipindai. |
| Form dikelompokkan per seksi, footer sticky di mobile | Form purchase cukup panjang dan sering diisi di lapangan. |

## Status perbaikan

Semua temuan Tinggi dan Sedang sudah ditangani. Temuan Rendah yang tersisa hanya optimasi lanjutan.

- [x] Fondasi tema dan komponen bersama
- [x] Shell sidebar/drawer dan header
- [x] Tabel responsif dan filter
- [x] Form dan alur konfirmasi
- [x] Dashboard dan login
- [x] Audit aksesibilitas dan screenshot akhir

## Hasil implementasi

| Area | Perubahan |
|---|---|
| Tema | Token Ant Design terpusat di `inertia/lib/theme.ts`; warna ink blue di atas kertas hangat, radius 10/14, shadow tipis, kontrol 40 px (44 px pada layar sentuh), dan locale `id_ID`. Dark mode memakai `darkAlgorithm` + CSS variables yang sama. |
| Shell | Sidebar 248 px dengan grup menu Operasional/Data, state aktif, collapse 76 px, dan Drawer 288 px di bawah 1280 px. Header berisi breadcrumb, theme toggle, dan menu user. |
| Komponen | `PageHeader`, `DataTable`, `FilterBar`, `EmptyState`, `ErrorState`, `ConfirmAction`, `FormSection`, `StatCard`, `StatusTag`, `RowActions`, `WorkflowSteps`. |
| Tabel | Desktop memakai tabel dengan header sticky; di bawah 1024 px baris berubah menjadi kartu (2 kolom pada tablet, 1 kolom pada HP). Pagination, skeleton, error, dan empty state konsisten. |
| Filter | Pencarian debounce 300 ms; filter status/tipe inline di desktop dan Drawer dengan badge di HP. Reset tersedia. |
| Form | Form dikelompokkan per seksi, label Indonesia, penanda wajib, teks bantu, `inputMode` untuk angka, Select dengan pencarian, DatePicker, fokus otomatis ke error pertama, footer sticky di HP, dan tombol loading. |
| Konfirmasi | Hapus, batalkan, finalisasi, dan aksi destruktif menyebut nomor objek serta konsekuensinya. |
| Detail pembelian | Drawer penuh di HP/tablet, ringkasan status dan nilai, stepper Draft → Finalisasi → Purchase detail, peringatan destination, daftar item berbentuk kartu, serta form tambah item satu kolom. |
| Master data | Tab menjadi Select di HP/tablet, tabel produk disederhanakan ke kolom prioritas, foto memakai placeholder ikon, dan CRUD Divisi/Tipe/Satuan/Gudang memakai tabel/kartu serta form yang sama. |
| Dashboard | Statistik nyata dari API yang sudah ada, daftar “Perlu perhatian”, status ringkas, pembelian terbaru, dan quick action sesuai role. |
| Login | Layout split yang bersih, copy Indonesia, error alert, atribut password manager, dan tombol lihat password. Tidak ada tautan reset password karena fitur itu belum ada. |
| Aksesibilitas | `lang="id"`, skip link, label ikon, fokus keyboard, kontras teks, target sentuh 44 px pada layar sentuh, dan Lighthouse accessibility 100. |

## Verifikasi akhir

| Pemeriksaan | Hasil |
|---|---|
| `npm run typecheck` | Lulus |
| `npm run lint` | Lulus |
| `npm test` | **97 test lulus** (90 test UI sebelumnya + 7 test detail/read/reconciliation) |
| `npm run build` | Sukses **tanpa peringatan chunk >500 kB**. Vendor dipecah per paket/komponen; halaman tetap lazy-load. |
| Lighthouse dashboard | Accessibility **100**, Best Practices **100**, SEO **100** |
| Overflow horizontal | Tidak ada pada 360, 390, 430, 768, 1024, 1440 px di seluruh halaman utama |
| Screenshot | 60 screenshot halaman utama (10 halaman × 6 viewport) + drawer, filter, modal, dark mode, sidebar collapse, mobile nav, dan detail rekonsiliasi di `docs/ui-screenshots/after/` |

**Perbandingan metrik utama:**

| Halaman (390 px) | Sebelum | Sesudah |
|---|---|---|
| Purchase Request | 615 px scroll width; tabel 599 px | 390 px; kartu |
| Purchase Batch | 735 px; tabel 719 px | 390 px; kartu |
| Pembelian | 911 px; tabel 895 px | 390 px; kartu |
| Master Data | 549 px; tab terpotong | 390 px; Select tab + kartu |

## Tahap lanjutan — 11 Desember 2026

| Item | Implementasi |
|---|---|
| Detail Purchase | Route `/purchase-batches/:id` dengan identitas batch, ringkasan pesanan/diterima/sisa/tersimpan, progres, tab detail, pembelian supplier, marking code, dan riwayat audit. |
| Progress received/remaining/stored | Endpoint `GET /api/purchases/:id` memakai `WarehouseReadRepository` yang sudah ada (read-only) dan menghitung status turunan per detail. |
| Marking Code | Route `/marking-codes` + API baca/tulis, generator drawer (pilih pembelian dan detail, kode kota/metode/karton, preview), riwayat global, PDF ber-QR, hapus, dan audit. |
| Audit Event | Route `/audit-events` + API baca/facets, filter aksi/resource, tabel/kartu, dan drawer JSON perubahan. |
| Rekonsiliasi | Route `/reconciliation`, run rekonsiliasi, daftar temuan, acknowledge/resolve, statistik, dan drawer detail. Aturan exception diuji unit. |
| Virtualisasi | Tabel produk memakai AntD virtual table pada desktop lebar (≥1200 px) saat data >200 baris; mobile tetap kartu berpaginasi. |
| CI | Workflow memakai service PostgreSQL 18, memuat snapshot schema CI dan seed minimal, lalu menjalankan seluruh gate. Diuji pada cluster PostgreSQL sementara: 120 test lulus, termasuk marking code create/PDF/delete. |
| Build chunk | `advancedChunks` memecah React, data client, dan paket/komponen Ant Design. Build tidak lagi memberi peringatan >500 kB dan sudah diuji pada production build. |

## Sisa pekerjaan UI

1. Halaman detail Purchase, Marking Code, Audit Event, dan Rekonsiliasi sudah tersedia sebagai halaman baca/operasional; generator marking code sudah tersedia, tetapi detail legacy tanpa `supplier_purchase_id` belum bisa dipilih.
2. Virtualisasi produk hanya aktif pada desktop lebar; daftar produk mobile tetap memakai pagination kartu agar tetap ringan.
3. CI sekarang memiliki schema/seed sendiri (`database/ci/`). Snapshot schema harus diperbarui bila schema shared berubah.
4. Belum ada test browser otomatis untuk seluruh halaman baru; verifikasi saat ini memakai Playwright manual + screenshot dan test HTTP fungsional.

## Catatan metode

- Audit dan screenshot dilakukan dengan Playwright headless pada aplikasi yang dijalankan terhadap database test terpisah (`purchase_test`). Data development tidak diubah.
- Perubahan master data yang belum di-commit dijadikan commit terpisah sebelum pekerjaan UI, sesuai aturan.
- Snapshot `database/ci/schema.sql` hanya untuk bootstrap CI, bukan migration aplikasi dan tidak boleh dijalankan pada database shared.
