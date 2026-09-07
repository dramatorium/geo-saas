/**
 * TUTAR TUTARLILIĞI: EKRANDA GÖRÜNEN = KAYITTA YAZAN = KARTTAN ÇEKİLEN.
 *
 * ⚠️⚠️ NEDEN VAR (08-18, ölçüldü). SEO paketinin İLK AYINDA aynı işlem için
 *    ÜÇ FARKLI SAYI vardı:
 *      · kurulum sihirbazı özeti  ₺10.800  (9.000 + %20 KDV, üstüne eklenerek)
 *      · karttan çekilen          ₺9.000   (iyzico giriş planı = indirimliTRY)
 *      · panel ödeme geçmişi      ₺10.000  (Payment.amount = priceTRY)
 *
 *    İki ayrı hataydı:
 *      1) `Payment.amount` her yerde LİSTE fiyatıyla yazılıyordu, oysa abonelik
 *         GİRİŞ planından başlıyor. İlk üç dönem defter %10 şişikti ve müşteri
 *         panelde ödemediği bir tutarı görüyordu.
 *      2) Fiyatlar KDV DAHİL (kullanıcı kararı) ama sihirbaz üstüne %20 daha
 *         ekliyordu. Ekran ₺10.800 diyor, kart ₺9.000 görüyordu.
 *
 * ⚠️ TEK ÇEKİMDE `priceTRY` DOĞRU ve öyle kalmalı: orada giriş indirimi yok
 *    (o indirim aboneliğin ilk 3 ay kurgusuna bağlı) ve tutarı iyzico'ya biz
 *    gönderiyoruz. Abonelik düzeltmesini oraya taşıyan biri olmayan bir
 *    indirimi uygulamış olur; bu dosya onu da kilitliyor.
 */

