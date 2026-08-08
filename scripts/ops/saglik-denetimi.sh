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
[ "$SORUN" = "0" ] && say "  ✓ 25 yolun hepsi beklenen kodu döndü"

# ─────────────────── 2) Doğru uygulama cevaplıyor mu ───────────────────
# ⚠️ Bu kontrol olmadan sessiz cutover başarısızlığı görünmez: Caddy her şeyi
#    Express'e verse ana sayfa YİNE 200 döner (eski landing), sadece yeni
#    sayfalar kaybolur. `_next/static` izi, cevabı Next'in ürettiğinin kanıtı.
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
say ""
say "── yanıt süresi"
sure=$(curl -s -o /dev/null -m 30 -w '%{time_total}' "$B/" 2>/dev/null)
say "  ana sayfa: ${sure}s"
# ⚠️ 3sn eşiği ölçüme dayanıyor: cutover sonrası normal aralık 0,4–0,8sn.
#    3sn'yi aşması Next'in soğuk başlangıcına ya da kaynak sıkışmasına işaret.
awk -v s="$sure" 'BEGIN{exit !(s>3)}' && kotu "ana sayfa ${sure}s — normal aralık 0,4–0,8s"

say ""
if [ "$SORUN" = "0" ]; then say "SONUC: TEMIZ"; else say "SONUC: SORUN $SORUN"; fi
exit 0
