/**
 * İÇERİK TAKVİMİ + ZAMANLANMIŞ İŞ nöbetçileri (Faz 3).
 *
 * ⚠️⚠️ ÜÇ ASIL İDDİA:
 *    1. ZAMANLANMIŞ İŞ GERÇEKTEN KOŞUYOR. `planlananAn` yazılıyordu, panelde
 *       gösteriliyordu ve erken koşum engelleniyordu; ama saati geldiğinde işi
 *       kuyruğa alan HİÇBİR ŞEY YOKTU. "Zamanla" düğmesi işi süresiz bekletiyordu.
 *    2. TAKVİM YENİ BİR DOĞRULUK KAYNAĞI DEĞİL. Dördüncü bir tablo, aynı
 *       gerçeğin dördüncü kaydı olurdu ve senkron kalması imkânsızdı.
 *    3. "TESLİM EDİLDİ" İLE "CANLI DOĞRULANDI" AYRI. Görev tanımının değişmez
 *       cümlesi; tek renge boyamak olmayan bir kesinlik verirdi.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { zamanlananlariKuyrukla, TUR_TAVANI } from '../services/scheduler/zamanlanmisIsler.js';
import { icerikTakvimi, TAKVIM_DURUMLARI } from '../services/content/takvim.js';
import prisma from '../services/db/prisma.js';

const KOK = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const T = 't1';

async function kur() {
  prisma.__reset();
  await prisma.workspace.create({ data: { id: 'w1', name: 'T' } });
  await prisma.tenant.create({ data: { id: T, workspaceId: 'w1', name: 'X', url: 'https://x.com', industryKeywords: [] } });
}

async function onay({ planlananAn, durum = 'ONAYLANDI', ajanAdi = 'sss-tazeleme', kullanildiAn = null, sonKullanma = null }) {
  return prisma.ajanOnayi.create({
    data: {
      ajanAdi, ajanSurumu: 1, tenantId: T, workspaceId: 'w1',
      ozet: 'test işi', durum, planlananAn, kullanildiAn,
      sonKullanma: sonKullanma || new Date(Date.now() + 7 * 24 * 3600 * 1000),
    },
  });
}

/* ───────────────── zamanlanmış iş gerçekten koşuyor ───────────────── */

test('⚠️⚠️ SAATİ GELMİŞ İŞ KUYRUĞA ALINIYOR', async () => {
  await kur();
  await onay({ planlananAn: new Date(Date.now() - 60000) });
  const gonderilen = [];
  const r = await zamanlananlariKuyrukla({ enqueueFn: async (v) => { gonderilen.push(v); return { id: 'j1' }; } });
  assert.equal(r.kuyruklanan, 1, 'saati gelmiş iş kuyruğa alınmadı (zamanla düğmesi çalışmıyor)');
  assert.equal(gonderilen[0].tenantId, T);
  assert.equal(gonderilen[0].workspaceId, 'w1');
  assert.ok(gonderilen[0].onayId, 'onay kimliği taşınmıyor; koşum kapısı onayı bulamaz');
});

test('⚠️ SAATİ GELMEMİŞ iş kuyruğa alınmıyor', async () => {
  await kur();
  await onay({ planlananAn: new Date(Date.now() + 3600 * 1000) });
  const r = await zamanlananlariKuyrukla({ enqueueFn: async () => ({ id: 'j' }) });
  assert.equal(r.kuyruklanan, 0, 'erken iş kuyruğa alındı');
});

test('⚠️⚠️ TÜKETİLMİŞ ONAY YENİDEN KUYRUKLANMIYOR', async () => {
  /* Onay tek kullanımlık; yeniden kuyruklamak çift koşum ve çift harcama olurdu. */
  await kur();
  await onay({ planlananAn: new Date(Date.now() - 60000), kullanildiAn: new Date() });
  const r = await zamanlananlariKuyrukla({ enqueueFn: async () => ({ id: 'j' }) });
  assert.equal(r.kuyruklanan, 0, 'kullanılmış onay yeniden kuyruğa alındı');
});

