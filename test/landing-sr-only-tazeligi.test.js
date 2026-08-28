/**
 * `sr-only` ÖZETLERİNİN GÖRÜNEN METİNLE AYRIŞMAMASI.
 *
 * ⚠️⚠️ NEDEN VAR. `sr-only` metinler ekranda GÖRÜNMÜYOR, yani tasarım turlarında
 *    kimse onlara bakmıyor ve sessizce eskiyorlar. 2026-08-28'de ölçüldü:
 *      · `LivePanel` özeti "24 taranan prompt, 7 aylık atıf, -12 rakip açığı
 *        ... öncelikli aksiyonlar" diyordu; ekrandaki etiketler 08-27'de
 *        "Sorulan soru / Aylık anılma / Rakip farkı" ve "Sırada ne var"
 *        olmuştu. Ekran okuyucu kullanıcısı sayfanın ESKİ sürümünü duyuyordu.
 *      · `Odak` özeti 08-25'te metinden ÇIKARILMIŞ bir cümleyi ("Sekiz motor,
 *        sekiz ayrı cevap") ve terk edilmiş "sen" dilini taşıyordu.
 *    İkisi de düzeltildi; bu dosya ayrışmanın geri gelmesini engelliyor.
 *
 * ⚠️⚠️ BU DOSYA BİR TUR BOYUNCA YOKTU AMA `Odak.tsx:823` onu NÖBETÇİ olarak
 *    ANIYORDU ("yeni bir iddia eklersen test KIRMIZI verir"). Olmayan bir
 *    güvence, hiç güvence olmamasından kötü: bir sonraki geliştirici ona
 *    güvenip iddiayı ekler, süit yeşil kalır. Gerileme denetimi yakaladı.
 *
 * ⚠️ İKİ ÖZET, İKİ YÖNTEM, çünkü ikisi farklı biçimde yazılmış:
 *      · `Odak` özeti ELLE yazılmış bir cümle. Orada ölçü şu: özetin her UZUN
 *        sözcüğü görünen metinde de geçmeli. Kelime kelime eşitlik ARANMIYOR
 *        (özet bilerek kısa ve yeniden ifade edilmiş), ama görünen metinde
 *        OLMAYAN bir iddia (yeni sayı, yeni terim) taşıyamaz.
 *      · `LivePanel` özeti düzeltme sırasında `KPI` ve `ACTIONS`tan TÜRETİLİR
 *        yapıldı. Orada doğru ölçü sözcük kesişimi DEĞİL, türetilmiş kalmak:
 *        sabit metne dönülürse ayrışma da geri gelir.
 *    ⚠️ İlk yazımda ikisine de sözcük kesişimi uygulanmıştı ve `LivePanel`
 *       testi haksız yere kırmızı verdi: türetilmiş şablonun SABİT parçasında
 *       etiketler zaten geçmiyor. Test, koruduğu tasarımı tanımak zorunda.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const oku = (yol) => readFileSync(new URL(`../${yol}`, import.meta.url), 'utf8');

const ODAK = oku('landing/src/components/sections/Odak.tsx');
const LIVE = oku('landing/src/components/sections/LivePanel.tsx');

/** Yorumları atar: `sr-only` metni yorumdan değil KODDAN okunsun. */
function kaynak(metin) {
  return metin.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\{\/\*[\s\S]*?\*\/\}/g, '');
}

/** Türkçe küçük harfe indirger (I/İ tuzağı) ve noktalama atar. */
function sadelestir(s) {
  return s
    .replace(/I/g, 'ı')
    .replace(/İ/g, 'i')
    .toLocaleLowerCase('tr')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ');
}

/** Bir metindeki 5+ harfli sözcükleri döndürür (kısa bağlaçlar gürültü). */
function uzunSozcukler(metin) {
  return [...new Set(sadelestir(metin).split(/\s+/).filter((w) => w.length >= 5))];
}

/**
 * ⚠️ Türkçe EKLİ dil: "motorun" ile "motor" ayrı sözcük. Gövde eşleşmesi
 *    yeterli, aksi hâlde test her ek değişiminde sahte kırmızı verir.
 *    Kolladığımız şey yazım değil, İDDİANIN varlığı.
 */
function govdeVar(sozcuk, havuz) {
  const kok = sozcuk.slice(0, Math.max(5, sozcuk.length - 3));
  return havuz.some((w) => w.startsWith(kok) || sozcuk.startsWith(w.slice(0, Math.max(5, w.length - 3))));
}

