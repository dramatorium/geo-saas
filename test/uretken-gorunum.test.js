/**
 * ÜRETKEN ARAYÜZ nöbetçileri.
 *
 * ⚠️⚠️⚠️ ASIL İDDİA: MODEL HTML YAZMIYOR, SÖZLÜKTEN SEÇİYOR.
 *    "Üretken arayüz" denince akla gelen şey (modelin HTML üretip ekranda
 *    çalıştırılması) bu üründe yapılamaz: model çıktısı doğrudan HTML olamaz.
 *    Burada olan şey, BİZİM yazdığımız sabit bir bileşen sözlüğünden düzen
 *    seçilmesi. Sözlükte olmayan hiçbir şey ekrana çıkamaz ve çizici
 *    `textContent` kullanıyor, yani metin ne olursa olsun METİN kalıyor.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

import {
  gorunumuDogrula, sayi, sayiMetni, oranla,
  BILESENLER, TONLAR, EYLEMLER, TAVANLAR, BOS_SEBEPLER, YONLER, YUZDE_NOTLARI,
} from '../services/ui/gorunumSemasi.js';
import { taramaGorunumu } from '../services/selfheal/tarama.js';

const KOK = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CIZICI = path.join(KOK, 'panel/08d-uretken.js');

/* ═════════════════ ÇİZİCİYİ GERÇEKTEN ÇALIŞTIRAN KÜÇÜK DOM ═════════════════

   ⚠️⚠️ NEDEN VAR: bu depoda kaynak-grep nöbetçileri ÜÇ KEZ zayıf çıktı, çünkü
      aranan ifade başka bir fonksiyonda da geçiyordu ve mutasyon kaçtı. Çizicide
      asıl sorular davranışsal: "ölçülemeyen nokta çubuk çizdirdi mi", "boşluk
      çizginin üstünden atlandı mı", "sıfır paydada ekrana yüzde yazıldı mı".
      Bunlar metin arayarak sorulamaz. jsdom bu depoda yok, o yüzden çizicinin
      KULLANDIĞI kadar DOM burada elle yazıldı ve panel kaynağı `node:vm` ile
      gerçekten çalıştırılıyor.

   ⚠️ `vm` YALNIZ TESTTE: panel kaynağında `eval`/`new Function` yasağı ayrı bir
      nöbetçiyle duruyor ve bu dosya onu gevşetmiyor. */

class SahteOge {
  constructor(etiket, adAlani) {
    this.tagName = etiket;
    this.namespaceURI = adAlani || null;
    this.childNodes = [];
    this.style = {};
    this.className = '';
    this.oznitelikler = {};
    this._metin = '';
  }

  appendChild(c) { this.childNodes.push(c); return c; }
  setAttribute(ad, deger) { this.oznitelikler[String(ad)] = String(deger); }
  addEventListener() {}
  scrollIntoView() {}

  /* Gerçek DOM davranışı: çocuk varsa metin onlardan toplanır, yoksa kendi
     metni. Ayarlamak çocukları siler (`hedef.textContent = ''` bunu kullanıyor). */
  get textContent() {
    if (this.childNodes.length) return this.childNodes.map((c) => c.textContent).join('');
    return this._metin;
  }

  set textContent(v) { this._metin = String(v); this.childNodes = []; }
}

/** Panel kaynağını çalıştırır ve çizici fonksiyonlarını döndürür. */
function ciziciyiYukle(kaynak = readFileSync(CIZICI, 'utf8')) {
  const cagrilanOznitelikler = [];
  const belge = {
    createElement: (e) => new SahteOge(e, null),
    createElementNS: (ns, e) => new SahteOge(e, ns),
    getElementById: () => null,
  };
  const kum = vm.createContext({ document: belge, cagrilanOznitelikler });
  const disaAc = '\n;({ uretkenCiz: uretkenCiz, ugDugum: ugDugum, ugSvg: ugSvg, UG_SVG_OZNITELIK: UG_SVG_OZNITELIK });';
  return vm.runInContext(kaynak + disaAc, kum);
}

const CIZ = ciziciyiYukle();

/** Doğrulayıcıdan geçirip çizer; kök öğeyi döndürür. */
function ciz(dugumler) {
  const r = gorunumuDogrula(dugumler);
  const hedef = new SahteOge('div');
  CIZ.uretkenCiz(hedef, r.gorunum, { atilan: r.atilan, kirpildi: r.kirpildi });
  return { hedef, dogrulama: r };
}

/**
 * Ağaçtaki tüm öğeleri BELGE SIRASINDA düz listeye açar.
 *
 * ⚠️ SIRA ÖNEMLİ ve ilk yazımda YANLIŞTI: yığından `pop` etmek kardeşleri ters
 *    çeviriyordu, yani "birinci çubuk %100" gibi bir iddia sahte kırmızı
 *    veriyordu. Çocuklar ters sırada yığına konup `pop` ile düzeliyor.
 */
function tumOgeler(kok) {
  const yigin = [kok];
  const cikti = [];
  while (yigin.length) {
    const o = yigin.pop();
    cikti.push(o);
    for (let i = o.childNodes.length - 1; i >= 0; i -= 1) yigin.push(o.childNodes[i]);
  }
  return cikti;
}

const etiketleri = (kok, ad) => tumOgeler(kok).filter((o) => o.tagName === ad);

/* ───────────────── çizicinin sınırı ───────────────── */

test('⚠️⚠️⚠️ ÇİZİCİDE `innerHTML` YOK (dosyanın varlık sebebi)', () => {
  /* Tarifi üreten taraf bir gün model çıktısı taşırsa, `innerHTML` onu
     doğrudan çalışan HTML'e çevirirdi. `textContent` ile metin metin kalır. */
  const src = readFileSync(CIZICI, 'utf8');
  const kod = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
  for (const yasak of ['innerHTML', 'outerHTML', 'insertAdjacentHTML', 'document.write', 'eval(', 'new Function']) {
    assert.ok(!kod.includes(yasak), `üretken çizici ${yasak} kullanıyor`);
  }
  assert.match(kod, /textContent/, 'çizici metni textContent ile yazmıyor');
});

