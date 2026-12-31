# Progress implementasi

**Status keseluruhan:** siap lanjut implementasi. **Belum** siap acceptance test atau production.

## Environment

| Item          | Nilai                                                                                                    |
| ------------- | -------------------------------------------------------------------------------------------------------- |
| Repository    | `/var/www/purchase-only-dev`                                                                             |
| Remote        | `github.com/itstaffsistprogrammingdsi-afk/purchase-only-dev` (lokal ahead, belum di-push)                |
| Database dev  | `purchase_dev` (clone `dsi_purchase`)                                                                    |
| Database test | `purchase_test` (clone `dsi_purchase`)                                                                   |
| Database asal | tidak diubah; hanya dibaca                                                                               |
| PostgreSQL    | 18.7 lokal                                                                                               |
| PDF browser   | Chromium Playwright; jalankan `node node_modules/playwright/cli.js install chromium` di environment baru |

Database dev/test adalah clone terpisah. Aplikasi tidak pernah diarahkan ke database production.

## Milestone

| #   | Milestone                                | Status                                                                                                              |
| --- | ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| 1   | Scaffold AdonisJS 7 + React + PostgreSQL | Selesai                                                                                                             |
| 2   | Audit schema read-only                   | Selesai, drift didokumentasikan                                                                                     |
| 3   | Migration Purchase-owned                 | Selesai di clone dev/test                                                                                           |
| 4   | Login user existing + scrypt             | Selesai di test; login manual menunggu password dev                                                                 |
| 5   | Storage attachment                       | Sebagian (foto pergerakan lokal di luar public + endpoint terautentikasi; attachment purchase menunggu path/bucket) |
| 6   | Implementasi MVP + test plan             | Sebagian (UI operasional dan halaman kontrol selesai)                                                               |
| 7   | Deployment config                        | Debug/staging live di `purchase-only.103-42-244-197.sslip.io`; production belum                                     |

## Yang sudah diimplementasikan

- Login/logout dengan `users` existing, session terpisah (`purchase-session`), pesan gagal generik.
- Hash scrypt dikunci ke `n=16384,r=8,p=1`; test membuktikan seluruh hash user existing tidak butuh rehash.
- Model Purchase canonical dan compatibility, model read-only untuk master dan Gudang.
- Policy server-side: purchase, purchase request, master-data request, reconciliation.
- Audit event generik `purchase_audit_events`.
- Warehouse read repository: receipt, finished storage, component storage (read-only).
- Master-data request: create/list/show/approve/reject/fulfill, validasi `resolved_master_id` ke tabel yang benar.
- UI operasional responsif: sidebar/drawer, tabel desktop + kartu mobile, filter, form seksi, dark mode, StatusTag, dan format angka Indonesia.
- Detail purchase: monitoring dipesan/diterima/sisa/tersimpan, tab detail, pembelian, marking code, dan audit.
- Tracking pembelian: daftar lokasi terakhir, filter produk/batch/lokasi, ringkasan, riwayat pergerakan, tambah/ubah/hapus pergerakan, foto bukti (1–8 gambar, validasi server, create/update atomik), endpoint file terautentikasi, dan audit.
- Marking Code: halaman baca/operasional, generator dari pembelian supplier, nomor urut harian, PDF ber-QR, hapus, dan audit.
- Form pembelian supplier: dropdown mata uang ISO, label supplier/toko, nomor invoice supplier, dan tipe pembelian yang mengikuti batch.
- Audit Event dan Rekonsiliasi: halaman baca/operasional, run rekonsiliasi, akui/selesaikan temuan.
- Virtualisasi tabel produk desktop dan pemecahan chunk vendor.
- CI: service PostgreSQL 18, snapshot schema/seed minimal di `database/ci/`.
- Purchase batch: transaksi `purchase_batches` + `purchases` dengan ID sama, mirror field, conflict 409.
- Fondasi capture offline: tabel `purchasing_capture_*` tersedia di dev/test melalui migration guard; schema contract test memverifikasi kolom dan index foto multi-sisi.
- Pembelian lapangan Fase 1: PWA `/purchasing/offline` dengan Edge shell, manifest, service worker, IndexedDB Dexie, priming master data, endpoint bootstrap, checklist kesiapan, storage meter, dan uji cold-start offline.
- Pembelian lapangan Fase 2: tab **Lapangan** di halaman Pembelian, daftar draft lokal, form kunjungan/batch/supplier, editor item/produk kandidat, dimensi mm, grid foto enam sisi dengan kompresi + hash, autosave, dan uji E2E lokal termasuk reload offline. Deploy debug sudah memuat fase ini; E2E HTTPS (tab, kunjungan, item, foto, reload offline) lulus.
- Pembelian lapangan Fase 3: endpoint sync kunjungan/item/foto dengan optimistic version, konflik 409, foto privat di `UPLOAD_PATH`, endpoint foto terautentikasi, tombol Sinkronkan draft, status tersinkron/konflik/gagal, serta uji E2E sync + foto + reload offline. Deploy debug sudah memuat fase ini; E2E HTTPS sync kunjungan/item/foto, endpoint foto 200, dan reload offline lulus.
- Pembelian lapangan Fase 4: finalisasi kunjungan menjadi supplier purchase + purchase detail, pembuatan batch/supplier baru, antrean review produk baru, pembuatan produk dari pengajuan (superadmin), auto-resume setelah review, status pending review/final/konflik, serta tab Foto lapangan di detail pembelian. Deploy debug sudah memuat fase ini; E2E HTTPS finalisasi, detail purchase, dan foto lapangan lulus.
- Deploy debug Sumopod: systemd `purchase-only.service`, nginx + Certbot HTTPS, PostgreSQL `purchase_only` dari schema/seed CI, Chromium Playwright, dan PWA teruji cold-start offline. Panduan ada di `docs/deployment-sumopod.md`.
- Purchase request: form kiri + daftar kanan, multi-item, draft/update/submit, approve dengan qty per item (0 s.d. qty diminta), reject, cancel, fulfillable items, scope branch staff.
- Error handler JSON untuk `/api/*`.
- Purchase langsung tanpa batch, relasi SKU-varian, capture foto/ukuran opsional dengan antrean master-data, pengukuran gudang tertunda, pencarian master data debounced, quick-add produk/varian, dan exact/near image search dengan provider embedding opsional.

## Test

`npm test` → **271 test lulus** (unit, integration, functional). Gate `typecheck`, `lint`, `build` juga lulus. Lint menyisakan 2 warning pada asset Android generated. Database test disiapkan dengan `npm run test:db:up` (purchase_test di port 5433).

Test bridge membuktikan:

- `purchase_batches.id = purchases.id`
- detail resolve melalui `purchase_id` dan `supplier_purchase_id`
- marking code resolve ke `marking_code_details.purchase_detail_id`
- row `purchases` kedua untuk ID yang sama ditolak

## Temuan schema penting

1. Database memiliki migration `1783400000000`–`1783600000000` yang tidak ada di repo Gudang: `workflow_status`, `reviewed_at`, `approved_at`, `purchasing_audit_logs`, `purchasing_capture_*`. Migration capture sudah ditambahkan ke repo ini dengan guard idempoten dan masuk schema CI; database target tetap harus diverifikasi read-only.
2. `purchase_payments.method` adalah `text` tanpa CHECK; enum `cash/bank_transfer/credit/other` harus divalidasi aplikasi.
3. Enum TypeScript Gudang memakai `alipay`, bukan `other`; aplikasi ini memakai `other` sesuai keputusan.
4. Baseline audit mencatat 38 `purchase_details` legacy tanpa `supplier_purchase_id`; clone dev/test saat ini juga berisi 38 detail dan seluruhnya belum memiliki `supplier_purchase_id`. Catatan lama tentang 549 detail yang sudah terhubung tidak terverifikasi pada environment ini.
5. `purchases.batch_number` unik; mirror wajib unik.
6. `inbound_items` tidak memiliki unique constraint per detail; duplicate inbound tidak dicegah DB.

## Ruling yang diambil

- Destination wajib lengkap sebelum finalisasi, agar detail tidak terlihat prematur oleh inbound Gudang.
- Finalisasi harus mengisi `status` dan `workflow_status` agar konsisten dengan schema aktual.
- `resolved_master_id` divalidasi di service, bukan polymorphic FK.
- Exception rekonsiliasi memakai FK `ON DELETE CASCADE` ke `purchase_details` agar tidak memblokir operasi existing.
- API error memakai JSON; browser tetap memakai halaman Inertia.

## Belum selesai

- Invoice, payment, dan attachment.
- Marking code hanya bisa dibuat dari detail yang memiliki `supplier_purchase_id`; 38 detail legacy belum bisa dipilih. Perlu backfill relasi atau dukungan sumber `simple purchase`.
- Legacy read-only (mekanisme cutover belum diputuskan).
- Penjadwalan otomatis rekonsiliasi harian (run manual sudah ada).
- Volume produksi untuk `UPLOAD_PATH` dan batas 10×10 MB pada environment nyata.
- Desain offline-first final di `docs/superpowers/specs/2026-12-13-offline-purchasing-design.md` (master data hibrida, finalisasi offline bersyarat, foto kondisional). Fase 0 (schema), Fase 1 (PWA shell/IndexedDB/priming), Fase 2 (capture lokal), Fase 3 (sync capture + foto), dan Fase 4 (finalisasi/materialisasi + review produk + foto di detail) selesai; Fase 5 hardening/pilot berikutnya.
- Verifikasi tabel capture dan foto lama di database production belum dilakukan; menunggu akses read-only.
- Login manual dengan password user dev.
- Deployment production: domain, port, SSL, process manager, health check. Instance debug sudah live di `https://purchase-only.103-42-244-197.sslip.io` dengan database seed CI, bukan data production.

## Gate berikutnya

1. Password salah satu user dev untuk uji login manual.
2. Path storage attachment dev.
3. Backfill `purchase_details.supplier_purchase_id` untuk 38 detail legacy atau setujui dukungan sumber `simple purchase` pada marking code.
4. Penjadwalan rekonsiliasi harian otomatis.
5. Implementasi Fase 5: hardening, pengujian perangkat fisik, pilot lapangan, dan acceptance test.
6. Uji perangkat fisik PWA (Android Chrome, iOS Safari, kamera, airplane mode).
7. Acceptance test.
8. Putuskan apakah instance debug tetap memakai seed atau diisi salinan data; siapkan deployment production terpisah.

## Photo measurement — mode cepat + presisi (14 Des 2026)

- Modul murni di `shared/measure/`: geometri homografi, skala kotak acuan, aturan bentuk `box`/`cylinder`/`sphere`/`irregular`, dan kualitas kartu termasuk konsistensi skala X/Y.
- **Mode cepat (default):** dua kotak (kartu, barang), tanpa homografi; selisih skala X/Y >5% → fair, >12% → rejected; kartu <8% lebar frame → rejected.
- **Mode presisi (opsional):** 4 sudut kartu + homografi; kotak barang tetap satu geseran.
- UI "Ukur dari foto" menampilkan petunjuk kontekstual, kualitas, pratinjau angka + CBM, dan tombol Terapkan. Handle 44 px, pinch-zoom, pan, loupe.
- Panduan offline 4 layar muncul sekali (meta perangkat), bisa dilewati dan dibuka lagi lewat tombol "?"; animasi inline SVG/CSS, hormati `prefers-reduced-motion`.
- Item editor menampilkan badge "Dari foto (±)" atau "Dikoreksi"; edit manual menyimpan `correctedMm` dengan versi baru, `measuredMm` tetap.
- Satu baris `purchasing_capture_measurements` per dimensi (tanpa migration schema); `points` JSON menyimpan mode, bentuk, kotak/titik.
- Retake foto menandai measurement `stale` ("Perlu ukur ulang"), tidak menghapus field dimensi item.
- Bukti manual HTTPS: quick dan precise menghasilkan 200 × 120 mm dari citra sintetis; koreksi 210 tercatat; sync menyimpan 2 baris tanpa duplikat; panduan tidak muncul lagi setelah reload.
- Ukuran aset panduan ±19 KB (di bawah batas 100 KB), tanpa aset eksternal.
- E2E Playwright: **24/24 check lulus** (`MEASURE_E2E_PASS=... node tests/e2e/measure.cjs`), screenshot panduan di `tmp/measure-guide-1..4.png` (tidak di-commit), termasuk offline, visibilitas viewport foto, thumbnail field, dan overflow 360/390 px.
- Perbaikan mobile 15 Des: viewport foto tidak lagi kolaps (frame ber-aspect-ratio), pilihan bentuk 2 kolom di layar kecil, padding safe-area status bar, dan auto-scroll ke foto/hasil saat langkah berubah.
- Optimasi mobile 15 Des (lanjutan): toggle "Sisi depan/samping" dihapus — field ditentukan dari sisi foto (Depan/Belakang → Panjang+Tinggi, Kiri/Kanan → Lebar, Atas/Bawah → Panjang+Lebar; tabung/bola menyesuaikan) dan thumbnail menjelaskan field yang diisi. Pemilihan titik diganti **tarik diagonal** (tekan satu sudut, tarik ke sudut seberang) dengan loupe mengikuti jari; handle tersisa untuk koreksi. Tombol "Lanjut" tepat di bawah foto.
- Belum: uji perangkat fisik, kalibrasi akurasi, deteksi marker.

## Foto kamera Android ke galeri (15 Des 2026)

- `inertia/lib/device_gallery.ts` menyalin foto kamera baru ke galeri Android lewat download yang diindeks MediaStore; foto lama dari galeri tidak diduplikasi.
- Alur **online** (foto bukti pergerakan) mendapat tombol **Ambil foto** (kamera native) dan otomatis menyalin foto baru; PWA lapangan juga menyalin foto kamera baru.
- Uji langsung Redmi 25062RN2DY (Android 16, Chrome 159) lewat USB: kamera native terbuka, file `bukti-pembelian-*.png` muncul di `/sdcard/Download` dan MediaStore, movement tersimpan di server.
- Foto masuk koleksi **Download** pada Galeri, bukan folder `DCIM/Camera` (batasan browser; butuh wrapper native untuk DCIM langsung).

## Pengukuran garis dan target terpisah (16 Des 2026)

- Mode cepat kotak diganti **mode garis** (default): untuk tiap dimensi tarik satu garis pada sisi kartu potret (sisi panjang 85,6 mm / pendek 53,98 mm) lalu satu garis dari ujung ke ujung barang; hasil selalu berstatus **Estimasi**. Mode presisi 4 sudut kartu + homografi tetap tersedia.
- Target ukur **Barang / Kemasan / Bagian set** dipilih di grid foto dan layar ukur. Foto per target disimpan berdampingan (satu sisi bisa banyak foto) beserta `targetKind`/`targetName` lokal; pengukuran dan set tersimpan per target.
- Foto minimum disarankan per bentuk (balok: Atas + sisi tegak; tabung: samping + Atas; bola: satu foto jelas; tidak beraturan: sesuai dimensi) ditampilkan sebagai status kelengkapan; tombol terapkan set menunggu status lengkap.
- Satu set dipilih lewat **Gunakan untuk item** / **Gunakan untuk item pembelian**; set target lain tetap tersimpan sebagai bukti. Item editor memakai set aktif untuk badge dan koreksi manual; set aktif disimpan di meta lokal per item.
- Titik ukur garis (`cardStart`, `cardEnd`, `start`, `end`, target, `referenceSide`) disimpan di JSON `points`; server menerima mode `line` dan metadata target tanpa perubahan schema/migrasi. Validasi submit tetap diameter > 0 atau P/L/T > 0.
- Hapus foto menandai pengukuran yang memakai foto itu `stale` (tidak menghapus field item); `PhotoGrid` menampilkan daftar foto per target.
- Unit baru: `tests/unit/measure_line.spec.ts` (10) dan `tests/unit/measure_workflow.spec.ts` (7). Functional `purchasing_capture_sync.spec.ts` 6 lulus. E2E lokal Playwright: 25/25 check lulus dengan `MEASURE_E2E_OFFLINE=0` (service worker hanya aktif pada build produksi); check offline shell tetap ada untuk instance produksi.
- Panduan offline 4 layar diperbarui ke alur target/garis; tetap inline SVG/CSS tanpa aset eksternal.
- Belum: uji perangkat fisik lapangan, kalibrasi akurasi, penerapan aturan kepemilikan set aktif ke UI lain di luar item editor (mis. tampilan detail kunjungan), dan build/deploy instance debug.

## Pembelian lapangan cepat, cadangan foto terverifikasi, dan deteksi kartu (17 Des 2026)

Plan acuan: `docs/superpowers/plans/2026-12-16-fast-field-purchasing.md`. Baseline tahap 0: angka SLA/toleransi kemudian ditetapkan pengguna pada 17 Des 2026: **selisih pengukuran maksimal 0,5 cm (5 mm)** terhadap ukuran acuan/manual. Implementasi lalu diuji terhadap batas tersebut pada fixture sintetis (lihat bagian Verifikasi); pengukuran lapangan dengan pembanding manual tetap perlu dicatat di lapangan. Fakta kode yang berbeda dari plan saat mulai: `measure_screen.tsx` sudah memakai mode garis + presisi, `preciseKindValues()` kiri/kanan masih hanya lebar, dan `photo_grid.tsx` memanggil unduhan download tanpa verifikasi.

### Tahap 3 — dua salinan foto terverifikasi (didahulukan)

- Plugin Capacitor baru `PhotoBackupPlugin` (`android/app/src/main/java/id/dsi/purchaseoffline/`) menulis ke `MediaStore` di `Pictures/Pembelian Lapangan` dengan nama stabil `pembelian-<photoId>.<ext>`, membaca ulang byte, mencocokkan SHA-256/ukuran, dan mendekode gambar; entri setengah jadi/salah dengan nama sama dibersihkan sebelum tulis ulang. `MainActivity` mendaftarkan plugin; manifest menambah izin kamera dan `WRITE_EXTERNAL_STORAGE` maks SDK 28.
- Logika murni `shared/photo_backup.ts` + `inertia/offline/photo_backup.ts`: status aman hanya diberikan setelah record IndexedDB (magic format + ukuran + hash) dan file eksternal (exists + decode + ukuran + hash) sama-sama valid. Meta per foto di tabel `meta` (`photoBackup:<id>`), tanpa migrasi IndexedDB. Retry idempoten, rekonsiliasi setelah proses terputus (cari file dengan nama stabil), dan file eksternal yang hilang mengubah status menjadi perlu cadangan.
- UI `PhotoGrid` dan `VisitDetail` menampilkan `N foto aman di HP / M perlu cadangan`, aksi `Cadangkan` per foto, backfill massal, dan `Periksa ulang cadangan`. Pemeriksaan ulang berjalan saat kunjungan/item dibuka dan saat aplikasi kembali aktif dari Galeri (`visibilitychange`); `PhotoGrid` menampilkan status memeriksa sebelum hasil verifikasi lengkap. Plugin native membersihkan baris MediaStore duplikat/setengah jadi milik nama file yang sama saat rekonsiliasi. PWA tidak pernah mengklaim aman di HP; file Download dijelaskan tidak dapat diverifikasi otomatis. Hapus foto/item tidak menghapus salinan Galeri dan menjelaskan arsipnya.
- Backfill 4 foto lama Redmi selesai **setelah** salinan PC dibuat di `/home/wafiq/purchase-redmi-backups/redmi-backup-20261216-234457.tar.gz`: 4 file JPG identik hash dengan metadata IndexedDB, 4 berkas di `Pictures/Pembelian Lapangan`, 4 baris MediaStore (`owner_package_name=id.dsi.purchaseoffline`, `relative_path=Pictures/Pembelian Lapangan/`, `is_pending=0`), dan satu foto dibuka visual di aplikasi penampil gambar.
- Uji fisik Redmi 25062RN2DY (Android 16): upgrade APK debug dari 1.6/7 ke build repo 1.9/10 mempertahankan data; setelah restart status tetap `4 foto aman di HP / 0 perlu cadangan`; menghapus satu file eksternal mengubah status menjadi `3/1` dengan alasan jelas; retry memulihkan file dengan hash `a611b2…9919b` tanpa duplikasi (tetap 4 file); `savePhoto` ulang mengembalikan URI yang sama; `verifyPhoto` untuk URI hilang mengembalikan `exists:false`.

### Tahap 1 — alur cepat pembelian

- `item_editor.tsx`: urutan utama Produk → Jumlah → Foto barang → Harga; dimensi, tujuan item, detail produk, dan catatan dipindah ke `<details>` **Lengkapi nanti**. Default gudang/divisi dari kunjungan dipertahankan dan tetap dapat diubah. Validasi nama/produk, qty bilangan bulat, harga, dan tujuan tidak dilonggarkan.
- Tombol **Simpan & tambah barang** menunggu `persist()` lalu memanggil alur `addItemToVisit()`; kunci in-flight mencegah item kosong ganda saat klik berulang atau validasi gagal. Peringatan foto ukur minimum belum lengkap ditampilkan sebelum/sesudah simpan; item tidak disebut siap diukur.

### Tahap 2 — antrean “Perlu dilengkapi”

- `shared/measure/workflow.ts`: `missingDimensions`, `missingPhotoGroups`, `assessItemCompleteness`, `dimensionKindsForPhotoSide`, `preciseDimensionValuesForSide`, dukungan pengecualian foto eksplisit. Pemetaan kiri/kanan mode presisi kini juga mengisi tinggi tanpa mengubah data ukur lama.
- `inertia/offline/completeness.ts` + `VisitDetail`: antrean per item untuk foto ukur sesuai `photoRequirementGroups()`, dimensi sesuai `kindsForShape()`, tujuan item, pengukuran stale, dan cadangan foto APK; aksi langsung menuju item/foto/dimensi (`/photos`, `/dimensions`, `/details`); opsi `Lanjut tanpa foto` tetap mempertahankan status “Perlu foto” dan mewajibkan dimensi manual. Draft parsial tetap dapat disinkronkan lewat `Sinkronkan draft`; `submitVisit()` menolak memulai finalisasi bila checklist lokal belum siap dan server tetap otoritatif.

### Tahap 4 — kamera berpanduan dan deteksi kartu offline

