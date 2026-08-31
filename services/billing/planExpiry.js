/**
 * Tek çekim planının SÜRE BİTİRİCİSİ.
 *
 * ⚠️⚠️ BU DOSYA OLMADAN TEK ÇEKİM "BİR KEZ ÖDE, SONSUZA KULLAN" DEMEK.
 *    Abonelikte planın ne zaman biteceğini iyzico webhook'u söylüyor
 *    (`processIyzicoSubscriptionWebhook` → status). Tek çekimde BİZE KİMSE
 *    HABER VERMİYOR: ödeme bir kez alınıyor, sağlayıcı bir daha aramıyor.
 *    Süreyi kendimiz takip edip erişimi kendimiz kapatmak zorundayız.
 *
 * ⚠️⚠️ YALNIZ `ONE_TIME` SATIRLARA DOKUNUYOR. Aboneliği olan ya da operatörün
 *    elle plan verdiği workspace'e ASLA dokunmuyor:
 *      · Abonelikte durum webhook'tan geliyor; buradan FREE'ye çekmek, ödemesi
 *        devam eden müşterinin erişimini keserdi.
 *      · Elle atanmış plan (pilot, operatör kararı) süre taşımıyor; `planSource`
 *        varsayılanı `MANUAL` ve eski tüm kayıtlar da öyle, yani bu iş
 *        yayına çıktığı gün hiçbir mevcut müşteriyi etkilemiyor.
 *
 * ⚠️ YETKİYİ GENİŞLETMİYOR, YALNIZ DARALTIYOR. Tek yönlü: plan FREE'ye çekilir,
 *    asla yükseltilmez. Deponun 08-14'te kapattığı delik (paket övergüsünün
 *    yetki AÇMASI) bu yüzden geri açılmıyor.
 */

import prisma from '../db/prisma.js';
import logger from '../logger.js';

/**
 * Süresi dolmuş sayılması için gereken gecikme payı.
 *
 * ⚠️ SIFIR DEĞİL: saat farkı, gecikmiş webhook ya da ödeme anındaki birkaç
 *    saniyelik kayma yüzünden müşteriyi ödediği günün sonunda kapı dışında
 *    bırakmayalım. Bir gün, tahsilat riski yaratmayacak kadar kısa.
 */
export const GECIKME_PAYI_MS = 24 * 60 * 60 * 1000;

/** Tek turda düşürülecek workspace sayısı (uzun kilit tutmamak için). */
export const TUR_BASINA = 200;

/**
 * Süresi dolmuş tek çekim planlarını FREE'ye çeker.
 *
 * ⚠️ `planPaidUntil` TEMİZLENMİYOR: hangi tarihe kadar ödendiği kayıt olarak
 *    kalıyor. Silseydik "bu müşteri ne zamana kadar ödemişti" sorusu
 *    cevapsız kalır ve yeniden ödeme akışında ne kadar süre ekleyeceğimizi
 *    bilemezdik.
 * ⚠️ `planSource` da `ONE_TIME` kalıyor: FREE'ye düşmüş olması ödemenin
 *    hiç yapılmadığı anlamına gelmiyor.
 *
 * İdempotent: ikinci tur aynı satırları görmez (`plan: { not: 'FREE' }`).
 *
 * @returns {{dusurulen:number}}
 */
export async function suresiDolanPlanlariDusur({ db = prisma, simdi = null, turBasina = TUR_BASINA } = {}) {
  const an = simdi instanceof Date ? simdi : new Date();
  const esik = new Date(an.getTime() - GECIKME_PAYI_MS);

  const adaylar = await db.workspace.findMany({
    where: {
      planSource: 'ONE_TIME',
      plan: { not: 'FREE' },
      planPaidUntil: { lt: esik },
    },
    select: { id: true, plan: true, planPaidUntil: true },
    take: turBasina,
  });

  let dusurulen = 0;
  for (const ws of adaylar) {
    /* ⚠️ `planPackageId` TEMİZLENİYOR (`planPaidUntil`in aksine). Tarih bir
       kayıt, paket ise CANLI bir kısıt: müşteri sonradan elle PRO yapılırsa
       bitmiş bir ödemenin paketi üstüne yapışık kalır ve operatörün göremediği
       bir daraltma yaratırdı. Güvenlik açığı değil (kademe tavan, övergü tek
       yönlü) ama sessiz yanlış davranış. */
    await db.workspace.update({ where: { id: ws.id }, data: { plan: 'FREE', planPackageId: null } });
    dusurulen += 1;
    /* ⚠️ HER DÜŞÜRME AYRI LOGLANIYOR. Bu, müşterinin erişimini kapatan bir
       işlem; toplu sayı yeterli değil, "hangi workspace ne zaman kapandı"
       sorusu destek tarafında sorulacak. */
    logger.info('[plan-expiry] tek çekim süresi doldu, plan FREE', {
      workspaceId: ws.id, oncekiPlan: ws.plan, planPaidUntil: ws.planPaidUntil,
    });
  }

  return { dusurulen };
}

