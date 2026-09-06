/**
 * İÇ BAĞLANTI ÇAĞRI KATMANI: ölçümden deftere.
 *
 * ⚠️⚠️ BU DOSYA BİR BOŞLUĞU KAPATIYOR ve boşluğun adı bu depoda dokuz kez
 *    yakalandı: KOD PAKETTE VAR AMA ÇAĞRILMIYOR. `services/coding/govde.js` ve
 *    `services/coding/icBaglanti.js` yazıldı, test edildi, mutasyondan geçti;
 *    ama hiçbir uç, hiçbir kuyruk işi onları çağırmıyordu. Yani müşteri için
 *    ürün YOKTU. Bu katman zinciri kuruyor:
 *      AnalysisRun.metrics.internalLinkOpportunities  (ölçüm, zaten var)
 *        -> sayfanın HTML'i (safeGet + render yedeği, zaten var)
 *        -> icBaglantiDegisiklikleri (üretim, zaten var)
 *        -> degisiklikYaz (defter, zaten var)
 *
 * ⚠️⚠️ YENİ ÖLÇÜM ÜRETMİYOR. Site grafiği koşturmuyor, tarama başlatmıyor;
 *    yalnız SON TAMAMLANMIŞ koşumun sonucunu okuyor. Bir öneri üretecinin
 *    ücretli/uzun bir ölçümü tetiklemesi, kullanıcının beklemediği bir
 *    harcama ve beklemediği bir gecikme olurdu.
 *
 * ⚠️⚠️ HİÇBİR ŞEY UYGULANMIYOR, YALNIZ ÖNERİLİYOR. Yazılan her satır
 *    `ONERILDI` durumunda açılıyor; uygulama ayrı bir karar ve kademe 2'de
 *    insan onayı istiyor. Bu dosyanın uygulama yetkisi YOK ve olmayacak.
 *
 * ⚠️ ÖLÇEMEDİK ≠ FIRSAT YOK. `internalLinkOpportunities` alanı `null` ise
 *    (bağlantı verisi olmayan tarama) hiçbir şey üretilmiyor ve sebep
 *    bildiriliyor. Boş liste döndürmek, ölçemediğimiz bir siteye "bağlantı
 *    fırsatınız yok" demek olurdu.
 */

import prisma from '../db/prisma.js';
import logger from '../logger.js';
import { AppError } from '../../middleware/errorHandler.js';
import { safeGet } from '../ssrfGuard.js';
import { htmlWithRenderFallback } from '../render/renderClient.js';
import { icBaglantiDegisiklikleri } from './icBaglanti.js';
import { degisiklikYaz } from './degisiklik.js';

/** Tek koşumda dokunulacak en fazla kaynak sayfa. */
export const EN_FAZLA_SAYFA = 20;
/** Tek sayfadan indirilecek en fazla bayt. */
const EN_FAZLA_BAYT = 2 * 1024 * 1024;

/** Neden hiçbir şey üretilmediği. */
export const SEBEP = Object.freeze({
  TARAMA_YOK: 'TARAMA_YOK',
  BAGLANTI_VERISI_YOK: 'BAGLANTI_VERISI_YOK',
  FIRSAT_YOK: 'FIRSAT_YOK',
  BELGE_YOK: 'BELGE_YOK',
});

/**
 * Son tamamlanmış site grafiği koşumundan fırsatları okur.
 *
 * ⚠️⚠️ ÜÇ FARKLI "BOŞ" AYRI AYRI BİLDİRİLİYOR: hiç tarama yok · tarama var ama
 *    bağlantı verisi yok (`null`) · ölçüldü ve gerçekten fırsat yok. Üçünü tek
 *    boş listeye indirmek, kullanıcının yapacağı işi belirsizleştirirdi
 *    (sırasıyla: tarama başlat · site haritasına bak · yapacak bir şey yok).
 */
