# Rancangan Fitur Pembelian Offline (Field Purchasing)

**Status:** keputusan final; Fase 0 dev/test selesai, verifikasi production pending; Fase 1 (PWA shell, IndexedDB, priming), Fase 2 (capture lokal), Fase 3 (sync capture + foto), dan Fase 4 (finalisasi/materialisasi + review produk) selesai; Fase 5 hardening/pilot berikutnya.
**Tanggal:** 13 Desember 2026.
**Konteks:** pembelian mayoritas dilakukan di luar negeri dengan koneksi tidak andal. Batch, supplier, produk, pembelian, item, foto sisi, dan ukuran harus bisa dibuat dari HP di lokasi, lalu tersinkron saat online.

**Keputusan yang sudah diambil:**

1. **Master data hibrida** — supplier baru langsung menjadi master resmi; produk baru masuk antrean review.
2. **Finalisasi offline diizinkan bila data lengkap** — server memvalidasi ulang saat sinkron dan menyimpan konflik secara eksplisit.

Dokumen ini menggantikan draft `docs/superpowers/plans/2026-12-13-offline-first-purchasing.md`.

---

## 1. Ringkasan

Aplikasi utama tetap server-first. Fitur ini menambahkan **permukaan aplikasi kedua** berupa PWA lapangan yang dapat dibuka dan diisi tanpa jaringan, lalu mengirim hasilnya ke API yang sudah ada.

Prinsip utama:

- **Local-first, server-authoritative.** Data ditulis dulu ke IndexedDB, tetap ada saat aplikasi ditutup, lalu disinkronkan. Server tetap pemilik ID resmi, kode, dan validasi akhir.
- **Idempoten.** Setiap record memakai UUID dari client. Retry tidak membuat duplikat.
- **Satu visit = satu pembelian supplier.** Visit lapangan adalah draft pembelian; item lapangan adalah baris pembelian.
- **Foto menempel pada item.** Enam sisi tersedia (atas, bawah, kiri, kanan, depan, belakang); **tidak ada sisi wajib global**. Foto bersifat kondisional dan tidak memblokir submit, tetapi UI menandai sisi yang relevan dan memberi peringatan bila belum ada foto.
- **Konflik terlihat.** Tidak ada overwrite diam-diam. Konflik memblokir submit sampai diperbaiki.
- **Review produk tidak boleh menghentikan pekerjaan lapangan.** Staff boleh menyelesaikan transaksi di lokasi; finalisasi kanonik menunggu produk disetujui.

---

## 2. Keputusan dan konsekuensinya

### 2.1 Master data hibrida

| Entitas      | Perlakuan saat sync                                                                                                                                    | Alasan                                                                                                               |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------- |
| **Supplier** | Langsung dibuat di tabel `suppliers` dengan UUID client dan kode otomatis. Dicatat di audit dan laporan master baru.                                   | Supplier di lapangan biasanya jelas; menahan pembelian karena review supplier terlalu mahal.                         |
| **Batch**    | Langsung dibuat di `purchase_batches` + baris kompatibilitas `purchases` dengan UUID client.                                                           | Batch adalah konteks keberangkatan; tanpa batch pembelian tidak bisa difinalisasi.                                   |
| **Produk**   | Tidak ditulis langsung ke `products`. Dibuat sebagai `purchase_master_data_requests` dengan payload lengkap. Finalisasi menunggu `resolved_master_id`. | Kode, kategori, tipe, satuan, dan CBM perlu normalisasi; produk yang salah lebih mahal daripada review beberapa jam. |

**Konsekuensi supplier langsung resmi:**

- Aplikasi menulis ke tabel master `suppliers`, yang sebelumnya read-only. Ini adalah pengecualian kebijakan yang disengaja, bukan kecelakaan. Wajib ada audit event, laporan "supplier dibuat dari lapangan", dan routine merge duplikat.
- Kode supplier dibuat deterministik dari UUID, misalnya `SUP-F-<8 karakter>`, supaya idempoten dan tidak membutuhkan counter. Master owner tetap bisa mengganti kode kemudian.
- Jika nama supplier sudah ada, UI sudah harus memperingatkan sebelum membuat baru. Server tetap menerima karena nama tidak unik.

**Konsekuensi produk direview:**

- Produk baru tidak muncul di `products` sebelum reviewer membuat/menyetujui master. Ini menjaga katalog tetap bersih.
- Item lapangan menyimpan `product_ref` (UUID client) dan field kandidat produk. Saat sync, server membuat satu `purchase_master_data_requests` per `product_ref`.
- Setelah reviewer memenuhi request (`resolved_master_id`), item dipetakan ke produk resmi dan pembelian yang tertunda dilanjutkan otomatis.
- **Pembelian dengan produk baru belum bisa menjadi `purchase_details` sampai produk disetujui.** Staff tetap bisa menutup transaksi di lapangan; statusnya `pending_review`, bukan `finalized`.
- Jika bisnis membutuhkan finalisasi kanonik pada hari yang sama untuk produk baru, satu-satunya jalan adalah mengizinkan produk langsung resmi (opsi yang tidak dipilih) atau memberi jalur persetujuan cepat untuk produk yang sudah dikenal.

### 2.2 Batas offline

Definisi **"lengkap"** yang boleh disubmit dari lapangan:

- Batch sudah dipilih atau dibuat (nomor, tipe, negara untuk impor).
- Supplier sudah dipilih atau dibuat (nama; alamat/kota opsional).
- Nomor invoice supplier terisi; mata uang terisi; kurs bila mata uang bukan IDR.
- Minimal satu item.
- Setiap item punya produk (existing atau kandidat baru), qty bulat > 0, harga satuan >= 0, gudang tujuan, dan divisi tujuan.
- Setiap item punya dimensi: **diameter > 0** atau **panjang, lebar, dan tinggi semuanya > 0**.
- Foto bersifat kondisional: **tidak ada sisi wajib global**. Item boleh disubmit tanpa foto; jika ada foto, sisi dan file tetap divalidasi.
- Tidak ada konflik data yang belum diselesaikan.

Yang terjadi saat submit:

| Kondisi                             | Status setelah sync                                                                                                                      |
| ----------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| Semua produk existing, data lengkap | `finalized` — `supplier_purchases`, `supplier_purchase_items`, dan `purchase_details` dibuat dalam satu transaksi.                       |
| Ada produk baru, data lengkap       | `pending_review` — batch/supplier belum dibuat, request produk dibuat. Setelah request dipenuhi, sistem melanjutkan finalisasi otomatis. |
| Batch number bentrok                | `conflict` — server mengembalikan batch yang sudah ada; pengguna memilih batch itu atau mengganti nomor.                                 |
| Ukuran/destination kurang           | Ditolak client; server juga menolak jika tetap dikirim. Foto tidak memblokir submit.                                                     |
| Sesi kedaluwarsa                    | Submit ditahan di perangkat; data lokal aman; sync dilanjutkan setelah login.                                                            |

**Penting:** "finalisasi offline" berarti **selesai di lapangan**, bukan langsung menjadi pembelian final di server. Server tetap menjalankan validasi dan pembuatan record kanonik. Ini mencegah data setengah jadi masuk ke antrean inbound Gudang.

### 2.3 Matriks perilaku

