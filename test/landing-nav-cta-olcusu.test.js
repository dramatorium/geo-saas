import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

/**
 * NÖBETÇİ: navbardaki ana düğmenin büyütülmüş ölçüsü sessizce geri dönmesin.
 *
 * ⚠️⚠️ NEDEN VAR. Düğme `size="sm"` kullanıyor ama dolgusu/puntosu
 *    `className` içinden `!` (important) ile bir kademe büyütülüyor
 *    (2026-09-08 kullanıcı isteği: "navbardaki butonu biraz büyüt").
 *    `Button.tsx` sınıfları DÜZ BİRLEŞTİRİYOR, `twMerge` YOK; yani override
 *    yalnızca `!` sayesinde tutuyor. Biri `!` işaretini atarsa ya da dosyaya
 *    `twMerge` eklerse Tailwind sırası `sm`in `px-3.5 py-[6px]` değerlerini
 *    geri getirir ve düğme HİÇBİR TEST KIRILMADAN eski ölçüsüne döner.
 *    Ölçülen sonuç: 155x36 px, punto 14px, hapın içinde üstte/altta 8'er px.
 *
 * ⚠️ `size="md"` KULLANILMADI: `min-h-11` beyaz çubuğun kendi yüksekliğini
 *    sıçratıyor ve arkadaki ikinci katmanın hizası bozuluyor. Bu yüzden test
 *    "md olmasın" değil, "override yerinde olsun" diye yazıldı.
 */
