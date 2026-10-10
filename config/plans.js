/**
 * Server-side billing catalog.
 *
 * Client-supplied prices, limits, or plan values are never trusted. Checkout
 * and provisioning always resolve packageId through this catalog.
 */

/* ⚠️ `contentDrafts` (08-14): içerik taslağı üretimi GERÇEK LLM parası harcıyor
   (site metni çıkarımı + tek üretim çağrısı). Uç eskiden ne plan ne kota kapısı
   taşıyordu; ömür boyu 1 tarama hakkı olan FREE hesap "Toplu taslak" düğmesine
   arka arkaya basarak sınırsız üretim tetikleyebiliyordu.
   ⚠️⚠️ BİRİMİ "ÜRETİM", "TASLAK" DEĞİL (08-14 ikinci tur, denetim bulgusu).
   Bir üretim çağrısı `TASLAK_URETIM_BASINA_TAVAN` kadar taslak yaratır, yani
   PRO'nun 30'u = ayda 30 üretim = en fazla 90 taslak. Sayacı taslağa çevirmedik
   çünkü PARA ÜRETİM BAŞINA yanıyor (üretim başına 1 site çıkarımı + 1 LLM
   çağrısı; taslak sayısı aynı çağrının içinde). Panelde "10 / 30 taslak" yazan
   etiket yanlıştı; kullanım yanıtı artık birimi kendisi söylüyor
   (`services/billing/usageService.js` → `getWorkspaceUsage().contentDrafts.unitLabel`).
   FREE 0 = ücretli özellik (requirePlanFeature falsy'de 403 verir); ücretli
   kademelerde manuel tarama ile AYNI sayı ama AYRI kova, çünkü müşterinin
   sattığımız "manuel tarama" hakkını taslak üretimiyle yemesi şikâyet konusu
   olurdu (COMPARISON'da ortak kova bilinçli, orada ikisi de tarama).
   ⚠️ `taramaSikligi` kademede HER ZAMAN 'HAFTALIK'; 'GÜNLÜK' yalnız Kurumsal
   PAKETİNDE var (aşağıdaki `limitler`). Zamanlayıcı bu alana bakıyor
   (`services/scheduler/dailyScanHeartbeat.js`), yani artık gösterim değil. */
/* Bir içerik-taslağı ÜRETİMİNİN yaratabileceği en fazla taslak sayısı.
   Burada duruyor (services/content/contentDrafts.js'te değil) çünkü hem üretici
   hem kullanım/kota yanıtı okuyor; contentDrafts ↔ usageService arasında karşılıklı
   import (döngü) kurmamak için tek ev bu katalog. */
export const TASLAK_URETIM_BASINA_TAVAN = 3;

/* ───── "HEPSİ" = SONLU BİR SAYI (08-14, rakip kararı) ─────
   Ürün kararı: `yapay-zeka-danismanlik` ve `kurumsal-danismanlik` paketlerinde
   rakip sayısı "hepsi". Kodda BUNU SONSUZ YAPMADIK; gerekçeler ölçüldü:
     ⚠️ `Infinity` JSON'da `null`a dönüyor (`JSON.stringify(Infinity) === 'null'`).
        Limitler panele `/api/tenants/:id` → `planAccess.limits` ve
        `/api/billing/status` → `usage.limits` ile aynen gidiyor; panel aynı alanı
        bazen sayı bazen null görürdü.
     ⚠️ `Number.MAX_SAFE_INTEGER` (usageService'in zamanlanmış tarama için
        kullandığı gösterim) JSON'da sağlam ama `slice(0, MAX)` demek "istekte ne
        gelirse hepsini al" demek: 10.000 satırlık bir gövde 10.000 Competitor
        kaydı + 10.000 tarama işi açardı.
     ⚠️ `0`ı "sınırsız" yapmak İMKÂNSIZ: bu depoda 0 = "hak yok" ve kapılar
        (`middleware/planAccess.js`, `services/billing/usageService.js` →
        `sayisalKota`) 0'ı kapalı sayıyor.
   ÖLÇÜLEN GERÇEK TAVANLAR (bugünkü kod, tahmin değil):
     - otomatik keşif           : en fazla 3 aday (`services/analytics/discoveryEngine.js`)
     - karşılaştırma işi        : yalnız İLK 3 rakibi skorluyor
                                  (`services/analytics/competitorEngine.js` → `slice(0, 3)`)
     - Rakipler ekranı / insights: TAVANSIZ (tarama bitmiş her Competitor satırı)
     - haftalık nöbet           : her Competitor satırı için ayrı atıf taraması
   MALİYET (rakip BAŞINA, haftalık nöbette): 5 sorgu × etkin motor sayısı sağlayıcı
   çağrısı. Prod'da 8 motor tanımlı (Gemini, OpenAI, Perplexity, Claude, AI
   Overview, AI Mode, Copilot, Grok) → rakip başına ~40 çağrı/hafta. 25 rakip =
   ~1.000 çağrı/hafta/site. Sayıyı büyütmeden önce bu çarpımı yeniden yap.
   ⚠️ FREE'de haftalık nöbet zaten kapalı (`scheduledScans:false` →
      `enqueueScheduledCitationScan` rezervasyon alamıyor), yani FREE'nin 1 rakibi
      YALNIZ kurulumda bir kez taranıyor, her hafta değil. */
export const RAKIP_HEPSI = 25;

/* ⚠️ `boostRuns` (08-14 üçüncü tur): Boost/varlık ÜRETİMİ de gerçek LLM parası
   harcıyor ve taslak üretiminde kapatılan sınıf burada AÇIK kalmıştı.
   ÖLÇÜM (enstrümante koşum, sahte sağlayıcı + sahte site; tahmin değil):
     - asset-gen işi (variation YOK) : 1 LLM `generate` (llms.txt) + 9 HTTP çekim
       (robots.txt + 2 sitemap adayı + 6 sayfa; `MAX_SITEMAP_PAGES=6`).
     - asset-gen işi (variation VAR) : 2 LLM çağrısı (varyant anahtar kelime +
       llms.txt) + aynı 9 çekim.
     - haftalık nöbette içerik değiştiyse ek 1 LLM (`refreshTenantFaqs`) + 9 çekim
       (`monitorTenantContent` kendi taramasını yapıyor, asset işi bir daha tarıyor).
     - trend yolu re-boost açarsa ek 1 LLM (`aiStrategist.decideStrategy`).
   Yani tek bir haftalık tur, tenant başına 2-3 LLM çağrısı + ~19 sayfa çekimi
   demek ve bu, ömür boyu 1 tarama hakkı olan FREE hesapta da HER HAFTA dönüyordu.
   ⚠️ BİRİM "ÜRETİM KOŞUSU" (asset-gen işi), varlık sayısı değil: para koşu
      başına yanıyor (bir koşu JSON_LD + LLMS_TXT + META_TAGS'i birlikte yazar).
   ⚠️ FREE 0 = ücretli özellik. FREE'de `scheduledScans:false` ve `injector:false`
      zaten var, yani FREE hesabın haftalık yeniden üretilen varlığı dağıtması
      mümkün değil; üretmek saf maliyetti. Kurulumda üretilen İLK varlık seti
      etkilenmez: `source:'ONBOARDING'` bu kotadan MUAF, çünkü o koşu site
      slotuyla (ONBOARDING kovası) zaten ölçülüyor ve yeni kullanıcı ilk günden
      JSON-LD + llms.txt'siz kalmamalı (bkz. services/boost/boostQuota.js).
   ⚠️ PRO 30 / AGENCY 300 tavanları ölçülen tüketimin üstünde: nöbet tenant
      başına haftada en fazla 1 koşu açıyor (içerik değiştiyse trend re-boost'u
      `suppressReboost` ile susuyor), yani PRO 3 site × ~4,3 hafta ≈ 13,
      AGENCY 25 site × ~4,3 ≈ 108. Tavan normal kullanımı kesmez, kaçak döngüyü
      (retry fırtınası, elle kuyruğa basma) keser. */
/* ⚠️⚠️ RAKİP TAKİBİ İKİ AYRI ANAHTAR (08-14, ürün kararı + maliyet ölçümü):
     `competitorsPerSite` (SAYI)      : kaç rakip TAKİP edilebilir.
     `competitorDiscovery` (BAYRAK)   : rakipleri BİZ mi buluyoruz (LLM parası).
   Neden ayrıldı: karar "FREE pakette sadece ilk 1 rakip görünmeli" idi. Sayıyı
   1 yapmak tek başına `POST /api/tenants/discover-competitors` ucunu da FREE'ye
   AÇARDI, çünkü o uç `competitorsPerSite`e bakıyordu ve falsy kontrolü (0)
   kapıyı tutan tek şeydi.
   ÖLÇÜM (enstrümante koşum, sahte sağlayıcı; gerçek motora çıkılmadı): keşif ucu
   istek başına 1 `generate(..., { grounding:true })` = Google Search grounding'li
   1 Gemini çağrısı; Gemini 429/5xx verirse OpenAI arama modeli
   (arama fiyatlı) ile 1 çağrı daha. Uçta KOTA YOK, yalnız 30/dk'lık JWT hız
   sınırı var → tek FREE hesap teoride 43.200 aramalı çağrı/gün açabilirdi.
   Bu, `contentDrafts` ve `boostRuns`ta üç turdur kapatılan kaçağın aynısı, o
   yüzden keşif FREE'de KAPALI; elle eklenen 1 rakip AÇIK (o bedava).
   ⚠️ Elle eklenen rakip de bedava DEĞİL, sadece FIRSAT MALİYETİ farklı: kurulumda
      rakip başına bir baseline atıf taraması kuyruğa giriyor (5 sorgu × etkin
      motor). FREE'de bu ömür boyu bir kez olur (1 site + zamanlanmış tarama yok).
   ⚠️ Kademede "hepsi" = `RAKIP_HEPSI`; paket daraltması `BILLING_PACKAGES`te
      (`seo-danismanlik` → 3). Kademeyi düşürürsen paket onu geri açamaz. */
