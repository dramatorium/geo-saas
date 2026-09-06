/**
 * GÖVDE DÖNÜŞTÜRÜCÜ ÇEKİRDEĞİ + İÇ BAĞLANTI nöbetçileri.
 *
 * ⚠️⚠️ ALTI ASIL İDDİA (her biri mutasyonla sınandı):
 *    1. ÇAPA METNİ UYDURULMUYOR. Bağlantı metni sayfada zaten geçen bir
 *       ifadeden, sayfanın kendi yazımıyla kesiliyor.
 *    2. AYNI HEDEFE İKİNCİ BAĞLANTI YOK.
 *    3. BAĞLANTI YASAK ATA İÇİNE GİRMİYOR (a, button, script, style, code,
 *       pre, başlıklar).
 *    4. SAYFA BAŞINA TAVAN VAR ve tavanı aşan fırsat SESSİZCE YUTULMUYOR.
 *    5. DÖNÜŞÜM İDEMPOTENT: aynı liste ikinci kez hiçbir şey değiştirmiyor.
 *    6. BELGE BOZULURSA O ADIM GERİ ALINIYOR, sessiz geçmiyor.
 *
 * ⚠️ Ağsız ve veritabanısız: bu modüllerin ikisi de saf.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  ISLEM, ATLAMA, HAM_SEBEP, DAMGA_OZNITELIGI, DIZE_TABANLI_KANALLAR,
  belgeAyristir, belgeMi, dugumSecicisi, guvenliMetinDugumleri, yasakAtaVar,
  metinSarmalaDegisikligi, oznitelikDegisikligi, belgeSagligi, degisiklikleriUygula,
  acilisEtiketi, EN_FAZLA_HAM_BAGLAM,
} from '../services/coding/govde.js';
import {
  icBaglantiDegisiklikleri, ATLAMA_SEBEBI, YASAK_ATALAR, SAYFA_BASI_TAVAN,
  kucultHizali, baglantiAnahtari, capaAdaylari,
} from '../services/coding/icBaglanti.js';
import { TURLER, KADEME } from '../services/coding/risk.js';

const KOK = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/**
 * Gerçek bir müşteri sayfasına benzeyen kaynak.
 *
 * ⚠️⚠️ İKİ TUZAK BİLEREK BURADA ve mutasyon ikisini de zorunlu kıldı:
 *    1. `class='icerik'` TEK TIRNAKLI: cheerio çift tırnağa çeviriyor.
 *    2. `&#39;` SAYISAL VARLIK: cheerio onu düz `'` olarak yeniden üretiyor.
 *    Bu ikisi olmadan cheerio çıktısı ham kaynakla tesadüfen aynı çıkıyor ve
 *    "ham kaynaktan kesiyoruz" iddiasını ölçen test, cheerio çıktısını
 *    yazan bir sürümde de YEŞİL kalıyordu (ölçüldü).
 */
const SAYFA = `<!doctype html>
<html lang='tr'><head><title>Anasayfa</title></head>
<body>
<h1>Çatı yalıtımı uzmanı</h1>
<nav><a href='/iletisim'>İletişim</a></nav>
<div class='icerik'>
  <p>Firmamız <b>İstanbul</b>'da çatı yalıtımı yapıyor. Detaylı bilgi için bize ulaşın.</p>
  <p>Ayrıca cephe kaplama &amp; mantolama hizmeti &#39;anahtar teslim&#39; veriyoruz.</p>
  <p>Ekibimiz zemin izolasyonu konusunda da deneyimli.</p>
  <pre>çatı yalıtımı kod örneği</pre>
</div>
</body></html>`;

const BELGELER = {
  'doc-cati': { adres: 'https://ornek.com/cati-yalitimi', baslik: 'Çatı Yalıtımı', capaAdaylari: ['çatı yalıtımı'] },
  'doc-mantolama': { adres: 'https://ornek.com/mantolama', baslik: 'Mantolama', capaAdaylari: ['mantolama'] },
  'doc-zemin': { adres: 'https://ornek.com/zemin', baslik: 'Zemin İzolasyonu', capaAdaylari: ['zemin izolasyonu'] },
  'doc-iletisim': { adres: 'https://ornek.com/iletisim', baslik: 'İletişim', capaAdaylari: ['İletişim'] },
};

function firsat(to, oncelik, ek = {}) {
  return {
    fromDocumentId: 'doc-home',
    toDocumentId: to,
    topicSimilarity: 1,
    targetPageRank: 0.14,
    priority: oncelik,
    sharedTopicIds: ['yalitim'],
    ...ek,
  };
}

function uret(secenekler = {}) {
  return icBaglantiDegisiklikleri({
    html: SAYFA,
    sayfaKimligi: 'doc-home',
    sayfaAdresi: 'https://ornek.com/',
    belgeler: BELGELER,
    ...secenekler,
  });
}

/* ───────────────── 1. çapa metni uydurulmuyor ───────────────── */

test('⚠️⚠️ ÇAPA METNİ SAYFADAN KESİLİYOR, adaydan KOPYALANMIYOR', () => {
  /* Sayfada "Çatı yalıtımı" (baş harfi büyük) H1'de, cümle içinde ise
     "çatı yalıtımı" geçiyor. Aday tamamen küçük harf. Çapa, sayfanın KENDİ
     yazımını taşımak zorunda; adayı yazmak sayfada olmayan bir ifade
     üretmek olurdu. */
  const html = "<div><p>Firmamız ÇATI YALITIMI işi yapar.</p></div>";
  const sonuc = icBaglantiDegisiklikleri({
    html,
    sayfaKimligi: 'doc-home',
    firsatlar: [firsat('doc-cati', 0.9)],
    belgeler: BELGELER,
  });
  assert.equal(sonuc.degisiklikler.length, 1, 'değişiklik üretilmedi');
  const d = sonuc.degisiklikler[0];
  assert.equal(d.veri.capa, 'ÇATI YALITIMI', `çapa sayfanın yazımı değil: ${d.veri.capa}`);
  assert.ok(html.includes(d.veri.capa), 'çapa metni sayfada geçmiyor (uydurulmuş)');

  const sonrasi = degisiklikleriUygula({ html, degisiklikler: sonuc.degisiklikler }).sonrasi;
  assert.match(sonrasi, />ÇATI YALITIMI</, 'uygulanan çapa sayfanın yazımı değil');
  assert.ok(!sonrasi.includes('>çatı yalıtımı<'), 'adayın kendi yazımı sayfaya basılmış');
});

test('⚠️⚠️ İFADE SAYFADA HİÇ GEÇMİYORSA BAĞLANTI ÜRETİLMİYOR', () => {
  const html = '<div><p>Burada tamamen ilgisiz bir metin var.</p></div>';
  const sonuc = icBaglantiDegisiklikleri({
    html,
    sayfaKimligi: 'doc-home',
    firsatlar: [firsat('doc-cati', 0.9)],
    belgeler: BELGELER,
  });
  assert.equal(sonuc.degisiklikler.length, 0, 'sayfada geçmeyen ifadeden bağlantı üretildi');
  assert.equal(sonuc.atlanan[0].sebep, ATLAMA_SEBEBI.CAPA_METNI_SAYFADA_YOK);
  const sonrasi = degisiklikleriUygula({ html, degisiklikler: sonuc.degisiklikler }).sonrasi;
  assert.ok(!sonrasi.includes('cati-yalitimi'), 'hiç fırsat yokken sayfaya bağlantı basıldı');
  assert.equal(sonrasi, html, 'değişiklik yokken belge yeniden serileştirilip değiştirilmiş');

  /* ⚠️⚠️ BU SATIRI MUTASYON ZORLADI. Yukarıdaki parça cheerio'dan aynen geri
     dönüyor, yani "değişiklik yoksa girdiyi aynen ver" kuralını ölçmüyordu.
     Aşağıdaki belge dönüyor: `<!doctype html>` büyük harfe çevriliyor ve
     satır sonu düşüyor (ölçüldü). Değişiklik yokken bu gürültüyü müşterinin
     sayfasına basmak, yaptığımızdan fazlasını yapmak olurdu. */
  const bos = degisiklikleriUygula({ html: SAYFA, degisiklikler: [] });
  assert.equal(bos.degisti, false);
  assert.equal(bos.sonrasi, SAYFA, 'değişiklik yokken belge normalize edilip döndü');
  assert.notEqual(belgeAyristir(SAYFA).$.html(), SAYFA,
    'ön koşul: bu belge cheerio\'dan aynen dönmemeli, yoksa test bir şey ölçmüyor');
});

test('⚠️ ÇAPA KELİMENİN ORTASINDAN KESİLMİYOR (kelime sınırı)', () => {
  /* "yalıtım" ifadesi "yalıtımsız" kelimesinin İÇİNDE de geçiyor; ortasını
     bağlantıya çevirmek metni bozardı. */
  const html = '<div><p>Bu bina yalıtımsız kalmış.</p></div>';
  const sonuc = icBaglantiDegisiklikleri({
    html,
    sayfaKimligi: 'doc-home',
    firsatlar: [firsat('doc-cati', 0.9)],
    belgeler: { 'doc-cati': { adres: '/yalitim', baslik: 'Yalıtım', capaAdaylari: ['yalıtım'] } },
  });
  assert.equal(sonuc.degisiklikler.length, 0, 'kelimenin ortası bağlantıya çevrildi');
  assert.equal(sonuc.atlanan[0].sebep, ATLAMA_SEBEBI.CAPA_METNI_SAYFADA_YOK);
});

test('⚠️ TÜRKÇE BÜYÜK/KÜÇÜK HARF: İ/I doğru eşleşiyor, uzunluk kaymıyor', () => {
  assert.equal(kucultHizali('İZOLASYON').length, 'İZOLASYON'.length, 'küçültme dizeyi uzattı');
  assert.equal(kucultHizali('İZOLASYON'), 'izolasyon');
  assert.equal(kucultHizali('IŞIK'), 'ışık');

  const html = '<div><p>Zemin İZOLASYONU hizmetimiz sürüyor.</p></div>';
  const sonuc = icBaglantiDegisiklikleri({
    html,
    sayfaKimligi: 'doc-home',
    firsatlar: [firsat('doc-zemin', 0.9)],
    belgeler: BELGELER,
  });
  assert.equal(sonuc.degisiklikler.length, 1, 'Türkçe büyük harf eşleşmedi');
  assert.equal(sonuc.degisiklikler[0].veri.capa, 'Zemin İZOLASYONU');
});

