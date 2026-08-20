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
import { readFileSync } from 'node:fs';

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

test('⚠️ güven logoları `sizes` taşıyor (1920 piksellik render istemesin)', () => {
  /* `width` orandan geliyor (720x271), çizim boyutu değil: logo ekranda
     ~106-134 piksel. `sizes` yokken Next `100vw` varsayıp mobilde `w=1920`
     kandidatını seçiyordu.
     ⚠️ Kazanç BAYT DEĞİL doğruluk: optimize çıktı zaten küçük (777 bayt).
        Lighthouse'un "26 KB" dediği şey KAYNAK dosya. */
  const sonuc = readFileSync(new URL('../landing/src/components/sections/Sonuc.tsx', import.meta.url), 'utf8');
  const blok = sonuc.slice(sonuc.indexOf('LOGOS.map'), sonuc.indexOf('LOGOS.map') + 1400);
  assert.match(blok, /sizes="160px"/, 'logo şeridinde `sizes` yok');
});