- Panduan ukur langkah pertama menampilkan contoh kartu potret dan mendatar sekaligus; teks dan deteksi kartu menerima kedua orientasi.
- `camera_capture.tsx`: pratinjau `getUserMedia` kamera belakang, garis bantu grid 3x3 pada pratinjau, panduan visual hanya area putus-putus “Area barang yang diukur” dan pengingat teks agar kartu acuan terlihat sebidang — sama jauh dari kamera (tanpa bingkai posisi/orientasi kartu karena kartu dideteksi otomatis dari foto; orientasi mendatar/potret ditangani deteksi), tombol ambil setelah pengguna menekan; seluruh kontrol (tutup, ambil foto, fallback) dikelompokkan di panel bawah dekat jempol dengan tombol utama lebar penuh, pemeriksaan kualitas gelap/datar/buram sebelum dipakai, opsi tetap pakai/ambil ulang, fallback kamera sistem/pilih foto, dan penghentian track saat keluar. Mode PWA tetap memakai file input.
- `shared/measure/card_detection.ts`: deteksi segi empat kartu offline dari piksel foto (Sobel + Hough dengan penghalusan akumulator lintas sudut + validasi rasio/perspektif/edge support + tolak kandidat ganda/ambigu + penghalusan garis/subpiksel); menolak foto gelap/datar/buram (kualitas gambar) dan kartu <15% lebar foto; overlay tidak menjadi geometri acuan. `MeasureScreen` menganalisis foto hingga sisi terpanjang 1000 px agar akurasi memenuhi toleransi 0,5 cm; viewport ukur menampilkan garis bantu grid 3x3 saat menggambar; kartu kustom tidak dideteksi otomatis dan diarahkan ke penandaan manual. `MeasureScreen` menjalankan deteksi pada foto sebenarnya, menampilkan sudut kartu yang dapat digeser, menyimpan `points.corners` + `photoSha256`, memakai homografi per dimensi (satu garis satu dimensi), dan menyediakan fallback garis kartu manual + mode presisi. `shared/measure/quality.ts` mendapat `assessImageQuality`.

### Optimasi kecepatan ambil foto (18 Des 2026)

- Kamera dalam aplikasi sekarang menggambar frame video langsung ke canvas maksimal 1600 px dan meng-encode JPEG **sekali** (kualitas simpan grid), bukan encode penuh lalu decode/encode ulang di `PhotoGrid`; aliran kamera dihentikan sebelum encoding.
- Pemeriksaan kualitas gambar berjalan bersamaan dengan encoding JPEG.
- Jalur APK `fresh` menulis ke MediaStore sekali, membaca ulang file + decode di plugin native, lalu membaca ulang record IndexedDB; tidak ada verifikasi ganda sebelum/sesudah tulis dan base64 memakai byte database yang sudah terbaca.
- Setelah foto baru disimpan, `PhotoGrid` memakai status cadangan yang baru diverifikasi (tidak memverifikasi ulang semua foto item); verifikasi penuh tetap berjalan saat item dibuka dan saat kembali dari Galeri.
- E2E lokal mengukur ambil foto dengan kamera palsu: **84 ms** dari konfirmasi sampai foto tersimpan (browser uji), 34/34 check lulus.

## Verifikasi

- `npm run typecheck` lulus.
- `npm run lint` lulus tanpa error (2 warning pada aset build Android yang ter-generate dan tidak di-commit).
- `npm test` (unit + functional) **232 test lulus**; unit baru `photo_backup.spec.ts` (7) dan `measure_card_detection.spec.ts` (7, termasuk uji toleransi akurasi 0,5 cm serta penolakan kartu terlalu kecil/buram), tambahan `measure_workflow.spec.ts`.
- `npm run build:native` lulus (497,65 KB JS) dan `./gradlew assembleDebug` lulus. APK debug terpasang di Redmi adalah build pengujian; belum ada bump versi/tag/deploy.
- **Akurasi terhadap target 0,5 cm:** uji unit sintetis kartu 300 px pada foto 1600×1200 (dianalisis 1000 px) menghasilkan selisih **0,272 cm** untuk objek 34,2 cm; Playwright lokal menghasilkan **19,91 cm** untuk acuan ±20,02 cm (selisih ±0,11 cm) dan **4,95 cm** untuk acuan ±5,00 cm (selisih ±0,05 cm). Semua di bawah 0,5 cm pada fixture sintetis; perlu dibandingkan dengan ukur manual di lapangan karena kemiringan/pegang kartu/parallax tidak tercakup fixture.
- Optimasi deteksi kartu (18 Des 2026): ambang Sobel via histogram (tanpa sort), tabel cos/sin Hough, matriks garis paralel + early-exit skor tepi, dan pesan “Mendeteksi kartu acuan…” dirender sebelum perhitungan; deteksi pada foto 1200×1600 di Redmi 25062RN2DY turun dari ±1,6 dtk menjadi ±0,54 dtk.
- Penyederhanaan UI untuk pengguna awam (18 Des 2026): beranda menampilkan “3 langkah mudah” dan melipat status perangkat; form pembelian mengisi tujuan otomatis bila master tunggal, field opsional dilipat, dan label memakai istilah sehari-hari; daftar barang dipindah ke atas di detail pembelian; checklist kelengkapan dilipat; detail barang hanya menampilkan foto utama dengan “Sisi foto lain (opsional)”; pengaturan kartu/target ukur dilipat; tombol finalisasi menjadi **Selesaikan Pembelian**. Manual book mobile tersedia di `docs/manual-pembelian-offline-mobile.md` (juga `.html` dan `.pdf`) dengan screenshot di `docs/manual-mobile/`. Diuji pada Redmi 25062RN2DY (home, form pembelian, detail barang, layar ukur) tanpa overflow horizontal.
- E2E lokal permanen `tests/e2e/field_flow.cjs` terhadap build native offline (server statis, IndexedDB sintetis; **34/34 check lulus**): alur cepat, validasi gagal tidak menambah item, simpan+tambah satu item, status foto PWA, antrean & aksi item, draft offline, deteksi kartu + satu garis per dimensi (20 cm & 5 cm), fallback manual, fallback kamera, dan matriks viewport 320×640–768×1024 + landscape 844×390 tanpa overflow horizontal.
- Perbaikan deteksi kartu & presisi ukur (18 Des 2026):
  - `shared/measure/card_detection.ts`: voting Hough lunak lintas bin sudut pada koordinat terpusat, pemilihan garis beragam per sel orientasi-spasial, validasi tepi lebih ketat (skor + cakupan sampel kuat per sisi), filter tampilan kartu (terang/netral, bukan layar gelap/kardus), preferensi bidang lebih luar untuk tepi ganda, dan penolakan kandidat ambigu/rival. Menolak kotak kardus/monitor palsu; deteksi foto KTP pada latar meja ramai (foto uji perangkat, tidak di-commit) turun dari quad salah (85% yakin) menjadi kartu benar (94% yakin). Pada foto kedua yang lebih sulit, detektor menolak menebak dan menampilkan fallback **Garis kartu manual**. Unit test ditambah 2 skenario latar ramai (total 105 unit test lulus).
  - `inertia/offline/measure_screen.tsx`: zoom hingga 4× (tombol + cubit dua jari dengan fokus pin), tombol **Geser foto** + geser dua jari saat zoom, loupe 128 px untuk ujung garis dan sudut kartu dengan pembesaran mengikuti zoom, label sisi kartu manual dipertegas, orientasi kartu potret/mendatar pada mode presisi diperbaiki (`referenceCornersForQuad`), peringatan kandidat jauh dari kartu, dan panduan **kartu harus datar sebidang (jangan berdiri/dipegang tegak)** di kamera, panduan, layar ukur, dan manual book. `shared/measure/geometry.ts` + unit test orientasi kartu potret/mendatar.
  - Akurasi: foto contoh pengguna menunjukkan kartu berdiri tegak di samping kotak (bukan sebidang dengan sisi yang diukur), sehingga homografi ekstrapolasi bisa meleset (25,25 cm menjadi 27,14 cm setelah sudut kartu diperbaiki; ukuran kotak asli 31,5 cm). Panduan kini menekankan kartu datar sebidang/A4 untuk barang panjang; dengan penempatan sebidang, fixture sintetis tetap ≤0,5 cm (uji toleransi unit lulus; E2E lokal 19,91 cm vs target ±20,02 cm dan 4,95 cm vs ±5,00 cm).
  - Verifikasi: `npm run typecheck` lulus; lint 0 error (2 warning aset Android); 105 unit test lulus; `npm run build:native` + `./gradlew assembleDebug` lulus; APK terpasang di Redmi 25062RN2DY. Di perangkat: foto depan terdeteksi 94% (~0,78 dtk termasuk navigasi), foto lain kembali ke manual tanpa quad salah, zoom 2×, pan, dan loupe ujung garis/sudut berfungsi tanpa overflow horizontal. E2E `field_flow.cjs` 33/34 (hanya 404 `/favicon.ico`), precision UI lokal (zoom/pan/pinch/loupe ujung garis & sudut) 8/8 lulus. Manual book `.md`, `.html`, `.pdf` diperbarui.
- Fitur **Cek Posisi Kartu** (18 Des 2026): `shared/measure/placement.ts` menilai kartu terlihat utuh/cukup besar, bentuk lurus & proporsional (rasio sisi, perspektif, sudut), serta sisi kartu lurus & jelas dengan sampling gradien lokal pada piksel foto; `MeasureScreen` menampilkan panel status (hijau/kuning/merah + detail), peringatan jarak garis ukur terhadap kartu, dan konfirmasi visual wajib **“Kartu sudah datar sebidang”** sebelum **Lanjut ke barang / Lihat hasil**. Mode garis manual menampilkan peringatan bahwa bentuk kartu tidak dicek otomatis; mode presisi memakai penilaian quad yang sama; panduan langkah 1 kini memiliki contoh benar (kartu datar) vs salah (kartu berdiri). Unit test `measure_placement.spec.ts` (4) ditambah; total 109 unit test lulus; `field_flow.cjs` 35/36 (hanya 404 `/favicon.ico`); precision UI lokal lulus; APK terpasang di Redmi 25062RN2DY dan panel pada foto asli menampilkan ketiga cek otomatis **lulus** (status Belum dikonfirmasi). Manual book `.md/.html/.pdf` diperbarui.
- Cek kartu langsung di kamera (18 Des 2026): `inertia/offline/camera_capture.tsx` menjalankan deteksi kartu + penilaian posisi berkala (±0,85 dtk) pada frame pratinjau kamera (maks 480 px), menampilkan overlay kotak kartu (hijau/kuning/merah) dan panel status **“Mencari kartu acuan… / Kartu siap difoto / Kartu terdeteksi — periksa posisi / Posisi kartu belum siap”** beserta pengingat kartu datar sebidang. Tidak memblokir tombol ambil foto (kartu gelap/mengkilap tetap bisa difoto lalu pakai **Garis kartu manual**). Diuji dengan video kamera palsu sintetis berisi kartu: status berubah menjadi **Kartu siap difoto** dan overlay polygon tampil; `field_flow.cjs` **36/37** (hanya 404 `/favicon.ico`), 109 unit test lulus; manual book `.md/.html/.pdf` diperbarui.
- Pratinjau kamera penuh layar & deteksi latar ramai (18 Des 2026):
  - `inertia/offline/camera_capture.tsx` + `capture.css`: modal kamera kini memakai pratinjau video penuh `100vw × 100dvh` seperti kamera bawaan; header (judul + tombol tutup) dan kontrol aksi menjadi overlay di atas pratinjau, grid 3×3 serta panduan area barang tetap tampil, tombol **Ambil foto** dekat jempol. Cek kartu langsung memakai frame maks 640 px setiap ±650 ms. Diverifikasi di Redmi 25062RN2DY portrait 384×832 dan landscape 832×384: pratinjau penuh layar, overlay tidak bertumpuk/overflow, kamera terbuka dan loop cek kartu berjalan.
  - `shared/measure/card_detection.ts`: pemilihan puncak Hough dinormalisasi panjang chord orientasi (`votes / sqrt(lineChord)`), penipisan garis ganda diperlonggar (sudut <0,07 rad; jarak rho < max(6 px, 1,2% minDim)), dan batas sisi minimum kandidat 9% minDim. Foto pengguna berlatar meja ramai yang sebelumnya gagal (`null`) kini terdeteksi otomatis **92% yakin** (3 cek posisi lulus, 1 peringatan sisi kiri kurang jelas — tidak memilih quad latar); live camera 640 px dan foto 1000 px sama-sama mendeteksi kartu.
  - Unit test regresi baru di `measure_card_detection.spec.ts` (latar meja ramai berisi 60 garis saingan; detektor lama `null`, detektor baru menemukan kartu dengan galat <0,02) — total **110 unit test lulus**. `typecheck` lulus, lint 0 error (2 warning aset Android), `build:native` + `./gradlew assembleDebug` lulus, APK terpasang di Redmi. `field_flow.cjs` 36/37 (hanya 404 `/favicon.ico`), `live_camera_e2e` 2/2, manual book `.md/.html/.pdf` diperbarui (screenshot kamera penuh layar baru).
  - Koreksi FOV/zoom kamera (18 Des 2026): pratinjau `object-fit: cover` pada video 3:4 di layar 384×832 hanya menampilkan ~61,5% lebar bingkai sehingga terasa dizoom ±1,6× dibanding kamera bawaan. `camera_capture.tsx` + `capture.css` kini memakai `.camera-stage` berasio sama dengan stream (ukuran dihitung dari `videoWidth/videoHeight` dan viewport, ikut berubah saat rotasi), video `object-fit: contain`, overlay kartu `xMidYMid meet`, serta grid/panduan di dalam stage. Perbandingan dengan screenshot kamera bawaan pengguna menunjukkan stream WebView sendiri masih memakai `resizeMode: crop-and-scale` (1200×1600) sehingga FOV lebih sempit daripada kamera bawaan mode 4:3; ditambahkan `aspectRatio: { ideal: 4/3 }` + `resizeMode: { ideal: 'none' }` pada `getUserMedia`. Diverifikasi di Redmi 25062RN2DY: portrait stream **1080×1440 (aspect 0,75, resizeMode `none`, 30 fps)** dengan stage 384×512, landscape stream **1440×1080 (aspect 1,333, resizeMode `none`, 30 fps)** dengan stage 512×384; sebelumnya saat `crop-and-scale` stream 1200×1600/1600×1200.
  - Pratinjau kamera responsif semua perangkat (18 Des 2026): ukuran `.camera-stage` diukur lewat `ResizeObserver` dari kotak pratinjau (bukan `window.innerWidth/Height`) dengan fallback tinggi `100vh` untuk WebView lama; inset panduan dihitung dari posisi header & kontrol aktual sehingga pada tablet/layar rasio kamera penuh kamera mengisi seluruh layar tanpa tertutup tombol, sedangkan HP tinggi tetap menampilkan bingkai 3:4 maksimal di tengah. Mode `.camera-guide.is-compact` meringkas panduan saat stage pendek. `openCameraStream` mencoba constraint FOV penuh (4:3 + `resizeMode: none`) lalu kandidat fallback, serta mencoba `resizeMode exact none` bila stream pertama masih `crop-and-scale`. Diverifikasi matriks kamera palsu 18 kombinasi (portrait 3:4: 320×568, 360×640, 360×800, 390×844, 412×915, 430×932, 600×960, 768×1024, 800×1280; landscape 4:3: 568×320, 640×360, 844×390, 1024×768, 1280×800, 800×480; mismatch 16:9 portrait: 390×844, 320×640, 360×800): semua lulus (stage maksimal, rasio = video, panduan di dalam stage, tidak tertutup header/kontrol, tombol terlihat). `field_flow.cjs` **41/42** (hanya 404 `/favicon.ico`) dengan cek layout kamera di 7 viewport 320×568–1024×768; `live_camera_e2e` 2/2; precision 10/10; unit 110; `typecheck` & lint 0 error; APK terpasang di Redmi (portrait 384×512, landscape 512×384, pengukuran ulang inset panduan ok). Manual book `.md/.html/.pdf` dan screenshot kamera diperbarui.
  - Penyederhanaan alur tambah barang / target <3 menit (18 Des 2026):
    - `inertia/offline/app.tsx`: tombol **Simpan & lanjut ke barang** pada pembelian baru kini langsung membuat item pertama dan membuka editor barang (tidak singgah ke halaman ringkasan).
    - `inertia/offline/item_editor.tsx`: urutan baru **Produk → Jumlah → Harga → Foto barang → Ukuran (cm) → Lengkapi nanti (opsional)**; checklist progres (**Produk, Harga, Foto, Ukuran x/y, Tujuan**) tampil di bawah judul; tombol **Ukur dari foto** dan kolom dimensi dipindah keluar dari accordion ke bagian **Ukuran (cm)** yang selalu terlihat; kolom dimensi mengikuti bentuk (kotak: Panjang/Lebar/Tinggi, tabung: Diameter/Tinggi, bola: Diameter); tombol ukur menuntun ambil foto wajib dulu bila belum lengkap; setelah semua foto wajib lengkap layar ukur terbuka otomatis (sekali per siklus foto); tombol bawah disederhanakan menjadi **Simpan barang** (primér, selesai & kembali) dan **Simpan & tambah barang** (sekunder), tombol Kembali duplikat dihapus; fokus masalah dimensi langsung menuju bagian Ukuran.
    - `inertia/offline/photo_grid.tsx`: target ukur default Barang dengan pilihan kemasan/bagian set dilipat di **Target ukur: Barang (ubah)**; teks kebutuhan foto disederhanakan; callback `onPhotoCaptured` & sinkronisasi bentuk ke editor item.
    - `inertia/offline/measure_screen.tsx`: panduan 4 layar tidak lagi menghalangi otomatis pada pembukaan pertama (tetap bisa dibuka lewat tombol **?**); foto diurutkan sesuai anjuran bentuk; setelah tiap pengukuran panel hasil menampilkan **Ukuran belum lengkap (x/y)** dengan tombol lanjut seperti **Ukur Lebar (foto Atas)** / **Ukur Tinggi (foto Depan)** yang otomatis memilih foto sesuai (konfirmasi **Kartu sudah datar sebidang** tetap wajib saat ganti foto); saat lengkap tampil **Semua ukuran sudah terisi (3/3)** dan tombol terapkan menjadi primér; petunjuk menggambar menyebut dimensi dan foto aktif.
    - Verifikasi: `typecheck` & lint 0 error; 110 unit test lulus; `field_flow.cjs` **47/48** (hanya 404 `/favicon.ico`) termasuk uji urutan bagian, checklist, tombol ukur menuntun foto, alur **Ukur Lebar → Ukur Tinggi dari foto Depan**, status lengkap 3/3, dan penerapan ke item; `live_camera_e2e` 2/2; precision E2E 10/10; fast-flow E2E browser (browser tanpa kamera + upload foto sintetis): pembelian baru → otomatis editor barang → 2 foto → layar ukur terbuka otomatis tanpa panduan menghalangi → 3 dimensi via tombol lanjut → terapkan → **Simpan barang** → item tersimpan lengkap, **25 aksi pengguna, ±8,5 dtk skrip**. Manual book `.md/.html/.pdf` + screenshot `item.png`/`measure.png` diperbarui.
    - Branch & deploy (18 Des 2026): branch `feat/offline-field-flow` dibuat dari `main`, seluruh perubahan di-commit (`9abe954`) dan di-push ke `origin`. Deploy ke instance debug Sumopod (`https://purchase-only.103-42-244-197.sslip.io`) memakai arsip `git archive HEAD` → extract ke `/var/www/purchase-only` → `npm ci` → `node ace codegen` → `npm run build` → restart `purchase-only.service`; service **active**, HTTPS `/login` **200**, dan aset build baru memuat teks alur baru. APK debug terpasang di Redmi sebelum perangkat dibawa pergi.
- Belum diverifikasi fisik: deteksi kartu live kamera terhadap kartu fisik di perangkat (diuji dengan video sintetis; izin kamera, pratinjau penuh layar, dan loop status sudah berjalan di Redmi), uji beban 10/100/1.000 foto di emulator, ruang penyimpanan penuh, force-kill tepat saat penulisan MediaStore, serta perbandingan akurasi 0,5 cm terhadap ukur manual di lapangan. Jangan memakai alur volume besar sebagai produksi sebelum gerbang tersebut lolos.

## Sinkronisasi pull terbaru, optimasi foto, dan penerapan ke Infinix (18 Des 2026)

### Perubahan yang ditarik dan digabung

