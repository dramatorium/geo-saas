/**
 * KAPASİTE MODELİ nöbetçisi.
 *
 * ⚠️⚠️ NE KORUYOR. "Kaç müşteri taşır?" sorusunun cevabı tahmin olmamalı. Model
 *    sabitleri ürünün KENDİ modüllerinden okuyor; biri değişince kapasite sayısı
 *    kendiliğinden güncelleniyor. Elle kopyalansaydı model sessizce eskir ve
 *    yanlış sayı üretirdi — kapasite modelinin en tehlikeli arıza biçimi, çünkü
 *    kimse yanlış olduğunu fark etmez.
 *
 * ⚠️ Ölçülen taban (üretim, 2026-08-21): tarama başına 120 sağlayıcı çağrısı,
 *    SerpApi şeridi 45 sıralı çağrı, medyan süre 486 sn, p95 2.026 sn.
 */
import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import prisma from '../services/db/prisma.js';
import {
  taramaMaliyeti, olculenSureler, gunlukTavan, kapasiteRaporu,
  SORGU_TAVANI, ATIF_ESZAMANLILIK,
} from '../services/observability/kapasite.js';
import { ALL_ENGINES, getEnabledEngines } from '../services/citation/engines/index.js';
import { MAX_QUERIES } from '../services/citation/queryGenerator.js';
import { ESZAMANLILIK } from '../config/kuyrukEszamanlilik.js';

const SAAT = 3600 * 1000;
const SIMDI = Date.UTC(2026, 7, 21, 12, 0, 0);

beforeEach(() => {
  prisma.__reset();
  prisma.__seed('tenant', [
    { id: 't1', name: 'A', url: 'https://a.com', isActive: true },
    { id: 't2', name: 'B', url: 'https://b.com', isActive: true },
    { id: 't3', name: 'C', url: 'https://c.com', isActive: false },
  ]);
});

/* ═══════ Maliyet ═══════ */

test('⚠️ maliyet ÜRÜNÜN sabitlerinden türetiliyor, kopyalanmıyor', () => {
  /* Motor listesi `ALL_ENGINES`ten geliyor: yeni motor eklendiği anda kapasite
     sayısı kendiliğinden değişmeli. Sabit bir sayı yazılsaydı model eskirdi. */
  const m = taramaMaliyeti({ motorlar: ALL_ENGINES });
  assert.equal(m.motorSayisi, ALL_ENGINES.length,
    'motor sayısı kayıtlı motorlarla uyuşmuyor: model kopya sabit kullanıyor');
  assert.equal(m.saglayiciCagrisi, m.sorgu * m.tekrar * m.motorSayisi);
  assert.equal(m.sorgu, SORGU_TAVANI);
  /* ⚠️ `SORGU_TAVANI` artık `queryGenerator.MAX_QUERIES`ten geliyor; sabit sayı
     karşılaştırmak testi kendi kendisiyle karşılaştırmak olurdu. */
  assert.equal(SORGU_TAVANI, MAX_QUERIES, 'sorgu tavanı üründen türetilmiyor');
  assert.equal(ATIF_ESZAMANLILIK, ESZAMANLILIK.CITATION_SCAN,
    'eş zamanlılık worker ile ortak kaynaktan okunmuyor: model sessizce eskir');
});

test('⚠️⚠️ VARSAYILAN motor kümesi ETKİN motorlar, kayıtlı motorlar DEĞİL', () => {
  /* Tarama `getEnabledEngines()` ile koşuyor (anahtarı olmayan ve
     `CITATION_ENGINES` izin listesi dışındaki motorlar eleniyor). Model
     `ALL_ENGINES`i varsayarken `CITATION_ENGINES=gemini,openai` ayarlıysa
     gerçek tarama 2 motorla koşuyor ve panel hâlâ "serpapi dar boğazı"
     raporluyordu: var olmayan bir dar boğaza yatırım önerisi. */
  const m = taramaMaliyeti();
  assert.equal(m.motorSayisi, getEnabledEngines().length,
    'varsayılan motor kümesi etkin set değil: model gerçekte koşmayan motorları sayıyor');
  assert.equal(m.kayitliMotorSayisi, ALL_ENGINES.length,
    'kayıtlı motor sayısı raporda yok: "neden bu kadar az motor" sorusu cevapsız kalır');
});

