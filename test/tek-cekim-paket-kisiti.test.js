/**
 * TEK ÇEKİMLE ALINAN PAKETİN KISITI GERÇEKTEN UYGULANIYOR MU.
 *
 * ⚠️⚠️ NEDEN VAR (08-18). Depo 08-14'te şu para kaybını kapatmıştı: paketin
 *    `limitler` övergüsü tanımlıydı ama yetki kapıları kademeye bakıyordu, yani
 *    ₺10.000'lik SEO + AI SEO Paketi müşterisine pakette ✗ olan injector AÇILIYORDU.
 *    Çözüm `getWorkspacePlanAccess`ti: kademe + paket övergüsü.
 *
 *    O çözüm paket kimliğini YALNIZ `BillingSubscription` satırından okuyor.
 *    Tek çekim yolu eklendiğinde (08-17) o satır hiç yazılmadı: ödeme planı
 *    veriyor (`tekCekimSuresiniUzat`) ama HANGİ PAKETLE verdiğini hiçbir yere
 *    kaydetmiyor. Sonuç, aynı delik ikinci kapıdan geri geldi: tek çekimle SEO
 *    paketi alan müşteri paketin kapattığı SEKİZ hakkın hepsini açık alıyordu.
 *
 * ⚠️ Bu dosya kademeye DEĞİL katalog kaydına karşı ölçüyor. Sabit liste yazsaydım
 *    paket kısıtı değişince test sessizce bayatlardı; `getPaketLimitleri` ile
 *    karşılaştırmak kısıtın kendisini değil UYGULANDIĞINI ölçüyor.
 */

import { beforeEach, afterEach, mock, test } from 'node:test';
import assert from 'node:assert/strict';
import prisma from '../services/db/prisma.js';
import { getWorkspacePlanAccess } from '../services/billing/planLimits.js';
import {
  tekCekimSuresiniUzat, suresiDolanPlanlariDusur, abonelikDevraldi,
} from '../services/billing/planExpiry.js';
import { getPaketLimitleri, getPlanLimits, getAnyPackage } from '../config/plans.js';

const WS = 'ws-tek-cekim-kisit';

/* Paketin kademeden GERÇEKTEN farklı olduğu bir alan. Sabit 'injector' yazmak
   yerine katalogdan türetiyorum: paket kısıtı değişirse test kendi ölçtüğü
   alanı da değiştirsin, yanlış yerde yeşil kalmasın. */
const SEO_TEK = 'yapay-zeka-danismanlik-tek-aylik';

function ayrisanAlanlar(packageId, plan) {
  const kademe = getPlanLimits(plan);
  const paket = getPaketLimitleri(plan, packageId);
  return Object.keys(paket).filter((k) => JSON.stringify(paket[k]) !== JSON.stringify(kademe[k]));
}

beforeEach(() => {
  prisma.__reset();
  prisma.__seed('workspace', [{
    id: WS, name: 'Kisit', plan: 'FREE', planPaidUntil: null, planSource: 'MANUAL', planPackageId: null,
  }]);
});
afterEach(() => mock.restoreAll());

test('KATALOG ON KOSULU: tek cekim SEO paketi kademeden gercekten kisitli', () => {
  /* Bu düşerse aşağıdaki testler ANLAMSIZ olur (kısıt yoksa uygulanmaması da
     hata değildir). Sahte geçişe karşı ilk kapı. */
  assert.ok(getAnyPackage(SEO_TEK), 'tek cekim SEO paketi katalogda yok');
  const ayrisan = ayrisanAlanlar(SEO_TEK, 'PRO');
  assert.ok(ayrisan.length > 0, 'paket kademeden hic ayrismiyor, test olcecek bir sey bulamaz');
  /* ⚠️ ÖRNEK ALAN 09-03'TE DEĞİŞTİ: bu satır `injector`ı "paketin kademeden
     ayrıştığı alan" örneği olarak kullanıyordu, ama o kapı kullanıcı kararıyla
     SEO paketine açıldı ve artık kademeyle AYNI. Testin konusu ayrışmanın
     KENDİSİ; örnek hâlâ ayrışan bir alanla değiştirildi. */
  /* ⚠️ ÖRNEK ALAN ÜÇÜNCÜ KEZ DEĞİŞTİ (2026-10-02): `motorTavani` kısıtı
     kalktı ("tüm paketlerde 8 motor olsun"), ondan önce `manualScans`
     kalkmıştı. Bugün kademeden ayrışan alan KREDİ: kademe 1.100, bu paket
     550. Testin konusu ayrışmanın KENDİSİ; örnek canlı tutuluyor. */
  assert.ok(ayrisan.includes('aylikKredi'), `paket kisiti kaybolmus: ${ayrisan.join(',')}`);
});

