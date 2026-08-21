/**
 * SLO + ERROR BUDGET nöbetçisi.
 *
 * ⚠️⚠️ KORUNAN ASIL KARAR: ORAN SLO'SU ÜÇ DEĞERLİ. 226 işte %94,7 demek, gerçek
 *    oranın %91-97 arasında bir yerde olduğunu bilmek demek. İki değerli bir
 *    karar (uyumlu/ihlal), 20 işlik bir haftada tek bir hatayı "SLO ihlali" ilan
 *    eder ve ekibi olmayan bir yangına koşturur. Güven aralığı hedefi kesiyorsa
 *    hüküm VERİLMİYOR.
 *
 * ⚠️ Hedefler ölçümden türetildi (üretim verisi, 226 iş): toplam başarı %94,7,
 *    atıf taraması uçtan uca p95 2.026 sn. Kullanıcının örneğindeki %99 bugün
 *    konsaydı ilk günden ihlal üretirdi.
 */
import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import prisma from '../services/db/prisma.js';
import {
  HEDEFLER, sloDurumu, oranDegerlendir, sureDegerlendir, yuzdelik,
} from '../services/observability/slo.js';

const SAAT = 3600 * 1000;
const SIMDI = Date.UTC(2026, 7, 21, 12, 0, 0);
const gecmis = (saat) => new Date(SIMDI - saat * SAAT);

beforeEach(() => { prisma.__reset(); });

/* ═══════ Yüzdelik ═══════ */

test('⚠️ p95 doğrusal ara değerle hesaplanıyor (küçük örneklemde yapışmasın)', () => {
  /* "En yakın sıra" yöntemi 10 elemanlı bir dizide p95'i EN BÜYÜK gözleme
     yapıştırıyor ve hedef neredeyse her zaman ihlal görünüyor. */
  const d = [1, 2, 3, 4, 5, 6, 7, 8, 9, 100];
  const p95 = yuzdelik(d, 0.95);
  assert.ok(p95 > 9 && p95 < 100, `p95 uca yapıştı: ${p95}`);
  assert.equal(yuzdelik([5], 0.95), 5, 'tek elemanlı dizide p95 o eleman olmalı');
  assert.equal(yuzdelik([], 0.95), null, 'boş dizide null dönmeli');
});

/* ═══════ Oran + error budget ═══════ */

test('⚠️⚠️ GÜVEN ARALIĞI hedefi kesiyorsa karar BELİRSİZ', () => {
  /* Bu iddia bu dosyanın varlık sebebi. 20 işte 1 hata = %95 ve tam hedefte;
     örneklem hüküm vermeye yetmiyor. */
  const s = oranDegerlendir({ basarili: 19, toplam: 20, hedef: 0.95 });
  assert.equal(s.karar, 'belirsiz',
    `20 işte 1 hata "kesin" sayıldı (karar: ${s.karar}); ekip olmayan bir yangına koşar`);
  assert.ok(s.guven.alt < 0.95 && s.guven.ust > 0.95, 'aralık hedefi kesmiyor');
});

test('yeterince veri varsa net karar veriliyor', () => {
  const iyi = oranDegerlendir({ basarili: 1000, toplam: 1000, hedef: 0.95 });
  assert.equal(iyi.karar, 'uyumlu');
  const kotu = oranDegerlendir({ basarili: 500, toplam: 1000, hedef: 0.95 });
  assert.equal(kotu.karar, 'ihlal', 'apaçık ihlal belirsiz sayıldı');
});

test('⚠️ ERROR BUDGET iş SAYISI cinsinden (yüzde değil)', () => {
  /* "Bütçenin %40'ı yandı" cümlesi 20 işlik pencerede yanıltıcı; "izin verilen
     1, olan 2" somut ve tartışılabilir. */
  const s = oranDegerlendir({ basarili: 90, toplam: 100, hedef: 0.95 });
  assert.equal(s.butce.izinVerilenHata, 5);
  assert.equal(s.butce.olanHata, 10);
  assert.equal(s.butce.kalan, -5);
  assert.equal(s.butce.tukendi, true);
});

test('bütçe tükenmediğinde kalan pozitif', () => {
  const s = oranDegerlendir({ basarili: 98, toplam: 100, hedef: 0.95 });
  assert.equal(s.butce.olanHata, 2);
  assert.equal(s.butce.kalan, 3);
  assert.equal(s.butce.tukendi, false);
});

