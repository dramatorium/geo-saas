/**
 * LANDING PAKET MATRİSİ ↔ KATALOG: SATILAN İLE VERİLEN AYNI OLMAK ZORUNDA.
 *
 * ⚠️⚠️ NEDEN VAR (08-14, ölçülmüş kusur): landing dört ayrı yerde kodun
 *    vermediği bir şeyi satıyordu.
 *      · `lib/paketler.ts` Deneme kartı  → "Tüm rakipler" (gerçek: 1)
 *      · `lib/paketler.ts` SEO kartı     → "Tüm rakipler" (gerçek: 3)
 *      · `Pricing.tsx` matrisi           → "Tüm rakipler" BEŞ sütunda da ✓
 *      · `Pricing.tsx` bölüm girişi      → "Her pakette tüm rakiplerinizi
 *                                           görürsünüz"
 *    Dosyanın kendi yorumu bunu ÖNCEDEN haber vermişti ("backend taşınırken o
 *    kapı kaldırılmalı, yoksa sayfa veremediğimiz bir şey vaat eder"); kapı
 *    kaldırılmadı ve uyarı yalnız yorumda kaldığı için kimse görmedi. Bu
 *    depoda "satılan ama karşılığı olmayan özellik" sınıfı üç kez daha çıktı
 *    (kapalı injector satılıyordu, "günlük tarama" satılırken zamanlayıcı
 *    haftalıktı, panelde "Tek tık kurulum" yazıyordu ama tık yoktu).
 *
 * ⚠️ FİYAT BU TESTİN İŞİ DEĞİL: onu `test/billing-landing-fiyat.test.js`
 *    yapıyor (₺1 test fiyatı bilinçli, ona dokunma). Burası LİMİT ve KAPSAM.
 *
 * ⚠️ Landing dosyaları AYRIŞTIRILARAK okunuyor, import edilmiyor: ikisi de
 *    TSX/TS ve React'e bağımlı, ayrıca landing ayrı bir Docker imajında
 *    derleniyor (`config/` orada yok). Ayrıştırma başarısız olursa test AÇIKÇA
 *    hata veriyor, sessizce geçmiyor.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { ALL_ENGINES } from '../services/citation/engines/index.js';
import { readFileSync } from 'node:fs';
import { getPaketLimitleri, getPlanLimits } from '../config/plans.js';
import { krediFiyati } from '../config/krediler.js';

const PAKETLER_TS = 'landing/src/lib/paketler.ts';
const PRICING_TSX = 'landing/src/components/sections/Pricing.tsx';

/** Yorumsuz kaynak: nöbetçi kendi açıklamasına takılmasın.
 *  ⚠️ ŞART: bu dosyadaki ve landing dosyalarındaki yorumlar eski yanlış
 *     metinleri ("Tüm rakipler") bilerek anıyor; ham metinde arayan bir kontrol
 *     kendi kuyruğunu kovalar ve sürekli yanlış alarm verir. */
function kaynak(gorecelYol) {
  return readFileSync(new URL(`../${gorecelYol}`, import.meta.url), 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^\s*\/\/.*$/gm, '');
}

/** `MATRIS` içinden bir satırın hücrelerini çıkarır: `["1", "3", …]` / `[true, …]`. */
function matrisSatiri(ad) {
  const src = kaynak(PRICING_TSX);
  const at = src.indexOf(`ad: "${ad}"`);
  assert.notEqual(at, -1, `Pricing.tsx matrisinde "${ad}" satırı YOK (yeniden adlandırılmış olabilir)`);
  const dAt = src.indexOf('d: [', at);
  assert.notEqual(dAt, -1, `"${ad}" satırının hücre dizisi bulunamadı`);
  const son = src.indexOf(']', dAt);
  return src
    .slice(dAt + 4, son)
    .split(',')
    .map((h) => h.trim())
    .filter(Boolean)
    .map((h) => (h === 'true' ? true : h === 'false' ? false : h.replace(/^"|"$/g, '')));
}

