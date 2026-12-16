# Handoff — Pembelian Lapangan Offline

**Tanggal:** 14 Desember 2026
**Branch:** `main` (repo `github.com:itstaffsistprogrammingdsi-afk/purchase-only-dev.git`)
**Status:** Fase 0–4 selesai dan sudah di-deploy ke instance debug HTTPS. Fase 5 (hardening/pilot/production) belum.

Dokumen ini merangkum pekerjaan, keputusan, arsitektur, file penting, cara verifikasi, deployment, batasan, dan langkah lanjutan.

---

## 1. Ringkasan

Fitur baru: **pembelian lapangan** yang dapat dipakai tanpa jaringan dari HP, lalu disinkronkan menjadi pembelian supplier dan purchase detail di aplikasi utama.

Yang sudah berjalan:

- Menu **Pembelian** punya tab **Online** dan **Lapangan**.
- PWA lapangan: `/purchasing/offline`.
- Form kunjungan, batch/supplier baru, item/produk kandidat, dimensi mm.
- Foto item enam sisi (atas, bawah, kiri, kanan, depan, belakang); opsional/kondisional.
- Draft tersimpan di IndexedDB dan bertahan saat aplikasi ditutup.
- Sinkronisasi draft + foto ke server.
- Finalisasi menjadi `supplier_purchases` + `purchase_details`.
- Produk baru masuk antrean review; reviewer dapat membuat produk dari pengajuan; finalisasi dilanjutkan otomatis.
- Foto lapangan tampil di tab **Foto lapangan** pada detail pembelian.

Instance debug:

- **URL:** `https://purchase-only.103-42-244-197.sslip.io`
- **PWA:** `https://purchase-only.103-42-244-197.sslip.io/purchasing/offline`
- **Login:** `ci-superadmin`
- **Password debug:** `/root/.purchase-only-debug-password` di server (root-only). Ambil dengan:
  ```bash
  ssh sumopod 'cat /root/.purchase-only-debug-password'
  ```
- **Bukan production**; database berisi seed CI, bukan data `dsi_purchase`.

---

## 2. Cara verifikasi cepat

Dari root repo:

```bash
npm ci
npm run test:db:up     # rebuild purchase_test dari database/ci/schema.sql + seed.sql
npm run typecheck
npm run lint
npm test
npm run build
```

Hasil terakhir:

- `typecheck` lulus
- `lint` lulus
- `npm test` → **157 test lulus**
- `npm run build` lulus
- E2E browser local dan HTTPS production lulus (skenario ada di §9)

Catatan: `npm run test:db:up` **destruktif hanya untuk `purchase_test`** dan menolak database lain.

---

## 3. Fitur per fase

### Fase 0 — Schema capture

- Tabel `purchasing_capture_*` (visits, items, photos, measurements, references) ditambahkan ke repo dan schema CI.
- Migration legacy diberi guard agar aman di database yang sudah memilikinya.
- Schema contract test memverifikasi tabel/kolom/foto multi-sisi.

### Fase 1 — PWA shell + IndexedDB

- Route `/purchasing/offline` dengan Edge shell statis.
- Service worker `public/offline-sw.js`, manifest, ikon.
- IndexedDB Dexie `purchase-field-v1`.
- Priming master data dari `GET /api/purchasing/capture/bootstrap`.
- Checklist kesiapan, storage meter, `storage.persist()`.
- Cold-start offline teruji di HTTPS.

### Fase 2 — Capture lapangan

- Tab **Lapangan** di halaman Pembelian.
- Form kunjungan: batch/supplier existing atau baru, invoice, mata uang, kurs, tujuan default.
- Editor item: produk existing/kandidat baru, qty, harga, dimensi mm, catatan.
- Foto item enam sisi: kamera/galeri, kompresi 1600 px, SHA-256, satu foto aktif per sisi.
- Autosave item/foto ke IndexedDB.
- Read-only setelah submit final/pending review.

### Fase 3 — Sync capture + foto

- `PUT /api/purchasing/capture/visits/:id`
- `PUT /api/purchasing/capture/items/:id`
- `PUT /api/purchasing/capture/items/:id/photos/:side`
- `GET /api/purchasing/capture/photos/:id`
- Versi optimistic; retry idempoten; konflik `409` membawa snapshot `current`.
- Foto disimpan privat di `UPLOAD_PATH/purchasing-capture`, di luar `public/`.
- Tombol **Sinkronkan draft** dengan progress/status.

