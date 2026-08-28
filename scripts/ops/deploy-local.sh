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
# ⚠️⚠️ RSYNC ÇIKIŞ KODU KONTROL EDİLİYOR VE KOPYA ATOMİK (2026-08-22 denetim
#    bulgusu). Eski kod önce `rm -rf "$PREV"` yapıp sonra rsync'i KONTROLSÜZ
#    çalıştırıyordu (`set -e` yok). Ölçüldü, izole kum havuzunda rsync
#    "No space left on device" (28) döndürdüğünde:
#      · rsync yarıda kesildi, hata YUTULDU, betik devam etti
#      · sağlık başarısız olunca geri alma `$PREV`i `--delete` ile üretime
#        yazdı ve YARIM kopyada olmayan dosyalar ÜRETİMDEN SİLİNDİ
#      · çalışan eski sürüm zaten `rm -rf` ile yok edilmişti
#    Sonuç: site komple kapalı, geri dönülecek kopya yok. Tek VPS'te disk
#    dolması gerçek bir senaryo ve döngüsel: `docker image prune` yalnız BAŞARI
#    yolunda koşuyor, yani başarısız deploy'lar çöp biriktiriyor, disk doluyor,
#    sonraki başarısız deploy üretim kodunu siliyor.
# ⚠️ ÖNCE YENİ KOPYA, SONRA ESKİYİ DEĞİŞTİR: `$PREV` ancak eksiksiz bir kopya
#    hazır olduğunda değişiyor. Böylece rsync patlarsa elde ÖNCEKİ geçerli
#    yedek duruyor.
rm -rf "$PREV.new"
mkdir -p "$PREV.new"
if ! rsync -a "${RSYNC_EXCLUDES[@]}" "$DIR"/ "$PREV.new"/; then
  rm -rf "$PREV.new"
  echo "❌ mevcut sürüm yedeklenemedi (rsync). Geri alınacak kopya olmadan deploy edilmez." >&2
  exit 1
fi
rm -rf "$PREV"
mv "$PREV.new" "$PREV"

echo "→ [2/4] pre-deploy veritabanı yedeği..."
cd "$DIR"
mkdir -p backups
# ⚠️⚠️ AYRI DİZİN (2026-08-22 denetim bulgusu). Dump eskiden
#    `backups/geosaas-db-predeploy-*.sql.gz` adıyla yazılıyordu ve bu ad,
#    `verify-backup.sh` ile `restore-drill.sh`in globuna (`geosaas-db-*.sql.gz*`)
#    UYUYORDU. Ölçüldü: 20 Ağustos tarihli günlük yedek + 21 Ağustos tarihli
#    predeploy dump varken `ls -1t | head -1` PREDEPLOY dosyasını seçiyor.
#    Sonucu: günlük yedek cron'u haftalarca ölü kalabilir ve `main`'e her push
#    bir predeploy dump ürettiği için "yedek taze" alarmı HİÇ çalmaz.
#    ⚠️ İkinci bedeli: predeploy dump'ları ŞİFRELENMİYOR, yani şifreleme
#       politikası deploy başına bir düz metin tam veritabanı dökümüyle
#       deliniyordu. Ayrı dizin + 600 izni bunu sınırlıyor.
mkdir -p backups/predeploy
backup="backups/predeploy/predeploy-$(date -u '+%Y%m%dT%H%M%SZ').sql.gz"
# ⚠️ `--clean --if-exists`: geri alma hedefi DOLU (api açılışta migration
#    koşuyor). Bayraksız dump dolu hedefte "relation already exists" ile düşer.
if docker compose exec -T postgres pg_dump --clean --if-exists -U geosaas -d geosaas </dev/null | gzip -9 > "$backup"; then
  chmod 600 "$backup"
  # ⚠️ Saklama süresi ORTAK değişkenden (2026-08-22). Sabit `-mtime +14`,
  #    `backup-db.sh`teki `GEO_BACKUP_KEEP_DAYS` ile çelişiyordu: operatör 30
  #    güne çıkarsa `main`e her push 15-30 gün arası yedekleri sessizce silerdi.
  find backups/predeploy -type f -name 'predeploy-*.sql.gz' -mtime "+${GEO_BACKUP_KEEP_DAYS:-14}" -delete
  echo "    yedek: $backup"
else
  rm -f "$backup"
  echo "❌ DB yedeği alınamadı; deploy iptal."
  exit 1
fi

echo "→ [3/4] yeni kod senkronlanıyor (.env + Caddyfile korunuyor)..."
# ⚠️⚠️ ÇIKIŞ KODU KONTROL EDİLİYOR (2026-08-28 bulgusu). Eskiden kontrolsüzdü:
#    disk dolu (ENOSPC) ya da izin hatasında rsync yarıda kesiliyor, hata
#    yutuluyor ve betik devam ediyordu. Sonraki adımda build patlarsa ekrana
#    "üretim eski sürümde kaldı" yazılıyordu ve o cümle O ANDA YANLIŞTI:
#    konteynerler eski imajla koşuyor ama ağaç KARIŞIK durumda kalıyor, üstelik
#    bir sonraki deploy'un `$PREV` yedeği o karışık ağacı fotoğraflıyordu.
# ⚠️ Hemen yukarıdaki YEDEKLEME rsync'i (adım 1) gerekçesi yazılarak zaten
#    kontrol ediliyordu; üretime YAZAN asıl çağrı kontrolsüz kalmıştı.
if ! rsync -a --delete "${RSYNC_EXCLUDES[@]}" "$SRC"/ "$DIR"/; then
  echo "❌ Kod senkronu BAŞARISIZ (disk dolu ya da izin hatası olabilir)." >&2
  echo "   Üretim ağacı YARIM KALMIŞ olabilir; geri alma kopyasından yazılıyor..." >&2
  if [ -d "$PREV" ] && [ -f "$PREV/package.json" ]; then
    rsync -a --delete "${RSYNC_EXCLUDES[@]}" "$PREV"/ "$DIR"/ \
      && echo "   ↩️  Ağaç önceki sürüme döndürüldü." >&2 \
      || echo "   🆘 Geri yazma da başarısız. Elle müdahale gerek." >&2
  else
    echo "   🆘 Geri dönülecek kopya yok. Elle müdahale gerek." >&2
  fi
  exit 1
