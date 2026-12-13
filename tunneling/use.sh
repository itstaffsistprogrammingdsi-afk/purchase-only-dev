#!/usr/bin/env bash
# Switch the app's .env to a local database mode.
#
#   dev    purchase_dev    existing development data
#   real   purchase_real   local copy of production (pull-real.sh)
#   dummy  purchase_dummy  minimal synthetic seed (reset-dummy.sh)
#   status show the active mode and row counts

set -euo pipefail

source "$(dirname "${BASH_SOURCE[0]}")/lib/common.sh"

usage() {
  cat <<'EOF'
Usage: ./tunneling/use.sh <dev|real|dummy|status>

Only changes DB_DATABASE in .env. Host, port, user, and password are kept.
The database must already exist locally.
EOF
}

mode="${1:-status}"

if [[ "$mode" == "-h" || "$mode" == "--help" || "$mode" == "help" ]]; then
  usage
  exit 0
fi

if [[ "$mode" == "status" ]]; then
  current="$(env_value DB_DATABASE || true)"
  info "Mode aktif: ${current:-tidak diketahui}"
  for db in purchase_dev purchase_real purchase_dummy; do
    if local_db_exists "$db"; then
      printf '  %-16s ' "$db"
      local_psql "$db" -Atc \
        "select 'purchases=' || (select count(*) from purchases) ||
                ' details=' || (select count(*) from purchase_details) ||
                ' users=' || (select count(*) from users);"
    else
      printf '  %-16s belum dibuat\n' "$db"
    fi
  done
  exit 0
fi

case "$mode" in
  dev) db="purchase_dev" ;;
  real) db="purchase_real" ;;
  dummy) db="purchase_dummy" ;;
  *) usage; exit 1 ;;
esac

[[ -f "$ENV_FILE" ]] || die ".env tidak ditemukan di $ENV_FILE"
assert_local_db
if [[ "$(env_value NODE_ENV || true)" == "production" ]]; then
  die "NODE_ENV=production. Menolak mengganti database development."
fi

require_cmd psql
assert_local_server

local_db_exists "$db" || die "Database $db belum ada. Jalankan pull-real.sh atau reset-dummy.sh dulu."

current="$(env_value DB_DATABASE || true)"
if [[ "$current" == "$db" ]]; then
  info "Sudah memakai $db."
  exit 0
fi

mkdir -p "$BACKUP_DIR"
backup="$BACKUP_DIR/.env.$(date +%Y%m%d-%H%M%S)-$$"
install -m 600 "$ENV_FILE" "$backup"

sed -i "s/^DB_DATABASE=.*/DB_DATABASE=${db}/" "$ENV_FILE"

info "DB_DATABASE: ${current:-?} -> $db"
info "Backup .env: $backup"
info "Restart dev server agar koneksi baru dipakai: npm run dev"
