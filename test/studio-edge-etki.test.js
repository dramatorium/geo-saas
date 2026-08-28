/**
 * Kapı 5 — Edge servis yolu + etki ölçümü.
 *
 * ⚠️⚠️ ETKİ TARAFINDAKİ ASIL SÖZ: "ölçemedim" demeyi bilmek. Eksik veriyle
 *    üretilen bir "+%12 artış" cümlesi bu ürünün satabileceği en pahalı yalan.
 *    Aşağıdaki testler dört ayrı "ölçülemez" hâlini ayrı ayrı kilitliyor:
 *    baseline yok · çok erken · takip ölçümü yok · motor seti kıyaslanamaz.
 */

import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import prisma from '../services/db/prisma.js';
import { upsertBrandProfile } from '../services/brand/brandProfile.js';
import { upsertDocument } from '../services/studio/documentService.js';
import { approveRevision, createRevision, submitForReview } from '../services/studio/revisionService.js';
import { validateRevision } from '../services/studio/validationRunner.js';
import { createTarget, deliverRevision, verifyDeploymentLive } from '../services/connectors/deliveryService.js';
import { resolveEdgeContent, SERVED_STATES } from '../services/connectors/edgeConnector.js';
import {
  FOLLOW_UP_DAYS,
  captureBaseline,
  findDeploymentsReadyForImpact,
  measureDeploymentImpact,
} from '../services/studio/impactService.js';

const TENANT = 'tenant-a';
const OTHER = 'tenant-b';

const SEO = {
  title: 'Çatı Yalıtımı Hizmeti İstanbul Bölgesinde',
  metaDescription: 'İstanbul ve çevresinde çatı yalıtımı hizmeti sunuyoruz, ısı kaybınızı ciddi biçimde azaltıyoruz.',
};

let documentId;
let edgeTargetId;

beforeEach(async () => {
  prisma.__reset();
  prisma.__seed('tenant', [
    { id: TENANT, name: 'A', url: 'https://a.example' },
    { id: OTHER, name: 'B', url: 'https://b.example' },
  ]);
  await upsertBrandProfile(TENANT, { legalName: 'A' });

  const { document } = await upsertDocument({ tenantId: TENANT, canonicalUrl: 'https://a.example/cati' });
  documentId = document.id;
  const target = await createTarget({ tenantId: TENANT, connectorType: 'EDGE', label: 'Edge' });
  edgeTargetId = target.id;
});

async function onayliRevision(seo = SEO) {
  const revision = await createRevision({ tenantId: TENANT, documentId, seo });
  await validateRevision({ tenantId: TENANT, revisionId: revision.id });
  await submitForReview({ tenantId: TENANT, revisionId: revision.id });
  return approveRevision({ tenantId: TENANT, revisionId: revision.id });
}

function sahteCanli(seo) {
  const html = `<html><head><title>${seo.title}</title>
    <meta name="description" content="${seo.metaDescription}"></head><body></body></html>`;
  return async () => ({ data: html });
}

/** Tamamlanmış bir görünürlük ölçümü üretir. */
function olcumEkle({ scannedAt, score, engines }) {
  const byEngine = {};
  for (const [id, engineScore] of Object.entries(engines)) {
    byEngine[id] = { label: id, score: engineScore, totalRuns: 3 };
  }
  prisma.__seed('citationMetric', [{
    id: `m-${scannedAt.getTime()}-${Math.round(score * 100)}`,
    tenantId: TENANT,
    score,
    scannedAt,
    competitorMentions: {},
    selfMentions: { byEngine, runs: [{ query: 'çatı yalıtımı' }] },
  }]);
}

// ───────────────────────── edge servis yolu ─────────────────────────

test('PENDING dağıtım edge tarafından SERVİS EDİLMEZ', async () => {
  const revision = await onayliRevision();
  await deliverRevision({ tenantId: TENANT, revisionId: revision.id, targetId: edgeTargetId });
  // Teslim başarılıysa DELIVERED olur; bunu ayrıca doğrulayalım.
  const deployment = await prisma.contentDeployment.findFirst({ where: { tenantId: TENANT } });

  if (deployment.state === 'PENDING') {
    const sonuc = await resolveEdgeContent(TENANT, 'https://a.example/cati');
    assert.equal(sonuc.found, false, 'makbuzu doğrulanmamış içerik canlıya çıkmamalı');
  }
  assert.ok(!SERVED_STATES.includes('PENDING'), 'PENDING servis edilebilir durumlar arasında olmamalı');
});

