# Audit UI/UX Purchase App — v3 (Rancangan Ulang Visual)

**Tanggal:** 30 Desember 2026  
**Cakupan:** web Inertia, PWA lapangan `/purchasing/offline`, APK Online (`id.dsi.purchaseonline`), APK Offline (`id.dsi.purchaseoffline`).  
**Screenshot "before":** `docs/ui-audit-v3-screenshots/before/` (kode HEAD `c3ea9b8` lewat git worktree, 76 kombinasi + `audit-runtime.json`)  
**Screenshot "after":** `docs/ui-audit-v3-screenshots/after/` (working tree akhir).

## 1. Metode

- Audit kode terhadap temuan v2 dan arah desain baru (manifest pengiriman; warna bersih tidak slop, tipografi jelas, alur jelas, layout & kartu rapi).
- Verifikasi build & login dari konfigurasi: `package.json` (`apk:online`, `apk:offline`), `capacitor.config.ts`, `vite.native.config.ts`, `android/app/build.gradle`, `native/index.html`, `inertia/offline/login.tsx`, `docs/mobile-apk.md`.
- Server dev dijalankan dengan database test `purchase_test` (container `purchase-only-dev-db`). Akun audit `ci-superadmin` hanya diubah pada `purchase_test`.
- Skrip `tests/e2e/ui_audit_v3.cjs` (Playwright) mengambil screenshot 360/390/768/1440 px × terang/gelap untuk 9 halaman web + PWA lapangan (390/1440), serta mengukur overflow, teks <13 px, target sentuh <44 px, dan kontrol tanpa nama. Dijalankan terhadap kode HEAD (worktree, port 3336) → `before/`, lalu terhadap working tree → `after/`.

## 2. Temuan berprioritas (sebelum perbaikan)

