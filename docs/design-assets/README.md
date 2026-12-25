# Aset Frontend untuk Penpot

Paket aset ini diambil langsung dari frontend **DSI Purchase** supaya desain UI/UX di Penpot memakai sumber yang sama dengan aplikasi web/PWA/APK.

## Isi paket

| Folder | Isi | Sumber di repo |
| --- | --- | --- |
| `icons/light/` | 64 file SVG ikon Lucide untuk kanvas terang (`stroke #211B18`) | Import `lucide-react` di seluruh `inertia/**` (67 nama import menjadi 64 ikon unik; alias seperti `AlertCircle`/`CircleAlert` dan `Image`/`ImageIcon` berbagi file) |
| `icons/dark/` | 64 file SVG ikon yang sama untuk kanvas gelap (`stroke #ECE6DF`) | Sama, warna mengikuti token `dark.ink` |
| `icons/lucide-extra/light/` & `dark/` | 142 ikon Lucide tambahan untuk UI umum: **filter/funnel**, kalender, tag, pengguna, file, sort, upload, paket, grafik, dll. | Referensi Lucide `lucide-react` 1.89.0 |
| `icons/antd/light/` & `dark/` | 171 ikon sistem Ant Design (`Outlined` + `Filled`) yang dipakai/kompatibel dengan komponen web Ant Design, termasuk `filter` & `filter-filled` | `@ant-design/icons-svg` 4.6.0 |
| `icons/index.json` | Daftar nama komponen → nama file + versi untuk set utama, Lucide tambahan, dan Ant Design | `node_modules/lucide-react`, `node_modules/@ant-design/icons-svg` |
| `icons/LICENSE-lucide.txt` | Lisensi ISC ikon Lucide | `node_modules/lucide-react/LICENSE` |
| `icons/LICENSE-ant-design.txt` | Lisensi MIT ikon Ant Design | `node_modules/@ant-design/icons/LICENSE` |
| `brand/` | Logo PT Derma Sembilan Indonesia (emblem, logo lengkap, tile header), favicon, ikon PWA 192 & 512 | `public/favicon.svg`, `inertia/components/logo.tsx`, `inertia/offline/{app,login}.tsx`, `public/offline-icon-*.png`, `android/app/src/main/res/*` |
| `tokens/design-tokens.json` | Design token W3C DTCG siap impor Penpot: set `Core`, `Light`, `Dark`, tema `Mode/Light` & `Mode/Dark` | `inertia/lib/design_tokens.ts`, `inertia/css/app.css`, `DESIGN.md` |
| `preview/icon-sheet-light.svg` & `icon-sheet-dark.svg` | Lembar kontak 64 ikon Lucide yang benar-benar dipakai frontend | Dihasilkan dari `icons/light` & `icons/dark` |
| `preview/icon-sheet-lucide-extra-light.svg` & `-dark.svg` | Lembar kontak 142 ikon Lucide tambahan | Dihasilkan dari `icons/lucide-extra` |
| `preview/icon-sheet-antd-light.svg` & `-dark.svg` | Lembar kontak 171 ikon Ant Design | Dihasilkan dari `icons/antd` |

## Cara pakai di Penpot

### 1. Impor design tokens
1. Buka file Penpot (misalnya `DSI Purchase — APK Field App`).
2. Pindah ke tab **Tokens** di bilah samping kiri.
3. Klik menu **Tools** di bagian bawah panel Tokens → **Import**.
4. Pilih `tokens/design-tokens.json`.
5. (Opsional) Paket ini sudah diimpor ke file Penpot `DSI Purchase — APK Field App`; impor ulang hanya diperlukan untuk file Penpot lain.
6. Aktifkan salah satu tema:
   - **Mode/Light** — paper + ink blue terang (default).
   - **Mode/Dark** — paper gelap + ink blue terang.
7. Token siap dipakai untuk fill/stroke warna, radius, spacing, ukuran/ketebalan huruf, dan line-height.

