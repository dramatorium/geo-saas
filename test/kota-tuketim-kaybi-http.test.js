/**
 * AYNI ŞÜPHE, İKİNCİ YÜZEY: senkron HTTP ucunda (`middleware/usageSettle.js`)
 * tüketim patlarsa üretim BEDAVA mı sayılıyor?
 *
 * ZİNCİR: `usageGuard` rezerve eder → handler üretir ve 201 gönderir (LLM parası
 * yandı) → `settleUsage` YANIT GÖNDERİLDİKTEN SONRA `consumeUsageReservation`
 * çağırır. Tüketim `serializable()` içinde koşuyor ve YALNIZ P2034 (write
 * conflict) için 3 kez deniyor, üçüncüde FIRLATIYOR.
 *
 * ÖLÇÜM 1 (08-14 21:09, o anki kodla koşturuldu): şekil GERÇEKTİ. Fırtınada
 *   `usageEvent` 0, rezervasyon RESERVED, 6 saatlik süpürme RELEASED yazıyor,
 *   aylık kotadan 0 düşülüyordu; 5 ardışık olayda 5 üretim, 0 kota (üst sınır yok).
 *   Yani Boost tarafında ölçülen "bedava üretim" HTTP ucunda da açıktı.
 *
 * ⚠️ ÖLÇÜM 2 (aynı gün, birkaç dakika sonra): KALICI ÇÖZÜM PARALEL AJANDAN GELDİ
 *   (`services/billing/usageService.js`, benim dosyam değil): tüketim hatası artık
 *   rezervasyonda DAMGALANIYOR (`consumeFailedAt`) ve borç taraması
 *   (`settlePendingConsumptions`) onu RELEASED değil CONSUMED yazıyor; 72 saat
 *   kapatılamazsa müşteri lehine vazgeçiliyor. Bu dosya artık ESKİ YÖNÜ değil
 *   İKİ KATMANIN BİRLİKTE ÇALIŞTIĞINI kilitliyor: HTTP ucundaki kayıp borç olarak
 *   yakalanıyor mu, ve `settleUsage`ın tekrar denemesi o mekanizmayı bozuyor mu.
 *
 * BU TURDA `usageSettle`TA DEĞİŞEN: tüketim tek denemede bırakılmıyor (3 deneme,
 * aralarında bekleme, yanıt zaten gönderildiği için kullanıcıyı bekletmiyor) ve
 * kalıcı kayıp SESSİZ değil. Tekrar GÜVENLİ: tüketim idempotent, damga yalnız
 * İLK hatada yazılıyor, `UsageEvent.reservationId` unique.
 */

import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import prisma from '../services/db/prisma.js';
import { usageGuard } from '../middleware/usageGuard.js';
import { settleUsage } from '../middleware/usageSettle.js';
import { USAGE_OPERATIONS, getWorkspaceUsage, sweepStaleReservations } from '../services/billing/usageService.js';
import { mockReq, mockRes, runMiddleware } from './helpers/http.js';

const WS = 'ws-settle';
const TENANT = 'tnt-settle';
// Testte gerçek beklemeyi atla (davranış aynı, süre 0).
const hemen = async () => {};

beforeEach(() => {
  prisma.__reset();
  prisma.__seed('workspace', [{ id: WS, name: 'Settle WS', plan: 'PRO' }]);
  prisma.__seed('tenant', [{ id: TENANT, name: 'T', url: 'https://settle.example', workspaceId: WS }]);
});

/** Prisma'nın serialization-conflict hatası (P2034). */
function p2034() {
  const err = new Error('Transaction failed due to a write conflict');
  err.code = 'P2034';
  return err;
}

/**
 * Serializable işlemleri sıraya göre çakıştırır.
 * @param {number} ilkGecerliSayisi kaç Serializable işlem NORMAL koşsun
 * @param {number|null} tekrarNormaleDon bu sıradan sonra tekrar normale dön (null = hep çakış)
 */
function serializableCakistir(ilkGecerliSayisi, tekrarNormaleDon = null) {
  const gercek = prisma.$transaction;
  let sira = 0;
  prisma.$transaction = async (fn, opts) => {
    if (opts?.isolationLevel !== 'Serializable') return gercek(fn, opts);
    sira += 1;
    if (sira > ilkGecerliSayisi && (tekrarNormaleDon === null || sira <= tekrarNormaleDon)) throw p2034();
    return gercek(fn, opts);
  };
  return () => { prisma.$transaction = gercek; };
}

