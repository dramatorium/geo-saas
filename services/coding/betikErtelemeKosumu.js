/**
 * BETİK ERTELEME ÇAĞRI KATMANI: analizden deftere.
 *
 * ⚠️⚠️ BU DOSYA DA BİR BOŞLUĞU KAPATIYOR. `services/coding/scriptRiski.js`
 *    yazıldı, test edildi, mutasyondan geçti; ama HİÇBİR YERDEN
 *    ÇAĞRILMIYORDU: `yama.js`te `SCRIPT_DEFER` yaması yoktu, yani `defer`i
 *    öneren de yazan da yoktu. Motor yalnız kendi testinin gördüğü bir
 *    kütüphaneydi.
 *
 * ⚠️⚠️⚠️ BU, ÜRÜNÜN EN RİSKLİ DEĞİŞİKLİK TÜRÜ. `SCRIPT_DEFER` kademe 2:
 *    betik yürütme sırasını değiştiriyor ve yanlışsa SAYFA ÇALIŞMAZ. O yüzden
 *    burada üç kapı üst üste duruyor:
 *      1. `deferGuvenliMi` "güvenli" demedikçe öneri ÜRETİLMİYOR,
 *      2. üretilen öneri `ONERILDI` durumunda açılıyor (uygulanmıyor),
 *      3. uygulanması kademe 2 olduğu için insan onayı istiyor ve toplu
 *         uygulamaya hiçbir koşulda girmiyor.
 *
 * ⚠️⚠️ "ETKİSİZ" ÖNERİ DE ÜRETİLMİYOR. `deferGuvenliMi` bir betiğin zaten
 *    ertelenmiş olduğunu ya da `defer` eklemenin hiçbir şey değiştirmeyeceğini
 *    söylüyorsa (satır içi betik, `async` zaten var), öneri yazmak kullanıcıya
 *    yapacak iş varmış gibi göstermek olurdu.
 *
 * ⚠️ ÖLÇEMEDİK ≠ GÜVENLİ. Dış betiğin gövdesi indirilemediyse motor
 *    `SONRAKI_BETIK_OKUNAMADI` / `ICERIK_OKUNAMADI` engelini koyuyor ve
 *    `guvenli: false` diyor; bu katman onu "güvenli değil" olarak okuyor,
 *    "ölçemedik ama muhtemelen olur" diye değil.
 */

import prisma from '../db/prisma.js';
import logger from '../logger.js';
import { AppError } from '../../middleware/errorHandler.js';
import { safeGet } from '../ssrfGuard.js';
import { htmlWithRenderFallback } from '../render/renderClient.js';
import { scriptleriCozumle, deferGuvenliMi } from './scriptRiski.js';
import { belgeAyristir, oznitelikDegisikligi } from './govde.js';
import { degisiklikYaz } from './degisiklik.js';
import { TURLER } from './risk.js';

/** Tek koşumda incelenecek en fazla sayfa. */
export const EN_FAZLA_SAYFA = 10;
/** Bir sayfada en fazla kaç betik için öneri açılır. */
export const SAYFA_BASI_TAVAN = 3;
/** Bir sayfada en fazla kaç dış betiğin gövdesi indirilir. */
export const SAYFA_BASI_BETIK_INDIRME = 12;
const EN_FAZLA_BAYT = 2 * 1024 * 1024;
/** Tek betik gövdesi için tavan (küçültülmüş kütüphaneler büyük olabiliyor). */
const EN_FAZLA_BETIK_BAYT = 1024 * 1024;

export const SEBEP = Object.freeze({
  SAYFA_YOK: 'SAYFA_YOK',
  SAYFA_ALINAMADI: 'SAYFA_ALINAMADI',
  BETIK_YOK: 'BETIK_YOK',
  GUVENLI_ADAY_YOK: 'GUVENLI_ADAY_YOK',
});

/**
 * Sayfayı çeker. Hata FIRLATMIYOR; bir sayfanın alınamaması bütün koşumu
 * düşürmek için sebep değil.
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
    logger.warn('[betik-erteleme] sayfa çekilemedi', { adres, error: err?.message });
    return null;
  }
}

/**
 * Dış betiklerin gövdelerini indirir.
 *
 * ⚠️⚠️ BU KATMAN OLMADAN KOŞUM YAPISAL OLARAK HİÇBİR ŞEY ÜRETEMEZ ve bunu
 *    kendi nöbetçim yakaladı: `deferGuvenliMi` gövdesi verilmeyen betiği
 *    `ICERIK_OKUNAMADI` ile GÜVENSİZ sayıyor (doğru davranış), yani gövde
 *    indirilmezse her aday eleniyor ve koşum "güvenli aday yok" diyor. Öneri
 *    üretemeyen bir öneri motoru, tam da bu turda kapatılan sınıfın kendisi.
 *
 * ⚠️ Adres çözülemeyen ya da indirilemeyen betik SESSİZCE ATLANMIYOR: haritaya
 *    girmiyor ve analiz onu "ölçülemedi" sayıp güvensiz eliyor. Yani indirme
 *    hatası "güvenli" tarafına düşmüyor.
 *
 * ⚠️ Aynı adres bir kez indiriliyor: bir sayfada aynı kütüphane iki kez
 *    çağrılabiliyor.
 */
