# Menu, Fitur, dan Sumber Data — DSI Purchase

**Disusun:** 31 Desember 2026  
**Kondisi repo:** `main` @ `1eef6e9` (sudah `git pull --ff-only`; up to date)  
**Acuan utama:** `start/routes.ts`, `inertia/lib/navigation.ts`, `app/controllers/*`, `app/services/*`, `app/models/*`, `inertia/offline/*`, dan `docs/business-logic.md`.

---

## 1. Gambaran sistem

Ada **tiga permukaan** yang berbagi API dan data yang sama, tetapi tampilan field sengaja dipisah:

| Permukaan                              | Teknologi                                                            | Tujuan                                                                                                                                                                       |
| -------------------------------------- | -------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Web utama**                          | AdonisJS 7, Inertia + React, Ant Design, React Query, PostgreSQL     | Back-office: permintaan pembelian, batch, pembelian supplier, master data, kode label, pelacakan, rekonsiliasi, audit.                                                       |
| **PWA lapangan** `/purchasing/offline` | React + Dexie/IndexedDB + service worker, sesi cookie                | Mencatat pembelian lapangan di browser, tetap jalan saat offline, sinkron ke server.                                                                                         |
| **APK Android Online / Offline**       | Capacitor + kode `inertia/offline` yang sama, bearer token `pot_...` | Alat kerja lapangan di HP. Online selalu langsung ke server; Offline menyimpan draft/antrean di perangkat lalu sinkron. Versi terpasang saat ini **5.1.2 / versionCode 38**. |

- Gaya/token **web** ada di `shared/design_tokens.ts`, `inertia/css/app.css`, `inertia/lib/theme.ts`.
- Gaya field/PWA/APK **dipisahkan sendiri** di `inertia/offline/field_base.css`, `offline.css`, `capture.css`, `glass.css`.
- API web: `/api/*` dengan **sesi cookie** + CSRF. API mobile: `/api/mobile/*` dengan **bearer token** (CSRF dikecualikan khusus prefix ini).

---

## 2. Login, peran, dan hak akses

### 2.1 Cara login

| Klien                     | Mekanisme                                                                                                       | Sumber data / tabel                                                       |
| ------------------------- | --------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| Web                       | `POST /login` (username + password, hash scrypt) atau **Satu DSI / Keycloak OIDC** jika `KEYCLOAK_ENABLED=true` | `users` (baca/cocokkan), sesi Adonis; Keycloak eksternal (opsional)       |
| PWA `/purchasing/offline` | Sesi cookie yang sama; identitas user disuntik ke halaman Edge                                                  | `users`, sesi cookie                                                      |
| APK Online/Offline        | Tombol **Masuk dengan Satu DSI** (jika aktif) atau `POST /api/mobile/login`; token `pot_...` berlaku 90 hari    | `users`, `auth_access_tokens` (hash token), lalu `localStorage` perangkat |

Login mobile hanya mengizinkan role **`superadmin`** dan **`procurement`**.

### 2.2 Peran

`users.role`: `superadmin`, `procurement`, `branch_warehouse_staff`, `main_warehouse_supervisor`, `main_warehouse_staff`, `cogs_staff`.

Navigasi web hanya menyembunyikan menu; izin sebenarnya ada di policy server:

- `PurchasePolicy` — `superadmin`/`procurement` penuh; detail batch boleh dilihat role gudang untuk pengukuran.
- `PurchaseRequestPolicy` — `superadmin`, staf gudang cabang, supervisor gudang utama (kelola); staf gudang utama hanya lihat.
- `MasterDataPolicy` — semua boleh lihat; tulis CRUD hanya `superadmin`.
- `MasterDataRequestPolicy` — review `superadmin` & `main_warehouse_supervisor`; user login boleh membuat pengajuan.
- `ReconciliationPolicy` — lihat: `superadmin`, `procurement`, `main_warehouse_supervisor`, `cogs_staff`; run: `superadmin`/`procurement`; acknowledge/resolve: `superadmin`/`procurement`/`main_warehouse_supervisor`.

---

## 3. Menu & fitur Web

Ringkasan menu sesuai `inertia/lib/navigation.ts`:

