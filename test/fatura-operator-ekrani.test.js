/**
 * FATURA OPERATÖR YÜZEYİ: uçlar + panel ekranı.
 *
 * ⚠️⚠️ EN ÖNEMLİ İDDİA: BELİRSİZ TÜRDE VARSAYILAN SEÇİLİ GELMİYOR. Sunucu
 *    şirket müşterilerde belge türünü `BELIRSIZ` bırakıyor, çünkü 10 haneli
 *    VKN o şirketin e-Fatura sistemine KAYITLI olduğunu söylemiyor. Panelde
 *    bir varsayılan seçili gelseydi operatör farkında olmadan onaylar ve
 *    yanlış belge kesilirdi; yanlış tür GEÇERLİ BELGE ÜRETMEZ. Seçim boş
 *    başlamak ve bilinçli yapılmak zorunda.
 *
 * ⚠️⚠️ UÇLAR ADMIN KAPISININ ARKASINDA. Liste TÜM workspace'lerin faturasız
 *    ödemelerini ve içinde müşterilerin VKN/TCKN'sini, adresini taşıyor.
 *    `routes/admin.js` kapıyı dosya genelinde uyguluyor; uçlar oraya
 *    konduğu için kapıyı tek tek yazmayı unutma ihtimali yok.
 */

