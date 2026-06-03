#!/usr/bin/env bash
# GEO SaaS production cron helper.
#
# VPS uzerinde calistirilir:
#   cd /opt/geo-saas && scripts/ops/install-cron.sh
set -euo pipefail

PROJECT_DIR="${GEO_PROJECT_DIR:-/opt/geo-saas}"
BACKUP_LOG="${GEO_BACKUP_LOG:-/var/log/geosaas-backup.log}"
HEALTH_LOG="${GEO_HEALTH_LOG:-/var/log/geosaas-health.log}"

marker_begin="# GEO-SAAS-OPS-BEGIN"
marker_end="# GEO-SAAS-OPS-END"
tmp="$(mktemp)"

(crontab -l 2>/dev/null || true) | sed "/$marker_begin/,/$marker_end/d" > "$tmp"

cat >> "$tmp" <<EOF
$marker_begin
15 2 * * * cd $PROJECT_DIR && scripts/ops/backup-db.sh >> $BACKUP_LOG 2>&1
*/5 * * * * cd $PROJECT_DIR && scripts/ops/healthcheck.sh --quiet >> $HEALTH_LOG 2>&1
$marker_end
EOF

crontab "$tmp"
rm -f "$tmp"

echo "OK: cron kuruldu"
echo "- Gunluk DB yedegi: 02:15 UTC"
echo "- Healthcheck: 5 dakikada bir"
