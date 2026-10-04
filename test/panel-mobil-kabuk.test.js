/**
 * MOBİL KABUK: üst çubuk yok, tek başlık satırı, alttan çekmece.
 *
 * ⚠️⚠️ KULLANICI KARARI (10-04): "üst çubuk olmayacak, her şey tamamen bu
 *    olacak." Referansın üç mobil ekranında da tek bir başlık satırı var ve
 *    her ekranda aynı: solda avatar + iki satır, sağda dönem kapsülü. Başka
 *    çubuk yok. Plan: docs/referans/panel-tasarim/MOBIL-KABUK-PLANI.md
 *
 * ⚠️⚠️ BU DOSYANIN ASIL İŞİ "HİÇBİR YOL KAPANMADI" DEMEK. Üst çubuk dört şey
 *    taşıyordu (tema, bildirim, profil menüsü, çıkış) ve telefonda profil
 *    menüsü ÇIKIŞIN TEK YOLUYDU. Hepsi avatarın çekmecesine taşındı; bir
 *    tanesi unutulursa kullanıcı telefonda kilitli kalır.
 *
 * ÖLÇÜM (iPhone 17, görüntü 402×714): ilk veri 378 → 192, görünen içerik
 * 273 → 434.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const KOK = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const oku = (p) => readFileSync(path.join(KOK, p), 'utf8');
const GB = oku('panel/05-genel-bakis.js');
const VERI = oku('panel/06-veri.js');
const CSS = oku('public/app.html');

test('⚠️⚠️ ÜST ÇUBUK TELEFONDA YOK ama SİLİNMEDİ', () => {
  const i = CSS.indexOf('.okp .topbar{ display:none; }');
  assert.notEqual(i, -1, 'üst çubuk telefonda gizlenmiyor');
  const once = CSS.slice(0, i);
  const son = once.lastIndexOf('@media');
  assert.match(once.slice(son, son + 40), /max-width:672px/, 'üst çubuk yanlış kırılma noktasında gizleniyor');
  /* Tablet ve masaüstü onu kullanmaya devam ediyor. */
  assert.match(GB, /<header class="topbar">/, 'üst çubuk markup\'tan silinmiş: tablet ve masaüstü gezinmesiz kalır');
});

