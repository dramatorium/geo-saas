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