| Grup        | Menu                 | Route                 | Peran yang melihat menu                                                                          |
| ----------- | -------------------- | --------------------- | ------------------------------------------------------------------------------------------------ |
| Operasional | Beranda              | `/dashboard`          | semua                                                                                            |
| Operasional | Permintaan Pembelian | `/purchase-requests`  | superadmin, branch_warehouse_staff, main_warehouse_supervisor, main_warehouse_staff              |
| Operasional | Batch Pengiriman     | `/purchase-batches`   | superadmin, procurement, main_warehouse_staff, main_warehouse_supervisor, branch_warehouse_staff |
| Operasional | Pembelian            | `/supplier-purchases` | superadmin, procurement                                                                          |
| Operasional | Pelacakan Barang     | `/purchase-tracking`  | superadmin, procurement                                                                          |
| Data        | Kode Label Karton    | `/marking-codes`      | superadmin, procurement                                                                          |
| Data        | Data Master          | `/master-data`        | semua                                                                                            |
| Kontrol     | Rekonsiliasi         | `/reconciliation`     | superadmin, procurement, main_warehouse_supervisor, cogs_staff                                   |
| Kontrol     | Riwayat Aktivitas    | `/audit-events`       | superadmin, procurement                                                                          |

### 3.1 Beranda (`/dashboard`)

**Fungsi:** ringkasan pekerjaan hari ini, kartu statistik sesuai izin role, daftar **Perlu perhatian** (permintaan/batch/pembelian yang belum selesai), **Status ringkas**, dan **Pembelian terbaru**; quick action ke menu utama.

**Sumber data (endpoint → tabel):**

- `/api/purchase-requests` → `purchase_requests`, `purchase_request_items`
- `/api/purchase-batches` → `purchase_batches` (dan `purchases` bridge)
- `/api/supplier-purchases` → `supplier_purchases`, `supplier_purchase_items`
- `/api/master/products` → `products` (+ `product_variants`)
- `/api/master/suppliers` → `suppliers`

### 3.2 Permintaan Pembelian (`/purchase-requests`)

**Fungsi:** buat/edit/ajukan/abaikan/approve/reject/cancel/hapus permintaan dari gudang cabang; item permintaan diisi produk, qty, catatan; approval kuantitas; item yang sudah disetujui bisa dipenuhi menjadi item pembelian; daftar "fulfillable" dipakai form pembelian.

**Endpoint:** `GET/POST /api/purchase-requests`, `PUT /:id`, `POST /:id/submit|approve|reject|cancel`, `DELETE /:id`, `GET /api/purchase-requests/items/fulfillable`.

**Sumber data:** `purchase_requests`, `purchase_request_items`, master `products`, `product_units`, `product_categories`, `product_types`, `warehouses`, `divisions`, `users` (pemohon/approver); audit ke `purchase_audit_events`.

### 3.3 Batch Pengiriman (`/purchase-batches` + detail `/purchase-batches/:id`)

**Fungsi daftar:**

- Buat/edit/hapus batch pengiriman impor/lokal: nomor batch unik, tipe, negara yang dikunjungi (`countries`), tanggal keberangkatan, kurs, target CBM, total CBM.
- Batch selalu dibuat berpasangan dengan baris kompatibilitas `purchases` (`purchase_batches.id = purchases.id`); hapus/edit ditolak jika sudah dipakai pembelian.

**Fungsi detail batch:**

- Ringkasan pesanan/diterima/sisa/tersimpan, progres, tab **Rincian**, **Pembelian supplier**, **Kode label**, **Foto lapangan**, **Riwayat**.
- **Pengukuran gudang** sebelum inbound: isi manual atau analisa foto (kartu KTP/A4/kustom, garis objek, koreksi mm, CBM otomatis); hasil bisa mengajukan perubahan ukuran ke Master Data untuk disetujui.
- Status turunan dihitung (`draft`, `pending_measurement`, `ready_for_inbound`, `received`, `partially_received`, `over_received`, `cancelled`).

**Endpoint:** `/api/purchase-batches*`, `GET /api/purchases/:id`, `PUT /api/purchases/:id/measurement`, `GET /api/purchases/:id/field-photos/:photoId`.

**Sumber data:**

- Tulis/baca: `purchase_batches`, `purchases` (bridge), `supplier_purchases`, `purchase_details`, `purchase_detail_components`, `purchase_detail_measurements`, `purchase_master_data_requests` (`warehouse_measurement`), `marking_codes` + `marking_code_details`, `purchase_audit_events`.
- Baca read-only dari schema Gudang: `inbound_items` (received), `stock_units` (stored), `inbound_component_receipts`, `component_stock_lots` untuk komponen; JOIN `purchase_details`, `products`, `suppliers`, `warehouses`, `divisions`, `product_categories`, `product_types`, `product_units`.
- Foto lapangan: `purchasing_capture_items` → `purchasing_capture_photos` + file di `storage/uploads/purchasing-capture`.

