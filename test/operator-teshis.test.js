/**
 * OPERATÖR TEŞHİSİ — "SQL yazmadan neyin bozulduğunu gör".
 *
 * ⚠️⚠️ NE KORUYOR. Admin panosunda SAYAÇLAR vardı (`dataHealth`) ama operatörün
 *    gerçekten sorduğu dört soru cevapsızdı: bu ölçüm neden başarısız oldu,
 *    hangi sağlayıcı hata verdi, hangi rezervasyon açık kaldı, hangi dağıtım
 *    takılı bekliyor. Veri zaten kayıttaydı; eksik olan onu gösteren yüzeydi.
 *
 * ⚠️ Testler `db` enjeksiyonuyla sahte Prisma üstünde koşuyor; ağ/Redis yok.
 */
import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import prisma from '../services/db/prisma.js';
import {
  basarisizIsler, acikRezervasyonlar, motorArizalari, takiliDagitimlar,
  teshisOzeti, olcumAcikla, ACIK_REZERVASYON_SAAT,
} from '../services/observability/teshis.js';

const WS = 'ws-teshis';
const T = 't-teshis';
const SAAT = 3600 * 1000;
const SIMDI = Date.UTC(2026, 7, 21, 12, 0, 0);
const gecmis = (saat) => new Date(SIMDI - saat * SAAT);

beforeEach(() => {
  prisma.__reset();
  prisma.__seed('workspace', [{ id: WS, name: 'W', plan: 'PRO' }]);
});

/* ═══════ Başarısız işler ═══════ */

test('⚠️⚠️ başarısız iş İZLEM KİMLİĞİYLE dönüyor (log köprüsü)', async () => {
  /* Teşhisin asıl kazancı bu: panelde satırı gör, kimliği log'a taşı.
     Kimlik olmadan operatör yine dosya taramasına düşer. */
  prisma.__seed('jobQueueTracker', [{
    id: 'j1', jobType: 'CITATION_SCAN', status: 'FAILED', tenantId: T, workspaceId: WS,
    context: 'MANUAL_SCAN', errorLog: 'OpenAI 429\n  at foo\n  at bar',
    izlemId: 'a'.repeat(32), updatedAt: gecmis(1),
  }]);
  const [is] = await basarisizIsler({ db: prisma });
  assert.equal(is.izlemId, 'a'.repeat(32), 'izlem kimliği dönmüyor: log köprüsü yok');
  assert.equal(is.hataOzeti, 'OpenAI 429',
    'hata özeti ilk satıra indirgenmiyor; panelde yığın izi basılır');
  assert.ok(is.errorLog.includes('at foo'), 'tam hata da korunmalı');
});

test('yalnız FAILED/PAUSED dönüyor (SKIPPED plan kararı, hata değil)', async () => {
  /* ⚠️ SKIPPED bilerek ayrı bir durum: plan/kota kararıyla üretim yapılmadı.
     Teşhis listesine düşerse operatör her hafta sahte arıza görür. */
  prisma.__seed('jobQueueTracker', [
    { id: 'a', jobType: 'CITATION_SCAN', status: 'FAILED', updatedAt: gecmis(1) },
    { id: 'b', jobType: 'CITATION_SCAN', status: 'PAUSED', updatedAt: gecmis(2) },
    { id: 'c', jobType: 'CITATION_SCAN', status: 'SKIPPED', updatedAt: gecmis(3) },
    { id: 'd', jobType: 'CITATION_SCAN', status: 'COMPLETED', updatedAt: gecmis(4) },
    { id: 'e', jobType: 'CITATION_SCAN', status: 'PENDING', updatedAt: gecmis(5) },
  ]);
  const kimlikler = (await basarisizIsler({ db: prisma })).map((x) => x.id).sort();
  assert.deepEqual(kimlikler, ['a', 'b']);
});

/* ═══════ Açık rezervasyonlar ═══════ */

