# Manual Book — Pembelian Offline (Mobile)

Panduan singkat untuk pengguna aplikasi **Pembelian Offline** di HP Android/PWA.  
Tidak perlu internet saat mencatat pembelian. Internet hanya dibutuhkan saat mengirim/menyelesaikan pembelian.

> **Intinya ada 3 langkah:**  
> **1) Isi data pembelian → 2) Tambah barang & foto → 3) Selesaikan Pembelian.**

---

## 1. Sebelum mulai

1. Buka aplikasi **Pembelian Offline**.
2. Pastikan HP terhubung internet saat pertama kali membuka aplikasi (untuk login dan menyiapkan data).
3. Di halaman utama, bagian **Pengaturan & status perangkat** bisa dibuka untuk memastikan **Data master** sudah siap. Jika belum, tekan **Perbarui data master**.
4. Kalau sudah pernah login, aplikasi tetap bisa dipakai walau nanti tidak ada sinyal.

![Halaman utama Pembelian Offline](./manual-mobile/home.png)

> **Tips:** tombol utama ada di kartu paling atas: **Buat pembelian baru**.

---

## 2. Langkah 1 — Isi data pembelian

Tekan **Buat pembelian baru**, lalu isi:

| Bagian | Yang perlu dilakukan |
|---|---|
| **Judul pembelian** | Isi nama yang mudah dikenali, misalnya `Beli lampu di Toko A`. |
| **Batch pengiriman (opsional)** | Default-nya **Tanpa batch** untuk pembelian langsung. Pilih **Pilih batch** untuk memakai batch yang sudah tersinkron, atau **Buat batch baru** untuk menyimpan nomor batch di perangkat. Batch baru dibuat saat pembelian diselesaikan dan berhasil dikirim ke server. |
| **Supplier** | Pilih supplier yang sudah ada, atau tekan **Supplier baru** untuk mengetik nama toko/supplier baru. |
| **Nomor invoice supplier** | Wajib diisi. Contoh: `INV-2026-001`. |
| **Tujuan barang** | Biasanya sudah terisi otomatis (gudang & divisi). Ubah jika perlu. |
| **Opsional** | Tekan bagian **Opsional** bila perlu mengisi tanggal invoice, mata uang, kurs, jatuh tempo, atau catatan. Bisa juga dilewati dulu. |

Setelah selesai, tekan **Simpan & lanjut ke barang**. Aplikasi langsung membuat barang pertama dan membuka formulir **Barang baru**.

> **Target waktu persiapan ±1 menit:** cukup isi data utama (nama, batch bila ada, supplier, invoice); tujuan sudah terisi otomatis bila master tunggal dan bagian **Opsional** bisa dilewati.

> **Penting:** jangan lupa **Nomor invoice supplier** — tanpa itu pembelian belum bisa diselesaikan.
>
> **Catatan batch:** pengelolaan lengkap batch (ubah atau hapus) tetap dilakukan melalui web. Jika pembelian tidak termasuk pengiriman tertentu, biarkan **Tanpa batch**.

---

## 3. Langkah 2 — Tambah barang (target 2–3 menit per barang)

Checklist di bawah judul formulir menunjukkan yang sudah selesai: **Produk, Harga, Foto, Ukuran**.

### A. Isi produk, jumlah, harga

1. **Produk:** pilih **Pilih produk** untuk barang yang sudah ada, atau **Produk baru** lalu ketik namanya. Cukup nama produk; detail lain ada di **Lengkapi nanti**.
2. **Jumlah barang:** default `1`; ubah bila perlu.
3. **Harga:** isi **Harga satuan** sesuai mata uang (`IDR`).

![Halaman barang dengan checklist progres](./manual-mobile/item.png)

### B. Ambil foto barang

1. Di bagian **Foto barang**, pilih **Bentuk barang** (default **Kotak / balok**):
   - **Kotak / balok** — perlu **Atas + Depan**
   - **Tabung** — perlu **Depan/Samping + Atas**
   - **Bola** — cukup satu foto jelas
   - **Tidak beraturan** — foto sesuai kebutuhan
