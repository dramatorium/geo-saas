#!/usr/bin/env bash
# Okami — canlı sağlık denetimi (30 dakikalık döngünün gözü).
#
# NEDEN VAR: 08-08 cutover'ından sonra ön kapı Next, arka taraf Express. İki
# uygulama, tek alan adı. Bir tarafın çökmesi diğerinden görünmüyor — deploy
# sağlık kontrolü bunu üç noktayla çözüyor ama o yalnız DEPLOY ANINDA bakıyor.
# Bu betik iki deploy arasındaki zamanı kapatıyor.
#
# ⚠️ ÇIKTI SÖZLEŞMESİ: sorun yoksa son satır "SONUC: TEMIZ", varsa
#    "SONUC: SORUN n". Döngü bu satıra bakıyor; biçimini değiştirirsen
#    döngünün tetiklemesi de bozulur.
#
# ⚠️ SALT OKUNUR. Burada hiçbir şey düzeltilmez, yeniden başlatılmaz. Teşhis
#    ile müdahale ayrı tutuluyor: otomatik "onarım" yapan bir gözcü, gerçek
#    sorunu maskeleyip sebebi öğrenilemez hâle getiriyor.
set -uo pipefail

B="${OKAMI_URL:-https://www.okamihub.com}"
VPS="${GEO_VPS:-root@187.124.176.114}"
SORUN=0
say() { printf '%s\n' "$*"; }
kotu() { SORUN=$((SORUN + 1)); say "  ✗ $*"; }

say "═══ Okami sağlık denetimi — $(date '+%Y-%m-%d %H:%M') ═══"

# ─────────────────── 1) Yol denetimi ───────────────────
# ⚠️ Her satırdaki beklenen kod BİLİNÇLİ. 308'ler eski .html adreslerinin
#    yeni sayfalara bağlanması; 200'e dönerlerse Google'ın dizinindeki eski
#    adresler taşınmıyor demektir. 404 satırı da kasıtlı: Next'in kendi 404'ü
#    çalışmazsa olmayan adresler Express'in düz 404'üne düşer.
say ""
say "── yollar"
while IFS='|' read -r yol bek; do
  [ -z "$yol" ] && continue
  kod=$(curl -s -o /dev/null -m 20 -w '%{http_code}' "$B$yol" 2>/dev/null)
  if [ "$kod" != "$bek" ]; then kotu "$yol → $kod (beklenen $bek)"; fi
done <<'YOLLAR'
/|200
/sss|200
/kvkk|200
/gizlilik|200
/cerezler|200
/sozlesme|200
/iade|200
/rehber|200
/blog|200
/degisiklikler|200
/basari-hikayeleri|200
/basari-hikayeleri/lagant-yapi|200
/geo/chatgptte-nasil-gorunulur|200
/seo/seo-ve-geo|200
/blog/llms-txt-nedir-ne-ise-yarar|200
/sitemap.xml|200
/robots.txt|200
/llms.txt|200
/api/health|200
/login|200
/dashboard|200
/openapi.json|200
/app.js|200
/cerez.js|200
/kvkk.html|308
/gizlilik.html|308
/sss.html|308
/bulunmayan-sayfa-testi|404
YOLLAR
[ "$SORUN" = "0" ] && say "  ✓ 28 yolun hepsi beklenen kodu döndü"