test('⚠️⚠️ SÜRESİ DOLMUŞ ONAY KUYRUĞA ALINMIYOR (sahte FAILED üretmesin)', async () => {
  /* Alınsaydı koşum kapısı zaten reddederdi, ama her turda bir FAILED koşum
     kaydı üretilir ve gerçek arızalar arasında kaybolurdu. */
  await kur();
  await onay({ planlananAn: new Date(Date.now() - 7200 * 1000), sonKullanma: new Date(Date.now() - 60000) });
  const r = await zamanlananlariKuyrukla({ enqueueFn: async () => ({ id: 'j' }) });
  assert.equal(r.kuyruklanan, 0, 'süresi dolmuş onay kuyruğa alındı');
});

test('⚠️ ONAYLANMAMIŞ iş kuyruğa alınmıyor', async () => {
  await kur();
  await onay({ planlananAn: new Date(Date.now() - 60000), durum: 'BEKLIYOR' });
  await onay({ planlananAn: new Date(Date.now() - 60000), durum: 'REDDEDILDI' });
  const r = await zamanlananlariKuyrukla({ enqueueFn: async () => ({ id: 'j' }) });
  assert.equal(r.kuyruklanan, 0, 'onaysız ya da reddedilmiş iş koştu');
});

test('⚠️ UYGULAMASI OLMAYAN AJAN kuyruğa alınmıyor (her turda başarısız iş üretmesin)', async () => {
  await kur();
  await onay({ planlananAn: new Date(Date.now() - 60000), ajanAdi: 'icerik-yayini' });
  const r = await zamanlananlariKuyrukla({ enqueueFn: async () => ({ id: 'j' }) });
  assert.equal(r.kuyruklanan, 0);
  assert.equal(r.atlanan, 1, 'atlanan iş sayılmadı, sebebi görünmez oldu');
});

test('bir işin kuyruklanamaması diğerlerini düşürmüyor', async () => {
  await kur();
  for (let i = 0; i < 3; i += 1) await onay({ planlananAn: new Date(Date.now() - (i + 1) * 60000) });
  let n = 0;
  const r = await zamanlananlariKuyrukla({
    enqueueFn: async () => { n += 1; if (n === 2) throw new Error('kuyruk düştü'); return { id: `j${n}` }; },
  });
  assert.equal(r.kuyruklanan, 2);
  assert.equal(r.hata, 1);
});

test('tur tavanı uygulanıyor', async () => {
  await kur();
  for (let i = 0; i < TUR_TAVANI + 5; i += 1) await onay({ planlananAn: new Date(Date.now() - (i + 1) * 1000) });
  const r = await zamanlananlariKuyrukla({ enqueueFn: async () => ({ id: 'j' }) });
  assert.equal(r.kuyruklanan, TUR_TAVANI);
});

