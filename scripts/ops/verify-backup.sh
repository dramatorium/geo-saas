#!/usr/bin/env bash
# GEO SaaS — gunluk DB yedek DOGRULAMA.
#
# "Yedek aliniyor" yetmez; yedegin GERCEKTEN tazelik + butunluk + icerik
# acisindan gecerli oldugunu dogrular. Basarisizsa uyari kanalina haber verir.
#
# VPS uzerinde (gunluk cron, backup-db.sh'ten birkac dk sonra):
#   cd /opt/geo-saas && scripts/ops/verify-backup.sh
#
# Opsiyonel uyari kanallari:
#   ALERT_WEBHOOK_URL=https://...   (Slack/Discord/genel — JSON POST)
#   HEALTHCHECK_FAIL_URL=https://... (basit ping)
set -uo pipefail

PROJECT_DIR="${GEO_PROJECT_DIR:-/opt/geo-saas}"
BACKUP_DIR="${GEO_BACKUP_DIR:-$PROJECT_DIR/backups}"
FRESH_HOURS="${GEO_BACKUP_FRESH_HOURS:-26}"     # gunluk yedek + tolerans
MIN_BYTES="${GEO_BACKUP_MIN_BYTES:-1000}"        # bos/yarim dump koruma

notify_fail() {
  local reason="$1"
  printf 'BACKUP VERIFY FAILED: %s\n' "$reason" >&2
  if [ -n "${ALERT_WEBHOOK_URL:-}" ]; then
    local body guvenli
    # ⚠️ JSON kacisi: kacislanmamis cift tirnak alarmi sessizce dusuruyordu
    #    (restore-drill.sh ile ayni bulgu, 2026-08-22).
    guvenli="$(printf '%s' "$reason" | sed -e 's/\\/\\\\/g' -e 's/"/\\"/g' | tr -d '\r' | tr '\n' ' ')"
    body=$(printf '{"text":"🆘 *DB yedek dogrulama BASARISIZ*\\n%s","level":"critical","service":"geo-saas"}' "$guvenli")
    curl -fsS -m 5 -H 'Content-Type: application/json' -d "$body" "$ALERT_WEBHOOK_URL" >/dev/null 2>&1 \
      || echo "UYARI: alarm webhook'una gonderilemedi" >&2
  fi
  if [ -n "${HEALTHCHECK_FAIL_URL:-}" ]; then
    curl -fsS -m 5 "$HEALTHCHECK_FAIL_URL" >/dev/null 2>&1 || true
  fi
  exit 1
}

[ -d "$BACKUP_DIR" ] || notify_fail "yedek dizini yok: $BACKUP_DIR"

# 1) En yeni yedek dosyasi.
latest="$(ls -1t "$BACKUP_DIR"/geosaas-db-*.sql.gz* 2>/dev/null | head -1 || true)"
[ -n "$latest" ] || notify_fail "hic yedek dosyasi bulunamadi ($BACKUP_DIR)"

# 2) Tazelik: son FRESH_HOURS icinde uretilmis mi?
now="$(date +%s)"
mtime="$(date -r "$latest" +%s 2>/dev/null || stat -c %Y "$latest" 2>/dev/null || echo 0)"
age_h=$(( (now - mtime) / 3600 ))
if [ "$age_h" -gt "$FRESH_HOURS" ]; then
  notify_fail "en yeni yedek $age_h saat onceki ( > $FRESH_HOURS ); gunluk yedek calismamis olabilir. Dosya: $latest"
fi

# 3) Boyut: bos/yarim mi?
bytes="$(wc -c < "$latest" | tr -d ' ')"
if [ "$bytes" -lt "$MIN_BYTES" ]; then
  notify_fail "yedek cok kucuk ($bytes byte < $MIN_BYTES). Dosya: $latest"
fi

