/**
 * İZLEM BAĞLAMI — HTTP kapısı.
 *
 * Her isteğe bir izlem kimliği veriyor ve o kimliği yanıt başlığında geri
 * bildiriyor. Bağlamın nasıl taşındığı ve neden `AsyncLocalStorage` seçildiği
 * `services/observability/izlem.js` başında yazılı.
 *
 * ⚠️⚠️ EN ÜSTE MONTE EDİLMELİ. Bu middleware'den ÖNCE çalışan hiçbir şey
 *    (gövde ayrıştırma hatası, CORS reddi, güvenlik başlığı) bağlam görmez,
 *    yani o hatalar izlem kimliksiz loglanır ve tam da en çok arandıkları anda
 *    zincire bağlanamazlar.
 *
 * ⚠️ Yanıt başlığı `X-Request-Id`: kullanıcı bir hata bildirdiğinde ondan tek
 *    isteyeceğimiz şey bu kimlik oluyor; loglarda tek grep'le zincirin tamamı
 *    çıkıyor.
 */

import { izlemIle, izlemKimligiUret, kimlikTemizle, traceparentCoz } from '../services/observability/izlem.js';
import { maskeliUrl } from '../services/observability/urlMask.js';

/** Gelen istekten kimlik çıkar; yoksa/geçersizse yeni üret. */
export function gelenKimlik(req) {
  /* ⚠️ SIRA ÖNEMLİ: W3C `traceparent` standardı, `x-request-id` ise yaygın
     pratik. Standart olan öncelikli ki ileride bir OTel bileşeni araya
     girdiğinde zincir kopmasın. */
  const wc = traceparentCoz(req?.headers?.traceparent);
  if (wc) return wc;
  const xr = kimlikTemizle(req?.headers?.['x-request-id']);
  if (xr) return xr;
  return izlemKimligiUret();
}

/**
 * ⚠️⚠️ DIŞARIDAN GELEN KİMLİK DOĞRULANMADAN KABUL EDİLMİYOR. Bu değer her log
 *    satırına yazılıyor; süzülmezse içine satır sonu ya da JSON kaçışı konarak
 *    LOG ENJEKSİYONU yapılabilir (uydurma kayıt üretme, gerçek kaydı gizleme,
 *    toplayıcıyı bozma). `kimlikTemizle` yalnız hex kabul ediyor; geçersiz
 *    başlık sessizce YOK SAYILIYOR ve yenisi üretiliyor, istek reddedilmiyor
 *    (kötü bir başlık yüzünden gerçek kullanıcıyı düşürmenin anlamı yok).
 */
export function izlemBaglami(req, res, next) {
  const izlemId = gelenKimlik(req);
  res.setHeader('X-Request-Id', izlemId);
  /* ⚠️⚠️ YOL MASKELİ YAZILIYOR (2026-08-22 denetim bulgusu). Ham yazılıyordu ve
     `services/logger.js` bağlamın HER alanını HER log satırına kopyaladığı
     için sorgu dizesindeki sırlar bütün seviyelere sızıyordu. Ölçüldü, tek
     istek içinde iki satır:
       logger.info  yol=/api/v1/gsc/oauth/callback?code=4%2F0AX4…&state=eyJhbGci…
       logger.error yol=/api/v1/gsc/oauth/callback?code=***&state=***
     Yani `urlMask` savunması YALNIZ errorHandler satırında vardı; hacmin
     tamamı olan `logger.info/warn` satırları korumasızdı. Gerçek uçlar:
     `/api/v1/gsc/oauth/callback` ve `/api/auth/google/callback` (ikisi de aynı
     istek içinde `logger.info` atıyor), ayrıca `?token=` taşıyan doğrulama,
     şifre sıfırlama ve davet yolları.
     ⚠️ Bu, `services/observability/urlMask.js` başında 08-14'te kaydedilen
        sınıfın AYNISI: "savunma gerçekte yoktu, tek bir yerde vardı". Tek
        noktada maskelemek yetmiyor, sızdıran alan kaynağında maskelenmeli. */
  const yol = maskeliUrl(req?.originalUrl || req?.url || null);
  izlemIle({ izlemId, kaynak: 'http', yol, yontem: req?.method || null }, () => {
    /* ⚠️ `req.izlemId` de yazılıyor: hata işleyicileri ve yanıt gövdesine kimlik
       koymak isteyen yerler `AsyncLocalStorage`a bakmak zorunda kalmasın. */
    req.izlemId = izlemId;
    next();
  });
}

export default izlemBaglami;
