/**
 * Reserves one unit from the authenticated workspace's subscription allowance.
 *
 * ⚠️ VARSAYILAN GEREKÇE ROTA KALIBINDAN TÜRETİLİYOR, `originalUrl`DEN DEĞİL:
 *    bu dize `UsageReservation.reason` olarak VERİTABANINA yazılıyor ve
 *    `originalUrl` sorgu dizesini de taşıyor (token/e-posta gibi değerler
 *    kalıcı kayda düşerdi). Bugün dört çağıranın dördü de açık `reason`
 *    veriyor, yani varsayılan ulaşılamaz durumda; sertleştirmenin bedeli sıfır
 *    ve `reason` vermeyi unutan bir sonraki uç sızıntı açmıyor.
 *    `req.route.path` rota kalıbıdır (`/:tenantId/...`), `req.path` da sorgusuz.
 */

import { AppError } from './errorHandler.js';
import { getWorkspaceUsage, reserveUsage } from '../services/billing/usageService.js';
/* ⚠️⚠️ `getAnyPackage`, `getBillingPackage` DEĞİL (08-28 denetim bulgusu):
   `getBillingPackage` tek çekim (banka kartı) paketlerini ve bayrağa bağlı test
   aboneliğini GÖREMİYOR. 402 gövdesindeki `packageName` o müşterilerde null
   kalıyordu ve "Planınız site ekleme içermiyor" gibi paket adı olmayan bir cümle
   çıkıyordu. Gerekçenin tamamı `middleware/planAccess.js` başında. */
import { getAnyPackage } from '../config/plans.js';

/** Sorgu dizesi taşımayan, kalıp-bazlı istek tanımlayıcısı. */
function rotaKalibi(req) {
  const base = req?.baseUrl || '';
  const kalip = req?.route?.path || req?.path || '';
  return `${base}${kalip}` || 'bilinmeyen-rota';
}

/**
 * KOTA DİLİ, PLAN DİLİ DEĞİL (08-14, AI ölçümü turu ikinci tur).
 *
 * ⚠️⚠️ NEDEN DEĞİŞTİ: mesaj tek tipti, "Plan kullanım limitiniz doldu. Devam
 *    etmek için planınızı yükseltin." Kullanıcı kararı SEO paketine AYDA 2 AI
 *    ölçümü verdi; o iki hak bitince müşteriye "planınızı yükseltin" demek,
 *    SATIN ALDIĞI hakkı kullandığı için onu yükseltmeye zorlamak gibi okunuyor.
 *    Doğru cümle "bu ayın hakkı doldu, N/M, ay başında yenilenir" ve sayılar
 *    yanıtta zaten var (`usage`), yalnız cümleye taşınmıyordu.
 * ⚠️ `MANUAL_SCAN` ve `COMPARISON` AYNI KOVAYI paylaşıyor
 *    (`services/billing/usageService.js` → `MANUAL_OPERATIONS`), yani "2 hakkım
 *    vardı, hiç tarama yapmadım ama kota dolu" hâli GERÇEK. Cümle bunu söylüyor;
 *    söylemezse destek bileti açılır.
 */
const KOTA_KOVALARI = Object.freeze({
  ONBOARDING: 'sites',
  MANUAL_SCAN: 'manualScans',
  COMPARISON: 'manualScans',
  CONTENT_DRAFT: 'contentDrafts',
  BOOST_RUN: 'boostRuns',
});

const KOVA_ETIKETLERI = Object.freeze({
  sites: 'site ekleme',
  manualScans: 'AI görünürlük taraması',
  contentDrafts: 'içerik taslağı üretimi',
  boostRuns: 'Boost (yapısal sinyal) üretimi',
});

function donemSozu(period) {
  if (period === 'LIFETIME') return 'Ömür boyu';
  if (period === 'MONTHLY') return 'Bu ayki';
  return 'Bu dönemki';
}

/** 402 gövdesinin insan-okur cümlesi + panelin okuyacağı alanlar. */
export function kotaDolduAyrintisi(operation, usage) {
  const kovaAdi = KOTA_KOVALARI[operation] || null;
  const kova = kovaAdi && usage ? usage[kovaAdi] : null;
  const etiket = KOVA_ETIKETLERI[kovaAdi] || 'plan kullanım';
  if (!kova) {
    // Bilinmeyen işlem türü: eski cümle korunuyor (sessizce yanlış bilgi verme).
    return { mesaj: 'Plan kullanım limitiniz doldu. Devam etmek için planınızı yükseltin.', alanlar: {} };
  }
  const limit = Number(kova.limit) || 0;
  const kullanilan = (Number(kova.used) || 0) + (Number(kova.reserved) || 0);
  const paket = usage?.packageId ? getAnyPackage(usage.packageId) : null;
  /* Limit 0 = bu hak pakette HİÇ YOK. Bu bir kota değil kapsam sorunu; "yenilenir"
     demek yalan olurdu. (Plan kapısı normalde daha önce 403 veriyor; burası o
     kapının unutulduğu ya da hiç konmadığı uçlar için emniyet.) */
  const mesaj = limit === 0
    ? `${paket?.name || 'Planınız'} ${etiket} içermiyor.`
    : `${donemSozu(kova.period)} ${etiket} hakkınız doldu (${kullanilan}/${limit}).`
      + (kova.period === 'MONTHLY' ? ' Yeni hak bir sonraki fatura döneminde açılır.' : '')
      + (kovaAdi === 'manualScans' ? ' Rakip karşılaştırması da aynı haktan düşer.' : '');
  return {
    mesaj,
    alanlar: {
      /* ⚠️ SÖZLEŞME (panel): `kapatan:'KOTA'` → "planınızı yükseltin" YAZMA, kalan
         hakkı ve yenilenme dönemini göster. 403'teki `kapatan:'PAKET'|'KADEME'`
         ile aynı alan adı, üç dal tek yerden okunsun. */
      kapatan: limit === 0 ? 'PAKET' : 'KOTA',
      feature: kovaAdi,
      featureLabel: etiket,
      limit,
      used: kullanilan,
      remaining: Math.max(0, limit - kullanilan),
      period: kova.period || null,
      periodKey: kova.periodKey || null,
      packageId: usage?.packageId || null,
      packageName: paket?.name || null,
    },
  };
}

export function usageGuard(operation, options = {}) {
  return async function enforceUsage(req, res, next) {
    try {
      if (req.user?.role === 'ADMIN') return next();
      const workspaceId = req.user?.workspaceId;
      if (!workspaceId) return next(new AppError('Workspace bulunamadı.', 403));

      const reason = typeof options.reason === 'function'
        ? options.reason(req)
        : (options.reason || `${operation}:${req.method}:${rotaKalibi(req)}`);
      const reservation = await reserveUsage({
        workspaceId,
        operation,
        reason,
        tenantId: typeof options.tenantId === 'function' ? options.tenantId(req) : null,
      });
      if (!reservation) {
        const usage = await getWorkspaceUsage(workspaceId);
        const { mesaj, alanlar } = kotaDolduAyrintisi(operation, usage);
        return next(new AppError(mesaj, 402, {
          operation,
          // ⚠️ `usage` AYNEN duruyor: mevcut panel/testler bu alanı okuyor.
          usage,
          ...alanlar,
        }));
      }
      req.usageReservation = reservation;
      return next();
    } catch (err) {
      return next(err);
    }
  };
}

export default { usageGuard, kotaDolduAyrintisi };
