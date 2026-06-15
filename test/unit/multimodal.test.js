import { test } from 'node:test';
import assert from 'node:assert/strict';
import { analyzeMultimodal } from '../../services/seo/multimodal.js';

test('analyzeMultimodal: alt-metinsiz görsel + video/şema yok → düşük skor + öneriler', () => {
  const html = '<html><body><h1>x</h1><img src="a.jpg"><img src="b.jpg"><p>metin</p></body></html>';
  const m = analyzeMultimodal(html);
  assert.equal(m.imageCount, 2);
  assert.equal(m.signals.imageAltCoverage, false);  // alt yok
  assert.equal(m.signals.video, false);
  assert.equal(m.signals.speakable, false);
  assert.ok(m.recommendations.some((r) => /alt metni/i.test(r)));
  assert.ok(m.recommendations.some((r) => /ImageObject/.test(r)));
  assert.ok(m.recommendations.some((r) => /Speakable/.test(r)));
  assert.ok(m.score < 60);
});

test('analyzeMultimodal: alt+ImageObject+video+VideoObject+Speakable → yüksek skor', () => {
  const html = `<html><body>
    <img src="a.jpg" alt="iç cephe boya"><img src="b.jpg" alt="dış cephe">
    <iframe src="https://www.youtube.com/embed/abc"></iframe>
    <script type="application/ld+json">{"@type":"ImageObject"}</script>
    <script type="application/ld+json">{"@type":"VideoObject"}</script>
    <script type="application/ld+json">{"@type":"WebPage","speakable":{"@type":"SpeakableSpecification"}}</script>
  </body></html>`;
  const m = analyzeMultimodal(html);
  assert.equal(m.signals.imageAltCoverage, true);   // 2/2 alt
  assert.equal(m.signals.video, true);
  assert.equal(m.signals.imageObjectSchema, true);
  assert.equal(m.signals.videoObjectSchema, true);
  assert.equal(m.signals.speakable, true);
  assert.equal(m.grade, 'good');
  assert.ok(m.score >= 60);
});

test('analyzeMultimodal: görsel yoksa güvenli (alt kapsama 0, video önerisi var)', () => {
  const m = analyzeMultimodal('<html><body><p>sadece metin</p></body></html>');
  assert.equal(m.imageCount, 0);
  assert.equal(m.imageAltCoverage, 0);
  assert.equal(m.videoCount, 0);
  assert.ok(m.recommendations.some((r) => /video/i.test(r)));
});
