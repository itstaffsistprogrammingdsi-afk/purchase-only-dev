# Marking Code Create Flow — Design

## Intent

The Marking Code page currently only reads existing codes. This change adds the
write flow so procurement can create marking codes from finalized supplier
purchases, matching the legacy `dsi-purchase-main` behaviour, while keeping the
new application's UI and permission patterns.

## Goals

- Create a marking code from one supplier purchase and one or more of its details.
- Match the legacy code format and numbering: `CITY/BATCH/LUMINA/DDMMYYYY/METHOD/NNN`.
- Daily running number per purchase date in Asia/Jakarta.
- Compute total CBM from the selected details; never trust a client override.
- Keep a per-purchase / global history with PDF download and delete actions.
- Record create and delete actions in `purchase_audit_events`.

## Non-goals

- No schema migration.
- No changes to purchase, supplier-purchase, inbound, or reconciliation flows.
- No separate generator page; the existing `/marking-codes` page keeps its global history.
- Legacy details without `supplier_purchase_id` are not offered for creation. The
  current dev/test clones contain 38 such details and no linked details, so the
  generator only lists details created through the supplier-purchase flow until
  the legacy rows are bridged.

## Constraints

- `marking_codes.code` is unique and `(purchase_date, running_number)` is unique.
- `marking_code_daily_counters` is the concurrency-safe sequence source.
- All selected details must belong to the same supplier and the same supplier purchase.
- Purchase batch number is required; it comes from `purchase_batches` via the detail's `purchase_id`.
- Only `superadmin` and `procurement` may use the flow (`manageMarkingCode`).
- PDF uses the same stack as the legacy app: Edge template + `qrcode` + Playwright.
  Chromium must be installed with `npx playwright install chromium`.

## Approaches Considered

1. **Integrated generator drawer on the existing page (chosen).** Keeps the
   global history, follows the new app's Drawer/FormSection/DataTable patterns,
   and adds creation without duplicating a page.
2. **Separate split generator page like the legacy app.** Faithful to the old
   layout, but duplicates history and breaks the current page's navigation and
   responsive patterns.
3. **API-only first, UI later.** Faster backend delivery, but does not satisfy
   the requested menu capability now.

## Design

### Backend

- `app/services/marking_code_service.ts`
  - city codes `GZ`, `YW`; shipment methods `AIR`, `SEA`; timezone `Asia/Jakarta`.
  - `sanitizePurchaseBatch`, `markingCodePurchaseDate`, `formatMarkingCode`.
  - `nextDailyMarkingCodeNumber` uses an atomic upsert on
    `marking_code_daily_counters`.
- `app/validators/marking_code.ts`
  - `cityCode`, `shipmentMethod`, `purchaseDetailIds` (min 1), optional `cartonQty`.
- `app/controllers/marking_codes_controller.ts`
  - `index`: existing list, plus optional filters by supplier purchase / purchase.
  - `purchaseOptions`: finalized supplier purchases that have details, with
    supplier and batch, searchable and capped.
  - `purchaseDetails`: details of one supplier purchase, with product and supplier.
  - `store`: transaction that validates the selection, derives the batch and
    purchase date, allocates the daily number, writes the header and detail
    snapshots, and records an audit event.
  - `download`: loads the code, increments `download_count`, renders the PDF.
  - `destroy`: deletes the code (details cascade) and records an audit event.
- Routes under `/api/marking-codes`: `purchase-options`,
  `purchase-options/:id/details`, `store`, `:id/download`, `:id`.
- PDF template `resources/views/pdf/marking_code.edge`, adapted from the legacy
  template to the new model relations.

### Frontend

- `/marking-codes` keeps the current table/card history.
- Header action **Buat marking code** opens a Drawer:
  - supplier purchase select with debounced search,
  - detail table with row selection (one supplier only),
  - generator form: city code, shipment method, carton quantity,
  - live code preview, totals (items, CBM, carton), Save.
- History gains **PDF** and **Hapus** actions with confirmation.
- After create/delete, invalidate the marking-code and purchase-detail queries.

### Tests

- Unit: code formatting, batch sanitisation, purchase-date timezone.
- Functional: create success, mixed supplier rejection, missing detail rejection,
  permission denial, delete, purchase options.
- PDF: assert the download endpoint returns `application/pdf` and increments the
  counter when a browser is available.

## Open Items

- None blocking. Browser installation is an environment prerequisite, documented
  in the implementation notes.