### Fase 4 — Finalisasi + review produk

- `POST /api/purchasing/capture/visits/:id/submit`
- Tabel `purchase_capture_links` menyimpan status finalisasi per visit:
  `pending`, `pending_review`, `finalized`, `conflict`, `failed`.
- Produk existing: langsung membuat batch/supplier bila perlu, `supplier_purchases`, item, lalu `purchase_details` lewat finalization service.
- Produk baru: `purchase_master_data_requests` (`source = 'offline_capture'`), status `pending_review`.
- `POST /api/master-data-requests/:id/create-product` (superadmin) membuat produk + memenuhi request.
- `fulfill`/`create-product` memicu auto-resume finalisasi.
- Capture item menyimpan `purchase_detail_id`; foto tampil di detail pembelian.
- Tanggal lapangan (`fieldFinalizedAt`) dipakai untuk kode detail, dengan validasi maksimal 14 hari dan fallback ke waktu server.
- Pembelian final memakai `input_method = 'offline_capture'`.

---

## 4. Arsitektur

### 4.1 Dua permukaan aplikasi

1. **Aplikasi utama (Inertia, server-first):** Pembelian Online, Master Data, detail pembelian, tracking, dll.
2. **PWA lapangan (shell terpisah):** `/purchasing/offline`, service worker, IndexedDB, form capture.

Alasan shell terpisah: halaman Inertia membutuhkan server/props; PWA lapangan harus tetap bisa dibuka saat offline. Tab **Lapangan** di Pembelian menjembatani keduanya.

### 4.2 IndexedDB

Database: `purchase-field-v1` (Dexie).

| Store          | Isi                                                              |
| -------------- | ---------------------------------------------------------------- |
| `meta`         | deviceId, user, last sync, ringkasan bootstrap                   |
| `masters`      | supplier, produk, batch, gudang, divisi, kategori, tipe, unit    |
| `visits`       | draft kunjungan/pembelian                                        |
| `items`        | item + produk kandidat + dimensi                                 |
| `photos`       | metadata + Blob foto                                             |
| `measurements` | pengukuran foto (belum dipakai UI)                               |
| `outbox`       | disiapkan, tetapi sync v1 menurunkan antrean dari record `dirty` |

### 4.3 Sinkronisasi

File: `inertia/offline/sync.ts`.

Urutan:

1. `visits` yang `dirty`
2. `items` yang `dirty`
3. `photos` yang `dirty` dan punya `blob`

Setiap record:

- ditandai `syncing`,
- dikirim PUT,
- sukses → `synced`, `dirty=false`, versi dari server,
- `409` → `conflict` + `conflictServer`,
- error lain → `failed` + `syncError`,
- record berubah saat request berjalan → dilewati, tetap `pending`.

Belum ada background sync; sync dipicu tombol **Sinkronkan draft** dan tombol finalisasi.

### 4.4 Finalisasi

File: `app/services/purchasing_capture_submit_service.ts`.

Alur:

1. Lock/insert `purchase_capture_links` per visit.
2. Validasi header, item, qty bulat, harga, destination, dimensi, produk.
3. Produk baru → buat/reuse `purchase_master_data_requests`; link `pending_review` bila belum fulfilled.
4. Semua produk siap → transaksi:
   - cari/buat batch (`CompatibilityBridgeService`),
   - cari/buat supplier (`SupplierService`, supplier langsung resmi),
   - buat `supplier_purchases` + item (ID item = ID capture item untuk mapping),
   - panggil `SupplierPurchaseService.finalize` dengan `client: trx` dan tanggal lapangan,
   - callback mengisi `purchasing_capture_items.purchase_detail_id`,
   - update link `finalized` + response.
5. Audit `field_purchase.finalized`.

Implementasi saat ini memakai **`purchase_capture_links` saja**; tabel `purchase_capture_submissions` yang ada di desain awal belum dibuat. Jika butuh riwayat setiap percobaan submit, tambahkan tabel itu terpisah.

### 4.5 Review produk

- Request produk menyimpan payload: nama, kode, kategori, tipe, unit, dimensi, productRef, visit/item, supplier/batch.
- Reviewer: **Master Data → Pengajuan**.
- Aksi **Buat produk dari pengajuan** hanya untuk `superadmin` (MasterDataPolicy.create).
- Aksi **Penuhi pengajuan** tetap bisa memilih produk existing; setelah fulfill, capture finalization di-resume.
- Setelah review selesai, staff lapangan menekan **Cek status** di detail kunjungan.

