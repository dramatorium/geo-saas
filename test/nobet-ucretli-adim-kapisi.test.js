/**
 * Haftalık nöbetin SAĞLAYICI PARASI HARCAYAN adımlarının plan kapısı.
 *
 * ⚠️⚠️ BULGU (08-14 dördüncü tur). Önceki iki tur nöbetin iki yolunu kapattı
 *    (autopilot taslak, Boost üretimi) ama nöbetin TAMAMI taranmamıştı.
 *    Enstrümante koşum (gerçek `runWeeklyHeartbeat`, `services/llm/generate.js` +
 *    `services/ssrfGuard.js` + `axios` sayaç stub'larıyla değiştirilerek) FREE
 *    planlı workspace'te tenant başına HAFTADA şunu ölçtü:
 *      1 × LLM generate   ← services/notifications/reportGenerator.js  (kapısız)
 *      2 × SerpApi GET    ← services/seo/serpRank.js (izlenen sorgu başına 1,
 *                           tavan 8; SERP_RANK_WEEKLY='true' iken, ÜCRETLİ)
 *
 * ⚠️⚠️ BU TURDA KAPI ÜRETENİN İÇİNE TAŞINDI. Önceki tur onu çağırana
 *    (`agentHeartbeat.nobetAdimiCalistir`) koymuştu, çünkü üretenler o turda başka
 *    ajanın dosya sahipliğindeydi. Deponun kuralı kapının ÜRETENDE olması: yeni bir
 *    çağıran (ikinci cron, elle tetikleme) onu atlayamasın. Yeni yerler:
 *      `generateWeeklyReport`  → kapı fonksiyonun İÇİNDE, atlarken `{atlandi:true}` döner
 *      `otonomSerpRankTakibi`  → otonom giriş noktası (kapı + env bayrağı)
 *      `trackTenantSerpRank`   → kapı ÜRETENİN İÇİNDE (08-19). Varsayılan
 *                                fail-CLOSED; muafiyet `aktor: MANUEL` ile
 *                                BİLDİRİLEREK alınıyor (ADMIN ucu öyle yapıyor).
 *    Aşağıdaki testler ÜRETENİ çağırıyor, sarmalayıcıyı değil; yani kapı yeniden
 *    çağırana taşınırsa (ya da silinirse) kırmızı verirler.
 */

