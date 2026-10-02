/**
 * FARKLI PAKETLERİ ÜST ÜSTE ALIP YETKİ YÜKSELTME.
 *
 * ⚠️⚠️ NEDEN VAR (08-18 denetimi, ÖLÇÜLDÜ). `planPackageId` tek bir skaler ve
 *    `tekCekimSuresiniUzat` her ödemede üzerine YAZIYOR; oysa SÜRE birikiyor.
 *    Sonuç: ucuz+uzun paket alıp sonra pahalı+kısa paket alan müşteri, kalan
 *    TÜM süre boyunca pahalı paketin yetkisini kullanıyor.
 *
 *    Ölçülen: `yapay-zeka-danismanlik-tek-yillik` (₺120.000, 12 ay, injector kapalı)
 *    + `kurumsal-danismanlik-tek-aylik` (₺20.000, 1 ay) = ₺140.000 ödeyip
 *    13 ay boyunca ₺260.000'lık hakkı kullanmak.
 *
 *    Ters yön de bozuktu ve müşteriye zarar veriyordu: kurumsal-yıllık alıp
 *    sonra seo-aylık alan müşteri kalan 12 ayını kısıtlı yetkiye düşürüyordu.
 *
 * ⚠️ BU, 08-14 ve 08-18'de kapatılan "paket kısıtı yetki hesabına girmiyor"
 *    hatasının ÜÇÜNCÜ varyantı: bu sefer kısıt giriyor ama YANLIŞ paketin
 *    kısıtı giriyor. Aynı yere üçüncü kez dönüldüğü için nöbetçisi ayrı dosyada.
 *
 * ⚠️ İKİ KATMANLI SAVUNMA ÖLÇÜLÜYOR:
 *      1) Ödeme ALINMADAN önce: `createOneTimeCheckout` farklı paketi reddediyor.
 *      2) Yine de olursa: `tekCekimSuresiniUzat` yetkiyi GENİŞLETMİYOR.
 *    İkincisi şart, çünkü birincisi bir yarışta atlanabilir ve o noktada para
 *    çekilmiş olur; orada hata fırlatmak müşterinin parasını yakardı.
 */

import { afterEach, beforeEach, mock, test } from 'node:test';
import assert from 'node:assert/strict';
import prisma from '../services/db/prisma.js';
import { getWorkspacePlanAccess } from '../services/billing/planLimits.js';
import { tekCekimSuresiniUzat } from '../services/billing/planExpiry.js';
import { createOneTimeCheckout } from '../services/payments/paymentService.js';
import { getPaketLimitleri } from '../config/plans.js';

const WS = 'ws-biriktirme';
const USER = 'u-biriktirme';
const UCUZ_UZUN = 'yapay-zeka-danismanlik-tek-yillik';       // 12 ay, kısıtlı paket
const PAHALI_KISA = 'kurumsal-danismanlik-tek-aylik'; // 1 ay, geniş paket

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
    json: async () => ({ status: 'success', token: 'tok-b', checkoutFormContent: '<x>' }),
  }));
});
afterEach(() => mock.restoreAll());

test('ON KOSUL: iki paketin yetkileri GERCEKTEN farkli', () => {
  /* Bu düşerse aşağıdaki testler ölçecek bir şey bulamaz. */
  const ucuz = getPaketLimitleri('PRO', UCUZ_UZUN);
  const pahali = getPaketLimitleri('PRO', PAHALI_KISA);
  assert.notDeepEqual(ucuz, pahali, 'iki paketin limitleri ayni, test anlamsiz');
  /* ⚠️ ÖRNEK ALAN ÜÇ KEZ DEĞİŞTİ. Sırayla: `injector` (09-03'te iki pakette
     de açıldı), `rakipAiOlcumu` (2026-09-07: onu kapatan paket kaldırıldı),
     `motorTavani` (2026-10-02: "tüm paketlerde 8 motor" kararıyla daraltma
     kalktı). İki paketi ayıran alan hâlâ var ve ölçüm ona taşındı: KREDİ
     (AI SEO 550, Kurumsal 1.100). Eski alan bırakılsaydı bu ön koşul sessizce
     yanlış olur ve altındaki testler ölçecek bir şey bulamadan yeşil kalırdı. */
  assert.equal(ucuz.aylikKredi, 550);
  assert.equal(pahali.aylikKredi, 1100);
});

test('⚠️⚠️ BIRIKTIRME: farkli paket ODEME ALINMADAN reddediliyor', async () => {
  /* Birinci savunma katmanı. Parayı almadan durdurmak, aldıktan sonra
     "yetkiyi vermiyorum" demekten dürüst. */
  await tekCekimSuresiniUzat(WS, { plan: 'PRO', ayAdedi: 12, packageId: UCUZ_UZUN });

  await assert.rejects(
    () => createOneTimeCheckout({ workspaceId: WS, userId: USER, packageId: PAHALI_KISA, billingProfile: PROFIL }),
    /paket/i,
    'farkli paketle ikinci tek cekim odemesi ENGELLENMEDI',
  );
});