- `git pull --ff-only origin main` memajukan `main` dari `4f2e9a6` ke `3df8995` (PR #3 `feat/offline-field-flow`: `9abe954` alur lapangan cepat + `3cb3451` dokumentasi deploy). Perubahan lokal yang belum di-commit (optimasi ambil foto 18 Des) disimpan lewat stash, lalu digabung ulang secara manual pada `camera_capture.tsx`, `photo_grid.tsx`, `tests/e2e/field_flow.cjs`, `shared/photo_backup.ts`, `inertia/offline/photo_backup.ts`, dan `tests/unit/photo_backup.spec.ts` agar jalur `fresh` (satu kali encode/tulis + verifikasi baca ulang) tetap ada di atas kode terbaru.
- Target pengguna 18 Des 2026: **toleransi ukuran 1–4 mm**, persiapan keberangkatan **±1 menit**, satu produk **2–3 menit**, alur sederhana, tanpa bug/duplikasi fungsi UI, dan dokumentasi. Target 4 mm menggantikan batas lama 5 mm pada pengujian baru; riwayat 5 mm di atas dibiarkan sebagai catatan baseline.
- Perbaikan bug dan UX yang ditemukan saat penggabungan:
  - `app.tsx`: `ItemEditor` dan `VisitForm` diberi `key` per id. Sebelumnya **Simpan & tambah barang** bisa mempertahankan state form lama pada item baru (nama/harga item sebelumnya terbawa); sekarang editor barang baru dimulai kosong.
  - `item_editor.tsx`: harga item baru tidak lagi terisi `0` otomatis; kosong sampai pengguna mengisi, sehingga checklist **Harga** tidak salah dianggap selesai.
  - `store.ts`: hapus item/kunjungan kini juga menghapus baris `measurements` agar tidak ada data yatim di IndexedDB.
  - Duplikasi UI dihapus: tombol CTA ganda di beranda (cukup **Buat pembelian offline** di kartu atas), tombol terapkan ganda di layar hasil ukur (`Set ukur tersimpan` tidak lagi menampilkan tombol untuk set aktif saat panel hasil sudah punya **Gunakan untuk item pembelian**), isu backup ganda di daftar **Yang masih perlu dilengkapi** (ditangani kartu **Foto tersimpan**), serta penggabungan beberapa isu data pembelian/dimensi menjadi satu aksi per item.
- Pengujian akurasi diperketat: unit sintetis `measure_card_detection.spec.ts` kini menuntut galat **≤0,4 cm (4 mm)** dan E2E `field_flow.cjs` memakai batas ≤0,4 cm untuk Panjang/Lebar/Tinggi.
- Versi APK debug dinaikkan ke **2.0 / versionCode 11** dan dibangun dengan JDK 21 (`/tmp/opencode/jdk21`) + Android SDK (`/home/wafiq/Android/Sdk`).
- Manual book `docs/manual-pembelian-offline-mobile.md`, `.html`, dan `.pdf` diperbarui: target persiapan ±1 menit, target barang 2–3 menit, target akurasi 1–4 mm, daftar isu tanpa duplikasi Cadangkan, dan tombol kirim draft **Kirim sekarang** saja.

### Verifikasi

- `npm run typecheck` lulus; `npm run lint` 0 error (2 warning lama pada aset Android ter-generate yang tidak di-commit).
- `npm test` (unit + integration + functional) **242 test lulus**.
- `npm run build:native` lulus (523,03 KB JS; peringatan ukuran chunk >500 KB tetap ada, bukan error).
- E2E lokal `node tests/e2e/field_flow.cjs`: **51/51 check lulus**; termasuk editor barang baru kosong setelah **Simpan & tambah barang**, hanya satu tombol terapkan pada hasil ukur, tidak ada overflow 320×640–1024×768/landscape, tanpa error console. Akurasi fixture: Panjang **19,91 cm** vs target ±20 cm (galat ±1,1 mm), Lebar **4,95 cm** vs ±5 cm (±0,5 mm), Tinggi **3,96 cm** vs target uji ±4,25 cm (±2,9 mm); unit sintetis **2,72 mm** — semuanya di bawah 4 mm. Ambil foto kamera palsu **±515 ms** dari konfirmasi sampai tersimpan (satu foto, PWA).
- Benchmark alur browser lokal (skrip `/tmp/opencode/fast_flow_bench.cjs`, build `dist-native`, tanpa kamera fisik): pembelian baru → editor barang pertama **378 ms waktu skrip** (6 aksi input utama); item baru lengkap dengan 2 foto + 3 dimensi + simpan **3,96 dtk waktu skrip** (foto kedua **118 ms**, tanpa error runtime), dimensi tersimpan `[203,3; 49,5; 39,6] mm`. Angka ini adalah waktu otomatis skrip, bukan waktu manusia; alur dirancang agar pengguna mencapai target ±1 menit / 2–3 menit.
- APK debug 2.0/11 (`sha256 d07bc4e4…a1015a`) terpasang dengan `adb install -r` pada **Infinix X6532 (Infinix SMART 9, Android 14, 720×1600)** yang terhubung USB. Verifikasi langsung via `adb` + WebView DevTools:
  - `dumpsys package`: `versionName=2.0`, `versionCode=11`, data lama tetap ada (draft `Cbcbcb` dengan 2 foto; status **2 foto aman di HP / 0 perlu cadangan**).
  - UI beranda hanya menampilkan satu tombol **Buat pembelian offline**; detail kunjungan menampilkan isu dimensi tergabung satu aksi; layar ukur dan form pembelian baru tanpa overflow horizontal (`scrollWidth=360` pada viewport CSS 360×800); tidak ada error console/runtime.
  - Kamera dalam aplikasi terbuka di perangkat: stream **1200×1600**, `readyState=4`, stage 360×480 di tengah pratinjau penuh 360×800, tombol ambil 70 px dari bawah, tanpa overflow. Pengambilan foto fisik dengan kartu nyata di Infinix belum dilakukan pada sesi ini (uji kamera hanya membuka pratinjau lalu menutup tanpa menyimpan foto).
- File hasil build dan perubahan kode dokumentasi ini masih merupakan perubahan lokal di working tree (belum di-commit/di-push) sesuai permintaan untuk menarik perubahan terbaru dan menerapkannya ke perangkat.

### Sisa gerbang fisik

- Kalibrasi akurasi 1–4 mm terhadap pembanding ukur manual nyata di lapangan tetap perlu dicatat per sampel (kartu KTP/ATM atau kertas A4 datar sebidang, variasi jarak/miring/cahaya); fixture sintetis dan E2E sudah ≤4 mm.
- Uji beban 10/100/1.000 foto, ruang penyimpanan penuh, force-kill saat penulisan MediaStore, dan uji kamera fisik dengan kartu nyata di Infinix tetap menjadi gerbang sebelum pilot volume besar.

## Penyesuaian penamaan UI (19 Des 2026)

Permintaan pengguna: menyesuaikan penamaan di layar agar lebih cocok dan konsisten, seperti **Nama pembelian** dan istilah lain. Perubahan hanya pada teks/penamaan UI, pesan validasi, dokumentasi, dan tes; nama tabel/kolom API serta skema database tidak berubah.

### Pemetaan istilah

- **Kunjungan** → **Pembelian** (semua pesan/error/progres; termasuk pesan server di `purchasing_capture_service.ts` dan `purchasing_capture_submit_service.ts`).
- **Nama pembelian** → **Judul pembelian**; bagian form **Pembelian** → **Data pembelian**.
- **Item** → **Barang**: `Tujuan item` → `Tujuan barang`, `Catatan item` → `Catatan barang`, `Hapus item` → `Hapus barang`, `Item tersimpan/gagal` → `Barang tersimpan/gagal`, dan tombol **Gunakan untuk item pembelian** → **Terapkan ke barang** (set tersimpan lain: **Pakai ukuran ini**).
- **Produk existing** → **Produk terdaftar**; label pilihan **Sumber batch/supplier/produk** → **Pilih atau buat batch/supplier/produk**.
- **Master data** → **Data master**; **Sinkronkan master** → **Perbarui data master**; **Siap sync / Tersinkron** → **Siap kirim / Terkirim**; **Tidak ada pengukuran stale** → **Tidak ada pengukuran kedaluwarsa**.
- **Menunggu review produk** → **Menunggu persetujuan produk**; **Pembelian final dibuat** → **Pembelian selesai**; pesan finalisasi → **penyelesaian pembelian**.
- **Cadangkan / Cadangan** → **Salin ke Galeri / Salinan Galeri** (tombol tile `Salin`, tombol detail `Salin ke Galeri`, `Periksa ulang salinan`, status `Tersimpan di perangkat (PWA)`); pesan server `Cadangkan ulang` → `Salin ulang ke Galeri`.
- **Nomor invoice dari supplier** → **Nomor invoice supplier**; bagian **Invoice** → **Invoice / Nota**.
- Login: eyebrow `Purchase / Offline` → **Mode lapangan**; `Hubungkan akun Anda` → **Masuk ke akun Anda**; `Username / Password` → **Nama pengguna / Kata sandi**.
- Label lain: tombol utama **Buat pembelian offline** → **Buat pembelian baru**; daftar **Pembelian offline** → **Daftar pembelian**; step barang menjadi **Langkah 2 dari 3 · Isi barang yang perlu**; `Terakhir sinkron` → `Terakhir diperbarui`; `Produk existing` → `Produk terdaftar`; `Draft perangkat (PWA)` → `Tersimpan di perangkat (PWA)`.

### File dan verifikasi

- Diperbarui: `inertia/offline/{app,visit_form,item_editor,visit_detail,completeness,photo_grid,measure_screen,measure_guide,login,sync,api}.tsx|ts`, `shared/photo_backup.ts`, `app/services/purchasing_capture_{service,submit_service}.ts`, `tests/e2e/{field_flow,measure}.cjs`, `tests/e2e/README.md`, dan manual book `.md/.html/.pdf` (termasuk bagian istilah dan target waktu).
- `npm run typecheck` lulus; `npm run lint` 0 error (2 warning lama aset Android ter-generate).
- `npm test` **242 test lulus**; `npm run build:native` lulus (523,25 KB JS); E2E `field_flow.cjs` **51/51 check lulus** (tangkap foto kamera palsu 495 ms, akurasi fixture tetap ≤4 mm, tanpa error console/overflow).
- APK debug **2.2 / versionCode 13** (`sha256 24751457…0c87aed`) terpasang dengan `adb install -r` pada Infinix X6532 (Android 14); data lama tetap ada (draft `Cbcbcb`, 2 foto aman di HP / 0 belum tersalin).
- Verifikasi via WebView DevTools pada perangkat: beranda menampilkan **Buat pembelian baru** dan judul **Daftar pembelian**; form menampilkan **Judul pembelian**, **Pilih atau buat batch/supplier**, **Invoice / Nota**, **Nomor invoice supplier**; detail menampilkan **Salinan Galeri** dan `status barang tetap`; tidak ada istilah lama yang terdeteksi, tidak ada overflow horizontal (`360 px`), dan tidak ada error console/runtime.

### Push dan deploy (19 Des 2026)

- Commit `79beff3` (`feat: finalize field flow fixes and refine Indonesian UI naming`) sudah di-push ke `origin/main`.
- Deploy ke instance debug Sumopod (`https://purchase-only.103-42-244-197.sslip.io`) lewat rsync + `npm ci` + `node ace codegen` + `npm run build` + restart `purchase-only.service`; service `active`, `/login` HTTPS `200`, `/purchasing/offline` `302` (redirect login saat tanpa sesi), dan aset build `main-B1g8BWFm.js` memuat teks baru `Judul pembelian` / `Terapkan ke barang`.

## Verifikasi perangkat Redmi 25062RN2DY (19 Des 2026)

- APK debug 2.2/13 di-build ulang dari `main` (`4877fe2`) lalu dipasang `adb install -r` pada Redmi `25062RN2DY` (Android 16, 1080×2340, viewport CSS 384×832); data lama tetap ada (5 pembelian, 9 foto, 12 perubahan belum dikirim). Verifikasi layar via WebView DevTools: beranda/detail/form/editor memakai istilah baru, tanpa overflow horizontal, dan tanpa error runtime (hanya `404 /favicon.ico`).
- Uji kartu fisik live di kamera aplikasi (stream 1080×1440): kartu SIM C nyata terdeteksi otomatis `camera-live-check is-pass` ("Kartu siap difoto"), overlay polygon mengikuti kartu. Pengambilan foto berikutnya menghasilkan foto 1080×1440 (140.320 byte) yang tersimpan di IndexedDB dan salinan Galeri `/sdcard/Pictures/Pembelian Lapangan/pembelian-9b0cb47d-….jpg` dengan SHA-256 identik (`2df54fef…41850`), status "Foto aman di HP".
- Bug ditemukan & diperbaiki: saat layar ukur dibuka ulang untuk barang dengan bentuk tersimpan non-default (mis. Tabung), `activeKind` tetap default `length` sehingga petunjuk menyebut "Panjang" dan chip dimensi aktif tidak terpilih. Perbaikan di `inertia/offline/measure_screen.tsx` menyelaraskan `activeKind` dengan `kindsForShape(savedShape)` saat meta bentuk dimuat; regresi E2E ditambahkan di `tests/e2e/field_flow.cjs`.
- Pada foto nyata kartu SIM C + botol deodoran (foto Depan baru): deteksi kartu 91% yakin, tiga cek posisi kartu lulus. Mode garis dengan kartu terdeteksi, garis disempurnakan ke siluet botol (tepi luar diameter 172 px; tinggi dari puncak tutup ke dasar 526,5 px), menghasilkan **Diameter 3,25 cm** dan **Tinggi 10,02 cm** untuk barang "aaa" (Tabung); kedua nilai diterapkan ke barang (badge "Dari foto (±)"). Pengukuran tersimpan di IndexedDB dengan `mode=line`, `referenceSide=long`, 4 sudut kartu, `photoId` foto baru, status `pending`.
- Validasi manual pengguna (penggaris): Tinggi **9,7 cm** → selisih aplikasi **+3,2 mm**; Lebar **3,3 cm** → selisih aplikasi **−0,5 mm**. Kedua dimensi masih dalam toleransi 4 mm. Catatan: kartu berdiri bersandar di samping botol sehingga selisih tinggi 3,2 mm kemungkinan berasal dari perbedaan bidang/jarak kartu–botol dan pembulatan pengukuran manual; perlu sampel lapangan tambahan dengan kartu benar-benar sebidang.
- Verifikasi: `npm run typecheck` lulus; eslint 0 error pada file yang diubah; `npm run build:native` lulus (aset `index-sWCEg08d.js`); E2E `field_flow.cjs` **51/52** (satu-satunya gagal: `404 /favicon.ico` pada server statis lokal; check baru bentuk Tabung tersimpan lulus).
- Belum: uji beban/penyimpanan perangkat fisik (10/100/1.000 foto, ruang penuh, force-kill saat penulisan MediaStore) serta pengisian template `docs/photo-measurement-validation.md` dengan 10 barang dan variasi kondisi lapangan.

## Pengukuran objek baru — Milky Candy (19 Des 2026)

- Pengguna mengganti objek uji dengan botol semprot **Milky Candy** (dikategorikan **Tabung**). Item baru dibuat di pembelian "hjb" (`Milky Candy`, Produk baru, qty 1, harga 0) beserta 2 foto (Depan & Atas).
- Foto kamera dalam aplikasi sesi ini tertolak pemeriksaan ketajaman `assessImageQuality` (sharpness 9,5–9,8 < ambang 10) sehingga deteksi kartu otomatis tidak berjalan; pengukuran dilakukan dengan fallback yang tersedia:
  - Mode presisi manual (4 sudut kartu + kotak botol) menilai kualitas "Baik", tetapi karena citra tersimpan portrait dengan adegan miring 90°, lebar kotak (9,96 cm) adalah tinggi botol dan tinggi kotak (3,36 cm) adalah diameter botol sehingga label tertukar bila dipakai langsung.
  - Diulang dengan mode garis manual (garis sisi panjang kartu 8,56 cm + garis objek): **Diameter 3,19 cm** dan **Tinggi 9,92 cm**; kedua nilai diterapkan ke barang (badge "Dari foto (±)").
- Bug tambahan ditemukan & diperbaiki saat membuka ulang item produk baru: `initialForm` menganggap item dengan `productId` null sebagai produk terdaftar ketika master produk tersedia, sehingga mode "Produk baru" berubah menjadi "Pilih produk", validasi simpan gagal, dan penyimpanan otomatis menghapus `productRef`. Diperbaiki di `inertia/offline/item_editor.tsx` (mode awal memakai `productRef`) dan `inertia/offline/store.ts` (`emptyItem.productRef = null`); item Milky Candy sudah dipulihkan (mode "Produk baru" aktif dan `productRef` terisi kembali).
- Verifikasi setelah perbaikan: `npm run typecheck` lulus; eslint 0 error pada file yang diubah; `npm run build:native` lulus (aset `index-pguQOBWO.js`); APK debug dipasang ulang di Redmi; E2E `field_flow.cjs` **51/52** (hanya `404 /favicon.ico`). Item Milky Candy menampilkan `Diameter 3,19 cm` & `Tinggi 9,92 cm` (`Ukuran 2/2`).
- Validasi manual pengguna (penggaris): Tinggi **9,7 cm** → selisih aplikasi **+2,2 mm**; Lebar/Diameter **3,3 cm** → selisih aplikasi **−1,1 mm**. Kedua dimensi dalam toleransi 4 mm. Gabungan dua sampel tabung (botol FrezFlame & Milky Candy) menunjukkan galat tinggi +2,2 s.d. +3,2 mm dan lebar −0,5 s.d. −1,1 mm; perlu sampel lapangan tambahan dengan kartu benar-benar sebidang.

## Uji beban perangkat Redmi (19 Des 2026)

Uji pada Redmi `25062RN2DY` (Android 16) memakai item uji terpisah `lt-item-1` pada pembelian `lt-visit-1`; seluruh data uji dihapus setelah selesai. Foto sintetis JPEG 1080×1440 ukuran 247.427 byte per foto (+8 byte unik per record) disisipkan langsung ke store `photos` IndexedDB `purchase-field-v1`.

| Tahap | Total foto item | Insert                       | Storage IndexedDB                 | Render halaman item | Verifikasi salinan |
| ----- | --------------- | ---------------------------- | --------------------------------- | ------------------- | ------------------ |
| 10    | 10              | 37 ms (3,7 ms/foto)          | 3,36 → 5,74 MB                    | 82 ms               | 394 ms             |
| 100   | 100             | +90: 254 ms (2,8 ms/foto)    | 5,74 → 27,15 MB                   | 176 ms              | 3.836 ms           |
| 1000  | 1000            | +900: 2.467 ms (2,7 ms/foto) | 27,15 → 241,31 MB (kuota 10,2 GB) | 544 ms              | 44.109 ms          |

- Memori (TOTAL PSS): app 143,8 MB (baseline) → 175,2 MB (100 foto) → 209,2 MB (1000 foto); proses WebView renderer 104,1 MB → 188,6 MB. Tidak ada crash/ANR, overflow horizontal 0, error console hanya `404 /favicon.ico`.
- Temuan performa: `PhotoGrid` memverifikasi salinan semua foto item saat mount (`verifyPhotoCopies`, concurrency 4) secara O(N) ≈ 44 ms/foto; untuk 1000 foto dalam satu item status "Memeriksa salinan…" berlangsung ~44 detik meski UI sudah tampil dalam 544 ms. Untuk jumlah foto normal per item (≤10) biayanya <0,5 detik; perlu batas/optimasi bila satu item bisa memuat ratusan foto.
- Batch tulis MediaStore native (`PhotoBackup.savePhoto`, 10 file sintetis 247 KB): 10/10 berhasil (`sha256`, ukuran, `canDecode` cocok), 101–165 ms/panggilan (rata-rata 122 ms); panggilan ulang file yang sama idempoten (98 ms, URI sama). File uji dihapus lewat MediaStore setelah uji (koleksi kembali 16 file).
- Force-kill saat penulisan MediaStore: 20 panggilan `savePhoto` dijalankan beruntun lalu app di-`force-stop` ~450 ms kemudian. 3 file selesai (`is_pending=0`), tidak ada baris pending yatim yang terlihat; setelah app dibuka ulang DB utuh (1013 foto = 1000 uji + 13 nyata) dan pemulihan 20/20 berhasil (3 file lama dipakai ulang dengan URI sama, sisanya ditulis; total tetap 20 baris tanpa duplikat). File uji `ltk` dihapus, koleksi kembali 16 file.
- Pembersihan: 1000 record uji dihapus; setelah restart app estimasi storage kembali 3,79 MB dan jumlah data kembali (5 pembelian, 9 item, 13 foto, 23 pengukuran).
- Belum diuji: kondisi ruang penyimpanan benar-benar penuh/`QuotaExceededError` tidak dijalankan di HP fisik karena sisa ruang 77 GB; perlu emulator/partisi terbatas. Uji beban ini memakai injeksi IndexedDB (bukan 1000 kali ambil kamera fisik).

## Varian barang & duplikasi cepat (19 Des 2026)

- Varian memakai kolom capture yang sudah ada (`variant_group`, `variant_label`, `variant_code`) ditambah `variant_id` dan master `product_variants` (migrasi aditif `1796948600004_add_product_variants.ts`). Snapshot nama/kode tetap tersimpan di item agar histori tidak berubah saat master diedit.
- `LocalItem` mendapat field `variantId`, `variantName`, `variantCode`, `variantGroup`; IndexedDB naik ke versi 3 dengan migrasi item lama bernilai `null`.
- Item editor menampilkan pilihan varian per produk + opsi `Tanpa varian` dan `Tambah varian baru…`, serta aksi `Duplikat sebagai varian lain`. Duplikasi menyalin produk, kategori, tipe, satuan, deskripsi, catatan, qty, harga, tujuan, dan dimensi; tidak menyalin foto, ID, maupun metadata sinkronisasi. Item baru menjadi draft dirty/pending dengan foto kosong.
- Varian baru yang diketik saat pembelian otomatis dipelajari menjadi master varian saat sinkronisasi (untuk produk terdaftar maupun setelah produk baru disetujui). Ringkasan pembelian mengelompokkan item per produk induk tanpa menggabungkan data/foto item.
- Test: `tests/unit/item_variant.spec.ts` 3 lulus; functional capture 4 lulus, sync 7 lulus, finalize 3 lulus; typecheck & lint lulus; `build:native` lulus; E2E `field_flow.cjs` **58/59** lulus (satu-satunya kegagalan tetap `404 /favicon.ico`). Toleransi pengukuran 4 mm tetap lulus di E2E.

### Uji perangkat Redmi (19 Des 2026)

- APK debug terbaru di-install sebagai update (`adb install -r`, versionName 2.2/versionCode 13) tanpa menghapus data; data awal 5 pembelian, 9 item, 13 foto tetap utuh.
- Pengujian memakai pembelian/item uji terisolasi `mob-var-visit-1` / `mob-var-item-1` dengan produk master `CI Product` dan 1 foto sintetis; seluruh data uji dihapus setelah selesai.
- Lewat UI aplikasi di perangkat: item tanpa varian → pilih `+ Tambah varian baru…` → isi `Merah` / `TMB-M` → judul berubah `Tumbler Uji — Merah` dan tersimpan ke IndexedDB; tombol `Duplikat sebagai varian lain` membuka panel varian tanpa overflow horizontal (viewport 384 px).
- Duplikasi ke varian baru `Kuning` / `TMB-K` membuat item baru (ID berbeda) dengan qty 2, harga 12500, catatan, deskripsi, dan dimensi 190/70/180 mm tersalin; status draft `dirty`/`pending`; foto item asal tetap 1 dan foto item duplikat 0.
- Setelah `force-stop` dan buka ulang aplikasi: varian `Merah` tetap ada, dropdown menampilkan `Merah (TMB-M)` dan `Kuning (TMB-K)`; duplikasi memilih varian `Kuning` yang sudah ada berhasil membuat item baru tanpa foto; duplikasi ke varian yang sama ditolak dengan pesan `Nama varian baru harus berbeda dari varian barang ini.` tanpa menambah item.
- Pembersihan: 3 item uji + 1 foto uji + 1 pembelian uji dihapus; data kembali 5 pembelian, 9 item, 13 foto; 16 file galeri asli tetap utuh. Error console hanya `404 /favicon.ico` yang sudah diketahui.

### Perbaikan navigasi Back Android (19 Des 2026)

- Penyebab tombol/gestur Back keluar aplikasi: `MainActivity` belum menangani `OnBackPressedDispatcher`, sehingga Back sistem langsung menutup activity.
- Perbaikan: `MainActivity` memanggil handler JS `window.__purchaseHandleBack()`; handler menutup panduan ukur/kamera/layar ukur/panel duplikat lebih dulu, lalu kembali ke layar induk (item → detail pembelian → daftar; form → halaman sebelumnya). Back hanya keluar aplikasi saat sudah di halaman utama. Manifest mengaktifkan `enableOnBackInvokedCallback`.
- Tombol kembali di header layar kini menampilkan label `Kembali` (bukan hanya ikon), dan E2E menambah 5 pemeriksaan Back Android (**63/64 lulus**, satu-satunya kegagalan tetap `404 /favicon.ico`). Handler JS terverifikasi di Redmi; APK debug terbaru sudah di-install dengan data tetap utuh.

### Bottom nav & tombol kembali (19 Des 2026)

- Bottom nav tetap di tiga layar utama: **Beranda** (`#/`), **Sinkron** (`#/sync`, badge jumlah perubahan nyata), dan **Perangkat** (`#/device`). Layar detail/editor tetap hierarkis tanpa bottom nav agar tidak bentrok dengan tombol simpan sticky.
- Konten lama dipindahkan: tombol sinkronisasi dan ringkasan data lokal ke tab Sinkron; perbarui data master, kesiapan offline, penyimpanan, sesi, dan tautan pembelian online ke tab Perangkat.
- Tombol kembali header diubah dari kotak berbingkai menjadi aksi ikon+teks `Kembali` tanpa border yang menyatu dengan header, target sentuh 44 px. Back Android dari tab Sinkron/Perangkat kembali ke Beranda; dari detail/editor kembali ke layar induk.
- Verifikasi: typecheck & lint lulus; E2E `field_flow.cjs` **68/69 lulus** (satu-satunya kegagalan tetap `404 /favicon.ico`). Di Redmi: bottom nav fixed bawah setinggi 69 px dengan padding aman untuk gesture bar, 3 tab masing-masing 50 px, badge `Sinkron` menampilkan jumlah nyata, overflow horizontal 0; tombol kembali di item berada di `left=6px`, tinggi 44 px, dan judul tidak bertabrakan.
- Header diringkas menjadi satu baris brand `DSI Purchase` tanpa eyebrow ganda; nama yang sama diterapkan ke judul halaman/webview, manifest PWA, dan label launcher Android. E2E naik menjadi **69/70 lulus** (hanya `404 /favicon.ico`); di Redmi header terverifikasi `DSI Purchase`, document title sama, overflow 0, data tetap utuh.
- Eyebrow `PEMBELIAN OFFLINE` di `ScreenHeader` juga dihapus agar tidak ganda dengan judul layar. E2E **70/71 lulus** (hanya `404 /favicon.ico`); di Redmi detail pembelian terverifikasi `eyebrowCount=0`, tombol `Kembali` di `left=6..78px` dan judul mulai `left=88px` tanpa tumpang tindih.

## Purchasing praktis & handal (19 Des 2026)

Implementasi enam tahap tanpa approval workflow pembelian. Alur `pending_review` produk baru milik server tetap dipertahankan apa adanya.

### Perubahan

- **Skema Dexie versi 4 (aditif):** tabel baru `formDrafts`, `syncJobs`, `auditLog`; field opsional `createdAt`, `createdBy`, `updatedBy` pada visit. Tabel/field lama tidak dihapus atau diubah. `VisitDraftSummary` mendapat `itemSearch` untuk pencarian item.
- **Autosave & draft:** `VisitForm` menyimpan draft ke `formDrafts` (debounce 500 ms + flush `pagehide`/`visibilitychange`), status `Tersimpan lokal`, pemulihan draft saat reload/force-close, aksi lanjutkan/hapus di beranda, `Buang draft` di form, draft rusak dibersihkan otomatis, error kuota ditangani tanpa crash. Draft baru memakai tabel terpisah dan ID visit stabil; tidak muncul sebagai pembelian setengah jadi sebelum disimpan.
- **Validasi & duplikat:** aturan validasi dipindah ke `shared/purchase_validation.ts` dan dipakai form pembelian + editor item (pesan per field, qty bulat >= 1, harga >= 0, dimensi > 0, kurs > 0, tanggal valid, varian). Penyimpanan draft parsial tetap diizinkan; kelengkapan final tetap digerbang `completeness.ts`. `shared/purchase_duplicate.ts` mendeteksi pembelian mirip (supplier + invoice, supplier + tanggal invoice, supplier + batch, supplier + item mirip) dan menampilkan peringatan non-blocking `Tetap simpan`/`Batal` di form serta `Tetap selesaikan`/`Batal` di detail.
- **Sinkronisasi tahan gangguan:** antrean per transaksi memakai `syncJobs` per visit; status pengguna `Belum dikirim`, `Mengirim`, `Terkirim`, `Gagal` tampil di kartu beranda, tab Sinkron, dan detail. Retry otomatis hanya untuk kegagalan transient (backoff 15 dtk, 30 dtk, 1, 2, 5 menit dengan jitter ±10%); error auth/konflik/permanen tidak di-retry otomatis. Tombol `Coba lagi` per transaksi. Record `syncing` yang tertinggal dipulihkan saat aplikasi dibuka. Single-flight sync mencegah dua proses bersamaan; data lokal tidak dihapus setelah sukses. Retry memakai ID entity, versi, dan payload yang sama; intent submit (`submitMutationId`, `fieldFinalizedAt`) disimpan sebelum request. Integritas pekerjaan lama (foto, pengukuran, varian) tidak diubah.
- **Riwayat & audit:** `auditLog` best-effort mencatat pembelian dibuat/diubah/dihapus, barang dibuat/diubah/dihapus, persetujuan tidak ada; event sinkronisasi gagal/sukses, submit gagal/sukses, draft dibuang, backup diekspor/dipulihkan. Ringkasan disanitasi (Bearer/token/password disembunyikan, kontrol karakter dibersihkan, dipotong 180 karakter). Timeline `Jejak perubahan` tampil di detail pembelian.
- **Pencarian & filter:** beranda punya input pencarian (supplier, item, nomor invoice, batch, catatan) dan filter `Belum terkirim` (utama), `Semua`, `Gagal`, `Terkirim`, serta rentang tanggal (tanggal invoice, fallback tanggal lokal). Semua berjalan offline; empty state dengan `Hapus filter`; overflow 0 pada 360 px.
- **Backup & pemulihan:** format JSON berversi `dsi-purchase-backup` v1 (`shared/backup_format.ts`) berisi kunjungan, barang, pengukuran, data master, meta ukur aman, dan foto base64 dengan verifikasi checksum SHA-256 saat impor. Token/password/deviceId/sesi tidak diekspor. Ekspor via unduhan web atau plugin Android baru `BackupFilePlugin` (`Download/DSI Purchase`); impor via file picker dengan pratinjau ringkasan, konfirmasi eksplisit sebelum mengganti data lokal dalam satu transaksi Dexie, serta validasi format/versi/baris/foto rusak sebelum menyentuh data aktif. File rusak/versi asing ditolak.
- **Plugin Android baru:** `android/app/src/main/java/id/dsi/purchaseoffline/BackupFilePlugin.java` (MediaStore Downloads API 29+, fallback file lama dengan izin yang sama seperti backup foto), didaftarkan di `MainActivity`.

### Verifikasi otomatis

- `npm run typecheck`: lulus.
- `npm run lint`: 0 error (4 warning lama: 2 unused eslint-disable di native-bridge hasil build, 1 deps useMemo dan 1 unused eslint-disable di `item_editor.tsx`).
- Unit `tests/unit/purchasing_reliability.spec.ts`: **14/14 lulus** (validasi, duplikat, backoff/klasifikasi error, pencarian/filter, format backup + base64).
- `npm run build:native`: lulus.
- E2E `tests/e2e/field_flow.cjs`: **102/103 lulus**; satu-satunya kegagalan tetap `404 /favicon.ico` yang sudah diketahui. Cakupan baru: autosave + reload/force-close + kembali cepat sebelum debounce + lanjutkan draft + draft korup + kuota penuh, validasi per field, peringatan duplikat batal/lanjut, pencarian/filter offline + overflow 360px, ekspor/impor backup (tolak rusak, pratinjau, batal, konfirmasi, checksum/foto utuh, tanpa token/password), antrean status Belum dikirim/Mengirim/Gagal/Terkirim, retry idempoten payload sama, auto-retry terjadwal, timeline audit tanpa token.

### Verifikasi perangkat Redmi (19 Des 2026)

- APK debug terbaru (`assembleDebug`) di-install dengan `adb install -r` tanpa menghapus data. Setelah upgrade skema ke versi Dexie 4 (dilaporkan IndexedDB version 40), store baru `formDrafts`, `syncJobs`, `auditLog` tersedia dan data lama utuh: **5 pembelian, 10 item, 13 foto, 23 pengukuran, 13 master** sebelum dan sesudah verifikasi.
- Draft: isi form `#/new` → status `Tersimpan lokal · 19.09` → baris `formDrafts` tersimpan → `Buang draft` → `formDrafts` kembali 0. Tidak ada draft tersisa.
- Pencarian: query nama pembelian `lkmmbb` menampilkan 1 kartu yang cocok; overflow horizontal 0.
- Backup native: tombol `Ekspor backup` memanggil `BackupFilePlugin` dan menulis `dsi-purchase-backup-20261219-1904.json` ukuran 3.807.195 byte (notifikasi 3,6 MB) di `Download/DSI Purchase`; file uji dihapus dan audit uji dibersihkan setelah verifikasi. File picker native memakai `BridgeWebChromeClient.onShowFileChooser` milik Capacitor (ada di dependency).
- Tab Sinkron menampilkan antrean 3 transaksi nyata berstatus `Belum dikirim` dari data lama; sinkronisasi nyata tidak dijalankan di perangkat agar tidak mengirim data pengguna saat verifikasi.
- Error console perangkat hanya `404 /favicon.ico` yang sudah diketahui; judul `DSI Purchase`, bottom nav tampil, hash kembali ke beranda.

## Verifikasi mobile setelah pull terbaru (20 Des 2026)

- `git pull --ff-only origin main` majukan `main` dari `4877fe2` ke `6009224` (14 commit: varian & duplikasi, bottom nav, Back Android, draft autosave, retry sinkronisasi, audit, pencarian/filter, backup, versi Android 2.3 / versionCode 14).
- Build APK debug dari kode terbaru memakai JDK 21 (`bash android/gradlew assembleDebug`, `npm run cap:sync`), lalu `adb install -r` pada Redmi `25062RN2DY` (Android 16, portrait 384×832) tanpa menghapus data. Versi terpasang `2.3 / 14`; data pengguna tetap **5 pembelian, 10 item, 13 foto, 23 pengukuran, 13 master**, IndexedDB v40 dengan store `formDrafts`, `syncJobs`, `auditLog`.
- Verifikasi perangkat **56/56 check lulus** via WebView DevTools: judul/brand `DSI Purchase`, bottom nav 3 tab + badge `30`, pencarian offline (`lkmmbb` → 1 hasil), filter `Belum terkirim (3)` / `Semua (5)` / `Gagal` / `Terkirim (2)` + `Hapus filter`, tab Sinkron (ringkasan `30 perubahan belum dikirim`, 3 transaksi antrean, tombol `Kirim sekarang` tanpa diklik), tab Perangkat (backup/pemulihan, kesiapan offline, ringkasan data), detail `hjb` (header `Kembali`, timeline `Jejak perubahan` menampilkan audit), editor barang (varian/dropdown + aksi `Duplikat sebagai varian lain`), draft autosave `Tersimpan lokal` + simpan cepat lewat tombol Kembali/handler Back + pemulihan `Lanjutkan draft` + `Hapus draft`, ekspor backup native `dsi-purchase-backup-*.json` (3.807.195 byte) di `Download/DSI Purchase` lalu file/audit uji dibersihkan, tanpa overflow horizontal di semua layar, tanpa error console/runtime dan tanpa request mutasi API.
- Handler Back Android (`window.__purchaseHandleBack`) diverifikasi untuk tab Perangkat → Beranda, editor barang → detail, detail → Beranda, draft form cepat, dan `false` di Beranda. Injeksi tombol fisik via `adb shell input keyevent` ditolak kebijakan keamanan perangkat (perlu izin `INJECT_EVENTS`), sehingga dispatch native `MainActivity` tidak diulang; kode native tidak berubah dari build sebelumnya.
- Temuan & perbaikan: posisi scroll halaman sebelumnya terbawa saat berpindah tab bottom nav (judul tab Sinkron/Perangkat tertutup di atas). Ditambahkan reset `window.scrollTo({ top: 0, left: 0 })` saat `route` berubah di `inertia/offline/app.tsx`; asersi `scrollY === 0` ditambahkan pada pemeriksaan tab di `tests/e2e/field_flow.cjs`. APK dibangun ulang, dipasang ulang, dan 56/56 check perangkat diulang lulus.
- Verifikasi akhir: `npm run typecheck` lulus; `npm run lint` 0 error (4 warning lama); `npm test` **261 test lulus**; `npm run build:native` lulus; E2E `field_flow.cjs` **103/103 check lulus**. Data pengguna dikembalikan ke baseline (tanpa draft/audit/backup uji), rotasi layar perangkat dipulihkan ke setelan awal.

## Optimasi APK (20 Des 2026)

### Perubahan

- **Beranda lebih ringkas:** panduan `3 langkah mudah` menjadi `<details>` yang otomatis terbuka hanya saat belum ada pembelian dan terlipat saat daftar pembelian sudah ada. Tinggi dokumen beranda di 384×832 turun dari 1383 px menjadi 1179 px; kartu pembelian pertama mulai di 651 px (terlihat dalam viewport 832 px).
- **Badge Sinkron konsisten:** badge bottom nav kini memakai jumlah transaksi belum dikirim (sama dengan filter `Belum terkirim (3)`), bukan jumlah baris perubahan (30). Tab Sinkron tetap menampilkan `30 perubahan belum dikirim`; aria-label menjadi `Sinkron, 3 transaksi belum dikirim`.
- **Query IndexedDB lebih hemat:** `localDraftSummaries()` tidak lagi memanggil `photos.toArray()` (yang membaca seluruh record/Blob foto); jumlah foto dihitung lewat indeks `itemId` per pembelian. `pendingSyncCount()` memakai indeks `syncState` + filter dirty alih-alih `toArray()` seluruh tabel. `recordAudit()` membatasi 500 entri per pemilik (menghapus yang tertua).
- **Verifikasi salinan foto lebih cepat:** `PhotoBackupPlugin.verifyPhoto` dan `findPhoto` memakai pemeriksaan header gambar (`inJustDecodeBounds`) setelah SHA-256 + ukuran cocok; `savePhoto` tetap melakukan decode penuh saat menulis/memverifikasi file baru. Verifikasi 9 foto pada detail `hjb` selesai ±306 ms termasuk navigasi.
- **Editor barang tidak menyimpan ulang tanpa perubahan:** `flushAndBack` dan cleanup unmount membandingkan form dengan snapshot terakhir yang tersimpan; membuka barang lalu kembali (atau setelah autosave) tidak menaikkan versi/menandai dirty ulang. Dicek di E2E dan perangkat (`items` sebelum/sesudah identik).
- **Keamanan/backup:** `AndroidManifest.xml` memakai `android:allowBackup="false"` agar data offline/token tidak ikut backup cloud OS (backup aplikasi tetap tersedia lewat menu Perangkat).
- Pemisahan chunk dinamis (lazy load layar ukur/kamera/backup) sempat dicoba dan dibatalkan karena E2E offline memuat ulang aplikasi tanpa service worker sehingga chunk dinamis gagal dimuat; aset APK tetap satu bundle agar tahan offline.

### Verifikasi

- `npm run typecheck` lulus; `npm run lint` 0 error (4 warning lama); `npm test` **261 test lulus**; `npm run build:native` lulus; E2E `field_flow.cjs` **104/104 check lulus** (termasuk panduan terlipat, aria-label transaksi, reset scroll, dan kembali tanpa menyimpan ulang).
- APK debug **2.3 / versionCode 14** (`sha256 f854d0be…1ac27b1`) dibangun ulang, dipasang `adb install -r` di Redmi `25062RN2DY` tanpa menghapus data; `allowBackup=false` terverifikasi di manifest APK.
- Verifikasi perangkat **59/59 check lulus**: data tetap 5 pembelian/10 item/13 foto/23 pengukuran/13 master, panduan terlipat (`open=false`), badge `3` konsisten dengan filter `Belum terkirim (3)`, ekspor backup native tetap berjalan (3,6 MB, file/audit uji dibersihkan), buka–kembali barang tanpa menyimpan ulang, semua layar tanpa overflow/error console, tanpa mutasi API.
- Pengukuran ulang perangkat: cold start **±1,3–1,6 dtk** (sebelumnya ±1,9 dtk), memori PSS **±159 MB** (sebelumnya ±168 MB); verifikasi 9 foto detail **±306 ms**. Data pengguna kembali ke baseline dan rotasi layar dipulihkan.

## Perbaikan tiga temuan lapangan (20 Des 2026)

### 1. Negara pada pembelian baru

- Penyebab: form pembelian baru masih meminta ketikan kode ISO 3 huruf manual, padahal `shared/countries.ts` sudah menyediakan daftar negara.
- Perbaikan: field **Negara asal** kini memakai dropdown nama negara (urut abjad, bisa lebih dari satu) dan menampilkan negara terpilih sebagai chip yang bisa dihapus. Kode ISO tetap disimpan otomatis di `countries` dan draft. Pesan validasi diubah menjadi “Batch impor membutuhkan minimal satu negara asal.”
- Verifikasi perangkat: pilihan menampilkan `China`, `Indonesia`, dll.; memilih China menampilkan chip `China ×` dan menyimpan `CHN`; hapus chip mengosongkan pilihan. E2E menambah 4 check negara (108/108 lulus).

### 2. Pengambilan foto lama

- Investigasi perangkat dengan item uji terisolasi: kamera terbuka ±464 ms, ambil foto → layar review ±649 ms, setelah konfirmasi foto tampil tersimpan ±12 ms, verifikasi salinan Galeri selesai ±120 ms. Jalur simpan tidak lagi menunggu penyalinan Galeri.
- Perbaikan: loop cek kartu live dihentikan selama proses ambil foto (`captureBusyRef`), foto disimpan lokal lebih dulu dan langsung ditampilkan/diumumkan, lalu penyalinan + verifikasi Galeri (`ensurePhotoCopy fresh`) berjalan di latar belakang dengan status `Menyalin ke Galeri…` dan pembaruan `salinan Galeri terverifikasi`/error saat selesai. Tile menampilkan `Memeriksa salinan…` sampai hasil latar belakang masuk; jika aplikasi ditutup, verifikasi saat buka berikutnya tetap merekonsiliasi.
- Verifikasi perangkat: foto uji 48 KB tampil segera (`12 ms`), salinan Galeri terverifikasi `120 ms`, file ada di `Pictures/Pembelian Lapangan`; data/file uji dibersihkan.

### 3. Hasil ukur meleset (diameter 3,44 vs 3 cm; tinggi 7,76 vs 12 cm)

- Bukti diambil dari foto dan record pengukuran pengguna di IndexedDB:
  - **Tinggi:** kartu pada foto sebenarnya terdeteksi potret (sisi atas = sisi pendek 53,98 mm), tetapi record menyimpan `referenceSide: "long"` karena pilihan manual sisi kartu yang salah. Dengan pemetaan otomatis yang benar, garis tinggi botol yang sama menghasilkan **122,9 mm** (vs 120 mm, galat 2,9 mm ≤ 4 mm), bukan 77,6 mm.
  - **Diameter:** sisi acuan otomatis sudah benar, tetapi kartu dipegang di bidang/jarak yang berbeda dari permukaan tutup botol (kartu lebih jauh dari kamera), sehingga homografi ekstrapolasi membesar **34,4 mm** vs 30 mm. Indikator hijau kamera hanya memvalidasi bentuk kartu, bukan kesamaan bidang/jarak dengan barang.
- Perbaikan:
  - `shared/measure/geometry.ts`: helper `referenceSideForQuad` dipakai bersama oleh `referenceCornersForQuad` dan layar ukur; untuk kartu terdeteksi, sisi acuan **selalu dihitung otomatis** dari geometri quad. Tombol pilih sisi manual dihapus untuk kartu terdeteksi dan diganti info read-only “Sisi atas kartu = sisi pendek/panjang”. Pilihan manual tetap ada hanya untuk garis kartu manual.
  - Panduan kamera, layar ukur, panduan 4 layar, dan konfirmasi diubah dari “datar sebidang / jangan berdiri” menjadi **“sejajar & sama jauh dari kamera”**: kartu boleh mendatar atau tegak selama sejajar dengan sisi yang diukur, tetapi tidak boleh di depan/belakang barang. Label konfirmasi menjadi “Kartu sejajar dengan sisi barang & sama jauh dari kamera.”
  - Unit test regresi memakai sudut kartu dan garis tinggi dari foto pengguna: `referenceSideForQuad` = `short`, hasil 122,9 mm (galat ≤ 4 mm). Pengukuran lama pengguna tidak diubah otomatis; perlu diukur ulang setelah perbaikan.
- Verifikasi perangkat memakai salinan item + foto asli pengguna: layar ukur menampilkan acuan otomatis “sisi pendek (5,4 cm)” tanpa tombol manual, tinggi terukur **12,29 cm** (galat 2,9 mm), tersimpan `referenceSide: "short"`.

### Verifikasi akhir

- `npm run typecheck` lulus; `npm run lint` 0 error (4 warning lama); `npm test` **262 test lulus**; `npm run build:native` lulus; E2E `field_flow.cjs` **108/108 check lulus**.
- APK debug **2.4 / versionCode 15** (`sha256 0e782e5c…3b0887e7d`) dibangun ulang, dipasang `adb install -r` pada Redmi `25062RN2DY` tanpa menghapus data; baseline data pengguna (6 pembelian, 12 barang, 15 foto, 25 pengukuran, 13 master) tetap utuh dan seluruh data/berkas uji dibersihkan. Manual book `.md`, `.html`, dan `.pdf` diperbarui mengikuti panduan sejajar/sama jauh dan pemilih negara.

## Alur ukur garis lebih cepat & aman digulir (20 Des 2026)

- **Auto lanjut garis:** di mode **Garis kartu manual**, setelah garis kartu selesai (panjang valid ≥8% lebar foto) `onPointerUp` langsung memindahkan `step` dari `card` ke `object`; tombol **Lanjut ke barang** tidak perlu diklik (tombol berubah menjadi **Lihat hasil**). Garis kartu tetap bisa diubah ujungnya di langkah barang karena handle-nya tetap tampil dan bisa diseret.
- **Mode gulir anti garis tak sengaja:** ditambahkan tombol toggle **Gulir/Gambar** (target sentuh 44 px) di pojok kanan atas foto. Saat mode gulir aktif, `.measure-viewport.is-scroll` memakai `pointer-events:none` + `touch-action:pan-y` sehingga geser layar tidak menciptakan/menggeser garis; tombol berubah menjadi **Gambar** untuk kembali ke mode tarik garis. Mode gulir otomatis aktif setelah garis barang selesai, dan otomatis tidak dapat menggambar saat step hasil (`result`). Pinch/geser foto tetap lewat mode gambar + tombol **Geser foto**. Hint baris status menjelaskan mode gulir.
- **Verifikasi otomatis:** `npm run typecheck` lulus; `npm run lint` 0 error (4 warning lama); `npm test` **262 test lulus**; `npm run build:native` lulus; E2E `field_flow.cjs` **110/110 check lulus** (termasuk check mode gulir otomatis, computed `pointer-events:none`, toggle kembali ke mode gambar).
- **Perangkat Redmi `25062RN2DY`:** APK debug **2.5 / versionCode 16** (`sha256 37854382…c02874a1`) dipasang `adb install -r` tanpa menghapus data; baseline pengguna utuh (**6 pembelian, 13 barang, 17 foto, 27 pengukuran, 13 master**). Verifikasi 8/8 check: tombol **Gulir** tersedia, selesai garis kartu manual otomatis lanjut ke garis barang (`Lihat hasil` muncul, `Lanjut ke barang` hilang), selesai garis barang otomatis mode gulir (`pointer-events:none`, `touch-action:pan-y`, tombol `Gambar`, hint mode gulir), tombol **Gambar** mengembalikan mode tarik garis, target sentuh 44 px, data tidak berubah, tanpa error console. Manual book `.md`, `.html`, `.pdf` diperbarui.

## Penerapan ke perangkat Infinix X6532 (20 Des 2026)

- Pengguna berpindah perangkat ke **Infinix X6532 (Infinix SMART 9, Android 14, 720×1600, CSS 360×800)**; perangkat terdeteksi via adb dan sebelumnya masih memakai APK **2.2/13** dengan IndexedDB v20 (1 pembelian `Cbcbcb`, 1 barang, 2 foto, 13 master, 0 pengukuran).
- APK debug **2.5 / versionCode 16** (`sha256 37854382…c02874a1`) dipasang `adb install -r` tanpa menghapus data. Migrasi Dexie v20 → v40 berhasil (store `formDrafts`, `syncJobs`, `auditLog` ditambahkan); data lama tetap utuh: **1 pembelian, 1 barang, 2 foto, 13 master**, `syncJobs` 1 transaksi belum dikirim, `auditLog`/`formDrafts` 0.
- Verifikasi perangkat **22/22 check lulus** via WebView DevTools:
  - Viewport 360×800, judul & brand `DSI Purchase`, bottom nav 3 tab + badge `1` konsisten dengan filter, panduan 3 langkah terlipat, pencarian `Cbcbcb` menemukan 1 hasil, tab Sinkron & Perangkat tanpa overflow horizontal.
  - Ekspor backup native Infinix berhasil (`dsi-purchase-backup-20261220-2051.json`, 512.608 byte) di `Download/DSI Purchase`; file uji dihapus.
  - Form pembelian baru: pemilih negara berbasis nama (`China`, `Indonesia`, …), chip `China`, draft menyimpan kode ISO `CHN`; draft uji dibuang.
  - Detail pembelian lama & editor barang tampil tanpa overflow; buka-tutup layar ukur memakai salinan item+foto: tombol **Gulir** 44 px, garis kartu manual otomatis lanjut ke garis barang (`Lihat hasil` muncul, `Lanjut ke barang` hilang), selesai garis barang otomatis mode gulir (`pointer-events:none`, `touch-action:pan-y`), toggle **Gambar** mengembalikan mode tarik garis.
  - Kamera dalam aplikasi terbuka **369 ms**, stream **1200×1600** (`readyState=4`), stage **360×480** di tengah pratinjau penuh 360×800, tombol ambil 70 px dari bawah, tanpa overflow. Ambil foto uji (84 KB) → review 1.914 ms; setelah konfirmasi foto tampil tersimpan **72 ms** dan salinan Galeri terverifikasi di latar belakang **276 ms**; file `pembelian-*.jpg` ada di `Pictures/Pembelian Lapangan` lalu dihapus.
  - Back fisik via `adb shell input keyevent 4` dari tab Sinkron kembali ke Beranda dan aplikasi tetap foreground (Infinix mengizinkan injeksi input, berbeda dari MIUI Redmi).
  - Data pengguna dan artefak uji kembali ke baseline (**1 pembelian, 1 barang, 2 foto, 13 master**), tanpa error console. Forward adb dibersihkan; rotasi tetap portrait 0/0.

## Perbaikan UI/UX bertahap (20 Des 2026)

- **Fondasi token & tema:** `inertia/css/app.css` menjadi sumber token global (warna light/dark, `--on-accent`, `--on-danger`, spacing 4px, skala teks 12–30, durasi/easing, focus, reduced-motion); `inertia/lib/design_tokens.ts` disinkronkan dengan `inertia/lib/theme.ts` dan `inertia/app.tsx`; dokumentasi token ditulis di `DESIGN.md`.
- **Mode gelap aplikasi offline/APK:** `inertia/offline/theme.ts` + `main.tsx` menerapkan tema tersimpan (`localStorage: dsi-purchase-theme`) atau `prefers-color-scheme`; toggle 44px di header offline, meta `theme-color` mengikuti tema, preferensi sistem diikuti saat belum ada pilihan manual.
- **Aksesibilitas & interaksi:** menghapus `autoFocus` di form pembelian mobile dan login web; mengganti `<Link><Button>` bersarang di Dashboard, detail Purchase Batch, dan halaman error; memperbaiki label/id ganda `FilterBar` mobile; menambah `role="img"` pada placeholder produk Master Data.
- **Dialog & konfirmasi offline:** `inertia/offline/confirm_dialog.tsx` (alertdialog dengan focus trap, Escape, pengembalian fokus, status sibuk, aman untuk error sinkron) menggantikan `window.confirm` pada hapus pembelian, hapus barang, hapus foto, dan lanjut tanpa foto; `inertia/offline/dialog_focus.ts` menambah focus trap/Escape untuk kamera dan panduan ukur.
- **Kepadatan & keterbacaan mobile:** skala font offline minimum 11px untuk label/badge (bacaan ≥12px); banner notice sukses auto-dismiss 4,5 detik; hero Beranda dipadatkan saat sudah ada draft; rentang tanggal filter dilipat ke `<details>`; panduan kamera compact menyesuaikan layar 320×568 tanpa memotong area barang.
- **Verifikasi:** `npm run typecheck` lulus; `npm run lint` 0 error (4 warning lama); `npm test` **262 test lulus**; `npm run build` & `npm run build:native` lulus; E2E `field_flow.cjs` **110/110 check lulus**; verifikasi Playwright tema offline light/dark 360×800 & 320×568 (toggle 44×44, persistensi reload, `meta theme-color`, tanpa overflow, kontras tombol primary dark 8,45:1).
- **APK & perangkat Infinix X6532:** JDK 21 Temurin `21.0.13.1` diunduh ke `~/.gradle/jdks/temurin-21`; APK debug **2.5 / versionCode 16** (`sha256 d9b3c68b…1320`) dibangun ulang dan dipasang `adb install -r` tanpa menghapus data. Verifikasi WebView: toggle tema 44×44 → dark (`#0e1412`, teks `#e8ede8`, tombol primary `#0b1512` di `#5bc0a8`, `meta theme-color #0e1412`, tanpa overflow), preferensi kembali ke awal (`localStorage` kosong), detail `Cbcbcb` tanpa overflow, dialog **Hapus pembelian** `role=alertdialog` fokus di dalam dialog dan tertutup dengan Escape; data baseline tetap **1 pembelian, 1 barang, 2 foto, 13 master, 1 syncJob**.

## Perbaikan gap teknis — resume status produk baru (20 Des 2026)

- **Konteks:** audit business logic menemukan tombol `Periksa status` pada pembelian berstatus `pending_review` tidak mengirim flag `resume`, sehingga bila auto-resume server gagal, submit berikutnya hanya mengembalikan respons tersimpan.
- **Perubahan:** `inertia/offline/api.ts` menerima `resume?: boolean`; `inertia/offline/app.tsx` mengirim `resume: true` saat `submitStatus` lokal `pending_review`; `app/controllers/purchasing_capture_controller.ts` meneruskan `resume` (boolean atau string `'true'`) ke `PurchasingCaptureSubmitService.submitVisit`. Submit biasa tetap mengembalikan respons tersimpan untuk link `pending_review`; resume mengevaluasi ulang request produk (finalized bila `fulfilled`, conflict bila ditolak) sehingga pembelian bisa diperbaiki.
- **Test regresi:** `tests/functional/purchasing_capture_finalize.spec.ts` menambah skenario request dipenuhi tanpa auto-resume: submit tanpa `resume` tetap `pending_review`, submit dengan `resume: true` menjadi `finalized` dan menautkan capture item ke purchase detail.
- **Dokumentasi:** `docs/business-logic.md` diperbarui (alur submit, evolusi aturan, daftar batasan).
- **Verifikasi:** `npm run typecheck` lulus; `npm run lint` 0 error (4 warning lama); `npm test` **263 test lulus**; `npm run build` lulus; `npm run build:native` lulus; E2E `field_flow.cjs` **110/110 check lulus**. APK debug **2.5 / versionCode 16** (`sha256 d391ee76…31078f`) dibangun ulang dengan `cap:sync` + `assembleDebug`; belum dipasang ulang ke perangkat.

## Perbaikan cek tepi kartu nyata (21 Des 2026)

- **Konteks uji langsung Infinix X6532:** kamera dalam aplikasi stream `1200×1600` 30 fps; kartu terdeteksi otomatis ~81% yakin, cek ukuran dan bentuk lolos, tetapi status live tetap kuning “Kartu terdeteksi — periksa posisi”. Analisis frame nyata menunjukkan `maxResidual` tepi 1,677 (sisi atas/bawah kontras belang di depan monitor/box); ambang pass lama `1,2` membuat kartu nyata yang jelas selalu berstatus _warn_ padsahal `maxResidual` masih di bawah ambang fail `2,2`.
- **Perubahan:** `shared/measure/placement.ts` melonggarkan ambang pass `maxResidual` dari `1,2` menjadi `1,8`; ambang gagal tetap `2,2`, dan ambang coverage/polarity tidak diubah. Kartu dengan tepi sedikit bergelombang/lembut kini dapat berstatus hijau; kuad yang tidak sejajar tetap diblokir.
- **Test regresi:** `tests/unit/measure_placement.spec.ts` menambah kasus kartu dengan tepi sedikit bergelombang namun jelas; ketiga cek harus `pass`.
- **Verifikasi:** `npm run typecheck` lulus; `npm run lint` 0 error (4 warning lama); `npm test` **264 test lulus**; `npm run build:native` lulus; E2E `field_flow.cjs` **110/110 check lulus**. Frame nyata kartu yang sebelumnya _warn_ kini `complete:pass shape:pass edges:pass`. APK debug **2.5 / versionCode 16** (`sha256 720010934…724a81`) dibangun ulang dan dipasang `adb install -r` di Infinix X6532 tanpa menghapus data.

## Perbaikan “Perlu dilengkapi” tersangkut karena pengukuran stale lama (21 Des 2026)

- **Laporan lapangan:** pembelian `Cbcbcb` tetap berstatus **Perlu dilengkapi** meski foto diambil ulang dan dimensi sudah diukur ulang; antrean menampilkan `CI Product: 4 pengukuran perlu diulang karena foto berubah`.
- **Akar masalah:** `assessVisitCompleteness` dan `ItemEditor` menghitung **semua** baris measurement ber-flag `stale` untuk target aktif. Baris stale lama dari foto yang sudah dihapus/diganti tetap tersimpan di IndexedDB; setelah pengguna mengukur ulang dan menghasilkan measurement non-stale baru, baris lama tetap dihitung sehingga item tidak pernah dianggap siap. Baris `length` sisa bentuk lama juga ikut terhitung pada item berbentuk tabung.
- **Perbaikan:** `shared/measure/workflow.ts` menambah `staleMeasurementKindCount` yang hanya menghitung stale yang (a) relevan dengan bentuk saat ini, (b) sesuai target aktif, dan (c) masih menjadi measurement terbaru untuk kind tersebut; measurement non-stale yang lebih baru mengabaikan stale lama. `inertia/offline/completeness.ts` dan `inertia/offline/item_editor.tsx` memakai fungsi tersebut (editor juga memakai bentuk tersimpan saat menghitung notifikasi stale).
- **Test regresi:** `tests/unit/measure_workflow.spec.ts` menambah kasus stale yang sudah digantikan measurement baru, kind tidak relevan (length pada tabung), target lain, dan stale yang masih terbaru.
- **Verifikasi perangkat Infinix X6532:** APK debug **2.5 / versionCode 16** (`sha256 155b51f6…c8c095`) dipasang `adb install -r` tanpa menghapus data. Pembelian `Cbcbcb` kini **Siap dikirim**, tanpa issue, kedua item berstatus **Siap**, checklist semua siap, tombol **Selesaikan Pembelian** aktif; editor barang tabung menampilkan `Ukuran 2/2` (4,5 × 25,5 cm) tanpa peringatan “Foto diambil ulang…”. Data pengguna tidak diubah.
- **Verifikasi otomatis:** `npm run typecheck` lulus; `npm run lint` 0 error (4 warning lama); `npm test` **265 test lulus**; `npm run build` lulus; `npm run build:native` lulus; E2E `field_flow.cjs` **110/110 check lulus**.

## Perbaikan gagal sinkron — migrasi varian belum ada di DB debug (21 Des 2026)

- **Laporan lapangan:** sinkronisasi pembelian `Cbcbcb` gagal dengan pesan **“Internal server error”**; job sinkron berstatus `failed` (`attempts: 3`, `lastFailureKind: transient`).
- **Investigasi:** log `purchase-only.service` di server debug menunjukkan `DatabaseError 42703: column "variant_id" of relation "purchasing_capture_items" does not exist` pada `PUT /api/mobile/capture/items/:id`. Pengecekan schema `purchase_only` menunjukkan tabel `product_variants` juga belum ada. Kode server sudah versi varian, tetapi migrasi `1796948600004_add_product_variants.ts` belum diterapkan ke database debug (karena migration debug dijalankan manual dan `adonis_schema` kosong).
- **Perbaikan server:** menerapkan migrasi varian secara idempoten ke database debug `purchase_only` dalam satu transaksi: membuat tabel `product_variants` + unique `(product_id, name)` + index `product_id`; menambah kolom `purchasing_capture_items.variant_id`; menambah FK `ON DELETE SET NULL` dan index `variant_id`.
- **Perbaikan klien terkait:** `pendingSyncCount` di `inertia/offline/sync.ts` tidak lagi menghitung measurement `stale` (yang memang dilewati `sync_queue`), sehingga setelah sinkron berhasil tab Sinkron tidak menampilkan sisa “perubahan belum dikirim” palsu.
- **Verifikasi perangkat Infinix X6532:** setelah migrasi DB diterapkan, tombol **Coba lagi** mengirim 2 item, 4 foto, dan 8 ukuran dengan seluruh respons **200**; job menjadi `sent` (`attempts: 0`, `lastError: null`), tab Sinkron menampilkan **“Semua perubahan sudah terkirim”**, dan detail `Cbcbcb` menampilkan status **Siap dikirim** dengan badge **Terkirim** tanpa notice error serta tombol **Selesaikan Pembelian** aktif. Data lokal tetap 1 pembelian, 2 barang, 4 foto; pengguna belum menekan finalisasi.
- **APK:** debug 2.5 / versionCode 16 (`sha256 4a5ce0fd…729f05ce`) dibangun ulang dan dipasang `adb install -r`; data tidak dihapus.
- **Verifikasi otomatis:** `npm run typecheck` lulus; `npm run lint` 0 error (4 warning lama); `npm test` **265 test lulus**; `npm run build` lulus; `npm run build:native` lulus; E2E `field_flow.cjs` **110/110 check lulus**.

## Uji semua fitur sebelum demo (21 Des 2026)

- **Perbaikan ditemukan saat pengujian:**
  - `inertia/offline/measure_screen.tsx`: viewport foto otomatis digulir ke tampilan awal saat layar ukur pertama dibuka dan setelah panduan ditutup, sehingga foto terlihat tanpa scroll manual di layar 390×844 (sebelumnya `top=841` pada viewport 844 px).
  - `inertia/offline/runtime.ts` (`webUrl`), `inertia/offline/app.tsx`, `inertia/offline/visit_detail.tsx`: tautan **Buka pembelian** dan **Kembali ke Pembelian** dari APK memakai URL server absolut, bukan origin lokal `https://localhost`; sebelumnya tombol di APK hanya memuat ulang shell offline lokal. Diuji di Infinix: tombol **Buka pembelian** kini membuka Chrome ke URL aplikasi utama.
  - `tests/e2e/measure.cjs` diselaraskan dengan UX terkini: fallback garis kartu manual diklik setelah memilih foto, mode presisi memakai foto Depan, bentuk Bola dipilih sebelum membuka layar ukur, sync memakai tab **Sinkron** + **Kirim sekarang**, dan uji offline memakai item tabung yang fotonya masih lengkap.
- **Hasil pengujian otomatis:**
  - `npm run typecheck` lulus; `npm run lint` 0 error (4 warning lama).
  - `npm test` **265 test lulus** (unit, functional, integration).
  - `npm run build` dan `npm run build:native` lulus.
  - E2E `tests/e2e/field_flow.cjs`: **110/110 check lulus**.
  - E2E `tests/e2e/measure.cjs` terhadap build produksi lokal + `purchase_test` (dengan service worker offline aktif): **35/35 check lulus**, termasuk mode garis/presisi, target/bentuk, koreksi manual, stale, sync idempoten, dan panduan offline.
  - Smoke web Playwright terhadap build produksi lokal terbaru (login web + 9 halaman utama, desktop 1440 px & mobile 390 px): **43/43 check lulus** — semua halaman 200, tanpa pageerror/console error, tanpa overflow horizontal, toggle dark mode berubah ke `rgb(14, 20, 18)`, label FilterBar mobile terhubung ke `<input>`, halaman 404 valid, route `/purchasing/offline` menyajikan shell lapangan.
- **Hasil pengujian perangkat Infinix X6532 (APK 2.5/16 `sha256 29eea49d…da649b`):** data baseline utuh (**1 pembelian `Cbcbcb` berstatus `finalized`, 2 barang, 4 foto, 12 pengukuran, 13 master, job sinkron `sent`**); Beranda, tab Sinkron (“Semua perubahan sudah terkirim”), tab Perangkat (kesiapan offline, data master, backup), dan detail `Cbcbcb` (Pembelian selesai, badge Terkirim, tanpa issue/overflow, item read-only) lulus; toggle dark mode perangkat lulus; tidak ada error console/runtime.
- **Catatan deploy:** instance debug Sumopod sudah memiliki migrasi varian dan database sinkron untuk APK; build web/PWA di server debug masih build 19 Des, jadi jika demo web memakai URL debug, deploy ulang build terbaru perlu dilakukan (belum dilakukan pada sesi ini).

## Deploy build terbaru ke debug Sumopod (21 Des 2026)

- **Deploy:** `rsync` working tree terbaru (exclude `.git`, `node_modules`, `build`, `.adonisjs`, `storage`, `tmp`, `public/assets`, `public/uploads`, `.env*`) ke `/var/www/purchase-only/`; `chown -R purchaseonly:purchaseonly .`; `npm ci --no-audit --no-fund`; `node ace codegen`; `npm run build`; `systemctl restart purchase-only.service`. Service `active`, `login_http=200` di `127.0.0.1:3336`.
- **Verifikasi HTTPS debug (`https://purchase-only.103-42-244-197.sslip.io`):**
  - Smoke web Playwright (login + 9 halaman utama desktop/mobile 390, dark mode, FilterBar mobile, 404, shell offline): **43/43 check lulus**, tanpa pageerror/console error dan tanpa overflow.
  - E2E `tests/e2e/measure.cjs` terhadap PWA HTTPS debug (service worker offline aktif): **35/35 check lulus**.
  - Log `purchase-only.service` bersih setelah restart; tidak ada error baru.
- **Status:** build web/PWA debug kini memuat perubahan terbaru (UI/UX, token/tema, resume `pending_review`, perbaikan stale, auto-scroll layar ukur, `webUrl` APK). Database debug `purchase_only` sudah memuat migrasi `product_variants`; data demo `Cbcbcb` tetap final.**

## Ganti palet hijau/teal ke Ink blue ledger (21 Des 2026)

- **Keputusan:** mengganti seluruh aksen hijau/teal dan neutral tint hijau dengan palet **Ink blue ledger** — kertas hangat `#F4F1E9`, card `#FFFDF9`, ink `#211B18`, primary `#2F4A6D` (light) / `#A7C0E0` (dark), sidebar `#141C27` / `#0B1119`, brass `#7A4E12` / `#D8A04A`. Alasan: tenang untuk tim purchasing lapangan, kontras tinggi di luar ruangan, dan tidak bentrok dengan warna status sukses/warning/danger.
- **Implementasi:**
  - Token global di `inertia/css/app.css`, cermin TS di `inertia/lib/design_tokens.ts`, dan AntD di `inertia/lib/theme.ts` (termasuk override algoritma dark agar `colorPrimary` tetap `#A7C0E0`, bukan hasil turunan algorithm).
  - Offline/APK: `inertia/offline/offline.css` (gradient wash, scrim, shadow), `inertia/offline/capture.css` (latar gelap/overlay/fallback netral; warna semantik hijau/kuning/merah pengukuran dipertahankan), `inertia/offline/measure_screen.tsx` (latar loupe), `inertia/offline/theme.ts` (`meta theme-color` `#14110f` dark / `#141c27` light).
  - Aset & shell: `public/favicon.svg`, `public/offline-icon-192.png`, `public/offline-icon-512.png`, `public/offline.webmanifest`, `resources/views/inertia_layout.edge`, `resources/views/offline.edge`, `native/index.html`; cache service worker dinaikkan ke `purchase-field-shell-v2`.
  - Dokumentasi: `DESIGN.md`, `docs/business-logic.md`, `docs/ui-audit.md`.
- **Kontras (WCAG AA, semua lolos):** tombol utama light **8,90:1**, dark **9,57:1**; teks utama di paper **15,07:1** / **15,18:1**; muted di paper **5,29:1** / di card dark **6,70:1**; semantic light **5,64–6,45:1**, dark **8,30–8,96:1**.
- **Verifikasi otomatis:** `npm run typecheck` lulus; `npm run lint` 0 error (4 warning lama); `npm test` **265 test lulus**; `npm run build` dan `npm run build:native` lulus; E2E `field_flow.cjs` **110/110 check lulus**; E2E `measure.cjs` terhadap PWA HTTPS debug **35/35 check lulus**; smoke warna web + offline terhadap debug **15/15 check lulus** (light paper `rgb(244,241,233)`, sidebar `rgb(20,28,39)`, primary `rgb(47,74,109)`; dark paper `rgb(20,17,15)`, sidebar `rgb(11,17,25)`, primary `rgb(167,192,224)`; offline `--accent #2f4a6d`; tanpa overflow/console error).
- **APK & perangkat:** APK debug **2.5 / versionCode 16** (`sha256 f11ff0acad6d815a671dd24087971f63d39879e970ae129d2308c9901d9afd41`) dipasang `adb install -r` di Infinix X6532 tanpa menghapus data (pembelian `Cbcbcb` tetap ada); toggle light/dark dicek via screenshot perangkat — dark memakai paper `#14110F`, tombol primary `#A7C0E0`, nav aktif navy.
- **Deploy:** build terbaru dideploy ke debug Sumopod (`https://purchase-only.103-42-244-197.sslip.io`), service `active`, `login_http=200`, log bersih.

## Perbaikan empat temuan (21 Des 2026): bentuk produk, kurs wajib, mode manual, foto dokumentasi

- **Bentuk & diameter produk:** menambah kolom `products.diameter_cm` dan `purchasing_capture_items.shape/measure_method` (migrasi `1796948600005`). Payload request produk kini membawa `shape`; service `createProductFromRequest` menyimpan bentuk/diameter dan menghitung CBM tabung/bola. Modal "Buat produk dari pengajuan" menampilkan field dinamis sesuai bentuk; master data web menampilkan ringkasan bentuk & dimensi.
- **Mata uang & kurs wajib:** form pembelian offline memindahkan Mata uang/Kurs dari bagian Opsional ke bagian utama, default IDR kurs 1, validasi form + checklist + blocker server + form pembelian online web mewajibkan kurs > 0.
- **Mode ukur manual:** pilihan foto berkartu vs Manual (penggaris) per barang; mode manual mewajibkan dimensi manual tanpa mewajibkan foto ukur berkartu/stale check. Tersimpan di IndexedDB dan disinkronkan lewat kolom `measure_method`.
- **Foto dokumentasi tanpa kartu:** bagian foto dokumentasi opsional per barang dengan kamera mode dokumentasi tanpa deteksi kartu; tidak dihitung syarat ukur, tetap tersimpan lokal, sinkron, dan tampil di web. Foto side `documentation` diizinkan di constraint DB; upload server dan tampilan web diperbarui.
- **Paritas web:** detail pembelian supplier kini menampilkan foto lapangan termasuk dokumentasi; purchase batch detail memberi label Dokumentasi; payload sync membawa shape/measureMethod.
- **Verifikasi:** `npm run typecheck` lulus; `npm run lint` 0 error (4 warning lama); `npm test` 271 test lulus; `npm run build:native` lulus; E2E `field_flow.cjs` 117/117 check lulus; `native/index.html` diberi favicon data URI agar tidak ada 404 favicon.
- **Deploy & perangkat:** migrasi aditif diterapkan ke `dsi_purchase_dev` (backup `/root/backup-dsi_purchase_dev-before-manual-photo-20261221.dump`); build Sumopod dideploy ulang dan `purchase-only.service` aktif (`login_http=200`). Modal "Buat produk" untuk pengajuan `Botol milky candy` di demo menampilkan `Diameter (cm)` 1.71 dan `Tinggi (cm)` 9.92 tanpa Panjang/Lebar. APK debug **2.6 / versionCode 17** (`sha256 BDE9F419A25FD3B788BBD6FE74197E69DBAD6C62B42B9BC90F9CDF074A7E2B4D`) dipasang `adb install -r` di Infinix X6532 tanpa menghapus data.

## Efisiensi alur finalisasi APK (22 Des 2026)

- **Sinkronisasi terisolasi:** `Selesaikan Pembelian` hanya menyinkronkan pembelian aktif (`visitIds: [currentVisit.id]`), sehingga draft lain yang gagal/konflik tidak memblokir finalisasi. Antrean `syncLocalDrafts` dibuat serial per akun agar sinkronisasi latar dan finalisasi tidak saling menimpa.
- **Kelengkapan lebih akurat:** tujuan barang memakai fallback gudang/divisi pembelian (sesuai kontrak server), judul pembelian ikut dicek, dan issue tujuan per barang yang tidak punya kontrol UI dihapus.
- **Urutan finalisasi:** cek kelengkapan dijalankan sebelum peringatan duplikat, sehingga draft belum lengkap langsung menampilkan kekurangan tanpa langkah konfirmasi duplikat yang sia-sia.
- **Verifikasi:** `npm run typecheck` lulus; `npm run lint` 0 error (2 warning asset Android generated); `npm test` **272 test lulus**; `npm run build` dan `npm run build:native` lulus.
- **Push & deploy:** commit `968bd26` di-push ke `origin/main`; build Sumopod dideploy ulang via rsync + `npm ci` + codegen + `npm run build`, `purchase-only.service` aktif (`ActiveEnterTimestamp` 23 Des 2026 16:18 UTC), `login_http=200`, `https_login=200`, log tanpa warning/error.
- **Perangkat:** APK debug **4.0 / versionCode 31** (`sha256 5c5619436f650a80e92eeb8c4ee89ba1f4610ba2ba32bb98b669999b51f78e8c`) dipasang `adb install -r` di Infinix X6532 tanpa menghapus data; terverifikasi versi terpasang `4.0`/`31`, aplikasi terbuka normal, dan data lokal tetap **5 pembelian** (`2` belum terkirim).

## Selaraskan E2E alur lapangan & perbaikan lapisan kaca (23 Des 2026)

- **E2E `field_flow.cjs` diselaraskan dengan kontrak terbaru:** seed `visit-incomplete` untuk menguji kartu "Perlu dilengkapi" dan aksi `Ubah pembelian`; tombol ukur aktif saat foto tersedia; panel duplikat varian memakai `combobox` `Cari varian`; judul varian memakai pemisah `-`; bagian `Lengkapi nanti` dibuka sebelum aksi foto; selector ringkasan dibatasi ke summary pertama; form pembelian baru menguji `SearchSelect` tipe/negara/mata uang; peringatan pembelian mirip diuji lewat edit `visit-1` yang cocok dengan `visit-ready`.
- **Perbaikan CSS dari temuan E2E:** `backdrop-filter` pada `.field-form__section` menciptakan containing block/stacking context yang membuat modal kamera tidak menutup viewport dan menu `SearchSelect` tertimpa section berikutnya. `.field-form__section` kini tetap memakai latar/shadow kaca tanpa `backdrop-filter`; `.field-card:focus-within` dinaikkan (`z-index: 60`) agar menu di dalam kartu tetap di atas. Layout kamera lulus di 7 viewport (320×568 s.d. 1024×768).
- **Verifikasi:** `npm run typecheck` lulus; `npm run lint` 0 error (2 warning asset Android generated); `npm test` **272 test lulus**; `npm run build` dan `npm run build:native` lulus; E2E `field_flow.cjs` **118/118 check lulus**.
- **Deploy & perangkat:** build Sumopod dideploy ulang, `purchase-only.service` aktif (`ActiveEnterTimestamp` 23 Des 2026 16:43 UTC), `login_http=200`, `https_login=200`, log tanpa warning/error. APK debug **4.1 / versionCode 32** (`sha256 f5301954e0edf82ad704356ece36d29308c90cac311fab8a18b47dbc0aa245c0`) dipasang `adb install -r` di Infinix X6532 tanpa menghapus data; terverifikasi versi `4.1`/`32`, aplikasi terbuka normal, data lokal tetap **5 pembelian** (`2` belum terkirim).

## Aset desain frontend untuk Penpot (24 Des 2026)

- **Paket aset:** menambahkan `docs/design-assets/` berisi 64 SVG ikon Lucide unik yang benar-benar diimpor frontend (versi terang `#211B18` dan gelap `#ECE6DF`, plus `index.json` dan lisensi ISC), logo mark/favicon/ikon PWA, lembar kontak `preview/icon-sheet-*.svg`, serta token W3C DTCG `tokens/design-tokens.json` (set `Core`, `Light`, `Dark`; tema `Mode/Light` dan `Mode/Dark`).
- **Penpot:** token berhasil diimpor ke file `DSI Purchase — APK Field App` melalui panel Tokens → Peralatan → Impor (tema `Mode / Light` aktif; set `Core`, `Light`, `Dark` tersedia). Panduan impor ikon/brand/token ada di `docs/design-assets/README.md`.
- **Verifikasi:** seluruh 128 SVG ikon (64 terang + 64 gelap) valid, `icons/index.json` memetakan 67 nama import ke 64 file unik, dan JSON token berhasil diimpor tanpa error oleh Penpot.

## Aset ikon frontend diperluas untuk Penpot (25 Des 2026)

- **Referensi tambahan:** menambahkan 142 ikon Lucide tambahan untuk kebutuhan UI umum (`docs/design-assets/icons/lucide-extra/{light,dark}`, termasuk `funnel`/filter, kalender, tag, pengguna, file, sort, upload, paket, grafik) dan 171 ikon sistem Ant Design (`docs/design-assets/icons/antd/{light,dark}`, termasuk `filter` dan `filter-filled`) dari `@ant-design/icons-svg` 4.6.0. Lisensi MIT Ant Design ditambahkan di `icons/LICENSE-ant-design.txt`; `icons/index.json` dan lembar kontak `preview/icon-sheet-*.svg` diperbarui.
- **Penpot:** keempat set baru diimpor ke halaman `Aset Frontend` sebagai board `Ikon Lucide Tambahan — Terang`, `Ikon Lucide Tambahan — Gelap`, `Ikon Ant Design — Terang`, dan `Ikon Ant Design — Gelap`; ikon masuk sebagai path vektor native yang bisa diedit, lengkap dengan tile dan label nama.
- **Verifikasi:** seluruh file SVG baru valid, 142 ikon Lucide tambahan & 171 ikon Ant Design berhasil dibuat, halaman `Aset Frontend` tersimpan (`Disimpan`) dengan 7 board total.

## Lengkapi design APK di Penpot (25 Des 2026)

- **Board baru di halaman `APK · Field Purchase`:** `10 · Login APK`, `11 · Form Pembelian — Impor`, `12 · Detail Pembelian — Perlu Dilengkapi`, `13 · Detail Pembelian — Menunggu Persetujuan`, `14 · Detail Pembelian — Selesai`, `15 · Editor Barang — Foto & Ukuran`, `16 · Editor Barang — Detail Produk`, `17 · Editor Barang — Duplikat Varian`, `18 · Layar Ukur — Hasil Pengukuran`, `19 · Panduan Ukur`, `20 · Kamera Dokumentasi`, `21 · Sinkronisasi — Online`, `22 · Perangkat — Backup & Pemulihan`, dan `23 · Beranda — Draft Tersimpan`.
- **Cakupan fitur terbaru:** login APK + token 90 hari; pembelian impor dengan negara asal, mata uang, kurs otomatis/manual; status kelengkapan & issue perbaikan; pending review produk baru; pembelian selesai read-only; foto opsional/kartu/dokumentasi, bentuk & target ukur, metode manual, detail produk; duplikat varian; hasil ukur + CBM + set tersimpan; panduan ukur 4 langkah; kamera dokumentasi; sinkronisasi online dengan retry; backup/pemulihan dengan preview; draft pembelian baru di beranda.
- **Verifikasi:** seluruh 14 board & caption tersimpan (`Disimpan`) di file `DSI Purchase — APK Field App`; label, nilai, dan token warna mengikuti frontend terbaru.

## Urutkan workflow & lengkapi varian desain APK (25 Des 2026)

- **Workflow berurutan 01–33 di halaman `APK · Field Purchase`:** login online/offline → siapkan mode offline → beranda daftar/draft → form lokal/impor × supplier terdaftar/baru + peringatan pembelian mirip → editor produk baru/terdaftar/foto & ukuran/bentuk tabung & manual/detail produk/duplikat varian → kamera ukur/dokumentasi & panduan ukur → layar ukur posisi/hasil → detail pembelian siap/perlu dilengkapi/gagal diperbaiki/menunggu persetujuan/pembelian mirip/selesai → sinkronisasi offline/online/semua terkirim → perangkat data master/backup → beranda mode gelap.
- **Varian baru ditambahkan:** `02 · Login APK — Offline`, `03 · Beranda — Siapkan Mode Offline`, `06 · Form Pembelian — Lokal · Pilih Supplier`, `09 · Form Pembelian — Impor · Supplier Baru`, `10 · Form Pembelian — Peringatan Pembelian Mirip`, `12 · Editor Barang — Pilih Produk Terdaftar`, `14 · Editor Barang — Bentuk Tabung & Manual`, `24 · Detail Pembelian — Gagal Diperbaiki`, `26 · Detail Pembelian — Pembelian Mirip`, `30 · Sinkronisasi — Semua Terkirim`.
- **Penataan ulang:** seluruh 23 board lama di-rename dan dipindahkan ke grid 4 kolom berurutan; caption lama dibuat ulang untuk 33 board; cover `00 · DSI Purchase — Design System` tetap di atas.
- **Verifikasi:** 33 nama board baru & caption terverifikasi ada dan tersimpan (`Disimpan`) di file `DSI Purchase — APK Field App`.

## Ganti logo aplikasi & header ke PT Derma Sembilan Indonesia (25 Des 2026)

- **Sumber logo:** logo perusahaan PT Derma Sembilan Indonesia dari halaman lowongan Glints (`company-logo/17db308bf6b800b1adeb9e9c84fb23d5.jpg`, 512×512 diskalakan 1024×1024).
- **Aset:** emblem lingkaran emas transparan (`logo-mark.png`), logo lengkap transparan/latar putih, tile navy header, favicon, ikon PWA 192/512, ikon launcher Android adaptif + legacy + round untuk semua densitas, dan splash screen semua orientasi/densitas dibuat ulang dari logo yang sama.
- **Header:** komponen `Logo` (sidebar web, login/auth, halaman error) dan header APK (`field-header` di `inertia/offline/{app,login}.tsx`) memakai emblem emas pada tile navy; README aset desain diperbarui.
- **Penpot:** 28 logo header/cover di halaman `APK · Field Purchase` dan board `Brand & Logo` di halaman `Aset Frontend` diperbarui ke logo Derma Sembilan Indonesia; file tersimpan (`Disimpan`).
- **Verifikasi:** `npm run typecheck` lulus; `npm run lint` 0 error (2 warning lama aset Android generated); `npm run build:native` lulus; header APK terverifikasi via Playwright lokal memuat `logo-mark` 256×256.

## Perubahan sistem & build APK 4.2 (25 Des 2026)

- **1) Purchase request opsional:** jalur pembelian langsung tanpa PR tetap berlaku (dan web/APK dapat menautkan item PR approved bila ada). Diverifikasi test existing.
- **2) Sinkron master data wajib:** APK hanya mengizinkan pencatatan setelah sesi + `bootstrapSummary`/master tersedia; teks setup diperbarui dan tombol unduh data master tersedia.
- **3) Satu produk satu SKU + varian:** editor barang kini punya pencarian/pilihan varian dari master + varian lokal dan opsi tambah varian baru pada SKU yang sama; duplikat varian tetap satu produk.
- **4) Lokal & impor:** form pembelian APK tetap mendukung lokal (IDR kurs 1) dan impor (negara, mata uang, kurs otomatis/manual).
- **5) Duplikat varian:** `Duplikat sebagai varian lain` menyalin produk/SKU, harga, qty, catatan; foto dikosongkan agar diambil ulang untuk varian baru.
- **6) SLA 30–60 detik/SKU:** `shared/item_sla.ts` + timer berjalan di editor barang dan ringkasan audit durasi simpan.
- **7) Pengukuran dihapus dari APK:** bagian Ukuran, tombol `Ukur dari foto`, `measure_screen.tsx`, `measure_guide.tsx`, `measure_sets.ts`, serta deteksi kartu di kamera APK dihapus. Pengukuran tetap di web/gudang; data ukur lama tetap didukung untuk backup/sinkron.
- **8) Tujuh format foto opsional:** depan, belakang, kanan, kiri, atas, bawah, dengan penggaris + dokumentasi; semuanya tanpa badge wajib dan kamera APK mode foto biasa (tetap cek kualitas buram/gelap).
- **9) Pencarian gambar:** tombol `Cari produk dari foto` di editor barang APK memakai endpoint baru `POST /api/mobile/products/image-search` (bearer token); web tetap memakai `/api/master/products/image-search`.
- **10) Search-find-add:** `SearchSelect` supplier/toko dan produk/SKU menampilkan opsi tambah baru dari kata kunci yang diketik; varian juga bisa dicari/ditambah.
- **Verifikasi otomatis:** `npm run typecheck` lulus; `npm run lint` 0 error (2 warning lama aset Android generated); `npm test` **275 test lulus**; `npm run build` & `npm run build:native` lulus; E2E `field_flow.cjs` **110/110 check lulus** (termasuk tanpa menu ukur, 7 foto opsional, SLA, varian, search-find-add, kamera, sinkron, backup).
- **APK:** debug **4.2 / versionCode 33** (`android/app/build/outputs/apk/debug/app-debug.apk`, 5.4 MB, sha256 `610bc7e4f369c1e116d670a16d974a7b102eda7af3942def6d9f2d5beb721011`) dibangun via `cap sync android` + Gradle `assembleDebug`; terpasang di Infinix X6532 dengan `adb install -r` tanpa menghapus data (5 pembelian tersimpan tetap ada). Ikon launcher/splash & logo header Derma Sembilan Indonesia terverifikasi di perangkat.
- **Deploy server debug:** build terbaru (`553154f`) dideploy ke Sumopod (`/var/www/purchase-only`), `npm ci` + `codegen` + `npm run build` dengan env `/etc/purchase-only/app.env`, restart `purchase-only.service`. Verifikasi `local_login=200`, `https_login=200`, `POST /api/mobile/products/image-search` mengembalikan `401` tanpa token (route aktif) dan kolom image-search (`content_sha256`, `perceptual_hash`, `embedding`) tersedia di DB debug.

