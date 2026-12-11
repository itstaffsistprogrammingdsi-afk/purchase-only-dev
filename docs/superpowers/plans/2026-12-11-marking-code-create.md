# Marking Code Create Flow Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add the full marking-code write flow (create, history, PDF/QR download, delete) to the Purchase app, matching the legacy `dsi-purchase-main` behaviour.

**Architecture:** A service owns code formatting, daily numbering, creation, download bookkeeping, and deletion. Thin controllers expose routes used by a self-contained React drawer on the existing `/marking-codes` page. PDFs are rendered from an Edge template through Playwright, with QR data from `qrcode`.

**Tech Stack:** AdonisJS 7, Lucid/PostgreSQL, VineJS, Inertia + React + Ant Design, TanStack Query, Edge, Playwright, qrcode.

**Spec:** `docs/superpowers/specs/2026-12-11-marking-code-create-design.md`

## Global Constraints

- Code format: `CITY/BATCH/LUMINA/DDMMYYYY/METHOD/NNN`, city `GZ|YW`, method `AIR|SEA`, running number padded to 3.
- Purchase date is the supplier purchase `createdAt` converted to `Asia/Jakarta`, start of day.
- Running numbers come only from `marking_code_daily_counters` (atomic upsert).
- Selected details must share one supplier and one supplier purchase.
- CBM is summed from `purchase_details.total_cbm`; client totals are ignored.
- Permissions use `PurchasePolicy.manageMarkingCode` (`superadmin`, `procurement`).
- No schema changes.
- API errors are JSON (handled globally for `/api/*`).

## Review Focus

1. Two requests create a code for the same purchase date at the same time → both get distinct running numbers and distinct codes.
2. A selection mixes suppliers or supplier purchases → the whole request is rejected, with no header/detail rows written.
3. A code is created for a batch already used that day with another method → the counter still increments and the unique code/date constraints hold.
4. The PDF browser is missing or fails to launch → the download returns a clear JSON API error, not an HTML stack trace.
5. Deleting an unknown or already-deleted code → 404, no audit row, no partial delete.

---

### Task 1: Code formatting helpers

**Files:**
- Create: `app/services/marking_code_service.ts`
- Create: `tests/unit/marking_code_service.spec.ts`

**Interfaces:**
- Produces: `MARKING_CODE_CITY_CODES`, `MARKING_CODE_SHIPMENT_METHODS`, `MARKING_CODE_TIMEZONE`, types `MarkingCodeCityCode` / `MarkingCodeShipmentMethod`, `sanitizePurchaseBatch(batchNumber: string): string`, `markingCodePurchaseDate(createdAt: DateTime): DateTime`, `formatMarkingCode(input: { cityCode, purchaseBatch, purchaseDate, shipmentMethod, runningNumber }): string`.

- [ ] **Step 1: Write the failing unit test**

```ts
import { test } from '@japa/runner'
import { DateTime } from 'luxon'
import {
  formatMarkingCode,
  markingCodePurchaseDate,
  sanitizePurchaseBatch,
} from '#services/marking_code_service'

test.group('Marking code formatting', () => {
  test('sanitises slashes and surrounding spaces from the batch', ({ assert }) => {
    assert.equal(sanitizePurchaseBatch('  CI/BATCH  '), 'CI-BATCH')
  })

  test('formats the legacy code shape with a padded running number', ({ assert }) => {
    const code = formatMarkingCode({
      cityCode: 'GZ',
      purchaseBatch: 'CI/BATCH',
      purchaseDate: DateTime.fromISO('2026-12-11T10:00:00', { zone: 'Asia/Jakarta' }),
      shipmentMethod: 'SEA',
      runningNumber: 7,
    })
    assert.equal(code, 'GZ/CI-BATCH/LUMINA/11122026/SEA/007')
  })

  test('uses the Jakarta calendar day for the purchase date', ({ assert }) => {
    const date = markingCodePurchaseDate(DateTime.fromISO('2026-12-11T23:30:00Z'))
    assert.equal(date.toISODate(), '2026-12-12')
    assert.equal(date.hour, 0)
  })
})
```

- [ ] **Step 2: Run it and confirm it fails**

Run: `node ace test unit --files tests/unit/marking_code_service.spec.ts`
Expected: FAIL because `#services/marking_code_service` does not exist.

- [ ] **Step 3: Implement the helpers**

