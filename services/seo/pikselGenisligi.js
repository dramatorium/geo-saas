/**
 * Arama sonucu kırpma ölçümü: KARAKTER DEĞİL PİKSEL.
 *
 * ⚠️⚠️ NEDEN VAR. `onPageAudit` başlığı ve açıklamayı KARAKTER SAYISIYLA
 *    denetliyordu (title 30-60, description 120-160). Google ise sonucu
 *    karakterle değil, çizilen metnin PİKSEL GENİŞLİĞİYLE kırpıyor. İkisi aynı
 *    şey değil ve fark küçük de değil (bu tabloyla ölçüldü, 20px başlık):
 *      32 adet "W"  → 604 px  → KESİLİR   (karakter denetimi "uygun" derdi)
 *      60 adet "i"  → 266 px  → sınırın çok altında (denetim "çok uzun" derdi)
 *    Yani karakter sayısı iki yönde birden yanılabiliyor: kesilen başlığa
 *    "uygun uzunlukta", hiç kesilmeyene "kısalt" diyor. Semrush'ın ücretsiz SERP simülatörünün çözdüğü mekanizma da bu;
 *    kodu alınmadı, ölçüm burada kendi tablomuzla yeniden kuruldu.
 *
 * ⚠️ TÜRKÇE BU YÜZDEN AYRICA ÖNEMLİ: 'ğ' 'ş' 'ı' 'İ' 'ç' 'ö' 'ü' karakterleri
 *    tabloda ayrı genişliklere sahip. Latin-1 varsayımıyla çalışan bir ölçüm
 *    Türkçe başlıkta sapar.
 *
 * ⚠️⚠️ BU BİR TAHMİN, TARAYICI ÖLÇÜMÜ DEĞİL. Genişlikler Arial/Helvetica'nın
 *    standart tipografik metriklerinden (em başına 1000 birim) geliyor; gerçek
 *    çizim tarayıcıya, kerning'e ve Google'ın o günkü yazı tipine göre birkaç
 *    yüzde oynayabilir. Bu yüzden sonuç "kesin kesilir" diye değil, sınıra
 *    uzaklığıyla birlikte veriliyor ve eşiğe çok yakın hâl AYRI işaretleniyor
 *    (`sinirda`). Ürün kuralı: ölçemediğimiz şeyi kesinmiş gibi yazmıyoruz.
 *
 * SAF: DOM/ağ/DB yok → doğrudan test edilebilir.
 */

/* Arial/Helvetica genişlikleri, em başına 1000 birim. Kaynak: tipografik
   standart metrikler. Tabloda olmayan karakter için `VARSAYILAN` kullanılıyor
   (ortalama harf genişliği); emoji ve CJK ayrı ele alınıyor. */
const G = Object.freeze({
  ' ': 278, '!': 278, '"': 355, '#': 556, $: 556, '%': 889, '&': 667, "'": 191,
  '(': 333, ')': 333, '*': 389, '+': 584, ',': 278, '-': 333, '.': 278, '/': 278,
  0: 556, 1: 556, 2: 556, 3: 556, 4: 556, 5: 556, 6: 556, 7: 556, 8: 556, 9: 556,
  ':': 278, ';': 278, '<': 584, '=': 584, '>': 584, '?': 556, '@': 1015,
  A: 667, B: 667, C: 722, D: 722, E: 667, F: 611, G: 778, H: 722, I: 278, J: 500,
  K: 667, L: 556, M: 833, N: 722, O: 778, P: 667, Q: 778, R: 722, S: 667, T: 611,
  U: 722, V: 667, W: 944, X: 667, Y: 667, Z: 611,
  '[': 278, '\\': 278, ']': 278, '^': 469, _: 556, '`': 333,
  a: 556, b: 556, c: 500, d: 556, e: 556, f: 278, g: 556, h: 556, i: 222, j: 222,
  k: 500, l: 222, m: 833, n: 556, o: 556, p: 556, q: 556, r: 333, s: 500, t: 278,
  u: 556, v: 500, w: 722, x: 500, y: 500, z: 500,
  '{': 334, '|': 260, '}': 334, '~': 584,
  /* Türkçe: taban harfin genişliğini alırlar (aksan genişlik eklemez), ama
     'ı' noktasız i ile, 'İ' noktalı I ile AYNI genişlikte. */
  ç: 500, Ç: 722, ğ: 556, Ğ: 778, ı: 222, İ: 278, ö: 556, Ö: 778,
  ş: 500, Ş: 667, ü: 556, Ü: 722,
  /* Sık kullanılan tipografik işaretler (başlıklarda ayraç olarak geçer). */
  '–': 556, '—': 1000, '’': 191, '‘': 191, '“': 333, '”': 333, '…': 1000,
  '·': 278, '|': 260, '®': 737, '©': 737, '™': 1000, '₺': 556, '€': 556,
});

