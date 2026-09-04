/**
 * AJAN MANİFESTİ: bir ajanın ne yapabileceğinin sürümlü, denetlenebilir tanımı.
 *
 * ⚠️⚠️ MANİFESTLER KODDA, VERİTABANINDA DEĞİL. Bilinçli ve güvenlik gerekçeli:
 *    araç izin listesi ve bütçe tavanı bir GÜVENLİK SINIRI. Veritabanından
 *    düzenlenebilir olsaydı, bir ajanın neyi çağırabileceğini ve ne kadar
 *    harcayabileceğini değiştirmek kod incelemesinden GEÇMEDEN mümkün olurdu.
 *    Bu depo aynı kararı zaten iki yerde vermiş: `config/plans.js` (kota) ve
 *    `services/connectors/registry.js` (hangi platforma yazabiliriz).
 *    ⚠️ Sonuç: yeni bir ajan eklemek DEPLOY gerektirir. Bu bir maliyet değil,
 *       istenen davranış.
 *
 * ⚠️⚠️ İKİNCİ DURUM SÖZLÜĞÜ KURULMADI. Koşum durumu `AnalysisState`
 *    (PENDING/RUNNING/COMPLETED/FAILED/DEGRADED) ile ifade ediliyor; o enum
 *    zaten tam bu anlamları taşıyor ve `DEGRADED`i "kısmen çalıştı, sonuç
 *    EKSİK" diye tanımlıyor. Ajanlara özel yeni bir enum, aynı kavramın iki
 *    adı olurdu.
 *
 * ⚠️⚠️ BÜTÇE BUGÜN SONRADAN-KONTROL, ÖNCEDEN-KAPI DEĞİL. Dürüstçe yazılıyor:
 *    bir LLM çağrısının maliyeti ancak çağrı DÖNDÜKTEN sonra biliniyor
 *    (jetonlar yanıtta geliyor). `enFazlaMaliyetMikroUsd` bu yüzden koşum
 *    BİTİNCE ve çok adımlı ajanlarda ADIMLAR ARASINDA denetleniyor; tek bir
 *    çağrının kendi başına tavanı aşmasını engellemiyor.
 *    ⚠️ Bunu "bütçe koruması var" diye yazmak, bu depoda üç kez yakalanan
 *       abartılı iddia sınıfına girerdi. Gerçek koruma şu: kaçak bir DÖNGÜ
 *       (retry fırtınası, adım tekrarı) ilk aşımda kesilir.
 */

import { AppError } from '../../middleware/errorHandler.js';

/** Bir ajanın beyan edebileceği araçlar. Beyan edilmeyen araç kullanılamaz. */
export const ARACLAR = Object.freeze([
  'llm.uret', // services/llm/generate.js
  'site.oku', // çekilen sayfa metni (güvenilmeyen içerik)
  'tenant.oku',
  'tenant.yaz',
  'kuyruk.ekle',
]);

const ZORUNLU_ALANLAR = [
  'ad', 'surum', 'amac', 'izinliAraclar', 'enFazlaCagri',
  'enFazlaMaliyetMikroUsd', 'zamanAsimiMs', 'onayGerekir', 'disIslem',
];

/**
 * Kayıtlı ajanlar.
 *
 * ⚠️ `onayGerekir` ve `disIslem` BİRLİKTE okunur: dış dünyaya çıkan
 *    (müşterinin sitesine yazan, sosyal gönderi atan, PR açan) bir ajan
 *    `disIslem: true` taşır ve `onayGerekir: false` OLAMAZ. Şekil denetimi
 *    bunu açılışta reddediyor.
 */