| Skenario                       | Bisa diselesaikan offline?      | Hasil                                                                  |
| ------------------------------ | ------------------------------- | ---------------------------------------------------------------------- |
| Pembelian semua produk master  | Ya                              | Finalisasi penuh saat sync.                                            |
| Pembelian dengan 1 produk baru | Ya, dengan status selesai lokal | `pending_review`; finalisasi setelah produk disetujui.                 |
| Batch baru di lokasi           | Ya                              | Batch dibuat saat finalisasi; bentrok nomor menjadi konflik.           |
| Supplier baru di lokasi        | Ya                              | Supplier langsung resmi saat finalisasi, dengan audit.                 |
| Edit item di dua HP            | Ya, tapi konflik terdeteksi     | Pilih versi server atau versi lokal; tidak ada overwrite diam-diam.    |
| Foto terputus saat upload      | Ya                              | Retry melanjutkan; hash mencegah duplikat; file sementara dibersihkan. |

---

## 3. Alur pengguna

### 3.1 Persiapan (online, sekali)

1. Staff membuka `/purchasing/offline` dari HP dan memilih **Siapkan mode offline**.
2. Aplikasi memasang service worker, mengunduh app shell, master data (supplier, produk, batch, gudang, divisi, kategori, tipe, satuan), dan meminta `navigator.storage.persist()`.
3. Checklist kesiapan: shell tersimpan, master data terbaru, sesi valid, ruang penyimpanan cukup.
4. Staff memasang PWA ke home screen (atau TWA APK untuk perangkat Android khusus).

Tanpa priming ini, mode offline tidak boleh dijanjikan. Jika storage tidak cukup, aplikasi harus menolak memulai kunjungan baru dan menampilkan berapa ruang yang perlu dibebaskan.

### 3.2 Di lokasi (offline)

1. **Buat kunjungan** — nama kunjungan, tanggal, catatan.
2. **Batch** — pilih dari cache atau buat baru: nomor batch, tipe impor/lokal, negara (untuk impor), tanggal keberangkatan, kurs, target CBM.
3. **Supplier** — cari dari cache; jika tidak ada, buat baru: nama, alamat, kota, kontak, telepon, mata uang. Peringatan duplikat muncul dari pencarian lokal.
4. **Header pembelian** — nomor invoice supplier, tanggal invoice, mata uang, kurs, jatuh tempo, catatan. Satu kunjungan menghasilkan satu pembelian supplier.
5. **Item** — cari produk; jika tidak ada, buat kandidat produk: nama, trade name, kategori, tipe, satuan, deskripsi, dimensi mm, CBM, design link, varian. Lalu isi qty, harga satuan, gudang tujuan, divisi tujuan, catatan.
6. **Foto per item** — grid enam sisi. Tidak ada sisi wajib; ambil sisi yang relevan. Ambil dari kamera atau galeri; kompres; simpan blob di IndexedDB. Retake mengganti foto sisi tersebut.
7. **Dimensi** — panjang/lebar/tinggi/diameter dalam mm. Untuk barang bulat, diameter; untuk kotak, panjang/lebar/tinggi. Foto pengukuran dengan kartu acuan bersifat opsional (fase lanjutan).
8. **Autosave** — setiap perubahan disimpan dengan debounce pendek; status per record terlihat.

Semua langkah 1–8 berjalan tanpa jaringan. Tidak ada tombol yang membutuhkan server.

### 3.3 Sinkronisasi

1. Saat online, sync berjalan otomatis atau lewat tombol **Sinkronkan**. Urutan wajib:
   - master reference (pull),
   - visit/header,
   - item (produk kandidat dikirim sebagai bagian item),
   - foto,
   - measurements (jika ada),
   - submit finalisasi.
2. Progress per record dan per foto terlihat. Jaringan putus di tengah foto tidak membatalkan foto yang sudah selesai.
3. Setelah sukses, ID server dan path foto disimpan di record lokal. Foto yang sudah terkonfirmasi boleh dibuang blob-nya untuk menghemat ruang, tetapi metadata dan thumbnail tetap.
4. Jika server mengembalikan `409`, record ditandai `conflict` dan UI menampilkan versi server vs lokal.
5. Jika submit menghasilkan `pending_review`, UI menampilkan produk mana yang menunggu review dan siapa yang harus menghubungi.

### 3.4 Review produk

1. Reviewer (superadmin/main warehouse supervisor) membuka **Master Data → Pengajuan**.
2. Request menampilkan konteks lapangan: supplier, batch, item, qty/harga, foto sisi, dimensi, dan field kandidat produk.
3. Reviewer dengan hak master (superadmin) memilih:
   - **Buat produk baru** — isi kode, kategori, tipe, satuan, CBM; sistem membuat baris `products` dan memenuhi request; atau
   - **Gunakan produk existing** — cari produk yang sudah ada dan petakan request ke produk itu.
     Reviewer tanpa hak menulis master (mis. main warehouse supervisor) dapat menyetujui/menolak dan meneruskan pembuatan produk ke master owner, lalu memetakan hasilnya.
4. Setelah request `fulfilled`, semua capture link yang menunggu produk tersebut dilanjutkan otomatis. Jika finalisasi gagal karena alasan lain, statusnya `conflict` dengan alasan yang bisa dibaca.
5. Penolakan request mengembalikan submission ke `conflict`; staff lapangan harus mengganti produk atau memperbaiki data, lalu submit ulang.

### 3.5 Setelah finalisasi

- `purchase_details` muncul di halaman pembelian seperti finalisasi online biasa.
- Foto lapangan tampil di detail pembelian, per item, melalui link capture item → purchase detail.
- Marking code, inbound, dan rekonsiliasi memakai record kanonik yang sama; tidak ada jalur paralel.
- Audit mencatat pembuatan batch/supplier dari lapangan, submit, pending review, dan finalisasi.

---

## 4. Arsitektur

### 4.1 Permukaan aplikasi

Gunakan **entry PWA terpisah**, bukan mengubah seluruh Inertia app menjadi offline:

- Halaman `/purchasing/offline` dirender oleh Edge view statis + entry Vite `inertia/offline/main.tsx`.
- Service worker hanya meng-cache shell dan asset entry ini. Tidak meng-cache `/api/*` dan tidak meng-cache halaman Inertia lain.
- Aplikasi utama tetap server-first; halaman pembelian, review, dan audit tetap Inertia.
- Manfaat: bundle HP lebih kecil, cache lebih deterministik, dan kompleksitas offline tidak bocor ke semua halaman.

Entry offline memakai React + CSS ringan yang meniru token visual aplikasi utama. Komponen kamera, grid sisi, dan checklist tidak perlu memakai Ant Design penuh. Jika ingin konsisten, komponen form dasar boleh memakai Ant Design, tetapi ukur biaya cache-nya.

### 4.2 Penyimpanan lokal

Rekomendasi: **Dexie** di atas IndexedDB. Dexie memberi schema versioning, index, dan query yang lebih aman untuk data sebanyak ini. Alternatif tanpa dependency adalah wrapper IndexedDB mentah seperti implementasi legacy; itu sudah terbukti, tetapi lebih rawan saat schema berkembang.

Object store:

| Store          | Isi                                                            | Index penting                           |
| -------------- | -------------------------------------------------------------- | --------------------------------------- |
| `visits`       | header kunjungan/pembelian, supplier/batch lokal, status       | `ownerId`, `updatedAt`, `syncState`     |
| `items`        | item draft, field produk kandidat, dimensi, qty/harga          | `ownerId`, `visitId`, `syncState`       |
| `photos`       | metadata + `Blob` foto, sisi, hash, ukuran                     | `itemId`, `side`, `syncState`           |
| `measurements` | hasil ukur foto (opsional)                                     | `itemId`, `photoId`                     |
| `masters`      | cache supplier/produk/batch/gudang/divisi/kategori/tipe/satuan | `kind`, `name`, `code`                  |
| `meta`         | `deviceId`, `userId`, `lastSyncAt`, cursor, storage warning    | key                                     |
| `outbox`       | antrean mutasi opsional untuk urutan dan retry                 | `status`, `nextAttemptAt`, `entityType` |

Aturan record lokal:

- `id` selalu UUID client; tidak pernah ID auto-increment.
- `version` naik setiap edit lokal; dipakai untuk optimistic concurrency.
- `dirty` dan `syncState` (`local`, `pending`, `syncing`, `synced`, `conflict`, `failed`).
- `serverId`/`remotePath` diisi setelah sync.
- `deviceId` disimpan di `meta` dan dikirim bersama submit.
- Data dipisahkan per `ownerId`. Logout tidak boleh menghapus draft yang belum tersinkron tanpa konfirmasi eksplisit.

### 4.3 Sinkronisasi dan idempotensi

Alur ringkas:

```mermaid
flowchart LR
  A[PWA lapangan] --> B[(IndexedDB<br/>visit, item, foto)]
  B -->|PUT idempoten| C[Capture API]
  C --> D[(tabel capture)]
  B -->|POST submit| E[Submit service]
  E --> F[(batch, supplier,<br/>supplier purchase, detail)]
  E --> G[(master data request)]
  G -->|review produk| E
```

**Pull:**

- `GET /api/purchasing/capture/bootstrap` mengembalikan profil user, master data, dan record capture milik user.
- Master data memakai delta `updated_at` setelah sync pertama. Record capture milik user diambil penuh karena jumlahnya kecil dan untuk mendeteksi penghapusan.
- Foto tidak ikut di bootstrap; metadata saja. Blob diunduh on-demand lewat endpoint terautentikasi.

**Push:**

- Setiap record dikirim dengan `PUT` ke endpoint spesifik. Server melakukan upsert berdasarkan UUID.
- Jika record belum ada, server membuat dengan `version = 1`.
- Jika record sudah ada dan payload identik, server mengembalikan record saat ini (retry dianggap sukses).
- Jika record sudah ada dan `version` client lebih lama serta payload berbeda, server mengembalikan `409` + snapshot server.
- Jika `version` cocok, server update dan menaikkan version.
- Foto memakai UUID foto. Server menghitung SHA-256 sendiri. Hash sama → idempoten; hash beda → ganti file lama dan hapus file lama setelah row diperbarui.
- Submit finalisasi memakai `clientMutationId` unik di `purchase_capture_submissions` dan `visit_id` unik di `purchase_capture_links`. Retry mengembalikan respons tersimpan, bukan membuat pembelian kedua.

**Urutan dan retry:**

- `outbox` menyimpan dependency: master → visit → item → foto → submit.
- Maksimal satu mutasi berurutan per entity; foto boleh 2–3 paralel.
- Backoff eksponensial + jitter. Error 4xx tidak di-retry otomatis; tampilkan ke pengguna.
- Error 5xx/network di-retry sampai batas, lalu `failed` dengan tombol coba lagi.
- Sync harus bisa dilanjutkan setelah aplikasi ditutup; status outbox persisten.

### 4.4 Konflik

| Jenis                                     | Deteksi                                | Resolusi                                                                                       |
| ----------------------------------------- | -------------------------------------- | ---------------------------------------------------------------------------------------------- |
| Edit visit/item/measurement di dua device | `version` tidak cocok dan payload beda | Pilih "pakai server" atau "timpa dengan lokal"; lokal yang menang mengirim version server + 1. |
| Nomor batch sudah ada                     | Unique `purchase_batches.batch_number` | Tampilkan batch existing; pilih batch itu atau ganti nomor.                                    |
| Supplier duplikat                         | Pencarian nama/kota saat input         | Peringatan + pilihan gunakan existing; server tetap menerima jika tetap baru.                  |
| Produk kandidat duplikat                  | Pencarian nama/code                    | Reviewer dapat memetakan beberapa request ke satu produk existing.                             |
| Foto sisi sudah ada                       | UUID/hash                              | Retake mengganti foto sisi; hash sama tidak mengubah apa pun.                                  |
| Submit ditolak validasi                   | Server 422 dengan field error          | Checklist konflik; data lokal tidak hilang; perbaiki lalu submit ulang.                        |
| Produk ditolak review                     | Request `rejected`                     | Item harus memilih produk lain; submit ulang.                                                  |

Konflik tidak boleh diselesaikan dengan "last write wins" diam-diam. Setiap resolusi dicatat di audit/log sync.

### 4.5 Foto dan pengukuran

- **Sumber:** `<input type="file" accept="image/*" capture="environment">` untuk kamera, plus fallback galeri. Jika izin kamera ditolak, galeri tetap bisa dipakai.
- **Kompresi:** sisi terpanjang 1600–1800 px, JPEG kualitas ~0.8, target 1–1.5 MB. Simpan blob, bukan base64.
- **Hash:** SHA-256 dari blob via Web Crypto; dikirim untuk log, dihitung ulang server.
- **Metadata:** `side`, `capturedAt`, `width`, `height`, `size`, `sha256`, `deviceId`.
- **Tidak ada sisi wajib global.** Foto bersifat kondisional; item boleh disubmit tanpa foto. UI menandai sisi yang relevan dan memberi peringatan bila belum ada foto, tetapi tidak memblokir submit. Aturan per kategori/bentuk, jika nanti diperlukan, ditambahkan sebagai policy tanpa mengubah schema.
- **Penyajian:** file disimpan di `UPLOAD_PATH/purchasing-capture/...`, di luar `public/`. Endpoint `GET /api/purchasing/capture/photos/:id` memeriksa sesi dan kepemilikan/akses pembelian. Tidak ada akses `/uploads`.
- **Ukuran:** item menyimpan `length_mm`, `width_mm`, `height_mm`, `diameter_mm`. `purchasing_capture_measurements` menyimpan geometri opsional (titik, reference card, measured/corrected mm). Untuk v1, dimensi manual adalah sumber kelengkapan; pengukuran foto adalah fitur opsional.
- **Satu foto aktif per sisi:** schema mengizinkan banyak foto per sisi (unique constraint legacy sudah di-drop), tetapi UI v1 menampilkan satu foto aktif per sisi. Retake mengganti. Jika nanti butuh foto tambahan, schema sudah siap.
- **Batas praktis:** maksimal enam foto per item (satu per sisi, semuanya opsional), maksimal 60 item per kunjungan. Tampilkan storage meter dan peringatan di 80%. Angka ini bisa disesuaikan setelah pilot.

### 4.6 Master data saat offline

- Cache master yang sering dipakai: supplier, produk, batch aktif, gudang, divisi, kategori, tipe, satuan.
- Pencarian lokal di IndexedDB; jika tidak ditemukan, tawarkan buat kandidat baru.
- Batch dan supplier baru disimpan sebagai record lokal sampai finalisasi; produk baru disimpan sebagai `product_ref` + payload kandidat.
- Jangan menulis produk ke `products` dari client. Hanya server, setelah review, yang membuat produk resmi.
- Setelah sync, mapping `productRef → productId` disimpan di `masters`/`meta` dan dipakai untuk item berikutnya.

