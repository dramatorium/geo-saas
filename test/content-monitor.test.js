import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import prisma from '../services/db/prisma.js';
import {
  buildSiteContentState,
  diffSiteContent,
  monitorTenantContent,
  saveTenantContentState,
} from '../services/boost/contentMonitor.js';

const TENANT_ID = 'tenant-content-monitor';
const FIRST_SCAN = new Date('2026-06-09T10:00:00Z');
const SECOND_SCAN = new Date('2026-06-16T10:00:00Z');
// Plan kapalıyken haftalık nöbetin AYNI değişikliği yeniden görmesi için.
const THIRD_SCAN = new Date('2026-06-23T10:00:00Z');
const FOURTH_SCAN = new Date('2026-06-30T10:00:00Z');

function content(documents, sitemapUrls = ['https://example.com/sitemap.xml']) {
  return {
    title: documents[0]?.title || '',
    description: '',
    text: documents.map((document) => document.text).join('\n'),
    pages: documents.map((document) => document.url),
    sitemapUrls,
    documents,
  };
}

const initialContent = content([
  { url: 'https://example.com/', title: 'Ana Sayfa', description: '', text: 'Danışmanlık hizmetleri sunuyoruz.' },
  { url: 'https://example.com/hizmetler', title: 'Hizmetler', description: '', text: 'Strateji danışmanlığı.' },
]);

beforeEach(() => {
  prisma.__reset();
  /* ⚠️ Workspace satırı 08-14 üçüncü turda ZORUNLU oldu: içerik değişikliği artık
     Boost'u kuyruğa almadan önce plana bakıyor (`boostPlanKapisi`) ve workspace
     kaydı bulunamayan tenant en kısıtlı davranışı alıyor (`getTenantPlanAccess`
     ile aynı yön: sessizce PRO davranmak satılmamış özelliği açardı). PRO
     seçildi çünkü bu dosyanın konusu hash/diff mantığı, plan değil; plan kapısının
     kendisi `test/boost-uretim-kotasi.test.js`te ölçülüyor. */
  prisma.__seed('workspace', [{ id: 'ws-content', name: 'Content Monitor WS', plan: 'PRO' }]);
  prisma.__seed('tenant', [{
    id: TENANT_ID,
    name: 'Content Monitor',
    url: 'https://example.com',
    workspaceId: 'ws-content',
    industryKeywords: ['danışmanlık'],
    siteContentHash: null,
    siteContentState: null,
    siteContentScannedAt: null,
    siteContentChangedAt: null,
  }]);
});

test('site content state sıralamadan bağımsız, ham içerik taşımayan deterministik hash özeti üretir', () => {
  const a = buildSiteContentState(initialContent, FIRST_SCAN);
  const b = buildSiteContentState(content([...initialContent.documents].reverse()), SECOND_SCAN);

  assert.equal(a.aggregateHash, b.aggregateHash);
  assert.equal(a.pages.length, 2);
  assert.equal(a.pages[0].text, undefined);
  assert.match(a.pages[0].hash, /^[a-f0-9]{64}$/);
  assert.equal(a.scannedAt, FIRST_SCAN.toISOString());
});

test('dar kapsamlı dinamik tarih ve saat metinleri içerik değişikliği sayılmaz', () => {
  const before = buildSiteContentState(content([
    { url: 'https://example.com/', title: 'Ana Sayfa', description: '', text: 'Hizmetlerimiz aynıdır. Bugün 9 Haziran 2026. Şu an: 10:15' },
  ]), FIRST_SCAN);
  const after = buildSiteContentState(content([
    { url: 'https://example.com/', title: 'Ana Sayfa', description: '', text: 'Hizmetlerimiz aynıdır. Bugün 10 Haziran 2026. Şu an: 11:45' },
  ]), SECOND_SCAN);

  assert.equal(before.aggregateHash, after.aggregateHash);
  assert.equal(diffSiteContent(before, after).changed, false);
});

