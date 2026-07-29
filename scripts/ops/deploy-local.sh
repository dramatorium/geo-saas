#!/usr/bin/env bash
# GEO SaaS — VPS-yerel deploy (self-hosted GitHub Actions runner için).
#
# Runner VPS'in KENDİSİNDE çalıştığından runner->VPS SSH'a gerek yoktur
# (Hostinger'ın GitHub IP bloğundan etkilenmez). Bu script, runner'ın checkout'unu
# /opt/geo-saas'a senkronlar, deploy.sh'in remote mantığını birebir uygular:
#   mevcut sürümü yedekle -> pre-deploy DB dump -> yeni kodu rsync (.env+Caddyfile
#   KORUNUR) -> api+worker rebuild -> SAĞLIK kontrol -> sağlıksızsa OTOMATİK rollback.
#
# Kullanım (workflow):  scripts/ops/deploy-local.sh "$GITHUB_WORKSPACE"
set -uo pipefail

SRC="${1:-$PWD}"                       # runner checkout (GITHUB_WORKSPACE)
DIR="${GEO_DIR:-/opt/geo-saas}"
API="${GEO_API:-https://www.okamihub.com}"
PREV="$DIR/../geo-saas-prev"
RSYNC_EXCLUDES=(--exclude='.env' --exclude='Caddyfile' --exclude='.git' --exclude='backups' --exclude='node_modules')

[ -d "$SRC" ] || { echo "❌ kaynak dizin yok: $SRC"; exit 1; }
[ -d "$DIR" ] || { echo "❌ hedef dizin yok: $DIR"; exit 1; }

echo "→ [1/4] mevcut sürüm yedekleniyor (rollback için)..."
rm -rf "$PREV"; mkdir -p "$PREV"
rsync -a "${RSYNC_EXCLUDES[@]}" "$DIR"/ "$PREV"/

echo "→ [2/4] pre-deploy veritabanı yedeği..."
cd "$DIR"
mkdir -p backups
backup="backups/geosaas-db-predeploy-$(date -u '+%Y%m%dT%H%M%SZ').sql.gz"
if docker compose exec -T postgres pg_dump -U geosaas -d geosaas </dev/null | gzip -9 > "$backup"; then
  chmod 600 "$backup"
  find backups -type f -name 'geosaas-db-*.sql.gz' -mtime +14 -delete
  echo "    yedek: $backup"
else
  rm -f "$backup"
  echo "❌ DB yedeği alınamadı; deploy iptal."
  exit 1
fi

echo "→ [3/4] yeni kod senkronlanıyor (.env + Caddyfile korunuyor)..."
rsync -a --delete "${RSYNC_EXCLUDES[@]}" "$SRC"/ "$DIR"/

echo "→ [4/4] build (YALNIZ api image) + restart (api + worker)..."
# SADECE api image build edilir (worker aynı `geosaas-app:latest` image'ı paylaşır).
# Eskiden `up -d --build api worker` kullanılıyordu; `--build` başlatılacak TÜM
# servisleri (worker→depends_on semantic dahil) yeniden derliyordu → her deploy'da
# Python NLP semantic'i (pip install ~76s) + render gereksiz rebuild = deploy ~5dk.
# semantic/render NADİREN değişir; güncellemek için manuel:
#   docker compose up -d --build semantic   /   ... render
docker compose build api
docker compose up -d api worker || true

echo "  · sağlık kontrolü (en fazla ~90sn)..."
ok=0
for i in $(seq 1 18); do
  sleep 5
  if curl -sf -m 8 "$API/api/health" >/dev/null 2>&1; then ok=1; break; fi
done

if [ "$ok" = "1" ]; then
  echo "  ✅ SAĞLIK OK — deploy başarılı."
  # Disk hijyeni: her `--build` bir dangling image bırakır; prune olmazsa disk şişer.
  # SADECE atıl/etiketsiz image + fazla build cache silinir (kullanımdaki image'lar ve
  # volume'lar/pgdata KORUNUR). Best-effort (|| true): deploy'u/CI'yi bozmaz.
  echo "  · disk hijyeni: atıl image + fazla build cache temizleniyor..."
  docker image prune -f || true
  # Build cache'i KORU (eski 2GB eşiği api npm-ci layer'ını siliyordu → her deploy
  # npm ci ~13s cache MISS). 6GB: api layer cache'i kalır → npm ci cache HIT.
  docker builder prune -f --keep-storage 6GB || true
  exit 0
fi

echo "  ❌ SAĞLIK BAŞARISIZ — OTOMATİK GERİ ALINIYOR (rollback)..."
rsync -a --delete "${RSYNC_EXCLUDES[@]}" "$PREV"/ "$DIR"/
docker compose up -d --build api worker || true
rok=0
for i in $(seq 1 12); do sleep 5; if curl -sf -m 8 "$API/api/health" >/dev/null 2>&1; then rok=1; break; fi; done
if [ "$rok" = "1" ]; then
  echo "  ↩️  Önceki sürüme DÖNÜLDÜ ve sağlıklı."
else
  echo "  🆘 Rollback sonrası DA sağlıksız! Acil manuel müdahale gerek."
fi
exit 1