### 3.4 Pembelian (`/supplier-purchases`)

**Fungsi:** dua tab **Online** dan **Lapangan**.

- **Online:** buat draft pembelian supplier (nomor `PS/YYYYMMDD/<UUID8>`), tambah/edit/hapus item (produk existing/kandidat, varian, qty, harga, tujuan gudang/divisi, tautan PR item), ubah info invoice/catatan, **finalisasi** menjadi `purchase_details` + snapshot BOM, batalkan draft; tambah supplier/produk/SKU baru; pencarian produk berdasarkan foto. Drawer detail menampilkan ringkasan, daftar barang, status, pengukuran, foto lapangan.
- **Lapangan:** panduan/masukkan pembelian offline, menampilkan draft lokal (IndexedDB device), tautan buka PWA/APK.

**Endpoint:** `/api/supplier-purchases*`, `/api/master/products`, `/api/master/products/image-search`, `/api/master/suppliers`, `/api/master/warehouses`, `/api/master/divisions`, `/api/purchase-requests/items/fulfillable`.

**Sumber data:**

- `supplier_purchases`, `supplier_purchase_items`, `purchase_details`, `purchase_detail_components`, `purchase_batches`, `purchases`; `supplier_purchase_attachments`, `purchase_invoices`, `purchase_invoice_details`, `purchase_payments` ada di schema tetapi belum ada UI/route.
- Master: `suppliers`, `products`, `product_variants`, `warehouses`, `divisions`, `product_categories`, `product_types`, `product_units`, `images`.
- Tab Lapangan membaca **IndexedDB `purchase-field-v1` di browser** (bukan tabel server) untuk draft lokal.

### 3.5 Pelacakan Barang (`/purchase-tracking`)

**Fungsi:** daftar barang per rincian pembelian, lokasi terakhir, ringkasan statistik (lokasi terisi, jenis barang, total barang, total nilai), filter batch/lokasi/pencarian, riwayat pergerakan; tambah/ubah/hapus pergerakan dengan foto bukti (maks. beberapa file); foto disimpan privat dan disajikan lewat endpoint terautentikasi.

**Endpoint:** `/api/purchase-tracking`, `POST/PUT/DELETE /api/purchase-tracking/movements*`, `/api/images*`.

**Sumber data:**

- `purchase_details` JOIN `purchases`, `supplier_purchases`, `products`, `suppliers`, `product_units`
- `purchase_detail_movements` (lokasi/waktu/catatan)
- `locations` (read-only, dari schema Gudang)
- `images` + file `storage/uploads` (bukti pergerakan; atau `public/uploads` legacy)
- `purchase_audit_events`.

### 3.6 Kode Label Karton (`/marking-codes`)

**Fungsi:** buat kode label karton dari pembelian/detail yang sudah punya `supplier_purchase_id`; pilih kota (`GZ`/`YW`), metode kirim (`SEA`/`AIR`), kemasan karton, default CBM, nomor urut harian; daftar riwayat; pratinjau; unduh PDF ber-QR; hapus dengan konfirmasi.

**Endpoint:** `GET/POST/DELETE /api/marking-codes*`, `GET /api/marking-codes/purchase-options`, `.../purchase-options/:id/details`, `GET /api/marking-codes/:id/download`.

**Sumber data:**

- `marking_codes`, `marking_code_details`, `marking_code_daily_counters` (nomor urut atomik)
- `purchase_details`, `purchases`, `purchase_batches`, `products`, `product_units`, `suppliers`
- PDF: template Edge + QR (`qrcode`) dirender Chromium Playwright (lokal), menaikkan `download_count`/`last_downloaded_at`
- Audit: `purchase_audit_events`.

### 3.7 Data Master (`/master-data`)

Pemilih kategori data: **Produk, Kategori, Tipe, Satuan, Lokasi, Gudang, Orang, Divisi, Supplier, Kontak supplier, Template hitung, Item hitung, Operand hitung, Pengajuan**.

