# Web Photo Measurement Before Inbound & Master Data Approval — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Move photo-based measurement to the web before inbound and route measured dimensions to Master Data approval for both existing products and new field-product requests.

**Architecture:** A shared pure helper computes photo-to-mm measurements from detected/manual card corners using existing `shared/measure/*` geometry. A reusable React analyzer is embedded in the existing purchase-detail measurement modal and Master Data "Buat produk" modal. Backend measurement save stays in `PurchaseDetailService.recordWarehouseMeasurement`, extended in-transaction to upsert a `warehouse_measurement` Master Data request or refresh a pending `offline_capture` request. Derived purchase status gains `pending_measurement` gating.

**Tech Stack:** AdonisJS/Lucid/PostgreSQL, React 19 + Ant Design v6 + Inertia, shared TypeScript measurement math, Playwright/Japa.

**Spec:** `docs/superpowers/specs/2026-12-28-web-photo-measurement-inbound-approval.md`

**Status:** selesai diimplementasikan dan diverifikasi (28 Des 2026).

## Global Constraints

- No database schema/migration changes; reuse existing columns (`purchase_details.measurement_status`, `purchase_detail_measurements.method/source`, `purchase_master_data_requests.source/payload`, `products.*`).
- Do not change IndexedDB `purchase-field-v1`; APK stays without measurement; no new dependencies.
- Do not write Warehouse-owned tables (`inbound_items`, `stock_units`, `inbound_component_receipts`, `component_stock_lots`).
- Web-uploaded analysis photos are local-only (not persisted).
- All new buttons/controls ≥44px, Indonesian labels, no horizontal overflow 320–1440 px.
- Existing API fields stay backward compatible; new response fields are additive.

## Review Focus

- Photo without a detectable card / blurry photo must never produce a confident number; manual 4-corner fallback and clear messages required.
- Repeated measurement on the same detail must not create duplicate open Master Data requests.
- Approving a measurement request must not resurrect/overwrite a deleted or missing product; reject with 404/422.
- Warehouse staff roles (`main_warehouse_staff`, `branch_warehouse_staff`) must be able to view field photos needed for measurement but unrelated photos must be denied.
- Legacy or already-received details must not regress status when measurement is pending.

---

### Task 1: Derived status gating before inbound

**Files:**

- Modify: `app/types/enums.ts`, `shared/status.ts`, `app/services/purchase_status_service.ts`
- Modify: `app/services/purchase_detail_service.ts` (pass `measurementStatus` to `derivePurchaseStatus`)
- Test: `tests/unit/purchase_status_service.spec.ts`, `tests/functional/purchase_batches.spec.ts` / `tests/functional/purchase_detail*` as needed

**Interfaces:**

- `DerivedPurchaseStatus.pending_measurement = 'pending_measurement'`
- `StatusInput` adds `measurementStatus?: 'pending' | 'completed' | 'not_required' | null`
- `derivePurchaseStatus(input): DerivedPurchaseStatus` returns `pending_measurement` when finalized + destination/code/qty valid + `receivedQty <= 0` + measurement status not `completed`/`not_required`.

- [ ] **Step 1: Write failing unit tests**

```ts
test('pending measurement blocks ready_for_inbound until completed', ({ assert }) => {
  const base = {
    supplierPurchaseStatus: 'finalized',
    orderedQty: 1,
    receivedQty: 0,
    storedQty: 0,
    hasDestination: true,
    hasCode: true,
  }
  assert.equal(
    derivePurchaseStatus({ ...base, measurementStatus: 'pending' }),
    DerivedPurchaseStatus.pending_measurement
  )
  assert.equal(
    derivePurchaseStatus({ ...base, measurementStatus: 'completed' }),
    DerivedPurchaseStatus.ready_for_inbound
  )
  assert.equal(
    derivePurchaseStatus({ ...base, measurementStatus: 'not_required' }),
    DerivedPurchaseStatus.ready_for_inbound
  )
  assert.equal(
    derivePurchaseStatus({ ...base, receivedQty: 1, measurementStatus: 'pending' }),
    DerivedPurchaseStatus.received
  )
})
```

- [ ] **Step 2: Run unit test to verify failure** (`node ace test unit --files=tests/unit/purchase_status_service.spec.ts`).
- [ ] **Step 3: Implement enum/label/service gating and update existing tests** that expected `ready_for_inbound` without measurement; add `pending_measurement: { label: 'Menunggu pengukuran', tone: 'warning' }` in `shared/status.ts`.
- [ ] **Step 4: Run unit + functional tests** and confirm pass.
- [ ] **Step 5: Commit** (`feat: gate ready for inbound on measurement status`).