test('diff eklenen, değişen ve kaldırılan sayfaları ayrı raporlar', () => {
  const before = buildSiteContentState(initialContent, FIRST_SCAN);
  const after = buildSiteContentState(content([
    { url: 'https://example.com/', title: 'Ana Sayfa', description: '', text: 'Danışmanlık hizmetleri sunuyoruz.' },
    { url: 'https://example.com/hizmetler', title: 'Hizmetler', description: '', text: 'Yeni strateji ve GEO danışmanlığı.' },
    { url: 'https://example.com/iletisim', title: 'İletişim', description: '', text: 'Bize ulaşın.' },
  ]), SECOND_SCAN);
  const diff = diffSiteContent({
    ...before,
    pages: [...before.pages, { url: 'https://example.com/eski', hash: 'old', bytes: 3 }],
  }, after);

  assert.equal(diff.changed, true);
  assert.deepEqual(diff.addedPages, ['https://example.com/iletisim']);
  assert.deepEqual(diff.changedPages, ['https://example.com/hizmetler']);
  assert.deepEqual(diff.removedPages, ['https://example.com/eski']);
});

test('ilk tarama baz çizgi oluşturur ve Boost kuyruğa almaz', async () => {
  let enqueueCalls = 0;
  const result = await monitorTenantContent(TENANT_ID, {
    extractFn: async () => initialContent,
    enqueueBoost: async () => { enqueueCalls += 1; },
    now: () => FIRST_SCAN,
  });

  const tenant = await prisma.tenant.findUnique({ where: { id: TENANT_ID } });
  assert.equal(result.status, 'baseline');
  assert.equal(result.changed, false);
  assert.equal(enqueueCalls, 0);
  assert.equal(tenant.siteContentHash, result.hash);
  assert.equal(tenant.siteContentChangedAt, null);
});

test('hash algoritması sürüm yükseltmesi tam taramayı yeni baz çizgi yapar, Boost oluşturmaz', async () => {
  const legacy = { ...buildSiteContentState(initialContent, FIRST_SCAN), version: 1 };
  await prisma.tenant.update({
    where: { id: TENANT_ID },
    data: { siteContentHash: legacy.aggregateHash, siteContentState: legacy },
  });
  let enqueueCalls = 0;

  const result = await monitorTenantContent(TENANT_ID, {
    extractFn: async () => initialContent,
    enqueueBoost: async () => { enqueueCalls += 1; },
    now: () => SECOND_SCAN,
  });

  const tenant = await prisma.tenant.findUnique({ where: { id: TENANT_ID } });
  assert.equal(result.status, 'baseline');
  assert.equal(enqueueCalls, 0);
  assert.equal(tenant.siteContentState.version, 2);
});

test('içerik değişmediyse yalnız tarama zamanı güncellenir ve Boost oluşmaz', async () => {
  const baseline = buildSiteContentState(initialContent, FIRST_SCAN);
  await prisma.tenant.update({
    where: { id: TENANT_ID },
    data: {
      siteContentHash: baseline.aggregateHash,
      siteContentState: baseline,
      siteContentScannedAt: FIRST_SCAN,
    },
  });
  let enqueueCalls = 0;

  const result = await monitorTenantContent(TENANT_ID, {
    extractFn: async () => initialContent,
    enqueueBoost: async () => { enqueueCalls += 1; },
    now: () => SECOND_SCAN,
  });

  const tenant = await prisma.tenant.findUnique({ where: { id: TENANT_ID } });
  assert.equal(result.status, 'unchanged');
  assert.equal(enqueueCalls, 0);
  assert.equal(tenant.siteContentHash, baseline.aggregateHash);
  assert.equal(tenant.siteContentScannedAt.toISOString(), SECOND_SCAN.toISOString());
});

test('website değiştiyse neden ve sayfa farklarıyla tek CONTENT_CHANGE Boost işi oluşturur', async () => {
  const baseline = buildSiteContentState(initialContent, FIRST_SCAN);
  await prisma.tenant.update({
    where: { id: TENANT_ID },
    data: { siteContentHash: baseline.aggregateHash, siteContentState: baseline },
  });
  const changedContent = content([
    { url: 'https://example.com/', title: 'Ana Sayfa', description: '', text: 'Danışmanlık hizmetleri sunuyoruz.' },
    { url: 'https://example.com/hizmetler', title: 'Hizmetler', description: '', text: 'Yeni GEO danışmanlığı hizmeti.' },
    { url: 'https://example.com/iletisim', title: 'İletişim', description: '', text: 'Bize ulaşın.' },
  ]);
  const jobs = [];
  const order = [];

  const result = await monitorTenantContent(TENANT_ID, {
    extractFn: async () => changedContent,
    refreshSignals: async ({ tenantId, content: scannedContent, diff }) => {
      order.push('signals');
      assert.equal(tenantId, TENANT_ID);
      assert.equal(scannedContent, changedContent);
      assert.deepEqual(diff.changedPages, ['https://example.com/hizmetler']);
      return { sameAsRefreshed: true, sameAsCount: 2, faqRefreshed: true, faqCount: 6 };
    },
    enqueueBoost: async (job) => {
      order.push('enqueue');
      jobs.push(job);
    },
    now: () => SECOND_SCAN,
  });

  const tenant = await prisma.tenant.findUnique({ where: { id: TENANT_ID } });
  assert.equal(result.status, 'boost-enqueued');
  assert.equal(jobs.length, 1);
  assert.equal(jobs[0].source, 'CONTENT_CHANGE');
  assert.equal(jobs[0].context.reason, 'website-content-changed');
  assert.deepEqual(jobs[0].context.addedPages, ['https://example.com/iletisim']);
  assert.deepEqual(jobs[0].context.changedPages, ['https://example.com/hizmetler']);
  assert.deepEqual(jobs[0].context.signalRefresh, {
    sameAsRefreshed: true,
    sameAsCount: 2,
    faqRefreshed: true,
    faqCount: 6,
  });
  assert.deepEqual(order, ['signals', 'enqueue']);
  assert.equal(tenant.siteContentHash, baseline.aggregateHash);
  assert.equal(tenant.siteContentChangedAt.toISOString(), SECOND_SCAN.toISOString());
});