test('⚠️⚠️ DAR BOĞAZ ŞERİT: süreyi motor sayısı değil en kalabalık şerit belirliyor', () => {
  /* Tarama sağlayıcı bazında paralel, şerit İÇİ sıralı. `ai_overview`,
     `ai_mode` ve `copilot` üçü de SerpApi: o şerit tek başına diğerlerinin üç
     katı çağrı taşıyor. Motor eklerken sorulacak soru "kaç motor oldu" değil,
     "hangi şeride bindi". */
  const m = taramaMaliyeti({ motorlar: ALL_ENGINES });
  assert.equal(m.darBogazSerit, 'serpapi',
    `dar boğaz şerit '${m.darBogazSerit}' çıktı; motor/sağlayıcı dağılımı değişmiş olabilir`);
  assert.equal(m.darBogazCagri, m.motorBasinaCagri * 3, 'SerpApi şeridinde üç motor bekleniyordu');
  const digerler = Object.entries(m.seritler).filter(([s]) => s !== 'serpapi').map(([, v]) => v);
  assert.ok(m.darBogazCagri >= Math.max(...digerler) * 3,
    'dar boğaz artık baskın değil; süre modeli yeniden gözden geçirilmeli');
});

test('motor eklenince maliyet ve şerit kendiliğinden değişiyor', () => {
  const yeniMotor = { id: 'yeni', provider: 'serpapi', label: 'Y' };
  const m = taramaMaliyeti({ motorlar: [...ALL_ENGINES, yeniMotor] });
  assert.equal(m.motorSayisi, ALL_ENGINES.length + 1);
  assert.equal(m.seritler.serpapi, m.motorBasinaCagri * 4,
    'aynı şeride eklenen motor dar boğazı büyütmüyor: model paralelliği yanlış varsayıyor');
});

/* ═══════ Süre ═══════ */

/**
 * ⚠️⚠️ `startedAt` ŞART (2026-08-22). Model artık ÇALIŞMA süresini ölçüyor
 *    (`updatedAt - startedAt`), uçtan uca süreyi değil: `createdAt` farkı kuyruk
 *    beklemesini de içeriyordu ve model kendi ölçtüğü yükün fonksiyonu oluyordu.
 *    `beklemeSn` ile kuyruk beklemesi ayrıca verilebiliyor; ölçülen süreyi
 *    DEĞİŞTİRMEMESİ gerekiyor, testler bunu kolluyor.
 */
function is(id, sureSn, yasSaat = 1, status = 'COMPLETED', { beklemeSn = 0, damgasiz = false } = {}) {
  const olusma = new Date(SIMDI - yasSaat * SAAT);
  const basla = new Date(olusma.getTime() + beklemeSn * 1000);
  return {
    id, jobType: 'CITATION_SCAN', status,
    createdAt: olusma,
    startedAt: damgasiz ? null : basla,
    updatedAt: new Date(basla.getTime() + sureSn * 1000),
  };
}

test('süreler ÜRETİMDEN okunuyor, varsayılmıyor', async () => {
  prisma.__seed('jobQueueTracker', [is('a', 100), is('b', 200), is('c', 300)]);
  const s = await olculenSureler({ now: SIMDI, db: prisma });
  assert.equal(s.ornek, 3);
  assert.equal(s.medyan, 200);
  assert.equal(s.enUzun, 300);
});

test('⚠️ yalnız TAMAMLANAN işler sayılıyor', async () => {
  /* Başarısız iş erken ölüyor ve süresi kısa; sayılsaydı kapasite olduğundan
     yüksek görünürdü. */
  prisma.__seed('jobQueueTracker', [is('ok', 600), is('hata', 5, 1, 'FAILED')]);
  const s = await olculenSureler({ now: SIMDI, db: prisma });
  assert.equal(s.ornek, 1, 'başarısız iş süre örneklemine girdi');
  assert.equal(s.medyan, 600);
});

test('veri yoksa süre uydurulmuyor', async () => {
  const s = await olculenSureler({ now: SIMDI, db: prisma });
  assert.equal(s.ornek, 0);
  assert.equal(s.medyan, null);
});

/* ═══════ Tavan ═══════ */

test('günlük tavan eş zamanlılığı hesaba katıyor', () => {
  /* 86.400 sn / 480 sn = 180 tur; eş zamanlılık 2 -> 360 tarama. */
  assert.equal(gunlukTavan({ sureSn: 480, eszamanlilik: 2 }), 360);
  assert.equal(gunlukTavan({ sureSn: 480, eszamanlilik: 1 }), 180);
  assert.equal(gunlukTavan({ sureSn: 0 }), null, 'sıfır süreyle sonsuz kapasite hesaplanıyor');
});

test('⚠️⚠️ İKİ TAVAN veriliyor (iyimser/kötümser), tek sayı değil', async () => {
  /* Medyanla hesaplanan tavan "her şey yolunda", p95'le hesaplanan "sağlayıcı
     yavaşken". Üretimde aradaki fark 4 kat (355 vs 85); tek sayı vermek o
     belirsizliği gizlerdi. */
  prisma.__seed('jobQueueTracker', [
    ...Array.from({ length: 19 }, (_, i) => is(`h${i}`, 400)),
    is('yavas', 4000),
  ]);
  const r = await kapasiteRaporu({ now: SIMDI, db: prisma });
  assert.ok(r.gunlukTavan.iyimser > r.gunlukTavan.kotumser,
    'iyimser tavan kötümserden büyük değil: yüzdelikler karışmış');
  assert.equal(r.gunlukTavan.eszamanlilik, ATIF_ESZAMANLILIK);
});

