/**
 * Tarayıcıya servis edilen betiklerden YORUMLARI siler.
 *
 * NEDEN VAR
 * Panelin ve çerez bandının derleme adımı yoktu: `public/app.js` ve
 * `public/cerez.js` diske yazıldığı hâliyle, yorumları dâhil servis ediliyordu.
 * Ölçüm (08-15, canlı): `/app.js` kimlik doğrulaması istemeden 200 dönüyor,
 * 911.934 bayt, 13.598 satır, bunun 1.066 satırı yorum. O yorumlar kodun ne
 * yaptığını değil NEDEN öyle yaptığını anlatıyor: hangi hatanın ölçüldüğünü,
 * hangi kararın neye rağmen alındığını, nerede bilerek taviz verildiğini.
 * Kullanıcı bunu iki kez bildirdi ("çerezde gözükmesin çünkü internette
 * inceleyince gözüküyor").
 *
 * ⚠️⚠️ SADECE YORUM VE BOŞLUK SİLİNİYOR, DEĞİŞKEN ADLARI KISALTILMIYOR.
 *    Bu bilinçli bir tercih, tembellik değil. `cerez.js` ve `theme-init.js`
 *    KLASİK betik (modül değil) ve global isim tanımlıyorlar
 *    (`window.okamiCerez` gibi); ad kısaltma bu sınıfta sessiz kırılma üretir
 *    ve belirtisi "sayfa açılıyor ama bir şey çalışmıyor" olur. Kullanıcının
 *    kapatmak istediği şey yorumlardı; onlar tamamen gidiyor, geri kalan risk
 *    alınmıyor. Ad kısaltma istenirse `minifyIdentifiers` açılır, ama önce her
 *    dosyanın global sözleşmesi çıkarılmalı.
 *
 * ⚠️ DEPODAKİ DOSYAYA DOKUNULMUYOR. Bu betik yalnız Docker imajı derlenirken
 *    çalışıyor (`Dockerfile`), yani çalışma ağacındaki ve CI checkout'undaki
 *    kopyalar okunaklı kalıyor. Bu ŞART: panel kaynağını düz metin olarak
 *    okuyan onlarca nöbetçi test var, ayrıca ajanlar da okuyor. Bunu bir
 *    `prebuild`e ya da CI'nın verify adımına bağlama.
 *
 * ⚠️⚠️ PANEL ARTIK TEK DOSYA DEĞİL (08-16). `public/app.js` `panel/` altında
 *    dokuz parçaya bölündü; burada parçalar TEK TEK temizleniyor ve sunucu
 *    açılışta birleştirip `/app.js` olarak veriyor (`server.js` ->
 *    `PANEL_PARCALARI`). Tarayıcıya giden metin yine tek ve yine yorumsuz.
 *    Parça eklenirse aşağıdaki HEDEFLER listesine de eklenmeli; nöbetçi
 *    `test/panel-parca-butunlugu.test.js` bunu kolluyor.
 *
 * ⚠️ `?v=` DAMGASINA DOKUNMAK GEREKMİYOR. `server.js` -> `assetVer()` dosyanın
 *    SHA1'ini SUNUCU AÇILIŞINDA hesaplıyor, yani sıkıştırılmış dosyayı görüyor
 *    ve damga kendiliğinden doğru çıkıyor. Sıkıştırmayı açılıştan sonraya
 *    taşırsan bu kırılır ve tarayıcılar eski dosyada takılı kalır.
 *
 * ⚠️ MODÜL/BETİK AYRIMI KORUNUYOR: `transform` kullanılıyor, `build` değil.
 *    `build` sarmalayıcı ekleyebilir; `app.js` `type="module"`, `cerez.js` ise
 *    klasik betik ve `<head>`de async DEĞİL (sırası kritik, gtag'den önce
 *    çalışmak zorunda).
 */
