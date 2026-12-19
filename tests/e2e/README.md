# E2E pengukuran dari foto

Skrip Playwright mandiri (tanpa dependency baru) untuk memverifikasi mode garis,
mode presisi, target Barang/Kemasan/Bagian set, panduan, koreksi manual, dan sync.

## Menjalankan

```bash
npx playwright install chromium   # sekali per mesin
MEASURE_E2E_PASS=... node tests/e2e/measure.cjs
```

Variabel:

| Variabel | Wajib | Default |
|---|---|---|
| `MEASURE_E2E_PASS` | ya | â€” |
| `MEASURE_E2E_URL` | tidak | instance debug Sumopod |
| `MEASURE_E2E_USER` | tidak | `ci-superadmin` |
| `MEASURE_E2E_CHROME` | tidak | browser Playwright terpasang |
| `MEASURE_E2E_OFFLINE` | tidak | `1`; isi `0` untuk dev server yang belum mendaftarkan service worker |

Jika Playwright hanya punya Chromium penuh (bukan headless shell), arahkan
`MEASURE_E2E_CHROME` ke executable Chrome.

## Perilaku

- Login memakai kredensial dari environment; tidak ada secret di repo.
- Data pembelian/barang/foto dibuat **hanya di IndexedDB** context browser uji.
- Semua request mutasi `/api/purchasing/capture/*` dicegat dan dijawab stub,
  sehingga database server tidak berubah.
- Screenshot empat layar panduan ditulis ke `tmp/measure-guide-*.png`
  (tidak di-commit).
- Exit code 1 bila ada check gagal; ringkasan `n/n checks lulus` dicetak.

## Cakupan

- Panduan muncul sekali, bisa dilewati, tidak muncul lagi setelah reload,
  bisa dibuka lewat tombol "?".
- Mode garis default: kartu potret, garis mendatar memakai sisi pendek 53,98 mm pada citra sintetis; hasil ditandai Estimasi.
- Mode presisi: toleransi 1%.
- Badge "Dari foto (±)" dan koreksi manual (`correctedMm`, `measuredMm` tetap).
- Hapus foto menandai measurement yang memakai foto itu `stale` ("Perlu ukur ulang").
- Target Barang/Kemasan/Bagian set dan status kelengkapan foto bentuk.
- Tabung hanya diameter + tinggi; bola hanya diameter.
- Sync mengirim tiap measurement sekali dan sync ulang tidak menggandakan.
- Panduan tetap terbuka saat offline (shell service worker; aktif di build produksi).
- Tanpa overflow horizontal pada 360/390 px.
- Tidak ada error console (online dan offline).

## E2E lokal tanpa server (`field_flow.cjs`)

```bash
npm run build:native
node tests/e2e/field_flow.cjs
```

Skrip menyajikan `dist-native` lokal, mengisi IndexedDB browser uji, dan
memverifikasi alur cepat pembelian, antrean "Perlu dilengkapi", status foto
PWA, deteksi kartu + selisih ukur (target 1–4 mm / ≤0,4 cm), fallback manual/kamera,
layout kamera 320×568–1024×768 dan landscape, serta matriks viewport tanpa overflow.
Tidak memerlukan kredensial atau mengubah database.
