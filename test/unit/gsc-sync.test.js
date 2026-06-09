/**
 * GSC senkron — ajan-güvenlik garantisi: GSC yapılandırılmamışken FIRLATMAZ ve
 * prisma'ya dokunmadan not_configured döner (haftalık heartbeat'i bozmamak için).
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { syncTenantGscIndex, gscConfigured } from '../../services/gsc/sync.js';

test('gscConfigured testte false (OAuth/enc env yok)', () => {
  assert.equal(gscConfigured(), false);
});

test('syncTenantGscIndex yapılandırılmamışken fırlatmaz → not_configured', async () => {
  const r = await syncTenantGscIndex('herhangi-tenant');
  assert.equal(r.ok, false);
  assert.equal(r.reason, 'not_configured');
});
