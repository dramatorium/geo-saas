#!/usr/bin/env bash
# GEO SaaS — YEDEK RESTORE TATBİKATI.
#
# ⚠️⚠️ NEDEN AYRI BİR BETİK, `verify-backup.sh` VARKEN. O betik dosyaya bakıyor:
#    tazelik, boyut, gzip bütünlüğü, ilk 80 satırda `pg_dump` başlığı. Bunların
#    hepsi geçerken dump YİNE DE geri yüklenemez olabilir (yarım kalmış COPY,
#    eksik uzantı, bozuk kısıt, uyumsuz sürüm). Ölçülen gerçek 08-21'de şuydu:
#    yedekler alınıyordu ama HİÇBİRİ hiç geri yüklenmemişti, yani "yedeğimiz var"
#    cümlesinin arkasında bir ölçüm yoktu.
#    Bu betik dump'ı ATILABİLİR bir Postgres'e GERÇEKTEN yüklüyor ve içeriği
#    sorguluyor. Geçerse elimizde yedek değil, DOĞRULANMIŞ RESTORE var.
#
# ⚠️⚠️ ÜRETİM VERİTABANINA DOKUNMUYOR, DOKUNAMAZ. Ayrı bir konteyner, ayrı
#    parola, compose projesinin dışında, HİÇBİR PORT YAYINLANMIYOR (psql
#    `docker exec` ile içeriden çalışıyor) ve kalıcı volume yok. Betik
#    üretim `postgres` servisine tek bir komut bile göndermiyor.
#    ⚠️ Bunu "kolaylık olsun" diye compose'a bağlama; o an tatbikat, felaket
#       senaryosunun kendisi olur.
#
# ⚠️ RTO ÖLÇÜMÜ BURADAN GELİYOR. Restore'un kaç saniye sürdüğü log'a yazılıyor;
#    "30 dakikada geri döneriz" iddiası ancak bu sayı büyüdükçe sınanabilir.
#    Veri büyüdükçe bu süre artar ve hedefi ne zaman kaybettiğimizi burası söyler.
#
# Kullanım (VPS üzerinde):
#   cd /opt/geo-saas && scripts/ops/restore-drill.sh
#   scripts/ops/restore-drill.sh --file backups/geosaas-db-2026....sql.gz
#   scripts/ops/restore-drill.sh --keep    # hata ayıklama: konteyneri bırak
#
# Uyarı kanalları `verify-backup.sh` ile AYNI:
#   ALERT_WEBHOOK_URL / HEALTHCHECK_FAIL_URL
set -uo pipefail

PROJECT_DIR="${GEO_PROJECT_DIR:-/opt/geo-saas}"
BACKUP_DIR="${GEO_BACKUP_DIR:-$PROJECT_DIR/backups}"
DRILL_LOG="${GEO_DRILL_LOG:-/var/log/geosaas-restore-drill.log}"
PG_IMAGE="${GEO_DRILL_PG_IMAGE:-postgres:16}"
KAP="geosaas-restore-drill"
HAZIR_TIMEOUT="${GEO_DRILL_READY_TIMEOUT:-90}"   # saniye
# ⚠️ Beklenen en az tablo sayısı. Prisma şemasında 52 model var; eşik bilerek
#    ALTINDA tutuldu ki model silmek tatbikatı yanlışlıkla kırmızıya çevirmesin,
#    ama yarım restore (birkaç tablo) yakalansın.
MIN_TABLO="${GEO_DRILL_MIN_TABLES:-40}"

dosya=""
keep=0
while [ $# -gt 0 ]; do
  case "$1" in
    --file) dosya="${2:-}"; shift 2 ;;
    --keep) keep=1; shift ;;
    *) echo "bilinmeyen argüman: $1" >&2; exit 2 ;;
  esac
done