### Task 2: Measurement side effects & Master Data request sync

**Files:**

- Modify: `app/validators/purchase_detail_measurement.ts` (optional `source: vine.enum(['warehouse', 'web_photo']).optional()`)
- Modify: `app/services/purchase_detail_service.ts` (`recordWarehouseMeasurement`, add pure helper `measurementDiffersFromMaster`)
- Modify: `app/services/master_data_request_service.ts` (add `syncMeasurementRequest`)
- Modify: `app/services/purchase_detail_service.ts` response (`masterDataRequest: { id, status } | null`, `measurement` row includes `method/source`)
- Modify: `app/services/purchase_detail_service.ts` `detail()` measurement payload to include `method/source`; add `measurementRequest` status to detail rows
- Test: new `tests/functional/purchase_measurement_approval.spec.ts`

**Interfaces:**

- `MasterDataRequestService.syncMeasurementRequest(input: { actorId: string; detail: { id: string; purchaseId: string; productId: string; qty: number }; product: { id: string; name: string; shape: string | null; lengthCm: string | null; widthCm: string | null; heightCm: string | null; diameterCm: string | null; cbmPerUnit: string | null }; measurement: { shape: string; lengthMm: number | null; widthMm: number | null; heightMm: number | null; diameterMm: number | null; cbmPerUnit: number }; measuredAt: Date }, trx: QueryClientContract): Promise<{ id: string; status: string } | null>`
- Upsert rules: pending `offline_capture` request linked via `purchasing_capture_items.purchase_detail_id` updates payload dims/shape/cbm; else if master values differ (compare shape + cm values rounded to 2 decimals + cbm 6 decimals) upsert by `(source='warehouse_measurement', source_entity_id=detail.id)` if status in `submitted/approved`; otherwise create `submitted` with payload `{ kind: 'dimension_update', productId, productName, purchaseDetailId, shape, lengthMm, widthMm, heightMm, diameterMm, cbmPerUnit, measuredAt, measuredBy }`.
- `recordWarehouseMeasurement` stores `source`/`method` on `purchase_detail_measurements` (`web_photo` → `method='photo_analysis'`, else `warehouse`), returns `masterDataRequest`.
- Audit action `purchase_detail.warehouse_measured` includes `source`, `masterDataRequestId`.

- [ ] **Step 1: Write failing functional tests** covering: pending measurement status in detail bundle; PUT measurement with `source:'web_photo'` creates one `warehouse_measurement` request and returns it; second PUT updates same request (count 1); product master unchanged until approval; unchanged values return `masterDataRequest: null`; pending `offline_capture` request payload gets measure dimensions instead of creating update request; detail row exposes measurement request status.
- [ ] **Step 2: Run functional test → fails.**
- [ ] **Step 3: Implement validator/service/helper + detail response enrichment; update audit labels if needed.**
- [ ] **Step 4: Re-run test file + existing purchase measurement tests.**
- [ ] **Step 5: Commit** (`feat: create master data requests from warehouse measurements`).

### Task 3: Master Data measurement approval & request photos API

**Files:**

- Modify: `app/services/master_data_request_service.ts` (add `approveProductMeasurement`, `comparison` helpers, `attachPhotos`)
- Modify: `app/controllers/master_data_requests_controller.ts` (index/show attach photos; new `approveMeasurement` handler)
- Modify: `app/controllers/purchase_details_controller.ts` (new `fieldPhoto` handler)
- Modify: `app/services/purchase_detail_service.ts` (add `fieldPhotoForPurchase` ownership check) or controller query with service helper; reuse `CapturePhotoService.stream/absolutePath/mimeType`
- Modify: `start/routes.ts` (POST `/api/master-data-requests/:id/approve-measurement`; GET `/api/purchases/:id/field-photos/:photoId`)
- Reuse `approveMasterDataRequestValidator` for optional notes.
- Test: extend `tests/functional/purchase_measurement_approval.spec.ts`, add tests in `master_data_requests.spec.ts` as convenient.

**Interfaces:**

