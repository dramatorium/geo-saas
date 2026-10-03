/* ═══════════ KREDİ AZALDI UYARISI ═══════════
 *
 * ⚠️⚠️ "OTOMATİK ÇEKİM" BUGÜN YAPILAMIYOR VE TESTLER BUNU GİZLEMİYOR.
 *    İzin ayarı var (`krediOtomatikAlim`) ama çekimi yapacak şey yok: bu kod
 *    tabanında SAKLI KART YOK (`cardUserKey`/`cardToken` hiçbir yerde geçmiyor).
 *    İzinli dal bugün de uyarı gönderiyor, yalnız CÜMLESİ farklı; "çekildi"
 *    demiyor. Kart saklama eklenince kapılar (tavan, dönem izi) zaten yerinde.
 *
 * ⚠️ Kredi bitince işler sessizce duruyordu: müşteri sebebini ancak panele
 *    girip bakarsa anlıyordu. Bu süitin konusu o sessizliğin kapandığı.
 */
import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import prisma from '../services/db/prisma.js';
import { krediUyarilariniGonder, uyariEsigi } from '../services/billing/krediUyarisi.js';
import { getPlanLimits, getPaketLimitleri } from '../config/plans.js';
import { krediFiyati } from '../config/krediler.js';

const WS = 'ws-uyari';

beforeEach(() => {
  prisma.__reset();
  prisma.__seed('user', [{ id: 'u1', email: 'musteri@ornek.test', workspaceId: WS, role: 'CLIENT' }]);
});

/** Gönderilen postaları toplayan sahte gönderici. */
function toplayici() {
  const kutu = [];
  return { kutu, gonder: async (m) => { kutu.push(m); return { delivered: true }; } };
}

/* ───────── eşik ───────── */

test('⚠️⚠️ EŞİK ORANSAL, SABİT DEĞİL (15 kredi ile 5.500 kredi aynı eşiği paylaşamaz)', () => {
  const ucretsiz = uyariEsigi(getPlanLimits('FREE').aylikKredi);
  const ajans = uyariEsigi(getPlanLimits('AGENCY').aylikKredi);
  assert.ok(ajans > ucretsiz,
    `ajans eşiği (${ajans}) ücretsizden (${ucretsiz}) büyük olmalı: sabit eşik birinde çok erken, ötekinde çok geç ateşler`);
});

test('⚠️ EŞİK EN AZ BİR ÖLÇÜM FİYATI (oran küçük pakette çok erken ateşlemesin)', () => {
  const olcum = krediFiyati('MANUAL_SCAN');
  assert.ok(uyariEsigi(15) >= olcum, 'küçük pakette eşik bir ölçümün altına düşmüş');
  assert.ok(uyariEsigi(1) >= olcum, 'taban uygulanmıyor');
});

/* ───────── gönderim ───────── */

test('⚠️⚠️ KREDİSİ EŞİĞİN ALTINDAKİ hesap UYARILIYOR', async () => {
  prisma.__seed('workspace', [{ id: WS, name: 'W', plan: 'FREE', krediBakiyesi: 4 }]);
  const t = toplayici();
  const sonuc = await krediUyarilariniGonder({ gonder: t.gonder });
  assert.equal(sonuc.uyarilan, 1);
  assert.equal(t.kutu.length, 1);
  assert.equal(t.kutu[0].to, 'musteri@ornek.test');
  assert.match(t.kutu[0].text, /4 kredi/, 'bakiye yazılmıyor: müşteri ne kadar kaldığını göremiyor');
});

test('⚠️ KREDİSİ YETERLİ hesap UYARILMIYOR', async () => {
  prisma.__seed('workspace', [{ id: WS, name: 'W', plan: 'AGENCY', krediBakiyesi: 5000 }]);
  const t = toplayici();
  const sonuc = await krediUyarilariniGonder({ gonder: t.gonder });
  assert.equal(sonuc.uyarilan, 0);
  assert.equal(t.kutu.length, 0, 'kredisi bol hesaba uyarı gitti');
});

test('⚠️⚠️ AYNI DÖNEMDE İKİNCİ UYARI YOK (nöbet her gün koşuyor)', async () => {
  prisma.__seed('workspace', [{ id: WS, name: 'W', plan: 'FREE', krediBakiyesi: 2 }]);
  prisma.__seed('krediHareketi', [{
    id: 'h1', workspaceId: WS, tur: 'PAKET_YENILEME', miktar: 15, sonrakiBakiye: 15,
    aciklama: 'ücretsiz kademe [omur-boyu]', createdAt: new Date(Date.now() - 86_400_000),
  }]);
  const t = toplayici();
  await krediUyarilariniGonder({ gonder: t.gonder });
  await krediUyarilariniGonder({ gonder: t.gonder });
  assert.equal(t.kutu.length, 1, 'ikinci tur da e-posta gönderdi: müşteri her gün aynı uyarıyı alır');
});

