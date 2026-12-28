# Business Logic — DSI Purchase

> Scope: aturan bisnis, alur, validasi, state, dan batasan aplikasi Purchase (web dan offline/APK).
> Verified against: kode dan dokumentasi working tree per 20 Desember 2026.
> Status: current — sumber otoritatif tetap kode, migration, dan test; dokumen ini menjelaskan cara kerjanya dan menghubungkan bukti dari catatan implementasi.

Dokumen ini disusun dari kode aktif dan catatan implementasi di `docs/progress.md`, `docs/handoff-2026-12-14-offline-purchasing.md`, `docs/manual-pembelian-offline-mobile.md`, `docs/schema-baseline.md`, `docs/photo-measurement-validation.md`, `docs/ui-audit.md`, `docs/mobile-apk.md`, serta spesifikasi di `docs/superpowers/`.

---

## 1. Ringkasan produk dan batas sistem

### 1.1 Dua permukaan aplikasi

1. **Aplikasi utama (web, server-first)** — AdonisJS 7, PostgreSQL, Inertia React, Ant Design, React Query. Menangani purchase request, purchase batch, pembelian supplier, master data, marking code, tracking, rekonsiliasi, audit, dan review pengajuan master data.
2. **Aplikasi lapangan offline (PWA/APK)** — React + Dexie/IndexedDB + Capacitor Android, route `/purchasing/offline`, entry `inertia/offline/main.tsx`. Dipakai untuk mencatat pembelian di lokasi tanpa jaringan, lalu disinkronkan ke API capture yang sama.

Kontrak database utama:

- `purchase_batches.id = purchases.id` (satu batch selalu punya baris kompatibilitas `purchases`).
- `purchase_details.purchase_id = purchases.id`.
- `purchase_details.supplier_purchase_id = supplier_purchases.id`.
- `marking_codes.purchase_id = purchases.id`.
- Purchase App menulis tabel Purchase-owned (`purchase_requests`, `purchase_batches`, `purchases`, `supplier_purchases`, `supplier_purchase_items`, `purchase_details`, `purchase_detail_components`, `purchase_detail_movements`, `purchase_audit_events`, `purchase_master_data_requests`, `purchase_reconciliation_*`, `purchasing_capture_*`, `purchase_capture_links`, `marking_codes`, `images` untuk bukti pergerakan).
- Master existing (`products`, `suppliers`, `warehouses`, `divisions`, `product_categories`, `product_types`, `product_units`, `locations`, dll.) umumnya read-only dari aplikasi ini. Pengecualian yang disengaja:
  - **Supplier** boleh dibuat langsung dari form pembelian oleh `superadmin`/`procurement` (`app/services/supplier_service.ts`).
  - **Produk/SKU dan varian** dapat ditambahkan oleh `superadmin`/`procurement` dari alur pembelian (`app/services/product_service.ts`); kandidat produk capture offline tetap melalui `purchase_master_data_requests` sebelum finalisasi.
  - **Warehouse, division, product type, unit** dikelola Purchase App, hanya oleh `superadmin` (`app/services/warehouse_service.ts`, `division_service.ts`, `product_type_service.ts`, `unit_service.ts`).
- Aplikasi tidak menjalankan `migration:fresh`/`refresh` terhadap schema shared; migration Purchase-owned bersifat aditif dan diberi guard (`docs/schema-baseline.md`, `docs/progress.md`).

### 1.2 Aktor, peran, dan izin

Peran berasal dari `users.role` (`app/types/enums.ts`). Policy server-side adalah sumber izin sebenarnya; navigasi web (`inertia/lib/navigation.ts`) hanya menyembunyikan menu.

| Peran                       | Ringkasan kewenangan                                                                                                                                                              |
| --------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `superadmin`                | Semua operasi Purchase; CRUD master data Purchase-owned; membuat produk dari pengajuan master data; review pengajuan; marking code; tracking; rekonsiliasi; audit; login mobile.  |
| `procurement`               | Operasi Purchase (view/create/edit/delete/finalize), field purchase, marking code, tracking, rekonsiliasi run/acknowledge/resolve, login mobile, supplier quick create.           |
| `main_warehouse_supervisor` | Melihat purchase request, membuat/edit/approve/reject/cancel purchase request; review pengajuan master data; melihat foto lapangan; melihat dan acknowledge/resolve rekonsiliasi. |
| `main_warehouse_staff`      | Melihat purchase request; melihat pengajuan master data (bukan review).                                                                                                           |
| `branch_warehouse_staff`    | Membuat/mengelola purchase request miliknya sendiri; melihat pengajuan master data miliknya sendiri.                                                                              |
| `cogs_staff`                | Melihat rekonsiliasi.                                                                                                                                                             |

Detail policy:

- `PurchasePolicy` (`app/policies/purchase_policy.ts`): `view/create/edit/delete/finalize/manageFieldPurchase/manageMarkingCode/manageTracking` hanya `superadmin` dan `procurement`; `viewFieldPurchase` juga `main_warehouse_supervisor`.
- `PurchaseRequestPolicy` (`app/policies/purchase_request_policy.ts`): `view` untuk superadmin, branch staff, main supervisor, main staff; `create/edit/approve` untuk superadmin, branch staff, main supervisor; `fulfillableItems` hanya superadmin dan procurement.
- `MasterDataPolicy` (`app/policies/master_data_policy.ts`): `view` semua user login; `create/edit/delete` hanya superadmin.
- `MasterDataRequestPolicy` (`app/policies/master_data_request_policy.ts`): `create` semua user login; `view` superadmin, procurement, branch staff, main supervisor, main staff; `review` superadmin dan main supervisor. Branch staff hanya melihat request miliknya sendiri (`MasterDataRequestService.list` dan controller `show`).
- `ReconciliationPolicy` (`app/policies/reconciliation_policy.ts`): `view` superadmin, procurement, main supervisor, cogs staff; `run` superadmin/procurement; `acknowledge` superadmin/procurement/main supervisor (dipakai juga untuk resolve).
- `SupplierPolicy` (`app/policies/supplier_policy.ts`): `create` hanya superadmin/procurement.
- Login APK (`POST /api/mobile/login`) hanya menerima `superadmin` dan `procurement` (`app/controllers/mobile_auth_controller.ts`).

### 1.3 Autentikasi, sesi, dan keamanan

- **Web:** login memakai `users` existing dengan hash scrypt; parameter dikunci ke `n=16384, r=8, p=1` dan test memastikan hash existing tidak perlu rehash (`docs/progress.md`). Login gagal selalu mengembalikan pesan generik “Username atau password salah.” untuk mencegah enumerasi akun (`app/controllers/session_controller.ts`). Tidak ada remember-me token (`config/auth.ts`).
- **APK:** bearer token `pot_...` dibuat lewat `/api/mobile/login`, berlaku 90 hari, disimpan sebagai hash di tabel access token (`app/models/user.ts`). Token disimpan di `localStorage` perangkat (`inertia/offline/runtime.ts`). Logout mencabut token (`POST /api/mobile/logout`). CSRF dikecualikan untuk prefix `/api/mobile/` (`config/shield.ts`).
- **Keycloak (opsional, `KEYCLOAK_ENABLED` default `false`):** saat aktif, login lokal web dan mobile dinonaktifkan dan verifikasi password dipindahkan ke Keycloak OIDC; user/role tetap dari tabel `users` lokal tanpa auto-provision atau sinkronisasi role. Web memakai Authorization Code + PKCE S256 (`GET /auth/keycloak` → discovery `${KEYCLOAK_ISSUER}/.well-known/openid-configuration` → callback verifikasi `state`/`nonce`/tanda tangan ID token via JWKS), memetakan claim `KEYCLOAK_USERNAME_CLAIM` (default `preferred_username`) case-insensitive ke `users.username`, menyimpan sesi Adonis + `id_token`, lalu redirect `/dashboard`; `GET /auth/keycloak/logout` menghapus sesi lokal lalu redirect ke `end_session_endpoint` (`id_token_hint`, `post_logout_redirect_uri`) dengan fallback `/login`. APK tetap memakai `POST /api/mobile/login` (UI dan token `pot_...` 90 hari tidak berubah): server memakai OAuth2 password grant (Direct Access Grant) ke `KEYCLOAK_MOBILE_CLIENT_ID` (default client web), memverifikasi ID token, mencocokkan user lokal, mempertahankan cek role `superadmin`/`procurement`, lalu menerbitkan token aplikasi. Error mobile: kredensial salah 401 generik, user lokal tidak ada/role tidak diizinkan 403, Keycloak tidak terjangkau/konfigurasi tidak lengkap 503, rate limit 429. Detail teknis hanya di log; kredensial/secret/token tidak pernah ditulis ke log.
- **Rate limit login mobile:** maksimal 5 percobaan gagal per 15 menit per kunci `IP|username` di memori proses; reset saat login berhasil. Karena disimpan di memori, pembatasan ini per instance service.
- **API error:** semua route `/api/*` mengembalikan JSON `{ error, messages?, current?, requestId }`; status 5xx tanpa `expose` disamarkan menjadi “Internal server error” (`app/exceptions/handler.ts`). Konflik versi mengembalikan `current` (snapshot server) dengan status 409.
- **Foto privat:** foto bukti pergerakan dan foto capture disimpan di luar `public/` (`UPLOAD_PATH`, default `storage/uploads`) dan hanya disajikan lewat endpoint terautentikasi (`/api/images/:id/file`, `/api/purchasing/capture/photos/:id`, `/api/mobile/capture/photos/:id`, `/api/master/products/photos/:id`). Path legacy `public/uploads` tetap didukung untuk gambar lama.

---

## 2. Purchase Request (PR)

Sumber: `app/services/purchase_request_service.ts`, `app/controllers/purchase_requests_controller.ts`, `app/validators/purchase_request.ts`, `app/policies/purchase_request_policy.ts`.

### 2.1 Data dan penomoran

- Nomor request: `PR/YYYYMMDD/<6 karakter UUID uppercase>` (`PurchaseRequestService.generateRequestNumber`).
- Header: `requesterWarehouseId`, `sourceWarehouseId`, `requesterDivisionId`, `notes` (opsional).
- Item: `productId` (UUID), `requestedQty` (> 0), `notes` (opsional); minimal 1 item.
- Status awal `draft`; `requestedBy` diisi aktor; `requestedAt` waktu server.

### 2.2 Aturan perubahan status

| Aksi    | Status asal yang diizinkan       | Efek                                                                                                                            |
| ------- | -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| Create  | —                                | Membuat request `draft` + item, audit `purchase_request.created`.                                                               |
| Update  | `draft` saja                     | Mengganti seluruh header dan **menghapus lalu membuat ulang semua item**; audit `purchase_request.updated`.                     |
| Submit  | `draft`                          | Menjadi `submitted`; audit `purchase_request.submitted`.                                                                        |
| Approve | `submitted`                      | Menjadi `approved`; mengisi `approvedBy`, `approvedAt`; audit `purchase_request.approved` dengan old/new values.                |
| Reject  | `submitted`                      | Menjadi `rejected`; `notes` wajib diisi; audit `purchase_request.rejected`.                                                     |
| Cancel  | `draft`, `submitted`, `approved` | Menjadi `cancelled`; audit `purchase_request.cancelled`.                                                                        |
| Delete  | `draft`, `rejected`, `cancelled` | Menghapus item lalu request; audit `purchase_request.deleted` sebelum hapus. Request yang sudah `approved` tidak boleh dihapus. |

Semua transisi memakai transaksi database dan `SELECT ... FOR UPDATE` pada request (`lock`) sehingga dua permintaan bersamaan tidak bisa menimpa status.

### 2.3 Aturan approval kuantitas

- Body approve boleh menyertakan `items: [{ id, approvedQty }]` atau tidak.
- Jika `items` dikirim:
  - harus mencakup **semua item** request (jumlah dan ID harus lengkap);
  - `approvedQty` harus angka finite ≥ 0 dan ≤ `requestedQty`;
  - nilai dibulatkan 4 desimal.
- Jika `items` tidak dikirim, seluruh item disetujui sebesar `requestedQty`.
- Minimal satu item harus punya `approvedQty > 0`; jika semua 0, harus memakai **Reject**, bukan approve.
- `approvedQty` awal item saat dibuat adalah `0`.

### 2.4 Fulfillment ke pembelian

- `fulfillableItems()` mengembalikan item dari request berstatus `approved` yang `fullfilledByPurchaseDetailId` masih null, diurutkan dari yang terlama.
- Saat finalisasi supplier purchase, item pembelian dapat membawa `purchaseRequestItemId`:
  - request harus `approved`;
  - produk item request harus sama dengan produk purchase detail;
  - item request belum pernah ditautkan (`fullfilledByPurchaseDetailId` null);
  - `fulfilledQty = min(approvedQty, detail.qty)`, lalu `fullfilledByPurchaseDetailId = detail.id`.
- Karena `fullfilledByPurchaseDetailId` hanya satu kolom, satu item request hanya bisa ditautkan ke satu purchase detail; jika kuantitas detail lebih kecil dari `approvedQty`, sisa kuantitas tidak otomatis ditautkan ke detail lain.
- `GET /api/purchase-requests/items/fulfillable` hanya untuk superadmin/procurement.

### 2.5 Scope data

- `branch_warehouse_staff` hanya melihat daftar request miliknya sendiri dan mendapat 404 jika membuka request milik user lain (`findScoped`).
- Peran lain yang diizinkan melihat seluruh antrean.

---

## 3. Purchase Batch

Sumber: `app/services/compatibility_bridge_service.ts`, `app/controllers/purchase_batches_controller.ts`, `app/validators/purchase_batch.ts`.

### 3.1 Invariant bridge

`CompatibilityBridgeService` memiliki invariant `purchase_batches.id = purchases.id`. Setiap pembuatan/penghapusan batch berjalan dalam satu transaksi yang menulis/menghapus kedua baris sekaligus, sehingga tidak ada batch tanpa baris `purchases` (dan sebaliknya).

- Field batch: `batchNumber` (unik), `purchaseType` (`import`/`local`), `countries`, `departureDate`, `exchangeRate`, `targetCbm`, `grandTotalCbm`.
- `countries` dinormalisasi: trim, uppercase, buang duplikat dan kosong; `country` diisi kode pertama.
- Baris `purchases` mencerminkan: `purchaseNumber = BATCH/<batchNumber>`, `batchNumber`, `purchaseType`, `country`, `exchangeRate`, `targetCbm`, `grandTotalCbm`.
- Nomor batch unik; pelanggaran unique database (`23505`) diterjemahkan menjadi `BatchConflictError` status 409.
- Batch impor wajib punya minimal satu negara yang dikunjungi (validator Vine `requiredWhen('purchaseType','=', 'import')`, panjang kode 3 karakter). Form offline juga menolak impor tanpa negara.

### 3.2 Aturan edit dan hapus

- **Update batch** ditolak (409) jika sudah ada `supplier_purchases` yang memakai batch tersebut. Update menyinkronkan `purchase_batches` dan `purchases` (termasuk `purchase_number = BATCH/<batchNumber>`).
- **Delete batch** ditolak (409) jika sudah ada `supplier_purchases` atau `purchase_details` pada batch. Jika kosong, menghapus baris `purchases` lalu `purchase_batches` dalam satu transaksi.
- Audit: `purchase_batch.created`, `purchase_batch.updated`, `purchase_batch.deleted`.
- `ensureCompatibilityRow` adalah helper perbaikan yang membuat baris `purchases` hanya jika belum ada; tidak pernah membuat baris kedua untuk ID yang sama.

### 3.3 Total CBM

`SupplierPurchaseService.refreshBatchTotals` menghitung `SUM(purchase_details.total_cbm)` untuk batch dan menulis nilai yang sama ke `purchase_batches.grand_total_cbm` dan `purchases.grand_total_cbm` setelah finalisasi.

---

## 4. Pembelian Supplier dan Detail Pembelian

Sumber: `app/services/supplier_purchase_service.ts`, `app/services/purchase_detail_service.ts`, `app/services/purchase_status_service.ts`, `app/services/warehouse_read_repository.ts`, `app/controllers/supplier_purchases_controller.ts`, `app/validators/supplier_purchase.ts`.

