import prisma from '../services/db/prisma.js';
import { getPlanLimits } from '../config/plans.js';
import { getTenantPlanAccess, getWorkspacePlanAccess } from '../services/billing/planLimits.js';
import logger from '../services/logger.js';
import { AppError } from './errorHandler.js';

/**
 * Limit değeri kapıdan geçmeye yetiyor mu?
 *
 * ⚠️⚠️ ESKİ HÂLİ `!limits[feature]` İDİ, YANİ SAF FALSY (08-14 rakip turu).
 *    O gün FREE `competitorsPerSite: 0` olduğu için doğru cevabı KAZAYLA
 *    veriyordu: kapıyı tutan şey "0 falsy"ydi, "sayı yetersiz" değil. Karar
 *    FREE'ye 1 rakip verince aynı satır keşif ucunu da (LLM parası) açacaktı.
 *    Kapı artık tipe bakıyor ve "kaç tane" sorusunu sorabiliyor.
 * ⚠️ Bilinmeyen tip (dize vb.) KAPALI sayılır: `requirePlanFeature('taramaSikligi')`
 *    gibi bir kullanım eski kodda 'HAFTALIK' truthy olduğu için HERKESE açık,
 *    yani hiçbir şeyi kapatmayan sahte bir kapı olurdu. Sessiz delik yerine
 *    gürültülü 403 + error log: yanlış kullanım ilk istekte fark edilir.
 * ⚠️ `NaN`/`Infinity` de kapalı: sonlu olmayan bir kota her karşılaştırmayı
 *    bozar (`services/billing/usageService.js` → `sayisalKota` ile aynı duruş).
 */
function limitYeterli(deger, enAz, feature) {
  if (typeof deger === 'boolean') return deger;
  if (typeof deger === 'number') return Number.isFinite(deger) && deger >= enAz;
  if (deger === undefined || deger === null) return false;
  logger.error('[plan] kapıya bilinmeyen tipte limit verildi, kapalı sayıldı', {
    feature, tip: typeof deger,
  });
  return false;
}

/**
 * Özellik kapısı: ETKİN limitlere bakar (kademe + satın alınan paket övergüsü).
 * ⚠️ Eskiden `getPlanLimits(workspace.plan)` çağırıyordu; üç paketin de kademesi
 *    PRO olduğu için "SEO Danışmanlığı" müşterisine satmadığımız injector
 *    açılıyordu. Gerekçenin tamamı `services/billing/planLimits.js` başlığında.
 *
 * @param {string} feature  `PLAN_LIMITS` anahtarı (bayrak ya da sayı).
 * @param {{enAz?: number}} [opts]  Sayısal limitler için gereken en küçük değer
 *        (varsayılan 1 = "en az bir hak olsun"). Bayraklarda kullanılmaz.
 */
