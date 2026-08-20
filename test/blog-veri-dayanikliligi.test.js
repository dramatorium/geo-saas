/**
 * BLOG VERİSİ: "gelmedi" ile "yok" AYRI OLMAK ZORUNDA.
 *
 * ⚠️⚠️ NEDEN VAR (08-20, CANLIDA OLDU). Yazı güncellendikten sonra `/blog`
 *    yeniden üretildi, o anki tek çekim boş döndü ve Next BOŞ RENDER'I
 *    ÖNBELLEĞE ALDI: yedi yazı yayındayken liste sayfası "İlk yazı
 *    hazırlanıyor" diyordu. Yani okunamayan bir liste, YAZI OLMADIĞI iddiasına
 *    dönüşmüştü ve sayfanın kendi yorumu tam da bunun ne kadar kötü göründüğünü
 *    yazıyor ("üç ay güncellenmeyen bir blog, hiç olmayan bloktan daha kötü").
 *    Aynı sınıf tekil yazıda daha da sertti: geçici kesinti YAYINDAKİ bir yazıyı
 *    404'e çeviriyor ve Next o 404'ü önbelleğe alıyordu.
 *
 * Bu deponun tekrar eden hata sınıfı: veri yokluğunu ölçüm gibi sunmak.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const oku = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const VERI = oku('landing/src/lib/blogVerisi.ts');
const LISTE = oku('landing/src/app/blog/page.tsx');
const YAZI = oku('landing/src/app/blog/[dilim]/page.tsx');

test('⚠️⚠️ çekim ÜÇ sonuç döndürüyor: ok · yok · hata', () => {
  assert.match(VERI, /durum: "ok"/, 'başarı durumu yok');
  assert.match(VERI, /durum: "yok"/, '404 ile hata ayrışmıyor');
  assert.match(VERI, /durum: "hata"/, 'hata durumu yok');
  assert.match(VERI, /yanit\.status === 404/, 'sunucunun 404`ü ayırt edilmiyor');
});

test('⚠️ geçici kesinti BİR KEZ tekrar deneniyor (yok ise denenmiyor)', () => {
  /* Kesinti genelde saniyeler sürüyor; tek deneme bu sınıfın çoğunu açık
     bırakıyordu. `yok` tekrar denenmemeli: sunucu net cevap verdi. */
  assert.match(VERI, /if \(ilk\.durum !== "hata"\) return ilk;/, 'her durumda tekrar deneniyor ya da hiç denenmiyor');
  assert.match(VERI, /cache: "no-store"/, 'tekrar denemesi önbellekten dönebilir');
});

test('⚠️⚠️ LİSTE: "alınamadı" ile "henüz yazı yok" AYRI cümle', () => {
  assert.match(VERI, /blogListesi\(\): Promise<\{ yazilar: BlogOzet\[\]; hata: boolean \}>/, 'liste hatayı bildirmiyor');
  assert.match(LISTE, /const \{ yazilar, hata \} = await blogListesi\(\)/, 'sayfa hatayı okumuyor');
  assert.match(LISTE, /Yazı listesi şu anda alınamadı/, 'hata dalında yine "yazı yok" deniyor');
  assert.match(LISTE, /İlk yazı hazırlanıyor/, 'gerçek boş durum cümlesi kaybolmuş');
});

test('⚠️⚠️ TEKİL YAZI: ulaşılamayan yazı 404 DEĞİL', () => {
  /* `notFound()` çağırmak yayındaki yazıyı "yok" ilan eder ve Next o 404`ü
     önbelleğe alır. Fırlatınca ISR son iyi kopyayı korur ve yeniden dener. */
  assert.match(YAZI, /if \(hata\) throw new Error/, 'kesintide notFound() çağrılıyor olabilir');
  const at = YAZI.indexOf('if (hata) throw new Error');
  const notFoundAt = YAZI.indexOf('if (!y) notFound();');
  assert.ok(at !== -1 && notFoundAt > at, 'hata kapısı notFound`dan sonra geliyor');
});

test('⚠️ site haritası hatayı BİLEREK yok sayıyor (eksik girdi > kırık sayfa)', () => {
  const sm = oku('landing/src/app/sitemap.ts');
  assert.match(sm, /const \{ yazilar \} = await blogListesi\(\)/, 'site haritası yeni şekle uymuyor');
  assert.ok(!/throw/.test(sm.slice(sm.indexOf('export default async function sitemap'))),
    'site haritası hatada kırılıyor: eksik girdiyle ayakta kalmalı');
});
