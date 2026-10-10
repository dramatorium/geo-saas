/**
 * BANKA KARTI YOLU (tek çekim).
 *
 * ⚠️⚠️ NEDEN VAR. Sunucu tarafı 08-17'de yazılmıştı: `oneTimeCheckout`,
 *    `/payment/iyzipos/checkoutform`, `tekCekimTuret`. Ama katalog istemciye
 *    YALNIZ abonelik paketlerini gönderiyordu ve panel gönderilmeyen bir
 *    paketi seçemez. Sonuç: banka kartlı müşteri ödeme ekranına geliyor, tek
 *    seçenek abonelik formu, kartı reddediliyor ve yapabileceği bir şey
 *    kalmıyordu. Ürün hazır, yüzeyi yok. Bu depoda bu sınıf sekiz kez çıktı.
 *
 * ⚠️ Kart tipini BİZİM kodumuz seçmiyor: hangi kartın kabul edildiğini
 *    kullanılan iyzico ÜRÜNÜ belirliyor. Abonelik yinelenen çekim yapıyor,
 *    yinelenen çekim saklanabilir kart istiyor, banka kartı saklanamıyor.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { panelKodu, fonksiyonKaynagi } from './helpers/panelKaynak.js';
import { ONE_TIME_PACKAGES, BILLING_PACKAGES } from '../config/plans.js';

const KOD = panelKodu();
const BILLING_CTRL = readFileSync(new URL('../controllers/billingController.js', import.meta.url), 'utf8');

test('⚠️⚠️ tek çekim kardeşleri İSTEMCİYE gönderiliyor', () => {
  /* Ölçülen açık: `billingPackages()` yalnız `listBillingPackages()` (abonelik)
     döndürüyordu, yani banka kartı paketi paneldeki listede HİÇ yoktu. */
  assert.match(BILLING_CTRL, /function tekCekimKardesleri\(/, 'tek çekim kardeşleri üreten fonksiyon yok');
  const govde = BILLING_CTRL.match(/function billingPackages\(\)[\s\S]*?\n\}/)[0];
  assert.match(govde, /tekCekimKardesleri\(\)/, 'billingPackages tek çekim kardeşlerini eklemiyor');
});

test('⚠️ her abonelik paketinin AYLIK tek çekim kardeşi var', () => {
  /* Kardeşi olmayan bir pakette seçim hiç sunulmuyor; sessizce yalnız kredi
     kartı kalır ve banka kartlı müşteri yine ödeyemez. */
  for (const id of Object.keys(BILLING_PACKAGES)) {
    const kardes = ONE_TIME_PACKAGES[`${id}-tek-aylik`];
    assert.ok(kardes, `\`${id}\` paketinin banka kartı kardeşi yok`);
    assert.equal(kardes.kaynakPaketId, id);
    assert.equal(kardes.billingType, 'ONE_TIME');
    assert.equal(kardes.plan, BILLING_PACKAGES[id].plan, 'aynı hizmeti farklı kartla alan müşteri farklı yetki alıyor');
    assert.equal(kardes.priceTRY, BILLING_PACKAGES[id].priceTRY, 'tek çekim tutarı abonelikten sapmış');
  }
});

test('⚠️⚠️ YILLIK kardeşler listelenMİYOR (iyzico işlem limiti 20.000 TL)', () => {
  /* `…-tek-yillik` paketleri ₺120.000–₺240.000, yani limitin 6–12 katı.
     Katalogda duruyorlar ve uç onları hâlâ kabul ediyor; listelememek bir
     güvenlik kapısı değil, sunum kararı. Limit yükseltilince buraya eklenir. */
  const govde = BILLING_CTRL.match(/function tekCekimKardesleri\(\)[\s\S]*?\n\}/)[0];
  /* ⚠️ ASIL İDDİA BU: liste filtresi kategorik, fiyata bakmıyor. Aşağıdaki
     fiyat döngüsü o kararın GEREKÇESİNİ kolluyor, kararın kendisini değil. */
  assert.match(govde, /interval === 'AYLIK'/, 'yıllık kardeşler de listeye giriyor');
  for (const p of Object.values(ONE_TIME_PACKAGES)) {
    if (p.interval !== 'YILLIK') continue;
    /* ⚠️⚠️ SEMBOLİK TEST FİYATI MUAF (2026-10-10). Kaynak paket geçici olarak
       ₺100'ün altına çekildiyse (şu an `baslangic-paketi` ₺1 test fiyatında)
       yıllık kardeşi de limitin altında kalıyor ve "limiti aştığı için
       gizli" gerekçesi o paket için geçersiz oluyor.
       ⚠️ MUAFİYET FİYATA BAĞLI, PAKET KİMLİĞİNE DEĞİL: gerçek fiyata
          dönüldüğü anda kendiliğinden kalkar ve iddia yine tam güçle işler.
          Kimliğe bağlasaydım muafiyet fiyat düzeldikten sonra da kalırdı.
       ⚠️ Gizlilik etkilenmiyor: filtre kategorik, bu paket yine listelenmiyor.
          (Not: uç yıllık kardeşleri hâlâ kabul ediyor; bu, test fiyatının
          getirdiği bir açık değil, önceden beri böyle.) */
    const kaynak = BILLING_PACKAGES[p.kaynakPaketId];
    if (kaynak && kaynak.priceTRY < 100) continue;
    assert.ok(p.priceTRY > 20000, `yıllık paket beklenenden ucuz: ${p.id}`);
  }
});