/* ⚠️⚠️ AI ÖLÇÜMÜ İKİ AYRI ANAHTAR (08-14, ÜRÜN KARARI, İKİNCİ TUR).
   Kullanıcının SON kararı birebir: **"SEO pakette ai ölçüm olmalı freedeki gibi"**.
   Bir önceki tur "SEO paketinde AI ölçümü YOK" diye kurulmuştu ve reddedildi;
   merdivenin monoton olmaması (₺0 FREE ölçüyor, ₺10.000 SEO ölçmüyor) kabul
   edilmedi. Yeni kural: SEO paketi AI ölçümünü ALIR ama FREE gibi SINIRLI alır.

     `aiVisibility` (BAYRAK)        : AI görünürlük ölçümü BU PLANDA VAR MI.
        Üç kademede de `true`; bugün hiçbir paket kapatmıyor. Kapıların sorduğu
        soru bu: manuel atıf taraması, rakip atıf kıyası, insights'ın AI alanları.
        ⚠️ SİLME: FREE kotası bitmiş kullanıcı ve ileride "ölçümsüz" bir paket
           için tek kapı bu; `aiVisibilityLocked` sözleşmesi de buna bağlı
           (panel ona göre yazıldı, bkz. controllers/insightsController.js).
     `otomatikAiTaramasi` (BAYRAK)  : ATIF taraması HAFTALIK/GÜNLÜK NÖBETTE
        kendiliğinden koşar mı. `seo-danismanlik` bunu `false` yapıyor: o pakette
        AI ölçümü TALEP ÜZERİNE (manuel tarama) çalışıyor, nöbet ise teknik SEO
        taraması koşturuyor (`services/scheduler/nobetKapisi.js` → `olcumModu`).
        ⚠️ AYRI BAYRAK ŞART: tek bayrakla "ölçüm var ama otomatik değil" hâli
           ifade edilemiyordu; `aiVisibility`ye bakan nöbet, SEO paketine haftada
           240 ücretli çağrı açardı (ölçüm aşağıda).
     `rakipAiOlcumu` (BAYRAK)       : RAKİPLERİN atıf skoru ölçülüyor mu (rakip
        başına ayrı tarama). `seo-danismanlik`te `false`.
     `taramaTekrari` (SAYI)         : bir sorgunun MOTOR BAŞINA kaç kez sorulacağı
        (`runsPerQuery`). Kademe 3, `seo-danismanlik` 2. Paket yalnız KISAR
        (`Math.min`), yani buraya 5 yazmak tekrar sayısını artırmaz.
   ÖLÇÜLEN MALİYET (sayaç stub'ı, gerçek motora çıkılmadı; prod'da 8 motor):
     tenant atıf taraması = 5 sorgu × 3 tekrar × 8 motor = 120 sağlayıcı çağrısı
     rakip baseline       = 5 sorgu × 1 tekrar × 8 motor = 40 çağrı (rakip başına)
     kurulum anı          = 120 + (3 rakip × 40) = 240 çağrı, TEK SEFER
     otomatik nöbet açık  = 240 çağrı/HAFTA/site (yani ayda ~1.030)
   ⚠️⚠️ SEO PAKETİNDE TARAMA BAŞINA MALİYET DE DÜŞÜRÜLDÜ (kullanıcı: "seo'da
      çağrıyı azaltsak"). DÖRT KALDIRAÇ ÖLÇÜLDÜ, YALNIZ BİRİ UYGULANDI:
      ✔ UYGULANDI, rakip AI baseline YOK (`rakipAiOlcumu:false`)
          → 3 rakip × 40 = 120 çağrı tasarrufu (tarama başına 240 → 120) ve
            tenant'ın KENDİ skorunun kalitesine ETKİSİ SIFIR. Kalite bedeli
            olmayan tek kaldıraç bu olduğu için önce o seçildi.
          → Rakip kıyası kaybolmuyor, SEO tarafından geliyor
            (`…/competitor-seo`: on-page + SERP + teknik crawl; rakip başına
            1 HTTP çekimi, LLM yok). Kaybolan tek veri "rakip AI'da ne kadar
            alıntılanıyor".
      ✘ UYGULANMADI, tekrar 3 → 2 (`taramaTekrari`): 120 → 80 çağrı kazandırırdı.
          ÖLÇÜLEN BEDEL (Wilson %95, havuzlanmış): gerçek %50'de bant 18 → 21
          puan, gerçek %20'de 14 → 17 puan, MOTOR BAŞINA kırılımda 45 → 53 puan.
          KARAR: 40 çağrı için ürünün en çok bakılan kartını (motor kırılımı)
          bulanıklaştırmaya değmez; birinci kaldıraç zaten maliyeti yarıya
          indirdi. Ayrıca eşit tekrar, paket değiştiren müşterinin ESKİ SKORUYLA
          kıyaslanabilirliğini koruyor (bu depoda motor-seti tuzağı tam olarak
          bu sınıftan). Mekanizma KODDA DURUYOR (kademe 3, paket kısabilir) ve
          kısılırsa panel `measurementScope.narrowedByPlan` ile söylüyor; maliyet
          fırlarsa kaldıraç hazır, sessiz uygulanamaz.
          ⚠️ Tekrar 1 ölçüldü ve ELENDİ: bant 30 puana (motor başına 65) çıkıyor,
             o sayı "ölçüm" adını hak etmiyor.
      ✘ UYGULANMADI, sorgu 5 → 3: yalnız 48 çağrı kazandırıyor ama ürünün ANA
          DEĞERİNİ ("hangi sorguda kaybediyorsun") %40 kısıyor. Kötü takas.
          ⚠️ Sorgu sayısının ZATEN TAVANI VAR: `controllers/queryController.js`
             → `MAX_USER_QUERIES = 8`, yani müşteri listeyi büyütüp maliyeti
             sınırsız artıramıyor (en kötü hâl 8 sorgu).
      ✘ UYGULANMADI, motor 8 → 3: 75 çağrı kazandırırdı, KIYASLANABİLİRLİĞİ
          BOZUYOR (kullanıcı bu riski almadı). Bu depoda ölçülmüş tuzak
          (2026-06-17): motor seti eksilince skor %38'den %20'ye "düştü"
          sanıldı, gerçekte kota bitmişti. Paket kaynaklı daraltma aynı hatayı
          KALICI yapardı: müşteri üst pakete geçince skoru artmış ya da azalmış
          gibi görünür, yükseltme kararını yanlış veriye dayandırırdı.
   PAKET FARKI (bu ayrımın satış karşılığı, aylık ve site başına):
     SEO Paketi  : 2 manuel tarama × 120 = 240 çağrı/ay/site (otomatik YOK;
                         5 sorgu varsayımıyla, tavan 8 sorguda 384)
     Yapay Zeka/Kurumsal: haftalık otomatik (120 + 3 rakip × 40) ≈ 1.030
                         çağrı/ay/site + 30 manuel tarama hakkı
     → site başına ~4,3 kat fark; üst pakete geçme sebebi (otomatik haftalık
       ölçüm + rakip AI ölçümü + öncesi/sonrası + deploy) duruyor.
   ⚠️ FREE (₺0) hâlâ ömür boyu 1 tarama alıyor (`manualScanPeriod:'LIFETIME'` +
      `scheduledScans:false`) ve RAKİP baseline'ı da alıyor: "rakibin %70, sen
      %20" karşılaştırması dönüşümü sağlayan şey ve ömürde BİR KEZ oluyor. SEO
      paketinde aynı satır AYLIK TEKRARLAYAN maliyet olurdu, o yüzden kapalı. */
