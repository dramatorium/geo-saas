/**
 * SEO skill'leri — mevcut uygulamalara bağlı sözleşmeler.
 *
 * ⚠️⚠️ HİÇBİRİ YENİ MOTOR YAZMIYOR. Her `uygulama` alanı, bu depoda ZATEN
 *    çalışan ve testleri olan bir fonksiyona bağlanıyor. Skill katmanının işi
 *    ad, sürüm, şema ve kalite kuralı vermek.
 */

import { analyzeOnPageSeo } from '../seo/onPageAudit.js';
import { crawlTenantSite } from '../seo/technicalCrawl.js';
import { generateMetaTags } from '../seo/metaTags.js';
import { validateSchemaPayload } from '../studio/schemaTypes.js';
import { parseOrganicRank, trackTenantSerpRank, SERP_AKTORLERI } from '../seo/serpRank.js';
import { buildCompetitorSeoComparison } from '../seo/competitorAudit.js';
import { parseRobotsRules } from '../seo/robotsAudit.js';
import { discoverSitemap } from '../boost/sitemap.js';

const METIN = (zorunlu = true, enFazla = 4000) => Object.freeze({ tur: 'metin', zorunlu, enFazla });
const KIMLIK = Object.freeze({ tur: 'metin', zorunlu: true, enAz: 1, enFazla: 64 });

