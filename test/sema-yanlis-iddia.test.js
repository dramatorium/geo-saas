/**
 * JSON-LD YANLIŞ ŞEY İDDİA ETMESİN.
 *
 * ⚠️⚠️ ÖLÇÜLEN KUSUR (08-19, Search Console "Page with redirect"). `WebSite`
 *    şemasında `/sss?q={search_term_string}` hedefli bir `SearchAction` vardı.
 *    İki ölçüm onu çürüttü:
 *      1) `/sss` ile `/sss?q=abrakadabra` SUNUCU HTML'İ bayt bayt aynı
 *         (157.487 bayt); arama tamamen istemci tarafında, yani hedef adres
 *         spesifikasyonun istediği "arama sonucu sayfası"nı döndürmüyor.
 *      2) Sayfa kendi adresini yeniden yazıyordu (`searchParams.set` süslü
 *         parantezi yüzde-kodluyor → `replaceState`), Google bunu YÖNLENDİRME
 *         sayıyordu.
 *
 * ⚠️ Bu ürün yapısal sinyal DOĞRULUĞU satıyor; kendi sitesinde olmayan bir
 *    özelliği ilan etmesi, deponun "boş > yanlış" kuralının ihlaliydi.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const LAYOUT = readFileSync(new URL('../landing/src/app/layout.tsx', import.meta.url), 'utf8');
const SSS = readFileSync(new URL('../landing/src/components/ui/SssMerkezi.tsx', import.meta.url), 'utf8');

/** Yorumları düşülmüş kaynak: gerekçe metni iddiayı taşımasın. */
const kod = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

test('⚠️⚠️ `SearchAction` İDDİA EDİLMİYOR (sunucu arama sonucu döndürmüyor)', () => {
  /* Geri eklemenin şartı yorumda yazılı: `/sss?q=X` SUNUCUDAN filtrelenmiş
     sonuç döndürmeli ve sayfa kendi adresini yeniden yazmamalı. İkisi
     sağlanmadan eklemek aynı Search Console hatasını geri getirir. */
  const govde = kod(LAYOUT);
  assert.ok(
    !/potentialAction/.test(govde),
    '`potentialAction` geri eklenmiş: sunucu her `q` için aynı HTML`i döndürdüğü sürece bu yanlış bir iddia.',
  );
  assert.ok(!/SearchAction/.test(govde), '`SearchAction` geri eklenmiş');
  assert.ok(!/search_term_string/.test(govde), 'arama şablonu geri eklenmiş');
});

test('⚠️⚠️ sayfa kendi adresini GEREKSİZ yere yeniden yazmıyor', () => {
  /* `searchParams.set` değeri yüzde-kodluyor, yani okuduğu değeri aynen geri
     yazsa bile adres farklılaşabiliyor (`?q={x}` → `?q=%7Bx%7D`). Google
     oluşturma sırasındaki adres değişimini yönlendirme sayıyor. */
  const govde = kod(SSS);
  assert.match(govde, /replaceState/, 'adres yazma mantığı hiç yok (arama adreslenebilirliği kaybolmuş)');
  assert.match(
    govde, /if\s*\(u\.href !== window\.location\.href\)\s*window\.history\.replaceState/,
    'adres koşulsuz yeniden yazılıyor: değişmediğinde de yazmak Google`a yönlendirme sinyali veriyor',
  );
});

test('⚠️ ŞEMADA doldurulmamış şablon yok', () => {
  /* Sınıf kuralı: doldurulmamış bir şablon (`{...}`) şemaya girerse Google onu
     GERÇEK bir adres sanıp tarar. Tek vaka değil, kalıp kollanıyor.
     ⚠️ KAPSAM `jsonLd` DİZİSİYLE SINIRLI, dosyanın tamamı DEĞİL. İlk yazımda
        tüm dosyaya bakıyordum ve JSX'teki `{children}` ifadesini şema şablonu
        sanıp yanlış alarm verdi. Nöbetçinin kapsamı, koruduğu şeyin sınırı
        kadar olmalı. */
  const govde = kod(LAYOUT);
  const bas = govde.indexOf('const jsonLd = [');
  assert.notEqual(bas, -1, '`jsonLd` dizisi bulunamadı (şema tanımı taşınmış olabilir)');
  let i = govde.indexOf('[', bas);
  let derinlik = 0;
  do {
    if (govde[i] === '[') derinlik += 1;
    else if (govde[i] === ']') derinlik -= 1;
    i += 1;
  } while (derinlik > 0 && i < govde.length);
  const sema = govde.slice(bas, i);

  const sablonlar = [...sema.matchAll(/"([^"\n]*\{[a-z_]+\}[^"\n]*)"/g)].map((m) => m[1]);
  assert.deepEqual(
    sablonlar, [],
    `Şemada doldurulmamış şablon var: ${sablonlar.join(' | ')}. Google bunu gerçek adres sanıp tarar.`,
  );
  /* Kapsamın gerçekten şemayı gördüğünü doğrula: boş bir dilim her şeyi geçirir. */
  assert.match(sema, /"@context": "https:\/\/schema\.org"/, 'şema dilimi yanlış çıkarılmış: nöbetçi boşa koşuyor');
});
