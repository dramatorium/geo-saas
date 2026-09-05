/**
 * ÜRETKEN ARAYÜZ — KAPALI BİLEŞEN SÖZLÜĞÜ ve KATI DOĞRULAYICI.
 *
 * ⚠️⚠️⚠️ MODEL HTML YAZMIYOR, SÖZLÜKTEN SEÇİYOR. "Üretken arayüz" denince akla
 *    gelen şey (modelin HTML/JSX üretip ekranda çalıştırılması) bu üründe
 *    YAPILAMAZ: model çıktısı doğrudan HTML olamaz, bu deponun temel
 *    değişmezlerinden biri. Burada olan şey farklı: BİZİM yazdığımız sabit bir
 *    bileşen sözlüğü var, üretici taraf yalnız o sözlükten bir DÜZEN seçiyor ve
 *    metin dolduruyor. Sözlükte olmayan hiçbir şey ekrana çıkamaz.
 *
 * ⚠️⚠️ BEYAZ LİSTE, KARA LİSTE DEĞİL. Bilinmeyen bileşen ATILIYOR; "tehlikeli
 *    olanları ele" yaklaşımı, yarın eklenecek bir alanı sessizce geçirirdi.
 *
 * ⚠️⚠️ ATILAN DÜĞÜM SESSİZ DEĞİL. `atilan` sayısı dışarı veriliyor: ekranda
 *    eksik bir kart varsa sebebinin görünmesi gerekiyor, yoksa "veri yok" diye
 *    okunur.
 *
 * ⚠️⚠️ EYLEMLER AD, URL DEĞİL. Bir düğme `{ eylem: 'cuzdaniAc' }` diyebilir;
 *    `{ href: '...' }` ya da `{ onclick: '...' }` DİYEMEZ. Panelin hangi adın
 *    ne yaptığını bilmesi, üreticinin keyfi bir hedefe yönlendirmesinden
 *    (açık yönlendirme, `javascript:`) yapısal olarak güvenli.
 *
 * ⚠️ DERİNLİK VE DÜĞÜM TAVANI: derin iç içe bir düzen, tarayıcıda çizim
 *    sırasında kilitlenmeye yol açabilir. Tavan aşılırsa kırpılıyor ve
 *    kırpıldığı söyleniyor.
 */

/** Bileşen sözlüğü. Her anahtar, panelin ÇİZMEYİ BİLDİĞİ bir bileşen. */
export const BILESENLER = Object.freeze({
  baslik: { alanlar: ['metin'], cocuk: false },
  paragraf: { alanlar: ['metin'], cocuk: false },
  /* `ton` yalnız sabit sözlükten; serbest renk/sınıf kabul edilmiyor. */
  rozet: { alanlar: ['metin', 'ton'], cocuk: false },
  olcum: { alanlar: ['etiket', 'deger', 'not'], cocuk: false },
  liste: { alanlar: ['maddeler'], cocuk: false },
  kart: { alanlar: ['baslik'], cocuk: true },
  dugme: { alanlar: ['metin', 'eylem', 'ton'], cocuk: false },
  uyari: { alanlar: ['metin', 'ton'], cocuk: false },
});

/** İzinli ton adları. Serbest renk YOK: tema panelin işi. */
export const TONLAR = Object.freeze(['notr', 'iyi', 'uyari', 'kotu']);

/**
 * İzinli eylem adları.
 *
 * ⚠️⚠️ BU LİSTE PANELİN BİLDİĞİ EYLEMLERLE BİREBİR OLMALI. Listede olup panelde
 *    karşılığı olmayan bir ad, tıklanınca hiçbir şey yapmayan bir düğme demek;
 *    panelde olup burada olmayan bir ad ise üreticinin asla öneremeyeceği bir
 *    eylem. Nöbetçi ikisini karşılaştırıyor.
 */
