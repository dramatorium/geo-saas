/**
 * RAKİP SEO KARŞILAŞTIRMASININ PANEL YÜZEYİ.
 *
 * ⚠️⚠️ NEDEN VAR. `GET /insights/:id/competitor-seo` 08-14'ten beri canlıydı ama
 *    HİÇBİR yaşayan ekran onu çekmiyordu: tek çizici (`competitorSeoPanelHtml`)
 *    `route()`tan hiç çağrılmayan eski tenant ekranındaydı. Bu yalnız "eksik
 *    özellik" değil, bir SATIŞ VAADİNİN karşılıksız kalması:
 *    `config/plans.js`, SEO Paketi paketinde rakip AI ölçümünü kapatırken
 *    gerekçeyi TAM BU UCA dayandırıyor ("rakip kıyası kaybolmuyor, SEO
 *    tarafından geliyor"). Müşteri karşılığında verilen şeyi göremiyordu.
 *    Bu depoda dokuzuncu kez aynı sınıf: sunucu üretiyor, panel göstermiyor.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { panelKodu, panelKaynagi, fonksiyonKaynagi, calistir } from './helpers/panelKaynak.js';

const KOD = panelKodu();
const KAYNAK = panelKaynagi();
const PLANS = readFileSync(new URL('../config/plans.js', import.meta.url), 'utf8');
const ROUTES = readFileSync(new URL('../routes/insights.js', import.meta.url), 'utf8');

test('⚠️⚠️ SEO ekranı `competitor-seo` ucunu GERÇEKTEN çekiyor', () => {
  /* ⚠️ UÇ `bindSeo`DA DEĞİL, `bindRakipSeo`DA (08-20 denetim düzeltmesi): o uç
     rakip ana sayfalarını CANLI indiriyor ve `bindSeo` panele her girişte
     koşuyor, SEO ekranı hiç açılmasa bile. Artık ekran açılınca yükleniyor. */
  const fn = fonksiyonKaynagi('async function bindRakipSeo(root, tid)', KOD);
  assert.match(fn, /'\/competitor-seo'/, 'uç hiç çekilmiyor: kart boş kalır');
  /* Uç rota tarafında da yaşıyor olmalı; biri kaldırılırsa öteki sessizce
     "veri alınamadı" der ve sebebi görünmez. */
  assert.match(ROUTES, /'\/:tenantId\/competitor-seo'/, 'uç rotadan kaldırılmış ama panel hâlâ çekiyor');
});

test('⚠️ kartın markup`ı ve kabı var (çizim yeri olmadan çekmek anlamsız)', () => {
  assert.match(KAYNAK, /id="seoRakip"/, 'tablo gövdesi yok');
  assert.match(KAYNAK, /Rakip SEO Karşılaştırması/, 'kart başlığı yok');
  /* ⚠️ Kart SEO ekranının İÇİNDE olmalı; başka bir ekrana düşerse yine
     görünmez kalır (bulgunun ta kendisi buydu). */
  const seoEkrani = KAYNAK.slice(KAYNAK.indexOf('data-screen="seo"'), KAYNAK.indexOf('<!-- /ekran: seo -->'));
  assert.ok(seoEkrani.includes('id="seoRakip"'), 'kart SEO ekranının dışında kalmış');
});

test('⚠️⚠️ RAKİP SEO YÜZEYİ PANELDE DURUYOR (vaat karşılıksız kalmasın)', () => {
  /* ⚠️⚠️ DAYANAK DEĞİŞTİ (2026-09-07). Bu test `plans.js`in "SEO paketi rakip
     AI ölçümünü kapatıyor ama karşılığında `competitor-seo` veriyor"
     gerekçesine bağlıydı; o paket kaldırıldı ve hiçbir paket artık rakip AI
     ölçümünü kapatmıyor, yani gerekçe cümlesi de katalogdan çıktı.
     KORUNAN DEĞER AYNI: rakip SEO karşılaştırma yüzeyi panelde GERÇEKTEN
     var olmalı. O yüzey bir paketin telafisi olmaktan çıktı, ürünün kendi
     özelliği; iddia doğrudan onun üstünde duruyor. */
  assert.match(KOD, /competitor-seo/, 'panel bu ucu hiç anmıyor: yüzey kaybolmuş');
});

