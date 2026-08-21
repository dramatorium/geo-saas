/**
 * ARIZA ALTINDA IDEMPOTENCY — iddiayı KANITLAYAN testler.
 *
 * ⚠️⚠️ NEDEN VAR. Bu depoda idempotency garantileri gerçekten var: koşullu
 *    `updateMany` geçişleri, `Serializable` işlemler, veritabanı seviyesinde
 *    `@unique` idempotency anahtarları. Eksik olan garantiler değil KANITTI;
 *    hiçbiri arıza altında sınanmamıştı. Kullanıcının çıtası: "yalnız kod
 *    incelemesiyle değil, fault-injection testleriyle kanıtla".
 *
 * ⚠️ Her tur şu senaryoyu canlandırıyor: worker işi yaparken ÖLDÜ (deployment,
 *    OOM, kill), BullMQ `attempts` ile işi yeniden denedi, aynı iş baştan koştu.
 *    Sorulan tek soru: kota İKİ KEZ mi düştü, olay İKİ KEZ mi yazıldı.
 *
 * ⚠️⚠️ BU DOSYA `fakePrisma`NIN GERİ ALMASINA BAĞIMLI (08-21'de eklendi).
 *    Geri alma olmadan işlem ortasındaki arıza, gerçek Postgres'in geri alacağı
 *    yazımları kalıcı sayar ve ürün kodu DOĞRU olduğu hâlde "çift kayıt"
 *    raporlar; yani düzenek olmayan bir hatayı kanıtlar.
 */
import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import prisma from '../services/db/prisma.js';
import {
  consumeUsageReservation,
  getWorkspaceUsage,
  releaseUsageReservation,
  reserveUsage,
  USAGE_OPERATIONS,
} from '../services/billing/usageService.js';
import { arizaEnjektoru, herNoktadaPatlat, EnjekteArıza } from './helpers/ariza.js';

const WS = 'ws-ariza';

let enj;
beforeEach(() => {
  prisma.__reset();
  prisma.__seed('workspace', [{ id: WS, name: 'W', plan: 'PRO' }]);
  if (!enj) enj = arizaEnjektoru(prisma);
  enj.sifirla();
});

/** O rezervasyona ait kullanım olayları. */
async function olaylar(reservationId) {
  return prisma.usageEvent.findMany({ where: { reservationId } });
}

/* ═══════════ Düzeneğin kendisi ═══════════ */

test('⚠️ DÜZENEK SAĞLAMASI: geri alma olmasa bu testler yalan söylerdi', async () => {
  /* Bu iddia düzeneği sınıyor, ürünü değil. `$transaction` içinde yazıp sonra
     patlayan bir çağrı, geri alma sayesinde HİÇBİR iz bırakmamalı. Bu satır
     kırmızıya dönerse aşağıdaki bütün sonuçlar şüphelidir. */
  const oncekiSayi = (await prisma.usageEvent.findMany({})).length;
  await assert.rejects(
    prisma.$transaction(async (tx) => {
      await tx.usageEvent.create({
        data: { workspaceId: WS, reservationId: 'r-sahte', operation: 'x', periodKey: 'p', amount: 1, reason: 'test' },
      });
      throw new EnjekteArıza('sağlama');
    }),
    (e) => e.enjekte === true,
  );
  const sonrakiSayi = (await prisma.usageEvent.findMany({})).length;
  assert.equal(sonrakiSayi, oncekiSayi, 'işlem geri alınmadı: yarım yazım kalıcı oldu');
});

/* ═══════════ Kota tüketimi (para yolu) ═══════════ */