/**
 * Tek çekim ödemesinin süresini uzatır ve planı verir.
 *
 * ⚠️⚠️ UZATMA, ÜZERİNE YAZMA DEĞİL. Süresi HENÜZ DOLMAMIŞ bir müşteri tekrar
 *    öderse kalan süresi kaybolmamalı: yeni süre mevcut bitişin ÜSTÜNE
 *    ekleniyor. Üzerine yazsaydık erken yenileyen müşteri para kaybederdi.
 * ⚠️ Süresi geçmişse bugünden başlıyor (geçmiş tarihe eklemek, ödediği ayın
 *    bir kısmını yemiş olurdu).
 *
 * ⚠️⚠️ `packageId` YETKİ İÇİN ŞART, süre için değil. Planı hangi paketin
 *    verdiğini yazmazsak `getWorkspacePlanAccess` paket kısıtını bulamaz ve
 *    müşteri kademenin TAMAMINI alır (08-18'de ölçülen delik: tek çekimle SEO
 *    paketi alana injector açılıyordu). Geriye uyum için isteğe bağlı: eski
 *    çağrılar ve elle verilen planlar `null` bırakıp yalnız kademe alıyor.
 *
 * @param {string} workspaceId
 * @param {{plan:string, ayAdedi:number, packageId?:string|null}} paket
 * @returns {{planPaidUntil:Date, plan:string}}
 */