### 4.6 Foto

- File privat di `UPLOAD_PATH/purchasing-capture`.
- Nama file acak; path disimpan relatif.
- Hash SHA-256; upload ulang dengan hash sama idempoten, hash beda mengganti file lama.
- Endpoint `GET /api/purchasing/capture/photos/:id` terautentikasi.
- Foto terhubung ke purchase detail lewat `purchasing_capture_items.purchase_detail_id`.
- Tab **Foto lapangan** di `/purchase-batches/:id` mengambil data dari `PurchaseDetailService.detail`.
- Di Android, foto kamera baru dari alur online (bukti pergerakan) dan PWA lapangan disalin ke galeri HP lewat download yang diindeks MediaStore (`inertia/lib/device_gallery.ts`). Foto lama dari galeri tidak diduplikasi. Terverifikasi di Redmi 25062RN2DY (Android 16, Chrome 159); masuk koleksi Download, bukan `DCIM/Camera`.

### 4.7 Role

| Aksi                         | Role                                                     |
| ---------------------------- | -------------------------------------------------------- |
| Capture/sync/submit lapangan | `superadmin`, `procurement`                              |
| Lihat foto lapangan          | `superadmin`, `procurement`, `main_warehouse_supervisor` |
| Review pengajuan             | `superadmin`, `main_warehouse_supervisor`                |
| Buat produk dari pengajuan   | `superadmin`                                             |

---

## 5. Alur pengguna end-to-end

### Staff lapangan

1. Buka `/purchasing/offline` saat online.
2. Tekan **Siapkan mode offline**; master data masuk IndexedDB.
3. Buat kunjungan: batch (existing/baru), supplier (existing/baru), invoice, tujuan default.
4. Tambah item: produk existing atau kandidat produk baru, qty, harga, tujuan, dimensi.
5. Ambil foto sisi yang relevan (opsional).
6. Tekan **Sinkronkan draft**; tunggu status **Tersinkron**.
7. Buka kunjungan → **Selesaikan di lapangan**.
8. Jika produk existing: status **Final**.
9. Jika produk baru: status **Menunggu review produk**.
10. Setelah reviewer menyelesaikan produk, tekan **Cek status** → **Final**.

### Reviewer

1. Buka **Master Data → Pengajuan**.
2. Cari pengajuan produk dari lapangan.
3. **Buat produk dari pengajuan** (superadmin) atau **Penuhi pengajuan** dengan produk existing.
4. Finalisasi capture yang menunggu akan dilanjutkan otomatis.

### Setelah final

- Pembelian muncul di tab **Online**.
- Detail pembelian punya tab **Foto lapangan**.
- Draft PWA menjadi read-only (final/pending review).

---

## 6. File penting

### Backend

| File                                                 | Fungsi                                                        |
| ---------------------------------------------------- | ------------------------------------------------------------- |
| `app/controllers/purchasing_capture_controller.ts`   | Bootstrap, upsert visit/item, upload foto, serve foto, submit |
| `app/services/purchasing_capture_service.ts`         | Upsert + version/conflict                                     |
| `app/services/capture_photo_service.ts`              | Simpan/hash/serve file foto privat                            |
| `app/services/purchasing_capture_submit_service.ts`  | Finalisasi, product request, auto-resume                      |
| `app/services/supplier_purchase_service.ts`          | Finalization service; sekarang menerima transaksi + tanggal   |
| `app/services/compatibility_bridge_service.ts`       | Batch + compatibility purchase; menerima transaksi/ID         |
| `app/services/supplier_service.ts`                   | Supplier quick create; menerima transaksi, address/currency   |
| `app/services/master_data_request_service.ts`        | Create/approve/reject/fulfill + createProductFromRequest      |
| `app/services/purchase_detail_service.ts`            | Detail purchase + `fieldPhotos`                               |
| `app/models/purchase_master_data_request.ts`         | Model request + source/resolved id                            |
| `app/controllers/master_data_requests_controller.ts` | Fulfill + create-product + resume                             |
| `app/policies/purchase_policy.ts`                    | `manageFieldPurchase`, `viewFieldPurchase`                    |
| `app/exceptions/handler.ts`                          | Error JSON + field `current` untuk konflik                    |

