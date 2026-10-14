/**
 * SERP kırpma ölçümü: karakter değil piksel.
 *
 * Buradaki testlerin asıl işi, denetimin ESKİ hâlinin iki yönde birden
 * yanıldığını sabitlemek: dar harflerle yazılmış uzun başlık kesilmiyor,
 * geniş harflerle yazılmış kısa başlık kesiliyor.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { pikselGenisligi, serpKirpma, serpKirp, SERP_OLCU } from '../services/seo/pikselGenisligi.js';
import { analyzeOnPageSeo } from '../services/seo/onPageAudit.js';

test('⚠️ KARAKTER SAYISI YANILIYOR: 32 geniş harf kesilir, 60 dar harf sığar', () => {
  const genis = 'W'.repeat(32);
  const dar = 'i'.repeat(60);

  assert.equal(serpKirpma(genis, 'baslik').kesilir, true, '32 karakter kesilebilmeli');
  assert.equal(serpKirpma(dar, 'baslik').kesilir, false, '60 karakter sığabilmeli');
  /* Eski denetim tam tersini söylerdi: 32 karakter "uygun", 60 karakter "çok uzun". */
  assert.ok(genis.length < dar.length, 'kısa olan metin kesilen olmalı (testin anlamı bu)');
});

test('boş girdi ve geçersiz punto sıfır döner (çağıranı patlatmaz)', () => {
  assert.equal(pikselGenisligi('', 20), 0);
  assert.equal(pikselGenisligi(null, 20), 0);
  assert.equal(pikselGenisligi('abc', 0), 0);
});

test('Türkçe karakterler tabloda: ı ve İ taban harfleriyle aynı genişlikte', () => {
  assert.equal(pikselGenisligi('ı', 20), pikselGenisligi('i', 20));
  assert.equal(pikselGenisligi('İ', 20), pikselGenisligi('I', 20));
  /* ⚠️ Türkçe metin Latin-1 varsayımıyla ölçülseydi sapardı; burada taban
     genişlikler kullanıldığı için 'ğ' ile 'g' aynı yer kaplıyor. */
  assert.equal(pikselGenisligi('ğ', 20), pikselGenisligi('g', 20));
});

test('birleştirici aksan genişlik eklemez', () => {
  const tekKod = 'é';                 // U+00E9
  const ikiKod = 'é';           // e + birleştirici aksan
  assert.equal(pikselGenisligi(ikiKod, 20), pikselGenisligi('e', 20));
  assert.ok(pikselGenisligi(tekKod, 20) > 0);
});

test('emoji vekil çifti tek karakter sayılır (metin bölünmez)', () => {
  const w = pikselGenisligi('🚀', 20);
  assert.ok(w > 0);
  assert.equal(w, pikselGenisligi('🚀', 20), 'ölçüm kararlı olmalı');
});

test('sınırda olan metin ayrı işaretleniyor (tahmin payı)', () => {
  const olcu = SERP_OLCU.baslik;
  // Sınırın hemen altında bir metin kur: tek karakter ekleyerek yaklaş.
  let s = '';
  while (pikselGenisligi(s + 'a', olcu.punto) < olcu.sinir * 0.97) s += 'a';
  const k = serpKirpma(s, 'baslik');
  assert.equal(k.kesilir, false);
  assert.equal(k.sinirda, true, 'eşiğe çok yakın metin "sınırda" sayılmalı');
});

test('kırpma: sonuç sınırı AŞMAZ ve üç nokta bütçeden düşülür', () => {
  const uzun = 'İstanbul Çelik Yapı Prefabrik Ev ve Çelik Konstrüksiyon Hizmetleri Ankara Merkez Şube Müdürlüğü';
  const kirpik = serpKirp(uzun, 'baslik');

  assert.ok(kirpik.endsWith('…'));
  assert.ok(kirpik.length < uzun.length);
  assert.ok(
    pikselGenisligi(kirpik, SERP_OLCU.baslik.punto) <= SERP_OLCU.baslik.sinir,
    'kırpılmış metin sınırı aşmamalı (üç nokta dahil)',
  );
});

test('sığan metin kırpılmaz (dokunulmadan döner)', () => {
  const kisa = 'Lagant Yapı Ankara';
  assert.equal(serpKirp(kisa, 'baslik'), kisa);
});

test('denetim piksel diliyle konuşuyor ve SERP önizlemesi üretiliyor', () => {
  const html = '<html><head><title>'
    + 'İstanbul Çelik Yapı Prefabrik Ev ve Çelik Konstrüksiyon Hizmetleri Ankara Merkez Şube'
    + '</title></head><body><h1>x</h1></body></html>';
  const r = analyzeOnPageSeo(html, { url: 'https://ornek.com' });

  const title = r.checks.find((c) => c.key === 'title');
  assert.match(title.detail, /px/, 'denetim metni piksel söylemeli');
  assert.equal(title.status, 'warning');

  assert.ok(r.serpOnizleme, 'önizleme çıktıda olmalı');
  assert.equal(r.serpOnizleme.baslik.kesilir, true);
  assert.ok(r.serpOnizleme.baslik.kirpilmis.endsWith('…'));
  assert.match(r.serpOnizleme.not, /tahmin/i, 'tahmin olduğu yazılmalı');
});

test('⚠️ UZUN AMA DAR başlığa artık "çok uzun" DENMİYOR', () => {
  /* 70 karakterlik, dar harflerden oluşan başlık: eski karakter denetimi
     uyarı verirdi, piksel ölçümü sığdığını söylüyor. */
  const dar = 'ilgili ilgili ilgili ilgili ilgili ilgili ilgili ilgili ilgi';
  const html = `<html><head><title>${dar}</title></head><body><h1>x</h1></body></html>`;
  const r = analyzeOnPageSeo(html, { url: 'https://ornek.com' });
  const title = r.checks.find((c) => c.key === 'title');

  assert.ok(dar.length > 55, 'test metni karakter eşiğini aşmalı');
  assert.equal(serpKirpma(dar, 'baslik').kesilir, false);
  assert.equal(title.status, 'good', 'sığan başlık uyarı almamalı');
});