test('veri yoksa oran uydurulmuyor', () => {
  const s = oranDegerlendir({ basarili: 0, toplam: 0, hedef: 0.95 });
  assert.equal(s.veriYok, true);
  assert.equal(s.karar, 'veri-yok');
  assert.equal(s.oran, undefined, 'veri yokken oran üretildi');
});

/* ═══════ Süre ═══════ */

test('süre SLO\'su p95 hedefine göre karar veriyor', () => {
  const hizli = sureDegerlendir({ degerler: [10, 20, 30, 40], hedef: 100 });
  assert.equal(hizli.karar, 'uyumlu');
  assert.equal(hizli.hedefiAsan, 0);
  const yavas = sureDegerlendir({ degerler: [200, 300, 400, 500], hedef: 100 });
  assert.equal(yavas.karar, 'ihlal');
  assert.equal(yavas.hedefiAsan, 4);
});

/* ═══════ Uçtan uca ═══════ */

function is(id, jobType, status, { yasSaat = 1, sureSn = 60, basladi = null }) {
  const olusma = gecmis(yasSaat);
  return {
    id, jobType, status,
    createdAt: olusma,
    updatedAt: new Date(olusma.getTime() + sureSn * 1000),
    startedAt: basladi === null ? null : new Date(olusma.getTime() + basladi * 1000),
  };
}

test('⚠️⚠️ SKIPPED ne başarı ne başarısızlık: paydaya girmiyor', async () => {
  /* Plan/kota kararıyla üretim yapılmadı, iş düzgün bitti. Başarı sayılsaydı
     oran yapay şişerdi; başarısızlık sayılsaydı her plan kararı SLO ihlali olurdu. */
  prisma.__seed('jobQueueTracker', [
    is('a', 'CITATION_SCAN', 'COMPLETED', {}),
    is('b', 'CITATION_SCAN', 'FAILED', {}),
    is('c', 'CITATION_SCAN', 'SKIPPED', {}),
    is('d', 'CITATION_SCAN', 'SKIPPED', {}),
    is('e', 'CITATION_SCAN', 'PENDING', {}),
  ]);
  const d = await sloDurumu({ now: SIMDI, db: prisma });
  const oran = d.slolar.find((s) => s.id === 'is-basari-orani').olcum;
  assert.equal(oran.toplam, 2, `payda ${oran.toplam}; SKIPPED ya da PENDING sayıldı`);
  assert.equal(oran.basarili, 1);
});

test('pencere dışındaki işler sayılmıyor', async () => {
  prisma.__seed('jobQueueTracker', [
    is('yeni', 'CITATION_SCAN', 'COMPLETED', { yasSaat: 24 }),
    is('eski', 'CITATION_SCAN', 'FAILED', { yasSaat: 24 * 40 }),
  ]);
  const d = await sloDurumu({ gun: 30, now: SIMDI, db: prisma });
  assert.equal(d.slolar.find((s) => s.id === 'is-basari-orani').olcum.toplam, 1);
});

test('⚠️ başlama gecikmesi `startedAt`ten hesaplanıyor', async () => {
  prisma.__seed('jobQueueTracker', [
    is('a', 'CITATION_SCAN', 'COMPLETED', { sureSn: 600, basladi: 30 }),
    is('b', 'CITATION_SCAN', 'COMPLETED', { sureSn: 600, basladi: 90 }),
  ]);
  const d = await sloDurumu({ now: SIMDI, db: prisma });
  const b = d.slolar.find((s) => s.id === 'is-baslama-p95').olcum;
  assert.equal(b.veriYok, false);
  assert.equal(b.medyan, 60, 'başlama gecikmesi medyanı yanlış');
  assert.equal(b.karar, 'uyumlu');
});

test('⚠️ `startedAt` olmayan ESKİ kayıtlar başlama ölçümünü bozmuyor', async () => {
  /* Kolon 08-21'de eklendi; öncesi null. Null'ları 0 saymak gecikmeyi sıfır
     gösterir ve SLO'yu sistematik olarak iyimserleştirirdi. */
  prisma.__seed('jobQueueTracker', [
    is('eski', 'CITATION_SCAN', 'COMPLETED', { basladi: null }),
  ]);
  const d = await sloDurumu({ now: SIMDI, db: prisma });
  assert.equal(d.slolar.find((s) => s.id === 'is-baslama-p95').olcum.veriYok, true);
});

