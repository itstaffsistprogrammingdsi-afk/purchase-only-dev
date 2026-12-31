# Aplikasi lapangan (APK Online & APK Offline)

Aplikasi lapangan Android dibangun sebagai **dua APK terpisah** dari basis kode
yang sama (`inertia/offline`) memakai Capacitor dan Gradle product flavor.
Web/PWA `/purchasing/offline` tetap tersedia sebagai target tambahan.

|                        | **APK Online**                                      | **APK Offline**                                          |
| ---------------------- | --------------------------------------------------- | -------------------------------------------------------- |
| Nama aplikasi          | DSI Purchase Online                                 | DSI Purchase Offline                                     |
| Application ID         | `id.dsi.purchaseonline`                             | `id.dsi.purchaseoffline`                                 |
| Mode build             | `VITE_APP_MODE=online`                              | `VITE_APP_MODE=offline`                                  |
| Ikon                   | tile navy + emblem emas + status hijau              | tile kertas + emblem emas + status amber                 |
| Sumber data            | langsung ke server, wajib internet                  | cadangan lokal (IndexedDB), sinkron otomatis saat online |
| Login                  | online saja                                         | online sekali, sesi/token tersimpan untuk mode cadangan  |
| Tab bawah              | Beranda, Buat, Perangkat                            | Beranda, Buat, Sinkron, Perangkat                        |
| Tema awal              | terang (default)                                    | terang (default)                                         |
| Draft form lokal       | tidak dipakai                                       | tersimpan di perangkat                                   |
| Antrean sinkron        | tidak ada                                           | ada, dengan retry/backoff dan status per transaksi       |
| Backup/pulihkan        | tidak ada                                           | ada di tab Perangkat                                     |
| Salinan foto ke Galeri | tidak dipakai (foto langsung diunggah ke server)    | tersedia dan diverifikasi                                |
| Saat perangkat offline | gerbang “Butuh koneksi internet” memblokir aplikasi | banner cadangan lokal + data tetap bisa dibuka/diisi     |

Keduanya memakai server API mobile yang sama dan data akun yang sama; token
login disimpan per aplikasi karena application ID berbeda. Versi debug saat
ini **5.1.2 / versionCode 38** (kedua flavor; palet mint pastel field + copy bersih + navigasi tab bawah baru, tetap terpisah dari web).

## Kenapa perlu token

APK menyajikan asetnya dari origin lokal (`https://localhost`). Cookie sesi
milik domain server tidak bisa dipakai lintas origin, dan service worker tidak
relevan. Karena itu APK memakai bearer token:

| Lingkungan | Auth                            | Base URL                  |
| ---------- | ------------------------------- | ------------------------- |
| Web / PWA  | Cookie sesi + `X-XSRF-TOKEN`    | relatif (`/api/...`)      |
| APK        | `Authorization: Bearer pot_...` | absolut (`VITE_API_BASE`) |

Token dibuat lewat `POST /api/mobile/login`, disimpan di `localStorage`
perangkat, berlaku 90 hari, dan bisa dicabut (`POST /api/mobile/logout`).
Token disimpan sebagai hash SHA-256 di tabel `auth_access_tokens`.

Saat server mengaktifkan Keycloak (`KEYCLOAK_ENABLED=true`), APK menampilkan
tombol **Masuk dengan Satu DSI** di layar login. Tombol membuka halaman login Satu
DSI di WebView memakai Authorization Code + PKCE (client web `KEYCLOAK_CLIENT_ID`
dengan redirect URI server yang sama), lalu server mengembalikan halaman HTML
perantara yang menavigasi ke origin lokal APK (`https://localhost/?auth_code=...`)
dengan handoff sekali pakai. Halaman perantara dipakai karena redirect HTTP 302
dari server eksternal ke `https://localhost` tidak melewati intercept aset
Capacitor di WebView Android dan berakhir `ERR_CONNECTION_REFUSED`; navigasi
baru dari halaman perantara tetap tertangkap sehingga APK lama maupun baru
bekerja tanpa rebuild. APK menukar handoff tersebut lewat
`POST /api/mobile/keycloak/exchange` menjadi token `pot_...` 90 hari; role tetap
diambil dari database lokal tanpa auto-provision. Token yang sudah tersimpan
tetap dipakai untuk mode offline dan sinkronisasi. Mode lokal
(`KEYCLOAK_ENABLED=false`) tetap memakai form username/password dan
`POST /api/mobile/login`; endpoint yang sama juga masih mendukung Direct Access
Grant bila client mobile mengaktifkannya.

