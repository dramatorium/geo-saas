import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

/**
 * NÖBETÇİ: navbardaki ana düğmenin ölçüsü ve rengi sessizce geri dönmesin.
 *
 * ⚠️⚠️ 2026-09-13'TE GÜNCELLENDİ, NEDEN. Dosya kullanıcının iki gün içinde
 *    verdiği kararlardan sonra yedi yerde kırmızıydı. Kırmızılar kusur değil
 *    bayat beklentiydi; niyet korunarak değerler kararlara eşitlendi:
 *      · 2026-09-12 "incelt burayı apple gibi navbar olsun": CTA'nın ölçü
 *        ezmesi `!px-5 !py-[9px] !text-[0.875rem]` iken
 *        `!px-4 !py-[6px] !text-[0.8125rem]` oldu; hamburger kenarı
 *        `border-black/12` (Nav.tsx notları).
 *      · 2026-09-12 "navbar kaybolmasın": aşağı kaydırınca gizlenme davranışı
 *        tamamen silindi. Gizlenmenin korumalarını arayan beş test yerine
 *        "gizlenme geri gelmesin" kilidi kondu (en alttaki blok).
 *      · 2026-09-13 "tek ana düğme rengi": masaüstü CTA'nın koyu renk ezmesi
 *        kalktı, düğme `Button`ın mavi birincil varyantını taşıyor. Bunun
 *        ve mobil çubuğun görünmez dokunma alanlarının kilidi EKLENDİ.
 *
 * ⚠️⚠️ NEDEN VAR. Düğme `size="sm"` kullanıyor ama dolgusu/puntosu
 *    `className` içinden `!` (important) ile eziliyor. `Button.tsx` sınıfları
 *    DÜZ BİRLEŞTİRİYOR, `twMerge` YOK; yani ezme yalnızca `!` sayesinde
 *    tutuyor. Biri `!` işaretini atarsa ya da dosyaya `twMerge` eklerse
 *    Tailwind sırası `sm`in `px-3.5 py-[6px]` değerlerini geri getirir ve
 *    düğme HİÇBİR TEST KIRILMADAN ölçüsünü kaybeder.
 *    Ölçülen sonuç: 2026-09-08 büyütmesinde 155x36 px, punto 14px;
 *    2026-09-12 inceltmesinden sonra 140x30 px, punto 13px (2026-09-13,
 *    Chromium, 1512px).
 *
 * ⚠️ `size="md"` KULLANILMADI: `min-h-11` çubuğun kendi yüksekliğini
 *    sıçratıyor. Bu yüzden test "md olmasın" değil, "ezme yerinde olsun"
 *    diye yazıldı.
 */
