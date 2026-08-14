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
    /* 08-14 ürün kararı: "free pakette sadece ilk 1 rakip görünmeli". Eskiden 0
       ve kapılar falsy kontrolüyle 403 veriyordu. Rakip takibi (sayı) ile rakip
       KEŞFİ (bayrak) ayrıldı: keşif LLM parası harcıyor, FREE'de kapalı kaldı.
       Ayrıntı ve maliyet ölçümü: test/rakip-limiti.test.js. */
    competitorsPerSite: 1,
    competitorDiscovery: false,
    injector: false,
    contentDrafts: 0,
    boostRuns: 0,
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
  /* Boost/varlık üretimi de LLM parası (ölçüm: koşu başına 1-2 `generate` + 9
     sayfa çekimi) → FREE'de kapalı, ücretlide aylık kotalı. Kurulumdaki ilk
     üretim bu kotadan muaf (site slotuyla ölçülüyor, bkz. boostQuota.js). */
  assert.equal(getPlanLimits('FREE').boostRuns, 0);
  assert.equal(getPlanLimits('PRO').boostRuns, 30);
  assert.equal(getPlanLimits('AGENCY').boostRuns, 300);
});

/* ⚠️ "Kademede tanımlı olmayan yeni bir bayrak KAPALI sayılır" kuralının ikinci
   yarısı: bir hakkı SATMADAN önce `PLAN_LIMITS`e yazmak zorunlu. Bu test, yeni
   bir limit eklenirken üç kademenin birden güncellenmesini şart koşuyor; biri
   unutulursa (undefined) burada kırılır, canlıda "sessizce sınırsız" olmaz. */
test('her kota anahtarı ÜÇ kademede de tanımlı (yarım eklenen limit sınırsız olmasın)', () => {
  const anahtarlar = ['sites', 'manualScans', 'competitorsPerSite', 'contentDrafts', 'boostRuns'];
  for (const kademe of ['FREE', 'PRO', 'AGENCY']) {
    for (const anahtar of anahtarlar) {
      assert.equal(typeof getPlanLimits(kademe)[anahtar], 'number', `${kademe}.${anahtar} sayı olmalı`);
    }
  }
});

/* ⚠️ Paket övergüsü = satılan ile verilen arasındaki tek bağ. Landing matrisinde
   "SEO Danışmanlığı"nda yapısal sinyal deploy ✗; kademesi PRO olduğu için
   kademeye bakan kod injector'ı AÇIYORDU (08-14 düzeltmesi). */
test('paket limitleri kademenin üstüne biner (satılan ile verilen aynı olsun)', () => {
  assert.equal(getPaketLimitleri('PRO', 'seo-danismanlik').injector, false);
  assert.equal(getPaketLimitleri('PRO', 'yapay-zeka-danismanlik').injector, true);
  assert.equal(getPaketLimitleri('PRO', 'kurumsal-danismanlik').taramaSikligi, 'GÜNLÜK');
  /* SAYI övergüsünün canlıdaki ilk kullanımı (08-14 rakip kararı): "seoda 3
     rakip sadece", diğer iki pakette kademenin "hepsi"si. */
  assert.equal(getPaketLimitleri('PRO', 'seo-danismanlik').competitorsPerSite, 3);
  assert.equal(getPaketLimitleri('PRO', 'kurumsal-danismanlik').competitorsPerSite, getPlanLimits('PRO').competitorsPerSite);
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
  /* Sayı dalının ters yönü: `seo-danismanlik` 3 rakip veriyor ama kademe 1;
     FREE'ye düşmüş müşteride 3 DEĞİL 1 çıkmalı (Math.min). */
  assert.equal(getPaketLimitleri('FREE', 'seo-danismanlik').competitorsPerSite, 1);
  // Üst kademede satılan hak aynen duruyor (kimsenin hakkı kapanmadı).
  assert.equal(getPaketLimitleri('AGENCY', 'kurumsal-danismanlik').taramaSikligi, 'GÜNLÜK');
  assert.equal(getPaketLimitleri('AGENCY', 'kurumsal-danismanlik').manualScans, 300);
});

/* `boostRuns` bilerek hiçbir paket övergüsünde yok: övergü yalnız kısıtladığı için
   oraya yazmak bugün verilen hakkı daraltmak olurdu. Bu test iki şeyi kilitliyor:
   (1) kademe değeri paketten geçerken bozulmuyor, (2) biri sessizce
   `limitler: { boostRuns: ... }` eklerse (sayı → Math.min) burada görünür olur.
   ⚠️ Sayı tipinin `Math.min` davranışı ayrı test edilmiyor; `kisitlayiciBirlesim`
      dışa açık değil ve aynı dal `manualScans` ile zaten kapsanıyor. */
test('boostRuns paket övergüsünden etkilenmiyor (kademe ne diyorsa o)', () => {
  assert.equal(getPaketLimitleri('PRO', 'seo-danismanlik').boostRuns, 30);
  assert.equal(getPaketLimitleri('PRO', 'kurumsal-danismanlik').boostRuns, 30);
  assert.equal(getPaketLimitleri('AGENCY', 'yapay-zeka-danismanlik').boostRuns, 300);
  // FREE'ye indirilmiş ama ACTIVE paket satırı duran workspace: hak geri açılmaz.
  assert.equal(getPaketLimitleri('FREE', 'kurumsal-danismanlik').boostRuns, 0);
  for (const paket of Object.values(BILLING_PACKAGES)) {
    assert.equal(paket.limitler.boostRuns, undefined, `${paket.id} boostRuns övergüsü eklemiş`);
  }
});

test('formatTRY produces a 2-decimal string', () => {
  assert.equal(formatTRY(990), '990.00');
  assert.equal(formatTRY('3990'), '3990.00');
});
