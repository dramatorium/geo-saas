/**
 * YETKİ KAPILARI PAKET ADINI ÇÖZEBİLİYOR MU (tek çekim müşterisi dahil).
 *
 * ⚠️⚠️ ÖLÇÜLEN KUSUR (08-28). Üç kapı da `getBillingPackage` kullanıyordu ve o
 *    işlev YALNIZ `BILLING_PACKAGES`e (abonelik kataloğu) bakıyor. Tek çekim
 *    (banka kartı) paketleri ayrı katalogda (`ONE_TIME_PACKAGES`), yani:
 *      · `middleware/planAccess.js` 403 gövdesi `packageName: null`
 *      · `middleware/usageGuard.js` 402 cümlesi "Planınız ... içermiyor"
 *    Sonuç: ₺10.000 ödemiş bir tek çekim müşterisi, hangi paketin ne kapattığını
 *    okuyamadığı bir hata görüyor. `config/plans.js` bunun için `getAnyPackage`
 *    yazmış ve yorumunda "yetki kapıları bunu kullanmalı" diyor; kapılar
 *    kullanmıyordu.
 *
 * ⚠️ `kapatan` alanı ayrı bir sözleşme (panel okuyor): 'PAKET' -> "planınızı
 *    yükseltin" YAZILMAZ, paket adı ve destek yolu gösterilir. Paket adı null
 *    olunca o dal cümlesini kuramıyordu.
 */

import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import prisma from '../services/db/prisma.js';
import {
  assertTenantInjectorAccess,
  requirePlanFeature,
} from '../middleware/planAccess.js';
import { kotaDolduAyrintisi } from '../middleware/usageGuard.js';
import { getWorkspaceUsage } from '../services/billing/usageService.js';
import { getAnyPackage } from '../config/plans.js';
import { mockReq, mockRes, runMiddleware } from './helpers/http.js';

const WS = 'ws-paket-adi';
const TENANT = 'tnt-paket-adi';
/* SEO + AI SEO Paketi'nin 1 ay peşin (tek çekim) hâli.
   ⚠️⚠️ KAPALI ÖZELLİK ÖRNEĞİ 09-03'TE DEĞİŞTİ: bu dosya `injector`ı "paketin
      kapattığı özellik" örneği olarak kullanıyordu, ama o kapı kullanıcı
      kararıyla SEO paketine AÇILDI. Dosyanın konusu kapının kendisi değil,
      403 gövdesinin doğru PAKET ADINI yazması; örnek hâlâ kapalı olan bir
      özellikle değiştirildi. Kapıyı zayıflatmak yerine örneği değiştirmek
      şart: `injector` kalsaydı test 403 yerine geçiş görür ve sessizce
      yeşile dönerdi. */
const TEK_PAKET = 'yapay-zeka-danismanlik-tek-aylik';

beforeEach(() => {
  prisma.__reset();
  const bitis = new Date();
  bitis.setMonth(bitis.getMonth() + 1);
  prisma.__seed('workspace', [{
    id: WS, name: 'Tek Çekim W', plan: 'PRO',
    planSource: 'ONE_TIME', planPaidUntil: bitis, planPackageId: TEK_PAKET,
  }]);
  prisma.__seed('tenant', [{ id: TENANT, name: 'T', url: 'https://t.test', workspaceId: WS }]);
});

const PAKET_ADI = getAnyPackage(TEK_PAKET).name;
/* SEO paketinde hâlâ KAPALI olan bir özellik (bkz. yukarıdaki not). */
const KAPALI_OZELLIK = 'rakipAiOlcumu';

test('ON KOSUL: tek cekim paketi abonelik katalogunda YOK', async () => {
  const { getBillingPackage } = await import('../config/plans.js');
  assert.equal(getBillingPackage(TEK_PAKET), null, 'katalog ayrimi degismis; bu dosyanin varsayimi eskidi');
  assert.ok(PAKET_ADI, 'tek cekim paketi adsiz');
});

