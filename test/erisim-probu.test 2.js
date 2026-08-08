/**
 * ERİŞİM PROBU — karar motoru (services/probe/erisimProbu.js).
 *
 * Ağ YOK: `karar()` ve `siniflandir()` saf, testler sentetik örneklerle koşuyor.
 * Buradaki testlerin çoğu "yanlış pozitif üretmesin" diye var — probun ürüne
 * girmesinin tek şartı bu.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  siniflandir,
  ulkeDurumu,
  karar,
  rapor,
  icerikOzeti,
  MIN_GECERLI,
} from '../services/probe/erisimProbu.js';
import { cikislariCoz } from '../services/probe/torCikis.js';

const gecti = (ozet = 'aaa') => ({ status: 200, govde: '<h1>Merhaba</h1>', ozet });
const engel = () => ({ status: 403, govde: 'Forbidden' });
const cf = () => ({ status: 503, govde: '<title>Just a moment...</title>' });
const cokme = () => ({ hata: 'ETIMEDOUT' });
const n = (adet, f) => Array.from({ length: adet }, () => f());

test('siniflandir: ağ hatası ENGEL DEĞİL', () => {
  assert.equal(siniflandir({ hata: 'ETIMEDOUT' }), 'hata');
  assert.equal(siniflandir({}), 'hata');
  // 5xx site arızası; engel diye okunmamalı (503 hariç, o WAF'ta yaygın)
  assert.equal(siniflandir({ status: 500, govde: 'oops' }), 'hata');
});

test('siniflandir: 200 + challenge imzası "geçti" SAYILMAZ', () => {
  assert.equal(siniflandir({ status: 200, govde: '<title>Just a moment...</title>' }), 'challenge');
  assert.equal(siniflandir({ status: 403, govde: 'Attention Required! | Cloudflare' }), 'challenge');
  assert.equal(siniflandir({ status: 200, govde: 'Incapsula incident ID: 1-2' }), 'challenge');
});

test('siniflandir: temiz 2xx geçer, 403/429 engeldir', () => {
  assert.equal(siniflandir({ status: 200, govde: '<h1>ok</h1>' }), 'gecti');
  assert.equal(siniflandir({ status: 301, govde: '' }), 'gecti');
  assert.equal(siniflandir({ status: 403, govde: 'nope' }), 'engel');
  assert.equal(siniflandir({ status: 429, govde: 'slow down' }), 'engel');
});

test('ulkeDurumu: yetersiz geçerli örnek → belirsiz (engelli DEĞİL)', () => {
  const d = ulkeDurumu(n(MIN_GECERLI - 1, engel));
  assert.equal(d.durum, 'belirsiz');
});

test('ulkeDurumu: devrelerin hepsi çöktüyse belirsiz', () => {
  const d = ulkeDurumu(n(12, cokme));
  assert.equal(d.durum, 'belirsiz');
  assert.equal(d.gecerli, 0);
});

test('ulkeDurumu: çöken devreler ORANI BOZMAZ', () => {
  // 8 geçti + 20 çökme ⇒ oran 8/8 = açık; çökmeler paydaya girmemeli
  const d = ulkeDurumu([...n(8, gecti), ...n(20, cokme)]);
  assert.equal(d.durum, 'acik');
  assert.equal(d.gecerli, 8);
  assert.equal(d.oran, 1);
});

test('karar: ARANAN BULGU — bir ülke açık, biri kapalı → ulke-kurali', () => {
  const s = karar(gecti(), { de: n(8, engel), us: n(8, engel), nl: n(8, gecti) });
  assert.equal(s.karar, 'ulke-kurali');
  assert.deepEqual(s.acikUlkeler, ['nl']);
  assert.deepEqual(s.kapaliUlkeler.sort(), ['de', 'us']);
  assert.equal(s.guven, 'yuksek');
});

test('karar: tüm çıkışlar kapalı → sert-duvar', () => {
  const s = karar(gecti(), { de: n(8, engel), us: n(8, cf) });
  assert.equal(s.karar, 'sert-duvar');
});

test('karar: aynı ülkede karışık → degisken', () => {
  const s = karar(gecti(), { de: [...n(5, gecti), ...n(5, engel)] });
  assert.equal(s.karar, 'degisken');
});

test('karar: hepsi geçti → acik', () => {
  const s = karar(gecti('X'), { de: n(8, () => gecti('X')), us: n(8, () => gecti('X')) });
  assert.equal(s.karar, 'acik');
});

test('karar: geçiyor ama içerik farklı → farkli-icerik (cloaking şüphesi)', () => {
  const s = karar(gecti('BIZ'), { de: n(8, () => gecti('BASKA')), us: n(8, () => gecti('BASKA')) });
  assert.equal(s.karar, 'farkli-icerik');
});

test('karar: TEMEL ÖRNEK GEÇMEDİYSE karar verilmez', () => {
  // site bize de kapalı/çökük — "ülke kuralı" iddiası saçma olurdu
  const s = karar(engel(), { de: n(8, engel), us: n(8, gecti) });
  assert.equal(s.karar, 'belirsiz');
  assert.equal(s.sebep, 'temel-ornek-gecmedi');
});

test('karar: tüm devreler çöktüyse ENGELLİ DEMEZ', () => {
  const s = karar(gecti(), { de: n(20, cokme), us: n(20, cokme) });
  assert.equal(s.karar, 'belirsiz');
  assert.equal(s.sebep, 'yeterli-gecerli-ornek-yok');
});

test('karar: tek ülke tek başına ülke-kuralı İDDİA EDEMEZ', () => {
  const s = karar(gecti(), { de: n(8, engel) });
  assert.equal(s.karar, 'sert-duvar'); // "ulke-kurali" değil — ayrışma yok
  assert.equal(s.guven, 'dusuk');      // tek ülke ⇒ güven düşük
});

test('rapor: hiçbir cümle GPTBot engelleniyor İDDİA ETMEZ', () => {
  const durumlar = [
    karar(gecti(), { de: n(8, engel), nl: n(8, gecti) }),
    karar(gecti(), { de: n(8, engel), us: n(8, engel) }),
    karar(gecti(), { de: [...n(5, gecti), ...n(5, engel)] }),
    karar(gecti('A'), { de: n(8, () => gecti('B')), us: n(8, () => gecti('B')) }),
    karar(gecti('A'), { de: n(8, () => gecti('A')), us: n(8, () => gecti('A')) }),
    karar(gecti(), { de: n(20, cokme) }),
  ];
  for (const s of durumlar) {
    const c = rapor(s).toLowerCase();
    assert.ok(c.length > 20, 'rapor cümlesi boş olmamalı');
    for (const yasak of ['gptbot', 'claudebot', 'perplexitybot', 'engelliyor musunuz']) {
      assert.ok(!c.includes(yasak), `rapor "${yasak}" iddia etmemeli: ${c}`);
    }
  }
});

test('icerikOzeti: boşluk/büyüklük gürültüsü aynı özeti verir', () => {
  assert.equal(icerikOzeti('  Merhaba   DÜNYA '), icerikOzeti('merhaba dünya'));
  assert.equal(icerikOzeti(''), null);
});

test('cikislariCoz: bozuk girdiyi sessizce eler', () => {
  assert.deepEqual(cikislariCoz('de=tor-eu:9050,us=tor-us:9050'), {
    de: 'tor-eu:9050',
    us: 'tor-us:9050',
  });
  assert.deepEqual(cikislariCoz('almanya=tor:9050'), {}); // 2 harfli olmalı
  assert.deepEqual(cikislariCoz('de=tor-eu'), {});        // port şart
  assert.deepEqual(cikislariCoz(''), {});
  assert.deepEqual(cikislariCoz(null), {});
});
