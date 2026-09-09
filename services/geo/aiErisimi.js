/**
 * AI ERİŞİM DENETİMİ: motor sayfayı OKUYABİLİYOR MU.
 *
 * ⚠️⚠️ NEDEN VAR (2026-09-10). Denetim bugüne kadar yalnız SAYFANIN İÇİNİ
 *    ölçüyordu (şema derinliği, okunabilirlik, netlik). Ama bir site yapısal
 *    olarak kusursuz olup robots.txt'te GPTBot'u engelliyorsa motor sayfayı
 *    hiç okumuyor; skor 90 olsa da görünürlük sıfır. Bu blok o kapıyı ölçüyor.
 *
 * ⚠️⚠️ SKORA KARIŞMIYOR, BİLEREK. `globalScore` yapısal hazırlığı ölçüyor ve
 *    geçmiş taramalarla KIYASLANABİLİR olmak zorunda; ağırlıklara yeni bir
 *    bileşen eklemek her eski ölçümü kıyaslanamaz kılardı (bu depoda aynı
 *    tuzak motor-seti değişiminde yaşandı). Erişim AYRI bir blok olarak
 *    dönüyor ve kritik engel varsa çağıran taraf onu skorun ÖNÜNE koyabiliyor.
 *
 * ⚠️ ÜÇ SORU, ÜÇ AYRI DOSYA, HEPSİ İSTEĞE BAĞLI:
 *      robots.txt → cevap motoru botları engellenmiş mi (ASIL soru)
 *      llms.txt   → motorlara özet/yönlendirme dosyası var mı
 *      sitemap    → keşif dosyası var mı
 *    İkisi eksik olabilir ve bu bir ARIZA değil; yalnız engel `engel`
 *    seviyesinde raporlanıyor, diğer ikisi `bilgi`.
 *
 * ⚠️ HİÇBİR ÇEKME ZORUNLU DEĞİL: üçü paralel, kısa zaman aşımlı ve hata
 *    yutuluyor. Denetim ucunun ana işi sayfayı skorlamak; yardımcı bir dosya
 *    çekilemedi diye tüm yanıtı düşürmek korumanın kendisinden pahalı
 *    (aynı fail-open gerekçesi `saglayiciFreni.js` ve `jetonButcesi.js`te).
 *
 * ⚠️ SSRF: `origin` ÇAĞIRANIN ZATEN DOĞRULADIĞI adresten türetiliyor
 *    (`assertPublicHttpUrl`) ve çekmeler `safeGet` üstünden gidiyor.
 */

import { safeGet, FETCH_LIMITS } from '../ssrfGuard.js';
import { denetleOriginRobots } from '../seo/robotsAudit.js';

/** Yardımcı dosya çekme tavanı (ms). robots'unki modülünün kendi içinde. */
const YARDIMCI_ZAMAN_ASIMI = 6000;

/** Bir dosya var mı: 2xx + boş olmayan gövde. Hata = "bilinmiyor", `null`. */
async function dosyaVarMi(url, { fetchFn } = {}) {
  try {
    const get =
      fetchFn ||
      ((u) =>
        safeGet(u, {
          timeout: YARDIMCI_ZAMAN_ASIMI,
          responseType: 'text',
          validateStatus: () => true,
          maxContentLength: FETCH_LIMITS.ROBOTS_TXT,
        }));
    const res = await get(url);
    const status = res?.status ?? 200;
    const body = typeof res?.data === 'string' ? res.data : typeof res === 'string' ? res : '';
    if (status >= 400) return { var: false, boyut: 0 };
    const govde = body.trim();
    return { var: govde.length > 0, boyut: govde.length };
  } catch {
    return null; // okunamadı: "yok" DEĞİL
  }
}

/**
 * @param {string} siteUrl doğrulanmış http(s) adresi
 * @returns {Promise<{applicable:boolean, robotsBulundu:boolean|null, aiEngeli:object,
 *   llmsTxt:object|null, sitemap:object|null, bulgular:Array, recommendations:string[], source:string}>}
 */
