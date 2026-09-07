/**
 * MOTOR TEKRAR BÜTÇESİ: bir sorgu için sağlayıcıya kaç kez vuruyoruz.
 *
 * ⚠️⚠️ BU DOSYA BİR ÇARPIM BUG'ININ NÖBETÇİSİ (2026-09-06). Motor
 *    bağdaştırıcılarının KENDİ tekrar döngüleri vardı ve `motorTara` onları
 *    ayrıca `withRetry(retries: 2)` ile sarıyordu. İki katman çarpılıyordu;
 *    gerçek kod yolunda ÖLÇÜLDÜ:
 *        gemini  -> tek sorgu için 12 API çağrısı, 106 saniye
 *        openai  -> tek sorgu için  9 API çağrısı,  28 saniye
 *    Tasarlanan bütçe 3 çağrıydı.
 *
 * ⚠️⚠️ ZARARI YAVAŞLIK DEĞİL, ÖLÇÜMÜN KENDİSİ. Hız sınırı olayının tam
 *    ortasında sağlayıcıya dört kat fazla vurmak sınırı UZATIYOR, yani
 *    "1/2 motor ölçüm yapamadı" alarmının bir kısmını sistemin kendisi
 *    üretiyordu. `services/citation/saglayiciFreni.js` başında aynı davranış
 *    zaten "yangına benzin döküyor" diye yazılıydı; kaçan yol buydu.
 *
 * ⚠️ KAYNAK TARAMASIYLA DEĞİL, DAVRANIŞLA ölçülüyor: gerçek `runBrandScan`
 *    koşuluyor ve axios adaptörü sayaç olarak takılıyor. Kaynakta "for" arayan
 *    bir nöbetçi, döngü başka biçimde geri geldiğinde susardı.
 *
 * ⚠️⚠️ İÇE AKTARMALAR DİNAMİK, ÜŞENGEÇLİKTEN DEĞİL. `test/setup.js` süiti
 *    hermetik tutmak için `GEMINI_API_KEY`i BOŞALTIYOR ve `config/env.js`
 *    değeri yüklenirken bir kez okuyup donduruyor. Statik `import` kullansaydım
 *    Gemini istemcisi anahtarsız kalır, axios'a hiç gitmez ve bu dosya
 *    "0 çağrı" ölçerdi: bütçeyi değil, eksik test yapılandırmasını ölçen
 *    sahte bir yeşil. Anahtar bu yüzden env.js yüklenmeden ÖNCE konuyor.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';

/* HER motorun anahtari: `isAvailable()` ve istemciler bunlara bakiyor.
   Eksik anahtar, motorun axios'a hic gitmemesi ve bu dosyanin "0 cagri"
   olcup SAHTE YESIL vermesi demek. */
for (const k of ['GEMINI_API_KEY', 'OPENAI_API_KEY', 'PERPLEXITY_API_KEY',
  'ANTHROPIC_API_KEY', 'SERPAPI_KEY', 'XAI_API_KEY']) {
  process.env[k] = 'test-anahtar';
}

const axios = (await import('axios')).default;
const { runBrandScan } = await import('../services/citation/engines/index.js');

/* ⚠️⚠️ SEKİZ MOTORUN SEKİZİ DE SINANIYOR. Bu dosya ilk yazıldığında yalnız
   gemini ve openai'yi kapsıyordu ve "tekrar politikası artık tek katmanda"
   diye yazıldı; ÖLÇÜM bunu yalanladı: kalan ALTI motor (grok, claude,
   perplexity, copilot, ai_overview, ai_mode) hâlâ kendi tekrar döngüsünü
   koşuyordu, yani tek sorgu için 9 çağrı / 27 saniye harcıyorlardı ve nöbetçi
   susuyordu. Dar kapsamlı nöbetçi, olmayan bir güvence veriyordu.
   ⚠️ Liste `ALL_ENGINES`ten türetilmiyor, ELLE yazılı: türetseydim yeni bir
      motor sessizce kapsama girer ama kimse onun bütçesini düşünmezdi; elle
      liste, yeni motor eklendiğinde bu dosyanın da açılmasını zorluyor. */
const MOTORLAR = await Promise.all(
  ['gemini', 'openai', 'perplexity', 'claude', 'aiOverview', 'aiMode', 'copilot', 'grok']
    .map(async (ad) => (await import(`../services/citation/engines/${ad}.js`)).default),
);

/* Fren KAPALI: bu dosyanın ölçtüğü şey tekrar bütçesi, fren davranışı değil
   (o `test/saglayici-freni.test.js` içinde). Fren açık kalsaydı motor hiç
   denenmeden atlanır ve sayaç yanıltıcı biçimde düşük çıkardı. */
const frenYok = { frenliMi: async () => false, hataKaydet: async () => {}, basariKaydet: async () => {} };

/** Sayaç adaptörü tak; sökme fonksiyonu döner. */
function sayacTak(hataUret) {
  const oncekiAdapter = axios.defaults.adapter;
  const durum = { cagri: 0 };
  axios.defaults.adapter = async () => {
    durum.cagri += 1;
    throw hataUret();
  };
  return { durum, sok: () => { axios.defaults.adapter = oncekiAdapter; } };
}