- **Produk & Supplier:** daftar/search/filter; produk menampilkan foto depan/samping (fallback foto capture), varian, dimensi/CBM, status foto; bisa tambah produk/varian baru; **Pengajuan** untuk review permintaan baru dari lapangan (setujui/buat produk/penuhi/tolak) dan pengajuan perubahan ukuran (**Setujui ukuran**); tombol aksi sesuai izin.
- **Kategori, Lokasi, Orang, Kontak supplier, Kalkulasi:** panel read-only (sumber schema Gudang).
- **Tipe, Satuan, Gudang, Divisi:** CRUD dikelola Purchase App (khusus `superadmin`).

**Endpoint:** `/api/master/*` (`products`, `products/:id/variants`, `products/image-search`, `products/photos/:id`, `suppliers`, `warehouses*`, `divisions*`, `categories`, `locations`, `persons`, `supplier-contacts`, `calculation-templates|items|operands`, `types*`, `units*`), `/api/master-data-requests*`.

**Sumber data:**

- Read-only bersama (schema Gudang): `products`, `product_categories`, `suppliers`, `supplier_contacts`, `locations`, `persons`, `calculation_templates`, `calculation_items`, `calculation_operands`, `images` (foto produk).
- Purchase-owned/ditulis: `product_variants`, `product_types`, `product_units`, `warehouses`, `divisions`, `purchase_master_data_requests`, `purchase_audit_events`.
- Foto fallback: `purchasing_capture_photos` + `purchasing_capture_items` (dipetakan lewat `/api/master/products/photos/:id`).

### 3.8 Rekonsiliasi (`/reconciliation`)

**Fungsi:** jalankan pemeriksaan manual (bukan scheduler) untuk membandingkan jumlah dipesan vs diterima vs tersimpan per detail pembelian selesai; daftar run; daftar temuan/exception; acknowledge/resolve temuan dengan catatan; statistik temuan.

**Endpoint:** `GET/POST /api/reconciliation/runs`, `GET /api/reconciliation/runs/:id`, `POST /api/reconciliation/exceptions/:id/acknowledge|resolve`.

**Sumber data:**

- Tulis/baca: `purchase_reconciliation_runs`, `purchase_reconciliation_exceptions`, `purchase_audit_events`
- Baca perhitungan: `purchase_details`, `supplier_purchases`, `inbound_items`, `stock_units`

### 3.9 Riwayat Aktivitas (`/audit-events`)

**Fungsi:** daftar audit lintas modul (permintaan, batch, pembelian, master data, kode label, rekonsiliasi, tracking) dengan filter cari/jenis aksi/jenis data/pelaku; panel detail menampilkan ringkasan + `Detail teknis (JSON)`.

**Endpoint:** `GET /api/audit-events`, `GET /api/audit-events/facets`.

**Sumber data:** `purchase_audit_events` JOIN `users` (actor); daftar action/resource distinct dari tabel yang sama.

---

## 4. Fitur Field App (PWA & APK Online/Offline)

Kode sama di `inertia/offline/`; mode membedakan Online vs Offline lewat `VITE_APP_MODE` (`inertia/offline/runtime.ts`). APK Online memakai tab **Beranda | Buat | Perangkat**; APK Offline & PWA lapangan memakai **Beranda | Buat | Sinkron | Perangkat**. Navigasi bawah berupa floating smart tab bar; tab tersembunyi di layar formulir/detail/editor.

### 4.1 Login

- Jika Satu DSI aktif: tombol **Masuk dengan Satu DSI** (PKCE + halaman perantara untuk APK; web/PWA memakai sesi cookie).
- Jika tidak aktif: username/password `POST /api/mobile/login`.
- Token APK disimpan di `localStorage` (`purchase-field-api-token`), berlaku 90 hari; device name disimpan lokal.

### 4.2 Beranda (list pembelian lapangan)

- Daftar kunjungan/pembelian tersimpan (dari IndexedDB), pencarian (supplier/barang/catatan/nomor), filter status **Belum terkirim/Semua/Gagal/Terkirim** dan rentang tanggal.
- Kartu draft baru (lanjutkan/hapus), panduan singkat 3 langkah, empty/filter states, konflik/ringkasan kelengkapan.
- Sumber data: `IndexedDB → visits/items/formDrafts/syncJobs/auditLog`; status sinkron dari `syncJobs`; data master dari `masters` hasil bootstrap server.

### 4.3 Buat (form kunjungan)

