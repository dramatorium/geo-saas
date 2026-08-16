/**
 * Frontend invariant guard (D2): app.js test edilemiyor (tarayıcı global'leri),
 * ama fs-read ile kritik render fonksiyonları, SPA route'ları ve API uçlarının
 * yanlışlıkla silinmediğini güvenceye alırız. (node --check sözdizimini; bu anlamı korur.)
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { panelKaynagi } from './helpers/panelKaynak.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const appjs = panelKaynagi();
const appHtml = readFileSync(path.join(root, 'public/app.html'), 'utf8');

test('app.js: kritik render/yardımcı fonksiyonları tanımlı', () => {
  // renderAdmin → adminScreenHtml: admin ekranı 2026-06-29 yeni tasarıma port edildi (legacy renderAdmin silindi).
  for (const fn of ['renderDashboard', 'renderProfile', 'renderTenant', 'adminScreenHtml', 'renderAcceptInvite', 'portfolioCard', 'verificationLoopWidget', 'engineTrendsPanel', 'sparkline', 'anomalyBanner']) {
    assert.match(appjs, new RegExp(`function ${fn}\\b`), `${fn} tanımlı olmalı`);
  }
});

test('app.js: SPA route dispatch kritik yolları içerir', () => {
  // PANEL TASARIM RESET: panel route'ları (/profil /admin /billing /tenant /dashboard) geçici olarak
  // renderPanelPlaceholder'a iner; auth/public route'lar dispatch'te kalır.
  for (const route of ['/davet', '/verify-email', '/reset-password', '/forgot-password']) {
    assert.ok(appjs.includes(`'${route}'`), `${route} dispatch'te referanslı olmalı`);
  }
  assert.ok(appjs.includes('renderPanelPlaceholder'), 'panel placeholder dispatch referanslı olmalı');
});

test('app.js: kritik API uçları referanslı', () => {
  for (const ep of ['/api/auth/me', '/api/auth/change-password', '/api/auth/invite', '/api/auth/accept-invite', '/api/dashboard/portfolio']) {
    assert.ok(appjs.includes(ep), `${ep} referanslı olmalı`);
  }
});

test('app.html: topbar + Profil nav linki', () => {
  assert.match(appHtml, /id="topbar"/);
  assert.match(appHtml, /href="\/profil"/);
});
