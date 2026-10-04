/**
 * PANEL KABUĞU: sol kenar çubuğu, üst çubuk ve komut paleti.
 *
 * ⚠️⚠️ NEDEN VAR. Gezinme 10-04'te yatay şeritten sol kenar çubuğuna taşındı
 *    (tasarım referansı A1/A2, docs/referans/panel-tasarim/README.md). Taşıma
 *    sırasında ÜÇ sessiz kırılma sınıfı ortaya çıktı ve üçü de tarayıcıda
 *    ölçülerek bulundu; hiçbiri birim testiyle görünmüyordu:
 *
 *    1. KULLANICI KARTI KAYBOLUYOR. Kart sol çubuğun dibine taşındı, çubuk
 *       1176px altında gizli ve telefonda çekmece de gizli. Kart orada
 *       KALSAYDI dar ekranda Profil / Ayarlar / Faturalandırma / Çıkış'a
 *       ulaşan hiçbir yol kalmıyordu. Çözüm: tek düğüm iki yuva arasında
 *       taşınıyor.
 *    2. ÜST ÇUBUK TAŞIYOR. 700px'te hamburger + marka + arama + tema + zil +
 *       durum rozeti + kart birlikte 889px ediyordu (ölçüldü): 189px yatay
 *       taşma. Rozet masaüstüne özel hâle geldi.
 *    3. `hidden` ÖZNİTELİĞİ İŞLEMİYOR. Kendi `display` kuralımız tarayıcının
 *       `[hidden]` varsayılanını eziyor; rozet markup'ta gizli olmasına rağmen
 *       içi boş çiziliyordu.
 *
 * ⚠️ Bu dosya markup'ı ve CSS'i KAYNAKTAN okuyor; düzen ölçümü değil sözleşme
 *    denetimi yapıyor. Gerçek ölçüm headless Chrome ve iPhone 17 simülatörüyle
 *    yapıldı, sonuçları yukarıdaki gerekçelerde.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const KOK = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const oku = (p) => readFileSync(path.join(KOK, p), 'utf8');
const GB = oku('panel/05-genel-bakis.js');
const VERI = oku('panel/06-veri.js');
const CSS = oku('public/app.html');

test('⚠️⚠️ KULLANICI KARTI TEK, iki yuva arasında TAŞINIYOR', () => {
  /* İki ayrı #profileBtn yazılsaydı ikisi de bindAccount'un yazdığı adı
     gösterir ama biri bayatlardı; aynı gerekçe site seçicisinde de yazılı. */
  const kartSayisi = (GB.match(/id="profileBtn"/g) || []).length;
  assert.equal(kartSayisi, 1, `panelde ${kartSayisi} kullanıcı kartı var; iki kart iki ayrı durum demek`);
  assert.match(GB, /id="profilYuvasi"/, 'dar ekran yuvası yok: kart gizli çubuğun içinde kalır');
  assert.match(GB, /class="sb-foot"/, 'kenar çubuğunun dip bloğu yok');
  const tasima = GB.slice(GB.indexOf('const profilTasi = function()'));
  assert.ok(tasima.length > 0, 'profilTasi tanımı yok');
  const govde = tasima.slice(0, tasima.indexOf('\n  };'));
  assert.match(govde, /matchMedia\('\(min-width: 1177px\)'\)/,
    'taşıma kırılma noktası CSS ile aynı yerden okunmuyor');
  assert.match(govde, /\.sb-foot/, 'geniş ekranda hedef kenar çubuğunun dibi değil');
  assert.match(govde, /profilYuvasi/, 'dar ekranda hedef üst çubuğun yuvası değil');
});

