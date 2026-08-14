/**
 * GOOGLE ADS "ABONELİK BAŞLATILDI" DÖNÜŞÜMÜ: RIZA + DOĞRULAMA + TEK KULLANIM.
 *
 * ⚠️⚠️ ÜÇ AYRI YANLIŞ YOL VAR, ÜÇÜ DE SESSİZ:
 *   1. RIZASIZ GÖNDERİM. `window.gtag` rıza olmasa da tanımlı (dataLayer
 *      kuyruğu), yani "gtag var mı" kontrolü rıza kontrolünün yerine geçmez;
 *      olay kuyruğa girer ve etiket sonradan yüklenince GEÇ DE OLSA gider.
 *   2. `?status=success`E GÜVENMEK. Parametre adres çubuğuna elle yazılabiliyor;
 *      dönüşüm ona bağlanırsa sahte dönüşüm üretmek bir URL yazmak kadar kolay.
 *      Kapı `/api/v1/billing/status` doğrulaması (`abonelikAktifMi`).
 *   3. ÇOKLU GÖNDERİM. Ödeme dönüş işareti 45 dakika yaşıyor ve panel o
 *      pencerede defalarca açılabiliyor; damgasız her açılış yeni bir dönüşüm
 *      sayardı (Ads'te şişmiş dönüşüm sayısı).
 *
 * ⚠️ İDDİALAR DAVRANIŞSAL: `cerez.js` ve `app.js` içindeki gerçek fonksiyonlar
 *    kaynaktan çıkarılıp sahte ortamda çalıştırılıyor.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(fileURLToPath(new URL('../package.json', import.meta.url)));
const yorumsuz = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
const CEREZ = yorumsuz(readFileSync(path.join(ROOT, 'public', 'cerez.js'), 'utf8'));
const APP = yorumsuz(readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8'));
const ODEME_HTML = readFileSync(path.join(ROOT, 'public', 'odeme.html'), 'utf8');

function fonksiyonKaynagi(kaynak, imza) {
  const at = kaynak.indexOf(imza);
  assert.notEqual(at, -1, `fonksiyon bulunamadı: ${imza}`);
  let i = kaynak.indexOf('(', at);
  let pd = 0;
  for (; i < kaynak.length; i += 1) {
    if (kaynak[i] === '(') pd += 1;
    else if (kaynak[i] === ')') { pd -= 1; if (pd === 0) { i += 1; break; } }
  }
  i = kaynak.indexOf('{', i) + 1;
  let derinlik = 1;
  while (i < kaynak.length && derinlik > 0) {
    if (kaynak[i] === '{') derinlik += 1;
    else if (kaynak[i] === '}') derinlik -= 1;
    i += 1;
  }
  return kaynak.slice(at, i);
}
function parcaKaynagi(kaynak, bas, son) {
  const a = kaynak.indexOf(bas);
  assert.notEqual(a, -1, `blok bulunamadı: ${bas}`);
  const b = kaynak.indexOf(son, a + 1);
  assert.ok(b > a, `blok sonu bulunamadı: ${son}`);
  return kaynak.slice(a, b);
}

/* ═════ 1. cerez.js → donusumGonder: rıza kapısı çağıranda değil BURADA ═════ */

/** @param riza `null` (karar yok) | true (pazarlama açık) | false (reddedildi) */
function donusumOrtami(riza) {
  const olaylar = [];
  const win = { gtag: (...a) => olaylar.push(a), dataLayer: [] };
  const govde = [
    parcaKaynagi(CEREZ, 'var ADS_DONUSUMLERI = {', 'var _betik'),
    fonksiyonKaynagi(CEREZ, 'function donusumGonder(ad, secenekler)'),
    'return donusumGonder;',
  ].join('\n');
  // eslint-disable-next-line no-new-func
  const fn = new Function('window', 'kararOku', govde)(
    win,
    () => (riza === null ? null : { v: 1, reklam: riza }),
  );
  return { fn, olaylar };
}

test('rıza YOKKEN dönüşüm olayı HİÇ gönderilmiyor', () => {
  for (const riza of [null, false]) {
    const { fn, olaylar } = donusumOrtami(riza);
    assert.equal(fn('abonelik', { deger: 10000 }), false);
    assert.deepEqual(olaylar, [],
      'gtag kuyruğa itiliyor; etiket sonradan yüklenince olay GEÇ DE OLSA gider.');
  }
});

test('rıza varken olay bir kez gidiyor: send_to + gerçek tutar + TRY', () => {
  const { fn, olaylar } = donusumOrtami(true);
  assert.equal(fn('abonelik', { deger: 10000, islemKimligi: 'pay-1' }), true);
  assert.equal(olaylar.length, 1);
  const [tip, ad, yuk] = olaylar[0];
  assert.equal(tip, 'event');
  assert.equal(ad, 'conversion');
  assert.match(yuk.send_to, /^AW-\d+\/[A-Za-z0-9_-]+$/, 'send_to biçimi Ads etiketi değil.');
  assert.equal(yuk.value, 10000, 'Sabit 1.0 gönderilirse üç paket Ads\'te aynı değerde görünür.');
  assert.equal(yuk.currency, 'TRY');
  assert.equal(yuk.transaction_id, 'pay-1', 'Google tarafında yinelenen eleme yapılamaz.');
});

