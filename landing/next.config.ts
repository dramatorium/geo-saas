import type { NextConfig } from "next";
import path from "node:path";

/* ——— TEK KAPI: 3100 ———
   Kullanıcı "ayrı sunucu olmasın, 3000'i kapat, 3100 olsun" dedi. Express
   tamamen kapatılamaz — `/api/auth/login`, Prisma, oturum, kuyruk hepsi orada.
   Yapılan şey Express'i KULLANICIYA GÖRÜNMEZ kılmak: tarayıcıda yalnız 3100
   açılıyor, Next'in karşılamadığı her yol arka planda Express'e düşüyor.

   ⚠️⚠️ `afterFiles` ŞART, `beforeFiles` DEĞİL. Sıra şu:
     1. Next'in kendi sayfaları ve `public/` dosyaları
     2. (eşleşme yoksa) buradaki yönlendirmeler → Express
   Yani `/login` Next'e taşındığında Next kazanıyor, `/dashboard` hâlâ
   Express'e düşüyor. `beforeFiles` kullanılsaydı Express her şeyi yutardı ve
   Next'in yeni login sayfası hiç görünmezdi.

   ⚠️⚠️ ASIL SEBEP TEK ORIGIN: giriş başarılı olunca token `localStorage`'a
   yazılıp `/dashboard`'a gidiliyor. Login 3100'de, panel 3000'de olsaydı iki
   ayrı origin olurdu, `localStorage` taşınmazdı ve panel kullanıcıyı login'e
   geri atardı. Bu yönlendirme sayesinde ikisi de 3100 origin'inde.

   ⚠️ ÜRETİMDE BUNUN KARŞILIĞI CADDY. Bugün Caddyfile'da Next için rota YOK,
      her şey `api:3000`e gidiyor. Cutover'da aynı "Next önce, kalanı Express"
      sırası Caddy'de kurulmalı; buradaki liste o yapılandırmanın taslağı. */
const EXPRESS = process.env.EXPRESS_ORIGIN || "http://localhost:3000";

/* Express'in sahiplendiği yollar. ⚠️ Next'e bir sayfa taşıdıkça buradan
   ÇIKARMAYA gerek yok — `afterFiles` zaten Next'i öne alıyor. */
