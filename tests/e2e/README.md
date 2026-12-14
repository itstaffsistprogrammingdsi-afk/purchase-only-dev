# E2E pengukuran dari foto

Skrip Playwright mandiri (tanpa dependency baru) untuk memverifikasi mode cepat,
mode presisi, panduan, koreksi manual, dan sync.

## Menjalankan

```bash
npx playwright install chromium   # sekali per mesin
MEASURE_E2E_PASS=... node tests/e2e/measure.cjs
```

Variabel:

| Variabel | Wajib | Default |
|---|---|---|
| `MEASURE_E2E_PASS` | ya | — |
| `MEASURE_E2E_URL` | tidak | instance debug Sumopod |
| `MEASURE_E2E_USER` | tidak | `ci-superadmin` |
| `MEASURE_E2E_CHROME` | tidak | browser Playwright terpasang |

Jika Playwright hanya punya Chromium penuh (bukan headless shell), arahkan
`MEASURE_E2E_CHROME` ke executable Chrome.

## Perilaku

- Login memakai kredensial dari environment; tidak ada secret di repo.
- Data kunjungan/item/foto dibuat **hanya di IndexedDB** context browser uji.
- Semua request mutasi `/api/purchasing/capture/*` dicegat dan dijawab stub,
  sehingga database server tidak berubah.
- Screenshot empat layar panduan ditulis ke `tmp/measure-guide-*.png`
  (tidak di-commit).
- Exit code 1 bila ada check gagal; ringkasan `n/n checks lulus` dicetak.

## Cakupan

- Panduan muncul sekali, bisa dilewati, tidak muncul lagi setelah reload,
  bisa dibuka lewat tombol "?".
- Mode cepat: 200 × 120 mm pada citra sintetis (toleransi 2%).
- Mode presisi: toleransi 1%.
- Badge "Dari foto (±)" dan koreksi manual (`correctedMm`, `measuredMm` tetap).
- Retake foto menandai measurement lama `stale` ("Perlu ukur ulang").
- Tabung hanya diameter + tinggi; bola hanya diameter.
- Sync mengirim tiap measurement sekali dan sync ulang tidak menggandakan.
- Panduan tetap terbuka saat offline (shell service worker).
- Tanpa overflow horizontal pada 360/390 px.
- Tidak ada error console (online dan offline).
