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

## Test

`npm test` → **157 test lulus** (unit, integration, functional). Gate `typecheck`, `lint`, `build` juga lulus. Build tidak lagi memberi peringatan chunk >500 kB. Database test disiapkan dengan `npm run test:db:up` (purchase_test di port 5433).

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