test('⚠️⚠️ ÜST ÇUBUĞUN TAŞIDIĞI HİÇBİR ŞEY KAYBOLMADI', () => {
  /* Telefonda profil menüsü çıkışın TEK yoluydu. Çekmece dördünü de
     var olan yüzeylerden okuyor; ikinci bir liste yazılsaydı plan kilidi
     (navKilidiniUygula) yalnız ilkini bilirdi. */
  const h = GB.slice(GB.indexOf("const mbHesap = document.getElementById('mbHesap')"));
  const govde = h.slice(0, h.indexOf('\n  const mbSite'));
  assert.match(govde, /pmenu/, 'hesap menüsü çekmecede yok: telefonda çıkış kalmaz');
  assert.match(govde, /#logoutLink/, 'çıkış bağlantısı çekmecede yok');
  assert.match(govde, /#bellBtn/, 'bildirimler çekmecede yok');
  assert.match(govde, /\[data-theme-toggle\]/, 'tema anahtarı çekmecede yok');
  assert.match(govde, /\.greet-actions \.btn/, 'ekran eylemleri çekmecede yok');
  /* Okunmamış sayısı avatarın rozetinde: zil telefonda görünmüyor. */
  /* ⚠️ Rozet `loadNotifications` içinde yazılıyor (panel/05), bildirim
     sayısını çeken fonksiyon orası; zil ile AYNI dalda, yani hata dalında
     ikisine de dokunulmuyor. */
  assert.match(GB, /const mbRozet = document\.getElementById\('mbRozet'\)/, 'avatar rozeti okunmamış sayısına bağlı değil');
  assert.match(GB, /if \(mbRozet && !hataMi\)/, 'hata dalında rozet yazılıyor: uç düşünce "uyarı yok" denir');
});

test('⚠️⚠️ BAŞLIK SATIRI ÜÇ AYRI DOKUNMA HEDEFİ (hepsi 44px)', () => {
  assert.match(GB, /<header class="mbas" id="mobilBaslik">/, 'telefon başlık satırı yok');
  for (const id of ['mbHesap', 'mbSite', 'mbDonem']) {
    assert.ok(GB.includes(`id="${id}"`), `başlık satırında hedef eksik: ${id}`);
  }
  /* Avatarın görünen dairesi 36px; hedefi görünmez payla büyütülüyor. */
  assert.match(CSS, /\.okp \.mbas \.mb-av::after\{ content:""; position:absolute; inset:calc\(\(var\(--tap\) - 36px\) \/ -2\)/,
    'avatarın dokunma hedefi 44px\'e büyütülmemiş');
  for (const sec of ['.okp .mbas .mb-kimlik{', '.okp .mbas .mb-donem{']) {
    const k = CSS.slice(CSS.indexOf(sec), CSS.indexOf('}', CSS.indexOf(sec)));
    assert.match(k, /min-height:var\(--tap\)/, `dokunma hedefi eksik: ${sec}`);
  }
});

test('⚠️⚠️ ÇEKMECE TEK DÜĞÜM, ODAK TUZAĞI VAR', () => {
  /* Dört yüzeyin ortak bileşeni; her biri için ayrı çekmece dört ayrı odak
     tuzağı, dört Escape ve dört perde demekti ve biri eksik kalırdı. */
  assert.equal((GB.match(/id="cek"/g) || []).length, 1, 'birden fazla çekmece düğümü var');
  assert.match(GB, /role="dialog" aria-modal="true" aria-labelledby="cekBaslik"/, 'çekmece modal olarak işaretlenmemiş');
  const c = GB.slice(GB.indexOf("const cek = document.getElementById('cek')"));
  const govde = c.slice(0, c.indexOf("const paletKap"));
  /* ⚠️ Tuzak erken-çıkış kalıbıyla yazılı (`if (e.key !== 'Tab') return;`),
     eşitlik kontrolüyle değil; iddia kalıba değil ETKİYE bakıyor. */
  assert.match(govde, /'Tab'/, 'odak tuzağı yok: klavye kullanıcısı perdenin arkasında dolaşır');
  assert.match(govde, /e\.shiftKey && document\.activeElement === ilk/, 'geriye doğru Tab sarmalanmıyor');
  assert.match(govde, /document\.activeElement === son/, 'ileriye doğru Tab sarmalanmıyor');
  assert.match(govde, /e\.key === 'Escape'/, 'Escape ile kapanmıyor');
  assert.match(govde, /if \(geri && geri\.focus\) geri\.focus\(\)/, 'odak açan öğeye geri verilmiyor');
  /* Tıklama dinleyicisi KABA bağlı, gövdeye değil: gövde her açılışta
     yeniden yazılıyor ve her seferinde bir dinleyici daha eklenirdi. */
  assert.match(govde, /cek\.addEventListener\('click'/, 'tıklama delegasyonu kaba bağlı değil');
});

test('⚠️⚠️ ALT SEKME ÇİPİ YALNIZ 4+ SEKMEDE', () => {
  /* Üç ve altı sekmede ızgara zaten tek sıra ve 44px; bir dokunuş daha
     istemek bedava olmazdı. */
  const f = GB.slice(GB.indexOf('function altSekmeCipiYaz('));
  const govde = f.slice(0, f.indexOf('\n  }\n'));
  assert.match(govde, /sekmeler\.length >= 4 \? '1' : '0'/, 'çip eşiği dörtte değil');
  assert.match(govde, /if \(sekmeler\.length < 4\)/, 'az sekmeli ekranda çip kaldırılmıyor');
  assert.match(CSS, /\.okp \.vis-layout\[data-cok="1"\] \.subnav\{ display:none/, 'çip varken şerit gizlenmiyor: ikisi birden çıkar');
  /* Çip aktif sekmenin ADINI ve kaçıncı olduğunu söylüyor: 08-29'da elenen
     kaydırmada sekmelerin VAR OLDUĞU hiç belli olmuyordu. */
  assert.match(govde, /ac-ad/, 'çip aktif sekmenin adını göstermiyor');
  assert.match(govde, /sira \+ ' \/ ' \+ sekmeler\.length/, 'çip kaç sekme olduğunu söylemiyor');
});

test('⚠️ ÇEKMECE SATIRLARI ASIL DÜĞMEYE VEKİL (mantık tek yerde)', () => {
  assert.match(GB, /window\.cekIsleriYurut = function\(is, deger, satir\)/, 'çekmece iş yürütücüsü yok');
  const f = GB.slice(GB.indexOf('window.cekIsleriYurut = function'));
  const govde = f.slice(0, f.indexOf('\n  };'));
  assert.match(govde, /hedef\.click\(\)/, 'vekil tıklama yok: çekmece kendi çağrısını yapıyor olabilir');
  /* Site değiştirmede iki bildirim bitişik: nöbetçi (rakip-seo) bunu
     satır bazında kolluyor. */
  assert.match(govde, /studioTenantDegisti\(tid\); if \(typeof rakipSeoTenantDegisti/, 'tenant bildirimleri bitişik değil');
});

test('⚠️⚠️ ÇEKMECE KİLİTLİ BİR EKRANI LİSTELEYEMEZ (beşinci yüzey gerekmiyor)', () => {
  /* ⚠️⚠️ PLANDA "plan kilidinin BEŞİNCİ YÜZEYİ" diye bir madde vardı. Ölçüldü
     ve gereksiz çıktı: hesap çekmecesi ekranlarını profil menüsünden
     (`#pmenu`) okuyor ve o menüdeki dört ekran (Faturalandırma, Profil,
     Ayarlar, Rehber) kilit listelerinin HİÇBİRİNDE yok. Yani çekmece
     kilitlenebilir bir ekranı hiç listelemiyor.
     ⚠️ AMA BU YÜK TAŞIYAN BİR TESADÜF: profil menüsüne kilitlenebilir bir
        ekran eklenirse (ya da kilit listesine o dördünden biri girerse)
        çekmece FREE hesaba kapalı bir ekranı açar ve `ovSwitch` onu sessizce
        Genel Bakış'a çevirir, yani kullanıcı yanlış yere düşer. Bu iddia o
        anı yakalıyor; o gün ya menüden çıkarılır ya çekmeceye kilit eklenir. */
  const kilitBlok = GB.slice(GB.indexOf('const PAKET_GIZLI_EKRANLAR'), GB.indexOf('});', GB.indexOf('const PAKET_GIZLI_EKRANLAR')));
  const kilitliler = new Set([...kilitBlok.matchAll(/'([a-z-]+)'/g)].map((m) => m[1]));
  assert.ok(kilitliler.size >= 5, `kilit listesi beklenenden kısa (${kilitliler.size}); iddia boşa dönüyor`);

  const pmenu = GB.slice(GB.indexOf('<div class="pmenu" id="pmenu">'), GB.indexOf('</div>', GB.indexOf('<div class="pmenu" id="pmenu">')));
  const menuEkranlari = [...pmenu.matchAll(/data-screen="([a-z-]+)"/g)].map((m) => m[1]);
  assert.ok(menuEkranlari.length >= 4, `profil menüsünde ${menuEkranlari.length} ekran var, en az 4 bekleniyor`);

  for (const ekran of menuEkranlari) {
    assert.ok(!kilitliler.has(ekran),
      `${ekran} hem profil menüsünde hem kilit listesinde: çekmece kapalı bir ekranı açar ve kullanıcı Genel Bakış'a düşer`);
  }

  /* Alt sekme çekmecesi AÇIK ekranın kendi sekmelerini listeliyor; kilitli bir
     ekranda zaten bulunulamıyor çünkü `ovSwitch` yönlendiriyor. */
  assert.match(GB, /if \(gizliEkranlar\(\)\.indexOf\(key\) !== -1\)\{\n      key = 'overview'/,
    'ovSwitch kilitli ekranı Genel Bakış\'a çevirmiyor: alt sekme çekmecesi kilitli ekranda açılabilir');
});
