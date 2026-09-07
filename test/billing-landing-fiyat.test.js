import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { BILLING_PACKAGES, ONE_TIME_PACKAGES, YILLIK_AY_CARPANI } from '../config/plans.js';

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

/* ⚠️ 08-10'da TAŞINDI: paket verisi `Pricing.tsx`ten `lib/paketler.ts`e
   çıkarıldı çünkü `/odeme/[paket]` sunucu bileşeni `"use client"` modülünden
   diziyi okuyamıyor (RSC sınırı). Test de yeni kaynağı okumalı — eski yolda
   kalsaydı dosya değişmediği için SESSİZCE geçmeye devam ederdi. */
const TSX = 'landing/src/lib/paketler.ts';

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
  /* ⚠️⚠️ 9990 LİSTEDEN ÇIKARILDI (2026-09-07). O sayı 08-08'de JSON-LD'nin
     yanlışlıkla ilan ettiği "Ajans ₺9.990" idi; bugün AI SEO paketinin
     KULLANICI KARARIYLA belirlenmiş gerçek fiyatı. Bayat sayı listesi bir
     güvenlik ağı, fiyat kararlarının önünde engel değil. */
  const bayatlar = [4999, 1999, 45000, 8000, 2990];

  /* ⚠️ LİSTE KENDİ KENDİNİ DENETLİYOR: bugünkü katalogda geçerli olan bir sayı
     bayat listesinde duramaz, yoksa meşru bir fiyat kararını kilitler ve
     kimse sebebini anlamaz. */
  const gecerli = new Set(Object.values(BILLING_PACKAGES).map((p) => p.priceTRY));
  const catisan = bayatlar.filter((b) => gecerli.has(b));
  assert.deepEqual(catisan, [],
    `bayat listesi bugünkü fiyatla çakışıyor: ${catisan.join(', ')}. `
    + 'O sayı artık gerçek bir fiyat; listeden çıkar.');

  for (const bayat of bayatlar) {
    assert.ok(
      !ilanEdilen.includes(bayat),
      `bayat fiyat geri gelmiş: ₺${bayat} (ilan edilenler: ${ilanEdilen.join(', ')})`,
    );
  }
});

test('her paketin İKİ iyzico plan referansı da tanımlı', () => {
  for (const pkg of Object.values(BILLING_PACKAGES)) {
    /* ⚠️ İKİSİ DE ŞART. Yalnız giriş planı olursa müşteri indirimli abone
       olur ama 3. aydan sonra taşınacağı plan yoktur; abonelik EXPIRED olup
       ödeme sessizce kesilir — panelde her şey normal görünür. */
    assert.ok(
      pkg.iyzicoGirisPlanRefEnv?.startsWith('IYZICO_'),
      `"${pkg.name}": iyzicoGirisPlanRefEnv eksik — abonelik başlatılamaz.`,
    );
    assert.ok(
      pkg.iyzicoListePlanRefEnv?.startsWith('IYZICO_'),
      `"${pkg.name}": iyzicoListePlanRefEnv eksik — indirim bitince abonelik ölür.`,
    );
    assert.notEqual(
      pkg.iyzicoGirisPlanRefEnv,
      pkg.iyzicoListePlanRefEnv,
      `"${pkg.name}": giriş ve liste planı aynı değişkene bakıyor — indirim hiç bitmez.`,
    );
  }
});

test('indirimli tutar landing\'deki %10 ile birebir', () => {
  /* ⚠️ Landing `AY_CARPAN = 0.9` ile hesaplıyor ve kartta o rakam yazıyor.
     Katalogdaki `indirimliTRY` ondan saparsa müşteri ekranda bir tutar
     görüp iyzico'da başka tutar öder — bu projede iki kez olan hata. */
  const kaynak = readFileSync(new URL(`../${TSX}`, import.meta.url), 'utf8');
  const carpan = Number(kaynak.match(/const AY_CARPAN = ([\d.]+)/)?.[1]);
  assert.ok(Number.isFinite(carpan), 'AY_CARPAN Pricing.tsx\'te bulunamadı');
  for (const pkg of Object.values(BILLING_PACKAGES)) {
    assert.equal(
      pkg.indirimliTRY,
      Math.round(pkg.priceTRY * carpan),
      `"${pkg.name}": katalog indirimli ₺${pkg.indirimliTRY}, landing ₺${Math.round(pkg.priceTRY * carpan)}`,
    );
  }
});