### 2. Impor ikon
- Buka kanvas desain → tekan **Image** (`Shift+K`) atau seret file `.svg` ke kanvas.
- Gunakan `icons/light/*.svg` untuk tema terang atau `icons/dark/*.svg` untuk tema gelap.
- Untuk kebutuhan UI umum (filter, kalender, tag, sort, file, pengguna, upload, dll.) gunakan `icons/lucide-extra/{light,dark}`.
- Untuk komponen web Ant Design gunakan `icons/antd/{light,dark}`.
- Semua ikon sudah diimpor ke halaman Penpot **Aset Frontend** di file `DSI Purchase — APK Field App`:
  - `Brand & Logo`
  - `Ikon Lucide — Terang` / `Ikon Lucide — Gelap`
  - `Ikon Lucide Tambahan — Terang` / `Ikon Lucide Tambahan — Gelap`
  - `Ikon Ant Design — Terang` / `Ikon Ant Design — Gelap`
- Ukuran grid asli **24×24**; ikon Lucide memakai stroke **2 px** ujung bulat, ikon Ant Design berupa path isian (`fill`). Ukuran UI umum: `16`, `20`, atau `24`.
- Setelah masuk Penpot, ikon berupa vektor yang bisa diubah warna, ukuran, dan ketebalan stroke-nya.
- Jika butuh satu lembar referensi, impor file di `preview/`.

### 3. Brand & ikon aplikasi
- `brand/company-logo-source.jpg` — sumber logo PT Derma Sembilan Indonesia (1024×1024, dari logo perusahaan di Glints).
- `brand/logo-mark.png` & `brand/logo-mark.svg` — emblem lingkaran emas transparan untuk header, favicon, dan ikon aplikasi.
- `brand/logo-full.png` — logo lengkap (emblem + tulisan “DERMA SEMBILAN INDONESIA”) transparan.
- `brand/logo-full-white.png` — logo lengkap di latar putih untuk pratinjau/splash.
- `brand/logo-tile.png` — tile navy header dengan emblem emas, sinkron dengan `.field-brand__mark` di APK.
- `brand/favicon.svg` — favicon aktif (tile putih + emblem).
- `brand/offline-icon-192.png` & `offline-icon-512.png` — ikon PWA/offline dan launcher Android yang dipakai `offline.webmanifest`.
- Ikon launcher adaptif & legacy (`android/app/src/main/res/mipmap-*`) serta splash screen (`drawable-*/splash.png`) dibuat dari logo yang sama.

## Tipografi

Frontend memakai font sistem (tidak ada file font yang dibundel):

| Peran | Font frontend | Padanan di Penpot |
| --- | --- | --- |
| Sans / UI | `-apple-system, BlinkMacSystemFont, Segoe UI, Roboto, …` | **Work Sans** |
| Serif / judul | `ui-serif, Georgia, Cambria, Times New Roman, …` | **Lora** |
| Mono / angka & kode | `ui-monospace, SFMono-Regular, Menlo, Consolas, …` | **JetBrains Mono** |

Skala utama: `12 / 13 / 14 / 16 / 20 / 24 / 30 px`; weight `400 / 500 / 600 / 700`. Detail lengkap ada di [`DESIGN.md`](../DESIGN.md).

## Catatan
- `icons/light` & `icons/dark` dihasilkan dari daftar import `lucide-react` yang benar-benar dipakai di `inertia/`.
- `icons/lucide-extra` adalah referensi Lucide tambahan untuk kebutuhan desain UI/UX umum (termasuk `funnel`/filter, kalender, tag, pengguna, file, sort, upload).
- `icons/antd` adalah referensi ikon Ant Design untuk komponen web (termasuk `filter` dan `filter-filled`, kalender, sort, modal, select, alert).
- Foto produk di `public/uploads/products/` adalah data pengguna/demo, bukan aset UI—jangan dimasukkan ke library desain.
- Jika ada ikon baru di frontend, tambahkan juga ke folder `icons/light/` dan `icons/dark/` dengan nama kebab-case.