test('⚠️⚠️ HER veritabanı çağrısında ölse bile kota İKİ KEZ düşmüyor', async () => {
  let rezervasyonId = null;

  const sonuc = await herNoktadaPatlat({
    enj,
    hazirla: async () => {
      prisma.__reset();
      prisma.__seed('workspace', [{ id: WS, name: 'W', plan: 'PRO' }]);
      /* ⚠️ Rezervasyon arıza SAYACININ DIŞINDA kuruluyor: sınanan şey tüketim
         akışı, kurulum değil. Kurulum da sayılsaydı turların çoğu daha işin
         başında patlar ve asıl yol hiç sınanmazdı. */
      enj.patlat(null);
      const r = await reserveUsage({ workspaceId: WS, operation: USAGE_OPERATIONS.MANUAL_SCAN });
      assert.ok(r, 'rezervasyon kurulamadı');
      rezervasyonId = r.id;
      enj.sifirla();
    },
    calistir: async () => {
      await consumeUsageReservation(rezervasyonId, { tenantId: 't1' });
    },
    dogrula: async () => {
      const kayitlar = await olaylar(rezervasyonId);
      assert.equal(kayitlar.length, 1,
        `kullanım olayı ${kayitlar.length} kez yazıldı; müşteriye çift kota faturalanır`);
      const r = await prisma.usageReservation.findUnique({ where: { id: rezervasyonId } });
      assert.equal(r.status, 'CONSUMED', 'rezervasyon tüketilmiş durumda değil');
      const kullanim = await getWorkspaceUsage(WS);
      assert.equal(kullanim.manualScans.used, 1, 'kullanım sayacı 1 değil');
    },
  });

  /* Düzeneğin gerçekten iş yaptığını göster: en az bir tur GERÇEKTEN patlamış olmalı,
     yoksa test "hiçbir şey enjekte edilmedi" hâlinde de yeşil kalırdı. */
  assert.ok(sonuc.patlayan >= 1,
    `hiçbir turda arıza tetiklenmedi (${sonuc.turlar} tur); düzenek çalışmıyor`);
});

test('⚠️ tüketim ÇAĞRISI tekrar edilirse ikinci çağrı idempotent tekrar', async () => {
  const r = await reserveUsage({ workspaceId: WS, operation: USAGE_OPERATIONS.MANUAL_SCAN });
  const birinci = await consumeUsageReservation(r.id);
  const ikinci = await consumeUsageReservation(r.id);
  assert.equal(birinci.idempotentReplay, false);
  assert.equal(ikinci.idempotentReplay, true, 'ikinci tüketim yeni tüketim sayıldı');
  assert.equal((await olaylar(r.id)).length, 1, 'iki kullanım olayı yazıldı');
});

test('⚠️⚠️ EŞZAMANLI iki worker aynı rezervasyonu tüketirse tek olay yazılıyor', async () => {
  /* Gerçek senaryo: stalled iş yeniden atandı ve eski worker hâlâ yaşıyor.
     İkisi aynı anda tüketmeye kalkıyor. */
  const r = await reserveUsage({ workspaceId: WS, operation: USAGE_OPERATIONS.MANUAL_SCAN });
  const sonuclar = await Promise.all([
    consumeUsageReservation(r.id),
    consumeUsageReservation(r.id),
  ]);
  assert.equal((await olaylar(r.id)).length, 1,
    'eşzamanlı tüketim çift kullanım olayı üretti');
  const gercekTuketim = sonuclar.filter((s) => s.ok && !s.idempotentReplay).length;
  assert.equal(gercekTuketim, 1, `${gercekTuketim} çağrı "gerçek tüketim" saydı; koşullu geçiş delinmiş`);
});

/* ═══════════ Kota iadesi ═══════════ */

test('⚠️ HER çağrıda ölse bile kota İKİ KEZ geri verilmiyor', async () => {
  let rezervasyonId = null;
  const sonuc = await herNoktadaPatlat({
    enj,
    hazirla: async () => {
      prisma.__reset();
      prisma.__seed('workspace', [{ id: WS, name: 'W', plan: 'PRO' }]);
      enj.patlat(null);
      const r = await reserveUsage({ workspaceId: WS, operation: USAGE_OPERATIONS.MANUAL_SCAN });
      rezervasyonId = r.id;
      enj.sifirla();
    },
    calistir: async () => {
      await releaseUsageReservation(rezervasyonId, 'job-failed');
    },
    dogrula: async () => {
      const r = await prisma.usageReservation.findUnique({ where: { id: rezervasyonId } });
      assert.equal(r.status, 'RELEASED');
      assert.equal((await olaylar(rezervasyonId)).length, 0,
        'bırakılan rezervasyon kullanım olayı yazdı; kota yanlış düşer');
      /* Bırakma kotayı geri verdiği için kullanım 0 olmalı, iki kez geri verse de. */
      const kullanim = await getWorkspaceUsage(WS);
      assert.equal(kullanim.manualScans.used, 0, 'bırakma sonrası kullanım 0 değil');
    },
  });
  assert.ok(sonuc.patlayan >= 1, 'hiçbir turda arıza tetiklenmedi');
});

