/**
 * SAYFA SAĞLIĞI NÖBETÇİSİ: "kod değişikliğinden sonra sayfa hâlâ çalışıyor mu".
 *
 * ⚠️⚠️ DÖRT ASIL İDDİA (mutasyonla sınandı, aşağıdaki testlerin her biri en az
 *    bir mutasyonu kırmızıya çeviriyor):
 *    1. "ÖLÇEMEDİK" İLE "SAĞLIKLI" AYRI. JS hatası bilgisi elimizde yoksa sonuç
 *       DEGRADED; sayfanın geri kalanı tertemiz olsa bile SAGLIKLI olmuyor.
 *    2. İÇERİK ERİMESİ SESSİZ GEÇMİYOR. Beklenen etiket sayfada duruyorken
 *       gövde metni eridiyse sonuç BOZULDU.
 *    3. KRİTİK ÖĞE KAYBI YAKALANIYOR ve önceden olmayan öğe "kayıp" sayılmıyor.
 *    4. KADEME AYRIMI GERÇEK. Kademe 0/1 yalnız "etiket yerinde mi" sorar,
 *       kademe 2 tam sağlık ölçümü çalıştırır ve derinlik `risk.js`ten okunur.
 *
 * ⚠️ NEDEN BU KATMAN VAR (aşağıda ölçülüyor): `services/connectors/
 *    liveVerifier.js` yalnız beklenen SEO alanlarını arıyor; başlığı ve
 *    açıklaması yerinde duran ama gövdesi silinmiş bir sayfa oradan "canlıda
 *    doğrulandı" damgası alıyor.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  DURUM, DERINLIK, ESIKLER, ZORUNLU_BOYUTLAR, VARSAYILAN_KRITIK_SECICILER,
  enKotuDurum, govdeMetni, belgeIskeleti, betikOzeti, seciciSayimi,
  beklenenleriCoz, uygulamaOlc, saglikOlc, degisiklikDogrula, degisiklikDogrulaCanli,
} from '../services/coding/sayfaSagligi.js';
import { KADEME, KADEMELER, POLITIKA, TURLER } from '../services/coding/risk.js';
import { yamaUret, YAMA_TURLERI } from '../services/coding/yama.js';
import { readLiveSeo, compareLive } from '../services/connectors/liveVerifier.js';

const KOK = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const KAYNAK = readFileSync(path.join(KOK, 'services/coding/sayfaSagligi.js'), 'utf8');

/* ─────────── ölçüm malzemesi ─────────── */

const PARAGRAF = 'Okami isletmenizi yapay zeka motorlarinda gorunur kiliyor, olcuyor ve raporluyor. ';

/**
 * Deneme sayfası üretir.
 *
 * ⚠️ Tek bir boyutu değiştirip diğerlerini SABİT tutabilmek için parametreli:
 *    "içerik eridi ama betikler yerinde" gibi bir durumu ancak böyle
 *    kurabiliyoruz; yoksa her test aynı anda üç boyutu birden bozardı ve
 *    hangi kapının tuttuğu ölçülemezdi.
 */
function sayfa({
  paragraf = 20,
  nav = true,
  form = true,
  h1 = 1,
  betikler = ['/statik/a.js', '/statik/b.js'],
  veriBloklari = 0,
  kapanis = true,
  headEk = '',
  govdeEk = '',
} = {}) {
  const navHtml = nav ? '<nav>Menu</nav>' : '';
  const h1Html = Array.from({ length: h1 }, (_, i) => `<h1>Baslik ${i + 1}</h1>`).join('');
  const formHtml = form ? '<form><input name="q"></form>' : '';
  const betikHtml = betikler.map((s) => `<script src="${s}"></script>`).join('');
  const veriHtml = Array.from({ length: veriBloklari }, () => '<script type="application/ld+json">{"@type":"Organization"}</script>').join('');
  const metin = PARAGRAF.repeat(paragraf);
  const govde = [
    '<header>Ust</header>',
    navHtml,
    `<main>${h1Html}<p>${metin}</p>${govdeEk}</main>`,
    formHtml,
    '<footer>Alt</footer>',
    betikHtml,
    veriHtml,
  ].join('');
  const kapanisHtml = kapanis ? '</body></html>' : '';
  return `<!doctype html><html lang="tr"><head><title>Deneme</title>${headEk}</head><body>${govde}${kapanisHtml}`;
}

const SAGLAM = sayfa();

/* ─────────── 1. "ÖLÇEMEDİK" İLE "SAĞLIKLI" AYRI ─────────── */

test('⚠️⚠️ JS HATASI BİLGİSİ YOKSA SONUÇ DEGRADED, tertemiz sayfada bile', () => {
  const r = saglikOlc({ oncekiHtml: SAGLAM, sonrakiHtml: SAGLAM });
  assert.equal(r.boyutlar.jsHatalari.durum, 'OLCULEMEDI');
  assert.notEqual(r.durum, DURUM.SAGLIKLI, 'ölçülemeyen boyut sağlıklı sayıldı');
  assert.equal(r.durum, DURUM.DEGRADED);
  assert.ok(r.bulgular.some((b) => b.kod === 'JS_HATASI_OLCULEMEDI'), 'ölçülemeyen boyut raporlanmadı');
  /* ⚠️ Sebep operatöre yazıyla da söyleniyor; "sağlıklı" kelimesi geçmemeli. */
  assert.match(r.ozet, /Sağlıklı diyemiyoruz/);
});

test('⚠️⚠️ BOŞ DİZİ İLE YOKLUK AYRI ŞEY (ölçtük-hata-yok vs bakmadık)', () => {
  const olculdu = saglikOlc({ oncekiHtml: SAGLAM, sonrakiHtml: SAGLAM, jsHatalari: [] });
  assert.equal(olculdu.boyutlar.jsHatalari.durum, DURUM.SAGLIKLI);
  assert.equal(olculdu.durum, DURUM.SAGLIKLI, 'ölçülmüş temiz sayfa sağlıklı sayılmadı');

  const olculmedi = saglikOlc({ oncekiHtml: SAGLAM, sonrakiHtml: SAGLAM, jsHatalari: null });
  assert.notEqual(olculmedi.durum, olculdu.durum, 'ölçülmemiş ile ölçülmüş aynı sonuca düştü');
});

test('JS hatası varsa BOZULDU ve hatanın kendi metni raporda', () => {
  const r = saglikOlc({
    oncekiHtml: SAGLAM,
    sonrakiHtml: SAGLAM,
    jsHatalari: ['ReferenceError: jQuery is not defined'],
  });
  assert.equal(r.durum, DURUM.BOZULDU);
  const b = r.bulgular.find((x) => x.kod === 'JS_HATASI');
  assert.ok(b, 'JS hatası bulgusu yok');
  assert.match(b.mesaj, /jQuery is not defined/, 'sağlayıcının kendi hata metni yutuldu');
});

test('sonraki sayfa elde yoksa BOZULDU değil DEGRADED (sebep doğru söyleniyor)', () => {
  const r = saglikOlc({ oncekiHtml: SAGLAM, sonrakiHtml: '' });
  assert.equal(r.durum, DURUM.DEGRADED);
  assert.ok(r.bulgular.some((b) => b.kod === 'SONRAKI_HTML_ALINAMADI'));
});

test('önceki sayfa elde yoksa karşılaştırma iddiası yok, sonuç DEGRADED', () => {
  const r = saglikOlc({ oncekiHtml: null, sonrakiHtml: SAGLAM, jsHatalari: [] });
  assert.equal(r.durum, DURUM.DEGRADED);
  assert.ok(r.bulgular.some((b) => b.kod === 'ONCEKI_HTML_YOK'));
  assert.equal(r.boyutlar.metinHacmi.oncekiUzunluk, null);
});

