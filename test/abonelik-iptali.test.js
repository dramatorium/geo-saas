/**
 * ABONELİK İPTALİ.
 *
 * ⚠️⚠️ BU DOSYANIN EN ÖNEMLİ TESTİ "SAĞLAYICI PATLARSA YEREL KAYIT DEĞİŞMİYOR".
 *    Sıra tersine dönerse (önce yerel satırı CANCELED yap, sonra iyzico'yu ara)
 *    ve çağrı başarısız olursa: müşteri panelde "iptal edildi" görür, kartından
 *    çekim DEVAM EDER ve bunu ancak ekstresinde fark eder. Hiçbir yerde hata
 *    görünmez, yalnız para gider. Üründeki en sinsi hata sınıfı bu.
 *
 * ⚠️⚠️ İKİNCİ İDDİA: İPTAL ERİŞİMİ ANINDA KESMİYOR. Müşteri ödediği dönemi
 *    sonuna kadar kullanmalı. Planı burada FREE'ye çekmek, parasını aldığımız
 *    günleri geri almak olurdu; düşürmeyi dönem sonunda gelen webhook yapıyor.
 *
 * ⚠️ Panel tarafındaki kural ayrı ve o da ölçülüyor: blok PLANA değil ABONELİK
 *    SATIRINA bakıyor. FREE kullanıcının satırı yok → düğme çizilmiyor. Tek
 *    çekimle ödeyenin de satırı yok ve bu doğru: yinelenme olmadığı için iptal
 *    edilecek bir şey de yok.
 */

