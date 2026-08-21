/**
 * VERİTABANI SAĞLIĞI nöbetçisi.
 *
 * ⚠️⚠️ KORUNAN ASIL KARAR: YORUM SATIR SAYISINA BAĞLI. Üretimde ölçüldü
 *    (2026-08-21): `User` tablosunda 10.100 sequential scan var ama tablo
 *    **8 satır**. O ölçekte seq scan ZATEN DOĞRU ve index'ten hızlı; "10.100
 *    seq scan, index ekle" demek ölçülmemiş tavsiye üretmek olurdu ve bu
 *    depodaki en pahalı hata sınıfı tam olarak budur.
 *    Aynı şey `idx_scan = 0` index'ler için de geçerli: küçük tabloda bu,
 *    index'in gereksiz olduğunu DEĞİL planlayıcının seq scan'i seçtiğini
 *    gösteriyor.
 *
 * ⚠️ `$queryRaw` sahte bir istemciyle enjekte ediliyor: fakePrisma ham SQL
 *    desteklemiyor ve süit hermetik.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dbSagligi, ANLAMLILIK_ESIGI, CACHE_HIT_ALT_SINIR } from '../services/observability/dbSagligi.js';

/**
 * Sırayla dört sorguya cevap veren sahte istemci.
 * (bağlantı, veritabanı, tablolar, indexler)
 */
function sahteDb({ baglanti = {}, veritabani = {}, tablolar = [], indexler = [] } = {}) {
  const cevaplar = [
    [{ acik: 9, tavan: 100, bosta_islem: 0, kilit_bekleyen: 0, en_uzun_islem_sn: 0, ...baglanti }],
    [{ deadlocks: 0, commit_sayisi: 100n, rollback_sayisi: 1n, cache_hit: 1, boyut_bayt: 16000000n, ...veritabani }],
    tablolar,
    indexler,
  ];
  let i = 0;
  return { async $queryRaw() { const c = cevaplar[i]; i += 1; return c; } };
}

const tablo = (ad, satir, seq, idx) => ({
  tablo: ad, satir: BigInt(satir), seq_tarama: BigInt(seq), idx_tarama: BigInt(idx), boyut_bayt: 16384n,
});

/* ═══════ Anlamlılık eşiği ═══════ */

test('⚠️⚠️ KÜÇÜK tabloda seq scan baskınlığı SORUN sayılmıyor', async () => {
  /* Üretimden gerçek örnek: User 8 satır, 10.100 seq scan, 3.760 idx scan.
     Postgres o ölçekte seq scan'i bilinçli seçiyor ve seçim DOĞRU. */
  const r = await dbSagligi({ db: sahteDb({ tablolar: [tablo('User', 8, 10100, 3760)] }) });
  const t = r.tablolar[0];
  assert.equal(t.seqTarama, 10100, 'ham sayı gizlendi: sinyal her zaman verilmeli');
  assert.equal(t.anlamli, false,
    '8 satırlık tabloda seq scan "sorun" işaretlendi: ölçülmemiş tavsiye üretiliyor');
  assert.deepEqual(r.uyarilar, [], 'küçük tablo için uyarı üretildi');
});

test('⚠️ BÜYÜK tabloda seq scan baskınlığı UYARI üretiyor', async () => {
  const r = await dbSagligi({ db: sahteDb({ tablolar: [tablo('CitationMetric', 5_000_000, 900, 10)] }) });
  assert.equal(r.tablolar[0].anlamli, true);
  assert.ok(r.uyarilar.some((u) => u.includes('CitationMetric')), 'büyük tabloda uyarı çıkmadı');
});

test('büyük tabloda index taraması baskınsa uyarı YOK', async () => {
  const r = await dbSagligi({ db: sahteDb({ tablolar: [tablo('CitationMetric', 5_000_000, 5, 9000)] }) });
  assert.equal(r.tablolar[0].anlamli, false);
  assert.deepEqual(r.uyarilar, []);
});

test('⚠️⚠️ KÜÇÜK tabloda kullanılmayan index "silinebilir" sayılmıyor', async () => {
  const r = await dbSagligi({
    db: sahteDb({ indexler: [{ tablo: 'Payment', index_adi: 'Payment_pkey', idx_scan: 0n, boyut_bayt: 16384n, tablo_satir: 18n }] }),
  });
  const i = r.kullanilmayanIndexler[0];
  assert.equal(i.index, 'Payment_pkey');
  assert.equal(i.anlamli, false,
    '18 satırlık tabloda kullanılmayan index silinebilir sayıldı: planlayıcı seq scan seçmiş olabilir');
});

