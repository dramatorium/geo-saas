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
    /* ⚠️⚠️ MOTOR SETİ ARTIK DARALTILMIYOR (2026-10-02 kullanıcı kararı: "tüm
       paketlerde 8 motor olsun"). Bu alan iki kez değişti: 09-03'te daraltma
       geldi (ücretsiz 2, sonra 3) ve 2026-10-02'de kalktı. Daraltmanın bedeli
       kıyaslanabilirlikti: paket değiştiren müşterinin skoru da değişiyordu ve
       bu gerçek bir görünürlük değişimi DEĞİLDİ. Ayrım artık kredide.
       ⚠️ `motorlar` açık listesi de kalktı: kısıtlayacak bir şey yok ve boş
          liste "hiç motor yok" diye okunabilirdi. */
    motorTavani: 8,
    sites: 1,
    manualScans: 1,
    /* ⚠️ 2026-10-03: 'LIFETIME' -> 'MONTHLY'. Alan artık kapı değil (kapı
       kredide), yalnız kullanım dökümünün dönem anahtarını belirliyor ve
       ücretsiz kredi ayda bir yenilendiği için ikisi aynı dönemden konuşmalı.
       ⚠️ Site slotu HÂLÂ ömür boyu (`onboardingOmurBoyuMu`), o ayrı bir sayaç. */
    manualScanPeriod: 'MONTHLY',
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
    /* ⚠️⚠️ RAPOR AYRINTISI KENDİ BAYRAĞINDA (2026-10-05 kullanıcı kararı:
       "büyüme ve diğeri rapor detaylı olmalı"). Önce panel bu kararı
       `contentDrafts` üzerinden okuyordu: İÇERİK ÜRETİM hakkına bakıp RAPOR
       AYRINTISINA karar veriyordu ve içerik kapısı değişse rapor sessizce
       açılacaktı. Üç kademe: ücretsiz ve Başlangıç TEMEL, üstteki iki paket
       AYRINTILI. Başlangıç'ı kapatan şey KADEME değil PAKET övergüsü (üç
       ücretli paketin üçü de PRO). */
    raporDetayi: false,
    /* ⚠️⚠️ AYLIK (2026-10-03 kullanıcı kararı: "ücretsizde ayda 1 yenilensin").
       Önce `omurBoyuKredi: 15` idi ve ay başında yenilenmiyordu. 15 = 1 ölçüm
       (10) + 1 rakip karşılaştırması (4); fiyatlar `config/krediler.js`.
       Bedelinin ölçümü `config/plans.js` FREE bloğunda. */
    aylikKredi: 15,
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
    /* Haftalık nöbetin İKİNCİ ölçümü; `otomatikAiTaramasi` ile kardeş ve
       bilerek ayrı bayrak (2026-09-07). FREE'de zaten `scheduledScans:false`. */
    otomatikSeoTaramasi: false,
    /* ⚠️ 10-14'te eklendi: teknik taramanın sayfa tavanı. Önceden
       `technicalCrawl.js` içinde `MAX_PAGES = 12` olarak SABİTTİ ve hiçbir
       pakette değişmiyordu. FREE için değer bilerek 12, yani ücretsiz hesabın
       davranışı birebir aynı kaldı; ayrım ücretli kademelerde açılıyor. */
    seoTaramaSayfa: 12,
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
  /* Rapor ayrıntısı KADEMEDE açık; Başlangıç paketi onu övergüyle kapatıyor
     (paket dalı `test/unit/plans.test.js` paket testinde ve aşağıda). */
  assert.equal(getPlanLimits('FREE').raporDetayi, false);
  assert.equal(getPlanLimits('PRO').raporDetayi, true);
  assert.equal(getPlanLimits('AGENCY').raporDetayi, true);
});