/** Sütun başlıkları (matris hücre sırasının kaynağı). */
function sutunlar() {
  const src = kaynak(PRICING_TSX);
  const blok = src.match(/const SUTUNLAR = \[([\s\S]*?)\];/);
  assert.ok(blok, 'Pricing.tsx içinde SUTUNLAR bulunamadı');
  return blok[1].split(',').map((s) => s.trim().replace(/^"|"$/g, '')).filter(Boolean);
}

/** `PAKETLER` kartlarını { ad, ozet[], yok[] } olarak çıkarır. */
function kartlar() {
  const src = kaynak(PAKETLER_TS);
  const blok = src.match(/const PAKETLER[^=]*=\s*\[([\s\S]*)\n\];/);
  assert.ok(blok, `${PAKETLER_TS} içinde PAKETLER dizisi bulunamadı`);
  const dizeler = (metin) => (metin.match(/"([^"]*)"/g) || []).map((s) => s.slice(1, -1));
  const out = [];
  const girdiler = blok[1].split(/\n  \{/);
  for (const g of girdiler) {
    const ad = g.match(/ad: "([^"]+)"/);
    if (!ad) continue;
    const ozet = g.match(/ozet: \[([\s\S]*?)\]/);
    const yok = g.match(/yok: (\[[\s\S]*?\]|null)/);
    out.push({
      ad: ad[1],
      ozet: ozet ? dizeler(ozet[1]) : [],
      yok: yok && yok[1] !== 'null' ? dizeler(yok[1]) : [],
    });
  }
  /* ⚠️ 5 -> 4 (2026-09-07, SEO Paketi kaldırıldı) -> 5 (2026-10-02, Başlangıç
     Paketi eklendi). Sayı elle pinli ve öyle kalmalı: kart sessizce eksilirse
     aşağıdaki iddialar o kartı HİÇ görmeden yeşil kalır. */
  assert.ok(out.length >= 5, `PAKETLER ayrıştırılamadı (${out.length} kart) — regex güncellenmeli`);
  return out;
}

/* Landing sütunu → katalogdaki ETKİN limitler (kademe + paket övergüsü).
   ⚠️ `getPlanLimits(pkg.plan)` KULLANILMIYOR: paketlerin kademesi PRO ve
      kademeye bakmak paket övergüsünü (bugün AI SEO'nun motor tavanı 4)
      görmezden gelirdi; tam da landing'in dört ay boyunca yaptığı hata bu.
   ⚠️ "SEO Paketi" sütunu 2026-09-07'de düştü: paket satıştan kalktı. */
const SUTUN_LIMITLERI = {
  'Test et': () => getPlanLimits('FREE'),
  /* ⚠️ Giriş basamağı 2026-10-02'de eklendi; sütun eklenip bu satır
     unutulsaydı yukarıdaki iddia "katalog karşılığı tanımlı değil" derdi. */
  'Başlangıç Paketi': () => getPaketLimitleri('PRO', 'baslangic-paketi'),
  'SEO + AI SEO Paketi': () => getPaketLimitleri('PRO', 'yapay-zeka-danismanlik'),
  'SEO + AI SEO Paketi Pro': () => getPaketLimitleri('PRO', 'kurumsal-danismanlik'),
  'Ajans Ortaklığı': () => getPlanLimits('AGENCY'),
};

test('matris sütunları kart adlarıyla aynı sırada (hücre kayması sessiz olmasın)', () => {
  const s = sutunlar();
  assert.deepEqual(s, kartlar().map((k) => k.ad),
    'SUTUNLAR elle yazılı; kart adı değişince burası sessizce eskiyor ve TÜM satırlar kayar');
  for (const ad of s) {
    assert.ok(SUTUN_LIMITLERI[ad], `"${ad}" sütununun katalog karşılığı tanımlı değil`);
  }
});

