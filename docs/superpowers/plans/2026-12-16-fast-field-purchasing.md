# Pembelian Lapangan Cepat dan Ukur Berpanduan — Rencana Implementasi

> **Status:** rencana saja; belum diimplementasikan. Dokumen ini **satu-satunya sumber acuan** untuk pekerjaan berikutnya. Prompt lanjutan ada di bagian akhir; jangan membuat salinan spesifikasi yang bersaing.

> **Peringatan keselamatan data (uji Redmi, 16 Des 2026):** Jangan gunakan alur foto saat ini untuk ribuan barang tanpa cadangan terverifikasi. APK yang terpasang masih **1.6 / versionCode 7**. IndexedDB `purchase-field-v1` pada WebView berisi **4 foto JPEG** untuk item yang masih ada; hash SHA-256 keempat Blob cocok dengan hash metadata, tetapi seluruh foto masih `syncState: pending`. Penyimpanan WebView melaporkan `persisted: false`. Empat berkas Blob ada di direktori privat aplikasi (total sekitar 597 KB); pencarian berkas bernama `foto-lapangan`, `foto-pembelian`, atau `bukti-pembelian` pada Download/DCIM/Pictures tidak menemukan salinan foto lapangan. Ini **tidak membuktikan** tidak ada berkas kamera bernama lain di galeri, tetapi belum ada bukti cadangan independen untuk keempat foto. Pemeriksaan bersifat baca-saja; tidak mengubah data HP.

## Tujuan dan keputusan

Percepat pencatatan pembelian ketika petugas hanya punya sedikit waktu di pemasok. Urutan utama: **produk → jumlah → foto → harga → Simpan & tambah barang**. Foto yang diperlukan untuk mengukur diambil di lokasi; **angka dimensi boleh dilengkapi kemudian**, sebelum pembelian difinalisasi. Draft harus aman saat offline.

Keputusan yang sudah disepakati:

- Balok/kotak: foto **atas** untuk panjang dan lebar; foto **depan** untuk tinggi. Bawah atau sisi tegak lain boleh menggantikan bila sudut itu tidak memungkinkan. Bentuk lain mengikuti aturan foto yang sudah ada di `shared/measure/workflow.ts`.
- Kartu acuan hanya perlu tampak di foto **yang dipakai mengukur**, bukan setiap foto dokumentasi. Kartu dan sisi barang yang diukur harus sebidang/sama jauh dari kamera; kartu boleh dipegang.
- Bingkai kamera membantu menempatkan kartu, **bukan sumber skala secara otomatis**. Aplikasi mencoba menemukan tepi kartu dari piksel foto secara offline. Jika hasilnya meyakinkan, pengguna hanya menggambar garis barang **untuk masing-masing dimensi**. Jika tidak, kembali ke garis kartu manual; mode presisi empat sudut tetap tersedia.
- **Setiap foto pembelian harus punya dua salinan yang nyata:** (1) record beserta Blob JPG/PNG di database lokal aplikasi (IndexedDB, di penyimpanan internal HP) untuk draft/ukur/sinkronisasi, dan (2) file JPG/PNG **terpisah** di penyimpanan media HP yang dapat dibuka dari Galeri. Keduanya harus dicek, bukan hanya dianggap tersimpan karena pemanggilan API tidak error. File eksternal juga wajib dibuat untuk foto yang dipilih dari galeri; jangan mengandalkan asal file yang mungkin dipindahkan/dihapus pengguna.
- Alur pembelian, kamera, pengukuran, peringatan cadangan foto, dan daftar pekerjaan harus **responsif di HP kecil/besar, tablet, layar lipat, dan orientasi portrait/landscape** pada APK maupun PWA; tidak boleh mengandalkan ukuran layar Redmi saja.
- Hasil foto adalah **estimasi dalam cm** pada UI; data internal/API tetap mm. Tidak mengubah validasi dimensi server, tidak menambah migrasi database atau dependency baru tanpa persetujuan.

