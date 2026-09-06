/**
 * ÜRETKEN ARAYÜZ: KAPALI BİLEŞEN SÖZLÜĞÜ ve KATI DOĞRULAYICI.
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
 *
 * ─────────────── SAYI TAŞIYAN BİLEŞENLER (tablo/grafik/karşılaştırma) ───────
 *
 * ⚠️⚠️⚠️ SAYI UYDURULMUYOR. Bu bölümün tek kuralı bu. Ölçülemeyen nokta `null`
 *    kalır ve çizimde ATLANIR; ASLA 0 olarak çizilmez. 0 çizmek bir eğilim
 *    gösterir ("dibe vurdu"), oysa elde o noktada hiçbir ölçüm yok. Eksik
 *    noktalar SAYILIYOR ve panel kaç tane olduğunu yazıyor.
 *
 * ⚠️⚠️ ÖLÇEK EN BÜYÜĞE GÖRE ve TABANI SIFIR. En küçüğe göre (min-max)
 *    normalleştirme 1000 -> 1001 değişimini uçurum gibi gösterirdi; bu, veriyi
 *    değiştirmeden yalan söylemenin en kolay yolu. Sıfır tabanlı ölçekte küçük
 *    değişim küçük görünür, çünkü küçüktür.
 *
 * ⚠️⚠️ NEGATİF DEĞER REDDEDİLİYOR. Bu sözlükte negatif eksen YOK: bir çubuğun
 *    genişliği ya da bir çizginin yüksekliği işareti taşıyamaz. Negatif noktayı
 *    "eksik" sayıp atlamak daha kötü olurdu, çünkü o değer ölçüldü; okuyucu
 *    "ölçülemedi" diye okurdu. Bu yüzden bileşenin TAMAMI reddediliyor ve
 *    `atilan` sayılıyor.
 *
 * ⚠️⚠️ BUGÜN BU BEŞ BİLEŞENİ ÜRETEN KİMSE YOK ve bu bilerek böyle. Sözlükte
 *    tanımlılar, panel çizmeyi biliyor, doğrulayıcı ve nöbetçiler yerinde; ama
 *    tek gerçek üretici hâlâ `services/selfheal/tarama.js` ve o yalnız eski
 *    sekiz bileşeni kullanıyor. Yani müşteri bugün ekranda tablo ya da grafik
 *    GÖRMÜYOR. "Kod pakette var" ile "kod çağrılıyor" bu depoda üç kez
 *    karıştırıldı; bu not o karışıklığı baştan kapatıyor. İlk üreticiyi yazan
 *    kişi `taramaGorunumu` gibi bir fonksiyonda `{ tur: 'tablo', ... }`
 *    döndürmeye başladığı anda ekranda çıkar, panel tarafında yapılacak iş yok.
 *
 * ⚠️⚠️ SIFIR PAYDADA YÜZDE HESAPLANMIYOR. `(sonraki - onceki) / onceki` payda
 *    sıfırken `Infinity`, `-Infinity` ya da `NaN` üretir; bunları ekrana basmak
 *    ya da 0 saymak iki ayrı yalan olurdu. Bu durumda yüzde `null` ve yanında
 *    "hesaplanamaz" notu duruyor. Negatif payda da aynı kapıdan geçiyor: taban
 *    negatifken yüzdenin İŞARETİ ters döner ve "büyüdü" diye okunur.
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
  /* Satır/sütun tablosu. Sayısal sütunlar BURADA işaretleniyor, panelde değil:
     hizalama kararı verinin şekline bağlı ve o şekli yalnız doğrulayıcı görüyor. */
  tablo: { alanlar: ['baslik', 'not', 'basliklar', 'satirlar'], cocuk: false },
  /* Yatay çubuk. Panel bunu `<div>` genişliğiyle çiziyor; SVG/canvas YOK. */
  sutunGrafik: { alanlar: ['baslik', 'birim', 'seri'], cocuk: false },
  /* Küçük çizgi. Oranlar burada hesaplanıyor, panel yalnız çiziyor. */
  zamanSerisi: { alanlar: ['baslik', 'birim', 'noktalar'], cocuk: false },
  /* Önce/sonra. Fark ve yüzde BURADA hesaplanıyor (gerekçe dosya başında). */
  karsilastirma: {
    alanlar: ['etiket', 'birim', 'oncekiEtiket', 'sonrakiEtiket', 'onceki', 'sonraki', 'iyiYon'],
    cocuk: false,
  },
  /* "Veri yok" ile "ölçülemedi" AYRI iki durum; birleştirilmesi yasak. */
  bosDurum: { alanlar: ['baslik', 'sebep', 'aciklama'], cocuk: false },
});