---

## 5. Backend

### 5.1 Tabel existing yang dipakai

Struktur ini berasal dari migration legacy di `/var/www/dsi-purchase-dev` dan **wajib diverifikasi** di database target:

| Tabel                                            | Fungsi                    | Catatan                                                                                          |
| ------------------------------------------------ | ------------------------- | ------------------------------------------------------------------------------------------------ |
| `purchasing_capture_visits`                      | draft kunjungan/pembelian | punya `user_id`, `version`, `updated_at`; sudah memuat supplier/batch/invoice/warehouse/division |
| `purchasing_capture_items`                       | draft item                | punya produk, qty, harga, dimensi mm, field varian, `version`                                    |
| `purchasing_capture_photos`                      | foto per sisi             | `side` enum front/back/left/right/top/bottom, `path`, `sha256`                                   |
| `purchasing_capture_measurements`                | pengukuran foto           | `points`, `reference`, `measured_mm`, `corrected_mm`, `quality`, `method`, `version`             |
| `purchasing_capture_references`                  | kartu acuan per user      | opsional untuk pengukuran foto                                                                   |
| `purchase_master_data_requests`                  | antrean review produk     | sudah ada approve/reject/fulfill + `resolved_master_id`                                          |
| `purchase_batches` + `purchases`                 | batch kanonik             | ID harus sama; pakai `CompatibilityBridgeService`                                                |
| `supplier_purchases` + `supplier_purchase_items` | draft pembelian kanonik   | dibuat saat finalisasi                                                                           |
| `purchase_details`                               | detail final              | dibuat oleh finalization service                                                                 |
| `purchase_audit_events`                          | audit                     | semua aksi field dan review                                                                      |

**Verifikasi wajib sebelum coding:**

```sql
select table_name, column_name, data_type, is_nullable
from information_schema.columns
where table_schema = 'public'
  and table_name like 'purchasing_capture_%'
order by table_name, ordinal_position;

select indexname, indexdef
from pg_indexes
where schemaname = 'public' and tablename = 'purchasing_capture_photos';

select count(*) from purchasing_capture_photos;
```

Clone lokal `purchase_dev`/`purchase_test` saat ini **tidak memuat** tabel capture. Tambahkan migration legacy yang sama (`1783500000000`, `1783600000000`, `1796829431687`) dengan guard `hasTable`/`hasColumn`, lalu perbarui `database/ci/schema.sql`. Jangan menjalankan migration destruktif pada database shared. Jika production sudah punya tabelnya, migration guard tidak melakukan apa-apa.

Periksa juga apakah ada foto lama dengan path `uploads/purchasing-capture/...` di `public/`. Jika ada, pindahkan ke `UPLOAD_PATH` dan update path sebelum endpoint baru dipakai.

### 5.2 Perubahan schema (Purchase-owned)

**Tabel baru `purchase_capture_links` dan `purchase_capture_submissions`:**

`links` menyimpan status terkini per visit; `submissions` menyimpan setiap percobaan submit agar retry dan riwayat audit tidak saling menimpa.

```sql
create table purchase_capture_links (
  id uuid primary key default uuid_generate_v4(),
  visit_id uuid not null unique
    references purchasing_capture_visits(id) on delete cascade,
  status varchar(24) not null default 'pending',
  supplier_purchase_id uuid references supplier_purchases(id) on delete set null,
  purchase_batch_id uuid references purchase_batches(id) on delete set null,
  supplier_id uuid references suppliers(id) on delete set null,
  field_finalized_at timestamptz,
  finalized_at timestamptz,
  attempts integer not null default 0,
  last_error text,
  response jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint purchase_capture_links_status_check
    check (status in ('pending', 'pending_review', 'finalized', 'conflict', 'failed'))
);

create table purchase_capture_submissions (
  id uuid primary key default uuid_generate_v4(),
  link_id uuid not null
    references purchase_capture_links(id) on delete cascade,
  client_mutation_id uuid not null unique,
  device_id uuid,
  status varchar(24) not null,
  request jsonb,
  response jsonb,
  error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint purchase_capture_submissions_status_check
    check (status in ('pending', 'pending_review', 'finalized', 'conflict', 'failed'))
);

create index purchase_capture_links_status_idx
  on purchase_capture_links(status, updated_at);
create index purchase_capture_submissions_link_idx
  on purchase_capture_submissions(link_id, created_at);
```

**Kolom tambahan:**

```sql
alter table purchasing_capture_visits
  add column device_id uuid,
  add column app_version varchar(32),
  add column due_date date;

alter table purchasing_capture_items
  add column product_ref uuid,
  add column master_data_request_id uuid
    references purchase_master_data_requests(id) on delete set null,
  add column purchase_detail_id uuid
    references purchase_details(id) on delete set null;

create index purchasing_capture_items_product_ref_idx
  on purchasing_capture_items(product_ref)
  where product_ref is not null;

alter table purchase_master_data_requests
  add column source varchar(32) not null default 'manual',
  add column source_entity_id uuid;

create unique index purchase_master_data_requests_field_source_unique
  on purchase_master_data_requests(source, source_entity_id)
  where source = 'offline_capture' and source_entity_id is not null;
```

Catatan:

- `product_ref` adalah UUID client yang mengelompokkan beberapa item untuk kandidat produk yang sama.
- `master_data_request_id` diisi saat sync setelah request dibuat.
- `purchase_detail_id` diisi setelah finalisasi, sehingga UI pembelian bisa mengambil foto per item tanpa menduplikasi file ke `images`.
- `due_date` diperlukan untuk memetakan header lapangan ke `supplier_purchases.due_date`; jika tidak dipakai di UI, kolom bisa dihilangkan.
- `input_method` pada `supplier_purchases` diisi `offline_capture` (muat di varchar(16)) untuk traceability.

### 5.3 Endpoint

Semua di bawah auth dan permission yang sama dengan pembelian. Gunakan JSON error yang sudah ada untuk `/api/*`.

| Method   | Path                                                | Fungsi                                                                 |
| -------- | --------------------------------------------------- | ---------------------------------------------------------------------- |
| `GET`    | `/api/purchasing/capture/bootstrap`                 | Profil, master cache, capture milik user, mapping produk, status link. |
| `PUT`    | `/api/purchasing/capture/visits/:id`                | Upsert header kunjungan; `version` optimistic.                         |
| `PUT`    | `/api/purchasing/capture/items/:id`                 | Upsert item + field produk kandidat.                                   |
| `PUT`    | `/api/purchasing/capture/items/:id/photos/:side`    | Upload/ganti foto sisi; multipart; idempoten by UUID + hash.           |
| `DELETE` | `/api/purchasing/capture/items/:id/photos/:photoId` | Hapus foto (opsional, untuk retake setelah sync).                      |
| `PUT`    | `/api/purchasing/capture/measurements/:id`          | Upsert pengukuran foto (opsional).                                     |
| `POST`   | `/api/purchasing/capture/visits/:id/submit`         | Validasi + materialisasi final; idempoten by `clientMutationId`.       |
| `GET`    | `/api/purchasing/capture/links/:visitId`            | Status submission, blocker, dan ID hasil.                              |
| `GET`    | `/api/purchasing/capture/photos/:id`                | Stream foto terautentikasi.                                            |
| `POST`   | `/api/purchasing/capture/visits/:id/withdraw`       | Tarik submission yang belum final, buka kunci edit.                    |