test('⚠️⚠️ TEK CEKIM: paket kisiti etkin limitlere UYGULANIYOR', async () => {
  /* 08-14 hatasının tek çekim yolundan geri gelen hâli. Bu düşerse ₺10.000'lik
     paketi alan müşteri satın almadığı özellikleri kullanır. */
  await tekCekimSuresiniUzat(WS, { plan: 'PRO', ayAdedi: 1, packageId: SEO_TEK });

  const access = await getWorkspacePlanAccess(WS);
  assert.equal(access.plan, 'PRO');
  assert.equal(access.packageId, SEO_TEK, 'etkin erisim paketi tanimiyor');
  assert.deepEqual(access.limits, getPaketLimitleri('PRO', SEO_TEK));
});

test('⚠️ TEK CEKIM: paket kisiti etkin limitlere uygulaniyor (AI olcumu)', async () => {
  /* ⚠️⚠️ ESKİDEN `injector` ÖLÇÜLÜYORDU ve o kapı 09-03'te SEO paketine
     AÇILDI (kullanıcı kararı). Testin asıl konusu "tek çekimle alınan paketin
     kısıtı gerçekten uygulanıyor mu"; ölçüm hâlâ kısıtlı olan bir alana
     taşındı. `injector` bırakılsaydı test sessizce yeşile döner ve tek çekim
     yolundaki kısıt denetimi korumasız kalırdı. */
  await tekCekimSuresiniUzat(WS, { plan: 'PRO', ayAdedi: 1, packageId: SEO_TEK });

  /* ⚠️ ÖLÇÜLEN ALAN ÜÇÜNCÜ KEZ TAŞINDI (2026-10-02): `manualScans` ve
     `rakipAiOlcumu` kaldırılan SEO paketinin kısıtlarıydı, sonra `motorTavani`
     ölçülüyordu ve o daraltma da kalktı. Bugün tek çekim paketinin kademeden
     ayrıştığı alan KREDİ. Konu değişmedi: tek çekimle alınan paketin kısıtı
     etkin limitlere gerçekten uygulanıyor mu. */
  const access = await getWorkspacePlanAccess(WS);
  const kademe = getPlanLimits('PRO');
  const paket = getPaketLimitleri('PRO', SEO_TEK);
  assert.ok(kademe.aylikKredi > paket.aylikKredi, 'ön koşul: kademe kredisi pakettekinden büyük olmalı');
  assert.equal(access.limits.aylikKredi, paket.aylikKredi,
    `tek çekim müşterisine kademe kredisi (${kademe.aylikKredi}) açık: paket kısıtı uygulanmıyor`);
});

test('PAKETSIZ tek cekim (eski kayit) yalniz kademe limitleri aliyor', async () => {
  /* Geriye uyum: `packageId` göndermeyen çağrı hâlâ çalışmalı ve kimsenin
     hakkını kapatmamalı. Bu, alanın eklenmesinden ÖNCEKİ satırların davranışı. */
  await tekCekimSuresiniUzat(WS, { plan: 'PRO', ayAdedi: 1 });

  const access = await getWorkspacePlanAccess(WS);
  assert.equal(access.packageId, null);
  assert.deepEqual(access.limits, { ...getPlanLimits('PRO') });
});