## Skema utama online, offline sebagai cadangan (25 Des 2026)

- **Alur aplikasi:** pembelian, barang, duplikat varian, dan foto yang disimpan saat online langsung dikirim ke server untuk pembelian tersebut (`syncVisitNow` → `syncLocalDrafts` per `visitId`) setelah salinan lokal ditulis; tombol kirim manual tetap ada untuk mengulang. Saat koneksi terputus, perubahan masuk antrean cadangan lokal dan dikirim otomatis saat online kembali/backoff.
- **Copy UI:** login, beranda, banner offline, tab Sinkron (`Data online & cadangan lokal`), tab Perangkat (`Kesiapan aplikasi`), dan status master diperbarui menjadi mode online utama + cadangan lokal.
- **Dokumentasi:** prinsip §10.1 `docs/business-logic.md` diubah dari local-first menjadi online-first local-backup; `docs/mobile-apk.md` dan `tests/e2e/README.md` diperbarui.
- **Verifikasi:** `npm run typecheck` lulus; `npm run lint` 0 error (2 warning lama aset generated); `npm test` **275 test lulus**; `npm run build` & `npm run build:native` lulus; E2E `field_flow.cjs` **111/111 check lulus** termasuk uji baru simpan pembelian + barang online langsung terkirim ke server (`visit/item` menjadi `synced`).
- **APK:** debug **4.3 / versionCode 34** (`android/app/build/outputs/apk/debug/app-debug.apk`, 5.4 MB, sha256 `c9b50f8a126095562a5cb3679340858f2ff2cf4390a5e3bcd589e3b61f2a65f4`). Perangkat adb tidak terhubung saat build ini sehingga instalasi 4.3 belum dijalankan (APK 4.2 masih terpasang sebelumnya).
- **Server debug:** build terbaru dideploy ke Sumopod; `purchase-only.service` aktif, `login_http=200`, route `POST /api/mobile/products/image-search` aktif (401 tanpa token).