export async function firsatlariOku(tenantId, { db = prisma } = {}) {
  /* ⚠️ SIRALAMA `completedAt`E GÖRE, `startedAt`e değil: uzun süren bir koşum
     daha erken başlayıp daha geç bitebiliyor ve "son ölçüm" bitiş anıdır.
     ⚠️ `createdAt` kolonu bu modelde YOK; ilk yazımda öyle sıralamıştım ve
        sahte Prisma yakaladı (gerçek Prisma orada doğrulama hatası fırlatır). */
  const kosum = await db.analysisRun.findFirst({
    where: { tenantId, state: 'COMPLETED' },
    orderBy: { completedAt: 'desc' },
  });
  if (!kosum) return { olculdu: false, sebep: SEBEP.TARAMA_YOK, firsatlar: null };

  const ham = kosum.metrics?.internalLinkOpportunities;
  /* ⚠️ `null` bilerek ayrı: `siteGraphService` bağlantı verisi yokken bu alanı
     `null` yazıyor, çünkü kenarsız bir grafikte "zaten bağlı" süzgeci hiç
     uygulanamıyor ve her çift sahte bir fırsat olurdu. */
  if (ham === null || ham === undefined) {
    return { olculdu: false, sebep: SEBEP.BAGLANTI_VERISI_YOK, firsatlar: null };
  }
  const firsatlar = Array.isArray(ham) ? ham : [];
  if (!firsatlar.length) return { olculdu: true, sebep: SEBEP.FIRSAT_YOK, firsatlar: [] };
  return { olculdu: true, sebep: null, firsatlar };
}

/**
 * Fırsatları kaynak sayfaya göre gruplar.
 *
 * ⚠️ Sıra ÖNCELİĞE göre: tavana takılan sayfalarda en değerli fırsatlar
 *    kalsın. Sırasız bırakmak, tavanın rastgele bir alt küme seçmesi demekti.
 */
export function sayfayaGore(firsatlar, { enFazlaSayfa = EN_FAZLA_SAYFA } = {}) {
  const harita = new Map();
  for (const f of firsatlar) {
    const kaynak = f?.fromDocumentId;
    if (!kaynak) continue;
    if (!harita.has(kaynak)) harita.set(kaynak, []);
    harita.get(kaynak).push(f);
  }
  for (const liste of harita.values()) {
    liste.sort((a, b) => (Number(b?.priority) || 0) - (Number(a?.priority) || 0));
  }
  const siraliListe = [...harita.entries()]
    .sort((a, b) => (Number(b[1][0]?.priority) || 0) - (Number(a[1][0]?.priority) || 0))
    .slice(0, enFazlaSayfa);
  return new Map(siraliListe);
}

/**
 * Sayfanın HTML'ini çeker.
 *
 * ⚠️⚠️ İKİNCİ BİR ÇEKİCİ YAZILMADI. `safeGet` (SSRF koruması) ve
 *    `htmlWithRenderFallback` (JS kabuğu ise render servisi) zaten bu deponun
 *    tek çekme yolu; ikinci bir yol, SSRF korumasının bir kopyasını daha
 *    yaşatmak demekti.
 *
 * ⚠️ HATA FIRLATMIYOR: bir sayfanın çekilememesi, bütün koşumun düşmesi için
 *    sebep değil. `null` dönüyor ve çağıran onu sayıyor.
 */
export async function sayfaHtml(adres, { getirici = safeGet } = {}) {
  try {
    const res = await getirici(adres, {
      maxRedirects: 5,
      validateStatus: () => true,
      maxContentLength: EN_FAZLA_BAYT,
    });
    if (!res || res.status >= 400 || typeof res.data !== 'string') return null;
    return await htmlWithRenderFallback(adres, res.data);
  } catch (err) {
    logger.warn('[ic-baglanti] sayfa çekilemedi', { adres, error: err?.message });
    return null;
  }
}

/**
 * Bir kiracı için iç bağlantı önerileri üretir ve DEFTERE YAZAR.
 *
 * ⚠️⚠️ KANAL ÇAĞIRANDAN GELİYOR, TAHMİN EDİLMİYOR. Hangi kanalın yazabileceği
 *    kiracının kurulumuna bağlı ve bu modül onu bilmiyor; yanlış kanal
 *    yazmak, uygulanamayacak bir öneriyi uygulanabilir göstermek olurdu.
 *
 * @returns {{olculdu, sebep, sayfa, uretilen, yazilan, atlanan, sayfalar}}
 */
