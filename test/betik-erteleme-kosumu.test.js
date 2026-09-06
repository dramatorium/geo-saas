/**
 * BETİK ERTELEME ÇAĞRI KATMANI nöbetçileri.
 *
 * ⚠️⚠️ NEDEN VAR. `services/coding/scriptRiski.js` yazıldı, test edildi,
 *    mutasyondan geçti; ama HİÇBİR YERDEN ÇAĞRILMIYORDU. `yama.js`te
 *    `SCRIPT_DEFER` yaması yoktu, yani `defer`i öneren de yazan da yoktu:
 *    motor yalnız kendi testinin gördüğü bir kütüphaneydi.
 *
 * ⚠️⚠️⚠️ ÜRÜNÜN EN RİSKLİ DEĞİŞİKLİK TÜRÜ. Kademe 2: yanlışsa SAYFA ÇALIŞMAZ.
 *    Bu dosyadaki iddialar üç kapıyı birden tutuyor: güvenli değilse öneri
 *    ÜRETİLMEZ, üretilen öneri `ONERILDI` açılır, uygulama insan onayı ister.
 */

import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import prisma from '../services/db/prisma.js';
import {
  betikErtelemeOner, sayfaOnerileri, SAYFA_BASI_TAVAN, SEBEP,
} from '../services/coding/betikErtelemeKosumu.js';
import { DURUM } from '../services/coding/degisiklik.js';
import { KADEME, POLITIKA } from '../services/coding/risk.js';

const KOK = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const T = 't-defer';

/** Ertelenmesi güvenli, bağımsız bir betik. */
const GUVENLI_KOD = 'window.__okamiSayac = (window.__okamiSayac || 0) + 1;';
const uzun = 'Bu sayfada yeterince metin var ve cumle devam ediyor. '.repeat(6);

function sayfa(betikler) {
  return `<!doctype html><html lang="tr"><head><title>T</title></head><body>`
    + `<main><h1>Başlık</h1><p>${uzun}</p></main>${betikler}</body></html>`;
}

beforeEach(async () => {
  prisma.__reset();
  await prisma.tenant.create({ data: { id: T, name: 'A', url: 'https://a.com', industryKeywords: [] } });
});

async function belge(adres = 'https://a.com/x') {
  await prisma.contentDocument.create({
    data: {
      id: `doc-${Math.random().toString(36).slice(2, 8)}`,
      tenantId: T, canonicalUrl: adres, canonicalUrlKey: adres.replace('https://', ''), isActive: true,
    },
  });
}

/* ───────────────── güvenlik kapıları ───────────────── */

test('⚠️⚠️ `document.write` KULLANAN BETİK İÇİN ÖNERİ ÜRETİLMİYOR', () => {
  /* `defer` eklenen bir `document.write` betiği sayfayı BOZAR: belge kapandıktan
     sonra yazmaya çalışır ve içeriğin üstüne biner. */
  const html = sayfa('<script src="/kotu.js"></script>');
  const r = sayfaOnerileri(html, { icerikler: { '/kotu.js': 'document.write("<div>x</div>");' } });
  assert.equal(r.degisiklikler.length, 0, 'document.write kullanan betiğe defer önerildi');
  assert.equal(r.atlanan[0].sebep, 'GUVENLI_DEGIL');
});

test('⚠️⚠️ GÖVDESİ OKUNAMAYAN BETİK "GÜVENLİ" SAYILMIYOR', () => {
  /* Ölçemedik ile güvenli AYNI ŞEY DEĞİL. İçerik verilmediğinde motor
     `ICERIK_OKUNAMADI` koyuyor ve bu katman onu güvensiz olarak okuyor. */
  const html = sayfa('<script src="/bilinmeyen.js"></script>');
  const r = sayfaOnerileri(html, { icerikler: {} });
  assert.equal(r.degisiklikler.length, 0, 'ölçülemeyen betiğe defer önerildi');
});

test('⚠️⚠️ ETKİSİZ DEĞİŞİKLİK ÖNERİLMİYOR (zaten ertelenmiş)', () => {
  /* Yapacak iş yokken öneri açmak, kullanıcıya olmayan bir iş göstermek. */
  const html = sayfa('<script defer src="/a.js"></script>');
  const r = sayfaOnerileri(html, { icerikler: { '/a.js': GUVENLI_KOD } });
  assert.equal(r.degisiklikler.length, 0, 'zaten ertelenmiş betiğe yeniden defer önerildi');
});

