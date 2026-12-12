# Purchase Tracking Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a Purchase Tracking page and API that list purchase details with location movement history, summary, filters, movement create/update/delete, and proof-image upload, matching the legacy `dsi-purchase` tracking flow.

**Architecture:** A tracking service owns list/summary queries, movement writes, image cleanup, and audit events. A separate image service stores proof files under `UPLOAD_PATH` and records rows in the shared `images` table. Thin controllers expose JSON endpoints used by a React Query page. `locations` stays read-only Warehouse master data; `purchase_detail_movements` and movement proof images are written by Purchase App.

**Tech Stack:** AdonisJS 7, Lucid/PostgreSQL, VineJS, Inertia + React + Ant Design, TanStack Query, multipart upload.

**Spec:** Legacy implementation in `/var/www/dsi/app/controllers/purchase_tracking_controller.ts`, `/var/www/dsi/inertia/components/purchase-tracking/`, `/var/www/dsi/app/controllers/api/image_api_controller.ts`, and `/var/www/dsi/app/services/image_service.ts`.

## Global Constraints

- `locations` is read-only master data. Do not create, update, or delete locations.
- `purchase_detail_movements` is written by Purchase App; every write records a `purchase_audit_events` row.
- Access is limited to `superadmin` and `procurement` via `PurchasePolicy.manageTracking`.
- No schema changes. `images` and `purchase_detail_movements` already exist.
- Every movement must have at least one proof image, maximum 8, 10 MB each, JPG/JPEG/PNG/WebP.
- Local uploads go to `UPLOAD_PATH` (default `public/uploads`) and are served at `/uploads/...`. `UPLOAD_PATH` may be absolute in production.
- API errors are JSON under `/api/*` using the existing global handler.
- List limit is 500 details. Summary must cover all filtered details, not only the returned page.

## Review Focus

1. A detail has no movement → it still appears with `Belum ada pergerakan`, and the latest-location filter excludes it.
2. A movement is created without a proof file → rejected by the UI and by the image-owner check; a movement cannot be saved with zero images.
3. Upload succeeds but movement creation fails (or vice versa) → no orphan movement/image is left behind; the drawer reports the error.
4. Deleting a movement removes its image rows and files, not just the movement row.
5. A user without purchase-management permission calls list/create/update/delete/upload → 403 on every endpoint.
6. Summary is calculated for all filtered rows, while the table only renders the first 500 → totals do not shrink with pagination.
7. A purchase detail has `purchaseId = NULL` (legacy row) → list still renders using its own code/number and no purchase join crash.

---

### Task 1: Image foundation

**Files:**
- Create: `app/models/image.ts`
- Create: `app/services/upload_path.ts`
- Create: `app/services/image_service.ts`
- Modify: `app/types/enums.ts`
- Modify: `start/env.ts`
- Modify: `.env.example`
- Test: `tests/functional/purchase_tracking.spec.ts`

**Interfaces:**
- Produces:
  - `ImageOwnerType.purchase_detail_movement = 'purchase_detail_movement'`.
  - `Image` model with `id`, `ownerType`, `ownerId`, `path`, `sortOrder`, `isPrimary`, `role`, `createdAt`.
  - `resolveUploadPath(...parts: string[]): string`.
  - `ImageService.save(file: MultipartFile, ownerId: string): Promise<Image>`.
  - `ImageService.list(ownerId: string): Promise<Image[]>`.
  - `ImageService.delete(image: Image): Promise<void>`.
  - `ImageService.deleteByOwner(ownerId: string): Promise<void>`.
  - Optional `UPLOAD_PATH` env, default `public/uploads`.

- [ ] **Step 1: Write the failing image service test**

Create a temporary 1×1 PNG under `/tmp`, call `ImageService.save(file, movementId)`, assert the row exists with `path LIKE 'uploads/purchase-detail-movement/%'` and the file exists. Call `deleteByOwner(movementId)` and assert both row and file are gone.

Run: `npm test -- --files tests/functional/purchase_tracking.spec.ts`
Expected: FAIL because the service does not exist.

- [ ] **Step 2: Implement model, env, and upload path**

Add the enum value. Add `UPLOAD_PATH: Env.schema.string.optional()` to `start/env.ts` and `UPLOAD_PATH=public/uploads` to `.env.example`.

`resolveUploadPath` uses `app.makePath` for relative paths and `join` for absolute paths, defaulting to `public/uploads`.

- [ ] **Step 3: Implement `ImageService`**