Create `app/services/marking_code_service.ts` with the constants and functions above, mirroring:

```ts
export function sanitizePurchaseBatch(batchNumber: string) {
  return batchNumber.trim().replaceAll('/', '-')
}

export function markingCodePurchaseDate(createdAt: DateTime) {
  return createdAt.setZone(MARKING_CODE_TIMEZONE).startOf('day')
}

export function formatMarkingCode({ cityCode, purchaseBatch, purchaseDate, shipmentMethod, runningNumber }: FormatMarkingCodeInput) {
  return [
    cityCode,
    sanitizePurchaseBatch(purchaseBatch),
    'LUMINA',
    purchaseDate.toFormat('ddLLyyyy'),
    shipmentMethod,
    String(runningNumber).padStart(3, '0'),
  ].join('/')
}
```

- [ ] **Step 4: Run the test and confirm it passes**

Run: `node ace test unit --files tests/unit/marking_code_service.spec.ts`
Expected: PASS (3 tests).

- [ ] **Step 5: Commit**

```bash
git add app/services/marking_code_service.ts tests/unit/marking_code_service.spec.ts
git commit -m "feat: add marking code formatting helpers"
```

---

### Task 2: Create endpoint, validator, and service

**Files:**
- Create: `app/validators/marking_code.ts`
- Modify: `app/services/marking_code_service.ts`
- Modify: `app/controllers/marking_codes_controller.ts`
- Modify: `start/routes.ts`
- Create: `tests/functional/marking_codes.spec.ts`

**Interfaces:**
- Consumes: helpers from Task 1.
- Produces: `MarkingCodeError` with `status: number`; `nextDailyMarkingCodeNumber(purchaseDate: DateTime, trx: TransactionClientContract): Promise<number>`; `MarkingCodeService.create(actor: User, input: CreateMarkingCodeInput): Promise<MarkingCode>`; route `POST /api/marking-codes`; validator `createMarkingCodeValidator`.

- [ ] **Step 1: Write the failing functional tests**

In `tests/functional/marking_codes.spec.ts`, create the group setup/teardown with:
- one procurement user and one `main_warehouse_staff` user,
- one batch from `purchase_batches`,
- one product from `products`,
- two suppliers (create the second with a random code if the seed only has one),
- two supplier purchases for supplier A (`DRAFT`-safe insert with `status='finalized'`), one for supplier B,
- details A1/A2 under supplier purchase A1, detail B1 under supplier B.

Add tests asserting:
1. `POST /api/marking-codes` with `{ cityCode: 'GZ', shipmentMethod: 'SEA', cartonQty: 2, purchaseDetailIds: [detailA1, detailA2] }` → 201, code matches `^GZ/${batchNumber.replaceAll('/', '-')}/LUMINA/\\d{8}/SEA/\\d{3}$`, `cartonQty === 2`, `details.length === 2`, `lineNo` `[1,2]`, and an audit row with action `marking_code.created`.
2. Mixing detail A1 with detail B1 → 422 with a supplier message and no new header row.
3. Mixing A1 with a detail from the second supplier purchase of supplier A → 422 with a purchase message.
4. An unknown detail UUID → 422.
5. The staff user → 403.
6. Two requests for the same purchase date run with `Promise.all` → both return 201 and their codes/running numbers differ.

Use `client.post(...).loginAs(user).withCsrfToken().json(...)` and push created IDs into arrays for teardown.

- [ ] **Step 2: Run the tests and confirm they fail**

Run: `node ace test functional --files tests/functional/marking_codes.spec.ts`
Expected: FAIL on 404/route missing.

- [ ] **Step 3: Implement the validator**

```ts
import vine from '@vinejs/vine'
import {
  MARKING_CODE_CITY_CODES,
  MARKING_CODE_SHIPMENT_METHODS,
} from '#services/marking_code_service'

export const createMarkingCodeValidator = vine.create({
  cityCode: vine.enum(MARKING_CODE_CITY_CODES),
  shipmentMethod: vine.enum(MARKING_CODE_SHIPMENT_METHODS),
  purchaseDetailIds: vine.array(vine.string().uuid()).minLength(1),
  cartonQty: vine.number().min(0).optional(),
})
```

- [ ] **Step 4: Implement the daily counter and create service**

Add to `marking_code_service.ts`:

