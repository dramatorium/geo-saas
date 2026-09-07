/**
 * OTONOM ŞERİT: dört ekran üst menüde TEK giriş, geçiş ekran içinden.
 *
 * ⚠️⚠️ BU DOSYANIN EN ÖNEMLİ TESTİ ENJEKSİYON SEÇİCİSİ. Şerit eklenince
 *    Komuta ekranının içinde `data-screen="dagitim"` taşıyan bir BAĞLANTI
 *    doğdu; ekran enjeksiyon kontrolü çıplak `[data-screen="dagitim"]` ile
 *    bakıyordu ve o bağlantıyı EKRAN sanıp Dağıtım, Strateji ve Sohbet
 *    ekranlarını hiç enjekte etmedi. Üçü de "Ekran bulunamadı" verdi.
 *    Canlı panelde görülerek yakalandı; kaynağa bakmakla görünmüyordu.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const oku = (p) => readFileSync(path.join(process.cwd(), p), 'utf8');
const GENEL = oku('panel/05-genel-bakis.js');
const DORTLU = ['komuta', 'strateji', 'dagitim', 'sohbet'];

test('⚠️⚠️ ekran ENJEKSİYON kontrolü `.screen[data-screen=...]` kullanıyor', () => {
  for (const ad of DORTLU) {
    assert.match(GENEL, new RegExp(`_kscr\\.querySelector\\('\\.screen\\[data-screen="${ad}"\\]'\\)`),
      `${ad} kontrolü çıplak seçici kullanıyor: şeritteki bağlantıyı ekran sanıp enjeksiyonu atlar`);
  }
  assert.ok(!/_kscr\.querySelector\('\[data-screen=/.test(GENEL),
    'çıplak seçici geri gelmiş');
});

test('⚠️⚠️ üst menüde dörtlüden HİÇBİRİ yok (yayından kaldırıldı)', () => {
  /* ⚠️⚠️ KURAL TERSİNE DÖNDÜ (2026-09-07, kullanıcı kararı: "bunlar daha hazır
     değil"). Komuta girişi ÜÇ nav yüzeyinden de kaldırıldı. Ölçülen gerekçe:
     Strateji hafızasını üründe HİÇBİR ŞEY okumuyor (içerik üretimi, onay üreten
     ajanlar ve dışa açılan besleme okumuyor), Dağıtım hiçbir yere yayın
     yapmıyor. Yani üçü de çalışıyor görünüp işe yaramıyordu.
     KORUNAN DEĞER: ekranlar ve şerit zinciri SİLİNMEDİ. Hazır olduklarında geri
     açılacak şey üç bağlantı; bu test o zincirin bozulmadığını kilitliyor,
     yani "kaldırdık" ile "çürüttük" karışmıyor. */
  const nav = GENEL.slice(GENEL.indexOf('<nav class="nav">'), GENEL.indexOf('</nav>'))
    .replace(/<!--[\s\S]*?-->/g, '');
  const bulunan = DORTLU.filter((ad) => nav.includes(`data-screen="${ad}"`));
  assert.deepEqual(bulunan, [],
    `menüde ${bulunan.length} giriş var; dördü de yayından kaldırılmıştı`);
});

test('⚠️ çekmece ve alt çubuk da tek girişe indi', () => {
  /* YORUMLAR ELENİYOR: enjeksiyon seçicisini anlatan açıklama yorumumun içinde
     `data-screen="dagitim"` geçiyor ve sayım onu da sayıp ürün doğruyken
     kırmızı verdi. Bu depoda tekrar eden test zayıflığı. */
  const kodsuz = GENEL.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
  for (const ad of ['strateji', 'dagitim', 'sohbet']) {
    const n = (kodsuz.match(new RegExp(`data-screen="${ad}"`, 'g')) || []).length;
    assert.equal(n, 1, `${ad} gezinmede hâlâ görünüyor (yalnız enjeksiyon kontrolü kalmalı)`);
  }
});

