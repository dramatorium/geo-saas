/**
 * ÜÇ TURDUR TETİKLENEMEYEN ŞÜPHE, ÖNCEKİ TURDA TETİKLENDİ: tüketim adımı patlarsa
 * üretim BEDAVA sayılıyor mu? Sayılıyordu. BU TUR ONU KAPATIYOR.
 *
 * Zincir: `boostUretimKapisi` rezerve eder → üretim çalışır (LLM parası yanar) →
 * `boostKotasiniTuket` (`consumeUsageReservation`) kotayı düşer. Tüketim İŞTEN
 * SONRA yapılıyor ve `boostKotasiniTuket` ASLA FIRLATMIYOR (bilerek: `attempts:5`
 * ile aynı LLM'i beş kez yakmamak için).
 *
 * ÖLÇÜM (önceki tur, bu dosya): tetiklenebiliyordu ve GERÇEKTEN bedava üretim
 * çıkıyordu.
 *   - Gerçekçi tetikleyici: `consumeUsageReservation` `serializable()` içinde
 *     koşuyor ve YALNIZ P2034 (serialization conflict) için 3 kez deniyor;
 *     üçüncüde fırlatıyor. Worker `asset-generation-queue`yu concurrency 5 ile
 *     tüketiyor, yani aynı workspace'in iki tenant'ı aynı anda tüketirse
 *     Serializable izolasyonda P2034 beklenen bir sonuçtur.
 *   - Sonuç: rezervasyon RESERVED kalıyor, 6 saatlik `sweepStaleReservations`
 *     onu RELEASED'e çekiyor, o üretim aylık kotadan HİÇ düşmüyordu. ÜST SINIR
 *     DA YOKTU: 5 ardışık olay = 5 bedava üretim.
 *   - Maliyet: her olay = 1 BoostRun (ölçülmüş 1-2 LLM çağrısı + ~9 sayfa
 *     çekimi) ve aylık kotadan 0 düşüş.
 *
 * ⚠️⚠️ DAVRANIŞ DEĞİŞTİ, YÖN DEĞİŞMEDİ. Tüketim patladığında rezervasyona damga
 *    atılıyor (`UsageReservation.consumeFailedAt`), süpürme damgalı satırı
 *    RELEASED yerine CONSUMED'a çekiyor (`settlePendingConsumptions`) ve bu
 *    tarama `reserveUsage`ın İÇİNDE, SAYIMDAN ÖNCE koşuyor. Yani:
 *      · müşteri ürününü ALIYOR (üretim geri alınmıyor, hiçbir şey fırlatılmıyor),
 *      · muhasebe KAYBOLMUYOR (bir üretim = bir birim),
 *      · kapatılamayan borç 72 saat sonra müşteri lehine bırakılıyor (valf).
 *    Aşağıdaki "ESKİ KODDA" notları eski davranışın tam sayısını taşıyor;
 *    değişen iddiaları oradan okuyabilirsin.
 */

