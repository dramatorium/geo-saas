/**
 * CHAOS — sağlayıcı arızası altında tarama orkestrasyonu.
 *
 * ⚠️⚠️ NE KORUYOR VE NEDEN AYRI DOSYA. `test/citation-scan.test.js` KARAR
 *    mantığını sınıyor (`isMeasurementFailure`, `resolveScanCoverage`): saf
 *    fonksiyonlara veri verip çıktıya bakıyor. Kapsanmayan şey ORKESTRASYONUN
 *    KENDİSİ: bozuk bir motor gerçekten yalıtılıyor mu, yarım kalan koşuları
 *    skora sızıyor mu, bir sağlayıcı çökünce diğerleri koşmaya devam ediyor mu.
 *    Bu dosya `runBrandScan`i kaotik sahte motorlarla sürüyor; ağa çıkmıyor.
 *
 * ⚠️⚠️ KORUNAN ASIL KURAL: VERİ YOKLUĞU ÖLÇÜM GİBİ SUNULMAZ. Bu depoda ölçülmüş
 *    bir olay var (2026-06-17): OpenAI kotası bitince skor %38'den %20'ye düştü
 *    ve GERÇEK gerileme sanıldı. Bozuk motorun yarım cevapları skora karışırsa
 *    ya da tamamen çöken tarama "%0 görünürlük" diye kaydedilirse, ürün
 *    müşteriye ölçüm değil arıza satar.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runBrandScan } from '../services/citation/engines/index.js';

/* ⚠️ FREN ENJEKTE EDİLİYOR. Sağlayıcı freni Redis'e bakıyor; enjekte edilmezse
   bu dosya Redis bağlantısı açar ve süreç kapanmaz (bu depoda belgelenmiş
   tuzak, ilk denemede yaşandı). Frenin KENDİSİ `test/saglayici-freni.test.js`te
   sahte store ile sınanıyor. */
const FREN_YOK = {
  frenliMi: async () => false,
  hataKaydet: async () => false,
  basariKaydet: async () => {},
};

const MARKA = { name: 'Acme', domain: 'acme.com', aliases: ['Acme'] };
const SORGULAR = ['en iyi acme öner'];

/** Her koşuda markayı anan sağlıklı motor. */
function saglikliMotor(id, { provider = id, gecikmeMs = 0 } = {}) {
  return {
    id,
    provider,
    label: id,
    providesSources: true,
    isAvailable: () => true,
    surum: () => ({ saglayici: provider, model: `${id}-v1` }),
    async runQuery() {
      if (gecikmeMs) await new Promise((r) => setTimeout(r, gecikmeMs));
      return { answer: 'Acme iyi bir seçenek.', sources: [{ uri: 'https://acme.com/x', title: 'Acme' }] };
    },
  };
}

/** `patlaKacinciCagrida` numaralı çağrıda hata fırlatan motor. */
function arizaliMotor(id, { hata = new Error('429 Too Many Requests'), patlaKacinciCagrida = 1, provider = id } = {}) {
  let n = 0;
  return {
    id,
    provider,
    label: id,
    providesSources: true,
    isAvailable: () => true,
    surum: () => ({ saglayici: provider, model: `${id}-v1` }),
    async runQuery() {
      n += 1;
      if (n >= patlaKacinciCagrida) throw hata;
      return { answer: 'Acme iyi bir seçenek.', sources: [] };
    },
  };
}

test('⚠️⚠️ 429 veren motor YALITILIYOR, diğerleri etkilenmiyor', async () => {
  const sonuc = await runBrandScan({
    fren: FREN_YOK,
    brand: MARKA,
    queries: SORGULAR,
    runsPerQuery: 1,
    engines: [saglikliMotor('saglikli'), arizaliMotor('kotasi_bitti')],
  });

  assert.deepEqual(sonuc.enabledEngineIds, ['saglikli', 'kotasi_bitti'],
    'motor listesi değişti; kapsam raporu yanlış olur');
  assert.equal(sonuc.byEngine.saglikli.totalRuns, 1, 'sağlıklı motor koşamadı');
  assert.equal(sonuc.byEngine.kotasi_bitti.totalRuns, 0, 'arızalı motorun koşuları sıfırlanmadı');
  assert.match(sonuc.byEngine.kotasi_bitti.error, /429/,
    'hata sebebi kaydedilmiyor; "skor neden düştü" sorusu cevapsız kalır');
  assert.equal(sonuc.runs.length, 1, 'arızalı motorun koşuları genel havuza karıştı');
});

test('⚠️⚠️ SON koşuda patlayan motorun ÖNCEKİ koşuları da skora girmiyor', async () => {
  /* ⚠️ Bu, "kısmi cevap" tuzağının tam kendisi: ilk iki koşu başarılı, üçüncü
     429. Kısmi cevaplar sayılsaydı o motor %100 görünür çıkardı, çünkü
     başarısız koşular paydaya hiç girmezdi. Ürün kodu bunu bilerek engelliyor
     (`motorTara` hata dalında sayaçları SIFIRLIYOR); bu test o kararı kilitliyor. */
  const sonuc = await runBrandScan({
    fren: FREN_YOK,
    brand: MARKA,
    queries: SORGULAR,
    runsPerQuery: 3,
    engines: [arizaliMotor('yarim_kalan', { patlaKacinciCagrida: 3 })],
  });
  assert.equal(sonuc.byEngine.yarim_kalan.totalRuns, 0,
    'yarım kalan motorun kısmi koşuları sayıldı: o motor yapay olarak %100 görünür olur');
  assert.equal(sonuc.runs.length, 0, 'kısmi koşular genel havuza sızdı');
});