test('⚠️ satır içi betiğe defer önerilmiyor (hiçbir şey yapmaz)', () => {
  const html = sayfa(`<script>${GUVENLI_KOD}</script>`);
  const r = sayfaOnerileri(html, {});
  assert.equal(r.degisiklikler.length, 0);
  assert.equal(r.incelenen, 0, 'satır içi betik incelenen sayısına girdi');
});

/* ───────────────── güvenli aday ───────────────── */

test('⚠️⚠️ GÜVENLİ ADAY VARSA ÖNERİ ÜRETİLİYOR VE KADEME 2', () => {
  /* Kapıları sıkılaştırmanın bedeli, çalışan yolu kaybetmek olmamalı. */
  const html = sayfa('<script src="/guvenli.js"></script>');
  const r = sayfaOnerileri(html, { icerikler: { '/guvenli.js': GUVENLI_KOD } });

  assert.equal(r.degisiklikler.length, 1, `güvenli aday üretilemedi: ${JSON.stringify(r.atlanan)}`);
  const d = r.degisiklikler[0];
  assert.equal(d.tur, 'SCRIPT_DEFER');
  assert.equal(d.kademe, KADEME.YURUTME, 'en riskli tür daha düşük kademeye yazılmış');
  assert.equal(POLITIKA[d.kademe].insanOnayi, true, 'kademe insan onayı istemiyor');
  assert.equal(POLITIKA[d.kademe].topluUygulanabilir, false, 'kademe toplu uygulanabilir');
  assert.match(d.sonrasi, /defer/, 'değişiklik `defer` yazmıyor');
  assert.ok(d.hamEslesme, 'ham eşleşme yok; dize kanalında asla uygulanamaz');
  assert.ok(d.gerekce && d.gerekce.length > 40, 'gerekçe yazılmamış');
});

test('⚠️ sayfa başına tavan uygulanıyor', () => {
  /* ⚠️ Her betik AYRI global yazıyor: aynı globali yazan betikler motorun
     `GLOBAL_CAKISMASI` engeline takılıyor ve test tavanı değil o engeli
     ölçerdi (ilk yazımda tam bu oldu). */
  const betikler = Array.from({ length: SAYFA_BASI_TAVAN + 2 },
    (_, i) => `<script src="/s${i}.js"></script>`).join('');
  const icerikler = Object.fromEntries(
    Array.from({ length: SAYFA_BASI_TAVAN + 2 },
      (_, i) => [`/s${i}.js`, `window.__okamiSayac${i} = (window.__okamiSayac${i} || 0) + 1;`]),
  );
  const r = sayfaOnerileri(sayfa(betikler), { icerikler });
  assert.ok(r.degisiklikler.length <= SAYFA_BASI_TAVAN,
    `tavan aşıldı: ${r.degisiklikler.length} > ${SAYFA_BASI_TAVAN}`);
  assert.ok(r.atlanan.some((a) => a.sebep === 'TAVAN_DOLDU'), 'tavan sessizce uygulandı');
});

/* ───────────────── defter ───────────────── */

test('⚠️⚠️ ÜRETİLEN ÖNERİ `ONERILDI` OLARAK YAZILIYOR, UYGULANMIYOR', async () => {
  await belge();
  const html = sayfa('<script src="/guvenli.js"></script>');
  const r = await betikErtelemeOner({
    tenantId: T,
    htmlGetir: async () => html,
    betikGetir: async () => ({ status: 200, data: GUVENLI_KOD }),
  });

  assert.ok(r.yazilan >= 1, `deftere hiçbir şey yazılmadı: ${JSON.stringify(r)}`);
  const satirlar = await prisma.sayfaDegisikligi.findMany({ where: { tenantId: T } });
  for (const s of satirlar) {
    assert.equal(s.durum, DURUM.ONERILDI, 'öneri katmanı bir satırı uygulanmış yazmış');
    assert.equal(s.onaylayanId, null, 'öneri katmanı onay damgası basmış');
    assert.equal(s.kademe, KADEME.YURUTME);
    assert.equal(s.tur, 'SCRIPT_DEFER');
    assert.ok(s.oncesi && s.sonrasi, 'geri alınamayan satır yazılmış');
  }
});