const EXPRESS_YOLLARI = [
  "/api/:path*",
  // panel SPA rotaları
  "/dashboard",
  /* ⚠️⚠️ JOKERLER `Caddyfile` İLE HİZALI OLMAK ZORUNDA (2026-08-19 düzeltmesi).
     Caddy `@express` listesinde `/dashboard/*` ve `/admin/*` VARDI, burada
     yalnız tam eşleşme yazıyordu. Bugünkü etkisi sınırlı (Express'in bu iki
     önek altında rotası yok, iki kapı da 404 veriyor; yalnız 404 SAYFASI
     değişiyordu), ama asıl kırılan şey bu dosyanın kendi emniyet sözü:
     "Caddy'de unutulan yol Next'e düşer ve Next onu Express'e iletir, bir hop,
     sessiz kırılma yok." O söz ancak Next listesi Caddy'nin ÜST KÜMESİYSE
     geçerli. Caddy satırı bir gün silinirse bu iki önek Next'in 404'üne
     düşerdi ve sebebi hiçbir yerde görünmezdi.
     Nöbetçi: `test/ikiz-senkronu.test.js` → İKİZ 8 (önek) + İKİZ 8b (genişlik). */
  "/dashboard/:path*",
  /* Kurulum sihirbazının kendi adresi (08-15); panel kabuğunu Express serviyor.
     UYARI: ikizi `server.js` içindeki appShell listesi. Yalnız biri eklenirse
     istek Next'e düşer ve kullanıcı yenileme sonrası 404 görür. */
  "/kurulum",
  "/admin",
  "/admin/:path*",
  /* Content Studio derin bağlantısı; panel kabuğunu Express serviyor.
     UYARI: ikizi `server.js` içindeki appShell listesi. */
  "/studio",
  "/billing",
  "/billing/:path*",
  "/tenant/:path*",
  "/profil",
  /* ⚠️⚠️ DEMO (2026-10-01): `/demo` panel kabuğunu serviyor, yani Express'e
     gitmeli. Ayrımı `panel/08h-demo.js` yapıyor; o adreste panel ağa hiç
     istek atmıyor, kurgu veriyle çalışıyor.
     UYARI: ikizi `server.js` içindeki appShell listesi. Yalnız biri
     eklenirse istek Next'e düşer ve ziyaretçi 404 görür. */
  "/demo",
  /* ⚠️⚠️ `/rehber` VE `/sozlesme` BU LİSTEDE YOK, BİLEREK. İkisinin de Express'te
     bir karşılığı VAR (`public/app.js` → `renderGuide()` / `renderTerms()`) ve
     ikisi de Next'te yeniden yazıldı (`landing/src/app/rehber/page.tsx`,
     `landing/src/app/sozlesme/page.tsx`).
     ⚠️ ESKİ GEREKÇE YANLIŞTI, DÜZELTİLDİ (08-14): burada "listede kalsalardı yeni
        sayfalar hiç görünmezdi" yazıyordu, sonra da `/sozlesme` birkaç satır
        aşağıda listeye GERİ konuyordu, yani yorum kendi kendisiyle çelişiyordu.
        Doğrusu: `afterFiles` dosya sisteminden SONRA çalışıyor, Next'in sayfası
        her hâlükârda kazanır (aynı kural 20 satır yukarıda da yazılı). Bu iki yol
        için liste bugün davranışı HİÇ değiştirmiyor.
     ⚠️⚠️ ASIL GEREKÇE, SESSİZ AYRIŞMA: `/sozlesme` 08-08'de "3100'de 404 veriyor"
        diye listeye alınmıştı ve o gün haklıydı, Next sayfası HENÜZ yoktu. Sayfa
        yazıldıktan sonra girdi ölü ama zararsız değil: Next sayfası bir gün
        silinirse istek SESSİZCE Express'in `renderTerms()` metnine düşer ve aynı
        adres iki farklı Kullanım Şartları gösterir. 08-14 denetiminde tam olarak
        bu ayrışma ölçüldü (panel tarafı `public/app.js`te kapatıldı). Listede
        olmadığı için o senaryoda Next'in 404'ü çıkıyor; yasal metnin sessizce
        eskisine dönmesindense GÖRÜNÜR hata tercih edildi.
     ⚠️ BİLİNÇLİ KAYIP (değişmedi): panelden `/rehber`e giden kullanıcı panel
        kabuğunu ve "Panele dön" bağlantısını değil, landing nav/footer'ını
        görüyor. Eski davranış isteniyorsa Express sürümü DURUYOR, tek yapılacak
        bu iki yolu listeye geri koymak. */
  "/davet",
  // Ödeme kendi çıplak belgesinde (panel kabuğu değil); gerekçe public/odeme.html
  "/odeme",
  "/odeme.js",
  /* Ödeme onay sayfası da çıplak belge (gerekçe public/tesekkur.html).
     ⚠️⚠️ İKİSİ BİRLİKTE OLMAK ZORUNDA. Yalnız `/tesekkur` eklenip `/tesekkur.js`
        unutulursa sayfa açılır ama betik Next'in 404'ünü alır: kullanıcı her
        ödemede "bu sayfa ödeme sonrası açılır" ekranıyla karşılaşır ve Google
        Ads dönüşümü HİÇ gitmez. Sessiz kırılma, ödeme akışı sağlıklı görünür. */
  "/tesekkur",
  "/tesekkur.js",
  /* Yazı paneli (08-15). Blog yazma yüzeyi; Express'te kendi çıplak belgesi var.
     ⚠️⚠️ İKİSİ BİRLİKTE OLMAK ZORUNDA, `/tesekkur` ile aynı tuzak: yalnız
        `/yazipaneli` eklenirse sayfa açılır ama betik Next'in 404'ünü alır ve
        panel bomboş görünür. Belirtisi sessiz. */
  "/yazipaneli",
  "/yazipaneli.js",
  /* Güncellemeler paneli (08-16). Changelog yazma yüzeyi; kullanıcı isteğiyle
     blog panelinden AYRI bir sayfa. Aynı ikili kural burada da geçerli. */
  "/guncellemepaneli",
  "/guncellemepaneli.js",
  // auth akışının Next'e HENÜZ taşınmamış adımları
  /* ⚠️ `/login` BU LİSTEDE KALMALI ta ki Next'te gerçek bir login sayfası
     olana kadar. Bir ara "nasıl olsa Next'e taşıyacağım" diye çıkarılmıştı ve
     sayfa 404 verdi: Next'in sayfası yok, Express'e de düşmüyordu. Next
     sürümü yazıldığı gün buradan çıkar — `afterFiles` zaten Next'i öne alır,
     yani unutulursa da Next kazanır; ama listede DURDUĞU sürece geçiş
     güvenli, çıkarıldığı anda arada boşluk oluşuyor. */
  "/login",
  "/register",
  "/forgot-password",
  "/reset-password",
  "/resend-verification",
  "/verify-email",
  // paylaşılabilir rapor (public, token'lı)
  "/r/:path*",
  /* SPA'nın ihtiyaç duyduğu statikler.
     ⚠️ `/img/:path*` BURADA OLMALI ve GÜVENLİ: `afterFiles` önce Next'in
        `public/img/`ine bakıyor, yalnız orada OLMAYAN dosya Express'e
        düşüyor. Başta "çakışır" diye listeden çıkarılmıştı ve login'deki
        logo ile kurt görseli kırık çıktı (`wolf-auth.webp`,
        `logo-okami-light.svg` Express tarafında duruyor). */
  "/img/:path*",
  /* ⚠️⚠️ `public/` ALTINDAKİ .html DOSYALARI — bunları `express.static`
     yayınlıyor, `server.js`'teki rota dizisinde GÖRÜNMÜYORLAR. Liste o
     diziden çıkarıldığı için üçü de atlanmıştı ve footer'daki KVKK, Gizlilik,
     SSS bağlantıları 3100'de 404 veriyordu (Express'te 200).
     ⚠️ EXPRESS'E YENİ BİR STATİK DOSYA/ROTA EKLERSEN BURAYA DA EKLE. Bu liste
        elle tutuluyor ve sessizce eskiyor — belirtisi "Express'te 200, 3100'de
        404".
     ⚠️ Neden `fallback` ile toptan çözülmedi: `fallback` rewrite'ı Next'in
        bulamadığı HER yolu Express'e gönderir, o zaman gerçekten var olmayan
        adresler Express'in düz 404'ünü görür — yeni yazılan üzgün kurtlu
        `not-found.tsx` devre dışı kalır. Açık liste, o sayfayı korumanın
        bedeli. */
  /* ⚠️ 08-12'DE BURADAN ALTI GİRİŞ ÇIKARILDI, hepsi ESKİ LANDING'e aitti ve
     dosyaları silindi: `/kvkk.html`, `/gizlilik.html`, `/sss.html` (üçü de
     zaten `redirects()` ile Next karşılıklarına 308 gidiyor, yani rewrite'a
     hiç ulaşmıyorlardı), `/landing-theme.js`, `/anim-gate.js` ve `/logo.svg`.
     Kalanlar PANELİN ihtiyacı: `app.js`, `tailwind.css`, `theme-init.js`. */
  "/app.js",
  "/tailwind.css",
  "/theme-init.js",
  "/favicon.svg",

  /* ——— 08-08 CUTOVER'DA EKLENENLER ———
     ⚠️⚠️ BUNLAR OLMADAN GEÇİŞ SESSİZCE KIRIYORDU. Cutover'dan önce ön kapıya
        gelen HER istek Express'e gidiyordu, o yüzden bu adreslerin listede
        olmamasının bir bedeli yoktu. Ön kapı Next'e döndüğü an listede
        olmayan her şey Next'in 404'üne düşüyor — ve bunların Next karşılığı
        YOK. Ölçüldü, hepsi Express'te 200 veriyor.
     ⚠️ `/robots.txt` EN KRİTİĞİ: Next'te `robots.ts` yok. 404 verirse
        tarayıcılara yazdığımız AI motoru kuralları (ve panel/API yüzeylerini
        kapatan Disallow'lar) tamamen kaybolur.
     ⚠️ `/llms.txt` + `/llms-full.txt`: GEO konumlandırmamızın kendi sitede
        uygulanmış hâli. Müşteriye "bunu koy" derken bizde 404 vermesi olmaz.
     ⚠️ `/.well-known/*` altındaki iki dosyayı `server.js` AÇIKÇA tanımlıyor;
        dizin adı nokta ile başladığı için statik listeden de kaçıyor. */
  "/robots.txt",
  "/llms.txt",
  "/llms-full.txt",
  "/.well-known/:path*",
  "/openapi.json",
  "/site.webmanifest",
  /* ⚠️ `/fonts/:path*` KALDIRILDI (08-12): Express'teki `public/fonts/` eski
     landing'in yazı tiplerini taşıyordu ve silindi. Next kendi fontlarını
     `landing/public/fonts/` altından sunuyor; `afterFiles` dosya sisteminden
     SONRA çalıştığı için bu giriş zaten yalnız Next'te BULUNMAYAN bir font
     istendiğinde devreye giriyordu. Panel font dosyası kullanmıyor (sistem
     fontları: `-apple-system, SF Pro…`), yani kimse etkilenmiyor. */
  "/badge/:path*",
  "/downloads/:path*",
  "/mcp",
  /* ⚠️ `/sitemap.xml` BİLEREK LİSTEDE YOK — Next'in `sitemap.ts`i üretiyor
     (11 URL) ve Express'in elle yazılmış 4 URL'lik `public/sitemap.xml`i
     cutover'da SİLİNDİ. Buraya eklersen eski dosya geri kazanır. */
];