test('AYNI paketi yenilemek SERBEST (erken yenileme kapanmasin)', async () => {
  /* Kapı yalnız FARKLI pakete. Aynı paketi erken yenileyen müşteriyi
     engellemek, tahsilatı kendi elimizle durdurmak olurdu. */
  await tekCekimSuresiniUzat(WS, { plan: 'PRO', ayAdedi: 1, packageId: UCUZ_UZUN });

  const sonuc = await createOneTimeCheckout({
    workspaceId: WS, userId: USER, packageId: UCUZ_UZUN, billingProfile: PROFIL,
  });
  assert.ok(sonuc?.checkoutFormContent, 'ayni paketin yenilemesi engellendi');
});

test('SURESI DOLMUS paketten sonra farkli paket SERBEST', async () => {
  /* Kapının gerekçesi "aynı anda iki paket"; süre bitmişse çakışma yok. */
  const gecmis = new Date(Date.now() - 400 * 24 * 60 * 60 * 1000);
  await tekCekimSuresiniUzat(WS, { plan: 'PRO', ayAdedi: 1, packageId: UCUZ_UZUN }, { simdi: gecmis });

  const sonuc = await createOneTimeCheckout({
    workspaceId: WS, userId: USER, packageId: PAHALI_KISA, billingProfile: PROFIL,
  });
  assert.ok(sonuc?.checkoutFormContent, 'suresi dolmus paket yeni alimi engelliyor');
});

test('⚠️⚠️ BIRIKTIRME: kapi atlansa bile YETKI GENISLEMIYOR', async () => {
  /* İkinci savunma katmanı. Buraya gelindiyse para çekilmiştir; hata fırlatmak
     müşterinin parasını yakardı. Doğru davranış: süreyi uzat ama yetkiyi
     genişletme. Tek yönlülük kuralı burada da geçerli. */
  await tekCekimSuresiniUzat(WS, { plan: 'PRO', ayAdedi: 12, packageId: UCUZ_UZUN });
  await tekCekimSuresiniUzat(WS, { plan: 'PRO', ayAdedi: 1, packageId: PAHALI_KISA });

  const access = await getWorkspacePlanAccess(WS);
  /* ⚠️ Ölçüm alanı üç kez taşındı (`injector` -> `rakipAiOlcumu` ->
     `motorTavani` -> `aylikKredi`); asıl kural "ucuz paketin süresine pahalı
     paketin yetkisi binmesin", alan değil. Gerekçe yukarıdaki ön koşul notunda. */
  assert.equal(access.limits.aylikKredi, 550, 'ucuz paketin suresine pahali paketin yetkisi binmis');
  assert.equal(access.packageId, UCUZ_UZUN, `etkin paket ${access.packageId} olmus`);
});

test('BIRIKTIRME: sure yine de UZUYOR (musterinin parasi yanmiyor)', async () => {
  /* Yetkiyi genişletmemek, süreyi de vermemek anlamına GELMEMELİ. */
  const once = await tekCekimSuresiniUzat(WS, { plan: 'PRO', ayAdedi: 12, packageId: UCUZ_UZUN });
  const sonra = await tekCekimSuresiniUzat(WS, { plan: 'PRO', ayAdedi: 1, packageId: PAHALI_KISA });

  assert.ok(
    sonra.planPaidUntil.getTime() > once.planPaidUntil.getTime(),
    'ikinci odeme sure eklemedi; musterinin parasi yandi',
  );
});

test('AYNI paket tekrar gelince paket kaydi DEGISMIYOR', async () => {
  /* Regresyon kapısı: koruma yalnız FARKLI pakete uygulanmalı. */
  await tekCekimSuresiniUzat(WS, { plan: 'PRO', ayAdedi: 1, packageId: UCUZ_UZUN });
  await tekCekimSuresiniUzat(WS, { plan: 'PRO', ayAdedi: 1, packageId: UCUZ_UZUN });

  const access = await getWorkspacePlanAccess(WS);
  assert.equal(access.packageId, UCUZ_UZUN);
});

test('SURESI DOLMUSSA yeni paket kaydi YAZILIYOR', async () => {
  /* Koruma "mevcut süre varken" koşuluna bağlı; süre bittiyse yeni paket
     normal biçimde geçerli olmalı, yoksa müşteri sonsuza dek eski pakete
     kilitlenirdi. */
  const gecmis = new Date(Date.now() - 400 * 24 * 60 * 60 * 1000);
  await tekCekimSuresiniUzat(WS, { plan: 'PRO', ayAdedi: 1, packageId: UCUZ_UZUN }, { simdi: gecmis });
  await tekCekimSuresiniUzat(WS, { plan: 'PRO', ayAdedi: 1, packageId: PAHALI_KISA });

  const access = await getWorkspacePlanAccess(WS);
  assert.equal(access.packageId, PAHALI_KISA, 'suresi dolduktan sonra yeni paket gecerli olmali');
  assert.equal(access.limits.injector, true);
});