test('DELIVERED dağıtım edge tarafından servis edilir', async () => {
  const revision = await onayliRevision();
  const { deployment } = await deliverRevision({ tenantId: TENANT, revisionId: revision.id, targetId: edgeTargetId });
  assert.equal(deployment.state, 'DELIVERED');

  const sonuc = await resolveEdgeContent(TENANT, 'https://a.example/cati');
  assert.equal(sonuc.found, true);
  assert.equal(sonuc.seo.title, SEO.title);
  assert.equal(sonuc.deploymentId, deployment.id);
});

test('edge servisi ADRES YAZIM FARKINA dayanıklı', async () => {
  const revision = await onayliRevision();
  await deliverRevision({ tenantId: TENANT, revisionId: revision.id, targetId: edgeTargetId });

  for (const varyant of ['https://a.example/cati', 'http://www.a.example/cati/', 'https://a.example/cati?utm_source=x']) {
    const sonuc = await resolveEdgeContent(TENANT, varyant);
    assert.equal(sonuc.found, true, `${varyant} çözülemedi`);
  }
});

test('edge servisi TENANT SINIRINI aşmaz', async () => {
  const revision = await onayliRevision();
  await deliverRevision({ tenantId: TENANT, revisionId: revision.id, targetId: edgeTargetId });
  const sonuc = await resolveEdgeContent(OTHER, 'https://a.example/cati');
  assert.equal(sonuc.found, false);
});

test('bilinmeyen sayfa için içerik YOK (orijinal sayfaya dokunulmaz)', async () => {
  const sonuc = await resolveEdgeContent(TENANT, 'https://a.example/olmayan-sayfa');
  assert.equal(sonuc.found, false);
});

test('EDGE connector BAŞKA ORIGIN"e içerik basmayı reddeder', async () => {
  // Tenant a.example; dokümanı b.example olan bir kayıt uydurulursa teslim
  // reddedilmeli (başka bir siteye enjeksiyon).
  const { document } = await upsertDocument({ tenantId: TENANT, canonicalUrl: 'https://baskasite.example/x' });
  const revision = await createRevision({ tenantId: TENANT, documentId: document.id, seo: SEO });
  await validateRevision({ tenantId: TENANT, revisionId: revision.id });
  await submitForReview({ tenantId: TENANT, revisionId: revision.id });
  await approveRevision({ tenantId: TENANT, revisionId: revision.id });

  const { deployment } = await deliverRevision({ tenantId: TENANT, revisionId: revision.id, targetId: edgeTargetId });
  assert.equal(deployment.state, 'FAILED');
});

// ───────────────────────── baseline ─────────────────────────

test('tamamlanmış ölçüm yoksa baseline NULL (uydurulmuyor)', async () => {
  assert.equal(await captureBaseline(TENANT), null);
});

/** N gun once. ⚠️ SABIT TARIH KULLANMA: fixture zamanla kayar ve testi yas
    kuralina takar (08-17'de tam bu oldu: 08-01 yazilmisti, 16 gun eskiyince
    `captureBaseline` esigi asti ve test kirildi). */
const gunOnce = (n) => new Date(Date.now() - n * 86_400_000);

test('baseline en son TAMAMLANMIŞ ölçümden alınır', async () => {
  olcumEkle({ scannedAt: gunOnce(3), score: 40, engines: { gemini: 40, openai: 40 } });
  const baseline = await captureBaseline(TENANT);
  assert.ok(baseline);
  assert.equal(baseline.score, 40);
  assert.ok(baseline.byEngine.gemini);
});

// ───────────────────────── etki ölçümü ─────────────────────────

/** LIVE bir dağıtım üretir. */
async function canliDagitim({ baseline = null, liveAt = null } = {}) {
  const revision = await onayliRevision();
  const { deployment } = await deliverRevision({
    tenantId: TENANT, revisionId: revision.id, targetId: edgeTargetId, impactBaseline: baseline,
  });
  const live = await verifyDeploymentLive({
    tenantId: TENANT, deploymentId: deployment.id, fetchFn: sahteCanli(SEO),
  });
  assert.equal(live.deployment.state, 'LIVE');
  if (liveAt) {
    await prisma.contentDeployment.updateMany({ where: { id: deployment.id }, data: { liveAt } });
  }
  return live.deployment;
}

