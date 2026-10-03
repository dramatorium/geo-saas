import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import prisma from '../services/db/prisma.js';
import {
  consumeUsageReservation,
  getWorkspaceUsage,
  releaseUsageReservation,
  reserveUsage,
  sweepStaleReservations,
  USAGE_OPERATIONS,
} from '../services/billing/usageService.js';

const WS = 'ws-usage';
const HOUR = 60 * 60 * 1000;

beforeEach(() => {
  prisma.__reset();
  prisma.__seed('workspace', [{ id: WS, name: 'W', plan: 'FREE' }]);
});

/* ⚠️⚠️ BU TESTİN KONUSU 2026-10-02'DE DEĞİŞTİ. Eskiden ücretsiz kademeyi
   sınırlayan şey `manualScans: 1` kotasıydı; kredi sistemine geçişte o kova
   kapı olmaktan çıktı ve sınır KREDİ BAKİYESİ oldu (ücretsiz kademe ömür boyu
   15 kredi, bir ölçüm 10). İkinci ölçüm hâlâ reddediliyor, ama artık "hakkın
   doldu" diye değil "kredin yetmiyor" diye.
   ⚠️ Bakiye BURADA AÇIKÇA yazılıyor: `fakePrisma` varsayılanı bol (kredi
      sistemiyle ilgilenmeyen yüzlerce test için), o varsayılana güvenen bir
      kredi testi hiçbir şey ölçmez. */
test('ücretsiz kademe: kredi bir ölçüme yetiyor, ikincisine yetmiyor', async () => {
  await prisma.workspace.update({ where: { id: WS }, data: { krediBakiyesi: 15 } });
  const reservation = await reserveUsage({ workspaceId: WS, operation: USAGE_OPERATIONS.MANUAL_SCAN });
  assert.ok(reservation);
  /* ⚠️ DÖNEM ANAHTARI 'lifetime' DEĞİL AYLIK (2026-10-03): ücretsiz kredi ayda
     bir yenileniyor ve kullanım dökümü de aynı dönemden konuşmak zorunda
     (`manualScanPeriod: 'MONTHLY'`). Site slotu HÂLÂ ömür boyu, o ayrı. */
  assert.match(reservation.periodKey, /^\d{4}-\d{2}$/);
  assert.equal(reservation.amount, 10, 'Rezervasyon kredi fiyatını taşımalı (config/krediler.js).');
  await consumeUsageReservation(reservation.id);

  assert.equal(
    await reserveUsage({ workspaceId: WS, operation: USAGE_OPERATIONS.MANUAL_SCAN }), null,
    'Kalan 5 kredi ikinci ölçüme (10) yetmiyor; rezervasyon açılmamalı.',
  );
  const usage = await getWorkspaceUsage(WS);
  assert.equal(usage.manualScans.used, 1);
  assert.equal(usage.kredi.bakiye, 5, 'Bir ölçüm 10 kredi düşmeli.');
});

test('comparison and manual scans share the same plan allowance', async () => {
  await prisma.workspace.update({ where: { id: WS }, data: { plan: 'PRO' } });
  const comparison = await reserveUsage({ workspaceId: WS, operation: USAGE_OPERATIONS.COMPARISON });
  await consumeUsageReservation(comparison.id);
  const usage = await getWorkspaceUsage(WS);
  assert.equal(usage.manualScans.used, 1);
  assert.equal(usage.manualScans.remaining, 29);
});

test('released reservation returns allowance and release is idempotent', async () => {
  const reservation = await reserveUsage({ workspaceId: WS, operation: USAGE_OPERATIONS.MANUAL_SCAN });
  const first = await releaseUsageReservation(reservation.id, 'job-failed');
  const replay = await releaseUsageReservation(reservation.id, 'job-failed');
  assert.equal(first.idempotentReplay, false);
  assert.equal(replay.idempotentReplay, true);
  assert.ok(await reserveUsage({ workspaceId: WS, operation: USAGE_OPERATIONS.MANUAL_SCAN }));
});

test('consuming a reservation creates one idempotent usage event', async () => {
  const reservation = await reserveUsage({ workspaceId: WS, operation: USAGE_OPERATIONS.MANUAL_SCAN });
  const first = await consumeUsageReservation(reservation.id);
  const replay = await consumeUsageReservation(reservation.id);
  assert.equal(first.idempotentReplay, false);
  assert.equal(replay.idempotentReplay, true);
  assert.equal(await prisma.usageEvent.count(), 1);
});

