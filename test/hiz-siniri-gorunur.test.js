/**
 * Hız sınırı (429) sessiz kalmasın + panel açılış maliyetine göre ayarlı olsun.
 *
 * 08-15 soruşturması: kullanıcı "Bazı bölümler yüklenemedi. Faturalandırma."
 * bandını bildirdi ve loglarda o uca ait TEK BİR hata satırı yoktu. Sebep,
 * `express-rate-limit`in varsayılan işleyicisinin `next(err)` ÇAĞIRMAMASI:
 * doğrudan düz metin yazıyor, dolayısıyla 429 ne `errorHandler`a uğruyor ne
 * log üretiyor. Yani en olası arıza biçimi yapısal olarak GÖRÜNMEZDİ ve
 * teşhis buna takıldı.
 *
 * İkinci ölçüm: panelin tek açılışı bu kovada 15 istek harcıyor (gerçek
 * `public/app.js`, headless Chrome, tek tenant, boş veri). Eski 100/dk sınırı
 * dakikada 6,7 panel kurulumunda doluyordu; band çıkınca kullanıcı
 * "Tekrar dene"ye basıyor, o da 15 istek daha yakıyordu.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { AppError } from '../middleware/errorHandler.js';
import { panelKaynagi } from './helpers/panelKaynak.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const oku = (p) => readFileSync(path.join(root, p), 'utf8');

/* ⚠️ `middleware/rateLimiters.js` İÇE AKTARILAMAZ: modül yüklenirken Redis
   bağlantısı açıyor ve test süreci asla kapanmıyor (ölçüldü, 10 dakika
   asıldı). Depodaki hiçbir test de onu import etmiyor. Bu yüzden işleyicinin
   GERÇEK gövdesi kaynaktan çıkarılıp çalıştırılıyor; yöntem depodaki diğer
   davranış testleriyle aynı. */
function isleyiciyiKostur(res) {
  const kaynak = oku('middleware/rateLimiters.js');
  const imza = 'export function hizSinirIsleyicisi(req, res, next) {';
  const bas = kaynak.indexOf(imza);
  assert.ok(bas !== -1, 'hizSinirIsleyicisi bulunamadı');
  const sonrasi = kaynak.slice(bas + 'export '.length);
  const govde = sonrasi.slice(0, sonrasi.indexOf('\n}\n') + 2);
  let yakalanan = null;
  new Function('AppError', `${govde}\nreturn hizSinirIsleyicisi;`)(AppError)(
    {}, res, (err) => { yakalanan = err; },
  );
  return yakalanan;
}

function sahteRes(resetSaniye) {
  const basliklar = {};
  return {
    basliklar,
    getHeader: (ad) => (ad === 'RateLimit-Reset' ? resetSaniye : undefined),
    set: (ad, deger) => { basliklar[ad] = deger; },
  };
}

test('429 ortak hata yoluna giriyor (loglanabilir + JSON)', () => {
  const res = sahteRes(42);
  const yakalanan = isleyiciyiKostur(res);

  assert.ok(yakalanan, 'işleyici next(err) çağırmıyor: 429 errorHandler\'a uğramaz ve HİÇ loglanmaz.');
  assert.equal(yakalanan.statusCode, 429);
  assert.equal(yakalanan.name, 'AppError');
  assert.ok(String(yakalanan.message).length > 10, 'kullanıcıya gösterilecek bir mesaj yok.');
  assert.equal(yakalanan.details?.retryAfterSeconds, 42,
    'ne kadar bekleneceği gönderilmiyor; panel "İstek başarısız (HTTP 429)" demekle kalır.');
  assert.equal(res.basliklar['Retry-After'], '42', 'Retry-After başlığı yazılmıyor.');
});

test('RateLimit-Reset okunamazsa makul bir varsayılan', () => {
  const yakalanan = isleyiciyiKostur(sahteRes(undefined));
  assert.equal(yakalanan.details.retryAfterSeconds, 60, 'varsayılan pencere 60 sn olmalı.');
});

test('işleyici tüm limitleyicilerin ortak tabanında', () => {
  const kaynak = oku('middleware/rateLimiters.js');
  const taban = kaynak.slice(kaynak.indexOf('const base = {'), kaynak.indexOf('export const edgeLimiter'));
  assert.match(taban, /handler: hizSinirIsleyicisi/,
    'ortak tabana bağlanmamış: bir limitleyici eklenince 429 yine sessiz olur.');
});