test('⚠️ İFADE SATIR SONUYLA BÖLÜNMÜŞSE DE BULUNUYOR', () => {
  const html = '<div><p>Firmamız çatı\n   yalıtımı yapıyor.</p></div>';
  const sonuc = icBaglantiDegisiklikleri({
    html,
    sayfaKimligi: 'doc-home',
    firsatlar: [firsat('doc-cati', 0.9)],
    belgeler: BELGELER,
  });
  assert.equal(sonuc.degisiklikler.length, 1, 'satır sonuyla bölünmüş ifade bulunamadı');
  assert.equal(sonuc.degisiklikler[0].veri.capa, 'çatı\n   yalıtımı');
  assert.ok(html.includes(sonuc.degisiklikler[0].veri.capa), 'çapa sayfada birebir yok');
});

test('⚠️⚠️ ÇEKİRDEK, DÜĞÜMDE OLMAYAN ÇAPAYLA DEĞİŞİKLİK KURMUYOR', () => {
  /* ⚠️⚠️ BU TESTİ MUTASYON ZORLADI. Üst katman doğru konumu verdiği için
     çekirdekteki doğrulamayı silen sürüm yeşil kalıyordu. Bu doğrulama
     "çapa uydurulmuyor" değişmezinin SON kapısı: yarın başka bir dönüştürücü
     (vurgu, sözlük bağlantısı) bu çekirdeği kullanacak ve o katmanın hatası
     müşterinin sayfasına olmayan bir ifade yazmakla sonuçlanmamalı. */
  const html = '<div><p>Firmamız çatı yalıtımı yapıyor.</p></div>';
  const { $, kaynak } = belgeAyristir(html);
  const dugum = guvenliMetinDugumleri($, { kaynak })[0].dugum;
  const ortak = { $, kaynak, dugum, tur: TURLER.IC_BAGLANTI.kod, gerekce: 'deneme', id: 'x:1' };

  assert.throws(
    () => metinSarmalaDegisikligi({ ...ortak, baslangic: 0, capa: 'sayfada olmayan ifade' }),
    /çapa metni/,
    'düğümde geçmeyen çapayla değişiklik kuruldu',
  );
  assert.throws(
    () => metinSarmalaDegisikligi({ ...ortak, baslangic: 0, capa: 'çatı yalıtımı' }),
    /çapa metni/,
    'çapa yanlış konumdayken değişiklik kuruldu',
  );
  /* Doğru konumda kurulabiliyor: kapı geçerli girdiyi engellemiyor. */
  const dogru = metinSarmalaDegisikligi({ ...ortak, baslangic: 9, capa: 'çatı yalıtımı' });
  assert.equal(dogru.veri.capa, 'çatı yalıtımı');
});

test('⚠️ AYNI PARAGRAFTAKİ İLK GEÇİŞ SINIRA TAKILIRSA İKİNCİSİ DENENİYOR', () => {
  const html = '<div><p>Firma mantolamasız işleri bırakıp mantolama işine geçti.</p></div>';
  const sonuc = icBaglantiDegisiklikleri({
    html,
    sayfaKimligi: 'doc-home',
    firsatlar: [firsat('doc-mantolama', 0.9)],
    belgeler: BELGELER,
  });
  assert.equal(sonuc.degisiklikler.length, 1, 'paragraftaki ikinci geçerli geçiş kaçırıldı');
  const r = degisiklikleriUygula({ html, degisiklikler: sonuc.degisiklikler });
  assert.match(r.sonrasi, /bırakıp <a [^>]*>mantolama<\/a> işine/, 'yanlış geçiş bağlantıya çevrildi');
  assert.ok(!r.sonrasi.includes('<a href="https://ornek.com/mantolama" data-okami-degisiklik="ic-baglanti:ornek.com/mantolama">mantolama</a>sız'),
    'kelimenin ortası bağlantıya çevrildi');
});

test('⚠️⚠️ HAM METİNDE ÇAPA BELİRSİZSE DİZE KANALINA "UYGULANABİLİR" DENMİYOR', () => {
  /* ⚠️⚠️ BU TESTİ MUTASYON ZORLADI. Varlık kaçışı olan bir metin düğümünde
     çözülmüş metin ile ham metnin konumları KAYIYOR, o yüzden çapa ham metinde
     ARANIYOR. Aşağıda "mantolama" ham metinde İKİ kez geçiyor ve DOM tarafının
     seçtiği geçiş İKİNCİSİ (ilki "mantolamasız" içinde, kelime sınırına
     takılıyor). Çoklu geçiş denetimi olmadan ham parça İLK geçişi sarmalar,
     yani dize tabanlı kanal bağlantıyı YANLIŞ KELİMEYE asardı, üstelik
     "uygulandı" diyerek. */
  const html = '<div><p>Firma mantolamasız &amp; eski işleri bırakıp mantolama işine geçti.</p></div>';
  const sonuc = icBaglantiDegisiklikleri({
    html,
    sayfaKimligi: 'doc-home',
    firsatlar: [firsat('doc-mantolama', 0.9)],
    belgeler: BELGELER,
  });
  assert.equal(sonuc.degisiklikler.length, 1, 'ön koşul: bir değişiklik');
  const d = sonuc.degisiklikler[0];
  assert.equal(d.veri.capa, 'mantolama');
  assert.ok(d.veri.baslangic > 20, `ön koşul: DOM tarafı ikinci geçişi seçmeli (${d.veri.baslangic})`);
  assert.equal(d.hamEslesme, false, 'belirsiz ham eşleşme "uygulanabilir" sayıldı');
  assert.equal(d.hamSebep, HAM_SEBEP.VARLIK_KACISI);

  /* DOM kanalında doğru kelime bağlanıyor. */
  const r = degisiklikleriUygula({ html, degisiklikler: [d], kanal: 'EDGE' });
  assert.match(r.sonrasi, /bırakıp <a [^>]*>mantolama<\/a> işine/);
  /* Dize kanalında ise açıkça atlanıyor, sessizce yanlış yere yazılmıyor. */
  const wp = degisiklikleriUygula({ html, degisiklikler: [d], kanal: 'WORDPRESS', govdeAcik: true });
  assert.equal(wp.degisti, false);
  assert.equal(wp.atlanan[0].sebep, ATLAMA.HAM_ESLESME_YOK);
});

test('⚠️ ÇAPA ADAYLARI UZUNDAN KISAYA DENENİYOR', () => {
  /* Kısa aday daha zayıf bir bağ kurar: "yalıtım" yerine "Çatı yalıtım"
     seçilmeli, çünkü hedef sayfayı daha iyi tanımlıyor. */
  const html = '<div><p>Çatı yalıtım işleri sürüyor.</p></div>';
  const sonuc = icBaglantiDegisiklikleri({
    html,
    sayfaKimligi: 'doc-home',
    firsatlar: [firsat('doc-cati', 0.9)],
    belgeler: { 'doc-cati': { adres: '/cati', baslik: 'Çatı', capaAdaylari: ['yalıtım', 'Çatı yalıtım'] } },
  });
  assert.equal(sonuc.degisiklikler.length, 1);
  assert.equal(sonuc.degisiklikler[0].veri.capa, 'Çatı yalıtım', 'kısa aday seçilmiş');
});

/* ───────────────── 2. aynı hedefe ikinci bağlantı yok ───────────────── */