/** İzinli ton adları. Serbest renk YOK: tema panelin işi. */
export const TONLAR = Object.freeze(['notr', 'iyi', 'uyari', 'kotu']);

/**
 * Boş durumun SEBEBİ. İki değer ve ikisi AYRI ŞEY.
 *
 * ⚠️⚠️ `veriYok` = ölçtük, o aralıkta hiçbir kayıt yoktu.
 *    `olculemedi` = ölçemedik; orada kayıt olabilir de olmayabilir de.
 *    İkisini tek bir "boş" durumuna indirmek, çalışmayan bir ölçümü "temiz
 *    sonuç" diye okutur. Bu yüzden `ton` gibi davranılmıyor: BİLİNMEYEN SEBEP
 *    VARSAYILANA DÜŞMÜYOR, düğümün tamamı reddediliyor. Ton kozmetik, sebep
 *    ise iddianın kendisi.
 */
export const BOS_SEBEPLER = Object.freeze(['veriYok', 'olculemedi']);

/**
 * Karşılaştırmada "iyi olan yön".
 *
 * ⚠️⚠️ ARTIŞ HER ZAMAN İYİ DEĞİL: hata sayısının artması kötü, anılma oranının
 *    artması iyi. Bu yüzden yön KENDİLİĞİNDEN renklenmiyor; üretici hangi yönün
 *    iyi olduğunu SÖYLEMEK zorunda, söylemezse renk verilmiyor. Otomatik
 *    "yeşil = yukarı" kuralı, yarısı yanlış olan bir görsel iddia olurdu.
 */
export const YONLER = Object.freeze(['artis', 'azalis']);

/** Yüzde neden hesaplanamadı. Panel bunları SABİT cümlelere çeviriyor. */
export const YUZDE_NOTLARI = Object.freeze(['hesaplanamaz', 'olculemedi']);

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
     · `cuzdanAc`: cüzdanın ayrı bir ekranı yok, kullanıcıyı komuta ekranına
       yollamak olmayan bir ekranı varmış gibi göstermekti.
     · `komutaAc`: üretken görünüm zaten komuta ekranında çiziliyor; bulunduğun
       ekrana götüren düğme anlamsız. (Ayrıca panelin yönlendirmesi `ovSwitch`
       iç içe tanımlı, yani dışarıdan çağrılamıyor; ilk yazımda var olmayan bir
       `go()` fonksiyonuna dayanmıştım ve nöbetçi bunu yakaladı.)
   ⚠️ Yeni eylem, ancak panelde gerçekten çalışan bir karşılığı yazıldıktan
      SONRA buraya eklenir; nöbetçi ikisinin ayrışmasına izin vermiyor. */

export const TAVANLAR = Object.freeze({
  derinlik: 3,
  dugum: 60,
  metin: 400,
  madde: 12,
  /* Tablo: satır ve sütun ayrı tavanlı. 20x6, telefonda yatay kaydırmayla
     okunabilen en büyük tablo (390 px genişlikte ölçüldü). */
  satir: 20,
  sutun: 6,
  hucreMetin: 48,
  /* ⚠️⚠️ TOPLAM HÜCRE BÜTÇESİ, düğüm tavanının YERİNE değil YANINDA.
     `dugum: 60` bir tabloyu TEK düğüm sayıyor, oysa 20x6 tablo tarayıcıda
     120+ öğe demek. 60 tablo x 126 öğe = 7.560 öğe; tarayıcı çizim sırasında
     donar. Bütçe tüm ağaç için ortak ve aşılınca satır kırpılıp söyleniyor. */
  toplamHucre: 400,
  /* Çubuk grafik: 12'den fazla çubuk zaten okunmuyor, liste daha iyi. */
  cubuk: 12,
  /* Zaman serisi: 60 nokta (saatlik 2,5 gün ya da günlük 2 ay). */
  nokta: 60,
  kisaEtiket: 24,
  birim: 16,
});