| ID  | Sev    | Temuan                                                                                                                                                              | Perbaikan                                                                                                                                                     |
| --- | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| F1  | Tinggi | Identitas lama (kertas hangat `#F4F1E9`, ink-blue `#2F4A6D`, brass, sidebar navy `#141C27`, heading serif) bertentangan dengan arah baru.                           | Palet netral dingin + teal; sidebar mengikuti permukaan terang/gelap; serif dihapus.                                                                          |
| F2  | Tinggi | Warna tersebar di `design_tokens.ts`, `app.css :root`, `theme.ts` hardcode, `glass.css`, `capture.css` (hex lama), meta/manifest.                                   | `shared/design_tokens.ts` jadi satu sumber; `applyDesignTokens()` menyetel CSS var; AntD membaca token; tes kelengkapan var + larangan hex di theme/CSS lama. |
| F3  | Tinggi | Teks isi HP 11–13 px, input 13 px, 79 inline style font-size, headline serif, eyebrow kapital 11 px.                                                                | Skala tipografi baru; isi 16 px di HP/field; input 16 px; meta min 13 px; serif dihapus; inline font-size dibersihkan.                                        |
| F4  | Tinggi | Status **konflik** dipetakan ke **gagal** (`displaySyncStatus` → `failed`).                                                                                         | Status tampilan `conflict` terpisah (`Konflik`, tone peringatan) di kartu, detail, dan antrean; sync/IndexedDB tidak diubah.                                  |
| F5  | Tinggi | Tema tidak bisa diganti setelah login di field app; `theme-color`/manifest hardcode `#141c27`/`#f4f1e9`.                                                            | Toggle tema 44 px di header field app; token `theme-color` dinamis; manifest & edge diperbarui.                                                               |
| F6  | Tinggi | Glassmorphism/gradien/glow dan animasi panduan otomatis bertentangan dengan arah tenang.                                                                            | `glass.css` & blok glass `app.css` diratakan; backdrop-filter & gradien dihapus; animasi panduan otomatis dihapus; spinner dipertahankan.                     |
| F7  | Sedang | Status online/offline tidak persisten.                                                                                                                              | Chip `Online/Offline` di header field app (aria-live) di samping toggle tema; status per transaksi tetap di kartu/detail/antrean.                             |
| F8  | Sedang | Target sentuh <44 px (toggle tema 30×38, lebar filter inline, tautan breadcrumb/dashboard, pagination, tombol `size=small` 36 px).                                  | Semua kontrol 44 px; `controlHeightSM` 44; filter memakai kelas responsif (100% di HP); target terukur 0 offender.                                            |
| F9  | Sedang | State empty/loading/error/disabled belum seragam & beberapa teks teknis.                                                                                            | Komponen bersama dipertahankan; error konflik/offline diberi penjelasan; tombol offline menampilkan alasan; autosave copy dirapikan.                          |
| F10 | Sedang | Pelacakan memakai `Tag color="blue"`, `Qty`, `Total Nominal`, Steps inline; Kode Label memakai inline font-size & kolom sempit; tone `accent` untuk label kategori. | Label `Jumlah`, `Nilai (IDR)`, `Total Nilai`; status/tag memakai pill token; `.code-text`/`.meta-text`; tone kategori netral/info; konflik masuk peta status. |
| F11 | Sedang | Aturan satu warna aksi dilanggar (brass, sidebar navy, `StatCard tone="accent"` dekoratif, label kategori berwarna aksi).                                           | Brass dihapus; sidebar surface; `StatCard` netral; primary hanya aksi/aktif/fokus; tone status terbatas.                                                      |
| A1  | Tinggi | APK: EdgeToEdge tanpa sinkronisasi ikon status bar dengan tema; splash default.                                                                                     | Plugin lokal `ThemeBarPlugin` (Capacitor, tanpa dependency baru) menyetel ikon terang/gelap + bar transparan; dipanggil dari `applyTheme`.                    |
| A2  | Sedang | Tidak ada loading boot di WebView.                                                                                                                                  | Placeholder `#offline-root:empty` di `native/index.html` (memakai warna token terang).                                                                        |
| O1  | Sedang | Step banner & aksi utama detail belum menonjol.                                                                                                                     | Step banner dipertegas (bentuk pill/garis); kartu aksi utama detail sticky di zona jempol dengan safe-area.                                                   |

## 3. Ringkasan perubahan

- **Token tunggal:** `shared/design_tokens.ts` (palet terang/gelap + `cssVariables`); `inertia/lib/design_tokens.ts` re-export + `applyDesignTokens`; `inertia/lib/theme.ts` AntD dari token (termasuk `Button.primaryColor`, `controlHeight` 44, dark algorithm).
- **CSS web:** `inertia/css/app.css` tanpa warna literal (kecuali kanvas foto), tanpa serif/glass/backdrop-filter; sidebar permukaan netral; auth panel datar; skala tipografi + media 16 px di HP.
- **CSS field:** `offline.css`, `capture.css`, `glass.css` memakai token; status/konflik/tone; header chip; tombol 44 px; kartu permukaan datar; animasi otomatis dihapus; teks isi 16 px.
- **Field app:** `app.tsx` (toggle tema header, chip online/offline, status konflik di kartu/antrean, label status), `visit_detail.tsx` (pesan konflik), `item_editor.tsx` (copy autosave), `sync_queue.ts` (pemetaan tampilan `SyncDisplayStatus`), `theme.ts` (token + plugin native), `shared/visit_search.ts` (tipe status `conflict`).
- **Web pages/components:** Pelacakan (pill, label, filter kelas), Kode Label Karton (kelas `.code-text`/`.meta-text`), detail batch, permintaan, audit, rekonsiliasi, login/dashboard link (target 44), `photo_measure_analyzer` (status pill token), `shared/status.ts` (tone kategori + label konflik/menunggu persetujuan).
- **Native/PWA:** `native/index.html` (theme-color, boot placeholder), `resources/views/offline.edge`, `public/offline.webmanifest`, `public/offline-sw.js` (`purchase-field-shell-v4`), `ThemeBarPlugin.java` + registrasi `MainActivity`, versi APK **5.2 / versionCode 37**.
- **Tes baru:** `tests/unit/design_tokens.spec.ts` (kontras WCAG AA semua pasangan, kelengkapan CSS var, theme tanpa hex, CSS tanpa serif/glass/backdrop-filter).