### Migration

| File                                                                          | Isi                                                                  |
| ----------------------------------------------------------------------------- | -------------------------------------------------------------------- |
| `database/migrations/1783500000000_create_purchasing_capture_tables.ts`       | Tabel capture dasar (guard)                                          |
| `database/migrations/1783600000000_expand_purchasing_capture_data.ts`         | Kolom capture lanjutan                                               |
| `database/migrations/1796829431687_allow_multiple_capture_photos_per_side.ts` | Multi foto per sisi                                                  |
| `database/migrations/1796948600001_add_field_capture_sync_columns.ts`         | device/type/countries/due/departure/target + target item/product_ref |
| `database/migrations/1796948600002_add_capture_finalization.ts`               | `purchase_capture_links`, master request source, detail link         |

Schema CI: `database/ci/schema.sql`; test DB: `database/ci/test-db.sh`.

### Frontend PWA

| File                                          | Fungsi                                   |
| --------------------------------------------- | ---------------------------------------- |
| `inertia/offline/main.tsx`                    | Entry Vite + registrasi service worker   |
| `inertia/offline/app.tsx`                     | Router hash, home, priming, sync, submit |
| `inertia/offline/store.ts`                    | Dexie, CRUD draft, master cache          |
| `inertia/offline/sync.ts`                     | Sync visit → item → foto                 |
| `inertia/offline/api.ts`                      | Bootstrap, PUT JSON, upload foto, submit |
| `inertia/offline/visit_form.tsx`              | Form kunjungan/batch/supplier            |
| `inertia/offline/visit_detail.tsx`            | Detail, checklist, status, submit        |
| `inertia/offline/item_editor.tsx`             | Item/produk kandidat/dimensi/autosave    |
| `inertia/offline/photo_grid.tsx`              | Grid foto enam sisi                      |
| `inertia/offline/photos.ts`                   | Kompresi, SHA-256, label sisi            |
| `inertia/offline/offline.css` / `capture.css` | Styling PWA                              |

Public: `public/offline-sw.js`, `public/offline.webmanifest`, `public/offline-icon-*.png`, `resources/views/offline.edge`.

### Aplikasi utama

| File                                               | Fungsi                                          |
| -------------------------------------------------- | ----------------------------------------------- |
| `inertia/pages/supplier-purchases/index.tsx`       | Tab Online/Lapangan + daftar draft lokal        |
| `inertia/components/master_data_request_panel.tsx` | Review + buat produk dari pengajuan             |
| `inertia/pages/purchase-batches/show.tsx`          | Tab Foto lapangan                               |
| `start/routes.ts`                                  | Route capture/sync/submit/foto + create-product |

### Test

| File                                                   | Cakupan                                         |
| ------------------------------------------------------ | ----------------------------------------------- |
| `tests/functional/purchasing_capture.spec.ts`          | Bootstrap + ownership                           |
| `tests/functional/purchasing_capture_sync.spec.ts`     | Upsert/version/foto/auth                        |
| `tests/functional/purchasing_capture_finalize.spec.ts` | Finalisasi produk existing + produk baru/review |
| `tests/integration/schema_contract.spec.ts`            | Contract tabel/kolom capture/finalization       |

---

## 7. Deployment debug (Sumopod)

| Komponen       | Lokasi                                                        |
| -------------- | ------------------------------------------------------------- |
| URL            | `https://purchase-only.103-42-244-197.sslip.io`               |
| Source         | `/var/www/purchase-only`                                      |
| Build          | `/var/www/purchase-only/build`                                |
| Service        | `purchase-only.service` (port 3336, user `purchaseonly`)      |
| Env            | `/etc/purchase-only/app.env` (root-only)                      |
| Upload         | `/var/www/purchase-only/storage/uploads`                      |
| DB             | `purchase_only` di PostgreSQL lokal VPS                       |
| Nginx          | `/etc/nginx/sites-available/purchase-only`                    |
| Sertifikat     | `/etc/letsencrypt/live/purchase-only.103-42-244-197.sslip.io` |
| Chromium       | `/var/www/purchase-only/.cache/ms-playwright`                 |
| Panduan update | `docs/deployment-sumopod.md`                                  |

Aplikasi legacy `dsi-purchase-web.service` dan database `dsi_purchase` tidak diubah.

### Catatan migration debug