import { after, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import prisma from '../services/db/prisma.js';
import { faturaKaydiAc } from '../services/billing/faturaTakibi.js';
import {
  getBekleyenFaturalar, faturaKesildiIsaretle, faturaBasarisizIsaretle,
} from '../controllers/adminController.js';
/* ⚠️⚠️ ŞART, SÜS DEĞİL. `adminController` → `dlq` → `queue/connection.js`
   (ioredis) modül yüklenirken bağlantı açıyor ve Redis yokken yeniden deneme
   döngüsü SÜRECİ AYAKTA TUTUYOR: testlerin hepsi geçiyor ama takım hiç
   bitmiyor. İlk yazımda bu satır yoktu ve `npm test` 600 saniyede
   tamamlanmadı. Depodaki diğer admin testleri (ör. `admin-delete-user`) aynı
   kalıbı kullanıyor. */
import { connection, cacheConnection } from '../services/queue/connection.js';

const WS = 'ws-fop';

const SIRKET = {
  contactName: 'Örnek Ltd Şti', identityNumber: '1111111111',
  address: 'Adres 1', city: 'İstanbul', country: 'Türkiye', zipCode: '34000',
};

function yanit() {
  const y = { kod: null, govde: null };
  return {
    y,
    res: { status(k) { y.kod = k; return this; }, json(g) { y.govde = g; return this; } },
  };
}

async function odemeVeFatura(id = 'pay-fop') {
  prisma.__seed('payment', [{
    id, workspaceId: WS, provider: 'iyzico', providerRef: `ref-${id}`,
    packageId: 'yapay-zeka-danismanlik', billingType: 'SUBSCRIPTION', amount: 9000,
    currency: 'TRY', status: 'PAID', planGranted: 'PRO',
    billingSnapshot: SIRKET, paidAt: new Date(), createdAt: new Date(),
  }]);
  const odeme = await prisma.payment.findUnique({ where: { id } });
  return faturaKaydiAc(odeme);
}

beforeEach(() => {
  prisma.__reset();
  prisma.__seed('workspace', [{ id: WS, name: 'W', plan: 'PRO', planSource: 'SUBSCRIPTION' }]);
});

after(() => {
  connection.disconnect();
  cacheConnection.disconnect();
});

/* ─────────────── uçlar ─────────────── */

test('UC: bekleyen faturalar listeleniyor', async () => {
  await odemeVeFatura();
  const { res, y } = yanit();

  await getBekleyenFaturalar({ query: {} }, res);

  assert.equal(y.kod, 200);
  assert.equal(y.govde.count, 1);
  assert.equal(y.govde.invoices[0].musteri.identityNumber, SIRKET.identityNumber);
});

test('UC: kesildi isaretleme calisiyor', async () => {
  const kayit = await odemeVeFatura();
  const { res, y } = yanit();

  await faturaKesildiIsaretle(
    { params: { invoiceId: kayit.id }, body: { invoiceNumber: 'GIB-1', belgeTuru: 'E_FATURA' } },
    res,
  );

  assert.equal(y.kod, 200);
  assert.equal(y.govde.invoice.durum, 'KESILDI');
  assert.equal(y.govde.invoice.invoiceNumber, 'GIB-1');
});

test('⚠️ UC: numarasiz istek REDDEDILIYOR (kural sunucuda)', async () => {
  /* Panel de kontrol ediyor ama o yalnız gereksiz istekten korumak için;
     asıl kural burada. Panel kontrolü kaldırılsa bile uç geçirmemeli. */
  const kayit = await odemeVeFatura();
  const { res } = yanit();

  await assert.rejects(
    () => faturaKesildiIsaretle(
      { params: { invoiceId: kayit.id }, body: { invoiceNumber: '', belgeTuru: 'E_FATURA' } },
      res,
    ),
    /Fatura numarası/i,
  );
});

test('⚠️ UC: BELIRSIZ tur ile kesildi isaretlenemiyor', async () => {
  const kayit = await odemeVeFatura();
  const { res } = yanit();

  await assert.rejects(
    () => faturaKesildiIsaretle(
      { params: { invoiceId: kayit.id }, body: { invoiceNumber: 'GIB-1', belgeTuru: 'BELIRSIZ' } },
      res,
    ),
    /Belge türü/i,
  );
});

test('UC: kesilemedi isaretleme sebebi yaziyor', async () => {
  const kayit = await odemeVeFatura();
  const { res, y } = yanit();

  await faturaBasarisizIsaretle(
    { params: { invoiceId: kayit.id }, body: { hataMesaji: 'VKN bulunamadı' } },
    res,
  );

  assert.equal(y.govde.invoice.durum, 'BASARISIZ');
  assert.match(y.govde.invoice.hataMesaji, /VKN/);
});

/* ─────────────── rota kapısı ─────────────── */

const ROTA = readFileSync(new URL('../routes/admin.js', import.meta.url), 'utf8');

test('⚠️⚠️ ROTA: fatura uclari ADMIN kapisinin arkasinda', async () => {
  /* Liste tüm workspace'lerin müşteri vergi kimliğini ve adresini taşıyor.
     `routes/admin.js` kapıyı dosya genelinde uyguluyor; uçlar başka bir
     dosyaya (ör. müşteri yüzeyi olan `routes/billing.js`) taşınırsa bu test
     düşer. */
  assert.match(ROTA, /router\.use\(authenticate\)/, 'admin rotasinda kimlik kapisi yok');
  assert.match(ROTA, /router\.use\(checkRole\(\['ADMIN'\]\)\)/, 'admin rotasinda ADMIN kapisi yok');
  assert.match(ROTA, /invoices\/pending/, 'fatura listesi ucu admin rotasinda degil');
  assert.match(ROTA, /invoices\/:invoiceId\/issued/, 'kesildi ucu admin rotasinda degil');
});

/* ─────────────── panel ekranı ─────────────── */

const PANEL = readFileSync(new URL('../panel/07-admin.js', import.meta.url), 'utf8');

function faturaHtmlKaynagi() {
  const at = PANEL.indexOf('function admFaturaHtml(list)');
  assert.notEqual(at, -1, 'admFaturaHtml bulunamadi');
  let i = PANEL.indexOf('{', at);
  let d = 0;
  for (; i < PANEL.length; i += 1) {
    if (PANEL[i] === '{') d += 1;
    else if (PANEL[i] === '}') { d -= 1; if (d === 0) return PANEL.slice(at, i + 1); }
  }
  throw new Error('kapanis bulunamadi');
}

/** Gerçek `admFaturaHtml`i sahte yardımcılarla çizdirir. */
function ciz(list) {
  const fabrika = new Function(
    'esc', 'tryPrice', 'dateTR',
    `${faturaHtmlKaynagi()}\nreturn admFaturaHtml;`,
  );
  return fabrika(
    (v) => String(v ?? ''),
    (v) => `₺${v}`,
    (v) => String(v ?? ''),
  )(list);
}

const SATIR = {
  faturaId: 'inv-1', odemeId: 'pay-1', belgeTuru: 'BELIRSIZ',
  tutar: 9000, paraBirimi: 'TRY', odemeTarihi: new Date(), bekleyenGun: 3,
  musteri: SIRKET,
};

test('⚠️⚠️ PANEL: BELIRSIZ turde HICBIR secenek secili GELMIYOR', () => {
  /* Bu dosyanın en önemli testi. Varsayılan seçili gelseydi operatör farkında
     olmadan onaylar ve yanlış belge kesilirdi. */
  const html = ciz([SATIR]);
  const secenekler = html.match(/<option[^>]*>/g) || [];
  const seciliOlanlar = secenekler.filter((o) => o.includes('selected'));
  assert.deepEqual(seciliOlanlar, [], `BELIRSIZ turde varsayilan secili gelmis: ${seciliOlanlar.join(' ')}`);
  assert.match(html, /Belge türü seç/, 'bos secenek metni yok');
});

test('PANEL: tur BILINIYORSA o secenek secili geliyor', () => {
  /* TCKN'li müşteride sunucu E_ARSIV diyor ve orada kesin konuşabiliyoruz;
     operatörü gereksiz yere seçtirmeye zorlamıyoruz. */
  const html = ciz([{ ...SATIR, belgeTuru: 'E_ARSIV' }]);
  assert.match(html, /value="E_ARSIV" selected/);
  assert.ok(!/value="E_FATURA" selected/.test(html), 'yanlis secenek secili');
});

test('PANEL: musteri bilgisi ve tutar EKRANDA (operator fatura kesebilsin)', () => {
  const html = ciz([SATIR]);
  assert.match(html, /Örnek Ltd Şti/);
  assert.match(html, /1111111111/);
  assert.match(html, /VKN/, 'kimlik turu etiketi yok');
  assert.match(html, /₺9000/);
});

test('PANEL: TCKN li musteride etiket TCKN yaziyor', () => {
  const html = ciz([{ ...SATIR, musteri: { ...SIRKET, identityNumber: '11111111111' } }]);
  assert.match(html, /TCKN/);
});

test('PANEL: liste bossa dogru bos-durum', () => {
  assert.match(ciz([]), /Faturası bekleyen ödeme yok/);
});

test('⚠️ PANEL: uzun bekleyen fatura GORSEL olarak ayirt ediliyor', () => {
  /* Sayı tek başına kaybolur; 14 günü geçen bir fatura operatörün gözüne
     çarpmalı, bu listenin var olma sebebi o. */
  const gec = ciz([{ ...SATIR, bekleyenGun: 20 }]);
  const taze = ciz([{ ...SATIR, bekleyenGun: 1 }]);
  assert.match(gec, /var\(--neg\)/, 'gecikmis fatura vurgulanmiyor');
  assert.ok(!/var\(--neg\)/.test(taze), 'taze fatura da uyari rengiyle ciziliyor');
});
