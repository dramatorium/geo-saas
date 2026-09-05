/**
 * AJAN KOŞUMU işlemcisi: kuyruktan çıkan ajanı sözleşmesi altında çalıştırır.
 *
 * ⚠️⚠️ İŞ KUYRUĞA ALINIYOR, İSTEK İÇİNDE ÇALIŞTIRILMIYOR. Ajan LLM çağırıyor
 *    ve site çekiyor; bunu HTTP isteğinin içinde yapmak kullanıcıyı saniyelerce
 *    bekletir, zaman aşımına açık bırakır ve aynı isteği iki kez gönderen
 *    kullanıcıda işi iki kez koşturur.
 *
 * ⚠️⚠️ ONAY KAPISI BURADA DEĞİL, `ajaniKosur`IN İÇİNDE. Bu işlemci `onayId`yi
 *    yalnız TAŞIYOR; doğrulamayı koşum yapıyor. Kapıyı işlemciye kopyalamak,
 *    iki yerde iki farklı kural olmasına ve birinin bayatlamasına yol açardı.
 */

import { ajaniKosur } from '../../agents/kosum.js';
import { isAl } from '../../agents/isler.js';

export async function processAgentRun(job) {
  const { ajanAdi, tenantId = null, workspaceId = null, onayId = null, girdi = null } = job.data || {};
  if (!ajanAdi) throw new Error('agent-run: ajanAdi gerekli.');

  const is = isAl(ajanAdi);
  const sonuc = await ajaniKosur(ajanAdi, {
    tenantId,
    workspaceId,
    onayId,
    girdi,
    /* ⚠️ DÜZ NESNE: ajanın girdisi `{ tenantId, ...girdi }` ve manifest şeması
       tam bunu tarif ediyor. İç içe geçirmek, şemanın doğruladığı nesne ile
       işin aldığı nesnenin ayrışması demekti. */
    calistir: ({ girdi: ajanGirdisi }) => is(ajanGirdisi),
  });

  /* ⚠️ KOŞUM BAŞARISIZSA İŞ DE BAŞARISIZ SAYILIYOR. `ajaniKosur` fırlatmıyor
     (durumu kayda yazıyor) ama kuyruk tarafında "tamamlandı" demek, DLQ ve SLO
     ölçümünü yanıltırdı: başarısız bir iş başarılı görünürdü. */
  if (sonuc.durum === 'FAILED') {
    const e = new Error(`Ajan koşumu başarısız: ${sonuc.onaySebebi || 'hata'}`);
    e.kosumId = sonuc.kosumId;
    throw e;
  }
  return { kosumId: sonuc.kosumId, durum: sonuc.durum, harcama: sonuc.harcama };
}

export default { processAgentRun };