test('⚠️⚠️ SIZMIŞ ve BORÇLU rezervasyon AYRIŞTIRILIYOR', async () => {
  /* İkisi farklı arıza ve farklı müdahale istiyor: sızmış olan bırakılır,
     borçlu olan (ürün çıktı ama kullanım yazılamadı) settlePendingConsumptions
     ile kapatılır. Aynı kovaya konursa operatör yanlış müdahale eder. */
  prisma.__seed('usageReservation', [
    { id: 'r1', workspaceId: WS, status: 'RESERVED', operation: 'MANUAL_SCAN', periodKey: 'p', amount: 1, reason: 'x', createdAt: gecmis(10) },
    { id: 'r2', workspaceId: WS, status: 'RESERVED', operation: 'MANUAL_SCAN', periodKey: 'p', amount: 1, reason: 'x', createdAt: gecmis(9), consumeFailedAt: gecmis(8), consumeFailReason: 'db down' },
    { id: 'r3', workspaceId: WS, status: 'RESERVED', operation: 'MANUAL_SCAN', periodKey: 'p', amount: 1, reason: 'x', createdAt: gecmis(1) },
    { id: 'r4', workspaceId: WS, status: 'CONSUMED', operation: 'MANUAL_SCAN', periodKey: 'p', amount: 1, reason: 'x', createdAt: gecmis(20) },
  ]);
  const liste = await acikRezervasyonlar({ now: SIMDI, db: prisma });
  const kimlikler = liste.map((x) => x.id).sort();
  assert.deepEqual(kimlikler, ['r1', 'r2'], 'taze veya tüketilmiş rezervasyon listeye girdi');
  assert.equal(liste.find((x) => x.id === 'r1').tur, 'sizmis');
  assert.equal(liste.find((x) => x.id === 'r2').tur, 'borclu');
  assert.equal(liste.find((x) => x.id === 'r1').yasSaat, 10, 'yaş hesabı yanlış');
});

test(`eşik ${ACIK_REZERVASYON_SAAT} saat: altındakiler açık sayılmıyor`, async () => {
  prisma.__seed('usageReservation', [
    { id: 'taze', workspaceId: WS, status: 'RESERVED', operation: 'x', periodKey: 'p', amount: 1, reason: 'x', createdAt: gecmis(ACIK_REZERVASYON_SAAT - 1) },
  ]);
  assert.equal((await acikRezervasyonlar({ now: SIMDI, db: prisma })).length, 0);
});

/* ═══════ Motor arızaları ═══════ */

/**
 * ⚠️⚠️ FİKSTÜR İŞLEMCİNİN GERÇEKTEN YAZDIĞI ŞEKLİ TAKLİT EDER (08-22 düzeltmesi).
 *    Eski fikstür `enabledEngines: ['gemini','openai']` deyip `failedEngines`e
 *    'grok' koyuyordu; üretimde bu İMKÂNSIZ, çünkü `citationScannerProcessor`
 *    `failedEngines`i doğrudan `enabledEngines`i süzerek üretiyor
 *    (`enabledEngineIds.filter(id => !completedEngineIds.includes(id))`).
 *    Gerçekte olamayacak bir şekil üzerinden test etmek, sertleştirilmiş
 *    okuyucuya geçişi sahte bir gerileme gibi gösteriyordu.
 * @param {Array<string|{id:string,error?:string}>} arizali iki biçim de kabul
 */
function metrik(id, arizali, { scannedAt = gecmis(1), etkinEk = [] } = {}) {
  const kimlik = (x) => (typeof x === 'string' ? x : x.id);
  const arizaliIdler = arizali.map(kimlik);
  const etkin = [...new Set(['gemini', ...arizaliIdler, ...etkinEk])];
  const tamamlanan = etkin.filter((id) => !arizaliIdler.includes(id));
  return {
    id, tenantId: T, score: 20, scannedAt,
    competitorMentions: {},
    selfMentions: {
      coverage: {
        complete: arizaliIdler.length === 0,
        enabledEngines: etkin,
        completedEngines: tamamlanan,
        failedEngines: arizali,
        runsPerQuery: 3,
      },
    },
  };
}

test('⚠️⚠️ "SKOR NEDEN DÜŞTÜ": hangi motor kaç kez patladı, kota şüphesi işaretli', async () => {
  /* Bu depoda ölçülmüş olay (2026-06-17): OpenAI kotası bitti, motor seti
     daraldı, skor %38'den %20'ye indi ve gerçek gerileme sanıldı. Kayıt bunu
     tutuyordu ama hiçbir ekran göstermiyordu. */
  prisma.__seed('citationMetric', [
    metrik('m1', [{ id: 'openai', error: 'insufficient_quota' }]),
    metrik('m2', [{ id: 'openai', error: 'insufficient_quota' }]),
    metrik('m3', [{ id: 'grok', error: 'ECONNRESET' }]),
    metrik('m4', []),
  ]);
  const sonuc = await motorArizalari({ now: SIMDI, db: prisma });
  assert.equal(sonuc.incelenenOlcum, 4);
  assert.equal(sonuc.eksikKapsamliOlcum, 3, 'eksik kapsamlı ölçüm sayısı yanlış');
  assert.equal(sonuc.motorlar[0].motor, 'openai', 'en çok patlayan motor başta değil');
  assert.equal(sonuc.motorlar[0].adet, 2);
  assert.equal(sonuc.motorlar[0].kotaSuphesi, true,
    'kota şüphesi işaretlenmiyor: operatör yanlış yere bakar (bu depodaki en pahalı yanlış teşhis)');
  assert.equal(sonuc.motorlar.find((m) => m.motor === 'grok').kotaSuphesi, false,
    'bağlantı hatası kota sayıldı');
});