- `MasterDataRequestService.approveProductMeasurement(actor, requestId, notes?)` → locks request; requires `source='warehouse_measurement'` + status `submitted`; loads product by `payload.productId`; updates `shape`, cm fields from mm/10 (max 2 decimals? store numeric raw cm), `cbm_per_unit`; sets request `fulfilled`, `resolved_master_id`, reviewer fields; audit `master_data_request.measurement_approved` with old/new dims; returns updated request.
- `MasterDataRequestService.attachPhotos(requests)` returns serialized request objects with `photos: { id: string; side: string }[]` for `source='offline_capture'` using `payload.captureItemId`/`source_entity_id` lookup on `purchasing_capture_items.master_data_request_id`; empty array otherwise.
- `PurchaseDetailService.fieldPhoto(purchaseId, photoId)` verifies join `purchase_details` (purchase_id = purchaseId) → `purchasing_capture_items` → `purchasing_capture_photos`, returns stored photo row/path; controller checks `PurchasePolicy.viewPurchaseDetail`, `CapturePhotoService` path/stat/MIME, responds stream with `Cache-Control: private, max-age=300`.
- Route names: `masterDataRequests.approveMeasurement`, `purchases.fieldPhoto`.

- [ ] **Step 1: Write failing functional tests** for: supervisor approves measurement request → 200, product fields updated (cm values), request `fulfilled`, `resolvedMasterId` product id, audit recorded; repeat/second approve → 409; non-measurement request → 409; invalid product id → 404/422; unauthorized role (warehouse staff/branch) → 403; reject still works; index response includes photos for offline_capture request and empty for manual; field photo endpoint returns image for `main_warehouse_staff` and `branch_warehouse_staff`, 404 for photo from other purchase, 403 for unrelated role/anonymous.
- [ ] **Step 2: Run tests → fail.**
- [ ] **Step 3: Implement service/controller/routes.**
- [ ] **Step 4: Run relevant functional tests + existing master data request tests.**
- [ ] **Step 5: Commit** (`feat: approve warehouse measurements into product master`).

### Task 4: Pure photo-measure helper + tests

**Files:**

- Create: `shared/measure/photo_analysis.ts`
- Test: `tests/unit/photo_analysis.spec.ts`

**Interfaces:**

- `export type PhotoCardReference = { id: string; name: string; widthMm: number; heightMm: number }`
- `export type PhotoCardQuad = [Point, Point, Point, Point]`
- `export function measurePhotoLine(input: { corners: PhotoCardQuad; imageWidth: number; imageHeight: number; card: PhotoCardReference; line: { start: Point; end: Point } }): number | null` — corners/line normalized 0..1; maps to pixel space, builds homography via `referenceCornersForQuad` + `computeHomography`, returns rounded to 0.1 mm via `distanceMm`; rejects non-finite/≤0/>5000 or invalid pixel line (<8px).
- `export function photoCardPresets(): PhotoCardReference[]` (KTP 85.6×53.98, A4 297×210).
- `export function dimensionsCmFromMm(input: { shape: ShapeKind; lengthMm?: number | null; widthMm?: number | null; heightMm?: number | null; diameterMm?: number | null }): { lengthCm: number; widthCm: number; heightCm: number; diameterCm: number }` — shape-aware zeros for irrelevant fields, 2 decimals.
- `export function cbmFromDimensionsMm(...)` returns m³ (CBM) matching server formulas.

- [ ] **Step 1: Write failing unit tests** including synthetic rectangle homography (card 85.6×54mm occupying known pixel quad, line 2× card width → ~171.2mm), portrait/landscape card, invalid/degenerate corners → null, max >5000mm rejection, cylinder/sphere CBM.
- [ ] **Step 2: Run test → fail.**
- [ ] **Step 3: Implement shared helper using existing geometry/shapes modules.**
- [ ] **Step 4: Run test → pass.**
- [ ] **Step 5: Commit** (`feat: add pure photo measurement helpers`).

### Task 5: Reusable web PhotoMeasureAnalyzer component

**Files:**

- Create: `inertia/components/photo_measure_analyzer.tsx`
- Modify: `inertia/css/app.css` (styles `.photo-measure-*`)
- Test: verified via Task 6 Playwright/browser checks.

**Interfaces:**

```ts
export type PhotoMeasurePhoto = { id: string; side: string; label: string; url: string }
export type PhotoMeasureValues = {
  shape: ShapeKind
  lengthMm: number | null
  widthMm: number | null
  heightMm: number | null
  diameterMm: number | null
  photoId: string | null
}
export default function PhotoMeasureAnalyzer(props: {
  photos: PhotoMeasurePhoto[]
  initialShape?: ShapeKind
  initialValues?: Partial<Omit<PhotoMeasureValues, 'shape'>>
  heading?: string
  onApply: (values: PhotoMeasureValues) => void
}): JSX.Element
```

