/**
 * SAĞLAYICI FRENİ — backpressure nöbetçisi.
 *
 * ⚠️⚠️ NE KORUYOR (kapasite ölçümünden çıktı, 08-21). Bir motor 429 alınca
 *    `withRetry` üstel backoff'la iki kez daha deniyor. Tek çağrı için doğru,
 *    sağlayıcı GENELİNDE yanlış: `ai_overview`, `ai_mode` ve `copilot` üçü de
 *    SerpApi ve o şerit taramanın dar boğazı (45 sıralı çağrı, diğerlerinin üç
 *    katı). SerpApi hız sınırına takıldığında aynı anda koşan iki tarama × üç
 *    motor × üç deneme, sınırı yiyen isteği KATLIYOR. Yangına benzin.
 *
 * ⚠️ Testler SAHTE store ile koşuyor: fren Redis'e bakıyor, süit hermetik.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  frenliMi, hataKaydet, basariKaydet, hizSiniriHatasiMi, frenliSaglayicilar,
  ESIK, PENCERE_SN, FREN_SN,
} from '../services/citation/saglayiciFreni.js';

/** Redis'in kullanılan komutlarını taklit eden bellek içi store. */
function sahteStore({ patlat = false } = {}) {
  const veri = new Map();
  const cagrilar = [];
  const kontrol = () => { if (patlat) throw new Error('redis down'); };
  return {
    veri,
    cagrilar,
    async exists(k) { kontrol(); cagrilar.push(['exists', k]); return veri.has(k) ? 1 : 0; },
    async incr(k) { kontrol(); cagrilar.push(['incr', k]); const n = (veri.get(k) || 0) + 1; veri.set(k, n); return n; },
    async expire(k, sn) { kontrol(); cagrilar.push(['expire', k, sn]); return 1; },
    async set(k, v, ...rest) { kontrol(); cagrilar.push(['set', k, v, ...rest]); veri.set(k, v); return 'OK'; },
    async del(k) { kontrol(); cagrilar.push(['del', k]); return veri.delete(k) ? 1 : 0; },
  };
}

/* ═══════ Hata sınıflandırması ═══════ */

test('429 ve hız sınırı metinleri tanınıyor', () => {
  assert.equal(hizSiniriHatasiMi({ status: 429 }), true);
  assert.equal(hizSiniriHatasiMi({ response: { status: 429 } }), true);
  assert.equal(hizSiniriHatasiMi(new Error('Rate limit exceeded')), true);
  assert.equal(hizSiniriHatasiMi(new Error('Too Many Requests')), true);
});

test('⚠️⚠️ `insufficient_quota` HIZ SINIRI SAYILMIYOR', () => {
  /* Kalıcı bir durum: fatura/plan kotası bitti. Frenlemek hiçbir şey
     düzeltmiyor, iki dakika sonra da aynı hatayı alacağız. `withRetry` de aynı
     ayrımı yapıyor; ikisi ayrışırsa sistem kotası biten sağlayıcıyı sürekli
     frenleyip açar. */
  assert.equal(hizSiniriHatasiMi({ code: 'insufficient_quota', status: 429 }), false);
  assert.equal(hizSiniriHatasiMi(new Error('You exceeded your current quota: insufficient_quota')), false);
});

test('geçici olmayan hatalar fren tetiklemiyor', () => {
  assert.equal(hizSiniriHatasiMi(new Error('ECONNRESET')), false);
  assert.equal(hizSiniriHatasiMi({ status: 500 }), false);
  assert.equal(hizSiniriHatasiMi(null), false);
});

/* ═══════ Fren mekanizması ═══════ */

test(`⚠️ fren ${ESIK}. hatada çekiliyor, öncesinde değil`, async () => {
  const store = sahteStore();
  for (let i = 1; i < ESIK; i += 1) {
    const yeni = await hataKaydet('serpapi', { status: 429 }, { store });
    assert.equal(yeni, false, `${i}. hatada fren çekildi (erken)`);
    assert.equal(await frenliMi('serpapi', { store }), false);
  }
  assert.equal(await hataKaydet('serpapi', { status: 429 }, { store }), true, 'eşikte fren çekilmedi');
  assert.equal(await frenliMi('serpapi', { store }), true);
});

test('⚠️ fren TTL ile konuyor (kalıcı değil)', async () => {
  const store = sahteStore();
  for (let i = 0; i < ESIK; i += 1) await hataKaydet('serpapi', { status: 429 }, { store });
  const setCagrisi = store.cagrilar.find((c) => c[0] === 'set');
  assert.ok(setCagrisi, 'fren yazılmadı');
  assert.deepEqual(setCagrisi.slice(2), ['1', 'EX', FREN_SN],
    'fren TTL\'siz yazıldı: sağlayıcı sonsuza kadar atlanır');
  /* ⚠️ Süre KISA olmalı: bir saatlik fren sekiz motorun üçünü bir saat düşürür
     ve ölçümü sebepsiz sakatlar. */
  assert.ok(FREN_SN <= 600, `fren süresi ${FREN_SN} sn çok uzun; ölçüm sebepsiz sakatlanır`);
});

test('sayaç penceresi TTL ile konuyor (eski hatalar birikmesin)', async () => {
  const store = sahteStore();
  await hataKaydet('serpapi', { status: 429 }, { store });
  const exp = store.cagrilar.find((c) => c[0] === 'expire');
  assert.ok(exp, 'sayaç penceresi konmadı: yıllar önceki hatalar birikip fren çeker');
  assert.equal(exp[2], PENCERE_SN);
});

