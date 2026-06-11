import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const heartbeatPath = path.join(ROOT, 'services', 'scheduler', 'agentHeartbeat.js');

test('haftalık ajan önce Boost etkisini ölçer, sonra cooldown ve stop-loss kararı verir', () => {
  const source = readFileSync(heartbeatPath, 'utf8');
  const verifyAt = source.indexOf('await runTenantBoostVerification(tenant.id)');
  const trendAt = source.indexOf('await detectAndAct(tenant.id');
  assert.ok(verifyAt > -1);
  assert.ok(trendAt > -1);
  assert.ok(verifyAt < trendAt);
});