test('⚠️ ZORUNLU BOYUTLARIN HEPSİ sonuçta yer alıyor (liste sözleşme)', () => {
  const r = saglikOlc({ oncekiHtml: SAGLAM, sonrakiHtml: SAGLAM, jsHatalari: [] });
  for (const ad of ZORUNLU_BOYUTLAR) {
    assert.ok(r.boyutlar[ad], `zorunlu boyut raporda yok: ${ad}`);
    assert.ok(r.boyutlar[ad].durum, `zorunlu boyutun durumu yok: ${ad}`);
  }
  assert.ok(ZORUNLU_BOYUTLAR.includes('jsHatalari'), 'JS hatası zorunlu boyut listesinden düşmüş');
});

/* ─────────── 2. İÇERİK ERİMESİ ─────────── */

test('⚠️⚠️ ETİKET YERİNDE AMA İÇERİK ERİDİ: sonuç BOZULDU', () => {
  const onceki = sayfa({ paragraf: 20 });
  /* Yalnız gövde metni eriyor: nav, form, h1, footer, betikler, iskelet AYNI. */
  const sonraki = sayfa({ paragraf: 2 });

  const r = saglikOlc({ oncekiHtml: onceki, sonrakiHtml: sonraki, jsHatalari: [] });
  assert.equal(r.boyutlar.kritikOgeler.durum, DURUM.SAGLIKLI, 'öğeler bozulmuş, test yalnız erimeyi ölçmüyor');
  assert.equal(r.boyutlar.betikler.durum, DURUM.SAGLIKLI, 'betikler bozulmuş, test yalnız erimeyi ölçmüyor');
  assert.equal(r.boyutlar.belgeYapisi.durum, DURUM.SAGLIKLI, 'iskelet bozulmuş, test yalnız erimeyi ölçmüyor');
  assert.equal(r.boyutlar.metinHacmi.durum, DURUM.BOZULDU, 'içerik erimesi kapısı tutmadı');
  assert.equal(r.durum, DURUM.BOZULDU, 'içerik eridi ama sonuç BOZULDU değil');
  assert.ok(r.bulgular.some((b) => b.kod === 'ICERIK_ERIMESI'));
});

test('⚠️⚠️ "beklenen etiket sayfada" içerik erimesini ÖRTMÜYOR (uçtan uca)', () => {
  const onceki = sayfa({ paragraf: 20 });
  const sonraki = sayfa({ paragraf: 2, headEk: '<link rel="canonical" href="https://ornek.com/">' });

  const r = degisiklikDogrula({
    degisiklik: { tur: TURLER.SCRIPT_DEFER.kod, beklenen: 'rel="canonical"' },
    oncekiHtml: onceki,
    sonrakiHtml: sonraki,
    jsHatalari: [],
  });
  assert.equal(r.uygulama.durum, DURUM.SAGLIKLI, 'etiket ölçümü zaten kırmızı, test erimeyi ölçmüyor');
  assert.equal(r.durum, DURUM.BOZULDU, 'etiket yerinde diye eriyen içerik geçti');
  assert.ok(r.bulgular.some((b) => b.kod === 'ICERIK_ERIMESI'));
});

test('uyarı bandındaki düşüş ne sağlıklı ne bozuk: DEGRADED', () => {
  /* ~%7 düşüş: erime eşiğinin (%10) altında, uyarı eşiğinin (%5) üstünde. */
  const onceki = sayfa({ paragraf: 100 });
  const sonraki = sayfa({ paragraf: 93 });
  const r = saglikOlc({ oncekiHtml: onceki, sonrakiHtml: sonraki, jsHatalari: [] });
  const oran = r.boyutlar.metinHacmi.dususOrani;
  assert.ok(oran >= ESIKLER.METIN_UYARI_ORANI && oran < ESIKLER.METIN_ERIME_ORANI, `oran bantta değil: ${oran}`);
  assert.equal(r.durum, DURUM.DEGRADED);
  assert.ok(r.bulgular.some((b) => b.kod === 'ICERIK_AZALMASI_SUPHELI'));
});

test('⚠️ KISA SAYFADA oran aşılsa da mutlak düşüş küçükse SAGLIKLI DENMİYOR (DEGRADED)', () => {
  const onceki = '<html><head></head><body><main><p>Kisa bir sayfa metni ve tarih 12.09.2026</p></main></body></html>';
  const sonraki = '<html><head></head><body><main><p>Kisa bir sayfa metni</p></main></body></html>';
  const r = saglikOlc({ oncekiHtml: onceki, sonrakiHtml: sonraki, jsHatalari: [] });
  assert.ok(r.boyutlar.metinHacmi.dususOrani >= ESIKLER.METIN_ERIME_ORANI, 'oran eşiği aşmıyor, test yanlış kuruldu');
  assert.ok(r.boyutlar.metinHacmi.dusus < ESIKLER.METIN_ASGARI_DUSUS, 'mutlak düşüş taban üstünde, test yanlış kuruldu');
  assert.equal(r.durum, DURUM.DEGRADED, 'ayırt edilemeyen düşüş sessiz geçti');
  assert.ok(r.bulgular.some((b) => b.kod === 'ICERIK_DUSUSU_AYIRT_EDILEMEDI'));
});

test('metin ARTIŞI ceza değil (alt metin, aria etiketi eklemek büyütür)', () => {
  const onceki = sayfa({ paragraf: 20 });
  const sonraki = sayfa({ paragraf: 20, govdeEk: '<p>Ek aciklama metni buraya geldi.</p>' });
  const r = saglikOlc({ oncekiHtml: onceki, sonrakiHtml: sonraki, jsHatalari: [] });
  assert.equal(r.durum, DURUM.SAGLIKLI, 'metin büyüyünce alarm verdi');
  assert.ok(r.boyutlar.metinHacmi.dusus < 0);
});

test('⚠️ betik ve stil GÖVDESİ metin sayılmıyor', () => {
  const uzunBetik = `<script>${'var x=1;'.repeat(400)}</script>`;
  const metin = govdeMetni(`<html><body><p>Kisa</p>${uzunBetik}<style>${'a{color:red}'.repeat(50)}</style></body></html>`);
  assert.equal(metin, 'Kisa', `betik/stil metni gövde metnine karıştı: ${metin.slice(0, 60)}`);
});

/* ─────────── 3. KRİTİK ÖĞELER ─────────── */

test('⚠️⚠️ KRİTİK ÖĞE KAYBI BOZULDU (metin ve betikler yerindeyken bile)', () => {
  const onceki = sayfa({ paragraf: 40, nav: true });
  const sonraki = sayfa({ paragraf: 40, nav: false });

  const r = saglikOlc({ oncekiHtml: onceki, sonrakiHtml: sonraki, jsHatalari: [] });
  assert.equal(r.boyutlar.metinHacmi.durum, DURUM.SAGLIKLI, 'metin ölçümü de kırmızı, test yalnız öğe kaybını ölçmüyor');
  assert.equal(r.boyutlar.betikler.durum, DURUM.SAGLIKLI, 'betik ölçümü de kırmızı, test yalnız öğe kaybını ölçmüyor');
  assert.equal(r.boyutlar.kritikOgeler.durum, DURUM.BOZULDU, 'kritik öğe kapısı tutmadı');
  assert.equal(r.durum, DURUM.BOZULDU);
  const b = r.bulgular.find((x) => x.kod === 'KRITIK_OGE_KAYBI');
  assert.ok(b, 'kritik öğe kaybı bulgusu yok');
  assert.match(b.mesaj, /nav/, 'hangi öğenin kaybolduğu söylenmiyor');
});

test('⚠️ ÖNCEDEN OLMAYAN ÖĞE "kayıp" sayılmıyor (formsuz sayfada form aranmıyor)', () => {
  const onceki = sayfa({ form: false });
  const sonraki = sayfa({ form: false });
  const r = saglikOlc({ oncekiHtml: onceki, sonrakiHtml: sonraki, jsHatalari: [] });
  assert.equal(r.durum, DURUM.SAGLIKLI, 'hiç var olmayan öğe için sahte alarm üretildi');
  assert.equal(r.boyutlar.kritikOgeler.kayip.length, 0);
});