## 4. Verifikasi

| Pemeriksaan                               | Hasil                                                                                                                        |
| ----------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| `npm run typecheck`                       | Lulus                                                                                                                        |
| `npm run lint`                            | 0 error                                                                                                                      |
| `npm test`                                | **317 test lulus** (termasuk 4 tes token/kontras)                                                                            |
| `npm run build`                           | Lulus                                                                                                                        |
| `npm run build:native:offline` / `online` | Lulus                                                                                                                        |
| `node tests/e2e/field_flow.cjs`           | **138/138 checks lulus**                                                                                                     |
| `node tests/e2e/online_mode.cjs`          | **11/11 checks lulus**                                                                                                       |
| Audit Playwright v3                       | **0 overflow** dari 76 kombinasi halaman/viewport/tema; **0 offender** (target <44 px/teks <13 px/kontrol tanpa nama)        |
| APK Online                                | `android/app/build/outputs/apk/online/debug/app-online-debug.apk` (5.617.822 byte, md5 `67a128d7dd3789e95d27c3d3d7cca549`)   |
| APK Offline                               | `android/app/build/outputs/apk/offline/debug/app-offline-debug.apk` (5.629.886 byte, md5 `14c50c405906150bce80e9d64ebee374`) |
| Build environment                         | JDK 21 (`~/.gradle/jdks/temurin-21`) + Android SDK (`~/Android/Sdk`); build berurutan, output terpisah                       |

Screenshot "before" dan "after" masing-masing berisi 76 kombinasi (9 halaman web × 4 viewport × terang/gelap + field PWA × 390/1440 × terang/gelap) beserta `audit-runtime.json` di `docs/ui-audit-v3-screenshots/before/` dan `after/`.

## 5. Deploy & verifikasi perangkat fisik (31 Des 2026)

- **Deploy debug Sumopod:** rsync working tree + `npm ci` + `node ace codegen` + `npm run build` + restart `purchase-only.service`; service `active`, `GET https://purchase-only.103-42-244-197.sslip.io/login` **200**, `meta theme-color #F5F7F6` (setelah `inertia_layout.edge` juga diselaraskan dan dideploy ulang). Tidak ada migrasi/schema/data yang diubah.
- **Install di perangkat Redmi 25062RN2DY (Android):** `adb install -r` untuk APK **5.2/37** lalu **5.3/38** (iterasi palet/tipografi) berhasil di atas versi sebelumnya tanpa uninstall; data lokal tetap utuh. Data lokal APK Offline (`app_webview/Default/IndexedDB/https_localhost_0.indexeddb.leveldb` + Local Storage) tetap ada sebelum dan sesudah update.
- **Uji mode pesawat:** kedua APK diluncurkan saat `airplane_mode_on=1` tanpa `FATAL EXCEPTION`/error console; setelah mode pesawat dimatikan, konektivitas WiFi+LTE kembali, kedua aplikasi diluncurkan ulang dalam kondisi online tanpa error. Screenshot: `docs/ui-audit-v3-screenshots/apk-5.2-offline-home.png`, `apk-5.2-offline-airplane.png`, `apk-5.2-offline-online.png`, `apk-5.2-online-airplane.png`, `apk-5.2-online-online.png`.
- **Belum diverifikasi di perangkat fisik:** tampilan status bar/safe-area secara visual per tema, keyboard/IME menutupi input, izin kamera sistem, Back Android fisik di semua modal, TalkBack, sesi 401 nyata, serta alur sinkronisasi draft/foto ujung-ke-ujung dari perangkat. Screenshot APK mode native tetap dicakup E2E `field_flow.cjs`/`online_mode.cjs`; tampilan field app juga diambil dari PWA pada audit v3.
- Tidak ada perubahan logika bisnis, API, schema/migrasi, IndexedDB (`purchase-field-v1`), alur sync/finalisasi, atau dependency baru.

