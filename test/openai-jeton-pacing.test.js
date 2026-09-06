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
