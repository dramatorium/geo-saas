/**
 * GÖRÜNEN FİYAT KARTI = KATALOG.
 *
 * ⚠️⚠️ NEDEN VAR (2026-10-10 bulgusu). `test/billing-landing-fiyat.test.js`
 *    fiyat sürüklenmesini kolluyordu ama baktığı dosya
 *    `landing/src/lib/paketler.ts` ve `sections/Pricing.tsx`; ana sayfa
 *    2026-07'deki maket geçişinden beri bunları ÇİZMİYOR. Ziyaretçinin
 *    gördüğü rakamlar `components/landing/YeniLanding.tsx` içinde ELLE
 *    yazılı ve onları hiçbir nöbetçi katalogla karşılaştırmıyordu.
 *    Yani deponun iki kez ısırıldığı hata sınıfı (ekranda bir tutar,
 *    tahsilatta başka tutar) tam da görünen yüzeyde açıkta duruyordu.
 *
 * ⚠️ KART İLE PAKETİ EŞLEŞTİREN ŞEY KARTIN ADI DEĞİL, CTA'DAKİ KİMLİK
 *    (`?paket=<id>`). Kart adları katalog adlarından bilerek ayrı
 *    ("Büyüme" / "SEO + AI SEO Paketi"); ada göre eşleştiren bir test ilk
 *    yeniden adlandırmada sessizce hiçbir kartı denetlemez hâle gelirdi.
 *
 * ⚠️ `data-liste` ve `data-ayl` İKİSİ DE LİSTE FİYATI. İndirimli tutar
 *    markup'ta yazmıyor, `maket/fiyat.js` onu `data-ayl`den hesaplıyor;
 *    SSR metni o hesabın sonucuyla aynı olmak zorunda, yoksa sayfa
 *    açılışında rakam zıplar.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { BILLING_PACKAGES } from '../config/plans.js';

const TSX = 'landing/src/components/landing/YeniLanding.tsx';
const KART_JS = 'landing/public/maket/fiyat.js';
const kaynak = readFileSync(new URL(`../${TSX}`, import.meta.url), 'utf8');
const fiyatJs = readFileSync(new URL(`../${KART_JS}`, import.meta.url), 'utf8');

/** `₺9.000` -> 9000. Ayırıcı tr-TR noktası. */
function sayi(metin) {
  return Number(String(metin).replace(/[^\d]/g, ''));
}

/** Her `<article className="fkart">` bloğunu ayrı ayrı çıkarır. */
function kartlar() {
  const parcalar = kaynak.split('<article className="fkart');
  return parcalar.slice(1).map((p) => p.slice(0, p.indexOf('</article>')));
}

/** CTA'sında `?paket=<id>` taşıyan kartlar: katalogla eşleşenler bunlar. */
function paketliKartlar() {
  const out = [];
  for (const kart of kartlar()) {
    const id = kart.match(/\?paket=([a-z0-9-]+)/)?.[1];
    if (!id) continue;
    out.push({
      id,
      liste: sayi(kart.match(/data-liste="(\d*)"/)?.[1] || ''),
      ayl: sayi(kart.match(/data-ayl="(\d*)"/)?.[1] || ''),
      tutarMetni: kart.match(/className="fkart-tutar"[^>]*>([^<]*)</)?.[1] ?? '',
    });
  }
  return out;
}

test('⚠️⚠️ en az bir ücretli kart denetleniyor (ayrıştırıcı sessizce boşalmasın)', () => {
  /* Ayrıştırıcı markup değişince hiçbir kart bulamaz ve test "hepsi geçti"
     derdi. Bu depoda kendi kendini ölçen yeşil iddia daha önce çıktı. */
  assert.ok(paketliKartlar().length >= 2,
    'fiyat kartları ayrıştırılamadı: seçiciler markup ile uyuşmuyor');
});

test('⚠️⚠️ kartın liste fiyatı katalogdaki `priceTRY` ile AYNI', () => {
  for (const k of paketliKartlar()) {
    const pkg = BILLING_PACKAGES[k.id];
    assert.ok(pkg, `kartın CTA'sı "${k.id}" diyor ama katalogda böyle bir paket yok`);
    assert.equal(k.liste, pkg.priceTRY,
      `FİYAT SÜRÜKLENMESİ — "${pkg.name}": kart data-liste=${k.liste}, katalog ${pkg.priceTRY}`);
    assert.equal(k.ayl, pkg.priceTRY,
      `FİYAT SÜRÜKLENMESİ — "${pkg.name}": kart data-ayl=${k.ayl}, katalog ${pkg.priceTRY}`);
  }
});

test('⚠️⚠️ kartta GÖRÜNEN tutar katalogdaki `indirimliTRY` ile AYNI', () => {
  /* Müşteri bu rakamı okuyup karar veriyor; makbuz ve Ads dönüşüm değeri
     `indirimliTRY`den geliyor. İkisi ayrışırsa ekranda bir tutar görüp
     başka tutar ödüyor. */
  for (const k of paketliKartlar()) {
    const pkg = BILLING_PACKAGES[k.id];
    assert.equal(sayi(k.tutarMetni), pkg.indirimliTRY,
      `"${pkg.name}": kartta "${k.tutarMetni}" yazıyor, katalog indirimli ₺${pkg.indirimliTRY}`);
  }
});

test('⚠️⚠️ ₺100 ALTI FİYATTA İNDİRİM OLAMAZ (fiyat.js o dalda indirim uygulamıyor)', () => {
  /* `maket/fiyat.js`: `hedef = ayl < 100 ? ayl : Math.round(ayl * 0.9)`.
     Yani liste ₺100'ün altındaysa kartta LİSTE fiyatı yazılıyor. Katalog o
     pakette indirimli bir tutar tutuyorsa kart bir şey, makbuz başka şey
     söyler. Sembolik test fiyatları (₺1) tam bu dala düşüyor. */
  assert.match(fiyatJs, /ayl < 100 \? ayl :/,
    'fiyat.js eşiği değişmiş: bu iddianın dayanağı kalktı, kuralı yeniden yaz');
  for (const k of paketliKartlar()) {
    const pkg = BILLING_PACKAGES[k.id];
    if (pkg.priceTRY >= 100) continue;
    assert.equal(pkg.indirimliTRY, pkg.priceTRY,
      `"${pkg.name}" ₺${pkg.priceTRY} (<100) ama katalog indirimli ₺${pkg.indirimliTRY}: `
      + 'kart listeyi yazar, makbuz indirimliyi alır');
  }
});
