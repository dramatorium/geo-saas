/**
 * AJAN İŞ KAYIT DEFTERİ: manifest adını GERÇEK işe bağlar.
 *
 * ⚠️⚠️ NEDEN AYRI DOSYA. `ajaniKosur` işi bir FONKSİYON olarak alıyor
 *    (`calistir`) ve fonksiyon kuyruğa serileştirilemez. Kuyruktan çıkan iş
 *    yalnız bir AD taşıyor; o adı koda çeviren yer burası.
 *
 * ⚠️⚠️ MANİFEST SÖZLEŞME, BU DOSYA UYGULAMA. İkisi AYRI kalmalı: manifest
 *    "bu ajan ne yapabilir, ne kadar harcayabilir, onay ister mi" diyor ve
 *    güvenlik sınırı; burası "o iş hangi fonksiyon" diyor. Manifesti olmayan
 *    bir iş çalıştırılamaz (aşağıdaki kapı) ve işi olmayan bir manifest de
 *    kuyruğa alınamaz (nöbetçi).
 *
 * ⚠️ `icerik-yayini` BURADA YOK, bilerek: manifesti tanımlı ama üretimde
 *    çağıranı yok (otomatik yayın kararı bekliyor). İşi olmayan manifest
 *    kuyruğa alınmaya çalışılırsa AÇIK bir hata veriyor, sessizce hiçbir şey
 *    yapmıyor.
 */

import prisma from '../db/prisma.js';
import { AppError } from '../../middleware/errorHandler.js';
import { refreshTenantFaqs } from '../boost/faqGenerator.js';

/**
 * Ad -> iş. Her iş DÜZ bir girdi nesnesi alıyor (`{ tenantId, ...girdi }`) ve
 * manifestin `ciktiSemasi`na uyan bir sonuç döndürüyor.
 * Kota/plan kapıları işin KENDİ içinde (bu depoda kural: kapı üretenin içinde).
 */
export const ISLER = Object.freeze({
  /**
   * ⚠️⚠️ İŞ, MANİFESTİN BEYAN ETTİĞİ ŞEKLE UYARLIYOR. `refreshTenantFaqs` bir
   *    DİZİ döndürüyor; manifest ise `{ sssSayisi, degisti }` beyan ediyor ve
   *    koşum çıktıyı o şemaya göre doğruluyor. Uyarlamayı burada yapmak,
   *    servisin imzasını ajan sözleşmesine göre eğip bükmekten iyi: aynı servisi
   *    boost akışı da çağırıyor.
   *
   * ⚠️⚠️ `null` DÖNÜŞÜ "0 SSS" DEĞİL. `refreshTenantFaqs` hatayı yutup `null`
   *    dönüyor (bilinçli degrade). Bunu `sssSayisi: 0`a çevirmek "tazeledik,
   *    hiç soru çıkmadı" demek olurdu; oysa gerçek "ölçemedik". Bu yüzden
   *    degrade işaretli bir hata fırlatılıyor ve koşum DEGRADED oluyor.
   */
  'sss-tazeleme': async ({ tenantId }) => {
    const oncekiSayi = await sssSayisiniOku(tenantId);
    const faqs = await refreshTenantFaqs(tenantId);
    if (faqs === null) {
      const e = new Error('SSS tazelenemedi (site metni ya da model erişilemedi)');
      e.kod = 'FAQ_DEGRADED';
      e.degrade = true;
      throw e;
    }
    return { sssSayisi: faqs.length, degisti: faqs.length !== oncekiSayi };
  },

  'icerik-munazarasi': munazaraIsi,
});

/**
 * ⚠️⚠️ MÜNAZARA ARTIK GERÇEKTEN ÇAĞRILIYOR. `munazaraYurut` ve
 *    `kitleElestirmeni` yazılmıştı ama kod tabanında hiçbir çağıranı yoktu;
 *    bu depoda üç kez yakalanan sınıf ("kod pakette var" ≠ "kod çağrılıyor").
 *
 * ⚠️ Eleştirmenler `generate` üzerinden koşuyor ve her çağrı prompt künyesi
 *    taşıyor, yani maliyet ve sürüm kaydı kendiliğinden düşüyor.
 */
async function munazaraIsi({ tenantId, revisionId }) {
  const { revizyonMunazarasi } = await import('./munazaraKosumu.js');
  const { generate } = await import('../llm/generate.js');
  const { promptKunyesi } = await import('../llm/promptKaydi.js');
  const { kirmiziTakimIstemi } = await import('./munazara.js');
  const { personaIstemi } = await import('../audience/ikiz.js');

  const jsonAyikla = (metin) => {
    /* ⚠️ MODEL ÇIKTISI VERİ: yalnız ayrıştırılıyor, hiçbir yerde
       çalıştırılmıyor. Bozuk JSON "şüphe yok" değil, boş liste + üst katmanda
       ölçülemedi sayımı. */
    try {
      const m = String(metin || '').match(/\{[\s\S]*\}/);
      return m ? JSON.parse(m[0]) : null;
    } catch { return null; }
  };

  const sonuc = await revizyonMunazarasi({
    tenantId,
    revisionId,
    kirmiziFn: async ({ metin, olgular }) => {
      const { istem } = kirmiziTakimIstemi({ metin, olgular });
      const { answer } = await generate(istem, { locale: 'tr', grounding: false, kunye: promptKunyesi('kirmizi-takim') });
      return jsonAyikla(answer) || { supheler: [] };
    },
    kitleCagirFn: async ({ persona, istem }) => {
      const { answer } = await generate(istem, { locale: 'tr', grounding: false, kunye: promptKunyesi('sentetik-kitle') });
      return jsonAyikla(answer) || { endiseler: [] };
    },
  });

  return {
    calisti: sonuc.calisti,
    sebep: sonuc.sebep || undefined,
    sonuc: sonuc.rapor?.sonuc || undefined,
    supheSayisi: sonuc.rapor ? (sonuc.rapor.supheler || []).length : undefined,
  };
}

/** Tazeleme öncesi SSS sayısı; `degisti` iddiası bunun üzerine kuruluyor. */
async function sssSayisiniOku(tenantId) {
  const t = await prisma.tenant.findUnique({ where: { id: tenantId } });
  return Array.isArray(t?.faqItems) ? t.faqItems.length : 0;
}

/** İşi getirir; olmayan ad sessizce geçmez. */
export function isAl(ajanAdi) {
  const is = ISLER[ajanAdi];
  if (typeof is !== 'function') {
    throw new AppError(`Bu otomatik işin uygulaması yok: ${ajanAdi}`, 400, {
      code: 'AGENT_WORK_MISSING',
    });
  }
  return is;
}

/** Kuyruğa alınabilir mi (manifest + iş birlikte var mı). */
export function calistirilabilir(ajanAdi) {
  return typeof ISLER[ajanAdi] === 'function';
}

export default { ISLER, isAl, calistirilabilir };
