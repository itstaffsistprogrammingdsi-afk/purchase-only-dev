# Photo Measurement (Dimensi dari Foto) — Plan

Status: **Task 0–7 selesai**. Mode cepat 2 kotak default, mode presisi tersedia,
panduan offline terpasang, E2E Playwright tersedia, dan template validasi
perangkat sudah ada. Langkah berikutnya: Task 8 (uji perangkat fisik).

Spec: `docs/superpowers/specs/2026-12-13-offline-purchasing-design.md` (§4.5, §5.1).
Handoff: `docs/handoff-2026-12-14-offline-purchasing.md` (§7 migration debug, §10 TODO).

## Ringkasan perubahan dari plan sebelumnya

| Hal | Plan lama | Revisi |
|---|---|---|
| Interaksi default | 4 sudut kartu + 4 sudut barang | **Mode cepat: 2 kotak** (kartu, barang) |
| Matematika default | Homografi 4 titik | **Skala per sumbu** dari kotak kartu (tanpa homografi) |
| Mode presisi | Satu-satunya mode | Opsional lewat tautan "Foto miring? Pakai mode presisi" |
| Panduan | Tidak ada | **Wajib**: coach 4 layar + animasi per bentuk + petunjuk kontekstual |
| Kualitas | Area/rasio sisi | Ditambah **konsistensi skala X/Y** (5% fair, 12% rejected) |

## Model interaksi final

### Mode cepat (default)

1. **Kotak kartu** — satu kotak digeser/diubah ukurannya mengikuti tepi kartu.
   Orientasi (portrait/landscape) dideteksi dari rasio kotak. Kotak disimpan
   dinormalisasi 0..1, lalu dikonversi ke unit viewBox agar skala X/Y sebanding.
   `scaleX = sisiHorizonalKartu / lebarKotak`, `scaleY = sisiVertikalKartu / tinggiKotak`.
2. **Kotak barang** — satu kotak terkecil yang memuat siluet.
3. **Hasil instan** + lencana kualitas + tombol **Terapkan ke item**.

Aturan:
- Kartu < 8% lebar frame → `rejected`, pesan "Kartu terlalu kecil di foto,
  dekatkan kamera".
- Selisih `scaleX` dan `scaleY` > 5% → `fair` + "Foto agak miring, coba mode
  presisi"; > 12% → `rejected`.
- Tanpa homografi.

### Mode presisi (opsional)

Tautan "Foto miring? Pakai mode presisi":
- 4 sudut kartu (kiri-atas → searah jarum jam) + kotak barang satu geseran.
- Empat sudut kotak dipetakan lewat `computeHomography`/`boundingBoxMm`.
- Kualitas memakai `assessView` (area kartu, konveks, rasio sisi).

Kedua mode memakai `ShapeKind` dan `resolveDimensions` yang sama.

## Model bentuk dan field

| Bentuk | Foto | Field terisi |
|---|---|---|
| `box` | depan + samping | `length` (depan), `width` (samping), `height` (dari view yang diterapkan) |
| `cylinder` | depan | `diameter`, `height` |
| `sphere` | depan | `diameter` (rata-rata lebar/tinggi siluet) |
| `irregular` | depan + samping | `length`, `width`, `height`; kualitas `estimate` |

Kartu default ID-1/KTP/ATM 85,60 × 53,98 mm; preset A4 297 × 210 mm; kustom (mm).

## Data dan schema

Kolom `purchasing_capture_measurements` sudah diverifikasi di
`database/ci/schema.sql` (id, item_id, photo_id, kind, label, points jsonb,
reference jsonb, measured_mm numeric, corrected_mm numeric, quality, method,
version). **Tidak perlu migration schema.**

Satu baris per dimensi:

- `kind`: `length` | `width` | `height` | `diameter` | `custom`
- `points` JSON: `{ mode, shape, view, cardBox, objectBox, corners?, start?, end? }`,
  koordinat dinormalisasi 0..1
- `reference` JSON: `{ name, widthMm, heightMm }`
- `measured_mm`, `corrected_mm`, `quality`, `method`, `version`
- Server **hanya menyimpan**, tidak menghitung ulang.

Lokal (Dexie `purchase-field-v1`, store `measurements` v2):

`LocalMeasurement` menyimpan `mode`, `shape`, `view`, `cardBox`, `objectBox`,
`points` (mode presisi), `measuredMm`, `correctedMm`, `quality`, `photoSha256`,
`stale`, `version`, `dirty`, `syncState`. Migrasi v2 hanya menambah field;
baris lama dianggap `mode: 'precise'` dan data tidak dihapus.

Retake foto sisi menandai measurement `stale` ("Perlu ukur ulang") dan **tidak**
menghapus field dimensi item.

## Panduan dan animasi

Prinsip:
- Offline penuh, tanpa dependency baru, tanpa video/GIF/Lottie.
- SVG inline + CSS keyframes (transform/opacity).
- Total aset panduan ±19 KB dari target ≤ ±100 kB.
- `prefers-reduced-motion`: urutan gambar/teks statis bernomor.
- Bahasa Indonesia, satu instruksi per langkah, tanpa istilah teknis.
- Tanpa klaim angka akurasi.

