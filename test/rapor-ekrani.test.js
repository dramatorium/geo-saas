/* ═══════════ SİTE RAPORU EKRANI ═══════════
 *
 * 2026-10-02 kullanıcı isteği: "detaylı rapor sunma, eksikleri gösterme olsun
 * ama çok detaylı ücretsiz pakette raporda kilitli kısım olsun".
 *
 * ⚠️⚠️ BU SÜİTİN ASIL İŞİ: KİLİT BİR SAYIYI GİZLİYOR, VARLIĞINI DEĞİL.
 *    Ücretsiz pakette bulguların SAYISI ve TÜRÜ açık, her bulgunun NE OLDUĞU
 *    ve NASIL DÜZELTİLECEĞİ kilitli. İki yönde de kayma mümkün:
 *      · sayıyı da gizlemek → rapor boş bir reklam panosuna döner;
 *      · hepsini açmak → ücretli paketin karşılığı boşalır.
 *    Ayrıca kilitli bulgu sayısı GERÇEK listeden gelmeli; yuvarlak bir sayı
 *    ("50 sayfalık rapor") karşılığı olmayan bir vaat olurdu ve bu depoda
 *    "satılan ama karşılığı olmayan özellik" sınıfı dört kez çıktı.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { panelKaynagi, fonksiyonKaynagi } from './helpers/panelKaynak.js';

const APP_JS = panelKaynagi();
const yorumsuz = (kod) => kod.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/^\s*\/\/.*$/gm, ' ');

/** Gerçek panel fonksiyonunu izole çalıştırır (esc + bağımlılıklar enjekte). */
function kur(imza, ek = '') {
  return new Function(`
    const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => (
      { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    ${ek}
    ${fonksiyonKaynagi(imza)}
    return ${imza.replace(/^function\s+/, '').replace(/\(.*$/, '')};`)();
}

const SEVIYE_BLOGU = APP_JS.slice(APP_JS.indexOf('var RAPOR_SEVIYE'), APP_JS.indexOf('function raporSeviyesi'));

/* ───────── seviye eşlemesi ───────── */

test('⚠️⚠️ BİLİNMEYEN SEVİYE "geçen" SAYILMIYOR (gerçek sorun yeşil görünmesin)', () => {
  const fn = kur('function raporSeviyesi(ham)', SEVIYE_BLOGU);
  assert.equal(fn('bilinmeyen-bir-sey'), 'uyari');
  assert.equal(fn(''), 'uyari');
  assert.equal(fn(null), 'uyari');
  assert.notEqual(fn('tanimsiz'), 'gecen', 'eşlenemeyen seviye geçen sayılıyor: sorun yeşil görünür');
});

test('⚠️ kaynakların FARKLI seviye adları aynı kümeye düşüyor', () => {
  const fn = kur('function raporSeviyesi(ham)', SEVIYE_BLOGU);
  for (const k of ['critical', 'kritik', 'error', 'hata', 'engel']) {
    assert.equal(fn(k), 'kritik', `${k} kritik sayılmıyor`);
  }
  for (const k of ['warning', 'uyari', 'warn']) assert.equal(fn(k), 'uyari');
  for (const k of ['ok', 'pass', 'gecti']) assert.equal(fn(k), 'gecen');
});

/* ───────── çözümleme ───────── */

function cozumle(d) {
  const fn = kur('function raporuCozumle(d)', `
    ${SEVIYE_BLOGU}
    ${fonksiyonKaynagi('function raporSeviyesi(ham)')}
    ${fonksiyonKaynagi('function raporBulgulariTopla(blok, kaynakAdi)')}`);
  return fn(d);
}

test('⚠️⚠️ SKOR UYDURULMUYOR: hiçbir kaynak vermezse null (sıfır DEĞİL)', () => {
  const r = cozumle({ kusurlar: { bulgular: [] } });
  assert.equal(r.skor, null,
    'ölçülmemiş skor sıfıra düşürülmüş: "görünürlüğün %0" demek ölçülmüş bir düşüşü ilan etmektir');
});

test('bulgular beş kaynaktan toplanıyor ve kaynağını taşıyor', () => {
  const r = cozumle({
    report: { score: 72 },
    kusurlar: { bulgular: [{ seviye: 'critical', baslik: 'noindex', aciklama: 'sayfa dizine kapalı' }] },
    teknik: { bulgular: [{ seviye: 'warning', baslik: 'sıkıştırma yok' }] },
    erisilebilirlik: { bulgular: [{ seviye: 'ok', baslik: 'etiketler tamam' }] },
    seo: { bulgular: [{ seviye: 'warning', baslik: 'başlık kısa' }] },
    erisim: { bulgular: [{ seviye: 'critical', baslik: 'robots.txt kapalı' }] },
  });
  assert.equal(r.skor, 72);
  assert.deepEqual(r.sayim, { kritik: 2, uyari: 2, gecen: 1 });
  assert.equal(r.bulgular.length, 5);
  assert.ok(r.bulgular.every((b) => b.kaynak), 'bulgu hangi alandan geldiğini söylemiyor');
});