```ts
export async function nextDailyMarkingCodeNumber(purchaseDate: DateTime, trx: TransactionClientContract) {
  const date = purchaseDate.toISODate()
  if (!date) throw new MarkingCodeError('Tanggal pembelian tidak valid', 422)

  const result = await trx.rawQuery(
    `INSERT INTO marking_code_daily_counters (purchase_date, last_number, created_at, updated_at)
     VALUES (?, 1, NOW(), NOW())
     ON CONFLICT (purchase_date)
     DO UPDATE SET last_number = marking_code_daily_counters.last_number + 1, updated_at = NOW()
     RETURNING last_number`,
    [date]
  )
  return Number(result.rows[0].last_number)
}
```

`MarkingCodeService.create` runs in `db.transaction`:
- load details with `whereIn('id', input.purchaseDetailIds)`, preload `supplier`;
- reject count mismatch, mixed `supplierId`, mixed `supplierPurchaseId`, missing supplier purchase;
- load the supplier purchase with its batch; verify `supplierId` and batch number;
- derive `purchaseDate` from `supplierPurchase.createdAt`, allocate the number, format the code;
- write `marking_codes` with `prefix='LUMINA'`, `segment1=cityCode`, `segment2=batch`, `segment3=ddMMyyyy`, `segment4=null`, `shipmentMethod`, `supplierCode='-'`, `totalCbm`, `cartonQty`, `codeParts`, `downloadCount=0`, `createdBy`;
- write `marking_code_details` in payload order with `lineNo`, `qty`, `totalCbm`, `productId`, `supplierId`;
- write an audit event with `PurchaseAuditService.record` action `marking_code.created`.

- [ ] **Step 5: Wire the controller and route**

Add `store` to `MarkingCodesController` using `bouncer.with(PurchasePolicy).authorize('manageMarkingCode')`, `request.validateUsing(createMarkingCodeValidator)`, and `response.created(await MarkingCodeService.create(auth.user!, payload))`. Register `router.post('/', [MarkingCodes, 'store']).as('store')` inside the `/api/marking-codes` group.

- [ ] **Step 6: Run the tests and confirm they pass**

Run: `node ace test functional --files tests/functional/marking_codes.spec.ts`
Expected: PASS.

- [ ] **Step 7: Commit**

```bash
git add app/services/marking_code_service.ts app/validators/marking_code.ts app/controllers/marking_codes_controller.ts start/routes.ts tests/functional/marking_codes.spec.ts
git commit -m "feat: create marking codes from purchase details"
```

---

### Task 3: Purchase option and detail endpoints

**Files:**
- Modify: `app/controllers/marking_codes_controller.ts`
- Modify: `start/routes.ts`
- Modify: `tests/functional/marking_codes.spec.ts`

**Interfaces:**
- Produces: `GET /api/marking-codes/purchase-options?search=&limit=` returning supplier purchases with `supplier`, `batch`, and `createdAt`; `GET /api/marking-codes/purchase-options/:id/details` returning details with `product` (including `unit`), `supplier`, `qty`, `totalCbm`, `purchaseDetailNumber`, `code`.

- [ ] **Step 1: Add failing tests**

Assert:
- `GET /api/marking-codes/purchase-options?search=<internal number>` returns the fixture purchase and includes `supplier.name` and `batch.batchNumber`.
- `GET /api/marking-codes/purchase-options/:id/details` returns the fixture details, each with a product name, and only details whose `supplierId` is set.
- A staff user gets 403 on both.

- [ ] **Step 2: Run and confirm failure**

Run: `node ace test functional --files tests/functional/marking_codes.spec.ts`
Expected: FAIL with 404.

- [ ] **Step 3: Implement the endpoints**

`purchaseOptions`:
```ts
const limit = Math.min(Math.max(Number(request.input('limit', 30)) || 30, 1), 100)
const query = SupplierPurchase.query()
  .whereHas('details', (details) => details.whereNotNull('supplierId'))
  .preload('supplier')
  .preload('batch')
  .orderBy('createdAt', 'desc')
  .limit(limit)
if (search) {
  query.where((builder) => {
    builder
      .whereILike('internalNumber', `%${search}%`)
      .orWhereILike('supplierInvoiceNumber', `%${search}%`)
      .orWhereHas('supplier', (supplier) => supplier.whereILike('name', `%${search}%`))
  })
}
```