test('kota deseni birden çok biçimde tanınıyor', async () => {
  const bicimler = ['insufficient_quota', 'HTTP 429 Too Many Requests', 'rate limit exceeded', 'Rate-Limit'];
  prisma.__seed('citationMetric', bicimler.map((e, i) => metrik(`k${i}`, [{ id: `motor${i}`, error: e }])));
  const sonuc = await motorArizalari({ now: SIMDI, db: prisma });
  for (const m of sonuc.motorlar) {
    assert.equal(m.kotaSuphesi, true, `kota deseni tanınmadı: ${m.sonHata}`);
  }
});

test('kapsam bilgisi olmayan eski ölçüm çökertmiyor', async () => {
  /* 08-21 öncesi kayıtlarda `coverage` olmayabilir. */
  prisma.__seed('citationMetric', [
    { id: 'eski', tenantId: T, score: 10, scannedAt: gecmis(1), competitorMentions: {}, selfMentions: {} },
  ]);
  const sonuc = await motorArizalari({ now: SIMDI, db: prisma });
  assert.equal(sonuc.incelenenOlcum, 1);
  assert.deepEqual(sonuc.motorlar, []);
});

/* ═══════ Takılı dağıtımlar ═══════ */

test('⚠️ yalnız ARA durumdaki dağıtımlar takılı sayılıyor', async () => {
  /* VERIFIED/FAILED/ROLLED_BACK/CANCELLED terminaldir; listeye düşerlerse
     operatör her gün müdahale gerektirmeyen satırlarla uğraşır. */
  const ortak = { tenantId: T, connectorType: 'WORDPRESS', targetId: 'tg', documentId: 'd', revisionId: 'r', manifest: {}, manifestHash: 'h' };
  prisma.__seed('contentDeployment', [
    { id: 'd1', ...ortak, idempotencyKey: 'k1', state: 'PENDING', createdAt: gecmis(5) },
    { id: 'd2', ...ortak, idempotencyKey: 'k2', state: 'DELIVERED', createdAt: gecmis(4) },
    { id: 'd3', ...ortak, idempotencyKey: 'k3', state: 'VERIFIED', createdAt: gecmis(6) },
    { id: 'd4', ...ortak, idempotencyKey: 'k4', state: 'FAILED', createdAt: gecmis(7) },
    { id: 'd5', ...ortak, idempotencyKey: 'k5', state: 'PENDING', createdAt: gecmis(0.5) },
  ]);
  const kimlikler = (await takiliDagitimlar({ now: SIMDI, db: prisma })).map((x) => x.id).sort();
  assert.deepEqual(kimlikler, ['d1', 'd2'], 'terminal ya da taze dağıtım listeye girdi');
});

/* ═══════ Özet ═══════ */

test('özet dört soruyu birden cevaplıyor', async () => {
  prisma.__seed('jobQueueTracker', [{ id: 'j', jobType: 'CITATION_SCAN', status: 'FAILED', updatedAt: gecmis(1) }]);
  prisma.__seed('usageReservation', [{ id: 'r', workspaceId: WS, status: 'RESERVED', operation: 'x', periodKey: 'p', amount: 1, reason: 'x', createdAt: gecmis(10) }]);
  prisma.__seed('citationMetric', [metrik('m', [{ id: 'openai', error: '429' }])]);
  const o = await teshisOzeti({ now: SIMDI, db: prisma });
  assert.equal(o.ozet.basarisizIs, 1);
  assert.equal(o.ozet.acikRezervasyon, 1);
  assert.equal(o.ozet.arizaliMotor, 1);
  assert.equal(o.ozet.kotaSuphesi, true);
  assert.equal(o.ozet.takiliDagitim, 0);
});