### 4.1 Draft pembelian

- Nomor internal: `PS/YYYYMMDD/<8 karakter UUID uppercase>`.
- Header: `purchaseBatchId`, `supplierId`, `supplierInvoiceNumber` (opsional saat draft), `invoiceDate`, `currency` (3 huruf, di-uppercase), `exchangeRate` (> 0 jika diisi), `dueDate`, `notes`.
- `purchaseType` mengikuti batch, bukan input terpisah.
- Status awal: `status = draft`, `workflow_status = draft`, `inputMethod = 'simple'` (web) atau `'offline_capture'` (finalisasi offline), `totalAmount = 0`, `totalPaid = 0`.
- Item draft (`supplier_purchase_items`): `productId`, `qty` (bilangan bulat > 0), `pricePerUnit` (≥ 0), `targetWarehouseId`, `targetDivisionId` (keduanya wajib dan harus ada), `purchaseRequestItemId` opsional, `notes` opsional.
- Hanya pembelian berstatus `draft` yang boleh diubah header, ditambah/diubah/dihapus itemnya, atau dibatalkan (`lockDraft`).
- Setiap perubahan item menghitung ulang `total_amount = SUM(qty * price_per_unit)`.
- Audit untuk create/update/item add/item update/item delete/finalize/cancel.

### 4.2 Finalisasi

`SupplierPurchaseService.finalize(actor, purchaseId, options)` menerima `client` transaksi dan `finalizedAt` opsional (dipakai alur offline) serta callback `onDetailCreated` (dipakai untuk menautkan capture item).

Prekondisi:

1. Pembelian ada dan berstatus `draft`.
2. Punya `purchaseBatchId` dan batch ditemukan.
3. `supplierInvoiceNumber` terisi.
4. Minimal satu item.
5. Belum ada `purchase_details` untuk `supplier_purchase_id` tersebut (mencegah finalisasi ganda).
6. Setiap item punya `targetWarehouseId` dan `targetDivisionId`.
7. Produk item ditemukan dan punya `code`; kategori produk ditemukan dan punya `code`; warehouse dan division punya `code`.

Efek per item (dalam satu transaksi):

- `detailNumber` berurutan mulai 1 sesuai urutan `created_at` item.
- Kode detail dibentuk dengan format:

  ```text
  <product.code>/<category.code>/<batch.batchNumber>/<ddMMyyyy>/<detailNumber>/<warehouse.code>/<division.code>
  ```

  Tanggal memakai `finalizedAt` (zona waktu server/format `ddMMyyyy`); untuk offline memakai `fieldFinalizedAt` yang sudah divalidasi.

- `purchase_details` dibuat dengan `purchaseId = batch.id`, `supplierPurchaseId = purchase.id`, qty, supplier, currency, harga satuan, total, target warehouse/division, `cbmPerUnit` produk, `totalCbm = cbmPerUnit * qty`, `exchangeRate`, `purchaseDetailNumber`, `code`.
- **Snapshot BOM:** komponen produk (`product_components`) disalin ke `purchase_detail_components` (kode, nama, `quantityPerUnit`, `expectedQty = quantityPerUnit * qty`).
- **Link PR:** jika item membawa `purchaseRequestItemId`, divalidasi dan ditautkan seperti aturan di §2.4.
- Callback `onDetailCreated` dipanggil (offline memakainya untuk mengisi `purchasing_capture_items.purchase_detail_id`).
- `totalAmount` pembelian = jumlah total harga item.
- Pembelian menjadi `status = finalized`, `workflow_status = finalized`, `finalizedAt = finalizedAt` (atau waktu server).
- `refreshBatchTotals` memperbarui total CBM batch dan baris `purchases`.
- Audit `supplier_purchase.finalized` dengan total dan jumlah detail.

Pembatalan hanya untuk draft: `status = cancelled`, `workflow_status = cancelled`.

### 4.3 Aturan pembayaran (helper, belum ada route/UI)

`app/services/payment_rules.ts` menyediakan aturan domain yang sudah diuji unit:

- `normalizeBaseAmount`: amount harus > 0; jika mata uang sama dengan mata uang pembelian, nilai apa adanya; jika berbeda, `exchangeRate` wajib > 0 dan hasil = `amount * exchangeRate`.
- `assertPaymentWithinTotal`: total pembayaran setelah penambahan (dikurangi nilai yang diganti) tidak boleh melebihi `purchaseTotal`.
- Enum `PaymentMethod` memakai `cash`, `bank_transfer`, `credit`, `other`; `alipay` sengaja tidak dipakai dan `purchase_payments.method` tidak punya CHECK constraint di database sehingga validasi harus di aplikasi. Saat ini belum ada endpoint/UI invoice, payment, atau attachment (lihat `docs/progress.md`).

### 4.4 Monitoring dan status turunan detail

`PurchaseDetailService.detail(purchaseId)` (`GET /api/purchases/:id`) menggabungkan:

- batch, baris `purchases`, detail, marking code, supplier purchase;
- ringkasan penerimaan dari `WarehouseReadRepository.receiptSummary`: `received_qty = SUM(inbound_items.received_qty)` per `purchase_detail_id`;
- ringkasan penyimpanan dari `finishedStorageSummary`: `stored_qty = COUNT(stock_units)` dengan `stored_at IS NOT NULL`;
- `remainingQty = max(0, ordered - received)`; `receivedPercent` dibatasi 100%; `storedPercent = stored / received` dibatasi 100%;
- `fieldPhotos`: join `purchasing_capture_items` → `purchasing_capture_photos` untuk `purchase_detail_id` yang terhubung;
- `auditEvents` untuk resource purchase, detail, supplier purchase, dan marking code (limit 200, terbaru dulu).

Status turunan (`derivePurchaseStatus` di `app/services/purchase_status_service.ts`) tidak menambah kolom status baru:

| Kondisi                                                                     | Status turunan        |
| --------------------------------------------------------------------------- | --------------------- |
| Supplier purchase `cancelled`                                               | `cancelled`           |
| Supplier purchase `draft`                                                   | `draft`               |
| Tidak punya destination, tidak punya marking code, atau `orderedQty <= 0`   | `draft`               |
| `receivedQty <= 0` dan `measurementStatus` bukan `completed`/`not_required` | `pending_measurement` |
| `receivedQty <= 0` dan pengukuran `completed`/`not_required`                | `ready_for_inbound`   |
| `receivedQty > orderedQty`                                                  | `over_received`       |
| `receivedQty == orderedQty`                                                 | `received`            |
| `0 < receivedQty < orderedQty`                                              | `partially_received`  |

`WarehouseReadRepository` hanya membaca tabel milik Gudang (`inbound_items`, `stock_units`, `inbound_component_receipts`, `component_stock_lots`) dan tidak pernah menulis. `componentStorageSummary` memakai dua CTE terpisah agar beberapa penerimaan dan beberapa lot tidak saling mengalikan. Detail dengan penerimaan > 0 tetap memakai status penerimaan (`partially_received`/`received`/`over_received`) meskipun data ukur lama masih `pending`.

### 4.5 Batas data legacy

- Detail legacy tanpa `supplier_purchase_id` tetap bisa dibaca di detail purchase (supplier status default `finalized`), tetapi tidak bisa dipilih untuk membuat marking code (lihat §6).
- `docs/schema-baseline.md` mencatat 38 detail legacy tanpa `supplier_purchase_id` pada clone awal; backfill belum dilakukan.

### 4.6 Pengukuran lewat foto di web sebelum inbound & approval ke Master Data

Sumber: `shared/measure/photo_analysis.ts`, `inertia/components/photo_measure_analyzer.tsx`, `inertia/pages/purchase-batches/show.tsx`, `app/services/purchase_detail_service.ts`, `app/services/master_data_request_service.ts`, `app/controllers/master_data_requests_controller.ts`.

- **Pengukuran wajib sebelum siap inbound:** `derivePurchaseStatus` menerima `measurementStatus`; detail finalized dengan destination, marking code, qty > 0, dan belum diterima berstatus `pending_measurement` ("Menunggu pengukuran") sampai pengukuran `completed`/`not_required`. Aplikasi ini tidak menulis tabel inbound legacy; gerbang inbound di aplikasi ini berupa status/kesiapan yang ditampilkan dan `purchase_details.measurement_status`.
- **Analisa foto di web (`PhotoMeasureAnalyzer`):** dapat dipakai di modal **Pengukuran sebelum inbound** pada detail batch/pembelian dan di modal **Buat produk dari pengajuan** Data Master. Sumber foto: foto capture lapangan yang tertaut ke detail/pengajuan atau unggah/ambil foto baru dari browser (`accept="image/*" capture="environment"`). Foto unggahan hanya diproses lokal di browser dan tidak disimpan sebagai file baru. Kartu acuan: KTP/ATM (85,6 × 53,98 mm), A4 (297 × 210 mm), atau kustom (cm).
- **Alur analisa:** kualitas foto dinilai `assessImageQuality` (foto gelap/buram ditolak untuk deteksi otomatis dan diarahkan ke penandaan manual); kartu dideteksi otomatis `detectCardQuad` (gambar diskalakan maks. 1000 px). Bila kartu tidak terdeteksi/meragukan, pengguna menandai 4 sudut kartu manual (klik kiri-atas searah jarum jam). Pengguna memilih bentuk dan dimensi aktif, lalu menarik garis ujung-ke-ujung barang pada foto; `measurePhotoLine` memetakan garis lewat homografi kartu (`referenceCornersForQuad`, `computeHomography`, `distanceMm`), menolak garis pendek atau ukuran > 5000 mm. Nilai dapat dikoreksi manual; CBM dihitung otomatis (`cbmFromDimensionsMm`, π untuk tabung/bola). Tombol **Pakai hasil ukur** mengisi form pengukuran/dimensi produk.
- **Foto lapangan untuk pengukuran:** `GET /api/purchases/:id/field-photos/:photoId` (policy `viewPurchaseDetail`) menyajikan foto capture hanya jika foto milik item capture yang tertaut ke detail pada purchase tersebut; role gudang yang boleh melihat detail (termasuk main/branch warehouse staff) dapat memuat foto untuk dianalisa. `GET /api/master-data-requests` dan `:id` menyertakan `photos: [{ id, side }]` untuk pengajuan `offline_capture`.
- **Simpan pengukuran:** `PUT /api/purchases/:id/measurement` menerima input dimensi + opsional `source: 'warehouse' | 'web_photo'`; `method` tersimpan `photo_analysis` untuk `web_photo` (selain itu `warehouse`). Respons menambahkan `masterDataRequest: { id, status } | null`, `source`, `method`; detail pembelian menampilkan status pengajuan ukur terbaru (`measurementRequest`).
- **Sinkron pengajuan Master Data (satu transaksi):**
  1. bila ada pengajuan produk baru `offline_capture` berstatus `submitted`/`approved` yang item capture-nya tertaut ke detail, payload pengajuan diperbarui dengan bentuk & dimensi hasil ukur terbaru;
  2. selain itu, bila bentuk/dimensi/CBM berbeda dari master produk (shape atau cm dibandingkan setelah pembulatan 2 desimal, CBM 6 desimal), dibuat/diperbarui satu pengajuan `request_type='product'`, `source='warehouse_measurement'`, `source_entity_id=<purchaseDetailId>`, status `submitted`, payload `{ kind: 'dimension_update', productId, productName, purchaseId, purchaseDetailId, shape, lengthMm, widthMm, heightMm, diameterMm, cbmPerUnit, measuredAt, measuredBy }`; pengukuran berulang memperbarui pengajuan terbuka yang sama (tidak duplikat);
  3. bila nilai sudah sama dengan master, tidak membuat pengajuan (`masterDataRequest` null).
- **Approval:** `POST /api/master-data-requests/:id/approve-measurement` (policy review: superadmin/main_warehouse_supervisor) hanya untuk `source='warehouse_measurement'` status `submitted`; memperbarui `products.shape`, `length_cm`, `width_cm`, `height_cm`, `diameter_cm`, `cbm_per_unit`, mengubah request menjadi `fulfilled` dengan `resolved_master_id=productId`, mencatat audit `master_data_request.measurement_approved`. Produk hilang → 404; status lain → 409; source lain → 422. UI Pengajuan menampilkan ringkasan ukuran dan aksi utama **Setujui ukuran**; tolak tetap tersedia.
- **Produk baru dari lapangan:** modal **Buat produk** menampilkan `PhotoMeasureAnalyzer` dengan foto capture permintaan + unggahan baru; **Pakai hasil ukur** mengisi field bentuk/dimensi cm dan CBM di form; `createProductFromRequest` tetap membuat produk dan memenuhi pengajuan (hanya superadmin, tanpa perubahan aturan).
- **Tanpa migrasi/schema baru:** memakai kolom/table yang sudah ada (`purchase_details.measurement_status`, `purchase_detail_measurements.method/source`, `purchase_master_data_requests.source/payload`, `products.*`).

---

## 5. Master Data dan Pengajuan Master Data

### 5.1 Shared master data vs Purchase-owned

- `app/controllers/master_data_controller.ts` hanya membaca: produk, supplier, kategori, lokasi, person, kontak supplier, calculation templates/items/operands, dengan limit 2000 dan filter pencarian.
- Purchase-owned CRUD (hanya `superadmin`):
  - **Warehouse** (`warehouse_service.ts`): nama, kode, tipe `main`/`branch`, lokasi, deskripsi; kode unik case-insensitive; hapus ditolak 409 jika masih direferensikan oleh salah satu dari 17 kolom usage (stok, inbound/outbound, purchase details, request, supplier purchase item, floor plan, zone, dll.).
  - **Division** (`division_service.ts`): nama, kode unik case-insensitive, deskripsi; hapus ditolak jika dipakai purchase request, purchase detail, atau supplier purchase item.
  - **Product type** (`product_type_service.ts`): nama, kode unik case-insensitive, deskripsi; hapus ditolak jika dipakai produk.
  - **Unit** (`unit_service.ts`): nama unik case-insensitive, deskripsi; hapus ditolak jika dipakai produk.
- Semua create/update/delete mencatat audit event dengan old/new values.

### 5.2 Supplier quick create

`SupplierService.create` (dipanggil dari form pembelian dan finalisasi offline):

- Nama wajib; kota/alamat/mata uang opsional; mata uang di-uppercase.
- Jika kode diberikan: dicek unik case-insensitive; bentrok → 409 “Kode supplier ... sudah dipakai”.
- Jika kode tidak diberikan: generate `SUP-<6 karakter UUID uppercase>`, mencoba hingga 5 kali bila bentrok.
- Audit `supplier.created`.

### 5.3 Pengajuan master data (`purchase_master_data_requests`)

Sumber: `app/services/master_data_request_service.ts`, `app/controllers/master_data_requests_controller.ts`, `app/validators/master_data_request.ts`.

- Tipe: `product` atau `supplier`; payload bebas (divalidasi sebagai object), catatan opsional.
- Status: `submitted` → `approved` / `rejected` / `fulfilled`.
- `create`: semua user login; status awal `submitted`; audit `master_data_request.submitted`.
- `approve`: hanya dari `submitted`, oleh reviewer; mengisi `reviewedBy`, `reviewedAt`, catatan opsional.
- `reject`: hanya dari `submitted`, oleh reviewer, catatan wajib; status `rejected`.
- `fulfill`: dari `submitted` atau `approved`; `resolvedMasterId` wajib UUID dan **harus ada di tabel yang sesuai tipe** (`products` untuk product, `suppliers` untuk supplier); mengisi `resolvedMasterId`, reviewer, waktu; audit.
- `createProductFromRequest` (hanya `superadmin` lewat `MasterDataPolicy.create`):
  - request harus bertipe `product` dan berstatus `submitted`/`approved`;
  - kode produk wajib, unik case-insensitive; kategori wajib ada dan punya kode; tipe/satuan jika diisi harus ada;
  - nama diambil dari input atau payload; dimensi cm diambil dari input atau `payload.lengthMm/widthMm/heightMm ÷ 10`; `cbmPerUnit` memakai input atau `(L × W × H) / 1.000.000` bila > 0;
  - membuat baris `products`, mengubah request menjadi `fulfilled` dengan `resolvedMasterId = product.id`; audit `master_data_request.product_created`.