test('dashboardLimiter panel maliyetine göre ayarlı', () => {
  const kaynak = oku('middleware/rateLimiters.js');
  const blok = kaynak.slice(kaynak.indexOf('export const dashboardLimiter'), kaynak.indexOf('export const onboardingLimiter'));
  const m = blok.match(/max:\s*(\d+)/);
  assert.ok(m, 'dashboardLimiter max bulunamadı');
  const max = Number(m[1]);
  /* Panel açılışı ÖLÇÜLDÜ: bu kovada 15 istek. En az 10 kurulumluk pay
     bırakmayan bir sınır, normal kullanan kişiyi cezalandırır. */
  assert.ok(max >= 150,
    `dashboardLimiter ${max}/dk: panelin bir açılışı bu kovada 15 istek harcıyor, yani sınır ${Math.floor(max / 15)} kurulumda doluyor.`);
  /* Üst sınır da lazım: kova tamamen anlamsızlaşmasın. */
  assert.ok(max <= 1000, 'sınır kötüye kullanımı artık bağlamıyor.');
});

test('band "Tekrar dene" düğmesi kısılıyor', () => {
  const appjs = panelKaynagi();
  const blok = appjs.slice(appjs.indexOf("const br = byId('bindRetry')"), appjs.indexOf("const br = byId('bindRetry')") + 900);
  assert.match(blok, /br\.disabled = true/,
    'düğme basılınca kilitlenmiyor: her basış 15 istek daha yakıyor ve bandın sebebi olan kovayı daha da dolduruyor.');
  assert.match(blok, /if \(br\.disabled\) return/, 'çift tıklama korunmuyor.');
});

