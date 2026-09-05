/**
 * E-TİCARET SAYFA DENETİMİ — saf, ağsız, deterministik.
 *
 * ⚠️⚠️ FİYAT OKUNUR, ÇIKARILMAZ. Yalnız yapılandırılmış veriden (JSON-LD
 *    `Product`/`Offer`, microdata) okunan fiyat "fiyat" sayılıyor. Sayfa
 *    metninden regex ile yakalanan bir sayıyı fiyat diye sunmak, yanlış fiyatla
 *    satış demek olurdu ve bu depoda aynı karar RAG beslemesinde de verildi.
 *
 * ⚠️⚠️ "SORUN YOK" DEMİYORUZ, "BU SAYFADA ÜRÜN ŞEMASI YOK" DİYORUZ. Ürün
 *    sayfası olmayan bir sayfayı "eksiksiz" saymak, denetimi anlamsız kılardı.
 */

/** JSON-LD bloklarını çıkarır. Bozuk JSON sessizce yutulmuyor, sayılıyor. */
export function jsonLdBloklari(html) {
  const bloklar = [];
  let bozuk = 0;
  const re = /<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let m;
  while ((m = re.exec(String(html || '')))) {
    try {
      const v = JSON.parse(m[1].trim());
      bloklar.push(...(Array.isArray(v) ? v : [v]));
    } catch { bozuk += 1; }
  }
  return { bloklar, bozuk };
}

function tipiVar(nesne, tip) {
  const t = nesne?.['@type'];
  return t === tip || (Array.isArray(t) && t.includes(tip));
}

/** İç içe `@graph` ve dizileri düzleştirir. */
function duzlestir(bloklar) {
  const cikti = [];
  const yigin = [...bloklar];
  let adim = 0;
  while (yigin.length && adim < 500) {
    adim += 1;
    const n = yigin.pop();
    if (!n || typeof n !== 'object') continue;
    if (Array.isArray(n)) { yigin.push(...n); continue; }
    cikti.push(n);
    if (Array.isArray(n['@graph'])) yigin.push(...n['@graph']);
  }
  return cikti;
}

const BULGU = (kod, onem, mesaj, ayrinti = null) => ({ kod, onem, mesaj, ayrinti });

/**
 * Bir ürün sayfasını denetler.
 *
 * @returns {{urunVar, bulgular, urun, bozukSema, not}}
 */
export function urunSayfasiDenetle(html) {
  const { bloklar, bozuk } = jsonLdBloklari(html);
  const dugumler = duzlestir(bloklar);
  const urun = dugumler.find((n) => tipiVar(n, 'Product')) || null;
  const bulgular = [];

  if (bozuk) {
    /* ⚠️ Bozuk şema SESSİZ GEÇMİYOR: arama motoru onu da okuyamıyor. */
    bulgular.push(BULGU('BOZUK_SEMA', 'engel', `${bozuk} JSON-LD bloğu ayrıştırılamadı.`));
  }

  if (!urun) {
    return {
      urunVar: false,
      urun: null,
      bozukSema: bozuk,
      bulgular,
      /* ⚠️ "Sorun yok" DEĞİL: bu sayfa bir ürün sayfası olarak okunamıyor. */
      not: 'Bu sayfada ürün şeması bulunmadı. Sayfa bir ürün sayfasıysa arama motorları onu ürün olarak okuyamıyor.',
    };
  }

  const teklifler = [].concat(urun.offers || []).filter(Boolean);
  const teklif = teklifler[0] || null;

  if (!urun.name) bulgular.push(BULGU('AD_YOK', 'engel', 'Ürün şemasında ad yok.'));
  if (!urun.image) bulgular.push(BULGU('GORSEL_YOK', 'uyari', 'Ürün şemasında görsel yok.'));
  if (!urun.description) bulgular.push(BULGU('ACIKLAMA_YOK', 'uyari', 'Ürün şemasında açıklama yok.'));

  if (!teklif) {
    bulgular.push(BULGU('TEKLIF_YOK', 'engel', 'Ürün şemasında fiyat/teklif bilgisi yok.'));
  } else {
    if (teklif.price === undefined || teklif.price === null || teklif.price === '') {
      bulgular.push(BULGU('FIYAT_YOK', 'engel', 'Teklifte fiyat alanı yok.'));
    }
    if (!teklif.priceCurrency) {
      /* ⚠️ PARA BİRİMSİZ FİYAT ANLAMSIZ: "300" hangi para? */
      bulgular.push(BULGU('PARA_BIRIMI_YOK', 'engel', 'Fiyat var ama para birimi yazılmamış.'));
    }
    if (!teklif.availability) {
      bulgular.push(BULGU('STOK_YOK', 'uyari', 'Stok durumu (availability) yazılmamış.'));
    }
  }

  /* ⚠️ VARYANT: birden çok teklif varsa fiyat aralığı beyan edilmeli, yoksa
     arama sonucunda tek fiyat gösterilir ve müşteri yanılır. */
  if (teklifler.length > 1 && !dugumler.some((n) => tipiVar(n, 'AggregateOffer'))) {
    bulgular.push(BULGU('VARYANT_ARALIGI_YOK', 'uyari',
      `${teklifler.length} teklif var ama fiyat aralığı (AggregateOffer) beyan edilmemiş.`));
  }

  return {
    urunVar: true,
    /* ⚠️ FİYAT YALNIZ ŞEMADAN. Sayfa metninden çıkarılan bir sayı buraya
       GİRMİYOR; yanlış fiyat, yanlış satış demek. */
    urun: {
      ad: urun.name || null,
      fiyat: teklif?.price ?? null,
      paraBirimi: teklif?.priceCurrency ?? null,
      stok: teklif?.availability ?? null,
      teklifSayisi: teklifler.length,
      kaynak: 'YAPILANDIRILMIS_VERI',
    },
    bozukSema: bozuk,
    bulgular,
    not: 'Fiyat ve stok yalnız yapılandırılmış veriden okunur; sayfa metninden çıkarılan sayılar fiyat sayılmaz.',
  };
}

export default { urunSayfasiDenetle, jsonLdBloklari };
