/**
 * TARAMA ŞERİDİ: panelin çizdiği şey doğru mu.
 *
 * ⚠️⚠️ ÇİZİM DAVRANIŞLA SINANIYOR. `taramaSeridiCiz` panel kaynağından
 *    çıkarılıp GERÇEKTEN çalıştırılıyor (sahte DOM ile); kaynakta metin arayan
 *    bir nöbetçi, fonksiyon hiç çağrılmasa da yeşil kalırdı. Bu depoda
 *    "kod pakette var, kod çağrılıyor, çağrılan şey var" ayrımı defalarca
 *    yakalandı.
 *
 * ⚠️ Panel tek küresel kapsamda birleştirilip servis ediliyor (server.js →
 *    PANEL_PARCALARI), yani parça tek başına içe aktarılamıyor. Fonksiyonlar
 *    kaynaktan alınıp yalıtılmış bir kapsamda değerlendiriliyor.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const KOD = fs.readFileSync(path.join(process.cwd(), 'panel/09-yonlendirme.js'), 'utf8');

/** Panelden çizim fonksiyonlarını yalıtılmış kapsamda kur. */
function kurulum() {
  const parcalar = ['TR_BASLIK', 'TR_SURUYOR', 'trSure', 'trGecen', 'trSeritKabi', 'taramaSeridiCiz'];
  const bas = KOD.indexOf('const TR_BASLIK');
  const son = KOD.indexOf('let _taramaNesli');
  assert.ok(bas > 0 && son > bas, 'çizim bloğu bulunamadı: dosya yeniden düzenlenmiş olabilir');
  const govde = KOD.slice(bas, son);
  for (const ad of parcalar) {
    assert.ok(govde.includes(ad), `${ad} çizim bloğunda yok`);
  }

  /* ⚠️⚠️ `hidden: false` ILE BASLIYOR, BILEREK. Duzenek `hidden: true` ile
     kuruluyordu ve "durum YOK ise serit gizleniyor" testi kendi baslangic
     degerini geri okuyordu: `kap.hidden = true` satiri kaynaktan SILINSE bile
     test yesil kaliyordu (mutasyonla olculdu). Serit gercekte yoklama
     dongusunde tekrar tekrar ciziliyor, yani onemli olan GORUNURKEN
     gizlenebilmesi. */
  const kap = {
    hidden: false,
    innerHTML: '',
    querySelector() { return null; },
  };
  const belge = { getElementById: (id) => (id === 'ovScanStatus' ? kap : null) };
  const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));

  // eslint-disable-next-line no-new-func
  const fabrika = new Function('document', 'esc', `${govde}; return { taramaSeridiCiz, trSure, trGecen };`);
  return { kap, ...fabrika(belge, esc) };
}

function ciz(durum) {
  const o = kurulum();
  o.taramaSeridiCiz(durum);
  return { html: o.kap.innerHTML, gizli: o.kap.hidden };
}

/* ══════════════ hangi gösterge ══════════════ */

test('⚠️⚠️ yüzde BİLİNİYORSA çubuk, o yüzdeyle', () => {
  const { html } = ciz({ durum: 'OLCULUYOR', yuzde: 45, tamamlanan: 9, toplam: 20, gecenSaniye: 180, kalanSaniye: 220 });
  assert.match(html, /tr-bar/);
  assert.match(html, /width:45%/, 'çubuk gerçek yüzdeyi göstermeli');
  assert.ok(!/belirsiz/.test(html), 'yüzde varken belirsiz hareket gösterilmemeli');
  assert.match(html, /tr-halka/, 'ölçülürken dönen halka da olmalı');
});

