# E2E lokal APK / PWA lapangan

Skrip Playwright mandiri (tanpa dependency baru) untuk memverifikasi alur
pembelian lapangan pada build native: skema utama online (simpan langsung ke
server) dengan cadangan lokal otomatis saat offline.

## Menjalankan

```bash
npm run build:native
node tests/e2e/field_flow.cjs
```

Variabel opsional: `FIELD_E2E_CHROME` untuk menunjuk executable Chrome/Chromium.

## Perilaku

- Menyajikan `dist-native/` secara lokal lewat HTTP.
- Mengisi IndexedDB browser uji dan memalsukan API mobile; tidak memerlukan
  kredensial dan tidak mengubah database.
- Exit code 1 bila ada check gagal; ringkasan `n/n checks lulus` dicetak.

## Cakupan saat ini

- Alur cepat editor barang: produk/SKU + pencarian/tambah varian, jumlah,
  harga, target SLA 30–60 detik per SKU, dan simpan online langsung terkirim
  ke server (mode cadangan lokal saat offline).
- APK tanpa menu pengukuran; tujuh format foto (depan, belakang, kanan, kiri,
  atas, bawah, penggaris) tersedia dan semuanya opsional, plus dokumentasi.
- Kamera foto/dokumentasi di dalam aplikasi (tanpa deteksi kartu), review
  kualitas buram/gelap, fallback kamera sistem, layout 320×568–1024×768 dan
  landscape.
- Varian, duplikat sebagai varian lain, simpan cepat, draft/autosave,
  pencarian dan filter offline, peringatan pembelian mirip, backup/restore.
- Pencarian supplier/toko dan produk dengan aksi tambah baru, tombol cari
  produk dari foto, validasi form, peringatan duplikat, antrean sinkronisasi,
  retry idempoten, audit, dan tanpa overflow horizontal.