const VARSAYILAN = 556; // tabloda olmayan Latin karakter için ortalama
const GENIS_HARF = 1000; // CJK ve benzeri tam genişlikli karakterler
const EM = 1000;

/** Bir karakterin em-başına-1000 birim genişliği. */
function karakterGenisligi(ch) {
  const kod = ch.codePointAt(0);
  if (G[ch] != null) return G[ch];
  /* Birleştirici aksan işaretleri (U+0300-U+036F) genişlik EKLEMEZ: 'é' iki kod
     noktasıyla yazıldıysa ikincisi sıfır genişlikte. Saymak, aksanlı yazılmış
     her başlığı olduğundan geniş gösterirdi. */
  if (kod >= 0x0300 && kod <= 0x036f) return 0;
  // CJK, Hangul, emoji: tam genişlik kabul (Latin tablosu burada yanıltır).
  if (kod >= 0x1100) return GENIS_HARF;
  return VARSAYILAN;
}

/**
 * Metnin verilen punto ile yaklaşık piksel genişliği.
 * @param {string} metin
 * @param {number} punto  yazı tipi boyutu (px)
 */
export function pikselGenisligi(metin, punto) {
  const s = String(metin == null ? '' : metin);
  const boyut = Number(punto) || 0;
  if (!s || boyut <= 0) return 0;
  let birim = 0;
  // ⚠️ Kod noktasına göre dolaşıyoruz: `for...of` vekil çiftleri (emoji) bölmez.
  for (const ch of s) birim += karakterGenisligi(ch);
  return Math.round((birim / EM) * boyut);
}

/* ⚠️ EŞİKLER MASAÜSTÜ GOOGLE SONUCU İÇİN. Başlık ~20px, açıklama ~14px çiziliyor;
   kırpma sınırları yıllar içinde oynadı, bu yüzden değerler TEK YERDE ve
   `sinirPayi` ile birlikte kullanılıyor. Mobil farklı; ölçmediğimiz için
   mobil iddiası ÜRETMİYORUZ. */
export const SERP_OLCU = Object.freeze({
  baslik: { punto: 20, sinir: 600 },
  aciklama: { punto: 14, sinir: 920 },
  /* Sınıra bu kadar yaklaşan metin "sınırda" sayılıyor: tablo tahmin olduğu
     için 580 px'lik bir başlığa "kesilmez" demek fazla iddialı olurdu. */
  sinirPayi: 0.95,
});

/**
 * Bir SERP alanının kırpılma durumu.
 * @param {string} metin
 * @param {'baslik'|'aciklama'} alan
 * @returns {{genislik:number, sinir:number, kesilir:boolean, sinirda:boolean, doluluk:number}}
 */
export function serpKirpma(metin, alan) {
  const olcu = SERP_OLCU[alan] || SERP_OLCU.baslik;
  const genislik = pikselGenisligi(metin, olcu.punto);
  const doluluk = olcu.sinir ? Math.round((genislik / olcu.sinir) * 100) : 0;
  return {
    genislik,
    sinir: olcu.sinir,
    kesilir: genislik > olcu.sinir,
    sinirda: genislik <= olcu.sinir && genislik >= olcu.sinir * SERP_OLCU.sinirPayi,
    doluluk,
  };
}

/**
 * Metni sınıra sığacak şekilde kırpar (önizleme için; Google'ın yaptığı gibi
 * sonuna üç nokta koyar).
 * ⚠️ Üç noktanın kendisi de yer kaplıyor ve bütçeden düşülüyor; düşülmeseydi
 *    önizleme sınırı aşardı ve aracın söylediği şeyi kendisi ihlal ederdi.
 */
export function serpKirp(metin, alan) {
  const olcu = SERP_OLCU[alan] || SERP_OLCU.baslik;
  const s = String(metin == null ? '' : metin);
  if (pikselGenisligi(s, olcu.punto) <= olcu.sinir) return s;

  const ucNokta = pikselGenisligi('…', olcu.punto);
  const butce = olcu.sinir - ucNokta;
  let birikim = 0;
  let cikti = '';
  for (const ch of s) {
    const w = (karakterGenisligi(ch) / EM) * olcu.punto;
    if (birikim + w > butce) break;
    birikim += w;
    cikti += ch;
  }
  /* Kelime ortasında kesmemek için son boşluğa geri sarıyoruz; Google da
     genelde kelime sınırında kesiyor. Tek kelimelik taşmada geri sarılacak
     boşluk yok, o zaman olduğu gibi bırakılıyor. */
  const sonBosluk = cikti.lastIndexOf(' ');
  if (sonBosluk > 0) cikti = cikti.slice(0, sonBosluk);
  return cikti.trimEnd() + '…';
}

export default { pikselGenisligi, serpKirpma, serpKirp, SERP_OLCU };
