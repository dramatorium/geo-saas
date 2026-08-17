/**
 * Prompt kimliği: `Tenant.trackedQueries` dizisi ile `TrackedPrompt` satırları
 * arasındaki köprü.
 *
 * ⚠️⚠️ DİZİ KANONİK KALIYOR, BU MODÜL ONU DEĞİŞTİRMİYOR. Tarama hattındaki 15
 *    okuyucu (`citationScannerProcessor`, `queryFunnel`, `coaching`, `holdout`,
 *    `serpRank`, ...) hâlâ `tenant.trackedQueries`i okuyor ve okumaya devam
 *    edecek. Burada üretilen satırlar yalnız METADATA tarafı: köken, huni
 *    sınıfı, cluster, fırsat skoru ve ölçüm projeksiyonu bir kimliğe
 *    bağlanabilsin diye var.
 *
 *    Bunun pratik sonucu: prompt satırı hiç yoksa yeni özellikler sessizce
 *    devre dışı kalır, mevcut hiçbir davranış bozulmaz. Geriye dönük
 *    uyumluluğun tek dayanağı bu; "artık dizi gereksiz" diye kaldırma.
 *
 * ⚠️ EŞLEŞTİRME METİNLE DEĞİL HASH'LE. Aynı prompt farklı boşluk/büyük harfle
 *    yazıldığında iki ayrı satır açılsaydı ölçüm geçmişi ikiye bölünür ve
 *    fırsat skoru yanlış örneklem üzerinden hesaplanırdı.
 */

import { createHash } from 'node:crypto';

import prisma from '../db/prisma.js';
import logger from '../logger.js';

/**
 * Arama/eşleştirme için normalleştirme.
 *
 * ⚠️ Türkçe büyük harf tuzağı: `toLowerCase()` tek başına yetmez, `İ` (U+0130)
 *    `i`ye katlanmaz ve `toLocaleLowerCase('tr')` bu kez ASCII `I`yı noktasız
 *    `ı` yapar. İkisi de aynı promptu iki ayrı hash'e düşürür. Aynı tuzak
 *    `services/brand/factExtractors.js` → `aramaIcinKucult` içinde de var.
 */
export function normalizePromptText(value) {
  return String(value == null ? '' : value)
    .replace(/[İI]/g, 'i')
    .replace(/Ş/g, 'ş').replace(/Ğ/g, 'ğ').replace(/Ü/g, 'ü')
    .replace(/Ö/g, 'ö').replace(/Ç/g, 'ç')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

/** Benzersizlik anahtarı. Normalleştirilmiş metnin sha256'sının ilk 32 hanesi. */
export function promptHash(value) {
  return createHash('sha256').update(normalizePromptText(value)).digest('hex').slice(0, 32);
}

/**
 * Tenant'ın kanonik prompt listesini `TrackedPrompt` satırlarıyla eşitler.
 *
 * ⚠️⚠️ TEK YÖNLÜ: dizi → satır. Satırdan diziye YAZMIYOR. Ters yön, tarama
 *    hattının okuduğu kanonik listeyi bu modülün kontrolüne verirdi ve bir
 *    hata doğrudan ölçümü bozardı.
 *
 * ⚠️ LİSTEDEN ÇIKAN PROMPT SİLİNMİYOR, `ARCHIVED`e çekiliyor. Silmek o promptun
 *    tüm ölçüm geçmişini (cascade) ve uplift kayıtlarını götürürdü; kullanıcı
 *    sorgu setini düzenlediğinde geçmişin kaybolması kabul edilemez.
 *
 * İdempotent: aynı listeyle ikinci kez çağrılmak hiçbir satır değiştirmez.
 *
 * @param {string} tenantId
 * @param {string[]} queries kanonik liste (`tenant.trackedQueries`)
 * @param {object} [secenekler]
 * @param {string} [secenekler.provenance] yeni satırlar için köken
 * @param {string} [secenekler.sourceDetail]
 * @param {object} [secenekler.db] test enjeksiyonu
 */
export async function syncTenantPrompts(tenantId, queries, {
  provenance = 'SYNTHETIC',
  sourceDetail = null,
  db = prisma,
} = {}) {
  const liste = Array.isArray(queries) ? queries : [];
  const hedef = new Map();
  for (const ham of liste) {
    const metin = String(ham || '').trim();
    if (!metin) continue;
    const hash = promptHash(metin);
    // Aynı hash iki kez geldiyse ilkini koru: liste içi yineleme satır açmasın.
    if (!hedef.has(hash)) hedef.set(hash, metin);
  }

  const mevcut = await db.trackedPrompt.findMany({ where: { tenantId } });
  const mevcutHash = new Map(mevcut.map((p) => [p.textHash, p]));

  let eklenen = 0;
  let yenidenAcilan = 0;
  let arsivlenen = 0;

  for (const [hash, metin] of hedef) {
    const satir = mevcutHash.get(hash);
    if (!satir) {
      await db.trackedPrompt.create({
        data: {
          tenantId,
          text: metin,
          normalizedText: normalizePromptText(metin),
          textHash: hash,
          provenance,
          sourceDetail,
          trackingState: 'TRACKED',
        },
      });
      eklenen += 1;
      continue;
    }
    /* ⚠️ ARŞİVDEN GERİ GELEN PROMPTUN KÖKENİ DEĞİŞMİYOR. Kullanıcı bir observed
       promptu listeden çıkarıp geri eklerse SYNTHETIC'e dönmemeli; köken
       kaybolmamalı (değişmez 14). Yalnız durum güncelleniyor. */
    if (satir.trackingState !== 'TRACKED') {
      await db.trackedPrompt.update({
        where: { id: satir.id },
        data: { trackingState: 'TRACKED' },
      });
      yenidenAcilan += 1;
    }
  }

  for (const satir of mevcut) {
    if (hedef.has(satir.textHash)) continue;
    if (satir.trackingState === 'ARCHIVED') continue;
    await db.trackedPrompt.update({
      where: { id: satir.id },
      data: { trackingState: 'ARCHIVED' },
    });
    arsivlenen += 1;
  }

  if (eklenen || yenidenAcilan || arsivlenen) {
    logger.info('[prompts] kanonik liste eşitlendi', { tenantId, eklenen, yenidenAcilan, arsivlenen });
  }
  return { eklenen, yenidenAcilan, arsivlenen, toplam: hedef.size };
}

/**
 * Tenant'ın hash → prompt satırı haritası. Projeksiyon yazarken kullanılıyor.
 *
 * ⚠️ ARŞİVLENMİŞLER DE DÖNÜYOR: geçmiş bir taramada ölçülmüş ama artık
 *    izlenmeyen bir promptun projeksiyonu yazılabilmeli, yoksa geri doldurma
 *    o satırları sessizce atlar ve uplift penceresi eksik kalır.
 */
export async function promptHaritasi(tenantId, { db = prisma } = {}) {
  const satirlar = await db.trackedPrompt.findMany({
    where: { tenantId },
    select: { id: true, textHash: true, text: true, trackingState: true },
  });
  return new Map(satirlar.map((p) => [p.textHash, p]));
}

export default { normalizePromptText, promptHash, syncTenantPrompts, promptHaritasi };
