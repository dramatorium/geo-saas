/**
 * WORDPRESS CONNECTOR: İÇ BAĞLANTI KEŞFİ (site grafiğinin tek gerçek girdisi).
 *
 * ⚠️⚠️ NEDEN VAR (08-28, ölçülerek bulundu). `connectorMetadata.internalLinks`
 *    alanını ÜRETİMDE HİÇBİR ŞEY yazmıyordu: tek yazıcı `discoverDocuments` idi
 *    ve yalnız `{postType, modified}` yazıyordu, alanı dolduran tek yer
 *    TESTLERDİ. Sonucunda site grafiği her müşteride, her koşuda edges=0
 *    görüyor ve bütün sayfaları "yetim" + "çıkışsız" ilan ediyordu (ölçüldü:
 *    6 sayfa, edges=0, orphanCount=5, deadEndCount=6). Para ödeyen müşteriye
 *    kendi sitesi hakkında uydurma teşhis gösteriliyordu.
 *
 * ⚠️ AĞ YOK: bütün istekler enjekte edilen `requestFn` ile karşılanıyor.
 */

import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';

import prisma from '../services/db/prisma.js';
import { encryptSecret } from '../services/crypto/secretBox.js';
import {
  MAX_INTERNAL_LINKS_PER_DOCUMENT,
  icBaglantilariCikar,
  wordpressConnector,
} from '../services/connectors/wordpressConnector.js';

const TENANT = 'tnt-wp';
const SITE = 'https://musteri.example';

const GOVDE_ANA = `
  <p>Hizmetlerimiz: <a href="/hizmetler/">hizmetler</a> ve
  <a href="${SITE}/iletisim">iletisim</a>.</p>
  <p>Kaynak: <a href="https://baska-site.example/x">dis bagimsiz</a>,
  <a href="mailto:info@musteri.example">e-posta</a>,
  <a href="#kayit">ayni sayfa</a>.</p>
`;

/** WordPress REST taklidi: liste turu ve içerik (bağlantı) turu ayrı. */
function sahteWp({ icerikDurumu = 200, icerikGovdesi = GOVDE_ANA, kayit = null } = {}) {
  return async (method, url, opts = {}) => {
    if (kayit) kayit.push({ method, url, opts });
    const icerikTuru = url.includes('_fields=id,link,content');

    if (icerikTuru) {
      if (icerikDurumu !== 200) {
        return { status: icerikDurumu, data: { message: 'rest_forbidden_context' } };
      }
      return {
        status: 200,
        data: [{ id: 11, link: `${SITE}/`, content: { rendered: icerikGovdesi } }],
      };
    }

    // Liste turu (mevcut, dokunulmamış yol).
    if (url.includes('wp/v2/posts')) {
      return {
        status: 200,
        data: [{ id: 11, link: `${SITE}/`, title: { rendered: 'Ana' }, type: 'post', modified: '2026-08-01T00:00:00' }],
      };
    }
    return { status: 200, data: [] };
  };
}

beforeEach(() => {
  prisma.__reset();
  prisma.__seed('tenant', [{ id: TENANT, name: 'Musteri', url: SITE }]);
  prisma.__seed('wpConnection', [{
    tenantId: TENANT,
    siteUrl: SITE,
    username: 'admin',
    appPasswordEnc: encryptSecret('uygulama-parolasi'),
  }]);
});

test('⚠️⚠️ KEŞİF `connectorMetadata.internalLinks` YAZIYOR (site grafiğinin tek girdisi)', async () => {
  const sonuc = await wordpressConnector.discoverDocuments({ tenantId: TENANT, requestFn: sahteWp() });
  assert.equal(sonuc.ok, true);
  const doc = sonuc.documents.find((d) => d.externalDocumentId === '11');
  assert.ok(doc, 'yazı hiç keşfedilmedi');
  assert.deepEqual(
    doc.connectorMetadata.internalLinks,
    [`${SITE}/hizmetler/`, `${SITE}/iletisim`],
    'iç bağlantılar yazılmıyor; site grafiği her sayfayı "yetim" ilan eder',
  );
  // Mevcut alanlar korunuyor (üstüne inşa, yerine geçme değil).
  assert.equal(doc.connectorMetadata.postType, 'post');
  assert.equal(doc.connectorMetadata.modified, '2026-08-01T00:00:00');
});

