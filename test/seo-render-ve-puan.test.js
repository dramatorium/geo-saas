/**
 * 3B/SPA SİTELERİN OKUNMASI + ON-PAGE SEO PUANI.
 *
 * ⚠️⚠️ İKİ İSTEK BİRBİRİNE BAĞLI (09-03 kullanıcı: "3b sitelerin okunabilmesini
 *    ve ölçülebilmesini sağla, seo puanını göstermeye çalış"). SEO tarafının
 *    tamamı ham HTML okuyordu; Three.js/WebGL ya da herhangi bir SPA ile
 *    kurulmuş sitede denetim boş kabuğu görüyor ve "H1 yok, metin yok" diyordu.
 *    AI görünürlük tarafı (onboarding, semantik çıkarım, Boost) render'ı zaten
 *    kullanıyordu; yani iki taraf AYNI SİTEYİ farklı görüyordu. Puanı statik
 *    kabuktan hesaplasaydık haksız yere sıfıra yakın çıkardı.
 *
 * ⚠️⚠️ BU SÜİT AYRICA CANLI BİR HATANIN NÖBETİ: SEO ekranı `results` içindeki
 *    alanları ÜST SEVİYEDEN okuyordu ve gerçekte 2 kırık link + 1 yinelenen
 *    içerik bulunmuş bir taramada "Kırık link yok · Yinelenen içerik yok ·
 *    0 sayfa tarandı" diyordu. Kart her zaman yeşildi.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { renderBütçeliGet } from '../services/seo/technicalCrawl.js';
import { looksLikeJsShell } from '../services/render/jsShell.js';
import { panelKaynagi } from './helpers/panelKaynak.js';

const KOK = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const oku = (...p) => readFileSync(path.join(KOK, ...p), 'utf8');
const kod = (s) => s.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/^\s*\/\/.*$/gm, ' ');

const CRAWL = kod(oku('services', 'seo', 'technicalCrawl.js'));
const INS = kod(oku('controllers', 'insightsController.js'));
const PANEL = kod(panelKaynagi());

/* Üç sahne: klasik SPA kabuğu, 3B (canvas + mount), dolu statik sayfa. */
const SPA_KABUK = '<html><body><div id="root"></div><script src="/app.js"></script></body></html>';
const UC_BOYUTLU = '<html><body><div id="app"></div><canvas id="sahne"></canvas>'
  + '<script src="/three.min.js"></script><script src="/sahne.js"></script></body></html>';
const DOLU = `<html><body><h1>Ambulans</h1><p>${'içerik '.repeat(150)}</p><script src="/a.js"></script></body></html>`;

/* ═══ 1) KABUK TESPİTİ ═══ */

test('⚠️ JS kabuğu ve 3B sahne "kabuk" sayılıyor, dolu sayfa sayılmıyor', () => {
  assert.equal(looksLikeJsShell(SPA_KABUK), true, 'klasik SPA kabuğu tanınmıyor');
  assert.equal(looksLikeJsShell(UC_BOYUTLU), true, '3B sahne kabuk sayılmıyor: SEO denetimi boş HTML okur');
  assert.equal(looksLikeJsShell(DOLU), false, 'dolu sayfa gereksiz yere render ediliyor (pahalı)');
});

/* ═══ 2) RENDER BÜTÇESİ ═══ */

function ortam({ html = SPA_KABUK, renderCikti = '<html><body><h1>Gerçek içerik</h1></body></html>' } = {}) {
  const durum = { kullanilan: 0, butceDoldu: false, renderlenen: [] };
  const cagrilar = [];
  const getFn = async (url) => ({ status: 200, finalUrl: url, body: html });
  const renderFn = async (url) => { cagrilar.push(url); return renderCikti; };
  return { fn: renderBütçeliGet(getFn, durum, { renderFn }), durum, cagrilar };
}

test('⚠️⚠️ kabuk sayfa render ediliyor, içerik render\'lı HTML\'den geliyor', async () => {
  const o = ortam();
  const r = await o.fn('https://x.test/');
  assert.match(r.body, /Gerçek içerik/, 'kabuk render edilmemiş: SEO denetimi boş sayfa görür');
  assert.equal(r.renderlendi, true);
  assert.equal(o.durum.kullanilan, 1);
});

test('dolu sayfa render EDİLMİYOR (headless pahalı)', async () => {
  const o = ortam({ html: DOLU });
  await o.fn('https://x.test/');
  assert.deepEqual(o.cagrilar, [], 'zaten içerikli sayfa boşuna render edilmiş');
  assert.equal(o.durum.kullanilan, 0);
});

test('⚠️⚠️ BÜTÇE VAR: sınırsız render senkron ucu zaman aşımına düşürür', async () => {
  /* Tarama ≤12 sayfa çekiyor ve senkron HTTP ucundan koşuyor; her sayfayı
     render'a vermek en kötü durumda 12 × 20 sn = 240 sn eder. */
  const o = ortam();
  for (let i = 0; i < 8; i += 1) await o.fn(`https://x.test/${i}`);
  assert.ok(o.cagrilar.length <= 3, `bütçe aşılmış: ${o.cagrilar.length} render`);
  assert.equal(o.durum.butceDoldu, true, 'bütçe dolduğu işaretlenmemiş: kopya denetimi yanlış çalışır');
});

test('bütçe dolunca statik HTML dönüyor (istek düşmüyor)', async () => {
  const o = ortam();
  for (let i = 0; i < 4; i += 1) await o.fn(`https://x.test/${i}`);
  const son = await o.fn('https://x.test/son');
  assert.equal(son.body, SPA_KABUK, 'bütçe dolunca hata veriyor; statik HTML\'e düşmeli');
});

