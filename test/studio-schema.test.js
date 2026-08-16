/**
 * Kapı 3 — JSON-LD şema doğrulaması, önerisi ve önizlemesi.
 *
 * ⚠️⚠️ GEÇERSİZ ŞEMA ONAYI ENGELLER. Doğrulama `validateDraft` içine bağlı
 *    olduğu için sonuç doğrudan `validationState`e düşüyor ve onay kapısı zaten
 *    "PASSED değilse onay yok" diyor. Ayrı bir kapı açmıyoruz: iki farklı
 *    "onaylanabilir mi" tanımı olsaydı biri er ya da geç unutulurdu.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  SUPPORTED_TYPES,
  schemaPreview,
  schemaTemplate,
  suggestSchemaType,
  validateSchemaPayload,
} from '../services/studio/schemaTypes.js';
import { validateDraft } from '../services/brand/validator.js';

const GECERLI_ARTICLE = {
  '@context': 'https://schema.org',
  '@type': 'Article',
  headline: 'Çatı yalıtımı nasıl yapılır',
  author: { '@type': 'Person', name: 'A' },
  datePublished: '2026-01-01',
  image: 'https://a.example/x.png',
};

test('altı tür destekleniyor', () => {
  assert.deepEqual(SUPPORTED_TYPES, ['Article', 'WebPage', 'FAQPage', 'HowTo', 'Product', 'LocalBusiness']);
});

test('geçerli Article kabul edilir', () => {
  const sonuc = validateSchemaPayload(GECERLI_ARTICLE);
  assert.equal(sonuc.valid, true, JSON.stringify(sonuc.issues));
  assert.deepEqual(sonuc.types, ['Article']);
});

test('@context eksikse REDDEDİLİR', () => {
  const { '@context': _drop, ...eksik } = GECERLI_ARTICLE;
  const sonuc = validateSchemaPayload(eksik);
  assert.equal(sonuc.valid, false);
  assert.ok(sonuc.issues.some((i) => i.code === 'SCHEMA_CONTEXT_MISSING'));
});

test('@type eksikse REDDEDİLİR', () => {
  const sonuc = validateSchemaPayload({ '@context': 'https://schema.org', headline: 'X' });
  assert.equal(sonuc.valid, false);
  assert.ok(sonuc.issues.some((i) => i.code === 'SCHEMA_TYPE_MISSING'));
});

test('zorunlu alan eksikse REDDEDİLİR', () => {
  const sonuc = validateSchemaPayload({ '@context': 'https://schema.org', '@type': 'Article' });
  assert.equal(sonuc.valid, false);
  const bulgu = sonuc.issues.find((i) => i.code === 'SCHEMA_REQUIRED_FIELD_MISSING');
  assert.ok(bulgu);
  assert.match(bulgu.message, /headline/);
});

test('önerilen alan eksikse UYARI (onayı engellemez)', () => {
  const sonuc = validateSchemaPayload({ '@context': 'https://schema.org', '@type': 'Article', headline: 'X' });
  assert.equal(sonuc.valid, true, 'öneri eksikliği geçersiz yapmamalı');
  assert.ok(sonuc.issues.some((i) => i.code === 'SCHEMA_RECOMMENDED_FIELD_MISSING' && i.severity === 'warning'));
});

test('bozuk JSON metni REDDEDİLİR', () => {
  const sonuc = validateSchemaPayload('{bozuk');
  assert.equal(sonuc.valid, false);
  assert.equal(sonuc.issues[0].code, 'SCHEMA_NOT_JSON');
});

test('@graph içindeki düğümler ayrı ayrı doğrulanır', () => {
  const sonuc = validateSchemaPayload({
    '@context': 'https://schema.org',
    '@graph': [
      { '@type': 'WebPage', name: 'Sayfa' },
      { '@type': 'Article' }, // headline yok
    ],
  });
  assert.equal(sonuc.valid, false);
  assert.ok(sonuc.issues.some((i) => i.code === 'SCHEMA_REQUIRED_FIELD_MISSING' && i.path.includes('[1]')));
});

test('FAQPage: soru/cevap yapısı bozuksa REDDEDİLİR', () => {
  const sonuc = validateSchemaPayload({
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: [{ '@type': 'Question', name: 'Soru?' }], // acceptedAnswer yok
  });
  assert.equal(sonuc.valid, false);
  assert.ok(sonuc.issues.some((i) => i.code === 'SCHEMA_FAQ_INVALID'));
});

test('FAQPage: doğru yapı kabul edilir', () => {
  const sonuc = validateSchemaPayload({
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: [{ '@type': 'Question', name: 'Soru?', acceptedAnswer: { '@type': 'Answer', text: 'Cevap.' } }],
  });
  assert.equal(sonuc.valid, true, JSON.stringify(sonuc.issues));
});

test('DESTEKLENMEYEN tür sessizce geçmez, UYARI üretir', () => {
  // Yarım yamalak doğrulayıp geçirmek, hiç doğrulamamaktan kötü olurdu:
  // kullanıcı "Okami kontrol etti" sanır.
  const sonuc = validateSchemaPayload({ '@context': 'https://schema.org', '@type': 'Recipe', name: 'X' });
  assert.ok(sonuc.issues.some((i) => i.code === 'SCHEMA_TYPE_UNSUPPORTED'));
  assert.match(sonuc.issues.find((i) => i.code === 'SCHEMA_TYPE_UNSUPPORTED').message, /doğrulanmıyor/);
});

test('aşırı derin yapı reddedilir', () => {
  let derin = { '@context': 'https://schema.org', '@type': 'WebPage', name: 'X' };
  let ucu = derin;
  for (let i = 0; i < 20; i += 1) {
    ucu.child = {};
    ucu = ucu.child;
  }
  assert.equal(validateSchemaPayload(derin).valid, false);
});

test('GEÇERSİZ ŞEMA doğrulamayı düşürür (onay engellenir)', () => {
  const sonuc = validateDraft({
    profile: { legalName: 'X', lockedFields: [] },
    seo: { title: 'X', schemaJson: { '@context': 'https://schema.org', '@type': 'Article' } },
  });
  assert.equal(sonuc.passed, false);
  assert.ok(sonuc.issues.some((i) => i.code === 'SCHEMA_REQUIRED_FIELD_MISSING' && i.severity === 'error'));
});

test('GEÇERLİ ŞEMA doğrulamayı düşürmez', () => {
  const sonuc = validateDraft({
    profile: { legalName: 'X', lockedFields: [] },
    seo: { title: 'X', schemaJson: GECERLI_ARTICLE },
  });
  assert.equal(sonuc.passed, true, JSON.stringify(sonuc.issues));
});

test('şema önerisi bir TAHMİN olduğunu söyler', () => {
  const oneri = suggestSchemaType({ canonicalUrl: 'https://a.example/sss', title: 'Sık sorulan sorular' });
  assert.equal(oneri.type, 'FAQPage');
  assert.ok(oneri.confidence > 0 && oneri.confidence <= 1, 'güven skoru olmalı');
  assert.ok(oneri.reason);
});

test('belirgin sinyal yoksa genel tür önerilir (düşük güvenle)', () => {
  const oneri = suggestSchemaType({ canonicalUrl: 'https://a.example/x', title: 'x' });
  assert.equal(oneri.type, 'WebPage');
  assert.ok(oneri.confidence < 0.5);
});

test('iletişim sayfası LocalBusiness önerir', () => {
  assert.equal(suggestSchemaType({ canonicalUrl: 'https://a.example/iletisim' }).type, 'LocalBusiness');
});

test('şablon üretilir ve zorunlu alanları taşır', () => {
  const sablon = schemaTemplate('LocalBusiness');
  assert.equal(sablon['@type'], 'LocalBusiness');
  assert.ok('name' in sablon);
  assert.ok('address' in sablon);
  assert.equal(schemaTemplate('Recipe'), null, 'desteklenmeyen tür şablonu üretilmemeli');
});

test('önizleme gerçek script bloğunu verir', () => {
  const onizleme = schemaPreview(GECERLI_ARTICLE);
  assert.match(onizleme, /^<script type="application\/ld\+json">/);
  assert.match(onizleme, /"@type": "Article"/);
});