test('büyük tabloda kullanılmayan index anlamlı işaretleniyor', async () => {
  const r = await dbSagligi({
    db: sahteDb({ indexler: [{ tablo: 'X', index_adi: 'X_idx', idx_scan: 0n, boyut_bayt: 1e9, tablo_satir: BigInt(ANLAMLILIK_ESIGI * 2) }] }),
  });
  assert.equal(r.kullanilmayanIndexler[0].anlamli, true);
});

test('⚠️⚠️ `yorumlanabilir` bayrağı "her şey yeşil" yanılgısını engelliyor', async () => {
  /* Veri küçükken "uyarı yok" demek yanıltıcı; doğru cümle "bu ölçekte bu
     sinyaller henüz bir şey söylemiyor". */
  const kucuk = await dbSagligi({ db: sahteDb({ tablolar: [tablo('User', 8, 10100, 10)] }) });
  assert.equal(kucuk.yorumlanabilir, false);
  const buyuk = await dbSagligi({ db: sahteDb({ tablolar: [tablo('X', ANLAMLILIK_ESIGI, 1, 1)] }) });
  assert.equal(buyuk.yorumlanabilir, true);
});

/* ═══════ Eşikten bağımsız gerçek arızalar ═══════ */

test('⚠️ "idle in transaction" HER ÖLÇEKTE uyarı (kilit tutuyor olabilir)', async () => {
  /* Bu, tablo boyutundan bağımsız gerçek bir arıza: açık bir transaction
     kilit tutar ve başkalarını bekletir. */
  const r = await dbSagligi({ db: sahteDb({ baglanti: { bosta_islem: 3 } }) });
  assert.ok(r.uyarilar.some((u) => u.includes('idle in transaction')));
});

test('kilit bekleyen sorgu uyarı üretiyor', async () => {
  const r = await dbSagligi({ db: sahteDb({ baglanti: { kilit_bekleyen: 2 } }) });
  assert.ok(r.uyarilar.some((u) => u.includes('Kilit bekleyen')));
});

test('deadlock uyarı üretiyor', async () => {
  const r = await dbSagligi({ db: sahteDb({ veritabani: { deadlocks: 4 } }) });
  assert.ok(r.uyarilar.some((u) => u.includes('Deadlock')));
});

test('bağlantı doygunluğu %80 üstünde uyarı', async () => {
  const temiz = await dbSagligi({ db: sahteDb({ baglanti: { acik: 50, tavan: 100 } }) });
  assert.deepEqual(temiz.uyarilar, []);
  const dolu = await dbSagligi({ db: sahteDb({ baglanti: { acik: 85, tavan: 100 } }) });
  /* ⚠️ Alt dize "doygunluk" DEĞİL "doygunlu": Türkçe ünsüz yumuşaması yüzünden
     metin "doygunluğu" geçiyor ve "doygunluk" onun içinde YOK. */
  assert.ok(dolu.uyarilar.some((u) => u.includes('doygunlu')),
    `bağlantı doygunluğu uyarısı çıkmadı: ${JSON.stringify(dolu.uyarilar)}`);
});

test(`cache hit ${CACHE_HIT_ALT_SINIR} altında uyarı`, async () => {
  const r = await dbSagligi({ db: sahteDb({ veritabani: { cache_hit: 0.7 } }) });
  assert.ok(r.uyarilar.some((u) => u.includes('Cache hit')), 'düşük cache hit fark edilmiyor');
});

/* ═══════ Biçim ═══════ */

test('⚠️ BigInt değerler JSON\'a çevrilebilir sayıya dönüyor', async () => {
  /* Postgres `count(*)::bigint` BigInt döndürüyor ve `JSON.stringify` BigInt'te
     PATLIYOR: uç 500 verir. Dönüştürme olmadan bu yüzey hiç çalışmaz. */
  const r = await dbSagligi({ db: sahteDb({ tablolar: [tablo('X', 5, 1, 2)] }) });
  assert.doesNotThrow(() => JSON.stringify(r), 'rapor JSON\'a çevrilemiyor (BigInt sızmış)');
  assert.equal(typeof r.tablolar[0].satir, 'number');
  assert.equal(typeof r.veritabani.boyutBayt, 'number');
});