export const PLAN_LIMITS = Object.freeze({
  FREE: Object.freeze({
    /* ⚠️⚠️ PAKET BAŞINA MOTOR TAVANI (09-03 kullanıcı kararı). Tarama, etkin
       motor listesinden (öncelik sırası: gemini, openai, perplexity, claude,
       ai_overview, ai_mode, copilot, grok) İLK `motorTavani` tanesini
       kullanıyor.
       ⚠️⚠️ BU KARAR DAHA ÖNCE REDDEDİLMİŞTİ VE GEREKÇESİ HÂLÂ GEÇERLİ, bilerek
          alındı: motor seti pakete göre değişince müşterinin skoru PAKET
          DEĞİŞTİRDİĞİNDE de değişiyor ve bu gerçek bir görünürlük değişimi
          DEĞİL. Depoda ölçülmüş tuzak (2026-06-17): motor eksilince skor
          %38'den %20'ye "düştü" sanılmıştı, gerçekte kota bitmişti.
       ⚠️⚠️ BEDELİ KARŞILANIYOR, SESSİZ DEĞİL: tarama kaydı `motorTavani` ve
          `enginesNarrowedByPlan` yazıyor, panel bunu söylüyor. Daraltmayı
          söylemeden yapmak bu üründe kabul edilemez (dürüst ölçüm satıyoruz).
       ⚠️ SIRA ANLAMLI: `ALL_ENGINES` öncelik sırasında ve tavan o sırayı
          kesiyor. Sırayı değiştiren, hangi paketin hangi motoru gördüğünü de
          değiştirir. */
    motorTavani: 8,
    /* ⚠️⚠️ AÇIK LİSTE, TAVAN DEĞİL (2026-09-07 kullanıcı kararı: "ücretsiz
       planda google ai mod da olsun"). Tavan yalnız "öncelik sırasının ilk
       N'i" diyebiliyor ve `ai_mode` o sırada 6.; tavanla vermenin tek yolu
       ücretsiz pakete altı motor açmaktı.
       ⚠️ SIRAYI DEĞİŞTİRMEK ELENDİ: `ai_mode`ı yukarı almak ÜCRETLİ paketlerin
          içeriğini de değiştirirdi (SEO paketi Perplexity'yi kaybederdi).
       ⚠️ `motorTavani` LİSTEYLE TUTARLI KALMAK ZORUNDA (3 = liste uzunluğu):
          o sayı siteye ve fiyat matrisine birebir yansıyor
          (`test/landing-motor-sayisi.test.js`) ve nöbetçi tutarlılığı da
          kolluyor.
       ⚠️⚠️ MALİYET UYARISI: `ai_mode` SerpApi üzerinden çalışıyor ve o hesap
          `ai_overview` + `copilot` ile PAYLAŞILIYOR, yani ücretsiz kayıtlar
          ücretli müşterilerle aynı kotayı yiyor. Ömür boyu 1 tarama x 5 sorgu
          x 3 tekrar = kayıt başına 15 SerpApi çağrısı. `saglayiciFreni.js`
          zaten bu sağlayıcı için yazılmıştı. */
    /* ⚠️⚠️ AÇIK LİSTE KALDIRILDI (2026-10-02). Burada `['gemini','openai','ai_mode']`
       duruyordu; artık HER PAKET 8 motor kullanıyor, yani kısıtlayacak bir şey yok
       ve boş bir liste "hiç motor yok" diye okunabilirdi. Liste geri gelirse
       `motorTavani` ile birebir uzunlukta olmak zorunda (nöbetçi:
       `test/landing-motor-sayisi.test.js`). */
    sites: 1,
    /* ⚠️⚠️ SAYISAL KOTALAR ARTIK KAPI DEĞİL (2026-10-02 kredi sistemi). Bu üç
       alan DURUYOR çünkü panel geçmiş dökümünde hâlâ okunuyor ve bir gün kredi
       dışında bir sınır gerekirse yeri burası; ama işi durduran şey KREDİ
       BAKİYESİ (`services/billing/krediCuzdani.js`, fiyatlar `config/krediler.js`).
       ⚠️⚠️ ÜCRETSİZ KREDİ AYDA BİR YENİLENİYOR (2026-10-03 kullanıcı kararı:
          "ücretsizde ayda 1 yenilensin"). Önce `omurBoyuKredi` idi ve yenileme
          YOKTU; gerekçesi "her ay yeni ölçüm hakkı kazanan ücretsiz hesap
          mıknatıs olmaktan çıkıp bir aboneliğe döner" idi. Karar bilerek
          değiştirildi.
          ⚠️ BEDELİ ÖLÇÜLDÜ VE TEKRAR EDİYOR: 15 kredi = 1 tam ölçüm
             (8 motor × 5 sorgu × 3 tekrar = 120 sağlayıcı çağrısı) + 1 rakip
             karşılaştırması (40 çağrı). Yani ücretsiz hesap başına AYDA ~160
             çağrı; eskiden bu ömür boyu bir kezdi. 1.000 ücretsiz hesap =
             ayda ~160.000 çağrı. Sayıyı büyütmeden önce bu çarpımı yeniden yap.
          ⚠️ `ai_mode` ve `ai_overview` SerpApi üzerinden çalışıyor ve o hesap
             ücretli müşterilerle PAYLAŞILIYOR; tekrar eden ücretsiz yük artık
             o kotayı her ay yiyor. `saglayiciFreni.js` bu sağlayıcı için
             zaten yazılmıştı.
          ⚠️ Geri almak için: `aylikKredi` yerine `omurBoyuKredi` yaz;
             `krediBasla` ve `aylikKredileriYenile` ikisini de tanıyor. */
    manualScans: 1,
    /* ⚠️⚠️ DÖNEM AYLIK OLDU (2026-10-03, kredi yenilemesiyle BİRLİKTE). Bu alan
       artık KAPI DEĞİL (kapı kredide, `operationQuota`), yalnız kullanım
       dökümünün dönem anahtarını belirliyor. 'LIFETIME' kalsaydı kredi her ay
       yenilenirken panel "toplam 12 ölçüm" derdi: iki yüzey iki ayrı dönemden
       konuşurdu.
       ⚠️ SİTE SLOTU HÂLÂ ÖMÜR BOYU ve o AYRI bir şey (`onboardingOmurBoyuMu`):
          1 site hakkı ayda bir yenilenseydi ücretsiz hesap her ay yeni bir site
          kurup ömür boyu sayacı sıfırlardı. */
    manualScanPeriod: 'MONTHLY',
    scheduledScans: false,
    competitorsPerSite: 1,
    competitorDiscovery: false,
    injector: false,
    contentDrafts: 0,
    boostRuns: 0,
    /* 15 kredi = 1 tam ölçüm (10) + 1 rakip karşılaştırması (4). Tam olarak
       ücretsiz kademenin bugün sattığı şey: "ömür boyu 1 ölçüm, 1 rakip".
       ⚠️ 8 MOTORUN BEDELİ ÖLÇÜLDÜ: tek ölçüm 8 × 5 sorgu × 3 tekrar = 120
          sağlayıcı çağrısı (eskiden 3 motorla 45). Kredi tavanı bunu ömürde
          bir kezle sınırlıyor, yani kayıt başına maliyet sabit.
       ⚠️ `ai_mode` ve `ai_overview` SerpApi üzerinden çalışıyor ve o hesap
          ücretli müşterilerle PAYLAŞILIYOR. Kayıt dalgasında önce o kota
          biter; `saglayiciFreni.js` zaten bu sağlayıcı için yazılmıştı. */
    aylikKredi: 15,
    /* Ömür boyu TEK tarama, haftalık nöbet kapalı → mıknatıs açık, tekrar yok. */
    /* ⚠️⚠️ RAPOR AYRINTISI ARTIK KENDİ BAYRAĞINDA (2026-10-05 kullanıcı kararı:
       "büyüme ve diğeri rapor detaylı olmalı"). Önce panel bu kararı
       `contentDrafts` üzerinden okuyordu, yani İÇERİK ÜRETİM hakkına bakıp
       RAPOR AYRINTISINA karar veriyordu. İki ayrı ürün sorusu tek bayrağa
       bağlıydı ve içerik kapısı bir gün değişse rapor sessizce açılacaktı.
       ⚠️ KADEME DEĞİL PAKET BELİRLİYOR: üç ücretli paketin üçü de PRO
          kademesinde, yani kademe tek başına ayrım yapamıyor. Başlangıç
          paketi bunu `limitler` övergüsüyle KAPATIYOR. */
    raporDetayi: false,
    aiVisibility: true,
    /* FREE'de zaten `scheduledScans:false`, yani otonom döngü yok. Bayrak yine de
       DÜRÜST yazılıyor (`false`): "kademede tanımlı olmayan bayrak kapalı sayılır"
       kuralının okunur hâli, ve bir gün FREE'ye nöbet açılırsa ücretli atıf
       taraması sessizce açılmasın. */
    otomatikAiTaramasi: false,
    /* ⚠️ Haftalık nöbetin İKİNCİ ölçümü. `otomatikAiTaramasi` ile KARDEŞ ve
       bilerek AYRI bayrak: nöbet ikisini bağımsız koşturabiliyor. FREE'de
       zaten `scheduledScans:false`, yani döngü hiç dönmüyor; bayrak yine de
       dürüst yazılıyor ("kademede tanımlı olmayan bayrak kapalı sayılır"
       kuralının okunur hâli). */
    otomatikSeoTaramasi: false,
    /* FREE'nin tek taraması RAKİPLİ: "rakibin %70, sen %20" karşılaştırması
       dönüşümü sağlayan şey ve ömürde bir kez oluyor (1 rakip × 40 çağrı). */
    rakipAiOlcumu: true,
    taramaTekrari: 3,
    taramaSikligi: 'HAFTALIK',
  }),
  PRO: Object.freeze({
    /* Kademe tavanı: tüm motorlar. Paketler bunu `motorTavani` övergüsüyle
       KISABİLİR (övergü tek yönlü, `Math.min`); büyütemez. */
    motorTavani: 8,
    /* Rapor ayrıntısı kademede AÇIK; Başlangıç paketi `limitler` övergüsüyle
       kapatıyor (gerekçe FREE tarafındaki notta). */
    raporDetayi: true,
    sites: 3,
    manualScans: 30,
    manualScanPeriod: 'MONTHLY',
    scheduledScans: true,
    /* "Hepsi" burada; `seo-danismanlik` bunu paket övergüsüyle 3'e KISIYOR.
       Tersi mümkün değil (`kisitlayiciBirlesim` sayı dalı `Math.min`), yani
       yeni bir paketle 3'ten fazlasını satmak istersen kademe tavanı yeterli
       olmalı, paket satırına büyük sayı yazmak işe yaramaz. */
    competitorsPerSite: RAKIP_HEPSI,
    competitorDiscovery: true,
    injector: true,
    contentDrafts: 30,
    boostRuns: 30,
    aiVisibility: true,
    /* Kademe TAVAN: `seo-danismanlik` bunu paket övergüsüyle false'a çekiyor
       (o pakette AI ölçümü var ama TALEP ÜZERİNE, nöbetten değil). */
    otomatikAiTaramasi: true,
    /* ⚠️⚠️ HAFTALIK TEKNİK SEO TARAMASI ARTIK BU KADEMEDE DE AÇIK
       (2026-09-07 kullanıcı kararı: "seo paketi kalksın ve tüm seo şeyleri
       ai seo paketine geçsin"). Eskiden nöbet YA AI YA SEO koşturuyordu ve
       teknik SEO taraması YALNIZ kalkan `seo-danismanlik` paketindeydi;
       paket kalkınca o ölçüm hiçbir pakette kalmayacaktı. İki bayrak artık
       bağımsız, nöbet ikisini birden koşturabiliyor. */
    otomatikSeoTaramasi: true,
    rakipAiOlcumu: true,
    /* ⚠️⚠️ KADEME KREDİ TAVANI (2026-10-02). Paket bunu `aylikKredi` övergüsüyle
       KISABİLİR, büyütemez (`kisitlayiciBirlesim` sayı dalı `Math.min`). Yeni bir
       pakete daha çok kredi satmak istersen önce BU sayıyı yükselt.
       1.100 = en cömert PRO paketinin (Pro, ₺15.000) kredisi. */
    aylikKredi: 1100,
    /* TAVAN: `seo-danismanlik` 2'ye kısıyor (`Math.min`). Büyütmek istersen
       BURAYI yükselt; paket satırına büyük sayı yazmak işe yaramaz. */
    taramaTekrari: 3,
    taramaSikligi: 'HAFTALIK',
  }),
  AGENCY: Object.freeze({
    /* Kademe tavanı: tüm motorlar. Paketler bunu `motorTavani` övergüsüyle
       KISABİLİR (övergü tek yönlü, `Math.min`); büyütemez. */
    motorTavani: 8,
    /* ⚠️ AÇIKÇA YAZILI: "kademede tanımlı olmayan bayrak kapalı sayılır"
       kuralı yüzünden yazılmazsa ajans müşterisi raporu ücretsiz kademe gibi
       görürdü. */
    raporDetayi: true,
    sites: 25,
    manualScans: 300,
    manualScanPeriod: 'MONTHLY',
    scheduledScans: true,
    /* ⚠️ Eskiden 10'du; PRO "hepsi"ye çıkınca AGENCY'nin 10'da kalması ÜST
       KADEMEYİ ALT KADEMEDEN KÖTÜ yapardı (ajans 25 sitede site başına 10 rakip,
       PRO 3 sitede 25). Ajans paketi self-servis değil (teklif usulü), tavanı
       kademede eşitledik. */
    competitorsPerSite: RAKIP_HEPSI,
    competitorDiscovery: true,
    injector: true,
    contentDrafts: 300,
    boostRuns: 300,
    aiVisibility: true,
    otomatikAiTaramasi: true,
    otomatikSeoTaramasi: true,
    rakipAiOlcumu: true,
    /* Ajans: 25 site × haftalık ölçüm + içerik + iyileştirme. Eski kotanın
       (300 ölçüm + 300 taslak + 300 koşu) kredi karşılığı
       300×10 + 300×5 + 300×3 = 5.400; yukarı yuvarlandı. */
    aylikKredi: 5500,
    taramaTekrari: 3,
    taramaSikligi: 'HAFTALIK',
  }),
});