test('matristeki rakip sayısı katalogla BİREBİR (1 · 5 · 25 · 25 · 25)', () => {
  const hucreler = matrisSatiri('Takip edilen rakip (site başına)');
  const s = sutunlar();
  assert.equal(hucreler.length, s.length, 'hücre sayısı sütun sayısından farklı');
  s.forEach((sutun, i) => {
    const beklenen = String(SUTUN_LIMITLERI[sutun]().competitorsPerSite);
    assert.equal(
      hucreler[i], beklenen,
      `SATILAN ≠ VERİLEN — "${sutun}" sütunu ${hucreler[i]} diyor, katalog ${beklenen} veriyor `
      + '(config/plans.js ile Pricing.tsx birlikte güncellenmeli).',
    );
  });
});

test('⚠️⚠️ matristeki MOTOR sayısı katalogla BİREBİR (her pakette 8)', () => {
  /* ⚠️⚠️ BU NÖBETÇİ 09-03'TE, BİR AYRIŞMA CANLIYA ÇIKTIKTAN SONRA YAZILDI.
     Paket başına motor tavanı eklendiğinde landing'in iki yeri "8 motor"
     demeye devam etti (ücretsiz kart özeti ve matris satırının ETİKETİ) ve
     hiçbir test görmedi: `motorTavani` yeni bir alandı, hiçbir satır ona
     bağlı değildi. Ücretsiz kademe 2 motor kullanırken sayfa 8 vaat ediyordu.
     ⚠️ Sayılar ELLE YAZILMIYOR, katalogdan türetiliyor: sayı değişince test
        kendiliğinden yeni sayıyı bekliyor, sayfa eskirse kırmızı veriyor. */
  const hucreler = matrisSatiri('Ölçümde kullanılan AI motoru');
  const s = sutunlar();
  assert.equal(hucreler.length, s.length, 'hücre sayısı sütun sayısından farklı');
  s.forEach((sutun, i) => {
    const beklenen = String(SUTUN_LIMITLERI[sutun]().motorTavani);
    assert.equal(
      hucreler[i], beklenen,
      `SATILAN ≠ VERİLEN — "${sutun}" sütunu ${hucreler[i]} motor diyor, katalog ${beklenen} veriyor `
      + '(config/plans.js -> motorTavani ile Pricing.tsx birlikte güncellenmeli).',
    );
  });
});

test('⚠️ matris ETİKETİNE sabit motor sayısı yazılmamış', () => {
  /* Sayı etikete gömülürse ("... (8 motor)") sütun bazında yanlış olur ve
     yukarıdaki nöbetçi onu göremez: iddia hücrelere bakıyor. */
  const src = kaynak(PRICING_TSX);
  const etiketler = [...src.matchAll(/ad: "([^"]*)"/g)].map((m) => m[1]);
  const kacak = etiketler.filter((e) => /\d+\s*motor/i.test(e));
  assert.deepEqual(kacak, [], `matris etiketine sabit motor sayısı gömülmüş: ${kacak.join(' · ')}`);
});

test('⚠️ ücretsiz kart özetindeki motor sayısı da katalogla aynı', () => {
  const kart = kartlar().find((k) => k.ad === 'Test et');
  assert.ok(kart, 'Test et kartı bulunamadı');
  const beklenen = getPlanLimits('FREE').motorTavani;
  const madde = kart.ozet.find((o) => /AI motorunda ölçüm/i.test(o));
  assert.ok(madde, `ücretsiz kart motor maddesi kaybolmuş (ozet: ${JSON.stringify(kart.ozet)})`);
  assert.equal(
    madde, `${beklenen} AI motorunda ölçüm`,
    `SATILAN ≠ VERİLEN — kart "${madde}" diyor, katalog ${beklenen} motor veriyor.`,
  );
});

