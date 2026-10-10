/**
 * PLAN REFERANS ANAHTARLARI ŞEMADA TANIMLI OLMAK ZORUNDA.
 *
 * ⚠️⚠️ NEDEN VAR (2026-10-10 bulgusu). "Başlangıç Paketi" açıldığından beri
 *    satılamıyordu ve sebebi hiçbir yerde görünmüyordu: `config/plans.js`
 *    paketi `IYZICO_BASLANGIC_GIRIS_PLAN_REFERENCE` / `..._LISTE_...`
 *    anahtarlarına bağlıyordu ama `config/env.js` şeması bu iki anahtarı
 *    TANIMIYORDU. `env` nesnesi yalnız şemadaki anahtarları taşıyor, yani
 *    değer `.env`e yazılsa bile `undefined` kalıyor; `billingController`
 *    paketi "satın alınamaz" işaretliyor ve katalogda görünen paket ödeme
 *    adımında düşüyor.
 *
 * ⚠️ KUSUR SESSİZDİ ÜÇ KAT: `.env` doluydu, `plans.js` doğruydu, `process.env`
 *    değeri görüyordu. Yalnız şema eksikti ve hiçbir hata üretmiyordu.
 *
 * ⚠️ İDDİA KAYNAK METNİNE BAKIYOR, `env`İ İÇE AKTARMIYOR: `config/env.js`
 *    yüklenirken zorunlu değişkenleri doğrulıyor ve test ortamında patlayabilir.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { BILLING_PACKAGES } from '../config/plans.js';

const ENV_KAYNAK = readFileSync(new URL('../config/env.js', import.meta.url), 'utf8');

/** `plans.js`teki bütün plan referansı ortam anahtarı adları. */
function gerekenAnahtarlar() {
  const out = new Set();
  for (const pkg of Object.values(BILLING_PACKAGES)) {
    for (const alan of ['iyzicoGirisPlanRefEnv', 'iyzicoListePlanRefEnv']) {
      if (pkg[alan]) out.add(pkg[alan]);
    }
  }
  return [...out];
}

test('⚠️⚠️ her plan referansı anahtarı `config/env.js` şemasında TANIMLI', () => {
  const gereken = gerekenAnahtarlar();
  assert.ok(gereken.length >= 4,
    `beklenenden az anahtar bulundu (${gereken.length}): ayrıştırıcı sessizce boşalmış olabilir`);
  const eksik = gereken.filter((ad) => !new RegExp(`^\\s*${ad}:\\s*\\{`, 'm').test(ENV_KAYNAK));
  assert.deepEqual(eksik, [],
    'Bu anahtarlar `plans.js`te kullanılıyor ama `config/env.js` şemasında yok. '
    + 'Şemada olmayan anahtar `env` nesnesinde `undefined` kalır ve paket '
    + 'sessizce "satın alınamaz" olur (2026-10-10 Başlangıç Paketi vakası).');
});

test('⚠️ abonelik paketlerinin İKİSİ de (giriş + liste) tanımlı', () => {
  /* ⚠️ Yalnız giriş planı olsaydı müşteri indirimli abone olur ama 3. aydan
     sonra taşınacağı plan olmazdı; abonelik EXPIRED olup ödeme kesilirdi.
     Gerekçesi `billingController`daki `available` kapısında yazılı. */
  for (const [id, pkg] of Object.entries(BILLING_PACKAGES)) {
    if (pkg.billingType !== 'SUBSCRIPTION') continue;
    assert.ok(pkg.iyzicoGirisPlanRefEnv, `\`${id}\` giriş planı anahtarı taşımıyor`);
    assert.ok(pkg.iyzicoListePlanRefEnv, `\`${id}\` liste planı anahtarı taşımıyor`);
  }
});
