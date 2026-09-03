/**
 * SİHİRBAZ KALICILIĞI: KAFES YOK, YENİLEME DAYANIKLI.
 *
 * ⚠️⚠️ İKİ KARAR BİRLİKTE DURUYOR, BİRİNİ TEK BAŞINA DEĞİŞTİRME:
 *   1. Sihirbaz adımlarında ÇIKIŞ DÜĞMESİ YOK (08-14 kullanıcı kararı:
 *      "ama hala panele çık yazıyor o kısmı kaldır komple"). Kısa süre
 *      "Panele dön" / "Sonra tamamla" satırı basıldı ve kaldırıldı.
 *   2. Yarım kalan sihirbaz YALNIZ `/register` yolunda geri yükleniyor.
 *
 * Neden birlikte: durum 6 saatlik `sessionStorage` kaydında yaşıyor. Çıkış
 * düğmesi yokken geri yükleme `/dashboard` ve kökü de kapsasaydı, 2.-4. adımda
 * bırakılan sihirbaz her panel ziyaretinde yeniden açılır ve kullanıcının panele
 * ulaşacak HİÇBİR yolu kalmazdı (ölçülmüş kafes: tarayıcıda logoya basıldı,
 * sonuç hâlâ sihirbaz + kayıt duruyor). Bugünkü davranış:
 *   · `/register`  → kaldığı adımdan devam (kullanıcının bildirdiği F5 bug'ı kapalı)
 *   · `/dashboard` → PANEL açılır, sihirbaz geri gelmez
 *   · kök ve derin bağlantılar (`/billing`, `/profil`, `/admin`, `/tenant/:id`)
 *     → panel; kayıt silinmez, yalnız yok sayılır.
 *
 * ⚠️⚠️ İDDİALAR METİNLE DEĞİL YAPIYLA: gerçek fonksiyonlar (`wizardStepContent`,
 *    `wireOnboardingWizard`, kalıcılık üçlüsü ve `route()`ün geri yükleme kararı)
 *    kaynaktan çıkarılıp ÇALIŞTIRILIYOR. Metin eşleşmesi kopan bağı yakalamıyor
 *    (denetçinin geçerli eleştirisi).
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { panelKaynagi, panelKodu, fonksiyonKaynagi } from './helpers/panelKaynak.js';

const ROOT = path.dirname(fileURLToPath(new URL('../package.json', import.meta.url)));
const APP_JS = panelKaynagi();
const APP_HTML = readFileSync(path.join(ROOT, 'public', 'app.html'), 'utf8');

const KOD = panelKodu();
/* ⚠️ `fonksiyonKaynagi` ORTAK (`helpers/panelKaynak.js`). Yedi test dosyasında
   elle kopyalanmıştı ve kopyalar AYRIŞMIŞTI: 08-14'te düzeltilen "önce parametre
   listesini geç" onarımı bazılarına hiç ulaşmamıştı, yani aynı adı taşıyan
   nöbetçiler farklı şey ölçüyordu (destructuring imzalı fonksiyonda gövde boş
   dönüyor ve iddia yalancı-yeşil kalıyor). `test/ikiz-senkronu.test.js` İKİZ 12
   yerel bir kopyanın geri gelmesini engelliyor. */

/* ───────────────── Gerçek adım çizici (stub'lı ortamda) ───────────────── */

const WIZARD_STEPS = new Function(`return ${KOD.match(/const WIZARD_STEPS = (\[[^\]]*\]);/)[1]};`)();