/* ═══════ Tek ölçüm açıklaması ═══════ */

test('⚠️ ölçüm açıklaması kapsam + künye birlikte veriyor', async () => {
  prisma.__seed('citationMetric', [{
    ...metrik('m9', [{ id: 'openai', error: 'insufficient_quota' }]),
    protokol: { surum: 1, skorYontemi: 'gorunurluk-orani-v1', motorlar: { gemini: { model: 'g-1' } } },
    protokolSurumu: 1,
  }]);
  const a = await olcumAcikla('m9', { db: prisma });
  assert.equal(a.kapsam.tam, false);
  assert.deepEqual(a.kapsam.etkinMotorlar, ['gemini', 'openai']);
  assert.deepEqual(a.kapsam.basarisizMotorlar, ['openai'],
    'başarısız motorlar dize dizisi olmalı: nesne dizisi müşteriye "[object Object] ölçülemedi" yazdırır');
  assert.equal(a.kapsam.motorHatalari[0].motor, 'openai');
  assert.equal(a.kapsam.motorHatalari[0].hata, 'insufficient_quota');
  assert.equal(a.kapsam.tekrar, 3);
  assert.equal(a.protokolSurumu, 1);
  assert.equal(a.protokol.motorlar.gemini.model, 'g-1');
});

test('⚠️ künyesiz ESKİ ölçüm sürüm 0 ile ayırt ediliyor', async () => {
  /* `null` künye "vardı ama boş" ile "hiç yok"u karıştırırdı. */
  prisma.__seed('citationMetric', [metrik('m0', [])]);
  const a = await olcumAcikla('m0', { db: prisma });
  assert.equal(a.protokol, null);
  assert.equal(a.protokolSurumu, 0, 'künyesiz eski kayıt sürüm 0 ile işaretlenmiyor');
});

test('olmayan ölçüm null dönüyor (404 üretilebilsin)', async () => {
  assert.equal(await olcumAcikla('yok', { db: prisma }), null);
});

/* ═══════ 2026-08-22 denetim bulguları ═══════ */

test('⚠️⚠️ `failedEngines` DİZE biçimi de sayılıyor (eski/elle kurulan kayıtlar)', async () => {
  /* Eski kod yalnız nesne biçimini (`{id,error}`) tanıyor, dize biçimini
     (`'openai'`) sessizce düşürüyordu. Sonuç kendi kendisiyle çelişiyordu:
     "1 eksik kapsamlı ölçüm var, 0 arızalı motor var". Bu fonksiyonun varlık
     sebebi olan sinyal (2026-06-17 kota olayı) tam da o biçimde kayboluyordu. */
  prisma.__seed('citationMetric', [metrik('s1', ['openai'])]);
  const sonuc = await motorArizalari({ now: SIMDI, db: prisma });
  assert.equal(sonuc.eksikKapsamliOlcum, 1);
  assert.equal(sonuc.motorlar.length, 1,
    'dize biçimindeki arıza düşürüldü: özet kendi kendisiyle çelişiyor');
  assert.equal(sonuc.motorlar[0].motor, 'openai');
});

test('⚠️⚠️ 08-17 ÖNCESİ kayıt "kapsam tam" diye sunulmuyor', async () => {
  /* O tarihten önce işlemci `coverage.complete`i KOŞULSUZ `true` yazıyordu ve
     `enabledEngines`/`failedEngines` alanları hiç yoktu. Ham okuyunca 8 motorun
     7'si kotadan düşmüş bir taramada operatöre "kapsam tam, hiçbir motor
     patlamamış" deniyordu. Bayrak olmadan iki durum ayırt edilemiyor. */
  prisma.__seed('citationMetric', [{
    id: 'eski1', tenantId: T, score: 20, scannedAt: gecmis(1), competitorMentions: {},
    selfMentions: { engines: ['gemini'], coverage: { complete: true, runsPerQuery: 3 } },
  }]);
  const a = await olcumAcikla('eski1', { db: prisma });
  assert.equal(a.kapsam.kapsamKaydedilmis, false,
    'eski kaydın "tam" hükmü ölçüm sanılıyor: o bir sabitti');
  assert.equal(a.protokolSurumu, 0);
});