/* ——— SATILAN PAKETLER — LANDING İLE BİREBİR ———
 * ⚠️⚠️ FİYAT SÜRÜKLENMESİ BU PROJEDE İKİ KEZ ISIRDI. Burada `plan-pro` ₺2.990
 *    ve `plan-agency` ₺9.990 duruyordu; landing ise ₺10.000/15.000/20.000
 *    satıyordu. Yani self-servis checkout açılsaydı müşteri ekranda ₺10.000
 *    görüp ₺2.990 ödeyecekti (ya da eşleşen paket olmadığı için hiç
 *    ödeyemeyecekti). Adlar ve fiyatlar artık `landing/src/components/
 *    sections/Pricing.tsx`teki `PAKETLER` ile birebir.
 * ⚠️⚠️ `test/billing-landing-fiyat.test.js` bu eşitliği HER KOŞUDA doğruluyor.
 *    Fiyatı burada ya da landing'de değiştirirsen test kırılır — ikisini
 *    birden güncelle. Testi silme; sürüklenmeyi yakalayan tek şey o.
 *
 * ⚠️⚠️ `plan` (iç yetki kademesi) İLE `limitler` AYRI ŞEYLER, karıştırma.
 *    Prisma'daki `Plan` enum'u FREE/PRO/AGENCY ve veritabanında kullanılıyor;
 *    landing ise 5 basamaklı bir merdiven satıyor. İkisi birebir oturmuyor:
 *    örneğin "SEO Paketi" YAPISAL SİNYAL DEPLOY İÇERMİYOR (landing
 *    matrisinde ✗) ama `PLAN_LIMITS.PRO` `injector: true` veriyor. Paketi
 *    körlemesine kademeye eşlemek, ₺10.000 ödeyen müşteriye satın almadığı
 *    injector'ı açardı. Bu yüzden her paket kendi `limitler` övergüsünü
 *    taşıyor ve `getPaketLimitleri()` onu kademenin ÜSTÜNE biniyor.
 *    `BillingSubscription.packageId` zaten kayıtlı, yani hangi paketin
 *    alındığı biliniyor.
 * ⚠️⚠️ ÖVERGÜ TEK YÖNLÜ: YALNIZ KISITLAR. `limitler` içine `injector:true`
 *    yazmak o hakkı AÇMAZ; kademe zaten vermiyorsa kapalı kalır (gerekçe ve
 *    ölçüm `kisitlayiciBirlesim` başlığında). Bir paketle yeni bir hak satmak
 *    istiyorsan önce kademeyi (`PLAN_LIMITS`) yükselt.
 * ⚠️⚠️ 08-14'E KADAR BU ÖVERGÜ HİÇBİR KAPIDA KULLANILMIYORDU. `getPaketLimitleri`
 *    yalnız `controllers/billingController.js`te GÖSTERİM için çağrılıyordu;
 *    yetki kapılarının tamamı `getPlanLimits(plan)` ile kademeye bakıyordu →
 *    `seo-danismanlik` alan müşteri PRO kademesine geçtiği için injector
 *    indirmesi ve edge anahtarı üretimi AÇILIYORDU (yukarıdaki uyarının
 *    gerçekleşmiş hâli). Artık kapılar `services/billing/planLimits.js` →
 *    `getWorkspacePlanAccess()` üzerinden ETKİN limitleri okuyor: kademe +
 *    (aboneliği terminal değilse) paketin övergüsü.
 * ⚠️ `planAllowsInjector(plan)` KASTEN SİLİNDİ: imzası yalnız kademeyi aldığı
 *    için pakete bakması imkânsızdı ve bu deliği yaratan çağrı oydu. Yeni kod
 *    workspace-farkında kapıyı kullanmak zorunda (import hatası alır).
 *
 * ⚠️⚠️ HER PAKETİN İKİ PLANI VAR — İNDİRİM MODELİ BÖYLE ÇALIŞIYOR. Landing
 *    "ilk 3 ay %10 indirim" satıyor; iyzico abonelik planı sabit tutarlı
 *    olduğu için tek planla yapılamıyor. Kurgu:
 *      GİRİŞ planı  → indirimli tutar, `recurrenceCount: 3` (3 kez çekip biter)
 *      LİSTE planı  → liste tutarı, tekrar sınırı yok
 *    3. ödemeden sonra `services/payments/abonelikYukseltme.js` aboneliği
 *    liste planına taşıyor. İkisi iyzico'da AYNI ÜRÜNÜN altında olmalı.
 * ⚠️ Referanslar kodda değil ortam değişkeninde: sandbox ve canlıda farklı.
 * ⚠️ `indirimliTRY` landing'deki `AY_CARPAN` (0,9) ile birebir olmalı;
 *    `test/billing-landing-fiyat.test.js` bunu da doğruluyor. */