test('rakip kapsam cümlesi kullanıcıyı GERÇEK ekrana yolluyor', () => {
  /* Cümle eskiden bilerek adres vermiyordu (ekran yoktu). Artık verdiği adres
     var olmalı; olmayan bir ekrana yol göstermek ölü düğmeden farksız. */
  const fn = fonksiyonKaynagi('function rakipKapsamCumlesi()', KOD);
  assert.match(fn, /Rakip SEO Karşılaştırması/, 'kullanıcı kıyası nerede bulacağını öğrenmiyor');
});

test('⚠️ üç veri kaynağı rakip KİMLİĞİ üzerinden birleşiyor (satır kayması yok)', () => {
  /* On-page canlı çekimden, sıra son SERP taramasından, teknik son crawl'dan
     geliyor. Sıraya göre hizalamak, bir rakibin skorunu başkasının satırına
     yazardı; bu tür sessiz kayma en zor fark edilen hata türü. */
  const blok = fonksiyonKaynagi('async function bindRakipSeo(root, tid)', KOD);
  assert.match(blok, /sira\.get\(c\.id\|\|c\.name\)/, 'sıra verisi kimliğe göre eşleşmiyor');
  assert.match(blok, /teknik\.get\(c\.id\)/, 'teknik veri kimliğe göre eşleşmiyor');
  assert.ok(!/competitors\[i\]/.test(blok), 'satırlar indise göre hizalanıyor: sessiz kayma riski');
});

test('⚠️⚠️ VERİ YOKKEN UYDURMA SAYI YOK, sebebi yazılıyor', () => {
  const blok = fonksiyonKaynagi('async function bindRakipSeo(root, tid)', KOD);
  assert.match(blok, /sayfa çekilemedi/, 'çekilemeyen rakip sessizce boş görünüyor');
  assert.match(blok, /Henüz rakip eklenmedi/, 'rakipsiz kullanıcıya sebep söylenmiyor');
  assert.match(blok, /alınamadı/, 'uç patladığında "veri yok" gibi görünüyor');
  /* Sayı biçimleyici yalnız GERÇEK sayıyı yazıyor; `undefined` → "—". */
  assert.match(blok, /isFinite\(v\)/, 'eksik sayı 0 gibi gösterilebilir');
});

test('kap hata dalında da doldurluyor (kalıcı "Yükleniyor" yok)', () => {
  /* Portföy ucu patlarsa `bindSeo` hiç koşmuyor; kabı `ekranlariHataylaDoldur`
     temizlemezse kart sonsuza kadar "Yükleniyor…" kalır. */
  const fn = fonksiyonKaynagi('function ekranlariHataylaDoldur(root, tekrarDene)', KOD);
  assert.match(fn, /\['seoRakip',4\]/, 'yeni kap hata dolgusunda yok');
});

test('⚠️⚠️ RAKİP KIYASI PANEL AÇILIŞINDA DEĞİL, EKRAN AÇILINCA yükleniyor', () => {
  /* Uç tenant + en fazla 8 rakip ana sayfasını CANLI indiriyor ve önbelleği
     yok. `bindSeo` içinde koşarken panele her giriş 2-9 dış istek üretiyordu,
     SEO ekranı hiç açılmasa (hatta plan yüzünden GİZLİ olsa) bile:
     `gizliEkranlar()` yalnız nav bağlantısını siliyor, markup duruyor. */
  const seo = fonksiyonKaynagi('async function bindSeo(root, tid)', KOD);
  assert.ok(!/competitor-seo/.test(seo), 'uç panel açılışında koşan bindSeo`ya geri konmuş');
  assert.match(KOD, /key === 'seo' && found && typeof bindRakipSeo === 'function'/,
    'ekran açılışına bağlanmamış: kart hiç dolmaz');
  const fn = fonksiyonKaynagi('async function bindRakipSeo(root, tid)', KOD);
  assert.match(fn, /_rakipSeoYuklenen === \(tid \|\| ''\)/, 'tenant başına bir kez kuralı yok: her ekran dönüşü yeniden çeker');
  assert.match(KOD, /rakipSeoYenidenYuklensin\(\)/, 'yeni turda bayrak sıfırlanmıyor: veri bayat kalır');
});

