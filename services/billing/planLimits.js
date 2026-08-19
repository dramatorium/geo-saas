/**
 * ETKİN plan limitleri: kademe (`Workspace.plan`) + SATIN ALINAN PAKETİN övergüsü.
 *
 * ⚠️⚠️ NEDEN VAR (08-14, canlıda ölçülen para kaybı): `config/plans.js` her paket
 *    için `limitler` övergüsü tanımlıyordu (`seo-danismanlik` → `injector:false`)
 *    ama yetki kapılarının HEPSİ `getPlanLimits(workspace.plan)` çağırıyordu.
 *    Üç paketin de kademesi PRO olduğu için ₺10.000'lik SEO Danışmanlığı alan
 *    müşteriye landing matrisinde ✗ olan injector (eklenti .zip indirmesi + edge
 *    anahtarı üretimi) AÇILIYORDU. Kapılar artık buradan geçiyor.
 *
 * ⚠️ ABONELİK DURUMU KAPIYA GİRİYOR, çünkü plan düşürülse bile `BillingSubscription`
 *    satırı `packageId` ile DURUYOR (`paymentService` yalnız status/plan günceller).
 *    Terminal durumda (CANCELED/UNPAID/EXPIRED) övergüyü uygulasaydık, iptal etmiş
 *    bir `yapay-zeka-danismanlik` müşterisi FREE'ye düştükten sonra bile
 *    `injector:true` övergüsüyle injector'ı AÇIK tutardı. Terminal → yalnız kademe.
 *    ⚠️ Bu artık TEK BAŞINA savunma değil, ikinci katman: `getPaketLimitleri`
 *       övergüyü tek yönlü (yalnız kısıtlayan) uyguluyor, yani ACTIVE kalmış bayat
 *       bir satır bile kademeyi genişletemez (bkz. `config/plans.js`).
 *
 * ⚠️ GEÇİŞ DAVRANIŞI (bilinçli): `packageId` boş / abonelik satırı hiç yok
 *    (operatörün elle PRO yaptığı workspace'ler, eski kayıtlar) → yalnız kademe
 *    limitleri. Yani bu değişiklik hiçbir mevcut müşterinin hakkını kapatmıyor;
 *    kapanan tek şey, paketin kendisinin "yok" dediği özellik.
 *
 * ⚠️⚠️ PAKET KİMLİĞİNİN İKİ KAYNAĞI VAR (08-18). Abonelikte `BillingSubscription`,
 *    tek çekimde `Workspace.planPackageId`. Uzun süre yalnız birincisi okundu ve
 *    tek çekim yolu 08-17'de eklenince 08-14 hatası aynen geri geldi: tek çekimle
 *    SEO paketi alan müşteri paketin kapattığı sekiz hakkı da açık aldı. Buraya
 *    ÜÇÜNCÜ bir plan kaynağı eklersen (ör. kendi yürüttüğümüz yinelenen çekim)
 *    paket kimliğini de aynı anda buraya bağlamadan bırakma.
 *
 * ⚠️⚠️ OPERATÖR NOTU, İKİ YÖN DE BURADA:
 *    VERME yönü: paket övergüsü kademeyi DARALTIR. Bir müşteriye elle yetki
 *      açarken yalnız `Workspace.plan`ı yükseltmek YETMEZ; ACTIVE bir
 *      `seo-danismanlik` satırı duruyorsa injector yine kapalı kalır. Ya abonelik
 *      satırının `packageId`sini yeni pakete taşı ya da satırı terminal duruma çek.
 *    GERİ ALMA yönü: planı FREE'ye çekmek YETER, çünkü kademe tavandır; bayat
 *      ACTIVE paket satırı injector'ı geri AÇAMAZ (08-14 ikinci turda ölçülen ve
 *      kapatılan delik tam buydu). Ama plan düşürmek TAHSİLATI DURDURMAZ:
 *      `PATCH /api/admin/workspaces/:id/plan` yalnız `Workspace.plan` yazar,
 *      iyzico aboneliği çalışmaya devam eder. Erişimi kapattığın müşterinin
 *      parasını da çekmeye devam etmemek için aboneliği iyzico tarafında da
 *      iptal et; uç bu durumda uyarı logluyor ve yanıtında `activeSubscription`
 *      döndürüyor (`controllers/adminController.js` → `updateWorkspacePlan`).
 *
 * ⚠️ HATA YUTMUYORUZ: `billingSubscription` okuması workspace okumasıyla AYNI
 *    veritabanında. Yakalayıp sessizce kademeye düşmek, DB titrediğinde satılmamış
 *    özelliği geri açardı (düzelttiğimiz bug'ın ta kendisi). Hata yukarı gider.
 */