## Fakta kode saat rencana dibuat

- `inertia/offline/item_editor.tsx`: form item, autosave 600 ms, foto dan tombol ukur ada di bawah harga/dimensi; tombol simpan kembali ke detail kunjungan.
- `inertia/offline/app.tsx`: `addItemToVisit()` membuat item lokal; `syncDrafts()` mengunggah draft parsial, sedangkan `submitVisit()` menyinkronkan dahulu lalu finalisasi. **Jangan samakan kedua aksi ini.**
- `inertia/offline/visit_detail.tsx`: checklist finalisasi mensyaratkan dimensi lengkap tetapi menyebut foto kondisional. `shared/measure/workflow.ts` punya kelompok foto per bentuk; tombol terapkan hasil ukur mensyaratkan kelompok foto lengkap.
- Periksa kesesuaian **sisi pengganti dengan dimensi**: `photoRequirementGroups()` menerima sisi kiri/kanan sebagai pengganti depan, tetapi `preciseKindValues()` di `measure_screen.tsx` saat ini mengisi lebar saja dari sisi kiri/kanan. Jangan tampilkan janji “tinggi dari sisi pengganti” sebelum pemetaan dan uji pengukurannya benar.
- `inertia/offline/photo_grid.tsx`: input `capture="environment"` membuka kamera/pemilih foto eksternal tanpa overlay aplikasi. Foto dikompresi, di-hash, lalu disimpan sebagai Blob lokal.
- `inertia/lib/device_gallery.ts`: upaya download foto kamera baru di Android tanpa konfirmasi keberhasilan; pengujian lama mencatat berkas di koleksi **Download**, bukan `DCIM/Camera`.
- APK adalah Capacitor 9 (`android/app/src/main/java/id/dsi/purchaseoffline/MainActivity.java`), sementara versi web/PWA juga dipakai. Unit test menggunakan Japa; E2E foto ukur menggunakan Playwright (`tests/e2e/measure.cjs`).

## Batasan dan perilaku yang diharapkan

1. Tidak mengubah aturan finalisasi server atau diam-diam menganggap draft parsial sebagai pembelian selesai. Tombol **Sinkronkan draft** tetap boleh mengirim data parsial sebagai cadangan saat online; **Selesaikan offline/finalisasi** harus memperlihatkan pekerjaan yang masih kurang sebelum memanggil server.
2. Saat masih di pemasok, pastikan foto untuk dimensi yang nantinya dibutuhkan memang sudah ada, termasuk kartu di bidang ukur pada foto tersebut. Jika sisi tidak dapat difoto, tampilkan pengecualian yang jelas; jangan menjanjikan pengukuran dari foto tanpa kartu setelah petugas pergi.
3. Kegagalan izin kamera, kamera sedang dipakai, gambar kabur/gelap, kartu terpotong/terhalang, kartu tidak sebidang, memori penuh, atau deteksi yang ragu **tidak boleh menghasilkan ukuran otomatis yang tampak pasti**. Beri pilihan kamera sistem/ambil ulang/garis manual sesuai kasus.
4. Foto lokal tidak boleh terhapus saat salinan galeri gagal, sinkronisasi gagal, perangkat offline, atau layar ditutup. Jangan menyimpan dua foto di draft hanya karena mencoba ulang membuat salinan eksternal. **Status “Foto aman di HP” hanya boleh tampil setelah record database dan file media eksternal sama-sama dibaca kembali dan terbukti valid**; bila salah satu gagal, pertahankan salinan yang berhasil, tampilkan “Cadangan foto belum lengkap” dan aksi retry. Jangan biarkan pengguna menyangka foto sudah aman karena draft berhasil disimpan.
5. Foto lama, measurement lama, target **Barang/Kemasan/Bagian set**, koreksi manual (`measuredMm` vs `correctedMm`), dan fitur sinkronisasi harus tetap berfungsi. Tidak menimpa pekerjaan lokal atau menerbitkan APK/deploy tanpa verifikasi dan persetujuan pengguna.
6. Tata letak memakai lebar kontainer yang fleksibel, safe area/notch, tinggi viewport dinamis dan keyboard layar. Tidak boleh ada scroll horizontal, tombol utama tertutup keyboard, overlay kamera salah posisi terhadap foto, kontrol terlalu kecil untuk disentuh, atau peringatan cadangan yang tersembunyi pada ukuran layar kecil. Perbesar teks dan zoom sistem harus tetap dapat dipakai.