import { transform } from 'esbuild';
import { readFile, writeFile, stat } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const KOK = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/* ─── ŞABLON DİZGİSİ İÇİNDEKİ HTML YORUMLARI ───
   esbuild bunlara DOKUNAMAZ ve dokunmaması da doğru: `<!-- ... -->` bir JS
   yorumu değil, şablon dizgisinin İÇERİĞİ, yani veri. Ölçüm (08-15):
   `public/app.js` içinde 121 tane var ve hepsi DOM'a basılıyor, yani hem
   servis edilen dosyada hem "öğeyi incele"de görünüyorlar.

   ⚠️⚠️ TOPTAN SİLMEK ÜRÜNÜ KIRAR. İkisi ürün çıktısı: `<!-- Okami -->` ve
      `<!-- /Okami -->` müşterinin sitesine giren snippet'in sınır işaretleri.
      Enjektör bu işaretlere göre kendi bloğunu buluyor ve güncelliyor.

   AYRIM: 121'in 37'si kısa ve tek satır (düzen etiketleri: "SOL KOLON",
   "/ekran: seo", ve iki ürün işaretçisi) ve hiçbir şey açık etmiyorlar.
   Kalan 84'ü çok satırlı ya da uzun, ve asıl iç muhakeme onlarda. Kural bu
   ölçüme dayanıyor: ÇOK SATIRLI VEYA UZUN olanı sil, kısa tek satırlığı bırak.

   ⚠️ İkinci emniyet: `KORUNAN` listesi uzunluktan BAĞIMSIZ olarak korur.
      İleride 40 karakterden uzun bir ürün işaretçisi eklenirse uzunluk kuralı
      onu sessizce silerdi; belirtisi "müşterinin snippet'i güncellenmiyor"
      olurdu ve sebebini bulmak çok zor olurdu. Nöbetçi:
      `test/servis-edilen-yorumlar.test.js`. */
const KORUNAN = ['Okami', '/Okami'];
const UZUNLUK_ESIGI = 40;

export function htmlYorumlariniAyikla(kod) {
  let silinen = 0;
  const cikti = kod.replace(/<!--([\s\S]*?)-->/g, (tam, govde) => {
    const sade = govde.trim();
    if (KORUNAN.includes(sade)) return tam;
    if (!govde.includes('\n') && sade.length < UZUNLUK_ESIGI) return tam;
    silinen += 1;
    return '';
  });
  return { kod: cikti, silinen };
}

/* Servis edilen betikler. `landing/public/cerez.js` de burada: Next `public/`
   altını olduğu gibi kopyalıyor, yani o kopya da yorumlarıyla yayınlanıyor.
   İki kopya ayrışmamalı (gerekçe dosyanın kendi başında). */
const HEDEFLER = [
  /* ⚠️ Panel artık tek dosya değil: kaynak `panel/` altında dokuz parça,
     sunucu açılışta birleştirip `/app.js` olarak veriyor (gerekçe
     `server.js` -> `PANEL_PARCALARI`). Yorumları burada, parça parça
     siliyoruz; birleşim de doğal olarak yorumsuz çıkıyor.
     ⚠️ Parça eklenirse buraya da yazılacak, yoksa o parçanın yorumları
        canlıda okunabilir kalır. Nöbetçi test listeyi kolluyor. */
  'panel/00-cekirdek.js',
  'panel/01-sihirbaz.js',
  'panel/02-hesap.js',
  'panel/03-kilavuz.js',
  /* `03` numarasını 08-19'da silinen `03-tenant.js` boşaltmıştı; 09-01'de
     `03-kilavuz.js` (ekran kılavuzları) aldı. Eski not: numara
     bilerek boş bırakıldı, gerekçe `server.js` -> PANEL_PARCALARI. */
  'panel/04-injector.js',
  'panel/05-genel-bakis.js',
  'panel/06-veri.js',
  'panel/07-admin.js',
  'panel/08-studio.js',
  'panel/08b-komuta.js',
  'panel/08c-strateji.js',
  'panel/08d-uretken.js',
  'panel/08e-dagitim.js',
  /* ⚠️ "08g" bilerek: aynı turda başka bir iş kolu "08f"yi kullanabilir ve iki
     parçanın aynı adı alması üç listeyi birden çakıştırır. Numara boşluğunun
     bedeli sıfır. */
  'panel/08g-sohbet.js',
  'panel/08h-demo.js',
  'panel/08i-rapor.js',
  'panel/09-yonlendirme.js',
  'public/cerez.js',
  'public/odeme.js',
  'public/tesekkur.js',
  'public/theme-init.js',
  /* ⚠️⚠️ 08-20'DE EKLENDİ, LİSTEDE OLMADIKLARI HÂLDE İÇLERİNDE "build:js
     yorumları siliyor" YAZIYORDU. Yani dosyanın kendi güvencesi yanlıştı ve
     tam da o yüzden kimse kontrol etmedi. İkisi de `express.static` ile
     servis ediliyor (`next.config.ts` Express'e yönlendiriyor) ve içerikleri
     yetki mimarisini, uç yollarını ve geçmiş bir hatayı anlatıyordu. */
  'public/yazipaneli.js',
  'public/guncellemepaneli.js',
  'landing/public/cerez.js',
];