## Sinkronkan desain Penpot dengan APK 4.3 (25 Des 2026)

- **Halaman `APK · Field Purchase`:** 33 board lama beserta 33 caption dihapus dan diganti 33 board baru (1.731 elemen) yang mengikuti alur final: login online/offline → siapkan akses online → beranda daftar/draft cadangan → form lokal/impor × supplier pilih/baru dengan search-find-add → peringatan pembelian mirip → editor produk baru/terdaftar/pilih-tambah varian/cari produk dari foto/foto 7 format opsional/detail produk/duplikat varian → kamera foto & dokumentasi → detail siap/perlu dilengkapi/gagal diperbaiki/menunggu persetujuan/pembelian mirip/selesai/daftar varian → sinkronisasi online otomatis/offline cadangan/semua tersimpan di server/gagal & coba lagi → perangkat data master/kesiapan & backup → beranda mode gelap.
- **Perubahan konten:** menu pengukuran (kamera ukur, panduan ukur, layar ukur, bentuk tabung/manual) dihapus dari desain APK; SLA 30–60 dtk/SKU tampil di editor; foto 7 format (depan, belakang, kanan, kiri, atas, bawah, penggaris) + dokumentasi semuanya opsional; skema online utama dengan cadangan lokal; pencarian gambar produk; cover `00 · DSI Purchase — Design System` diperbarui ke APK 4.3 / online utama / tanpa pengukuran.
- **Verifikasi:** halaman tersimpan (`Disimpan`), 33 caption dan seluruh nama board baru terverifikasi ada; tidak ada nama board pengukuran lama yang tersisa. Hosting plugin sementara di Sumopod sudah dibersihkan, nginx dipulihkan, service aktif (`login_http=200`).

