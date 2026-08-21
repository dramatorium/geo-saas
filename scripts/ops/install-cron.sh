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

# Off-site (sunucu disi) yedek + alert env'lerini backup cron'una gecir.
backup_env=""
[ -n "${GEO_BACKUP_RCLONE_REMOTE:-}" ] && backup_env="GEO_BACKUP_RCLONE_REMOTE='$GEO_BACKUP_RCLONE_REMOTE' "
[ -n "${GEO_BACKUP_RSYNC_DEST:-}" ] && backup_env="${backup_env}GEO_BACKUP_RSYNC_DEST='$GEO_BACKUP_RSYNC_DEST' "
[ -n "${HEALTHCHECK_FAIL_URL:-}" ] && backup_env="${backup_env}HEALTHCHECK_FAIL_URL='$HEALTHCHECK_FAIL_URL' "
# Yedek sifreleme passphrase'ini backup cron'una gecir (set'liyse yedekler .enc olur).
[ -n "${GEO_BACKUP_ENC_PASSPHRASE:-}" ] && backup_env="${backup_env}GEO_BACKUP_ENC_PASSPHRASE='$GEO_BACKUP_ENC_PASSPHRASE' "

# /deep korumali (#19): healthcheck cron'una token'i gecir; yoksa deep atlanir.
health_env=""
[ -n "${GEO_HEALTH_TOKEN:-}" ] && health_env="GEO_HEALTH_TOKEN='$GEO_HEALTH_TOKEN' "

marker_begin="# GEO-SAAS-OPS-BEGIN"
marker_end="# GEO-SAAS-OPS-END"
tmp="$(mktemp)"

(crontab -l 2>/dev/null || true) | sed "/$marker_begin/,/$marker_end/d" > "$tmp"

# ⚠️⚠️ RESTORE TATBIKATI HAFTALIK (08-21). `verify-backup.sh` dosyaya bakiyor
#    (tazelik/boyut/gzip/baslik); `restore-drill.sh` dump'i ATILABILIR bir
#    Postgres'e GERCEKTEN yukleyip icerigi sorguluyor. Ikisi ayri sorulara
#    cevap veriyor, biri otekinin yerine gecmez.
#    ⚠️ Neden gunluk degil: tatbikat bir Postgres konteyneri ayaga kaldiriyor ve
#       CPU/RAM tuketiyor. Veri buyudukce sure artar; sikligi artirmadan once
#       /var/log/geosaas-restore-drill.log icindeki sure_sn trendine bak.
drill_env="$alert_env"
[ -n "${GEO_BACKUP_ENC_PASSPHRASE:-}" ] && drill_env="${drill_env}GEO_BACKUP_ENC_PASSPHRASE='$GEO_BACKUP_ENC_PASSPHRASE' "
DRILL_LOG="${GEO_DRILL_LOG:-/var/log/geosaas-restore-drill.log}"

cat >> "$tmp" <<EOF
$marker_begin
15 2 * * * cd $PROJECT_DIR && ${backup_env}scripts/ops/backup-db.sh >> $BACKUP_LOG 2>&1
35 2 * * * cd $PROJECT_DIR && ${alert_env}scripts/ops/verify-backup.sh >> $VERIFY_LOG 2>&1
15 3 * * 0 cd $PROJECT_DIR && ${drill_env}scripts/ops/restore-drill.sh >> $DRILL_LOG 2>&1
*/5 * * * * cd $PROJECT_DIR && ${health_env}scripts/ops/healthcheck.sh --quiet >> $HEALTH_LOG 2>&1
$marker_end
EOF

crontab "$tmp"
rm -f "$tmp"

echo "OK: cron kuruldu"
echo "- Gunluk DB yedegi: 02:15 UTC"
echo "- Yedek dogrulama: 02:35 UTC (taze + butunluk + icerik; basarisizsa uyari)"
echo "- Restore TATBIKATI: Pazar 03:15 UTC (gercek geri yukleme + icerik sorgusu + RTO olcumu)"
echo "- Healthcheck: 5 dakikada bir"
