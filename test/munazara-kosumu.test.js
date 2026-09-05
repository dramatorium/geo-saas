/**
 * MÜNAZARA KOŞUMU nöbetçileri (Faz 9 · katalog T + R'nin bağlanması).
 *
 * ⚠️⚠️ ASIL İDDİA: MÜNAZARA ARTIK GERÇEKTEN ÇAĞRILIYOR. `munazaraYurut` ve
 *    `kitleElestirmeni` yazılmıştı ama kod tabanında HİÇBİR ÇAĞIRANI YOKTU.
 *    Bu depoda üç kez yakalanan sınıf: "kod pakette var" ≠ "kod çağrılıyor".
 *
 * ⚠️⚠️ İKİNCİ AJANLAR-ARASI KUYRUK AÇILMADI. Münazara bir `AGENT_RUN` işi;
 *    bütçe tavanı, durdurma anahtarı, maliyet kaydı ve zaman aşımı oradan
 *    bedava geliyor.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { revizyonMunazarasi, birlesikElestirmen } from '../services/agents/munazaraKosumu.js';
import { SONUCLAR } from '../services/agents/munazara.js';
import { BAYRAKLAR } from '../services/ozellikBayragi.js';
import { AJANLAR } from '../services/agents/manifest.js';
import { ISLER, calistirilabilir } from '../services/agents/isler.js';
import prisma from '../services/db/prisma.js';

const KOK = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const T = 't1';

async function kur() {
  prisma.__reset();
  await prisma.tenant.create({ data: { id: T, name: 'X', url: 'https://x.com', industryKeywords: [] } });
  await prisma.contentDocument.create({ data: { id: 'd1', tenantId: T, canonicalUrl: 'https://x.com/a', canonicalUrlKey: 'x.com/a' } });
  await prisma.contentRevision.create({
    data: {
      id: 'r1', tenantId: T, documentId: 'd1', revisionNumber: 1,
      seo: { title: 'Başlık', metaDescription: 'Açıklama' }, bodyHtml: '<p>Metin</p>',
      contentHash: 'h1', state: 'REVIEW_REQUIRED', validationState: 'PASSED',
    },
  });
}

/**
 * ⚠️ BAYRAK ENJEKTE EDİLİYOR, `process.env` DEĞİŞTİRİLMİYOR.
 *    İlk yazımda env değiştirdim ve dört test kırmızı kaldı: `config/env.js`
 *    açılışta BİR KEZ okuyup donduruyor, yani sonradan yapılan değişiklik hiçbir
 *    şeyi etkilemiyor. Bu depoda zaten bağımlılık enjeksiyonu deseni var.
 */
const ACIK = () => true;
const KAPALI = () => false;

/* ───────────────── gerçekten çağrılıyor ───────────────── */

test('⚠️⚠️ MÜNAZARA BİR AJAN İŞİ OLARAK KAYITLI VE ÇALIŞTIRILABİLİR', () => {
  assert.ok(AJANLAR['icerik-munazarasi'], 'manifest yok');
  assert.equal(calistirilabilir('icerik-munazarasi'), true, 'manifest var ama işi yok (çağrılamaz)');
  assert.equal(typeof ISLER['icerik-munazarasi'], 'function');
});

