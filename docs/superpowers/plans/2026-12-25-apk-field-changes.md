# Perubahan Sistem & Build APK — Derma Sembilan Purchase

**Goal:** Menyesuaikan aplikasi lapangan (APK) dengan 10 arahan sistem terbaru lalu membangun APK debug yang terverifikasi.

**Status:** Selesai diimplementasikan & diverifikasi 25 Des 2026 (APK 4.2 / versionCode 33).

**Spec:** arahan pengguna 25 Des 2026 (purchase request opsional, master data wajib, satu produk satu SKU + varian, lokal/impor, duplikat varian, SLA 30–60 dtk/SKU, hapus menu pengukuran dari APK, 7 format foto opsional, cari produk dengan foto, search-find-add toko/supplier/produk).

## Status awal (sudah tersedia di kode)

- Purchase request opsional/direct purchase dan varian produk sudah ada di backend + form web.
- Pembelian lokal/impor, duplikat varian, sinkron master data, serta search-find-add web sudah ada.
- Photo side `top/bottom/left/right/front/back/ruler` + `documentation` sudah diterima backend dan semuanya opsional.

## Perubahan yang dikerjakan

### 1. Hapus pengukuran dari APK

- `inertia/offline/item_editor.tsx`: hapus bagian Ukuran, metode ukur, tombol Ukur dari foto, dan MeasureScreen.
- `inertia/offline/photo_grid.tsx`: tampilkan 7 sisi foto tetap (depan, belakang, kanan, kiri, atas, bawah, penggaris) + dokumentasi, semuanya opsional, tanpa bentuk/target ukur.
- `inertia/offline/camera_capture.tsx`: kamera foto biasa (tanpa deteksi kartu), tetap cek kualitas buram/gelap.
- `inertia/offline/completeness.ts` + `visit_detail.tsx`: kelengkapan hanya data pembelian, barang, tujuan, salinan foto; tanpa dimensi/pengukuran.
- `inertia/offline/app.tsx`: hapus Panduan ukur, rute focus dimensions, teks terkait ukur.

### 2. SLA 30–60 detik per SKU

- `shared/item_sla.ts`: konstanta target 30–60 dtk, format timer, status SLA.
- `item_editor.tsx`: timer berjalan per item + target SLA terlihat; durasi dicatat di audit saat simpan.
- `tests/unit/item_sla.spec.ts`.

### 3. Master data wajib + search/find/add + image search

- `inertia/offline/app.tsx`: capture hanya aktif setelah master data tersinkron; pesan setup diperbarui.
- `visit_form.tsx`: SearchSelect supplier/toko dengan opsi tambah supplier baru.
- `item_editor.tsx`: SearchSelect produk dengan opsi tambah produk baru + tombol cari produk dari foto.
- `inertia/offline/api.ts`: `searchProductsByImage` (multipart) memakai route web/PWA atau mobile bearer.
- `start/routes.ts`: route `POST /api/mobile/products/image-search`.

### 4. Verifikasi & build

- Update E2E `tests/e2e/field_flow.cjs` untuk alur tanpa pengukuran; hapus/retire `tests/e2e/measure.cjs` sesuai perubahan APK.
- Jalankan typecheck, lint, unit/functional/integration test, build native, E2E, `cap sync android`, Gradle `assembleDebug`.
- Bump versi APK ke 4.2 / versionCode 33.
- Catat hasil di `docs/progress.md`, commit, push.
