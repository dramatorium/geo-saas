/**
 * TEKRAR BEKLEMESİ: uçurum kalktı, sınır kondu.
 *
 * ⚠️⚠️ İKİ AYRI ARIZA, TEK YERDE. Bağımsız denetim `withRetry`nin tavanının
 *    TERS TEPTİĞİNİ buldu: sağlayıcı tavandan uzun bekleme isterse HİÇ tekrar
 *    edilmiyor, yani
 *      "20 sn bekle" -> bekleyip 3 çağrı,
 *      "21 sn bekle" -> beklemeden 1 çağrı.
 *    Bir saniyelik fark ölçüm çabasını üçte bire indiriyordu ve TERS yönde.
 *    Tavanı yükseltmenin bedeli de ÖLÇÜLDÜ (tahmin edilmedi): `motorTara` bir
 *    koşu kalıcı olarak düşünce motorun TAMAMINI bırakıyor, yani döngü sonraki
 *    sorgulara hiç geçmiyor ve en kötü hâl motor başına 2 x tavan ile sınırlı.
 *    İlk yazımda buraya ayrı bir bekleme bütçesi eklenmişti; ölçüm onun hiç
 *    devreye girmediğini gösterdi ve ikinci mekanizma kaldırıldı.
 *
 * ⚠️ Bu dosya İKİSİNİ BİRDEN ölçüyor: bekleniyor mu, ve ne kadarla sınırlı.
 *    Uyku enjekte edilmiş, yani test gerçek zamanda beklemiyor.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runBrandScan } from '../services/citation/engines/index.js';

const MARKA = { name: 'Okami', domain: 'okamihub.com', aliases: ['Okami'] };
const SORGULAR = ['soru 1', 'soru 2', 'soru 3', 'soru 4', 'soru 5'];

/** Her çağrıda `Retry-After` ile 429 dönen motor. */
function inatci429(saniye) {
  const durum = { cagri: 0 };
  const motor = {
    id: 'sahte', label: 'Sahte', provider: 'sahte',
    isAvailable: () => true,
    runQuery: async () => {
      durum.cagri += 1;
      const err = new Error('rate limited');
      err.status = 429;
      err.response = { status: 429, headers: { 'retry-after': String(saniye) } };
      throw err;
    },
  };
  return { motor, durum };
}

/** Uykuyu sayan sahte; gerçek zamanda beklemiyor. */
function uykuOlcer() {
  const kayit = { toplamMs: 0, adet: 0 };
  return { kayit, uyku: async (ms) => { kayit.toplamMs += ms; kayit.adet += 1; } };
}

const FREN_KAPALI = { frenliMi: async () => false, hataKaydet: async () => {}, basariKaydet: async () => {} };

async function tara(saniye) {
  const { motor, durum } = inatci429(saniye);
  const { kayit, uyku } = uykuOlcer();
  await runBrandScan({
    brand: MARKA, queries: SORGULAR, runsPerQuery: 3,
    engines: [motor], fren: FREN_KAPALI, uyku,
  });
  return { cagri: durum.cagri, beklemeMs: kayit.toplamMs };
}

test('⚠️⚠️ UÇURUM YOK: 21 saniyelik bekleme isteği taramayı 20 saniyelikten daha az denetmiyor', async () => {
  const yirmi = await tara(20);
  const yirmiBir = await tara(21);
  assert.ok(yirmiBir.cagri >= yirmi.cagri,
    `21 sn isteğinde ${yirmiBir.cagri} çağrı, 20 sn isteğinde ${yirmi.cagri}: `
    + 'sağlayıcı biraz daha sabır isteyince daha ÇABUK pes ediliyor');
  assert.ok(yirmiBir.beklemeMs > 0,
    'tavanın hemen üstündeki bir bekleme isteği tamamen yok sayılıyor');
});

test('⚠️⚠️ SINIR VAR: tek motor bekleyerek dakikalarca kilitlenemiyor', async () => {
  /* 45 saniyelik istek: iki tekrar arası iki uyku, toplam 90 sn. Motor sonra
     komple bırakılıyor, yani bu değer koşu sayısıyla ÇARPILMIYOR. */
  const { beklemeMs } = await tara(45);
  assert.ok(beklemeMs <= 2 * 60_000,
    `motor ${Math.round(beklemeMs / 1000)} saniye bekledi: en kötü hâl 2 x tavanı aşıyor`);
  assert.ok(beklemeMs > 0, 'ön koşul: hiç beklenmiyorsa bu test bir şey ölçmüyor');
});

test('⚠️⚠️ SINIRIN KAYNAĞI: motor ilk kalıcı hatada TAMAMEN bırakılıyor', async () => {
  /* Bu, tavanı yükseltmeyi güvenli kılan şeyin ta kendisi ve ölçülerek
     doğrulandı: 5 sorgu x 3 tekrar = 15 koşu tanımlı olmasına rağmen sağlayıcı
     inatla 429 verdiğinde YALNIZ 3 çağrı yapılıyor (tek koşunun üç denemesi),
     sonra motor düşüyor ve kapsam dürüstçe eksik yazılıyor. Bu iddia kırılırsa
     tavanın maliyeti 5 katına çıkar, o yüzden burada kilitli. */
  const { cagri } = await tara(45);
  assert.equal(cagri, 3,
    `${cagri} çağrı yapıldı: motor ilk kalıcı hatadan sonra da sorgulara devam ediyor, `
    + 'bekleme maliyeti koşu sayısıyla çarpılır');
});

test('⚠️ tavanı AŞAN bekleme isteği hâlâ kısa kesiliyor (dakikalar beklenmiyor)', async () => {
  /* Tavan kaldırılmadı, taşındı: sağlayıcı gerçekten uzun bir ceza
     bildirirse beklemek yerine ölçemediğimizi dürüstçe yazıyoruz. */
  const { cagri, beklemeMs } = await tara(90);
  assert.equal(beklemeMs, 0, '90 saniyelik bir ceza için beklenmemeli');
  assert.equal(cagri, 1, 'tavanı aşan istekte tekrar edilmemeli');
});

test('⚠️ sağlayıcı bekleme İSTEMİYORSA üstel geri çekilme korunuyor', async () => {
  const { motor } = inatci429(0);
  const bosMotor = { ...motor, runQuery: async () => { const e = new Error('5xx'); e.status = 503; throw e; } };
  const { kayit, uyku } = uykuOlcer();
  await runBrandScan({
    brand: MARKA, queries: ['tek soru'], runsPerQuery: 1,
    engines: [bosMotor], fren: FREN_KAPALI, uyku,
  });
  assert.deepEqual(kayit.adet, 2, 'iki tekrar arası iki uyku olmalı');
  assert.equal(kayit.toplamMs, 3_000 + 6_000, 'üstel geri çekilme değişmemeli');
});