/** usageGuard ile rezervasyon açıp isteği döndürür. */
async function rezervasyonluIstek() {
  const req = mockReq({ user: { role: 'CLIENT', workspaceId: WS }, params: { tenantId: TENANT } });
  const err = await runMiddleware(usageGuard(USAGE_OPERATIONS.CONTENT_DRAFT), req, mockRes());
  assert.equal(err, undefined, 'kapı açık olmalı (PRO)');
  assert.ok(req.usageReservation?.id);
  return req;
}

/** Üretim yapan ve 201 gönderen sahte handler (LLM yerine sayaç). */
function uretimHandler(sayac) {
  return async (_req, res) => {
    sayac.uretim += 1;
    res.status(201).json({ error: false, drafts: ['taslak-1', 'taslak-2'] });
  };
}

test('P2034 fırtınası: yanıt 201, kayıp BORÇ olarak damgalanıyor (eski kodda sessizce bedavaydı)', async () => {
  const req = await rezervasyonluIstek();
  const reservationId = req.usageReservation.id;
  const res = mockRes();
  const sayac = { uretim: 0 };

  // Rezervasyon zaten yazıldı (1 Serializable); bundan sonraki TÜM tüketim
  // denemeleri çakışsın.
  const geriAl = serializableCakistir(0);
  try {
    await settleUsage(uretimHandler(sayac), { bekle: hemen })(req, res, () => {});
  } finally {
    geriAl();
  }

  // 1) Müşteri ürünü ALDI ve 201 gördü (tüketim hatası yanıtı değiştirmez).
  assert.equal(sayac.uretim, 1);
  assert.equal(res.statusCode, 201);

  // 2) Kullanım kaydı henüz yok AMA borç damgalı: kayıp izlenebilir.
  assert.equal(await prisma.usageEvent.count(), 0);
  const rez = await prisma.usageReservation.findUnique({ where: { id: reservationId } });
  assert.equal(rez.status, 'RESERVED');
  assert.ok(
    rez.consumeFailedAt,
    'ESKİ KODDA HİÇBİR İZ YOKTU: rezervasyon damgasız kalıyor ve süpürme onu bedava bırakıyordu',
  );
  assert.match(rez.consumeFailReason, /P2034/);

  // 3) Süpürme artık ÖNCE borcu kapatıyor: üretim geç de olsa faturalanıyor.
  const birakilan = await sweepStaleReservations({ now: Date.now() + 7 * 60 * 60 * 1000 });
  assert.equal(birakilan, 0, 'damgalı satır toplu bırakmaya girmemeli');
  const usage = await getWorkspaceUsage(WS);
  assert.equal(usage.contentDrafts.used, 1, 'ESKİ KODDA 0 İDİ (bedava üretim)');
  assert.equal(usage.contentDrafts.remaining, 29);
});

test('tekrarlanan tüketim hatası kotayı AŞINDIRMIYOR (5 üretim = 5 kota)', async () => {
  const KOSU = 5;
  const sayac = { uretim: 0 };
  for (let i = 0; i < KOSU; i += 1) {
    // eslint-disable-next-line no-await-in-loop
    const req = await rezervasyonluIstek();
    const geriAl = serializableCakistir(0);
    try {
      // eslint-disable-next-line no-await-in-loop
      await settleUsage(uretimHandler(sayac), { bekle: hemen })(req, mockRes(), () => {});
    } finally {
      geriAl();
    }
  }

  assert.equal(sayac.uretim, KOSU);
  await sweepStaleReservations({ now: Date.now() + 7 * 60 * 60 * 1000 });
  const usage = await getWorkspaceUsage(WS);
  assert.equal(usage.contentDrafts.used, KOSU, `ESKİ KODDA 0 İDİ: ${KOSU} üretimin hiçbiri düşmüyordu`);
  assert.equal(usage.contentDrafts.remaining, 30 - KOSU);
});

/* ⚠️ TEKRAR DENEMESİ BORÇ MEKANİZMASINI BOZMUYOR MU: damga İLK hatada yazılıyor,
   ikinci denemem başarılı olursa satır CONSUMED oluyor ve damga eskimiş kalıyor.
   Borç taraması `status:'RESERVED'` süzdüğü için o satıra bir daha DOKUNMAZ; yani
   çift ücret yok. İki katmanın birlikte çalıştığını kilitleyen tek test bu. */