test('⚠️⚠️ TAŞIMA EKRAN DÖNÜNCE DE KOŞUYOR (dinleyici bir kez bağlanıyor)', () => {
  /* iPhone 17 yatayda 874px: kırılma noktasının altında ama geçiş `change`
     tetikliyor. Dinleyici olmazsa kart gizli çubukta kalıp kayboluyor. */
  const g = GB.slice(GB.indexOf('const profilTasi = function()'), GB.indexOf("const paletKap"));
  assert.match(g, /okpProfilYuva/, 'dinleyici tekilleştirme bayrağı yok: her çizimde bir dinleyici daha eklenir');
  assert.match(g, /addEventListener\('change'/, 'ekran dönüşü dinlenmiyor');
});

test('⚠️⚠️ DURUM ROZETİ `hidden` İKEN GERÇEKTEN GİZLİ', () => {
  /* Ölçülmüş kusur: `display:inline-flex` tarayıcının `[hidden]` varsayılanını
     eziyor ve rozet içi boş çiziliyordu. */
  assert.match(CSS, /\.okp \.livepill\[hidden\]\{ display:none/,
    'rozetin hidden kuralı yok: markup gizli derken ekranda duruyor');
  /* ⚠️⚠️ AYNI TUZAK İKİNCİ KEZ ÇIKTI: alt başlık blokları da `display:flex`
     taşıyor ve `hidden` ile yönetiliyor. Akordiyon hiç çalışmıyordu, çubuk
     26 satıra uzuyordu. Bu iddia ikisini birden kolluyor; `.okp` altında
     `display` verilip `hidden` ile yönetilen her öğenin karşılığı olmalı. */
  assert.match(CSS, /\.okp \.nav-alt\[hidden\]\{ display:none/,
    'alt başlık bloğunun hidden kuralı yok: akordiyon çalışmaz, hepsi açık kalır');
  assert.match(GB, /id="livePill" hidden/, 'rozet gizli başlamıyor: veri gelmeden boş çiziliyor');
  assert.ok(!/livePillTx[^<]*>\s*\d/.test(GB), 'markup rozete rakam yazmış; sayı yalnız bağlayıcıdan gelir');
});

test('⚠️ ROZET SAYIYI GERÇEK LİSTEDEN ALIYOR ve boş listede GİZLİ kalıyor', () => {
  const b = VERI.slice(VERI.indexOf("const rozet = byId('livePill')"));
  const govde = b.slice(0, b.indexOf('\n  }') + 4);
  assert.match(govde, /tenants\.length/, 'rozet gerçek site sayısını okumuyor');
  assert.match(govde, /rozet\.hidden = n === 0/, 'sitesi olmayan hesapta rozet gizlenmiyor');
  assert.ok(!/aktif/i.test(govde), 'rozet "aktif" diyor; panelde öyle bir durum yok, bu uydurma olur');
});

test('⚠️⚠️ ÜST ÇUBUK DAR EKRANDA TAŞMIYOR (rozet masaüstüne özel)', () => {
  const i = CSS.indexOf('.okp .livepill{ display:none; }');
  assert.notEqual(i, -1, 'rozet dar ekranda gizlenmiyor: 700px\'te üst çubuk 889px ediyordu');
  const once = CSS.slice(0, i);
  const son = once.lastIndexOf('@media');
  assert.match(once.slice(son, son + 40), /max-width:1176px/,
    'rozetin gizlenmesi yanlış kırılma noktasında');
});

test('⚠️⚠️ ARAMA DÜĞMESİ SIFIRA ÇÖKMÜYOR', () => {
  /* Yalnız `width` verilince 500px'lik görüntüde düğme yok oluyordu; taşma da
     olmadığı için kutu ölçümü "yolunda" diyordu. */
  const k = CSS.slice(CSS.indexOf('.okp button.search{'), CSS.indexOf('.okp button.search svg'));
  assert.match(k, /min-width:/, 'arama düğmesinin alt sınırı yok: dar ekranda içeriğiyle birlikte kırpılıyor');
  assert.match(k, /flex:0 1 auto/, 'arama düğmesi esnek değil');
});

test('⚠️⚠️ MARKA HER GENİŞLİKTE GÖRÜNÜYOR (biri gizliyken öbürü açık)', () => {
  assert.match(GB, /class="brand brand-dar"/, 'dar ekranda logo yok: panel markasız kalıyor');
  assert.match(CSS, /\.okp \.brand-dar\{ display:none; \}/, 'dar ekran markası masaüstünde de görünüyor: logo iki kez çıkar');
  assert.match(CSS, /@media \(max-width:1176px\)\{ \.okp \.brand-dar\{ display:flex/, 'dar ekran markası hiç açılmıyor');
});

test('⚠️⚠️ KOMUT PALETİ GERÇEKTEN GEZİNDİRİYOR (ölü düğme değil)', () => {
  assert.match(GB, /id="kbar"/, 'palet markup\'ı yok ama arama düğmesi onu açmaya çalışıyor');
  assert.match(GB, /id="aramaAc"/, 'arama düğmesi yok');
  const p = GB.slice(GB.indexOf("const paletKap = document.getElementById('kbar')"));
  const govde = p.slice(0, p.indexOf("\n  }\n") + 4);
  assert.match(govde, /ovSwitch\(ekran\)/, 'palet satırı ekran değiştirmiyor: tıklanabilir ama ölü');
  assert.match(govde, /gizliEkranlar/, 'palet plan kilidini uygulamıyor: olmayan bir ekranı vaat eder');
  assert.match(govde, /e\.metaKey \|\| e\.ctrlKey/, 'kısayol yok ama rozette ⌘K yazıyor');
  assert.match(govde, /okpPalet/, 'kısayol dinleyicisi her çizimde yeniden bağlanıyor');
  /* Türkçe küçültme: `'İçerik'.toLowerCase()` aksanlı bir i üretiyor ve
     "icerik" yazımıyla eşleşmiyor. */
  assert.match(govde, /toLocaleLowerCase\('tr'\)/, 'süzgeç Türkçe küçültme kullanmıyor: İçerik aranamıyor');
});

test('⚠️ PALETİN SİTE SATIRLARINI BAĞLAYICI YAZIYOR (markup\'ta site adı yok)', () => {
  assert.match(GB, /id="kSiteler"/, 'palet site kabı yok');
  assert.ok(!/kSiteler"[^>]*>\s*<div class="kitem" data-tid/.test(GB),
    'markup\'a site satırı yazılmış; bu depoda prototip verisi iki kez canlıya çıktı');
  assert.match(VERI, /paletSiteler\.innerHTML = tenants\.map/, 'site satırları gerçek listeden gelmiyor');
});

test('⚠️ GÜVENLİK KUTUSU `.nav` DIŞINDA (sekme sayımını bozmuyor)', () => {
  const nav = GB.slice(GB.indexOf('<nav class="nav"'), GB.indexOf('</nav>'));
  assert.ok(!nav.includes('sb-acil'), 'güvenlik kutusu nav içinde: sekme sayısı dokuza çıkar ve plan kilidi nöbetçisi düşer');
  assert.match(GB, /class="sb-acil" data-screen="settings" data-sub="guvenlik"/,
    'güvenlik kutusu Ayarlar > Güvenlik\'e gitmiyor');
  /* İkinci bir logout-all çağrısı YAZILMADI: gerçek düğme o ekranda duruyor
     (#oturumlariKapat) ve iki yüzey iki durum demek. */
  /* ⚠️ ARAMA ÇAĞRIYI ARIYOR, KELİMEYİ DEĞİL: bu dosyada "logout-all" geçen bir
     YORUM var (Aktif Oturumlar kartı, sunucunun hangi uçları sunduğunu
     anlatıyor) ve ham metin araması onu kod sanıyordu. */
  assert.ok(!/api\(\s*'\/api\/auth\/logout-all'/.test(GB),
    'kenar çubuğuna ikinci bir "tüm oturumları kapat" çağrısı yazılmış; gerçek düğme Ayarlar > Güvenlik\'te');
});

test('⚠️⚠️ DARALTMA GERÇEK: tercih hatırlanıyor ve okuma ÇÖKMÜYOR', () => {
  /* Kabuk her ekran çiziminde yeniden kuruluyor (renderOverview innerHTML
     yazıyor), yani durum DOM'da tutulamaz; tutulsaydı kullanıcı her
     gezinmede çubuğu yeniden daraltırdı. */
  assert.match(GB, /id="sbFoldBtn"/, 'daraltma düğmesi yok (referans A1, marka satırının sağ ucu)');
  const b = GB.slice(GB.indexOf("const CUBUK_ANAHTARI"));
  const govde = b.slice(0, b.indexOf("const paletKap"));
  assert.match(govde, /localStorage\.getItem/, 'tercih hatırlanmıyor: her gezinmede çubuk açılır');
  /* ⚠️ Gizli pencerede ve site verisi kapalıyken localStorage FIRLATIYOR;
     sarmalanmazsa bu satır panelin tamamını kabuk çizilirken düşürür. */
  assert.match(govde, /try \{ return localStorage\.getItem[\s\S]{0,80}catch/,
    'localStorage okuması try/catch içinde değil: gizli pencerede panel hiç çizilmez');
  assert.match(govde, /try \{ localStorage\.setItem[\s\S]{0,120}catch/,
    'localStorage yazması try/catch içinde değil');
  assert.match(govde, /aria-expanded/, 'düğme durumunu ekran okuyucuya söylemiyor');
  /* Etiket DURUMU değil EYLEMİ söylemeli: "Daraltılmış" demek basmadan önce
     sonucu bilmeyi engeller. */
  assert.match(govde, /'Menüyü genişlet' : 'Menüyü daralt'/, 'düğme etiketi duruma göre değişmiyor');
});

test('⚠️⚠️ DARALMIŞ ÇUBUKTA ETİKETLER ERİŞİLEBİLİR KALIYOR', () => {
  /* `display:none` olsaydı daraltılmış çubuk ekran okuyucuya sekiz ADSIZ
     bağlantı olarak okunurdu. */
  const i = CSS.indexOf('.okp.cubuk-dar .sidebar .nav a .tx,');
  assert.notEqual(i, -1, 'daralmış hâl kuralı yok');
  const blok = CSS.slice(i, CSS.indexOf('}', i));
  assert.ok(!/display:none/.test(blok), 'etiketler display:none ile gizlenmiş: ekran okuyucu bölüm adlarını kaybeder');
  assert.match(blok, /clip-path:inset\(50%\)/, 'görsel gizleme kalıbı kullanılmıyor');
  /* Fare kullanıcısı için de ikonun hangi bölüm olduğu okunabilmeli. */
  /* ⚠️ ALT BAŞLIKLAR DA SAYILIYOR AMA AYRI: bölüm bağlantıları `.nav`in
     doğrudan çocuğu, alt başlıklar `.nav-alt` içinde. İkisinin de ipucusu
     olmak zorunda, ama sayıları ayrı iddialarda. */
  const nav = GB.slice(GB.indexOf('<nav class="nav"'), GB.indexOf('</nav>'));
  const tumu = nav.match(/<a href="#"[^>]*>/g) || [];
  const altlar = tumu.filter((a) => a.includes('nav-alt-item'));
  const ustler = tumu.filter((a) => !a.includes('nav-alt-item'));
  assert.equal(ustler.length, 8, `nav ${ustler.length} bölüm bağlantısı taşıyor`);
  assert.equal(altlar.length, 18, `nav ${altlar.length} alt başlık taşıyor (AI Görünürlük 8 + SEO 3 + İçerik 3 + Studio 4 = 18)`);
  for (const a of ustler) {
    assert.match(a, /title="/, `daralmış çubukta ipucusuz bir ikon kalıyor: ${a.slice(0, 70)}`);
  }
});

test('⚠️⚠️ DARALMIŞ GRUP BAŞLIĞI AKIŞTA KALIYOR (gruplama düzleşmiyor)', () => {
  /* ÖLÇÜLMÜŞ KUSUR: başlık görsel-gizleme kalıbına dâhil edilmişti,
     `position:absolute` onu akıştan da çıkarıyor ve verilen `margin`
     komşuları hiç itmiyordu. Sekiz ikon eşit aralıkla (43-48px) diziliyor,
     gruplama görsel olarak tamamen kayboluyordu. */
  const i = CSS.indexOf('.okp.cubuk-dar .nav-grp{');
  assert.notEqual(i, -1, 'daralmış grup başlığı kuralı yok');
  const blok = CSS.slice(i, CSS.indexOf('}', i));
  assert.ok(!/position:absolute/.test(blok), 'grup başlığı akıştan çıkmış: daraltınca gruplama kayboluyor');
  assert.match(blok, /margin:/, 'grup başlığı boşluk bırakmıyor');
  assert.match(blok, /text-indent:-9999px/, 'metin erişilebilirlik ağacından da silinmiş');
});

test('⚠️⚠️ ZİL ROZETİ SAYI TAŞIYOR ve 9 üstü kırpılıyor', () => {
  /* Referans A1'deki "Approvals (7)" rozetinin bizdeki karşılığı. Kodun kendi
     yorumu bunu istiyordu: "Nokta 7px, içine rakam sığmıyor". */
  const i = CSS.indexOf('.okp .iconbtn .dot{');
  const blok = CSS.slice(i, CSS.indexOf('}', i));
  assert.match(blok, /min-width:/, 'rozet sabit genişlikte: iki karakterlik "9+" kırpılır');
  assert.match(blok, /font-size:/, 'rozette yazı ölçüsü yok: rakam basılamaz');
  assert.match(GB, /dot\.textContent = sayi > 9 \? '9\+'/, 'rozete sayı yazılmıyor ya da 9 üstü kırpılmıyor');
  /* ⚠️ Hata dalında noktaya DOKUNULMUYOR: gizlemek "okunmamış yok" demenin
     sessiz hâli olurdu. Bu kural taşımada korunmalı. */
  const b = GB.slice(GB.indexOf("const dot = document.querySelector('#bellBtn .dot')"));
  assert.match(b.slice(0, 400), /if \(dot && !hataMi\)/, 'hata dalında rozet yine de yazılıyor: uç düşünce "uyarı yok" deniyor');
});

test('⚠️⚠️ ALT BAŞLIKLAR İKİ YÜZEYDE AYNI, ÇÜNKÜ TEK KAYNAKTAN TÜREDİ', () => {
  /* Alt başlıklar ekranın kendi `.subnav` şeridinden türetildi. İki liste
     ayrışırsa kullanıcı çubukta olmayan bir sekmeyi şeritte görür (ya da
     tersi) ve hangisinin doğru olduğunu bilemez. */
  const altlar = (ekran) => {
    const m = GB.indexOf('<section class="screen" data-screen="' + ekran + '"');
    const b = GB.indexOf('<aside class="subnav">', m);
    const e = GB.indexOf('</aside>', b);
    return [...GB.slice(b, e).matchAll(/data-sub="([a-z0-9-]+)"/g)].map((x) => x[1]);
  };
  const kenar = (ekran) => {
    const b = GB.indexOf('<div class="nav-alt" data-alt="' + ekran + '"');
    const e = GB.indexOf('</div>', b);
    return [...GB.slice(b, e).matchAll(/data-sub="([a-z0-9-]+)"/g)].map((x) => x[1]);
  };
  for (const ekran of ['visibility', 'seo', 'content', 'studio']) {
    assert.deepEqual(kenar(ekran), altlar(ekran),
      `${ekran}: kenar çubuğundaki alt başlıklar ekran içindeki şeritten farklı`);
  }
});

test('⚠️⚠️ ALT BAŞLIK AKORDİYON: hepsi birden açılmıyor', () => {
  /* 8 bölüm + 18 alt başlık = 26 satır bir çubuğa sığmaz ve kısa ekranda dip
     bloğunu (güvenlik kutusu + kullanıcı kartı) dışarı iter. */
  const nav = GB.slice(GB.indexOf('<nav class="nav"'), GB.indexOf('</nav>'));
  const bloklar = nav.match(/<div class="nav-alt"[^>]*>/g) || [];
  assert.equal(bloklar.length, 4, `${bloklar.length} alt başlık bloğu var, 4 bekleniyor`);
  for (const b of bloklar) {
    assert.match(b, /hidden/, `alt başlık bloğu açık başlıyor: ${b}`);
  }
  const ov = GB.slice(GB.indexOf('function ovSwitch(key, sub){'));
  assert.match(ov.slice(0, 4000), /\.nav \.nav-alt'\)\.forEach/, 'ekran değişince alt başlık bloğu açılıp kapanmıyor');
});

test('⚠️⚠️ ÜST ÖĞE SEÇİCİSİ DOĞRUDAN ÇOCUK (alt başlıklar toplu "aktif" olmuyor)', () => {
  /* ÖLÇÜLMÜŞ TUZAK: alt başlıklar ebeveyniyle aynı `data-screen` taşıyor.
     `.nav a[data-screen]` seçicisi AI Görünürlük açıkken sekiz alt başlığın
     sekizini birden vurgulu yapardı. */
  const ov = GB.slice(GB.indexOf('function ovSwitch(key, sub){'));
  assert.match(ov.slice(0, 4000), /querySelectorAll\('\.nav > a\[data-screen\]'\)/,
    'üst öğe seçicisi doğrudan çocuk değil: alt başlıkların hepsi aktif görünür');
  assert.match(GB, /function kenarAltSenkron\(/, 'alt başlık vurgusunu senkronlayan yardımcı yok');
  /* İki yüzey, tek doğru: ekran içi şeritten geçiş çubuğu da güncellemeli. */
  const ask = GB.slice(GB.indexOf('function altSekmeyeGec(duzen, sub, odakla){'));
  assert.match(ask.slice(0, 1500), /kenarAltSenkron\(/,
    'şeritten geçince çubuk güncellenmiyor: iki yüzey ayrışır');
});

test('⚠️⚠️ ŞERİT MASAÜSTÜNDE GİZLİ AMA SİLİNMEDİ (dar ekranın tek yolu)', () => {
  const i = CSS.indexOf('.okp .subnav{ display:none; }');
  assert.notEqual(i, -1, 'ekran içi şerit masaüstünde gizlenmiyor: aynı sekmeler iki yerde');
  const once = CSS.slice(0, i);
  const son = once.lastIndexOf('@media');
  assert.match(once.slice(son, son + 40), /min-width:1177px/,
    'şerit yanlış kırılma noktasında gizleniyor; 1176px altında çubuk yok ve şerit TEK alt sekme yüzeyi');
  /* ⚠️⚠️ SIRA TUZAĞI, ÖLÇÜLDÜ. Kural ilk yazımda üst çubuk kurallarının yanına
     kondu ve hiç çalışmadı: `.okp .subnav{ display:flex }` tanımı DAHA SONRA
     geliyor, aynı özgüllükteki iki kuraldan sonra gelen kazanıyor ve medya
     sorgusu bunu değiştirmiyor. 1512px'te şerit hâlâ görünüyordu. Bu depoda
     aynı tuzak daha önce iki kez yaşandı. */
  const tanim = CSS.indexOf('.okp .subnav{ background:var(--card)');
  assert.notEqual(tanim, -1, 'şeridin temel kuralı bulunamadı');
  assert.ok(i > tanim,
    'gizleme kuralı şeridin temel tanımından ÖNCE geliyor: sonra gelen kural eziyor ve kural hiç çalışmıyor');
  /* Yalnız şeridi gizlemek 225px'lik boş bir sütun bırakır. */
  const blok = CSS.slice(i, CSS.indexOf('\n  }', i));
  assert.match(blok, /\.vis-layout\{ grid-template-columns:1fr/, 'düzen tek sütuna inmiyor: boş sütun kalıyor');
});

/* ═══════════ A3 · SAYFA BAŞLIĞI BLOĞU ═══════════ */

test('⚠️⚠️ KIRINTI YOLU ÇİZİLİYOR, MARKUP\'A ELLE YAZILMIYOR', () => {
  /* On iki ekranın her birine yol yazmak on iki bakım noktası demekti ve
     bölüm adı değişince biri mutlaka geride kalırdı. */
  assert.ok(!/<nav class="kirinti"/.test(GB),
    'kırıntı yolu markup\'a elle yazılmış: bölüm adı değişince biri geride kalır');
  const f = GB.slice(GB.indexOf('function sayfaBasligiYaz('));
  const govde = f.slice(0, f.indexOf('\n  }\n'));
  /* Adların TEK kaynağı kenar çubuğundaki gezinme. */
  assert.match(govde, /\.nav > a\[data-screen="/, 'bölüm adı gezinmeden okunmuyor');
  assert.match(govde, /nav-alt-item\.active/, 'alt başlık adı gezinmeden okunmuyor');
  assert.match(govde, /tnPill/, 'site adı site seçicisinden okunmuyor');
  /* Referansta da kökte yol yok; sihirbazda yerini adım göstergesi alıyor. */
  assert.match(govde, /ekranAnahtari !== 'overview'/, 'Genel Bakış\'ta da yol çiziliyor: köke giden yol bilgi değil gürültü');
});

test('⚠️⚠️ BAŞLIK ROZETİ UYDURMUYOR: veri yoksa ÇİZİLMİYOR', () => {
  const f = GB.slice(GB.indexOf('function taramaRozeti()'));
  const govde = f.slice(0, f.indexOf('\n  }\n'));
  /* ⚠️ ÜÇ DURUM AYRI: `undefined` veri hiç gelmedi, `null` site hiç
     ölçülmemiş, tarih ölçülmüş. İkiye indirilirse panel açılışında
     "Henüz ölçülmedi" yanıp söner ve ölçülmüş siteye bakan kullanıcı bir an
     yanlış bilgi görür. */
  assert.match(govde, /at === undefined/, 'veri gelmemiş hâli ayrı tutulmuyor: boş rozet yanıp söner');
  assert.match(govde, /Henüz ölçülmedi/, 'hiç ölçülmemiş site için dürüst metin yok');
  assert.ok(!/Aktif|Active|Çalışıyor/.test(govde),
    'rozet "aktif" diyor; panelde öyle bir durum yok, referansın cümlesini birebir çevirmek yalan olur');
  /* Veri gerçek alandan geliyor. */
  assert.match(VERI, /_panelSonTarama = primary\.lastScanAt \|\| null/, 'rozet gerçek son tarama alanından beslenmiyor');
  assert.match(GB, /^let _panelSonTarama;$/m, 'başlangıç değeri verilmiş: undefined olmalı ki "veri gelmedi" ayırt edilsin');
});

test('⚠️ AÇIK EKRAN SATIR İÇİ STİLDEN OKUNMUYOR', () => {
  /* İlk yazım `:not([style*="display: none"])` kullanıyordu: boşluklu yazıma
     bağlı ve kapsamsız `[data-screen]` nöbetçisini haklı olarak kırdı. */
  assert.ok(!/style\*="display: none"/.test(VERI),
    'açık ekran satır içi stilden okunuyor: yazım biçimine bağlı, kırılgan');
  assert.match(GB, /_acikEkran = found \? key : 'soon'/, 'ovSwitch açık ekranı bildirmiyor');
});

test('⚠️⚠️ YOL VE BAŞLIK AYNI KUTUYA OTURUYOR', () => {
  /* Yol `.hero`nun ilk çocuğu ama yatay payı `.greet` taşıyor; aynı kuralları
     almayınca yol başlıktan 33px solda başlıyor ve kenar çubuğunun altına
     giriyordu (karede ilk harf kesikti). */
  const k = CSS.slice(CSS.indexOf('.okp .kirinti{'), CSS.indexOf('.okp .kirinti .kp{'));
  const g = CSS.slice(CSS.indexOf('.okp .greet{'), CSS.indexOf('.okp .greet h1{'));
  for (const kural of ['max-width:var(--maxw)', 'padding:0 26px']) {
    assert.ok(k.includes(kural), `kırıntı yolu ${kural} taşımıyor: başlıkla hizalanmıyor`);
    assert.ok(g.includes(kural), `ön koşul: .greet ${kural} taşımıyor, kıyas geçersiz`);
  }
  /* Eylemler başlık satırına hizalanıyor, açıklamanın hizasına değil. */
  assert.match(g, /align-items:flex-start/,
    'eylem düğmeleri başlık satırına hizalanmıyor: referansın "başlık satırının sağ ucu" kuralı bozuluyor');
});

/* ═══════════ E · MOBİL KALIPLARI ═══════════ */

test('⚠️⚠️ TELEFONDA SKOR KARTI YUKARI TAŞINIYOR (tek düğüm, iki yuva)', () => {
  /* Kart sağ kolonda, ölçü kartları solda; ikisi `.cols` ızgarasının AYRI
     çocukları, yani CSS `order` taşıyamıyor. Telefonda tek sütuna inince skor
     ölçü kartlarının çok altında kalıyordu: ekranın ilk görüntüsünde ürünün
     ana sayısı yoktu. */
  assert.match(GB, /id="skorKart"/, 'skor kartının kimliği yok: taşıyıcı onu bulamaz');
  assert.match(GB, /id="skorYuvasiMobil"/, 'telefon yuvası yok');
  assert.equal((GB.match(/id="skorKart"/g) || []).length, 1, 'skor kartı iki kez yazılmış: ikinci kopya kimlikleri ikizler');
  const f = GB.slice(GB.indexOf('const skorYeriniAyarla = function()'));
  const govde = f.slice(0, f.indexOf('\n  };'));
  assert.match(govde, /matchMedia\('\(max-width: 672px\)'\)/, 'taşıma kırılma noktası CSS ile aynı yerden okunmuyor');
  /* Geri taşırken kart kolonun BAŞINA konmalı: sağ kolonda skor en üstte. */
  assert.match(govde, /insertBefore\(kart, hedef\.firstChild\)/, 'masaüstüne dönerken kart kolonun sonuna atılıyor');
  assert.match(GB, /okpSkorYuva/, 'ekran dönüşü dinlenmiyor ya da dinleyici her çizimde yeniden bağlanıyor');
});

test('⚠️⚠️ YEŞİL KARTTA SKOR SAYISI GÖRÜNÜYOR (halkanın tamamı gizlenmiyor)', () => {
  /* ÖLÇÜLMÜŞ KUSUR (iPhone 17 simülatöründe yakalandı): ilk yazım
     `.halka{ display:none }` diyordu ama SKOR SAYISI (`.gv`) o kabın İÇİNDE.
     Kart yeşil çiziliyor, başlık ve iki dönem satırı duruyor, ürünün ana
     sayısı hiç görünmüyordu. */
  /* ⚠️ SEÇİCİ `[data-ekran="overview"]` ÖN EKİ ALDI (10-04 akşamı): renkli
     alan artık bir kart değil, Genel Bakış'ın TAM GENİŞLİK başlık bloğu, o
     yüzden bütün mobil kuralları ekran kapısının arkasında. */
  const i = CSS.indexOf('.okp[data-ekran="overview"] #skorKart .halka > svg,');
  assert.notEqual(i, -1, 'halka grafiği ayrı gizlenmiyor');
  assert.ok(!/#skorKart \.halka\{ display:none/.test(CSS),
    'halkanın tamamı gizlenmiş: skor sayısı o kabın içinde, ekranda hiç görünmez');
  /* Sayı gerçekten büyütülüyor mu. */
  assert.match(CSS, /#skorKart \.gv b\{[^}]*font-size:4\dpx/, 'skor sayısı büyütülmemiş');
});

test('⚠️⚠️ ÖLÇÜ KARTLARI TELEFONDA YATAY KAYIYOR (yandakinin kenarı görünüyor)', () => {
  const i = CSS.indexOf('.okp .screen[data-screen="overview"] .kpis{');
  assert.notEqual(i, -1, 'telefonda ölçü şeridi kuralı yok');
  const kural = CSS.slice(i, CSS.indexOf('}', i));
  assert.match(kural, /overflow-x:auto/, 'şerit kaymıyor');
  assert.match(kural, /scroll-snap-type:x/, 'kartlar hizaya oturmuyor: serbest kaydırmada etiket kırpılıyor');
  const oge = CSS.slice(CSS.indexOf('.okp .screen[data-screen="overview"] .kpis > .kpi{'));
  const ogeKural = oge.slice(0, oge.indexOf('}'));
  /* ⚠️ TAM GENİŞLİK OLSAYDI yandaki kartın kenarı görünmez ve şerit
     kaydırılabilir olduğunu söylemezdi (referans E3). */
  const m = ogeKural.match(/flex:0 0 (\d+)%/);
  assert.ok(m, 'kart genişliği sabitlenmemiş');
  assert.ok(Number(m[1]) < 95, `kart %${m[1]} genişlikte: yandakinin kenarı görünmüyor, şerit kaydırılabilirliğini söylemiyor`);
});

/* ═══════════ REFERANSTAN ÖLÇÜLEN DEĞERLER ═══════════ */

test('⚠️⚠️ KABUK ÖLÇÜLERİ REFERANS GÖRSELİNDEN GELİYOR (tahmin değil)', () => {
  /* ⚠️⚠️ 10-04 AKŞAMI GÖRSELLER DİSKE GELDİ ve ölçüler TAHMİNDEN ÖLÇÜME geçti.
     `docs/referans/panel-tasarim/gorseller/01-cuzdan-detay.png` (2000x1418)
     piksel piksel tarandı: dış zemin rengiyle pencere kenarları, renk
     sıçramalarıyla sütun kenarları, ikon sütunu taranarak nav ritmi.
     Referans penceresi 1980px geniş ve 1x (2x olsaydı nav kapsülü 17px çıkardı).

     ÖLÇÜLEN → UYGULANAN:
       üst çubuk          84  → 70 CSS x 1,2 = 84   ✓ birebir
       arama kutusu      469  → 470/1,2 CSS = 470   ✓ birebir
       nav satır aralığı  52  → 44 + 7x1,2 = 52,4   ✓ birebir
       seçili kapsül      34  → 44 (bilinçli sapma, --tap)
       kenar çubuğu      340  → 252 (oran korundu: %17,2 ↔ %16,7)

     ⚠️ Bu iddia SAYILARI kilitliyor çünkü üçü de bir ölçümün sonucu; biri
        "daha güzel duruyor" diye değiştirilirse referansla bağ kopar ve
        gerekçesi kaybolur. Değiştirmek isteyen önce görseli yeniden ölçsün. */
  const sb = CSS.slice(CSS.indexOf('.okp .sb-brand{'), CSS.indexOf('}', CSS.indexOf('.okp .sb-brand{')));
  assert.match(sb, /height:70px/, 'marka satırı yüksekliği ölçümden sapmış (84 ekran pikseli = 70 CSS)');
  const tb = CSS.slice(CSS.indexOf('.okp .topbar-inner{'), CSS.indexOf('}', CSS.indexOf('.okp .topbar-inner{')));
  assert.match(tb, /height:70px/, 'üst çubuk marka satırıyla aynı yükseklikte değil: kabuk dikişli görünür');
  const nav = CSS.slice(CSS.indexOf('.okp .sidebar .nav{'), CSS.indexOf('}', CSS.indexOf('.okp .sidebar .nav{')));
  assert.match(nav, /gap:7px/, 'nav satır aralığı ölçümden sapmış (52px ritim için 7px aralık)');
  assert.match(CSS, /\.okp button\.search\{[^}]*width:min\(calc\(470px \/ 1\.2\)/, 'arama genişliği ölçümden sapmış (469px)');
  assert.match(CSS, /--yan:calc\(252px \/ 1\.2\)/, 'kenar çubuğu genişliği değişmiş: oran %17,2 referansına göre seçildi');
});

test('⚠️ REFERANS GÖRSELLERİ DEPODA (ölçüm tekrarlanabilir olsun)', () => {
  /* Görseller iki kez macOS geçici klasöründen silindi ve ölçüler tahmine
     düştü. Artık depoda; bu iddia dosyaların kaybolmasını görünür yapıyor. */
  const dizin = path.join(KOK, 'docs/referans/panel-tasarim/gorseller');
  assert.ok(existsSync(dizin), 'referans görselleri klasörü yok: ölçüm tekrarlanamaz');
  const dosyalar = readdirSync(dizin).filter((f) => f.endsWith('.png'));
  assert.ok(dosyalar.length >= 7, `referans görseli ${dosyalar.length} tane, en az 7 bekleniyor`);
  assert.ok(dosyalar.includes('01-cuzdan-detay.png'), 'ölçümün yapıldığı görsel eksik');
});

/* ═══════════ E7 · TELEFONDA BİRİNCİL EYLEM ═══════════ */

test('⚠️⚠️ FAB VEKİL, kendi tarama çağrısı YOK', () => {
  /* İkinci bir `data-panel-action="scan"` yazılsaydı bağlayıcı İKİ düğmeye
     birden `runScan` bağlardı ve ikisi birbirinin durumunu bilmezdi: biri
     "Taranıyor…" derken öbürü hâlâ basılabilir olurdu. */
  assert.match(GB, /id="fabTara"/, 'telefon birincil eylem düğmesi yok');
  assert.ok(!/id="fabTara"[^>]*data-panel-action/.test(GB),
    'FAB kendi eylem bağına sahip: iki düğme aynı taramayı birbirinden habersiz başlatır');
  const f = GB.slice(GB.indexOf("const fab = document.getElementById('fabTara')"));
  const govde = f.slice(0, f.indexOf('\n  }\n') + 4);
  assert.match(govde, /\[data-panel-action="scan"\]/, 'vekil asıl düğmeyi bulmuyor');
  assert.match(govde, /asil\.click\(\)/, 'vekil tıklamayı iletmiyor');
  assert.ok(!/runScan/.test(govde), 'vekil kendi runScan çağrısını yapıyor');
});

test('⚠️⚠️ YUVARLAK DÜĞME ÇUBUĞUN ORTASINDA ve HER EKRANDA', () => {
  /* ⚠️⚠️ BU İDDİA 10-04'TE TERSİNE DÖNDÜ. ESKİ GERÇEK: düğme sağ köşedeydi ve
     YALNIZ Genel Bakış'ta görünüyordu, çünkü çubuk sekiz bölüm taşıyordu
     (ortaya düğme koymak ikisini örterdi) ve taramanın ilerleme şeridi o
     ekranda. YENİ GERÇEK: kullanıcı çubuğun referanstaki gibi dört öğe +
     ortada yuvarlak düğme olmasını istedi; ortadaki yer açıldı.
     ⚠️ "İLERLEME GÖRÜNMEZ" SORUNU ÇÖZÜLDÜ, YOK SAYILMADI: düğme artık önce
        Genel Bakış'a geçiyor, sonra taramayı başlatıyor. */
  assert.match(GB, /id="fabTara"/, 'yuvarlak düğme yok');
  /* Düğme çubuğun İÇİNDE: ortadaki yuvayı ancak öyle alabilir. */
  const cubuk = GB.slice(GB.indexOf('<nav class="tabbar"'), GB.indexOf('</nav>', GB.indexOf('<nav class="tabbar"')));
  assert.match(cubuk, /id="fabTara"/, 'yuvarlak düğme çubuğun içinde değil: ortadaki yuvayı alamaz');
  assert.ok(!/\.okp\[data-ekran="overview"\] \.fab\{/.test(CSS), 'düğme hâlâ ekran kapısının arkasında: çubuğun ortasında boşluk kalır');
  /* Masaüstünde yok: orada hero düğmesi görünür ve ulaşılabilir. */
  const i = CSS.indexOf('.okp .fab{ display:none; }');
  assert.notEqual(i, -1, 'düğme masaüstünde de çıkıyor');
  const f = GB.slice(GB.indexOf("const fab = document.getElementById('fabTara')"));
  const govde = f.slice(0, f.indexOf('\n  }\n') + 4);
  assert.match(govde, /if \(_acikEkran !== 'overview'\) ovSwitch\('overview'\)/,
    'düğme başka ekranda tarama başlatıp ilerlemeyi göstermiyor');
  assert.match(govde, /asil\.click\(\)/, 'vekil tıklama yok');
});


test('⚠️⚠️ EKRAN EYLEMLERİ TELEFONDA GİZLİ AMA ULAŞILABİLİR', () => {
  /* ⚠️⚠️ BU İDDİA 10-04 AKŞAMI YENİDEN YAZILDI, KOLLADIĞI ŞEY DEĞİŞMEDİ.
     ESKİ GERÇEK: eylem şeridi sarıyordu (112px), yatay kaymaya çevrilip 58px
     olmuştu ve iddia o çözümü kilitliyordu.
     YENİ GERÇEK: kullanıcı üst çubuğun tamamen kalkmasını istedi ve
     referansın mobil ekranlarında sayfa düzeyinde eylem düğmesi YOK. Şerit
     tamamen gizlendi; düğmeler avatarın çekmecesinden ulaşılabiliyor.
     ⚠️ KOLLANAN ŞEY AYNI: "ekran eylemi telefonda ULAŞILAMAZ olmasın".
        Gizlemek tek başına yetmez, çekmecenin onları OKUYOR olması şart. */
  const i = CSS.indexOf('.okp .greet-actions{ display:none; }');
  assert.notEqual(i, -1, 'eylem şeridi telefonda gizlenmiyor');
  /* Kural, ezdiği tanımdan SONRA gelmeli; 10-04'te tam bu hata yapıldı. */
  const tanim = CSS.indexOf('.okp .greet-actions{ display:flex');
  assert.notEqual(tanim, -1, 'ön koşul: temel kural bulunamadı');
  assert.ok(i > tanim, 'gizleme kuralı temel tanımdan ÖNCE: sonra gelen onu eziyor ve kural hiç çalışmıyor');
  const once = CSS.slice(0, i);
  const son2 = once.lastIndexOf('@media');
  assert.match(once.slice(son2, son2 + 40), /max-width:672px/, 'gizleme yanlış kırılma noktasında');

  /* ⚠️ ULAŞILABİLİRLİK: çekmece düğmeleri hero'dan okuyor ve tıklamayı asıl
     düğmeye iletiyor. Bu olmadan gizleme bir özelliği yok ederdi. */
  const h = GB.slice(GB.indexOf("const mbHesap = document.getElementById('mbHesap')"));
  const govde = h.slice(0, h.indexOf("\n  const mbSite"));
  assert.match(govde, /\.greet-actions \.btn/, 'çekmece ekran eylemlerini okumuyor: düğmeler telefonda ulaşılamaz kalır');
  assert.match(govde, /data-cek-is="tikla"/, 'çekmece satırı asıl düğmeye tıklamıyor');
  assert.match(govde, /Bu ekran/, 'çekmecede ekran eylemleri bölümü yok');
});


test('⚠️⚠️ E1 · DÖNEM ÇİPİ BAŞLIK SATIRINDA ve KENDİ DURUMUNU TUTMUYOR', () => {
  /* ⚠️⚠️ BU İDDİA 10-04 AKŞAMI YENİDEN YAZILDI. ESKİ GERÇEK: üç parçalı hap
     Genel Bakış hero'sunun kimlik satırına TAŞINIYORDU ve iddia o taşımayı
     kilitliyordu. YENİ GERÇEK: üst çubuk kalktı, telefon başlık satırı geldi
     ve hap yerini TEK ÇİPE bıraktı; hap 180px ve başlık satırını 79px'e
     çıkarıyordu (ölçüldü), referansın başlığında sağda tek kapsül var.
     ⚠️ KOLLANAN ŞEY AYNI: ikinci bir "hangi dönem" durumu tutulmasın. */
  assert.match(GB, /id="mbDonem"/, 'dönem çipi yok');
  assert.match(GB, /id="mbDonem" aria-haspopup="dialog" hidden/, 'çip gizli başlamıyor: dönem seçicisi olmayan ekranda boş kapsül kalır');
  assert.equal((GB.match(/id="mbDonem"/g) || []).length, 1, 'dönem çipi iki kez yazılmış');
  const f = GB.slice(GB.indexOf('const mbDonemYaz = function()'));
  const govde = f.slice(0, f.indexOf('\n  };'));
  /* Metin açık ekranın KENDİ hap düğmesinden okunuyor. */
  assert.match(govde, /querySelector\('button\.on'\)/, 'çip aktif dönemi ekranın kendi seçicisinden okumuyor');
  assert.match(govde, /mbDonem\.hidden = !aktif/, 'dönem seçicisi olmayan ekranda çip gizlenmiyor');
  /* Seçim de o düğmeye tıklayarak yapılıyor: mantık tek yerde. */
  const c = GB.slice(GB.indexOf("mbDonem.addEventListener('click'"));
  assert.match(c.slice(0, 1200), /data-cek-is="tikla"/, 'çekmece seçimi asıl düğmeye iletmiyor');
  /* Ekran değişince çip yeniden yazılıyor. */
  assert.match(GB, /window\.mbDonemYaz\(\);/, 'ekran değişince çip tazelenmiyor: önceki ekranın dönemi kalır');
});


test('⚠️⚠️ E5-ek · KIYAS SATIRI SERİDEN, HESAPLAMADAN DEĞİL', () => {
  /* Rozet DEĞİŞİMİ söylüyor, kıyas satırı NEYE GÖRE değiştiğini. */
  assert.match(GB, /id="actKiyas"/, 'kıyas satırı yok');
  assert.match(GB, /id="actKiyas" hidden/, 'kıyas satırı gizli başlamıyor: veri gelmeden boş satır durur');
  assert.match(CSS, /\.okp \.chart-kiyas\[hidden\]\{ display:none/, '[hidden] karşılığı yok: satır gizliyken de çizilir');
  /* ⚠️ YAZICI TAŞINDI (10-05): kıyas satırını artık `grafikSecimiYaz` yazıyor,
     çünkü grafikte bir nokta seçilince satır o haftaya göre yeniden kuruluyor.
     İddia aynı, baktığı yer değişti; eski pencereye bakmaya devam etseydi
     nöbetçi kendi kendine boşa düşerdi. */
  const b = VERI.slice(VERI.indexOf('function grafikSecimiYaz('));
  const govde = b.slice(0, b.indexOf('\n}\n') + 3);
  /* ⚠️ Sayı serinin KENDİ değeri; "şimdiki eksi fark" diye hesaplanırsa seri
     bir gün yuvarlanınca sessizce kayar. */
  assert.match(govde, /Math\.round\(g\.seri\[0\]\.deger\)/, 'kıyas değeri seriden okunmuyor');
  assert.ok(!/deger\s*-\s*dv/.test(govde), 'kıyas değeri farktan türetiliyor');
  /* Aradaki ARALIK sayısı, nokta sayısı değil: seçili indeks zaten aralık. */
  assert.match(govde, /const aralik = i;/, 'hafta sayısı seçili indeksten alınmıyor');
  assert.match(govde, /aralik < 1/,
    'ilk nokta seçiliyken kıyas gizlenmiyor: "0 hafta önce" bilgi taşımaz');
  /* Trend yokken kıyas da gizleniyor. */
  assert.match(VERI, /const kiyas0=byId\('actKiyas'\); if\(kiyas0\) kiyas0\.hidden=true;/,
    'trend yokken kıyas satırı açık kalıyor');
});

test('⚠️⚠️ PAY YÜZEYLERİ DONUT DEĞİL, ÇUBUK KALIYOR (veriye yalan söylememek)', () => {
  /* Referansın donutu BİLEŞİM gösteriyor ve toplamı %100. Bizim pay
     yüzeylerimizde her satır 0-100 arası BAĞIMSIZ bir skor; toplamları 100
     etmiyor. Donut çizmek "bunlar bir bütünün parçaları" demek olurdu. */
  for (const kap of ['visMotorSov', 'compSov', 'sovBody']) {
    assert.ok(GB.includes(`id="${kap}"`), `pay yüzeyi kaybolmuş: ${kap}`);
  }
  assert.match(GB, /<div class="sov" id="visMotorSov"><\/div>/, 'motor payı kabı değişmiş');
  /* ⚠️ İDDİA MARKUP'A DEĞİL ÇİZİCİYE BAKIYOR: kaplar boş, satırları
     `bindVisibility` basıyor. İlk yazımda `donut` kelimesi tüm dosyada
     aranıyordu ve skor halkasının YORUMUNA takılıp yanlış kırmıştı. */
  /* ⚠️ ÇİZİM 10-04'TE TEK YAZICIYA TAŞINDI (`sovSatiriHtml`): dört yüzeyde
     kopyalanan dize ortaklaştırıldı. İddia artık o yazıcıya bakıyor;
     `bindVisibility` içindeki eski pencereye bakmaya devam etseydi
     çubuk silinse bile yeşil kalırdı. */
  const yaz = VERI.slice(VERI.indexOf('function sovSatiriHtml('));
  const govde = yaz.slice(0, yaz.indexOf('\n}\n') + 3);
  assert.match(govde, /width:/, 'pay satırı çubuk genişliği basmıyor');
  assert.match(govde, /class="sovbar/, 'pay satırı çubuğu çizmiyor');
  assert.ok(!/stroke-dasharray|<circle/.test(govde),
    'pay yüzeyine halka çizimi eklenmiş: toplamları 100 etmeyen skorlar bileşim gibi gösterilir');
  /* Üç yüzey de aynı yazıcıdan geçiyor mu? Biri eski dizeye dönerse
     telefonda o yüzey eski düzende kalır ve kimse görmez. */
  for (const kap of ["#visMotorSov", "#compSov", "sovBody"]) {
    const i = VERI.indexOf(kap);
    assert.notEqual(i, -1, `pay yüzeyi kaybolmuş: ${kap}`);
  }
  assert.equal((VERI.match(/class="sovrow/g) || []).length, 1,
    'pay satırı dizesi yine kopyalanmış: biri eski düzende kalır');
});

/* ═══════════ E3-ek · ONAY ŞERİDİ ═══════════ */

test('⚠️⚠️ ONAY ŞERİDİ VERİSİNİ TASLAK BAĞLAYICISINDAN ALIYOR (ikinci istek yok)', () => {
  assert.match(GB, /id="ovOnaySerit"/, 'onay şeridi kabı yok');
  assert.match(GB, /id="ovOnaySerit" hidden/, 'şerit gizli başlamıyor: bekleyen yokken boş kutu durur');
  assert.match(CSS, /\.okp \.onay-serit\[hidden\]\{ display:none/, '[hidden] karşılığı yok: şerit gizliyken de çizilir');
  const b = VERI.slice(VERI.indexOf("const serit = root.querySelector('#ovOnaySerit')"));
  const govde = b.slice(0, b.indexOf('\n    }\n') + 6);
  assert.ok(!/api\(/.test(govde), 'şerit kendi isteğini atıyor: aynı veriyi iki kez getirir');
  /* En ESKİ bekleyen: kuyruğun başındaki iş en uzun bekleyendir. */
  assert.match(govde, /sort\(function\(a,b\)\{[\s\S]{0,120}createdAt/, 'şerit en eski bekleyeni seçmiyor');
  assert.match(govde, /status === 'DRAFT'/, 'şerit yalnız onay bekleyenleri saymıyor');
});

test('⚠️⚠️ ŞERİDİN ONAY DÜĞMESİ KENDİ ÇAĞRISINI YAPMIYOR', () => {
  /* Onay mantığı tek yerde: düğme `data-taslak-onayla` taşıyor ve aşağıdaki
     bağlayıcı onu da yakalıyor. */
  const b = VERI.slice(VERI.indexOf("const serit = root.querySelector('#ovOnaySerit')"));
  const govde = b.slice(0, b.indexOf('\n    }\n') + 6);
  assert.match(govde, /data-taslak-onayla="/, 'şeridin düğmesi onay sözleşmesini taşımıyor');
  assert.ok(!/content-drafts/.test(govde), 'şerit kendi onay çağrısını yapıyor: mantık iki yere bölünür');
  /* ⚠️⚠️ BAĞLAYICI KÖKTEN ARIYOR: kap içinden aramak şeridin düğmesini bağsız
     bırakırdı, yani tıklanabilir ama hiçbir şey yapmayan bir düğme kalırdı. */
  assert.match(VERI, /root\.querySelectorAll\('\[data-taslak-onayla\]'\)/,
    'onay bağlayıcısı kap içinden arıyor: şeridin düğmesi ölü kalır');
});

test('⚠️⚠️ REDDETME DÜĞMESİ YOK ve bu BİLİNÇLİ (uç yazılmadı)', () => {
  /* Taslağı reddeden bir uç YOK: `ARCHIVED` durumunu yalnız yeni bir üretim
     turu içeriden yazıyor. Kırmızı bir ✕ koymak ölü bir düğme olurdu ya da
     sunucuya yeni uç yazmayı gerektirirdi; ikincisi bir ürün kararı. */
  const b = VERI.slice(VERI.indexOf("const serit = root.querySelector('#ovOnaySerit')"));
  const govde = b.slice(0, b.indexOf('\n    }\n') + 6);
  assert.ok(!/reddet|reject|ARCHIVED/i.test(govde),
    'şeride reddetme düğmesi eklenmiş: panelden çağrılabilen bir reddetme ucu yok, düğme ölü kalır');
  const rotalar = readFileSync(path.join(KOK, 'routes/insights.js'), 'utf8');
  assert.ok(!/content-drafts\/:draftId\/(reject|archive)/.test(rotalar),
    'reddetme ucu eklenmiş: şeride düğmesi de eklenmeli, bu iddia güncellensin');
});

test('⚠️ İKİ YUVARLAK DÜĞME RENKLE AYRILIYOR', () => {
  /* Karede ölçüldü: ikisi de koyu daireyken telefonda yan yana düşüyor ve
     hangisinin ne yaptığı okunmuyordu. Referansta da bu ikisi var
     (bildirim şeridinin onayı + alt çubuğun yuvarlak düğmesi) ve renkle
     ayrılıyor. */
  const i = CSS.indexOf('.okp .onay-serit .os-ok{');
  const kural = CSS.slice(i, CSS.indexOf('}', i));
  assert.match(kural, /background:var\(--accent\)/, 'şeridin onay düğmesi vurgu renginde değil');
  const j = CSS.indexOf('.okp .fab{\n      position:relative');
  assert.notEqual(j, -1, 'yuvarlak düğme kuralı bulunamadı');
  const fabKural = CSS.slice(j, CSS.indexOf('}', j));
  assert.match(fabKural, /background:var\(--ink-btn\)/, 'yuvarlak düğme koyu değil: ikisi aynı renge düşer');
});


/* ═══════════ MOBİL BAŞLIK BLOĞU (kullanıcı: "mobil hiç benzemiyor") ═══════ */

test('⚠️⚠️ RENKLİ ALAN KART DEĞİL, SAYFANIN BAŞI', () => {
  /* ÖLÇÜLMÜŞ KUSUR: E2 "renkli KART" diye okunup skor kartı yeşile
     boyanmıştı; sonuç, beyaz bir üst çubuğun altında, gri zeminde, iki yanı
     paylı bir yeşil kutuydu. Referansta renkli alan ekranın en üstünden
     başlıyor, iki yanda pay yok ve kart şeridi onun üstüne biniyor. */
  const i = CSS.indexOf('.okp[data-ekran="overview"] .topbar{');
  assert.notEqual(i, -1, 'üst çubuk renkli bloğun parçası değil: tepede dikiş kalır');
  const tb = CSS.slice(i, CSS.indexOf('}', i));
  assert.match(tb, /background:var\(--accent\)/, 'üst çubuk blokla aynı rengi almıyor');
  assert.match(tb, /border-bottom:0/, 'üst çubuğun alt çizgisi duruyor: blok ikiye bölünmüş görünür');
  /* Hero de aynı düz renk; gradyan iki elemanda ayrı hesaplanıp ortada
     basamak yapardı. */
  const j = CSS.indexOf('.okp[data-ekran="overview"] .hero{');
  const hero = CSS.slice(j, CSS.indexOf('}', j));
  assert.match(hero, /background:var\(--accent\)/, 'hero renkli blok değil');
  assert.ok(!/gradient/.test(hero), 'hero gradyanlı: üst çubukla arasında basamak oluşur');
  /* Skor kartı blok içinde kart olmaktan çıkıyor. */
  const k = CSS.indexOf('.okp[data-ekran="overview"] #skorKart{');
  const sk = CSS.slice(k, CSS.indexOf('}', k));
  assert.match(sk, /background:transparent/, 'skor hâlâ kart: blok içinde kart içinde kart olur');
  assert.match(sk, /border:0/, 'skor kartının çerçevesi duruyor');
  /* Sonraki blok renkli alanın alt kenarına biniyor (referans E3). */
  assert.match(CSS, /\.okp\[data-ekran="overview"\] main\{ margin-top:calc\(-\d+px \/ 1\.2\)/,
    'sonraki blok renkli alana binmiyor: referansta kartlar sınırın üstünde duruyor');
});

test('⚠️⚠️ BÜYÜK SAYI KİMLİK SATIRININ HEMEN ALTINDA', () => {
  /* Referansın sırası: kimlik satırı → BÜYÜK SAYI → gerisi. İlk yazımda yuva
     `.greet`in dışındaydı ve sıra kimlik → alt yazı → düğmeler → sayı
     oluyordu. */
  const g = GB.slice(GB.indexOf('<div class="greet">'), GB.indexOf('</section>', GB.indexOf('<div class="greet">')));
  const yuva = g.indexOf('id="skorYuvasiMobil"');
  const eylem = g.indexOf('class="greet-actions"');
  const kimlik = g.indexOf('class="hero-kimlik"');
  assert.ok(yuva !== -1, 'skor yuvası hero başlığının içinde değil');
  assert.ok(kimlik !== -1 && kimlik < yuva, 'skor yuvası kimlik satırından önce');
  assert.ok(eylem !== -1 && yuva < eylem, 'skor yuvası eylem şeridinden sonra: büyük sayı düğmelerin altına düşer');
});

test('⚠️ RENKLİ BLOK YALNIZ GENEL BAKIŞ\'TA', () => {
  /* Diğer ekranların hero\'sunda büyük bir sayı yok; renkli blok orada boş bir
     renk alanı olurdu. */
  const kurallar = CSS.match(/\.okp\[data-ekran="overview"\] \.(topbar|hero)\{/g) || [];
  assert.ok(kurallar.length >= 2, 'renkli blok kuralları ekran kapısı taşımıyor');
  assert.ok(!/\.okp \.hero\{[^}]*background:var\(--accent\)/.test(CSS),
    'hero kapısız boyanmış: bütün ekranların başlığı yeşil olur');
});
