/**
 * KUYRUK ÖNCELİĞİ VE KİRACI ADALETİ — nöbetçi.
 *
 * ⚠️⚠️ NE KORUYOR (ölçümden çıktı, 08-21). Atıf kuyruğu tamamen FIFO'ydu ve
 *    haftalık nöbet tüm aktif tenant'ları TEK TURDA ekliyor. Müşteri panelde
 *    "şimdi tara" dediğinde işi o partinin TAMAMININ arkasına giriyordu.
 *    Ölçülen kapasite eş zamanlılık 2 ile günde 355 (iyimser) - 85 (kötümser)
 *    tarama; birkaç yüz tenant'ta bekleme SAATLERE çıkıyor.
 *
 * ⚠️⚠️ VE ÖNCELİK TEK BAŞINA YETMİYOR, BUNUN SAYISI VAR: `AGENCY` planı ayda
 *    300 manuel tarama veriyor. Düz bir "manuel öne geçsin" kuralında tek bir
 *    ajans 300 işi yüksek sınıfa sokup günlük kapasitenin %85'ini yer ve
 *    diğer bütün müşteriler aç kalır. Bu dosyanın asıl koruduğu iddia bu.
 *
 * ⚠️ BullMQ semantiği: sayı KÜÇÜKSE önce koşar.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  taramaOnceligi, bekleyenIsSayisi, SINIF, CEZA_ADIMI, CEZA_TAVANI,
} from '../services/queue/oncelik.js';

/* ═══════ Sınıf sıralaması ═══════ */

test('⚠️⚠️ MANUEL tarama ZAMANLANMIŞ olanın önünde koşuyor', () => {
  /* Düzeltilen asıl arıza: kullanıcı "şimdi tara" dediğinde haftalık partinin
     arkasına giriyordu. */
  assert.ok(taramaOnceligi({}) < taramaOnceligi({ scheduled: true }),
    'manuel tarama zamanlanmışın önüne geçmiyor: kullanıcı partinin arkasında bekler');
});

test('sınıf sırası: ilk tarama < manuel < rakip < zamanlanmış', () => {
  const ilk = taramaOnceligi({ firstScan: true });
  const manuel = taramaOnceligi({});
  const rakip = taramaOnceligi({ competitorId: 'c1' });
  const zamanli = taramaOnceligi({ scheduled: true });
  assert.ok(ilk < manuel && manuel < rakip && rakip < zamanli,
    `sıralama bozuk: ilk=${ilk} manuel=${manuel} rakip=${rakip} zamanlı=${zamanli}`);
});

test('⚠️ onboarding ilk taraması rakip olsa DA en yüksek öncelikte', () => {
  /* Onboarding taraması hem `firstScan` hem `competitorId` taşıyabiliyor ve o
     hâlde bile kullanıcı ekranda bekliyor. Kontrol sırası değişirse ilk
     izlenim yavaşlar. */
  assert.equal(taramaOnceligi({ firstScan: true, competitorId: 'c1' }), SINIF.ILK_TARAMA);
});

/* ═══════ Kiracı adaleti ═══════ */

test('⚠️⚠️ BAŞKA workspace\'in İLK işi, yoğun workspace\'in 50. işinden ÖNCE', () => {
  /* Bu iddia dosyanın varlık sebebi. AGENCY 300 manuel tarama açabiliyor;
     ceza olmasaydı hepsi aynı öncelikte olur ve FIFO'ya düşerek diğer
     müşterileri aç bırakırdı. */
  const yogun = taramaOnceligi({ bekleyenIs: 50 });
  const yeni = taramaOnceligi({ bekleyenIs: 0 });
  assert.ok(yeni < yogun,
    `yoğun workspace'in 50. işi (${yogun}) yeni bir workspace'in ilk işinden (${yeni}) önce koşuyor`);
});

test('ceza bekleyen iş sayısıyla artıyor', () => {
  const a = taramaOnceligi({ bekleyenIs: 0 });
  const b = taramaOnceligi({ bekleyenIs: 5 });
  const c = taramaOnceligi({ bekleyenIs: 20 });
  assert.equal(b - a, 5 * CEZA_ADIMI);
  assert.ok(c > b);
});