/* ═══════ SİTE DEĞİŞİNCE TABLO BAYAT KALMASIN ═══════
   ⚠️⚠️ ÖLÇÜLMÜŞ KUSUR. `bindRakipSeo` yalnız `ovSwitch('seo')` içinden
      koşuyordu. Kullanıcı SEO ekranındayken üst çubuktan site değiştirince
      `ovSwitch` bir daha koşmuyor: ekranın yarısı yeni sitenin verisine
      geçiyor, `#seoRakip` tablosu ESKİ sitede kalıyordu. Tablonun ilk satırı
      eski alan adını taşıyıp yanında "siz" rozeti gösterdiği için sonuç yalnız
      bayat veri değil, YANLIŞ KİMLİK: başka bir sitenin skoru kullanıcının
      kendi sitesi diye sunuluyordu.
      `rakipSeoYenidenYuklensin()` tek başına yetmiyordu; o yalnız bayrağı
      sıfırlıyor, ekrandaki tabloya dokunmuyor. */

/** Gerçek `rakipSeoTenantDegisti`yi sahte DOM ile kurar. */
function tenantDegisimiKur(ekranStili) {
  const izler = { bayrak: 0, cagrilar: [] };
  const fn = calistir('function rakipSeoTenantDegisti(yeniTenantId)', {
    document: {
      querySelector: (s) => (
        s === '.screen[data-screen="seo"]' ? (ekranStili === null ? null : { style: { display: ekranStili } }) : null
      ),
    },
    view: () => 'KOK',
    bindRakipSeo: (root, tid) => { izler.cagrilar.push([root, tid]); return Promise.resolve(); },
    rakipSeoYenidenYuklensin: () => { izler.bayrak += 1; },
    console: { error() {} },
  });
  return { fn, izler };
}

test('⚠️⚠️ SEO ekranı AÇIKKEN site değişirse rakip tablosu YENİDEN bağlanıyor', () => {
  const { fn, izler } = tenantDegisimiKur('');
  fn('yeni-tenant');
  assert.equal(izler.bayrak, 1, 'tenant başına bir kez bayrağı sıfırlanmıyor: yeniden bağlama erken döner');
  assert.deepEqual(izler.cagrilar, [['KOK', 'yeni-tenant']],
    'tablo eski sitenin verisiyle ekranda kalıyor ve ilk satır eski alan adını "siz" diye gösteriyor');
});

test('⚠️ ekran GÖRÜNMÜYORSA yalnız bayrak sıfırlanıyor (uç boşuna çağrılmıyor)', () => {
  /* Uç rakip ana sayfalarını CANLI indiriyor (tenant + en fazla 8 rakip,
     önbelleksiz). Görünmeyen ekran için çekmek her site değişimine 2-9 dış
     istek eklerdi. */
  const { fn, izler } = tenantDegisimiKur('none');
  fn('yeni-tenant');
  assert.equal(izler.bayrak, 1, 'bayrak sıfırlanmıyor: ekrana sonradan girildiğinde bayat tablo görünür');
  assert.deepEqual(izler.cagrilar, [], 'görünmeyen ekran için uç çağrılıyor');
});

test('markup hiç çizilmemişken (ekran yok) patlamıyor', () => {
  const { fn, izler } = tenantDegisimiKur(null);
  fn('yeni-tenant');
  assert.equal(izler.bayrak, 1);
  assert.deepEqual(izler.cagrilar, []);
});

test('⚠️⚠️ İKİ tenant değiştirme yolunun İKİSİ de haber veriyor', () => {
  /* Studio aynı sınıf hatayı 08-17'de yaşadı ve iki yol ayrı ayrı düzeltilmek
     zorunda kaldı: üst çubuktaki açılır liste ve portföydeki "Aç →". Biri
     unutulursa hata yarı yarıya geri gelir ve fark edilmesi daha da zorlaşır.
     Kural: `studioTenantDegisti` çağıran her satır `rakipSeoTenantDegisti` de
     çağırmak zorunda. */
  const satirlar = KOD.split('\n').filter((s) => s.includes('studioTenantDegisti(') && !s.includes('function studioTenantDegisti'));
  assert.ok(satirlar.length >= 2, `tenant değiştirme yolu beklenenden az bulundu (${satirlar.length})`);
  for (const s of satirlar) {
    assert.ok(s.includes('rakipSeoTenantDegisti('),
      'bir tenant değiştirme yolu rakip SEO tablosuna haber vermiyor; o yolda tablo bayat kalır:\n' + s.trim().slice(0, 160));
  }
});
