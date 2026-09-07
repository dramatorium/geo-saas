/**
 * Ödeme sonrası TEŞEKKÜR SAYFASI: tek kullanımlık makbuz jetonu + sayfa sözleşmesi.
 *
 * ⚠️ Bu dosyanın kilitlediği beş şey, beşi de sessizce kırılabilen cinsten:
 *    1. jeton TEK KULLANIMLIK (yenilenen sayfa ikinci dönüşüm göndermez),
 *    2. aynı ödeme için ikinci jeton üretilmez (callback POST'u tekrarlanırsa),
 *    3. başarılı dönüş `/tesekkur`a gider, `BILLING_RESULT_URL` panele işaret
 *       etse bile,
 *    4. sayfanın veri bloğu SUNUCUDA doldurulur (yer tutucu kalırsa dönüşüm
 *       sessizce hiç gitmez),
 *    5. satır içi dönüşüm betikleri nonce alır (CSP onları yoksa bloklar ve
 *       yine sessizce sıfır dönüşüm olur).
 *
 * Ağ YOK: iyzico çağrısı `globalThis.fetch` mock'u, Prisma sahte istemci.
 */

import { after, before, beforeEach, mock, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import app from '../server.js';
import prisma from '../services/db/prisma.js';
import { connection, cacheConnection } from '../services/queue/connection.js';
import {
  tesekkurJetonuUret,
  tesekkurJetonuTuket,
  makbuzNormalize,
  _bellegiSifirla,
  JETON_TTL_MS,
} from '../services/payments/tesekkurJetonu.js';
import { iyzicoCallback, tesekkurAdresi, tesekkurDogrula } from '../controllers/billingController.js';
import { maskeliUrl } from '../services/observability/urlMask.js';

const ROOT = path.dirname(fileURLToPath(new URL('../package.json', import.meta.url)));
const WS = 'ws-tesekkur';

let server;
let port;

before(async () => {
  /* ⚠️⚠️ HIZ SINIRLAYICI BEKLEMESİNİ KISA DEVRE YAP (yalnız bu test süreci).
     `middleware/rateLimiters.js` her istekte `waitForRedisReady(2000)` çağırıyor;
     Redis'siz ortamda 2 sn bekleyip `passOnStoreError` ile geçiriyor. Ölçüldü:
     tek bir uç testi 5,9 sn sürüyordu. Durum 'ready' görününce ioredis komutu
     ANINDA reddediyor (`enableOfflineQueue:false`), limiter yine fail-open
     oluyor; ölçtüğümüz davranış (rota + kimliksiz erişim) birebir aynı kalıyor.
     ⚠️ Yazma yutan setter BİLEREK: ioredis içeride `status`a atama yapıyor,
        salt-okunur bırakırsam katı kipte fırlatıp süreci düşürebilirdi. */
  Object.defineProperty(cacheConnection, 'status', {
    configurable: true,
    get: () => 'ready',
    set: () => {},
  });

  server = app.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  port = server.address().port;
});

after(async () => {
  await new Promise((resolve) => server.close(resolve));
  // ⚠️ Redis bağlantıları kapatılmazsa `node --test` alt süreci asılı kalır (CI-hang).
  connection.disconnect();
  cacheConnection.disconnect();
  await prisma.$disconnect?.();
});

beforeEach(() => {
  prisma.__reset();
  _bellegiSifirla();
  mock.restoreAll();
  prisma.__seed('workspace', [{ id: WS, name: 'Teşekkür W', plan: 'FREE' }]);
});

/** iyzico'nun abonelik sorgusu (ağa çıkmadan). */
function iyzicoAktifYanit(conversationId) {
  mock.method(globalThis, 'fetch', async () => ({
    ok: true,
    status: 200,
    json: async () => ({
      status: 'success',
      conversationId,
      data: {
        referenceCode: 'sub-tesekkur',
        customerReferenceCode: 'cust-1',
        pricingPlanReferenceCode: 'test-seo-giris',
        subscriptionStatus: 'ACTIVE',
        startDate: Date.now(),
        endDate: Date.now() + 30 * 86400000,
      },
    }),
  }));
}

/** ioredis'in kullandığımız iki komutunu taklit eder (SET NX PX + GETDEL). */
function sahteRedis({ getdelPatlasin = false } = {}) {
  const veri = new Map();
  return {
    veri,
    cagrilar: [],
    async set(anahtar, deger, ...bayraklar) {
      this.cagrilar.push({ komut: 'set', anahtar, bayraklar });
      if (bayraklar.includes('NX') && veri.has(anahtar)) return null;
      veri.set(anahtar, deger);
      return 'OK';
    },
    async getdel(anahtar) {
      this.cagrilar.push({ komut: 'getdel', anahtar });
      if (getdelPatlasin) throw new Error('ERR unknown command');
      const deger = veri.get(anahtar);
      veri.delete(anahtar);
      return deger === undefined ? null : deger;
    },
  };
}

const ORNEK_MAKBUZ = {
  odemeKimligi: 'pay_ornek',
  paket: 'SEO + AI SEO Paketi',
  paketKimligi: 'yapay-zeka-danismanlik',
  tutar: 9000,
  paraBirimi: 'TRY',
};

/** Ödeme kaydı + iyzico yanıtı hazırlar, callback'i koşturur, adresi döner. */
async function odemeDonusu(id = 'pay-tesekkur') {
  prisma.__seed('payment', [{
    id,
    workspaceId: WS,
    provider: 'iyzico',
    providerRef: `token-${id}`,
    packageId: 'yapay-zeka-danismanlik',
    billingType: 'SUBSCRIPTION',
    /* ⚠️⚠️ 9.000, 10.000 DEĞİL (08-18). Burada LİSTE fiyatı yazılıydı ve o
       değer bir HATANIN taklidiydi: `createCheckout` kayda `priceTRY` yazıyor,
       oysa abonelik GİRİŞ planından başlıyor ve karttan `indirimliTRY`
       çekiliyordu. Hata `paymentService.cekilenTutar` ile kapatıldı, yani
       böyle bir satır artık hiç oluşmuyor. Tohumu eski hâlinde bırakmak,
       testi var olmayan bir duruma karşı koşturmak olurdu. */
    amount: '9000.00',
    currency: 'TRY',
    status: 'PENDING',
  }]);
  iyzicoAktifYanit(id);
  const res = sahteYanit();
  await iyzicoCallback({ body: { token: `token-${id}` }, query: {} }, res);
  return res;
}

function sahteYanit() {
  const y = {
    kod: null,
    adres: null,
    govde: null,
    status(k) { y.kod = k; return y; },
    json(g) { y.govde = g; return y; },
    type() { return y; },
    send(g) { y.govde = g; return y; },
    redirect(kod, adres) { y.kod = kod; y.adres = adres; return y; },
  };
  return y;
}

/* ═══════ 1) JETON: TEK KULLANIM ═══════ */

test('jeton bir kez doğrulanır, ikinci doğrulama GEÇERSİZ (sayfa yenilenince dönüşüm tekrarlanmaz)', async () => {
  const jeton = await tesekkurJetonuUret(ORNEK_MAKBUZ);
  assert.equal(typeof jeton, 'string');
  assert.ok(jeton.length >= 40, 'jeton kısa olmamalı (256 bit entropi)');

  const ilk = await tesekkurJetonuTuket(jeton);
  assert.equal(ilk.durum, 'GECERLI');
  assert.deepEqual(ilk.makbuz, ORNEK_MAKBUZ);

  const ikinci = await tesekkurJetonuTuket(jeton);
  assert.equal(ikinci.durum, 'GECERSIZ');
  assert.equal(ikinci.makbuz, null);
});

test('süresi dolmuş jeton GEÇERSİZ (kısa ömür gerçekten uygulanıyor)', async () => {
  const simdi = Date.now();
  const jeton = await tesekkurJetonuUret(ORNEK_MAKBUZ, { now: simdi });
  const sonuc = await tesekkurJetonuTuket(jeton, { now: simdi + JETON_TTL_MS + 1 });
  assert.equal(sonuc.durum, 'GECERSIZ');
  assert.ok(JETON_TTL_MS <= 60 * 60 * 1000, 'ömür dakikalar mertebesinde kalmalı');
});

test('bilinmeyen ve boş jeton GEÇERSİZ (adres çubuğuna elle yazan dönüşüm saydıramaz)', async () => {
  assert.equal((await tesekkurJetonuTuket('uydurma-jeton')).durum, 'GECERSIZ');
  assert.equal((await tesekkurJetonuTuket('')).durum, 'GECERSIZ');
  assert.equal((await tesekkurJetonuTuket(null)).durum, 'GECERSIZ');
});

test('aynı ödeme için ikinci jeton üretilmez (callback POST tekrarı çifte dönüşüm yapamaz)', async () => {
  const ilk = await tesekkurJetonuUret(ORNEK_MAKBUZ);
  const ikinci = await tesekkurJetonuUret(ORNEK_MAKBUZ);
  assert.equal(typeof ilk, 'string');
  assert.equal(ikinci, null, 'aynı ödeme kimliği için ikinci jeton verilmemeli');
});

test('ödeme kimliği olmayan makbuz jeton üretmez', async () => {
  assert.equal(await tesekkurJetonuUret({ tutar: 9000 }), null);
  assert.equal(makbuzNormalize({ tutar: 9000 }), null);
});

test('makbuz kişisel veri taşımaz (jetonu eline geçiren herkes bu gövdeyi görür)', () => {
  const makbuz = makbuzNormalize({ ...ORNEK_MAKBUZ, email: 'a@b.co', ad: 'Ali', workspaceId: WS });
  assert.deepEqual(Object.keys(makbuz).sort(), ['odemeKimligi', 'paket', 'paketKimligi', 'paraBirimi', 'tutar']);
  assert.equal(makbuz.paraBirimi, 'TRY');
});

/* ═══════ 2) REDIS YOLU (sahte istemciyle; üretimde çalışan dal bu) ═══════ */

test('Redis yolunda jeton HAM saklanmaz ve GETDEL ile atomik tüketilir', async () => {
  const istemci = sahteRedis();
  const jeton = await tesekkurJetonuUret(ORNEK_MAKBUZ, { istemci });

  const anahtarlar = [...istemci.veri.keys()];
  assert.ok(anahtarlar.some((a) => a.startsWith('okami:tesekkur:jeton:')), 'jeton anahtarı yazılmalı');
  assert.ok(
    anahtarlar.every((a) => !a.includes(jeton)),
    'ham jeton Redis anahtarında durmamalı (özeti saklanıyor)',
  );
  const damga = istemci.cagrilar.find((c) => c.anahtar.startsWith('okami:tesekkur:odeme:'));
  assert.ok(damga.bayraklar.includes('NX'), 'ödeme damgası NX ile atılmalı');
  assert.ok(damga.bayraklar.includes('PX'), 'ödeme damgası süreli olmalı');

  const ilk = await tesekkurJetonuTuket(jeton, { istemci });
  assert.equal(ilk.durum, 'GECERLI');
  assert.deepEqual(ilk.makbuz, ORNEK_MAKBUZ);
  assert.ok(istemci.cagrilar.some((c) => c.komut === 'getdel'), 'tüketim GETDEL ile olmalı (oku+sil atomik)');

  const ikinci = await tesekkurJetonuTuket(jeton, { istemci });
  assert.equal(ikinci.durum, 'GECERSIZ');
});

test('Redis yolunda da aynı ödeme ikinci jetonu alamaz', async () => {
  const istemci = sahteRedis();
  assert.equal(typeof await tesekkurJetonuUret(ORNEK_MAKBUZ, { istemci }), 'string');
  assert.equal(await tesekkurJetonuUret(ORNEK_MAKBUZ, { istemci }), null);
});

test('Redis okuyamazsa GEÇERSİZ değil DOĞRULANAMADI döner (kesinti sessizce "sahte ziyaret" sanılmasın)', async () => {
  const yazan = sahteRedis();
  const jeton = await tesekkurJetonuUret(ORNEK_MAKBUZ, { istemci: yazan });
  const okuyan = sahteRedis({ getdelPatlasin: true });
  const sonuc = await tesekkurJetonuTuket(jeton, { istemci: okuyan });
  assert.equal(sonuc.durum, 'DOGRULANAMADI');
  assert.equal(sonuc.makbuz, null);
});

/* ═══════ 3) CALLBACK, TEŞEKKÜR YÖNLENDİRMESİ ═══════ */

test('başarılı abonelik dönüşü /tesekkur adresine 303 ile gider ve panele GİTMEZ', async () => {
  const res = await odemeDonusu();

  assert.equal(res.kod, 303);
  assert.ok(res.adres.includes('/tesekkur?jeton='), `beklenen /tesekkur adresi, gelen: ${res.adres}`);
  assert.ok(!res.adres.includes('/dashboard'), 'başarılı dal panele dönmemeli');
  assert.ok(!res.adres.includes('status=success'), 'artık durum parametresi taşınmıyor');

  const jeton = decodeURIComponent(res.adres.split('jeton=')[1]);
  const dogrulama = sahteYanit();
  await tesekkurDogrula({ body: { jeton }, query: {} }, dogrulama);
  assert.equal(dogrulama.kod, 200);
  assert.equal(dogrulama.govde.dogrulandi, true);
  assert.equal(dogrulama.govde.makbuz.odemeKimligi, 'pay-tesekkur');
  assert.equal(dogrulama.govde.makbuz.paket, 'SEO + AI SEO Paketi');
  assert.equal(dogrulama.govde.makbuz.paraBirimi, 'TRY');
  /* ⚠️⚠️ 9000 = KARTTAN GERÇEKTEN ÇEKİLEN tutar (iyzico giriş planı
     `indirimliTRY` ile kurulu). Liste fiyatını (10.000) göndermek Ads'e
     olduğundan yüksek gelir bildirmek olurdu.
     ⚠️ İDDİA AYNI, KAYNAĞI DEĞİŞTİ (08-18): eskiden ödeme satırı liste
        fiyatını taşıdığı için makbuz tutarı KATALOGDAN türetiyordu. Artık
        `cekilenTutar` sayesinde satırın kendisi doğru, makbuz da önce onu
        okuyor. Test hangi yoldan geldiğini değil, SONUCUN doğruluğunu
        kilitliyor; ikisi de 9000 vermek zorunda. */
  assert.equal(dogrulama.govde.makbuz.tutar, 9000);

  // İkinci doğrulama: dönüşüm bir daha gitmemeli.
  const tekrar = sahteYanit();
  await tesekkurDogrula({ body: { jeton }, query: {} }, tekrar);
  assert.equal(tekrar.kod, 200);
  assert.equal(tekrar.govde.dogrulandi, false);
  assert.equal(tekrar.govde.kod, 'JETON_GECERSIZ');
  assert.equal(tekrar.govde.makbuz, undefined, 'geçersiz jetona makbuz sızmamalı');
});

test('abonelik aktif değilse eski davranış korunur (başarısız dalı bu iş değiştirmedi)', async () => {
  prisma.__seed('payment', [{
    id: 'pay-basarisiz',
    workspaceId: WS,
    provider: 'iyzico',
    providerRef: 'token-basarisiz',
    packageId: 'yapay-zeka-danismanlik',
    billingType: 'SUBSCRIPTION',
    amount: '10000.00',
    currency: 'TRY',
    status: 'PENDING',
  }]);
  mock.method(globalThis, 'fetch', async () => ({
    ok: true,
    status: 200,
    json: async () => ({
      status: 'success',
      conversationId: 'pay-basarisiz',
      data: { referenceCode: 'sub-x', subscriptionStatus: 'PENDING' },
    }),
  }));

  const res = sahteYanit();
  await iyzicoCallback({ body: { token: 'token-basarisiz' }, query: {} }, res);
  assert.ok(!String(res.adres || '').includes('/tesekkur'), 'yalnız ACTIVE abonelik teşekkür sayfasına gider');
});

test('tesekkurAdresi jetonu kodlar ve jetonsuz da geçerli adres üretir', () => {
  assert.ok(tesekkurAdresi('a+b/c').endsWith('/tesekkur?jeton=a%2Bb%2Fc'));
  assert.ok(tesekkurAdresi(null).endsWith('/tesekkur'));
  assert.ok(!tesekkurAdresi(null).includes('?'), 'jeton yoksa boş parametre eklenmemeli');
});

/* ═══════ 4) SAYFA İLE SÖZLEŞME ═══════
   ⚠️⚠️ BU BÖLÜM BİR ÖLÇÜMÜN KARŞILIĞI: sunucu ve sayfa aynı işte paralel
      yazıldı ve sözleşme bir kez ayrıştı (sayfa bir sürümde veriyi belgeye
      gömülü bekliyordu, sunucu POST ile veriyordu). İkisi ayrışınca hiçbir şey
      patlamıyor: sayfa "bu sayfa ödeme sonrası açılır" diyor, dönüşüm sessizce
      hiç gitmiyor. Aşağıdaki testler o sessiz ayrışmayı gürültülü hâle
      getiriyor. */

test('sayfa, sunucudaki uç adresini birebir çağırıyor', () => {
  const sayfaBetigi = readFileSync(path.join(ROOT, 'public', 'tesekkur.js'), 'utf8');
  assert.ok(
    sayfaBetigi.includes('/api/v1/billing/tesekkur/dogrula'),
    'public/tesekkur.js doğrulama ucunu bu adresle çağırmalı',
  );
  const rota = readFileSync(path.join(ROOT, 'routes', 'billing.js'), 'utf8');
  assert.ok(rota.includes("'/tesekkur/dogrula'"), 'routes/billing.js ucu bu yolla tanımlamalı');
});

test('sayfa, makbuzun ALAN ADLARINI birebir okuyor (yazım farkı sessizce boş satır üretir)', () => {
  const sayfaBetigi = readFileSync(path.join(ROOT, 'public', 'tesekkur.js'), 'utf8');
  for (const alan of ['paket', 'paketKimligi', 'tutar', 'paraBirimi', 'odemeKimligi']) {
    assert.ok(
      sayfaBetigi.includes(`makbuz.${alan}`),
      `public/tesekkur.js makbuz.${alan} alanını okumalı (sunucu bu adla gönderiyor)`,
    );
  }
  // Yanıt zarfının adları da sözleşme: `dogrulandi` + `makbuz` + `kod`.
  for (const alan of ['dogrulandi', 'makbuz', 'kod']) {
    assert.ok(sayfaBetigi.includes(alan), `public/tesekkur.js yanıttaki ${alan} alanını kullanmalı`);
  }
});

test('/tesekkur Express\'ten çıplak belge olarak geliyor ve önbelleğe yazılmıyor', async () => {
  const res = await fetch(`http://127.0.0.1:${port}/tesekkur`);
  const govde = await res.text();
  assert.equal(res.status, 200, '/tesekkur rotası Express\'te tanımlı olmalı');
  assert.match(res.headers.get('content-type') || '', /text\/html/);
  /* ⚠️ `no-store`: geri/ileri önbelleğinden yeniden çalışan sayfa dönüşümü
     tekrar ateşler. `no-cache` bunu ENGELLEMEZ (o "doğrula" demek). */
  assert.match(res.headers.get('cache-control') || '', /no-store/);
  assert.ok(!govde.includes('/app.js'), 'onay sayfası panel kabuğunu yüklememeli');
});

/* ⚠️⚠️ NONCE'SUZ HAM BELGE YOLU KAPALI (08-15). `express.static` bu üç dosyayı
   kendi adlarıyla da sunuyordu ve o yol `serveVersionedHtml`i atlıyor: satır içi
   bloklar NONCE ALMIYOR, CSP onları bloklıyor. `/tesekkur.html` üzerinden açılan
   sayfada makbuz görünür (fetch CSP'ye takılmaz) ama dönüşüm betikleri koşmaz:
   JETON YANAR, dönüşüm HİÇ GİTMEZ ve sunucuda tek satır hata olmaz.
   ⚠️ Üretimde bugün Next'in 404'ü araya giriyordu (yollar `EXPRESS_YOLLARI`da
      yok); bu test kaynağın kendisini kilitliyor. */
test('ham .html yolları 404: nonce\'suz belge servis edilmiyor', async () => {
  const yollar = ['/tesekkur.html', '/odeme.html', '/app.html'];
  const yanitlar = await Promise.all(yollar.map((yol) => fetch(`http://127.0.0.1:${port}${yol}`)));
  for (const [i, res] of yanitlar.entries()) {
    assert.equal(res.status, 404, `${yollar[i]} ESKİ KODDA 200 + NONCE'SUZ BELGE DÖNÜYORDU`);
    assert.doesNotMatch(await res.text(), /<script/i, 'ham belge gövdesi sızmamalı');
  }
});

test('sürümlü servis yolları KIRILMADI (ham .html 404\'ünün yan hasarı yok)', async () => {
  const yanitlar = await Promise.all(['/tesekkur', '/odeme'].map((yol) => fetch(`http://127.0.0.1:${port}${yol}`)));
  for (const res of yanitlar) {
    assert.equal(res.status, 200);
    assert.match(await res.text(), /<script[^>]*nonce="/, 'sürümlü yol nonce enjekte etmeli');
  }
});

test('satır içi dönüşüm betikleri nonce alıyor ve nonce CSP başlığındakiyle aynı', async () => {
  /* ⚠️⚠️ BU TEST SIFIR DÖNÜŞÜM SINIFINI KAPATIYOR: `script-src 'self'` altında
     nonce'suz satır içi blok SESSİZCE bloklanır (konsolda hata var, sunucuda
     hiçbir iz yok). Dönüşüm olayı satır içi blokta olduğu için etiket yüklense
     bile olay hiç gitmezdi. */
  const res = await fetch(`http://127.0.0.1:${port}/tesekkur`);
  const govde = await res.text();
  const csp = res.headers.get('content-security-policy') || '';
  const nonce = (csp.match(/'nonce-([^']+)'/) || [])[1];
  assert.ok(nonce, 'CSP başlığı nonce taşımalı');

  const betikler = govde.match(/<script[^>]*>/g) || [];
  assert.ok(betikler.length >= 4, 'sayfada dönüşüm için birden çok betik bloğu olmalı');
  for (const etiket of betikler) {
    assert.ok(etiket.includes(`nonce="${nonce}"`), `nonce eksik betik: ${etiket.slice(0, 80)}`);
  }
});

test('Google Ads origin\'leri CSP script-src\'de (canlı başlıkla ölçüldü)', async () => {
  const res = await fetch(`http://127.0.0.1:${port}/tesekkur`);
  const csp = res.headers.get('content-security-policy') || '';
  const scriptSrc = (csp.split(';').find((y) => y.trim().startsWith('script-src')) || '').trim();
  for (const origin of [
    'https://www.googletagmanager.com',
    'https://googleads.g.doubleclick.net',
    'https://www.googleadservices.com',
  ]) {
    assert.ok(scriptSrc.includes(origin), `script-src ${origin} izni taşımalı (etiket bloklanır), gelen: ${scriptSrc}`);
  }
});

test('jeton log/Sentry adres maskesine giriyor (urlMask kapsamı)', () => {
  const maskeli = maskeliUrl('/tesekkur?jeton=COK-GIZLI-DEGER');
  assert.ok(!maskeli.includes('COK-GIZLI-DEGER'), 'jeton değeri log adresinde görünmemeli');
  assert.equal(maskeli, '/tesekkur?jeton=***');
});

test('makbuz doğrulama ucu PUBLIC ve iki sürüm ön ekinde de bağlı', async () => {
  /* ⚠️⚠️ İKİ AYRI SESSİZ ARIZA SINIFI BURADA KAPANIYOR:
       1. Uç `router.use(authenticateOnboarding)`in ALTINA kayarsa 401 döner;
          kullanıcının o sekmede oturumu olmayabilir, sayfa makbuzu alamaz,
          dönüşüm hiç gitmez ve sunucuda tek satır hata görünmez.
       2. Sürüm ön eki tuzağı: sayfa `/api/v1/...` çağırıyor, router iki yerden
          de bağlı (`/api/billing` ve `/api/v1/billing`). Biri düşerse 404
          alınır ve yine sessizce sıfır dönüşüm olur (08-13'te iyzico callback
          adresinde birebir bu yaşandı).
     ⚠️ İKİ İSTEK PARALEL: hız sınırlayıcı Redis'siz ortamda istek başına 2 sn
        "bağlantı hazır mı" bekliyor (sonra fail-open). Sıralı koşarsa bu tek
        test suite süresini gözle görülür uzatıyordu (ölçüldü). */
  const yollar = ['/api/v1/billing/tesekkur/dogrula', '/api/billing/tesekkur/dogrula'];
  const yanitlar = await Promise.all(yollar.map((yol) => fetch(`http://127.0.0.1:${port}${yol}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ jeton: 'gecersiz' }),
  })));

  for (const [i, res] of yanitlar.entries()) {
    const yol = yollar[i];
    assert.notEqual(res.status, 401, `${yol} kimlik istememeli (iyzico dönüşünde oturum yok)`);
    assert.notEqual(res.status, 404, `${yol} bağlı olmalı (sürüm ön eki tuzağı)`);
    assert.equal(res.status, 200);
    const govde = await res.json();
    assert.equal(govde.dogrulandi, false);
    assert.equal(govde.kod, 'JETON_GECERSIZ');
  }
});
