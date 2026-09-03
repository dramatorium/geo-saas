/**
 * ÖLÇÜLMEMİŞ RAKİP HİÇBİR YÜZEYDE SAYIYA DÖNMEZ.
 *
 * KRİTİK: TETİKLEYİCİ (08-15 denetimi, ölçülmüş): SEO paketinde (`rakipAiOlcumu:
 *    false`) rakip atıf taraması HİÇ koşmuyor. İşlemci kapısı `competitorId`
 *    taşıyan işi ATLANDI ile döndürüyor, `Competitor` satırı PENDING kalıyor ve
 *    sunucu rakipleri `score:null` ile gönderiyor. Panel bunu `Number(c.score)
 *    ||0` ile SIFIRA çeviriyordu; sonuç, ayda ₺10.000 ödeyen müşteriye HİÇ
 *    YAPILMAMIŞ bir ölçüme dayanarak "rakiplerin %0" ve yeşil "42 geride" /
 *    "+42 önde" demek. Bu, bu depoda beş kez kapatılan "veri yokluğunu ölçüm
 *    gibi sunma" sınıfının altıncısı.
 *
 * UYARI: İKİNCİ KAPI DA KİLİTLİ: aynı yalan rakip AI ölçümü AÇIK olan pakette de
 *    çıkıyordu (rakip taraması henüz bitmemişken sunucu ortalamayı 0 kabul
 *    ediyor, `clientGap` = 42 - 0 = 42). Testler iki kapıyı da deniyor.
 *
 * KRİTİK: İDDİALAR DAVRANIŞSAL, METİN EŞLEŞTİRME DEĞİL: gerçek fonksiyonlar
 *    kaynaktan çıkarılıp sahte DOM ile ÇALIŞTIRILIYOR ve üretilen HTML
 *    denetleniyor. Mutasyonla sınandı: `Number(c.score)||0` ifadeleri geri
 *    konduğunda ya da `rakipFarki` yerine ham `ins.clientGap` okunduğunda
 *    aşağıdaki testler kırmızı veriyor.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { getPaketLimitleri } from '../config/plans.js';
import { panelKaynagi, panelKodu, fonksiyonKaynagi } from './helpers/panelKaynak.js';

const ROOT = path.dirname(fileURLToPath(new URL('../package.json', import.meta.url)));
const APP_JS = panelKaynagi();
const KOD = panelKodu();
/* ⚠️ `KOD` ve `fonksiyonKaynagi` ARTIK ORTAK (`helpers/panelKaynak.js`).
   Üç test dosyasında birebir kopyaydılar; `fonksiyonKaynagi`nin destructuring
   düzeltmesi gibi bir onarım tek kopyada yapılınca diğerleri sessizce eski
   hâliyle kalıyor, yani aynı adı taşıyan nöbetçiler farklı şey ölçüyordu. */

/** İki bilinen kod sınırı arasındaki dilim (fonksiyon içi bloklar için). */
function parcaKaynagi(bas, son) {
  const a = KOD.indexOf(bas);
  assert.notEqual(a, -1, `blok bulunamadı: ${bas}`);
  const b = KOD.indexOf(son, a + 1);
  assert.ok(b > a, `blok sonu bulunamadı: ${son}`);
  return KOD.slice(a, b);
}

/* ═════════════ SAHTE DOM (yalnız bu dosyanın ihtiyacı kadar) ═════════════ */

function sahteOge(id) {
  return {
    id,
    innerHTML: '',
    textContent: '',
    className: '',
    ozellikler: {},
    setAttribute(ad, deger) { this.ozellikler[ad] = String(deger); },
    removeAttribute(ad) { delete this.ozellikler[ad]; },
    getAttribute(ad) { return Object.prototype.hasOwnProperty.call(this.ozellikler, ad) ? this.ozellikler[ad] : null; },
    /* ⚠️ 08-16: `closest()` eskiden çıplak `{ style: {} }` döndürüyordu. Panel
       artık veri yokken kartı gizlemek yerine içine açıklama basıyor
       (`kartBosDurum`), yani karta `querySelector` + `appendChild` gerekiyor.
       Sahteyi gerçeğe yaklaştırmak, yardımcıyı stub'lamaktan iyi: boş-durum
       yolu da bu testlerde gerçekten koşuyor. */
    closest() {
      if (!this._kart) {
        const cocuklar = [];
        this._kart = {
          style: {},
          cocuklar,
          querySelector: (sec) => cocuklar.find((c) => c.getAttribute && c.getAttribute(String(sec).replace(/[[\]]/g, ''))) || null,
          appendChild: (c) => { cocuklar.push(c); return c; },
        };
      }
      return this._kart;
    },
    style: {},
  };
}