## Struktur pekerjaan dan urutan

**Urutan eksekusi wajib untuk keamanan aset:** tahap **0 → 3 → 1 → 2 → 4 → 5**. Pengamanan dua salinan foto didahulukan sebelum uji volume besar atau perubahan alur pengambilan foto.

## Peralatan dan skill untuk sesi pengembangan

**Wajib tersedia sebelum mulai pengujian keselamatan foto:**

- **Redmi fisik + kabel USB + Android Platform Tools (`adb`)**: verifikasi berkas media yang benar-benar ada, ukuran/hash, versi APK, kapasitas penyimpanan, restart aplikasi, dan uji offline. Emulator/extension browser **tidak membuktikan** file muncul di Galeri HP.
- **Android Studio/SDK + Gradle** yang cocok dengan proyek Capacitor 9: build dan uji bridge `MediaStore`; gunakan `adb logcat` saat izin atau penulisan file gagal. Pastikan backup empat foto lama **sebelum** upgrade/reinstall pada Redmi.
- **Playwright yang sudah menjadi dependency repo** untuk E2E ukuran layar/alur foto/measurement; **Japa** untuk aturan kelengkapan dan konversi; perintah proyek `npm run typecheck` dan lint. Tidak perlu menambah framework uji lain.
- **Chrome DevTools via `adb` WebView debugging** untuk membaca IndexedDB/foto metadata secara baca-saja dan memeriksa console/memori. Pembuktian file galeri tetap melalui `MediaStore`/file di perangkat dan pembukaan foto di aplikasi Galeri.
- **Android Studio Profiler** (memori/CPU) dan `adb shell df`/`dumpsys` untuk uji ratusan foto, kompresi, kamera, serta ruang hampir habis. Gunakan fixture sintetis di emulator untuk uji beban; jangan menaruh foto pelanggan di repo atau log.

**Extension yang membantu, tetapi tidak menjadi syarat fitur:**

- **Browser extension/integrasi browser OpenCode (`browse`)** atau DevTools browser untuk inspeksi UI PWA, screenshot berbagai viewport, dan error console; jangan jadikan screenshot browser sebagai bukti backup Android.
- Jika memakai **VS Code**: extension resmi **ESLint** dan **Prettier** cukup untuk feedback lint/format; **GitLens** opsional untuk menelusuri perubahan. Jangan menginstal extension yang meminta akses luas ke file/foto pelanggan tanpa meninjau izin dan penerbitnya.
- **Pemeriksaan Galeri secara visual** pada HP fisik tetap wajib; bila otomatisasi CLI/`adb` tidak cukup untuk membuktikan foto dapat dibuka, gunakan `computer-use` untuk inspeksi UI Galeri atau pengujian instrumentasi Android. Jangan menyimpulkan berhasil hanya dari metadata `MediaStore`.
- Tidak perlu extension AI vision, kamera, atau penyimpanan tambahan. Deteksi kartu dan penulisan `MediaStore` harus tetap berjalan **offline** dan diuji di APK, bukan bergantung pada layanan/extension eksternal.

**Skill agen yang sudah tersedia, dipakai sesuai fase—tidak semuanya sekaligus:**