/* ═══════ Senaryo ═══════ */

test('⚠️⚠️ "1000 tenant aynı gün" senaryosu birikme GÜNÜ olarak veriliyor', async () => {
  /* Kullanıcının sorduğu soru buydu. Nöbet bugün tüm aktif tenant'ları TEK
     TURDA kuyruğa alıyor, yani yük güne yayılmıyor; cevap "kaç gün birikir". */
  prisma.__seed('jobQueueTracker', Array.from({ length: 25 }, (_, i) => is(`x${i}`, 480)));
  const r = await kapasiteRaporu({ now: SIMDI, db: prisma });
  assert.equal(r.senaryo.binTenant.haftalikIs, 1000);
  assert.ok(r.senaryo.binTenant.birikmeGun.iyimser > 0, 'birikme günü hesaplanmıyor');
  assert.ok(r.senaryo.binTenant.birikmeGun.kotumser >= r.senaryo.binTenant.birikmeGun.iyimser);
  /* Sağlayıcı maliyeti de veriliyor: kapasite yalnız zaman değil, KOTA sorusu. */
  assert.equal(r.senaryo.binTenant.toplamSaglayiciCagrisi, 1000 * taramaMaliyeti().saglayiciCagrisi);
  assert.equal(r.senaryo.binTenant.darBogazSeritCagrisi, 1000 * taramaMaliyeti().darBogazCagri);
});

test('aktif tenant sayısı üretimden okunuyor (pasifler sayılmıyor)', async () => {
  prisma.__seed('jobQueueTracker', [is('a', 480)]);
  const r = await kapasiteRaporu({ now: SIMDI, db: prisma });
  assert.equal(r.senaryo.aktifTenant, 2, 'pasif tenant kapasite senaryosuna girdi');
});

test('süre verisi yokken tavan null, uydurma sayı üretilmiyor', async () => {
  const r = await kapasiteRaporu({ now: SIMDI, db: prisma });
  assert.equal(r.olculenSure.ornek, 0);
  assert.equal(r.gunlukTavan.iyimser, null);
  assert.equal(r.senaryo.binTenant.birikmeGun.iyimser, null,
    'ölçüm yokken birikme günü uyduruldu');
});

/* ═══════ 2026-08-22 denetim bulguları ═══════ */

test('⚠️⚠️ KUYRUK BEKLEMESİ ölçülen süreye GİRMİYOR', async () => {
  /* Model `updatedAt - createdAt` ölçüyordu; o fark kuyruk beklemesini de
     içeriyor. Şema yorumu birebir söylüyor: "ikisinin farkı uçtan uca süre ve
     içinde kuyruk beklemesi ile çalışma süresi birbirine karışıyor."
     Sonucu öz-göndergeliydi: kuyruk birikince fark büyür, model DAHA DÜŞÜK
     kapasite raporlar, o da birikme tahminini daha da şişirir. Yani model tam
     da işe yarayacağı anda (yük altında) yanlış cevap veriyordu. */
  prisma.__seed('jobQueueTracker', [
    is('bekleyen', 300, 1, 'COMPLETED', { beklemeSn: 7200 }), // 2 saat kuyrukta bekledi
    is('bekleyen2', 300, 1, 'COMPLETED', { beklemeSn: 0 }),
  ]);
  const s = await olculenSureler({ now: SIMDI, db: prisma });
  assert.equal(s.ornek, 2);
  assert.equal(s.medyan, 300,
    `kuyruk beklemesi süreye karıştı (medyan ${s.medyan}); model yükün fonksiyonu oluyor`);
  assert.equal(s.olcum, 'calisma-suresi');
});

test('⚠️ `startedAt` taşımayan ESKİ kayıtlar düşüyor ama SAYILIYOR', async () => {
  /* Kolon 08-21'de eklendi. Sessizce daraltılmış bir örneklem yanlış güven
     verirdi; kaç kaydın düştüğü raporlanıyor. */
  prisma.__seed('jobQueueTracker', [
    is('yeni', 400),
    is('eski1', 400, 1, 'COMPLETED', { damgasiz: true }),
    is('eski2', 400, 1, 'COMPLETED', { damgasiz: true }),
  ]);
  const s = await olculenSureler({ now: SIMDI, db: prisma });
  assert.equal(s.ornek, 1, 'damgasız kayıt örnekleme girdi');
  assert.equal(s.damgasiz, 2, 'düşen kayıt sayısı raporlanmıyor: örneklem sessizce daraldı');
});

