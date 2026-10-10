import { test } from 'node:test';
import assert from 'node:assert/strict';
import { extractLogoCandidates } from '../services/brand/logoDiscovery.js';

test('marka logosu adaylarını kaynak önceliğiyle ve tekilleştirerek bulur', () => {
  const html = `<html><head>
    <meta property="og:logo" content="/assets/logo.svg">
    <script type="application/ld+json">{"@graph":[{"@type":"Organization","logo":{"url":"https://cdn.example.com/marka.png"}}]}</script>
    <link rel="icon" href="/favicon.ico">
  </head><body><img class="brand-logo" src="/assets/logo.svg" alt="Marka"></body></html>`;
  assert.deepEqual(extractLogoCandidates(html, 'https://example.com/page'), [
    { url: 'https://example.com/assets/logo.svg', source: 'metadata', label: 'Site logosu' },
    { url: 'https://cdn.example.com/marka.png', source: 'schema', label: 'Marka logosu' },
    { url: 'https://example.com/favicon.ico', source: 'icon', label: 'Site simgesi' },
  ]);
});

test('yerel adresleri ve görsel olmayan URL şemalarını aday olarak göstermez', () => {
  const html = `<meta property="og:logo" content="http://localhost:3000/admin">
    <img class="logo" src="http://127.0.0.1/private">
    <link rel="icon" href="data:image/svg+xml,test">
    <img alt="Logo" src="/public-logo.svg">`;
  assert.deepEqual(extractLogoCandidates(html, 'https://example.com'), [
    { url: 'https://example.com/public-logo.svg', source: 'page', label: 'Sayfadaki logo' },
  ]);
});
