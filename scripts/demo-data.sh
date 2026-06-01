#!/bin/bash
# Creates a demo merchant with 90 days of payments. For development only.
# PayFlow must be running: docker compose --profile app up -d
set -euo pipefail
cd "$(dirname "$0")/.."
docker compose --profile app run --rm --no-deps -T -e SPRING_PROFILES_ACTIVE=dev backend \
  --payflow.demo-data=true --payflow.jobs.enabled=false --server.port=0 --payflow.exit-after-start=true 2>&1 |
  grep -E 'Demo data|ERROR|Caused by' | sed 's/.*DemoData *: //'