notify_fail() {
  local reason="$1"
  printf 'RESTORE DRILL FAILED: %s\n' "$reason" >&2
  if [ -n "${ALERT_WEBHOOK_URL:-}" ]; then
    local body guvenli
    # ⚠️⚠️ JSON KACISI SART (2026-08-22 denetim bulgusu). Govde ham `printf` ile
    #    kuruluyordu ve `$reason` icindeki cift tirnaklar kacirilmiyordu. Postgres
    #    tanimlayicilari HER ZAMAN cift tirnakli yaziyor, yani GERCEK bir restore
    #    hatasi ('ERROR:  relation "User" already exists') GECERSIZ JSON uretiyor,
    #    webhook 400 donuyor ve `|| true` onu yutuyordu. Olculdu:
    #      A) 'Postgres 90 sn icinde hazir olmadi'  -> GECERLI JSON (alarm gider)
    #      B) 'ERROR: relation "User" already exists' -> GECERSIZ JSON (sessiz)
    #    Yani alarm tam da EN COK IHTIYAC DUYULAN senaryoda sessizdi; digerlerinde
    #    calismasi yanlis guven veriyordu.
    guvenli="$(printf '%s' "$reason" | sed -e 's/\\/\\\\/g' -e 's/"/\\"/g' | tr -d '\r' | tr '\n' ' ')"
    body=$(printf '{"text":"🆘 *DB restore tatbikati BASARISIZ*\\n%s","level":"critical","service":"geo-saas"}' "$guvenli")
    # ⚠️ Cikis kodu YUTULMUYOR: alarmin kendisi gitmediyse operator bunu
    #    log'da gormeli, yoksa "alarm kuruldu" yanilgisi surer.
    curl -fsS -m 5 -H 'Content-Type: application/json' -d "$body" "$ALERT_WEBHOOK_URL" >/dev/null 2>&1 \
      || echo "UYARI: alarm webhook'una gonderilemedi (ALERT_WEBHOOK_URL)" >&2
  fi
  if [ -n "${HEALTHCHECK_FAIL_URL:-}" ]; then
    curl -fsS -m 5 "$HEALTHCHECK_FAIL_URL" >/dev/null 2>&1 || true
  fi
  temizle
  exit 1
}

temizle() {
  if [ "$keep" -eq 1 ]; then
    echo "(--keep) konteyner bırakıldı: $KAP  ->  docker rm -f $KAP"
    return
  fi
  docker rm -f "$KAP" >/dev/null 2>&1 || true
  rm -f "${AKIS_HATA:-}" 2>/dev/null || true
}
# ⚠️ TRAP ŞART: betik ortada ölürse (Ctrl+C, OOM, cron kill) atılabilir Postgres
#    ayakta kalır ve bir dahaki tur "isim kullanımda" diye patlar.
trap 'temizle' EXIT INT TERM

cd "$PROJECT_DIR" 2>/dev/null || { echo "proje dizini yok: $PROJECT_DIR" >&2; exit 1; }

# ─── 1) Yedek dosyasını seç ───
if [ -z "$dosya" ]; then
  dosya="$(ls -1t "$BACKUP_DIR"/geosaas-db-*.sql.gz* 2>/dev/null | head -1 || true)"
fi
[ -n "$dosya" ] && [ -f "$dosya" ] || notify_fail "geri yüklenecek yedek bulunamadı ($BACKUP_DIR)"

yas_h=$(( ( $(date +%s) - $(date -r "$dosya" +%s 2>/dev/null || stat -c %Y "$dosya") ) / 3600 ))
boyut="$(du -h "$dosya" | awk '{print $1}')"
echo "Tatbikat dosyası: $dosya ($boyut, $yas_h saat önce)"