`save` creates the destination directory, moves the file with a unique name `${ownerId}_${crypto.randomUUID()}.${extname}`, creates the `images` row with `owner_type = 'purchase_detail_movement'`, `role = 'other'`, and returns it. `list` filters by owner type and owner id. `delete` unlinks the stored path and deletes the row. `deleteByOwner` loads all rows, deletes files, then deletes rows.

- [ ] **Step 4: Run the image test**

Run: `npm test -- --files tests/functional/purchase_tracking.spec.ts`
Expected: PASS for the image case.

- [ ] **Step 5: Commit**

```bash
git add app/models/image.ts app/services/upload_path.ts app/services/image_service.ts app/types/enums.ts start/env.ts .env.example tests/functional/purchase_tracking.spec.ts
git commit -m "feat: add movement proof image storage"
```

---

### Task 2: Tracking models, policy, and service

**Files:**
- Create: `app/models/location.ts`
- Create: `app/models/purchase_detail_movement.ts`
- Modify: `app/models/purchase_detail.ts`
- Modify: `app/models/product.ts`
- Modify: `app/policies/purchase_policy.ts`
- Create: `app/services/purchase_tracking_service.ts`
- Create: `app/validators/purchase_tracking.ts`
- Test: `tests/functional/purchase_tracking.spec.ts`

**Interfaces:**
- Consumes: `ImageService` and the image model from Task 1.
- Produces:
  - `Location` read-only model.
  - `PurchaseDetailMovement` model with `id`, `purchaseDetailId`, `locationId`, `date`, `createdBy`, `createdAt`, relations.
  - `PurchaseDetail.movements: HasMany`.
  - `Product.basePrice`.
  - `PurchasePolicy.manageTracking`.
  - `PurchaseTrackingService.list`, `create`, `update`, `destroy`.
  - `PurchaseTrackingError` with status 404/422.
  - Validators for movement create/update.

- [ ] **Step 1: Write failing service tests**

Assert list returns the fixture detail, movements ordered oldest-first, `latestLocation`, `nominalIdr`, summary, and locations. Assert create/update/delete write the expected audit actions. Assert unknown detail/location/movement throws 404. Assert delete removes proof images.

Run: `npm test -- --files tests/functional/purchase_tracking.spec.ts`
Expected: FAIL because the models/service do not exist.

- [ ] **Step 2: Implement models and policy**

`Location` extends `ReadOnlyModel`. `PurchaseDetailMovement` extends `BaseModel` with `@column.date()` for date, `createdBy`, and relations. Add `movements` to `PurchaseDetail` and `basePrice` to `Product`. Add `manageTracking` to the policy.

- [ ] **Step 3: Implement validators and service**

Validators require `YYYY-MM-DD`, UUID location/detail. Service list preloads `purchase`, `product.unit`, `supplier`, and `movements.location`, filters by product/batch/latest location, loads locations, computes per-row nominal and summary SQL. Create checks detail/location, creates the movement, and records `purchase_tracking.movement_created`. Update records old/new values and `movement_updated`. Destroy deletes proof images first, then the movement and records `movement_deleted`.

- [ ] **Step 4: Run service tests**

Run: `npm test -- --files tests/functional/purchase_tracking.spec.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add app/models app/policies/purchase_policy.ts app/services/purchase_tracking_service.ts app/validators/purchase_tracking.ts tests/functional/purchase_tracking.spec.ts
git commit -m "feat: add purchase tracking service"
```

---

### Task 3: Tracking and image APIs

**Files:**
- Create: `app/controllers/purchase_tracking_controller.ts`
- Create: `app/controllers/images_controller.ts`
- Modify: `app/controllers/purchase_pages_controller.ts`
- Modify: `start/routes.ts`
- Modify: `app/services/purchase_detail_service.ts`
- Test: `tests/functional/purchase_tracking.spec.ts`
- Test: `tests/functional/read_pages.spec.ts`

**Interfaces:**
- Consumes: Task 1/2 services.
- Produces:
  - `GET /api/purchase-tracking` → `{ data, meta, summary, locations }`.
  - `POST /api/purchase-tracking/movements`, `PUT /api/purchase-tracking/movements/:id`, `DELETE /api/purchase-tracking/movements/:id`.
  - `GET /api/images?ownerType=purchase_detail_movement&ownerId=:id`.
  - `POST /api/images` multipart fields `ownerType`, `ownerId`, `file`.
  - `DELETE /api/images/:id`.
  - Browser page `GET /purchase-tracking`.

- [ ] **Step 1: Write failing HTTP tests**

