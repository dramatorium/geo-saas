/**
 * Landing pricing section ↔ config/plans.js sync guard.
 *
 * 07-26'da fiyat bölümü kaldırılırken ölçülen gerçek: ilan edilen rakamlar
 * backend kataloğundan kopmuştu (Pro ₺4.999 yazıyordu, katalog ₺2.990'dı;
 * "500 tarama/ay" yazıyordu, limit 30'du). 08-04'te bölüm geri gelirken bu
 * test kondu: beklentiler config/plans.js'ten TÜRETİLİR — katalog değişip
 * HTML unutulursa (veya tersi) bu test kırılır. Statik sayı kopyalama;
 * kaynak tek: config/plans.js.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { BILLING_PACKAGES, PLAN_LIMITS } from '../config/plans.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const html = readFileSync(path.join(ROOT, 'public', 'index.html'), 'utf8');

// ₺2.990 biçimi — tr-TR binlik ayracı nokta
const lira = (n) => '₺' + Number(n).toLocaleString('tr-TR');

function fiyatSection() {
  const start = html.indexOf('<section class="block" id="fiyat">');
  assert.notEqual(start, -1, '#fiyat bölümü index.html\'de yok');
  const end = html.indexOf('</section>', start);
  assert.notEqual(end, -1, '#fiyat bölümü kapanmıyor');
  return html.slice(start, end);
}

test('fiyat bölümü katalogdaki gerçek fiyatları ilan ediyor', () => {
  const sec = fiyatSection();
  assert.ok(sec.includes('₺0'), 'ücretsiz plan ₺0 göstermeli');
  for (const pkg of Object.values(BILLING_PACKAGES)) {
    assert.ok(
      sec.includes(lira(pkg.priceTRY)),
      `${pkg.id} fiyatı (${lira(pkg.priceTRY)}) bölümde yok — config/plans.js ile HTML ayrıştı`
    );
  }
});

test('fiyat bölümü katalogdaki gerçek limitleri ilan ediyor', () => {
  const sec = fiyatSection();
  const { FREE, PRO, AGENCY } = PLAN_LIMITS;
  assert.ok(sec.includes(`${FREE.sites} site`), 'FREE site sayısı');
  assert.ok(sec.includes(`${FREE.manualScans} manuel tarama`), 'FREE manuel tarama');
  assert.ok(sec.includes(`${PRO.sites} site`), 'PRO site sayısı');
  assert.ok(sec.includes(`${PRO.manualScans} manuel tarama`), 'PRO manuel tarama');
  assert.ok(sec.includes(`Site başına ${PRO.competitorsPerSite} rakip`), 'PRO rakip limiti');
  assert.ok(sec.includes(`${AGENCY.sites} site`), 'AGENCY site sayısı');
  assert.ok(sec.includes(`${AGENCY.manualScans} manuel tarama`), 'AGENCY manuel tarama');
  assert.ok(sec.includes(`Site başına ${AGENCY.competitorsPerSite} rakip`), 'AGENCY rakip limiti');
});

test('07-26\'nın yanlış rakamları geri sızmadı', () => {
  const sec = fiyatSection();
  for (const stale of ['4.999', '1.999', '45.000', '8.000', '500 tarama', 'pp-was']) {
    assert.ok(!sec.includes(stale), `bayat değer bölümde: "${stale}"`);
  }
});

test('JSON-LD offers da katalogla aynı (şema ↔ katalog)', () => {
  for (const pkg of Object.values(BILLING_PACKAGES)) {
    assert.ok(
      html.includes(`"price":"${pkg.priceTRY}"`),
      `şemadaki offer fiyatı ${pkg.priceTRY} değil — config/plans.js ile JSON-LD ayrıştı`
    );
  }
});
