# CI database bootstrap

`database/ci/schema.sql` adalah snapshot schema-only dari clone database shared
yang dipakai test suite. File ini **hanya untuk CI/test**; jangan menjalankannya
pada database development, staging, atau production.

`database/ci/seed.sql` berisi fixture minimal yang dibutuhkan test: satu user,
gudang, divisi, supplier, kategori, satuan, produk, dan purchase batch.

## Lokal

Test lokal memakai `purchase_test` di PostgreSQL port **5433** dan kredensial
`.env.test`.

```bash
npm run test:db:up     # container + rebuild purchase_test dari schema/seed
npm test
npm run test:db:down
```

`database/ci/test-db.sh` menjalankan container `purchase-only-dev-db`
(membuatnya bila belum ada) lalu memanggil `database/ci/bootstrap.sh`.
`bootstrap.sh` menghapus dan membuat ulang `purchase_test`, memuat
`schema.sql`, lalu `seed.sql`. Script menolak nama database selain
`purchase_test`.

## CI

Alur CI ada di `.github/workflows/checks.yml` dan memakai nama database, user,
password, serta port yang sama dengan lokal:

1. jalankan service PostgreSQL 18 pada port 5433;
2. muat `schema.sql`;
3. muat `seed.sql`;
4. jalankan typecheck, lint, test, dan build.

Perbarui `schema.sql` hanya setelah schema shared berubah dan sudah diverifikasi
pada clone terpisah.