test('⚠️ SİTE DIŞI, mailto ve çıpa bağlantıları iç bağlantı SAYILMIYOR', () => {
  const links = icBaglantilariCikar(GOVDE_ANA, `${SITE}/`);
  assert.deepEqual(links, [`${SITE}/hizmetler/`, `${SITE}/iletisim`]);
  assert.ok(!links.some((l) => l.includes('baska-site')), 'dış bağlantı PageRank kütlesini sızdırır');
});

test('⚠️⚠️ BAĞLANTI TURU PATLARSA KEŞİF AYAKTA KALIR ve alan HİÇ yazılmaz', async () => {
  /* "Bağlantı yok" ile "bakamadık" farklı cümleler: boş dizi yazmak site
     grafiğine "bu sayfanın hiç bağlantısı yok" derdi ve uydurma teşhis geri
     gelirdi. Alan hiç yazılmayınca `linkDataAvailable` kapısı devreye giriyor. */
  const sonuc = await wordpressConnector.discoverDocuments({
    tenantId: TENANT,
    requestFn: sahteWp({ icerikDurumu: 403 }),
  });
  assert.equal(sonuc.ok, true, 'içerik turu keşfin tamamını düşürmüş');
  const doc = sonuc.documents.find((d) => d.externalDocumentId === '11');
  assert.ok(doc, 'keşif çıktısı kayboldu');
  assert.equal('internalLinks' in doc.connectorMetadata, false, 'bakamadığımız hâlde alan yazılıyor');
  assert.equal(doc.connectorMetadata.postType, 'post');
});

test('⚠️ İÇERİK TURU AYRI İSTEK ve DAHA KISA SÜRELİ (keşif isteği bozulmuyor)', async () => {
  const kayit = [];
  await wordpressConnector.discoverDocuments({ tenantId: TENANT, requestFn: sahteWp({ kayit }) });

  const liste = kayit.filter((c) => c.url.includes('_fields=id,link,title,type,modified'));
  const icerik = kayit.filter((c) => c.url.includes('_fields=id,link,content'));
  assert.equal(liste.length, 2, 'liste turu posts ve pages için birer kez koşmalı');
  assert.equal(icerik.length, 2, 'içerik turu her yazı tipi için bir kez koşmalı');
  for (const c of liste) {
    assert.equal(c.opts.maxBytes, undefined, 'liste turu varsayılan tavanını kaybetmiş');
    assert.equal(c.opts.timeoutMs, undefined, 'liste turu varsayılan süresini kaybetmiş');
  }
  for (const c of icerik) {
    assert.ok(c.opts.maxBytes > 256 * 1024, 'gövde taşıyan tur JSON tavanına takılır');
    assert.ok(c.opts.timeoutMs < 15_000, 'best-effort tur keşfi 15 sn daha bekletiyor');
  }
});

test('⚠️ bağlantı sayısı TAVANLI (connectorMetadata sınırsız büyümüyor)', () => {
  const cok = Array.from(
    { length: MAX_INTERNAL_LINKS_PER_DOCUMENT + 50 },
    (_, i) => `<a href="/sayfa-${i}">s${i}</a>`
  ).join('');
  assert.equal(icBaglantilariCikar(cok, `${SITE}/`).length, MAX_INTERNAL_LINKS_PER_DOCUMENT);
});

test('bozuk gövde keşfi düşürmüyor', () => {
  assert.deepEqual(icBaglantilariCikar(null, `${SITE}/`), []);
  assert.deepEqual(icBaglantilariCikar('<a href=', `${SITE}/`), []);
  assert.deepEqual(icBaglantilariCikar('<a href="/x">x</a>', ''), []);
});