test('yeni kayıtta kapsam KAYDEDİLMİŞ işaretleniyor (aşırı düzeltme yok)', async () => {
  prisma.__seed('citationMetric', [metrik('y1', [{ id: 'openai', error: '429' }])]);
  const a = await olcumAcikla('y1', { db: prisma });
  assert.equal(a.kapsam.kapsamKaydedilmis, true);
  assert.equal(a.kapsam.tam, false);
});

test('⚠️⚠️ özet sayaçları KIRPILMIŞ liste uzunluğu değil, gerçek sayı', async () => {
  /* Ölçüldü: 500 FAILED iş varken özet 20 diyordu (`take: 20`). Kitlesel arıza
     anında operatör 20 ile 20.000'i ayırt edemiyor, yani "SQL yazmadan neyin
     bozulduğunu gör" yüzeyi tam da işe yarayacağı anda yanlış büyüklük veriyor. */
  prisma.__seed('jobQueueTracker', Array.from({ length: 60 }, (_, i) => ({
    id: `f${i}`, jobType: 'CITATION_SCAN', status: 'FAILED', tenantId: T,
    createdAt: gecmis(3), updatedAt: gecmis(2),
  })));
  const d = await teshisOzeti({ now: SIMDI, db: prisma });
  assert.equal(d.ozet.basarisizIs, 60, 'özet hâlâ kırpılmış listenin uzunluğu');
  assert.equal(d.basarisizIsler.length, 20, 'liste kırpması kalkmış (pano şişer)');
  assert.equal(d.ozet.gosterilenSatir.basarisizIs, 20);
  assert.equal(d.ozet.kirpildi, true, 'kırpma operatöre söylenmiyor');
});

test('kırpma yokken `kirpildi` false (yanlış alarm yok)', async () => {
  prisma.__seed('jobQueueTracker', [{
    id: 'tek', jobType: 'CITATION_SCAN', status: 'FAILED', tenantId: T,
    createdAt: gecmis(3), updatedAt: gecmis(2),
  }]);
  const d = await teshisOzeti({ now: SIMDI, db: prisma });
  assert.equal(d.ozet.basarisizIs, 1);
  assert.equal(d.ozet.kirpildi, false);
});

/* ═══════ Sayım DÜŞERSE: "bilinmiyor" (sıfır değil, kayıp alan değil) ═══════ */

/** Bir tablonun `count`unu geçici olarak reddettirir; her koşulda geri alır. */
async function sayimiDusur(tablolar, fn) {
  const yedek = tablolar.map((ad) => [ad, prisma[ad].count.bind(prisma[ad])]);
  for (const ad of tablolar) {
    prisma[ad].count = async () => { throw new Error(`${ad}: statement timeout`); };
  }
  try {
    return await fn();
  } finally {
    for (const [ad, gercek] of yedek) prisma[ad].count = gercek;
  }
}

test('⚠️⚠️ `count` REDDEDİNCE özet FIRLATMIYOR (admin ucu 500 vermiyor)', async () => {
  /* ÖLÇÜLEN İKİ KUSUR (2026-08-28):
       a) `sayHata` gövdesi `logger.warn` çağırıyordu ama `logger` DOSYADA IMPORT
          EDİLMEMİŞTİ: sayım düşünce ReferenceError fırlıyor, `Promise.all`
          reddediyor ve `GET /api/admin/teshis` 500 veriyordu. Yani "sayı
          bilinmiyorsa null dön" savunmasının kendisi, tam da devreye girmesi
          gereken anda (20.000 iş varken timeout) ucu düşürüyordu.
       b) Açık rezervasyon sayımı `.catch(sayHata)` ile CURRY'Yİ ÇAĞIRMADAN
          geçiyordu: geriye `null` değil bir FONKSİYON dönüyordu. */
  prisma.__seed('jobQueueTracker', [{
    id: 'f1', jobType: 'CITATION_SCAN', status: 'FAILED', tenantId: T,
    createdAt: gecmis(3), updatedAt: gecmis(2),
  }]);
  prisma.__seed('usageReservation', [{
    id: 'r1', workspaceId: WS, tenantId: T, operation: 'SCHEDULED_SCAN',
    status: 'RESERVED', amount: 1, periodKey: '2026-08', createdAt: gecmis(20),
  }]);

  const d = await sayimiDusur(
    ['jobQueueTracker', 'usageReservation', 'contentDeployment'],
    () => teshisOzeti({ now: SIMDI, db: prisma }),
  );

  assert.equal(d.ozet.basarisizIs, null, 'sıfır, ölçülmemişin yerine geçemez');
  assert.equal(d.ozet.acikRezervasyon, null,
    'açık rezervasyon sayısı null değil: `sayHata` çağrılmadan geçilmiş olabilir');
  assert.equal(d.ozet.borcluRezervasyon, null);
  assert.equal(d.ozet.takiliDagitim, null);
  assert.equal(d.ozet.kirpildi, null,
    '`kirpildi: false` demek "her şey görünüyor" iddiasıdır ve o iddia ölçülmedi');
  // Listeler kendi sorgularından geliyor, sayım düşse de dolu kalmalı.
  assert.equal(d.basarisizIsler.length, 1, 'sayım düştü diye LİSTE de kaybolmamalı');
});

