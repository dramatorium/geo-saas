/**
 * PANELİN TELEFON UYUMU (08-29).
 *
 * ⚠️⚠️ NEDEN VAR. Paneli telefonda ölçtüğümüzde dört ayrı kusur çıktı ve
 *    hiçbirinin nöbetçisi yoktu; dördü de masaüstünde HİÇBİR belirti vermiyor,
 *    yani bir sonraki tasarım turunda sessizce geri gelebilirler:
 *      1. 22 yazılabilir alan ekranda 15,6px çiziliyordu → iOS her dokunuşta
 *         sayfayı yakınlaştırıyor ve GERİ SIKIŞTIRMIYOR.
 *      2. Gezinme tek yoldan (sol üst hamburger) yapılıyordu.
 *      3. Tablolar yatay kaydırma kutusundaydı: Portföy 390px'lik ekranda
 *         804px / 7 sütun.
 *      4. Geri-al bildirimi 432px çizilip ekrandan taşıyordu.
 *
 * ⚠️⚠️ BU DOSYA KAYNAK OKUR, TARAYICI AÇMAZ. Gerçek hüküm iPhone
 *    simülatöründe verildi (ölçümler yorumların içinde); burada kollanan şey
 *    o hükmün KODDA durup durmadığı. İkisi farklı iş: tarayıcı ölçümü "bugün
 *    doğru mu" der, bu dosya "yarın da doğru kalacak mı" der.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const oku = (yol) => readFileSync(new URL(`../${yol}`, import.meta.url), 'utf8');

const APP = oku('public/app.html');
const GENEL = oku('panel/05-genel-bakis.js');
const VERI = oku('panel/06-veri.js');
const HESAP = oku('panel/02-hesap.js');
const ADMIN = oku('panel/07-admin.js');
/* ⚠️ Tarama şeridi (`tr-bar`) 09-yonlendirme'de; sınıf kullanımı aranırken
   yalnız iki parçaya bakmak onu "kullanılmıyor" sayıyordu. */
const YONLENDIRME = oku('panel/09-yonlendirme.js');

/** Yorumları atar: iddialar yalnız GERÇEK kural/kod üzerinde kurulsun. */
function kaynak(metin) {
  return metin.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
}

/**
 * Aynı imzayı taşıyan TÜM `@media` bloklarının gövdelerini birleştirip döndürür.
 *
 * ⚠️⚠️ "TÜM" ŞART, İLK DEĞİL. İlk yazımda `indexOf` ile yalnız ilk blok
 *    alınıyordu ve üç iddia haksız yere kırmızı verdi: telefon kuralları
 *    `@media (max-width:672px) and (pointer:coarse)` imzasını taşıyan İKİ ayrı
 *    blokta duruyor (biri tablo→kart, biri çubuk + bildirim) ve stil sayfasında
 *    ikisinin arasında başka kurallar var. Tek blok varsayan bir ayrıştırıcı,
 *    kuralın nerede durduğuna göre sessizce yeşil ya da haksızca kırmızı verir.
 */
function medyaBlogu(css, imza) {
  const govdeler = [];
  let ara = 0;
  for (;;) {
    const bas = css.indexOf(imza, ara);
    if (bas === -1) break;
    const i = css.indexOf('{', bas);
    if (i === -1) break;
    let derinlik = 0;
    let son = -1;
    for (let j = i; j < css.length; j += 1) {
      if (css[j] === '{') derinlik += 1;
      else if (css[j] === '}') {
        derinlik -= 1;
        if (derinlik === 0) { son = j; break; }
      }
    }
    if (son === -1) break;
    govdeler.push(css.slice(i + 1, son));
    ara = son + 1;
  }
  return govdeler.length ? govdeler.join('\n') : null;
}

/* ═══════════ 1) iOS ZORLA YAKINLAŞTIRMA ═══════════ */

test('⚠️⚠️ panelin yazılabilir alanları dokunmatikte 16px sınırının ÜSTÜNDE', () => {
  const css = kaynak(APP);
  const blok = medyaBlogu(css, '@media (pointer:coarse)');
  assert.ok(blok, '`.okp` kapsamındaki `@media (pointer:coarse)` bloğu bulunamadı');

  /* ⚠️ `.okami-auth` bloğu (giriş/kurulum ekranları) AYRI ve daha eski; onu
     bulup "tamam" demek 08-29'da tam olarak yapılan hataydı. Aranan blok
     panelin kendi bloğu, ölçüt de `.okp` seçicilerinin varlığı. */
  assert.match(
    blok,
    /\.okp \.input\b/,
    'panelin ana girdi bileşeni (`.okp .input`) dokunmatik kuralında yok; '
    + 'ÖLÇÜLDÜ (iPhone 17, 390px): bu tek seçici 22 alanı birden besliyor '
    + '(fatura profili, WordPress bağlantısı, profil, ayarlardaki üç parola alanı)',
  );
  assert.match(blok, /\.okp textarea\b/, '`.okp textarea` kapsam dışı; metin alanı da odaklanınca yakınlaştırıyor');
  assert.match(blok, /\.okp select\b/, '`.okp select` kapsam dışı; açılır liste de odaklanabilir bir alan');

  /* Kuralın kendisi: bu seçicilere gerçekten bir font boyutu veriliyor mu. */
  assert.match(
    blok,
    /\.okp \.input[^{}]*\{[^}]*font-size:var\(--tap-yazi\)/,
    'seçiciler duruyor ama `font-size` verilmiyor; kural etkisiz',
  );
});

test('⚠️⚠️ dokunma yazı jetonu `zoom` BÖLENİYLE yazılmış (düz 16px değil)', () => {
  const css = kaynak(APP);
  const jeton = css.match(/--tap-yazi:([^;]+);/);
  assert.ok(jeton, '`--tap-yazi` jetonu tanımlı değil');

  /* ⚠️⚠️ ÖLÇÜLMÜŞ SEBEP: `.okp` kökü `zoom:1.2` uyguluyor ve iOS sınırı
     EKRANDAKİ boyuta göre işletiyor (iPhone 17'de beş varyantla doğrulandı:
     zoom1.2+13px → ölçek 1.026 yakınlaştırdı, zoom1.2+13,34px → 1.000).
     Düz `16px` yazmak sınırı aşar ama ekranda 19,2px çizer, yani panelin
     13px'lik tasarım ölçeğini %23 şişirir. */
  assert.match(
    jeton[1],
    /calc\(\s*16px\s*\/\s*1\.2\s*\)/,
    'jeton `zoom:1.2` bölenini kaybetmiş. Düz `16px` yazmak ekranda 19,2px demek; '
    + 'sınır EKRANDAKİ boyuta göre işliyor, yazılan CSS değerine göre değil',
  );

  /* Kardeş jeton aynı böleni kullanıyor; ikisi ayrışırsa biri yanlış olur. */
  const tap = css.match(/--tap:([^;]+);/);
  assert.ok(tap, '`--tap` jetonu kaybolmuş');
  assert.match(tap[1], /\/\s*1\.2/, '`--tap` böleni değişmiş; `--tap-yazi` ile ayrışır');
});

test('⚠️⚠️ panel girdileri SATIR İÇİ `font-size` taşımıyor (kural onlara ulaşamaz)', () => {
  /* ⚠️⚠️ ÖLÇÜLMÜŞ SINIF (08-29): dokunmatik kuralı yazıldıktan SONRA bile beş
     alan 15,6px kaldı. Sebep, üç ayrı yerde elle yazılmış bir girdi stili
     dizesiydi (`background:...;font-size:13px;...`); satır içi stil hiçbir CSS
     kuralıyla ezilemez, yani kusur sessizdi. Üçü de `.input` sınıfına geçirildi.
     Bu iddia o kalıbın geri gelmesini engelliyor. */
  /* ⚠️⚠️ ÖLÇÜT "SATIR İÇİ FONT VAR MI" DEĞİL, "EKRANDA 16'YA ULAŞIYOR MU".
     İlk yazımda satır içi `font-size` KÖRÜ KÖRÜNE yasaklanmıştı ve 2FA kod
     alanı (`totpCode`, bilerek 18px, ortalanmış, harf aralıklı) haksız yere
     kırmızı verdi. O alan 18 × 1,2 = 21,6px çiziyor, yani sınırın çok üstünde
     ve satır içi stili tasarımın bir parçası. Yasak, kusuru değil kalıbı
     kolluyordu.
     ⚠️ ÇARPAN KAYNAKTAN OKUNUYOR: `zoom` değeri değişirse eşik kendiliğinden
        kayar, testte ikinci bir sabit durmaz. */
  const zoomEsl = kaynak(APP).match(/\.okp\{[^}]*zoom:([\d.]+)/);
  assert.ok(zoomEsl, '`.okp` kökündeki `zoom` okunamadı; eşik hesaplanamaz');
  const zoom = Number(zoomEsl[1]);
  assert.ok(zoom > 0, `zoom değeri anlamsız: ${zoomEsl[1]}`);

  const KAYNAKLAR = [['panel/06-veri.js', VERI], ['panel/07-admin.js', ADMIN],
    ['panel/02-hesap.js', HESAP], ['panel/05-genel-bakis.js', GENEL]];
  const kacaklar = [];
  let taranan = 0;
  for (const [ad, metin] of KAYNAKLAR) {
    const kod = kaynak(metin);
    /* `<input` ya da `<textarea` etiketinin İÇİNDE font-size arıyoruz. */
    for (const m of kod.matchAll(/<(input|textarea)\b[^>]*>/g)) {
      taranan += 1;
      const stil = m[0].match(/style\s*=\s*["']([^"']*)["']/);
      if (!stil) continue;
      const fs = stil[1].match(/font-size:\s*([\d.]+)px/);
      if (!fs) continue;
      const ekranda = Number(fs[1]) * zoom;
      if (ekranda < 16) {
        kacaklar.push(`${ad}: ${fs[1]}px -> ekranda ${ekranda.toFixed(1)}px · ${m[0].slice(0, 90)}`);
      }
    }
  }
  /* ⚠️ Tarayıcının gerçekten bir şey gördüğünü doğrula: desen bozulursa hiç
     eşleşme olmaz, hiç kaçak bulunmaz ve test SESSİZCE yeşil kalır. */
  assert.ok(taranan >= 20, `beklenenden az girdi etiketi tarandı (${taranan}); desen bozulmuş olabilir`);
  assert.deepEqual(
    kacaklar,
    [],
    'Panel girdisi SATIR İÇİ `font-size` ile 16px sınırının ALTINA düşüyor:\n  '
    + kacaklar.join('\n  ') + '\n\n'
    + 'Satır içi stil `@media (pointer:coarse)` kuralıyla ezilemez, yani iOS bu alanda '
    + 'sayfayı yakınlaştırmaya devam eder ve kusurun masaüstünde HİÇBİR belirtisi olmaz.\n'
    + 'Doğrusu panelin girdi bileşenini kullanmak: class="input".',
  );
});

/* ═══════════ 2) ALT GEZİNME ÇUBUĞU ═══════════ */

