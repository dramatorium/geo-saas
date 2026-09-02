/**
 * Güvenlik başlıkları (helmet). TÜM EXPRESS yanıtlarına uygulanır.
 *
 * ⚠️⚠️ KAPSAM SINIRI (08-08 cutover'ından beri): ön kapı Next. Bu middleware
 *    yalnız Express'in sunduğu yüzeyi kapsıyor (panel, `/login`, `/odeme`,
 *    `/api/*`, `/r/*`); ana sayfa ve ~35 pazarlama/içerik sayfası Next'ten
 *    çıkıyor ve buraya HİÇ uğramıyor. 08-14'e kadar o sayfalarda tek bir
 *    güvenlik başlığı yoktu (ölçüldü); karşılığı `landing/next.config.ts`
 *    içindeki `headers()`. İki taraftaki değerleri birlikte güncelle.
 *
 * Aktif (helmet varsayılanları):
 *   - X-Frame-Options: SAMEORIGIN  → clickjacking (panel iframe'e gömülemez)
 *   - X-Content-Type-Options: nosniff → MIME sniffing
 *   - Referrer-Policy: no-referrer
 *   - X-Powered-By kaldırılır (bilgi sızıntısı), COOP/CORP same-origin, vb.
 *
 * ⚠️⚠️ HSTS BURADA KAPALI (`hsts: false`, 08-14). TLS'i Caddy sonlandırıyor ve
 *    HSTS'i O yazıyor. İkisi birden yazınca canlıda ÇİFT başlık ölçüldü:
 *      strict-transport-security: max-age=31536000                      (Caddy)
 *      strict-transport-security: max-age=31536000; includeSubDomains   (helmet)
 *    ve ikisi ÇELİŞİYORDU: `Caddyfile` `includeSubDomains`i BİLEREK koymuyor
 *    (ileride HTTP konuşan bir alt alan açılırsa tarayıcı onu bir yıl reddeder,
 *    geri alması aylar sürer; gerekçesi Caddyfile'da uzun uzun yazılı).
 *    RFC 6797: tarayıcı İLK başlığı işler, gerisini yok sayar. Bugün ilk sırada
 *    Caddy'ninki geliyor, yani felaket yok, ama hangisinin önce geldiği proxy
 *    davranışına bağlı ve garanti değil. HSTS artık TEK kaynaktan (Caddy).
 * ⚠️ Sonuç: Express'i Caddy'siz/TLS'siz bir yere koyarsan HSTS hiç yazılmaz.
 *    Doğru yer yine ön uçtaki TLS sonlandırıcı; helmet'i geri açma, oradan ver.
 *
 * CSP — SIKILAŞTIRILMIŞ (useDefaults:false). Tailwind Play CDN STATİK derlemeye
 * taşındı (npm run build:css → /tailwind.css) ve TÜM inline <script>'ler harici
 * dosyalara alındı (theme-init.js / landing.js / app.js) → artık katı script-src
 * mümkün:
 *   - script-src 'self'    → SADECE same-origin script; inline/eval/dış-origin BLOKLU
 *                            (enjekte <script> / eval XSS vektörü kapanır — gerçek kazanç)
 *   - style-src 'self' 'unsafe-inline' + fonts.googleapis.com → inline <style>/style=
 *     attribute'ları (57+ kullanım) JS çalıştıramaz → düşük risk; Google Fonts CSS izinli
 *   - font-src 'self' fonts.gstatic.com → font dosyaları
 *   - base-uri 'self'      → enjekte <base href> ile XSS eskalasyonu engellenir
 *   - object-src 'none'    → <object>/<embed>/Flash eklenti vektörü kapatılır
 *   - frame-ancestors 'self' → clickjacking (X-Frame-Options'ın CSP karşılığı)
 *   - form-action 'self'   → enjekte <form> ile dış-origin kimlik sızıntısı engellenir
 * default-src BİLİNÇLİ TANIMSIZ: belirtilmeyen yönergeler (img/connect/media)
 * kısıtsız kalsın → mevcut davranış (GA4 köprüsü, dış görseller vb.) bozulmaz.
 * JSON-LD (<script type="application/ld+json">) veri bloğudur → script-src'den muaf.
 */

import crypto from 'node:crypto';
import helmet from 'helmet';

