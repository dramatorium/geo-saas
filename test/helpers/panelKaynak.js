/**
 * Panel kaynağı: `panel/` altındaki parçaların SIRAYLA birleşimi.
 *
 * ⚠️⚠️ NEDEN VAR. Panel 13.719 satırlık tek `public/app.js`ti ve onlarca
 *    nöbetçi test onu DÜZ METİN olarak okuyordu (fonksiyon tanımlı mı, rota
 *    listede mi, şu cümle geçiyor mu). Dosya dokuz parçaya bölününce o
 *    testlerin hepsi tek tek dosya bilmek zorunda kalacaktı; bunun yerine
 *    hepsi buradan okuyor ve tarayıcıya giden metnin AYNISINI görüyor.
 *    Yani testler bölmeden etkilenmiyor, bölme de testleri kısıtlamıyor.
 *
 * ⚠️⚠️ SIRA `server.js` İLE AYNI OLMAK ZORUNDA. Burada dosya adına göre
 *    sıralıyoruz (00-, 01-, … numaralar tam da bunun için); sunucu ise elle
 *    yazılmış bir liste kullanıyor. İkisi ayrışırsa test, canlıda servis
 *    edilmeyen bir metni denetlemeye başlar ve yeşil kalırken ürün kırılır.
 *    `test/panel-parca-butunlugu.test.js` iki listenin eşleştiğini kolluyor.
 *
 * ⚠️ Birleştirme AYIRICISIZ (`join('')`): parça dosyaları kendi satır sonlarını
 *    taşıyor ve birleşim, bölmeden önceki dosyayla bayt bayt aynı olacak
 *    şekilde kesildi. Araya `\n` koyarsan satır numaraları kayar.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const KOK = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
export const PANEL_DIZINI = path.join(KOK, 'panel');

/** Parça dosyaları, yükleme sırasıyla (dosya adındaki numara = sıra). */
export function panelParcalari() {
  return readdirSync(PANEL_DIZINI).filter((f) => f.endsWith('.js')).sort();
}

let _onbellek = null;
/** Tarayıcıya giden panel betiğinin tamamı. */
export function panelKaynagi() {
  if (_onbellek === null) {
    _onbellek = panelParcalari()
      .map((f) => readFileSync(path.join(PANEL_DIZINI, f), 'utf8'))
      .join('');
  }
  return _onbellek;
}

/**
 * Yorumsuz panel kaynağı.
 *
 * ⚠️⚠️ NÖBETÇİ KENDİ AÇIKLAMASINA TAKILMAMALI. Yorumları ayıklamayan bir tarama
 *    mutasyonda YEŞİL kalıyor: kodu silsen bile "şunu yapıyoruz" diyen yorum
 *    metinde duruyor ve desen eşleşiyor. Bu depoda bir kez ölçüldü (ölü panel
 *    kontrolü avında HTML yorumları ayıklanmayınca 129 ölü tanım 15 görünmüştü).
 */
export function panelKodu() {
  return panelKaynagi()
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^\s*\/\/.*$/gm, '')
    .replace(/<!--[\s\S]*?-->/g, '');
}

/**
 * Bir fonksiyonun TAM kaynağı: imzadan DENGELİ kapanış parantezine kadar.
 *
 * ⚠️⚠️ ÖNCE PARAMETRE LİSTESİ GEÇİLİYOR. "İmzadan sonraki ilk süslü parantez"
 *    kestirmesi, `function api(path, { method = 'GET' })` gibi DESTRUCTURING
 *    parametreyi gövde sanıyor ve fonksiyonu ilk virgülde kesiyor.
 * ⚠️ Pencere kapsayan fonksiyonun DIŞINA taşmıyor: sabit N karakter alan eski
 *    yardımcı komşu fonksiyona sarkıyor ve orada eşleşen bir desen yüzünden
 *    36 iddiayı birden yalancı-yeşile çeviriyordu.
 */
export function fonksiyonKaynagi(imza, kod = panelKodu()) {
  const at = kod.indexOf(imza);
  if (at === -1) throw new Error(`fonksiyon bulunamadı: ${imza}`);
  let i = kod.indexOf('(', at);
  let pd = 0;
  for (; i < kod.length; i += 1) {
    if (kod[i] === '(') pd += 1;
    else if (kod[i] === ')') { pd -= 1; if (pd === 0) { i += 1; break; } }
  }
  i = kod.indexOf('{', i) + 1;
  let derinlik = 1;
  while (i < kod.length && derinlik > 0) {
    if (kod[i] === '{') derinlik += 1;
    else if (kod[i] === '}') derinlik -= 1;
    i += 1;
  }
  return kod.slice(at, i);
}

/**
 * GERÇEK panel fonksiyonunu, enjekte edilen bağlamla çalıştırılabilir yapar.
 *
 * Metin taraması "şu satır var mı" der; bu "şu davranış oluyor mu" der. Depo
 * metin tarayan nöbetçileri bilerek davranışsal olanlarla değiştiriyor.
 */
export function calistir(imza, baglam = {}, ek = '') {
  const ad = imza.replace(/^async\s+/, '').replace(/^function\s+/, '').replace(/\(.*$/, '');
  const adlar = Object.keys(baglam);
  // eslint-disable-next-line no-new-func
  return new Function(...adlar, `${ek}\n${fonksiyonKaynagi(imza)}\nreturn ${ad};`)(
    ...adlar.map((k) => baglam[k]),
  );
}