import prisma from '../db/prisma.js';
import { getPaketLimitleri, getPlanLimits } from '../../config/plans.js';

/* Erişim KAYBETTİREN Iyzico abonelik durumları. `services/payments/paymentService.js`
   → `TERMINAL_SUBSCRIPTION_STATUSES` ile AYNI olmak zorunda; oradan import etmiyoruz
   çünkü paymentService iyzico istemcisini + env'i çekiyor ve bu modül kapı zincirinde
   (her istekte) duruyor. Drift'i `test/plan-paket-limitleri.test.js` doğruluyor. */
export const TERMINAL_ABONELIK_DURUMLARI = Object.freeze(['CANCELED', 'UNPAID', 'EXPIRED']);

/** Abonelik satırının paket övergüsü uygulanmalı mı (terminal değilse evet). */
export function abonelikOvergusuGecerli(subscription) {
  if (!subscription || !subscription.packageId) return false;
  const durum = String(subscription.status || '').toUpperCase();
  return !TERMINAL_ABONELIK_DURUMLARI.includes(durum);
}

/**
 * Workspace'in etkin plan erişimi.
 * @param {string} workspaceId
 * @param {{db?: object}} opts  `db` = prisma veya bir $transaction istemcisi (tx).
 * @returns {Promise<{plan: string, packageId: string|null, limits: object}|null>}
 *          workspace yoksa null (çağıran 404 verir).
 */