test('kart maddelerindeki rakip sayısı da katalogla aynı', () => {
  const bulunan = [];
  for (const kart of kartlar()) {
    const limitler = SUTUN_LIMITLERI[kart.ad];
    if (!limitler) continue;
    for (const madde of kart.ozet) {
      /* ⚠️ BAŞA SABİTLENMİYOR (2026-09-07): kartlar artık tam kapsam yazıyor
         ve üst paketlerde madde "Site başına 25 rakip takibi" biçiminde.
         `^` ile aranınca o üç kart HİÇ eşleşmiyor ve iddia yalnız ücretsiz
         kartı ölçüyordu. */
      const m = madde.match(/(\d+) rakip/);
      if (!m) continue;
      bulunan.push(kart.ad);
      assert.equal(
        Number(m[1]), limitler().competitorsPerSite,
        `"${kart.ad}" kartı "${madde}" diyor ama katalog ${limitler().competitorsPerSite} veriyor.`,
      );
    }
  }
  /* ⚠️ En az iki kart sayı taşımalı: madde silinirse test sessizce yeşile
     dönerdi (hiç eşleşme = hiç iddia). Ölçülen kusurun tam da iki kartta
     olduğunu hatırla (Deneme ve SEO). */
  assert.ok(bulunan.length >= 2, `rakip sayısı taşıyan kart bulunamadı (${bulunan.join(', ')})`);
});

test('"tüm rakipler" vaadi hiçbir görünen metinde kalmadı', () => {
  for (const yol of [PAKETLER_TS, PRICING_TSX]) {
    const gorunen = kaynak(yol);
    assert.ok(
      !/tüm rakip/i.test(gorunen),
      `${yol} hâlâ "tüm rakipler" vaat ediyor; kod site başına en fazla `
      + `${getPlanLimits('AGENCY').competitorsPerSite} rakip takip ediyor.`,
    );
  }
});

test('rakip KEŞFİ satırı `competitorDiscovery` bayrağını yansıtıyor', () => {
  const hucreler = matrisSatiri('Rakipleri sizin yerinize bulma');
  sutunlar().forEach((sutun, i) => {
    assert.equal(
      hucreler[i], SUTUN_LIMITLERI[sutun]().competitorDiscovery,
      `"${sutun}": keşif satırı ${hucreler[i]}, katalog ${SUTUN_LIMITLERI[sutun]().competitorDiscovery}`,
    );
  });
});

/* ——— AI ÖLÇÜMÜ: "VAR/YOK" DEĞİL, "KAÇ TANE VE OTOMATİK Mİ" ———
   ⚠️⚠️ BU KARAR İKİ TURDA DEĞİŞTİ. Birinci tur: "SEO paketinde SEO ölçümü olur
      AI ölçüm yerine" → katalog `aiVisibility:false`, tablo SEO sütununda ✗.
      İkinci tur (kullanıcının sözü): "SEO pakette ai ölçüm olmalı freedeki
      gibi" → ölçüm açıldı ama SINIRLI (ayda 2) ve OTOMATİK DEĞİL.
      Landing bu ikinci hâli anlatmak zorunda; ilk hâlde kalsaydı satılan
      (ölçüm yok) ile verilen (ayda 2 ölçüm) yine ayrışırdı, bu kez ters yönde.
   ⚠️ İDDİA KATALOGA BAĞLI: sayı `manualScans` + `manualScanPeriod`,
      otomatik olup olmadığı `otomatikAiTaramasi`, sıklık `taramaSikligi`. */
/* Katalogdaki kredi sayısını matristeki yazımla eşleştirir.
   ⚠️ BİNLİK AYIRICI: matris "1.100" yazıyor (okunur), katalog 1100 tutuyor.
      Karşılaştırma öncesi aynı biçime getirilmeli, yoksa nöbetçi doğru
      sayfada yalancı kırmızı verir. */
function krediMetni(limitler) {
  const ayrili = (n) => Number(n).toLocaleString('tr-TR');
  if (Number.isInteger(limitler.omurBoyuKredi)) return `${ayrili(limitler.omurBoyuKredi)} (ömür boyu)`;
  return ayrili(limitler.aylikKredi);
}