# ─── 2) Dump'ı düz SQL akışına çevir ───
# ⚠️ Şifreli yedekte passphrase YOKSA tatbikat YAPILAMAZ ve bu bir BAŞARISIZLIK.
#    `verify-backup.sh` bu durumda yalnız uyarıp geçiyor (orada içerik kontrolü
#    isteğe bağlı); burada geçmek, "doğrulanmış restore" iddiasını boşa çıkarır.
AKIS_HATA="$(mktemp)"
case "$dosya" in
  *.enc)
    [ -n "${GEO_BACKUP_ENC_PASSPHRASE:-}" ] || \
      notify_fail "yedek şifreli ama GEO_BACKUP_ENC_PASSPHRASE yok; restore denenemedi. Dosya: $dosya"
    # ⚠️⚠️ STDERR YUTULMUYOR (2026-08-22 ikinci denetim). Eskiden `2>/dev/null`
    #    idi: yanlış passphrase ya da bozuk gzip, boru hattı psql tarafında
    #    patlayınca "psql restore BAŞARISIZ" gibi görünüyordu ve alarm metni
    #    YANLIŞ HALKAYI suçluyordu. Bu, deponun "sağlayıcı hatasının yutulması"
    #    sınıfının tekrarı. Artık ortak hata dosyasına yazılıyor.
    akis() { openssl enc -d -aes-256-cbc -pbkdf2 -pass env:GEO_BACKUP_ENC_PASSPHRASE -in "$dosya" 2>>"$AKIS_HATA" | gzip -dc 2>>"$AKIS_HATA"; }
    ;;
  *)
    akis() { gzip -dc "$dosya" 2>>"$AKIS_HATA"; }
    ;;
esac

# ─── 3) Atılabilir Postgres ───
# ⚠️⚠️ ÖNCE ÇAKIŞMA KONTROLÜ (08-21 denetim bulgusu). Konteyner adı SABİT ve
#    burada koşulsuz `docker rm -f` vardı: haftalık cron ile elle çalıştırma
#    çakışırsa koşan tatbikatın konteyneri ORTASINDA öldürülüyor, `psql`
#    patlıyor ve yedek SAPASAĞLAMKEN kritik alarm gidiyordu.
#    Sahte kritik alarm, alarm sistemine güveni öldüren hata sınıfı; o yüzden
#    burada BAŞARISIZLIK değil temiz çıkış var (`notify_fail` çağrılmıyor).
# ⚠️⚠️ ÇAKIŞMA KARARI KONTEYNERİN YAŞINA BAKIYOR (2026-08-22 ikinci denetim).
#    08-21'de eklenen kontrol yalnız BAKIYOR, kilit ALMIYORDU: `docker ps` ile
#    `docker rm -f` arasında ikinci bir koşucu geçebiliyor ve koşulsuz `rm -f`
#    birincinin konteynerini öldürüyordu (TOCTOU). Ölçüldü, sahte docker ile:
#      docker ps ... (boş: A henüz run yapmadı)
#      docker rm -f  <- A'nın konteynerini SİLER
#      docker run    -> Conflict, exit 125 -> sahte kritik alarm
#    İkinci ve daha sinsi sorun: `--keep` ile bırakılan bir konteyner SONSUZA
#    kadar ayakta kalıyor ve ondan sonraki HER haftalık tur "atlandı" deyip
#    `exit 0` veriyordu. Restore tatbikatı sessizce durur ve kimse fark etmez.
# ⚠️ ÇÖZÜM: koşan konteyner GENÇSE gerçek bir tatbikattır, atla; ESKİYSE
#    artıktır, temizle ve devam et. Böylece hem çakışma korunuyor hem tatbikat
#    kalıcı olarak susmuyor.
BAYAT_SN="${GEO_DRILL_BAYAT_SN:-7200}"   # 2 saat: en uzun tatbikatın çok üstünde
mevcut_baslangic="$(docker inspect -f '{{.State.StartedAt}}' "$KAP" 2>/dev/null || true)"
if [ -n "$mevcut_baslangic" ] \
   && [ "$(docker inspect -f '{{.State.Running}}' "$KAP" 2>/dev/null || echo false)" = "true" ]; then
  baslangic_sn="$(date -d "$mevcut_baslangic" +%s 2>/dev/null || echo 0)"
  yas_sn=$(( $(date +%s) - baslangic_sn ))
  if [ "$baslangic_sn" -gt 0 ] && [ "$yas_sn" -lt "$BAYAT_SN" ]; then
    echo "Başka bir restore tatbikatı koşuyor ($KAP, ${yas_sn} sn önce başladı); bu tur atlandı."
    keep=1   # ⚠️ trap ÖTEKİNİN konteynerini silmesin
    exit 0
  fi
  echo "UYARI: bayat tatbikat konteyneri bulundu ($KAP, ${yas_sn} sn); temizlenip devam ediliyor." >&2
