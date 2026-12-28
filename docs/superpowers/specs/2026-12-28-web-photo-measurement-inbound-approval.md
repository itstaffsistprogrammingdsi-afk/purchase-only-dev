# Pengukuran Foto di Web Sebelum Inbound & Approval ke Master Data

Tanggal: 28 Desember 2026
Status: disepakati pengguna (jawaban klarifikasi 28 Des 2026)

## Tujuan

Memindahkan analisa pengukuran lewat foto dari aplikasi lapangan (APK) ke aplikasi web, mewajibkan pengukuran sebelum detail pembelian dianggap siap inbound, dan mengalirkan hasil ukur ke persetujuan Master Data.

## Keputusan pengguna

1. **Analisa lewat foto pindah ke mode web**, bukan di mode lapangan lagi. APK tetap tanpa fitur pengukuran.
2. **Pengukuran wajib sebelum siap inbound**: detail belum berstatus `Siap diterima` sampai pengukuran selesai.
3. **Approve ke Master Data mencakup keduanya**:
   - perubahan dimensi/CBM produk existing melalui pengajuan yang disetujui reviewer;
   - melengkapi dimensi pada pengajuan produk baru dari lapangan sebelum produk dibuat.

## Ruang lingkup fungsional

### 1. Analisa foto di web

- Dapat dipakai di dua tempat:
  1. modal **Pengukuran gudang** di detail batch/pembelian (`/purchase-batches/:id`), memakai foto lapangan yang terhubung ke detail barang atau foto baru yang diunggah/diambil dari perangkat web;
  2. modal **Buat produk dari pengajuan** di Data Master → Pengajuan untuk pengajuan produk baru `source=offline_capture`, memakai foto capture item terkait atau unggahan baru.
- Sumber foto: thumbnail foto lapangan yang ada (depan/belakang/kiri/kanan/atas/bawah/penggaris) + unggah/ambil foto (`accept="image/*" capture="environment"`). Foto unggahan hanya diproses di browser untuk analisa, tidak menggantikan bukti foto capture dan tidak disimpan sebagai file baru.
- Kartu acuan: KTP/ATM (85,6 × 53,98 mm), Kertas A4 (297 × 210 mm), atau kustom (cm).
- Alur analisa:
  1. sistem memeriksa kualitas foto (`assessImageQuality`) dan mendeteksi kartu otomatis (`detectCardQuad`) dengan skala gambar maks. 1000 px;
  2. bila kartu terdeteksi, sudut kartu ditampilkan di overlay; bila gagal/meragukan, pengguna dapat menandai 4 sudut kartu secara manual (klik berurutan kiri-atas → searah jarum jam);
  3. pengguna memilih bentuk barang (`box`, `cylinder`, `sphere`, `irregular`) dan dimensi aktif (Panjang/Lebar/Tinggi/Diameter sesuai bentuk), lalu menarik garis dari ujung ke ujung dimensi pada foto;
  4. sistem menghitung panjang garis dalam mm memakai homografi kartu (`referenceCornersForQuad`, `computeHomography`, `distanceMm`); hasil mengisi nilai dimensi yang dapat dikoreksi manual;
  5. CBM dihitung otomatis dari bentuk dan dimensi; tombol **Pakai hasil ukur** mengisi form pengukuran/dimensi produk.
- Tidak mengklaim ukuran otomatis tanpa kartu acuan; deteksi gagal tidak menghasilkan angka. Nilai di luar batas wajar (> 5000 mm) atau garis terlalu pendek ditolak dengan pesan.
- Foto dan overlay responsif untuk desktop, tablet, dan mobile web; kontrol utama ≥ 44 px.

### 2. Pengukuran wajib sebelum siap inbound

- Status turunan baru `pending_measurement` berlabel **Menunggu pengukuran**.
- `derivePurchaseStatus`:
  - aturan `cancelled`, `draft`, destination/marking code/qty tetap lebih dulu;
  - bila `receivedQty <= 0`: status `ready_for_inbound` hanya jika `measurementStatus` adalah `completed` atau `not_required`; selain itu `pending_measurement`;
  - bila sudah ada penerimaan (`receivedQty > 0`), status penerimaan (`partially_received`, `received`, `over_received`) tidak berubah.