2. Target default adalah **Barang**. Untuk kemasan atau bagian set, buka **Target ukur: Barang (ubah)**.
3. Tekan **Ambil** pada kotak foto. Kamera akan terbuka **penuh di layar HP** (seperti kamera bawaan). Pratinjau menampilkan seluruh bingkai kamera apa adanya (tidak dizoom), jadi dekatkan atau jauhkan HP seperti memakai kamera biasa. Arahkan kamera ke barang dan **kartu acuan** (KTP/kartu ATM/kartu lain).
4. Selagi kamera diarahkan, aplikasi langsung memeriksa kartu di pratinjau kamera:
   - **Mencari kartu acuan…** = kartu belum terbaca. Dekatkan kartu, pastikan terang dan terlihat utuh.
   - **Kartu siap difoto (hijau)** = kartu terdeteksi, utuh, lurus, dan jelas. Kotak hijau mengelilingi kartu.
   - **Kuning/merah** = ada peringatan posisi kartu; ikuti petunjuk di bawah pratinjau sebelum memotret.
   - Tombol **Ambil foto** tetap bisa ditekan walau kartu belum terdeteksi. Jika kartu tidak terbaca otomatis, ukur dengan **Garis kartu manual** di layar ukur.
5. Pastikan:
   - kartu terlihat jelas dan tidak terpotong — **kartu boleh berada di sebelah/mana pun dalam bingkai**, tidak harus di tengah,
   - kartu diletakkan **sejajar dan sebidang** dengan sisi barang yang diukur — kartu boleh mendatar atau dipegang tegak selama sejajar dengan sisi itu,
   - kartu dan sisi barang **sama jauh dari kamera** — jangan menaruh kartu di depan atau di belakang barang,
   - foto tidak goyang/buram.
6. Tekan **Ambil foto**. Jika kamera dalam aplikasi tidak bisa dibuka, gunakan **Kamera sistem / pilih foto**.
7. Ambil foto wajib berikutnya bila belum lengkap. Untuk sisi tambahan, buka **Sisi foto lain (opsional)**.
8. **Setelah semua foto wajib lengkap, layar ukur terbuka otomatis.** Jika belum terbuka, tekan **Ukur dari foto** di bagian **Ukuran (cm)**.

![Pratinjau kamera penuh layar menampilkan seluruh bingkai dengan cek kartu langsung](./manual-mobile/camera.png)

> **Catatan:** kartu acuan dideteksi otomatis dari foto. Latar belakang yang sangat ramai dapat membuat kartu sulit dibaca; jika aplikasi ragu, ia menolak menebak dan meminta Anda memakai **Garis kartu manual** — ini disengaja agar tidak salah ukur. Cek langsung di kamera hanya memeriksa yang terlihat di foto (utuh, lurus, jelas); posisi **sejajar & sama jauh dari kamera** tetap perlu Anda pastikan dan dicentang di layar ukur.

![Alur cek kartu dan ukur dari foto](./manual-mobile/alur-cek-kartu.svg)

### C. Ukur dari foto (satu layar untuk semua sisi)

Ukuran wajib lengkap sebelum pembelian bisa diselesaikan. Layar ukur terbuka otomatis setelah foto wajib lengkap; panduan lengkap bisa dibuka kapan saja lewat tombol **?** di pojok kanan atas.

1. Tunggu sampai kartu terdeteksi otomatis. Jika posisinya salah atau tidak terdeteksi, tekan **Garis kartu manual** (atau **Mode presisi**).
2. Periksa panel **Cek posisi kartu**:
   - **Hijau** = kartu utuh, bentuk lurus/wajar, sisi kartu jelas, dan garis ukur cukup dekat dengan kartu.
   - **Kuning** = bisa lanjut dengan catatan; peringatan ikut tampil di hasil.
   - **Merah** = tidak bisa lanjut. Geser/perbaiki sudut kartu, foto ulang, atau ganti ke **Garis kartu manual** / **Mode presisi**.
   - Centang **“Kartu sejajar dengan sisi barang & sama jauh dari kamera”** sebelum menarik garis dan menekan **Lihat hasil**. Untuk kartu yang terdeteksi otomatis, sisi acuan (panjang/pendek) dihitung otomatis.
3. Tarik satu garis dari ujung ke ujung barang mengikuti garis bantu grid (mis. **Panjang** di foto **Atas**), lalu tekan **Lihat hasil**. Jika memakai **Garis kartu manual**, setelah garis kartu selesai aplikasi otomatis lanjut ke langkah menarik garis barang — tidak perlu menekan **Lanjut ke barang**.
   - Setelah garis barang selesai, tampilan otomatis masuk **mode gulir** supaya geser layar tidak sengaja menarik garis. Tombol **Gulir** (pojok foto) bisa ditekan kapan saja untuk menggeser halaman tanpa menggambar; tekan **Gambar** untuk kembali menarik atau mengubah ujung garis.