test('⚠️ VERİSİ OLMAYAN SLO listede kalıyor, silinmiyor', async () => {
  /* Silmek, ölçülmeyen bir alanı görünmez yapardı. Dağıtım doğrulaması bugün
     ölçülemiyor çünkü üretimde HİÇ dağıtım kaydı yok (ölçüldü: 0 satır). */
  const d = await sloDurumu({ now: SIMDI, db: prisma });
  const dagitim = d.slolar.find((s) => s.id === 'dagitim-dogrulama-p95');
  assert.ok(dagitim, 'dağıtım SLO\'su listeden düştü');
  assert.equal(dagitim.olcum.karar, 'veri-yok');
});

/* ═══════ Error budget kararı (15. madde) ═══════ */

test('⚠️⚠️ İHLAL varsa karar "güvenilirliğe dön"', async () => {
  prisma.__seed('jobQueueTracker', Array.from({ length: 60 }, (_, i) =>
    is(`f${i}`, 'CITATION_SCAN', i < 30 ? 'FAILED' : 'COMPLETED', {})));
  const d = await sloDurumu({ now: SIMDI, db: prisma });
  assert.equal(d.ozet.karar, 'guvenilirlige-don');
  assert.ok(d.ozet.ihlal >= 1);
});

test('⚠️⚠️ BELİRSİZ durumda "özellik geliştir" DENMİYOR', async () => {
  /* Ölçüm hüküm vermeye yetmiyorsa doğru cevap "daha çok veri topla",
     "hızlan" değil. Bu ayrım olmadan error budget, belirsizliği yeşil sayan
     bir onay makinesine dönerdi. */
  prisma.__seed('jobQueueTracker', [
    ...Array.from({ length: 19 }, (_, i) => is(`o${i}`, 'CITATION_SCAN', 'COMPLETED', {})),
    is('x', 'CITATION_SCAN', 'FAILED', {}),
  ]);
  const d = await sloDurumu({ now: SIMDI, db: prisma });
  assert.equal(d.slolar.find((s) => s.id === 'is-basari-orani').olcum.karar, 'belirsiz');
  assert.equal(d.ozet.karar, 'olcum-yetersiz',
    'belirsiz ölçüm "özellik geliştirilebilir" sayıldı: onay makinesi');
});

test('her şey uyumlu ve veri yeterliyse özellik geliştirilebilir', async () => {
  prisma.__seed('jobQueueTracker', Array.from({ length: 500 }, (_, i) =>
    is(`c${i}`, 'CITATION_SCAN', 'COMPLETED', { sureSn: 300, basladi: 10 })));
  prisma.__seed('contentDeployment', [{
    id: 'd1', tenantId: 't', documentId: 'd', revisionId: 'r', targetId: 'tg',
    connectorType: 'WORDPRESS', state: 'VERIFIED', manifest: {}, manifestHash: 'h',
    idempotencyKey: 'k1', createdAt: gecmis(2), verifiedAt: gecmis(1.9),
  }]);
  const d = await sloDurumu({ now: SIMDI, db: prisma });
  assert.equal(d.ozet.ihlal, 0);
  assert.equal(d.ozet.belirsiz, 0);
  assert.equal(d.ozet.karar, 'ozellik-gelistirilebilir');
});

/* ═══════ Hedef tanımları ═══════ */

test('⚠️ her hedef ÖLÇÜLEN TABANINI ve gerekçesini taşıyor', () => {
  /* Hedefin nereden geldiği kaybolursa bir sonraki tur onu keyfî sanır ve
     gelişigüzel değiştirir. */
  for (const h of HEDEFLER) {
    assert.ok(h.olculenTaban && h.olculenTaban.length > 20, `${h.id}: ölçülen taban yok`);
    assert.ok(h.gerekce && h.gerekce.length > 20, `${h.id}: gerekçe yok`);
    assert.ok(Number.isFinite(h.hedef), `${h.id}: sayısal hedef yok`);
  }
});

test('hedef listesi dondurulmuş (kazara değişmesin)', () => {
  assert.ok(Object.isFrozen(HEDEFLER));
});

/* ═══════ 2026-08-22 denetim bulguları ═══════ */