test('⚠️⚠️ ÇİZİCİ ADRES ya da KOD ÇALIŞTIRMIYOR (açık yönlendirme yok)', () => {
  const kod = readFileSync(CIZICI, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  for (const yasak of ['.href =', 'location =', 'location.href', 'setAttribute(\'on', 'javascript:']) {
    assert.ok(!kod.includes(yasak), `çizici adres/kod yolu açıyor: ${yasak}`);
  }
});

test('⚠️⚠️ EYLEM ADLARI SUNUCU VE PANELDE BİREBİR AYNI', () => {
  /* Listede olup panelde karşılığı olmayan ad = tıklanınca hiçbir şey yapmayan
     düğme. Panelde olup listede olmayan ad = üreticinin asla öneremeyeceği
     eylem. İkisi de sessiz kusur. */
  const src = readFileSync(CIZICI, 'utf8');
  const blok = src.slice(src.indexOf('var UGEylemler = {'), src.indexOf('function ugMetin'));
  const panelAdlari = [...blok.matchAll(/^\s{2}(\w+):\s*function/gm)].map((m) => m[1]).sort();
  assert.ok(panelAdlari.length, 'panel eylem listesi ayrıştırılamadı');
  assert.deepEqual(panelAdlari, [...EYLEMLER].sort(), 'sunucu ve panel eylem listeleri ayrışmış');
});

test('⚠️⚠️ HER EYLEM GERÇEKTEN BİR ŞEY YAPIYOR (ad eşleşmesi YETMEZ)', () => {
  /* ⚠️ İLK NÖBETÇİM ZAYIFTI: yalnız sunucu ve panel eylem ADLARININ eşleştiğine
     bakıyordu. `ozOnarimTara` iki listede de vardı ama panelde o adda bir
     fonksiyon HİÇ TANIMLI DEĞİLDİ; düğme tıklanınca sessizce hiçbir şey
     yapıyordu. Bu depoda daha önce de yakalanan sınıf: "kod pakette var" ile
     "kod çağrılıyor" ayrı şeyler. Artık her eylemin gövdesindeki çağrının
     panelde GERÇEKTEN tanımlı olduğu doğrulanıyor. */
  const src = readFileSync(CIZICI, 'utf8');
  const blok = src.slice(src.indexOf('var UGEylemler = {'), src.indexOf('function ugMetin'));
  const govdeler = [...blok.matchAll(/^\s{2}(\w+):\s*function\s*\(\)\s*\{([^}]*(?:\}[^}]*)*?)\},$/gm)];
  assert.equal(govdeler.length, EYLEMLER.length, 'eylem gövdeleri ayrıştırılamadı');

  /* Panelin TÜM parçalarında tanımlı üst düzey fonksiyon adları. */
  const parcalar = readdirSync(path.join(KOK, 'panel')).filter((f) => f.endsWith('.js'));
  const tanimli = new Set();
  for (const f of parcalar) {
    const kaynak = readFileSync(path.join(KOK, 'panel', f), 'utf8');
    for (const m of kaynak.matchAll(/^(?:async\s+)?function\s+(\w+)\s*\(/gm)) tanimli.add(m[1]);
  }

  for (const [, ad, govde] of govdeler) {
    /* ⚠️ YALNIZ ÇIPLAK ÇAĞRILAR: `document.getElementById(...)` bir metot
       çağrısı ve tarayıcının işi; `ozOnarimTara()` ise panelin kendi
       fonksiyonu ve TANIMLI OLMAK ZORUNDA. */
    const cagrilar = [...govde.matchAll(/(?<![.\w$])(\w+)\s*\(/g)].map((m) => m[1])
      .filter((c) => !['if', 'typeof', 'return', 'function', 'while', 'for', 'switch'].includes(c));
    assert.ok(cagrilar.length, `${ad}: gövdesinde hiçbir çağrı yok (hiçbir şey yapmayan düğme)`);
    for (const c of cagrilar) {
      assert.ok(tanimli.has(c), `${ad}: "${c}" panelde hiçbir yerde tanımlı değil (sessizce hiçbir şey yapan düğme)`);
    }
  }
});

test('⚠️⚠️ ÇİZİCİ GERÇEKTEN ÇAĞRILIYOR (tanımlı olmak yetmez)', () => {
  /* Aynı ders: `uretkenCiz` yalnız tanımlanmış olsaydı, üretken arayüz canlı
     pakette DURUYOR ama hiçbir ekranda ÇİZİLMİYOR olurdu. */
  const parcalar = readdirSync(path.join(KOK, 'panel')).filter((f) => f.endsWith('.js') && f !== '08d-uretken.js');
  const cagiran = parcalar.filter((f) => readFileSync(path.join(KOK, 'panel', f), 'utf8').includes('uretkenCiz('));
  assert.ok(cagiran.length, 'üretken çizici hiçbir ekranda çağrılmıyor');
});

/* ───────────────── beyaz liste ───────────────── */

test('⚠️⚠️ SÖZLÜKTE OLMAYAN BİLEŞEN ÇİZİLMİYOR', () => {
  const r = gorunumuDogrula([
    { tur: 'baslik', metin: 'Var' },
    { tur: 'iframe', src: 'https://kotu.example' },
    { tur: 'script', metin: 'alert(1)' },
    { tur: 'html', metin: '<img onerror=alert(1)>' },
  ]);
  assert.equal(r.gorunum.length, 1);
  assert.equal(r.gorunum[0].tur, 'baslik');
  assert.equal(r.atilan, 3, 'atılan düğümler sayılmadı');
});

test('⚠️⚠️ ATILAN DÜĞÜM SESSİZ DEĞİL (eksik kart "veri yok" diye okunmasın)', () => {
  const r = gorunumuDogrula([{ tur: 'bilinmeyen' }]);
  assert.equal(r.atilan, 1);
  assert.equal(r.gorunum.length, 0);
});

test('⚠️ TANINMAYAN ALANLAR ÇIKTIYA GEÇMİYOR', () => {
  const r = gorunumuDogrula([
    { tur: 'paragraf', metin: 'merhaba', onclick: 'alert(1)', href: 'javascript:1', style: 'x' },
  ]);
  assert.deepEqual(Object.keys(r.gorunum[0]).sort(), ['metin', 'tur']);
});

test('⚠️⚠️ DÜĞME EYLEMSİZ ÇİZİLMİYOR, EYLEM ADRES OLAMIYOR', () => {
  const r = gorunumuDogrula([
    { tur: 'dugme', metin: 'Tıkla', href: 'https://kotu.example' },
    { tur: 'dugme', metin: 'Git', eylem: 'olmayanEylem' },
    { tur: 'dugme', metin: 'Onaylar', eylem: 'onaylariAc' },
  ]);
  assert.equal(r.gorunum.length, 1, 'eylemsiz ya da uydurma eylemli düğme çizildi');
  assert.equal(r.gorunum[0].eylem, 'onaylariAc');
  assert.ok(!('href' in r.gorunum[0]));
});

test('⚠️ SERBEST TON/RENK KABUL EDİLMİYOR ama düğüm de atılmıyor', () => {
  const r = gorunumuDogrula([{ tur: 'rozet', metin: 'Durum', ton: 'red; background:url(x)' }]);
  assert.equal(r.gorunum[0].ton, 'notr', 'serbest ton geçti');
  assert.ok(TONLAR.includes(r.gorunum[0].ton));
});

/* ───────────────── tavanlar ───────────────── */

test('⚠️ DERİNLİK TAVANI: sonsuz iç içe düzen çizimi kilitlemesin', () => {
  let derin = { tur: 'paragraf', metin: 'dip' };
  for (let i = 0; i < 20; i += 1) derin = { tur: 'kart', baslik: `k${i}`, cocuklar: [derin] };
  const r = gorunumuDogrula([derin]);
  assert.equal(r.kirpildi, true, 'derinlik kırpılmadı');

  const derinlik = (d, n = 1) => (Array.isArray(d.cocuklar) ? Math.max(...d.cocuklar.map((c) => derinlik(c, n + 1))) : n);
  assert.ok(derinlik(r.gorunum[0]) <= TAVANLAR.derinlik, 'derinlik tavanı aşıldı');
});

test('⚠️ DÜĞÜM TAVANI uygulanıyor ve kırpıldığı söyleniyor', () => {
  const cok = Array.from({ length: 200 }, (_, i) => ({ tur: 'paragraf', metin: `p${i}` }));
  const r = gorunumuDogrula(cok);
  assert.equal(r.gorunum.length, TAVANLAR.dugum);
  assert.equal(r.kirpildi, true);
});

test('metin ve madde uzunlukları kırpılıyor', () => {
  const r = gorunumuDogrula([
    { tur: 'paragraf', metin: 'a'.repeat(5000) },
    { tur: 'liste', maddeler: Array.from({ length: 50 }, (_, i) => `m${i}`) },
  ]);
  assert.equal(r.gorunum[0].metin.length, TAVANLAR.metin);
  assert.equal(r.gorunum[1].maddeler.length, TAVANLAR.madde);
});

test('dizi olmayan girdi çökmüyor', () => {
  for (const kotu of [null, undefined, 'metin', 42, {}]) {
    const r = gorunumuDogrula(kotu);
    assert.deepEqual(r.gorunum, []);
  }
});