## Pisahkan APK Online & APK Offline (25 Des 2026)

- **Dua build APK terpisah dari satu basis kode `inertia/offline`:** `VITE_APP_MODE=online` → **DSI Purchase Online** (`id.dsi.purchaseonline`, launcher tile navy + emblem emas + status hijau) dan `VITE_APP_MODE=offline` → **DSI Purchase Offline** (`id.dsi.purchaseoffline`, launcher tile kertas + emblem emas + status amber). Gradle product flavor `online`/`offline` dengan `versionCode 35` / `versionName 5.0`; `capacitor.config.ts` memilih appId, appName, dan `webDir` berdasarkan mode.
- **Perilaku APK Online:** langsung ke server — tanpa tab Sinkron (bottom nav 2 tab: Beranda, Perangkat), tanpa kartu draft/backup/pulihkan, tanpa draft form lokal, tanpa salinan foto ke Galeri, data master diambil ulang dari server saat login/online, setiap simpan mengirim `PUT` langsung, dan gerbang “Butuh koneksi internet” memblokir aplikasi saat perangkat offline.
- **Perilaku APK Offline:** cadangan lokal IndexedDB + sinkron otomatis saat online, dengan draft form, tab Sinkron (3 tab), antrean/retry, backup/pulihkan di tab Perangkat, dan salinan foto Galeri. Copy login/beranda/sinkron/perangkat dibedakan untuk mode offline.
- **UI/aset:** header menampilkan chip `APK Online` / `APK Offline`; halaman login & perangkat menyesuaikan copy; ikon adaptif/legacy/round baru per flavor di `android/app/src/{online,offline}/res`; pesan 403 login dinetralkan menjadi “aplikasi pembelian lapangan”.
- **Skrip build & CI:** `build:native:online`, `build:native:offline`, `cap:sync:online/offline`, `apk:online`, `apk:offline`, `apk:all`; `.github/workflows/android.yml` membangun kedua APK dan mengunggah artifact `purchase-apk-debug-online-offline`.
- **Dokumentasi & E2E:** `docs/mobile-apk.md`, `README.md`, `docs/business-logic.md` §10.1, `tests/e2e/README.md` diperbarui; tambah E2E `tests/e2e/online_mode.cjs` (8 check) untuk APK Online.
- **Verifikasi:** `npm run typecheck` lulus; `npm run lint` 0 error (warning hanya file generated Android); `npm test` **275 test lulus**; `npm run build`, `npm run build:native:offline`, `npm run build:native:online` lulus; E2E offline `field_flow.cjs` **111/111 check lulus**; E2E online `online_mode.cjs` **8/8 check lulus**.
- **APK final:** `android/app/build/outputs/apk/online/debug/app-online-debug.apk` (5.823.348 byte, sha256 `5c7ed3fa7e80dd8e3bb45774a5a93747a51aed42fb1ff2efbb652226ba63171a`) dan `android/app/build/outputs/apk/offline/debug/app-offline-debug.apk` (5.621.074 byte, sha256 `d82c34fb3be17a565f720259ff77cce977fad373af731bc9751da70fa51c2bf6`); diverifikasi via `aapt2`: package/label berbeda, ikon launcher berbeda, dan aset web masing-masing mode tertanam.
- **Penpot dipisah menjadi dua halaman:** halaman lama di-rename `APK Offline · Field Purchase` (33 board + 33 caption + cover diperbarui ke APK 5.0 / dua APK), dan halaman baru `APK Online · Field Purchase` (cover online + 26 board + 26 caption untuk alur online tanpa draft/sinkron/backup). Kedua halaman terverifikasi lewat plugin inspector: 34 board & 33 caption di Offline, 27 board & 26 caption di Online, file berstatus `Disimpan`. Hosting plugin sementara di Sumopod sudah dibersihkan dan nginx dipulihkan (`login_http=200`).