describe('landing: navbar ana düğmesinin ölçüsü', () => {
  const nav = readFileSync('landing/src/components/sections/Nav.tsx', 'utf8');
  const buton = readFileSync('landing/src/components/ui/Button.tsx', 'utf8');

  /* Masaüstü çubuğundaki örnek: `w-full` taşıyan mobil çekmece kopyası DEĞİL. */
  const masaustuOrnek = (() => {
    const hepsi = [...nav.matchAll(/<Button[\s\S]*?>/g)].map((m) => m[0]);
    const kayit = hepsi.filter((b) => b.includes('/register') && !b.includes('w-full'));
    assert.equal(kayit.length, 1, 'masaüstü kayıt düğmesi tek olmalı');
    return kayit[0];
  })();

  test('dolgu ve punto override edilmiş, hepsi important', () => {
    for (const sinif of ['!px-5', '!py-[9px]', '!text-[0.875rem]']) {
      assert.ok(
        masaustuOrnek.includes(sinif),
        `navbar düğmesinde ${sinif} yok; ölçü sm'e geri dönmüş olabilir`,
      );
    }
  });

  test('Button hâlâ twMerge kullanmıyor (override important ile tutuyor)', () => {
    /* twMerge girerse `!` gerekmez ama sıralama da değişir; o gün bu testin
       kırılıp override'ın elden geçirilmesi İSTENEN davranış. */
    assert.ok(
      !/twMerge|tailwind-merge/.test(buton),
      'Button.tsx artık twMerge kullanıyor: navbar düğmesinin `!` override\'ı gözden geçirilmeli',
    );
  });

  test('sm ölçüsünün 44px dokunma hedefi duruyor', () => {
    /* Düğme görsel olarak 36px; erişilebilir dokunma alanını `sm`in görünmez
       `after:h-11` sözde-elemanı veriyor. Override yalnız dolguyu değiştirdi,
       bu kuralı değil. Kaybolursa mobilde hedef 44px'in altına düşer. */
    const smBlok = buton.slice(buton.indexOf('sm:'), buton.indexOf('md:'));
    assert.ok(smBlok.includes('after:h-11'), 'sm ölçüsünün 44px dokunma hedefi kaybolmuş');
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
    /* İkisi ayrışırsa bir aralıkta ya iki menü birden ya hiçbiri görünür. */
    for (const sinif of ['border-black/10 text-bg lg:hidden', 'flex-col bg-bg lg:hidden']) {
      assert.ok(nav.includes(sinif), `kırılma noktası ayrışmış: ${sinif} yok`);
    }
    assert.ok(!/\bmd:hidden"/.test(nav), 'navda `md:hidden` kalmış: kırılma noktaları karışık');
  });

  test('başarı hikayeleri bağlantısı sayfanın gerçek adresine bakıyor', () => {
    assert.ok(nav.includes('href: "/basari-hikayeleri"'), 'başarı hikayeleri bağlantısı yok');
  });
});

/**
 * NÖBETÇİ: aşağı kaydırınca gizlenen çubuğun KORUMALARI düşmesin.
 *
 * ⚠️⚠️ NEDEN VAR (2026-09-09 kullanıcı isteği + tarayıcı ölçümü). Gizlenme
 *    davranışının kendisi basit; tehlikeli olan üç kenar durumu ve üçü de
 *    ölçülerek doğrulandı (Chrome, canlı derleme):
 *      · tepede (scrollY <= 120) çubuk HER ZAMAN açık, yoksa sayfanın
 *        başındaki minik oynamalar nav'ı kaybettiriyor;
 *      · mobil çekmece AÇIKKEN gizlenmiyor (ölçüldü: çekmece açık + aşağı
 *        kaydırma -> çubuk dibi 66, ekranda);
 *      · çubuğun İÇİNDE klavye odağı varken gizlenmiyor (ölçüldü: odak
 *        verilip aşağı kaydırıldı -> çubuk dibi 58, ekranda). Odaklı öğeyi
 *        ekrandan çıkarmak WCAG 2.4.11'e aykırı.
 *    Bu üçünden biri silinirse davranış "çalışıyor" görünür ama kullanıcıyı
 *    kilitler; hiçbir görsel test de yakalamaz.
 */
describe('landing: nav aşağı kaydırınca gizlenirken', () => {
  const nav = readFileSync('landing/src/components/sections/Nav.tsx', 'utf8');
  const kod = nav.replace(/\/\*[\s\S]*?\*\//g, '');

  test('tepede her zaman açık (eşik kapısı)', () => {
    assert.match(kod, /const GIZLENME_ESIGI = \d+;/, 'gizlenme eşiği sabiti yok');
    assert.match(
      kod,
      /if \(y <= GIZLENME_ESIGI\) \{\s*setGizli\(false\); return;\s*\}/,
      'eşik altında çubuk açık tutulmuyor',
    );
  });

  test('yön kararında ölü bölge var (iOS momentumu titretmesin)', () => {
    assert.match(kod, /const ADIM = \d+;/, 'ölü bölge sabiti yok');
    assert.match(kod, /if \(Math\.abs\(fark\) < ADIM\) return;/, 'ölü bölge uygulanmıyor');
  });

  test('mobil çekmece açıkken gizlenmiyor', () => {
    assert.match(kod, /if \(open\) \{\s*setGizli\(false\); return;\s*\}/,
      'çekmece açıkken çubuk gizlenebiliyor: menü ekranı kaplarken altındaki çubuk kayar');
  });

  test('çubukta klavye odağı varken gizlenmiyor (WCAG 2.4.11)', () => {
    assert.match(kod, /if \(basliktaOdakVar\(\)\) \{\s*setGizli\(false\); return;\s*\}/,
      'odak kapısı yok: odaklı öğe ekrandan çıkabilir');
    assert.match(kod, /function basliktaOdakVar\(\)/, 'odak yardımcısı yok');
    assert.match(kod, /closest\("header"\)/, 'odak yardımcısı çubuğun içini kontrol etmiyor');
  });

  test('taşıma `transform` ile, `top` ile DEĞİL', () => {
    /* `top` yapışkan çubukta her karede yeniden yerleşim demek; dönüşüm
       yalnız birleştirme katmanında çalışıyor. */
    assert.match(kod, /transform: gizli \? "translateY\(-120%\)" : "translateY\(0\)"/,
      'gizlenme `transform` ile yapılmıyor');
    assert.match(kod, /transition: reduce \? "none"/,
      'hareket tercihi (`reduce`) yoksayılıyor');
  });
});
