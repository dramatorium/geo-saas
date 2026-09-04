/**
 * KOMUTA MERKEZİ nöbetçileri.
 *
 * ⚠️⚠️ İKİ ASIL İDDİA:
 *    1. Her okuma WORKSPACE KAPSAMLI; başka hesabın onayı/koşumu sızmıyor.
 *    2. Maliyet "ölçülen" ve "ölçülemeyen" diye AYRI; ölçülemeyeni 0 sayıp
 *       toplama katmak, güven veren ama yanlış bir sayı üretirdi.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { komutaOzeti, harcamaOzeti, LISTE_TAVANI } from '../services/agents/komutaOzeti.js';
import { onayTalebiAc } from '../services/agents/onay.js';
import { AJANLAR } from '../services/agents/manifest.js';
import prisma from '../services/db/prisma.js';

const KOK = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const oku = (p) => readFileSync(path.join(KOK, p), 'utf8');

/**
 * Yorumları etkisizleştirir (satır sayısı korunur).
 *
 * ⚠️ İLK YAZIMDA BU YOKTU VE İKİ TESTİM KENDİ HATASINDAN KIRILDI: rota
 *    başlığındaki açıklama satırları `/onaylar/` ve `authenticateOnboarding`
 *    metinlerini içeriyor, tarayıcı da onları KOD sanıyordu. Kaynak metnine
 *    bakan her nöbetçi yorumları elemek zorunda; bu depoda tekrar eden tuzak.
 */
const yorumsuz = (s) => s
  .replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '))
  .replace(/(^|[^:])\/\/[^\n]*/g, (m, o) => o + ' '.repeat(m.length - o.length));

const W1 = 'ws-1';
const W2 = 'ws-2';

async function llm(workspaceId, maliyetMikroUsd, createdAt = new Date()) {
  return prisma.llmCall.create({
    data: { izlemId: 'i', amac: 'a', saglayici: 'gemini', workspaceId, maliyetMikroUsd, createdAt },
  });
}

async function kosum(workspaceId, ek = {}) {
  return prisma.agentRun.create({
    data: {
      ajanAdi: 'sss-tazeleme', ajanSurumu: 1, izlemId: 'i', workspaceId,
      durum: 'COMPLETED', ...ek,
    },
  });
}

/* ───────────────── kapsam ───────────────── */

test('⚠️⚠️ kapsamsız çağrı FIRLATIYOR (boş ekran çizmiyor)', async () => {
  prisma.__reset();
  await assert.rejects(() => komutaOzeti({}), /workspaceId zorunlu/);
});

test('⚠️⚠️ BAŞKA HESABIN bekleyen onayı sızmıyor', async () => {
  prisma.__reset();
  await onayTalebiAc({ ajanAdi: 'icerik-yayini', ajanSurumu: 1, workspaceId: W1, ozet: 'benim' });
  await onayTalebiAc({ ajanAdi: 'icerik-yayini', ajanSurumu: 1, workspaceId: W2, ozet: 'baskasinin' });

  const o = await komutaOzeti({ workspaceId: W1 });
  assert.equal(o.bekleyenOnaylar.length, 1);
  assert.equal(o.bekleyenOnaylar[0].ozet, 'benim');
});

test('⚠️⚠️ BAŞKA HESABIN koşumu sızmıyor', async () => {
  prisma.__reset();
  await kosum(W1);
  await kosum(W2);
  await kosum(W2);
  const o = await komutaOzeti({ workspaceId: W1 });
  assert.equal(o.sonKosumlar.length, 1);
});

test('⚠️⚠️ BAŞKA HESABIN harcaması toplama girmiyor', async () => {
  prisma.__reset();
  await llm(W1, 100);
  await llm(W2, 999_999);
  const o = await komutaOzeti({ workspaceId: W1 });
  assert.equal(o.maliyet.bugun.mikroUsd, 100);
  assert.equal(o.maliyet.bugun.cagri, 1);
});

/* ───────────────── maliyet dürüstlüğü ───────────────── */

test('⚠️⚠️ ÖLÇÜLEMEYEN maliyet 0 sayılıp toplama KATILMIYOR, ayrı sayılıyor', async () => {
  prisma.__reset();
  await llm(W1, 250);
  await llm(W1, null); // fiyat tablosu yok -> ölçülemedi
  const o = await komutaOzeti({ workspaceId: W1 });
  assert.equal(o.maliyet.bugun.mikroUsd, 250, 'ölçülemeyen 0 sayıldıysa toplam yanlış değil ama EKSİK');
  assert.equal(o.maliyet.bugun.olculemeyenCagri, 1);
  assert.equal(o.maliyet.eksikOlcum, true, 'panel toplamı "en az" diye yazamaz');
});

