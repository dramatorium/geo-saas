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
# ⚠️⚠️ GECICI DOSYA GLOB'UN DISINDA (2026-08-22 denetim bulgusu). Eskiden
#    `$base.tmp` idi ve bu ad `geosaas-db-*.sql.gz*` globuna UYUYORDU. Olculdu:
#    uc dosyali dizinde `ls -1t | head -1` yarim `.tmp` dosyasini seciyor.
#    Sonucu: yedek kosarken (ya da yarida olmus bir kosumdan kalan dosya varken)
#    `verify-backup.sh` ve `restore-drill.sh` YARIM dosyayi okuyup sahte
#    "yedek bozuk" kritik alarmi veriyor ya da tazelik kontrolunu yaniltiyordu.
mkdir -p "$BACKUP_DIR/.gecici"
tmp="$BACKUP_DIR/.gecici/$(basename "$base").part"

echo "Postgres yedegi aliniyor: $base"

# ⚠️⚠️ `--clean --if-exists` ZORUNLU (2026-08-22 denetim bulgusu). Bu bayraklar
#    olmadan dump YALNIZ boş bir veritabanina yuklenebiliyordu, ama BELGELENMIS
#    her geri yukleme hedefi DOLU: `docker-compose.yml` api konteynerini
#    `sh -c "npx prisma migrate deploy && node server.js"` ile aciyor, yani
#    servisler kalkar kalkmaz 52 tablonun tamami kuruluyor. Sonuc, gercek
#    prosedurde:
#      ERROR:  relation "User" already exists
#      psql cikis kodu 3 (ON_ERROR_STOP=1) -> "uretime yukleme BASARISIZ"
#      musteri verisinin SIFIR satiri geliyor.
#    Yani sistemin tek geri donus yolu, tam da felaket aninda calismiyordu.
#    `restore-drill.sh` bunu goremiyordu cunku onun hedefi BOS bir konteyner;
#    "RESTORE DOGRULANDI" ciktisi gercek prosedürü hic sinamiyordu.
# ⚠️ `--if-exists`: `--clean` tek basina, olmayan nesne icin DROP uretip hata
#    verir (temiz hedefte). Ikisi birlikte hem dolu hem bos hedefte calisiyor.
# ⚠️ ESKI DUMP'LAR (bu tarihten once alinmis) bu bayraklari TASIMIYOR. Onlari
#    dolu bir hedefe yuklemeden once semayi dusurmek gerekiyor:
#      DROP SCHEMA public CASCADE; CREATE SCHEMA public;
#    RUNBOOK 4.1 bu adimi tarif ediyor.
docker compose exec -T postgres pg_dump --clean --if-exists -U geosaas -d geosaas </dev/null | gzip -9 > "$tmp"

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

# ⚠️⚠️ OFF-SITE ARIZASI ARTIK WEBHOOK'A DA GIDIYOR (2026-08-22 ikinci denetim).
#    Eskiden YALNIZ `HEALTHCHECK_FAIL_URL` ping'leniyordu ve `install-cron.sh`
#    yedek cron'una webhook adresini HIC gecirmiyordu; ikisi birleşince arıza
#    tamamen sessiz kaliyor ve betik exit 0 veriyordu. Off-site'in butun amaci
#    sunucunun olmesi: kopya alinamiyorsa bunu HEMEN bilmek gerekiyor.
# ⚠️ Yerel yedek yine BASARILI sayiliyor (exit 0): off-site kopyalanamadi diye
#    alinan yedegi cope atmanin anlami yok.
uyar_offsite() {
  local reason="$1" body guvenli
  echo "UYARI: off-site yedek $reason" >&2
  if [ -n "${ALERT_WEBHOOK_URL:-}" ]; then
    guvenli="$(printf '%s' "$reason" | sed -e 's/\\/\\\\/g' -e 's/"/\\"/g' | tr -d '\r' | tr '\n' ' ')"
    body=$(printf '{"text":"⚠️ *Off-site yedek kopyasi BASARISIZ*\\n%s","level":"warning","service":"geo-saas"}' "$guvenli")
    curl -fsS -m 5 -H 'Content-Type: application/json' -d "$body" "$ALERT_WEBHOOK_URL" >/dev/null 2>&1 \
      || echo "UYARI: alarm webhook'una gonderilemedi" >&2
  fi
  [ -n "${HEALTHCHECK_FAIL_URL:-}" ] && curl -fsS -m 5 "$HEALTHCHECK_FAIL_URL" >/dev/null 2>&1 || true
  return 0
}

case "$offsite" in
  BASARISIZ*) uyar_offsite "$offsite" ;;
  atlandi*)
    # ⚠️ "Yapilandirilmamis" durumu da SESSIZ kalmamali: operator RUNBOOK'u
    #    uygulayip "off-site kuruldu" sanabilir (olculdu: install-cron .env
    #    okumadigi icin degisken cron satirina hic gecmiyordu).
    echo "UYARI: off-site hedefi yapilandirilmamis; yedek YALNIZ bu sunucuda." >&2
    ;;
  *) echo "off-site: $offsite" ;;
esac
