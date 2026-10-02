/**
 * KAPI ÇAĞIRANDA DEĞİL ÜRETENDE (davranışsal doğrulama).
 *
 * ⚠️⚠️ BULGU (08-19). İki pahalı üretim yolunda plan/kota kapısı yalnız
 *    SARMALAYICIDA duruyordu, çekirdek fonksiyonun kendisi kapısızdı:
 *      `services/seo/serpRank.js` → `trackTenantSerpRank`
 *          kapı `otonomSerpRankTakibi`de; çekirdek ise ADMIN ucundan
 *          (`POST /insights/:tid/serp-rank/track`) DOĞRUDAN çağrılıyor ve orada
 *          hiçbir tavan yoktu. ÖLÇÜLEN MALİYET: izlenen sorgu başına 1 ÜCRETLİ
 *          SerpApi araması, tavan `MAX_QUERIES` = 8, yani çağrı başına 8 arama;
 *          ücretsiz katman ayda 100 ve aynı anahtarı `ai_overview`, `ai_mode`,
 *          `copilot` motorları da kullanıyor.
 *      `services/content/contentDrafts.js` → `generateTenantContentDrafts`
 *          kapı `autopilotKotaKapisi`de (nöbet yolu) ve HTTP ucundaki
 *          `requirePlanFeature` + `usageGuard` çiftinde; çekirdek kapısız.
 *          ÖLÇÜLEN MALİYET: üretim başına 1 site çıkarımı + 1 LLM çağrısı.
 *    Deponun kuralı ve gerekçesi `citationScannerProcessor.aiOlcumKapisi` ile
 *    `boostQuota.boostUretimKapisi` başlıklarında yazılı: kapı ÜRETENDE olmalı
 *    ki YENİ bir çağıran (yeni cron, elle script, DLQ tekrarı) atlayamasın.
 *
 * ⚠️ BU DOSYADAKİ TESTLER ÇEKİRDEĞİ ÇAĞIRIYOR, SARMALAYICIYI DEĞİL. Kapı yeniden
 *    çağırana taşınırsa (ya da silinirse) kırmızı verirler. Sarmalayıcıların
 *    kendi kapıları `test/content-draft-kota.test.js` ve
 *    `test/nobet-ucretli-adim-kapisi.test.js` ile ayrıca kilitli; bu dosya
 *    onların yerine geçmez, ALTINI doldurur.
 *
 * ⚠️ İKİNCİ KONU: iki kapı birlikte ÇİFT REZERVASYON üretmemeli
 *    (`services/queue/dlq.js:23-26`de yazılı tuzak: "kotanın tek sahibi üreten").
 *    Aşağıda hem nöbet yolu hem HTTP yolu için rezervasyon/kullanım SAYILIYOR.
 */