test('Boost enqueue başarısızsa yeni hash kaydedilmez ve sonraki taramada yeniden denenebilir', async () => {
  const baseline = buildSiteContentState(initialContent, FIRST_SCAN);
  await prisma.tenant.update({
    where: { id: TENANT_ID },
    data: { siteContentHash: baseline.aggregateHash, siteContentState: baseline },
  });
  const changedContent = content([
    { url: 'https://example.com/', title: 'Ana Sayfa', description: '', text: 'Tamamen yeni içerik.' },
  ]);

  const result = await monitorTenantContent(TENANT_ID, {
    extractFn: async () => changedContent,
    enqueueBoost: async () => { throw new Error('redis unavailable'); },
    now: () => SECOND_SCAN,
  });

  const tenant = await prisma.tenant.findUnique({ where: { id: TENANT_ID } });
  assert.equal(result.status, 'failed');
  assert.match(result.error, /redis unavailable/);
  assert.equal(tenant.siteContentHash, baseline.aggregateHash);
  assert.equal(tenant.siteContentChangedAt, null);
});

test('sinyal yenileme başarısız olsa da değişiklik Boostu hata bağlamıyla kuyruğa alınır', async () => {
  const baseline = buildSiteContentState(initialContent, FIRST_SCAN);
  await prisma.tenant.update({
    where: { id: TENANT_ID },
    data: { siteContentHash: baseline.aggregateHash, siteContentState: baseline },
  });
  const jobs = [];

  const result = await monitorTenantContent(TENANT_ID, {
    extractFn: async () => content([
      { url: 'https://example.com/', title: 'Ana Sayfa', description: '', text: 'Yeni site içeriği.' },
    ]),
    refreshSignals: async () => { throw new Error('provider unavailable'); },
    enqueueBoost: async (job) => { jobs.push(job); },
    now: () => SECOND_SCAN,
  });

  assert.equal(result.status, 'boost-enqueued');
  assert.equal(jobs.length, 1);
  assert.deepEqual(jobs[0].context.signalRefresh, { error: 'provider unavailable' });
});

test('eksik sayfa taraması önceki güvenilir hash ile korunur; kaybolan sitemap yine reddedilir', async () => {
  const baseline = buildSiteContentState(initialContent, FIRST_SCAN);
  await prisma.tenant.update({
    where: { id: TENANT_ID },
    data: { siteContentHash: baseline.aggregateHash, siteContentState: baseline },
  });
  let enqueueCalls = 0;

  const partial = await monitorTenantContent(TENANT_ID, {
    extractFn: async () => ({
      ...content([initialContent.documents[0]]),
      failedPages: ['https://example.com/hizmetler'],
    }),
    enqueueBoost: async () => { enqueueCalls += 1; },
    now: () => SECOND_SCAN,
  });
  const missingSitemap = await monitorTenantContent(TENANT_ID, {
    extractFn: async () => ({ ...initialContent, sitemapUrls: [] }),
    enqueueBoost: async () => { enqueueCalls += 1; },
    now: () => SECOND_SCAN,
  });

  const tenant = await prisma.tenant.findUnique({ where: { id: TENANT_ID } });
  assert.equal(partial.status, 'unchanged');
  assert.equal(partial.diff.removedPages.length, 0);
  assert.equal(missingSitemap.status, 'failed');
  assert.equal(enqueueCalls, 0);
  assert.equal(tenant.siteContentHash, baseline.aggregateHash);
});

