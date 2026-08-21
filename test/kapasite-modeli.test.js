/**
 * KAPASİTE MODELİ nöbetçisi.
 *
 * ⚠️⚠️ NE KORUYOR. "Kaç müşteri taşır?" sorusunun cevabı tahmin olmamalı. Model
 *    sabitleri ürünün KENDİ modüllerinden okuyor; biri değişince kapasite sayısı
 *    kendiliğinden güncelleniyor. Elle kopyalansaydı model sessizce eskir ve
 *    yanlış sayı üretirdi — kapasite modelinin en tehlikeli arıza biçimi, çünkü
 *    kimse yanlış olduğunu fark etmez.
 *
 * ⚠️ Ölçülen taban (üretim, 2026-08-21): tarama başına 120 sağlayıcı çağrısı,
 *    SerpApi şeridi 45 sıralı çağrı, medyan süre 486 sn, p95 2.026 sn.
 */
import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import prisma from '../services/db/prisma.js';
import {
  taramaMaliyeti, olculenSureler, gunlukTavan, kapasiteRaporu,
  SORGU_TAVANI, ATIF_ESZAMANLILIK,
} from '../services/observability/kapasite.js';
import { ALL_ENGINES } from '../services/citation/engines/index.js';

const SAAT = 3600 * 1000;
const SIMDI = Date.UTC(2026, 7, 21, 12, 0, 0);

beforeEach(() => {
  prisma.__reset();
  prisma.__seed('tenant', [
    { id: 't1', name: 'A', url: 'https://a.com', isActive: true },
    { id: 't2', name: 'B', url: 'https://b.com', isActive: true },
    { id: 't3', name: 'C', url: 'https://c.com', isActive: false },
  ]);
});

/* ═══════ Maliyet ═══════ */

test('⚠️ maliyet ÜRÜNÜN sabitlerinden türetiliyor, kopyalanmıyor', () => {
  /* Motor listesi `ALL_ENGINES`ten geliyor: yeni motor eklendiği anda kapasite
     sayısı kendiliğinden değişmeli. Sabit bir sayı yazılsaydı model eskirdi. */
  const m = taramaMaliyeti();
  assert.equal(m.motorSayisi, ALL_ENGINES.length,
    'motor sayısı kayıtlı motorlarla uyuşmuyor: model kopya sabit kullanıyor');
  assert.equal(m.saglayiciCagrisi, m.sorgu * m.tekrar * m.motorSayisi);
  assert.equal(m.sorgu, SORGU_TAVANI);
});

test('⚠️⚠️ DAR BOĞAZ ŞERİT: süreyi motor sayısı değil en kalabalık şerit belirliyor', () => {
  /* Tarama sağlayıcı bazında paralel, şerit İÇİ sıralı. `ai_overview`,
     `ai_mode` ve `copilot` üçü de SerpApi: o şerit tek başına diğerlerinin üç
     katı çağrı taşıyor. Motor eklerken sorulacak soru "kaç motor oldu" değil,
     "hangi şeride bindi". */
  const m = taramaMaliyeti();
  assert.equal(m.darBogazSerit, 'serpapi',
    `dar boğaz şerit '${m.darBogazSerit}' çıktı; motor/sağlayıcı dağılımı değişmiş olabilir`);
  assert.equal(m.darBogazCagri, m.motorBasinaCagri * 3, 'SerpApi şeridinde üç motor bekleniyordu');
  const digerler = Object.entries(m.seritler).filter(([s]) => s !== 'serpapi').map(([, v]) => v);
  assert.ok(m.darBogazCagri >= Math.max(...digerler) * 3,
    'dar boğaz artık baskın değil; süre modeli yeniden gözden geçirilmeli');
});

test('motor eklenince maliyet ve şerit kendiliğinden değişiyor', () => {
  const yeniMotor = { id: 'yeni', provider: 'serpapi', label: 'Y' };
  const m = taramaMaliyeti({ motorlar: [...ALL_ENGINES, yeniMotor] });
  assert.equal(m.motorSayisi, ALL_ENGINES.length + 1);
  assert.equal(m.seritler.serpapi, m.motorBasinaCagri * 4,
    'aynı şeride eklenen motor dar boğazı büyütmüyor: model paralelliği yanlış varsayıyor');
});

/* ═══════ Süre ═══════ */

function is(id, sureSn, yasSaat = 1, status = 'COMPLETED') {
  const olusma = new Date(SIMDI - yasSaat * SAAT);
  return {
    id, jobType: 'CITATION_SCAN', status,
    createdAt: olusma,
    updatedAt: new Date(olusma.getTime() + sureSn * 1000),
  };
}