/* ⚠️⚠️ TESTİN KONUSU 2026-10-02'DE DEĞİŞTİ. Eskiden "AI görünürlük ölçümü ve
   skoru" satırı ölçüm KOTASINI yazıyordu (ömür boyu 1 · ayda 30 · ayda 300) ve
   bu nöbetçi onu katalogla karşılaştırıyordu. O kovalar kapı olmaktan çıktı:
   ölçüm, içerik taslağı ve iyileştirme koşusu tek bir kredi bakiyesinden
   yanıyor. Satır "Aylık kredi" oldu, iddia da onun üstüne taşındı.
   ⚠️ Sayılar ELLE YAZILMIYOR, katalogdan türetiliyor: kredi değişince test
      kendiliğinden yeni sayıyı bekliyor, sayfa eskirse kırmızı veriyor. */
test('Aylık kredi satırı katalogla BİREBİR', () => {
  const h = matrisSatiri('Aylık kredi');
  sutunlar().forEach((sutun, i) => {
    const beklenen = krediMetni(SUTUN_LIMITLERI[sutun]());
    assert.equal(
      h[i], beklenen,
      `SATILAN ≠ VERİLEN — "${sutun}" sütunu "${h[i]}" diyor, katalog "${beklenen}" veriyor.`,
    );
  });
  /* ÖN KOŞUL: en az iki sütunun kredisi farklı olmalı, yoksa bu test
     sütunları hiç ayırt etmeden yeşil kalır (paketler krediyle ayrışıyor). */
  const farkli = new Set(sutunlar().map((sutun) => krediMetni(SUTUN_LIMITLERI[sutun]())));
  assert.ok(farkli.size >= 3,
    'kredi sayıları paketleri ayırt etmiyor: merdiven krediyle kurulmuş olmalı');
});

test('⚠️ bir ölçümün kredi bedeli KATALOGDAN geliyor ve her pakette aynı', () => {
  /* ⚠️ Bedel pakete göre DEĞİŞMEMELİ: değişirse aynı iş iki müşteriye farklı
     fiyatlanır ve "10 kredi" diyen tek bir cümle kurulamaz. */
  const h = matrisSatiri('Bir görünürlük ölçümünün bedeli');
  const beklenen = `${krediFiyati('MANUAL_SCAN')} kredi`;
  for (const hucre of h) assert.equal(hucre, beklenen, `matris "${hucre}" diyor, katalog "${beklenen}".`);
});

test('otomatik AI taraması satırı `otomatikAiTaramasi` + sıklıkla BİREBİR', () => {
  const h = matrisSatiri('Otomatik AI taraması');
  const SIKLIK = { HAFTALIK: 'Haftalık', 'GÜNLÜK': 'Günlük' };
  sutunlar().forEach((sutun, i) => {
    const L = SUTUN_LIMITLERI[sutun]();
    if (L.otomatikAiTaramasi === true) {
      assert.equal(
        h[i], SIKLIK[L.taramaSikligi],
        `"${sutun}": tabloda "${h[i]}", katalog sıklığı "${L.taramaSikligi}".`,
      );
    } else {
      assert.equal(h[i], false, `"${sutun}": otomatik AI taraması satılıyor ama katalogda kapalı.`);
    }
  });
  /* ⚠️ Kaldırılan paketin "nöbet AI taraması açmamalı" iddiası 2026-09-07'de
     düştü. Yerine ÖN KOŞUL: en az bir sütunda otomatik AI taraması KAPALI
     olmalı (bugün ücretsiz kademe), yoksa `else` dalı hiç koşmaz ve testin
     yarısı ölü kalır. */
  const kapali = sutunlar().filter((sutun) => SUTUN_LIMITLERI[sutun]().otomatikAiTaramasi !== true);
  assert.ok(kapali.length >= 1,
    'hiçbir sütunda otomatik AI taraması kapalı değil: testin `else` dalı ölü');
});