## 6. Iterasi v3.1 — koreksi palet & tipografi (31 Des 2026)

**Masukan pengguna:** tampilan live masih terasa "slop", terutama pemilihan warna palet dan teks (screenshot dashboard live).

**Temuan dari screenshot & computed style:**

- Kanvas `#F5F7F6` dan kartu `#FFFFFF` nyaris sama → seluruh UI "putih di atas putih", kartu-kartu mengambang dengan radius 16 + bayangan seragam.
- Sidebar putih tanpa jangkar; item aktif berupa pill teal solid sehingga primary dipakai untuk navigasi, bukan hanya aksi.
- Angka KPI memakai `font-family: var(--mono)` (terlihat seperti terminal) dan angka `100` diberi warna warning amber padahal bukan status.
- `font-family` memakai `system-ui` di awal stack sehingga rendering Linux bisa jatuh ke wajah yang tidak diinginkan; teks isi web 15 px, label kecil 13 px.
- Tautan `Buka`, `Lanjutkan`, `Lihat semua` semuanya teal; terlalu banyak aksen.
- Breadcrumb dashboard menampilkan `Beranda / Beranda`.

**Perubahan:**

- Palet baru: kanvas kertas sage `#E7ECE9`, permukaan `#FCFDFB`, tinta `#0E1A17`, teks redup `#4F615B`, garis `#C9D5D0`, aksi teal dalam `#0B6E62`, sidebar/panel login tinta hijau tua `#10241F` (terang maupun gelap) dengan item aktif `#1C3E36`/teks mint `#7CEBDD`; palet gelap `#0B1513`/`#111E1B`/`#EAF3EF`/`#36D6C0`. Status tone diperbarui; seluruh pasangan tetap lulus 4,5:1.
- Font stack sans eksplisit (`-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Noto Sans', 'Liberation Sans', 'DejaVu Sans', Arial`), isi 16 px, judul 26–30 px/700, label 14 px/600, angka KPI sans tabular 32 px/700.
- Sidebar/panel login jadi dark ink; token `darkItem*` AntD dipakai agar item aktif memakai permukaan hijau gelap + teks mint + garis kiri 3 px (bukan pill teal).
- KPI dashboard menjadi satu panel strip terhubung (`.stats-grid`) tanpa bayangan per kartu; warna nilai KPI selalu tinta; tautan sekunder memakai tinta sekunder dengan hover teal; breadcrumb Beranda tunggal.
- Radius kartu 12 px, kontrol 6–8 px, modal 14 px; bayangan lebih tipis.
- Meta `theme-color` web/field tetap `#F5F7F6` sesuai kanvas terang; `applyTheme()` tetap memperbaruinya per tema di field app.

**Verifikasi:** `npm run typecheck`, `npm run lint` (0 error), `npm test` **317 lulus**, `npm run build`, `build:native:offline/online`, E2E `field_flow.cjs` **138/138**, `online_mode.cjs` **11/11**; audit Playwright v3 ulang **0 overflow, 0 offender**; deploy debug Sumopod `active` + login HTTPS 200; APK **5.3/38** Online/Offline terpasang `adb install -r` di Redmi 25062RN2DY, data IndexedDB Offline utuh, kedua aplikasi terbuka tanpa crash; screenshot perangkat `apk-5.3-offline.png`, `apk-5.3-online.png`.

## 7. Penyelarasan sidebar desktop dengan drawer mobile (31 Des 2026)

