/**
 * İLERLEME SİNYALİ: çubuk gerçekten dolar mı.
 *
 * ⚠️⚠️ DAVRANIŞLA ÖLÇÜLÜYOR, KAYNAK TARAMASIYLA DEĞİL. Kaynakta `ilerleme(`
 *    arayan bir nöbetçi, geri çağırım bağlanmış ama HİÇ ÇAĞRILMIYORken de
 *    yeşil kalırdı. Bu depoda "kod pakette var ≠ kod çağrılıyor" sınıfı defalarca
 *    yakalandı; burada gerçek `runBrandScan` koşuluyor ve gelen haberler sayılıyor.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';

process.env.GEMINI_API_KEY = 'test-anahtar';

const { runBrandScan } = await import('../services/citation/engines/index.js');

const frenYok = { frenliMi: async () => false, hataKaydet: async () => {}, basariKaydet: async () => {} };

function sahteMotor(id, { patla = false, provider = id } = {}) {
  return {
    id,
    provider,
    label: id.toUpperCase(),
    providesSources: true,
    isAvailable: () => true,
    runQuery: async () => {
      if (patla) throw new Error('motor patladi');
      return { answer: 'Test Marka iyidir', sources: [{ uri: 'https://x.test', title: 'x' }] };
    },
  };
}

async function topla(motorlar, sorgular, tekrar) {
  const haberler = [];
  const sonuc = await runBrandScan({
    brand: { name: 'Test Marka' },
    queries: sorgular,
    runsPerQuery: tekrar,
    engines: motorlar,
    fren: frenYok,
    ilerleme: (d) => haberler.push(d),
  });
  return { haberler, sonuc };
}

test('⚠️⚠️ ilerleme GERÇEKTEN akıyor: her tamamlanan koşu için bir haber', async () => {
  const { haberler } = await topla([sahteMotor('a'), sahteMotor('b')], ['s1', 's2'], 2);
  assert.equal(haberler.length, 8, '2 motor × 2 sorgu × 2 tekrar = 8 koşu');
  assert.deepEqual(haberler.map((h) => h.tamamlanan), [1, 2, 3, 4, 5, 6, 7, 8],
    'sayaç birer birer ve geri gitmeden ilerlemeli');
});

test('⚠️⚠️ TOPLAM ÇAĞRI ANINDA BİLİNİYOR ve hiç değişmiyor (çubuk geri gitmesin)', async () => {
  const { haberler } = await topla([sahteMotor('a'), sahteMotor('b')], ['s1', 's2'], 2);
  const paydalar = new Set(haberler.map((h) => h.toplam));
  assert.deepEqual([...paydalar], [8],
    'payda sonradan öğrenilseydi yüzde tarama ortasında geri sıçrardı');
});

test('⚠️ patlayan motor sayacı GERİ ALMIYOR: yapılan iş yapılmış sayılır', async () => {
  const { haberler } = await topla([sahteMotor('iyi'), sahteMotor('kotu', { patla: true })], ['s1'], 2);
  assert.equal(haberler.length, 2, 'yalnız sağlam motorun koşuları haber üretti');
  assert.equal(haberler.at(-1).toplam, 4, 'payda hâlâ 4: eksik ölçüm çubuğun dolmamasıyla görünür');
  assert.ok(haberler.at(-1).tamamlanan < haberler.at(-1).toplam,
    'çubuğun %100e ulaşmaması ölçümün eksik kaldığının kendisi');
});

test('⚠️ geri çağırım PATLARSA tarama düşmüyor (ölçüm asıl iş, gösterge süs)', async () => {
  const sonuc = await runBrandScan({
    brand: { name: 'Test Marka' },
    queries: ['s1'],
    runsPerQuery: 1,
    engines: [sahteMotor('a')],
    fren: frenYok,
    ilerleme: () => { throw new Error('panel tarafı bozuk'); },
  });
  assert.equal(sonuc.byEngine.a.totalRuns, 1, 'tarama tamamlanmalıydı');
  assert.ok(!sonuc.byEngine.a.error, 'gösterge hatası motoru düşürmemeli');
});

test('geri çağırım VERİLMEZSE hiçbir şey değişmiyor (varsayılan bedelsiz)', async () => {
  const sonuc = await runBrandScan({
    brand: { name: 'Test Marka' },
    queries: ['s1', 's2'],
    runsPerQuery: 1,
    engines: [sahteMotor('a')],
    fren: frenYok,
  });
  assert.equal(sonuc.byEngine.a.totalRuns, 2);
});