/* ——— İSTEK BAŞINA CSP NONCE ———
   ⚠️⚠️ NEDEN VAR: iyzico'nun abonelik checkout formu, sunucudan gelen SATIR-İÇİ
      `<script>` bloklarıyla başlatılıyor (`iyziInit = {...}`) — `checkoutFormContent`
      dinamik üretildiği için hash de çıkarılamıyor. Katı `script-src 'self'`
      altında bu bloklar sessizce bloklanıyordu: hata basılmıyor, form da
      açılmıyordu. 08-10'da canlıda ölçüldü.
   ⚠️⚠️ `'unsafe-inline'` ÇÖZÜM DEĞİL: bu dosyanın tüm duruşu onu eklememek
      üzerine kurulu (Google'ın inline bloğu bile same-origin dosyaya taşındı).
      Tek bir ödeme ekranı için politikayı HER sayfada delmek olmaz — nonce
      yalnız bizim bastığımız betiği yetkilendirir.
   ⚠️ `securityHeaders`ten ÖNCE bağlanmalı: helmet yönerge fonksiyonu
      `res.locals.cspNonce`u okuyor, boşsa `'nonce-'` üretip her şeyi bloklar.
   ⚠️ base64 nonce CSP'de tırnak içinde ve OLDUĞU GİBİ geçer; url-safe'e çevirme. */
/**
 * 3DS'in ÇALIŞABİLMESİ İÇİN GEVŞETİLEN TEK SAYFA: `/odeme`.
 *
 * ⚠️⚠️ NEDEN GEREKLİ (08-18, canlıda ölçüldü). Banka kartı Türkiye'de HER ZAMAN
 *    3D Secure istiyor; kredi kartı frictionless geçebiliyor. Bu yüzden canlı
 *    ödemede kredi kartı ÇALIŞTI, banka kartında "3DS penceresi açılmaya
 *    çalışıyor ama açılmıyor" belirtisi çıktı.
 *    3DS akışı iki şey yapıyor ve ikisi de bu politikaya takılıyordu:
 *      · bankanın ACS adresine FORM POST'u   → `form-action 'self'`
 *      · doğrulama ekranını çerçeveye almak  → `frame-src` (tanımsızdı)
 *
 * ⚠️⚠️ NEDEN `https:` ve NEDEN SADECE BU SAYFA. Hedef bankanın ACS adresi ve
 *    Türkiye'deki her bankanın alan adını sayamayız; liste tutmak, bir banka
 *    eklenince ödemenin sessizce kırılması demek olurdu. Bunun karşılığında
 *    izin TEK SAYFAYA hapsediliyor: sitenin geri kalanında `form-action 'self'`
 *    aynen duruyor. O yönergenin var oluş sebebi (enjekte edilmiş bir formla
 *    kimlik bilgisi dış origin'e sızdırmak) korunuyor, çünkü `/odeme` bizim
 *    kendi HTML'imiz ve üzerinde kullanıcı içeriği render edilmiyor.
 *
 * ⚠️ `http:` DAHİL DEĞİL: 3DS akışı https zorunlu, düz http'ye form göndermek
 *    hiçbir durumda meşru değil.
 */
function odemeSayfasiMi(req) {
  const yol = String(req?.path || req?.url || '').split('?')[0];
  return yol === '/odeme' || yol === '/odeme/';
}

export function cspNonce(_req, res, next) {
  res.locals.cspNonce = crypto.randomBytes(16).toString('base64');
  next();
}

