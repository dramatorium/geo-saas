import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const script = readFileSync(new URL('../landing/public/maket/soz.js', import.meta.url), 'utf8');

function kur() {
  const olaylar = {};
  const ic = { style: {} };
  const parcalar = Object.fromEntries([
    '.soz-sahne', '.soz-doku', '.soz-ic', '.soz-goz', '.soz-ayrac', '.soz-p',
  ].map((ad) => [ad, { style: {} }]));
  parcalar['.soz-ic'] = ic;
  const kok = {
    offsetHeight: 1600,
    getBoundingClientRect: () => ({ top: -800 }),
    querySelector: (ad) => parcalar[ad] || null,
    querySelectorAll: () => [],
  };
  let ustPay = '0px';
  const media = { matches: false, addEventListener() {} };
  const pencere = {
    innerHeight: 1000,
    matchMedia: () => media,
    getComputedStyle: () => ({ marginTop: ustPay }),
    addEventListener: (ad, fn) => { olaylar[ad] = fn; },
  };
  runInNewContext(script, {
    window: pencere,
    document: {
      getElementById: () => kok,
      querySelector: () => ({}),
      addEventListener() {},
      hidden: false,
    },
    navigator: {},
    location: { search: '?soz=0.85' },
    requestAnimationFrame: (fn) => fn(),
  });
  return {
    opacity: () => Number(ic.style.opacity),
    ortuDegistir: (deger) => { ustPay = deger; olaylar.resize(); },
  };
}

test('söz çıkışı örtü kalkınca geç başlar ve ekran değişince yeniden ölçülür', () => {
  const sahne = kur();
  assert.equal(sahne.opacity(), 1, 'örtüsüz düzende metin erken soluyor');
  sahne.ortuDegistir('-1000px');
  assert.ok(sahne.opacity() < 1, 'örtülü düzende metin örtünün altına giriyor');
  sahne.ortuDegistir('0px');
  assert.equal(sahne.opacity(), 1, 'örtü kalkınca metin yeniden görünür olmalı');
});
