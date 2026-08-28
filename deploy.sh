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

# ⚠️⚠️ 08-08 CUTOVER: `landing` (Next) DA BURADA. Ön kapı artık o; build
#    edilmezse Caddy ayakta olmayan bir servise proxy'ler ve SİTE KOMPLE
#    502 verir. Express sağlıklı olduğu için eski sağlık kontrolü bunu
#    göremezdi — aşağıdaki iki kapılı kontrol tam bu yüzden var.
# ⚠️ SIRA ÖNEMLİ: önce api, sonra landing. Next açılışta Express'e rewrite
#    yapabildiğini varsayıyor; ters sırada ilk saniyelerde 502 üretiyor.
restart_app() {
  docker compose build api || return 1
  docker compose build landing || return 1
  docker compose stop worker landing api || true
  docker compose rm -f worker landing api || true
  docker compose up -d --no-deps api || return 1
  docker compose up -d --no-deps landing || return 1
  docker compose up -d --no-deps worker
}

# ⚠️⚠️ İKİ KAPILI SAĞLIK KONTROLÜ — TEK KAPIYA GERİ DÖNME.
#    Cutover'dan önce burada yalnız `$API/api/health` vardı ve o adres
#    Caddy'de DOĞRUDAN Express'e gidiyor. Yani Next çökse, Caddy rotaları
#    bozulsa, ana sayfa 502 verse bile bu kontrol YEŞİL kalırdı: deploy
#    "başarılı" der, otomatik rollback HİÇ ÇALIŞMAZDI ve sitenin çöktüğünü
#    ancak bir insan fark ederdi.
#    Artık üç şey birden isteniyor:
#      1. /api/health  → Express ayakta (panel, API, WP eklentisi)
#      2. /            → ön kapı 200 (Caddy → landing zinciri sağlam)
#      3. /sss         → yalnız Next'in üretebildiği bir sayfa; Express'e
#                        düşülseydi 404 gelirdi, yani rotanın DOĞRU tarafa
#                        gittiğini kanıtlıyor
#    ⚠️ 3. adımı silme: 1 ve 2 geçip 3'ün kaldığı gerçek bir senaryo var —
#       Caddy her şeyi Express'e verirse ana sayfa yine 200 döner (eski
#       landing), sadece yeni sayfaların hiçbiri olmaz. Sessiz cutover
#       başarısızlığı tam olarak böyle görünür.
saglik_ok() {
  curl -sf -m 8 "$API/api/health" >/dev/null 2>&1 || return 1
  curl -sf -m 10 "$API/" >/dev/null 2>&1 || return 1
  curl -sf -m 10 "$API/sss" >/dev/null 2>&1 || return 1
  return 0
}

# ⚠️⚠️⚠️ 2026-08-22 OPS SERTLEŞTİRMESİ BU DOSYAYA HİÇ UĞRAMAMIŞTI (08-28 bulgusu).
#    Altı düzeltme yalnız `scripts/ops/deploy-local.sh`e (CI yolu) uygulanmış,
#    operatör menüsünün (`geo.sh` seçenek 1) çağırdığı BU dosya hepsini
#    taşımaya devam ediyordu. CI yolu düzeldiği için kusur GÖRÜNMEZ olmuştu ama
#    menüde bir tuş uzaktaydı. Altısı da aşağıda kapatıldı; gerekçelerin tamamı
#    `deploy-local.sh` içindeki kardeş yorumlarda yazılı.

echo "  · mevcut sürüm yedekleniyor (rollback için)..."
# ⚠️ SIRA: önce yeni kopya, sonra eskisini değiştir. Eskiden `rm -rf` ÖNCE
#    çalışıyordu; rsync o aralıkta düşerse geri dönülecek kopya HİÇ kalmıyordu.
# ⚠️ `backups` ve `node_modules` dışlanıyor: yoksa geri alma kopyası altında
#    düz metin tam veritabanı dökümlerinin İKİNCİ bir kopyası oluşuyordu.
rm -rf "$DIR/../geo-saas-prev.new"; mkdir -p "$DIR/../geo-saas-prev.new"
if ! rsync -a --exclude='.env' --exclude='Caddyfile' --exclude='incoming.tar.gz' \
      --exclude='.git' --exclude='backups' --exclude='node_modules' \
      ./ "$DIR/../geo-saas-prev.new/"; then
  rm -rf "$DIR/../geo-saas-prev.new"
  echo "  ❌ Geri alma kopyası alınamadı; deploy iptal (geri dönülecek kopya olmadan ilerlenmez)."
  exit 1