test('⚠️⚠️ yüzde BİLİNMİYORSA sahte dolum YOK, belirsiz hareket var', () => {
  const { html } = ciz({ durum: 'OLCULUYOR', yuzde: null, gecenSaniye: 90, kalanSaniye: null });
  assert.match(html, /tr-bar belirsiz/, 'kaynağı olmayan bir dolum yanlış bilgi verir');
  assert.ok(!/style="width:/.test(html), 'belirsiz çubuğa yüzde yazılmamalı');
  assert.match(html, /dayanak yok/i, 'kullanıcıya neden süre yazmadığımız söylenmeli');
});

/* ══════════════ süre dürüstlüğü ══════════════ */

test('⚠️⚠️ kalan süre YOKSA hiçbir dakika yazılmıyor', () => {
  const { html } = ciz({ durum: 'OLCULUYOR', yuzde: 10, tamamlanan: 2, toplam: 20, gecenSaniye: 40, kalanSaniye: null });
  assert.ok(!/kaldı/.test(html), 'dayanak yokken kalan süre iddia edilemez');
  /* ⚠️ "ölçüm bitti" DEĞİL "soru soruldu": sayaç KOŞU başına artıyor ama bir
     motor sonradan düşerse o koşular skora hiç katılmıyor, yani çubuk %67
     gösterirken kayda geçen ölçüm sıfır olabiliyor. Sorulan soru sayısı her
     hâlükârda doğru. */
  assert.match(html, /2\/20 soru soruldu/, 'bunun yerine ölçülen gerçek yazılmalı');
  assert.ok(!/ölçüm bitti/.test(html), 'sayılmayabilecek koşular "ölçüm bitti" diye sunulamaz');
});

test('kalan süre varsa yazılıyor ve kaba (kesin dakika iddiası yok)', () => {
  const { html } = ciz({ durum: 'OLCULUYOR', yuzde: 50, tamamlanan: 10, toplam: 20, gecenSaniye: 200, kalanSaniye: 200 });
  assert.match(html, /~3 dk kaldı/);
});

test('trSure: 90 sn altı saniyeye yuvarlanıyor, üstü dakikaya', () => {
  const o = kurulum();
  assert.equal(o.trSure(42), '~40 sn');
  assert.equal(o.trSure(200), '~3 dk');
  assert.equal(o.trSure(null), '', 'null süre boş metin, "0" değil');
});

/* ══════════════ sırada ══════════════ */

test('⚠️ sıradaki işte çubuk YOK (henüz başlamadı)', () => {
  const { html } = ciz({ durum: 'SIRADA', beklenenSure: 420 });
  assert.ok(!/tr-bar/.test(html), 'başlamamış iş için ilerleme çubuğu gösterilemez');
  assert.match(html, /yaklaşık 7 dakika/, 'söylenebilecek dürüst şey: başlayınca ne kadar sürer');
  assert.match(html, /tr-halka durgun/, 'halka dönmemeli, iş çalışmıyor');
});

test('⚠️ geçmişi olmayan ilk taramada süre İDDİA EDİLMİYOR', () => {
  const { html } = ciz({ durum: 'SIRADA', beklenenSure: null });
  assert.match(html, /henüz bilmiyoruz/i);
  assert.ok(!/dakika sürer/.test(html), 'dayanak yokken dakika uydurulamaz');
});

/* ══════════════ biten durumlar ══════════════ */

test('biten taramada SONUÇ söyleniyor, motor oranı söylenmiyor', () => {
  /* ⚠️⚠️ "2/2 motor ölçüldü" İDDİASI 2026-10-04'TE KALDIRILDI (ürün kararı,
     kullanıcı): "ne olursa olsun motor eksik olsa bile kullanıcıya
     söylenmemeli ve sonuç çıkmalı". Oran tam kapsamda zararsız görünüyor ama
     AYNI DAL eksik kapsamda da koşuyor ve orada kendiliğinden "1/2" olup
     kararı delerdi. Ölçülen motor sayısı AI Görünürlük başlığında duruyor. */
  const { html } = ciz({ durum: 'BITTI', kapsam: { tam: true, olculen: 2, etkin: 2, dusenler: [] } });
  assert.match(html, /Skor güncellendi/);
  assert.match(html, /tr-isaret ok/);
  assert.ok(!/motor ölçüldü/.test(html), 'motor oranı şeride geri gelmiş');
});

test('⚠️⚠️ EKSİK KAPSAM biten tarama GİBİ çiziliyor (düşen motor söylenmiyor)', () => {
  /* ⚠️⚠️ BU TESTİN YÖNÜ 2026-10-04'TE DEĞİŞTİ. Eski hâli tam tersini
     kilitliyordu: düşen motorun ADI, yarım dolu uyarı çubuğu ve "Skor
     yayınlanmadı" cümlesi aranıyordu. Bugünkü kural: kısmi kapsam müşteri
     yüzeyinde bir olay değil ve skor her hâlükârda yayınlanıyor (sunucu
     tarafı 09-19'da `sonOlcumOzeti` ile buna geçmişti).
     İddia silinmedi, çevrildi: eski cümleler bir gün geri gelirse görülsün. */
  const { html } = ciz({ durum: 'EKSIK', kapsam: { tam: false, olculen: 1, etkin: 2, dusenler: ['ChatGPT'] } });
  assert.match(html, /Skor güncellendi/, 'eksik kapsamda da sonuç çıkmalı');
  assert.match(html, /tr-isaret ok/, 'eksik kapsam uyarı ikonuyla çizilmemeli');
  assert.ok(!/ChatGPT/.test(html), 'düşen motorun adı şeride geri gelmiş');
  assert.ok(!/Skor yayınlanmadı/.test(html), '"skor yayınlanmadı" cümlesi geri gelmiş');
  assert.ok(!/tr-bar uyari/.test(html), 'yarım dolu uyarı çubuğu geri gelmiş');
  assert.ok(!/Tarama bitti, ölçüm eksik/.test(html), 'eksik başlığı geri gelmiş');
});

test('⚠️ düşen motor adı bilinmiyorsa da aynı cümle kuruluyor', () => {
  const { html } = ciz({ durum: 'EKSIK', kapsam: { tam: false, olculen: 1, etkin: 2, dusenler: [] } });
  assert.match(html, /Skor güncellendi/);
  assert.ok(!/ölçüm yapamadı/.test(html), 'eksiklik cümlesi geri gelmiş');
});

test('⚠️⚠️ başarısız tarama OLMAYAN bir kurtarmayı vaat etmiyor', () => {
  /* Bu testin eski hali tam TERSİNİ kilitliyordu ("yeniden deneniyor" ara) ve
     iddia yanlıştı: `BASARISIZ` iki ham durumdan geliyor ve ikisi de kendi
     kendine tekrarlanmıyor.
       FAILED -> `services/queue/worker.js` bunu YALNIZ `isFinalFailure`
                 doğruyken yazıyor, yani deneme hakları bittikten sonra.
       PAUSED -> devre kesici işi park ediyor; aynı dosyanın başlığı "tekrar
                 denenmez" diyor, `services/queue/dlq.js` ile ADMIN elle alıyor.
     Panel beklemeyi öneriyordu; kullanıcı hiç gelmeyecek bir tekrarı bekliyordu. */
  const { html } = ciz({ durum: 'BASARISIZ' });
  assert.match(html, /tr-isaret kotu/);
  assert.match(html, /kendiliğinden tekrarlanmayacak/,
    'kullanıcıya taramanın kendi kendine tekrarlanmayacağı söylenmeli');
  assert.ok(!/otomatik olarak yeniden deneniyor/i.test(html),
    'olmayan bir otomatik tekrar vaat edilemez');
});

test('⚠️⚠️ BİTTİ ama ölçüm kaydı YOKSA "skor güncellendi" DENMİYOR', () => {
  /* `kapsam` null tam olarak "bu taramaya ait ölçüm kaydını okuyamadık"
     demek (sunucu kaydı izleyicinin zaman penceresinden arıyor). Eski dal
     koşulsuz "Skor güncellendi." yazıyordu, yani dayanağı olmayan bir
     iddiaydı. Modülün kendi kuralı: ölçemedik ile sonuç yok aynı cümle değil. */
  const { html } = ciz({ durum: 'BITTI' });
  assert.ok(!/Skor güncellendi/.test(html), 'kapsam yokken skor iddiası kurulamaz');
  assert.match(html, /okuyamadık/, 'okunamadığı açıkça söylenmeli');
  const dolu = ciz({ durum: 'BITTI', kapsam: { tam: true, olculen: 3, etkin: 3, dusenler: [] } }).html;
  assert.match(dolu, /Skor güncellendi/, 'kapsam VARKEN cümle kurulmaya devam etmeli');
});

test('⚠️ ATLANDI hata gibi GÖSTERİLMİYOR ve gerekçesi yazılıyor', () => {
  const { html } = ciz({ durum: 'ATLANDI', skipCode: 'PLAN', skipReason: 'Paketiniz AI ölçümü içermiyor.' });
  assert.ok(!/tr-isaret kotu/.test(html), 'plan kararı kırmızı gösterilemez');
  assert.match(html, /tr-isaret notr/);
  assert.match(html, /Paketiniz AI ölçümü içermiyor/);
  assert.match(html, /data-screen="billing"/, 'plan engelinde çıkış yolu gösterilmeli');
});

/* ══════════════ güvenlik ve boş durum ══════════════ */

test('⚠️⚠️ sunucudan gelen metin KAÇIŞLA basılıyor (HTML enjeksiyonu yok)', () => {
  const { html } = ciz({ durum: 'ATLANDI', skipReason: '<img src=x onerror=alert(1)>' });
  assert.ok(!/<img/.test(html), 'atlama gerekçesi ham HTML olarak basılmamalı');
  assert.match(html, /&lt;img/);
});

test('⚠️ düşen motor adı ŞERİDE HİÇ BASILMIYOR (kaçış sorusu da ortadan kalkıyor)', () => {
  /* Eskiden ad basılıyordu ve bu test yalnız KAÇIŞI ölçüyordu. 2026-10-04
     ürün kararından sonra ad hiç basılmıyor; iddia "kaçışlı mı" değil
     "hiç var mı" oldu, yoksa test kendiliğinden boşa düşerdi. */
  const { html } = ciz({ durum: 'EKSIK', kapsam: { olculen: 0, etkin: 1, dusenler: ['<b>x</b>'] } });
  assert.ok(!/<b>x<\/b>/.test(html), 'ham HTML basılmış');
  assert.ok(!/x/.test(html.replace(/[^>]*>/g, '')) || !/&lt;b&gt;x/.test(html),
    'düşen motorun adı şeritte görünüyor');
});

test('⚠️ durum YOK ise şerit gizleniyor (önce görünür çizilip sonra kapanıyor)', () => {
  /* GORUNUR DURUMDAN GECILIYOR: dogrudan `YOK` cizmek duzenegin baslangic
     degerini olcerdi, urunu degil. Gercek akis da bu: serit yoklama
     dongusunde once dolu ciziliyor. */
  const o = kurulum();
  o.taramaSeridiCiz({ durum: 'OLCULUYOR', yuzde: 40, tamamlanan: 8, toplam: 20, gecenSaniye: 60 });
  assert.equal(o.kap.hidden, false, 'ön koşul: dolu durum şeridi açmalı');
  assert.ok(o.kap.innerHTML.length > 0);

  o.taramaSeridiCiz({ durum: 'YOK' });
  assert.equal(o.kap.hidden, true, 'YOK durumunda şerit gizlenmeli');
  assert.equal(o.kap.innerHTML, '', 'boş kutu bırakmamalı');

  o.taramaSeridiCiz({ durum: 'BITTI', kapsam: { tam: true, olculen: 2, etkin: 2, dusenler: [] } });
  assert.equal(o.kap.hidden, false, 'ön koşul: yeniden açılabilmeli');
  o.taramaSeridiCiz(null);
  assert.equal(o.kap.hidden, true, 'yanıt hiç gelmediğinde de kapanmalı');
});

/* ══════════════ yoklama döngüsü: DAVRANIŞLA ══════════════
   ⚠️⚠️ NEDEN KAYNAK TARAMASI DEĞİL. Bu döngünün eski nöbetçisi
      (`test/panel-olu-kontroller.test.js`) kaynakta `if (!guncelMi()) return;`
      dizesini arıyordu ve şu hatayı GÖREMEDİ: `runScan` döngüyü DÜĞMEYLE
      açıyor (nesil N), panelin herhangi bir tazelemesi `wirePanelActions` ->
      `taramaSeridiKur` yolundan döngüyü DÜĞMESİZ + `yenile:false` yeniden
      açıyordu (nesil N+1). Eski döngü bir sonraki turunda `guncelMi()` false
      görüp `return` ediyor, yani düğmeyi serbest bırakan satıra HİÇ
      ulaşmıyordu: "Tarama başladı..." kalıcı olarak kilitli kalıyor, tarama
      bitince panel de tazelenmiyordu. Kaynak taraması yeşildi, ürün bozuktu.
   ⚠️ `setTimeout` enjekte ediliyor: zamanlayıcı testte elle sürülüyor, yani
      gerçek 5/10/20 saniyelik geri çekilme beklenmeden davranış ölçülebiliyor. */

/** Yoklama bloğunu (çizim + takip + runScan) yalıtılmış kapsamda kurar. */
function takipKurulumu(yanitlar) {
  const bas = KOD.indexOf('const TR_BASLIK');
  const son = KOD.indexOf('/* ——— PANEL AKSİYON DÜĞMELERİ ———');
  assert.ok(bas > 0, 'çizim bloğunun başı bulunamadı');
  assert.ok(son > bas, 'takip bloğunun sonu bulunamadı: sınır dizesi değişmiş olabilir');
  const govde = KOD.slice(bas, son);
  /* ⚠️ DİLİM SINIRI AÇIKÇA DOĞRULANIYOR. Bu depoda `indexOf` -1 dönünce
     `slice` sessizce dosyanın tamamını alıyor ve nöbetçi hedefini kaybediyor;
     aynı hata bu oturumda üç ayrı testte ölçüldü. */
  for (const ad of ['async function taramaTakibiBaslat(', 'async function runScan(',
    'async function taramaSeridiKur(', 'function trDugmeAc(']) {
    assert.ok(govde.includes(ad), `dilim ${ad} kapsamıyor: sınırlar bozuk`);
  }
  assert.ok(govde.length < 12_000, `dilim beklenenden uzun (${govde.length}): sınır kaymış olabilir`);

  const kap = { hidden: false, innerHTML: '', querySelector() { return null; } };
  const belge = { getElementById: (id) => (id === 'ovScanStatus' ? kap : null) };
  const esc = (v) => String(v ?? '');

  const sayac = { durumSorgusu: 0, baslatma: 0, tazeleme: 0, cagrilanYollar: [] };
  const zamanlayicilar = [];
  /* ⚠️ YOLA GÖRE AYRILIYOR. Tek sayaç kullanmak `runScan`in POST'unu da durum
     yoklaması sayıyordu ve "kaç yoklama koştu" iddiası bir fazla çıkıyordu. */
  const api = async (yol) => {
    sayac.cagrilanYollar.push(yol);
    if (yol.endsWith('/scan')) { sayac.baslatma += 1; return { error: false }; }
    sayac.durumSorgusu += 1;
    const y = yanitlar.length > 1 ? yanitlar.shift() : yanitlar[0];
    if (y && y.hata) throw new Error('ağ');
    return y;
  };
  // eslint-disable-next-line no-new-func
  const fabrika = new Function(
    'document', 'esc', 'api', 'wireOverviewData', 'toast', 'setTimeout',
    `${govde}; return { taramaTakibiBaslat, runScan, taramaSeridiKur, taramaSeridiCiz };`,
  );
  const mod = fabrika(
    belge, esc, api,
    () => { sayac.tazeleme += 1; },
    () => {},
    (fn) => { zamanlayicilar.push(fn); return zamanlayicilar.length; },
  );
  /** Bekleyen zamanlayıcıları sırayla çalıştırır. */
  const sur = async (adim = 1) => {
    for (let i = 0; i < adim; i += 1) {
      const fn = zamanlayicilar.shift();
      if (!fn) break;
      await fn();
    }
  };
  return { ...mod, kap, sayac, zamanlayicilar, sur };
}

/** Panelin gerçek tarama düğmesini taklit eder. */
function sahteDugme() {
  return { disabled: false, innerHTML: 'AI taraması başlat', dataset: {}, textContent: '' };
}

test('⚠️⚠️ HATANIN KENDİSİ: panel tazelemesi çalışan taramanın düğmesini kilitli bırakmıyor', async () => {
  /* Bu testin sırası ÜRÜNDE YAŞANAN sıra ve düzeltmeden önce kırmızı verdiği
     ölçüldü: düğmeli döngü ÖNCE, düğmesiz kurulum SONRA. Ters sıra (düğme
     ikinci gelir) hatayı göstermiyor, çünkü o durumda yeni döngü zaten
     düğmeyi taşıyor. */
  const o = takipKurulumu([
    { tarama: { durum: 'OLCULUYOR', yuzde: 20, tamamlanan: 4, toplam: 20, gecenSaniye: 30 } },
    { tarama: { durum: 'OLCULUYOR', yuzde: 60, tamamlanan: 12, toplam: 20, gecenSaniye: 90 } },
    { tarama: { durum: 'BITTI', kapsam: { tam: true, olculen: 2, etkin: 2, dusenler: [] } } },
  ]);
  const btn = sahteDugme();
  btn.dataset.scanOld = 'AI taraması başlat';

  await o.runScan('t1', btn);
  assert.equal(btn.disabled, true, 'ön koşul: tarama başlarken düğme kilitlenir');

  /* Panel bu sırada tazeleniyor: `wirePanelActions` -> `taramaSeridiKur`
     döngüyü DÜĞMESİZ ve `yenile:false` ile yeniden kurmaya çalışıyor. */
  await o.taramaSeridiKur('t1');
  await o.sur(4);

  assert.equal(btn.disabled, false,
    'panel tazelenmesi düğmenin sahibini düşürdü: "Tarama başladı..." kalıcı kilitleniyor');
  assert.equal(btn.innerHTML, 'AI taraması başlat', 'düğmenin eski yazısı geri gelmeli');
  assert.equal(o.sayac.tazeleme, 1,
    'tarama bitince panel tazelenmeli: devralan döngü `yenile:false` ile geldiği için kayboluyordu');
});

test('⚠️⚠️ ikinci kurulum çağrısı İKİNCİ DÖNGÜ açmıyor', async () => {
  const o = takipKurulumu([{ tarama: { durum: 'OLCULUYOR', yuzde: 10, tamamlanan: 2, toplam: 20, gecenSaniye: 20 } }]);
  await o.taramaTakibiBaslat('t1', { yenile: false });
  const sonra = o.sayac.durumSorgusu;
  await o.taramaTakibiBaslat('t1', { yenile: false });
  await o.taramaTakibiBaslat('t1', { yenile: false });
  assert.equal(o.sayac.durumSorgusu, sonra,
    'canlı takip varken yeni çağrı ek istek atmamalı: iki döngü iki kat yük ve iki tazeleme demek');
  assert.equal(o.zamanlayicilar.length, 1, 'tek zamanlayıcı zinciri kalmalı');
});

test('⚠️⚠️ devralınan döngü DÜĞMEYİ ve TAZELEMEYİ devralıyor', async () => {
  /* Gerçek sıra: panel açılışı takibi düğmesiz kurar, kullanıcı sonra tarama
     düğmesine basar. Düğme ikinci çağrıda geliyor; devralınmazsa tarama
     bitince açılmaz. */
  const o = takipKurulumu([
    { tarama: { durum: 'OLCULUYOR', yuzde: 50, tamamlanan: 10, toplam: 20, gecenSaniye: 100 } },
    { tarama: { durum: 'BITTI', kapsam: { tam: true, olculen: 2, etkin: 2, dusenler: [] } } },
  ]);
  await o.taramaTakibiBaslat('t1', { yenile: false });
  const btn = sahteDugme();
  btn.disabled = true;
  btn.dataset.scanOld = 'AI taraması başlat';
  await o.taramaTakibiBaslat('t1', { btn });

  await o.sur(2);

  assert.equal(btn.disabled, false, 'devralınan düğme tarama bitince açılmalı');
  assert.equal(btn.innerHTML, 'AI taraması başlat', 'düğmenin eski yazısı geri gelmeli');
  assert.equal(o.sayac.tazeleme, 1, 'devralınan `yenile` ile panel bir kez tazelenmeli');
});

test('⚠️ kiracı değişince ESKİ döngünün düğmesi açılıyor', async () => {
  const o = takipKurulumu([{ tarama: { durum: 'OLCULUYOR', yuzde: 5, tamamlanan: 1, toplam: 20, gecenSaniye: 10 } }]);
  const btn = sahteDugme();
  await o.runScan('t1', btn);
  assert.equal(btn.disabled, true, 'ön koşul');

  await o.taramaTakibiBaslat('t2', { yenile: false });
  assert.equal(btn.disabled, false,
    'başka siteye geçmek önceki sitenin tarama düğmesini kilitli bırakamaz');
});

test('⚠️ tarama bitince düğme açılıyor ve panel BİR KEZ tazeleniyor', async () => {
  const o = takipKurulumu([
    { tarama: { durum: 'OLCULUYOR', yuzde: 90, tamamlanan: 18, toplam: 20, gecenSaniye: 200 } },
    { tarama: { durum: 'EKSIK', kapsam: { tam: false, olculen: 1, etkin: 2, dusenler: ['ChatGPT'] } } },
  ]);
  const btn = sahteDugme();
  await o.runScan('t1', btn);
  await o.sur(3);
  assert.equal(btn.disabled, false, 'biten taramada düğme açılmalı');
  assert.equal(o.sayac.tazeleme, 1, 'eksik kapsamlı tarama da paneli tazelemeli (skor cümlesi değişiyor)');
});

test('⚠️ ATLANDI durumunda panel tazelenmiyor ama düğme açılıyor', async () => {
  const o = takipKurulumu([{ tarama: { durum: 'ATLANDI', skipCode: 'PLAN', skipReason: 'Paket kapsamıyor.' } }]);
  const btn = sahteDugme();
  await o.runScan('t1', btn);
  assert.equal(btn.disabled, false, 'atlanan taramada düğme kilitli kalamaz');
  assert.equal(o.sayac.tazeleme, 0, 'ölçüm yapılmadıysa kullanıcının baktığı ekran sıfırlanmamalı');
});
