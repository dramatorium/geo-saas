/**
 * AGI besleme HTTP sınırı.
 *
 * ⚠️⚠️ BU UÇ KAMUYA AÇIK, BİLEREK ve gerekçesi dar: beslemenin içeriği
 *    müşterinin KENDİ SİTESİNDE ZATEN YAYINLANMIŞ bilgi (kimlik, hizmet,
 *    fiyat, şart, SSS). Dışarıdaki bir AI ajanının markayla iş yapabilmesi
 *    için o bilgiyi okuyabilmesi gerekiyor; anahtar arkasına koymak, ucun
 *    varlık sebebini ortadan kaldırırdı.
 *    ⚠️ Aynı gerekçe STRATEJİ HAFIZASI için GEÇERLİ DEĞİL ve o veri beslemeye
 *       hiç girmiyor (`services/agi/ragBesleme.js` beyaz listesi).
 *
 * ⚠️ SIRALAMA: `edgeLimiter` kullanılıyor (kimliksiz, IP bazlı). Uç ücretli bir
 *    kaynak tüketmiyor (yalnız iki DB okuması) ama kamuya açık her uç gibi
 *    sınırlanmak zorunda.
 *
 * ⚠️ OLMAYAN KİRACI 404: "boş besleme" dönmek, var olmayan bir markayı var
 *    gibi göstermek olurdu.
 */

import { ragBeslemesi } from '../services/agi/ragBesleme.js';

/** GET /api/v1/rag-feed/:tenantId */
export async function ragFeedHandler(req, res) {
  const besleme = await ragBeslemesi({ tenantId: req.params.tenantId });
  if (!besleme) return res.status(404).json({ error: true, message: 'Bu adreste yayımlanmış bir marka beslemesi yok.' });

  /* ⚠️ ÖNBELLEK KISA: besleme veritabanından canlı besleniyor ve "gerçek zamanlı
     ground truth" iddiası uzun önbellekle çelişirdi. 60 saniye, kaynağı
     yormadan tazeliği koruyan pencere. */
  res.setHeader('Cache-Control', 'public, max-age=60');
  res.setHeader('X-Robots-Tag', 'noindex');
  return res.status(200).json(besleme);
}

export default { ragFeedHandler };