export const AJANLAR = Object.freeze({
  'sss-tazeleme': Object.freeze({
    ad: 'sss-tazeleme',
    surum: 1,
    amac: 'Site içeriği değiştiğinde işletmenin sık sorulan soru setini tazeler.',
    izinliAraclar: Object.freeze(['llm.uret', 'site.oku', 'tenant.oku', 'tenant.yaz']),
    /* Ölçüldü, tahmin değil: `refreshTenantFaqs` bir `generate()` çağrısı
       yapıyor. Tavan 2, çünkü Gemini düşerse OpenAI'a fallback ediliyor ve
       o İKİNCİ bir sağlayıcı çağrısı demek (ikisi de ayrı satır yazıyor). */
    enFazlaCagri: 2,
    /* ~0,005 USD. Ölçülen gerçek çağrı 59 jeton mertebesinde; tavan iki
       büyüklük üstünde, yani normal kullanımı KESMİYOR, kaçak döngüyü kesiyor.
       ⚠️ Fiyat tablosu tanımlı değilse maliyet `null` gelir ve tavan
          DENETLENEMEZ; koşum o zaman `butceOlculemedi` ile işaretleniyor,
          sessizce "geçti" sayılmıyor. */
    enFazlaMaliyetMikroUsd: 5000,
    zamanAsimiMs: 120_000,
    // Kendi veritabanımıza yazıyor, müşterinin sitesine DEĞİL.
    onayGerekir: false,
    disIslem: false,
    promptlar: Object.freeze(['sss-uretimi']),
  }),

  /* ⚠️⚠️ BU AJANIN ÜRETİMDE ÇAĞIRANI HENÜZ YOK ve bu bilerek. Manifest, onay
     kapısının GERÇEK bir dış-işlem ajanıyla sınanabilmesi için tanımlı;
     çağıran, otomatik yayının hangi kanalda kabul edilebilir olduğuna dair
     ürün kararı verildikten sonra bağlanacak (bugün `autoPublishApprovedDrafts`
     nöbette onaylı taslakları KENDİLİĞİNDEN yayınlıyor ve bu davranışı
     kullanıcı kararı olmadan değiştirmiyoruz).
     ⚠️ "Kullanılmıyor diye silme": kapının dış-işlem yolunu sınayan testler
        buna dayanıyor ve `sss-tazeleme` onay gerektirmediği için o yolu
        sınayamıyor. */
  'icerik-yayini': Object.freeze({
    ad: 'icerik-yayini',
    surum: 1,
    amac: 'Onaylanmış içerik taslağını müşterinin sitesine yayınlar.',
    izinliAraclar: Object.freeze(['tenant.oku', 'kuyruk.ekle']),
    enFazlaCagri: 1,
    enFazlaMaliyetMikroUsd: 1000,
    zamanAsimiMs: 180_000,
    /* Müşterinin SİTESİNE yazıyor: görev tanımının değişmez maddesi gereği
       insan yetkisi zorunlu. Şekil denetimi zaten `disIslem: true` iken
       `onayGerekir: false` yazmayı reddediyor. */
    onayGerekir: true,
    disIslem: true,
    promptlar: Object.freeze([]),
  }),
});

/** Manifestin şeklini doğrular. Bozuk manifest süreç açılışında patlar. */
export function manifestDogrula(m) {
  for (const alan of ZORUNLU_ALANLAR) {
    if (m?.[alan] === undefined) throw new Error(`Ajan manifesti eksik alan: ${alan} (${m?.ad})`);
  }
  if (!Number.isInteger(m.surum) || m.surum < 1) throw new Error(`${m.ad}: surum pozitif tam sayı olmalı`);
  if (!Array.isArray(m.izinliAraclar) || !m.izinliAraclar.length) {
    throw new Error(`${m.ad}: izinliAraclar boş olamaz (araçsız ajan hiçbir şey yapamaz)`);
  }
  for (const arac of m.izinliAraclar) {
    if (!ARACLAR.includes(arac)) throw new Error(`${m.ad}: bilinmeyen araç "${arac}"`);
  }
  for (const [alan, enAz] of [['enFazlaCagri', 1], ['enFazlaMaliyetMikroUsd', 1], ['zamanAsimiMs', 1000]]) {
    if (!Number.isInteger(m[alan]) || m[alan] < enAz) throw new Error(`${m.ad}: ${alan} en az ${enAz} olmalı`);
  }
  /* ⚠️⚠️ DIŞ İŞLEM ONAYSIZ OLAMAZ. Görev tanımının değişmez maddesi: "Gerçek
     yayın, sosyal gönderi, PR açma, ödeme, veri silme ve deploy açık insan
     yetkisi gerektirir." Bunu manifest şeklinde zorlamak, unutulmasını
     imkânsız kılıyor. */
  if (m.disIslem === true && m.onayGerekir !== true) {
    throw new Error(`${m.ad}: dış dünyaya çıkan ajan onaysız olamaz (disIslem: true -> onayGerekir: true)`);
  }
  return m;
}

// Açılışta doğrula: bozuk bir manifest ilk isteği beklemeden görünsün.
for (const m of Object.values(AJANLAR)) manifestDogrula(m);

/** Manifesti getirir; bilinmeyen ad sessizce geçmez. */
export function manifestAl(ad) {
  const m = AJANLAR[ad];
  if (!m) throw new AppError(`Bilinmeyen ajan: ${ad}`, 400, { code: 'AGENT_UNKNOWN' });
  return m;
}

/** Ajan bu aracı beyan etmiş mi. */
export function aracIzinli(ad, arac) {
  return manifestAl(ad).izinliAraclar.includes(arac);
}

export default { AJANLAR, ARACLAR, manifestAl, manifestDogrula, aracIzinli };
