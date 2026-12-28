#!/usr/bin/env bash
# Run the live (real backend) Playwright project. One run at a time (lock), always on port 3000 because the
# backend's CORS allows only http://localhost:3000. Usage: scripts/live-e2e.sh [playwright args]
set -euo pipefail
cd "$(dirname "$0")/.."
# Take the lock before looking at the port, so a second run waits for the first instead of failing on a busy port.
if [ -z "${LIVE_E2E_LOCKED:-}" ]; then
  exec env LIVE_E2E_LOCKED=1 flock /tmp/interviewforge-live.lock scripts/live-e2e.sh "$@"
fi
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
exec env PORT=3000 npx playwright test --project=live "$@"