test('tutar bilinmiyorsa 1.0 yedeğine düşüyor (olay kaybolmuyor)', () => {
  const { fn, olaylar } = donusumOrtami(true);
  fn('abonelik', {});
  assert.equal(olaylar[0][2].value, 1.0);
});

test('tanımsız dönüşüm adı sessizce false (kayıt etiketi gelmeden çağrı patlamasın)', () => {
  const { fn, olaylar } = donusumOrtami(true);
  assert.equal(fn('kayit', { deger: 1 }), false);
  assert.deepEqual(olaylar, []);
});

/* ═════ 2. app.js → adsAbonelikDonusumu: doğrulanmış veri + tek kullanım ═════ */

function panelOrtami({ riza = true } = {}) {
  const depo = new Map();
  const localStorage = {
    getItem: (k) => (depo.has(k) ? depo.get(k) : null),
    setItem: (k, v) => depo.set(k, String(v)),
    removeItem: (k) => depo.delete(k),
  };
  const cagrilar = [];
  const win = {
    okamiCerez: {
      donusum: (ad, s) => { if (!riza) return false; cagrilar.push([ad, s]); return true; },
    },
  };
  const govde = [
    parcaKaynagi(APP, 'const ADS_DONUSUM_DAMGASI =', 'function odemeDonusunuIsle('),
    'return adsAbonelikDonusumu;',
  ].join('\n');
  // eslint-disable-next-line no-new-func
  const fn = new Function('window', 'localStorage', govde)(win, localStorage);
  return { fn, cagrilar, depo };
}

const DURUM_ODENDI = {
  workspace: { plan: 'PRO', billingSubscription: { packageId: 'seo-danismanlik', status: 'ACTIVE', startedAt: '2026-08-14T10:00:00.000Z' } },
  recentPayments: [{ id: 'pay-42', packageId: 'seo-danismanlik', amount: 10000, currency: 'TRY', status: 'PAID' }],
  packages: [{ id: 'seo-danismanlik', priceTRY: 10000, indirimliTRY: 9000 }],
};

test('doğrulanmış abonelikte dönüşüm bir kez gidiyor, ikinci çağrıda GİTMİYOR', () => {
  const { fn, cagrilar } = panelOrtami();
  assert.equal(fn(DURUM_ODENDI, 'seo-danismanlik'), true);
  assert.equal(cagrilar.length, 1);
  assert.equal(cagrilar[0][0], 'abonelik');
  assert.equal(cagrilar[0][1].deger, 10000, 'Gerçek ödeme tutarı gönderilmiyor.');
  assert.equal(cagrilar[0][1].islemKimligi, 'pay-42');
  // Aynı dönüş penceresinde panel yeniden açıldı:
  assert.equal(fn(DURUM_ODENDI, 'seo-danismanlik'), false, 'ŞİŞMİŞ DÖNÜŞÜM: aynı ödeme iki kez sayılıyor.');
  assert.equal(cagrilar.length, 1);
});

test('ödeme kaydı yoksa tutar KATALOGDAN, damga abonelik başlangıcından', () => {
  const durum = {
    workspace: { plan: 'PRO', billingSubscription: { packageId: 'kurumsal-danismanlik', status: 'ACTIVE', startedAt: '2026-08-14T11:00:00.000Z' } },
    recentPayments: [],
    packages: [{ id: 'kurumsal-danismanlik', priceTRY: 20000, indirimliTRY: 18000 }],
  };
  const { fn, cagrilar } = panelOrtami();
  assert.equal(fn(durum, ''), true);
  assert.equal(cagrilar[0][1].deger, 18000, 'Bugün ödenen tutar indirimli tutardır.');
  assert.equal(fn(durum, ''), false, 'Damga abonelik başlangıcına düşmüyor.');
});

test('rıza yokken DAMGA DA YAZILMIYOR (sonradan rıza verilince gidebilsin)', () => {
  const { fn, cagrilar, depo } = panelOrtami({ riza: false });
  assert.equal(fn(DURUM_ODENDI, ''), false);
  assert.deepEqual(cagrilar, []);
  assert.equal(depo.get('okami:ads-donusum'), undefined,
    'Rıza yokken damga yazılırsa kullanıcı sonradan rıza verse bile dönüşüm bir daha hiç gitmez.');
});

test('cerez.js yüklenmemişse çağrı patlamıyor', () => {
  const govde = [
    parcaKaynagi(APP, 'const ADS_DONUSUM_DAMGASI =', 'function odemeDonusunuIsle('),
    'return adsAbonelikDonusumu;',
  ].join('\n');
  // eslint-disable-next-line no-new-func
  const fn = new Function('window', 'localStorage', govde)({}, {
    getItem: () => null, setItem: () => {}, removeItem: () => {},
  });
  assert.equal(fn(DURUM_ODENDI, ''), false);
});