test('⚠️ alt gezinme çubuğu var ve YALNIZ telefon + dokunmatikte görünüyor', () => {
  const css = kaynak(APP);
  assert.match(css, /\.okp \.tabbar\{\s*display:none;/, 'çubuk varsayılan olarak gizli değil; masaüstünde de çıkar');

  const blok = medyaBlogu(css, '@media (max-width:672px) and (pointer:coarse)');
  assert.ok(blok, 'çubuğun görünme koşulu (`max-width:672px` VE `pointer:coarse`) bulunamadı');
  assert.match(blok, /\.okp \.tabbar\{[^}]*display:flex/, 'çubuk telefon dalında görünür kılınmıyor');

  /* ⚠️ İKİ ŞART BİRDEN: yalnız genişliğe bakmak dar pencereli masaüstüne
     parmak çubuğu koyar, yalnız `coarse`a bakmak yatay tablette 5 sekmeyi
     sekiz santime yayar.
     ⚠️ KONTROL BLOK GÖVDESİNDEN OKUNUYOR: ilk yazımda tüm stil sayfasında
        tembel bir desen aranıyordu ve o desen blok sınırlarını AŞIP haksız
        kırmızı verdi (genişlik bloğu ile çubuk kuralı arasında başka kurallar
        var). Doğru soru "çubuk şu bloğun İÇİNDE mi". */
  const genislikBlogu = medyaBlogu(css, '@media (max-width:672px){');
  if (genislikBlogu) {
    assert.doesNotMatch(
      genislikBlogu,
      /\.okp \.tabbar\b/,
      'çubuk yalnız genişliğe bakan bir blokta açılmış; fareyle kullanılan dar pencerede de çıkar',
    );
  }
});

test('⚠️⚠️ çubuğun yüksekliği ile içeriğin alt payı AYNI jetondan okunuyor', () => {
  /* ⚠️⚠️ İlk yazımda çubuk içeriğine göre büyüyordu (ölçüldü: 65px) ama pay
     elle 56px yazılmıştı; yalnız `zoom:1.2` çarpanı sayesinde kazara
     yetiyordu. İkon boyu değişse sayfanın son satırı çubuğun altında
     kaybolurdu ve kimse fark etmezdi. */
  const css = kaynak(APP);
  const blok = medyaBlogu(css, '@media (max-width:672px) and (pointer:coarse)');
  assert.ok(blok, 'telefon bloğu bulunamadı');
  assert.match(blok, /--tabbar-h:\s*\d+px/, '`--tabbar-h` jetonu tanımlı değil');
  assert.match(blok, /\.okp \.tabbar\{[^}]*height:calc\(var\(--tabbar-h\)/, 'çubuğun yüksekliği jetondan okunmuyor');
  assert.match(
    blok,
    /\.okp\{ padding-bottom:calc\(var\(--tabbar-h\)/,
    'içeriğin alt payı jetondan okunmuyor; sayfanın son satırı sabit çubuğun altında kalır',
  );
  /* Güvenli alan İKİSİNDE de var: iPhone ana ekran çizgisi çubuğu aşağıdan yiyor. */
  assert.match(blok, /height:calc\(var\(--tabbar-h\) \+ env\(safe-area-inset-bottom\)\)/, 'çubuk güvenli alanı hesaba katmıyor');
});

test('⚠️⚠️ alt çubuk plan kilidinin DÖRDÜNCÜ yüzeyi olarak listede', () => {
  /* ⚠️⚠️ `navKilidiniUygula` plan yüzünden kapalı ekranların bağlantısını üç
     yüzeyden siliyordu (üst navbar, çekmece, footer). Alt çubuk dördüncü
     yüzey; listeye eklenmezse kilitli ekrana en görünür kapı açık kalır. */
  const kod = kaynak(GENEL);
  const fn = kod.slice(kod.indexOf('function navKilidiniUygula'));
  const govde = fn.slice(0, fn.indexOf('\n}'));
  assert.match(govde, /\.nav a\[data-screen/, 'üst navbar kilit listesinden düşmüş');
  assert.match(govde, /\.drawer a\[data-screen/, 'çekmece kilit listesinden düşmüş');
  assert.match(govde, /\.foot-col a\[data-screen/, 'footer kilit listesinden düşmüş');
  assert.match(
    govde,
    /\.tabbar a\[data-screen/,
    'ALT ÇUBUK kilit listesinde yok: plan yüzünden kapalı bir ekrana dördüncü bir kapı açık kalır',
  );
});

test('⚠️ ekran değişince alt çubuk da senkronlanıyor (nerede olduğunu doğru söylüyor)', () => {
  const kod = kaynak(GENEL);
  const fn = kod.slice(kod.indexOf('function ovSwitch'));
  const govde = fn.slice(0, fn.indexOf('\n  }'));
  assert.match(
    govde,
    /\.tabbar a\[data-screen\]/,
    '`ovSwitch` alt çubuğu güncellemiyor; çekmeceden başka ekrana geçen kullanıcıya '
    + 'çubuk hâlâ önceki ekranı vurgulu gösterir',
  );
  assert.match(
    govde,
    /aria-current/,
    'seçili sekme yalnız RENKLE işaretleniyor; ekran okuyucu kullanıcısı nerede olduğunu duyamaz',
  );
});

test('⚠️ çekmecenin durumunu TEK yazıcı yazıyor (üç yerde elle yazılmıyor)', () => {
  /* ⚠️⚠️ Durum üç yerde birden duruyor (çekmecenin `open` sınıfı, perdenin
     `display`i, tetikleyicilerin `aria-expanded`ı) ve her çağrı yeri bunu elle
     yazıyordu. İkinci bir tetikleyici eklendiği an sessiz ayrışma üretiyordu:
     alttan açılan çekmece üstteki hamburger'in `aria-expanded`ını 'false'
     bırakır ve ekran okuyucu "kapalı" der.
     ⚠️ 08-29 ikinci turunda "Menü" öğesi alt çubuktan kaldırıldı ve geriye tek
        tetikleyici kaldı; yazıcı yine de KORUNUYOR, çünkü kolladığı şey
        tetikleyici sayısı değil kalıp. Liste tek elemanlıyken de doğru. */
  const kod = kaynak(GENEL);
  assert.match(kod, /function cekmeceAcKapa\(/, 'çekmece için tek yazıcı yok');
  assert.match(
    kod,
    /const CEKMECE_TETIKLERI\s*=\s*\[[^\]]*'hambBtn'[^\]]*\]/,
    'tetikleyici listesi yok; durum yine üç yerde elle yazılıyor olabilir',
  );
  /* Kapatma yolları da aynı yazıcıdan geçmeli. */
  const kapatmaSayisi = (kod.match(/cekmeceAcKapa\(false\)/g) || []).length;
  assert.ok(
    kapatmaSayisi >= 3,
    `çekmeceyi kapatan yollardan bazıları yazıcıyı atlıyor (yalnız ${kapatmaSayisi} çağrı bulundu); `
    + 'atlayan yol tetikleyicilerin `aria-expanded`ını bayat bırakır',
  );
});

test('⚠️⚠️ ALT ÇUBUK DÖRT BÖLÜM + YUVARLAK DÜĞME, hiçbir bölüm ULAŞILAMAZ değil', () => {
  /* ⚠️⚠️ BU İDDİA 10-04'TE YENİDEN YAZILDI VE SEBEBİ BİR KULLANICI KARARI.
     ESKİ KARAR (08-29): "menü kısmı olmasın, tüm kısımlar alttaki şeylerde
     olsun, sığmazsa iphone kamerasındaki gibi kaydırılsın". Çubuk sekiz
     bölümü yatay kaydırarak taşıyordu ve bu iddia "kaçış öğesi YOK" diye
     `<button>` aramasını bile yasaklıyordu.
     YENİ KARAR (10-04): tasarım referansının mobil çubuğunda DÖRT öğe +
     ortada yuvarlak düğme var; kullanıcı önce "tamamen bu olacak", sonra bu
     fark gösterilince "onu da yap" dedi.

     ⚠️⚠️ KOLLANAN ŞEY DEĞİŞMEDİ: "hiçbir bölüm telefonda ULAŞILAMAZ olmasın".
        Değişen, nasıl ulaşıldığı. Beş ikincil bölüm çubuktan GİZLENİYOR ama
        silinmiyor ve "Daha fazla" çekmecesi listeyi ÇUBUĞUN KENDİSİNDEN
        okuyor; yani hem plan kilidi kendiliğinden işliyor hem de buradaki
        sayım tam kalıyor. */
  const kod = kaynak(GENEL);

  const cubuk = kod.match(/<nav class="tabbar"[\s\S]*?<\/nav>/);
  assert.ok(cubuk, 'alt çubuk markup bulunamadı');
  const cubukEkranlari = [...cubuk[0].matchAll(/data-screen="([a-z]+)"/g)].map((m) => m[1]);

  const cekmece = kod.match(/<aside class="drawer"[\s\S]*?<\/aside>/);
  assert.ok(cekmece, 'çekmece markup bulunamadı');
  const cekmeceEkranlari = [...cekmece[0].matchAll(/data-screen="([a-z]+)"/g)].map((m) => m[1]);

  assert.ok(cekmeceEkranlari.length >= 6, `çekmeceden yalnız ${cekmeceEkranlari.length} bölüm okundu; ayrıştırma bozulmuş olabilir`);
  /* ⚠️ TAM LİSTE HÂLÂ ÇUBUKTA: gizlenen bölümler de bu sayıma giriyor, çünkü
     "Daha fazla" onları buradan okuyor. Bir bölüm markup'tan düşerse hem
     çubuktan hem çekmeceden kaybolur ve telefonda ulaşılamaz olur. */
  assert.deepEqual(
    cubukEkranlari,
    cekmeceEkranlari,
    'Alt çubuk ile çekmece AYNI bölümleri AYNI sırada göstermiyor.\n'
    + 'Gizlenenler dâhil tam liste çubukta durmak zorunda: "Daha fazla" çekmecesi listeyi oradan okuyor.\n'
    + 'Sıra da anlamlı: iki yüzey farklı sıralarsa kullanıcı her geçişte yeniden arar.',
  );

  /* ⚠️ GÖRÜNEN DÖRT, GİZLENEN BEŞ: ikisinin toplamı tam liste olmalı. */
  const ikincil = [...cubuk[0].matchAll(/class="tb-ikincil" data-screen="([a-z]+)"/g)].map((m) => m[1]);
  assert.equal(ikincil.length, 5, `çubukta ${ikincil.length} ikincil bölüm var, 5 bekleniyor`);
  const birincil = cubukEkranlari.filter((e) => !ikincil.includes(e));
  assert.equal(birincil.length, 3, `çubukta ${birincil.length} birincil bölüm var; dördüncü yuva "Daha fazla" düğmesinin`);

  /* ⚠️ "DAHA FAZLA" ÇEKMECEYİ AÇIYOR, ESKİ YAN ÇEKMECEYİ DEĞİL: yan çekmece
     telefonda gizli ve ona açılan bir düğme ölü kapı olurdu (08-29 gerekçesi
     hâlâ geçerli). */
  assert.match(cubuk[0], /id="tbDaha" aria-haspopup="dialog"/, '"Daha fazla" düğmesi diyalog açmıyor');
  assert.ok(!/cekmeceAcKapa/.test(cubuk[0]), 'alt çubuk eski yan çekmeceyi açıyor: telefonda o çekmece gizli, ölü kapı olur');
});

test('⚠️⚠️ ÇUBUK ARTIK KAYMIYOR, DÖRT YUVA EŞİT PAYLAŞIYOR', () => {
  /* ⚠️⚠️ BU İDDİA DA 10-04'TE TERSİNE DÖNDÜ. Eskiden çubuk sekiz bölümü
     taşıdığı için YATAY KAYMAK ZORUNDAYDI ve öğeler sabit genişlikteydi
     (esnerlerse sekizi sıkışır, etiketler üç noktaya düşerdi).
     Çubuk dörde inince kaymaya gerek kalmadı; dahası kaydırılabilir bir kapta
     ortadaki yuvarlak düğmenin negatif üst payı KIRPILIYOR. */
  const css = kaynak(APP);
  const blok = medyaBlogu(css, '@media (max-width:672px) and (pointer:coarse)');
  assert.ok(blok, 'telefon bloğu bulunamadı');

  assert.match(blok, /\.okp \.tabbar\{ overflow:visible/, 'çubuk hâlâ kaydırma kabında: ortadaki düğmenin taşan payı kırpılır');
  assert.match(blok, /\.okp \.tabbar a\.tb-ikincil\{ display:none/, 'ikincil bölümler çubukta gizlenmiyor: dört yuva kuralı bozulur');
  /* Yuvarlak düğme çubuğun ortasında ve sınırını aşıyor. */
  assert.match(blok, /\.okp \.fab\{[\s\S]{0,200}margin-top:calc\(-\d+px \/ 1\.2\)/, 'yuvarlak düğme çubuğun üstüne taşmıyor');
  assert.ok(!/\.okp \.fab\{[^}]*position:fixed/.test(blok), 'yuvarlak düğme hâlâ köşede sabit: çubuğun ortasına alınmadı');
});


test('⚠️⚠️ telefonda hamburger ve çekmece GİZLİ, perde satır içi stili de eziliyor', () => {
  const css = kaynak(APP);
  const blok = medyaBlogu(css, '@media (max-width:672px) and (pointer:coarse)');
  assert.ok(blok, 'telefon bloğu bulunamadı');

  assert.match(blok, /\.okp \.hamb\{ display:none/, 'sol üstteki hamburger telefonda hâlâ görünüyor (kullanıcı kaldırılmasını istedi)');
  assert.match(blok, /\.okp \.drawer\{ display:none/, 'çekmece telefonda gizlenmiyor; alt çubukla ikinci bir kopya olur');

  /* ⚠️⚠️ `!important` ŞART VE SEBEBİ ÖLÇÜLDÜ: telefon YATAYDA 874px, yani bu
     blok düşüyor ve çekmece açılabiliyor. Açıkken dikeye dönülürse çekmece
     gizleniyor ama perdenin `display`i JS tarafından SATIR İÇİ yazılmış
     oluyor; satır içi stili yalnız `!important` geçer. Aksi hâlde ekranda
     gri, tıklanamaz, sebepsiz bir katman kalır. */
  assert.match(
    blok,
    /\.okp \.drawer-bd\{ display:none !important/,
    'perde `!important` olmadan gizlenmiş; JS satır içi `display:block` yazıyor ve onu ezemez '
    + '(telefonu yatayda çekmece açıkken dikeye çevirince gri ölü katman kalır)',
  );
});

test('⚠️⚠️ aktif sekme görüntüye KAYDIRILIYOR (çubuk yanlış yer söylemesin)', () => {
  /* ⚠️⚠️ Çubuk yedi bölüm taşıyor, telefona dördü sığıyor. Kaydırma olmazsa
     derin bağlantıyla açılan ekranın sekmesi görüntünün dışında kalır:
     kullanıcı "Kurulum"dadır ama çubukta hiçbir şey vurgulu değildir. Vurgu
     görünmüyorsa yok demektir. */
  const kod = kaynak(GENEL);
  assert.match(kod, /function tabbarAktifiGoster\(/, 'aktif sekmeyi görüntüye getiren fonksiyon yok');

  const fn = kod.slice(kod.indexOf('function tabbarAktifiGoster'));
  const govde = fn.slice(0, fn.indexOf('\n  }'));
  /* ⚠️ `scrollIntoView` en yakın kaydırılabilir ataya kadar çıkıp SAYFAYI da
     kaydırıyor; burada istenen tek şey çubuğun kendi `scrollLeft`i. */
  assert.doesNotMatch(govde, /scrollIntoView/, '`scrollIntoView` sayfayı da kaydırır; hesap çubuğun kendi `scrollLeft`i üzerinden yapılmalı');
  assert.match(govde, /scrollTo|scrollLeft/, 'çubuk hiç kaydırılmıyor');
  assert.match(govde, /prefers-reduced-motion/, 'hareket azaltma tercihi okunmuyor; CSS `animation` kuralı `behavior:smooth` üzerinde etkisiz');

  /* Çağrılmıyorsa fonksiyon ölü kod. */
  const ov = kod.slice(kod.indexOf('function ovSwitch'));
  assert.match(ov.slice(0, ov.indexOf('\n  }')), /tabbarAktifiGoster\(/, 'ekran değişiminde çağrılmıyor; fonksiyon ölü kod');
});

/* ═══════════ 3) TABLOLAR TELEFONDA LİSTE SATIRI ═══════════ */

/* ⚠️⚠️ BU BÖLÜM 10-04'TE YENİDEN YAZILDI, İDDİALARIN YÖNÜ DEĞİŞTİ.
   08-29'da telefonda tablo KART oluyordu (`display:block` +
   `content:attr(data-label)`) ve buradaki iki nöbetçi o ikiliyi birlikte
   tutuyordu. M4 liste satırına geçilince kart kuralları ulaşılamaz oldu
   (`.tblwrap` telefonda komple gizli) ve damgalayıcı ölü kaldı; ikisi de
   silindi. Nöbetçiler silinmedi, YÖNLERİ ÇEVRİLDİ: eski düzeneğin geri
   gelmediğini ve yenisinin dört kuralını birden kolluyorlar. */

test('⚠️⚠️ telefonda tablo GİZLİ, yerine liste satırı var (ikisi birlikte)', () => {
  const css = kaynak(APP);
  const blok = medyaBlogu(css, '@media (max-width:672px)');
  assert.ok(blok, 'telefon bloğu bulunamadı');

  const gizli = /\.okp \.tblwrap\{ display:none/.test(blok);
  const liste = /\.okp \.m-liste\{ display:flex/.test(blok);
  const yazici = /function tabloSatirlari\(/.test(kaynak(GENEL));

  /* ⚠️⚠️ ÜÇÜ AYRI DÜŞERSE KUSUR SESSİZ. Tablo gizlenip liste yazılmazsa
     telefonda EKRAN BOŞ kalır; liste yazılıp tablo gizlenmezse aynı veri
     ekranda İKİ KEZ görünür. Masaüstünde her iki hâlde de belirti yoktur. */
  assert.equal(gizli && liste && yazici, true,
    `telefon tablo ikilisi ayrışmış (tablo gizli: ${gizli}, liste: ${liste}, yazıcı: ${yazici}).`);
});

test('⚠️⚠️ MASAÜSTÜ TABLOSU DURUYOR (satırların veri kaynağı o)', () => {
  /* Liste satırları tablodan OKUNARAK üretiliyor; tablo markup'tan
     kaldırılsaydı telefonda gösterilecek veri de kalmazdı. */
  const genel = kaynak(GENEL);
  assert.ok((genel.match(/<div class="tblwrap"><table>/g) || []).length >= 5,
    'panel şablonundaki tablolar kaldırılmış: liste satırlarının kaynağı yok');
  const css = kaynak(APP);
  const masaustu = css.slice(0, css.indexOf('@media (max-width:672px)'));
  assert.ok(!/\.okp \.tblwrap\{[^}]*display:none/.test(masaustu),
    'tablo masaüstünde de gizlenmiş');
});

test('⚠️ satırda SÜTUN KAYBI yok: artanlar üçüncü satıra yazılıyor', () => {
  const kod = kaynak(GENEL);
  const i = kod.indexOf('function tabloSatirlari');
  assert.notEqual(i, -1, 'satır yazıcısı yok');
  const govde = kod.slice(i, kod.indexOf('\n  }', i));
  /* ⚠️ Artan sütunlar BAŞLIK ETİKETİYLE yazılıyor: etiketsiz bir sayı
     ("12") hangi sütun olduğunu söylemez. Eski kart düzeneğinin tek
     gerçek kazancı buydu ve kaybedilmedi. */
  assert.match(govde, /basliklar\[idx\]/,
    'artan sütunlar başlık etiketini KENDİ indeksinden okumuyor; elle sıra '
    + 'yazılan tabloda sabit sayı yanlış başlığı yapıştırır');
  assert.match(govde, /ms-ek/, 'artan sütunlar için üçüncü satır yok');
  /* ⚠️ Eylem hücresi AYRI: içinde düğme/bağlantı olan son sütun değer değil. */
  assert.match(govde, /querySelector\('button, a'\)/, 'eylem sütunu değer gibi basılıyor');
  assert.match(govde, /ms-eylem/, 'eylem için ayrı yuva yok');
  /* ⚠️ UYDURMA İKON YOK: yuvarlak kutu ancak gerçek bir görsel varsa. */
  assert.match(govde, /querySelector\('img, svg'\)/, 'ikon kutusu görsel olmadan da çiziliyor');
});

test('⚠️⚠️ özel sütun sırası GERÇEK tabloyla uyuşuyor (sessiz kayma yok)', () => {
  /* ⚠️⚠️ ÖZEL SIRA SÜTUN İNDEKSİ TUTUYOR, SÜTUN ADI DEĞİL. Tabloya bir sütun
     eklenirse ya da sıra değişirse eşleme sessizce KAYAR: satır yanlış
     hücreyi baş değer sanar, masaüstünde hiçbir belirti olmaz. Bu nöbetçi
     her özel sıranın kapsamını ve o tablonun gerçek sütun sayısını
     karşılaştırıyor. */
  const kod = kaynak(GENEL);
  const blok = kod.slice(kod.indexOf('const MOBIL_SUTUN_SIRASI = {'));
  const govde = blok.slice(0, blok.indexOf('};'));
  const siralar = {};
  /* ⚠️ `null` DA OKUNUYOR: "o yuva boş kalsın" demek ve sırada yer tutuyor.
     İlk yazımda desen yalnız rakam arıyordu, `null` eklenince eşleme hiç
     okunamadı ve nöbetçi kendi okuyucusuna takıldı. */
  for (const m of govde.matchAll(/(\w+):\s*\[([0-9,\snull]+)\]/g)) {
    siralar[m[1]] = m[2].split(',')
      .map((x) => x.trim())
      .filter((x) => x !== '' && x !== 'null')
      .map(Number);
  }
  assert.ok(Object.keys(siralar).length >= 2, 'özel sıra eşlemesi okunamadı');

  for (const [kimlik, sira] of Object.entries(siralar)) {
    /* Tabloyu kimliğinden bul ve başlık sayısını say. */
    const i = kod.indexOf('<tbody id="' + kimlik + '"');
    assert.notEqual(i, -1, `${kimlik}: eşlemede var ama panelde böyle bir tablo yok`);
    const once = kod.slice(0, i);
    const thead = once.slice(once.lastIndexOf('<thead>'));
    const basliklar = [...thead.matchAll(/<th[^>]*>/g)].length;
    assert.ok(basliklar > 0, `${kimlik}: başlık satırı okunamadı`);

    /* ⚠️ EYLEM SÜTUNU SIRAYA GİRMİYOR: içinde düğme olan son sütun ayrı
       yuvaya gidiyor, yani sıranın üst sınırı sütun sayısının bir eksiği
       olabilir. Alt sınır ise sıkı: sıradaki hiçbir indeks tablonun dışını
       göstermemeli. */
    const enBuyuk = Math.max(...sira);
    assert.ok(enBuyuk < basliklar,
      `${kimlik}: sıra ${enBuyuk}. sütunu gösteriyor ama tabloda ${basliklar} sütun var`);
    assert.equal(new Set(sira).size, sira.length, `${kimlik}: aynı sütun iki kez yazılmış`);
  }
});

test('⚠️ liste satırları GÖZLEMCİLİ (bağlayıcılar sonradan basıyor)', () => {
  const kod = kaynak(GENEL);
  const i = kod.indexOf('function tabloListeleriniKur');
  assert.notEqual(i, -1, 'kurucu yok');
  const govde = kod.slice(i, kod.indexOf('\n  }', i));
  assert.match(govde, /new MutationObserver\(/,
    'gözlemci yok; satırları sonradan basan bağlayıcılarda liste eski kalır');
  assert.match(govde, /dataset\.mliste/, 'gözlemci her turda yeniden bağlanıyor');
  assert.match(kod, /tabloListeleriniKur\(\);/, 'kurucu hiç çağrılmıyor');
});

test('⚠️⚠️ 08-29 KART DÜZENEĞİ GERİ GELMEDİ', () => {
  /* İki düzenek bir arada, biri ölü olduğu hâlde her bağlayıcı yazımında
     `data-label` damgalayan canlı bir gözlemci demekti. */
  const css = kaynak(APP);
  assert.ok(!/content:attr\(data-label\)/.test(css), 'kart kuralı geri gelmiş');
  assert.ok(!/function tabloEtiketleriniYaz\(/.test(kaynak(VERI)), 'damgalayıcı geri gelmiş');
});

/* ═══════════ 4) GERİ-AL BİLDİRİMİ ═══════════ */

test('⚠️⚠️ geri-al bildirimi telefonda ekrana SIĞIYOR', () => {
  /* ⚠️⚠️ ÖLÇÜLDÜ (390px, iPhone 17): `min-width:360px` × zoom 1,2 = 432px.
     Bildirim iki yandan 21'er piksel taşıyor ve "Geri al" düğmesinin 4 pikseli
     ekranın DIŞINDA kalıyordu (düğme 310..394, ekran 0..390). Geri alınamayan
     bir silmenin geri-al düğmesi kırpıktı. */
  const css = kaynak(APP);
  const blok = medyaBlogu(css, '@media (max-width:672px) and (pointer:coarse)');
  assert.ok(blok, 'telefon bloğu bulunamadı');
  const kural = blok.match(/\.okp \.undo-toast\{([^}]*)\}/);
  assert.ok(kural, 'geri-al bildiriminin telefon kuralı yok');
  assert.match(kural[1], /min-width:0/, 'sabit `min-width` kaldırılmamış; bildirim ekrandan taşar');
  assert.match(kural[1], /transform:none/, 'ortalama dönüşümü duruyor; yanlardan pay verilemez');
  /* Alt çubuk onu tam örtüyordu (ikisi de z-index:120, ikisi de alt kenarda). */
  assert.match(kural[1], /bottom:calc\(var\(--tabbar-h\)/, 'bildirim alt çubuğun üstüne çıkmıyor; çubuk onu örter');
});

/* ═══════════ 5) DÜZEN SADELEŞTİRME (08-30) ═══════════ */

/* ═══════════ 3a) `1fr` TUZAĞI: SÜTUN EN-AZ İÇERİĞİN ALTINA İNMELİ ═══════════ */

test('⚠️⚠️ telefon ızgaraları `minmax(0,1fr)` kullanıyor, düz `1fr` değil', () => {
  /* ⚠️⚠️ ÖLÇÜLDÜ (10-05, iPhone 17). `1fr` aslında `minmax(auto,1fr)`: sütun
     kendi EN-AZ içeriğinin altına inmiyor. `.subnav`da "Teknik & Sıralama"
     etiketi (temel kuraldan `white-space:nowrap` miras alıyor) tek satırda
     101 CSS px istiyordu, sütuna 90 düşüyordu ve SEO ekranı 409px'e çıkıp
     402'lik ekranda yatay kayıyordu (`doc=409`). `.ka-satir`da aynı tuzak
     kredi ayar satırını kırpıyordu.
     ⚠️ `white-space:normal` TEK BAŞINA YETMEZ, `minmax(0,1fr)` da şart;
        tersi de doğru (yalnız minmax etiketi kırpar). İkisi birlikte. */
  const css = kaynak(APP);
  const blok = medyaBlogu(css, '@media (max-width:672px)');
  const subnav = blok.match(/\.okp \.subnav\{([^}]*)\}/);
  assert.ok(subnav, 'telefonda alt sekme ızgarası yok');
  assert.match(subnav[1], /minmax\(0, ?1fr\)/,
    'alt sekme sütunu düz `1fr`: uzun etiket sütunu şişirir ve sayfa yatay kayar');
  const item = blok.match(/\.okp \.subnav-item\{([\s\S]*?)\}/);
  assert.ok(item, 'telefonda alt sekme öğesi kuralı yok');
  assert.match(item[1], /white-space:normal/,
    'etiket telefonda sarmıyor: temel kuraldaki `nowrap` sütunu şişirir');
});

test('⚠️ profil kartının eylem satırı SARIYOR (son düğme kırpılmasın)', () => {
  /* Ölçüldü: "Hesabı sil" + "İptal" + "Değişiklikleri kaydet" tek satırda
     239 CSS px istiyor, satıra 237 düşüyordu; sağdaki düğmenin 4 pikseli
     kırpılıyordu. `flex-wrap` yalnız taşacağı zaman ikiye bölüyor. */
  const kod = kaynak(GENEL);
  const i = kod.indexOf('id="hesabiSil"');
  assert.notEqual(i, -1, 'hesap silme düğmesi yok');
  const satir = kod.lastIndexOf('<div style="display:flex', i);
  assert.notEqual(satir, -1, 'eylem satırı bulunamadı');
  assert.match(kod.slice(satir, i), /flex-wrap:wrap/,
    'profil eylem satırı sarmıyor: dar ekranda son düğme kırpılır');
});

/* ═══════════ 3b) M5 · PAY SATIRI TELEFONDA İKİ KATLI ═══════════ */

test('⚠️⚠️ pay satırı telefonda iki katlı ve kuralı temel tanımdan SONRA', () => {
  /* ⚠️⚠️ SIRA TUZAĞI, ÖLÇÜLDÜ (10-04). Telefon kuralı ilk yazımda M4
     bloğunun yanına kondu ve HİÇ ÇALIŞMADI: temel `.sovrow` tanımı dosyada
     ~900 satır SONRA geliyor ve aynı özgüllükte, sonra gelen kazanıyor.
     Simülatörde çubuk 59px kaldı (iki katlı düzende 302px). Bu depoda aynı
     tuzak yedinci kez. */
  const css = kaynak(APP);
  const temel = css.indexOf('.okp .sovrow{ display:grid;');
  assert.notEqual(temel, -1, 'pay satırının temel kuralı bulunamadı');
  const mobil = css.indexOf('.okp .sovrow{\n      grid-template-columns:auto minmax(0, 1fr) auto;');
  assert.notEqual(mobil, -1, 'telefon kuralı yok: pay satırı dar ekranda sıkışır');
  assert.ok(mobil > temel,
    'telefon kuralı temel tanımdan ÖNCE geliyor: sonra gelen kural eziyor ve kural hiç çalışmıyor');

  const blok = css.slice(mobil, css.indexOf('\n  }', mobil));
  assert.match(blok, /\.sovbar\{ grid-column:1 \/ -1/,
    'çubuk tam genişliğe çıkmıyor; dar çubukta %41 ile %47 farkı gözle ayırt edilemez');
  assert.match(blok, /\.sv\{ grid-column:1/, 'yüzde satırın başına geçmiyor (M5 referansı)');
  assert.match(blok, /\.sov-onde\{ grid-column:3/, 'trend işareti satırın sağ ucuna gitmiyor');
});

test('⚠️⚠️ "önde" işareti `.sv` İÇİNDE değil, KENDİ öğesinde', () => {
  /* İç içe `<small>` iken telefonda yüzdenin peşine takılıyordu ve satırın
     sağ ucuna gidemiyordu; ayrıca satır iki kat yerine üç kata çıkıyordu. */
  const kod = kaynak(VERI);
  assert.ok(!/<small>▲ önde<\/small>/.test(kod), '"önde" yine `.sv` içine yazılmış');
  assert.match(kod, /class="sov-onde"/, '"önde" için ayrı öğe yok');
  assert.equal((kod.match(/class="sovrow/g) || []).length, 1,
    'pay satırı dizesi yine kopyalanmış: dört yüzeyden biri eski düzende kalır');
});

/* ═══════════ 3d) M7 · GRAFİK KIYAS CÜMLESİ ═══════════ */

test('⚠️ kıyas cümlesindeki sayılar vurgulu, satır tamamen soluk değil', () => {
  const kod = kaynak(VERI);
  /* ⚠️ YAZICI `grafikSecimiYaz` İÇİNDE (10-05): kıyas satırı artık seçili
     haftaya göre kuruluyor ve düğüm `grafikDugumu(kok, ...)` ile bulunuyor. */
  const i = kod.indexOf("const kiyas = grafikDugumu(kok, 'actKiyas')");
  assert.notEqual(i, -1, 'kıyas satırı yazıcısı yok');
  const govde = kod.slice(i, i + 700);
  assert.match(govde, /ck-sayi/, 'sayılar cümle içinde vurgulanmıyor (M7)');
  const css = kaynak(APP);
  assert.match(css, /\.okp \.chart-kiyas \.ck-sayi\{/, 'vurgu kuralı yok');
  /* ⚠️ YÖN RENGİ KULLANILMIYOR: bu satır yön değil TABAN söylüyor
     ("neye göre değişti"); yeşil/kırmızı bir yön iddiası olurdu. */
  const kural = css.match(/\.okp \.chart-kiyas \.ck-sayi\{([^}]*)\}/)[1];
  assert.ok(!/--pos|--neg/.test(kural), 'kıyas sayısına yön rengi verilmiş');
});

test('⚠️⚠️ kıyas satırı `innerHTML` ile yazılıyor: dize girerse KAÇIŞ şart', () => {
  /* Satır `textContent`ten `innerHTML`e çevrildi (sayıları vurgulamak için).
     Bugün basılan iki değer de sayı (`Math.round`, `pts.length - 1`) ve
     `Number()` ile zorlanıyor; buraya bir gün sunucudan gelen bir metin
     eklenirse `esc()` olmadan eklenemez. Nöbetçi o günü kolluyor. */
  const kod = kaynak(VERI);
  const i = kod.indexOf("const kiyas = grafikDugumu(kok, 'actKiyas')");
  assert.notEqual(i, -1, 'kıyas satırı yazıcısı yok');
  const govde = kod.slice(i, i + 700);
  const yazim = govde.slice(govde.indexOf('kiyas.innerHTML'));
  const govde2 = yazim.slice(0, yazim.indexOf(';'));
  /* Şablona giren her ifade ya düz dize ya `Number(...)` olmalı. */
  for (const parca of govde2.split('+')) {
    const p = parca.trim();
    if (!p || p.startsWith("'") || p.startsWith('"') || p.startsWith('kiyas')) continue;
    assert.ok(/^(Number\(|esc\(|yuzde\b|aralik === 1)/.test(p),
      `kıyas satırına kaçışsız bir ifade girmiş: ${p}`);
  }
});

/* ═══════════ 3c) M2 · ÖLÇÜ SATIRI · M3 · İLERLEME ÇUBUĞU ═══════════ */

test('⚠️⚠️ kredi ayar satırı telefonda İKİ sütun (dördü kabı taşırıyordu)', () => {
  /* ⚠️⚠️ ÖLÇÜLDÜ (iPhone 17). Dört sütun 300px'lik satırda 1fr başına 55px
     düşürüyor ama `1fr` = `minmax(auto,1fr)`: sütun kendi en-az içeriğinin
     altına inmiyor ve ölçülen genişlik 123px kaldı. Dördü artı boşluklar
     kabı aşıyor ve son sütun kırpılıyordu. İki sütunda 2x123 + 14 = 260,
     kabın içi 261: `scrollWidth == clientWidth`, taşma yok. */
  const css = kaynak(APP);
  const temel = css.indexOf('.okp .kredi-ayar .ka-satir{ display:grid;');
  assert.notEqual(temel, -1, 'kredi ayar satırının temel kuralı yok');
  assert.match(css.slice(temel, temel + 120), /repeat\(4,1fr\)/, 'masaüstünde dört sütun kalmalı');
  const mobil = css.indexOf('.okp .kredi-ayar .ka-satir{ grid-template-columns:repeat(2,');
  assert.notEqual(mobil, -1, 'telefon kuralı yok: dört sütun kabı taşırır');
  assert.ok(mobil > temel, 'telefon kuralı temel tanımdan ÖNCE geliyor ve eziliyor');
});

test('⚠️⚠️ M3 ilerleme çubukları GERÇEK sınıfları hedefliyor (ölü kural değil)', () => {
  /* ⚠️⚠️ İLK YAZIM ÖLÜ KURALDI: `.okp .bar, .okp .track` yazılmıştı ve
     panelde o sınıfları taşıyan hiçbir düğüm yok. Kural hiçbir şeyi
     değiştirmiyordu, hiçbir yerde belirti vermiyordu. */
  const css = kaynak(APP);
  const kod = kaynak(GENEL) + kaynak(VERI) + kaynak(ADMIN) + kaynak(YONLENDIRME);
  assert.ok(!/\.okp \.bar, \.okp \.track\{/.test(css), 'ölü M3 kuralı geri gelmiş');
  const i = css.indexOf('.okp .aprog, .okp .sd-bar, .okp .tr-bar{');
  assert.notEqual(i, -1, 'M3 çubuk kuralı yok');
  /* Üç sınıfın da temel tanımı bu kuraldan ÖNCE olmalı (sıra tuzağı). */
  for (const sinif of ['.okp .aprog{', '.okp .sd-bar{', '.okp .tr-bar{']) {
    const t = css.indexOf(sinif);
    assert.notEqual(t, -1, `temel kural yok: ${sinif}`);
    assert.ok(i > t, `M3 kuralı ${sinif} tanımından ÖNCE geliyor ve eziliyor`);
  }
  /* Hedeflenen sınıflar GERÇEKTEN kullanılıyor mu? */
  for (const sinif of ['aprog', 'sd-bar', 'tr-bar']) {
    assert.ok(kod.includes('class="' + sinif) || kod.includes('class="' + sinif + "'"),
      `M3 kuralı kullanılmayan bir sınıfı hedefliyor: ${sinif}`);
  }
});

test('⚠️⚠️ boş-durum satırları CÜMLE olarak basılıyor (veri satırı kuralına düşmüyor)', () => {
  /* ⚠️⚠️ ÖLÇÜLMÜŞ GERİLEME (08-30, eski kart düzeneğinde). Veri hücreleri sağa
     yaslanıyordu ve o kural `colspan` satırlarını da yakalamıştı. Ama o
     satırlar veri değil CÜMLE: "Henüz SERP ölçümü yok.", "Tam tarama sonrası
     içerik fırsatları burada listelenir." Dört ekranda beş satır sağa yaslı
     çıkmıştı (SEO x2, İçerik, Rakipler, Faturalandırma).
     ⚠️ DÜZENEK DEĞİŞTİ, TUZAK AYNI: M4 liste satırında da ikisi ayrı kalmak
        zorunda. Tek hücreli satır `.m-bos` oluyor, iki sütunlu şebekeye
        sokulmuyor; sokulsaydı cümle sağa yaslı yarım bir sütunda çıkardı. */
  const kod = kaynak(GENEL);
  const i = kod.indexOf('function tabloSatirlari');
  const govde = kod.slice(i, kod.indexOf('\n  }', i));
  assert.match(govde, /hucreler\.length <= 1/, 'tek hücreli durum satırı ayrılmıyor');
  assert.match(govde, /m-bos/, 'durum satırı için ayrı kalıp yok');
  const css = kaynak(APP);
  assert.match(css, /\.okp \.m-bos\{/, '`.m-bos` kuralı yok');
  const kural = css.match(/\.okp \.m-bos\{([^}]*)\}/)[1];
  assert.ok(!/text-align:right/.test(kural), 'durum cümlesi sağa yaslanmış');
});

test('⚠️⚠️ footer telefonda HİÇ YOK, ama tekil bağlantıları KAYBOLMUYOR', () => {
  /* ⚠️⚠️ KULLANICI KARARI (08-31): "mobilde footer kısmı olmasın · panelin
     mobil kısmında footer olmasın". 08-30'da yalnız kopya sütunlar gizlenmişti
     (905px -> 408px); artık tamamı kalkıyor.
     Ölçülen kazanç: İçerik ve Studio ekranları tam 1,0 ekrana indi, yani
     telefonda hiç kaydırma gerekmiyor. */
  const css = kaynak(APP);
  const blok = medyaBlogu(css, '@media (max-width:672px) and (pointer:coarse)');
  assert.ok(blok, 'telefon bloğu bulunamadı');
  assert.match(blok, /\.okp \.sitefoot\{[^}]*display:none/, 'footer telefonda hâlâ çiziliyor');

  /* ⚠️ Masaüstünde footer AYNEN duruyor: kural yalnız telefon dalında olmalı.
     ⚠️ Ölçüt GEÇİŞ SAYISI: `medyaBlogu` birden çok bloğu birleştirdiği için
        gövdeyi metinden çıkarmaya çalışmak (`css.replace(blok,'')`) hiçbir şey
        bulamıyor ve iddia sahte kırmızı veriyor (ilk yazımda tam bu oldu). */
  const desen = /\.okp \.sitefoot\{[^}]*display:none/g;
  const toplam = (css.match(desen) || []).length;
  const telefonda = (blok.match(desen) || []).length;
  assert.equal(
    toplam,
    telefonda,
    'footer telefon dalının DIŞINDA da gizlenmiş; masaüstünde footer durmalı',
  );
});

test('⚠️⚠️ footer bağlantıları KAYBOLMADI: hepsi Ayarlar kartında ve LİSTE AYNI', () => {
  /* ⚠️⚠️ ÖLÇÜLEN SEBEP. Panele girmiş kullanıcı açısından:
       `/cerezler` ve `/sss`      -> YALNIZ footer'da
       `/kvkk` `/gizlilik` `/iade` -> yalnız kayıt ve sihirbaz ekranlarında,
          yani oturum açmış kullanıcı oralara ULAŞAMIYOR
     Footer'ı silmek bunları telefonda ULAŞILAMAZ yapardı. Çerez bağı ayrıca
     yasal: çerez bandının kendi metni "Tercihinizi sonradan değiştirebilirsiniz"
     diyor; bağlantıyı yok etmek o sözü boş çıkarırdı.
     ⚠️⚠️ BU İDDİA "kart var mı" DEMİYOR, "LİSTE AYNI MI" DİYOR. Footer'a
        yarın bir bağlantı eklenip karta eklenmezse telefonda eksik bir yasal
        yüzey oluşur ve hiçbir belirtisi olmaz. */
  const kod = kaynak(GENEL);

  const foot = kod.match(/<footer class="sitefoot">[\s\S]*?<\/footer>/);
  assert.ok(foot, 'footer markup bulunamadı');
  /* ⚠️ ETİKET DENGELİ ayrıştırma: tembel bir `[\s\S]*?</div></div>` deseni
     kartın İLK iç bloğunda duruyor ve kartın çoğunu kaçırıyor (ilk yazımda
     tam bu oldu: dokuz adres "eksik" göründü, oysa hepsi kartın içindeydi). */
  const kartBas = kod.indexOf('<div class="card okp-mobil-yasal">');
  assert.notEqual(kartBas, -1, 'Ayarlar ekranındaki "Yasal ve kaynaklar" kartı bulunamadı');
  const kart = [(() => {
    let derinlik = 0;
    for (let i = kartBas; i < kod.length; i += 1) {
      if (kod.startsWith('<div', i)) derinlik += 1;
      else if (kod.startsWith('</div>', i)) {
        derinlik -= 1;
        if (derinlik === 0) return kod.slice(kartBas, i + 6);
      }
    }
    return '';
  })()];
  assert.ok(kart[0].length > 200, 'kart gövdesi ayrıştırılamadı');

  /* Gezinme bağlantıları (`data-screen`) kapsam dışı: onlar alt çubukta ve
     profil menüsünde zaten var, kartta tekrarlanmaları gerekmiyor. */
  const disAdresler = (metin) => [...metin.matchAll(/href="((?:\/|mailto:)[^"]*)"/g)]
    .map((m) => m[1])
    .filter((h) => h !== '#');

  const footAdresler = [...new Set(disAdresler(foot[0]))].sort();
  const kartAdresler = [...new Set(disAdresler(kart[0]))].sort();
  assert.ok(footAdresler.length >= 8, `footer'dan yalnız ${footAdresler.length} dış adres okundu; ayrıştırma bozulmuş olabilir`);

  const eksik = footAdresler.filter((h) => !kartAdresler.includes(h));
  assert.deepEqual(
    eksik,
    [],
    `Footer'da olup Ayarlar kartında OLMAYAN adres(ler): ${eksik.join(', ')}\n`
    + 'Footer telefonda gizli, yani bu adresler telefondan ULAŞILAMAZ.\n'
    + 'Yasal sayfalar (KVKK, Gizlilik, Şartlar, Çerezler, İade) için bu kabul edilemez.',
  );

  /* Çerez tercihi ayrıca tek tek kolluyor: çerez bandı metni onu VAAT ediyor. */
  assert.ok(
    kartAdresler.includes('/cerezler'),
    'çerez tercihi bağlantısı yok; çerez bandı "Tercihinizi sonradan değiştirebilirsiniz" diyor ve bu söz boşa düşer',
  );
});

test('⚠️ yasal kart YALNIZ telefonda görünüyor (masaüstünde footer zaten var)', () => {
  const css = kaynak(APP);
  assert.match(css, /\.okp \.okp-mobil-yasal\{ display:none; \}/, 'kart varsayılan olarak gizli değil; masaüstünde footer ile birlikte iki kez çıkar');
  const blok = medyaBlogu(css, '@media (max-width:672px) and (pointer:coarse)');
  assert.match(blok, /\.okp \.okp-mobil-yasal\{ display:block/, 'kart telefonda görünür kılınmıyor');

  /* ⚠️ Bağlantılar 44px dokunma hedefinde: yasal yüzey, footer'daki şeride
     08-14'te verilen ölçünün aynısı (WCAG 2.5.5). */
  assert.match(blok, /\.okp \.mobil-yasal-baglar a\{[^}]*min-height:var\(--tap\)/, 'yasal bağlantılar dokunma hedefi ölçüsünde değil');

  /* ⚠️ Kart ALT SEKMELERİN DIŞINDA olmalı: "Güvenlik / Bildirimler / Ekip"
     sekmelerinden birinin arkasına saklanırsa yasal bağlantı gizlenmiş olur. */
  const kod = kaynak(GENEL);
  /* ⚠️ `<section class="screen" ...>` aranıyor, düz `data-screen="settings"`
     DEĞİL: o dize ilk olarak profil menüsündeki BAĞLANTIDA geçiyor ve arama
     yanlış yerden başlıyordu (ilk yazımda sahte kırmızı verdi). */
  const ekranBas = kod.indexOf('<section class="screen" data-screen="settings"');
  assert.notEqual(ekranBas, -1, 'Ayarlar ekranı bölümü bulunamadı');
  /* ⚠️ İÇ İÇE `<section>` VAR: Ayarlar ekranı kendi içinde bir `.hero`
     bölümü taşıyor ve düz `indexOf('</section>')` onun kapanışında duruyor,
     yani gövde kartın çok öncesinde bitiyordu (ilk yazımda sahte kırmızı
     verdi). Derinlik sayılıyor. */
  const govde = (() => {
    let derinlik = 0;
    for (let i = ekranBas; i < kod.length; i += 1) {
      if (kod.startsWith('<section', i)) derinlik += 1;
      else if (kod.startsWith('</section>', i)) {
        derinlik -= 1;
        if (derinlik === 0) return kod.slice(ekranBas, i);
      }
    }
    return '';
  })();
  assert.ok(govde.length > 500, 'Ayarlar ekranının gövdesi ayrıştırılamadı');
  const kartYeri = govde.indexOf('okp-mobil-yasal');
  assert.ok(kartYeri > 0, 'yasal kart Ayarlar ekranında değil');

  /* ⚠️⚠️ KART ALT SEKME DÜZENİNİN DIŞINDA OLMALI. `vis-layout` bloğu subnav'ı
     ve `vis-sub` panellerini taşıyor; kart onun içine düşerse "Güvenlik /
     Bildirimler / Ekip" sekmelerinden birinin arkasında kalır ve yasal
     bağlantı GİZLENİR.
     ⚠️ İDDİA ÖNCE YANLIŞ YÖNE BAKIYORDU: "karttan SONRA `vis-sub` geçiyor mu"
        diye soruyordu, oysa kart bir `vis-sub`un İÇİNE alınırsa o dize
        karttan ÖNCE geçer. Mutasyon testi bu deliği yakaladı (kart alt sekme
        içine taşındı, süit yeşil kaldı). Doğru soru: kart `vis-layout`
        aralığının içinde mi. */
  const duzenBas = govde.indexOf('<div class="vis-layout">');
  assert.notEqual(duzenBas, -1, 'Ayarlar ekranında `vis-layout` bulunamadı');
  let derinlik2 = 0;
  let duzenSon = -1;
  for (let i = duzenBas; i < govde.length; i += 1) {
    if (govde.startsWith('<div', i)) derinlik2 += 1;
    else if (govde.startsWith('</div>', i)) {
      derinlik2 -= 1;
      if (derinlik2 === 0) { duzenSon = i; break; }
    }
  }
  assert.notEqual(duzenSon, -1, '`vis-layout` kapanışı ayrıştırılamadı');
  assert.equal(
    kartYeri > duzenBas && kartYeri < duzenSon,
    false,
    'yasal kart alt sekme düzeninin (`vis-layout`) İÇİNDE: sekme değişince gizlenir ve yasal bağlantı görünmez olur',
  );
});

test('⚠️ hero birincil eylemi telefonda ÖNCE, ama yalnız DOĞRUDAN çocuk', () => {
  /* ⚠️⚠️ ÖLÇÜLMÜŞ GERİLEME (08-30, prototipin kendi hatası): kural önce
     torunları da kapsıyordu ve Yönetim ekranındaki arama formunun gönder
     düğmesi (`btn-ink`, `#admSearch` içinde) kutunun SOLUNA geçti — "Ara
     [kutu]" gibi ters bir form. Ekran görüntüsüyle yakalandı; kutu ölçümü
     göstermezdi. Kollanan şey hero'nun kendi eylem sırası, form içi düzen değil. */
  const css = kaynak(APP);
  const blok = medyaBlogu(css, '@media (max-width:672px) and (pointer:coarse)');
  assert.ok(blok, 'telefon bloğu bulunamadı');
  assert.match(blok, /\.okp \.greet-actions > \.btn-ink\{[^}]*order:-1/, 'birincil eylem telefonda öne alınmıyor');
  assert.doesNotMatch(
    blok,
    /\.okp \.greet-actions \.btn-ink\{/,
    'seçici torunları da kapsıyor; form içindeki gönder düğmeleri de yer değiştirir (ölçülmüş gerileme)',
  );
});

test('⚠️⚠️ `auto-fit` ızgaraları telefonda tek sütuna DÜŞMÜYOR', () => {
  /* ⚠️⚠️ ÖLÇÜLDÜ (08-30): Yönetim özetinin kabı telefonda 241 CSS px
     (390 device px / `.okp` zoom 1,2). `minmax(118px,1fr)` iki sütun için
     2×118+10 = 246px istiyor, yani BEŞ PİKSEL farkla tek sütuna düşüyordu:
     altı kutu 637px, kardeş ızgara 341px. Toplam bir ekrandan fazla yer,
     yalnız on sayı için.
     ⚠️ Eşik telefon kabına göre seçilmeli: (241 - 10) / 2 = 115. */
  const KAP_CSS_PX = 241;
  const kod = kaynak(ADMIN);
  const esikler = [...kod.matchAll(/minmax\((\d+)px,\s*1fr\)/g)].map((m) => Number(m[1]));
  assert.ok(esikler.length >= 2, `beklenenden az \`auto-fit\` ızgarası bulundu (${esikler.length}); ayrıştırma bozulmuş olabilir`);
  const dusen = esikler.filter((e) => (2 * e + 10) > KAP_CSS_PX);
  assert.deepEqual(
    dusen,
    [],
    `Eşik(ler) telefonda tek sütuna düşürüyor: ${dusen.join(', ')}px.\n`
    + `Telefonda kap ${KAP_CSS_PX} CSS px; iki sütun için eşik en fazla ${Math.floor((KAP_CSS_PX - 10) / 2)}px olabilir.\n`
    + 'Kusur SESSİZ: masaüstünde ızgara doğru görünür, telefonda kutular alt alta dizilip ekranı uzatır.',
  );
});

/* ═══════════ 6) REFERANS TASARIMA GEÇİŞ (08-31) ═══════════ */

test('⚠️⚠️ üst çubuk: BEYAZ zemin, yuvarlak ikonlar, çıplak avatar, hedef 44px', () => {
  /* ⚠️⚠️ ÜÇ ÖLÇÜLEN FARK (referans görselle kıyaslandı):
       `.iconbtn` 44x44 ama `border-radius:11px` (yuvarlak köşeli KARE)
       profil 84x50 beyaz HAP: içinde 36px avatar + kevron
       çubuk zemini yarı saydam gri (`color-mix(--page 72%)` + blur)
     ⚠️ Görünüm küçüldü ama DOKUNMA HEDEFİ küçülmedi: `.profile` kabı `--tap`
        ölçüsünde. Hedefi küçültmek WCAG 2.5.5'in altına düşürürdü. */
  const css = kaynak(APP);
  const blok = medyaBlogu(css, '@media (max-width:672px) and (pointer:coarse)');
  assert.ok(blok, 'telefon bloğu bulunamadı');

  assert.match(blok, /\.okp \.iconbtn\{[^}]*border-radius:50%/, 'ikon düğmeleri telefonda daire değil');
  assert.match(blok, /\.okp \.topbar\{[^}]*background:var\(--card\)/, 'çubuk zemini beyaz değil; referansta beyaz, bizde yarı saydam griydi');
  assert.match(blok, /\.okp \.topbar\{[^}]*backdrop-filter:none/, 'bulanıklık kapatılmamış; beyaz zeminle birlikte gereksiz ve pahalı');
  assert.match(blok, /\.okp \.profile\{[^}]*background:transparent/, 'profil hâlâ beyaz hap; referansta çıplak avatar var');
  assert.match(blok, /\.okp \.profile \.cv\{ display:none/, 'profil kevronu duruyor; referansta yok ve 14px yer yiyor');
  assert.match(
    blok,
    /\.okp \.profile\{[^}]*width:var\(--tap\); height:var\(--tap\)/,
    'profil dokunma hedefi `--tap` değil: görünüm küçültülürken hedef de küçültülmüş (WCAG 2.5.5 altı)',
  );

  /* ⚠️ Masaüstünde hap DURUYOR: orada `.who` (ad + paket) görünüyor. */
  const desen = /\.okp \.profile\{[^}]*background:transparent/g;
  assert.equal(
    (css.match(desen) || []).length,
    (blok.match(desen) || []).length,
    'profil kuralı telefon dalının DIŞINDA da yazılmış; masaüstünde hap durmalı',
  );
});

test('⚠️⚠️ site seçici Genel Bakış HERO\'sunda, üst çubukta DEĞİL', () => {
  /* ⚠️⚠️ ÜÇ TURDA ÜÇ YERLEŞİM DENENDİ, SONUNCUSU KULLANICI SEÇİMİ (09-01):
       1. üst çubukta marka ile ikonların arasında (adsız yeşil nokta)
       2. üst çubuğun ikinci satırında, tam genişlikte
       3. üst çubuğun ikinci satırında, hap biçiminde
       4. Genel Bakış hero'sunda, başlığın üstünde   <- bu
     ⚠️ YAPISAL AYRIM, KOŞULLU AYRIM DEĞİL: "yalnız Genel Bakış'ta görünsün"
        isteği önce `ovSwitch` içinde `hidden` ile çözülmüştü. Seçici o ekranın
        KENDİ markup'ına taşınınca koşula gerek kalmadı; unutulacak bir satır
        yok.
     ⚠️ "Aşağı kaydırınca kaybolsun" isteği de kendiliğinden karşılandı: hero
        kaydırılınca seçici zaten gidiyor. Yön ölçen kod kaldırıldı. */
  const kod = kaynak(GENEL);

  const ekranBas = kod.indexOf('<section class="screen" data-screen="overview"');
  assert.notEqual(ekranBas, -1, 'Genel Bakış ekranı bulunamadı');
  const heroBas = kod.indexOf('<div class="greet">', ekranBas);
  const heroSon = kod.indexOf('</section>', heroBas);
  assert.ok(heroBas !== -1 && heroSon > heroBas, 'hero bloğu ayrıştırılamadı');
  assert.match(
    kod.slice(heroBas, heroSon),
    /id="tenantBtn"/,
    'site seçici Genel Bakış hero\'sunda değil',
  );

  /* Üst çubukta OLMAMALI: orada olsaydı her ekranda görünürdü. */
  const cubukBas = kod.indexOf('<header class="topbar">');
  const cubukSon = kod.indexOf('</header>', cubukBas);
  assert.doesNotMatch(
    kod.slice(cubukBas, cubukSon),
    /id="tenantBtn"/,
    'site seçici hâlâ üst çubukta; her ekranda görünür',
  );

  /* ⚠️ KİMLİKLER KORUNUYOR: `bindTenantPicker` ve `acilirAcKapa` bunlara
     bakıyor; değiştirmek ikisini de sessizce koparır. */
  for (const kimlik of ['tenantBtn', 'tenantDD', 'tnPill']) {
    assert.match(kod, new RegExp(`id="${kimlik}"`), `\`${kimlik}\` kimliği kaybolmuş; bağlayıcılar onu arıyor`);
  }

  /* ⚠️ SİTE ADI TEK YERDE: alt yazıda da geçiyordu, ölçüldü (ekranda 2 kez). */
  assert.doesNotMatch(
    kod,
    /Son 30 günde <b id="tnGreet">/,
    'alt yazı hâlâ site adını yazıyor; ad ekranda iki kez geçer',
  );
});

test('⚠️⚠️ KPI ızgarası telefonda 2+1 ve etiket BÜYÜK HARF değil', () => {
  /* ⚠️⚠️ ÜÇLÜ DÜZEN DENENDİ VE ÖLÇÜMLE ELENDİ (08-31, ikinci tur). Referanstaki
     üç sütun kısa etiket ve tek harfli birimle çalışıyor ("18.6k U", "89.3 %").
     Bizim etiketlerimiz iki kelime ve birimlerimiz "sorgu / puan"; üçlü
     düzende kart 103px kalıyor ve birim KIRPILIYORDU (ölçüldü: "puan" kesik).
     Sorun sütun sayısı değil, üç sütunun BU DİLİ taşıyamamasıydı.
     ⚠️ 2+1: iki üstte, üçüncü tam genişlikte; yetim boşluk kalmıyor ve kart
        158px oluyor, birim + değişim oku rahat sığıyor. */
  const css = kaynak(APP);
  const blok = medyaBlogu(css, '@media (max-width:672px){');
  assert.ok(blok, '672px bloğu bulunamadı');

  /* ⚠️ `repeat(2,minmax(0,1fr))` oldu (10-05): düz `1fr` sütunu en-az
     içeriğin altına indirmiyor. İddia sütun SAYISINA bakıyor, yazımına
     değil; ama `minmax` da ayrıca aranıyor, yoksa tuzak geri gelir. */
  const kpisKural = blok.match(/\.okp \.kpis\{ ([^}]*)\}/);
  assert.ok(kpisKural, 'KPI ızgarasının telefon kuralı yok');
  assert.match(kpisKural[1], /repeat\(2, ?minmax\(0, ?1fr\)\)|1fr 1fr/,
    'KPI ızgarası telefonda iki sütun değil');
  assert.match(kpisKural[1], /minmax\(0, ?1fr\)/,
    'düz `1fr`: sütun en-az içeriğin altına inemez, ızgara kabından taşar');
  assert.match(
    blok,
    /\.okp \.kpis > \.kpi:nth-child\(3\)\{ grid-column:1 \/ -1; \}/,
    'üçüncü kart tam genişlik almıyor; iki sütunlu ızgarada yanında yetim bir boşluk kalır',
  );

  /* ⚠️⚠️ ETİKET BÜYÜK HARF OLMAMALI. `text-transform:uppercase` + harf aralığı
     iki kelimelik Türkçe etiketleri hem uzatıyor hem okunmasını zorlaştırıyordu
     ("TARANAN PROMPT"). Referansta da etiketler normal yazımda. */
  assert.match(
    blok,
    /\.okp \.kpi \.lbl\{[^}]*text-transform:none/,
    'KPI etiketi hâlâ BÜYÜK HARF; iki kelimelik Türkçe etiket okunmuyor',
  );

  /* Üçlü düzene sığmayan parçalar gizli, SİLİNMİŞ değil (masaüstünde duruyorlar). */
  assert.match(blok, /\.okp \.kpi \.ic\{ display:none/, 'ikon rozeti gizlenmemiş');
  assert.match(blok, /\.okp \.kpi \.spark\{ display:none/, 'sparkline gizlenmemiş; yeri değişim okuna bırakıldı');

  const sparkDesen = /\.okp \.kpi \.spark\{ display:none/g;
  assert.equal(
    (css.match(sparkDesen) || []).length,
    (blok.match(sparkDesen) || []).length,
    'sparkline telefon dalının DIŞINDA da gizlenmiş; masaüstünde yer var ve bilgi taşıyor',
  );

  /* ⚠️ Değişim oku yokken satır çökmesin: iki kart (biri değişimli, biri
     değişimsiz) farklı yükseklikte çiziliyordu. */
  assert.match(blok, /\.okp \.kpi \.foot\{[^}]*min-height:22px/, '`.foot` yer tutmuyor; değişim oku olmayan kart kısa kalır');
});

test('⚠️⚠️ BİRİM veriye bağlı: ölçüm yoksa "— sorgu" yazmıyor', () => {
  /* ⚠️⚠️ BU DOSYADAKİ EN ÖNEMLİ İDDİA. Ölçü kartları artık "24 sorgu" diye
     okunuyor. Ölçüm yoksa değer "—" oluyor; birim sabit kalsaydı ekranda
     "— sorgu" yazardı, yani ölçüm varmış izlenimi veren bir satır. Bu depoda
     "veri yokluğunu ölçüm gibi sunma" sınıfı ALTI KEZ çıktı ve her seferinde
     müşteriye yanlış bilgi verdi; birim de o kuralın kapsamında. */
  const kod = kaynak(GENEL);

  /* Markup: üç birim de `hidden` başlıyor. */
  for (const id of ['bmPrompt', 'bmAtif', 'bmGap']) {
    assert.match(
      kod,
      new RegExp(`<span class="birim" id="${id}"[^>]*hidden`),
      `\`${id}\` markup'ta gizli başlamıyor; veri gelmeden birim görünür`,
    );
  }

  /* Yazıcı: görünürlük SAYININ varlığına bağlı. */
  const fn = kod.slice(kod.indexOf('async function loadKpis'));
  const govde = fn.slice(0, fn.indexOf('\n}'));
  /* ⚠️ Tanım `const birimYaz = function(...)` biçiminde; `function birimYaz(`
     diye aramak ilk yazımda sahte kırmızı verdi. */
  assert.match(govde, /const birimYaz = function\(/, 'birim görünürlüğünü yazan tek fonksiyon yok');
  assert.match(govde, /birimYaz\('bmPrompt', promptVar\)/, '"sorgu" birimi `queryCount` varlığına bağlanmamış');
  assert.match(govde, /birimYaz\('bmAtif', atifVar\)/, '"sorgu" birimi `citedQueryCount` varlığına bağlanmamış');
  assert.match(govde, /birimYaz\('bmGap', gapVar\)/, '"puan" birimi `gap` varlığına bağlanmamış');

  /* ⚠️ Koşullar `typeof === 'number'` olmalı: `Number(x)||0` kalıbı bu depoda
     "hiç ölçüm yok"u SIFIRA çeviren ve altı kez çıkan hatanın ta kendisi. */
  assert.match(govde, /promptVar = Boolean\(k && typeof k\.queryCount==='number'\)/, '`queryCount` varlık kontrolü tip kontrolü değil');
  assert.doesNotMatch(govde, /Number\(k\.queryCount\)\s*\|\|\s*0/, '`Number(x)||0` kalıbı: ölçüm yokluğunu sıfır ölçüme çevirir');
});

test('⚠️⚠️ DEĞİŞİM OKU iki ölçüm yoksa GİZLİ (tek noktadan trend uydurmuyor)', () => {
  /* ⚠️ Bu mantık 08-14'ten beri doğru yazılmış; telefonda sparkline'ın yerini
     aldığı için burada da kilitleniyor. Tek taramalık seride "değişim" diye
     bir sayı basmak, ölçülmemiş bir trend iddia etmek olurdu. */
  const kod = kaynak(GENEL);
  const fn = kod.slice(kod.indexOf('async function loadKpis'));
  const govde = fn.slice(0, fn.indexOf('\n}'));
  const delta = govde.slice(govde.indexOf('const delta = function'));
  assert.match(
    delta.slice(0, delta.indexOf('};')),
    /vals\.length < 2.*display='none'/s,
    'değişim oku iki ölçüm yokken gizlenmiyor; tek noktadan trend uydurur',
  );
});

test('⚠️ selamlama bloğu telefonda kompakt (veriye daha çabuk varılıyor)', () => {
  /* ⚠️⚠️ ÖLÇÜLDÜ (390×844): ilk ölçü kartı 422 pikselde başlıyordu, yani
     ekranın YARISI veri görünmeden gidiyordu. Başlık tek satıra indi
     (79 → 28px) ve ilk veri 346 pikselde başlıyor.
     ⚠️ Punto düşüşü YALNIZ selamlamada meşru: o bir nezaket cümlesi, ölçüm
        değil. Panelin sayı puntolarına aynı gerekçeyle dokunulmadı. */
  const css = kaynak(APP);
  const blok = medyaBlogu(css, '@media (max-width:672px){');
  assert.ok(blok, '672px bloğu bulunamadı');
  assert.match(blok, /\.okp \.greet h1\{ font-size:19px/, 'selamlama başlığı telefonda küçültülmemiş; iki satıra sarıyor');
  assert.match(blok, /\.okp \.hero\{ padding:16px 0 14px; \}/, 'hero dolgusu sıkılaştırılmamış');

  /* ⚠️ SAYI PUNTOLARI KÜÇÜLTÜLMEDİ: kartın tek işi onları okutmak. */
  assert.doesNotMatch(blok, /\.okp \.kpi \.num\{[^}]*font-size:1\d px/, 'KPI sayısı 20px altına düşürülmüş; kartın tek işi o sayıyı okutmak');
});

/* ═══════════ 7) ALT SEKME ŞERİDİ (08-31, üçüncü tur) ═══════════ */

test('⚠️⚠️ sekme şeridi KAYDIRMIYOR, SARIYOR: bütün sekmeler görünür', () => {
  /* ⚠️⚠️ ÖLÇÜLEN SORUN. Şerit yatay kayıyordu ve HİÇBİR ekranda tamamı
     görünmüyordu: Studio'da 4 sekmeden 2'si, Görünürlük'te 8'den 2'si. En açık
     kanıt SEO: orada YALNIZ İKİ sekme var ve onlar bile sığmıyordu (içerik
     355px, kap 328px).
     ⚠️ ÖNCE BOYA DENENDİ VE YETMEDİ: iOS segmented (56px), alt çizgi (49px),
        hap şerit (45px) — üçü de yüksekliği düşürdü ama ÜÇÜNDE DE hâlâ 2/4
        görünüyordu. Sorun görünüm değil, desenin kendisiydi.
     ⚠️ 08-29'DAKİ NOT YANLIŞTI VE ÖLÇÜMLE ÇÜRÜTÜLDÜ: "sarma denenmedi çünkü
        yanlış, sekiz sekme üç-dört satır eder" deniyordu. Ölçüldü: sekiz sekme
        İKİ satır ediyor, şerit 149px.
     SON ÖLÇÜM: Studio 96px (4/4) · Görünürlük 149px (8/8) · SEO 44px (2/2). */
  const css = kaynak(APP);
  const blok = medyaBlogu(css, '@media(max-width:1056px)');
  assert.ok(blok, '1056px bloğu bulunamadı');

  assert.match(blok, /\.okp \.subnav\{[^}]*flex-wrap:wrap/, 'şerit sarmıyor; sığmayan sekme gizli kalır');
  assert.doesNotMatch(blok, /\.okp \.subnav\{[^}]*overflow-x:auto/, 'şerit hâlâ yatay kaydırma kabında');
  assert.doesNotMatch(
    blok,
    /scroll-snap-type/,
    'kaydırma yapışması duruyor; sarma varken kaydıracak bir şey yok ve odaklanan öğe kutuyu kaydırtır',
  );
  /* ⚠️ 08-29'un kenar gölgesi de kalkmalı: kaydırma yokken "devamı var"
     diyen bir işaret bırakmak kullanıcıya yalan söylemek olurdu. */
  assert.doesNotMatch(blok, /background-attachment:\s*local/, 'kaydırma işareti duruyor; artık kaydırılacak bir şey yok');
});

test('⚠️⚠️ aktif sekme KOYU dolgulu (beyaz üstüne beyaz değil)', () => {
  /* ⚠️⚠️ Şerit beyaz bir kartın içindeydi ve aktif öğe de açık gri
     (`--inset`), yani beyaz üstüne beyaz. Sarmalayıcı kart kalktı; aktif hap
     artık koyu dolgulu ve ayrım ölçülebilir. */
  const css = kaynak(APP);
  const blok = medyaBlogu(css, '@media(max-width:1056px)');
  assert.ok(blok, '1056px bloğu bulunamadı');
  assert.match(
    blok,
    /\.okp \.subnav-item\.active\{[^}]*background:var\(--ink\)/,
    'aktif sekme koyu dolgulu değil; sarmalayıcı kart kalkınca ayrım kayboldu',
  );
  assert.match(blok, /\.okp \.subnav\{[^}]*background:transparent/, 'sarmalayıcı kart hâlâ duruyor (kart içinde kart)');
  assert.match(blok, /\.okp \.subnav-item\{[^}]*border-radius:999px/, 'sekmeler hap biçiminde değil');
});

test('⚠️⚠️ şerit kuralları ÇAKIŞAN kuralların ARKASINDA (sessizce ezilmesin)', () => {
  /* ⚠️⚠️ ÖLÇÜLMÜŞ TUZAK, BU TURDA İKİNCİ KEZ. Blok ilk yazımda
     `.subnav-item.active` ve `.subnav-item .sni` kurallarından ÖNCE kondu;
     ikisi de aynı özgüllükte ve sonra geldikleri için bloğu SESSİZCE EZDİLER.
     Ölçüm gösterdi: aktif hap koyu yerine açık gri kaldı, ikonlar 30px
     kutularıyla durdu, şerit 44px yerine 123px çizildi. Aynı tuzak aynı gün
     KPI ızgarasında da çıkmıştı.
     ⚠️ Bu iddia sırayı kolluyor: kural metinde nerede duruyor. */
  const css = kaynak(APP);
  const aktifKural = css.indexOf('.okp .subnav-item.active{ background:var(--inset)');
  const sniKural = css.indexOf('.okp .subnav-item .sni{ width:30px');
  const blokBas = css.indexOf('@media(max-width:1056px){\n    .okp .subnav{');
  assert.notEqual(aktifKural, -1, 'masaüstü aktif sekme kuralı bulunamadı');
  assert.notEqual(sniKural, -1, 'ikon kuralı bulunamadı');
  assert.notEqual(blokBas, -1, 'sarma bloğu bulunamadı');
  assert.ok(
    blokBas > aktifKural && blokBas > sniKural,
    'Sarma bloğu, aynı özgüllükteki `.subnav-item.active` / `.sni` kurallarından ÖNCE duruyor.\n'
    + 'Bu sırada CSS onları kaybeder: aktif hap açık gri kalır, ikonlar görünmeye devam eder.\n'
    + 'Ölçülmüş sonuç: şerit 44px yerine 123px.',
  );
});

test('⚠️ masaüstünde DİKEY liste, kart ve ikonlar duruyor', () => {
  /* ⚠️ Sarma yalnız 1056px altında. Masaüstünde şerit bir yan menü: dikey,
     kartlı, ikonlu ve yapışkan. Ölçüldü (1440px): sütun, beyaz kart, ikonlar
     görünür, `position:sticky`. Kural o kırılımın dışına taşmamalı. */
  const css = kaynak(APP);
  const blok = medyaBlogu(css, '@media(max-width:1056px)');
  assert.ok(blok, '1056px bloğu bulunamadı');

  for (const [desen, mesaj] of [
    [/\.okp \.subnav\{[^}]*flex-wrap:wrap/, 'sarma'],
    [/\.okp \.subnav-item \.sni\{ display:none/, 'ikon gizleme'],
    [/\.okp \.subnav-item\.active\{[^}]*background:var\(--ink\)/, 'koyu aktif hap'],
  ]) {
    const g = new RegExp(desen.source, 'g');
    assert.equal(
      (css.match(g) || []).length,
      (blok.match(g) || []).length,
      `\`${mesaj}\` kuralı 1056px bloğunun DIŞINDA da yazılmış; masaüstü yan menüsü bozulur`,
    );
  }

  /* Masaüstü kuralları yerinde mi (silinmemiş). */
  assert.match(css, /\.okp \.subnav\{[^}]*flex-direction:column/, 'masaüstü dikey liste kuralı silinmiş');
  assert.match(css, /\.okp \.subnav\{[^}]*position:sticky/, 'masaüstü yapışkanlığı silinmiş');
});

/* ═══════════ 8) SİTE SEÇİCİ (09-01) ═══════════ */

test('⚠️⚠️ site seçici YALNIZ Genel Bakış markup\'ında (koşul değil, YAPI)', () => {
  /* ⚠️⚠️ KULLANICI KARARI (09-01): "tenant seçimi sadece genelde olsun ·
     bilgisayarda ve büyük ekranlarda da aynı şekilde".
     ⚠️ Önce `ovSwitch` içinde `hidden` ile çözülmüştü; seçici Genel Bakış'ın
        KENDİ markup'ına taşınınca koşula gerek kalmadı. Yapısal ayrım daha
        güvenli: yeni bir ekran eklendiğinde unutulacak bir satır yok.
     ⚠️ Bu iddia koşulun GERİ GELMEMESİNİ de kolluyor: iki mekanizma birden
        olursa biri diğerini ezer ve hangisinin kazandığı okunmaz olur. */
  const kod = kaynak(GENEL);
  const kez = (kod.match(/id="tenantBtn"/g) || []).length;
  assert.equal(kez, 1, `site seçici ${kez} kez çiziliyor; tek bir yerde olmalı`);

  const fn = kod.slice(kod.indexOf('function ovSwitch'));
  const govde = fn.slice(0, fn.indexOf('\n  }'));
  assert.doesNotMatch(
    govde,
    /tenantKap|tenantBtn/,
    '`ovSwitch` seçiciyi koşullu gizliyor; seçici zaten yalnız Genel Bakış markup\'ında, iki mekanizma çakışır',
  );
});

test('⚠️ kaydırma yönü ölçen kod KALDIRILDI (gereksizleşti)', () => {
  /* ⚠️⚠️ Bu kod bir tur yaşadı ve dersi kayda değer: şerit gizlenince üst çubuk
     44px kısalıyor, sayfa kısalıyor, tarayıcı kaydırmayı geri çekiyor ve kod
     bunu "yukarı kaydırma" sanıp şeridi geri açıyordu — kendi kendini geri
     alan bir döngü. İzlendi (390px, `scrollTo(0,600)`): y=600 -> gizle,
     y=592 -> geri aç. Çözümü bir oturma kilidiydi.
     ⚠️ Seçici hero'ya taşınınca istek KENDİLİĞİNDEN karşılandı (hero
        kaydırılınca zaten gidiyor) ve kod kaldırıldı. Bu iddia onun geri
        gelmemesini kolluyor: yapısal çözüm dururken koşullu çözüm eklemek,
        aynı döngüyü de geri getirir. */
  const kod = kaynak(GENEL);
  assert.doesNotMatch(kod, /okpSeciciYon/, 'kaydırma yönü ölçen kod geri gelmiş; seçici zaten hero ile birlikte kayboluyor');
  assert.doesNotMatch(kaynak(APP), /\.okp \.topbar\[data-gizli/, 'üst çubuğun gizlenme kuralı geri gelmiş');
});

test('⚠️ yeşil kare kaldırıldı: markup ve kural BİRLİKTE silindi', () => {
  /* ⚠️ Kullanıcı kararı (09-01). Bir durum işaretiydi ama neyin durumunu
     gösterdiği yazılı değildi ve hep aynı renkti, yani bilgi taşımıyordu.
     ⚠️ İKİSİ BİRLİKTE: yalnız birini silmek ölü stil ya da stilsiz düğüm
        bırakırdı. */
  assert.doesNotMatch(kaynak(GENEL), /<span class="g"><\/span>/, 'yeşil kare markup\'ta duruyor');
  assert.doesNotMatch(kaynak(APP), /\.okp \.tenant \.g\{/, 'yeşil karenin CSS kuralı duruyor (ölü stil)');
});

test('⚠️ seçici hap biçiminde ve dokunma hedefi korunuyor', () => {
  /* ⚠️ Çıplak bir satır olarak SAYFA BAŞLIĞI gibi duruyordu; hap zemini ve
     kenarlığı "bu bir kontrol" diyor.
     ⚠️ Dokunma hedefi `--tap`in altına düşmüyor: 36px CSS, `.okp` zoom:1,2 ile
        ekranda 43px (ölçüldü: 37px kutu yüksekliği, hedef sınırın üstünde).
        Görünüm daraldı, hedef daralmadı. */
  const css = kaynak(APP);
  assert.match(css, /\.okp \.greet \.tenant\{[^}]*border-radius:999px/, 'seçici hap biçiminde değil');

  /* ⚠️⚠️ ZEMİN VE GÖLGE (mutasyon testi bu deliği açık buldu). Hap önce
     `--inset` zeminliydi ve ÖLÇÜLDÜ: sayfa zeminiyle (#edeff4) karşıtlığı
     1,06:1, `--hair` kenarlığınki 1,01:1 — yani hap zeminden ayrışmıyordu,
     ekranda "yüzer" gibi duruyordu (kullanıcı: "tam oturmadı").
     Beyaz 1,15:1; tek başına o da yetmiyor, ayrımı GÖLGE sağlıyor. Panelin
     kartları da aynı dili kullanıyor. */
  assert.match(css, /\.okp \.greet \.tenant\{[^}]*background:var\(--card\)/,
    'hap zemini beyaz değil; `--inset` sayfa zeminiyle 1,06:1, hap görünmüyor');
  assert.match(css, /\.okp \.greet \.tenant\{[^}]*box-shadow:0 1px 2px/,
    'hap gölgesiz; zeminden ayrışmıyor');
  assert.match(css, /\.okp \.greet \.tenant\{[^}]*min-height:calc\(36px \/ 1\.2\)/,
    'dokunma hedefi zoom bölenine bağlı yazılmamış');
  /* ⚠️ Uzun alan adları hap\'ı ekran dışına itiyordu. */
  assert.match(css, /\.okp \.greet \.tenant #tnPill\{[^}]*text-overflow:ellipsis/, 'uzun alan adı kırpılmıyor');
  /* ⚠️ Klavye odağı görünür olmalı: hap gerçek bir kontrol. */
  assert.match(css, /\.okp \.greet \.tenant:focus-visible/, 'klavye odağı görünmüyor');
});

test('⚠️⚠️ TELEFONDA GİZLENEN BAŞLIK LİSTESİ ALT ÇUBUKLA EŞLEŞİYOR', () => {
  /* ⚠️⚠️ BAŞLIK TEKRAR, BİLGİ DEĞİL. Alt gezinme çubuğu telefonda her zaman
     görünür ve açık bölümü vurguluyor; hemen üstünde 44 piksellik bir ekran
     başlığı aynı şeyi ikinci kez söylüyor (ölçüldü: hero 161 -> 138).
     ⚠️⚠️ AMA YALNIZ ÇUBUKTA ADI GEÇEN EKRANLARDA. Faturalandırma, Profil,
        Ayarlar, Rehber, Portföy ve Aksiyonlar çubukta YOK; orada başlık
        bölümün TEK adı ve gizlemek kullanıcıyı adsız bir ekranda bırakır.
     Bu iddia iki listenin ayrışmasını kolluyor: çubuğa sekme eklenirse
     başlık kuralı da güncellenmeli, çıkarılırsa başlık geri gelmeli. */
  const css = kaynak(APP);
  const kod = kaynak(GENEL);
  const tabbar = kod.slice(kod.indexOf('<nav class="tabbar"'), kod.indexOf('</nav>', kod.indexOf('<nav class="tabbar"')));
  const cubuktakiler = [...tabbar.matchAll(/data-screen="([a-z-]+)"/g)].map((m) => m[1]);
  assert.ok(cubuktakiler.length >= 8, `alt çubukta ${cubuktakiler.length} sekme bulundu, en az 8 bekleniyor`);

  const kural = css.slice(css.indexOf('.okp[data-ekran="visibility"] .greet h1'));
  const gizlenenler = [...kural.slice(0, kural.indexOf('}')).matchAll(/\[data-ekran="([a-z-]+)"\]/g)].map((m) => m[1]);
  assert.ok(gizlenenler.length > 0, 'telefonda başlık gizleme kuralı yok');

  for (const ekran of gizlenenler) {
    assert.ok(cubuktakiler.includes(ekran),
      `${ekran} başlığı telefonda gizleniyor ama alt çubukta YOK: ekran adsız kalır`);
  }
  /* Genel Bakış listede olmamalı: onun başlığı renkli başlık bloğunun kendi
     kuralıyla gizleniyor, iki yerde iki kural karışıklık olurdu. */
  assert.ok(!gizlenenler.includes('overview'),
    'Genel Bakış iki ayrı kuralla gizleniyor; biri değişince öbürü sessizce kalır');
});

test('⚠️⚠️ ALT SEKME ŞERİDİ TELEFONDA HİZALI IZGARA (ragged değil)', () => {
  /* ⚠️ SARMA KALIYOR: 08-29'da kaydırma ölçülüp elenmişti (sekiz sekmeden
     ikisi görünüyordu). Değişen yalnız DİZİLİM: haplar farklı genişlikte ve
     üç sıra ragged diziliyordu, etiket bulutu gibi görünüyordu. Izgara aynı
     bilgiyi aynı satır sayısında ama hizalı veriyor. */
  const css = kaynak(APP);
  const i = css.indexOf('.okp .subnav{ display:grid');
  assert.notEqual(i, -1, 'alt sekme şeridi ızgara değil: haplar ragged dizilir');
  const kural = css.slice(i, css.indexOf('}', i));
  /* ⚠️ `repeat(3,minmax(0,1fr))` oldu (10-05): düz `1fr` ile "Teknik &
     Sıralama" sütunu şişiriyor ve SEO ekranı 409px'e çıkıyordu. Sütun
     SAYISI hâlâ üç; ayrı bir iddia `minmax`ı da kolluyor. */
  assert.match(kural, /grid-template-columns:repeat\(3, ?minmax\(0, ?1fr\)\)/,
    'sütun sayısı üç değil ya da `minmax` düşmüş: dört sütunda "Kaybedilenler" kırpılıyor (ölçüldü)');
  /* Kaydırmaya dönülmediğini üstteki nöbetçi zaten kolluyor; bu iddia onunla
     çelişmiyor, dizilimi kilitliyor. */
  assert.ok(!/overflow-x:auto/.test(kural), 'ızgaraya kaydırma eklenmiş: 08-29 ölçümü kaydırmayı elemişti');
});
