/**
 * `scan-durumu` UCUNUN TEL HATTI: rota, zarf, kapsam, ilerleme.
 *
 * ⚠️⚠️ NEDEN VAR (2026-09-07, mutasyon testiyle ölçüldü). "Dürüst tarama
 *    durumu" özelliğinin üç nöbetçisi yalnız İKİ UCU ölçüyordu (saf fonksiyon
 *    `taramaDurumu.js` + panel çizimi `tarama-seridi.test.js`). Aradaki taşıma
 *    katmanı hiç sınanmıyordu ve şu beş mutasyonun BEŞİ de tam süitte yeşil
 *    kaldı:
 *      - rota `/:id/scan-durumu` -> `/:id/tarama-durumu`  (panel 404 alır)
 *      - zarf anahtarı `tarama:` -> `taramaSonucu:`       (panel hiç okumaz)
 *      - `kapsamTam = ozet.complete` -> `null`            (EKSİK hiç görünmez)
 *      - `p.tamamlanan` -> `p.bitmis`                     (çubuk donar)
 *      - panelde `r.tarama` -> `r.durum`                  (şerit hiç çizilmez)
 *    Üçüncüsü özelliğin varlık sebebini siliyor: eksik kapsamlı tarama artık
 *    "BİTTİ" görünür ve skorun neden yayınlanmadığı kullanıcıya HİÇ söylenmez.
 *
 * ⚠️ `ACTIVE` dalı bilerek kapsam dışı: o dal gerçek BullMQ bağlantısına
 *    gidiyor ve testte Redis yok. İlerleme sözleşmesi bunun yerine YAZAN ve
 *    OKUYAN tarafın ortak fonksiyonuyla (`ilerlemeYaz`/`ilerlemeOku`)
 *    kilitleniyor; alan adı kayması artık iki dosyada birden değişmeyi
 *    gerektiriyor.
 */

