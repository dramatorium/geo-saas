// Regresyon (güvenlik): JSON-LD <script> bloğuna gömülen tenant verisi HTML-kaçışlı
// olmalı. Aksi halde </script> içeren bir alan (ör. kötü niyetli bir Google yorumu ya
// da companyName) bloktan kaçar → worker'ın head.append(scriptBlock, {html:true}) ile
// müşterinin CANLI sitesine stored XSS basılır. Kaynak: boostEngine.generateSemanticAssets.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import boostEngine from '../../services/boostEngine.js';

const PAYLOAD = '</script><script>alert(1)</script>';

test('generateSemanticAssets: companyName içindeki </script> kaçırılır (stored XSS guard)', () => {
  const { scriptBlock, jsonLd } = boostEngine.generateSemanticAssets({
    companyName: `Acme ${PAYLOAD}`,
    websiteUrl: 'https://acme.example',
    industryKeywords: ['çiçek'],
    lang: 'tr',
  });

  // 1) Ham breakout dizisi blokta GÖRÜNMEMELİ.
  assert.ok(
    !scriptBlock.includes('</script><script>alert'),
    'companyName breakout kaçışsız sızdı → stored XSS'
  );
  // 2) Yalnızca meşru sarmalayıcı <script>'ler olmalı (enjekte fazlası yok).
  const openers = scriptBlock.match(/<script\b/g) || [];
  assert.equal(openers.length, jsonLd.length, 'beklenmeyen <script açılışı (kaçış başarısız)');
  // 3) Anlam korunur: JSON hâlâ geçerli ve ad birebir geri çözülür.
  const firstBlock = scriptBlock
    .split('</script>')[0]
    .replace('<script type="application/ld+json">', '')
    .trim();
  const parsed = JSON.parse(firstBlock);
  assert.equal(parsed.name, `Acme ${PAYLOAD}`, 'kaçış JSON anlamını bozmamalı (parser geri çözer)');
});

test('generateSemanticAssets: reviewBody (ham Google yorumu) kaçırılır', () => {
  const { scriptBlock } = boostEngine.generateSemanticAssets({
    companyName: 'Temiz İşletme',
    websiteUrl: 'https://acme.example',
    industryKeywords: ['restoran'],
    lang: 'tr',
    reviews: { rating: 4.8, reviewCount: 12, reviews: [{ text: PAYLOAD, rating: 5 }] },
  });

  assert.ok(scriptBlock.includes('reviewBody'), 'review schema üretilmeli (test ön koşulu)');
  assert.ok(
    !scriptBlock.includes('</script><script>alert'),
    'reviewBody breakout kaçışsız sızdı → stored XSS'
  );
  assert.ok(scriptBlock.includes('\\u003c'), 'kaçış \\u003c biçiminde olmalı');
});
