# Purchase App

Aplikasi Purchase terpisah berbasis AdonisJS 7, PostgreSQL, Inertia React, React Query, dan Ant Design. Fase 1 menggunakan schema PostgreSQL bersama Sistem Gudang, tetapi Purchase App tidak menulis tabel Gudang atau master data existing.

## Status

Scaffold awal. Belum siap acceptance test atau production. Database development/staging anonim, account uji, dan storage masih menunggu penyediaan environment.

## Pengembangan

Gunakan Node.js 24 atau lebih baru dan `npm ci`. Isi `.env` dari `.env.example` dengan **database development**; jangan gunakan credential production. Jalankan `npm run dev`. Sebelum merge jalankan `npm run typecheck`, `npm run lint`, `npm test`, dan `npm run build`.

Unduh PDF marking code memakai Chromium Playwright. Di environment baru jalankan `node node_modules/playwright/cli.js install chromium` sebelum menguji unduhan PDF.

**Jangan jalankan** `migration:fresh`, `migration:refresh`, migration baseline Gudang, atau test database terhadap database shared production. Repository ini tidak memiliki migration pembuat `users` atau tabel existing; migration baru nantinya hanya untuk tabel Purchase-owned dan harus direview terhadap clone schema existing terlebih dahulu.

## Kontrak

- `purchase_batches.id = purchases.id`
- `purchase_details.purchase_id = purchases.id`
- `purchase_details.supplier_purchase_id = supplier_purchases.id`
- `marking_codes.purchase_id = purchases.id`
- Destination harus lengkap sebelum finalisasi agar detail tidak terlihat prematur pada inbound Gudang.
- Purchase legacy read-only adalah gate cutover; mekanisme pembekuannya belum ditentukan.

Dokumen desain ada di repository existing, `docs/purchase-build/`.
