/**
 * PANEL EKRAN SEÇİCİSİ nöbetçileri.
 *
 * ⚠️⚠️ NEDEN VAR (09-06 denetim bulgusu, ÖLÇÜLDÜ). `data-screen="X"` panelde
 *    DÖRT yerde geçiyor: üst gezinme bağlantısı, çekmece bağlantısı, alt çubuk
 *    bağlantısı ve ekran bölümünün kendisi. Belge sırasında nav bağlantısı
 *    ÖNCE geldiği için `document.querySelector('[data-screen="X"]')` bir `<a>`
 *    döndürüyordu. İki ekranda olay dinleyicisi EKRANA DEĞİL, MENÜ
 *    BAĞLANTISINA takılıyordu:
 *      · Sohbet: "Sor" düğmesi, konu çipleri ve Ctrl+Enter tamamen ölüydü.
 *      · Komuta: onay/ret düğmeleri, arıza taraması ve yetenek çipleri ölüydü.
 *    İkisi de BOZUK GÖRÜNMÜYORDU: ekran açılıyor, listeler doluyor, kullanıcı
 *    tıklıyor ve sessizlik.
 *
 * ⚠️⚠️ BU NÖBETÇİ GREP DEĞİL, ÖLÇÜM. Gerçek şablonu ayrıştırıp seçicinin NEYİ
 *    döndürdüğüne bakıyor. Önceki nöbetçi `sohbetDinleyicileriTak()` çağrısının
 *    VARLIĞINI arıyordu, yani "çağrılıyor mu" sorusunu cevaplıyordu; kırılan
 *    şey "neye bağlandı" idi. Bu depoda tekrar eden ders: adlar eşleşiyordu,
 *    gövdeler boştu.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as cheerio from 'cheerio';

const KOK = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const oku = (p) => readFileSync(path.join(KOK, p), 'utf8');
const yorumsuz = (s) => s.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/^\s*\/\/.*$/gm, ' ');

/** Şablon dizesini ayıklar: `function X(){ return `...`; }` */
/* ⚠️⚠️ ORTAK ŞERİT GERÇEKTEN ÇİZİLİYOR, silinmiyor (2026-09-06). Şablondaki
   `${...}` ifadeleri kaba biçimde siliniyordu ve bu, `${otonomSeridi('sohbet')}`
   çağrısını da siliyordu: test DOM'unda şerit HİÇ yoktu, yani bu dosyanın
   ölçtüğü şey (kapsamsız seçici hangi elemanı buluyor) gerçek panelden farklı
   bir DOM üzerinde ölçülüyordu. Tam da o fark yüzünden gerçek bir hata kaçtı:
   kapsamsız `[data-screen="dagitim"]` şeritteki bağlantıyı ekran sanıp üç
   ekranı hiç enjekte etmedi. Düzenek artık şeridi gerçek fonksiyondan üretiyor. */
const SERIT_KAYNAK = oku('panel/00-cekirdek.js');

function seritUret(aktif) {
  const bas = SERIT_KAYNAK.indexOf('function otonomSeridi');
  const son = SERIT_KAYNAK.indexOf('\nfunction ', bas + 10);
  // eslint-disable-next-line no-new-func
  const fn = new Function(`${SERIT_KAYNAK.slice(bas, son)}; return otonomSeridi;`)();
  return fn(aktif);
}

function sablon(kaynak, fnAdi) {
  const bas = kaynak.indexOf(`function ${fnAdi}(`);
  if (bas === -1) return null;
  const m = kaynak.slice(bas).match(/return\s+`([\s\S]*?)`;/);
  if (!m) return null;
  return m[1]
    .replace(/\$\{otonomSeridi\('([^']+)'\)\}/g, (_, ad) => seritUret(ad))
    .replace(/\$\{[^}]*\}/g, '');
}