- **Masukan pengguna:** sidebar desktop lebih baik memakai gaya drawer mobile yang terang/modern (permukaan putih, item aktif pill mint + ikon/teks teal) daripada panel hijau tua, juga pada layar fullscreen.
- **Perubahan:** token `sidebar`/`sidebarText`/`sidebarMuted`/`sidebarActiveBg`/`sidebarActiveText` diubah ke permukaan terang `#FCFDFB`/`#2F403B`/`#4F615B`/`#D3ECE5`/`#0B6E62` (gelap `#111E1B`/`#C7D6D0`/`#96ACA5`/`#12332D`/`#36D6C0`); `Menu` desktop dikembalikan ke mode light AntD (tanpa `theme="dark"`), item aktif tanpa garis kiri, border sidebar/header memakai `--line`; panel kiri login ikut memakai permukaan yang sama. Field app/APK tidak memakai token sidebar sehingga tidak berubah.
- **Verifikasi:** computed style light `sidebar rgb(252,253,251)`, aktif `rgb(211,236,229)`/`rgb(11,110,98)`; dark `sidebar rgb(17,30,27)`, aktif `rgb(18,51,45)`/`rgb(54,214,192)`; audit Playwright v3 ulang **0 overflow, 0 offender**; `typecheck` lulus; deploy Sumopod `active` + login HTTPS 200.

## 8. Warna aksi mint pastel untuk web & APK (31 Des 2026)

- **Masukan pengguna:** warna di APK/web dibuat sama, pakai hijau mint/pastel biru yang kalem, jangan mencolok.
- **Perubahan:** token aksi baru `actionBg`/`actionBgHover`/`actionText`/`actionBorder` — terang `#B4E1D4`/`#9FD8C8`/`#053B34`/`#86CBB9`, gelap `#A8DCCF`/`#BCE6DC`/`#05211C`/`#7EC8B8`. Tombol utama AntD (`colorPrimary`, `.ant-btn-primary`) dan `.field-button--primary` (APK/PWA) memakai mint pastel dengan teks hijau tinta gelap; badge jumlah nav ikut `action-bg`; primary (`--accent`) tetap untuk teks/ikon/tautan/fokus (kontras ≥4,5:1, diuji di `tests/unit/design_tokens.spec.ts`).
- **Verifikasi:** computed style lokal & live `bg rgb(180,225,212)` / `text rgb(5,59,52)` / `border rgb(134,203,185)`; `typecheck` lulus; `npm test` **317 lulus**; build web+native lulus; E2E `field_flow` 138/138 & `online_mode` 11/11; deploy Sumopod `active` + login HTTPS 200. APK **5.4/39** Online & Offline terpasang `adb install -r` di Redmi 25062RN2DY; data IndexedDB Offline utuh; aplikasi terbuka tanpa crash; screenshot `apk-5.4-offline.png`, `apk-5.4-online.png`.

## 9. Pembersihan copy & mikro-teks (31 Des 2026)

- **Masukan pengguna:** hilangkan teks/keterangan yang tidak perlu agar UI/UX lebih bersih dan terlihat mahal.
- **Web:** subjudul wordmark sidebar `Ruang kerja pembelian` dihapus; panel kiri login disederhanakan (brand + satu kalimat tujuan, tanpa eyebrow, daftar highlight, dan footer akses internal); form login tanpa eyebrow `Masuk ke ruang kerja`, deskripsi satu kalimat, tanpa helper redirect Satu DSI dan tanpa catatan footer; semua `description` halaman (Beranda, Permintaan Pembelian, Batch Pengiriman/Detail, Rekonsiliasi, Kode Label Karton, Data Master, Pelacakan Barang, Riwayat Aktivitas, Pembelian) dan deskripsi FormSection yang berulang dihapus; tautan `Buka ↗` di setiap kartu KPI dihapus (kartu tetap dapat diklik) dan ikon dekoratif KPI disembunyikan; hint KPI dipangkas (`· opsional`, `· N langsung`, `Produk aktif di data master` → `Produk aktif`); beberapa deskripsi empty/measurement dipendekkan.
- **Field app (PWA/APK):** paragraf hero dipendekkan (tetap menyertakan frasa yang diuji E2E), tombol siapkan data pada mode online memakai label `Muat data master`, kartu draft tanpa baris waktu/instruksi, panduan 3 langkah hanya menampilkan judul langkah tanpa deskripsi panjang, banner offline satu baris, login tanpa eyebrow/helper redirect/catatan token, catatan autosave `Tersimpan otomatis.`, teks submit `Semua data lengkap.`.
- **Tidak diubah:** label tombol/nav/status, pesan error/validasi, aria-label, alur/fungsi bisnis.
- **Verifikasi:** `typecheck` lulus, `lint` 0 error, `npm test` **317 lulus**, build web+native lulus, E2E `field_flow` 138/138 & `online_mode` 11/11, audit Playwright v3 **0 overflow/0 offender**; deploy Sumopod `active` + login HTTPS 200 (copy live terverifikasi bersih); APK **5.5/40** Online & Offline terpasang `adb install -r`, data IndexedDB Offline utuh, terbuka tanpa crash; screenshot `apk-5.5-offline.png`, `apk-5.5-online.png`.

