/**
 * TEK ÇEKİMDE AY UZATMASI: TAŞMA KIRPILIYOR MU.
 *
 * ⚠️⚠️ NEDEN VAR (08-31, doğrudan para kaybı). `tekCekimSuresiniUzat` süreyi
 *    `setMonth(getMonth() + n)` ile uzatıyordu. JavaScript'te bu çağrı hedef
 *    ayda OLMAYAN bir güne denk gelince İLERİ sarıyor, geri değil:
 *      31 Ağu + 1 ay -> 1 Eki   (takvim farkı 2 ay)
 *      31 Oca + 1 ay -> 3 Mar   (takvim farkı 2 ay)
 *      29 Oca + 1 ay -> 1 Mar
 *    Yani ayın 29-31'inde ödeme yapan müşteri, ödemediği bir ayın erişimini
 *    alıyordu. Yılda sekiz gün (29-31 Oca · 31 Mar · 31 May · 31 Ağu ·
 *    31 Eki · 31 Ara), kabaca her kırk ödemeden biri.
 *
 * ⚠️⚠️ BU NÖBETÇİ NEDEN AYRI BİR DOSYA. Hata `test/tek-cekim-callback-yarisi`
 *    içinde ORTAYA ÇIKTI ama oradaki iddia BUGÜNÜN tarihine bakıyor
 *    (`new Date()`), yani kusuru yılda yalnız sekiz gün yakalayabiliyor;
 *    30 Ağustos'ta süit yeşildi, 31 Ağustos'ta kırmızıya döndü. Bu dosya
 *    tarihi ENJEKTE ediyor (`simdi`), yani her gün aynı şeyi ölçüyor.
 *    ⚠️ Ders: para/tarih hesabını "bugün"e bakan bir iddiayla kollamak,
 *       kusurun kendisi kadar tehlikeli bir yanlış güven üretiyor.
 *
 * ⚠️ TERS YÖNDE AŞIRI DÜZELTME DE SINANIYOR: 12 aylık paket 31 Ağustos'ta
 *    alındığında hedef gün ZATEN var (31 Ağustos), kırpma orayı bozmamalı.
 */

