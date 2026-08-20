/**
 * RAKİP SEO KARŞILAŞTIRMASININ PANEL YÜZEYİ.
 *
 * ⚠️⚠️ NEDEN VAR. `GET /insights/:id/competitor-seo` 08-14'ten beri canlıydı ama
 *    HİÇBİR yaşayan ekran onu çekmiyordu: tek çizici (`competitorSeoPanelHtml`)
 *    `route()`tan hiç çağrılmayan eski tenant ekranındaydı. Bu yalnız "eksik
 *    özellik" değil, bir SATIŞ VAADİNİN karşılıksız kalması:
 *    `config/plans.js`, SEO Danışmanlığı paketinde rakip AI ölçümünü kapatırken
 *    gerekçeyi TAM BU UCA dayandırıyor ("rakip kıyası kaybolmuyor, SEO
 *    tarafından geliyor"). Müşteri karşılığında verilen şeyi göremiyordu.
 *    Bu depoda dokuzuncu kez aynı sınıf: sunucu üretiyor, panel göstermiyor.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { panelKodu, panelKaynagi, fonksiyonKaynagi } from './helpers/panelKaynak.js';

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

test('⚠️⚠️ `plans.js`in dayandığı gerekçe artık KARŞILIKSIZ DEĞİL', () => {
  /* SEO paketi `rakipAiOlcumu:false` diyor ve karşılığını `competitor-seo`
     olarak gösteriyor. O uç panelde görünmüyorsa gerekçe boşa düşer. */
  assert.match(PLANS, /rakipAiOlcumu: false/, 'paket kuralı değişmiş, bu testin dayanağı da gözden geçirilmeli');
  assert.match(PLANS, /competitor-seo/, 'plans.js artık bu uca dayanmıyor');
  assert.match(KOD, /competitor-seo/, 'panel bu ucu hiç anmıyor: vaat karşılıksız');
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