## Header mengikuti Penpot & perbaikan foto hilang saat memilih varian (27 Des 2026)

- **Header mengikuti halaman Penpot terbaru:** header utama hanya logo + `DSI Purchase` (60 px, surface 94%, hairline) tanpa chip mode/status online; toggle tema ringkas hanya di header login; tombol `Kembali` berada di sisi kanan header untuk layar form/detail/editor; judul layar form/editor disembunyikan (`ScreenHeader` mendukung `hideTitle`; tombol kembali diposisikan tetap di sisi kanan header).
- **Akar masalah foto hilang:** `addVariant()` di `inertia/offline/item_editor.tsx` selalu membuat item baru memakai `duplicateVariantSeed` (yang sengaja tidak menyalin foto) meskipun item aktif belum memiliki varian; pengguna langsung diarahkan ke item baru dengan `PhotoGrid` kosong sehingga foto yang sudah diambil tampak hilang dan harus upload ulang.
- **Perbaikan:** jika item aktif belum bervarian, varian yang dipilih/dibuat diterapkan ke item yang sama (ID, foto, dan pengukuran tetap; tidak membuat item saudara, panel ditutup, autosave 600 ms). Jika item sudah bervarian, perilaku tambah varian saudara tetap: item baru draft dirty tanpa foto, lalu diarahkan ke `/photos`.
- **Verifikasi:** `npm run typecheck` lulus; `npm run lint` 0 error (warning hanya aset generated Android); `npm test` **275 test lulus**; E2E `field_flow.cjs` **118/118 check lulus** (termasuk regresi varian tanpa varian mempertahankan foto + varian saudara tetap tanpa foto) dan `online_mode.cjs` **8/8 check lulus**; build native & `npm run apk:all` sukses; APK Online/Offline terbaru terpasang di Infinix X6532.

## Urutan editor barang: varian & foto varian dipisah dari produk (27 Des 2026)

- **Urutan baru editor barang:** Produk → Foto Produk → Jumlah & Harga (sejajar) → Varian + Foto Varian → Lengkapi nanti.
- **Menu Produk:** fitur varian dihilangkan; list produk terdaftar hanya berisi produk/SKU dasar (tanpa entri varian) dan produk baru hanya mengisi nama produk. Memilih produk berbeda mengosongkan varian lama.
- **Bagian Varian:** berada tepat di atas `Lengkapi nanti`, memakai produk yang sudah dipilih di bagian Produk tanpa pemilih produk ulang (label `Varian — <nama produk>`); sebelum produk dipilih hanya tampil catatan bahwa varian mengikuti produk di atas. Berisi pemilih/buat varian (`variantOptionsFor`), field kode varian, baris ringkasan `Varian barang ini`, tombol/panel `Tambah varian`, serta `PhotoGrid` kedua berjudul **Foto Varian**.
- **Pemisahan foto:** `LocalPhoto.photoScope` bernilai `product` (default untuk data lama) atau `variant`; `PhotoGrid` memfilter foto sesuai scope, menyimpan `photoScope` saat foto dibuat, menampilkan count/riwayat/kamera/hapus masing-masing, dan mempertahankan field tersebut di backup/restore. Foto produk dan foto varian berada di grid terpisah dan tidak saling menggabungkan tampilan.
- **Perilaku tambah varian:** item tanpa varian tetap menerapkan varian ke item yang sama tanpa menghilangkan foto produk; item yang sudah bervarian membuat item saudara baru dengan foto produk dan foto varian kosong, lalu membuka editor item baru dengan fokus ke bagian Varian/foto varian.
- **Klarifikasi pemilih varian:** bagian Varian tidak menampilkan pemilih produk; label `Varian — <produk>` dan opsi varian mengikuti produk yang dipilih di bagian Produk di atas. Sebelum produk dipilih, hanya tampil catatan bahwa varian mengikuti produk di atas.
- **Alur varian bertahap:** (1) `Tambah / pilih varian` → (2) `Ambil gambar` (grid **Foto Varian** baru muncul setelah varian dipilih) → (3) status `Autosave` (`Menyimpan otomatis…`/`Tersimpan otomatis`) + tombol `Tambah varian lain` untuk membuat item varian saudara berikutnya agar SLA per SKU cepat tercapai.
- **Varian default tersembunyi:** bagian Varian berupa `<details>` tertutup secara default; ringkasan menampilkan status varian (`Tanpa varian` atau `Nama (kode)`) sehingga ruang tidak penuh. Isi varian/foto varian baru dirender saat dibuka; item saudara yang dinavigasi ke `/photos` otomatis membuka bagian Varian agar foto varian langsung terlihat.
- **Verifikasi:** `npm run typecheck` lulus; `npm run lint` 0 error (hanya warning aset generated Android); `npm test` **275 test lulus**; E2E `field_flow.cjs` **124/124 check lulus** (termasuk urutan langkah varian, grid Foto Varian baru setelah varian dipilih, autosave + tombol tambah varian lain, Varian tertutup default, menu Produk tanpa varian, foto produk vs foto varian, backup/restore `photoScope`) dan `online_mode.cjs` **9/9 check lulus**; build native & `npm run apk:all` sukses; APK Online/Offline terpasang di Infinix X6532 & Redmi 25062RN2DY.
- **Tema terang default APK:** `inertia/offline/theme.ts` mengembalikan `light` untuk `NATIVE_APP` bila belum ada pilihan tersimpan, dan listener `prefers-color-scheme` di `app.tsx` dilewati pada APK; pilihan manual lewat toggle login tetap dihormati. Web/PWA tetap mengikuti preferensi sistem.

## Penyederhanaan UX editor barang & alur varian (27 Des 2026)

- **Masalah UX:** dua jalur varian yang bersaing (SearchSelect bisa membuat varian sekaligus tombol `Tambah varian` membuka panel chip/input sendiri), tombol `Tambah varian` bisa berarti menerapkan ke item yang sama atau membuat item saudara, tombol bawah `Simpan …` membingungkan karena perubahan sudah autosave, dan ikon buka/tutup bagian Varian tidak jelas.
- **Satu jalur varian:** panel/chip `Tambah varian` dihapus; pemilih `SearchSelect` di bagian Varian menawarkan varian produk di atas + opsi `+ Buat varian baru “…”`. Memilih/membuat varian langsung memperbarui item yang sama (foto tetap) dan menampilkan langkah berikut.
- **Langkah eksplisit:** (1) `Tambah / pilih varian`, (2) `Ambil gambar varian` (grid Foto Varian baru muncul setelah varian dipilih), (3) `Simpan varian` — tombol primer menyimpan varian/foto, menampilkan notice `Varian … tersimpan.`, status `Varian tersimpan.` dan tombol `Tersimpan` sebelum mengaktifkan `Tambah varian lain`. Tombol `Tambah varian lain` menyimpan item saat ini lalu membuat item saudara baru dengan produk/jumlah/harga sama dan varian kosong, membuka bagian Varian baru (`/photos`) untuk memilih varian berikutnya tanpa panel perantara. Perubahan foto/kode varian mereset status simpan.
- **Kejelasan status & tombol:** ringkasan Varian memakai chevron yang berputar saat terbuka; catatan global `Perubahan tersimpan otomatis.` / `Menyimpan perubahan otomatis…` tampil di atas tombol bawah; tombol bawah diganti menjadi `Selesai & tambah barang` dan `Selesai`; progress chip menjadi `Produk`, `Harga`, `Varian (opsional)`; CSS panel varian lama dihapus.
- **Ringkas & solid:** baris varian kini `[Varian · produk]` dan `[Kode varian — Contoh: MERAH-1]` sejajar; kode varian nonaktif sampai varian dipilih; copy bantuan/step/hint dipersingkat dan paragraf panjang dihapus. Grid foto dibuat padat: 4 slot utama dalam satu baris grid 4 kolom di semua lebar layar, tile ringkas (tinggi ±139 px, preview 4:3, status satu baris, tombol ambil 44 px), foto lainnya 3 kolom, riwayat/requirement/backup/hint dipadatkan sehingga tinggi satu bagian foto ±397 px (tidak lagi memenuhi layar).
- **Zoom foto:** klik/tap thumbnail foto membuka modal popup lightbox (`role="dialog"`, `aria-modal`) dengan gambar besar + caption `Foto Produk · Depan` / `Foto Varian · …`; tersedia tombol tutup, Escape, klik backdrop, focus trap/restore, dan tombol `Hapus foto` di modal; tombol hapus overlay di thumbnail dihapus agar area gambar bisa diklik penuh.
- **Verifikasi:** `npm run typecheck` lulus; `npm run lint` 0 error (hanya warning aset generated Android); `npm test` **275 test lulus**; E2E `field_flow.cjs` **131/131 check lulus** (termasuk field varian + contoh kode sejajar, tinggi bagian foto ≤440 px & 4 kolom satu baris, modal zoom foto + Escape + klik backdrop, `Simpan varian` + `Tersimpan` + `Tambah varian lain` terkunci sebelum simpan, satu jalur varian, item saudara kosong lalu memilih varian berikutnya, autosave global, pilihan varian lama muncul kembali, foto produk vs foto varian) dan `online_mode.cjs` **9/9 check lulus**; build native & `npm run apk:all` sukses; APK Online/Offline terpasang di Redmi 25062RN2DY.

## Umpan balik lapangan: modal status/peringatan, produk bervarian, dan kelengkapan (27 Des 2026)

- **Konfirmasi varian tersimpan:** setelah `Simpan varian`, selain status inline `Varian tersimpan.` dan tombol `Tersimpan`, muncul `AlertModal` `Varian tersimpan` berisi nama/kode varian serta aksi `Tambah varian lain` dan `Tutup` (Escape/klik backdrop/tombol silang juga menutup) agar pengguna jelas varian sudah tercatat.
- **Produk bervarian muncul di pemilih produk:** opsi `SearchSelect` produk kini memuat produk dasar + setiap varian (master/lokal, dedupe) dengan label `Produk — Varian (kode)`, sehingga produk bervarian terlihat dan bisa dipilih langsung; fitur varian tetap tidak berada di panel Produk.
- **Peringatan & error menjadi modal:** validasi item/pembelian (`Perlu dilengkapi`), peringatan duplikat, error global/submit/sinkron/login, dan konfirmasi varian memakai `AlertModal` (`role="alertdialog"`, focus trap/restore, Escape/backdrop). Tombol `Selesaikan Pembelian` tetap aktif agar klik memberi modal alasan (offline, kekurangan, atau blocker server) alih-alih tombol diam.
- **Akar “belum selesai” palsu:** (1) checkbox kelengkapan klien belum memeriksa keberadaan produk pada barang placeholder `Barang baru` tanpa `productId`/`productRef`, padahal server menolaknya; (2) status `conflict`/`failed` lama beserta blocker tidak pernah dibersihkan saat pengguna mengedit/memperbaiki data. Kini `completeness.ts` menandai barang belum lengkap (dengan aksi `Lengkapi`), kartu barang menampilkan `Belum lengkap`, `touchVisit`/simpan form membersihkan status gagal lama, dan hasil submit menampilkan modal berisi seluruh blocker.
- **Verifikasi:** `npm run typecheck` lulus; `npm run lint` 0 error (warning hanya aset generated Android); `npm test` **275 test lulus**; E2E `field_flow.cjs` **136/136 check lulus** (termasuk modal varian tersimpan, opsi varian di produk, modal validasi/duplikat/error/sinkron, penanda barang belum lengkap, pembersihan konflik setelah perbaikan) dan `online_mode.cjs` **9/9 check lulus**; `npm run apk:all` sukses (JAVA_HOME Temurin 21, ANDROID_HOME `/home/wafiq/Android`); APK Online & Offline terpasang di Redmi 25062RN2DY (`31fc5003`) dan Infinix X6532 (`133365453L104504`); pada Infinix kedua APK terverifikasi tampil bertema terang (default) lewat screenshot perangkat.

## Audit UI/UX v2 & perbaikan Tahap 2 (27 Des 2026)

- **Tahap 1 (audit, tanpa ubah kode):** laporan `docs/ui-audit-v2.md`; 6 role diuji dengan Playwright pada database test `purchase_test` di 360/390/768/1440 px; screenshot sebelum di `docs/ui-audit-v2-screenshots/before/` dan runtime metrics `before/audit-runtime.json`. Temuan: 0 Kritis, 18 Tinggi, 21 Sedang, 6 Rendah; 0 overflow horizontal; 403 mentah, istilah campur bahasa, status lapangan saling bertentangan, form read-only memenuhi layar, input file mentah, kontras panel gelap rendah, dan Back Android belum menutup dialog konfirmasi.
- **Tahap 2 (disetujui dan dikerjakan):** bahasa Indonesia konsisten di navigasi/halaman (`Beranda`, `Permintaan Pembelian`, `Batch Pengiriman`, `Pelacakan Barang`, `Kode Label Karton`, `Data Master`, `Riwayat Aktivitas`), brand `DSI Purchase`; perbaikan `[hidden]` input file, halaman 403 Indonesia, role-aware dashboard, Permintaan Pembelian list-first + form hanya saat dibutuhkan, Data Master memakai pemilih kategori + tombol `Buat produk`/`Tinjau` terlihat, Audit Event manusiawi + JSON teknis terlipat, Marking Code dijelaskan, Rekonsiliasi/tracking copy diperbaiki, modal pembelian opsional terlipat, selector AntD v6 + target sentuh/contrast diperbaiki; lapangan: label dinamis `Mode Lapangan` vs APK, status `Data lengkap`/`Menunggu persetujuan`/`Selesai`, checklist read-only disembunyikan, foto `Ganti`, Back Android menutup konfirmasi, Manifest `adjustResize`.
- **Verifikasi Tahap 2:** typecheck lulus; lint 0 error (6 warning generated Android); unit 275 lulus; `field_flow.cjs` **137/137**; `online_mode.cjs` **9/9**; `build`, `build:native:offline`, `build:native:online`, `apk:all` lulus; Lighthouse accessibility **100** pada login/dashboard/permintaan/pembelian/data master/audit/offline; overflow 0 pada 360–1440; persistensi offline setelah browser ditutup-buka (persistent profile + service worker) menampilkan data lokal `Uji Tutup Buka Offline`; screenshot sesudah di `docs/ui-audit-v2-screenshots/after/`.
- **Belum diverifikasi:** kamera/izin Android nyata, keyboard IME & safe-area APK di perangkat fisik, sesi kedaluwarsa nyata, TalkBack menyeluruh, dan uji 5 tugas dengan orang awam (skenario tersedia di `docs/ui-audit-v2.md` §13.4).

## Perbaikan laporan pengguna: kamera, responsif, foto Master Data (27 Des 2026)

- **Kamera lambat:** `camera_capture.tsx` kini satu permintaan `getUserMedia` utama (`1280×960` ideal, `resizeMode ideal none`), fallback constraint hanya saat ditolak cepat, `applyConstraints` non-blocking untuk crop-and-scale (tidak buka-tutup kamera), timeout izin 4,5 dtk/12 dtk saat prompt, status siap menunggu metadata video maks. 2 dtk tanpa menunggu `video.play()`, serta tombol **Coba lagi** di layar error. E2E fake device: siap 139 ms dengan 1 panggilan; Infinix X6532 (APK 5.1): 1,6 dtk bukaan pertama / 0,84 dtk kedua, video 960×1280 `readyState=4`, modal kamera 360×800 tanpa overflow.
- **Responsif:** drawer kode label karton & pergerakan memakai lebar 100% di bawah 1024 px; diverifikasi 0 overflow/offender pada seluruh halaman web, 14 kategori Data Master, modal/drawer interaktif di 320–1440 px (termasuk 844×390 landscape); live debug 10 halaman × 6 viewport 0 overflow; APK Online diuji Beranda/Perangkat/Form/Detail/Barang di 320–1024 px + landscape; APK Offline diuji seluruh layar 320–1024 px + landscape; Infinix X6532 360×800 0 overflow.
- **Foto Master Data:** akar masalah DB debug `images` kosong dan `public/uploads` tidak ada padahal 49 foto capture + filenya tersedia. `MasterDataController.products?include=images` kini fallback ke capture foto produk (prioritas front/top/left/right/back/bottom, tanpa documentation/ruler) via route baru terautentikasi `GET /api/master/products/photos/:id`; `PurchasingCaptureController.bootstrap` (web & mobile) juga fallback ke `/api/purchasing/capture/photos/:id` sehingga thumbnail produk APK Online/Offline termuat; `ProductImage` tahan path berubah/gagal. Test baru `tests/functional/master_data_photos.spec.ts`. Live debug setelah deploy: 4/4 produk menampilkan foto (200, naturalWidth 1080–1200, 0 placeholder, `Foto lengkap`) dan mobile bootstrap mengembalikan 4 `imageUrl` (200 dengan bearer).
- **Verifikasi & deploy:** typecheck lulus; lint 0 error (6 warning generated Android); `npm test` **276 test lulus**; `field_flow.cjs` **138/138**; `online_mode.cjs` **11/11**; `build`, `build:native:offline`, `build:native:online`, `apk:all` lulus. Build dideploy ke debug Sumopod (`purchase-only.service` active, HTTPS `/login` 200, tanpa migrasi). APK debug **5.1 / versionCode 36** terpasang di Infinix X6532: Online 5.613.766 byte sha256 `94e168de868d8fabccbe23b5a3fe2955789e1063d077ca3b273cecd4b85f6395`, Offline 5.625.586 byte sha256 `e46d24e653847a39cd8ca17db859e4948c6fd3df71800e68e0a0231689f5c88f`. Screenshot live: `docs/ui-audit-v2-screenshots/after/live-master-data-1440.jpg`, `live-master-data-390.jpg`; perangkat: `apk-5.1-offline-home.png`, `apk-5.1-online-login.png`, `apk-5.1-camera-open.png`.
- **Belum diverifikasi:** dialog izin kamera pertama kali di perangkat fisik, tablet/layar lipat fisik, TalkBack menyeluruh, sesi 401 nyata, uji 5 tugas orang awam.

## Tindak lanjut foto Master Data tampil lengkap (28 Des 2026)

- **Laporan pengguna:** thumbnail produk di Data Master hanya muncul sebagian (satu foto per produk) padahal status `Foto lengkap`.
- **Perbaikan:** `ProductThumbs` di `inertia/pages/master-data/index.tsx` menampilkan dua slot foto (depan & samping) di tabel desktop dan kartu mobile; placeholder per sisi hanya muncul bila sisi tersebut belum ada, dan satu placeholder ringkas bila keduanya kosong.
- **Verifikasi & deploy:** typecheck/lint/build lulus; build dideploy ke debug Sumopod (`purchase-only.service` active, `/login` 200). Verifikasi live: 4 produk × 2 foto = 8 thumbnail termuat, 0 placeholder, overflow 0 pada 9 viewport 320–1440 px termasuk landscape. Screenshot live diperbarui (`after/live-master-data-1440.jpg`, `after/live-master-data-390.jpg`).

## Foto Master Data bisa diklik untuk zoom/modal (28 Des 2026)

