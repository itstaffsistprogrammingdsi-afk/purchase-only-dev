# Deploy Debug Sumopod

Instance debug untuk pengujian HTTPS, PWA, dan alur lapangan. **Bukan production** dan memakai database seed CI, bukan data `dsi_purchase`.

## URL

- Aplikasi: `https://purchase-only.103-42-244-197.sslip.io`
- PWA lapangan: `https://purchase-only.103-42-244-197.sslip.io/purchasing/offline`
- Login debug: username `ci-superadmin`; password tersimpan root-only di `/root/.purchase-only-debug-password` pada server.

Ambil password lewat SSH:

```bash
ssh sumopod 'cat /root/.purchase-only-debug-password'
```

## Komponen server

| Komponen    | Lokasi                                                        |
| ----------- | ------------------------------------------------------------- |
| Source      | `/var/www/purchase-only`                                      |
| Build       | `/var/www/purchase-only/build`                                |
| Service     | `purchase-only.service`                                       |
| Environment | `/etc/purchase-only/app.env` (root-only)                      |
| Upload      | `/var/www/purchase-only/storage/uploads`                      |
| Database    | `purchase_only` di PostgreSQL lokal `127.0.0.1:5432`          |
| Nginx       | `/etc/nginx/sites-available/purchase-only`                    |
| Sertifikat  | `/etc/letsencrypt/live/purchase-only.103-42-244-197.sslip.io` |
| Log         | `journalctl -u purchase-only.service`                         |

Aplikasi berjalan sebagai user `purchaseonly`, listen di `127.0.0.1:3336`. Nginx mem-proxy HTTPS ke port tersebut. Aplikasi legacy `dsi-purchase-web.service` dan database `dsi_purchase` tidak diubah.

## Update kode

Dari mesin development yang punya SSH alias `sumopod`:

```bash
rsync -az \
  --exclude '.git' --exclude 'node_modules' --exclude 'build' \
  --exclude '.adonisjs' --exclude 'storage' --exclude 'tmp' \
  --exclude 'public/assets' --exclude 'public/uploads' \
  --exclude 'tunneling/backups' --exclude '.env' --exclude '.env.*' \
  --exclude '*.log' \
  ./ sumopod:/var/www/purchase-only/

ssh sumopod '
  set -e
  cd /var/www/purchase-only
  chown -R purchaseonly:purchaseonly .
  runuser -u purchaseonly -- env HOME=/var/www/purchase-only npm ci --no-audit --no-fund
  set -a; . /etc/purchase-only/app.env; set +a
  runuser -u purchaseonly --preserve-environment -- env HOME=/var/www/purchase-only node ace codegen
  runuser -u purchaseonly --preserve-environment -- env HOME=/var/www/purchase-only npm run build
  systemctl restart purchase-only.service
  sleep 3
  curl -fsS -o /dev/null http://127.0.0.1:3336/login
'
```

Jangan menyalin `.env` lokal ke server. Environment production ada di `/etc/purchase-only/app.env`.

## Database

Database debug dibuat dari:

```bash
psql ... -f database/ci/schema.sql
psql ... -f database/ci/seed.sql
```

Seed hanya berisi satu supplier, satu produk, satu batch, dan satu user. Ini cukup untuk debugging UI/PWA, tetapi bukan data produksi. Jangan menjalankan `migration:fresh` atau memuat ulang seed tanpa persetujuan karena akan menimpa data debug.

## Pemeriksaan cepat

```bash
ssh sumopod 'systemctl is-active purchase-only.service'
ssh sumopod 'journalctl -u purchase-only.service -n 50 --no-pager'
curl -I https://purchase-only.103-42-244-197.sslip.io/login
```

Sertifikat diperbarui otomatis oleh `certbot.timer`. Certificate saat deploy berlaku sampai 13 Maret 2027.

## Catatan keamanan

- URL diberi header `X-Robots-Tag: noindex, nofollow`.
- PostgreSQL hanya listen di `127.0.0.1`.
- `app.env` dan password debug hanya dapat dibaca root.
- Ini instance debug; jangan menyimpan data pelanggan nyata atau memakai kredensial production di sini.
