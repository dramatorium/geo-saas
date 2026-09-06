/**
 * HER MOTOR KAYNAĞI NEREDEN ALIYOR.
 *
 * ⚠️⚠️ NEDEN VAR (09-06 bulgusu). `services/citation/detect.js` içinde
 *    `cited = sources.some(...)`, yani ürünün "en güçlü sinyal" dediği ölçüm
 *    TAMAMEN kaynak listesine bağlı. Bir motor kaynak döndüremiyorsa o motorun
 *    atıf oranı yapısal olarak HER ZAMAN sıfırdır ve bu hiçbir yerde
 *    görünmez: motor "çalışıyor", cevap veriyor, skor üretiyor.
 *
 * ⚠️⚠️ GROK TAM OLARAK BU DURUMDA. `services/citation/engines/grok.js` xAI'nin
 *    canlı aramasını açan `search_parameters` alanını HİÇ göndermiyor; xAI'de
 *    canlı arama opt-in ve gönderilmezse yanıtta `citations` dönmüyor. Aynı
 *    dosya `data.citations` okuyor ve `providesSources: true` diyor: kaynak
 *    çıkarma kodu canlı arama İÇİN yazılmış ama istek onu hiç istemiyor.
 *    Ölçtüğü şey modelin eğitim hafızası, canlı web değil.
 *
 * ⚠️ BU TEST GROK'U KIRMIZI YAPMIYOR, GÖRÜNÜR YAPIYOR. Düzeltme bir MALİYET
 *    kararı (xAI canlı aramayı kaynak başına faturalandırıyor) ve karar
 *    kullanıcınındır. Karar verilene kadar boşluk aşağıdaki tabloda yazılı
 *    duruyor; yeni bir motor mekanizmasız eklenirse test KIRMIZI döner.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const KOK = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIZIN = path.join(KOK, 'services/citation/engines');
const oku = (d) => readFileSync(path.join(DIZIN, d), 'utf8');
const yorumsuz = (s) => s.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/^\s*\/\/.*$/gm, ' ');

/**
 * Her motorun kaynağı NASIL elde ettiği.
 *
 * `desen`: motorun kaynak üretmesini sağlayan mekanizmanın kaynak koddaki izi.
 * `bekleniyor: false` = mekanizma YOK ve bu bilinen bir boşluk (gerekçesiyle).
 */
const MEKANIZMA = Object.freeze({
  'gemini.js': {
    motor: 'gemini',
    nasil: 'Google Search grounding açık (`grounding: true`)',
    desen: /grounding:\s*true/,
  },
  'claude.js': {
    motor: 'claude',
    nasil: 'Messages API `web_search` sunucu aracı gönderiliyor',
    desen: /tools:\s*\[\s*WEB_SEARCH_TOOL\s*\]/,
  },
  'perplexity.js': {
    motor: 'perplexity',
    nasil: 'Sağlayıcı zaten arama motoru; `search_results`/`citations` doğal olarak dönüyor',
    desen: /search_results/,
  },
  'copilot.js': {
    motor: 'copilot',
    nasil: 'SerpApi `engine=bing` gerçek arama sonucundan okunuyor',
    desen: /engine:\s*'bing'/,
  },
  'aiMode.js': {
    motor: 'ai_mode',
    nasil: 'SerpApi `engine=google_ai_mode` gerçek arama sonucundan okunuyor',
    desen: /google_ai_mode/,
  },
  'aiOverview.js': {
    motor: 'ai_overview',
    nasil: 'SerpApi Google AI Overview bloğundan okunuyor',
    desen: /SERPAPI_BASE_URL/,
  },
  'openai.js': {
    motor: 'openai',
    nasil: 'Arama destekli MODEL seçiliyor (`OPENAI_MODEL`, varsayılan `gpt-5-search-api`); kaynaklar `url_citation` ek açıklamalarından',
    desen: /url_citation/,
  },
  'grok.js': {
    motor: 'grok',
    nasil: 'xAI canlı araması açıkça isteniyor (`search_parameters`, `mode: on`)',
    desen: /search_parameters/,
  },
});

/** Kayıt dosyası dışındaki motor adaptörleri. */
const ADAPTORLER = readdirSync(DIZIN).filter((f) => f.endsWith('.js') && f !== 'index.js');

test('nöbetçi bütün adaptörleri geziyor (yeni motor listeden kaçamaz)', () => {
  assert.ok(ADAPTORLER.length >= 8, `adaptör bulunamadı (${ADAPTORLER.length})`);
  for (const dosya of ADAPTORLER) {
    assert.ok(Object.hasOwn(MEKANIZMA, dosya),
      `${dosya}: kaynak mekanizması tabloda yazılı değil. Bir motorun kaynak `
      + 'döndüremediği hiçbir yerde görünmez: cevap verir, skor üretir, atıf oranı '
      + 'sessizce sıfır kalır.');
  }
  for (const dosya of Object.keys(MEKANIZMA)) {
    assert.ok(ADAPTORLER.includes(dosya), `tabloda olmayan dosya: ${dosya}`);
  }
});