/* ─────────── PANEL: SEÇİM VE SONUCU ─────────── */

/** Ödeme adımı içeriğini seçili kart tipiyle üretir. */
function odemeAdimi(kartTipi, { kardesVar = true, abonelikAlinir = true, tekCekimAlinir = true } = {}) {
  const paketler = [
    { id: 'yapay-zeka-danismanlik', name: 'SEO Danışmanlık', priceTRY: 10000, indirimliTRY: 9000, indirimAySayisi: 3, available: abonelikAlinir },
  ];
  if (kardesVar) paketler.push({ id: 'yapay-zeka-danismanlik-tek-aylik', name: 'SEO Danışmanlık (aylık tek çekim)', priceTRY: 10000, available: tekCekimAlinir });

  /* ⚠️ GERÇEK `wizardStepContent()` ÇALIŞTIRILIYOR, kopyası değil. Ödeme dalı
     dışındaki adımların yardımcıları sahteleniyor; o dallara hiç girilmiyor
     (`odemeBekliyor` true ilk kapıda dönüyor) ama tanımsız isim `new Function`
     kurulurken değil ÇAĞRILIRKEN patlıyor, yani sahte yeterli. */
  const bagimliliklar = {
    onboardingWizard: { odemeBekliyor: true, paket: 'yapay-zeka-danismanlik', kartTipi, step: 4, signup: true },
    billingPaketleri: paketler,
    esc: (x) => String(x == null ? '' : x),
    tryPrice: (n) => `₺${Number(n).toLocaleString('tr-TR')}`,
    planOzellikleri: () => [],
    accountStepContent: () => '', faturaAlanlariSihirbaz: () => '', wizardField: () => '',
    validationNote: () => '', wizardSectorField: () => '', rakipHakkiSayisi: () => 0,
    rakipHakkiDoldu: () => false, rakipSayacMetni: () => '', competitorRows: () => '',
    domainLabel: () => '', selectedCompetitors: () => [],
  };
  const adlar = Object.keys(bagimliliklar);
  // eslint-disable-next-line no-new-func
  return new Function(...adlar, `
    ${fonksiyonKaynagi('function paketOzellikleri(lim)')}
    ${fonksiyonKaynagi('function wizardStepContent()')}
    return wizardStepContent();
  `)(...adlar.map((k) => bagimliliklar[k]));
}

test('⚠️⚠️ BANKA KARTI seçilince gönderilen paket TEK ÇEKİM kardeşi oluyor', () => {
  /* Sunucu ödeme ürününü KATALOGDAN belirliyor (adres tip belirlemiyor), yani
     istemcinin tek kaldıracı gönderdiği paket kimliği. */
  const kredi = odemeAdimi('kredi');
  const banka = odemeAdimi('banka');
  assert.match(kredi, /data-checkout-package="yapay-zeka-danismanlik"/, 'kredi kartında abonelik paketi gitmiyor');
  assert.match(banka, /data-checkout-package="yapay-zeka-danismanlik-tek-aylik"/, 'banka kartında tek çekim paketi gitmiyor');
});

test('⚠️ seçim EKRANDA var ve iki seçenek de çiziliyor', () => {
  const html = odemeAdimi('kredi');
  assert.match(html, /name="kartTipi"[^>]*value="kredi"/);
  assert.match(html, /name="kartTipi"[^>]*value="banka"/);
  assert.match(html, /Kredi kartı/);
  assert.match(html, /Banka kartı/);
});