- **Perbaikan:** thumbnail foto produk di Data Master dibungkus tombol 44 px berlabel `Perbesar foto depan/samping`; klik/Enter/Space membuka modal pratinjau dengan zoom in/out, putar, balik, tutup, klik mask, dan Escape. Label tombol aksi/tutup Bahasa Indonesia, mask dipergelap, fokus dikembalikan ke tombol pemicu saat ditutup.
- **Verifikasi & deploy:** typecheck/lint/test lulus; build dideploy ke debug Sumopod (`purchase-only.service` active, `/login` 200). Verifikasi live: modal menampilkan foto 1080×1440 (525×700), zoom ke `scale 1.5`, Escape menutup dan mengembalikan fokus ke `Perbesar foto depan`; tampilan mobile 390 px tanpa overflow. Screenshot `after/live-master-data-preview-1440.jpg` dan `after/live-master-data-preview-390.jpg`.

## Pengukuran foto di web sebelum inbound & approval ke Master Data (28 Des 2026)

- **Spesifikasi & rencana:** `docs/superpowers/specs/2026-12-28-web-photo-measurement-inbound-approval.md` dan `docs/superpowers/plans/2026-12-28-web-photo-measurement-inbound-approval.md` (disetujui pengguna: analisa foto pindah ke web, wajib sebelum siap inbound, approve ke Master Data untuk update produk existing + produk baru).
- **Status siap inbound:** `DerivedPurchaseStatus.pending_measurement` (`Menunggu pengukuran`) menggantikan `ready_for_inbound` selama pengukuran belum `completed`/`not_required` untuk detail yang belum diterima; detail yang sudah diterima tetap memakai status penerimaan. `PurchaseDetailService` meneruskan `measurementStatus` dan menyertakan `measurementRequest`.
- **Analisa foto web:** helper murni `shared/measure/photo_analysis.ts` (homografi kartu → mm, konversi cm, CBM π untuk tabung/bola) + komponen `inertia/components/photo_measure_analyzer.tsx`: pilih foto lapangan/unggah/ambil foto, kualitas `assessImageQuality`, deteksi kartu `detectCardQuad`, fallback 4 sudut manual, gambar garis per dimensi, input koreksi mm, CBM otomatis, tombol **Pakai hasil ukur**. Foto upload hanya lokal; `input[type=file]` tersembunyi.
- **Endpoint & side effect:** `PUT /api/purchases/:id/measurement` menerima `source` (`warehouse|web_photo`), menyimpan `method=photo_analysis` untuk web, dan merespons `masterDataRequest`; dalam transaksi yang sama memperbarui pengajuan `offline_capture` tertunda atau membuat/memperbarui satu pengajuan `warehouse_measurement` (`payload.kind=dimension_update`) bila nilai berbeda dari master. `GET /api/purchases/:id/field-photos/:photoId` menyajikan foto capture dengan cek kepemilikan + policy `viewPurchaseDetail`; `GET /api/master-data-requests` menyertakan `photos`; endpoint baru `POST /api/master-data-requests/:id/approve-measurement` (policy review) menerapkan dimensi/CBM/shape ke `products` dan mencatat audit `master_data_request.measurement_approved`.
- **UI:** modal **Pengukuran sebelum inbound** di detail batch/pembelian (tab Analisa foto & Isi manual, peringatan wajib sebelum inbound, status persetujuan Master Data); Data Master → Pengajuan menampilkan ringkasan ukuran, aksi **Setujui ukuran** untuk perubahan produk existing; modal **Buat produk** menampilkan analyzer dengan foto capture permintaan dan mengisi bentuk/dimensi cm/CBM. Label supplier purchase: `Belum diukur — wajib sebelum inbound`; tombol `Pengukuran sebelum inbound`.
- **Test baru:** `tests/unit/photo_analysis.spec.ts` (4 test), `tests/functional/purchase_measurement_approval.spec.ts` (6 test: pembuatan/upsert pengajuan, gate status, sinkron pengajuan offline, approval produk + audit, penolakan source/produk hilang, daftar foto + otorisasi foto). Total suite **287 test lulus**.
- **Verifikasi:** typecheck lulus; lint 0 error (6 warning generated Android); `npm test` **287 test lulus**; `field_flow.cjs` **138/138**; `online_mode.cjs` **11/11**; `build`, `build:native:offline`, `build:native:online` lulus; responsive web 0 issue. Browser Playwright lokal (audit seed): fixture kartu 800×600 terdeteksi otomatis 99%, garis objek → 37,9 mm, isi 100/50 mm, **Pakai hasil ukur** mengisi form, simpan menghasilkan `source=web_photo`, `method=photo_analysis`, pengajuan `warehouse_measurement` submitted; supervisor menyetujui → produk `Lampu Audit Baru 14883` menjadi 3,79 × 10 × 5 cm CBM 0,000190; modal **Buat produk** memuat foto capture dan hasil ukur mengisi `lengthCm/widthCm/heightCm/cbmPerUnit`; fallback 4 sudut manual menghasilkan 38,0 mm; modal responsif 320–1440 px tanpa overflow. Screenshot `docs/ui-audit-v2-screenshots/after/measure-*.jpg`.
- **Deploy & smoke live debug:** build dideploy ke Sumopod (`purchase-only.service` active, `/login` 200, tanpa migrasi). Smoke Playwright live: detail dengan pengukuran tertunda menampilkan status `Menunggu pengukuran`; modal `Pengukuran sebelum inbound - Produk Uji Coba` memuat 4 foto lapangan dan input file tersembunyi; modal `Buat produk - Tumbler Uji Coba` memuat 5 foto capture; API pengajuan mengembalikan daftar foto; tanpa error console.
- **Tanpa perubahan schema/migrasi/dependency dan tanpa perubahan APK.**
- **Belum diverifikasi:** akurasi ukur foto nyata di lapangan dengan kamera HP untuk beberapa bentuk/kartu, uji beban gambar besar, dan penolakan inbound oleh aplikasi Gudang legacy (di luar repo ini).

## Integrasi Keycloak OIDC untuk Web dan APK (28 Des 2026)

- **Spesifikasi & rencana:** `docs/superpowers/specs/2026-12-28-keycloak-integration.md` dan `docs/superpowers/plans/2026-12-28-keycloak-integration.md` (4 task selesai). Cakupan Web + APK Online + APK Offline; Keycloak hanya untuk autentikasi, role tetap di tabel `users` lokal tanpa auto-provision/sinkronisasi role, tanpa perubahan schema/migrasi atau dependency baru.
- **Konfigurasi & service:** `config/keycloak.ts` + placeholder `KEYCLOAK_*` di `start/env.ts` dan `.env.example` (default `KEYCLOAK_ENABLED=false` mempertahankan perilaku lokal). `app/services/keycloak_service.ts` menangani OIDC discovery (cache), URL Authorization Code + PKCE S256, exchange code, password grant mobile, verifikasi ID token RS/ES via JWKS + `node:crypto` (issuer, audience, exp, nbf, nonce, signature), mapping claim username case-insensitive, validasi role lokal, logout URL, dan error fail-closed.
- **Web:** route `GET /auth/keycloak`, `GET /auth/keycloak/callback`, `GET /auth/keycloak/logout`; `KeycloakAuthController` menyimpan state/nonce/verifier di sesi, membuat sesi Adonis + `keycloak_id_token` setelah verifikasi, dan logout menghapus sesi lokal lalu redirect end-session Keycloak. Saat aktif, `POST /login` mengarah ke `/auth/keycloak`; halaman `/login` hanya menampilkan tombol **Masuk dengan Keycloak** dan layout memakai tautan logout Keycloak; `POST /logout` tetap tersedia untuk mode lokal. Shared prop Inertia `keycloakEnabled` ditambahkan.
- **APK Online/Offline:** `POST /api/mobile/login` saat Keycloak aktif memakai password grant (Direct Access Grant) dengan client mobile, memverifikasi ID token, mencocokkan user lokal, mempertahankan cek role `superadmin`/`procurement`, dan tetap menerbitkan token `pot_...` 90 hari dengan format respons sama. Error: 401 generik untuk kredensial salah, 403 untuk user lokal/role tidak diizinkan, 503 untuk Keycloak tidak terjangkau/konfigurasi tidak lengkap, 429 rate limit tetap. APK tidak perlu diubah/di-rebuild.
- **Test baru:** `tests/unit/keycloak_service.spec.ts` (6), `tests/functional/keycloak_auth.spec.ts` (3), `tests/functional/keycloak_mobile_auth.spec.ts` (6; valid token/role lokal, 401, 403 user/role, 503 konfigurasi tidak lengkap & jaringan gagal). Mode `KEYCLOAK_ENABLED=false` tetap lulus seluruh test lama.
- **Verifikasi:** `npm run typecheck` lulus; `npm run lint` 0 error (6 warning generated Android); `npm test` **302 test lulus**; `npm run build`, `npm run build:native:offline`, `npm run build:native:online` lulus; E2E native `field_flow.cjs` **138/138** dan `online_mode.cjs` **11/11** lulus.
- **Dokumentasi & deploy:** `docs/deployment-sumopod.md` (langkah client Keycloak web/mobile, redirect URI, env template, aktivasi), `docs/business-logic.md` (autentikasi & kontrak API), dan `docs/mobile-apk.md` (login APK via Keycloak tanpa rebuild) diperbarui. Build dideploy ke debug Sumopod tanpa migrasi dan tanpa mengubah `/etc/purchase-only/app.env` (`KEYCLOAK_ENABLED` default nonaktif): `purchase-only.service` active, `login_http=200`, halaman login mengirim `keycloakEnabled=false`, tidak ada error baru di journal.
- **Belum diaktivasi:** kredensial/URL Keycloak asli belum tersedia; instance debug tetap memakai login lokal sampai env `KEYCLOAK_*` diisi dan `KEYCLOAK_ENABLED=true`, lalu restart service.

## Perbaikan login Satu DSI di APK WebView (30 Des 2026)

- **Gejala:** setelah login Satu DSI berhasil, WebView APK berhenti di `https://localhost/?auth_code=...&auth_state=...` dengan `net::ERR_CONNECTION_REFUSED`.
- **Akar masalah:** redirect HTTP 302 dari server ke origin lokal `https://localhost` diikuti Chromium WebView tanpa memanggil `shouldInterceptRequest` untuk hop redirect, sehingga tidak dilayani `WebViewLocalServer` Capacitor dan mencoba koneksi TCP sungguhan ke localhost (isu Capacitor Android #5818/#7367).
- **Perbaikan:** callback mobile Keycloak kini mengembalikan halaman HTML perantara 200 di origin server yang melakukan `window.location.replace()` (plus tautan fallback) ke `https://localhost/?auth_code=...`/`auth_error=...`; navigasi baru ini kembali melewati `WebViewLocalServer` sehingga berlaku untuk APK yang sudah terpasang tanpa rebuild. Konten halaman di-escape, memakai `Cache-Control: no-store`, `Referrer-Policy: no-referrer`, dan CSP ketat. Test fungsional mobile diperbarui + test error-page baru; total suite **313 test**.
- **Verifikasi:** `npm run typecheck`, `npm run lint`, `npm test` (313 lulus); build dideploy ke debug Sumopod; verifikasi perangkat Redmi 25062RN2DY (APK 5.1/versionCode 36 yang sudah terpasang) melalui endpoint error: halaman perantara server berhasil kembali ke `https://localhost/` dan aplikasi menampilkan modal error Satu DSI tanpa `ERR_CONNECTION_REFUSED`. Login sukses penuh tetap diuji pengguna dengan kredensial Satu DSI asli.

## Rancangan ulang visual & UX lintas web, PWA, APK Online, APK Offline (30 Des 2026)

- **Arah desain:** manifest pengiriman — netral dingin + satu warna aksi teal (`#F5F7F6/#FFFFFF/#1C2523/#0F766E` terang; `#101514/#18201E/#E8EEEC/#2DD4BF` gelap), sans sistem (serif dihapus), mono tabular untuk kode/angka, tanpa gradien/glass/glow/animasi otomatis. Laporan lengkap: `docs/ui-audit-v3.md`; token: `DESIGN.md`.
- **Satu sumber token:** `shared/design_tokens.ts` (re-export di `inertia/lib/design_tokens.ts`); `applyDesignTokens()` menyetel custom property CSS; AntD (`theme.ts`) membaca token yang sama. Tes `tests/unit/design_tokens.spec.ts` menjaga kontras ≥4,5:1, kelengkapan CSS var, dan larangan hex/serif/glass.
- **Field app (PWA/APK Online/APK Offline):** toggle tema di header setelah login, chip `Online/Offline`, status `Konflik` terpisah dari `Gagal` (UI-only), step banner 1/2/3 dipertegas, kartu aksi utama detail sticky di zona jempol, teks isi/input 16 px, target sentuh 44 px, glass/gradien/animasi panduan dihapus.
- **Web:** sidebar/auth/kartu permukaan datar; Pelacakan Barang (pill status, `Jumlah`, `Total Nilai`, filter responsif) dan Kode Label Karton (`.code-text`) dibersihkan dari inline style; label kategori status tidak lagi memakai warna aksi.
- **Native/PWA:** `ThemeBarPlugin` (Capacitor lokal, tanpa dependency baru) menyelaraskan ikon status bar/navigation bar; placeholder boot di `native/index.html`; `theme-color`/manifest memakai token; service worker `purchase-field-shell-v4`; versi APK **5.2 / versionCode 37**.
- **Verifikasi:** `npm run typecheck` lulus; `npm run lint` 0 error; `npm test` **317 test lulus**; `npm run build`, `build:native:offline`, `build:native:online` lulus; `field_flow.cjs` **138/138**; `online_mode.cjs` **11/11**; audit Playwright v3 (`tests/e2e/ui_audit_v3.cjs`, screenshot `docs/ui-audit-v3-screenshots/after/`) **0 overflow, 0 offender** pada 76 kombinasi halaman × viewport × tema. APK Online & Offline terbangun terpisah (5,6 MB, md5 `67a128d7…`, `14c50c40…`).
- **Belum diverifikasi di perangkat fisik:** `adb devices` kosong — install-over APK 5.1 tanpa uninstall, mode pesawat, status bar/safe-area nyata, keyboard/IME, kamera, Back Android fisik, TalkBack, sesi 401.

## Deploy Sumopod + install APK 5.2 di perangkat (31 Des 2026)

- **Deploy debug Sumopod:** working tree dideploy (`rsync` + `npm ci` + `codegen` + `npm run build` + restart `purchase-only.service`). Service `active`, login HTTPS `200`; `inertia_layout.edge` diselaraskan ke `theme-color #E7ECE9` lalu deploy ulang. Tanpa migrasi/schema/data.
- **Android Redmi 25062RN2DY:** `adb install -r` APK Online/Offline **5.2 / versionCode 37** di atas 5.1/36 tanpa uninstall; IndexedDB & Local Storage APK Offline tetap utuh sesudah update.
- **Mode pesawat:** kedua APK dibuka offline (`airplane_mode_on=1`) tanpa crash/error console; mode pesawat dimatikan → WiFi+LTE kembali → kedua APK dibuka ulang online tanpa error. Screenshot perangkat: `docs/ui-audit-v3-screenshots/apk-5.2-*.png`.
- **Belum diverifikasi di perangkat:** keyboard/IME, izin kamera, Back Android fisik, TalkBack, sesi 401, status bar/safe-area visual, sinkron draft/foto end-to-end.

## Iterasi palet & tipografi v3.1 (31 Des 2026)

- **Masukan:** dashboard live masih terasa slop pada palet & teks (putih di atas putih, `system-ui`/mono KPI, sidebar putih, pill teal untuk menu aktif, angka KPI kuning, tautan teal semua, breadcrumb ganda).
- **Perubahan:** palet kanvas sage `#E7ECE9` + permukaan `#FCFDFB` + tinta `#0E1A17` + aksi teal `#0B6E62` + sidebar/panel login tinta hijau `#10241F` (item aktif `#1C3E36`/mint `#7CEBDD`); gelap `#0B1513`/`#111E1B`/`#EAF3EF`/`#36D6C0`; status tone disesuaikan. Font stack sans eksplisit lintas OS (tanpa `system-ui`), isi 16 px, judul 26–30 px/700, label 14 px/600, KPI sans tabular 32 px. KPI dashboard jadi satu panel strip; border/radius dirapikan; warna nilai KPI selalu tinta; tautan sekunder tinta → hover teal; breadcrumb Beranda tunggal; token `darkItem*` untuk menu sidebar gelap.
- **Verifikasi:** typecheck/lint 0 error; `npm test` 317 lulus; build web+native lulus; E2E `field_flow` 138/138 & `online_mode` 11/11; audit Playwright v3 0 overflow/0 offender; deploy Sumopod `active` + login 200; APK **5.3/38** Online+Offline terpasang di Redmi 25062RN2DY via `adb install -r` (data Offline utuh, aplikasi terbuka tanpa crash); screenshot `docs/ui-audit-v3-screenshots/apk-5.3-*.png`. Detail: `docs/ui-audit-v3.md` §6, `DESIGN.md`.

## Sidebar desktop mengikuti gaya drawer mobile (31 Des 2026)

- Token sidebar diubah ke permukaan terang `#FCFDFB` dengan pill aktif `#D3ECE5` + teks/ikon teal `#0B6E62` (gelap `#111E1B`/`#12332D`/`#36D6C0`), `Menu` desktop memakai mode light seperti drawer, tanpa garis kiri; panel login ikut terang. Field app/APK tidak terdampak. Verifikasi: computed style light/dark sesuai, audit v3 0 overflow/0 offender, deploy Sumopod `active` + login 200.

## Warna aksi mint pastel (web + APK) & APK 5.4/39 (31 Des 2026)

- Token `action-*` baru (`#B4E1D4`/`#9FD8C8`/`#053B34`/`#86CBB9` terang; `#A8DCCF`/`#BCE6DC`/`#05211C`/`#7EC8B8` gelap) diterapkan ke tombol utama AntD web, `.field-button--primary` APK/PWA, dan badge nav; teks/ikon/tautan tetap memakai `--accent` gelap agar kontras terjaga. Computed style live & lokal terverifikasi mint pastel; tes 317 lulus; E2E 138/138 dan 11/11; deploy Sumopod `active` + login 200; APK **5.4/39** Online/Offline terpasang di Redmi 25062RN2DY, data Offline utuh, tanpa crash; screenshot `apk-5.4-*.png`.

## Pembersihan copy UI & APK 5.5/40 (31 Des 2026)

- Copy web dirapikan: wordmark sidebar tanpa subjudul; panel/login tanpa eyebrow, highlight marketing, helper redirect, footer redundant; seluruh description halaman & FormSection redundan dihapus; tautan `Buka ↗` dan ikon kartu KPI dihilangkan (kartu tetap clickable); hint KPI dipangkas.
- Field app/APK: hero lebih singkat, panduan 3 langkah hanya judul, kartu draft & banner offline ringkas, login tanpa helper/catatan token, autosave `Tersimpan otomatis.`, submit `Semua data lengkap.`. Label, error, aria, dan logika tetap.
- Verifikasi: typecheck, lint 0 error, 317 test, E2E 138/138 & 11/11, audit v3 0 overflow/0 offender, deploy Sumopod `active` + login 200, APK 5.5/40 terpasang di Redmi (data Offline utuh, tanpa crash); screenshot `apk-5.5-*.png`.

## Koreksi: field app/APK dipulihkan ke 5.1 & dipisahkan dari web (31 Des 2026)

- **Arahan pengguna:** APK Online/Offline punya optimasi alur kerja lapangan sendiri; jangan disamakan dengan website. APK dikembalikan penuh ke 5.1/36 dan field dipisahkan total dari web.
- **Rollback:** file `inertia/offline/*` (kecuali `main.tsx` import), `shared/visit_search.ts`, `offline-sw.js` (cache v3), `offline.webmanifest`, `offline.edge`, `native/index.html`, `MainActivity.java`, `build.gradle` (5.1/36) dikembalikan ke `HEAD`; `ThemeBarPlugin.java` dihapus; `docs/mobile-apk.md` kembali ke 5.1. Base CSS 5.1 disalin ke `inertia/offline/field_base.css` dan `offline/main.tsx` tidak lagi memakai `../css/app.css`, sehingga token/CSS web baru tidak menyentuh field app. Audit web v3 dibatasi ke halaman web.
- **Verifikasi:** typecheck/lint/test, build native offline/online, E2E `field_flow` 138/138 & `online_mode` 11/11 pada kode field 5.1; APK 5.1/36 dibangun ulang dan dipasang `adb install -r -d` tanpa menghapus data; screenshot `apk-5.1-restored-*.png`.

## Field app 5.1.1 — mint pastel + copy cleanup terpisah dari web (31 Des 2026)

- Palet mint pastel (terang `#E7ECE9`/`#FCFDFB`/`#0E1A17`, action `#B4E1D4`/`#9FD8C8`/`#053B34`; gelap `#0B1513`/`#111E1B`/`#EAF3EF`, action `#A8DCCF`/`#BCE6DC`/`#05211C`) diterapkan di CSS field sendiri (`field_base.css`, `glass.css`, `offline.css`, `capture.css`), bukan token web; layout/alur 5.1 tetap. Copy field diringkas tanpa menghapus frasa yang diuji E2E. `theme-color`/manifest `#E7ECE9`, SW `purchase-field-shell-v4`.
- Verifikasi: typecheck, lint 0 error, 317 test, build native, E2E 138/138 & 11/11, APK **5.1.1/37** terpasang Online+Offline di Redmi (data Offline utuh, tanpa crash), screenshot `apk-5.1.1-*.png`.

## Audit navigasi + smart tab bar APK Online/Offline (31 Des 2026)

- Navigasi bawah diubah ke floating pill smart tab bar (gaya field 5.1.2): Online `Beranda | Buat | Perangkat`, Offline `Beranda | Buat | Sinkron | Perangkat`. `Buat` = aksi utama pill mint pastel menuju `#/new`, disabled + keterangan bila master belum siap; badge Sinkron dipertahankan; hero tidak lagi menampilkan tombol Buat saat siap (CTA siapkan data tetap saat belum siap); empty state mengarah ke `Buat`; nav tetap tersembunyi di form/detail/editor.
- Verifikasi: typecheck/lint 0 error, 317 test, build native, E2E `field_flow` 138/138 (update 4 tab) & `online_mode` 11/11 (update 3 tab & jalur Buat via nav); APK **5.1.2/38** terpasang di Redmi (data Offline utuh, tanpa crash); screenshot `apk-5.1.2-*.png`; web tidak berubah.