test('⚠️⚠️ Odak `sr-only` özeti görünen metinde OLMAYAN iddia taşımıyor', () => {
  const kod = kaynak(ODAK);

  const ozet = kod.match(/<p className="sr-only">([\s\S]*?)<\/p>/);
  assert.ok(ozet, 'Odak.tsx içinde sr-only özeti bulunamadı (silinmiş ya da yeniden adlandırılmış olabilir)');

  const cumleler = kod.match(/const CUMLELER[^=]*=\s*\[([\s\S]*?)\n\];/);
  assert.ok(cumleler, 'Odak.tsx içinde CUMLELER dizisi bulunamadı');
  const gorunen = uzunSozcukler([...cumleler[1].matchAll(/t:\s*"([^"]*)"/g)].map((m) => m[1]).join(' '));
  assert.ok(gorunen.length >= 20, `görünen metinden yalnız ${gorunen.length} sözcük çıktı; ayrıştırma bozulmuş olabilir`);

  const kacak = uzunSozcukler(ozet[1]).filter((w) => !govdeVar(w, gorunen));
  assert.deepEqual(
    kacak,
    [],
    `sr-only özeti görünen metinde geçmeyen sözcük(ler) taşıyor: ${kacak.join(', ')}\n`
    + 'Ekran okuyucu kullanıcısı sayfada OLMAYAN bir iddia duyar. Doğrusu iddiayı önce görünen metne koymak.',
  );
});

test('⚠️⚠️ LivePanel `sr-only` özeti ekrandaki verilerden TÜRETİLİYOR', () => {
  const kod = kaynak(LIVE);

  const ozet = kod.match(/const PANEL_OZETI\s*=([\s\S]*?);\n/);
  assert.ok(ozet, 'LivePanel.tsx içinde PANEL_OZETI bulunamadı');
  const govde = ozet[1];

  /* ⚠️⚠️ EN GÜÇLÜ KORUMA "AYNI SÖZCÜKLERİ KULLAN" DEĞİL, "AYNI KAYNAKTAN
     BESLEN". Özet 08-27'de ekrandaki etiketler değişince ayrıştı ve düzeltme
     onu `KPI` ile `ACTIONS` üzerinden TÜRETİLİR yaptı. Sabit metne geri
     dönülürse ayrışma da geri gelir; bu iddia tam onu kolluyor.
     ⚠️ Bu yüzden burada sözcük kesişimi ARAMIYORUZ: türetilmiş bir şablonun
        sabit parçalarında etiketler zaten geçmez, geçmesi de gerekmez. */
  assert.match(
    govde,
    /KPI\.map\(/,
    'PANEL_OZETI artık `KPI`den türetilmiyor; metrik etiketleri değişince özet sessizce eskir',
  );
  assert.match(
    govde,
    /k\.label/,
    'PANEL_OZETI metrik ADINI `k.label`den okumuyor; etiket değişince özet eskir',
  );
  assert.match(
    govde,
    /ACTIONS\.length/,
    'PANEL_OZETI eylem sayısını `ACTIONS`tan okumuyor; liste değişince sayı yalan olur',
  );

  /* ⚠️ TERK EDİLMİŞ TERİMLER: 08-27 jargon temizliğinde çıkarıldılar. Özetin
     SABİT parçasında yeniden belirirlerse ekran okuyucu eski sürümü duyar. */
  const yasak = ['prompt', 'atıf', 'aksiyon', 'efor'];
  const bulunan = yasak.filter((y) => sadelestir(govde).includes(sadelestir(y)));
  assert.deepEqual(
    bulunan,
    [],
    `sr-only özeti 08-27'de kaldırılan terim(ler)i taşıyor: ${bulunan.join(', ')}`,
  );

  /* Ekrandaki etiketler de o terimlere dönmemiş olmalı; özet türetildiği için
     etiketin bozulması özeti de bozar. */
  const etiketler = [...kod.matchAll(/label:\s*"([^"]{3,})"/g)].map((m) => m[1]);
  assert.ok(etiketler.length >= 3, `LivePanel'den yalnız ${etiketler.length} metrik etiketi çıktı`);
  const etiketKacak = etiketler.filter((e) => yasak.some((y) => sadelestir(e).includes(sadelestir(y))));
  assert.deepEqual(etiketKacak, [], `metrik etiketi eski jargona dönmüş: ${etiketKacak.join(', ')}`);
});