test('⚠️⚠️ SAYFADA ZATEN BAĞLANTI VARSA İKİNCİSİ EKLENMİYOR', () => {
  const sonuc = uret({ firsatlar: [firsat('doc-iletisim', 0.9)] });
  assert.equal(sonuc.degisiklikler.length, 0, 'zaten bağlı hedefe ikinci bağlantı üretildi');
  assert.equal(sonuc.atlanan[0].sebep, ATLAMA_SEBEBI.HEDEFE_ZATEN_BAGLI);

  const sonrasi = degisiklikleriUygula({ html: SAYFA, degisiklikler: sonuc.degisiklikler }).sonrasi;
  const sayi = (sonrasi.match(/href=['"][^'"]*iletisim/g) || []).length;
  assert.equal(sayi, 1, `iletişim sayfasına ${sayi} bağlantı var, 1 olmalı`);
});

test('⚠️⚠️ TEK KOŞUMDA AYNI HEDEFE İKİ FIRSAT GELİRSE BİRİ UYGULANIYOR', () => {
  /* Motor aynı hedefe birden çok fırsat üretebiliyor; ikisini de basmak
     sayfayı bağlantı çöplüğüne çevirirdi. */
  const html = '<div><p>Birinci paragraf mantolama işi.</p><p>İkinci paragraf mantolama işi.</p></div>';
  const sonuc = icBaglantiDegisiklikleri({
    html,
    sayfaKimligi: 'doc-home',
    firsatlar: [firsat('doc-mantolama', 0.9), firsat('doc-mantolama', 0.8)],
    belgeler: BELGELER,
  });
  assert.equal(sonuc.degisiklikler.length, 1, 'aynı hedefe iki bağlantı üretildi');
  assert.equal(sonuc.atlanan[0].sebep, ATLAMA_SEBEBI.HEDEFE_ZATEN_BAGLI);
  const sonrasi = degisiklikleriUygula({ html, degisiklikler: sonuc.degisiklikler }).sonrasi;
  const baglantiSayisi = (sonrasi.match(/href="https:\/\/ornek\.com\/mantolama"/g) || []).length;
  assert.equal(baglantiSayisi, 1, `sayfada ${baglantiSayisi} bağlantı var, 1 olmalı`);
});

test('⚠️ KENDİNE BAĞLANTI ÜRETİLMİYOR (sayfa adresi bilinmese bile)', () => {
  const belgelerKendi = {
    ...BELGELER,
    'doc-home': { adres: 'https://ornek.com/', baslik: 'Anasayfa', capaAdaylari: ['çatı yalıtımı'] },
  };
  const kendine = uret({ firsatlar: [firsat('doc-home', 0.9)], belgeler: belgelerKendi });
  assert.equal(kendine.degisiklikler.length, 0, 'sayfa kendine bağlandı');
  assert.equal(kendine.atlanan[0].sebep, ATLAMA_SEBEBI.KENDINE_BAGLANTI);

  /* ⚠️⚠️ BU İKİNCİ HÂLİ MUTASYON ZORLADI: sayfa adresi verildiğinde adres
     karşılaştırması da koruyor, yani KİMLİK karşılaştırmasını silen bir sürüm
     yeşil kalıyordu. Adres bilinmediğinde (ki iş kuyruğunda sık) tek koruma
     kimlik karşılaştırması. */
  const adressiz = icBaglantiDegisiklikleri({
    html: SAYFA,
    sayfaKimligi: 'doc-home',
    firsatlar: [firsat('doc-home', 0.9)],
    belgeler: belgelerKendi,
  });
  assert.equal(adressiz.degisiklikler.length, 0, 'sayfa adresi bilinmezken kendine bağlandı');
  assert.equal(adressiz.atlanan[0].sebep, ATLAMA_SEBEBI.KENDINE_BAGLANTI);
});

test('⚠️ HEDEF ADRESİ YOKSA ADRES UYDURULMUYOR', () => {
  const sonuc = uret({
    firsatlar: [firsat('doc-cati', 0.9)],
    belgeler: { 'doc-cati': { adres: '', baslik: 'Çatı Yalıtımı', capaAdaylari: ['çatı yalıtımı'] } },
  });
  assert.equal(sonuc.degisiklikler.length, 0);
  assert.equal(sonuc.atlanan[0].sebep, ATLAMA_SEBEBI.HEDEF_ADRESI_YOK);
});

/* ───────────────── 3. yasak atalar ───────────────── */

test('⚠️⚠️ BAĞLANTI a/button/script/style/code/pre/BAŞLIK İÇİNE GİRMİYOR', () => {
  const kaplar = [
    ['a', "<div><a href='/x'>çatı yalıtımı</a></div>"],
    ['button', '<div><button>çatı yalıtımı</button></div>'],
    ['script', "<div><script>var a = 'çatı yalıtımı';</script></div>"],
    ['style', '<div><style>/* çatı yalıtımı */</style></div>'],
    ['code', '<div><code>çatı yalıtımı</code></div>'],
    ['pre', '<div><pre>çatı yalıtımı</pre></div>'],
    ['h1', '<div><h1>çatı yalıtımı</h1></div>'],
    ['h3', '<div><h3>çatı yalıtımı</h3></div>'],
    ['nav', "<div><nav>çatı yalıtımı</nav></div>"],
    ['textarea', '<div><textarea>çatı yalıtımı</textarea></div>'],
    ['title', '<div><title>çatı yalıtımı</title></div>'],
  ];
  for (const [etiket, html] of kaplar) {
    const sonuc = icBaglantiDegisiklikleri({
      html,
      sayfaKimligi: 'doc-home',
      firsatlar: [firsat('doc-cati', 0.9)],
      belgeler: BELGELER,
    });
    assert.equal(sonuc.degisiklikler.length, 0, `<${etiket}> içine bağlantı üretildi`);
    const uygulandi = degisiklikleriUygula({ html, degisiklikler: sonuc.degisiklikler }).sonrasi;
    assert.ok(!uygulandi.includes('cati-yalitimi'), `<${etiket}> içine bağlantı yazıldı`);
  }
});

test('⚠️⚠️ YASAK ATA KAPISI UYGULAMA ANINDA DA ÇALIŞIYOR', () => {
  /* Seçici yolu benzersiz olmayabilir: aynı yapı sayfanın başka bir yerinde,
     bu kez bir `<a>` altında tekrarlanabilir. Üretim anındaki kapı o sayfayı
     görmemişti; uygulama anında ikinci kapı devrede. */
  const uretimHtml = '<div><p>Firmamız çatı yalıtımı yapıyor.</p></div>';
  const sonuc = icBaglantiDegisiklikleri({
    html: uretimHtml,
    sayfaKimligi: 'doc-home',
    firsatlar: [firsat('doc-cati', 0.9)],
    belgeler: BELGELER,
  });
  assert.equal(sonuc.degisiklikler.length, 1, 'ön koşul: değişiklik üretilmeli');

  const bozukHtml = "<a href='/baska'><div><p>Firmamız çatı yalıtımı yapıyor.</p></div></a>";
  const { $ } = belgeAyristir(bozukHtml);
  assert.ok($(sonuc.degisiklikler[0].secici).length > 0, 'ön koşul: seçici bu sayfada da tutuyor');

  const r = degisiklikleriUygula({ html: bozukHtml, degisiklikler: sonuc.degisiklikler });
  assert.equal(r.degisti, false, 'bağlantı `<a>` içine yazıldı');
  assert.equal(r.atlanan[0].sebep, ATLAMA.YASAK_ATA);
  assert.equal(r.atlanan[0].ayrinti, 'a');
});

test('⚠️ ÇEKİRDEK YASAK LİSTESİ ÇAĞIRAN TARAFINDAN GEVŞETİLEMİYOR', () => {
  /* `yasakAtalar` boş verilse bile ham metin etiketleri kapalı kalmalı:
     `<script>` içine `<a>` sokmak betiği bozar. */
  const html = "<div><script>var a = 'çatı yalıtımı';</script></div>";
  const sonuc = icBaglantiDegisiklikleri({
    html,
    sayfaKimligi: 'doc-home',
    firsatlar: [firsat('doc-cati', 0.9)],
    belgeler: BELGELER,
    yasakAtalar: [],
  });
  assert.equal(sonuc.degisiklikler.length, 0, 'çekirdek yasak listesi aşıldı');
});

/* ───────────────── 4. tavan ───────────────── */

test('⚠️⚠️ SAYFA BAŞINA TAVAN UYGULANIYOR ve AŞANLAR SAYILIYOR', () => {
  const firsatlar = [
    firsat('doc-cati', 0.9),
    firsat('doc-mantolama', 0.8),
    firsat('doc-zemin', 0.7),
  ];
  const sonuc = uret({ firsatlar, tavan: 2 });
  assert.equal(sonuc.degisiklikler.length, 2, `tavan aşıldı: ${sonuc.degisiklikler.length}`);
  const tavanAtlanan = sonuc.atlanan.filter((a) => a.sebep === ATLAMA_SEBEBI.TAVAN_DOLDU);
  assert.equal(tavanAtlanan.length, 1, 'tavanı aşan fırsat sessizce yutuldu');
  assert.equal(sonuc.sayac.tavan, 2);
  /* ⚠️ Sayaç tutarlılığı: bu sayfanın her fırsatı ya üretildi ya atlandı. */
  assert.equal(sonuc.sayac.firsat, sonuc.sayac.uretilen + sonuc.sayac.atlanan,
    'sayaçlar tutmuyor; bir fırsat hiçbir kovaya girmemiş');
});

test('⚠️ TAVAN DOLDUĞUNDA ELDE KALAN EN ZAYIF FIRSATLAR OLUYOR', () => {
  const sonuc = uret({
    firsatlar: [firsat('doc-zemin', 0.1), firsat('doc-cati', 0.9), firsat('doc-mantolama', 0.5)],
    tavan: 1,
  });
  assert.equal(sonuc.degisiklikler.length, 1);
  assert.equal(sonuc.degisiklikler[0].id, 'ic-baglanti:ornek.com/cati-yalitimi',
    'en yüksek öncelikli fırsat seçilmedi');
});

test('varsayılan tavan tanımlı ve makul', () => {
  assert.equal(SAYFA_BASI_TAVAN, 3);
  const sonuc = uret({ firsatlar: [firsat('doc-cati', 0.9)] });
  assert.equal(sonuc.sayac.tavan, SAYFA_BASI_TAVAN);
});

/* ───────────────── 5. idempotans ───────────────── */

test('⚠️⚠️ AYNI DEĞİŞİKLİK LİSTESİ İKİNCİ KEZ HİÇBİR ŞEY DEĞİŞTİRMİYOR', () => {
  const sonuc = uret({ firsatlar: [firsat('doc-cati', 0.9), firsat('doc-mantolama', 0.8)] });
  assert.equal(sonuc.degisiklikler.length, 2, 'ön koşul: iki değişiklik');

  const bir = degisiklikleriUygula({ html: SAYFA, degisiklikler: sonuc.degisiklikler });
  assert.equal(bir.uygulanan.length, 2);
  const iki = degisiklikleriUygula({ html: bir.sonrasi, degisiklikler: sonuc.degisiklikler });
  assert.equal(iki.degisti, false, 'ikinci uygulama belgeyi değiştirdi');
  assert.equal(iki.sonrasi, bir.sonrasi);
  assert.deepEqual(iki.atlanan.map((a) => a.sebep), [ATLAMA.ZATEN_UYGULANMIS, ATLAMA.ZATEN_UYGULANMIS]);
});

test('⚠️⚠️ SEÇİCİ BELİRSİZSE HİÇBİR ÖĞEYE UYGULANMIYOR', () => {
  /* ⚠️⚠️ DAVRANIŞ 09-06'DA DEĞİŞTİ ve bu test onunla birlikte yeniden yazıldı.
     Eskiden belirsiz seçicide İLK eşleşme uygulanıyor, idempotansı damga
     tutuyordu. Denetim ölçtü ki bu yanlış öğeye yazabiliyor: parça kipinde
     `div:nth-child(1) > p:nth-child(1)` aşağıdaki belgede İKİ paragrafı
     birden tutuyor ve metinleri de aynı; sunucu İKİNCİSİNİ ölçmüş olsa bile
     BİRİNCİSİ değişiyordu, asıl hedef dokunulmadan kalıyordu. Üç katman
     (metin eşitliği, damga, yasak ata) bu girdide üçü birden geçiyordu.
     Artık belirsizlik reddediliyor: hangisinin ölçüldüğünü bilmiyoruz ve
     tahmin etmek, müşterinin sayfasında bizim hiç bakmadığımız bir yeri
     değiştirmek demek.
     ⚠️ Ön koşullar burada ölçülüyor; yapı değişirse test sessizce zayıflamasın. */
  const html = '<div><p>Bir çatı yalıtımı işi</p></div>'
    + '<div><div><p>Bir çatı yalıtımı işi</p></div></div>';
  const { $ } = belgeAyristir(html);
  assert.equal(belgeMi(html), false, 'ön koşul: parça kipi');
  assert.equal($('div:nth-child(1) > p:nth-child(1)').length, 2, 'ön koşul: seçici belirsiz olmalı');

  const dugumler = guvenliMetinDugumleri($, { yasakAtalar: YASAK_ATALAR, kaynak: html });
  const degisiklik = metinSarmalaDegisikligi({
    $,
    kaynak: html,
    dugum: dugumler[0].dugum,
    baslangic: 4,
    capa: 'çatı yalıtımı',
    oznitelikler: { href: '/cati' },
    tur: TURLER.IC_BAGLANTI.kod,
    gerekce: 'deneme',
    id: 'ic-baglanti:deneme',
    yasakAtalar: YASAK_ATALAR,
    yoksaSecici: [],
  });

  const bir = degisiklikleriUygula({ html, degisiklikler: [degisiklik] });
  assert.equal(bir.uygulanan.length, 0, 'belirsiz seçicide yine de bir öğe değiştirildi');
  assert.equal(bir.degisti, false);
  assert.equal((bir.sonrasi.match(/<a /g) || []).length, 0, 'sayfaya bağlantı yazıldı');
  assert.equal(bir.atlanan[0].sebep, ATLAMA.ESLESMEDI);
  assert.match(String(bir.atlanan[0].ayrinti), /aday/, 'belirsizlik sebebi yazılmamış');
});

test('⚠️⚠️ SEÇİCİ TEK ÖĞEYİ TUTUYORSA UYGULANIYOR VE İDEMPOTENT', () => {
  /* Belirsizlik kapısının bedeli, çalışan yolu kaybetmek olmamalı. Bu belgede
     seçici tek öğeyi tutuyor; damga ikinci koşumu kapatıyor. */
  const html = '<div><p>Bir çatı yalıtımı işi burada anlatiliyor.</p></div>';
  const { $ } = belgeAyristir(html);
  assert.equal($('div:nth-child(1) > p:nth-child(1)').length, 1, 'ön koşul: seçici tek öğe tutmalı');

  const dugumler = guvenliMetinDugumleri($, { yasakAtalar: YASAK_ATALAR, kaynak: html });
  const degisiklik = metinSarmalaDegisikligi({
    $,
    kaynak: html,
    dugum: dugumler[0].dugum,
    baslangic: 4,
    capa: 'çatı yalıtımı',
    oznitelikler: { href: '/cati' },
    tur: TURLER.IC_BAGLANTI.kod,
    gerekce: 'deneme',
    id: 'ic-baglanti:deneme',
    yasakAtalar: YASAK_ATALAR,
    yoksaSecici: [],
  });

  const bir = degisiklikleriUygula({ html, degisiklikler: [degisiklik] });
  assert.equal(bir.uygulanan.length, 1, 'tek adayda da uygulanmadı');
  assert.equal((bir.sonrasi.match(/<a /g) || []).length, 1);

  const iki = degisiklikleriUygula({ html: bir.sonrasi, degisiklikler: [degisiklik] });
  assert.equal(iki.degisti, false, 'ikinci koşum aynı değişikliği tekrar uyguladı');
  assert.equal((iki.sonrasi.match(/<a /g) || []).length, 1, 'sayfada iki bağlantı oluştu');
  assert.equal(iki.atlanan[0].sebep, ATLAMA.ZATEN_UYGULANMIS);
});

test('⚠️⚠️ ÖZNİTELİK YOLUNDA DA BELİRSİZLİK REDDEDİLİYOR', () => {
  /* `METIN_SARMALA` yolunda üç katman koruyor ama öznitelik yolunda TEK
     katman vardı: `eq(0)` + önceki değer karşılaştırması. Aynı yapı iki kez
     geçtiğinde yanlış öğeye yazılıyordu (ölçüldü). */
  const html = '<div><img src="a.jpg"></div><div><div><img src="a.jpg"></div></div>';
  const { $, kaynak } = belgeAyristir(html);
  assert.ok($('div:nth-child(1) > img:nth-child(1)').length >= 1, 'ön koşul');

  const d = oznitelikDegisikligi({
    $, kaynak, element: $('img')[0], ad: 'alt', deger: 'Görsel', tur: TURLER.ALT_METIN.kod,
  });
  const adaySayisi = $(d.secici).length;
  const u = degisiklikleriUygula({ html, degisiklikler: [d] });
  if (adaySayisi > 1) {
    assert.equal(u.uygulanan.length, 0, 'belirsiz seçicide öznitelik yazıldı');
    assert.equal(u.atlanan[0].sebep, ATLAMA.ESLESMEDI);
  } else {
    assert.equal(u.uygulanan.length, 1, 'tek adayda uygulanmadı');
  }
});

test('⚠️ ÖZNİTELİK YAZIMI DA İDEMPOTENT', () => {
  const html = "<div><img src='a.jpg'></div>";
  const { $, kaynak } = belgeAyristir(html);
  const d = oznitelikDegisikligi({
    $, kaynak, element: $('img')[0], ad: 'alt', deger: 'Çatı yalıtımı görseli',
    tur: TURLER.ALT_METIN.kod, gerekce: 'eksik alt metni',
  });
  assert.equal(d.kademe, KADEME.EKLEYEN);
  const bir = degisiklikleriUygula({ html, degisiklikler: [d] });
  assert.match(bir.sonrasi, /alt="Çatı yalıtımı görseli"/);
  const iki = degisiklikleriUygula({ html: bir.sonrasi, degisiklikler: [d] });
  assert.equal(iki.degisti, false, 'öznitelik ikinci kez yazıldı');
  assert.equal(iki.atlanan[0].sebep, ATLAMA.ZATEN_UYGULANMIS);
});

/* ───────────────── 6. belge bozulmuyor ───────────────── */

test('⚠️⚠️ GÖVDEYİ BOŞALTAN DEĞİŞİKLİK SESSİZ GEÇMİYOR, GERİ ALINIYOR', () => {
  /* `<br>` void bir öğe: içine yazılan metin serileştirmede KAYBOLUYOR
     (ölçüldü). Sağlık kapısı olmasaydı bu değişiklik "uygulandı" dönerdi ve
     paragrafın metni sayfadan silinirdi. */
  const html = '<div><p>Tek cümlelik gövde</p></div>';
  const { $, kaynak } = belgeAyristir(html);
  const dugumler = guvenliMetinDugumleri($, { kaynak });
  const yikici = metinSarmalaDegisikligi({
    $, kaynak, dugum: dugumler[0].dugum, baslangic: 0, capa: 'Tek cümlelik gövde',
    etiket: 'br', oznitelikler: {}, tur: TURLER.IC_BAGLANTI.kod, gerekce: 'yıkıcı',
    id: 'deneme:yikici',
  });
  const r = degisiklikleriUygula({ html, degisiklikler: [yikici] });
  assert.equal(r.degisti, false, 'gövdeyi boşaltan değişiklik uygulandı');
  assert.equal(r.uygulanan.length, 0);
  assert.equal(r.atlanan[0].sebep, ATLAMA.BELGE_BOZULDU);
  assert.ok(String(r.atlanan[0].ayrinti).includes('METIN_KAYBI'), `sebep yazılmamış: ${r.atlanan[0].ayrinti}`);
  assert.equal(r.sonrasi, html, 'bozulan adım geri alınmadı');
});

test('⚠️⚠️ SAĞLIK KAPISI DİZİNİN ORTASINDA DA ÇALIŞIYOR (yalnız ilk adımda değil)', () => {
  /* ⚠️⚠️ BU TESTİ MUTASYON ZORLADI. Önce sağlıklı bir değişiklik uygulayan bir
     dizide, "önceki düz metni" önbelleğe alan bir sürüm ikinci adımdan itibaren
     `METIN_KAYBI` kapısını sessizce kapatıyordu. Kapı her adımda tazeden
     ölçülmek zorunda; bu yüzden burada yıkıcı adım İKİNCİ sırada. */
  const html = '<div><p>Firmamız çatı yalıtımı yapıyor.</p><p>Ayrıca mantolama var.</p></div>';
  const { $, kaynak } = belgeAyristir(html);
  const dugumler = guvenliMetinDugumleri($, { kaynak });

  const saglikli = metinSarmalaDegisikligi({
    $, kaynak, dugum: dugumler[0].dugum, baslangic: 9, capa: 'çatı yalıtımı',
    oznitelikler: { href: '/cati' }, tur: TURLER.IC_BAGLANTI.kod, gerekce: 'sağlıklı', id: 'x:1',
  });
  const yikici = metinSarmalaDegisikligi({
    $, kaynak, dugum: dugumler[1].dugum, baslangic: 0, capa: 'Ayrıca mantolama var.',
    etiket: 'br', oznitelikler: {}, tur: TURLER.IC_BAGLANTI.kod, gerekce: 'yıkıcı', id: 'x:2',
  });

  const r = degisiklikleriUygula({ html, degisiklikler: [saglikli, yikici] });
  assert.equal(r.uygulanan.length, 1, 'yıkıcı adım da uygulandı');
  assert.equal(r.uygulanan[0].id, 'x:1');
  assert.equal(r.atlanan.length, 1);
  assert.equal(r.atlanan[0].sebep, ATLAMA.BELGE_BOZULDU);
  assert.ok(String(r.atlanan[0].ayrinti).includes('METIN_KAYBI'), `sebep yazılmamış: ${r.atlanan[0].ayrinti}`);
  /* İlk adım korunuyor, yalnız bozan adım geri alınıyor. */
  assert.match(r.sonrasi, /<a href="\/cati"/);
  assert.match(r.sonrasi, /Ayrıca mantolama var\./, 'sağlam paragrafın metni silindi');
});

test('⚠️ belgeSagligi boşalan gövdeyi ve kaybolan `</body>` etiketini yakalıyor', () => {
  assert.equal(belgeSagligi('<body><p>metin</p></body>', '<body></body>').saglikli, false);
  assert.ok(belgeSagligi('<body><p>metin</p></body>', '<body></body>').gerekceler.includes('GOVDE_BOSALDI'));
  assert.ok(belgeSagligi('<html><body>uzun bir metin</body></html>', '<html><body>uzun bir metin')
    .gerekceler.includes('BODY_KAPANISI_YOK'));
  assert.equal(belgeSagligi('<p>a</p>', '<p>a</p><p>b</p>').saglikli, true);
});

test('⚠️ DÖNÜŞÜM SONRASI GÖRÜNEN METİN AYNEN KORUNUYOR', () => {
  const sonuc = uret({ firsatlar: [firsat('doc-cati', 0.9), firsat('doc-mantolama', 0.8), firsat('doc-zemin', 0.7)] });
  const r = degisiklikleriUygula({ html: SAYFA, degisiklikler: sonuc.degisiklikler });
  const metin = (h) => belgeAyristir(h).$.root().text().replace(/\s+/g, ' ').trim();
  assert.equal(metin(r.sonrasi), metin(SAYFA), 'dönüşüm görünen metni değiştirdi');
});

/* ───────────────── HTML kaçışı ve ham kaynak ───────────────── */

test('⚠️⚠️ HTML KAÇIŞI KORUNUYOR (varlık kaçışlı metin bozulmuyor)', () => {
  const sonuc = uret({ firsatlar: [firsat('doc-mantolama', 0.9)] });
  assert.equal(sonuc.degisiklikler.length, 1);
  const r = degisiklikleriUygula({ html: SAYFA, degisiklikler: sonuc.degisiklikler });
  assert.match(r.sonrasi, /cephe kaplama &amp; <a /, 'varlık kaçışı bozuldu');
  assert.ok(!/cephe kaplama & </.test(r.sonrasi), 'kaçırılmamış `&` sayfaya yazıldı');
});

test('⚠️⚠️ ÇAPA METNİ İÇİNDEKİ `<` ETİKET OLARAK AYRIŞTIRILMIYOR', () => {
  const html = '<div><p>Fiyat &lt;script&gt; altında mantolama var.</p></div>';
  const { $, kaynak } = belgeAyristir(html);
  const dugumler = guvenliMetinDugumleri($, { kaynak });
  const metin = dugumler[0].metin;
  const bas = metin.indexOf('<script> altında');
  assert.ok(bas >= 0, 'ön koşul: çözülmüş metinde `<script>` var');
  const d = metinSarmalaDegisikligi({
    $, kaynak, dugum: dugumler[0].dugum, baslangic: bas, capa: '<script> altında',
    oznitelikler: { href: '/x' }, tur: TURLER.IC_BAGLANTI.kod, gerekce: 'deneme', id: 'x:1',
  });
  const r = degisiklikleriUygula({ html, degisiklikler: [d] });
  assert.ok(!r.sonrasi.includes('<script>'), 'çapa metni çalışan etikete dönüştü');
  assert.match(r.sonrasi, /&lt;script&gt; altında<\/a>/);
});

test('⚠️⚠️ `oncesi` MÜŞTERİNİN HAM HTML\'İNDE BİREBİR BULUNUYOR', () => {
  /* Dize tabanlı kanal (WordPress) `oncesi` alanını `strpos` ile arıyor.
     cheerio'nun yeniden ürettiği dize orada ASLA eşleşmez: kaynakta
     `class='icerik'` ve `&#39;` var, cheerio `class="icerik"` ve `'` üretiyor. */
  const sonuc = uret({ firsatlar: [firsat('doc-cati', 0.9), firsat('doc-mantolama', 0.8)] });
  assert.ok(sonuc.degisiklikler.length >= 2, 'ön koşul');
  for (const d of sonuc.degisiklikler) {
    assert.equal(d.hamEslesme, true, `ham parça çıkarılamadı: ${d.hamSebep}`);
    assert.ok(SAYFA.includes(d.oncesi), `oncesi ham kaynakta yok: ${JSON.stringify(d.oncesi)}`);
    assert.equal(SAYFA.split(d.oncesi).length - 1, 1, 'oncesi ham kaynakta birden çok geçiyor');
  }

  /* ⚠️⚠️ AYRIŞMA ÖLÇÜLÜYOR, VARSAYILMIYOR. Aşağıdaki iki satır olmadan test,
     cheerio çıktısını yazan bir sürümde de yeşil kalıyordu: bu sayfadaki öteki
     metin düğümleri tesadüfen birebir aynı serileşiyor. */
  const mantolama = sonuc.degisiklikler.find((d) => d.id.includes('mantolama'));
  assert.ok(mantolama, 'ön koşul: mantolama değişikliği');
  assert.ok(mantolama.oncesi.includes('&#39;'),
    `oncesi ham değil, cheerio yeniden serileştirmesi: ${JSON.stringify(mantolama.oncesi)}`);
  const cheerioHali = belgeAyristir(SAYFA).$('p').eq(1).html();
  assert.ok(!cheerioHali.includes('&#39;'),
    'ön koşul: cheerio bu metni farklı serileştirmeli, yoksa test ayrışmayı ölçmüyor');
});

test('⚠️⚠️ DİZE TABANLI YOL DA AYNI SONUCU ÜRETİYOR (WordPress benzetimi)', () => {
  /* Eklentide ikinci bir HTML dönüştürücü YOK; yalnız `strpos` +
     `substr_replace`. Bu test o yolun bizim ürettiğimiz alanlarla çalıştığını
     ölçüyor, yoksa değişiklik orada sessizce hiç uygulanmazdı. */
  const sonuc = uret({ firsatlar: [firsat('doc-cati', 0.9), firsat('doc-mantolama', 0.8)] });
  let php = SAYFA;
  for (const d of sonuc.degisiklikler) {
    const i = php.indexOf(d.oncesi);
    assert.ok(i >= 0, `dize tabanlı kanalda eşleşmedi: ${d.id}`);
    php = php.slice(0, i) + d.sonrasi + php.slice(i + d.oncesi.length);
  }
  const dom = degisiklikleriUygula({ html: SAYFA, degisiklikler: sonuc.degisiklikler }).sonrasi;
  const metin = (h) => belgeAyristir(h).$.root().text().replace(/\s+/g, ' ').trim();
  assert.equal(metin(php), metin(dom), 'iki yol farklı metin üretti');
  for (const d of sonuc.degisiklikler) {
    assert.ok(php.includes(d.beklenen), 'beklenen bağlantı dize tabanlı yolda yok');
    assert.ok(dom.includes(d.beklenen), 'beklenen bağlantı DOM yolunda yok');
  }
  /* ⚠️ Ham yol müşterinin biçimini KORUYOR: tek tırnak ve küçük harf doctype
     yerinde kalıyor. */
  assert.ok(php.includes("<!doctype html>"), 'ham yol belgeyi normalize etti');
  assert.ok(php.includes("class='icerik'"), 'ham yol öznitelik tırnaklarını değiştirdi');
});

test('⚠️⚠️ HAM PARÇA ÇIKARILAMAYAN DEĞİŞİKLİK DİZE KANALINDA UYGULANMIŞ SAYILMIYOR', () => {
  const html = "<div><img src='a.jpg' alt='eski'></div>";
  const { $, kaynak } = belgeAyristir(html);
  const d = oznitelikDegisikligi({
    $, kaynak, element: $('img')[0], ad: 'alt', deger: 'yeni metin',
    tur: TURLER.ALT_METIN.kod, gerekce: 'alt metni güncelleniyor',
  });
  assert.equal(d.hamEslesme, false, 'ön koşul: var olan öznitelik ham yoldan yazılamaz');
  assert.equal(d.hamSebep, HAM_SEBEP.OZNITELIK_ZATEN_VAR);

  const wp = degisiklikleriUygula({ html, degisiklikler: [d], kanal: 'WORDPRESS', govdeAcik: true });
  assert.equal(wp.degisti, false, 'dize kanalında uygulanamayan değişiklik uygulanmış sayıldı');
  assert.equal(wp.atlanan[0].sebep, ATLAMA.HAM_ESLESME_YOK);
  assert.equal(wp.atlanan[0].ayrinti, HAM_SEBEP.OZNITELIK_ZATEN_VAR);

  const edge = degisiklikleriUygula({ html, degisiklikler: [d], kanal: 'EDGE' });
  assert.equal(edge.degisti, true, 'DOM kanalında da uygulanamadı');
  assert.match(edge.sonrasi, /alt="yeni metin"/);
});

test('⚠️⚠️ `oncesi` BENZERSİZ DEĞİLSE BAĞLAM ATAYA GENİŞLETİLİYOR', () => {
  /* ⚠️⚠️ BU TESTİ MUTASYON ZORLADI. Dize tabanlı kanal İLK eşleşmeyi
     değiştiriyor. Aşağıda aynı cümle hem `<h2>` hem `<p>` içinde geçiyor;
     metin düğümünü olduğu gibi `oncesi` diye vermek, bağlantıyı BAŞLIĞIN
     içine yazdırırdı, yani "başlık etiketine bağlantı koymuyoruz" değişmezi
     tam da en kritik kanalda çiğnenirdi. Benzersizlik sağlanana kadar bağlam
     ebeveyne doğru genişliyor. */
  const html = "<div><h2>çatı yalıtımı hizmeti</h2><p>çatı yalıtımı hizmeti</p></div>";
  assert.equal(html.split('çatı yalıtımı hizmeti').length - 1, 2, 'ön koşul: metin iki kez geçiyor');

  const sonuc = icBaglantiDegisiklikleri({
    html,
    sayfaKimligi: 'doc-home',
    firsatlar: [firsat('doc-cati', 0.9)],
    belgeler: BELGELER,
  });
  assert.equal(sonuc.degisiklikler.length, 1, 'ön koşul: bir değişiklik');
  const d = sonuc.degisiklikler[0];
  assert.equal(d.hamEslesme, true, `ham parça çıkarılamadı: ${d.hamSebep}`);
  assert.equal(html.split(d.oncesi).length - 1, 1,
    `oncesi ham kaynakta ${html.split(d.oncesi).length - 1} kez geçiyor, benzersiz olmalı`);
  assert.ok(d.oncesi.startsWith('<p>'), `bağlam paragrafa genişletilmemiş: ${d.oncesi}`);

  /* Dize tabanlı kanalın yaptığı işin aynısı: ilk eşleşmeyi değiştir. */
  const i = html.indexOf(d.oncesi);
  const php = html.slice(0, i) + d.sonrasi + html.slice(i + d.oncesi.length);
  assert.match(php, /<h2>çatı yalıtımı hizmeti<\/h2>/, 'bağlantı başlığın içine yazıldı');
  assert.match(php, /<p><a href="https:\/\/ornek\.com\/cati-yalitimi"/, 'bağlantı paragrafa yazılmadı');
});

test('⚠️⚠️ ÜRETİLEN HER DEĞİŞİKLİK UYGULANABİLİYOR (sessiz düşen yok)', () => {
  /* ⚠️⚠️ BU TESTİ DE MUTASYON ZORLADI. Aynı metin düğümüne iki değişiklik
     üretmek serbest bırakılınca ikincisi ÜRETİLİYOR ama uygulanamıyor: ilk
     uygulama düğümü üçe böldüğü için ikincisinin metni artık tutmuyor ve
     sessizce "eşleşmedi" diye düşüyor. Kullanıcıya "2 bağlantı eklendi"
     denip 1 eklenmesi, bu depodaki en ağır hata sınıfı. */
  const html = '<div><p>Firmamız çatı yalıtımı ve mantolama yapıyor.</p></div>';
  const sonuc = icBaglantiDegisiklikleri({
    html,
    sayfaKimligi: 'doc-home',
    firsatlar: [firsat('doc-cati', 0.9), firsat('doc-mantolama', 0.8)],
    belgeler: BELGELER,
  });
  assert.equal(sonuc.degisiklikler.length, 1, 'aynı metin düğümüne iki değişiklik üretildi');
  assert.equal(sonuc.atlanan[0].sebep, ATLAMA_SEBEBI.METIN_DUGUMU_KULLANILDI,
    'atlama sebebi yanlış: ifade sayfada VAR, düğüm kullanıldı');

  const r = degisiklikleriUygula({ html, degisiklikler: sonuc.degisiklikler });
  assert.equal(r.uygulanan.length, sonuc.degisiklikler.length,
    `üretilen ${sonuc.degisiklikler.length} değişikliğin ${r.uygulanan.length} tanesi uygulandı; gerisi sessizce düştü`);
  assert.deepEqual(r.atlanan, [], `uygulama sırasında değişiklik düştü: ${JSON.stringify(r.atlanan)}`);
});

/* ───────────────── kanal ve onay kapıları ───────────────── */

test('⚠️⚠️ KANAL GÖVDEYE YAZAMIYORSA DEĞİŞİKLİK UYGULANMIŞ SAYILMIYOR', () => {
  const sonuc = uret({ firsatlar: [firsat('doc-cati', 0.9)] });
  const r = degisiklikleriUygula({ html: SAYFA, degisiklikler: sonuc.degisiklikler, kanal: 'MANUAL' });
  assert.equal(r.degisti, false, 'manuel kanalda otomatik yazma yapıldı');
  assert.equal(r.atlanan[0].sebep, ATLAMA.KANALDA_UYGULANAMAZ);
  assert.ok(r.atlanan[0].ayrinti, 'sebep yazılmamış');
});

test('⚠️⚠️ "BİLMİYORUZ" AYRI SEBEP: WordPress ayarı bildirilmediğinde', () => {
  /* `risk.js` koşullu kanalda üçüncü bir yanıt veriyor; "müşteri kapatmış" ile
     "biz ölçemedik" ayrı cümleler. */
  const sonuc = uret({ firsatlar: [firsat('doc-cati', 0.9)] });
  const bilinmiyor = degisiklikleriUygula({ html: SAYFA, degisiklikler: sonuc.degisiklikler, kanal: 'WORDPRESS' });
  assert.equal(bilinmiyor.atlanan[0].sebep, ATLAMA.KANAL_BILINMIYOR);

  const kapali = degisiklikleriUygula({
    html: SAYFA, degisiklikler: sonuc.degisiklikler, kanal: 'WORDPRESS', govdeAcik: false,
  });
  assert.equal(kapali.atlanan[0].sebep, ATLAMA.KANALDA_UYGULANAMAZ);

  const acik = degisiklikleriUygula({
    html: SAYFA, degisiklikler: sonuc.degisiklikler, kanal: 'WORDPRESS', govdeAcik: true,
  });
  assert.equal(acik.degisti, true, 'gövde açıkken de uygulanmadı');
  assert.ok(DIZE_TABANLI_KANALLAR.includes('WORDPRESS'));
});

test('⚠️⚠️ KADEME 2 DEĞİŞİKLİK İNSAN ONAYI OLMADAN UYGULANMIYOR', () => {
  const html = "<div><script src='/a.js'></script></div>";
  const { $, kaynak } = belgeAyristir(html);
  const d = oznitelikDegisikligi({
    $, kaynak, element: $('script')[0], ad: 'defer', deger: '',
    tur: TURLER.SCRIPT_DEFER.kod, gerekce: 'render engelleyen betik',
  });
  assert.equal(d.kademe, KADEME.YURUTME, 'ön koşul: kademe 2');

  const onaysiz = degisiklikleriUygula({ html, degisiklikler: [d] });
  assert.equal(onaysiz.degisti, false, 'kademe 2 onaysız uygulandı');
  assert.equal(onaysiz.atlanan[0].sebep, ATLAMA.INSAN_ONAYI_YOK);

  const onayli = degisiklikleriUygula({ html, degisiklikler: [d], insanOnayi: true });
  assert.equal(onayli.degisti, true);
  assert.match(onayli.sonrasi, /defer=""/);
});

/* ───────────────── kayıt biçimi ve sözleşme ───────────────── */

test('⚠️⚠️ HER DEĞİŞİKLİK `oncesi` TAŞIYOR (yoksa geri alınamaz)', () => {
  const sonuc = uret({ firsatlar: [firsat('doc-cati', 0.9), firsat('doc-mantolama', 0.8), firsat('doc-zemin', 0.7)] });
  assert.ok(sonuc.degisiklikler.length >= 3, 'ön koşul: üç değişiklik');
  for (const d of sonuc.degisiklikler) {
    for (const alan of ['tur', 'kademe', 'hedef', 'secici', 'oncesi', 'sonrasi', 'gerekce']) {
      assert.ok(d[alan] !== undefined && d[alan] !== null, `${alan} alanı yok`);
    }
    assert.ok(String(d.oncesi).trim().length > 0, '`oncesi` boş; değişiklik geri alınamaz');
    assert.notEqual(d.oncesi, d.sonrasi, '`oncesi` ile `sonrasi` aynı');
    assert.equal(d.hedef, 'govde');
    assert.equal(d.tur, TURLER.IC_BAGLANTI.kod);
    assert.equal(d.kademe, KADEME.EKLEYEN);
    assert.equal(d.islem, ISLEM.METIN_SARMALA);
    assert.ok(d.gerekce.length > 20, `gerekçe bilgi vermiyor: ${d.gerekce}`);
    assert.ok(d.secici.includes('nth-child'), 'seçici konum yolu değil');
  }
});

test('⚠️ GEREKÇE YALNIZ ÖLÇÜLEN ALANLARI YAZIYOR', () => {
  const olculu = uret({ firsatlar: [firsat('doc-cati', 0.62)] }).degisiklikler[0];
  assert.match(olculu.gerekce, /öncelik 0\.62/);
  assert.match(olculu.gerekce, /ortak konu: yalitim/);

  /* Ölçüm gelmediyse uydurulmuyor: "öncelik 0.00" yazmak ölçmediğimiz bir şeyi
     ölçmüş gibi göstermek olurdu. */
  const olcumsuz = uret({
    firsatlar: [{ fromDocumentId: 'doc-home', toDocumentId: 'doc-cati' }],
  }).degisiklikler[0];
  assert.ok(!olcumsuz.gerekce.includes('öncelik'), `uydurma ölçüm: ${olcumsuz.gerekce}`);
  assert.match(olcumsuz.gerekce, /Çapa metni/);
});

test('⚠️⚠️ FIRSAT VERİSİ `null` İSE HİÇBİR ŞEY ÜRETİLMİYOR', () => {
  /* `siteGraphService` bağlantı verisi olmayan koşuda bu alana bilerek `null`
     yazıyor: kenarsız grafikte "zaten bağlı" süzgeci hiç çalışamıyor ve her
     çift sahte bir fırsat gibi görünüyor. */
  const sonuc = uret({ firsatlar: null });
  assert.equal(sonuc.degisiklikler.length, 0);
  assert.equal(sonuc.sebep, ATLAMA_SEBEBI.FIRSAT_VERISI_YOK);

  const bosSayfa = uret({ html: '   ', firsatlar: [firsat('doc-cati', 0.9)] });
  assert.equal(bosSayfa.sebep, ATLAMA_SEBEBI.BOS_KAYNAK);
});

test('⚠️ BAŞKA SAYFANIN FIRSATI BU SAYFAYA UYGULANMIYOR', () => {
  const sonuc = uret({
    firsatlar: [firsat('doc-cati', 0.9, { fromDocumentId: 'doc-baska' })],
  });
  assert.equal(sonuc.degisiklikler.length, 0);
  assert.equal(sonuc.sayac.baskaSayfa, 1);
  assert.equal(sonuc.sayac.firsat, 0);
});

test('⚠️ UYGULANAN DEĞİŞİKLİK SAYFADA DAMGALANIYOR (geri alma izi)', () => {
  const sonuc = uret({ firsatlar: [firsat('doc-cati', 0.9)] });
  const r = degisiklikleriUygula({ html: SAYFA, degisiklikler: sonuc.degisiklikler });
  assert.match(r.sonrasi, new RegExp(`${DAMGA_OZNITELIGI}="ic-baglanti:ornek\\.com/cati-yalitimi"`));
  assert.equal(r.uygulanan[0].id, 'ic-baglanti:ornek.com/cati-yalitimi');
  assert.equal(r.uygulanan[0].oncesi, sonuc.degisiklikler[0].oncesi);
});

test('adres anahtarı: sondaki eğik çizgi ve göreli adres aynı sayfayı gösteriyor', () => {
  const taban = 'https://ornek.com/sayfa';
  assert.equal(baglantiAnahtari('/hizmet', taban), baglantiAnahtari('https://ornek.com/hizmet/', taban));
  assert.equal(baglantiAnahtari('#bolum', taban), null);
  assert.equal(baglantiAnahtari('mailto:a@b.com', taban), null);
  assert.equal(baglantiAnahtari('', taban), null);
});

test('çapa adayları uzundan kısaya sıralanıyor, çok kısa/uzun olan eleniyor', () => {
  const liste = capaAdaylari({
    baslik: 'Çatı',
    capaAdaylari: ['çatı yalıtımı hizmeti', 'ab', 'yalıtım', 'x'.repeat(80)],
  });
  assert.deepEqual(liste, ['çatı yalıtımı hizmeti', 'yalıtım', 'Çatı']);
});

test('seçici ve metin düğümü yardımcıları', () => {
  const { $, kaynak } = belgeAyristir('<div><span>bir</span><p>iki <em>üç</em></p></div>');
  assert.equal(dugumSecicisi($('em')[0]), 'div:nth-child(1) > p:nth-child(2) > em:nth-child(1)');
  const dugumler = guvenliMetinDugumleri($, { kaynak });
  assert.deepEqual(dugumler.map((d) => d.metin), ['bir', 'iki ', 'üç'], 'belge sırası bozuldu');
  assert.equal(yasakAtaVar($('em')[0].children[0], ['p']), 'p');
  assert.equal(yasakAtaVar($('span')[0].children[0], ['p']), null);
});

test('⚠️ SEÇİCİ TUTMAYAN DEĞİŞİKLİK SESSİZ GEÇMİYOR', () => {
  const sonuc = uret({ firsatlar: [firsat('doc-cati', 0.9)] });
  const r = degisiklikleriUygula({ html: '<div><p>Bambaşka bir sayfa</p></div>', degisiklikler: sonuc.degisiklikler });
  assert.equal(r.degisti, false);
  assert.equal(r.atlanan[0].sebep, ATLAMA.SECICI_BULUNAMADI);
});

test('⚠️⚠️ İÇERİK DEĞİŞTİYSE BAYAT DEĞİŞİKLİK UYGULANMIYOR', () => {
  /* ⚠️⚠️ BU TESTİ MUTASYON ZORLADI. Metin düğümü eşleşmesini "içerir"e
     gevşeten bir sürüm yeşil kalıyordu. Değişikliği ürettiğimiz an ile
     uygulandığı an arasında saatler var; müşteri o paragrafı düzenlemişse
     bizim ölçümümüz (hangi ifade nerede geçiyor, o hedefe bağlantı var mı)
     artık geçerli değil. Bayat bir değişikliği yeni içeriğe uygulamak,
     ölçmediğimiz bir sayfayı değiştirmek olurdu. */
  const uretimHtml = '<div><p>Firmamız çatı yalıtımı yapıyor.</p></div>';
  const sonuc = icBaglantiDegisiklikleri({
    html: uretimHtml,
    sayfaKimligi: 'doc-home',
    firsatlar: [firsat('doc-cati', 0.9)],
    belgeler: BELGELER,
  });
  assert.equal(sonuc.degisiklikler.length, 1, 'ön koşul');

  const degismisHtml = '<div><p>Firmamız çatı yalıtımı yapıyor. Bu cümleyi müşteri sonradan ekledi.</p></div>';
  const { $ } = belgeAyristir(degismisHtml);
  assert.equal($(sonuc.degisiklikler[0].secici).length, 1, 'ön koşul: seçici hâlâ tutuyor');

  const r = degisiklikleriUygula({ html: degismisHtml, degisiklikler: sonuc.degisiklikler });
  assert.equal(r.degisti, false, 'bayat değişiklik değişmiş içeriğe uygulandı');
  assert.equal(r.atlanan[0].sebep, ATLAMA.ESLESMEDI);
  assert.equal(r.sonrasi, degismisHtml);
});

test('⚠️ BU MODÜLLER AĞ, VERİTABANI VE DOSYA GÖRMÜYOR', () => {
  /* İç bağlantı dönüştürücüsü saf olmak zorunda: fırsat verisi ve hedef sayfa
     bilgisi dışarıdan enjekte ediliyor, şema burada okunmuyor. */
  for (const dosya of ['services/coding/govde.js', 'services/coding/icBaglanti.js']) {
    const kod = readFileSync(path.join(KOK, dosya), 'utf8')
      .replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
    for (const yasak of ['prisma', 'db/prisma', 'readFile', 'process.env', 'analysisRun']) {
      assert.ok(!kod.includes(yasak), `${dosya}: saf modül dışa bağımlı olmuş (${yasak})`);
    }
  }
});

/* ═══════════ 09-06 DENETİM BULGULARININ NÖBETÇİLERİ ═══════════ */

/** Tek fırsatlı, tek hedefli standart kurulum. */
function icBaglantiDene(metin, baslik) {
  return icBaglantiDegisiklikleri({
    html: `<html><body><main><p>${metin}</p></main></body></html>`,
    sayfaKimligi: 'a',
    sayfaAdresi: 'https://x.com/a',
    firsatlar: [{ fromDocumentId: 'a', toDocumentId: 'b', priority: 1 }],
    belgeler: { a: { adres: 'https://x.com/a' }, b: { adres: 'https://x.com/b', baslik } },
  });
}

test('⚠️⚠️ NFD METİNDE KELİME SINIRI DELİNMİYOR (müşterinin cümlesi bozulmuyor)', () => {
  /* ⚠️ 09-06 denetim bulgusu, ölçüldü. Birleşen işaretler (`U+0327`) harf
     sayılmıyordu ve NFD biçiminde servis edilen metinde çapa KELİMENİN
     ORTASINDAN kesiliyordu:
       boyaçatılım -> boyaç<a href="...">atılım</a>
     Aynı cümle NFC iken kapı doğru çalışıyordu; hata yalnız NFD kaynaklarda
     (macOS'tan gelen içerik, bazı CMS'ler) ortaya çıkıyordu ve uzunluk
     değişmediği için iki sağlık kapısı da `SAGLIKLI` diyordu. */
  const nfd = 'Firmamiz boyaçatılım alaninda calisiyor ve bu cumle yeterince uzundur.';
  const r = icBaglantiDene(nfd, 'atılım');
  assert.equal(r.degisiklikler.length, 0, 'NFD metinde kelime ortasından çapa kesildi');
});

test('⚠️⚠️ ASTRAL HARFTEN SONRA DA SINIR TUTUYOR', () => {
  /* `kucuk[i]` tek KOD BİRİMİ döndürüyor ve astral harflerde bu bir VEKİL
     yarısı; vekil yarısı `\p{L}` ile eşleşmediği için kapı açılıyordu
     (ölçüldü: `𝐀yalıtım` -> `𝐀<a>yalıtım</a>`). */
  const r = icBaglantiDene(
    'Bu sayfada \u{1D400}yalıtım gecer ve cumle yeterince uzun olsun diye devam ediyor.',
    'yalıtım',
  );
  assert.equal(r.degisiklikler.length, 0, 'astral harften sonra kelime ortasından kesildi');
});

test('⚠️ sınır düzeltmesi MEŞRU eşleşmeyi bozmadı', () => {
  /* Kapıyı sıkılaştırmanın bedeli, çalışan öneriyi kaybetmek olmamalı. */
  const r = icBaglantiDene(
    'Binalarda mantolama uygulamasi isi kaybini azaltir ve fatura duser boylece.',
    'mantolama',
  );
  assert.equal(r.degisiklikler.length, 1, 'meşru iç bağlantı üretilemiyor');
  /* Adres HEDEF sayfanın adresi, çapa METNİ eşleşen ifade; ilk yazımda
     ikisini karıştırdım ve test kırmızı döndü. */
  assert.match(r.degisiklikler[0].sonrasi, /<a href="https:\/\/x\.com\/b"[^>]*>mantolama<\/a>/);
});

test('⚠️ sağdaki birleşen işaret de sınır sayılıyor', () => {
  /* Grafem öğe sınırından bölünürse müşterinin harfi ikiye ayrılır:
     `yalıtıḿ` -> `<a>yalıtım</a>́` */
  const r = icBaglantiDene(
    'Bu sayfada yalıtıḿ gecer ve cumle yeterince uzun olsun diye devam ediyor.',
    'yalıtım',
  );
  assert.equal(r.degisiklikler.length, 0, 'grafem öğe sınırından bölündü');
});

test('⚠️⚠️ AÇILIŞ ETİKETİ TIRNAK İÇİNDEKİ `>` ÜZERİNDEN KESİLMİYOR', () => {
  /* Öznitelik değerinde `>` geçebiliyor; ilk `>` karakterini kesmek etiketi
     ORTADAN bölerdi ve `beklenen` sayfada asla bulunmazdı, yani doğru
     uygulanmış bir değişiklik "uygulanmamış" sayılırdı. */
  assert.equal(acilisEtiketi('<div class="a" title="x>y"></div>'), '<div class="a" title="x>y">');
  assert.equal(acilisEtiketi("<img src='/a.jpg' alt='3 > 2'>"), "<img src='/a.jpg' alt='3 > 2'>");
  assert.equal(acilisEtiketi('<p>metin</p>'), '<p>');
  /* Kapanış etiketi ASLA dahil değil: çocuklu öğede o dize sayfada yok. */
  assert.ok(!acilisEtiketi('<div class="k"><p>x</p></div>').includes('</div>'));
});

test('⚠️ astral harf SAĞ sınırda da tutuyor', () => {
  /* Sol sınırın nöbetçisi vardı, sağınki yoktu; `kucuk[son]` astral harfin
     YÜKSEK vekilini okuyor ve o `\p{L}` ile eşleşmiyordu. */
  const r = icBaglantiDene(
    'Bu sayfada yalıtım\u{1D400} gecer ve cumle yeterince uzun olsun diye devam ediyor.',
    'yalıtım',
  );
  assert.equal(r.degisiklikler.length, 0, 'astral harften ÖNCE kelime ortasından kesildi');
});

test('⚠️⚠️ BETİK/STİL GÖVDESİ METİN SAYILMIYOR (geri alma kapısı doğru ölçüyor)', () => {
  /* ⚠️ 09-06 denetim bulgusu. `belgeSagligi`nin düz metin tanımı betik ve stil
     gövdelerini metin sayıyordu; kardeşi (`sayfaSagligi.govdeMetni`) onları
     bilerek siliyor ve yorumunda sebebini yazıyor. İki farklı tanım, geri
     alma kararını veren kapının kardeşinin YANLIŞ diye ayıkladığı ölçüyü
     kullanması demekti: görünür metni `<style>` içine sarmalayan bir dönüşüm
     "sağlıklı" geçiyordu. */
  const gorunur = 'Bu cumle musterinin sayfasinda gorunuyor ve yeterince uzundur. '.repeat(4);
  const once = `<!doctype html><html><head><title>T</title></head><body><main><p>${gorunur}</p></main></body></html>`;
  const sonra = `<!doctype html><html><head><title>T</title></head><body><main><style>${gorunur}</style></main></body></html>`;

  const s = belgeSagligi(once, sonra);
  assert.equal(s.saglikli, false, 'görünür metin stil içine gizlendi ama sağlıklı sayıldı');
  assert.ok(s.gerekceler.includes('METIN_KAYBI') || s.gerekceler.includes('GOVDE_BOSALDI'),
    `metin kaybı görülmedi: ${s.gerekceler.join(',')}`);

  /* ⚠️ Uzunluk kapısına takılmıyor: belge neredeyse aynı uzunlukta. Yani
     yakalayan şey METİN tanımı, uzunluk değil; mutasyon tam olarak burayı
     hedefliyor. */
  assert.ok(!s.gerekceler.includes('BELGE_KISALDI'),
    'bu senaryo uzunluk kapısına takılıyor; metin tanımını ölçmüyor');
});

test('⚠️⚠️ İLK ADIM SAĞLIK KIYASI AYRIŞTIRILMIŞ HÂLLE YAPILIYOR', () => {
  /* ⚠️ Eskiden ilk adımda "ham HTML" ile "parse5'in yeniden ürettiği HTML"
     karşılaştırılıyordu ve bu iki dize karşılaştırılabilir değil. Ölçüldü:
     bozuk şablonun aynı özniteliği tekrar tekrar bastığı bir sayfada parse5
     fazlalıkları düşürüyor, uzunluk büyük oranda iniyor ve SAĞLAM bir sayfada
     hiçbir değişiklik uygulanmayıp sebep olarak "belge bozuldu" yazılıyordu:
     yanlış teşhis. */
  const uzun = 'Bu sayfada yeterince metin var ve cumle devam ediyor. '.repeat(6);
  const tekrarli = ' data-x="1"'.repeat(400);
  const kaynak = `<!doctype html><html lang="tr"><head><title>T</title></head><body>`
    + `<main><div class="kart"${tekrarli}><p>${uzun}</p></div></main></body></html>`;

  const { $, kaynak: ham } = belgeAyristir(kaynak);
  const d = oznitelikDegisikligi({
    $, kaynak: ham, element: $('div.kart').get(0), ad: 'role', deger: 'region', tur: 'ANLAMLI_ETIKET',
  });
  const u = degisiklikleriUygula({ html: kaynak, degisiklikler: [d], kanal: 'EDGE', govdeAcik: true });

  assert.equal(u.atlanan.length, 0,
    `sağlam sayfada değişiklik atlandı: ${JSON.stringify(u.atlanan)}`);
  assert.equal(u.uygulanan.length, 1, 'değişiklik uygulanamadı');
});

test('⚠️ hiç değişiklik yoksa girdi AYNEN dönüyor', () => {
  /* İlk adım kıyası düzeltilirken bu davranışın bozulmadığını kilitliyoruz:
     `degisti` bayrağı korumak zorunda, `anlik` değil. */
  const kaynak = '<!doctype html>\n<html><body><p>metin</p></body></html>';
  const u = degisiklikleriUygula({ html: kaynak, degisiklikler: [], kanal: 'EDGE', govdeAcik: true });
  assert.equal(u.sonrasi, kaynak, 'değişiklik yokken belge yeniden serileştirilmiş');
  assert.equal(u.degisti, false);
});

/* ═══════════ NÖBETÇİSİ OLMAYAN KAPILAR (09-06 denetim bulgusu 13) ═══════════ */

test('⚠️⚠️ BELGE KISALMA EŞİĞİ GERÇEKTEN KARAR VERİYOR', () => {
  /* ⚠️ Mutasyon kaçağıydı: `b.length < a.length * 0.9` çarpanını `* 0.0`
     yapmak kapıyı tümden kapatıyordu ve süit yeşil kalıyordu. */
  const uzun = 'Bu sayfada yeterince metin var ve cumle devam ediyor. '.repeat(20);
  const once = `<!doctype html><html><body><main><p>${uzun}</p></main></body></html>`;
  const yarisi = `<!doctype html><html><body><main><p>${uzun.slice(0, Math.floor(uzun.length / 2))}</p></main></body></html>`;

  const s = belgeSagligi(once, yarisi);
  assert.equal(s.saglikli, false, 'belge yarıya indi ama sağlıklı sayıldı');
  assert.ok(s.gerekceler.includes('BELGE_KISALDI'), `kısalma görülmedi: ${s.gerekceler.join(',')}`);

  /* Küçük bir büyüme kapıya takılmamalı: eşik gevşek tarafta değil, DOĞRU
     tarafta olmalı. */
  const buyuk = `${once}<!-- ek -->`;
  assert.equal(belgeSagligi(once, buyuk).saglikli, true, 'küçük ekleme kısalma sayıldı');
});

test('⚠️⚠️ ARADAN DEĞİŞTİRİLEN ÖZNİTELİK ÜZERİNE YAZILMIYOR', () => {
  /* ⚠️ Mutasyon kaçağıydı ve korunan şey yorumda "geri alınamaz kayıp" diye
     yazılı: kullanıcı öznitelik değerini elle değiştirdiyse bizim eski
     ölçümümüz artık geçersiz. */
  const uzun = 'Bu sayfada yeterince metin var ve cumle devam ediyor. '.repeat(6);
  const kaynak = `<!doctype html><html lang="tr"><head><title>T</title></head><body><main><p>${uzun}</p><img src="/f.jpg"></main></body></html>`;
  const { $, kaynak: ham } = belgeAyristir(kaynak);
  const d = oznitelikDegisikligi({
    $, kaynak: ham, element: $('img').get(0), ad: 'loading', deger: 'lazy', tur: 'GORSEL_LAZY',
  });

  /* Sayfa aradan değişti: kullanıcı `loading="eager"` yazdı. */
  const degismis = kaynak.replace('<img src="/f.jpg">', '<img src="/f.jpg" loading="eager">');
  const u = degisiklikleriUygula({ html: degismis, degisiklikler: [d], kanal: 'EDGE', govdeAcik: true });

  assert.equal(u.uygulanan.length, 0, 'kullanıcının elle koyduğu değer ezildi');
  assert.ok(u.sonrasi.includes('loading="eager"'), 'kullanıcının değeri kayboldu');
});

test('⚠️ ham bağlam tavanı gerçekten uygulanıyor', () => {
  /* ⚠️ Mutasyon kaçağıydı: tavanı 4000'den 4.000.000'a çıkarmak süiti yeşil
     bırakıyordu. Tavanın sebebi yorumda yazılı: büyük bir diff insan gözünden
     kaçar ve kimse gözden geçirmeden onaylar. */
  assert.ok(EN_FAZLA_HAM_BAGLAM > 0 && EN_FAZLA_HAM_BAGLAM <= 8000,
    `ham bağlam tavanı ${EN_FAZLA_HAM_BAGLAM}; insan gözden geçiremez`);

  /* Tavanı aşan bir bağlam gerçekten elenmeli: aynı metin çok kez geçen bir
     sayfada bağlam genişletmesi tavana dayanır. */
  const tekrar = '<p>Ayni cumle burada tekrar tekrar geciyor ve uzuyor.</p>'.repeat(200);
  const kaynak = `<!doctype html><html lang="tr"><head><title>T</title></head><body><main>${tekrar}</main></body></html>`;
  const { $, kaynak: ham } = belgeAyristir(kaynak);
  const d = oznitelikDegisikligi({
    $, kaynak: ham, element: $('main > p').eq(100).get(0), ad: 'role', deger: 'note', tur: 'ANLAMLI_ETIKET',
  });
  if (!d.hamEslesme) {
    assert.ok(d.hamSebep, 'ham eşleşme başarısız ama sebep yazılmamış');
  }
  /* Ham eşleşme çıksa bile tavanı aşmamalı. */
  if (d.hamEslesme) {
    assert.ok(d.oncesi.length <= EN_FAZLA_HAM_BAGLAM,
      `ham bağlam ${d.oncesi.length} karakter; tavan ${EN_FAZLA_HAM_BAGLAM}`);
  }
});

test('⚠️⚠️ SEBEPSİZ SESSİZ ATLAMA YOK (her atlama bir sebep kodu taşır)', () => {
  /* ⚠️ 09-06 denetim bulgusu: nesne olmayan liste elemanı `atlanan`a hiçbir
     kayıt bırakmadan atlanıyordu. Dört bozuk girdi izsiz kayboluyordu ve
     dosyanın kendi `ATLAMA` doktrini "her atlama bir sebep kodu taşır" diyor. */
  const kaynak = '<!doctype html><html><body><main><p>metin burada duruyor ve yeterince uzun.</p></main></body></html>';
  const u = degisiklikleriUygula({
    html: kaynak,
    degisiklikler: [null, 'bir dize', 42, undefined],
    kanal: 'EDGE',
    govdeAcik: true,
  });
  assert.equal(u.uygulanan.length, 0);
  assert.equal(u.atlanan.length, 4, `bozuk girdiler izsiz kayboldu: ${JSON.stringify(u.atlanan)}`);
  for (const a of u.atlanan) {
    assert.ok(a && a.sebep, `sebep kodu yok: ${JSON.stringify(a)}`);
  }
  /* ⚠️ Kayıt şekli kardeşleriyle AYNI olmalı: iki farklı şekil, raporu okuyan
     tarafta ikinci bir ayrıştırma gerektirirdi. */
  for (const a of u.atlanan) {
    assert.ok(Object.hasOwn(a, 'id') && Object.hasOwn(a, 'tur'), 'atlama kaydı kardeşlerinden farklı şekilde');
  }
});

test('⚠️⚠️ BOZULAN ADIM GERİ ALINIYOR VE SONRAKİ ADIM YİNE UYGULANIYOR', () => {
  /* ⚠️ Nöbetçisi olmayan kapı (09-06 bulgusu 13). Geri alma, belgeyi
     bozulmadan önceki DİZEDEN yeniden ayrıştırarak yapılıyor; bu satır
     silinirse `$` bozuk kalıyor ve SONRAKİ adımlar da ardışık olarak
     düşüyor. Kırılma yönü güvenli (hasar sızmıyor) ama ürün sessizce
     çalışmayı bırakıyor.
     ⚠️ KAYNAK ÜZERİNDEN ölçülüyor: sağlık kapısını kasten düşüren bir
        değişiklik üretmek, bu modülün ürettiği değişiklik biçimleriyle
        mümkün değil (hepsi yalnız EKLİYOR). Sahte bir değişiklik yazmak da
        gerçek yolu ölçmezdi. */
  const kod = readFileSync(path.join(KOK, 'services/coding/govde.js'), 'utf8');
  const bas = kod.indexOf('if (!saglik.saglikli) {');
  assert.ok(bas > -1, 'sağlık kapısı bulunamadı');
  const blok = kod.slice(bas, kod.indexOf('continue;', bas));
  assert.match(blok, /\$ = belgeAyristir\(anlik\)\.\$;/,
    'bozulan adım geri alınmıyor; sonraki adımlar da ardışık düşer');
  assert.match(blok, /ATLAMA\.BELGE_BOZULDU/, 'bozulma sebebi kaydedilmiyor');
});