export const BILLING_PACKAGES = Object.freeze({
  /* ⚠️⚠️ SEO PAKETİ (₺10.000) 2026-09-07'DE KALDIRILDI (kullanıcı kararı:
     "seo paketi olmasın bence" + "seo paketi kalksın ve tüm seo şeyleri ai seo
     paketine geçsin").
     ⚠️ ÖZELLİKLERİ KAYBOLMADI, TAŞINDI. Bu pakete ÖZEL tek şey haftalık
        otomatik TEKNİK SEO taramasıydı; nöbet o güne kadar YA AI YA SEO
        koşturuyordu (`nobetKapisi.olcumModu`) ve teknik tarama yalnız burada
        vardı. Paketi silmek o ölçümü üründen tamamen düşürürdü. Artık
        `otomatikSeoTaramasi` ayrı bir bayrak ve üst paketler ikisini birden
        koşturuyor (`OLCUM_MODLARI.AI_VE_SEO`).
     ⚠️ Kalan alanlarda AI SEO paketi zaten daha cömertti (ölçüldü: boostRuns
        5->30, contentDrafts 15->30, elle tarama 2->30, motor 3->4, rakip AI
        ölçümü kapalı->açık), yani "SEO'da olup AI SEO'da olmayan" başka bir
        yetki yoktu.
     ⚠️ ESKİ ABONELER: `HALEF_PAKETLER` kimliği AI SEO'ya çözüyor. Silmek tek
        başına sessiz bir GENİŞLEME olurdu (paket bulunamayınca kademenin
        tamamı dönüyor).
     ⚠️ iyzico plan referansları (`IYZICO_SEO_*`) ortamda durabilir; katalogda
        karşılığı olmadığı için yeni satış açılmıyor, mevcut abonelik
        sağlayıcının kendi takviminde devam ediyor. */
  /* ——— GİRİŞ BASAMAĞI (2026-10-02 kullanıcı kararı: "ekstra plan ekle 4 bin
     liralık") ———
     ⚠️⚠️ MERDİVENDEKİ YERİ: ₺0 ile ₺10.000 arası. Ücretsiz kademe ömür boyu
        TEK ölçüm veriyor, bir sonraki adım ₺10.000'di ve arada 10 katlık bir
        boşluk vardı; tek ölçümü beğenen küçük işletmenin gidecek yeri yoktu.
     ⚠️⚠️ KADEMESİ PRO AMA HAKLARI DAR. Kademe FREE olamazdı: FREE
        `scheduledScans:false` ve paket övergüsü TEK YÖNLÜ (yalnız kısıtlar),
        yani FREE kademesine oturan bir paket otomatik taramayı AÇAMAZDI.
        Daraltma `limitler` övergüsünde: 1 site, 5 rakip, kod yayınlama yok,
        150 kredi.
     ⚠️⚠️ KOD YAYINLAMA (injector) BİLEREK KAPALI. Bu basamak ÖLÇÜM ve İÇERİK
        satıyor; müşterinin sitesine kod basmak kurulum desteği, hata ayıklama
        ve sorumluluk getiriyor ve o maliyet ₺4.000'e sığmıyor. Açmak istersen
        `injector: true` yetmez, landing kartı ve fiyat matrisi de değişmeli.
     ⚠️ MOTOR ÖVERGÜSÜ YOK: 8 motor her pakette (2026-10-02 kararı). Buraya
        `motorTavani` yazma; yazarsan bu paketin skoru diğerleriyle
        karşılaştırılamaz hâle gelir ve o tuzak bu depoda bir kez ısırdı
        (2026-06-17: motor eksilince skor düştü sanıldı, gerçekte kota bitmişti).
     ⚠️ iyzico plan referansları ORTAMDA: `IYZICO_BASLANGIC_*`. Tanımlı değilse
        checkout bu paketi satamaz (katalogda görünür, ödeme adımında düşer);
        canlıya almadan önce iki referans da kurulmalı. */
  'baslangic-paketi': Object.freeze({
    id: 'baslangic-paketi',
    name: 'Başlangıç Paketi',
    billingType: 'SUBSCRIPTION',
    interval: 'MONTHLY',
    plan: 'PRO',
    /* ⚠️⚠️⚠️ GEÇİCİ TEST FİYATI (2026-10-10, kullanıcı isteği: "en düşük
       paketin fiyatını test için 1 TL yap"). GERÇEK FİYAT ₺4.000 / indirimli
       ₺3.600 idi; geri alırken İKİSİNİ BİRDEN yaz.
       ⚠️⚠️ GERİ ALIRKEN ÜÇ YER + İYZİCO BİRLİKTE DEĞİŞİR:
            1) buradaki iki satır (4000 / 3600)
            2) `landing/src/lib/paketler.ts` -> `ayl: 4000`
            3) `landing/src/components/landing/YeniLanding.tsx` -> kartın
               `data-liste`, `data-ayl` ve görünen ₺ metinleri
            4) iyzico'daki PLAN: tutar oradan çekiliyor, koddan değil.
               `scripts/ops/iyzico-plan-kur.js --kur baslangic-paketi`
               YENİ plan üretir; eski ₺1 planı iyzico panelinden kapatılmalı
               ve env referansları yenisine çevrilmeli.
          Nöbetçi: `test/billing-landing-fiyat.test.js` (katalog = landing)
          ve `test/landing-maket-fiyat.test.js` (katalog = görünen kart).
       ⚠️ ADS/META DÖNÜŞÜM DEĞERİ BU SAYIDAN OKUNUYOR (`makbuzHazirla` ->
          `indirimliTRY`). Test süresince her Başlangıç satışı reklam
          hesabına `value: 1` gider ve bu depoda yazılı ders şu: sonradan
          fiyat düzeltilse bile GEÇMİŞ dönüşümler düzelmiyor. Testi kısa
          tut. */
    priceTRY: 1,
    indirimliTRY: 1,
    indirimAySayisi: 3,
    iyzicoGirisPlanRefEnv: 'IYZICO_BASLANGIC_GIRIS_PLAN_REFERENCE',
    iyzicoListePlanRefEnv: 'IYZICO_BASLANGIC_LISTE_PLAN_REFERENCE',
    limitler: Object.freeze({
      /* 150 kredi ≈ ayda 10 ölçüm + 5 içerik taslağı + 5 iyileştirme koşusu
         (10×10 + 5×5 + 5×3 = 140). Tek siteli bir işletmenin haftalık nöbeti
         ayda ~4,3 ölçüm yakıyor, yani otomatik tur krediyi tüketmiyor ve
         müşteriye elle çalışacak yer kalıyor. */
      aylikKredi: 150,
      sites: 1,
      competitorsPerSite: 5,
      injector: false,
      /* ⚠️⚠️ RAPOR AYRINTISI BU PAKETTE KAPALI (2026-10-05 kullanıcı kararı:
         ayrıntılı rapor üstteki iki pakette). Bulguların SAYISI ve TÜRÜ yine
         açık; kapalı olan her bulgunun ne olduğu ve nasıl düzeltileceği.
         ⚠️ BU BİR GERİLEME VE BİLEREK: bu paketi bugün kullanan müşteriler
            ayrıntıyı görüyordu. Kararı veren kullanıcı, kaydı burada. */
      raporDetayi: false,
      taramaSikligi: 'HAFTALIK',
    }),
  }),
  'yapay-zeka-danismanlik': Object.freeze({
    id: 'yapay-zeka-danismanlik',
    name: 'SEO + AI SEO Paketi',
    billingType: 'SUBSCRIPTION',
    interval: 'MONTHLY',
    plan: 'PRO',
    /* 08-15: GEÇİCİ TEST FİYATI GERİ ALINDI. 08-12'de kullanıcı ödeme akışını
       gerçek bir tahsilatla denemek için bu paketi ₺1 yapmıştı; test bitti,
       liste fiyatına dönüldü. ⚠️ Sayılar 2026-09-07'de güncellendi
       (priceTRY 9990, indirimliTRY 8991); 2026-09-20'de yuvarlandı
       (priceTRY 10000, indirimliTRY 9000, landing `ayl` 10000).
       ⚠️ GERİ ALMAYI TETİKLEYEN ŞEY: 08-14'te Google Ads dönüşümü bağlandı ve
          dönüşüm değeri katalogtan okunuyor (`makbuzHazirla` → `indirimliTRY`).
          Fiyat ₺1 kalsaydı o paketin her satışı Ads'e `value: 1` olarak
          giderdi; teklif optimizasyonu ROAS'ı yanlış öğrenir ve sonradan
          fiyat düzeltilse bile GEÇMİŞ dönüşümler düzelmezdi.
       ⚠️ Landing kartı (`landing/src/lib/paketler.ts` → `ayl`) bu değerle EŞİT
          olmak zorunda; `test/billing-landing-fiyat.test.js` şart koşuyor,
          tek taraflı değiştirilemez.
       ⚠️ Bir daha geçici fiyat konacaksa: iyzico plan referansları da
          (`IYZICO_AI_GIRIS_PLAN_REFERENCE`, `IYZICO_AI_LISTE_PLAN_REFERENCE`)
          o tutarla kurulmuş olmalı, yoksa abonelik yanlış tutarla çekilir. */
    /* ⚠️⚠️ FİYAT İKİ KEZ DEĞİŞTİ: 09-07'de 15.000 -> 9.990 (düşüş),
       09-20'de 9.990 -> 10.000 (yuvarlama, kullanıcı: "fiyatları 9 bin
       13 500 yap"). İstenen şey EKRANDAKİ BÜYÜK RAKAMDI: o rakam liste
       fiyatının %90'ı, yani 9.000 çıkması için liste 10.000 olmalı.
       ⚠️⚠️ ÇEKİLEN TUTARI BU SATIR BELİRLEMİYOR. Abonelikte gerçek tahsilat
          iyzico'daki PLANA bağlı (`iyzicoGirisPlanRefEnv` /
          `iyzicoListePlanRefEnv` ile çözülen referans); buradaki sayı
          GÖSTERİM ve makbuz metni. İyzico planı güncellenmezse site 9.000
          yazar, kart 8.991 çeker. Bu depoda fiyat sürüklenmesi iki kez oldu
          ve ikisi de sessizdi; 09-20 değişikliğinde de iyzico planları
          GÜNCELLENMELİ. */
    priceTRY: 10000,
    indirimliTRY: 9000,
    indirimAySayisi: 3,
    iyzicoGirisPlanRefEnv: 'IYZICO_AI_GIRIS_PLAN_REFERENCE',
    iyzicoListePlanRefEnv: 'IYZICO_AI_LISTE_PLAN_REFERENCE',
    /* Landing matrisi: yapısal sinyal deploy ✓ · öncesi/sonrası ✓ · haftalık.
       ⚠️ RAKİP ÖVERGÜSÜ YOK, BİLEREK: karar "yapay zeka danışmanlığında hepsi".
          "Hepsi" kademeden (`RAKIP_HEPSI`) geliyor; buraya sayı yazmak yalnız
          KISITLAR. */
    limitler: Object.freeze({
      /* ⚠️⚠️ MOTOR ÖVERGÜSÜ KALDIRILDI (2026-10-02 kullanıcı kararı: "tüm
         paketlerde 8 motor olsun"). Burada `motorTavani: 4` duruyordu (09-03
         kararı: "geo 1. paket 4"). O karar paket başına motor seti üretiyordu
         ve bilinen bir tuzağı taşıyordu: müşteri PAKET DEĞİŞTİRDİĞİNDE skoru
         da değişiyordu ve bu gerçek bir görünürlük değişimi DEĞİLDİ.
         Farklılaşma artık motor sayısında değil KREDİDE.
         Geri almak için: `motorTavani: 4`. Geri alırsan landing kartındaki
         motor sayısı ve `test/landing-motor-sayisi.test.js` de değişmeli. */
      /* 550 kredi = eski kotanın birebir karşılığı (30 ölçüm + 30 taslak +
         30 koşu = 30×10 + 30×5 + 30×3 = 540), yukarı yuvarlandı. Mevcut
         müşteri hak KAYBETMİYOR. */
      aylikKredi: 550,
      injector: true, taramaSikligi: 'HAFTALIK' }),
  }),
  'kurumsal-danismanlik': Object.freeze({
    id: 'kurumsal-danismanlik',
    name: 'SEO + AI SEO Paketi Pro',
    billingType: 'SUBSCRIPTION',
    interval: 'MONTHLY',
    plan: 'PRO',
    /* ⚠️ Fiyat 2026-09-07'de düştü (kullanıcı kararı): 20.000 -> 14.999.
       Gerçek tahsilatın iyzico planından geldiği uyarısı kardeş pakette. */
    /* ⚠️ 2026-09-20: 14.999 -> 15.000 (kardeş pakette olduğu gibi yuvarlandı;
       ekrandaki indirimli rakam 13.500 çıksın diye). İyzico planı da
       güncellenmeli, gerekçesi kardeş paketin notunda. */
    priceTRY: 15000,
    indirimliTRY: 13500,
    indirimAySayisi: 3,
    iyzicoGirisPlanRefEnv: 'IYZICO_KURUMSAL_GIRIS_PLAN_REFERENCE',
    iyzicoListePlanRefEnv: 'IYZICO_KURUMSAL_LISTE_PLAN_REFERENCE',
    /* Landing matrisi: + geniş içerik kapsamı · öncelikli destek · GÜNLÜK tarama.
       ⚠️ Kademe yine PRO: çok kiracılı panel / ekip / white-label YALNIZ Ajans
          Ortaklığı'nda var ve o paket self-servis DEĞİL (teklif usulü).
       ⚠️ RAKİP ÖVERGÜSÜ YOK, BİLEREK: karar "kurumsalda da aynı" (= hepsi). */
    /* ⚠️ 'GÜNLÜK' TÜRKÇE KARAKTERLİ YAZILIR, 'GUNLUK' DEĞİL. Bu değer panelde
       ham gösteriliyor (`app.js` → `String(...).toLocaleLowerCase('tr')`) ve
       ASCII hâli ekranda "gunluk otomatik tarama" diye çıkıyordu. Kardeşi
       'HAFTALIK' doğru: Türkçe yerelde I → ı olduğu için "haftalık" veriyor.
       ⚠️ Bu alan hiçbir yerde string KARŞILAŞTIRMASINA girmiyor (yalnız
          tanım + görüntüleme); değiştirmeden önce yine de grep'le. */
    /* 1.100 kredi: kardeş paketin (₺10.000 / 550) TAM İKİ KATI, fiyat ise 1,5
       katı. Eski düzende bu paketin kardeşinden tek farkı günlük tarama
       sıklığıydı ve kota aynıydı (ikisi de 30/30/30); yani ₺5.000 fazla ödeyen
       müşteri ölçülebilir bir fazlalık almıyordu. Kredi o farkı somut kılıyor.
       ⚠️ Kademe tavanı da 1.100 (`PLAN_LIMITS.PRO.aylikKredi`): bu paket
          kademenin tamamını alıyor. Daha fazlasını satmak istersen önce
          kademeyi yükselt, paket satırına büyük sayı yazmak işe yaramaz. */
    limitler: Object.freeze({ aylikKredi: 1100, injector: true, taramaSikligi: 'GÜNLÜK' }),
  }),
});

