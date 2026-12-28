# Integrasi Keycloak (OIDC) untuk Web dan APK

Tanggal: 28 Desember 2026
Status: diimplementasikan (28 Des 2026); default `KEYCLOAK_ENABLED=false`, menunggu kredensial Keycloak asli untuk aktivasi

## Tujuan

Mengganti autentikasi password lokal dengan Keycloak saat diaktifkan, untuk web (Authorization Code + PKCE) serta APK Online/Offline (login sekali saat online, token aplikasi tetap dipakai offline), tanpa memindahkan manajemen role dari database aplikasi.

## Keputusan pengguna

1. **Cakupan:** Web + APK Online + APK Offline.
2. **Akun & role:** Keycloak hanya untuk autentikasi; role tetap di tabel `users` lokal. Tidak ada auto-provision.
3. **Login lokal:** dinonaktifkan saat Keycloak aktif (`KEYCLOAK_ENABLED=true`).
4. **Konfigurasi:** disiapkan generik dengan environment placeholder (`KEYCLOAK_*`), bukan kredensial asli.

## Perilaku

### Aktivasi

- `KEYCLOAK_ENABLED=false` (default): perilaku lama tidak berubah (login web username/password lokal dan `/api/mobile/login` lokal). Semua test lama tetap berlaku.
- `KEYCLOAK_ENABLED=true`: login lokal dinonaktifkan di web dan API mobile; semua autentikasi lewat Keycloak. Jika konfigurasi Keycloak belum lengkap, sistem gagal tertutup (error jelas, bukan fallback ke password lokal).

### Web

- `/login` hanya menampilkan tombol **Masuk dengan Keycloak** (form lokal disembunyikan) saat Keycloak aktif.
- `GET /auth/keycloak` → membuat `state`, `nonce`, PKCE `code_verifier` (S256), menyimpannya di session, lalu redirect ke `authorization_endpoint` hasil OIDC discovery `${KEYCLOAK_ISSUER}/.well-known/openid-configuration`.
- `GET /auth/keycloak/callback` → verifikasi `state`, menukar `code` di token endpoint dengan `client_id` + `client_secret` + `code_verifier`, memverifikasi tanda tangan & klaim ID token (iss, aud, exp, nbf, nonce) via JWKS, mengambil username dari claim `KEYCLOAK_USERNAME_CLAIM` (default `preferred_username`), mencari user lokal case-insensitive di `users.username`.
- Jika user lokal tidak ada atau role tidak dikenal → tolak dengan pesan jelas; role tetap dari DB lokal dan tidak diubah dari token.
- Sukses → buat sesi web Adonis, simpan `id_token` di session untuk logout, redirect `/dashboard`.
- Logout: route `GET /auth/keycloak/logout` menghapus sesi lokal lalu redirect ke `end_session_endpoint` Keycloak (dengan `id_token_hint`, `post_logout_redirect_uri`) bila tersedia; fallback ke `/login`. Layout web memakai tautan logout ini saat Keycloak aktif; `POST /logout` tetap tersedia untuk mode lokal.
- Error Keycloak/validasi → redirect `/login` dengan flash error yang aman; detail teknis hanya di log.

### APK Online & Offline

- APK tetap memakai layar login username/password dan endpoint `POST /api/mobile/login` (tanpa perubahan UI APK).
- Saat Keycloak aktif, endpoint tersebut memverifikasi kredensial ke Keycloak memakai OAuth2 **Direct Access Grant (password grant)** dengan `KEYCLOAK_MOBILE_CLIENT_ID` (default `KEYCLOAK_CLIENT_ID`) dan secret opsional, lalu memverifikasi ID token, mencocokkan user lokal via claim username, mempertahankan cek role yang ada (`superadmin`/`procurement`), dan menerbitkan bearer token aplikasi `pot_...` seperti sebelumnya.
- Token `pot_...` disimpan APK dan dipakai untuk mode online maupun cadangan offline; login ulang hanya dibutuhkan saat token aplikasi kedaluwarsa/dicabut. APK Online/Offline yang sudah ada (5.1) tetap kompatibel.
- Kredensial salah → 401 generik (`Username atau password salah.`), user Keycloak tidak terdaftar lokal → 403, Keycloak tidak dapat dihubungi → 503; rate limit percobaan login mobile tetap berlaku.

### Konfigurasi environment (placeholder)

- `KEYCLOAK_ENABLED=false`
- `KEYCLOAK_ISSUER=https://keycloak.example.com/realms/your-realm`
- `KEYCLOAK_CLIENT_ID=purchase-web`
- `KEYCLOAK_CLIENT_SECRET=`
- `KEYCLOAK_MOBILE_CLIENT_ID=` (default ke client web)
- `KEYCLOAK_MOBILE_CLIENT_SECRET=`
- `KEYCLOAK_USERNAME_CLAIM=preferred_username`
- `KEYCLOAK_SCOPES=openid profile email`
- `KEYCLOAK_REDIRECT_URI=` (default `${APP_URL}/auth/keycloak/callback`)
- `KEYCLOAK_POST_LOGOUT_REDIRECT_URI=` (default `${APP_URL}/login`)

## Non-goal / batasan

- Tanpa perubahan schema database; role & user tetap tabel `users` lokal.
- Tanpa dependency npm baru; verifikasi OIDC/JWT memakai `node:crypto` + `fetch` bawaan Node 24.
- Tidak mengubah logika bisnis, policy, atau IndexedDB `purchase-field-v1`.
- Keycloak client web: confidential client dengan Standard Flow + PKCE S256; redirect URI `${APP_URL}/auth/keycloak/callback`; post logout URI `${APP_URL}/login`.
- Keycloak client mobile: Direct Access Grants aktif (atau client public tanpa secret); dapat memakai client yang sama bila Direct Access Grants diaktifkan.
- Sinkronisasi role dari Keycloak dan auto-provision user tidak termasuk.

## Verifikasi

- Unit: URL authorization + PKCE, verifikasi JWT RS256 (valid, expired, issuer/audience/nonce salah, signature rusak, kid salah), password grant valid/invalid, mapping claim, logout URL.
- Fungsional: dengan Keycloak dimock, `/auth/keycloak` redirect benar, callback sukses membuat sesi + role tetap lokal, state salah ditolak, user lokal tidak ada ditolak, login lokal web ditolak saat aktif; `/api/mobile/login` memakai Keycloak, error 401/403/503 benar, token `pot_` tetap berlaku; mode disabled tidak berubah.
- UI: halaman login menampilkan tombol Keycloak saja saat aktif; logout layout; `typecheck`, `lint`, `npm test`, `build`, E2E native tetap lulus.
- Dokumentasi konfigurasi Keycloak di `.env.example` dan `docs/deployment-sumopod.md`.