Contoh submit:

```json
{
  "clientMutationId": "0f6e...",
  "deviceId": "8b1c...",
  "fieldFinalizedAt": "2026-12-13T09:30:00+07:00",
  "version": 7
}
```

Respons:

```json
{
  "status": "pending_review",
  "linkId": "...",
  "blockers": [
    {
      "type": "product_review",
      "productRef": "...",
      "requestId": "...",
      "message": "Produk 'Lampu LED 12V' menunggu review master data."
    }
  ]
}
```

Respons final:

```json
{
  "status": "finalized",
  "linkId": "...",
  "supplierPurchaseId": "...",
  "purchaseBatchId": "...",
  "details": [
    {
      "captureItemId": "...",
      "purchaseDetailId": "...",
      "code": "PRD/CAT/BATCH/13122026/1/WH/DIV"
    }
  ]
}
```

### 5.4 Service dan transaksi finalisasi

**Service baru:**

- `PurchasingCaptureService` — bootstrap, upsert visit/item, photo storage/hash, measurement, ownership/version conflict, delete/cleanup.
- `PurchasingCaptureSubmitService` — validasi kelengkapan, request produk, materialisasi batch/supplier/purchase/detail, link, audit, resume setelah review.
- `CapturePhotoService` — resolve path, simpan file, validasi MIME/ukuran, hash, serve stream, cleanup.

**Refactor kecil yang diperlukan:**

- `SupplierPurchaseService.finalize` saat ini membuka transaksi sendiri dan memakai `DateTime.now()` untuk kode detail. Ekstrak method yang menerima `trx`, `finalizedAt`, dan `inputMethod`, lalu panggil dari submit service dalam transaksi yang sama. Jangan menduplikasi logika pembuatan detail, BOM snapshot, dan refresh total.
- `PurchaseMasterDataRequestService.fulfill` sudah memvalidasi `resolved_master_id`. Tambahkan hook **setelah transaksi fulfill commit** untuk memanggil `PurchasingCaptureSubmitService.resumeByRequest(requestId)`, agar finalisasi tidak membaca data yang belum commit.
- `CompatibilityBridgeService.createBatch` perlu menerima ID client eksplisit dan bisa dipanggil dalam transaksi submit. Saat ini service membuat ID sendiri; tambahkan parameter `id` opsional.

**Langkah submit (idempoten):**

1. Pastikan `purchase_capture_links` untuk `visit_id` ada (`insert ... on conflict (visit_id) do nothing`), lalu lock baris link dengan `for update`.
2. Cek `purchase_capture_submissions` berdasarkan `client_mutation_id`. Jika sudah ada, kembalikan `response` tersimpan; retry tidak memproses ulang.
3. Jika link sudah `finalized`, kembalikan `response` tersimpan. Jika `pending_review` dan belum ada perubahan data, kembalikan blocker yang sama.
4. Buat baris submission baru untuk percobaan ini, lalu validasi ulang dari data capture di server: header, item, qty bulat, harga, destination, dimensi, produk, dan sisi foto yang dikirim (jika ada).
5. Untuk setiap `product_ref` baru: buat/ambil `purchase_master_data_requests` (`source = 'offline_capture'`, `source_entity_id = product_ref`). Jika ada yang belum `fulfilled`, set link `pending_review`, simpan blocker di submission + link, kembalikan tanpa menulis batch/supplier/purchase.
6. Jika semua produk resolve, buka transaksi:
   - buat/ambil batch (UUID client, cek unique batch number),
   - buat/ambil supplier (UUID client, generate code, audit),
   - buat `supplier_purchases` draft + `supplier_purchase_items`,
   - panggil finalization yang sudah di-refactor dengan `finalizedAt` dari field (validasi: tidak di masa depan, maksimal 14 hari ke belakang; fallback ke waktu server + warning),
   - update capture item (`product_id`, `purchase_detail_id`),
   - update link `finalized` + response, dan submission `finalized`,
   - audit events.
7. Jika transaksi gagal: rollback semua; link + submission `conflict`/`failed` dengan `last_error`; data capture tetap utuh. Percobaan berikutnya memakai `clientMutationId` baru.

**Lock dan resubmit:**

- `visit_id` unik mencegah dua submission paralel membuat dua pembelian.
- Retry request yang sama (network timeout setelah server sukses) memakai `clientMutationId` yang sama dan mengembalikan respons tersimpan.
- Resubmit setelah `conflict` adalah percobaan baru: `clientMutationId` baru, submission baru, link diperbarui. Riwayat percobaan tetap ada di `purchase_capture_submissions`.
- Jika dua device mengirim submit berbeda untuk visit yang sama, device kedua mendapat status link saat ini; tidak ada pembelian kedua.

**Tanggal finalisasi:**

- `field_finalized_at` dipakai untuk kode detail agar tanggal transaksi tidak bergeser ke tanggal sync.
- Validasi: tidak lebih dari 14 hari ke belakang dan tidak di masa depan (toleransi zona waktu). Jika invalid, gunakan waktu server dan tandai warning di audit/response.
- `finalized_at` di `supplier_purchases` diisi waktu server (kapan record benar-benar dibuat); `field_finalized_at` disimpan di link untuk jejak.

**Batch dan supplier saat pending review:**

- Jangan buat batch/supplier sebelum semua produk resolve. Ini menghindari master yatim jika submission ditinggalkan.
- Request produk tetap dibuat karena reviewer butuh data untuk memutuskan.

### 5.5 Keamanan file

- File capture disimpan di luar `public/` dan hanya dilayani endpoint terautentikasi.
- Validasi ekstensi + MIME + ukuran (mis. maksimal 8 MB; client menargetkan 1–1.5 MB).
- Nama file acak; path disimpan relatif; resolve path harus dicek agar tidak keluar dari root.
- Otorisasi: pemilik visit atau role yang boleh melihat pembelian (superadmin/procurement/main warehouse supervisor). Jangan hanya mengandalkan `owner_id` untuk manager.
- `Cache-Control: private, max-age=60`, ETag dari hash; jangan `public`.
- CSRF untuk semua write; rate limit endpoint sync; batas payload.
- Hapus file saat foto diganti/dihapus; sediakan command pembersih orphan (`capture:cleanup`) untuk baris tanpa file dan file tanpa baris.

### 5.6 Peran dan izin

| Aksi                                   | superadmin | procurement | main warehouse supervisor |
| -------------------------------------- | ---------- | ----------- | ------------------------- |
| Capture, submit, sync, withdraw        | ya         | ya          | tidak                     |
| Lihat kunjungan/foto lapangan          | ya         | ya          | ya                        |
| Review/approve/reject request produk   | ya         | tidak       | ya                        |
| Buat produk master langsung            | ya         | tidak       | tidak                     |
| Retry submission / resolve konflik     | ya         | ya          | ya                        |
| Lihat halaman admin pembelian lapangan | ya         | ya          | ya                        |

Jika branch warehouse staff juga harus melakukan capture, tambahkan role itu ke policy `manageFieldPurchase`; jangan longgarkan policy review.

### 5.7 Audit dan observability

Audit events minimal:

