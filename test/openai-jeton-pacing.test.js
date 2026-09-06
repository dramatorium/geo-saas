/**
 * OpenAI motoru jeton bütçesine GERÇEKTEN uyuyor mu.
 *
 * ⚠️⚠️ DAVRANIŞLA ÖLÇÜLÜYOR. Kaynakta `butceyeUy(` arayan bir nöbetçi, çağrı
 *    bağlanmış ama hiç iş görmüyorken de yeşil kalırdı. Burada sahte bir OpenAI
 *    kuruluyor: gerçek 45.000 TPM sınırını taklit ediyor ve bütçe aşılırsa 429
 *    döndürüyor. Yani test, düzeltme olmadan KIRMIZI olmak zorunda.
 *
 * ⚠️ İçe aktarma DİNAMİK: `test/setup.js` API anahtarlarını boşaltıyor ve
 *    `config/env.js` yükte donuyor; statik import'ta motor axios'a hiç gitmez.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';

process.env.OPENAI_API_KEY = 'test-anahtar';

const axios = (await import('axios')).default;
const openai = (await import('../services/citation/engines/openai.js')).default;

const TPM = 45_000;
const MALIYET = 17_500;

/** Gerçek sınırı taklit eden OpenAI: pencere dolarsa 429 atar. */
function sahteOpenAI() {
  const durum = { cagri: 0, redded429: 0, pencereBasi: 0, harcanan: 0, saat: 0 };
  axios.defaults.adapter = async () => {
    durum.cagri += 1;
    // pencere 60 sn
    if (durum.saat - durum.pencereBasi >= 60_000) {
      durum.pencereBasi = durum.saat;
      durum.harcanan = 0;
    }
    if (durum.harcanan + MALIYET > TPM) {
      durum.redded429 += 1;
      const err = new Error('Rate limit reached for gpt-5-search-api');
      err.response = {
        status: 429, data: { error: { code: 'rate_limit_exceeded' } },
        headers: {
          'x-ratelimit-remaining-tokens': '0',
          'x-ratelimit-reset-tokens': `${((durum.pencereBasi + 60_000 - durum.saat) / 1000).toFixed(3)}s`,
        },
      };
      throw err;
    }
    durum.harcanan += MALIYET;
    durum.saat += 8_000; // olculen cagri suresi
    return {
      status: 200,
      data: {
        choices: [{ message: { content: 'Test Marka iyidir', annotations: [] } }],
        usage: { total_tokens: MALIYET },
      },
      headers: {
        'x-ratelimit-limit-tokens': String(TPM),
        'x-ratelimit-remaining-tokens': String(TPM - durum.harcanan),
        'x-ratelimit-reset-tokens': `${((durum.pencereBasi + 60_000 - durum.saat) / 1000).toFixed(3)}s`,
      },
    };
  };
  return durum;
}

test('⚠️⚠️ 15 çağrılık tarama 429 YEMEDEN tamamlanıyor (bütçeye uyuluyor)', async () => {
  const onceki = axios.defaults.adapter;
  const durum = sahteOpenAI();
  try {
    for (let i = 0; i < 15; i += 1) {
      const r = await openai.runQuery('test sorgu', {
        locale: 'tr',
        /* `butceBekle: true` KUYRUK yolunu taklit ediyor. Bekleme artık yalnız
           bu bayrakla yapılıyor; senkron HTTP uçları (generate.js üzerinden)
           bayrağı geçmiyor ve asılmıyor. Gerekçe engines/openai.js içinde. */
        butceBekle: true,
        // Uyku enjekte: sahte saat ilerletiliyor, test gercekten uyumuyor.
        uyku: async (ms) => { durum.saat += ms; },
      });
      assert.ok(r.answer, `${i + 1}. cagri cevapsiz dondu`);
    }
  } finally {
    axios.defaults.adapter = onceki;
  }
  assert.equal(durum.redded429, 0,
    `${durum.redded429} kez 429 yendi: butce kapisi calismiyor, motor komple duserdi`);
  assert.equal(durum.cagri, 15, 'her sorgu tam bir kez gonderilmeli');
});

/* ══════════════ bug avı bulguları (2026-09-07) ══════════════ */