/* Tarama sıklığı merdiveni: büyük sayı = daha çok hak. Tanınmayan bir değer
   (yazım hatası) 0 alır ve kademeye düşer, sessizce hak açmasın. */
const TARAMA_SIKLIGI_SIRASI = Object.freeze({ HAFTALIK: 1, 'GÜNLÜK': 2 });

/**
 * Paket övergüsünü kademe limitlerinin üstüne TEK YÖNLÜ uygular: paket bir hakkı
 * yalnız KAPATABİLİR/DARALTABİLİR, asla açamaz. Kademe (`Workspace.plan`) TAVAN.
 *
 * ⚠️⚠️ NEDEN TEK YÖNLÜ (08-14 ikinci tur, denetimde ÖLÇÜLDÜ): birleşim
 *    `{...taban, ...pkg.limitler}` idi ve simetrikti, yani paket kademeyi iki
 *    yönde de eziyordu. Ters ibraz / kötüye kullanım / tahsilat sorunu yüzünden
 *    FREE'ye indirilen bir müşteride ACTIVE `kurumsal-danismanlik` satırı
 *    duruyorsa ölçüm şuydu: plan=FREE → `limits.injector = true`,
 *    `taramaSikligi = 'GÜNLÜK'`, `injectorAllowed = true`. Yani injector .zip
 *    indirmesi + edge anahtarı üretimi plan düşürüldüğü hâlde AÇIK kalıyordu.
 *    (`planAllowsInjector('FREE')` döneminde bu delik YOKTU; simetrik birleşim
 *    onu ayna görüntüsüyle geri getirmişti.)
 * ⚠️ Kurallar tip bazında:
 *    - bayrak (boolean): `taban && paket` → paket yalnız kapatır.
 *      Kademede HİÇ tanımlı olmayan bir bayrak KAPALI sayılır: yeni bir yetki
 *      anahtarını önce `PLAN_LIMITS`e yazmak zorunludur, yoksa paket tek başına
 *      açamaz (sessiz hak açılmasını imkânsız kılan taraf bu).
 *    - sayı: `Math.min` → paket yalnız daraltır.
 *    - `taramaSikligi`: yükseltme (HAFTALIK → GÜNLÜK) YALNIZ kademe zamanlanmış
 *      taramayı zaten veriyorsa geçer. FREE'de `scheduledScans:false`, yani
 *      satmadığımız günlük tarama açılmaz ve panel de "günlük" yazmaz.
 *    - `manualScanPeriod`: LIFETIME, MONTHLY'den daha kısıtlıdır; hangisi
 *      LIFETIME ise o kazanır.
 *    - tanınmayan anahtar: kademe kazanır; kademede karşılığı yoksa hiç eklenmez.
 * ⚠️ HAK KAPATMIYOR: üç paketin de kademesi PRO ve övergüleri PRO tabanında
 *    aynen çıkıyor (seo → injector false, yapay-zeka → true, kurumsal → GÜNLÜK).
 *    Değişen tek şey FREE/eksik kademe altındaki davranış.
 * ⚠️ `boostRuns` ARTIK `seo-danismanlik` ÖVERGÜSÜNDE 0 (08-14 ürün kararı). Önceki
 *    tur onu bilerek açık bırakmıştı ("müşteri üretilen llms.txt'i elle de
 *    kullanabilir"); karar değişti çünkü o hak yalnız KURULUMDAKİ üretimle
 *    karşılanıyor (`source:'ONBOARDING'` kotadan muaf) ve HAFTALIK yeniden üretim
 *    deploy edilemediği için karşılıksız LLM parası yakıyordu. Aynı satır
 *    `contentDrafts:0` ve `manualScans:0` için de geçerli: övergü yalnız kısıtlar,
 *    yani bu kararı geri almak için burayı değil PAKET satırını düzeltmek gerekir.
 *
 * ⚠️⚠️ TİP UYUŞMAZLIĞI ARTIK FIRLATIYOR, SESSİZCE ZORLAMIYOR (08-14 kapanış
 *    denetimi). Eski kod "taraflardan HERHANGİ BİRİ boolean ise boolean dalı"
 *    diyordu; o gün hiçbir paket sayı övergüsü tanımlamadığı için `Math.min` dalı
 *    canlıda hiç koşmuyordu, yani kural yalnız yorumla ve katalogla ayakta
 *    duruyordu. (Aynı günün rakip turunda `seo-danismanlik` →
 *    `competitorsPerSite: 3` ile sayı dalı ARTIK CANLIDA KOŞUYOR.)
 *    Tek harflik bir katalog hatası (`boostRuns: true`) sayı beklenen yere boolean
 *    koyar; eski birleşim `Boolean(30) && Boolean(true)` = `true` üretir,
 *    `services/billing/usageService.js` → `operationQuota` onu `limits.boostRuns || 0`
 *    ile aynen geçirir ve `used + 1 > true` karşılaştırması AYLIK KOTAYI 1'E
 *    DÜŞÜRÜR (JS `1 > true` = false, `2 > true` = true). Sessiz ve tam olarak
 *    ödeme yapan müşteride patlayan cinsten. Artık `TypeError` fırlıyor ve aşağıdaki
 *    açılış öz-denetimi kataloğu MODÜL YÜKLENİRKEN gezdiği için hata deploy'da
 *    (ve `npm test`te) çıkar, istekte değil.
 * ⚠️ Kademede KARŞILIĞI OLMAYAN anahtar fırlatmaz: bayrak `false`, sayı `0` olur
 *    (satılmamış hak açılmasın kuralının aynısı). Fırlatmak için kademede aynı adlı
 *    ama BAŞKA TİPTE bir değer olması gerekir; o hâl daima yazım hatasıdır.
 */
export function kisitlayiciBirlesim(taban, overgu, kaynak = 'paket') {
  const sonuc = { ...taban };
  for (const [anahtar, deger] of Object.entries(overgu || {})) {
    if (deger === undefined) continue;
    const tabanDeger = taban[anahtar];
    const tabanTipi = typeof tabanDeger;
    const degerTipi = typeof deger;

    /* Kademede yok: hak açılamaz. Bayrak kapalı, sayı 0; başka tip yok sayılır. */
    if (tabanDeger === undefined) {
      if (degerTipi === 'boolean') sonuc[anahtar] = false;
      else if (degerTipi === 'number') sonuc[anahtar] = 0;
      continue;
    }
    if (tabanTipi !== degerTipi) {
      throw new TypeError(
        `plans: ${kaynak} övergüsünde "${anahtar}" tipi uyuşmuyor `
        + `(kademe ${tabanTipi}, övergü ${degerTipi}). Sessiz zorlama kotayı bozar.`,
      );
    }

    if (degerTipi === 'boolean') {
      sonuc[anahtar] = tabanDeger && deger; // paket yalnız KAPATIR
      continue;
    }
    if (degerTipi === 'number') {
      sonuc[anahtar] = Math.min(tabanDeger, deger); // paket yalnız DARALTIR
      continue;
    }
    if (anahtar === 'taramaSikligi') {
      const paketSira = TARAMA_SIKLIGI_SIRASI[deger] || 0;
      const tabanSira = TARAMA_SIKLIGI_SIRASI[tabanDeger] || 0;
      if (!paketSira) continue; // tanınmayan sıklık → kademe değeri kalsın
      sonuc[anahtar] = (paketSira > tabanSira && !taban.scheduledScans) ? tabanDeger : deger;
      continue;
    }
    if (anahtar === 'manualScanPeriod') {
      sonuc[anahtar] = (tabanDeger === 'LIFETIME' || deger === 'LIFETIME') ? 'LIFETIME' : tabanDeger;
      continue;
    }
    // Tanınmayan anahtar: bilinçli olarak yok sayılır (kademe ne diyorsa o).
  }
  return sonuc;
}

/* AÇILIŞ ÖZ-DENETİMİ: katalogtaki her paket × her kademe birleşimi modül
   yüklenirken bir kez koşuyor. Tek amacı, yukarıdaki `TypeError`ı ödeme yapan
   müşterinin isteğinde değil AÇILIŞTA patlatmak; sonuç kullanılmıyor.
   ⚠️ Bu döngü patlarsa süreç HİÇ kalkmaz (bilinçli): `npm test` de bu modülü
      import ettiği için bozuk katalog CI'da kırmızı verir, prod'a gidemez.
   ⚠️ Maliyet: bugünkü katalogda 3 kademe × 3 paket = 9 sığ nesne birleşimi,
      süreç ömründe TEK SEFER. */
for (const [plan, taban] of Object.entries(PLAN_LIMITS)) {
  for (const pkg of Object.values(BILLING_PACKAGES)) {
    if (pkg?.limitler) kisitlayiciBirlesim(taban, pkg.limitler, `${pkg.id}@${plan}`);
  }
}

/**
 * Paketin etkin limitleri: kademe limitleri + paketin (yalnız kısıtlayan) övergüsü.
 * ⚠️ `packageId` yoksa (eski abonelikler) yalnız kademe limitleri döner.
 */
export function getPaketLimitleri(plan, packageId) {
  const taban = PLAN_LIMITS[plan] || PLAN_LIMITS.FREE;
  /* ⚠️⚠️ İKİ KATALOGDA DA ARANIYOR (08-17). Eskiden yalnız `BILLING_PACKAGES`e
     bakıyordu; tek çekim paketleri eklenince o katalogda bulunamayacakları için
     övergü ÇÖZÜLEMEZ ve müşteri kademenin TAMAMINI alırdı. Yani banka kartıyla
     ödeyen bir SEO Paketi müşterisi, kredi kartıyla ödeyenin alamadığı
     injector'ı açardı: 08-14'te ölçülerek kapatılan deliğin birebir aynısı,
     bu sefer ödeme yöntemine göre.
     ⚠️ Tek çekim paketleri `limitler`i abonelik kardeşinden AYNEN devralıyor
        (`tekCekimTuret`), yani aynı hizmet aynı yetkiyi veriyor. */
  const pkg = packageId ? getAnyPackage(packageId) : null;
  return pkg && pkg.limitler
    ? kisitlayiciBirlesim(taban, pkg.limitler, `${pkg.id}@${plan}`)
    : { ...taban };
}

