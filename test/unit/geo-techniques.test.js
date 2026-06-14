import { test } from 'node:test';
import assert from 'node:assert/strict';
import { analyzeGeoTechniques } from '../../services/seo/geoTechniques.js';

test('analyzeGeoTechniques: dört tekniği de içeren içerik → yüksek skor, öneri yok', () => {
  const html = `<body>
    <p>Pazarın %45'i AI aramaya kaydı; 12.000 kullanıcı ölçüldü.</p>
    <p>Bir <a href="https://princeton.edu/geo">araştırmaya göre</a> görünürlük arttı.</p>
    <blockquote>"Bu yöntem işimizi büyüttü."</blockquote>
    <h2>Sıkça sorulan sorular</h2><p>Nasıl çalışır? Ne kadar sürer? Fiyat nedir?</p>
  </body>`;
  const r = analyzeGeoTechniques(html);
  assert.deepEqual(r.signals, { statistics: true, citations: true, quotations: true, faq: true });
  assert.equal(r.score, 100);
  assert.equal(r.recommendations.length, 0);
});

test('analyzeGeoTechniques: çıplak içerik → düşük skor + tüm öneriler', () => {
  const r = analyzeGeoTechniques('<body><p>Biz iyi bir firmayız ve hizmet veririz.</p></body>');
  assert.equal(r.signals.statistics, false);
  assert.equal(r.signals.citations, false);
  assert.equal(r.grade, 'critical');
  assert.ok(r.recommendations.length >= 3);
  assert.match(r.recommendations[0], /Kaynak/); // en yüksek etkili teknik önce
});

test('analyzeGeoTechniques: boş/bozuk girdi güvenli', () => {
  const r = analyzeGeoTechniques('');
  assert.equal(r.score, 0);
  assert.equal(r.grade, 'critical');
});
