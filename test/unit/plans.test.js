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
    /* ⚠️⚠️ MOTOR SETİ (09-03 kullanıcı kararı, 09-07'de genişletildi): ücretsiz
       kademe Gemini, ChatGPT ve Google AI Mode ile ölçüyor. Daha önce
       REDDEDİLMİŞ bir daraltma ve gerekçesi hâlâ geçerli (paket değiştiren
       müşterinin skoru ölçüm setine göre değişiyor, gerçek görünürlük değişimi
       değil); bilerek alındı ve `enginesNarrowedByPlan` ile panelde
       SÖYLENİYOR. Sessiz daraltma bu üründe kabul edilemez.
       ⚠️⚠️ TAVAN DEĞİL AÇIK LİSTE, çünkü `ai_mode` öncelik sırasında 6. ve
          tavan yalnız "ilk N" diyebiliyor; tavanla vermek ücretsiz pakete altı
          motor açmak olurdu. Sırayı değiştirmek de elendi: ücretli paketlerin
          içeriğini değiştirirdi. */
    motorTavani: 3,
    motorlar: ['gemini', 'openai', 'ai_mode'],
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
    /* 08-14 ürün kararı: FREE'de AI ölçümü AÇIK. Ömür boyu 1 tarama + haftalık
       nöbet kapalı olduğu için üst sınır TEK SEFER (ölçüm: 5 sorgu × 3 tekrar ×
       etkin motor + rakip başına 5 × 1 × motor). FREE'nin işlevi "AI'da
       görünmüyorum" ölçümünü göstermek; bunu kapatmak mıknatısı söker.
       Gerekçenin tamamı config/plans.js'te. */
    aiVisibility: true,
    /* Otonom döngü FREE'de zaten yok (`scheduledScans:false`); bayrak DÜRÜST
       yazılıyor ki nöbet bir gün FREE'ye açılırsa ücretli atıf taraması sessizce
       başlamasın. */
    otomatikAiTaramasi: false,
    /* ⚠️ FREE'nin tek taraması RAKİPLİ (1 rakip × 40 çağrı, ömürde bir kez):
       "rakibin %70, sen %20" karşılaştırması dönüşümü sağlayan şey. Aynı satır
       `seo-danismanlik`te AYLIK TEKRARLAYAN maliyet olurdu, orada kapalı. */
    rakipAiOlcumu: true,
    // Motor başına sorgu tekrarı; çağrı sayısı bununla ÇARPILIYOR (fatura kalemi).
    taramaTekrari: 3,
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
   "SEO Paketi"nda yapısal sinyal deploy ✗; kademesi PRO olduğu için
   kademeye bakan kod injector'ı AÇIYORDU (08-14 düzeltmesi). */
