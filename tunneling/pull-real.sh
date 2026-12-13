#!/usr/bin/env bash
# Pull a read-only production dump and restore it into local `purchase_real`.
#
# Production is only read. The dump is stored under tunneling/dumps/ (ignored
# by git) and then applied to the local Docker PostgreSQL database.

set -euo pipefail

source "$(dirname "${BASH_SOURCE[0]}")/lib/common.sh"

ASSUME_YES=false
KEEP_DUMP=true

usage() {
  cat <<'EOF'
Usage: ./tunneling/pull-real.sh [--yes] [--no-keep-dump]

  --yes           jangan minta konfirmasi sebelum mengganti purchase_real
  --no-keep-dump  hapus file dump setelah restore berhasil

Environment:
  TUNNEL_SSH_HOST   default: diserver
  TUNNEL_PROD_DB    default: dsi_purchase
  TUNNEL_DUMP_USER  default: postgres (memakai ~/.pgpass di server)
EOF
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    -y | --yes) ASSUME_YES=true ;;
    --no-keep-dump) KEEP_DUMP=false ;;
    -h | --help) usage; exit 0 ;;
    *) usage; exit 1 ;;
  esac
  shift
done

assert_local_db
require_cmd ssh
require_cmd pg_restore
require_cmd psql
require_cmd node
assert_local_server

mkdir -p "$DUMP_DIR"
STAMP="$(date +%Y%m%d-%H%M%S)"
DUMP_FILE="$DUMP_DIR/${PROD_DB}-${STAMP}.dump"

cleanup_partial() {
  rm -f "$DUMP_FILE.partial"
}
trap cleanup_partial EXIT

info "Mengambil dump read-only dari $SSH_HOST:$PROD_DB ..."
ssh "$SSH_HOST" \
  "pg_dump -w -h localhost -U '$DUMP_USER' -d '$PROD_DB' --format=custom --compress=9 --no-owner --no-privileges --no-comments" \
  >"$DUMP_FILE.partial"

[[ -s "$DUMP_FILE.partial" ]] || die "Dump kosong; periksa akses SSH dan ~/.pgpass di server."
mv "$DUMP_FILE.partial" "$DUMP_FILE"
pg_restore -l "$DUMP_FILE" >/dev/null 2>&1 || die "File dump tidak valid: $DUMP_FILE"

info "Dump siap: $DUMP_FILE ($(du -h "$DUMP_FILE" | cut -f1))"

if [[ "$ASSUME_YES" != true ]]; then
  printf 'Database lokal purchase_real akan dihapus dan dibuat ulang. Lanjut? [y/N] '
  read -r answer || answer=""
  [[ "$answer" == [yY] ]] || die "Dibatalkan."
fi

info "Membuat ulang database lokal purchase_real ..."
local_admin_psql -c "DROP DATABASE IF EXISTS purchase_real WITH (FORCE);"
local_admin_psql -c "CREATE DATABASE purchase_real;"

info "Restore ke purchase_real ..."
PGPASSWORD="$(env_value DB_PASSWORD || true)" pg_restore \
  -h "$(local_db_host)" -p "$(local_db_port)" -U "$(local_db_user)" \
  -d purchase_real --no-owner --no-privileges --exit-on-error "$DUMP_FILE"

info "Menjalankan migration Purchase-owned pada purchase_real ..."
if ! (cd "$PROJECT_DIR" && DB_DATABASE=purchase_real node ace migration:run --force --no-schema-generate); then
  die "Restore berhasil tetapi migration gagal. Database purchase_real belum siap dipakai."
fi

info "Verifikasi purchase_real:"
local_psql purchase_real -Atc "
  select
    current_database(),
    (select count(*) from information_schema.tables where table_schema = 'public'),
    (select count(*) from purchases),
    (select count(*) from purchase_details),
    (select count(*) from users);
"

if [[ "$KEEP_DUMP" != true ]]; then
  rm -f "$DUMP_FILE"
  info "Dump dihapus (--no-keep-dump)."
else
  info "Dump disimpan di $DUMP_FILE. File ini berisi data produksi; jangan di-commit."
fi

info "Aktifkan mode real dengan: ./tunneling/use.sh real"