- Isi judul, tipe lokal/impor, negara (jika impor), supplier/toko (pilih/tambah), invoice, mata uang + kurs (otomatis online / manual offline), tujuan gudang/divisi default, catatan, batch opsional.
- Validasi & peringatan duplikat (`shared/purchase_validation.ts`, `shared/purchase_duplicate.ts`); autosave draft; di offline semua tersimpan lokal dulu.
- Data pilihan form: master dari `GET /api/purchasing/capture/bootstrap` (web/PWA) atau `/api/mobile/capture/bootstrap` (APK), disimpan di `masters` IndexedDB.

### 4.4 Detail kunjungan (Langkah 3)

- Lihat ringkasan, status kelengkapan, checklist bagian yang kurang, daftar barang, status sinkron per transaksi, riwayat audit lokal, tombol **Tambah barang**, **Selesaikan Pembelian** / **Periksa status**.
- Submit mengirim data capture ke server (`POST .../capture/visits/:id/submit`) dan memicu finalisasi server menjadi `supplier_purchases` / `purchase_details`; produk baru masuk antrean `purchase_master_data_requests`.
- Sumber data: IndexedDB (`visits/items/photos/measurements/syncJobs/auditLog`).

### 4.5 Editor barang (Langkah 2)

- Pilih produk/SKU existing (termasuk varian) atau buat produk kandidat baru; isi qty, harga, tujuan, catatan, dimensi bila ada; timbangan SLA target 30–60 detik per SKU; tambah varian langsung; peringatan duplikat; autosave item.
- Foto produk/varian 4 format utama + 3 lainnya (depan, kanan, kiri, penggaris, belakang, atas, bawah), opsional, kamera dalam aplikasi atau kamera sistem/galeri; kompresi 1600 px + SHA-256; beberapa foto per sisi; di APK Offline salinan otomatis ke Galeri (MediaStore) lewat plugin native.
- Sumber data: master produk/supplier/varian dari bootstrap (IndexedDB) + API image-search; hasil item/foto ke IndexedDB (`items`, `photos`, `measurements`).

### 4.6 Sinkron (khusus Offline & PWA)

- Ringkasan perubahan menunggu dikirim, tombol **Kirim sekarang**, antrean per transaksi dengan status **Belum dikirim/Mengirim/Terkirim/Konflik/Gagal**, jumlah percobaan, jadwal retry/backoff, tombol **Coba lagi**.
- Ringkasan cadangan lokal (jumlah pembelian/barang/foto) dan status online/offline.
- Sumber data: `IndexedDB → visits/items/photos/measurements/syncJobs`, lalu `PUT /api/mobile/capture/visits/:id` (atau `/api/purchasing/capture/...` untuk web), `items`, `photos/:side`, `measurements`, `POST submit`.

### 4.7 Perangkat

- Informasi mode (APK Online/Offline atau Mode Lapangan), **Perbarui data master**, kesiapan aplikasi (service worker/APK, data master, ruang penyimpanan, user), status penyimpanan (persist), sesi/logout, ID perangkat, ringkasan terakhir diperbarui.
- Khusus Offline: **Backup lokal** — ekspor JSON (berisi pembelian/barang/foto base64/pengukuran/master/meta), pulihkan file backup dengan preview & konfirmasi; data tidak memuat token/password.
- Tautan kembali ke halaman Pembelian web saat online.

### 4.8 Penyimpanan lokal field

**IndexedDB `purchase-field-v1` (Dexie, versi 4)** — store: `meta`, `masters`, `visits`, `items`, `photos`, `measurements`, `outbox` (disiapkan), `formDrafts`, `syncJobs`, `auditLog`.

- `localStorage`: `purchase-field-api-token` (APK), `purchase-field-device-name`, `dsi-purchase-theme`.
- File foto: blob di IndexedDB untuk offline/antrean; setelah upload file server disimpan privat.
- Backup: file JSON di perangkat (APK memakai plugin `BackupFile`).

---

## 5. Sumber data server

### 5.1 Tabel Purchase-owned (ditulis/baca oleh Purchase App)