test('kısmi taramada erişilebilen sayfadaki gerçek değişiklik Boost oluşturur', async () => {
  const baseline = buildSiteContentState(initialContent, FIRST_SCAN);
  await prisma.tenant.update({
    where: { id: TENANT_ID },
    data: { siteContentHash: baseline.aggregateHash, siteContentState: baseline },
  });
  const jobs = [];

  const result = await monitorTenantContent(TENANT_ID, {
    extractFn: async () => ({
      ...content([{
        ...initialContent.documents[0],
        text: 'Yeni ve anlamlı danışmanlık hizmetleri sunuyoruz.',
      }]),
      failedPages: ['https://example.com/hizmetler'],
    }),
    enqueueBoost: async (job) => { jobs.push(job); },
    now: () => SECOND_SCAN,
  });

  assert.equal(result.status, 'boost-enqueued');
  assert.deepEqual(result.diff.changedPages, ['https://example.com/']);
  assert.deepEqual(result.diff.removedPages, []);
  assert.equal(jobs.length, 1);
});

/* ───── PLAN KAPALI DALI: TAZELİK YALANI + PANELİN OKUYACAĞI KAYIT (08-14 kapanış) ─────
   ⚠️ Bulgu A: bu dalda hash bilerek ilerlemiyor (doğru karar) ama
      `siteContentChangedAt = scannedAt` KOŞULSUZ yazılıyordu. Site bir kez değişip
      sabitlense bile damga her hafta tazeleniyordu. Tüketicisi
      `services/queue/processors/assetGenerationProcessor.js` → JSON-LD
      `dateModified`: müşteri sonradan yükseltince motorlara ÖLÇMEDİĞİMİZ bir
      tazelik sinyali veriyorduk, ürünün iddiası tam tersi.
   ⚠️ Bulgu B: kararın kendisi yalnız `logger.info`a gidiyordu; panel "son değişiklik
      planın kapsamadığı için işlenmedi" satırını basacak veriyi hiçbir uçtan
      alamıyordu. Kayıt `Tenant.siteContentBlock*` kolonlarında (errorLog'a
      YAZILMIYOR: o alan panelde kırmızı hata olarak basılıyor, plan kararı hata
      değil).
   ⚠️ Kayıt tek bir `Json?` kolonu DEĞİL: temizleme yolu `null` yazıyor ve Prisma
      `Json?` alanda düz `null`u reddediyor (500). Sahte Prisma bunu YAKALAMAZ, o
      yüzden karar kod tarafında verildi (bkz. prisma/schema.prisma notu).
   Aşağıdaki testlerin çoğu ESKİ KODDA DÜŞER. */

/** Plan kapalı senaryosunun ortak kurulumu: FREE workspace + yazılmış baz çizgi. */
async function planKapaliKurulum() {
  await prisma.workspace.update({ where: { id: 'ws-content' }, data: { plan: 'FREE' } });
  const baseline = buildSiteContentState(initialContent, FIRST_SCAN);
  await prisma.tenant.update({
    where: { id: TENANT_ID },
    data: { siteContentHash: baseline.aggregateHash, siteContentState: baseline, siteContentScannedAt: FIRST_SCAN },
  });
  return baseline;
}

const degismisIcerik = content([
  { url: 'https://example.com/', title: 'Ana Sayfa', description: '', text: 'Danışmanlık hizmetleri sunuyoruz.' },
  { url: 'https://example.com/hizmetler', title: 'Hizmetler', description: '', text: 'Yeni GEO danışmanlığı hizmeti.' },
]);

test('plan kapalı: aynı değişiklik her hafta yeniden görülse de siteContentChangedAt TAZELENMİYOR', async () => {
  const baseline = await planKapaliKurulum();
  let kuyruk = 0;
  const kosum = (now) => monitorTenantContent(TENANT_ID, {
    extractFn: async () => degismisIcerik,
    refreshSignals: async () => ({ hic: true }),
    enqueueBoost: async () => { kuyruk += 1; },
    now: () => now,
  });

  const ilk = await kosum(SECOND_SCAN);
  const ikinci = await kosum(THIRD_SCAN);
  const tenant = await prisma.tenant.findUnique({ where: { id: TENANT_ID } });

  assert.equal(ilk.status, 'plan-blocked');
  assert.equal(ikinci.status, 'plan-blocked');
  assert.equal(kuyruk, 0, 'plan kapalıyken kuyruk işi açılmamalı');
  assert.equal(
    tenant.siteContentChangedAt.toISOString(),
    SECOND_SCAN.toISOString(),
    'ESKİ KODDA HER HAFTA İLERLİYORDU: JSON-LD dateModified son TARAMA tarihini yazıyordu',
  );
  assert.equal(tenant.siteContentScannedAt.toISOString(), THIRD_SCAN.toISOString(), '"en son kontrol" ilerlemeli');
  assert.equal(tenant.siteContentHash, baseline.aggregateHash, 'hash hâlâ ilerlemiyor (yükseltince Boost etsin)');
});

