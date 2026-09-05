/**
 * ZAMANLANMIŞ İŞLERİ KUYRUĞA ALAN NÖBET ADIMI.
 *
 * ⚠️⚠️ NEDEN VAR (ölçüldü): `AjanOnayi.planlananAn` yazılıyor, panelde
 *    gösteriliyor ve koşum kapısı erken çalışmayı ENGELLİYOR
 *    (`planlananAnGeldi`), ama saati geldiğinde işi KUYRUĞA ALAN HİÇBİR ŞEY
 *    YOKTU. Yani "zamanla" düğmesi bir işi süresiz bekletiyordu ve ancak biri
 *    elle tetiklerse çalışıyordu. Durum sözlüğünde SCHEDULED vardı, geçişi
 *    yoktu; bu, çalışmayan bir özelliği çalışıyormuş gibi göstermenin ta kendisi.
 *
 * ⚠️⚠️ ÇİFT KUYRUKLAMA YOK ve bunun için yeni bir kolon açılmadı.
 *    `enqueueAgentRun` zaten `agent-run-<ajan>-<onayId>` ile tekilleştiriyor;
 *    aynı onay iki kez kuyruğa girmiyor. İkinci bir "kuyruğa alındı" damgası,
 *    aynı gerçeğin ikinci kaydı olurdu ve ikisi er ya da geç ayrışırdı.
 *
 * ⚠️ ONAY KAPISI BURADA DEĞİL: bu adım yalnız kuyruğa atıyor, doğrulamayı
 *    `ajaniKosur` yapıyor (onay tüketimi, tek kullanım, süre). Kapıyı buraya
 *    kopyalamak iki yerde iki kural demekti.
 */

import prisma from '../db/prisma.js';
import logger from '../logger.js';
import { ONAY } from '../agents/onay.js';
import { calistirilabilir } from '../agents/isler.js';

/** Tek turda kuyruğa alınacak en fazla iş. Nöbet turu uzamasın. */
export const TUR_TAVANI = 25;

async function varsayilanKuyruk(veri) {
  const { enqueueAgentRun } = await import('../queue/index.js');
  return enqueueAgentRun(veri);
}

/**
 * Saati gelmiş onaylı işleri kuyruğa alır.
 *
 * @returns {{bakilan:number, kuyruklanan:number, atlanan:number, hata:number}}
 */
export async function zamanlananlariKuyrukla({
  simdi = Date.now(), db = prisma, enqueueFn = varsayilanKuyruk,
} = {}) {
  const an = new Date(simdi);

  const adaylar = await db.ajanOnayi.findMany({
    where: {
      durum: ONAY.ONAYLANDI,
      planlananAn: { lte: an },
      /* ⚠️ TÜKETİLMİŞ ONAY YENİDEN KUYRUKLANMIYOR: onay tek kullanımlık ve
         `kullanildiAn` damgası koşum sırasında yazılıyor. */
      kullanildiAn: null,
      /* ⚠️ SÜRESİ DOLMUŞ ONAY KUYRUĞA ALINMIYOR. Alınsaydı koşum kapısı onu
         zaten reddederdi, ama o zaman her turda bir FAILED koşum kaydı
         üretilir ve gerçek arızalar arasında kaybolurdu. */
      sonKullanma: { gt: an },
    },
    orderBy: { planlananAn: 'asc' },
    take: TUR_TAVANI,
  });

  let kuyruklanan = 0;
  let atlanan = 0;
  let hata = 0;

  for (const onay of adaylar) {
    /* ⚠️ UYGULAMASI OLMAYAN AJAN KUYRUĞA ALINMIYOR: `icerik-yayini` gibi
       manifesti olup işi henüz bağlanmamış ajanlar var ve onları kuyruğa
       atmak, her turda başarısız bir iş üretmek demek. */
    if (!calistirilabilir(onay.ajanAdi)) { atlanan += 1; continue; }
    try {
      await enqueueFn({
        ajanAdi: onay.ajanAdi,
        tenantId: onay.tenantId,
        workspaceId: onay.workspaceId,
        onayId: onay.id,
      });
      kuyruklanan += 1;
    } catch (err) {
      hata += 1;
      logger.warn('[zamanlanmis] kuyruğa alınamadı', { onayId: onay.id, error: err?.message });
    }
  }

  if (kuyruklanan || hata) {
    logger.info('[zamanlanmis] tur bitti', { bakilan: adaylar.length, kuyruklanan, atlanan, hata });
  }
  return { bakilan: adaylar.length, kuyruklanan, atlanan, hata };
}

export default { zamanlananlariKuyrukla, TUR_TAVANI };
