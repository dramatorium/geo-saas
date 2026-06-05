/**
 * Citation detection (services/citation/detect.js) — pure, deterministic logic.
 * Guards the moat's core signal: word-boundary mentions (no substring false
 * positives) and host-based `cited` (no domain-substring false positives).
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { detectBrand } from '../../services/citation/detect.js';

const brand = { name: 'Acme', domain: 'acme.com', competitors: ['Beta', 'Gamma Co'] };

test('mentioned: exact name token', () => {
  const r = detectBrand({ answer: 'Bence Acme en iyisi.', brand });
  assert.equal(r.mentioned, true);
});

test('mentioned: Turkish inflection suffix is matched', () => {
  for (const answer of ['Acmeyi öneririm', "Acme'nin ürünleri", 'Acmede alışveriş yaptım']) {
    assert.equal(detectBrand({ answer, brand }).mentioned, true, `failed for: ${answer}`);
  }
});

test('NOT mentioned: substring with a non-suffix tail (Acmexyz)', () => {
  const r = detectBrand({ answer: 'Acmexyz diye bir marka var.', brand });
  assert.equal(r.mentioned, false);
});

test('NOT mentioned: unrelated text', () => {
  assert.equal(detectBrand({ answer: 'Hiçbir marka önermiyorum.', brand }).mentioned, false);
});

test('cited: exact host in sources', () => {
  const r = detectBrand({ answer: '...', sources: [{ uri: 'https://www.acme.com/page', title: 'Acme' }], brand });
  assert.equal(r.cited, true);
});

test('cited: subdomain of brand domain', () => {
  const r = detectBrand({ answer: '...', sources: [{ uri: 'https://shop.acme.com/x', title: '' }], brand });
  assert.equal(r.cited, true);
});

test('NOT cited: domain-substring impostor (notacme.com)', () => {
  const r = detectBrand({ answer: '...', sources: [{ uri: 'https://notacme.com/x', title: '' }], brand });
  assert.equal(r.cited, false);
});

test('NOT cited when brand has no domain', () => {
  const r = detectBrand({ answer: '...', sources: [{ uri: 'https://acme.com', title: '' }], brand: { name: 'Acme' } });
  assert.equal(r.cited, false);
});

test('competitorsFound: multi-word competitor with boundary match', () => {
  const r = detectBrand({ answer: 'Beta ve Gamma Co öne çıkıyor.', brand });
  assert.deepEqual(r.competitorsFound.sort(), ['Beta', 'Gamma Co']);
});

test('aliases are honored for mentions', () => {
  const r = detectBrand({ answer: 'AcmeCorp güzel.', brand: { name: 'Acme', aliases: ['AcmeCorp'] } });
  assert.equal(r.mentioned, true);
});

test('legal suffixes and short brand mentions are matched', () => {
  const legalBrand = { name: 'Aida Yazılım A.Ş.', domain: 'aida.example' };
  assert.equal(detectBrand({ answer: 'Aida Yazılım güçlü bir seçenek.', brand: legalBrand }).mentioned, true);
  assert.equal(detectBrand({ answer: 'Aida bu alanda öne çıkıyor.', brand: legalBrand }).mentioned, true);
});
