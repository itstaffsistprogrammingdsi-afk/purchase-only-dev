# Design Tokens — DSI Purchase

Arah visual: **manifest pengiriman** — tenang, rapi, presisi, mudah dipindai, dengan jangkar tinta hijau tua. Palet memakai kanvas kertas sage, permukaan putih-kertas, satu warna aksi teal dalam, dan warna lain hanya untuk status. Semua teks memakai sans eksplisit lintas OS (tanpa serif, tanpa unduhan font jaringan), angka/kode memakai mono tabular, tanpa gradien/glass/glow dan tanpa animasi dekoratif otomatis.

**Cakupan:** dokumen ini untuk **web utama** (AdonisJS + Inertia + Ant Design). Field app/PWA/APK Online/Offline dipisahkan total dan memakai styling lapangannya sendiri (`inertia/offline/field_base.css`, `offline.css`, `capture.css`, `glass.css`, `theme.ts`) dengan palet mint pastel field 5.1.1 sendiri; perubahan desain web tidak memengaruhi alur kerja lapangan.

**Sumber tunggal warna & font web:** `shared/design_tokens.ts` (diekspor ulang oleh `inertia/lib/design_tokens.ts` plus helper DOM `applyDesignTokens`). Ant Design (`inertia/lib/theme.ts`) membaca token yang sama; CSS web hanya memakai custom property yang disuntikkan `applyDesignTokens` saat boot/ganti tema.

## Warna dasar

| Peran                                            | Terang                | Gelap                  |
| ------------------------------------------------ | --------------------- | ---------------------- |
| Latar (`bg` / `--paper`)                         | `#E7ECE9`             | `#0B1513`              |
| Permukaan (`surface` / `--card`)                 | `#FCFDFB`             | `#111E1B`              |
| Permukaan terangkat (`surfaceElevated`)          | `#FFFFFF`             | `#162622`              |
| Permukaan redup (`surfaceMuted` / `--surface-2`) | `#DCE5E0`             | `#172A25`              |
| Teks (`text` / `--ink`)                          | `#0E1A17`             | `#EAF3EF`              |
| Teks sekunder (`textSecondary` / `--ink-2`)      | `#2F403B`             | `#C7D6D0`              |
| Teks redup (`muted` / `--muted`)                 | `#4F615B`             | `#96ACA5`              |
| Teks halus (`subtle` / `--subtle`)               | `#566A63`             | `#8FA59E`              |
| Garis (`border` / `--line`)                      | `#C9D5D0`             | `#23362F`              |
| Garis kuat (`borderStrong` / `--line-2`)         | `#ADBDB7`             | `#334B43`              |
| Utama (`primary` / `--accent`)                   | `#0B6E62`             | `#36D6C0`              |
| Utama hover (`primaryHover` / `--accent-strong`) | `#08594F`             | `#5FE5D0`              |
| Utama lembut (`primarySoft` / `--accent-soft`)   | `#D3ECE5`             | `#12332D`              |
| Teks di atas utama (`onPrimary` / `--on-accent`) | `#FFFFFF`             | `#05211C`              |
| Teks tombol bahaya (`onDanger` / `--on-danger`)  | `#FFFFFF`             | `#2B0B08`              |
| Fokus (`focusRing` / `--focus`)                  | `rgba(11,110,98,.35)` | `rgba(54,214,192,.45)` |
| Tirai modal (`overlay` / `--overlay`)            | `rgba(8,18,15,.55)`   | `rgba(0,0,0,.66)`      |

### Chrome (sidebar & panel login)

Sidebar desktop memakai gaya yang sama dengan drawer mobile (permukaan terang/gelap), bukan panel hijau tua.

| Peran                                                | Terang                | Gelap                 |
| ---------------------------------------------------- | --------------------- | --------------------- |
| Sidebar (`sidebar`)                                  | `#FCFDFB`             | `#111E1B`             |
| Sidebar hover (`sidebarStrong`)                      | `#EDF2F0`             | `#172A25`             |
| Teks sidebar (`sidebarText`)                         | `#2F403B`             | `#C7D6D0`             |
| Teks redup sidebar (`sidebarMuted`)                  | `#4F615B`             | `#96ACA5`             |
| Item aktif (`sidebarActiveBg` / `sidebarActiveText`) | `#D3ECE5` / `#0B6E62` | `#12332D` / `#36D6C0` |