fi
rm -rf "$DIR/../geo-saas-prev"
mv "$DIR/../geo-saas-prev.new" "$DIR/../geo-saas-prev"

echo "  · pre-deploy veritabanı yedeği alınıyor..."
# ⚠️⚠️ AYRI DİZİN: eski ad `backups/geosaas-db-predeploy-*.sql.gz` idi ve
#    `verify-backup.sh` ile `restore-drill.sh`in globuna UYUYORDU. `ls -1t |
#    head -1` predeploy dosyasını seçtiği için günlük yedek cron'u haftalarca
#    ölü kalsa bile tazelik alarmı hiç çalmazdı.
mkdir -p backups/predeploy
backup="backups/predeploy/predeploy-$(date -u '+%Y%m%dT%H%M%SZ').sql.gz"
# ⚠️ `--clean --if-exists`: geri alma hedefi DOLU (api açılışta migration
#    koşuyor). Bayraksız dump dolu hedefte "relation already exists" ile düşer,
#    yani bu dosyanın ürettiği yedek felaket anında yüklenemezdi.
if docker compose exec -T postgres pg_dump --clean --if-exists -U geosaas -d geosaas </dev/null | gzip -9 > "$backup"; then
  chmod 600 "$backup"
  # ⚠️ Saklama süresi ORTAK değişkenden. Sabit `-mtime +14`, `backup-db.sh`teki
  #    `GEO_BACKUP_KEEP_DAYS` ile çelişiyordu ve desen GÜNLÜK yedekleri de
  #    kapsıyordu: operatör 30 güne çıkarsa her manuel deploy 15-30 gün arası
  #    yedekleri sessizce silerdi.
  find backups/predeploy -type f -name 'predeploy-*.sql.gz' -mtime "+${GEO_BACKUP_KEEP_DAYS:-14}" -delete
  echo "    yedek: $backup"
else
  rm -f "$backup"
  echo "  ❌ DB yedeği alınamadı; deploy iptal."
  exit 1
fi

echo "  · yeni kod açılıyor (.env + Caddyfile korunuyor)..."
tar --exclude='.env' --exclude='Caddyfile' -xzf incoming.tar.gz && rm -f incoming.tar.gz

echo "  · build + restart (api + landing + worker)..."
restart_ok=0
if restart_app; then restart_ok=1; fi

# ⚠️ Süre 90 → 150sn'ye çıkarıldı: artık iki konteyner birden ayağa kalkıyor
#    ve Next'in ilk isteği (soğuk başlangıç) birkaç saniye sürebiliyor.
echo "  · sağlık kontrolü — api + ön kapı + /sss (en fazla ~150sn)..."
ok=0
for i in $(seq 1 30); do
  sleep 5
  if [ "$restart_ok" = "1" ] && saglik_ok; then ok=1; break; fi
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

echo "  ❌ SAĞLIK BAŞARISIZ, OTOMATİK GERİ ALINIYOR (rollback)..."
# ⚠️⚠️ BÜTÜNLÜK KAPISI: kopya yoksa ya da boşsa geri alma İPTAL. `--delete` ile
#    boş bir kaynaktan senkron, üretim ağacını SİLER; yani "geri alıyorum"
#    diyen komut siteyi tamamen yok edebilirdi.
if [ ! -d "$DIR/../geo-saas-prev" ] || [ ! -f "$DIR/../geo-saas-prev/package.json" ]; then
  echo "  🆘 GERİ ALMA İPTAL: geri dönülecek kopya yok ya da eksik. Elle müdahale gerek."
  exit 1
fi
rsync -a --delete --exclude='.env' --exclude='Caddyfile' "$DIR/../geo-saas-prev/" ./
restart_app || true
rok=0
for i in $(seq 1 20); do sleep 5; if saglik_ok; then rok=1; break; fi; done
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