import { after, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import prisma from '../services/db/prisma.js';
import {
  KOTA_SAHIPLERI,
  autoGenerateContentDrafts,
  generateTenantContentDrafts,
} from '../services/content/contentDrafts.js';
import {
  AYLIK_SERPAPI_ARAMA_TAVANI,
  SERP_AKTORLERI,
  otonomSerpRankTakibi,
  trackTenantSerpRank,
} from '../services/seo/serpRank.js';
import { otonomAdimKapisi } from '../services/scheduler/nobetKapisi.js';
import { generateContentDrafts, trackSerpRank } from '../controllers/insightsController.js';
import { usageGuard } from '../middleware/usageGuard.js';
import { settleUsage } from '../middleware/usageSettle.js';
import { USAGE_OPERATIONS, getWorkspaceUsage } from '../services/billing/usageService.js';
import { ATLAMA_KODLARI } from '../services/queue/jobSkip.js';
import { cacheConnection, connection } from '../services/queue/connection.js';
import { mockReq, mockRes, runMiddleware } from './helpers/http.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const WS = 'ws-kapi';
const TENANT = 'tnt-kapi';
const PILOT = 'tnt-kapi-pilot';

/* Taslak üretimi TAMAMLANMIŞ bir atıf taraması istiyor; yoksa gövde 409 atar ve
   kapıyı ölçemeyiz. Bu metrik `test/content-drafts.test.js`teki şeklin aynısı. */
const TAM_METRIK = {
  id: 'metric-kapi',
  tenantId: TENANT,
  score: 25,
  scannedAt: new Date('2026-08-10T08:00:00Z'),
  competitorMentions: {},
  selfMentions: {
    runs: [
      { query: 'rize kurumsal çiçek', visible: false, mentioned: false, cited: false },
      { query: 'rize kurumsal çiçek', visible: false, mentioned: false, cited: false },
    ],
    totalRuns: 2,
    engines: ['test'],
    byEngine: { test: { label: 'Test', totalRuns: 2, score: 0 } },
    coverage: { expectedRunsPerEngine: 2 },
  },
};

/** Site çıkarımı + LLM: ikisi de GERÇEK PARA. Sayaçlar kapının işe yaradığını ölçer. */
function sahteUretimBagimliliklari(sayac) {
  return {
    extractFn: async () => {
      sayac.cekim += 1;
      return { text: 'Rize kurumsal çiçek teslimatı sunulur.', documents: [{ url: 'https://kapi.test/', title: 'Ana' }] };
    },
    generateFn: async () => {
      sayac.llm += 1;
      return {
        provider: 'test',
        answer: JSON.stringify({
          drafts: [{
            targetQuery: 'rize kurumsal çiçek',
            targetPage: 'https://kapi.test/',
            h2: 'Rize kurumsal çiçek',
            shortAnswer: 'Kurumsal çiçek teslimatı sunulur.',
            serviceScope: 'Kurumsal teslimat.',
            faqs: [],
          }],
        }),
      };
    },
  };
}

/** Ücretli SerpApi çağrılarını sayan sahte istek fonksiyonu. */
function sahteSerpApi(sayac) {
  return async () => {
    sayac.arama += 1;
    return { organic_results: [{ position: 3, link: 'https://kapi.test/' }] };
  };
}

beforeEach(() => {
  prisma.__reset();
  prisma.__seed('workspace', [{ id: WS, name: 'Kapı WS', plan: 'FREE' }]);
  prisma.__seed('tenant', [
    {
      id: TENANT, name: 'Kapı İşletme', url: 'https://kapi.test/', workspaceId: WS, isActive: true,
      trackedQueries: ['rize çiçekçi', 'rize çiçek siparişi'],
    },
    {
      id: PILOT, name: 'Pilot', url: 'https://pilot.test/', workspaceId: null, isActive: true,
      trackedQueries: ['rize çiçekçi', 'rize çiçek siparişi'],
    },
  ]);
  prisma.__seed('citationMetric', [TAM_METRIK]);
});

after(() => {
  connection.disconnect();
  cacheConnection.disconnect();
});

/** PRO'ya yükselt (FREE'de `contentDrafts:0` ve `scheduledScans:false`). */
async function proYap() {
  await prisma.workspace.update({ where: { id: WS }, data: { plan: 'PRO' } });
}

/** Kotayı doldur: PRO'nun 30 taslak üretim hakkını yak. */
/* ⚠️⚠️ KAPI 2026-10-02'DE KOVADAN KREDİYE TAŞINDI. Bu yardımcı 30 `UsageEvent`
   yazarak `contentDrafts: 30` kovasını dolduruyordu; o kova artık kapı değil.
   Krediyi bir üretime (5) yetmeyecek kadar bırakmak aynı senaryoyu kuruyor.
   ⚠️ 4 YAZILIYOR, 0 DEĞİL: "biraz var ama yetmiyor" hâli daha sert bir iddia,
      kapı sıfırı değil YETERSİZLİĞİ görmeli. */
async function taslakKotasiniDoldur() {
  await prisma.workspace.update({ where: { id: WS }, data: { krediBakiyesi: 4 } });
}

/* ══════════ 1) İÇERİK TASLAĞI: kapı ÇEKİRDEKTE mi ══════════ */

test('ÇEKİRDEK: FREE hesapta `generateTenantContentDrafts` LLM parası yakmıyor', async () => {
  const sayac = { cekim: 0, llm: 0 };
  const sonuc = await generateTenantContentDrafts(TENANT, sahteUretimBagimliliklari(sayac));

  assert.equal(sayac.cekim, 0, 'ESKİ KODDA site çekimi koşuyordu (kapı yalnız sarmalayıcıdaydı)');
  assert.equal(sayac.llm, 0, 'ESKİ KODDA LLM çağrısı koşuyordu');
  assert.ok(!Array.isArray(sonuc), 'kapı kapalıyken taslak dizisi dönmemeli');
  assert.match(sonuc.skipped, /plan içerik taslağı üretimini kapsamıyor/);
  assert.equal(sonuc.skipKod, ATLAMA_KODLARI.PLAN);
  assert.equal(await prisma.contentDraft.count(), 0);
  assert.equal(await prisma.usageReservation.count(), 0, 'reddedilen üretim rezervasyon açmamalı');
});

test('ÇEKİRDEK: kredi yetmeyince üretim durur (KOTA kodu, PLAN değil)', async () => {
  await proYap();
  await taslakKotasiniDoldur();
  const sayac = { cekim: 0, llm: 0 };
  const sonuc = await generateTenantContentDrafts(TENANT, sahteUretimBagimliliklari(sayac));

  assert.equal(sayac.llm, 0, 'kredi yetmiyor, LLM çağrısı çıkmamalı');
  assert.match(sonuc.skipped, /kredi yetmiyor/);
  assert.equal(sonuc.skipKod, ATLAMA_KODLARI.KOTA);
});

test('ÇEKİRDEK: PRO hesapta üretir ve kotayı KENDİ yakar (varsayılan sahiplik ÜRETEN)', async () => {
  await proYap();
  const sayac = { cekim: 0, llm: 0 };
  const drafts = await generateTenantContentDrafts(TENANT, sahteUretimBagimliliklari(sayac));

  assert.ok(Array.isArray(drafts) && drafts.length === 1, 'kapı fazla kısmamalı');
  assert.equal(sayac.llm, 1);
  const usage = await getWorkspaceUsage(WS);
  assert.equal(usage.contentDrafts.used, 1, 'bildirmeyen çağıran için kotayı ÜRETEN yakmalı');
  assert.equal(usage.contentDrafts.reserved, 0, 'rezervasyon tüketildi, açık kalmadı');
});

test('ÇEKİRDEK: üretim patlarsa üretenin açtığı rezervasyon BIRAKILIR (kota yanmaz)', async () => {
  await proYap();
  await assert.rejects(
    () => generateTenantContentDrafts(TENANT, {
      extractFn: async () => ({ text: 'metin', documents: [] }),
      generateFn: async () => { throw new Error('LLM sağlayıcısı kapalı'); },
    }),
    /LLM sağlayıcısı kapalı/,
  );
  const rezervasyonlar = await prisma.usageReservation.findMany({ where: { workspaceId: WS } });
  assert.equal(rezervasyonlar.length, 1);
  assert.equal(rezervasyonlar[0].status, 'RELEASED');
  assert.equal((await getWorkspaceUsage(WS)).contentDrafts.remaining, 30, 'kullanıcı hiç almadığı üretim için ödemez');
});

test('ÇEKİRDEK: ADMIN aktörü muaf (operatörün müşteri adına üretme yolu kapanmadı)', async () => {
  const sayac = { cekim: 0, llm: 0 };
  const drafts = await generateTenantContentDrafts(TENANT, {
    ...sahteUretimBagimliliklari(sayac),
    aktor: 'ADMIN', // `req.user.role`, JWT'den; istek gövdesinden gelmiyor
  });

  assert.ok(Array.isArray(drafts) && drafts.length === 1, 'FREE workspace ADMIN için de üretmeli');
  assert.equal(await prisma.usageReservation.count(), 0, 'ADMIN bypass rezervasyon açmaz (usageGuard ile aynı)');
});

test('ÇEKİRDEK: workspace\'siz tenant (pilot) kapıdan muaf', async () => {
  prisma.__seed('citationMetric', [{ ...TAM_METRIK, id: 'metric-pilot', tenantId: PILOT }]);
  const sayac = { cekim: 0, llm: 0 };
  const drafts = await generateTenantContentDrafts(PILOT, sahteUretimBagimliliklari(sayac));

  assert.ok(Array.isArray(drafts) && drafts.length === 1, 'pilot hesabın üretimi kapanmamalı');
  assert.equal(await prisma.usageReservation.count(), 0, 'workspace yok → rezervasyon da yok');
});

/* ══════════ 2) ÇİFT REZERVASYON ÖLÇÜMÜ (iki kapı bir arada) ══════════ */

test('ÖLÇÜM: nöbet yolu GERÇEK üreticiyle tek rezervasyon + tek kullanım yazıyor', async () => {
  /* ⚠️ Buradaki kritik ayrıntı `generateFn` ENJEKTE EDİLMEMESİ: mevcut kota
     testleri sahte üretici veriyor, yani üretenin İÇİNDEKİ kapıyı hiç
     çalıştırmıyorlar. Çift rezervasyon tam olarak o boşlukta doğardı. */
  await proYap();
  const sayac = { cekim: 0, llm: 0 };
  const bagimliliklar = sahteUretimBagimliliklari(sayac);
  const sonuc = await autoGenerateContentDrafts(TENANT, {
    generateFn: (tenantId, opts) => generateTenantContentDrafts(tenantId, { ...bagimliliklar, ...opts }),
  });

  assert.equal(sonuc.generated, 1);
  assert.equal(sayac.llm, 1, 'üretim gerçekten koştu');
  assert.equal(
    await prisma.usageReservation.count({ where: { workspaceId: WS } }),
    1,
    'İKİ KAPI = İKİ REZERVASYON olmamalı (kotanın tek sahibi var)',
  );
  const usage = await getWorkspaceUsage(WS);
  assert.equal(usage.contentDrafts.used, 1, 'tek üretim tek hak yakmalı');
  assert.equal(usage.contentDrafts.reserved, 0);
  assert.equal(usage.contentDrafts.remaining, 29);
});

test('ÖLÇÜM: HTTP yolu (usageGuard + settleUsage + üretendeki kapı) tek hak yakıyor', async () => {
  await proYap();
  const sayac = { cekim: 0, llm: 0 };
  const req = mockReq({
    user: { role: 'CLIENT', workspaceId: WS, sub: 'u1' },
    params: { tenantId: TENANT },
  });
  const guardHatasi = await runMiddleware(
    usageGuard(USAGE_OPERATIONS.CONTENT_DRAFT, { tenantId: (r) => r.params.tenantId }),
    req,
    mockRes(),
  );
  assert.equal(guardHatasi, undefined);
  assert.ok(req.usageReservation?.id, 'usageGuard rezervasyonu açtı');

  /* Üretim bağımlılıklarını rotadan geçiremiyoruz (controller onları enjekte
     etmiyor); bu yüzden gerçek `extractSiteContent`/`generate` yerine geçen tek
     yol modülü değiştirmek olurdu. Onun yerine controller'ın ÜRETENE ne geçtiğini
     ölçüyoruz: rezervasyon sahipliği CAGIRAN olmalı, yani ikinci rezervasyon YOK. */
  const res = mockRes();
  await settleUsage(async (r, response) => {
    // Controller'ın kendisi yerine aynı sözleşmeyi taşıyan ince bir kopya:
    const drafts = await generateTenantContentDrafts(r.params.tenantId, {
      ...sahteUretimBagimliliklari(sayac),
      aktor: r.user?.role || null,
      kotaSahibi: r.usageReservation?.id ? KOTA_SAHIPLERI.CAGIRAN : KOTA_SAHIPLERI.URETEN,
    });
    response.status(201).json({ error: false, drafts });
  })(req, res, () => {});

  assert.equal(res.statusCode, 201);
  assert.equal(
    await prisma.usageReservation.count({ where: { workspaceId: WS } }),
    1,
    'ESKİ KODDA üreten ikinci bir rezervasyon açardı; settleUsage yalnız birini kapatırdı',
  );
  assert.equal((await getWorkspaceUsage(WS)).contentDrafts.used, 1);
});

test('SÖZLEŞME: controller kapı kapalıyken 201 dönmüyor (PLAN → 403, KOTA → 402)', async () => {
  // FREE + CLIENT: rota kapıları atlanmış varsayımı (yeni bir rota bunu unutabilir).
  const req = mockReq({ user: { role: 'CLIENT', workspaceId: WS, sub: 'u1' }, params: { tenantId: TENANT } });
  await assert.rejects(
    () => generateContentDrafts(req, mockRes()),
    (err) => err.statusCode === 403 && err.details?.code === 'PLAN_UPGRADE_REQUIRED',
  );

  await proYap();
  await taslakKotasiniDoldur();
  await assert.rejects(
    () => generateContentDrafts(req, mockRes()),
    (err) => err.statusCode === 402 && err.details?.code === 'USAGE_LIMIT_REACHED',
  );
});

/* ══════════ 3) SERP RANK: kapı ÇEKİRDEKTE mi ══════════ */

test('ÇEKİRDEK: otonom aktör FREE hesapta ÜCRETLİ SerpApi çağrısı yapmıyor', async () => {
  const sayac = { arama: 0 };
  const sonuc = await trackTenantSerpRank(TENANT, {
    apiKey: 'test-anahtar',
    requestFn: sahteSerpApi(sayac),
    aktor: SERP_AKTORLERI.OTONOM,
  });

  assert.equal(sayac.arama, 0, 'ESKİ KODDA çekirdek çağrıldığında 2 ücretli arama çıkıyordu');
  assert.equal(sonuc.skipped, true);
  assert.equal(sonuc.reason, 'plan');
  assert.equal(sonuc.skipKod, ATLAMA_KODLARI.PLAN);
  assert.equal(await prisma.serpRankCheck.count(), 0);
});

test('ÇEKİRDEK: ADMIN/MANUEL aktör FREE hesapta da ölçebiliyor (muafiyet korundu)', async () => {
  const sayac = { arama: 0 };
  const sonuc = await trackTenantSerpRank(TENANT, {
    apiKey: 'test-anahtar',
    requestFn: sahteSerpApi(sayac),
    aktor: SERP_AKTORLERI.MANUEL,
  });

  assert.equal(sonuc.skipped, false, 'operatörün elle ölçüm düğmesi kapanmamalı');
  assert.equal(sayac.arama, 2, 'izlenen iki sorgu = iki arama');
  assert.equal(await prisma.serpRankCheck.count(), 1);
});

test('ÇEKİRDEK: paylaşılan SerpApi bütçesi AKTÖRDEN BAĞIMSIZ durduruyor', async () => {
  /* ⚠️ Kapının atlanamayan parçası bu. Plan kapısı ADMIN'i muaf tutmak zorunda,
     yani "yeni bir çağıran atlayamasın" güvencesini tek başına veremiyor. */
  await proYap();
  prisma.__seed('serpRankCheck', [{
    id: 'harcama-1', tenantId: TENANT, results: [], avgPosition: null, rankedCount: 0,
    totalQueries: AYLIK_SERPAPI_ARAMA_TAVANI, checkedAt: new Date(),
  }]);

  for (const aktor of [SERP_AKTORLERI.MANUEL, SERP_AKTORLERI.OTONOM, null]) {
    const sayac = { arama: 0 };
    // eslint-disable-next-line no-await-in-loop
    const sonuc = await trackTenantSerpRank(TENANT, {
      apiKey: 'test-anahtar', requestFn: sahteSerpApi(sayac), aktor,
    });
    assert.equal(sayac.arama, 0, `aktör ${aktor}: tavan dolu, ücretli arama çıkmamalı`);
    assert.equal(sonuc.reason, 'serpapi_budget', `aktör ${aktor}`);
    assert.equal(sonuc.skipKod, ATLAMA_KODLARI.KOTA);
    assert.equal(sonuc.harcanan, AYLIK_SERPAPI_ARAMA_TAVANI);
  }
});

test('ÇEKİRDEK: pilot (workspace\'siz) tenant da bütçe tavanının altında', async () => {
  prisma.__seed('serpRankCheck', [{
    id: 'harcama-pilot', tenantId: PILOT, results: [], avgPosition: null, rankedCount: 0,
    totalQueries: AYLIK_SERPAPI_ARAMA_TAVANI, checkedAt: new Date(),
  }]);
  const sayac = { arama: 0 };
  const sonuc = await trackTenantSerpRank(PILOT, {
    apiKey: 'test-anahtar', requestFn: sahteSerpApi(sayac), aktor: SERP_AKTORLERI.MANUEL,
  });
  assert.equal(sayac.arama, 0, 'plan muafiyeti bütçe muafiyeti DEĞİL (anahtar bizim paramız)');
  assert.equal(sonuc.reason, 'serpapi_budget');
});

test('ÇEKİRDEK: geçen ayın harcaması bu ayın tavanını yemiyor', async () => {
  const gecenAy = new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), 1) - 86_400_000);
  prisma.__seed('serpRankCheck', [{
    id: 'harcama-eski', tenantId: TENANT, results: [], avgPosition: null, rankedCount: 0,
    totalQueries: AYLIK_SERPAPI_ARAMA_TAVANI * 5, checkedAt: gecenAy,
  }]);
  const sayac = { arama: 0 };
  const sonuc = await trackTenantSerpRank(TENANT, {
    apiKey: 'test-anahtar', requestFn: sahteSerpApi(sayac), aktor: SERP_AKTORLERI.MANUEL,
  });
  assert.equal(sonuc.skipped, false, 'tavan takvim ayı başında sıfırlanmalı');
  assert.equal(sayac.arama, 2);
});

