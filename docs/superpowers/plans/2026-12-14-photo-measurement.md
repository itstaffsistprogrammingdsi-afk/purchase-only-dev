# Photo Measurement (Dimensi dari Foto) — Plan

Status: **revisi interaksi**. Belum ada kode baru untuk mode cepat; implementasi
sebelumnya (4 sudut kartu + 2 titik barang) dipertahankan sebagai **mode presisi**
dan akan dijadikan opsi. Default berubah ke **mode cepat 2 kotak**.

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

1. **Kotak kartu** — pengguna menggeser/mengubah ukuran satu kotak mengikuti tepi
   kartu acuan. Orientasi (portrait/landscape) dideteksi dari rasio kotak.
   `scaleX = cardWidthMm / boxWidthPx`, `scaleY = cardHeightMm / boxHeightPx`.
   Untuk kartu portrait, lebar/tinggi kartu ditukar agar cocok dengan orientasi.
2. **Kotak barang** — satu kotak terkecil yang memuat siluet.
   `widthMm = boxWidthPx × scaleX`, `heightMm = boxHeightPx × scaleY`.
3. **Hasil instan** + lencana kualitas + tombol **Terapkan ke item**.

Aturan:
- Kartu < 8% lebar frame → `rejected`, pesan "Kartu terlalu kecil di foto,
  dekatkan kamera".
- Selisih `scaleX` dan `scaleY` > 5% → `fair` + "Foto agak miring, coba mode
  presisi"; > 12% → `rejected`.
- Tidak ada homografi di mode ini.
- Hanya transform/opacity untuk animasi; target sentuh handle ≥ 44 px.

### Mode presisi (opsional)

Tombol "Foto miring? Pakai mode presisi" di layar ukur:
- 4 sudut kartu (kiri-atas → searah jarum jam) + kotak barang (tetap satu
  geseran/resize). Empat sudut kotak dipetakan lewat homografi.
- Memakai `computeHomography`, `applyHomography`, `boundingBoxMm`, `quadIsConvex`
  yang sudah ada.
- Kualitas memakai `assessView` (area kartu, konveks, rasio sisi).

Kedua mode memakai `ShapeKind` dan `resolveDimensions` yang sama.

## Model bentuk dan field

| Bentuk | Foto | Field terisi |
|---|---|---|
| `box` | depan + samping | `length` (depan), `width` (samping), `height` (rata-rata, warning >8%) |
| `cylinder` | depan | `diameter`, `height` |
| `sphere` | depan | `diameter` (rata-rata lebar/tinggi siluet) |
| `irregular` | depan + samping | `length`, `width`, `height`; kualitas selalu `estimate` |

Kartu default ID-1/KTP/ATM 85,60 × 53,98 mm; preset A4 297 × 210 mm; kustom (mm).

## Data dan schema

Kolom `purchasing_capture_measurements` sudah diverifikasi di
`database/ci/schema.sql` (id, item_id, photo_id, kind, label, points jsonb,
reference jsonb, measured_mm numeric, corrected_mm numeric, quality, method,
version). **Tidak perlu migration schema.**

Satu baris per dimensi (legacy-compatible, kolom skalar):

- `kind`: `length` | `width` | `height` | `diameter` | `custom`
- `points` JSON: `{ mode: 'quick'|'precise', shape, view, cardBox, objectBox,
  corners? }` — koordinat dinormalisasi 0..1 terhadap foto
- `reference` JSON: `{ name, widthMm, heightMm }`
- `measured_mm`, `corrected_mm`, `quality`, `method`, `version`
- Server **hanya menyimpan**, tidak menghitung ulang geometri.

Lokal (Dexie `purchase-field-v1`, store `measurements`):

`LocalMeasurement` menyimpan `mode`, `shape`, `view`, `cardBox`, `objectBox`,
`points` (mode presisi), `measuredMm`, `correctedMm`, `quality`, `photoSha256`,
`stale`, `version`, `dirty`, `syncState`.

**Dexie naik versi** (v1 → v2) hanya menambah field/index; data lama tidak
dihapus. Baris lama dianggap `mode: 'precise'`.

Retake foto sisi menandai measurement `stale` ("Perlu ukur ulang") dan **tidak**
menghapus field dimensi item.

## Panduan dan animasi (wajib, bagian Task 5)

Prinsip:
- Offline penuh, tanpa dependency baru, tanpa video/GIF/Lottie.
- SVG inline + CSS keyframes (transform/opacity).
- Total aset panduan ≤ ±100 kB (ukuran akhir dilaporkan).
- `prefers-reduced-motion`: tampilkan urutan gambar statis bernomor.
- Bahasa Indonesia, satu instruksi per langkah, tanpa istilah teknis.
- Tanpa klaim angka akurasi.

Isi:
1. **Coach 4 layar** saat pertama membuka "Ukur dari foto":
   kartu menempel (salah: di meja; benar: rata sisi), foto lurus + jarak ±3×
   tebal, geser kotak kartu lalu barang, cek hasil lalu Terapkan.
   Tombol Lanjut, Lewati, penanda halaman; status "sudah lihat" di meta Dexie
   (per perangkat), tidak muncul lagi otomatis.
2. **Animasi mini per bentuk** di pemilih bentuk (kotak, tabung, bola, tidak
   beraturan) + keterangan estimasi untuk tidak beraturan.
3. **Petunjuk kontekstual** satu kalimat di atas layar sesuai langkah; animasi
   tangan sekali saat drag pertama; pesan kualitas berupa tindakan; tautan
   "Kenapa ukuran meleset?" saat `fair`/`rejected`.
