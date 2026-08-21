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

# ⚠️⚠️ SAĞLIK KONTROLÜ ÜÇ NOKTALI — TEK NOKTAYA GERİ DÖNME (08-08 cutover).
#    Önceden yalnız `$API/api/health` bakılıyordu ve o adres Caddy'de
#    DOĞRUDAN Express'e gidiyor. Ön kapı Next'e devredildikten sonra bu tek
#    kontrol Next çökse, Caddy rotası bozulsa, ana sayfa 502 verse bile
#    YEŞİL kalırdı: CI "deploy başarılı" der, otomatik rollback hiç çalışmaz.
#      1. /api/health → Express ayakta (panel, API, WP eklentisi)
#      2. /           → ön kapı 200 (Caddy → landing zinciri sağlam)
#      3. /sss        → yalnız Next'in üretebildiği sayfa. Caddy her şeyi
#                       Express'e verse ana sayfa YİNE 200 dönerdi (eski
#                       landing) — sessiz cutover başarısızlığı tam olarak
#                       böyle görünüyor. Bu adım onu yakalıyor.
#
# ⚠️⚠️ ÜÇ NOKTA DA YALNIZCA "HTTP 200 DÖNÜYOR MU" SORUYORDU (08-21'de genişletildi).
#    Üçü de yeşilken şunlar SESSİZCE bozuk olabilirdi ve deploy başarılı sayılır,
#    otomatik geri alma HİÇ çalışmazdı:
#      · Veritabanı ya da Redis erişilemez  -> sayfalar açılır, hiçbir iş koşmaz
#      · Kimlik doğrulama middleware'i düşmüş -> korumalı uçlar HERKESE açık
#      · Panel paketi üretilmemiş            -> giriş yapan kullanıcı boş ekran görür
#    Aşağıdaki üç ek kontrol tam bu üç sınıfı kapatıyor.
durum_kodu() { curl -s -o /dev/null -w '%{http_code}' -m "${2:-10}" "$1" 2>/dev/null; }

saglik_ok() {
  curl -sf -m 8 "$API/api/health" >/dev/null 2>&1 || return 1
  curl -sf -m 10 "$API/" >/dev/null 2>&1 || return 1
  curl -sf -m 10 "$API/sss" >/dev/null 2>&1 || return 1

  # 4. BAĞIMLILIKLAR: /deep veritabanı + Redis + kuyruk gecikmesini ölçüyor ve
  #    DB/Redis düşükse 503 dönüyor. Bu uç zaten VARDI ama deploy onu hiç
  #    çağırmıyordu; yani "site açılıyor, ama hiçbir iş koşmuyor" hâli
  #    başarılı deploy sayılıyordu.
  #    ⚠️ Jeton yoksa ATLANIYOR, deploy DÜŞÜRÜLMÜYOR: kontrol eklendiği gün
  #       GEO_HEALTH_TOKEN üretimde ayarlı değildi ve her deploy'u kırmak,
  #       eklenen korumadan çok daha büyük zarar verirdi. Jeton ayarlanınca
  #       kontrol kendiliğinden devreye giriyor.
  local token="${GEO_HEALTH_TOKEN:-}"
  if [ -z "$token" ] && [ -f "$DIR/.env" ]; then
    token="$(grep -E '^GEO_HEALTH_TOKEN=' "$DIR/.env" | cut -d= -f2- | tr -d '\r')"
  fi
  if [ -n "$token" ]; then
    local deep
    deep="$(curl -s -o /dev/null -w '%{http_code}' -m 15 -H "X-Health-Token: $token" "$API/api/v1/health/deep" 2>/dev/null)"
    # ⚠️⚠️ 401/403 YAPILANDIRMA HATASI, ARIZA DEĞİL — ve bu ayrım pahalıya
    #    öğrenildi (08-21). Kontrol ilk konduğunda ikisi aynı kovadaydı ve
    #    401 yüzünden deploy DÜŞTÜ, geri alma koştu, sonra geri alınan sürüm de
    #    aynı 401'i aldığı için "rollback sonrası DA sağlıksız" alarmı verdi.
    #    Oysa site tamamen ayaktaydı; yanlış olan tek şey jetonun adıydı
    #    (ops betikleri GEO_HEALTH_TOKEN gönderiyor, uygulama HEALTH_CHECK_TOKEN
    #    okuyor; ikisi AYNI değeri taşımak zorunda).
    #    Yapılandırma hatası yüzünden çalışan bir sürümü geri almak, korumanın
    #    kendisinden daha büyük zarar.
    case "$deep" in
      200) : ;;
      401|403)
        echo "  ⚠ /deep $deep — jeton eşleşmiyor. .env'de HEALTH_CHECK_TOKEN," >&2
        echo "     ops tarafında GEO_HEALTH_TOKEN olmalı ve İKİSİ AYNI değer." >&2
        echo "     Bağımlılık kontrolü ATLANDI (deploy düşürülmedi)." >&2
        ;;
      *)
        echo "  ✗ /deep $deep (veritabanı ya da Redis erişilemez)" >&2
        return 1
        ;;
    esac
  else
    echo "  ⚠ GEO_HEALTH_TOKEN yok -> bağımlılık kontrolü ATLANDI (bkz. RUNBOOK.md)" >&2
  fi

  # 5. KİMLİK DOĞRULAMA GERÇEKTEN BAĞLI MI: korumalı bir uç jetonsuz 401
  #    dönmeli. Bu, bugünkü kontrolün TAMAMEN kaçırdığı bir felaket sınıfı:
  #    middleware zinciri bozulup uç herkese açılsa üç HTTP 200 kontrolü de
  #    yeşil kalırdı.
  #    ⚠️ 401 BEKLENİYOR, 200 DEĞİL: burada "başarısız istek" sağlık işaretidir.
  local korumali
  korumali="$(durum_kodu "$API/api/admin/teshis")"
  if [ "$korumali" != "401" ]; then
    echo "  ✗ /api/admin/teshis jetonsuz $korumali döndü (401 bekleniyordu); kimlik doğrulama zinciri bozuk olabilir" >&2
    return 1
  fi

  # 6. PANEL PAKETİ: `/app.js` dokuz parçadan birleştirilip servis ediliyor.
  #    Birleştirme bozulursa dosya ya 404 ya da çok küçük döner; sayfalar 200
  #    verse bile giriş yapan kullanıcı boş ekran görür.
  local paket
  paket="$(curl -s -o /dev/null -w '%{size_download}' -m 15 "$API/app.js" 2>/dev/null)"
  # ⚠️⚠️ SAYISAL OLMAYAN GİRDİ AÇIKÇA REDDEDİLİYOR (08-21 denetim bulgusu).
  #    Önceki hâl `[ ... -lt ... ] 2>/dev/null` idi: sayısal olmayan değerde
  #    `[` hata veriyor, `2>/dev/null` onu gizliyor, koşul FALSE oluyor ve
  #    kontrol SESSİZCE GEÇİYORDU. Sağlık kontrolünde fail-open kabul edilemez:
  #    doğrulayamadığımız şeyi "sağlıklı" saymak, kontrolü hiç koymamaktan beter
  #    çünkü yanlış güven veriyor.
  case "${paket:-}" in
    ''|*[!0-9]*)
      echo "  ✗ /app.js boyutu okunamadı ('${paket:-boş}')" >&2
      return 1 ;;
  esac
  if [ "$paket" -lt 100000 ]; then
    echo "  ✗ /app.js yalnız $paket bayt (panel paketi eksik ya da birleşmemiş)" >&2
    return 1
  fi
  return 0
}

