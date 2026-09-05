/**
 * MÜNAZARA KOŞUMU — kırmızı takımı ve sentetik kitleyi GERÇEKTEN çağıran halka.
 *
 * ⚠️⚠️ NEDEN VAR (ölçüldü): `munazaraYurut` ve `kitleElestirmeni` yazılmıştı ama
 *    kod tabanında HİÇBİR ÇAĞIRANI YOKTU. Bu depoda üç kez yakalanan sınıfın
 *    aynısı: "kod pakette var" ile "kod çağrılıyor" ayrı şeyler. Bu dosya o
 *    boşluğu kapatıyor.
 *
 * ⚠️⚠️ AYRI BİR AJANLAR-ARASI KUYRUK AÇILMADI, BİLEREK. Münazara bir ajan
 *    koşumunun İÇİNDE, süreç içi çağrılarla dönüyor; her tur bir kuyruk mesajı
 *    olsaydı elde edilen tek şey durum yönetimi ve gecikme olurdu. Kuyruk
 *    entegrasyonu ZATEN var ve doğru yerde: münazaranın KENDİSİ bir `AGENT_RUN`
 *    işi, yani bütçe tavanı, durdurma anahtarı, maliyet kaydı ve zaman aşımı
 *    bedava geliyor. İkinci bir kuyruk, "aynı işi yapan ikinci sistem" olurdu.
 *
 * ⚠️⚠️ VARSAYILAN KAPALI. Her taslakta iki LLM eleştirmeni çalıştırmak her
 *    taslakta para demek; açılış `KIRMIZI_TAKIM` bayrağıyla kademeli.
 */

import prisma from '../db/prisma.js';
import { AppError } from '../../middleware/errorHandler.js';
import { munazaraYurut, kirmiziTakimIstemi, supheleriAyikla, SONUCLAR } from './munazara.js';
import { kitleElestirmeni } from '../audience/ikiz.js';
import { validateRevision } from '../studio/validationRunner.js';
import { bayrakAcik, BAYRAKLAR } from '../ozellikBayragi.js';
import logger from '../logger.js';

/**
 * İki eleştirmeni tek `elestir` sözleşmesinde birleştirir.
 *
 * ⚠️⚠️ ŞÜPHELER BİRLEŞTİRİLİYOR, HÜKÜMLER DEĞİL. İkisi de yalnız şüphe
 *    yükseltiyor; hiçbiri diğerini temize çıkaramıyor. Bir eleştirmenin
 *    sessizliği, diğerinin bulgusunu SİLMİYOR.
 *
 * ⚠️ Bir eleştirmen düşerse diğeri sürüyor ama sessizce "temiz" sayılmıyor:
 *    `olculemeyenElestirmen` sayısı raporda.
 */
export function birlesikElestirmen({ kirmiziFn = null, kitleFn = null } = {}) {
  return async function elestir(girdi) {
    const supheler = [];
    let olculemeyen = 0;

    if (kirmiziFn) {
      try {
        supheler.push(...supheleriAyikla(await kirmiziFn(girdi)));
      } catch (err) {
        olculemeyen += 1;
        logger.warn('[munazara] kırmızı takım çalışmadı', { error: err?.message });
      }
    }
    if (kitleFn) {
      try {
        const r = await kitleFn(girdi);
        supheler.push(...(r?.supheler || []));
        olculemeyen += r?.olculemeyenPersona ? 1 : 0;
      } catch (err) {
        olculemeyen += 1;
        logger.warn('[munazara] sentetik kitle çalışmadı', { error: err?.message });
      }
    }

    /* ⚠️⚠️ HİÇ ELEŞTİRMEN ÇALIŞMADIYSA FIRLATIYOR, boş şüphe listesi DÖNMÜYOR.
       Boş liste `munazaraYurut` tarafında "temiz" diye okunurdu; oysa gerçek
       "ölçemedik" ve o durum `OLCULEMEDI` olarak insana gitmeli. */
    if (olculemeyen && !supheler.length && olculemeyen >= (kirmiziFn ? 1 : 0) + (kitleFn ? 1 : 0)) {
      const e = new Error('hiçbir eleştirmen çalışmadı');
      e.kod = 'CRITICS_UNAVAILABLE';
      throw e;
    }
    return { supheler, olculemeyenElestirmen: olculemeyen };
  };
}