test('ÖLÇÜM: SERP kapısı iki kez koşuyor ama REZERVASYON ALMIYOR (çift ücret imkânsız)', async () => {
  /* Sarmalayıcı (`otonomSerpRankTakibi`) kaldırılmadı, üretende de kapı var.
     `boostQuota`/`dlq.js`teki çift rezervasyon tuzağı burada oluşamaz çünkü SERP'in
     `usageService` kovası YOK; bedeli yalnız bir fazladan plan okuması. */
  await proYap();
  const planCagrilari = [];
  const sayac = { arama: 0 };
  const sonuc = await otonomSerpRankTakibi(TENANT, {
    bayrak: 'true',
    apiKey: 'test-anahtar',
    requestFn: sahteSerpApi(sayac),
    kapiFn: async (tenant, opts) => {
      planCagrilari.push(opts.adim);
      return otonomAdimKapisi(tenant, opts);
    },
  });

  assert.equal(sonuc.skipped, false);
  assert.equal(sayac.arama, 2);
  assert.equal(planCagrilari.length, 2, 'biri sarmalayıcının ön kontrolü, biri üretenin kapısı');
  assert.equal(await prisma.usageReservation.count(), 0, 'SERP kapısı rezervasyon açmamalı');
});

test('SÖZLEŞME: otonom giriş, çağıranın gönderdiği `aktor` ile MANUEL\'e düşürülemez', async () => {
  /* ⚠️ ÖLÇÜM NOKTASI: PLAN kapısı yalnız OTONOM aktör için koşuyor. Yani aktör
     MANUEL'e düşürülseydi ÜRETEN plan sorusunu HİÇ SORMAZDI ve `kapiFn` bir kez
     (yalnız sarmalayıcıdan) çağrılırdı. Plan PRO seçildi ki sarmalayıcının ön
     kontrolü geçsin ve ölçüm gerçekten ÜRETENE ulaşsın; FREE'de sarmalayıcı
     erken dönerdi ve test yanlış sebeple yeşil kalırdı (bu tuzağa bir kez
     düşüldü, mutasyon testinde yakalandı). */
  await proYap();
  const planCagrilari = [];
  const sayac = { arama: 0 };
  const sonuc = await otonomSerpRankTakibi(TENANT, {
    bayrak: 'true',
    apiKey: 'test-anahtar',
    requestFn: sahteSerpApi(sayac),
    kapiFn: async (tenant, opts) => {
      planCagrilari.push(opts.adim);
      return otonomAdimKapisi(tenant, opts);
    },
    aktor: SERP_AKTORLERI.MANUEL, // yanlış/kötü niyetli çağıran
  });

  assert.equal(sonuc.skipped, false, 'PRO planda ölçüm koşmalı');
  assert.equal(sayac.arama, 2);
  assert.equal(planCagrilari.length, 2, 'üreten plan sorusunu SORMALI: otonom giriş her zaman otonomdur');
});

