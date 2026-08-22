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

/* ═══════ 2026-08-22: mutasyon kampanyasında bulunan kapsam boşlukları ═══════ */

test('⚠️⚠️ KISA marka adı (≤2 harf) EK TOLERANSI almıyor: yanlış "anıldı" üretmesin', () => {
  /* ⚠️ `tokenMatches` içindeki `needleToken.length < 3` koruması YÜK TAŞIYOR ama
     hiçbir test onu tutmuyordu (mutasyonla ölçüldü: `< 3` -> `< 1` yapıldı ve
     SÜİT YEŞİL KALDI). Koruma kalkınca iki harfli bir marka, sıradan Türkçe
     cümlelerde "anıldı" sayılıyor:
       'EV' + "evde kalmak gerekiyor"     -> mentioned TRUE
       'İŞ' + "işte tam da bunu diyorum"  -> mentioned TRUE
       'OK' + "okun yönü değişti"         -> mentioned TRUE
     Bu, ürünün sattığı sayıyı ŞİŞİREN yönde bir hata: marka anılmadığı hâlde
     görünürlük puanı artıyor. Ürünün konumu dürüst ölçüm olduğu için yanlış
     pozitif, yanlış negatiften daha pahalı.
     ⚠️ Türk şirket adlarında iki harfli token gerçekçi: `legalSuffixStrippedName`
        "A.Ş."yi soyduktan sonra geriye kısa bir çekirdek kalabiliyor. */
  for (const [ad, cevap] of [
    ['EV', 'evde kalmak gerekiyor'],
    ['İŞ', 'işte tam da bunu diyorum'],
    ['OK', 'okun yönü değişti'],
  ]) {
    const r = detectBrand({ answer: cevap, sources: [], brand: { name: ad, domain: 'x.com' } });
    assert.equal(r.mentioned, false,
      `'${ad}' markası "${cevap}" cümlesinde anıldı sayıldı: yanlış pozitif, skor şişiyor`);
  }
});

test('kısa marka adı TAM eşleşmede hâlâ yakalanıyor (aşırı düzeltme yok)', () => {
  /* Koruma yalnız EK TOLERANSINI kapatıyor; adın kendisi geçiyorsa sayılmalı,
     yoksa iki harfli markalar hiç ölçülemezdi. */
  for (const [ad, cevap] of [
    ['EV', 'EV markası bu işi iyi yapıyor'],
    ['OK', 'OK firması öneriliyor'],
  ]) {
    const r = detectBrand({ answer: cevap, sources: [], brand: { name: ad, domain: 'x.com' } });
    assert.equal(r.mentioned, true, `'${ad}' tam eşleşmede kaçtı: iki harfli marka hiç ölçülemez`);
  }
});

test('⚠️ üç harften itibaren ek toleransı ÇALIŞIYOR (sınır doğru yerde)', () => {
  /* Sınırın 3 olması keyfî değil: iki harfli önekler Türkçede çok yaygın ve
     ek listesiyle birleşince gürültü üretiyor; üç harf o gürültüyü kesiyor. */
  const r = detectBrand({ answer: 'Egede tatil yaptık', sources: [], brand: { name: 'Ege', domain: 'x.com' } });
  assert.equal(r.mentioned, true, 'üç harfli markada ek toleransı çalışmıyor');
});
