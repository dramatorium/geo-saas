/**
 * Studio nöbeti — etki ölçümü + bakım.
 *
 * ⚠️⚠️ NEDEN AYRI DOSYA: `agentHeartbeat.js` ATIF taramasını yürütüyor ve
 *    Redis/kuyruk bağımlılığı taşıyor. Bu nöbet ne kuyruğa dokunuyor ne de
 *    ücretli API harcıyor; kendi veritabanımızı okuyup yazıyor. Aynı dosyaya
 *    koymak, birinin hatasının diğerini düşürmesi demekti.
 *
 * ⚠️⚠️ BU NÖBET HİÇBİR ŞEY "BAŞARILI" İLAN ETMEZ. Yaptığı tek şey ölçüm
 *    KOŞULLARININ oluşup oluşmadığına bakmak. Koşullar yoksa dağıtım LIVE
 *    kalır ve etki UNMEASURED/PENDING olarak damgalanır; sessizce VERIFIED
 *    yazan bir yol YOK.
 *
 * ⚠️ TEK BİR DAĞITIMIN HATASI TURU DÜŞÜRMEZ: her kayıt kendi try/catch"inde.
 *    Aksi hâlde bozuk tek bir kayıt, o gün hiçbir ölçümün yapılmamasına yol
 *    açardı ve belirtisi "etki hiç ölçülmüyor" olurdu.
 */

import prisma from '../db/prisma.js';
import logger from '../logger.js';
import { zamanlananlariKuyrukla } from './zamanlanmisIsler.js';
import { measureDeploymentImpact, findDeploymentsReadyForImpact } from '../studio/impactService.js';
import { purgeExpiredNonces } from '../connectors/installations.js';

/** Tek turda ölçülecek en fazla dağıtım (nöbet uzamasın). */
export const MAX_PER_RUN = 100;

/**
 * Ölçüme hazır dağıtımların etkisini ölçmeye çalışır.
 *
 * @param {object} [deps] Test seam"leri.
 * @returns {Promise<{examined:number, measured:number, pending:number, unmeasured:number, failed:number}>}
 */
export async function runImpactSweep({
  findFn = findDeploymentsReadyForImpact,
  measureFn = measureDeploymentImpact,
  max = MAX_PER_RUN,
} = {}) {
  const hazir = await findFn({ take: max });
  const sonuc = { examined: hazir.length, measured: 0, pending: 0, unmeasured: 0, failed: 0 };

  for (const deployment of hazir) {
    try {
      const { deployment: guncel } = await measureFn({
        tenantId: deployment.tenantId,
        deploymentId: deployment.id,
      });
      if (guncel.impactState === 'MEASURED') sonuc.measured += 1;
      else if (guncel.impactState === 'PENDING') sonuc.pending += 1;
      else sonuc.unmeasured += 1;
    } catch (err) {
      // ⚠️ Yutuluyor AMA sayılıyor: sessiz yutma, nöbetin hiç çalışmadığını
      //    gizlerdi. Sayaç loga düşüyor.
      sonuc.failed += 1;
      logger.warn('[studio-nobet] etki ölçümü başarısız', {
        deploymentId: deployment.id,
        message: err?.message,
      });
    }
  }

  logger.info('[studio-nobet] etki turu bitti', sonuc);
  return sonuc;
}

/**
 * Bakım: süresi geçmiş connector nonce"larını siler.
 *
 * ⚠️ SÜRESİ GEÇMEMİŞ HİÇBİR SATIR SİLİNMEZ. Erken temizlik replay penceresini
 *    açar; tablo şişmesini önlemek uğruna güvenlik gevşetilmez.
 */
export async function runMaintenance({ purgeFn = purgeExpiredNonces } = {}) {
  const { removed } = await purgeFn();
  if (removed > 0) logger.info('[studio-nobet] süresi geçmiş nonce temizlendi', { removed });
  return { removed };
}

/** Tam nöbet turu (cron bunu çağırıyor). */
export async function runStudioHeartbeat(deps = {}) {
  const impact = await runImpactSweep(deps).catch((err) => {
    logger.error('[studio-nobet] etki turu düştü', { message: err?.message });
    return { examined: 0, measured: 0, pending: 0, unmeasured: 0, failed: 0, error: true };
  });
  const maintenance = await runMaintenance(deps).catch((err) => {
    logger.error('[studio-nobet] bakım düştü', { message: err?.message });
    return { removed: 0, error: true };
  });
  /* ⚠️⚠️ ZAMANLANMIŞ İŞLER MEVCUT NÖBETE BİNDİ, YENİ CRON AÇILMADI. Ayrı bir
     zamanlayıcı, ikinci bir kilit anahtarı ve ikinci bir "hangi worker çalıştı"
     sorusu demekti; bu nöbet zaten `withLock` altında ve tek instansta koşuyor.
     ⚠️ Kendi hatasını YUTUYOR: zamanlanmış iş turu düşerse etki turu ve bakım
        ETKİLENMEMELİ (aynı desen yukarıdaki ikisinde de var). */
  const zamanlanmis = await zamanlananlariKuyrukla(deps).catch((err) => {
    logger.error('[studio-nobet] zamanlanmış iş turu düştü', { message: err?.message });
    return { bakilan: 0, kuyruklanan: 0, atlanan: 0, hata: 0, error: true };
  });
  return { impact, maintenance, zamanlanmis };
}

/** Panelin/operasyonun görebilmesi için son durum özeti. */
export async function studioNobetDurumu() {
  const [bekleyen, olculen] = await Promise.all([
    prisma.contentDeployment.count({ where: { state: 'LIVE', impactState: 'PENDING' } }),
    prisma.contentDeployment.count({ where: { impactState: 'MEASURED' } }),
  ]);
  return { pendingImpact: bekleyen, measuredImpact: olculen };
}

export default { MAX_PER_RUN, runImpactSweep, runMaintenance, runStudioHeartbeat, studioNobetDurumu };
