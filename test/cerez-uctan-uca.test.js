/**
 * `cerez.js` UÇTAN UCA: GERÇEK DOSYA, GERÇEK IIFE, SAHTE DOM.
 *
 * ⚠️⚠️ NEDEN VAR. Mevcut nöbetçilerin hepsi ya kaynak METNİ tarıyor ya da tek
 *    bir fonksiyonu kesip yalıtılmış bir kapsamda koşturuyor. İkisi de bu
 *    dosyanın en pahalı hatalarını GÖRMÜYOR, çünkü o hatalar tek tek
 *    fonksiyonlarda değil ARALARINDAKİ SIRADA yaşıyor. Depoda ölçülmüş iki
 *    örnek:
 *      · 08-22: `yapilandirilan` işareti `onload` içinde konuyordu ve her
 *        `config` iki kez gidiyordu. Kaynak taraması göremedi (betik sayısı
 *        1'di), fonksiyon testi göremedi (`etiketiYukle` stub'lıydı).
 *      · 08-22: yasal metin "rıza öncesi istek gitmez" diyordu, kod tersini
 *        yapıyordu; fark yalnız dosya BAŞTAN SONA koşturulunca görülüyor.
 *
 * ⚠️ Bant BİLEREK kapalı kipte (`data-bant="kapali"`): bu süitin konusu etiket
 *    ve piksel sırası, bant arayüzü değil (onun kendi süitleri var). Kapalı kip
 *    `/odeme` sayfasının gerçek kipi, uydurma bir durum değil.
 *
 * ⚠️ AĞA HİÇ ÇIKILMIYOR: `document.createElement('script')` sahte, `src`
 *    yalnız kaydediliyor. `connect.facebook.net` ve `googletagmanager.com`
 *    gerçekten çağrılmıyor.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const KOK = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CEREZ = readFileSync(path.join(KOK, 'public', 'cerez.js'), 'utf8');

/**
 * Dosyayı sahte bir DOM'da baştan sona koşturur.
 * @param {{cerez?:string, piksel?:string, pikselKapali?:boolean}} secenekler
 */
