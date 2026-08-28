/**
 * EDGE WORKER: `robots` etiketi DAVRANIŞ nöbetçisi.
 *
 * ⚠️⚠️ NEDEN VAR (08-28, ölçülerek bulundu). Worker `robots` etiketini YALNIZ
 *    `noindex` ya da `nofollow` istendiğinde yazıyordu. Studio'da varsayılan
 *    "Dizine alınsın" işaretliyken origin sayfasının KENDİ `noindex` etiketine
 *    hiç dokunulmuyordu: müşteri EDGE ile dağıtıyor, panel "dağıtıldı" diyor,
 *    sayfa HÂLÂ dizin dışı kalıyordu. Üstüne `liveVerifier` canlı sayfadan
 *    `robotsIndex` okuyup o dağıtımı kalıcı `mismatch` raporluyordu.
 *    Manuel export ve WordPress eklentisi aynı etiketi KOŞULSUZ basıyor; aynı
 *    ürün vaadinin hedefe göre farklı sonuç vermesi bu depoda 08-17'de bir kez
 *    ısırmıştı (o turda etiketin ADI düzeltilmiş, KOŞULU düzeltilmemişti).
 *
 * ⚠️ Bu dosya METİN eşleştirmiyor, worker'ı GERÇEKTEN çağırıyor: `HTMLRewriter`
 *    taklidi kayıt edilen işleyicileri saklıyor ve gerçek belge sırasıyla
 *    (önce `<head>` içindeki etiketler, sonra `</head>` kapanışı) sürüyor.
 */

import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import worker from '../workers/geo-inject-worker.js';

const ORIGIN_HTML = '<html><head></head><body>orijinal</body></html>';
const ENV = { ASSETS_API: 'https://api.example.test', TENANT_ID: 'tnt_1', EDGE_KEY: 'k' };
const CTX = { waitUntil: () => {} };

let realFetch;
let sonRewriter;

/** Kayıt edilen işleyicileri saklayan HTMLRewriter taklidi. */
class SahteRewriter {
  constructor() {
    this.kayitlar = [];
    sonRewriter = this;
  }

  on(selector, handlers) {
    this.kayitlar.push({ selector, handlers });
    return this;
  }

  transform(res) {
    return res;
  }
}

/**
 * Belge akışını taklit eder.
 * @param {boolean} mevcutRobotsEtiketi Origin sayfasında zaten robots etiketi var mı.
 */
function belgeyiSur(rewriter, { mevcutRobotsEtiketi }) {
  const sonuc = { guncellenen: null, eklenen: [] };

  // 1) `<head>` içindeki etiketler (varsa) önce işlenir.
  if (mevcutRobotsEtiketi) {
    for (const { selector, handlers } of rewriter.kayitlar) {
      if (selector !== 'meta[name="robots"]' || !handlers.element) continue;
      handlers.element({
        setAttribute(ad, deger) { if (ad === 'content') sonuc.guncellenen = deger; },
      });
    }
  }

  // 2) `</head>` kapanışı: eksik etiketler burada ekleniyor.
  for (const { selector, handlers } of rewriter.kayitlar) {
    if (selector !== 'head' || !handlers.element) continue;
    handlers.element({
      append() {},
      onEndTag(cb) { cb({ before(html) { sonuc.eklenen.push(html); } }); },
    });
  }

  return sonuc;
}

function installFetch(seo) {
  globalThis.fetch = async (input) => {
    const url = typeof input === 'string' ? input : input.url;
    if (url.includes('/api/v1/edge/page/')) {
      return new Response(JSON.stringify({ found: true, seo }), {
        headers: { 'content-type': 'application/json' },
      });
    }
    // Site geneli varlıklar ve llms.txt bu senaryoda YOK: yalnız sayfa yolu ölçülüyor.
    if (url.includes('/api/edge/assets/') || url.includes('/edge/llms-txt/')) {
      return new Response('{}', { status: 404 });
    }
    return new Response(ORIGIN_HTML, { headers: { 'content-type': 'text/html; charset=utf-8' } });
  };
}

async function robotsCiktisi(seo, { mevcutRobotsEtiketi = false } = {}) {
  installFetch(seo);
  sonRewriter = null;
  const res = await worker.fetch(
    new Request('https://musteri.test/hizmetler', { headers: { accept: 'text/html' } }),
    ENV,
    CTX
  );
  assert.ok(res, 'worker yanıt vermedi');
  assert.ok(sonRewriter, 'HTMLRewriter hiç kurulmadı: sayfa SEO yolu çalışmıyor');
  return belgeyiSur(sonRewriter, { mevcutRobotsEtiketi });
}

/** Eklenen bloklar arasından robots etiketinin content değerini çıkarır. */
function eklenenRobots(sonuc) {
  const hepsi = sonuc.eklenen.join('');
  const m = hepsi.match(/<meta name="robots" content="([^"]*)">/);
  return m ? m[1] : null;
}

beforeEach(() => {
  realFetch = globalThis.fetch;
  globalThis.caches = { default: { match: async () => undefined, put: async () => {} } };
  globalThis.HTMLRewriter = SahteRewriter;
});

afterEach(() => {
  globalThis.fetch = realFetch;
  delete globalThis.caches;
  delete globalThis.HTMLRewriter;
});

test('⚠️⚠️ "dizine alınsın" derken origin`in KENDİ noindex etiketi GÜNCELLENİYOR', async () => {
  const sonuc = await robotsCiktisi(
    { title: 'Hizmetler', robotsIndex: true, robotsFollow: true },
    { mevcutRobotsEtiketi: true }
  );
  assert.equal(sonuc.guncellenen, 'index, follow',
    'origin sayfasındaki noindex etiketi olduğu gibi bırakılıyor; sayfa dizin dışı kalır');
  assert.equal(eklenenRobots(sonuc), null, 'etiket zaten güncellendi, İKİNCİSİ eklenmemeli');
});

test('⚠️ robots etiketi YOKSA "index, follow" bir kez EKLENİYOR', async () => {
  const sonuc = await robotsCiktisi({ title: 'Hizmetler', robotsIndex: true, robotsFollow: true });
  assert.equal(eklenenRobots(sonuc), 'index, follow', 'dizine açma isteği sayfaya hiç yazılmıyor');
  assert.equal(sonuc.guncellenen, null);
});

test('noindex/nofollow isteği aynı kalıptan geçiyor (eski davranış bozulmadı)', async () => {
  const kapali = await robotsCiktisi({ robotsIndex: false, robotsFollow: false });
  assert.equal(eklenenRobots(kapali), 'noindex, nofollow');

  const yarim = await robotsCiktisi({ robotsIndex: true, robotsFollow: false }, { mevcutRobotsEtiketi: true });
  assert.equal(yarim.guncellenen, 'index, nofollow');
});

test('⚠️⚠️ ALAN HİÇ GELMEZSE "index" varsayılıyor (eksik alan sayfayı dizin dışına atmıyor)', async () => {
  /* Bozuk/eski bir manifestte `robotsIndex` bulunmayabilir. `deger ? ... :
     'noindex'` yazımı o hâlde müşterinin sayfasını SESSİZCE dizin dışı
     bırakırdı; iki yönlü hatanın maliyeti eşit değil. */
  const sonuc = await robotsCiktisi({ title: 'Alansız' });
  assert.equal(eklenenRobots(sonuc), 'index, follow');
});
