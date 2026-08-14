/**
 * PANELDE ÖLÜ KONTROL KALMASIN — nöbetçi.
 *
 * 2026-08-14'te panelin tamamı taranınca çıkan sınıf şuydu: ekran bir eylemi
 * VAAT EDİYOR (düğme, kutucuk, alt başlık) ama arkasında bağlama yok. Uçların
 * çoğu HAZIRDI; eksik olan yalnız istemci tarafıydı. En pahalı dördü:
 *
 *   1. "Aboneliği Onayla" hiçbir koşulda checkout açmıyordu (gelir kaybı):
 *      `startCheckout` `#billingProfileForm` arıyor, o form yalnız kayıt
 *      sihirbazında vardı. Kotası dolan kullanıcıya sunucu "planınızı
 *      yükseltin" diyor ve yükseltecek yer yoktu.
 *   2. Aksiyon kutucukları `cursor:pointer` ile tıklanabilir görünüyor ama
 *      hiçbir dinleyicileri yoktu → ilerleme çubuğu sonsuza kadar 0.
 *   3. İçerik taslakları onaylanamıyor/yayınlanamıyordu; kartın alt başlığı
 *      "Üret → onayla → WordPress'e yayınla" diyordu.
 *   4. `/auth/me` düşerse Profil + Ayarlar SESSİZCE ölüyordu (~25 ölü kontrol,
 *      hiçbir yerde sebep yok).
 *
 * ⚠️⚠️ TARAMA YORUMSUZ METİN ÜZERİNDE. Bu dosyadaki iddiaların hepsini
 *    açıklayan yorumlar `public/app.js` içinde de var; yorumlar taranırsa
 *    nöbetçi kendi açıklamasına takılır ve mutasyon testinde YEŞİL kalır
 *    (yani hiçbir şey korumaz). Önce JS yorumları, sonra HTML yorumları
 *    düşülüyor.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(fileURLToPath(new URL('../package.json', import.meta.url)));
const APP_JS = readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
const APP_HTML = readFileSync(path.join(ROOT, 'public', 'app.html'), 'utf8');
const ODEME_JS = readFileSync(path.join(ROOT, 'public', 'odeme.js'), 'utf8');
/** Sunucu tarafı sözleşme kaynağı: istemci deseni bununla karşılaştırılıyor. */
const BILLING_PROFILE_JS = readFileSync(path.join(ROOT, 'services', 'payments', 'billingProfile.js'), 'utf8');