fi
docker rm -f "$KAP" >/dev/null 2>&1 || true
# ⚠️ Parola her turda RASTGELE ve dışarı hiç çıkmıyor; port da yayınlanmıyor.
drill_pw="$(head -c 24 /dev/urandom | base64 | tr -dc 'A-Za-z0-9' | head -c 24)"
if ! docker run -d --name "$KAP" \
      -e POSTGRES_USER=geosaas -e POSTGRES_PASSWORD="$drill_pw" -e POSTGRES_DB=geosaas \
      "$PG_IMAGE" >/dev/null 2>&1; then
  notify_fail "atılabilir Postgres konteyneri başlatılamadı ($PG_IMAGE)"
fi

# ⚠️⚠️ HAZIRLIK KONTROLÜ `pg_isready` DEĞİL, GERÇEK SORGU (08-21, ilk turda
#    ölçüldü). Resmî postgres imajı açılışta İKİ sunucu çalıştırıyor: önce
#    initdb'nin init betikleri için açtığı GEÇİCİ sunucu, sonra asıl sunucu.
#    `pg_isready` geçici sunucuya bağlanıp "hazır" diyor ama hedef veritabanı
#    henüz YOK; restore o aralığa denk gelince
#    `FATAL: database "geosaas" does not exist` ile patlıyor.
#    Tek güvenilir koşul: hedef veritabanında bir sorgu GERÇEKTEN dönüyor mu.
hazir=0
for _ in $(seq 1 "$HAZIR_TIMEOUT"); do
  if [ "$(docker exec -e PGPASSWORD="$drill_pw" "$KAP" \
        psql -tAq -U geosaas -d geosaas -c 'select 1' 2>/dev/null | tr -d '[:space:]')" = "1" ]; then
    hazir=1; break
  fi
  sleep 1
done
[ "$hazir" -eq 1 ] || notify_fail "atılabilir Postgres $HAZIR_TIMEOUT sn içinde hazır olmadı"
# ⚠️ Geçici sunucu kapanırken bağlantı kabul edebiliyor; asıl sunucunun
#    ayağa kalktığını görmek için kısa bir doğrulama daha.
sleep 2
[ "$(docker exec -e PGPASSWORD="$drill_pw" "$KAP" psql -tAq -U geosaas -d geosaas -c 'select 1' 2>/dev/null | tr -d '[:space:]')" = "1" ] || \
  notify_fail "atılabilir Postgres bağlantısı kararsız (init penceresinde)"

# ─── 4) GERÇEK RESTORE (RTO ölçümü burada) ───
basla=$(date +%s)
hata_dosyasi="$(mktemp)"
# ⚠️ `ON_ERROR_STOP=1` ŞART. Onsuz psql hatalı satırları atlayıp 0 ile çıkıyor,
#    yani YARIM restore "başarılı" görünüyor. Tatbikatın bütün anlamı burada.
if ! akis | docker exec -i -e PGPASSWORD="$drill_pw" "$KAP" \
      psql -v ON_ERROR_STOP=1 -q -U geosaas -d geosaas > "$hata_dosyasi" 2>&1; then
  ozet="$(tail -5 "$hata_dosyasi" | tr '\n' ' ' | cut -c1-400)"
  # ⚠️ Boru hattının İLK halkası (openssl/gzip) patladıysa suçlu psql değil.
  akis_ozet="$(tail -3 "$AKIS_HATA" 2>/dev/null | tr '\n' ' ' | cut -c1-200)"
  rm -f "$hata_dosyasi"
  if [ -n "$akis_ozet" ]; then
    notify_fail "restore BAŞARISIZ (çözme/açma adımı). Dosya: $dosya | akış hatası: $akis_ozet | psql: $ozet"
  fi
  notify_fail "psql restore BAŞARISIZ. Dosya: $dosya | son hata: $ozet"