test('⚠️⚠️ "hiç taşıyamıyor" (tavan 0) ile "ölçüm yok" AYNI görünmüyor', async () => {
  /* `ayniGunBirikme` falsy kontrolü yüzünden `tavan === 0` durumu `null`a,
     yani "VERİ YOK"a düşüyordu. Sistem yükü hiç taşıyamıyorken panel "ölçüm
     yok" diyordu; felaketi veri eksikliği gibi göstermek en kötü karışma. */
  assert.equal(gunlukTavan({ sureSn: 200000, eszamanlilik: 2 }), 0,
    'aşırı uzun süre için tavan 0 dönmüyor');
  prisma.__seed('jobQueueTracker', Array.from({ length: 25 }, (_, i) => is(`u${i}`, 200000)));
  const r = await kapasiteRaporu({ now: SIMDI, db: prisma });
  assert.equal(r.senaryo.binTenant.birikmeGun.iyimser, 'tavan-sifir',
    'taşınamayan yük "veri yok" gibi görünüyor');
});

test('⚠️ senaryo tenant sayısının KAYNAĞI söyleniyor', async () => {
  /* `?tenant=5000` verildiğinde yanıt bu değeri "aktifTenant" adıyla
     döndürüyordu, yani ölçülmüş gibi. Kullanıcının yazdığı varsayımı ölçüm
     adıyla sunmak, bu depodaki en pahalı hata sınıfının küçük hâli. */
  prisma.__seed('jobQueueTracker', Array.from({ length: 25 }, (_, i) => is(`a${i}`, 400)));
  const olculen = await kapasiteRaporu({ now: SIMDI, db: prisma });
  assert.equal(olculen.senaryo.tenantKaynagi, 'olculdu');
  const senaryo = await kapasiteRaporu({ tenant: 5000, now: SIMDI, db: prisma });
  assert.equal(senaryo.senaryo.tenantKaynagi, 'senaryo-girdisi');
  assert.equal(senaryo.senaryo.aktifTenant, 5000);
});

test('⚠️ sorgu tavanının KESİN OLMADIĞI raporlanıyor', () => {
  /* `sanitizeQueries` 5'e kırpıyor ama `mergeActiveBoostQueries` en yeni 3
     boost'un hedef sorgularını KIRPMASIZ ekliyor. Model bir ALT SINIR; bunu
     söylememek kapasiteyi olduğundan iyi gösterirdi. */
  const m = taramaMaliyeti({ motorlar: ALL_ENGINES });
  assert.equal(m.sorguTavaniKesinMi, false);
});

test('⚠️⚠️ ÖRNEKLEM YETMEZKEN tavan verilmiyor (üç satırdan yatırım kararı çıkmaz)', async () => {
  /* `startedAt` kolonu 08-21'de eklendi, yani damgalı kayıt bugün ~bir günlük.
     p95 o avuç dolusu satırdan çıkıyor ve `binTenant.birikmeGun` doğrudan ona
     dayanıyor. Aynı depoda `slo.js` küçük örneklemde hüküm vermeyi reddediyor;
     kapasite modelinde böyle bir kapı yoktu ve `ornek: 3` ile de aynı
     kesinlikte "1000 tenant = 2,8 gün" cümlesi üretiliyordu. */
  prisma.__seed('jobQueueTracker', Array.from({ length: 3 }, (_, i) => is(`az${i}`, 480)));
  const r = await kapasiteRaporu({ now: SIMDI, db: prisma });
  assert.equal(r.olculenSure.ornek, 3);
  assert.equal(r.olculenSure.yeterliMi, false);
  assert.equal(r.gunlukTavan.iyimser, null, 'yetersiz örneklemden tavan üretildi');
  assert.equal(r.gunlukTavan.yeterliMi, false);
  assert.equal(r.senaryo.binTenant.birikmeGun.iyimser, 'olcum-yetersiz');
});

test('⚠️ HİÇ ölçüm yok ile YETERSİZ ölçüm ayrı cevaplar', async () => {
  /* "Ölçmedik" ile "ölçtük ama hüküm veremeyiz" farklı sorular; birleştirmek
     `slo.js`teki `veri-yok`/`belirsiz` ayrımını silmek olurdu. */
  const bos = await kapasiteRaporu({ now: SIMDI, db: prisma });
  assert.equal(bos.senaryo.binTenant.birikmeGun.iyimser, null);
  prisma.__seed('jobQueueTracker', Array.from({ length: 3 }, (_, i) => is(`b${i}`, 480)));
  const az = await kapasiteRaporu({ now: SIMDI, db: prisma });
  assert.equal(az.senaryo.binTenant.birikmeGun.iyimser, 'olcum-yetersiz');
});