/** Seçici/kimlik ne olursa olsun aynı öğeyi döndüren küçük bir belge. */
function sahteBelge() {
  const ogeler = new Map();
  let sayac = 0;
  const al = (anahtar) => {
    const k = String(anahtar).replace(/^#/, '');
    if (!ogeler.has(k)) ogeler.set(k, sahteOge(k));
    return ogeler.get(k);
  };
  return {
    ogeler,
    al,
    /* ⚠️ Kodun `document.createElement` ile ürettiği öğeler de haritaya
       giriyor: yoksa boş-durum cümlesi `tumMetin()`e HİÇ girmez ve "hiçbir
       yüzeyde %0 yok" iddiası o metni denetlemeden geçer. */
    belge: { createElement: () => { const o = sahteOge('olusturulan-' + (++sayac)); ogeler.set(o.id, o); return o; } },
    kok: { querySelector: (sec) => al(sec), querySelectorAll: () => [] },
    /** Tüm öğelerin yazdığı metin: "hiçbir yüzeyde" iddiası bunun üstünde. */
    tumMetin() {
      return [...ogeler.values()]
        .map((o) => `${o.innerHTML || ''} ${o.textContent || ''}`)
        .join('\n');
    },
  };
}

/* Panelin ortak ölçüm kapıları: dört yüzey de bunları paylaşıyor. */
const ORTAK_KAPILAR = [
  fonksiyonKaynagi('function esc('),
  fonksiyonKaynagi('function panelLimiti('),
  fonksiyonKaynagi('function panelOzellikAcik('),
  fonksiyonKaynagi('function rakipSkoruTazeleniyorMu()'),
  fonksiyonKaynagi('function rakipKapsamCumlesi()'),
  fonksiyonKaynagi('function olculduMu(ins)'),
  fonksiyonKaynagi('function rakipAiOlculuyorMu(ins)'),
  fonksiyonKaynagi('function rakipSkoru(c)'),
  fonksiyonKaynagi('function olculenRakipler(ins)'),
  fonksiyonKaynagi('function rakipOrtalamasiVar(ins)'),
  fonksiyonKaynagi('function rakipOrtalamasi(ins)'),
  fonksiyonKaynagi('function rakipFarki(ins)'),
  fonksiyonKaynagi('function rakipFarkRozetiniNotrle(el, ins)'),
  fonksiyonKaynagi('function rakipSovBosCumlesi(ins, olcum)'),
  /* Veri yokken kartı gizlemek yerine sebebini yazan yardımcılar (08-16). */
  fonksiyonKaynagi('function kartBosDurum(govdeEl, metin)'),
  fonksiyonKaynagi('function kartVeriDurumu(govdeEl)'),
].join('\n');

/* ═════════════ ÜÇ YÜZEYİ DE GERÇEK KODLA ÇİZ ═════════════ */

/** Rakipler ekranı (`bindCompetitors`). */
function rakiplerEkrani(ins, yetki) {
  const belge = sahteBelge();
  // eslint-disable-next-line no-new-func
  const fabrika = new Function(
    '_panelYetki', 'store', 'domainLabel',
    `${ORTAK_KAPILAR}\n${fonksiyonKaynagi('function bindCompetitors(root, ins)')}\nreturn bindCompetitors;`,
  );
  fabrika(yetki || null, { role: 'CLIENT' }, (u) => String(u || '').replace(/^https?:\/\//, ''))(belge.kok, ins);
  return belge;
}

/** Genel Bakış Pazar Payı bloğu (`wireOverviewData` içindeki chunk 3). */
function genelBakisSov(ins, yetki) {
  const belge = sahteBelge();
  const blok = parcaKaynagi("const sov = byId('sovBody');", "_bind('engineMotors'");
  // eslint-disable-next-line no-new-func
  const fn = new Function(
    'ins', 'primary', 'byId', '_panelYetki', 'store', 'domainLabel', 'document',
    `${ORTAK_KAPILAR}\n${blok}`,
  );
  fn(
    ins,
    { url: 'https://ornek.test', name: 'Ornek', score: ins && ins.clientScore },
    (id) => belge.al(id),
    yetki || null,
    { role: 'CLIENT' },
    (u) => String(u || '').replace(/^https?:\/\//, ''),
    belge.belge,
  );
  return belge;
}

/** Görünürlük ekranı (`bindVisibility`); ağır bağımlılıklar sahte. */
function gorunurlukEkrani(ins, yetki) {
  const belge = sahteBelge();
  const adlar = {
    _panelYetki: yetki || null,
    store: { role: 'CLIENT' },
    domainLabel: (u) => String(u || '').replace(/^https?:\/\//, ''),
    aiKilitNotunuYaz: () => {},
    aiKilitliBeklemeCumlesi: (_i, v) => v,
    buildChartPaths: () => null,
    emptyVis: (m) => String(m),
    covRow: () => '',
    flowRow: () => '',
    engineBrand: () => '',
    sectorLabelTR: (s) => String(s || ''),
  };
  const kaynaklar = Object.keys(adlar);
  // eslint-disable-next-line no-new-func
  const fabrika = new Function(
    ...kaynaklar,
    `${ORTAK_KAPILAR}\n${fonksiyonKaynagi('function bindVisibility(root, ins, traf, crawl, pencereGun, trafikHatasi)')}\nreturn bindVisibility;`,
  );
  fabrika(...kaynaklar.map((k) => adlar[k]))(belge.kok, ins, null, null, 7, false);
  return belge;
}

/** Üç yüzeyin toplam çıktısı: "hiçbir yüzeyde" iddiası bunun üstünde ölçülüyor. */
function tumYuzeyler(ins, yetki) {
  return [
    rakiplerEkrani(ins, yetki).tumMetin(),
    genelBakisSov(ins, yetki).tumMetin(),
    gorunurlukEkrani(ins, yetki).tumMetin(),
  ].join('\n───\n');
}

/* ═════════════ SENARYOLAR (sunucunun gerçek yükleriyle) ═════════════ */

const SEO_LIMITLERI = getPaketLimitleri('PRO', 'seo-danismanlik');
const SEO_YETKI = { plan: 'PRO', packageId: 'seo-danismanlik', limits: SEO_LIMITLERI };

/* Sunucunun SEO paketinde gerçekten gönderdiği yük.
   UYARI: `avgCompetitorScore:0` ve `clientGap:42` BİLEREK BOZUK: sunucu tarafı ayrıca
      düzeltiliyor, bu testin işi panelin doğru yükte de bozuk yükte de yalan
      söylememesi. İki katman birbirinin yedeği. */
const SEO_INS = Object.freeze({
  tenant: { id: 't1', name: 'Ornek', businessType: 'insaat' },
  clientScore: 42,
  avgCompetitorScore: 0,
  clientGap: 42,
  competitors: [
    { name: 'Rakip A', url: 'https://a.test', score: null },
    { name: 'Rakip B', url: 'https://b.test', score: null },
    { name: 'Rakip C', url: 'https://c.test', score: null },
  ],
  measurementScope: {
    runsPerQuery: 3, planRunsPerQuery: 3, narrowedByPlan: false, competitorAiMeasured: false,
  },
  aiVisibilityLocked: false,
  timeline: { weeks: [] },
  engines: [],
  coaching: null,
});

/** Rakip AI ölçümü AÇIK ama rakip taraması henüz bitmemiş (ikinci kapı). */
const BEKLEYEN_INS = Object.freeze({
  ...SEO_INS,
  measurementScope: { ...SEO_INS.measurementScope, competitorAiMeasured: true },
});

/** Gerçekten ölçülmüş hâl: sayılar BASILMAYA DEVAM etmeli (aşırı düzeltme yok). */
const OLCULMUS_INS = Object.freeze({
  ...SEO_INS,
  avgCompetitorScore: 42.5,
  clientGap: -0.5,
  competitors: [
    { name: 'Rakip A', url: 'https://a.test', score: 55 },
    { name: 'Rakip B', url: 'https://b.test', score: 30 },
  ],
  measurementScope: { ...SEO_INS.measurementScope, competitorAiMeasured: true },
});

/* ═════════════ 1. KATALOG SÖZLEŞMESİ ═════════════ */

test('SEO paketi katalogda rakip AI ölçümünü GERÇEKTEN kapatıyor (senaryonun dayanağı)', () => {
  assert.equal(SEO_LIMITLERI.rakipAiOlcumu, false,
    'Katalog değişmiş: bu dosyadaki senaryo artık gerçeği taklit etmiyor.');
  /* ⚠️ 09-03 kullanıcı kararı: 3 -> 1. Korunan kural sayı değil, TAKİBİN
     durması: ölçülmeyen şey yalnız rakibin AI skoru. 0 olsaydı bu dosyanın
     senaryosu (rakip satırı var, skoru null) gerçeği taklit etmezdi. */
  assert.ok(SEO_LIMITLERI.competitorsPerSite > 0,
    'Rakip TAKİBİ duruyor olmalı; ölçülmeyen şey yalnız rakibin AI skoru.');
});

/* ═════════════ 2. ANA İDDİA: HİÇBİR YÜZEYDE YÜZDE VE FARK YOK ═════════════ */

test('rakip skoru null + ölçüm kapalı → hiçbir yüzeyde "%0" yok', () => {
  const metin = tumYuzeyler(SEO_INS, SEO_YETKI);
  assert.ok(!/%0(?!\d)/.test(metin),
    'ÖLÇÜLMEMİŞ RAKİP SIFIR GİBİ BASILIYOR. Çıktı:\n' + metin);
});

test('rakip skoru null + ölçüm kapalı → hiçbir yüzeyde "42 önde/geride" farkı yok', () => {
  const metin = tumYuzeyler(SEO_INS, SEO_YETKI);
  assert.ok(!/42\s*(önde|geride)/.test(metin),
    'YAPILMAMIŞ ÖLÇÜME DAYANAN ÜSTÜNLÜK İDDİASI. Çıktı:\n' + metin);
  assert.ok(!/\+42/.test(metin), '"+42 önde" rozeti hâlâ basılıyor.');
  assert.ok(!/42 puan/.test(metin), 'Görünürlük özetinde "fark +42 puan" hâlâ var.');
});

test('rakip AI ölçümü AÇIK ama tarama bitmemişken de fark/yüzde basılmıyor (ikinci kapı)', () => {
  const metin = tumYuzeyler(BEKLEYEN_INS, { plan: 'PRO', packageId: 'yapay-zeka-danismanlik', limits: getPaketLimitleri('PRO', 'yapay-zeka-danismanlik') });
  assert.ok(!/%0(?!\d)/.test(metin), 'Taraması bitmemiş rakip "%0" olarak çiziliyor.');
  assert.ok(!/42\s*(önde|geride)/.test(metin), 'Ölçülmemiş rakibe karşı fark ilan ediliyor.');
});

test('sunucu sözleşmesi gelmese bile paket limiti aynı kapıyı kapatıyor', () => {
  const kapsamsiz = { ...SEO_INS };
  delete kapsamsiz.measurementScope;
  const metin = tumYuzeyler(kapsamsiz, SEO_YETKI);
  assert.ok(!/%0(?!\d)/.test(metin), 'measurementScope gelmediğinde sınıf yeniden açılıyor.');
  assert.ok(!/\+42/.test(metin), 'Fark rozeti paket limiti okunmadan basılıyor.');
});

/* ═════════════ 3. SEBEP SÖYLENİYOR (boş ekran arıza sanılmasın) ═════════════ */

test('rakip kartı skor yerine tire ve SEBEP basıyor', () => {
  const html = rakiplerEkrani(SEO_INS, SEO_YETKI).al('#compCards').innerHTML;
  assert.match(html, /Rakip A/, 'Rakip adı listeden düşmüş; satılan takip ekrandan siliniyor.');
  assert.match(html, /bu pakette ölçülmüyor/,
    'Kart neden boş olduğunu söylemiyor; kullanıcı olmayan bir taramayı bekler.');
  assert.ok(!/kıyas için tarama gerekiyor/.test(html),
    'O tarama bu pakette hiç koşmayacak; "tarama gerekiyor" demek yanlış yönlendirme.');
  assert.match(html, /—/, 'Skor yerine tire basılmıyor.');
});

test('pazar payı kartı ölçülmemiş rakibi çubukla çizmiyor, sayısını söylüyor', () => {
  const sov = rakiplerEkrani(SEO_INS, SEO_YETKI).al('#compSov').innerHTML;
  assert.match(sov, /3 rakip listede takip ediliyor/, 'Ölçülmeyen rakip sayısı söylenmiyor.');
  assert.ok(!/sovbar/.test(sov) || !/Rakip A/.test(sov),
    'Ölçülmemiş rakip için pazar payı çubuğu çiziliyor.');
});

test('fark rozeti nötrleniyor ve SEBEBİ yazıyor (eski değerde de kalmıyor)', () => {
  const belge = rakiplerEkrani(SEO_INS, SEO_YETKI);
  const rozet = belge.al('#compGap');
  assert.equal(rozet.className, 'badge', 'Rozet hâlâ yeşil/kırmızı durum sınıfı taşıyor.');
  assert.match(rozet.textContent, /ölçüm/, 'Rozet neden boş olduğunu söylemiyor.');
  assert.ok(!/önde|açık/.test(rozet.textContent + rozet.innerHTML), 'Rozet hâlâ fark ilan ediyor.');
});

test('insights HİÇ yokken rozet HÜKÜM KURMUYOR (arıza ölçüm durumu gibi sunulmuyor)', () => {
  /* UYARI: Tarayıcıda ölçüldü: insights ucu 500 verdiğinde kartın gövdesi
     "Görünürlük verileri alınamadı." derken rozet "kıyas için ölçüm gerekiyor"
     diyordu. Bilmediğimiz bir şeyi ilan etmek, düzelttiğimiz sınıfın aynısı. */
  const rozet = rakiplerEkrani(null, SEO_YETKI).al('#compGap');
  assert.equal(rozet.textContent, '—', 'Veri yokluğu ölçüm hükmüne çevriliyor.');
});

test('rakip kapsam cümlesi "sen başlatıyorsun" DEMİYOR (kullanıcı başlatamıyor)', () => {
  const cumle = new Function(
    '_panelYetki', 'store',
    `${fonksiyonKaynagi('function panelLimiti(')}\n${fonksiyonKaynagi('function panelOzellikAcik(')}\n`
    + `${fonksiyonKaynagi('function rakipSkoruTazeleniyorMu()')}\n${fonksiyonKaynagi('function rakipKapsamCumlesi()')}\n`
    + 'return rakipKapsamCumlesi;',
  )(SEO_YETKI, { role: 'CLIENT' })();
  assert.ok(!/sen başlatıyorsun/.test(cumle),
    'ÖLÇÜLMÜŞ KUSUR: bu pakette rakip ölçümünü kullanıcı BAŞLATAMIYOR '
    + '(citationScannerProcessor competitorId taşıyan işi reddediyor, /scan ucu competitorId almıyor).');
  assert.match(cumle, /AI skoru bu pakette ölçülmüyor/, 'Gerçek sebep söylenmiyor.');
  /* ⚠️ Sayı KATALOGTAN türetiliyor, elle yazılmıyor (09-03'te 3 -> 1 oldu ve
     elle yazılsaydı bu satır her sayı değişiminde kırılırdı). Korunan kural:
     cümle rakip takibinin DURDUĞUNU söylüyor. */
  assert.match(
    cumle, new RegExp(`site başına ${SEO_LIMITLERI.competitorsPerSite} rakip`),
    'Rakip takibi duruyor, cümle bunu da söylemeli.',
  );
});

test('ölçüm AÇIK + nöbet kapalı pakette "tazelenmiyor" cümlesi DURUYOR', () => {
  const yetki = { limits: { ...SEO_LIMITLERI, rakipAiOlcumu: true, otomatikAiTaramasi: false } };
  const cumle = new Function(
    '_panelYetki', 'store',
    `${fonksiyonKaynagi('function panelLimiti(')}\n${fonksiyonKaynagi('function panelOzellikAcik(')}\n`
    + `${fonksiyonKaynagi('function rakipSkoruTazeleniyorMu()')}\n${fonksiyonKaynagi('function rakipKapsamCumlesi()')}\n`
    + 'return rakipKapsamCumlesi;',
  )(yetki, { role: 'CLIENT' })();
  assert.match(cumle, /otomatik tazelenmiyor/,
    'Düzeltme fazla geniş: ölçümü açık olan pakette tazeleme uyarısı da kayboldu.');
});

/* ═════════════ 4. AŞIRI DÜZELTME YOK: GERÇEK ÖLÇÜM HÂLÂ ÇİZİLİYOR ═════════════ */

test('gerçekten ölçülmüş rakipler yüzdeyle ve farkla çiziliyor (regresyon kapısı)', () => {
  const belge = rakiplerEkrani(OLCULMUS_INS, { limits: getPaketLimitleri('PRO', 'yapay-zeka-danismanlik') });
  const kartlar = belge.al('#compCards').innerHTML;
  assert.match(kartlar, /%55/, 'Ölçülmüş rakip skoru basılmıyor.');
  assert.match(kartlar, /%30/, 'İkinci rakip düşmüş.');
  assert.match(kartlar, /13 önde/, 'Ölçülmüş fark rozeti kayboldu (55 - 42).');
  const rozet = belge.al('#compGap');
  assert.match(rozet.innerHTML, /önde|açık/, 'Ölçülmüş açık farkı rozeti basılmıyor.');
  const sov = belge.al('#compSov').innerHTML;
  assert.match(sov, /Ornek/, 'Kendi satırımız SoV listesinde yok.');
});

test('ölçülmüş 0 ile ölçülmemiş AYRI: gerçek sıfır skor basılıyor', () => {
  const sifir = {
    ...OLCULMUS_INS,
    avgCompetitorScore: 0,
    clientGap: 42,
    competitors: [{ name: 'Rakip A', url: 'https://a.test', score: 0 }],
  };
  const kartlar = rakiplerEkrani(sifir, { limits: getPaketLimitleri('PRO', 'yapay-zeka-danismanlik') }).al('#compCards').innerHTML;
  assert.match(kartlar, /%0/,
    'ÖLÇÜLMÜŞ sıfır de yutulmuş: süzgeç tipe değil truthy değere bakıyor olabilir.');
});

/* ═════════════ 5. GENEL BAKIŞ VE GÖRÜNÜRLÜK: AYNI KAPI ═════════════ */

test('Genel Bakış pazar payı kartı ölçülmemiş rakiple satır çizmiyor', () => {
  const belge = genelBakisSov(SEO_INS, SEO_YETKI);
  const sov = belge.al('sovBody').innerHTML;
  assert.ok(!/%0(?!\d)/.test(sov), 'Genel Bakış SoV kartında "%0" satırı var.');
  assert.match(sov, /ölçülmüyor/, 'Kart neden yalnız tek satır gösterdiğini söylemiyor.');
  const rozet = belge.al('sovGap');
  assert.ok(!/\+42/.test(rozet.innerHTML + rozet.textContent), 'Genel Bakış rozeti "+42 önde" diyor.');
});

test('Görünürlük ekranı rozet ve notunda rakip tarafı susuyor', () => {
  const belge = gorunurlukEkrani(SEO_INS, SEO_YETKI);
  const rozetler = belge.al('#visTlBadges').innerHTML;
  assert.match(rozetler, /Marka %42/, 'Kendi ölçümümüz de kayboldu (fazla geniş düzeltme).');
  assert.ok(!/Rakip %0/.test(rozetler), 'Rozette "Rakip %0" duruyor.');
  assert.ok(!/Fark/.test(rozetler), 'Ölçülmemiş rakibe karşı fark rozeti basılıyor.');
  const not = belge.al('#visTlNotes').innerHTML;
  assert.ok(!/rakip ortalaması %0/.test(not), 'Notta "rakip ortalaması %0" duruyor.');
  const msov = belge.al('#visMotorSov').innerHTML;
  assert.ok(!/%0(?!\d)/.test(msov), 'Motor SoV listesinde ölçülmemiş rakip "%0" çiziliyor.');
  assert.ok(!/ilk tam taramadan sonra görünür/i.test(msov),
    'Bu pakette o tarama hiç koşmayacak; bekleme cümlesi yanlış.');
});
