#!/usr/bin/env bash
# GEO SaaS — tek komutla VPS güncelleme (MANUEL deploy).
#
# Kullanım:
#   1) Değişiklikleri commit et:   git add -A && git commit -m "..."
#   2) Deploy et:                  ./deploy.sh
#
# Ne yapar: commit'li HEAD'i arşivler -> VPS'e gönderir -> açar (.env ve
# Caddyfile KORUNUR) -> sadece Node (api+worker) container'larını yeniden
# build eder (~1-2 dk; Python/NLP image'ı dokunulmaz). Sen çalıştırınca olur.
set -euo pipefail

VPS="${GEO_VPS:-root@187.124.176.114}"   # gerekirse: GEO_VPS=root@IP ./deploy.sh
DIR="/opt/geo-saas"
ARCHIVE="/tmp/geo-deploy.tar.gz"

# Commit edilmemiş değişiklik uyarısı (archive yalnız commit'li HEAD'i alır).
if [ -n "$(git status --porcelain)" ]; then
  echo "⚠️  Commit EDİLMEMİŞ değişiklikler var — bunlar DEPLOY EDİLMEZ."
  echo "    Önce commit et. Yine de devam: Enter | iptal: Ctrl+C"
  read -r
fi

echo "→ [1/3] commit'li HEAD arşivleniyor ($(git rev-parse --short HEAD))..."
git archive --format=tar.gz -o "$ARCHIVE" HEAD

echo "→ [2/3] VPS'e gönderiliyor ($VPS)..."
scp "$ARCHIVE" "$VPS:$DIR/"

echo "→ [3/3] sunucuda açılıyor (.env + Caddyfile korunuyor) + Node build..."
ssh "$VPS" "cd '$DIR' \
  && tar xzf geo-deploy.tar.gz --exclude='Caddyfile' \
  && rm -f geo-deploy.tar.gz \
  && docker compose up -d --build api worker \
  && docker image prune -f >/dev/null 2>&1 || true"

rm -f "$ARCHIVE"
echo ""
echo "✅ Güncellendi → https://api.ogrehub.com"
echo "   (Python/NLP değiştiyse ek olarak VPS'te bir kez:"
echo "    ssh $VPS 'cd $DIR && docker compose up -d --build semantic')"
