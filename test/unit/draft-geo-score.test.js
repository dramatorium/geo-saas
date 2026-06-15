import { test } from 'node:test';
import assert from 'node:assert/strict';
import { scoreDraftContent } from '../../services/content/contentDrafts.js';

test('scoreDraftContent: zayıf taslak (sade) → düşük skor + kaynak/istatistik önerisi', () => {
  const html = '<!-- wp:heading --><h2>Boya hizmetleri</h2><!-- /wp:heading --><!-- wp:paragraph --><p>İç ve dış cephe boya yapıyoruz.</p><!-- /wp:paragraph -->';
  const gs = scoreDraftContent(html);
  assert.ok(gs);
  assert.ok(gs.score < 75);                       // good eşiğinin altında
  assert.ok(gs.recommendations.length > 0);
  // kaynak + istatistik eksik → öneri metni içermeli
  assert.ok(gs.recommendations.some((r) => /kaynak/i.test(r)));
  assert.ok(gs.recommendations.some((r) => /statistik/i.test(r))); // "İstatistik" (TR İ) → "statistik" eşleşir
});

test('scoreDraftContent: zengin taslak (istatistik+kaynak+alıntı+SSS) → yüksek skor', () => {
  const html = `
    <h2>Çiçek bakımı rehberi</h2>
    <p>Araştırmaya göre saksı çiçeklerinin %85'i fazla sulamadan ölür; %40'ı ise yetersiz ışıktan (kaynak: bahçe-derneği).</p>
    <p>Uzmanlar şöyle diyor: <blockquote>"Haftada 2 kez yeterlidir."</blockquote></p>
    <p><a href="https://example.com/kaynak">İlgili araştırma</a> ve <a href="https://baska.com">ikinci kaynak</a>.</p>
    <h2>Sık sorulan sorular</h2>
    <h3>Ne sıklıkla sulanır?</h3><p>Haftada 2 kez.</p>
    <h3>Güneş gerekir mi?</h3><p>Evet.</p>
    <h3>Hangi gübre?</h3><p>Organik.</p>`;
  const gs = scoreDraftContent(html);
  assert.ok(gs.score >= 75);
  assert.equal(gs.grade, 'good');
});

test('scoreDraftContent: içerik yoksa null', () => {
  assert.equal(scoreDraftContent(''), null);
  assert.equal(scoreDraftContent(null), null);
});