function hata429() {
  const err = new Error('Request failed with status code 429');
  err.response = { status: 429, headers: {}, data: { error: { code: 'rate_limit_exceeded' } } };
  return err;
}

function hataKota() {
  const err = new Error('You exceeded your current quota');
  err.response = { status: 429, headers: {}, data: { error: { code: 'insufficient_quota' } } };
  return err;
}

/** Tek motor + tek sorgu koştur, harcanan HTTP çağrısını say. */
async function butce(motor, hataUret) {
  const { durum, sok } = sayacTak(hataUret);
  try {
    const sonuc = await runBrandScan({
      brand: { name: 'Test Marka' },
      queries: ['tek sorgu'],
      runsPerQuery: 1,
      engines: [motor],
      fren: frenYok,
      /* Uyku enjekte: bu dosya SAYIYI ölçüyor, süreyi değil. Süre nöbetçisi
         `test/unit/with-retry.test.js` içinde ve orada gerçek ms'ler
         doğrulanıyor. Enjeksiyon olmasa bu dosya 9 saniye uyurdu.
         ⚠️ Enjeksiyon nöbetçiyi KÖRLEŞTİRMİYOR: geri gelen bir iç döngü kendi
            uykusunu kullanır, ama sayaç yine 3'ten fazlasını görür. */
      uyku: async () => {},
    });
    return { cagri: durum.cagri, stat: sonuc.byEngine[motor.id] };
  } finally {
    sok();
  }
}

test('ön koşul: sahte anahtarlar env\'e gerçekten girdi (yoksa aşağısı sahte yeşil olur)', async () => {
  const env = (await import('../config/env.js')).default;
  for (const k of ['GEMINI_API_KEY', 'OPENAI_API_KEY', 'PERPLEXITY_API_KEY',
    'ANTHROPIC_API_KEY', 'SERPAPI_KEY', 'XAI_API_KEY']) {
    assert.ok(env[k], `${k} boş: istemci axios'a hiç gitmez ve bütçe 0 ölçülür`);
  }
  /* ⚠️⚠️ ESKİ İDDİA TOTOLOJİYDİ. `MOTORLAR` bu dosyada ELLE yazılı bir liste ve
     uzunluğunu 8 ile karşılaştırmak yalnız kendi listesini ölçüyordu; üretime
     kendi iç tekrar döngüsü olan DOKUZUNCU bir motor eklendiğinde nöbetçi
     18/18 yeşil kaldı (mutasyonla ölçüldü) ve o motor sorgu başına 9 çağrı
     harcamaya başladı. Liste ELLE kalıyor (gerekçe yukarıda: yeni motor bu
     dosyanın açılmasını zorlamalı) ama SAPMA artık ölçülüyor. */
  const { ALL_ENGINES } = await import('../services/citation/engines/index.js');
  const uretimdeki = new Set(ALL_ENGINES.map((m) => m.id));
  const sinanan = new Set(MOTORLAR.map((m) => m.id));
  const kapsamDisi = [...uretimdeki].filter((id) => !sinanan.has(id));
  assert.deepEqual(kapsamDisi, [],
    `üretimde olup bu nöbetçinin kapsamında olmayan motor(lar): ${kapsamDisi.join(', ')}. `
    + 'Tekrar bütçesi ölçülmeyen bir motor, sorgu başına çağrıyı sessizce katlar.');
  const oluKayit = [...sinanan].filter((id) => !uretimdeki.has(id));
  assert.deepEqual(oluKayit, [], `üretimde olmayan motor sınanıyor: ${oluKayit.join(', ')}`);
  assert.equal(MOTORLAR.length, 8, 'sekiz motorun hepsi sınanmalı');
});

for (const motor of MOTORLAR) {
  test(`⚠️⚠️ ${motor.id}: sürekli 429'da tek sorgu için TAM 3 API çağrısı (çarpım yok)`, async () => {
    const { cagri, stat } = await butce(motor, hata429);
    assert.equal(cagri, 3,
      `${motor.id} için ${cagri} çağrı yapıldı. 3'ten fazlaysa bağdaştırıcıya ikinci bir `
      + 'tekrar döngüsü geri gelmiş demektir; tekrar politikası YALNIZ '
      + '`motorTara` -> `withRetry` katmanında olmalı.');
    assert.match(stat.error, /429/, 'hata metni kayda geçmeli (coverage.failedEngines bunu okuyor)');
  });

  test(`⚠️ ${motor.id}: insufficient_quota KALICI, tek çağrıda düşüyor`, async () => {
    const { cagri } = await butce(motor, hataKota);
    assert.equal(cagri, 1,
      `kota bittiğinde tekrar denemek boş istek + gecikme israfı; ${cagri} çağrı yapıldı.`);
  });
}

test('⚠️ hatalı motor ölçüme KATILMIYOR: kısmi koşu skora girmiyor, sebep kayda giriyor', async () => {
  const { stat } = await butce(MOTORLAR[0], hata429);
  assert.equal(stat.totalRuns, 0, 'yarıda kesilen motorun koşuları sıfırlanmalı');
  assert.equal(stat.visible, 0);
  assert.ok(stat.error, 'sebep boş bırakılamaz: "ölçemedik" ile "sonuç yok" farklı şeyler');
});
