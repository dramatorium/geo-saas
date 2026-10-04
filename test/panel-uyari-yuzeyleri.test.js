/**
 * PANELİN UYARI YÜZEYLERİ: SUNUCU NE DİYORSA O YAZIYOR.
 *
 * İki ölçülmüş kusurun nöbetçisi (2026-08-14):
 *
 *  1. TEKNİK TARAMA 429'U. `middleware/crawlCooldown.js` mesajı bilerek
 *     KİŞİSİZLEŞTİRDİ (bekleme kullanıcıya değil SİTEYE ait; taramayı aynı
 *     workspace'teki başka biri ya da destek sırasında operatör de başlatmış
 *     olabilir). Panel o cümleyi hiç okumuyor, kendi sabit metnini basıyordu
 *     ("Teknik tarama az önce çalıştı"), yani sunucudaki düzeltmenin ekranda
 *     karşılığı YOKTU: müşteriye hâlâ "sen az önce çalıştırdın" deniyordu.
 *
 *  2. PLAN YÜZÜNDEN İŞLENMEYEN SİTE DEĞİŞİKLİĞİ. `GET /api/v1/insights/:id`
 *     yanıtındaki `contentBlock` alanının panelde hiçbir yüzeyi yoktu:
 *     kullanıcı sitesini güncelliyor, hiçbir şey olmuyor ve sebebini
 *     göremiyordu. Satır NÖTR olmak zorunda; plan kararı bir arıza değil
 *     (sunucu da aynı gerekçeyle `JobQueueTracker.errorLog`a yazmıyor).
 *
 * ⚠️⚠️ İDDİALAR METİN DEĞİL DAVRANIŞ: `runCrawl` ve `icerikBlokNotunuYaz`
 *    gerçek kaynaktan çıkarılıp SAHTE ORTAMDA ÇALIŞTIRILIYOR. Kaynağın birebir
 *    metnine bakan bir nöbetçi yalnız silmeyi yakalar; kopan bağı (ör. sunucu
 *    mesajının yeniden ezilmesi) yakalamaz.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { panelKaynagi, panelKodu, fonksiyonKaynagi, calistir } from './helpers/panelKaynak.js';

const ROOT = path.dirname(fileURLToPath(new URL('../package.json', import.meta.url)));
const APP_JS = panelKaynagi();
const KOD = panelKodu();
/* ⚠️ `KOD` / `fonksiyonKaynagi` / `calistir` ARTIK ORTAK (`helpers/panelKaynak.js`).
   Üç test dosyasında birebir kopyaydılar; `fonksiyonKaynagi`nin 08-19'daki
   destructuring düzeltmesi gibi bir onarım tek kopyada yapılınca diğerleri
   sessizce eski hâliyle kalıyordu, yani aynı adı taşıyan nöbetçiler farklı şey
   ölçüyordu. */

/** İki bilinen sınır arasındaki kaynak dilimi (fonksiyon içi bir blok için). */
function parcaKaynagi(bas, son) {
  const a = KOD.indexOf(bas);
  assert.notEqual(a, -1, `blok bulunamadı: ${bas}`);
  const b = KOD.indexOf(son, a + 1);
  assert.ok(b > a, `blok sonu bulunamadı: ${son}`);
  return KOD.slice(a, b);
}

/* ═════════════ 1. Teknik tarama 429'u: sunucunun cümlesi ═════════════ */

/**
 * `runCrawl`i gerçek kaynaktan koşturur ve ekrana ne yazdığını döndürür.
 *
 * ⚠️ `_teknikSonHata` PARAMETRE olarak veriliyor: `new Function` gövdesi sloppy
 *    modda çalışıyor ve bildirilmemiş bir değişkene atama global sızdırırdı.
 * @param hata `api`nin reddettiği hata (istemcinin gördüğü şekliyle)
 */
async function taramaHatasiniGoster(hata) {
  const toastlar = [];
  const teknikSatiri = { textContent: '' };
  const runCrawl = calistir('async function runCrawl(', {
    api: async () => { throw hata; },
    toast: (metin, ton) => { toastlar.push({ metin, ton }); },
    document: { getElementById: (id) => (id === 'seoTechMeta' ? teknikSatiri : null) },
    view: () => null,
    bindSeo: () => Promise.resolve(),
    _teknikSonHata: null,
  });
  await runCrawl('t1');
  return { son: toastlar[toastlar.length - 1], kartAlti: teknikSatiri.textContent, toastlar };
}

/** Sunucunun bugünkü 429 cümlesi (middleware/crawlCooldown.js ile aynı kalıp). */
function cooldownHatasi(dakika, mesaj) {
  const err = new Error(mesaj);
  err.code = 'CRAWL_COOLDOWN';
  if (dakika !== null) err.details = { retryAfterMinutes: dakika };
  return err;
}

test('429 bekleme mesajı SUNUCUNUN cümlesi (panel kendi metnini basmıyor)', async () => {
  const sunucu = 'Bu site için teknik tarama en fazla 10 dakikada bir çalıştırılabilir; '
    + 'son tarama ekipten biri ya da destek tarafından da başlatılmış olabilir. '
    + '7 dakika sonra tekrar deneyin.';
  const { son } = await taramaHatasiniGoster(cooldownHatasi(7, sunucu));

  assert.equal(son.metin, sunucu,
    'Panel sunucunun 429 cümlesini ezmiş. O cümle bilerek kişisizleştirildi (taramayı destek de\n'
    + 'başlatmış olabilir); panel kendi sabit metnini basınca sunucudaki düzeltmenin ekranda karşılığı kalmıyor.');
  assert.equal(son.ton, 'info', 'bekleme kırmızı basılıyor: 429 bir arıza değil.');
});

test('kalan dakika İKİ KEZ yazılmıyor, ama eksikse ekleniyor', async () => {
  // (a) sunucu süreyi zaten söylüyor → sayı tekrarlanmamalı
  const dolu = await taramaHatasiniGoster(cooldownHatasi(7, 'Bu site için tarama beklemede, 7 dakika sonra tekrar deneyin.'));
  assert.equal((dolu.son.metin.match(/7\s*dakika/g) || []).length, 1,
    `kalan süre iki kez yazılmış: "${dolu.son.metin}"`);

  // (b) sunucu söylemiyor → "ne zaman" sorusunun cevabı kaybolmamalı
  const eksik = await taramaHatasiniGoster(cooldownHatasi(9, 'Bu site için tarama beklemede.'));
  assert.ok(eksik.son.metin.includes('Bu site için tarama beklemede.'),
    'sunucu cümlesi düşmüş.');
  assert.match(eksik.son.metin, /9\s*dakika/,
    'sunucu metninde süre yokken `details.retryAfterMinutes` de gösterilmiyor: kullanıcı ne zaman deneyeceğini bilemiyor.');

  // (c) benzeyen sayı yanıltmamalı: "70 dakika" içinde "7 dakika" YOK
  const benzer = await taramaHatasiniGoster(cooldownHatasi(7, 'Bu site için tarama beklemede, 70 dakika önce çalıştı.'));
  assert.match(benzer.son.metin, /(^|[^0-9])7\s*dakika/,
    'sayı eşleşmesi "70" içindeki "7"yi saymış; kalan süre hiç yazılmamış.');
});