import { after, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import prisma from '../services/db/prisma.js';
import { processAssetGeneration } from '../services/queue/processors/assetGenerationProcessor.js';
import { boostKotasiniBirak, boostKotasiniTuket, boostUretimKapisi } from '../services/boost/boostQuota.js';
import {
  USAGE_OPERATIONS,
  __settleGeriCekilmeSifirla,
  getWorkspaceUsage,
  settlePendingConsumptions,
  sweepStaleReservations,
} from '../services/billing/usageService.js';
import { cacheConnection, connection } from '../services/queue/connection.js';

const WS = 'ws-tuketim';
const TENANT = 'tnt-tuketim';
const AY = new Date().toISOString().slice(0, 7);
const SAAT = 60 * 60 * 1000;
const gecirLock = async (_tenantId, fn) => fn();
const sahteLlmsTxt = async (tenant) => ({ markdown: `# ${tenant.name}`, content: null });

beforeEach(() => {
  prisma.__reset();
  /* Geri çekilme SÜREÇ-İÇİ bir Map: aynı dosyadaki bir test onu kurarsa sonraki
     testler borç taramasını hiç koşturmaz ve sebebi görünmez. */
  __settleGeriCekilmeSifirla();
  prisma.__seed('workspace', [{ id: WS, name: 'Tüketim WS', plan: 'PRO' }]);
  prisma.__seed('tenant', [{
    id: TENANT,
    name: 'Tüketim İşletme',
    url: 'https://tuketim.test',
    workspaceId: WS,
    industryKeywords: ['geo'],
    trackedQueries: ['geo ajansı'],
    isActive: true,
  }]);
});

after(() => {
  connection.disconnect();
  cacheConnection.disconnect();
});

/** Prisma'nın serialization-conflict hatası (P2034); üç denemede de aynı. */
function p2034() {
  const err = new Error('Transaction failed due to a write conflict');
  err.code = 'P2034';
  return err;
}

/**
 * Bir asset-gen koşusunda YALNIZ TÜKETİM işlemini çakıştırır (uçtan uca yol).
 *
 * ⚠️ Ayrım sırayla yapılıyor, `isolationLevel` ile DEĞİL: `recordGeneratedBoost`
 *    da `{isolationLevel:'Serializable'}` kullanıyor (runService.js) ve onu
 *    düşürmek ölçülecek şeyi (üretim BİTTİ ama kota düşmedi) yok ederdi.
 *    Koşu başına Serializable sırası: 1 rezervasyon · 2 BoostRun yazımı ·
 *    3-5 tüketim (serializable() P2034'te 3 kez deniyor).
 * ⚠️ Bekleyen borç VARKEN kullanma: borç taraması da Serializable açıyor ve
 *    sıra kayıyor (o senaryo için `tuketimYazimiCakissin`).
 */
function tuketimiCakistir() {
  const gercek = prisma.$transaction;
  let sira = 0;
  prisma.$transaction = async (fn, opts) => {
    if (opts?.isolationLevel !== 'Serializable') return gercek(fn, opts);
    sira += 1;
    if (sira >= 3) throw p2034();
    return gercek(fn, opts);
  };
  return () => { prisma.$transaction = gercek; };
}

/**
 * YALNIZ "CONSUMED yazımı"nı çakıştırır, sırayla değil içerikle.
 * Rezervasyon açma, BoostRun yazımı ve borç kapatma yolları serbest kalır; yani
 * "koşu i'nin tüketimi patladı, i+1'in başındaki tarama sağlıklı" senaryosu
 * kurulabilir (üretimdeki P2034 geçici bir çakışmadır, kalıcı arıza değil).
 * ⚠️ Fırlatma YAZMADAN ÖNCE oluyor: sahte istemcide rollback yok, yarım yazım
 *    bırakırsak gerçek Postgres'te olmayan bir durumu ölçmüş oluruz.
 */
function tuketimYazimiCakissin() {
  const tablo = prisma.usageReservation;
  const gercek = tablo.updateMany.bind(tablo);
  tablo.updateMany = async (args) => {
    if (args?.data?.status === 'CONSUMED') throw p2034();
    return gercek(args);
  };
  return () => { tablo.updateMany = gercek; };
}

/** Rezerve et → (üretim yapıldı say) → tüketimi patlat. Gerçek çağrı zinciri. */
async function tuketimiPatlayanKosu() {
  const kapi = await boostUretimKapisi(TENANT, { source: 'CONTENT_CHANGE' });
  assert.equal(kapi.izinli, true, 'kota kapanmışsa senaryo kurulmuyor');
  const geriAl = tuketimYazimiCakissin();
  try {
    // Üretim BİTTİ varsayımı: bu satır işlemcideki `boostKotasiniTuket` çağrısının
    // ta kendisi (yutan sarmalayıcı dâhil).
    const sonuc = await boostKotasiniTuket(kapi.rezervasyon, TENANT);
    assert.equal(sonuc.ok, false, 'tüketim patlamalıydı');
  } finally {
    geriAl();
  }
  return kapi.rezervasyon;
}

/* ─────────────── 1. UÇTAN UCA: ÜRETİM TAMAM, TÜKETİM PATLADI ─────────────── */

test('P2034 fırtınasında üretim tamamlanır; kayıp artık DAMGALI (sessiz değil)', async () => {
  const geriAl = tuketimiCakistir();
  let sonuc;
  try {
    sonuc = await processAssetGeneration(
      { data: { tenantId: TENANT, source: 'CONTENT_CHANGE' } },
      { tenantLock: gecirLock, llmsTxtFn: sahteLlmsTxt },
    );
  } finally {
    geriAl();
  }

  // 1) Ürün ORTAYA ÇIKTI: müşteri karşılığını aldı, LLM parası yandı.
  assert.ok(sonuc.boostRunId, 'üretim tamamlanmalı (tüketim hatası üretimi geri almaz)');
  assert.equal(await prisma.boostRun.count(), 1);

  // 2) Kullanım kaydı o AN yazılmadı, ama borç görünür.
  assert.equal(await prisma.usageEvent.count(), 0);
  const rezervasyonlar = await prisma.usageReservation.findMany({ where: { workspaceId: WS } });
  assert.equal(rezervasyonlar.length, 1);
  assert.equal(rezervasyonlar[0].status, 'RESERVED');
  assert.ok(
    rezervasyonlar[0].consumeFailedAt,
    'ESKİ KODDA BU DAMGA YOKTU: kayıp sessizdi, süpürme onu bırakır ve iz kalmazdı',
  );
  assert.match(String(rezervasyonlar[0].consumeFailReason || ''), /P2034/, 'hata kodu yutulmamalı');

  // 3) Açık rezervasyon süpürülene kadar kotayı tutuyor (davranış aynı).
  const pencerede = await getWorkspaceUsage(WS);
  assert.equal(pencerede.boostRuns.used, 0);
  assert.equal(pencerede.boostRuns.reserved, 1);
  assert.equal(pencerede.boostRuns.remaining, 29);
});

test('6 saatlik süpürme borcu BIRAKMIYOR, KAPATIYOR (bedava üretim kapandı)', async () => {
  const geriAl = tuketimiCakistir();
  try {
    await processAssetGeneration(
      { data: { tenantId: TENANT, source: 'CONTENT_CHANGE' } },
      { tenantLock: gecirLock, llmsTxtFn: sahteLlmsTxt },
    );
  } finally {
    geriAl();
  }

  const birakilan = await sweepStaleReservations({ now: Date.now() + 7 * SAAT });
  assert.equal(birakilan, 0, 'ESKİ KODDA 1 İDİ (damgalı borç RELEASED yazılıyordu)');

  const rez = await prisma.usageReservation.findMany({ where: { workspaceId: WS } });
  assert.equal(rez[0].status, 'CONSUMED', 'ESKİ KODDA "RELEASED" İDİ');
  assert.equal(await prisma.usageEvent.count(), 1, 'ESKİ KODDA 0 İDİ');

  const sonra = await getWorkspaceUsage(WS);
  assert.equal(sonra.boostRuns.used, 1, 'ESKİ KODDA 0 İDİ');
  assert.equal(sonra.boostRuns.reserved, 0);
  assert.equal(
    sonra.boostRuns.remaining, 29,
    'ESKİ ÖLÇÜM: üretim yapıldı ama kotadan 0 düşüldü (remaining 30). Artık 1 üretim = 1 birim.',
  );
});

/* ─────────────── 2. ÜST SINIR: ARDIŞIK HATA KOTAYI AŞINDIRMIYOR ─────────────── */

test('5 ardışık tüketim hatası artık 5 BEDAVA üretim DEĞİL (üst sınır geri geldi)', async () => {
  const KOSU = 5;
  for (let i = 0; i < KOSU; i += 1) {
    // eslint-disable-next-line no-await-in-loop
    await tuketimiPatlayanKosu();
  }

  /* Koşu i+1'in rezervasyonu, koşu i'nin borcunu SAYIMDAN ÖNCE kapatıyor; son
     koşunun borcu ise açık kalıyor (henüz yeni bir rezervasyon gelmedi). */
  const ara = await getWorkspaceUsage(WS);
  assert.equal(ara.boostRuns.used, KOSU - 1, 'her yeni rezervasyon bir önceki borcu kapatmalı');
  assert.equal(ara.boostRuns.reserved, 1, 'yalnız son koşunun borcu açık');

  // Haftalık backstop son borcu da kapatıyor.
  await sweepStaleReservations({ now: Date.now() + 7 * SAAT });
  const usage = await getWorkspaceUsage(WS);
  assert.equal(usage.boostRuns.used, KOSU, 'ESKİ KODDA 0 İDİ (5 üretimin hiçbiri düşmüyordu)');
  assert.equal(
    usage.boostRuns.remaining, 30 - KOSU,
    'ESKİ ÖLÇÜM: remaining 30 kalıyordu, yani üst sınır yoktu',
  );
  assert.equal(await prisma.usageEvent.count(), KOSU);
});

test('kredi bittiğinde kapı KAPANIYOR: borç sayılmadan yeni üretim açılamaz', async () => {
  /* ⚠️⚠️ SINIR 2026-10-02'DE KOVADAN KREDİYE TAŞINDI. Eskiden `boostRuns: 30`
     kovası doluyordu; şimdi kapıyı kredi tutuyor. Ölçülen DELİK AYNI ve hâlâ
     kapalı: tüketimi patlayan koşular süpürmeyle RELEASED yazılırsa iz
     bırakmadan siliniyor ve ay boyunca sınırsız üretim açılabiliyordu.
     ⚠️ Kredi TAM İKİ KOŞULUK bırakılıyor (2 × 3 = 6): aşağıdaki iki patlayan
        koşu krediyi bitiriyor ve üçüncüsü reddedilmeli. Bol kredi verilseydi
        bu test deliği hiç yoklamadan yeşil kalırdı. */
  await prisma.workspace.update({ where: { id: WS }, data: { krediBakiyesi: 6 } });
  // 28/30 kullanılmış bir ay: sayaç dolgusu (kova artık kapı değil, döküm için).
  for (let i = 0; i < 28; i += 1) {
    // eslint-disable-next-line no-await-in-loop
    await prisma.usageEvent.create({
      data: {
        workspaceId: WS, operation: USAGE_OPERATIONS.BOOST_RUN, periodKey: AY,
        amount: 1, reason: 'kullanıldı', reservationId: `dolgu-${i}`,
      },
    });
  }

  await tuketimiPatlayanKosu(); // 29. üretim, tüketimi patladı
  await tuketimiPatlayanKosu(); // 30. üretim, tüketimi patladı

  /* ⚠️ SÜPÜRMEYİ ÇALIŞTIRMAK ŞART: eski kodda delik tam BURADA açılıyordu. Açık
     RESERVED satır kotayı tutuyor (o yüzden süpürmeden ÖNCE eski kod da kapıyı
     kapatırdı); 6 saatlik süpürme onları RELEASED yazınca iki üretim iz
     bırakmadan siliniyor ve ay boyunca bu sınırsız tekrarlanabiliyordu. */
  await sweepStaleReservations({ now: Date.now() + 7 * SAAT });

  const ucuncu = await boostUretimKapisi(TENANT, { source: 'CONTENT_CHANGE' });
  assert.equal(
    ucuncu.izinli, false,
    'ESKİ KODDA İZİN VERİLİRDİ: süpürme patlayan tüketimleri bırakıyor, kota hiç dolmuyordu',
  );
  /* ⚠️ 2026-10-02: kapı artık krediden; sebep cümlesi "kredi yetmiyor" diyor
     ve `atlamaKodu` onu yine KOTA koduyla kaydediyor. */
  assert.match(ucuncu.sebep, /kredi|kota/i);
  assert.equal((await getWorkspaceUsage(WS)).boostRuns.used, 30, 'iki borç da faturalandı');
});

/* ─────────────── 3. BORCUN KENDİSİ: KAPATMA, BIRAKMAMA, VALF ─────────────── */

test('damgalı borç iş SONRADAN patlasa bile BIRAKILMIYOR (üretim teslim edilmiş)', async () => {
  const rezervasyon = await tuketimiPatlayanKosu();
  /* Gerçekçi sıra: tüketim patladı (damga), sonra işin kalanı fırlattı ve worker
     `releaseJobReservation` çağırdı. Bırakılırsa teslim edilmiş üretim bedavaya
     dönerdi. */
  const sonuc = await boostKotasiniBirak(rezervasyon, 'asset-gen-failed:sonraki adım patladı');
  assert.equal(sonuc.settlePending, true, 'bırakma reddedilmeliydi');

  const rez = await prisma.usageReservation.findUnique({ where: { id: rezervasyon.id } });
  assert.equal(rez.status, 'RESERVED', 'ESKİ KODDA "RELEASED" olurdu');

  const ozet = await settlePendingConsumptions({ workspaceId: WS });
  assert.equal(ozet.settled, 1);
  assert.equal((await prisma.usageReservation.findUnique({ where: { id: rezervasyon.id } })).status, 'CONSUMED');
});

test('borç kapatma İDEMPOTENT: ikinci tarama ikinci kullanım kaydı yazmıyor', async () => {
  await tuketimiPatlayanKosu();
  const ilk = await settlePendingConsumptions({ workspaceId: WS });
  const ikinci = await settlePendingConsumptions({ workspaceId: WS });
  assert.equal(ilk.settled, 1);
  assert.equal(ikinci.pending, 0, 'kapatılmış borç ikinci turda listelenmemeli');
  assert.equal(await prisma.usageEvent.count(), 1, 'çift faturalandırma olmamalı');
});

test('VALF: 72 saat kapatılamayan borç müşteri lehine bırakılıyor', async () => {
  const rezervasyon = await tuketimiPatlayanKosu();
  // Damga eskisin (kalıcı arıza senaryosu).
  await prisma.usageReservation.update({
    where: { id: rezervasyon.id },
    data: { consumeFailedAt: new Date(Date.now() - 80 * SAAT) },
  });

  const geriAl = tuketimYazimiCakissin(); // kapatma hâlâ patlıyor
  let ozet;
  try {
    ozet = await settlePendingConsumptions({ workspaceId: WS });
  } finally {
    geriAl();
  }
  assert.equal(ozet.settled, 0);
  assert.equal(ozet.giveUp, 1, 'valf açılmalıydı');

  const rez = await prisma.usageReservation.findUnique({ where: { id: rezervasyon.id } });
  assert.equal(rez.status, 'RELEASED');
  assert.equal(rez.releaseReason, 'settle-giveup');
  const usage = await getWorkspaceUsage(WS);
  assert.equal(usage.boostRuns.remaining, 30, 'vazgeçilen borç müşteriden alınmaz');
});

test('valf DOLMADAN bırakmıyor: taze borç bir sonraki tura kalıyor', async () => {
  const rezervasyon = await tuketimiPatlayanKosu();
  const geriAl = tuketimYazimiCakissin();
  let ozet;
  try {
    ozet = await settlePendingConsumptions({ workspaceId: WS });
  } finally {
    geriAl();
  }
  assert.equal(ozet.settled, 0);
  assert.equal(ozet.giveUp, 0);
  assert.equal((await prisma.usageReservation.findUnique({ where: { id: rezervasyon.id } })).status, 'RESERVED');
});

test('damga İLK hatada yazılır, sonraki denemeler saati TAZELEMEZ (valf dolabilsin)', async () => {
  const rezervasyon = await tuketimiPatlayanKosu();
  const ilkDamga = (await prisma.usageReservation.findUnique({ where: { id: rezervasyon.id } })).consumeFailedAt;
  assert.ok(ilkDamga);

  const geriAl = tuketimYazimiCakissin();
  try {
    await boostKotasiniTuket(rezervasyon, TENANT); // ikinci deneme, yine patlıyor
  } finally {
    geriAl();
  }
  const sonraki = (await prisma.usageReservation.findUnique({ where: { id: rezervasyon.id } })).consumeFailedAt;
  assert.equal(
    new Date(sonraki).getTime(), new Date(ilkDamga).getTime(),
    'damga her denemede tazelenirse 72 saatlik valf hiç dolmaz, borç süresiz asılı kalır',
  );
});

/* Rezervasyon kaydı SİLİNMİŞSE (elle temizlik, retention) tüketim "missing"
   döner; bu da sessizce bedava üretim demek. Yönü kilitliyoruz: satır yoksa
   damgalanacak bir şey de yok, fırlatma da yok. */
test('rezervasyon kaydı yoksa tüketim sessizce başarısız (fırlatmıyor)', async () => {
  const kapi = await boostUretimKapisi(TENANT, { source: 'CONTENT_CHANGE' });
  assert.equal(kapi.izinli, true);
  await prisma.usageReservation.delete({ where: { id: kapi.rezervasyon.id } });

  const sonuc = await boostKotasiniTuket(kapi.rezervasyon, TENANT);
  assert.equal(sonuc.ok, false);
  assert.equal(sonuc.missing, true);
  assert.equal(await prisma.usageEvent.count(), 0);
});

/* Karşı ölçüm: tüketim NORMAL koşulda gerçekten yazıyor ve damga ATILMIYOR.
   Yukarıdaki testler "kota hiç işlemiyor" ya da "her koşu borçlu" diye yanlış
   okunmasın. */
test('kontrol: tüketim çalıştığında kota normal düşüyor, damga yok', async () => {
  const sonuc = await processAssetGeneration(
    { data: { tenantId: TENANT, source: 'CONTENT_CHANGE' } },
    { tenantLock: gecirLock, llmsTxtFn: sahteLlmsTxt },
  );
  assert.ok(sonuc.boostRunId);
  const usage = await getWorkspaceUsage(WS);
  assert.equal(usage.boostRuns.used, 1);
  assert.equal(usage.boostRuns.remaining, 29);
  const rez = await prisma.usageReservation.findMany({ where: { workspaceId: WS } });
  assert.equal(rez[0].status, 'CONSUMED');
  assert.equal(rez[0].consumeFailedAt, null, 'sağlıklı yolda borç damgası olmamalı');
});

/* ─────── 4. SIRA: BORÇ KAPATMA → SIZMIŞI BIRAKMA → SAYIM → REZERVASYON ───────
   ⚠️⚠️ 08-15 DENETİM BULGUSU: "sıra doğru ama DAVRANIŞSAL bir sıra testi yok,
      sıra bozulursa hiçbir test kırmızı vermez". Aşağıdaki iki test o boşluğu
      kapatıyor; biri sonucu (sıra bozulunca müşteri yanlış yere 402 yer), biri
      işlem sırasının kendisini ölçüyor. */

/**
 * Rezervasyon yolundaki DB işlemlerini SIRAYLA kaydeder.
 * ⚠️ Sahte istemcide `$transaction` fake'in KENDİSİNİ tx olarak veriyor, yani
 *    işlemin İÇİNDEKİ çağrılar da bu sarmalayıcılardan geçiyor (gerçek Prisma'da
 *    tx ayrı bir istemci olurdu; ölçtüğümüz şey sıra, o fark burada önemsiz).
 */
function islemGunlugu() {
  const rez = prisma.usageReservation;
  const olay = prisma.usageEvent;
  const gunluk = [];
  const gercek = {
    findMany: rez.findMany.bind(rez),
    updateMany: rez.updateMany.bind(rez),
    count: rez.count.bind(rez),
    create: rez.create.bind(rez),
    olayCount: olay.count.bind(olay),
  };
  rez.findMany = async (args) => {
    if (args?.where?.consumeFailedAt) gunluk.push('borc-listesi');
    return gercek.findMany(args);
  };
  rez.updateMany = async (args) => {
    if (args?.data?.status === 'CONSUMED') gunluk.push('borc-kapatma');
    if (args?.data?.releaseReason === 'stale-sweep') gunluk.push('sizmis-birakma');
    return gercek.updateMany(args);
  };
  rez.count = async (args) => { gunluk.push('sayim'); return gercek.count(args); };
  olay.count = async (args) => { gunluk.push('sayim'); return gercek.olayCount(args); };
  rez.create = async (args) => { gunluk.push('yeni-rezervasyon'); return gercek.create(args); };
  return {
    gunluk,
    geriAl() {
      rez.findMany = gercek.findMany;
      rez.updateMany = gercek.updateMany;
      rez.count = gercek.count;
      rez.create = gercek.create;
      olay.count = gercek.olayCount;
    },
  };
}

test('SIRA (davranış): sızmış rezervasyon AYNI istekte bırakılıyor, kota o istekte açılıyor', async () => {
  // 29/30 gerçekten kullanılmış + son slotu SIZMIŞ (damgasız, 8 saatlik) bir satır tutuyor.
  for (let i = 0; i < 29; i += 1) {
    // eslint-disable-next-line no-await-in-loop
    await prisma.usageEvent.create({
      data: {
        workspaceId: WS, operation: USAGE_OPERATIONS.BOOST_RUN, periodKey: AY,
        amount: 1, reason: 'kullanıldı', reservationId: `dolgu-${i}`,
      },
    });
  }
  prisma.__seed('usageReservation', [{
    id: 'sizmis-son-slot', workspaceId: WS, operation: USAGE_OPERATIONS.BOOST_RUN,
    periodKey: AY, amount: 1, reason: 'worker job kaybetti', status: 'RESERVED',
    createdAt: new Date(Date.now() - 8 * SAAT),
  }]);

  const kapi = await boostUretimKapisi(TENANT, { source: 'CONTENT_CHANGE' });
  assert.equal(
    kapi.izinli, true,
    'süpürme SAYIMDAN SONRA koşarsa (ya da `await` düşerse) sızmış satır kotayı doldurur ve müşteri HAK ETTİĞİ üretim için 402 yer',
  );
  assert.equal(
    (await prisma.usageReservation.findUnique({ where: { id: 'sizmis-son-slot' } })).status,
    'RELEASED',
  );
});

test('SIRA (işlem günlüğü): borç kapatma → bırakma → sayım → rezervasyon', async () => {
  /* Damgalı borç: üretim yapıldı, tüketim yazılamadı. Bu satır AYNI çağrıda
     kapanmalı ki bir sonraki adım onu `UsageEvent` olarak saysın. */
  prisma.__seed('usageReservation', [{
    id: 'borc-1', workspaceId: WS, tenantId: TENANT, operation: USAGE_OPERATIONS.BOOST_RUN,
    periodKey: AY, amount: 1, reason: 'boost', status: 'RESERVED',
    createdAt: new Date(Date.now() - 1 * SAAT),
    consumeFailedAt: new Date(Date.now() - 30 * 60 * 1000),
    consumeFailReason: 'P2034: write conflict',
  }]);

  const izleyici = islemGunlugu();
  try {
    const kapi = await boostUretimKapisi(TENANT, { source: 'CONTENT_CHANGE' });
    assert.equal(kapi.izinli, true);
  } finally {
    izleyici.geriAl();
  }

  const ilk = (ad) => izleyici.gunluk.indexOf(ad);
  assert.ok(ilk('borc-listesi') >= 0, 'borç taraması rezervasyon yolunda HİÇ koşmadı');
  assert.ok(
    ilk('borc-kapatma') > ilk('borc-listesi') && ilk('borc-kapatma') >= 0,
    `borç kapatılmadı, günlük: ${izleyici.gunluk.join(' > ')}`,
  );
  assert.ok(
    ilk('sizmis-birakma') > ilk('borc-kapatma'),
    'ÖNCE KAPAT SONRA BIRAK: ters sıra, damgalı borcu RELEASED yazma sınıfını (bedava üretim) geri açar',
  );
  assert.ok(
    ilk('sayim') > ilk('sizmis-birakma'),
    'süpürme SAYIMDAN ÖNCE bitmeli; sonra koşarsa kapatılmamış borç kotadan düşmez',
  );
  assert.ok(
    ilk('yeni-rezervasyon') > ilk('sayim'),
    'yeni rezervasyon sayımdan SONRA yazılmalı (kendi kendini sayardı)',
  );

  // Sonuç: borç `UsageEvent`e döndü, yeni rezervasyon da açıldı.
  assert.equal((await prisma.usageReservation.findUnique({ where: { id: 'borc-1' } })).status, 'CONSUMED');
  assert.equal(await prisma.usageEvent.count(), 1);
});

/* ─────────── 5. SICAK YOL GERİ ÇEKİLMESİ (yük valfi, doğruluk kapısı DEĞİL) ───────────
   ⚠️ Ölçülen amplifikasyon: bozuk durumda rezervasyon başına 25 borç × 3 deneme
      = 75 Serializable işlem, üstelik borçların sebebi ZATEN çakışma. */

/** Kaç kez CONSUMED yazımı denendi (borç kapatma girişimi sayacı). */
function kapatmaDenemeSayaci() {
  const tablo = prisma.usageReservation;
  const gercek = tablo.updateMany.bind(tablo);
  const sayac = { deneme: 0 };
  tablo.updateMany = async (args) => {
    if (args?.data?.status === 'CONSUMED') {
      sayac.deneme += 1;
      throw p2034(); // kalıcı arıza: kapatma ilerlemiyor
    }
    return gercek(args);
  };
  sayac.geriAl = () => { tablo.updateMany = gercek; };
  return sayac;
}

function borcuEk(id = 'borc-kalici') {
  prisma.__seed('usageReservation', [{
    id, workspaceId: WS, tenantId: TENANT, operation: USAGE_OPERATIONS.BOOST_RUN,
    periodKey: AY, amount: 1, reason: 'boost', status: 'RESERVED',
    createdAt: new Date(Date.now() - 1 * SAAT),
    consumeFailedAt: new Date(Date.now() - 30 * 60 * 1000),
    consumeFailReason: 'P2034: write conflict',
  }]);
}

test('GERİ ÇEKİLME: kapatılamayan borç sıcak yolu arka arkaya yakmıyor', async () => {
  borcuEk();
  const sayac = kapatmaDenemeSayaci();
  try {
    const simdi = Date.now();
    await sweepStaleReservations({ workspaceId: WS, now: simdi });
    const ilkTur = sayac.deneme;
    assert.ok(ilkTur >= 1, 'ilk turda kapatma denenmeliydi');

    await sweepStaleReservations({ workspaceId: WS, now: simdi + 1000 });
    assert.equal(
      sayac.deneme, ilkTur,
      'ESKİ KODDA HER İSTEK YENİDEN DENİYORDU: DB sıkışıkken sistem kendi üstüne yük biniyordu',
    );

    // Pencere dolunca yeniden deniyor (borç asılı kalmasın).
    await sweepStaleReservations({ workspaceId: WS, now: simdi + 61 * 1000 });
    assert.ok(sayac.deneme > ilkTur, 'geri çekilme kalıcı olmamalı');
  } finally {
    sayac.geriAl();
  }
});

test('GERİ ÇEKİLME kotayı BOZMUYOR: borç RESERVED kalıyor, üretim bedavaya dönmüyor', async () => {
  borcuEk();
  const sayac = kapatmaDenemeSayaci();
  try {
    const simdi = Date.now();
    await sweepStaleReservations({ workspaceId: WS, now: simdi });
    await sweepStaleReservations({ workspaceId: WS, now: simdi + 1000 }); // atlanan tur
  } finally {
    sayac.geriAl();
  }

  const rez = await prisma.usageReservation.findUnique({ where: { id: 'borc-kalici' } });
  assert.equal(rez.status, 'RESERVED', 'damgalı borç geri çekilmede BIRAKILMAMALI');
  const usage = await getWorkspaceUsage(WS);
  assert.equal(usage.boostRuns.reserved, 1);
  assert.equal(usage.boostRuns.remaining, 29, 'kota tutuluyor: erteleme bedava üretim açmıyor');
});

test('GERİ ÇEKİLME haftalık backstop\'u ASLA atlamıyor (workspaceId yok)', async () => {
  borcuEk();
  const sayac = kapatmaDenemeSayaci();
  try {
    const simdi = Date.now();
    await sweepStaleReservations({ workspaceId: WS, now: simdi }); // geri çekilmeyi kurar
    const sicakTur = sayac.deneme;
    await sweepStaleReservations({ now: simdi + 1000 }); // GLOBAL tur
    assert.ok(
      sayac.deneme > sicakTur,
      'global backstop atlanırsa kalıcı arızada borç sonsuza dek asılı kalır',
    );
  } finally {
    sayac.geriAl();
  }
});

test('İLERLEME VARSA geri çekilme YOK (sağlıklı yol yavaşlamıyor)', async () => {
  await tuketimiPatlayanKosu(); // bir borç var, kapatma çalışıyor
  const simdi = Date.now();
  await sweepStaleReservations({ workspaceId: WS, now: simdi });
  assert.equal(await prisma.usageEvent.count(), 1, 'borç kapanmalıydı');

  // İkinci borç: geri çekilme kurulmadıysa bu da AYNI turda kapanır.
  await tuketimiPatlayanKosu();
  await sweepStaleReservations({ workspaceId: WS, now: simdi + 1000 });
  assert.equal(await prisma.usageEvent.count(), 2, 'ilerleme varken tarama atlanmamalı');
});

/* Süpürmenin ESKİ görevi duruyor: damgasız sızmış (orphan) rezervasyon hâlâ
   bırakılıyor. Damgalı/damgasız ayrımı burada kilitli. */
test('damgasız sızmış rezervasyon hâlâ BIRAKILIYOR (eski davranış korundu)', async () => {
  prisma.__seed('usageReservation', [{
    id: 'sizmis', workspaceId: WS, operation: USAGE_OPERATIONS.BOOST_RUN, periodKey: AY,
    amount: 1, reason: 'worker job kaybetti', status: 'RESERVED',
    createdAt: new Date(Date.now() - 8 * SAAT),
  }]);
  const birakilan = await sweepStaleReservations({ now: Date.now() });
  assert.equal(birakilan, 1);
  assert.equal((await prisma.usageReservation.findUnique({ where: { id: 'sizmis' } })).status, 'RELEASED');
});