/**
 * Alanına özel metin tavanları.
 *
 * ⚠️ MEVCUT ALANLARIN TAVANI DEĞİŞTİRİLMEDİ. `olcum.etiket` bugün 400 karakter
 *    kabul ediyor ve bunu daraltmak, çalışan bir üreticinin çıktısını sessizce
 *    kırpardı. Yalnız YENİ alanlar kendi tavanını taşıyor.
 */
const OZEL_TAVAN = Object.freeze({
  birim: TAVANLAR.birim,
  oncekiEtiket: TAVANLAR.kisaEtiket,
  sonrakiEtiket: TAVANLAR.kisaEtiket,
});

/** Doğrulayıcının kendi hesapladığı, üreticiden ALINMAYAN alanlar. */
const HESAPLANAN_ALANLAR = Object.freeze([
  'basliklar', 'satirlar', 'seri', 'noktalar', 'onceki', 'sonraki', 'sebep', 'iyiYon',
]);

function metin(v, tavan = TAVANLAR.metin) {
  if (typeof v !== 'string') return null;
  const t = v.replace(/\s+/g, ' ').trim();
  return t ? t.slice(0, tavan) : null;
}

/**
 * Bir değeri SAYIYA zorlar; olmuyorsa `null` (yani "ölçülemedi").
 *
 * ⚠️⚠️ `Number()` DOĞRUDAN KULLANILMIYOR: `Number([])` 0, `Number(true)` 1,
 *    `Number('  ')` 0 döndürür. Üçü de yoktan sayı üretmek olurdu ve tam olarak
 *    bu dosyanın yasakladığı şey.
 * ⚠️ VİRGÜLLÜ DİZE REDDEDİLİYOR, TAHMİN EDİLMİYOR: "1,500" Türkçe okumada 1,5,
 *    İngilizce okumada 1500. Yanlış tarafı seçmek uydurma sayıdır; doğrusu
 *    "ölçülemedi" demek ve eksik olarak saymak.
 */
const SAYI_DESENI = /^-?\d+(?:\.\d+)?$/;
export function sayi(v) {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (typeof v === 'string') {
    const t = v.trim();
    if (SAYI_DESENI.test(t)) {
      const n = Number(t);
      return Number.isFinite(n) ? n : null;
    }
  }
  return null;
}

/**
 * Sayıyı ekranda yazılacak metne çevirir.
 *
 * ⚠️ `toLocaleString` KULLANILMIYOR: çıktısı çalışma ortamının ICU verisine
 *    bağlı, yani sunucuda ve testte farklı çıkabiliyor. Biçim burada elle
 *    sabitleniyor (en çok iki basamak, ondalık ayırıcı virgül).
 * ⚠️ ÜSTEL GÖSTERİM ("1e+21") kullanıcıya hiçbir şey anlatmaz; o büyüklükteki
 *    sayı tam sayıya yuvarlanıp öyle yazılıyor.
 */
export function sayiMetni(n) {
  if (!Number.isFinite(n)) return null;
  const y = Math.round(n * 100) / 100;
  /* ⚠️ TAŞMA KONTROLÜ: `Number.isFinite(n)` kapısını geçen çok büyük bir sayı
     (~1,8e306 üstü) `n * 100` ile `Infinity`ye taşıyor ve aşağıdaki
     `BigInt(Infinity)` RangeError fırlatıyordu; ölçüldü, tüm görünüm
     düşüyordu. Ulaşılması pratikte zor ama bedeli tüm ekran. */
  if (!Number.isFinite(y)) return null;
  if (Math.abs(y) >= 1e15) return BigInt(Math.round(y)).toString();
  return String(y).replace('.', ',');
}

/** Artı işaretini AÇIKÇA yazar: "+18" ile "18" farkı okurun tek ipucu. */
function isaretliSayiMetni(n) {
  const s = sayiMetni(n);
  if (s === null) return null;
  return n > 0 ? `+${s}` : s;
}

/**
 * Değerleri EN BÜYÜĞE göre 0..1 aralığına indirger.
 *
 * ⚠️⚠️ TABAN SIFIR, en küçük değer DEĞİL (gerekçe dosya başında).
 * ⚠️ `null` girdi `null` çıkar: eksik nokta oranlanmıyor, 0'a düşürülmüyor.
 * ⚠️ EN BÜYÜK 0 İSE bölme yapılmıyor; hepsi 0 oranında kalıyor. `0/0` NaN
 *    üretir ve NaN bir genişlik hesabında sessizce 0 px olur, yani "hepsi
 *    sıfır" ile "hiçbiri ölçülemedi" ayırt edilemez hâle gelirdi.
 */
