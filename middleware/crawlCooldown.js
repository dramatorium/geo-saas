/**
 * Teknik SEO taraması için tenant başına bekleme süresi.
 *
 * ⚠️ NEDEN VAR: "Yeniden tara" 08-14'te CLIENT'e açıldı (öncesinde uç ADMIN-only
 *    olduğu için ödeme yapan her müşteride 403 dönüyordu ve teknik SEO verisini
 *    tazeleyen BAŞKA hiçbir yol yok, haftalık ajan bu taramayı çalıştırmıyor).
 *    Tarama ücretli API kullanmıyor ama müşterinin KENDİ sitesine ≤12 sayfa +
 *    ≤40 link isteği atıyor. Rota limitleyicisi (30/dk) tek başına dakikada
 *    yüzlerce dış isteğe izin verirdi; asıl fren tenant başına bu bekleme.
 *
 * ⚠️⚠️ BEKLEME ARTIK TARAMANIN SONUCUNDAN BAĞIMSIZ (08-14 ikinci tur bulgusu).
 *    Eskiden yalnız `TechnicalCrawl` satırına bakıyordu ve o satır tarama
 *    BİTİNCE yazılıyor:
 *      (a) hata yolunda satır hiç yazılmadığı için bekleme HİÇ kurulmuyordu,
 *      (b) ilk tarama sürerken (saniyeler) gelen istekler de kapıdan geçiyordu,
 *          yani 30/dk limitleyicisiyle dakikada ~1500 dış istek mümkündü.
 *    `crawlTenantSite` artık taramaya BAŞLARKEN `Tenant.technicalCrawlAttemptAt`
 *    damgasını yazıyor; kapı iki kaynağın DAHA YENİSİNE bakıyor (damga + son
 *    yazılmış tarama), böylece damgadan önceki eski taramalar da sayılıyor.
 * ⚠️⚠️ YARIŞ PENCERESİ KAPANDI (08-14 üçüncü tur): kapı artık "oku, karar ver"
 *    değil "ATOMİK TALEP ET". Damgayı `updateMany` ile koşullu yazıyoruz ve
 *    yalnız `count === 1` dönen istek geçiyor; aynı milisaniyede gelen ikinci
 *    istek 0 alıp 429'a düşüyor (rezervasyon geçişlerindeki `count === 1`
 *    kalıbının aynısı). Öncesinde iki istek de damga yazılmadan okuduğu için
 *    ikisi de tarıyordu.
 * ⚠️ Talep, tarama BAŞLAMADAN yazılıyor; bu kapı zincirin SON halkası
 *    (`routes/insights.js` → tenantWriteLimiter → requireCrawlCooldown →
 *    handler), yani talebi alıp sonra başka bir kapıya takılıp beklemeyi boşa
 *    harcama durumu yok. Yeni bir middleware eklersen ONDAN SONRA gelmeli.
 * ⚠️ Kuyruğa alma HÂLÂ YAPILMADI: uç taramayı istek içinde senkron koşuyor
 *    (≤12 sayfa, saniyeler). Kuyruğa taşımak yanıtı 202 + iş kimliğine çevirir,
 *    yani panel sözleşmesini değiştirir; ayrı iş olarak duruyor.
 * ⚠️ ADMIN muaf: destek sırasında operatörün arka arkaya tarama koşturması gerekir.
 *    ⚠️⚠️ Muafiyet TEK BAŞINA yetmiyordu (08-14 kapanış denetimi): kapı ADMIN'i
 *       atlıyor ama `crawlTenantSite` damgayı koşulsuz yazıyordu, yani destek
 *       sırasında koşturulan tarama MÜŞTERİYİ 10 dakika kilitliyordu. Damga artık
 *       tetikleyene bağlı (`crawlTenantSite(..., { damgaYaz })`).
 * ⚠️⚠️ ADRESİ OLMAYAN TENANT DAMGA TALEP ETMEZ (08-14 kapanış denetimi). Eskiden
 *    kapı damgayı handler'dan ÖNCE atomik olarak alıyordu, handler ise "adres yok"
 *    diye 409 fırlatıyordu ve damga yerinde kalıyordu: panel "Site adresini Kurulum
 *    ekranından ekleyip tekrar dene." diyor, kullanıcı adresi ekleyip basınca
 *    429 "10 dakika sonra" yiyordu. Panel önce bir şey yapmasını söyleyip sonra
 *    engelliyordu. Adres boşken beklemeyi HİÇ değerlendirmiyoruz (429 yerine dürüst
 *    409): o yolda dış istek yok, `crawlTenantSite` HTTP'ye çıkmadan önce adrese
 *    bakıp dönüyor; kalan maliyet 1-2 DB okuması ve onu rota limitleyicisi (30/dk)
 *    zaten frenliyor.
 */