## 10. Koreksi — Field app/APK dipulihkan ke 5.1 dan dipisahkan total dari web (31 Des 2026)

- **Arahan pengguna:** APK Online/Offline sudah dioptimasi untuk proses kerja lapangan; jangan disamakan dengan website. Opsi yang dipilih: kembalikan penuh APK ke **5.1/36** dan pisahkan total web vs field.
- **Rollback field app:** seluruh file `inertia/offline/*` (app, login, item_editor, visit_detail, theme, sync_queue, offline.css, capture.css, glass.css), service worker (`offline-sw.js` cache v3), `offline.webmanifest`, `resources/views/offline.edge`, `native/index.html`, dan `shared/visit_search.ts` dikembalikan ke `HEAD` (`c3ea9b8`). Perubahan native non-5.1 dihapus: `ThemeBarPlugin.java` dihapus dan registrasinya di `MainActivity.java` dicabut; versi `android/app/build.gradle` kembali **5.1 / versionCode 36**. APK 5.3–5.5 (termasuk palet web, tombol mint, dan pembersihan copy field) tidak berlaku lagi untuk field app.
- **Pemisahan total:** `inertia/offline/main.tsx` tidak lagi mengimpor `../css/app.css`; base style 5.1 disalin ke `inertia/offline/field_base.css` (khusus field). Web tetap memakai `shared/design_tokens.ts` + `inertia/css/app.css` + `inertia/lib/theme.ts`; perubahan web berikutnya tidak menyentuh field app/PWA/APK. Audit web (`tests/e2e/ui_audit_v3.cjs`) dibatasi ke halaman web.
- **Verifikasi:** typecheck/lint/test, build web + native, E2E lapangan (`field_flow.cjs` 138/138, `online_mode.cjs` 11/11) untuk kode field 5.1; APK 5.1/36 dibangun ulang dan dipasang `adb install -r -d` (downgrade versi) di Redmi 25062RN2DY tanpa menghapus data; screenshot `apk-5.1-restored-offline.png`, `apk-5.1-restored-online.png`.
- **Catatan historis:** bagian §1–§9 di atas mencatat iterasi web + field sebelum koreksi ini; untuk field app yang berlaku adalah kode 5.1 `HEAD`.

## 11. Field app 5.1.1 — palet mint pastel & copy bersih, tetap terpisah dari web (31 Des 2026)