export async function betikGovdeleriniIndir(betikler, {
  sayfaAdresi = null,
  getirici = safeGet,
  tavan = SAYFA_BASI_BETIK_INDIRME,
} = {}) {
  const icerikler = {};
  const adresler = [];
  for (const b of Array.isArray(betikler) ? betikler : []) {
    if (!b?.kaynak) continue;
    if (adresler.includes(b.kaynak)) continue;
    adresler.push(b.kaynak);
    if (adresler.length >= tavan) break;
  }

  for (const ham of adresler) {
    let tam;
    try {
      tam = sayfaAdresi ? new URL(ham, sayfaAdresi).toString() : new URL(ham).toString();
    } catch {
      continue; // göreli adres çözülemedi: ölçülemedi sayılır
    }
    try {
      const res = await getirici(tam, {
        maxRedirects: 3,
        validateStatus: () => true,
        maxContentLength: EN_FAZLA_BETIK_BAYT,
      });
      if (!res || res.status >= 400 || typeof res.data !== 'string') continue;
      /* ⚠️ Anahtar HAM adres: `scriptRiski` betiği sayfadaki `src` değeriyle
         arıyor, çözülmüş mutlak adresle değil. */
      icerikler[ham] = res.data;
    } catch (err) {
      logger.warn('[betik-erteleme] betik gövdesi alınamadı', { adres: tam, error: err?.message });
    }
  }
  return icerikler;
}

/**
 * Bir sayfadaki ertelenebilir betikleri bulur ve DEĞİŞİKLİK NESNELERİ üretir.
 *
 * ⚠️ SAF: ağ yok, veritabanı yok. Böylece kapıların hepsi tek tek test
 *    edilebiliyor ve "güvenli sayılan bir betik" senaryosu kurulabiliyor.
 *
 * @returns {{degisiklikler:Array, atlanan:Array, incelenen:number}}
 */
export function sayfaOnerileri(html, { sayfaAdresi = null, icerikler = {}, tavan = SAYFA_BASI_TAVAN } = {}) {
  const atlanan = [];
  const degisiklikler = [];
  if (typeof html !== 'string' || !html.trim()) {
    return { degisiklikler, atlanan, incelenen: 0 };
  }

  const betikler = scriptleriCozumle(html, { icerikler });
  const { $, kaynak } = belgeAyristir(html);
  let incelenen = 0;

  for (const betik of betikler) {
    if (degisiklikler.length >= tavan) {
      atlanan.push({ betik: betik.kaynak || betik.secici || null, sebep: 'TAVAN_DOLDU' });
      continue;
    }
    /* Satır içi betiğe `defer` eklemek hiçbir şey yapmıyor; motor bunu
       `SATIR_ICI_DEFER_ETKISIZ` ile söylüyor ama önce buradan eleniyor ki
       gereksiz analiz koşmasın. */
    if (!betik.kaynak) continue;
    incelenen += 1;

    const sonuc = deferGuvenliMi(html, betik.kaynak, { icerikler });
    /* ⚠️⚠️ `etkisiz` KONTROLÜ BUGÜN FAZLALIK ve bu BİLEREK duruyor. Ölçüldü:
       motor `etkisiz: true` derken her zaman `guvenli: false` da diyor (zaten
       defer, `async` var, satır içi, `type=module`), yani ikinci koşul bugün
       hiç ateşlenmiyor. Silmedim çünkü koruduğu şey ayrı bir cümle: "sayfayı
       bozmaz" ile "hiçbir şey yapmaz" farklı ve motor yarın ikisini ayırırsa
       hiçbir şey yapmayan bir öneri kullanıcıya yapacak iş varmış gibi
       görünürdü. Ölü dal olarak kalmasın diye motorun bu değişmezi
       (`etkisiz` ⇒ `!guvenli`) ayrı bir nöbetçiyle kilitli; değişmez
       bozulduğu gün o test kırmızıya döner ve burası gerçekten çalışmaya
       başlar. */
    if (!sonuc.guvenli || sonuc.etkisiz) {
      atlanan.push({
        betik: betik.kaynak,
        sebep: sonuc.etkisiz ? 'ETKISIZ' : 'GUVENLI_DEGIL',
        engeller: (sonuc.engeller || []).map((e) => e.kod),
      });
      continue;
    }

    /* ⚠️ Değişikliği `govde.js` üretiyor, elle dize kurulmuyor: `oncesi`
       alanının HAM kaynaktan kesilmesi gerekiyor, yoksa WordPress kanalında
       tam metin eşleşmesi tutmaz ve değişiklik sessizce uygulanmaz. */
    const el = $(`script[src="${betik.kaynak}"]`).get(0) || null;
    if (!el) {
      atlanan.push({ betik: betik.kaynak, sebep: 'OGE_BULUNAMADI' });
      continue;
    }
    const d = oznitelikDegisikligi({
      $,
      kaynak,
      element: el,
      ad: 'defer',
      deger: '',
      tur: TURLER.SCRIPT_DEFER.kod,
      hedef: 'govde',
      gerekce: sonuc.gerekce,
      id: `script-defer:${betik.kaynak}`,
    });
    if (d.hamEslesme === false) {
      atlanan.push({ betik: betik.kaynak, sebep: 'HAM_ESLESME_YOK', ayrinti: d.hamSebep });
      continue;
    }
    degisiklikler.push({ ...d, sayfaAdresi });
  }

  return { degisiklikler, atlanan, incelenen };
}