import prisma from '../services/db/prisma.js';
import { AppError } from './errorHandler.js';

export const CRAWL_COOLDOWN_MINUTES = 10;

export function requireCrawlCooldown({ minutes = CRAWL_COOLDOWN_MINUTES, db = prisma } = {}) {
  return async function crawlCooldown(req, res, next) {
    try {
      if (req.user?.role === 'ADMIN') return next();
      const tenantId = req.params?.tenantId;
      if (!tenantId) return next();
      const [tenant, last] = await Promise.all([
        db.tenant.findUnique({
          where: { id: tenantId },
          // ⚠️ `url` bilerek çekiliyor: adres boşsa damga TALEP EDİLMEYECEK (yukarıdaki not).
          //    Alan şemada `String` (nullable değil), yani tek gerçek hâl boş dize.
          select: { id: true, url: true, technicalCrawlAttemptAt: true },
        }),
        // competitorId: null → yalnız tenant'ın KENDİ taraması (rakip crawl'ı ayrı uç).
        db.technicalCrawl.findFirst({
          where: { tenantId, competitorId: null },
          orderBy: { checkedAt: 'desc' },
        }),
      ]);
      /* Adres yok: kapı hiç karar vermiyor, handler 409 TECHNICAL_CRAWL_NO_URL versin.
         Bekleme kontrolünden de ÖNCE, çünkü "adresi ekle" diyen ekrana 429 döndürmek
         kullanıcıyı yapması söylenen şeyi yaparken engelliyor. */
      if (tenant && !String(tenant.url || '').trim()) return next();
      const zamanlar = [tenant?.technicalCrawlAttemptAt, last?.checkedAt]
        .map((value) => (value ? new Date(value).getTime() : 0))
        .filter((value) => Number.isFinite(value) && value > 0);
      const lastAt = zamanlar.length ? Math.max(...zamanlar) : 0;
      const windowMs = minutes * 60 * 1000;
      const simdi = Date.now();
      /* ⚠️ MESAJ KİŞİSİZ: pencere KULLANICIYA değil SİTEYE ait. Taramayı aynı
         workspace'teki başka bir kullanıcı ya da destek sırasında operatör de
         tetiklemiş olabilir; "az önce çalıştırdınız" demek destek konuşmasında
         müşteriyi yanıltıyordu (08-14 kapanış denetimi). */
      const reddet = (kalanMs) => {
        const kalanDk = Math.max(1, Math.ceil(kalanMs / 60000));
        res.setHeader('Retry-After', String(Math.max(1, Math.ceil(kalanMs / 1000))));
        return next(new AppError(
          `Bu site için teknik tarama en fazla ${minutes} dakikada bir çalıştırılabilir; `
          + `son tarama ekipten biri ya da destek tarafından da başlatılmış olabilir. `
          + `${kalanDk} dakika sonra tekrar deneyin.`,
          429,
          { code: 'CRAWL_COOLDOWN', retryAfterMinutes: kalanDk },
        ));
      };
      if (lastAt && simdi - lastAt < windowMs) return reddet(windowMs - (simdi - lastAt));
      // Tenant kaydı yoksa karar bu kapının işi değil; handler 404 versin.
      if (!tenant) return next();

      /* ATOMİK TALEP: damgayı koşullu yaz. İki dal ayrı çünkü `null` (hiç
         taranmamış) ile "eski damga" tek `where` ile ifade edilemiyor (OR'suz
         kalması bilinçli: sahte Prisma'da OR yok ve bu kapı testte koşuyor).
         Aynı anda gelen ikinci istek her iki dalda da 0 alır. */
      const cutoff = new Date(simdi - windowMs);
      const damga = new Date(simdi);
      let talep = await db.tenant.updateMany({
        where: { id: tenantId, technicalCrawlAttemptAt: { lt: cutoff } },
        data: { technicalCrawlAttemptAt: damga },
      });
      if (!talep?.count) {
        talep = await db.tenant.updateMany({
          where: { id: tenantId, technicalCrawlAttemptAt: null },
          data: { technicalCrawlAttemptAt: damga },
        });
      }
      if (!talep?.count) {
        // Talebi başkası aldı (aynı milisaniye) ya da damga arada tazelendi.
        const guncel = await db.tenant.findUnique({
          where: { id: tenantId },
          select: { technicalCrawlAttemptAt: true },
        });
        const damgaMs = guncel?.technicalCrawlAttemptAt
          ? new Date(guncel.technicalCrawlAttemptAt).getTime()
          : simdi;
        return reddet(Math.max(1000, windowMs - (Date.now() - damgaMs)));
      }
      return next();
    } catch (err) {
      return next(err);
    }
  };
}

export default { requireCrawlCooldown, CRAWL_COOLDOWN_MINUTES };
