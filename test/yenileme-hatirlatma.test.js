/**
 * TEK ÇEKİM YENİLEME HATIRLATMASI.
 *
 * ⚠️⚠️ NEDEN VAR (08-20). Banka kartı yinelenen çekim için saklanamıyor, yani
 *    o müşteride otomatik yenileme YOK. Akışın kalanı sağlamdı (ödeme süre
 *    yazıyor, `planExpiry` süresi dolanı FREE'ye çekiyor, süre birikimli) ama
 *    ARADA HİÇBİR ŞEY YOKTU: müşteri 30 gün sonra bir sabah panelin
 *    kısıtlandığını görüyor ve sebebini kendisi çıkarıyordu.
 */

import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import prisma from '../services/db/prisma.js';
import {
  yenilemeHatirlatmalariniGonder, kalanGunSayisi, siradakiEsik, ESIKLER,
} from '../services/billing/yenilemeHatirlatma.js';

const GUN = 24 * 60 * 60 * 1000;
const SIMDI = new Date('2026-09-01T10:00:00Z');

function kur({ planSource = 'ONE_TIME', kalanGun = 3, hatirlatma = undefined, kullanici = true } = {}) {
  const paidUntil = new Date(SIMDI.getTime() + kalanGun * GUN);
  prisma.__seed('workspace', [{
    id: 'w1', name: 'X', plan: 'PRO',
    planSource, planPaidUntil: paidUntil, planPackageId: 'yapay-zeka-danismanlik',
    ...(hatirlatma === undefined ? {} : { planHatirlatma: hatirlatma }),
  }]);
  if (kullanici) prisma.__seed('user', [{ id: 'u1', email: 'a@b.c', workspaceId: 'w1' }]);
  return paidUntil;
}

function toplayici() {
  const kutu = [];
  return { kutu, gonder: async (m) => { kutu.push(m); } };
}

beforeEach(() => prisma.__reset());

/* ─────────────── saf yardımcılar ─────────────── */

test('⚠️ kalan gün YUKARI yuvarlanıyor (6 saat kalana "0 gün" denmiyor)', () => {
  /* Aşağı yuvarlansaydı son gün "süren doldu" mesajı giderdi; oysa müşterinin
     hâlâ erişimi var ve o mesaj yanlış olurdu. */
  assert.equal(kalanGunSayisi(new Date(SIMDI.getTime() + 6 * 60 * 60 * 1000), SIMDI), 1);
  assert.equal(kalanGunSayisi(new Date(SIMDI.getTime() + 3 * GUN), SIMDI), 3);
  assert.equal(kalanGunSayisi(new Date(SIMDI.getTime() - GUN), SIMDI), 0);
});

test('⚠️⚠️ ATLANAN TUR: en KÜÇÜK UYGUN eşik seçiliyor', () => {
  /* Nöbet bir gün atlarsa (worker kapalı, kilit başkasında) kalan 7'den 2'ye
     düşmüş olabilir. Uygun eşikler {7, 3}; 7'yi seçmek merdivende bir basamak
     ilerlemek olurdu ve ertesi gün 3 tekrar tetiklenirdi. En küçük UYGUN eşik
     (3) seçiliyor ve ondan büyük olanlar da gönderilmiş sayılıyor.
     ⚠️ 1 UYGUN DEĞİL: eşik "kalan <= e" kuralına bakıyor, 2 > 1.
     ⚠️ E-postadaki sayı eşik değil GERÇEK kalan gün; eşik yalnız ne zaman
        gönderileceğini ve neyin işaretleneceğini belirliyor. */
  assert.equal(siradakiEsik(2, []), 3);
  assert.equal(siradakiEsik(7, []), 7);
  assert.equal(siradakiEsik(3, [7]), 3);
  assert.equal(siradakiEsik(0, [7, 3, 1]), 0);
  assert.equal(siradakiEsik(9, []), null, '9 gün kala hatırlatma erken');
  assert.equal(siradakiEsik(1, [7, 3, 1, 0]), null, 'hepsi gönderilmiş');
});

/* ─────────────── akış ─────────────── */

test('⚠️⚠️ TEK ÇEKİM müşterisine hatırlatma GİDİYOR', async () => {
  kur({ kalanGun: 3 });
  const t = toplayici();
  const r = await yenilemeHatirlatmalariniGonder({ simdi: SIMDI, gonder: t.gonder });
  assert.equal(r.gonderilen, 1);
  assert.equal(t.kutu.length, 1);
  assert.equal(t.kutu[0].to, 'a@b.c');
  assert.match(t.kutu[0].subject, /3 gün kaldı/);
  assert.match(t.kutu[0].text, /otomatik\s+yenileme yok/i);
});