Cover list/summary/filters, movement CRUD, upload/list/delete image, 403 for staff, invalid owner/movement, and page render. Add `/purchase-tracking` to `read_pages.spec.ts`.

Run: `npm test -- --files tests/functional/purchase_tracking.spec.ts tests/functional/read_pages.spec.ts`
Expected: FAIL because the controllers/routes do not exist.

- [ ] **Step 2: Implement controllers and routes**

Both controllers authorize `PurchasePolicy.manageTracking`. Tracking `store` returns 201, `update` 200, `destroy` 204. Image `store` validates owner type `purchase_detail_movement`, checks the movement exists, validates file size/type, and returns 201. Image `destroy` deletes file + row. Add routes under `/api/purchase-tracking` and `/api/images`, plus the `/purchase-tracking` page route.

- [ ] **Step 3: Include movement audits in purchase detail**

Append detail ids to `auditResourceIds` in `PurchaseDetailService.detail` so movement audit rows appear on the purchase detail timeline.

- [ ] **Step 4: Run API tests**

Run: `npm test -- --files tests/functional/purchase_tracking.spec.ts tests/functional/read_pages.spec.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add app/controllers start/routes.ts app/services/purchase_detail_service.ts tests/functional
git commit -m "feat: add purchase tracking and proof image APIs"
```

---

### Task 4: Tracking page, movement drawer, upload UI, and navigation

**Files:**
- Create: `inertia/pages/purchase-tracking/index.tsx`
- Create: `inertia/components/purchase_tracking/movement_drawer.tsx`
- Modify: `inertia/lib/navigation.ts`
- Modify: `inertia/layouts/app.tsx`
- Modify: `inertia/css/app.css`

**Interfaces:**
- Consumes: Task 3 API shapes.
- Produces: `/purchase-tracking` page with summary cards, filters, table, mobile cards, and a movement drawer with proof images.

- [ ] **Step 1: Add navigation**

Add `{ href: '/purchase-tracking', label: 'Tracking Pembelian', group: 'Operasional', roles: ['superadmin', 'procurement'] }` after `/supplier-purchases`. Add the `Route` icon in the layout.

- [ ] **Step 2: Build the page**

Use `Page`, `StatCard`, `FilterBar`, `DataTable`, and Ant `Steps`. Render summary cards for locations, distinct products, total qty, and nominal. Table columns: Pembelian, Barang, Qty, Lokasi Terakhir, Nominal (IDR), Riwayat Pergerakan, Aksi. Steps open the drawer in edit mode for the clicked movement. Mobile card mirrors the data.

- [ ] **Step 3: Build `MovementDrawer` with uploads**

Form fields: date, location, and proof upload. Require at least one image. Max 8 files, 10 MB each, JPG/JPEG/PNG/WebP. On create: create movement, upload pending files, and if upload fails delete the movement and show an error. On edit: load existing images, delete removed images immediately, upload new files on save, and keep at least one image. Provide a danger delete action that removes movement + images.

- [ ] **Step 4: Add minimal CSS and run checks**

Add `.tracking-steps` overflow/title styles. Run `npm run typecheck`, `npm run lint`, and the page test. Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add inertia/pages/purchase-tracking inertia/components/purchase_tracking inertia/lib/navigation.ts inertia/layouts/app.tsx inertia/css/app.css
git commit -m "feat: add purchase tracking page with proof upload"
```

---

### Task 5: Manual verification and docs

**Files:**
- Modify: `docs/progress.md`
- Modify: `README.md`
- Test: Playwright script under `tmp/` (not committed)

- [ ] **Step 1: Update docs**

Record tracking + proof upload in `docs/progress.md`. Add a README contract note: `purchase_detail_movements` and movement proof images are written by Purchase App; `locations` is read-only.

- [ ] **Step 2: Seed local tracking fixture**

Use the existing `DEV-MC-0001` detail or create a finalized supplier purchase with details. Create two locations and a movement, then verify list, filters, summary, edit, delete, and image cleanup.

- [ ] **Step 3: Playwright manual check**

Verify login, sidebar `Tracking Pembelian`, summary cards, filters, add/edit/delete movement, image preview/removal, mobile 390px layout, and no console/network errors. Capture screenshots under `/tmp/opencode/purchase-tracking/`.

- [ ] **Step 4: Full verification**

Run:

```bash
npm run typecheck
npm run lint
npm test
npm run build
```

Expected: all pass. Report the exact test count.

- [ ] **Step 5: Commit**

```bash
git add docs/progress.md README.md
git commit -m "docs: record purchase tracking"
```