test('site quota counts active tenants and pending onboarding reservations', async () => {
  prisma.__seed('tenant', [{ id: 't1', workspaceId: WS, name: 'Site', url: 'https://example.com' }]);
  assert.equal(await reserveUsage({ workspaceId: WS, operation: USAGE_OPERATIONS.ONBOARDING }), null);
});

test('FREE cannot reserve scheduled scans while PRO can', async () => {
  assert.equal(await reserveUsage({ workspaceId: WS, operation: USAGE_OPERATIONS.SCHEDULED_SCAN }), null);
  await prisma.workspace.update({ where: { id: WS }, data: { plan: 'PRO' } });
  assert.ok(await reserveUsage({ workspaceId: WS, operation: USAGE_OPERATIONS.SCHEDULED_SCAN }));
});

// ───────────── sızan RESERVED süpürme (#9) ─────────────

test('sweepStaleReservations: yalnız eşikten eski RESERVED\'leri bırakır; yeni + terminal dokunulmaz', async () => {
  const now = Date.UTC(2026, 5, 14, 12);
  prisma.__seed('usageReservation', [
    { id: 'old', workspaceId: WS, operation: 'MANUAL_SCAN', periodKey: 'lifetime', amount: 1, reason: 'x', status: 'RESERVED', createdAt: new Date(now - 7 * HOUR) },
    { id: 'fresh', workspaceId: WS, operation: 'MANUAL_SCAN', periodKey: 'lifetime', amount: 1, reason: 'x', status: 'RESERVED', createdAt: new Date(now - 1 * HOUR) },
    { id: 'consumed', workspaceId: WS, operation: 'MANUAL_SCAN', periodKey: 'lifetime', amount: 1, reason: 'x', status: 'CONSUMED', createdAt: new Date(now - 9 * HOUR) },
    { id: 'released', workspaceId: WS, operation: 'MANUAL_SCAN', periodKey: 'lifetime', amount: 1, reason: 'x', status: 'RELEASED', createdAt: new Date(now - 9 * HOUR) },
  ]);

  const released = await sweepStaleReservations({ olderThanHours: 6, now });
  assert.equal(released, 1); // yalnız 'old'

  const byId = (id) => prisma.usageReservation.rows.find((r) => r.id === id);
  assert.equal(byId('old').status, 'RELEASED');
  assert.equal(byId('old').releaseReason, 'stale-sweep');
  assert.equal(byId('fresh').status, 'RESERVED'); // 6sa'dan yeni → dokunulmaz
  assert.equal(byId('consumed').status, 'CONSUMED');
  assert.equal(byId('released').status, 'RELEASED');
});

test('sweepStaleReservations: workspaceId verilince yalnız o workspace', async () => {
  const now = Date.UTC(2026, 5, 14, 12);
  prisma.__seed('usageReservation', [
    { id: 'a', workspaceId: WS, operation: 'MANUAL_SCAN', periodKey: 'lifetime', amount: 1, reason: 'x', status: 'RESERVED', createdAt: new Date(now - 7 * HOUR) },
    { id: 'b', workspaceId: 'ws-other', operation: 'MANUAL_SCAN', periodKey: 'lifetime', amount: 1, reason: 'x', status: 'RESERVED', createdAt: new Date(now - 7 * HOUR) },
  ]);
  const released = await sweepStaleReservations({ olderThanHours: 6, now, workspaceId: WS });
  assert.equal(released, 1);
  assert.equal(prisma.usageReservation.rows.find((r) => r.id === 'a').status, 'RELEASED');
  assert.equal(prisma.usageReservation.rows.find((r) => r.id === 'b').status, 'RESERVED'); // diğer workspace
});

test('reserveUsage: sızan RESERVED kotayı kilitlemişse lazy self-heal ile yeni rezervasyon başarılı', async () => {
  // FREE = 1 lifetime manuel; sızmış (7sa) bir RESERVED kotayı doldurmuş.
  prisma.__seed('usageReservation', [{
    id: 'stale', workspaceId: WS, operation: 'MANUAL_SCAN', periodKey: 'lifetime', amount: 1,
    reason: 'orphan', status: 'RESERVED', createdAt: new Date(Date.now() - 7 * HOUR),
  }]);
  // Lazy sweep stale'i bırakmazsa kota dolu → null dönerdi.
  const reservation = await reserveUsage({ workspaceId: WS, operation: USAGE_OPERATIONS.MANUAL_SCAN });
  assert.ok(reservation, 'lazy self-heal sonrası rezervasyon başarılı olmalı');
  assert.equal(prisma.usageReservation.rows.find((r) => r.id === 'stale').status, 'RELEASED');
});