export function requirePlanFeature(feature, { enAz = 1 } = {}) {
  return async (req, res, next) => {
    try {
      if (req.user?.role === 'ADMIN') {
        req.plan = 'ADMIN';
        req.planLimits = getPlanLimits('AGENCY');
        req.planPackageId = null;
        return next();
      }
      const workspaceId = req.user?.workspaceId;
      if (!workspaceId) return next(new AppError('Workspace bulunamadı.', 403));
      const access = await getWorkspacePlanAccess(workspaceId);
      if (!access) return next(new AppError('Workspace bulunamadı.', 404));
      const deger = access.limits[feature];
      if (!limitYeterli(deger, enAz, feature)) {
        return next(new AppError('Bu özellik ücretli abonelik gerektirir.', 403, {
          code: 'PLAN_UPGRADE_REQUIRED',
          feature,
          plan: access.plan,
          // Hangi paketin kapattığı destek biletinde ilk sorulan şey; 403'te dursun.
          packageId: access.packageId,
          /* Sayısal limitlerde "kaç hakkın var / kaç gerekiyor" panelde
             yazılabilsin diye 403 gövdesinde: "ücretli abonelik gerektirir"
             cümlesi 0 ile 3 arasındaki farkı anlatamıyor. */
          limit: typeof deger === 'number' ? deger : undefined,
          required: typeof deger === 'number' ? enAz : undefined,
          /* ⚠️ ETKİN LİMİTLERİN TAMAMI DA BURADA (08-14 rakip turu): reddedilen
             özellik ile kullanıcıya KALAN hak farklı olabiliyor. Somut hâli:
             sihirbazın 3. adımında FREE'ye "otomatik keşif kapalı" 403'ü
             dönüyor ama kullanıcının 1 rakip ekleme hakkı VAR. Panel bunu
             öğrenmek için ikinci bir istek atmak zorunda kalmasın; bu gövde
             zaten kullanıcının kendi planı (`/api/billing/status`ta da var). */
          limits: access.limits,
        }));
      }
      req.plan = access.plan;
      req.planLimits = access.limits;
      /* Handler'ın "hangi paket bu sayıyı verdi" diyebilmesi için: aynı
         workspace'i ikinci kez okumasın (kapı zaten okudu). */
      req.planPackageId = access.packageId;
      return next();
    } catch (err) {
      return next(err);
    }
  };
}

/**
 * Injector erişimini TENANT'ın workspace planına göre kapılayan middleware.
 * Edge runtime'ı (x-edge-key) kullanıcı rolünü göremediğinden injector HER
 * katmanda (UI flag, key-creation, edge-serving) tenant'ın workspace planıyla
 * kapılanır — ADMIN rol bypass'ı injector'a UYGULANMAZ (operatör erişimi workspace
 * planını PRO/AGENCY yaparak açar). Böylece dashboard "izinli" derken edge 403
 * vermez. assertTenantInjectorAccess ile AYNI kuralı paylaşır.
 */
export function requireTenantInjectorAccess(getTenantId) {
  return async (req, res, next) => {
    try {
      const tenantId = typeof getTenantId === 'function' ? getTenantId(req) : req.params?.tenantId;
      await assertTenantInjectorAccess(tenantId);
      return next();
    } catch (err) {
      return next(err);
    }
  };
}

export async function assertTenantInjectorAccess(tenantId) {
  const tenant = await prisma.tenant.findUnique({
    where: { id: tenantId },
    select: { id: true, workspaceId: true },
  });
  if (!tenant) throw new AppError('Tenant bulunamadı.', 404);
  // Workspace'siz tenant = operatör/pilot (ADMIN-onboard). CLIENT'lar register'da
  // her zaman bir FREE workspace alır → tenant'ları asla workspace'siz olamaz; yalnız
  // ADMIN workspaceId=null tenant oluşturabilir. Bu yüzden workspace'siz = admin-sahipli
  // → injector açık (manuel PRO friction'ı yok; billing dürüst, sahte plan yok). Edge
  // runtime'ı bu sinyali request rolü olmadan görebilir (tenant verisi).
  const access = await getTenantPlanAccess(tenant);
  if (access.adminOwned) return 'ADMIN';
  if (!access.limits.injector) {
    /* ⚠️ Mesaj artık kademeyi değil PAKETİ de anlatıyor: PRO kademesindeki bir
       "SEO Danışmanlığı" müşterisi "PRO'ya geçin" yazısını görüp haklı olarak
       destek açardı (zaten ödüyor). */
    const mesaj = access.packageId
      ? 'Bu paket yapısal sinyal dağıtımını (injector) içermiyor. Yükseltme için destekle iletişime geçin.'
      : 'Injector yalnız PRO ve AGENCY aboneliklerinde kullanılabilir.';
    throw new AppError(mesaj, 403, {
      code: 'PLAN_UPGRADE_REQUIRED',
      feature: 'injector',
      plan: access.plan,
      packageId: access.packageId,
    });
  }
  return access.plan;
}

export default { requirePlanFeature, requireTenantInjectorAccess, assertTenantInjectorAccess };