export async function tekCekimSuresiniUzat(workspaceId, { plan, ayAdedi, packageId = null }, { db = prisma, simdi = null } = {}) {
  const an = simdi instanceof Date ? simdi : new Date();
  const ws = await db.workspace.findUnique({
    where: { id: workspaceId },
    /* `planPackageId` ŞART: aşağıdaki çakışma kapısı mevcut paketi bilmeden
       karar veremez ve seçilmezse `undefined` gelip kapı sessizce açılır. */
    select: { id: true, planPaidUntil: true, planSource: true, planPackageId: true },
  });
  if (!ws) throw new Error(`plan-expiry: workspace bulunamadı (${workspaceId})`);

  const mevcut = ws.planPaidUntil instanceof Date ? ws.planPaidUntil : null;
  const baslangic = mevcut && mevcut.getTime() > an.getTime() ? mevcut : an;

  const yeni = new Date(baslangic.getTime());
  /* ⚠️⚠️ AY TAŞMASI KIRPILIYOR, YOKSA MÜŞTERİ BEDAVA BİR AY ALIYOR (08-31).
     `setMonth(+1)` hedef ayda OLMAYAN bir güne denk gelince İLERİ sarıyor,
     geri değil. Ölçüldü:
       31 Ağu + 1 ay -> 1 Eki  (takvim farkı 2 ay)
       31 Oca + 1 ay -> 3 Mar  (takvim farkı 2 ay)
       30 Oca + 1 ay -> 2 Mar
       29 Oca + 1 ay -> 1 Mar
       30 Ağu + 1 ay -> 30 Eyl (doğru, kontrol)
     Yani ayın 29-31'inde ödeme yapan müşteri, ödemediği bir ayın erişimini
     alıyordu. Yılda sekiz gün (29-31 Oca · 31 Mar · 31 May · 31 Ağu ·
     31 Eki · 31 Ara) yaklaşık her kırk ödemeden birine denk geliyor ve
     BELİRTİSİ YOK: kimse "fazladan erişim" diye şikâyet etmez.
     ⚠️ `setDate(0)` bir önceki ayın SON gününe götürür; saat bilgisi korunur.
     ⚠️ Gün değişmediyse hiç dokunulmuyor: 12 aylık paket 31 Ağu -> 31 Ağu
        zaten doğru ve kırpma orayı bozmamalı. */
  const hedefGun = yeni.getDate();
  yeni.setMonth(yeni.getMonth() + Number(ayAdedi || 0));
  if (yeni.getDate() !== hedefGun) yeni.setDate(0);

  /* ⚠️⚠️ FARKLI PAKET, SÜRESİ DOLMAMIŞ PAKETİN ÜSTÜNE YAZAMAZ (08-18 denetimi).
     Süre BİRİKİYOR ama `planPackageId` tek bir skaler; koşulsuz üzerine
     yazsaydık ucuz+uzun paket alıp sonra pahalı+kısa alan müşteri KALAN TÜM
     SÜRE boyunca pahalı paketin yetkisini kullanırdı. Ölçülen: ₺140.000 ödeyip
     13 ay ₺260.000'lık hak. Ters yön de bozuktu: pahalı paketten sonra ucuz
     alan müşteri kalan ayları kısıtlıya düşürüyordu.

     ⚠️ BURADA HATA FIRLATMIYORUZ, çünkü bu noktaya gelindiyse PARA ÇEKİLMİŞTİR
        ve fırlatmak müşterinin parasını yakar. Doğru davranış: süreyi uzat,
        yetkiyi GENİŞLETME. Deponun her yerindeki tek yönlülük kuralı burada da
        geçerli. Asıl kapı ödemeden ÖNCE (`createOneTimeCheckout`); burası onun
        atlanabildiği yarış için ikinci katman.
     ⚠️ Süresi dolmuş plana yeni paket normal biçimde yazılıyor, yoksa müşteri
        eski pakete sonsuza dek kilitlenirdi. */
  const yeniPaket = packageId ? String(packageId) : null;
  const surelidir = mevcut && mevcut.getTime() > an.getTime();
  const cakisma = surelidir && ws.planPackageId && yeniPaket && ws.planPackageId !== yeniPaket;
  const yazilacakPaket = cakisma ? ws.planPackageId : yeniPaket;

  if (cakisma) {
    logger.error('[plan-expiry] FARKLI PAKET birikti, yetki GENİŞLETİLMEDİ', {
      workspaceId, mevcutPaket: ws.planPackageId, gelenPaket: yeniPaket,
    });
  }

  await db.workspace.update({
    where: { id: workspaceId },
    data: { plan, planPaidUntil: yeni, planSource: 'ONE_TIME', planPackageId: yazilacakPaket },
  });

  logger.info('[plan-expiry] tek çekim süresi uzatıldı', {
    workspaceId, plan, ayAdedi, packageId: yazilacakPaket, planPaidUntil: yeni,
  });
  return { planPaidUntil: yeni, plan };
}

/**
 * Abonelik devraldığında workspace'i abonelik moduna geçirir.
 *
 * ⚠️⚠️ NEDEN AYRI BİR İŞLEV (08-18, ölçülmüş hata). Abonelik sağlaması yalnız
 *    `plan` yazıyordu. Önce tek çekim yapıp sonra abone olan müşteride
 *    `planSource` `ONE_TIME` kalıyor, eski `planPaidUntil` duruyordu; o tarih
 *    geçince `suresiDolanPlanlariDusur` PARASI ÇEKİLMEYE DEVAM EDEN aboneyi
 *    FREE'ye düşürüyordu. (Ters yön zaten engelli: aktif aboneliği olan tek
 *    çekimle ödeyemiyor. Açık olan yön buydu.)
 *
 * ⚠️ ÜÇ ALANIN ÜÇÜ DE BIRAKILIYOR ve sebepleri ayrı:
 *    · `planSource: 'SUBSCRIPTION'` → süre bitiriciden muafiyet. Aboneliğin
 *      durumunu takvim değil webhook yürütüyor.
 *    · `planPaidUntil: null` → "şu tarihe kadar ödendi" cümlesi artık geçerli
 *      değil. Ödeme geçmişi `Payment` satırlarında zaten duruyor.
 *    · `planPackageId: null` → paket kimliğinin canlı kaynağı artık
 *      `BillingSubscription.packageId`. İkisini bir arada bırakmak, iptalden
 *      sonra bayat bir kısıtın yapışık kalmasına yol açardı.
 *
 * ⚠️ Yeni bir plan kaynağı eklersen (kendi yürüttüğümüz yinelenen çekim gibi)
 *    devralma yolunu BURAYA ekle; alan listesini çağrı yerlerine dağıtma.
 *
 * @param {string} workspaceId
 * @param {{plan:string}} abonelik
 */
