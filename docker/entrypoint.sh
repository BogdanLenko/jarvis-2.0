#!/usr/bin/env bash
set -euo pipefail

MODE="${1:-bot}"
DB_PATH="${DATABASE_PATH:-/data/db/jarvis.db}"
WS_DIR="${WORKSPACES_DIR:-/data/workspaces}"
OC_ROOT="/data/opencode"
OC_CONFIG_DIR="${OC_ROOT}/xdg-config/opencode"
OC_CONFIG_FILE="${OPENCODE_CONFIG_PATH:-${OC_CONFIG_DIR}/opencode.json}"
OC_URL="${OPEN_CODE_BASE_URL:-http://opencode:4096}"
AGY_HOME="/data/antigravity/home"
SANDBOX_DIR="${SANDBOX_DIR:-/data/sandbox}"

init_common_dirs() {
  mkdir -p "$WS_DIR" "$AGY_HOME" \
    "${OC_ROOT}/home" "$OC_CONFIG_DIR" \
    "${OC_ROOT}/xdg-data" "${OC_ROOT}/xdg-cache" "${OC_ROOT}/tmp"
  chmod 700 "$WS_DIR" "$AGY_HOME" "$OC_ROOT" "${OC_ROOT}/home" "$OC_CONFIG_DIR" \
    "${OC_ROOT}/xdg-data" "${OC_ROOT}/xdg-cache" "${OC_ROOT}/tmp" || true
  if [ ! -f "$OC_CONFIG_FILE" ]; then
    mkdir -p "$(dirname "$OC_CONFIG_FILE")"
    cat > "$OC_CONFIG_FILE" <<'EOF'
{
  "compaction": {
    "auto": true,
    "keep": { "tokens": 16000 }
  }
}
EOF
    chmod 600 "$OC_CONFIG_FILE" || true
  fi
}

init_sandbox() {
  mkdir -p "${SANDBOX_DIR}/uv-cache" "${SANDBOX_DIR}/pip-cache" \
    "${SANDBOX_DIR}/bun-cache" "${SANDBOX_DIR}/python"
  chmod 700 "$SANDBOX_DIR" || true
  if [ ! -x "${SANDBOX_DIR}/venv/bin/python" ] && command -v uv >/dev/null 2>&1; then
    echo "[opencode] Initializing persistent sandbox venv at ${SANDBOX_DIR}/venv..."
    uv venv --system-site-packages "${SANDBOX_DIR}/venv" || echo "[opencode] Warning: failed to init sandbox venv"
  fi
}

run_migrations() {
  if [ ! -f "$DB_PATH" ]; then
    echo "[jarvis] Initializing database at ${DB_PATH}..."
    sqlite3 "$DB_PATH" < /app/migrations/001_initial.sql
    chmod 600 "$DB_PATH" || true
    echo "[jarvis] Applied 001_initial.sql"
    return
  fi
  local version
  version="$(sqlite3 "$DB_PATH" 'PRAGMA user_version;' 2>/dev/null || echo 0)"
  version="${version:-0}"
  if [ "$version" -lt 1 ]; then
    echo "[jarvis] Migrating database (user_version=${version} -> 1)..."
    sqlite3 "$DB_PATH" < /app/migrations/001_initial.sql
    echo "[jarvis] Applied 001_initial.sql"
  else
    echo "[jarvis] Database schema up to date (user_version=${version})"
  fi
}

wait_for_opencode() {
  local tries=0
  local max_tries=30
  local last_err=""
  echo "[jarvis] Waiting for OpenCode at ${OC_URL}..."
  while [ "$tries" -lt "$max_tries" ]; do
    if curl -fsS --max-time 2 "${OC_URL}/global/health" >/dev/null 2>&1 \
      || last_err="$(curl -sS --max-time 2 -o /dev/null "$OC_URL" 2>&1)"; then
      echo "[jarvis] OpenCode is reachable."
      return 0
    fi
    tries=$((tries + 1))
    if [ $((tries % 5)) -eq 0 ]; then
      echo "[jarvis] Still waiting for OpenCode (${tries}/${max_tries}): ${last_err:-unreachable}"
    fi
    sleep 1
  done
  echo "[jarvis] Warning: OpenCode did not respond within ${max_tries}s (${last_err:-unreachable}); starting bot anyway."
}

case "$MODE" in
  opencode)
    init_common_dirs
    init_sandbox
    unset OPENCODE_DB || true
    export HOME="${OC_ROOT}/home"
    export XDG_CONFIG_HOME="${OC_ROOT}/xdg-config"
    export XDG_DATA_HOME="${OC_ROOT}/xdg-data"
    export XDG_CACHE_HOME="${OC_ROOT}/xdg-cache"
    export TMPDIR="${OC_ROOT}/tmp"
    export OPENCODE_DISABLE_AUTOUPDATE=1
    echo "[opencode] Starting OpenCode server on 0.0.0.0:4096 (config: ${OC_CONFIG_FILE})..."
    exec opencode serve --hostname 0.0.0.0 --port 4096
    ;;
  bot)
    mkdir -p "$(dirname "$DB_PATH")"
    init_common_dirs
    init_sandbox
    run_migrations
    if [ "${AGENT_BACKEND:-opencode}" = "opencode" ]; then
      wait_for_opencode
    else
      if command -v agy >/dev/null 2>&1 && HOME="$AGY_HOME" agy login --status >/dev/null 2>&1; then
        echo "[jarvis] Antigravity CLI authenticated."
      else
        echo "[jarvis] Antigravity CLI is not signed in yet. Run: docker compose exec -it jarvis agy login --no-browser"
      fi
    fi
    exec bun run /app/dist/main.js
    ;;
  *)
    exec "$@"
    ;;
esac