test('⚠️⚠️ alt ekranda üst menüde EBEVEYN aktif kalıyor', () => {
  /* Eşleme olmazsa Strateji'deyken hiçbir sekme yanmaz ve şerit "neredesin"
     sorusunu cevapsız bırakır. */
  assert.match(GENEL, /const ustEkran = \{ strateji: 'komuta', dagitim: 'komuta', sohbet: 'komuta' \}/);
  assert.match(GENEL, /const navKey = ustEkran\[key\] \|\| key/);
  const aktifSayaci = (GENEL.match(/data-screen'\)===navKey/g) || []).length;
  assert.equal(aktifSayaci, 3, 'üç gezinme yüzeyinin (menü, çekmece, alt çubuk) üçü de eşlemeyi kullanmalı');
});

test('⚠️ DÖRT ekranın dördünde de şerit var', () => {
  const dosya = {
    komuta: 'panel/08b-komuta.js', strateji: 'panel/08c-strateji.js',
    dagitim: 'panel/08e-dagitim.js', sohbet: 'panel/08g-sohbet.js',
  };
  for (const [ad, p] of Object.entries(dosya)) {
    assert.match(oku(p), new RegExp(`otonomSeridi\\('${ad}'\\)`),
      `${ad} ekranında şerit yok: o ekrana girildiğinde diğer üçüne geçiş kalmıyor`);
  }
});

test('şerit dört bölümü de listeliyor ve aktif olanı işaretliyor', () => {
  /* Şerit ÇEKİRDEKTE (panel/00-cekirdek.js), Komuta ekranında değil: dört
     ekranın ortak bileşeni bir kardeş ekranın dosyasında yaşarsa bağımlılık
     yönü ters olur (08c, 08b'ye bağlanır). */
  const k = oku('panel/00-cekirdek.js');
  const bas = k.indexOf('function otonomSeridi');
  const fn = k.slice(bas, k.indexOf('\nfunction ', bas + 10));
  for (const ad of DORTLU) assert.ok(fn.includes(`'${ad}'`), `şeritte ${ad} yok`);
  assert.match(fn, /seciliMi \? ' active' : ''/, 'aktif bölüm işaretlenmiyor');
  assert.match(fn, /aria-current="page"/, 'ekran okuyucuya aktif bölüm söylenmiyor');
});

test('⚠️ şerit için YENİ tıklama dinleyicisi kurulmuyor (var olan delege yeter)', () => {
  const k = oku('panel/00-cekirdek.js');
  const bas = k.indexOf('function otonomSeridi');
  const fn = k.slice(bas, k.indexOf('\nfunction ', bas + 10));
  assert.ok(!/addEventListener|onclick/.test(fn),
    'ikinci bir dinleyici aynı tıklamayı iki kez işletir');
  assert.match(fn, /data-screen="/, 'delege dinleyicinin okuduğu öznitelik yok');
});


test('⚠️ şerit ÇEKİRDEKTE tanımlı, kardeş bir ekranın dosyasında değil', () => {
  /* Dört ekran da onu çağırıyor; Komuta dosyasında kalsaydı 08c/08e/08g
     kardeşlerine bağımlı olurdu ve yalıtılmış testlerde her seferinde
     sahtelemek gerekirdi. */
  assert.match(oku('panel/00-cekirdek.js'), /function otonomSeridi\(/);
  assert.ok(!/function otonomSeridi\(/.test(oku('panel/08b-komuta.js')),
    'şerit hâlâ Komuta dosyasında: bağımlılık yönü ters');
});

/* ══════════════ onay satırı: kompakt düzen ══════════════ */

test('⚠️⚠️ düğmeler BAŞLIĞIN YANINDA, kendi satırında değil', () => {
  /* Ölçüldü (canlı panel, 1280px): üç onay 577 pikselden 266 piksele indi.
     Eski düzende düğmeler kendi satırındaydı ve her onaya ~50 piksel ekliyordu. */
  const k = oku('panel/08b-komuta.js');
  const fn = k.slice(k.indexOf('function komutaOnayKarti'), k.indexOf('function komutaCiz'));
  assert.match(fn, /onay-dugmeler/, 'düğme kabı yok');
  assert.match(fn, /btn-kck/, 'liste içi kompakt düğme sınıfı kullanılmıyor');
  const css = oku('public/app.html');
  assert.match(css, /\.okp \.onay-satir\{[^}]*display:flex/,
    'satır yatay düzende değil: düğmeler yine alta iner');
});

test('⚠️ geçerlilik TAM TARİH değil KALAN SÜRE', () => {
  /* "13.09.2026 22:35" üç satırda birebir aynı görünüyordu ve karara giren
     bilgi tam an değil, acele etmeli miyim. */
  const k = oku('panel/08b-komuta.js');
  const fn = k.slice(k.indexOf('function komutaOnayKarti'), k.indexOf('function komutaCiz'));
  assert.match(fn, /komutaKalanGun\(o\.sonKullanma\)/, 'kalan süre hesaplanmıyor');
  assert.ok(!/komutaTarih\(o\.sonKullanma\)/.test(fn), 'tam tarih geri gelmiş');
});

test('⚠️⚠️ AŞIRI SIKIŞTIRMA YOK: risk notu hâlâ kendi satırında ve amber', () => {
  /* Onay kararının asıl girdisi risk notu. Meta satırının içine gömüp
     kısaltmak, kullanıcının okumadan onaylamasını kolaylaştırırdı. */
  const k = oku('panel/08b-komuta.js');
  const fn = k.slice(k.indexOf('function komutaOnayKarti'), k.indexOf('function komutaCiz'));
  assert.match(fn, /onay-risk/, 'risk notu ayrı satırdan çıkarılmış');
  assert.ok(!/meta\.push\([^)]*riskNotu/.test(fn), 'risk notu meta satırına gömülmüş');
  const css = oku('public/app.html');
  assert.match(css, /\.okp \.onay-risk\{[^}]*var\(--warn\)/, 'risk notu artık amber değil');
});

test('⚠️ karara giren diğer bilgiler de duruyor', () => {
  const k = oku('panel/08b-komuta.js');
  const fn = k.slice(k.indexOf('function komutaOnayKarti'), k.indexOf('function komutaCiz'));
  for (const alan of ['o.ozet', 'o.gerekce', 'o.planlananAn', 'o.sonKullanma']) {
    assert.ok(fn.includes(alan), `${alan} kompaktlaştırma sırasında düşürülmüş`);
  }
  assert.match(fn, /data-komuta-onayla/, 'onayla düğmesi kaybolmuş');
  assert.match(fn, /data-komuta-reddet/, 'reddet düğmesi kaybolmuş');
});

test('⚠️ telefonda satır dikey yığılıyor (düğmeler taşmıyor)', () => {
  const css = oku('public/app.html');
  assert.match(css, /@media \(max-width:640px\)\{[\s\S]{0,220}\.okp \.onay-satir\{ flex-direction:column/,
    'dar ekranda satır dikeye geçmiyor: başlık ve düğmeler sıkışır');
});

test('komutaKalanGun: eşikleri makul ve süresi dolanı söylüyor', () => {
  const k = oku('panel/00-cekirdek.js') + oku('panel/08b-komuta.js');
  const bas = k.indexOf('function komutaKalanGun');
  // eslint-disable-next-line no-new-func
  const fn = new Function(`${k.slice(bas, k.indexOf('\nfunction ', bas + 10))}; return komutaKalanGun;`)();
  /* ⚠️⚠️ ARTIK TAM CÜMLE BEKLENİYOR ve bu testin eski hâli hatayı GÖREMEZDİ.
     Fonksiyon parça döndürüyordu ('5 saat') ve `komutaOnayKarti` sonuna
     ' geçerli' ekliyordu; süresi dolmuş bir onayda ekranda
     "süresi doldu geçerli" yazıyordu. Nöbetçi parçayı yalıtılmış olarak
     ölçtüğü için doğru görünüyordu: eksik olan, çağıranın ne eklediğiydi.
     Cümleyi kuran taraf artık tek ve iddia da tam cümlenin üstünde. */
  const ileri = (ms) => new Date(Date.now() + ms).toISOString();
  assert.equal(fn(ileri(-1000)), 'süresi doldu');
  assert.equal(fn(ileri(30 * 60 * 1000)), 'bir saatten az geçerli');
  assert.equal(fn(ileri(5 * 3600 * 1000)), '5 saat geçerli');
  assert.equal(fn(ileri(7 * 24 * 3600 * 1000)), '7 gün geçerli');
  assert.equal(fn(null), '');
});

/* ══════════════ yoğun ekran ══════════════ */

test('⚠️⚠️ yoğunluk DÖRT EKRANA KAPSANDI, genel kart kuralı değişmedi', () => {
  /* `.okp .card` panelin BÜTÜN ekranlarında geçerli; tek satır değiştirmek
     yirmi ekranı birden etkilerdi. Ölçüm bu dört liste ekranı içindi. */
  const css = oku('public/app.html');
  assert.match(css, /\.okp \.card\{[^}]*padding:20px/,
    'genel kart dolgusu değişmiş: değişiklik dört ekrana kapsanmalıydı');
  assert.match(css, /\.okp \.yogun \.card\{[^}]*padding:14px 16px/);
  /* Aralık artık `.screen-body`nin KENDİ flex gap'inden; `margin-top` ile ikisi
     toplanıyordu (20+12=32). Tek mekanizma. */
  assert.match(css, /\.okp \.yogun \.screen-body\{[^}]*gap:12px/);
  assert.ok(!/\.okp \.yogun \.card \+ \.card\{[^}]*margin-top:1[0-9]px/.test(css),
    'hem gap hem margin var: aralık iki kez sayılır');
});

test('⚠️ dört ekranın dördü de `yogun` sınıfını taşıyor', () => {
  const dosya = {
    komuta: 'panel/08b-komuta.js', strateji: 'panel/08c-strateji.js',
    dagitim: 'panel/08e-dagitim.js', sohbet: 'panel/08g-sohbet.js',
  };
  for (const [ad, p] of Object.entries(dosya)) {
    assert.match(oku(p), new RegExp(`class="screen yogun" data-screen="${ad}"`),
      `${ad} yoğun kipte değil: kardeşlerinden farklı sıkılıkta görünür`);
  }
});

test('⚠️⚠️ BAŞLIK KALDIRILMADI, küçültüldü', () => {
  /* Ekranın adı ve alt başlığı "neredeyim" sorusunun cevabı; derin bağlantıyla
     gelen kullanıcıyı bağlamsız bırakmamak için duruyor. */
  const css = oku('public/app.html');
  assert.match(css, /\.okp \.yogun \.hero\{[^}]*padding:14px 0 10px/);
  assert.match(css, /\.okp \.yogun \.hero h1\{[^}]*font-size:22px/);
  assert.ok(!/\.okp \.yogun \.hero\{[^}]*display:none/.test(css),
    'başlık gizlenmiş: ekran adı kaybolur');
  for (const p of ['panel/08b-komuta.js', 'panel/08c-strateji.js']) {
    assert.match(oku(p), /<h1>/, 'ekran başlığı markup"tan silinmiş');
    assert.match(oku(p), /class="sub"/, 'alt başlık silinmiş');
  }
});

test('⚠️ özgüllük ve sıra doğru: yoğun kural genel kuraldan SONRA', () => {
  /* `.okp .yogun .card` (0,3,0) > `.okp .card` (0,2,0); ayrıca blok sonra
     yazılı. Bu dosyada aynı sınıf bir kez sessizce ezilmişti. */
  const css = oku('public/app.html');
  assert.ok(css.indexOf('.okp .yogun .card{') > css.indexOf('.okp .card{'),
    'yoğun blok genel kuraldan önce: sessizce ezilir');
});


test('⚠️⚠️ kartlar panelin STANDART kabında (iki yandan boşluk)', () => {
  /* Dört ekran `.screen-body`yi kullanmıyordu; kartlar pencerenin tamamını
     kaplayıp iki yandan kenara dayanıyordu. Ölçüldü (1280px): sol 0 / sağ 0
     iken sol 31 / sağ 31 oldu, panelin geri kalanıyla aynı. */
  const dosya = ['08b-komuta.js', '08c-strateji.js', '08e-dagitim.js', '08g-sohbet.js'];
  for (const f of dosya) {
    const s = oku('panel/' + f);
    assert.match(s, /<div class="screen-body">/,
      f + ' standart kabı kullanmıyor: kartlar kenara dayanır');
  }
  const css = oku('public/app.html');
  assert.match(css, /\.okp \.screen-body\{[^}]*max-width:var\(--maxw\)/);
  assert.match(css, /\.okp \.screen-body\{[^}]*padding:0 26px/);
});

test('⚠️⚠️ ŞABLONLARDA TERS TIRNAK YOK (dize orada kapanır)', () => {
  /* Ekran şablonları template literal. Yoruma ters tırnak koyunca dize orada
     kapandı ve kalan metin KOD olarak okundu; dört ekran da hiç yüklenmedi
     (ReferenceError: body is not defined). Dosyaların kendi uyarısı bunu
     söylüyordu ve yine de yapıldı, o yüzden nöbetçiye bağlandı. */
  const hedef = { komuta: '08b-komuta.js', strateji: '08c-strateji.js',
    dagitim: '08e-dagitim.js', sohbet: '08g-sohbet.js' };
  for (const [ad, f] of Object.entries(hedef)) {
    const s = oku('panel/' + f);
    const bas = s.indexOf('return `<section class="screen yogun" data-screen="' + ad + '"');
    assert.ok(bas > 0, ad + ' şablonu bulunamadı');
    const son = s.indexOf('</section>`;', bas);
    const govde = s.slice(bas + 'return `'.length, son);
    assert.equal(govde.split('`').length - 1, 0,
      ad + ' şablonunda ters tırnak var: dize orada kapanır ve ekran yüklenmez');
  }
});

test('⚠️ bildirim kartları DOĞRU kapta arıyor (bir seviye içeride)', () => {
  /* Kartlar `.screen-body` içine alınınca ekranın doğrudan çocuğu olmaktan
     çıktılar; `:scope > .card` hiçbir kart bulmuyordu ve bildirim görünürken
     kartlar da altta duruyordu. */
  const k = oku('panel/08b-komuta.js');
  const bas = k.indexOf('function komutaTekBildirim');
  const fn = k.slice(bas, k.indexOf('\nfunction ', bas + 10));
  assert.match(fn, /querySelector\('\.screen-body'\)/, 'kap seçicisi güncellenmemiş');
});

test('⚠️⚠️ ŞERİDİN AKTİF SEKMESİ GÖRÜNTÜYE GETİRİLİYOR (telefon)', () => {
  /* 390px'te ölçüldü: şerit içeriği 401px, görünen 271px. Kaydırma hiç
     yapılmadığı için Sohbet'te aktif sekme 365-477 aralığında, yani ekranın
     TAMAMEN DIŞINDA kalıyordu; Dağıtım'da yarısı kesiliyordu. Kullanıcı
     telefonda hangi bölümde olduğunu göremiyordu.
     ⚠️ Aynı yardımcı üst şerit ve alt çubuk için de kullanılıyor; ikinci bir
        kaydırma mantığı yazılmamalı. */
  const gb = oku('panel/05-genel-bakis.js');
  assert.match(gb, /\.oto-serit \.oto-sekme\.active/,
    'şeridin aktif sekmesi hiç aranmıyor');
  assert.match(gb, /tabbarAktifiGoster\(otoAktif, '\.oto-serit'\)/,
    'aktif sekme görüntüye getirilmiyor: telefonda ekranın dışında kalır');
  /* Kaydırıcı KENDİ mantığını yazmamalı: tek yazıcı. */
  const kod = gb.replace(/\/\*[\s\S]*?\*\//g, '');
  const kaydirici = (kod.match(/scrollTo\(\{ left:/g) || []).length;
  assert.equal(kaydirici, 1, `${kaydirici} ayrı kaydırma mantığı var; tek yardımcı olmalı`);
});

test('⚠️ şerit dar ekranda kaydırılabilir ve sayfayı taşırmıyor', () => {
  const css = oku('public/app.html');
  assert.match(css, /\.okp \.oto-serit\{[^}]*overflow-x:auto/,
    'şerit kaydırılamıyor: dört sekme dar ekrana sığmaz ve sayfayı taşırır');
  assert.match(css, /\.okp \.oto-sekme\{[^}]*white-space:nowrap/,
    'sekme metni sarılıyor: şerit yüksekliği bozulur');
});
