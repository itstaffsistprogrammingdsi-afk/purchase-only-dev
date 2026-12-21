# Design Tokens — DSI Purchase

Arah visual: **ledger gudang** — kertas hangat, tinta gelap, satu stempel ink blue, tipografi serif untuk judul dan angka tabular untuk data. Token warna utama disinkronkan antara `inertia/css/app.css`, `inertia/lib/design_tokens.ts`, dan `inertia/lib/theme.ts` (Ant Design).

## Warna

| Token | Light | Dark | Pemakaian |
|---|---|---|---|
| Primary | `#2F4A6D` | `#A7C0E0` | CTA utama, fokus, tab aktif |
| Primary hover/strong | `#223A59` | `#C2D6EF` | Hover/pressed |
| Primary soft | `#E6EDF5` | `#1C2A3A` | Background aktif/terpilih |
| Accent (teks) | `#7A4E12` | `#D8A04A` | Aksen brass non-status |
| Accent (dekoratif) | `#B7791F` | `#D8A04A` | Garis/ikon dekoratif |
| Accent soft | `#F7EEDF` | `#2B2113` | Latar aksen halus |
| On accent | `#FFFDF9` | `#101823` | Teks di atas primary/aksen |
| On danger | `#FFFDF9` | `#2B0B08` | Teks di atas tombol bahaya |
| Paper | `#F4F1E9` | `#14110F` | Background halaman |
| Surface | `#FFFDF9` | `#1D1916` | Card/input |
| Surface muted | `#F0ECE3` | `#25201C` | Surface sekunder |
| Text | `#211B18` | `#ECE6DF` | Teks utama |
| Text secondary | `#463D36` | `#CFC6BC` | Teks sekunder |
| Text muted | `#6B625A` | `#A89F96` | Meta/caption |
| Sidebar | `#141C27` | `#0B1119` | Sidebar, hero login, kartu aksen |
| Border | `#E5DED3` / `#D7CFC2` | `#302A25` / `#3B332D` | Hairline |
| Success | `#1C6B44` on `#E6F2EA` | `#8BD3AA` on `#14271E` | Status sukses |
| Warning | `#8A4B05` on `#FBF0DC` | `#E5B773` on `#2B2113` | Peringatan |
| Danger | `#9B2C22` on `#FBE9E6` | `#F0A198` on `#2B1715` | Bahaya/error |
| Info | `#245B6E` on `#E3EEF2` | `#8FC4DC` on `#16252B` | Informasi |

Kontras teks utama terhadap paper **15.07:1** (light) / **15.18:1** (dark); primary di atas on-accent **8.90:1** (light) / **9.57:1** (dark); muted di paper **5.29:1** (light) / **7.22:1** (dark); semantic light **5.64–6.45:1** dan dark **8.30–8.96:1**. Accent dekoratif tidak dipakai untuk teks kecil di bawah 18px; gunakan `#7A4E12` untuk teks aksen.

## Tipografi

- `--font-sans`: system UI stack (`-apple-system`, `Segoe UI`, Roboto, sans-serif) untuk body dan kontrol.
- `--font-serif`: `ui-serif, Georgia, Cambria, 'Times New Roman', serif` untuk judul halaman/seksi utama.
- `--font-mono`: `ui-monospace, SFMono-Regular, Menlo, Consolas` untuk angka, kode, nominal.
- Skala: `12px` caption/meta, `13px` secondary, `14px` body, `16px` card title, `18–20px` section, `24–34px` page/hero title. Minimum teks UI `11px` hanya untuk label uppercase/badge; teks bacaan minimal `12px`.
- Line-height: heading `1.15–1.35`, body `1.5–1.6`; weight maksimal `600`.

## Spacing, radius, shadow, motion

- Grid 4px: `4, 8, 12, 16, 20, 24, 32, 40, 48, 64`.
- Padding halaman: 16px mobile, 24px tablet, 32px desktop; card 16–20px; gap 8/12/16.
- Radius: `8px` kontrol kecil, `10px` tombol/input, `14–16px` card/modal; pill hanya chip/badge.
- Shadow: `--shadow-soft` dan `--shadow` netral; tanpa glow/colored shadow.
- Motion: `150ms`/`200ms` ease-out untuk warna/transform/opacity; `prefers-reduced-motion` menonaktifkan animasi.
- Target sentuh minimum **44×44px**; fokus keyboard memakai outline 2px `--focus`.

## Tema

- Web: toggle tema di header/drawer, disimpan di cookie `app_theme` + `data-theme` pada `<html>`.
- Offline/APK: toggle tema di header, disimpan di `localStorage` (`dsi-purchase-theme`), fallback ke `prefers-color-scheme`.