test('plan kapalı: "işlenmedi" kaydı panelin okuyacağı alana yazılıyor (hata kanalına DEĞİL)', async () => {
  await planKapaliKurulum();
  const ilk = await monitorTenantContent(TENANT_ID, {
    extractFn: async () => degismisIcerik,
    enqueueBoost: async () => { throw new Error('kuyruğa alınmamalıydı'); },
    now: () => SECOND_SCAN,
  });
  const sonra = await monitorTenantContent(TENANT_ID, {
    extractFn: async () => degismisIcerik,
    enqueueBoost: async () => { throw new Error('kuyruğa alınmamalıydı'); },
    now: () => THIRD_SCAN,
  });
  const tenant = await prisma.tenant.findUnique({ where: { id: TENANT_ID } });

  assert.equal(
    tenant.siteContentBlockReason,
    'PLAN_BLOCKED',
    'ESKİ KODDA HİÇBİR TABLOYA YAZILMIYORDU (yalnız logger.info)',
  );
  assert.match(tenant.siteContentBlockDetail, /plan Boost üretimini kapsamıyor/, 'insan-okur sebep sunucudan gelmeli');
  assert.equal(tenant.siteContentBlockHash, ilk.hash, 'hangi içerik sürümü bloklandı');
  // İlk tespit SABİT; "hâlâ bekliyor" bilgisi siteContentScannedAt'ten okunuyor
  // (ikisi aynı update'te ilerliyor, ayrı bir "son görülme" kolonu gereksiz).
  assert.equal(new Date(tenant.siteContentBlockAt).toISOString(), SECOND_SCAN.toISOString());
  assert.equal(tenant.siteContentScannedAt.toISOString(), THIRD_SCAN.toISOString());
  // Dönen sonuç, tenant'a yazılan yamanın birebir aynısı (ikinci sözlük yok).
  assert.equal(sonra.block.siteContentBlockReason, tenant.siteContentBlockReason);
  assert.equal(sonra.block.siteContentBlockHash, tenant.siteContentBlockHash);
  assert.equal(
    new Date(sonra.block.siteContentBlockAt).toISOString(),
    new Date(tenant.siteContentBlockAt).toISOString(),
  );
  assert.equal(await prisma.jobQueueTracker.count(), 0, 'plan kararı hata kanalına (errorLog) yazılmamalı');
});

test('bozuk/eksik blok damgası nöbeti düşürmüyor (kolon savunmacı okunuyor)', async () => {
  await planKapaliKurulum();
  const ilk = await monitorTenantContent(TENANT_ID, {
    extractFn: async () => degismisIcerik,
    enqueueBoost: async () => {},
    now: () => SECOND_SCAN,
  });
  // Elle düzenlenmiş/yarım kalmış kayıt: hash duruyor, tarih ÇÖP.
  await prisma.tenant.update({
    where: { id: TENANT_ID },
    data: { siteContentBlockHash: ilk.hash, siteContentBlockAt: 'bozuk-tarih' },
  });

  const sonra = await monitorTenantContent(TENANT_ID, {
    extractFn: async () => degismisIcerik,
    enqueueBoost: async () => {},
    now: () => THIRD_SCAN,
  });

  assert.equal(sonra.status, 'plan-blocked', 'RangeError ile "failed"e düşmemeli');
  const tenant = await prisma.tenant.findUnique({ where: { id: TENANT_ID } });
  assert.equal(
    new Date(tenant.siteContentBlockAt).toISOString(),
    THIRD_SCAN.toISOString(),
    'okunamayan damga bugünkü taramayla onarılmalı',
  );
});