/* ─── SERVİS EDİLEN HTML KABUKLARI ───
   ⚠️⚠️ YAPISAL BOŞLUK (08-20 taraması). Bu betik tasarımı gereği yalnız `.js`
      işliyordu; oysa `public/app.html` TEK BAŞINA tüm `panel/*.js`
      yorumlarından fazla iç not taşıyor (621 satır) ve `/dashboard`, `/login`,
      `/register`, `/admin`, `/billing`, `/profil` dâhil her panel adresinde
      aynı belge basılıyor. `serveVersionedHtml` hiçbir şey silmiyor, yalnız
      `?v=` damgası ve nonce ekliyor.
   ⚠️ İki katman birden temizleniyor: HTML yorumları (`<!-- -->`) ve `<style>`
      bloklarının içindeki CSS yorumları. İkincisi ağırlıklı olan; `app.html`in
      iç notlarının çoğu satır içi stil bloklarında.
   ⚠️ CSS için REGEX DEĞİL esbuild kullanılıyor: gerçek ayrıştırıcı, `content`
      değeri içindeki `/*` gibi bir diziyi yorum sanmıyor. */
const HTML_HEDEFLER = [
  'public/app.html',
  'public/odeme.html',
  'public/tesekkur.html',
  'public/yazipaneli.html',
  'public/guncellemepaneli.html',
];

/** `<style>` bloklarını esbuild ile yeniden yazar (yorumlar düşer). */
export async function stilYorumlariniAyikla(html) {
  const parcalar = [...html.matchAll(/(<style[^>]*>)([\s\S]*?)(<\/style>)/g)];
  let cikti = html;
  let silinenBayt = 0;
  for (const [tam, ac, govde, kapa] of parcalar) {
    const { code } = await transform(govde, { loader: 'css', minify: false });
    silinenBayt += govde.length - code.length;
    /* ⚠️ FONKSİYONLU DEĞİŞTİRME: dize hâlindeki yerine-koyma değeri `$&`, `$'`
       gibi desenleri ÖZEL sayıyor. CSS'te seyrek, JS'te sık (bkz. aşağıdaki
       betik ayıklayıcı); ikisinde de aynı güvenli yol kullanılıyor. */
    cikti = cikti.replace(tam, () => ac + code + kapa);
  }
  return { kod: cikti, silinenBayt };
}

/**
 * SATIR İÇİ `<script>` GÖVDELERİNDEN JS YORUMLARINI SİLER.
 *
 * ⚠️⚠️ BU BOŞLUK 08-20'DE CANLIDA ÖLÇÜLDÜ. HTML kabukları için yalnız iki şey
 *    temizleniyordu: `<!-- -->` yorumları ve `<style>` içindeki CSS yorumları.
 *    Satır içi `<script>` gövdeleri HİÇ işlenmiyordu ve `public/tesekkur.html`
 *    tam da orada 1.517 baytlık iç not taşıyordu (4 adet ⚠️): Google Ads
 *    dönüşüm bloğunun neden birebir oraya konduğu, hangi değerin örnek olduğu,
 *    tekilleştirmenin nasıl çalıştığı. Sayfayı ÖDEME YAPAN her müşteri görüyor.
 *
 * ⚠️ `application/ld+json` ATLANIYOR: o gövde JSON, JS değil. Ayrıştırıcıdan
 *    geçirmek şemayı bozar (ve zaten yorum taşımıyor).
 * ⚠️ `src` TAŞIYAN etiket atlanıyor: gövdesi boş, dosyanın kendisi ayrıca
 *    `HEDEFLER` listesinde temizleniyor.
 * ⚠️ AÇILIŞ ETİKETİ AYNEN KORUNUYOR: `nonce="__CSP_NONCE__"` yer tutucusu orada
 *    ve sunucu istek başına onu dolduruyor; etiketi yeniden üretmek nonce'u
 *    düşürür ve CSP betiği bloklar.
 * ⚠️ `minify:false` YETERLİ: esbuild yorumları o kipte de siliyor, yalnız
 *    `/*!` yasal yorumlarını bırakıyor. Ad kısaltma AÇILMIYOR; gerekçe dosyanın
 *    başında (bu betikler global sözleşme taşıyor).
 */