fi
rm -f "$hata_dosyasi"
sure=$(( $(date +%s) - basla ))

sorgu() { docker exec -e PGPASSWORD="$drill_pw" "$KAP" psql -tAq -U geosaas -d geosaas -c "$1" 2>/dev/null | tr -d '[:space:]'; }

# ─── 5) İÇERİK DOĞRULAMASI ───
# ⚠️ "Restore hata vermedi" YETMEZ: boş bir şema da hatasız yüklenir.
tablo="$(sorgu "select count(*) from information_schema.tables where table_schema='public'")"
[ -n "$tablo" ] || notify_fail "geri yüklenen veritabanı sorgulanamadı"
[ "$tablo" -ge "$MIN_TABLO" ] 2>/dev/null || \
  notify_fail "geri yüklenen şemada yalnız $tablo tablo var (beklenen >= $MIN_TABLO); yarım restore"

# ⚠️ MIGRATION DURUMU. Prisma yarım kalmış migration'ı `finished_at IS NULL`
#    ya da `rolled_back_at` dolu bırakıyor. Böyle bir yedekten dönmek, üretimi
#    bozuk şemayla ayağa kaldırmak demek.
migr_var="$(sorgu "select count(*) from information_schema.tables where table_schema='public' and table_name='_prisma_migrations'")"
if [ "$migr_var" = "1" ]; then
  bozuk="$(sorgu "select count(*) from _prisma_migrations where finished_at is null or rolled_back_at is not null")"
  [ "$bozuk" = "0" ] || notify_fail "yedekte $bozuk adet yarım/geri alınmış migration var; bu yedekten dönmek şemayı bozuk bırakır"
  son_migr="$(docker exec -e PGPASSWORD="$drill_pw" "$KAP" psql -tAq -U geosaas -d geosaas \
    -c "select migration_name from _prisma_migrations order by finished_at desc nulls last limit 1" 2>/dev/null | tr -d '\r' | xargs)"
else
  notify_fail "_prisma_migrations tablosu yok; bu bir Prisma şeması değil ya da restore yarım"
fi

# ⚠️ İŞ VERİSİ VAR MI. Şema dolu ama tablolar boşsa (yanlış veritabanından
#    alınmış dump) restore teknik olarak "başarılı" görünür.
kullanici="$(sorgu 'select count(*) from "User"')"
calisma="$(sorgu 'select count(*) from "Workspace"')"
[ -n "$kullanici" ] && [ "$kullanici" -ge 1 ] 2>/dev/null || \
  notify_fail "geri yüklenen veritabanında hiç kullanıcı yok; yanlış/boş dump"