const nextConfig: NextConfig = {
  reactStrictMode: true,

  /* ⚠️ `x-powered-by: Next.js` başlığı kapatılıyor (08-18 güvenlik denetimi).
     Tek başına bir açık değil ama saldırgana hangi çatıyı kullandığımızı
     söylüyor ve bu, bilinen çatı zafiyetlerini denemenin ilk adımı. Express
     tarafında aynısını helmet zaten kapatıyor; iki yüzey tutarsızdı. */
  poweredByHeader: false,

  /* ⚠️⚠️ `standalone` ÜRETİM İÇİN ŞART. Next'in varsayılan çıktısı çalışmak
     için `node_modules`ın tamamına ihtiyaç duyuyor; standalone ise yalnız
     gerçekten kullanılan bağımlılıkları izleyip tek başına çalışan bir
     sunucu üretiyor (`.next/standalone/server.js`). Docker imajı bu sayede
     ~1 GB yerine ~200 MB.
     ⚠️ Kaldırırsan `landing/Dockerfile` DERLENİR AMA ÇALIŞMAZ: runner
        aşaması yalnız `.next/standalone`ı kopyalıyor. */
  output: "standalone",
  // Depoda birden fazla lockfile var (kök + landing/); kökü açıkça sabitliyoruz.
  turbopack: { root: path.join(__dirname) },
  images: { formats: ["image/webp"] },

  /* ⚠️⚠️ YÖNLENDİRMELER, `rewrites`TEN ÖNCE ÇALIŞIR — sıralama böyle olmasaydı
     bu iki yol `EXPRESS_YOLLARI` üzerinden eski statik dosyalara giderdi.
     Next'in sırası: headers → redirects → beforeFiles → dosya sistemi →
     afterFiles. Yani buradaki kayıt hem rewrite'ı hem statik dosyayı geçiyor.

     ⚠️ NEDEN KALICI (308) VE NEDEN SİLİNEMEZ: `public/kvkk.html` ve
        `public/gizlilik.html` `<meta name="robots" content="index, follow">`
        taşıyordu ve kendi `.html` adreslerini canonical gösteriyordu — yani
        arama motorlarında bu adreslerle dizine girmiş olabilirler. Yeni sayfalar
        `/kvkk` ve `/gizlilik`te; bağlantı kırmamak için eski adres kalıcı
        olarak yenisine bağlandı. Bu satırları kaldırma.
     ⚠️ `/sss.html` BİLEREK LİSTEDE YOK — onun Next karşılığı henüz yazılmadı,
        hâlâ Express serviyor. Next'e taşındığı gün buraya bir satır daha gelir.
     ⚠️ `EXPRESS_YOLLARI` içinde `/kvkk.html` ve `/gizlilik.html` HÂLÂ duruyor;
        artık ulaşılmaz ama zararsız. Kaldırmak da güvenli, gerekli değil. */
  /* ——— STATİK VARLIK ÖNBELLEĞİ ———
     ⚠️⚠️ NEXT `public/` ALTINI VARSAYILAN OLARAK `max-age=0` İLE SUNUYOR.
        Ölçüldü (08-08, canlı): ana sayfa 4,7 MB ve bunun 4,2 MB'ı video —
        `/vid/sahne.mp4` 3,1 MB · `/vid/kurt.mp4` 732 KB · `/vid/baglanti.webm`
        302 KB — üstelik ÜÇÜ DE her ziyarette yeniden iniyordu. `_next/static`
        altındaki paketler ve fontlar zaten `immutable` (Next onları
        karma-adlandırıyor); önbeleksiz kalan tam olarak `public/` idi.
     ⚠️ SÜRE 30 GÜN, `immutable` DEĞİL. Bu yollar karma-adlı değil, yani aynı
        adrese yeni dosya yazılabiliyor. `immutable` + 1 yıl verilseydi
        değişen bir görsel/video bazı kullanıcılarda bir yıl eski kalırdı.
        30 gün tekrar indirmelerin neredeyse tamamını keserken en kötü
        senaryoyu sınırlı tutuyor.
     ⚠️ Yine de kural geçerli: GÖRSEL/VİDEO DEĞİŞTİĞİNDE DOSYA ADINI DA
        DEĞİŞTİR. Aynı yola yazmak hem bu önbelleği hem `_next/image`
        önbelleğini geçersiz kılmıyor; doğrulamayı ham dosyadan değil
        sayfanın çektiği kaynaktan yap.
     ⚠️ `headers()` yönlendirmelerden ve rewrite'lardan ÖNCE çalışıyor
        (sıra: headers → redirects → beforeFiles → dosya sistemi →
        afterFiles), yani Express'e devredilen yolları etkilemiyor. */
  /* ═══ GÜVENLİK BAŞLIKLARI (08-14, cutover regresyonu kapatıldı) ═══
     ⚠️⚠️ 08-08 CUTOVER'DA SESSİZCE KAYBOLDULAR. Ön kapı Express'ken ana sayfa
        ve tüm pazarlama/içerik sayfaları helmet'ten geçiyordu
        (`middleware/securityHeaders.js`). Ön kapı Next olunca yalnız Express'e
        DEVREDİLEN yollar (`/login`, `/odeme`, `/api/*`) korumalı kaldı; Next'in
        kendi sunduğu ~35 sayfa çıplak kaldı. Canlıda ölçüldü (08-14):
          curl -sD - -o /dev/null https://www.okamihub.com/ → x-frame-options YOK,
          content-security-policy YOK, x-content-type-options YOK,
          referrer-policy YOK. `/login` (Express) ise dördünü de veriyordu.
        Sonuç: ana sayfa ve içerik sayfaları iframe'e gömülebiliyordu.

     ⚠️⚠️ CSP BİLEREK "GÜVENLİ ALT-KÜME", `script-src` YOK. Next'in hidrasyon
        verisi satır-içi `<script>self.__next_f.push(...)` bloklarıyla geliyor;
        `script-src 'self'` yazsaydık HER sayfanın hidrasyonu kırılırdı ve
        karşılığı `'unsafe-inline'` olurdu (Express tarafında bilerek
        reddedilen şey). Doğru karşılık nonce, o da `middleware.ts` ister
        (istek başına nonce üretip Next'e geçirmek), ayrı iş ve ayrı ölçüm.
        Buradaki dört yönerge script'e dokunmadan gerçek saldırıları kapatıyor:
          frame-ancestors 'self' → clickjacking (asıl bulgu)
          base-uri 'self'        → enjekte <base href> ile XSS eskalasyonu
          object-src 'none'      → <object>/<embed> vektörü
          form-action 'self'     → enjekte <form> ile dış-origin veri sızıntısı
        `default-src` YOK: koyulsaydı belirtilmeyen her şey (img/connect/media)
        kısıtlanır, GA4 köprüsü ve dış görseller kırılırdı. Express tarafındaki
        gerekçenin aynısı.

     ⚠️⚠️ HSTS BURADA YOK VE OLMAYACAK. TLS'i Caddy sonlandırıyor ve HSTS'i O
        yazıyor (`Caddyfile`, bilinçli olarak `includeSubDomains`siz). İkinci
        bir kaynaktan yazmak tam olarak 08-14'te ölçülen çift-başlık hatasını
        üretir; RFC 6797 gereği tarayıcı İLK başlığı işler, yani hangisinin
        kazandığı proxy sırasına kalır.

     ⚠️⚠️ KAPSAM TÜM YOLLAR (`/:path*`) VE BU ÇİFT BAŞLIK ÜRETMİYOR; ÖLÇÜLDÜ,
        varsayım değil. Korku şuydu: `headers()` rewrite'tan ÖNCE çalışıyor,
        yani Express'e devredilen yollara da yazar ve helmet'inkiyle çakışır
        (tam olarak 08-14'te bulunan çift-HSTS hatasının aynısı). Yerelde
        ölçüldü (Next 16.2.10, `next start` + Express taklidi bir stub):
          curl -sD - .../login → content-security-policy TEK ve değeri
          Express'in (`script-src 'self'; …`); x-frame-options TEK.
        Sebep: rewrite proxy'si yukarı akış başlıklarını AYNI isimle
        `setHeader` ile yazıyor, yani Next'in yazdığını eziyor (eklemiyor).
        Bu yüzden dar bir dışlama listesi (EXPRESS_YOLLARI'ndan türetilmiş
        negatif ileri-bakış) denendi ve KALDIRILDI: gereksiz karmaşıklıktı ve
        `/img/*` gibi ÇOĞU ZAMAN NEXT'İN sunduğu yolları da kapsam dışı
        bırakıyordu.
     ⚠️ Aynı yola birden çok kural uyarsa Next hepsini BİRLEŞTİRİYOR (ölçüldü):
        `/img/x.webp` hem güvenlik başlıklarını hem 30 günlük Cache-Control'ü
        alıyor, `/_next/static/*.js` güvenlik başlıklarını alırken kendi
        `immutable` cache'ini koruyor.
     ⚠️ Bu blok yalnız NEXT'İN yanıtları için garanti. Express yüzeyini
        (panel, `/login`, `/api/*`) helmet koruyor; iki tarafı da değiştirirken
        değerleri tutarlı tut, yoksa aynı adres tarayıcıya iki farklı politika
        gösterir. */
  async headers() {
    const uzun = [{ key: "Cache-Control", value: "public, max-age=2592000, stale-while-revalidate=86400" }];
    const guvenlik = [
      { key: "Content-Security-Policy", value: "base-uri 'self'; object-src 'none'; frame-ancestors 'self'; form-action 'self'" },
      { key: "X-Frame-Options", value: "SAMEORIGIN" },
      { key: "X-Content-Type-Options", value: "nosniff" },
      { key: "Referrer-Policy", value: "no-referrer" },
    ];
    return [
      { source: "/:path*", headers: guvenlik },
      { source: "/vid/:path*", headers: uzun },
      { source: "/img/:path*", headers: uzun },
      { source: "/fonts/:path*", headers: uzun },
    ];
  },

  async redirects() {
    return [
      { source: "/kvkk.html", destination: "/kvkk", permanent: true },
      { source: "/gizlilik.html", destination: "/gizlilik", permanent: true },
      /* ⚠️ 08-08: `/sss.html` artık Next'teki `/sss` bilgi merkezine gidiyor.
         O adres `public/sitemap.xml`de kayıtlı ve eski sayfa 22 soru
         taşıyordu; bağlantı kırılamazdı. Bu satır gelince `EXPRESS_YOLLARI`
         içindeki `/sss.html` ulaşılmaz oldu (yönlendirmeler rewrite'lardan
         önce çalışıyor), listeden çıkarmak da güvenli ama gerekli değil. */
      { source: "/sss.html", destination: "/sss", permanent: true },
    ];
  },

  async rewrites() {
    return {
      beforeFiles: [],
      afterFiles: EXPRESS_YOLLARI.map((source) => ({
        source,
        destination: `${EXPRESS}${source}`,
      })),
      fallback: [
        /* ⚠️ Next'te de Express'te de olmayan her şey Express'in 404'üne
           değil, NEXT'İN 404'üne düşsün diye burası boş. `not-found.tsx`
           (üzgün kurt) o yüzden çalışıyor. */
      ],
    };
  },
};

export default nextConfig;
