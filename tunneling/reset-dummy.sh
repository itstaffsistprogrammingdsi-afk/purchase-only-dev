#!/usr/bin/env bash
# Reset local `purchase_dummy` from the CI schema and seed.
#
# The result is synthetic/minimal data, safe to commit or throw away. It does
# not read production and does not touch purchase_dev or purchase_real.

set -euo pipefail

source "$(dirname "${BASH_SOURCE[0]}")/lib/common.sh"

ASSUME_YES=false

usage() {
  cat <<'EOF'
Usage: ./tunneling/reset-dummy.sh [--yes]

  --yes  jangan minta konfirmasi sebelum mengganti purchase_dummy
EOF
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    -y | --yes) ASSUME_YES=true ;;
    -h | --help) usage; exit 0 ;;
    *) usage; exit 1 ;;
  esac
  shift
done

assert_local_db
require_cmd psql
assert_local_server

SCHEMA_FILE="$PROJECT_DIR/database/ci/schema.sql"
SEED_FILE="$PROJECT_DIR/database/ci/seed.sql"
[[ -f "$SCHEMA_FILE" ]] || die "File tidak ditemukan: $SCHEMA_FILE"
[[ -f "$SEED_FILE" ]] || die "File tidak ditemukan: $SEED_FILE"

if [[ "$ASSUME_YES" != true ]]; then
  printf 'Database lokal purchase_dummy akan dihapus dan dibuat ulang. Lanjut? [y/N] '
  read -r answer || answer=""
  [[ "$answer" == [yY] ]] || die "Dibatalkan."
fi

info "Membuat ulang database lokal purchase_dummy ..."
local_admin_psql -c "DROP DATABASE IF EXISTS purchase_dummy WITH (FORCE);"
local_admin_psql -c "CREATE DATABASE purchase_dummy;"

info "Memuat schema CI ..."
local_psql purchase_dummy -f "$SCHEMA_FILE" >/dev/null

info "Memuat seed CI ..."
local_psql purchase_dummy -f "$SEED_FILE" >/dev/null

info "Menandai migration Purchase-owned sebagai selesai ..."
local_psql purchase_dummy <<'SQL' >/dev/null
INSERT INTO adonis_schema (name, batch)
SELECT candidate.name, 1
FROM (
  VALUES
    ('database/migrations/1783700000000_create_purchase_master_data_requests'),
    ('database/migrations/1783700000001_create_purchase_reconciliation_tables'),
    ('database/migrations/1783700000002_create_purchase_audit_events'),
    ('database/migrations/1783700000003_create_supplier_purchase_items'),
    ('database/migrations/1796948600000_add_countries_to_purchase_batches')
) AS candidate(name)
WHERE NOT EXISTS (
  SELECT 1 FROM adonis_schema existing WHERE existing.name = candidate.name
);
SQL

info "Verifikasi purchase_dummy:"
local_psql purchase_dummy -Atc "
  select
    current_database(),
    (select count(*) from information_schema.tables where table_schema = 'public'),
    (select count(*) from users),
    (select count(*) from purchases),
    (select count(*) from purchase_batches),
    (select count(*) from purchase_details);
"

info "Aktifkan mode dummy dengan: ./tunneling/use.sh dummy"
