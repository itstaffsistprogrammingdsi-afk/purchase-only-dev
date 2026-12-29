# APK Optional Batch Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let field APK users choose an existing shipment batch, enter a new batch number, or keep a purchase without a batch.

**Architecture:** Reuse the existing `MasterOptions.batch` IndexedDB cache and the existing `LocalVisit.purchaseBatchId`/`batchNumber` fields. Update only the shared field-purchase form and add regression coverage; the current server submit flow remains the source of truth for resolving existing and new batches.

**Tech Stack:** React 19, TypeScript, IndexedDB/Dexie, AdonisJS/Japa tests, Vite native builds.

**Spec:** `docs/superpowers/specs/2026-12-29-apk-optional-batch-design.md`

## Global Constraints

- Batch is optional and `Tanpa batch` is the default.
- Existing batches are selected from the already-synced cache; no new endpoint or migration is added.
- A new batch number is stored in the local draft and materialized by the existing submit service.
- The web remains the place for full batch editing and deletion.
- Existing direct-purchase behavior must remain unchanged.

## Review Focus

- **Existing batch selection:** saving and submitting with a cached batch must send its ID and preserve the batch relationship; test in `tests/functional/purchasing_capture_finalize.spec.ts`.
- **New batch number:** a new number must reach the existing resolver and create one batch, not a direct purchase; test in `tests/functional/purchasing_capture_finalize.spec.ts`.
- **No batch:** the default path must still create a direct purchase with null batch fields; test in `tests/functional/purchasing_capture_finalize.spec.ts`.
- **Invalid batch choice:** existing mode without an ID and new mode without a number must show the existing field-specific validation; test in `tests/unit/purchasing_reliability.spec.ts`.
- **Draft restoration:** changing batch mode, existing ID, and new number must survive a local form draft round trip; cover state serialization/validation in `tests/unit/purchasing_reliability.spec.ts` and manually verify the APK form.

---

### Task 1: Lock batch-mode validation and submit contracts with tests

**Files:**
- Modify: `tests/unit/purchasing_reliability.spec.ts`
- Modify: `tests/functional/purchasing_capture_finalize.spec.ts`

**Interfaces:**
- Consumes: `validateVisitForm`, `/api/purchasing/capture/visits/:id`, and the existing submit endpoint.
- Produces: regression coverage proving the three supported batch modes before changing the UI.

- [ ] **Step 1: Add unit coverage for all batch modes**

In the `Purchase validation` group, add tests asserting:

```ts
validateVisitForm({ ...baseVisit, batchMode: 'none', batchId: '', batchNumber: '' })
// []

validateVisitForm({ ...baseVisit, batchMode: 'existing', batchId: '', batchNumber: '' })
// one issue: field "batchId", message "Pilih batch."

validateVisitForm({ ...baseVisit, batchMode: 'new', batchId: '', batchNumber: '' })
// one issue: field "batchNumber", message "Isi nomor batch baru."
```

- [ ] **Step 2: Run the unit test and verify the validation contract**

Run: `node ace test tests/unit/purchasing_reliability.spec.ts`

Expected: PASS, with the existing batch validation behavior unchanged.

- [ ] **Step 3: Add a functional test for an existing batch**

Create a temporary batch through `POST /api/purchase-batches`, create a capture visit with that batch's `purchaseBatchId` and no `batchNumber`, add a valid existing-product item, submit the visit, and assert:

```ts
submitted.body().status === 'finalized'
submitted.body().purchaseBatchId === createdBatch.id
supplierPurchase.purchase_batch_id === createdBatch.id
```

Register all created rows for teardown using the existing test cleanup pattern.

- [ ] **Step 4: Add a functional test for a direct purchase**

Create a valid capture visit without `purchaseBatchId` or `batchNumber`, add an existing-product item, submit it, and assert:

```ts
submitted.body().status === 'finalized'
submitted.body().purchaseBatchId === null
purchase.purchase_batch_id === null
compatibility.batch_number === null
compatibility.purchase_number.startsWith('DIRECT/')
```

- [ ] **Step 5: Run the focused functional tests**

Run: `node ace test tests/functional/purchasing_capture_finalize.spec.ts`

Expected: PASS for the existing-batch, new-batch, direct-purchase, and existing finalization cases.

- [ ] **Step 6: Commit the regression tests**

```bash
git add tests/unit/purchasing_reliability.spec.ts tests/functional/purchasing_capture_finalize.spec.ts
git commit -m "test: cover optional field purchase batches"
```

### Task 2: Expose optional batch selection in the shared APK form

**Files:**
- Create: `shared/purchase_batch_selection.ts`
- Modify: `tests/unit/purchasing_reliability.spec.ts`
- Modify: `inertia/offline/visit_form.tsx:1-118,172-213,443-474,553-665,789-847`

**Interfaces:**
- Consumes: `MasterOptions.batch`, `MasterRecord.data`, `LocalVisit`, and `validateVisitForm`.
- Produces: a form that writes `purchaseBatchId` for existing batches, `batchNumber` for new batches, and nulls for no batch.

- [ ] **Step 1: Write failing tests for batch-state serialization**

In `tests/unit/purchasing_reliability.spec.ts`, import the not-yet-created
helper from `shared/purchase_batch_selection.ts`, using this contract:

