/**
 * Billing catalog (config/plans.js) — server-side source of truth for prices,
 * plan limits and ranks. Client values are never trusted, so these must be
 * stable and tamper-resistant.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  BILLING_PACKAGES,
  getPlanLimits,
  getPaketLimitleri,
  getBillingPackage,
  listBillingPackages,
  formatTRY,
} from '../../config/plans.js';

test('getBillingPackage resolves a known id and trims input', () => {
  assert.equal(getBillingPackage('  yapay-zeka-danismanlik  ').plan, 'PRO');
  assert.equal(getBillingPackage('yapay-zeka-danismanlik').billingType, 'SUBSCRIPTION');
  assert.equal(getBillingPackage('legacy-one-time-package'), null);
});

test('getBillingPackage returns null for unknown/empty id', () => {
  assert.equal(getBillingPackage('nope'), null);
  assert.equal(getBillingPackage(''), null);
  assert.equal(getBillingPackage(null), null);
});

test('catalog is frozen (cannot be mutated at runtime)', () => {
  assert.throws(() => { BILLING_PACKAGES['yapay-zeka-danismanlik'].priceTRY = 1; });
});

test('listBillingPackages returns copies, not catalog references', () => {
  const list = listBillingPackages();
  list[0].priceTRY = -1;
  assert.notEqual(getBillingPackage(list[0].id).priceTRY, -1);
});

test('plan limits match the subscription-only product model', () => {
  assert.deepEqual(getPlanLimits('FREE'), {
    sites: 1,
    manualScans: 1,
    manualScanPeriod: 'LIFETIME',
    scheduledScans: false,
    competitorsPerSite: 0,
    injector: false,
    contentDrafts: 0,
    taramaSikligi: 'HAFTALIK',
  });
  assert.equal(getPlanLimits('PRO').sites, 3);
  assert.equal(getPlanLimits('PRO').manualScans, 30);
  assert.equal(getPlanLimits('AGENCY').sites, 25);
  assert.equal(getPlanLimits('AGENCY').manualScans, 300);
  // İçerik taslağı üretimi LLM parası harcıyor → FREE'de kapalı, ücretlide kotalı.
  assert.equal(getPlanLimits('FREE').contentDrafts, 0);
  assert.equal(getPlanLimits('PRO').contentDrafts, 30);
  assert.equal(getPlanLimits('AGENCY').contentDrafts, 300);
  // Kademe HER ZAMAN haftalık; günlük yalnız pakette satılıyor.
  assert.equal(getPlanLimits('PRO').taramaSikligi, 'HAFTALIK');
});

/* ⚠️ Paket övergüsü = satılan ile verilen arasındaki tek bağ. Landing matrisinde
   "SEO Danışmanlığı"nda yapısal sinyal deploy ✗; kademesi PRO olduğu için
   kademeye bakan kod injector'ı AÇIYORDU (08-14 düzeltmesi). */
test('paket limitleri kademenin üstüne biner (satılan ile verilen aynı olsun)', () => {
  assert.equal(getPaketLimitleri('PRO', 'seo-danismanlik').injector, false);
  assert.equal(getPaketLimitleri('PRO', 'yapay-zeka-danismanlik').injector, true);
  assert.equal(getPaketLimitleri('PRO', 'kurumsal-danismanlik').taramaSikligi, 'GÜNLÜK');
  // Kota anahtarları paketten gelmiyor → kademeden aynen geçiyor.
  assert.equal(getPaketLimitleri('PRO', 'seo-danismanlik').manualScans, 30);
  // Bilinmeyen/boş paket → yalnız kademe (eski aboneliklerin geçiş davranışı).
  assert.equal(getPaketLimitleri('PRO', null).injector, true);
  assert.equal(getPaketLimitleri('PRO', 'olmayan-paket').injector, true);
});

/* ⚠️ ÖVERGÜ TEK YÖNLÜ: yalnız kısıtlar. Eski birleşim `{...taban, ...limitler}`
   simetrikti ve FREE'ye indirilmiş bir workspace'te ACTIVE paket satırı injector'ı
   ve GÜNLÜK taramayı geri AÇIYORDU (08-14 ikinci tur ölçümü). Aşağıdaki üç satır
   ESKİ KODDA DÜŞER. */
test('paket övergüsü kademeyi GENİŞLETEMEZ (yalnız kısıtlar)', () => {
  assert.equal(getPaketLimitleri('FREE', 'kurumsal-danismanlik').injector, false);
  assert.equal(getPaketLimitleri('FREE', 'yapay-zeka-danismanlik').injector, false);
  // Sıklık yükseltmesi kademe zamanlanmış tarama vermiyorsa uygulanmaz.
  assert.equal(getPaketLimitleri('FREE', 'kurumsal-danismanlik').taramaSikligi, 'HAFTALIK');
  // FREE'nin kendi kotaları paketten etkilenmiyor.
  assert.equal(getPaketLimitleri('FREE', 'kurumsal-danismanlik').manualScans, 1);
  assert.equal(getPaketLimitleri('FREE', 'kurumsal-danismanlik').contentDrafts, 0);
  // Üst kademede satılan hak aynen duruyor (kimsenin hakkı kapanmadı).
  assert.equal(getPaketLimitleri('AGENCY', 'kurumsal-danismanlik').taramaSikligi, 'GÜNLÜK');
  assert.equal(getPaketLimitleri('AGENCY', 'kurumsal-danismanlik').manualScans, 300);
});

test('formatTRY produces a 2-decimal string', () => {
  assert.equal(formatTRY(990), '990.00');
  assert.equal(formatTRY('3990'), '3990.00');
});