export const EYLEMLER = Object.freeze([
  'onaylariAc', 'ozOnarimTara',
]);
/* ⚠️⚠️ BU LİSTE KISA ve KISA KALMALI. İlk yazımda `komutaAc` ve `cuzdanAc` da
   vardı; ikisi de GERÇEKTE HİÇBİR ŞEY YAPMIYORDU:
     · `cuzdanAc` — cüzdanın ayrı bir ekranı yok, kullanıcıyı komuta ekranına
       yollamak olmayan bir ekranı varmış gibi göstermekti.
     · `komutaAc` — üretken görünüm zaten komuta ekranında çiziliyor; bulunduğun
       ekrana götüren düğme anlamsız. (Ayrıca panelin yönlendirmesi `ovSwitch`
       iç içe tanımlı, yani dışarıdan çağrılamıyor; ilk yazımda var olmayan bir
       `go()` fonksiyonuna dayanmıştım ve nöbetçi bunu yakaladı.)
   ⚠️ Yeni eylem, ancak panelde gerçekten çalışan bir karşılığı yazıldıktan
      SONRA buraya eklenir; nöbetçi ikisinin ayrışmasına izin vermiyor. */

export const TAVANLAR = Object.freeze({ derinlik: 3, dugum: 60, metin: 400, madde: 12 });

function metin(v, tavan = TAVANLAR.metin) {
  if (typeof v !== 'string') return null;
  const t = v.replace(/\s+/g, ' ').trim();
  return t ? t.slice(0, tavan) : null;
}

/**
 * Bir görünüm ağacını doğrular ve TEMİZLENMİŞ kopyasını döndürür.
 *
 * @returns {{gorunum: Array, atilan: number, kirpildi: boolean}}
 */
export function gorunumuDogrula(dugumler, { derinlik = 0, sayac = { n: 0, atilan: 0, kirpildi: false } } = {}) {
  const cikti = [];
  if (!Array.isArray(dugumler)) return { gorunum: [], atilan: 1, kirpildi: false };

  for (const ham of dugumler) {
    if (sayac.n >= TAVANLAR.dugum) { sayac.kirpildi = true; break; }
    const tur = ham && typeof ham === 'object' ? ham.tur : null;
    const sema = typeof tur === 'string' ? BILESENLER[tur] : null;
    if (!sema) { sayac.atilan += 1; continue; }

    const dugum = { tur };
    let gecerli = false;

    for (const alan of sema.alanlar) {
      if (alan === 'maddeler') {
        const liste = Array.isArray(ham.maddeler)
          ? ham.maddeler.map((m) => metin(m)).filter(Boolean).slice(0, TAVANLAR.madde)
          : [];
        if (liste.length) { dugum.maddeler = liste; gecerli = true; }
        continue;
      }
      if (alan === 'ton') {
        /* ⚠️ BİLİNMEYEN TON SESSİZCE 'notr' OLUYOR, düğüm atılmıyor: ton
           kozmetik ve yüzünden bir uyarının hiç görünmemesi daha kötü. */
        dugum.ton = TONLAR.includes(ham.ton) ? ham.ton : 'notr';
        continue;
      }
      if (alan === 'eylem') {
        if (EYLEMLER.includes(ham.eylem)) dugum.eylem = ham.eylem;
        continue;
      }
      const deger = metin(ham[alan]);
      if (deger) { dugum[alan] = deger; gecerli = true; }
    }

    /* ⚠️ DÜĞME EYLEMSİZ ÇİZİLMİYOR: hiçbir şey yapmayan bir düğme, kullanıcıya
       olmayan bir yetenek gösterir. */
    if (tur === 'dugme' && !dugum.eylem) { sayac.atilan += 1; continue; }

    if (sema.cocuk) {
      if (derinlik + 1 >= TAVANLAR.derinlik) {
        sayac.kirpildi = true;
      } else {
        const alt = gorunumuDogrula(ham.cocuklar, { derinlik: derinlik + 1, sayac });
        if (alt.gorunum.length) { dugum.cocuklar = alt.gorunum; gecerli = true; }
      }
    }

    if (!gecerli) { sayac.atilan += 1; continue; }
    sayac.n += 1;
    cikti.push(dugum);
  }

  return { gorunum: cikti, atilan: sayac.atilan, kirpildi: sayac.kirpildi };
}

export default { gorunumuDogrula, BILESENLER, TONLAR, EYLEMLER, TAVANLAR };