test('⚠️⚠️ 429 YANITINDAN DA ÖĞRENİYOR: ikinci çağrı sağlayıcının dediği kadar bekliyor', async () => {
  /* Bütçe yalnız BAŞARI yolunda güncelleniyordu; bir kez 429 yenince mekanizma
     körleşiyor ve bayat "kalan" değeriyle kapalı pencereye üst üste çağrı
     atıyordu. Oysa sınır bilgisi 429 yanıtının BAŞLIKLARINDA da geliyor. */
  const onceki = axios.defaults.adapter;
  let cagri = 0;
  axios.defaults.adapter = async () => {
    cagri += 1;
    if (cagri === 1) {
      return {
        status: 200,
        data: { choices: [{ message: { content: 'ok', annotations: [] } }], usage: { total_tokens: 17500 } },
        headers: { 'x-ratelimit-remaining-tokens': '27500', 'x-ratelimit-reset-tokens': '52s' },
      };
    }
    const err = new Error('Rate limit reached');
    err.response = {
      status: 429, data: { error: { code: 'rate_limit_exceeded' } },
      headers: { 'x-ratelimit-remaining-tokens': '0', 'x-ratelimit-reset-tokens': '41s' },
    };
    throw err;
  };
  const uykular = [];
  try {
    await openai.runQuery('a', { locale: 'tr', butceBekle: true, uyku: async (ms) => { uykular.push(ms); } });
    await openai.runQuery('b', { locale: 'tr', butceBekle: true, uyku: async (ms) => { uykular.push(ms); } })
      .catch(() => {});
    await openai.runQuery('c', { locale: 'tr', butceBekle: true, uyku: async (ms) => { uykular.push(ms); } })
      .catch(() => {});
  } finally {
    axios.defaults.adapter = onceki;
  }
  assert.ok(uykular.length > 0,
    '429 sonrası hiç beklenmedi: bütçe 429 yanıtından öğrenmiyor');
  assert.ok(uykular.some((ms) => ms > 40_000),
    `sağlayıcı 41 sn beklet dedi, beklenen süreler: ${JSON.stringify(uykular)}`);
});

test('⚠️⚠️ BEKLEME YALNIZ KUYRUK YOLUNDA: `butceBekle` yoksa hiç uyunmuyor', async () => {
  /* Bu motor `services/llm/generate.js` üzerinden SENKRON HTTP uçlarında da
     çağrılıyor (`POST /:id/discover-competitors`). Orada 60 saniyelik bir
     bekleme, kuyruk için tasarlanmış bir mekanizmanın müşterinin isteğini
     asması demekti. */
  const onceki = axios.defaults.adapter;
  axios.defaults.adapter = async () => ({
    status: 200,
    data: { choices: [{ message: { content: 'ok', annotations: [] } }], usage: { total_tokens: 17500 } },
    headers: { 'x-ratelimit-remaining-tokens': '0', 'x-ratelimit-reset-tokens': '60s' },
  });
  let uyundu = false;
  try {
    // Butceyi doldur (kuyruk yolu), sonra istek yolundan cagir.
    await openai.runQuery('dolduran', { locale: 'tr', butceBekle: true, uyku: async () => {} });
    await openai.runQuery('istek yolu', { locale: 'tr', uyku: async () => { uyundu = true; } });
  } finally {
    axios.defaults.adapter = onceki;
  }
  assert.equal(uyundu, false,
    'istek yolunda bütçe beklemesi çalıştı: senkron uç bir dakikaya kadar asılır');
});

test('⚠️ istek yolu ÖĞRENMEYE devam ediyor (beklemeyi kapatmak ölçümü kör bırakmaz)', () => {
  const kaynak = readFileSync(path.join(process.cwd(), 'services/citation/engines/openai.js'), 'utf8');
  const kodsuz = kaynak.replace(/\/\*[\s\S]*?\*\//g, '');
  const bekle = (kodsuz.match(/butceyeUy\(/g) || []).length;
  const ogren = (kodsuz.match(/guncelle\(jetonButcesi/g) || []).length;
  assert.equal(bekle, 1, 'birden fazla bekleme noktası var');
  assert.equal(ogren, 2, `öğrenme ${ogren} yerde; başarı VE 429 yollarında olmalı`);
});
