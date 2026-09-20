/**
 * DOKUNMA HEDEFİ EŞİĞİ: ETKİLEŞİMLİ HİÇBİR ÖĞE 44px'İN ALTINA İNMEZ.
 *
 * KRİTİK: FITTS YASASI. Bir hedefe varma süresi hedefin BÜYÜKLÜĞÜ ve
 *    UZAKLIĞIYLA belirlenir. Küçük hedef her denemede daha fazla nişan alma,
 *    daha fazla ıskalama ve mobilde yanlış düğmeye basma demek. 44px,
 *    parmak temas alanının pratik alt sınırı (iOS kılavuzu 44pt).
 *    WCAG 2.5.8'in 24px'i MUTLAK alt sınır, hedef değil.
 *
 * ⚠️⚠️ TETİKLEYİCİ (2026-09-21 taraması): panelde ALTI kural eşiğin altındaydı
 *    ve altısı da etkileşimliydi:
 *      .dashboard-primary-action 42 · .dashboard-field 43 ·
 *      .tenant-actions .dbtn 36 · .tenant-profile-body input/textarea 42 ·
 *      .tenant-tabs .tab 42, MOBİLDE 39.
 *    En kötüsü sonuncusuydu: en çok parmakla kullanılan yüzeyde en küçük
 *    hedef. Hepsi 44'e çıkarıldı.
 *
 * ⚠️ TEST SAYIYI TARIYOR, TARAYICI ÖLÇMÜYOR (süit hermetik). Yani gerçek
 *    render yüksekliğini değil, YAZILI KURALI kolluyor. Bir öğe `min-height`
 *    yerine `padding` ile büyütülüyorsa bu test onu göremez; bu bilinçli bir
 *    sınır, çünkü alternatifi tarayıcı çalıştırmak.
 *
 * ⚠️ ETKİLEŞİMSİZ ÖLÇÜLER MUAF. Her küçük sayıyı 44'e çıkarmak düzeni şişirir;
 *    kural yalnız DOKUNULAN şeyler için. Muafiyet listesi aşağıda ve her
 *    satırın gerekçesi yazılı; listeye ekleme yapacaksan öğenin gerçekten
 *    tıklanmadığını doğrula.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const APP = readFileSync(new URL('../public/app.html', import.meta.url), 'utf8');

/* Etkileşimsiz oldukları için eşiğin dışında kalan seçiciler.
   · `.okp .kpi .foot` — KPI kartının alt METİN satırı, tıklanmıyor. */
const MUAF = ['.kpi .foot'];

/** `min-height: NNpx` geçen her kuralı, seçicisiyle birlikte çıkarır. */
function kurallar() {
  const out = [];
  const re = /min-height:\s*(\d+)px/g;
  let m;
  while ((m = re.exec(APP))) {
    const deger = Number(m[1]);
    /* Kuralın seçicisi: geriye doğru en yakın `{`den önceki metin. */
    const oncesi = APP.slice(Math.max(0, m.index - 400), m.index);
    const suslu = oncesi.lastIndexOf('{');
    const secici = suslu > -1
      ? oncesi.slice(Math.max(0, oncesi.lastIndexOf('\n', suslu) + 1), suslu).trim()
      : '(bilinmiyor)';
    out.push({ deger, secici, konum: m.index });
  }
  return out;
}

test('⚠️⚠️ panelde etkileşimli hiçbir öğe 44px altında değil', () => {
  const kucukler = kurallar()
    .filter((k) => k.deger < 44)
    .filter((k) => !MUAF.some((muaf) => k.secici.includes(muaf)));

  assert.deepEqual(
    kucukler.map((k) => `${k.secici} -> ${k.deger}px`), [],
    'Dokunma hedefi 44px\'in altında. Parmakla kullanılan bir yüzeyde küçük '
    + 'hedef, her denemede daha fazla ıskalama demek (Fitts). Öğe gerçekten '
    + 'tıklanmıyorsa testin başındaki MUAF listesine gerekçesiyle ekle.',
  );
});

test('⚠️ eşik gerçekten kullanılıyor (kural ölü değil)', () => {
  /* Bütün `min-height` kurallarının silinmesi de bu testi yeşil yapardı.
     En az birkaç tanesinin 44 olduğunu ayrıca kolluyoruz. */
  const kirkDort = kurallar().filter((k) => k.deger === 44).length;
  assert.ok(
    kirkDort >= 5,
    `44px kuralı yalnız ${kirkDort} yerde geçiyor; eşik uygulanmıyor olabilir.`,
  );
});

test('⚠️ eşik NEDEN 44 olduğu dosyada yazılı', () => {
  /* Sayının kendisi kadar gerekçesi de önemli: bir sonraki tur "45 olsa ne
     olur" diye sormasın, Fitts ve iOS kılavuzu notta duruyor. */
  assert.match(
    APP, /DOKUNMA HEDEFI ESIGI: 44px/,
    'Eşiğin gerekçe notu silinmiş; sayı kaynaksız kalıyor.',
  );
});