test('⚠️⚠️ kardeş paket YOKSA seçim HİÇ basılmıyor (ölü düğme yok)', () => {
  /* Çalışmayan bir seçenek göstermek, bu deponun defalarca temizlediği sınıf.
     Kardeş yoksa akış eski hâline düşüyor: yalnız abonelik. */
  const html = odemeAdimi('kredi', { kardesVar: false });
  assert.ok(!/name="kartTipi"/.test(html), 'kardeş yokken seçim yine de basılmış');
  assert.match(html, /data-checkout-package="yapay-zeka-danismanlik"/);
});

test('⚠️⚠️ kardeş yokken BANKA seçili kalsa bile abonelik paketi gidiyor', () => {
  /* Kaydedilmiş `kartTipi:'banka'` ile gelen kullanıcı, kardeşi olmayan bir
     pakette var olmayan bir kimlik göndermemeli; sunucu 400 verir ve ödeme
     ekranı çıkmaza girer. */
  const html = odemeAdimi('banka', { kardesVar: false });
  assert.match(html, /data-checkout-package="yapay-zeka-danismanlik"/);
});

test('⚠️⚠️ banka kartında YENİLEME OLMADIĞI yazıyor, indirim vaadi YOK', () => {
  /* Tek çekimde otomatik yenileme yok (süreyi `planExpiry.js` düşürüyor) ve
     giriş indirimi yok (o indirim aboneliğin ilk 3 ay kurgusuna bağlı).
     İkisini de söylememek, müşteriye almadığı bir şeyi satmak olurdu. */
  const banka = odemeAdimi('banka');
  assert.match(banka, /Otomatik yenileme yok/i);
  assert.match(banka, /Tek seferlik/i);
  assert.ok(!/İlk 3 ay indirimi/.test(banka), 'banka kartı özetinde abonelik indirimi gösteriliyor');

  const kredi = odemeAdimi('kredi');
  assert.match(kredi, /Her ay ₺10\.000 tahsil edilir|İlk 3 ay indirimi/, 'kredi kartında yinelenen tahsilat anlatılmıyor');
});

test('⚠️ seçim sihirbaz kaydında SAKLANIYOR (yenileme kaybetmesin)', () => {
  assert.match(KOD, /'odemeBekliyor', 'kartTipi'/, '`kartTipi` SIHIRBAZ_SAKLANAN_ALANLAR listesinde yok');
  assert.match(KOD, /kartTipi: 'kredi'/, 'varsayılan kart tipi tanımlı değil');
});

test('⚠️ seçim değişince sihirbaz YENİDEN ÇİZİLİYOR', () => {
  /* Yalnız değişkeni güncelleyip çizmemek, ekranda eski tutarı ve eski paket
     kimliğini bırakırdı: kullanıcı banka kartını seçer, düğme hâlâ abonelik
     paketini gönderir. */
  const dinleyici = KOD.match(/document\.addEventListener\('change'[\s\S]{0,400}?\}\);/);
  assert.ok(dinleyici, 'kartTipi değişim dinleyicisi yok');
  assert.match(dinleyici[0], /kartTipi/);
  assert.match(dinleyici[0], /renderOnboardingWizard\(\)/, 'seçim sonrası yeniden çizim yok');
});

test('⚠️ başlık banka kartında "abonelik" DEMİYOR', () => {
  /* Özet "otomatik yenileme yok" derken başlığın "Aboneliğini başlat" demesi
     kendi içinde çelişki; müşteri almadığı bir şeyi aldığını sanır. */
  assert.match(odemeAdimi('kredi'), /Aboneliğini başlat/);
  const banka = odemeAdimi('banka');
  assert.ok(!/Aboneliğini başlat/.test(banka), 'banka kartında başlık hâlâ abonelik diyor');
  assert.match(banka, /Paketini başlat/);
});

/* ═══════════ "PLAN SEÇ" LİSTESİ: HİZMET SEÇİMİ, ÖDEME YÖNTEMİ DEĞİL ═══════════ */

