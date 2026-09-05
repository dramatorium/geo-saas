/**
 * KOD AJANININ GÜVENLİK ZARFI — hangi dosyaya dokunabilir, hangisine asla.
 *
 * ⚠️⚠️ BEYAZ LİSTE, KARA LİSTE DEĞİL. "Tehlikelileri ele" yaklaşımı, yarın
 *    eklenecek bir dosya türünü sessizce izinli yapardı. İzinli olmayan her yol
 *    reddediliyor.
 *
 * ⚠️⚠️ SIR DOSYALARI AYRICA VE AÇIKÇA YASAK. Beyaz liste zaten yeterli olmalı
 *    ama görev tanımının değişmez maddesi "Coding Agent secret okuyamaz" ve bu
 *    kadar önemli bir kural iki katmanla korunmalı: beyaz liste bir gün
 *    genişletilirse ikinci kapı hâlâ duruyor.
 *
 * ⚠️ YOL NORMALİZE EDİLİYOR: `a/../.env` gibi bir yol beyaz listeyi aşamaz.
 */

/** Kod ajanının değiştirebileceği yollar (regex, normalize edilmiş yola karşı). */
export const IZINLI_DESENLER = Object.freeze([
  /^[\w\-./]*\.html?$/i,
  /^public\/llms\.txt$/i,
  /^public\/robots\.txt$/i,
  /^robots\.txt$/i,
  /^sitemap(\-\w+)?\.xml$/i,
]);

/**
 * Hiçbir koşulda dokunulamayacak yollar.
 *
 * ⚠️ Beyaz listeden BAĞIMSIZ ve ondan SONRA değil ÖNCE denetleniyor.
 */
export const YASAK_DESENLER = Object.freeze([
  /(^|\/)\.env(\.|$)/i,
  /(^|\/)\.git(\/|$)/i,
  /\.(pem|key|p12|pfx|crt)$/i,
  /(^|\/)(id_rsa|id_ed25519|credentials|secrets?)(\.|$)/i,
  /(^|\/)node_modules(\/|$)/i,
  /(^|\/)prisma\/migrations(\/|$)/i,
  /(^|\/)\.github(\/|$)/i,
]);

/** Tek yamada değişebilecek en fazla satır. Büyük diff insan gözünden kaçar. */
export const EN_FAZLA_SATIR = 40;
/** Tek koşumda üretilebilecek en fazla dosya yaması. */
export const EN_FAZLA_DOSYA = 5;

/** Yolu normalize eder: `./`, `../` ve çift eğik çizgi çözülür. */
export function yolNormalize(yol) {
  const parcalar = String(yol || '').replace(/\\/g, '/').split('/');
  const yigin = [];
  for (const p of parcalar) {
    if (!p || p === '.') continue;
    if (p === '..') { yigin.pop(); continue; }
    yigin.push(p);
  }
  return yigin.join('/');
}

/**
 * Bu yola dokunulabilir mi.
 *
 * @returns {{izinli:boolean, sebep:string|null, yol:string}}
 */
export function yolIzinli(hamYol) {
  const yol = yolNormalize(hamYol);
  if (!yol) return { izinli: false, sebep: 'BOS_YOL', yol };
  /* ⚠️ Mutlak yol ve sürücü harfi reddediliyor: depo dışına çıkma girişimi. */
  if (/^([a-z]:)?\//i.test(String(hamYol || ''))) return { izinli: false, sebep: 'MUTLAK_YOL', yol };
  for (const d of YASAK_DESENLER) {
    if (d.test(yol)) return { izinli: false, sebep: 'YASAK_YOL', yol };
  }
  for (const d of IZINLI_DESENLER) {
    if (d.test(yol)) return { izinli: true, sebep: null, yol };
  }
  return { izinli: false, sebep: 'KAPSAM_DISI', yol };
}

export default { yolIzinli, yolNormalize, IZINLI_DESENLER, YASAK_DESENLER, EN_FAZLA_SATIR, EN_FAZLA_DOSYA };
