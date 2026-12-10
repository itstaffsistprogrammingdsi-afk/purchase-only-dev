# Audit schema development/staging — menunggu database

**Status:** Belum diverifikasi terhadap PostgreSQL aktif. Referensi di bawah berasal dari dokumen desain dan file migration `dsi-purchase-main`, bukan hasil inspeksi database. Jangan jalankan migration Purchase-owned sebelum audit dan backup clone selesai.

## Prasyarat

- Restore backup anonim ke database development/staging **terpisah**; catat identitas backup dan migration history.
- Konfirmasi koneksi bukan production, bukan PostgreSQL superuser, dan tidak memakai storage production.
- Cek status migration dari aplikasi existing pada clone; **jangan** jalankan migration baseline dari repository Purchase ini.

## Hal yang harus dibuktikan

1. Tabel Purchase: `users`, `products`, `suppliers`, `purchase_requests`, `purchase_request_items`, `purchases`, `purchase_batches`, `supplier_purchases`, `purchase_details`, `purchase_detail_components`, `marking_codes`, `marking_code_details`, `purchase_invoices`, `purchase_invoice_details`, `purchase_payments`, `supplier_purchase_attachments`.
2. Tabel read-only Gudang: `inbounds`, `inbound_items`, `inbound_component_receipts`, `stock_units`, `component_stock_lots` dan relasi storage yang benar-benar dipakai.
3. UUID `purchase_batches.id` dan `purchases.id`; FK `supplier_purchases.purchase_batch_id`, `purchase_details.purchase_id`, `purchase_details.supplier_purchase_id`, `marking_codes.purchase_id`, `marking_code_details.purchase_detail_id`, termasuk indeks dan unique constraint terkait.
4. `users.id` UUID, `users.username`, `users.password`, `users.role`, dan konfigurasi verifier scrypt; typo schema `purchase_request_items.fullfilled_by_purchase_detail_id` dipertahankan.
5. Enum payment aktif harus `cash`, `bank_transfer`, `credit`, `other`; tidak mengirim `alipay`.
6. Kolom receipt dan storage aktif termasuk `inbound_items.received_qty`, `stock_units.stored_at`, `inbound_component_receipts.good_qty`, `component_stock_lots.initial_quantity` dan `stored_at`. Periksa perbedaan dari migration source dan catat keputusan.

## Query inspeksi read-only

Jalankan hanya pada clone development/staging yang sudah dipastikan aman:

```sql
SELECT table_name, column_name, data_type, udt_name, is_nullable
FROM information_schema.columns
WHERE table_schema = 'public'
  AND table_name IN (
    'users', 'purchase_batches', 'purchases', 'supplier_purchases',
    'purchase_details', 'purchase_request_items', 'marking_codes',
    'marking_code_details', 'purchase_payments', 'inbound_items',
    'stock_units', 'inbound_component_receipts', 'component_stock_lots'
  )
ORDER BY table_name, ordinal_position;

SELECT conrelid::regclass AS table_name, conname, contype,
       pg_get_constraintdef(oid) AS definition
FROM pg_constraint
WHERE connamespace = 'public'::regnamespace
  AND conrelid::regclass::text IN (
    'purchase_batches', 'purchases', 'supplier_purchases',
    'purchase_details', 'marking_codes', 'marking_code_details',
    'purchase_payments'
  )
ORDER BY table_name, conname;

SELECT tablename, indexname, indexdef
FROM pg_indexes
WHERE schemaname = 'public'
  AND tablename IN (
    'purchase_batches', 'purchases', 'supplier_purchases',
    'purchase_details', 'marking_codes', 'marking_code_details',
    'purchase_payments'
  )
ORDER BY tablename, indexname;
```

## Gate sebelum tahap migration

- [ ] Backup dev/staging diterima dan identitasnya dicatat.
- [ ] Schema aktif dan migration status diperiksa.
- [ ] Seluruh deviasi kolom, enum, FK, dan index yang dipakai bridge dicatat/disetujui.
- [ ] Contract test bridge dibuat dan lulus pada fixture terisolasi.
- [ ] Baru kemudian review migration additive Purchase-owned.