4. Panel hasil menampilkan **Ukuran belum lengkap (1/3)** dengan tombol ukuran berikutnya, misalnya **Ukur Lebar (foto Atas)** dan **Ukur Tinggi (foto Depan)**:
   - Tekan tombol ukuran berikutnya; aplikasi otomatis memilih foto yang sesuai bila perlu.
   - Jika berpindah foto, centang lagi **“Kartu sejajar dengan sisi barang & sama jauh dari kamera”**.
   - Tarik garis dan tekan **Lihat hasil** sampai muncul **Semua ukuran sudah terisi (3/3)**.
5. Periksa angkanya, lalu tekan **Terapkan ke barang**. Kolom **Ukuran (cm)** terisi otomatis dan checklist berubah **Ukuran 3/3**.
6. Tekan **Simpan barang** untuk menyimpan lalu kembali ke halaman pembelian, atau **Simpan & tambah barang** untuk barang berikutnya.

![Layar ukur dari foto](./manual-mobile/measure.png)

> **Penting agar ukuran akurat (target selisih 1–4 mm / ≤0,4 cm):**
> - **Letakkan kartu SEJAJAR & SEBIDANG dengan sisi barang yang diukur**, dan **sama jauh dari kamera**. Kartu boleh mendatar atau dipegang tegak selama sejajar dengan sisi yang diukur; jangan menaruh kartu di depan atau di belakang barang — perbedaan jarak bisa membuat hasil meleset.
> - Untuk barang panjang (lebih dari ±25 cm), gunakan **Kertas A4** sebagai acuan atau pastikan KTP sejajar dengan sisi barang.
> - **Perbesar foto** dengan tombol zoom (sampai 4×) atau cubit dua jari. Saat zoom, gunakan tombol **Geser foto** atau geser dua jari untuk memindahkan tampilan. Saat menarik ujung garis atau sudut kartu, **loupe** (kaca pembesar) muncul untuk membantu menempatkan titik dengan tepat.
> - Jika memakai **Garis kartu manual**: tarik garis pada salah satu sisi kartu, lalu pilih **Sisi panjang (8,6 cm)** atau **Sisi pendek (5,4 cm)** sesuai sisi yang benar-benar Anda gambar. Salah pilih sisi membuat hasil meleset jauh. Garis manual tidak bisa mengecek kelurusan/bentuk kartu secara otomatis; gunakan **Mode presisi** bila ingin dicek otomatis.
> - Panel **Cek posisi kartu** hanya memeriksa yang bisa dibaca dari foto (utuh, lurus, perspektif wajar, dekat dengan garis ukur). Konfirmasi centang tetap wajib karena posisi 3D “sejajar & sama jauh dengan barang” tidak bisa dibuktikan dari satu foto.

**Cara manual (bila tidak memotret):**

1. Di bagian **Ukuran (cm)**, ketik langsung **Panjang**, **Lebar**, **Tinggi** (atau **Diameter** sesuai bentuk barang).
2. Tekan **Simpan barang**.

> **Lengkapi nanti** sekarang hanya berisi opsional: **Tujuan barang**, **Detail produk** (untuk produk baru), dan **Catatan**. Dimensi dan tombol ukur selalu ada di bagian **Ukuran (cm)**.

> Jika kartu tidak terdeteksi otomatis, aplikasi akan menampilkan pilihan **Garis kartu manual** atau Anda bisa mengisi ukuran secara manual. Deteksi otomatis sengaja menolak kandidat yang meragukan di latar belakang ramai. Untuk hasil terbaik: foto lebih terang, tidak buram, kartu terlihat utuh, dan kartu sejajar/sama jauh dengan sisi barang.

---

## 4. Langkah 3 — Periksa lalu selesaikan pembelian

Setelah barang disimpan, Anda kembali ke halaman pembelian:

![Halaman pembelian](./manual-mobile/visit.png)

1. Lihat daftar **Barang yang dibeli**. Tekan barang bila ingin mengubahnya.
2. Jika ada yang kurang, kartu **Yang masih perlu dilengkapi** akan menampilkan satu tombol perbaikan per masalah:
   - **Tambah barang** — jika belum ada barang
   - **Buka foto** — ambil foto yang kurang
   - **Isi ukuran** — lengkapi semua dimensi barang yang kurang sekaligus
   - **Ubah pembelian** — lengkapi data pembelian
   Salinan foto di Galeri (khusus APK Android) ditangani di kartu **Foto tersimpan** lewat tombol **Salin ke Galeri**.
