# Pembelian langsung, varian, capture opsional, dan pencarian gambar

> Date: 2026-12-21
> Status: verified
> Change type: feature
> Scope: supplier purchase, offline capture, master data, warehouse measurement

## Curated intent

Alur Purchase sekarang mendukung pembelian langsung tanpa batch, identitas SKU
yang terpisah dari varian, bukti foto dan ukuran yang dapat dilengkapi kemudian,
serta pencarian master data yang tetap dapat dipakai saat koneksi terbatas.

## Outcome

- Batch pada supplier purchase dan capture bersifat opsional. Purchase langsung
  tetap membuat row kompatibilitas `purchases` dengan ID supplier purchase.
- Purchase request boleh tidak ada; jika item membawa `purchaseRequestItemId`,
  finalisasi hanya menerima request berstatus `approved` dan memeriksa produk,
  varian, serta kuantitasnya.
- `ProductVariant` menyimpan warna/atribut sebagai identitas turunan SKU.
  Detail transaksi menyimpan `variant_id` dan snapshot nama/kode.
- Capture offline menerima foto sisi dan ukuran yang opsional, termasuk foto
  penggaris. Produk baru masuk antrean master-data dan finalisasi menunggu
  request tersebut `fulfilled`; setelah dipenuhi capture dapat di-resume.
- Pengukuran gudang tersedia melalui `PUT /api/purchases/:id/measurement`.
  Hasilnya memperbarui CBM, status pengukuran, total batch/purchase, dan audit.
- Pencarian supplier/SKU online memakai query debounced. Capture offline memiliki
  pencarian lokal dan tetap dapat membuat kandidat supplier/produk untuk
  sinkronisasi berikutnya. SKU existing dapat diberi varian baru dari form.
- `POST /api/master/products/image-search` menggabungkan exact SHA-256,
  fingerprint near-match, foto capture yang sudah tersinkron, dan provider
  embedding HTTP opsional.

## Implementation

- Migration aditif berada di
  `database/migrations/1796948600006_add_direct_purchase_sku_variant_and_warehouse_measurement.ts`
  dan `database/migrations/1796948600007_add_product_image_search_metadata.ts`;
  kontrak test ada di `database/ci/schema.sql`.
- Purchase/variant validation dan finalisasi berada di
  `app/services/supplier_purchase_service.ts`,
  `app/services/purchasing_capture_submit_service.ts`, dan
  `app/services/purchase_request_service.ts`.
- Product/variant quick-add berada di `app/services/product_service.ts`,
  `app/controllers/products_controller.ts`, dan route master data di
  `start/routes.ts`.
- Image matching berada di `app/services/product_image_search_service.ts`.
  `PURCHASE_IMAGE_EMBEDDING_URL`, `PURCHASE_IMAGE_EMBEDDING_TOKEN`, dan
  `PURCHASE_IMAGE_EMBEDDING_PROVIDER` mengaktifkan adapter provider; ambang dapat
  diatur melalui `PURCHASE_IMAGE_NEAR_DISTANCE` dan
  `PURCHASE_IMAGE_VISUAL_THRESHOLD`.

## Scope and non-goals

- Data produk legacy tidak digabung otomatis.
- UI warehouse terpisah tidak dibuat; endpoint repository/API menjadi kontrak
  integrasi.
- Provider embedding tidak diaktifkan secara default dan perlu konfigurasi
  deployment. Migration production belum dijalankan dari catatan ini.

## Verification

- `npm run test:db:up` — schema CI dan seed test berhasil dimuat.
- `npm test` — 271 test lulus.
- `npm run typecheck` — lulus.
- `npm run lint` — 0 error; tersisa 2 warning pada asset Android generated.
- `npm run build` — lulus.
- `git diff --check` — lulus.

## Maintenance notes

Perubahan schema tetap aditif dan harus diuji terhadap clone dev/test, bukan
database production. Saat menambah sumber gambar baru, pertahankan validasi path
di `ImageService`/`CapturePhotoService`, metadata hash, dan deduplikasi hasil
berdasarkan product ID.
