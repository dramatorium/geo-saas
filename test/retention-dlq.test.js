// DLQ retention (#5): dlqQueue enjekte edilince runRetention park kuyruğundan X günden
// eski işleri temizler + kalan birikimi raporlar/uyarır. Stub queue ile ağsız (Redis yok).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runRetention } from '../services/maintenance/retention.js';

const DAY = 24 * 60 * 60 * 1000;

test('dlqQueue verilince eski park-işleri temizlenir + birikim raporlanır', async () => {
  const cleanCalls = [];
  const stub = {
    clean: async (grace, limit, type) => { cleanCalls.push({ grace, limit, type }); return type === 'wait' ? ['j1', 'j2'] : []; },
    count: async () => 3,
  };
  const out = await runRetention({ dlqQueue: stub, dlqDays: 30 });
  assert.equal(out.dlqDeleted, 2, 'wait tipinden 2 park-işi temizlenmeli');
  assert.equal(out.dlqRemaining, 3, 'kalan park-işi sayısı raporlanmalı');
  assert.ok(cleanCalls.some((c) => c.type === 'wait'), 'wait park-işleri temizlenmeli');
  assert.ok(cleanCalls.every((c) => c.grace === 30 * DAY), 'grace = dlqDays gün');
  assert.ok(!out.errors.some((e) => e.startsWith('dlq')), 'dlq görevi hatasız çalışmalı');
});

test('dlqQueue verilmezse dlq atlanır (geriye uyumlu)', async () => {
  const out = await runRetention({});
  assert.equal(out.dlqDeleted, 0);
  assert.equal(out.dlqRemaining, 0);
});

test('birikim eşik (100) üstündeyse dlqAlert çağrılır (sağlayıcı kesintisi sinyali)', async () => {
  let alerted = null;
  const stub = { clean: async () => [], count: async () => 250 };
  await runRetention({ dlqQueue: stub, dlqAlert: (info) => { alerted = info; } });
  assert.ok(alerted, 'eşik üstü birikimde uyarı tetiklenmeli');
  assert.equal(alerted.remaining, 250);
});

test('birikim eşik altındaysa dlqAlert çağrılmaz', async () => {
  let alerted = false;
  const stub = { clean: async () => [], count: async () => 5 };
  await runRetention({ dlqQueue: stub, dlqAlert: () => { alerted = true; } });
  assert.equal(alerted, false, 'düşük birikimde gereksiz uyarı olmamalı');
});
