# Tunneling & data lokal

Folder ini menyiapkan tiga cara menjalankan aplikasi Purchase di lokal:

| Mode    | Database lokal   | Sumber data                      | Perintah                                                     |
| ------- | ---------------- | -------------------------------- | ------------------------------------------------------------ |
| `dev`   | `purchase_dev`   | data development yang sudah ada  | `./tunneling/use.sh dev`                                     |
| `real`  | `purchase_real`  | dump read-only database produksi | `./tunneling/pull-real.sh` lalu `./tunneling/use.sh real`    |
| `dummy` | `purchase_dummy` | schema + seed CI (sintetis)      | `./tunneling/reset-dummy.sh` lalu `./tunneling/use.sh dummy` |

Aplikasi **tidak pernah** diarahkan langsung ke database produksi. Tunnel hanya
untuk inspeksi manual. Data produksi yang dipakai aplikasi selalu berupa salinan
lokal di `purchase_real`.

## Sumber database

| Lingkungan | Lokasi                                                               | Database                        | User                    |
| ---------- | -------------------------------------------------------------------- | ------------------------------- | ----------------------- |
| Produksi   | `diserver` (`116.254.112.196:22022`), PostgreSQL 18 `127.0.0.1:5432` | `dsi_purchase` (~251 MB)        | `dsi_purchase_user`     |
| Dev server | host yang sama                                                       | `dsi_purchase_test1`            | `dsi_purchase_dev_user` |
| Lokal      | Docker `purchase-only-dev-db`, `127.0.0.1:5433`                      | `purchase_dev`, `purchase_test` | dari `.env`             |

Aplikasi produksi ada di `/home/dsiserver/dsi-purchase` pada server tersebut.
Dump diambil sebagai user `postgres` memakai `~/.pgpass` server, sehingga
password produksi tidak disimpan di laptop.

## Prasyarat

- SSH alias `diserver` sudah bisa dipakai (`ssh diserver`), atau set
  `TUNNEL_SSH_HOST`.
- `psql`, `pg_dump`, dan `pg_restore` versi 18 tersedia lokal.
- Container PostgreSQL lokal berjalan dan `.env` berisi kredensial lokal.
- Di server, `~/.pgpass` berisi akses `localhost:5432:*:postgres:...` dengan
  permission `600`.

## Mode real (data produksi)

```bash
cd /var/www/purchase-only-dev
./tunneling/pull-real.sh          # minta konfirmasi sebelum mengganti purchase_real
./tunneling/use.sh real
npm run dev                       # restart bila server dev sedang berjalan
```

Yang dilakukan `pull-real.sh`:

1. `pg_dump` read-only dari `diserver:dsi_purchase` lewat SSH.
2. Menyimpan dump di `tunneling/dumps/` (di-ignore git).
3. Menghapus dan membuat ulang database lokal `purchase_real`.
4. Restore dump, lalu menjalankan migration Purchase-owned yang belum ada di
   database produksi.
5. Menampilkan jumlah tabel, purchase, detail, dan user.

Opsi:

```bash
./tunneling/pull-real.sh --yes             # tanpa konfirmasi
./tunneling/pull-real.sh --no-keep-dump    # hapus dump setelah restore
```

`TUNNEL_DUMP_USER` (default `postgres`) menentukan user `pg_dump` di server.
Ini terpisah dari `TUNNEL_PROD_USER` yang dipakai untuk inspeksi read-only.

Dump berisi data nyata (termasuk data user/supplier). Jangan di-commit, jangan
dibagikan, dan hapus bila sudah tidak dipakai.

## Mode dummy (tanpa data produksi)

```bash
./tunneling/reset-dummy.sh --yes
./tunneling/use.sh dummy
npm run dev
```

Database `purchase_dummy` dibuat dari `database/ci/schema.sql` dan
`database/ci/seed.sql`, lalu migration Purchase-owned ditandai selesai. Isinya
minimal: satu user, satu gudang, satu supplier, satu batch, dan satu purchase
(tanpa detail). Cocok untuk test bersih atau saat tidak boleh memakai data
produksi. Untuk data yang lebih lengkap, pakai `purchase_dev` atau `real`.

## Tunnel read-only

```bash
./tunneling/tunnel.sh up
./tunneling/tunnel.sh status
./tunneling/tunnel.sh query "select current_database(), count(*) from purchases"
./tunneling/tunnel.sh psql      # sesi interaktif, read-only
./tunneling/tunnel.sh down
```

Tunnel membuka `127.0.0.1:55432` ke PostgreSQL server. Untuk GUI seperti DBeaver,
gunakan role **read-only**, bukan `postgres`. Buat role tersebut sekali di server
sebagai superuser:

```sql
CREATE ROLE purchase_readonly LOGIN;
\password purchase_readonly

GRANT CONNECT ON DATABASE dsi_purchase TO purchase_readonly;
GRANT USAGE ON SCHEMA public TO purchase_readonly;
GRANT SELECT ON ALL TABLES IN SCHEMA public TO purchase_readonly;
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT SELECT ON TABLES TO purchase_readonly;
```

Simpan password role itu di `~/.pgpass` server. Script memakai
`TUNNEL_PROD_USER=purchase_readonly` secara default dan menolak `postgres`
kecuali `TUNNEL_ALLOW_SUPERUSER=1` di-set. Perintah `tunnel.sh` juga memasang
`default_transaction_read_only=on` sebagai lapisan tambahan.

Override bila perlu:

```bash
TUNNEL_SSH_HOST=diserver \
TUNNEL_PROD_DB=dsi_purchase \
TUNNEL_PROD_USER=purchase_readonly \
TUNNEL_LOCAL_PORT=55432 \
./tunneling/tunnel.sh up
```

## Mengganti mode

`use.sh` hanya mengubah baris `DB_DATABASE` di `.env`. Host, port, user, dan
password tetap. File `.env` lama dicadangkan ke `tunneling/backups/`.

```bash
./tunneling/use.sh status
./tunneling/use.sh dev
./tunneling/use.sh real
./tunneling/use.sh dummy
```

Script menolak berjalan bila `NODE_ENV=production`, `DB_HOST` bukan localhost,
`DB_PORT` sama dengan port tunnel (`55432`), atau server database di balik
koneksi bukan instance lokal. Container lokal yang mempublikasikan port
(misalnya `5433->5432`) tetap diterima.

## Troubleshooting

- **`no password supplied` / `password authentication failed`**: cek
  `~/.pgpass` di server dan permission `600`.
- **Port 55432 sudah dipakai**: set `TUNNEL_LOCAL_PORT` ke port lain.
- **`purchase_real` tidak bisa di-drop**: hentikan koneksi aplikasi/GUI ke
  database itu; script memakai `DROP DATABASE ... WITH (FORCE)`.
- **Migration gagal setelah restore**: schema produksi mungkin berubah. Jangan
  jalankan `migration:fresh`; periksa `docs/schema-baseline.md` dan tambahkan
  migration baru bila perlu.
- **Dump besar**: database produksi ~251 MB; sisakan ruang disk yang cukup di
  `tunneling/dumps/`.
