/**
 * GOOGLE ADS "ABONELİK BAŞLATILDI" DÖNÜŞÜMÜ: ONAY SAYFASI + TEK KULLANIM + RIZA.
 *
 * ⚠️⚠️ 2026-08-14: DÖNÜŞÜM PANELDEN ÇIKTI, GERÇEK BİR ONAY SAYFASINA TAŞINDI
 *    (`public/tesekkur.html`). Google'ın kurulum talimatı olayı "dönüşüm
 *    tamamlandıktan SONRA açılan satın alma onay sayfasında" istiyor; bizde öyle
 *    bir sayfa yoktu ve ödeme dönüşü panele düşüyordu. Snippet panele konsaydı
 *    panel her açıldığında dönüşüm sayılırdı.
 *
 * ⚠️⚠️ DÖRT AYRI YANLIŞ YOL VAR, DÖRDÜ DE SESSİZ:
 *   1. ÇİFT SAYIM. Yeni sayfa devreye girerken paneldeki gönderim kalsaydı aynı
 *      ödeme iki kez sayılırdı.
 *   2. JETONSUZ SAYIM. Sayfa adres çubuğundan açılabiliyor; dönüşüm yalnız
 *      sunucunun tek kullanımlık jetonuna bağlı olmalı.
 *   3. YENİLEME. Aynı belge tekrar çalışırsa olay ikinci kez gider; ilk savunma
 *      sunucunun jetonu yakması, ikincisi `okami:ads-donusum` damgası.
 *   4. YER TUTUCU. Sunucu JSON'u tek argümanlı `replace()` ile basıyor; yer
 *      tutucu belgede iki kez geçerse yorum doldurulur, veri bloğu boş kalır ve
 *      dönüşüm SESSİZCE hiç gitmez (ilk sürümde tarayıcıda ölçüldü).
 *
 * ⚠️ İDDİALAR DAVRANIŞSAL: `tesekkur.html`in satır içi blokları, `tesekkur.js`
 *    ve `app.js`in ilgili fonksiyonu kaynaktan çıkarılıp sahte ortamda GERÇEKTEN
 *    çalıştırılıyor. Metin araması yalnız iki yerde: `<head>` sırası (Google'ın
 *    şartı zaten sıra) ve rıza metninin doğruluğu.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { panelKaynagi, fonksiyonKaynagi } from './helpers/panelKaynak.js';
/* ⚠️ `fonksiyonKaynagi` ORTAK (`helpers/panelKaynak.js`). Yedi test dosyasında
   elle kopyalanmıştı ve kopyalar AYRIŞMIŞTI: 08-14'te düzeltilen "önce parametre
   listesini geç" onarımı bazılarına hiç ulaşmamıştı, yani aynı adı taşıyan
   nöbetçiler farklı şey ölçüyordu (destructuring imzalı fonksiyonda gövde boş
   dönüyor ve iddia yalancı-yeşil kalıyor). `test/ikiz-senkronu.test.js` İKİZ 12
   yerel bir kopyanın geri gelmesini engelliyor. */
/* ⚠️ ARGÜMAN SIRASI TERS: yerel kopya `(kaynak, imza)` alıyordu,
   ortak sürüm `(imza, kod)`. Çağrılar buna göre çevrildi. */

const ROOT = path.dirname(fileURLToPath(new URL('../package.json', import.meta.url)));
const yorumsuz = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
const oku = (...p) => readFileSync(path.join(ROOT, ...p), 'utf8');
const CEREZ_HAM = oku('public', 'cerez.js');
const CEREZ = yorumsuz(CEREZ_HAM);
const APP = yorumsuz(panelKaynagi());
const ODEME_HTML = oku('public', 'odeme.html');
const TESEKKUR_HTML = oku('public', 'tesekkur.html');
const TESEKKUR_JS = oku('public', 'tesekkur.js');

function parcaKaynagi(kaynak, bas, son) {
  const a = kaynak.indexOf(bas);
  assert.notEqual(a, -1, `blok bulunamadı: ${bas}`);
  const b = kaynak.indexOf(son, a + 1);
  assert.ok(b > a, `blok sonu bulunamadı: ${son}`);
  return kaynak.slice(a, b);
}

/* ═════ 1. ONAY SAYFASININ <head> SIRASI (Google'ın şartı) ═════ */

/* ⚠️⚠️ 09-19: KOŞULSUZ `<script async src=...>` ETİKETİ KALDIRILDI. Yerine rıza
   kapısının arkasında çalışan satır içi yükleyici geldi; sabit de onun ayırt
   edici parçasını tutuyor. Eski hâli `'<script async src="...gtag/js?id=..."></script>'`
   idi ve tanımı gereği rızadan önce istek atıyordu. */
const ETIKET_KAYNAGI = 'https://www.googletagmanager.com/gtag/js?id=AW-18344712328';
const RIZA_KAPISI = 'if (!window.okamiReklamRizasi) return;';