export async function aiErisiminiDenetle(siteUrl, { fetchFn } = {}) {
  let origin;
  try {
    origin = new URL(/^https?:\/\//i.test(siteUrl) ? siteUrl : `https://${siteUrl}`).origin;
  } catch {
    return {
      applicable: false,
      robotsBulundu: null,
      aiEngeli: { sorunVar: false, engellenen: [], kritikEngelSayisi: 0 },
      llmsTxt: null,
      sitemap: null,
      bulgular: [],
      recommendations: [],
      source: 'adres-cozulemedi',
    };
  }

  const [robots, llms, sitemap] = await Promise.all([
    denetleOriginRobots(origin, fetchFn ? { fetchFn } : {}),
    dosyaVarMi(`${origin}/llms.txt`, { fetchFn }),
    dosyaVarMi(`${origin}/sitemap.xml`, { fetchFn }),
  ]);

  const bulgular = [];
  const recommendations = [];

  const okunamadi = Boolean(robots?.skipped);
  const engellenen = Array.isArray(robots?.blocked) ? robots.blocked : [];
  const kritik = engellenen.filter((b) => b.critical);

  if (okunamadi) {
    /* ⚠️ "Okunamadı" ile "engel yok" AYNI ŞEY DEĞİL ve karıştırılmamalı:
       robots'a ulaşamadığımız hâlde "sorun yok" demek ölçmediğimiz bir şeyi
       ilan etmek olurdu. */
    bulgular.push({ seviye: 'bilgi', mesaj: 'robots.txt okunamadı; AI bot erişimi ölçülemedi.' });
  } else if (kritik.length) {
    bulgular.push({
      seviye: 'engel',
      mesaj: `robots.txt cevap motoru botlarını engelliyor: ${kritik.map((b) => b.label).join(', ')}. Bu dosya düzelmeden sayfa içi iyileştirmelerin karşılığı yok.`,
    });
    recommendations.push(...(robots.recommendations || []));
  } else if (robots?.robotsFound) {
    bulgular.push({ seviye: 'bilgi', mesaj: 'robots.txt cevap motoru botlarını engellemiyor.' });
  } else {
    bulgular.push({ seviye: 'bilgi', mesaj: 'robots.txt yok; tüm botlara açık.' });
  }

  if (llms === null) {
    bulgular.push({ seviye: 'bilgi', mesaj: 'llms.txt okunamadı.' });
  } else if (!llms.var) {
    bulgular.push({ seviye: 'uyari', mesaj: 'llms.txt yok. Motorlara markanı tanıtan özet dosya eklenebilir.' });
    recommendations.push('Sitenin köküne llms.txt ekleyin: markayı, hizmetleri ve önemli sayfaları düz metinle özetler.');
  } else {
    bulgular.push({ seviye: 'bilgi', mesaj: `llms.txt var (${llms.boyut} karakter).` });
  }

  if (sitemap === null) {
    bulgular.push({ seviye: 'bilgi', mesaj: 'sitemap.xml okunamadı.' });
  } else if (!sitemap.var) {
    bulgular.push({ seviye: 'uyari', mesaj: 'sitemap.xml yok. Keşif dosyası olmadan yeni sayfalar geç bulunuyor.' });
    recommendations.push('sitemap.xml yayınlayın ve robots.txt içinden gösterin.');
  } else {
    bulgular.push({ seviye: 'bilgi', mesaj: 'sitemap.xml var.' });
  }

  return {
    applicable: true,
    robotsBulundu: okunamadi ? null : Boolean(robots?.robotsFound),
    aiEngeli: {
      sorunVar: kritik.length > 0,
      kritikEngelSayisi: kritik.length,
      engellenen: engellenen.map((b) => ({ bot: b.label, kritik: b.critical, joker: b.viaWildcard })),
      olculebildi: !okunamadi,
    },
    llmsTxt: llms,
    sitemap,
    bulgular,
    recommendations,
    source: okunamadi ? 'kismi' : 'canli',
  };
}

export default { aiErisiminiDenetle };
