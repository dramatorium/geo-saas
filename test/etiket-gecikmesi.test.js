/**
 * Google etiketinin İLK BOYAMADAN SONRAYA alınması: zincir ve emniyet supapları.
 *
 * ⚠️⚠️ NEDEN VAR (08-21). Mobil PageSpeed skoru 70'te, LCP 7,1 sn'de takılıydı.
 *    Lighthouse'un LCP dökümü suçluyu gösterdi: görselin BAYTLARI 630 ms'de
 *    hazırdı, ama eleman 1.828 ms boyunca çizilmiyordu. `--blocked-url-patterns`
 *    ile tek tek ölçüldü (mobil, canlı):
 *      taban            skor 69 · LCP 6,8 sn
 *      etiket engelli   skor 83 · LCP 4,0 sn   ← tek büyük kalem
 *      font engelli     skor 73 · LCP 5,9 sn
 *      video engelli    skor 69 · LCP 6,9 sn   ← hero videosu MASUM
 *    Çözüm etiketi KALDIRMAK DEĞİL (o bir kullanıcı kararı, "advanced" kip),
 *    yalnız ZAMANLAMASINI ilk boyamanın arkasına almak.
 *
 * ⚠️⚠️ ASIL RİSK VERİ KAYBI, PERFORMANS DEĞİL. Gecikme yalnız bir zamanlayıcıya
 *    bağlansaydı, sayfayı iki saniye içinde terk eden ziyaretçi HİÇ sayılmazdı.
 *    Bu yüzden üç supap var ve bu dosya üçünü de AYRI AYRI sürüyor. Supaplardan
 *    biri sessizce silinirse burası kırmızıya döner.
 *
 * ⚠️ METİN TARAMASI DEĞİL. `test/ga4-riza-kapisi.test.js` yalnız "tetik koşulsuz
 *    mu" diye bakıyor; zincirin gerçekten yüklemeye vardığını ve iki kimliği
 *    birlikte götürdüğünü ÇALIŞTIRARAK ölçen tek yer burası.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { fonksiyonKaynagi } from './helpers/panelKaynak.js';

const KOK = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CEREZ = readFileSync(path.join(KOK, 'public/cerez.js'), 'utf8');

/** İki sabitin bildirim satırları (gövdeye aynen giriyor). */
function sabitler() {
  const satirlar = CEREZ.split('\n').filter((s) => /^\s*var ETIKET_(BEKLEME|TAVAN)\s*=/.test(s));
  assert.equal(satirlar.length, 2, 'ETIKET_BEKLEME / ETIKET_TAVAN sabitleri bulunamadı.');
  return satirlar.join('\n');
}

/**
 * `etiketiSirala` + `etiketiSimdiYukle`i sahte bir tarayıcıda çalıştırılabilir yapar.
 *
 * ⚠️ `setTimeout` ve `window`/`document` PARAMETRE olarak geçiliyor: `new Function`
 *    gövdesi aksi hâlde gerçek global'leri görür ve test gerçek zamanı beklerdi.
 */