export function oranla(degerler) {
  const gecerli = degerler.filter((d) => typeof d === 'number' && Number.isFinite(d));
  const enBuyuk = gecerli.length ? Math.max(...gecerli) : 0;
  return degerler.map((d) => {
    if (typeof d !== 'number' || !Number.isFinite(d)) return null;
    if (enBuyuk <= 0) return 0;
    return Math.round((d / enBuyuk) * 1e4) / 1e4;
  });
}

/** Dizi değilse boş dizi. */
function dizi(v) {
  return Array.isArray(v) ? v : [];
}

/* ─────────────────────────── bileşen kurucuları ─────────────────────────── */

/**
 * Tabloyu kurar. Başarısızsa `null` (çağıran düğümü reddeder).
 *
 * ⚠️⚠️ BAŞLIKSIZ YA DA SATIRSIZ TABLO ÇİZİLMİYOR. Başlık satırı olup gövdesi
 *    boş bir tablo ekranda "yükleniyor" gibi durur ve okuyucu bekler. Böyle bir
 *    durumda doğru bileşen `bosDurum`, çünkü orada SEBEP de yazılı.
 * ⚠️ SÜTUN SAYISI BAŞLIK SATIRINDAN: satırlar uzunsa kırpılıyor, kısaysa
 *    eksik hücre sayılıyor. Sütun sayısını en uzun satırdan çıkarmak,
 *    başlıksız bir sütun üretirdi.
 */
function tabloKur(ham, sayac) {
  const basliklar = dizi(ham.basliklar).slice(0, TAVANLAR.sutun)
    .map((b) => metin(b, TAVANLAR.hucreMetin) || '');
  if (dizi(ham.basliklar).length > TAVANLAR.sutun) sayac.kirpildi = true;
  if (!basliklar.some((b) => b)) return null;

  const hamSatirlar = dizi(ham.satirlar).filter((s) => Array.isArray(s));

  /* ⚠️ İKİ TAVAN BİRDEN: bileşen başına satır tavanı ve tüm ağaç için ortak
     hücre bütçesi. İkincisi olmasa 60 tablo x 20 satır tarayıcıyı kilitlerdi. */
  const kalanButce = Math.max(0, TAVANLAR.toplamHucre - sayac.hucre);
  const butceSatiri = Math.floor(kalanButce / basliklar.length);
  const tavan = Math.min(TAVANLAR.satir, butceSatiri);
  if (hamSatirlar.length > tavan) sayac.kirpildi = true;

  const satirlar = [];
  /* Hücre hücre "bu sayı mıydı" izi. ⚠️ Sonradan METİNDEN geri çıkarmak yanlış
     olurdu: "5,5" biçimli bir METİN hücresi sayı desenine benzer ama sayı
     olarak KABUL EDİLMEDİ (virgül tahmin edilmiyor, bkz. `sayi`). Kaydı burada
     tutmak, hizalamanın ayrıştırma kararıyla aynı kalmasını sağlıyor. */
  const sayisalIz = basliklar.map(() => ({ sayi: 0, metin: 0 }));
  let eksikHucre = 0;
  for (const hamSatir of hamSatirlar.slice(0, tavan)) {
    const satir = [];
    for (let i = 0; i < basliklar.length; i += 1) {
      const n = sayi(hamSatir[i]);
      const hucre = n === null ? metin(hamSatir[i], TAVANLAR.hucreMetin) : sayiMetni(n);
      /* ⚠️ EKSİK HÜCRE BOŞ BIRAKILIYOR ve SAYILIYOR. "0" yazmak ölçülmemiş bir
         değeri ölçülmüş gibi gösterir; "yok" yazmak da bir veri değeri gibi
         okunabilir. Boş bırakıp kaç tane olduğunu ayrıca söylemek dürüst olan. */
      if (hucre === null) eksikHucre += 1;
      else if (n === null) sayisalIz[i].metin += 1;
      else sayisalIz[i].sayi += 1;
      satir.push(hucre === null ? '' : hucre);
    }
    satirlar.push(satir);
  }
  if (!satirlar.length) return null;

  sayac.hucre += satirlar.length * basliklar.length;

  /* ⚠️ SAYISALLIK SÜTUN BAZINDA ve HEPSİ SAYI OLMAK ZORUNDA. Tek bir metin
     hücresi olan sütun sağa yaslanıp `tabular-nums` alırsa o metin sayı gibi
     okunur. Boş hücre sayısallığı bozmuyor (eksik ölçüm, metin değil). */
  const sayisalSutunlar = sayisalIz.map((iz) => iz.sayi > 0 && iz.metin === 0);

  return { basliklar, satirlar, sayisalSutunlar, eksikHucre };
}