```ts
type BatchSelection = {
  mode: 'existing' | 'new' | 'none'
  batchId: string
  batchNumber: string
}

function visitBatchFields(selection: BatchSelection): {
  purchaseBatchId: string | null
  batchNumber: string | null
}
```

Export `BatchSelection` and `visitBatchFields` so the unit test and
`inertia/offline/visit_form.tsx` use the same transformation.

Add assertions for:

```ts
visitBatchFields({ mode: 'none', batchId: '', batchNumber: '' })
// { purchaseBatchId: null, batchNumber: null }

visitBatchFields({ mode: 'existing', batchId: 'batch-1', batchNumber: 'B-1' })
// { purchaseBatchId: 'batch-1', batchNumber: null }

visitBatchFields({ mode: 'new', batchId: '', batchNumber: 'B-NEW' })
// { purchaseBatchId: null, batchNumber: 'B-NEW' }
```

- [ ] **Step 2: Run the focused test and verify it fails**

Run: `node ace test tests/unit/purchasing_reliability.spec.ts`

Expected: FAIL only for the new helper assertions because
`shared/purchase_batch_selection.ts` does not yet exist.

- [ ] **Step 3: Implement `visitBatchFields`**

Create `shared/purchase_batch_selection.ts` and return exactly:

```ts
mode === 'existing'
  ? { purchaseBatchId: batchId.trim() || null, batchNumber: null }
  : mode === 'new'
    ? { purchaseBatchId: null, batchNumber: batchNumber.trim() || null }
    : { purchaseBatchId: null, batchNumber: null }
```

- [ ] **Step 4: Implement the batch section in `visit_form.tsx`**

Add a `Batch pengiriman (opsional)` section directly after `Tipe pembelian`:

- `Tanpa batch` is active by default.
- `Pilih batch` uses `SearchSelect` from `options.batch`, displaying the batch number and purchase type.
- `Buat batch baru` displays a required batch-number input.
- Selecting an existing batch sets `batchId`, clears `batchNumber`, and changes the purchase type to the selected batch type. For an import batch, copy cached country codes when present.
- Switching to `none` clears both batch fields.
- Switching to `new` clears the existing batch ID but preserves the typed number.
- Show a warning when a new batch number exactly matches a cached batch number and suggest selecting the existing batch.

Use the existing `Field`, `Section`, `SearchSelect`, `fieldErrors`, and `AlertModal`/notice patterns; do not add a new dependency or a second batch data source.

- [ ] **Step 5: Preserve batch mode in draft and save the selected relationship**

Keep `batchMode`, `batchId`, and `batchNumber` in the draft form state. In `submit()`:

- Pass the actual form state to `validateVisitForm`; remove the temporary forced `batchMode: 'none'`/empty batch values.
- Convert the selected mode through `visitBatchFields`.
- Store the resulting `purchaseBatchId` and `batchNumber` on `LocalVisit`.
- Keep `purchaseType`, country, supplier, invoice, and destination behavior unchanged.

- [ ] **Step 6: Run unit tests and typecheck**

Run:

```bash
node ace test tests/unit/purchasing_reliability.spec.ts
npm run typecheck
```

Expected: PASS with no new TypeScript errors in the server or `inertia` project.

- [ ] **Step 7: Commit the form behavior**

```bash
git add shared/purchase_batch_selection.ts inertia/offline/visit_form.tsx tests/unit/purchasing_reliability.spec.ts
git commit -m "feat: add optional batch selection to field purchases"
```

### Task 3: Update the mobile manual and run release-facing verification

**Files:**
- Modify: `docs/manual-pembelian-offline-mobile.md:24-42`
- Modify: `docs/mobile-apk.md:131-154` only where the APK behavior needs to document optional batch selection.

**Interfaces:**
- Consumes: the implemented three-mode form and existing offline sync behavior.
- Produces: documentation and build artifacts that describe the shipped APK behavior.

- [ ] **Step 1: Update the mobile manual**

Document the first-step flow as:

1. Default is `Tanpa batch`.
2. `Pilih batch` selects a batch already synchronized from the server.
3. `Buat batch baru` stores the number locally and creates the batch when the purchase is submitted.
4. Batch management/editing remains on the web.

Keep the existing direct-purchase instructions and offline wording.

- [ ] **Step 2: Build both native web bundles**

Run:

```bash
npm run build:native:online
npm run build:native:offline
```

Expected: both Vite builds finish successfully and include the updated form.

- [ ] **Step 3: Run the full relevant test set**

Run:

```bash
node ace test tests/unit/purchasing_reliability.spec.ts tests/functional/purchasing_capture.spec.ts tests/functional/purchasing_capture_finalize.spec.ts
npm run lint
npm run typecheck
```

Expected: all selected tests, lint, and typecheck pass.

- [ ] **Step 4: Manually verify the APK/PWA form**

Verify at a narrow mobile viewport and in offline mode:

- `Tanpa batch` can be saved and finalized.
- A cached existing batch can be selected and remains selected after closing/reopening the draft.
- A new batch number remains in the draft after closing/reopening.
- The exact cached-number warning is visible for a duplicate new number.
- The rest of the purchase form and item flow remain usable without horizontal overflow.

- [ ] **Step 5: Commit documentation and finish verification**

```bash
git add docs/manual-pembelian-offline-mobile.md docs/mobile-apk.md
git commit -m "docs: describe optional field purchase batches"
```
