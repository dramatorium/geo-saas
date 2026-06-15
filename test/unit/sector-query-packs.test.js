import { test } from 'node:test';
import assert from 'node:assert/strict';
import { suggestSectorQueries } from '../../services/citation/sectorQueryPacks.js';

test('sectorQueryPacks: bilinen sektör eşleşir + şehirle doldurur', () => {
  const r = suggestSectorQueries({ sector: 'Hukuk', city: 'İzmir', keywords: ['avukat'] });
  assert.equal(r.matched, true);
  assert.equal(r.key, 'hukuk');
  assert.ok(r.queries.length >= 3);
  assert.ok(r.queries.some((q) => q.includes('İzmir')));
  assert.ok(r.queries.every((q) => !q.includes('{'))); // tüm placeholder doldu
});

test('sectorQueryPacks: şehir yoksa {şehir} placeholder kalmaz', () => {
  const r = suggestSectorQueries({ sector: 'sağlık', city: '', keywords: [] });
  assert.equal(r.matched, true);
  assert.ok(r.queries.every((q) => !q.includes('{şehir}') && !q.includes('{hizmet}')));
  assert.ok(r.queries.every((q) => !/\s{2,}/.test(q))); // çift boşluk temizlendi
});

test('sectorQueryPacks: bilinmeyen sektör → genel paket (matched false)', () => {
  const r = suggestSectorQueries({ sector: 'uzay madenciliği xyz', keywords: [] });
  assert.equal(r.matched, false);
  assert.equal(r.key, 'genel');
  assert.ok(r.queries.length > 0);
});