- Detail pembelian menampilkan peringatan bahwa pengukuran wajib sebelum inbound dan tombol **Ukur**/**Ukur dari foto**.
- Tidak ada migrasi/schema baru: memakai `purchase_details.measurement_status` yang sudah ada.
- Aplikasi ini tidak menulis tabel inbound (hanya membaca `inbound_items`); gerbang inbound di aplikasi ini berupa status turunan dan kesiapan yang ditampilkan. Proses inbound legacy di luar repo ini harus membaca `measurement_status`/status kesiapan tersebut bila ingin menolak penerimaan.

### 3. Alur approval ke Master Data

- `PUT /api/purchases/:id/measurement` tetap dipakai untuk menyimpan pengukuran. Input opsional `source: 'warehouse' | 'web_photo'` (default `warehouse`). Respons menambahkan `masterDataRequest: { id, status } | null`.
- Saat pengukuran disimpan dalam transaksi yang sama:
  1. bila ada pengajuan produk baru `offline_capture` yang masih `submitted`/`approved` dan terhubung ke item capture detail tersebut, payload pengajuan diperbarui dengan bentuk & dimensi hasil ukur terbaru;
  2. selain itu, bila bentuk/dimensi/CBM hasil ukur berbeda dari data produk master, buat atau perbarui satu pengajuan `request_type='product'`, `source='warehouse_measurement'`, `source_entity_id=<purchaseDetailId>`, status `submitted`, payload:
     `{ kind: 'dimension_update', productId, productName, purchaseDetailId, shape, lengthMm, widthMm, heightMm, diameterMm, cbmPerUnit, measuredAt, measuredBy }`;
  3. bila nilai sudah sama dengan master, tidak membuat pengajuan baru; respons `masterDataRequest` null (pengukuran tetap tersimpan).
- Pengajuan perubahan ukuran tidak mengubah `products` sampai disetujui.
- Endpoint baru `POST /api/master-data-requests/:id/approve-measurement` (authorize review: superadmin/main_warehouse_supervisor):
  - hanya untuk `source='warehouse_measurement'`, status `submitted`;
  - memperbarui `products` (`shape`, `length_cm`, `width_cm`, `height_cm`, `diameter_cm`, `cbm_per_unit`) dari payload (mm → cm), mengubah request menjadi `fulfilled` dengan `resolved_master_id=productId`, mencatat audit `master_data_request.measurement_approved`;
  - status lain → 409; produk tidak ada → 422/404.
- Pengajuan produk baru dari lapangan: reviewer membuka **Buat produk**, menganalisa foto capture yang tertaut, menerapkan hasil ke field dimensi (cm), lalu menyimpan produk seperti alur yang ada. `createProductFromRequest` tetap membuat produk + mengubah request menjadi `fulfilled`.
- Daftar pengajuan (`GET /api/master-data-requests`) menyertakan `photos: { id, side }[]` untuk pengajuan `offline_capture` agar modal Buat produk dapat menganalisa foto tersimpan.
- Foto lapangan untuk pengukuran disajikan lewat route baru terautentikasi `GET /api/purchases/:id/field-photos/:photoId` (policy `viewPurchaseDetail`), memverifikasi foto milik capture item yang terhubung ke detail pada purchase tersebut.
- UI Pengajuan menampilkan ringkasan dimensi hasil ukur; aksi utama pengajuan `warehouse_measurement` adalah **Setujui ukuran**; aksi fulfill generik tidak ditampilkan untuk tipe ini. Penolakan tetap memakai aksi tolak yang ada.

## Non-goal / batasan

- Tidak mengubah skema database atau menjalankan migrasi; tidak mengubah IndexedDB `purchase-field-v1`; tidak menambah dependency baru.
- Tidak menambah fitur pengukuran kembali ke APK.
- Tidak menulis tabel milik Gudang (`inbound_items`, `stock_units`, dll.).
- Foto hasil unggahan web tidak disimpan permanen di server; bukti foto tetap foto capture/field yang sudah ada.
- Tidak mengubah aturan akses lain di luar endpoint baru yang disebutkan.

## Kriteria verifikasi

- Unit: status `pending_measurement`/`ready_for_inbound`, perhitungan homografi/garis foto, perbandingan dimensi master.
- Fungsional: simpan pengukuran membuat/memperbarui pengajuan yang benar; approval memperbarui produk & audit; penolakan; izin akses; foto lapangan melayani role pengukuran; daftar pengajuan menyertakan foto; produk baru memakai dimensi hasil analisa.
- UI/Playwright: buka modal pengukuran, analisa foto sintetis berkartu (auto-detect + gambar garis), terapkan nilai, simpan, status detail berubah dari Menunggu pengukuran → Siap diterima, pengajuan muncul dan bisa disetujui, master produk berubah; modal Buat produk menampilkan foto & analisa; 320–1440 px tanpa overflow.
- `typecheck`, `lint`, `npm test`, `build`, `build:native:offline`, `build:native:online`, E2E native tetap lulus.