test('⚠️⚠️ YILLIK çarpan landing ile katalogda AYNI', () => {
  /* ⚠️⚠️ NEDEN VAR (2026-08-28 ölçümü). Landing "Yıllık plan · %20 indirim"
     satıyor ve kartın altında yıllık toplamı yazıyor; o toplam
     `landing/src/lib/paketler.ts` -> `YIL_CARPAN` ile hesaplanıyordu (9,6).
     Katalog ise `YILLIK_AY_CARPANI = 12` uyguluyordu, yani indirim YOKTU.
     Fark paket başına ₺24.000 / ₺36.000 / ₺48.000; müşteri ekranda bir tutar
     görüp gerçekte başkasını ödeyecekti.
     ⚠️ Kardeş nöbetçi (bir üstteki test) AYLIK çarpanı zaten kolluyordu;
        YILLIK ekseni kapsam dışıydı ve tam o eksende ayrışma vardı. Bu depoda
        "fiyat sürüklenmesi" üçüncü kez ısırdı.
     ⚠️ Bu test satılabilirliği DEĞİL tutarlılığı kolluyor. Yıllık paketler
        bugün panelde listelenmiyor (iyzico işlem limiti 20.000 TL, indirimli
        fiyatlar bile onun katı); gerekçe `config/plans.js` -> YILLIK_AY_CARPANI
        notunda. İlan edilen sayı ile yapısal veri yine de aynı olmak zorunda. */
  const paketlerTs = readFileSync(new URL('../landing/src/lib/paketler.ts', import.meta.url), 'utf8');
  const yilCarpan = Number(paketlerTs.match(/export const YIL_CARPAN = ([\d.]+)/)?.[1]);
  assert.ok(Number.isFinite(yilCarpan), 'YIL_CARPAN paketler.ts\'te bulunamadı');
  assert.equal(
    yilCarpan,
    YILLIK_AY_CARPANI,
    `landing yıllık çarpanı ${yilCarpan}, katalog ${YILLIK_AY_CARPANI}: `
    + 'landing SATILMAYAN bir yıllık fiyat ilan ediyor',
  );

  /* İkinci kapı: türetilen paket fiyatları gerçekten çarpanı uyguluyor mu. */
  for (const pkg of Object.values(ONE_TIME_PACKAGES)) {
    if (pkg.interval !== 'YILLIK' || !pkg.kaynakPaketId) continue;
    const kaynak = BILLING_PACKAGES[pkg.kaynakPaketId];
    assert.equal(
      pkg.priceTRY,
      Math.round(kaynak.priceTRY * YILLIK_AY_CARPANI),
      `"${pkg.id}": ₺${pkg.priceTRY}, çarpandan çıkan ₺${Math.round(kaynak.priceTRY * YILLIK_AY_CARPANI)}`,
    );
  }
});

/* ——— GÖSTERİLEN TUTAR = ÖDENECEK TUTAR ———
 *
 * ⚠️⚠️ NEDEN VAR (2026-09-07, canlıda görüldü). Fiyat kartındaki sayaç
 *    titreşimi engellemek için 50'ye yuvarlıyordu ve DURDUĞU yerde de
 *    yuvarlıyordu. Liste fiyatı 9.999'a inince %10 indirim 8.999 oldu ve kart
 *    ₺9.000 gösterdi: ödenecek tutardan 1 TL fazlası. `Pricing.tsx`in kendi
 *    notu bunu uyarıyordu ("yeni hedeflerin hepsi adıma tam bölünmeli") ama
 *    hiçbir test koşulu ölçmüyordu, o yüzden fiyat kararı sessizce bozdu.
 *
 * ⚠️ Bu depoda fiyat sürüklenmesi ÜÇ kez oldu ve üçü de sessizdi; bu dosyanın
 *    başındaki nota bak.
 */
test('⚠️⚠️ karttaki indirimli tutar katalogla BİREBİR (sayaç yuvarlaması yutmuyor)', () => {
  /* ⚠️ İKİ AYRI DOSYA: çarpan katalog listesinde (`lib/paketler.ts`), sayaç
     ise bileşende (`sections/Pricing.tsx`). İlk yazımda ikisi de `TSX`ten
     okunuyordu ve adım hiç bulunamıyordu. */
  const tsx = readFileSync(new URL(`../${TSX}`, import.meta.url), 'utf8');
  const bilesen = readFileSync(
    new URL('../landing/src/components/sections/Pricing.tsx', import.meta.url), 'utf8',
  );
  const carpan = Number(tsx.match(/const AY_CARPAN = ([\d.]+)/)?.[1]);
  assert.ok(Number.isFinite(carpan), 'AY_CARPAN bulunamadı');

  /* Sayacın adımı: son kare bu adıma yuvarlanırsa gösterilen tutar kayar. */
  const adim = Number(bilesen.match(/Math\.round\(v \/ (\d+)\)/)?.[1]);
  assert.ok(Number.isFinite(adim), 'sayaç adımı okunamadı: desen değişmiş olabilir');

  /* ⚠️ İKİ KABUL EDİLEBİLİR DURUM VAR ve ikisi de ölçülüyor:
       (a) sayaç son karede TAM değere oturuyor (bugünkü çözüm), ya da
       (b) her hedef adıma tam bölünüyor (eski koşul).
     Biri bile sağlanmıyorsa kart ödenmeyecek bir tutar gösterir. */
  const sonKareKesin = /Math\.abs\(hedef - v\) < \d+\)\s*return TL\(hedef\)/.test(bilesen);

  for (const pkg of Object.values(BILLING_PACKAGES)) {
    const gosterilen = Math.round(pkg.priceTRY * carpan);
    assert.equal(gosterilen, pkg.indirimliTRY,
      `${pkg.id}: kartın hesapladığı ${gosterilen}, katalog ${pkg.indirimliTRY}`);
    if (!sonKareKesin) {
      assert.equal(Math.round(gosterilen / adim) * adim, gosterilen,
        `${pkg.id}: indirimli tutar (${gosterilen}) sayaç adımına (${adim}) tam bölünmüyor ve `
        + 'sayaç son karede tam değere oturmuyor: kart ödenmeyecek bir tutar gösterir.');
    }
  }
});
