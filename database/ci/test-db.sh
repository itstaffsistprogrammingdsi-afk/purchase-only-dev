#!/usr/bin/env bash
# Start the local PostgreSQL container used by the test suite and rebuild
# purchase_test from the CI schema + seed.
#
# Usage: database/ci/test-db.sh [up|reset|down|status]

set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$ROOT_DIR"

if [[ -f .env.test ]]; then
  set -a
  # shellcheck disable=SC1091
  source .env.test
  set +a
fi

CONTAINER="${PURCHASE_DB_CONTAINER:-purchase-only-dev-db}"
DB_HOST="${DB_HOST:-127.0.0.1}"
DB_PORT="${DB_PORT:-5433}"
DB_USER="${DB_USER:-purchase_app}"
DB_PASSWORD="${DB_PASSWORD:-purchase_local_dev}"
DB_DATABASE="${DB_DATABASE:-purchase_test}"
VOLUME="${PURCHASE_DB_VOLUME:-purchase-only-dev-data}"

if [[ "$DB_DATABASE" != "purchase_test" ]]; then
  printf 'error: test-db hanya untuk purchase_test, bukan %s\n' "$DB_DATABASE" >&2
  exit 1
fi

container_exists() {
  docker inspect "$CONTAINER" >/dev/null 2>&1
}

container_running() {
  [[ "$(docker inspect -f '{{.State.Running}}' "$CONTAINER" 2>/dev/null || true)" == "true" ]]
}

wait_for_db() {
  local attempt
  for attempt in {1..40}; do
    if docker exec "$CONTAINER" pg_isready -U "$DB_USER" -d postgres >/dev/null 2>&1; then
      return 0
    fi
    sleep 0.5
  done

  docker logs --tail 20 "$CONTAINER" >&2 || true
  printf 'error: PostgreSQL test tidak siap\n' >&2
  exit 1
}

start_container() {
  if container_running; then
    return 0
  fi

  if container_exists; then
    printf '==> Menjalankan container %s ...\n' "$CONTAINER"
    docker start "$CONTAINER" >/dev/null
  else
    printf '==> Membuat container %s ...\n' "$CONTAINER"
    docker run -d \
      --name "$CONTAINER" \
      -e "POSTGRES_USER=$DB_USER" \
      -e "POSTGRES_PASSWORD=$DB_PASSWORD" \
      -e "POSTGRES_DB=purchase_dev" \
      -p "127.0.0.1:${DB_PORT}:5432" \
      -v "${VOLUME}:/var/lib/postgresql" \
      postgres:18 >/dev/null
  fi

  wait_for_db
}

up() {
  start_container
  database/ci/bootstrap.sh
}

down() {
  if container_running; then
    printf '==> Menghentikan container %s ...\n' "$CONTAINER"
    docker stop "$CONTAINER" >/dev/null
  else
    printf 'Container %s tidak berjalan.\n' "$CONTAINER"
  fi
}

status() {
  if container_running; then
    printf 'Container %s berjalan di 127.0.0.1:%s.\n' "$CONTAINER" "$DB_PORT"
  else
    printf 'Container %s tidak berjalan.\n' "$CONTAINER"
  fi
}

case "${1:-up}" in
  up | reset) up ;;
  down) down ;;
  status) status ;;
  -h | --help | help)
    printf 'Usage: %s [up|reset|down|status]\n' "$0"
    ;;
  *)
    printf 'Perintah tidak dikenal: %s\n' "$1" >&2
    exit 1
    ;;
esac