test('kritik öğe AZALMASI sessiz geçmiyor ama BOZULDU da değil (kademe 1 başlık düzeltmesi meşru)', () => {
  const onceki = sayfa({ h1: 3 });
  const sonraki = sayfa({ h1: 1 });
  const r = saglikOlc({ oncekiHtml: onceki, sonrakiHtml: sonraki, jsHatalari: [] });
  assert.equal(r.durum, DURUM.DEGRADED);
  assert.ok(r.bulgular.some((b) => b.kod === 'KRITIK_OGE_AZALDI'));
  assert.equal(r.boyutlar.kritikOgeler.azalan[0].secici, 'h1');
});

test('kritik seçiciler DIŞARIDAN verilebiliyor', () => {
  const onceki = sayfa({ govdeEk: '<div id="sepet">Sepet</div>' });
  const sonraki = sayfa({ govdeEk: '' });
  const varsayilan = saglikOlc({ oncekiHtml: onceki, sonrakiHtml: sonraki, jsHatalari: [] });
  assert.equal(varsayilan.durum, DURUM.SAGLIKLI, 'varsayılan listede #sepet olmamalı');

  const ozel = saglikOlc({ oncekiHtml: onceki, sonrakiHtml: sonraki, kritikSeciciler: ['#sepet'], jsHatalari: [] });
  assert.equal(ozel.durum, DURUM.BOZULDU, 'dışarıdan verilen seçici uygulanmadı');
  assert.equal(ozel.boyutlar.kritikOgeler.seciciler[0], '#sepet');
  assert.ok(!ozel.boyutlar.kritikOgeler.seciciler.includes('nav'), 'dışarıdan liste verildiğinde varsayılana da bakılmış');
});

test('⚠️ BOŞ SEÇİCİ LİSTESİ kapıyı kapatmıyor (varsayılana düşüyor)', () => {
  const onceki = sayfa({ nav: true });
  const sonraki = sayfa({ nav: false });
  const r = saglikOlc({ oncekiHtml: onceki, sonrakiHtml: sonraki, kritikSeciciler: [], jsHatalari: [] });
  assert.equal(r.durum, DURUM.BOZULDU, 'boş liste vererek kritik öğe kapısı kapatılabildi');
  assert.deepEqual(r.boyutlar.kritikOgeler.seciciler, [...VARSAYILAN_KRITIK_SECICILER]);
});

test('⚠️ OKUNAMAYAN SEÇİCİ 0 sayılmıyor, "ölçemedik" sayılıyor', () => {
  const r = saglikOlc({
    oncekiHtml: SAGLAM, sonrakiHtml: SAGLAM,
    kritikSeciciler: ['nav', ':::gecersiz('], jsHatalari: [],
  });
  assert.equal(r.durum, DURUM.DEGRADED, 'okunamayan seçici sessizce sağlıklı sayıldı');
  assert.ok(r.bulgular.some((b) => b.kod === 'SECICI_OKUNAMADI'));
  assert.equal(seciciSayimi(SAGLAM, [':::gecersiz('])[':::gecersiz('], null);
});

test('varsayılan seçici listesi dinamik öğeleri (img, a) BİLEREK içermiyor', () => {
  assert.ok(!VARSAYILAN_KRITIK_SECICILER.includes('img'), 'geç yükleme kütüphaneleri img sayısını oynatır');
  assert.ok(!VARSAYILAN_KRITIK_SECICILER.some((s) => s.startsWith('a[')), 'dinamik menüler bağlantı sayısını oynatır');
  for (const s of ['nav', 'main', 'h1', 'footer', 'form']) {
    assert.ok(VARSAYILAN_KRITIK_SECICILER.includes(s), `yapısal öğe listeden düşmüş: ${s}`);
  }
});

/* ─────────── 4. BELGE YAPISI ─────────── */

test('⚠️⚠️ KIRPILMIŞ BELGE yakalanıyor (ayrıştırıcı bunu göremez, ham dize ölçülüyor)', () => {
  const onceki = sayfa({ kapanis: true });
  const sonraki = sayfa({ kapanis: false });
  const r = saglikOlc({ oncekiHtml: onceki, sonrakiHtml: sonraki, jsHatalari: [] });
  assert.equal(r.boyutlar.belgeYapisi.durum, DURUM.BOZULDU);
  assert.equal(r.durum, DURUM.BOZULDU);
  assert.deepEqual(r.boyutlar.belgeYapisi.kayip, ['/body', '/html']);
});

test('⚠️ ÖLÇÜM: cheerio eksik iskeleti sessizce tamamlıyor, o yüzden ham dize okunuyor', async () => {
  const cheerio = await import('cheerio');
  const parca = '<div>merhaba</div>';
  const $ = cheerio.load(parca);
  assert.equal($('body').length, 1, 'cheerio davranışı değişmiş, bu ölçüm yenilenmeli');
  assert.match($.html(), /<html>/, 'cheerio davranışı değişmiş, bu ölçüm yenilenmeli');
  /* Ham dize okuması aynı parçada iskeleti YOK diyor; ölçüm bu yüzden orada. */
  assert.equal(belgeIskeleti(parca).body, false, 'iskelet ölçümü ayrıştırıcıya kaymış');
});

test('iskelet parçası ZATEN yoksa kayıp sayılmıyor (HTML5 head/body yazılmadan da geçerli)', () => {
  const onceki = '<div><p>Bir parca icerik burada duruyor ve yeterince uzun.</p></div>';
  const sonraki = '<div><p>Bir parca icerik burada duruyor ve yeterince uzun.</p></div>';
  const r = saglikOlc({ oncekiHtml: onceki, sonrakiHtml: sonraki, jsHatalari: [] });
  assert.equal(r.boyutlar.belgeYapisi.kayip.length, 0);
  assert.equal(r.durum, DURUM.SAGLIKLI);
});

test('body kaybolursa BOZULDU', () => {
  const sonraki = SAGLAM.replace('<body>', '').replace('</body>', '');
  const r = saglikOlc({ oncekiHtml: SAGLAM, sonrakiHtml: sonraki, jsHatalari: [] });
  assert.ok(r.boyutlar.belgeYapisi.kayip.includes('body'));
  assert.equal(r.durum, DURUM.BOZULDU);
});

/* ─────────── 5. BETİKLER ─────────── */

test('çalışan betik düşerse BOZULDU', () => {
  const onceki = sayfa({ betikler: ['/statik/a.js', '/statik/b.js'] });
  const sonraki = sayfa({ betikler: ['/statik/a.js'] });
  const r = saglikOlc({ oncekiHtml: onceki, sonrakiHtml: sonraki, jsHatalari: [] });
  assert.equal(r.durum, DURUM.BOZULDU);
  assert.ok(r.bulgular.some((b) => b.kod === 'BETIK_KAYBI'));
});

test('⚠️⚠️ BETİK TAKASI sayı ölçümünden kaçıyor, kaynak adresi ölçümü yakalıyor', () => {
  const onceki = sayfa({ betikler: ['/statik/a.js', '/statik/b.js'] });
  const sonraki = sayfa({ betikler: ['/statik/a.js', '/statik/baska.js'] });
  assert.equal(betikOzeti(onceki).calisan, betikOzeti(sonraki).calisan, 'sayılar farklı, test takası ölçmüyor');

  const r = saglikOlc({ oncekiHtml: onceki, sonrakiHtml: sonraki, jsHatalari: [] });
  assert.equal(r.durum, DURUM.BOZULDU, 'betik takası fark edilmedi');
  assert.deepEqual(r.boyutlar.betikler.kayipKaynaklar, ['/statik/b.js']);
});

test('⚠️ JSON-LD eklemek "betik arttı" alarmı üretmiyor (veri bloğu kod değil)', () => {
  const onceki = sayfa({ veriBloklari: 0 });
  const sonraki = sayfa({ veriBloklari: 2 });
  const r = saglikOlc({ oncekiHtml: onceki, sonrakiHtml: sonraki, jsHatalari: [] });
  assert.equal(r.durum, DURUM.SAGLIKLI, 'JSON-LD eklemek sahte alarm üretti');
  assert.equal(betikOzeti(sonraki).veri, 2);
  assert.equal(betikOzeti(sonraki).calisan, betikOzeti(onceki).calisan);
});

