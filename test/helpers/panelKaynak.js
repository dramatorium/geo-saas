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