/**
 * Kiracı için betik erteleme önerileri üretir ve DEFTERE YAZAR.
 *
 * ⚠️⚠️ HİÇBİR ŞEY UYGULANMIYOR. Yazılan her satır `ONERILDI`; uygulama kademe
 *    2 olduğu için insan onayı istiyor ve bu katmanın onay/uygulama yetkisi
 *    YOK.
 */
export async function betikErtelemeOner({
  tenantId,
  kanal = 'WORDPRESS',
  enFazlaSayfa = EN_FAZLA_SAYFA,
  db = prisma,
  htmlGetir = sayfaHtml,
  /* ⚠️ Betik gövdesi çekici AYRI enjekte ediliyor: testte sayfa ile betik
     yanıtlarını ayrı ayrı kurabilmek gerekiyor. */
  betikGetir = safeGet,
} = {}) {
  if (!tenantId) throw new AppError('Site kimliği zorunlu.', 400);

  const belgeler = await db.contentDocument.findMany({
    where: { tenantId, isActive: true },
    select: { id: true, canonicalUrl: true },
    take: enFazlaSayfa,
  });
  if (!belgeler.length) {
    return { olculdu: false, sebep: SEBEP.SAYFA_YOK, sayfa: 0, incelenen: 0, uretilen: 0, yazilan: 0, atlanan: 0, sayfalar: [] };
  }

  const sayfalar = [];
  let incelenen = 0;
  let uretilen = 0;
  let yazilan = 0;
  let atlanan = 0;
  let zatenVardi = 0;

  for (const belge of belgeler) {
    if (!belge.canonicalUrl) continue;
    const html = await htmlGetir(belge.canonicalUrl);
    if (!html) {
      /* ⚠️ "Çekemedik" ile "ertelenecek betik yok" AYRI: ikisini birleştirmek,
         erişilemeyen bir sayfayı optimize edilmiş göstermek olurdu. */
      sayfalar.push({ adres: belge.canonicalUrl, durum: SEBEP.SAYFA_ALINAMADI, uretilen: 0, yazilan: 0 });
      continue;
    }

    /* ⚠️⚠️ GÖVDELER İNDİRİLİYOR, yoksa analiz her adayı "ölçülemedi" diye
       eliyor ve bu koşum yapısal olarak hiçbir şey üretemiyor. */
    const betikler = scriptleriCozumle(html);
    const icerikler = await betikGovdeleriniIndir(betikler, {
      sayfaAdresi: belge.canonicalUrl,
      getirici: betikGetir,
    });
    const sonuc = sayfaOnerileri(html, { sayfaAdresi: belge.canonicalUrl, icerikler });
    incelenen += sonuc.incelenen;
    uretilen += sonuc.degisiklikler.length;
    atlanan += sonuc.atlanan.length;

    let sayfaYazilan = 0;
    for (const d of sonuc.degisiklikler) {
      try {
        const satir = await degisiklikYaz({
          tenantId,
          sayfaUrl: belge.canonicalUrl,
          tur: d.tur,
          hedef: d.hedef,
          kanal,
          secici: d.secici,
          oncesi: d.oncesi,
          sonrasi: d.sonrasi,
          gerekce: d.gerekce,
          db,
        });
        if (satir?.yeni === false) zatenVardi += 1;
        else sayfaYazilan += 1;
      } catch (err) {
        logger.warn('[betik-erteleme] öneri deftere yazılamadı', { tenantId, error: err?.message });
        atlanan += 1;
      }
    }
    yazilan += sayfaYazilan;
    sayfalar.push({
      adres: belge.canonicalUrl,
      durum: 'OLCULDU',
      incelenen: sonuc.incelenen,
      uretilen: sonuc.degisiklikler.length,
      yazilan: sayfaYazilan,
      atlanan: sonuc.atlanan.length,
    });
  }

  return {
    olculdu: true,
    /* ⚠️ "Sayfaları inceledik ve güvenli aday çıkmadı" ile "hiç bakmadık"
       farklı cümleler; ikincisi yukarıda ayrı sebeple dönüyor. */
    sebep: uretilen ? null : (incelenen ? SEBEP.GUVENLI_ADAY_YOK : SEBEP.BETIK_YOK),
    sayfa: sayfalar.length,
    incelenen,
    uretilen,
    yazilan,
    zatenVardi,
    atlanan,
    sayfalar,
  };
}

export default { betikErtelemeOner, sayfaOnerileri, sayfaHtml, SEBEP, EN_FAZLA_SAYFA, SAYFA_BASI_TAVAN };