/* ⚠️ "SEO kartı NE OLMADIĞINI da yazıyor" testi 2026-09-07'de kaldırıldı:
   ölçtüğü kart (SEO Paketi) satıştan kalktı. Kural KALKMADI, kalan kartlar
   için aşağıda ölçülmeye devam ediyor ("ücretsiz kart rakip KEŞFİNİN kapalı
   olduğunu söylüyor" ve kardeşleri). */


test('ücretsiz kart rakip KEŞFİNİN kapalı olduğunu söylüyor', () => {
  /* ⚠️ Kart adı 2026-08-28'de "Deneme" → "Test et" oldu (kullanıcı isteği).
     Bu test adı ARIYOR, o yüzden burası da güncellendi. */
  const deneme = kartlar().find((k) => k.ad === 'Test et');
  assert.ok(deneme, 'Test et kartı bulunamadı');
  assert.equal(getPlanLimits('FREE').competitorDiscovery, false, 'katalog değişmiş: keşif FREE\'ye açılmış');
  assert.ok(
    deneme.yok.some((y) => /bulma yok|keşif/i.test(y)),
    `Test et kartı keşfin kapalı olduğunu söylemiyor (yok: ${JSON.stringify(deneme.yok)}). `
    + 'Kullanıcı rakibini elle yazmak zorunda olduğunu ancak sihirbazda öğrenir.',
  );
});

/* ═══════ 2026-08-24: MOBİLDE PAKET DETAYLARI KATLI ═══════ */

/* ⚠️ `kaynak()` yorumları AYIKLIYOR: aşağıdaki iddialar kendi açıklama
   yorumlarını ihlal sanmasın (bu tuzağa bu depoda birden çok kez düşüldü). */
const FIYAT_KODU = kaynak(PRICING_TSX);

test('⚠️⚠️ mobilde özellik listesi katlı, CTA HER ZAMAN açık', () => {
  /* ⚠️ ÖLÇÜLEN KUSUR (iPhone 13, 390x844): `#fiyat` bölümü 4.826px = 7,3 EKRAN.
     Telefonda paketleri karşılaştırmak için yedi ekran kaydırmak gerekiyordu.
     Katlamadan sonra 4.063px (6,1 ekran).
     ⚠️⚠️ KATLANAN ŞEY CTA'NIN ALTINDA. Ad, fiyat, teklif satırı ve buton her
        zaman görünür; katlanan yalnız DETAY listesi. Sıra bozulursa dönüşüm
        butonu aşağı iner ve düzeltme kendi amacını yer. */
  const s = FIYAT_KODU;
  const ctaAt = s.indexOf('{p.cta.et}');
  const katlamaAt = s.indexOf('Neler dahil?');
  const listeAt = s.indexOf('{p.ozet.map(');
  assert.ok(ctaAt > 0 && katlamaAt > 0 && listeAt > 0, 'beklenen parçalar bulunamadı');
  assert.ok(ctaAt < katlamaAt, 'katlama düğmesi CTA\'nın ÜSTÜNE çıkmış: buton aşağı iner');
  assert.ok(katlamaAt < listeAt, 'özellik listesi katlama düğmesinden önce geliyor');
});

test('⚠️⚠️ MASAÜSTÜNDE hiçbir şey katlanmıyor', () => {
  /* Katlama yalnız telefon için. `sm:flex` kaldırılırsa masaüstünde de kapalı
     gelir ve fiyat karşılaştırması tek tıkla okunamaz hâle düşer.
     ⚠️ Ölçüldü (1440px): beş detayın beşi de açık, katlama düğmesi görünmez. */
  assert.match(FIYAT_KODU, /data-\[acik=true\]:flex sm:flex/,
    'detay sarmalayıcısında `sm:flex` yok: masaüstünde de katlanır');
  assert.match(FIYAT_KODU, /sm:hidden/, 'katlama düğmesi masaüstünde gizlenmiyor');
});

