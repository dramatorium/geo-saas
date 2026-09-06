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

/** "Ölçüldü mü" + "neden ölçülemedi" ikilisi; birkaç skill aynı ayrımı taşıyor. */
const OLCULDU = Object.freeze({ tur: 'mantik', zorunlu: true });
const SEBEP = Object.freeze({ tur: 'metin', zorunlu: false, enFazla: 400 });

/**
 * Alt katmanın atlama kodunu kullanıcının okuyabileceği cümleye çevirir.
 *
 * ⚠️⚠️ ATLAMA KODU DIŞARI HAM ÇIKMIYOR ama YUTULMUYOR DA. `no_url` gibi bir
 *    kodu panele basmak kullanıcıya hiçbir şey anlatmaz; onu hiç göstermemek
 *    ise "sorun yok" diye okunur. Bilinmeyen bir kod da gizlenmiyor.
 */
function atlamaMetni(kod, bilinenler) {
  if (!kod) return 'Ölçüm yapılamadı; sebebi bildirilmedi.';
  return bilinenler[kod] || `Ölçüm yapılamadı (sebep kodu: ${String(kod).slice(0, 60)}).`;
}

const TARAMA_SEBEPLERI = Object.freeze({
  no_tenant: 'Bu site kayıtlarda bulunamadı.',
  no_url: 'Sitenin adresi girilmemiş; tarama yapılamadı.',
  error: 'Siteye ulaşılamadı; tarama yarıda kaldı.',
});

