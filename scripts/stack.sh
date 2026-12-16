#!/usr/bin/env bash
# Start / check the real backend stack (Postgres+pgvector, Redis, API, ARQ worker) for live tests and screenshots.
# Usage: scripts/stack.sh status|up      (stopping is manual: `docker compose ... down` in the backend repo)
# Never reads or prints the backend's .env files; docker compose loads them itself.
# Base compose file only: the dev override bind-mounts the source over /app and hides the Dockerfile's
# `chmod +x scripts/*.sh`, so the worker dies with "permission denied" (a backend-repo issue).
set -euo pipefail
BACKEND_DIR="${BACKEND_DIR:-$(cd "$(dirname "$0")/../.." && pwd)/interviewforgeai_backend}"
HEALTH="${API_HEALTH_URL:-http://127.0.0.1:8000/health}"

healthy() { curl -fsS -m 3 "$HEALTH" >/dev/null 2>&1; }

case "${1:-status}" in
  status)
    if healthy; then echo "backend healthy: $(curl -s -m 3 "$HEALTH")"; else echo "backend NOT reachable at $HEALTH"; exit 1; fi ;;
  up)
    if healthy; then echo "backend already up"; exit 0; fi
    [ -d "$BACKEND_DIR" ] || { echo "backend repo not found at $BACKEND_DIR (set BACKEND_DIR)"; exit 2; }
    command -v docker >/dev/null || { echo "docker not installed"; exit 2; }
    echo "starting backend stack from $BACKEND_DIR (first run builds images and can take a few minutes)…"
    (cd "$BACKEND_DIR" && docker compose -f docker-compose.yml up -d --build)
    for i in $(seq 1 90); do
      if healthy; then echo "backend healthy after ~$((i*2))s: $(curl -s -m 3 "$HEALTH")"; exit 0; fi
      sleep 2
    done
    echo "backend did not become healthy in 3 min. Check: cd $BACKEND_DIR && docker compose logs --tail=50 api"; exit 1 ;;
  *) echo "usage: $0 status|up"; exit 2 ;;
esac