test('⚠️ bütçe her tarama için SIFIRDAN başlıyor (kapanış, modül değil)', () => {
  /* Modül seviyesinde tutulsaydı bütçe süreç ömrü boyunca paylaşılır ve
     ikinci tarama render'sız kalırdı. */
  assert.match(CRAWL, /const renderDurumu = \{ kullanilan: 0/, 'render durumu tarama başında sıfırlanmıyor');
  assert.ok(!/^const renderDurumu/m.test(CRAWL), 'render durumu modül seviyesinde tutuluyor');
});

/* ═══ 3) KOPYA İÇERİK YANLIŞ POZİTİFİ ═══ */

test('⚠️⚠️ kabuk sitede kopya içerik denetimi BASTIRILIYOR ve söyleniyor', () => {
  /* Bütçe dolduktan sonraki sayfalar statik kabukla taranıyor ve bir SPA'da o
     kabuklar birebir aynı; her sayfa "kopya içerik" ilan edilirdi. */
  assert.match(CRAWL, /const kopyaGuvenilir = !\(kabukSite && renderDurumu\.butceDoldu\)/,
    'kopya denetimi kabuk sitede bastırılmıyor: olmayan bir sorun raporlanır');
  assert.match(CRAWL, /kopyaDenetimiAtlandi: !kopyaGuvenilir/,
    'bastırma sonuca yazılmıyor: sessiz atlama olur');
});

/* ═══ 4) ON-PAGE PUANI ═══ */

test('⚠️⚠️ puan RENDER\'LI giriş sayfasından hesaplanıyor', () => {
  assert.match(CRAWL, /if \(girisHtml\) onPage = analyzeOnPageSeo\(girisHtml/,
    'on-page puanı hesaplanmıyor ya da statik HTML kullanıyor');
  /* `girisHtml` render bütçesinden GEÇEN `cekFn`den doldurulmalı. */
  assert.match(CRAWL, /const r = await cekFn\(url\);[\s\S]{0,160}if \(!girisHtml\) girisHtml = body;/,
    'giriş HTML\'i render sarmalayıcısından geçmiyor: 3B sitede puan haksız düşük çıkar');
});

test('⚠️ puan hesabı taramayı DÜŞÜRMÜYOR', () => {
  const at = CRAWL.indexOf('analyzeOnPageSeo(girisHtml');
  assert.notEqual(at, -1);
  assert.match(CRAWL.slice(at - 200, at + 300), /try \{|catch/, 'puan hesabı try/catch dışında: tarama düşer');
});

test('puan uçtan geçiyor', () => {
  assert.match(INS, /onPageScore: c\.results\?\.onPage\?\.score \?\? null/, 'puan yayınlanmıyor');
  assert.match(INS, /onPageGrade: c\.results\?\.onPage\?\.grade \?\? null/, 'not yayınlanmıyor');
});

/* ═══ 5) CANLI HATA: DÜZLEŞTİRME ═══ */

test('⚠️⚠️ technical-crawl `latest` DÜZLEŞTİRİLİYOR (yeşil yalan hatası)', () => {
  /* Panel `latest.brokenLinks` okuyor ama Prisma satırında o alanlar `results`
     içinde. Düzleştirme olmadan kart, 2 kırık link bulunmuş taramada bile
     "Kırık link yok" diyor. Canlı veriyle ölçüldü. */
  assert.match(INS, /const duzlestir = \(c\) => \(c \? \{\s*\.\.\.\(c\.results/,
    'latest düzleştirilmiyor: SEO kartı her zaman yeşil görünür');
  assert.match(INS, /latest: duzlestir\(history\[0\]\)/, 'düzleştirme yanıta bağlanmamış');
});

/* ═══ 6) PANEL YÜZEYİ ═══ */

test('⚠️⚠️ puan rozeti artık ÖLÜ MARKUP değil', () => {
  assert.match(PANEL, /function seoPuanRozetiniYaz\(root, tenantCrawl\)/, 'rozet yazıcısı yok');
  assert.match(PANEL, /seoPuanRozetiniYaz\(root, L\)/, 'rozet gerçek veriyle çağrılmıyor');
  assert.match(PANEL, /Sayfa içi SEO/, 'kullanıcıya görünen etiket yok');
});

test('⚠️⚠️ puan YOKSA rozet gizli, "0" ya da "—" BASILMIYOR', () => {
  /* Ölçülmemiş siteye sıfır yazmak, bu depoda beş kez çıkan "veri yokluğunu
     ölçüm gibi sunma" sınıfının bir örneği olurdu. Sıfır puan gerçek bir
     bulgu; ölçüm yokluğu değil. */
  assert.match(PANEL, /if \(typeof puan !== 'number' \|\| !isFinite\(puan\)\) \{ el\.style\.display = 'none'; return; \}/,
    'puan yokken rozet gizlenmiyor');
});

test('⚠️ render durumu kullanıcıya söyleniyor', () => {
  assert.match(PANEL, /function seoRenderNotu\(tenantCrawl\)/, 'render notu yok');
  assert.match(PANEL, /site JS ile çiziliyor/, 'kullanıcıya görünen cümle yok');
  assert.match(PANEL, /kopya içerik denetimi bu turda atlandı/, 'atlanan denetim söylenmiyor');
  assert.match(PANEL, /seoRenderNotu\(L\)/, 'not gerçek veriyle çağrılmıyor');
});

test('rozetin renk eşiği SUNUCUDAN gelen `grade`e bağlı (ikinci eşik yok)', () => {
  assert.match(PANEL, /tenantCrawl\.onPageGrade/, 'panel kendi eşiğini kuruyor: iki taraf ayrışır');
  assert.ok(!/puan >= 80|puan >= 50/.test(PANEL), 'panelde ikinci bir puan eşiği yazılmış');
});