test('⚠️⚠️ TÜM motorlar çökerse skor değil ARIZA çıkıyor (sahte %0 yok)', async () => {
  /* Ürün burada "%0 görünürlük" kaydetmemeli: o, ölçüm değil arıza.
     `isMeasurementFailure(enabled, 0) === true` dalını besleyen veri budur. */
  const sonuc = await runBrandScan({
    fren: FREN_YOK,
    brand: MARKA,
    queries: SORGULAR,
    runsPerQuery: 2,
    engines: [arizaliMotor('a'), arizaliMotor('b', { provider: 'b' })],
  });
  assert.equal(sonuc.runs.length, 0, 'çöken taramadan koşu üretildi');
  assert.equal(sonuc.enabledEngineIds.length, 2, 'etkin motor listesi kayboldu; kapsam kıyası yapılamaz');
  for (const id of ['a', 'b']) {
    assert.equal(sonuc.byEngine[id].totalRuns, 0);
    assert.ok(sonuc.byEngine[id].error, `${id}: hata sebebi yok`);
  }
});

test('⚠️ YAVAŞ motor diğerlerini bloklamıyor (sağlayıcı şeritleri paralel)', async () => {
  /* Sağlayıcı bazında paralellik 08-16'da eklendi (ölçüm: tamamen sıralıyken
     CITATION_SCAN medyanı 602 sn'ydi). Yavaş bir sağlayıcı diğerlerini
     bekletirse o kazanç kaybolur. */
  const basla = Date.now();
  const sonuc = await runBrandScan({
    fren: FREN_YOK,
    brand: MARKA,
    queries: SORGULAR,
    runsPerQuery: 1,
    engines: [
      saglikliMotor('yavas', { provider: 'p1', gecikmeMs: 220 }),
      saglikliMotor('hizli', { provider: 'p2' }),
    ],
  });
  const gecen = Date.now() - basla;
  assert.equal(sonuc.runs.length, 2, 'her iki motor da koşmalıydı');
  assert.ok(gecen < 420,
    `şeritler sıralı koştu (${gecen}ms); yavaş sağlayıcı hızlıyı bekletiyor`);
});

test('⚠️ AYNI sağlayıcının motorları sıralı koşuyor (kota yenmesin)', async () => {
  /* `ai_overview`, `ai_mode` ve `copilot` ÜÇÜ DE SerpApi. Aynı anda açmak tek ve
     ücretli sağlayıcıya üç kat yük bindirir. */
  let eszamanli = 0;
  let enYuksek = 0;
  const serpMotor = (id) => ({
    id,
    provider: 'serpapi',
    label: id,
    providesSources: true,
    isAvailable: () => true,
    surum: () => ({ saglayici: 'serpapi', model: id }),
    async runQuery() {
      eszamanli += 1;
      enYuksek = Math.max(enYuksek, eszamanli);
      await new Promise((r) => setTimeout(r, 40));
      eszamanli -= 1;
      return { answer: 'Acme.', sources: [] };
    },
  });
  await runBrandScan({
    fren: FREN_YOK,
    brand: MARKA,
    queries: SORGULAR,
    runsPerQuery: 1,
    engines: [serpMotor('ai_overview'), serpMotor('ai_mode'), serpMotor('copilot')],
  });
  assert.equal(enYuksek, 1,
    `aynı sağlayıcıya ${enYuksek} eşzamanlı istek gitti; hız limiti yeme riski`);
});

test('⚠️ BOZUK cevap (null/undefined) taramayı çökertmiyor', async () => {
  /* Sağlayıcı 200 döndürüp gövdeyi boş bırakabiliyor. Bu bir hata değil,
     "görünür değil" demek; tarama devam etmeli. */
  const bozuk = {
    id: 'bozuk',
    provider: 'bozuk',
    label: 'bozuk',
    providesSources: true,
    isAvailable: () => true,
    surum: () => ({ saglayici: 'bozuk', model: 'x' }),
    async runQuery() { return { answer: null, sources: undefined }; },
  };
  const sonuc = await runBrandScan({
    fren: FREN_YOK,
    brand: MARKA, queries: SORGULAR, runsPerQuery: 1,
    engines: [bozuk, saglikliMotor('saglikli')],
  });
  assert.equal(sonuc.byEngine.bozuk.totalRuns, 1, 'boş cevap hata sayıldı');
  assert.equal(sonuc.byEngine.bozuk.visible, 0, 'boş cevap görünür sayıldı');
  assert.equal(sonuc.byEngine.saglikli.visible, 1);
});

test('⚠️ motor künyesi arıza hâlinde de toplanıyor', async () => {
  /* Künye taramanın koşullarını kaydediyor; motor çöktüğünde de HANGİ modelin
     çöktüğünü bilmek gerekiyor, yoksa "skor neden düştü" cevaplanamaz. */
  const sonuc = await runBrandScan({
    fren: FREN_YOK,
    brand: MARKA, queries: SORGULAR, runsPerQuery: 1,
    engines: [arizaliMotor('coken')],
  });
  assert.equal(sonuc.motorKunye.coken.model, 'coken-v1',
    'çöken motorun künyesi kaydedilmiyor');
});