# ─── 6) GERÇEK PROSEDÜRÜN KOŞULU: DOLU HEDEFE YÜKLEME ───
# ⚠️⚠️ BU ADIM OLMADAN TATBİKAT YANLIŞ ŞEYİ DOĞRULUYORDU (2026-08-22 ikinci
#    denetim, KATASTROFİK bulgu). Buraya kadarki her şey BOŞ bir konteynere
#    yükleme sınıyor. Ama BELGELENMİŞ hiçbir geri yükleme hedefi boş DEĞİL:
#    `docker-compose.yml` api'yi `sh -c "npx prisma migrate deploy && node
#    server.js"` ile açıyor, yani servisler kalkar kalkmaz 52 tablo kuruluyor.
#    `--clean --if-exists` taşımayan bir dump o hedefte şöyle düşüyordu:
#      ERROR:  relation "User" already exists
#      psql cikis kodu 3 (ON_ERROR_STOP=1) -> "üretime yükleme BAŞARISIZ"
#      müşteri verisinin SIFIR satırı gelir.
#    Yani elimizde doğrulanmış restore değil, doğrulanmış BAŞKA BİR ŞEY vardı:
#    "RESTORE DOĞRULANDI" çıktısı gerçek prosedürü hiç sınamıyordu.
#    Çözüm basit ve tam: AYNI dump'ı, AZ ÖNCE DOLDURDUĞUMUZ veritabanına bir kez
#    daha yükle. Dolu hedef koşulu birebir bu.
# ⚠️ Süre RTO'ya KATILMIYOR: RTO ölçümü ilk yüklemede, bu ek bir doğrulama.
#
# ⚠️⚠️ ADIM ZORUNLU DEĞİL, DUMP'IN BİÇİMİNE BAĞLI (2026-08-22 ikinci tur
#    denetimi, KRİTİK gerileme). İlk hâli her dump'ta `notify_fail` çağırıyordu
#    ve iki yıkıcı sonucu vardı:
#      1. `bootstrap-new-host.sh` bu tatbikatı GEÇİLMESİ ZORUNLU kapı olarak
#         kullanıyor. 2026-08-22'den ÖNCE alınmış (yani off-site'taki) her yedek
#         bu adımda düşeceği için VPS öldüğünde kurtarma BAŞLAMADAN bitiyordu.
#         Oysa bootstrap'in kendi hedefi artık BOŞ (yalnız postgres açılıyor) ve
#         eski dump oraya sorunsuz yükleniyor: kapı, gereğinden katı.
#      2. Haftalık cron `--file` olmadan EN YENİ yedeği seçiyor. Geçiş
#         penceresinde `--clean`siz bir yedek seçilirse SAHTE KRİTİK ALARM
#         üretiliyordu, yani bu betiğin kendi yorumunun "alarm sistemine güveni
#         öldüren hata sınıfı" dediği şey.
#    Karar: dump `--clean` imzası taşıyorsa adım ZORUNLU (yeni yedekler için
#    gerçek prosedür koşulu sınanır); taşımıyorsa UYARI olarak raporlanır ve
#    RUNBOOK 4.1'deki `DROP SCHEMA` adımına yönlendirilir.
# ⚠️⚠️ `pipefail` + `head` TUZAGI (2026-08-28 olcumu). Bu kontrol
#    `akis | head -200 | grep -qiE ...` seklindeydi ve `set -o pipefail`
#    yuzunden URETIM BOYUTUNDAKI HER DUMP icin 141 donuyordu: `grep -q`
#    eslesince erken cikiyor, `head` boruyu kapatiyor, `akis` SIGPIPE ile
#    oluyor. Yani `temiz_dump` KALICI OLARAK 0 kaliyordu.
#    SONUC ZINCIRI: asagidaki `if [ "$temiz_dump" -eq 1 ]` hic acilmiyor, yani
#    "dolu hedefe yukleme" ZORUNLU kapisi devre disi. Ikinci yukleme GERCEKTEN
#    basarisiz olsa bile (felaket aninda uretim geri gelmiyorsa) `notify_fail`
#    CAGRILMIYOR; betik "ESKI BICIM (--clean yok)" uyarisi basip devam ediyor ve
#    sonunda "OK: RESTORE DOGRULANDI" yazarak exit 0 veriyor.
#    ⚠️ Bu, 2026-08-22'de KATASTROFIK diye kapatilan bulgunun yeniden acilmasiydi:
#       elde dogrulanmis restore degil, dogrulanmis BASKA BIR SEY vardi.
#       `bootstrap-new-host.sh` bu betigi felaket kurtarmanin GECILMESI ZORUNLU
#       kapisi olarak kullaniyor, yani kapi hep geciyordu.
#    OLCULDU: 500 satirlik dump -> exit 0, 20.000 satirlik -> exit 141.
# ⚠️ COZUM `verify-backup.sh` ile AYNI: ust kismi once degiskene al, sonra ayri
#    bir `grep` calistir.
# ⚠️⚠️ SIGPIPE YINE OLUSUYOR; degisen tek sey durumun okunmamasi. Atamanin
#    kendi cikis kodu 141 kaliyor, o yuzden `|| true` var: ileride `set -e`
#    eklenirse betik `notify_fail`e ulasmadan olmesin.
temiz_dump=0
dump_ustu="$(akis 2>/dev/null | head -200)" || true
if printf '%s' "$dump_ustu" | grep -qiE '^(DROP (TABLE|SCHEMA)|ALTER TABLE .* DROP CONSTRAINT)'; then
  temiz_dump=1