import { after, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import prisma from '../services/db/prisma.js';
import { NOBET_ADIMLARI, otonomAdimKapisi, pilotMuafiyeti } from '../services/scheduler/nobetKapisi.js';
import { nobetAdimiCalistir } from '../services/scheduler/agentHeartbeat.js';
import { generateWeeklyReport } from '../services/notifications/reportGenerator.js';
import { SERP_AKTORLERI, otonomSerpRankTakibi, trackTenantSerpRank } from '../services/seo/serpRank.js';
import { ATLAMA_KODLARI } from '../services/queue/jobSkip.js';
import { cacheConnection, connection } from '../services/queue/connection.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const WS = 'ws-nobet';
const TENANT = { id: 'tnt-nobet', workspaceId: WS };

beforeEach(() => {
  prisma.__reset();
  prisma.__seed('workspace', [{ id: WS, name: 'Nöbet WS', plan: 'FREE' }]);
  prisma.__seed('tenant', [{
    id: TENANT.id, name: 'Nöbet İşletme', url: 'https://nobet.test', workspaceId: WS, isActive: true,
    trackedQueries: ['rize çiçekçi', 'rize çiçek siparişi'],
  }]);
});

after(() => {
  connection.disconnect();
  cacheConnection.disconnect();
});

/* ────────────────────────────── KAPI BİRİMİ ────────────────────────────── */

test('FREE workspace: ücretli nöbet adımları kapalı ve sessiz durmuyor', async () => {
  for (const adim of Object.values(NOBET_ADIMLARI)) {
    const kapi = await otonomAdimKapisi(TENANT, { adim });
    assert.equal(kapi.izinli, false, adim);
    assert.equal(kapi.kod, ATLAMA_KODLARI.PLAN);
    assert.match(kapi.sebep, /kapsamıyor/);
    // ⚠️ Madde 4: workspace VAR ama plan kapsamıyor → otomatik üretim duruyor.
    assert.equal(kapi.sessizDurus, true, 'durus GÖRÜNÜR olmalı (log/özet)');
  }
});

test('PRO ve AGENCY workspace: adımlar açık (kapı fazla kısmıyor)', async () => {
  for (const plan of ['PRO', 'AGENCY']) {
    await prisma.workspace.update({ where: { id: WS }, data: { plan } });
    const kapi = await otonomAdimKapisi(TENANT, { adim: NOBET_ADIMLARI.HAFTALIK_RAPOR });
    assert.equal(kapi.izinli, true, plan);
    assert.equal(kapi.sessizDurus, false);
    assert.equal(kapi.plan, plan);
  }
});

test('workspace\'siz tenant (pilot/ADMIN) muaf, varsayım tek yerde yazılı', async () => {
  const pilot = { id: 'tnt-pilot', workspaceId: null };
  assert.equal(pilotMuafiyeti(pilot), true);
  assert.equal(pilotMuafiyeti(TENANT), false);
  const kapi = await otonomAdimKapisi(pilot, { adim: NOBET_ADIMLARI.SERP_RANK });
  assert.equal(kapi.izinli, true);
  assert.equal(kapi.muaf, true);
  assert.equal(kapi.sessizDurus, false, 'muaf tenant "durdu" diye raporlanmamalı');
});

test('workspace kaydı silinmişse adım kapalı (fail-closed)', async () => {
  const kapi = await otonomAdimKapisi({ id: 'x', workspaceId: 'ws-yok' }, { adim: NOBET_ADIMLARI.HAFTALIK_RAPOR });
  assert.equal(kapi.izinli, false);
  assert.equal(kapi.sebep, 'workspace bulunamadı');
});

/* ─────────────── ÜRETENİN İÇİ: PARA YANMIYOR MU (yeni yer) ─────────────── */

test('HAFTALIK RAPOR: FREE\'de kapı çağrılıyor, rapor satırı yazılmıyor', async () => {
  const kapiCagrilari = [];
  const sonuc = await generateWeeklyReport(TENANT.id, {
    kapiFn: async (tenant, opts) => {
      kapiCagrilari.push([tenant.id, opts.adim]);
      return otonomAdimKapisi(tenant, opts);
    },
  });

  assert.equal(sonuc.atlandi, true, 'ESKİ KODDA rapor üretiliyordu (kapı çağıranda değil, üretende olmalı)');
  assert.equal(sonuc.kod, ATLAMA_KODLARI.PLAN);
  assert.equal(sonuc.sessizDurus, true);
  assert.equal(sonuc.adim, NOBET_ADIMLARI.HAFTALIK_RAPOR);
  assert.deepEqual(kapiCagrilari, [[TENANT.id, NOBET_ADIMLARI.HAFTALIK_RAPOR]], 'kapı ÜRETENİN içinde çağrılmalı');
  /* Rapor satırı yoksa `generate()` de çağrılmamıştır: LLM çağrısı bu fonksiyonda
     yalnız satır yazılan yolda var ve şablon özet de aynı yazımdan geçiyor. */
  assert.equal(await prisma.weeklyReport.count(), 0, 'şablon özet de YAZILMAMALI');
});

test('HAFTALIK RAPOR: PRO\'da rapor gerçekten üretiliyor (kapı fazla kısmıyor)', async () => {
  await prisma.workspace.update({ where: { id: WS }, data: { plan: 'PRO' } });
  const rapor = await generateWeeklyReport(TENANT.id);
  assert.equal(rapor?.atlandi, undefined, 'PRO atlanmamalı');
  assert.ok(rapor.summaryText, 'LLM yoksa şablon özet yazılır');
  assert.equal(await prisma.weeklyReport.count(), 1);
});

test('SERP RANK: FREE\'de ÜCRETLİ SerpApi çağrısı YAPILMIYOR', async () => {
  let serpApiCagrisi = 0;
  const requestFn = async () => { serpApiCagrisi += 1; return { organic_results: [] }; };
  const sonuc = await otonomSerpRankTakibi(TENANT.id, {
    bayrak: 'true', apiKey: 'test-anahtar', requestFn,
  });
  assert.equal(serpApiCagrisi, 0, 'ESKİ KODDA sorgu başına 1 ÜCRETLİ arama yapılıyordu');
  assert.equal(sonuc.skipped, true);
  assert.equal(sonuc.reason, 'plan');
  assert.equal(sonuc.atlandi, true);
  assert.equal(sonuc.kod, ATLAMA_KODLARI.PLAN);
  assert.equal(await prisma.serpRankCheck.count(), 0);
});

test('SERP RANK: PRO\'da ölçüm yapılıyor ve satır yazılıyor', async () => {
  await prisma.workspace.update({ where: { id: WS }, data: { plan: 'PRO' } });
  let serpApiCagrisi = 0;
  const requestFn = async () => {
    serpApiCagrisi += 1;
    return { organic_results: [{ position: 3, link: 'https://nobet.test/' }] };
  };
  const sonuc = await otonomSerpRankTakibi(TENANT.id, {
    bayrak: 'true', apiKey: 'test-anahtar', requestFn,
  });
  assert.equal(sonuc.skipped, false);
  assert.equal(serpApiCagrisi, 2, 'izlenen iki sorgu = iki arama');
  assert.equal(await prisma.serpRankCheck.count(), 1);
});

test('SERP RANK: env bayrağı kapalıyken PRO\'da bile çağrı yok (üretende, çağıranda değil)', async () => {
  await prisma.workspace.update({ where: { id: WS }, data: { plan: 'PRO' } });
  let serpApiCagrisi = 0;
  // Bayrak verilmiyor → VARSAYILAN gerçek ayar (test ortamında 'false').
  const sonuc = await otonomSerpRankTakibi(TENANT.id, {
    apiKey: 'test-anahtar',
    requestFn: async () => { serpApiCagrisi += 1; return { organic_results: [] }; },
  });
  assert.equal(serpApiCagrisi, 0);
  assert.equal(sonuc.reason, 'serp_rank_weekly_off');
  assert.equal(sonuc.atlandi, undefined, 'operatör ayarı nöbet özetine "plan durdu" diye yazılmamalı');
});

test('ADMIN yolu KIRILMADI: MANUEL bildiren çağıran plan kapısına takılmıyor', async () => {
  /* `POST /insights/:tid/serp-rank/track` `checkRole(['ADMIN'])` arkasında ve
     operatör bilerek harcıyor: FREE tenant'ta da ölçebilmeli.

     ⚠️⚠️ BU TEST 2026-08-19'da YENİDEN YAZILDI ve eski adı ("plan kapısı
        UYGULAMIYOR") bir güvenlik açığını kilitliyordu. Kapı üretene taşınırken
        `aktor` varsayılanı fail-OPEN bırakılmıştı ve tek gerekçesi buradaki
        eski çağrıydı: test `aktor` GEÇİRMEDEN ADMIN yolunu taklit ediyordu,
        oysa gerçek ADMIN ucu (`insightsController` → `trackSerpRank`)
        `aktor: MANUEL` BİLDİRİYOR. Yani test, üretimde var olmayan bir çağrıyı
        korumak için varsayılanı açık tutturuyordu ve `aktor` geçirmeyi UNUTAN
        yeni bir çağıran plan kapısından sessizce muaf oluyordu.
     ⚠️ Korunan ÜRÜN KURALI değişmedi: operatör FREE tenant'ta da elle
        ölçebiliyor. Değişen tek şey, muafiyetin artık BİLDİRİLMESİ gerektiği. */
  let serpApiCagrisi = 0;
  const sonuc = await trackTenantSerpRank(TENANT.id, {
    aktor: SERP_AKTORLERI.MANUEL,
    apiKey: 'test-anahtar',
    requestFn: async () => {
      serpApiCagrisi += 1;
      return { organic_results: [{ position: 1, link: 'https://nobet.test/' }] };
    },
  });
  assert.equal(sonuc.skipped, false, 'ADMIN ucu FREE workspace\'te de ölçmeli');
  assert.equal(serpApiCagrisi, 2);
  assert.equal(await prisma.serpRankCheck.count(), 1);
});

/* ─────────── NÖBET SARMALAYICISI: ATLAMAYI TOPLUYOR MU, DÜŞÜYOR MU ─────────── */

function toplayici() {
  const kayitlar = [];
  return { ekle: (...args) => kayitlar.push(args), kayitlar };
}

test('FREE: üretenin atlama raporu nöbet özetine yazılıyor', async () => {
  const atlamalar = toplayici();
  const sonuc = await nobetAdimiCalistir(TENANT, {
    adim: NOBET_ADIMLARI.HAFTALIK_RAPOR,
    calistir: (t) => generateWeeklyReport(t.id),
    atlamalar,
  });

  assert.equal(sonuc.calisti, false);
  assert.equal(atlamalar.kayitlar.length, 1);
  const [tenantId, adim, kod, sebep, kapi] = atlamalar.kayitlar[0];
  assert.equal(tenantId, TENANT.id);
  assert.equal(adim, NOBET_ADIMLARI.HAFTALIK_RAPOR);
  assert.equal(kod, ATLAMA_KODLARI.PLAN);
  assert.match(sebep, /kapsamıyor/);
  assert.equal(kapi.sessizDurus, true, 'WARN listesine girmesi buna bağlı');
});

test('PRO: adım çalışır ve atlama yazılmaz', async () => {
  await prisma.workspace.update({ where: { id: WS }, data: { plan: 'PRO' } });
  const atlamalar = toplayici();
  const sonuc = await nobetAdimiCalistir(TENANT, {
    adim: NOBET_ADIMLARI.HAFTALIK_RAPOR,
    calistir: (t) => generateWeeklyReport(t.id),
    atlamalar,
  });
  assert.equal(sonuc.calisti, true);
  assert.equal(atlamalar.kayitlar.length, 0);
  assert.equal(await prisma.weeklyReport.count(), 1);
});

/* Adım patlarsa nöbet DÜŞMEMELİ: tur içinde 25 tenant dolaşılıyor, tek tenant'ın
   sağlayıcı hatası kalan 24'ün raporunu iptal edemez. */
test('adım fırlatırsa nöbet devam eder (hata yutulur)', async () => {
  const atlamalar = toplayici();
  const sonuc = await nobetAdimiCalistir(TENANT, {
    adim: NOBET_ADIMLARI.HAFTALIK_RAPOR,
    calistir: async () => { throw new Error('sağlayıcı 500'); },
    atlamalar,
  });
  assert.equal(sonuc.calisti, true, 'hata atlama değildir; özete plan durusu yazılmamalı');
  assert.equal(atlamalar.kayitlar.length, 0);
});

/* ─────────────────── STATİK NÖBETÇİ: KAPISIZ ÇAĞRI YASAK ─────────────────── */

function* jsDosyalari(dir) {
  let girisler;
  try { girisler = readdirSync(dir); } catch { return; }
  for (const ad of girisler) {
    const p = path.join(dir, ad);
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

test('nöbetçi: otonom katman ham `trackTenantSerpRank` çağırmıyor', () => {
  /* Kapı üretende ama `trackTenantSerpRank` ADMIN için kapısız kalmak zorunda.
     Zayıf nokta tam olarak burası: yeni bir cron ham fonksiyonu çağırırsa ücretli
     çağrı plan kapısız çıkar. Statik nöbetçi o dosyaları kolluyor. */
  const bulgular = [];
  for (const dosya of jsDosyalari(path.join(ROOT, 'services', 'scheduler'))) {
    const kod = yorumsuz(readFileSync(dosya, 'utf8'));
    if (/\btrackTenantSerpRank\s*\(/.test(kod)) bulgular.push(path.relative(ROOT, dosya));
  }
  assert.deepEqual(
    bulgular, [],
    'Otonom katman `otonomSerpRankTakibi` kullanmalı (plan kapısı + env bayrağı onun içinde):\n'
    + bulgular.join('\n'),
  );
});

test('nöbetçi gerçekten arıyor (mutasyon sınaması)', () => {
  const ornek = 'await trackTenantSerpRank(t.id);';
  assert.equal(/\btrackTenantSerpRank\s*\(/.test(yorumsuz(ornek)), true);
  // Yorum içindeki aynı metin YAKALANMAMALI.
  assert.equal(/\btrackTenantSerpRank\s*\(/.test(yorumsuz('// trackTenantSerpRank(x)')), false);
  assert.equal(/\btrackTenantSerpRank\s*\(/.test(yorumsuz('/* trackTenantSerpRank(x) */')), false);
});