/**
 * Çubuk grafiği kurar. Başarısızsa `null`.
 *
 * ⚠️⚠️ ETİKETSİZ ÇUBUK BÜTÜN BİLEŞENİ DÜŞÜRÜYOR. Etiketsiz bir çubuk
 *    okunamıyor; onu tek başına atmak seriyi SESSİZCE değiştirirdi ve okuyucu
 *    eksik olduğunu anlamazdı. Aynı gerekçe negatif değerde de geçerli.
 * ⚠️ HEPSİ EKSİKSE de düşürülüyor: çubuğu olmayan bir grafik boş bir eksen
 *    çizer, doğru bileşen `bosDurum`.
 */
function sutunGrafikKur(ham, sayac) {
  const hamSeri = dizi(ham.seri);
  if (hamSeri.length > TAVANLAR.cubuk) sayac.kirpildi = true;
  const kesit = hamSeri.slice(0, TAVANLAR.cubuk);
  if (!kesit.length) return null;

  const etiketler = [];
  const degerler = [];
  for (const nokta of kesit) {
    if (!nokta || typeof nokta !== 'object') return null;
    const etiket = metin(nokta.etiket, TAVANLAR.hucreMetin);
    if (!etiket) return null;
    const d = sayi(nokta.deger);
    if (d !== null && d < 0) return null;
    etiketler.push(etiket);
    degerler.push(d);
  }
  if (!degerler.some((d) => d !== null)) return null;

  const oranlar = oranla(degerler);
  const seri = etiketler.map((etiket, i) => ({
    etiket,
    deger: degerler[i] === null ? null : sayiMetni(degerler[i]),
    oran: oranlar[i],
  }));

  return {
    seri,
    eksik: degerler.filter((d) => d === null).length,
    enBuyuk: sayiMetni(Math.max(...degerler.filter((d) => d !== null))),
  };
}

/**
 * Zaman serisini kurar. Başarısızsa `null`.
 *
 * ⚠️⚠️ TAVAN AŞILIRSA SON N NOKTA TUTULUYOR, İLK N DEĞİL. Bir zaman serisinde
 *    değerli olan taraf yeni olan taraftır; baştan kesmek bugünü atıp geçen ayı
 *    göstermek olurdu. (Tablo ve çubukta tersi: orada sıra bir zaman ekseni
 *    değil, üreticinin sıralaması.)
 * ⚠️ `null` noktalar DİZİDE KALIYOR: panel çizgiyi boşlukta kesiyor. Eksik
 *    noktayı diziden atmak, iki uzak ölçümü bitişik göstererek olmayan bir
 *    süreklilik uydururdu.
 */
function zamanSerisiKur(ham, sayac) {
  const hamNoktalar = dizi(ham.noktalar);
  if (hamNoktalar.length > TAVANLAR.nokta) sayac.kirpildi = true;
  const kesit = hamNoktalar.slice(-TAVANLAR.nokta);
  if (kesit.length < 2) return null;

  const degerler = kesit.map((v) => sayi(v));
  if (degerler.some((d) => d !== null && d < 0)) return null;
  const dolu = degerler.filter((d) => d !== null);
  if (!dolu.length) return null;

  return {
    oranlar: oranla(degerler),
    eksik: degerler.length - dolu.length,
    enBuyuk: sayiMetni(Math.max(...dolu)),
    enKucuk: sayiMetni(Math.min(...dolu)),
    /* ⚠️ SON DEĞER, DİZİNİN SON ELEMANI DEĞİL: son eleman eksik olabilir ve o
       zaman "son değer" diye boşluk yazmak gerekirdi. Son ÖLÇÜLEN değer
       yazılıyor; kaç noktanın eksik olduğu zaten ayrıca söyleniyor. */
    sonDeger: sayiMetni(dolu[dolu.length - 1]),
  };
}