function kos({ cerez = '', piksel = '1234567890123', pikselKipi = null, yol = '/' } = {}) {
  const betikler = [];
  const dinDoc = [];
  const dinWin = [];
  const zaman = [];
  const bosta = [];
  const cerezYazimlari = [];
  let cerezKutusu = cerez;
  let yenilendi = 0;

  const eleman = () => ({
    className: '', innerHTML: '', style: {},
    setAttribute() {}, getAttribute: () => null,
    appendChild() {}, addEventListener() {}, removeEventListener() {},
    querySelector: () => eleman(), closest: () => null, contains: () => false,
    showModal() {}, close() {}, open: false, parentNode: null,
  });

  const belge = {
    readyState: 'complete',
    visibilityState: 'visible',
    /* ⚠️ `data-bant=kapali` + istenirse `data-piksel=kapali`: dosya bu iki
       bayrağı `document.currentScript`ten okuyor ve `async` yüklenirse null
       döner (gerekçe kaynakta). */
    currentScript: {
      getAttribute: (ad) => {
        if (ad === 'data-bant') return 'kapali';
        if (ad === 'data-piksel') return pikselKipi;
        return null;
      },
    },
    get cookie() { return cerezKutusu; },
    set cookie(v) {
      cerezYazimlari.push(v);
      const [ciftler] = v.split(';');
      const [ad, deger] = ciftler.split('=');
      if (/max-age=0/.test(v)) {
        cerezKutusu = cerezKutusu.split('; ').filter((c) => !c.startsWith(`${ad}=`)).join('; ');
      } else {
        cerezKutusu = cerezKutusu ? `${cerezKutusu}; ${ad}=${deger}` : `${ad}=${deger}`;
      }
    },
    createElement: (etiket) => (etiket === 'script'
      ? { tagName: 'SCRIPT', async: false, src: '', onload: null, onerror: null }
      : eleman()),
    head: { appendChild: (d) => betikler.push(d) },
    body: { appendChild() {} },
    addEventListener: (t, f) => dinDoc.push({ t, f }),
    removeEventListener: (t, f) => {
      const i = dinDoc.findIndex((d) => d.t === t && d.f === f);
      if (i > -1) dinDoc.splice(i, 1);
    },
    querySelector: () => null,
    getElementById: () => null,
  };

  const pencere = {
    addEventListener: (t, f) => dinWin.push({ t, f }),
    removeEventListener() {},
    requestAnimationFrame: (f) => f(),
    requestIdleCallback: (f) => bosta.push(f),
  };

  const yerel = new Map();
  const depo = {
    getItem: (k) => (yerel.has(k) ? yerel.get(k) : null),
    setItem: (k, v) => yerel.set(k, String(v)),
    removeItem: (k) => yerel.delete(k),
  };

  const konum = {
    protocol: 'https:',
    hostname: 'www.okamihub.com',
    pathname: yol,
    reload: () => { yenilendi += 1; },
  };

  /* Kimliği sabitlemek için dosyadaki boş piksel kimliği enjekte ediliyor.
     ⚠️ Kaynağın geri kalanına DOKUNULMUYOR: değişen tek şey bu sabit. */
  const kaynak = CEREZ.replace(/var META_PIKSEL = '[^']*';/, `var META_PIKSEL = '${piksel}';`);
  assert.ok(kaynak !== CEREZ || piksel === '', 'META_PIKSEL sabiti bulunamadı, enjeksiyon başarısız.');

  // eslint-disable-next-line no-new-func
  new Function('window', 'document', 'location', 'localStorage', 'setTimeout', kaynak)(
    pencere, belge, konum, depo,
    (f, ms) => { zaman.push({ f, ms }); return zaman.length; },
  );

  /* ⚠️⚠️ `fbq` SARMALANMIYOR, KUYRUĞU DOĞRUDAN OKUNUYOR. İlk denemede çağrıları
     kaydetmek için bir sarmalayıcı yazıldı ve DÖRT TEST YANLIŞ SEBEPLE
     KIRILDI: Meta'nın stub'ı çağrıları kendi `fbq.queue` dizisine yazıyor,
     sarmalayıcı ok fonksiyonunda ise `queue` özelliği yok. Yani test, kodun
     hatasını değil kendi harness'ının hatasını ölçüyordu.
     ⚠️ Ders: `fbq` düz bir fonksiyon değil, ÜZERİNDE DURUM TAŞIYAN bir nesne
        (`queue`, `callMethod`, `loaded`, `version`). Sarmalarsan hepsini
        taşımak zorundasın; okumak daha ucuz. */
  return {
    pencere,
    betikler,
    cerezYazimlari,
    /** dataLayer'a düşen çağrılar, dizi hâlinde. */
    dataLayer: () => (pencere.dataLayer || []).map((a) => Array.from(a)),
    /** fbq kuyruğuna girmiş ham çağrılar (piksel inmediği için kuyruk boşalmıyor). */
    fbqKuyrugu: () => (pencere.fbq && pencere.fbq.queue ? pencere.fbq.queue.map((a) => Array.from(a)) : []),
    yuklenenBetikler: () => betikler.map((b) => b.src),
    /** SPA'nın pushState ile adresi değiştirmesini taklit eder. */
    yolaGec: (y) => { konum.pathname = y; },
    tetikle: () => {
      for (const d of dinWin.slice()) if (d.t === 'load') d.f();
      for (const z of zaman.splice(0)) z.f();
      for (const f of bosta.splice(0)) f();
    },
    yenilendi: () => yenilendi,
  };
}

const RIZA_VAR = `okami_cerez=${encodeURIComponent(JSON.stringify({ v: 3, reklam: true, t: 'x' }))}`;
const RIZA_YOK = `okami_cerez=${encodeURIComponent(JSON.stringify({ v: 3, reklam: false, t: 'x' }))}`;

/* ═══ 1) İLK BOYAMA: HİÇBİR BETİK İNMİYOR ═══ */

test('⚠️⚠️ ilk boyamada NE etiket NE piksel iniyor (mobil skorun tek büyük kalemi)', () => {
  const o = kos();
  assert.deepEqual(o.yuklenenBetikler(), [], 'Betikler ilk boyamada iniyor: gecikmenin anlamı kalmaz.');
});

/* ═══ 2) RIZA SIRASI ═══ */

test('⚠️⚠️ fbq kuyruğunun İLK elemanı consent revoke', () => {
  const kuyruk = kos().fbqKuyrugu();
  assert.ok(kuyruk.length > 0, 'fbq kuyruğu boş: iskelet hiç kurulmamış.');
  assert.deepEqual(
    kuyruk[0], ['consent', 'revoke'],
    'Kuyruğun başında revoke yok: piksel inince önce init koşar, _fbp yazılır ve PageView gider.',
  );
});

