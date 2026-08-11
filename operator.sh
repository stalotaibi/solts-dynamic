#!/usr/bin/env bash
# =============================================================================
# SOLTS Operator — unified start/stop/status/restart/logs
#
# Usage:
#   ./operator.sh start    — start bot + dashboard
#   ./operator.sh stop     — stop both
#   ./operator.sh restart  — stop then start
#   ./operator.sh status   — show running state + health
#   ./operator.sh logs     — tail bot log (Ctrl+C to exit)
#   ./operator.sh logs-dash — tail dashboard log
# =============================================================================
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ENV_FILE="$SCRIPT_DIR/.env"
BOT_DIR="$SCRIPT_DIR/bot"
DASHBOARD_DIR="$SCRIPT_DIR/dashboard"

BOT_PID_FILE="$BOT_DIR/bot.pid"
DASH_PID_FILE="$DASHBOARD_DIR/dashboard.pid"
BOT_LOG="$BOT_DIR/bot.log"
DASH_LOG="$DASHBOARD_DIR/dashboard.log"

RED='\033[0;31m'; GREEN='\033[0;32m'; YELLOW='\033[1;33m'; CYAN='\033[0;36m'; NC='\033[0m'
info()  { echo -e "${CYAN}[operator]${NC} $*"; }
ok()    { echo -e "${GREEN}[operator]${NC} $*"; }
warn()  { echo -e "${YELLOW}[operator]${NC} $*"; }
err()   { echo -e "${RED}[operator]${NC} $*" >&2; }

# --------------------------------------------------------------------------
# Load .env
# --------------------------------------------------------------------------
if [[ ! -f "$ENV_FILE" ]]; then
  err ".env not found. Run: cp .env.example .env && ./setup.sh"
  exit 1
fi
set -a
# shellcheck disable=SC1090
source "$ENV_FILE"
set +a

API_PORT="${API_PORT:-8080}"
DASHBOARD_PORT="${DASHBOARD_PORT:-3000}"

# --------------------------------------------------------------------------
# Detect whether systemd services exist
# --------------------------------------------------------------------------
USE_SYSTEMD=false
if command -v systemctl &>/dev/null && systemctl list-unit-files solts-bot.service &>/dev/null 2>&1; then
  USE_SYSTEMD=true
fi

# --------------------------------------------------------------------------
# Process helpers
# --------------------------------------------------------------------------
is_running() {
  local pid_file="$1"
  [[ -f "$pid_file" ]] && kill -0 "$(cat "$pid_file")" 2>/dev/null
}

stop_process() {
  local name="$1" pid_file="$2"
  if is_running "$pid_file"; then
    local pid
    pid=$(cat "$pid_file")
    info "Stopping $name (PID $pid)..."
    kill "$pid" 2>/dev/null || true
    # Wait up to 10s for graceful shutdown
    local i=0
    while kill -0 "$pid" 2>/dev/null && [[ $i -lt 20 ]]; do
      sleep 0.5; ((i++))
    done
    if kill -0 "$pid" 2>/dev/null; then
      warn "$name did not stop gracefully, sending SIGKILL..."
      kill -9 "$pid" 2>/dev/null || true
    fi
    rm -f "$pid_file"
    ok "$name stopped."
  else
    info "$name is not running."
    rm -f "$pid_file"
  fi
}

start_bot() {
  if is_running "$BOT_PID_FILE"; then
    warn "Bot is already running (PID $(cat "$BOT_PID_FILE"))"
    return
  fi
  info "Starting bot..."
  cd "$BOT_DIR"
  nohup npx tsx src/index.ts >> "$BOT_LOG" 2>&1 &
  echo $! > "$BOT_PID_FILE"
  ok "Bot started (PID $(cat "$BOT_PID_FILE")). Log: $BOT_LOG"
}

start_dashboard() {
  if is_running "$DASH_PID_FILE"; then
    warn "Dashboard is already running (PID $(cat "$DASH_PID_FILE"))"
    return
  fi
  # Check if port is already in use
  if lsof -i :"$DASHBOARD_PORT" -sTCP:LISTEN -t &>/dev/null; then
    local existing_pid
    existing_pid=$(lsof -i :"$DASHBOARD_PORT" -sTCP:LISTEN -t 2>/dev/null | head -1)
    warn "Port $DASHBOARD_PORT already in use by PID $existing_pid"
    echo "$existing_pid" > "$DASH_PID_FILE"
    return
  fi
  if [[ ! -d "$DASHBOARD_DIR/.next" ]]; then
    warn "Dashboard not built. Run: ./setup.sh"
    warn "Starting in dev mode instead..."
    cd "$DASHBOARD_DIR"
    nohup npm run dev >> "$DASH_LOG" 2>&1 &
    echo $! > "$DASH_PID_FILE"
    sleep 2
    if ! kill -0 $(cat "$DASH_PID_FILE") 2>/dev/null; then
      err "Dashboard (dev) failed to start. Check $DASH_LOG"
      rm -f "$DASH_PID_FILE"
      return
    fi
    ok "Dashboard (dev) started (PID $(cat "$DASH_PID_FILE"))"
    return
  fi
  info "Starting dashboard..."
  cd "$DASHBOARD_DIR"
  nohup npm run start >> "$DASH_LOG" 2>&1 &
  echo $! > "$DASH_PID_FILE"
  sleep 2
  if ! kill -0 $(cat "$DASH_PID_FILE") 2>/dev/null; then
    # The npm start parent may have exited; check if the port is now listening
    if lsof -i :"$DASHBOARD_PORT" -sTCP:LISTEN -t &>/dev/null; then
      local real_pid
      real_pid=$(lsof -i :"$DASHBOARD_PORT" -sTCP:LISTEN -t 2>/dev/null | head -1)
      echo "$real_pid" > "$DASH_PID_FILE"
      ok "Dashboard started (PID $real_pid). Log: $DASH_LOG"
    else
      err "Dashboard failed to start. Check $DASH_LOG"
      rm -f "$DASH_PID_FILE"
    fi
  else
    ok "Dashboard started (PID $(cat "$DASH_PID_FILE")). Log: $DASH_LOG"
  fi
}