/* ───────── kilit ───────── */

function cizimKur() {
  return new Function(`
    const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => (
      { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    let yazilan = null;
    const byId = () => ({ set innerHTML(v) { yazilan = v; }, get innerHTML() { return yazilan; } });
    ${fonksiyonKaynagi('function raporDurumEtiketi(skor)')}
    ${fonksiyonKaynagi('function raporSkorKarti(r)')}
    ${fonksiyonKaynagi('function raporSayimKartlari(r)')}
    ${fonksiyonKaynagi('function raporBulguSatiri(b, kilitli)')}
    ${fonksiyonKaynagi('function raporKilitBlogu(kilitliSayi)')}
    /* UYARI raporSerpOnizleme 10-14'te eklendi ve raporCiz onu cagiriyor;
       listeye yazilmazsa cizim ReferenceError ile patliyor (bu testler
       yakaladi). Yeni bir cizim yardimcisi eklerken bu listeye de yaz.
       UYARI BU YORUMA TERS TIRNAK KOYMA: blok bir sablon dizgisinin ICINDE,
       ters tirnak dizgiyi erken kapatiyor (ilk yazimda tam bu oldu). */
    ${fonksiyonKaynagi('function raporSerpOnizleme(r)')}
    ${fonksiyonKaynagi('function raporCiz(r, kilitli)')}
    return (r, kilitli) => { raporCiz(r, kilitli); return yazilan; };`)();
}

const ORNEK = {
  skor: 61,
  sayim: { kritik: 3, uyari: 5, gecen: 8 },
  bulgular: [
    { seviye: 'kritik', baslik: 'Sayfa dizine kapalı', aciklama: 'noindex etiketi var', kaynak: 'Site arizalari' },
    { seviye: 'kritik', baslik: 'Kırık bağlantı', aciklama: 'üç bağlantı 404', kaynak: 'Site arizalari' },
    { seviye: 'kritik', baslik: 'Karışık içerik', aciklama: 'http kaynak yükleniyor', kaynak: 'Teknik saglik' },
    { seviye: 'uyari', baslik: 'Başlık kısa', aciklama: '18 karakter', kaynak: 'Arama hazirligi' },
    { seviye: 'uyari', baslik: 'Açıklama yok', aciklama: 'meta description boş', kaynak: 'Arama hazirligi' },
    { seviye: 'gecen', baslik: 'HTTPS açık', aciklama: '', kaynak: 'Teknik saglik' },
  ],
};

test('⚠️⚠️ KİLİTLİ RAPORDA SAYILAR AÇIK (kilit sayıyı değil ayrıntıyı gizliyor)', () => {
  const html = cizimKur()(ORNEK, true);
  assert.match(html, /61/, 'skor kilitli pakette gizlenmiş: rapor boş bir reklam panosuna döner');
  assert.match(html, /3 kritik sorun/, 'kritik sayısı gizlenmiş');
  assert.match(html, /5 uyarı/, 'uyarı sayısı gizlenmiş');
  assert.match(html, /8 geçen kontrol/, 'geçen kontrol sayısı gizlenmiş');
});

test('⚠️⚠️ KİLİTLİ RAPORDA BULGU BAŞLIKLARI AÇIK, AÇIKLAMALARI KİLİTLİ', () => {
  const html = cizimKur()(ORNEK, true);
  /* ⚠️ ÜÇÜNCÜ BULGU ÖLÇÜLÜYOR, ikincisi DEĞİL: ilk iki bulgu kilitli pakette
     de bilerek açık (örnek), yani ikincinin açıklaması sızmıyor, veriliyor. */
  assert.match(html, /Karışık içerik/, 'bulgu başlığı gizlenmiş: müşteri neyi alamadığını göremez');
  assert.doesNotMatch(html, /http kaynak yükleniyor/,
    'kilitli bulgunun AÇIKLAMASI sızıyor: ücretli paketin karşılığı boşalır');
  assert.match(html, /ayrıntılı rapor sunan paketlerde açılıyor/, 'kilit sebebi yazılmıyor');
});

test('⚠️ İLK İKİ BULGU KİLİTLİ PAKETTE DE AÇIK (örnek, vitrin değil)', () => {
  const html = cizimKur()(ORNEK, true);
  assert.match(html, /noindex etiketi var/, 'ilk bulgunun açıklaması da kilitli: müşteri raporun ne verdiğini göremez');
});