/* ───────────────── gerçek üretici ───────────────── */

test('öz-onarım raporu geçerli bir görünüm üretiyor', () => {
  const r = taramaGorunumu({
    pencereSaat: 6,
    bulgular: [{
      kod: 'KOTA_BITTI', care: 'IC_DUGME',
      baslik: 'openai: kota doldu', ayrinti: 'Geçici olarak devre dışı bırakılabilir.',
      olcum: { toplam: 20, kota: 15 },
    }],
    acilanOneri: [{ onayId: 'o1' }],
  });
  assert.equal(r.atilan, 0, 'kendi ürettiğimiz görünüm doğrulayıcıdan düştü');
  const turler = r.gorunum.map((d) => d.tur);
  assert.ok(turler.includes('kart'));
  assert.ok(turler.includes('dugme'));

  const kart = r.gorunum.find((d) => d.tur === 'kart');
  assert.ok(kart.cocuklar.some((c) => c.tur === 'olcum'), 'ölçüm bileşeni yok');
  const olcum = kart.cocuklar.find((c) => c.tur === 'olcum');
  assert.match(olcum.not, /son 6 saat/, 'ölçümün yanında pencere yazmıyor');
});

test('⚠️ BULGU YOKKEN görünüm "sağlıklı" demiyor', () => {
  const r = taramaGorunumu({ pencereSaat: 6, bulgular: [], not: 'Bilinen bir arıza örüntüsü görülmedi. Bu, sistemin sorunsuz olduğu anlamına gelmez.' });
  const metinler = r.gorunum.map((d) => d.metin).join(' ');
  assert.match(metinler, /sorunsuz olduğu anlamına gelmez/);
});

test('sözlük ve tavanlar donuk (kazara değişmesin)', () => {
  assert.throws(() => { BILESENLER.yeni = {}; }, TypeError);
  assert.throws(() => { TAVANLAR.dugum = 9999; }, TypeError);
});

/* ════════════════════ SAYI TAŞIYAN BİLEŞENLER ════════════════════

   ⚠️⚠️ BU BÖLÜMÜN TAMAMI TEK BİR İDDİAYI KORUYOR: SAYI UYDURULMUYOR.
      Ölçülemeyen nokta 0 olarak çizilmiyor, sıfır paydada yüzde
      hesaplanmıyor, negatif değer "eksik" diye gizlenmiyor, "veri yok" ile
      "ölçülemedi" tek kutuya girmiyor. */

/* ───────── sayıya zorlama ───────── */

test('⚠️⚠️ `sayi` YOKTAN SAYI ÜRETMİYOR (düz `Number()` üretirdi)', () => {
  /* Bu üçü tam olarak `Number()` kullanılsaydı sessizce sayıya dönerdi:
     `Number([])` 0, `Number(true)` 1, `Number('  ')` 0. Hepsi ölçülmemiş bir
     yeri ölçülmüş göstermek olurdu. */
  for (const kotu of [[], true, false, '  ', {}, null, undefined, NaN, Infinity, -Infinity, '12abc']) {
    assert.equal(sayi(kotu), null, `"${String(kotu)}" sayıya çevrildi`);
  }
  assert.equal(sayi(0), 0);
  assert.equal(sayi(-4), -4);
  assert.equal(sayi('7.5'), 7.5);
});

test('⚠️ VİRGÜLLÜ DİZE TAHMİN EDİLMİYOR ("1,500" iki şey olabilir)', () => {
  assert.equal(sayi('1,5'), null);
  assert.equal(sayi('1,500'), null);
});

test('sayı metni ICU\'ya bağlı değil ve üstel gösterime düşmüyor', () => {
  assert.equal(sayiMetni(7.25), '7,25');
  assert.equal(sayiMetni(7.256), '7,26');
  assert.equal(sayiMetni(0), '0');
  assert.equal(sayiMetni(12), '12');
  assert.ok(!/e\+/i.test(sayiMetni(1e21)), 'üstel gösterim ekrana çıkıyor');
  assert.equal(sayiMetni(NaN), null);
});

/* ───────── ölçek ───────── */

test('⚠️⚠️ ÖLÇEK EN BÜYÜĞE GÖRE ve TABANI SIFIR (min-max değil)', () => {
  /* Min-max normalleştirmede 1000/1001/1002 dizisi 0 / 0,5 / 1 olurdu, yani
     binde birlik bir değişim uçurum gibi çizilirdi. Sıfır tabanlı ölçekte üçü
     de birbirine yakın kalıyor, çünkü gerçekten yakınlar. */
  const o = oranla([1000, 1001, 1002]);
  assert.ok(o[0] > 0.99, `en küçük değer sıfıra itilmiş: ${o[0]}`);
  assert.equal(o[2], 1);
  assert.ok(o[2] - o[0] < 0.01, 'küçük değişim büyük gösteriliyor');

  assert.deepEqual(oranla([0, 5, 10]), [0, 0.5, 1]);
});

test('⚠️⚠️ `null` ORANLANMIYOR, 0 DA OLMUYOR', () => {
  assert.deepEqual(oranla([10, null, 5]), [1, null, 0.5]);
});

test('⚠️ EN BÜYÜK 0 İKEN BÖLME YAPILMIYOR (0/0 = NaN, NaN da 0 px olur)', () => {
  const o = oranla([0, 0, 0]);
  assert.deepEqual(o, [0, 0, 0]);
  assert.ok(o.every((x) => Number.isFinite(x)), 'NaN üretildi');
});

/* ───────── tablo ───────── */

const TABLO = {
  tur: 'tablo',
  baslik: 'Motor başına anılma',
  basliklar: ['Motor', 'Sayı', 'Not'],
  satirlar: [['ChatGPT', 12, 'ölçüldü'], ['Gemini', null, 'bekliyor'], ['Perplexity', 7.25, '']],
};

test('⚠️ TABLO satır/sütun tavanı UYGULANIYOR ve kırpıldığı söyleniyor', () => {
  const cokSatir = {
    tur: 'tablo', basliklar: ['a', 'b'],
    satirlar: Array.from({ length: 500 }, (_, i) => [i, i]),
  };
  const r = gorunumuDogrula([cokSatir]);
  assert.ok(r.gorunum[0].satirlar.length <= TAVANLAR.satir, `satır tavanı aşıldı: ${r.gorunum[0].satirlar.length}`);
  assert.equal(r.kirpildi, true, 'satır kırpıldığı söylenmedi');

  const cokSutun = {
    tur: 'tablo',
    basliklar: Array.from({ length: 40 }, (_, i) => `s${i}`),
    satirlar: [Array.from({ length: 40 }, (_, i) => i)],
  };
  const r2 = gorunumuDogrula([cokSutun]);
  assert.ok(r2.gorunum[0].basliklar.length <= TAVANLAR.sutun, 'sütun tavanı aşıldı');
  assert.equal(r2.kirpildi, true);
});

test('⚠️⚠️ TOPLAM HÜCRE BÜTÇESİ VAR (60 düğüm x 20 satır tarayıcıyı kilitler)', () => {
  /* Düğüm tavanı bir tabloyu TEK düğüm sayıyor; bütçe olmasa 40 tablo x 20
     satır x 6 sütun = 4.800 hücre çizilirdi. */
  const cokTablo = Array.from({ length: 40 }, () => ({
    tur: 'tablo',
    basliklar: ['a', 'b', 'c', 'd', 'e', 'f'],
    satirlar: Array.from({ length: 20 }, (_, i) => [i, i, i, i, i, i]),
  }));
  const r = gorunumuDogrula(cokTablo);
  const hucre = r.gorunum.reduce((t, d) => t + d.satirlar.length * d.basliklar.length, 0);
  assert.ok(hucre <= TAVANLAR.toplamHucre, `hücre bütçesi aşıldı: ${hucre}`);
  assert.equal(r.kirpildi, true, 'bütçe kırpması söylenmedi');
});