- `field_purchase.submitted`
- `field_purchase.pending_review`
- `field_purchase.finalized`
- `field_purchase.conflict`
- `purchase_batch.created_from_field`
- `supplier.created_from_field`
- `product_request.created_from_field`
- `product_request.fulfilled_from_field`

Metrik/log:

- Jumlah submission per status, umur `pending_review`, alasan konflik.
- Jumlah foto gagal upload, ukuran payload, durasi sync.
- Log `requestId`, `userId`, `deviceId`, `visitId`, `linkId`.
- Halaman admin **Pembelian Lapangan**: daftar link, status, blocker, last error, device, waktu; aksi retry, lihat foto, buka request. Tampilkan juga kunjungan capture yang sudah tersinkron tetapi belum disubmit agar manager bisa memantau pekerjaan lapangan.

---

## 6. Frontend

### 6.1 Entry PWA

- `resources/views/offline.edge` — shell statis, tanpa data user di HTML.
- `inertia/offline/main.tsx` — entry React khusus.
- `public/offline.webmanifest` — `start_url` `/purchasing/offline`, `scope`, `display: standalone`, ikon.
- `public/offline-sw.js` — cache shell + asset; network-first untuk navigasi, cache-first untuk asset ber-hash; jangan cache `/api/*`.
- Daftarkan service worker di production/HTTPS. Di localhost service worker juga berfungsi, tetapi cache development bisa mengganggu HMR; gunakan flag atau unregister saat development.
- Prompt update: "Versi baru tersedia" dan terapkan saat aplikasi ditutup/dibuka lagi, bukan saat pengguna sedang mengambil foto.

### 6.2 Layar

1. **Beranda lapangan** — daftar kunjungan, status sync, tombol buat, storage meter, status online/offline, sesi.
2. **Kesiapan offline** — checklist shell/master/storage/session; tombol priming.
3. **Kunjungan** — header batch/supplier/invoice; pilih existing atau buat baru; duplicate warning.
4. **Daftar item** — item + jumlah foto + kelengkapan; tombol tambah/duplikat/hapus.
5. **Editor item** — field produk, qty/harga, destination, grid foto sisi, dimensi, catatan.
6. **Review & selesai** — checklist blocking issues; tombol **Selesaikan di lokasi**; penjelasan status pending review jika ada produk baru.
7. **Sinkronisasi** — progress per record/foto, error, retry, conflict resolver.
8. **Konflik** — perbandingan server vs lokal; pilih versi; alasan jelas.

### 6.3 Komponen foto sisi

- Grid 2×3: Atas, Bawah, Kiri, Kanan, Depan, Belakang. Semua opsional/kondisional; tidak ada label wajib.
- Tiap tile: preview/thumbnail, status terisi, tombol ambil/retake/hapus.
- Indikator progres "x/6 sisi" dan pesan "Ambil sisi yang relevan".
- Kamera dan galeri; izin kamera ditolak → fallback galeri dengan pesan.
- Preview besar dengan pinch/zoom; tombol ganti dan hapus.
- Setelah upload, tampilkan badge "Tersinkron"; sebelum itu "Tersimpan di perangkat".

### 6.4 Status dan error

- Badge per record: `Tersimpan di perangkat`, `Menunggu sinkron`, `Mengirim`, `Tersinkron`, `Konflik`, `Gagal`.
- Banner global: offline, sesi kedaluwarsa, storage hampir penuh, ada konflik.
- Error validasi field-level, bukan hanya toast.
- Jangan gunakan kata "final" untuk status lokal; gunakan "Selesai di lapangan" dan "Menunggu review/finalisasi server".

### 6.5 Review UI (aplikasi utama)

- Perluas `MasterDataRequestPanel`:
  - tampilkan `source = offline_capture`, supplier/batch/visit, item, foto, dimensi;
  - form **Buat produk** (superadmin) atau pilih produk existing;
  - tombol setujui/tolak/penuhi yang sudah ada;
  - setelah fulfill, tampilkan link ke pembelian yang dilanjutkan.
- Halaman **Pembelian Lapangan** untuk manager: daftar link, status, blocker, foto, dan aksi retry/withdraw.
- Detail pembelian: tab **Foto lapangan** yang mengambil foto via capture item → `purchase_detail_id`.

---

## 7. Aturan kelengkapan dan validasi

| Bagian            | Aturan                                                                    | Klien | Server |
| ----------------- | ------------------------------------------------------------------------- | ----- | ------ |
| Batch             | nomor 1–120 char; tipe impor/lokal; negara 3 char untuk impor             | ya    | ya     |
| Supplier          | nama wajib; kode otomatis jika kosong                                     | ya    | ya     |
| Invoice           | nomor wajib saat submit; tanggal valid; mata uang 3 char                  | ya    | ya     |
| Kurs              | wajib jika mata uang ≠ IDR; > 0                                           | ya    | ya     |
| Item qty          | minimal 1 item; qty bilangan bulat > 0                                    | ya    | ya     |
| Harga             | >= 0                                                                      | ya    | ya     |
| Destination       | gudang + divisi wajib                                                     | ya    | ya     |
| Foto              | tidak ada sisi wajib; jika ada foto, validasi sisi + JPG/PNG/WebP <= 8 MB | ya    | ya     |
| Dimensi           | diameter > 0 ATAU (length > 0 DAN width > 0 DAN height > 0)               | ya    | ya     |
| Produk existing   | `product_id` ada; produk punya kode + kategori saat finalisasi            | ya    | ya     |
| Produk baru       | nama wajib; kategori/satuan disarankan; review wajib                      | ya    | ya     |
| Duplikat batch    | dicek dari cache; server unique constraint                                | ya    | ya     |
| Duplikat supplier | peringatan nama/kota; tidak memblokir                                     | ya    | tidak  |
| Session           | sync butuh sesi valid; data lokal tetap                                   | ya    | ya     |

Validasi server tidak boleh mempercayai checklist client. Server membaca ulang capture rows yang tersimpan dan menghitung ulang kelengkapan.

---

## 8. Rencana implementasi

### Fase 0 — Pre-flight schema (dev/test selesai; production pending)

- Verifikasi tabel/kolom/index capture di database target.
- Copy migration legacy dengan guard; perbarui `database/ci/schema.sql`; jalankan test schema contract.
- Cek foto lama di `public/uploads/purchasing-capture`; migrasikan jika ada.
- Feature flag `offline_purchasing` untuk rollout.

**Exit:** clone dev/test punya tabel capture; test DB bisa bootstrap; tidak ada migration destruktif.

**Status implementasi:** migration `1783500000000`, `1783600000000`, dan `1796829431687` sudah ditambahkan dengan guard; schema CI memuat lima tabel capture; `schema_contract.spec.ts` memverifikasi kolom dan index multi-foto. Verifikasi database production masih menunggu akses read-only.

### Fase 1 — Fondasi PWA (selesai)

- Entry offline, Edge shell, manifest, service worker, cache policy.
- IndexedDB schema + Dexie, `meta`/`deviceId`, master cache, priming checklist.
- Auth bootstrap dan perilaku sesi kedaluwarsa.
- Storage meter + `navigator.storage.persist()`.

**Exit:** setelah priming, aplikasi bisa cold start offline, menampilkan data lokal, dan tidak memanggil API yang tidak tersedia.

**Status implementasi:**

