/**
 * SSRF guard unit tests — pure logic + IP-literal/protocol cases only (no DNS,
 * so no network needed). Covers the private-range matcher and the public-URL
 * assertion used by the public /api/audit lead-magnet scan.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isPrivateIp, assertPublicHttpUrl } from '../../services/ssrfGuard.js';

test('isPrivateIp flags loopback/private/link-local/metadata/ULA', () => {
  for (const ip of [
    '127.0.0.1', '10.0.0.5', '192.168.1.1', '172.16.0.1', '172.31.255.255',
    '169.254.169.254', '100.64.0.1', '198.18.0.1', '192.0.2.1', '203.0.113.1',
    '0.0.0.0', '::1', 'fe80::1', 'fe90::1',
    'fd00::1', 'ff02::1', '::ffff:7f00:1', '::ffff:a9fe:a9fe', '::7f00:1',
    '64:ff9b::7f00:1', '64:ff9b:1::7f00:1', '2002:7f00:1::',
  ]) {
    assert.equal(isPrivateIp(ip), true, ip + ' should be private');
  }
});

test('isPrivateIp allows genuine public addresses', () => {
  for (const ip of ['8.8.8.8', '1.1.1.1', '93.184.216.34', '2606:4700:4700::1111']) {
    assert.equal(isPrivateIp(ip), false, ip + ' should be public');
  }
});

test('assertPublicHttpUrl rejects non-http, credentials, and private/local targets', async () => {
  await assert.rejects(() => assertPublicHttpUrl('ftp://example.com'));
  await assert.rejects(() => assertPublicHttpUrl('https://user:pass@example.com'));
  await assert.rejects(() => assertPublicHttpUrl('http://127.0.0.1/'));
  await assert.rejects(() => assertPublicHttpUrl('http://169.254.169.254/latest/meta-data'));
  await assert.rejects(() => assertPublicHttpUrl('http://10.0.0.1/'));
  await assert.rejects(() => assertPublicHttpUrl('http://localhost:3000/'));
  await assert.rejects(() => assertPublicHttpUrl('not a url'));
});

test('assertPublicHttpUrl allows a public IP-literal URL', async () => {
  const out = await assertPublicHttpUrl('http://8.8.8.8/');
  assert.match(out, /8\.8\.8\.8/);
  const v6 = await assertPublicHttpUrl('https://[2606:4700:4700::1111]/');
  assert.match(v6, /2606:4700:4700::1111/);
});