function ortam({ readyState = 'loading', bostaVar = true } = {}) {
  const yuklenen = [];
  const saat = []; // { fn, ms }
  const bosta = []; // requestIdleCallback kuyruğu
  const dinDoc = [];
  const dinWin = [];

  const ekle = (kap) => (tip, fn) => kap.push({ tip, fn });
  const cikar = (kap) => (tip, fn) => {
    for (let i = kap.length - 1; i >= 0; i -= 1) {
      if (kap[i].tip === tip && kap[i].fn === fn) kap.splice(i, 1);
    }
  };

  const belge = {
    readyState,
    visibilityState: 'visible',
    addEventListener: ekle(dinDoc),
    removeEventListener: cikar(dinDoc),
  };
  const pencere = { addEventListener: ekle(dinWin), removeEventListener: cikar(dinWin) };
  if (bostaVar) pencere.requestIdleCallback = (fn) => bosta.push(fn);

  const piksel = [];
  /* ⚠️ Sayfa görüntüleme dönüşümü de aynı zincirin ucunda (2026-10-10):
     `etiketiSirala` supabı ateşlediğinde yükleyiciyle birlikte çağrılıyor.
     Gerçek fonksiyon yerine sayacı enjekte ediliyor, `etiketiYukle` ve
     `pikseliYukle` ile AYNI gerekçeyle: bu süitin konusu ZAMANLAMA. Olayın
     içeriği ve rıza kapısı `cerez-uctan-uca` süitinde gerçek dosyayla
     ölçülüyor. */
  const sayfaDonusumu = [];
  const eleman = (ad) => ({ ad, contains: (d) => d && d.icinde === ad });
  const bant = eleman('bant');
  const dlg = eleman('dlg');

  const govde = [
    sabitler(),
    fonksiyonKaynagi('function etiketiSimdiYukle()', CEREZ),
    fonksiyonKaynagi('function etiketiSirala()', CEREZ),
    'return etiketiSirala;',
  ].join('\n');

  /* ⚠️ META PİKSELİ AYNI ZAMANLAYICIYI PAYLAŞIYOR (09-02) ve casusu bu yüzden
     var: `etiketiSimdiYukle` artık `pikseliYukle`yi de çağırıyor. Gerçek
     fonksiyon yerine sayaç enjekte ediliyor çünkü bu süitin konusu ZAMANLAMA,
     yükleyicinin içi değil (`etiketiYukle` de aynı sebeple stub).
     ⚠️ Bu casus olmadan sandbox `ReferenceError` veriyordu; enjekte etmek
        yerine çağrıyı `etiketiSimdiYukle`den çıkarmak, pikseli ilk boyamanın
        ortasına salmak olurdu (gerekçe cerez.js -> pikseliYukle notunda). */
  // eslint-disable-next-line no-new-func
  const sirala = new Function(
    'window', 'document', 'setTimeout', 'etiketiYukle', 'pikseliYukle',
    'sayfaDonusumunuGonder', 'ADS_KIMLIK', 'GA_KIMLIK', 'bant', 'dlg',
    govde,
  )(
    pencere,
    belge,
    (fn, ms) => { saat.push({ fn, ms }); return saat.length; },
    (liste) => yuklenen.push(liste),
    () => { piksel.push(1); },
    () => { sayfaDonusumu.push(1); },
    'AW-TEST',
    'G-TEST',
    bant,
    dlg,
  );

  /** Kayıtlı dinleyicilere olay dağıtır. */
  const dagit = (kap, tip, olay = {}) => {
    for (const d of kap.slice()) if (d.tip === tip) d.fn(olay);
  };

  return {
    sirala,
    yuklenen,
    /** Meta pikselinin kaç kez yüklenmeye çalışıldığı. */
    pikselSayisi: () => piksel.length,
    /** Sayfa görüntüleme dönüşümünün kaç kez denendiği. */
    donusumSayisi: () => sayfaDonusumu.length,
    belge,
    /** `load` olayını ateşler. */
    load: () => dagit(dinWin, 'load'),
    /** Bekleyen tüm setTimeout'ları çalıştırır. */
    saatiBosalt: () => { const k = saat.splice(0); for (const z of k) z.fn(); },
    /** Bekleyen tüm requestIdleCallback'leri çalıştırır. */
    bostayaGec: () => { const k = bosta.splice(0); for (const f of k) f(); },
    etkilesim: (tip, icinde = null) => dagit(dinDoc, tip, { target: icinde ? { icinde } : {} }),
    gorunurluk: (deger) => { belge.visibilityState = deger; dagit(dinDoc, 'visibilitychange', {}); },
    kalanDoc: () => dinDoc.length,
    zamanSayisi: () => saat.length,
  };
}

test('etiket İLK BOYAMA sırasında yüklenmiyor (asıl kazanç bu)', () => {
  const o = ortam();
  o.sirala();
  assert.deepEqual(o.yuklenen, [],
    'etiket sıralanır sıralanmaz yükleniyor: gecikmenin hiçbir anlamı kalmaz.');
  o.load();
  assert.deepEqual(o.yuklenen, [],
    '`load` anında yükleniyor: LCP penceresi `load`tan sonra da sürebiliyor, ek bekleme şart.');
});

test('asıl yol: load → bekleme → boşta kalma → İKİ ürün birden', () => {
  const o = ortam();
  o.sirala();
  o.load();
  o.saatiBosalt(); // ETIKET_BEKLEME doldu
  assert.deepEqual(o.yuklenen, [], 'boşta kalma beklenmeden yükleniyor.');
  o.bostayaGec();
  assert.deepEqual(o.yuklenen, [['AW-TEST', 'G-TEST']],
    'zincir yüklemeye varmıyor ya da iki ürünü birlikte yapılandırmıyor.');
  /* ⚠️ Dönüşüm de AYNI zincirin ucunda: ayrı bir yola bağlanırsa rıza veren
     ziyaretçinin sayfa görüntülemesi Ads'e hiç gitmez. */
  assert.equal(o.donusumSayisi(), 1,
    'sayfa görüntüleme dönüşümü zincirin ucunda tetiklenmiyor.');
});