test('⚠️⚠️ RAPOR AYRINTISI: Başlangıç TEMEL, üstteki iki paket AYRINTILI', () => {
  /* ⚠️⚠️ ÜÇ PAKETİN ÜÇÜ DE PRO KADEMESİNDE, yani kademe tek başına bu ayrımı
     yapamıyor; ayrımı `limitler.raporDetayi` övergüsü kuruyor. Bu testi
     kademe üzerinden yazmak, Başlangıç'ı AYRINTILI gösterirdi.
     ⚠️ BU BİR GERİLEME VE BİLEREK: Başlangıç müşterisi 10-05'ten önce
        ayrıntıyı görüyordu. Kararı veren kullanıcı. */
  assert.equal(getPaketLimitleri('PRO', 'baslangic-paketi').raporDetayi, false,
    'Başlangıç paketinde rapor ayrıntısı açık kalmış');
  for (const paket of ['yapay-zeka-danismanlik', 'kurumsal-danismanlik']) {
    assert.equal(getPaketLimitleri('PRO', paket).raporDetayi, true,
      `${paket}: ayrıntılı rapor kapanmış`);
  }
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
/* ⚠️⚠️ ÜÇ TEST 2026-09-07'DE KALDIRILDI, sebebi konularının kalkması:
   "SEO Paketi: AI ölçümü SINIRLI", "tarama maliyeti üst paketin YARISI" ve
   "aylık ölçüm hakkı üst paketin ONDA BİRİNDEN fazla değil". Üçü de
   `seo-danismanlik` paketinin İÇ ORANLARINI ölçüyordu; paket satıştan kalkıp
   katalogdan çıkarıldı (kullanıcı kararı), yani ölçtükleri şey artık yok.
   KALDIRILAN MEKANİZMA YOK: övergünün kademeyi kısması, tek yönlülük ve
   FREE'ye inince hakkın geri açılmaması bu dosyada kilitli kalmaya devam
   ediyor. Eski hâlleri git geçmişinde. */

test('paket limitleri kademenin üstüne biner (satılan ile verilen aynı olsun)', () => {
  /* ⚠️ 09-03: SEO paketinde enjektör AÇILDI, yani bu satır artık "övergü
     kapatıyor" örneği DEĞİL. Övergünün gerçekten çalıştığını gösteren örnek
     aşağıda `competitorsPerSite` (25 -> 3) ve `manualScans` (30 -> 2). */
  assert.equal(getPaketLimitleri('PRO', 'yapay-zeka-danismanlik').injector, true);
  assert.equal(getPaketLimitleri('PRO', 'kurumsal-danismanlik').taramaSikligi, 'GÜNLÜK');
  /* SAYI övergüsünün canlıdaki ilk kullanımı (08-14 rakip kararı): "seoda 3
     rakip sadece", diğer iki pakette kademenin "hepsi"si. */
  /* ⚠️⚠️ ÖRNEK İKİ KEZ DEĞİŞTİ, KURAL DEĞİL. Övergünün kademeyi gerçekten
     kıstığını gösteren örnek önce `seo-danismanlik`in rakip sayısıydı
     (25 -> 1, paket 2026-09-07'de kaldırıldı), sonra MOTOR TAVANI oldu
     (8 -> 4, daraltma 2026-10-02'de kaldırıldı). Bugün aynı kuralı gösteren
     alan KREDİ ve SİTE: kademe 1.100 kredi ve 3 site veriyor, giriş basamağı
     150 krediye ve 1 siteye kısıyor. Kural aynı, örnek canlı.
     ⚠️ Motor tavanının artık HİÇBİR pakette kısılmadığı ayrıca ölçülüyor
        (`test/paket-motor-tavani.test.js`); bu satır onun yerine geçmez. */
  assert.equal(getPlanLimits('PRO').motorTavani, 8);
  assert.equal(getPaketLimitleri('PRO', 'yapay-zeka-danismanlik').motorTavani, 8);
  assert.equal(getPlanLimits('PRO').aylikKredi, 1100);
  assert.equal(getPaketLimitleri('PRO', 'baslangic-paketi').aylikKredi, 150);
  assert.equal(getPaketLimitleri('PRO', 'baslangic-paketi').sites, 1);
  assert.equal(getPaketLimitleri('PRO', 'kurumsal-danismanlik').competitorsPerSite, getPlanLimits('PRO').competitorsPerSite);
  /* ⚠️⚠️ 08-14 ÜRÜN KARARI, İKİNCİ TUR: "SEO pakette ai ölçüm olmalı freedeki
     gibi". Bu satır İKİ KEZ değişti: önce `30` (kademeden aynen), sonra `0`
     (ölçüm tamamen kapalıyken), şimdi `2` (ölçüm var, AYDA 2 sınırlı).
     Sayının gerekçesi config/plans.js'te ölçümle birlikte yazılı; özeti:
     2 × 120 = 240 sağlayıcı çağrısı/ay/site ve kova `COMPARISON` ile paylaşıldığı
     için 1 yazmak tek rakip kıyasında ayın ölçümünü yerdi. */
  /* ⚠️ `seo-danismanlik` satırı 2026-09-07'de düştü (paket kaldırıldı); o
     paketin `manualScans: 2` övergüsü daraltmanın örneğiydi, yerine yukarıda
     motor tavanı örneği duruyor. */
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
test('boostRuns: paketlerde kademe değeri, FREE\'ye inince hak geri açılmıyor', () => {
  /* ⚠️ "SEO paketinde SINIRLI (5)" dalı 2026-09-07'de düştü: paket kaldırıldı.
     Testin kalan üç iddiası (kademe değeri bozulmadan geçiyor, AGENCY farklı,
     FREE'ye indirilmiş workspace'te hak geri açılmıyor) DEĞİŞMEDİ ve asıl
     korunan değer onlar. */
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



test('formatTRY produces a 2-decimal string', () => {
  assert.equal(formatTRY(990), '990.00');
  assert.equal(formatTRY('3990'), '3990.00');
});