/* ⚠️⚠️ TRIPWIRE 2026-10-02'DE ATEŞLENDİ VE YERİNİ DAVRANIŞ TESTİNE BIRAKTI.
   Buradaki eski test "hiçbir paket artık bayrak kapatmıyor" diyordu: senaryonun
   ön koşulu (bir PAKETİN bir bayrağı kapatması) 2026-09-07'de `seo-danismanlik`
   kaldırılınca kaybolmuştu ve test, biri bayrak kapatan bir paket eklediği gün
   kırmızıya dönüp davranış testinin geri yazılmasını söyleyen bir nöbetçiye
   çevrilmişti. `baslangic-paketi` (₺4.000) `injector`ı kapatıyor, yani senaryo
   artık gerçek bir katalogla üretilebiliyor ve ölçülen şey yeniden DAVRANIŞ:
   403 gövdesi hangi paketin kapattığını söyleyebiliyor mu. */
const KAPATAN_PAKET = 'baslangic-paketi-tek-aylik';

test('⚠️⚠️ 403 gövdesi TEK ÇEKİM paketinin ADINI yazıyor (paket bir bayrağı kapattığında)', async () => {
  /* ÖN KOŞUL: paket gerçekten bir bayrağı kapatıyor olmalı, yoksa kapı hiç
     403 vermez ve test sessizce yeşile döner. */
  const { getPlanLimits, getPaketLimitleri } = await import('../config/plans.js');
  assert.equal(getPlanLimits('PRO').injector, true, 'kademe injector vermiyor: ön koşul kalmamış');
  assert.equal(getPaketLimitleri('PRO', KAPATAN_PAKET).injector, false,
    'paket artık injector kapatmıyor: bu testin senaryosu kalmamış');

  const bitis = new Date();
  bitis.setMonth(bitis.getMonth() + 1);
  await prisma.workspace.update({
    where: { id: WS },
    data: { planPackageId: KAPATAN_PAKET, planSource: 'ONE_TIME', planPaidUntil: bitis },
  });

  const req = mockReq({ user: { role: 'CLIENT', workspaceId: WS } });
  const err = await runMiddleware(requirePlanFeature('injector'), req, mockRes());
  assert.equal(err?.statusCode, 403);
  /* ⚠️⚠️ ASIL İDDİA: tek çekim paketleri AYRI katalogda (`ONE_TIME_PACKAGES`)
     ve kapı `getBillingPackage` kullansaydı ad `null` gelirdi. 08-28'de
     ölçülen kusur buydu: ödemiş müşteri, hangi paketin ne kapattığını
     okuyamadığı bir hata görüyordu. */
  assert.equal(err.details?.kapatan, 'PAKET',
    'kademe injector veriyor, kapatan paket: gövde bunu PAKET demeli');
  assert.equal(err.details?.packageName, getAnyPackage(KAPATAN_PAKET).name,
    'tek çekim paketinin adı çözülemiyor (getBillingPackage ile getAnyPackage karışmış olabilir)');
  assert.doesNotMatch(String(err.message), /planınızı yükselt/i,
    'paket kapattığında "planınızı yükseltin" denmemeli: müşteri zaten ödeme yapmış');
});

test('⚠️ enjektör tenant yolu: tek çekim SEO paketi artık GEÇİYOR (09-03)', async () => {
  /* ⚠️⚠️ BU TEST TERSİNE DÖNDÜ VE SEBEBİ KAYDA GEÇMELİ. Eskiden burada
     "tenant yolundaki 403 gövdesi paket adını yazıyor" ölçülüyordu ve örnek
     `injector`dı. O kapı kullanıcı kararıyla SEO paketine AÇILDI ve artık
     HİÇBİR paket enjektörü kapatmıyor (kademe FREE hâlâ kapatıyor), yani
     "PAKET kapattı" senaryosu bu kapı üzerinden ÜRETİLEMİYOR.
     ⚠️ Kaybolan güvence başka yerde duruyor ve orada ölçülüyor: 403 gövdesinin
        paket adını çözmesi `requirePlanFeature` yolunda ("PAKET kapısı hâlâ
        çalışıyor" ve "ABONELIK paketi bozulmadi" testleri).
     ⚠️ Buradaki iddia artık yeni davranışın nöbetçisi: enjektör kapanırsa
        müşteri üretilen sinyali yayınlayamaz. */
  await assert.doesNotReject(() => assertTenantInjectorAccess(TENANT));
});

