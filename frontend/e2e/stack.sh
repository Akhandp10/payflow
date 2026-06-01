#!/bin/bash
# Starts or stops the app for the browser tests: stack.sh up | demo | down
set -euo pipefail
cd "$(dirname "$0")/../.."
export COMPOSE_PROJECT_NAME=payflow-e2e COMPOSE_FILE=compose.yaml:frontend/e2e/compose.yaml
export DB_PASSWORD=only-for-local-tests
case "${1:-}" in
  up) docker compose --profile app up -d --build --wait ;;
  demo) scripts/demo-data.sh ;;
  down) docker compose --profile app down -v ;;
  *) docker compose --profile app "$@" ;;
esac
