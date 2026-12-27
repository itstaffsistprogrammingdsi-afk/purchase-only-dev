# E2E lokal APK / PWA lapangan

Skrip Playwright mandiri (tanpa dependency baru) untuk memverifikasi dua build
native: APK Offline (cadangan lokal + sinkron otomatis) dan APK Online
(langsung ke server, tanpa fitur offline).

## Menjalankan

```bash
# APK Offline / PWA — alur lengkap + backup/restore
npm run build:native:offline
node tests/e2e/field_flow.cjs

# APK Online — tanpa tab Sinkron/draft/backup, langsung PUT ke server
npm run build:native:online
node tests/e2e/online_mode.cjs
```

Variabel opsional: `FIELD_E2E_CHROME` untuk menunjuk executable Chrome/Chromium.

## Perilaku

- Menyajikan `dist-native/` (offline) atau `dist-native-online/` (online) secara lokal lewat HTTP.
- Mengisi IndexedDB browser uji dan memalsukan API mobile; tidak memerlukan
  kredensial dan tidak mengubah database.
- Exit code 1 bila ada check gagal; ringkasan `n/n checks lulus` dicetak.

## Cakupan saat ini

- Alur cepat editor barang: produk/SKU + pencarian/tambah varian, jumlah,
  harga, target SLA 30–60 detik per SKU, dan simpan online langsung terkirim
  ke server (mode cadangan lokal saat offline).
- APK tanpa menu pengukuran; tujuh format foto (depan, belakang, kanan, kiri,
  atas, bawah, penggaris) tersedia dan semuanya opsional, plus dokumentasi.
- Kamera foto/dokumentasi di dalam aplikasi (tanpa deteksi kartu), dibuka
  dengan satu permintaan kamera dan siap cepat (<2,5 dtk di browser uji),
  review kualitas buram/gelap, tombol Coba lagi + fallback kamera sistem,
  layout 320×568–1024×768 dan landscape.
- Varian, duplikat sebagai varian lain, simpan cepat, draft/autosave,
  pencarian dan filter offline, peringatan pembelian mirip, backup/restore.
- Pencarian supplier/toko dan produk dengan aksi tambah baru, tombol cari
  produk dari foto, validasi form, peringatan duplikat, antrean sinkronisasi,
  retry idempoten, audit, dan tanpa overflow horizontal.

- **Khusus APK Online (`online_mode.cjs`):** badge mode “APK Online”, hanya 2 tab bawah (tanpa Sinkron), Perangkat tanpa backup/pulihkan/penyimpanan, form tanpa draft lokal, thumbnail foto produk capture termuat lewat `/api/mobile/capture/photos/:id`, simpan pembelian + barang langsung `PUT` ke server, gerbang “Butuh koneksi internet” saat offline, dan tanpa overflow horizontal 320–1024 px pada layar Beranda/Perangkat/Form/Detail/Barang.
