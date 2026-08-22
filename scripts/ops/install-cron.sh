#!/usr/bin/env bash
# GEO SaaS production cron helper.
#
# VPS uzerinde calistirilir:
#   cd /opt/geo-saas && scripts/ops/install-cron.sh
set -euo pipefail

PROJECT_DIR="${GEO_PROJECT_DIR:-/opt/geo-saas}"
BACKUP_LOG="${GEO_BACKUP_LOG:-/var/log/geosaas-backup.log}"
HEALTH_LOG="${GEO_HEALTH_LOG:-/var/log/geosaas-health.log}"
VERIFY_LOG="${GEO_VERIFY_LOG:-/var/log/geosaas-backup-verify.log}"
DRILL_LOG="${GEO_DRILL_LOG:-/var/log/geosaas-restore-drill.log}"

# Cron satirlarinin okuyacagi ortam dosyasi.
OPS_ENV="${GEO_OPS_ENV:-/etc/geo-saas-ops.env}"

# ─────────────────────────────────────────────────────────────────────────────
# ⚠️⚠️ DEGERLER .env'DEN DE OKUNUYOR (2026-08-22 denetim bulgusu).
#    Eski surum degiskenleri YALNIZ kabuktan okuyordu, ama RUNBOOK "uretimdeki
#    .env'e GEO_BACKUP_RCLONE_REMOTE ve GEO_BACKUP_ENC_PASSPHRASE ekle, sonra
#    install-cron.sh'i yeniden calistir" diyor. Olculdu (.env dolu, kabuk bos):
#      15 2 * * * cd <proj> && scripts/ops/backup-db.sh >> ...
#      -> sifreleme degiskeni cron satirinda YOK, off-site YOK
#    `backup-db.sh` bos passphrase'te sessizce DUZ .sql.gz yaziyor ve off-site
#    icin "atlandi (yapilandirilmamis)" deyip HIC alarm uretmeden exit 0
#    veriyor. Yani operator RUNBOOK'u harfi harfine uygular, "off-site + sifreli
#    yedek kuruldu" der, ama sunucudan tek bayt cikmaz ve yedekler duz metin
#    kalir. Off-site'in butun amaci sunucunun olmesi; sunucuyla birlikte olen
#    yedek yedek degildir.
# ⚠️ .env KABUGU EZMIYOR: kabukta acikca verilen deger onceliklidir (elle
#    calistirmada operator kasten farkli bir deger vermek isteyebilir).
# ─────────────────────────────────────────────────────────────────────────────
ortamdan_al() {
  local ad="$1"
  # Kabukta zaten varsa dokunma.
  [ -n "${!ad:-}" ] && return 0
  [ -f "$PROJECT_DIR/.env" ] || return 0
  local deger
  deger="$(grep -E "^${ad}=" "$PROJECT_DIR/.env" | head -1 | cut -d= -f2- | tr -d '\r' \
    | sed -e 's/^"//' -e 's/"$//' -e "s/^'//" -e "s/'$//")" || true
  [ -n "$deger" ] && export "$ad=$deger"
  return 0
}

for ad in ALERT_WEBHOOK_URL HEALTHCHECK_FAIL_URL \
          GEO_BACKUP_RCLONE_REMOTE GEO_BACKUP_RSYNC_DEST GEO_BACKUP_ENC_PASSPHRASE \
          GEO_BACKUP_KEEP_DAYS HEALTH_CHECK_TOKEN GEO_HEALTH_TOKEN; do
  ortamdan_al "$ad"
done

# Uygulama HEALTH_CHECK_TOKEN okuyor, ops betikleri GEO_HEALTH_TOKEN gonderiyor;
# ikisi AYNI degeri tasimak zorunda. Biri varsa otekini ondan tureti.
if [ -z "${GEO_HEALTH_TOKEN:-}" ] && [ -n "${HEALTH_CHECK_TOKEN:-}" ]; then
  export GEO_HEALTH_TOKEN="$HEALTH_CHECK_TOKEN"
fi

