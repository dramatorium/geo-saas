/**
 * STRATEJİ GRAFİĞİ: hafızayı düğüm ve kenar olarak verir, boşlukları söyler.
 *
 * ⚠️⚠️ GÖRSEL BENZETME OBSIDIAN'DAN, ANLAMI DEĞİL. Orada yalnız kalan bir not
 *    estetik bir rahatsızlık; burada ÖLÇÜLEBİLİR BİR STRATEJİ BOŞLUĞU
 *    ("müşteri yolculuğu yazıldı ama hiçbir içerik sütunu ona bağlı değil").
 *    Bulgu uydurulmuyor, grafiğin kendi matematiğinden çıkıyor.
 *
 * ⚠️⚠️ DÜRÜSTLÜK KAPISI, AYNI HATA BİR KEZ YAPILDI. `services/sitegraph/
 *    siteGraphService.js` içinde ölçülmüş ders: iç bağlantı verisi üretimde
 *    hiç yazılmıyorken motor `edges=0` görüp BÜTÜN sayfaları yetim ilan
 *    ediyordu (6 sayfa, orphanCount=5). Matematik DOĞRU, ürün YANLIŞTI;
 *    `linkDataAvailable` kapısı o yüzden eklendi.
 *    Burada aynı kapı İLK GÜNDEN var: hafıza henüz kurulmamışken graf
 *    "her şey kopuk" DEMEZ, `hafizaKuruldu:false` der. Bir düğüm yoksa
 *    yetimlik hesaplanmaz; iki düğüm varken hiç bağ yoksa da "kopuk" değil
 *    "bağlar henüz kurulmadı" denir.
 *
 * ⚠️⚠️ C++ MOTORU BURADA KULLANILMIYOR ve gerekçesi ölçüldü (2026-09-04).
 *    Planda "aynı `SiteGraph` sınıfını çağırırız" yazmıştım; C++ SINIFI için
 *    doğru (`graph.hpp` saf graf matematiği) ama DIŞ SÖZLEŞME için değil:
 *    `services/sitegraph/engineClient.js` -> `validateSnapshot` girdiyi
 *    `{ tenantId, pages: [{ documentId, ... }] }` diye istiyor ve motor o
 *    metinler üzerinde benzerlik/parmak izi de koşuyor. Strateji düğümlerini
 *    "sayfa" diye göndermek iki şeyi birden bozardı: sözleşme yalan söyler ve
 *    strateji metinleri için anlamsız "kopya içerik" bulguları üretilirdi.
 *    Bugün gereken matematik (yetim + derece) birkaç satır; PageRank
 *    gerektiğinde doğru yol motora YENİ BİR KİP eklemek, düğümleri sayfa gibi
 *    göstermek değil.
 */

import prisma from '../db/prisma.js';

/** Grafiğe hangi bağ durumları girer. Reddedilen bağ çizilmez. */
export const CIZILEN_DURUMLAR = Object.freeze(['ONAYLI', 'ONERILEN']);

/**
 * Kiracının strateji grafiğini derler.
 *
 * @returns {{hafizaKuruldu:boolean, baglarKuruldu:boolean, dugumler:Array,
 *            kenarlar:Array, yetimler:Array, bulgular:Array}}
 */
export async function stratejiGrafi({ tenantId, db = prisma } = {}) {
  if (!tenantId) throw new Error('stratejiGrafi: tenantId zorunlu');

  const [belgeler, baglar] = await Promise.all([
    db.strategyDocument.findMany({ where: { tenantId } }),
    db.strategyLink.findMany({ where: { tenantId } }),
  ]);

  const cizilen = baglar.filter((b) => CIZILEN_DURUMLAR.includes(b.durum));
  const hafizaKuruldu = belgeler.length > 0;
  const baglarKuruldu = cizilen.length > 0;

  const derece = new Map(belgeler.map((b) => [b.id, 0]));
  for (const k of cizilen) {
    if (derece.has(k.kaynakId)) derece.set(k.kaynakId, derece.get(k.kaynakId) + 1);
    if (derece.has(k.hedefId)) derece.set(k.hedefId, derece.get(k.hedefId) + 1);
  }

  const dugumler = belgeler.map((b) => ({
    id: b.id,
    tur: b.tur,
    baslik: b.baslik,
    /* Görsel dil: düz çizgi kaynaklı, kesik doğrulanmamış, halka kilitli. */
    kaynakli: Boolean(b.kaynakUrl),
    kaynakUrl: b.kaynakUrl,
    kaynakAlindi: b.kaynakAlindi,
    guven: b.guven,
    dogrulama: b.dogrulama,
    kilitli: b.kilitli,
    surum: b.surum,
    derece: derece.get(b.id) || 0,
  }));

  const kenarlar = cizilen.map((k) => ({
    id: k.id, kaynakId: k.kaynakId, hedefId: k.hedefId, tur: k.tur, durum: k.durum,
  }));

  /* ⚠️ YETİMLİK YALNIZ BAĞLAR KURULDUYSA HESAPLANIYOR (bkz. dosya başı).
     Hiç bağ yokken her düğüm teknik olarak yetimdir ve bunu bulgu diye
     sunmak, kullanıcıya kendi doldurmadığı bir formu kusur olarak göstermek
     olurdu. */
  const yetimler = baglarKuruldu
    ? dugumler.filter((d) => d.derece === 0).map((d) => ({ id: d.id, tur: d.tur, baslik: d.baslik }))
    : [];

  return {
    hafizaKuruldu,
    baglarKuruldu,
    dugumler,
    kenarlar,
    yetimler,
    bulgular: bulgulariCikar({ hafizaKuruldu, baglarKuruldu, dugumler, yetimler }),
  };
}