# --------------------------------------------------------------------------
# Commands
# --------------------------------------------------------------------------
cmd_start() {
  if [[ "$USE_SYSTEMD" == true ]]; then
    info "Using systemd services..."
    sudo systemctl start solts-bot solts-dashboard
    ok "Services started via systemd."
    return
  fi
  start_bot
  start_dashboard
}

cmd_stop() {
  if [[ "$USE_SYSTEMD" == true ]]; then
    info "Using systemd services..."
    sudo systemctl stop solts-bot solts-dashboard 2>/dev/null || true
    ok "Services stopped via systemd."
    return
  fi
  stop_process "Dashboard" "$DASH_PID_FILE"
  stop_process "Bot" "$BOT_PID_FILE"
}

cmd_restart() {
  cmd_stop
  sleep 1
  cmd_start
}

cmd_status() {
  echo ""
  echo "=== SOLTS Status ==="
  echo ""

  # Bot process
  if is_running "$BOT_PID_FILE"; then
    ok "Bot       RUNNING  (PID $(cat "$BOT_PID_FILE"))"
  elif [[ "$USE_SYSTEMD" == true ]]; then
    systemctl is-active --quiet solts-bot && ok "Bot       RUNNING  (systemd)" || err "Bot       STOPPED"
  else
    err "Bot       STOPPED"
  fi

  # Dashboard process
  if is_running "$DASH_PID_FILE"; then
    ok "Dashboard RUNNING  (PID $(cat "$DASH_PID_FILE"))"
  elif [[ "$USE_SYSTEMD" == true ]]; then
    systemctl is-active --quiet solts-dashboard && ok "Dashboard RUNNING  (systemd)" || err "Dashboard STOPPED"
  else
    err "Dashboard STOPPED"
  fi

  echo ""

  # API health check
  echo -n "Bot API   http://localhost:$API_PORT/api/health  ... "
  if curl -sf --connect-timeout 3 "http://localhost:$API_PORT/api/health" > /dev/null 2>&1; then
    echo -e "${GREEN}OK${NC}"
  else
    echo -e "${RED}unreachable${NC}"
  fi

  # Dashboard health check
  echo -n "Dashboard http://localhost:$DASHBOARD_PORT           ... "
  if curl -sf --connect-timeout 3 "http://localhost:$DASHBOARD_PORT" > /dev/null 2>&1; then
    echo -e "${GREEN}OK${NC}"
  else
    echo -e "${RED}unreachable${NC}"
  fi

  # Nginx
  echo -n "Nginx     http://localhost:80                ... "
  if curl -sf --connect-timeout 3 "http://localhost:80" > /dev/null 2>&1; then
    echo -e "${GREEN}OK${NC}"
  else
    echo -e "${YELLOW}unreachable (optional)${NC}"
  fi

  echo ""
}

cmd_logs() {
  if [[ ! -f "$BOT_LOG" ]]; then
    err "Bot log not found: $BOT_LOG"
    exit 1
  fi
  info "Tailing bot log (Ctrl+C to stop)..."
  tail -f "$BOT_LOG"
}

cmd_logs_dash() {
  if [[ ! -f "$DASH_LOG" ]]; then
    err "Dashboard log not found: $DASH_LOG"
    exit 1
  fi
  info "Tailing dashboard log (Ctrl+C to stop)..."
  tail -f "$DASH_LOG"
}

# --------------------------------------------------------------------------
# Dispatch
# --------------------------------------------------------------------------
CMD="${1:-help}"
case "$CMD" in
  start)     cmd_start ;;
  stop)      cmd_stop ;;
  restart)   cmd_restart ;;
  status)    cmd_status ;;
  logs)      cmd_logs ;;
  logs-dash) cmd_logs_dash ;;
  help|--help|-h)
    echo "Usage: ./operator.sh <command>"
    echo ""
    echo "  start      Start bot + dashboard"
    echo "  stop       Stop bot + dashboard"
    echo "  restart    Restart bot + dashboard"
    echo "  status     Show process state + health checks"
    echo "  logs       Tail bot log (Ctrl+C to exit)"
    echo "  logs-dash  Tail dashboard log"
    ;;
  *)
    err "Unknown command: $CMD"
    echo "Run './operator.sh help' for usage."
    exit 1
    ;;
esac