| Fase | Skill utama | Tujuan |
| --- | --- | --- |
| Audit masalah simpan/restore foto | `systematic-debugging` | Telusuri IndexedDB → bridge native → `MediaStore` → Galeri; jangan menebak keberhasilan dari tombol download. |
| Menulis fitur dan pengujian | `test-driven-development` | Uji kegagalan simpan, retry idempoten, backfill foto lama, dan kelengkapan draft sebelum implementasi. |
| UI responsif | `ui-ux-pro-max` | Rancang alur ringkas, safe area, keyboard, tablet/lipat, aksesibilitas; cukup satu skill UI saat fase itu. |
| Menulis E2E Playwright | `playwright-best-practices` | Skenario kamera fallback, offline, viewport, dan error yang stabil. |
| Menguji aplikasi web secara interaktif | `webapp-testing` | Verifikasi UI PWA; jangan dipakai bersamaan dengan skill Playwright untuk tugas yang sama. |
| Menguji beban/ketahanan penyimpanan | `production-engineering` | Tinjau batas ruang, kegagalan tulis, antrean sync, dan dampak ribuan foto; pakai hanya bila fase ini membutuhkan analisis mendalam. |
| Menutup pekerjaan | `verification-before-completion` | Jalankan perintah dan cek bukti fisik Redmi sebelum menyatakan foto aman/rilis siap. |

Gunakan skill yang **sudah terpasang** lebih dahulu; tidak ada kebutuhan memasang skill/MCP/extension pihak ketiga hanya untuk memulai. Jika di sesi berikutnya ada usulan plugin baru, periksa penerbit, izin akses, dukungan offline, dan nilai tambahnya sebelum instalasi.

### 0. Ukur baseline dan kunci kriteria

**Area:** `tests/e2e/measure.cjs`, alur `visit_form.tsx` → `item_editor.tsx` → `visit_detail.tsx`; uji Redmi fisik.

- Catat waktu dari membuka item hingga draft foto tersimpan, jumlah ketukan/perpindahan layar per barang, waktu melengkapi tiga dimensi, serta kegagalan/ulang foto. Uji minimal balok yang mudah difoto dan barang di rak.
- Tetapkan bersama pengguna **angka target SLA** dan batas toleransi ukuran terhadap hasil manual sebelum menyebut fitur ini berhasil memenuhi SLA/akurasi. Bila belum ada angka, laporkan perbandingan sebelum/sesudah, bukan klaim lulus SLA.
- Rekam foto uji dengan variasi kartu potret/mendatar, dekat tepi, latar rak bertekstur, pantulan, sudut miring, dan kartu dipegang sebidang. Gunakan foto anonim/lokal; jangan unggah bukti lapangan ke repo.

### 1. Alur cepat pembelian, berdiri sendiri tanpa deteksi kartu

**Ubah:** `inertia/offline/item_editor.tsx`, `inertia/offline/app.tsx`, `inertia/offline/photo_grid.tsx`, CSS offline terkait. **Uji:** E2E alur item baru dan unit kelengkapan foto di `tests/unit/measure_workflow.spec.ts`.

- Tampilkan hanya keputusan utama secara berurutan: produk existing/baru, qty, foto yang dibutuhkan sesuai bentuk, harga. Pindahkan dimensi, detail produk, dan catatan ke bagian **Lengkapi nanti** yang tetap dapat dibuka.
- Gunakan default gudang/divisi dari kunjungan untuk item baru; tetap dapat diubah. Jangan mengendurkan validasi nama/produk, qty, harga, tujuan, dan aturan server.
- Sediakan **Simpan & tambah barang** yang menunggu `persist()` selesai lalu memanggil alur `addItemToVisit()`; tidak membuat item kosong tambahan bila simpan gagal atau tombol ditekan berulang. Tombol kembali/simpan biasa tetap ada.
- Foto yang dibutuhkan diprioritaskan (untuk balok Atas + Depan, dengan sisi pengganti). Pada penyimpanan cepat, tunjukkan secara jelas jika foto ukur minimum belum ada; jangan menyebut item siap diukur. Foto dokumentasi tambahan tetap opsional.
- Uji offline, refresh/reopen, multi-item, produk existing/baru, dan matriks lebar viewport pada bagian verifikasi. Pastikan setiap item tersimpan sekali dan urutan foto/qty/harga dapat dipakai tanpa scroll bolak-balik.