test('⚠️⚠️ SAYISAL SÜTUN HEPSİ SAYI OLUNCA İŞARETLENİYOR (biri bile metinse hayır)', () => {
  const r = gorunumuDogrula([TABLO]);
  assert.deepEqual(r.gorunum[0].sayisalSutunlar, [false, true, false]);

  /* Tek metin hücresi sütunu sayısal olmaktan çıkarıyor: sağa yaslanmış bir
     metin, sayı sütunu gibi okunur. */
  const karisik = { tur: 'tablo', basliklar: ['x'], satirlar: [[1], ['bilinmiyor'], [3]] };
  assert.deepEqual(gorunumuDogrula([karisik]).gorunum[0].sayisalSutunlar, [false]);
});

test('⚠️⚠️ TABLODA ÖLÇÜLEMEYEN HÜCRE 0 OLMUYOR, BOŞ KALIYOR ve SAYILIYOR', () => {
  const r = gorunumuDogrula([TABLO]);
  const d = r.gorunum[0];
  assert.equal(d.satirlar[1][1], '', 'eksik hücreye değer uyduruldu');
  assert.notEqual(d.satirlar[1][1], '0', 'eksik hücre 0 yazıldı');
  assert.equal(d.eksikHucre, 2, 'eksik hücre sayılmadı');
});

test('⚠️ BAŞLIKSIZ ya da SATIRSIZ TABLO ÇİZİLMİYOR (boş çerçeve "yükleniyor" gibi okunur)', () => {
  const r = gorunumuDogrula([
    { tur: 'tablo', basliklar: ['a', 'b'], satirlar: [] },
    { tur: 'tablo', basliklar: [], satirlar: [[1, 2]] },
    { tur: 'tablo', baslik: 'Yalnız başlık' },
  ]);
  assert.equal(r.gorunum.length, 0, 'gövdesiz tablo çizildi');
  assert.equal(r.atilan, 3);
});

test('⚠️ TABLO ÇİZİMİ: sayı sütunu sağa yaslı ve `tabular-nums`', () => {
  const { hedef } = ciz([TABLO]);
  const basliklar = etiketleri(hedef, 'th');
  assert.equal(basliklar.length, 3);
  assert.equal(basliklar[1].style.textAlign, 'right', 'sayı sütunu sağa yaslanmadı');
  assert.equal(basliklar[0].style.textAlign, 'left');

  const hucreler = etiketleri(hedef, 'td');
  const sayiHucreleri = hucreler.filter((h) => h.style.textAlign === 'right');
  assert.equal(sayiHucreleri.length, 3, 'sayı sütununun hücreleri hizalanmadı');
  assert.ok(sayiHucreleri.every((h) => h.style.fontVariantNumeric === 'tabular-nums'),
    'sayı hücrelerine tabular-nums verilmedi');
  /* Metin sütunu tabular-nums ALMIYOR: aldığında metin sayı gibi okunuyor. */
  const metinHucresi = hucreler.find((h) => h.textContent === 'ChatGPT');
  assert.equal(metinHucresi.style.fontVariantNumeric, 'normal');
});

test('⚠️ TABLO ÇİZİMİ: ölçülemeyen hücre ekranda da boş ve sayısı yazıyor', () => {
  const { hedef } = ciz([TABLO]);
  const bosHucre = etiketleri(hedef, 'td').filter((h) => h.textContent === '');
  assert.equal(bosHucre.length, 2);
  assert.ok(bosHucre.every((h) => h.style.background), 'eksik hücre komşusundan ayırt edilmiyor');
  assert.match(hedef.textContent, /2 hücre ölçülemedi/);
  assert.ok(!/\b0\b/.test(bosHucre[0].textContent), 'eksik hücreye 0 yazıldı');
});

test('⚠️ TABLO DAR EKRANDA SAYFAYI TAŞIRMIYOR (yatay kaydırma sarmalayıcıda)', () => {
  const { hedef } = ciz([TABLO]);
  const kaydiran = tumOgeler(hedef).filter((o) => o.style.overflowX === 'auto');
  assert.equal(kaydiran.length, 1, 'tabloda yatay kaydırma sarmalayıcısı yok');
  assert.equal(kaydiran[0].style.maxWidth, '100%');
});

/* ───────── çubuk grafik ───────── */

const GRAFIK = {
  tur: 'sutunGrafik', baslik: 'Motorlar', birim: 'anılma',
  seri: [{ etiket: 'ChatGPT', deger: 10 }, { etiket: 'Gemini', deger: null }, { etiket: 'Perplexity', deger: 5 }],
};

test('⚠️⚠️ ÇUBUK: ÖLÇÜLEMEYEN NOKTA 0 GENİŞLİKTE ÇİZİLMİYOR, ATLANIYOR ve SAYILIYOR', () => {
  const r = gorunumuDogrula([GRAFIK]);
  const d = r.gorunum[0];
  assert.equal(d.seri[1].oran, null, 'eksik nokta oranlandı');
  assert.notEqual(d.seri[1].oran, 0, 'eksik nokta 0 olarak çizilecek');
  assert.equal(d.seri[1].deger, null);
  assert.equal(d.eksik, 1, 'eksik nokta sayılmadı');
});

test('⚠️⚠️ ÇUBUK ÇİZİMİ: eksik noktaya ray/dolgu YOK, yerine sebebi yazıyor', () => {
  const { hedef } = ciz([GRAFIK]);
  /* Genişliği yüzde olan öğe = çubuk dolgusu. İki ölçülen nokta var, üç değil. */
  const dolgular = tumOgeler(hedef).filter((o) => typeof o.style.width === 'string' && o.style.width.endsWith('%'));
  assert.equal(dolgular.length, 2, `eksik nokta da çubuk çizdirdi (${dolgular.length})`);
  assert.deepEqual(dolgular.map((x) => x.style.width), ['100%', '50%']);
  assert.match(hedef.textContent, /ölçülemedi/);
  assert.match(hedef.textContent, /1 nokta ölçülemedi/);
});

test('⚠️ SIFIR DEĞERLİ ÇUBUK GÖRÜNÜR KALIYOR ("hiç çizilmemiş" ile karışmasın)', () => {
  const { hedef } = ciz([{ tur: 'sutunGrafik', seri: [{ etiket: 'a', deger: 0 }, { etiket: 'b', deger: 4 }] }]);
  const dolgular = tumOgeler(hedef).filter((o) => typeof o.style.width === 'string' && o.style.width.endsWith('%'));
  assert.equal(dolgular[0].style.width, '0%');
  assert.equal(dolgular[0].style.minWidth, '2px', 'sıfır ölçüm görünmez oluyor');
});

test('⚠️⚠️ NEGATİF DEĞER AÇIKÇA REDDEDİLİYOR (bu sözlükte negatif eksen yok)', () => {
  /* ⚠️ Yalnız o noktayı atmak DAHA KÖTÜ olurdu: değer ÖLÇÜLDÜ, okuyucu onu
     "ölçülemedi" diye okurdu. Bileşenin tamamı düşüyor ve `atilan` sayıyor. */
  const r = gorunumuDogrula([
    { tur: 'sutunGrafik', seri: [{ etiket: 'a', deger: 5 }, { etiket: 'b', deger: -2 }] },
    { tur: 'zamanSerisi', noktalar: [3, -1, 4] },
  ]);
  assert.equal(r.gorunum.length, 0, 'negatif değerli grafik çizildi');
  assert.equal(r.atilan, 2, 'reddedilen grafik sayılmadı');
});