test('çalışan betik ARTIŞI şüphe olarak raporlanıyor (başkası da sayfaya yazıyor olabilir)', () => {
  const onceki = sayfa({ betikler: ['/statik/a.js'] });
  const sonraki = sayfa({ betikler: ['/statik/a.js', '/statik/yeni.js'] });
  const r = saglikOlc({ oncekiHtml: onceki, sonrakiHtml: sonraki, jsHatalari: [] });
  assert.equal(r.durum, DURUM.DEGRADED);
  assert.ok(r.bulgular.some((b) => b.kod === 'BETIK_ARTISI'));
});

/* ─────────── 6. KADEME AYRIMI ─────────── */

test('⚠️⚠️ DERİNLİK risk.js POLİTİKASINDAN OKUNUYOR (ikinci tablo yok)', () => {
  for (const k of KADEMELER) {
    const r = degisiklikDogrula({
      degisiklik: { beklenen: 'rel="canonical"' },
      oncekiHtml: SAGLAM,
      sonrakiHtml: sayfa({ headEk: '<link rel="canonical" href="https://ornek.com/">' }),
      kademe: k,
      jsHatalari: [],
    });
    assert.equal(r.derinlik, POLITIKA[k].canliDogrulama, `kademe ${k} derinliği politikadan sapmış`);
  }
  /* Sözleşme: yalnız kademe 2 sayfa sağlığı soruyor. */
  assert.equal(POLITIKA[KADEME.YURUTME].canliDogrulama, 'SAYFA_CALISIYOR');
  assert.equal(POLITIKA[KADEME.EKLEYEN].canliDogrulama, 'ETIKET_YERINDE');
});

test('⚠️⚠️ AYNI BOZUK SAYFA ÇİFTİ: kademe 0 GEÇİYOR, kademe 2 BOZULDU diyor', () => {
  /* Aynı girdi, tek fark kademe. Kademe ayrımı silinirse iki taraftan biri kırılır. */
  const onceki = sayfa({ paragraf: 40, nav: true });
  const sonraki = sayfa({ paragraf: 40, nav: false, headEk: '<link rel="canonical" href="https://ornek.com/">' });
  const ortak = {
    degisiklik: { beklenen: 'rel="canonical"' },
    oncekiHtml: onceki,
    sonrakiHtml: sonraki,
  };

  const sig = degisiklikDogrula({ ...ortak, kademe: KADEME.EKLEYEN });
  assert.equal(sig.derinlik, DERINLIK.ETIKET_YERINDE);
  assert.equal(sig.saglik, null, 'kademe 0 sayfa sağlığı ölçümünü çalıştırdı');
  assert.equal(sig.durum, DURUM.SAGLIKLI, 'kademe 0 kıramayan bir değişiklikte takıldı');

  const derin = degisiklikDogrula({ ...ortak, kademe: KADEME.YURUTME, jsHatalari: [] });
  assert.equal(derin.derinlik, DERINLIK.SAYFA_CALISIYOR);
  assert.ok(derin.saglik, 'kademe 2 sayfa sağlığı ölçümünü çalıştırmadı');
  assert.equal(derin.durum, DURUM.BOZULDU, 'kademe 2 bozulmayı kaçırdı');
  assert.notEqual(sig.durum, derin.durum, 'kademe ayrımı sonucu değiştirmiyor');
});

test('⚠️ KADEME 0/1 JS hatası ölçülmediği için DEGRADED olmuyor (sözleşme: kıramaz)', () => {
  const sonraki = sayfa({ headEk: '<link rel="canonical" href="https://ornek.com/">' });
  for (const k of [KADEME.EKLEYEN, KADEME.OGE]) {
    const r = degisiklikDogrula({
      degisiklik: { beklenen: 'rel="canonical"' },
      oncekiHtml: SAGLAM,
      sonrakiHtml: sonraki,
      kademe: k,
    });
    assert.equal(r.durum, DURUM.SAGLIKLI, `kademe ${k} gereksiz yere DEGRADED`);
  }
});

test('⚠️⚠️ BİLİNMEYEN KADEME EN DERİN ÖLÇÜME DÜŞÜYOR, en sığa değil', () => {
  const sonraki = sayfa({ headEk: '<link rel="canonical" href="https://ornek.com/">' });
  for (const kademe of [null, undefined, '', 'iki', -1, 9, false, {}]) {
    /* ⚠️⚠️ HER BOYUT ÖLÇÜLMÜŞ VE TEMİZ (jsHatalari verildi, sayfa sağlam).
       MUTASYON BUNU DÜZELTTİ: `jsHatalari` verilmeyen ilk yazımda sonuç zaten
       DEGRADED çıkıyordu (JS boyutu ölçülemediği için) ve "bilinmeyen kademe
       sağlıklı sayılmasın" iddiası ASLA sınanmıyordu; doğru sonuç, yanlış
       sebep. Genel durumu bulgulardan koparan bir mutasyon buradan sessizce
       geçmişti. */
    const r = degisiklikDogrula({
      degisiklik: { beklenen: 'rel="canonical"' },
      oncekiHtml: SAGLAM,
      sonrakiHtml: sonraki,
      kademe,
      jsHatalari: [],
    });
    assert.equal(r.derinlik, DERINLIK.SAYFA_CALISIYOR, `kademe ${String(kademe)} sığ doğrulamaya düştü`);
    assert.equal(r.kademe, null);
    assert.equal(r.saglik.durum, DURUM.SAGLIKLI, 'sayfa ölçümü kırmızı, test kademe bilinmezliğini ölçmüyor');
    assert.equal(r.uygulama.durum, DURUM.SAGLIKLI, 'uygulama ölçümü kırmızı, test kademe bilinmezliğini ölçmüyor');
    assert.notEqual(r.durum, DURUM.SAGLIKLI, `kademe ${String(kademe)} bilinmezken sağlıklı damgası aldı`);
    assert.equal(r.durum, DURUM.DEGRADED);
    assert.ok(r.bulgular.some((b) => b.kod === 'BILINMEYEN_KADEME'));
  }

  /* ⚠️ Tersi de doğrulanıyor: kademe BİLİNİYORSA aynı girdi SAGLIKLI çıkıyor,
     yani yukarıdaki DEGRADED'ın sebebi gerçekten kademe bilinmezliği. */
  const bilinen = degisiklikDogrula({
    degisiklik: { beklenen: 'rel="canonical"' },
    oncekiHtml: SAGLAM,
    sonrakiHtml: sonraki,
    kademe: KADEME.YURUTME,
    jsHatalari: [],
  });
  assert.equal(bilinen.durum, DURUM.SAGLIKLI);
});

test('⚠️ POLITIKA prototip anahtarıyla kandırılamıyor', () => {
  const r = degisiklikDogrula({
    degisiklik: { beklenen: 'rel="canonical"' },
    oncekiHtml: SAGLAM,
    sonrakiHtml: sayfa({ headEk: '<link rel="canonical" href="https://ornek.com/">' }),
    kademe: 'toString',
  });
  assert.equal(r.derinlik, DERINLIK.SAYFA_CALISIYOR);
  assert.equal(r.kademe, null);
});

test('kademe verilmezse değişiklik TÜRÜNDEN türetiliyor', () => {
  const sonraki = sayfa({ headEk: '<link rel="canonical" href="https://ornek.com/">' });
  const ekleyen = degisiklikDogrula({
    degisiklik: { tur: 'PRECONNECT', beklenen: 'rel="canonical"' },
    oncekiHtml: SAGLAM, sonrakiHtml: sonraki,
  });
  assert.equal(ekleyen.kademe, KADEME.EKLEYEN);
  assert.equal(ekleyen.derinlik, DERINLIK.ETIKET_YERINDE);

  const yurutme = degisiklikDogrula({
    degisiklik: { tur: 'SCRIPT_DEFER', beklenen: 'rel="canonical"' },
    oncekiHtml: SAGLAM, sonrakiHtml: sonraki, jsHatalari: [],
  });
  assert.equal(yurutme.kademe, KADEME.YURUTME);
  assert.equal(yurutme.derinlik, DERINLIK.SAYFA_CALISIYOR);
});