test('⚠️⚠️ `munazaraYurut` GERÇEKTEN ÇAĞRILIYOR (tanımlı olmak yetmez)', () => {
  const cagiranlar = [];
  const tara = (dizin) => {
    for (const f of readdirSync(path.join(KOK, dizin), { withFileTypes: true })) {
      if (f.isDirectory()) { tara(path.join(dizin, f.name)); continue; }
      if (!f.name.endsWith('.js') || f.name === 'munazara.js') continue;
      const kod = readFileSync(path.join(KOK, dizin, f.name), 'utf8');
      if (/munazaraYurut\s*\(/.test(kod)) cagiranlar.push(path.join(dizin, f.name));
    }
  };
  tara('services');
  assert.ok(cagiranlar.length, 'münazara hiçbir yerden çağrılmıyor (ölü kod)');
});

test('⚠️⚠️ SENTETİK KİTLE DE GERÇEKTEN BAĞLI', () => {
  const kod = readFileSync(path.join(KOK, 'services/agents/munazaraKosumu.js'), 'utf8');
  assert.match(kod, /kitleElestirmeni/, 'sentetik kitle münazaraya bağlanmamış');
});

test('⚠️⚠️ İKİNCİ AJANLAR-ARASI KUYRUK AÇILMADI', () => {
  /* Ayrı bir kanal, aynı işi yapan ikinci sistem olurdu; münazaranın kendisi
     zaten bir AGENT_RUN işi. */
  const kuyruk = readFileSync(path.join(KOK, 'services/queue/index.js'), 'utf8');
  for (const yasak of ['AGENT_MESSAGE', 'MUNAZARA_QUEUE', 'agent-message-queue', 'debate-queue']) {
    assert.ok(!kuyruk.includes(yasak), `ikinci ajanlar-arası kuyruk açılmış: ${yasak}`);
  }
  assert.match(kuyruk, /AGENT_RUN: 'agent-run-queue'/, 'mevcut ajan kuyruğu kaybolmuş');
});

/* ───────────────── bayrak kapısı ───────────────── */

test('⚠️⚠️ BAYRAK KAPALIYKEN HİÇ ÇALIŞMIYOR ve SESSİZ DEĞİL', async () => {
  /* Sessizce "temiz" yazmak, yapılmamış bir incelemeyi yapılmış göstermek
     olurdu; kullanıcı o rapora bakıp onaylardı. */
  await kur();
  const r = await revizyonMunazarasi({
    tenantId: T, revisionId: 'r1', workspaceId: 'w1',
    kirmiziFn: async () => { throw new Error('çağrılmamalıydı'); },
    bayrakFn: KAPALI,
  });
  assert.equal(r.calisti, false);
  assert.equal(r.sebep, 'BAYRAK_KAPALI');
  assert.equal(r.rapor, null, 'çalışmayan inceleme rapor yazdı');

  const rev = await prisma.contentRevision.findFirst({ where: { id: 'r1' } });
  assert.equal(rev.munazaraRaporu, null, 'kapalı bayrakta rapor kaydedildi');
});

test('bayrak açıkken çalışıyor ve raporu KAYDEDİYOR', async () => {
  await kur();
  const r = await revizyonMunazarasi({
    tenantId: T, revisionId: 'r1', workspaceId: 'w1',
    dogrulaFn: async () => ({ passed: true, issues: [] }),
    kirmiziFn: async () => ({ supheler: [{ baslik: 'Doğrulanamaz iddia' }] }),
    bayrakFn: ACIK,
  });
  assert.equal(r.calisti, true);
  assert.equal(r.rapor.sonuc, SONUCLAR.COZULMEDI);

  const rev = await prisma.contentRevision.findFirst({ where: { id: 'r1' } });
  assert.equal(rev.munazaraRaporu.sonuc, SONUCLAR.COZULMEDI, 'rapor revizyona yazılmadı');
  assert.equal(rev.munazaraRaporu.supheler.length, 1);
});

/* ───────────────── birleşik eleştirmen ───────────────── */

test('⚠️⚠️ BİR ELEŞTİRMENİN SESSİZLİĞİ DİĞERİNİN BULGUSUNU SİLMİYOR', async () => {
  const elestir = birlesikElestirmen({
    kirmiziFn: async () => ({ supheler: [{ baslik: 'Kırmızı takım bulgusu' }] }),
    kitleFn: async () => ({ supheler: [], olculemeyenPersona: 0 }),
  });
  const r = await elestir({ metin: 'x' });
  assert.equal(r.supheler.length, 1, 'sessiz eleştirmen diğerinin bulgusunu sildi');
});

test('şüpheler İKİ ELEŞTİRMENDEN de birleşiyor', async () => {
  const elestir = birlesikElestirmen({
    kirmiziFn: async () => ({ supheler: [{ baslik: 'A' }] }),
    kitleFn: async () => ({ supheler: [{ baslik: 'B' }], olculemeyenPersona: 0 }),
  });
  assert.equal((await elestir({ metin: 'x' })).supheler.length, 2);
});

test('⚠️⚠️ HİÇ ELEŞTİRMEN ÇALIŞMAZSA BOŞ LİSTE DÖNMÜYOR, FIRLATIYOR', async () => {
  /* Boş liste üst katmanda "temiz" diye okunurdu; gerçek "ölçemedik" ve o
     durum insana gitmeli. */
  const elestir = birlesikElestirmen({
    kirmiziFn: async () => { throw new Error('model kapalı'); },
    kitleFn: async () => { throw new Error('model kapalı'); },
  });
  await assert.rejects(() => elestir({ metin: 'x' }), /hiçbir eleştirmen çalışmadı/);
});

test('⚠️ hepsi düşerse münazara OLCULEMEDI diyor ve insana gidiyor', async () => {
  await kur();
  const r = await revizyonMunazarasi({
    tenantId: T, revisionId: 'r1', workspaceId: 'w1',
    dogrulaFn: async () => ({ passed: true, issues: [] }),
    kirmiziFn: async () => { throw new Error('kapalı'); },
    bayrakFn: ACIK,
  });
  assert.equal(r.rapor.sonuc, SONUCLAR.OLCULEMEDI);
  assert.equal(r.rapor.insanaGitmeli, true);
});

test('⚠️⚠️ DETERMİNİSTİK RET MÜNAZARAYI KAPATIYOR (eleştirmen çağrılmıyor)', async () => {
  /* Doğrulayıcının zaten reddettiği bir metin için LLM çağırmak para yakmaktan
     başka bir şey değil. */
  await kur();
  let elestirmenCagrildi = false;
  const r = await revizyonMunazarasi({
    tenantId: T, revisionId: 'r1', workspaceId: 'w1',
    dogrulaFn: async () => ({ passed: false, issues: [{ code: 'BRAND_PHONE_MISMATCH' }] }),
    kirmiziFn: async () => { elestirmenCagrildi = true; return { supheler: [] }; },
    bayrakFn: ACIK,
  });
  assert.equal(elestirmenCagrildi, false, 'deterministik ret sonrası LLM çağrıldı (para yandı)');
  assert.equal(r.rapor.sonuc, SONUCLAR.DETERMINISTIK_RET);
});

/* ───────────────── kapsam ───────────────── */

test('⚠️⚠️ BAŞKA KİRACININ REVİZYONU İNCELENEMİYOR', async () => {
  /* ⚠️ BU TESTİ MUTASYON ZORLADI: ilk yazımda yalnız "fırlatıyor mu" diye
     bakıyordu ve kapsam süzgecini silen sürüm YİNE fırlatıyordu — çünkü
     `dogrulaFn` verilmediğinde alt katman (`validateRevision`) kendi kapsam
     denetimiyle düşüyordu. Yani test doğru sonucu YANLIŞ SEBEPLE görüyordu.
     Artık `dogrulaFn` enjekte ediliyor (alt katman devre dışı) ve ayrıca
     BAŞKA KİRACININ revizyonuna rapor YAZILMADIĞI doğrulanıyor. */
  await kur();
  await prisma.tenant.create({ data: { id: 't2', name: 'Y', url: 'https://y.com', industryKeywords: [] } });
  let elestirmenCagrildi = false;

  await assert.rejects(
    () => revizyonMunazarasi({
      tenantId: 't2', revisionId: 'r1', workspaceId: 'w1', bayrakFn: ACIK,
      dogrulaFn: async () => ({ passed: true, issues: [] }),
      kirmiziFn: async () => { elestirmenCagrildi = true; return { supheler: [] }; },
    }),
    /Revizyon bulunamadı/
  );

  assert.equal(elestirmenCagrildi, false, 'başka kiracının içeriği modele gönderildi');
  const rev = await prisma.contentRevision.findFirst({ where: { id: 'r1' } });
  assert.equal(rev.munazaraRaporu, null, 'başka kiracının revizyonuna rapor yazıldı');
});

test('⚠️ rapor `validationReport`a değil `munazaraRaporu`na yazılıyor', async () => {
  await kur();
  await revizyonMunazarasi({
    tenantId: T, revisionId: 'r1', workspaceId: 'w1',
    dogrulaFn: async () => ({ passed: true, issues: [] }),
    kirmiziFn: async () => ({ supheler: [] }),
    bayrakFn: ACIK,
  });
  const rev = await prisma.contentRevision.findFirst({ where: { id: 'r1' } });
  assert.ok(rev.munazaraRaporu, 'münazara raporu yazılmadı');
  assert.equal(rev.validationReport, null, '"model sezdi" ile "makine ölçtü" aynı kolona yazıldı');
});

test('⚠️ manifest çıktı şeması gerçek çıktıyla uyuşuyor', async () => {
  const { semaDogrula } = await import('../services/agents/sema.js');
  const m = AJANLAR['icerik-munazarasi'];
  for (const cikti of [
    { calisti: false, sebep: 'BAYRAK_KAPALI' },
    { calisti: true, sonuc: 'COZULMEDI', supheSayisi: 2 },
    { calisti: true, sonuc: 'TEMIZ', supheSayisi: 0 },
  ]) {
    const r = semaDogrula(m.ciktiSemasi, cikti);
    assert.equal(r.gecerli, true, `çıktı şemadan düştü: ${JSON.stringify(cikti)} -> ${r.hatalar.join('; ')}`);
  }
});