- Database debug dibangun dari `database/ci/schema.sql` + `seed.sql`.
- Kolom/tabel Fase 0–4 diterapkan **manual via SQL**.
- Tabel `adonis_schema` di database debug kosong; **jangan langsung** menjalankan `node ace migration:run` karena migration Purchase-owned lain bisa mencoba membuat tabel yang sudah ada.
- Untuk perubahan schema berikutnya: buat migration, terapkan SQL-nya secara eksplisit ke `purchase_only`, lalu deploy code.
- `purchase_dev` lokal memiliki drift: `supplier_purchases.workflow_status` tidak ada. E2E finalisasi lokal harus memakai `purchase_test` (schema lengkap) atau memperbaiki clone dev terlebih dahulu.

### Update deploy

```bash
rsync -az \
  --exclude '.git' --exclude 'node_modules' --exclude 'build' \
  --exclude '.adonisjs' --exclude 'storage' --exclude 'tmp' \
  --exclude 'public/assets' --exclude 'public/uploads' \
  --exclude 'tunneling/backups' --exclude '.env' --exclude '.env.*' \
  --exclude '*.log' \
  ./ sumopod:/var/www/purchase-only/

ssh sumopod '
  set -e
  cd /var/www/purchase-only
  chown -R purchaseonly:purchaseonly .
  runuser -u purchaseonly -- env HOME=/var/www/purchase-only npm ci --no-audit --no-fund
  set -a; . /etc/purchase-only/app.env; set +a
  runuser -u purchaseonly --preserve-environment -- env HOME=/var/www/purchase-only node ace codegen
  runuser -u purchaseonly --preserve-environment -- env HOME=/var/www/purchase-only npm run build
  systemctl restart purchase-only.service
  sleep 3
  curl -fsS -o /dev/null http://127.0.0.1:3336/login
'
```

---

## 8. Keputusan penting

1. **PWA terpisah** dari aplikasi Inertia; satu menu lewat tab Lapangan.
2. **Master data hibrida:** supplier/batch langsung resmi; produk baru direview.
3. **Foto tidak wajib**, kondisional; enam sisi tersedia.
4. **Finalisasi offline bersyarat:** staff boleh menyelesaikan di lapangan; server memvalidasi saat sync.
5. **Produk baru** menghasilkan `pending_review`; finalisasi kanonik menunggu review.
6. **Foto privat**, tidak pernah lewat `public/`.
7. **Batch/supplier baru** dibuat dalam transaksi finalisasi; produk baru lewat request.
8. **Tanggal lapangan** untuk kode detail, divalidasi ±14 hari.
9. **Idempotensi** memakai UUID client + versi + `purchase_capture_links`.

---

## 9. Bukti verifikasi

Terakhir dijalankan:

- `npm run typecheck` — lulus
- `npm run lint` — lulus
- `npm test` — **157 test lulus**
- `npm run build` — lulus
- E2E lokal:
  - capture + foto + reload offline,
  - sync visit/item/foto + endpoint foto 200,
  - finalisasi produk existing → supplier purchase/detail,
  - produk baru → pending review → admin buat produk → auto-finalisasi → Cek status,
  - foto tampil di detail.
- E2E HTTPS production:
  - finalisasi kunjungan existing product,
  - purchase detail + kode,
  - foto lapangan `200 image/jpeg` dan tampil di tab foto.
- Uji langsung Android (USB, Chrome 159): tracking online membuka kamera native, file salinan muncul di `/sdcard/Download` + MediaStore, upload movement ke server berhasil.

Test data debug dibersihkan setelah verifikasi.

---

## 10. Batasan dan TODO

### Belum ada / perlu dikerjakan

