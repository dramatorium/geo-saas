/**
 * Prototip kapısı (middleware/prototypeGate.js) — tasarım prototipleri YALNIZ LOKALDE.
 *
 * 08-02 kullanıcı isteği: "kaldır hepsini canlıdan · sadece lokal host".
 * Bu test o kararı KİLİTLER: prod'da `prototype-*` 404, başka her şey geçer;
 * lokalde hepsi geçer. Kural sessizce geri sızarsa test kırılır.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createPrototypeGate } from '../middleware/prototypeGate.js';

function run(gate, urlPath) {
  let status = null;
  let ended = false;
  let nextCalled = false;
  const req = { path: urlPath };
  const res = {
    status(c) { status = c; return res; },
    end() { ended = true; return res; },
  };
  gate(req, res, () => { nextCalled = true; });
  return { status, ended, nextCalled };
}

const PROTOTYPES = [
  '/prototype-story.html',
  '/prototype-answer.html',
  '/prototype-loop.html',
  '/prototype-story.js',
  '/prototype-answer.js',
  '/prototype-panel-demo.html',
  '/prototype-hybrid.html',   // 08-02 prototip 4 — desen gereği otomatik kapsanıyor
];

// Prototip OLMAYAN, canlıda çalışmaya devam etmesi gereken yollar.
const PUBLIC_PATHS = [
  '/',
  '/index.html',
  '/sss.html',
  '/kvkk.html',
  '/gizlilik.html',
  '/landing.js',
  '/img/clay-studio.webp',
  '/fonts/archivo-var-latin.woff2',
];

test('production: prototype-* 404 döner ve zincir DURUR', () => {
  const gate = createPrototypeGate('production');
  for (const p of PROTOTYPES) {
    const r = run(gate, p);
    assert.equal(r.status, 404, `${p} prod'da 404 dönmeli`);
    assert.equal(r.ended, true, `${p} yanıtı kapatılmalı`);
    assert.equal(r.nextCalled, false, `${p} statik katmana GEÇMEMELİ`);
  }
});

test('production: prototip olmayan yollar dokunulmadan geçer', () => {
  const gate = createPrototypeGate('production');
  for (const p of PUBLIC_PATHS) {
    const r = run(gate, p);
    assert.equal(r.nextCalled, true, `${p} prod'da servis edilmeli`);
    assert.equal(r.status, null, `${p} durum kodu değiştirilmemeli`);
  }
});

test('development / test: prototipler servis edilir (lokal iterasyon sürüyor)', () => {
  for (const envName of ['development', 'test', undefined]) {
    const gate = createPrototypeGate(envName);
    for (const p of PROTOTYPES) {
      const r = run(gate, p);
      assert.equal(r.nextCalled, true, `${p} ${envName} ortamında servis edilmeli`);
      assert.equal(r.status, null, `${p} ${envName} ortamında engellenmemeli`);
    }
  }
});

test('eşleşme yol BAŞINDAN olur — "prototype" geçen başka yollar engellenmez', () => {
  const gate = createPrototypeGate('production');
  // Alt dizinde ya da isim ortasında geçen "prototype" kapsam dışı: kural
  // yalnız kökteki /prototype-* dosyalarını hedefler.
  for (const p of ['/img/prototype-shot.webp', '/docs/my-prototype-notes.html', '/blog/prototype']) {
    const r = run(gate, p);
    assert.equal(r.nextCalled, true, `${p} engellenmemeli`);
  }
});

test('req.path yoksa çakılmaz (savunmacı)', () => {
  const gate = createPrototypeGate('production');
  let nextCalled = false;
  gate({}, { status() { return this; }, end() { return this; } }, () => { nextCalled = true; });
  assert.equal(nextCalled, true);
});