test('⚠️ ETİKETSİZ ÇUBUK BÜTÜN BİLEŞENİ DÜŞÜRÜYOR (sessizce seri değişmesin)', () => {
  const r = gorunumuDogrula([{ tur: 'sutunGrafik', seri: [{ etiket: 'a', deger: 1 }, { deger: 2 }] }]);
  assert.equal(r.gorunum.length, 0);
  assert.equal(r.atilan, 1);
});

test('⚠️ HEPSİ ÖLÇÜLEMEYEN GRAFİK ÇİZİLMİYOR (boş eksen bir sonuç değil)', () => {
  const r = gorunumuDogrula([
    { tur: 'sutunGrafik', seri: [{ etiket: 'a', deger: null }, { etiket: 'b', deger: null }] },
    { tur: 'zamanSerisi', noktalar: [null, null, null] },
  ]);
  assert.equal(r.gorunum.length, 0);
});

test('⚠️ ÇUBUK SAYISI TAVANLI', () => {
  const cok = { tur: 'sutunGrafik', seri: Array.from({ length: 90 }, (_, i) => ({ etiket: `e${i}`, deger: i + 1 })) };
  const r = gorunumuDogrula([cok]);
  assert.ok(r.gorunum[0].seri.length <= TAVANLAR.cubuk, `çubuk tavanı aşıldı: ${r.gorunum[0].seri.length}`);
  assert.equal(r.kirpildi, true);
});

test('⚠️ ÇUBUK GRAFİĞİ SVG/CANVAS KULLANMIYOR (div genişliği yeterli, kaçış gerekmiyor)', () => {
  const { hedef } = ciz([GRAFIK]);
  const yabanci = tumOgeler(hedef).filter((o) => o.namespaceURI || o.tagName === 'canvas');
  assert.deepEqual(yabanci, [], 'çubuk grafiği SVG/canvas çizdi');
});

/* ───────── zaman serisi ───────── */

const SERI = { tur: 'zamanSerisi', baslik: 'Haftalık', birim: 'anılma', noktalar: [4, 8, null, 6, 10] };

test('⚠️⚠️ ZAMAN SERİSİ: eksik nokta dizide KALIYOR (atmak sahte süreklilik üretir)', () => {
  const d = gorunumuDogrula([SERI]).gorunum[0];
  assert.equal(d.oranlar.length, 5, 'eksik nokta diziden atıldı');
  assert.equal(d.oranlar[2], null);
  assert.equal(d.eksik, 1);
});

test('⚠️⚠️ ZAMAN SERİSİ ÇİZİMİ: BOŞLUK BOŞLUK KALIYOR, çizgi üstünden atlamıyor', () => {
  /* Eksik noktanın iki yanı TEK bir çizgiyle birleşirse, ölçülmemiş aralık için
     bir eğim uydurulmuş olur. İki ayrı parça = iki ayrı polyline. */
  const { hedef } = ciz([SERI]);
  const parcalar = etiketleri(hedef, 'polyline');
  assert.equal(parcalar.length, 2, `boşluk çizginin üstünden atlandı (${parcalar.length} parça)`);
  assert.match(hedef.textContent, /1 nokta ölçülemedi/);
});

test('⚠️ ZAMAN SERİSİ: `viewBox` SABİT ve tarifle değişmiyor', () => {
  const { hedef } = ciz([SERI]);
  const svg = etiketleri(hedef, 'svg');
  assert.equal(svg.length, 1);
  assert.equal(svg[0].oznitelikler.viewBox, '0 0 100 30');
  assert.equal(svg[0].namespaceURI, 'http://www.w3.org/2000/svg');

  /* Tarif `viewBox` göndermeye çalışsa bile çıktıya geçmiyor. */
  const kotu = ciz([{ ...SERI, viewBox: '0 0 99999 1', points: '0,0' }]);
  assert.equal(etiketleri(kotu.hedef, 'svg')[0].oznitelikler.viewBox, '0 0 100 30');
});

test('⚠️ ZAMAN SERİSİ SAYILARI METİN OLARAK DA YAZIYOR (grafik görülemese de okunsun)', () => {
  const { hedef } = ciz([SERI]);
  assert.match(hedef.textContent, /En yüksek: 10 anılma/);
  assert.match(hedef.textContent, /En düşük: 4 anılma/);
  /* Son ELEMAN değil, son ÖLÇÜLEN değer. */
  assert.match(hedef.textContent, /Son ölçülen: 10 anılma/);
  const svg = etiketleri(hedef, 'svg')[0];
  assert.match(svg.oznitelikler['aria-label'], /En yüksek 10/);
});

test('⚠️ SERİ TAVANI AŞILINCA SON N NOKTA TUTULUYOR (baştan değil sondan)', () => {
  const uzun = { tur: 'zamanSerisi', noktalar: Array.from({ length: 200 }, (_, i) => i + 1) };
  const d = gorunumuDogrula([uzun]).gorunum[0];
  assert.equal(d.oranlar.length, TAVANLAR.nokta);
  /* Son değer 200 olmalı; baştan kesilseydi 60 olurdu (bugünü atıp geçmişi
     göstermek bir zaman serisinde yanlış tarafı kesmektir). */
  assert.equal(d.sonDeger, '200');
  assert.equal(d.enBuyuk, '200');
});

/* ───────── karşılaştırma ───────── */

test('⚠️⚠️⚠️ SIFIR PAYDADA YÜZDE "hesaplanamaz", Infinity ya da %0 DEĞİL', () => {
  const d = gorunumuDogrula([{ tur: 'karsilastirma', etiket: 'Anılma', onceki: 0, sonraki: 5 }]).gorunum[0];
  assert.equal(d.yuzde, null, 'sıfır paydada yüzde üretildi');
  assert.equal(d.yuzdeNotu, 'hesaplanamaz');
  assert.ok(YUZDE_NOTLARI.includes(d.yuzdeNotu));
  /* Mutlak fark hâlâ anlamlı ve veriliyor. */
  assert.equal(d.fark, '+5');

  const yazi = JSON.stringify(d);
  assert.ok(!/Infinity|NaN/.test(yazi), `çıktıda hesaplanamayan sayı var: ${yazi}`);
});

test('⚠️⚠️ SIFIR PAYDA EKRANA DA SAYI BASMIYOR', () => {
  const { hedef } = ciz([{ tur: 'karsilastirma', etiket: 'Anılma', onceki: 0, sonraki: 5 }]);
  assert.ok(!hedef.textContent.includes('%'), `ekrana yüzde yazıldı: ${hedef.textContent}`);
  assert.ok(!/Infinity|NaN/.test(hedef.textContent));
  assert.match(hedef.textContent, /hesaplanamaz/);
});

test('⚠️⚠️ NEGATİF PAYDADA DA YÜZDE HESAPLANMIYOR (işaret ters döner)', () => {
  /* -10'dan -5'e çıkmak bir İYİLEŞME, ama ham formül %-50 verir ve "yarı yarıya
     düştü" diye okunur. */
  const d = gorunumuDogrula([{ tur: 'karsilastirma', etiket: 'Bakiye', onceki: -10, sonraki: -5 }]).gorunum[0];
  assert.equal(d.yuzde, null);
  assert.equal(d.yuzdeNotu, 'hesaplanamaz');
  assert.equal(d.fark, '+5');
  assert.equal(d.yon, 'artis');
});