function adimCiz(durum) {
  const onboardingWizard = {
    signup: false, step: 1, odemeBekliyor: false, odendi: false, paket: '',
    url: 'https://ornek.test', normalizedUrl: 'https://ornek.test', reachable: true,
    businessName: 'Ornek', sector: 'Sektor', city: 'Istanbul',
    competitors: [], selectedCompetitorUrls: [], rakipKapali: false, rakipHakki: null,
    installMethod: 'wordpress', loading: false, loadingCompetitors: false, status: null,
    ...durum,
  };
  /* ⚠️ RAKİP HAKKI ÜÇLÜSÜ STUB DEĞİL, GERÇEK KAYNAK (08-14): 3. adım artık
     "kaç rakip girilebilir" sorusunu sunucunun 403 gövdesinden okunan
     `rakipHakki` üzerinden cevaplıyor. Stub'lasaydık adımın en kritik yeni
     kararını (form açık mı, sayaç ne yazıyor) test hiç görmezdi. */
  const govde = `${fonksiyonKaynagi('function esc(')}
${fonksiyonKaynagi('function rakipHakkiSayisi()')}
${fonksiyonKaynagi('function rakipHakkiDoldu()')}
${fonksiyonKaynagi('function rakipSayacMetni()')}
${fonksiyonKaynagi('function wizardStepContent()')}
return wizardStepContent;`;
  const fabrika = new Function(
    'onboardingWizard', 'wizardField', 'wizardSectorField', 'validationNote', 'competitorRows',
    'selectedCompetitors', 'domainLabel', 'WIZARD_STEPS', 'INSTALL_METHODS', 'accountStepContent',
    'billingPaketleri', 'tryPrice', 'faturaAlanlariSihirbaz', 'pct', 'dateTR',
    govde,
  );
  return fabrika(
    onboardingWizard,
    () => '<div class="frow"></div>',
    () => '<div class="frow"></div>',
    () => '',
    () => '<div class="onb-note"></div>',
    () => [],
    (u) => String(u || ''),
    WIZARD_STEPS,
    { wordpress: 'WordPress', cloudflare: 'Cloudflare', manual: 'Manuel' },
    () => '<form id="wizardAccountForm"></form>',
    [],
    (n) => String(n),
    () => '',
    (v) => String(v),
    (v) => String(v),
  )();
}

/* ───────────────── Gerçek kalıcılık üçlüsü (sahte sessionStorage) ───────────────── */

function kalicilikOrtami(onboardingWizard) {
  const bas = KOD.indexOf('const SIHIRBAZ_DURUM_ANAHTARI');
  const son = KOD.indexOf('function kayitliSihirbaziAc');
  assert.ok(bas !== -1 && son > bas, 'sihirbaz kalıcılık bloğu bulunamadı');
  const depo = new Map();
  const sessionStorage = {
    getItem: (k) => (depo.has(k) ? depo.get(k) : null),
    setItem: (k, v) => { depo.set(k, String(v)); },
    removeItem: (k) => { depo.delete(k); },
  };
  return new Function(
    'sessionStorage', 'onboardingWizard',
    `${KOD.slice(bas, son)}\nreturn { yaz: sihirbazDurumunuYaz, oku: sihirbazDurumunuOku, sil: sihirbazDurumunuSil };`,
  )(sessionStorage, onboardingWizard);
}

/* ───────────────── route()'ün GERÇEK geri yükleme kararı ───────────────── */

/**
 * `route()` içindeki geri yükleme bloğunu olduğu gibi koşturur.
 * Dönen: sihirbaz açıldı mı, yoksa akış panele mi devam etti.
 */
/* Sihirbazın adresi kaynaktan okunuyor, teste elle yazılmıyor: adres değişirse
   test yanlış bir sabiti doğrulamasın. */
const SIHIRBAZ_ADRESI = (KOD.match(/const SIHIRBAZ_ADRESI = '([^']+)'/) || [])[1];

function geriYuklemeKarari(yol, kayit) {
  const bas = KOD.indexOf('const sihirbazYolu =');
  const ifAt = KOD.indexOf('if (yarimSihirbaz) {', bas);
  const son = KOD.indexOf('}', ifAt) + 1;
  assert.ok(bas !== -1 && ifAt > bas && son > ifAt, 'geri yükleme bloğu bulunamadı (route yeniden yazılmış olabilir).');
  assert.ok(SIHIRBAZ_ADRESI, 'SIHIRBAZ_ADRESI kaynakta bulunamadı.');
  let acilan = null;
  const sonuc = new Function(
    'path', 'sihirbazDurumunuOku', 'kayitliSihirbaziAc', 'SIHIRBAZ_ADRESI',
    `${KOD.slice(bas, son)}\nreturn 'PANEL';`,
  )(yol, () => kayit, (k) => { acilan = k; }, SIHIRBAZ_ADRESI);
  return { sihirbazAcildi: acilan !== null, paneleDevam: sonuc === 'PANEL' };
}

/* ───────────────── Sahte DOM (wireOnboardingWizard için) ───────────────── */

function sahteOge(baslangic = {}) {
  return {
    _oz: { ...baslangic },
    onclick: null,
    getAttribute(k) { return Object.prototype.hasOwnProperty.call(this._oz, k) ? this._oz[k] : null; },
    setAttribute(k, v) { this._oz[k] = String(v); },
    removeAttribute(k) { delete this._oz[k]; },
    hasAttribute(k) { return Object.prototype.hasOwnProperty.call(this._oz, k); },
    addEventListener() { /* bu testte kullanılmıyor */ },
  };
}

