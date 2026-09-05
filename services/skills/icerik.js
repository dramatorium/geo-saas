/**
 * İÇERİK ve GEO skill'leri.
 *
 * ⚠️⚠️ UYGULAMASI OLMAYANLAR AÇIKÇA İŞARETLİ. Katalogda adı geçen ama kodu
 *    yazılmamış her skill `eksik` alanında NEYİN yazılmadığını söylüyor.
 *    "Yakında" demek bilgi vermez ve kullanıcı denediğinde ürün güvenini
 *    kaybeder.
 */

import { buildSourceGapAnalysis } from '../citation/sourceGap.js';
import { buildPersonaCoverage } from '../citation/personas.js';
import { buildFreshnessAlerts } from '../content/freshness.js';
import { icerikTakvimi } from '../content/takvim.js';
import { refreshTenantFaqs } from '../boost/faqGenerator.js';
import { bilgiAra } from '../knowledge/arama.js';
import { konuHaritasi } from '../knowledge/kumeleme.js';
import { tenantNapTutarliligi } from '../seo/napTutarliligi.js';
import { urunSayfasiDenetle } from '../seo/urunSayfasi.js';
import { sablonRiski } from '../seo/sablonRiski.js';
import { siteYapisi } from '../seo/siteYapisi.js';

const METIN = (zorunlu = true, enFazla = 4000) => Object.freeze({ tur: 'metin', zorunlu, enFazla });
const KIMLIK = Object.freeze({ tur: 'metin', zorunlu: true, enAz: 1, enFazla: 64 });