## Endpoint mobile

Semua di bawah prefix `/api/mobile` dan memakai guard `api`, kecuali endpoint
publik yang ditandai:

- `GET /auth-config` (publik, memberi tahu APK apakah login Satu DSI aktif)
- `POST /login` (publik, maksimal 5 percobaan per 15 menit per IP+username)
- `POST /keycloak/exchange` (publik, menukar handoff + PKCE menjadi token `pot_...`)
- `GET /me`
- `POST /logout`
- `GET /capture/bootstrap`
- `POST /products/image-search` (pencarian produk berdasarkan gambar saat online)
- `PUT /capture/visits/:id`
- `PUT /capture/items/:id`
- `PUT /capture/items/:id/photos/:side`
- `POST /capture/visits/:id/submit`
- `GET /capture/photos/:id` (foto privat; dipakai juga oleh thumbnail produk hasil
  fallback foto capture dari bootstrap)

CSRF dikecualikan untuk prefix ini di `config/shield.ts`. CORS produksi
mengizinkan origin WebView Capacitor (`https://localhost`,
`capacitor://localhost`).

## Build lokal

Butuh JDK 21 dan Android SDK. `VITE_API_BASE` menentukan server yang dipakai
(default instance debug Sumopod). `capacitor.config.ts` membaca
`VITE_APP_MODE` untuk memilih appId, nama, dan folder aset web.

```bash
npm ci
export VITE_API_BASE=https://purchase-only.103-42-244-197.sslip.io

# APK Online → android/app/build/outputs/apk/online/debug/app-online-debug.apk
npm run apk:online

# APK Offline → android/app/build/outputs/apk/offline/debug/app-offline-debug.apk
npm run apk:offline

# Keduanya berurutan
npm run apk:all
```

Script setara secara manual:

```bash
# Online
npm run build:native:online     # hasil: dist-native-online/
VITE_APP_MODE=online npx cap sync android
cd android && ./gradlew assembleOnlineDebug

# Offline
npm run build:native:offline    # hasil: dist-native/
VITE_APP_MODE=offline npx cap sync android
cd android && ./gradlew assembleOfflineDebug
```

Di Windows gunakan `gradlew.bat`. Kedua flavor berbagi `android/app/src/main/assets/public`
sebagai folder hasil `cap sync`, jadi jalankan build satu per satu (script
`apk:online` / `apk:offline` sudah melakukannya). Output tiap flavor disimpan
terpisah di `android/app/build/outputs/apk/<flavor>/debug/`.

## Build lewat GitHub Actions

Workflow `.github/workflows/android.yml` membangun **kedua** debug APK pada
`workflow_dispatch` atau tag `android-*`. Unduh artifact
`purchase-apk-debug-online-offline` yang berisi `app-online-debug.apk` dan
`app-offline-debug.apk`. Variabel repo `API_BASE_URL` bisa diisi untuk
mengganti server tanpa mengubah kode; defaultnya instance debug Sumopod.

## Distribusi dan signing

APK debug cukup untuk uji lapangan (ditandatangani debug key). Untuk rilis:

1. Buat keystore: `keytool -genkey -v -keystore release.jks -alias purchase -keyalg RSA -keysize 2048 -validity 10000`.
2. Simpan keystore + password sebagai secret CI, jangan di repo.
3. Tambahkan `signingConfigs.release` di `android/app/build.gradle` dan build
   `assembleOnlineRelease` / `assembleOfflineRelease`.
4. Bagikan lewat Play Store internal testing atau hosting internal; sertakan
   nomor versi agar pembaruan bisa dilacak. Karena application ID berbeda,
   APK Online dan Offline bisa terpasang berdampingan di satu perangkat.

## Batasan yang tetap berlaku (dua mode)

- **APK Online = langsung ke server:** login, data master, pencarian, simpan,
  dan finalisasi membutuhkan koneksi internet. Tidak ada draft, antrean,
  backup, atau pemulihan lokal; setiap simpan mengirim `PUT` ke server.
- **APK Offline = cadangan lokal + sinkron:** data master, pembelian, barang,
  foto, dan draft disimpan di IndexedDB. Saat online, perubahan dikirim
  otomatis ke server; saat offline data tetap aman di perangkat dan dikirim
  saat koneksi kembali. Backup/pulihkan JSON tersedia di tab Perangkat.
