#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

APP_IMAGE="forge-sandbox-node-ts:v1"
TESTER_IMAGE="forge-sandbox-payments-tester:v1"
SKIP_SMOKE=0
FULL_SMOKE=0

for arg in "$@"; do
  case "$arg" in
    --skip-smoke) SKIP_SMOKE=1 ;;
    --full) FULL_SMOKE=1 ;;
    *)
      echo "Unknown option: $arg" >&2
      echo "Usage: $0 [--skip-smoke] [--full]" >&2
      exit 2
      ;;
  esac
done

echo "[build] Building $APP_IMAGE ..."
docker build -t "$APP_IMAGE" "$SCRIPT_DIR/payments-node-ts"

echo "[build] Building $TESTER_IMAGE ..."
docker build -t "$TESTER_IMAGE" "$SCRIPT_DIR/payments-tester"

echo "[build] Built images:"
docker images --format 'table {{.Repository}}:{{.Tag}}\t{{.ID}}\t{{.Size}}' \
  | grep -E 'REPOSITORY|forge-sandbox-(node-ts|payments-tester)'

if [ "$SKIP_SMOKE" -eq 0 ]; then
  echo "[smoke] Running sandbox smoke test against postgres:17-alpine on --internal network..."
  if [ "$FULL_SMOKE" -eq 1 ]; then
    node "$SCRIPT_DIR/smoke-test.mjs" --full
  else
    node "$SCRIPT_DIR/smoke-test.mjs"
  fi
fi