function bagla({ ogeler, onboardingWizard }) {
  const belge = {
    getElementById(id) { return ogeler[id] || null; },
    querySelectorAll() { return []; },
  };
  /* ⚠️ `onbLogoAdresi` AYRI PARÇADA (`panel/00-cekirdek.js`) tanımlı ve buraya
     GERÇEK kaynağıyla enjekte ediliyor, taklidiyle değil: bu testin konusu
     tam olarak logonun hangi durumda nereye gittiği, sahte bir yardımcı
     koysaydık test kendi taklidini doğrulardı. */
  new Function(
    '$', 'document', 'onboardingWizard',
    `${fonksiyonKaynagi('function onbLogoAdresi()')}\n`
    + `${fonksiyonKaynagi('function wireOnboardingWizard()')}\nreturn wireOnboardingWizard;`,
  )(() => null, belge, onboardingWizard)();
}

/* ───────────────────────────── Testler ───────────────────────────── */

test('sihirbaz adımlarında ÇIKIŞ DÜĞMESİ YOK (kullanıcı kararı)', () => {
  for (const signup of [false, true]) {
    for (const step of [1, 2, 3, 4]) {
      const html = adimCiz({ signup, step });
      assert.ok(!/data-wizard-iptal/.test(html),
        `adım ${step} (signup:${signup}) → çıkış düğmesi geri gelmiş. Kullanıcı bu satırı kaldırttı;\n`
        + 'geri koyacaksan route() geri yükleme yolunu da birlikte gözden geçir.');
      assert.ok(!/class="wexit"/.test(html), `adım ${step} (signup:${signup}) → wexit kabı geri gelmiş.`);
      // Adım gezinmesi DURUYOR: çıkış kalktı diye ileri/geri de kaybolmasın.
      const ileri = /class="btn btn-ink"|id="wizardSubmit"/.test(html);
      assert.ok(ileri, `adım ${step} (signup:${signup}) → ilerleme düğmesi yok.`);
      if (step > 1) assert.ok(/data-wizard-back/.test(html), `adım ${step} → "Geri" düğmesi yok.`);
    }
  }
});

test('yarım kalan sihirbaz YALNIZ sihirbaz adreslerinde geri yükleniyor', () => {
  const kayit = { step: 3, signup: false, url: 'https://ornek.test' };

  /* İki sihirbaz adresi var: `/register` kayıt akışının evi, `/kurulum` diğer
     iki girişin (panelden "Siteni ekle", ödeme dönüşü). 08-14'te yalnız
     birincisi vardı ve kullanıcı bugu ikinci kez bildirdi: sihirbaz
     `/dashboard` üstünde çizildiği için orada F5 panele düşürüyordu. */
  for (const yol of ['/register', SIHIRBAZ_ADRESI]) {
    const k = geriYuklemeKarari(yol, kayit);
    assert.equal(k.sihirbazAcildi, true,
      `${yol} geri yüklemiyor: F5 sonrası kullanıcı ilerlemesini kaybeder (iki kez bildirilen bug).`);
    assert.equal(k.paneleDevam, false, `${yol} hem sihirbazı açıp hem panele devam ediyor.`);
  }

  for (const yol of ['/dashboard', '/', '/billing', '/profil', '/admin', '/tenant/abc']) {
    const k = geriYuklemeKarari(yol, kayit);
    assert.equal(k.sihirbazAcildi, false,
      `${yol} kayıtlı sihirbazı geri açıyor. Adımlarda çıkış düğmesi YOK; bu yolda geri açmak kullanıcıyı\n`
      + '6 saat (ya da sekme kapanana kadar) panele sokmayan bir kafese kilitler. Ölçülmüş bug.');
    assert.equal(k.paneleDevam, true, `${yol} panele devam etmiyor.`);
  }
});

test('kayıt duruyor: /register\'e dönen kullanıcı kaldığı adımdan devam edebiliyor', () => {
  const onboardingWizard = {
    signup: true, step: 3, odemeBekliyor: false, url: 'https://ornek.test',
    normalizedUrl: 'https://ornek.test', businessName: 'Ornek', sector: 'S', city: 'C',
    competitors: [], selectedCompetitorUrls: [],
  };
  const kalici = kalicilikOrtami(onboardingWizard);
  kalici.yaz();
  const kayit = kalici.oku();
  assert.ok(kayit && Number(kayit.step) === 3, 'durum yazılmıyor: kayıt akışında yenileme ilerlemeyi siler.');
  // Panel yolları kaydı SİLMİYOR, yalnız yok sayıyor (kullanıcı /register'e dönebilir).
  assert.equal(geriYuklemeKarari('/dashboard', kalici.oku()).sihirbazAcildi, false);
  assert.ok(kalici.oku(), 'panel ziyareti kaydı silmiş: /register\'e dönen kullanıcı ilerlemesini kaybeder.');
  kalici.sil();
  assert.equal(kalici.oku(), null, 'silme çalışmıyor.');
});