test('⚠️ SURE DOLUNCA paket kaydi da TEMIZLENIYOR', async () => {
  /* Plan FREE'ye düşerken paket kaydı kalırsa, müşteri sonradan elle PRO
     yapıldığında bayat bir kısıt üstüne yapışık kalır. Kademe zaten tavan
     olduğu için güvenlik açığı değil, ama operatörün göremeyeceği bir
     daraltma olurdu. */
  const gecmis = new Date(Date.now() - 40 * 24 * 60 * 60 * 1000);
  await tekCekimSuresiniUzat(WS, { plan: 'PRO', ayAdedi: 1, packageId: SEO_TEK }, { simdi: gecmis });

  await suresiDolanPlanlariDusur();

  const access = await getWorkspacePlanAccess(WS);
  assert.equal(access.plan, 'FREE');
  assert.equal(access.packageId, null, 'sure dolmus ama paket kaydi duruyor');
});

test('⚠️⚠️ TEK CEKIMDEN ABONELIGE gecen musteri sure biticiye YEM OLMUYOR', async () => {
  /* ⚠️⚠️ NEDEN VAR (08-18, ikinci hata). Ters yön engelli (`createOneTimeCheckout`
     aktif aboneliği olanı reddediyor) ama BU yön açık: önce tek çekim, sonra
     abonelik. Abonelik sağlaması yalnız `plan` yazıyordu; `planSource` `ONE_TIME`
     kalıyor ve eski `planPaidUntil` duruyordu. O tarih geçince süre bitirici
     PARASI ÇEKİLMEYE DEVAM EDEN aboneyi FREE'ye düşürüyordu.

     Abonelik devralınca tek çekim alanlarının hepsi bırakılmalı: durumu artık
     webhook yürütüyor, tarih değil. */
  const gecmis = new Date(Date.now() - 40 * 24 * 60 * 60 * 1000);
  await tekCekimSuresiniUzat(WS, { plan: 'PRO', ayAdedi: 1, packageId: SEO_TEK }, { simdi: gecmis });

  /* `provisionSubscriptionCheckout`in yaptığının aynısı: abonelik satırı + aynı
     devralma işlevi. İşlevi burada elle taklit etmiyorum ki test benim
     yardımcımı değil ÜRÜNÜN kodunu ölçsün. */
  prisma.__seed('billingSubscription', [{
    id: 'sub-devir', workspaceId: WS, provider: 'iyzico', packageId: 'yapay-zeka-danismanlik',
    plan: 'PRO', status: 'ACTIVE', subscriptionReferenceCode: 'ref-devir',
    pricingPlanReferenceCode: 'plan-devir',
  }]);
  await abonelikDevraldi(WS, { plan: 'PRO' });

  await suresiDolanPlanlariDusur();

  const access = await getWorkspacePlanAccess(WS);
  assert.equal(access.plan, 'PRO', 'odemesi devam eden abone FREE ye dusuruldu');
});

test('⚠️ ABONELIK SATIRI VARSA O KAZANIYOR (tek cekim kaydi ezmiyor)', async () => {
  /* İkisi aynı anda normalde oluşmaz (`createOneTimeCheckout` aboneliği olanı
     engelliyor) ama öncelik tanımsız kalmasın: abonelik canlı kaynak, tek çekim
     kaydı geçmiş bir ödemenin izi. */
  await tekCekimSuresiniUzat(WS, { plan: 'PRO', ayAdedi: 1, packageId: SEO_TEK });
  prisma.__seed('billingSubscription', [{
    id: 'sub-1', workspaceId: WS, provider: 'iyzico', packageId: 'yapay-zeka-danismanlik',
    plan: 'PRO', status: 'ACTIVE', subscriptionReferenceCode: 'ref-1',
    pricingPlanReferenceCode: 'plan-1',
  }]);

  const access = await getWorkspacePlanAccess(WS);
  assert.equal(access.packageId, 'yapay-zeka-danismanlik');
  assert.equal(access.limits.injector, true, 'abonelik paketi uygulanmamis');
});
