#!/usr/bin/env bash
# SSH tunnel to the Purchase database server.
#
#   up      start the tunnel on 127.0.0.1:$TUNNEL_LOCAL_PORT
#   down    stop the tunnel
#   status  show tunnel state
#   psql    interactive psql on production as a read-only role
#   query   run a read-only SQL query on production
#
# The tunnel is for inspection only. Application development must use a local
# copy (see pull-real.sh), never this tunnel.

set -euo pipefail

source "$(dirname "${BASH_SOURCE[0]}")/lib/common.sh"

PID_FILE="$RUN_DIR/tunnel-$LOCAL_PORT.pid"
LOG_FILE="$RUN_DIR/tunnel-$LOCAL_PORT.log"

pid_alive() {
  [[ -f "$PID_FILE" ]] || return 1
  local pid
  pid="$(cat "$PID_FILE" 2>/dev/null || true)"
  [[ -n "$pid" ]] && kill -0 "$pid" 2>/dev/null
}

port_open() {
  (exec 3<>"/dev/tcp/127.0.0.1/$LOCAL_PORT") 2>/dev/null
}

assert_readonly_user() {
  if [[ "$PROD_USER" == "postgres" && "${TUNNEL_ALLOW_SUPERUSER:-}" != "1" ]]; then
    die "Menolak memakai superuser postgres. Set TUNNEL_PROD_USER ke role read-only, atau TUNNEL_ALLOW_SUPERUSER=1 bila benar-benar diperlukan."
  fi
}

remote_readonly_psql() {
  local sql="${1:-}"
  assert_readonly_user
  if [[ -n "$sql" ]]; then
    printf '%s\n' "$sql" | ssh "$SSH_HOST" \
      "PGOPTIONS='-c default_transaction_read_only=on' psql -h localhost -U '$PROD_USER' -d '$PROD_DB' -v ON_ERROR_STOP=1 -P pager=off -f -"
  else
    exec ssh -t "$SSH_HOST" \
      "PGOPTIONS='-c default_transaction_read_only=on' psql -h localhost -U '$PROD_USER' -d '$PROD_DB'"
  fi
}

up() {
  require_cmd ssh
  mkdir -p "$RUN_DIR"

  if pid_alive && port_open; then
    info "Tunnel sudah jalan di 127.0.0.1:$LOCAL_PORT (pid $(cat "$PID_FILE"))."
    return 0
  fi

  if port_open; then
    die "Port 127.0.0.1:$LOCAL_PORT sudah dipakai proses lain. Set TUNNEL_LOCAL_PORT ke port lain."
  fi

  rm -f "$PID_FILE"
  info "Membuka tunnel $SSH_HOST:127.0.0.1:$REMOTE_PORT -> 127.0.0.1:$LOCAL_PORT ..."

  nohup ssh -N \
    -o ExitOnForwardFailure=yes \
    -o ServerAliveInterval=30 \
    -o ServerAliveCountMax=3 \
    -L "127.0.0.1:${LOCAL_PORT}:127.0.0.1:${REMOTE_PORT}" \
    "$SSH_HOST" >"$LOG_FILE" 2>&1 &
  local ssh_pid=$!
  echo "$ssh_pid" >"$PID_FILE"

  local attempt
  for attempt in {1..20}; do
    if port_open; then
      info "Tunnel aktif. Produksi hanya bisa diakses lewat 127.0.0.1:$LOCAL_PORT."
      return 0
    fi
    if ! kill -0 "$ssh_pid" 2>/dev/null; then
      rm -f "$PID_FILE"
      tail -n 20 "$LOG_FILE" >&2 || true
      die "SSH tunnel gagal dibuka."
    fi
    sleep 0.5
  done

  kill "$ssh_pid" 2>/dev/null || true
  rm -f "$PID_FILE"
  die "Timeout menunggu tunnel. Cek log: $LOG_FILE"
}

down() {
  if [[ -f "$PID_FILE" ]]; then
    local pid
    pid="$(cat "$PID_FILE")"
    if kill -0 "$pid" 2>/dev/null; then
      kill "$pid"
      local attempt
      for attempt in {1..20}; do
        kill -0 "$pid" 2>/dev/null || break
        sleep 0.25
      done
      kill -9 "$pid" 2>/dev/null || true
    fi
    rm -f "$PID_FILE"
    info "Tunnel dihentikan."
  else
    info "Tidak ada tunnel yang berjalan."
  fi
}

status() {
  if pid_alive; then
    if port_open; then
      info "Tunnel jalan di 127.0.0.1:$LOCAL_PORT (pid $(cat "$PID_FILE"))."
      info "Target: $SSH_HOST:127.0.0.1:$REMOTE_PORT, database $PROD_DB."
    else
      warn "Proses SSH hidup (pid $(cat "$PID_FILE")) tetapi port $LOCAL_PORT tidak listen."
      warn "Cek log: $LOG_FILE"
    fi
  else
    [[ -f "$PID_FILE" ]] && rm -f "$PID_FILE"
    info "Tunnel tidak jalan."
  fi
}

usage() {
  cat <<'EOF'
Usage: ./tunneling/tunnel.sh <command>

Commands:
  up             buka SSH tunnel di 127.0.0.1:55432
  down           tutup tunnel
  status         cek status tunnel
  psql           psql interaktif ke produksi sebagai role read-only
  query "<sql>"  jalankan query read-only ke produksi

Environment:
  TUNNEL_SSH_HOST     default: diserver
  TUNNEL_PROD_DB      default: dsi_purchase
  TUNNEL_PROD_USER    default: purchase_readonly (memakai ~/.pgpass di server)
  TUNNEL_LOCAL_PORT   default: 55432
  TUNNEL_REMOTE_PORT  default: 5432
EOF
}

command="${1:-}"
shift || true

case "$command" in
  up) up ;;
  down) down ;;
  status | st) status ;;
  psql) remote_readonly_psql "" ;;
  query | q)
    [[ $# -gt 0 ]] || die "query membutuhkan SQL, contoh: ./tunneling/tunnel.sh query 'select 1'"
    remote_readonly_psql "$*"
    ;;
  -h | --help | help | "") usage ;;
  *) usage; exit 1 ;;
esac
