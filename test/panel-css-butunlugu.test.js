/**
 * Panelin KULLANDIĞI Tailwind sınıfları DERLENMİŞ CSS'te var mı?
 *
 * ⚠️⚠️ NEDEN VAR (08-17'de canlıda ölçüldü): panel dokuz parçaya bölününce
 *    `public/app.js` diskten kalktı, ama `tailwind.config.cjs` hâlâ onu
 *    tarıyordu. Tailwind hiçbir kaynak bulamadı, `public/tailwind.css`
 *    19 Haziran'da dondu ve o tarihten sonra eklenen HER sınıf sessizce
 *    üretilmemeye başladı. Studio ekranı (16 Ağustos) tam bu boşluğa düştü:
 *    yükleme çubukları `h-3` + `animate-pulse` olmadığı için 0px yüksekliğinde,
 *    yani her yüklemede ekran bomboş; altı birincil düğme (Sayfa ekle, Revision
 *    olustur, Hedefe teslim et, Onayla, Profili kaydet, Baglanti anahtari uret)
 *    `bg-emerald-500/90` olmadığı için zeminsiz ve koyu temada okunmaz;
 *    `sr-only` olmadığı için ekran okuyucuya gizlenmiş etiket GÖRÜNÜR metin.
 *
 * ⚠️ BELİRTİSİ YOKTU: `npm run build:css` başarıyla çalışıyor, `npm test` yeşil,
 *    lint temiz. Kimse bakmadıkça anlaşılmıyordu. Bu dosyanın tek işi o
 *    sessizliği kırmak.
 *
 * ⚠️ YALNIZ LİTERAL sınıflar denetleniyor. Şablon dizesiyle parça parça kurulan
 *    sınıflar hem Tailwind tarayıcısının hem bu testin dışında; öyle bir kullanım
 *    eklenirse `tailwind.config.cjs` içine `safelist` gerekir.
 *
 * ⚠️ Düzeltmesi: `npm run build:css` çalıştır ve `public/tailwind.css` commit et.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const oku = (p) => readFileSync(path.join(ROOT, p), 'utf8');

/**
 * Tarayıcının GÖRECEĞİ tüm sınıf tanımları.
 *
 * ⚠️ Ön-ek listesiyle "bunlar Tailwind değil" demek yerine, sınıfın HERHANGİ BİR
 *    YERDE tanımlı olup olmadığını soruyoruz: derlenmiş Tailwind çıktısı + HTML
 *    kabuklarının kendi <style> blokları + public altındaki diğer stil dosyaları.
 *    Bu hem bakım gerektirmiyor hem de el yazması sınıflardaki yazım hatasını da
 *    yakalıyor (Tailwind"e özel bir kontrol olmaktan çıkıp gerçek soruyu soruyor:
 *    "bu sınıfın bir karşılığı var mı?").
 */
function tanimliSiniflar() {
  const kume = new Set();
  const ekle = (css) => {
    for (const m of css.matchAll(/\.((?:\\.|[A-Za-z0-9_-])+)/g)) {
      kume.add(m[1].replace(/\\/g, ''));
    }
  };

  for (const dosya of readdirSync(path.join(ROOT, 'public'))) {
    if (dosya.endsWith('.css')) ekle(oku('public/' + dosya));
    if (!dosya.endsWith('.html')) continue;
    const html = oku('public/' + dosya);
    for (const blok of html.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/gi)) ekle(blok[1]);
  }
  return kume;
}

/**
 * Bir sınıf ADI Tailwind utility BİÇİMİNDE mi?
 *
 * ⚠️ Soruyu daraltmak ŞART. "Tanımlı mı" diye sormak, CSS kuralı olmayan ama
 *    JS'te seçici olarak kullanılan sınıfları (`screen`, `tenant-tab`,
 *    `hata-tekrar`) da hata sanıyordu; onların stil kuralı OLMAMASI normal.
 *    Bu testin yakalamak istediği tek şey var: Tailwind'in ÜRETMESİ GEREKEN ama
 *    üretmediği sınıflar. Onlar tanınabilir bir biçime sahip.
 * ⚠️ Varyant ön ekleri (`hover:`, `md:`, `focus:`) soyulup çekirdeğe bakılıyor.
 */