/* ═════ 3. Hüküm noktası: `?status=success` TEK BAŞINA yetmiyor ═════ */

function donusIsleOrtami({ status, durum }) {
  const gonderilen = [];
  const govde = [
    fonksiyonKaynagi(APP, 'function odemeDonusunuIsle(isaret)'),
    'return odemeDonusunuIsle;',
  ].join('\n');
  // eslint-disable-next-line no-new-func
  const fn = new Function(
    'odemeSonucParametresi', 'routeParams', 'history', 'location',
    'renderSignupOnboarding', 'renderOverview', 'renderOnboardingWizard',
    'billingDurumunuGetir', 'abonelikAktifMi', 'adsAbonelikDonusumu', 'toast',
    'billingPaketleri',
    govde,
  )(
    () => status,
    () => new Map([['status', status]]),
    { replaceState: () => {} },
    { pathname: '/dashboard' },
    () => {}, () => {}, () => {},
    () => Promise.resolve(durum),
    (b) => Boolean(b && b.workspace && b.workspace.billingSubscription && b.workspace.billingSubscription.status === 'ACTIVE'),
    (b, p) => { gonderilen.push([b, p]); return true; },
    () => {},
    [],
  );
  return { fn, gonderilen };
}

test('?status=success ama abonelik AKTİF DEĞİLSE dönüşüm gitmiyor (URL elle yazılabilir)', async () => {
  const { fn, gonderilen } = donusIsleOrtami({ status: 'success', durum: { workspace: { plan: 'FREE' } } });
  fn({ paket: 'seo-danismanlik' });
  await new Promise((r) => setTimeout(r, 0));
  assert.deepEqual(gonderilen, [],
    'SAHTE DÖNÜŞÜM: adres çubuğuna ?status=success yazan herkes dönüşüm üretebilir.');
});

test('?status=success + abonelik AKTİF → dönüşüm gidiyor (gerçek yolun kendisi)', async () => {
  const { fn, gonderilen } = donusIsleOrtami({ status: 'success', durum: DURUM_ODENDI });
  fn({ paket: 'seo-danismanlik' });
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(gonderilen.length, 1,
    'Başarılı ödemelerin NORMAL yolu bu dal; buraya bağlanmazsa dönüşümlerin çoğu hiç sayılmaz.');
});

test('parametre kaybolmuş ama abonelik aktifse (gecikmiş callback) dönüşüm yine gidiyor', async () => {
  const { fn, gonderilen } = donusIsleOrtami({ status: '', durum: DURUM_ODENDI });
  fn({ paket: 'seo-danismanlik' });
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(gonderilen.length, 1);
});

/* ═════ 4. Ödeme sayfası: etiket var, bant ödemeyi bölmüyor ═════ */

test('/odeme sayfası çerez/etiket dosyasını yüklüyor', () => {
  assert.match(ODEME_HTML, /<script src="\/cerez\.js"/,
    'Google Ads için en kritik sayfada (ödeme) etiket hiç yoktu.');
});

test('/odeme sayfasında bant KAPALI kipte (kart formunun üstüne binmesin)', () => {
  assert.match(ODEME_HTML, /<script src="\/cerez\.js" data-bant="kapali"><\/script>/);
  assert.ok(
    !/<script src="\/cerez\.js"[^>]*(async|defer)/.test(ODEME_HTML),
    'async/defer, consent varsayılanlarını gtag.js\'ten sonraya düşürür ve '
    + 'document.currentScript okumasını (data-bant) null yapar.',
  );
});

test('bant kapalı kipte KAYITLI rıza yine uygulanıyor (etiket yüklenebiliyor)', () => {
  const govde = [
    fonksiyonKaynagi(CEREZ, 'function basla()'),
    'return basla;',
  ].join('\n');
  const cagri = { riza: [], bant: 0 };
  const kur = (BANT_KAPALI, karar) => {
    // eslint-disable-next-line no-new-func
    const fn = new Function('kararOku', 'rizayiUygula', 'bandiGoster', 'BANT_KAPALI', govde)(
      () => karar,
      (r) => cagri.riza.push(r),
      () => { cagri.bant += 1; },
      BANT_KAPALI,
    );
    fn();
  };
  kur(true, { v: 1, reklam: true });
  assert.deepEqual(cagri.riza, [true], 'Kayıtlı rıza ödeme sayfasında uygulanmıyor.');
  assert.equal(cagri.bant, 0);
  kur(true, null);
  assert.equal(cagri.bant, 0, 'Bant kapalı kipte karar yokken bant gösteriliyor.');
  kur(false, null);
  assert.equal(cagri.bant, 1, 'Diğer sayfalarda bant hâlâ çıkmalı (rıza sorulacak yer orası).');
});