describe('landing: navbar ana düğmesinin ölçüsü', () => {
  const nav = readFileSync('landing/src/components/sections/Nav.tsx', 'utf8');
  const buton = readFileSync('landing/src/components/ui/Button.tsx', 'utf8');

  /* Masaüstü çubuğundaki örnek: `w-full` taşıyan mobil çekmece kopyası DEĞİL.
     ⚠️ Desen `<Button` ile ilk `>` arası: düğmenin prop'ları arasındaki bir
        yoruma `>` yazılırsa eşleşme erken biter ve sınıf dizesi dışarıda kalır. */
  const masaustuOrnek = (() => {
    const hepsi = [...nav.matchAll(/<Button[\s\S]*?>/g)].map((m) => m[0]);
    const kayit = hepsi.filter((b) => b.includes('/register') && !b.includes('w-full'));
    assert.equal(kayit.length, 1, 'masaüstü kayıt düğmesi tek olmalı');
    return kayit[0];
  })();

  test('dolgu ve punto ezilmiş, hepsi important (2026-09-12 ince bar değerleri)', () => {
    for (const sinif of ['!px-4', '!py-[6px]', '!text-[0.8125rem]']) {
      assert.ok(
        masaustuOrnek.includes(sinif),
        `navbar düğmesinde ${sinif} yok; ölçü sm'e geri dönmüş olabilir`,
      );
    }
  });

  test('masaüstü CTA renk ezmesi taşımıyor, birincil varyant mavi (2026-09-13)', () => {
    /* Ana eylem Hero'daki gibi mavi hap. Koyu ezme (`!bg-bg` vb.) geri gelirse
       nav ile Hero iki ayrı birincil dil konuşur. Mobil "Giriş yap" bu kilidin
       DIŞINDA: hesap eylemi, bilerek koyu (Nav.tsx notu).
       ⚠️ `focus-visible:!outline-bg` (2026-09-13) bu kilide TAKILMIYOR ve
          takılmamalı: dolgu değil odak halkası; mavi halka açık çubukta
          2,64:1 kalıyordu (Nav.tsx, çubuğun kabındaki not). */
    assert.ok(
      !/!bg-|!text-(?!\[)|hover:!bg-/.test(masaustuOrnek),
      `masaüstü CTA birincil rengi eziyor: ${masaustuOrnek}`,
    );
    const bas = buton.indexOf('const variants');
    assert.notEqual(bas, -1, 'Button varyant tablosu bulunamadı');
    const tablo = buton.slice(bas);
    const birincil = tablo.slice(tablo.indexOf('primary:'), tablo.indexOf('secondary:'));
    assert.ok(
      /(^|[\s"])bg-mavi(\s|")/.test(birincil) && /(^|[\s"])text-white(\s|")/.test(birincil),
      `Button birincil varyantı mavi dolgu ve beyaz metin değil: ${birincil}`,
    );
  });

  test('Button hâlâ twMerge kullanmıyor (ezme important ile tutuyor)', () => {
    /* twMerge girerse `!` gerekmez ama sıralama da değişir; o gün bu testin
       kırılıp ezmenin elden geçirilmesi İSTENEN davranış. */
    assert.ok(
      !/twMerge|tailwind-merge/.test(buton),
      'Button.tsx artık twMerge kullanıyor: navbar düğmesinin `!` ezmesi gözden geçirilmeli',
    );
  });

  test('sm ölçüsünün 44px dokunma hedefi duruyor', () => {
    /* Düğme görsel olarak 30px (2026-09-13 ölçümü); erişilebilir dokunma
       alanını `sm`in görünmez `after:h-11` sözde-elemanı veriyor. Ezme yalnız
       dolguyu değiştirdi, bu kuralı değil. Kaybolursa mobilde hedef 44px'in
       altına düşer. */
    const smBlok = buton.slice(buton.indexOf('sm:'), buton.indexOf('md:'));
    assert.ok(smBlok.includes('after:h-11'), 'sm ölçüsünün 44px dokunma hedefi kaybolmuş');
  });

  test('mobil çubuğun küçük hedefleri 44px dokunma alanı taşıyor (2026-09-13)', () => {
    /* Hamburger 36x36, "Fiyatlar" 58,6x29,5 ölçülmüştü (390px). İnce bar
       kararı yüzünden görünen boyut büyütülmedi; alanı görünmez `::after`
       veriyor. Sınıf silinirse hiçbir görsel test fark etmez.
       ⚠️⚠️ HAMBURGERDE İNSET 5px (2026-09-13 düzeltmesi). Mutlak konumlu
          `::after` DOLGU kutusundan hesaplanıyor ve düğmede 1px kenarlık var:
          36 - 2 = 34, her yöne 5px ile 44. Bu test ilk yazımda
          `after:-inset-1` (4px) arıyordu ve tarayıcıda 42x42 ölçülen alanı
          yeşil geçiriyordu, yani yanlış ölçüyü kilitliyordu. Kenarlık
          kaldırılır ya da kalınlaşırsa inset'i ve bu beklentiyi birlikte
          yeniden hesapla (ilk iddia kenarlığın hâlâ orada olduğunu kolluyor). */
    const ham = nav.indexOf('aria-label="Menüyü aç"');
    assert.notEqual(ham, -1, 'hamburger bulunamadı: erişilebilir adı değişmiş');
    const hamSinif = (nav.slice(ham).match(/className="([^"]*)"/) || [])[1] || '';
    assert.ok(
      /(^|\s)border(\s|$)/.test(hamSinif),
      `hamburgerin 1px kenarlığı yok; 5px inset hesabı ona dayanıyor, yeniden hesapla: ${hamSinif}`,
    );
    assert.ok(
      /(^|\s)relative(\s|$)/.test(hamSinif) && hamSinif.includes('after:-inset-[5px]'),
      `hamburgerin 44px dokunma alanı yok (1px kenarlıkla -inset-[5px] gerekiyor): ${hamSinif}`,
    );
    const fiyat = [...nav.matchAll(/className="([^"]*min-\[360px\]:inline-flex[^"]*)"/g)].map((m) => m[1]);
    assert.equal(fiyat.length, 1, 'mobil "Fiyatlar" bağlantısı bulunamadı');
    assert.ok(
      /(^|\s)relative(\s|$)/.test(fiyat[0]) && fiyat[0].includes('after:h-11'),
      `mobil "Fiyatlar" bağlantısının 44px dokunma alanı yok: ${fiyat[0]}`,
    );
  });
});

/**
 * NÖBETÇİ: nav hapı sessizce taşmasın.
 *
 * ⚠️⚠️ NEDEN VAR (2026-09-08 ölçümü). "Başarı hikayeleri" bağlantısı
 *    eklenince hap 767 -> 895px oldu. ESKİ kırılma noktası `md` (768px) idi
 *    ve ÖLÇÜLDÜ: 768px ekranda hap 767px, iki yanda SIFIR boşluk, üstelik
 *    arkadaki ikinci katmanın `-2px` payı yatay kaydırma üretiyordu
 *    (`tasma: true`). Yani menü zaten sınırdaydı; dokuzuncu bağlantı onu
 *    kesin taşırırdı. Kırılma noktası `lg` (1024) yapıldı: 1024'te hap 895px,
 *    iki yanda 65px boşluk, taşma yok; altında hamburger açılıyor.
 * ⚠️ Bu dosyadaki ölçüler KAYNAKTAN okunuyor, tarayıcıdan değil: test kümesi
 *    ağsız ve tarayıcısız koşuyor. Genişlik iddiası burada YOK, çünkü onu
 *    ölçmek tarayıcı ister; burada tutulan şey İLİŞKİ (kaç bağlantı hangi
 *    kırılma noktasında açılıyor).
 */
describe('landing: nav bağlantı sayısı ve kırılma noktası', () => {
  const nav = readFileSync('landing/src/components/sections/Nav.tsx', 'utf8');
  const linkler = (nav.slice(nav.indexOf('const LINKS = ['), nav.indexOf('];', nav.indexOf('const LINKS = [')))
    .match(/label: "/g) || []).length;

  test('masaüstü menüsü yedi veya daha çok bağlantıda `lg` altında açılmıyor', () => {
    assert.ok(linkler >= 6, `LINKS beklenenden kısa (${linkler})`);
    assert.ok(
      /aria-label="Ana menü"/.test(nav),
      'ana menü kabı bulunamadı: seçici değişmiş',
    );
    const kap = nav.slice(nav.indexOf('className="ml-2 hidden items-center'), nav.indexOf('aria-label="Ana menü"'));
    assert.ok(
      /lg:flex/.test(kap) && !/\bmd:flex\b/.test(kap),
      `${linkler} bağlantıyla menü \`md\` (768px) altında açılıyor: hap taşar`,
    );
  });

  test('hamburger ve çekmece menüyle AYNI kırılma noktasında', () => {
    /* İkisi ayrışırsa bir aralıkta ya iki menü birden ya hiçbiri görünür.
       ⚠️ 2026-09-13: hamburger önceden sınıf dizesinin bir parçasıyla (kenar
          tonu dahil) bulunuyordu; kenar 09-12'de `/12` olunca test kırıldı
          ama kırılma noktası değişmemişti. Artık düğme erişilebilir adıyla
          bulunuyor ve yalnız kırılma noktası kollanıyor. */
    const ham = nav.indexOf('aria-label="Menüyü aç"');
    assert.notEqual(ham, -1, 'hamburger bulunamadı: erişilebilir adı değişmiş');
    const hamSinif = (nav.slice(ham).match(/className="([^"]*)"/) || [])[1] || '';
    assert.ok(/(^|\s)lg:hidden(\s|$)/.test(hamSinif), `kırılma noktası ayrışmış: hamburger lg:hidden değil (${hamSinif})`);
    assert.ok(nav.includes('flex-col bg-bg lg:hidden'), 'kırılma noktası ayrışmış: çekmece flex-col bg-bg lg:hidden değil');
    assert.ok(!/\bmd:hidden"/.test(nav), 'navda `md:hidden` kalmış: kırılma noktaları karışık');
  });

  test('başarı hikayeleri bağlantısı sayfanın gerçek adresine bakıyor', () => {
    assert.ok(nav.includes('href: "/basari-hikayeleri"'), 'başarı hikayeleri bağlantısı yok');
  });
});

/**
 * NÖBETÇİ: nav kaydırınca GİZLENMİYOR; karar sessizce geri dönmesin.
 *
 * ⚠️⚠️ 2026-09-13'TE DEĞİŞTİ, NEDEN. Bu blok 2026-09-09'da eklenen "aşağı
 *    kaydırınca gizlen, yukarı çıkınca gel" davranışının korumalarını
 *    kolluyordu (tepede açık, ölü bölge, çekmece açıkken açık, klavye odağı
 *    çubuktayken açık, taşıma `transform` ile). 2026-09-12'de kullanıcı
 *    "navbar kaybolmasın" dedi ve davranış tamamen silindi (Nav.tsx notu;
 *    geri istenirse commit `aa66551`). Beş test artık olmayan kodu arıyordu.
 * ⚠️ Yeni kilit tersini kolluyor: çubuğu ekrandan çıkaran dönüşüm geri
 *    gelmesin. Gizlenme bilinçli olarak geri getirilirse bu testi değiştirmek
 *    İSTENEN davranış; o zaman eski korumaları da (klavye odağı ve açık
 *    çekmece istisnaları erişilebilirlik şartıydı) geri yaz.
 */
describe('landing: nav kaydırınca gizlenmiyor', () => {
  const nav = readFileSync('landing/src/components/sections/Nav.tsx', 'utf8');
  const kod = nav.replace(/\/\*[\s\S]*?\*\//g, '');

  test('başlıkta translateY(-120%) gizlemesi yok (2026-09-12 "navbar kaybolmasın")', () => {
    /* Sessiz yeşil koruması: başlık bulunamazsa "yok" iddiası boşa geçerdi. */
    const bas = kod.indexOf('<header');
    assert.notEqual(bas, -1, 'başlık öğesi bulunamadı: yapı değişmiş, kilit körleşti');
    assert.ok(
      !kod.includes('translateY(-120%)'),
      'nav yeniden kaydırınca gizleniyor: 2026-09-12 kararı "navbar kaybolmasın"',
    );
    const acilis = kod.slice(bas, kod.indexOf('>', bas) + 1);
    assert.ok(
      !/\b(style|animate)=/.test(acilis),
      `başlığın açılış etiketine satır içi stil ya da animasyon girmiş (gizlenme dönüşü olabilir): ${acilis}`,
    );
  });
});
