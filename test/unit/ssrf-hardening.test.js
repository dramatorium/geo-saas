/**
 * SSRF sertleştirme testleri (#18) — redirect + DNS rebinding savunması.
 * IP-literal'lerle çalışır (dns.lookup literal'i ağsız çözer), bu yüzden
 * hermetiktir. guarded lookup, redirect-hop ve şekil doğrulamasını kapsar.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  ssrfSafeLookup,
  assertRedirectAllowed,
  assertUrlShapeAllowed,
} from '../../services/ssrfGuard.js';

function lookup(host, opts = {}) {
  return new Promise((resolve) => {
    ssrfSafeLookup(host, opts, (err, address, family) => resolve({ err, address, family }));
  });
}

test('ssrfSafeLookup özel/loopback/metadata IP literal’lerini engeller (rebinding savunması)', async () => {
  for (const ip of ['127.0.0.1', '10.0.0.1', '169.254.169.254', '192.168.1.1', '172.16.0.1', '::1']) {
    const { err } = await lookup(ip);
    assert.ok(err, `${ip} engellenmeli`);
    assert.equal(err.code, 'ESSRFBLOCKED');
  }
});

test('ssrfSafeLookup public IP literal’ini geçirir ve doğrulanan adresi döndürür', async () => {
  const { err, address, family } = await lookup('8.8.8.8');
  assert.equal(err, null);
  assert.equal(address, '8.8.8.8'); // soket TAM bu IP’ye bağlanır → ikinci çözüm yok
  assert.equal(family, 4);
});

test('ssrfSafeLookup all:true biçimini korur', async () => {
  const { err, address } = await lookup('1.1.1.1', { all: true });
  assert.equal(err, null);
  assert.ok(Array.isArray(address));
  assert.equal(address[0].address, '1.1.1.1');
});

test('assertRedirectAllowed protokol/iç-host engeller, public’e izin verir', () => {
  assert.throws(() => assertRedirectAllowed({ protocol: 'file:', hostname: 'x' }), /http\/https/);
  assert.throws(() => assertRedirectAllowed({ protocol: 'http:', hostname: 'localhost' }), /yerel/);
  assert.throws(() => assertRedirectAllowed({ protocol: 'http:', hostname: 'foo.internal' }), /yerel/);
  assert.throws(() => assertRedirectAllowed({ protocol: 'http:', hostname: '' }), /yerel/);
  assert.doesNotThrow(() => assertRedirectAllowed({ protocol: 'https:', hostname: 'example.com' }));
  assert.doesNotThrow(() => assertRedirectAllowed({ protocol: 'http:', host: 'example.com:8080' }));
});

test('assertUrlShapeAllowed protokol/kimlik/host kurallarını uygular', () => {
  assert.throws(() => assertUrlShapeAllowed(new URL('ftp://example.com')), /http\/https/);
  assert.throws(() => assertUrlShapeAllowed(new URL('https://u:p@example.com')), /kimlik/);
  assert.throws(() => assertUrlShapeAllowed(new URL('http://localhost')), /Yerel/);
  assert.throws(() => assertUrlShapeAllowed(new URL('http://x.internal')), /Yerel/);
  assert.equal(assertUrlShapeAllowed(new URL('https://example.com/path')), 'example.com');
});