- **Sinkron master data wajib** sebelum mencatat pembelian; supplier/toko,
  produk/SKU, gudang, dan satuan diunduh dari `GET /api/mobile/capture/bootstrap`.
  Supplier/toko dan produk tetap bisa dicari, dipilih, atau ditambahkan dari
  form. Foto produk pada pemilih produk berasal dari `imageUrl` bootstrap
  (foto produk `images` atau fallback foto capture `/api/purchasing/capture/photos/:id`
  yang di APK dipetakan ke `/api/mobile/capture/photos/:id` dengan bearer token).
- **Satu produk satu SKU dengan varian:** pemilih produk/SKU terdaftar menampilkan produk dasar beserta tiap variannya sehingga produk bervarian tetap muncul dan bisa langsung dipilih; produk baru cukup mengisi nama produk. Ambil **Foto Produk** pada strip grid 4 kolom yang ringkas dan klik thumbnail untuk membuka modal zoom foto; setelah Jumlah & Harga, di atas **Lengkapi nanti** tersedia bagian **Varian** yang tertutup secara default (ringkasan menampilkan status varian) dan otomatis memakai produk yang dipilih di atas tanpa memilih produk ulang. Hanya ada satu jalur varian: (1) pilih/buat varian dengan input **Kode varian** sejajar di sebelahnya (`Contoh: MERAH-1`), (2) ambil gambar varian pada grid **Foto Varian** terpisah yang ringkas, (3) tekan **Simpan varian** untuk memastikan varian tercatat (`Varian tersimpan.`, tombol berubah `Tersimpan`, dan modal konfirmasi `Varian tersimpan` dengan aksi `Tambah varian lain`/`Tutup`), lalu tombol **Tambah varian lain** aktif dan langsung membuat barang varian baru siap pilih varian berikutnya agar target cepat 30–60 detik per barang tercapai. Validasi/peringatan/error (termasuk peringatan duplikat dan error sinkron) tampil sebagai modal `AlertModal`; detail pembelian menandai barang yang belum lengkap dan menghapus status gagal lama setelah data diperbaiki. Status lapangan konsisten: `Data lengkap`/`Menunggu persetujuan`/`Selesai`/`Perlu diperbaiki` + `Status pengiriman`; web/PWA memakai label `Mode Lapangan`, sedangkan APK memakai `APK Online/Offline`. Back Android menutup dialog konfirmasi juga; Manifest memakai `adjustResize` untuk keyboard. Catatan status di atas tombol bawah menegaskan perubahan tersimpan otomatis; tombol bawah bernama **Selesai & tambah barang** dan **Selesai**.
- **Pembelian lokal dan impor** didukung; purchase request tidak wajib. Batch pengiriman bersifat opsional di APK: default **Tanpa batch**, pilihan **Pilih batch** memakai batch yang sudah tersinkron, dan **Buat batch baru** menyimpan nomor secara lokal lalu membuat batch saat pembelian disubmit. Pengelolaan lengkap batch tetap dilakukan di web.
- **Pengukuran tidak ada di APK:** pengukuran lewat foto dilakukan di web
  sebelum inbound (detail batch/pembelian dan pengajuan produk baru), bukan di
  APK; pengukuran wajib selesai sebelum detail dianggap siap inbound. Bagian
  **Foto** menampilkan 4 format utama di atas (depan, kanan, kiri, dengan
  penggaris) dan 3 format lainnya (belakang, atas, bawah) bisa dibuka lewat
  tombol `Tampilkan 3 foto lainnya`; semuanya opsional. Bagian foto dokumentasi
  dihapus dari editor APK.
- **SLA alur APK:** target 30–60 detik per SKU, ditampilkan sebagai timer dan
  dicatat pada audit saat item disimpan.
- **Pencarian gambar** produk membutuhkan koneksi internet; pencarian
  nama/kode/SKU serta tambah produk di APK Offline tetap berjalan dari master
  lokal.
- Pembersihan data aplikasi di Android akan menghapus data/draft lokal APK
  Offline. Backup/sinkronkan sebelum menghapus data aplikasi.

Navigasi bawah memakai floating **smart tab bar** di warna field sendiri: `Buat` adalah aksi utama (pill mint pastel) yang membuka formulir pembelian baru kapan pun dari tab utama; tombol `Buat pembelian baru` di hero Beranda diganti menjadi CTA siapkan data hanya saat data master belum siap. `Buat` otomatis nonaktif dengan keterangan sampai data master siap. Tab bawah tetap disembunyikan di layar formulir/detail/editor agar tidak bentrok dengan tombol simpan lapangan.