# ─────────────────── 2) Doğru uygulama cevaplıyor mu ───────────────────
# ⚠️ Bu kontrol olmadan sessiz cutover başarısızlığı görünmez: Caddy her şeyi
#    Express'e verse ana sayfa YİNE 200 döner (eski landing), sadece yeni
#    sayfalar kaybolur. `_next/static` izi, cevabı Next'in ürettiğini doğrular.
# ⚠️⚠️ İÇERİK KONTROLLERİ ÖNCE DEĞİŞKENE ALINIYOR — `curl | grep -q` YAZMA.
#    İlk sürüm öyleydi ve YANLIŞ ALARM ÜRETTİ: `grep -q` eşleşmeyi bulunca
#    boruyu hemen kapatıyor, `curl` SIGPIPE ile ölüyor ve `set -o pipefail`
#    tüm boruyu başarısız sayıyor. Yani kontrol, aradığını BULDUĞUNDA
#    patlıyordu. Üstelik kararsız: küçük cevaplarda curl grep'ten önce
#    bitiyor ve tesadüfen çalışıyor — 17KB'lık `cerez.js`te ise hep patladı.
say ""
say "── hangi uygulama cevaplıyor"
govde=$(curl -s -m 20 "$B/" 2>/dev/null)
case "$govde" in
  *_next/static*) say "  ✓ ana sayfa Next'ten geliyor" ;;
  *) kotu "ana sayfa Next'ten GELMİYOR — Caddy rotası Express'e düşmüş olabilir" ;;
esac
sm=$(curl -s -m 20 "$B/sitemap.xml" 2>/dev/null)
case "$sm" in
  *"okamihub.com/sss<"*) say "  ✓ sitemap Next'in ürettiği sürüm" ;;
  *) kotu "sitemap eski/yanlış — public/sitemap.xml geri gelmiş olabilir" ;;
esac

# ─────────────────── 3) Rıza kapısı ───────────────────
# ⚠️ Google Ads etiketinin RIZASIZ yüklenmemesi KVKK gereği. Etiket doğrudan
#    HTML'e geri konursa (ya da cerez.js bozulursa) bu satır yakalar.
say ""
say "── rıza kapısı"
case "$govde" in
  *googletagmanager*) kotu "HTML'de doğrudan gtag var — etiket rızasız yükleniyor olabilir" ;;
  *) say "  ✓ HTML'de doğrudan gtag yok" ;;
esac
cz=$(curl -s -m 20 "$B/cerez.js" 2>/dev/null)
case "$cz" in
  *AW-18344712328*) say "  ✓ cerez.js ölçüm kimliğiyle yayında" ;;
  *) kotu "cerez.js ulaşılamıyor ya da ölçüm kimliği kayıp" ;;
esac

# ─────────────────── 3b) iyzico üye işyeri koşulları ───────────────────
# ⚠️ İkisi de BAŞVURU KOŞULU, süs değil: "iade şartlarınız web sitenizde yer
#    almalıdır" + "Visa ve MasterCard logolarının web sitenizde yer alması
#    gerekmektedir". Footer'dan biri düşerse inceleme takılır.
say ""
say "── iyzico koşulları"
case "$govde" in
  *iyzico-logo-bandi*) say "  ✓ footer ödeme bandı yayında" ;;
  *) kotu "footer ödeme bandı KAYIP — iyzico üye işyeri koşulu" ;;
esac
case "$govde" in
  *'href="/iade"'*) say "  ✓ footer'da İptal ve İade bağlantısı var" ;;
  *) kotu "footer'da /iade bağlantısı KAYIP — iyzico üye işyeri koşulu" ;;
esac

# ⚠️⚠️ CANONICAL KENDİNİ GÖSTERMELİ — 08-09'da BEŞ SAYFADA BİRDEN BOZUKTU.
#    Kök `layout.tsx` `alternates: { canonical: "/" }` taşıyor ve kendi
#    canonical'ını TANIMLAMAYAN sayfa onu miras alıyor; sonuç Google'a
#    "bu sayfa ana sayfanın kopyası" demek, yani sayfa dizine girmiyor.
#    Sessizce olan bir kusur: sayfa ekranda kusursuz görünüyor.
#    Yeni sayfa eklerken `alternates.canonical` yazmayı atlarsan bu kontrol
#    yakalar.
say ""
say "── canonical (sitemap'teki her sayfa kendini göstermeli)"
kanon_kotu=0
kanon_sayac=0
kanon_liste=""
for u in $(curl -s -m 20 "$B/sitemap.xml" | sed -n 's|.*<loc>\(.*\)</loc>.*|\1|p'); do
  kanon_sayac=$((kanon_sayac+1))
  c=$(curl -s -m 12 "$u" | sed -n 's|.*<link rel="canonical" href="\([^"]*\)".*|\1|p' | head -1)
  # sondaki eğik çizgiyi yok say
  a="${u%/}"; b="${c%/}"
  if [ -z "$c" ]; then
    kanon_kotu=$((kanon_kotu+1)); kanon_liste="$kanon_liste ${u#$B}(YOK)"
  elif [ "$a" != "$b" ]; then
    kanon_kotu=$((kanon_kotu+1)); hedef="${b#$B}"; [ -z "$hedef" ] && hedef="(ana sayfa)"
    kanon_liste="$kanon_liste ${u#$B}→$hedef"
  fi