test('⚠️⚠️ güven aralığı YUVARLANMIYOR: 17/20 gerçek İHLAL', () => {
  /* Eski kod sınırları `confidenceFromRuns` üzerinden alıyordu; o fonksiyon
     `Math.round(low * 100)` ile tam sayı yüzdeye yuvarlıyor (panel skor bandı
     için doğru). `/100` ile geri çevirince yarım puanlık hata kalıyor ve o hata
     KARARIN KENDİSİNİ çeviriyordu: ham üst sınır 0,94763 iken yuvarlanmış 0,95
     çıkıyor ve gerçek bir ihlal "veri topla"ya düşüyordu. */
  const r = oranDegerlendir({ basarili: 17, toplam: 20, hedef: 0.95 });
  assert.equal(r.karar, 'ihlal',
    `17/20 ihlal olmalı; üst sınır ${r.guven.ust} hedefin altında`);
  assert.ok(r.guven.ust < 0.95 && r.guven.ust > 0.9476,
    `üst sınır yuvarlanmış görünüyor: ${r.guven.ust}`);
});

test('⚠️⚠️ sıfır hatalı KÜÇÜK örneklem "uyumlu" değil, BELİRSİZ', () => {
  /* Ters yön: 67/67 hiç hata yok ama aralığın altı 0,94577, yani hedefin
     altında. Yuvarlama bunu "uyumlu" yapıyor ve panel sıfır hatadan yeşil ışık
     üretiyordu. Gerçek geçiş noktası n=73. */
  assert.equal(oranDegerlendir({ basarili: 67, toplam: 67, hedef: 0.95 }).karar, 'belirsiz');
  assert.equal(oranDegerlendir({ basarili: 72, toplam: 72, hedef: 0.95 }).karar, 'belirsiz');
  assert.equal(oranDegerlendir({ basarili: 73, toplam: 73, hedef: 0.95 }).karar, 'uyumlu',
    'n=73\'te aralığın altı hedefi geçiyor; burada "uyumlu" doğru');
});

test('⚠️ üretim tabanı (214/226) dürüstçe BELİRSİZ', () => {
  /* Ölçülen taban %94,7 ve aralık [0,9095, 0,9694] hedefi KESİYOR. Hüküm
     vermemek burada doğru cevap; "ihlal" de "uyumlu" da fazla iddia olurdu. */
  const r = oranDegerlendir({ basarili: 214, toplam: 226, hedef: 0.95 });
  assert.equal(r.karar, 'belirsiz');
});

test('⚠️⚠️ HİÇ ÖLÇÜM YOKKEN karar "özellik geliştirilebilir" DEĞİL', async () => {
  /* Boş pencerede dört SLO da veri-yok oluyordu; karar yalnız `ihlal` ve
     `belirsiz` saydığı için pano tertemiz yeşil "özellik geliştir" diyordu.
     Sıfır ölçümden yeşil ışık üretmek, bu dosyanın reddettiği şeyin ta kendisi. */
  const d = await sloDurumu({ now: SIMDI, db: prisma });
  assert.equal(d.ozet.veriYok, 4, 'kurulum beklendiği gibi boş değil');
  assert.equal(d.ozet.uyumlu, 0);
  assert.equal(d.ozet.karar, 'olcum-yetersiz',
    'sıfır ölçümden "özellik geliştirilebilir" yeşil ışığı üretiliyor');
});

test('bir SLO gerçekten ÖLÇÜLÜP geçtiyse ölçülemeyen kardeşi onu geçersiz kılmıyor', async () => {
  /* Aşırı düzeltme kontrolü: `veriYok > 0` tek başına kararı düşürmemeli,
     yoksa hiçbir zaman "özellik geliştirilebilir" denemez ve karar ölür. */
  prisma.__seed('jobQueueTracker', Array.from({ length: 200 }, (_, i) =>
    is(`ok${i}`, 'CITATION_SCAN', 'COMPLETED', { basladi: 10 })));
  const d = await sloDurumu({ now: SIMDI, db: prisma });
  assert.ok(d.ozet.uyumlu > 0, 'kurulum uyumlu bir SLO üretmedi');
  assert.equal(d.ozet.karar, 'ozellik-gelistirilebilir');
});

test('⚠️ error budget anahtarı ASCII (`butce`)', () => {
  /* Türkçe karakterli JSON anahtarı, tüketicide sessiz `undefined` üretir. */
  const r = oranDegerlendir({ basarili: 90, toplam: 100, hedef: 0.95 });
  assert.ok('butce' in r, 'butce anahtarı yok');
  assert.ok(!('bütce' in r), 'Türkçe karakterli eski anahtar hâlâ duruyor');
});