test('⚠️⚠️ TÜKETİLMİŞ rezervasyon bırakılınca kota geri VERİLMİYOR', async () => {
  /* Bu, "yanlış usage tüketimi"nin ters yönü: iş bitti, kota düştü, sonra
     `failed` dinleyicisi bırakma çağırdı. Kota geri verilirse müşteri
     ödemediği bir taramayı bedava alır. */
  const r = await reserveUsage({ workspaceId: WS, operation: USAGE_OPERATIONS.MANUAL_SCAN });
  await consumeUsageReservation(r.id);
  const birakma = await releaseUsageReservation(r.id, 'job-failed');
  assert.equal(birakma.alreadyConsumed, true, 'tüketilmiş rezervasyon bırakılabildi');
  assert.equal((await getWorkspaceUsage(WS)).manualScans.used, 1, 'tüketilmiş kota geri verildi');
});

test('⚠️ BIRAKILMIŞ rezervasyonun tüketimi SEBEBİYLE reddediliyor', async () => {
  /* ⚠️⚠️ BU PARAYI DEĞİL TEŞHİSİ KORUYOR, ve o yüzden burada. Mutasyon denemesi
     gösterdi: `RELEASED` erken dönüşü silinince koşullu geçiş yine tüketimi
     engelliyor (kota bozulmuyor), AMA `released` bayrağı kayboluyor.
     O bayrağı `citationScanner`, `onboarding` ve `comparison` işleyicilerinin
     ÜÇÜ DE okuyup atlama sebebini yazıyor; bayrak düşünce sebep "bilinmiyor"a
     dönüyor. Yani "dünkü işim neden çalışmadı" sorusu tam da bu satırla
     cevaplanıyor. */
  const r = await reserveUsage({ workspaceId: WS, operation: USAGE_OPERATIONS.MANUAL_SCAN });
  await releaseUsageReservation(r.id, 'job-failed');
  const sonuc = await consumeUsageReservation(r.id);
  assert.equal(sonuc.ok, false, 'bırakılmış rezervasyon tüketilebildi');
  assert.equal(sonuc.released, true,
    'sebep bildirilmiyor: işleyiciler atlama sebebini "bilinmiyor" yazar ve teşhis kaybolur');
  assert.equal((await olaylar(r.id)).length, 0);
});

/* ═══════════ Sıra bağımsızlığı ═══════════ */

test('⚠️ tüket→bırak ve bırak→tüket sıraları aynı sonucu veriyor', async () => {
  /* Yarış hâlinde hangi dinleyicinin önce koştuğu garanti değil. */
  const a = await reserveUsage({ workspaceId: WS, operation: USAGE_OPERATIONS.MANUAL_SCAN });
  await consumeUsageReservation(a.id);
  await releaseUsageReservation(a.id, 'job-failed');
  const tuketSonraBirak = (await getWorkspaceUsage(WS)).manualScans.used;

  prisma.__reset();
  prisma.__seed('workspace', [{ id: WS, name: 'W', plan: 'PRO' }]);
  const b = await reserveUsage({ workspaceId: WS, operation: USAGE_OPERATIONS.MANUAL_SCAN });
  await releaseUsageReservation(b.id, 'job-failed');
  await consumeUsageReservation(b.id);
  const birakSonraTuket = (await getWorkspaceUsage(WS)).manualScans.used;

  assert.equal(tuketSonraBirak, 1, 'tüketilmiş kota bırakma ile geri verildi');
  assert.equal(birakSonraTuket, 0, 'bırakılmış rezervasyon sonradan tüketilebildi');
});
