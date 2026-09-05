/**
 * Skill katmanının veri erişimi.
 *
 * ⚠️⚠️ SKILL DOSYALARI VERİTABANINA DOKUNMUYOR ve nöbetçi bunu kilitliyor
 *    (`test/skill-kutuphanesi.test.js`). Skill bir sözleşme; okuma işi burada.
 *    Bu ayrım bir kez ihlal edildi ve nöbetçi yakaladı.
 */

import prisma from '../db/prisma.js';

/** Üretimde kullanılacak marka profili. `null` = profil yok (kapalı dünya daralır). */
export async function markaProfiliOku(tenantId, { db = prisma } = {}) {
  if (!tenantId) return null;
  return db.brandProfile.findUnique({ where: { tenantId } });
}

export default { markaProfiliOku };