test('paket limitleri kademenin üstüne biner (satılan ile verilen aynı olsun)', () => {
  /* ⚠️ 09-03: SEO paketinde enjektör AÇILDI, yani bu satır artık "övergü
     kapatıyor" örneği DEĞİL. Övergünün gerçekten çalıştığını gösteren örnek
     aşağıda `competitorsPerSite` (25 -> 3) ve `manualScans` (30 -> 2). */
  assert.equal(getPaketLimitleri('PRO', 'seo-danismanlik').injector, true);
  assert.equal(getPaketLimitleri('PRO', 'yapay-zeka-danismanlik').injector, true);
  assert.equal(getPaketLimitleri('PRO', 'kurumsal-danismanlik').taramaSikligi, 'GÜNLÜK');
  /* SAYI övergüsünün canlıdaki ilk kullanımı (08-14 rakip kararı): "seoda 3
     rakip sadece", diğer iki pakette kademenin "hepsi"si. */
  /* ⚠️ 09-03 kullanıcı kararı: 3 -> 1. Övergünün kademeyi (RAKIP_HEPSI)
     gerçekten kıstığını gösteren örnek; sayı değişti, kural değil. */
  assert.equal(getPaketLimitleri('PRO', 'seo-danismanlik').competitorsPerSite, 1);
  assert.equal(getPaketLimitleri('PRO', 'kurumsal-danismanlik').competitorsPerSite, getPlanLimits('PRO').competitorsPerSite);
  /* ⚠️⚠️ 08-14 ÜRÜN KARARI, İKİNCİ TUR: "SEO pakette ai ölçüm olmalı freedeki
     gibi". Bu satır İKİ KEZ değişti: önce `30` (kademeden aynen), sonra `0`
     (ölçüm tamamen kapalıyken), şimdi `2` (ölçüm var, AYDA 2 sınırlı).
     Sayının gerekçesi config/plans.js'te ölçümle birlikte yazılı; özeti:
     2 × 120 = 240 sağlayıcı çağrısı/ay/site ve kova `COMPARISON` ile paylaşıldığı
     için 1 yazmak tek rakip kıyasında ayın ölçümünü yerdi. */
  assert.equal(getPaketLimitleri('PRO', 'seo-danismanlik').manualScans, 2);
  assert.equal(getPaketLimitleri('PRO', 'yapay-zeka-danismanlik').manualScans, 30);
  assert.equal(getPaketLimitleri('PRO', 'kurumsal-danismanlik').manualScans, 30);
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

/* ⚠️ 08-14 ÜRÜN KARARI: `boostRuns` ARTIK `seo-danismanlik` övergüsünde 0.
   Önceki tur onu bilerek açık bırakmıştı ("müşteri llms.txt'i elle kullanabilir");
   karar değişti çünkü o hak KURULUMDAKİ üretimle karşılanıyor (ONBOARDING kotadan
   muaf) ve haftalık yeniden üretim deploy edilemediği için karşılıksız LLM parası
   yakıyordu. Bu test artık üç şeyi kilitliyor: (1) SEO paketinde ÜRETİM KAPALI,
   (2) diğer iki pakette kademe değeri bozulmadan geçiyor, (3) FREE'ye indirilmiş
   workspace'te hak geri açılmıyor. */
test('boostRuns: SEO paketinde SINIRLI, diğer paketlerde kademe değeri', () => {
  /* ⚠️ 09-03 kullanıcı kararı: 0 -> 5. Kapalı değil, kısıtlı. Gerekçe "SEO
     Paketi" testinde. */
  assert.equal(getPaketLimitleri('PRO', 'seo-danismanlik').boostRuns, 5);
  assert.equal(getPaketLimitleri('PRO', 'kurumsal-danismanlik').boostRuns, 30);
  assert.equal(getPaketLimitleri('PRO', 'yapay-zeka-danismanlik').boostRuns, 30);
  assert.equal(getPaketLimitleri('AGENCY', 'yapay-zeka-danismanlik').boostRuns, 300);
  // FREE'ye indirilmiş ama ACTIVE paket satırı duran workspace: hak geri açılmaz.
  assert.equal(getPaketLimitleri('FREE', 'kurumsal-danismanlik').boostRuns, 0);
  /* Övergü TEK YÖNLÜ: hiçbir paket kademeden BÜYÜK bir sayı yazamaz (yazsa bile
     `Math.min` keser). Katalog hatasını erken yakalayan nöbetçi. */
  for (const paket of Object.values(BILLING_PACKAGES)) {
    const overgu = paket.limitler?.boostRuns;
    if (overgu === undefined) continue;
    assert.ok(
      overgu <= getPlanLimits(paket.plan).boostRuns,
      `${paket.id} kademeden büyük boostRuns övergülemiş (övergü hak AÇAMAZ)`,
    );
  }
});

/* ⚠️⚠️ 08-14 ÜRÜN KARARI, ÜRÜNÜN OMURGASI (İKİNCİ TUR): "SEO pakette ai ölçüm
   olmalı freedeki gibi" + ilk turdan devam eden "YZ ve kurumsal danışmanlıkta
   verilen hizmetler kilitli olmalı". Yani: ÖLÇÜM VAR (sınırlı), DÜZELTME YOK.
   Aşağıdaki satırlar hem ESKİ KODDA (bayraklar yoktu, SEO her şeyi alıyordu) hem
   İLK TUR KODUNDA (ölçüm tamamen kapalıydı) DÜŞER. */
test('SEO Paketi: AI ölçümü SINIRLI, düzeltme araçları AÇIK ama hacmi düşük', () => {
  const seo = getPaketLimitleri('PRO', 'seo-danismanlik');
  // ÖLÇÜM AÇIK, ama talep üzerine ve aylık sınırlı.
  assert.equal(seo.aiVisibility, true, 'ölçüm bu pakette VAR (freedeki gibi)');
  assert.equal(seo.manualScans, 2, 'ayda 2 AI görünürlük ölçümü');
  assert.equal(seo.manualScanPeriod, 'MONTHLY', 'aylık abonelikte LIFETIME mantıksız');
  assert.equal(seo.otomatikAiTaramasi, false, 'nöbet atıf taraması AÇMAMALI');
  /* ⚠️ "seo'da çağrıyı azaltsak" kararı: rakip AI baseline'ı kapalı (rakip başına
     40 çağrı; 3 rakiple tarama maliyetinin yarısı). Rakip TAKİBİ duruyor. */
  assert.equal(seo.rakipAiOlcumu, false, 'rakip atıf taraması koşmamalı');
  /* ⚠️ Tekrar sayısı KISILMADI: kaldıraç ölçüldü (120 → 80 çağrı) ama Wilson
     bandı %50'de 18 → 21, motor başına 45 → 53 puana genişliyordu. Kalite bedeli
     seçilmedi; birinci kaldıraç zaten maliyeti yarıya indirdi. */
  assert.equal(seo.taramaTekrari, 3, 'ölçüm derinliği üst paketle AYNI kalmalı');
  /* ⚠️⚠️ DÜZELTME ARAÇLARI 09-03'TE AÇILDI (kullanıcı kararı: "seo paketine
     geo paketindeki seo özellikleri ekleyelim çünkü seo pakette fazla içerik
     yok"). Paket "sitendeki sorunları görürsün ama düzeltemezsin" diyordu:
     ekranın DENETİM uçlarının hiçbiri zaten plana kapılı değildi, kapalı olan
     dört kalemin dördü de düzeltme tarafındaydı.
     ⚠️ HACİM FARKI KORUNUYOR (AI paketi 30/30): açmak eşitlemek değil.
     ⚠️ ENJEKTÖR VE BOOST BİRLİKTE AÇILDI, ayrılamaz: üretilen JSON-LD/llms.txt
        siteye enjektörle gidiyor. Biri açık diğeri kapalı olsaydı müşteri
        "üretildi ama yayınlanamıyor" ekranı görürdü. */
  assert.equal(seo.injector, true, 'enjektör kapatılmış: üretilen sinyal siteye yayınlanamaz');
  assert.equal(seo.boostRuns, 5, 'Boost hakkı değişmiş (09-03 kullanıcı sayısı: 5)');
  assert.equal(seo.contentDrafts, 15, 'içerik üretimi hakkı değişmiş (09-03 kullanıcı sayısı: 15)');
  /* ⚠️ HACİM ÜST PAKETTEN DÜŞÜK KALMAK ZORUNDA: eşitlenirse üst pakete geçme
     sebebi yalnız AI ölçümüne iner ve bu bilinçli bir karar olmalı, kaza değil. */
  const yz = getPaketLimitleri('PRO', 'yapay-zeka-danismanlik');
  assert.ok(seo.contentDrafts < yz.contentDrafts, 'içerik hacmi üst paketle eşitlenmiş');
  assert.ok(seo.boostRuns < yz.boostRuns, 'Boost hacmi üst paketle eşitlenmiş');
  // SEO paketinin SATIN ALDIĞI şeyler AÇIK kalmalı (fazla kısmak da hatadır).
  assert.equal(seo.scheduledScans, true, 'haftalık otomatik tarama satılıyor');
  assert.equal(seo.competitorsPerSite, 1, 'rakip takibi sayısı değişmiş (09-03 kullanıcı sayısı: 1)');
  assert.equal(seo.taramaSikligi, 'HAFTALIK');
});

test('Yapay Zeka ve Kurumsal paketlerinde ölçüm + otomatik tarama AÇIK (hak kapanmadı)', () => {
  for (const paketId of ['yapay-zeka-danismanlik', 'kurumsal-danismanlik']) {
    const limitler = getPaketLimitleri('PRO', paketId);
    assert.equal(limitler.aiVisibility, true, paketId);
    assert.equal(limitler.otomatikAiTaramasi, true, paketId);
    assert.equal(limitler.rakipAiOlcumu, true, paketId);
    assert.equal(limitler.taramaTekrari, 3, paketId);
    assert.equal(limitler.manualScans, 30, paketId);
    assert.equal(limitler.injector, true, paketId);
    assert.equal(limitler.boostRuns, 30, paketId);
    assert.equal(limitler.contentDrafts, 30, paketId);
  }
});

/* ⚠️ Kademede tanımlı olmayan bayrak KAPALI sayılır (`kisitlayiciBirlesim`), yani
   bir kademede yazmayı unutmak o hakkı sessizce kapatırdı. İki bayrağın da üç
   kademede BOOLEAN olması şart. */
test('AI bayrakları üç kademede de tanımlı (yarım eklenen bayrak sessizce kapanmasın)', () => {
  for (const kademe of ['FREE', 'PRO', 'AGENCY']) {
    const l = getPlanLimits(kademe);
    assert.equal(typeof l.aiVisibility, 'boolean', `${kademe}.aiVisibility`);
    assert.equal(typeof l.otomatikAiTaramasi, 'boolean', `${kademe}.otomatikAiTaramasi`);
    assert.equal(typeof l.rakipAiOlcumu, 'boolean', `${kademe}.rakipAiOlcumu`);
    assert.ok(Number(l.taramaTekrari) > 0, `${kademe}.taramaTekrari sayı olmalı`);
  }
});

/* ⚠️⚠️ MALİYET ÇARPIMI KİLİTLİ (kullanıcı: "seo'da çağrıyı azaltsak").
   Bir taramanın sağlayıcı çağrısı = sorgu × tekrar × motor, artı rakip başına
   sorgu × 1 × motor. Aşağıdaki sayılar sayaç stub'ıyla ÖLÇÜLDÜ (8 motor, 5
   sorgu): tenant 120, rakip 40. Katalog bu çarpımı bozacak şekilde değişirse
   test kırmızı verir ve fatura sürprizi olmaz. */
test('SEO paketinin tarama maliyeti üst paketin YARISI (rakip AI baseline yok)', () => {
  const MOTOR = 8;
  const SORGU = 5;
  // tenant: sorgu × tekrar × motor · rakip: sorgu × 1 × motor (rakip başına)
  const cagri = (l, rakip) => (SORGU * l.taramaTekrari * MOTOR) + (l.rakipAiOlcumu ? rakip * SORGU * MOTOR : 0);
  const seo = getPaketLimitleri('PRO', 'seo-danismanlik');
  const yz = getPaketLimitleri('PRO', 'yapay-zeka-danismanlik');
  assert.equal(cagri(seo, 3), 120, 'SEO: 5 × 3 × 8, rakip yok');
  assert.equal(cagri(yz, 3), 240, 'YZ: aynı tarama + 3 rakip × 40');
  // Aylık: SEO 2 tarama (otomatik yok) vs YZ haftalık otomatik (~4,3 tur).
  assert.equal(seo.manualScans * cagri(seo, 3), 240, 'SEO aylık çağrı/site');
  assert.ok(Math.round(4.3 * cagri(yz, 3)) / (seo.manualScans * cagri(seo, 3)) >= 4,
    'üst paketle fark 4 katın altına inerse yükseltme sebebi kalmaz');
});

/* ⚠️⚠️ ÜRÜN FARKI SAYIYLA KİLİTLENİYOR: SEO paketinin aylık AI ölçüm hakkı, üst
   paketin hakkından belirgin biçimde KÜÇÜK kalmalı. Biri bu satırı büyütmek
   isterse maliyet çarpımını yeniden yapmak zorunda (tarama başına 120 sağlayıcı
   çağrısı ölçüldü). */
test('SEO paketinin aylık ölçüm hakkı üst paketin ONDA BİRİNDEN fazla değil', () => {
  const seo = getPaketLimitleri('PRO', 'seo-danismanlik').manualScans;
  const yz = getPaketLimitleri('PRO', 'yapay-zeka-danismanlik').manualScans;
  assert.ok(seo > 0, 'ölçüm hakkı sıfırlanmış (kullanıcı kararı: freedeki gibi VAR)');
  assert.ok(seo <= yz / 10, `SEO ${seo}, YZ ${yz}: fark satılamaz hâle geldi`);
});

test('formatTRY produces a 2-decimal string', () => {
  assert.equal(formatTRY(990), '990.00');
  assert.equal(formatTRY('3990'), '3990.00');
});