/** Genel bakış şablonu + ekran bölümleri: gerçek DOM'a en yakın hâl. */
function belge() {
  const gb = oku('panel/05-genel-bakis.js');
  const bas = gb.indexOf('function renderOverview');
  const govde = gb.slice(bas, gb.indexOf('\nfunction ', bas + 10));
  const ana = (govde.match(/`([\s\S]*?)`;/) || [])[1] || '';
  const $ = cheerio.load(ana.replace(/\$\{[^}]*\}/g, ''));

  const ekranlar = [
    sablon(oku('panel/08b-komuta.js'), 'komutaScreenHtml'),
    sablon(oku('panel/08e-dagitim.js'), 'dagitimScreenHtml'),
    sablon(oku('panel/08g-sohbet.js'), 'sohbetScreenHtml'),
  ].filter(Boolean);
  for (const e of ekranlar) $('#screens').append(e);
  return $;
}

test('nöbetçi kendi düzeneğini doğruluyor (şablon gerçekten kuruldu)', () => {
  /* Şablon ayıklama bozulursa her iddia boş belgede arama yapar ve nöbetçi
     sessizce her şeye yeşil der. */
  const $ = belge();
  assert.ok($('nav.nav').length >= 1, 'üst gezinme bulunamadı');
  assert.ok($('#screens').length === 1, 'ekran kabı bulunamadı');
  assert.ok($('#screens section.screen').length >= 3,
    `ekran bölümü eklenemedi (${$('#screens section.screen').length}); ölçüm boşa dönüyor`);
});

test('⚠️⚠️ ÖLÇÜM: kapsamsız `[data-screen]` seçicisi NAV BAĞLANTISINI döndürüyor', () => {
  /* Bu test hatanın kendisini kilitliyor: kapsamsız seçicinin YANLIŞ olduğu
     bir varsayım değil, ölçülmüş bir gerçek. Panel yapısı değişip de nav
     bağlantısı kalkarsa bu test kırmızıya döner ve o zaman kural yeniden
     düşünülür; sessizce geçerli kalmaz. */
  /* ⚠️⚠️ SAYILAR DEĞİŞTİ, KURAL GÜÇLENDİ (2026-09-06). Bu dörtlü üst menüde
     tek girişe indi; Sohbet ve Dağıtım artık nav+çekmece+çubukta DEĞİL, dört
     ekranın içindeki ortak şeritte. Yani bağlantı sayısı azaldı ama kapsamsız
     seçicinin tehlikesi AZALMADI: ölçüldü, tam bu değişiklikte kapsamsız
     `_kscr.querySelector('[data-screen="dagitim"]')` ŞERİTTEKİ BAĞLANTIYI ekran
     sanıp Dağıtım, Strateji ve Sohbet ekranlarını hiç enjekte etmedi ve üçü de
     "Ekran bulunamadı" verdi. Testin kendi notu doğru çıktı: yapı değişince
     kural yeniden ölçüldü, sessizce geçerli kalmadı. */
  /* ⚠️⚠️ TEST KENDİ SÖZÜNÜ TUTTU (2026-09-07). Yukarıdaki not "nav bağlantısı
     kalkarsa bu test kırmızıya döner ve kural yeniden düşünülür" diyordu; tam
     olarak bu oldu. Komuta girişi üç nav yüzeyinden de kaldırılınca
     `[data-screen="komuta"]` artık ÖNCE ekranın kendisini döndürüyor.
     KURAL DEĞİŞMEDİ, KAPSAMI DARALDI: kapsamsız seçici hâlâ tehlikeli, çünkü
     Sohbet ve Dağıtım'da ilk eşleşme HÂLÂ bir bağlantı. Komuta bugün rastlantı
     eseri doğru sonuç veriyor ve bu, kapsamsız seçiciyi güvenli yapmıyor;
     bağlantılar geri geldiği gün tehlike de geri gelir. Üretim kodunun
     kapsamsız seçici kullanmadığı ayrıca `test/otonom-serit.test.js` içinde
     kilitli. */
  const $ = belge();
  const enAz = { komuta: 1, sohbet: 2, dagitim: 2 };
  const ilkEsIsim = { komuta: 'section', sohbet: 'a', dagitim: 'a' };
  for (const ad of ['komuta', 'sohbet', 'dagitim']) {
    const hepsi = $(`[data-screen="${ad}"]`);
    assert.ok(hepsi.length >= enAz[ad], `${ad}: beklenenden az yüzey (${hepsi.length})`);
    assert.equal(hepsi.get(0).tagName, ilkEsIsim[ad],
      `${ad}: ilk eşleşme değişti; kapsamsız seçici kuralı yeniden ölçülmeli`);
  }
  /* Kuralın hâlâ yaşadığının ölçüsü: EN AZ BİR ekranda ilk eşleşme bağlantı. */
  const baglantiOncelikli = ['sohbet', 'dagitim'].filter((ad) => $(`[data-screen="${ad}"]`).get(0)?.tagName === 'a');
  assert.ok(baglantiOncelikli.length >= 1,
    'hiçbir ekranda ilk eşleşme artık bağlantı değil: kapsamsız seçici kuralı yeniden değerlendirilmeli');
});

