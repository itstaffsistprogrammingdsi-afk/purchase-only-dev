# Audit schema — hasil verifikasi

**Status:** Terverifikasi read-only pada clone `purchase_dev` (salinan `dsi_purchase`), 2026-12-10.
**Sumber:** `CREATE DATABASE purchase_dev TEMPLATE dsi_purchase` — database asli tidak diubah.
**Versi:** PostgreSQL 18.6. Ukuran clone 14 MB, 65 tabel, 70 migration existing.

## 1. Drift yang harus diketahui

Database memiliki migration yang **tidak ada** di repo `dsi-purchase-main`:

| Migration di DB | Dampak |
|---|---|
| `1783400000000_add_purchasing_workflow_boundary` | `supplier_purchases.workflow_status` (draft/reviewed/approved/finalized/cancelled), `reviewed_at`, `approved_at`, tabel `purchasing_audit_logs` |
| `1783500000000_create_purchasing_capture_tables` | tabel `purchasing_capture_*` |
| `1783600000000_expand_purchasing_capture_data` | perluasan capture |

Konsekuensi:

- Dokumen `02-data-model-and-compatibility.md` belum mencakup `workflow_status`. Saat finalisasi, Purchase App harus menjaga **`status`** (dipakai Gudang) dan juga mengisi **`workflow_status`** agar konsisten dengan constraint NOT NULL.
- `node ace migration:status` menandai seluruh 70 migration existing sebagai `corrupt` karena file-nya tidak ada di repo ini. Ini normal untuk repo terpisah; **jangan** menjalankan `migration:fresh`/`refresh` dan jangan menyalin migration baseline.
- `purchasing_audit_logs` hanya mencakup `supplier_purchase_id` (NOT NULL). Audit lintas resource tetap perlu tabel Purchase-owned sendiri.

## 2. Enum dan constraint aktual

| Hal | Temuan |
|---|---|
| `purchase_payments.method` | `text`, **tanpa CHECK constraint**. Enum `cash/bank_transfer/credit/other` harus divalidasi di aplikasi. `alipay` akan diterima DB, jadi larangan `alipay` wajib di validator. |
| `purchase_invoices.type` | CHECK `proforma_invoice`, `purchase_invoice`, `internal` |
| `supplier_purchases.status` | CHECK `draft`, `finalized`, `cancelled` |
| `supplier_purchases.workflow_status` | CHECK `draft`, `reviewed`, `approved`, `finalized`, `cancelled` |
| `purchase_requests.status` | CHECK `draft`, `submitted`, `approved`, `rejected`, `fulfilled`, `cancelled` |
| `purchase_batches.purchase_type` | CHECK `import`, `local` (kolom `text`, bukan enum) |
| `purchases.batch_number` | **UNIQUE**; `purchases.purchase_number` UNIQUE |
| `marking_codes` | UNIQUE `code`; UNIQUE `(purchase_date, running_number)` |
| `marking_code_details` | UNIQUE `(marking_code_id, purchase_detail_id)`; FK detail `ON DELETE CASCADE` |
| `inbound_items` | **tidak ada** unique pada `purchase_detail_id` → duplicate inbound tidak dicegah DB |
| `stock_units` | `stored_at` nullable; CHECK `status` dan `condition_status` |

## 3. Bridge aktual

| Invariant | Status data |
|---|---|
| `purchase_batches.id = purchases.id` | 1 batch, cocok dengan 1 row `purchases` |
| `purchases` legacy tanpa batch | 4 row (`DEV-PUR-0001..0004`) |
| `purchase_details.purchase_id` | 38/38 terisi |
| `purchase_details.supplier_purchase_id` | **0/38 terisi** — seluruh detail adalah data legacy |
| `marking_codes` | 0 row |
| `purchase_detail_components` | 0 row |
| Over-receipt saat ini | 0 |

Artinya bridge **belum pernah diuji terhadap data canonical baru**. Fixture wajib dibuat sendiri.

## 4. Identity

- `users.id` UUID, `users.username` unik, `users.role` text.
- Hash: prefix `$scrypt$n=16...`, panjang 133 → format scrypt Adonis.
- 6 user: `superadmin`, `procurement`, `branchstaff`, `mainspv`, `mainstaff`, `cogs` dengan role sesuai matrix.
- Login nyata belum diuji; password user dev tidak diketahui.

## 5. Tabel Purchase-owned yang belum ada

- `purchase_master_data_requests`
- `purchase_reconciliation_runs`
- `purchase_reconciliation_exceptions`
- audit event generik (di luar `purchasing_audit_logs`)

## 6. Gate

- [x] Clone development terpisah (`purchase_dev`, `purchase_test`).
- [x] Schema, constraint, index, dan data bridge diperiksa.
- [x] Drift didokumentasikan.
- [ ] Migration Purchase-owned direview dan dijalankan pada clone.
- [ ] Contract test bridge lulus.
- [ ] Login nyata dengan user existing diuji (butuh password dev).