test('gtag consent default dört sinyalde de denied', () => {
  const varsayilan = kos().dataLayer().find((c) => c[0] === 'consent' && c[1] === 'default');
  assert.ok(varsayilan, 'consent default hiç gönderilmemiş.');
  for (const anahtar of ['ad_storage', 'ad_user_data', 'ad_personalization', 'analytics_storage']) {
    assert.equal(varsayilan[2][anahtar], 'denied', `${anahtar} varsayılanda denied değil.`);
  }
});

/* ═══ 3) RIZA YOKKEN: BETİK İNER, OLAY GİTMEZ ═══ */

test('⚠️⚠️ rıza YOKKEN piksel iniyor ama consent hâlâ revoke (Meta\'da çerezsiz kip yok)', () => {
  const o = kos({ cerez: RIZA_YOK });
  o.tetikle();
  const betikler = o.yuklenenBetikler();
  assert.ok(
    betikler.some((s) => s.includes('connect.facebook.net')),
    'Piksel hiç inmiyor: "advanced" kipin Meta karşılığı betiğin inmesi.',
  );
  const kuyruk = o.fbqKuyrugu();
  assert.equal(
    kuyruk.some((c) => c[0] === 'consent' && c[1] === 'grant'), false,
    'Rıza YOKKEN grant gönderilmiş: piksel çerez yazar ve olay gönderir.',
  );
  /* Google tarafında karşılığı: `consent update` de gitmemeli. */
  assert.equal(
    o.dataLayer().some((c) => c[0] === 'consent' && c[1] === 'update'), false,
    'Reddedilmiş rızada consent update gitmiş.',
  );
});

test('rıza yokken _fbp/_fbc gibi bir çerez BİZ yazmıyoruz', () => {
  const o = kos({ cerez: RIZA_YOK });
  o.tetikle();
  for (const yazim of o.cerezYazimlari) {
    assert.equal(/^_fb[pc]=/.test(yazim) && !/max-age=0/.test(yazim), false, `Beklenmedik çerez yazımı: ${yazim}`);
  }
});

/* ═══ 4) RIZA VARKEN ═══ */

test('⚠️ kayıtlı rıza varsa grant gidiyor ve iki betik de iniyor', () => {
  const o = kos({ cerez: RIZA_VAR });
  o.tetikle();
  assert.deepEqual(
    o.fbqKuyrugu().filter((c) => c[0] === 'consent'),
    [['consent', 'revoke'], ['consent', 'grant']],
    'Sıra bozuk: revoke önce, grant sonra olmak zorunda.',
  );
  const betikler = o.yuklenenBetikler();
  assert.ok(betikler.some((s) => s.includes('connect.facebook.net')), 'Piksel inmemiş.');
  assert.ok(betikler.some((s) => s.includes('googletagmanager.com')), 'Google etiketi inmemiş.');
});

test('⚠️⚠️ piksel SAYFA BAŞINA TEK KEZ iniyor ve PageView TEK', () => {
  const o = kos({ cerez: RIZA_VAR });
  o.tetikle();
  o.tetikle(); // ikinci vana yolu
  const piksel = o.yuklenenBetikler().filter((s) => s.includes('connect.facebook.net'));
  assert.equal(piksel.length, 1, `Piksel ${piksel.length} kez indi: her indirme yeni bir PageView demek.`);
  const sayfaGoruntuleme = o.fbqKuyrugu().filter((c) => c[0] === 'track' && c[1] === 'PageView');
  assert.equal(sayfaGoruntuleme.length, 1, 'PageView birden fazla: GA4\'te 08-22\'de ölçülen çift sayım hatasının aynısı.');
  const init = o.fbqKuyrugu().filter((c) => c[0] === 'init');
  assert.equal(init.length, 1, 'init birden fazla çağrılmış.');
});

test('init, PageView\'den ÖNCE ve revoke\'tan SONRA', () => {
  const kuyruk = kos({ cerez: RIZA_VAR });
  kuyruk.tetikle();
  const q = kuyruk.fbqKuyrugu().map((c) => c.slice(0, 2).join(':'));
  const i = (p) => q.findIndex((x) => x.startsWith(p));
  assert.ok(i('consent:revoke') < i('init'), 'revoke init\'ten sonra.');
  assert.ok(i('init') < i('track:PageView'), 'PageView init\'ten önce: piksel kimliksiz olay gönderir.');
});