test('plan kapalıyken site YENİDEN değişirse damga da kayıt da ilerliyor', async () => {
  await planKapaliKurulum();
  await monitorTenantContent(TENANT_ID, {
    extractFn: async () => degismisIcerik,
    enqueueBoost: async () => {},
    now: () => SECOND_SCAN,
  });
  const ikinciDegisiklik = content([
    { url: 'https://example.com/', title: 'Ana Sayfa', description: '', text: 'Bambaşka bir ana sayfa metni.' },
    { url: 'https://example.com/hizmetler', title: 'Hizmetler', description: '', text: 'Yeni GEO danışmanlığı hizmeti.' },
  ]);
  await monitorTenantContent(TENANT_ID, {
    extractFn: async () => ikinciDegisiklik,
    enqueueBoost: async () => {},
    now: () => FOURTH_SCAN,
  });

  const tenant = await prisma.tenant.findUnique({ where: { id: TENANT_ID } });
  assert.equal(
    tenant.siteContentChangedAt.toISOString(),
    FOURTH_SCAN.toISOString(),
    'gerçekten yeni bir değişiklik: damga dondurulmamalı',
  );
  assert.equal(new Date(tenant.siteContentBlockAt).toISOString(), FOURTH_SCAN.toISOString());
});

test('plan açılınca "işlenmedi" kaydı temizleniyor (panelde bayat satır kalmasın)', async () => {
  await planKapaliKurulum();
  await monitorTenantContent(TENANT_ID, {
    extractFn: async () => degismisIcerik,
    enqueueBoost: async () => {},
    now: () => SECOND_SCAN,
  });
  assert.ok(
    (await prisma.tenant.findUnique({ where: { id: TENANT_ID } })).siteContentBlockReason,
    'önce bloklanmış olmalı',
  );

  await prisma.workspace.update({ where: { id: 'ws-content' }, data: { plan: 'PRO' } });
  const jobs = [];
  const sonuc = await monitorTenantContent(TENANT_ID, {
    extractFn: async () => degismisIcerik,
    enqueueBoost: async (job) => { jobs.push(job); },
    now: () => THIRD_SCAN,
  });

  const tenant = await prisma.tenant.findUnique({ where: { id: TENANT_ID } });
  assert.equal(sonuc.status, 'boost-enqueued');
  assert.equal(jobs.length, 1, 'yükseltme sonrası aynı değişiklik gerçekten işlenmeli');
  assert.equal(tenant.siteContentBlockReason, null, 'kayıt temizlenmeli');
  assert.equal(tenant.siteContentBlockDetail, null);
  assert.equal(tenant.siteContentBlockAt, null);
  assert.equal(tenant.siteContentBlockHash, null, 'dört kolon birden temizlenmeli');
});

test('site eski hâline dönerse (unchanged) "işlenmedi" kaydı temizleniyor', async () => {
  await planKapaliKurulum();
  await monitorTenantContent(TENANT_ID, {
    extractFn: async () => degismisIcerik,
    enqueueBoost: async () => {},
    now: () => SECOND_SCAN,
  });
  assert.ok(
    (await prisma.tenant.findUnique({ where: { id: TENANT_ID } })).siteContentBlockReason,
    'ESKİ KODDA KAYIT HİÇ YAZILMIYORDU (bu satır olmadan test eski kodda da yeşil kalırdı)',
  );
  const sonuc = await monitorTenantContent(TENANT_ID, {
    extractFn: async () => initialContent,
    enqueueBoost: async () => {},
    now: () => THIRD_SCAN,
  });

  const tenant = await prisma.tenant.findUnique({ where: { id: TENANT_ID } });
  assert.equal(sonuc.status, 'unchanged');
  assert.equal(tenant.siteContentBlockReason, null);
  assert.equal(tenant.siteContentBlockHash, null);
});

test('asset üretimi kısmi tarama sonucunu önceki başarısız sayfa hashlerini koruyarak kaydeder', async () => {
  const state = await saveTenantContentState(TENANT_ID, initialContent, { scannedAt: FIRST_SCAN });
  assert.match(state.aggregateHash, /^[a-f0-9]{64}$/);

  const partial = await saveTenantContentState(TENANT_ID, {
    ...content([initialContent.documents[0]]),
    failedPages: ['https://example.com/hizmetler'],
  }, { scannedAt: SECOND_SCAN });
  const tenant = await prisma.tenant.findUnique({ where: { id: TENANT_ID } });
  assert.equal(partial.aggregateHash, state.aggregateHash);
  assert.deepEqual(partial.failedPages, ['https://example.com/hizmetler']);
  assert.equal(tenant.siteContentState.pages.length, 2);
});