test('GSC status okuma ucu panelin diğer okuma uçlarıyla hizalı', () => {
  const gsc = oku('routes/gsc.js');
  assert.match(gsc, /router\.get\('\/:tenantId\/status', authenticateOnboarding/,
    'status hâlâ sıkı kapıda: e-postası doğrulanmamış her yeni kullanıcıda Kurulum ekranının GSC kartı garantili 403 alır (canlı logda tek oturumda 9 kez ölçüldü).');
  /* Yazma uçları SIKI kalmalı: dış hesap bağlama ve veri değiştirme. */
  const sikiAt = gsc.indexOf('router.use(authenticate)');
  assert.ok(sikiAt !== -1, 'sıkı kapı tamamen kaldırılmış.');
  for (const yol of ['/:tenantId/connect', '/:tenantId/sync']) {
    assert.ok(gsc.indexOf(yol) > sikiAt, `${yol} sıkı kapının ÜSTÜNE çıkmış; yazma ucu doğrulanmamış e-postayla açılmamalı.`);
  }
});

/* ─────────────── BLANKET LİMİTLEYİCİNİN ÜSTÜNE KAÇAN ROTA ─────────────── */

test('⚠️⚠️ ROTA: blanket limitleyicinin ÜSTÜNDEKİ her uç KENDİ sınırını taşıyor', () => {
  /* 2026-08-19'da ölçülen kaçak: `routes/tenants.js`te `router.use(dashboardLimiter)`
     satırı dosyanın ortasındaydı ve `GET /onboarding/:trackerId` ONUN ÜSTÜNDE
     tanımlıydı. Express ara katmanları sırayla işlediği için o uç sınırın
     tamamen dışında kalıyordu.

     ⚠️⚠️ İRONİ, HATANIN KENDİSİNDEN DAHA ÖĞRETİCİ: limitleyiciyi ekleyen
        commit'in gerekçe yorumu, sebep olarak TAM BU UCU gösteriyordu
        ("sihirbaz onboarding/:trackerId ucunu saniyede bir yokluyor ve o uç
        citationMetric.findMany take:100 koşuyor"). Yani koruma, korumak için
        yazıldığı ucu kapsamıyordu ve bunu hiçbir test görmüyordu.

     ⚠️ Sınırın üstünde uç TANIMLAMAK yasak değil: e-posta doğrulaması
        gevşetilmiş sihirbaz uçlarının orada durması gerekiyor. Şart olan, o
        ucun kendi zincirinde bir limitleyici taşıması. */
  const kacaklar = [];

  for (const ad of readdirSync(path.join(root, 'routes')).filter((a) => a.endsWith('.js'))) {
    const metin = oku(`routes/${ad}`);
    const blanket = metin.search(/^router\.use\(\s*[a-zA-Z]*[Ll]imiter\s*\)/m);
    if (blanket === -1) continue; // blanket yok: her uç zaten kendi sınırını taşımak zorunda, ayrı konu

    const ust = metin.slice(0, blanket);
    /* Çok satırlı rota tanımları var (`router.post(\n '/',\n ...)`), bu yüzden
       parantez dengesi sayılıyor; satır bazlı tarama onları yarım okuyup
       sahte kaçak üretiyordu (ölçüldü: `router.post('/')` yanlış işaretlendi). */
    const desen = /^router\.(get|post|patch|put|delete)\(/gm;
    for (const m of desen.exec(ust) ? [...ust.matchAll(desen)] : []) {
      let i = m.index + m[0].length - 1;
      let derinlik = 0;
      do {
        if (metin[i] === '(') derinlik += 1;
        else if (metin[i] === ')') derinlik -= 1;
        i += 1;
      } while (derinlik > 0 && i < metin.length);
      const cagri = metin.slice(m.index, i);
      if (/[Ll]imiter/.test(cagri)) continue;
      const satir = metin.slice(0, m.index).split('\n').length;
      kacaklar.push(`routes/${ad}:${satir} -> ${cagri.split('\n')[0].trim().slice(0, 90)}`);
    }
  }

  assert.deepEqual(
    kacaklar, [],
    'Bu uçlar blanket limitleyicinin ÜSTÜNDE tanımlı ve kendi sınırlarını da '
    + 'taşımıyor, yani hız sınırı YOK. Ya zincire limitleyici ekle ya da ucu '
    + `blanket satırın altına taşı:\n${kacaklar.join('\n')}`,
  );
});

/* ─────────────── ÖDEME BAŞLATMA: KENDİ KOVASI ─────────────── */

test('⚠️⚠️ ÖDEME BAŞLATMA panelin OKUMA kovasında DEĞİL', () => {
  /* 08-20 denetim bulgusu: `/billing/checkout` ve `/billing/one-time/checkout`
     `dashboardLimiter`daydı (300/dk). O sayı bir panel açılışının 15 OKUMA
     isteğine göre seçilmişti; bu iki uç ise her çağrıda İKİ kalıcı yan etki
     üretiyor (iyzico'ya gerçek istek + `Payment` satırı). Tek hesap dakikada
     300 iyzico isteği ve 300 kalıcı satır üretebiliyordu.
     ⚠️ İddia SAYIYA değil KOVAYA bakıyor: sınırı ayarlamak serbest, okuma
        kovasına geri koymak değil. */
  const bil = oku('routes/billing.js');
  for (const yol of ["'/checkout'", "'/one-time/checkout'"]) {
    const at = bil.indexOf(`router.post(${yol}`);
    assert.ok(at !== -1, `${yol} rotası bulunamadı`);
    const satir = bil.slice(at, bil.indexOf('\n', at));
    assert.match(satir, /odemeBaslatmaLimiter/, `${yol} kendi kovasında değil: ${satir.trim()}`);
    assert.ok(!/dashboardLimiter/.test(satir), `${yol} panelin okuma kovasına geri konmuş`);
  }
});

test('ödeme kovası JWT anahtarlı ve gerçek kullanımın üstünde', () => {
  /* ⚠️ IP anahtarı iki yönde de yanlış ölçer: ortak IP'de (ajans ofisi, CGNAT)
     iki müşteri aynı dakikada ödeme başlatamaz; tek hesap da IP değiştirerek
     kovayı sıfırlar. Aynı gerekçe `onboardingLimiter`da yazılı. */
  const kaynak = oku('middleware/rateLimiters.js');
  const blok = kaynak.slice(kaynak.indexOf('export const odemeBaslatmaLimiter'));
  assert.ok(blok, 'odemeBaslatmaLimiter tanımı yok');
  const govde = blok.slice(0, blok.indexOf('});') + 3);
  assert.match(govde, /keyGenerator/, 'ödeme kovası JWT anahtarlı değil');
  assert.match(govde, /req\.user\?\.sub/, 'anahtar JWT konusu değil');
  const max = Number(govde.match(/max:\s*(\d+)/)?.[1]);
  assert.ok(max >= 5 && max <= 30,
    `ödeme kovası ${max}/dk: 5'in altı kart reddi sonrası tekrar denemeyi keser, 30'un üstü kalıcı yan etkiyi frenlemez.`);
  assert.match(govde, /makeStore\('rl:odm:'\)/, 'ödeme kovası kendi Redis ön ekini kullanmıyor');
});

test('⚠️ ödeme kovasının ön eki BAŞKA bir kovayla paylaşılmıyor', () => {
  /* Aynı ön ek iki limitleyicide olursa sayaçlar karışır ve biri ötekinin
     trafiğiyle dolar; teşhisi zor bir arıza olurdu. */
  const kaynak = oku('middleware/rateLimiters.js');
  const onekler = [...kaynak.matchAll(/makeStore\('([^']+)'\)/g)].map((m) => m[1]);
  assert.equal(new Set(onekler).size, onekler.length, `çakışan Redis ön eki: ${onekler.join(', ')}`);
});