test('⚠️⚠️ SAYFA ÇEKİLEMEDİĞİNDE "ERTELENECEK BETİK YOK" DENMİYOR', async () => {
  await belge();
  const r = await betikErtelemeOner({
    tenantId: T, htmlGetir: async () => null, betikGetir: async () => null,
  });
  assert.equal(r.uretilen, 0);
  assert.equal(r.sayfalar[0].durum, SEBEP.SAYFA_ALINAMADI, 'erişilemeyen sayfa ölçülmüş sayıldı');
});

test('⚠️ "inceledik ve aday yok" ile "hiç betik yok" ayrı bildiriliyor', async () => {
  await belge();
  const kotu = sayfa('<script src="/kotu.js"></script>');
  const r = await betikErtelemeOner({
    tenantId: T,
    htmlGetir: async () => kotu,
    betikGetir: async () => ({ status: 200, data: 'document.write("<div>x</div>");' }),
  });
  /* Betik var, incelendi, güvenli çıkmadı. */
  assert.equal(r.sebep, SEBEP.GUVENLI_ADAY_YOK);
  assert.ok(r.incelenen >= 1);

  prisma.__reset();
  await prisma.tenant.create({ data: { id: T, name: 'A', url: 'https://a.com', industryKeywords: [] } });
  await belge();
  const bos = await betikErtelemeOner({
    tenantId: T, htmlGetir: async () => sayfa(''), betikGetir: async () => null,
  });
  assert.equal(bos.sebep, SEBEP.BETIK_YOK, 'hiç betik yokken "aday yok" denildi');
});

test('⚠️ hiç belge yoksa uydurma sonuç dönmüyor', async () => {
  const r = await betikErtelemeOner({
    tenantId: T, htmlGetir: async () => sayfa(''), betikGetir: async () => null,
  });
  assert.equal(r.olculdu, false);
  assert.equal(r.sebep, SEBEP.SAYFA_YOK);
});

/* ───────────────── zincir ve yetki ───────────────── */

const oku = (p) => readFileSync(path.join(KOK, p), 'utf8');

