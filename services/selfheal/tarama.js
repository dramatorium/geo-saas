/**
 * KENDİ KENDİNİ ONARMA — SİNYAL TOPLAMA ve ÖNERİ AÇMA.
 *
 * ⚠️⚠️ İKİNCİ GÖZLEMLENEBİLİRLİK KATMANI KURULMADI. Sinyaller ZATEN yazılan
 *    tablolardan okunuyor: `LlmCall` (sağlayıcı, hata kodu, süre, fiyat durumu)
 *    ve `AgentRun` (koşum durumu). Ayrı bir "sağlık metriği" tablosu açmak,
 *    aynı olayı iki yerde saymak olurdu.
 *
 * ⚠️⚠️ ÖNERİLER MEVCUT ONAY KUYRUĞUNA GİDİYOR (`services/agents/onay.js`).
 *    İkinci bir onay akışı kurulmadı: kullanıcı zaten oradaki kuyruğa bakıyor
 *    ve tek bir yerde karar veriyor.
 *
 * ⚠️⚠️ HİÇBİR ÇARE BURADAN UYGULANMIYOR. Bu modül yalnız TEŞHİS EDER ve ÖNERİ
 *    AÇAR. Uygulama, onay tüketildikten sonra ilgili ajanın işi.
 */

import prisma from '../db/prisma.js';
import { teshisEt, CARELER } from './teshis.js';
import { onayTalebiAc } from '../agents/onay.js';
import logger from '../logger.js';
import { gorunumuDogrula } from '../ui/gorunumSemasi.js';

/** Tarama penceresi. Kısa: arıza örüntüsü tazeyken görülmeli. */
export const PENCERE_SAAT = 6;
/** Tek taramada açılacak en fazla öneri (onay kuyruğu boğulmasın). */
export const ONERI_TAVANI = 5;
/** Öz-onarım teşhis sürümü. Eşikler değişince artar; eski öneriler kıyaslanmasın. */
export const OZ_ONARIM_SURUMU = 1;

/**
 * `LlmCall` ve `AgentRun`dan sinyalleri sayar.
 *
 * ⚠️ HER ŞEY `workspaceId` KAPSAMINDA: bir çalışma alanının arızası başka bir
 *    çalışma alanının önerisini üretemez.
 */
export async function sinyalleriTopla({ workspaceId, simdi = Date.now(), db = prisma } = {}) {
  if (!workspaceId) throw new Error('sinyalleriTopla: workspaceId zorunlu');
  const baslangic = new Date(simdi - PENCERE_SAAT * 3600 * 1000);

  const cagrilar = await db.llmCall.findMany({ where: { workspaceId, createdAt: { gte: baslangic } } });

  const harita = new Map();
  for (const c of cagrilar) {
    const ad = c.saglayici || 'bilinmiyor';
    if (!harita.has(ad)) harita.set(ad, { saglayici: ad, toplam: 0, basarisiz: 0, fiyatsiz: 0, kodlar: {} });
    const s = harita.get(ad);
    s.toplam += 1;
    if (c.basarili === false) {
      s.basarisiz += 1;
      const kod = String(c.hataKodu || 'bilinmiyor').toLowerCase();
      s.kodlar[kod] = (s.kodlar[kod] || 0) + 1;
    }
    /* ⚠️ "FİYATI YOK" ile "JETON YOK" AYRI: ikincisi sağlayıcının jeton
       döndürmemesi, birincisi bizim fiyat tablomuzun eksikliği. Yalnız
       birincisi bir yapılandırma bulgusudur. */
    if (c.fiyatDurumu === 'FIYAT_YOK') s.fiyatsiz += 1;
  }

  const kosumlar = await db.agentRun.findMany({ where: { workspaceId, baslangic: { gte: baslangic } } });
  const ajanHarita = new Map();
  /* ⚠️ ARDIŞIK RET, TOPLAM RET DEĞİL: 20 koşumun 5'i dağınık biçimde düşmüşse
     bu normal gürültü; art arda 3 düşmek bir örüntü. Sıralama en yeniden
     eskiye, ilk başarıda sayaç duruyor. */
  const sirali = [...kosumlar].sort((a, b) => new Date(b.baslangic) - new Date(a.baslangic));
  for (const k of sirali) {
    const ad = k.ajanAdi || 'bilinmiyor';
    if (!ajanHarita.has(ad)) ajanHarita.set(ad, { ajanAdi: ad, ardisikRet: 0, bitti: false });
    const a = ajanHarita.get(ad);
    if (a.bitti) continue;
    if (k.durum === 'FAILED') a.ardisikRet += 1;
    else a.bitti = true;
  }

  return {
    pencereSaat: PENCERE_SAAT,
    saglayicilar: [...harita.values()].sort((a, b) => a.saglayici.localeCompare(b.saglayici)),
    ajanlar: [...ajanHarita.values()].map(({ ajanAdi, ardisikRet }) => ({ ajanAdi, ardisikRet })),
  };
}

/**
 * Tarar, teşhis eder ve İÇ DÜĞME çareleri için onay talebi açar.
 *
 * ⚠️⚠️ YALNIZ `IC_DUGME` ÇARELERİ İÇİN ONAY AÇILIYOR. `INSAN_ISI` bulguları
 *    rapora giriyor ama onay talebi ÜRETMİYOR: onay, "onayla ve uygulansın"
 *    demek; uygulanamayacak bir şey için onay istemek kuyruğu çöple doldurur
 *    ve gerçek onayların değerini düşürür.
 *
 * ⚠️ AYNI BULGU İÇİN AÇIK ÖNERİ VARSA İKİNCİSİ AÇILMIYOR: her taramada aynı
 *    talebi tekrar açmak, kuyruğu tek bir arızanın kopyalarıyla doldururdu.
 */