# ─────────────────────────────────────────────────────────────────────────────
# ⚠️⚠️ SIRLAR CRONTAB'A GOMULMUYOR, AYRI BIR ORTAM DOSYASINA YAZILIYOR
#    (2026-08-22 denetim bulgusu). Eski surum degerleri komut satirina
#    gomuyordu ve iki ayri sonucu vardi:
#
#    1) SIZINTI. cron satiri `/bin/sh -c "<tam satir>"` olarak kosuyor, yani
#       passphrase `ps` ciktisinda gorunuyor; Debian/Ubuntu cron ayrica her
#       kosumda komut satirinin tamamini syslog'a yaziyor. Olculdu:
#         sh -c GEO_BACKUP_ENC_PASSPHRASE='SIR-...' ...
#       Yedek sifrelemesinin amaci "calinan yedek okunamaz olsun" idi;
#       passphrase yedeklerle AYNI makinede, log'da ve `ps`te duruyorsa o amac
#       kalmiyor.
#
#    2) `%` KIRILMASI. crontab(5): komuttaki kacislanmamis `%` satir sonuna
#       cevrilir ve sonrasi stdin'e gider. Olculdu, passphrase 'ab%cdEF12ghIJ34kl':
#         CALISAN: cd <proj> && GEO_BACKUP_ENC_PASSPHRASE='ab
#         sh: -c: line 0: unexpected EOF while looking for matching `''
#       yani YEDEK CRON'U HIC CALISMIYOR. `%` iceren bir passphrase ya da webhook
#       adresi olagandisi degil (URL kodlamasi, rastgele parola ureticileri).
#
#    Ortam dosyasi ikisini birlikte kapatiyor: satirda sir yok, `%` yok.
# ⚠️ chmod 600 + root sahipligi: dosya cron'un okuyacagi tek yer.
# ─────────────────────────────────────────────────────────────────────────────
yaz_ops_env() {
  local t
  t="$(mktemp)"
  # ⚠️⚠️ TEMİZLİK TRAP'İ (2026-08-22 ikinci tur denetimi). `install` başarısız
  #    olup yedek `mv` de patlarsa `set -e` betiği o satırda öldürüyor ve
  #    alttaki `rm -f` HİÇ koşmuyordu. Ölçüldü: yazılamayan bir hedefte betik
  #    1 ile çıkıyor (iyi, "kuruldu sanma" tuzağı yok) ama passphrase düz metin
  #    olarak /tmp'de kalıyor. Değişikliğin bütün amacı "passphrase `ps`te ve
  #    syslog'da durmasın" idi; başarısız bir koşum onu diskte bırakmamalı.
  trap 'rm -f "$t" 2>/dev/null || true' RETURN
  {
    echo "# GEO SaaS ops ortami. install-cron.sh URETIR, ELLE DUZENLEME."
    echo "# Kaynak: kabuk degiskenleri + $PROJECT_DIR/.env"
    for ad in ALERT_WEBHOOK_URL HEALTHCHECK_FAIL_URL \
              GEO_BACKUP_RCLONE_REMOTE GEO_BACKUP_RSYNC_DEST GEO_BACKUP_ENC_PASSPHRASE \
              GEO_BACKUP_KEEP_DAYS GEO_HEALTH_TOKEN; do
      # ⚠️ Tek tirnak icinde ve icerdeki tek tirnak kacisli: deger ne olursa
      #    olsun dosya gecerli kabuk kalir.
      [ -n "${!ad:-}" ] && printf "export %s='%s'\n" "$ad" "$(printf '%s' "${!ad}" | sed "s/'/'\\\\''/g")"
    done
  } > "$t"
  install -m 600 "$t" "$OPS_ENV" 2>/dev/null || { mv "$t" "$OPS_ENV"; chmod 600 "$OPS_ENV"; }
  rm -f "$t" 2>/dev/null || true
}
yaz_ops_env

marker_begin="# GEO-SAAS-OPS-BEGIN"
marker_end="# GEO-SAAS-OPS-END"
tmp="$(mktemp)"

# ⚠️⚠️ ARALIK SILME KAPISI (2026-08-22 denetim bulgusu). `sed "/BEGIN/,/END/d"`
#    END bulunamazsa dosyanin SONUNA kadar siler. Olculdu: END isareti bozulmus
#    bir crontab'da BEGIN'in altindaki KULLANICIYA AIT satirlar (fatura-kes.sh,
#    kritik-is.sh) kayboldu. Kendi blogumuzu temizlerken kullanicinin isini
#    silmek kabul edilemez; iki isaret de yoksa ya da sayilari esit degilse dur.
mevcut="$(crontab -l 2>/dev/null || true)"
bas_sayi="$(printf '%s\n' "$mevcut" | grep -c "^${marker_begin}$" || true)"
son_sayi="$(printf '%s\n' "$mevcut" | grep -c "^${marker_end}$" || true)"
if [ "$bas_sayi" != "$son_sayi" ]; then
  echo "HATA: crontab isaretleri bozuk (BEGIN=$bas_sayi, END=$son_sayi)." >&2
  echo "      Aralik silme kullanicinin kendi cron satirlarini silebilir; durduruldu." >&2
  echo "      'crontab -e' ile isaretleri duzelt, sonra tekrar calistir." >&2
  exit 1
