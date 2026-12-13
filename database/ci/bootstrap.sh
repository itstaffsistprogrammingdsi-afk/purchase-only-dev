#!/usr/bin/env bash
# Rebuild the dedicated test database from the CI schema and seed.
#
# This script is destructive and refuses to touch anything except purchase_test.
# It is used by `npm run test:db:up` and mirrors the bootstrap step in CI.

set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$ROOT_DIR"

if [[ -z "${DB_DATABASE:-}" && -f .env.test ]]; then
  set -a
  # shellcheck disable=SC1091
  source .env.test
  set +a
fi

DB_HOST="${DB_HOST:-127.0.0.1}"
DB_PORT="${DB_PORT:-5433}"
DB_USER="${DB_USER:-purchase_app}"
DB_PASSWORD="${DB_PASSWORD:-purchase_local_dev}"
DB_DATABASE="${DB_DATABASE:-purchase_test}"
DB_ADMIN_DATABASE="${DB_ADMIN_DATABASE:-postgres}"

if [[ "$DB_DATABASE" != "purchase_test" ]]; then
  printf 'error: bootstrap hanya boleh untuk purchase_test, bukan %s\n' "$DB_DATABASE" >&2
  exit 1
fi

if [[ ! "$DB_DATABASE" =~ ^[a-zA-Z0-9_]+$ ]]; then
  printf 'error: nama database tidak valid: %s\n' "$DB_DATABASE" >&2
  exit 1
fi

if ! command -v psql >/dev/null 2>&1; then
  printf 'error: psql tidak ditemukan\n' >&2
  exit 1
fi

export PGPASSWORD="$DB_PASSWORD"
PSQL=(psql -h "$DB_HOST" -p "$DB_PORT" -U "$DB_USER" -v ON_ERROR_STOP=1)

printf '==> Rebuild %s di %s:%s ...\n' "$DB_DATABASE" "$DB_HOST" "$DB_PORT"
"${PSQL[@]}" -d "$DB_ADMIN_DATABASE" \
  -c "DROP DATABASE IF EXISTS \"$DB_DATABASE\" WITH (FORCE);" \
  -c "CREATE DATABASE \"$DB_DATABASE\";"

printf '==> Muat schema CI ...\n'
"${PSQL[@]}" -d "$DB_DATABASE" -q -f database/ci/schema.sql

printf '==> Muat seed CI ...\n'
"${PSQL[@]}" -d "$DB_DATABASE" -q -f database/ci/seed.sql

printf '==> %s siap dipakai test.\n' "$DB_DATABASE"