- `fulfill` dan `createProduct` memanggil `PurchasingCaptureSubmitService.resumeByRequest(requestId)` untuk melanjutkan finalisasi capture yang menunggu produk tersebut; kegagalan resume hanya dicatat di log, respons utama tetap sukses.
- Pengajuan dari lapangan memakai `source = 'offline_capture'` dan `source_entity_id = product_ref`, dengan unique index `(source, source_entity_id)` sehingga satu kandidat produk tidak membuat request ganda.

### 5.4 Foto produk Master Data & pemilih produk APK

- `GET /api/master/products?include=images` mengisi `front_image_path` dari foto produk `images` (`role = 'front'`) bila ada; bila belum ada, fallback ke foto capture produk (`purchasing_capture_photos` + `purchasing_capture_items.product_id`) dengan prioritas sisi `front → top → left → right → back → bottom` dan foto terbaru. `side_image_path` memakai `images` role `'side'`, lalu fallback capture sisi `right/left/back`. Foto `documentation`/`ruler` tidak dipakai sebagai foto produk.
- Path fallback web berbentuk `/api/master/products/photos/:id`; route terautentikasi ini memvalidasi UUID, memastikan foto terhubung ke item yang punya `product_id`, lalu menyajikan file dari `UPLOAD_PATH` (aman terhadap path traversal) dengan `Cache-Control: private, max-age=300`.
- `GET /api/purchasing/capture/bootstrap` dan `GET /api/mobile/capture/bootstrap` memakai fallback yang sama untuk `imageUrl`: `/api/purchasing/capture/photos/:id` (di APK dipetakan ke `/api/mobile/capture/photos/:id` dengan bearer token). `ProductThumb` mengambil path privat lewat `fetch` bertoken/bercookie lalu menampilkan blob; bila foto tidak ada/gagal dimuat tampil placeholder “Foto belum tersedia”.
- `ProductImage` di halaman Data Master menormalkan path relatif/absolut, me-remount saat path berubah, dan menampilkan placeholder `role="img"` saat path kosong atau gagal dimuat. `ProductThumbs` menampilkan **dua thumbnail** (depan dan samping) bila tersedia di tabel desktop maupun kartu mobile; bila salah satu sisi belum ada, slot sisi itu menampilkan placeholder; bila keduanya kosong hanya satu placeholder ringkas yang tampil.
- Setiap thumbnail yang tersedia adalah tombol 44 px berlabel `Perbesar foto <sisi>` yang membuka **modal pratinjau (lightbox) dengan zoom** (tombol Perkecil/Perbesar, putar, balik, Esc/tutup, klik mask) memakai `Image` preview AntD; fokus keyboard dikembalikan ke tombol pemicu saat modal ditutup. Aksi dan tombol tutup berlabel Bahasa Indonesia.

---

## 6. Marking Code

Sumber: `app/services/marking_code_service.ts`, `app/controllers/marking_codes_controller.ts`, `app/validators/marking_code.ts`, `docs/superpowers/specs/2026-12-11-marking-code-create-design.md`.

### 6.1 Format dan penomoran

- Kota yang diizinkan: `GZ`, `YW`.
- Metode pengiriman: `AIR`, `SEA`.
- Zona waktu tanggal pembelian: `Asia/Jakarta`, diambil dari `supplier_purchase.createdAt` di awal hari.
- Nomor batch disanitasi dengan mengganti `/` menjadi `-`.
- Format kode:

  ```text
  <CITY>/<BATCH>/LUMINA/<DDMMYYYY>/<METHOD>/<NNN>
  ```

- Nomor urut harian (`NNN`, 3 digit) diambil dari tabel `marking_code_daily_counters` dengan operasi atomik `INSERT ... ON CONFLICT (purchase_date) DO UPDATE last_number = last_number + 1 RETURNING last_number` di dalam transaksi.
- Unique constraint database: `marking_codes.code` unik dan `(purchase_date, running_number)` unik.

### 6.2 Aturan pemilihan detail

`POST /api/marking-codes`:

- `purchaseDetailIds` minimal 1, UUID, tidak boleh duplikat, semuanya harus ada.
- Semua detail harus:
  - berasal dari **satu supplier** yang sama;
  - berasal dari **satu supplier purchase** yang sama;
  - supplier purchase harus berstatus `finalized`;
  - supplier detail harus sama dengan supplier supplier purchase;
  - berasal dari **satu purchase/batch** yang sama;
  - batch purchase harus ada dan punya nomor.
- Detail legacy tanpa `supplier_purchase_id` tidak muncul di pilihan (`purchaseOptions` hanya supplier purchase finalized yang punya detail dengan supplier; `purchaseDetails` memfilter `supplier_id IS NOT NULL`).
- Total CBM dihitung dari jumlah `detail.totalCbm` (tidak menerima override dari client).
- `cartonQty` default = jumlah `qty` seluruh detail; bisa diisi manual ≥ 0.
- Snapshot header: `purchaseId`, `supplierId`, `cityCode`, `purchaseBatch`, `purchaseDate`, `prefix = LUMINA`, segmen, `shipmentMethod`, `supplierCode = '-'`, `runningNumber`, `totalCbm`, `cartonQty`, `codeParts`, `downloadCount = 0`, `createdBy`.
- Snapshot detail: `lineNo` berurutan, `qty`, `totalCbm`, `productId`, `supplierId`.
- Audit `marking_code.created`.

### 6.3 PDF, download, hapus

- `GET /api/marking-codes/:id/download` memuat marking code + detail + purchase + produk + unit, membuat QR dari kode (`qrcode`), merender PDF via Edge template + Chromium Playwright, lalu menaikkan `download_count` dan `last_downloaded_at`. Nama file `marking_code_<kode dengan / diganti ->.pdf`.
- `DELETE /api/marking-codes/:id` menghapus marking code (detail cascade) dan mencatat audit `marking_code.deleted`.
- Semua aksi memerlukan `manageMarkingCode` (superadmin/procurement).

---

## 7. Tracking Pembelian

Sumber: `app/services/purchase_tracking_service.ts`, `app/services/image_service.ts`, `app/controllers/purchase_tracking_controller.ts`, `app/controllers/images_controller.ts`, `app/validators/purchase_tracking.ts`, `docs/superpowers/plans/2026-12-12-purchase-tracking.md`.

### 7.1 Daftar, filter, ringkasan

`GET /api/purchase-tracking`:

- Mengambil `purchase_details` (limit 1–500, default 500), preload purchase, produk + unit, supplier, dan movement + location.
- Movement diurutkan `date ASC NULLS FIRST, created_at ASC, id ASC`; lokasi terakhir = movement terakhir dalam urutan itu (null jika belum ada movement).
- Filter:
  - `search`: nama produk (ILIKE);
  - `batch`: nomor batch purchase (ILIKE);
  - `locationId`: lokasi terakhir (subquery movement terakhir).
- Ringkasan dihitung dengan query terpisah atas **seluruh detail yang terfilter** (bukan hanya 500 baris yang ditampilkan): jumlah produk unik, total qty, total nominal, jumlah lokasi unik.
- Nominal IDR per detail: `totalPrice` → `totalUnitPrice` → `qty * pricePerUnit`; jika kosong semua, fallback `qty * product.basePrice`. Kurs: 1 untuk IDR; untuk non-IDR memakai `detail.exchangeRate` lalu `purchase.exchangeRate`, fallback 1.
- Detail tanpa `purchaseId` tetap tampil tanpa join crash.
- Daftar lokasi read-only diambil dari tabel `locations`, urut `sortOrder`, `name`.

### 7.2 Movement dan foto bukti

- Create movement: `purchaseDetailId`, `locationId`, `date` (`YYYY-MM-DD`), file bukti.
- Bukti wajib: minimal 1, maksimal 8 file; masing-masing valid, maksimal 10 MB, ekstensi `jpg/jpeg/png/webp`.
- Create berjalan dalam transaksi: membuat movement, menyimpan file + baris `images` (`ownerType = purchase_detail_movement`, path `${ownerType}/${ownerId}_${uuid}.${ext}`), mencatat audit. Jika gagal, file yang sudah tersimpan dihapus dan transaksi rollback.
- Update: `keepImageIds` opsional; jika tidak dikirim semua gambar lama dipertahankan. Setiap ID yang di-keep harus milik movement tersebut. Total gambar akhir harus 1–8. File lama yang dibuang dihapus setelah commit; file baru dihapus bila transaksi gagal. Audit `purchase_tracking.movement_updated`.
- Delete: menghapus baris gambar dan file setelah commit, menghapus movement, audit `purchase_tracking.movement_deleted`.
- Endpoint gambar (`/api/images`):
  - hanya owner type `purchase_detail_movement` dan movement yang ada;
  - upload maksimal 10 MB tipe yang sama, ditolak jika sudah 8 gambar;
  - delete ditolak jika hanya tersisa 1 gambar;
  - file disajikan lewat stream terautentikasi dengan `Cache-Control: private, max-age=60`.
- Semua aksi memerlukan `manageTracking` (superadmin/procurement). `locations` tetap read-only.

---

## 8. Audit Event

Sumber: `app/services/purchase_audit_service.ts`, `app/controllers/audit_events_controller.ts`, migration `1783700000002_create_purchase_audit_events.ts`.

- Tabel generik `purchase_audit_events`: `actorUserId`, `action`, `resourceType`, `resourceId`, `oldValues`, `newValues`, `requestId`, `ipAddress`, `createdAt`.
- Ditulis oleh service dalam transaksi yang sama dengan perubahan bisnis (bila `client` diberikan) sehingga audit tidak terpisah dari perubahan.
- `GET /api/audit-events`: filter `search` (action/resourceType/resourceId ILIKE), `action`, `resourceType`, `resourceId`; limit default 300, maksimal 500; preload actor; urut terbaru.
- `GET /api/audit-events/facets`: daftar action dan resourceType unik.
- Hanya untuk `PurchasePolicy.view` (superadmin/procurement).

---

## 9. Rekonsiliasi

Sumber: `app/services/reconciliation_service.ts`, `app/controllers/reconciliation_controller.ts`, `app/policies/reconciliation_policy.ts`.

### 9.1 Run rekonsiliasi

- Dijalankan manual (`POST /api/reconciliation/runs`), bukan scheduler. Waktu memakai zona `Asia/Jakarta`.
- Membuat `purchase_reconciliation_runs` berstatus `running` dengan `runDate`, `cutoffAt`, `startedBy`, `startedAt`.
- Memeriksa `purchase_details` yang supplier purchase-nya `finalized` dan `COALESCE(finalized_at, created_at) <= cutoff`.
- Data pembanding:
  - `ordered_qty = purchase_details.qty`;
  - `received_qty = SUM(inbound_items.received_qty)`;
  - `stored_qty = COUNT(stock_units)` dengan `stored_at IS NOT NULL`;
  - `purchase_id`, `target_warehouse_id`, `target_division_id`.
- Kandidat pengecualian yang diimplementasikan (`deriveExceptionCandidates`):
  - `over_receipt`: `received > ordered`, variance `received - ordered`;
  - `storage_gap`: `received > stored`, variance `received - stored`;
  - `missing_bridge`: `purchase_id` null;
  - `missing_master`: warehouse atau division tujuan kosong.
- Enum lain (`under_receipt`, `duplicate_candidate`, `total_mismatch`, `orphan_reference`) ada di tipe tetapi belum dihasilkan oleh service.
- Untuk setiap kandidat:
  - cari exception dengan `purchase_detail_id`, `exception_type`, dan status `open`/`acknowledged`;
  - jika ada, perbarui baris tersebut dengan `run_id` dan angka terbaru (`carriedForward++`);
  - jika tidak ada, insert exception baru berstatus `open`.
- Ringkasan run: `detailsChecked`, `exceptionsFound`, `carriedForward`, `byType`. Run diubah menjadi `completed` dengan `completedAt`; audit `reconciliation.run`.

### 9.2 Tindak lanjut temuan

- `listRuns`: 100 run terakhir dengan `exceptionsCount` dan `openCount`.
- `runDetail`: detail run + exception + purchase detail + product + owner.
- `acknowledge`: mengubah status menjadi `acknowledged`, mengisi `acknowledgedBy/At`, audit. Tidak membatasi status asal secara eksplisit.
- `resolve`: wajib `notes` (trim non-kosong); status `resolved`, mengisi `resolvedBy/At`, `resolutionNotes`, audit.
- Izin: lihat §1.2.

---

## 10. Pembelian Lapangan (PWA/APK Online & Offline)

Sumber utama: `inertia/offline/*`, `shared/*`, `app/services/purchasing_capture_service.ts`, `app/services/purchasing_capture_submit_service.ts`, `app/services/capture_photo_service.ts`, `app/controllers/purchasing_capture_controller.ts`, `app/controllers/mobile_auth_controller.ts`, `docs/handoff-2026-12-14-offline-purchasing.md`, `docs/manual-pembelian-offline-mobile.md`, `docs/progress.md`.

### 10.1 Prinsip dan batas

- **Dua APK terpisah:** **APK Online** (`id.dsi.purchaseonline`, `VITE_APP_MODE=online`) langsung terhubung ke server, wajib internet, tanpa draft/antrean/backup lokal (gerbang koneksi memblokir saat offline). **APK Offline** (`id.dsi.purchaseoffline`, `VITE_APP_MODE=offline`) memakai cadangan lokal IndexedDB: saat terhubung, pembelian/barang/foto tetap dikirim langsung ke server; saat koneksi terputus perubahan disimpan lokal dan disinkronkan otomatis saat online kembali, dengan draft dan backup/pulihkan. Server tetap pemilik validasi akhir, ID resmi, kode detail, dan record kanonik.
- **Satu pembelian lapangan = satu supplier purchase** saat finalisasi.
- **Idempoten:** UUID dari client untuk visit, item, foto, measurement; `purchase_capture_links` unik per `visit_id`; `clientMutationId` disimpan untuk retry submit.
- **Konflik terlihat:** versi optimistic; server mengembalikan 409 + snapshot `current`; tidak ada overwrite diam-diam.
- **Pemisahan data per pemilik:** semua record punya `ownerId`; bootstrap hanya mengembalikan data capture milik user yang login; akses record user lain → 404.
- **Dua runtime:** PWA web memakai cookie sesi + `X-XSRF-TOKEN`; APK (Online & Offline) memakai bearer token dan path `/api/mobile/...` (`inertia/offline/api.ts`, `runtime.ts`).
- **Service worker** hanya di build produksi/HTTPS; meng-cache shell dan aset, tidak pernah meng-cache `/api/*` (`public/offline-sw.js`, `docs/handoff-2026-12-14-offline-purchasing.md`).

### 10.2 Penyimpanan lokal (IndexedDB `purchase-field-v1`)

Dexie schema (`inertia/offline/store.ts`):

| Versi | Perubahan                                                                                                                                       |
| ----- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| 1     | Store `meta`, `masters`, `visits`, `items`, `photos`, `measurements`, `outbox`.                                                                 |
| 2     | Migrasi measurement lama: tambah `mode` (default `precise`), `shape` (`box`), `view` (`front`), `cardBox`, `objectBox`; data lama tidak hilang. |
| 3     | Item lama mendapat field varian `variantId/variantName/variantCode/variantGroup = null`.                                                        |
| 4     | Store baru `formDrafts`, `syncJobs`, `auditLog`; tidak ada tabel/field lama yang dihapus.                                                       |

Aturan record:

- `id` selalu UUID client; `version` naik setiap edit lokal; `dirty` dan `syncState` (`local`, `pending`, `syncing`, `synced`, `conflict`, `failed`).
- `ownerId` memisahkan data antar akun; `meta` menyimpan `user`, `deviceId`, `bootstrapSummary`, `lastBootstrapAt`, `measureShape:<itemId>`, `measureActiveTarget:<itemId>`, `photoException:<itemId>:<group>`, `photoBackup:<photoId>`, `measureGuideSeen`.
- `meta` juga menyimpan `dsi-purchase-theme` di `localStorage` (bukan IndexedDB) untuk tema terang/gelap.
- Menghapus item menghapus foto dan pengukuran item dalam satu transaksi. Menghapus pembelian menghapus item, foto, pengukuran, dan visit dalam satu transaksi.
- Menghapus foto **menandai** pengukuran yang memakai foto itu `stale = true` (tidak menghapus pengukuran); pengukuran stale hanya menghalangi kesiapan jika masih menjadi bukti terbaru untuk dimensi relevan pada bentuk dan target aktif (lihat §10.8). Setelah pengguna mengambil foto baru dan mengukur ulang dimensi tersebut, measurement non-stale yang lebih baru menggantikan stale lama sehingga tidak lagi memblokir.
- `recordAudit` best-effort (kegagalan audit tidak menggagalkan simpan utama), menyimpan maksimal 500 entri per pemilik (yang tertua dihapus), dan menyanitasi ringkasan: Bearer token/password/token/secret/authorization disamarkan, karakter kontrol dibersihkan, dipotong 180 karakter.
- `storageStatus`/`requestPersistentStorage` memakai Storage API; status ruang dianggap siap jika didukung, quota > 0, dan pemakaian < 80%.

### 10.3 Login, priming, dan kesiapan perangkat

- Login APK (`inertia/offline/login.tsx`): username/password dikirim ke `/api/mobile/login` dengan nama perangkat `Android · YYYY-MM-DD`; tombol nonaktif saat offline; token + nama perangkat disimpan di `localStorage`; login hanya perlu sekali saat online. Web memakai sesi server dari route `/purchasing/offline`.
- `prime()` memanggil `GET /api/purchasing/capture/bootstrap` (web `/api/purchasing/...`, APK `/api/mobile/...`):
  - master: supplier (limit 2000), produk (5000), varian (20000), batch (200), warehouse, division, kategori, tipe, unit;
  - flag `truncated` untuk supplier/produk/batch bila mencapai batas;
  - `captureTablesReady` mengecek keberadaan tabel capture;
  - `capture`: visit/item/photo/measurement/reference milik user (hanya untuk user tersebut).
  - respons disimpan ke `masters` (replace seluruh master lokal) dan `meta` (`user`, `bootstrapSummary`, `lastBootstrapAt`).
- `isPrimed()` = ada `user` dan `bootstrapSummary`. Bootstrap tidak mengimpor record capture server ke IndexedDB (hanya disimpan di respons; lihat batasan).
- Kesiapan aplikasi di tab Perangkat: aplikasi tersimpan (service worker/APK), data master, ruang penyimpanan < 80%, user login. `canCapture = Boolean(user && masterReady)`; master tetap disinkronkan sebagai sumber data online dan cadangan pencarian saat offline.
- Event `online` memicu prime bila belum siap dan menaikkan `syncTick`; event `offline` memperbarui status; `visibilitychange` ke visible memicu refresh/sync tick.
- Tidak ada logout untuk PWA web (sesi mengikuti server); APK punya tombol Keluar yang memanggil `/api/mobile/logout`, menghapus token dan `user` lokal.

### 10.4 Form pembelian, validasi, draft, dan peringatan duplikat

Sumber: `inertia/offline/visit_form.tsx`, `shared/purchase_validation.ts`, `shared/purchase_duplicate.ts`.

Validasi form pembelian (`validateVisitForm`):

- `name` wajib.
- Mode batch `existing`: `batchId` wajib; mode `new`: `batchNumber` wajib.
- `purchaseType = import` wajib punya minimal satu kode negara ISO 3 huruf yang valid (`parseCountryCodes` uppercase, dedupe).
- Mode supplier `existing`: `supplierId` wajib; mode `new`: `supplierName` wajib.
- Jika master warehouse tersedia, `warehouseId` wajib; jika master division tersedia, `divisionId` wajib.
- `targetCbm` opsional; jika diisi harus angka ≥ 0.
- `currency` wajib; `exchangeRate` opsional; jika diisi harus > 0.
- `departureDate`, `invoiceDate`, `dueDate` opsional; jika diisi harus format `YYYY-MM-DD`.
- **Draft parsial tetap boleh disimpan**; kelengkapan final digerbang oleh checklist kelengkapan saat submit.

Perilaku form:

- Draft otomatis disimpan ke `formDrafts` dengan debounce 500 ms, plus flush pada `pagehide`/`visibilitychange` (hidden). ID draft: `new:<ownerId>` untuk pembelian baru, `edit:<visitId>` untuk edit. Draft baru memakai ID visit stabil yang dibuat saat draft pertama ditulis.
- Draft rusak (parse gagal) dihapus otomatis dan form mulai dari awal; error penyimpanan (mis. kuota penuh) ditampilkan di status draft.
- `Buang draft` menghapus draft dan mengembalikan form ke data awal; pada edit, mencatat audit `draft_discarded`.
- `Kembali` menyimpan draft bila ada perubahan lalu kembali.
- Saat memilih batch existing, form menyalin tipe pembelian, negara, tanggal keberangkatan, dan kurs dari master batch. Saat memilih supplier existing, menyalin nama dan kota.
- Saat master warehouse/division hanya ada satu, form mengisi default otomatis (bila belum diisi).
- Negara dipilih lewat dropdown nama negara (urut abjad), ditampilkan sebagai chip yang bisa dihapus; kode ISO yang disimpan.
- Setelah validasi lolos, sebelum menyimpan dilakukan pemeriksaan duplikat lokal:

  `findDuplicateVisits` memberi skor dan alasan (threshold ≥ 40, maksimal 3 kandidat, urut skor tertinggi):

  | Kecocokan                            |                               Skor |
  | ------------------------------------ | ---------------------------------: |
  | Invoice sama + supplier sama         |                                100 |
  | Invoice sama saja                    |                                 45 |
  | Supplier sama + tanggal invoice sama |                                 60 |
  | Supplier sama + batch sama           |                                 50 |
  | Supplier sama + item mirip           | 30 + min(jumlah item sama, 3) × 10 |

  Nama produk/varian dinormalisasi lowercase dan spasi; supplier dicocokkan via ID jika keduanya punya ID, fallback nama. Peringatan bersifat **non-blocking**: pengguna bisa `Batal` atau `Tetap simpan` (menandai `duplicateConfirmedRef` lalu submit ulang).

- Saat pembelian baru disimpan: draft dihapus, audit `visit_created`, lalu aplikasi langsung membuat item pertama kosong dan membuka editor barang (`onSaved` → `addItemToVisit`) sehingga pengguna tidak singgah di ringkasan.
- Saat edit disimpan: versi visit naik (`visit.version + 1`), audit `visit_updated`, kembali ke detail.

### 10.5 Barang, varian, tambah varian, dan validasi item

Sumber: `inertia/offline/item_editor.tsx`, `shared/item_variant.ts`, `shared/purchase_validation.ts`.

Validasi item (`validateItemForm`):

- Mode produk `existing`: `productId` wajib; mode `new`: `name` wajib.
- Jika `variantCode` diisi, `variantName` wajib diisi.
- `qty` wajib bilangan bulat ≥ 1.
- `pricePerUnit` wajib diisi dan ≥ 0 (di UI, item baru menampilkan harga kosong meskipun nilai default record 0, sehingga checklist Harga belum selesai sampai diisi).
- Jika master warehouse tersedia, `targetWarehouseId` wajib; jika master division tersedia, `targetDivisionId` wajib.
- Dimensi yang diisi harus angka > 0 (cm); dimensi kosong boleh saat draft, tetapi kelengkapan akhir sesuai bentuk.

Aturan editor:

- Mode produk awal: item dengan `productId` → `existing`; item dengan `productRef` → `new`; item lama tanpa keduanya mengikuti ketersediaan master produk.
- Item baru mendapat `productRef` UUID; item dengan mode `new` tidak menulis `productId` sampai disetujui server.
- Urutan bagian editor barang: **Produk → Foto Produk → Jumlah & Harga → Varian + Foto Varian → Lengkapi nanti**. Pemilih produk terdaftar menampilkan produk dasar beserta **entri tiap varian** (master `product_variants` + varian lokal, dedupe nama lowercase); memilih entri varian langsung mengisi produk + varian. Bagian **Varian** berupa `<details>` yang **tertutup secara default** agar hemat ruang; ringkasan menampilkan status varian (`Tanpa varian` / `Varian (kode)`) dan chevron. Isi varian disusun ringkas: **(1) Tambah / pilih varian** dengan pemilih varian + input `Kode varian (opsional)` (placeholder `Contoh: MERAH-1`) **sejajar satu baris**; input kode nonaktif sampai varian dipilih. **(2) Ambil gambar varian**. **(3) Simpan varian** — tombol primer `Simpan varian` menyimpan varian + foto dan menampilkan `Varian tersimpan.` serta notice `Varian <nama> (<kode>) tersimpan.`; tombol berubah menjadi `Tersimpan` sebelum `Tambah varian lain` aktif. Progress chip editor: `Produk`, `Harga`, `Varian (opsional)`.
- Tata letak foto dibuat padat: **4 slot foto utama dalam satu baris grid 4 kolom** di semua lebar layar (bukan 2×2 kartu besar), tile ringkas (preview 4:3, label/status satu baris, tombol ambil 44 px, tombol hapus overlay di pojok), 3 foto lainnya 3 kolom saat dibuka, serta badge/requirement/hint dipersingkat agar satu bagian foto tidak memenuhi layar.
- **Zoom foto:** mengetuk/klik thumbnail foto (Foto Produk maupun Foto Varian) membuka modal `role="dialog"` `aria-modal="true"` berisi gambar besar dan caption; tombol tutup, tombol Escape, klik backdrop, dan focus trap/restore memakai `useDialogFocus`; tombol `Hapus foto` konfirmasi juga tersedia di modal (thumbnail tetap bersih dari tombol hapus overlay).
- Varian memakai **satu jalur saja** (tidak ada panel/chip tambah varian ganda): pemilih `SearchSelect` pada bagian Varian menampilkan varian produk di atas dan opsi ketik `+ Buat varian baru “…”`; memilih/membuat varian langsung mengisi `variantId/variantName/variantCode` pada item yang sama tanpa membuat item baru, lalu `Kode varian (opsional)` dan langkah 2 muncul. Jika produk diganti, varian lama dikosongkan.
  - `variantOptionsFor` mengambil master `product_variants` + varian lokal dengan nama dinormalisasi lowercase (dedupe) untuk produk yang dipilih di bagian Produk; tidak ada pemilih produk ulang di bagian Varian.
  - `variantGroup` diisi nama produk induk; snapshot nama/kode/ID disimpan di item.
  - `PhotoGrid` varian hanya dirender setelah `variantName` terisi; memakai `photoScope='variant'` sedangkan foto produk `photoScope='product'` (foto lama tanpa field dianggap produk). Kedua grid punya count, riwayat, kamera, dan hapus terpisah; total foto pembelian menghitung keduanya.
- Langkah **Simpan varian** (langkah 3): tombol primer `Simpan varian` memanggil `persist` + sinkronisasi, menampilkan notice `Varian <nama> (<kode>) tersimpan.`, mengubah tombol menjadi `Tersimpan` (disabled), menampilkan status `Varian tersimpan.`, dan membuka modal konfirmasi `Varian tersimpan` (tombol `Tambah varian lain` dan `Tutup`; Escape/backdrop menutup) agar pengguna tahu varian sudah tercatat; perubahan foto varian atau kode/nama varian mengembalikan status belum tersimpan agar pengguna bisa menyimpan ulang. Tombol `Tambah varian lain` baru aktif setelah varian tersimpan. Klik **Tambah varian lain** menyimpan item saat ini lalu membuat item saudara baru dari `duplicateVariantSeed` dengan snapshot varian kosong (`variantName/variantCode/variantId = null`) dan tanpa menyalin ID, foto produk, foto varian, pengukuran, atau metadata sinkronisasi; item saudara menjadi draft dirty/pending dan dibuka di bagian Varian (`/photos`) agar pengguna memilih varian berikutnya lalu mengulang langkah 1–3 cepat untuk SLA per SKU. Audit `item_created` dicatat untuk item saudara.
- Autosave item: perubahan memicu debounce 600 ms → `persist` menyimpan item, `touchVisit` (menandai visit dirty/pending), dan `recordCorrections`; catatan status `Perubahan tersimpan otomatis.` / `Menyimpan perubahan otomatis…` tampil di atas tombol bawah; unmount menyimpan bila form berbeda dari snapshot terakhir (tidak menyimpan ulang bila tidak ada perubahan); `flushAndBack` hanya menyimpan bila berubah.
- `recordCorrections`: jika pengguna mengubah angka dimensi manual setelah ada pengukuran foto aktif, nilai asli tetap di `measuredMm`, selisih dicatat di `correctedMm`, versi measurement naik +1, dirty/pending. Jika nilai kembali sama dengan `measuredMm`, `correctedMm` dikosongkan. Badge UI: `Dari foto (±)` untuk measurement tanpa koreksi, `Dikoreksi` bila ada `correctedMm`.
- Foto:
  - bentuk barang (`box`, `cylinder`, `sphere`, `irregular`) disimpan di meta `measureShape:<itemId>`; bentuk menentukan dimensi wajib (`kindsForShape`) dan kelompok foto minimum (`photoRequirementGroups`).
  - setelah semua foto wajib lengkap dan belum ada dimensi terisi, layar ukur dibuka otomatis sekali per siklus foto (`autoMeasureRef`).
  - tombol `Ukur dari foto` nonaktif bila foto wajib belum lengkap; angka tetap bisa diisi manual.
- Tombol bawah editor: `Selesai & tambah barang` (membuat item kosong baru) dan `Selesai` (kembali ke detail); keduanya memvalidasi dulu dan memakai kunci in-flight; catatan di atas tombol menegaskan perubahan sudah tersimpan otomatis. Pemberitahuan peringatan bila foto wajib belum lengkap.
- **Peringatan berbentuk modal:** kegagalan validasi item/pembelian (`Perlu dilengkapi`), peringatan pembelian mirip (`Pembelian mirip sudah ada`), error global/submit/sinkron/login (`Terjadi kesalahan`), dan konfirmasi `Varian tersimpan` memakai `AlertModal` (`role="alertdialog"`, `aria-modal`, focus trap/restore, Escape/backdrop/tombol tutup) di `ui.tsx`; pesan per field tetap tampil inline di form sebagai pendamping.
- `Hapus barang`: konfirmasi dialog; menghapus item + foto + pengukuran, `touchVisit`, audit `item_deleted`.
- Judul item = `itemDisplayName(name, variantName)` → `"Nama — Varian"` bila varian ada.

### 10.6 Foto, kamera, dan salinan Galeri

Sumber: `inertia/offline/photo_grid.tsx`, `camera_capture.tsx`, `photos.ts`, `photo_backup.ts`, `shared/photo_backup.ts`, `shared/measure/workflow.ts`, `android/app/src/main/java/id/dsi/purchaseoffline/PhotoBackupPlugin.java`.

- Enam sisi: `top`, `bottom`, `left`, `right`, `front`, `back` (label Atas, Bawah, Kiri, Kanan, Depan, Belakang).
- Kelompok foto minimum per bentuk (`photoRequirementGroups`):
  - `box`/`irregular`: `[top,bottom]` + `[front,back,left,right]` (salah satu dari tiap grup);
  - `cylinder`: `[front,back,left,right]` + `[top,bottom]`;
  - `sphere`: salah satu dari semua enam sisi.
