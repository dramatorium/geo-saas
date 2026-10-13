/**
 * İki teknik taramanın BULGU-SEVİYESİ kıyası: hangi bulgu düzeldi, hangisi yeni
 * çıktı, hangisi sürüyor.
 *
 * Panelde bugüne kadar yalnız SKOR farkı vardı (`comparableDelta`); "şu kırık
 * link düzeldi" bilgisi hiçbir yerde yoktu, oysa ürünün anlattığı döngü tam bu:
 * ölç → uygula → tekrar ölç.
 *
 * ⚠️⚠️ "DÜZELDİ" DEMENİN BEDELİ VAR, O YÜZDEN KANIT ŞARTI AĞIR. Bir bulgunun
 *    güncel taramada GÖRÜNMEMESİ onun düzeldiği anlamına GELMEZ: teknik tarama
 *    link kümesini `MAX_LINKS` ile kırpıyor (`technicalCrawl.js`), yani bir link
 *    bu sefer hiç KONTROL EDİLMEMİŞ de olabilir. İkisini ayırmadan "düzeldi"
 *    yazmak, motor-seti değiştiğinde skor kıyaslamanın ürettiği sahte düşüşün
 *    aynısını bulgu tarafında üretirdi (bkz. `citation/engineCoverage.js`).
 *    Kural: bir bulgu ancak güncel taramada o URL GERÇEKTEN kontrol edildiyse
 *    (`checkedLinks` içinde) ve artık bulgu listesinde değilse "düzeldi" sayılır.
 *
 * ⚠️ ESKİ KAYITLARDA `checkedLinks` YOK (bu alan 2026-10-13'te eklendi). O
 *    kayıtlarla kıyas yapılırken "düzeldi" İDDİA EDİLMİYOR; kategori
 *    `dogrulanamiyor` işaretleniyor ve sebebi yazılıyor. Sessizce boş liste
 *    döndürmek "hiçbir şey düzelmedi" gibi okunurdu.
 *
 * ⚠️ KOPYA İÇERİK KATEGORİSİ AYRI KAPIDAN GEÇİYOR: `kopyaDenetimiAtlandi` iki
 *    taramanın HERHANGİ BİRİNDE true ise o kategori kıyaslanmıyor (JS-kabuk
 *    sitede kopya denetimi zaten bastırılıyor; bastırılmış bir taramayı
 *    "kopyalar düzeldi" diye okumak uydurma olurdu).
 *
 * SAF (DB/ağ yok) → doğrudan test edilebilir.
 */

/** Bir tarama satırının `results` gövdesini çıkarır (düzleştirilmiş ya da ham satır kabul eder). */
function govde(crawl) {
  if (!crawl || typeof crawl !== 'object') return null;
  if (crawl.results && typeof crawl.results === 'object') return crawl.results;
  return crawl;
}

function dizi(v) {
  return Array.isArray(v) ? v : [];
}

/** URL'yi kıyas için normalize eder (sondaki `/` ve büyük/küçük harf host farkı bulgu değildir). */
export function normalizeUrl(raw) {
  const s = String(raw || '').trim();
  if (!s) return '';
  try {
    const u = new URL(s);
    const yol = u.pathname.replace(/\/+$/, '');
    return `${u.protocol}//${u.host.toLowerCase()}${yol}${u.search}`;
  } catch {
    return s.replace(/\/+$/, '');
  }
}

/** Kopya-içerik grubunun kimliği: sıralı URL kümesi (grup içi sıra bulgu değildir). */
function kopyaAnahtari(group) {
  return dizi(group?.urls).map(normalizeUrl).filter(Boolean).sort().join(' | ');
}

/**
 * Tek bir kategoriyi kıyaslar.
 *
 * @param {object[]} oncekiBulgular
 * @param {object[]} guncelBulgular
 * @param {(b:object)=>string} anahtar      bulgu kimliği
 * @param {Set<string>|null} guncelKontrol  güncel taramada gerçekten kontrol edilen anahtarlar
 *                                          (null = bilinmiyor → "düzeldi" iddia edilmez)
 */
function kategoriKiyasla(oncekiBulgular, guncelBulgular, anahtar, guncelKontrol) {
  const onceki = new Map(dizi(oncekiBulgular).map((b) => [anahtar(b), b]).filter(([k]) => k));
  const guncel = new Map(dizi(guncelBulgular).map((b) => [anahtar(b), b]).filter(([k]) => k));

  const yeni = [...guncel.entries()].filter(([k]) => !onceki.has(k)).map(([, b]) => b);
  const suren = [...guncel.entries()].filter(([k]) => onceki.has(k)).map(([, b]) => b);

  /* ⚠️ Kaybolan bulgu iki gruba ayrılıyor: güncel taramada KONTROL EDİLİP artık
     bulunmayan = düzeldi; kontrol edilmemiş olan = belirsiz. İkisini tek listede
     toplamak müşteriye düzelmemiş bir şeyi düzelmiş gibi gösterirdi. */
  const duzelen = [];
  const belirsiz = [];
  for (const [k, b] of onceki.entries()) {
    if (guncel.has(k)) continue;
    if (guncelKontrol && guncelKontrol.has(k)) duzelen.push(b);
    else belirsiz.push(b);
  }

  return {
    duzelen,
    yeni,
    suren,
    belirsiz,
    /* Kontrol listesi yoksa "düzeldi" kolonu hiç doldurulamaz; panel bunu
       "doğrulanamıyor" diye yazsın diye ayrı bayrak. */
    duzelenDogrulanabilir: Boolean(guncelKontrol),
  };
}

