import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildDirectoryPresence } from '../../services/citation/directoryPresence.js';

test('directoryPresence: universal dizinler her sektörde gelir + boş tenant → hepsi missing', () => {
  const r = buildDirectoryPresence({ sameAsLinks: [], citedDomains: [], sector: '', keywords: [] });
  const keys = r.directories.map((d) => d.key);
  assert.ok(keys.includes('wikipedia'));
  assert.ok(keys.includes('linkedin'));
  assert.ok(keys.includes('trustpilot'));
  assert.ok(r.directories.every((d) => d.status === 'missing'));
  // missing → eyleme dönük + DÜRÜST ("kontrol et" — kesin yokluk demez)
  assert.ok(r.recommendations.length > 0);
  assert.match(r.recommendations[0].action, /kontrol et/i);
});

test('directoryPresence: sameAs beyanı → detected; AI citedDomains → cited', () => {
  const r = buildDirectoryPresence({
    sameAsLinks: ['https://www.linkedin.com/company/acme', 'https://trustpilot.com/review/acme.com'],
    citedDomains: ['en.wikipedia.org'],
    sector: '', keywords: [],
  });
  const byKey = Object.fromEntries(r.directories.map((d) => [d.key, d.status]));
  assert.equal(byKey.linkedin, 'detected');
  assert.equal(byKey.trustpilot, 'detected');
  assert.equal(byKey.wikipedia, 'cited'); // AI alıntısı detected'tan güçlü
  assert.equal(r.summary.detectedCount, 2);
  assert.equal(r.summary.citedCount, 1);
});

test('directoryPresence: sektör-özel dizinler yalnız ilgili sektörde (saas → g2)', () => {
  const saas = buildDirectoryPresence({ sector: 'SaaS yazılım', keywords: ['b2b'] });
  assert.ok(saas.directories.some((d) => d.key === 'g2'));
  const restoran = buildDirectoryPresence({ sector: 'restoran', keywords: [] });
  assert.ok(!restoran.directories.some((d) => d.key === 'g2'));
  assert.ok(restoran.directories.some((d) => d.key === 'tripadvisor'));
});
