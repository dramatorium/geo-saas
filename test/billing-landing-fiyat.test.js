import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { BILLING_PACKAGES } from '../config/plans.js';

/* ——— KATALOG ↔ LANDING FİYAT EŞİTLİĞİ ———
 *
 * ⚠️⚠️ BU TESTİ SİLME. Bu projede fiyat sürüklenmesi İKİ KEZ oldu:
 *   1) 07-26'da landing ₺4.999 ilan ederken katalog ₺2.990 idi.
 *   2) 08-08'de JSON-LD "Pro ₺2.990 · Ajans ₺9.990" bildiriyordu, oysa sayfa
 *      ₺10.000-20.000 gösteriyordu — yani arama ve AI motorlarına sitede
 *      görünenin 5-7 KATI DÜŞÜK fiyat söyleniyordu.
 * İkisi de sessizce oldu: iki dosya iki ayrı kod tabanında (Express backend
 * kökte, Next landing `landing/` altında) ve kimse ikisini yan yana koymadı.
 *
 * ⚠️ NEDEN PAYLAŞILAN BİR MODÜL DEĞİL: landing ayrı bir Docker imajında
 *    derleniyor ve `config/` onun derleme bağlamında YOK. Ortak modül
 *    denemek `next build`i kırıyor. Bu yüzden çözüm paylaşım değil,
 *    DOĞRULAMA: iki kaynak ayrı kalıyor ama ayrışırsa test kırılıyor.
 *
 * ⚠️ Landing dosyasını AYRIŞTIRARAK okuyoruz (import etmiyoruz) çünkü o bir
 *    TSX modülü ve React'e bağımlı. Kırılgan görünüyor ama alternatifi yok;
 *    ayrıştırma başarısız olursa test AÇIKÇA hata veriyor, sessizce geçmiyor.
 */

const TSX = 'landing/src/components/sections/Pricing.tsx';

/** `PAKETLER` dizisinden { ad, ayl } çiftlerini çıkarır. */
function landingPaketleri() {
  const kaynak = readFileSync(new URL(`../${TSX}`, import.meta.url), 'utf8');
  const blok = kaynak.match(/const PAKETLER[^=]*=\s*\[([\s\S]*?)\n\];/);
  assert.ok(blok, `${TSX} içinde PAKETLER dizisi bulunamadı — dosya yapısı değişmiş olabilir`);

  const bulunan = [];
  const girdi = /ad:\s*"([^"]+)"[\s\S]*?ayl:\s*(null|\d+)/g;
  let m;
  while ((m = girdi.exec(blok[1])) !== null) {
    bulunan.push({ ad: m[1], ayl: m[2] === 'null' ? null : Number(m[2]) });
  }
  assert.ok(bulunan.length >= 4, `PAKETLER ayrıştırılamadı (${bulunan.length} girdi) — regex güncellenmeli`);
  return bulunan;
}

test('satılan her paket landing ile aynı ad ve fiyatı taşıyor', () => {
  const landing = landingPaketleri();

  for (const pkg of Object.values(BILLING_PACKAGES)) {
    const es = landing.find((l) => l.ad === pkg.name);
    assert.ok(
      es,
      `Katalogdaki "${pkg.name}" paketi landing'de YOK. ` +
        `Landing'deki adlar: ${landing.map((l) => l.ad).join(', ')}`,
    );
    assert.equal(
      pkg.priceTRY,
      es.ayl,
      `FİYAT SÜRÜKLENMESİ — "${pkg.name}": katalog ₺${pkg.priceTRY}, landing ₺${es.ayl}. ` +
        `İkisini birden güncelle (config/plans.js ve ${TSX}).`,
    );
  }
});

test('landing\'deki her ücretli paketin katalogda karşılığı var', () => {
  const landing = landingPaketleri();
  /* ⚠️ `ayl: 0` (Deneme) ve `ayl: null` (Ajans Ortaklığı) BİLEREK dışarıda:
     ilki ücretsiz, ikincisi teklif usulü ve self-servis satılmıyor. */
  const ucretli = landing.filter((l) => typeof l.ayl === 'number' && l.ayl > 0);
  const katalogAdlari = Object.values(BILLING_PACKAGES).map((p) => p.name);

  for (const l of ucretli) {
    assert.ok(
      katalogAdlari.includes(l.ad),
      `Landing "${l.ad}" (₺${l.ayl}) satıyor ama katalogda karşılığı YOK — ` +
        `müşteri satın alamaz. config/plans.js'e ekle.`,
    );
  }
});

/* ⚠️ `test/landing-pricing.test.js`ten DEVRALINDI. O test aynı işi yapıyordu
   ama `public/index.html`i okuyordu — 08-08 cutover'ından beri ÖLÜ bir dosya.
   Yeşil kalıyordu (ölü dosyada eski ₺2.990 duruyor) ve gerçek landing
   ₺10.000-20.000'e kayarken hiçbir şey yakalamadı. Koruma yanlış hedefe
   bakıyorsa yokluktan kötüdür: güven veriyor ama korumuyor. */
test("07-26'nın yanlış rakamları geri sızmadı", () => {
  /* ⚠️ HAM KAYNAĞA BAKMA — denendi, YANLIŞ ALARM verdi. Bu dosyanın
     yorumlarında fiyat tarihçesi yazılı ("07-26'da landing ₺4.999 ilan
     ederken katalog ₺2.990'dı"); ham metinde arayınca o tarihçeyi kusur
     sanıyor. Denetlenecek olan İLAN EDİLEN değerler, anlatılan geçmiş değil. */
  const ilanEdilen = landingPaketleri()
    .map((l) => l.ayl)
    .filter((v) => typeof v === 'number');
  for (const bayat of [4999, 1999, 45000, 8000, 2990, 9990]) {
    assert.ok(
      !ilanEdilen.includes(bayat),
      `bayat fiyat geri gelmiş: ₺${bayat} (ilan edilenler: ${ilanEdilen.join(', ')})`,
    );
  }
});

test('her paketin iyzico plan referansı için bir ortam değişkeni adı var', () => {
  for (const pkg of Object.values(BILLING_PACKAGES)) {
    assert.ok(
      pkg.iyzicoPlanRefEnv && pkg.iyzicoPlanRefEnv.startsWith('IYZICO_'),
      `"${pkg.name}" paketinde iyzicoPlanRefEnv eksik — abonelik başlatılamaz.`,
    );
  }
});
