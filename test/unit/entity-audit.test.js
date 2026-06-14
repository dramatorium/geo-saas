import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildEntityAudit, checkWikidataPresence } from '../../services/seo/entityAudit.js';

test('buildEntityAudit: sameAs kapsamı + konum + otorite → skor + öneriler', () => {
  const a = buildEntityAudit({
    tenant: { name: 'Acme', city: 'İstanbul', sameAsLinks: ['https://linkedin.com/company/acme', 'https://instagram.com/acme'] },
  });
  assert.equal(a.sameAs.presentCount, 2);
  assert.equal(a.hasLocation, true);
  assert.equal(a.hasAuthorityProfile, true);          // linkedin = otorite
  assert.equal(a.score, 57);                           // round(2/7*60)=17 +15 +25
  assert.equal(a.grade, 'warning');
  assert.equal(a.recommendations[0].key, 'wikipedia'); // en yüksek öncelik
});

test('buildEntityAudit: otorite/konum yok → kritik + linkedin/location önerisi', () => {
  const b = buildEntityAudit({ tenant: { name: 'X', sameAsLinks: ['https://instagram.com/x'] } });
  assert.equal(b.hasLocation, false);
  assert.equal(b.hasAuthorityProfile, false);
  assert.equal(b.grade, 'critical');
  assert.ok(b.recommendations.some((r) => r.key === 'linkedin'));
  assert.ok(b.recommendations.some((r) => r.key === 'location'));
});

test('buildEntityAudit: wikidata bilgisi geçilirse rapora girer + rec metni uyarlanır', () => {
  const c = buildEntityAudit({
    tenant: { name: 'Acme', city: 'İzmir', sameAsLinks: [] },
    wikidata: { checked: true, exists: true, id: 'Q123' },
  });
  assert.equal(c.wikidata.id, 'Q123');
  assert.match(c.recommendations.find((r) => r.key === 'wikipedia').text, /sameAs/);
});

test('checkWikidataPresence: enjekte fetch — kayıt var/yok/hata (graceful)', async () => {
  const hit = await checkWikidataPresence('Acme', {
    fetchFn: async () => ({ data: { search: [{ label: 'Acme', id: 'Q42' }, { label: 'Acme Corp', id: 'Q7' }] } }),
  });
  assert.equal(hit.exists, true);
  assert.equal(hit.exactMatch, true);
  assert.equal(hit.id, 'Q42');

  const none = await checkWikidataPresence('Zzz', { fetchFn: async () => ({ data: { search: [] } }) });
  assert.equal(none.exists, false);

  const err = await checkWikidataPresence('X', { fetchFn: async () => { throw new Error('net'); } });
  assert.equal(err.checked, false);
  assert.equal(err.exists, false);

  assert.equal((await checkWikidataPresence('')).checked, false);
});