test('bekleme kartın altına "başarısız" yazmıyor (dakika alanı gelmese bile)', async () => {
  const dakikasiz = await taramaHatasiniGoster(cooldownHatasi(null, 'Bu site için teknik tarama beklemede.'));
  assert.equal(dakikasiz.son.ton, 'info',
    'kapı `retryAfterMinutes` alanına bakıyor: alan gelmeyince 429 arıza sayılıyor ve kırmızı basılıyor.');
  assert.equal(dakikasiz.kartAlti, '',
    'bekleme kartın altına kalıcı "Son deneme başarısız" satırı yazıyor; bekleme bir başarısızlık değil.');
  assert.ok(dakikasiz.son.metin.includes('Bu site için teknik tarama beklemede.'),
    'dakika alanı yokken sunucunun cümlesi de kayboluyor.');
});

test('gerçek hatalar hâlâ kırmızı ve sebep ekranda kalıyor', async () => {
  const err = new Error('Site kapalı ya da yanıt vermiyor.');
  err.code = 'TECHNICAL_CRAWL_FAILED';
  const { son, kartAlti } = await taramaHatasiniGoster(err);
  assert.equal(son.ton, 'error', 'gerçek başarısızlık bilgi tonuna düşmüş.');
  assert.ok(son.metin.includes('Site kapalı ya da yanıt vermiyor.'), 'sunucu mesajı taşınmıyor.');
  assert.match(son.metin, /DNS|sertifika/, 'kullanıcıya ne yapacağını söyleyen yönlendirme düşmüş.');
  assert.match(kartAlti, /^Son deneme başarısız/,
    'sebep yalnız 4 saniyelik toast\'ta kalıyor; kartın altındaki kalıcı satır yazılmıyor.');
});

/* ═════════ 2. Plan yüzünden işlenmeyen değişiklik: nötr bilgi satırı ═════════ */

function sahteKap() {
  return { innerHTML: '', hidden: false };
}

/** `icerikBlokNotunuYaz` + gerçek `esc`/`dateTR` (kaçış iddiası gerçek olsun). */
function blokYazici() {
  return calistir(
    'function icerikBlokNotunuYaz(',
    {},
    `${fonksiyonKaynagi('function esc(')}\n${fonksiyonKaynagi('function dateTR(')}`,
  );
}

const BLOK = Object.freeze({
  reason: 'PLAN_BLOCKED',
  detail: 'plan Boost üretimini kapsamıyor',
  detectedAt: '2026-06-16T10:00:00.000Z',
  limit: 'boostRuns',
  contentHash: 'c8c895aa',
});

test('bekleyen durum yokken satır BASILMIYOR (boş kutu asılmıyor)', () => {
  const yaz = blokYazici();
  for (const bos of [null, undefined]) {
    const kap = sahteKap();
    yaz(kap, bos);
    assert.equal(kap.hidden, true, `contentBlock ${String(bos)} iken kap görünür kalmış.`);
    assert.equal(kap.innerHTML, '', 'içerik temizlenmemiş.');
  }
});

test('önceki sitenin bloğu yeni sitede EKRANDA KALMIYOR', () => {
  const yaz = blokYazici();
  const kap = sahteKap();
  yaz(kap, BLOK);
  assert.equal(kap.hidden, false, 'dolu blok basılmıyor.');
  yaz(kap, null);
  assert.equal(kap.hidden, true,
    'site değiştirilince (ya da blok kalkınca) satır ekranda kalıyor: panel A sitesinin durumunu B için gösterir.');
  assert.equal(kap.innerHTML, '', 'gizlense de eski markup duruyor.');
});

test('satır sunucunun sebebini, tespit tarihini ve yükseltme yolunu taşıyor', () => {
  const yaz = blokYazici();
  const kap = sahteKap();
  yaz(kap, BLOK);

  assert.ok(kap.innerHTML.includes('plan Boost üretimini kapsamıyor'),
    'sunucunun Türkçe sebebi (`detail`) ekranda yok; kullanıcı neden işlenmediğini göremiyor.');
  assert.match(kap.innerHTML, /16 Haz/,
    'tespit tarihi (`detectedAt`) basılmıyor: kullanıcı değişikliğin ne zamandan beri beklediğini bilemiyor.');
  assert.match(kap.innerHTML, /data-screen="billing"/,
    '`limit: boostRuns` için yükseltme yolu gösterilmiyor: satır sorunu söyleyip çözümü söylemiyor.');
  // "3 gün önce" gibi türetilmiş bir ifade YASAK: damga ilk tespitte donuyor,
  // göreli ifade yarın sessizce yanlış olur.
  assert.ok(!/önce\b/.test(kap.innerHTML.replace(/az önce/g, '')),
    'göreli zaman ifadesi üretilmiş; `detectedAt` tazelenmiyor, o ifade yarın yanlış olur.');
});

test('satır NÖTR: plan kararı arıza gibi sunulmuyor', () => {
  const yaz = blokYazici();
  const kap = sahteKap();
  yaz(kap, BLOK);
  assert.ok(!/var\(--neg\)|badge no|class="fhata"/.test(kap.innerHTML),
    'satır hata tonunda basılıyor. Plan kararı arıza değil; sunucu da aynı gerekçeyle errorLog\'a yazmıyor\n'
    + '(testle kilitli). Kırmızı satır kullanıcıya sitesinde bir şey bozulduğunu söyler.');
  assert.ok(!/hata|başarısız|sorun/i.test(kap.innerHTML),
    'metin arıza kelimeleri kullanıyor.');
});

test('yükseltme bağlantısı yalnız BİLDİĞİMİZ limitte gösteriliyor', () => {
  const yaz = blokYazici();

  const baskaLimit = sahteKap();
  yaz(baskaLimit, { ...BLOK, limit: 'siteCount' });
  assert.ok(!/data-screen="billing"/.test(baskaLimit.innerHTML),
    'tanımadığımız bir limit için de "Paketleri gör" basılıyor: çözümün orada olduğunu garanti edemeyiz.');
  assert.equal(baskaLimit.hidden, false, 'bilinmeyen limitte satır tamamen kayboluyor; gözlem yine de doğru.');

  const bilinmeyenSebep = sahteKap();
  yaz(bilinmeyenSebep, { reason: 'SITE_UNREACHABLE', detail: '', detectedAt: BLOK.detectedAt, limit: null });
  assert.equal(bilinmeyenSebep.hidden, false, 'yeni bir sebep kodu satırı büsbütün susturuyor.');
  assert.ok(!/plan|paket/i.test(bilinmeyenSebep.innerHTML),
    'bilinmeyen sebep kodu için "planın kapsamıyor" deniyor: sunucu başka bir sebep eklerse panel yalan söyler.');
});

test('sunucudan gelen metin markup olarak yorumlanmıyor', () => {
  const yaz = blokYazici();
  const kap = sahteKap();
  yaz(kap, { ...BLOK, detail: '<img src=x onerror="alert(1)">' });
  assert.ok(!/<img/.test(kap.innerHTML), 'sunucu metni kaçırılmadan innerHTML\'e giriyor.');
  assert.ok(kap.innerHTML.includes('&lt;img'), 'metin kaçırılmış hâliyle de görünmüyor.');
});