- Behavior: photo thumbnails + `<input type="file" accept="image/*" capture="environment">`; card select (KTP/A4/custom cm inputs); shape select; active dimension chip; load selected file/URL → image element with SVG overlay; downscale to ≤1000px canvas for `assessImageQuality` + `detectCardQuad`; display detection status; manual 4-corner mode when not detected/failed (click 4 points clockwise; reset button); drag to draw object line; compute mm via `measurePhotoLine`; update per-dimension editable cm/mm inputs; auto-show CBM; enforce ≤5000mm and show inline error; **Pakai hasil ukur** calls `onApply` with values refs; cleanup object URLs; labels Indonesian, 44px targets, responsive.

- [ ] **Step 1: Implement component using shared helpers + existing `assessImageQuality`, `detectCardQuad`.**
- [ ] **Step 2: Add CSS with max-width, responsive canvas/overlay, touch-action none on draw area, focus styles.**
- [ ] **Step 3: Run `npm run typecheck` and `npm run lint`; fix.**
- [ ] **Step 4: Commit** (`feat: add web photo measurement analyzer`).

### Task 6: Integrate analyzer into purchase measurement & Master Data request UI

**Files:**

- Modify: `inertia/pages/purchase-batches/show.tsx`
  - Extend `DetailRow`/bundle types with `measurementRequest?: { id, status } | null`; `fieldPhotos` map photo URL via `/api/purchases/${purchaseId}/field-photos/${photoId}`.
  - Modal copy: **Pengukuran sebelum inbound (wajib)**; show measurement request status (`Menunggu persetujuan Master Data` / `Disetujui`); Tabs/Segmented `Analisa foto` and `Isi manual`; embed `PhotoMeasureAnalyzer` with detail photos + upload; `onApply` sets form shape & mm fields; save sends `source: 'web_photo'` when applied from photo else `'warehouse'`; success message uses response `masterDataRequest`; status column shows `Menunggu pengukuran` warning + "Wajib sebelum inbound".
- Modify: `inertia/components/master_data_request_panel.tsx`
  - Request type row fields: photos from API type; measurement summary `measurementSummary(payload)`.
  - For `source === 'warehouse_measurement'`: primary action `Setujui ukuran` → confirmation → POST `approve-measurement`; hide approve/fulfill generic; allow reject; mobile card supports.
  - In `Buat produk` modal: add `PhotoMeasureAnalyzer` with request photos (URLs `/api/purchasing/capture/photos/${id}`) + upload; `onApply` sets productForm `shape`, `lengthCm/widthCm/heightCm/diameterCm` from `dimensionsCmFromMm`, `cbmPerUnit` computed or cleared; show measurement summary; keep manual inputs.
- Modify: `inertia/pages/supplier-purchases/index.tsx` (measurement labels: "Belum diukur — wajib sebelum inbound", maybe link copy).
- Test: browser verification script/Playwright (manual/scripted) at 390/1440 with synthetic photo + audit-seeded test DB.

- [ ] **Step 1: Implement purchase detail integration.**
- [ ] **Step 2: Implement Master Data panel actions/analyzer integration.**
- [ ] **Step 3: Update supplier purchase copy.**
- [ ] **Step 4: Run typecheck/lint/test/build.**
- [ ] **Step 5: Browser-verify flow and responsive layout; capture screenshots under `docs/ui-audit-v2-screenshots/after/` (or new feature screenshots folder).**
- [ ] **Step 6: Commit** (`feat: integrate web photo measurement and master data approval UI`).

### Task 7: Documentation, regression verification, release check

**Files:**

- Modify: `docs/business-logic.md` (status table, measurement/approval flow, endpoints, permissions), `docs/progress.md`, `docs/mobile-apk.md` (measurement remains only web), `docs/superpowers/specs/...` status.
- Run: `npm run typecheck`, `npm run lint`, `npm test`, `npm run build`, `npm run build:native:offline`, `npm run build:native:online`, `node tests/e2e/field_flow.cjs`, `node tests/e2e/online_mode.cjs`.
- Browser verification on local production build test DB; check 320/390/768/1440 overflow on modified pages/modals; verify no schema drift (`npm test` includes schema contract).

- [ ] **Step 1: Update docs accurately with actual verification numbers.**
- [ ] **Step 2: Run full verification commands and record outputs.**
- [ ] **Step 3: Deploy debug Sumopod and smoke-test if user approves deployment (debug instance only; no migration).**
- [ ] **Step 4: Commit & push after user confirmation.**