| Domain                   | Tabel                                                                                                                                                                              | Dipakai oleh                                  |
| ------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------- |
| Permintaan               | `purchase_requests`, `purchase_request_items`                                                                                                                                      | Menu Permintaan Pembelian                     |
| Batch                    | `purchase_batches`, `purchases` (baris kompatibilitas, `purchase_batches.id = purchases.id`)                                                                                       | Batch Pengiriman, Pembelian, detail, tracking |
| Pembelian                | `supplier_purchases`, `supplier_purchase_items`, `supplier_purchase_attachments`*                                                                                                  | Menu Pembelian (attachment belum punya UI)    |
| Rincian                  | `purchase_details`, `purchase_detail_components`, `purchase_detail_measurements`, `purchase_detail_movements`                                                                      | Detail batch, pengukuran, tracking            |
| Dokumen/pembayaran       | `purchase_invoices`, `purchase_invoice_details`, `purchase_payments`*                                                                                                              | Schema/model ada, **belum ada route/UI**      |
| Master dikelola Purchase | `product_variants`, `product_types`, `product_units`, `warehouses`, `divisions`                                                                                                    | Data Master, form pembelian                   |
| Pengajuan                | `purchase_master_data_requests`                                                                                                                                                    | Data Master → Pengajuan, finalisasi capture   |
| Marking code             | `marking_codes`, `marking_code_details`, `marking_code_daily_counters`                                                                                                             | Kode Label Karton, detail batch               |
| Tracking                 | `purchase_detail_movements`, `images` (bukti pergerakan)                                                                                                                           | Pelacakan Barang                              |
| Rekonsiliasi             | `purchase_reconciliation_runs`, `purchase_reconciliation_exceptions`                                                                                                               | Rekonsiliasi                                  |
| Audit                    | `purchase_audit_events`                                                                                                                                                            | Riwayat Aktivitas, semua aksi tulis           |
| Capture lapangan         | `purchasing_capture_visits`, `purchasing_capture_items`, `purchasing_capture_photos`, `purchasing_capture_measurements`, `purchasing_capture_references`, `purchase_capture_links` | PWA/APK capture, sinkron, submit/finalisasi   |
| Token APK                | `auth_access_tokens`                                                                                                                                                               | Login/logout mobile                           |

\*Belum ada UI/rute aktif.

### 5.2 Tabel bersama / schema Sistem Gudang (umumnya read-only dari Purchase App)

`users` (autentikasi, role), `products`, `product_categories`, `suppliers`, `supplier_contacts`, `locations`, `persons`, `calculation_templates`, `calculation_items`, `calculation_operands`, `images` (foto produk lama), dan tabel operasional gudang:
`inbound_items`, `inbound_component_receipts`, `stock_units`, `component_stock_lots` (dibaca lewat `WarehouseReadRepository`), `inbounds`, `outbounds`, `stock_*`, `component_*`, `storage_sessions`, `qc`, `warehouse_*` (tidak ditulis oleh aplikasi Purchase).

**Pengecualian yang disengaja** (lihat `docs/business-logic.md`):

- `suppliers` boleh quick-create dari form pembelian oleh `superadmin`/`procurement`.
- `products` + `product_variants` boleh ditambah dari alur pembelian / pengajuan oleh `superadmin`/`procurement`; varian dikelola Purchase App.
- `warehouses`, `divisions`, `product_types`, `product_units` dikelola Purchase App (CRUD hanya `superadmin`).

### 5.3 Data bukan PostgreSQL / layanan luar

| Sumber                                                     | Dipakai untuk                                        | Detail                                                                                                                                                                                   |
| ---------------------------------------------------------- | ---------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `storage/uploads/` (`UPLOAD_PATH`)                         | Foto capture lapangan, bukti pergerakan, file privat | Disajikan lewat endpoint terautentikasi; `public/uploads` hanya legacy                                                                                                                   |
| `localStorage` browser                                     | Token APK, nama perangkat, tema                      | `purchase-field-api-token`, `purchase-field-device-name`, `dsi-purchase-theme`                                                                                                           |
| IndexedDB `purchase-field-v1`                              | Draft, master sementara, foto, antrean, audit lokal  | Hanya field app; tidak dipakai web back-office                                                                                                                                           |
| Service worker `public/offline-sw.js`                      | Cache shell & aset PWA `/purchasing/offline`         | Cache `purchase-field-shell-v4`; `/api/*` tidak pernah di-cache                                                                                                                          |
| Kamera/galeri & plugin `PhotoBackup`                       | Foto lapangan, salinan ke Galeri Android             | `inertia/offline/camera_capture.tsx`, `PhotoBackupPlugin.java`                                                                                                                           |
| Plugin `BackupFile`                                        | Ekspor/pilih file backup JSON di APK                 | `BackupFilePlugin.java`, `inertia/offline/backup_file.ts`                                                                                                                                |
| API kurs `api.frankfurter.dev`, fallback `open.er-api.com` | Kurs otomatis di form pembelian lapangan             | `ExchangeRateService`; cache memori 1 jam; fallback isi manual                                                                                                                           |
| **Satu DSI / Keycloak OIDC** (opsional)                    | Login web & APK                                      | Discovery `${KEYCLOAK_ISSUER}/.well-known/openid-configuration`, Authorization Code + PKCE (web), password grant/Direct Access Grant + PKCE exchange (APK), verifikasi ID token via JWKS |
| Embedding provider opsional (HTTP)                         | Pencarian produk dari foto                           | `PURCHASE_IMAGE_EMBEDDING_URL/TOKEN/PROVIDER`; default: SHA-256 exact + perceptual hash lokal dari `images` & foto capture; threshold env                                                |
| Chromium Playwright + QR `qrcode`                          | PDF Kode Label Karton                                | Template Edge dirender lokal, tidak ada layanan PDF eksternal                                                                                                                            |
| CI / DB test                                               | Test & audit                                         | `database/ci/schema.sql` + `seed.sql`; test memakai `purchase_test` port 5433; dev `.env` memakai `purchase_dev`; debug Sumopod memakai `purchase_only`                                  |