const SERP_SEBEPLERI = Object.freeze({
  no_serpapi_key: 'Sıralama ölçümü için gereken dış servis bağlı değil.',
  no_tenant: 'Bu site kayıtlarda bulunamadı.',
  no_queries: 'Sitenin adresi ya da izlenen araması yok; ölçülecek bir şey bulunamadı.',
  error: 'Sıralama servisine ulaşılamadı; ölçüm yapılamadı.',
});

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
    /* ⚠️ SÜRÜM 2 (09-06): çıktı sözleşmesi değişti (`olculdu`/`sebep` eklendi).
       Sürüm artırmasaydım aynı numaralı sözleşmenin iki farklı şekli olurdu. */
    surum: 2,
    alan: 'seo',
    amac: 'Sitede kırık bağlantı, yönlendirme zinciri ve kopya içerik arar.',
    girdiSemasi: Object.freeze({ tenantId: KIMLIK }),
    ciktiSemasi: Object.freeze({
      olculdu: OLCULDU,
      sebep: SEBEP,
      broken: Object.freeze({ tur: 'dizi', zorunlu: false }),
      redirects: Object.freeze({ tur: 'dizi', zorunlu: false }),
      duplicates: Object.freeze({ tur: 'dizi', zorunlu: false }),
      tarananSayfa: Object.freeze({ tur: 'tamsayi', zorunlu: false, enAz: 0 }),
      kopyaDenetimiAtlandi: Object.freeze({ tur: 'mantik', zorunlu: false }),
    }),
    sahip: 'elle',
    izinliAraclar: Object.freeze(['site.oku', 'tenant.oku', 'tenant.yaz']),
    kaliteKurallari: Object.freeze([
      Object.freeze({ kod: 'SSRF_KORUMALI', kural: 'Tüm istekler `safeGet` üzerinden; iç ağa çıkış engelli.' }),
      Object.freeze({ kod: 'SINIRLI', kural: 'En fazla 12 sayfa ve 40 iç bağlantı taranır; müşterinin sitesine yük bindirilmez.' }),
      Object.freeze({ kod: 'KISMI_SONUC', kural: 'Tek bir sayfanın düşmesi taramayı bozmaz; eksik olan ayrıca bildirilir.' }),
      Object.freeze({
        kod: 'TARANAMADI_TEMIZ_DEGIL',
        kural: 'Site taranamazsa boş liste dönmez; "kırık bağlantı yok" ile "tarayamadık" ayrı sonuçlardır.',
      }),
    ]),
    ornekler: Object.freeze([Object.freeze({ girdi: { tenantId: 'kiraci-kimligi' } })]),
    /* ⚠️⚠️ ALT KATMANIN ALAN ADLARI FARKLI ve bu 09-06'da ölçüldü: `runSiteCrawl`
       `brokenLinks` ve `redirectChains` döndürüyor, skill ise `broken`/`redirects`
       okuyordu. İkisi de HER ZAMAN `undefined` geliyor, `|| []` ile boşa düşüyor
       ve kullanıcı taraması BAŞARILI bir sitede bile "kırık bağlantı ve
       yönlendirme zinciri yok" okuyordu. Sessiz yanlış-negatif; 502 verenden
       daha tehlikeli, çünkü kimse bakmaz.
       ⚠️ Atlanan taramada listeler DÖNDÜRÜLMÜYOR (boş bile değil): boş dizi
          "aradık, bulamadık" diye okunur. */
    uygulama: async ({ tenantId }, { taramaFn = crawlTenantSite } = {}) => {
      const r = await taramaFn(tenantId, {});
      if (!r || r.skipped !== false) {
        return { olculdu: false, sebep: atlamaMetni(r?.reason, TARAMA_SEBEPLERI) };
      }
      return {
        olculdu: true,
        broken: r.brokenLinks || [],
        redirects: r.redirectChains || [],
        duplicates: r.duplicates || [],
        tarananSayfa: Number.isInteger(r.pagesCrawled) ? r.pagesCrawled : undefined,
        /* ⚠️ Kopya denetiminin bastırıldığı (JS kabuk site) durum GİZLENMİYOR;
           alt katman bunu bilerek bildiriyor, sözleşme de taşıyor. */
        kopyaDenetimiAtlandi: r.kopyaDenetimiAtlandi === true ? true : undefined,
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
    /* ⚠️⚠️ ALT KATMAN `Map` DÖNDÜRÜYOR, DİZİ DEĞİL (09-06 ölçümü).
       `parseRobotsRules` ajan -> kural haritası veriyor; sözleşme `dizi` beyan
       ettiği için her çağrı 502 ile düşüyordu. Üstelik `Map` JSON'a `{}` olarak
       serileşiyor, yani kapı olmasa kullanıcı boş bir nesne görecekti.
       Haritayı burada diziye çeviriyoruz; alt katmanın şeklini değiştirmek,
       onu çağıran `parseRobotsAiAccess`i de kırardı. */
    uygulama: ({ robotsTxt }) => ({
      rules: [...parseRobotsRules(robotsTxt).entries()].map(([userAgent, kural]) => ({
        userAgent,
        disallow: kural.disallow,
        allow: kural.allow,
      })),
    }),
  }),

  Object.freeze({
    ad: 'sitemap-discovery',
    /* ⚠️ SÜRÜM 2 (09-06): çıktıya `bulundu` ve `sitemapAdresleri` eklendi. */
    surum: 2,
    alan: 'seo',
    amac: 'Sitenin sitemap adresini bulur ve içindeki sayfaları listeler.',
    girdiSemasi: Object.freeze({ siteUrl: METIN(true, 500) }),
    ciktiSemasi: Object.freeze({
      bulundu: Object.freeze({ tur: 'mantik', zorunlu: true }),
      urls: Object.freeze({ tur: 'dizi', zorunlu: false, eleman: 'metin' }),
      sitemapAdresleri: Object.freeze({ tur: 'dizi', zorunlu: false, eleman: 'metin' }),
    }),
    sahip: 'elle',
    izinliAraclar: Object.freeze(['site.oku']),
    kaliteKurallari: Object.freeze([
      Object.freeze({ kod: 'SSRF_KORUMALI', kural: 'İstekler `safeGet` üzerinden; iç ağa çıkış engelli.' }),
      Object.freeze({ kod: 'BULUNAMADI_HATA_DEGIL', kural: 'Sitemap yoksa bu bir arıza değil, bir bulgudur.' }),
      Object.freeze({
        kod: 'SITEMAP_YOK_SAYFA_YOK_DEGIL',
        kural: 'Sitemap bulunamaması ile sitemap içinin boş olması ayrı sonuçlardır; ikisi tek boş listeye indirgenmez.',
      }),
    ]),
    ornekler: Object.freeze([Object.freeze({ girdi: { siteUrl: 'https://ornek.com' } })]),
    /* ⚠️⚠️ BURADA DA ALAN ADI TUTMUYORDU (09-06 ölçümü, denetim raporunun
       dışında çıktı): `discoverSitemap` `{siteUrl, sitemapUrls, pageUrls}`
       döndürüyor; skill `r.urls` okuyordu, yani sitemap'i DOLU olan bir sitede
       bile her zaman boş liste. Sessiz yanlış-negatif. */
    uygulama: async ({ siteUrl }, { kesifFn = discoverSitemap } = {}) => {
      const r = await kesifFn(siteUrl, {});
      const sitemapler = Array.isArray(r?.sitemapUrls) ? r.sitemapUrls : [];
      return {
        bulundu: sitemapler.length > 0,
        urls: Array.isArray(r?.pageUrls) ? r.pageUrls : [],
        sitemapAdresleri: sitemapler,
      };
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
    /* ⚠️ SÜRÜM 2 (09-06): çıktıya `bulundu`/`sebep` eklendi, `position` artık
       gerçekten tam sayı. */
    surum: 2,
    alan: 'seo',
    amac: 'Arama sonucu listesinde markanın kaçıncı sırada olduğunu bulur.',
    girdiSemasi: Object.freeze({
      organic: Object.freeze({ tur: 'dizi', zorunlu: true }),
      domain: METIN(true, 200),
    }),
    ciktiSemasi: Object.freeze({
      bulundu: Object.freeze({ tur: 'mantik', zorunlu: true }),
      position: Object.freeze({ tur: 'tamsayi', zorunlu: false, enAz: 1 }),
      url: METIN(false, 1000),
      sebep: SEBEP,
    }),
    sahip: 'elle',
    izinliAraclar: Object.freeze([]),
    kaliteKurallari: Object.freeze([
      Object.freeze({ kod: 'BULUNAMADI_NULL', kural: 'Domain listede yoksa pozisyon boş kalır; 0 ya da 100 uydurulmaz.' }),
      Object.freeze({
        kod: 'LISTEDE_YOK_ILE_SIRA_OKUNMADI_AYRI',
        kural: 'Adres listede hiç yoksa ile listede olup sıra numarası okunamadıysa aynı sonuç verilmez.',
      }),
    ]),
    ornekler: Object.freeze([
      Object.freeze({ girdi: { organic: [{ link: 'https://x.com', position: 1 }], domain: 'x.com' } }),
    ]),
    /* ⚠️⚠️ NESNENİN TAMAMI `position` ALANINA YAZILIYORDU (09-06 ölçümü).
       `parseOrganicRank` `{position, url, title}` döndürüyor; sözleşme
       `position: tamsayi` beyan ettiği için her çağrı 502 ile düşüyordu.
       ⚠️ `position` alt katmanda `null` olabiliyor (satırda sıra numarası yok):
          o durum "listede yok" DEĞİL, "sıra okunamadı"; ikisini tek boş değere
          indirgemek markayı hiç sıralanmamış gösterirdi. */
    uygulama: ({ organic, domain }) => {
      const r = parseOrganicRank(organic, domain);
      if (!r) return { bulundu: false, sebep: 'Bu adres verilen sonuç listesinde yok.' };
      if (!Number.isInteger(r.position)) {
        return { bulundu: true, url: r.url || undefined, sebep: 'Adres listede var ama sıra numarası okunamadı.' };
      }
      return { bulundu: true, position: r.position, url: r.url || undefined };
    },
  }),

  Object.freeze({
    ad: 'rank-tracking',
    /* ⚠️ SÜRÜM 2 (09-06): çıktıya `sebep` ve ölçüm sayıları eklendi. */
    surum: 2,
    alan: 'seo',
    amac: 'İzlenen sorgular için sıralamayı ölçer ve zaman serisine yazar.',
    girdiSemasi: Object.freeze({ tenantId: KIMLIK }),
    ciktiSemasi: Object.freeze({
      olculdu: OLCULDU,
      sebep: SEBEP,
      olculenSorgu: Object.freeze({ tur: 'tamsayi', zorunlu: false, enAz: 0 }),
      siralananSorgu: Object.freeze({ tur: 'tamsayi', zorunlu: false, enAz: 0 }),
    }),
    sahip: 'elle',
    izinliAraclar: Object.freeze(['tenant.oku', 'tenant.yaz']),
    /* ⚠️⚠️ ÜCRETLİ VE BUNU ARTIK SÖYLÜYOR (09-06). Bu skill her izlenen sorgu
       için 1 ücretli SerpApi araması yapıyor (tavan 8), ama `maliyetli`
       yalnız `llm.uret`e baktığı için panelde BEDAVA görünüyordu: ne uyarı
       çiziliyor ne onay soruluyordu, kullanıcı tek tıkla ücretli kotadan
       yiyordu. */
    ucretliKaynaklar: Object.freeze(['SERPAPI']),
    kaliteKurallari: Object.freeze([
      Object.freeze({ kod: 'KOTA_BILINCLI', kural: 'Ücretli SERP kotası harcar; otomatik nöbette KAPALI, elle tetiklenir.' }),
      Object.freeze({ kod: 'ANAHTAR_YOKSA_SESSIZ', kural: 'SerpApi anahtarı yoksa fırlatmaz, ölçüm yapılmadığını ve sebebini bildirir.' }),
    ]),
    ornekler: Object.freeze([Object.freeze({ girdi: { tenantId: 'kiraci-kimligi' } })]),
    /* ⚠️⚠️ `aktor: MANUEL` BİLDİRİLİYOR, ham çağrı YAPILMIYOR. Nöbetçi
       (`test/kapi-uretende.test.js`) bu ham çağrıyı yakaladı ve haklıydı:
       aktörsüz çağrı plan kapısını atlar. Skill ucu ADMIN tarafından ELLE
       tetikleniyor, yani doğru aktör MANUEL; otonom demek, nöbet kotasından
       yemek olurdu. */
    uygulama: async ({ tenantId }, { takipFn = trackTenantSerpRank } = {}) => {
      const r = await takipFn(tenantId, { aktor: SERP_AKTORLERI.MANUEL });
      /* ⚠️ `skipped` bir HATA DEĞİL bir DURUM: anahtar yok ya da kota dolu.
         `true` dönmek "ölçtük" demek olurdu.
         ⚠️ Sebep artık YAZILIYOR: eskiden yalnız `olculdu:false` dönüyordu ve
            kullanıcı anahtar mı yok, kota mı doldu, sorgu mu yok ayırt
            edemiyordu. Kapı kendi Türkçe cümlesini üretmişse o kullanılıyor
            (kota/plan mesajları oradan geliyor). */
      if (!r || r.skipped !== false) {
        return { olculdu: false, sebep: r?.sebep || atlamaMetni(r?.reason, SERP_SEBEPLERI) };
      }
      return {
        olculdu: true,
        olculenSorgu: Number.isInteger(r.totalQueries) ? r.totalQueries : undefined,
        siralananSorgu: Number.isInteger(r.rankedCount) ? r.rankedCount : undefined,
      };
    },
  }),

  Object.freeze({
    ad: 'competitive-analysis',
    /* ⚠️ SÜRÜM 2 (09-06): atlama durumu artık `onPage` nesnesinin içinde
       gizlenmiyor, kendi alanında bildiriliyor. */
    surum: 2,
    alan: 'seo',
    amac: 'Markayı rakiplerle on-page ve sıralama ekseninde yan yana koyar.',
    girdiSemasi: Object.freeze({ tenantId: KIMLIK }),
    ciktiSemasi: Object.freeze({
      olculdu: OLCULDU,
      sebep: SEBEP,
      onPage: Object.freeze({ tur: 'nesne', zorunlu: false }),
      rakipSayisi: Object.freeze({ tur: 'tamsayi', zorunlu: false, enAz: 0 }),
    }),
    sahip: 'elle',
    izinliAraclar: Object.freeze(['site.oku', 'tenant.oku']),
    kaliteKurallari: Object.freeze([
      Object.freeze({ kod: 'ADIL_KIYAS', kural: 'Aynı ölçüm aynı anda ve aynı yöntemle yapılır; farklı zamanların sayıları kıyaslanmaz.' }),
      Object.freeze({ kod: 'RAKIP_SITESI_YORULMAZ', kural: 'Rakip başına tek istek; tarama yükü bindirilmez.' }),
      Object.freeze({
        kod: 'ATLAMA_GIZLENMEZ',
        kural: 'Kıyas yapılamadıysa boş bir kıyas nesnesi döndürülmez; sebebi ayrı alanda yazılır.',
      }),
    ]),
    ornekler: Object.freeze([Object.freeze({ girdi: { tenantId: 'kiraci-kimligi' } })]),
    /* ⚠️ Alt katman atlarken `{skipped:true, reason}` döndürüyor ve bu nesne
       eskiden olduğu gibi `onPage`e yazılıyordu: sözleşme şeklen geçerliydi
       (nesne), ama tüketici onu bir KIYAS sanıp içini okumaya çalışırdı. */
    uygulama: async ({ tenantId }, { kiyasFn = buildCompetitorSeoComparison } = {}) => {
      const r = await kiyasFn(tenantId);
      if (!r || r.skipped !== false) {
        return { olculdu: false, sebep: atlamaMetni(r?.reason, TARAMA_SEBEPLERI) };
      }
      return {
        olculdu: true,
        onPage: { tenant: r.tenant, competitors: r.competitors, generatedAt: r.generatedAt },
        rakipSayisi: Array.isArray(r.competitors) ? r.competitors.length : undefined,
      };
    },
  }),
]);

export default { SEO_SKILLERI };
