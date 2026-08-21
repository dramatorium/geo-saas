/**
 * Takılı iş kayıtlarını çözen kurtarma yolu (Redis kaybı sonrası).
 *
 * ⚠️⚠️ NE KORUYOR. Redis kaybolduğunda `JobQueueTracker` satırları
 *    `PENDING`/`ACTIVE` olarak kalıyor ve hiçbir şey onları kapatmıyor
 *    (retention PENDING'i bilerek korumuyor, worker'ın kuyrukta karşılığı yok).
 *    Bunun pahalı sonucu paneldeki "işleniyor" yazısı DEĞİL: `dailyScanHeartbeat`
 *    "son 20 saatte tarama işi açılmış" diye o tenant'ın GERÇEK günlük
 *    taramasını atlıyor, yani sahte bekleyen iş ödenmiş bir ölçümü düşürüyor.
 *
 * ⚠️ TESTLER DAVRANIŞSAL: modül `db` enjeksiyonu kabul ediyor ve burada sahte
 *    bir istemciyle koşuyor. Redis'e ya da gerçek Prisma'ya hiç dokunulmuyor
 *    (süit hermetik; bkz. test/setup.js).
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { takiliIsleriCoz, cozumNotu, VARSAYILAN_ESIK_SAAT } from '../services/maintenance/takiliIsler.js';

const SAAT = 3600 * 1000;
const SIMDI = Date.UTC(2026, 7, 21, 12, 0, 0);

/** Basit sahte Prisma: yalnız bu modülün kullandığı iki çağrıyı taklit ediyor. */
function sahteDb(satirlar, { yaris = new Set() } = {}) {
  const yazimlar = [];
  return {
    yazimlar,
    jobQueueTracker: {
      async findMany({ where, take }) {
        const durumlar = where.status.in;
        const sinir = where.updatedAt.lt.getTime();
        return satirlar
          .filter((s) => durumlar.includes(s.status) && new Date(s.updatedAt).getTime() < sinir)
          .sort((a, b) => new Date(a.updatedAt) - new Date(b.updatedAt))
          .slice(0, take);
      },
      async updateMany({ where, data }) {
        const satir = satirlar.find((s) => s.id === where.id);
        /* Koşullu güncelleme taklidi: `yaris` kümesindeki kayıtlar bu sırada
           worker tarafından bitirilmiş sayılıyor, yani koşul TUTMUYOR. */
        if (!satir || yaris.has(where.id) || !where.status.in.includes(satir.status)) {
          return { count: 0 };
        }
        yazimlar.push({ id: where.id, ...data });
        satir.status = data.status;
        return { count: 1 };
      },
    },
  };
}

const kayit = (id, saatOnce, ekstra = {}) => ({
  id,
  jobType: 'CITATION_SCAN',
  status: 'PENDING',
  context: 'MANUAL_SCAN',
  tenantId: 't1',
  workspaceId: 'w1',
  createdAt: new Date(SIMDI - saatOnce * SAAT),
  updatedAt: new Date(SIMDI - saatOnce * SAAT),
  ...ekstra,
});

test('eşikten YENİ kayıtlara dokunulmuyor (çalışan iş kapatılmamalı)', async () => {
  /* ⚠️ En pahalı iş 120 sağlayıcı çağrısı yapıyor ve uzayabiliyor. Eşiği dar
     tutmak çalışan işi "takılmış" sayar; worker bitirince kayıt geri dönmez. */
  const db = sahteDb([kayit('yeni', 1), kayit('sinirda', VARSAYILAN_ESIK_SAAT - 0.1)]);
  const s = await takiliIsleriCoz({ now: SIMDI, uygula: true, db });
  assert.equal(s.bulunan, 0, 'eşikten yeni kayıt takılı sayıldı.');
  assert.deepEqual(db.yazimlar, [], 'çalışan iş kapatıldı.');
});