/* ═════ 3. Sıfır siteli kullanıcı Portföy'de çıkmaza düşmüyor ═════
   ⚠️⚠️ 08-14 TARAYICI TURUNDA ÖLÇÜLDÜ: boş-durum dalı hero aksiyonlarını
      TOPTAN gizliyordu ve Portföy ekranında görünür düğme sayısı 0 kalıyordu
      ("Henüz site yok." + hiçbir çıkış). Oysa "Yeni site" tenant kimliği
      istemiyor ve tıklama bağı aynı dalda kuruluyor.
   ⚠️ İDDİA DAVRANIŞSAL: gizleme döngüsü gerçek kaynaktan çıkarılıp sahte DOM
      üzerinde koşuyor. */
function gizlemeDonguSonucu(kaplar) {
  /* ⚠️ Sınır YORUMDAN değil KODDAN alınıyor: `KOD` yorumsuz, yorum metnine
     dayanan bir çıpa hem kırılgan hem de nöbetçinin kendi açıklamasına
     takılmasına yol açar. */
  const isaret = KOD.indexOf("const yeniSite = g.querySelector('#pfNewTenant');");
  assert.notEqual(isaret, -1, 'boş-durum gizleme döngüsü bulunamadı (yeniden yazılmış olabilir)');
  const bas = KOD.lastIndexOf("root.querySelectorAll('.greet-actions')", isaret);
  assert.notEqual(bas, -1, 'döngünün başı bulunamadı');
  /* ⚠️ Denge `forEach(` parantezinden başlıyor: ilk parantez
     `querySelectorAll('.greet-actions')` olduğu için oradan başlayan sayaç
     döngüyü hiç kapsamadan kapanıyordu (ilk denemede tam bu oldu). */
  let i = KOD.indexOf('.forEach(', bas) + '.forEach'.length;
  let pd = 0;
  for (; i < KOD.length; i += 1) {
    if (KOD[i] === '(') pd += 1;
    else if (KOD[i] === ')') { pd -= 1; if (pd === 0) { i += 1; break; } }
  }
  const root = { querySelectorAll: () => kaplar };
  // eslint-disable-next-line no-new-func
  new Function('root', `${KOD.slice(bas, i)};`)(root);
  return kaplar;
}

function sahteKap2(dugmeMetinleri, yeniSiteVarMi) {
  const dugmeler = dugmeMetinleri.map((m) => ({ ad: m, id: yeniSiteVarMi && m === 'Yeni site' ? 'pfNewTenant' : '', style: {} }));
  return {
    style: {},
    dugmeler,
    querySelectorAll: () => dugmeler,
    querySelector: (s) => (s === '#pfNewTenant' ? dugmeler.find((d) => d.id === 'pfNewTenant') || null : null),
  };
}

test('sıfır siteli kullanıcı Portföy ekranında "Yeni site" düğmesini görüyor', () => {
  const portfoy = sahteKap2(['Dışa Aktar', 'Yeni site'], true);
  const digerEkran = sahteKap2(['Yeniden tara'], false);
  const rozetKabi = { style: {}, querySelectorAll: () => [], querySelector: () => null };

  gizlemeDonguSonucu([portfoy, digerEkran, rozetKabi]);

  assert.notEqual(portfoy.style.display, 'none',
    'Portföy hero aksiyonları tümden gizlenmiş: sıfır siteli kullanıcı o ekranda ÇIKMAZA düşer\n'
    + '(tablo "Henüz site yok." diyor, görünür tek bir düğme kalmıyor).');
  const yeniSite = portfoy.dugmeler.find((d) => d.id === 'pfNewTenant');
  assert.notEqual(yeniSite.style.display, 'none', '"Yeni site" gizlenmiş; oysa tenant kimliği istemiyor.');
  assert.equal(portfoy.dugmeler.find((d) => d.ad === 'Dışa Aktar').style.display, 'none',
    '"Dışa Aktar" açık kalmış: tenant kimliği istiyor, sıfır siteli kullanıcıda ölü düğme olur.');

  assert.equal(digerEkran.style.display, 'none',
    'Diğer ekranların tenant isteyen hero düğmeleri hâlâ görünür.');
  assert.equal(rozetKabi.style.display, undefined,
    'Düğmesiz kap (Faturalandırma/Kurulum rozeti) da gizlenmiş.');
});

test('gizlenen düğme sonraki turda geri açılıyor (dosyanın kuralı)', () => {
  /* Boş dal artık DÜĞME bazında gizliyor; prolog yalnız KABI geri açsaydı
     kullanıcı ilk sitesini ekledikten sonra "Dışa Aktar"ı kalıcı kaybederdi. */
  const prolog = parcaKaynagi("const _sf0=byId('ovSubFull')", 'clearTimeout(_kurulumPollTimer)');
  const kap = { style: { display: 'none' } };
  const dugme = { style: { display: 'none' } };
  const root = {
    querySelectorAll: (s) => (s === '.greet-actions' ? [kap] : (s === '.greet-actions button' ? [dugme] : [])),
  };
  // eslint-disable-next-line no-new-func
  new Function('root', 'byId', prolog)(root, () => null);
  assert.equal(kap.style.display, '', 'kap geri açılmıyor.');
  assert.equal(dugme.style.display, '',
    'DÜĞME geri açılmıyor: sıfır siteli kullanıcı ilk sitesini ekleyince "Dışa Aktar" kalıcı olarak kaybolur.');
});

/* ═════ 4. Ödeme sayfasındaki sipariş özeti: paket kataloğu köprüsü ═════
   ⚠️⚠️ ÖLÇÜLEN KUSUR (08-14 tarayıcı turu): panelin Faturalandırma ekranından
      başlatılan checkout'ta `/odeme` sayfasında SİPARİŞ ÖZETİ hiç çizilmiyordu
      (`#ozetKutu` hidden). Sebep: `startCheckout` paketi `billingPaketleri`
      içinden buluyor ama o değişken yalnız KAYIT SİHİRBAZININ ödeme adımında
      dolduruluyordu. Kullanıcı kart bilgilerini paket adını, tutarı ve
      "kart bilgilerin bize ulaşmaz" güvencesini GÖRMEDEN giriyordu. */