/* ═══ 5) KAPSAM ═══ */

test('⚠️⚠️ data-piksel="kapali": Google iniyor, Meta hiçbir yolda İNMİYOR', () => {
  for (const yol of ['/dashboard', '/register', '/']) {
    const o = kos({ cerez: RIZA_VAR, pikselKipi: 'kapali', yol });
    o.tetikle();
    const betikler = o.yuklenenBetikler();
    assert.ok(betikler.some((s) => s.includes('googletagmanager.com')), 'Google etiketi de kapanmış: bayrak fazla geniş.');
    assert.equal(
      betikler.some((s) => s.includes('connect.facebook.net')), false, `${yol}: piksel inmiş.`,
    );
  }
});

test('⚠️⚠️ data-piksel="yalniz-giris": PANEL ekranlarında Meta İNMİYOR', () => {
  for (const yol of ['/dashboard', '/kurulum', '/admin', '/dashboard/']) {
    const o = kos({ cerez: RIZA_VAR, pikselKipi: 'yalniz-giris', yol });
    o.tetikle();
    assert.equal(
      o.yuklenenBetikler().some((s) => s.includes('connect.facebook.net')), false,
      `${yol}: panel ekranında piksel inmiş; her ekran Meta'ya PageView yazar ve yeniden `
      + 'pazarlama listesi ödeyen müşterilerle dolar.',
    );
  }
});

test('⚠️⚠️ data-piksel="yalniz-giris": KAYIT ekranında Meta İNİYOR (ilk yazımın hatası)', () => {
  /* `app.html` YALNIZ paneli sunmuyor; aynı kabuk `/register` ve `/login`i de
     çiziyor. Bayrak "kapali" bırakılsaydı Meta reklamından doğrudan
     `/register`e inen ziyaretçide `_fbp`/`_fbc` hiç yazılmaz ve sunucudan
     giden CompleteRegistration en güçlü iki sinyalini kaybederdi. Landing
     üzerinden gelenlerde görünmediği için hata SESSİZ kalırdı. */
  for (const yol of ['/login', '/register', '/verify-email', '/reset-password', '/register/']) {
    const o = kos({ cerez: RIZA_VAR, pikselKipi: 'yalniz-giris', yol });
    o.tetikle();
    assert.ok(
      o.yuklenenBetikler().some((s) => s.includes('connect.facebook.net')),
      `${yol}: oturumsuz ekranda piksel inmemiş; huninin içi ölçüm dışında kalır.`,
    );
  }
});

test('⚠️ yol ÇAĞRI ANINDA okunuyor: /login\'den panele geçen müşteri sayılmıyor', () => {
  /* Dönen müşteri `/login` açıyor, oturum bulunuyor, panel pushState ile
     `/dashboard`a geçiyor. Yükleme gecikmeli olduğu için o an adres çoktan
     `/dashboard`. Betik çözümlenirken ölçseydik o müşteri her oturumda bir
     PageView yazardı. */
  const o = kos({ cerez: RIZA_VAR, pikselKipi: 'yalniz-giris', yol: '/login' });
  o.yolaGec('/dashboard');
  o.tetikle();
  assert.equal(
    o.yuklenenBetikler().some((s) => s.includes('connect.facebook.net')), false,
    'Yol betik çözümlenirken sabitlenmiş: giriş yapmış müşteri her oturumda bir PageView yazar.',
  );
});

test('bayrak YOKKEN piksel her yolda iniyor (landing ve /odeme davranışı)', () => {
  for (const yol of ['/', '/odeme']) {
    const o = kos({ cerez: RIZA_VAR, yol });
    o.tetikle();
    assert.ok(
      o.yuklenenBetikler().some((s) => s.includes('connect.facebook.net')),
      `${yol}: bayraksız sayfada piksel inmemiş.`,
    );
  }
});

test('piksel kimliği BOŞKEN connect.facebook.net\'e hiç istek yok', () => {
  const o = kos({ cerez: RIZA_VAR, piksel: '' });
  o.tetikle();
  assert.equal(
    o.yuklenenBetikler().some((s) => s.includes('facebook')), false,
    'Kimlik yokken bile Meta\'ya istek gidiyor: reklam hesabı açılmadan dosya yayında duramaz.',
  );
});