export const securityHeaders = helmet({
  // HSTS'i Caddy yazıyor; iki kaynak = çakışan çift başlık (gerekçe dosya başında).
  hsts: false,
  contentSecurityPolicy: {
    useDefaults: false,
    directives: {
      // default-src BİLİNÇLİ tanımsız (img/connect/media kısıtsız kalsın → kırılma yok).
      // Symbol ile helmet'e "default-src'yi bilerek koymuyorum" denir.
      'default-src': helmet.contentSecurityPolicy.dangerouslyDisableDefaultSrc,
      /* Google Ads etiketi (AW-18344712328) için ÜÇ origin gerekiyor — ölçüldü,
         tahmin değil: tarayıcı konsolu yalnız googletagmanager açıkken
         "Refused to load googleads.g.doubleclick.net" verdi.
           googletagmanager      → gtag/js yükleyicisi
           googleads.g.doubleclick.net → dönüşüm / yeniden pazarlama script'i
           www.googleadservices.com    → dönüşüm ölçümü (Ads'in ikinci yolu)
         ⚠️ 'unsafe-inline' BİLEREK EKLENMEDİ. Google'ın verdiği inline başlatma
            bloğu same-origin /gtag-init.js'e taşındı; politika katı kalıyor. */
      /* ⚠️ İYZİCO İKİ AYRI İZİN İSTİYOR, biri diğerinin yerine geçmez:
           nonce            → sunucudan gelen satır-içi `iyziInit` bloğu
           *-static.iyzipay → o bloğun `createTag()` ile indirdiği `bundle.js`
         Bundle'ı YARATAN betik nonce'lu ama YARATILAN betik nonce taşımıyor;
         bu yüzden origin de açıkça listelenmek zorunda.

         ⚠️⚠️ CANLI HOST `static` DEĞİL `cdn` ÇIKTI (08-18, canlıda ölçüldü).
            Bu notun eski hâli "canlıya çevirince `static.iyzipay.com` devreye
            giriyor" diyordu; TAHMİNDİ ve YANLIŞTI. Canlı ödeme denemesinde
            form çizilmedi ve tarayıcı engellenen adresi verdi:
              https://cdn.iyzipay.com/checkoutform/v2/bundle.js
            Yani sandbox `sandbox-static`, canlı `cdn` kullanıyor. Belirti
            aldatıcıydı: checkout BAŞARIYLA başlıyor (token ve form içeriği
            dönüyor, sunucu 201), yalnız bundle indirilemediği için ekran boş
            kalıyor; hiçbir sunucu hatası yok.
         ⚠️ `cdn.iyzipay.com` zaten `font-src`te vardı; script izni AYRI ve
            biri diğerinin yerine geçmiyor.
         ⚠️ Üçü de duruyor: sandbox testi de canlı ödeme de bozulmasın. */
      'script-src': [
        "'self'",
        /* ⚠️ `res.locals?.` — `cspNonce` bağlanmamışsa (ör. middleware'i tek
           başına çağıran test) fırlatmak yerine eşleşmeyen boş nonce üretir:
           politika sıkı kalır, sunucu çökmez. */
        (_req, res) => `'nonce-${res.locals?.cspNonce || ''}'`,
        'https://static.iyzipay.com',
        'https://sandbox-static.iyzipay.com',
        'https://cdn.iyzipay.com',
        'https://www.googletagmanager.com',
        'https://googleads.g.doubleclick.net',
        'https://www.googleadservices.com',
        /* ⚠️ META PİKSELİ (09-02): TEK ORIGIN YETİYOR, Google'ın üç origin'i
           gibi değil: `fbevents.js` buradan iniyor, olayları ise
           `www.facebook.com/tr/`ye GÖRSEL isteğiyle (img beacon) atıyor.
           `img-src` yazılmadığı ve `default-src` bilerek tanımsız olduğu için
           o istek zaten serbest. `default-src` bir gün eklenirse `img-src` ve
           `connect-src` de açıkça listelenmek ZORUNDA, yoksa piksel betiği
           iner ama hiçbir olay çıkmaz (sessiz kırılma, konsolda tek satır).
           ⚠️ Landing tarafında karşılığı YOK ve gerekmiyor: `next.config.ts`
              CSP'si bilerek "güvenli alt-küme" ve `script-src` hiç içermiyor
              (gerekçe orada). */
        'https://connect.facebook.net',
      ],
      'style-src': ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
      /* ⚠️ `cdn.iyzipay.com`: checkout formu fontlarını (Inter) oradan çekiyor.
         Bloklanınca ödeme ÇALIŞIR ama yedek fontla çizilir — canlıda üç ihlal
         ölçüldü. Font kaynağı kod çalıştırmaz; dar ve düşük riskli izin. */
      'font-src': ["'self'", 'https://fonts.gstatic.com', 'https://cdn.iyzipay.com'],
      'base-uri': ["'self'"],
      'object-src': ["'none'"],
      'frame-ancestors': ["'self'"],
      /* ⚠️ 3DS doğrulama ekranı çerçevede açılıyor. Yönerge ÖNCEDEN HİÇ YOKTU
         ve `default-src` de bilerek tanımsız olduğu için çerçeve kısıtsızdı;
         yani asıl engel `form-action`dı. Yine de açıkça yazılıyor: yarın
         `default-src` eklenirse 3DS sessizce kırılmasın. */
      'frame-src': ["'self'", (req) => (odemeSayfasiMi(req) ? 'https:' : "'self'")],
      /* ⚠️⚠️ GEVŞETME YALNIZ `/odeme`DE. Gerekçenin tamamı `odemeSayfasiMi`
         tanımında; özet: banka kartı 3DS'i bankanın ACS adresine form POST'u
         yapıyor ve bu yönerge onu engelliyordu. */
      'form-action': ["'self'", (req) => (odemeSayfasiMi(req) ? 'https:' : "'self'")],
    },
  },
});

export default securityHeaders;
