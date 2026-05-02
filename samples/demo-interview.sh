#!/usr/bin/env bash
# Interview demo: health → ingest diverse logs → search variants.
# Usage: ./samples/demo-interview.sh
# Env:   INGEST_URL (default http://localhost:3000) QUERY_URL (default http://localhost:3001)

set -euo pipefail

INGEST_URL="${INGEST_URL:-http://localhost:3000}"
QUERY_URL="${QUERY_URL:-http://localhost:3001}"
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PAYLOADS="$SCRIPT_DIR/payloads"

pretty() {
  if command -v jq >/dev/null 2>&1; then
    jq .
  else
    cat
  fi
}

echo "=== 1) Health ==="
curl -sS "$INGEST_URL/health" | pretty
curl -sS "$QUERY_URL/health" | pretty

echo ""
echo "=== 2) Ingest sample logs (202 Accepted) ==="
for f in valid-log.json log-demo-payment.json log-demo-timeout.json log-demo-auth.json; do
  echo "-- POST $f"
  curl -sS -X POST "$INGEST_URL/logs" \
    -H 'Content-Type: application/json' \
    -d @"$PAYLOADS/$f" | pretty
done

echo ""
echo "=== 3) Validation failure (expect 400) ==="
curl -sS -w "\nHTTP %{http_code}\n" -X POST "$INGEST_URL/logs" \
  -H 'Content-Type: application/json' \
  -d @"$PAYLOADS/invalid-missing-fields.json" | head -c 1200
echo ""

echo ""
echo "=== 4) Wait for Kafka consumer + Elasticsearch refresh (~5s) ==="
sleep 5

echo ""
echo "=== 5) Search: full-text + filters ==="
curl -sS --get "$QUERY_URL/search" \
  --data-urlencode "level=error" \
  --data-urlencode "message=Failed" \
  --data-urlencode "resourceId=server-1234" | pretty

echo ""
echo "=== 6) Search: traceId ==="
curl -sS --get "$QUERY_URL/search" \
  --data-urlencode "traceId=trace-pay-001" | pretty

echo ""
echo "=== 7) Search: parentResourceId ==="
curl -sS --get "$QUERY_URL/search" \
  --data-urlencode "parentResourceId=api-gateway-prod" | pretty

echo ""
echo "=== 8) Search: regexp on message.keyword (bonus) ==="
curl -sS --get "$QUERY_URL/search" \
  --data-urlencode "messageRegex=.*[Dd]atabase.*" | pretty

echo ""
echo "=== Done ==="
echo "Tip: open docs/INTERVIEWER_GUIDE.md for architecture talking points."