/** Yorumsuz kod: JS blok/satır yorumları + HTML yorumları düşülür. */
const KOD = APP_JS
  .replace(/\/\*[\s\S]*?\*\//g, '')
  .replace(/^\s*\/\/.*$/gm, '')
  .replace(/<!--[\s\S]*?-->/g, '');
const ODEME_KOD = ODEME_JS.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
const CSS = APP_HTML.replace(/\/\*[\s\S]*?\*\//g, '');

/** Bir fonksiyonun gövdesi: imzadan sonraki N karakter (kaba ama yeterli). */
function govde(imza, uzunluk = 4000) {
  const at = KOD.indexOf(imza);
  assert.notEqual(at, -1, `fonksiyon bulunamadı: ${imza}`);
  return KOD.slice(at, at + uzunluk);
}

/**
 * Bir fonksiyonun TAM kaynağı: imzadan DENGELİ kapanış parantezine kadar.
 *
 * ⚠️⚠️ `govde()` YERİNE BUNU KULLAN, ölçülmüş sebebi var: `govde` imzadan sonra
 *    sabit N karakter alıyor ve komşu fonksiyona TAŞIYOR. Mutasyon sınamasında
 *    tam bu oldu; `faturaAlanlariSihirbaz`ın telefon deseni silindiğinde pencere
 *    bir sonraki fonksiyona (`faturaAlanlariPanel`) sarkıyor, oradaki desen
 *    eşleşiyor ve nöbetçi YEŞİL kalıyordu.
 */
function fonksiyonKaynagi(imza) {
  const at = KOD.indexOf(imza);
  assert.notEqual(at, -1, `fonksiyon bulunamadı: ${imza}`);
  let i = KOD.indexOf('{', at) + 1;
  let derinlik = 1;
  while (i < KOD.length && derinlik > 0) {
    if (KOD[i] === '{') derinlik += 1;
    else if (KOD[i] === '}') derinlik -= 1;
    i += 1;
  }
  return KOD.slice(at, i);
}

/**
 * Saf (yan etkisiz) bir yardımcıyı kaynaktan çıkarıp GERÇEKTEN çalıştırır.
 *
 * ⚠️ NEDEN: denetçinin haklı eleştirisi, testlerin `app.js`in birebir METNİNE
 *    bakması. Metin eşleşmesi zararsız bir biçimlendirmede kırmızı verir, kopan
 *    bağı da yakalamaz. Davranışa bakan iddia tercih ediliyor.
 */
function calistirilabilirFonksiyon(imza) {
  // eslint-disable-next-line no-new-func
  return new Function(`return (${fonksiyonKaynagi(imza)});`)();
}

/** İki `data-screen` işareti arasındaki markup dilimi. */
function ekranDilimi(ad, sonraki) {
  const bas = KOD.indexOf(`<section class="screen" data-screen="${ad}"`);
  assert.notEqual(bas, -1, `ekran bulunamadı: ${ad}`);
  const son = KOD.indexOf(`<section class="screen" data-screen="${sonraki}"`, bas + 1);
  assert.ok(son > bas, `sonraki ekran bulunamadı: ${sonraki}`);
  return KOD.slice(bas, son);
}

// ───────────────────────── 1. Panelden ödeme başlatılabiliyor ─────────────────────────

test('Faturalandırma ekranında fatura formu VAR (checkout panelden başlayabiliyor)', () => {
  const bil = ekranDilimi('billing', 'portfolio');
  assert.match(
    bil,
    /<form id="billingProfileForm">/,
    'Faturalandırma ekranında #billingProfileForm yok. startCheckout tam bu kimliği arıyor;\n'
    + 'form olmadan "Aboneliği Onayla" hiçbir koşulda checkout açmaz (2026-08-14 gelir kaybı).'
  );
  // Alanlar `faturaAlanlariPanel()` ile üretiliyor; adları ORADA doğruluyoruz.
  // startCheckout bu adları isimle okuyor: biri kayarsa checkout eksik profille başlar.
  const alanlar = govde('function faturaAlanlariPanel(', 2600);
  for (const ad of ['contactName', 'identityNumber', 'gsmNumber', 'address', 'city', 'country', 'zipCode']) {
    assert.ok(new RegExp(`'${ad}'|name="${ad}"`).test(alanlar), `fatura alanı eksik: ${ad}`);
  }
  assert.match(alanlar, /name="caymaOnayi"/, 'Cayma hakkı açık rızası kutusu yok (Mesafeli Sözleşmeler Yönetmeliği md.15/1-ğ).');
  assert.match(alanlar, /<label for="fp-/, 'Fatura alanlarının etiketleri programatik olarak bağlı değil.');
});

test('startCheckout artık "kayıt akışından başlat" çıkmazına düşmüyor', () => {
  const g = govde('async function startCheckout(');
  assert.ok(
    !/kayıt akışındaki ödeme adımından/.test(g),
    'startCheckout hâlâ kullanıcıyı kayıt sihirbazına yolluyor. O toast bir ÇIKMAZ SOKAKTI:\n'
    + 'panelden abonelik başlatmanın başka yolu yok.'
  );
  assert.match(g, /FATURA_ALAN_ADLARI/, 'Alan adları tek listeden okunmuyor; üç sürüm sessizce ayrışabilir.');
});

test('Aboneliği Onayla düğmesi her turda YENİDEN bağlanıyor (bayat kapanış yok)', () => {
  const g = govde('async function bindBilling(', 16000);
  assert.ok(
    !/confirmBtn\.dataset\.wired/.test(g),
    'confirmBtn `dataset.wired` kapısına geri dönmüş. O kapı işleyiciyi İLK turun `secili`\n'
    + 'paketine kilitliyor; bindBilling ise tenant değişiminde ve her "Tekrar dene"de yeniden\n'
    + 'koşup plan kartlarını yeniden çiziyor → kullanıcı seçtiğinden BAŞKA paketle abone olur.'
  );
  assert.match(g, /confirmBtn\.onclick = function\(\)\{ startCheckout\(secili\.id, confirmBtn\); \};/,
    'Onay düğmesi startCheckout ile bağlanmıyor.');
});

test('paket listesi gelmediğinde onay düğmesi kapatılıyor (ölü ama tıklanabilir değil)', () => {
  const g = govde('async function bindBilling(', 16000);
  assert.match(g, /if \(!secili\)\{/, 'secili yokken kapatma dalı yok.');
  assert.match(g, /kapat\(statusHatasi/, 'Paket listesi alınamadığında düğme kapatılmıyor.');
});

test('kota, kullanım ve ödeme geçmişi Faturalandırma ekranında', () => {
  const bil = ekranDilimi('billing', 'portfolio');
  assert.match(bil, /id="billUsage"/, 'Kullanım/kota kabı yok.');
  assert.match(bil, /id="billPayments"/, 'Ödeme geçmişi kabı yok.');
  const g = govde('async function bindBilling(', 16000);
  assert.match(g, /status\.usage/, 'bindBilling `usage` alanını okumuyor (veri zaten geliyordu).');
  assert.match(g, /status\.recentPayments/, 'bindBilling `recentPayments` alanını okumuyor.');
});

test('var olmayan "Yıllık · 2 ay bedava" kampanyası markup\'ta yok', () => {
  assert.ok(!/2 ay bedava/.test(KOD), 'Yıllık paket yok; markup var olmayan bir kampanya ilan ediyor.');
  assert.ok(!/data-period="yearly"/.test(KOD), 'Yıllık dönem düğmesi geri gelmiş.');
});

// ───────────────────────── 2. Aksiyonlar tamamlanabiliyor ─────────────────────────

test('aksiyon kutucukları gerçek uca bağlı (PATCH /actions/:key)', () => {
  assert.match(KOD, /data-aksiyon-kutu/, 'Kutucuklarda bağlama özniteliği yok.');
  const bagla = govde('function aksiyonKutucuklariniBagla(');
  assert.match(bagla, /\/actions\//, 'Kutucuk bağlayıcısı aksiyon ucunu çağırmıyor.');
  assert.match(bagla, /method:'PATCH'/, 'Aksiyon ucu PATCH ile çağrılmıyor.');
  assert.match(bagla, /action: yuk/, 'Aksiyon gövdesi gönderilmiyor; sunucu anahtar-gövde eşleşmesini doğruluyor (400).');
  const bindActions = govde('function bindActions(');
  assert.match(bindActions, /aksiyonKutucuklariniBagla\(root, tid\)/, 'bindActions kutucukları bağlamıyor.');
});

test('üç aksiyon yüzeyi de aynı kutucuk parçasını kullanıyor (biri ölü kalmasın)', () => {
  assert.match(govde('function actionItemHtml('), /aksiyonKutucugu\(a, 'chk'\)/, 'Görev listesi kutucuğu bağsız.');
  assert.match(govde('function bindActions(', 4000), /aksiyonKutucugu\(a, 'ack'\)/, 'Aksiyon kartı kutucuğu bağsız.');
  // Genel Bakış listesi actionItemHtml üzerinden çiziliyor.
  assert.match(KOD, /acts\.slice\(0,4\)\.map\(actionItemHtml\)/, 'Genel Bakış aksiyon listesi ortak parçayı kullanmıyor.');
  assert.ok(
    !/<span class="chk"><svg width="12"/.test(KOD) && !/<span class="ack"><svg width="12"/.test(KOD),
    'Bağsız (span) kutucuk çizimi geri gelmiş; o kutucuk tıklanabilir GÖRÜNÜR ama çalışmaz.'
  );
});

// ───────────────────────── 3. Taslak onay + yayın ─────────────────────────

test('içerik taslakları onaylanabiliyor ve yayınlanabiliyor', () => {
  const g = govde('function bindContent(', 9000);
  /* ⚠️ İKİ AYRI İDDİA ŞART: düğmenin markup'ta ÇİZİLMESİ ve o özniteliğin
     BAĞLANMASI. Tek bir "dize geçiyor mu" kontrolü, düğme silinip yalnız
     bağlayıcı kalsa bile yeşil kalıyordu (mutasyon sınamasında yakalandı). */
  assert.match(g, /data-taslak-onayla="'\+esc\(d\.id\)\+'"/, 'Onay düğmesi taslak satırında çizilmiyor.');
  assert.match(g, /querySelectorAll\('\[data-taslak-onayla\]'\)/, 'Onay düğmesi bağlanmıyor.');
  assert.match(g, /content-drafts\/'\+encodeURIComponent\(b\.dataset\.taslakOnayla\)\+'\/approve/, 'Onay ucu çağrılmıyor.');
  assert.match(g, /data-taslak-yayinla="'\+esc\(d\.id\)\+'"/, 'Yayın düğmesi taslak satırında çizilmiyor.');
  assert.match(g, /querySelectorAll\('\[data-taslak-yayinla\]'\)/, 'Yayın düğmesi bağlanmıyor.');
  assert.match(g, /content-drafts\/'\+encodeURIComponent\(b\.dataset\.taslakYayinla\)\+'\/publish/, 'Yayın ucu çağrılmıyor.');
});

test('WordPress bağlantısı panelden kurulabiliyor (yayın düğmesinin karşılığı)', () => {
  const g = govde('function bindContent(', 12000);
  assert.match(g, /wordpress\/connect/, 'WP bağlantı ucu panelde yok; "Yayınla" karşılıksız kalır.');
  assert.match(g, /method:'DELETE'/, 'WP bağlantısını kesme yolu yok.');
  const icerik = ekranDilimi('content', 'setup');
  assert.match(icerik, /id="contentWpCard"/, 'WordPress kartı markup\'ta yok.');
});

test('taslak tablosunda işlem sütunu var ve boş-durum colspan\'i onunla uyumlu', () => {
  const icerik = ekranDilimi('content', 'setup');
  const thead = icerik.match(/<thead><tr>[\s\S]*?<\/tr><\/thead>/g) || [];
  const taslakBaslik = thead.find((h) => h.includes('Hedef sorgu'));
  assert.ok(taslakBaslik, 'Taslak tablosunun başlığı bulunamadı.');
  // ⚠️ `<th[ >]` şart: düz `<th` deseni `<thead>` etiketini de sayıyor (6 çıkıyordu).
  const sutun = (taslakBaslik.match(/<th[ >]/g) || []).length;
  assert.equal(sutun, 5, `Taslak tablosu ${sutun} sütunlu; işlem sütunu eklendiğinde 5 olmalı.`);
  assert.ok(
    !/\['contentDrafts',4\]/.test(KOD),
    'Hata dalındaki colspan hâlâ 4; tablo 5 sütunlu olduğu için satır kayar.'
  );
});

// ───────────────────────── 4. /auth/me düşerse sessiz ölüm yok ─────────────────────────

test('bindAccount `me` yokken ekranı dürüstçe kapatıyor ve REDDEDİYOR', () => {
  const g = govde('function bindAccount(', 3000);
  assert.match(g, /throw new Error\(/,
    'bindAccount `me` yokken hâlâ sessizce dönüyor. Hiçbir şey fırlatmadığı için `_bind` sarmalayıcısı\n'
    + '"Bazı bölümler yüklenemedi" bandını tetikleyemiyor: ~25 kontrol sebepsiz ölü kalıyor.');
  assert.match(g, /hesap-hata/, 'Ekrana "Hesap bilgileri alınamadı" kutusu basılmıyor.');
  assert.match(g, /hesap-tekrar/, '"Tekrar dene" çıkışı yok.');
  assert.match(g, /el\.disabled = true/, 'Ölü kontroller kapatılmıyor (kullanıcı boşuna tıklıyor).');
});

// ───────────────────────── 5. Klavyeyle çıkış yapılabiliyor ─────────────────────────

test('profil menüsü klavyeyle açılabiliyor (çıkış/Profil/Ayarlar erişilebilir)', () => {
  const g = govde('function wireOverview(', 4000);
  assert.match(g, /pb\.setAttribute\('tabindex','0'\)/,
    '#profileBtn odaklanabilir değil. Menü kapalıyken display:none olduğu için #logoutLink de tab\n'
    + 'sırasında yok; eski #logoutBtn panelde gizli, footer "Hesap" linkleri href taşımıyor →\n'
    + 'klavye kullanıcısı için ÇIKIŞ tamamen erişilemez.');
  assert.match(g, /pb\.addEventListener\('keydown'/, 'Enter/Space işleyicisi yok.');
  assert.match(CSS, /\.okp \.profile:focus-visible/, 'Odak halkası yok; görünmez odak erişilebilir değildir.');
});

test('kapalı çekmece odak sırasından da çıkıyor', () => {
  assert.match(
    CSS,
    /\.okp \.drawer\{[^}]*visibility:hidden/,
    'Kapalı çekmece yalnız transform ile kaydırılıyor: masaüstünde Tab odağı görünmeyen 6 bağlantıda geziniyor.'
  );
});

// ───────────────────────── Aynı turda ölçülen diğer sınıflar ─────────────────────────

test('boost durum eşlemesi enum\'un TAMAMINI kapsıyor (tek yerde)', () => {
  const g = govde('function boostDurumu(');
  for (const durum of ['GENERATED', 'DEPLOYED', 'VERIFIED', 'FAILED', 'ROLLED_BACK']) {
    assert.ok(g.includes(durum), `BoostRunStatus.${durum} eşlemede yok (prisma/schema.prisma ile ayrışmış).`);
  }
  assert.ok(!/DEPLOY_FAILED/.test(KOD), 'DEPLOY_FAILED enum\'da YOK; var olmayan bir duruma eşleme yazılmış.');
  assert.ok(
    !/PENDING:\['Beklemede','warn'\]/.test(KOD),
    'Boost için PENDING eşlemesi geri gelmiş; enum böyle bir değer içermiyor.'
  );
});

test('alt-sekme hedefleyen kısayollar doğru sekmeye düşüyor', () => {
  assert.match(KOD, /function ovSwitch\(key, sub\)/, 'ovSwitch alt sekme parametresi almıyor.');
  assert.match(KOD, /ovSwitch\(el\.getAttribute\('data-screen'\), el\.getAttribute\('data-sub'\)\)/,
    'Delegasyon data-sub değerini iletmiyor.');
  assert.match(KOD, /id="sigResult" data-screen="content" data-sub="boost"/, '"Boost geçmişini aç" yanlış sekmeye düşüyor.');
  assert.match(KOD, /data-screen="content" data-sub="boost">Vaka raporu/, '"Vaka raporu" yanlış sekmeye düşüyor.');
  assert.match(KOD, /data-screen="seo" data-sub="otorite"/, 'Rehber "SEO & Entity" yanlış sekmeye düşüyor.');
});

test('portföydeki "Aç →" gerçekten o tenant\'ı açıyor', () => {
  assert.match(KOD, /data-tenant-ac="/, 'Satır seviyesinde tenant kimliği taşınmıyor.');
  assert.match(KOD, /selectedTenantId = yeni; wireOverviewData\(\)/, 'Aktif tenant değiştirilmiyor: B satırı A\'nın verisini açar.');
});

test('/tenant/:id adresi gerçekten o tenant\'ı açıyor', () => {
  assert.match(KOD, /const tenantYolu = path\.match\(\/\^\\\/tenant\\\/\(\[\^\/\?#\]\+\)\/\)/,
    'route() /tenant/:id yolunu haritalamıyor; admin tenant bağlantıları genel panele düşüyor.');
});

test('panel aksiyonları metin eşleşmesiyle DEĞİL öznitelikle bağlanıyor', () => {
  const g = govde('function wirePanelActions(');
  assert.ok(!/textContent/.test(g), 'Metin eşleşmeli bağlama geri gelmiş: düğmenin yazısını değiştiren işlevini de koparır.');
  assert.match(g, /\[data-panel-action\]/, 'data-panel-action sözleşmesi yok.');
  const sayi = (KOD.match(/data-panel-action="/g) || []).length;
  assert.ok(sayi >= 9, `Beklenenden az data-panel-action bulundu (${sayi}); bazı düğmeler bağsız kalmış olabilir.`);
});

test('AI trafiği uç arızasını "veri yok" diye sunmuyor', () => {
  const g = govde('async function setVisPeriod(');
  assert.match(g, /hata = true/, 'setVisPeriod reddetmeleri hâlâ yutuyor: dönem çipine basmak GERÇEK veriyi boş-durumla değiştirir.');
  assert.match(KOD, /_bindHata\('aiTrafik'/, 'AI trafik arızası banda girmiyor.');
});

test('geç gelen bağlayıcı hatası GİRİŞ ekranına bant çizemiyor', () => {
  const g = govde('function bindBandiBas(');
  assert.match(g, /querySelector\('#screens'\)/,
    'Panel kabuğu kontrolü yok: auth kabuğunda da <main> var, band giriş ekranına düşebiliyor.');
});

test('tarama yoklaması nesil kontrollü (çift döngü yok)', () => {
  const g = govde('async function runScan(');
  assert.match(g, /_taramaNesli/, 'runScan nesil sayacı taşımıyor: iki döngü + iki wireOverviewData.');
  assert.match(g, /if \(!guncelMi\(\)\) return;/, 'tick nesil doğrulaması yapmıyor.');
});

test('kopyalama başarısızken "Kopyalandı" demiyor', () => {
  const g = govde('async function copyText(');
  assert.match(g, /ok = document\.execCommand\('copy'\)/, 'execCommand dönüşü okunmuyor.');
  assert.ok(
    !/navigator\.clipboard\.writeText\(snippet\)/.test(KOD),
    'renderSetupCode kendi senkron kopyalayıcısına dönmüş; promise reddetmesi yakalanmaz.'
  );
});

// ───────────────────────── Erişilebilirlik ölçümleri ─────────────────────────

test('kalıcı metinler AA altındaki --faint tokenından çıkarıldı', () => {
  // Ölçüm: --faint #9aa1ad/#ffffff = 2,60 (koyu 3,85) · --sub 4,83 / 7,12 · eşik 4,5.
  const kalici = [
    /\.okp thead th\{[^}]*var\(--faint\)/,
    /\.okp \.note2\{[^}]*var\(--faint\)/,
    /\.okp \.qs-note\{[^}]*var\(--faint\)/,
  ];
  for (const desen of kalici) {
    assert.ok(!desen.test(CSS), `Kalıcı bir metin --faint'e geri dönmüş: ${desen}`);
  }
  /* ⚠️ İKİNCİ TUR (08-14 denetimi): ilk tarama yalnız satır-içi kullanımları
     kapsamıştı, CSS KURALLARINI kaçırmıştı. Aşağıdakiler süs değil kontrol ya da
     bilgi taşıyan metin; ölçüm: #9aa1ad → --card 2,60 · --page 2,26 · --inset 2,41. */
  const kontroller = [
    /\.okp \.stateseg button\{[^}]*var\(--faint\)/,
    /\.okp details\.faq summary \.fqx\{[^}]*var\(--faint\)/,
    /\.okp \.search kbd\{[^}]*var\(--faint\)/,
    /\.okp \.xbtn\{[^}]*var\(--faint\)/,
    /\.okp \.kcat\{[^}]*var\(--faint\)/,
    /\.okp \.kitem \.kk\{[^}]*var\(--faint\)/,
    /\.okp \.pagefoot\{[^}]*var\(--faint\)/,
    /\.okp \.aiarrow\{[^}]*var\(--faint\)/,
  ];
  for (const desen of kontroller) {
    assert.ok(!desen.test(CSS), `Bir KONTROL --faint'e geri dönmüş (AA altı): ${desen}`);
  }
  assert.ok(
    !/color:var\(--faint\)/.test(KOD),
    'app.js içinde satır-içi --faint metni geri gelmiş (54 örnek --sub\'a taşınmıştı).'
  );
  assert.match(CSS, /--sub-strong:#5c6270/, '--sub-strong tokenı yok (--page ve --inset zeminleri AA altında kalır).');
  assert.match(CSS, /html\[data-theme="dark"\] \.okp\{[^}]*--sub-strong:/, 'Koyu temada --sub-strong tanımsız.');
});

test('dokunma hedefleri için pointer:coarse kuralı var', () => {
  assert.match(CSS, /@media \(pointer:coarse\)\{/, '.okp kapsamında hiç coarse-pointer kuralı yok (ölçüm: .btn ~37px, footer linki 23px).');
  assert.match(CSS, /--tap:calc\(44px \/ 1\.2\)/, 'Hedef boyu tokenı yok; .okp zoom:1.2 uyguluyor, 44px doğrudan yazılamaz.');
});

test('#actDelta hidden özniteliği gerçekten gizliyor', () => {
  assert.match(CSS, /\.okp \.delta\[hidden\]\{ display:none; \}/,
    'Tarayıcının [hidden] kuralı (0-1-0) `.okp .delta` (0-2-0) tarafından yeniliyor; rozet boşken de duruyor.');
});

// ───────────────── Hata dalında kalıcı "Yükleniyor" kalmasın ─────────────────

/**
 * Bir şablon dizesinin gövdesi: verilen imzadan sonraki ters tırnaktan eşleşen
 * kapanışa kadar. `${...}` içindeki süslü parantezler sayılıyor ki iç ifadeler
 * dizeyi erken kapatmasın.
 */
function sablonGovdesi(imza) {
  const at = KOD.indexOf(imza);
  assert.notEqual(at, -1, `şablon bulunamadı: ${imza}`);
  const bas = KOD.indexOf('`', at) + 1;
  let derinlik = 0;
  let i = bas;
  for (; i < KOD.length; i += 1) {
    const c = KOD[i];
    if (c === '\\') { i += 1; continue; }
    if (c === '$' && KOD[i + 1] === '{') { derinlik += 1; i += 1; continue; }
    if (c === '}' && derinlik > 0) { derinlik -= 1; continue; }
    if (c === '`' && derinlik === 0) break;
  }
  return KOD.slice(bas, i);
}

/**
 * ⚠️⚠️ ÖLÇÜLMÜŞ REGRESYON (08-14, dördüncü tur): SEO ekranına Search Console
 *    kartı eklenirken `ekranlariHataylaDoldur` listesine yazılmadı. Portföy ucu
 *    500 dönünce 13 kabın 13'ü "Veriler alınamadı. Tekrar dene" derken GSC kartı
 *    KALICI "Yükleniyor…" kalıyordu; kullanıcı için bu, bitmeyen bir istek
 *    demek. Aynı sınıfta ikinci kap: İçerik ekranındaki WordPress kartı.
 *
 * Kural: markup'ta "Yükleniyor" ile başlayan HER kabın iki çıkışından biri
 * olmak zorunda:
 *   (a) portföy hata dolgusunda adı geçiyor, ya da
 *   (b) o kabı dolduran bağlayıcı hata dalında GERÇEKTEN koşuyor.
 * (b) şıkkı ayrıca aşağıda doğrulanıyor; yoksa bu liste bir bahaneye dönerdi.
 */
const HATA_DALINDA_BAGLANANLAR = new Set([
  'billPayments',                              // bindBilling (tenant'a bağlı değil)
  'admStats', 'admWs', 'admDlq', 'admAudit',   // bindAdmin (tenant'a bağlı değil)
]);

test('hata dalında hiçbir kap kalıcı "Yükleniyor" metninde donmuyor', () => {
  const sablonlar = [
    sablonGovdesi('view().innerHTML = `<div class="okp">'),
    sablonGovdesi('function adminScreenHtml(){\n  return `'),
  ].join('\n');

  /* "Yükleniyor" taşıyan her kabın kimliği: metnin en yakın AÇIK atası.
     ⚠️ "önündeki en yakın id" kestirmesi YETMİYOR ve bu mutasyonla ölçüldü:
        kartın gövdesindeki kimlik silindiğinde, metnin önünde duran ama zaten
        KAPANMIŞ bir kardeş (kart başlığındaki rozet) yakalanıyor ve test
        yanlışlıkla yeşil kalıyordu. Etiket yığını gerçek atayı veriyor. */
  const VOID = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'param',
    'source', 'track', 'wbr', 'path', 'circle', 'rect', 'line', 'polyline', 'polygon', 'stop', 'use', 'ellipse']);
  const kaplar = new Set();
  const yigin = [];
  const belirtec = /<(\/?)([a-zA-Z][a-zA-Z0-9]*)\b([^>]*?)(\/?)>|Yükleniyor/g;
  let m;
  while ((m = belirtec.exec(sablonlar))) {
    if (m[0] === 'Yükleniyor') {
      const ata = [...yigin].reverse().find((x) => x.id);
      assert.ok(ata, 'bir "Yükleniyor" metninin kimlikli atası yok; hata dolgusu onu bulamaz');
      kaplar.add(ata.id);
      continue;
    }
    const [, kapanis, ad, oznitelik, kendiKapanan] = m;
    const isim = ad.toLowerCase();
    if (VOID.has(isim) || kendiKapanan === '/') continue;
    if (kapanis) { yigin.pop(); continue; }
    yigin.push({ isim, id: (oznitelik.match(/\sid="([a-zA-Z][\w-]*)"/) || [])[1] || null });
  }
  assert.ok(kaplar.size >= 8, `beklenenden az "Yükleniyor" kabı bulundu (${kaplar.size}) — ayrıştırıcı bozulmuş olabilir`);

  const dolgu = govde('function ekranlariHataylaDoldur(', 2500);
  const acikta = [...kaplar].filter((id) => !dolgu.includes(`'${id}'`) && !HATA_DALINDA_BAGLANANLAR.has(id));
  assert.deepEqual(
    acikta,
    [],
    'Portföy ucu patladığında bu kap(lar) kalıcı "Yükleniyor…" kalıyor.\n'
    + 'Ya `ekranlariHataylaDoldur` listesine ekle ya da onu dolduran bağlayıcıyı hata dalında çalıştır.\n'
    + `Açıkta kalanlar: ${JSON.stringify(acikta)}`
  );
});

test('tenant\'a bağlı olmayan bağlayıcılar portföy hatasında da koşuyor', () => {
  // Yukarıdaki allowlist bu satırlara dayanıyor; koşmuyorlarsa liste bahaneye döner.
  const dal = KOD.slice(KOD.indexOf('if (portfolioFailed){'), KOD.indexOf('const esb=byId(\'emptyStart\')'));
  assert.ok(dal.length > 200, 'portföy hata dalı bulunamadı');
  for (const ad of ['account', 'billing', 'admin']) {
    assert.ok(
      dal.includes(`_bind('${ad}'`),
      `Portföy hatasında ${ad} bağlayıcısı koşmuyor; o ekranlar portföyle alakasız olduğu hâlde düşüyor `
      + '(Faturalandırma\'da ölü "Aboneliği Onayla", Yönetim\'de sonsuz dönen halka).'
    );
  }
  assert.match(dal, /ekranlariHataylaDoldur\(/, 'tenant\'a bağlı kaplar doldurulmuyor');
});

// ───────── Paket-bazlı yetki (08-14 sunucu değişikliğinin istemci karşılığı) ─────────

/**
 * ⚠️⚠️ KADEMEYE BAKMAK ARTIK YANLIŞ CEVAP VERİYOR. `services/billing/planLimits.js`
 *    yetkileri satın alınan PAKETE göre hesaplıyor: üç self-servis paketin de
 *    kademesi PRO ama `seo-danismanlik` (₺10.000) injector'ı kapatıyor. Panelde
 *    kalan her `plan === 'FREE'` kontrolü o müşteriye "ücretsiz kademedesin"
 *    diyor ve yanlış katmanı işaret ediyor.
 */
test('pakete bağlı kapılar kademeye DEĞİL limitlere bakıyor', () => {
  assert.ok(
    !/_panelPlan/.test(KOD),
    'Kademe temelli kapı (`_panelPlan`) geri gelmiş; paket övergüsünü görmez.'
  );
  assert.match(KOD, /function panelOzellikAcik\(ad\)\{/, 'Ortak yetki kapısı yok.');
  assert.match(KOD, /billingStatus\.usage/, 'Etkin yetki /billing/status → usage yükünden okunmuyor.');
  for (const ozellik of ['injector', 'competitorsPerSite', 'contentDrafts']) {
    assert.ok(
      new RegExp(`panelOzellikAcik\\('${ozellik}'\\)`).test(KOD),
      `${ozellik} kapısı istemcide kullanılmıyor; kullanıcı ancak 403 alarak öğrenir.`
    );
  }
});

test('kota / yetki reddetmeleri ekranda okunabilir hâle geliyor', () => {
  assert.match(govde('async function api(', 1800), /error\.details = data\?\.trace\?\.details/,
    'Sunucunun yapısal hata ayrıntısı (kalan kota, bekleme süresi) istemciye taşınmıyor.');
  const drafts = govde('async function generateDrafts(');
  assert.match(drafts, /PLAN_UPGRADE_REQUIRED/, 'Taslak üretimi 403 kodunu ayırt etmiyor.');
  assert.match(drafts, /details\.usage\.contentDrafts/, '402 dalında kalan kota gösterilmiyor.');
  assert.match(govde('async function runCrawl('), /CRAWL_COOLDOWN/, 'Teknik tarama 429 bekleme süresini göstermiyor.');
});

test('zil etiketi ucun YAZDIĞI alanla aynı şeyi söylüyor', () => {
  // Uç 08-14'te `resolved` yerine `AnomalyLog.readAt` yazmaya geçti: "okundu"
  // artık doğru kelime ve portföy uyarı rozeti YERİNDE kalıyor.
  assert.match(KOD, /Tümünü okundu işaretle/, 'Zil etiketi ucun davranışıyla ayrışmış.');
  assert.ok(!/Tümünü çözüldü işaretle/.test(KOD), 'Etiket "çözüldü" diyor ama uç yalnız okundu işaretliyor.');
});

// ═══════ Ödeme formu: istemci sözleşmesi SUNUCUNUNKİYLE aynı olmak zorunda ═══════

/**
 * ⚠️⚠️ ÖLÇÜLEN ÇIKMAZ (08-14): `gsmNumber` alanında `pattern` YOKTU. Türkiye'de
 *    standart yazım (`05551112233`) istemciden geçiyor, sunucu E.164 istediği
 *    için 400 dönüyor, ödeme ekranındaki "Tekrar dene" ise AYNI profili yeniden
 *    gönderdiği için matematiksel olarak asla başarılı olamıyordu. Aynı döngüyü
 *    tek kelimelik ad da üretiyordu.
 * ⚠️ Nöbetçi tek yönlü DEĞİL: sunucunun deseni dosyadan okunuyor ve istemcinin
 *    kabul ettiği her şeyin sunucuca da kabul edildiği DAVRANIŞ olarak
 *    sınanıyor. Sunucu deseni sıkılaşırsa test kırılır ve istemci de güncellenir.
 */
function sunucuTelefonDeseni() {
  const m = BILLING_PROFILE_JS.match(/if \(!(\/.+?\/)\.test\(gsmNumber\)\)/);
  assert.ok(m, 'billingProfile.js içindeki telefon deseni bulunamadı (sözleşme değişmiş olabilir)');
  const govdeM = m[1].slice(1, -1);
  return new RegExp(govdeM);
}

function istemciDeseni(ad) {
  const m = KOD.match(new RegExp(`const ${ad} = '(.+?)';`));
  assert.ok(m, `${ad} bulunamadı`);
  return new RegExp(`^(?:${m[1].replace(/\\\\/g, '\\')})$`);
}

test('fatura alan adları sunucunun okuduğu alanlarla birebir', () => {
  const sunucuAlanlari = new Set(
    [...BILLING_PROFILE_JS.matchAll(/clean\(input\.([A-Za-z]+)/g)].map((m) => m[1])
  );
  assert.ok(sunucuAlanlari.size >= 7, 'sunucu alanları ayrıştırılamadı');
  const m = KOD.match(/const FATURA_ALAN_ADLARI = \[(.+?)\];/);
  assert.ok(m, 'FATURA_ALAN_ADLARI bulunamadı');
  const istemciAlanlari = new Set(m[1].split(',').map((x) => x.trim().replace(/'/g, '')).filter(Boolean));
  for (const ad of sunucuAlanlari) {
    assert.ok(istemciAlanlari.has(ad), `sunucu \`${ad}\` okuyor ama istemci göndermiyor: checkout eksik profille başlar`);
  }
  for (const ad of istemciAlanlari) {
    assert.ok(sunucuAlanlari.has(ad), `istemci \`${ad}\` gönderiyor ama sunucu okumuyor: sözleşme ayrışmış`);
  }
});

test('telefon alanının deseni sunucunun kabul ettiğinden geniş değil', () => {
  const sunucu = sunucuTelefonDeseni();
  const istemci = istemciDeseni('FATURA_TEL_DESENI');
  // İstemcinin geçirdiği her şeyi sunucu da kabul etmeli (aksi = 400 çıkmazı).
  for (const ornek of ['+905551112233', '+12025550123', '+441234567890']) {
    assert.ok(istemci.test(ornek), `istemci geçerli bir numarayı reddediyor: ${ornek}`);
    assert.ok(sunucu.test(ornek), `sunucu reddediyor, istemci geçiriyor: ${ornek}`);
  }
  for (const ornek of ['05551112233', '5551112233', '+05551112233', '+90 555 111 22 33', 'abc']) {
    assert.ok(!sunucu.test(ornek), `test verisi hatalı, sunucu bunu kabul ediyor: ${ornek}`);
    assert.ok(!istemci.test(ornek), `istemci sunucunun reddettiği bir değeri geçiriyor: ${ornek}`);
  }
});

test('telefon normalizasyonu Türkiye yazımını sunucunun istediği biçime çeviriyor', () => {
  const normalize = calistirilabilirFonksiyon('function telefonNormalize(');
  const sunucu = sunucuTelefonDeseni();
  const cevrilenler = ['05551112233', '0555 111 22 33', '(0555) 111-22-33', '905551112233', '00905551112233', '+90 555 111 22 33'];
  for (const ham of cevrilenler) {
    const sonuc = normalize(ham);
    assert.ok(sunucu.test(sonuc), `"${ham}" → "${sonuc}" sunucu desenine uymuyor; 400 çıkmazı geri gelir`);
  }
  // Bilinmeyen biçime uydurma ülke kodu EKLENMEZ (yanlış numara üretmek).
  assert.equal(normalize('12'), '12');
  assert.equal(normalize(''), '');
});

test('ad alanı tek kelimeyi reddediyor (sunucu ad+soyad istiyor)', () => {
  assert.match(
    BILLING_PROFILE_JS,
    /contactName\.split\(' '\)\.filter\(Boolean\)\.length < 2/,
    'sunucudaki ad kuralı değişmiş; istemci deseni de gözden geçirilmeli'
  );
  const istemci = istemciDeseni('FATURA_AD_DESENI');
  assert.ok(!istemci.test('Ahmet'), 'tek kelimelik ad geçiyor: sunucu 400 verir ve kullanıcı sebebini göremez');
  assert.ok(istemci.test('Ad Soyad'), 'iki kelimelik ad reddediliyor');
  assert.ok(istemci.test(' Ad Soyad '), 'baştaki/sondaki boşluk reddediliyor (iki taraf da trim ediyor)');
});

test('üç fatura formu da telefon/ad desenini taşıyor', () => {
  for (const fn of ['function faturaAlanlariPanel(', 'function faturaAlanlariSihirbaz(', 'function faturaAlanlari(']) {
    // ⚠️ `fonksiyonKaynagi`: sabit pencere komşu fonksiyona taşıyordu (gerekçe tanımında).
    const g = fonksiyonKaynagi(fn);
    assert.match(g, /FATURA_TEL_DESENI/, `${fn} telefon desenini taşımıyor`);
    assert.match(g, /FATURA_AD_DESENI/, `${fn} ad desenini taşımıyor`);
    assert.match(g, /name="gsmNumber"|'gsmNumber'/, `${fn} telefon alanını basmıyor`);
  }
});

test('/odeme 400 aldığında "Tekrar dene" değil forma dönüş gösteriyor', () => {
  assert.match(ODEME_KOD, /hataDurumu === 400 \? duzeltmeYoluHazirla\(/,
    '400 dalı forma dönüş yolunu hazırlamıyor: aynı bozuk profil sonsuza kadar yeniden gönderilir.');
  assert.match(ODEME_KOD, /const tekrarGoster = !abonelikVar && !duzeltVar/,
    'forma dönüş varken "Tekrar dene" de basılıyor; ikisi aynı ekranda çelişir.');
  assert.match(ODEME_KOD, /okami:odeme-duzelt/, 'düzeltme notu paneldeki forma taşınmıyor.');
  // Panel tarafı: not okunuyor ve alanlar geri dolduruluyor.
  assert.match(govde('function faturaFormunuDoldur(', 1400), /ODEME_ISTEK_ANAHTARI/,
    'form değerleri son checkout isteğinden geri yüklenmiyor (yedi alan baştan doldurulur).');
  assert.ok(
    !/FATURA_ALAN_ADLARI[\s\S]{0,400}caymaOnayi/.test(govde('function faturaFormunuDoldur(', 1400)),
    'cayma onayı kutusu geri dolduruluyor: açık rıza her denemede yeniden alınmalı.'
  );
  for (const fn of ['async function bindBilling(', 'function wireOnboardingWizard(']) {
    assert.match(govde(fn, 17000), /faturaFormunuDoldur\(/, `${fn} formu geri doldurmuyor`);
  }
});

test('ödeme sayfasında genel "Panele dön" düğmesi yok ama her dalın çıkışı var', () => {
  assert.ok(
    !/>Panele dön</.test(ODEME_KOD),
    'checkout ekranına genel "Panele dön" düğmesi geri gelmiş (08-14 kullanıcı isteğiyle kaldırıldı).'
  );
  const g = ODEME_KOD.slice(ODEME_KOD.indexOf('function hataGoster('), ODEME_KOD.indexOf('function adimlariCiz'));
  assert.match(g, /if \(!eylemler\.length\)/,
    'eylemsiz dal koruması yok: yeni bir çağrı biçimi kullanıcıyı ekranda kilitleyebilir.');
  assert.match(g, /Planımı gör/, '409 dalında anlamlı devam yolu yok.');
  assert.match(ODEME_KOD, /Fatura bilgilerini gir/, '"Ödeme bilgileri bulunamadı" dalı çıkışsız kalmış.');
});

// ═══════ Teknik tarama: başarısızlığa "tamamlandı" denmiyor ═══════

test('teknik tarama patladığında yeşil "tamamlandı" toast\'ı çıkmıyor', () => {
  const g = govde('async function runCrawl(', 3200);
  assert.match(g, /r\.skipped === true/, 'yanıt gövdesindeki `skipped` okunmuyor (sunucu 200 + skipped döndürebiliyordu).');
  assert.match(g, /r\.error === true/, 'gövdedeki `error` bayrağı okunmuyor.');
  const kapiAt = g.indexOf('skipped === true');
  const tamamAt = g.indexOf('Teknik tarama tamamlandı');
  assert.ok(kapiAt !== -1 && tamamAt > kapiAt,
    'başarı toast\'ı başarısızlık kapısının ÖNÜNDE: patlayan tarama yine "tamamlandı" der.');
  const dal = g.slice(kapiAt, tamamAt);
  assert.match(dal, /return;/, 'başarısızlık dalı erken dönmüyor; akış başarı toast\'ına düşer.');
  assert.match(dal, /teknikNotu\(/, 'sebep ekranda kalmıyor (toast 4 saniyede kayboluyor).');
});

// ═══════ Klavye: Escape odağı kaybetmiyor ═══════

test('Escape ile kapanan menü odağı açan düğmeye geri veriyor', () => {
  const at = KOD.indexOf("document.body.dataset.okpEsc='1'");
  assert.notEqual(at, -1, 'Escape işleyicisi bulunamadı');
  const g = KOD.slice(at, at + 1600);
  assert.match(g, /document\.activeElement/,
    'Escape odağın nerede olduğuna bakmıyor; kapanan kabın içindeki odak <body>ye düşer.');
  for (const id of ['hambBtn', 'profileBtn', 'bellBtn', 'tenantBtn']) {
    assert.ok(g.includes(id), `Escape sonrası odak ${id} düğmesine dönmüyor`);
  }
  assert.match(g, /b\.focus\(\)/, 'odak hiçbir düğmeye verilmiyor.');
});

// ═══════ Sihirbaz yenilemeye dayanıklı ═══════

test('sihirbaz durumu yenilemeye dayanıklı (parola saklanmadan)', () => {
  const m = KOD.match(/const SIHIRBAZ_SAKLANAN_ALANLAR = \[([\s\S]*?)\];/);
  assert.ok(m, 'saklanan alan listesi yok: sihirbaz hâlâ saf bellek içi.');
  const alanlar = m[1].split(',').map((x) => x.trim().replace(/'/g, '')).filter(Boolean);
  for (const ad of ['step', 'url', 'businessName', 'sector', 'city', 'competitors']) {
    assert.ok(alanlar.includes(ad), `yeniden girilmesi zahmetli alan saklanmıyor: ${ad}`);
  }
  for (const yasak of ['password', 'sifre', 'token']) {
    assert.ok(!alanlar.some((a) => a.toLowerCase().includes(yasak)), `hassas alan saklanıyor: ${yasak}`);
  }
  const yaz = govde('function sihirbazDurumunuYaz()', 900);
  assert.match(yaz, /step\) >= 1/, 'hesap adımı (parola formu) da kaydediliyor.');
  assert.match(yaz, /odemeBekliyor\) return/,
    'ödeme adımı kaydediliyor: o adımda "İleri" yok, kullanıcı her panel ziyaretinde oraya geri fırlar.');
  assert.match(govde('function renderOnboardingWizard(', 900), /sihirbazDurumunuYaz\(\)/,
    'durum tek huniden (render) yazılmıyor; yeni adımda unutulur.');
  const rota = govde('function route()', 6000);
  assert.match(rota, /sihirbazDurumunuOku\(\)/, 'route() yarım kalan sihirbazı geri yüklemiyor.');
  assert.match(rota, /path === '\/register'/, 'geri yükleme yolu daraltılmamış (derin bağlantılar da sihirbaza kilitlenir).');
  const silSayisi = (KOD.match(/sihirbazDurumunuSil\(\)/g) || []).length;
  assert.ok(silSayisi >= 4,
    `kayıt yeterince yerde silinmiyor (${silSayisi}); kurulum bitince, "Panele dön"de ve çıkışta silinmezse kullanıcı panele giremez.`);
});

// ═══════ Sunucu sözleşmesi değişiklikleri (d0985b1) ═══════

test('zil rozeti gerçek okunmamış sayısına bağlı (liste 12 ile sınırlı)', () => {
  const g = govde('async function loadNotifications(', 3000);
  assert.match(g, /r\.unread/, 'rozet hâlâ liste uzunluğundan geliyor; liste en fazla 12 kayıt döndürüyor.');
  assert.ok(
    !/dot\.style\.display = list\.length/.test(g),
    'nokta liste uzunluğuna bağlı: 12\'den fazla okunmamış uyarıda yanlış sayı gösterir.'
  );
  assert.match(g, /hasMore/, '"daha eski uyarılar var" bilgisi kullanılmıyor.');
});

test('içerik taslağı kotasının birimi sunucudan okunuyor', () => {
  assert.match(govde('async function bindBilling(', 17000), /unitLabel/,
    'birim kodda sabit: kota ÜRETİM sayıyor, bir üretim 3 taslağa kadar çıkıyor.');
  assert.match(govde('async function generateDrafts(', 1800), /unitLabel/,
    '402 mesajı hâlâ "taslak" diyor; kullanıcı kalan hakkını yanlış okur.');
});

test('plan değişimi tahsilatın sürdüğünü operatöre söylüyor', () => {
  const g = govde('function wireAdminActions(', 3200);
  assert.match(g, /activeSubscription/,
    'plan değişimi yanıtı okunmuyor: iyzico aboneliği canlıyken operatör "kapattım" sanıyor.');
  assert.match(g, /subscriptionLookupFailed/, 'abonelik okunamadığı durum sessiz geçiliyor.');
  assert.match(g, /admPlanUyari/, 'uyarı toast ile veriliyor: 4 saniyede kaybolan bir tahsilat uyarısı yetersiz.');
});

test('site seçici her ekranda erişilebilir (üst çubukta)', () => {
  const ustCubuk = KOD.slice(KOD.indexOf('<header class="topbar">'), KOD.indexOf('</header>'));
  assert.match(ustCubuk, /id="tenantBtn"/,
    'Tenant seçici üst çubukta değil: hero içindeyken yalnız Genel Bakış\'ta görünüyordu, diğer beş ekranda site değiştirilemiyordu.');
});