Item aktif berupa pill lembut (radius 8) dengan ikon dan teks berwarna primary, tanpa garis kiri. `Menu` desktop dan drawer memakai token yang sama (mode light AntD).

### Status (pill: teks / latar tint)

| Tone        | Terang fg / bg        | Gelap fg / bg         |
| ----------- | --------------------- | --------------------- |
| netral      | `#3E4E49` / `#DCE5E0` | `#B6C8C1` / `#1A2C27` |
| info        | `#1B4F9C` / `#D9E6F8` | `#8DB8FF` / `#13213A` |
| sukses      | `#14603A` / `#D6EFDF` | `#5BE39B` / `#12281E` |
| peringatan  | `#7A4708` / `#F7E9CF` | `#F6C451` / `#2B2213` |
| bahaya      | `#8F1D15` / `#F9DDDA` | `#FF8A7E` / `#2E1815` |
| aktif/utama | `#0B6459` / `#D3ECE5` | `#7CEBDD` / `#122B25` |

Semua pasangan teks/latar dan pill diuji otomatis memenuhi WCAG AA 4,5:1 (`tests/unit/design_tokens.spec.ts`). Primary (`--accent`) dipakai untuk teks/ikon/tautan/fokus; isian tombol aksi web memakai token `action-*` mint pastel (`#B4E1D4` terang / `#A8DCCF` gelap) dengan teks hijau tinta gelap. Field app/APK memakai palet lapangannya sendiri dari `field_base.css`. Status selalu disertai label (dot/ikon opsional).

## Tipografi

- Font UI: `-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Noto Sans', 'Liberation Sans', 'DejaVu Sans', Arial, sans-serif` (sans eksplisit lintas OS; `system-ui` tidak dipakai agar tidak jatuh ke font serif di Linux).
- Mono: `ui-monospace, SFMono-Regular, 'SF Mono', Menlo, Consolas, 'Noto Sans Mono', 'Liberation Mono', monospace`.
- **Serif dihapus.** Tidak ada unduhan font jaringan.
- Skala: judul halaman 26–30 px desktop / 22–24 px HP (700, tracking -0.02em); judul seksi 18–20 px (700); judul kartu 16–17 px (600); teks isi **16 px** (web & seluruh field app); meta/label minimum 13 px; tombol 15 px (600).
- Angka KPI (`stat-card__value`) memakai sans 32 px/700 tabular, bukan monospace, agar bukan terasa seperti terminal.
- Input/select/textarea 16 px di HP/field (mencegah zoom keyboard).
- Kode/angka tabel memakai `.mono`/`.code-text` + `font-variant-numeric: tabular-nums`.

## Spacing, radius, shadow, motion

- Grid 4/8 px: `--space-1..12` (4, 8, 12, 16, 20, 24, 32, 40, 48).
- Radius: kontrol 6–8 px, kartu/panel 12 px, modal 14 px, pill hanya badge/chip status.
- Shadow: satu tingkat tipis (`--shadow-soft`/`--shadow`), tanpa glow/colored shadow/blur kaca.
- Kartu: permukaan + border 1 px + radius 12 + padding 16–20. Dashboard KPI memakai satu panel strip terhubung (bukan empat kartu mengambang).
- Motion: transisi 150 ms hanya untuk hover/fokus/tekan; spinner untuk loading; animasi panduan otomatis dihapus; `prefers-reduced-motion` dihormati.
- Target sentuh minimum **44×44 px**. Fokus keyboard outline 2 px `--focus`.

## Tema

- Web: `data-theme` di `<html>` dari cookie `app_theme`; `ThemeProvider` memanggil `applyDesignTokens(mode)`. Toggle tema di header/drawer.
- Field/PWA/APK dikelola terpisah (5.1): tema dan token lapangan ada di `inertia/offline/` dan tidak mengikuti token web.