test('⚠️⚠️ KİLİTLİ BULGU SAYISI GERÇEK LİSTEDEN (uydurma rakam yok)', () => {
  const html = cizimKur()(ORNEK, true);
  /* 5 sorun (3 kritik + 2 uyarı), ilk 2'si açık → 3 kilitli. */
  assert.match(html, /3 bulgunun ayrıntısı kilitli/,
    'kilitli sayı listeden hesaplanmıyor: yuvarlak bir rakam karşılığı olmayan vaat olur');
});

test('AÇIK pakette kilit bloğu HİÇ basılmıyor', () => {
  const html = cizimKur()(ORNEK, false);
  assert.doesNotMatch(html, /kilitli/, 'ödeyen müşteriye kilit gösteriliyor');
  assert.match(html, /üç bağlantı 404/, 'açık pakette açıklama gizli kalmış');
});

test('⚠️ GEÇEN KONTROLLER LİSTEDE DEĞİL, SAYIMDA (liste sorunlara ayrılmış)', () => {
  const html = cizimKur()(ORNEK, false);
  assert.doesNotMatch(html, /HTTPS açık/, 'geçen kontroller listeyi uzatıyor ve sorunları gömüyor');
  assert.match(html, /8 geçen kontrol/);
});

test('⚠️ BULGU YOKKEN "sorun yok" DEĞİL, ölçümün durumu yazılıyor', () => {
  const html = cizimKur()({ skor: 90, sayim: { kritik: 0, uyari: 0, gecen: 0 }, bulgular: [] }, true);
  assert.match(html, /bulgu çıkmadı/);
  assert.doesNotMatch(html, /kilitli/, 'bulgu yokken kilit bloğu basılıyor');
});

test('⚠️ VERİ ALINAMAZSA sebep yazılıyor, boş skor kartı DEĞİL', () => {
  const html = cizimKur()(null, false);
  assert.match(html, /alınamadı/);
  assert.doesNotMatch(html, /\/100/, 'veri yokken skor kartı basılıyor: boş kart "0 puan" gibi okunur');
});

/* ───────── kilit kararı ───────── */

test('⚠️⚠️ YETKİ BİLİNMİYORKEN KİLİT YOK (hata müşteri lehine düşüyor)', () => {
  const fn = new Function(`
    let cevap = null;
    const panelOzellikAcik = () => cevap;
    ${fonksiyonKaynagi('function raporKilitliMi()')}
    return (v) => { cevap = v; return raporKilitliMi(); };`)();
  assert.equal(fn(false), true, 'ücretsiz pakette kilit yok');
  assert.equal(fn(true), false, 'ödeyen müşteriye kilit gösteriliyor');
  assert.equal(fn(null), false,
    'yetki bilgisi gelmeden kilit basılıyor: ödeyen müşteri bir an kilit görür');
});

/* ───────── ekran sözleşmesi ───────── */

test('⚠️ ekran AÇILINCA yükleniyor, panel açılışında DEĞİL', () => {
  const kod = yorumsuz(APP_JS);
  assert.match(kod, /key === 'rapor' && found && typeof raporEkraniAcildi === 'function'/,
    'rapor ekranı açılış yoluna bağlı değil: ekran sonsuza kadar "hazırlanıyor" gösterir');
});

test('⚠️ SİTE DEĞİŞİNCE bellekteki rapor düşürülüyor', () => {
  const kod = yorumsuz(APP_JS);
  const i = kod.indexOf('function raporEkraniAcildi');
  assert.notEqual(i, -1);
  const govde = kod.slice(i, i + 1400);
  assert.match(govde, /raporSiteKimligi/,
    'site kimliği karşılaştırılmıyor: ekran başka bir sitenin raporunu gösterebilir');
});

test('⚠️ rapor ekranı sade dil kuralına uyuyor (görünür jargon yok)', () => {
  /* ⚠️⚠️ YALNIZ GÖRÜNÜR METİN TARANIYOR, kodun tamamı DEĞİL. İlk sürüm tüm
     kaynağı tarıyordu ve `selectedTenantId` değişken adına takılıp sahte
     kırmızı verdi: değişken adı müşteriye görünmüyor, kural ise ekranda
     OKUNAN metin hakkında. Ölçüt: HTML metin düğümleri (etiketler arası) ve
     `textContent` atamaları. */
  const kaynak = yorumsuz(APP_JS.slice(
    APP_JS.indexOf('function raporScreenHtml'), APP_JS.indexOf('function raporEkraniAcildi'),
  ));
  const gorunur = [
    ...(kaynak.match(/>[^<>{}`]{4,}</g) || []),
    ...(kaynak.match(/textContent\s*=\s*'[^']*'/g) || []),
  ].join(' ');
  assert.ok(gorunur.length > 200, 'görünür metin ayıklanamadı: tarama deseni eskimiş olabilir');
  for (const yasak of ['injector', 'boost', 'verdict', 'deploy', 'tenant', 'workspace']) {
    assert.ok(!new RegExp(yasak, 'i').test(gorunur), `görünür metinde yasaklı kök: ${yasak}`);
  }
});