test('ADMIN ucu: plan gerekçesiyle KAPANMIYOR (davranış)', async () => {
  /* `trackSerpRank` gerçek `env.SERPAPI_KEY` ile koşuyor (testte boş), yani
     ölçebildiğimiz tek şey ucun plan/bütçe ile DURMADIĞI. Aktörün doğru
     geçirildiği bir alttaki kaynak sözleşmesiyle kilitli. */
  const req = mockReq({ user: { role: 'ADMIN', sub: 'op' }, params: { tenantId: TENANT } });
  const res = mockRes();
  await trackSerpRank(req, res);
  assert.equal(res.statusCode, 200);
  assert.equal(res.body.reason, 'no_serpapi_key', 'plan/bütçe değil, yalnız anahtar eksikliği');
});

/* ⚠️ Controller'lar üretene ne geçtiğini birim testle ölçemiyoruz: `trackSerpRank`
   anahtar yokluğunda erken dönüyor, `generateContentDrafts` ise ADMIN yolunda
   GERÇEK `extractSiteContent`e (ağ) girerdi. Bu yüzden zincirin gerçekten bağlı
   olduğu KAYNAKTAN doğrulanıyor; aynı yöntem `test/content-draft-kota.test.js`
   içindeki rota nöbetçisinde de kullanılıyor. */