test('sihirbazda kalan kullanıcının panele ulaşma yolu: üst çubuktaki logo', () => {
  // Hesap adımı (step 0): token yok → kök adres.
  const logo0 = sahteOge({ href: '/' });
  bagla({ ogeler: { onbLogo: logo0 }, onboardingWizard: { signup: true, step: 0 } });
  assert.equal(logo0.getAttribute('href'), '/', 'hesap adımında logo panele gidiyor: orada token yok, giriş ekranına düşer.');

  // Hesap açıldıktan sonra: panel adresi. Geri yükleme /dashboard\'ı kapsamadığı
  // için bu bağlantı GERÇEKTEN panele ulaştırıyor (yukarıdaki testle birlikte).
  const logo1 = sahteOge({ href: '/' });
  bagla({ ogeler: { onbLogo: logo1 }, onboardingWizard: { signup: true, step: 2 } });
  assert.equal(logo1.getAttribute('href'), '/dashboard',
    'logo köke gidiyor: o yol SPA dışına (ön kapı Next) çıkıyor, kullanıcı panele ulaşamıyor.');
  assert.equal(logo1.hasAttribute('data-wizard-iptal'), false,
    'logo hâlâ sihirbaz-çıkışı işareti taşıyor; o mekanizma kaldırıldı, ölü işaret bırakma.');

  /* ⚠️⚠️ ÖDEME EKRANI AYRIK (09-03 kullanıcı kararı): logo panele DEĞİL ana
     sayfaya gidiyor. Marka logosuna basan kişi ana sayfayı bekliyor; ödemenin
     ortasında panele fırlamak sürpriz. `odemeBekliyor` adım numarasından
     BAĞIMSIZ, o yüzden step 2 ile birlikte deneniyor: koşul yanlışlıkla
     `step`e bağlanırsa bu satır kırmızı verir. */
  const logoOdeme = sahteOge({ href: '/dashboard' });
  bagla({ ogeler: { onbLogo: logoOdeme }, onboardingWizard: { signup: true, step: 2, odemeBekliyor: true } });
  assert.equal(logoOdeme.getAttribute('href'), '/',
    'ödeme ekranında logo panele gidiyor: ödemenin ortasındaki kullanıcı dashboard\'a fırlıyor.');

  /* ⚠️ LOGO ÖDEME EKRANINDA DA BAĞLANTI KALMAK ZORUNDA. O adımda geri düğmesi
     yok ve "Ücretsiz kademeyle devam et" yalnız paket satın alınamazken
     çıkıyor; logoyu tıklanamaz yapmak kullanıcıyı ödeme ekranına kilitler
     (KAFES). Adres boş/kaldırılmışsa bu satır kırmızı verir. */
  assert.ok(logoOdeme.getAttribute('href'), 'ödeme ekranında logonun adresi düşmüş: o ekranda başka çıkış yok.');
});

test('kayıt yalnız iki yerde siliniyor: kurulum bitince ve oturum kapanınca', () => {
  const silenler = [
    ['store.clear', KOD.slice(KOD.indexOf('clear() {'), KOD.indexOf('clear() {') + 260)],
    ['submitOnboardingWizard', fonksiyonKaynagi('async function submitOnboardingWizard(')],
  ];
  for (const [ad, kaynak] of silenler) {
    assert.match(kaynak, /sihirbazDurumunuSil\(\)/,
      `${ad} kaydı silmiyor. Kurulum bittikten (ya da çıkış yaptıktan) sonra kayıt kalırsa /register\n`
      + 'ziyaretinde bitmiş bir kurulum yeniden açılır.');
  }
});

test('kaldırılan çıkış satırının CSS\'i de kalmadı (ölü kural yok)', () => {
  const kurallar = APP_HTML.replace(/\/\*[\s\S]*?\*\//g, '');
  assert.ok(!/\.wexit/.test(kurallar), 'wexit kuralları duruyor ama markup üretilmiyor: ölü CSS.');
  assert.ok(
    !/\.okami-onb \[hidden\]\s*\{/.test(APP_HTML),
    'blanket [hidden] kuralı geri gelmiş: iyzico kart formu bizim DOM\'umuza çiziliyor ve o kural onu öldürüyor.',
  );
});
