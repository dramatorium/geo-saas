#!/usr/bin/env bash
# GEO SaaS — gunluk DB yedek DOGRULAMA.
#
# "Yedek aliniyor" yetmez; yedegin GERCEKTEN tazelik + butunluk + icerik
# acisindan gecerli oldugunu dogrular. Basarisizsa uyari kanalina haber verir.
#
# VPS uzerinde (gunluk cron, backup-db.sh'ten birkac dk sonra):
#   cd /opt/geo-saas && scripts/ops/verify-backup.sh
#
# Opsiyonel uyari kanallari:
#   ALERT_WEBHOOK_URL=https://...   (Slack/Discord/genel — JSON POST)
#   HEALTHCHECK_FAIL_URL=https://... (basit ping)
set -uo pipefail

PROJECT_DIR="${GEO_PROJECT_DIR:-/opt/geo-saas}"
BACKUP_DIR="${GEO_BACKUP_DIR:-$PROJECT_DIR/backups}"
FRESH_HOURS="${GEO_BACKUP_FRESH_HOURS:-26}"     # gunluk yedek + tolerans
MIN_BYTES="${GEO_BACKUP_MIN_BYTES:-1000}"        # bos/yarim dump koruma

notify_fail() {
  local reason="$1"
  printf 'BACKUP VERIFY FAILED: %s\n' "$reason" >&2
  if [ -n "${ALERT_WEBHOOK_URL:-}" ]; then
    local body
    body=$(printf '{"text":"🆘 *DB yedek dogrulama BASARISIZ*\\n%s","level":"critical","service":"geo-saas"}' "$reason")
    curl -fsS -m 5 -H 'Content-Type: application/json' -d "$body" "$ALERT_WEBHOOK_URL" >/dev/null 2>&1 || true
  fi
  if [ -n "${HEALTHCHECK_FAIL_URL:-}" ]; then
    curl -fsS -m 5 "$HEALTHCHECK_FAIL_URL" >/dev/null 2>&1 || true
  fi
  exit 1
}

[ -d "$BACKUP_DIR" ] || notify_fail "yedek dizini yok: $BACKUP_DIR"

# 1) En yeni yedek dosyasi.
latest="$(ls -1t "$BACKUP_DIR"/geosaas-db-*.sql.gz 2>/dev/null | head -1 || true)"
[ -n "$latest" ] || notify_fail "hic yedek dosyasi bulunamadi ($BACKUP_DIR)"

# 2) Tazelik: son FRESH_HOURS icinde uretilmis mi?
now="$(date +%s)"
mtime="$(date -r "$latest" +%s 2>/dev/null || stat -c %Y "$latest" 2>/dev/null || echo 0)"
age_h=$(( (now - mtime) / 3600 ))
if [ "$age_h" -gt "$FRESH_HOURS" ]; then
  notify_fail "en yeni yedek $age_h saat onceki ( > $FRESH_HOURS ); gunluk yedek calismamis olabilir. Dosya: $latest"
fi

# 3) Boyut: bos/yarim mi?
bytes="$(wc -c < "$latest" | tr -d ' ')"
if [ "$bytes" -lt "$MIN_BYTES" ]; then
  notify_fail "yedek cok kucuk ($bytes byte < $MIN_BYTES). Dosya: $latest"
fi

# 4) Gzip butunlugu.
gzip -t "$latest" 2>/dev/null || notify_fail "gzip butunluk testi basarisiz. Dosya: $latest"

# 5) Icerik: gercek bir pg_dump mi? (acmadan basligi kontrol et)
if ! gzip -dc "$latest" 2>/dev/null | head -80 | grep -q 'PostgreSQL database dump'; then
  notify_fail "yedek icerigi pg_dump basligi tasimiyor (gecerli dump degil). Dosya: $latest"
fi

human="$(du -h "$latest" | awk '{print $1}')"
echo "OK: yedek dogrulandi — $latest ($human, $age_h saat once)"
