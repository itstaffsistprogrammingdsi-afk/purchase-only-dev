# Desain: Batch pengiriman opsional di APK

## Tujuan

Menyamakan konteks batch antara web dan APK tanpa memperlambat pembelian
langsung di lapangan. Petugas dapat mengaitkan pembelian ke batch yang sudah
ada, menyiapkan batch baru, atau tetap menyimpan pembelian tanpa batch.

## Kondisi saat ini

- Web sudah memiliki daftar dan pengelolaan `purchase_batches`.
- Bootstrap field sudah mengirim batch ke client dan menyimpannya di IndexedDB.
- `LocalVisit` sudah memiliki `purchaseBatchId` dan `batchNumber`.
- Backend submit sudah dapat memakai batch existing atau membuat batch dari
  `batchNumber`.
- Form APK selalu mengirim `purchaseBatchId: null` dan `batchNumber: null`,
  sehingga seluruh pembelian dari APK menjadi pembelian langsung.

## Pendekatan yang dipilih

### A. Tetap tanpa batch

Tidak ada perubahan. Ini paling sederhana, tetapi hubungan pembelian lapangan
ke kelompok pengiriman hilang dan harus dilengkapi manual dari web.

### B. Batch opsional di header APK — dipilih

Tambahkan pilihan singkat di data pembelian:

1. **Tanpa batch** (default)
2. **Pilih batch** dari batch yang sudah tersinkron
3. **Buat batch baru** dengan nomor batch

Pilihan berlaku untuk seluruh pembelian/kunjungan. Web tetap menjadi tempat
pengelolaan lengkap batch. Pendekatan ini mempertahankan pembelian langsung dan
tetap menyediakan pengelompokan saat petugas sudah mengetahui batch-nya.

### C. Batch wajib

Tidak dipilih karena pembelian langsung tetap merupakan alur bisnis yang valid,
dan kewajiban batch menambah hambatan saat petugas bekerja offline atau belum
mengetahui nomor pengiriman.

## Perilaku yang dirancang

### Batch existing

- APK menampilkan batch dari cache dengan pencarian nomor batch.
- Setelah dipilih, `purchaseBatchId` dan `batchNumber` disimpan pada kunjungan.
- Tipe pembelian mengikuti tipe batch yang dipilih.
- Metadata batch yang relevan (nomor, tipe, negara/tanggal bila tersedia)
  ditampilkan sebagai ringkasan; data batch tidak diduplikasi sebagai batch baru.

### Batch baru

- APK menampilkan input nomor batch.
- Nomor batch disimpan pada draft lokal; batch belum dibuat di server ketika
  form baru disimpan.
- Saat submit, backend yang sudah ada membuat atau menemukan batch berdasarkan
  nomor tersebut lalu mengaitkan pembelian ke batch itu.
- Jika nomor tersebut sudah ada di cache, APK memberi peringatan agar petugas
  memilih batch existing daripada membuat pilihan baru.

### Tanpa batch

- Ini tetap menjadi pilihan awal.
- Submit mempertahankan `purchaseBatchId = null` dan `batchNumber = null`.
- Backend tetap membuat pembelian langsung seperti sekarang.

### Draft, offline, dan sinkronisasi

- `batchMode`, `batchId`, dan `batchNumber` ikut tersimpan di draft form lokal.
- Batch existing hanya dapat dipilih dari master yang sudah tersinkron.
- Batch baru tidak memerlukan koneksi saat diketik; pembuatan sebenarnya terjadi
  ketika kunjungan disubmit.
- Tidak ada endpoint baru, tabel baru, atau migrasi database.

## Batasan

- APK tidak menyediakan edit/hapus batch penuh.
- Pengelolaan batch, koreksi data batch, dan pemeriksaan akhir tetap dilakukan
  melalui web.
- Versi pertama tidak mengubah batch pada kunjungan yang sudah finalized.

## Hasil yang dianggap selesai

- Form APK menampilkan pilihan batch opsional yang dapat digunakan online dan
  offline.
- Pembelian tanpa batch tetap dapat dibuat dan difinalisasi.
- Pembelian dengan batch existing menghasilkan `purchase_batch_id` yang benar.
- Batch baru dari APK menghasilkan batch dan relasi pembelian saat submit.
- Draft yang ditutup lalu dibuka kembali mempertahankan pilihan batch.
- Validasi existing/new batch menampilkan pesan yang jelas.
- Test unit/functional mencakup ketiga mode batch dan tidak mengubah alur
  pembelian langsung.