export async function abonelikDevraldi(workspaceId, { plan }, { db = prisma } = {}) {
  const workspace = await db.workspace.update({
    where: { id: workspaceId },
    data: { plan, planSource: 'SUBSCRIPTION', planPaidUntil: null, planPackageId: null },
  });
  logger.info('[plan-expiry] abonelik devraldı, tek çekim alanları bırakıldı', { workspaceId, plan });
  return workspace;
}

/**
 * Bu workspace'in GEÇERLİ bir tek çekim ödemesi var mı?
 *
 * ⚠️⚠️ NEDEN VAR (2026-08-22 denetim bulgusu). `abonelikDevraldi`nin yorumu
 *    "ters yön zaten engelli: aktif aboneliği olan tek çekimle ödeyemiyor"
 *    diyordu. Ama `createOneTimeCheckout` TERMİNAL aboneliği (CANCELED/UNPAID/
 *    EXPIRED) bilerek geçiriyor, çünkü tek çekim yolunun VAR OLMA SEBEBİ tam da
 *    "kredi kartım abonelikte geçmiyor, banka kartına geçeyim" diyen müşteri.
 *    Sonra o terminal aboneliğin BAYAT bir webhook'u geliyor ve
 *    `processIyzicoSubscriptionWebhook` planı KOŞULSUZ yazıyor.
 *    Ölçülen sıra:
 *      1) abonelik iptal (plan bilerek PRO kalır)
 *      2) müşteri ₺10.000 tek çekim öder -> plan PRO, planSource ONE_TIME
 *      3) dönem sonu webhook'u gelir      -> plan FREE
 *    Payment satırı `ONE_TIME / 10000.00 / PAID` olarak durur ve geri dönüş yolu
 *    YOKTUR: `suresiDolanPlanlariDusur` yetkiyi GENİŞLETMİYOR, yalnız daraltıyor.
 *    Yani müşteri ödediği ay boyunca FREE kalır.
 * ⚠️ Karar BURADA, çağrı yerinde değil: alan listesi (`planSource`,
 *    `planPaidUntil`) bu dosyada tek yerde dursun.
 */
export function tekCekimKorumasiVar(workspace, simdi = Date.now()) {
  if (!workspace) return false;
  if (workspace.planSource !== 'ONE_TIME') return false;
  const bitis = workspace.planPaidUntil ? new Date(workspace.planPaidUntil).getTime() : 0;
  return Number.isFinite(bitis) && bitis > simdi;
}

/**
 * Operatörün ELLE verdiği planı yazar.
 *
 * ⚠️⚠️ NEDEN AYRI İŞLEV (2026-08-22 denetim bulgusu). Admin ucu yalnız `plan`
 *    yazıyordu. Daha önce tek çekim yapmış ve süresi dolmuş bir workspace'te
 *    `planSource` `ONE_TIME` ve `planPaidUntil` geçmişte kalıyor; ertesi sabahki
 *    nöbet `suresiDolanPlanlariDusur` ile planı FREE'ye düşürüyordu. Ölçüldü:
 *      1) ADMIN PRO verdi   -> plan PRO, planSource ONE_TIME, planPaidUntil geçmiş
 *      2) günlük nöbet koştu -> plan FREE
 *    Yani operatörün telafi müdahalesi bir gün sonra sessizce siliniyordu ve
 *    operatör "plan verdim" diye biliyordu. Bu uç, yukarıdaki iki para
 *    hatasının da telafi yolu olduğu için etkisi katmerli.
 * ⚠️ `planSource: 'MANUAL'` süre bitiriciden muafiyet demek: elle atanan plan
 *    takvimle değil, yine elle geri alınır.
 */
export async function elleAtandi(workspaceId, { plan }, { db = prisma } = {}) {
  const workspace = await db.workspace.update({
    where: { id: workspaceId },
    data: { plan, planSource: 'MANUAL', planPaidUntil: null, planPackageId: null },
  });
  logger.info('[plan-expiry] plan ELLE atandı, süre alanları temizlendi', { workspaceId, plan });
  return workspace;
}

export default {
  suresiDolanPlanlariDusur, tekCekimSuresiniUzat, abonelikDevraldi,
  tekCekimKorumasiVar, elleAtandi, GECIKME_PAYI_MS,
};
