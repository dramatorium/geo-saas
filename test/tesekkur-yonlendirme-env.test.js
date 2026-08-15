/**
 * `BILLING_RESULT_URL` ÜRETİMDE `/dashboard`, BAŞARILI DÖNÜŞ YİNE DE `/tesekkur`.
 *
 * ⚠️⚠️ NEDEN AYRI DOSYA: `config/env.js` değerleri import anında bir kez okuyup
 *    donduruyor. Ortam değişkenini `import`lardan SONRA atamak hiçbir şeyi
 *    değiştirmez (ESM'de import'lar hoist edilir ve önce çalışır). O yüzden bu
 *    dosyada TÜM import'lar dinamik: atama önce yapılıyor, modül sonra
 *    yükleniyor. Aynı dosyada statik bir uygulama import'u olsaydı test sessizce
 *    yanlış ortamı ölçerdi.
 *
 * ⚠️ Testin kilitlediği kural: env'in YOLU (`/dashboard`) yok sayılır, HOST'u
 *    korunur. Kullanıcı üretimdeki env'i değiştiremiyor; kod ona rağmen doğru
 *    sayfaya gitmek zorunda.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';

process.env.BILLING_RESULT_URL = 'https://ornek.test/dashboard';

const { tesekkurAdresi } = await import('../controllers/billingController.js');

test('başarılı dönüş env "/dashboard" derken bile /tesekkur adresine gider', () => {
  const adres = tesekkurAdresi('JETON123');
  assert.equal(adres, 'https://ornek.test/tesekkur?jeton=JETON123');
  assert.ok(!adres.includes('/dashboard'), 'env\'deki yol taşınmamalı');
});

test('host env\'den korunuyor (yanlış alan adına dönüş = dönüşüm etiketi başka origin\'de)', () => {
  assert.ok(tesekkurAdresi(null).startsWith('https://ornek.test/'));
});

test('başarısız/beklemede dalları env\'in TAM adresini kullanmaya devam ediyor', async () => {
  /* ⚠️ Bu dal bilerek DEĞİŞMEDİ: panel `?status=` parametresini okuyup kullanıcıyı
     ödeme adımında tutuyor (`public/app.js` → odemeSonucParametresi). Teşekkür
     işi yalnız BAŞARILI dalı taşıdı; burası kırılırsa başarısız ödeme sessizce
     panele düşer ve kullanıcı ne olduğunu anlamaz. */
  const { iyzicoCallback } = await import('../controllers/billingController.js');
  const yanit = {
    kod: null, adres: null, govde: null,
    status(k) { yanit.kod = k; return yanit; },
    json(g) { yanit.govde = g; return yanit; },
    type() { return yanit; },
    send(g) { yanit.govde = g; return yanit; },
    redirect(kod, adres) { yanit.kod = kod; yanit.adres = adres; return yanit; },
  };
  // Jetonsuz çağrı → `processIyzicoCallback` 400 fırlatır → "pending" dalı.
  await iyzicoCallback({ body: {}, query: {} }, yanit);
  assert.equal(yanit.kod, 303);
  assert.equal(yanit.adres, 'https://ornek.test/dashboard?status=pending');
});