### 5.4 Peta route → sumber data utama (ringkas)

| Endpoint                                                                          | Controller / service                                                                                                                                            | Tabel utama                                                                                                                                                                                                   |
| --------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `/api/purchase-requests*`                                                         | `PurchaseRequestsController` / `PurchaseRequestService`                                                                                                         | `purchase_requests`, `purchase_request_items`, master, `purchase_audit_events`                                                                                                                                |
| `/api/purchase-batches*`                                                          | `PurchaseBatchesController` / `CompatibilityBridgeService`                                                                                                      | `purchase_batches`, `purchases`, `supplier_purchases`, `purchase_details`                                                                                                                                     |
| `/api/supplier-purchases*`                                                        | `SupplierPurchasesController` / `SupplierPurchaseService`                                                                                                       | `supplier_purchases`, `supplier_purchase_items`, `purchase_details`, `purchase_detail_components`, `purchases`                                                                                                |
| `/api/purchases/:id*`                                                             | `PurchaseDetailsController` / `PurchaseDetailService`                                                                                                           | `purchase_batches`, `purchases`, `purchase_details`, `marking_code*`, `purchase_master_data_requests`, read-only `inbound_items`/`stock_units`/`inbound_component_receipts`/`component_stock_lots`, audit     |
| `/api/master/*`                                                                   | `MasterDataController`, `ProductsController`, `SuppliersController`, `WarehousesController`, `DivisionsController`, `ProductTypesController`, `UnitsController` | `products`, `product_variants`, `product_categories`, `suppliers`, `supplier_contacts`, `locations`, `persons`, `calculation_*`, `warehouses`, `divisions`, `product_types`, `product_units`, `images`, audit |
| `/api/master-data-requests*`                                                      | `MasterDataRequestsController` / `MasterDataRequestService`                                                                                                     | `purchase_master_data_requests`, `products`, `purchasing_capture_items/photos`, audit                                                                                                                         |
| `/api/marking-codes*`                                                             | `MarkingCodesController` / `MarkingCodeService` / `PdfService`                                                                                                  | `marking_codes`, `marking_code_details`, `marking_code_daily_counters`, `purchase_details`, `products`, `product_units`, `suppliers`, audit                                                                   |
| `/api/purchase-tracking*`, `/api/images*`                                         | `PurchaseTrackingController` / `PurchaseTrackingService` / `ImageService`                                                                                       | `purchase_details`, `purchase_detail_movements`, `locations`, `images`, file upload, audit                                                                                                                    |
| `/api/reconciliation*`                                                            | `ReconciliationController` / `ReconciliationService`                                                                                                            | `purchase_reconciliation_runs`, `purchase_reconciliation_exceptions`, `purchase_details`, `supplier_purchases`, `inbound_items`, `stock_units`                                                                |
| `/api/audit-events*`                                                              | `AuditEventsController` / `PurchaseAuditService`                                                                                                                | `purchase_audit_events`, `users`                                                                                                                                                                              |
| `/api/purchasing/capture/*` (web), `/api/mobile/capture/*` (APK)                  | `PurchasingCaptureController` / `PurchasingCaptureService` / `PurchasingCaptureSubmitService` / `CapturePhotoService`                                           | `purchasing_capture_visits/items/photos/measurements/references`, `purchase_capture_links`, master + `purchase_*` saat finalisasi, file upload                                                                |
| `/api/mobile/login`, `/api/mobile/keycloak/exchange`, `/api/mobile/me`, `/logout` | `MobileAuthController` / `KeycloakService` / `MobileSsoService`                                                                                                 | `users`, `auth_access_tokens` (+ Satu DSI/Keycloak)                                                                                                                                                           |
| `/api/exchange-rate`                                                              | `ExchangeRatesController` / `ExchangeRateService`                                                                                                               | API eksternal kurs (cache memori)                                                                                                                                                                             |