import { test, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import prisma from '../services/db/prisma.js';
import { getScanStatus } from '../controllers/tenantController.js';
import { ilerlemeYaz, ilerlemeOku, taramaDurumu } from '../services/citation/taramaDurumu.js';
import { mockReq, mockRes } from './helpers/http.js';
import { connection, cacheConnection } from '../services/queue/connection.js';

/* ⚠️ BAĞLANTILARI KAPAT. Bu dosya `tenantController`ı içe aktarıyor, o da
   kuyruğu; BullMQ bağlantısı yükte açılıyor ve Redis olmadan da açık tutulan
   soket süreci sonsuza kadar ayakta bırakıyor (`--test-isolation=process`
   çocuğun çıkmasını bekler). Aynı kapanış `test/rakip-limiti.test.js`te var. */
after(() => { connection.disconnect(); cacheConnection.disconnect(); });

const KOK = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

beforeEach(() => prisma.__reset());

/* ══════════════ rota + panel sözleşmesi ══════════════ */

test('⚠️⚠️ uç ADRESİ panelin çağırdığı adresle AYNI', () => {
  const rota = readFileSync(path.join(KOK, 'routes/tenants.js'), 'utf8');
  const panel = readFileSync(path.join(KOK, 'panel/09-yonlendirme.js'), 'utf8');

  const esles = rota.match(/router\.get\(\s*'\/:id\/([a-z-]+)'[\s\S]{0,200}?getScanStatus/);
  assert.ok(esles, 'getScanStatus rota tablosuna bağlı değil: uç hiç yayında olmayabilir');
  const yol = esles[1];

  assert.ok(panel.includes(`/scan-durumu`) || panel.includes(`/${yol}`),
    'panel bu ucu çağırmıyor');
  assert.ok(panel.includes(`'/api/tenants/' + encodeURIComponent(tid) + '/${yol}'`),
    `panel farklı bir adres çağırıyor: rota "/${yol}", panel eski adreste kalmış olabilir`);
});

test('⚠️ panel yanıtı ZARF ANAHTARIYLA okuyor', () => {
  /* ⚠️ YALNIZ `scan-durumu` ÇAĞRI YERLERİ. İlk yazımda dosyadaki BÜTÜN
     `r && r.X` okumaları taranıyordu ve `r && r.message` gibi başka uçların
     okumaları da kırmızı veriyordu: nöbetçi kendi hedefinin dışına taşmıştı. */
  const panel = readFileSync(path.join(KOK, 'panel/09-yonlendirme.js'), 'utf8');
  const cagrilar = [...panel.matchAll(/scan-durumu'\);?[\s\S]{0,120}?r && r\.([a-zA-Z]+)/g)];
  assert.ok(cagrilar.length >= 2,
    `scan-durumu okuması bulunamadı (${cagrilar.length}): panel yeniden yazılmış olabilir`);
  for (const c of cagrilar) {
    assert.equal(c[1], 'tarama',
      `panel yanıtı "r.${c[1]}" ile okuyor; sunucu zarfı "tarama" anahtarıyla dönüyor`);
  }
});

/* ══════════════ uç davranışı ══════════════ */

function izleyiciEk(satirlar) {
  prisma.__seed('tenant', [{ id: 't1', workspaceId: 'ws1', name: 'Site', url: 'https://a.co' }]);
  prisma.__seed('jobQueueTracker', satirlar);
}

test('⚠️⚠️ zarf "tarama" anahtarıyla dönüyor (panelin okuduğu ad)', async () => {
  izleyiciEk([{
    id: 'j1', tenantId: 't1', jobType: 'CITATION_SCAN', status: 'PENDING', context: null,
    createdAt: new Date('2026-09-07T10:00:00Z'), startedAt: null, updatedAt: new Date('2026-09-07T10:00:00Z'),
  }]);
  const res = mockRes();
  await getScanStatus(mockReq({ params: { id: 't1' }, method: 'GET' }), res);
  assert.equal(res.statusCode, 200);
  assert.ok(res.body.tarama, 'zarf anahtarı "tarama" değil: panel yanıtı hiç okuyamaz');
  assert.equal(res.body.tarama.durum, 'SIRADA');
});

test('⚠️⚠️ EKSİK KAPSAM ucun yanıtına GERÇEKTEN yansıyor', async () => {
  /* Özelliğin varlık sebebi: iş başarıyla bitti ama bir motor düştü, skor
     yayınlanmadı. Bu ayrım kaybolursa kullanıcı skorun neden değişmediğini
     hiçbir yerde göremez. */
  izleyiciEk([{
    id: 'j1', tenantId: 't1', jobType: 'CITATION_SCAN', status: 'COMPLETED', context: null,
    createdAt: new Date('2026-09-07T10:00:00Z'),
    startedAt: new Date('2026-09-07T10:00:00Z'),
    updatedAt: new Date('2026-09-07T10:05:00Z'),
  }]);
  prisma.__seed('citationMetric', [{
    id: 'm1', tenantId: 't1', scannedAt: new Date('2026-09-07T10:04:00Z'), score: 40,
    selfMentions: {
      engines: ['openai'],
      coverage: {
        complete: false,
        enabledEngines: ['openai', 'gemini'],
        completedEngines: ['openai'],
        failedEngines: [{ id: 'gemini', error: 'kota' }],
      },
    },
  }]);
  const res = mockRes();
  await getScanStatus(mockReq({ params: { id: 't1' }, method: 'GET' }), res);
  assert.equal(res.body.tarama.durum, 'EKSIK',
    'eksik kapsam BİTTİ gibi dönüyor: skorun neden yayınlanmadığı hiç söylenmez');
  assert.equal(res.body.tarama.kapsam.olculen, 1);
  assert.equal(res.body.tarama.kapsam.etkin, 2);
  assert.deepEqual(res.body.tarama.kapsam.dusenler, ['Gemini'],
    'düşen motor KİMLİKLE değil ETİKETLE dönmeli (görünür jargon yasak)');
});

test('⚠️⚠️ metrik izleyicinin PENCERESİNDEN okunuyor (başka işin kapsamı sızmıyor)', async () => {
  izleyiciEk([{
    id: 'j1', tenantId: 't1', jobType: 'CITATION_SCAN', status: 'COMPLETED', context: null,
    createdAt: new Date('2026-09-07T10:00:00Z'),
    startedAt: new Date('2026-09-07T10:00:00Z'),
    updatedAt: new Date('2026-09-07T10:05:00Z'),
  }]);
  // AYLAR ÖNCEKİ bambaşka bir işin metriği: bu taramaya ait değil.
  prisma.__seed('citationMetric', [{
    id: 'm0', tenantId: 't1', scannedAt: new Date('2026-06-01T09:00:00Z'), score: 10,
    selfMentions: {
      engines: ['openai'],
      coverage: { complete: false, enabledEngines: ['openai', 'gemini'], completedEngines: ['openai'], failedEngines: [{ id: 'gemini' }] },
    },
  }]);
  const res = mockRes();
  await getScanStatus(mockReq({ params: { id: 't1' }, method: 'GET' }), res);
  assert.equal(res.body.tarama.kapsam, null,
    'pencere dışındaki metrikten kapsam kuruldu: başka bir işin sonucu bu taramaya mal ediliyor');
  assert.equal(res.body.tarama.durum, 'BITTI');
});

test('⚠️⚠️ RAKİP taraması kiracının kendi taraması sanılmıyor', async () => {
  /* Haftalık nöbet önce kendi taramayı, sonra her rakip için birer iş kuyruğa
     alıyor; hepsi AYNI tenantId ve AYNI jobType ile. `createdAt desc` süzgeçsiz
     seçildiğinde nöbet sonrası HER ZAMAN son rakibinki geliyordu. */
  izleyiciEk([
    {
      id: 'kendi', tenantId: 't1', jobType: 'CITATION_SCAN', status: 'COMPLETED', context: null,
      createdAt: new Date('2026-09-07T10:00:00Z'),
      startedAt: new Date('2026-09-07T10:00:00Z'), updatedAt: new Date('2026-09-07T10:05:00Z'),
    },
    {
      id: 'rakip', tenantId: 't1', jobType: 'CITATION_SCAN', status: 'SKIPPED',
      /* GERÇEK değer: `services/queue/index.js` rakip işine bu bağlamı yazıyor. */
      context: 'SCHEDULED_COMPETITOR_SCAN', skipCode: 'FETCH', skipReason: 'rakip sitesine erişilemedi',
      createdAt: new Date('2026-09-07T10:01:00Z'),
      startedAt: new Date('2026-09-07T10:01:00Z'), updatedAt: new Date('2026-09-07T10:02:00Z'),
    },
  ]);
  const res = mockRes();
  await getScanStatus(mockReq({ params: { id: 't1' }, method: 'GET' }), res);
  assert.equal(res.body.tarama.izleyiciId, 'kendi',
    'rakip izleyicisi seçildi: kendi taraması başarıyla bittiği hâlde uç "ATLANDI" döner');
  assert.notEqual(res.body.tarama.durum, 'ATLANDI');
});

test('izleyici hiç yoksa YOK dönüyor (uydurma durum yok)', async () => {
  prisma.__seed('tenant', [{ id: 't1', workspaceId: 'ws1', name: 'Site', url: 'https://a.co' }]);
  const res = mockRes();
  await getScanStatus(mockReq({ params: { id: 't1' }, method: 'GET' }), res);
  assert.equal(res.body.tarama.durum, 'YOK');
});

test('bilinmeyen kiracıda 404', async () => {
  await assert.rejects(
    getScanStatus(mockReq({ params: { id: 'yok' } }), mockRes()),
    /bulunamadı/,
  );
});

/* ══════════════ ilerleme sözleşmesi ══════════════ */

test('⚠️⚠️ YAZAN ve OKUYAN taraf aynı alan adlarını kullanıyor', () => {
  /* Bu iddia iki dosyayı birbirine bağlıyor: motor orkestrasyonu `ilerlemeYaz`
     ile üretiyor, uç `ilerlemeOku` ile okuyor. Alan adı değişirse İKİSİ birden
     değişmek zorunda; tek taraflı yeniden adlandırma artık sessiz kalamıyor. */
  const yazilan = ilerlemeYaz(7, 20);
  const okunan = ilerlemeOku(yazilan);
  assert.deepEqual(okunan, { tamamlanan: 7, toplam: 20 });

  const motorlar = readFileSync(path.join(KOK, 'services/citation/engines/index.js'), 'utf8');
  assert.match(motorlar, /ilerleme\(ilerlemeYaz\(/,
    'motor orkestrasyonu ilerlemeyi elle nesne kurarak yazıyor: sözleşme yine iki yerde');
  const uc = readFileSync(path.join(KOK, 'controllers/tenantController.js'), 'utf8');
  assert.match(uc, /ilerlemeOku\(/, 'uç ilerlemeyi elle okuyor: alan adı kayması sessiz kalır');
});

test('⚠️ okunamayan ilerleme "0/0" değil null', () => {
  assert.equal(ilerlemeOku(null), null);
  assert.equal(ilerlemeOku({}), null);
  assert.equal(ilerlemeOku({ toplam: 0, tamamlanan: 0 }), null,
    'toplam 0 iken yüzde uydurmak "başladı ve hiçbir şey yapmadı" demek olurdu');
  assert.equal(ilerlemeOku('sayi degil'), null);
  assert.deepEqual(ilerlemeOku({ tamamlanan: -3, toplam: 20 }), { tamamlanan: 0, toplam: 20 });
});

test('⚠️ ilerleme ucun yüzdesine dönüşüyor', () => {
  const d = taramaDurumu({
    tracker: { status: 'ACTIVE', startedAt: new Date('2026-09-07T10:00:00Z') },
    isIlerlemesi: ilerlemeOku(ilerlemeYaz(5, 20)),
    simdi: new Date('2026-09-07T10:02:00Z'),
  });
  assert.equal(d.durum, 'OLCULUYOR');
  assert.equal(d.yuzde, 25, 'yazılan ilerleme yüzdeye dönüşmüyor: çubuk donar');
});

test('⚠️⚠️ RAKİP BAĞLAMI LİSTESİ EKSİKSİZ (yeni bir değer sessizce sızamıyor)', () => {
  /* Süzgeç iki dizelik bir RED listesi. Kuyruk tarafına üçüncü bir rakip
     bağlamı eklenirse (örneğin `COMPETITOR_REFRESH`), süzgeç sessizce delinir
     ve hata tam olarak eski biçimiyle geri gelir: müşteri kendi taramasının
     yerine rakibin sonucunu görür. Bu iddia iki dosyayı bağlıyor. */
  const kuyruk = readFileSync(path.join(KOK, 'services/queue/index.js'), 'utf8');
  const uc = readFileSync(path.join(KOK, 'controllers/tenantController.js'), 'utf8');

  const listeEsles = uc.match(/const RAKIP_TARAMA_BAGLAMLARI = \[([^\]]+)\]/);
  assert.ok(listeEsles, 'RAKIP_TARAMA_BAGLAMLARI bulunamadı: süzgeç yeniden yazılmış olabilir');
  const liste = [...listeEsles[1].matchAll(/'([A-Z_]+)'/g)].map((m) => m[1]);
  assert.ok(liste.length >= 2, `red listesi beklenenden kısa (${liste.length})`);

  const bas = kuyruk.indexOf("createTrackerFn('CITATION_SCAN'");
  assert.ok(bas > 0, 'izleyici açan çağrı bulunamadı: kuyruk yeniden yazılmış olabilir');
  const son = kuyruk.indexOf('});', bas);
  assert.ok(son > bas, 'çağrının sonu bulunamadı: dilim sınırı bozuk');
  const baglamlar = [...kuyruk.slice(bas, son).matchAll(/'([A-Z_]+)'/g)].map((m) => m[1]);
  assert.ok(baglamlar.length >= 4,
    `izleyici bağlamları okunamadı (${baglamlar.length}): nöbetçi hedefini kaybetmiş olabilir`);

  for (const b of baglamlar) {
    if (b === 'CITATION_SCAN') continue;
    if (!b.includes('COMPETITOR')) continue;
    assert.ok(liste.includes(b),
      `"${b}" bir rakip bağlamı ama RAKIP_TARAMA_BAGLAMLARI listesinde yok: `
      + 'süzgeç delinmiş, müşteri kendi taramasının yerine rakibin sonucunu görür.');
  }
  /* Ters yön: listede ölü değer birikmesin. */
  for (const b of liste) {
    assert.ok(baglamlar.includes(b),
      `"${b}" red listesinde ama kuyruk artık bu bağlamı yazmıyor: ölü kayıt`);
  }
});