test('hepsi ölçülüyse eksikOlcum bayrağı düşüyor', async () => {
  prisma.__reset();
  await llm(W1, 10);
  await llm(W1, 20);
  const o = await komutaOzeti({ workspaceId: W1 });
  assert.equal(o.maliyet.bugun.mikroUsd, 30);
  assert.equal(o.maliyet.eksikOlcum, false);
});

test('⚠️ AY toplamı GÜN toplamından ayrı: dünkü harcama bugüne girmiyor', async () => {
  prisma.__reset();
  const simdi = new Date('2026-09-15T12:00:00Z').getTime();
  await llm(W1, 100, new Date('2026-09-15T09:00:00Z')); // bugün
  await llm(W1, 500, new Date('2026-09-03T09:00:00Z')); // bu ay, başka gün
  await llm(W1, 900, new Date('2026-08-20T09:00:00Z')); // geçen ay

  const o = await komutaOzeti({ workspaceId: W1, simdi });
  assert.equal(o.maliyet.bugun.mikroUsd, 100);
  assert.equal(o.maliyet.buAy.mikroUsd, 600, 'geçen ayın harcaması bu aya sızdı');
});

test('harcamaOzeti başlangıçtan öncesini almıyor', async () => {
  prisma.__reset();
  await llm(W1, 5, new Date('2026-09-01T00:00:00Z'));
  await llm(W1, 7, new Date('2026-09-10T00:00:00Z'));
  const h = await harcamaOzeti({ workspaceId: W1, baslangic: new Date('2026-09-05T00:00:00Z') });
  assert.equal(h.mikroUsd, 7);
  assert.equal(h.cagri, 1);
});

/* ───────────────── liste sınırı ───────────────── */

test('⚠️ listeler tavanlı (panel şişmesin)', async () => {
  prisma.__reset();
  for (let i = 0; i < LISTE_TAVANI + 5; i += 1) await kosum(W1);
  const o = await komutaOzeti({ workspaceId: W1 });
  assert.equal(o.sonKosumlar.length, LISTE_TAVANI);
});

/* ───────────────── sızıntı yüzeyi ───────────────── */

test('⚠️⚠️ `izinliAraclar` PANELE GİTMİYOR (iç güvenlik ayrıntısı)', async () => {
  prisma.__reset();
  const o = await komutaOzeti({ workspaceId: W1 });
  assert.ok(o.ajanlar.length >= 2);
  for (const a of o.ajanlar) {
    assert.equal(a.izinliAraclar, undefined,
      'hangi ajanın hangi iç aracı çağırabildiği müşteriye gönderilmemeli');
    assert.ok(a.ad && a.amac, 'gösterilecek alanlar eksik');
  }
});

test('manifest listesi kayıtla aynı ajanları taşıyor', async () => {
  prisma.__reset();
  const o = await komutaOzeti({ workspaceId: W1 });
  assert.deepEqual(
    o.ajanlar.map((a) => a.ad).sort(),
    Object.keys(AJANLAR).sort()
  );
});

/* ───────────────── HTTP sınırı ───────────────── */

test('⚠️⚠️ kapsam GÖVDEDEN DEĞİL kimlikten alınıyor (IDOR yüzeyi)', () => {
  const src = yorumsuz(oku('controllers/agentsController.js'));
  assert.ok(src.includes('req.user?.workspaceId'), 'kapsam kimlikten okunmuyor');
  assert.ok(
    !/req\.(body|query|params)\.workspaceId/.test(src),
    'workspaceId istemciden okunuyor: IDOR'
  );
});

test('⚠️ karar uçları YAZMA sınırlayıcısında (tetiklediği iş para harcıyor)', () => {
  const src = yorumsuz(oku('routes/agents.js'));
  const kararSatirlari = src.split('\n').filter((l) => l.includes('/onaylar/'));
  assert.equal(kararSatirlari.length, 2, 'karar ucu sayısı beklenenden farklı');
  for (const l of kararSatirlari) {
    assert.ok(l.includes('writeLimiter'), `karar ucu yazma sınırlayıcısız: ${l.trim()}`);
  }
});

test('⚠️ rota SIKI authenticate kullanıyor (onboarding kimliği yetmez)', () => {
  const src = yorumsuz(oku('routes/agents.js'));
  assert.ok(src.includes("router.use(authenticate)"), 'rota kimlik doğrulamasız');
  assert.ok(!src.includes('authenticateOnboarding'), 'yayın yetkisi doğrulanmamış e-postayla verilemez');
});

test('⚠️ mount `/api` catch-all\'ından ÖNCE', () => {
  const src = oku('server.js');
  const agents = src.indexOf("app.use('/api/v1/agents'");
  const catchAll = src.indexOf("app.use('/api', apiRouter)");
  assert.ok(agents > 0 && catchAll > 0, 'mount satırları bulunamadı');
  assert.ok(agents < catchAll, 'generic /api mount\'u özel rotayı yutar');
});
