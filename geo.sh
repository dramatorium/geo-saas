#!/usr/bin/env bash
# GEO SaaS — operatör konsolu (terminal menüsü).
# Çalıştır:  ./geo.sh
# Tek yerden: deploy, sağlık, loglar, container durumu, yeniden başlat.
set -uo pipefail

VPS="${GEO_VPS:-root@187.124.176.114}"
DIR="/opt/geo-saas"
API="${GEO_API:-https://www.okamihub.com}"
HERE="$(cd "$(dirname "$0")" && pwd)"

C_CY='\033[1;36m'; C_GR='\033[1;32m'; C_YE='\033[1;33m'; C_RE='\033[1;31m'; C_DI='\033[2m'; C_OF='\033[0m'

pause() { echo ""; read -rp "$(printf "${C_DI}Devam için Enter…${C_OF}")" _; }

health_dot() {
  if curl -sf -m 6 "$API/api/health" >/dev/null 2>&1; then
    printf "${C_GR}● CANLI${C_OF}"
  else
    printf "${C_RE}● ERİŞİLEMİYOR${C_OF}"
  fi
}

# Otomatik (CI) deploy bilgisi — push'la otomatik deploy kurulunca dolar.
last_auto() {
  local f="$HERE/.auto-history"
  if [ -s "$f" ]; then
    tail -1 "$f" | awk -F'|' '{printf "%s · %s", $1, $2}'
  else
    printf "kurulu değil (otomatik/CI deploy yok)"
  fi
}

# Manuel müdahale kaydı (menüden restart / Python rebuild gibi elle işlemler).
log_manual() { printf '%s|%s\n' "$(date '+%Y-%m-%d %H:%M')" "$1" >> "$HERE/.manual-history"; }
last_manual() {
  local f="$HERE/.manual-history"
  if [ -s "$f" ]; then
    tail -1 "$f" | awk -F'|' '{printf "%s · %s", $1, $2}'
  else
    printf "henüz manuel müdahale yok"
  fi
}

do_deploy() {
  printf "${C_CY}» Deploy — sunucuyu güncelle${C_OF}\n\n"
  ( cd "$HERE" && ./deploy.sh )
  pause
}

do_health() {
  printf "${C_CY}» Sunucu sağlığı${C_OF}\n\n"
  echo "health:"; curl -s -m 10 "$API/api/health"; echo ""
  echo ""; echo "deep health:"; curl -s -m 10 ${GEO_HEALTH_TOKEN:+-H "X-Health-Token: $GEO_HEALTH_TOKEN"} "$API/api/v1/health/deep" | sed 's/,/,\n  /g'
  echo ""; pause
}

do_logs() {
  printf "${C_CY}» Son loglar (api + worker + semantic)${C_OF}\n\n"
  ssh "$VPS" "cd '$DIR' && docker compose logs --tail=80 api worker semantic" 2>&1 | tail -90
  pause
}

do_ps() {
  printf "${C_CY}» Container durumu${C_OF}\n\n"
  ssh "$VPS" "cd '$DIR' && docker compose ps"
  pause
}

do_restart() {
  printf "${C_YE}» api + worker yeniden başlatılsın mı? (e/h): ${C_OF}"; read -r a
  [ "$a" = "e" ] || { echo "iptal"; pause; return; }
  if ssh "$VPS" "cd '$DIR' && docker compose restart api worker"; then
    log_manual "yeniden başlat (api+worker)"
    printf "${C_GR}✓ yeniden başlatıldı${C_OF}\n"
  fi
  pause
}

do_semantic() {
  printf "${C_YE}» Python/NLP image'ı yeniden build edilsin mi? (~15-20 dk) (e/h): ${C_OF}"; read -r a
  [ "$a" = "e" ] || { echo "iptal"; pause; return; }
  if ssh "$VPS" "cd '$DIR' && docker compose up -d --build semantic"; then
    log_manual "Python/NLP yeniden build"
  fi
  pause
}

do_backup() {
  printf "${C_CY}» Veritabanı yedeği${C_OF}\n\n"
  if ssh "$VPS" "cd '$DIR' && scripts/ops/backup-db.sh"; then
    log_manual "veritabanı yedeği alındı"
    printf "${C_GR}✓ yedek alındı${C_OF}\n"
  else
    printf "${C_RE}✗ yedek alınamadı${C_OF}\n"
  fi
  pause
}

while true; do
  clear
  printf "${C_CY}┌──────────────────────────────────────────────┐${C_OF}\n"
  printf "${C_CY}│${C_OF}  GEO SaaS — Kontrol Paneli            $(health_dot)  ${C_CY}│${C_OF}\n"
  printf "${C_CY}│${C_OF}  ${C_DI}%s${C_OF}              ${C_CY}│${C_OF}\n" "$API"
  printf "${C_CY}└──────────────────────────────────────────────┘${C_OF}\n"
  printf "  ${C_DI}Son otomatik güncelleme:${C_OF} %s\n" "$(last_auto)"
  printf "  ${C_DI}Son manuel müdahale:${C_OF}     %s\n\n" "$(last_manual)"
  echo "  1) 🚀 Deploy (sunucuyu güncelle)"
  echo "  2) ❤️  Sunucu sağlığı"
  echo "  3) 📜 Loglar"
  echo "  4) 📦 Container durumu"
  echo "  5) 🔄 api+worker yeniden başlat"
  echo "  6) 🐍 Python/NLP yeniden build"
  echo "  7) 💾 Veritabanı yedeği al"
  echo "  0) çıkış"
  echo ""
  read -rp "$(printf "${C_CY}Seçim: ${C_OF}")" c
  case "$c" in
    1) do_deploy ;;
    2) do_health ;;
    3) do_logs ;;
    4) do_ps ;;
    5) do_restart ;;
    6) do_semantic ;;
    7) do_backup ;;
    0|q) clear; exit 0 ;;
    *) ;;
  esac
done
