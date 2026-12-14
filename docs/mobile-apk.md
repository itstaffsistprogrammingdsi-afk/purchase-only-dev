# Aplikasi lapangan (APK)

Aplikasi offline bisa dibangun sebagai APK Android dengan membungkus kode yang
sama (`inertia/offline`) memakai Capacitor. Web/PWA tetap berjalan seperti
biasa; APK adalah target tambahan, bukan pengganti.

## Kenapa perlu token

APK menyajikan asetnya dari origin lokal (`https://localhost`). Cookie sesi
milik domain server tidak bisa dipakai lintas origin, dan service worker tidak
relevan. Karena itu APK memakai bearer token:

| Lingkungan | Auth | Base URL |
| --- | --- | --- |
| Web / PWA | Cookie sesi + `X-XSRF-TOKEN` | relatif (`/api/...`) |
| APK | `Authorization: Bearer pot_...` | absolut (`VITE_API_BASE`) |

Token dibuat lewat `POST /api/mobile/login`, disimpan di `localStorage`
perangkat, berlaku 90 hari, dan bisa dicabut (`POST /api/mobile/logout`).
Token disimpan sebagai hash SHA-256 di tabel `auth_access_tokens`.

## Endpoint mobile

Semua di bawah prefix `/api/mobile` dan memakai guard `api`:

- `POST /login` (publik, maksimal 5 percobaan per 15 menit per IP+username)
- `GET /me`
- `POST /logout`
- `GET /capture/bootstrap`
- `PUT /capture/visits/:id`
- `PUT /capture/items/:id`
- `PUT /capture/items/:id/photos/:side`
- `POST /capture/visits/:id/submit`
- `GET /capture/photos/:id`

CSRF dikecualikan untuk prefix ini di `config/shield.ts`. CORS produksi
mengizinkan origin WebView Capacitor (`https://localhost`,
`capacitor://localhost`).

## Build lokal

```bash
npm ci
npm run build:native          # hasil: dist-native/
npx cap sync android
cd android
gradlew.bat assembleDebug     # Windows
# atau
./gradlew assembleDebug       # Linux/macOS/CI
```

APK debug: `android/app/build/outputs/apk/debug/app-debug.apk`.

Butuh JDK 21 dan Android SDK. `VITE_API_BASE` menentukan server yang dipakai:

```bash
set VITE_API_BASE=https://purchase-only.103-42-244-197.sslip.io
npm run build:native
```

## Build lewat GitHub Actions

Workflow `.github/workflows/android.yml` membangun debug APK pada
`workflow_dispatch` atau tag `android-*`. Unduh dari tab Actions → artifact
`purchase-offline-debug-apk`.

Variabel repo `API_BASE_URL` bisa diisi untuk mengganti server tanpa mengubah
kode; defaultnya instance debug Sumopod.

## Distribusi dan signing

APK debug cukup untuk uji lapangan (ditandatangani debug key). Untuk rilis:

1. Buat keystore: `keytool -genkey -v -keystore release.jks -alias purchase -keyalg RSA -keysize 2048 -validity 10000`.
2. Simpan keystore + password sebagai secret CI, jangan di repo.
3. Tambahkan `signingConfigs.release` di `android/app/build.gradle` dan build
   `assembleRelease`.
4. Bagikan lewat Play Store internal testing atau hosting internal; sertakan
   nomor versi agar pembaruan bisa dilacak.

## Batasan yang tetap berlaku

- Login pertama tetap butuh internet. APK menghilangkan unduhan shell, bukan
  verifikasi akun.
- Master data tetap opsional: tanpa master, supplier/batch/produk diketik
  manual dan tujuan dilengkapi saat online sebelum finalisasi.
- Pembersihan data aplikasi di Android akan menghapus draft lokal. Backup/
  sinkronkan sebelum menghapus data aplikasi.