Isi:
1. **Coach 4 layar** saat pertama membuka "Ukur dari foto" (kartu menempel,
   foto lurus, dua kotak, cek hasil). Tombol Lanjut/Lewati/penanda halaman,
   status "sudah lihat" di meta Dexie per perangkat.
2. **Animasi mini per bentuk** di pemilih bentuk + keterangan estimasi.
3. **Petunjuk kontekstual** satu kalimat per langkah; animasi tangan saat drag
   pertama; pesan kualitas berupa tindakan; tautan "Kenapa ukuran meleset?".
4. **Tombol "?"** selalu tersedia.
5. **Foto belum ada** → petunjuk + tombol kembali ke kamera.
6. Checklist persiapan menyebut panduan tersimpan untuk offline.

Aksesibilitas:
- `aria-label` per layar, tombol jeda, maksimal 3 putaran animasi.
- Tombol panduan ≥ 44 px; tidak overflow di 360 px.
- Hanya transform/opacity.

## Task

- [x] **0. Revisi plan** — commit `1119937`.
- [x] **1. Geometri** — `computeHomography`, `applyHomography`, `boundingBoxMm`,
  `quadIsConvex`, `scaleFromReferenceBox`, `sizeFromBoxMm`, `scaleMismatch`;
  unit test Japa. Commit `76f5fa4`.
- [x] **2. Bentuk + kualitas** — `resolveDimensions`, `assessView` dengan cek
  skala X/Y, `cbmPreviewM3`. Commit `3b9f2b1`.
- [x] **3. Store lokal** — `mode`, `shape`, `view`, `cardBox`, `objectBox`,
  `photoSha256`, `stale`; Dexie v2 non-destruktif. Commit `0e4b6d6`.
- [x] **4. Endpoint** — mode cepat/presisi, validasi kotak, idempoten, 409/422/403.
  Commit `fa42d27`.
- [x] **5. UI ukur** — mode cepat default, mode presisi, handle ≥44 px,
  pinch-zoom/pan, loupe, pratinjau field + CBM. Commit `d2532de`, perbaikan
  `51b3413` dan `ae4354c`.
- [x] **5b. Panduan** — coach, animasi bentuk, petunjuk kontekstual, "?",
  reduced motion, meta sudah lihat. Commit `d2532de`.
- [x] **5c. Integrasi item** — badge "Dari foto (±)"/"Dikoreksi",
  `correctedMm` + versi baru, sync measurement setelah foto. Commit `d2532de`.
- [x] **6. E2E Playwright otomatis** — `tests/e2e/measure.cjs`, **24/24 check
  lulus** (toleransi 1% presisi / 2% cepat, panduan, koreksi, tabung/bola, sync
  idempoten, offline, visibilitas viewport foto, thumbnail field, overflow).
  Butuh `MEASURE_E2E_PASS`; belum masuk CI.
- [x] **7. Dokumentasi** — `docs/photo-measurement-validation.md` (template 10
  barang tanpa angka karangan), progress, dan handoff diperbarui.

## Review Focus

1. Mode cepat selesai dengan **2 geseran + 1 ketukan Terapkan**.
2. Orientasi kartu otomatis; skala X/Y konsisten (5%/12%).
3. Kartu < 8% lebar frame ditolak dengan pesan jelas.
4. Mode presisi memakai homografi dan tetap 1 kotak barang.
5. Edit manual menyimpan `corrected_mm`; `measured_mm` tetap.
6. Sync idempoten; retry tidak menggandakan, 409 membawa `current`.
7. Retake menandai stale, bukan menghapus field item.
8. Batal/gagal ukur tidak mengubah field manual.
9. `cylinder`/`sphere` tidak mengisi `length`/`width`.
10. Panduan tampil sekali, bisa dibuka ulang, offline, reduced motion, 360 px.

## Non-goals (tahap lanjutan)

- Deteksi marker/ArUco, alas ukur cetak, kontur otomatis, AR/WebXR.
- Kamera dalam aplikasi (`getUserMedia`) + gerbang tilt. Foto diambil lewat
  `input[capture]`, jadi aplikasi tidak bisa mencegah jepretan miring;
  pengaman utama adalah cek skala X/Y dan ukuran kartu.
- Klaim akurasi persen sebelum uji perangkat nyata.

## Batasan keras

- Validasi server tidak berubah (diameter > 0 atau L/W/H > 0).
- Pengukuran 100% client-side, offline.
- Tanpa schema migration; tanpa dependency baru.
- Jangan jalankan `migration:run` di database debug (handoff §7).
- Jangan sentuh flow online, marking code, tracking, atau file di luar kebutuhan.
- Tanpa secret di commit.

## Catatan penempatan modul

Instruksi menyebut `inertia/offline/measure/geometry.ts`. Kode ditempatkan di
`shared/measure/` karena ESLint melarang frontend mengimpor kode `app/`, dan
unit test root tidak dapat mengimpor source project `inertia` (TS6305).
UI tetap berada di `inertia/offline/measure_screen.tsx` dan
`inertia/offline/measure_guide.tsx`.