fi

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
  # ⚠️⚠️ İKİ AD DA OKUNUYOR (2026-08-22 denetim bulgusu). `.env` içinde YALNIZ
  #    `GEO_HEALTH_TOKEN=` aranıyordu, ama uygulamanın okuduğu ad
  #    `HEALTH_CHECK_TOKEN` (`middleware/healthAuth.js`) ve üretim `.env`inde
  #    olan da o. Ölçüldü: gerçekçi bir `.env` ile okunan değer BOŞ, yani
  #    `/deep` bağımlılık kontrolü hiç koşmuyordu. RUNBOOK tablosunda "kapandı"
  #    diye yazılı bir koruma, pratikte kapalıydı.
  #    Bu, tam olarak bu depoda tekrar eden "yanlış alan adı oku, `undefined` al,
  #    sessizce atla" sınıfının ops katmanındaki tekrarı.
  # ⚠️ Değerdeki tırnaklar soyuluyor: `.env`te `HEALTH_CHECK_TOKEN="abc"` yazımı
  #    yaygın ve tırnaklı jeton başlıkta eşleşmez (yine sessiz 401 olurdu).
  local token="${GEO_HEALTH_TOKEN:-}"
  if [ -z "$token" ] && [ -f "$DIR/.env" ]; then
    token="$(grep -E '^(HEALTH_CHECK_TOKEN|GEO_HEALTH_TOKEN)=' "$DIR/.env" \
      | head -1 | cut -d= -f2- | tr -d '\r' | sed -e 's/^"//' -e 's/"$//' -e "s/^'//" -e "s/'$//")"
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
    echo "  ⚠ sağlık jetonu yok (HEALTH_CHECK_TOKEN / GEO_HEALTH_TOKEN) -> bağımlılık kontrolü ATLANDI (bkz. RUNBOOK.md)" >&2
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
# ⚠️⚠️ `|| true` KALDIRILDI (2026-08-22 denetim bulgusu). Ölçüldü: `up`
#    başarısız olduğunda (örn. "driver failed programming external
#    connectivity") ESKİ konteynerler ayakta kaldığı için üç sağlık kontrolü de
#    yeşil dönüyor ve betik "✅ SAĞLIK OK — deploy başarılı" deyip 0 ile
#    çıkıyordu. CI yeşil, kod hiç değişmemiş. Bu dosyanın kendi yorumu
#    (build adımları için) tam olarak "en kötü hata türü bu" diyor; kapı
#    `build`e konmuş, `up`a konmamıştı. Bir güvenlik yaması ya da ödeme
#    düzeltmesi yayına çıktı sanılıp çıkmayabilirdi.
if ! docker compose up -d api landing worker; then
  echo "  ❌ KONTEYNERLER BAŞLATILAMADI (docker compose up) — yeni kod ÇALIŞMIYOR." >&2
  echo "     Sağlık kontrolü ESKİ konteynerlere bakıp yeşil dönerdi; geri alınıyor." >&2
  baslatma_hatasi=1
fi

ok=0
if [ "${baslatma_hatasi:-0}" = "1" ]; then
  # ⚠️ SAĞLIK DÖNGÜSÜ ATLANIYOR: `up` başarısızsa ayakta olan şey ESKİ
  #    konteynerler ve onlara bakan kontrol YEŞİL dönerdi. Yeşil bir kontrol,
  #    "yeni kod koşuyor" demek DEĞİL.
  echo "  · sağlık kontrolü atlandı (konteynerler başlatılamadı)."
else
  # ⚠️ 90 → 150sn: artık iki konteyner ayağa kalkıyor, Next'in soğuk başlangıcı
  #    birkaç saniye alıyor.
  echo "  · sağlık kontrolü — api + ön kapı + /sss (en fazla ~150sn)..."
  for i in $(seq 1 30); do
    sleep 5
    if saglik_ok; then ok=1; break; fi
  done
fi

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
# ⚠️⚠️ GERİ ALMA KAYNAĞI ÖNCE DOĞRULANIYOR (2026-08-22 denetim bulgusu).
#    `rsync --delete` ile yarım bir kaynaktan yazmak, kaynakta OLMAYAN her
#    dosyayı ÜRETİMDEN SİLER. Yedekleme adımı artık kontrol ediliyor (yukarıda),
#    ama disk/izin sorunu başka bir yolla da yarım kopya bırakabilir. Geri alma
#    son çare; son çarenin kendisi zarar veremez olmalı.
#    ⚠️ Kontrol MİNİMUM ama anlamlı: bu üçü yoksa kopya kesinlikle kullanılamaz.
eksik=""
for zorunlu in server.js package.json services; do
  [ -e "$PREV/$zorunlu" ] || eksik="$eksik $zorunlu"
done
if [ -n "$eksik" ]; then
  echo "  🆘 GERİ ALMA İPTAL: yedek kopya eksik ($eksik)." >&2
  echo "     Yarım kaynaktan --delete ile yazmak üretim kodunu SİLERDİ." >&2
  echo "     Üretim şu anki (sağlıksız) sürümde; elle müdahale gerekiyor." >&2
  exit 1
fi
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
