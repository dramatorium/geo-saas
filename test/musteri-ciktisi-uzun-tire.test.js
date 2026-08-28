/**
 * MÜŞTERİNİN SAYFASINA UZUN TİRE (U+2014) BASILIYOR MU.
 *
 * ⚠️⚠️ ÖLÇÜLEN AÇIK (2026-08-28). `services/seo/metaTags.js` üretilen başlığı
 *    `${ad} U+2014 ${odak}`, açıklamayı `${ad} U+2014 ${sehir}.` biçiminde
 *    kuruyordu ve bu iki dize müşterinin CANLI sayfasına basılıyor: Cloudflare Worker
 *    `<title>`ı HTMLRewriter ile yeniden yazıyor, WP eklentisi
 *    `pre_get_document_title` kancasıyla aynısını yapıyor. Uzun tire bu projede
 *    yasak (kullanıcının açık kuralı); ayrıca 60 karakterlik başlık penceresinde
 *    yazı tipine göre farklı genişlikte çizilip öngörülemez kırpma üretiyor.
 *
 * ⚠️ NÖBETÇİ İKİ KATMANLI, BİLEREK:
 *      1) DAVRANIŞ: üretecin gerçek çıktısında U+2014 aranıyor. Asıl iddia bu.
 *      2) KAYNAK: müşteriye metin üreten modüllerin dize sabitlerinde U+2014
 *         aranıyor. Davranış testi yalnız çağırdığı dalları görür; kaynak
 *         taraması, henüz test edilmemiş bir dalda yeni bir uzun tire
 *         doğduğunda da öter.
 *    Kaynak taraması YORUMLARI ELİYOR: bir düzeltmeyi anlatan yorum, düzelttiği
 *    karakteri anmak zorunda kalabilir ve nöbetçi kendi açıklamasını hata
 *    sanardı (bu tuzağa bu depoda daha önce iki kez düşüldü).
 *
 * ⚠️ KAPSAM DIŞI, ÖLÇÜLDÜ VE AÇIK BIRAKILDI: `services/content/contentBrief.js`
 *    satır 8 ve 11'de aynı ihlal var ("Nasıl seçilir U+2014 karar kriterleri"), o
 *    metinler de içerik brief'i olarak müşteriye gidiyor. Bu turda o dosyaya
 *    yazma yetkisi yoktu; listeye eklenmesi, düzeltmesiyle birlikte yapılmalı.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { generateMetaTags, metaTagsHtmlBlock } from '../services/seo/metaTags.js';
import { buildInstructions, buildMetaBlock } from '../services/connectors/manualConnector.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
/* ⚠️ Dosyadaki TEK uzun tire burası olmak zorunda: aradığımız karakteri
   yazmadan arayamayız. Yorumlarda bile tekrar etmiyoruz, `U+2014` diye
   anıyoruz; yoksa bu dosya kendi yasakladığı şeyin deposuna dönerdi. */
const UZUN_TIRE = String.fromCharCode(0x2014);

/** Müşteriye giden metin üreten modüller. */
const MUSTERIYE_METIN_URETENLER = [
  'services/seo/metaTags.js',
  'services/insights/coaching.js',
  'services/connectors/manualConnector.js',
  'services/connectors/wordpressConnector.js',
  'services/connectors/edgeConnector.js',
];

/**
 * Yorumları eler.
 *
 * ⚠️ `//` ararken önündeki karakteri koruyoruz: `https://` bir yorum değil ve
 *    naif bir eleme adresin yarısını yiyip taramayı sessizce daraltırdı.
 */
function yorumsuz(kaynak) {
  return kaynak.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/(^|[^:])\/\/[^\n]*/g, '$1 ');
}

test('⚠️⚠️ generateMetaTags ÇIKTISINDA uzun tire yok (canlı <title> bu)', () => {
  const senaryolar = [
    { companyName: 'Karanfil Çiçekçilik', industryKeywords: ['çiçek teslimatı', 'düğün aranjmanı'], city: 'Rize' },
    { companyName: 'Acme', industryKeywords: ['yazılım'] },
    { companyName: 'Acme', city: 'Ankara' },                       // odak yok -> ikinci dal
    { companyName: 'Acme' },                                        // ne odak ne şehir
    { companyName: 'Acme', city: 'İzmir', reviews: { rating: 4.8, count: 40 } },
  ];

  for (const girdi of senaryolar) {
    const meta = generateMetaTags(girdi);
    if (!meta) continue;
    for (const [alan, deger] of Object.entries({
      title: meta.title,
      description: meta.description,
      ogTitle: meta.og.title,
      ogDescription: meta.og.description,
      blok: metaTagsHtmlBlock(meta),
    })) {
      assert.ok(!String(deger).includes(UZUN_TIRE),
        `müşterinin sayfasına uzun tire basılıyor (${alan}): ${deger}`);
    }
  }
});

test('⚠️ ayırıcı KAYBOLMADI, düz tireye döndü (aşırı düzeltme kontrolü)', () => {
  /* Uzun tireyi silip yerine hiçbir şey koymamak başlığı "AcmeKombi servisi"
     yapardı. İddia "ayırıcı yok" değil, "ayırıcı düz tire". */
  const meta = generateMetaTags({ companyName: 'Acme', industryKeywords: ['kombi servisi'] });
  assert.equal(meta.title, 'Acme - kombi servisi');

  const sadeceSehir = generateMetaTags({ companyName: 'Acme', city: 'Ankara' });
  assert.match(sadeceSehir.description, /^Acme - Ankara\.$/);
});

test('⚠️ manuel paketin müşteriye giden dosyalarında uzun tire yok', () => {
  /* `meta-block.html` doğrudan müşterinin `<head>`ine yapıştırılıyor,
     `KURULUM.txt` ise onun yanında duruyor. */
  const blok = buildMetaBlock({
    title: 'Acme - kombi servisi', metaDescription: 'Ankara ve çevresinde kombi servisi.',
  });
  const talimat = buildInstructions({
    document: { canonicalUrl: 'https://acme.example/x' },
    revision: { revisionNumber: 2, id: 'r2', contentHash: 'h' },
  });

  assert.ok(!blok.includes(UZUN_TIRE), `meta bloğunda uzun tire: ${blok}`);
  assert.ok(!talimat.includes(UZUN_TIRE), `kurulum talimatında uzun tire: ${talimat}`);
});

test('⚠️⚠️ METİN ÜRETEN MODÜLLERİN DİZELERİNDE uzun tire yok (sınıf nöbetçisi)', () => {
  for (const gorece of MUSTERIYE_METIN_URETENLER) {
    const kaynak = readFileSync(path.join(ROOT, gorece), 'utf8');
    const kod = yorumsuz(kaynak);
    const kirli = kod
      .split('\n')
      .map((satir, i) => [i + 1, satir])
      .filter(([, satir]) => satir.includes(UZUN_TIRE));

    assert.deepEqual(
      kirli, [],
      `${gorece}: yorum DIŞINDA uzun tire var (müşteri metnine sızabilir): `
      + kirli.map(([n, s]) => `${n}: ${s.trim()}`).join(' | '),
    );
  }
});