test('requestIdleCallback yoksa setTimeout yedeği yüklüyor (eski Safari)', () => {
  const o = ortam({ bostaVar: false });
  o.sirala();
  o.load();
  o.saatiBosalt(); // ETIKET_BEKLEME
  o.saatiBosalt(); // ETIKET_TAVAN yedeği
  assert.deepEqual(o.yuklenen, [['AW-TEST', 'G-TEST']],
    'boşta kalma API\'si olmayan tarayıcıda etiket HİÇ yüklenmiyor: o ziyaretçiler ölçümden düşer.');
});

test('betik `load`tan SONRA çalışırsa yine yükleniyor (readyState=complete)', () => {
  /* ⚠️ Bu dal sessizce ölürse `load` olayını kaçıran her sayfa görüntülemesi
     kaybolur ve arıza yalnız yavaş bağlantılarda görünür. */
  const o = ortam({ readyState: 'complete' });
  o.sirala();
  o.saatiBosalt();
  o.bostayaGec();
  assert.deepEqual(o.yuklenen, [['AW-TEST', 'G-TEST']],
    '`load` çoktan geçmişken zincir hiç başlamıyor.');
});

test('SUPAP 1: ilk etkileşim etiketi hemen yüklüyor', () => {
  for (const tip of ['pointerdown', 'keydown', 'touchstart', 'wheel']) {
    const o = ortam();
    o.sirala();
    o.etkilesim(tip);
    assert.deepEqual(o.yuklenen, [['AW-TEST', 'G-TEST']],
      `${tip} supabı çalışmıyor: okumadan kaydırıp çıkan ziyaretçi sayılmaz.`);
  }
});

test('SUPAP 2: sekme gizlenince etiket yükleniyor (sayfayı terk etme)', () => {
  const o = ortam();
  o.sirala();
  o.gorunurluk('hidden');
  assert.deepEqual(o.yuklenen, [['AW-TEST', 'G-TEST']],
    'sayfa terk edilirken etiket yüklenmiyor: hızlı çıkan ziyaretçi hiç sayılmaz.');
});

test('sekme GÖRÜNÜR olduğunda supap tetiklenmiyor', () => {
  const o = ortam();
  o.sirala();
  o.gorunurluk('visible');
  assert.deepEqual(o.yuklenen, [], 'visibilitychange yönü kontrol edilmiyor.');
});

test('BANT TUZAĞI: bant/panel içindeki tıklama supap DEĞİL', () => {
  /* ⚠️⚠️ "Reddet"e basmak da bir `pointerdown` üretiyor. Ayrım olmasaydı etiket
     tam da REDDEDİLMEDEN ÖNCE yüklenir, ardından `karar()` içindeki
     `etiketYuklendi` dalı sayfayı gereksiz yere yenilerdi. */
  for (const nerede of ['bant', 'dlg']) {
    const o = ortam();
    o.sirala();
    o.etkilesim('pointerdown', nerede);
    assert.deepEqual(o.yuklenen, [],
      `${nerede} içindeki tıklama etiketi tetikliyor: reddetmeden önce yükleniyor demektir.`);
  }
  /* Bant dışına basınca yine çalışmalı — kapı kapanıp kalmasın. */
  const o = ortam();
  o.sirala();
  o.etkilesim('pointerdown', 'bant');
  o.etkilesim('pointerdown');
  assert.deepEqual(o.yuklenen, [['AW-TEST', 'G-TEST']],
    'bant içi tıklamadan sonra supap kalıcı olarak kapanmış.');
});

test('supaplar birden çok kez ateşlense de etiket BİR KEZ yükleniyor', () => {
  const o = ortam();
  o.sirala();
  o.etkilesim('pointerdown');
  o.etkilesim('wheel');
  o.gorunurluk('hidden');
  o.load();
  o.saatiBosalt();
  o.bostayaGec();
  assert.equal(o.yuklenen.length, 1,
    'etiket birden fazla kez yükleniyor: Google "sayfa başına tek Google etiketi" diyor.');
});

test('yükleme olunca dinleyiciler sökülüyor (sızıntı bırakmıyor)', () => {
  const o = ortam();
  o.sirala();
  assert.ok(o.kalanDoc() > 0, 'hiç dinleyici kurulmamış.');
  o.etkilesim('pointerdown');
  assert.equal(o.kalanDoc(), 0,
    'etiket yüklendikten sonra dinleyiciler duruyor: her kaydırmada boşa çağrı üretirler.');
});

/* ═══════ 2026-08-22: ÇİFT YAPILANDIRMA (çift page_view) ═══════ */

