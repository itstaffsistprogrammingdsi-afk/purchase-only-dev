# CI database bootstrap

`database/ci/schema.sql` adalah snapshot schema-only dari clone database shared
yang dipakai test suite. File ini **hanya untuk CI**; jangan menjalankannya pada
database development, staging, atau production.

`database/ci/seed.sql` berisi fixture minimal yang dibutuhkan test: satu user,
gudang, divisi, supplier, kategori, satuan, produk, dan purchase batch.

Alur CI ada di `.github/workflows/checks.yml`:

1. jalankan service PostgreSQL 18;
2. muat `schema.sql`;
3. muat `seed.sql`;
4. jalankan typecheck, lint, test, dan build.

Perbarui `schema.sql` hanya setelah schema shared berubah dan sudah diverifikasi
pada clone terpisah.
