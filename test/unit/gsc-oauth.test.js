/**
 * GSC OAuth saf yardımcıları — URL/gövde kurma + yanıt parse (ağ yok).
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildConsentUrl,
  buildTokenExchangeBody,
  buildRefreshBody,
  parseTokenResponse,
  resolveRedirectUri,
  isOAuthConfigured,
  GSC_SCOPE,
  AUTH_ENDPOINT,
} from '../../services/gsc/oauth.js';

test('buildConsentUrl gerekli OAuth parametrelerini içerir', () => {
  const url = buildConsentUrl({
    clientId: 'cid.apps.googleusercontent.com',
    redirectUri: 'https://api.example.com/api/v1/gsc/oauth/callback',
    state: 'tok-123',
  });
  assert.ok(url.startsWith(`${AUTH_ENDPOINT}?`));
  const q = new URL(url).searchParams;
  assert.equal(q.get('client_id'), 'cid.apps.googleusercontent.com');
  assert.equal(q.get('redirect_uri'), 'https://api.example.com/api/v1/gsc/oauth/callback');
  assert.equal(q.get('response_type'), 'code');
  assert.equal(q.get('scope'), GSC_SCOPE);
  assert.equal(q.get('access_type'), 'offline'); // refresh_token için şart
  assert.equal(q.get('prompt'), 'consent');
  assert.equal(q.get('state'), 'tok-123');
});

test('buildTokenExchangeBody authorization_code akışını kurar', () => {
  const body = buildTokenExchangeBody({
    code: 'auth-code', clientId: 'cid', clientSecret: 'sec', redirectUri: 'https://r/cb',
  });
  assert.equal(body.get('grant_type'), 'authorization_code');
  assert.equal(body.get('code'), 'auth-code');
  assert.equal(body.get('client_id'), 'cid');
  assert.equal(body.get('client_secret'), 'sec');
  assert.equal(body.get('redirect_uri'), 'https://r/cb');
});

test('buildRefreshBody refresh_token akışını kurar', () => {
  const body = buildRefreshBody({ refreshToken: 'rt', clientId: 'cid', clientSecret: 'sec' });
  assert.equal(body.get('grant_type'), 'refresh_token');
  assert.equal(body.get('refresh_token'), 'rt');
});

test('parseTokenResponse expiresAt hesaplar ve alanları normalize eder', () => {
  const now = Date.parse('2026-06-09T00:00:00.000Z');
  const out = parseTokenResponse(
    { access_token: 'at', refresh_token: 'rt', expires_in: 3600, scope: GSC_SCOPE, token_type: 'Bearer' },
    now,
  );
  assert.equal(out.accessToken, 'at');
  assert.equal(out.refreshToken, 'rt');
  assert.equal(out.expiresAt, '2026-06-09T01:00:00.000Z');
});

test('parseTokenResponse refresh akışında refresh_token olmayabilir', () => {
  const out = parseTokenResponse({ access_token: 'at2', expires_in: 3599 });
  assert.equal(out.accessToken, 'at2');
  assert.equal(out.refreshToken, null);
  assert.ok(out.expiresAt);
});

test('resolveRedirectUri AUTH_PUBLIC_BASE_URL’den türetir (açık env yokken)', () => {
  // test/setup.js: AUTH_PUBLIC_BASE_URL=http://localhost:3000
  assert.equal(resolveRedirectUri(), 'http://localhost:3000/api/v1/gsc/oauth/callback');
});

test('isOAuthConfigured testte false (client id/secret yok)', () => {
  assert.equal(isOAuthConfigured(), false);
});