test('süreler ÜRETİMDEN okunuyor, varsayılmıyor', async () => {
  prisma.__seed('jobQueueTracker', [is('a', 100), is('b', 200), is('c', 300)]);
  const s = await olculenSureler({ now: SIMDI, db: prisma });
  assert.equal(s.ornek, 3);
  assert.equal(s.medyan, 200);
  assert.equal(s.enUzun, 300);
});

test('⚠️ yalnız TAMAMLANAN işler sayılıyor', async () => {
  /* Başarısız iş erken ölüyor ve süresi kısa; sayılsaydı kapasite olduğundan
     yüksek görünürdü. */
  prisma.__seed('jobQueueTracker', [is('ok', 600), is('hata', 5, 1, 'FAILED')]);
  const s = await olculenSureler({ now: SIMDI, db: prisma });
  assert.equal(s.ornek, 1, 'başarısız iş süre örneklemine girdi');
  assert.equal(s.medyan, 600);
});

test('veri yoksa süre uydurulmuyor', async () => {
  const s = await olculenSureler({ now: SIMDI, db: prisma });
  assert.equal(s.ornek, 0);
  assert.equal(s.medyan, null);
});

/* ═══════ Tavan ═══════ */

test('günlük tavan eş zamanlılığı hesaba katıyor', () => {
  /* 86.400 sn / 480 sn = 180 tur; eş zamanlılık 2 -> 360 tarama. */
  assert.equal(gunlukTavan({ sureSn: 480, eszamanlilik: 2 }), 360);
  assert.equal(gunlukTavan({ sureSn: 480, eszamanlilik: 1 }), 180);
  assert.equal(gunlukTavan({ sureSn: 0 }), null, 'sıfır süreyle sonsuz kapasite hesaplanıyor');
});

test('⚠️⚠️ İKİ TAVAN veriliyor (iyimser/kötümser), tek sayı değil', async () => {
  /* Medyanla hesaplanan tavan "her şey yolunda", p95'le hesaplanan "sağlayıcı
     yavaşken". Üretimde aradaki fark 4 kat (355 vs 85); tek sayı vermek o
     belirsizliği gizlerdi. */
  prisma.__seed('jobQueueTracker', [
    ...Array.from({ length: 19 }, (_, i) => is(`h${i}`, 400)),
    is('yavas', 4000),
  ]);
  const r = await kapasiteRaporu({ now: SIMDI, db: prisma });
  assert.ok(r.gunlukTavan.iyimser > r.gunlukTavan.kotumser,
    'iyimser tavan kötümserden büyük değil: yüzdelikler karışmış');
  assert.equal(r.gunlukTavan.eszamanlilik, ATIF_ESZAMANLILIK);
});

/* ═══════ Senaryo ═══════ */

test('⚠️⚠️ "1000 tenant aynı gün" senaryosu birikme GÜNÜ olarak veriliyor', async () => {
  /* Kullanıcının sorduğu soru buydu. Nöbet bugün tüm aktif tenant'ları TEK
     TURDA kuyruğa alıyor, yani yük güne yayılmıyor; cevap "kaç gün birikir". */
  prisma.__seed('jobQueueTracker', Array.from({ length: 10 }, (_, i) => is(`x${i}`, 480)));
  const r = await kapasiteRaporu({ now: SIMDI, db: prisma });
  assert.equal(r.senaryo.binTenant.haftalikIs, 1000);
  assert.ok(r.senaryo.binTenant.birikmeGun.iyimser > 0, 'birikme günü hesaplanmıyor');
  assert.ok(r.senaryo.binTenant.birikmeGun.kotumser >= r.senaryo.binTenant.birikmeGun.iyimser);
  /* Sağlayıcı maliyeti de veriliyor: kapasite yalnız zaman değil, KOTA sorusu. */
  assert.equal(r.senaryo.binTenant.toplamSaglayiciCagrisi, 1000 * taramaMaliyeti().saglayiciCagrisi);
  assert.equal(r.senaryo.binTenant.darBogazSeritCagrisi, 1000 * taramaMaliyeti().darBogazCagri);
});

test('aktif tenant sayısı üretimden okunuyor (pasifler sayılmıyor)', async () => {
  prisma.__seed('jobQueueTracker', [is('a', 480)]);
  const r = await kapasiteRaporu({ now: SIMDI, db: prisma });
  assert.equal(r.senaryo.aktifTenant, 2, 'pasif tenant kapasite senaryosuna girdi');
});

test('süre verisi yokken tavan null, uydurma sayı üretilmiyor', async () => {
  const r = await kapasiteRaporu({ now: SIMDI, db: prisma });
  assert.equal(r.olculenSure.ornek, 0);
  assert.equal(r.gunlukTavan.iyimser, null);
  assert.equal(r.senaryo.binTenant.birikmeGun.iyimser, null,
    'ölçüm yokken birikme günü uyduruldu');
});
