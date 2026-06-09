import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isPrivateIp, resolvePublicAddress } from '../../geo-render-service/ssrf.js';
import { resolveConnectProxyTarget, resolveHttpProxyTarget } from '../../geo-render-service/safeProxy.js';
import {
  DEFAULT_MAX_HTML_BYTES,
  assertHtmlWithinLimit,
  resolveMaxHtmlBytes,
} from '../../geo-render-service/limits.js';

test('render SSRF guard IPv4-mapped, link-local ve multicast IPv6 adreslerini engeller', () => {
  for (const ip of [
    '::ffff:7f00:1', '::ffff:a9fe:a9fe', '::7f00:1', '64:ff9b::7f00:1',
    '64:ff9b:1::7f00:1', '2002:7f00:1::', 'fe90::1', 'febf::1', 'ff02::1',
    '198.18.0.1', '192.0.2.1', '203.0.113.1',
  ]) {
    assert.equal(isPrivateIp(ip), true, `${ip} engellenmeli`);
  }
  assert.equal(isPrivateIp('2606:4700:4700::1111'), false);
});

test('resolvePublicAddress karışık public/private DNS cevabını reddeder', async () => {
  const lookup = async () => [
    { address: '93.184.216.34', family: 4 },
    { address: '127.0.0.1', family: 4 },
  ];
  await assert.rejects(() => resolvePublicAddress('example.com', lookup), /SSRF/);
});

test('safe proxy her HTTP hedefinde private IP bağlantısını kurulmadan reddeder', async () => {
  await assert.rejects(
    () => resolveHttpProxyTarget('http://169.254.169.254/latest/meta-data'),
    /SSRF/
  );
  await assert.rejects(
    () => resolveConnectProxyTarget('169.254.169.254:443'),
    /SSRF/
  );
});

test('render HTML boyut sınırı geçersiz ayarlarda güvenli varsayılana döner ve büyük çıktıyı reddeder', () => {
  assert.equal(resolveMaxHtmlBytes('-1'), DEFAULT_MAX_HTML_BYTES);
  assert.equal(resolveMaxHtmlBytes(String(128 * 1024)), 128 * 1024);
  assert.doesNotThrow(() => assertHtmlWithinLimit('a'.repeat(100), 100));
  assert.throws(() => assertHtmlWithinLimit('ş'.repeat(100), 100), /boyut sınırını/);
});
