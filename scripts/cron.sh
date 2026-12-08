#!/usr/bin/env bash
# The one cron entry for this app. It ticks every minute and the app decides
# which jobs are due (sync interval, prune interval), so the cadence is edited
# in the UI — this file never needs to change again.
#
#   * * * * * /opt/pilljot/scripts/cron.sh >> /var/log/pilljot-cron.log 2>&1
#
# Why not node-cron inside the app? Next can run more than one worker and a
# restart silently drops an interval. A system tick is dumb, observable and
# survives deploys. See docs/architecture.md.
set -euo pipefail

DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

# cron has no environment: read the app's own .env so SYNC_SECRET/PORT apply.
if [ -f "$DIR/.env" ]; then
  set -a
  # shellcheck disable=SC1091
  . "$DIR/.env"
  set +a
fi

: "${SYNC_SECRET:?SYNC_SECRET is not set (looked in $DIR/.env)}"
PORT="${PORT:-3000}"
URL="http://127.0.0.1:${PORT}/api/cron"

# -sS: quiet but still print errors. -w appends the status code so the log line
# carries the outcome even when the body is empty.
response="$(curl -sS -m 300 -X POST -H "x-sync-secret: ${SYNC_SECRET}" -w '\n%{http_code}' "$URL" || true)"
code="$(printf '%s' "$response" | tail -n1)"
body="$(printf '%s' "$response" | sed '$d')"

echo "[$(date -Is)] cron ${code} ${body}"

# 200 = ran or nothing due; anything else should fail loudly in the log.
[ "$code" = "200" ] || exit 1