3. Bagian **Kelengkapan pembelian** bisa dibuka untuk melihat daftar syarat yang sudah terpenuhi.
4. Saat semua sudah lengkap, tombol **Selesaikan Pembelian** akan aktif. Tekan tombol tersebut.
5. Tunggu sampai muncul pesan **“Pembelian selesai”**. Pembelian sudah masuk ke sistem.

> **Penting:** tombol **Selesaikan Pembelian** membutuhkan internet. Jika sedang offline, data tetap aman di HP; sambungkan internet lalu tekan lagi.

### Jika produk baru

Jika Anda menambahkan **Produk baru**, status pembelian bisa menjadi **Menunggu persetujuan produk**. Setelah admin menyetujui produk di Master Data, buka kembali halaman ini dan tekan **Periksa status**.

---

## 5. Kirim draft lebih awal (opsional)

Di halaman utama, jika ada perubahan yang belum terkirim, akan muncul kartu **Sinkronisasi** dengan tombol **Kirim sekarang**. Ini mengirim data sementara ke server. Ini **bukan** penyelesaian pembelian; pembelian tetap harus diselesaikan lewat tombol **Selesaikan Pembelian**.

---

## 6. Tips agar cepat dan akurat

- **Persiapan pembelian ±1 menit:** tekan **Buat pembelian baru**, isi nama, pilih batch & supplier, isi nomor invoice, lalu **Simpan & lanjut ke barang**. Bagian **Opsional** tidak perlu dibuka.
- **Alur 1 barang 2–3 menit:** isi produk, jumlah, harga → ambil foto wajib (mis. Atas + Depan) → layar ukur terbuka otomatis → ikuti tombol **Ukur ...** sampai **3/3** → **Terapkan ke barang** → **Simpan barang**.
- **Ukur tidak ada di “Lengkapi nanti”:** tombol **Ukur dari foto** dan kolom ukuran selalu tampil di bagian **Ukuran (cm)**.
- **Foto:** pegang HP tegak lurus, letakkan kartu **sejajar & sama jauh** dengan sisi barang (boleh mendatar atau tegak asal sejajar; jangan di depan/belakang barang), hindari pantulan cahaya.
- **Ukur:** tarik garis tepat dari ujung ke ujung barang mengikuti garis bantu. Perbesar (zoom) dan gunakan loupe untuk menempatkan ujung garis; pada kartu terdeteksi sisi panjang/pendek dihitung otomatis, sedangkan pada garis manual pilih sisi dengan benar. Setelah garis selesai, mode **Gulir** aktif agar geser halaman aman; tekan **Gambar** untuk menggambar lagi.
- **Barang besar (>25 cm):** gunakan kertas A4 sebagai acuan atau letakkan KTP sejajar dengan bidang yang sama.
- **Harga & jumlah:** periksa kembali sebelum menyimpan.
- **Banyak barang:** setelah satu barang selesai, tekan **Simpan & tambah barang** agar tidak perlu mengulang dari awal.
- **Sinyal lemah:** tidak masalah, lanjutkan mencatat. Data tersimpan di HP dan bisa dikirim nanti saat online.

---

## 7. Jika ada kendala

