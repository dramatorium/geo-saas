#!/usr/bin/env bash
# GEO SaaS — GÜVENLİ deploy (otomatik doğrulama + rollback).
#
# Kullanım:  git add -A && git commit -m "..."   sonra   ./deploy.sh
#
# Akış: commit'li kodu gönder -> mevcut sürümü yedekle -> yeni kodu kur ->
#       SAĞLIK kontrol et. Sağlıklıysa biter. Sağlıksızsa OTOMATİK eski sürüme
#       döner ve "manuel müdahale gerek" der. (.env ve Caddyfile her zaman korunur.)
set -uo pipefail

VPS="${GEO_VPS:-root@187.124.176.114}"
DIR="/opt/geo-saas"
API="${GEO_API:-https://www.okamihub.com}"
ARCHIVE="/tmp/geo-deploy.tar.gz"

if [ -n "$(git status --porcelain)" ]; then
  echo "⚠️  Commit EDİLMEMİŞ değişiklikler DEPLOY EDİLMEZ. Devam: Enter | iptal: Ctrl+C"
  read -r
fi

echo "→ [1/3] commit'li HEAD arşivleniyor ($(git rev-parse --short HEAD))..."
git archive --format=tar.gz -o "$ARCHIVE" HEAD || { echo "❌ arşiv hatası"; exit 1; }

echo "→ [2/3] VPS'e gönderiliyor ($VPS)..."
if ! scp "$ARCHIVE" "$VPS:$DIR/incoming.tar.gz"; then
  echo "❌ Sunucuya ulaşılamadı. SSH key kurulu mu? (ssh-copy-id $VPS)"
  rm -f "$ARCHIVE"; exit 1
fi
rm -f "$ARCHIVE"

echo "→ [3/3] güvenli deploy (yedekle → kur → sağlık → gerekirse geri al)..."
ssh "$VPS" "API='$API' DIR='$DIR' bash -s" <<'REMOTE'
set -uo pipefail
cd "$DIR"

restart_app() {
  docker compose build api || return 1
  docker compose stop worker api || true
  docker compose rm -f worker api || true
  docker compose up -d --no-deps api || return 1
  docker compose up -d --no-deps worker
}

echo "  · mevcut sürüm yedekleniyor (rollback için)..."
rm -rf "$DIR/../geo-saas-prev"; mkdir -p "$DIR/../geo-saas-prev"
rsync -a --exclude='.env' --exclude='Caddyfile' --exclude='incoming.tar.gz' --exclude='.git' ./ "$DIR/../geo-saas-prev/"

echo "  · pre-deploy veritabanı yedeği alınıyor..."
mkdir -p backups
backup="backups/geosaas-db-predeploy-$(date -u '+%Y%m%dT%H%M%SZ').sql.gz"
if docker compose exec -T postgres pg_dump -U geosaas -d geosaas </dev/null | gzip -9 > "$backup"; then
  chmod 600 "$backup"
  find backups -type f -name 'geosaas-db-*.sql.gz' -mtime +14 -delete
  echo "    yedek: $backup"
else
  rm -f "$backup"
  echo "  ❌ DB yedeği alınamadı; deploy iptal."
  exit 1
fi

echo "  · yeni kod açılıyor (.env + Caddyfile korunuyor)..."
tar --exclude='.env' --exclude='Caddyfile' -xzf incoming.tar.gz && rm -f incoming.tar.gz

echo "  · build + restart (api + worker)..."
restart_ok=0
if restart_app; then restart_ok=1; fi

echo "  · sağlık kontrolü (en fazla ~90sn)..."
ok=0
for i in $(seq 1 18); do
  sleep 5
  if [ "$restart_ok" = "1" ] && curl -sf -m 8 "$API/api/health" >/dev/null 2>&1; then ok=1; break; fi
done

if [ "$ok" = "1" ]; then
  echo "  ✅ SAĞLIK OK — deploy başarılı."
  # Disk hijyeni: deploy başarılıyken eski/atıl image + fazla build cache'i temizle.
  # Her rebuild bir dangling image bırakır; prune olmazsa disk sürekli şişer.
  # SADECE dangling/etiketsiz image'lar + cache silinir (kullanımdaki image'lara ve
  # volume'lara DOKUNMAZ → pgdata/redisdata güvende). Best-effort (|| true): deploy'u bozmaz.
  echo "  · disk hijyeni: atıl image + fazla build cache temizleniyor..."
  docker image prune -f || true
  docker builder prune -f --keep-storage 2GB || true
  exit 0
fi

echo "  ❌ SAĞLIK BAŞARISIZ — OTOMATİK GERİ ALINIYOR (rollback)..."
rsync -a --delete --exclude='.env' --exclude='Caddyfile' "$DIR/../geo-saas-prev/" ./
restart_app || true
rok=0
for i in $(seq 1 12); do sleep 5; if curl -sf -m 8 "$API/api/health" >/dev/null 2>&1; then rok=1; break; fi; done
if [ "$rok" = "1" ]; then
  echo "  ↩️  Önceki sürüme DÖNÜLDÜ ve sağlıklı. Yeni kodda sorun var."
else
  echo "  🆘 Rollback sonrası DA sağlıksız! Acil manuel müdahale gerek."
fi
exit 1
REMOTE

code=$?

# Sen elle tetiklediğin için deploy MANUEL sayılır -> panelin "manuel" satırını günceller.
COMMIT="$(git rev-parse --short HEAD 2>/dev/null || echo '?')"
[ "$code" = "0" ] && RES="✅ başarılı" || RES="🔴 başarısız (geri alındı)"
printf '%s|🚀 deploy %s %s\n' "$(date '+%Y-%m-%d %H:%M')" "$COMMIT" "$RES" \
  >> "$(cd "$(dirname "$0")" && pwd)/.manual-history"

echo ""
if [ "$code" = "0" ]; then
  echo "✅ Deploy başarılı → $API"
  echo "   (Python/NLP değiştiyse: ssh $VPS 'cd $DIR && docker compose up -d --build semantic')"
else
  echo "🔴 Deploy BAŞARISIZ — otomatik eski sürüme dönüldü (production ayakta)."
  echo "   MANUEL: ./geo.sh → 3 (loglar) ile sebebi bul, düzelt, tekrar ./deploy.sh"
fi
exit "$code"
