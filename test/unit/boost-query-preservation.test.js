import { test } from 'node:test';
import assert from 'node:assert/strict';
import prisma from '../../services/db/prisma.js';
import { mergeActiveBoostQueries, refreshTenantTrackedQueries } from '../../services/citation/queryGenerator.js';

// ─────────── Saf birleştirme mantığı ───────────
test('mergeActiveBoostQueries: aktif boost sorgularını ekler (yeni önce, dedup)', () => {
  const out = mergeActiveBoostQueries(['yeni1', 'yeni2'], ['boost-eski', 'yeni1']);
  assert.deepEqual(out, ['yeni1', 'yeni2', 'boost-eski']); // yeni1 tekrarı elenir
});

test('mergeActiveBoostQueries: boşluk/case normalize ile dedup', () => {
  const out = mergeActiveBoostQueries(['  Boya  Ustası ', 'X'], ['boya ustası']);
  assert.equal(out.length, 2); // 'Boya Ustası' ≈ 'boya ustası' → tek
  assert.ok(out.includes('X'));
});

test('mergeActiveBoostQueries: aktif boost yoksa yeni sorgular aynen', () => {
  assert.deepEqual(mergeActiveBoostQueries(['a', 'b'], []), ['a', 'b']);
});

// ─────────── Entegrasyon: regenerasyon aktif boost sorgularını korur ───────────
test('refreshTenantTrackedQueries(force): DEPLOYED+ölçülmemiş boost sorguları korunur, VERIFIED düşer', async () => {
  prisma.__reset();
  prisma.__seed('tenant', [{ id: 't1', name: 'Lagant', url: 'https://lagantyapi.com', trackedQueries: ['eski-set'], queryFunnelMap: {} }]);
  prisma.__seed('boostRun', [
    { id: 'b1', tenantId: 't1', status: 'DEPLOYED', verifiedAt: null, deployedAt: new Date('2026-06-28'), targetQueries: ['boost-q-1', 'boost-q-2'] },
    { id: 'b2', tenantId: 't1', status: 'VERIFIED', verifiedAt: new Date('2026-06-20'), deployedAt: new Date('2026-06-12'), targetQueries: ['verified-q'] },
  ]);
  const result = await refreshTenantTrackedQueries('t1', { force: true, generate: async () => ['yeni-a', 'yeni-b'] });
  assert.ok(result.includes('yeni-a') && result.includes('yeni-b'), 'yeni sorgular var');
  assert.ok(result.includes('boost-q-1') && result.includes('boost-q-2'), 'aktif (DEPLOYED) boost sorguları korundu');
  assert.ok(!result.includes('verified-q'), 'VERIFIED boost sorgusu korunmaz (ölçüm bitti)');
  const saved = await prisma.tenant.findUnique({ where: { id: 't1' } });
  assert.deepEqual(saved.trackedQueries, result, 'merged set DB\'ye yazıldı');
});

test('refreshTenantTrackedQueries(force): aktif boost yoksa yalnız yeni sorgular (regresyon yok)', async () => {
  prisma.__reset();
  prisma.__seed('tenant', [{ id: 't2', name: 'X', url: 'https://x.example', trackedQueries: [], queryFunnelMap: {} }]);
  const result = await refreshTenantTrackedQueries('t2', { force: true, generate: async () => ['q1', 'q2'] });
  assert.deepEqual(result, ['q1', 'q2']);
});