/**
 * Önce/sonra karşılaştırmasını kurar. Başarısızsa `null`.
 *
 * ⚠️⚠️ YÜZDE PAYDA <= 0 İKEN HESAPLANMIYOR (gerekçe dosya başında): sıfırda
 *    `Infinity`, negatifte İŞARETİ TERS bir sayı çıkar. İkisi de ekrana
 *    basılamaz ve "%0" diye yuvarlanamaz.
 * ⚠️ İKİ UÇTAN BİRİ ÖLÇÜLEMEDİYSE bileşen yine çiziliyor: "önce 12, sonra
 *    ölçülemedi" okunması gereken bir sonuç. Ama fark ve yüzde `null` kalıyor.
 */
function karsilastirmaKur(ham) {
  const onceki = sayi(ham.onceki);
  const sonraki = sayi(ham.sonraki);
  if (onceki === null && sonraki === null) return null;

  const cikti = {
    onceki: onceki === null ? null : sayiMetni(onceki),
    sonraki: sonraki === null ? null : sayiMetni(sonraki),
    fark: null,
    yuzde: null,
    yuzdeNotu: null,
    yon: null,
  };

  if (onceki === null || sonraki === null) {
    cikti.yuzdeNotu = 'olculemedi';
    return cikti;
  }

  const fark = sonraki - onceki;
  cikti.fark = isaretliSayiMetni(fark);
  if (fark > 0) cikti.yon = 'artis';
  else if (fark < 0) cikti.yon = 'azalis';
  else cikti.yon = 'sabit';

  if (onceki <= 0) {
    cikti.yuzdeNotu = 'hesaplanamaz';
    return cikti;
  }
  /* ⚠️ YÜZDE İŞARETSİZ, FARK İŞARETLİ. Türkçede "%-25" okunmuyor; yön zaten
     `yon` alanında ve panel onu KELİMEYLE yazıyor ("yüzde 25 azalış"). Aynı
     bilgiyi hem işaretle hem kelimeyle vermek, ikisinin ayrışabileceği ikinci
     bir yer açardı. */
  cikti.yuzde = sayiMetni(Math.abs((fark / onceki) * 100));
  return cikti;
}

/**
 * Bir görünüm ağacını doğrular ve TEMİZLENMİŞ kopyasını döndürür.
 *
 * @returns {{gorunum: Array, atilan: number, kirpildi: boolean}}
 */
