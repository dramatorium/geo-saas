/**
 * KUYRUK ÖLÇÜM BÜTÜNLÜĞÜ — 2026-08-22 denetim bulgularının nöbetçisi.
 *
 * ⚠️⚠️ ORTAK SINIF: bu dosyadaki dört bulgu da "kod çalışıyor ama ÖLÇTÜĞÜ ŞEY
 *    yanlış" sınıfından. Kırmızı bir test yok, patlayan bir uç yok; yalnız
 *    panelde yanlış sayı ve o sayıya bakıp yanlış yere koşan bir ekip.
 *
 * ⚠️ `services/queue/index.js` ve `worker.js` BU DOSYADA IMPORT EDİLMİYOR:
 *    ikisi de yüklenince Redis'e bağlanıyor ve süit hermetik (test/setup.js).
 *    O ikisinin değişmezleri kaynak metninden sınanıyor; `jobTracker` sahte
 *    Prisma üzerinden GERÇEKTEN çalıştırılıyor.
 */
import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import prisma from '../services/db/prisma.js';
import { setTrackerStatus } from '../services/queue/jobTracker.js';

const KOK = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const oku = (p) => readFileSync(path.join(KOK, p), 'utf8');

beforeEach(() => { prisma.__reset(); });

const bekle = (ms) => new Promise((r) => setTimeout(r, ms));

/* ═══════ 1) Başlama damgası yeniden denemede EZİLMİYOR ═══════ */

test('⚠️⚠️ `startedAt` YALNIZ İLK `ACTIVE` geçişinde yazılıyor', async () => {
  /* Eski kod `status === 'ACTIVE'` gördüğü HER seferde damgayı üzerine
     yazıyordu; `worker.js` her BullMQ DENEMESİNDE `ACTIVE` yazıyor. Ölçülen
     sonuç: 5 denemeli bir CITATION_SCAN'de damga, önceki denemelerin çalışma
     süresi + backoff kadar ileri kayıyordu.
     Bu doğrudan `slo.js`teki `is-baslama-p95`i kirletiyor: çalışma medyanı
     486 sn, hedef 300 sn. Tek bir yeniden deneme o işi tek başına ihlale
     sokuyor ve panel "kuyruk beklemesi ihlal" diyor; oysa ölçtüğü şey kuyruk
     beklemesi DEĞİL. */
  prisma.__seed('jobQueueTracker', [{
    id: 'j1', jobType: 'CITATION_SCAN', status: 'PENDING',
    createdAt: new Date(), updatedAt: new Date(), startedAt: null,
  }]);

  await setTrackerStatus('j1', 'ACTIVE');
  const ilk = (await prisma.jobQueueTracker.findUnique({ where: { id: 'j1' } })).startedAt;
  assert.ok(ilk instanceof Date, 'ilk ACTIVE geçişinde damga yazılmadı');

  await bekle(5);
  await setTrackerStatus('j1', 'ACTIVE'); // 2. deneme
  await bekle(5);
  await setTrackerStatus('j1', 'ACTIVE'); // 3. deneme
  const son = (await prisma.jobQueueTracker.findUnique({ where: { id: 'j1' } })).startedAt;

  assert.equal(son.getTime(), ilk.getTime(),
    `damga yeniden denemede kaydı (${ilk.toISOString()} -> ${son.toISOString()}); is-baslama-p95 kirleniyor`);
});

test('durum geçişleri damgadan bağımsız çalışıyor (aşırı düzeltme yok)', async () => {
  prisma.__seed('jobQueueTracker', [{
    id: 'j2', jobType: 'CITATION_SCAN', status: 'PENDING',
    createdAt: new Date(), updatedAt: new Date(), startedAt: null,
  }]);
  await setTrackerStatus('j2', 'ACTIVE');
  await setTrackerStatus('j2', 'COMPLETED');
  const s = await prisma.jobQueueTracker.findUnique({ where: { id: 'j2' } });
  assert.equal(s.status, 'COMPLETED');
  assert.ok(s.startedAt instanceof Date, 'damga sonraki geçişte silindi');
});

test('⚠️ `ACTIVE` OLMAYAN geçiş damga YAZMIYOR', async () => {
  /* Damga "worker işi aldı" anlamına geliyor; başka bir geçiş onu üretemez. */
  prisma.__seed('jobQueueTracker', [{
    id: 'j3', jobType: 'CITATION_SCAN', status: 'PENDING',
    createdAt: new Date(), updatedAt: new Date(), startedAt: null,
  }]);
  await setTrackerStatus('j3', 'FAILED', { errorLog: 'x' });
  const s = await prisma.jobQueueTracker.findUnique({ where: { id: 'j3' } });
  assert.equal(s.startedAt, null, 'hiç başlamamış işe başlama damgası yazıldı');
});

/* ═══════ 2) Öncelik hesabı işin KENDİSİNİ saymıyor ═══════ */

test('⚠️⚠️ bekleyen iş sayımı izleyici AÇILMADAN ÖNCE yapılıyor', () => {
  /* `bekleyenIsSayisi` `status: 'PENDING'` sayıyor ve izleyici satırı PENDING
     açılıyor; sayım sonraya kalınca iş kendini sayıyordu. Ölçüldü: ilk manuel
     tarama `priority = 202` alıyordu (SINIF.MANUEL = 200 beklenir), bomboş bir
     workspace'in ilk taraması `102` (SINIF.ILK_TARAMA = 100 beklenir). */
  const s = oku('services/queue/index.js');
  const sayim = s.indexOf('bekleyenIsSayisi(db, data.workspaceId)');
  const izleyici = s.indexOf("createTrackerFn('CITATION_SCAN'");
  assert.ok(sayim > 0 && izleyici > 0, 'beklenen çağrılar bulunamadı');
  assert.ok(sayim < izleyici,
    'bekleyen iş sayımı izleyiciden SONRA: iş kendini sayıyor, ceza tabanı kayıyor');
});