test('⚠️ YENİ KREDİ YÜKLENİNCE uyarı HAKKI TAZELENİYOR', async () => {
  prisma.__seed('workspace', [{ id: WS, name: 'W', plan: 'FREE', krediBakiyesi: 2 }]);
  prisma.__seed('krediHareketi', [{
    id: 'h1', workspaceId: WS, tur: 'PAKET_YENILEME', miktar: 15, sonrakiBakiye: 15,
    aciklama: 'eski dönem', createdAt: new Date(Date.now() - 2 * 86_400_000),
  }]);
  const t = toplayici();
  await krediUyarilariniGonder({ gonder: t.gonder });
  /* Yeni dönem: kredi yüklendi, sonra yine tükendi. */
  await prisma.krediHareketi.create({
    data: {
      id: 'h2', workspaceId: WS, tur: 'PAKET_YENILEME', miktar: 15, sonrakiBakiye: 17,
      aciklama: 'yeni dönem', createdAt: new Date(),
    },
  });
  await krediUyarilariniGonder({ gonder: t.gonder });
  assert.equal(t.kutu.length, 2, 'yeni dönemde uyarı tazelenmedi: müşteri bir daha hiç uyarılmaz');
});

test('⚠️ E-POSTASI OLMAYAN workspace atlanıyor (sessiz hata değil)', async () => {
  prisma.__seed('workspace', [{ id: 'ws-bos', name: 'Boş', plan: 'FREE', krediBakiyesi: 1 }]);
  const t = toplayici();
  const sonuc = await krediUyarilariniGonder({ gonder: t.gonder });
  assert.equal(sonuc.uyarilan, 0);
  assert.ok(sonuc.atlanan >= 1);
});

/* ───────── dürüstlük ───────── */

test('⚠️⚠️ İZİN AÇIKKEN "ÇEKİLDİ" DENMİYOR (saklı kart yok)', async () => {
  prisma.__seed('workspace', [{
    id: WS, name: 'W', plan: 'FREE', krediBakiyesi: 3,
    krediOtomatikAlim: true, krediOtomatikPaketId: 'kredi-100',
  }]);
  const t = toplayici();
  await krediUyarilariniGonder({ gonder: t.gonder });
  const metin = t.kutu[0].text;
  assert.ok(!/çekildi|tahsil edildi|ödeme alındı/i.test(metin),
    'izin açık diye "çekildi" deniyor: hiçbir çekim yapılmadı, bu müşteriye yalan olur');
  assert.match(metin, /çekim yapılmadı/,
    'izin açıkken durumun ne olduğu söylenmiyor: müşteri kredinin geldiğini sanır');
});

test('⚠️ POSTA ek kredi paketlerini ve PANEL YOLUNU söylüyor', async () => {
  prisma.__seed('workspace', [{ id: WS, name: 'W', plan: 'FREE', krediBakiyesi: 0 }]);
  const t = toplayici();
  await krediUyarilariniGonder({ gonder: t.gonder });
  const metin = t.kutu[0].text;
  assert.match(metin, /kredi:/i, 'ek kredi paketleri yazılmıyor');
  assert.match(metin, /\/billing/, 'panel yolu yok: müşteri nereye gideceğini bilmiyor');
});

test('⚠️ BAKİYE SIFIRKEN cümle "bitti" diyor, "azaldı" değil', async () => {
  prisma.__seed('workspace', [{ id: WS, name: 'W', plan: 'FREE', krediBakiyesi: 0 }]);
  const t = toplayici();
  await krediUyarilariniGonder({ gonder: t.gonder });
  assert.match(t.kutu[0].subject, /bitti/i);
  assert.match(t.kutu[0].text, /açılmıyor/, 'işlerin durduğu söylenmiyor');
});

test('⚠️ UYARI İZİ BAKİYEYİ DEĞİŞTİRMİYOR (defter mutabakatı bozulmasın)', async () => {
  prisma.__seed('workspace', [{ id: WS, name: 'W', plan: 'FREE', krediBakiyesi: 3 }]);
  const t = toplayici();
  await krediUyarilariniGonder({ gonder: t.gonder });
  const ws = await prisma.workspace.findUnique({ where: { id: WS } });
  assert.equal(ws.krediBakiyesi, 3, 'uyarı bakiyeye dokundu');
  const iz = await prisma.krediHareketi.findFirst({ where: { workspaceId: WS, tur: 'ELLE' } });
  assert.equal(iz.miktar, 0, 'iz satırı sıfırdan farklı: defter toplamı bakiyeden ayrışır');
});

test('⚠️ paket övergüsü olan hesapta eşik PAKETTEN hesaplanıyor', async () => {
  /* Kademe 1.100 kredi veriyor, giriş paketi 150'ye kısıyor: eşik kademeden
     hesaplansaydı 150 kredili müşteri sürekli uyarı alırdı. */
  const paket = getPaketLimitleri('PRO', 'baslangic-paketi').aylikKredi;
  const kademe = getPlanLimits('PRO').aylikKredi;
  assert.ok(paket < kademe, 'ön koşul: paket kademeden kısıtlı olmalı');
  prisma.__seed('workspace', [{
    id: WS, name: 'W', plan: 'PRO', planPackageId: 'baslangic-paketi', krediBakiyesi: 60,
  }]);
  const t = toplayici();
  const sonuc = await krediUyarilariniGonder({ gonder: t.gonder });
  assert.equal(sonuc.uyarilan, 0,
    `60 kredi, paket hakkı ${paket}: eşik (${uyariEsigi(paket)}) üstünde olduğu için uyarı gitmemeli`);
});