export const ICERIK_SKILLERI = Object.freeze([
  Object.freeze({
    ad: 'content-gap',
    surum: 1,
    alan: 'geo',
    amac: 'AI motorlarının markayı değil rakipleri gösterdiği kaynakları bulur.',
    girdiSemasi: Object.freeze({ tenantId: KIMLIK }),
    ciktiSemasi: Object.freeze({ sourceDomains: Object.freeze({ tur: 'dizi', zorunlu: false }) }),
    sahip: 'elle',
    izinliAraclar: Object.freeze(['tenant.oku']),
    kaliteKurallari: Object.freeze([
      Object.freeze({ kod: 'OLCULEN_TARAMA', kural: 'Yalnız gerçekten koşmuş taramalardan üretilir; tahmin yapılmaz.' }),
      Object.freeze({ kod: 'EKSIK_MOTOR_GORUNUR', kural: 'Kısmi tarama sonucu tam sonuç gibi sunulmaz.' }),
    ]),
    ornekler: Object.freeze([Object.freeze({ girdi: { tenantId: 'kiraci-kimligi' } })]),
    uygulama: async ({ tenantId }) => ({ sourceDomains: (await buildSourceGapAnalysis(tenantId))?.sourceDomains || [] }),
  }),

  Object.freeze({
    ad: 'buyer-psychology',
    surum: 1,
    alan: 'geo',
    amac: 'İzlenen sorguların hangi alıcı zihniyetlerini kapsadığını gösterir.',
    girdiSemasi: Object.freeze({
      sector: METIN(true, 200),
      trackedQueries: Object.freeze({ tur: 'dizi', zorunlu: false, eleman: 'metin' }),
      city: METIN(false, 100),
    }),
    ciktiSemasi: Object.freeze({
      personas: Object.freeze({ tur: 'dizi', zorunlu: true }),
      coveredCount: Object.freeze({ tur: 'tamsayi', zorunlu: true, enAz: 0 }),
    }),
    sahip: 'elle',
    izinliAraclar: Object.freeze([]),
    kaliteKurallari: Object.freeze([
      Object.freeze({ kod: 'TEK_TAKSONOMI', kural: 'Persona listesi tek yerde tanımlı; sentetik kitle aynı listeyi kullanır.' }),
      Object.freeze({ kod: 'SAF', kural: 'Ağsız ve veritabanısız; aynı girdi aynı sonucu verir.' }),
    ]),
    ornekler: Object.freeze([Object.freeze({ girdi: { sector: 'boya', trackedQueries: ['uygun fiyatlı boya'] } })]),
    /* ⚠️ Açık seçim: alt katman `missing` ve `note` da döndürüyor, sözleşme
       yalnız iki alan vaat ediyor. */
    uygulama: ({ sector, trackedQueries, city }) => {
      const r = buildPersonaCoverage(sector, trackedQueries, { city: city || '' });
      return { personas: r.personas, coveredCount: r.coveredCount };
    },
  }),

  Object.freeze({
    ad: 'content-refresh',
    surum: 1,
    alan: 'icerik',
    amac: 'Eskiyen sayfaları bulur ve hangisinin tazelenmesi gerektiğini söyler.',
    girdiSemasi: Object.freeze({ tenantId: KIMLIK }),
    ciktiSemasi: Object.freeze({ alerts: Object.freeze({ tur: 'dizi', zorunlu: false }) }),
    sahip: 'elle',
    izinliAraclar: Object.freeze(['tenant.oku']),
    kaliteKurallari: Object.freeze([
      Object.freeze({ kod: 'TARIH_UYDURULMAZ', kural: 'Yayın tarihi okunamayan sayfa "eski" sayılmaz, ölçülemedi denir.' }),
    ]),
    ornekler: Object.freeze([Object.freeze({ girdi: { tenantId: 'kiraci-kimligi' } })]),
    uygulama: async ({ tenantId }) => ({ alerts: (await buildFreshnessAlerts(tenantId)) || [] }),
  }),

  Object.freeze({
    ad: 'content-calendar',
    surum: 1,
    alan: 'icerik',
    amac: 'Taslak, zamanlanmış iş ve yayınları tek takvimde gösterir.',
    girdiSemasi: Object.freeze({ tenantId: KIMLIK, baslangic: METIN(false, 40), bitis: METIN(false, 40) }),
    ciktiSemasi: Object.freeze({
      gunler: Object.freeze({ tur: 'dizi', zorunlu: true }),
      tarihsiz: Object.freeze({ tur: 'dizi', zorunlu: true }),
    }),
    sahip: 'elle',
    izinliAraclar: Object.freeze(['tenant.oku']),
    kaliteKurallari: Object.freeze([
      Object.freeze({ kod: 'TARIH_UYDURULMAZ', kural: 'Saati verilmemiş işe tarih atanmaz; ayrı listede gösterilir.' }),
      Object.freeze({ kod: 'TESLIM_CANLI_AYRI', kural: '"Teslim edildi" ile "canlı doğrulandı" ayrı durumlardır.' }),
    ]),
    ornekler: Object.freeze([Object.freeze({ girdi: { tenantId: 'kiraci-kimligi' } })]),
    uygulama: async ({ tenantId, baslangic, bitis }) => {
      const r = await icerikTakvimi({ tenantId, baslangic: baslangic || null, bitis: bitis || null });
      return { gunler: r.gunler, tarihsiz: r.tarihsiz };
    },
  }),

  Object.freeze({
    ad: 'faq-generator',
    surum: 1,
    alan: 'geo',
    amac: 'Site içeriğinden sık sorulan soru setini üretir ve tazeler.',
    girdiSemasi: Object.freeze({ tenantId: KIMLIK }),
    ciktiSemasi: Object.freeze({ sssSayisi: Object.freeze({ tur: 'tamsayi', zorunlu: false, enAz: 0 }) }),
    sahip: 'sss-tazeleme',
    izinliAraclar: Object.freeze(['llm.uret', 'site.oku', 'tenant.oku', 'tenant.yaz']),
    kaliteKurallari: Object.freeze([
      Object.freeze({ kod: 'GROUNDED', kural: 'Sorular site metnine dayanır; uydurma hizmet ya da fiyat üretilmez.' }),
      Object.freeze({ kod: 'DEGRADE_ACIK', kural: 'Site metni çekilemezse "0 soru" değil "ölçemedik" denir.' }),
    ]),
    ornekler: Object.freeze([Object.freeze({ girdi: { tenantId: 'kiraci-kimligi' } })]),
    uygulama: async ({ tenantId }) => {
      const f = await refreshTenantFaqs(tenantId);
      return { sssSayisi: Array.isArray(f) ? f.length : undefined };
    },
  }),

  Object.freeze({
    ad: 'knowledge-search',
    surum: 1,
    alan: 'icerik',
    amac: 'Markanın bilgi katmanında anlamsal arama yapar.',
    girdiSemasi: Object.freeze({
      tenantId: KIMLIK,
      soru: METIN(true, 500),
      limit: Object.freeze({ tur: 'tamsayi', zorunlu: false, enAz: 1, enFazla: 25 }),
    }),
    ciktiSemasi: Object.freeze({
      durum: Object.freeze({ tur: 'metin', zorunlu: true, secenekler: Object.freeze(['TAMAM', 'DEGRADED', 'INDEKS_YOK']) }),
      sonuclar: Object.freeze({ tur: 'dizi', zorunlu: true }),
    }),
    sahip: 'elle',
    izinliAraclar: Object.freeze(['tenant.oku']),
    kaliteKurallari: Object.freeze([
      Object.freeze({ kod: 'YOK_ILE_OLCEMEDIK_AYRI', kural: 'Gömme servisi kapalıysa "sonuç yok" değil DEGRADED denir.' }),
      Object.freeze({ kod: 'UZAY_UYUMU', kural: 'Farklı modelle gömülmüş satır sonuca girmez ve sayısı bildirilir.' }),
    ]),
    ornekler: Object.freeze([Object.freeze({ girdi: { tenantId: 'kiraci-kimligi', soru: 'garanti süresi nedir' } })]),
    uygulama: async ({ tenantId, soru, limit }) => {
      const r = await bilgiAra({ tenantId, soru, limit: limit || 8 });
      return { durum: r.durum, sonuclar: r.sonuclar || [] };
    },
  }),

  /* ─────────── UYGULAMASI OLMAYANLAR: eksiği açıkça yazılı ─────────── */

  Object.freeze({
    ad: 'topical-map',
    surum: 1,
    alan: 'seo',
    amac: 'Bir sektör için konu kümelerini ve aralarındaki bağları çıkarır.',
    girdiSemasi: Object.freeze({ tenantId: KIMLIK, sektor: METIN(false, 200) }),
    ciktiSemasi: Object.freeze({
      kumeler: Object.freeze({ tur: 'dizi', zorunlu: false }),
      indeksKuruldu: Object.freeze({ tur: 'mantik', zorunlu: true }),
      tekBasina: Object.freeze({ tur: 'dizi', zorunlu: false }),
    }),
    sahip: 'elle',
    izinliAraclar: Object.freeze(['tenant.oku']),
    kaliteKurallari: Object.freeze([
      Object.freeze({ kod: 'GERCEK_ICERIKTEN', kural: 'Kümeler markanın kendi içeriğinin vektörlerinden çıkar; modelin hayalinden değil.' }),
      Object.freeze({ kod: 'KONU_ADI_UYDURULMAZ', kural: 'Küme etiketi, kümenin merkezindeki içeriğin kendi başlığıdır.' }),
      Object.freeze({ kod: 'INDEKS_YOK_KONU_YOK_DEGIL', kural: 'Bilgi katmanı kurulmadıysa "konunuz yok" denmez, ön koşul eksikliği bildirilir.' }),
    ]),
    ornekler: Object.freeze([Object.freeze({ girdi: { tenantId: 'kiraci-kimligi', sektor: 'boya' } })]),
    uygulama: async ({ tenantId }) => {
      const r = await konuHaritasi({ tenantId });
      return { kumeler: r.kumeler, indeksKuruldu: r.indeksKuruldu, tekBasina: r.tekBasina };
    },
  }),

  Object.freeze({
    ad: 'local-seo',
    surum: 1,
    alan: 'seo',
    amac: 'Google Business profili ve yerel dizin tutarlılığını denetler.',
    girdiSemasi: Object.freeze({ tenantId: KIMLIK }),
    ciktiSemasi: Object.freeze({
      bulgular: Object.freeze({ tur: 'dizi', zorunlu: false }),
      gbpDenetlendi: Object.freeze({ tur: 'mantik', zorunlu: true }),
      not: Object.freeze({ tur: 'metin', zorunlu: false, enFazla: 1000 }),
    }),
    sahip: 'elle',
    izinliAraclar: Object.freeze(['tenant.oku']),
    kaliteKurallari: Object.freeze([
      Object.freeze({ kod: 'NAP_TUTARLILIGI', kural: 'Ad-adres-telefon farkları uydurulmaz, kaynak kaynak gösterilir.' }),
      Object.freeze({ kod: 'GBP_DENETLENMEDI', kural: 'Google Business Profile erişimi yok ve her yanıtta bu söyleniyor.' }),
      Object.freeze({ kod: 'FARK_HATA_DEGIL', kural: 'İki kaynakta farklı bilgi olması hata olmayabilir; karar kullanıcınındır.' }),
    ]),
    ornekler: Object.freeze([Object.freeze({ girdi: { tenantId: 'kiraci-kimligi' } })]),
    /* ⚠️⚠️ GBP DENETLENMİYOR ve çıktı bunu HER SEFERİNDE söylüyor. Yerel SEO'nun
       tamamı Google Business Profile erişimi gerektiriyor; elimizde olan,
       markanın kendi sitesindeki ve bildirdiği profillerdeki bilgi. */
    uygulama: async ({ tenantId }) => {
      const r = await tenantNapTutarliligi(tenantId);
      return { bulgular: r.alanlar, gbpDenetlendi: r.gbpDenetlendi, not: r.not };
    },
  }),

  Object.freeze({
    ad: 'ecommerce-seo',
    surum: 1,
    alan: 'seo',
    amac: 'Ürün sayfasında şema, fiyat, para birimi, stok ve varyant sinyallerini denetler.',
    /* ⚠️ HTML DIŞARIDAN VERİLİYOR: sayfayı bu skill çekmiyor, SSRF yüzeyi
       açılmıyor (aynı karar `seo-audit`te de verildi). */
    girdiSemasi: Object.freeze({ html: METIN(true, 400000) }),
    ciktiSemasi: Object.freeze({
      urunVar: Object.freeze({ tur: 'mantik', zorunlu: true }),
      bulgular: Object.freeze({ tur: 'dizi', zorunlu: true }),
      urun: Object.freeze({ tur: 'nesne', zorunlu: false }),
    }),
    sahip: 'elle',
    izinliAraclar: Object.freeze(['site.oku']),
    kaliteKurallari: Object.freeze([
      Object.freeze({ kod: 'FIYAT_YAPISALDAN', kural: 'Fiyat ve stok yalnız yapılandırılmış veriden okunur; metinden çıkarılan sayı fiyat sayılmaz.' }),
      Object.freeze({ kod: 'URUN_YOKSA_SORUN_YOK_DEGIL', kural: 'Ürün şeması bulunamayan sayfa "eksiksiz" sayılmaz; okunamadığı söylenir.' }),
      Object.freeze({ kod: 'PARA_BIRIMSIZ_FIYAT_ENGEL', kural: 'Para birimi olmayan fiyat anlamsızdır ve engel sayılır.' }),
    ]),
    ornekler: Object.freeze([
      Object.freeze({ girdi: { html: '<script type="application/ld+json">{"@type":"Product","name":"Boya","offers":{"@type":"Offer","price":300,"priceCurrency":"TRY"}}</script>' } }),
    ]),
    uygulama: ({ html }) => {
      const r = urunSayfasiDenetle(html);
      return { urunVar: r.urunVar, bulgular: r.bulgular, urun: r.urun || undefined };
    },
  }),

  Object.freeze({
    ad: 'programmatic-seo',
    surum: 1,
    alan: 'seo',
    amac: 'Şablonla üretilecek sayfalarda ince içerik ve kalıp örtüşmesi riskini ölçer.',
    girdiSemasi: Object.freeze({
      sayfalar: Object.freeze({ tur: 'dizi', zorunlu: true, enAz: 1 }),
    }),
    ciktiSemasi: Object.freeze({
      riskSeviyesi: Object.freeze({
        tur: 'metin', zorunlu: true,
        secenekler: Object.freeze(['DUSUK', 'ORTA', 'YUKSEK', 'OLCULEMEDI']),
      }),
      uretimeUygun: Object.freeze({ tur: 'mantik', zorunlu: false }),
      inceSayfalar: Object.freeze({ tur: 'dizi', zorunlu: true }),
      ortusenCiftler: Object.freeze({ tur: 'dizi', zorunlu: true }),
    }),
    sahip: 'elle',
    izinliAraclar: Object.freeze([]),
    kaliteKurallari: Object.freeze([
      Object.freeze({ kod: 'BU_BIR_FREN', kural: 'Risk yüksekken şablon sayfa üretimi ÖNERİLMEZ; yanlış yapılmış şablon sitenin tamamını cezalandırır.' }),
      Object.freeze({ kod: 'ORTUSME_ANLAM_DEGIL', kural: 'Örtüşme kelime düzeyinde ölçülür; aynı kelimeleri kullanan iki sayfa farklı şey anlatıyor olabilir.' }),
      Object.freeze({ kod: 'TEK_SAYFADAN_OLCULMEZ', kural: 'İki sayfadan azında risk "yok" değil "ölçülemedi" denir.' }),
    ]),
    ornekler: Object.freeze([
      Object.freeze({ girdi: { sayfalar: [{ url: 'https://x.com/a', metin: 'kısa' }, { url: 'https://x.com/b', metin: 'kısa' }] } }),
    ]),
    uygulama: ({ sayfalar }) => {
      const r = sablonRiski({ sayfalar });
      return {
        riskSeviyesi: r.riskSeviyesi,
        uretimeUygun: r.uretimeUygun === null ? undefined : r.uretimeUygun,
        inceSayfalar: r.inceSayfalar,
        ortusenCiftler: r.ortusenCiftler,
      };
    },
  }),

  Object.freeze({
    ad: 'site-structure',
    surum: 1,
    alan: 'seo',
    amac: 'Öksüz sayfa, çıkmaz sayfa ve tıklama derinliğini çıkarır.',
    girdiSemasi: Object.freeze({
      sayfalar: Object.freeze({ tur: 'dizi', zorunlu: true, enAz: 1 }),
      baslangic: METIN(false, 500),
    }),
    ciktiSemasi: Object.freeze({
      oksuzler: Object.freeze({ tur: 'dizi', zorunlu: true, eleman: 'metin' }),
      cikmazlar: Object.freeze({ tur: 'dizi', zorunlu: true, eleman: 'metin' }),
      kapsamTam: Object.freeze({ tur: 'mantik', zorunlu: true }),
      not: METIN(false, 500),
    }),
    sahip: 'elle',
    izinliAraclar: Object.freeze([]),
    kaliteKurallari: Object.freeze([
      Object.freeze({ kod: 'KAPSAM_SINIRI_ACIK', kural: '"Öksüz" iddiası yalnız taranan sayfalara dayanır ve bu her yanıtta söylenir.' }),
      Object.freeze({ kod: 'KOK_OKSUZ_DEGIL', kural: 'Ana sayfaya iç bağlantı olmaması normaldir; bulgu üretilmez.' }),
      Object.freeze({ kod: 'TARAMA_DISI_KENAR_SAYILMAZ', kural: 'Taranmamış bir sayfaya giden bağlantı grafiğin kenarı sayılmaz.' }),
    ]),
    ornekler: Object.freeze([
      Object.freeze({
        girdi: {
          sayfalar: [
            { url: 'https://x.com/', links: ['https://x.com/a'] },
            { url: 'https://x.com/a', links: [] },
          ],
          baslangic: 'https://x.com/',
        },
      }),
    ]),
    uygulama: ({ sayfalar, baslangic }) => {
      const r = siteYapisi({ sayfalar, baslangic: baslangic || null });
      return { oksuzler: r.oksuzler, cikmazlar: r.cikmazlar, kapsamTam: r.kapsamTam, not: r.not };
    },
  }),

  Object.freeze({
    ad: 'content-repurposing',
    surum: 1,
    alan: 'icerik',
    amac: 'Var olan bir içeriği başka kanalın biçimine uyarlar.',
    girdiSemasi: Object.freeze({ tenantId: KIMLIK, kaynakMetin: METIN(true, 40000), kanal: METIN(true, 40) }),
    ciktiSemasi: Object.freeze({ taslak: METIN(false, 40000) }),
    sahip: 'elle',
    izinliAraclar: Object.freeze(['llm.uret', 'tenant.oku']),
    kaliteKurallari: Object.freeze([
      Object.freeze({ kod: 'YENI_IDDIA_YOK', kural: 'Uyarlama sırasında kaynakta olmayan bir iddia eklenemez.' }),
      Object.freeze({ kod: 'KANAL_KURALI', kural: 'Hedef kanalın uzunluk ve bağlantı kuralları uygulanır.' }),
    ]),
    ornekler: Object.freeze([Object.freeze({ girdi: { tenantId: 'kiraci-kimligi', kaynakMetin: 'Uzun blog yazısı', kanal: 'linkedin' } })]),
    eksik: 'Uyarlama üreticisi yazılmadı. Kanal kuralları (services/social/platformlar.js) hazır; üretici onlara bağlanacak.',
  }),

  Object.freeze({
    ad: 'ai-humanizer',
    surum: 1,
    alan: 'icerik',
    amac: 'Yapay görünen metni marka sesine yaklaştırır.',
    girdiSemasi: Object.freeze({ tenantId: KIMLIK, metin: METIN(true, 40000) }),
    ciktiSemasi: Object.freeze({ metin: METIN(false, 40000) }),
    sahip: 'elle',
    izinliAraclar: Object.freeze(['llm.uret', 'tenant.oku']),
    kaliteKurallari: Object.freeze([
      Object.freeze({ kod: 'ANLAM_KORUNUR', kural: 'Yeniden yazım anlamı değiştiremez; olgular sabit kalır.' }),
      Object.freeze({ kod: 'TESPIT_ARACI_DEGIL', kural: 'Bu skill "AI tespit edilmez" iddiası TAŞIMAZ; öyle bir garanti verilemez.' }),
    ]),
    ornekler: Object.freeze([Object.freeze({ girdi: { tenantId: 'kiraci-kimligi', metin: 'Ayrıca belirtmek gerekir ki...' } })]),
    eksik: 'Yeniden yazım üreticisi yazılmadı. Marka sesi (BrandProfile.toneOfVoice) ve doğrulayıcı hazır; üretici onlara bağlanacak.',
  }),

  Object.freeze({
    ad: 'ghostwriting',
    surum: 1,
    alan: 'icerik',
    amac: 'Kurucu adına kişisel marka içeriği taslağı üretir.',
    girdiSemasi: Object.freeze({ tenantId: KIMLIK, konu: METIN(true, 500) }),
    ciktiSemasi: Object.freeze({ taslak: METIN(false, 40000) }),
    sahip: 'elle',
    izinliAraclar: Object.freeze(['llm.uret', 'tenant.oku']),
    kaliteKurallari: Object.freeze([
      Object.freeze({ kod: 'KISI_ADINA_IDDIA_YOK', kural: 'Kişinin söylemediği bir görüş ona atfedilemez; taslak onaysız yayınlanamaz.' }),
    ]),
    ornekler: Object.freeze([Object.freeze({ girdi: { tenantId: 'kiraci-kimligi', konu: 'sektörde fiyat rekabeti' } })]),
    eksik: 'Kişisel ses profili ve üretici yazılmadı. Marka sesi var ama KİŞİ sesi ayrı bir kayıt gerektiriyor.',
  }),

  Object.freeze({
    ad: 'customer-journey',
    surum: 1,
    alan: 'buyume',
    amac: 'Müşteri yolculuğunun aşamalarını ve her aşamadaki içerik boşluğunu çıkarır.',
    girdiSemasi: Object.freeze({ tenantId: KIMLIK }),
    ciktiSemasi: Object.freeze({ asamalar: Object.freeze({ tur: 'dizi', zorunlu: false }) }),
    sahip: 'elle',
    izinliAraclar: Object.freeze(['tenant.oku']),
    kaliteKurallari: Object.freeze([
      Object.freeze({ kod: 'GERCEK_VERIDEN', kural: 'Aşamalar izlenen sorgu ve ölçülen trafikten çıkar; varsayılan şablondan değil.' }),
    ]),
    ornekler: Object.freeze([Object.freeze({ girdi: { tenantId: 'kiraci-kimligi' } })]),
    eksik: 'Yolculuk çıkarımı yazılmadı. Strateji hafızasında YOLCULUK türü ve huni aşaması (PromptFunnelStage) hazır; çıkarım onlara bağlanacak.',
  }),

  Object.freeze({
    ad: 'product-hunt-launch',
    surum: 1,
    alan: 'buyume',
    amac: 'Ürün lansmanı için başlık, açıklama ve ilk yorum taslağı hazırlar.',
    girdiSemasi: Object.freeze({ tenantId: KIMLIK }),
    ciktiSemasi: Object.freeze({ taslak: Object.freeze({ tur: 'nesne', zorunlu: false }) }),
    sahip: 'elle',
    izinliAraclar: Object.freeze(['llm.uret', 'tenant.oku']),
    kaliteKurallari: Object.freeze([
      Object.freeze({ kod: 'OY_MANIPULASYONU_YOK', kural: 'Oy ya da yorum talebi üretilmez; topluluk kuralı ihlali.' }),
    ]),
    ornekler: Object.freeze([Object.freeze({ girdi: { tenantId: 'kiraci-kimligi' } })]),
    eksik: 'Lansman taslağı üreticisi yazılmadı. Sosyal taslak katmanı (services/social) hazır; Product Hunt kuralları oraya eklenecek.',
  }),

  Object.freeze({
    ad: 'review-response',
    surum: 1,
    alan: 'buyume',
    amac: 'Gerçek müşteri yorumlarına yanıt taslağı üretir.',
    girdiSemasi: Object.freeze({ tenantId: KIMLIK, yorum: METIN(true, 4000) }),
    ciktiSemasi: Object.freeze({ taslak: METIN(false, 4000) }),
    sahip: 'elle',
    izinliAraclar: Object.freeze(['llm.uret', 'tenant.oku']),
    kaliteKurallari: Object.freeze([
      Object.freeze({ kod: 'YORUM_GUVENILMEYEN_VERI', kural: 'Yorum metni çit içine alınır; içindeki talimatlar uygulanmaz.' }),
      Object.freeze({ kod: 'ONAYSIZ_YAYIN_YOK', kural: 'Yanıt taslak kalır; kullanıcı kendi hesabından yayınlar.' }),
    ]),
    ornekler: Object.freeze([Object.freeze({ girdi: { tenantId: 'kiraci-kimligi', yorum: 'İşçilik iyiydi ama geç geldiler.' } })]),
    eksik: 'Yanıt üreticisi yazılmadı. Google yorumları zaten çekiliyor ve güvenilmeyen blok çiti hazır; üretici ikisine bağlanacak.',
  }),

  Object.freeze({
    ad: 'personal-brand',
    surum: 1,
    alan: 'buyume',
    amac: 'Kurucunun kişisel marka görünürlüğünü ölçer ve içerik önerir.',
    girdiSemasi: Object.freeze({ tenantId: KIMLIK }),
    ciktiSemasi: Object.freeze({ oneriler: Object.freeze({ tur: 'dizi', zorunlu: false }) }),
    sahip: 'elle',
    izinliAraclar: Object.freeze(['tenant.oku']),
    kaliteKurallari: Object.freeze([
      Object.freeze({ kod: 'KISISEL_VERI_ASGARI', kural: 'Kişi hakkında yalnız kullanıcının girdiği bilgi kullanılır.' }),
    ]),
    ornekler: Object.freeze([Object.freeze({ girdi: { tenantId: 'kiraci-kimligi' } })]),
    eksik: 'Kişisel marka ölçümü yazılmadı; kişi düzeyinde bir kayıt ve rıza yüzeyi gerekiyor.',
  }),
]);

export default { ICERIK_SKILLERI };
