#!/bin/bash
# =============================================
# claudeAPI 部署脚本 (Linux)
# =============================================
# Usage:
#   chmod +x deploy.sh
#   ./deploy.sh              # 完整部署 (venv + install + start)
#   ./deploy.sh start        # 仅启动
#   ./deploy.sh stop         # 停止
#   ./deploy.sh restart      # 重启
#   ./deploy.sh status       # 查看状态
#   ./deploy.sh logs         # 查看日志
#   ./deploy.sh docker       # 使用 Docker 部署

set -e

# ------- Configuration -------
APP_NAME="claudeapi"
APP_DIR="$(cd "$(dirname "$0")" && pwd)"
VENV_DIR="$APP_DIR/.venv"
PID_FILE="$APP_DIR/data/${APP_NAME}.pid"
LOG_FILE="$APP_DIR/logs/${APP_NAME}.log"
PYTHON="${VENV_DIR}/bin/python"
PORT="${PROXY_PORT:-9000}"

# Colors
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
NC='\033[0m'

log() { echo -e "${GREEN}[deploy]${NC} $1"; }
warn() { echo -e "${YELLOW}[deploy]${NC} $1"; }
err() { echo -e "${RED}[deploy]${NC} $1"; }

# ------- Functions -------

setup_venv() {
    if [ ! -d "$VENV_DIR" ]; then
        log "Creating virtual environment..."
        python3 -m venv "$VENV_DIR"
    fi
    log "Installing dependencies..."
    "$PYTHON" -m pip install --upgrade pip -q
    "$PYTHON" -m pip install -r "$APP_DIR/requirements.txt" -q
    log "Dependencies installed."
}

setup_env() {
    if [ ! -f "$APP_DIR/.env" ]; then
        if [ -f "$APP_DIR/.env.example" ]; then
            cp "$APP_DIR/.env.example" "$APP_DIR/.env"
            warn ".env created from .env.example — please edit it!"
        fi
    fi
    mkdir -p "$APP_DIR/data" "$APP_DIR/logs"
}

start_server() {
    if is_running; then
        warn "Server already running (PID: $(cat $PID_FILE))"
        return
    fi

    log "Starting $APP_NAME on port $PORT..."
    cd "$APP_DIR"

    nohup "$PYTHON" run.py --host 0.0.0.0 --port "$PORT" \
        >> "$LOG_FILE" 2>&1 &
    echo $! > "$PID_FILE"
    sleep 2

    if is_running; then
        log "Server started (PID: $(cat $PID_FILE))"
        # Health check
        if curl -sf "http://127.0.0.1:${PORT}/health" > /dev/null 2>&1; then
            log "Health check: OK"
        else
            warn "Health check: server starting up, try again in a few seconds"
        fi
    else
        err "Failed to start server. Check $LOG_FILE"
        exit 1
    fi
}

stop_server() {
    if ! is_running; then
        warn "Server is not running."
        return
    fi

    local pid=$(cat "$PID_FILE")
    log "Stopping server (PID: $pid)..."
    kill "$pid" 2>/dev/null || true
    sleep 2

    if kill -0 "$pid" 2>/dev/null; then
        warn "Graceful stop failed, force killing..."
        kill -9 "$pid" 2>/dev/null || true
    fi

    rm -f "$PID_FILE"
    log "Server stopped."
}

is_running() {
    [ -f "$PID_FILE" ] && kill -0 "$(cat $PID_FILE)" 2>/dev/null
}

show_status() {
    if is_running; then
        local pid=$(cat "$PID_FILE")
        log "Server is RUNNING (PID: $pid)"
        curl -s "http://127.0.0.1:${PORT}/health" 2>/dev/null | python3 -m json.tool 2>/dev/null || true
    else
        warn "Server is NOT running."
    fi
}

show_logs() {
    if [ -f "$LOG_FILE" ]; then
        tail -f "$LOG_FILE"
    else
        warn "No log file found at $LOG_FILE"
    fi
}

deploy_docker() {
    log "Building and starting with Docker Compose..."
    cd "$APP_DIR"
    docker compose up -d --build
    log "Docker deployment complete. Check: docker compose logs -f"
}

# ------- Main -------

case "${1:-deploy}" in
    deploy)
        log "=== Full Deployment ==="
        setup_venv
        setup_env
        start_server
        log "=== Deployment Complete ==="
        log "API: http://0.0.0.0:${PORT}"
        log "Chat: http://0.0.0.0:${PORT}/chat"
        log "Health: http://0.0.0.0:${PORT}/health"
        ;;
    start)
        setup_env
        start_server
        ;;
    stop)
        stop_server
        ;;
    restart)
        stop_server
        sleep 1
        start_server
        ;;
    status)
        show_status
        ;;
    logs)
        show_logs
        ;;
    docker)
        deploy_docker
        ;;
    *)
        echo "Usage: $0 {deploy|start|stop|restart|status|logs|docker}"
        exit 1
        ;;
esac