### 5.5 Aliran data field → server (ringkas)

1. **Bootstrap** `GET .../capture/bootstrap`: menarik master (suppliers, products + variants, batches, warehouses, divisions, categories, types, units) + `capture` milik user (visits/items/photos/measurements/references) dari PostgreSQL; fallback foto produk memakai `images` atau foto capture; disimpan di IndexedDB `masters`, meta `bootstrapSummary`.
2. **Simpan lokal:** visit/item/foto/ukuran ditulis ke IndexedDB (`visits`, `items`, `photos`, `measurements`, `formDrafts`, `syncJobs`, `auditLog`).
3. **Sinkron:** `PUT /capture/visits/:id` → items → photos (`side`, multipart file) → measurements; optimistic version & idempotent ID; `409` → konflik; record dirty dikirim ulang; status tercatat di `syncJobs`.
4. **Submit/finalisasi:** `POST /capture/visits/:id/submit` memanggil `PurchasingCaptureSubmitService`: validasi, buat/reuse `purchase_master_data_requests` untuk produk baru, buat/cari batch/supplier, buat `supplier_purchases` + `purchase_details` lewat `SupplierPurchaseService.finalize`, tautkan capture item ke `purchase_details`, catat `purchase_capture_links` & audit.
5. **Produk baru:** status `pending_review` sampai reviewer membuat produk di **Data Master → Pengajuan**; setelah disetujui, submit diulang/dilanjutkan otomatis.

---

## 6. Catatan batasan & hal yang perlu diketahui

- **Bukan semua tabel dipakai UI:** `purchase_invoices`, `purchase_invoice_details`, `purchase_payments`, `supplier_purchase_attachments` ada di schema/model, tetapi belum ada route/UI pembayaran/attachment.
- **Detail legacy:** detail tanpa `supplier_purchase_id` tetap bisa dibaca di detail purchase, tetapi tidak bisa dipilih untuk membuat marking code.
- **Status penerimaan/tersimpan** pada detail batch berasal dari schema Gudang (`inbound_items`, `stock_units`, dll); Purchase App hanya membaca, tidak menulis. Jika data Gudang kosong, nilai received/stored = 0.
- **Capture rows di bootstrap:** endpoint mengembalikan `capture` (visits/items/photos/measurements/references) milik user, tetapi field app saat ini terutama memakai `masters` + `captureTablesReady`; pemulihan draft dari server ke IndexedDB belum dijalankan otomatis (backup lokal tersedia lewat **Perangkat → Backup lokal**).
- **Pengukuran foto** dilakukan di web (detail batch/pembelian, modal **Pengukuran sebelum inbound**), bukan di APK/PWA field; hasilnya dapat masuk pengajuan `warehouse_measurement` ke Master Data.
- **Pencarian gambar produk:** endpoint tersedia di web (`POST /api/master/products/image-search`, dipakai di form Pembelian) dan API mobile (`POST /api/mobile/products/image-search`). Tanpa env embedding hanya exact SHA-256 + perceptual fingerprint dari gambar produk/capture tersimpan. Catatan: helper `searchProductsByImage` ada di `inertia/offline/api.ts`, tetapi tombol/UI pencarian-foto di field APK belum dipasang di build saat ini; pencarian teks/kode tetap jalan offline dari master IndexedDB.
- **Data lingkungan:** dev memakai `purchase_dev`, test `purchase_test` (database/ci rebuild), debug Sumopod memakai `purchase_only`; production belum memakai data nyata.
- **Tidak ada scheduler/background sync server:** rekonsiliasi dijalankan manual; sinkron field dipicu tombol/otomatis saat online (antrean lokal), bukan cron.