const TW_ONEK = [
  'bg-', 'text-', 'border', 'rounded', 'p-', 'px-', 'py-', 'pt-', 'pb-', 'pl-', 'pr-',
  'm-', 'mx-', 'my-', 'mt-', 'mb-', 'ml-', 'mr-', 'w-', 'h-', 'min-w-', 'min-h-',
  'max-w-', 'max-h-', 'gap-', 'gap-x-', 'gap-y-', 'space-x-', 'space-y-', 'flex',
  'grid', 'col-', 'row-', 'items-', 'justify-', 'self-', 'place-', 'order-',
  'font-', 'leading-', 'tracking-', 'uppercase', 'lowercase', 'capitalize',
  'truncate', 'line-clamp-', 'whitespace-', 'break-', 'overflow-', 'object-',
  'opacity-', 'shadow', 'ring', 'outline', 'cursor-', 'select-', 'pointer-events-',
  'transition', 'duration-', 'ease-', 'animate-', 'transform', 'translate-',
  'rotate-', 'scale-', 'absolute', 'relative', 'fixed', 'sticky', 'static',
  'top-', 'bottom-', 'left-', 'right-', 'inset-', 'z-', 'hidden', 'block',
  'inline', 'table', 'aspect-', 'divide-', 'sr-only', 'not-sr-only', 'container',
  'backdrop-', 'blur', 'list-', 'align-', 'resize', 'appearance-', 'accent-',
  'fill-', 'stroke-', 'underline', 'no-underline', 'italic', 'antialiased',
];

function tailwindBicimindeMi(ad) {
  const cekirdek = ad.includes(':') ? ad.slice(ad.lastIndexOf(':') + 1) : ad;
  if (!cekirdek) return false;
  return TW_ONEK.some((o) => (o.endsWith('-') ? cekirdek.startsWith(o) : cekirdek === o || cekirdek.startsWith(o + '-')));
}

/** Kaynak metindeki class="..." degerlerini toplar. */
function siniflariTopla(kaynak) {
  const out = new Set();
  for (const m of kaynak.matchAll(/class\s*=\s*["'`]([^"'`]*)["'`]/g)) {
    for (const parca of m[1].split(/\s+/)) {
      const ad = parca.trim();
      if (!ad) continue;
      // Şablon ifadesi içeren parçalar dinamik; ne Tailwind ne biz görebiliriz.
      if (ad.includes('$') || ad.includes('{') || ad.includes('}')) continue;
      if (!tailwindBicimindeMi(ad)) continue;
      out.add(ad);
    }
  }
  return out;
}

test('panelin kullandığı Tailwind sınıfları DERLENMİŞ CSS"te var', () => {
  const cssYolu = 'public/tailwind.css';
  assert.ok(existsSync(path.join(ROOT, cssYolu)), cssYolu + ' yok; "npm run build:css" çalıştırın');
  const tanimli = tanimliSiniflar();

  const kaynaklar = [
    ...readdirSync(path.join(ROOT, 'panel')).filter((f) => f.endsWith('.js')).map((f) => 'panel/' + f),
    'public/app.html',
  ].filter((f) => existsSync(path.join(ROOT, f)));

  assert.ok(kaynaklar.length >= 5, 'panel kaynakları okunamadı (' + kaynaklar.length + ' dosya)');

  const eksikler = new Map();
  for (const dosya of kaynaklar) {
    for (const sinif of siniflariTopla(oku(dosya))) {
      if (tanimli.has(sinif)) continue;
      if (!eksikler.has(sinif)) eksikler.set(sinif, dosya);
    }
  }

  assert.deepEqual(
    [...eksikler.keys()].sort(),
    [],
    'Bu sınıflar panelde KULLANILIYOR ama derlenmiş CSS"te YOK.\n'
    + '"npm run build:css" çalıştırıp public/tailwind.css dosyasını commit edin.\n'
    + [...eksikler].map(([s, d]) => '  ' + s + '  (' + d + ')').join('\n'),
  );
});

test('tailwind.config.cjs VAR OLAN dosyaları tarıyor', () => {
  /* ⚠️ Asıl hatanın kökü buydu: `content` diskte olmayan bir dosyayı gösteriyordu
     ve Tailwind bunu HATA saymıyor, sessizce boş çıktı üretiyordu. */
  const conf = oku('tailwind.config.cjs');
  const m = conf.match(/content:\s*\[([^\]]*)\]/);
  assert.ok(m, 'content listesi okunamadı');

  const desenler = [...m[1].matchAll(/'([^']+)'/g)].map((x) => x[1]);
  assert.ok(desenler.length > 0, 'content listesi boş');

  const bosOlanlar = [];
  for (const desen of desenler) {
    const temiz = desen.replace(/^\.\//, '');
    if (!temiz.includes('*')) {
      if (!existsSync(path.join(ROOT, temiz))) bosOlanlar.push(desen);
      continue;
    }
    const dizin = temiz.slice(0, temiz.lastIndexOf('/'));
    const uzanti = temiz.slice(temiz.lastIndexOf('.'));
    let eslesme = 0;
    try {
      eslesme = readdirSync(path.join(ROOT, dizin)).filter((f) => f.endsWith(uzanti)).length;
    } catch { eslesme = 0; }
    if (eslesme === 0) bosOlanlar.push(desen);
  }

  assert.deepEqual(
    bosOlanlar,
    [],
    'content listesindeki şu desenler HİÇBİR dosyaya denk gelmiyor; CSS sessizce eksik derlenir:\n  '
    + bosOlanlar.join('\n  '),
  );
});