fi
unset dump_ustu

ikinci_hata="$(mktemp)"
: > "$AKIS_HATA"
if ! akis | docker exec -i -e PGPASSWORD="$drill_pw" "$KAP" \
      psql -v ON_ERROR_STOP=1 -q -U geosaas -d geosaas > "$ikinci_hata" 2>&1; then
  ozet2="$(tail -5 "$ikinci_hata" | tr '\n' ' ' | cut -c1-400)"
  rm -f "$ikinci_hata"
  if [ "$temiz_dump" -eq 1 ]; then
    # `--clean` taşıyan bir dump dolu hedefe yüklenememişse GERÇEK arıza.
    notify_fail "DUMP DOLU HEDEFE YÜKLENEMİYOR. Gerçek kurtarma hedefi boş DEĞİL (api açılışta \
prisma migrate deploy koşuyor), yani bu yedekle üretim geri getirilemez. \
Dosya: $dosya | hata: $ozet2"
  fi
  # ⚠️ ESKİ BİÇİM: bu beklenen davranış, arıza DEĞİL. Alarm yok, uyarı var.
  dolu_hedef="ESKİ BİÇİM (--clean yok): yalnız BOŞ hedefe yüklenebilir"
  echo "UYARI: bu yedek dolu hedefe yüklenemiyor (2026-08-22 öncesi biçim)." >&2
  echo "       Geri yüklemeden ÖNCE şemayı düşür (RUNBOOK.md 4.1):" >&2
  echo "       psql -c 'DROP SCHEMA public CASCADE; CREATE SCHEMA public;'" >&2
fi
rm -f "$ikinci_hata"
dolu_hedef="${dolu_hedef:-OK}"

# ⚠️ İkinci yükleme sonrası veri hâlâ tutarlı mı: `--clean` DROP+CREATE yapıyor,
#    yani satır sayıları AYNI kalmalı. Katlanma, dump'ın DROP'suz olduğunu ve
#    verinin iki kez eklendiğini gösterir.
if [ "$dolu_hedef" = "OK" ]; then
  kullanici2="$(sorgu 'select count(*) from "User"')"
  [ "$kullanici2" = "$kullanici" ] || \
    notify_fail "dolu hedefe ikinci yüklemede kullanıcı sayısı değişti ($kullanici -> $kullanici2); dump idempotent değil"
fi

echo "OK: RESTORE DOĞRULANDI"
echo "  dosya          : $dosya ($boyut, $yas_h saat önce)"
echo "  restore süresi : ${sure} sn   <- RTO ölçümü"
echo "  tablo          : $tablo"
echo "  son migration  : ${son_migr:-?}"
echo "  User / Workspace: $kullanici / ${calisma:-?}"
echo "  dolu hedefe yükleme: $dolu_hedef   <- gerçek kurtarma koşulu"

# ⚠️ TREND İÇİN TEK SATIR. RTO'nun veriyle birlikte nasıl büyüdüğünü ancak
#    biriken bu satırlar gösteriyor; tek seferlik çıktı gösteremez.
if [ -w "$(dirname "$DRILL_LOG")" ] 2>/dev/null || [ -w "$DRILL_LOG" ] 2>/dev/null; then
  printf '%s restore_ok sure_sn=%s tablo=%s kullanici=%s calisma=%s yas_saat=%s dosya=%s\n' \
    "$(date -u '+%Y-%m-%dT%H:%M:%SZ')" "$sure" "$tablo" "$kullanici" "${calisma:-0}" "$yas_h" "$(basename "$dosya")" \
    >> "$DRILL_LOG" 2>/dev/null || true
fi