export function gorunumuDogrula(dugumler, { derinlik = 0, sayac = { n: 0, atilan: 0, kirpildi: false, hucre: 0 } } = {}) {
  const cikti = [];
  if (!Array.isArray(dugumler)) return { gorunum: [], atilan: 1, kirpildi: false };
  if (typeof sayac.hucre !== 'number') sayac.hucre = 0;

  for (const ham of dugumler) {
    if (sayac.n >= TAVANLAR.dugum) { sayac.kirpildi = true; break; }
    const tur = ham && typeof ham === 'object' ? ham.tur : null;
    /* ⚠️⚠️ `Object.hasOwn` ŞART, DÜZ ARAMA DEĞİL (09-06 denetim bulgusu).
       `BILESENLER` düz bir sözlük olduğu için `BILESENLER['constructor']`
       prototipten DOLU dönüyordu ve `!sema` kapısını geçiyordu; sonra
       `sema.alanlar` yinelenemediği için TypeError fırlatıp TÜM AĞACI
       düşürüyordu (sağlam düğümlerden sonra gelse bile). Dosyanın kendi
       başlığı "bilinmeyen bileşen ATILIYOR" diyor; dokuz iyi bilinen ad için
       bu doğru değildi.
       ⚠️ Bu, aynı oturumda kapatılan üç kardeşin DÖRDÜNCÜSÜ (`turKademesi`,
          kanal araması, `turPolitikasi`). Sınıf: düz nesneyi beyaz liste
          sanmak. */
    const sema = typeof tur === 'string' && Object.hasOwn(BILESENLER, tur) ? BILESENLER[tur] : null;
    if (!sema) { sayac.atilan += 1; continue; }

    const dugum = { tur };
    let gecerli = false;
    /* ⚠️ REDDET, "GEÇERSİZ"DEN AYRI: bir tablo `baslik` taşıdığı için "geçerli"
       sayılabilir ama satırları çizilemez durumda olabilir. O zaman başlığı tek
       başına çizmek, boş bir kutunun altında yanlış bir vaat bırakır. */
    let reddet = false;

    for (const alan of sema.alanlar) {
      if (HESAPLANAN_ALANLAR.includes(alan)) continue;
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
      const deger = metin(ham[alan], OZEL_TAVAN[alan] || TAVANLAR.metin);
      if (deger) {
        dugum[alan] = deger;
        /* ⚠️ BİRİM TEK BAŞINA BİLEŞENİ AYAKTA TUTMUYOR: yalnız "adet" yazan bir
           grafik hiçbir şey göstermez. */
        if (alan !== 'birim') gecerli = true;
      }
    }

    /* ⚠️ DÜĞME EYLEMSİZ ÇİZİLMİYOR: hiçbir şey yapmayan bir düğme, kullanıcıya
       olmayan bir yetenek gösterir. */
    if (tur === 'dugme' && !dugum.eylem) reddet = true;

    if (tur === 'tablo') {
      const t = tabloKur(ham, sayac);
      if (!t) reddet = true;
      else {
        dugum.basliklar = t.basliklar;
        dugum.satirlar = t.satirlar;
        dugum.sayisalSutunlar = t.sayisalSutunlar;
        dugum.eksikHucre = t.eksikHucre;
        gecerli = true;
      }
    }

    if (tur === 'sutunGrafik') {
      const g = sutunGrafikKur(ham, sayac);
      if (!g) reddet = true;
      else {
        dugum.seri = g.seri;
        dugum.eksik = g.eksik;
        dugum.enBuyuk = g.enBuyuk;
        gecerli = true;
      }
    }

    if (tur === 'zamanSerisi') {
      const z = zamanSerisiKur(ham, sayac);
      if (!z) reddet = true;
      else {
        dugum.oranlar = z.oranlar;
        dugum.eksik = z.eksik;
        dugum.enBuyuk = z.enBuyuk;
        dugum.enKucuk = z.enKucuk;
        dugum.sonDeger = z.sonDeger;
        gecerli = true;
      }
    }

    if (tur === 'karsilastirma') {
      const k = dugum.etiket ? karsilastirmaKur(ham) : null;
      if (!k) reddet = true;
      else {
        Object.assign(dugum, k);
        /* ⚠️ YÖN RENGİ ANCAK ÜRETİCİ "İYİ OLAN YÖN" DEDİYSE veriliyor
           (gerekçe `YONLER` notunda). Bilinmeyen değer sessizce düşüyor. */
        if (YONLER.includes(ham.iyiYon)) dugum.iyiYon = ham.iyiYon;
        gecerli = true;
      }
    }

    if (tur === 'bosDurum') {
      /* ⚠️⚠️ SEBEPSİZ BOŞ DURUM REDDEDİLİYOR (gerekçe `BOS_SEBEPLER` notunda):
         "veri yok" ile "ölçemedik" tek kutuya giremez. */
      if (!BOS_SEBEPLER.includes(ham.sebep)) reddet = true;
      else { dugum.sebep = ham.sebep; gecerli = true; }
    }

    if (sema.cocuk) {
      if (derinlik + 1 >= TAVANLAR.derinlik) {
        sayac.kirpildi = true;
      } else {
        const alt = gorunumuDogrula(ham.cocuklar, { derinlik: derinlik + 1, sayac });
        if (alt.gorunum.length) { dugum.cocuklar = alt.gorunum; gecerli = true; }
      }
    }

    if (reddet || !gecerli) { sayac.atilan += 1; continue; }
    sayac.n += 1;
    cikti.push(dugum);
  }

  return { gorunum: cikti, atilan: sayac.atilan, kirpildi: sayac.kirpildi };
}

export default {
  gorunumuDogrula,
  sayi,
  sayiMetni,
  oranla,
  BILESENLER,
  TONLAR,
  EYLEMLER,
  TAVANLAR,
  BOS_SEBEPLER,
  YONLER,
  YUZDE_NOTLARI,
};
