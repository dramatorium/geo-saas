#!/usr/bin/env bash
# GEO SaaS production healthcheck.
#
# VPS uzerinde calistirilir:
#   cd /opt/geo-saas && scripts/ops/healthcheck.sh
#
# Opsiyonel dis ping:
#   HEALTHCHECK_PING_URL=https://... scripts/ops/healthcheck.sh
#   HEALTHCHECK_FAIL_URL=https://... scripts/ops/healthcheck.sh
set -euo pipefail

PROJECT_DIR="${GEO_PROJECT_DIR:-/opt/geo-saas}"
API_URL="${GEO_API:-https://api.ogrehub.com}"
QUIET=0

if [ "${1:-}" = "--quiet" ]; then
  QUIET=1
fi

log() {
  if [ "$QUIET" != "1" ]; then
    printf '%s\n' "$*"
  fi
}

fail() {
  printf 'HEALTHCHECK FAILED: %s\n' "$*" >&2
  if [ -n "${HEALTHCHECK_FAIL_URL:-}" ]; then
    curl -fsS -m 5 "$HEALTHCHECK_FAIL_URL" >/dev/null 2>&1 || true
  fi
  exit 1
}

cd "$PROJECT_DIR"

required_services="caddy api worker semantic postgres redis"
for service in $required_services; do
  container_id="$(docker compose ps -q "$service" 2>/dev/null || true)"
  [ -n "$container_id" ] || fail "$service container bulunamadi"

  status="$(docker inspect -f '{{.State.Status}}' "$container_id" 2>/dev/null || true)"
  [ "$status" = "running" ] || fail "$service running degil: $status"
done

curl -fsS -m 10 "$API_URL/api/health" >/dev/null || fail "public health endpoint cevap vermiyor"
curl -fsS -m 15 "$API_URL/api/v1/health/deep" >/dev/null || fail "deep health endpoint sagliksiz"

if [ -n "${HEALTHCHECK_PING_URL:-}" ]; then
  curl -fsS -m 5 "$HEALTHCHECK_PING_URL" >/dev/null 2>&1 || true
fi

log "OK: GEO SaaS saglikli ($API_URL)"