`purchaseDetails`:
```ts
const purchase = await SupplierPurchase.find(params.id)
if (!purchase) throw new MarkingCodeError('Pembelian tidak ditemukan', 404)
return PurchaseDetail.query()
  .where('supplierPurchaseId', purchase.id)
  .whereNotNull('supplierId')
  .preload('product', (product) => product.preload('unit'))
  .preload('supplier')
  .orderBy('purchaseDetailNumber', 'asc')
```
Add the `unit` relation to `Product` (`belongsTo(() => Unit, { foreignKey: 'unitId' })`).

- [ ] **Step 4: Register routes and rerun**

Add `router.get('/purchase-options', ...)` and `router.get('/purchase-options/:id/details', ...)` before the catch-all routes.
Run: `node ace test functional --files tests/functional/marking_codes.spec.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add app/controllers/marking_codes_controller.ts app/models/product.ts start/routes.ts tests/functional/marking_codes.spec.ts
git commit -m "feat: expose marking code purchase options and details"
```

---

### Task 4: Delete endpoint and audit trail

**Files:**
- Modify: `app/services/marking_code_service.ts`
- Modify: `app/controllers/marking_codes_controller.ts`
- Modify: `start/routes.ts`
- Modify: `tests/functional/marking_codes.spec.ts`

**Interfaces:**
- Produces: `MarkingCodeService.destroy(actor: User, id: string): Promise<void>`; `DELETE /api/marking-codes/:id` → 204.

- [ ] **Step 1: Add failing tests**

- Create a code, delete it, expect 204; header and details are gone; an audit row `marking_code.deleted` exists.
- Delete the same ID again → 404.
- Staff user → 403.

- [ ] **Step 2: Run and confirm failure**

Run: `node ace test functional --files tests/functional/marking_codes.spec.ts`
Expected: FAIL with 404.

- [ ] **Step 3: Implement destroy**

In a transaction, lock the marking code with `forUpdate`, throw `MarkingCodeError('Marking code tidak ditemukan', 404)` when absent, record `marking_code.deleted` with the old code/purchase/supplier in `oldValues`, then delete the row (details cascade). Controller returns `response.noContent()`.

- [ ] **Step 4: Register the route and rerun**

Add `router.delete('/:id', [MarkingCodes, 'destroy']).as('destroy')`.
Run: `node ace test functional --files tests/functional/marking_codes.spec.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add app/services/marking_code_service.ts app/controllers/marking_codes_controller.ts start/routes.ts tests/functional/marking_codes.spec.ts
git commit -m "feat: delete marking codes with audit trail"
```

---

### Task 5: PDF and QR download

**Files:**
- Modify: `package.json`, `package-lock.json`
- Create: `app/services/pdf_service.ts`
- Create: `resources/views/pdf/marking_code.edge`
- Modify: `app/services/marking_code_service.ts`
- Modify: `app/controllers/marking_codes_controller.ts`
- Modify: `start/routes.ts`
- Modify: `tests/functional/marking_codes.spec.ts`

**Interfaces:**
- Produces: `PdfService.render(templatePath: string, state: Record<string, unknown>, options?: object): Promise<Buffer>`; `MarkingCodeService.recordDownload(id: string): Promise<MarkingCode>`; `GET /api/marking-codes/:id/download`.

- [ ] **Step 1: Add dependencies**

Run: `npm.cmd install qrcode playwright` and `npm.cmd install -D @types/qrcode`.
Install the browser: `node node_modules/playwright/cli.js install chromium`.
Expected: `qrcode` and `playwright` in `dependencies`, `@types/qrcode` in `devDependencies`, Chromium present in the Playwright cache.

- [ ] **Step 2: Create the PDF service and template**

`PdfService` mirrors the legacy service: create an Edge instance mounted at `app.makePath('resources/views')`, render the template, launch `chromium`, `page.setContent(html, { waitUntil: 'load' })`, return `page.pdf({ format: 'A4', printBackground: true, margin: { top: '12mm', right: '12mm', bottom: '12mm', left: '12mm' }, ...options })`, always close the browser.

`resources/views/pdf/marking_code.edge` is adapted from the legacy template: code + QR header, supplier/CBM/carton/download metrics, and a detail table with line, purchase detail number, product, qty, unit, CBM.

- [ ] **Step 3: Add failing download tests**

Create a marking code, then:
- `GET /api/marking-codes/:id/download` with the procurement user asserts status 200 and `content-type` containing `application/pdf` when `chromium.executablePath()` exists; otherwise return early so CI without a browser still passes.
- The same test asserts `downloadCount` increments by 1 in the database.