export async function icBaglantiOner({
  tenantId,
  kanal = 'WORDPRESS',
  enFazlaSayfa = EN_FAZLA_SAYFA,
  db = prisma,
  htmlGetir = sayfaHtml,
  /* ⚠️ Enjekte edilebilir: üretecin "ham eşleşme çıkarılamadı" dalını gerçek
     bir sayfayla tetiklemek kırılgan olurdu (o dal cheerio'nun konum
     bilgisine bağlı). Varsayılan yine gerçek üreteç. */
  uretecFn = icBaglantiDegisiklikleri,
} = {}) {
  if (!tenantId) throw new AppError('Site kimliği zorunlu.', 400);

  const okuma = await firsatlariOku(tenantId, { db });
  if (!okuma.firsatlar || !okuma.firsatlar.length) {
    return { ...okuma, sayfa: 0, uretilen: 0, yazilan: 0, atlanan: 0, sayfalar: [] };
  }

  const belgeler = await db.contentDocument.findMany({
    where: { tenantId, isActive: true },
    select: { id: true, canonicalUrl: true, title: true },
  });
  if (!belgeler.length) {
    return { olculdu: false, sebep: SEBEP.BELGE_YOK, sayfa: 0, uretilen: 0, yazilan: 0, atlanan: 0, sayfalar: [] };
  }
  const belgeHaritasi = {};
  for (const b of belgeler) belgeHaritasi[b.id] = { adres: b.canonicalUrl, baslik: b.title };

  const gruplar = sayfayaGore(okuma.firsatlar, { enFazlaSayfa });
  const sayfalar = [];
  let uretilen = 0;
  let yazilan = 0;
  let atlanan = 0;
  let zatenVardi = 0;

  for (const [kaynakId, firsatlar] of gruplar) {
    const kaynak = belgeHaritasi[kaynakId];
    if (!kaynak?.adres) {
      sayfalar.push({ belgeId: kaynakId, adres: null, durum: 'BELGE_YOK', uretilen: 0, yazilan: 0 });
      continue;
    }
    const html = await htmlGetir(kaynak.adres);
    if (!html) {
      /* ⚠️ "Çekemedik" ile "fırsat yok" ayrı kaydediliyor: ikisini birleştirmek,
         erişilemeyen bir sayfayı optimize edilmiş göstermek olurdu. */
      sayfalar.push({ belgeId: kaynakId, adres: kaynak.adres, durum: 'SAYFA_ALINAMADI', uretilen: 0, yazilan: 0 });
      continue;
    }

    const sonuc = uretecFn({
      html,
      sayfaKimligi: kaynakId,
      sayfaAdresi: kaynak.adres,
      firsatlar,
      belgeler: belgeHaritasi,
    });
    uretilen += sonuc.degisiklikler.length;
    atlanan += sonuc.atlanan.length;

    let sayfaYazilan = 0;
    for (const d of sonuc.degisiklikler) {
      /* ⚠️⚠️ HAM EŞLEŞMESİ ÇIKARILAMAYAN DEĞİŞİKLİK DEFTERE YAZILMIYOR.
         WordPress kanalı tam metin eşleştiriyor; ham parçası olmayan bir satır
         orada ASLA uygulanamaz ve deftere yazmak, uygulanmayacak bir işi
         bekleyen iş gibi göstermek olurdu. */
      if (d.hamEslesme === false) {
        atlanan += 1;
        continue;
      }
      try {
        /* ⚠️⚠️ TEKİLLEŞTİRİLEN SATIR "YAZILDI" SAYILMIYOR (09-06 düzeltmesi).
           Defter aynı öneriyi ikinci kez açmıyor ve var olanı döndürüyor;
           onu saymak, kullanıcıya "N düzeltme yazıldı" deyip sitesinde hiçbir
           şey değişmemesi demekti. */
        const yazilanSatir = await degisiklikYaz({
          tenantId,
          sayfaUrl: kaynak.adres,
          tur: d.tur,
          hedef: d.hedef,
          kanal,
          secici: d.secici,
          oncesi: d.oncesi,
          sonrasi: d.sonrasi,
          gerekce: d.gerekce,
          db,
        });
        if (yazilanSatir?.yeni === false) {
          zatenVardi += 1;
        } else {
          sayfaYazilan += 1;
        }
      } catch (err) {
        /* ⚠️ Tek satırın reddi bütün koşumu düşürmüyor; sebebi kayda giriyor. */
        logger.warn('[ic-baglanti] öneri deftere yazılamadı', { tenantId, tur: d.tur, error: err?.message });
        atlanan += 1;
      }
    }
    yazilan += sayfaYazilan;
    sayfalar.push({
      belgeId: kaynakId,
      adres: kaynak.adres,
      durum: 'OLCULDU',
      uretilen: sonuc.degisiklikler.length,
      yazilan: sayfaYazilan,
      atlanan: sonuc.atlanan.length,
    });
  }

  return {
    olculdu: true,
    sebep: uretilen ? null : SEBEP.FIRSAT_YOK,
    sayfa: gruplar.size,
    uretilen,
    yazilan,
    /* ⚠️ Zaten defterde olan öneri AYRI sayılıyor: "yeni bir şey bulamadık"
       ile "hiç çalışmadık" farklı cümleler. */
    zatenVardi,
    atlanan,
    sayfalar,
  };
}

export default { icBaglantiOner, firsatlariOku, sayfayaGore, sayfaHtml, SEBEP, EN_FAZLA_SAYFA };