test('kaynak sözleşmesi: controller\'lar aktör + kota sahipliğini üretene geçiriyor', () => {
  const kaynak = readFileSync(path.join(ROOT, 'controllers', 'insightsController.js'), 'utf8');

  const serpBaslangic = kaynak.indexOf('export async function trackSerpRank');
  assert.ok(serpBaslangic > -1, 'trackSerpRank bulunamadı');
  const serpBloku = kaynak.slice(serpBaslangic, kaynak.indexOf('\nexport ', serpBaslangic + 10));
  assert.match(
    serpBloku,
    /trackTenantSerpRank\(\s*tenantId\s*,\s*\{[^}]*aktor:\s*SERP_AKTORLERI\.MANUEL/,
    'ADMIN ucu `aktor: MANUEL` geçmezse üreten onu OTONOM sanmaz ama plan kapısı da hiç sorulmaz',
  );

  const draftBaslangic = kaynak.indexOf('export async function generateContentDrafts');
  assert.ok(draftBaslangic > -1, 'generateContentDrafts bulunamadı');
  const draftBloku = kaynak.slice(draftBaslangic, kaynak.indexOf('\nexport ', draftBaslangic + 10));
  assert.match(draftBloku, /aktor:\s*req\.user\?\.role/, 'ADMIN muafiyeti JWT rolünden gelmeli');
  assert.match(
    draftBloku,
    /kotaSahibi:\s*req\.usageReservation\?\.id\s*\?\s*KOTA_SAHIPLERI\.CAGIRAN\s*:\s*KOTA_SAHIPLERI\.URETEN/,
    'usageGuard rezerve ettiyse üreten İKİNCİSİNİ açmamalı; etmediyse sahiplik ÜRETENDE kalmalı (fail-closed)',
  );
});

/* ══════════ 4) STATİK NÖBETÇİ: ham çağrı sızmasın ══════════ */

function* jsDosyalari(kok) {
  for (const ad of readdirSync(kok)) {
    const p = path.join(kok, ad);
    if (statSync(p).isDirectory()) yield* jsDosyalari(p);
    else if (p.endsWith('.js')) yield p;
  }
}

/** Yorumları boşlukla doldurur (nöbetçi kendi açıklamasına takılmasın). */
function yorumsuz(kaynak) {
  return kaynak
    .replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '))
    .replace(/(^|\s)\/\/[^\n]*/g, (m) => m.replace(/[^\n]/g, ' '));
}

/* `trackTenantSerpRank`i `aktor` BİLDİRMEDEN çağırmak, plan kapısını atlamak
   demek (bütçe kapısı yine geçerli). Bu yüzden ham çağrı yalnız iki yerde
   serbest: fonksiyonun kendi dosyası ve ADMIN ucunun controller'ı. */
const SERP_IZIN_LISTESI = new Set([
  'services/seo/serpRank.js',
  'controllers/insightsController.js',
  /* ⚠️ Skill kaydı 09-05'te eklendi ve nöbetçi onu HAKLI OLARAK yakaladı.
     İzin listesine alınmasının sebebi çağrının `aktor: SERP_AKTORLERI.MANUEL`
     BİLDİRMESİ; yani kapı atlanmıyor, doğru aktörle geçiliyor. Aşağıdaki ayrı
     test bu bildirimi kilitliyor, yoksa istisna kapıyı gerçekten açardı. */
  'services/skills/seo.js',
]);

test('⚠️⚠️ SKILL KAYDI SERP ÇAĞRISINDA AKTÖR BİLDİRİYOR (istisna boş çek değil)', () => {
  /* İzin listesine bir dosya eklemek, o dosyada kapının atlanabileceği anlamına
     GELMEZ. Bu test istisnanın bedelini ödüyor: çağrı aktörsüzse kırmızı.

     ⚠️⚠️ ÇAĞRI ARTIK ENJEKTE EDİLİYOR (`takipFn = trackTenantSerpRank`) ve bu
        nöbetçi bir tur boyunca YANLIŞ SEBEPLE kırmızı döndü: `trackTenantSerpRank(`
        dizesini arıyordu, oysa artık varsayılan parametre olarak duruyor ve
        parantezsiz. Bu depoda tekrar eden kaynak-arama zayıflığının bir başka
        biçimi: kod doğru, arama yanlış yeri arıyor. Şimdi iki şey birden
        sınanıyor, çünkü ikisi de gerekli:
          1. VARSAYILAN gerçekten `trackTenantSerpRank` (enjeksiyon, kapıyı
             atlatan sahte bir varsayılana dönüşmesin),
          2. ÇAĞRI `aktor` bildiriyor. */
  const kod = yorumsuz(readFileSync(path.join(ROOT, 'services/skills/seo.js'), 'utf8'));

  assert.match(kod, /takipFn\s*=\s*trackTenantSerpRank\b/,
    'skill kaydı SERP çağrısı yapmıyor ya da varsayılanı değişmiş; istisnayı gözden geçir');

  const i = kod.indexOf('takipFn(');
  assert.ok(i > -1, 'enjekte edilen işlev hiç çağrılmıyor');
  const cagri = kod.slice(i, kod.indexOf(')', i) + 1);
  assert.match(cagri, /aktor:\s*SERP_AKTORLERI\.MANUEL/,
    'skill ucu ELLE tetikleniyor; otonom aktör nöbet kotasından yerdi');
});

test('nöbetçi: `trackTenantSerpRank` izin listesi dışında ham çağrılmıyor', () => {
  const bulgular = [];
  for (const kok of ['services', 'controllers', 'workers', 'routes', 'scripts']) {
    for (const dosya of jsDosyalari(path.join(ROOT, kok))) {
      const goreli = path.relative(ROOT, dosya);
      if (SERP_IZIN_LISTESI.has(goreli)) continue;
      const kod = yorumsuz(readFileSync(dosya, 'utf8'));
      if (/\btrackTenantSerpRank\s*\(/.test(kod)) bulgular.push(goreli);
    }
  }
  assert.deepEqual(
    bulgular,
    [],
    'Yeni çağıran `otonomSerpRankTakibi` kullanmalı ya da `aktor: SERP_AKTORLERI.OTONOM` geçmeli:\n'
      + bulgular.join('\n'),
  );
});

test('nöbetçi kendi regex\'ine güveniyor (yorum içindeki çağrı sayılmaz)', () => {
  assert.equal(/\btrackTenantSerpRank\s*\(/.test(yorumsuz('await trackTenantSerpRank(t.id);')), true);
  assert.equal(/\btrackTenantSerpRank\s*\(/.test(yorumsuz('// trackTenantSerpRank(x)')), false);
  assert.equal(/\btrackTenantSerpRank\s*\(/.test(yorumsuz('/* trackTenantSerpRank(x) */')), false);
});

/* ───── VARSAYILAN AKTÖR: fail-CLOSED (unutan çağıran muaf olmasın) ───── */

test('⚠️⚠️ AKTÖR BİLDİRMEYEN çağıran plan kapısına TAKILIYOR (fail-closed)', async () => {
  /* Kapı üretene taşınırken `aktor` varsayılanı önce fail-OPEN bırakılmıştı:
     plan kapısı yalnız kendini `OTONOM` diye bildirene uygulanıyordu. Tek
     gerekçesi, eski davranışı kilitleyen bir testti
     (`test/nobet-ucretli-adim-kapisi.test.js`) ve o test `aktor` GEÇİRMEDEN
     ADMIN yolunu taklit ediyordu. Ölçüm gerekçeyi çürüttü: gerçek ADMIN ucu
     (`insightsController` → `trackSerpRank`) `aktor: MANUEL` BİLDİRİYOR, yani
     fail-closed varsayılan o yolu hiç etkilemiyor.

     ⚠️⚠️ BİR KAPININ VARSAYILANI, ONU YAZMAYI UNUTAN KİŞİYE GÖRE SEÇİLİR.
        Fail-open'da `aktor` geçirmeyi unutan yeni bir çağıran plan kapısından
        SESSİZCE muaf olurdu; hiçbir hata çıkmaz, yalnız ücretli arama akar. */
  const sayac = { arama: 0 };
  const sonuc = await trackTenantSerpRank(TENANT, {
    apiKey: 'test-anahtar',
    requestFn: sahteSerpApi(sayac),
    // aktor BİLEREK geçirilmiyor: unutan çağıranı taklit ediyor.
  });

  assert.equal(sayac.arama, 0, 'aktör bildirmeyen çağıran ücretli arama yaptı');
  assert.equal(sonuc.skipped, true, 'FREE planda kapı kapanmalıydı');
  assert.equal(sonuc.reason, 'plan');
});

test('MANUEL bildiren çağıran (ADMIN ucu) FREE planda da ÖLÇEBİLİYOR', async () => {
  /* Fail-closed varsayılanın korunması gereken ters yönü: operatör muafiyeti
     kaybolmamalı. Değişen tek şey, muafiyetin BİLDİRİLMESİ gerektiği. */
  const sayac = { arama: 0 };
  const sonuc = await trackTenantSerpRank(TENANT, {
    apiKey: 'test-anahtar',
    requestFn: sahteSerpApi(sayac),
    aktor: SERP_AKTORLERI.MANUEL,
  });

  assert.equal(sonuc.skipped, false, 'ADMIN ucu FREE tenant`ta da ölçmeli');
  assert.ok(sayac.arama > 0, 'ücretli arama hiç yapılmamış, muafiyet kaybolmuş');
});