- `photoSideRequirement` menandai sisi pertama dari grup yang belum terpenuhi sebagai `required`; sisi lain dalam grup yang sama `optional`; sisi yang sudah ada `satisfied`.
- Target ukur per foto: `item` (Barang), `package` (Kemasan), `part` (Bagian set dengan nama; key `part:<nama lowercase>`). Foto target berbeda disimpan berdampingan dan tidak saling menimpa; target default Barang.
- Foto dapat berasal dari kamera dalam aplikasi atau kamera sistem/file picker; file asli dibatasi 25 MB; gambar dikompres ke sisi terpanjang maksimal 1600 px, JPEG kualitas 0.82, lalu dihitung SHA-256.
- **Multi foto per sisi:** penyimpanan mengizinkan beberapa foto untuk sisi yang sama; tile menampilkan foto terbaru (`latestForSide`), sedangkan daftar riwayat menampilkan semua foto target aktif. Menghapus foto menandai measurement yang memakai foto itu `stale`.
- Foto disimpan ke IndexedDB lebih dulu (blob + metadata); kegagalan salinan eksternal tidak menghilangkan foto dari draft.
- **APK Android — salinan Galeri:**
  - plugin native `PhotoBackupPlugin` menulis ke MediaStore `Pictures/Pembelian Lapangan` dengan nama stabil `pembelian-<photoId>.<ext>`, membaca ulang byte, mencocokkan SHA-256/ukuran, dan mendekode gambar;
  - setelah foto tersimpan lokal, salinan Galeri diverifikasi di latar belakang (`ensurePhotoCopy({ fresh: true })`), status tile `Memeriksa salinan…` → `Foto aman di HP` atau perlu disalin; pengambilan foto tidak menunggu penyalinan;
  - status aman hanya jika record IndexedDB valid (magic format + ukuran + hash) dan file eksternal valid (exists + decode + ukuran + hash); flag meta lama tidak dipercaya sendirian;
  - rekonsiliasi setelah proses terputus mencari file dengan nama stabil dan mencocokkan hash; file yang hilang mengubah status menjadi perlu cadangan; `backfillPhotoBackups` menyalin massal;
  - pemeriksaan ulang berjalan saat item/detail dibuka dan saat aplikasi kembali aktif (`visibilitychange`); plugin membersihkan baris MediaStore duplikat/setengah jadi dengan nama sama;
  - menghapus foto/item tidak menghapus salinan Galeri (arsip).
- **PWA web:** file diunduh ke folder Download dan **tidak pernah diklaim aman di HP** karena tidak bisa diverifikasi otomatis; status `local-only`; tidak memblokir submit.
- **Kamera dalam aplikasi (`camera_capture.tsx`):**
  - membuka kamera belakang dengan satu permintaan `getUserMedia` utama (`facingMode ideal environment`, `width/height ideal 1280×960`, `resizeMode ideal none`); hanya bila constraint ditolak (`OverconstrainedError`/`NotSupportedError`/`TypeError`) baru mencoba `{ facingMode: 'environment' }` lalu `{}` — tidak ada buka-tutup ulang kamera untuk `resizeMode`; bila track melaporkan `crop-and-scale`, `applyConstraints({ resizeMode: ideal none })` dipanggil tanpa menunggu/menutup stream;
  - batas waktu permintaan kamera 4,5 dtk saat izin sudah diberikan (12 dtk saat izin masih `prompt` agar pengguna sempat menjawab dialog; fallback 7 dtk bila Permissions API tidak tersedia). Timeout menampilkan pesan “Kamera lambat merespons” dengan tombol **Coba lagi** dan fallback kamera sistem/pilih foto;
  - status `ready` menunggu metadata video siap (maksimal 2 dtk) tanpa menunggu promise `video.play()`; stage mengikuti rasio stream dan viewport (`ResizeObserver`), overlay panduan dihitung dari posisi header/kontrol aktual;
  - tombol ambil baru tampil setelah pratinjau siap; fallback ke kamera sistem/pilih foto selalu tersedia;
  - saat capture: frame digambar ke canvas maksimal 1600 px, stream dihentikan sebelum encoding, JPEG di-encode satu kali, kualitas gambar dinilai paralel (`assessImageQuality`: luminance, contrast, sharpness). Jika kualitas `rejected`, pengguna masuk layar review dengan pilihan `Tetap pakai foto ini` atau `Ambil ulang`; jika lolos langsung `onCapture`;
  - error `QuotaExceededError` menampilkan pesan memori penuh; track kamera selalu dihentikan saat keluar/fallback.

### 10.7 Pengukuran dari foto

Sumber: `shared/measure/*`, `inertia/offline/measure_screen.tsx`, `measure_sets.ts`, `measure_guide.tsx`, `docs/progress.md` (14–20 Des 2026).

#### Target, bentuk, dan pemetaan dimensi

- Target: Barang, Kemasan, Bagian set (nama bebas).
- Bentuk:
  - `box`: dimensi `length`, `width`, `height`;
  - `cylinder`: `diameter`, `height`;
  - `sphere`: `diameter`;
  - `irregular`: `length`, `width`, `height` (kualitas hasil `estimate`).
- Pemetaan sisi foto → dimensi (`dimensionKindsForPhotoSide` / `preciseDimensionValuesForSide`):
  - `sphere`: semua sisi → `diameter` (rata-rata lebar/tinggi pada mode presisi);
  - `cylinder`: atas/bawah → `diameter`; sisi lain → `diameter` + `height`;
  - `box`/`irregular`: atas/bawah → `length` + `width`; kiri/kanan → `width` + `height`; depan/belakang → `length` + `height`.
- `measurementView(side)`: kiri/kanan → `side`; lainnya → `front`.

#### Mode pengukuran

- **Mode garis (`line`, default):**
  - kartu acuan: KTP/ATM `85,6 × 53,98 mm`, kertas A4 `297 × 210 mm`, atau kustom (cm); kartu boleh potret atau mendatar;
  - deteksi kartu otomatis offline pada foto (sisi terpanjang 1000 px) memakai `detectCardQuad` (Sobel + Hough + validasi rasio/perspektif/edge support; menolak kandidat ambigu dan gambar buram/gelap/datar);
  - jika kartu terdeteksi: sudut kartu dapat digeser; **sisi acuan selalu dihitung otomatis** dari geometri quad (`referenceSideForQuad`); pengguna tidak memilih sisi manual; tombol `Garis kartu manual` tersedia untuk membuang deteksi;
  - jika manual: pengguna menarik garis pada sisi kartu lalu memilih sisi panjang/pendek (`referenceSide`); `referenceSideForLine` memilih otomatis berdasarkan orientasi garis bila belum dipilih; garis kartu minimal 8% lebar foto;
  - setelah garis kartu selesai, aplikasi otomatis pindah ke langkah garis barang; setelah garis barang selesai, mode gulir (`scrollMode`) aktif otomatis agar geser layar tidak menarik garis; tombol `Gulir`/`Gambar` 44 px untuk toggle;
  - hasil garis dihitung dengan perbandingan panjang garis barang terhadap sisi kartu yang diketahui (`measureLineMm`), atau homografi bila kartu terdeteksi; **kualitas selalu `estimate`** (“Estimasi”);
  - batas ukuran: hasil > 5000 mm ditolak; garis minimal 24 unit pada viewport; `assessLineView` menolak garis kartu < 8% lebar atau garis barang tidak valid, dan memberi `fair` bila garis acuan terlalu miring (>25% minor/major).
- **Mode presisi (`precise`, opsional):**
  - tandai 4 sudut kartu berurutan (kiri-atas lalu searah jarum jam) dan gambar kotak mengelilingi barang;
  - homografi 4 titik (`computeHomography`) + `boundingBoxMm` menghitung lebar/tinggi kotak dalam mm;
  - `assessView` menilai kelayakan: kartu harus konveks; lebar kartu < 8% → rejected; tilt > 12° → rejected; skala X/Y mismatch > 12% → rejected; 5–12% atau kartu < 12% atau area < 2% atau edge ratio > 2.2 atau tilt > 5° → `fair`; hasil di bawah 8% atau non-konveks ditolak;
  - nilai dimensi dipetakan sesuai bentuk dan sisi foto;
  - hasil disimpan sebagai measurement dengan `mode = precise`, `points.corners`, `start/end`, target; kualitas dari `assessView`.

#### Cek posisi kartu dan konfirmasi

- `assessCardQuadPlacement` memeriksa:
  - **Kartu terlihat utuh & cukup besar:** sudut konveks, tidak terpotong margin 0.5%, lebar kartu ≥ 15% (pass), 8–15% (warn), < 8% (fail);
  - **Bentuk kartu lurus & wajar:** rasio sisi vs aspek kartu, perspektif, sudut; toleransi fail/warn tertentu (mis. aspect error > 35% atau perspektif > 2.4 atau sudut < 35°/>145° → fail; > 16%/>1.5/<55°/>125° → warn);
  - **Sisi kartu lurus & jelas** (bila piksel tersedia): sampling gradien lokal 18 titik per sisi; coverage/polarity/residual menentukan pass/warn/fail (pass: avg coverage ≥ 0.72, min coverage ≥ 0.55, avg polarity ≥ 0.68, max residual ≤ 1.8; fail: avg coverage < 0.45, min coverage < 0.3, avg polarity < 0.55, atau max residual > 2.2);
  - **Jarak garis/kotak ukur:** jika garis barang > 2.6× sisi terpanjang kartu (atau > 4× garis kartu manual) → warn “Garis ukur dekat dengan kartu”;
  - mode garis manual selalu memberi warn bahwa bentuk kartu tidak dicek otomatis.
- **Konfirmasi wajib:** pengguna harus mencentang “Kartu sejajar dengan sisi barang & sama jauh dari kamera.” sebelum lanjut/lihat hasil. Ada cek `fail` → tombol lanjut menolak dengan pesan; konfirmasi belum dicentang → menolak.
- Jika kartu terdeteksi, sisi acuan ditampilkan read-only (“Sisi atas kartu = sisi pendek/panjang”). Panduan kamera/layar ukur menekankan kartu boleh mendatar atau tegak selama **sejajar** dengan sisi barang dan **sama jauh dari kamera**, bukan di depan/belakang barang.

#### Interaksi, hasil, set tersimpan, koreksi

- Zoom 1–4× (tombol dan cubit dua jari), pan/geser foto saat zoom, loupe 128 px saat menarik ujung garis/sudut kartu/kotak; handle besar; grid 3×3 saat menggambar; `prefers-reduced-motion` dihormati. Saat layar ukur pertama dibuka atau panduan ditutup, viewport foto digulir ke tampilan awal agar foto terlihat tanpa perlu scroll manual di layar 390×844.
- `Panduan ukur` 4 layar tersedia lewat tombol `?`; tidak lagi menghalangi otomatis saat pertama buka; status `measureGuideSeen` disimpan di meta; panduan offline tanpa aset eksternal.
- Setelah satu pengukuran, panel hasil menampilkan status `Ukuran belum lengkap (x/y)` dengan tombol lanjut untuk dimensi yang kurang (otomatis memilih foto yang mendukung dimensi tersebut) sampai `Semua ukuran sudah terisi (y/y)`.
- Angka dapat diedit manual di layar hasil; CBM preview dihitung dari bentuk (kotak L×W×H, tabung `(diameter² × height) / 1e9` tanpa faktor π, bola `diameter³ / 1e9`, dengan nilai mm dibagi 1e9 untuk m³); label “Bukan angka final untuk data produk”.
- `Terapkan ke barang` mensyaratkan semua foto wajib target aktif lengkap (`photosReady`); angka harus 0–500 cm; nilai disimpan ke item (mm) dan target aktif disimpan di meta `measureActiveTarget:<itemId>`.
- Set ukur tersimpan (`groupMeasurementSets`): dikelompokkan per target; measurement stale dan kind non-dimensi diabaikan; untuk tiap kind dipilih row terbaru; set bisa diterapkan ulang lewat `Pakai ukuran ini`; set target lain tetap tersimpan sebagai bukti.
- Semua measurement disimpan di IndexedDB dengan `measuredMm` (hasil foto), `correctedMm` (koreksi manual), `quality`, `method`, `photoId`, `photoSha256`, `stale`, `version`, `dirty`, `syncState`. `photoSha256` dipakai untuk mendeteksi foto berubah.
- Batas server untuk measurement: kind `length/width/height/diameter/custom`; mode `line/quick/precise`; shape `box/cylinder/sphere/irregular`; view `front/side`; quality `good/fair/estimate/rejected`; method `photo_manual/photo_marker`; `measuredMm` dan `correctedMm` > 0 dan ≤ 5000; points tervalidasi 0..1; reference width/height > 0 ≤ 5000. Server **tidak menghitung ulang** homografi; nilai dan titik disimpan sebagai bukti/audit.

### 10.8 Kelengkapan dan penyelesaian pembelian

Sumber: `shared/measure/workflow.ts`, `inertia/offline/completeness.ts`, `visit_detail.tsx`, `app.tsx`.

`assessVisitCompleteness(visit, items)` memeriksa:

1. **Header:** batch (`batchNumber`), supplier (`supplierName`), invoice (`supplierInvoiceNumber`), kurs (wajib bila `currency !== 'IDR'`), tujuan default (`warehouseId` + `divisionId`).
2. **Minimal satu barang.**
3. **Per barang:**
   - produk terdaftar (`productId`) atau kandidat produk baru (`productRef`) wajib ada, nama barang wajib terisi, qty bilangan bulat ≥ 1, varian berkode wajib bernama, serta gudang & divisi tujuan barang terisi; barang placeholder kosong (`Barang baru` tanpa produk) menjadi issue `item:data:<id>` dan kartu barang ditandai `Belum lengkap`;
   - bentuk dari meta `measureShape:<itemId>`, fallback heuristik item lama (diameter tanpa length/width + height → `cylinder`; diameter tanpa length/width tanpa height → `sphere`; selain itu `box`);
   - target aktif dari meta `measureActiveTarget:<itemId>` (default `item`);
   - foto dihitung hanya untuk target aktif;
   - kelompok foto minimum sesuai bentuk; grup yang sudah diberi pengecualian (`photoException:<itemId>:<group>`) dipindahkan dari `blockedPhotoGroups` ke `exceptedPhotoGroups`;
   - dimensi wajib sesuai bentuk harus > 0;
   - measurement `stale` dihitung hanya untuk kind yang relevan dengan bentuk saat ini, target aktif, dan yang masih menjadi measurement **terbaru** untuk kind tersebut; stale yang sudah digantikan measurement non-stale lebih baru diabaikan (fungsi `staleMeasurementKindCount` di `shared/measure/workflow.ts`);
   - gudang & divisi tujuan barang harus terisi;
   - di Android (`nativeBackup`), setiap foto harus punya salinan Galeri terverifikasi; foto yang belum/tidak valid menjadi issue `backup` dan menghalangi `ready`. Di PWA tidak ada kewajiban ini.
4. **Exception “Lanjut tanpa foto”:** pengguna dapat menandai grup foto tertentu sebagai dikecualikan (konfirmasi dialog). Grup tersebut tidak lagi memblokir submit dan item bisa `ready` bila dimensi lengkap, tetapi status foto barang tetap ditandai “Perlu foto (dilewati)” dan dimensi tetap wajib diisi manual. Exception dapat diubah lagi dari daftar kekurangan.
5. `checks` menampilkan daftar syarat (batch, supplier, invoice, kurs, tujuan, minimal barang, dimensi, foto, stale, tujuan barang, salinan foto di Android); `issues` menampilkan item yang perlu diperbaiki dengan aksi langsung (ubah pembelian, tambah barang, buka foto, isi ukuran, salin ke Galeri, ukur ulang).
6. `ready = issues.length === 0`.

Perilaku `VisitDetail`:

