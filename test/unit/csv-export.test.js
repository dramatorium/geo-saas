import { test } from 'node:test';
import assert from 'node:assert/strict';
import { toCsv, buildMetricsCsv } from '../../services/insights/csvExport.js';

test('toCsv: BOM + başlık + RFC4180 kaçış (virgül/tırnak/yeni satır)', () => {
  const csv = toCsv(['a', 'b'], [['x', 'vir,gül'], ['tır"nak', 'yeni\nsatır']]);
  assert.ok(csv.startsWith('﻿'));           // Excel TR için BOM
  assert.match(csv, /﻿a,b\r\n/);
  assert.match(csv, /"vir,gül"/);                // virgüllü alan tırnaklanır
  assert.match(csv, /"tır""nak"/);               // tırnak ikilenir
  assert.match(csv, /"yeni\nsatır"/);            // yeni satır tırnaklanır
});

test('buildMetricsCsv: yalnız TAM taramalar, eski→yeni, motor skorları', () => {
  const metrics = [
    // newest first (DB orderBy desc) — fonksiyon eski→yeni çevirir
    { scannedAt: '2026-06-10T00:00:00Z', score: 60, selfMentions: { totalRuns: 12, visibilityRate: 0.6, citationRate: 0.3, mentionRate: 0.5, byEngine: { gemini: { score: 60 }, openai: { score: 55 } } } },
    { scannedAt: '2026-06-03T00:00:00Z', score: 40, selfMentions: { totalRuns: 12, visibilityRate: 0.4, citationRate: 0.2, mentionRate: 0.3, byEngine: { gemini: { score: 40 } } } },
    { scannedAt: '2026-05-28T00:00:00Z', score: 99, selfMentions: {} }, // totalRuns/runs yok → eksik → hariç
  ];
  const csv = buildMetricsCsv(metrics);
  const lines = csv.replace('﻿', '').split('\r\n');
  assert.match(lines[0], /Tarih,Skor,Görünürlük %,Alıntı %,Anılma %,Motor skorları/);
  assert.equal(lines.length, 3);                 // başlık + 2 tam tarama (eksik hariç)
  assert.match(lines[1], /^2026-06-03,40,40,20,30/); // eski önce
  assert.match(lines[2], /^2026-06-10,60,60,30,50/);
  assert.match(lines[2], /gemini:60; openai:55/);
});

test('buildMetricsCsv: boş → yalnız başlık', () => {
  const csv = buildMetricsCsv([]);
  assert.match(csv, /^﻿Tarih,Skor/);
  assert.equal(csv.replace('﻿', '').split('\r\n').length, 2); // başlık + boş gövde satırı
});