fi
printf '%s\n' "$mevcut" | sed "/^${marker_begin}$/,/^${marker_end}$/d" > "$tmp"

# ⚠️⚠️ RESTORE TATBIKATI HAFTALIK (08-21). `verify-backup.sh` dosyaya bakiyor
#    (tazelik/boyut/gzip/baslik); `restore-drill.sh` dump'i ATILABILIR bir
#    Postgres'e GERCEKTEN yukleyip icerigi sorguluyor. Ikisi ayri sorulara
#    cevap veriyor, biri otekinin yerine gecmez.
#    ⚠️ Neden gunluk degil: tatbikat bir Postgres konteyneri ayaga kaldiriyor ve
#       CPU/RAM tuketiyor. Veri buyudukce sure artar; sikligi artirmadan once
#       /var/log/geosaas-restore-drill.log icindeki sure_sn trendine bak.
#
# ⚠️⚠️ DORT SATIR DA AYNI ORTAM DOSYASINI OKUYOR (2026-08-22). Eskiden her cron
#    satirina AYRI bir degisken kumesi gomuluyordu ve dogrulama satirina
#    `GEO_BACKUP_ENC_PASSPHRASE` HIC verilmiyordu; `verify-backup.sh` passphrase
#    yoksa sifreli yedegin gzip butunlugunu ve pg_dump basligini ATLAYIP
#    "OK: yedek dogrulandi" diyordu. Yani sifreleme acildigi an, off-site'a
#    giden TEK artefakt (.enc) bir kez bile sinanmiyordu.
# ⚠️ SUSLU PARANTEZ SART: `cd D && . env || true; betik` biciminde `cd`
#    basarisiz olsa bile `|| true` zinciri kurtarir ve `;` sonrasi betik YANLIS
#    DIZINDE calisirdi. `{ ...; }` ile kaynak okuma tek bir basarili adima
#    donusuyor, zincir `cd` basarisizsa kopuyor.
kaynak="{ . $OPS_ENV 2>/dev/null || true; } &&"

cat >> "$tmp" <<EOF
$marker_begin
15 2 * * * cd $PROJECT_DIR && $kaynak scripts/ops/backup-db.sh >> $BACKUP_LOG 2>&1
35 2 * * * cd $PROJECT_DIR && $kaynak scripts/ops/verify-backup.sh >> $VERIFY_LOG 2>&1
15 3 * * 0 cd $PROJECT_DIR && $kaynak scripts/ops/restore-drill.sh >> $DRILL_LOG 2>&1
*/5 * * * * cd $PROJECT_DIR && $kaynak scripts/ops/healthcheck.sh --quiet >> $HEALTH_LOG 2>&1
$marker_end
EOF

crontab "$tmp"
rm -f "$tmp"

echo "OK: cron kuruldu"
echo "- Ortam dosyasi: $OPS_ENV (chmod 600; sirlar crontab'a GOMULMUYOR)"
echo "- Gunluk DB yedegi: 02:15 UTC"
echo "- Yedek dogrulama: 02:35 UTC (taze + butunluk + icerik; basarisizsa uyari)"
echo "- Restore TATBIKATI: Pazar 03:15 UTC (gercek geri yukleme + icerik sorgusu + RTO olcumu)"
echo "- Healthcheck: 5 dakikada bir"

# ⚠️ Eksik yapilandirmayi SESSIZ birakma: operatorun "kuruldu" sanip
#    korumasiz kalmasi, bu denetimin en pahali bulgu sinifiydi.
[ -n "${GEO_BACKUP_ENC_PASSPHRASE:-}" ] \
  || echo "  ⚠ GEO_BACKUP_ENC_PASSPHRASE YOK -> yedekler DUZ METIN yazilacak." >&2
[ -n "${GEO_BACKUP_RCLONE_REMOTE:-}${GEO_BACKUP_RSYNC_DEST:-}" ] \
  || echo "  ⚠ off-site hedefi YOK -> yedekler YALNIZ bu sunucuda kalacak (sunucu olurse yedek de oluyor)." >&2
[ -n "${GEO_HEALTH_TOKEN:-}" ] \
  || echo "  ⚠ saglik jetonu YOK -> /deep bagimlilik kontrolu atlanacak." >&2