- `readOnly` bila `submitStatus` `finalized` atau `pending_review`; detail mengunci edit/hapus dan menampilkan status selesai/menunggu persetujuan.
- Barang dikelompokkan per produk induk (tanpa menggabungkan data/foto); grup dengan >1 item menampilkan jumlah varian.
- Ringkasan header, status sinkron per transaksi, tombol `Coba lagi` bila gagal, kartu salinan foto Galeri (Android) dengan retry/backfill, daftar kekurangan, checklist terlipat, panel peringatan duplikat (`Batal` / `Tetap selesaikan`), dan timeline audit.
- Tombol `Selesaikan Pembelian` tetap aktif (kecuali sedang submit) agar klik selalu memberi peringatan modal yang jelas—offline, daftar kekurangan, atau blocker server—alih-alih tombol diam; pada status `pending_review` tombol menjadi `Periksa status`; pada `conflict`/`failed` menjadi `Coba lagi` dengan kartu status `Pembelian perlu diperbaiki` yang menyebut blocker.
- Perubahan data pembelian/barang/foto (`touchVisit`) atau simpan ulang form pembelian membersihkan status `conflict`/`failed` lama beserta `submitMessage`/`submitBlockers`, sehingga setelah pengguna memperbaiki data, peringatan lama tidak tertinggal dan penilaian kelengkapan dihitung ulang.
- Hasil submit non-final/non-pending-review menampilkan modal error berisi pesan server + seluruh blocker; kartu status tetap tersedia sebagai ringkasan persisten yang hilang setelah data diperbaiki.
- Hapus pembelian: konfirmasi dialog menyebut jumlah barang/foto; menghapus visit + item + foto + measurement, draft edit, mencatat audit, kembali ke beranda.
- `submitVisit` di `app.tsx`:
  1. harus online;
  2. kecuali `pending_review` atau sudah dikonfirmasi, cek duplikat lokal (threshold sama) dan tampilkan panel peringatan bila ada;
  3. kecuali `pending_review`, jalankan `assessVisitCompleteness`; jika belum siap, tampilkan pesan dan berhenti;
  4. jalankan `syncLocalDrafts` untuk seluruh data owner; jika ada konflik/gagal/skipped, tampilkan error dan berhenti;
  5. ambil visit terbaru; buat `clientMutationId` dan `fieldFinalizedAt` bila belum ada, simpan ke visit **sebelum** request agar retry memakai nilai sama;
  6. kirim `POST .../visits/:id/submit` dengan `clientMutationId`, `deviceId`, `fieldFinalizedAt`, `version`, dan `resume: true` bila status lokal `pending_review` (tombol `Periksa status`); untuk submit biasa `resume` tidak dikirim;
  7. simpan status hasil (`finalized`/`pending_review`/`conflict`/`failed`), pesan, blockers, `supplierPurchaseId`, batch/supplier ID, `submittedAt`, `fieldFinalizedAt`; catat audit `submit_succeeded`/`submit_failed`; perbarui beranda.

### 10.9 Sinkronisasi, antrean, retry, dan konflik

Sumber: `inertia/offline/sync.ts`, `sync_queue.ts`, `shared/sync_retry.ts`, `api.ts`.

#### Definisi dirty dan urutan

- Record dianggap dirty jika `dirty && syncState !== 'conflict' && syncState !== 'synced'`.
- Data dikelompokkan per `visitId`: visit → item → foto (hanya yang punya blob) → measurement (hanya yang tidak `stale`).
- Urutan grup: `visit.updatedAt` paling lama dulu.
- Single-flight per owner: pemanggilan sync kedua saat proses berjalan mengembalikan promise yang sama.

#### Per record

- Tandai `syncing`; kirim `PUT` (visit/item/measurement) atau multipart `PUT` foto.
- Sukses: jika `updatedAt` lokal masih sama dengan saat dikirim → simpan versi/path/hash server, `dirty=false`, `syncState='synced'`; jika record berubah saat request berjalan → tetap `pending` dan dihitung `skipped`.
- `409`: `syncState='conflict'`, `conflictServer` diisi snapshot `current`, dihitung konflik.
- Error lain: `syncState='failed'`, `syncError` diisi pesan.
- Foto: server menghitung SHA-256 sendiri; upload ulang hash sama idempoten; hash beda mengganti file lama.

#### Klasifikasi kegagalan dan retry

`classifySyncFailure`:

- tanpa status / jaringan → `transient`;
- 401/403 → `auth`;
- 409 → `conflict`;
- 408/429/5xx → `transient`;
- 4xx lainnya → `permanent`.

Perilaku job per pembelian (`syncJobs`):

- `auth`: record dikembalikan ke `pending`, job dipause (`failed`, `lastFailureKind='auth'`, `nextAttemptAt=null`, tanpa auto-retry); di APK token dihapus dan user diminta login lagi.
- `transient`: menghentikan sisa record dalam grup (`aborted`), job `failed`, `attempts+1`, `nextAttemptAt = now + backoff` dengan delay `[15s, 30s, 60s, 120s, 300s]` ±10% jitter (attempt 1 memakai 15s); auto-retry dijadwalkan.
- `permanent`/`conflict`: job `failed` tanpa auto-retry; `conflict` menyimpan snapshot server.
- Jika ada record `skipped` tanpa failure: job `pending`, `nextAttemptAt = now + 2s` (karena data berubah saat dikirim).
- Jika semua sukses: job `sent`, `attempts=0`, `nextAttemptAt=null`, `lastError=null`; audit `sync_succeeded` jika ada perubahan terkirim.
- Status tampilan (`displaySyncStatus`): job `syncing` → Mengirim; visit `conflict` → Gagal; job ada → status job; visit `synced` → Terkirim; visit `syncing` → Mengirim; visit `failed` → Gagal; selain itu Belum dikirim.
- Badge bottom nav memakai jumlah **transaksi** belum dikirim (`filterCounts.unsent`), sedangkan tab Sinkron menampilkan total baris perubahan (`pendingSyncCount`); measurement `stale` tidak dihitung oleh `pendingSyncCount` karena `sync_queue` sengaja melewatinya.

#### Pemulihan dan penjadwalan

- `recoverInterruptedSync` saat app dibuka: record berstatus `syncing` dikembalikan ke `pending`; job `syncing` diubah menjadi `failed` dengan `lastFailureKind='transient'`, `nextAttemptAt=now`, `attempts≥1`.
- `reconcileSyncJobs`: menyelaraskan job dengan dirty record nyata:
  - dirty tanpa job → buat job `pending`;
  - job `sent` tetapi record dirty → reset ke `pending`;
  - job `syncing` → `pending`;
  - job tanpa dirty record tetapi data masih ada → `failed` permanent (“Data belum lengkap atau berkonflik…”);
  - job untuk data yang sudah dihapus (dan bukan `sent`) → hapus.
- `planAutoSync`: hanya job dengan `nextAttemptAt` tidak null dan bukan `auth`/`conflict`/`permanent`; job yang sudah jatuh tempo dijalankan; selain itu timer dijadwalkan sampai `nextAttemptAt` terdekat. Efek `user/online/syncing/syncTick/drafts/local/syncJobs` memicu perencanaan ulang.
- Tombol `Kirim sekarang` menjalankan sync manual semua perubahan; tombol `Coba lagi` per transaksi menjalankan sync hanya untuk `visitId` tersebut.

### 10.10 Finalisasi server dan review produk

Sumber: `app/services/purchasing_capture_submit_service.ts`, `purchasing_capture_service.ts`, `capture_photo_service.ts`, `app/controllers/purchasing_capture_controller.ts`.

#### Validasi upsert capture

- Semua endpoint capture memerlukan `manageFieldPurchase` (superadmin/procurement). Item/measurement/foto dicek kepemilikan lewat visit milik aktor.
- **Visit:** `id` UUID; `version` bilangan bulat ≥ 1 (default 1); `name` wajib (max 200); `purchaseType` import/local (default local); referensi `supplierId`, `purchaseBatchId`, `warehouseId`, `divisionId` harus ada bila diisi; `countries` dinormalisasi kode ISO 3 huruf; tanggal `YYYY-MM-DD`; `currency` uppercase default IDR; `exchangeRate`/`targetCbm` ≥ 0; teks dipotong sesuai batas.
  - Record baru dibuat dengan `user_id = actor.id` dan versi dari client.
  - Record milik user lain → 404.
  - `version < current.version` → 409 + `current`; `version === current.version` → kembalikan record saat ini (idempoten); `version >` → update dan simpan versi baru.
- **Item:** `visitId` harus milik aktor; `qty` bilangan bulat ≥ 1; `pricePerUnit` ≥ 0; referensi product/category/type/warehouse/division harus ada; dimensi opsional harus ≥ 0; `version` aturan sama dengan visit; item tidak boleh pindah visit (409).
  - **Varian:** jika `variantId` diisi → varian harus ada dan produknya cocok dengan `productId` (bila diisi), lalu `product_id` diisi dari varian; jika `variantName` diisi dan `productId` ada → varian dicari berdasarkan `(product_id, name)` atau dibuat baru di `product_variants` (upsert `onConflict(product_id, name) ignore`), lalu snapshot `variant_id`, `variant_label`, `variant_code`, `variant_group` disimpan. Varian baru dari lapangan otomatis menjadi master setelah sync.
- **Measurement:** validasi seperti §10.7; kepemilikan item; foto harus milik item yang sama; payload `points` dinormalisasi ke urutan kunci tetap agar perbandingan idempoten konsisten. Aturan versi: `version < current` → 409; `version === current` dan payload identik → kembalikan record; `version === current` dan payload berbeda → 409; `version >` → update. Measurement tidak menghitung ulang geometri.
- **Foto:** upload multipart maksimal 8 MB (jpg/jpeg/png/webp), `id` UUID, sisi harus salah satu dari enam. `CapturePhotoService.save`:
  - menyimpan file acak `<photoId>-<uuid>.<ext>` di `UPLOAD_PATH/purchasing-capture`;
  - menghitung SHA-256 file;
  - jika foto dengan ID sama sudah ada: harus item/sisi yang sama (jika beda → 409); hash sama → file baru dihapus dan record lama dikembalikan; hash beda → update `path`/`sha256` dan hapus file lama;
  - error apa pun menghapus file baru.
- **Bootstrap:** memeriksa `purchasing_capture_visits` ada; memuat master dengan batas dan flag truncated; memuat capture hanya milik user (visit, item, foto, measurement, reference).

#### Submit dan blocker

`submitVisit(actor, visitId, input)` berjalan dalam satu transaksi:

1. Insert `purchase_capture_links` (`visit_id`, `client_mutation_id`, `device_id`, status `pending`, attempts 0) dengan `ON CONFLICT (visit_id) DO NOTHING`; lalu lock baris link.
2. Jika link `finalized` → kembalikan respons tersimpan (idempoten).
3. Jika link `pending_review` dan bukan `resume` → kembalikan respons tersimpan.
4. Visit harus milik aktor; jika `input.version` dikirim dan tidak sama dengan `visit.version` → 409 + snapshot visit.
5. `finalizedAt`: `fieldFinalizedAt` client divalidasi — harus tanggal valid, tidak lebih dari 1 jam ke depan, dan tidak lebih dari 14 hari ke belakang; jika tidak valid pakai `field_finalized_at` link atau waktu server. Nilai disimpan di link.
6. Link diupdate ke `pending`, `attempts+1`, `last_error=null`.
7. Item dibaca urut `created_at, id`.
8. **Blocker header:** judul kosong; batch ID dan batch number kosong; supplier ID dan supplier name kosong; invoice kosong; mata uang non-IDR tanpa `exchange_rate` > 0; item kosong.
9. **Blocker per item:** nama kosong; qty bukan integer ≥ 1; harga < 0; destination (item atau fallback visit) warehouse/division kosong; dimensi tidak lengkap (`diameter > 0` ATAU `length,width,height` semuanya > 0).
10. **Resolusi produk per item:**
    - `product_id` ada → produk harus ditemukan; kode produk dan kode kategori harus ada (`product_incomplete` blocker);
    - tidak ada `product_id` → wajib `product_ref`; panggil `ensureProductRequest`: cari `purchase_master_data_requests` dengan `source='offline_capture'` dan `source_entity_id=product_ref`; jika belum ada buat request `product` status `submitted` dengan payload snapshot (nama, kode, trade name, deskripsi, kategori, tipe, satuan, dimensi mm, varian, visit/item, supplier, batch) dan tautkan `master_data_request_id` ke capture item;
    - request `rejected` → blocker `product_rejected`;
    - request belum `fulfilled` atau belum ada `resolved_master_id` → blocker `product_review`;
    - request `fulfilled` → produk hasil resolve harus ada; `ensureVariantSnapshot` mencari/membuat varian `(product_id, name)` dan capture item diupdate `product_id`/`variant_id`; lalu cek kelengkapan kode produk + kategori.
11. Jika ada blocker:
    - status link = `pending_review` bila **semua** blocker bertipe `product_review`; selain itu `conflict`;
    - respons berisi `status`, `linkId`, `blockers`, `fieldFinalizedAt`, `message`;
    - link menyimpan `status`, `response`, `last_error`; audit `field_purchase.pending_review` atau `field_purchase.conflict`.
12. Jika tidak ada blocker:
    - **Batch:** jika `purchase_batch_id` ada → harus ditemukan; jika tidak, cari `purchase_batches` berdasarkan `batch_number`; jika sudah ada → **pakai batch yang ada** (bukan menolak sebagai konflik); jika belum → `CompatibilityBridgeService.createBatch` dengan UUID baru, tipe import/local, negara, tanggal keberangkatan, kurs, target CBM (membuat `purchase_batches` + `purchases`).
    - **Supplier:** jika `supplier_id` ada → harus ditemukan; jika tidak, cari supplier dengan `lower(name) = lower(visit.supplier_name)`; jika ada → pakai yang ada; jika tidak → `SupplierService.create` (nama, kota, alamat, mata uang; kode otomatis).
    - **Purchase:** insert `supplier_purchases` draft dengan `input_method = 'offline_capture'`, tipe mengikuti batch, invoice, tanggal, mata uang, kurs, due date, `total_amount=0`, `total_paid=0`, catatan visit.
    - **Item:** insert `supplier_purchase_items` dengan `id = capture item id` (mapping), produk hasil resolve, qty, harga, target fallback visit, catatan.
    - **Finalisasi:** panggil `SupplierPurchaseService.finalize(actor, purchase.id, { client: trx, finalizedAt, onDetailCreated })`; callback mengisi `purchasing_capture_items.purchase_detail_id` dan `product_id`. Hasilnya detail list `{ captureItemId, purchaseDetailId, code }`.
    - Update visit dengan batch ID/nomor dan supplier ID/nama.
    - Link menjadi `finalized` dengan `supplier_purchase_id`, `purchase_batch_id`, `supplier_id`, `finalized_at`, `response`; audit `field_purchase.finalized`.
13. `resumeByRequest(requestId)`: cari capture item dengan `master_data_request_id = requestId`, ambil visit unik, panggil `resumeVisit(visitId)`. `resumeVisit` hanya memproses link berstatus `pending_review`, memakai user pemilik visit sebagai aktor, dan memanggil `submitVisit` dengan `resume: true`, `clientMutationId`/`deviceId`/`fieldFinalizedAt` dari link. Ini dipicu oleh `fulfill` dan `createProduct` di controller master data; kegagalan resume dicatat di log.

### 10.11 Backup dan pemulihan lokal

Sumber: `shared/backup_format.ts`, `inertia/offline/backup.ts`, `backup_file.ts`, `inertia/offline/app.tsx`, `BackupFilePlugin.java`.

- Format JSON: `format = 'dsi-purchase-backup'`, `version = 1`, `appName = 'DSI Purchase'`, `exportedAt`, `summary` (visits, items, photos, measurements, masters, totalBytes), `data`.
- Isi `data`: `visits`, `items`, `photos` (metadata + `blobBase64` + `blobMime`), `measurements`, `masters`, `meta`.
- Yang **tidak** diekspor: token/password/sesi, `deviceId`, `bootstrapSummary`/`user`, draft form, syncJobs, auditLog; hanya meta aman yang cocok `^(measureShape|measureActiveTarget|photoException):` yang disertakan.
- Ekspor memfilter data milik `ownerId`; `totalBytes` dihitung dari ukuran JSON final; nama file `dsi-purchase-backup-YYYYMMDD-HHmm.json`; APK menyimpan lewat plugin `BackupFilePlugin` ke `Download/DSI Purchase`, web memakai unduhan biasa. Setiap visit mendapat audit `backup_exported` (best-effort).
- Impor:
  - ukuran file maksimal 250 MB;
  - `parseBackupJson`: JSON harus valid; `validateBackup` memeriksa format, versi harus 1, `exportedAt`, struktur array, setiap baris harus object dan punya `id` (kecuali meta), foto wajib `id/itemId/side`, `blobBase64` harus base64 valid, `blobMime` string; `validateRowsForRestore` memeriksa field minimum (visit.name string, item.visitId, measurement.itemId, master.kind/name/refId);
  - setiap foto dengan `sha256` diverifikasi ulang checksum SHA-256 terhadap blob hasil decode base64; mismatch → file ditolak dengan pesan foto rusak;
  - hasil parse ditampilkan sebagai pratinjau ringkasan; pengguna harus menekan `Konfirmasi pulihkan`; `Batal` tidak mengubah data;
  - `restoreBackup` dalam satu transaksi Dexie: menghapus visit/item/foto/measurement/audit/formDrafts/syncJobs milik `ownerId`, mengganti seluruh `masters` dengan master backup, menulis data backup dengan `ownerId` saat ini, mengganti meta aman lama dengan meta backup; foto dihubungkan kembali ke blob hasil decode; mencatat audit `backup_imported` untuk hingga 100 visit.
  - Setelah restore, `recoverInterruptedSync` dijalankan dan filter/pencarian direset.

