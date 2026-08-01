/**
 * `/api/v1/insights/:tenantId` içindeki Gemini öneri metni: ÖNBELLEK + ZAMAN TAVANI.
 *
 * NEDEN BU TEST VAR — ölçülmüş bir üretim sorunundan doğdu (2026-08-01, canlı panel):
 * uç 9.613 ms sürüyordu; panelin diğer 16 ucu 115-323 ms. Sebep, her panel açılışında
 * yapılan CANLI ve ÖNBELLEKSİZ bir LLM üretimiydi. Panel iskeleti bu yanıt gelmeden
 * kalkmadığı için kullanıcı ~10 saniye gri kutulara bakıyordu.
 *
 * Bu testler üç sözleşmeyi kilitler:
 *   1. Aynı girdi ikinci kez LLM'e ÇIKMAZ (önbellek).
 *   2. LLM yavaşsa çağıran zaman tavanında '' alır → şablona düşer, panel BEKLEMEZ.
 *   3. Zaman aşımına uğrayan çağrı İPTAL EDİLMEZ; bitince önbelleğe yazar, böylece
 *      bir sonraki istek hazır metni bulur (yoksa her istek 10 sn'yi yeniden tetiklerdi).
 *
 * Modül mock'u yerine bağımlılık enjeksiyonu kullanılıyor — bu deponun deseni bu
 * (bkz. robotsAudit/entityAudit'teki `fetchFn`).
 */

import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import {
  resolveRecommendation,
  __resetRecommendationCache,
} from '../controllers/insightsController.js';

const bekle = (ms) => new Promise((r) => { const t = setTimeout(r, ms); if (t.unref) t.unref(); });

beforeEach(() => __resetRecommendationCache());

test('LLM metni döner ve İKİNCİ çağrı önbellekten gelir (LLM bir kez çağrılır)', async () => {
  let cagri = 0;
  const runQueryFn = async () => { cagri += 1; return { answer: 'Schema.org verinizi güçlendirin.' }; };

  const ilk = await resolveRecommendation('p', 'anahtar-1', { runQueryFn });
  const ikinci = await resolveRecommendation('p', 'anahtar-1', { runQueryFn });

  assert.equal(ilk, 'Schema.org verinizi güçlendirin.');
  assert.equal(ikinci, 'Schema.org verinizi güçlendirin.');
  assert.equal(cagri, 1, 'ikinci çağrı LLM\'e çıkmamalıydı — önbellek çalışmıyor');
});

test('farklı anahtar (skor/sektör değişti) önbelleği ISKALAR', async () => {
  let cagri = 0;
  const runQueryFn = async () => { cagri += 1; return { answer: 'metin-' + cagri }; };

  await resolveRecommendation('p', 'anahtar-A', { runQueryFn });
  const ikinci = await resolveRecommendation('p', 'anahtar-B', { runQueryFn });

  assert.equal(cagri, 2, 'anahtar değişince yeniden üretilmeliydi (bayat metin riski)');
  assert.equal(ikinci, 'metin-2');
});

test('YAVAŞ LLM: zaman tavanında boş döner — çağıran şablona düşer, panel beklemez', async () => {
  const runQueryFn = () => bekle(3000).then(() => ({ answer: 'geç gelen metin' }));

  const t0 = Date.now();
  const sonuc = await resolveRecommendation('p', 'anahtar-yavas', { runQueryFn, timeoutMs: 60 });
  const gecen = Date.now() - t0;

  assert.equal(sonuc, '', 'zaman aşımında boş dönmeliydi (çağıran şablonu kullanır)');
  assert.ok(gecen < 1000, `tavana rağmen ${gecen}ms beklendi — yarış çalışmıyor`);
});

test('zaman aşımına uğrayan çağrı İPTAL EDİLMEZ: bitince önbelleğe yazar', async () => {
  let cagri = 0;
  const runQueryFn = () => { cagri += 1; return bekle(120).then(() => ({ answer: 'geç ama değerli' })); };

  const ilk = await resolveRecommendation('p', 'anahtar-gec', { runQueryFn, timeoutMs: 20 });
  assert.equal(ilk, '', 'ilk istek tavana takılmalıydı');

  await bekle(200); // arka plandaki çağrının bitmesini bekle

  const ikinci = await resolveRecommendation('p', 'anahtar-gec', { runQueryFn, timeoutMs: 20 });
  assert.equal(ikinci, 'geç ama değerli', 'geç gelen metin önbelleğe yazılmalıydı');
  assert.equal(cagri, 1, 'ikinci istek LLM\'i TEKRAR çağırmamalıydı');
});

test('LLM hatası fırlatmaz, boş döner (çağıran şablona düşer)', async () => {
  const runQueryFn = async () => { throw new Error('GEMINI_API_KEY tanımlı değil'); };
  assert.equal(await resolveRecommendation('p', 'anahtar-hata', { runQueryFn }), '');
});

test('SENKRON fırlatan istemci de yutulur (async olmayan hata yolu)', async () => {
  const runQueryFn = () => { throw new Error('senkron patlama'); };
  assert.equal(await resolveRecommendation('p', 'anahtar-senkron', { runQueryFn }), '');
});

test('boş/boşluk yanıt ÖNBELLEĞE YAZILMAZ (yoksa boşluk 24 saat sabitlenirdi)', async () => {
  let cagri = 0;
  const runQueryFn = async () => { cagri += 1; return { answer: cagri === 1 ? '   ' : 'gerçek metin' }; };

  assert.equal(await resolveRecommendation('p', 'anahtar-bos', { runQueryFn }), '');
  const ikinci = await resolveRecommendation('p', 'anahtar-bos', { runQueryFn });

  assert.equal(ikinci, 'gerçek metin', 'boş yanıt önbelleğe yazılmış — sonraki istek düzelmeliydi');
  assert.equal(cagri, 2);
});

test('metin 600 karakterle sınırlanır (yanıt gövdesi şişmesin)', async () => {
  const runQueryFn = async () => ({ answer: 'x'.repeat(900) });
  const sonuc = await resolveRecommendation('p', 'anahtar-uzun', { runQueryFn });
  assert.equal(sonuc.length, 600);
});
