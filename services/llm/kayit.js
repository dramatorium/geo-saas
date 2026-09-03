/**
 * LLM ÇAĞRI KAYDI: her üretken çağrı için bir satır.
 *
 * ⚠️⚠️ ÇAĞRI NOKTALARINA DOKUNULMUYOR, BAĞLAM `AsyncLocalStorage`DAN GELİYOR.
 *    `generate()` bugün 13 yerden çağrılıyor (boostEngine, faqGenerator,
 *    semanticExtractor, contentDrafts, discoveryEngine, reportGenerator,
 *    aiStrategist, actionWriter, aiWriter, queryFunnel, queryGenerator,
 *    tenantController). Hepsine "hangi kiracı adına çalışıyorsun" parametresi
 *    eklemek 13 imza değişikliği demekti ve BİR yerde unutmak, o çağrının
 *    maliyetini sessizce kayıt dışı bırakırdı.
 *    `services/observability/izlem.js` bu bağlamı zaten taşıyor ve zaten HER
 *    yolda kuruluyor:
 *      HTTP  -> `middleware/izlemBaglami.js`
 *      Kuyruk -> `services/queue/worker.js` (`izlemIle` + `isBaglami`)
 *      Cron  -> `services/scheduler/agentHeartbeat.js` (`izlemIle`)
 *    Yani maliyet kaydı, var olan zincire takılıyor; yeni bir zincir kurmuyor.
 *
 * ⚠️⚠️ KAYIT ASLA ÜRETİMİ DÜŞÜRMEZ. Bu satır bir ÖLÇÜM; veritabanı yazımı
 *    başarısız olursa müşterinin içerik üretimi ya da taraması BUNUN yüzünden
 *    patlamamalı. Hata yutuluyor ama SESSİZ DEĞİL: `logger.warn` ile yazılıyor,
 *    yani kaybolan ölçüm log'da görünür. Aynı desen `services/citation/
 *    engines/index.js` içindeki `frenYazimiTopla` ile ölçülmüştü.
 *
 * ⚠️ TOPLAYICI TEST KOLAYLIĞI DEĞİL ZORUNLULUK. Yazım ateşle-unut olduğu için
 *    test, iddiayı kontrol etmeden önce yazımın bitmesini bekleyemez ve süit
 *    yarış kazanır. `yazimlar` dizisi verilirse söz oraya ekleniyor ve çağıran
 *    `await Promise.all(...)` diyebiliyor.
 */

import prisma from '../db/prisma.js';
import logger from '../logger.js';
import { izlem } from '../observability/izlem.js';
import { jetonCikar, modelAdi, maliyetHesapla, FIYAT_DURUMU } from './maliyet.js';

/**
 * Çağrının amacını bağlamdan türetir.
 *
 * ⚠️ AMAÇ ÇAĞRI NOKTASINDAN DEĞİL BAĞLAMDAN OKUNUYOR (bkz. dosya başı). Bağlam
 *    zaten `kaynak` ('job' | 'cron' | 'http'), `kuyruk`, `jobType` ve `is`
 *    alanlarını taşıyor. Bu, çağrı başına ayrı bir etiket kadar ince değil ama
 *    HİÇBİR imza değiştirmeden "bu para hangi iş için yandı" sorusunu
 *    cevaplıyor. Daha ince kırılım gerektiğinde çağrı noktası `opts.amac`
 *    geçebilir; o zaman bu türetme devre dışı kalır.
 */
export function amacBelirle(baglam, acikAmac = null) {
  if (typeof acikAmac === 'string' && acikAmac.trim()) return acikAmac.trim().slice(0, 80);
  if (!baglam) return 'bilinmiyor';
  const aday = baglam.jobType || baglam.is || baglam.kuyruk || baglam.kaynak;
  return typeof aday === 'string' && aday.trim() ? aday.trim().slice(0, 80) : 'bilinmiyor';
}