test('⚠️⚠️ ABONELİK ve ELLE ATANMIŞ plana HİÇ gönderilmiyor', async () => {
  /* Abonelikte yenilemeyi ve bildirimi iyzico yapıyor; ikinci bir hatırlatma
     müşteriyi "ödeme alınacak mı, almadı mı" ikilemine sokardı. */
  for (const kaynak of ['SUBSCRIPTION', 'MANUAL']) {
    prisma.__reset();
    kur({ planSource: kaynak, kalanGun: 3 });
    const t = toplayici();
    const r = await yenilemeHatirlatmalariniGonder({ simdi: SIMDI, gonder: t.gonder });
    assert.equal(r.gonderilen, 0, `${kaynak} planına hatırlatma gitti`);
    assert.equal(t.kutu.length, 0);
  }
});

test('⚠️⚠️ AYNI EŞİK İKİ KEZ GÖNDERİLMİYOR (nöbet her gün koşuyor)', async () => {
  const paidUntil = kur({ kalanGun: 3 });
  const t = toplayici();
  await yenilemeHatirlatmalariniGonder({ simdi: SIMDI, gonder: t.gonder });
  const ikinci = await yenilemeHatirlatmalariniGonder({ simdi: SIMDI, gonder: t.gonder });
  assert.equal(ikinci.gonderilen, 0, 'aynı gün ikinci kez gönderildi');
  assert.equal(t.kutu.length, 1);

  const ws = await prisma.workspace.findUnique({ where: { id: 'w1' } });
  assert.equal(ws.planHatirlatma.until, paidUntil.toISOString(), 'hangi tarih için gönderildiği yazılmamış');
  assert.ok(ws.planHatirlatma.asamalar.includes(3));
  /* ⚠️ 7 de işaretlenmiş olmalı: atlanmış eşik bir sonraki tur yakalanırsa
     sıra bozulur ve müşteri "7 gün kaldı" mesajını 2 gün kala alır. */
  assert.ok(ws.planHatirlatma.asamalar.includes(7), 'atlanan eşik işaretlenmemiş');
});

test('⚠️⚠️ MÜŞTERİ YENİLEYİNCE SAYAÇ SIFIRLANIYOR', async () => {
  /* Yalnız eşik listesi saklansaydı yenileyen müşteri bir daha hiç hatırlatma
     almazdı. `until` de saklandığı için tarih değişince liste geçersizleşiyor. */
  kur({ kalanGun: 3 });
  const t = toplayici();
  await yenilemeHatirlatmalariniGonder({ simdi: SIMDI, gonder: t.gonder });

  const yeniBitis = new Date(SIMDI.getTime() + 33 * GUN);
  await prisma.workspace.update({ where: { id: 'w1' }, data: { planPaidUntil: yeniBitis } });

  const sonra = new Date(yeniBitis.getTime() - 3 * GUN);
  const r = await yenilemeHatirlatmalariniGonder({ simdi: sonra, gonder: t.gonder });
  assert.equal(r.gonderilen, 1, 'yenileyen müşteri bir daha hatırlatma almıyor');
});

test('⚠️ SÜRE DOLDUĞUNDA cümle DEĞİŞİYOR ve ne kaybedildiği yazılıyor', async () => {
  kur({ kalanGun: -1 });
  const t = toplayici();
  await yenilemeHatirlatmalariniGonder({ simdi: SIMDI, gonder: t.gonder });
  assert.equal(t.kutu.length, 1);
  assert.match(t.kutu[0].subject, /süresi doldu/i);
  assert.match(t.kutu[0].text, /ücretsiz kademeye düştü/i);
  assert.match(t.kutu[0].text, /Otomatik tarama, rakip takibi/);
});

test('⚠️ ÇOK ESKİ süresi dolmuş plan her gün e-posta ÜRETMİYOR', async () => {
  /* Alt sınır olmasaydı aylar önce düşmüş bir plan her gün "süren doldu"
     e-postası gönderirdi. */
  kur({ kalanGun: -40 });
  const t = toplayici();
  const r = await yenilemeHatirlatmalariniGonder({ simdi: SIMDI, gonder: t.gonder });
  assert.equal(r.gonderilen, 0);
});

test('⚠️ gönderim patlarsa İŞARETLENMİYOR (sonraki tur tekrar denesin)', async () => {
  kur({ kalanGun: 3 });
  const r = await yenilemeHatirlatmalariniGonder({
    simdi: SIMDI, gonder: async () => { throw new Error('smtp yok'); },
  });
  assert.equal(r.gonderilen, 0);
  const ws = await prisma.workspace.findUnique({ where: { id: 'w1' } });
  assert.ok(!ws.planHatirlatma, 'başarısız gönderim işaretlenmiş: müşteri bir daha hiç hatırlatma almaz');
});

test('⚠️ workspace`in TÜM kullanıcılarına gidiyor (ödeyeni bilmiyoruz)', async () => {
  kur({ kalanGun: 1 });
  prisma.__seed('user', [{ id: 'u2', email: 'b@b.c', workspaceId: 'w1' }]);
  const t = toplayici();
  await yenilemeHatirlatmalariniGonder({ simdi: SIMDI, gonder: t.gonder });
  assert.deepEqual(t.kutu.map((m) => m.to).sort(), ['a@b.c', 'b@b.c']);
});

test('eşikler makul aralıkta (14 gün erken, yalnız son gün geç)', () => {
  assert.deepEqual(ESIKLER, [7, 3, 1, 0]);
});