test('LIVE değilse etki sorulmaz', async () => {
  const revision = await onayliRevision();
  const { deployment } = await deliverRevision({ tenantId: TENANT, revisionId: revision.id, targetId: edgeTargetId });
  const sonuc = await measureDeploymentImpact({ tenantId: TENANT, deploymentId: deployment.id });
  assert.equal(sonuc.verdict.measured, false);
  assert.equal(sonuc.verdict.reason, 'not_live');
});

test('BASELINE YOKSA etki ASLA ölçülmez', async () => {
  const deployment = await canliDagitim({ baseline: null });
  const sonuc = await measureDeploymentImpact({ tenantId: TENANT, deploymentId: deployment.id });
  assert.equal(sonuc.verdict.measured, false);
  assert.equal(sonuc.verdict.reason, 'no_baseline');
  assert.equal(sonuc.deployment.impactState, 'UNMEASURED');
  assert.equal(sonuc.deployment.state, 'LIVE', 'ölçülememek dağıtımı bozmaz');
});

test('SÜRE DOLMADAN ölçüm yapılmaz (erken "artış" iddiası yok)', async () => {
  const baseline = { score: 40, byEngine: { gemini: { label: 'gemini', score: 40, totalRuns: 3 } } };
  const deployment = await canliDagitim({ baseline, liveAt: new Date() });
  const sonuc = await measureDeploymentImpact({ tenantId: TENANT, deploymentId: deployment.id });
  assert.equal(sonuc.verdict.measured, false);
  assert.equal(sonuc.verdict.reason, 'too_early');
  assert.ok(sonuc.verdict.daysRemaining > 0);
  assert.equal(sonuc.deployment.impactState, 'PENDING');
});

test('TAKİP ÖLÇÜMÜ YOKSA sonuç PENDING kalır', async () => {
  const baseline = { score: 40, byEngine: { gemini: { label: 'gemini', score: 40, totalRuns: 3 } } };
  const eski = new Date(Date.now() - (FOLLOW_UP_DAYS + 2) * 86_400_000);
  const deployment = await canliDagitim({ baseline, liveAt: eski });

  const sonuc = await measureDeploymentImpact({ tenantId: TENANT, deploymentId: deployment.id });
  assert.equal(sonuc.verdict.measured, false);
  assert.equal(sonuc.verdict.reason, 'no_follow_up');
  assert.equal(sonuc.deployment.impactState, 'PENDING');
});

test('MOTOR SETİ KIYASLANAMAZSA etki ölçülmez', async () => {
  // Baseline gemini+openai, takip yalnız perplexity → ortak motor YOK.
  const baseline = {
    score: 40,
    byEngine: {
      gemini: { label: 'gemini', score: 40, totalRuns: 3 },
      openai: { label: 'openai', score: 40, totalRuns: 3 },
    },
  };
  const eski = new Date(Date.now() - (FOLLOW_UP_DAYS + 2) * 86_400_000);
  const deployment = await canliDagitim({ baseline, liveAt: eski });

  olcumEkle({ scannedAt: new Date(), score: 70, engines: { perplexity: 70 } });

  const sonuc = await measureDeploymentImpact({ tenantId: TENANT, deploymentId: deployment.id });
  assert.equal(sonuc.verdict.measured, false);
  assert.equal(sonuc.verdict.reason, 'engine_set_incomparable');
  assert.equal(sonuc.deployment.impactState, 'UNMEASURED');
  assert.equal(sonuc.deployment.state, 'LIVE', 'kıyaslanamaz ölçüm VERIFIED yapmaz');
});

test('baseline + AYNI motor setiyle takip → VERIFIED ve NEDENSELLİK İDDİA EDİLMEZ', async () => {
  const baseline = {
    score: 40,
    byEngine: { gemini: { label: 'gemini', score: 40, totalRuns: 3 } },
  };
  const eski = new Date(Date.now() - (FOLLOW_UP_DAYS + 2) * 86_400_000);
  const deployment = await canliDagitim({ baseline, liveAt: eski });

  olcumEkle({ scannedAt: new Date(), score: 55, engines: { gemini: 55 } });

  const sonuc = await measureDeploymentImpact({ tenantId: TENANT, deploymentId: deployment.id });
  assert.equal(sonuc.verdict.measured, true);
  assert.equal(sonuc.verdict.direction, 'up');
  assert.equal(sonuc.deployment.state, 'VERIFIED');
  assert.equal(sonuc.deployment.impactState, 'MEASURED');

  // ⚠️ Nedensellik reddi çıktının PARÇASI olmalı.
  assert.match(sonuc.verdict.causalityDisclaimer, /tek nedeninin bu dağıtım olduğu iddia edilmez/);
  assert.match(sonuc.deployment.impact.causalityDisclaimer, /iddia edilmez/);
});

