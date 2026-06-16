import { test } from 'node:test';
import assert from 'node:assert/strict';
import { slugify, generateUniqueTenantSlug } from '../../services/tenantSlug.js';

test('slugify: url hostname + TR karakter + nokta→tire', () => {
  assert.equal(slugify('https://www.lagantyapi.com/x'), 'lagantyapi-com');
  assert.equal(slugify('lagantyapi.com'), 'lagantyapi-com');
  assert.equal(slugify('Açme Şirket'), 'acme-sirket');     // TR + boşluk
  assert.equal(slugify('İstanbul Çiçek'), 'istanbul-cicek');
  assert.equal(slugify(''), 'site');                        // boş → fallback
  assert.equal(slugify('  ---  '), 'site');                 // sadece ayraç → fallback
  assert.ok(slugify('a'.repeat(200)).length <= 60);         // kırpma
});

test('generateUniqueTenantSlug: çakışmada -2/-3 ekler', async () => {
  const taken = new Set(['lagantyapi-com', 'lagantyapi-com-2']);
  const existsFn = async (s) => taken.has(s);
  assert.equal(await generateUniqueTenantSlug({ url: 'lagantyapi.com' }, { existsFn }), 'lagantyapi-com-3');
  assert.equal(await generateUniqueTenantSlug({ url: 'yeni.com' }, { existsFn }), 'yeni-com'); // çakışma yok
});

test('generateUniqueTenantSlug: name fallback (url yoksa)', async () => {
  const s = await generateUniqueTenantSlug({ name: 'Acme Ajans' }, { existsFn: async () => false });
  assert.equal(s, 'acme-ajans');
});