done
# ⚠️ BOŞ LİSTE = SAHTE ✓. İlk yazımda `$SITE` diye olmayan bir değişken
#    kullanmıştım; curl hiç URL alamadı, döngü hiç dönmedi ve kontrol
#    "✓ hepsi doğru" dedi. Sayaç kontrolü o tuzağı kapatıyor.
if [ "$kanon_sayac" = "0" ]; then
  kotu "canonical kontrolü ÇALIŞMADI — sitemap'ten hiç URL okunamadı"
elif [ "$kanon_kotu" = "0" ]; then
  say "  ✓ $kanon_sayac sayfanın hepsi kendi canonical'ını gösteriyor"
else
  kotu "$kanon_kotu sayfada YANLIŞ canonical:$kanon_liste"
fi

# ─────────────────── 4) Sunucu tarafı ───────────────────
say ""
say "── konteynerler ve kaynaklar"
uzak=$(ssh -o BatchMode=yes -o ConnectTimeout=15 "$VPS" "
  cd /opt/geo-saas 2>/dev/null || exit 9
  printf '%s|' \"\$(docker compose ps --format '{{.Service}}={{.State}}' 2>/dev/null | tr '\n' ' ')\"
  printf '%s|' \"\$(free -m | awk '/^Mem:/{printf \"%d/%d MB\", \$3, \$2}')\"
  df -h / | awk 'NR==2{printf \"%s\", \$5}'
" 2>/dev/null)
if [ -z "$uzak" ]; then
  kotu "VPS'e SSH ile ulaşılamadı"
else
  durum="${uzak%%|*}"; kalan="${uzak#*|}"
  bellek="${kalan%%|*}"; disk="${kalan##*|}"
  # ⚠️ Yine `case` — `grep -q` + `pipefail` tuzağı için yukarıdaki nota bak.
  for s in api landing caddy postgres redis worker; do
    case "$durum" in *"$s=running"*) : ;; *) kotu "$s servisi çalışmıyor" ;; esac
  done
  say "  ✓ bellek $bellek · disk $disk"
  # ⚠️ %85 eşiği: build cache + DB yedekleri disk yiyor. Dolarsa deploy
  #    yarıda kalır ve rollback de yapamaz.
  yuzde="${disk%\%}"
  [ "${yuzde:-0}" -gt 85 ] && kotu "disk %$yuzde — build ve yedekler için yer daralıyor"
fi