test('⚠️⚠️ KAYNAK MEKANİZMASI OLDUĞU YAZILAN HER MOTORDA GERÇEKTEN VAR', () => {
  for (const [dosya, m] of Object.entries(MEKANIZMA)) {
    if (m.bekleniyor === false) continue;
    const kod = yorumsuz(oku(dosya));
    assert.match(kod, m.desen,
      `${m.motor}: tabloda "${m.nasil}" yazıyor ama kaynak kodda izi yok. `
      + 'Mekanizma kalkarsa bu motorun atıf oranı sessizce sıfırlanır.');
  }
});

test('⚠️⚠️ MEKANİZMASIZ MOTOR KALMADI', () => {
  /* ⚠️ Bu test bir boşluğu SAYIYOR. 09-06'da tek boşluk Grok'tu (canlı arama
     istenmiyordu) ve kapatıldı. Sayı sıfırdan büyürse, "bir motor daha
     sessizce sıfır atıf üretiyor" durumu görünür oluyor. */
  const bosluklu = Object.entries(MEKANIZMA).filter(([, m]) => m.bekleniyor === false);
  assert.deepEqual(bosluklu.map(([d]) => d), [],
    'Kaynak mekanizması olmayan motor var; o motorun atıf oranı yapısal olarak sıfır.');
});

test('⚠️⚠️ `cited` TAMAMEN KAYNAK LİSTESİNE BAĞLI (boşluğun neden ağır olduğu)', () => {
  /* Bu iddia, yukarıdaki tablonun neden önemli olduğunu kilitliyor: kaynak
     yoksa atıf ölçümü yapısal olarak imkânsız, "ölçüldü ve sıfır" değil. */
  const detect = yorumsuz(readFileSync(path.join(KOK, 'services/citation/detect.js'), 'utf8'));
  assert.match(detect, /const cited = Boolean\(domain\) && sources\.some\(/,
    '`cited` artık kaynak listesinden türemiyor; motor tablosunun gerekçesi yenilenmeli');
});

/* ═══════════ GROK CANLI ARAMASI (09-06 düzeltmesi) ═══════════ */

test('⚠️⚠️ GROK CANLI ARAMAYI AÇIKÇA İSTİYOR', async () => {
  /* xAI'de canlı arama OPT-IN; gönderilmezse Grok web'e hiç bakmıyor ve
     `citations` dönmüyor. Kaynak çıkarma kodu canlı arama İÇİN yazılmıştı ama
     istek onu hiç istemiyordu. */
  const axios = (await import('axios')).default;
  const { default: grok } = await import('../services/citation/engines/grok.js');

  let govde = null;
  const asil = axios.post;
  axios.post = async (_url, b) => { govde = b; throw new Error('ağ yok'); };
  try { await grok.runQuery('deneme sorgusu'); } catch { /* ağ yok, gövde yeter */ }
  axios.post = asil;

  assert.ok(govde, 'istek gövdesi kurulmadı');
  assert.ok(govde.search_parameters, 'canlı arama istenmiyor; atıf ölçümü yapısal olarak imkânsız');
  /* ⚠️ `on`, `auto` DEĞİL: `auto`da arama yapılıp yapılmayacağına model karar
     veriyor ve aynı sorgu bir koşuda arayıp diğerinde aramazsa iki tarama
     KIYASLANAMAZ olur. Bu ürünün tek ayırt edici iddiası kıyaslanabilirlik. */
  assert.equal(govde.search_parameters.mode, 'on', 'arama kipi ölçümü kıyaslanamaz kılıyor');
  assert.ok(Number.isInteger(govde.search_parameters.max_search_results),
    'kaynak tavanı yok; xAI kaynak başına faturalandırıyor');
  assert.ok(govde.search_parameters.max_search_results <= 30, 'kaynak tavanı çok yüksek');
});

test('⚠️⚠️ ARAMA KİPİ ÖLÇÜM KÜNYESİNE YAZILIYOR', async () => {
  /* Canlı aramayı açıp kapamak, model sürümünü değiştirmekle aynı ağırlıkta:
     kapalı kipte motor kendi hafızasından cevap veriyor. Künyede iz kalmazsa
     bu fark sessizce "skor düştü" diye okunur; bu depoda aynı tuzağa motor
     SETİ değişiminde bir kez düşüldü. */
  const { default: grok } = await import('../services/citation/engines/grok.js');
  const { motorKunyeleri } = await import('../services/citation/protokol.js');

  assert.equal(grok.surum().arama, 'canli');
  const kunye = motorKunyeleri([grok]);
  assert.equal(kunye.grok.arama, 'canli', 'künye arama kipini taşımıyor');
  assert.equal(kunye.grok.model, 'grok-4.3');
});

test('⚠️⚠️ `providesSources` BEYANI KİPE BAĞLI (sabit `true` değil)', async () => {
  /* Canlı arama kapatılırsa motor kaynak DÖNDÜREMEZ; sabit `true` yazmak
     atıf ölçümünü "yapıldı ve sıfır" gibi okutuyordu. */
  const kod = oku('grok.js');
  assert.match(kod, /get providesSources\(\)/, 'beyan sabit; kip değişince yalan olur');
  assert.match(kod, /Boolean\(env\.XAI_LIVE_SEARCH\)/, 'beyan arama kipinden türemiyor');
});