/* ═══════ 3) `queue.add` patlarsa izleyici sızmıyor ═══════ */

test('⚠️⚠️ `queue.add` fırlatırsa izleyici KAPATILIYOR (kalıcı PENDING yok)', () => {
  /* Satır `add`den önce açılıyor; Redis düştüğünde satır sonsuza kadar PENDING
     kalıyordu. `retention.js` PENDING'i bilerek silmiyor. İki bedeli:
       1. `bekleyenIsSayisi` çöp satırları sayıyor, o workspace'in TÜM manuel
          taramaları kalıcı olarak rakip-taraması sınıfının tabanına düşüyor;
       2. `dailyScanHeartbeat` "iş açılmış" diye gerçek günlük taramayı atlıyor.
     ⚠️ 2026-08-28: gövde `izleyiciliEkle` yardımcısına taşındı. Eski hâli
        `let addedJob;` dizesini arıyordu, yani TEK kuyruğu ve YAZIMI kolluyordu;
        kardeş beş kuyrukta kural hiç yoktu ve nöbetçi bunu göremiyordu.
        DAVRANIŞ nöbetçisi artık `test/kuyruk-izleyici-sizintisi.test.js`te
        (altı kuyruk, gerçek çağrı, sahte kuyruk). Burada kalan iddia YAPISAL. */
  const s = oku('services/queue/index.js');
  const i = s.indexOf('async function izleyiciliEkle(');
  assert.ok(i > 0, '`izleyiciliEkle` yardımcısı yok: kural altı yere kopyalanmış olabilir');
  const blok = s.slice(i, i + 900);
  assert.match(blok, /catch \(err\)/, '`add` hatası yakalanmıyor');
  assert.match(blok, /setTrackerStatusFn\(trackerId, 'FAILED'/,
    'add patladığında izleyici kapatılmıyor: kalıcı PENDING sızıntısı');
  assert.match(blok, /throw err/, 'hata yutuluyor: çağıran işin açıldığını sanır');
});

test('⚠️⚠️ HİÇBİR enqueue fonksiyonu `queue.add`i DOĞRUDAN çağırmıyor', () => {
  /* ⚠️⚠️ ASIL KORUMA BU: 2026-08-22'de kural yalnız `enqueueCitationScan`a
     yazıldı ve kardeş BEŞ fonksiyonda unutuldu. Kopyalanabilir bir kural,
     yedincisinde yine unutulur. Yeni bir kuyruk eklendiğinde `queue.add`i
     doğrudan çağırmak bu testi kırar.
     ⚠️ `enqueueDLQ` MUAF ve gerekçesi kaynakta yazılı: yeni izleyici satırı
        açmıyor, orijinal işin satırını worker zaten FAILED yazıyor. */
  const s = oku('services/queue/index.js').replace(/\/\*[\s\S]*?\*\//g, '');
  const parcalar = s.split(/export async function /).slice(1);
  assert.ok(parcalar.length >= 6, `beklenen >=6 enqueue fonksiyonu, bulunan ${parcalar.length}`);
  const kacaklar = [];
  for (const parca of parcalar) {
    const ad = (parca.match(/^(\w+)/) || [])[1] || '?';
    if (ad === 'enqueueDLQ') continue;
    if (/\w+\.add\(/.test(parca)) kacaklar.push(ad);
  }
  assert.deepEqual(kacaklar, [],
    `bu fonksiyon(lar) yardımcıyı atlıyor, \`add\` patlarsa izleyici PENDING sızar: ${kacaklar.join(', ')}`);
});

/* ═══════ 4) İzlem zinciri dinleyicilerde ve nöbette kopmuyor ═══════ */

test('⚠️⚠️ worker `completed`/`failed` dinleyicileri izlem bağlamında koşuyor', () => {
  /* BullMQ olayları işlemci promise'i ÇÖZÜLDÜKTEN sonra, kendi async
     bağlamında yayıyor; AsyncLocalStorage kapsamı orada bitmiş oluyor. Ölçüldü:
     processor içinde izlemId dolu, iki dinleyicide de null. Sonucu, zincirin
     EN ÇOK ARANAN satırı (`iş BAŞARISIZ` + stack) kimliksiz kalıyordu. */
  const s = oku('services/queue/worker.js');
  assert.match(s, /worker\.on\('completed',[^\n]*izlemIle\(/,
    'completed dinleyicisi bağlam dışında: tamamlanma satırları kimliksiz');
  assert.match(s, /izlemIle\(olayBaglami\(job\), \(\) => failedDinleyicisi/,
    'failed dinleyicisi bağlam dışında: HATA satırı kimliksiz kalıyor');
});

test('⚠️ nöbet/cron turları kendi izlem bağlamını açıyor', () => {
  /* Bağlam açılmayınca `createTracker` izleyiciye `izlemId: null` yazıyor ve
     worker kendine YENİ kimlik üretiyor: paneldeki kimlik ile logdaki kimlik
     farklı oluyor. Hacmin çoğunu üreten yol tam da burası. */
  const s = oku('services/scheduler/agentHeartbeat.js');
  assert.match(s, /function nobetTuru\(/, 'nöbet turu sarmalayıcısı yok');
  for (const ad of ['haftalik-nobet', 'gunluk-tarama', 'studio-nobeti']) {
    assert.ok(s.includes(`nobetTuru('${ad}'`), `${ad} bağlam açmıyor`);
  }
});