### 2. Antrean “Perlu dilengkapi” sebelum finalisasi

**Ubah:** `inertia/offline/visit_detail.tsx`, `inertia/offline/app.tsx`; bila perlu ekstrak pemeriksa kelengkapan murni ke `shared/measure/workflow.ts`. **Uji:** unit pemeriksa serta E2E draft parsial vs finalisasi.

- Untuk tiap item, hitung foto sisi ukur yang kurang dari `photoRequirementGroups()`, dimensi sesuai `kindsForShape()`, dan data finalisasi lain yang saat ini wajib. Tampilkan satu aksi menuju item/foto/dimensi yang tepat, tanpa memasukkan foto dokumentasi opsional sebagai blocker.
- Uji pemetaan Atas→Panjang/Lebar dan Depan→Tinggi; untuk sisi pengganti, arahkan hanya ke dimensi yang sungguh bisa diukur pada mode terkait. Jika pemetaan sisi kiri/kanan perlu diperbaiki, lakukan tanpa mengubah hasil ukur lama secara diam-diam.
- Menandai foto yang hilang **sebagai pekerjaan lapangan yang berisiko tidak dapat diselesaikan kemudian**. Jika pengguna memilih lanjut tanpa foto, status tetap “perlu foto”; tidak mengarang ukuran.
- `syncDrafts()` tetap dapat dipakai untuk backup draft parsial; `submitVisit()` tidak memulai finalisasi bila checklist lokal belum siap. Validasi server tetap otoritatif, termasuk untuk draft lama dan konflik sinkronisasi.
- Uji item balok/tabung/bola, sisi pengganti, pengukuran stale setelah retake/hapus foto, draft parsial yang berhasil diunggah tetapi belum final, dan draft lengkap yang berhasil finalisasi.

### 3. Salinan foto Android yang terverifikasi

**Ubah:** `android/app/src/main/java/id/dsi/purchaseoffline/` (bridge/plugin Capacitor kecil), `inertia/lib/device_gallery.ts`, `inertia/offline/photo_grid.tsx`; tes Android manual/instrumentasi dan tes logika web. **Tanpa migrasi IndexedDB.**