# 4+5) Butunluk + icerik. Sifreli (.enc) yedek once cozulur (passphrase ile).
# ⚠️⚠️ `pipefail` + `head` TUZAGI (2026-08-28 olcumu). Asagidaki icerik
#    kontrolleri `gzip -dc ... | head -N | grep -q ...` seklindeydi ve
#    `set -o pipefail` yuzunden URETIM BOYUTUNDAKI HER YEDEKTE 141 donuyordu:
#    `grep -q` eslesince erken cikiyor, `head` boruyu kapatiyor, `gzip` SIGPIPE
#    ile oluyor (141), `pipefail` onu pipeline durumu yapiyor.
#    OLCULDU (ayni makinede, ayni komut):
#      500 satirlik dosya   -> exit 0   (bore arabellegi yetiyor, gzip bitiyor)
#      20.000 satirlik dosya -> exit 141
#    Yani kontrol KUCUK ORNEKLE denenince "calisiyor" gorunuyor, uretim
#    boyutunda DAIMA kirmizi. Cron 02:35'te kosuyor: ya her gece sahte KRITIK
#    alarm gidiyor (alarm sistemine guveni olduren hata sinifi, bu betigin
#    kardesinin kendi yorumunda yazili), ya da webhook boşsa sinyal sifir bilgi
#    tasiyor ve gercekten bozuk bir yedek ayirt edilemiyor.
# ⚠️ COZUM: pipeline durumuna GUVENME. Ust kismi once bir degiskene al, sonra
#    ayri bir `grep` calistir.
# ⚠️⚠️ DUZELTME: ILK YAZIMDA "SIGPIPE hic olusmuyor" DEDIM, YANLIS. SIGPIPE
#    aynen olusuyor ve atamanin kendi cikis kodu 141 kaliyor; degisen tek sey o
#    durumun OKUNMAMASI. Bugun zararsiz, cunku bu betikte yalniz `set -uo
#    pipefail` var. AMA biri `-e` eklerse (ops sertlestirmesi tam bunu yapiyor)
#    betik `notify_fail`e HIC ULASMADAN 141 ile olur: yedek dogrulamasi sessizce
#    kapanir ve alarm gitmez. Bu yuzden atamanin yanina `|| true` konuldu, yani
#    kural `-e` eklense de fail-closed kalir. `set +o pipefail` ile gecici kapatmak da ise yarardi
#    ama o, ayni dosyadaki BASKA pipeline'lari da savunmasiz birakirdi.
# ⚠️ `dump_ustu` gzip cikisinin ilk N satirini dondurur; gzip patlarsa BOS
#    doner ve cagiran onu "baslik yok" diye ele alir, yani fail-closed.
dump_ustu() {
  # $1: satir sayisi, kalan argumanlar: akisi ureten komut
  local n="$1"; shift
  "$@" 2>/dev/null | head -"$n"
}

case "$latest" in
  *.enc)
    if [ -n "${GEO_BACKUP_ENC_PASSPHRASE:-}" ]; then
      if ! openssl enc -d -aes-256-cbc -pbkdf2 -pass env:GEO_BACKUP_ENC_PASSPHRASE -in "$latest" 2>/dev/null | gzip -t 2>/dev/null; then
        notify_fail "sifreli yedek cozulemedi / gzip butunluk basarisiz (passphrase yanlis olabilir). Dosya: $latest"
      fi
      ust="$(openssl enc -d -aes-256-cbc -pbkdf2 -pass env:GEO_BACKUP_ENC_PASSPHRASE -in "$latest" 2>/dev/null | gzip -dc 2>/dev/null | head -80)" || true
      if ! printf '%s' "$ust" | grep -q 'PostgreSQL database dump'; then
        notify_fail "sifreli yedek icerigi pg_dump basligi tasimiyor (gecerli dump degil). Dosya: $latest"
      fi
    else
      # ⚠️⚠️ ATLAMA DEGIL, BASARISIZLIK (2026-08-22 ikinci denetim). Eskiden
      #    uyarip geciyordu ve betik "OK: yedek dogrulandi" diyordu. Uc kusur
      #    ust uste biniyordu: install-cron dogrulama satirina passphrase'i HIC
      #    vermiyor, burasi passphrase yoksa ATLIYOR, ve `restore-drill` globu
      #    predeploy dump'ini seciyordu. Sonuc: sifreleme acildigi an, off-site'a
      #    (R2) giden TEK artefakt bir kez bile sinanmiyordu. VPS gittiginde elde
      #    kalan tek sey o dosya ve hic acilmamis olurdu.
      #    ⚠️ Bu yuzden "dogrulayamadim" = "dogrulanmadi". Dogrulanmamis yedegi
      #       yesil saymak, kontrolu hic koymamaktan beter: yanlis guven veriyor.
      notify_fail "yedek sifreli (.enc) ama GEO_BACKUP_ENC_PASSPHRASE YOK: icerik dogrulanamadi. Off-site'a giden dosya sinanmamis demektir. Dosya: $latest"
    fi
    ;;
  *)
    gzip -t "$latest" 2>/dev/null || notify_fail "gzip butunluk testi basarisiz. Dosya: $latest"
    ust="$(dump_ustu 80 gzip -dc "$latest")" || true
    if ! printf '%s' "$ust" | grep -q 'PostgreSQL database dump'; then
      notify_fail "yedek icerigi pg_dump basligi tasimiyor (gecerli dump degil). Dosya: $latest"
    fi
    ;;
esac

human="$(du -h "$latest" | awk '{print $1}')"
echo "OK: yedek dogrulandi — $latest ($human, $age_h saat once)"
