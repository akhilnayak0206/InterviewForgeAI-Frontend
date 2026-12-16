#!/usr/bin/env bash
# Run the live (real backend) Playwright project. One run at a time (lock), always on port 3000 because the
# backend's CORS allows only http://localhost:3000. Usage: scripts/live-e2e.sh [playwright args]
set -euo pipefail
cd "$(dirname "$0")/.."
scripts/stack.sh up
if ss -ltn 2>/dev/null | grep -q ':3000 '; then
  # Reuse a dev server already running from THIS checkout (same code); refuse anything else.
  pid=$(ss -ltnp 2>/dev/null | grep ':3000 ' | grep -o 'pid=[0-9]*' | head -1 | cut -d= -f2 || true)
  if [ -n "${pid:-}" ] && [ "$(readlink "/proc/$pid/cwd" 2>/dev/null)" = "$PWD" ]; then
    echo "reusing the dev server already running on :3000 from this checkout"
  else
    echo "port 3000 is used by another process. Stop it, then retry: live tests must run on 3000 for CORS."; exit 3
  fi
fi
exec flock /tmp/interviewforge-live.lock env PORT=3000 npx playwright test --project=live "$@"
