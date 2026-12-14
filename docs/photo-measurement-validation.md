# Validasi Pengukuran dari Foto (Template Uji Perangkat)

Dokumen ini adalah **template**. Jangan mengisi angka sebelum uji perangkat
nyata dilakukan. Aplikasi tidak menampilkan klaim akurasi persen; lencana
hanya "±" dan kualitas (Baik/Cukup/Estimasi/Perlu diulang).

## Tujuan

1. Mengukur galat dimensi dari foto pada perangkat dan kondisi lapangan nyata.
2. Menilai apakah panduan cukup dipahami pengguna baru tanpa penjelasan lisan.
3. Menetapkan ambang kualitas dan petunjuk yang layak sebelum rilis.

## Alat dan bahan

- 10 barang dengan ukuran ground truth diukur penggaris/meteran:
  - 3 kotak/balok
  - 2 tabung
  - 2 bola
  - 3 tidak beraturan/lunak (mis. boneka)
- Kartu ID-1/KTP/ATM (85,60 × 53,98 mm) dan kertas A4 (297 × 210 mm).
- Dua perangkat bila tersedia (Android Chrome; iOS Safari).
- Aplikasi versi/commit: `________________`.
- Tanggal uji: `________________`.

## Prosedur per barang

1. Siapkan barang dalam kondisi akan dikirim/dikemas.
2. Tempel kartu rata dengan sisi yang difoto; jangan di meja terpisah.
3. Ambil foto lurus dari depan, jarak sekitar 3× tebal barang.
4. Buka item → **Ukur dari foto** → pilih bentuk.
5. Mode cepat: geser kotak kartu, geser kotak barang, lihat hasil.
6. Bila kualitas Cukup/Perlu diulang, coba mode presisi.
7. Catat hasil aplikasi sebelum koreksi manual.
8. Terapkan, lalu bandingkan dengan ground truth.

## Rumus galat

Untuk setiap dimensi:

```
galat % = |nilai aplikasi − ground truth| / ground truth × 100
```

Catat juga selisih absolut (mm). Untuk bola, ground truth adalah diameter.
Untuk tabung, diameter dan tinggi. Untuk tidak beraturan, sepakati dulu cara
mengukur ground truth (kotak pembatas terkecil) agar perbandingan adil.

## Tabel hasil — kotak/balok

| # | Barang | Sisi | L truth (mm) | L app (mm) | Galat L % | W truth | W app | Galat W % | H truth | H app | Galat H % | Kualitas | Catatan |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 1 | | depan | | | | | | | | | | | |
| 2 | | depan | | | | | | | | | | | |
| 3 | | depan | | | | | | | | | | | |

## Tabel hasil — tabung

| # | Barang | Diameter truth | Diameter app | Galat % | Tinggi truth | Tinggi app | Galat % | Kualitas | Catatan |
|---|---|---|---|---|---|---|---|---|---|
| 4 | | | | | | | | | |
| 5 | | | | | | | | | |

## Tabel hasil — bola

| # | Barang | Diameter truth | Diameter app | Galat % | Kualitas | Catatan |
|---|---|---|---|---|---|---|
| 6 | | | | | | |
| 7 | | | | | | |

## Tabel hasil — tidak beraturan/lunak

| # | Barang | Cara ground truth | L truth | L app | W truth | W app | H truth | H app | Galat maks % | Kualitas | Catatan |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 8 | | kotak pembatas | | | | | | | | | |
| 9 | | kotak pembatas | | | | | | | | | |
| 10 | | kotak pembatas | | | | | | | | | |

## Variasi kondisi (minimal 3 barang)

| Barang | Jarak kamera | Kemiringan | Pencahayaan | Kartu | Mode | Hasil |
|---|---|---|---|---|---|---|
| | dekat / disarankan / jauh | lurus / agak miring / miring | terang / redup | KTP / A4 | cepat / presisi | |

## Panduan: pemahaman pengguna baru

Untuk 3 pengguna baru, tanpa penjelasan lisan:

| Pengguna | Panduan tampil otomatis? | Dilewati? | Bisa selesai 1 pengukuran? | Langkah membingungkan | Saran perbaikan |
|---|---|---|---|---|---|
| A | | | | | |
| B | | | | | |
| C | | | | | |

Pertanyaan yang dicatat: apakah kartu menempel dipahami, apakah arti dua kotak
dipahami, apakah pesan kualitas bisa ditindaklanjuti, apakah tombol "?"
ditemukan.

## Keputusan setelah data terkumpul

- [ ] Ambang kualitas (8%/5%/12%) sesuai data atau perlu disesuaikan.
- [ ] Petunjuk jarak/kemiringan perlu diperjelas.
- [ ] Mode presisi cukup terjangkau untuk kasus foto miring.
- [ ] Galat kotak pada kondisi disarankan: `____%` (isi dari data).
- [ ] Siap pilot / perlu perbaikan.

## Catatan

- Jangan mengisi angka placeholder dengan asumsi.
- Hasil uji perangkat disimpan bersama dokumen ini; jangan commit data pribadi
  penguji.
