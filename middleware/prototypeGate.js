/**
 * Prototip kapısı — tasarım prototipleri YALNIZ LOKALDE servis edilir.
 *
 * 08-02, kullanıcı isteği: "kaldır hepsini canlıdan · sadece lokal host".
 * `public/` altındaki `prototype-*` dosyaları (prototype-story/answer/loop.html,
 * prototype-story.js, prototype-answer.js, prototype-panel-demo.html) canlıda
 * herkese açık URL'lerdi — `noindex` etiketliydiler ama adresi bilen erişebiliyordu.
 *
 * ⚠️ DOSYALAR SİLİNMEDİ: iterasyon lokalde sürüyor. Bu kapı yalnız PROD'da 404 döner.
 * Tamamen kaldırmak istenirse `public/prototype-*` silinir ve bu middleware kalkar
 * (git geçmişinden geri alınabilir).
 *
 * ⚠️ MONTAJ SIRASI ŞART: `express.static`'ten ÖNCE. Sonra takılırsa statik katman
 * dosyayı zaten göndermiş olur ve kapı hiçbir şey yapmaz.
 */

/**
 * @param {string} nodeEnv - çalışma ortamı (env.NODE_ENV)
 * @returns {(req, res, next) => void}
 */
export function createPrototypeGate(nodeEnv) {
  const blocked = nodeEnv === 'production';
  return function prototypeGate(req, res, next) {
    // `req.path` sorgu dizesini içermez; yol ayracından hemen sonra "prototype-"
    // ile başlayan HER şey (html, js, gelecekteki varlıklar) kapsanır.
    if (blocked && /^\/prototype-/.test(req.path || '')) {
      return res.status(404).end();
    }
    return next();
  };
}

export default createPrototypeGate;
