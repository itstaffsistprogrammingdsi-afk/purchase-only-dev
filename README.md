# Purchase App

Aplikasi Purchase terpisah berbasis AdonisJS 7, PostgreSQL, Inertia React, React Query, dan Ant Design. Fase 1 menggunakan schema PostgreSQL bersama Sistem Gudang, tetapi Purchase App tidak menulis tabel Gudang atau master data existing, kecuali supplier baru yang ditambahkan langsung dari form pembelian.

## Status

Aplikasi Purchase untuk mengelola purchase request, batch, pembelian supplier, master data, marking code, tracking, rekonsiliasi, audit, dan pembelian lapangan offline (PWA/APK). **Penjelasan aturan bisnis per fitur ada di [`docs/business-logic.md`](docs/business-logic.md).** Belum siap acceptance test atau production; database development/staging anonim, account uji, dan storage produksi masih menunggu penyediaan environment.

Instance debug HTTPS sudah berjalan di `https://purchase-only.103-42-244-197.sslip.io` memakai database seed CI. Ini bukan production dan tidak memakai data `dsi_purchase`. Detail operasional ada di `docs/deployment-sumopod.md`. Ringkasan pekerjaan dan langkah lanjutan ada di `docs/handoff-2026-12-14-offline-purchasing.md`.

## Pengembangan

Gunakan Node.js 24 atau lebih baru dan `npm ci`. Isi `.env` dari `.env.example` dengan **database development**; jangan gunakan credential production. Jalankan `npm run dev`. Sebelum merge jalankan `npm run typecheck`, `npm run lint`, `npm test`, dan `npm run build`.

Unduh PDF marking code memakai Chromium Playwright. Di environment baru jalankan `node node_modules/playwright/cli.js install chromium` sebelum menguji unduhan PDF.

Foto bukti pergerakan pembelian disimpan di `UPLOAD_PATH` (default `storage/uploads`) dan disajikan lewat endpoint terautentikasi `/api/images/:id/file`. Jangan menyimpan bukti di `public/`; `/uploads` hanya dipertahankan untuk foto produk lama. Di production gunakan volume persisten yang dapat dibaca aplikasi.

**Jangan jalankan** `migration:fresh`, `migration:refresh`, migration baseline Gudang, atau test database terhadap database shared production. Repository ini tidak memiliki migration pembuat `users` atau tabel existing; migration baru nantinya hanya untuk tabel Purchase-owned dan harus direview terhadap clone schema existing terlebih dahulu.

## Database test

Test memakai `purchase_test` di PostgreSQL lokal port **5433**, dengan kredensial dari `.env.test`. Satu perintah menyiapkan container dan memuat schema + seed CI:

```bash
npm run test:db:up     # start container + rebuild purchase_test
npm test
npm run test:db:down   # hentikan container (data dev tetap tersimpan)
```

`npm run test:db:up` bersifat destruktif untuk `purchase_test` saja; script menolak database lain. Schema/seed yang dipakai sama dengan CI (`database/ci/`).

## Pembelian lapangan (offline)

Mode lapangan tersedia dari tab **Lapangan** di halaman **Pembelian**, dan route `/purchasing/offline` untuk `superadmin` dan `procurement`. Panduan pengguna versi mobile ada di [`docs/manual-pembelian-offline-mobile.md`](docs/manual-pembelian-offline-mobile.md) (PDF: [`docs/manual-pembelian-offline-mobile.pdf`](docs/manual-pembelian-offline-mobile.pdf)). Tersedia form kunjungan/batch/supplier, editor item, dimensi mm, dan foto enam sisi; draft disimpan di perangkat.

- Buka halaman saat online, lalu tekan **Siapkan mode offline** untuk mengunduh master data ke perangkat.
- Master dan draft disimpan di IndexedDB `purchase-field-v1`; API bootstrap ada di `GET /api/purchasing/capture/bootstrap`.
- Service worker hanya didaftarkan pada build production/HTTPS, supaya cache tidak mengganggu HMR. Untuk menguji mode offline, jalankan `npm run build`, lalu server production dan buka halaman sekali saat online.
- Shell dan aset di-cache oleh `public/offline-sw.js`; respons `/api/*` tidak pernah di-cache.
- Foto bersifat kondisional dan tidak memblokir submit. Batas awal: 6 foto/item dan 60 item/kunjungan.
- Foto item disimpan lokal di IndexedDB lalu diunggah ke server saat **Sinkronkan draft**. File disimpan di `UPLOAD_PATH` privat dan disajikan lewat endpoint terautentikasi.
- Di halaman Pembelian, tab **Lapangan** membaca draft dari IndexedDB di browser yang sama. Setelah sync, buka kunjungan dan tekan **Selesaikan di lapangan**. Produk existing langsung menjadi pembelian final; produk baru masuk `pending_review` dan dilanjutkan otomatis setelah reviewer membuat produk di panel Master Data. Foto lapangan tampil di tab **Foto lapangan** pada detail pembelian.

## Mode data development

Database lokal bisa berisi data development, salinan produksi, atau data dummy.
Semua mode memakai PostgreSQL lokal yang sama; `use.sh` hanya mengubah
`DB_DATABASE` di `.env`, lalu server dev perlu direstart.

```bash
# data development yang sudah ada (default)
./tunneling/use.sh dev

# salinan data produksi (sekali saja atau saat mau refresh)
./tunneling/pull-real.sh
./tunneling/use.sh real

# data dummy dari schema + seed CI
./tunneling/reset-dummy.sh --yes   # sekali saja atau saat mau reset
./tunneling/use.sh dummy

# cek mode aktif dan jumlah data
./tunneling/use.sh status
```

Setelah mengganti mode, hentikan `npm run dev` lalu jalankan ulang. Mode `real`
memakai salinan lokal `purchase_real`, bukan koneksi langsung ke produksi.
`pull-real.sh` hanya membaca database produksi lewat SSH; jangan mengarahkan
aplikasi langsung ke database produksi.

Tunnel SSH hanya untuk inspeksi manual, bukan untuk aplikasi:

```bash
./tunneling/tunnel.sh up
./tunneling/tunnel.sh query "select count(*) from purchases"
./tunneling/tunnel.sh down
```

Panduan lengkap, prasyarat, dan troubleshooting ada di `tunneling/README.md`.
Dump dan backup `.env` diabaikan git; data real tetap mengandung data
user/supplier, jadi jangan di-commit atau dibagikan.

## Kontrak

- `purchase_batches.id = purchases.id`
- `purchase_details.purchase_id = purchases.id`
- `purchase_details.supplier_purchase_id = supplier_purchases.id`
- `marking_codes.purchase_id = purchases.id`
- `purchase_detail_movements` dan foto bukti pergerakan ditulis oleh Purchase App; `locations` tetap read-only.
- Destination harus lengkap sebelum finalisasi agar detail tidak terlihat prematur pada inbound Gudang.
- Purchase legacy read-only adalah gate cutover; mekanisme pembekuannya belum ditentukan.

Dokumen desain ada di repository existing, `docs/purchase-build/`.