test('⚠️ BİLİNMEYEN TÜR FIRLATMIYOR (kuyruk işi yeniden denenmesin)', () => {
  let sonuc;
  assert.doesNotThrow(() => {
    sonuc = degisiklikDogrula({
      degisiklik: { tur: 'OLMAYAN_TUR', beklenen: 'rel="canonical"' },
      oncekiHtml: SAGLAM,
      sonrakiHtml: sayfa({ headEk: '<link rel="canonical" href="https://ornek.com/">' }),
    });
  });
  assert.equal(sonuc.derinlik, DERINLIK.SAYFA_CALISIYOR);
  assert.notEqual(sonuc.durum, DURUM.SAGLIKLI);
});

/* ─────────── 7. DEĞİŞİKLİK UYGULANDI MI ─────────── */

test('beklenen içerik sayfada yoksa BOZULDU', () => {
  const r = uygulamaOlc({
    degisiklik: { beklenen: 'rel="canonical"' },
    oncekiHtml: SAGLAM,
    sonrakiHtml: SAGLAM,
  });
  assert.equal(r.durum, DURUM.BOZULDU);
  assert.equal(r.uygulandi, false);
  assert.ok(r.sayfaAyni, 'sayfa aynı olduğu görülmedi');
  assert.ok(r.bulgular.some((b) => b.kod === 'DEGISIKLIK_UYGULANMAMIS'));
});

test('⚠️⚠️ VARLIK YETMEZ: içerik öncesinde de vardıysa "uygulandı" denmiyor', () => {
  const zatenVar = sayfa({ headEk: '<link rel="canonical" href="https://ornek.com/">' });
  const r = uygulamaOlc({
    degisiklik: { beklenen: 'rel="canonical"' },
    oncekiHtml: zatenVar,
    sonrakiHtml: zatenVar,
  });
  assert.notEqual(r.durum, DURUM.SAGLIKLI, 'zaten orada olan içerik "biz yazdık" sayıldı');
  assert.equal(r.durum, DURUM.DEGRADED);
  assert.ok(r.bulgular.some((b) => b.kod === 'UYGULAMA_AYIRT_EDILEMEDI'));
});

test('artış varsa uygulandı sayılıyor', () => {
  const r = uygulamaOlc({
    degisiklik: { beklenen: 'rel="canonical"' },
    oncekiHtml: SAGLAM,
    sonrakiHtml: sayfa({ headEk: '<link rel="canonical" href="https://ornek.com/">' }),
  });
  assert.equal(r.durum, DURUM.SAGLIKLI);
  assert.equal(r.uygulandi, true);
  assert.equal(r.olcumler[0].onceki, 0);
  assert.equal(r.olcumler[0].sonraki, 1);
});

test('beklenti bildirilmezse "uygulandı" denmiyor (DEGRADED)', () => {
  const r = uygulamaOlc({ degisiklik: {}, oncekiHtml: SAGLAM, sonrakiHtml: SAGLAM });
  assert.equal(r.durum, DURUM.DEGRADED);
  assert.equal(r.uygulandi, null);
  assert.ok(r.bulgular.some((b) => b.kod === 'BEKLENTI_YOK'));
});

test('önceki sayfa yoksa varlık tek başına yeterli sayılmıyor', () => {
  const r = uygulamaOlc({
    degisiklik: { beklenen: 'rel="canonical"' },
    oncekiHtml: null,
    sonrakiHtml: sayfa({ headEk: '<link rel="canonical" href="https://ornek.com/">' }),
  });
  assert.equal(r.durum, DURUM.DEGRADED);
  assert.ok(r.bulgular.some((b) => b.kod === 'ONCEKI_HTML_YOK'));
});

test('yama çıktısındaki diff beklentiye çevriliyor (yama.js ile uçtan uca)', () => {
  const kaynak = '<!doctype html>\n<html>\n<head>\n<title>Deneme</title>\n</head>\n<body>\n<p>Icerik burada duruyor ve yeterince uzun bir metin.</p>\n</body>\n</html>';
  const y = yamaUret({ tur: YAMA_TURLERI.CANONICAL, yol: 'index.html', kaynak, deger: 'https://ornek.com/a' });
  assert.equal(y.uygulandi, true);

  const beklenenler = beklenenleriCoz({ diff: y.diff });
  /* ⚠️ ŞEKİL DEĞİŞTİ (09-06): dönüş artık GRUP listesi. Dış dizi "hepsi
     bulunmalı", iç dizi "herhangi biri bulunmalı" demek. Sebep: aynı yazım
     kanala göre farklı biçimde görünüyor (eklenti ham metni basıyor, Worker
     ve cheerio yeniden serileştiriyor) ve tek biçim seçmek, diğer kanalda
     doğru uygulanmış bir değişikliği "uygulanmamış" saymak demekti. */
  assert.ok(beklenenler.every((g) => Array.isArray(g)), 'dönüş grup listesi değil');
  assert.ok(beklenenler.some((g) => g.some((b) => b.includes('canonical'))),
    `diffden beklenti çıkmadı: ${JSON.stringify(beklenenler)}`);

  const r = degisiklikDogrula({
    degisiklik: { diff: y.diff },
    oncekiHtml: y.oncesi,
    sonrakiHtml: y.sonrasi,
    kademe: KADEME.EKLEYEN,
  });
  assert.equal(r.durum, DURUM.SAGLIKLI, `yama uçtan uca doğrulanamadı: ${r.ozet}`);
});

test('diffden türeyen beklenti BOŞLUK farkına takılmıyor (kanal yeniden biçimlendirebilir)', () => {
  const beklenenler = beklenenleriCoz({ diff: '--- a/x.html\n+++ b/x.html\n+  <link rel="canonical" href="https://ornek.com/">' });
  const sonraki = '<html><head>\n\t<link   rel="canonical"\n\t\thref="https://ornek.com/">\n</head><body>x</body></html>';
  assert.equal(beklenenler.length, 1, 'tek grup bekleniyordu');
  assert.equal(beklenenler[0].length, 1, 'diff satırı tek seçenek üretmeli');
  /* Kanal satırı yeniden girintileyip satır sonu eklerse bile eşleşmeli; sekme
     ve satır sonu farkı içerik farkı değil. */
  const r = uygulamaOlc({ degisiklik: { beklenen: beklenenler }, oncekiHtml: '<html><head></head><body>x</body></html>', sonrakiHtml: sonraki });
  assert.equal(r.durum, DURUM.SAGLIKLI, `boşluk farkı yüzünden uygulanmamış sanıldı: ${JSON.stringify(r.olcumler)}`);
});

test('çok kısa diff satırları beklentiye çevrilmiyor', () => {
  assert.deepEqual(beklenenleriCoz({ diff: '+++ b/x.html\n+}\n+  <p>' }), []);
});

/* ─────────── 8. ENJEKTE EDİLEBİLİR GETİRİCİ ─────────── */

test('⚠️⚠️ GETİRİCİ VERİLMEZSE AĞ DENENMİYOR, sonuç DEGRADED', async () => {
  const r = await degisiklikDogrulaCanli({ url: 'https://ornek.com/', degisiklik: { beklenen: 'x' } });
  assert.equal(r.durum, DURUM.DEGRADED);
  assert.ok(r.bulgular.some((b) => b.kod === 'GETIRICI_YOK'));
});