export function getBillingPackage(packageId) {
  return BILLING_PACKAGES[String(packageId || '').trim()] || null;
}

export function listBillingPackages() {
  return Object.values(BILLING_PACKAGES).map((pkg) => ({ ...pkg }));
}

/**
 * YALNIZ kademe limitleri (paket övergüsü YOK).
 * ⚠️ Yetki kapısı yazarken bunu KULLANMA; `services/billing/planLimits.js` →
 *    `getWorkspacePlanAccess(workspaceId)` etkin limitleri (kademe + paket)
 *    döner. Bu fonksiyon katalog/gösterim ve ADMIN tavanı içindir.
 */
export function getPlanLimits(plan) {
  return PLAN_LIMITS[plan] || PLAN_LIMITS.FREE;
}

export function formatTRY(amount) {
  return Number(amount).toFixed(2);
}

/* ═══════════ TEK ÇEKİM PAKETLERİ (banka kartı yolu, 08-17) ═══════════
 *
 * ⚠️⚠️ NEDEN AYRI PAKETLER, NEDEN BİR BAYRAK DEĞİL. Kartın tipini BİZİM kodumuz
 *    seçmiyor: kart formu iyzico'nun kendi formu ve hangi kartı kabul ettiğini
 *    KULLANILAN İYZİCO ÜRÜNÜ belirliyor. Yukarıdaki üç paket
 *    `/v2/subscription/checkoutform` (Abonelik) ürününü kullanıyor; yinelenen
 *    çekim saklanabilir kart istediği için banka kartı o formda kabul
 *    edilmiyor. Banka kartı kabul etmek bir ayar değil, İKİNCİ BİR ÖDEME ÜRÜNÜ
 *    eklemek demek: `/payment/iyzipos/checkoutform` (tek çekim).
 *
 * ⚠️⚠️ TEK ÇEKİMDE OTOMATİK YENİLEME YOK. Sağlayıcı bir daha aramıyor; süreyi
 *    biz takip ediyoruz (`Workspace.planPaidUntil`) ve süre bitince planı biz
 *    düşürüyoruz (`services/billing/planExpiry.js`). O dosya olmadan tek çekim
 *    "bir kez öde, sonsuza kullan" demek.
 *
 * ⚠️⚠️ YILLIK PEŞİNDE %20 İNDİRİM VAR (2026-08-28, kullanıcı kararı).
 *    `YILLIK_AY_CARPANI` 12'den 9,6'ya indirildi, yani 12 ayın parasına değil
 *    9,6 ayın parasına bir yıl. Fiyatlar: ₺96.000 / ₺144.000 / ₺192.000.
 *
 *    ⚠️ BU SAYI LANDING İLE TEK KAYNAKTAN BAĞLI. `landing/src/lib/paketler.ts`
 *       -> `YIL_CARPAN` aynı değeri taşıyor ve landing yıllık fiyatı onunla
 *       hesaplıyor. İkisi ayrışırsa landing SATILMAYAN bir fiyat ilan eder;
 *       tam bu ayrışma 08-28'de ölçüldü (landing 9,6 ilan ediyordu, katalog
 *       12 uyguluyordu, fark paket başına ₺24.000-48.000). Nöbetçi:
 *       `test/billing-landing-fiyat.test.js`. Birini değiştiren ötekini de
 *       değiştirmek zorunda.
 *
 *    ⚠️⚠️ AMA BU PAKETLER BUGÜN SATIN ALINAMIYOR ve sebebi FİYAT DEĞİL
 *       SAĞLAYICI: iyzico işlem limiti 20.000 TL, indirimli yıllık fiyatlar bile
 *       onun 4,8-9,6 katı. `controllers/billingController.js` -> `tekCekimKardesleri`
 *       onları bu yüzden listelemiyor. Limit yükseltilene kadar yıllık talep
 *       elle karşılanıyor. Fiyatı hizalamak yine de doğru: ilan edilen sayı ile
 *       yapısal verinin ayrışması, satılabilirlikten AYRI bir kusurdu.
 *
 * ⚠️ `plan` alanı abonelik kardeşiyle AYNI kademeyi vermek zorunda: aynı
 *    hizmeti farklı kartla alan müşteri farklı yetki almasın.
 */
export const YILLIK_AY_CARPANI = 9.6;

/** Tek çekim paketleri, abonelik kardeşlerinden türetiliyor: fiyat/limit sapmasın. */
function tekCekimTuret(kaynakId, { donem, ayAdedi }) {
  const kaynak = BILLING_PACKAGES[kaynakId];
  if (!kaynak) throw new Error(`plans: tek çekim kaynağı yok (${kaynakId})`);
  const carpan = donem === 'YILLIK' ? YILLIK_AY_CARPANI : 1;
  return Object.freeze({
    id: `${kaynakId}-tek-${donem === 'YILLIK' ? 'yillik' : 'aylik'}`,
    /* ⚠️ "aylık tek çekim" KENDİ İÇİNDE ÇELİŞKİLİYDİ (kullanıcı bildirdi):
       "aylık" yinelenen bir şey ima ediyor, "tek çekim" ise tam tersini. Oysa
       anlatılmak istenen basit: bir kez ödüyorsun, şu kadar süre alıyorsun.
       "peşin" bunu çelişkisiz söylüyor ve iki dönem de aynı kalıba oturuyor. */
    name: `${kaynak.name} (${donem === 'YILLIK' ? '1 yıl peşin' : '1 ay peşin'})`,
    billingType: 'ONE_TIME',
    interval: donem,
    ayAdedi,
    plan: kaynak.plan,
    /* ⚠️⚠️ YUVARLAMA ŞART (2026-09-07). Çarpım `Math.round`suzdu ve bugüne
       kadar görünmedi, çünkü liste fiyatları 9,6 çarpanıyla tam sayı veriyordu
       (15.000 x 9,6 = 144.000). Fiyat 9.999'a inince 95.990,4 çıktı: kuruşun
       altında bir tutar hem ekranda hem ödeme sağlayıcısına giden istekte
       anlamsız. Nöbetçi de gizliyordu, çünkü BEKLENEN değeri `Math.round` ile
       hesaplayıp ürünü yuvarlamadan karşılaştırıyordu; iki taraf da aynı tam
       sayıya düştüğü sürece kusur görünmüyordu. */
    priceTRY: Math.round(kaynak.priceTRY * carpan),
    /* ⚠️ Tek çekimde giriş indirimi YOK: o indirim aboneliğin ilk 3 ay
       kurgusuna bağlı (`recurrenceCount: 3`) ve tek çekimde karşılığı yok. */
    kaynakPaketId: kaynakId,
    limitler: kaynak.limitler,
  });
}

/**
 * ⚠️⚠️ SEMBOLİK TEST PAKETİ — ₺100'e PRO. YALNIZ `BILLING_TEST_PAKETI=true` iken.
 *
 * NİYE VAR: ödeme hattının gerçekten para alıp almadığını düşük tutarla
 * denemek. Banka kartı yolunun sağlayıcı tarafında çalışıp çalışmadığı ancak
 * GERÇEK bir tahsilatla kesinleşir; sandbox bunu tam göstermiyor.
 *
 * ⚠️ KAPALIYKEN KATALOGDA HİÇ YOK. Bayrak kapalıysa bu id ile uç çağrılsa bile
 *    `getOneTimePackage` null döner ve 400 alınır. "Gizli ama var" bırakmak,
 *    kaynağı gören herkes için ₺100'e PRO demek olurdu.
 * ⚠️ Limitleri `yapay-zeka-danismanlik`ten AYNEN geliyor: test paketi gerçek
 *    paketten farklı yetki verirse test ettiğin şey ürün olmaz.
 * ⚠️ SÜRESİ 1 AY. Tek çekim yolu süre bitiriciye bağlı olduğu için yanlışlıkla
 *    satılsa bile erişim bir ay sonra kendiliğinden kapanır.
 * ⚠️ TEST BİTİNCE BAYRAĞI KAPAT. Açık kaldığını açılış logu söylüyor.
 */
export const TEST_PAKETI_ID = 'yapay-zeka-danismanlik-test-100';

function testPaketi() {
  const kaynak = BILLING_PACKAGES['yapay-zeka-danismanlik'];
  return Object.freeze({
    id: TEST_PAKETI_ID,
    name: 'SEO + AI SEO Paketi (₺100 sembolik test)',
    billingType: 'ONE_TIME',
    interval: 'AYLIK',
    ayAdedi: 1,
    plan: kaynak.plan,
    priceTRY: 100,
    kaynakPaketId: 'yapay-zeka-danismanlik',
    testPaketi: true,
    limitler: kaynak.limitler,
  });
}

/**
 * ⚠️⚠️ SEMBOLİK ABONELİK TEST PAKETİ — ₺100/ay, YİNELENEN.
 *
 * NİYE VAR: banka kartının ABONELİKTE (yinelenen çekim) çalışıp çalışmadığını
 * ₺9.000 riske atmadan denemek. Tek çekimde banka kartı 08-18'de doğrulandı;
 * abonelik ayrı bir soru çünkü kartın SAKLANMASINI gerektiriyor.
 *
 * ⚠️ ÜÇ KOŞUL BİRDEN: `BILLING_TEST_PAKETI=true` VE iki plan referansı dolu.
 *    Biri eksikse paket katalogda HİÇ YOK. Referanssız bir abonelik paketi
 *    checkout anında `201052` verirdi; sessiz kalmaktansa hiç görünmesin.
 * ⚠️ Planlar iyzico'da ELLE kurulur (`scripts/ops/iyzico-plan-ekle.js`), çünkü
 *    abonelik tutarı sağlayıcı tarafındaki plandan geliyor, bizden değil.
 * ⚠️ Kademesi PRO ve limitleri `yapay-zeka-danismanlik`ten: test paketi gerçek
 *    paketten farklı yetki verirse test edilen şey ürün olmaz.
 * ⚠️ YİNELENEN: iptal edilmezse HER AY ₺100 çeker. Test bitince aboneliği
 *    iyzico panelinden iptal et, yalnız bayrağı kapatmak yetmez.
 */