4. **Tombol "?"** selalu tersedia → buka ulang coach + "Lihat ulang panduan".
5. **Foto belum ada** → petunjuk singkat + tombol ke kamera.
6. Halaman "Siapkan mode offline": satu baris bahwa panduan tersimpan untuk
   offline; masukkan aset panduan ke checklist/ cache SW.

Aksesibilitas:
- Semua animasi punya padanan teks (`aria-label`/deskripsi) + tombol jeda.
- Autoplay maksimal 3 putaran.
- Tombol panduan ≥ 44 px; kontras sesuai tema; tidak overflow di 360 px.
- Hanya transform/opacity.

## Task (berurutan, commit kecil)

- [ ] **0. Revisi plan** (dokumen ini) — selesai sebelum kode; laporkan ringkasan.
- [x] **1. Geometri** — pertahankan `computeHomography`, `applyHomography`,
  `boundingBoxMm`, `quadIsConvex`; tambah `scaleFromReferenceBox(boxPx, cardMm)`
  dan `sizeFromBoxMm(scale, boxPx)`. Unit test Japa TDD memakai citra sintetis.
- [x] **2. Bentuk + kualitas** — `resolveDimensions`, `assessView`,
  `cbmPreviewM3`; tambah cek konsistensi skala X/Y (5%/12%). Test.
- [x] **3. Store lokal** — `mode`, `shape`, `view`, `cardBox`, `objectBox`,
  `photoSha256`, `stale`; Dexie v2 migrasi non-destruktif; retake → stale.
- [x] **4. Endpoint** — `PUT /api/purchasing/capture/measurements/:id` +
  route mobile; validasi `mode`/`shape`; idempoten, 409 + `current`, 403,
  422 (item/photo tidak ada, mm ≤ 0 atau > 5000). Server tidak menghitung.
- [ ] **5. UI ukur** — mode cepat default, mode presisi opsional; kotak dengan
  handle ≥ 44 px, drag, pinch-zoom, pan, loupe; hasil instan; pratinjau field +
  CBM; terapkan.
- [ ] **5b. Panduan** — coach, animasi bentuk, petunjuk kontekstual, tombol "?",
  reduced motion, cache offline, meta "sudah lihat".
- [ ] **5c. Integrasi item** — lencana "Dari foto (±)"; edit manual → "Dikoreksi"
  + `correctedMm`; tombol "Ukur dari foto"; sync measurement setelah foto.
- [ ] **6. E2E Playwright** — citra sintetis; toleransi 1% presisi, 2% cepat;
  retake, edit manual, reload offline, sync berulang tanpa duplikat,
  tabung/bola hanya diameter (+tinggi tabung); panduan (muncul sekali, "?",
  offline); tanpa error console/network; screenshot ke `tmp/`.
- [ ] **7. Dokumentasi** — `docs/progress.md`, handoff, dan
  `docs/photo-measurement-validation.md` (template uji perangkat; tanpa angka
  hasil karangan).

## Review Focus (revisi)

1. Mode cepat selesai dengan **2 geseran + 1 ketukan Terapkan**.
2. Orientasi kartu terdeteksi otomatis; skala X/Y konsisten (5%/12%).
3. Kartu < 8% lebar frame ditolak dengan pesan jelas.
4. Mode presisi memakai homografi dan tetap 1 kotak barang.
5. Edit manual menyimpan `corrected_mm`; `measured_mm` tetap.
6. Sync idempoten (retry tidak menggandakan; 409 membawa `current`).
7. Retake menandai stale, bukan menghapus field item.
8. Batal/gagal ukur tidak mengubah field yang sudah manual.
9. `cylinder`/`sphere` tidak mengisi `length`/`width`.
10. Panduan tampil sekali, bisa dibuka ulang, jalan offline, hormati reduced
    motion, tanpa overflow 360 px.

## Non-goals (tahap lanjutan)

- Deteksi marker/ArUco, alas ukur cetak, kontur otomatis, AR/WebXR.
- Kamera dalam aplikasi (`getUserMedia`) + gerbang tilt. Catatan: foto diambil
  lewat `input[capture]`, jadi aplikasi tidak bisa mencegah jepretan miring;
  pengaman utama adalah cek skala X/Y dan ukuran kartu.
- Klaim akurasi persen di UI/dokumen sebelum uji perangkat nyata.

## Batasan keras

- Validasi server tidak berubah (diameter > 0 **atau** L/W/H > 0).
- Pengukuran 100% client-side, offline.
- Tanpa schema migration; tanpa dependency baru.
- Jangan jalankan `migration:run` di database debug (handoff §7).
- Jangan sentuh flow online, marking code, tracking, atau file di luar kebutuhan.
- Tanpa secret di commit.

## Selisih dengan implementasi yang sudah ada (perlu keputusan)

Repo saat ini sudah memiliki (dari iterasi sebelumnya):

- `shared/measure/geometry.ts`, `quality.ts`, `shapes.ts` + 19 unit test.
- Store `measurements` + stale saat retake.
- Endpoint web/mobile + 4 functional test.
- `inertia/offline/measure_screen.tsx` dengan interaksi **4 sudut kartu + 2 titik**
  (setara mode presisi), integrasi item editor, dan sync.
- APK r4 dan dokumentasi awal.

Yang perlu diubah untuk revisi ini:

1. Mode cepat default + fungsi skala; UI kotak (bukan titik).
2. Field `mode`/`box` di local + payload server; baris lama → `precise`.
3. `assessView` menerima skala X/Y.
4. Panduan/animasi (belum ada).
5. E2E Playwright (belum ada).
6. Penempatan modul: instruksi menyebut `inertia/offline/measure/`, sedangkan
   kode saat ini di `shared/measure/`. Alasan: eslint melarang frontend
   mengimpor `app/`, dan test root tidak bisa mengimpor source project
   `inertia` (TS6305). **Rekomendasi: pertahankan `shared/measure/`.**