test('⚠️⚠️ SAĞLAYICI HATASI YUTULMUYOR: kendi kodu ve mesajı sonuçta', async () => {
  const hata = new Error('connect ECONNREFUSED 10.0.0.5:443');
  hata.code = 'ECONNREFUSED';
  const r = await degisiklikDogrulaCanli({
    url: 'https://ornek.com/',
    getirici: async () => { throw hata; },
    degisiklik: { beklenen: 'x' },
  });
  assert.equal(r.durum, DURUM.DEGRADED);
  assert.equal(r.saglayiciHatasi.kod, 'ECONNREFUSED');
  assert.match(r.saglayiciHatasi.mesaj, /ECONNREFUSED 10\.0\.0\.5/);
  assert.match(r.ozet, /ECONNREFUSED/);
});

test('getiriciye adres olduğu gibi veriliyor, dizeyi de nesneyi de kabul ediyor', async () => {
  const gorulen = [];
  const sonrakiHtml = sayfa({ headEk: '<link rel="canonical" href="https://ornek.com/">' });

  const dizeIle = await degisiklikDogrulaCanli({
    url: 'https://ornek.com/sayfa',
    getirici: async (u) => { gorulen.push(u); return sonrakiHtml; },
    degisiklik: { beklenen: 'rel="canonical"' },
    oncekiHtml: SAGLAM,
    kademe: KADEME.EKLEYEN,
  });
  assert.deepEqual(gorulen, ['https://ornek.com/sayfa']);
  assert.equal(dizeIle.durum, DURUM.SAGLIKLI);

  const nesneIle = await degisiklikDogrulaCanli({
    url: 'https://ornek.com/sayfa',
    getirici: async () => ({ html: sonrakiHtml, status: 200, jsHatalari: [] }),
    degisiklik: { beklenen: 'rel="canonical"' },
    oncekiHtml: SAGLAM,
    kademe: KADEME.YURUTME,
  });
  assert.equal(nesneIle.durum, DURUM.SAGLIKLI);
});

test('⚠️⚠️ BUGÜNKÜ RENDER ŞEKLİ ({html,status,finalUrl}) kademe 2 için YETMİYOR', async () => {
  const sonrakiHtml = sayfa({ headEk: '<link rel="canonical" href="https://ornek.com/">' });
  const r = await degisiklikDogrulaCanli({
    url: 'https://ornek.com/',
    /* Render servisinin bugün döndürdüğü şeklin birebir aynısı. */
    getirici: async () => ({ html: sonrakiHtml, status: 200, finalUrl: 'https://ornek.com/' }),
    degisiklik: { beklenen: 'rel="canonical"' },
    oncekiHtml: SAGLAM,
    kademe: KADEME.YURUTME,
  });
  assert.equal(r.saglik.boyutlar.jsHatalari.durum, 'OLCULEMEDI');
  assert.equal(r.durum, DURUM.DEGRADED, 'JS hatasına bakmadan sağlıklı denildi');
});

test('⚠️⚠️ 5xx "ÖLÇEMEDİK" DEMEK, "BOZULDU" DEMEK DEĞİL (sağlam sayfa geri alınmasın)', async () => {
  const r = await degisiklikDogrulaCanli({
    url: 'https://ornek.com/',
    getirici: async () => ({ html: SAGLAM, status: 500, jsHatalari: [] }),
    degisiklik: { beklenen: 'Deneme' },
    oncekiHtml: SAGLAM,
    kademe: KADEME.YURUTME,
  });
  assert.notEqual(r.durum, DURUM.SAGLIKLI, 'hata kodu sessiz geçti');
  assert.notEqual(r.durum, DURUM.BOZULDU, 'ölçemediğimiz sayfa "bozuldu" damgası aldı, geri alma tetiklenebilirdi');
  assert.equal(r.durum, DURUM.DEGRADED);
  assert.ok(r.bulgular.some((b) => b.kod === 'SAYFA_DURUM_KODU_HATALI'));
});

test('⚠️ HATA KODU sağlık ölçümünün KENDİ durumunu da kötüleştiriyor (boyutsuz sinyal)', () => {
  /* ⚠️⚠️ MUTASYON BU TESTİ YAZDIRDI: durum kodu hiçbir boyuta bağlı değil,
     yalnız bulgu listesinde duruyor. `saglikOlc` genel durumunu bulgulardan
     koparan bir mutasyon, üst katman bulguları yeniden topladığı için
     uçtan uca testlerden SESSİZCE geçiyordu. */
  const temiz = saglikOlc({ oncekiHtml: SAGLAM, sonrakiHtml: SAGLAM, jsHatalari: [] });
  assert.equal(temiz.durum, DURUM.SAGLIKLI, 'taban senaryo zaten kırmızı, test sinyali ölçmüyor');

  const hatali = saglikOlc({ oncekiHtml: SAGLAM, sonrakiHtml: SAGLAM, jsHatalari: [], sonrakiDurumKodu: 503 });
  for (const ad of ZORUNLU_BOYUTLAR) {
    assert.equal(hatali.boyutlar[ad].durum, DURUM.SAGLIKLI, `${ad} boyutu bozulmuş, test boyutsuz sinyali ölçmüyor`);
  }
  assert.equal(hatali.durum, DURUM.DEGRADED, 'boyuta bağlı olmayan sinyal genel duruma yansımadı');
  assert.ok(hatali.bulgular.some((b) => b.kod === 'SAYFA_DURUM_KODU_HATALI'));

  /* 2xx ceza değil. */
  const iyiKod = saglikOlc({ oncekiHtml: SAGLAM, sonrakiHtml: SAGLAM, jsHatalari: [], sonrakiDurumKodu: 200 });
  assert.equal(iyiKod.durum, DURUM.SAGLIKLI);
});

test('⚠️ hata kodu, gerçek bozulmayı ÖRTMÜYOR (belge ölçümü kendi başına BOZULDU der)', async () => {
  const r = await degisiklikDogrulaCanli({
    url: 'https://ornek.com/',
    getirici: async () => ({ html: sayfa({ paragraf: 2 }), status: 503, jsHatalari: [] }),
    degisiklik: { beklenen: 'Deneme' },
    oncekiHtml: sayfa({ paragraf: 40 }),
    kademe: KADEME.YURUTME,
  });
  assert.equal(r.durum, DURUM.BOZULDU, 'ölçülmüş içerik erimesi hata koduna kurban gitti');
  assert.ok(r.bulgular.some((b) => b.kod === 'ICERIK_ERIMESI'));
});

/* ─────────── 9. YAPISAL NÖBETÇİLER ─────────── */

test('⚠️⚠️ BU DOSYADA AĞ ÇAĞRISI YOK (SSRF yüzeyi açılmadı)', () => {
  const kodsuz = KAYNAK.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
  for (const yasak of ['axios', 'node:http', "'http'", "'https'", 'undici', 'got(', 'XMLHttpRequest', 'safeGet']) {
    assert.ok(!kodsuz.includes(yasak), `sayfa sağlığı katmanı ağ yolu açmış: ${yasak}`);
  }
  /* İstek gönderen tek şey ENJEKTE edilen işlev olmalı. */
  assert.match(KAYNAK, /getirici/, 'enjekte edilebilir getirici kaybolmuş');
});

test('⚠️ EŞİKLER KODA GÖMÜLÜ VE GEREKÇELİ (her eşiğin "NEDEN"i yazılı)', () => {
  const blok = KAYNAK.slice(KAYNAK.indexOf('export const ESIKLER'));
  const govde = blok.slice(0, blok.indexOf('});') + 3);
  const anahtarlar = ['METIN_ERIME_ORANI', 'METIN_UYARI_ORANI', 'METIN_ASGARI_DUSUS'];
  let imlec = 0;
  for (const ad of anahtarlar) {
    const yeri = govde.indexOf(`${ad}:`);
    assert.ok(yeri > 0, `eşik yok: ${ad}`);
    const oncesi = govde.slice(imlec, yeri);
    assert.match(oncesi, /NEDEN/, `eşiğin gerekçesi yazılmamış: ${ad}`);
    imlec = yeri;
  }
  /* Eşikler anlamlı aralıkta olmalı: 0 her şeyi bozuk, 1 hiçbir şeyi. */
  assert.ok(ESIKLER.METIN_ERIME_ORANI > 0 && ESIKLER.METIN_ERIME_ORANI < 1);
  assert.ok(ESIKLER.METIN_UYARI_ORANI > 0 && ESIKLER.METIN_UYARI_ORANI < ESIKLER.METIN_ERIME_ORANI);
  assert.ok(ESIKLER.METIN_ASGARI_DUSUS > 0);
});

