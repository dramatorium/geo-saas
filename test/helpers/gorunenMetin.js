/**
 * GÖRÜNEN METİN AYIKLAYICI — yorumları düşer, dize ve JSX metnini bırakır.
 *
 * ⚠️⚠️ NEDEN VAR. Landing kaynağında `landing/src` altında 886 uzun tire var ve
 *    bunların büyük çoğunluğu YORUM içinde (gerekçe notları). Kullanıcının
 *    kuralı görünen metin için: bir nöbetçi düz `grep` yaparsa 886 bulgu üretip
 *    kullanılamaz hâle gelir, ya da yorumlar bahane edilip hiç yazılmaz.
 *    Bu ayıklayıcı ikisinin arasını açıyor: yalnız KULLANICININ GÖRDÜĞÜ metne
 *    bakan bir tarama mümkün oluyor (ölçüm: 886 → 62 → düzeltme sonrası 0).
 *
 * ⚠️ TypeScript derleyicisi KULLANILMIYOR: `typescript` paketi yalnız
 *    `landing/node_modules` altında ve kök test süiti onu göremiyor. Bu yüzden
 *    elle yazılmış küçük bir durum makinesi var.
 *
 * ⚠️ NE YAPAR: `/* *​/` ve `//` yorumlarını boşlukla değiştirir; dize
 *    sabitlerinin (tek/çift/ters tırnak) İÇİNİ korur; şablon dizesindeki
 *    `${...}` bloklarında kod kurallarına geri döner (orada da yorum olabilir).
 * ⚠️ NE YAPMAZ: JSX metnini ayırt etmez, olduğu gibi bırakır. Bu bilinçli:
 *    JSX metni zaten görünen metindir ve aranan şey tam olarak odur.
 * ⚠️ BİLİNEN SINIR: JSX metninin içinde çıplak `//` geçerse (örneğin bir
 *    adresin tırnaksız yazılması) satırın kalanı yorum sanılır. Depoda böyle
 *    bir kullanım yok; yeni bir tarama yazarken bunu akılda tut.
 */

/** Kaynaktan yorumları düşürür, geri kalanı korur. */
export function yorumlariAyikla(kaynak) {
  let cikti = '';
  let i = 0;
  const n = kaynak.length;
  /* Yığın: açık dize sınırlayıcıları ve şablon içi `${}` blokları. */
  const yigin = [];

  const kodKurallari = () => {
    const c = kaynak[i];
    const d = kaynak[i + 1];
    if (c === '/' && d === '*') {
      const son = kaynak.indexOf('*/', i + 2);
      /* ⚠️ Satır sonları KORUNUYOR: nöbetçiler satır numarası raporluyor. */
      cikti += kaynak.slice(i, son === -1 ? n : son + 2).replace(/[^\n]/g, ' ');
      i = son === -1 ? n : son + 2;
      return true;
    }
    if (c === '/' && d === '/') {
      const son = kaynak.indexOf('\n', i + 2);
      cikti += ' '.repeat((son === -1 ? n : son) - i);
      i = son === -1 ? n : son;
      return true;
    }
    if (c === '"' || c === "'" || c === '`') {
      yigin.push(c);
      cikti += c;
      i += 1;
      return true;
    }
    return false;
  };

  while (i < n) {
    const ust = yigin[yigin.length - 1];
    const c = kaynak[i];
    const d = kaynak[i + 1];

    if (!ust || ust === '}') {
      /* Kod bağlamı (dosyanın kendisi ya da şablon içi `${}`). */
      if (ust === '}' && c === '}') { yigin.pop(); cikti += c; i += 1; continue; }
      if (kodKurallari()) continue;
      cikti += c;
      i += 1;
      continue;
    }

    /* Dize bağlamı. */
    if (c === '\\') { cikti += kaynak.slice(i, i + 2); i += 2; continue; }
    if (c === ust) { yigin.pop(); cikti += c; i += 1; continue; }
    if (ust === '`' && c === '$' && d === '{') { yigin.push('}'); cikti += '${'; i += 2; continue; }
    cikti += c;
    i += 1;
  }
  return cikti;
}