test('⚠️⚠️ `.screen` KAPSAMLI SEÇİCİ GERÇEKTEN EKRAN BÖLÜMÜNÜ BULUYOR', () => {
  const $ = belge();
  for (const ad of ['sohbet', 'dagitim']) {
    const el = $(`.screen[data-screen="${ad}"]`).get(0);
    assert.ok(el, `${ad}: kapsamlı seçici hiçbir şey bulmuyor`);
    assert.equal(el.tagName, 'section', `${ad}: kapsamlı seçici hâlâ bağlantı buluyor`);
  }
});

test('⚠️⚠️ SOHBET DİNLEYİCİSİ EKRANIN İÇİNDEKİ DÜĞMEYİ GÖREBİLİYOR', () => {
  /* Asıl sorunun ta kendisi: dinleyicinin takıldığı elemanın içinde "Sor"
     düğmesi VAR MI. Seçici doğru ama ekran boşsa yine ölü olurdu. */
  const $ = belge();
  const kap = $('.screen[data-screen="sohbet"]');
  assert.equal(kap.find('#sohbetSorBtn').length, 1, '"Sor" düğmesi dinleyicinin kapsamında değil');
  assert.ok(kap.find('#sohbetSoru').length === 1, 'soru alanı kapsamda değil');

  /* Ve kapsamsız seçicinin döndürdüğü elemanda YOK: hata ölçülmüş kalıyor. */
  const yanlis = $('[data-screen="sohbet"]').first();
  assert.equal(yanlis.find('#sohbetSorBtn').length, 0);
});

test('⚠️⚠️ KOMUTA DİNLEYİCİSİ ONAY DÜĞMELERİNİ GÖREBİLİYOR', () => {
  const $ = belge();
  const kap = $('.screen[data-screen="komuta"]');
  assert.ok(kap.length === 1, 'komuta ekran bölümü bulunamadı');
  assert.equal(kap.find('#komutaOnarimBtn').length, 1, 'arıza tarama düğmesi kapsamda değil');
});

/* ───────────────── kural: kapsamsız seçici yasak ───────────────── */

