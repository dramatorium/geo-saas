/**
 * Bilgi katmanının KAYNAKLARI: hangi tablodan hangi metin parçası çıkar.
 *
 * ⚠️⚠️ AYRI DOSYA, ÇÜNKÜ SAF. Kaynak toplama veritabanı okumasından ayrılınca
 *    "hangi alan indekslendi" sorusu testle sabitlenebiliyor. Bu, sessizce
 *    kayan bir yer: bir alan eklenip buraya yazılmazsa indeks eksik kalır ve
 *    arama sonucu "yok" der; oysa bilgi duruyordur.
 *
 * ⚠️⚠️ İÇERİĞİN TAMAMI DEĞİL, ANLAMI TAŞIYAN KISMI alınıyor. `contentHtml`
 *    binlerce karakter ve büyük kısmı biçimlendirme; gömme modelinin penceresi
 *    512 token. Uzun HTML'i gömmek, vektörü giriş paragrafına indirger ve
 *    benzerliği gürültüye boğar.
 */

import { createHash } from 'node:crypto';

/** Tek parçanın en fazla karakteri (Python tarafındaki tavanla aynı düzen). */
export const PARCA_TAVANI = 4000;

export function metinOzeti(metin) {
  return createHash('sha256').update(String(metin)).digest('hex').slice(0, 32);
}

function temiz(v, tavan = PARCA_TAVANI) {
  if (typeof v !== 'string') return '';
  return v.replace(/\s+/g, ' ').trim().slice(0, tavan);
}

function ekle(liste, kaynak, kaynakId, baslik, metin) {
  const govde = temiz(metin);
  /* ⚠️ Çok kısa metin gömülmüyor: 3-4 kelimelik bir parçanın vektörü hemen her
     şeye orta derecede benziyor ve sonuç listesini kirletiyor. */
  if (govde.length < 24) return;
  liste.push({ kaynak, kaynakId: String(kaynakId), baslik: temiz(baslik, 200) || null, metin: govde });
}

/**
 * Kiracının indekslenebilir metin parçalarını çıkarır.
 *
 * @param {{tenant, stratejiBelgeleri?, icerikTaslaklari?, markaProfili?}} veri
 * @returns {Array<{kaynak, kaynakId, baslik, metin}>}
 */
export function parcalariCikar({ tenant, stratejiBelgeleri = [], icerikTaslaklari = [], markaProfili = null } = {}) {
  const parcalar = [];
  if (!tenant) return parcalar;

  /* SSS: JSON alan, tablo değil. Kimlik olarak dizideki sıra kullanılıyor;
     ⚠️ sıra değişirse aynı metin farklı kimlikle yeniden gömülür. Kabul
     edilebilir: SSS listesi seyrek ve toplu güncelleniyor, alternatifi
     (metin özetini kimlik yapmak) metin düzeltildiğinde satırı öksüz bırakırdı. */
  const sss = Array.isArray(tenant.faqItems) ? tenant.faqItems : [];
  sss.forEach((s, i) => {
    const soru = temiz(s?.question, 300);
    const cevap = temiz(s?.answer);
    if (soru || cevap) ekle(parcalar, 'SSS', `sss-${i}`, soru, `${soru}\n${cevap}`);
  });

  for (const b of stratejiBelgeleri) {
    ekle(parcalar, 'STRATEJI', b.id, b.baslik, `${b.baslik || ''}\n${b.govde || ''}`);
  }

  for (const t of icerikTaslaklari) {
    ekle(parcalar, 'ICERIK', t.id, t.title, `${t.title || ''}\n${t.shortAnswer || ''}`);
  }

  const sorgular = Array.isArray(tenant.trackedQueries) ? tenant.trackedQueries : [];
  sorgular.forEach((q, i) => ekle(parcalar, 'IZLENEN_SORGU', `sorgu-${i}`, null, q));

  if (markaProfili) {
    for (const [alan, deger] of [
      ['garanti', markaProfili.warrantyTerms],
      ['teslimat', markaProfili.deliveryTerms],
      ['ton', markaProfili.toneOfVoice],
    ]) {
      ekle(parcalar, 'MARKA_OLGUSU', alan, alan, deger);
    }
    const teklifler = Array.isArray(markaProfili.offerings) ? markaProfili.offerings : [];
    teklifler.forEach((o, i) => {
      const ad = temiz(o?.name, 200);
      ekle(parcalar, 'MARKA_OLGUSU', `teklif-${i}`, ad, `${ad}\n${temiz(o?.description)}`);
    });
  }

  return parcalar;
}

export default { parcalariCikar, metinOzeti, PARCA_TAVANI };