test('⚠️⚠️ Plan seç listesi tek çekim kardeşlerini GÖSTERMİYOR', () => {
  /* ÖLÇÜLEN GERİLEME (08-19, kullanıcı ekran görüntüsüyle bildirdi). Tek çekim
     kardeşleri `/billing/status`a eklenince (banka kartı yolu için şart) bu
     liste hepsini bastı: aynı üç hizmet ekranda İKİŞER kez çıktı. Üstelik
     kardeşler dizinin BAŞINDA olduğu ve liste ilk kartı seçili işaretlediği
     için varsayılan plan da tek çekim oluyordu.
     Doğru model: burada HİZMET seçiliyor, ödeme adımında o hizmetin NASIL
     ödeneceği. İkisini aynı listeye koymak kart tipini plan kararına
     karıştırmak olurdu. */
  const govde = fonksiyonKaynagi('function bindBilling(');
  assert.match(govde, /billingType !== 'ONE_TIME'/, 'plan listesi tek çekim kardeşlerini elemiyor');

  /* Filtre `paketler`e uygulanmalı (listeyi çizen değişken), `billingPaketleri`ye
     DEĞİL: ödeme adımı kardeş paketin adını ve tutarını oradan buluyor. */
  assert.match(govde, /billingPaketleri = tumPaketler/, 'ödeme adımı kardeş paketleri artık bulamaz');
});

test('⚠️ paket adı KENDİ İÇİNDE ÇELİŞMİYOR', () => {
  /* "aylık tek çekim": "aylık" yinelenen bir şey ima ediyor, "tek çekim" tam
     tersini. Kullanıcı bildirdi. */
  for (const p of Object.values(ONE_TIME_PACKAGES)) {
    assert.ok(!/aylık tek çekim/i.test(p.name), `çelişkili ad: ${p.name}`);
    assert.match(p.name, /peşin/, `tek çekim paketi tek ödeme olduğunu söylemiyor: ${p.name}`);
  }
  /* Abonelik adları "peşin" DEMEMELİ: onlar yinelenen tahsilat. */
  for (const p of Object.values(BILLING_PACKAGES)) {
    assert.ok(!/peşin/i.test(p.name), `abonelik paketi peşin diyor: ${p.name}`);
  }
});


/* ─────────── ABONELİK KAPALIYKEN BANKA KARTI YOLU ─────────── */

test('⚠️⚠️ ABONELİK KAPALIYKEN banka kartı yolu KAYBOLMUYOR', () => {
  /* 08-20 bulgusu: seçim kapısı `alinabilir && tekCekimVar` idi ve `alinabilir`
     O AN SEÇİLİ paketten geliyordu. Varsayılan seçim abonelik olduğu için,
     iyzico abonelik planı tanımsızken (`available:false`) seçici de
     kayboluyordu — yani banka kartı tam olarak TEK ödeme yolu olduğu durumda
     görünmez oluyordu. Ekranda kalan tek şey "Online abonelik şu anda kapalı"
     cümlesiydi ve müşteri ödeyemiyordu. */
  const html = odemeAdimi('kredi', { abonelikAlinir: false });
  assert.match(html, /data-checkout-package="yapay-zeka-danismanlik-tek-aylik"/,
    'abonelik kapalıyken tek çekim paketine geçilmiyor');
  assert.ok(!/Online abonelik şu anda kapalı/.test(html),
    'ödenebilir bir yol varken "kapalı" deniyor');
  assert.ok(!/disabled/.test(html.match(/<button[^>]*data-checkout-package[^>]*>/)[0]),
    'ödeme düğmesi hâlâ kapalı');
});

test('⚠️ tek çekim de kapalıysa dürüst dal korunuyor (uydurma yol yok)', () => {
  const html = odemeAdimi('kredi', { abonelikAlinir: false, tekCekimAlinir: false });
  assert.match(html, /Online abonelik şu anda kapalı/);
  assert.match(html, /data-checkout-package="yapay-zeka-danismanlik"/);
});

test('⚠️ seçici yalnız GERÇEK seçim varken çiziliyor (tek yol = radyo yok)', () => {
  /* Tek seçenek varken radyo göstermek, ötekini ölü düğme yapardı. */
  assert.ok(!/name="kartTipi"/.test(odemeAdimi('kredi', { abonelikAlinir: false })),
    'tek yol varken kart tipi seçicisi basılmış');
  assert.match(odemeAdimi('kredi'), /name="kartTipi"/, 'iki yol açıkken seçici kaybolmuş');
});