export const TEST_ABONELIK_ID = 'yapay-zeka-danismanlik-abonelik-test-100';

function testAbonelikPaketi() {
  const giris = process.env.IYZICO_TEST_GIRIS_PLAN_REFERENCE;
  const liste = process.env.IYZICO_TEST_LISTE_PLAN_REFERENCE;
  if (!giris || !liste) return null;
  const kaynak = BILLING_PACKAGES['yapay-zeka-danismanlik'];
  return Object.freeze({
    id: TEST_ABONELIK_ID,
    name: 'SEO + AI SEO Paketi (₺100 sembolik abonelik testi)',
    billingType: 'SUBSCRIPTION',
    interval: 'MONTHLY',
    plan: kaynak.plan,
    priceTRY: 100,
    indirimliTRY: 100,
    indirimAySayisi: 3,
    iyzicoGirisPlanRefEnv: 'IYZICO_TEST_GIRIS_PLAN_REFERENCE',
    iyzicoListePlanRefEnv: 'IYZICO_TEST_LISTE_PLAN_REFERENCE',
    kaynakPaketId: 'yapay-zeka-danismanlik',
    testPaketi: true,
    limitler: kaynak.limitler,
  });
}

/** Bayrak + referanslar tamamsa test aboneliğini döndürür, yoksa `null`. */
export function getTestAbonelikPaketi() {
  if (String(process.env.BILLING_TEST_PAKETI) !== 'true') return null;
  return testAbonelikPaketi();
}

/* ——— EK KREDİ PAKETLERİ (2026-10-02 kullanıcı kararı: "evet, ek kredi
   paketi satılsın") ———

   ⚠️⚠️ NİYE VAR: kredisi biten müşterinin tek yolu paket yükseltmek olmasın.
      Yoğun bir ay geçiren tek siteli bir işletmenin ₺4.000'den ₺10.000'e
      geçmesi gerekmiyor; eksik krediyi alıp devam ediyor.

   ⚠️⚠️ BİRİM FİYAT PAKETTEN PAHALI, BİLEREK. Pakete dahil kredi ₺18 civarı
      (₺10.000 / 550); ek kredide ₺18-25 arası. Ucuzlatmak, pakete dahil
      krediyi anlamsız kılar ve müşteri en küçük paketi alıp krediyi tek tek
      satın alırdı. Pahalılaştırmak da olmaz: o zaman ek kredi bir ceza gibi
      okunur ve müşteri ölçümü bırakır.

   ⚠️⚠️ KREDİ PAKETİ PLAN VERMİYOR. `plan` alanı YOK ve bu bilinçli: tek çekim
      yolunda `planGranted` okunuyor ve bir değer yazsaydık ₺2.500 ödeyen
      müşteri PRO kademesine çıkardı. Bu satırlar YALNIZ bakiyeye kredi
      yazıyor (`services/payments/krediSatisi.js`), yetkiye dokunmuyor.

   ⚠️ SÜRE YOK: satın alınan kredinin son kullanma tarihi yok. Tarih koymak
      "ödediğim şey eridi" şikâyeti üretir ve bu üründe dürüstlük satıyoruz;
      kredi bakiyede durur.

   ⚠️ `kredi` ALANI ZORUNLU: satış yolu bu alanı görmezse ödeme alınır ve
      kredi yüklenmez. `test/kredi-satisi.test.js` her satırda alanın varlığını
      ve fiyat/kredi oranının merdivende azaldığını kolluyor. */
export const KREDI_PAKETLERI = Object.freeze({
  'kredi-100': Object.freeze({
    id: 'kredi-100',
    name: '100 kredi',
    billingType: 'ONE_TIME',
    kredi: 100,
    priceTRY: 2500,
    krediPaketi: true,
  }),
  'kredi-300': Object.freeze({
    id: 'kredi-300',
    name: '300 kredi',
    billingType: 'ONE_TIME',
    kredi: 300,
    priceTRY: 6000,
    krediPaketi: true,
  }),
  'kredi-1000': Object.freeze({
    id: 'kredi-1000',
    name: '1.000 kredi',
    billingType: 'ONE_TIME',
    kredi: 1000,
    priceTRY: 18000,
    krediPaketi: true,
  }),
});

/** Ek kredi paketini id ile getirir; yoksa `null`. */
export function getKrediPaketi(packageId) {
  return KREDI_PAKETLERI[String(packageId || '').trim()] || null;
}

export function listKrediPaketleri() {
  return Object.values(KREDI_PAKETLERI);
}

export const ONE_TIME_PACKAGES = Object.freeze({
  ...Object.fromEntries(
    /* ⚠️ `seo-danismanlik` 2026-09-07'de listeden çıkarıldı (paket satıştan
       kalktı); eski kimlikler `HALEF_PAKETLER` ile AI SEO'ya çözülüyor. */
    /* ⚠️ `baslangic-paketi` 2026-10-02'de eklendi. Banka kartıyla ödeyen
       müşterinin tek yolu bu tek çekim kardeşi: abonelik kartın saklanmasını
       gerektiriyor ve banka kartı o yolda geçmiyor. Liste dışı bırakılırsa
       yeni paket banka kartıyla hiç satılamaz (`test/banka-karti-yolu.test.js`
       her abonelik paketinin aylık kardeşini şart koşuyor). */
    ['baslangic-paketi', 'yapay-zeka-danismanlik', 'kurumsal-danismanlik'].flatMap((id) => [
      [`${id}-tek-aylik`, tekCekimTuret(id, { donem: 'AYLIK', ayAdedi: 1 })],
      [`${id}-tek-yillik`, tekCekimTuret(id, { donem: 'YILLIK', ayAdedi: 12 })],
    ]),
  ),
  /* Bayrak kapalıyken bu anahtar HİÇ eklenmiyor (yayılan nesne boş). */
  /* ⚠️ `process.env` DOĞRUDAN OKUNUYOR, `config/env.js` üzerinden DEĞİL. İki
     sebep: (1) bu dosya başka hiçbir şey import etmiyor ve o özelliği korumak
     istiyoruz; (2) `env.js` modül önbelleğinde bir kez değerleniyor, yani
     bayrağı test içinde değiştirip katalogu yeniden yüklemek işe yaramıyordu.
     Davranış aynı: tanımsızken de 'false'ken de kapalı. */
  ...(String(process.env.BILLING_TEST_PAKETI) === 'true' ? { [TEST_PAKETI_ID]: testPaketi() } : {}),
});

/** Tek çekim paketini id ile getirir; yoksa `null`. */
export function getOneTimePackage(packageId) {
  return ONE_TIME_PACKAGES[String(packageId || '').trim()] || null;
}

/**
 * Hem abonelik hem tek çekim kataloğunda arar.
 *
 * ⚠️ Yetki kapıları bunu kullanmalı: iki katalog ayrı tutulup tek yerden
 *    çözülmezse, tek çekimle ödeyen müşteri paket övergüsünden kaçar ve
 *    kademenin TAMAMINI alır — 08-14'te kapatılan deliğin aynısı.
 */
/**
 * KALDIRILMIŞ PAKETLERİN HALEFİ.
 *
 * ⚠️⚠️ NEDEN VAR (2026-09-07). `seo-danismanlik` satıştan kaldırıldı ve
 *    katalogdan silindi. Silme TEK BAŞINA sessiz bir GENİŞLEME üretiyordu:
 *    `getPaketLimitleri` paketi bulamayınca kademenin TAMAMINI döndürüyor,
 *    yani eski bir SEO abonesi ölçüldüğü üzere motor 3 -> 8, elle tarama
 *    2 -> 30 ile tam PRO'ya çıkıyordu. iyzico ise aboneliği kendi takviminde
 *    çekmeye devam ediyor.
 * ⚠️ Halef, kullanıcının kararının birebir karşılığı: "tüm seo şeyleri ai seo
 *    paketine geçsin". Eski abone AI SEO paketinin yetkilerini alıyor.
 * ⚠️ İKİNCİ KATALOG DEĞİL: yalnız kimlik eşlemesi. Paketin kendisi tek yerde
 *    (`BILLING_PACKAGES`) tanımlı kalıyor.
 */
export const HALEF_PAKETLER = Object.freeze({
  'seo-danismanlik': 'yapay-zeka-danismanlik',
  'seo-danismanlik-tek-aylik': 'yapay-zeka-danismanlik-tek-aylik',
  'seo-danismanlik-tek-yillik': 'yapay-zeka-danismanlik-tek-yillik',
});

export function getAnyPackage(packageId) {
  const ham = String(packageId || '').trim();
  const id = HALEF_PAKETLER[ham] || ham;
  /* ⚠️ Test aboneliği `BILLING_PACKAGES`te DEĞİL (bayrağa bağlı), o yüzden
     ayrıca aranıyor. Buraya eklenmezse checkout paketi bulamaz ve makbuzda
     paket adı boş kalırdı. */
  if (id === TEST_ABONELIK_ID) return getTestAbonelikPaketi();
  /* ⚠️ Ek kredi paketleri de buradan çözülüyor: checkout paketi bulamazsa
     makbuzda ad boş kalır ve ödeme kaydı hangi ürüne ait olduğunu söylemez. */
  return getBillingPackage(id) || getOneTimePackage(id) || getKrediPaketi(id);
}

export default {
  BILLING_PACKAGES,
  ONE_TIME_PACKAGES,
  KREDI_PAKETLERI,
  getKrediPaketi,
  listKrediPaketleri,
  YILLIK_AY_CARPANI,
  getOneTimePackage,
  getTestAbonelikPaketi,
  TEST_ABONELIK_ID,
  getAnyPackage,
  PLAN_LIMITS,
  RAKIP_HEPSI,
  TASLAK_URETIM_BASINA_TAVAN,
  getBillingPackage,
  listBillingPackages,
  getPaketLimitleri,
  getPlanLimits,
  kisitlayiciBirlesim,
  formatTRY,
};