test('sonuç BOOLEAN DEĞİL: üç ayrı durum da gerçekten üretilebiliyor', () => {
  const saglikli = saglikOlc({ oncekiHtml: SAGLAM, sonrakiHtml: SAGLAM, jsHatalari: [] }).durum;
  const supheli = saglikOlc({ oncekiHtml: SAGLAM, sonrakiHtml: SAGLAM }).durum;
  const bozuk = saglikOlc({ oncekiHtml: sayfa({ paragraf: 40 }), sonrakiHtml: sayfa({ paragraf: 2 }), jsHatalari: [] }).durum;
  const kume = new Set([saglikli, supheli, bozuk]);
  assert.equal(kume.size, 3, `üç ayrı durum üretilemiyor: ${[...kume].join(', ')}`);
  assert.deepEqual([...kume].sort(), [DURUM.BOZULDU, DURUM.DEGRADED, DURUM.SAGLIKLI].sort());
});

test('en kötü durum kazanıyor (BOZULDU > DEGRADED > SAGLIKLI)', () => {
  assert.equal(enKotuDurum(DURUM.SAGLIKLI, DURUM.DEGRADED), DURUM.DEGRADED);
  assert.equal(enKotuDurum(DURUM.DEGRADED, DURUM.BOZULDU), DURUM.BOZULDU);
  /* `null` = "görüş yok" (sığ doğrulamada sağlık ölçümü hiç çalışmaz). */
  assert.equal(enKotuDurum(DURUM.SAGLIKLI, null, undefined), DURUM.SAGLIKLI);
});

test('⚠️⚠️ TANINMAYAN DURUM DEĞERİ SAĞLIKLI SAYILMIYOR (mutasyon bunu düzeltti)', () => {
  /* İlk yazımda sözlük dışı değer sessizce atlanıyordu: `'OLCULEMEDI'` taşıyan
     bir boyut genel sonuca hiç etki etmiyor, "bilmiyoruz" yine "iyi" gibi
     okunuyordu. */
  assert.equal(enKotuDurum('OLCULEMEDI'), DURUM.DEGRADED);
  assert.equal(enKotuDurum('SACMA'), DURUM.DEGRADED);
  assert.equal(enKotuDurum(DURUM.SAGLIKLI, 'BILINMEYEN_DEGER'), DURUM.DEGRADED);
  assert.equal(enKotuDurum(DURUM.BOZULDU, 'BILINMEYEN_DEGER'), DURUM.BOZULDU);
});

const TUM_SENARYOLAR = [
  { oncekiHtml: SAGLAM, sonrakiHtml: SAGLAM },
  { oncekiHtml: SAGLAM, sonrakiHtml: SAGLAM, jsHatalari: [] },
  { oncekiHtml: SAGLAM, sonrakiHtml: SAGLAM, jsHatalari: ['TypeError: x'] },
  { oncekiHtml: sayfa({ paragraf: 40 }), sonrakiHtml: sayfa({ paragraf: 2 }), jsHatalari: [] },
  { oncekiHtml: sayfa({ paragraf: 100 }), sonrakiHtml: sayfa({ paragraf: 93 }), jsHatalari: [] },
  { oncekiHtml: sayfa({ nav: true }), sonrakiHtml: sayfa({ nav: false }), jsHatalari: [] },
  { oncekiHtml: sayfa({ h1: 3 }), sonrakiHtml: sayfa({ h1: 1 }), jsHatalari: [] },
  { oncekiHtml: sayfa({ kapanis: true }), sonrakiHtml: sayfa({ kapanis: false }), jsHatalari: [] },
  { oncekiHtml: sayfa({ betikler: ['/a.js', '/b.js'] }), sonrakiHtml: sayfa({ betikler: ['/a.js'] }), jsHatalari: [] },
  { oncekiHtml: sayfa(), sonrakiHtml: sayfa({ veriBloklari: 2 }), jsHatalari: [] },
  { oncekiHtml: null, sonrakiHtml: SAGLAM, jsHatalari: [] },
  { oncekiHtml: SAGLAM, sonrakiHtml: SAGLAM, kritikSeciciler: ['nav', ':::gecersiz('], jsHatalari: [] },
];

test('⚠️ GENEL DURUM HİÇBİR BOYUTUN DURUMUNDAN İYİ OLAMAZ', () => {
  for (const s of TUM_SENARYOLAR) {
    const r = saglikOlc(s);
    for (const ad of ZORUNLU_BOYUTLAR) {
      const bd = r.boyutlar[ad].durum;
      assert.equal(enKotuDurum(r.durum, bd), r.durum,
        `${ad} boyutu ${bd} iken genel durum ${r.durum} kaldı`);
    }
  }
});

test('⚠️⚠️ KÖTÜ DURUMDAKİ HER BOYUT en az bir bulgu üretiyor (iki yüzey ayrışmasın)', () => {
  /* ⚠️⚠️ MUTASYON BU NÖBETÇİYİ YAZDIRDI. Genel durum iki kaynaktan besleniyor:
     boyut durumları ve bulgu şiddetleri. Bugün ikisi aynı şeyi söylediği için
     boyut durumlarını hesaptan çıkaran mutasyon davranışı değiştirmiyordu
     (ölçüldü, kaçtı). Yedeği silmek yerine ölü kalmasını engelliyoruz: kötü
     bir boyut sessiz kalamaz, operatöre bir cümle borçlu. */
  for (const s of TUM_SENARYOLAR) {
    const r = saglikOlc(s);
    for (const ad of ZORUNLU_BOYUTLAR) {
      const bd = r.boyutlar[ad].durum;
      if (bd === DURUM.SAGLIKLI) continue;
      const ilgili = r.bulgular.filter((b) => Array.isArray(b.boyutlar) && b.boyutlar.includes(ad));
      assert.ok(ilgili.length > 0, `${ad} boyutu ${bd} ama bu boyuta ait tek bir bulgu bile yok`);
      assert.equal(enKotuDurum(...ilgili.map((b) => b.siddet)), enKotuDurum(bd),
        `${ad} boyutunun durumu ile bulgularının şiddeti ayrışmış`);
    }
  }
});

test('⚠️ BOYUTSUZ SİNYALLER etiketsiz kalıyor (yalnız bulgu yüzeyinden etki eder)', () => {
  const r = saglikOlc({ oncekiHtml: SAGLAM, sonrakiHtml: SAGLAM, jsHatalari: [], sonrakiDurumKodu: 503 });
  const sinyal = r.bulgular.find((b) => b.kod === 'SAYFA_DURUM_KODU_HATALI');
  assert.deepEqual(sinyal.boyutlar, [], 'boyutsuz sinyal bir boyuta yamanmış');
});

test('⚠️⚠️ NEDEN BU KATMAN VAR: mevcut canlı doğrulama eriyen içeriği GEÇİRİYOR', () => {
  const beklenenSeo = { title: 'Deneme', metaDescription: 'Aciklama metni' };
  const govdeIle = `<!doctype html><html><head><title>Deneme</title><meta name="description" content="Aciklama metni"></head><body><main><p>${PARAGRAF.repeat(20)}</p></main></body></html>`;
  const govdesiz = '<!doctype html><html><head><title>Deneme</title><meta name="description" content="Aciklama metni"></head><body><main><p>x</p></main></body></html>';

  /* Mevcut katman: başlık ve açıklama yerinde olduğu için GEÇİYOR. */
  const eski = compareLive(beklenenSeo, readLiveSeo(govdesiz));
  assert.equal(eski.passed, true, 'mevcut katman davranışı değişmiş, bu ölçüm yenilenmeli');

  /* Yeni katman: aynı sayfada içerik erimesini görüyor. */
  const yeni = saglikOlc({ oncekiHtml: govdeIle, sonrakiHtml: govdesiz, jsHatalari: [] });
  assert.equal(yeni.durum, DURUM.BOZULDU, 'yeni katman da eriyen içeriği geçirdi');
});