export const SEO_SKILLERI = Object.freeze([
  Object.freeze({
    ad: 'seo-audit',
    surum: 1,
    alan: 'seo',
    amac: 'Bir sayfanın klasik on-page SEO sinyallerini ölçer ve 0-100 puan verir.',
    girdiSemasi: Object.freeze({ html: METIN(true, 400000), url: METIN(false, 500) }),
    ciktiSemasi: Object.freeze({
      score: Object.freeze({ tur: 'tamsayi', zorunlu: true, enAz: 0, enFazla: 100 }),
      checks: Object.freeze({ tur: 'dizi', zorunlu: true }),
    }),
    sahip: 'elle',
    izinliAraclar: Object.freeze(['site.oku']),
    kaliteKurallari: Object.freeze([
      Object.freeze({ kod: 'DETERMINISTIK', kural: 'Puan aynı HTML için her zaman aynı çıkar; modele sorulmaz.' }),
      Object.freeze({ kod: 'AGSIZ', kural: 'Sayfayı kendisi çekmez; HTML dışarıdan verilir, SSRF yüzeyi açılmaz.' }),
    ]),
    ornekler: Object.freeze([
      Object.freeze({ girdi: { html: '<html><head><title>Boya</title></head><body></body></html>', url: 'https://x.com' } }),
    ]),
    /* ⚠️⚠️ GEÇİRGEN DEĞİL, AÇIK SEÇİM. Alttaki fonksiyon `grade` ve `summary`
       de döndürüyor; hepsini olduğu gibi geçirmek iki soruna yol açardı:
       (a) sözleşme, vaat edilmeyen alanları da taşır ve tüketici onlara
       güvenir; (b) alt katman yarın bir alan eklerse skill çıktı şemasından
       düşer ve 502 verir. Sözleşme katmanı ne vaat ediyorsa onu döndürür. */
    uygulama: ({ html, url }) => {
      const r = analyzeOnPageSeo(html, { url });
      return { score: r.score, checks: r.checks || [] };
    },
  }),

  Object.freeze({
    ad: 'technical-seo',
    surum: 1,
    alan: 'seo',
    amac: 'Sitede kırık bağlantı, yönlendirme zinciri ve kopya içerik arar.',
    girdiSemasi: Object.freeze({ tenantId: KIMLIK }),
    ciktiSemasi: Object.freeze({
      broken: Object.freeze({ tur: 'dizi', zorunlu: false }),
      redirects: Object.freeze({ tur: 'dizi', zorunlu: false }),
      duplicates: Object.freeze({ tur: 'dizi', zorunlu: false }),
    }),
    sahip: 'elle',
    izinliAraclar: Object.freeze(['site.oku', 'tenant.oku', 'tenant.yaz']),
    kaliteKurallari: Object.freeze([
      Object.freeze({ kod: 'SSRF_KORUMALI', kural: 'Tüm istekler `safeGet` üzerinden; iç ağa çıkış engelli.' }),
      Object.freeze({ kod: 'SINIRLI', kural: 'En fazla 12 sayfa ve 40 iç bağlantı taranır; müşterinin sitesine yük bindirilmez.' }),
      Object.freeze({ kod: 'KISMI_SONUC', kural: 'Tek bir sayfanın düşmesi taramayı bozmaz; eksik olan ayrıca bildirilir.' }),
    ]),
    ornekler: Object.freeze([Object.freeze({ girdi: { tenantId: 'kiraci-kimligi' } })]),
    uygulama: async ({ tenantId }) => {
      const r = await crawlTenantSite(tenantId, {});
      return {
        broken: r?.broken || [],
        redirects: r?.redirects || [],
        duplicates: r?.duplicates || [],
      };
    },
  }),

  Object.freeze({
    ad: 'meta-description',
    surum: 1,
    alan: 'seo',
    amac: 'Doğrulanmış marka verisinden meta açıklama üretir.',
    girdiSemasi: Object.freeze({ businessData: Object.freeze({ tur: 'nesne', zorunlu: true }) }),
    ciktiSemasi: Object.freeze({ description: METIN(false, 200) }),
    sahip: 'elle',
    izinliAraclar: Object.freeze(['tenant.oku']),
    kaliteKurallari: Object.freeze([
      Object.freeze({ kod: 'UYDURMA_YOK', kural: 'Yalnız doğrulanmış tenant verisi kullanılır; fiyat/iddia/görsel uydurulmaz.' }),
      Object.freeze({ kod: 'UZUNLUK', kural: 'En fazla 160 karakter; kelime sınırından kırpılır.' }),
      Object.freeze({ kod: 'AD_YOKSA_NULL', kural: 'İşletme adı yoksa üretim yapılmaz, `null` döner.' }),
    ]),
    ornekler: Object.freeze([Object.freeze({ girdi: { businessData: { name: 'Lagant Yapı', city: 'İstanbul' } } })]),
    uygulama: ({ businessData }) => ({ description: generateMetaTags(businessData)?.description ?? null }),
  }),

  Object.freeze({
    ad: 'title-generator',
    surum: 1,
    alan: 'seo',
    amac: 'Doğrulanmış marka verisinden sayfa başlığı üretir.',
    girdiSemasi: Object.freeze({ businessData: Object.freeze({ tur: 'nesne', zorunlu: true }) }),
    ciktiSemasi: Object.freeze({ title: METIN(false, 120) }),
    sahip: 'elle',
    izinliAraclar: Object.freeze(['tenant.oku']),
    kaliteKurallari: Object.freeze([
      Object.freeze({ kod: 'UYDURMA_YOK', kural: 'Yalnız doğrulanmış tenant verisi kullanılır.' }),
      Object.freeze({ kod: 'UZUNLUK', kural: 'En fazla 60 karakter; kelime sınırından kırpılır.' }),
    ]),
    ornekler: Object.freeze([Object.freeze({ girdi: { businessData: { name: 'Lagant Yapı' } } })]),
    uygulama: ({ businessData }) => ({ title: generateMetaTags(businessData)?.title ?? null }),
  }),

  Object.freeze({
    ad: 'meta-tag-checker',
    surum: 1,
    alan: 'seo',
    amac: 'Sayfadaki title, açıklama, canonical ve Open Graph etiketlerini denetler.',
    girdiSemasi: Object.freeze({ html: METIN(true, 400000), url: METIN(false, 500) }),
    ciktiSemasi: Object.freeze({ checks: Object.freeze({ tur: 'dizi', zorunlu: true }) }),
    sahip: 'elle',
    izinliAraclar: Object.freeze(['site.oku']),
    kaliteKurallari: Object.freeze([
      Object.freeze({ kod: 'AYNI_MOTOR', kural: 'seo-audit ile aynı çözümleyiciyi kullanır; ikinci bir denetleyici yoktur.' }),
    ]),
    ornekler: Object.freeze([Object.freeze({ girdi: { html: '<html><head></head></html>' } })]),
    uygulama: ({ html, url }) => ({ checks: analyzeOnPageSeo(html, { url })?.checks || [] }),
  }),

  Object.freeze({
    ad: 'robots-checker',
    surum: 1,
    alan: 'seo',
    amac: 'robots.txt kurallarını ayrıştırır ve hangi tarayıcının neyi göremediğini gösterir.',
    girdiSemasi: Object.freeze({ robotsTxt: METIN(true, 100000) }),
    ciktiSemasi: Object.freeze({ rules: Object.freeze({ tur: 'dizi', zorunlu: false }) }),
    sahip: 'elle',
    izinliAraclar: Object.freeze(['site.oku']),
    kaliteKurallari: Object.freeze([
      Object.freeze({ kod: 'UYARI_DEGIL_OLCUM', kural: 'Kural okunur ve bildirilir; robots.txt kullanıcı adına DEĞİŞTİRİLMEZ.' }),
    ]),
    ornekler: Object.freeze([Object.freeze({ girdi: { robotsTxt: 'User-agent: *\nDisallow: /gizli' } })]),
    uygulama: ({ robotsTxt }) => ({ rules: parseRobotsRules(robotsTxt) || [] }),
  }),

  Object.freeze({
    ad: 'sitemap-discovery',
    surum: 1,
    alan: 'seo',
    amac: 'Sitenin sitemap adresini bulur ve içindeki sayfaları listeler.',
    girdiSemasi: Object.freeze({ siteUrl: METIN(true, 500) }),
    ciktiSemasi: Object.freeze({ urls: Object.freeze({ tur: 'dizi', zorunlu: false, eleman: 'metin' }) }),
    sahip: 'elle',
    izinliAraclar: Object.freeze(['site.oku']),
    kaliteKurallari: Object.freeze([
      Object.freeze({ kod: 'SSRF_KORUMALI', kural: 'İstekler `safeGet` üzerinden; iç ağa çıkış engelli.' }),
      Object.freeze({ kod: 'BULUNAMADI_HATA_DEGIL', kural: 'Sitemap yoksa bu bir arıza değil, bir bulgudur.' }),
    ]),
    ornekler: Object.freeze([Object.freeze({ girdi: { siteUrl: 'https://ornek.com' } })]),
    uygulama: async ({ siteUrl }) => {
      const r = await discoverSitemap(siteUrl, {});
      return { urls: Array.isArray(r?.urls) ? r.urls : [] };
    },
  }),

  Object.freeze({
    ad: 'schema-markup',
    surum: 1,
    alan: 'seo',
    amac: 'JSON-LD şemasını doğrular ve eksik/hatalı alanları bildirir.',
    girdiSemasi: Object.freeze({ schema: METIN(true, 200000) }),
    ciktiSemasi: Object.freeze({
      valid: Object.freeze({ tur: 'mantik', zorunlu: true }),
      issues: Object.freeze({ tur: 'dizi', zorunlu: false }),
    }),
    sahip: 'elle',
    izinliAraclar: Object.freeze([]),
    kaliteKurallari: Object.freeze([
      Object.freeze({ kod: 'DETERMINISTIK', kural: 'Doğrulama kurallı; modele sorulmaz.' }),
      Object.freeze({ kod: 'BOZUK_JSON_ACIK', kural: 'Ayrıştırılamayan şema sessizce geçersiz sayılmaz, sebebi bildirilir.' }),
    ]),
    ornekler: Object.freeze([Object.freeze({ girdi: { schema: '{"@type":"LocalBusiness","name":"X"}' } })]),
    uygulama: ({ schema }) => {
      const r = validateSchemaPayload(schema);
      return { valid: r.valid, issues: r.issues || [] };
    },
  }),

  Object.freeze({
    ad: 'serp-analysis',
    surum: 1,
    alan: 'seo',
    amac: 'Arama sonucu listesinde markanın kaçıncı sırada olduğunu bulur.',
    girdiSemasi: Object.freeze({
      organic: Object.freeze({ tur: 'dizi', zorunlu: true }),
      domain: METIN(true, 200),
    }),
    ciktiSemasi: Object.freeze({ position: Object.freeze({ tur: 'tamsayi', zorunlu: false, enAz: 1 }) }),
    sahip: 'elle',
    izinliAraclar: Object.freeze([]),
    kaliteKurallari: Object.freeze([
      Object.freeze({ kod: 'BULUNAMADI_NULL', kural: 'Domain listede yoksa pozisyon `null`; 0 ya da 100 uydurulmaz.' }),
    ]),
    ornekler: Object.freeze([Object.freeze({ girdi: { organic: [{ link: 'https://x.com' }], domain: 'x.com' } })]),
    uygulama: ({ organic, domain }) => ({ position: parseOrganicRank(organic, domain) ?? undefined }),
  }),

  Object.freeze({
    ad: 'rank-tracking',
    surum: 1,
    alan: 'seo',
    amac: 'İzlenen sorgular için sıralamayı ölçer ve zaman serisine yazar.',
    girdiSemasi: Object.freeze({ tenantId: KIMLIK }),
    ciktiSemasi: Object.freeze({ olculdu: Object.freeze({ tur: 'mantik', zorunlu: false }) }),
    sahip: 'elle',
    izinliAraclar: Object.freeze(['tenant.oku', 'tenant.yaz']),
    kaliteKurallari: Object.freeze([
      Object.freeze({ kod: 'KOTA_BILINCLI', kural: 'Ücretli SERP kotası harcar; otomatik nöbette KAPALI, elle tetiklenir.' }),
      Object.freeze({ kod: 'ANAHTAR_YOKSA_SESSIZ', kural: 'SerpApi anahtarı yoksa fırlatmaz, ölçüm yapılmadığını bildirir.' }),
    ]),
    ornekler: Object.freeze([Object.freeze({ girdi: { tenantId: 'kiraci-kimligi' } })]),
    /* ⚠️⚠️ `aktor: MANUEL` BİLDİRİLİYOR, ham çağrı YAPILMIYOR. Nöbetçi
       (`test/kapi-uretende.test.js`) bu ham çağrıyı yakaladı ve haklıydı:
       aktörsüz çağrı plan kapısını atlar. Skill ucu ADMIN tarafından ELLE
       tetikleniyor, yani doğru aktör MANUEL; otonom demek, nöbet kotasından
       yemek olurdu. */
    uygulama: async ({ tenantId }) => {
      const r = await trackTenantSerpRank(tenantId, { aktor: SERP_AKTORLERI.MANUEL });
      /* ⚠️ `skipped` bir HATA DEĞİL bir DURUM: anahtar yok ya da kota dolu.
         `true` dönmek "ölçtük" demek olurdu. */
      return { olculdu: Boolean(r) && r.skipped !== true };
    },
  }),

  Object.freeze({
    ad: 'competitive-analysis',
    surum: 1,
    alan: 'seo',
    amac: 'Markayı rakiplerle on-page ve sıralama ekseninde yan yana koyar.',
    girdiSemasi: Object.freeze({ tenantId: KIMLIK }),
    ciktiSemasi: Object.freeze({ onPage: Object.freeze({ tur: 'nesne', zorunlu: false }) }),
    sahip: 'elle',
    izinliAraclar: Object.freeze(['site.oku', 'tenant.oku']),
    kaliteKurallari: Object.freeze([
      Object.freeze({ kod: 'ADIL_KIYAS', kural: 'Aynı ölçüm aynı anda ve aynı yöntemle yapılır; farklı zamanların sayıları kıyaslanmaz.' }),
      Object.freeze({ kod: 'RAKIP_SITESI_YORULMAZ', kural: 'Rakip başına tek istek; tarama yükü bindirilmez.' }),
    ]),
    ornekler: Object.freeze([Object.freeze({ girdi: { tenantId: 'kiraci-kimligi' } })]),
    uygulama: async ({ tenantId }) => ({ onPage: await buildCompetitorSeoComparison(tenantId) }),
  }),
]);

export default { SEO_SKILLERI };
