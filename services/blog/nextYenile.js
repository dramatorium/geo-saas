/**
 * Yayınlanan yazıyı Next tarafında anında tazeler (on-demand revalidation).
 *
 * ⚠️⚠️ NEDEN GEREKLİ: blog sayfaları STATİK kalmaya devam ediyor (hız için) ve
 *    Next onları önbellekte tutuyor. Bu çağrı olmasaydı panelden "Yayınla"
 *    denilen yazı, önbellek süresi dolana kadar sitede GÖRÜNMEZDİ. Kullanıcı
 *    açısından belirtisi "yayınladım ama sitede yok" olurdu, yani sessiz.
 *
 * ⚠️ ALTERNATİF REDDEDİLDİ: sayfaları tamamen dinamik yapmak. O zaman blogun
 *    her ziyareti veritabanına düşerdi; pazarlama sayfası için gereksiz yavaşlık.
 *
 * ⚠️⚠️ HATA YUTULUYOR, BİLEREK. Tazeleme başarısız olursa yazı yine de
 *    KAYDEDİLMİŞ olur; panelin "yayınlandı" demesi doğru kalır, yalnız site
 *    kopyası birkaç dakika bayat kalır (önbellek süresi dolunca kendiliğinden
 *    düzelir). Burada `throw` etmek yayınlamayı tümden başarısız gösterirdi ve
 *    kullanıcı aynı yazıyı tekrar tekrar yayınlamaya çalışırdı.
 *    ⚠️ Ama SESSİZ DEĞİL: başarısızlık loglanıyor.
 */
import env from '../../config/env.js';
import logger from '../logger.js';

/* Next'in yenileme ucu. Aynı ağdaki landing konteyneri; dışarı açık değil. */
const TABAN = process.env.NEXT_ORIGIN || 'http://landing:3100';

/**
 * @param {string[]} dilimler Blog yazısı adresleri (`/blog/<dilim>` üretiliyor).
 * @param {string[]} ekYollar Doğrudan verilen yollar (örn. `/degisiklikler`).
 *
 * ⚠️ İKİNCİ PARAMETRE 08-16'DA EKLENDİ: güncellemeler (changelog) de panelden
 *    yazılmaya başlayınca `/degisiklikler` sayfasının da tazelenmesi gerekti.
 *    Blog dilimleriyle aynı listeye koymak yanlış olurdu, o liste `/blog/`
 *    öneki alıyor.
 */
export async function yeniden(dilimler = [], ekYollar = []) {
  const gizli = env.REVALIDATE_SECRET || process.env.REVALIDATE_SECRET;
  if (!gizli) {
    /* ⚠️ Anahtar yoksa tazeleme YAPILMIYOR ve bu bir hata değil: yerel
       geliştirmede Next ayakta olmayabilir. Ama uyarı basılıyor, yoksa
       "yayınladım görünmüyor" sessiz bir bilmeceye dönerdi. */
    logger.warn('[blog] REVALIDATE_SECRET yok, Next tazelemesi atlandı', { dilimler });
    return false;
  }
  /* Blog dilimi verilmediyse `/blog` listesini de tazelemeye gerek yok:
     changelog yayınlarken blogun önbelleğini boşuna düşürmeyelim. */
  const blogYollari = dilimler.filter(Boolean).length
    ? ['/blog', ...dilimler.filter(Boolean).map((d) => `/blog/${d}`)]
    : [];
  const yollar = [...blogYollari, ...ekYollar.filter(Boolean)];
  if (!yollar.length) return false;
  try {
    const yanit = await fetch(`${TABAN}/api/yenile`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-yenile-anahtari': gizli },
      body: JSON.stringify({ yollar }),
      signal: AbortSignal.timeout(8000),
    });
    if (!yanit.ok) {
      logger.warn('[blog] Next tazelemesi reddetti', { durum: yanit.status, yollar });
      return false;
    }
    return true;
  } catch (err) {
    logger.warn('[blog] Next tazelemesi başarısız', { hata: err?.message, yollar });
    return false;
  }
}