### 10.12 Pencarian, filter, riwayat, Back Android, tema

- **Pencarian/filter beranda** (`shared/visit_search.ts`): normalisasi NFD tanpa diakritik, lowercase, spasi tunggal; query dipecah per token dan semua token harus muncul di haystack (nama, supplier, invoice, batch, catatan, nama/kode/varian barang); status filter `all`/`unsent`/`failed`/`sent` (`unsent` = bukan `sent`, mencakup pending/syncing/failed); rentang tanggal memakai `invoiceDate` jika valid `YYYY-MM-DD`, fallback tanggal lokal `createdAt`/`updatedAt`; tanggal kosong tidak memfilter; empty state menyediakan `Hapus filter`.
- **Audit lokal** (`auditLog`): event yang saat ini ditulis antara lain `visit_created`, `visit_updated`, `visit_deleted`, `item_created`, `item_updated`, `item_deleted`, `draft_discarded`, `sync_succeeded`, `sync_failed`, `submit_succeeded`, `submit_failed`, `backup_exported`, `backup_imported`; timeline `Jejak perubahan` di detail menampilkan maksimal 30 entri terbaru dan memiliki label cadangan untuk event lain (mis. `photo_added`, `measurement_saved`, `draft_restored`) bila kelak dicatat. Ringkasan disanitasi.
- **Back Android** (`window.__purchaseHandleBack`): menutup panduan ukur/kamera/layar ukur/panel duplikat lebih dulu; dari tab Sinkron/Perangkat kembali ke Beranda; dari editor/barang kembali ke detail; dari detail ke Beranda; di Beranda mengembalikan `false` agar aplikasi keluar. `MainActivity` memanggil handler ini.
- **Tema offline:** `theme.ts` menyimpan pilihan manual di `localStorage` `dsi-purchase-theme`; default APK (`NATIVE_APP`) adalah **tema terang** meskipun perangkat memakai mode gelap dan tidak mengikuti perubahan preferensi sistem, sedangkan web/PWA memakai fallback `prefers-color-scheme`; toggle tema ringkas ada di header login; `meta theme-color` mengikuti tema (`#14110f` dark / `#141c27` light).
- **Tautan ke aplikasi web dari APK:** `webUrl()` di `inertia/offline/runtime.ts` memakai path relatif di web/PWA dan base server absolut (`API_BASE`) di APK. Tombol **Buka pembelian** di detail selesai dan footer **Kembali ke Pembelian** memakai helper ini agar tidak jatuh ke origin lokal `https://localhost` (shell offline) saat dibuka dari APK.
- **UI/aksesibilitas:** token desain di `inertia/css/app.css` + `inertia/lib/design_tokens.ts`; dialog konfirmasi `confirm_dialog.tsx` (alertdialog, focus trap, Escape, restore focus, status sibuk) menggantikan `window.confirm`; `AlertModal` di `ui.tsx` untuk error/validasi/duplikat/konfirmasi varian; `dialog_focus.ts` untuk kamera/panduan; label dan tombol 44 px (termasuk perbaikan selector AntD v6 `.ant-select`, `.ant-select-content`, `.ant-modal-container`); banner notice sukses auto-dismiss 4,5 detik; notifikasi error berupa modal sampai ditutup; halaman 403 berbahasa Indonesia; `[hidden]` global menyembunyikan input file; kontras teks panel gelap ≥4,5:1; halaman utama web memakai istilah Indonesia dan label platform lapangan dinamis (`Mode Lapangan` untuk PWA/web, `APK Online/Offline` untuk APK); `Back Android` menutup dialog konfirmasi sebelum navigasi.

---

## 11. Ringkasan state machine dan invariant

### 11.1 State machine utama

| Entitas                  | Status / state                                                                                   | Transisi utama                                                                                                                              |
| ------------------------ | ------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------- |
| Purchase Request         | `draft` → `submitted` → `approved` / `rejected`; `draft`/`submitted`/`approved` → `cancelled`    | Update hanya draft; delete hanya draft/rejected/cancelled; approve hanya submitted; cancel dari draft/submitted/approved.                   |
| Supplier Purchase        | `draft` → `finalized` atau `cancelled` (status & workflow_status sinkron)                        | Edit/item hanya draft; finalize hanya draft; cancel hanya draft; finalisasi membuat detail + snapshot BOM.                                  |
| Master Data Request      | `submitted` → `approved` / `rejected` / `fulfilled`                                              | Approve/reject hanya submitted; fulfill dari submitted/approved; create-product mengubah ke fulfilled.                                      |
| Capture Link             | `pending` → `pending_review` / `conflict` / `finalized` (CHECK schema juga mengizinkan `failed`) | Link finalized mengembalikan respons tersimpan; pending_review tanpa resume mengembalikan respons tersimpan; resume hanya pending_review.   |
| Sync Job lokal           | `pending` → `syncing` → `sent` / `failed`                                                        | Gagal transient dijadwalkan ulang dengan backoff; auth/conflict/permanent tidak auto-retry; record dirty baru mengembalikan job ke pending. |
| Record lokal             | `local`/`pending` → `syncing` → `synced` / `conflict` / `failed`                                 | Perubahan lokal setelah synced mengembalikan ke pending; konflik 409 tidak ditimpa diam-diam.                                               |
| Derived Purchase Detail  | `draft` → `ready_for_inbound` → `partially_received` / `received` / `over_received`; `cancelled` | Dihitung dari status supplier purchase, destination, marking code, qty, received, stored.                                                   |
| Reconciliation Run       | `running` → `completed` (enum juga punya `failed`)                                               | Run sinkron menyelesaikan dalam satu transaksi; belum ada scheduler.                                                                        |
| Reconciliation Exception | `open` → `acknowledged` → `resolved`                                                             | Run berikutnya memperbarui exception open/acknowledged yang sama (carried forward).                                                         |

### 11.2 Invariant dan batas angka

- `purchase_batches.id = purchases.id`; tidak boleh ada batch tanpa baris kompatibilitas.
- `purchase_batches.batch_number` unik; `marking_codes.code` unik; `(purchase_date, running_number)` unik.
- Detail purchase tidak boleh dibuat dua kali untuk supplier purchase yang sama (dicek sebelum finalisasi).
- Kode detail: `<product.code>/<category.code>/<batchNumber>/<ddMMyyyy>/<detailNumber>/<warehouse.code>/<division.code>`.
- Kode marking: `<CITY>/<BATCH>/LUMINA/<DDMMYYYY>/<METHOD>/<NNN>`.
- Movement wajib 1–8 gambar bukti; tiap file ≤ 10 MB; format JPG/JPEG/PNG/WebP; gambar terakhir tidak boleh dihapus.
- Foto capture: file ≤ 8 MB di server (klien membatasi file asli ≤ 25 MB dan mengompres ke ≤ 1600 px JPEG 0.82); enam sisi; SHA-256.
- Measurement: nilai 0 < mm ≤ 5000; titik koordinat 0..1; `points` line butuh 4 titik, precise butuh 4 sudut + start/end; quick butuh cardBox + objectBox.
- `fieldFinalizedAt` diterima hanya dalam rentang 14 hari ke belakang sampai 1 jam ke depan; di luar itu fallback ke waktu server/link.
- Bootstrap master: supplier 2000, produk 5000, varian 20000, batch 200; flag truncated bila mencapai batas.
- Audit lokal maksimal 500 entri per pemilik; audit event API limit default 300, maksimal 500; detail purchase memuat 200 audit terbaru.
- Rekonsiliasi: run terbaru 100; exception open/acknowledged di-update, bukan diduplikasi.

---

## 12. Kontrak API ringkas

### 12.1 Web session/JSON

- `POST /login`, `POST /logout` — sesi web lokal (login lokal dinonaktifkan saat Keycloak aktif; `POST /logout` tetap tersedia untuk logout lokal).
- `GET /auth/keycloak`, `GET /auth/keycloak/callback`, `GET /auth/keycloak/logout` — login OIDC Authorization Code + PKCE dan logout Keycloak saat `KEYCLOAK_ENABLED=true`.
- Halaman Inertia: `/dashboard`, `/purchase-requests`, `/purchase-batches`, `/purchase-batches/:id`, `/supplier-purchases`, `/purchase-tracking`, `/marking-codes`, `/master-data`, `/reconciliation`, `/audit-events`, `/purchasing/offline`.
- API di bawah middleware `auth` (session):
  - `/api/purchase-requests` (CRUD, submit/approve/reject/cancel, fulfillable)
  - `/api/purchase-batches` (CRUD)
  - `/api/supplier-purchases` (CRUD header, items, finalize, cancel)
  - `/api/purchases/:id` (detail + monitoring)
  - `/api/purchases/:id/field-photos/:photoId` (foto capture terautentikasi untuk analisa pengukuran web)
  - `/api/purchases/:id/measurement` (simpan pengukuran; membuat/memperbarui pengajuan ukur)
  - `/api/marking-codes` (list, purchase-options, details, create, download, delete)
  - `/api/purchase-tracking` (list, movements CRUD)
  - `/api/images` (list, upload, file, delete)
  - `/api/audit-events` (list, facets)
  - `/api/reconciliation` (runs, run, detail, acknowledge, resolve)
  - `/api/master-data-requests` (list + `photos` untuk offline_capture, create, show, approve, reject, fulfill, create-product, approve-measurement)
  - `/api/master/*` (read-only shared master + CRUD warehouse/division/type/unit)
  - `/api/purchasing/capture/*` (bootstrap, visit/item/measurement/photo upsert, submit, photo viewer)
- API mobile di bawah `/api/mobile` dengan guard `api` (bearer token), kecuali `/api/mobile/login` publik (lokal atau Keycloak password grant saat aktif, tetap menerbitkan bearer `pot_...`): `/me`, `/logout`, `/capture/*` (mirror endpoint capture).

### 12.2 Format error

- `/api/*` error selalu JSON; validasi Vine mengembalikan `messages`; konflik versi capture mengembalikan `current`; error 5xx disamarkan bila tidak `expose`; `requestId` disertakan.
- Halaman browser memakai halaman error Inertia (`errors/not_found`, `errors/server_error`).

---

## 13. Evolusi aturan dari catatan implementasi

Catatan `docs/progress.md` menunjukkan beberapa keputusan yang berubah selama implementasi; kode saat ini mengikuti versi terbaru:

| Topik                    | Keputusan awal / catatan                                                     | Perilaku saat ini (20 Des 2026)                                                                                                                                                                                                                          |
| ------------------------ | ---------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Foto lapangan            | Desain awal: tidak ada sisi wajib global, foto tidak memblokir submit        | Bentuk barang menentukan kelompok foto minimum; kelengkapan final memblokir submit kecuali pengguna memilih `Lanjut tanpa foto` (status foto tetap ditandai, dimensi tetap wajib). Di Android salinan Galeri terverifikasi juga menjadi syarat kesiapan. |
| Foto per sisi            | Desain awal: satu foto aktif per sisi                                        | Schema mengizinkan banyak foto per sisi; UI menampilkan foto terbaru per sisi dan daftar riwayat; menghapus foto menandai measurement terkait stale. Helper `replacePhotoForSide` ada di store tetapi tidak dipanggil oleh `PhotoGrid`.                  |
| Mode ukur                | Mode cepat kotak (2 kotak)                                                   | Mode garis default (garis kartu + garis barang), mode presisi 4 sudut + homografi opsional; mode cepat masih diterima server untuk kompatibilitas data lama (`quick`).                                                                                   |
| Sisi acuan kartu         | Pengguna memilih sisi panjang/pendek                                         | Untuk kartu terdeteksi, sisi acuan selalu dihitung otomatis dari quad; pilihan manual hanya untuk garis kartu manual.                                                                                                                                    |
| Posisi kartu             | “Datar sebidang, jangan berdiri”                                             | “Sejajar dengan sisi barang & sama jauh dari kamera”; kartu boleh mendatar atau tegak selama sejajar dan tidak di depan/belakang barang. Konfirmasi visual wajib.                                                                                        |
| Toleransi akurasi        | Baseline 0,5 cm (5 mm)                                                       | Target pengujian diperketat ke 1–4 mm (≤ 0,4 cm) pada fixture sintetis; aplikasi tidak mengklaim akurasi persen, hanya kualitas/Estimasi; kalibrasi lapangan tetap template di `docs/photo-measurement-validation.md`.                                   |
| Nama UI                  | Kunjungan/Item/Master data/Cadangkan                                         | Pembelian/Barang/Data master/Salin ke Galeri (nama tabel/kolom/API tidak berubah); lihat `docs/progress.md` 19 Des 2026.                                                                                                                                 |
| Sinkronisasi             | Manual, tanpa retry otomatis                                                 | Job per pembelian, backoff transient, auto-retry terjadwal, single-flight, pemulihan `syncing` yang tertinggal, audit lokal, backup/restore.                                                                                                             |
| Resume produk baru       | `Periksa status` hanya memanggil submit biasa; bergantung auto-resume server | Tombol `Periksa status` pada status `pending_review` mengirim `resume: true`; server mengevaluasi ulang request produk (finalized bila fulfilled, conflict bila ditolak) dan submit tanpa `resume` tetap mengembalikan respons tersimpan.                |
| Batch baru bentrok nomor | Desain/handoff: bentrok nomor batch menjadi konflik 409                      | Implementasi `resolveBatch` mencari `purchase_batches` berdasarkan `batch_number`; jika sudah ada, batch existing **dipakai** dan finalisasi lanjut, bukan ditolak. Unique constraint tetap mencegah duplikasi batch.                                    |
| Tema offline             | Token dark ada di CSS web                                                    | Toggle tema offline/APK, simpan preferensi, ikuti preferensi sistem, perbaikan kontras tombol primary/danger dark.                                                                                                                                       |
| Varian                   | Belum ada                                                                    | Snapshot varian di item + master `product_variants`, varian baru dipelajari saat sync, duplikasi cepat antar varian.                                                                                                                                     |

---

## 14. Batasan, risiko, dan ketidaksesuaian yang diketahui

