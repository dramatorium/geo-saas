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
base="$BACKUP_DIR/geosaas-db-$timestamp.sql.gz"
tmp="$base.tmp"

echo "Postgres yedegi aliniyor: $base"

docker compose exec -T postgres pg_dump -U geosaas -d geosaas </dev/null | gzip -9 > "$tmp"

# Butunluk dogrulamasi DUZ gzip uzerinde (sifrelemeden ONCE): bozuk/yarim gzip'i ASLA gecerli sayma.
if ! gzip -t "$tmp" 2>/dev/null; then
  rm -f "$tmp"
  echo "HATA: yedek gzip butunluk testinden gecemedi; yazilmadi." >&2
  exit 1
fi

# --- Yedek sifreleme (gizlilik): GEO_BACKUP_ENC_PASSPHRASE set'liyse dump AES-256-CBC +
#     PBKDF2 + salt ile sifrelenir (.enc). Calinan/sizan yedek = okunamaz. Bos ise duz .sql.gz
#     (geriye uyumlu). Passphrase komut satirinda GORUNMEZ (pass env: ile).
#     Geri yukleme: openssl enc -d -aes-256-cbc -pbkdf2 -pass env:GEO_BACKUP_ENC_PASSPHRASE \
#       -in dosya.sql.gz.enc | gunzip | docker compose exec -T postgres psql -U geosaas -d geosaas
if [ -n "${GEO_BACKUP_ENC_PASSPHRASE:-}" ]; then
  target="$base.enc"
  if ! openssl enc -aes-256-cbc -pbkdf2 -salt -pass env:GEO_BACKUP_ENC_PASSPHRASE -in "$tmp" -out "$tmp.enc" 2>/dev/null; then
    rm -f "$tmp" "$tmp.enc"
    echo "HATA: yedek sifrelenemedi (openssl); yazilmadi." >&2
    exit 1
  fi
  rm -f "$tmp"
  mv "$tmp.enc" "$target"
else
  target="$base"
  mv "$tmp" "$target"
fi
chmod 600 "$target"

# Retention: hem duz (.sql.gz) hem sifreli (.sql.gz.enc) yedekleri kapsa.
find "$BACKUP_DIR" -type f -name 'geosaas-db-*.sql.gz*' -mtime +"$KEEP_DAYS" -delete

size="$(du -h "$target" | awk '{print $1}')"
echo "OK: $target ($size)"

# --- Sunucu DIŞI (off-site) kopya — DR için. env ile yapilandirilir; ikisi de
#     bossa atlanir (yerel yedek yine de alindi). rclone tercih edilir (S3/B2/
#     GDrive vb.), alternatif rsync hedefi. Hata: uyari + (varsa) alert ping;
#     yerel yedek BASARILI sayilir, exit 0.
offsite="atlandi (yapilandirilmamis)"
if [ -n "${GEO_BACKUP_RCLONE_REMOTE:-}" ]; then
  if command -v rclone >/dev/null 2>&1 && rclone copy --no-traverse "$target" "$GEO_BACKUP_RCLONE_REMOTE"; then
    offsite="OK (rclone -> $GEO_BACKUP_RCLONE_REMOTE)"
  else
    offsite="BASARISIZ (rclone)"
  fi
elif [ -n "${GEO_BACKUP_RSYNC_DEST:-}" ]; then
  if rsync -aq -e "ssh -o StrictHostKeyChecking=accept-new" "$target" "$GEO_BACKUP_RSYNC_DEST"; then
    offsite="OK (rsync -> $GEO_BACKUP_RSYNC_DEST)"
  else
    offsite="BASARISIZ (rsync)"
  fi
fi

case "$offsite" in
  BASARISIZ*)
    echo "UYARI: off-site yedek $offsite" >&2
    [ -n "${HEALTHCHECK_FAIL_URL:-}" ] && curl -fsS -m 5 "$HEALTHCHECK_FAIL_URL" >/dev/null 2>&1 || true
    ;;
  *) echo "off-site: $offsite" ;;
esac