test('⚠️ katlanan içerik DOM\'da kalıyor (arama motoru görsün)', () => {
  /* `display:none` ile gizleniyor, koşullu render EDİLMİYOR: paket özellikleri
     sayfanın SEO içeriği ve `{acik && <ul>}` yazılsaydı mobil tarayıcıdan
     tamamen düşerdi. */
  assert.doesNotMatch(FIYAT_KODU, /acikOzellikler\.has\(p\.ad\) &&\s*</,
    'özellik listesi koşullu render ediliyor: mobilde DOM\'dan düşer');
  assert.match(FIYAT_KODU, /data-acik=\{acikOzellikler\.has\(p\.ad\) \? "true" : "false"\}/,
    'görünürlük data-özniteliğiyle sürülmüyor');
});

test('⚠️ katlama düğmesi erişilebilir ve 44px', () => {
  const at = FIYAT_KODU.indexOf('Neler dahil?');
  const blok = FIYAT_KODU.slice(Math.max(0, at - 700), at);
  assert.match(blok, /aria-expanded=/, 'düğme durumunu ekran okuyucuya söylemiyor');
  assert.match(blok, /aria-controls=/, 'düğme hangi bölümü açtığını söylemiyor');
  assert.match(blok, /min-h-11/, 'dokunma hedefi 44px değil (min-h-11 = 2.75rem)');
});

/* ═══════ 2026-08-25: MOBİLDE YATAY RAY, MASAÜSTÜNDE IZGARA ═══════
   Kullanıcı "fiyatlar kısmı da soldan sağa kaydırabilsin" dedi. Beş kart
   mobilde alt alta 2.200px = 3,3 EKRAN yer kaplıyordu.
   ⚠️ Bu iddialar MUTASYONLA doğrulandı: `sm:grid` silinince önceki nöbetçi
      seti SIFIR kırmızı veriyordu, yani masaüstü ızgarasını kimse
      korumuyordu. Aşağıdaki üç iddia o boşluğu kapatıyor. */

test('⚠️⚠️ kart rayı MOBİLE ÖZEL: `sm:` üstünde ızgara geri geliyor', () => {
  /* ⚠️⚠️ PENCERE KAYDIRARAK ARAMA YAPMA. İlk sürüm `PAKETLER.map`ten 900
     karakter geriye bakıyordu ve MUTASYON TESTİNDE YAKALAMADI: `sm:grid`
     silinip `sm:grid-cols-2` kalınca `/sm:grid\b/` yine eşleşiyordu, üstelik
     `kaynak()` yorumları ayıkladığı için pencere de kayıyordu.
     Çözüm: sınıf dizisinin TAMAMINI tek parça olarak sabitle. */
  const SINIF =
    'scroll-x -mx-[var(--gutter)] mt-10 flex snap-x snap-mandatory ' +
    'items-stretch gap-4 overscroll-x-contain px-[var(--gutter)] pb-2 ' +
    'sm:mx-0 sm:grid sm:grid-cols-2 sm:overflow-visible sm:px-0 sm:pb-0 lg:grid-cols-3 xl:grid-cols-5';
  assert.ok(
    FIYAT_KODU.includes(SINIF),
    'kart kabının sınıf dizisi değişmiş. Mobilde YATAY RAY, `sm:` üstünde ' +
      'IZGARA olmalı; ikisinden biri düşerse ya masaüstü raya döner ya mobil ' +
      'kartları alt alta dizer.',
  );
});

