# Offline-first purchasing — rancangan teknis (draft)

> **Superseded:** keputusan sudah diambil dan rancangan lengkap ada di
> `docs/superpowers/specs/2026-12-13-offline-purchasing-design.md`. File ini
> disimpan sebagai catatan awal.

**Status:** superseded. Keputusan sudah diambil: master data hibrida dan finalisasi offline bersyarat.
**Konteks:** pembelian mayoritas di luar negeri dengan koneksi tidak andal; transaksi dan foto harus bisa dilakukan dari HP di lokasi.

## Tujuan

- Pengguna dapat membuat batch, supplier/produk baru, pembelian, item, foto sisi, dan ukuran saat offline.
- Data tersimpan lokal, bertahan saat aplikasi ditutup, dan tersinkron otomatis saat online.
- Sinkronisasi idempoten: retry tidak membuat duplikat.
- Foto bukti tidak pernah disajikan tanpa autentikasi.
- Konflik terlihat jelas dan dapat diselesaikan, tidak hilang diam-diam.

## Keputusan yang harus diambil dulu

1. **Master data baru**
   - Langsung menjadi master resmi.
   - Masuk antrean review (supplier/produk).
   - Hibrida: supplier langsung, produk direview.
   - Rekomendasi: hibrida, karena supplier di lapangan biasanya jelas tetapi produk perlu normalisasi kode/kategori/satuan.
2. **Batas offline**
   - Hanya draft yang boleh dibuat offline, finalisasi wajib online.
   - Finalisasi boleh offline, server memvalidasi saat sync.
   - Rekomendasi: finalisasi offline diizinkan hanya jika seluruh foto/ukuran wajib lengkap dan tidak ada master data pending; statusnya `pending_sync` sampai server menerima.

## Arsitektur yang diusulkan

### 1. PWA dan penyimpanan lokal

- Service worker untuk app shell dan aset; halaman operasional tetap dapat dibuka offline.
- IndexedDB (disarankan Dexie) dengan object store:
  - `drafts` — purchase/batch/item yang belum final.
  - `photos` — Blob foto + metadata sisi/ukuran.
  - `outbox` — mutasi yang menunggu dikirim.
  - `references` — cache supplier/produk/lokasi/unit.
  - `syncState` — cursor, device ID, status terakhir.
- Setiap record memakai UUID yang dibuat client, bukan auto-increment server.
- Device ID disimpan di IndexedDB dan dipakai untuk audit/konflik.

### 2. Outbox dan idempotensi

Setiap perubahan menghasilkan satu baris outbox:

```ts
type OutboxMutation = {
  clientMutationId: string // UUID, unik
  deviceId: string
  entityType: 'purchase' | 'item' | 'movement' | 'photo' | 'measurement'
  entityId: string // UUID client
  operation: 'create' | 'update' | 'delete'
  payload: unknown
  attempts: number
  nextAttemptAt: string
  lastError?: string
  status: 'pending' | 'syncing' | 'conflict' | 'failed' | 'done'
}
```

Aturan:

- `clientMutationId` dikirim ke server dan disimpan unik. Retry dengan ID yang sama mengembalikan hasil sebelumnya, bukan membuat row baru.
- Mutasi untuk entity yang sama diproses berurutan. Mutasi berbeda boleh paralel.
- Backoff eksponensial + jitter; hentikan retry untuk error validasi (4xx) dan tampilkan ke pengguna.
- Setelah sukses, hapus dari outbox dan simpan `serverId` + `syncedAt` di record lokal.

### 3. Protokol sync server

Endpoint baru (di bawah auth yang sama):

- `POST /api/sync/push`
  ```json
  {
    "deviceId": "...",
    "mutations": [
      { "clientMutationId": "...", "entityType": "movement", "operation": "create", "payload": {} }
    ]
  }
  ```
  Respons per mutasi: `accepted`, `duplicate`, `conflict`, atau `rejected` beserta alasan.
- `GET /api/sync/pull?cursor=...` untuk master data dan referensi yang berubah.
- Setiap mutasi diproses dalam transaksi terpisah; batch tidak boleh gagal total karena satu item invalid.

Tabel server yang perlu ditambahkan:

- `purchase_sync_mutations` — `client_mutation_id` unik, `device_id`, `entity_type`, `entity_id`, `status`, `response`, `created_at`, `processed_at`.
- `purchase_sync_devices` — device, user, last_seen, app version.
- `purchase_photo_uploads` (atau kolom `client_photo_id` + `content_hash` di tabel foto) untuk idempotensi upload.

### 4. Konflik

- Master data/reference: server menang; client memetakan ID sementara ke ID server.
- Movement: append-only; konflik hanya jika entity yang sama diedit/dihapus di dua device. Gunakan `updated_at`/versi.
- Purchase/item: optimistic concurrency dengan `version` atau `updatedAt`; server menolak update basi dan mengembalikan snapshot terbaru.
- Finalisasi: validasi ulang di server (qty, foto, ukuran, destination); jika gagal, record menjadi `conflict` dan pengguna harus memperbaiki.
- Jangan menimpa audit trail; setiap penolakan/konflik dicatat.

### 5. Foto dan pengukuran

- Capture langsung dari kamera HP (`input[capture]`) atau file picker.
- Kompres di client (mis. sisi terpanjang 1600 px, WebP/JPEG ~80%) sebelum disimpan ke IndexedDB.
- Metadata per foto: `side` (`front/back/left/right/top/bottom`), `localId`, `contentHash`, `width/height`, `size`, `capturedAt`.
- Simpan Blob di IndexedDB, bukan base64 di localStorage.
- Upload setelah parent movement tersinkron; gunakan `clientMutationId` + `contentHash` agar retry tidak menggandakan file.
- Server tetap menyimpan di `UPLOAD_PATH` di luar `public/`, dan menyajikan lewat endpoint terautentikasi. File tidak boleh diakses lewat `/uploads`.
- Pengukuran (`length/width/height/diameter` dalam mm) disimpan terpisah dari foto, dengan validasi angka positif dan satuan.

Jika tabel `purchasing_capture_*` benar-benar ada di database produksi, verifikasi kolomnya lewat query read-only sebelum memakainya. Snapshot lokal/CI saat ini tidak memuat tabel tersebut, jadi jangan mengandalkannya tanpa konfirmasi.

### 6. Master data saat offline

- Cache supplier/produk/lokasi/unit yang sering dipakai.
- Pencarian lokal; jika tidak ditemukan, buat kandidat baru dengan status `pending_master`.
- Batch/purchase boleh mereferensikan kandidat tersebut dengan `clientRef`.
- Saat online:
  - Buat master-data request (model yang sudah ada) atau langsung master sesuai keputusan.
  - Setelah disetujui, server mengembalikan mapping `clientRef -> masterId`.
  - Client mengganti referensi dan menandai record selesai.
- Jangan finalisasi purchase yang masih memiliki `pending_master` kecuali kebijakan bisnis mengizinkan.

### 7. Keamanan dan operasi

- Sesi offline: batasi durasi akses tanpa login ulang; pertimbangkan PIN/biometric di perangkat.
- Jangan menyimpan password; token/session tetap mengikuti aturan yang ada.
- Foto dan data pembelian di IndexedDB dapat dibaca jika perangkat dikuasai; pertimbangkan enkripsi lokal untuk data sensitif.
- Endpoint sync memakai auth, CSRF, rate limit, dan validasi ukuran payload.
- Observability: metrik outbox pending, retry, konflik, upload gagal; log `requestId`.

## Tahapan implementasi

1. **PWA shell + local draft + photo capture** — belum sync; uji di HP offline.
2. **Outbox + sync movement/foto** — idempotensi, retry, status UI.
3. **Offline purchase/item + master data request** — mapping `clientRef`, conflict UI.
4. **Finalisasi offline** — hanya setelah keputusan bisnis; validasi server dan audit.
5. **Hardening** — enkripsi lokal, limit storage, cleanup foto, browser/device matrix.

## Test yang wajib ada

- Retry mutasi yang sama tidak membuat duplikat.
- Dua device mengedit entity yang sama → konflik terdeteksi, tidak ada overwrite diam-diam.
- Upload foto terputus di tengah → retry melanjutkan, tidak ada file/row yatim.
- Offline → online → refresh aplikasi: draft dan foto tetap ada.
- Foto tidak dapat diakses tanpa sesi yang berhak.
- Finalisasi offline dengan foto/ukuran tidak lengkap ditolak server.
- Master data pending tidak bisa dipakai untuk finalisasi (atau sesuai keputusan).