/**
 * Grafikten okunabilir bulgular.
 *
 * ⚠️ HER BULGU GRAFİĞİN MATEMATİĞİNDEN ÇIKIYOR, LLM'den değil. Bu ekranda
 *    uydurma bir cümle olamaz; söylenen her şey sayılabilir bir gerçek.
 */
export function bulgulariCikar({ hafizaKuruldu, baglarKuruldu, dugumler, yetimler }) {
  const bulgular = [];

  if (!hafizaKuruldu) {
    bulgular.push({
      kod: 'hafiza_kurulmadi',
      onem: 'bilgi',
      mesaj: 'Strateji hafızası henüz kurulmadı. Önce hedef müşteri ve konumlandırma yazılır.',
    });
    return bulgular;
  }

  /* ⚠️⚠️ ERKEN DÖNÜŞ KALDIRILDI (kendi testim yakaladı). İlk yazımda bağ
     yoksa burada `return` ediliyordu ve "hedef müşteri tanımlanmamış" gibi
     BAĞLARDAN BAĞIMSIZ, doğru ve yararlı bulgular susuyordu. Bağa bağlı olan
     tek bulgu YETİMLİK; ötekiler hangi TÜRLERİN yazıldığına bakıyor.
     Ders: dürüstlük kapısı dar olmalı; geniş bir kapı doğru bulguyu da keser. */
  if (!baglarKuruldu) {
    bulgular.push({
      kod: 'baglar_kurulmadi',
      onem: 'bilgi',
      mesaj: 'Kayıtlar var ama aralarında bağ kurulmamış. Bağlar kurulmadan bağsız kayıt hesaplanamaz.',
    });
  }

  if (baglarKuruldu && yetimler.length) {
    bulgular.push({
      kod: 'bagsiz_kayit',
      onem: 'uyari',
      mesaj: `${yetimler.length} kayıt hiçbir şeye bağlı değil.`,
      ilgili: yetimler.map((y) => y.id),
    });
  }

  /* Kaynaksız kayıt: modelin çıkarımı ile kullanıcının kararı ayırt edilemez
     hâle gelmesin diye sayılıyor. */
  const kaynaksiz = dugumler.filter((d) => !d.kaynakli && d.dogrulama !== 'KULLANICI_GIRDI');
  if (kaynaksiz.length) {
    bulgular.push({
      kod: 'kaynaksiz_kayit',
      onem: 'uyari',
      mesaj: `${kaynaksiz.length} kaydın kaynağı yok. Kaynağı olmayan bilgi doğrulanamaz.`,
      ilgili: kaynaksiz.map((d) => d.id),
    });
  }

  /* Zorunlu temel: hedef müşteri ve konumlandırma olmadan içerik kararı
     dayanaksız kalır. Eksikliği "yok" diye söyleniyor, uydurulmuyor. */
  const turler = new Set(dugumler.map((d) => d.tur));
  for (const [tur, ad] of [['ICP', 'hedef müşteri'], ['KONUMLANDIRMA', 'konumlandırma']]) {
    if (!turler.has(tur)) {
      bulgular.push({ kod: 'temel_eksik', onem: 'uyari', mesaj: `Henüz ${ad} tanımlanmamış.` });
    }
  }

  return bulgular;
}

export default { stratejiGrafi, bulgulariCikar, CIZILEN_DURUMLAR };
