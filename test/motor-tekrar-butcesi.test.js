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

process.env.GEMINI_API_KEY = 'test-anahtar-gemini';
process.env.OPENAI_API_KEY = 'test-anahtar-openai';

const axios = (await import('axios')).default;
const { runBrandScan } = await import('../services/citation/engines/index.js');
const gemini = (await import('../services/citation/engines/gemini.js')).default;
const openai = (await import('../services/citation/engines/openai.js')).default;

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
  assert.ok(env.GEMINI_API_KEY, 'GEMINI_API_KEY boş: istemci axios\'a hiç gitmez ve bütçe 0 ölçülür');
  assert.ok(env.OPENAI_API_KEY, 'OPENAI_API_KEY boş');
});

for (const motor of [gemini, openai]) {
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
  const { stat } = await butce(gemini, hata429);
  assert.equal(stat.totalRuns, 0, 'yarıda kesilen motorun koşuları sıfırlanmalı');
  assert.equal(stat.visible, 0);
  assert.ok(stat.error, 'sebep boş bırakılamaz: "ölçemedik" ile "sonuç yok" farklı şeyler');
});