import { afterEach, beforeEach, mock, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import prisma from '../services/db/prisma.js';
import env from '../config/env.js';
import { getBillingPackage, getOneTimePackage } from '../config/plans.js';
import { cekilenTutar, createCheckout, createOneTimeCheckout } from '../services/payments/paymentService.js';

const WS = 'ws-tutar';
const USER = 'u-tutar';
const SEO = getBillingPackage('yapay-zeka-danismanlik');

const PROFIL = {
  contactName: 'Ad Soyad', gsmNumber: '+905551112233', identityNumber: '11111111111',
  address: 'Adres Mahallesi 1', city: 'İstanbul', country: 'Türkiye', zipCode: '34000',
};

beforeEach(() => {
  prisma.__reset();
  prisma.__seed('workspace', [{
    id: WS, name: 'W', plan: 'FREE', planPaidUntil: null, planSource: 'MANUAL', planPackageId: null,
  }]);
  prisma.__seed('user', [{ id: USER, email: 'a@b.com', workspaceId: WS }]);
  mock.method(globalThis, 'fetch', async () => ({
    ok: true, status: 200,
    json: async () => ({ status: 'success', token: 'tok-t', checkoutFormContent: '<x>' }),
  }));
});
afterEach(() => mock.restoreAll());

/* ─────────────── ön koşul ─────────────── */

test('ON KOSUL: SEO paketinde liste ve indirimli fiyat GERCEKTEN farkli', () => {
  /* Bu düşerse aşağıdaki testlerin ölçecek bir şeyi kalmaz. */
  assert.ok(Number(SEO.indirimliTRY) < Number(SEO.priceTRY), 'paket indirimsiz, test anlamsiz');
});

/* ─────────────── çekilen tutar ─────────────── */

test('⚠️⚠️ CEKILEN TUTAR: GIRIS planinda INDIRIMLI', () => {
  const giris = env[SEO.iyzicoGirisPlanRefEnv] || null;
  if (!giris) {
    /* Ortamda referans yoksa fonksiyon liste dönüyor; bu bilinçli yedek. */
    assert.equal(cekilenTutar(SEO, 'her-ne-ise'), SEO.priceTRY);
    return;
  }
  assert.equal(cekilenTutar(SEO, giris), SEO.indirimliTRY);
});

test('CEKILEN TUTAR: LISTE planinda liste fiyati', () => {
  assert.equal(cekilenTutar(SEO, 'baska-bir-plan-referansi'), SEO.priceTRY);
});

test('CEKILEN TUTAR: referans YOKSA liste (bilinmeyende AZ gosterme)', () => {
  /* Bilinmeyen bir durumda indirimli yazmak, tahsil edilenden az göstermek
     olurdu. */
  assert.equal(cekilenTutar(SEO, null), SEO.priceTRY);
});

test('CEKILEN TUTAR: indirimsiz pakette her zaman liste', () => {
  const tek = getOneTimePackage('yapay-zeka-danismanlik-tek-aylik');
  assert.equal(cekilenTutar(tek, 'her-ne-ise'), tek.priceTRY);
});

/* ─────────────── kayda yazılan tutar ─────────────── */

test('⚠️⚠️ ABONELIK KAYDI: LISTE fiyati DEGIL, cekilen tutar yaziliyor', async () => {
  /* Ölçülen hata. Bu düşerse müşteri panelin ödeme geçmişinde ÖDEMEDİĞİ bir
     tutarı görür ve defter ilk üç dönem şişik kalır. */
  const giris = env[SEO.iyzicoGirisPlanRefEnv];
  if (!giris) return; // referanssız ortamda akış zaten 503 veriyor

  await createCheckout({ workspaceId: WS, userId: USER, packageId: 'yapay-zeka-danismanlik', billingProfile: PROFIL });

  const kayit = await prisma.payment.findUnique({ where: { providerRef: 'tok-t' } });
  assert.equal(Number(kayit.amount), Number(SEO.indirimliTRY), 'kayda liste fiyati yazilmis');
  assert.notEqual(Number(kayit.amount), Number(SEO.priceTRY));
});

test('⚠️ TEK CEKIM KAYDI: liste fiyati DOGRU (indirim yok)', async () => {
  /* Abonelik düzeltmesini buraya taşıyan biri olmayan bir indirimi uygular. */
  const tek = getOneTimePackage('yapay-zeka-danismanlik-tek-aylik');
  await createOneTimeCheckout({
    workspaceId: WS, userId: USER, packageId: tek.id, billingProfile: PROFIL,
  });

  const kayit = await prisma.payment.findUnique({ where: { providerRef: 'tok-t' } });
  assert.equal(Number(kayit.amount), Number(tek.priceTRY));
});

/* ─────────────── KDV: dahil ─────────────── */

const ADMIN = readFileSync(new URL('../panel/07-admin.js', import.meta.url), 'utf8');

test('⚠️⚠️ KDV USTUNE EKLENMIYOR: toplam = odenecek tutarin KENDISI', () => {
  /* Ekranda görünen toplam ile karttan çekilen tutar birebir uymalı; ayrışırsa
     müşteri ödeme ekranında bir sayı görüp ekstresinde başkasını bulur. */
  assert.ok(
    !/sumTotal\.textContent\s*=\s*fmt\(odenecek\s*\+\s*kdv\)/.test(ADMIN),
    'toplam hala KDV EKLEYEREK hesaplaniyor (fiyatlar KDV dahil)',
  );
  assert.match(ADMIN, /sumTotal\.textContent\s*=\s*fmt\(odenecek\)/, 'toplam odenecek tutara esit degil');
});

test('⚠️ KDV ICERIDEN AYRISTIRILIYOR (odenecek * 0.2 DEGIL)', () => {
  assert.ok(
    !/const kdv\s*=\s*Math\.round\(odenecek\s*\*\s*0\.2\)/.test(ADMIN),
    'KDV hala tutarin USTUNE ekleniyor',
  );
  assert.match(ADMIN, /const kdv\s*=\s*Math\.round\(odenecek\s*-\s*odenecek\s*\/\s*1\.2\)/);
});

test('KDV HESABI dogru: 9.000 KDV dahil ise icindeki KDV 1.500', () => {
  /* Formülün kendisi: matrah 9.000/1,2 = 7.500, KDV = 1.500. Üstüne ekleseydik
     1.800 çıkardı ve toplam 10.800 olurdu. */
  const odenecek = 9000;
  assert.equal(Math.round(odenecek - odenecek / 1.2), 1500);
  assert.notEqual(Math.round(odenecek - odenecek / 1.2), Math.round(odenecek * 0.2));
});

test('⚠️ ETIKETLER "dahil" diyor, "+ KDV" ve "KDV haric" KALMADI', () => {
  /* Sayı doğru olsa bile etiket "+ KDV" derse müşteri üstüne %20 bineceğini
     sanar; ölçülen uyuşmazlığın yarısı etiketlerdeydi. */
  assert.ok(!/\/ay \+ KDV/.test(ADMIN), 'paket kartinda hala "/ay + KDV" yaziyor');
  assert.ok(!/\(KDV hariç\)/.test(ADMIN), 'ozet notunda hala "(KDV hariç)" yaziyor');
  assert.match(ADMIN, /KDV dahil/, 'hicbir yerde "KDV dahil" yazmiyor');

  const HERO = readFileSync(new URL('../panel/05-genel-bakis.js', import.meta.url), 'utf8');
  assert.match(HERO, /KDV %20 \(dahil\)/, 'ozet satiri "dahil" demiyor');
});

/* ─────────────── makbuz ─────────────── */

test('⚠️ MAKBUZ once KAYITTAKI tutari okuyor', () => {
  /* Kayıt artık çekilen tutarı taşıdığı için en doğru kaynak o. Katalogdan
     türetme yedek; sırası değişirse makbuz yine liste fiyatı bildirebilir ve
     Ads'e olduğundan yüksek gelir gider. */
  const KTRL = readFileSync(new URL('../controllers/billingController.js', import.meta.url), 'utf8');
  const at = KTRL.indexOf('function makbuzHazirla');
  assert.notEqual(at, -1, 'makbuzHazirla bulunamadi');
  const govde = KTRL.slice(at, at + 1200);
  assert.match(govde, /\[kayitli, indirimli, liste\]/, 'makbuz kayittaki tutari ONCE okumuyor');
});