- `/purchasing/offline` memakai Edge shell statis + entry Vite `inertia/offline/main.tsx`; service worker dan manifest tersedia di `public/`.
- Dexie database `purchase-field-v1` menyiapkan store `meta`, `masters`, `visits`, `items`, `photos`, `measurements`, dan `outbox`; master data dan device ID sudah dipakai.
- `GET /api/purchasing/capture/bootstrap` mengembalikan profil, master data, capture milik user, batas cache, dan status tabel capture. Akses dibatasi `manageFieldPurchase`.
- Checklist kesiapan, storage meter, `storage.persist()`, status online/offline, dan tombol priming/sync sudah ada di UI.
- Build production dan uji Playwright lulus: service worker aktif dan mengontrol halaman, 69 master tersimpan, reload saat offline menampilkan shell + data lokal, tanpa error halaman.
- Form kunjungan/item/foto belum ada; itu Fase 2.

### Fase 2 — Capture lapangan (selesai untuk capture lokal)

- Visit/header, batch/supplier baru, item/produk kandidat, foto enam sisi, dimensi, autosave.
- Checklist kelengkapan dan review lokal.
- UI mobile-first, kamera/galeri, kompresi, thumbnail.

**Exit:** satu kunjungan lengkap dengan 2 item dan 8 foto (opsional) bisa dibuat offline, bertahan setelah aplikasi ditutup, dan belum membutuhkan server.

**Status implementasi:**

- Tab **Lapangan** di `/supplier-purchases` menampilkan draft lokal, jumlah item/foto, dan tombol membuka PWA.
- Form kunjungan: batch/supplier existing atau baru, invoice, mata uang/kurs, tujuan default.
- Editor item: produk existing atau kandidat baru, qty, harga, tujuan, dimensi mm, dan catatan.
- Grid foto enam sisi: kamera/galeri, kompresi 1600 px, SHA-256, satu foto aktif per sisi, foto tidak wajib.
- Autosave item dan foto ke IndexedDB; draft bertahan setelah reload/aplikasi ditutup.
- E2E lokal lulus: buat kunjungan, item, foto, cek draft di tab Pembelian, lalu buka detail kunjungan saat offline.
- Sync ke server belum ada; draft masih lokal.

### Fase 3 — Sync capture (selesai)

- Bootstrap + delta master; endpoint upsert visit/item/measurement.
- Upload foto idempoten, hash, cleanup, endpoint serve terautentikasi.
- Outbox, retry/backoff, status UI, conflict resolver.
- Test jaringan putus di tengah upload dan retry.

**Exit:** sync berulang tidak membuat duplikat; konflik versi terdeteksi; foto tidak bisa diakses tanpa auth.

**Status implementasi:**

- `PUT /api/purchasing/capture/visits/:id`, `PUT /api/purchasing/capture/items/:id`, dan `PUT /api/purchasing/capture/items/:id/photos/:side`.
- Versi optimistic: versi client lebih kecil dari server menghasilkan `409` + snapshot `current`; versi sama dianggap idempotent; versi lebih besar memperbarui.
- Foto disimpan privat di `UPLOAD_PATH/purchasing-capture`, hash SHA-256 mencegah duplikat, file lama dihapus saat retake.
- `GET /api/purchasing/capture/photos/:id` terautentikasi; hanya role field/view yang berhak.
- Tombol **Sinkronkan draft** di PWA mengirim visit → item → foto, menampilkan progress, status synced/conflict/failed, dan mempertahankan blob lokal.
- E2E lokal + HTTPS lulus: sync 1 kunjungan, 1 item, 1 foto; endpoint foto 200; reload offline setelah sync.

### Fase 4 — Submit dan materialisasi

- `purchase_capture_links`, submit endpoint, validasi server.
- Materialisasi batch/supplier/purchase/item/detail; refactor finalization service.
- Product request mapping + auto-resume setelah review.
- Audit events, admin list, link ke detail pembelian.

**Exit:** pembelian dengan produk existing menjadi final; pembelian dengan produk baru menjadi `pending_review` lalu final otomatis setelah request dipenuhi; retry submit tidak menggandakan detail.

**Status implementasi:**

- `purchase_capture_links` menjadi record idempotensi per visit; implementasi belum memakai tabel `purchase_capture_submissions` terpisah.
- Submit memvalidasi kelengkapan, membuat batch/supplier langsung, membuat supplier purchase + item, lalu memanggil finalization service dengan tanggal lapangan.
- Produk baru dibuat sebagai `purchase_master_data_requests`; link berstatus `pending_review` sampai reviewer membuat produk/fill request.
- Superadmin dapat membuat produk langsung dari pengajuan lewat panel Master Data; fulfill/create-product memicu auto-resume.
- Capture item menyimpan `purchase_detail_id`; foto lapangan tampil di tab **Foto lapangan** pada detail pembelian.
- Status di PWA: final, menunggu review, konflik/gagal; ada tombol **Cek status** untuk mengambil hasil auto-resume.

### Fase 5 — Hardening dan pilot

- Enkripsi lokal/PIN (jika disetujui), orphan cleanup, observability.
- Device matrix: Android Chrome, iOS Safari, TWA APK.
- Pilot satu tim, satu batch, satu supplier; ukur waktu sync, konflik, storage.
- Dokumentasi training singkat dan rollback plan.

**Exit:** acceptance scenarios lulus di perangkat fisik; tidak ada kehilangan data selama pilot; rollback flag tidak merusak data lokal.

---

## 9. Test dan acceptance criteria

### Unit

- Aturan kelengkapan: dimensi alternatif, qty bulat, kurs; foto tidak memblokir submit.
- Perhitungan tanggal finalisasi dan fallback.
- Idempotensi hash foto dan payload identik.
- Pemetaan `productRef → productId` dan blocker `pending_review`.

### Integration (API + PostgreSQL)

- Upsert record yang sama dua kali → satu row, version benar.
- Upload foto dua kali dengan hash sama → satu row, satu file.
- Upload foto dengan hash beda → file lama terhapus.
- Submit dua kali dengan `clientMutationId` sama → satu purchase/detail.
- Batch number bentrok → 409 + batch existing.
- Supplier baru → row `suppliers` + kode + audit.
- Produk baru → request dibuat; tidak ada `purchase_details`; setelah fulfill → detail dibuat.
- Foto tidak bisa diakses user lain/tanpa sesi.
- Submit dengan ukuran/destination kurang atau qty desimal → 422, tidak ada partial write; submit tanpa foto tetap berhasil.
- Transaksi gagal di tengah → rollback, tidak ada batch/supplier/detail yatim.

### Browser (Playwright)

- Prime online → offline → buat visit/item/foto → reload → data tetap.
- Tutup dan buka ulang aplikasi saat offline.
- Sync setelah online dengan route yang di-throttle/putus.
- Dua konteks device mengedit item yang sama → konflik terlihat.
- Storage warning dan pembersihan blob setelah sync.
- Service worker tidak menyajikan API yang basi.

### Manual (perangkat fisik)

- Android Chrome: kamera, airplane mode, install PWA/TWA, izin kamera ditolak.
- iOS Safari: install home screen, offline reload, batas storage/eviction.
- Storage rendah dan battery saver.

### Acceptance minimum