test('⚠️⚠️ HİÇBİR PANEL DOSYASI KAPSAMSIZ `[data-screen]` SEÇİCİSİ KULLANMIYOR', () => {
  const dosyalar = readdirSync(path.join(KOK, 'panel')).filter((f) => f.endsWith('.js'));
  assert.ok(dosyalar.length >= 8, `panel dosyası bulunamadı (${dosyalar.length}); nöbetçi boşa dönüyor`);

  const ihlaller = [];
  let incelenen = 0;
  for (const f of dosyalar) {
    const kod = yorumsuz(oku(path.join('panel', f)));
    /* ⚠️⚠️ DIŞ TIRNAK İLE İÇ TIRNAK FARKLI OLABİLİR ve ilk yazımda bu kaçtı.
       Desen `[^'"`]*` kullanıyordu, yani `'[data-screen="x"]'` gibi İÇİNDE
       çift tırnak taşıyan bir seçici HİÇ EŞLEŞMİYORDU. Sonuç: kural testi
       neredeyse hiçbir şey görmüyordu ve yalnız tırnaksız `.nav a[data-screen]`
       biçimini yakalıyordu. Mutasyonla ölçüldü: yeni bir dosyaya kapsamsız
       seçici eklendiğinde nöbetçi yeşil kalıyordu.
       ⚠️ Şimdi dış tırnak yakalanıyor ve gövde "aynı tırnağa kadar" okunuyor. */
    for (const m of kod.matchAll(/querySelector(?:All)?\(\s*(['"`])((?:(?!\1)[\s\S])*\[data-screen(?:(?!\1)[\s\S])*)\1/g)) {
      const secici = m[2];
      incelenen += 1;
      /* Meşru olan üç biçim:
         1. `.screen` ile başlıyor (ekran bölümünü hedefliyor),
         2. bir alt seçici taşıyor (`[data-screen="x"] .greet` gibi; nav
            bağlantısının içinde o alt eleman yok),
         3. kapsanmış bir kökten çağrılıyor (`_kscr.querySelector(...)`) ve o
            kök zaten `#screens`. */
      const kapsamli = secici.trim().startsWith('.screen')
        /* ⚠️ GEZİNME YÜZEYİNİ BİLEREK HEDEFLEYENLER MEŞRU: `.nav a[data-screen]`
           zaten menü bağlantısını arıyor ve bulduğu şey doğru. Kural "ekran
           bölümünü ararken kapsam ver" diyor, "bu öznitelik hiç kullanılamaz"
           demiyor. */
        /* ⚠️ `pmenu` 10-04'te EKLENDİ ve kuralın kendi gerekçesine uyuyor:
           profil menüsü de bir gezinme yüzeyi, içindeki `a[data-screen]`
           bağlantıları ekran bölümünü değil MENÜ ÖĞESİNİ arıyor ve bulduğu
           şey doğru. Telefon başlık satırının hesap çekmecesi bu menünün
           kendi bağlantılarından türetiliyor (ikinci bir liste yazmamak
           için), o yüzden seçici gerekti. */
        || /^\s*\.(nav|drawer|tabbar|foot|subnav|pmenu)\b/.test(secici)
        || /\[data-screen[^\]]*\]\s+\S/.test(secici)
        || /(?:^|[^.\w])(?:_kscr|_scr|pm)\.querySelector/.test(kod.slice(Math.max(0, m.index - 60), m.index + 20));
      if (!kapsamli) ihlaller.push(`${f}: ${secici}`);
    }
  }
  /* ⚠️ Kural bir şey İNCELEDİ mi: desen bozulduğunda sıfır eşleşmeyle "ihlal
     yok" demek, kontrolün sessizce kapanması olurdu. */
  assert.ok(incelenen >= 8,
    `yalnız ${incelenen} seçici incelendi; desen bozulmuş olabilir`);

  assert.deepEqual(ihlaller, [],
    'Kapsamsız `[data-screen]` seçicisi, ekran yerine NAV BAĞLANTISINI döndürür ve '
    + 'oraya takılan dinleyici hiçbir zaman çalışmaz.\n  ' + ihlaller.join('\n  '));
});

test('⚠️ dinleyici takan iki ekran hâlâ kapsamlı seçici kullanıyor', () => {
  /* Kural testi genel; bu ikisi somut ve geçmişte kırıldı. */
  assert.match(yorumsuz(oku('panel/08g-sohbet.js')),
    /querySelector\('\.screen\[data-screen="sohbet"\]'\)/, 'sohbet dinleyicisi kapsamsız');
  assert.match(yorumsuz(oku('panel/08b-komuta.js')),
    /querySelector\('\.screen\[data-screen="komuta"\]'\)/, 'komuta dinleyicisi kapsamsız');
});