test('⚠️ ceza TAVANLI: yoğun kiracı bir alt sınıfa DÜŞMÜYOR', () => {
  /* Ceza sınırsız olsaydı 300 işli bir ajansın manuel taraması zamanlanmış
     işlerin de arkasına düşerdi; o zaman "manuel öne geçsin" kuralı tamamen
     kaybolurdu. */
  const cokYogun = taramaOnceligi({ bekleyenIs: 100000 });
  assert.equal(cokYogun, SINIF.MANUEL + CEZA_TAVANI);
  assert.ok(cokYogun < SINIF.ZAMANLANMIS,
    'cezalı manuel iş zamanlanmışın arkasına düştü: sınıf ayrımı kayboldu');
});

test('⚠️ ZAMANLANMIŞ işlere ceza uygulanmıyor', () => {
  /* Nöbet zaten herkese bir iş açıyor; ceza vermek sıralamayı
     rastgeleleştirmekten başka işe yaramaz. */
  assert.equal(taramaOnceligi({ scheduled: true, bekleyenIs: 0 }), SINIF.ZAMANLANMIS);
  assert.equal(taramaOnceligi({ scheduled: true, bekleyenIs: 500 }), SINIF.ZAMANLANMIS);
});

test('sınıf araları cezayı yutacak kadar geniş', () => {
  /* Ceza tavanı bir sınıfı komşusunun içine taşımamalı. */
  const siralı = [SINIF.ILK_TARAMA, SINIF.MANUEL, SINIF.RAKIP, SINIF.ZAMANLANMIS];
  for (let i = 0; i < siralı.length - 1; i += 1) {
    assert.ok(siralı[i] + CEZA_TAVANI <= siralı[i + 1],
      `${siralı[i]} sınıfı ceza tavanıyla ${siralı[i + 1]} sınıfının içine taşıyor`);
  }
});

/* ═══════ BullMQ sözleşmesi ═══════ */

test('⚠️ üretilen öncelik BullMQ aralığında (1..2^21-1)', () => {
  const senaryolar = [
    {}, { scheduled: true }, { firstScan: true }, { competitorId: 'c' },
    { bekleyenIs: 0 }, { bekleyenIs: 1e9 },
  ];
  for (const s of senaryolar) {
    const p = taramaOnceligi(s);
    assert.ok(Number.isInteger(p) && p >= 1 && p < 2 ** 21,
      `geçersiz BullMQ önceliği ${p} (${JSON.stringify(s)})`);
  }
});

test('⚠️ hiçbir iş öncelikSİZ kalmıyor (varsayılan kovaya düşmesin)', () => {
  /* BullMQ'da önceliksiz işler ayrı bir kovada tutuluyor ve önceliklilerle
     karışması belirsiz. Bu yüzden her senaryo pozitif bir sayı üretmeli. */
  assert.ok(taramaOnceligi() > 0);
  assert.ok(taramaOnceligi({ bekleyenIs: null }) > 0);
  assert.ok(taramaOnceligi({ bekleyenIs: -5 }) > 0, 'negatif girdi önceliği bozdu');
});

/* ═══════ Bekleyen iş sayacı ═══════ */

test('bekleyen iş sayacı yalnız BU workspace\'in PENDING atıf işlerini sayıyor', async () => {
  let gelenWhere = null;
  const db = { jobQueueTracker: { async count({ where }) { gelenWhere = where; return 7; } } };
  const n = await bekleyenIsSayisi(db, 'w1');
  assert.equal(n, 7);
  assert.equal(gelenWhere.workspaceId, 'w1');
  assert.equal(gelenWhere.status, 'PENDING');
  assert.equal(gelenWhere.jobType, 'CITATION_SCAN', 'başka kuyrukların işleri de sayılıyor');
});

test('⚠️⚠️ sayaç PATLARSA iş yine kuyruğa giriyor (adalet ayarı, kapı değil)', async () => {
  /* Bu sayı bir adalet ayarı; hesaplanamaması müşterinin taramasını
     düşürmemeli. Fırlatsaydı geçici bir veritabanı hıçkırığı taramayı
     tamamen kaybettirirdi. */
  const db = { jobQueueTracker: { async count() { throw new Error('db down'); } } };
  assert.equal(await bekleyenIsSayisi(db, 'w1'), 0);
});

test('workspace yoksa sayaç 0 (sorgu bile atılmıyor)', async () => {
  let cagrildi = false;
  const db = { jobQueueTracker: { async count() { cagrildi = true; return 5; } } };
  assert.equal(await bekleyenIsSayisi(db, null), 0);
  assert.equal(cagrildi, false, 'workspace yokken gereksiz sorgu atıldı');
});