- [ ] **Step 4: Implement `recordDownload` and the controller**

`recordDownload` loads the code with `supplier`, `details` (ordered by `lineNo`) and `details.purchaseDetail` with `product.unit`, `purchase`; increments `downloadCount` and sets `lastDownloadedAt` inside a transaction. The controller builds the QR with `QRCode.toDataURL(code, { margin: 1, width: 260 })`, calls `PdfService.render('pdf/marking_code', { title: 'Marking Code', markingCode, qrDataUrl }, { displayHeaderFooter: false })`, sets `Content-Type: application/pdf` and a filename with slashes replaced by dashes.

- [ ] **Step 5: Register the route and rerun**

Add `router.get('/:id/download', [MarkingCodes, 'download']).as('download')`.
Run: `node ace test functional --files tests/functional/marking_codes.spec.ts`
Expected: PASS.

- [ ] **Step 6: Manually verify the PDF**

Run the dev server, call the endpoint for a real code, save the file, and confirm it opens with the code, QR, and detail rows.

- [ ] **Step 7: Commit**

```bash
git add package.json package-lock.json app/services/pdf_service.ts resources/views/pdf/marking_code.edge app/services/marking_code_service.ts app/controllers/marking_codes_controller.ts start/routes.ts tests/functional/marking_codes.spec.ts
git commit -m "feat: download marking code PDF with QR"
```

---

### Task 6: Generator drawer and history actions

**Files:**
- Create: `inertia/components/marking_code_create_drawer.tsx`
- Modify: `inertia/pages/marking-codes/index.tsx`

**Interfaces:**
- Consumes: APIs from Tasks 2–5.
- Produces: drawer component with props `{ open: boolean; onClose: () => void; onCreated: () => void }`.

- [ ] **Step 1: Build the drawer**

The drawer contains:
- a searchable `Select` for purchase options (debounced search),
- a detail `Table` with row selection and client-side product search,
- a generator form: city code `GZ|YW`, shipment `SEA|AIR`, carton qty (default `1`),
- live preview using the selected purchase's batch and Jakarta purchase date,
- Save action posting `{ cityCode, shipmentMethod, cartonQty, purchaseDetailIds }`.

On success: reset the form/selection, call `onCreated`, close, and show a success message. On error: show the API message. Disable Save when no purchase or no selected details.

- [ ] **Step 2: Update the history page**

Add a `Buat marking code` primary action with a `Plus` icon. Add `PDF` and `Hapus` actions to the desktop action column and the mobile card. PDF downloads via `fetch` + blob. Delete uses `useConfirmAction` and invalidates `['marking-codes']` and `['purchase-detail']`.

- [ ] **Step 3: Typecheck and lint**

Run: `npm run typecheck` and `npm run lint`
Expected: PASS.

- [ ] **Step 4: Build**

Run: `npm run build`
Expected: PASS, with the new page compiled.

- [ ] **Step 5: Manual UI check**

Open `/marking-codes`, create a code through the drawer, confirm the preview/created code, download the PDF, delete it, and verify the history refresh. Check the mobile card actions at a narrow viewport if possible.

- [ ] **Step 6: Commit**

```bash
git add inertia/components/marking_code_create_drawer.tsx inertia/pages/marking-codes/index.tsx
git commit -m "feat: add marking code generator drawer and actions"
```

---

### Task 7: Documentation and full gate

**Files:**
- Modify: `docs/progress.md`
- Modify: `docs/superpowers/specs/2026-12-11-marking-code-create-design.md` only if implementation revealed a correction.

- [ ] **Step 1: Update progress**

Move marking code write flow from “Belum selesai” to implemented, note the PDF browser prerequisite, and update the test count after the full run.

- [ ] **Step 2: Run the full gate**

Run: `npm test`
Expected: all tests pass.

Run: `npm run typecheck`
Expected: pass.

Run: `npm run lint`
Expected: pass.

Run: `npm run build`
Expected: pass.

- [ ] **Step 3: Final review**

Confirm the design doc’s goals, non-goals, and constraints are all covered; confirm no schema changes and no unrelated files are included.

- [ ] **Step 4: Commit**

```bash
git add docs/progress.md docs/superpowers/specs/2026-12-11-marking-code-create-design.md docs/superpowers/plans/2026-12-11-marking-code-create.md
git commit -m "docs: record marking code create flow"
```
