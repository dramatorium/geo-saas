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

/* ⚠️⚠️ LİSTE 08-19'DA BAŞTAN YAZILDI ve sebebi bu nöbetçinin kendi hatasıydı.
   Eski hâli `renderDashboard`, `renderProfile`, `renderTenant`, `portfolioCard`,
   `verificationLoopWidget`, `engineTrendsPanel`, `sparkline`, `anomalyBanner`
   fonksiyonlarının VARLIĞINI şart koşuyordu. Ölçüldü: hiçbiri `route()`tan
   çağrılmıyordu, yani nöbetçi "kritik ekran" diye ÖLÜ KODU koruyordu ve
   silinmelerini engelliyordu. Yeni liste yalnız GERÇEKTEN çizilen yüzeyleri
   tutuyor; her biri ya `route()`tan ya `renderOverview()` içinden çağrılıyor.
   ⚠️ Buraya bir ad eklemeden önce sor: bu fonksiyona `route()`tan ulaşılıyor mu?
      Ulaşılmıyorsa nöbetçi değil, çöp tutucu yazmış olursun. */
test('app.js: kritik render/yardımcı fonksiyonları tanımlı', () => {
  for (const fn of ['renderOverview', 'renderAuth', 'renderOnboardingWizard', 'renderAcceptInvite',
    'adminScreenHtml', 'wireOverviewData', 'bindPortfolio', 'bindVisibility', 'renderSetupCode', 'route']) {
    assert.match(appjs, new RegExp(`function ${fn}\\b`), `${fn} tanımlı olmalı`);
  }
});

test('app.js: SPA route dispatch kritik yolları içerir', () => {
  /* ⚠️ `renderPanelPlaceholder` İDDİASI 08-19'DA KALDIRILDI: "panel yeniden
     tasarlanıyor" yer tutucusu tasarım bitince `route()`tan çıkarılmış ama
     fonksiyon kodda kalmıştı (0 çağrı). Nöbetçi onun VARLIĞINI şart koştuğu
     için silinemiyordu; yerine gerçek panel girişi (`renderOverview`) ve derin
     bağlantı haritası ölçülüyor. */
  for (const route of ['/davet', '/verify-email', '/reset-password', '/forgot-password']) {
    assert.ok(appjs.includes(`'${route}'`), `${route} dispatch'te referanslı olmalı`);
  }
  assert.ok(appjs.includes('return renderOverview();'),
    'route() panel girişini çizmiyor: giriş yapmış kullanıcı boş ekrana düşer.');
  for (const deep of ['/profil', '/billing', '/queries', '/admin', '/studio']) {
    assert.ok(appjs.includes(`'${deep}':`), `${deep} derin bağlantı haritasında yok`);
  }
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