test('⚠️⚠️ ÖLÇÜM YENİLENDİ: render servisi artık JS hatası bildiriyor, zincir bağlı', () => {
  /* ⚠️ BU TEST BİR ÖLÇÜMÜN TARİHÇESİ. 2026-09-06'da yazıldığında render
     servisinde `pageerror` HİÇ GEÇMİYORDU ve bu boyut hep `OLCULEMEDI`
     dönüyordu, yani kademe 2 hiçbir zaman `SAGLIKLI` olamıyordu. Aynı gün
     toplayıcı eklendi ve zincir (servis → istemci → ölçer) bağlandı.

     ⚠️ Koşullu hâli kaldırıldı: yetenek geldikten sonra "gelmemiş olsaydı"
     dalını tutmak, o dalın sessizce ölü kalması demekti. Zincirin tamamının
     nöbetçisi `test/render-js-hatalari.test.js`; burada yalnız ölçerin iki
     ucu duruyor. */
  const sunucu = readFileSync(path.join(KOK, 'geo-render-service/server.js'), 'utf8');
  const istemci = readFileSync(path.join(KOK, 'services/render/renderClient.js'), 'utf8');
  assert.match(sunucu, /page\.on\('pageerror'/, 'render servisi JS hatası toplamayı bırakmış');
  assert.match(istemci, /jsHatalari/, 'render servisi JS hatası topluyor ama istemci taşımıyor');

  /* Hâlâ ölçülmemiş bir sayfa sağlıklı sayılmıyor. */
  const olculmemis = saglikOlc({ oncekiHtml: SAGLAM, sonrakiHtml: SAGLAM });
  assert.equal(olculmemis.boyutlar.jsHatalari.durum, 'OLCULEMEDI');
  assert.equal(olculmemis.durum, DURUM.DEGRADED);

  /* Ve ölçülmüş temiz bir sayfa artık sağlıklı olabiliyor. */
  const olculmus = saglikOlc({ oncekiHtml: SAGLAM, sonrakiHtml: SAGLAM, jsHatalari: [] });
  assert.equal(olculmus.durum, DURUM.SAGLIKLI);
});

/* ═══════════ 09-06 DENETİM BULGULARININ NÖBETÇİLERİ ═══════════ */

test('⚠️⚠️ ÖZNİTELİK YAZIMI HER İKİ KANALDA DA DOĞRULANABİLİYOR', async () => {
  /* ⚠️ 09-06 denetim bulgusu, ölçüldü. `beklenen` alanı
     `$(element).clone().empty()` serileştirmesinden kuruluyordu, yani KAPANIŞ
     ETİKETİNİ de içeriyordu ve ham eşleşmeli yolda cheerio normalizasyonunu
     taşıyordu. İkisi de sayfada BULUNMUYORDU:
       - çocuklu öğede `<div ...></div>` dizesi hiç yok,
       - eklentinin yazdığı ham metin cheerio biçimiyle eşleşmiyor.
     Sonuç: doğru uygulanmış her öznitelik düzeltmesi `BOZULDU` raporlanıyordu
     ve `BOZULDU` bu üründe GERİ ALMA sinyali. */
  const cheerio = await import('cheerio');
  const { oznitelikDegisikligi, degisiklikleriUygula } = await import('../services/coding/govde.js');
  const uzun = 'Yeterince uzun bir metin burada duruyor. '.repeat(8);

  for (const [ad, kaynak, secici, oz, deger, tur] of [
    ['çocuklu öğe',
      `<!doctype html><html lang="tr"><head><title>T</title></head><body><main><div class='kart' DATA-X=1><p>${uzun}</p></div></main></body></html>`,
      'div.kart', 'role', 'region', 'ANLAMLI_ETIKET'],
    ['boş öğe (img)',
      `<!doctype html><html lang="tr"><head><title>T</title></head><body><main><p>${uzun}</p><img src='/f.jpg' ALT="foto" WIDTH=300></main></body></html>`,
      'img', 'loading', 'lazy', 'GORSEL_LAZY'],
  ]) {
    const $ = cheerio.load(kaynak, { sourceCodeLocationInfo: true });
    const d = oznitelikDegisikligi({ $, kaynak, element: $(secici).get(0), ad: oz, deger, tur });

    /* Kanal 1: DOM yolu (Worker / sunucu tarafı uygulama). */
    const u = degisiklikleriUygula({ html: kaynak, degisiklikler: [d], kanal: 'EDGE', govdeAcik: true });
    const domSonuc = degisiklikDogrula({
      degisiklik: d, oncekiHtml: u.oncesi, sonrakiHtml: u.sonrasi, kademe: d.kademe, jsHatalari: [],
    });
    assert.equal(domSonuc.durum, DURUM.SAGLIKLI, `${ad}: DOM yolunda doğrulanamadı (${domSonuc.ozet})`);

    /* Kanal 2: eklentinin GERÇEK davranışı, ham metin değiştirme. */
    const hamSonra = kaynak.replace(d.oncesi, d.sonrasi);
    assert.notEqual(hamSonra, kaynak, `${ad}: ham eşleşme sayfada bulunamadı`);
    const hamSonuc = degisiklikDogrula({
      degisiklik: d, oncekiHtml: kaynak, sonrakiHtml: hamSonra, kademe: d.kademe, jsHatalari: [],
    });
    assert.equal(hamSonuc.durum, DURUM.SAGLIKLI, `${ad}: eklenti yolunda doğrulanamadı (${hamSonuc.ozet})`);
  }
});

test('⚠️⚠️ SEÇENEKLER "HERHANGİ BİRİ", GRUPLAR "HEPSİ"', async () => {
  /* Bu ayrım gevşetmeye açık bir yer: iki FARKLI değişikliği "biri tutsun
     yeter" diye yan yana koymak, uygulanmamış bir değişikliği uygulanmış
     saymak olurdu. Seçenekler yalnız AYNI yazımın kanal biçimleri. */
  const oncesi = '<html><head></head><body><p>x</p></body></html>';

  /* Tek grup, iki seçenek: biri tutuyor -> SAGLIKLI. */
  const tekGrup = uygulamaOlc({
    degisiklik: { beklenen: [['<b>yok</b>', '<i>var</i>']] },
    oncekiHtml: oncesi,
    sonrakiHtml: '<html><head></head><body><p>x</p><i>var</i></body></html>',
  });
  assert.equal(tekGrup.durum, DURUM.SAGLIKLI, 'seçeneklerden biri tutmasına rağmen düştü');

  /* İki grup: biri tutmuyor -> BOZULDU. */
  const ikiGrup = uygulamaOlc({
    degisiklik: { beklenen: [['<i>var</i>'], ['<b>yok</b>']] },
    oncekiHtml: oncesi,
    sonrakiHtml: '<html><head></head><body><p>x</p><i>var</i></body></html>',
  });
  assert.equal(ikiGrup.durum, DURUM.BOZULDU, 'eksik grup görmezden gelinmiş');
});

test('⚠️ hiçbir seçenek tutmuyorsa BOZULDU (sessizce geçmiyor)', () => {
  const r = uygulamaOlc({
    degisiklik: { beklenen: [['<b>yok</b>', '<i>o da yok</i>']] },
    oncekiHtml: '<html><body>x</body></html>',
    sonrakiHtml: '<html><body>x</body></html>',
  });
  assert.equal(r.durum, DURUM.BOZULDU);
  assert.ok(r.bulgular.some((b) => b.kod === 'DEGISIKLIK_UYGULANMAMIS'));
});