test('⚠️ farklı sağlayıcılar birbirini frenlemiyor', async () => {
  const store = sahteStore();
  for (let i = 0; i < ESIK; i += 1) await hataKaydet('serpapi', { status: 429 }, { store });
  assert.equal(await frenliMi('serpapi', { store }), true);
  assert.equal(await frenliMi('openai', { store }), false,
    'bir sağlayıcının freni diğerlerini de kapattı: ölçüm sebepsiz daralır');
});

test('⚠️ başarı sayacı sıfırlıyor ama FRENİ AÇMIYOR', async () => {
  /* Fren süresi dolmadan açmak, hız sınırının sıfırlandığını VARSAYMAK olurdu;
     sağlayıcı tarafında öyle bir garanti yok ve erken dönmek freni anlamsız
     kılar. */
  const store = sahteStore();
  for (let i = 0; i < ESIK; i += 1) await hataKaydet('serpapi', { status: 429 }, { store });
  await basariKaydet('serpapi', { store });
  assert.equal(await frenliMi('serpapi', { store }), true, 'tek başarı freni açtı');
});

test('başarı, eşiğe ulaşmamış sayacı sıfırlıyor', async () => {
  const store = sahteStore();
  await hataKaydet('serpapi', { status: 429 }, { store });
  await basariKaydet('serpapi', { store });
  /* Sayaç sıfırlandığı için eşiğe ulaşmak yine baştan ESIK hata istiyor. */
  for (let i = 1; i < ESIK; i += 1) {
    assert.equal(await hataKaydet('serpapi', { status: 429 }, { store }), false);
  }
  assert.equal(await hataKaydet('serpapi', { status: 429 }, { store }), true);
});

/* ═══════ Fail-open ═══════ */

test('⚠️⚠️ REDIS DÜŞÜKSE FREN ENGELLEMİYOR (fail-open)', async () => {
  /* Bir izleme mekanizması yüzünden ürünün ana işini durdurmak, korumanın
     kendisinden büyük zarar. Aynı gerekçe `circuitBreaker.js`te de var. */
  const store = sahteStore({ patlat: true });
  assert.equal(await frenliMi('serpapi', { store }), false, 'Redis düşükken tarama durdu');
  assert.equal(await hataKaydet('serpapi', { status: 429 }, { store }), false);
  await basariKaydet('serpapi', { store }); // fırlatmamalı
});

test('sağlayıcı adı yoksa hiç sorgu atılmıyor', async () => {
  const store = sahteStore();
  assert.equal(await frenliMi(null, { store }), false);
  assert.equal(await hataKaydet(null, { status: 429 }, { store }), false);
  assert.deepEqual(store.cagrilar, [], 'sağlayıcısız çağrıda Redis\'e gidildi');
});

test('hız sınırı OLMAYAN hata sayaca girmiyor', async () => {
  const store = sahteStore();
  await hataKaydet('serpapi', new Error('ECONNRESET'), { store });
  assert.deepEqual(store.cagrilar, [],
    'altyapı hatası hız sınırı sayacına yazıldı: fren yanlış sebeple çekilir');
});

/* ═══════ Teşhis yüzeyi ═══════ */

test('frenli sağlayıcı listesi teşhis için dönüyor', async () => {
  const store = sahteStore();
  for (let i = 0; i < ESIK; i += 1) await hataKaydet('serpapi', { status: 429 }, { store });
  const liste = await frenliSaglayicilar(['serpapi', 'openai', 'google'], { store });
  assert.deepEqual(liste, ['serpapi']);
});

/* ═══════ 2026-08-22 denetim bulgusu ═══════ */

test('⚠️⚠️ sayaç TTL\'i HER artırımda tazeleniyor (pencere sonsuzlaşmıyor)', async () => {
  /* `expire` yalnız ilk `incr`de konuyordu; o tek komut başarısız olursa sayaç
     TTL'SİZ kalıyor ve 60 saniyelik pencere sonsuza dönüyordu. Tetikleyici
     gerçekçi: `cacheConnection` bilerek `commandTimeout: 2000` ile açılıyor ve
     Redis'in yavaşladığı an, sağlayıcının 429 verdiği anla örtüşüyor.
     Sonucu: günler sonra gelen tek bir 429 dalgasında gereksiz fren. */
  const ttl = new Map();
  let expirePatlasin = false;
  const sayac = new Map();
  const store = {
    async incr(k) { const v = (sayac.get(k) || 0) + 1; sayac.set(k, v); return v; },
    async expire(k, sn) {
      if (expirePatlasin) { expirePatlasin = false; throw new Error('ETIMEDOUT'); }
      ttl.set(k, sn); return 1;
    },
    async set() { return 'OK'; },
    async del(k) { sayac.delete(k); ttl.delete(k); return 1; },
    async exists() { return 0; },
    async keys() { return []; },
  };
  const hata = { status: 429, message: 'rate limit' };

  expirePatlasin = true;
  await hataKaydet('serpapi', hata, { store });          // 1: expire patlıyor
  const anahtar = [...sayac.keys()][0];
  assert.equal(ttl.has(anahtar), false, 'kurulum beklendiği gibi değil');

  await hataKaydet('serpapi', hata, { store });          // 2: TTL geri gelmeli
  assert.equal(ttl.get(anahtar), 60,
    'ikinci artırım TTL koymuyor: sayaç sonsuza kadar yaşar ve fren yanlış zamanda çekilir');
});
