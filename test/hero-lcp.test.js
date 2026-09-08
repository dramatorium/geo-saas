/**
 * HERO FONU: LCP ADAYI İLK BOYAMADA HAZIR OLMAK ZORUNDA.
 *
 * ⚠️⚠️ NEDEN VAR (08-20, PageSpeed mobil ölçümü 8,0 sn LCP). Görsel ile video
 *    BİRBİRİNİN YERİNE geçiyordu: ilk boyamada `katman === null` olduğu için
 *    `<Image priority>` çiziliyor, hidrasyon bitince yerini `<video>` alıyordu.
 *    Bu bir YARIŞ ve kazananı ağa/CPU'ya bağlı:
 *      · görsel kazanırsa   → LCP ~2,0 sn (yerelde üç turda da ölçüldü)
 *      · hidrasyon kazanırsa → görsel HİÇ boyanmadan DOM'dan çıkıyor; geriye
 *        LCP adayı olarak yalnız videonun posteri kalıyor ve o poster AYRI bir
 *        adresten, hidrasyondan SONRA inmeye başlıyor → 8,0 sn.
 *    Üstelik aynı sahne iki farklı adresten iki kez iniyordu: `<Image>`
 *    `/_next/image?...w=1200&q=75`i ÖN YÜKLERKEN `poster` ham dosyayı çekiyordu.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
const require_fs = () => ({ statSync });

const KAYNAK = readFileSync(new URL('../landing/src/components/sections/HeroFon.tsx', import.meta.url), 'utf8');

test('⚠️⚠️ GÖRSEL KOŞULSUZ ÇİZİLİYOR (video onun yerine GEÇMİYOR)', () => {
  /* Erken `return <Image …>` deseni geri gelirse yarış da geri gelir: o dalda
     video render edildiğinde görsel DOM'dan çıkıyor. */
  /* ⚠️ Yalnız BİLEŞENİN dönüşü sayılıyor: `useEffect` temizleyicisi de
     `return (` ile başlıyor ve onu saymak testi sahte-kırmızıya çeviriyordu. */
  const govdeBas = KAYNAK.indexOf('export function HeroFon()');
  const donusler = KAYNAK.slice(govdeBas).match(/^ {2}return \(/gm) || [];
  assert.equal(donusler.length, 1, `bileşende ${donusler.length} ayrı return var: koşullu dal geri gelmiş olabilir`);
  assert.ok(!/^ {2}return \(\s*\n\s*<Image/m.test(KAYNAK), 'görseli tek başına döndüren erken dal geri gelmiş');
  assert.match(KAYNAK, /<Image[\s\S]{0,200}priority/, 'hero görseli `priority` taşımıyor: ön yüklenmez');
  assert.match(KAYNAK, /\{videoGoster && \(/, 'video koşullu ek katman değil');
});

test('⚠️⚠️ `poster` YOK: aynı sahne iki adresten iki kez inmesin', () => {
  assert.ok(!/poster=/.test(KAYNAK),
    'video `poster` taşıyor: `<Image>` optimize adresi ön yüklerken poster ham dosyayı ikinci kez indirir');
});

test('⚠️ SAYDAMLIK SARMALAYICIDA, ikisinde ayrı ayrı DEĞİL', () => {
  /* İkisine ayrı `opacity-70` verilirse video boyandığı anda iki yarı saydam
     katman üst üste biniyor ve fon koyulaşıyor. */
  assert.match(KAYNAK, /<div className="absolute inset-0 opacity-70">/, 'saydamlık sarmalayıcıda değil');
  const govde = KAYNAK.slice(KAYNAK.indexOf('<div className="absolute inset-0 opacity-70">'));
  assert.ok(!/opacity-70/.test(govde.slice(50)), 'çocuklardan birinde de opacity-70 var: fon koyulaşır');
});

test('⚠️ video hâlâ `preload="auto"` (kaydırmada kare gelsin)', () => {
  /* `metadata` ile bırakılırsa ilk kaydırmada video tamponda olmadığı için
     kareler gelmiyor ve sahne donuk duruyor; gerekçe dosyanın başında. */
  assert.match(KAYNAK, /preload="auto"/, 'video ön yüklemesi düşürülmüş: sürükleme donuk kalır');
});

test('⚠️ reduce-motion ve başarısız uyandırmada video HİÇ basılmıyor', () => {
  assert.match(KAYNAK, /const videoGoster = !\(reduce \|\| katman === null \|\| katman === "yok" \|\| durum === "basarisiz"\)/,
    'video kapısı değişmiş: reduce-motion`da 0,34-5,7 MB indirme geri gelebilir');
});

test('⚠️⚠️ LCP GÖRSELİ `fetchPriority="high"` TAŞIYOR', () => {
  /* 08-20, Lighthouse `lcp-discovery-insight` başarısız: "fetchpriority=high
     should be applied to the image preload request". `priority` tek başına bir
     `<link rel=preload as=image>` üretiyor ama o etikete `fetchpriority`
     KOYMUYOR; sonuçta LCP görseli, kafada ondan ÖNCE duran DÖRT font ön
     yüklemesiyle aynı öncelikte sıraya giriyor.
     ⚠️ İkisi birlikte gerekli: `priority` ön yükleme etiketini üretiyor,
        `fetchPriority` onu kuyruğun önüne alıyor. Birini silmek diğerini
        anlamsızlaştırıyor. */
  assert.match(KAYNAK, /priority\s*\n\s*fetchPriority="high"/,
    'hero görseli `fetchPriority="high"` taşımıyor: font ön yüklemelerinin arkasında kalır');
});

test('⚠️ güven şeridi geri gelirse `sizes` ile gelsin (1920px render istemesin)', () => {
  /* ⚠️⚠️ İDDİA KOŞULLU OLDU, ÇÜNKÜ ŞERİT KALDIRILDI (2026-09-08 kullanıcı
     kararı: markalar hero'nun altında görünmesin, nav'a "Başarı hikayeleri"
     bağlantısı kondu). Test SİLİNMEDİ: silmek, şerit bir gün geri geldiğinde
     aynı hatanın sessizce dönmesi demekti.
     Öğrenilen kural duruyor: `width` orandan geliyor (720x271), çizim boyutu
     değil; logo ekranda ~106-134 piksel. `sizes` yokken Next `100vw` varsayıp
     mobilde `w=1920` kandidatını seçiyordu.
     ⚠️ Kazanç BAYT DEĞİL doğruluk: optimize çıktı zaten küçük (777 bayt).
        Lighthouse'un "26 KB" dediği şey KAYNAK dosya. */
  const sonuc = readFileSync(new URL('../landing/src/components/sections/Sonuc.tsx', import.meta.url), 'utf8');
  const i = sonuc.indexOf('LOGOS.map');
  if (i === -1) {
    /* Şerit yok. O hâlde dosyada `sizes`siz bir `next/image` de olmamalı;
       iddia böylece boşa düşmüyor, kapsamı değişiyor. */
    const goruntuler = sonuc.match(/<Image[\s\S]*?\/>/g) || [];
    for (const g of goruntuler) {
      assert.match(g, /sizes=/, 'Sonuc.tsx`te `sizes`siz bir <Image> var');
    }
    return;
  }
  assert.match(sonuc.slice(i, i + 1400), /sizes="160px"/, 'logo şeridinde `sizes` yok');
});

test('⚠️⚠️ ARCHIVO KULLANILMAYAN GENİŞLİK EKSENİNİ TAŞIMIYOR', () => {
  /* 08-20 ölçümü: Archivo değişken sürümü `wght` yanında bir `wdth` (62-125)
     ekseni de taşıyordu ve site o ekseni HİÇ kullanmıyor. Aynı glif sayısında
     `pjs` 26,6 KB iken Archivo 88 KB'dı; fark tam olarak o eksen.
     `wdth` sabitlenip `wght` kullanılan banda daraltılınca **172 KB -> 60 KB**.
     ⚠️ NEDEN ÖNEMLİ: bu aile YALNIZ `h1` için taşınıyor ama ÖN YÜKLENİYOR,
        yani LCP görselinin önünde sıraya giriyor. 112 KB, ~1,6 Mbps'te yarım
        saniyeden fazla.
     ⚠️ İDDİA BOYUTA BAKIYOR, ÇÜNKÜ DÜZENEKTE `fontTools` YOK. Eksen sayısını
        okumak bir Python bağımlılığı gerektiriyor; dosya boyutu aynı
        gerilemeyi yakalayan ucuz bir vekil (tam eksenli sürüm 80 KB'ın
        üstünde). */
  const { statSync } = require_fs();
  for (const ad of ['archivo-var-latin', 'archivo-var-latinext']) {
    const kb = statSync(new URL(`../landing/public/fonts/${ad}.woff2`, import.meta.url)).size / 1024;
    assert.ok(kb < 45, `${ad}.woff2 ${kb.toFixed(1)} KB: tam eksenli sürüm geri gelmiş olabilir`);
  }
});

test('⚠️ ilan edilen ağırlık aralığı DOSYAYLA aynı', () => {
  /* "100 900" bırakılsaydı tarayıcıya var olmayan bir aralık ilan edilir,
     aralık dışı istekler sentetik kalınlaştırmaya düşerdi. */
  const layout = readFileSync(new URL('../landing/src/app/layout.tsx', import.meta.url), 'utf8');
  const blok = layout.slice(layout.indexOf('const archivo = localFont('));
  assert.match(blok.slice(0, 400), /weight: "400 700"/, 'archivo ağırlık aralığı dosyayla uyuşmuyor');
});

/* ═══════ 2026-08-24: HERO METNİ JS'E KİLİTLİ OLMASIN ═══════
   Yukarıdaki nöbetçiler hero GÖRSELİNİ kolluyordu. Ölçünce METNİN aynı sınıf
   kusuru taşıdığı çıktı: başlık, alt metin ve arama çubuğu Framer Motion'la
   `opacity:0`dan geliyordu, yani JS inip React hidratlanana kadar GÖRÜNMÜYORDU.
   Canlı ölçüm (Lighthouse mobil, 4G kısıtlaması):
     1,2sn boş · 3,6sn fon var başlık YOK · 4,8sn YOK · 6,0sn YOK (çerez bandı
     başlıktan ÖNCE geldi) · 9,6sn nihayet görünüyor.  Hız Endeksi 7,4sn.
   Sayfanın satış cümlesini ve tek dönüşüm yolunu JS'in arkasına koymak,
   reklamdan gelen ziyaretçiye 6 saniye boş ekran göstermek demekti. */

/** ⚠️ Yorumlar ÖNCE ayıklanıyor: bu dosyanın ve kaynakların açıklama
    yorumlarında `opacity:0` ifadesi GEÇİYOR ve iddialar onu kusur sanıyordu
    (bu depoda tekrar eden tuzak). */
const yorumsuz = (s) =>
  s.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/^\s*\/\/.*$/gm, ' ');

const HERO = yorumsuz(
  readFileSync(new URL('../landing/src/components/sections/Hero.tsx', import.meta.url), 'utf8'),
);
const CSS = yorumsuz(
  readFileSync(new URL('../landing/src/app/globals.css', import.meta.url), 'utf8'),
);

test('⚠️⚠️ hero içeriği JS ile GİZLENMİYOR (initial opacity:0 yok)', () => {
  assert.doesNotMatch(HERO, /initial=\{[^}]*opacity:\s*0/,
    'hero yeniden `initial={{opacity:0}}` ile başlıyor: metin JS gelene kadar görünmez');
  assert.doesNotMatch(HERO, /<motion\.(h1|form|p)\b/,
    'başlık/alt metin/form yeniden motion bileşenine sarılmış: ilk boyama JS\'e bağlanır');
  /* ⚠️ `motion.a` (ana düğme) İSTİSNA ve bilerek: o bir ETKİLEŞİM animasyonu
     (`whileHover`/`whileTap`), ilk boyamayı engellemiyor. Aynı istisna eski
     gönder düğmesinde de vardı. */
});

test('⚠️⚠️ başlık, alt metin ve ANA DÜĞME CSS girişini taşıyor', () => {
  /* ⚠️⚠️ DÖRDÜNCÜ NOKTA ARTIK FORM DEĞİL DÜĞME (2026-09-08 kullanıcı kararı).
     Hero'daki tarama formu kaldırılıp yerine tek bir kayıt düğmesi kondu;
     iddia hedefini değiştirdi ama DEĞİŞMEDİ: hero'nun dört giriş noktası da
     CSS animasyonuyla gelmeli, JS ile değil. Gerekçe dosyanın başında: bu blok
     Framer Motion'la yazılıyken başlık ve arama çubuğu mobilde 6 SANİYE
     görünmüyordu. */
  const h1 = HERO.slice(HERO.indexOf('<h1'), HERO.indexOf('</h1>'));
  assert.match(h1, /hero-gir/, 'H1 kelimeleri `.hero-gir` taşımıyor');
  assert.match(HERO, /id="hero-cta"[\s\S]{0,600}hero-gir/,
    'hero ana düğmesi `.hero-gir` taşımıyor: girişte JS bekler');
  assert.equal((HERO.match(/hero-gir/g) || []).length >= 4, true,
    'beklenen dört giriş noktasından (ön başlık, H1, alt metin, ana düğme) biri düşmüş');
});

test('⚠️⚠️ `.hero-gir` GİZLEMİYOR, yalnız görünür hâle GİDİYOR', () => {
  /* Kritik yön: öğenin KENDİ hâli görünür (opacity 1). `backwards` dolgusu
     yalnız gecikme boyunca başlangıç karesini gösteriyor. Kural
     `forwards`/`both`a çevrilir ya da öğeye ayrıca `opacity:0` yazılırsa
     düzelttiğimiz kusur aynen geri gelir. */
  const blok = CSS.slice(CSS.indexOf('.hero-gir {'), CSS.indexOf('.hero-gir {') + 260);
  assert.match(blok, /animation:[^;]*\bbackwards\b/,
    '`.hero-gir` dolgu kipi `backwards` değil: öğe animasyondan önce/sonra gizli kalabilir');
  assert.doesNotMatch(blok, /opacity:\s*0/,
    '`.hero-gir` öğeyi doğrudan gizliyor: JS/CSS gelmezse metin görünmez');

  const kare = CSS.slice(CSS.indexOf('@keyframes okami-hero-gir'), CSS.indexOf('@keyframes okami-hero-gir') + 220);
  assert.match(kare, /from\s*\{[\s\S]*opacity:\s*0/, 'giriş karesi opaklıktan başlamıyor');
  assert.doesNotMatch(kare, /\bto\s*\{/,
    '`to` bloğu eklenmiş: bitiş öğenin kendi hâli OLMALI, yoksa animasyon durduğunda takılı kalır');
});

test('⚠️ reduce-motion: giriş kesilmez, son hâl anında basılır', () => {
  const at = CSS.indexOf('.hero-gir {', CSS.indexOf('@media (prefers-reduced-motion: reduce)', CSS.indexOf('.hero-gir {')));
  assert.notEqual(at, -1, 'hero girişinin reduce-motion karşılığı yok');
  assert.match(CSS.slice(at, at + 120), /animation:\s*none/,
    'reduce-motion\'da animasyon kapatılmıyor');
});
