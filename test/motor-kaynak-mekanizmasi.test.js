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
    nasil: 'YOK. `search_parameters` gönderilmiyor, yani xAI canlı arama kapalı; '
      + '`citations` hiç dönmüyor ve bu motorun atıf oranı yapısal olarak sıfır.',
    /* ⚠️⚠️ BİLİNEN BOŞLUK, KARAR BEKLİYOR. Açmak xAI'de kaynak başına ücret
       demek; kapalı bırakmak `providesSources` beyanını yalanlıyor. */
    bekleniyor: false,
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

test('⚠️⚠️ MEKANİZMASIZ MOTORLAR TABLODA GEREKÇESİYLE YAZILI', () => {
  /* Boşluğun kendisi bir bulgu; nöbetçinin işi onu görünür tutmak. Boşluk
     kapandığında `bekleniyor` alanı silinmeli ve üstteki test devreye girmeli. */
  const bosluklu = Object.entries(MEKANIZMA).filter(([, m]) => m.bekleniyor === false);
  for (const [dosya, m] of bosluklu) {
    assert.ok(m.nasil.length > 40, `${dosya}: boşluğun gerekçesi yazılmamış`);
    const kod = yorumsuz(oku(dosya));
    assert.ok(!m.desen.test(kod),
      `${m.motor}: mekanizma ARTIK VAR ama tablo hâlâ "yok" diyor; `
      + '`bekleniyor: false` satırını sil.');
  }
  /* Bugünkü tek boşluk Grok. Sayı artarsa bu satır kırmızıya döner ve
     "birkaç motor daha sessizce sıfır atıf üretiyor" durumu görünür olur. */
  assert.equal(bosluklu.length, 1, `mekanizmasız motor sayısı ${bosluklu.length}; beklenen 1 (grok)`);
  assert.equal(bosluklu[0][0], 'grok.js');
});

test('⚠️⚠️ `cited` TAMAMEN KAYNAK LİSTESİNE BAĞLI (boşluğun neden ağır olduğu)', () => {
  /* Bu iddia, yukarıdaki tablonun neden önemli olduğunu kilitliyor: kaynak
     yoksa atıf ölçümü yapısal olarak imkânsız, "ölçüldü ve sıfır" değil. */
  const detect = yorumsuz(readFileSync(path.join(KOK, 'services/citation/detect.js'), 'utf8'));
  assert.match(detect, /const cited = Boolean\(domain\) && sources\.some\(/,
    '`cited` artık kaynak listesinden türemiyor; motor tablosunun gerekçesi yenilenmeli');
});
