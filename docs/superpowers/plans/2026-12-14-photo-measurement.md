# Photo Measurement (Dimensi dari Foto) — Plan

Status: Task 0–2 dikerjakan. Task 3–9 menyusul.

Spec: `docs/superpowers/specs/2026-12-13-offline-purchasing-design.md` (§4.5, §5.1).

## Keputusan (Task 0)

| # | Keputusan | Nilai |
|---|---|---|
| 1 | CBM tabung/bola | Kotak pembatas: `d × d × tinggi` (bola: `d³`) |
| 2 | Kartu acuan | Default ID-1/KTP/ATM 85,6 × 54 mm; preset A4 297 × 210 mm; kustom disimpan di `purchasing_capture_references` |
| 3 | Hasil foto langsung jadi CBM master | Tidak. Hanya mengisi field dimensi item; reviewer memutuskan CBM master |
| 4 | Ambang selisih tinggi antar-foto | 8% → warning, bukan blokir |
| 5 | Bentuk penyimpanan | **Satu baris per dimensi**, sesuai legacy dan kolom skalar `measured_mm`/`corrected_mm`. Tanpa migration |
| 6 | Deteksi marker otomatis | Ditunda (Task 6 go/no-go) |

### Format penyimpanan (tanpa migration)

`purchasing_capture_measurements` yang ada sudah cukup:

- `kind`: `length` \| `width` \| `height` \| `diameter` \| `custom`
- `points`: `{ corners: Point[4], start: Point, end: Point }`, koordinat **dinormalisasi 0..1** terhadap foto
- `reference`: `{ name, widthMm, heightMm }`
- `measured_mm`, `corrected_mm`: skalar mm
- `quality`: `good` \| `fair` \| `estimate` \| `rejected`
- `method`: `photo_manual` \| `photo_marker`
- `photo_id`, `version`, `label`

Satu view menghasilkan beberapa baris (mis. kotak depan → `width` + `height`) dengan `corners` sama dan `start`/`end` berbeda.

## Catatan legacy

Sumber: `/var/www/dsi-purchase/inertia/measure/` (bukan `dsi-purchase-dev`).

- `geometry.ts`: DLT 4 titik, validasi area, konveksitas, pivot, denominator.
- `main.tsx`: 4 sudut kartu + 2 titik ukur; ambang area 0,008 (tolak) / 0,02 (warning); rasio sisi > 2,2 = miring; deteksi blur Laplace; preset KTP 85,6 × 54; titik disimpan 0..1; koreksi manual.
- `store.ts`: `CaptureMeasurement` per dimensi (bukan per view).
- `sync.ts`: measurement disinkronkan setelah foto.

## Task

- [x] 0. Pre-flight + keputusan
- [x] 1. Geometri homografi (`shared/measure/geometry.ts`)
- [x] 2. Aturan bentuk + kualitas (`shared/measure/shapes.ts`, `shared/measure/quality.ts`)
- [x] 3. Penyimpanan lokal (Dexie measurements + stale saat retake)
- [x] 4. Endpoint sync `PUT /api/purchasing/capture/measurements/:id` + route mobile
- [x] 5. UI ukur (canvas, titik, loupe) + integrasi item editor + sync
- [ ] 6. Spike deteksi marker (opsional, ditunda)
- [ ] 7. E2E Playwright otomatis (manual browser E2E sudah lulus)
- [ ] 8. Uji perangkat fisik + kalibrasi
- [x] 9. Dokumentasi + deploy (dokumen, deploy debug, E2E HTTPS manual)

## Acceptance inti

1. Kartu miring/tidak konveks/terlalu kecil → ditolak dengan pesan jelas.
2. Koreksi manual menyimpan `corrected_mm`, `measured_mm` tetap.
3. Upsert idempoten per measurement id + versi.
4. Retake foto → measurement ditandai usang.
5. Batal/gagal ukur tidak mengubah field manual.
6. `cylinder`/`sphere` tidak mengisi `length`/`width`.
7. Nilai mm ≤ 0 atau > 5000 ditolak.
