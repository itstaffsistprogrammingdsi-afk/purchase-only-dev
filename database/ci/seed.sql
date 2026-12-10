-- Minimal fixture for CI only. Never load this into development or production.
-- Kept intentionally small so tests can create and clean up their own records.

INSERT INTO public.users (id, full_name, username, password, role, created_at)
VALUES (
  '00000000-0000-4000-8000-000000000001',
  'CI Superadmin',
  'ci-superadmin',
  '$scrypt$n=16384,r=8,p=1$gzUNZ5XmxVryPvf0Rx2WYA$lEDr3nLb0hynfcow37rM/q+bGVhdFmDgjinNIeZo0ygEuo9QMSXWGNTMlzOIC6b4invYQtJFNXdEnEzJA0Pv4Q',
  'superadmin',
  now()
)
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.product_categories (id, name, description, code, created_at)
VALUES (
  '00000000-0000-4000-8000-000000000010',
  'CI Category',
  'Fixture kategori untuk test',
  'CI-CAT',
  now()
)
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.product_units (id, name, description, created_at)
VALUES (
  '00000000-0000-4000-8000-000000000011',
  'Pcs',
  'Fixture satuan untuk test',
  now()
)
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.warehouses (id, name, description, code, type, location, created_at)
VALUES (
  '00000000-0000-4000-8000-000000000002',
  'CI Main Warehouse',
  'Fixture gudang untuk test',
  'CI-WH',
  'main',
  'Jakarta',
  now()
)
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.divisions (id, name, description, code, created_at)
VALUES (
  '00000000-0000-4000-8000-000000000003',
  'CI Division',
  'Fixture divisi untuk test',
  'CI-DIV',
  now()
)
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.suppliers (id, name, description, address, city, currency, code, created_at)
VALUES (
  '00000000-0000-4000-8000-000000000004',
  'CI Supplier',
  'Fixture supplier untuk test',
  'Jl. Test No. 1',
  'Jakarta',
  'IDR',
  'CI-SUP',
  now()
)
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.products (id, name, code, trade_name, description, category_id, unit_id, cbm_per_unit, created_at)
VALUES (
  '00000000-0000-4000-8000-000000000005',
  'CI Product',
  'CI-PROD',
  'CI Product Trade',
  'Fixture produk untuk test',
  '00000000-0000-4000-8000-000000000010',
  '00000000-0000-4000-8000-000000000011',
  0.001,
  now()
)
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.purchase_batches (id, batch_number, purchase_type, country, target_cbm, grand_total_cbm, created_at)
VALUES (
  '00000000-0000-4000-8000-000000000006',
  'CI-BATCH',
  'local',
  NULL,
  0,
  0,
  now()
)
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.purchases (id, purchase_number, purchase_type, batch_number, target_cbm, grand_total_cbm, created_at)
VALUES (
  '00000000-0000-4000-8000-000000000006',
  'BATCH/CI-BATCH',
  'local',
  'CI-BATCH',
  0,
  0,
  now()
)
ON CONFLICT (id) DO NOTHING;