| Masalah | Solusi |
|---|---|
| Tombol **Selesaikan Pembelian** tidak aktif | Buka kartu **Yang masih perlu dilengkapi** dan **Kelengkapan pembelian**. Lengkapi barang yang ditandai (biasanya nomor invoice, foto, atau ukuran). |
| Pesan **“Foto belum bisa dideteksi otomatis: gambar buram…”** | Foto terlalu buram. Pilih foto lain yang lebih tajam, ambil foto ulang, atau isi ukuran manual. |
| Pesan **“Kartu tidak terdeteksi otomatis…”** | Kartu kurang jelas/terpotong atau latar belakang terlalu ramai sehingga aplikasi menolak menebak. Coba foto ulang dengan kartu terlihat utuh, atau gunakan **Garis kartu manual** (bisa di-zoom dan digeser) / isi ukuran manual. |
| Kartu terdeteksi di objek yang salah | Tekan **Garis kartu manual**, lalu zoom dan geser sudut/garis kartu dengan loupe; atau gunakan **Mode presisi** dengan menandai 4 sudut kartu. |
| Hasil ukur meleset (misalnya tertulis 25 cm padahal barang >30 cm) | Penyebab paling umum: kartu tidak sejajar atau tidak sama jauh dari sisi barang (di depan/belakang barang), atau salah pilih sisi panjang/pendek pada garis manual. Letakkan kartu **sejajar & sama jauh dari kamera**, pilih sisi kartu yang benar, zoom + loupe untuk ujung garis, dan untuk barang besar pakai **Kertas A4**. |
| Ujung garis sulit ditempatkan tepat | Perbesar foto (hingga 4×), aktifkan **Geser foto** atau geser dua jari untuk memindahkan tampilan, lalu tarik ujung garis perlahan sambil melihat loupe. Di mode presisi, sudut kartu juga bisa digeser dengan loupe. |
| Panel **Cek posisi kartu** bertanda merah / tombol **Lanjut** atau **Lihat hasil** tidak jalan | Perbaiki dulu tanda merah (biasanya sudut kartu meleset, kartu terpotong, atau bentuk terlalu miring), lalu centang **“Kartu sejajar dengan sisi barang & sama jauh dari kamera”**. Jika memakai garis manual, beralih ke **Mode presisi** untuk menandai 4 sudut kartu agar dicek otomatis. |
| Panel **Cek posisi kartu** kuning (siap dengan catatan) | Boleh lanjut setelah centang konfirmasi, tetapi periksa kembali: kartu agak miring/jauh dari garis ukur. Lebih teliti jika foto ulang lebih tegak lurus atau pakai kertas A4. |
| Ukuran belum lengkap / tombol lanjut ukur | Di layar hasil, tekan tombol **Ukur Lebar / Ukur Tinggi** yang muncul sampai **Semua ukuran sudah terisi (3/3)**, lalu **Terapkan ke barang**. Bila berpindah foto, centang lagi konfirmasi kartu sejajar & sama jauh. |
| Kamera menulis **“Mencari kartu acuan…”** terus | Kartu terlalu kecil/jauh, gelap, terpotong, atau pantulan cahaya. Dekatkan kartu ke kamera, pastikan terlihat utuh dan terang, atau gunakan **Kamera sistem / pilih foto** lalu ukur manual. |
| Kamera menandai kartu kuning/merah | Perbaiki posisi kartu sesuai petunjuk di bawah pratinjau (dekatkan, tegakkan kamera, pastikan tidak terpotong). Jika kartu gelap/mengkilap sulit dibaca otomatis, tetap bisa memotret lalu gunakan **Garis kartu manual** di layar ukur. |
| Foto belum **“Foto aman di HP”** | Tekan **Salin ke Galeri** pada foto bermasalah atau **Periksa ulang salinan**. Pastikan ruang penyimpanan cukup. |
| Pembelian gagal diselesaikan | Pastikan HP online, lalu tekan **Selesaikan Pembelian** lagi. Jika muncul pesan konflik/data perlu diperbaiki, ikuti petunjuk di halaman pembelian. |
| Produk baru belum bisa dipakai | Tunggu persetujuan admin di **Master Data**, lalu tekan **Periksa status**. |
| Lupa login | Login sekali saat online. Setelah itu aplikasi tetap bisa dipakai offline. |

---

## 8. Istilah sederhana

- **Pembelian** — satu catatan pembelian berisi data toko, invoice, dan barang yang dibeli.
- **Judul pembelian** — nama singkat pembelian yang tampil di daftar, misalnya `Beli lampu di Toko A`.
- **Barang** — satu produk yang dibeli di dalam pembelian (istilah “item” tidak dipakai di layar).
- **Batch** — kelompok pengiriman/pembelian.
- **Supplier** — toko atau pemasok tempat barang dibeli.
- **Invoice / Nota** — nomor nota dari supplier.
- **Data master** — data acuan dari server (produk, supplier, batch, gudang, divisi).
- **Salinan Galeri** — salinan foto di Galeri HP yang diperiksa aplikasi; tombol **Salin ke Galeri** membuat ulang salinan bila belum lengkap.
- **Foto ukur** — foto barang yang memperlihatkan kartu acuan untuk mengukur ukuran barang.
- **Kartu acuan** — kartu fisik (KTP/kartu ATM) atau kertas A4 yang ukurannya dipakai sebagai pembanding dan harus diletakkan sejajar & sama jauh dari sisi barang.
- **Sisi panjang / sisi pendek** — tepi terpanjang (8,6 cm pada KTP) dan tepi terpendek (5,4 cm pada KTP) kartu acuan yang digambar saat memakai garis kartu manual.
- **Dimensi** — ukuran barang (panjang, lebar, tinggi, atau diameter).
- **Selesaikan Pembelian** — mengirim dan mengunci pembelian sebagai data final di sistem.

---

*Manual ini mengikuti tampilan terbaru aplikasi Pembelian Offline versi mobile.*