test('⚠️⚠️ NÖBETE GERÇEKTEN BAĞLI (tanımlı olmak yetmez)', () => {
  /* Bu depoda daha önce iki kez yaşandı: kod pakette duruyor ama hiçbir yerden
     çağrılmıyor. Zamanlayıcı bağlanmazsa "zamanla" hâlâ çalışmaz. */
  const src = readFileSync(path.join(KOK, 'services/scheduler/studioNobet.js'), 'utf8');
  const kod = src.replace(/\/\*[\s\S]*?\*\//g, '');
  assert.match(kod, /zamanlananlariKuyrukla\(/, 'zamanlanmış iş turu nöbette çağrılmıyor');
  assert.match(kod, /runStudioHeartbeat/, 'nöbet fonksiyonu bulunamadı');
});

test('⚠️ zamanlanmış iş turu düşerse diğer nöbet adımları etkilenmiyor', async () => {
  const { runStudioHeartbeat } = await import('../services/scheduler/studioNobet.js');
  prisma.__reset();
  const r = await runStudioHeartbeat({});
  assert.ok(r.impact, 'etki turu yok');
  assert.ok(r.maintenance, 'bakım turu yok');
  assert.ok(r.zamanlanmis, 'zamanlanmış iş turu nöbet sonucunda yok');
});

/* ───────────────── takvim ───────────────── */

test('⚠️⚠️ "TESLİM EDİLDİ" İLE "CANLI DOĞRULANDI" AYRI GÖSTERİLİYOR', async () => {
  await kur();
  await prisma.contentDocument.create({ data: { id: 'd1', tenantId: T, canonicalUrl: 'https://x.com/a', canonicalUrlKey: 'x.com/a' } });
  await prisma.contentRevision.create({ data: { id: 'r1', tenantId: T, documentId: 'd1', revisionNumber: 1, seo: {}, contentHash: 'h' } });
  await prisma.deploymentTarget.create({ data: { id: 'tg1', tenantId: T, connectorType: 'MANUAL', label: 'el', capabilities: {} } });
  await prisma.contentDeployment.create({ data: { id: 'p1', tenantId: T, revisionId: 'r1', targetId: 'tg1', state: 'DELIVERED', deliveredAt: new Date() } });
  await prisma.contentDeployment.create({ data: { id: 'p2', tenantId: T, revisionId: 'r1', targetId: 'tg1', state: 'VERIFIED', deliveredAt: new Date() } });

  const tk = await icerikTakvimi({ tenantId: T });
  const durumlar = tk.gunler.flatMap((g) => g.ogeler).map((o) => o.durum);
  assert.ok(durumlar.includes(TAKVIM_DURUMLARI.TESLIM_EDILDI), 'teslim edilen yayın yok');
  assert.ok(durumlar.includes(TAKVIM_DURUMLARI.CANLI_DOGRULANDI), 'doğrulanan yayın teslimle aynı gösteriliyor');
  assert.equal(tk.ozet.teslimEdilen, 1);
  assert.equal(tk.ozet.canliDogrulanan, 1);
});

test('⚠️⚠️ TARİHİ OLMAYAN İŞE TARİH UYDURULMUYOR', async () => {
  /* Onaylanmış ama saati verilmemiş bir taslağa "yarın yayınlanır" demek söz
     vermek olurdu. Ayrı listede duruyor, gizlenmiyor. */
  await kur();
  await prisma.contentDraft.create({
    data: { tenantId: T, status: 'APPROVED', targetQuery: 'q', title: 'Başlık', h2: 'h', shortAnswer: 'a', faqItems: [], contentHtml: '<p>x</p>' },
  });
  const tk = await icerikTakvimi({ tenantId: T });
  assert.equal(tk.gunler.length, 0, 'tarihsiz taslağa gün atandı');
  assert.equal(tk.tarihsiz.length, 1, 'tarihsiz iş gizlendi');
  assert.equal(tk.tarihsiz[0].durum, TAKVIM_DURUMLARI.ONAYLI);
  assert.equal(tk.tarihsiz[0].tarih, null);
});

test('zamanlanmış onay takvimde gününde görünüyor', async () => {
  await kur();
  await onay({ planlananAn: new Date('2026-10-15T09:00:00Z') });
  const tk = await icerikTakvimi({ tenantId: T });
  assert.equal(tk.gunler.length, 1);
  assert.equal(tk.gunler[0].gun, '2026-10-15');
  assert.equal(tk.gunler[0].ogeler[0].durum, TAKVIM_DURUMLARI.ZAMANLANDI);
});

test('⚠️⚠️ TAKVİM TABLOSU AÇILMADI (okuma modeli)', () => {
  const sema = readFileSync(path.join(KOK, 'prisma/schema.prisma'), 'utf8');
  for (const yasak of ['model ContentCalendar', 'model IcerikTakvimi', 'model ContentSchedule']) {
    assert.ok(!sema.includes(yasak), `dördüncü doğruluk kaynağı açılmış: ${yasak}`);
  }
  const src = readFileSync(path.join(KOK, 'services/content/takvim.js'), 'utf8');
  for (const kaynak of ['contentDraft.findMany', 'ajanOnayi.findMany', 'contentDeployment.findMany']) {
    assert.ok(src.includes(kaynak), `takvim ${kaynak} kaydını okumuyor`);
  }
});

test('⚠️⚠️ BAŞKA KİRACININ İÇERİĞİ TAKVİME GİRMİYOR', async () => {
  await kur();
  await prisma.tenant.create({ data: { id: 't2', workspaceId: 'w1', name: 'Y', url: 'https://y.com', industryKeywords: [] } });
  await prisma.contentDraft.create({
    data: { tenantId: 't2', status: 'DRAFT', targetQuery: 'q', title: 'Baskasinin', h2: 'h', shortAnswer: 'a', faqItems: [], contentHtml: '<p>x</p>' },
  });
  const tk = await icerikTakvimi({ tenantId: T });
  assert.equal(tk.ozet.toplam, 0, 'çapraz kiracı içeriği takvime sızdı');
});

test('kapsamsız çağrı fırlatıyor', async () => {
  await assert.rejects(() => icerikTakvimi({}), /tenantId zorunlu/);
});