/**
 * Bir LLM çağrısını kaydeder. Hiçbir koşulda fırlatmaz.
 *
 * @param {object} o
 * @param {string} o.saglayici 'gemini' | 'openai'
 * @param {object|null} o.raw Sağlayıcının ham yanıtı (jetonlar buradan okunur).
 * @param {boolean} o.basarili
 * @param {string|null} [o.hataKodu]
 * @param {number} o.sureMs
 * @param {string|null} [o.amac]
 * @param {{ad:string, surum:number}|null} [o.kunye] `promptKaydi.js` künyesi.
 * @param {boolean} [o.grounding]
 * @param {Array<Promise>|null} [o.yazimlar] Verilirse söz buraya eklenir.
 */
export function llmCagrisiKaydet({
  saglayici,
  raw = null,
  basarili = true,
  hataKodu = null,
  sureMs = 0,
  amac = null,
  kunye = null,
  grounding = false,
  yazimlar = null,
  db = prisma,
} = {}) {
  const soz = (async () => {
    try {
      const baglam = izlem();
      const jeton = jetonCikar(raw, saglayici);
      const model = modelAdi(raw, saglayici);
      const { mikroUsd, durum } = basarili
        ? maliyetHesapla({
            model, girdi: jeton.girdi, cikti: jeton.cikti,
            dusunce: jeton.dusunce, ciftSayim: jeton.ciftSayim === true,
          })
        /* ⚠️ BAŞARISIZ ÇAĞRIDA MALİYET HESAPLANMIYOR ama SATIR YAZILIYOR.
           Sağlayıcı hata döndürdüğünde jeton gövdesi de gelmiyor, yani
           hesaplanacak bir şey yok; ama çağrının YAPILDIĞI bilgisi duruyor.
           Başarısız çağrıları hiç yazmamak, "sağlayıcı bugün 400 kez patladı"
           gibi bir teşhisi imkânsız kılardı. */
        : { mikroUsd: null, durum: FIYAT_DURUMU.JETON_YOK };

      await db.llmCall.create({
        data: {
          izlemId: baglam?.izlemId || null,
          workspaceId: baglam?.workspaceId || null,
          tenantId: baglam?.tenantId || null,
          amac: amacBelirle(baglam, amac),
          /* ⚠️ KÜNYESİZ ÇAĞRI `null` YAZIYOR, uydurma bir ad DEĞİL. Künyesiz
             kalan bir çağrı noktası olursa kayıt bunu açıkça söylemeli;
             `test/prompt-kaydi.test.js` zaten künyesiz çağrı noktasını
             kırmızı veriyor, yani bu alan üretimde dolu olmalı. */
          promptAdi: typeof kunye?.ad === 'string' ? kunye.ad.slice(0, 80) : null,
          promptSurumu: Number.isInteger(kunye?.surum) ? kunye.surum : null,
          saglayici: String(saglayici || 'bilinmiyor').slice(0, 40),
          model: model ? String(model).slice(0, 120) : null,
          grounding: Boolean(grounding),
          girdiJeton: jeton.girdi,
          ciktiJeton: jeton.cikti,
          dusunceJeton: jeton.dusunce,
          toplamJeton: jeton.toplam,
          jetonKaynagi: jeton.kaynak,
          maliyetMikroUsd: mikroUsd,
          fiyatDurumu: durum,
          basarili: Boolean(basarili),
          hataKodu: hataKodu ? String(hataKodu).slice(0, 80) : null,
          sureMs: Number.isFinite(sureMs) ? Math.max(0, Math.round(sureMs)) : 0,
        },
      });
    } catch (err) {
      logger.warn('[llm] maliyet kaydı yazılamadı', { error: err?.message, saglayici });
    }
  })();

  if (Array.isArray(yazimlar)) yazimlar.push(soz);
  return soz;
}

export default { llmCagrisiKaydet, amacBelirle };
