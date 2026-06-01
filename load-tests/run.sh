#!/bin/bash
# Runs every load test 3 times, each on a fresh database, and checks the data afterwards.
# Usage: load-tests/run.sh          Needs Docker. Takes about 12 minutes. Close other programs first.
set -euo pipefail
cd "$(dirname "$0")/.."

DB_PASSWORD=$(openssl rand -hex 16)
JWT_SECRET=$(openssl rand -hex 32)
UID_GID="$(id -u):$(id -g)"
export DB_PASSWORD JWT_SECRET UID_GID
compose() { docker compose -p payflow-load -f compose.yaml -f load-tests/compose.yaml "$@"; }
cleanup() { compose --profile app --profile k6 down -v >/dev/null 2>&1 || true; }
trap cleanup EXIT

run() { # name, script, users, bank latency
  for number in 1 2 3; do
    export RESULT="$1-$number" VUS="$3" BANK_LATENCY="$4"
    cleanup
    compose --profile app up -d --wait backend >/dev/null 2>&1
    echo "== $RESULT"
    compose --profile k6 run --rm -T --no-deps --quiet-pull k6 run --quiet "/scripts/$2" 2>&1 | grep -v 'Container'
    problems=$(compose exec -T postgres psql -U payflow -At -v ON_ERROR_STOP=1 < load-tests/verify.sql)
    if [ "$(echo "$problems" | awk -F'|' '{s += $2} END {print NR ":" s}')" != "8:0" ]; then
      echo "DATA PROBLEMS:"; echo "$problems"; exit 1
    fi
    echo "data check: 8 checks, 0 problems"
  done
}

compose --profile app build backend >/dev/null 2>&1
run checkout checkout.js 50 0ms
run checkout-slow-bank checkout.js 100 200ms
run duplicates duplicates.js 100 200ms