test('tekrar denemesi başarılı olursa borç taraması ÇİFT ÜCRET yazmıyor', async () => {
  const req = await rezervasyonluIstek();
  const reservationId = req.usageReservation.id;
  const geriAl = serializableCakistir(0, 3); // yalnız ilk tüketim çağrısı çakışsın
  try {
    await settleUsage(uretimHandler({ uretim: 0 }), { bekle: hemen })(req, mockRes(), () => {});
  } finally {
    geriAl();
  }

  const rez = await prisma.usageReservation.findUnique({ where: { id: reservationId } });
  assert.equal(rez.status, 'CONSUMED');
  assert.ok(rez.consumeFailedAt, 'ilk hatanın damgası satırda kalır (tarihsel iz)');

  await sweepStaleReservations({ now: Date.now() + 7 * 60 * 60 * 1000 });
  assert.equal(await prisma.usageEvent.count({ where: { reservationId } }), 1);
  assert.equal((await getWorkspaceUsage(WS)).contentDrafts.used, 1);
});

/* ─────────────── BU TURUN DÜZELTMESİ: GEÇİCİ ÇAKIŞMA ARTIK KURTARILIYOR ─────────────── */

test('geçici P2034: ikinci denemede tüketim kapanıyor (ESKİ KODDA KAYIPTI)', async () => {
  const req = await rezervasyonluIstek();
  const reservationId = req.usageReservation.id;
  const sayac = { uretim: 0 };

  /* İlk tüketim çağrısının ÜÇ iç denemesi de çakışsın (consumeUsageReservation
     kendi içinde 3 kez deniyor), sonrası normale dönsün: gerçekçi "kısa süreli
     kilit fırtınası" senaryosu. */
  const geriAl = serializableCakistir(0, 3);
  try {
    await settleUsage(uretimHandler(sayac), { bekle: hemen })(req, mockRes(), () => {});
  } finally {
    geriAl();
  }

  const rez = await prisma.usageReservation.findUnique({ where: { id: reservationId } });
  assert.equal(rez.status, 'CONSUMED', 'ESKİ KOD TEK DENEME YAPIYORDU: rezervasyon RESERVED kalıyordu');
  assert.equal(await prisma.usageEvent.count(), 1, 'kullanım TAM OLARAK bir kez yazılmalı');
  const usage = await getWorkspaceUsage(WS);
  assert.equal(usage.contentDrafts.used, 1);
  assert.equal(usage.contentDrafts.remaining, 29);
});

test('tekrar denemesi ÇİFT ÜCRET yazmıyor (idempotent tüketim)', async () => {
  const req = await rezervasyonluIstek();
  const reservationId = req.usageReservation.id;

  // Aynı istek iki kez kapatılırsa (tekrar/yeniden deneme), tek kullanım kaydı.
  await settleUsage(async (_r, res) => res.status(201).json({ error: false }), { bekle: hemen })(req, mockRes(), () => {});
  await settleUsage(async (_r, res) => res.status(201).json({ error: false }), { bekle: hemen })(req, mockRes(), () => {});

  assert.equal(await prisma.usageEvent.count({ where: { reservationId } }), 1);
  const usage = await getWorkspaceUsage(WS);
  assert.equal(usage.contentDrafts.used, 1, 'ikinci kapanış ücret YAZMAMALI');
});

/* ─────────────────────────── YÖNÜ KİLİTLE ─────────────────────────── */

test('YÖN: kalıcı tüketim hatası kullanıcıyı CEZALANDIRMAZ (5xx yok, ücret yok)', async () => {
  const req = await rezervasyonluIstek();
  const res = mockRes();
  const geriAl = serializableCakistir(0);
  let firlatti = false;
  try {
    await settleUsage(uretimHandler({ uretim: 0 }), { bekle: hemen })(req, res, () => {});
  } catch {
    firlatti = true;
  } finally {
    geriAl();
  }
  assert.equal(firlatti, false, 'yanıt gönderildikten sonra fırlatmak Express\'te "headers already sent" üretir');
  assert.equal(res.statusCode, 201);
});

test('YÖN: handler patlarsa rezervasyon BIRAKILIR (para alındı ürün yok olmasın)', async () => {
  const req = await rezervasyonluIstek();
  const reservationId = req.usageReservation.id;
  await assert.rejects(
    () => settleUsage(async () => { throw new Error('LLM patladı'); }, { bekle: hemen })(req, mockRes(), () => {}),
    /LLM patladı/,
  );
  const rez = await prisma.usageReservation.findUnique({ where: { id: reservationId } });
  assert.equal(rez.status, 'RELEASED');
  assert.equal((await getWorkspaceUsage(WS)).contentDrafts.remaining, 30);
});
