/**
 * İş hata kaydını MÜŞTERİYE gösterilebilir hâle indirger.
 *
 * ⚠️⚠️ NEDEN ORTAK BİR MODÜL (08-17): `worker.js` `JobQueueTracker.errorLog`
 *    kolonuna `${err.message}\n${err.stack}` yazıyor (8000 karaktere kadar).
 *    O metin sunucu dosya yollarını, `node_modules` iç yollarını, iç ağ
 *    adreslerini ve Prisma tablo/kolon adlarını taşıyor.
 *    `dashboardController` bu kuralı zaten uyguluyordu ama `tenantController`
 *    aynı kolonu HAM döndürüyordu ve sihirbaz onu `white-space:pre-wrap` bir
 *    kutuda doğrudan ekrana basıyordu.
 *
 * ⚠️ Kuralı İKİNCİ KEZ yazmak yerine buraya taşındı: bu depoda "tek kural iki
 *    yerde, biri güncellenmiyor" tekrarlayan bir hata sınıfı. İki çağıran da
 *    aynı fonksiyonu kullanmak zorunda.
 *
 * ⚠️ Tam metin LOG ve Sentry'de duruyor; kaybolan bilgi yok, yalnız kanal
 *    değişiyor.
 */
export function shortError(errorLog) {
  if (!errorLog) return null;
  const firstLine = String(errorLog).split('\n').map((s) => s.trim()).find(Boolean) || '';
  return firstLine.slice(0, 240) || null;
}

export default { shortError };