- **Gerbang keselamatan sebelum penggunaan volume besar:** selesaikan dan uji tahap ini sebelum mengandalkan alur cepat untuk ratusan/ribuan foto. Aktivasi penyimpanan persisten WebView boleh membantu tetapi **bukan cadangan**; uninstall atau hapus data aplikasi tetap dapat menghapus IndexedDB. Sebelum eksperimen upgrade/reinstall, buat prosedur **backfill** yang menyalin foto lama dari database ke media HP tanpa menghapus Blob lama, lalu verifikasi. Mulai dengan empat foto Redmi yang ditemukan pada audit; jangan menganggap backfill berhasil tanpa bukti per foto.
- Untuk APK, pakai Android `MediaStore` untuk menyimpan salinan foto di direktori media aplikasi yang terlihat di Galeri, misalnya `Pictures/Pembelian Lapangan`; **jangan menjanjikan `DCIM/Camera`** sebelum benar-benar diuji di Redmi. Simpan URI/ID berkas eksternal per `photo.id` melalui `meta` lokal (atau mekanisme nonindeks yang sudah ada) agar percobaan ulang tidak menggandakan salinan.
- Alur simpan: simpan Blob + metadata foto ke database, tulis file JPG/PNG ke `MediaStore`, **baca ulang** keduanya, cocokkan ukuran/format dan hash byte file dengan sumber yang ditulis, serta pastikan file media dapat dibuka sebagai gambar. Tampilkan **berhasil + lokasi yang bisa dibuka / gagal + alasan**; status berhasil harus bertahan setelah aplikasi ditutup/dibuka lagi. Bila file eksternal memakai foto asli dan database memakai JPEG kompresi, simpan/verifikasi hash **masing-masing** secara terpisah; jangan membandingkan keduanya seolah byte-nya identik. Nama berkas stabil berbasis ID acak foto, bukan identitas pembelian yang sensitif.
- Jadikan keberhasilan kedua salinan sebagai **kriteria selesai mengambil foto** pada APK. Jika penulisan media gagal, foto tetap dalam draft lokal, tetapi tampilkan peringatan menonjol dan retry sebelum petugas meninggalkan barang; jangan otomatis menandai item “foto aman”. Unggah draft parsial ketika online tetap boleh menjadi lapisan cadangan tambahan, bukan pengganti file lokal.
- Alur PWA tetap memakai Blob IndexedDB; bila browser hanya bisa menaruh foto di Download, jelaskan lokasi sebenarnya dan jangan tampilkan status “tersalin” hanya berdasarkan `anchor.click()`.
- Uji izin/versi Android, ruang habis, aplikasi ditutup dan dibuka ulang saat offline, retry setelah gagal, foto lama dipilih dari galeri (buat satu salinan khusus di folder aplikasi, retry tidak menggandakan), penghapusan file eksternal setelah status berhasil (status berubah menjadi perlu cadangan lagi), serta foto hapus/retake (jelaskan apakah salinan eksternal tetap sebagai arsip; jangan hapus diam-diam). Uji dengan foto banyak hingga mendekati batas storage dan periksa jumlah serta kemampuan membuka file di Galeri.
- Lakukan **uji putus proses**: tutup paksa APK setelah Blob tersimpan tetapi sebelum `MediaStore` selesai, dan saat file media baru setengah ditulis. Setelah dibuka lagi, rekonsiliasi harus menemukan foto yang belum punya salinan valid, membersihkan entri media sementara yang dibuat aplikasi bila aman, dan menawarkan retry tanpa menghapus Blob/dobel file. Jangan otomatis menghapus file foto yang sudah valid saat item dihapus tanpa kebijakan arsip yang disetujui.
- Sediakan halaman/status **“N foto aman di HP / M perlu cadangan”** per kunjungan dan akses cepat ke foto bermasalah. Pemeriksaan ulang harus berjalan setelah restart, saat membuka kunjungan sebelum finalisasi, serta setelah pengguna menghapus/memindahkan file Galeri; jangan mengandalkan flag tersimpan selamanya.
- **Dua salinan di satu HP bukan perlindungan dari HP hilang/rusak.** Rencanakan langkah operasional backup di luar HP (sinkronisasi draft parsial saat online atau ekspor terverifikasi ke PC/penyimpanan organisasi) tanpa mengubahnya menjadi syarat saat benar-benar offline. Untuk foto lama, uji satu prosedur restore dari cadangan sebelum menilai backup siap dipakai. Jangan memuat foto pelanggan ke layanan pihak ketiga tanpa izin.

### 4. Kamera berpanduan dan pengenalan kartu offline

**Ubah:** komponen kamera baru dekat `inertia/offline/photo_grid.tsx`, modul deteksi kecil di `shared/measure/` atau `inertia/offline/` sesuai akses Canvas, `inertia/offline/measure_screen.tsx`, `shared/measure/quality.ts`. **Uji:** unit berbasis citra fixture lokal dan E2E manual fallback.