export async function getWorkspacePlanAccess(workspaceId, { db = prisma } = {}) {
  if (!workspaceId) return null;
  const workspace = await db.workspace.findUnique({
    where: { id: workspaceId },
    select: { id: true, plan: true, planPackageId: true },
  });
  if (!workspace) return null;

  const plan = workspace.plan || 'FREE';
  const subscription = await db.billingSubscription.findUnique({ where: { workspaceId } });
  /* ⚠️⚠️ İKİ PAKET KAYNAĞI VAR, İKİSİ DE OKUNMALI (08-18):
       · abonelik  → `BillingSubscription.packageId`
       · tek çekim → `Workspace.planPackageId`
     Yalnız birincisi okunduğu sürece tek çekim müşterisi paket kısıtından
     TAMAMEN muaftı; 08-14'te kapatılan para kaybı ikinci kapıdan geri gelmişti.

     ⚠️ ÖNCELİK ABONELİKTE, çünkü abonelik CANLI bir durum (webhook güncelliyor)
        `planPackageId` ise geçmiş bir ödemenin izi. İkisi normalde bir arada
        oluşmaz (`createOneTimeCheckout` aboneliği olanı engelliyor), ama
        öncelik tanımsız kalmasın diye burada sabitleniyor. */
  /* ⚠️⚠️ TERMİNAL ABONELİĞİN PAKETİ DE OKUNUR (2026-08-19 güvenlik düzeltmesi).
     ÖLÇÜLEN AÇIK: `abonelikIptalEt` yalnız `status`u CANCELED yapıyor,
     `Workspace.plan` BİLEREK ücretli kademede kalıyor (dönem sonuna kadar
     erişim) ve `abonelikDevraldi` `planPackageId`i null'lamış oluyor. Terminal
     durumda paketi TAMAMEN düşürünce iki paket kaynağı da susuyordu ve müşteri
     kademenin TAMAMINI alıyordu. Ölçüm (₺9.000'lik `seo-danismanlik`, tek
     düğmeye basmak yeterli):
       ONCE  (ACTIVE)  : injector:false boostRuns:0  contentDrafts:0  manualScans:2  rakip:3
       SONRA (CANCELED): injector:true  boostRuns:30 contentDrafts:30 manualScans:30 rakip:25
     Yani İPTAL ETMEK, ödenmemiş hakları AÇIYORDU. 08-14 ve 08-18'de kapatılan
     "ödediğin kadar yetki" deliğinin ÜÇÜNCÜ yoldan geri açılması.

     ⚠️ PAKETİ OKUMAK GÜVENLİ, ÇÜNKÜ PAKET YALNIZ KISITLAR: `kisitlayiciBirlesim`
        tek yönlü (boolean `taban && paket`, sayı `Math.min`). Bayat bir paket
        satırı hiçbir hakkı AÇAMAZ, yalnız kapatabilir. Bu yüzden "bayat satır
        özellik açar" korkusu yapısal olarak imkânsız; asıl risk tersiydi.

     ⚠️⚠️ SIRA ÖNEMLİ, iki paket birbirinin yerine geçmez. Müşteri A paketinden
        çıkıp tek çekimle B paketini aldıysa canlı yetki B'dir; bayat A satırı
        B'yi ezerse müşteri ÖDEDİĞİ paketin kısıtını değil eskisininkini alır.
        Bu yüzden bayat abonelik en SONA konuyor. */
  const aktifAbonelikPaketi = abonelikOvergusuGecerli(subscription) ? subscription.packageId : null;
  const bayatAbonelikPaketi = subscription?.packageId || null;
  const packageId = aktifAbonelikPaketi || workspace.planPackageId || bayatAbonelikPaketi;
  if (!packageId) return { plan, packageId: null, limits: { ...getPlanLimits(plan) } };

  const limits = getPaketLimitleri(plan, packageId);
  /* ⚠️⚠️ BAYAT PAKET YALNIZ KISITLAR, YÜKSELTEMEZ. "Paket tek yönlüdür" kuralının
     TEK istisnası `taramaSikligi`: `kisitlayiciBirlesim` orada paketin kademeyi
     YUKARI çekmesine izin veriyor (kademe `scheduledScans` veriyorsa). Yani
     iptal edilmiş `kurumsal-danismanlik` satırı, PRO kademede tarama sıklığını
     HAFTALIK'tan GÜNLÜK'e çıkarabiliyordu: ödenmemiş bir hak ve doğrudan para
     yakan bir hak (günlük nöbet = tenant başına haftada 240 yerine günde 240
     sağlayıcı çağrısı).
     ⚠️ Bunu mevcut `iptal edilmiş Kurumsal abonelik günlük tarama vermez`
        testi yakaladı; paket kaynağını bayat satıra genişletirken gözden
        kaçmıştı. Kayıt için: "paket yalnız kısıtlar" cümlesi TAM DOĞRU değil,
        bu tek alan istisna ve yeni bir istisna eklenirse burası da güncellenmeli
        (`test/plan-paket-limitleri.test.js` bunu kilitliyor). */
  const bayatKaynak = !aktifAbonelikPaketi && !workspace.planPackageId;
  if (bayatKaynak) limits.taramaSikligi = getPlanLimits(plan).taramaSikligi;

  return { plan, packageId, limits };
}

/**
 * Tenant'ın etkin plan erişimi (injector kapıları tenant üzerinden gelir).
 * Workspace'siz tenant = ADMIN/pilot; `adminOwned: true` döner ve limit yerine
 * AGENCY tavanı verilir (`assertTenantInjectorAccess` ile aynı kural).
 * @returns {Promise<{plan, packageId, limits, adminOwned}|null>} tenant yoksa null.
 */
export async function getTenantPlanAccess(tenant, { db = prisma } = {}) {
  if (!tenant) return null;
  if (!tenant.workspaceId) {
    return { plan: 'ADMIN', packageId: null, limits: { ...getPlanLimits('AGENCY') }, adminOwned: true };
  }
  const access = await getWorkspacePlanAccess(tenant.workspaceId, { db });
  // Workspace kaydı silinmiş/erişilemez → en kısıtlı kademe (FREE). Sessizce
  // PRO davranmak satılmamış özelliği açardı.
  if (!access) return { plan: 'FREE', packageId: null, limits: { ...getPlanLimits('FREE') }, adminOwned: false };
  return { ...access, adminOwned: false };
}

export default {
  TERMINAL_ABONELIK_DURUMLARI,
  abonelikOvergusuGecerli,
  getWorkspacePlanAccess,
  getTenantPlanAccess,
};