import { afterEach, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import prisma from '../services/db/prisma.js';
import { tekCekimSuresiniUzat } from '../services/billing/planExpiry.js';

const WS = 'ws-ay-tasmasi';

beforeEach(() => {
  prisma.__reset();
  prisma.__seed('workspace', [
    { id: WS, name: 'Ay taşması', plan: 'FREE', planPaidUntil: null, planSource: null, planPackageId: null },
  ]);
});
afterEach(() => { prisma.__reset(); });

/** `a`dan `b`ye takvim ayı farkı. */
function ayFarki(a, b) {
  return (b.getFullYear() - a.getFullYear()) * 12 + (b.getMonth() - a.getMonth());
}

const DURUMLAR = [
  { ad: '31 Ağustos + 1 ay', gun: '2026-08-31T12:00:00.000Z', ay: 1, beklenenGun: 30, beklenenAy: 8 },
  { ad: '31 Ocak + 1 ay', gun: '2026-01-31T12:00:00.000Z', ay: 1, beklenenGun: 28, beklenenAy: 1 },
  { ad: '29 Ocak + 1 ay', gun: '2026-01-29T12:00:00.000Z', ay: 1, beklenenGun: 28, beklenenAy: 1 },
  { ad: '31 Mart + 1 ay', gun: '2026-03-31T12:00:00.000Z', ay: 1, beklenenGun: 30, beklenenAy: 3 },
  { ad: '31 Ağustos + 3 ay', gun: '2026-08-31T12:00:00.000Z', ay: 3, beklenenGun: 30, beklenenAy: 10 },
];

for (const d of DURUMLAR) {
  test(`⚠️⚠️ ${d.ad}: fazladan ay VERİLMİYOR`, async () => {
    const simdi = new Date(d.gun);
    const { planPaidUntil } = await tekCekimSuresiniUzat(
      WS, { plan: 'PRO', ayAdedi: d.ay, packageId: 'test' }, { simdi },
    );
    assert.equal(
      ayFarki(simdi, planPaidUntil),
      d.ay,
      `${d.ad}: ${ayFarki(simdi, planPaidUntil)} ay verilmiş, ${d.ay} olmalıydı.\n`
      + `Bitiş: ${planPaidUntil.toISOString()}\n`
      + 'Müşteri ödemediği bir ayın erişimini alıyor; `setMonth` taşmayı İLERİ sarıyor, kırpılmalı.',
    );
    assert.equal(planPaidUntil.getDate(), d.beklenenGun, `${d.ad}: ayın son gününe kırpılmamış`);
    assert.equal(planPaidUntil.getMonth(), d.beklenenAy, `${d.ad}: yanlış aya düşmüş`);
  });
}

test('⚠️ AŞIRI DÜZELTME YOK: hedef gün ZATEN varsa kırpma dokunmuyor', async () => {
  /* 12 aylık paket 31 Ağustos'ta alınınca hedef gün de 31 Ağustos ve o gün
     var; kırpma burayı bir gün geri çekseydi müşteri ödediği süreyi
     alamazdı. Kusurun aynası, aynı ağırlıkta. */
  const simdi = new Date('2026-08-31T12:00:00.000Z');
  const { planPaidUntil } = await tekCekimSuresiniUzat(
    WS, { plan: 'PRO', ayAdedi: 12, packageId: 'test' }, { simdi },
  );
  assert.equal(ayFarki(simdi, planPaidUntil), 12, 'yıllık pakette süre eksilmiş');
  assert.equal(planPaidUntil.getDate(), 31, 'hedef gün varken bir gün geri çekilmiş: müşteri ödediği süreyi alamıyor');

  /* ⚠️ İKİNCİ ÇAĞRI TEMİZ WORKSPACE İSTİYOR: yukarıdaki çağrı `planPaidUntil`i
     2027'ye taşıdı ve süre BİRİKTİĞİ için ikinci çağrı oradan devam ederdi.
     İlk yazımda bu atlanmıştı ve test haksız yere kırmızı verdi; ürün doğruydu. */
  prisma.__reset();
  prisma.__seed('workspace', [
    { id: WS, name: 'Ay taşması', plan: 'FREE', planPaidUntil: null, planSource: null, planPackageId: null },
  ]);
  const kisa = new Date('2026-02-28T12:00:00.000Z');
  const r2 = await tekCekimSuresiniUzat(
    WS, { plan: 'PRO', ayAdedi: 1, packageId: 'test' }, { simdi: kisa },
  );
  assert.equal(r2.planPaidUntil.getDate(), 28, '28 Şubat + 1 ay 28 Mart olmalı; kırpma buraya dokunmamalı');
});

test('⚠️ SÜRE BİRİKİYOR: mevcut bitiş ileri tarihliyse onun üstüne ekleniyor', async () => {
  /* Kırpma, süre birikiminin ÜSTÜNDE çalışıyor. Bu iddia olmadan kırpmayı
     "her zaman bugünden say" diye yazmak da testi geçerdi ve müşteri kalan
     süresini kaybederdi. */
  const mevcut = new Date('2026-10-31T12:00:00.000Z');
  prisma.__reset();
  prisma.__seed('workspace', [
    { id: WS, name: 'Ay taşması', plan: 'PRO', planPaidUntil: mevcut, planSource: 'ONE_TIME', planPackageId: 'test' },
  ]);
  const simdi = new Date('2026-08-31T12:00:00.000Z');
  const { planPaidUntil } = await tekCekimSuresiniUzat(
    WS, { plan: 'PRO', ayAdedi: 1, packageId: 'test' }, { simdi },
  );
  assert.equal(ayFarki(mevcut, planPaidUntil), 1, 'yeni ay mevcut bitişin üstüne eklenmemiş');
  assert.equal(planPaidUntil.getDate(), 30, '31 Ekim + 1 ay 30 Kasım olmalı');
});