- Sediakan pratinjau kamera dalam aplikasi dengan bingkai kartu dan petunjuk “kartu sebidang dengan sisi barang”; ambil gambar hanya setelah pengguna menekan tombol. Tangani rotasi, cropping `object-fit`, resolusi foto, izin, safe area, dan penghentian track kamera saat keluar. Bingkai harus tetap sesuai dengan area gambar yang terlihat pada rasio layar berbeda. **Overlay tidak disimpan sebagai geometri acuan:** deteksi berjalan pada piksel foto sebenarnya.
- Deteksi offline mencari segi empat kartu yang masuk akal dari foto, menguji tepi/ukuran/kecocokan rasio/perspektif terhadap preset kartu; jangan menghitung ukuran bila tidak ada kandidat tunggal yang cukup kuat. Prioritaskan kartu standar; kartu kustom tetap dapat ditandai manual. Pilihan sisi panjang/pendek tetap dapat dikoreksi.
- Setelah kandidat diterima, tampilkan **garis/sudut kartu yang terdeteksi untuk dikonfirmasi atau digeser**, kemudian langsung masuk ke langkah garis barang. Simpan geometri kartu dan `photoSha256` bersama measurement menggunakan struktur `points` yang sudah ada; pemakaian foto lain harus mendeteksi ulang. Koreksi manual dan label “Estimasi” tetap.
- Gunakan kamera sistem/pemilih foto saat in-app camera tidak tersedia. Pada foto lama atau deteksi gagal, tetap ada alur dua garis dan mode presisi saat ini. Jangan menambah dependency visi komputer tanpa alasan terukur dan persetujuan.
- Uji hasil pada fixture kartu jelas vs kartu terpotong, kartu lain/latar mirip kartu, perspektif tajam, pantulan, blur, kartu yang berbeda jarak dari barang; **false positive lebih buruk daripada kembali ke manual**. Uji bahwa satu garis barang hanya berlaku **per dimensi**, bukan otomatis tiga dimensi dari satu garis.

### 5. Verifikasi end-to-end dan rilis terkontrol

- Jalankan `npm run typecheck`, lint yang relevan, Japa unit/functional terkait, E2E Playwright offline dan online, build native, serta uji APK terpasang pada Redmi. Tidak perlu kredensial atau URL produksi dalam rencana/test.
- Uji responsif pada viewport minimal **320×640, 360×800, 390×844, 430×932, 600×960, 768×1024**, serta **landscape 844×390**; periksa overflow, safe area, keyboard terbuka, zoom teks 200%, akses semua tombol dan status foto, serta posisi bingkai kamera. Uji fisik Redmi dan sedikitnya satu kelas perangkat lain (tablet atau layar besar) bila tersedia; jangan klaim “semua perangkat” hanya dari emulator/viewport.
- Cek **dua salinan per foto**, hash dan kemampuan membuka file JPG/PNG di Galeri setelah restart dan tanpa internet; cek sinkronisasi tidak menduplikasi foto atau measurement; cek field cm pada UI tetap mm di payload API. Lakukan pengujian upgrade APK di Redmi **hanya setelah** empat foto lama punya cadangan terverifikasi.
- **Uji kapasitas berjenjang:** fixture sintetis 10, 100, lalu 1.000 foto di emulator/test device; ukur total byte database/media, waktu simpan p95, memori puncak, jumlah foto aman vs gagal, dan waktu rekonsiliasi setelah restart. Tetapkan batas ruang bebas minimum dan perilaku saat ambang terlampaui dari data pengujian, bukan angka tebak-tebakan. Jangan memenuhi penyimpanan Redmi utama dengan foto sintetis.
- **Uji pemulihan:** backup/restore ke perangkat uji, update APK tanpa uninstall, force-stop saat penyimpanan, offline berkepanjangan lalu sync, serta HP hampir kehabisan ruang. Verifikasi daftar foto per item, hash foto, nama sisi, dan status sync sesudahnya. Hapus data aplikasi hanya pada **emulator/perangkat uji yang sudah dibackup**, tidak pada Redmi berisi foto nyata.
- Bandingkan waktu tahap 0 vs versi baru dengan skenario dan jumlah item sama; catat median/rentang, jumlah retake, tingkat deteksi berhasil, kesalahan relatif vs ukur manual, serta kasus fallback. Bila target belum tercapai, evaluasi bottleneck sebelum menyederhanakan validasi.
- Hanya setelah lolos uji dan ada persetujuan: bump `versionCode`/`versionName`, bangun APK debug, verifikasi versi/signature/SHA-256, lalu pertimbangkan deploy web. Jangan memaksa tag rilis lama atau mengubah server live sebagai langkah otomatis.

