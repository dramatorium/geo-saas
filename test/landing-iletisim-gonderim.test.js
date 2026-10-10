import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const script = readFileSync(new URL('../landing/public/maket/iletisim.js', import.meta.url), 'utf8');

function kur(fetch) {
  const handlers = {};
  const alanlar = Object.fromEntries(['name', 'phone', 'email', 'message', 'consent'].map((ad) => [ad, {
    focus() {}, setAttribute() {}, removeAttribute() {}, addEventListener() {},
  }]));
  const hatalar = Object.fromEntries(Object.keys(alanlar).map((ad) => [ad, { textContent: '' }]));
  const etiket = { textContent: 'Gönder' };
  const gonder = { disabled: false, querySelector: () => etiket };
  const durum = { className: '', textContent: '' };
  const eposta = { hidden: true, querySelector: () => ({ disabled: true }) };
  const telefon = { hidden: false, querySelector: () => ({ disabled: false }) };
  const kanal = { value: 'telefon', addEventListener() {} };
  let resets = 0;
  const form = {
    values: { name: 'Ada Lovelace', phone: '+905551112233', message: 'İletişime geçmek istiyorum.', consent: 'on', website2: '' },
    querySelector(secici) {
      const ad = secici.match(/\[name="([^"]+)"\]/)?.[1];
      if (ad) return alanlar[ad];
      return hatalar[secici.match(/^#(.+)-hata$/)?.[1]];
    },
    addEventListener(tur, fn) { handlers[tur] = fn; },
    reset() { resets++; },
  };
  const kok = {
    hidden: false,
    querySelector(secici) {
      return {
        '.iletisim-form': form, '#cf-kanal': kanal,
        '[data-kanal="eposta"]': eposta, '[data-kanal="telefon"]': telefon,
        '.iletisim-durum': durum, '.iletisim-gonder': gonder,
      }[secici];
    },
  };
  const events = [];
  runInNewContext(script, {
    document: { querySelector: () => kok, querySelectorAll: () => [] },
    location: { hash: '' },
    window: { okamiCerez: { olayKimligi: () => 'lead-1', metaOlay: (...args) => events.push(args) } },
    FormData: class { forEach(fn) { Object.entries(form.values).forEach(([k, v]) => fn(v, k)); } },
    fetch,
  });
  return { submit: () => handlers.submit({ preventDefault() {} }), form, durum, gonder, etiket, events, resets: () => resets };
}

test('landing iletişim formu yalnız başarılı API yanıtında başarı gösterir', async () => {
  let istek;
  const ui = kur(async (url, options) => { istek = { url, options }; return { ok: true }; });
  await ui.submit();
  assert.equal(istek.url, '/api/contact');
  assert.equal(istek.options.method, 'POST');
  assert.equal(JSON.parse(istek.options.body).olayKimligi, 'lead-1');
  assert.match(ui.durum.textContent, /Aldık/);
  assert.equal(ui.resets(), 1);
  assert.equal(ui.events.length, 1);
  assert.equal(ui.etiket.textContent, 'Gönder');
});

test('landing iletişim formu API hatasında bilgileri korur', async () => {
  const ui = kur(async () => ({ ok: false }));
  await ui.submit();
  assert.match(ui.durum.textContent, /Gönderilemedi/);
  assert.equal(ui.resets(), 0);
  assert.equal(ui.events.length, 0);
  assert.equal(ui.gonder.disabled, false);
});