export async function tarayipOner({ workspaceId, tenantId = null, simdi = Date.now(), db = prisma } = {}) {
  const sinyaller = await sinyalleriTopla({ workspaceId, simdi, db });
  const bulgular = teshisEt(sinyaller);

  const acilabilir = bulgular.filter((b) => b.care === CARELER.IC_DUGME).slice(0, ONERI_TAVANI);
  const mevcut = await db.ajanOnayi.findMany({ where: { workspaceId, durum: 'BEKLIYOR' } });
  const acikKodlar = new Set(mevcut.map((o) => o?.onerilenDegisiklik?.bulguKodu).filter(Boolean));

  const acilan = [];
  for (const b of acilabilir) {
    const anahtar = `${b.kod}:${b.saglayici || '-'}`;
    if (acikKodlar.has(anahtar)) continue;
    try {
      const onay = await onayTalebiAc({
        ajanAdi: 'oz-onarim',
        ajanSurumu: OZ_ONARIM_SURUMU,
        /* ⚠️ ÖZET = KULLANICININ OKUYACAĞI TEK CÜMLE. Onay kaydı özetsiz
           açılamıyor (bkz. onay.js) ve bu doğru: neyi onayladığını okuyamayan
           kişi karar vermiyor, yalnız tıklıyor. */
        ozet: b.baslik,
        workspaceId,
        tenantId,
        gerekce: b.baslik,
        onerilenDegisiklik: { bulguKodu: anahtar, kod: b.kod, saglayici: b.saglayici, olcum: b.olcum },
        riskNotu: b.ayrinti,
        db,
      });
      acikKodlar.add(anahtar);
      acilan.push({ onayId: onay.id, bulgu: b.kod, saglayici: b.saglayici });
    } catch (err) {
      logger.warn('[oz-onarim] öneri açılamadı', { workspaceId, bulgu: b.kod, error: err?.message });
    }
  }

  return {
    pencereSaat: PENCERE_SAAT,
    sinyaller,
    bulgular,
    acilanOneri: acilan,
    /* ⚠️ BULGU YOKKEN "SİSTEM SAĞLIKLI" DENMİYOR: örnek az olabilir, tarama
       penceresi dar olabilir. Söylenen şey yalnız "bu pencerede örüntü
       görülmedi". */
    not: bulgular.length
      ? null
      : `Son ${PENCERE_SAAT} saatte bilinen bir arıza örüntüsü görülmedi. Bu, sistemin sorunsuz olduğu anlamına gelmez.`,
  };
}

/**
 * Tarama sonucunu PANELİN ÇİZEBİLECEĞİ görünüm ağacına çevirir.
 *
 * ⚠️⚠️ BURADA HTML ÜRETİLMİYOR. Çıktı, `services/ui/gorunumSemasi.js`teki kapalı
 *    sözlükten seçilmiş düğümler; panel onları `textContent` ile çiziyor.
 *    Bulgu metinleri (`baslik`, `ayrinti`) sabit ve BİZİM yazdığımız cümleler,
 *    ama yine de doğrulayıcıdan geçiyor: bir gün bu metinler kullanıcı ya da
 *    model kaynaklı olursa kapı zaten yerinde olsun.
 *
 * ⚠️ ÖLÇÜM SAYILARI `olcum` bileşeninde ve YANINDA PENCERE YAZILI: "3 hata"
 *    tek başına bir şey ifade etmiyor, "son 6 saatte 20 çağrının 15'i" ediyor.
 */
export function taramaGorunumu(sonuc) {
  const dugumler = [{ tur: 'baslik', metin: 'Otomatik arıza taraması' }];

  if (!sonuc?.bulgular?.length) {
    dugumler.push({ tur: 'paragraf', metin: sonuc?.not || 'Bilinen bir arıza örüntüsü görülmedi.' });
    return gorunumuDogrula(dugumler);
  }

  dugumler.push({
    tur: 'paragraf',
    metin: `Son ${sonuc.pencereSaat} saatte ${sonuc.bulgular.length} örüntü görüldü.`,
  });

  for (const b of sonuc.bulgular) {
    const cocuklar = [
      { tur: 'rozet', metin: b.care === 'IC_DUGME' ? 'Onayınızla düzeltilebilir' : 'Sizin bakmanız gerekiyor', ton: b.care === 'IC_DUGME' ? 'uyari' : 'notr' },
      { tur: 'paragraf', metin: b.ayrinti },
    ];
    const o = b.olcum || {};
    if (Number.isFinite(o.toplam)) {
      cocuklar.push({
        tur: 'olcum',
        etiket: 'Ölçüm',
        deger: `${o.toplam} çağrı`,
        not: `son ${sonuc.pencereSaat} saat`,
      });
    }
    dugumler.push({ tur: 'kart', baslik: b.baslik, cocuklar });
  }

  if (sonuc.acilanOneri?.length) {
    dugumler.push({ tur: 'uyari', metin: `${sonuc.acilanOneri.length} düzeltme onayınızı bekliyor.`, ton: 'uyari' });
    dugumler.push({ tur: 'dugme', metin: 'Onay bekleyenlere git', eylem: 'onaylariAc' });
  }

  return gorunumuDogrula(dugumler);
}

export default { sinyalleriTopla, tarayipOner, taramaGorunumu, PENCERE_SAAT, ONERI_TAVANI };