test('DÜŞÜŞ de dürüstçe raporlanır', async () => {
  const baseline = { score: 60, byEngine: { gemini: { label: 'gemini', score: 60, totalRuns: 3 } } };
  const eski = new Date(Date.now() - (FOLLOW_UP_DAYS + 2) * 86_400_000);
  const deployment = await canliDagitim({ baseline, liveAt: eski });

  olcumEkle({ scannedAt: new Date(), score: 45, engines: { gemini: 45 } });

  const sonuc = await measureDeploymentImpact({ tenantId: TENANT, deploymentId: deployment.id });
  assert.equal(sonuc.verdict.measured, true);
  assert.equal(sonuc.verdict.direction, 'down');
  assert.ok(sonuc.verdict.delta < 0);
  // Düşüş de ÖLÇÜLMÜŞ bir sonuçtur: VERIFIED "işe yaradı" değil "ölçüldü" demek.
  assert.equal(sonuc.deployment.state, 'VERIFIED');
});

test('nöbet listesi: yalnız baseline"ı OLAN ve süresi dolmuş kayıtlar', async () => {
  const eski = new Date(Date.now() - (FOLLOW_UP_DAYS + 2) * 86_400_000);
  await canliDagitim({ baseline: null, liveAt: eski });

  const hazir = await findDeploymentsReadyForImpact();
  assert.equal(hazir.length, 0, 'baseline"ı olmayan kayıt boşuna tur harcamamalı');
});

test('⚠️⚠️ nöbet listesi baseline"ı OLAN kaydı GERÇEKTEN döndürüyor', async () => {
  /* ⚠️⚠️ NEDEN AYRI TEST (2026-08-28 karşıt inceleme turu). Yukarıdaki test
     yalnız "boş dizi" iddia ediyordu ve bu iddia BOZUK bir sorguyla da geçiyor.
     Ölçülen durum tam buydu: sorgu `NOT: { impactBaseline: null }` yazıyordu;
     gerçek Prisma bunu reddediyor (`Json?` kolonunda düz `null` filtresi YOK,
     doğru yazım `{ not: Prisma.DbNull }`), sahte istemci ise `NOT`u sessizce
     AND gibi yorumlayıp ifadenin ANLAMINI TERSİNE çeviriyordu. Sonuç:
     fonksiyon HER ZAMAN boş dizi dönüyordu, olumlu davranış hiç sınanmamıştı ve
     üretimde etki nöbeti hiçbir dağıtımı ölçüme alamıyordu.
     ⚠️ Bu test olmadan düzeltme geri alınabilir ve süit yine yeşil kalır. */
  const eski = new Date(Date.now() - (FOLLOW_UP_DAYS + 2) * 86_400_000);
  const baseline = { score: 40, byEngine: { gemini: { label: 'gemini', score: 40, totalRuns: 3 } } };

  const baselinesiz = await canliDagitim({ baseline: null, liveAt: eski });
  const baselineli = await canliDagitim({ baseline, liveAt: eski });
  // Süresi DOLMAMIŞ ama baseline'ı olan bir kayıt: pencere kuralı korunuyor mu.
  const taze = await canliDagitim({ baseline, liveAt: new Date() });

  const hazir = await findDeploymentsReadyForImpact();
  assert.deepEqual(hazir.map((d) => d.id), [baselineli.id],
    'baseline"ı OLAN ve süresi dolmuş kayıt listeye girmiyor: nöbet hiçbir şey ölçemez');
  assert.ok(!hazir.some((d) => d.id === baselinesiz.id), 'baseline"sız kayıt sızdı');
  assert.ok(!hazir.some((d) => d.id === taze.id), 'takip penceresi dolmadan kayıt alındı');
});