export async function betikYorumlariniAyikla(html) {
  const parcalar = [...html.matchAll(/(<script([^>]*)>)([\s\S]*?)(<\/script>)/g)];
  let cikti = html;
  let silinenBayt = 0;
  for (const [tam, ac, oznitelik, govde, kapa] of parcalar) {
    if (/\ssrc=/i.test(oznitelik)) continue;
    if (/type\s*=\s*["'][^"']*json/i.test(oznitelik)) continue;
    if (!govde.trim()) continue;
    const { code } = await transform(govde, { loader: 'js', minify: false });
    silinenBayt += govde.length - code.length;
    cikti = cikti.replace(tam, () => ac + '\n' + code + kapa);
  }
  return { kod: cikti, silinenBayt };
}

function kb(n) { return `${(n / 1024).toFixed(1)} KB`; }

/* Doğrudan çalıştırılmadıysa (testten içe aktarıldıysa) dosya yazma. */
const dogrudanCalisiyor = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (!dogrudanCalisiyor) {
  // Test yalnız `htmlYorumlariniAyikla`yı istiyor; aşağısı çalışmasın.
} else {

/* ⚠️⚠️ ÇALIŞMA AĞACINI KORUYAN KAPI (08-20'de ihtiyaç ÖLÇÜLDÜ).
   Bu dosyanın başlığı "DEPODAKİ DOSYAYA DOKUNULMUYOR" diyordu ama bunu
   HİÇBİR ŞEY ZORLAMIYORDU: betik yerelde elle çalıştırıldığında `panel/`
   altındaki dokuz kaynağı ve beş HTML kabuğunu YERİNDE sıkıştırıyor. Bu
   oturumda tam olarak o oldu (bir "--dry-run" varsayımıyla çalıştırıldı, öyle
   bir bayrak yok) ve 21 dosya sıkıştırılmış hâlde kaldı; `git checkout` ile
   geri alındı ama fark edilmeseydi okunaklı kaynak commit'lenebilirdi.
   Deponun kendi dersi: "dosyanın KENDİ güvencesi yanlıştı ve tam da o yüzden
   kimse kontrol etmedi."
   ⚠️ AYIRT EDİCİ İŞARET `.git`: `.dockerignore` onu bağlamdan çıkarıyor, yani
      imajın içinde `.git` YOK. Ortam değişkeni ya da yeni bir bayrak
      gerekmiyor; Dockerfile değişmeden çalışmaya devam ediyor.
   ⚠️ `--yaz` bilerek var: birinin gerçekten yerelde çıktı üretmesi gerekirse
      yol kapalı değil, ama SESSİZ değil. */
if (existsSync(path.join(KOK, '.git')) && !process.argv.includes('--yaz')) {
  console.error([
    'build:js YEREL ÇALIŞMA AĞACINDA ÇALIŞTIRILMADI.',
    '',
    'Bu betik dosyaları YERİNDE sıkıştırıyor ve yalnız Docker imajı derlenirken',
    'çalışmalı (Dockerfile). Depodaki panel kaynağı okunaklı kalmak zorunda:',
    'onlarca nöbetçi test onu düz metin olarak okuyor.',
    '',
    'Gerçekten yerelde çıktı üretmek istiyorsan: node scripts/build-js.mjs --yaz',
    '(sonrasında `git checkout -- panel/ public/ landing/public/` ile geri al.)',
  ].join('\n'));
  process.exit(1);
}

let toplamOnce = 0;
let toplamSonra = 0;
let islenen = 0;
let toplamHtmlYorum = 0;

for (const bagil of HEDEFLER) {
  const yol = path.join(KOK, bagil);
  let kaynak;
  try {
    kaynak = await readFile(yol, 'utf8');
  } catch {
    /* Dosya yoksa sessizce geç: landing ayrı imajda derleniyor ve o bağlamda
       `public/` altı bulunmuyor. Eksik dosya hata değil. */
    continue;
  }
  const oncekiBoyut = (await stat(yol)).size;

  const sonuc = await transform(kaynak, {
    /* Yorumları ve boşlukları siler. `minifySyntax` ve `minifyIdentifiers`
       BİLEREK kapalı (gerekçe dosyanın başında). */
    minifyWhitespace: true,
    minifySyntax: false,
    minifyIdentifiers: false,
    /* `/*! ... *\/` ve @license taşıyan bloklar da dâhil HİÇBİR yorum kalmasın.
       Varsayılan bunları koruyor; bizim yorumlarımızın bir kısmı uzun blok
       yorumu ve burada istisna istemiyoruz. */
    legalComments: 'none',
    /* Hedef, tarayıcıda çalışan sürümle aynı kalsın; esbuild'in daha eskiye
       çevirmesini istemiyoruz (çeviri = davranış değişikliği riski). */
    target: 'es2022',
    loader: 'js',
    sourcefile: bagil,
  });

  const ayiklanan = htmlYorumlariniAyikla(sonuc.code);
  toplamHtmlYorum += ayiklanan.silinen;

  await writeFile(yol, ayiklanan.kod, 'utf8');
  const sonrakiBoyut = (await stat(yol)).size;
  toplamOnce += oncekiBoyut;
  toplamSonra += sonrakiBoyut;
  islenen += 1;
  const kazanc = oncekiBoyut ? Math.round((1 - sonrakiBoyut / oncekiBoyut) * 100) : 0;
  console.log(`  ${bagil.padEnd(26)} ${kb(oncekiBoyut).padStart(10)} -> ${kb(sonrakiBoyut).padStart(10)}  (-%${kazanc}, ${ayiklanan.silinen} html yorumu)`);
}

/* ─── HTML KABUKLARI ───
   Betiklerden sonra koşuyor; ikisi bağımsız, biri diğerinin çıktısını
   okumuyor. Dosya yoksa sessizce geçiyor (landing imajında `public/` yok). */
let htmlIslenen = 0;
let htmlOnce = 0;
let htmlSonra = 0;
for (const bagil of HTML_HEDEFLER) {
  const yol = path.join(KOK, bagil);
  let kaynak;
  try { kaynak = await readFile(yol, 'utf8'); } catch { continue; }
  const oncekiBoyut = (await stat(yol)).size;

  const stil = await stilYorumlariniAyikla(kaynak);
  /* ⚠️ SIRA: önce satır içi betikler, sonra HTML yorumları. Tersi de çalışırdı
     ama betik gövdesi içindeki `<!--` dizisi (JS'te geçerli bir yorum başlangıcı
     değil ama bir dizede olabilir) HTML ayıklayıcısına yem olmasın. */
  const betik = await betikYorumlariniAyikla(stil.kod);
  const ayiklanan = htmlYorumlariniAyikla(betik.kod);

  await writeFile(yol, ayiklanan.kod, 'utf8');
  const sonrakiBoyut = (await stat(yol)).size;
  htmlOnce += oncekiBoyut;
  htmlSonra += sonrakiBoyut;
  htmlIslenen += 1;
  const kazanc = oncekiBoyut ? Math.round((1 - sonrakiBoyut / oncekiBoyut) * 100) : 0;
  console.log(`  ${bagil.padEnd(26)} ${kb(oncekiBoyut).padStart(10)} -> ${kb(sonrakiBoyut).padStart(10)}  (-%${kazanc}, ${ayiklanan.silinen} html yorumu, ${betik.silinenBayt} bayt betik yorumu)`);
}

if (!islenen && !htmlIslenen) {
  console.log('build:js — servis edilen dosya bulunamadı, atlandı.');
} else {
  if (htmlIslenen) {
    const hk = htmlOnce ? Math.round((1 - htmlSonra / htmlOnce) * 100) : 0;
    console.log(`build:js — ${htmlIslenen} html kabuğu, ${kb(htmlOnce)} -> ${kb(htmlSonra)} (-%${hk}).`);
  }
  const kazanc = toplamOnce ? Math.round((1 - toplamSonra / toplamOnce) * 100) : 0;
  console.log(`build:js — ${islenen} dosya, ${kb(toplamOnce)} -> ${kb(toplamSonra)} (-%${kazanc}); js yorumları ve ${toplamHtmlYorum} html yorumu silindi.`);
}

}