test('normal karşılaştırmada fark işaretli, yüzde işaretsiz ve yön ayrı alanda', () => {
  const d = gorunumuDogrula([{ tur: 'karsilastirma', etiket: 'Anılma', onceki: 4, sonraki: 5 }]).gorunum[0];
  assert.equal(d.fark, '+1');
  assert.equal(d.yuzde, '25');
  assert.equal(d.yon, 'artis');
  assert.equal(d.yuzdeNotu, null);

  const azalan = gorunumuDogrula([{ tur: 'karsilastirma', etiket: 'Hata', onceki: 8, sonraki: 6 }]).gorunum[0];
  assert.equal(azalan.fark, '-2');
  assert.equal(azalan.yuzde, '25');
  assert.equal(azalan.yon, 'azalis');
});

test('⚠️ FARK ve YÜZDE OKUNURKEN BİRLEŞMİYOR (yan yana iki sayı tek sayı gibi okunur)', () => {
  /* Önizlemede ölçüldü: rozetteki iki span görsel olarak boşlukla ayrılıyordu
     ama METİN okuması boşluk görmüyor ve "+6" ile "%33,33" birleşip
     "+6%33,33" oluyordu. Ekran okuyucu da bu okumayı yapıyor. Parantez ayırıcı
     görsel değil YAPISAL, o yüzden burada kilitli. */
  const { hedef } = ciz([{ tur: 'karsilastirma', etiket: 'Anılma', onceki: 4, sonraki: 5 }]);
  assert.match(hedef.textContent, /\+1\(%25 artış\)/, `fark ve yüzde ayrışmıyor: ${hedef.textContent}`);

  const sifir = ciz([{ tur: 'karsilastirma', etiket: 'Anılma', onceki: 0, sonraki: 5 }]);
  assert.match(sifir.hedef.textContent, /\+5\(yüzde değişim hesaplanamaz\)/);
});

test('⚠️⚠️ TEK UÇ ÖLÇÜLEMEDİYSE "ölçülemedi" deniyor, fark uydurulmuyor', () => {
  const d = gorunumuDogrula([{ tur: 'karsilastirma', etiket: 'Anılma', onceki: 4, sonraki: null }]).gorunum[0];
  assert.equal(d.fark, null, 'ölçülemeyen uçtan fark üretildi');
  assert.equal(d.yuzde, null);
  assert.equal(d.yuzdeNotu, 'olculemedi');
  assert.equal(d.yon, null);

  const { hedef } = ciz([{ tur: 'karsilastirma', etiket: 'Anılma', onceki: 4, sonraki: null }]);
  assert.match(hedef.textContent, /ölçülemedi/);
  assert.ok(!hedef.textContent.includes('%'));
});

test('⚠️ İKİ UCU DA ÖLÇÜLEMEYEN KARŞILAŞTIRMA ÇİZİLMİYOR (doğru bileşen bosDurum)', () => {
  const r = gorunumuDogrula([
    { tur: 'karsilastirma', etiket: 'Anılma' },
    { tur: 'karsilastirma', onceki: 1, sonraki: 2 },
  ]);
  assert.equal(r.gorunum.length, 0);
  assert.equal(r.atilan, 2);
});

test('⚠️⚠️ YÖN KENDİLİĞİNDEN RENKLENMİYOR (artış her zaman iyi değil)', () => {
  /* `iyiYon` söylenmediyse renk nötr; söylendiyse aynı yön iyi, ters yön kötü. */
  const notr = ciz([{ tur: 'karsilastirma', etiket: 'Anılma', onceki: 4, sonraki: 8 }]);
  const iyi = ciz([{ tur: 'karsilastirma', etiket: 'Anılma', onceki: 4, sonraki: 8, iyiYon: 'artis' }]);
  const kotu = ciz([{ tur: 'karsilastirma', etiket: 'Hata', onceki: 4, sonraki: 8, iyiYon: 'azalis' }]);

  const rozet = (c) => tumOgeler(c.hedef).find((o) => o.style.borderRadius === '999px' && o.style.background);
  assert.equal(rozet(notr).style.color, 'var(--sub)', 'yön beyan edilmeden renklendi');
  assert.equal(rozet(iyi).style.color, 'var(--pos)');
  assert.equal(rozet(kotu).style.color, 'var(--neg)');

  /* Uydurma yön değeri sessizce düşüyor, düğüm ayakta kalıyor. */
  const uydurma = gorunumuDogrula([{ tur: 'karsilastirma', etiket: 'x', onceki: 1, sonraki: 2, iyiYon: 'yukari' }]);
  assert.ok(!('iyiYon' in uydurma.gorunum[0]));
  assert.ok(YONLER.every((y) => typeof y === 'string'));
});

/* ───────── boş durum ───────── */

test('⚠️⚠️⚠️ "VERİ YOK" ile "ÖLÇÜLEMEDİ" AYRI CÜMLE (birleştirilirse arıza temiz sonuç sanılır)', () => {
  const yok = ciz([{ tur: 'bosDurum', baslik: 'Anılma', sebep: 'veriYok' }]);
  const olcum = ciz([{ tur: 'bosDurum', baslik: 'Anılma', sebep: 'olculemedi' }]);
  assert.notEqual(yok.hedef.textContent, olcum.hedef.textContent, 'iki boş durum aynı cümleyi yazıyor');
  assert.match(yok.hedef.textContent, /kayıt bulunmadı/);
  assert.match(olcum.hedef.textContent, /Ölçüm yapılamadı/);
  assert.ok(!/Ölçüm yapılamadı/.test(yok.hedef.textContent));
});

test('⚠️⚠️ SEBEPSİZ ya da UYDURMA SEBEPLİ BOŞ DURUM REDDEDİLİYOR (varsayılana düşmüyor)', () => {
  /* Ton kozmetik olduğu için varsayılana düşüyor; sebep İDDİANIN KENDİSİ,
     düşemez. Uydurma bir sebebi "veri yok" saymak, ölçülemeyeni ölçülmüş
     göstermek olurdu. */
  const r = gorunumuDogrula([
    { tur: 'bosDurum', baslik: 'a' },
    { tur: 'bosDurum', baslik: 'b', sebep: 'bosVer' },
    { tur: 'bosDurum', baslik: 'c', sebep: 'veriYok' },
  ]);
  assert.equal(r.gorunum.length, 1, 'sebepsiz boş durum çizildi');
  assert.equal(r.gorunum[0].sebep, 'veriYok');
  assert.equal(r.atilan, 2);
  assert.deepEqual([...BOS_SEBEPLER], ['veriYok', 'olculemedi']);
});

/* ───────── çizicinin sınırı, yeni bileşenlerde de ───────── */

test('⚠️⚠️ HER BİLEŞEN GERÇEKTEN ÇİZİLİYOR (sözlükte olup panelde olmayan tür = sessiz boşluk)', () => {
  const ornekler = {
    baslik: { metin: 'B' },
    paragraf: { metin: 'P' },
    rozet: { metin: 'R', ton: 'iyi' },
    olcum: { etiket: 'E', deger: '1' },
    liste: { maddeler: ['m'] },
    kart: { baslik: 'K', cocuklar: [{ tur: 'paragraf', metin: 'i' }] },
    dugme: { metin: 'D', eylem: EYLEMLER[0] },
    uyari: { metin: 'U', ton: 'uyari' },
    tablo: { basliklar: ['a'], satirlar: [[1]] },
    sutunGrafik: { seri: [{ etiket: 'a', deger: 1 }] },
    zamanSerisi: { noktalar: [1, 2] },
    karsilastirma: { etiket: 'E', onceki: 1, sonraki: 2 },
    bosDurum: { sebep: 'veriYok' },
  };
  assert.deepEqual(Object.keys(ornekler).sort(), Object.keys(BILESENLER).sort(),
    'sözlükte olan bir bileşen için burada örnek yok');

  for (const [tur, alanlar] of Object.entries(ornekler)) {
    const dogrulanmis = gorunumuDogrula([{ tur, ...alanlar }]);
    assert.equal(dogrulanmis.gorunum.length, 1, `${tur}: doğrulayıcıdan düştü`);
    const el = CIZ.ugDugum(dogrulanmis.gorunum[0]);
    assert.ok(el, `${tur}: çizici bu türü tanımıyor (ekranda sessizce kaybolur)`);
    assert.ok(el.tagName, `${tur}: öğe üretilmedi`);
  }
});