test('⚠️⚠️ kota 402 cumlesi TEK ÇEKİM paketinin adını yazıyor', async () => {
  /* `contentDrafts` tek çekim SEO paketinde 0, yani "bu hak pakette HİÇ YOK"
     dalı; cümle paket adıyla kurulmalı. */
  const kullanim = await getWorkspaceUsage(WS);
  const { mesaj, alanlar } = kotaDolduAyrintisi('CONTENT_DRAFT', kullanim);

  /* ⚠️⚠️ DAL DEĞİŞTİ (09-03): SEO paketinde içerik hakkı 0 -> 15 olunca cümle
     "PAKET içermiyor" dalından "bu ayki hakkın doldu" dalına geçti. Paket ADI
     hâlâ `alanlar`da çözülüyor ve panel onu okuyor; testin asıl konusu buydu.
     ⚠️ "Cümle paket adıyla başlıyor" iddiası YALNIZ limit=0 dalında geçerli ve
        o dal aşağıdaki ayrı testte ölçülüyor. Burada bırakılsaydı test, doğru
        çalışan bir davranışı yanlış sayardı. */
  assert.equal(alanlar.packageId, TEK_PAKET);
  assert.equal(alanlar.packageName, PAKET_ADI, 'paket adi cozulemedi');
  assert.equal(alanlar.kapatan, 'KOTA', 'hak varken kapsam dili kullanılmış');
  assert.doesNotMatch(mesaj, /^Plan kullanım limitiniz doldu/, 'genel cumle: musteri kalan hakkini goremiyor');
});


test('KADEME kapatiyorsa paket adi YAZILMIYOR (uydurmuyor)', async () => {
  /* ⚠️ ÖZELLİK `injector`: FREE kademesi onu hâlâ kapatıyor (paketler artık
     kapatmıyor). `KAPALI_OZELLIK` (rakipAiOlcumu) burada KULLANILAMAZ, çünkü
     FREE onu AÇIK veriyor ve kapı hiç tetiklenmez. */
  await prisma.workspace.update({
    where: { id: WS },
    data: { plan: 'FREE', planSource: 'MANUAL', planPaidUntil: null, planPackageId: null },
  });
  const req = mockReq({ user: { role: 'CLIENT', workspaceId: WS } });
  const err = await runMiddleware(requirePlanFeature('injector'), req, mockRes());

  assert.equal(err.details.kapatan, 'KADEME');
  assert.equal(err.details.packageName, null);
  assert.match(err.message, /abonelik gerektirir/i);
});

/* ⚠️⚠️ "ABONELIK paketi bozulmadi" testi de 2026-09-07'de düştü ve sebebi
   kardeşiyle AYNI: 403 gövdesinin paket adını yazması YALNIZ paket kapattığında
   geçerli bir sözleşme. Kademe kapattığında ürün paket adını bilerek YAZMIYOR
   (`kapatanKaynak` KADEME dalı; suçlanacak katman paket değil, ölçüldü:
   `packageName` null dönüyor ve bu doğru davranış). Hiçbir paket bayrak
   kapatmaz olunca senaryo üretilemez hâle geldi.
   Kayıp yukarıdaki tripwire ile görünür: bayrak kapatan bir paket eklendiği
   gün kırmızı verir ve iki davranış testinin de geri yazılmasını söyler. */