const BOS_KATEGORI = Object.freeze({
  duzelen: [], yeni: [], suren: [], belirsiz: [], duzelenDogrulanabilir: false,
});

/**
 * İki taramayı kıyaslar.
 *
 * @param {object|null} guncel  en yeni TechnicalCrawl satırı (ya da `results` gövdesi)
 * @param {object|null} onceki  bir önceki tarama
 * @returns {{
 *   kiyaslanabilir:boolean, neden:string|null,
 *   kirikLink:object, yonlendirme:object, kopya:object,
 *   ozet:{duzelen:number,yeni:number,suren:number,belirsiz:number},
 *   kopyaKiyaslanabilir:boolean, kopyaNedeni:string|null,
 *   sayfaFarki:{onceki:number|null,guncel:number|null}
 * }}
 */
export function taramaKiyasla(guncel, onceki) {
  const g = govde(guncel);
  const o = govde(onceki);

  const bos = {
    kiyaslanabilir: false,
    neden: null,
    kirikLink: { ...BOS_KATEGORI },
    yonlendirme: { ...BOS_KATEGORI },
    kopya: { ...BOS_KATEGORI },
    ozet: { duzelen: 0, yeni: 0, suren: 0, belirsiz: 0 },
    kopyaKiyaslanabilir: false,
    kopyaNedeni: null,
    sayfaFarki: { onceki: null, guncel: null },
  };

  if (!g || !o) {
    return { ...bos, neden: 'Kıyas için en az iki tarama gerekiyor.' };
  }

  /* Güncel taramada gerçekten kontrol edilen link kümesi. Alan yoksa (eski
     kayıt) null bırakılıyor; `kategoriKiyasla` o zaman "düzeldi" demiyor. */
  const kontrolListesi = Array.isArray(g.checkedLinks)
    ? new Set(g.checkedLinks.map(normalizeUrl).filter(Boolean))
    : null;

  const linkAnahtari = (b) => normalizeUrl(b?.url);

  const kirikLink = kategoriKiyasla(o.brokenLinks, g.brokenLinks, linkAnahtari, kontrolListesi);
  const yonlendirme = kategoriKiyasla(o.redirectChains, g.redirectChains, linkAnahtari, kontrolListesi);

  /* ⚠️ Kopya denetimi iki taramadan birinde bastırıldıysa kategori kıyaslanmıyor:
     bastırılmış tarama boş liste döndürüyor, bu "kopyalar düzeldi" DEĞİL.
     ⚠️⚠️ DENETİM KOŞTUYSA KÜME "HEPSİ KONTROL EDİLDİ" OLUR. Kopya grupları
        taranan sayfaların TAMAMINDAN üretiliyor (örneklem değil), yani bir grup
        kaybolduysa gerçekten kaybolmuştur; link tarafındaki kırpma sorunu burada
        yok. İlk yazımda "kontrol edilen" kümesini GÜNCEL grupların kendisinden
        kurmuştum; grup tamamen kaybolunca küme boş kalıyordu ve gerçek bir
        düzelme "belirsiz" diye gömülüyordu (testle yakalandı). */
  const kopyaAtlandi = Boolean(g.kopyaDenetimiAtlandi) || Boolean(o.kopyaDenetimiAtlandi);
  const HEPSI_KONTROL = { has: () => true };
  const kopya = kopyaAtlandi
    ? { ...BOS_KATEGORI }
    : kategoriKiyasla(o.duplicates, g.duplicates, kopyaAnahtari, HEPSI_KONTROL);

  const topla = (alan) => kirikLink[alan].length + yonlendirme[alan].length + kopya[alan].length;

  return {
    kiyaslanabilir: true,
    neden: null,
    kirikLink,
    yonlendirme,
    kopya,
    ozet: {
      duzelen: topla('duzelen'),
      yeni: topla('yeni'),
      suren: topla('suren'),
      belirsiz: topla('belirsiz'),
    },
    kopyaKiyaslanabilir: !kopyaAtlandi,
    kopyaNedeni: kopyaAtlandi
      ? 'Taramalardan birinde kopya içerik denetimi atlandı (JS ile çizilen site), bu kategori kıyaslanmadı.'
      : null,
    sayfaFarki: {
      onceki: Number.isFinite(o.pagesCrawled) ? o.pagesCrawled : null,
      guncel: Number.isFinite(g.pagesCrawled) ? g.pagesCrawled : null,
    },
  };
}

export default { taramaKiyasla, normalizeUrl };