test('BAYAT baseline alinmiyor (etki durumu durustce olculemez kaliyor)', async () => {
  /* ⚠️ `captureBaseline` adi "dagitim anindaki fotograf" diyordu ama gercekte
     "son tamamlanmis tarama, ne zaman olursa" demekti. Senaryo: son tam tarama
     45 gun once, bugun teslim, 7 gun sonra taze tarama -> `delta` 52 GUNLUK
     surklenmeyi bu dagitimin etkisi diye raporluyordu. Bu modulun kendi basligi
     "EN ONEMLI ISI OLCEMEDIM DEMEYI BILMEK" diyor; motor ekseni korunuyordu,
     YAS ekseni acikti.
     ⚠️ Taramalar HAFTALIK (config/plans.js), yani normal baseline 0-7 gunluk;
        14 gun bir kacirilmis turu tolere ediyor. */
  olcumEkle({ scannedAt: gunOnce(45), score: 40, engines: { gemini: 40, openai: 40 } });
  const bayat = await captureBaseline(TENANT);
  assert.equal(bayat, null, 'bayat baseline uydurulup etki olculmus gibi gosteriliyor');

  // Taze bir olcum gelince yine calismali: dar duzeltme genis bir kor nokta acmasin.
  olcumEkle({ scannedAt: gunOnce(2), score: 55, engines: { gemini: 55, openai: 55 } });
  const taze = await captureBaseline(TENANT);
  assert.ok(taze, 'taze baseline de alinamiyor');
  assert.equal(taze.score, 55);
});

test('SORGU SETI degisince etki OLCULEMEZ (sahte dusus raporlanmiyor)', async () => {
  /* ⚠️ Kiyaslanabilirligin UC ekseni var: motor seti, baseline yasi ve SORGU
     SETI. Motor ekseni korunuyordu, digerleri acikti. Senaryo: baseline 1
     sorguyla alinir, kullanici zor sorgular ekler, takip taramasi 3 sorguyla
     kosar. Motor seti ayni oldugu icin "kiyaslanabilir" deniyor ve tamamen
     sahte bir dusus MEASURED olarak raporlaniyordu. Skor sorgu setine bagli;
     set degisince iki sayi ayni seyi olcmuyor. */
  olcumEkle({ scannedAt: gunOnce(1), score: 40, engines: { gemini: 40, openai: 40 } });
  const baseline = await captureBaseline(TENANT);
  assert.ok(Array.isArray(baseline.queryKeys), 'baseline sorgu setini saklamiyor');

  const dagitim = await canliDagitim({ baseline, liveAt: gunOnce(8) });

  // Takip olcumu FARKLI sorgu setiyle geliyor.
  prisma.__seed('citationMetric', [{
    id: 'm-farkli-sorgu',
    tenantId: TENANT,
    score: 20,
    scannedAt: gunOnce(1),
    competitorMentions: {},
    selfMentions: {
      byEngine: { gemini: { label: 'gemini', score: 20, totalRuns: 3 }, openai: { label: 'openai', score: 20, totalRuns: 3 } },
      runs: [{ query: 'çatı yalıtımı' }, { query: 'çok daha zor bir sorgu' }, { query: 'bir tane daha' }],
    },
  }]);

  const { verdict } = await measureDeploymentImpact({ tenantId: TENANT, deploymentId: dagitim.id });
  assert.equal(verdict.measured, false, 'sorgu seti degismisken etki OLCULDU diye raporlaniyor');
  assert.equal(verdict.reason, 'query_set_incomparable');
});

test('⚠️⚠️ SORGU SETİ değişimi denetim kaydına DOĞRU sebeple yazılıyor', async () => {
  /* `engineSetMatches: false` bayrağı sorgu seti değişimi için de kullanılıyor
     ve `computeImpactState` ondan SABİT bir metin üretiyor: "Takip ölçümü
     baseline ile aynı motor setinde değil". O metin `DeploymentVerification.note`
     olarak KALICI kayda giriyordu.
     HTTP cevabı doğru sebebi (`query_set_incomparable`) söylüyor, denetim kaydı
     YANLIŞ sebebi. Aylar sonra "neden ölçemedik" sorusunda operatör motor
     kotasını araştırır, oysa sorun kullanıcının sorgu listesini değiştirmesi.
     "Arıza yanlış katmanda aranıyor" bu depoda ayrı bir hata sınıfı. */
  const kaynak = readFileSync(
    path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'services/studio/impactService.js'),
    'utf8',
  );
  const i = kaynak.indexOf("reason: 'query_set_incomparable'");
  assert.ok(i > 0, 'sorgu seti dalı bulunamadı');
  const blok = kaynak.slice(Math.max(0, i - 1400), i);
  assert.match(blok, /note: `Sorgu seti değişti/,
    'kalıcı denetim kaydına sorgu seti sebebi yazılmıyor: motor seti suçlanıyor');

  const dep = readFileSync(
    path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'services/studio/deploymentService.js'),
    'utf8',
  );
  assert.match(dep, /const yazilacakNot = \(typeof note === 'string' && note\.trim\(\)\)/,
    'çağıranın notu `verdict.reason` tarafından eziliyor: düzeltme etkisiz kalır');
});