test('⚠️⚠️ PANELDE SÖZLÜK DIŞI ÇİZİM DALI YOK (ikinci, doğrulanmamış yol açılmasın)', () => {
  /* ⚠️⚠️ MUTASYONLA ÖLÇÜLDÜ: `ugDugum`a sözlükte olmayan bir tür için dal
     eklediğimde bütün süit YEŞİL kaldı. Bir önceki testin sorusu tek yönlüydü
     ("sözlükteki her tür çiziliyor mu"); ters yön sorulmuyordu. Sözlükte
     olmayan bir çizim dalı en iyi ihtimalle ölü kod, en kötüsünde
     doğrulayıcıdan geçmemiş ikinci bir yol.
     ⚠️ Arama `ugDugum` GÖVDESİNE daraltıldı: bu depoda kaynak-grep nöbetçileri
        üç kez zayıf çıktı, çünkü aranan ifade başka bir fonksiyonda da
        geçiyordu. */
  const kaynak = readFileSync(CIZICI, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  const bas = kaynak.indexOf('function ugDugum(d) {');
  assert.ok(bas >= 0, 'ugDugum bulunamadı');
  const son = kaynak.indexOf('\n}', bas);
  assert.ok(son > bas, 'ugDugum gövdesi kapanmıyor');
  const govde = kaynak.slice(bas, son);

  const dallar = [...govde.matchAll(/d\.tur === '(\w+)'/g)].map((m) => m[1]).sort();
  assert.deepEqual([...new Set(dallar)], Object.keys(BILESENLER).sort(),
    'çizicideki tür dalları ile sözlük ayrışmış');

  /* Davranış tarafı: uydurma tür hiçbir öğe üretmiyor. */
  for (const uydurma of ['iframe', 'script', 'zamanSerisi2', 'html', '']) {
    assert.equal(CIZ.ugDugum({ tur: uydurma, metin: 'x' }), null, `${uydurma} çizildi`);
  }
});

test('⚠️⚠️ PANELDE İKİNCİ KAPI: tanınmayan boş-durum sebebi ÇİZİLMİYOR', () => {
  /* ⚠️⚠️ MUTASYONLA ÖLÇÜLDÜ: panelin `if (!cumle) return null` kapısını
     "varsayılana düş" hâline getirdiğimde süit YEŞİL kaldı, çünkü doğrulayıcı
     bozuk sebebi zaten düşürüyor ve panele hiç ulaşmıyordu. Kapının kendisi
     DOĞRUDAN sınanmadıkça, ilk kapı bir gün gevşediğinde ikinci kapı da yok
     demektir. Bu yüzden çizici burada doğrulayıcısız çağrılıyor. */
  assert.equal(CIZ.ugDugum({ tur: 'bosDurum', baslik: 'x', sebep: 'bosVer' }), null,
    'panel uydurma sebebi çizdi');
  assert.equal(CIZ.ugDugum({ tur: 'bosDurum', baslik: 'x' }), null, 'panel sebepsiz boş durumu çizdi');
  assert.ok(CIZ.ugDugum({ tur: 'bosDurum', sebep: 'olculemedi' }), 'geçerli sebep de çizilmiyor');
});

test('⚠️⚠️ METİN HER BİLEŞENDE METİN KALIYOR (çizim boyunca HTML\'e dönmüyor)', () => {
  const zehir = '<img src=x onerror=alert(1)>';
  const { hedef } = ciz([
    { tur: 'tablo', baslik: zehir, basliklar: [zehir], satirlar: [[zehir]] },
    { tur: 'sutunGrafik', baslik: zehir, birim: zehir, seri: [{ etiket: zehir, deger: 3 }] },
    { tur: 'zamanSerisi', baslik: zehir, noktalar: [1, 2] },
    { tur: 'karsilastirma', etiket: zehir, oncekiEtiket: zehir, onceki: 1, sonraki: 2 },
    { tur: 'bosDurum', baslik: zehir, aciklama: zehir, sebep: 'veriYok' },
  ]);
  /* Metin AYNEN duruyor, yani ayrıştırılmadı; ve hiçbir öğe `on...` özniteliği
     ya da adres taşımıyor. */
  assert.ok(hedef.textContent.includes(zehir), 'metin dönüştürüldü');
  for (const o of tumOgeler(hedef)) {
    for (const ad of Object.keys(o.oznitelikler)) {
      assert.ok(!/^on/i.test(ad), `öğeye olay özniteliği yazıldı: ${ad}`);
      assert.ok(!['href', 'xlink:href', 'src', 'style'].includes(ad), `tehlikeli öznitelik: ${ad}`);
    }
  }
});

test('⚠️⚠️ SVG ÖZNİTELİK ADLARI BEYAZ LİSTEDEN (ad dışarıdan gelemiyor)', () => {
  /* ⚠️⚠️ İLK YAZIMIM ZAYIFTI ve MUTASYONLA ÖLÇÜLDÜ: yalnız listenin İÇERİĞİNE
     ve kaynaktaki `setAttribute` çağrılarının şekline bakıyordu. Beyaz listeyi
     tamamen kaldırıp `for (var ad in oznitelikler)` yazdığımda test YEŞİL
     KALDI, çünkü liste hâlâ dosyada duruyordu ve `setAttribute(ad, ...)`
     ifadesi de aynıydı. Bu deponun tekrar eden dersi: "kod dosyada var" ile
     "kod uygulanıyor" ayrı şeyler. Artık kapı DOĞRUDAN sınanıyor. */
  const zehirli = CIZ.ugSvg('circle', {
    onload: 'alert(1)', onclick: 'alert(1)', href: 'javascript:1',
    'xlink:href': 'javascript:1', src: 'x', style: 'position:fixed',
    fill: 'currentColor',
  });
  assert.deepEqual(Object.keys(zehirli.oznitelikler), ['fill'],
    `beyaz liste uygulanmıyor: ${Object.keys(zehirli.oznitelikler).join(', ')}`);

  assert.ok(Array.isArray(CIZ.UG_SVG_OZNITELIK) && CIZ.UG_SVG_OZNITELIK.length);
  for (const ad of CIZ.UG_SVG_OZNITELIK) {
    assert.ok(!/^on/i.test(ad), `SVG beyaz listesinde olay özniteliği: ${ad}`);
    assert.ok(!['href', 'xlink:href', 'src', 'style', 'class'].includes(ad), `SVG beyaz listesinde tehlikeli ad: ${ad}`);
  }

  /* ⚠️ Kaynakta `setAttribute` YALNIZ iki yerde: beyaz listeli SVG döngüsü ve
     `aria-hidden`. Yeni bir çağrı eklenirse bu nöbetçi kırmızıya döner ve adın
     nereden geldiği tekrar sorulur. Tek başına YETMEZ (yukarıdaki davranış
     sınaması asıl kapı), ama yeni bir yolu görünür kılıyor. */
  const kod = readFileSync(CIZICI, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  const cagrilar = [...kod.matchAll(/setAttribute\(\s*([^,]+),/g)].map((m) => m[1].trim());
  assert.deepEqual(cagrilar, ['ad', "'aria-hidden'"], `beklenmeyen setAttribute çağrısı: ${cagrilar.join(' | ')}`);
});

test('⚠️ ÇİZİM ÖNCE ESKİ İÇERİĞİ SİLİYOR (aynı kap iki kez çizilebiliyor)', () => {
  /* Temizlenmezse ikinci tarama birinci taramanın bulgularının ALTINA
     eklenirdi; kullanıcı çözülmüş bir arızayı hâlâ açık sanır. */
  const hedef = new SahteOge('div');
  const ilk = gorunumuDogrula([{ tur: 'paragraf', metin: 'birinci tarama' }]);
  CIZ.uretkenCiz(hedef, ilk.gorunum, ilk);
  const ikinci = gorunumuDogrula([{ tur: 'paragraf', metin: 'ikinci tarama' }]);
  CIZ.uretkenCiz(hedef, ikinci.gorunum, ikinci);
  assert.ok(!hedef.textContent.includes('birinci tarama'), 'eski çizim ekranda kaldı');
  assert.match(hedef.textContent, /ikinci tarama/);
});

test('⚠️ "SON ÖLÇÜLEN" DİZİNİN SON ELEMANI DEĞİL, SON ÖLÇÜM', () => {
  /* Serinin sonu eksikse "son değer" diye boşluk yazmak gerekirdi; onun yerine
     son ÖLÇÜLEN değer yazılıyor ve kaç noktanın eksik olduğu ayrıca söyleniyor. */
  const d = gorunumuDogrula([{ tur: 'zamanSerisi', noktalar: [4, 8, 10, null] }]).gorunum[0];
  assert.equal(d.sonDeger, '10', 'son eleman eksikken son değer boşa düştü');
  assert.equal(d.oranlar[3], null, 'eksik son nokta çizime girdi');
  assert.equal(d.eksik, 1);

  const { hedef } = ciz([{ tur: 'zamanSerisi', noktalar: [4, 8, 10, null] }]);
  assert.match(hedef.textContent, /Son ölçülen: 10/);
  assert.ok(!/Son ölçülen:\s*(?:$|null|undefined)/m.test(hedef.textContent));
});

test('⚠️ ATILAN DÜĞÜM NOTU "tanınmadı" DEMİYOR (çizilemeyen veri de o sayıda)', () => {
  /* Negatif değerli bir grafik TANINDI, çizilemedi. Notun teşhisi doğru olmalı. */
  const { hedef } = ciz([
    { tur: 'paragraf', metin: 'var' },
    { tur: 'sutunGrafik', seri: [{ etiket: 'a', deger: -1 }] },
  ]);
  assert.match(hedef.textContent, /1 bölüm gösterilemedi/);
  assert.ok(!/tanınmadığı için/.test(hedef.textContent));
});

test('⚠️ EKRANA ÇIKAN METİN TÜRKÇE KARAKTER TAŞIYOR (ASCII\'ye düşmüş cümle kalmasın)', () => {
  /* 09-06 ölçümü: çizicideki üç görünür cümle ASCII yazılmıştı ("Gosterilecek
     bir sey yok."), yani müşteri harfleri eksik okuyordu. Yorumlar ASCII
     kalıyor, ekrana çıkan metin kalmıyor. */
  const bos = new SahteOge('div');
  CIZ.uretkenCiz(bos, [], { atilan: 2, kirpildi: true });
  assert.match(bos.textContent, /Gösterilecek bir şey yok/);
  assert.match(bos.textContent, /kısaltıldı/);
  assert.ok(!/Gosterilecek|kisaltildi|taninmadigi/.test(bos.textContent), 'ekranda ASCII"ye düşmüş Türkçe var');
});

test('yeni bileşenler kart içinde de çiziliyor ve derinlik tavanına tabi', () => {
  const r = gorunumuDogrula([{
    tur: 'kart', baslik: 'Özet',
    cocuklar: [TABLO, GRAFIK, SERI, { tur: 'bosDurum', sebep: 'olculemedi' }],
  }]);
  assert.equal(r.gorunum[0].cocuklar.length, 4);
  const { hedef } = ciz([{ tur: 'kart', baslik: 'Özet', cocuklar: [TABLO] }]);
  assert.equal(etiketleri(hedef, 'table').length, 1);
});

test('⚠️⚠️ PROTOTİP ADLI BİLEŞEN ATILIYOR, PATLATMIYOR', async () => {
  /* ⚠️ 09-06 denetim bulgusu, ÖLÇÜLDÜ. `BILESENLER` düz bir sözlük olduğu için
     `BILESENLER['constructor']` prototipten DOLU dönüyor ve `!sema` kapısını
     geçiyordu; sonra `sema.alanlar` yinelenemediği için TypeError fırlatıp
     TÜM AĞACI düşürüyordu, sağlam düğümlerden sonra gelse bile. Dosyanın
     başlığı "bilinmeyen bileşen ATILIYOR" diyordu; dokuz iyi bilinen ad için
     bu doğru değildi.
     ⚠️ Aynı oturumda kapatılan üç kardeşin DÖRDÜNCÜSÜ: `turKademesi`, kanal
        araması ve `turPolitikasi`. Sınıf: düz nesneyi beyaz liste sanmak. */
  for (const t of ['constructor', '__proto__', 'toString', 'hasOwnProperty', 'valueOf', 'isPrototypeOf']) {
    const r = gorunumuDogrula([{ tur: t, metin: 'x' }]);
    assert.equal(r.gorunum.length, 0, `${t}: sözlük dışı bileşen çizilmiş`);
    assert.equal(r.atilan, 1, `${t}: atılan sayılmamış`);
  }
  /* Sağlam bir düğümden SONRA gelse de ağaç ayakta kalmalı. */
  const karisik = gorunumuDogrula([
    { tur: 'baslik', metin: 'Sağlam' },
    { tur: 'constructor' },
    { tur: 'paragraf', metin: 'Devam' },
  ]);
  assert.equal(karisik.gorunum.length, 2, 'prototip adı sağlam düğümleri de düşürmüş');
  assert.equal(karisik.atilan, 1);
});

test('⚠️ çok büyük sayı görünümü düşürmüyor', async () => {
  /* `Number.isFinite(n)` kapısını geçen ~1,8e306 üstü bir sayı `n * 100` ile
     `Infinity`ye taşıyor ve `BigInt(Infinity)` RangeError fırlatıyordu. */
  assert.equal(sayiMetni(1e308), null);
  assert.equal(sayiMetni(-1e308), null);
  assert.doesNotThrow(() => gorunumuDogrula([{
    tur: 'karsilastirma', etiket: 'x', onceki: 1e308, sonraki: 1, iyiYon: 'artis',
  }]));
  assert.doesNotThrow(() => gorunumuDogrula([{
    tur: 'tablo', baslik: 'x', basliklar: ['a'], satirlar: [[1e308]],
  }]));
});

test('⚠️⚠️ PANELİN EYLEM ARAMASI DA PROTOTİPE KAPALI', async () => {
  /* Sunucudaki `EYLEMLER` bir DİZİ, yani bu adları geçirmiyor; ama ikinci
     kapının işi tam olarak birincisi delinince tutmak ve o kapı fail-open'dı:
     `UGEylemler['constructor']` fonksiyon döndürüp hiçbir şey yapmayan bir
     düğme çizdiriyordu. */
  const panel = readFileSync(path.join(KOK, 'panel/08d-uretken.js'), 'utf8');
  const bas = panel.indexOf('var calistir =');
  assert.ok(bas > -1, 'eylem araması bulunamadı');
  const blok = panel.slice(bas, bas + 260);
  assert.match(blok, /hasOwnProperty\.call\(UGEylemler, d\.eylem\)/,
    'eylem araması prototip adlarını geçiriyor');
});
