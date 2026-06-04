#!/usr/bin/env bash
# GEO SaaS production cron helper.
#
# VPS uzerinde calistirilir:
#   cd /opt/geo-saas && scripts/ops/install-cron.sh
set -euo pipefail

PROJECT_DIR="${GEO_PROJECT_DIR:-/opt/geo-saas}"
BACKUP_LOG="${GEO_BACKUP_LOG:-/var/log/geosaas-backup.log}"
HEALTH_LOG="${GEO_HEALTH_LOG:-/var/log/geosaas-health.log}"
VERIFY_LOG="${GEO_VERIFY_LOG:-/var/log/geosaas-backup-verify.log}"

# Uyari kanallarini (varsa) dogrulama cron'una gecir; boylece yedek bozulursa
# verify-backup.sh dogrudan haber verir.
alert_env=""
[ -n "${ALERT_WEBHOOK_URL:-}" ] && alert_env="ALERT_WEBHOOK_URL='$ALERT_WEBHOOK_URL' "
[ -n "${HEALTHCHECK_FAIL_URL:-}" ] && alert_env="${alert_env}HEALTHCHECK_FAIL_URL='$HEALTHCHECK_FAIL_URL' "

marker_begin="# GEO-SAAS-OPS-BEGIN"
marker_end="# GEO-SAAS-OPS-END"
tmp="$(mktemp)"

(crontab -l 2>/dev/null || true) | sed "/$marker_begin/,/$marker_end/d" > "$tmp"

cat >> "$tmp" <<EOF
$marker_begin
15 2 * * * cd $PROJECT_DIR && scripts/ops/backup-db.sh >> $BACKUP_LOG 2>&1
35 2 * * * cd $PROJECT_DIR && ${alert_env}scripts/ops/verify-backup.sh >> $VERIFY_LOG 2>&1
*/5 * * * * cd $PROJECT_DIR && scripts/ops/healthcheck.sh --quiet >> $HEALTH_LOG 2>&1
$marker_end
EOF

crontab "$tmp"
rm -f "$tmp"

echo "OK: cron kuruldu"
echo "- Gunluk DB yedegi: 02:15 UTC"
echo "- Yedek dogrulama: 02:35 UTC (taze + butunluk + icerik; basarisizsa uyari)"
echo "- Healthcheck: 5 dakikada bir"