/**
 * Bir revizyon için münazarayı yürütür ve raporu KAYDEDER.
 *
 * ⚠️⚠️ DETERMİNİSTİK DOĞRULAYICI BAĞLAYICI ve HER TURDA ÇALIŞIYOR
 *    (`validateRevision`). Münazara onun yerine geçmiyor, üstüne biniyor.
 *
 * ⚠️ Rapor `munazaraRaporu` kolonuna yazılıyor; `validationReport`a DEĞİL.
 *    "Makine ölçtü" ile "model sezdi" tek kaba atılamaz.
 */
export async function revizyonMunazarasi({
  tenantId, revisionId, workspaceId = null,
  kirmiziFn = null, kitleCagirFn = null, dogrulaFn = null,
  /* ⚠️ Enjekte edilebilir: `config/env.js` açılışta bir kez okunup donuyor,
     yani testler `process.env`i sonradan değiştirerek bayrağı açamıyor.
     Üretimde varsayılan yine gerçek bayrak kapısı. */
  bayrakFn = bayrakAcik,
  db = prisma,
} = {}) {
  if (!tenantId || !revisionId) throw new AppError('tenantId ve revisionId zorunlu.', 400);

  const revizyon = await db.contentRevision.findFirst({ where: { id: revisionId, tenantId } });
  if (!revizyon) throw new AppError('Revizyon bulunamadı.', 404);

  /* ⚠️ BAYRAK KAPALIYSA HİÇ ÇALIŞMIYOR ve bu SESSİZ DEĞİL: çağıran neden
     çalışmadığını görüyor. Sessizce "temiz" yazmak, yapılmamış bir incelemeyi
     yapılmış göstermek olurdu. */
  if (!bayrakFn(BAYRAKLAR.KIRMIZI_TAKIM, workspaceId)) {
    return { calisti: false, sebep: 'BAYRAK_KAPALI', rapor: null };
  }

  const metin = [revizyon.seo?.title, revizyon.seo?.metaDescription, revizyon.bodyHtml]
    .filter(Boolean).join('\n');

  const elestir = birlesikElestirmen({
    kirmiziFn,
    kitleFn: kitleCagirFn ? kitleElestirmeni(kitleCagirFn) : null,
  });

  const sonuc = await munazaraYurut({
    dogrula: dogrulaFn || (async () => {
      const r = await validateRevision({ tenantId, revisionId, applyFixes: false });
      return { passed: r?.passed !== false, issues: r?.report?.issues || [] };
    }),
    /* ⚠️ Tek tur: üretici tarafı (taslağı şüphelere göre yeniden yazmak) ayrı
       bir ürün kararı ve bugün bağlı değil. Turu artırmak, düzeltmeyen bir
       üreticiyle aynı şüpheleri tekrar tekrar üretmek olurdu. */
    uret: async () => ({ metin, olgular: [] }),
    elestir,
    tur: 1,
  });

  const rapor = {
    sonuc: sonuc.sonuc,
    insanaGitmeli: sonuc.insanaGitmeli,
    supheler: sonuc.supheler,
    kusurlar: sonuc.kusurlar,
    an: new Date().toISOString(),
  };
  await db.contentRevision.updateMany({ where: { id: revisionId, tenantId }, data: { munazaraRaporu: rapor } });

  return { calisti: true, sebep: null, rapor };
}

export { SONUCLAR, kirmiziTakimIstemi };
export default { revizyonMunazarasi, birlesikElestirmen, SONUCLAR };