import { afterEach, beforeEach, mock, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import prisma from '../services/db/prisma.js';
import { abonelikIptalEt } from '../services/payments/paymentService.js';

const WS = 'ws-iptal';
const REF = 'sub-ref-iptal';

function abonelikEkle({ status = 'ACTIVE', canceledAt = null, endAt = new Date('2026-09-15T00:00:00.000Z') } = {}) {
  prisma.__seed('billingSubscription', [{
    id: 'sub-1', workspaceId: WS, provider: 'iyzico', packageId: 'yapay-zeka-danismanlik',
    plan: 'PRO', status, subscriptionReferenceCode: REF,
    pricingPlanReferenceCode: 'plan-1', canceledAt, endAt,
  }]);
}

/** Sağlayıcıyı taklit eder; `patlat` true ise çağrı hata veriyor. */
function saglayici({ patlat = false } = {}) {
  const cagrilar = [];
  mock.method(globalThis, 'fetch', async (url, opts) => {
    cagrilar.push({ url: String(url), method: opts?.method || 'GET', body: opts?.body || null });
    if (patlat) throw new Error('ag hatasi');
    return { ok: true, status: 200, json: async () => ({ status: 'success' }) };
  });
  return cagrilar;
}

beforeEach(() => {
  prisma.__reset();
  prisma.__seed('workspace', [{
    id: WS, name: 'W', plan: 'PRO', planPaidUntil: null, planSource: 'SUBSCRIPTION', planPackageId: null,
  }]);
});
afterEach(() => mock.restoreAll());

/* ─────────────── mutlu yol ─────────────── */

test('IPTAL: aktif abonelik iptal ediliyor ve saglayiciya GIDILIYOR', async () => {
  abonelikEkle();
  const cagrilar = saglayici();

  const sonuc = await abonelikIptalEt({ workspaceId: WS });

  assert.equal(sonuc.iptalEdildi, true);
  const kayit = await prisma.billingSubscription.findUnique({ where: { workspaceId: WS } });
  assert.equal(kayit.status, 'CANCELED');
  assert.ok(kayit.canceledAt instanceof Date, 'iptal zamani yazilmamis');

  /* ⚠️ Sağlayıcıya gerçekten gidildiği ölçülüyor: yalnız yerel kaydı
     değiştirmek iyzico'yu durdurmaz, para akmaya devam eder. */
  assert.equal(cagrilar.length, 1, `saglayiciya ${cagrilar.length} cagri gitti`);
  assert.ok(cagrilar[0].url.includes(`/subscriptions/${REF}/cancel`), `yanlis adres: ${cagrilar[0].url}`);
  assert.equal(cagrilar[0].method, 'POST');

  /* ⚠️⚠️ GÖVDE DE ŞART. İlk yazımda gövdesiz gönderiyordum; sağlayıcı
     referansı gövdede de bekliyor ve `iyzicoJsonRequest` İMZAYI gövde dizesi
     üzerinden hesaplıyor, yani boş gövde farklı bir imza üretir. Gövdesiz
     sürüm hem isteği hem kimlik doğrulamasını bozabilirdi ve belirtisi
     "iptal edilemedi" olurdu. */
  assert.ok(cagrilar[0].body, 'iptal istegi GOVDESIZ gonderilmis');
  assert.deepEqual(JSON.parse(cagrilar[0].body), { subscriptionReferenceCode: REF });
});

test('⚠️⚠️ IPTAL: ERISIM ANINDA KESILMIYOR (plan FREE ye dusmuyor)', async () => {
  /* Müşteri ödediği dönemi sonuna kadar kullanmalı. Düşürmeyi dönem sonunda
     gelen webhook yapıyor. */
  abonelikEkle();
  saglayici();

  await abonelikIptalEt({ workspaceId: WS });

  const ws = await prisma.workspace.findUnique({ where: { id: WS } });
  assert.equal(ws.plan, 'PRO', 'iptal plani ANINDA dusurdu, odenen gunler geri alindi');
});

/* ─────────────── asıl kapı ─────────────── */

test('⚠️⚠️ SAGLAYICI PATLARSA YEREL KAYIT DEGISMIYOR', async () => {
  /* Bu düşerse müşteri panelde "iptal edildi" görürken kartından çekim devam
     eder ve bunu ancak ekstresinde fark eder. */
  abonelikEkle();
  saglayici({ patlat: true });

  await assert.rejects(() => abonelikIptalEt({ workspaceId: WS }));

  const kayit = await prisma.billingSubscription.findUnique({ where: { workspaceId: WS } });
  assert.equal(kayit.status, 'ACTIVE', 'saglayici patladigi halde yerel kayit CANCELED yapilmis');
  assert.equal(kayit.canceledAt, null, 'iptal zamani yazilmis');
});

/* ─────────────── kenar durumlar ─────────────── */

test('IPTAL: idempotent, zaten iptalliye SAGLAYICIYA HIC GIDILMIYOR', async () => {
  /* İki kez "İptal et" diyen müşteri ikinci seferde korkutucu bir hata
     görmemeli; ayrıca gereksiz sağlayıcı çağrısı da yapılmamalı. */
  abonelikEkle({ status: 'CANCELED', canceledAt: new Date('2026-08-01T00:00:00.000Z') });
  const cagrilar = saglayici();

  const sonuc = await abonelikIptalEt({ workspaceId: WS });

  assert.equal(sonuc.zatenIptalli, true);
  assert.equal(sonuc.iptalEdildi, false);
  assert.equal(cagrilar.length, 0, 'zaten iptalli abonelik icin saglayiciya gidildi');
});

test('IPTAL: ABONELIGI OLMAYAN workspace 404 aliyor', async () => {
  /* Tek çekimle ödeyen ya da ücretsiz kullanıcı; iptal edilecek bir şey yok. */
  const cagrilar = saglayici();
  await assert.rejects(() => abonelikIptalEt({ workspaceId: WS }), /abonelik bulunamadı/i);
  assert.equal(cagrilar.length, 0);
});

test('IPTAL: workspace kimligi YOKSA 403', async () => {
  await assert.rejects(() => abonelikIptalEt({ workspaceId: null }), /Workspace/i);
});

test('IPTAL: UNPAID abonelik de iptal edilebiliyor', async () => {
  /* Ödemesi başarısız olmuş müşteri de tahsilat denemelerini durdurabilmeli;
     aksi hâlde iptal etmek isteyen ama kartı sorunlu müşteri kilitli kalırdı. */
  abonelikEkle({ status: 'UNPAID' });
  saglayici();

  const sonuc = await abonelikIptalEt({ workspaceId: WS });
  assert.equal(sonuc.iptalEdildi, true);
});

/* ─────────────── panel yüzeyi ─────────────── */

const PANEL = readFileSync(new URL('../panel/02-hesap.js', import.meta.url), 'utf8');

function blokKaynagi() {
  const at = PANEL.indexOf('function abonelikIptalBlogu(subscription)');
  assert.notEqual(at, -1, 'abonelikIptalBlogu bulunamadi');
  let i = PANEL.indexOf('{', at);
  let d = 0;
  for (; i < PANEL.length; i += 1) {
    if (PANEL[i] === '{') d += 1;
    else if (PANEL[i] === '}') { d -= 1; if (d === 0) return PANEL.slice(at, i + 1); }
  }
  throw new Error('kapanis bulunamadi');
}

/** Gerçek `abonelikIptalBlogu`yu sahte yardımcılarla çalıştırır. */
function blokCiz(subscription) {
  const fabrika = new Function('esc', 'dateTR', `${blokKaynagi()}\nreturn abonelikIptalBlogu;`);
  return fabrika((v) => String(v ?? ''), (v) => String(v ?? ''))(subscription);
}

test('⚠️⚠️ PANEL: FREE de (abonelik satiri YOK) dugme hic cizilmiyor', () => {
  /* Kullanıcı isteği: "freede gözükmesin". Koşul plana değil abonelik
     satırına bakıyor ve FREE kullanıcının satırı olmuyor. */
  assert.equal(blokCiz(null), '');
});

test('⚠️ PANEL: TEK CEKIM musterisinde de cizilmiyor', () => {
  /* Tek çekim yinelenmiyor, iptal edilecek bir şey yok. Buraya "plan FREE
     değilse göster" yazsaydık o müşteriye ölü bir düğme gösterirdik. */
  assert.equal(blokCiz(null), '');
});

test('PANEL: AKTIF abonelikte iptal dugmesi ciziliyor', () => {
  const html = blokCiz({ status: 'ACTIVE', endAt: '2026-09-15', canceledAt: null });
  assert.match(html, /id="abonelikIptalBtn"/, 'iptal dugmesi yok');
  assert.match(html, /iptal et/i);
});

test('⚠️ PANEL: IPTAL EDILMIS abonelikte DUGME degil BILGI ciziliyor', () => {
  /* Müşteri "iptal ettim mi?" sorusunu panelde cevaplayabilmeli, ama aynı
     düğmeyi tekrar görmemeli. */
  const html = blokCiz({ status: 'CANCELED', endAt: '2026-09-15', canceledAt: '2026-08-18' });
  assert.ok(!html.includes('id="abonelikIptalBtn"'), 'iptal edilmis abonelikte dugme hala var');
  assert.match(html, /iptal edildi/i, 'iptal bilgisi yok');
});

test('PANEL: iptal metni ERISIMIN SURDUGUNU soyluyor', () => {
  /* En sık korku "iptal edersem her şeyi hemen kaybeder miyim". Metin bunu
     açıkça cevaplamazsa müşteri iptal etmek yerine destek yazar. */
  const html = blokCiz({ status: 'ACTIVE', endAt: '2026-09-15', canceledAt: null });
  assert.match(html, /sonuna kadar/i, 'donem sonuna kadar erisim cumlesi yok');
});
