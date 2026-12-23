# Aset Frontend untuk Penpot

Paket aset ini diambil langsung dari frontend **DSI Purchase** supaya desain UI/UX di Penpot memakai sumber yang sama dengan aplikasi web/PWA/APK.

## Isi paket

| Folder | Isi | Sumber di repo |
| --- | --- | --- |
| `icons/light/` | 64 file SVG ikon Lucide untuk kanvas terang (`stroke #211B18`) | Import `lucide-react` di seluruh `inertia/**` (67 nama import menjadi 64 ikon unik; alias seperti `AlertCircle`/`CircleAlert` dan `Image`/`ImageIcon` berbagi file) |
| `icons/dark/` | 64 file SVG ikon yang sama untuk kanvas gelap (`stroke #ECE6DF`) | Sama, warna mengikuti token `dark.ink` |
| `icons/index.json` | Daftar nama komponen → nama file + versi `lucide-react` | `node_modules/lucide-react/package.json` |
| `icons/LICENSE-lucide.txt` | Lisensi ISC ikon Lucide | `node_modules/lucide-react/LICENSE` |
| `brand/` | Favicon, logo mark (ink/light/currentColor), ikon PWA 192 & 512 | `public/favicon.svg`, `inertia/components/logo.tsx`, `public/offline-icon-*.png` |
| `tokens/design-tokens.json` | Design token W3C DTCG siap impor Penpot: set `Core`, `Light`, `Dark`, tema `Mode/Light` & `Mode/Dark` | `inertia/lib/design_tokens.ts`, `inertia/css/app.css`, `DESIGN.md` |
| `preview/icon-sheet-light.svg` dan `icon-sheet-dark.svg` | Lembar kontak semua ikon + namanya untuk referensi cepat | Dihasilkan dari `icons/` |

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
- Ukuran asli grid **24×24**, stroke **2 px**, ujung bulat. Ukuran UI umum: `16`, `20`, atau `24`.
- Setelah masuk Penpot, ikon berupa vektor yang bisa diubah warna, ukuran, dan ketebalan stroke-nya.
- Jika butuh satu lembar referensi, impor `preview/icon-sheet-light.svg` atau `icon-sheet-dark.svg`.

### 3. Brand & ikon aplikasi
- `brand/logo-mark-ink.svg` — logo mark `#141C27`, untuk latar terang/kertas.
- `brand/logo-mark-light.svg` — logo mark `#FFFDF9`, untuk latar gelap/sidebar.
- `brand/logo-mark-currentcolor.svg` — versi asli `currentColor` dari komponen `Logo`.
- `brand/favicon.svg` — favicon aktif.
- `brand/offline-icon-192.png` & `offline-icon-512.png` — ikon PWA/offline yang dipakai `offline.webmanifest`.

## Tipografi

Frontend memakai font sistem (tidak ada file font yang dibundel):

| Peran | Font frontend | Padanan di Penpot |
| --- | --- | --- |
| Sans / UI | `-apple-system, BlinkMacSystemFont, Segoe UI, Roboto, …` | **Work Sans** |
| Serif / judul | `ui-serif, Georgia, Cambria, Times New Roman, …` | **Lora** |
| Mono / angka & kode | `ui-monospace, SFMono-Regular, Menlo, Consolas, …` | **JetBrains Mono** |

Skala utama: `12 / 13 / 14 / 16 / 20 / 24 / 30 px`; weight `400 / 500 / 600 / 700`. Detail lengkap ada di [`DESIGN.md`](../DESIGN.md).

## Catatan
- Ikon dihasilkan dari daftar import `lucide-react` yang benar-benar dipakai di `inertia/` (bukan seluruh koleksi Lucide).
- Foto produk di `public/uploads/products/` adalah data pengguna/demo, bukan aset UI—jangan dimasukkan ke library desain.
- Jika ada ikon baru di frontend, tambahkan juga ke folder `icons/light/` dan `icons/dark/` dengan nama kebab-case.