- **Arahan pengguna:** APK Online/Offline tetap memakai layout/alur lapangan 5.1 yang sudah dioptimasi, tetapi warnanya mint/pastel tidak mencolok dan teks tak perlu dibersihkan; jangan disamakan dengan website.
- **Pemisahan:** palet diterapkan di salinan CSS field sendiri (`inertia/offline/field_base.css` `:root`/dark + `glass.css` + `offline.css` + `capture.css`), bukan token/CSS web. Web tetap memakai `shared/design_tokens.ts`; tidak ada import silang. `inertia/offline/main.tsx` hanya mengimpor `field_base.css` + field CSS.
- **Palet field:** kanvas `#E7ECE9`/`#FCFDFB` terang, tinta `#0E1A17`, aksi mint pastel `--action-bg #B4E1D4` / `--action-bg-hover #9FD8C8` / `--action-text #053B34` / `--action-border #86CBB9`; gelap `#0B1513`/`#111E1B`/`#EAF3EF` dengan action `#A8DCCF`/`#BCE6DC`/`#05211C`/`#7EC8B8`; status tone dan bg glass sage/mint; warna hardcode lama di `capture.css` diganti token. `.field-button--primary` dan badge nav memakai mint; `--accent` tetap untuk teks/ikon/fokus. `theme-color`/manifest field `#E7ECE9`; SW cache `purchase-field-shell-v4`.
- **Copy field (tetap mempertahankan label/alur yang diuji E2E):** hero dipendekkan (frasa `dikirim langsung ke server` dipertahankan), panduan hanya judul langkah (tetap `Simpan langsung ke server`), kartu draft tanpa baris waktu/instruksi, banner offline satu baris, login tanpa eyebrow/helper/token note (deskripsi `APK Online langsung terhubung ke server` dipertahankan), autosave `Tersimpan otomatis.`, submit `Semua data lengkap.`.
- **Verifikasi:** typecheck lulus, lint 0 error, `npm test` 317 lulus (tes token web dibatasi ke CSS web), `build:native:offline/online` lulus, E2E field `field_flow.cjs` **138/138** & `online_mode.cjs` **11/11**; APK **5.1.1 / versionCode 37** Online & Offline terpasang `adb install -r` di Redmi 25062RN2DY, data IndexedDB Offline utuh, aplikasi terbuka tanpa crash. Screenshot `apk-5.1.1-offline.png`, `apk-5.1.1-online.png`.

## 12. Audit navigasi APK Online/Offline & smart tab bar (31 Des 2026)

- **Audit:** Online hanya `Beranda | Perangkat` (tidak mewakili pekerjaan utama `Buat pembelian`); Offline `Beranda | Sinkron | Perangkat` dengan `Buat` hanya tombol hero yang hilang saat scroll dan tidak ada di tab Sinkron/Perangkat; `Perangkat` mencampur mode/master/sesi/backup; bottom nav full-width datar, label 11 px; nav hilang di `/new`, `/visit`, `/item` (dipertahankan untuk fokus form).
- **Implementasi:** `BottomNav` diubah menjadi floating pill smart tab bar (safe-area, radius 22, border, bayangan halus, latar field). Tab Online: `Beranda | Buat | Perangkat`; Offline: `Beranda | Buat | Sinkron | Perangkat`. `Buat` berupa pill mint pastel `--action-bg` + ikon plus, `aria-label="Buat pembelian baru"`, href `#/new`; bila data master belum siap tab dirender disabled dengan keterangan/tooltip. Hero tidak lagi menampilkan tombol `Buat pembelian baru` setelah siap; CTA siapkan data tetap saat belum siap. Empty state mengarahkan ke `Buat` di navigasi bawah. Badge antrean Sinkron tetap. Nav tidak tampil di formulir/detail/editor; Back Android tetap kembali ke Beranda.
- **Verifikasi:** `typecheck` lulus, `lint` 0 error, `npm test` 317 lulus, build native lulus, E2E `field_flow.cjs` **138/138** (diperbarui untuk 4 tab + Buat) dan `online_mode.cjs` **11/11** (3 tab Online + jalur Buat lewat nav). APK **5.1.2 / versionCode 38** Online & Offline terpasang `adb install -r` di Redmi 25062RN2DY, data Offline utuh, terbuka tanpa crash; screenshot `apk-5.1.2-offline.png`, `apk-5.1.2-online.png`. Web tidak berubah.
