# Progress implementasi

**Status keseluruhan:** siap lanjut implementasi. **Belum** siap acceptance test atau production.

## Environment

| Item | Nilai |
|---|---|
| Repository | `C:\laragon\www\purchase-only-dev` |
| Remote | `github.com/itstaffsistprogrammingdsi-afk/purchase-only-dev` (belum di-push) |
| Database dev | `purchase_dev` (clone `dsi_purchase`) |
| Database test | `purchase_test` (clone `dsi_purchase`) |
| Database asal | tidak diubah; hanya dibaca |
| PostgreSQL | 18.6 lokal |

Database dev/test adalah clone terpisah. Aplikasi tidak pernah diarahkan ke database production.

## Milestone

| # | Milestone | Status |
|---|---|---|
| 1 | Scaffold AdonisJS 7 + React + PostgreSQL | Selesai |
| 2 | Audit schema read-only | Selesai, drift didokumentasikan |
| 3 | Migration Purchase-owned | Selesai di clone dev/test |
| 4 | Login user existing + scrypt | Selesai di test; login manual menunggu password dev |
| 5 | Storage attachment | Belum (menunggu path/bucket) |
| 6 | Implementasi MVP + test plan | Sebagian |
| 7 | Deployment config | Belum (menunggu keputusan pemilik infra) |

## Yang sudah diimplementasikan

- Login/logout dengan `users` existing, session terpisah (`purchase-session`), pesan gagal generik.
- Hash scrypt dikunci ke `n=16384,r=8,p=1`; test membuktikan seluruh hash user existing tidak butuh rehash.
- Model Purchase canonical dan compatibility, model read-only untuk master dan Gudang.
- Policy server-side: purchase, purchase request, master-data request, reconciliation.
- Audit event generik `purchase_audit_events`.
- Warehouse read repository: receipt, finished storage, component storage (read-only).
- Master-data request: create/list/show/approve/reject/fulfill, validasi `resolved_master_id` ke tabel yang benar.
- Purchase batch: transaksi `purchase_batches` + `purchases` dengan ID sama, mirror field, conflict 409.
- Purchase request: draft, update, submit, approve, reject, cancel, fulfillable items, scope branch staff.
- Error handler JSON untuk `/api/*`.

## Test

`npm test` → **51 test lulus** (unit, integration, functional). Gate `typecheck`, `lint`, `build` juga lulus.

Test bridge membuktikan:

- `purchase_batches.id = purchases.id`
- detail resolve melalui `purchase_id` dan `supplier_purchase_id`
- marking code resolve ke `marking_code_details.purchase_detail_id`
- row `purchases` kedua untuk ID yang sama ditolak

## Temuan schema penting

1. Database memiliki migration `1783400000000`–`1783600000000` yang tidak ada di repo Gudang: `workflow_status`, `reviewed_at`, `approved_at`, `purchasing_audit_logs`, `purchasing_capture_*`.
2. `purchase_payments.method` adalah `text` tanpa CHECK; enum `cash/bank_transfer/credit/other` harus divalidasi aplikasi.
3. Enum TypeScript Gudang memakai `alipay`, bukan `other`; aplikasi ini memakai `other` sesuai keputusan.
4. Seluruh 38 `purchase_details` existing memiliki `supplier_purchase_id` NULL (legacy).
5. `purchases.batch_number` unik; mirror wajib unik.
6. `inbound_items` tidak memiliki unique constraint per detail; duplicate inbound tidak dicegah DB.

## Ruling yang diambil

- Destination wajib lengkap sebelum finalisasi, agar detail tidak terlihat prematur oleh inbound Gudang.
- Finalisasi harus mengisi `status` dan `workflow_status` agar konsisten dengan schema aktual.
- `resolved_master_id` divalidasi di service, bukan polymorphic FK.
- Exception rekonsiliasi memakai FK `ON DELETE CASCADE` ke `purchase_details` agar tidak memblokir operasi existing.
- API error memakai JSON; browser tetap memakai halaman Inertia.

## Belum selesai

- Supplier Purchase, detail, finalisasi, BOM snapshot, destination, PR allocation.
- Marking code, invoice, payment, attachment.
- Reconciliation run/exception dan UI.
- Legacy read-only (mekanisme cutover belum diputuskan).
- Storage path/bucket dan batas 10×10 MB pada environment nyata.
- Login manual dengan password user dev.
- Deployment: domain, port, SSL, process manager, health check.

## Gate berikutnya

1. Password salah satu user dev untuk uji login manual.
2. Path storage attachment dev.
3. Implementasi Supplier Purchase + finalisasi + BOM.
4. Rekonsiliasi harian.
5. Acceptance test.
