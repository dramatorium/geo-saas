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
import { kaynakBoslugGirdisi, tazelikGirdisi } from './veri.js';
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
    ciktiSemasi: Object.freeze({
      sourceDomains: Object.freeze({ tur: 'dizi', zorunlu: false }),
      /* ⚠️⚠️ "ÖLÇTÜK VE BOŞ" İLE "ÖLÇEMEDİK" AYRI ALANLARDA. İkisini de boş
         liste olarak döndürmek, hiç tarama koşmamış bir siteye "rakiplerin
         öne çıktığı kaynak yok" demek olurdu; ürünün ücretli vaadinin tam
         tersi bir yanlış-negatif. */
      olculdu: Object.freeze({ tur: 'mantik', zorunlu: true }),
      sebep: Object.freeze({ tur: 'metin', zorunlu: false, enFazla: 60 }),
    }),
    sahip: 'elle',
    izinliAraclar: Object.freeze(['tenant.oku']),
    kaliteKurallari: Object.freeze([
      Object.freeze({ kod: 'OLCULEN_TARAMA', kural: 'Yalnız gerçekten koşmuş taramalardan üretilir; tahmin yapılmaz.' }),
      Object.freeze({ kod: 'EKSIK_MOTOR_GORUNUR', kural: 'Kısmi tarama sonucu tam sonuç gibi sunulmaz.' }),
      Object.freeze({ kod: 'OLCULEMEDI_GORUNUR', kural: 'Tarama yoksa boş liste değil "ölçülemedi" bildirilir.' }),
    ]),
    ornekler: Object.freeze([Object.freeze({ girdi: { tenantId: 'kiraci-kimligi' } })]),
    /* ⚠️⚠️ ALT KATMAN NESNE ALIYOR, DİZE DEĞİL (09-06 düzeltmesi).
       `buildSourceGapAnalysis(tenantId)` diye DİZE geçiliyordu; fonksiyon
       `{ metric, tenant, competitors }` bekliyor, yani her çağrıda boş
       sonuç dönüyordu ve HATA DA VERMİYORDU. Kullanıcı bunu "boşluk yok"
       diye okuyordu. Veri okuması `veri.js` üzerinden: skill dosyaları
       veritabanına dokunmuyor ve o kural nöbetçili. */
    uygulama: async ({ tenantId }) => {
      const g = await kaynakBoslugGirdisi(tenantId);
      if (!g.olculdu) return { sourceDomains: [], olculdu: false, sebep: g.sebep };
      const r = buildSourceGapAnalysis({ metric: g.metric, tenant: g.tenant, competitors: g.competitors });
      return { sourceDomains: r?.sourceDomains || [], olculdu: true };
    },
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
    ciktiSemasi: Object.freeze({
      alerts: Object.freeze({ tur: 'dizi', zorunlu: false }),
      /* ⚠️⚠️ "HİÇ YAYIN YOK" ile "HEPSİ TAZE" ayrı: ikisini de boş liste
         göstermek, hiç içerik yayınlamamış bir siteye "içerikleriniz güncel"
         demek olurdu. */
      olculdu: Object.freeze({ tur: 'mantik', zorunlu: true }),
      sebep: Object.freeze({ tur: 'metin', zorunlu: false, enFazla: 60 }),
      eskiyenSayisi: Object.freeze({ tur: 'tamsayi', zorunlu: false, enAz: 0 }),
    }),
    sahip: 'elle',
    izinliAraclar: Object.freeze(['tenant.oku']),
    kaliteKurallari: Object.freeze([
      Object.freeze({ kod: 'TARIH_UYDURULMAZ', kural: 'Yayın tarihi okunamayan sayfa "eski" sayılmaz, ölçülemedi denir.' }),
      Object.freeze({ kod: 'OLCULEMEDI_GORUNUR', kural: 'Hiç yayın yoksa boş liste değil "ölçülemedi" bildirilir.' }),
    ]),
    ornekler: Object.freeze([Object.freeze({ girdi: { tenantId: 'kiraci-kimligi' } })]),
    /* ⚠️⚠️ ALT KATMAN NESNE ALIYOR VE NESNE DÖNDÜRÜYOR (09-06 düzeltmesi).
       `buildFreshnessAlerts(tenantId)` diye DİZE geçiliyor ve dönen NESNE
       `alerts` (dizi) alanına yazılıyordu; sonuç her çağrıda 502 idi. */
    uygulama: async ({ tenantId }) => {
      const g = await tazelikGirdisi(tenantId);
      if (!g.olculdu) return { alerts: [], olculdu: false, sebep: g.sebep };
      const r = buildFreshnessAlerts({ contentDrafts: g.taslaklar });
      return { alerts: r?.items || [], olculdu: true, eskiyenSayisi: r?.staleCount ?? 0 };
    },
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
    ciktiSemasi: Object.freeze({
      sssSayisi: Object.freeze({ tur: 'tamsayi', zorunlu: false, enAz: 0 }),
      /* ⚠️⚠️ KALİTE KURALI ("0 soru değil ölçemedik denir") ÇIKTI ŞEMASINDA
         KARŞILIĞI OLMADAN YAZILIYDI, yani uygulanamıyordu. Ajan yolu aynı
         durumda `FAQ_DEGRADED` fırlatıp koşumu DEGRADED işaretliyor
         (`services/agents/isler.js`), skill yolu ise 200 + boş nesne
         döndürüyordu: aynı alt fonksiyon, iki farklı dürüstlük. */
      olculdu: Object.freeze({ tur: 'mantik', zorunlu: true }),
      sebep: Object.freeze({ tur: 'metin', zorunlu: false, enFazla: 80 }),
    }),
    sahip: 'sss-tazeleme',
    izinliAraclar: Object.freeze(['llm.uret', 'site.oku', 'tenant.oku', 'tenant.yaz']),
    /* ⚠️⚠️ KÜNYE BEYAN EDİLİYOR ÇÜNKÜ MODEL GERÇEKTEN ÇAĞRILIYOR:
       `refreshTenantFaqs` → `generateFaqs` → `generate(..., promptKunyesi('sss-uretimi'))`.
       Bu iki beyanın (araç ve künye) ayrışması, ya ücretsiz sanılan bir
       harcama ya da boşuna sorulan bir onay demek; ikisi de ölçüldü. */
    promptAdi: 'sss-uretimi',
    kaliteKurallari: Object.freeze([
      Object.freeze({ kod: 'GROUNDED', kural: 'Sorular site metnine dayanır; uydurma hizmet ya da fiyat üretilmez.' }),
      Object.freeze({ kod: 'DEGRADE_ACIK', kural: 'Site metni çekilemezse "0 soru" değil "ölçemedik" denir.' }),
    ]),
    ornekler: Object.freeze([Object.freeze({ girdi: { tenantId: 'kiraci-kimligi' } })]),
    /* ⚠️⚠️ `null` DÖNÜŞÜ "0 SSS" DEĞİL. `refreshTenantFaqs` site metni
       çekilemediğinde `null` döndürüyor; bunu 0'a çevirmek, ölçemediğimiz bir
       siteye "hiç sorunuz yok" demek olurdu. */
    uygulama: async ({ tenantId }) => {
      const f = await refreshTenantFaqs(tenantId);
      if (!Array.isArray(f)) {
        return { olculdu: false, sebep: 'Site metni çekilemedi; soru üretilemedi.' };
      }
      return { sssSayisi: f.length, olculdu: true };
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







]);

export default { ICERIK_SKILLERI };
