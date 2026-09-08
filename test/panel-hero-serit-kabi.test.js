/**
 * HERO ALTI ŞERİTLERİ İÇERİKLE AYNI KUTUDA MI.
 *
 * ⚠️⚠️ NEDEN VAR (2026-09-08, kullanıcı: "sağda ve solda boşluk yok ki").
 *    `#ovScanStatus` (tarama şeridi) ve `#ovShareResult` (rapor adresi)
 *    `.greet`in KARDEŞİ ve `.hero`nun yatay dolgusu YOK
 *    (`padding: 26px 0 22px`). İkisi de kenardan kenara uzanıyordu: tarayıcıda
 *    ölçüldü, şerit x=0 ve 1280px genişlikteydi, oysa kartlar 31px içeriden
 *    başlıyor. Sapma SESSİZDİ; hiçbir test hizayı ölçmüyordu.
 *
 * ⚠️ ÖLÇÜT "KUTU AYNI MI", piksel değil: `--maxw` ya da 26px değişirse üç kap
 *    (`.greet`, `.cols`, `.hero-serit`) birlikte değişmeli.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const HTML = readFileSync(new URL('../public/app.html', import.meta.url), 'utf8');
const PANEL = readFileSync(new URL('../panel/05-genel-bakis.js', import.meta.url), 'utf8');

/** Bir CSS kuralının gövdesini döndürür. */
function kural(secici) {
  const i = HTML.indexOf(secici);
  assert.ok(i > 0, `${secici} kuralı bulunamadı`);
  const bas = HTML.indexOf('{', i);
  const son = HTML.indexOf('}', bas);
  assert.ok(son > bas, `${secici} gövdesi okunamadı`);
  return HTML.slice(bas + 1, son);
}

/** Kutu özelliklerini (kap genişliği + yatay dolgu) çıkarır. */
function kutu(govde) {
  const maxw = govde.match(/max-width:\s*([^;]+);/);
  const pad = govde.match(/padding:\s*([^;]+);/);
  return {
    maxw: maxw ? maxw[1].trim() : null,
    yatayDolgu: pad ? pad[1].trim().split(/\s+/).slice(-1)[0] : null,
  };
}

test('⚠️⚠️ ŞERİT KABI İÇERİKLE AYNI KUTUDA (kenardan kenara uzamıyor)', () => {
  const serit = kutu(kural('.okp .hero-serit{'));
  const cols = kutu(kural('.okp .cols{'));
  const greet = kutu(kural('.okp .greet{'));

  assert.equal(serit.maxw, cols.maxw,
    `şerit kabı ${serit.maxw}, içerik kabı ${cols.maxw}: hizalar ayrışmış`);
  assert.equal(serit.yatayDolgu, cols.yatayDolgu,
    `şerit yatay dolgusu ${serit.yatayDolgu}, içerik ${cols.yatayDolgu}`);
  /* Üçüncü kap da aynı: hero başlığıyla şerit aynı çizgide başlamalı. */
  assert.equal(serit.maxw, greet.maxw);
  assert.equal(serit.yatayDolgu, greet.yatayDolgu);
});

test('⚠️⚠️ İKİ ŞERİT DE KABI TAŞIYOR (biri unutulmasın)', () => {
  /* Rapor adresi kutusu aynı yerde ve aynı sorundaydı; birini düzeltip
     diğerini bırakmak iki farklı hizaya yol açardı. */
  for (const id of ['ovScanStatus', 'ovShareResult']) {
    const m = PANEL.match(new RegExp(`<div id="${id}"[^>]*>`));
    assert.ok(m, `${id} kabı bulunamadı`);
    assert.match(m[0], /class="[^"]*hero-serit/,
      `${id} kabı içerik kutusunu taşımıyor: kenardan kenara uzar`);
  }
});

test('⚠️ hero YATAY DOLGU TAŞIMIYOR (kutu çocuklarda, bu varsayım kilitli)', () => {
  /* Şeritler kendi kutularını taşımak ZORUNDA, çünkü hero'nun yatay dolgusu
     yok. Hero'ya dolgu eklenirse çocuklardaki kutu ÇİFT boşluk üretir; o gün
     bu test kırmızı verip kararın yeniden düşünülmesini söyler. */
  const hero = kural('.okp .hero{');
  const pad = hero.match(/padding:\s*([^;]+);/);
  assert.ok(pad, 'hero dolgusu okunamadı');
  const parcalar = pad[1].trim().split(/\s+/);
  const yatay = parcalar.length >= 2 ? parcalar[1] : parcalar[0];
  assert.equal(yatay, '0',
    `hero yatay dolgu kazanmış (${yatay}); çocuklardaki kutu ile çift boşluk oluşur`);
});

test('⚠️ tarama şeridi kompakt kaldı (dolgu geri büyümesin)', () => {
  /* Yükseklik 87px'ten 66px'e indirilmişti; dolgu sessizce geri büyürse
     ölçülen kazanç kaybolur. */
  const govde = kural('.okp .tr-serit{');
  const pad = govde.match(/padding:\s*(\d+)px\s+(\d+)px/);
  assert.ok(pad, 'şerit dolgusu okunamadı');
  assert.ok(Number(pad[1]) <= 10, `dikey dolgu ${pad[1]}px: şerit yeniden şişmiş`);
  assert.ok(Number(pad[2]) <= 14, `yatay dolgu ${pad[2]}px: şerit yeniden şişmiş`);
});