test('⚠️⚠️ ZİNCİR KURULU: uç -> koşum -> analiz -> defter', () => {
  const kosum = oku('services/coding/betikErtelemeKosumu.js');
  assert.match(kosum, /from '\.\/scriptRiski\.js'/, 'analiz motoru çağrılmıyor');
  assert.match(kosum, /from '\.\/degisiklik\.js'/, 'defter çağrılmıyor');
  assert.match(oku('controllers/kodDegisikligiController.js'), /betikErtelemeOner/, 'controller koşumu çağırmıyor');
  assert.match(oku('routes/kodDegisikligi.js'),
    /router\.post\('\/:tenantId\/oner\/betik-erteleme'/, 'uç bağlı değil');
});

test('⚠️⚠️ BU KATMANIN UYGULAMA VE ONAY YETKİSİ YOK', () => {
  /* En riskli türü öneren bir modülün uygulama yolu açması, insan onayı
     kapısını baypas eden en kısa yol olurdu. */
  const kod = oku('services/coding/betikErtelemeKosumu.js')
    .replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
  for (const yasak of ['topluUygula', 'durumGecir', 'topluOnayla', 'geriAl', 'UYGULANDI', 'ONAYLI']) {
    assert.ok(!kod.includes(yasak), `öneri katmanı uygulama/onay yolu açmış (${yasak})`);
  }
});

test('⚠️ ikinci bir sayfa çekici kurulmadı (SSRF koruması tek yerde)', () => {
  const kod = oku('services/coding/betikErtelemeKosumu.js');
  assert.match(kod, /from '\.\.\/ssrfGuard\.js'/, 'SSRF korumalı çekici kullanılmıyor');
  const govde = kod.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
  for (const yasak of ['axios.get', 'fetch(', 'http.get']) {
    assert.ok(!govde.includes(yasak), `ikinci bir çekici var: ${yasak}`);
  }
});

/* ───────────────── betik gövdesi indirme ───────────────── */

test('⚠️⚠️ GÖVDE İNDİRİLMEZSE KOŞUM YAPISAL OLARAK HİÇBİR ŞEY ÜRETEMEZ', async () => {
  /* ⚠️ Bu nöbetçi kendi hatamdan doğdu: ilk yazımda koşum `icerikler`
     geçirmiyordu ve `deferGuvenliMi` gövdesi olmayan betiği `ICERIK_OKUNAMADI`
     ile güvensiz sayıyordu (doğru davranış). Sonuç, öneri üretemeyen bir
     öneri motoruydu: tam da bu turda kapatılan sınıfın kendisi. */
  await belge();
  const html = sayfa('<script src="/guvenli.js"></script>');

  const govdesiz = await betikErtelemeOner({
    tenantId: T,
    htmlGetir: async () => html,
    betikGetir: async () => null,          // indirme başarısız
  });
  assert.equal(govdesiz.uretilen, 0, 'gövdesiz betik güvenli sayıldı');

  const govdeli = await betikErtelemeOner({
    tenantId: T,
    htmlGetir: async () => html,
    betikGetir: async () => ({ status: 200, data: GUVENLI_KOD }),
  });
  assert.equal(govdeli.uretilen, 1, 'gövde indirilince bile öneri üretilemiyor');
});

test('⚠️ indirme haritası HAM `src` değeriyle anahtarlanıyor', async () => {
  /* `scriptRiski` betiği sayfadaki `src` değeriyle arıyor; çözülmüş mutlak
     adresle anahtarlamak haritayı işe yaramaz kılardı. */
  const { betikGovdeleriniIndir } = await import('../services/coding/betikErtelemeKosumu.js');
  const harita = await betikGovdeleriniIndir(
    [{ kaynak: '/js/a.js' }],
    { sayfaAdresi: 'https://a.com/sayfa', getirici: async () => ({ status: 200, data: GUVENLI_KOD }) },
  );
  assert.ok(Object.hasOwn(harita, '/js/a.js'), `harita anahtarları: ${Object.keys(harita).join(',')}`);
});

test('⚠️ indirme tavanı ve tekrar eleme uygulanıyor', async () => {
  const { betikGovdeleriniIndir, SAYFA_BASI_BETIK_INDIRME } = await import('../services/coding/betikErtelemeKosumu.js');
  let cagri = 0;
  const betikler = [
    ...Array.from({ length: SAYFA_BASI_BETIK_INDIRME + 5 }, (_, i) => ({ kaynak: `/s${i}.js` })),
    { kaynak: '/s0.js' },  // tekrar
  ];
  await betikGovdeleriniIndir(betikler, {
    sayfaAdresi: 'https://a.com/x',
    getirici: async () => { cagri += 1; return { status: 200, data: GUVENLI_KOD }; },
  });
  assert.ok(cagri < SAYFA_BASI_BETIK_INDIRME + 5, `tavan uygulanmadı (${cagri} istek)`);
});

test('⚠️⚠️ MOTOR DEĞİŞMEZİ: `etkisiz` OLAN HER SONUÇ AYNI ZAMANDA `guvenli: false`', async () => {
  /* ⚠️ Bu nöbetçi bir MUTASYON KAÇAĞINDAN doğdu: koşumdaki `|| sonuc.etkisiz`
     kontrolünü silmek hiçbir testi kırmıyordu, çünkü dal bugün hiç
     ateşlenmiyor. Dalı silmek yerine motorun değişmezini kilitliyorum:
     "sayfayı bozmaz" ile "hiçbir şey yapmaz" AYRI cümleler ve motor yarın
     ikisini ayırırsa (etkisiz ama güvenli), hiçbir şey yapmayan bir öneri
     kullanıcıya yapacak iş varmış gibi görünürdü. O gün bu test kırmızıya
     döner ve koşumdaki dal gerçekten çalışmaya başlar. */
  const { deferGuvenliMi } = await import('../services/coding/scriptRiski.js');
  const senaryolar = [
    ['zaten defer', '<script defer src="/a.js"></script>', { '/a.js': 'window.x=1;' }],
    ['async var', '<script async src="/b.js"></script>', { '/b.js': 'window.y=1;' }],
    ['satır içi', '<script>window.z=1;</script>', {}],
    ['modül', '<script type="module" src="/c.js"></script>', { '/c.js': 'window.w=1;' }],
  ];

  let etkisizGorulen = 0;
  for (const [ad, betik, icerikler] of senaryolar) {
    const html = sayfa(betik);
    const src = (betik.match(/src="([^"]+)"/) || [])[1];
    const r = deferGuvenliMi(html, src || 0, { icerikler });
    if (r.etkisiz) {
      etkisizGorulen += 1;
      assert.equal(r.guvenli, false,
        `${ad}: motor "etkisiz ama güvenli" dedi; koşumdaki ikinci kapı artık GEREKLİ ve `
        + 'o dalın davranışsal testi yazılmalı.');
    }
  }
  assert.ok(etkisizGorulen >= 3, `etkisiz senaryo bulunamadı (${etkisizGorulen}); nöbetçi boşa dönüyor`);
});