test('eşikten ESKİ PENDING kayıt bulunuyor ve kapatılıyor', async () => {
  const db = sahteDb([kayit('eski', 30)]);
  const s = await takiliIsleriCoz({ now: SIMDI, uygula: true, db });
  assert.equal(s.bulunan, 1);
  assert.equal(s.kapatilan, 1);
  assert.equal(db.yazimlar.length, 1);
  assert.equal(db.yazimlar[0].status, 'FAILED');
  assert.match(db.yazimlar[0].errorLog, /Tekrar deneyebilirsiniz/,
    'kullanıcıya ne yapacağını söylemeyen bir hata metni panelde çıkmaz iş görür.');
});

test('ACTIVE kayıtlar da kapsanıyor (yalnız PENDING değil)', async () => {
  /* Worker işi alıp ACTIVE yaptıktan sonra ölürse kayıt orada kalıyor;
     yalnız PENDING süzülürse bu sınıf sonsuza kadar takılı kalır. */
  const db = sahteDb([kayit('aktif', 30, { status: 'ACTIVE' })]);
  const s = await takiliIsleriCoz({ now: SIMDI, uygula: true, db });
  assert.equal(s.kapatilan, 1);
});

test('⚠️ VARSAYILAN KURU KOŞU: --uygula olmadan hiçbir şey yazılmıyor', async () => {
  const db = sahteDb([kayit('eski', 30)]);
  const s = await takiliIsleriCoz({ now: SIMDI, db });
  assert.equal(s.bulunan, 1, 'kuru koşuda da bulgu raporlanmalı.');
  assert.equal(s.kapatilan, 0);
  assert.deepEqual(db.yazimlar, [], 'kuru koşu yazma yaptı.');
});

test('⚠️⚠️ YARIŞ: bu sırada worker bitirdiyse kayıt FAILED yapılmıyor', async () => {
  /* Koşulsuz yazsaydık BİTMİŞ bir işi başarısız gösterip kullanıcıya yalan
     söylerdik. Koşullu güncelleme yarışı kaybedeni `count: 0` ile eliyor. */
  const db = sahteDb([kayit('a', 30), kayit('b', 40)], { yaris: new Set(['a']) });
  const s = await takiliIsleriCoz({ now: SIMDI, uygula: true, db });
  assert.equal(s.bulunan, 2);
  assert.equal(s.kapatilan, 1, 'yarışı kaybeden kayıt yine de kapatıldı.');
  assert.deepEqual(db.yazimlar.map((y) => y.id), ['b']);
});

test('tavan aşılmıyor (kaçak eşik binlerce kaydı birden kapatmasın)', async () => {
  const cok = Array.from({ length: 50 }, (_, i) => kayit(`k${i}`, 30));
  const db = sahteDb(cok);
  const s = await takiliIsleriCoz({ now: SIMDI, uygula: true, tavan: 10, db });
  assert.equal(s.bulunan, 10);
  assert.equal(db.yazimlar.length, 10);
});

test('tür dağılımı raporlanıyor (operatör neyin takıldığını görmeli)', async () => {
  const db = sahteDb([
    kayit('a', 30),
    kayit('b', 30, { jobType: 'ASSET_GEN' }),
    kayit('c', 30, { jobType: 'ASSET_GEN' }),
  ]);
  const s = await takiliIsleriCoz({ now: SIMDI, db });
  assert.deepEqual(s.tureGore, { CITATION_SCAN: 1, ASSET_GEN: 2 });
});

test('COMPLETED/FAILED/SKIPPED kayıtlara asla dokunulmuyor', async () => {
  /* ⚠️ SKIPPED bilerek ayrı bir durum (plan/kota kararı, hata değil). Buraya
     düşerse admin'in "hatalı job" listesi plan kararlarıyla dolar. */
  const db = sahteDb([
    kayit('t', 30, { status: 'COMPLETED' }),
    kayit('u', 30, { status: 'FAILED' }),
    kayit('v', 30, { status: 'SKIPPED' }),
  ]);
  const s = await takiliIsleriCoz({ now: SIMDI, uygula: true, db });
  assert.equal(s.bulunan, 0);
  assert.deepEqual(db.yazimlar, []);
});

test('eşik metni gerekçede geçiyor (operatör hangi eşikle kapandığını görsün)', () => {
  assert.match(cozumNotu(12), /12 saat/);
});