1. Dengan airplane mode, staff dapat membuat kunjungan berisi batch baru, supplier baru, dua item (satu produk existing, satu produk baru), delapan foto (opsional), dan dimensi, lalu menekan **Selesai di lapangan**.
2. Setelah online, server memiliki satu batch, satu supplier, satu request produk, satu pembelian supplier, dua item; setelah request produk dipenuhi, dua `purchase_details` dan delapan foto tertaut (jika diambil).
3. Mengulang sync/submit tidak menambah batch, supplier, purchase, detail, atau foto.
4. Menutup aplikasi di tengah capture kehilangan paling banyak satu interval autosave.
5. Konflik dua device tidak pernah menimpa data tanpa pilihan pengguna.
6. Foto tidak dapat diakses tanpa sesi yang berhak.
7. Pembelian dengan produk pending review tidak pernah membuat `purchase_details` sebelum review selesai.
8. Submit tanpa foto tetap berhasil; UI hanya memberi peringatan, bukan blocker.

---

## 10. Risiko dan mitigasi

| Risiko                             | Dampak                              | Mitigasi                                                                               |
| ---------------------------------- | ----------------------------------- | -------------------------------------------------------------------------------------- |
| Review produk lambat               | Pembelian tertahan `pending_review` | Auto-resume, notifikasi, SLA review, dashboard umur antrean.                           |
| Foto tidak wajib                   | Bukti visual tidak lengkap          | Checklist kualitas, peringatan UI, sampling review, aturan kondisional per kategori.   |
| Duplikat supplier/batch            | Master kotor                        | Pencarian lokal + peringatan; laporan master baru; routine merge; unique batch number. |
| Storage HP penuh                   | Foto gagal disimpan                 | Kompresi, thumbnail, pembersihan blob tersinkron, storage meter, batas per kunjungan.  |
| iOS eviction/service worker        | Data lokal hilang                   | Android-first, `storage.persist()`, sering sync, export cadangan, uji perangkat.       |
| Sesi kedaluwarsa                   | Sync tertahan                       | Data lokal tetap; login ulang; status jelas; jangan hapus draft saat logout.           |
| Jam perangkat salah                | Tanggal kode salah                  | Validasi `field_finalized_at` ±14 hari; fallback server + audit.                       |
| Schema drift capture               | Endpoint gagal                      | Pre-flight verification; CI schema contract; migration guard.                          |
| Qty desimal                        | Ditolak server                      | UI integer; validasi jelas; jika bisnis butuh desimal, keputusan schema terpisah.      |
| Dua penulis (legacy + app baru)    | Konflik/duplikat                    | Feature flag, satu writer per visit, cutover legacy capture.                           |
| Kehilangan perangkat               | Data sensitif terbaca               | PIN/enkripsi lokal fase 5; session timeout; kebijakan perangkat.                       |
| Service worker update saat capture | Kehilangan input                    | Update prompt; jangan reload otomatis; simpan dulu.                                    |

---

## 11. Keputusan final

| #   | Keputusan                                                                                                                                             |
| --- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Produk baru + finalisasi offline konsisten: staff “selesai di lapangan”, server `pending_review`, `purchase_details` dibuat setelah produk disetujui. |
| 2   | PWA lapangan terpisah; aplikasi utama tetap server-first.                                                                                             |
| 3   | **Foto tidak wajib** karena kondisional. Tidak ada sisi wajib global; foto tidak memblokir submit. UI memberi peringatan dan menandai sisi relevan.   |
| 4   | Dimensi: diameter > 0 **atau** panjang+lebar+tinggi > 0. Barang bulat memakai diameter; barang kotak memakai L/W/H.                                   |
| 5   | Role pilot: capture = superadmin/procurement; review = superadmin/main warehouse supervisor; buat produk master = superadmin. Branch staff belum.     |
| 6   | Tanggal kode detail memakai tanggal lapangan dengan validasi; fallback ke server bila tidak valid.                                                    |
| 7   | Reviewer: superadmin/main warehouse supervisor, target 1×24 jam, auto-resume setelah request dipenuhi.                                                |
| 8   | Mulai 6 foto/item (opsional), maksimal 60 item/kunjungan, kompresi 1600–1800 px, target 1–1,5 MB.                                                     |
| 9   | Enkripsi lokal/PIN di fase hardening. Pilot memakai device lock + session timeout + `storage.persist()`.                                              |
| 10  | Semua role capture boleh membuat batch baru, dengan peringatan duplikat dan validasi unique batch number.                                             |
| 11  | Supplier baru langsung resmi + audit + laporan “supplier dibuat dari lapangan” + routine merge.                                                       |

### Sisa operasional

- Tentukan (jika diperlukan) aturan kondisional foto per kategori/bentuk. Untuk pilot, tidak ada blokir.
- Konfirmasi nama tim reviewer dan jalur eskalasi bila SLA 1×24 jam terlewat.
- Verifikasi tabel `purchasing_capture_*` di database target dan pastikan tidak ada foto lama di `public/uploads/purchasing-capture`.
- Tentukan siapa yang memegang akses read-only untuk verifikasi schema production.

---

## 12. Alternatif yang dipertimbangkan

| Alternatif                                                   | Alasan ditolak                                                                                      |
| ------------------------------------------------------------ | --------------------------------------------------------------------------------------------------- |
| Membuat seluruh Inertia app offline                          | Halaman butuh props server; bundle besar; cache sulit diprediksi; risiko regresi semua halaman.     |
| Menulis langsung ke `supplier_purchases` dari client offline | ID, nomor internal, kode detail, dan total dihitung server; rawan duplikat dan partial write.       |
| Semua master langsung resmi                                  | Produk tanpa kode/kategori/satuan masuk katalog; duplikat sulit dibersihkan; marking code berisiko. |
| Semua master lewat review                                    | Pekerjaan lapangan tertahan sampai review supplier; tidak sesuai kebutuhan transaksi di lokasi.     |
| Aplikasi native Android                                      | Duplikasi codebase dan deployment; PWA/TWA sudah terbukti di legacy.                                |
| Server outbox generik untuk semua mutasi                     | Menambah state ganda; UUID client + version + link submission sudah cukup idempoten untuk v1.       |
| Menyalin foto capture ke tabel `images`                      | Duplikasi blob dan metadata; link capture item → purchase detail lebih sederhana dan tetap aman.    |

---

## 13. Referensi implementasi legacy

Bagian offline sudah pernah dibangun di `/var/www/dsi-purchase-dev` dan bisa dipakai sebagai bahan port, bukan disalin mentah:

- `inertia/measure/store.ts` — IndexedDB, sync state, pembersihan blob.
- `inertia/measure/sync.ts` — pull/push, retry, konflik 409, idempotensi.
- `inertia/measure/main.tsx` — capture UI, kompresi, kamera, ukuran.
- `inertia/measure/geometry.ts` — homografi/pengukuran dengan kartu acuan.
- `public/measure-sw.js` — service worker shell + asset.
- `app/controllers/purchasing_capture_controller.ts` — upsert idempoten dan version conflict.
- `database/migrations/1783500000000_create_purchasing_capture_tables.ts`
- `database/migrations/1783600000000_expand_purchasing_capture_data.ts`
- `database/migrations/1796829431687_allow_multiple_capture_photos_per_side.ts`
- `docs/superpowers/plans/2026-12-06-purchasing-measurement.md` — catatan verifikasi perangkat.

Yang **tidak** boleh diadopsi dari legacy: penyimpanan foto di `public/uploads` dan endpoint foto yang hanya memeriksa owner. Aplikasi baru memakai `UPLOAD_PATH` privat + otorisasi peran.
