#!/usr/bin/env bash
# GEO SaaS production Postgres backup.
#
# VPS uzerinde calistirilir:
#   cd /opt/geo-saas && scripts/ops/backup-db.sh
set -euo pipefail

PROJECT_DIR="${GEO_PROJECT_DIR:-/opt/geo-saas}"
BACKUP_DIR="${GEO_BACKUP_DIR:-$PROJECT_DIR/backups}"
KEEP_DAYS="${GEO_BACKUP_KEEP_DAYS:-14}"

cd "$PROJECT_DIR"
mkdir -p "$BACKUP_DIR"

timestamp="$(date -u '+%Y%m%dT%H%M%SZ')"
target="$BACKUP_DIR/geosaas-db-$timestamp.sql.gz"
tmp="$target.tmp"

echo "Postgres yedegi aliniyor: $target"

docker compose exec -T postgres pg_dump -U geosaas -d geosaas </dev/null | gzip -9 > "$tmp"

# Yazarken butunluk dogrulamasi: bozuk/yarim gzip'i ASLA gecerli yedek sayma.
if ! gzip -t "$tmp" 2>/dev/null; then
  rm -f "$tmp"
  echo "HATA: yedek gzip butunluk testinden gecemedi; yazilmadi." >&2
  exit 1
fi

mv "$tmp" "$target"
chmod 600 "$target"

find "$BACKUP_DIR" -type f -name 'geosaas-db-*.sql.gz' -mtime +"$KEEP_DAYS" -delete

size="$(du -h "$target" | awk '{print $1}')"
echo "OK: $target ($size)"
