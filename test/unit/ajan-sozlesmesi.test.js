/**
 * AJAN YÜZEYİ SÖZLEŞMESİ (08-14): `public/openapi.json` ile `/api/audit` kodu
 * birebir aynı şeyi söylemeli, ve iki ajan manifestosu aynı markayı vermeli.
 *
 * Ölçülen iki hata:
 *   1. `openapi.json` `required: ["websiteUrl"]` diyordu, uç ise companyName'i
 *      de zorunlu tutuyordu → şemaya uyan bir Custom GPT Action 400 alıyordu.
 *   2. `openapi.json` markayı "GEO SaaS" diye tanıtıyordu, `ai-plugin.json`
 *      "Okami" diyordu → varlık çözümlemesi ikiye bölünüyor (kendi
 *      `/geo/entity-optimization` sayfamızda müşteriye anlattığımız hata).
 *
 * ⚠️ Bu dosya AĞA ÇIKMAZ: audit yolu loopback URL ile SSRF kapısında duruyor,
 *    yani DNS/HTTP hiç denenmiyor; ölçülen tek şey doğrulama sırası.
 */

import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { auditHandler } from '../../controllers/geoController.js';
import { connection, cacheConnection } from '../../services/queue/connection.js';
import { mockReq, mockRes } from '../helpers/http.js';

/* ⚠️ ZORUNLU TEARDOWN: `geoController` → `redisCache` → `queue/connection` zinciri
   import edilir edilmez İKİ ioredis bağlantısı açıyor. Testte Redis yok, ioredis
   sonsuza kadar yeniden bağlanmayı deniyor ve event-loop'u açık tutuyor: testler
   GEÇİYOR ama süreç hiç bitmiyor (bu dosya ilk yazıldığında `node --test` 10dk
   asılı kaldı, hata mesajı yoktu). route-smoke.test.js ile aynı çözüm. */
after(() => {
  connection.disconnect();
  cacheConnection.disconnect();
});

const KOK = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const openapi = JSON.parse(fs.readFileSync(path.join(KOK, 'public', 'openapi.json'), 'utf8'));
const aiPlugin = JSON.parse(fs.readFileSync(path.join(KOK, 'public', '.well-known', 'ai-plugin.json'), 'utf8'));

test('openapi: şemadaki zorunlu alanlar ile uç birebir aynı (companyName ZORUNLU DEĞİL)', async () => {
  const şema = openapi.paths['/api/audit'].post.requestBody.content['application/json'].schema;
  assert.deepEqual(şema.required, ['websiteUrl'], 'şema yalnız websiteUrl istemeli');

  // Kod tarafı: yalnız websiteUrl gönder → hata companyName'den DEĞİL, URL'den gelmeli.
  const res = mockRes();
  await assert.rejects(
    () => auditHandler(mockReq({ body: { websiteUrl: 'http://127.0.0.1/' } }), res),
    (err) => {
      assert.equal(err.statusCode, 400);
      assert.doesNotMatch(err.message, /companyName/, 'companyName artık zorunlu olmamalı');
      return true;
    },
  );
});

test('audit: websiteUrl eksikse hata URL alanını söyler (mesaj artık doğru alanı gösteriyor)', async () => {
  const res = mockRes();
  await assert.rejects(
    () => auditHandler(mockReq({ body: {} }), res),
    (err) => {
      assert.equal(err.statusCode, 400);
      assert.match(err.message, /websiteUrl/);
      return true;
    },
  );
});

/* ⚠️⚠️ `boost: companyName HÂLÂ zorunlu` TESTİ KALDIRILDI (08-18), çünkü
 *    KONUSU KALMADI: `/api/boost` ucu ve `boostHandler` kaldırıldı (kimliksiz,
 *    her istekte mockStore'a senkron yazan, hiçbir tüketicisi olmayan demo
 *    yüzeyiydi; gerekçe `controllers/geoController.js` içinde).
 *
 * ⚠️ KORUDUĞU KURAL BAŞKA YERDE GEÇERLİ VE ORASI ETKİLENMEDİ: "JSON-LD
 *    Organization adı uydurulmasın". Gerçek üretim yolu
 *    (`queue/processors/assetGenerationProcessor.js`) `generateSemanticAssets`i
 *    TENANT kaydından gelen `business` ile çağırıyor, istek gövdesinden değil;
 *    yani orada uydurulacak bir ad yok. Kaldırılan test yalnız HTTP ucunun
 *    gövde doğrulamasını ölçüyordu.
 *
 * ⚠️ `validateBody`in `requireCompany` seçeneği artık hiçbir çağrıdan `true`
 *    gelmiyor (tek çağıran `auditHandler`, o da `false` geçiyor). Bilerek
 *    bırakıldı: savunma amaçlı varsayılan, ama yeni bir çağrı yeri yazarken
 *    bu dalın TEST EDİLMEDİĞİNİ bil. */

test('marka: iki ajan yüzeyi de "Okami" der, eski ad hiçbir yerde geçmez', () => {
  assert.match(openapi.info.title, /Okami/);
  assert.equal(aiPlugin.name_for_human, 'Okami');
  // Teknik slug `geo-saas` KALIR (name_for_model/servis adı), görünen ad Okami.
  const ham = JSON.stringify(openapi) + JSON.stringify(aiPlugin);
  assert.doesNotMatch(ham, /GEO SaaS/, 'kullanıcıya/ajana görünen metinde eski marka kalmamalı');
});

test('ai-plugin openapi.json\'ı işaret ediyor (zincir kopuk olmasın)', () => {
  assert.match(aiPlugin.api.url, /\/openapi\.json$/);
  assert.equal(openapi.servers[0].url, new URL(aiPlugin.api.url).origin);
});
