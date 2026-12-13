#!/usr/bin/env bash
# Shared helpers for the tunneling scripts. Never stores production credentials.

set -euo pipefail

TUNNEL_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
PROJECT_DIR="$(cd "$TUNNEL_DIR/.." && pwd)"
ENV_FILE="${ENV_FILE:-$PROJECT_DIR/.env}"

SSH_HOST="${TUNNEL_SSH_HOST:-diserver}"
PROD_DB="${TUNNEL_PROD_DB:-dsi_purchase}"
PROD_USER="${TUNNEL_PROD_USER:-purchase_readonly}"
DUMP_USER="${TUNNEL_DUMP_USER:-postgres}"
LOCAL_PORT="${TUNNEL_LOCAL_PORT:-55432}"
REMOTE_PORT="${TUNNEL_REMOTE_PORT:-5432}"

DUMP_DIR="$TUNNEL_DIR/dumps"
RUN_DIR="$TUNNEL_DIR/run"
BACKUP_DIR="$TUNNEL_DIR/backups"

info() { printf '==> %s\n' "$*"; }
warn() { printf 'warning: %s\n' "$*" >&2; }
die() { printf 'error: %s\n' "$*" >&2; exit 1; }

require_cmd() {
  command -v "$1" >/dev/null 2>&1 || die "command '$1' tidak ditemukan"
}

env_value() {
  local key="$1"
  local file="${2:-$ENV_FILE}"
  local line value

  [[ -f "$file" ]] || return 1
  line="$(grep -m1 -E "^${key}=" "$file" || true)"
  [[ -n "$line" ]] || return 1

  value="${line#*=}"
  value="${value%$'\r'}"
  value="${value#\"}"
  value="${value%\"}"
  value="${value#\'}"
  value="${value%\'}"
  printf '%s' "$value"
}

local_db_host() { env_value DB_HOST; }
local_db_port() { env_value DB_PORT; }
local_db_user() { env_value DB_USER; }

assert_local_db() {
  case "$(local_db_host)" in
    127.0.0.1 | localhost | ::1) ;;
    *) die "DB_HOST bukan database lokal. Script ini menolak menyentuh host lain." ;;
  esac

  if [[ "$(local_db_port)" == "$LOCAL_PORT" ]]; then
    die "DB_PORT $LOCAL_PORT adalah port tunnel SSH, bukan database lokal langsung."
  fi
}

# Verify that the server on DB_HOST:DB_PORT really is the local instance.
# Docker maps host 5433 to container 5432, so server port 5432 alone is fine
# when a local container publishes the port. A SSH tunnel has no such mapping.
assert_local_server() {
  local server_port mapped db_port
  db_port="$(local_db_port)"
  server_port="$(local_admin_psql -Atc "select current_setting('port')" 2>/dev/null || true)"

  if [[ -z "$server_port" ]]; then
    die "Tidak bisa memverifikasi server database lokal. Periksa koneksi .env."
  fi

  if command -v docker >/dev/null 2>&1; then
    mapped="$(docker ps --format '{{.Ports}}' 2>/dev/null | grep -E ":${db_port}->5432/tcp" | head -1 || true)"
    if [[ -n "$mapped" ]]; then
      return 0
    fi
  fi

  if [[ "$server_port" == "$db_port" ]]; then
    return 0
  fi

  die "Server database bukan instance lokal yang diharapkan (port server $server_port, DB_PORT $db_port)."
}

# Run psql against a local database using credentials from .env.
local_psql() {
  local db="$1"
  shift
  local host port user password

  host="$(local_db_host)"
  port="$(local_db_port)"
  user="$(local_db_user)"
  password="$(env_value DB_PASSWORD || true)"

  PGPASSWORD="$password" psql \
    -h "$host" -p "$port" -U "$user" -d "$db" \
    -v ON_ERROR_STOP=1 "$@"
}

# Run psql against the maintenance database (used to create/drop databases).
local_admin_psql() {
  local_psql postgres "$@"
}

local_db_exists() {
  local name="$1"
  local count
  count="$(local_admin_psql -Atc "select count(*) from pg_database where datname = '$name'")"
  [[ "$count" == "1" ]]
}