test('⚠️⚠️ düşen sayım alanı yanıttan KAYBOLMUYOR (JSON.stringify fonksiyonu atlar)', async () => {
  /* Curry çağrılmayınca alanın değeri bir FONKSİYON oluyordu; `JSON.stringify`
     fonksiyon değerli anahtarı tamamen atıyor, yani panel "açık rezervasyon"
     satırını hiç görmüyordu. `null` ile "alan yok" arasındaki fark tam olarak
     "bilinmiyor" ile "hiç sorulmadı" farkı. */
  const d = await sayimiDusur(
    ['usageReservation'],
    () => teshisOzeti({ now: SIMDI, db: prisma }),
  );
  assert.notEqual(typeof d.ozet.acikRezervasyon, 'function',
    'alan bir FONKSİYON: curry çağrılmadan `.catch(sayHata)` olarak geçilmiş');
  const seriyeCevrilen = JSON.parse(JSON.stringify(d.ozet));
  assert.ok('acikRezervasyon' in seriyeCevrilen,
    'alan JSON gövdesinden tamamen düşmüş: panel o satırı hiç göremez');
  assert.equal(seriyeCevrilen.acikRezervasyon, null);
});

test('⚠️⚠️ ölçüm açıklaması KIYASLANABİLİRLİK sorusunu da cevaplıyor', async () => {
  /* `kiyaslanabilirMi` yazılmış, test edilmiş ve ÜRETİMDE HİÇ ÇAĞRILMIYORDU.
     Aynı commit serisi `migration-lint` için tam bu gerekçeyi yazıyor: "Yalnız
     elle çalıştırılan bir denetim, pratikte olmayan bir denetimdir."
     Bu yüzey "müşteri dünkü ölçümüm neden böyle dediğinde bakılacak yer", yani
     sorunun sorulacağı tek doğal yer. */
  const eski = {
    ...metrik('onceki', []),
    id: 'onceki', scannedAt: gecmis(48), score: 40,
    protokol: { surum: 1, skorYontemi: 'gorunurluk-orani-v1', algilayici: 'detect-v1',
      motorlar: { gemini: { model: 'g-1' }, openai: { model: 'o-1' } } },
    protokolSurumu: 1,
  };
  const yeni = {
    ...metrik('yeni', []),
    id: 'yeni', scannedAt: gecmis(1), score: 20,
    protokol: { surum: 1, skorYontemi: 'gorunurluk-orani-v1', algilayici: 'detect-v1',
      motorlar: { gemini: { model: 'g-1' } } },   // openai DÜŞTÜ
    protokolSurumu: 1,
  };
  prisma.__seed('citationMetric', [eski, yeni]);

  const a = await olcumAcikla('yeni', { db: prisma });
  assert.ok(a.kiyaslanabilirlik, 'kıyaslanabilirlik hiç hesaplanmıyor');
  assert.equal(a.kiyaslanabilirlik.kiyaslanabilir, false,
    'motor seti daraldığı hâlde "kıyaslanabilir" deniyor: 2026-06-17 olayının kendisi');
  assert.ok(a.kiyaslanabilirlik.sebepler.some((s) => s.includes('openai')),
    `sebep motoru adlandırmıyor: ${JSON.stringify(a.kiyaslanabilirlik.sebepler)}`);
  assert.equal(a.oncekiOlcum.id, 'onceki');
});

test('⚠️ ÖNCEKİ ölçüm yoksa kıyaslanabilirlik null (uydurma karşılaştırma yok)', async () => {
  prisma.__seed('citationMetric', [metrik('tek', [])]);
  const a = await olcumAcikla('tek', { db: prisma });
  assert.equal(a.kiyaslanabilirlik, null);
  assert.equal(a.oncekiOlcum, null);
});