- **Pull/restore draft** dari server ke IndexedDB setelah browser/data dibersihkan. Bootstrap mengembalikan capture rows, tetapi PWA belum mengimpor/menggabungkannya.
- **UI resolusi konflik** (409). Saat ini konflik hanya ditandai; belum ada pilihan “pakai server”/“pakai lokal”.
- **Background sync / auto-retry**; sync masih manual.
- **Pembersihan blob foto** setelah sync untuk menghemat storage; saat ini blob lokal dipertahankan agar tetap bisa dilihat offline.
- **Enkripsi lokal/PIN**; IndexedDB masih plaintext.
- **Uji perangkat fisik** Android/iOS, kamera, airplane mode, instalasi PWA/TWA.
- **Observability** antrean sync/finalisasi, metrik konflik, alert.
- **Deployment production** dengan database nyata, backup, domain/SSL, process manager, monitoring.
- **Acceptance test** dengan tim bisnis.
- Tabel `purchase_capture_submissions` belum dibuat; hanya `purchase_capture_links`.
- Foto mendukung beberapa foto per sisi dan target ukur (Barang/Kemasan/Bagian set); foto target berbeda tidak saling menimpa.
- Pengukuran foto sudah terintegrasi: mode garis default (kartu potret, garis acuan + garis barang per dimensi, status Estimasi), mode presisi opsional, target Barang/Kemasan/Bagian set, set tersimpan dengan pilihan "Gunakan untuk item", panduan offline, badge "Dari foto (±)"/"Dikoreksi", sync measurement mode garis/target. E2E: `tests/e2e/measure.cjs` (25 check lokal tanpa shell offline; check offline shell untuk build produksi). Yang belum: validasi perangkat fisik dan kalibrasi akurasi.
- Product review create hanya superadmin; reviewer lain perlu alur persetujuan terpisah.
- `purchase_dev` schema drift perlu diperbaiki sebelum memakai dev DB untuk finalization.
- Debug DB migration state tidak tercatat di `adonis_schema`; jangan jalankan migration runner sembarangan.

### Risiko

- Review produk lambat menahan finalisasi.
- Duplikat supplier/produk dari input lapangan; perlu laporan/merge.
- Storage HP/iOS eviction.
- Session expiry saat offline.
- Jam perangkat salah (mitigasi validasi tanggal).
- Perubahan schema shared di production harus direview manual.

---

## 11. Langkah lanjutan yang disarankan

### Prioritas 1 — Rapikan environment

1. Perbaiki drift `purchase_dev` (minimal `supplier_purchases.workflow_status`) atau gunakan `purchase_test` untuk E2E finalization.
2. Dokumentasikan/setup migration baseline untuk database debug; jangan andalkan `migration:run` pada schema shared.
3. Pastikan backup database debug dan production.

### Prioritas 2 — Hardening PWA

1. Pull/restore capture rows + mapping produk dari bootstrap.
2. UI resolusi konflik versi.
3. Bersihkan blob foto setelah sync dengan opsi re-download.
4. Enkripsi lokal/PIN untuk perangkat lapangan.
5. Background sync/retry otomatis saat online.

### Prioritas 3 — Pilot perangkat

1. Android Chrome/TWA: kamera, airplane mode, install, storage rendah.
2. iOS Safari: home screen, service worker, eviction.
3. Uji alur penuh: batch/supplier baru, produk existing, produk baru + review, foto.
4. Ukur waktu sync, ukuran draft, konflik, penyimpanan.

### Prioritas 4 — Production

1. Siapkan domain/SSL/process manager/volume upload.
2. Hubungkan ke database production yang benar (bukan debug seed).
3. Monitoring, backup, log retention.
4. Acceptance test dan training.

---

## 12. Akses dan kredensial

Jangan commit secret apa pun.

- SSH alias: `sumopod` (lihat `~/.ssh/config` di mesin development).
- Debug login: `ci-superadmin`; password di `/root/.purchase-only-debug-password` pada server.
- Env production debug: `/etc/purchase-only/app.env` (root-only).
- Database debug: `purchase_only`; kredensial ada di env tersebut.
- Repo remote: `git@github.com:itstaffsistprogrammingdsi-afk/purchase-only-dev.git`.

---

## 13. Commit referensi

| Commit    | Isi                                           |
| --------- | --------------------------------------------- |
| `86cf9a7` | ekspansi workflow purchasing + desain offline |
| `edceb7c` | schema dasar capture                          |
| `94ea60b` | PWA shell/IndexedDB/priming                   |
| `a601fee` | deploy debug Sumopod                          |
| `0898c9a` | capture item + foto                           |
| `47065c0` | verifikasi Fase 2                             |
| `75265c7` | sync capture + foto                           |
| `12e1076` | verifikasi Fase 3                             |
| `750194a` | finalisasi + review produk                    |
| `3b6159b` | verifikasi Fase 4                             |

Dokumen desain utama:

- `docs/superpowers/specs/2026-12-13-offline-purchasing-design.md`
- `docs/deployment-sumopod.md`
- `docs/progress.md`