test('Google etiketi <head> içinde, RIZA KAPISININ ardında ve dönüşüm bloğu HEMEN SONRASINDA', () => {
  const head = TESEKKUR_HTML.slice(0, TESEKKUR_HTML.indexOf('</head>'));
  assert.ok(head.includes(ETIKET_KAYNAGI), 'gtag.js kaynağı head\'den düşmüş.');
  assert.ok(head.includes(RIZA_KAPISI),
    'Rıza kapısı kaldırılmış: etiket yeniden koşulsuz iniyor demektir.');
  /* ⚠️ HTML YORUMLARI DÜŞÜLÜYOR: head, kaldırılan koşulsuz etiketi bir yorumda
     ANLATIYOR ("eskiden burada <script async src=... duruyordu"). Yorum
     düşülmezse nöbetçi kendi açıklamasına takılır (ölçüldü). */
  const headKod = head.replace(/<!--[\s\S]*?-->/g, ' ');
  assert.ok(
    !/<script[^>]+src\s*=\s*["'][^"']*googletagmanager/i.test(headKod),
    'Koşulsuz gtag.js script etiketi geri gelmiş; rızadan önce istek atar.',
  );

  const yukleyiciSon = head.indexOf(RIZA_KAPISI) + RIZA_KAPISI.length;
  const configAt = head.indexOf("gtag('config', 'AW-18344712328')");
  const olayAt = head.indexOf("'send_to': 'AW-18344712328/uDNLCLuFi9wcEIixuKtE'");
  assert.ok(configAt > yukleyiciSon, 'gtag config yükleyiciden önce geliyor.');
  assert.ok(olayAt > configAt, 'Dönüşüm bloğu Google etiketinden ÖNCE; Google sıranın bozulmamasını şart koşuyor.');

  /* Etiket bloğu ile olay bloğu arasında BAŞKA script olmamalı: Google'ın
     talimatı "hemen sonrasına yapıştırın". */
  const arada = head.slice(head.indexOf('</script>', configAt), olayAt);
  assert.equal(
    (arada.match(/<script/g) || []).length, 1,
    'Google etiketi ile dönüşüm bloğu arasına başka bir script girmiş.',
  );
  assert.match(arada, /<!-- Event snippet for Abonelik Başlatıldı/, 'Google\'ın yorum satırı korunmalı.');

  /* Olay bloğu para birimini değiştirmemeli. */
  assert.match(head.slice(olayAt), /'currency': 'TRY'/);
});

/* ═════ 2. BAŞTAKİ SATIR İÇİ BLOKLAR GERÇEKTEN KOŞUYOR ═════ */

/** `<script>` (özniteliksiz) bloklarını belgedeki sırayla döndürür. */
function satirIciBloklar(html) {
  return [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
}

/**
 * Sayfanın başındaki dört bloğu (jeton temizliği + consent + Google etiketi +
 * olay tanımı) tek bir küresel kapsamda, BELGEDEKİ SIRAYLA çalıştırır;
 * tarayıcıdaki durum budur.
 *
 * KRİTİK: DÖRDÜNCÜ BLOK 08-15'te EKLENDİ (jetonu adresten silen blok) ve sırası
 *    ölçümün konusu: gtag config satırı belge ayrıştırılırken koşuyor, yani
 *    jeton o an adreste duruyorsa Google'a sayfa adresi olarak bildiriliyor.
 *    `dataLayer.push` sarmalanıp her çağrıda adresin o anki hâli kaydediliyor;
 *    aşağıdaki test bunun üstünde.
 */
function basOrtami({ cookie = '', jeton = '' } = {}) {
  const bloklar = satirIciBloklar(TESEKKUR_HTML);
  assert.equal(bloklar.length, 4,
    'Beklenen dört satır içi blok yok (jeton temizliği + consent + etiket + olay).');
  const adres = { search: jeton ? `?jeton=${jeton}` : '', pathname: '/tesekkur' };
  const gecmis = {
    cagrildi: 0,
    replaceState: (_a, _b, yol) => { gecmis.cagrildi += 1; adres.search = ''; adres.yeniYol = yol; },
  };
  const dataLayer = [];
  /** Her dataLayer çağrısında adresin o anki hâli (jeton sızıntısı ölçümü). */
  const adresIzi = [];
  dataLayer.push = function (...a) {
    adresIzi.push(adres.search);
    return Array.prototype.push.apply(this, a);
  };
  const win = { dataLayer };
  /* ⚠️ 09-19: SAHTE BELGE createElement/head TAŞIYOR. Etiket artık rıza varsa
     `document.createElement('script')` ile ekleniyor; eskiden koşulsuz bir
     `<script>` etiketiydi ve bu ortam DOM'suz çalışabiliyordu. `betikler`
     ayrıca ölçümün kendisi: rıza yokken bu dizi BOŞ kalmalı. */
  const betikler = [];
  const doc = {
    cookie,
    createElement: () => ({ set src(v) { this._src = v; }, get src() { return this._src; } }),
    head: { appendChild: (el) => betikler.push(el.src) },
  };
  // eslint-disable-next-line no-new-func
  new Function('window', 'document', 'dataLayer', 'location', 'history', 'URLSearchParams', bloklar.join('\n'))(
    win, doc, dataLayer, adres, gecmis, URLSearchParams,
  );
  const oku = () => {
    const cagrilar = dataLayer.map((a) => Array.from(a));
    return {
      donusumler: cagrilar.filter((a) => a[0] === 'event' && a[1] === 'conversion').map((a) => a[2]),
      consent: cagrilar.filter((a) => a[0] === 'consent').map((a) => a[2]),
      config: cagrilar.filter((a) => a[0] === 'config').map((a) => a[1]),
      /* ⚠️ `ads_data_redaction`: rıza yokken tıklama kimliğinin (gclid)
         taşınmaması. Ayrı okunuyor çünkü `consent` çağrısı değil, `set`. */
      redaction: cagrilar.some((a) => a[0] === 'set' && a[1] === 'ads_data_redaction' && a[2] === true),
      /** Üçüncü tarafa GERÇEKTEN inen betiklerin adresleri (rıza yokken boş). */
      betikler,
    };
  };
  return { win, oku, adres, gecmis, adresIzi };
}

test('jeton adresten Google etiketi çalışmadan ÖNCE siliniyor (üçüncü tarafa gitmiyor)', () => {
  const jeton = 'a'.repeat(43);
  const o = basOrtami({ jeton });
  assert.equal(o.adres.search, '',
    'ÖLÇÜLMÜŞ SIZINTI: gtag config satırı head\'de koşuyor ve tesekkur.js defer olduğu için '
    + 'adres o an hâlâ ?jeton=<43 karakter> taşıyordu; jeton Google\'a page_location olarak gidiyordu.');
  assert.equal(o.win.okamiOdemeJetonu, jeton,
    'Jeton silinirken değişkene taşınmazsa makbuz hiç sorulmaz ve dönüşüm sessizce sıfırlanır.');
  assert.ok(o.adresIzi.length > 0, 'Head blokları dataLayer\'a hiç yazmamış (kurulum bozuk).');
  assert.deepEqual([...new Set(o.adresIzi)], [''],
    'Adres HÂLÂ jetonlu iken Google veri katmanına yazılıyor.');
  assert.equal(o.gecmis.cagrildi, 1, 'Adres temizliği replaceState ile bir kez yapılmalı.');
});

test('jeton yoksa adres kurcalanmıyor (gereksiz replaceState yok)', () => {
  const o = basOrtami({ jeton: '' });
  assert.equal(o.gecmis.cagrildi, 0);
  assert.equal(o.win.okamiOdemeJetonu, '');
});

test('⚠️⚠️ RIZA YOKKEN etiket ne yapılandırılıyor ne de İNİYOR (rıza öncesi aktarım yok)', () => {
  /* ⚠️⚠️ BU TEST 09-19'DA TERSİNE ÇEVRİLDİ. Eski hâli "etiket bu sayfada rıza
     kapısı olmadan çalışmalı" diyordu (08-14 kullanıcı kararı). Kaldırıldı:
     gtag.js'i indiren istek tek başına IP + User-Agent + sayfa adresi taşıyor,
     yani rızaya tabi işleme rızadan ÖNCE yapılıyordu (KVKK Çerez Rehberi
     s.28-29; Kurul 08/08/2024, 2024/1361). */
  const { oku } = basOrtami();
  const { config, donusumler, betikler } = oku();
  assert.deepEqual(betikler, [],
    'Rıza yokken googletagmanager.com\'a istek gidiyor: rıza öncesi yurt dışı aktarım.');
  assert.deepEqual(config, [],
    'Rıza yokken gtag config çalışıyor; kapı yalnız betiği değil yapılandırmayı da durdurmalı.');
  assert.deepEqual(donusumler, [],
    'Olay makbuz doğrulanmadan gitmemeli; adresi bilen herkes dönüşüm üretebilirdi.');
});

test('⚠️ AÇIK RIZA varsa etiket yapılandırılıyor ve İNİYOR (ölçüm gerçekten çalışıyor)', () => {
  const cookie = 'okami_cerez=' + encodeURIComponent(JSON.stringify({ v: 1, reklam: true }));
  const { config, betikler } = basOrtami({ cookie }).oku();
  assert.deepEqual(config, ['AW-18344712328'], 'Rıza verildiği hâlde etiket yapılandırılmıyor.');
  assert.deepEqual(betikler, [ETIKET_KAYNAGI],
    'Rıza verildiği hâlde gtag.js inmiyor: dönüşüm hiç ölçülmez.');
});

test('olay bloğu Google\'ın yükünü birebir kuruyor (send_to + TRY + gerçek tutar)', () => {
  const { win, oku } = basOrtami();
  assert.equal(typeof win.okamiAbonelikDonusumu, 'function',
    'Dönüşüm yükü head\'deki olay bloğunda olmalı; tesekkur.js yalnız çağırıyor.');
  win.okamiAbonelikDonusumu(10000, 'pay-42');
  const { donusumler } = oku();
  assert.equal(donusumler.length, 1);
  assert.equal(donusumler[0].send_to, 'AW-18344712328/uDNLCLuFi9wcEIixuKtE');
  assert.equal(donusumler[0].value, 10000, 'Sabit 1.0 ile Ads ROAS hesaplayamaz, üç paket aynı görünür.');
  assert.equal(donusumler[0].currency, 'TRY');
  assert.equal(donusumler[0].transaction_id, 'pay-42');
});

test('açık ret kayıtlıysa consent denied yazılıyor (çerez yazılmaz, ölçüm modellenir)', () => {
  const cookie = 'okami_cerez=' + encodeURIComponent(JSON.stringify({ v: 1, reklam: false }));
  const { consent } = basOrtami({ cookie }).oku();
  assert.equal(consent.length, 1);
  assert.equal(consent[0].ad_storage, 'denied', 'Bandda "Hepsini Reddet" diyene çerez yazılmamalı.');
  assert.equal(consent[0].ad_user_data, 'denied');
  assert.equal(consent[0].ad_personalization, 'denied');
});

test('⚠️⚠️ AÇIK RIZA varsa granted; KARAR YOKSA denied', () => {
  /* ⚠️⚠️ BU TEST 2026-08-22'DE TERSİNE ÇEVRİLDİ ve sebebi burada yazılı, çünkü
     eskisi bilerek yazılmış bir taahhüttü ("kayıtlı karar yoksa/kabulse
     granted").
     Denetimde ölçüldü: `okami_cerez` HİÇ YOKKEN sayfa `ad_storage: 'granted'`
     yazıyor ve hiç rıza vermemiş ziyaretçinin cihazına `_gcl_au` (90 gün)
     düşüyordu. Yayınlanmış çerez metnimiz bunun TERSİNİ söylüyor:
       "reklam, pazarlama ve ölçüm çerezleri yalnızca açık rızanızla
        yerleştirilir: tercihinizi belirtmeden bu çerezler cihazınıza
        kaydedilmez"
     Metnin istisna cümlesi yalnız REDDİ kapsıyordu, KARARSIZLIĞI değil. Ve yol
     kenar durum değil: ziyaretçi landing'de bandı yok sayar, `/odeme`de bant
     zaten çıkmaz (`data-bant="kapali"`), buraya kararsız gelir.

     ⚠️ 09-19: 08-14 KULLANICI KARARI GERİ ALINDI. Etiket artık bu sayfada da
        yalnız açık rızadan sonra yükleniyor, yani `denied` dalında hiçbir şey
        indirilmiyor ve modellenmiş dönüşüm de üretilmiyor. Bu testin kuralı
        DEĞİŞMEDİ (varsayılan `denied`), yalnız kapsamı genişledi: artık rıza
        yokken etiketin kendisi de yok. */
  const acikRiza = 'okami_cerez=' + encodeURIComponent(JSON.stringify({ v: 1, reklam: true }));
  const { consent: kabul } = basOrtami({ cookie: acikRiza }).oku();
  assert.equal(kabul[0].ad_storage, 'granted', 'açık rıza verene çerez yazılmıyor');
  assert.equal(kabul[0].ad_user_data, 'granted');

  const { consent: kararsiz } = basOrtami({ cookie: '' }).oku();
  assert.equal(kararsiz[0].ad_storage, 'denied',
    'karar vermemiş ziyaretçiye reklam çerezi yazılıyor: yayınlanmış çerez metnine aykırı');
  assert.equal(kararsiz[0].ad_user_data, 'denied');
  assert.equal(kararsiz[0].ad_personalization, 'denied');
});

test('⚠️ karar yokken tıklama kimliği de taşınmıyor (ads_data_redaction)', () => {
  const { redaction } = basOrtami({ cookie: '' }).oku();
  assert.equal(redaction, true,
    'rıza yokken gclid taşınıyor: rıza verilmemiş her durumda kapalı olmalı');
});

test('bozuk rıza çerezi consent kararını çökertmiyor (ve rıza SAYILMIYOR)', () => {
  const { consent, config, betikler } = basOrtami({ cookie: 'okami_cerez=%7Bbozuk' }).oku();
  assert.equal(consent.length, 1);
  assert.equal(consent[0].ad_storage, 'denied');
  /* ⚠️ 09-19: bozuk çerez rıza değildir, dolayısıyla etiket de yüklenmez.
     Eskiden config koşulsuz çalıştığı için burada `['AW-...']` bekleniyordu. */
  assert.deepEqual(config, []);
  assert.deepEqual(betikler, [], 'Bozuk çerez rıza sayılıp etiket indiriliyor.');
});

/* ═════ 3. MAKBUZ DOĞRULAMA + DÖNÜŞÜM ÇAĞRISI (tesekkur.js) ═════ */

/**
 * `tesekkur.js`i sahte DOM + sahte `fetch` ile çalıştırır.
 * @param jeton   adresteki jeton (boş = doğrudan gelinmiş)
 * @param yanit   sunucunun JSON gövdesi
 * @param httpOk  false → uç 4xx/5xx döndü
 * @param agHatasi true → fetch reddetti
 */
function sayfaOrtami({ jeton = '', yanit = null, httpOk = true, agHatasi = false, damgalar = null } = {}) {
  const yap = (ekstra = {}) => ({ textContent: '—', hidden: false, ...ekstra });
  const dugumler = {
    tkOnay: yap({ hidden: true }),
    tkBilgi: yap({ hidden: false }),
    tkYukleniyor: yap({ hidden: true }),
    tkPaket: yap(),
    tkTutar: yap(),
    tkKimlik: yap(),
    tkKimlikSatir: yap({ hidden: true }),
    tkPanel: yap({ href: '/dashboard' }),
    tkBilgiBaslik: yap({ textContent: 'Bu sayfa ödeme sonrası açılır' }),
    tkBilgiMetin: yap({ textContent: 'ilk metin' }),
  };
  const donusumler = [];
  const win = {
    okamiAbonelikDonusumu: (deger, islemKimligi) => donusumler.push({ deger, islemKimligi }),
  };
  const depo = new Map();
  if (damgalar) depo.set('okami:ads-donusum', JSON.stringify(damgalar));
  const localStorage = {
    getItem: (k) => (depo.has(k) ? depo.get(k) : null),
    setItem: (k, v) => depo.set(k, String(v)),
    removeItem: (k) => depo.delete(k),
  };
  const istekler = [];
  const fetchSahte = (url, secenek) => {
    istekler.push({ url, secenek });
    if (agHatasi) return Promise.reject(new Error('ağ'));
    return Promise.resolve({
      ok: httpOk,
      status: httpOk ? 200 : 500,
      json: () => Promise.resolve(yanit),
    });
  };
  const adres = { search: jeton ? `?jeton=${jeton}` : '', pathname: '/tesekkur' };
  const gecmis = { replaceState: (_a, _b, yol) => { adres.search = ''; adres.yeniYol = yol; } };
  // eslint-disable-next-line no-new-func
  new Function('window', 'document', 'location', 'history', 'localStorage', 'fetch', TESEKKUR_JS)(
    win, { getElementById: (id) => dugumler[id] || null }, adres, gecmis, localStorage, fetchSahte,
  );
  const bekle = () => new Promise((r) => setTimeout(r, 0)).then(() => new Promise((r) => setTimeout(r, 0)));
  return { dugumler, donusumler, istekler, depo, adres, bekle };
}

const MAKBUZ = {
  odemeKimligi: 'pay-42', paket: 'SEO + AI SEO Paketi', paketKimligi: 'yapay-zeka-danismanlik',
  tutar: 10000, paraBirimi: 'TRY',
};
const GECERLI_YANIT = { error: false, dogrulandi: true, makbuz: MAKBUZ };

test('jeton yoksa uca İSTEK BİLE gitmiyor ve dönüşüm sayılmıyor', async () => {
  const o = sayfaOrtami({ jeton: '' });
  await o.bekle();
  assert.deepEqual(o.istekler, []);
  assert.deepEqual(o.donusumler, []);
  assert.equal(o.dugumler.tkBilgi.hidden, false);
  assert.equal(o.dugumler.tkOnay.hidden, true, 'Ödeme yapmamış birine "Ödemen alındı" gösterilemez.');
  assert.equal(
    o.dugumler.tkPanel.href, '/dashboard',
    'Sabit ?status=success, sayfayı adresten açan birine sihirbazda "Ödeme ✓" gösterirdi.',
  );
});

test('geçerli jeton: jeton POST ile tüketiliyor, dönüşüm BİR kez gidiyor', async () => {
  const o = sayfaOrtami({ jeton: 'jt-1', yanit: GECERLI_YANIT });
  await o.bekle();
  assert.equal(o.istekler.length, 1);
  assert.equal(o.istekler[0].url, '/api/v1/billing/tesekkur/dogrula');
  assert.equal(o.istekler[0].secenek.method, 'POST', 'GET jetonu ön-yükleme/bot tarafından yakılabilir kılar.');
  assert.deepEqual(JSON.parse(o.istekler[0].secenek.body), { jeton: 'jt-1' });
  assert.deepEqual(o.donusumler, [{ deger: 10000, islemKimligi: 'pay-42' }]);
});

test('geçerli jeton: özet gerçek değerlerle doluyor, panel bağlantısı hızlı yola geçiyor', async () => {
  const o = sayfaOrtami({ jeton: 'jt-1', yanit: GECERLI_YANIT });
  await o.bekle();
  assert.equal(o.dugumler.tkOnay.hidden, false);
  assert.equal(o.dugumler.tkBilgi.hidden, true);
  assert.equal(o.dugumler.tkYukleniyor.hidden, true);
  assert.equal(o.dugumler.tkPaket.textContent, 'SEO + AI SEO Paketi');
  assert.match(o.dugumler.tkTutar.textContent, /10\.000,00/);
  assert.equal(o.dugumler.tkKimlik.textContent, 'pay-42');
  assert.equal(o.dugumler.tkKimlikSatir.hidden, false);
  assert.equal(o.dugumler.tkPanel.href, '/dashboard?status=success');
});

test('jeton adresten siliniyor (yenilemede yakılmış jetonla ikinci istek atılmasın)', async () => {
  const o = sayfaOrtami({ jeton: 'jt-1', yanit: GECERLI_YANIT });
  await o.bekle();
  assert.equal(o.adres.search, '');
  assert.equal(o.adres.yeniYol, '/tesekkur');
});

test('damga zaten varsa dönüşüm İKİNCİ kez gitmiyor (sunucu iki kez GECERLI dönse bile)', async () => {
  const o = sayfaOrtami({ jeton: 'jt-1', yanit: GECERLI_YANIT, damgalar: ['odeme:pay-42'] });
  await o.bekle();
  assert.deepEqual(o.donusumler, [], 'ŞİŞMİŞ DÖNÜŞÜM: aynı ödeme iki kez sayılıyor.');
  assert.equal(o.dugumler.tkOnay.hidden, false, 'Makbuz yine gösterilmeli; engellenen yalnız ikinci olay.');
});

test('damga biçimi `odeme:<ödeme kimliği>` (eski panel sekmesiyle ortak defter)', async () => {
  const o = sayfaOrtami({ jeton: 'jt-1', yanit: GECERLI_YANIT });
  await o.bekle();
  assert.deepEqual(
    JSON.parse(o.depo.get('okami:ads-donusum')), ['odeme:pay-42'],
    'Biçim değişirse dağıtım anında açık kalmış eski panel sekmesi aynı ödemeyi ikinci kez sayar.',
  );
});

test('tutar gelmezse 1.0 yedeği (olay kaybolmuyor), ekranda tutar uydurulmuyor', async () => {
  const o = sayfaOrtami({
    jeton: 'jt-1',
    yanit: { error: false, dogrulandi: true, makbuz: { odemeKimligi: 'pay-9', paket: 'X', tutar: null, paraBirimi: 'TRY' } },
  });
  await o.bekle();
  assert.deepEqual(o.donusumler, [{ deger: 1.0, islemKimligi: 'pay-9' }]);
  assert.equal(o.dugumler.tkTutar.textContent, '—', 'Veri yokluğu ölçüm gibi sunulamaz.');
});

test('ödeme kimliği yoksa olay HİÇ gitmiyor (Ads sayımı "Her": tekilleştirme kapanamaz)', async () => {
  const o = sayfaOrtami({
    jeton: 'jt-1',
    yanit: { dogrulandi: true, makbuz: { odemeKimligi: '', paket: 'X', tutar: 500 } },
  });
  await o.bekle();
  assert.deepEqual(o.donusumler, [],
    'Uydurma transaction_id, "Her" sayımında yinelenen elemeyi kapatır: sahte dönüşüm teklifi bozar.');
  assert.equal(o.dugumler.tkOnay.hidden, false, 'Makbuz yine gösterilmeli; gönderilmeyen yalnız olay.');
});

test('gönderilen transaction_id ödeme kimliğinin KENDİSİ (Ads tekilleştirmesi buna bağlı)', async () => {
  const o = sayfaOrtami({ jeton: 'jt-1', yanit: GECERLI_YANIT });
  await o.bekle();
  assert.equal(o.donusumler.length, 1);
  assert.equal(o.donusumler[0].islemKimligi, MAKBUZ.odemeKimligi);
});

test('paket adı gelmezse paket kimliğine düşüyor, o da yoksa uydurulmuyor', async () => {
  const a = sayfaOrtami({
    jeton: 'j', yanit: { dogrulandi: true, makbuz: { odemeKimligi: 'p', paket: null, paketKimligi: 'yapay-zeka-danismanlik', tutar: 1 } },
  });
  await a.bekle();
  assert.equal(a.dugumler.tkPaket.textContent, 'yapay-zeka-danismanlik');
  const b = sayfaOrtami({ jeton: 'j', yanit: { dogrulandi: true, makbuz: { odemeKimligi: 'p', tutar: 1 } } });
  await b.bekle();
  assert.equal(b.dugumler.tkPaket.textContent, '—');
});

test('jeton geçersizse (yenileme / elle yazma) dönüşüm yok ve onay dalı açılmıyor', async () => {
  const o = sayfaOrtami({ jeton: 'jt-1', yanit: { error: false, dogrulandi: false, kod: 'JETON_GECERSIZ' } });
  await o.bekle();
  assert.deepEqual(o.donusumler, []);
  assert.equal(o.dugumler.tkOnay.hidden, true);
  assert.equal(o.dugumler.tkBilgi.hidden, false);
  assert.equal(o.dugumler.tkBilgiBaslik.textContent, 'Bu sayfa ödeme sonrası açılır',
    'Geçersiz jeton normal akış; metin değişmemeli.');
  assert.equal(o.dugumler.tkPanel.href, '/dashboard');
});

test('sunucu doğrulayamadıysa (Redis kesintisi) ödeme yapmış kullanıcıya AYRI cümle', async () => {
  const o = sayfaOrtami({ jeton: 'jt-1', yanit: { error: false, dogrulandi: false, kod: 'DOGRULANAMADI' } });
  await o.bekle();
  assert.deepEqual(o.donusumler, []);
  assert.equal(o.dugumler.tkBilgi.hidden, false);
  assert.match(o.dugumler.tkBilgiBaslik.textContent, /gösteremiyoruz/,
    'Ödemiş kullanıcıya "buraya doğrudan geldin" demek yanlış bilgi olurdu.');
  assert.match(o.dugumler.tkBilgiMetin.textContent, /Faturalandırma/);
});

test('uç patlarsa (5xx) ve ağ giderse dönüşüm yok, ekran çıkışsız kalmıyor', async () => {
  for (const durum of [{ httpOk: false, yanit: null }, { agHatasi: true }]) {
    const o = sayfaOrtami({ jeton: 'jt-1', ...durum });
    await o.bekle();
    assert.deepEqual(o.donusumler, []);
    assert.equal(o.dugumler.tkYukleniyor.hidden, true, 'Bekleme durumu asılı kalmamalı.');
    assert.equal(o.dugumler.tkBilgi.hidden, false);
    assert.match(o.dugumler.tkBilgiMetin.textContent, /Faturalandırma/);
  }
});

/* ═════ 4. PANEL ARTIK DÖNÜŞÜM GÖNDERMİYOR (çift sayım kapısı) ═════ */

/**
 * `odemeDonusunuIsle` sahte ortamda koşuyor. Sandbox'ta `adsAbonelikDonusumu`
 * TANIMLI DEĞİL: geri eklenirse ReferenceError ile bu test düşer. `gtag` ve
 * `okamiCerez.donusum` casusları da doğrudan bir gönderimi yakalar.
 */
function donusIsleOrtami({ status, durum }) {
  const gonderimler = [];
  const win = {
    gtag: (...a) => gonderimler.push(['gtag', ...a]),
    okamiCerez: { donusum: (...a) => { gonderimler.push(['cerez', ...a]); return true; } },
    dataLayer: [],
  };
  const govde = [
    fonksiyonKaynagi('function odemeDonusunuIsle(isaret)', APP),
    'return odemeDonusunuIsle;',
  ].join('\n');
  // eslint-disable-next-line no-new-func
  const fn = new Function(
    'window', 'odemeSonucParametresi', 'routeParams', 'history', 'location',
    'renderSignupOnboarding', 'renderOverview', 'renderOnboardingWizard',
    'billingDurumunuGetir', 'abonelikAktifMi', 'toast', 'billingPaketleri',
    govde,
  )(
    win,
    () => status,
    () => new Map([['status', status]]),
    { replaceState: () => {} },
    { pathname: '/dashboard' },
    () => {}, () => {}, () => {},
    () => Promise.resolve(durum),
    (b) => Boolean(b && b.workspace && b.workspace.billingSubscription
      && b.workspace.billingSubscription.status === 'ACTIVE'),
    () => {},
    [],
  );
  return { fn, gonderimler };
}

const DURUM_ODENDI = {
  workspace: { plan: 'PRO', billingSubscription: { packageId: 'yapay-zeka-danismanlik', status: 'ACTIVE', startedAt: '2026-08-14T10:00:00.000Z' } },
  recentPayments: [{ id: 'pay-42', packageId: 'yapay-zeka-danismanlik', amount: 10000, currency: 'TRY', status: 'PAID' }],
  packages: [{ id: 'yapay-zeka-danismanlik', priceTRY: 10000, indirimliTRY: 9000 }],
};

test('panel ?status=success + aktif abonelikte dönüşüm GÖNDERMİYOR (tek kaynak /tesekkur)', async () => {
  const { fn, gonderimler } = donusIsleOrtami({ status: 'success', durum: DURUM_ODENDI });
  fn({ paket: 'yapay-zeka-danismanlik' });
  await new Promise((r) => setTimeout(r, 0));
  assert.deepEqual(gonderimler, [],
    'ÇİFT SAYIM: onay sayfası da panel de aynı ödemeyi sayarsa Ads iki dönüşüm görür.');
});

test('panel doğrulama dalında da (parametre yok, abonelik aktif) dönüşüm göndermiyor', async () => {
  const { fn, gonderimler } = donusIsleOrtami({ status: '', durum: DURUM_ODENDI });
  fn({ paket: 'yapay-zeka-danismanlik' });
  await new Promise((r) => setTimeout(r, 0));
  assert.deepEqual(gonderimler, []);
});

test('app.js içinde Ads dönüşüm gönderimi kalmadı', () => {
  assert.equal(APP.includes("donusum('abonelik'"), false, 'Panelde rıza kapılı gönderim geri gelmiş.');
  assert.equal(APP.includes("'send_to'"), false);
  assert.equal(APP.includes('send_to:'), false, 'Panelde doğrudan gtag dönüşümü yazılmış.');
});

/* ═════ 5. cerez.js → donusumGonder: rıza kapısı çağıranda değil BURADA ═════
   ⚠️ Bu API'nin bugün çağıranı YOK (abonelik dönüşümü onay sayfasına taşındı),
      ama rıza kapılı yol hâlâ doğru yol ve sıradaki dönüşüm (kayıt) buradan
      gidecek. Kapının davranışı bu yüzden kilitli kalıyor. */

/** @param riza `null` (karar yok) | true (pazarlama açık) | false (reddedildi) */
function donusumOrtami(riza) {
  const olaylar = [];
  /* ⚠️ `etiketiSimdiYukle` de enjekte ediliyor (08-21): etiket ilk boyamadan
     sonraya alınınca `donusumGonder` onu doğrudan çağırır oldu, çünkü dönüşüm
     bu ürünün en pahalı sinyali ve ziyaretçi `/tesekkur`ta birkaç saniye kalıp
     çıkabiliyor. Enjekte edilmezse test ReferenceError ile patlıyor. */
  const yuklemeler = [];
  const win = { gtag: (...a) => olaylar.push(a), dataLayer: [] };
  const govde = [
    parcaKaynagi(CEREZ, 'var ADS_DONUSUMLERI = {', 'var _betik'),
    fonksiyonKaynagi('function donusumGonder(ad, secenekler)', CEREZ),
    'return donusumGonder;',
  ].join('\n');
  // eslint-disable-next-line no-new-func
  const fn = new Function('window', 'kararOku', 'etiketiSimdiYukle', govde)(
    win,
    () => (riza === null ? null : { v: 1, reklam: riza }),
    () => yuklemeler.push(1),
  );
  return { fn, olaylar, yuklemeler };
}

test('rıza YOKKEN dönüşüm olayı HİÇ gönderilmiyor', () => {
  for (const riza of [null, false]) {
    const { fn, olaylar, yuklemeler } = donusumOrtami(riza);
    assert.equal(fn('abonelik', { deger: 10000 }), false);
    assert.deepEqual(olaylar, [],
      'gtag kuyruğa itiliyor; etiket sonradan yüklenince olay GEÇ DE OLSA gider.');
    /* Rıza kapısı, etiketi öne çekme çağrısından ÖNCE olmalı: rıza yoksa
       dönüşüm yüzünden yükleme hızlandırılmaz. */
    assert.deepEqual(yuklemeler, [], 'rıza yokken dönüşüm etiketi öne çekiyor.');
  }
});

test('rıza varken olay bir kez gidiyor: send_to + gerçek tutar + TRY', () => {
  const { fn, olaylar, yuklemeler } = donusumOrtami(true);
  assert.equal(fn('abonelik', { deger: 10000, islemKimligi: 'pay-1' }), true);
  assert.equal(olaylar.length, 1);
  /* ⚠️ DÖNÜŞÜM ETİKETİ BEKLETMİYOR (08-21). Olay `dataLayer` kuyruğuna girip
     etiket yüklenince gitse de, ziyaretçi o ana kadar sayfadan çıkabilir. */
  assert.equal(yuklemeler.length, 1,
    'dönüşümde etiket öne çekilmiyor: olay kuyrukta beklerken ziyaretçi çıkarsa dönüşüm kaybolur.');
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

/* ═════ 6. RIZA METNİ GERÇEĞİ ANLATIYOR MU ═════
   ⚠️⚠️ 09-19'DA TERSİNE ÇEVRİLDİ. 08-14 ile 09-19 arasında onay sayfası etiketi
      rızasız yüklüyordu ve bant istisnayı yazmak ZORUNDAYDI. İstisna kalktı;
      artık koşulsuz "yalnızca açık rızanızla" iddiası DOĞRU ve metin bunu
      söylemek zorunda. Ters yönde de bağlı: istisnayı geri getiren, cümleyi de
      geri getirmek zorunda. */

/* ⚠️ METİN KAYNAKTA PARÇALI: `'...' + '...'` biçiminde yazıldığı için ham
   kaynakta cümleler bölünüyor ve düz bir arama yanlış negatif veriyor (ölçüldü:
   "rızanızdan ' + 'bağımsız"). Bitişik dize sabitleri birleştirilerek KULLANICININ
   GÖRDÜĞÜ metne yaklaşılıyor. */
const metinBirlestir = (s) => s.replace(/'\s*\+\s*'/g, '');

for (const dosya of ['public/cerez.js', 'landing/public/cerez.js']) {
  test(`${dosya}: çerez bandı "rıza yoksa istek gitmez" diyor, istisna YOK`, () => {
    const kaynak = oku(...dosya.split('/'));
    const bant = metinBirlestir(parcaKaynagi(kaynak, 'bant.innerHTML =', 'document.body.appendChild(bant)'));
    /* ⚠️ `\S*`, `\w*` DEĞİL: `\w` Türkçe harfleri (ı, ş, ğ) kapsamıyor ve
       "rızanızdan" ilk denemede eşleşmedi (ölçüldü). */
    assert.equal(
      /rıza\S* bağımsız/i.test(bant), false,
      'Bandda "rızadan bağımsız" istisnası duruyor ama kod artık öyle çalışmıyor.',
    );
    assert.match(
      bant, /hiçbir istek/i,
      'Bant, rıza verilmezse sağlayıcılara istek gitmediğini söylemiyor. Kod bunu '
      + 'yapıyor; band söylemezse 1. katman bilgilendirmesi eksik kalır.',
    );
    assert.match(bant, /yurt dışına aktarılır/, 'Yurt dışı aktarım bilgisi düşmüş.');
  });

  test(`${dosya}: çerez ayarları panelinde de istisna yazıyor`, () => {
    const kaynak = oku(...dosya.split('/'));
    /* ⚠️ Kesme işareti KATEGORİ BAŞLIĞI. 08-15'te başlık "Reklam ve pazarlama
       çerezleri"nden "Reklam, pazarlama ve ölçüm çerezleri"ne genişledi (GA4
       eklendi); işaret güncellenmeyince dilim boş kalıyor ve test yanlış
       sebeple kırılıyordu. Başlığı bir daha değiştirirsen burayı da değiştir. */
    /* ⚠️⚠️ ÇIPA `<h3>` İLE, DÜZ METİNLE DEĞİL (2026-08-24). Çıpa
       `'pazarlama ve ölçüm çerezleri'` idi ve bant metni sıkıştırılınca AYNI
       dizgeyi bant da taşımaya başladı: dilim ayarlar panelinden değil BANTTAN
       başlıyor ve test yanlış sebeple kırılıyordu. Başlık etiketi tekil. */
    const panel = metinBirlestir(parcaKaynagi(kaynak, '<h3>Reklam, pazarlama ve ölçüm çerezleri</h3>', 'okc-btns'));
    /* ⚠️⚠️ ÇIPA GEVŞETİLDİ, KURAL DEĞİL (09-02). Cümle "Ödeme onay sayfası bu
       tercihin dışındadır" iken Meta eklenince "Ödeme onay sayfası GOOGLE
       ETİKETİ BAKIMINDAN bu tercihin dışındadır" oldu; istisna artık hangi
       etiketi kapsadığını söylüyor, çünkü Meta kanalı o sayfada da rızaya tabi
       (gerekçe `services/attribution/metaCapi.js` -> `rizaVarMi`).
       ⚠️ Araya giren ifade OPSİYONEL bırakıldı ki cümle bir daha inceltilirse
          test yanlış sebeple kırılmasın; korunan şey İSTİSNANIN YAZILI OLMASI.
       ⚠️ CÜMLEYİ GENELLEŞTİRİP eski hâline döndürme: "bu tercihin dışındadır"
          tek başına Meta'yı da kapsıyormuş gibi okunur ve metin uygulamadan
          GENİŞ olur (kod o sayfada Meta'ya hiçbir şey göndermiyor). */
    /* ⚠️⚠️ 09-19: İSTİSNA CÜMLESİ YERİNE KAPSAM CÜMLESİ ARANIYOR. Eski hâli
       `/Ödeme onay sayfası .{0,40}bu tercihin dışındadır/` idi. */
    assert.equal(
      /bu tercihin dışındadır/.test(panel), false,
      'Ayarlar panelinde ödeme onay sayfası istisnası duruyor ama istisna kalktı.',
    );
    assert.equal(
      /çerezsiz/.test(panel), false,
      '"Çerezsiz çalışır" advanced kipin kalıntısı: etiket artık rıza yokken hiç yüklenmiyor.',
    );
    assert.match(
      panel, /ödeme onay sayfası dâhil/i,
      'Panel, tercihin ödeme onay sayfasını da kapsadığını söylemiyor. O sayfa bir '
      + 'dönem istisnaydı; okuyucu hâlâ istisna sanmamalı.',
    );
    assert.match(
      panel, /hiç yüklenmez|hiçbir istek/i,
      'Panel, tercih kapalıyken betiğin hiç yüklenmediğini söylemiyor.',
    );
  });
}

test('onay sayfası kullanıcıya da söylüyor (sayfanın kendi dipnotu)', () => {
  /* ⚠️ 09-19: dipnot "rızadan bağımsız çalışır"dan tersine döndü. */
  const dipnot = TESEKKUR_HTML.slice(TESEKKUR_HTML.indexOf('class="tk-not"')).replace(/\s+/g, ' ');
  assert.match(dipnot, /yalnızca reklam ve ölçüm çerezlerine açık rıza verdiysen çalışır/);
  assert.match(dipnot, /rıza vermediysen bu sayfada da hiçbir istek gönderilmez/);
  assert.ok(
    !/rızadan bağımsız/.test(dipnot),
    'Dipnotta eski "rızadan bağımsız" cümlesi kalmış; sayfa artık öyle çalışmıyor.',
  );
  assert.match(TESEKKUR_HTML, /href="\/cerezler"/);
});

test('onay sayfası cerez.js YÜKLEMİYOR (rıza kapısı etiketi durdururdu)', () => {
  assert.equal(
    /<script[^>]*src="\/cerez\.js"/.test(TESEKKUR_HTML), false,
    'Bu sayfa bandı göstermiyor (ödeme akışının ortası) ve kendi rıza kapısını '
    + '`okamiReklamRizasi` ile kuruyor; cerez.js\'i de yüklerse bant iki yerden '
    + 'yönetilir ve karar iki kez okunur.',
  );
});

/* ═════ 7. Ödeme sayfası: etiket var, bant ödemeyi bölmüyor ═════ */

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
    fonksiyonKaynagi('function basla()', CEREZ),
    'return basla;',
  ].join('\n');
  /* ⚠️ `etiketiSirala` enjekte ediliyor: `basla()` onu çağırıyor, enjekte
     edilmezse test ReferenceError ile patlar.
     ⚠️⚠️ 09-19: KURAL TERSİNE DÖNDÜ. 08-15 ile 09-19 arasında `basla()` etiketi
        KOŞULSUZ tetikliyordu ("advanced" kip) ve burada `tetik === 3`
        bekleniyordu. Artık yalnız KAYITLI VE OLUMLU rıza varsa tetikleniyor,
        yani üç senaryodan yalnız birinde.
        Zamanlayıcının gerçekten yüklemeye vardığı ve İKİ KİMLİĞİ birlikte
        götürdüğü `test/etiket-gecikmesi.test.js`te çalıştırılarak ölçülüyor. */
  const cagri = { riza: [], bant: 0, tetik: 0 };
  const kur = (BANT_KAPALI, karar) => {
    // eslint-disable-next-line no-new-func
    const fn = new Function(
      'kararOku', 'rizayiUygula', 'bandiGoster', 'BANT_KAPALI',
      'etiketiSirala', govde,
    )(
      () => karar,
      (r) => cagri.riza.push(r),
      () => { cagri.bant += 1; },
      BANT_KAPALI,
      () => { cagri.tetik += 1; },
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

  /* ⚠️⚠️ BASIC KİP: etiket YALNIZ birinci turda (kayıtlı olumlu rıza) tetiklendi.
     İkinci tur (bant kapalı + karar yok) ve üçüncü tur (bant açık + karar yok)
     hiçbir şey yüklememeli; yükleseydi rıza alınmadan googletagmanager.com'a
     IP + User-Agent + sayfa adresi taşıyan bir istek giderdi. */
  assert.equal(cagri.tetik, 1,
    'etiket rıza olmadan tetikleniyor: rıza öncesi yurt dışı aktarım (KVKK Çerez '
    + 'Rehberi s.28-29; Kurul 08/08/2024, 2024/1361).');
});

test('⚠️⚠️ KAYITLI RET de etiketi tetiklemiyor (karar var ama olumsuz)', () => {
  /* Kenar durum: `kararOku()` bir karar döndürüyor ama `reklam:false`. Kapı
     "karar var mı" değil "rıza var mı" diye sormak zorunda; ilk yazımda bu
     ayrım kaybolursa reddeden ziyaretçiye de etiket iner. */
  const govde = [
    fonksiyonKaynagi('function basla()', CEREZ),
    'return basla;',
  ].join('\n');
  const cagri = { riza: [], bant: 0, tetik: 0 };
  // eslint-disable-next-line no-new-func
  const fn = new Function(
    'kararOku', 'rizayiUygula', 'bandiGoster', 'BANT_KAPALI', 'etiketiSirala', govde,
  )(
    () => ({ v: 1, reklam: false }),
    (r) => cagri.riza.push(r),
    () => { cagri.bant += 1; },
    false,
    () => { cagri.tetik += 1; },
  );
  fn();
  assert.deepEqual(cagri.riza, [false]);
  assert.equal(cagri.tetik, 0, 'Reddeden ziyaretçide etiket yükleniyor.');
  assert.equal(cagri.bant, 0, 'Karar verilmiş; bant yeniden gösterilmemeli.');
});