1. **Tidak ada pull/restore draft dari server ke IndexedDB.** Bootstrap mengembalikan record capture milik user, tetapi PWA belum mengimpor/menggabungkannya ke IndexedDB (`docs/handoff-2026-12-14-offline-purchasing.md`, `PurchasingCaptureController.loadCapture`).
2. **UI resolusi konflik belum ada.** Konflik 409 ditandai dan `conflictServer` disimpan, tetapi belum ada pilihan “pakai server”/“pakai lokal”; submit diblokir sampai diperbaiki.
3. **Resume produk baru:** tombol `Periksa status` pada status `pending_review` mengirim `resume: true` sehingga server mengevaluasi ulang request produk dan menyelesaikan pembelian bila request sudah `fulfilled`; bila produk ditolak, status berubah menjadi `conflict` dan pembelian bisa diedit kembali. Server tetap mengembalikan respons tersimpan untuk submit `pending_review` tanpa `resume`.
4. **Tabel `purchase_capture_submissions` tidak dibuat.** Idempotensi memakai `purchase_capture_links` per visit; riwayat setiap percobaan submit tidak disimpan terpisah.
5. **Detail legacy tanpa `supplier_purchase_id`** belum bisa dipilih untuk marking code; backfill belum dilakukan. Marking code hanya dari supplier purchase finalized.
6. **Fulfillment PR satu detail per item.** `fullfilledByPurchaseDetailId` hanya satu kolom; sisa `approvedQty` jika detail lebih kecil tidak ditautkan otomatis ke detail lain.
7. **Invoice, payment, attachment belum punya route/UI.** Helper `payment_rules.ts` sudah ada dan teruji, tetapi belum terhubung ke endpoint.
8. **Rekonsiliasi manual.** Belum ada penjadwalan otomatis harian; service hanya menghasilkan 4 tipe exception dari enum yang ada.
9. **Master data request review:** `createProduct` hanya `superadmin`; reviewer lain (`main_warehouse_supervisor`) dapat approve/reject/fulfill tetapi tidak membuat produk. Supplier baru langsung resmi tanpa antrean review; duplikat supplier/produk dari lapangan belum punya mekanisme merge otomatis.
10. **PWA tidak bisa memverifikasi salinan Download;** status salinan eksternal hanya diklaim aman di APK Android. Foto/indexedDB masih plaintext (belum ada enkripsi/PIN lokal); blob foto lokal dipertahankan setelah sync agar tetap bisa dilihat offline.
11. **Keterbatasan perangkat/verifikasi:** kalibrasi akurasi 1–4 mm terhadap pembanding manual nyata di lapangan, uji beban 10/100/1.000 foto, ruang penyimpanan penuh, force-kill saat penulisan MediaStore, dan pengujian iOS Safari masih menjadi gerbang lanjutan (`docs/progress.md`, `docs/handoff-2026-12-14-offline-purchasing.md`).
12. **Schema drift/deploy debug:** database debug dibangun dari schema CI dan beberapa perubahan diterapkan manual; `adonis_schema` kosong sehingga `migration:run` tidak boleh dijalankan sembarangan. `purchase_dev` lokal memiliki drift `workflow_status` (gunakan `purchase_test` untuk finalisasi/E2E lokal).
13. **Batasan API daftar:** beberapa endpoint mengembalikan data dengan limit tetap (mis. master 2000, batch 100, supplier purchase 100, tracking 500); pencarian/pagination utama dilakukan di client.
14. **Catatan istilah:** UI memakai istilah Indonesia “Pembelian/Barang/Data master/Salin ke Galeri”, sedangkan kode, tabel, dan API tetap memakai nama teknis `visit/item/capture/master/backup`. `docs/progress.md` 19 Des 2026 memuat pemetaan lengkap.

---

## 15. Peta bukti dan dokumen

| Topik                      | Bukti kode utama                                                                                                                                                     | Catatan docs                                                                                                                          |
| -------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| Purchase request           | `app/services/purchase_request_service.ts`, `app/controllers/purchase_requests_controller.ts`, `app/validators/purchase_request.ts`                                  | `docs/progress.md` (milestone 6)                                                                                                      |
| Batch/bridge               | `app/services/compatibility_bridge_service.ts`, `app/validators/purchase_batch.ts`                                                                                   | `docs/schema-baseline.md`, `docs/progress.md`                                                                                         |
| Supplier purchase & detail | `app/services/supplier_purchase_service.ts`, `purchase_detail_service.ts`, `purchase_status_service.ts`, `warehouse_read_repository.ts`                              | `docs/progress.md`, `docs/ui-audit.md`                                                                                                |
| Master data & request      | `app/services/master_data_request_service.ts`, `supplier_service.ts`, `warehouse_service.ts`, `division_service.ts`, `unit_service.ts`, `product_type_service.ts`    | `docs/progress.md`, `docs/handoff-2026-12-14-offline-purchasing.md`                                                                   |
| Marking code               | `app/services/marking_code_service.ts`, `app/controllers/marking_codes_controller.ts`                                                                                | `docs/superpowers/specs/2026-12-11-marking-code-create-design.md`                                                                     |
| Tracking                   | `app/services/purchase_tracking_service.ts`, `image_service.ts`                                                                                                      | `docs/superpowers/plans/2026-12-12-purchase-tracking.md`, `docs/progress.md`                                                          |
| Rekonsiliasi               | `app/services/reconciliation_service.ts`                                                                                                                             | `docs/progress.md`                                                                                                                    |
| Audit                      | `app/services/purchase_audit_service.ts`, `app/controllers/audit_events_controller.ts`                                                                               | `docs/schema-baseline.md`, `docs/progress.md`                                                                                         |
| Capture backend            | `app/services/purchasing_capture_service.ts`, `purchasing_capture_submit_service.ts`, `capture_photo_service.ts`, `app/controllers/purchasing_capture_controller.ts` | `docs/handoff-2026-12-14-offline-purchasing.md`, `docs/progress.md`, `docs/superpowers/specs/2026-12-13-offline-purchasing-design.md` |
| Offline store/sync         | `inertia/offline/store.ts`, `sync.ts`, `sync_queue.ts`, `api.ts`, `shared/sync_retry.ts`                                                                             | `docs/progress.md`, `docs/handoff-2026-12-14-offline-purchasing.md`                                                                   |
| Validasi/duplikat/search   | `shared/purchase_validation.ts`, `purchase_duplicate.ts`, `visit_search.ts`, `item_variant.ts`                                                                       | `docs/progress.md`                                                                                                                    |
| Foto & kamera              | `inertia/offline/photo_grid.tsx`, `camera_capture.tsx`, `photos.ts`, `photo_backup.ts`, `shared/photo_backup.ts`                                                     | `docs/progress.md`, `docs/manual-pembelian-offline-mobile.md`                                                                         |
| Pengukuran foto (web)      | `shared/measure/photo_analysis.ts`, `inertia/components/photo_measure_analyzer.tsx`, `purchase_detail_service.ts`, `master_data_request_service.ts`                  | `docs/progress.md` (28 Des 2026), `docs/superpowers/specs/2026-12-28-web-photo-measurement-inbound-approval.md`                       |
| Backup/restore             | `shared/backup_format.ts`, `inertia/offline/backup.ts`, `backup_file.ts`                                                                                             | `docs/progress.md` (19 Des 2026)                                                                                                      |
| Mobile auth/APK            | `app/controllers/mobile_auth_controller.ts`, `app/models/user.ts`, `config/auth.ts`, `docs/mobile-apk.md`                                                            | `docs/mobile-apk.md`, `docs/handoff-2026-12-14-offline-purchasing.md`                                                                 |
| Keycloak / OIDC            | `config/keycloak.ts`, `app/services/keycloak_service.ts`, `app/controllers/keycloak_auth_controller.ts`, `app/controllers/mobile_auth_controller.ts`                 | `docs/superpowers/specs/2026-12-28-keycloak-integration.md`, `docs/deployment-sumopod.md`                                             |
| UI/UX & tema               | `inertia/css/app.css`, `inertia/lib/design_tokens.ts`, `inertia/lib/theme.ts`, `DESIGN.md`, `inertia/offline/theme.ts`, `confirm_dialog.tsx`, `dialog_focus.ts`      | `docs/ui-audit.md`, `docs/progress.md` (20 Des 2026)                                                                                  |
| Test/verifikasi            | `tests/unit/*`, `tests/functional/*`, `tests/integration/*`, `tests/e2e/*`                                                                                           | `docs/progress.md`, `docs/handoff-2026-12-14-offline-purchasing.md`                                                                   |

---

## 16. Pembaruan 21 Desember 2026: bentuk produk, kurs wajib, mode manual, foto dokumentasi

- **Bentuk & diameter produk:** produk tabung/bola kini disimpan dengan `products.shape` dan `products.diameter_cm` (migrasi aditif). Payload pengajuan produk dari lapangan membawa `shape` dan `measureMethod`; jika tidak ada, bentuk disimpulkan dari dimensi (diameter + tinggi = tabung, diameter saja = bola). Modal web "Buat produk dari pengajuan" menampilkan field sesuai bentuk (tabung: diameter + tinggi; bola: diameter; kotak/tidak beraturan: panjang + lebar + tinggi). CBM dihitung dari diameter^2 x tinggi / 1.000.000 untuk tabung, diameter^3 / 1.000.000 untuk bola, dan L x W x H / 1.000.000 untuk kotak. Master data web menampilkan ringkasan bentuk & dimensi.
- **Mata uang & kurs wajib:** form pembelian offline menempatkan Mata uang dan Kurs di bagian utama (bukan Opsional). Default IDR mengisi kurs 1; mengganti ke non-IDR mengosongkan kurs agar diisi manual. Validasi form, checklist kelengkapan (`kurs`), blocker submit server (berlaku juga untuk IDR), dan form pembelian online web mewajibkan kurs > 0.
- **Mode ukur manual (penggaris):** setiap barang dapat memilih metode `photo` (default) atau `manual`. Pada mode `manual`, dimensi tetap wajib lengkap sesuai bentuk dan diisi manual, tetapi kelompok foto ukur berkartu tidak diwajibkan, pengukuran stale diabaikan, dan barang bisa selesai tanpa foto ukur. `measure_method` disimpan di `purchasing_capture_items` dan disinkronkan.
- **Foto dokumentasi tanpa kartu:** foto bersih tanpa kartu acuan (sisi `documentation`) dapat ditambah per barang, lebih dari satu, melalui kamera dalam aplikasi mode dokumentasi (tanpa deteksi/overlay kartu) atau file picker. Foto dokumentasi bersifat opsional, tidak dihitung syarat foto ukur, tetap disimpan lokal, ikut sinkron ke server, dan tampil di web (detail pembelian supplier dan purchase batch) dengan label Dokumentasi. Backup/restore dan verifikasi salinan Galeri mencakup foto ini.
- **Paritas web/mobile:** payload item capture menyinkronkan `shape` dan `measureMethod`; bootstrap produk menyertakan `shape`/`diameterCm`; detail pembelian supplier di web menampilkan foto lapangan termasuk dokumentasi; form pembelian online web mewajibkan kurs; verifikasi otomatis 271 test dan E2E 117/117 check lulus.

---

## 17. Pembaruan 25 Desember 2026: APK tanpa pengukuran, SLA, master wajib, dan varian

- **Purchase request opsional / pembelian langsung:** jalur tanpa purchase request tetap didukung (`purchaseRequestItemId` kosong); jika diisi, item PR harus `approved` dan produk/variannya cocok. Batch juga opsional untuk pembelian langsung.
- **Sinkron master data wajib di APK:** `canCapture` baru aktif setelah `user` dan `bootstrapSummary` + data master tersedia. Tombol/prime bootstrap mengunduh supplier/toko, produk/SKU, varian, gudang, divisi, kategori, tipe, dan satuan; data ini dipakai untuk search/find/add.
- **Satu produk satu SKU dengan varian:** urutan editor barang APK kini Produk → Foto Produk → Jumlah & Harga → Varian + Foto Varian → Lengkapi nanti. Fitur varian dihapus dari menu Produk; bagian Varian (di atas Lengkapi nanti, tertutup default dengan ringkasan status dan chevron) memakai satu jalur: pilih/buat varian lewat pemilih varian yang mengikuti produk di atas, foto varian memakai grid terpisah (`photoScope='variant'`) dari foto produk (`photoScope='product'`), autosave ditampilkan, lalu tombol `Tambah varian lain` langsung membuat barang varian baru (produk, jumlah, harga sama; foto kosong) dan membuka pilihan varian berikutnya. Tombol bawah bernama `Selesai & tambah barang` dan `Selesai`.
- **Pengukuran dihapus dari APK:** bagian Ukuran, metode ukur, tombol `Ukur dari foto`, `MeasureScreen`, `measure_guide`, `measure_sets`, serta deteksi kartu di kamera APK dihapus dari aplikasi lapangan. Pengukuran tetap menjadi domain gudang lewat endpoint/web yang ada; data ukur lama tetap kompatibel untuk backup/sinkron.
- **Foto APK:** setiap bagian foto (Foto Produk dan Foto Varian) menampilkan 4 format utama di atas (`front`, `right`, `left`, `ruler`) dan 3 format lainnya (`back`, `top`, `bottom`) dapat dibuka lewat tombol `Tampilkan 3 foto lainnya`; semuanya opsional. Bagian foto dokumentasi dihapus dari editor APK; kamera APK hanya memotret dan memeriksa kualitas gambar (gelap/buram), tanpa overlay kartu. Server tetap menerima `side=documentation` untuk kompatibilitas data lama.
- **SLA per SKU:** `shared/item_sla.ts` menetapkan target 30–60 detik per SKU; editor barang menampilkan timer berjalan dan status SLA, serta mencatat durasi di ringkasan audit simpan.
- **Pencarian gambar:** `POST /api/master/products/image-search` (web) dan `POST /api/mobile/products/image-search` (APK bearer) memakai `ProductImageSearchService` (SHA-256 exact, perceptual fingerprint near, embedding provider opsional). Di APK tombol `Cari produk dari foto` mengompresi foto lalu memanggil endpoint saat online; pencarian teks tetap offline.
- **Search-find-add:** form pembelian APK memakai `SearchSelect` supplier/toko dan editor barang memakai `SearchSelect` produk/SKU; keduanya menyediakan opsi tambah baru dari kata kunci yang diketik. Web sudah memiliki modal tambah toko/produk/varian dan pencarian gambar di form pembelian.

### 17.1 Skema online utama (25 Des 2026)

- **Penyimpanan utama di server:** setiap simpan pembelian, barang, tambah varian, dan foto saat online memanggil sinkronisasi langsung untuk pembelian tersebut (`syncVisitNow`) tanpa menunggu tombol kirim manual. File lokal tetap ditulis lebih dulu sebagai cadangan tahan putus koneksi.
- **Offline sebagai cadangan:** saat `navigator.onLine` false atau request gagal, perubahan tetap di IndexedDB dengan status antrean; pengiriman diulang saat online kembali/dijadwalkan backoff. UI memakai istilah mode online utama dan cadangan lokal (bukan local-first).
- **Alur online:** `POST /api/mobile/products/image-search` tetap membutuhkan internet; pencarian nama/kode/SKU dan tambah varian/produk/supplier berjalan lokal dengan master tersinkron.

---

## 18. Pembaruan 28 Desember 2026: pengukuran foto di web sebelum inbound & approval ukuran ke Master Data

- **Analisa foto pindah ke web:** `PhotoMeasureAnalyzer` menggantikan alur ukur APK; tersedia di modal pengukuran detail batch/pembelian (sumber foto lapangan atau upload/kamera web) dan di modal **Buat produk** pengajuan. Deteksi kartu otomatis KTP/A4/kustom + fallback manual 4 sudut; gambar garis barang untuk tiap dimensi; koreksi angka; CBM otomatis; tidak mengklaim ukuran bila kartu/kualitas gagal.
- **Wajib sebelum inbound:** status turunan baru `pending_measurement` (label `Menunggu pengukuran`) menggantikan `ready_for_inbound` selama `measurement_status` belum `completed`/`not_required` (khusus detail yang belum diterima); detail yang sudah diterima tidak berubah statusnya.
- **Approval ukuran:** simpan pengukuran otomatis membuat/memperbarui pengajuan `warehouse_measurement` untuk produk existing (atau melengkapi payload pengajuan produk baru `offline_capture`); reviewer menyetujui lewat `approve-measurement` untuk memperbarui dimensi/CBM/shape produk; pengajuan produk baru dapat memakai analisa foto di modal Buat produk. Pengajuan offline_capture menyertakan daftar foto capture.
- **Verifikasi:** `npm run typecheck` lulus; `npm run lint` 0 error (6 warning generated Android); `npm test` **287 test lulus** (termasuk `photo_analysis.spec.ts`, `purchase_measurement_approval.spec.ts`); `field_flow.cjs` **138/138**; `online_mode.cjs` **11/11**; `build`, `build:native:offline`, `build:native:online` lulus; Playwright browser: kartu terdeteksi otomatis 99% pada fixture, garis barang menghasilkan 37,9 mm, simpan pengukuran `web_photo/photo_analysis` membuat pengajuan, supervisor menyetujui dan produk master berubah (3,79 × 10 × 5 cm, CBM 0,000190), modal Buat produk mengisi cm/CBM, modal responsif 320–1440 px tanpa overflow. Screenshot: `docs/ui-audit-v2-screenshots/after/measure-*.jpg`.
- **Tanpa perubahan schema/migrasi, tanpa perubahan APK, tanpa dependency baru.**