/**
 * GERÇEK `etiketiYukle`i sahte DOM'da koşturur ve `gtag('config', ...)`
 * çağrılarını sayar.
 *
 * ⚠️⚠️ NEDEN `config` SAYILIYOR, BETİK DEĞİL. Yukarıdaki testler `etiketiYukle`i
 *    STUB'lıyor ve betik sayısını ölçüyor; kusur betik sayısında GÖRÜNMÜYORDU
 *    (iki durumda da 1). Yanlış şeyi sayan bir nöbetçi, yanlış güven veriyor.
 */
function etiketOrtami() {
  const eklenen = [];
  const dl = [];
  const belge = {
    createElement: () => ({ set onload(f) { this._onload = f; }, get onload() { return this._onload; },
      set onerror(f) { this._onerror = f; }, get onerror() { return this._onerror; } }),
    head: { appendChild: (s) => eklenen.push(s) },
  };
  const govde = [
    'var etiketYuklendi = false;',
    'var yapilandirilan = {};',
    fonksiyonKaynagi('function etiketiYukle(kimlikler)', CEREZ),
    'return { etiketiYukle: etiketiYukle };',
  ].join('\n');
  // eslint-disable-next-line no-new-func
  const api = new Function('document', 'gtag', govde)(
    belge,
    (...a) => dl.push(a),
  );
  return {
    yukle: (k) => api.etiketiYukle(k),
    eklenen,
    /* ⚠️ YALNIZ EN SON eklenen betiğin `onload`u ateşleniyor: hata almış bir
       betik gerçek tarayıcıda `onload` vermez, hepsini ateşlemek düzenek
       artefaktı üretirdi. */
    onloadAtesle: () => { const s = eklenen[eklenen.length - 1]; if (s && s._onload) s._onload(); },
    onerrorAtesle: () => { const s = eklenen[eklenen.length - 1]; if (s && s._onerror) s._onerror(); },
    config: (id) => dl.filter((a) => a[0] === 'config' && a[1] === id).length,
    js: () => dl.filter((a) => a[0] === 'js').length,
  };
}

test('⚠️⚠️ vana, YÜKLENMEKTE olan etiketi İKİNCİ KEZ yapılandırmıyor', () => {
  /* Ziyaretçi "Hepsini Kabul Et"e basıyor (etiket yüklenmeye başlıyor), gtag.js
     inerken sayfayı kaydırıyor. Eski kodda `yapilandirilan` işareti `onload`ta
     yazıldığı için ikinci çağrı `yapilandir()`ı HEMEN koşturuyor, sonra `onload`
     bir kez daha koşturuyordu: her `config` bir `page_view` demek, yani rıza
     veren kitlenin GA4 sayfa görüntülemesi iki katına çıkıyordu. */
  const o = etiketOrtami();
  o.yukle(['AW-TEST', 'G-TEST']);   // karar(true)
  o.yukle(['AW-TEST', 'G-TEST']);   // vana (kaydırma/dokunma/sekme terk/zamanlayıcı)
  o.onloadAtesle();
  assert.equal(o.eklenen.length, 1, 'etiket betiği iki kez eklendi');
  assert.equal(o.config('AW-TEST'), 1, `AW ${o.config('AW-TEST')} kez yapılandırıldı: çift page_view`);
  assert.equal(o.config('G-TEST'), 1, `GA4 ${o.config('G-TEST')} kez yapılandırıldı: çift page_view`);
  assert.equal(o.js(), 1, '`gtag("js")` iki kez gönderildi');
});

test('⚠️ SONRADAN açılan ikinci ürün yine yapılandırılıyor (aşırı düzeltme yok)', () => {
  /* Kullanıcı önce yalnız birini onaylayıp sonra ayarlardan diğerini açabiliyor;
     erken işaretleme bu yolu kapatmamalı. */
  const o = etiketOrtami();
  o.yukle(['AW-TEST']);
  o.onloadAtesle();
  o.yukle(['AW-TEST', 'G-TEST']);
  assert.equal(o.config('AW-TEST'), 1, 'ilk ürün tekrar yapılandırıldı');
  assert.equal(o.config('G-TEST'), 1, 'sonradan açılan ürün hiç yapılandırılmadı');
});

test('⚠️ yükleme BAŞARISIZ olursa işaret geri alınıyor (kimlik kilitlenmesin)', () => {
  /* Erken işaretlemenin bedeli: ağ hatası sonrası kimlik "yapılandırıldı" kalıp
     ayarlardan tekrar açmak hiçbir şey yapmazdı. */
  const o = etiketOrtami();
  o.yukle(['AW-TEST']);
  o.onerrorAtesle();
  o.yukle(['AW-TEST']);
  o.onloadAtesle();
  assert.equal(o.config('AW-TEST'), 1, 'hata sonrası etiket bir daha hiç yapılandırılamıyor');
});