test('⚠️ ray kartı mobilde tam genişlik DEĞİL (yan kartın kenarı görünsün)', () => {
  /* %100 verilirse kullanıcı yan kart olduğunu anlamıyor; bu rayın tek
     görsel ipucu. `sm:w-auto` ile ızgarada normale dönüyor. */
  const at = FIYAT_KODU.indexOf('PAKETLER.map');
  const blok = FIYAT_KODU.slice(at, at + 400);
  const m = blok.match(/w-\[(\d+)%\]/);
  assert.ok(m, 'ray kartında yüzde genişlik yok');
  assert.ok(Number(m[1]) < 95, `kart %${m[1]}: yan kartın kenarı görünmez`);
  assert.match(blok, /sm:w-auto/, '`sm:w-auto` yok: ızgarada kart dar kalır');
});

test('⚠️⚠️ karşılaştırma tablosunda İKİ EKSEN de yapışık', () => {
  /* Tablo 6 sütun ve mobilde kaba sığmıyor. Yatay sürüklerken özellik adı
     ekrandan çıkarsa geriye yalnız ✓/✗ kalıyor; başlık satırı yukarıda
     kalırsa hangi pakete bakıldığı kayboluyor. İkisi de kilitli.
     ⚠️ OPAK ZEMİN ŞART: saydam kalırsa altından kayan hücreler yapışık
        sütunun İÇİNDEN okunuyor. */
  const at = FIYAT_KODU.indexOf('<table');
  const tablo = FIYAT_KODU.slice(at, FIYAT_KODU.indexOf('</table>', at));

  /* ⚠️ Satır başlığı: `<tbody>`den SONRAKİ ilk `<th>`. `thead`teki köşe
     hücresi de `left-0` taşıyor, tüm tabloda aramak onu bulup satır
     başlığının silinmesini KAÇIRIYOR (mutasyonla görüldü). */
  const govde = tablo.slice(tablo.indexOf('<tbody>'));
  assert.match(govde, /sticky[^"]*left-0[^"]*bg-bg/,
    'satır başlığı yapışık+opak değil: yatay kaydırınca özellik adı kayboluyor');
  assert.match(tablo, /sticky[^"]*top-0[^"]*bg-bg/,
    'sütun başlığı yapışık+opak değil: hangi pakete bakıldığı kayboluyor');
  assert.match(tablo, /sm:static/,
    '`sm:static` yok: masaüstünde gereksiz yapışkanlık kalır');
  /* ⚠️ Sınıf SINIRINDAN eşle: ilk denemede `/whitespace-nowrap/` yazıldı ve
     `sm:whitespace-nowrap` içindeki parçaya takılıp sahte kırmızı verdi.
     `(?<![\w:-])` öneki, sınıfın `sm:` gibi bir varyant taşımadığını
     garanti ediyor. */
  assert.doesNotMatch(
    tablo.slice(0, tablo.indexOf('</thead>')),
    /(?<![\w:-])whitespace-nowrap/,
    'sütun başlığında koşulsuz `nowrap`: mobilde başlık hücreden taşıp komşuya biner',
  );
});

test('⚠️⚠️ IZGARA SÜTUN SAYISI KART SAYISIYLA AYNI (sağda boşluk kalmasın)', () => {
  /* ⚠️⚠️ CANLIDA GÖRÜLDÜ (2026-09-07). SEO Paketi kaldırılınca kart sayısı
     5'ten 4'e indi ama ızgara `xl:grid-cols-5` kaldı: dört kart sola yığıldı
     ve sağda bir sütunluk boşluk kaldı. Yukarıdaki sınıf testi sabit dizeyi
     kilitliyor ama SAYIYI kart sayısıyla karşılaştırmıyordu, o yüzden
     değişikliği hiç görmedi.
     Bu iddia iki dosyayı bağlıyor: kart eklenip çıkarıldığında ızgara da
     güncellenmek zorunda. */
  const m = FIYAT_KODU.match(/xl:grid-cols-(\d+)/);
  assert.ok(m, 'xl kırılımında sütun sayısı bulunamadı');
  assert.equal(Number(m[1]), kartlar().length,
    `ızgara ${m[1]} sütun, kart sayısı ${kartlar().length}: kartlar sola yığılır ve sağda boşluk kalır`);
});
