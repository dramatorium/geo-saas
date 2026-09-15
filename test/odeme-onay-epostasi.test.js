/**
 * ÖDEME ONAY E-POSTASI.
 *
 * ⚠️⚠️ NEDEN VAR (08-18). Ödeme başarılı olduğunda müşteriye HİÇBİR ŞEY
 *    gitmiyordu. Teşekkür sayfası tutarı gösteriyor ama tek kullanımlık ve
 *    15 dakikalık bir jetonla açılıyor: sekme kapanınca müşterinin elinde
 *    yazılı hiçbir şey kalmıyordu.
 *
 * ⚠️⚠️ EN ÖNEMLİ İDDİA: E-POSTA HATASI ÖDEME AKIŞINI BOZMUYOR. SMTP
 *    tökezlediği için fırlatmak, para alınmış ve plan verilmiş bir ödemeyi
 *    geri almak olurdu. Bu, ürünün en pahalı hata sınıfı olurdu.
 *
 * ⚠️ İKİNCİ İDDİA: BU BİR FATURA DEĞİL ve metin bunu söylüyor. Fatura ayrı
 *    bir yasal belge, elle kesiliyor. E-postanın fatura yerine geçtiğini ima
 *    etmesi yanlış olurdu.
 */

import { beforeEach, mock, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import prisma from '../services/db/prisma.js';
import { renderOdemeOnayEmail } from '../services/email/templates.js';
import { buildMailOptions } from '../services/mailer.js';
import { odemeOnayiGonder, tutarYazisi, tarihYazisi } from '../services/billing/odemeBildirimi.js';

const WS = 'ws-bildirim';

function odemeEkle({ id = 'pay-b', status = 'PAID', packageId = 'yapay-zeka-danismanlik', amount = 9000 } = {}) {
  prisma.__seed('payment', [{
    id, workspaceId: WS, provider: 'iyzico', providerRef: `ref-${id}`,
    packageId, billingType: 'SUBSCRIPTION', amount, currency: 'TRY',
    status, planGranted: status === 'PAID' ? 'PRO' : null,
    paidAt: status === 'PAID' ? new Date('2026-08-18T10:00:00.000Z') : null,
    createdAt: new Date('2026-08-18T10:00:00.000Z'),
  }]);
  return prisma.payment.findUnique({ where: { id } });
}

beforeEach(() => {
  prisma.__reset();
  prisma.__seed('workspace', [{ id: WS, name: 'W', plan: 'PRO', planSource: 'SUBSCRIPTION' }]);
  prisma.__seed('user', [{
    id: 'u-sahip', email: 'sahip@ornek.com', workspaceId: WS,
    role: 'CLIENT', sessionVersion: 0, createdAt: new Date('2026-01-01T00:00:00.000Z'),
  }]);
  mock.restoreAll();
});

/* ─────────────── şablon ─────────────── */

test('SABLON: paket, tutar, tarih ve odeme numarasi metinde', () => {
  const m = renderOdemeOnayEmail({
    paketAdi: 'SEO + AI SEO Paketi', tutarYazi: '₺9.000',
    tarihYazi: '18 Ağustos 2026', odemeKimligi: 'pay_abc',
  });

  for (const parca of ['SEO + AI SEO Paketi', '₺9.000', '18 Ağustos 2026', 'pay_abc']) {
    assert.ok(m.text.includes(parca), `duz metinde eksik: ${parca}`);
    assert.ok(m.html.includes(parca), `HTML de eksik: ${parca}`);
  }
});

test('⚠️⚠️ SABLON: "bu bir fatura degildir" YAZIYOR', () => {
  /* E-postanın fatura yerine geçtiğini ima etmesi yanlış olurdu; fatura ayrı
     bir yasal belge ve elle kesiliyor. */
  const m = renderOdemeOnayEmail({
    paketAdi: 'X', tutarYazi: '₺1', tarihYazi: 'bugün', odemeKimligi: 'p1',
  });
  assert.match(m.text, /fatura değildir/i);
  assert.match(m.html, /fatura değildir/i);
});

test('⚠️ SABLON: KDV DAHIL yaziyor (odeme ekraniyla ayni cumle)', () => {
  /* Fiyatlar KDV dahil (08-18 kararı). Ayrışırsa müşteri iki farklı sayı
     görür. */
  const m = renderOdemeOnayEmail({
    paketAdi: 'X', tutarYazi: '₺9.000', tarihYazi: 'bugün', odemeKimligi: 'p1',
  });
  assert.match(m.text, /KDV dahil/);
});

test('⚠️ SABLON: SURE SOZU VERMIYOR', () => {
  /* "24 saat içinde" gibi bir cümle tutamayacağımız taahhüt olurdu: fatura
     kesimi SMS imzası ve operatörün müsaitliğine bağlı. */
  const m = renderOdemeOnayEmail({
    paketAdi: 'X', tutarYazi: '₺1', tarihYazi: 'bugün', odemeKimligi: 'p1',
  });
  assert.ok(!/\d+\s*(saat|gün|iş günü) içinde/i.test(m.text), 'metin sure sozu veriyor');
  assert.match(m.text, /hazırlanıyor/);
});

test('⚠️⚠️ SABLON: YENILEMEDE paranin NEDEN cekildigi soyleniyor', () => {
  /* Aboneliğini unutmuş müşteriye yalnız "ödemeniz alındı" demek yetmiyor;
     söylemezsek itiraz ve iade talebi üretir. */
  const ilk = renderOdemeOnayEmail({ paketAdi: 'X', tutarYazi: '₺1', tarihYazi: 'b', odemeKimligi: 'p' });
  const yen = renderOdemeOnayEmail({ paketAdi: 'X', tutarYazi: '₺1', tarihYazi: 'b', odemeKimligi: 'p', yenileme: true });

  assert.match(yen.subject, /yenilendi/i);
  assert.match(yen.text, /yenilendi/i);
  assert.notEqual(yen.text, ilk.text, 'yenileme ile ilk odeme ayni metni kullaniyor');
});

test('SABLON: HTML kacisi yapiliyor', () => {
  const m = renderOdemeOnayEmail({
    paketAdi: '<script>alert(1)</script>', tutarYazi: '₺1', tarihYazi: 'b', odemeKimligi: 'p',
  });
  assert.ok(!m.html.includes('<script>alert'), 'paket adi HTML olarak gomulmus');
  assert.match(m.html, /&lt;script&gt;/);
});

test('SABLON: bos alanlar satir olarak BASILMIYOR', () => {
  /* "Tutar: " diye boş bir satır, hata gibi görünür. */
  const m = renderOdemeOnayEmail({ paketAdi: 'X', tutarYazi: null, tarihYazi: null, odemeKimligi: 'p' });
  assert.ok(!m.text.includes('Tutar:'), 'bos tutar satiri basilmis');
  assert.ok(!m.html.includes('>Tarih<'), 'bos tarih satiri basilmis');
});

/* ─────────────── doğru mailer işlevi ─────────────── */

test('⚠️⚠️ MAILER: `sendEmail` DEGIL `sendRawEmail` kullaniliyor', () => {
  /* `sendEmail` gövdeyi KOŞULSUZ `renderAuthEmail`den geçiriyor: ödeme onayı
     sessizce "Okami bildirimi" şablonuna dönüşür ve müşteri paket/tutar
     görmez. Belirtisi sinsi, e-posta gider ama yanlış içerikle.
     ⚠️ İlk yazımda `buildMailOptions`a hazır-gövde dalı eklemiştim; gereksizdi,
        `sendRawEmail` zaten vardı. Bu test o yola geri dönülmesini engelliyor. */
  const kaynak = readFileSync(new URL('../services/billing/odemeBildirimi.js', import.meta.url), 'utf8');
  assert.match(kaynak, /sendRawEmail\(\{/, 'sendRawEmail cagrilmiyor');
  assert.ok(
    !/\bawait sendEmail\(/.test(kaynak),
    'sendEmail kullanilmis; govde auth sablonuna dusup paket/tutar kaybolur',
  );
});

test('MAILER: auth sablonu bozulmadi (regresyon)', () => {
  const mail = buildMailOptions({ to: 'a@b.com', purpose: 'verify-email', link: 'https://x/y' });
  assert.match(mail.subject, /doğrulama/i);
  assert.match(mail.html, /E-posta adresimi doğrula/);
});

/* ─────────────── biçimlendirme ─────────────── */

test('BICIM: tutar ve tarih Turkce yaziliyor', () => {
  assert.equal(tutarYazisi(9000, 'TRY'), '₺9.000');
  assert.equal(tutarYazisi('15000.00', 'TRY'), '₺15.000');
  assert.equal(tutarYazisi('abc'), null);
  assert.match(tarihYazisi(new Date('2026-08-18T10:00:00.000Z')), /2026/);
  assert.equal(tarihYazisi('gecersiz'), null);
});

/* ─────────────── gönderim ─────────────── */

test('GONDERIM: odenmis odemede e-posta gidiyor', async () => {
  const odeme = await odemeEkle();
  const sonuc = await odemeOnayiGonder(odeme);
  assert.equal(sonuc.gonderildi, true);
});

test('⚠️ GONDERIM: ODENMEMIS odemede GITMIYOR', async () => {
  /* Alınmamış bir parayı alınmış gibi duyurmak olurdu. */
  assert.equal((await odemeOnayiGonder(await odemeEkle({ id: 'p-pending', status: 'PENDING' }))).gonderildi, false);
  assert.equal((await odemeOnayiGonder(await odemeEkle({ id: 'p-failed', status: 'FAILED' }))).gonderildi, false);
});

test('⚠️⚠️ GONDERIM: HATA ODEME AKISINI BOZMUYOR', async () => {
  /* Bu dosyanın en önemli testi. SMTP tökezlediği için fırlatmak, para
     alınmış ve plan verilmiş bir ödemeyi geri almak olurdu. */
  const odeme = await odemeEkle();
  const bozukDb = { user: { findFirst: async () => { throw new Error('db down'); } } };

  const sonuc = await odemeOnayiGonder(odeme, { db: bozukDb });
  assert.equal(sonuc.gonderildi, false, 'hata firlatilmis, odeme akisi bozulur');
  assert.equal(sonuc.sebep, 'hata');
});

test('⚠️ GONDERIM: alici YOKSA sessizce geciliyor', async () => {
  /* Workspace'in kullanıcısı yoksa gönderecek adres de yok; fırlatmak yerine
     loglanıp geçiliyor. */
  prisma.__reset();
  prisma.__seed('workspace', [{ id: WS, name: 'W', plan: 'PRO', planSource: 'SUBSCRIPTION' }]);
  const odeme = await odemeEkle();

  const sonuc = await odemeOnayiGonder(odeme);
  assert.equal(sonuc.gonderildi, false);
  assert.equal(sonuc.sebep, 'alici-yok');
});

test('⚠️ GONDERIM: alici HESABI ACAN kullanici (en eski)', async () => {
  /* Ödeme bildirimi hesap sahibini ilgilendiriyor, sonradan davet edilmiş
     ekip üyesini değil. */
  prisma.__seed('user', [{
    id: 'u-yeni', email: 'yeni@ornek.com', workspaceId: WS,
    role: 'CLIENT', sessionVersion: 0, createdAt: new Date('2026-08-01T00:00:00.000Z'),
  }]);
  const odeme = await odemeEkle();

  let gidenAdres = null;
  const izleyenDb = {
    user: { findFirst: async (arg) => prisma.user.findFirst(arg).then((u) => { gidenAdres = u?.email; return u; }) },
  };
  await odemeOnayiGonder(odeme, { db: izleyenDb });

  assert.equal(gidenAdres, 'sahip@ornek.com', 'bildirim hesabi acana degil sonradan katilana gitmis');
});
