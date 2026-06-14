import { test } from 'node:test';
import assert from 'node:assert/strict';
import boostEngine from '../../services/boostEngine.js';

const biz = { companyName: 'Test', websiteUrl: 'https://t.com', industryKeywords: ['çiçek'], lang: 'tr', dateModified: '2026-06-10' };

test('generateSemanticAssets: vertical entity dateModified (tazelik) içerir', () => {
  const { jsonLd } = boostEngine.generateSemanticAssets(biz);
  const vertical = jsonLd.find((e) => e.dateModified);
  assert.ok(vertical, 'dateModified içeren entity olmalı');
  assert.equal(vertical.dateModified, '2026-06-10');
});

test('generateLlmTxt: "Son güncelleme" satırı içerir', () => {
  assert.match(boostEngine.generateLlmTxt(biz), /Son güncelleme: 2026-06-10/);
});

test('dateModified verilmezse bugünün tarihine düşer (deploy anı; uydurma değil)', () => {
  const { jsonLd } = boostEngine.generateSemanticAssets({ ...biz, dateModified: undefined });
  const vertical = jsonLd.find((e) => e.dateModified);
  assert.match(vertical.dateModified, /^\d{4}-\d{2}-\d{2}$/);
});