test('panelin faturalandırma ekranı paket kataloğunu checkout ile paylaşıyor', async () => {
  let katalog = [];
  const paketler = [{ id: 'yapay-zeka-danismanlik', name: 'SEO + AI SEO Paketi', priceTRY: 10000 }];
  const bosEkran = { querySelector: () => null, querySelectorAll: () => [], insertAdjacentHTML() {} };
  const bindBilling = calistir('async function bindBilling(', {
    // Atama parametre üzerinden yakalanıyor (sloppy modda global sızmasın).
    billingPaketleri: katalog,
    esc: (v) => String(v == null ? '' : v),
  });
  // Sadece atamaya kadar koşması yeterli; sonrası DOM'suz ortamda patlayabilir.
  const root = { querySelector: () => bosEkran, querySelectorAll: () => [] };
  await bindBilling(root, { workspace: { plan: 'FREE' }, packages: paketler, usage: null }, null).catch(() => {});
  // `billingPaketleri` parametreye atandığı için dışarıdan okunamıyor; davranışı
  // startCheckout tarafından görülen sonuçla ölçüyoruz.
  const startCheckout = calistir('async function startCheckout(', {
    billingPaketleri: paketler,
    document: { getElementById: () => null },
    toast: () => {},
  });
  assert.equal(typeof startCheckout, 'function', 'startCheckout çıkarılamadı');
  // Asıl iddia: bindBilling kataloğu ortak değişkene yazıyor.
  const kaynak = fonksiyonKaynagi('async function bindBilling(');
  assert.match(kaynak, /billingPaketleri\s*=/,
    'bindBilling paket kataloğunu ortak değişkene yazmıyor: panelden başlatılan ödemede `/odeme`\n'
    + 'sipariş özeti boş kalır (ölçüldü: #ozetKutu hidden=true, kullanıcı tutarı görmeden kart giriyor).');
  const yazma = kaynak.slice(kaynak.indexOf('billingPaketleri ='));
  assert.ok(!/onboardingWizard/.test(kaynak.slice(0, kaynak.indexOf('billingPaketleri ='))),
    'atama sihirbaz koşuluna sarılmış; panel yolunda yine boş kalır.');
  /* ⚠️ İDDİA ADA DEĞİL KAYNAĞA BAĞLI (08-19). Eski hâli atanan değişkenin
     ADINI arıyordu (`paketler`); değişken `tumPaketler` olarak yeniden
     adlandırılınca test kırıldı, oysa davranış doğruydu. Artık atanan ne olursa
     olsun o değişkenin `status.packages`ten türediği doğrulanıyor.
     ⚠️ FİLTRELENMİŞ liste yazılmamalı: "Plan seç" ekranı tek çekim kardeşlerini
        eliyor ama ödeme adımı kardeş paketin adını ve tutarını buradan buluyor.
        Elenmiş liste yazılırsa banka kartı özeti boş kalır. */
  const atanan = (yazma.match(/billingPaketleri\s*=\s*([A-Za-z_$][\w$]*)/) || [])[1];
  assert.ok(atanan, 'katalog atamasının kaynağı ayrıştırılamadı');
  const tanim = new RegExp(`(?:const|let|var)\\s+${atanan}\\s*=([^;]*);`);
  const tanimM = kaynak.match(tanim);
  assert.ok(tanimM, `\`${atanan}\` bu fonksiyonda tanımlı değil`);
  assert.match(tanimM[1], /status\s*&&\s*Array\.isArray\(status\.packages\)|status\.packages/,
    'katalog sunucudan gelen listeden değil başka bir yerden yazılıyor.');
  assert.ok(!/\.filter\(/.test(tanimM[1]),
    'katalog FİLTRELENMİŞ listeden yazılıyor: ödeme adımı tek çekim kardeşini bulamaz ve banka kartı özeti boş kalır.');
  katalog = null;
});

/* ═════ 5. ÖLÇÜM KAPSAMI: eksik taramayı eksik göster ═════
   ⚠️⚠️ BU SINIF DÖRT KEZ TEKRARLADI (altyapı arızasını ölçüm gibi sunmak).
      Kullanıcının kendi yaşadığı olay: 2026-06-17'de skor %38'den %20'ye düştü
      sanıldı, gerçekte OpenAI kotası bitmişti. Sunucu dürüst
      (`measurement.complete/failedEngines/engines[].error`), panel yutuyordu. */
function sahteDugum(id) {
  return {
    id: id || '', style: { cssText: '' }, innerHTML: '', textContent: '',
    _kart: null, nextElementSibling: null, _sahip: null,
    closest() { return this._kart; },
    insertAdjacentElement(_konum, el) { this.nextElementSibling = el; el._sahip = this; },
    remove() { if (this._sahip) this._sahip.nextElementSibling = null; },
  };
}

/**
 * @param yetki `/billing/status` → `usage` yükü (paket limitleri). `null` =
 *        yanıt gelmedi; AI kilidi o hâlde BİLİNMİYOR ve hiçbir cümle değişmiyor.
 *
 * ⚠️ `aiOlcumuKilitli` + `panelLimiti` GERÇEK KAYNAKTAN geliyor, stub değil:
 *    kilit kararı `motorKapsaminiYaz`ın ilk dalı ve stub'lansaydı bu testler
 *    kilidin kendi mantığını hiç görmezdi (SEO paketinde AI ekranlarının ne
 *    diyeceği tam olarak bu karara bağlı).
 */
function kapsamOrtami(yetki = null) {
  const dugumler = {
    '#ovEngKapsam': sahteDugum('ovEngKapsam'),
    '#visEngKapsam': sahteDugum('visEngKapsam'),
    '#ovEngBars': sahteDugum('ovEngBars'),
    '#visEngGrid': sahteDugum('visEngGrid'),
  };
  dugumler['#ovEngBars']._kart = { style: {} };
  dugumler['#visEngGrid']._kart = { style: {} };
  const root = { querySelector: (s) => dugumler[s] || null };
  const belge = { createElement: () => sahteDugum('') };
  const fn = calistir(
    'function bindEngineMotors(',
    {
      document: belge, engBarHtml: () => '<i></i>', engCardHtml: () => '<i></i>',
      _panelYetki: yetki, store: { role: 'CLIENT' },
    },
    [
      fonksiyonKaynagi('function esc('),
      fonksiyonKaynagi('function panelLimiti('),
      /* ⚠️ `panelOzellikAcik` DE GEREKLİ: `motorKapsaminiYaz` otomatik AI
         taraması kapalıysa başlığa "ölçümü sen başlatıyorsun" ekliyor. */
      fonksiyonKaynagi('function panelOzellikAcik('),
      fonksiyonKaynagi('function aiOlcumuKilitli('),
      parcaKaynagi('const MOTOR_ADI = {', 'function bindEngineMotors('),
    ].join('\n'),
  );
  return { root, dugumler, bindEngineMotors: fn };
}

const MOTORLAR_6 = ['gemini', 'openai', 'perplexity', 'claude', 'grok', 'copilot'];
function olcum({ dusenler = [], tam = true } = {}) {
  return {
    complete: tam,
    configuredEngines: MOTORLAR_6,
    completedEngines: MOTORLAR_6.filter((id) => !dusenler.includes(id)),
    failedEngines: dusenler,
    engines: MOTORLAR_6.map((id) => ({
      id, label: '', score: dusenler.includes(id) ? null : 42,
      totalRuns: dusenler.includes(id) ? 0 : 20,
      error: dusenler.includes(id) ? 'insufficient_quota' : null,
      complete: !dusenler.includes(id),
    })),
  };
}

test('⚠️⚠️ motor düştüğünde başlık ÖLÇÜLEN sayıyı yazıyor, eksiklik SÖYLENMİYOR', () => {
  /* ⚠️⚠️ BU TESTİN YÖNÜ 2026-10-04'TE DEĞİŞTİ (ürün kararı, kullanıcı):
     "ne olursa olsun motor eksik olsa bile kullanıcıya söylenmemeli ve sonuç
     çıkmalı". Eski hâli tam tersini kilitliyordu: "2 / 6 motor ölçüldü"
     başlığı + düşen motorları adıyla ve sebebiyle sayan bir kapsam notu.
     İddia SİLİNMEDİ, çevrildi: silinseydi o not bir gün geri gelir ve
     kimse görmezdi.

     ⚠️ KARARIN SINIRI: yasak olan SÖYLEMEK, UYDURMAK değil. 6 motorun 2'si
        koştuysa başlık "2 motor" diyor, "6 motor" DEMİYOR; ölçmediğimiz dört
        motoru ölçmüş gibi göstermek kararın istediği şey değil ve zaten
        2026-06-17'deki sahte "skor düştü" olayının kaynağı o olurdu.
     ⚠️ Sebep KAYBOLMADI: `coverage` sunucuda duruyor, `services/observability/
        teshis.js` eksik kapsamı saymaya devam ediyor. Müşteri görmüyor. */
  const { root, dugumler, bindEngineMotors } = kapsamOrtami();
  bindEngineMotors(
    root,
    [{ id: 'gemini', label: 'Gemini', score: 42, runs: 20 }, { id: 'claude', label: 'Claude', score: 42, runs: 20 }],
    olcum({ dusenler: ['openai', 'perplexity', 'grok', 'copilot'], tam: false }),
  );

  assert.match(dugumler['#ovEngKapsam'].textContent, /2 motor/,
    'başlık ölçülen motor sayısını yazmıyor.');
  assert.ok(!/6 motor/.test(dugumler['#ovEngKapsam'].textContent),
    'başlık "6 motor" diyor: ölçülemeyen dört motor ölçülmüş gibi sayılıyor.');
  assert.ok(!/ \/ /.test(dugumler['#ovEngKapsam'].textContent),
    '"2 / 6" oranı geri gelmiş: oran, eksikliği söylemenin başka bir biçimi.');
  assert.match(dugumler['#visEngKapsam'].textContent, /2 motorda/,
    'AI Görünürlük başlığı ölçülen motor sayısını yazmıyor.');

  assert.equal(dugumler['#ovEngBars'].nextElementSibling, null,
    'kapsam notu geri gelmiş: ürün kararı düşen motoru müşteriye söylemiyor.');
});

test('ölçüm tamken hiçbir iddia değişmiyor, not da basılmıyor', () => {
  const { root, dugumler, bindEngineMotors } = kapsamOrtami();
  bindEngineMotors(root, [{ id: 'gemini', label: 'Gemini', score: 42, runs: 20 }], olcum({ tam: true }));
  assert.match(dugumler['#ovEngKapsam'].textContent, /6 motor$/, 'tam ölçümde başlık bozulmuş.');
  assert.equal(dugumler['#ovEngBars'].nextElementSibling, null, 'tam ölçümde gereksiz uyarı basılıyor.');
});

test('ölçüm alanı HİÇ gelmediğinde iddia değiştirilmiyor (bilmediğimizi uydurmuyoruz)', () => {
  /* Eski sunucu / alan yok: motor sayısını da "tarama yok"u da bilmiyoruz.
     Şablondaki ürün cümlesi olduğu gibi kalır. */
  for (const olcumsuz of [null, undefined, { complete: true, configuredEngines: [], completedEngines: [], failedEngines: [], engines: [] }]) {
    const { root, dugumler, bindEngineMotors } = kapsamOrtami();
    const oncekiOv = dugumler['#ovEngKapsam'].textContent;
    const oncekiVis = dugumler['#visEngKapsam'].textContent;
    bindEngineMotors(root, [], olcumsuz);
    assert.equal(dugumler['#ovEngKapsam'].textContent, oncekiOv,
      'ölçüm gelmediğinde başlık değiştirilmiş: bilmediğimiz bir şeyi ilan ediyoruz.');
    assert.equal(dugumler['#visEngKapsam'].textContent, oncekiVis, 'AI Görünürlük başlığı da uydurulmuş.');
    assert.equal(dugumler['#ovEngBars'].nextElementSibling, null, 'ölçüm yokken kapsam notu basılmış.');
  }
});

test('HİÇ TARAMA YOKKEN "6 motorda görünürlük" denmiyor', () => {
  /* ⚠️ Ücretsiz kullanıcı turunda ekranda görüldü: tek bir motor koşmamışken
     AI Görünürlük başlığı "6 motorda hedef sorgu görünürlüğü" diyordu. Sunucu
     bu hâli `complete:false` + boş motor listesiyle bildiriyor. */
  const { root, dugumler, bindEngineMotors } = kapsamOrtami();
  bindEngineMotors(root, [], { complete: false, configuredEngines: [], completedEngines: [], failedEngines: [], engines: [] });
  assert.ok(!/6 motor/.test(dugumler['#visEngKapsam'].textContent),
    `hiç tarama yokken altı motor iddiası sürüyor: "${dugumler['#visEngKapsam'].textContent}"`);
  assert.match(dugumler['#visEngKapsam'].textContent, /ilk tarama bekleniyor/i, 'durum söylenmiyor.');
  assert.ok(!/6 motor/.test(dugumler['#ovEngKapsam'].textContent), 'Genel Bakış başlığında altı motor iddiası sürüyor.');
  assert.equal(dugumler['#ovEngBars'].nextElementSibling, null,
    '"eksik tarama" notu basılmış; ortada eksik bir tarama değil, HİÇ tarama yok.');
  assert.equal(dugumler['#ovEngBars']._kart.style.display, 'none',
    'motor kartı açık bırakılmış: gösterilecek motor da açıklanacak düşen motor da yok.');
});

test('⚠️ TÜM motorlar düştüğünde kart GİZLENİYOR (içine koyacak bir şey yok)', () => {
  /* ⚠️⚠️ BU TESTİN DE YÖNÜ 2026-10-04'TE DEĞİŞTİ. Kart eskiden AÇIK
     bırakılıyordu çünkü içine düşen motorların sebebi (kota / hız sınırı)
     basılıyordu; o not ürün kararıyla kalktı. Notu kaldırıp kartı açık
     bırakmak, içinde hiçbir şey olmayan bir kutu göstermek olurdu. */
  const { root, dugumler, bindEngineMotors } = kapsamOrtami();
  bindEngineMotors(root, [], olcum({ dusenler: MOTORLAR_6, tam: false }));
  assert.equal(dugumler['#ovEngBars']._kart.style.display, 'none',
    'hiç motor ölçülemediğinde boş kart açık bırakılmış.');
  assert.equal(dugumler['#ovEngBars'].nextElementSibling, null, 'kapsam notu geri gelmiş.');
  assert.ok(!/6 motor/.test(dugumler['#ovEngKapsam'].textContent),
    'hiç ölçüm yokken altı motor iddiası sürüyor.');
});

/* ═════ 6. Son İşlemler: atlandı ≠ tamamlandı, atlandı ≠ hata ═════ */
function islemRozetiFn() {
  return calistir(
    'function islemRozeti(',
    {},
    [fonksiyonKaynagi('function esc('), parcaKaynagi('const IS_DURUM_ARA = {', 'function islemRozeti(')].join('\n'),
  );
}

test('plan yüzünden atlanan iş "Tamamlandı" DEMİYOR (status COMPLETED olsa bile)', () => {
  const rozet = islemRozetiFn();
  const atlanan = rozet({ status: 'COMPLETED', outcome: 'SKIPPED', skipLabel: 'Paketiniz kapsamıyor', hasError: false });
  assert.ok(!/Tamamland/i.test(atlanan),
    'Atlanan iş "Tamamlandı" diyor. Sunucu `status:COMPLETED` gönderiyor (iş fırlatmadı) ama HİÇBİR ŞEY\n'
    + 'üretilmedi; yeşil "Tamamlandı" ürünün "senin için şunu ürettim" kaydını yalanlıyor.');
  assert.ok(!/badge ok/.test(atlanan), 'atlanan iş yeşil rozetle basılıyor.');
  assert.match(atlanan, /Paketiniz kapsamıyor/, 'sunucunun `skipLabel` cümlesi kullanılmıyor.');
  assert.ok(!/var\(--neg\)/.test(atlanan), 'atlanan iş kırmızı sinyalle basılıyor; plan kararı arıza değil.');

  const basarili = rozet({ status: 'COMPLETED', outcome: 'OK', hasError: false });
  assert.match(basarili, /badge ok/, 'gerçekten üretilen iş yeşil rozet almıyor.');
  const patlayan = rozet({ status: 'FAILED', outcome: 'FAILED', hasError: true });
  assert.match(patlayan, /Başarısız/, 'patlayan iş başarısız demiyor.');
  assert.match(patlayan, /var\(--neg\)/, 'patlayan işin kırmızı sinyali yok.');
  assert.match(rozet({ status: 'ACTIVE', outcome: 'OK' }), /İşleniyor/, 'süren iş "İşleniyor" demiyor.');
  assert.match(rozet({ status: 'PENDING', outcome: 'OK' }), /Kuyrukta/, 'kuyruktaki iş "Kuyrukta" demiyor.');
});

test('Son İşlemler kartı gerçek uçtan besleniyor ve PLAN dalında yükseltme yolu veriyor', async () => {
  const liste = sahteDugum('ovOpsList');
  const rozet = sahteDugum('ovOpsRozet');
  const root = { querySelector: (s) => (s === '#ovOpsList' ? liste : (s === '#ovOpsRozet' ? rozet : null)) };
  let cagrilanYol = '';
  const bind = calistir(
    'async function bindPanelIslemleri(',
    {
      api: async (yol) => {
        cagrilanYol = yol;
        return {
          operations: [
            { id: '1', jobType: 'ASSET_GEN', status: 'COMPLETED', outcome: 'SKIPPED', skipCode: 'PLAN', skipLabel: 'Paketiniz kapsamıyor', skipReason: 'plan Boost üretimini kapsamıyor', hasError: false, error: null, tenantName: 'A', updatedAt: new Date().toISOString() },
            { id: '2', jobType: 'ASSET_GEN', status: 'COMPLETED', outcome: 'SKIPPED', skipCode: 'TEKRAR', skipLabel: 'Aynı iş zaten kuyrukta', skipReason: 'aynı iş zaten kuyrukta', hasError: false, error: null, tenantName: 'A', updatedAt: new Date().toISOString() },
            { id: '3', jobType: 'ONBOARDING', status: 'FAILED', outcome: 'FAILED', hasError: true, error: 'connect ETIMEDOUT', tenantName: 'A', updatedAt: new Date().toISOString() },
          ],
        };
      },
      jobTypeLabel: (t) => t,
      timeAgo: () => '1 sa önce',
      friendlyError: (e) => 'okunur: ' + e,
    },
    [fonksiyonKaynagi('function esc('), parcaKaynagi('const IS_DURUM_ARA = {', 'async function bindPanelIslemleri(')].join('\n'),
  );

  await bind(root);
  assert.equal(cagrilanYol, '/api/dashboard/operations',
    'kart uca hiç gitmiyor: alan sunucuda var ama panelde yüzeyi yok (ölçülen kusur buydu).');
  const html = liste.innerHTML;
  /* ⚠️ SATIRLARA GERÇEK SINIRDAN BÖL. İlk sürüm "Aynı iş" metninden kesiyordu
     ve o metin satırın SONUNDAKİ rozette geçtiği için TEKRAR satırının gövdesi
     PLAN satırının payına düşüyordu; mutasyon (her dala yükseltme bağlantısı
     koy) nöbetçiyi YEŞİL bırakmıştı. */
  const satirlar = html.split('<div style="display:flex;align-items:flex-start').slice(1);
  assert.equal(satirlar.length, 3, 'satır ayrıştırılamadı (markup değişmiş olabilir)');
  const [planSatiri, tekrarSatiri] = satirlar;
  assert.match(planSatiri, /data-screen="billing"/,
    'PLAN ile atlanan işte yükseltme yolu yok: kullanıcı sorunu görüp çözümü göremiyor.');
  assert.ok(!/data-screen="billing"/.test(tekrarSatiri),
    'TEKRAR ile atlanan işte de "Paketleri gör" basılıyor; o kullanıcı hatası değil, paket de çözmez.');
  assert.match(html, /plan Boost üretimini kapsamıyor/, 'sunucunun `skipReason` gerekçesi basılmıyor.');
  assert.match(html, /okunur: connect ETIMEDOUT/, 'patlayan işin sebebi gösterilmiyor.');
});

test('işlem listesi boşken uydurma satır basmıyor', async () => {
  const liste = sahteDugum('ovOpsList');
  const rozet = sahteDugum('ovOpsRozet');
  const root = { querySelector: (s) => (s === '#ovOpsList' ? liste : (s === '#ovOpsRozet' ? rozet : null)) };
  const bind = calistir(
    'async function bindPanelIslemleri(',
    { api: async () => ({ operations: [] }), jobTypeLabel: (t) => t, timeAgo: () => '', friendlyError: (e) => e },
    [fonksiyonKaynagi('function esc('), parcaKaynagi('const IS_DURUM_ARA = {', 'async function bindPanelIslemleri(')].join('\n'),
  );
  await bind(root);
  assert.ok(!/badge/.test(liste.innerHTML), 'boş listede rozetli satır basılmış.');
  assert.match(liste.innerHTML, /Henüz arka plan işi yok/, 'dürüst boş-durum metni yok.');
});

/* ═════ 7. Paylaşılabilir rapor: ücretsiz katmanın tek çıktısı ═════
   ⚠️⚠️ ÖLÇÜLEN KUSUR (08-14): uç plan kapılı DEĞİL, yani FREE kullanıcı bu
      hakka sahip; ama düğmenin tek yüzeyi `route()`tan hiç çağrılmayan
      `renderTenant` ekranındaydı. "Ücretsiz sadece rapor almak için" olan bir
      üründe rapor düğmesi canlı panelde yoktu. */
function raporOrtami({ ins, apiYanit, apiHata } = {}) {
  const kutu = sahteDugum('ovShareResult');
  kutu.hidden = true;
  kutu.querySelector = () => null;
  const cagrilar = [];
  const toastlar = [];
  const dugme = { disabled: false, innerHTML: '<svg></svg> Rapor paylaş', textContent: '', _kilitGunlugu: [] };
  const fn = calistir(
    'async function raporPaylas(',
    {
      document: { getElementById: (id) => (id === 'ovShareResult' ? kutu : null) },
      _lastIns: ins === undefined ? null : ins,
      api: async (yol, sec) => {
        cagrilar.push({ yol, method: sec && sec.method });
        dugme._kilitGunlugu.push(dugme.disabled);
        if (apiHata) throw apiHata;
        return apiYanit;
      },
      toast: (metin, ton) => { toastlar.push({ metin, ton }); },
      dateTR: (v) => 'TARIH(' + String(v) + ')',
      copyText: () => {},
      /* ⚠️ `olcumKapsami` TEK BAŞINA ÇIKARILAMAZ: `MOTOR_ADI` ve
         `motorHataSebebi`ye bağlı, onlarsız `eksikler` üretirken fırlatıyor ve
         hata `raporPaylas`ın catch'ine düşüp uyarıyı sessizce yutuyor (ilk
         denemede tam bu oldu). Gerçek bloğun tamamı veriliyor. */
      olcumKapsami: new Function(
        `${parcaKaynagi('const MOTOR_ADI = {', 'function bindEngineMotors(')}\nreturn olcumKapsami;`,
      )(),
    },
    /* ⚠️ Sabit GERÇEK KAYNAKTAN: testte ikinci bir kopya tutmak mutasyonu
       görünmez yapıyordu (cümle silindiğinde nöbetçi yeşil kalmıştı). */
    [fonksiyonKaynagi('function esc('), parcaKaynagi('const RAPOR_TTL_NOTU =', 'async function raporPaylas(')].join('\n'),
  );
  return { raporPaylas: fn, kutu, cagrilar, toastlar, dugme };
}

const RAPOR_YANIT = { error: false, token: 'tok', url: 'https://okamihub.com/r/tok', expiresAt: '2026-11-12T10:00:00.000Z' };

test('ÖLÇÜM YOKKEN rapor üretilmiyor (uca hiç gidilmiyor)', async () => {
  const o = raporOrtami({ ins: { clientScore: null, measurement: null }, apiYanit: RAPOR_YANIT });
  await o.raporPaylas('t1', o.dugme);
  assert.equal(o.cagrilar.length, 0,
    'ölçüm yokken uca istek atılıyor: sunucu 409 vermiyor, boş bir rapor üretilir ve kullanıcı onu paylaşır.\n'
    + 'Bu turlarda dört kez yakalanan sınıf: ölçülmemişi ölçülmüş gibi sunmak.');
  assert.equal(o.kutu.hidden, true, 'ölçüm yokken adres kutusu açılmış.');
  assert.match(o.toastlar[0].metin, /ölçüm yok/i, 'kullanıcıya sebep söylenmiyor.');
  assert.notEqual(o.toastlar[0].ton, 'error', 'ölçümün henüz olmaması arıza değil.');
});

test('ölçüm bilinmiyorken (insights patladı) engellemiyoruz', async () => {
  const o = raporOrtami({ ins: null, apiYanit: RAPOR_YANIT });
  await o.raporPaylas('t1', o.dugme);
  assert.equal(o.cagrilar.length, 1,
    '`_lastIns` yokken de engelleniyor: "bilmiyoruz"u "ölçüm yok" saymak aynı hatanın tersi.');
});

test('rapor hazır olduğunda adres, geçerlilik ve KİMİN GÖREBİLECEĞİ yazıyor', async () => {
  const o = raporOrtami({ ins: { clientScore: 42, measurement: null }, apiYanit: RAPOR_YANIT });
  await o.raporPaylas('t1', o.dugme);
  assert.deepEqual(o.cagrilar, [{ yol: '/api/v1/insights/t1/shared-report', method: 'POST' }], 'uç yolu/yöntemi değişmiş.');
  assert.equal(o.kutu.hidden, false, 'sonuç kutusu açılmıyor.');
  assert.match(o.kutu.innerHTML, /https:\/\/okamihub\.com\/r\/tok/, 'adres basılmıyor.');
  assert.match(o.kutu.innerHTML, /giriş gerekmez/i,
    'bağlantının giriş gerektirmediği (yani bilen herkesin görebileceği) söylenmiyor: paylaşım kararı bu bilgiye bağlı.');
  assert.match(o.kutu.innerHTML, /TARIH\(2026-11-12/, 'geçerlilik tarihi (`expiresAt`) gösterilmiyor.');
  assert.match(o.kutu.innerHTML, /ovShareCopy/, 'kopyalama düğmesi yok.');
});

test('rapor EKSİK ölçümle üretildiyse bunu söylüyor (motor kapsamıyla tutarlı)', async () => {
  const eksik = {
    complete: false, configuredEngines: MOTORLAR_6, completedEngines: ['gemini', 'claude'],
    failedEngines: ['openai', 'perplexity', 'grok', 'copilot'],
    engines: MOTORLAR_6.map((id) => {
      const ok = id === 'gemini' || id === 'claude';
      return { id, label: '', score: ok ? 42 : null, totalRuns: ok ? 20 : 0, error: ok ? null : 'insufficient_quota', complete: ok };
    }),
  };
  const o = raporOrtami({ ins: { clientScore: 42, measurement: eksik }, apiYanit: RAPOR_YANIT });
  await o.raporPaylas('t1', o.dugme);
  assert.match(o.kutu.innerHTML, /2 \/ 6 motorla/,
    'eksik ölçümle üretilen rapor tam ölçüm gibi sunuluyor; kullanıcı onu müşterisine gönderiyor.');

  const tam = raporOrtami({ ins: { clientScore: 42, measurement: olcum({ tam: true }) }, apiYanit: RAPOR_YANIT });
  await tam.raporPaylas('t1', tam.dugme);
  assert.ok(!/motorla ölçülen/.test(tam.kutu.innerHTML), 'tam ölçümde gereksiz uyarı basılıyor.');
});

test('düğme istek boyunca kilitli, sonunda (hatada bile) geri açılıyor', async () => {
  const o = raporOrtami({ ins: { clientScore: 42 }, apiYanit: RAPOR_YANIT });
  await o.raporPaylas('t1', o.dugme);
  assert.deepEqual(o.dugme._kilitGunlugu, [true],
    'istek uçarken düğme açık: art arda basmak 100/dk `dashboardLimiter` sınırını yakar ve çok sayıda rapor üretir.');
  assert.equal(o.dugme.disabled, false, 'istek bitince düğme kilitli kalmış.');

  const hatali = raporOrtami({ ins: { clientScore: 42 }, apiHata: new Error('Rapor üretilemedi (tenant bulunamadı).') });
  await hatali.raporPaylas('t1', hatali.dugme);
  assert.equal(hatali.dugme.disabled, false, 'hata dalında düğme kilitli kalıyor: kullanıcı bir daha deneyemez.');
  assert.equal(hatali.toastlar[0].ton, 'error', 'gerçek hata sessiz geçiliyor.');
});

test('"Rapor paylaş" panel aksiyonlarına GERÇEKTEN bağlı ve Genel Bakış hero\'sunda', async () => {
  // Markup: ücretsiz kullanıcının ilk gördüğü ekranda mı?
  const genelBakis = KOD.slice(
    KOD.indexOf('<section class="screen" data-screen="overview">'),
    KOD.indexOf('<main>', KOD.indexOf('<section class="screen" data-screen="overview">')),
  );
  assert.match(genelBakis, /data-panel-action="share"/,
    'rapor düğmesi Genel Bakış hero\'sunda değil: ücretsiz kullanıcı ürünün tek çıktısını bulamaz.');

  // Bağ: tıklama gerçekten raporPaylas\'a gidiyor mu?
  let cagrilan = null;
  const dugme = { _oz: { 'data-panel-action': 'share' }, onclick: null, getAttribute(k) { return this._oz[k] || null; } };
  const wire = calistir('function wirePanelActions(', {
    panelOzellikAcik: () => true,
    toast: () => {},
    raporPaylas: (tid, b) => { cagrilan = { tid, b }; },
    exportTenantCsv: () => {}, generateDrafts: () => {}, runCrawl: () => {}, runScan: () => {},
    /* Tarama seridi 2026-09-06'da eklendi: `wirePanelActions` panel acilisinda
       son taramanin durumunu geri yukluyor. Bu test paylasim bagini olcuyor,
       seridi degil; sahteleme olmadan yalitilmis kapsamda ReferenceError verir. */
    taramaSeridiKur: () => {},
  });
  wire({ querySelectorAll: () => [dugme] }, 'tnt_1');
  assert.equal(typeof dugme.onclick, 'function', 'share düğmesine hiç işleyici bağlanmıyor (ölü düğme).');
  dugme.onclick();
  assert.equal(cagrilan && cagrilan.tid, 'tnt_1', 'düğme raporPaylas\'ı tenant kimliğiyle çağırmıyor.');
  assert.equal(cagrilan.b, dugme, 'düğme kendisi geçirilmiyor; kilitlenemez.');

  // Sitesi olmayan kullanıcıda ölü değil: sebebini söylüyor.
  let sifirToast = '';
  const wire2 = calistir('function wirePanelActions(', {
    panelOzellikAcik: () => true,
    toast: (m) => { sifirToast = m; },
    raporPaylas: () => { throw new Error('tenant yokken çağrılmamalı'); },
    exportTenantCsv: () => {}, generateDrafts: () => {}, runCrawl: () => {}, runScan: () => {},
    /* Tarama seridi 2026-09-06'da eklendi: `wirePanelActions` panel acilisinda
       son taramanin durumunu geri yukluyor. Bu test paylasim bagini olcuyor,
       seridi degil; sahteleme olmadan yalitilmis kapsamda ReferenceError verir. */
    taramaSeridiKur: () => {},
  });
  const dugme2 = { _oz: { 'data-panel-action': 'share' }, onclick: null, getAttribute(k) { return this._oz[k] || null; } };
  wire2({ querySelectorAll: () => [dugme2] }, '');
  dugme2.onclick();
  assert.match(sifirToast, /site/i, 'sıfır siteli kullanıcıda düğme sessizce ölü.');
});

/* ═════ 8. Kota yenilenme tarihi ═════ */
test('402 kota mesajı TARİH veriyor, uyduramadığında genel cümleye düşüyor', () => {
  const fn = calistir('function kotaYenilenmeMetni(');
  assert.match(fn('2026-08'), /1 Eylül/, 'ağustos dönemi için yenilenme tarihi yanlış/yok.');
  assert.match(fn('2026-12'), /1 Ocak/, 'aralık dönemi bir sonraki yılın ocağına geçmiyor.');
  for (const bozuk of ['', null, undefined, '2026', 'haftalik-3', '2026-13']) {
    assert.equal(fn(bozuk), 'Kota her ay yenilenir.',
      `ayrıştırılamayan dönem (${String(bozuk)}) için tarih UYDURULUYOR; yanlış tarih kotanın kendisinden çok güveni yıpratır.`);
  }
});

test('bindContent satırı GERÇEKTEN bağlıyor (ins.contentBlock → kap)', () => {
  const kap = sahteKap();
  let gelen = 'çağrılmadı';
  const bindContent = calistir('function bindContent(root, ins, tid){', {
    icerikBlokNotunuYaz: (k, blok) => { gelen = blok; k.innerHTML = 'dolu'; k.hidden = false; },
  });
  /* Yalnız bizim kabımız var; diğer kaplar null döndüğü için o dallar (uç
     çağrıları dâhil) hiç çalışmıyor. */
  const root = { querySelector: (s) => (s === '#contentBlokNot' ? kap : null) };

  bindContent(root, { contentBlock: BLOK }, 't1');
  assert.equal(gelen, BLOK, 'bindContent `ins.contentBlock`u yazıcıya vermiyor: alan sunucudan gelse de ekranda görünmez.');

  bindContent(root, null, '');
  assert.equal(gelen, null, 'insights yokken (sıfır siteli / hata dalı) blok satırı temizlenmiyor.');
});

test('⚠️ kılavuz OLMAYAN bir bildirim anahtarı vaat etmiyor', () => {
  /* Kılavuz "tarama bitti" e-postası seçilebilir diyordu; öyle bir anahtar yok.
     Gerçek dört tercih `notificationPrefs` içinde ve panelde onlar çiziliyor.
     Olmayan bir özelliği var göstermek, ürünün geri kalanının doğruluğunu da
     şüpheli yapar (depo kuralı). */
  /* YORUMLAR ELENIYOR, sonra aranıyor. İlk yazımda elenmiyordu ve nöbetçi
     KENDİ açıklama yorumumdaki "tarama bitti" ifadesine takılıp ürün doğruyken
     kırmızı verdi. Bu, depoda tekrar eden bir test zayıflığı: kaynakta metin
     arayan nöbetçi yorumları da tarar. */
  const ham = readFileSync(path.join(process.cwd(), 'panel/03-kilavuz.js'), 'utf8');
  const kilavuz = ham.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
  const bildirim = kilavuz.slice(kilavuz.indexOf("t: 'Bildirimler'"), kilavuz.indexOf("t: 'Ekip'"));
  assert.ok(bildirim.length > 0, 'Bildirimler bölümü bulunamadı');
  assert.ok(!/tarama bitti/i.test(bildirim),
    'kılavuz var olmayan bir bildirim anahtarı vaat ediyor');

  const admin = readFileSync(path.join(process.cwd(), 'panel/07-admin.js'), 'utf8');
  const anahtarlar = admin.match(/const nkeys = \[([^\]]+)\]/);
  assert.ok(anahtarlar, 'bildirim anahtarları listesi bulunamadı');
  assert.equal((anahtarlar[1].match(/'/g) || []).length / 2, 4,
    'anahtar sayısı değişmiş: kılavuz cümlesi de güncellenmeli');
});