## Gerbang siap dipakai di lapangan

Sebelum menyatakan aman untuk banyak barang, tunjukkan bukti berikut untuk **setiap foto** pada sampel uji:

1. Record database terhubung ke item/sisi yang benar; Blob dapat dibaca, format gambar valid, dan hash cocok.
2. File JPG/PNG kedua ditemukan melalui `MediaStore`, dapat dibuka dari Galeri, dan hash/ukuran file hasil baca ulang sesuai sumber file yang ditulis. Foto yang dipilih dari galeri juga mendapat satu salinan khusus; retry tidak menggandakan.
3. Status “aman” hanya untuk dua salinan valid. Foto gagal/tidak lengkap terlihat setelah restart dan dapat diselamatkan tanpa mengulang pembelian.
4. Empat foto lama di Redmi sudah punya salinan kedua **dan** cadangan di luar HP sebelum upgrade APK; buktikan dengan inventaris foto, bukan perkiraan berdasarkan jumlah file.
5. Uji 10/100/1.000 foto sintetis, gangguan simpan, offline, dan restore dilaporkan beserta kegagalan/batasnya. Jika salah satu gerbang gagal, **jangan lakukan uji ribuan foto nyata**.

## Prompt lanjutan untuk agen implementasi

Salin blok berikut saat melanjutkan pekerjaan. **Lampirkan file ini saja**; seluruh keputusan dan kriteria ada di sini.

```text
Kerjakan rencana di docs/superpowers/plans/2026-12-16-fast-field-purchasing.md.
File tersebut adalah satu-satunya sumber acuan untuk scope dan keputusan; baca seluruhnya sebelum mulai. Jangan membuat spec atau plan paralel yang isinya berbeda. Mulai dengan memeriksa git status, kode aktual, dan mencatat bila ada perbedaan dari bagian “Fakta kode”. Jangan menghapus atau menimpa perubahan lokal.

Kerjakan bertahap dalam urutan keselamatan 0 → 3 → 1 → 2 → 4 → 5. Baca bagian “Peralatan dan skill” untuk memilih alat per fase; jangan instal semuanya sekaligus. Prioritas pertama adalah **dua salinan foto terverifikasi di HP** dan backfill foto lama; baru setelah aman, percepat alur pembelian dan daftar “Perlu dilengkapi”, kemudian kamera/deteksi kartu. Untuk setiap tahap: tulis uji yang relevan, implementasikan perubahan terkecil, jalankan verifikasi, laporkan hasil dan risiko sebelum tahap berikutnya. Pertahankan fallback manual, foto offline, sinkronisasi draft parsial, serta validasi finalisasi server.

Jangan klaim SLA atau akurasi tercapai tanpa angka target yang disepakati dan hasil pengukuran di Redmi. Audit Redmi di bagian awal dokumen menunjukkan foto lama masih ada hanya di IndexedDB tanpa cadangan independen yang terverifikasi: jangan uninstall/clear data, dan prioritaskan gerbang keselamatan tahap 3 sebelum uji volume besar. Jangan deploy, push tag/APK rilis, menambah dependency/migrasi, atau mengubah persyaratan server tanpa persetujuan saya. Jika rencana tidak cocok dengan kondisi kode atau ada keputusan produk yang belum terjawab, jelaskan temuan dan minta keputusan sebelum mengubah scope.
```