test('⚠️⚠️ ÇIKIŞ DÜĞMESİ HER DURUMDA VAR, ETİKET DURUMA GÖRE DEĞİŞİYOR', () => {
  /* ⚠️⚠️ SÖZLEŞME 09-03'TE DEĞİŞTİ (kullanıcı: "ödeme ekranında geri dönme
     butonu ekle"). Eski kural "alınabiliyorsa çıkış YOK" idi ve ödeme duvarını
     koruyordu; ama o durumda ekranın tek çıkışı üst çubuktaki logoydu, yani bir
     marka işaretiydi. Kullanıcı vazgeçtiğinde ne yapacağını bulamıyordu.
     ⚠️ ÖDEME DUVARI YIKILMADI: "İleri" hâlâ yok, yani ödeme atlanıp sonraki
        adıma GEÇİLEMİYOR. Çıkış düğmesi sihirbazı ilerletmiyor, ödeme niyetini
        düşürüp site kurulumuna alıyor ve hesap zaten FREE açılmış oluyor.
     ⚠️ ETİKET AYRIMI ANLAMLI, süs değil: alınabilirken mesele VAZGEÇMEK, paket
        satın alınamazken mesele ödemenin teknik olarak MÜMKÜN OLMAMASI. İkisine
        aynı metni yazmak, iyzico kapalıyken kullanıcıya "sen vazgeçtin" demek
        olurdu. */
  const kapali = odemeAdimi('kredi', { abonelikAlinir: false, tekCekimAlinir: false });
  assert.match(kapali, /id="odemeAtla"/, 'hiçbir yol alınamazken çıkış düğmesi düşmüş');
  assert.match(kapali, /Ücretsiz kademeyle devam et/, 'kapalı durumda etiket değişmiş');

  for (const [ad, html] of [
    ['iki yol da açık', odemeAdimi('kredi')],
    ['yalnız tek çekim açık', odemeAdimi('kredi', { abonelikAlinir: false })],
  ]) {
    assert.match(html, /id="odemeAtla"/,
      `${ad}: çıkış düğmesi basılmamış; ekranın tek çıkışı marka logosuna kalır (09-03 kullanıcı isteği).`);
    assert.match(html, /Sonra ödeyeceğim/, `${ad}: vazgeçme etiketi yanlış`);
    assert.ok(!/Ücretsiz kademeyle devam et/.test(html),
      `${ad}: ödeme mümkünken "ücretsiz kademe" deniyor; bu, kullanıcıya ödemenin kapalı olduğunu ima eder.`);
  }

  /* Ödeme duvarı: bu adımda "İleri" yok, hiçbir durumda. */
  for (const html of [kapali, odemeAdimi('kredi')]) {
    assert.ok(!/Devam et<\/button>|>İleri</.test(html), 'ödeme adımına "İleri" sızmış: ödeme atlanabilir olur.');
  }
});

test('⚠️⚠️ TEK ÇEKİM "alınabilir"i ÖLÇÜM, VARSAYIM DEĞİL', async () => {
  /* 08-20 denetim bulgusu: `tekCekimKardesleri` koşulsuz `available:true`
     yazıyordu. Panel `alinabilir`ı SEÇİLİ paketten hesapladığı ve abonelik
     kapalıyken seçim tek çekime kaydığı için, sihirbazdaki "Ücretsiz kademeyle
     devam et" ÇIKIŞ VALFİ hiçbir durumda basılamıyordu. iyzico hiç
     yapılandırılmamış bir kurulumda kullanıcı ödeme adımında ETKİN düğme
     görüyor, `/odeme`de 503 alıyor ve geri dönüş yolu bulamıyordu.
     ⚠️ İddia kaynağa bakıyor: bayrak `isIyzicoConfigured()`ten gelmeli. */
  const govde = BILLING_CTRL.match(/function tekCekimKardesleri\(\)[\s\S]*?\n\}/)[0];
  assert.match(govde, /available: isIyzicoConfigured\(\)/, 'tek çekim koşulsuz alınabilir sayılıyor');
  assert.ok(!/available: true/.test(govde), 'sabit true geri gelmiş');
  assert.match(BILLING_CTRL, /import \{ isIyzicoConfigured \}/, 'ölçüm fonksiyonu import edilmemiş');
});

test('⚠️ test paketi kartı da aynı ölçüme bağlı', () => {
  const govde = BILLING_CTRL.match(/function testPaketiKarti\(\)[\s\S]*?\n\}/)[0];
  assert.match(govde, /available: isIyzicoConfigured\(\)/, 'test paketinde ölü valf hatası tekrarlanıyor');
});