echo "→ [4/4] build (api + landing image) + restart (api + landing + worker)..."
# SADECE api image build edilir (worker aynı `geosaas-app:latest` image'ı paylaşır).
# Eskiden `up -d --build api worker` kullanılıyordu; `--build` başlatılacak TÜM
# servisleri (worker→depends_on semantic dahil) yeniden derliyordu → her deploy'da
# Python NLP semantic'i (pip install ~76s) + render gereksiz rebuild = deploy ~5dk.
# semantic/render NADİREN değişir; güncellemek için manuel:
#   docker compose up -d --build semantic   /   ... render
# ⚠️⚠️ BUILD HATASI SESSİZ GEÇMEZ (08-16'da eklendi). Bu betikte `set -e` YOK
#    (`set -uo pipefail`), yani `docker compose build` başarısız olsa bile betik
#    devam ediyordu: aşağıdaki `up -d` ESKİ imajla konteyneri ayağa kaldırıyor,
#    sağlık kontrolü YEŞİL geçiyor ve CI "deploy başarılı" diyordu. Sonuç: kod
#    hiç değişmemiş oluyor ama kimse fark etmiyor. En kötü hata türü bu, çünkü
#    başarısızlık başarı gibi görünüyor.
#    ⚠️ `set -e` EKLENMEDİ bilerek: betiğin geri kalanı hata kodlarına dayanıyor
#       (sağlık kontrolü, `|| true`lu temizlik adımları) ve global `-e` onları
#       yarıda keserdi. Kapı yalnız build adımlarına konuldu.
#    ⚠️ Burada çıkmak GÜVENLİ: konteynerler HENÜZ yeniden başlatılmadı, yani
#       üretim eski (çalışan) sürümde kalıyor.
if ! docker compose build api; then
  echo "  ❌ BUILD BASARISIZ (api) — deploy DURDURULDU, üretim eski sürümde kaldı."
  exit 1
fi
# ⚠️⚠️ `landing` (Next) BUILD EDİLMEZSE SİTE KOMPLE 502. Caddy ön kapıyı
#    `landing:3100`e veriyor; servis ayakta değilse hiçbir sayfa açılmaz.
#    `semantic`/`render` gibi nadiren değişenlerin aksine landing HER
#    deploy'da yeniden derlenmeli — landing kodu tam da sık değişen kısım.
if ! docker compose build landing; then
  echo "  ❌ BUILD BASARISIZ (landing) — deploy DURDURULDU, üretim eski sürümde kaldı."
  exit 1
fi
docker compose up -d api landing worker || true

# ⚠️ 90 → 150sn: artık iki konteyner ayağa kalkıyor, Next'in soğuk başlangıcı
#    birkaç saniye alıyor.
echo "  · sağlık kontrolü — api + ön kapı + /sss (en fazla ~150sn)..."
ok=0
for i in $(seq 1 30); do
  sleep 5
  if saglik_ok; then ok=1; break; fi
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
docker compose up -d --build api landing worker || true
rok=0
for i in $(seq 1 20); do sleep 5; if saglik_ok; then rok=1; break; fi; done
if [ "$rok" = "1" ]; then
  echo "  ↩️  Önceki sürüme DÖNÜLDÜ ve sağlıklı."
else
  echo "  🆘 Rollback sonrası DA sağlıksız! Acil manuel müdahale gerek."
fi
exit 1