# ─────────────────── 5) Yanıt süresi ───────────────────
# ⚠️⚠️ ÜÇ ÖRNEK + ORTANCA — TEK ÖRNEĞE GERİ DÖNME.
#    Önce tek `curl` vardı ve 08-08'de 1,34s okuyup alarm gibi göründü;
#    peş peşe 10 ölçüm yapılınca ortancanın 0,75s, aralığın 0,56–1,18s
#    olduğu görüldü — yani sapma değil, normal kuyruk. Değişkenliğin çoğu
#    AĞ: `/api/health` (render yok) toplam 0,365s, yani gidiş-dönüşün
#    kendisi ~0,3s. Tek örnek hem yanlış alarm üretiyor hem de gerçek bir
#    yavaşlamayı şanslı bir okumayla gizleyebiliyor.
# ⚠️ Ortanca seçildi, ortalama DEĞİL: tek bir kuyruk değeri ortalamayı
#    kaydırıyor, ortancayı kaydırmıyor.
say ""
say "── yanıt süresi"
# ⚠️⚠️ CURL'ÜN ÇIKIŞ KODUNU KONTROL ET — `-m` TEK BAŞINA YETMİYOR.
#    08-08'de bir örnek **956 saniye** okudu ve gözcü 16 dakika asılı kaldı
#    (`örnekler 0.535 0.548 956.577`). `-m 30` verilmişti ama makine uykuya
#    girip uyanınca `time_total` duvar saatini sayıyor ve sınırın çok
#    ötesine çıkabiliyor. 30 dakikada bir çalışan bir döngüde 16 dakikalık
#    takılma kabul edilemez.
#    ⚠️ Ortanca o gün YANLIŞ ALARMI önledi (0,548 raporlandı, TEMIZ) — üç
#       örneğe geçme kararı bu yüzden doğruydu; ama takılmayı önlemedi.
#    Şimdi: `--connect-timeout` + `-m 15`, çıkış kodu kontrolü ve saçma
#    değerlerin ortancaya HİÇ girmemesi.
olc() {
  local s
  s=$(curl -s -o /dev/null --connect-timeout 8 -m 15 -w '%{time_total}' "$B/" 2>/dev/null) || return 1
  # ⚠️ Üst sınır ayrıca elle kontrol ediliyor: uyku/askıya alma sonrası curl
  #    başarıyla dönüp yine de anlamsız bir süre bildirebiliyor.
  awk -v v="$s" 'BEGIN{exit !(v>0 && v<15)}' || return 1
  printf '%s' "$s"
}
ornekler=""; basarisiz=0
for _ in 1 2 3; do
  if o=$(olc); then ornekler="$ornekler $o"; else basarisiz=$((basarisiz + 1)); fi
done
gecerli=$(printf '%s' "$ornekler" | tr ' ' '\n' | sed '/^$/d' | sort -n)
adet=$(printf '%s\n' "$gecerli" | sed '/^$/d' | wc -l | tr -d ' ')
if [ "$adet" = "0" ]; then
  kotu "ana sayfa yanıt süresi ölçülemedi (3 denemenin 3'ü de başarısız)"
  sure=""
else
  # ortanca: 3 geçerli örnekte 2., 2'de 1., 1'de kendisi
  ort=$(( (adet + 1) / 2 ))
  sure=$(printf '%s\n' "$gecerli" | sed -n "${ort}p")
  # ⚠️ `${basarisiz:+…}` KULLANMA: "0" boş DEĞİL, o yüzden hep genişliyor ve
  #    her turda gereksiz "başarısız: 0" yazıyordu. Sayısal kontrol şart.
  if [ "$basarisiz" -gt 0 ]; then
    say "  ana sayfa: ${sure}s (ortanca ·${ornekler} · BAŞARISIZ: $basarisiz/3)"
  else
    say "  ana sayfa: ${sure}s (ortanca ·${ornekler})"
  fi
  [ "$basarisiz" -gt 0 ] && kotu "$basarisiz/3 süre ölçümü başarısız ya da 15sn sınırını aştı"
fi
# ⚠️ 2,5sn eşiği ÖLÇÜLDÜ: ortanca 0,75s, en kötü tek örnek 1,18s. 3sn tek
#    örnek içindi; ortancada 2,5sn zaten üç ölçümün ikisinin bozulması
#    demek, yani gerçek bir sorun.
[ -n "$sure" ] && awk -v s="$sure" 'BEGIN{exit !(s>2.5)}' && kotu "ana sayfa ortanca ${sure}s — ölçülen normal ortanca 0,75s (aralık 0,56-1,18)"

say ""
if [ "$SORUN" = "0" ]; then say "SONUC: TEMIZ"; else say "SONUC: SORUN $SORUN"; fi
exit 0
