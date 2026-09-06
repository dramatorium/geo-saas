/**
 * Skill katmanının veri erişimi.
 *
 * ⚠️⚠️ SKILL DOSYALARI VERİTABANINA DOKUNMUYOR ve nöbetçi bunu kilitliyor
 *    (`test/skill-kutuphanesi.test.js`). Skill bir sözleşme; okuma işi burada.
 *    Bu ayrım bir kez ihlal edildi ve nöbetçi yakaladı.
 *
 * ⚠️⚠️ BU DOSYA 09-06'DA BÜYÜDÜ VE SEBEBİ ÖNEMLİ. `content-gap` skill'i alt
 *    katmana DİZE geçiriyordu (`buildSourceGapAnalysis(tenantId)`), oysa o
 *    fonksiyon `{ metric, tenant, competitors }` bekliyor. Sonuç 502 bile
 *    değildi: her çağrıda BOŞ liste dönüyordu ve panelde "rakiplerin öne
 *    çıktığı kaynak yok" diye okunuyordu. Ücretli bir özelliğin sessiz
 *    yanlış-negatifi, hata verenden kötüdür (kimse bakmaz).
 *    Skill'in okuması gereken veri artık burada toplanıyor; skill yalnız
 *    sözleşmeyi kuruyor.
 *
 * ⚠️ HER OKUYUCU "ÖLÇÜLDÜ MÜ" BİLGİSİNİ DE DÖNDÜRÜYOR. Boş veri ile
 *    ölçülememiş veri aynı şey değil; ayrımı burada kaybedersek üst katman onu
 *    geri kuramaz.
 */

import prisma from '../db/prisma.js';
import { latestCompleteMetric } from '../citation/measurement.js';

/** Üretimde kullanılacak marka profili. `null` = profil yok (kapalı dünya daralır). */
export async function markaProfiliOku(tenantId, { db = prisma } = {}) {
  if (!tenantId) return null;
  return db.brandProfile.findUnique({ where: { tenantId } });
}

/**
 * `content-gap` girdisi: marka + SON TAMAMLANMIŞ atıf taraması + rakipler.
 *
 * ⚠️⚠️ YENİ TARAMA KOŞTURULMUYOR. Aynı karar `writerService.collectSourceGaps`
 *    içinde de verildi: bir okuma ucunun ücretli tarama tetiklemesi, kullanıcının
 *    beklemediği bir kota harcaması demek.
 * ⚠️⚠️ YALNIZ TAM KAPSAMLI TARAMA. Skill'in kalite kuralı bunu vaat ediyor
 *    ("Kısmi tarama sonucu tam sonuç gibi sunulmaz"); yarım koşmuş bir tarama
 *    boşluk listesini olduğundan kısa gösterirdi.
 */
export async function kaynakBoslugGirdisi(tenantId, { db = prisma, enFazlaTarama = 30 } = {}) {
  const bos = { olculdu: false, sebep: 'SITE_YOK', tenant: null, metric: null, competitors: [] };
  if (!tenantId) return bos;

  const tenant = await db.tenant.findUnique({ where: { id: tenantId }, select: { id: true, url: true } });
  if (!tenant) return bos;
  /* Alan adı olmadan "bu kaynak bizim mi" sorusu cevaplanamıyor; boşluk
     analizinin tamamı o karşılaştırmaya dayanıyor. */
  if (!tenant.url) return { ...bos, sebep: 'ADRES_YOK', tenant };

  const [metrics, competitors] = await Promise.all([
    db.citationMetric.findMany({ where: { tenantId }, orderBy: { scannedAt: 'desc' }, take: enFazlaTarama }),
    db.competitor.findMany({ where: { tenantId }, select: { id: true, name: true, url: true } }),
  ]);

  const metric = latestCompleteMetric(metrics);
  if (!metric) {
    /* ⚠️ İki ayrı sebep: hiç tarama yok mu, yoksa taramalar yarım mı kaldı.
       Kullanıcının yapacağı iş farklı (birinde tarama başlat, diğerinde motor
       arızasına bak). */
    return { ...bos, sebep: metrics.length ? 'TARAMA_TAMAMLANMADI' : 'TARAMA_YOK', tenant, competitors };
  }
  return { olculdu: true, sebep: null, tenant, metric, competitors };
}

/**
 * `content-refresh` girdisi: yayınlanmış içerik taslakları.
 *
 * ⚠️ SIRALAMA EN ESKİDEN: tazelik ölçümünün ilgilendiği satırlar en eskiler.
 *    Yeniden sıralayıp tavan uygulasaydık, tavanı aşan sitede tam da aranan
 *    (en bayat) sayfalar listeden düşerdi.
 */
export async function tazelikGirdisi(tenantId, { db = prisma, enFazla = 200 } = {}) {
  if (!tenantId) return { olculdu: false, sebep: 'SITE_YOK', taslaklar: [] };
  const tenant = await db.tenant.findUnique({ where: { id: tenantId }, select: { id: true } });
  if (!tenant) return { olculdu: false, sebep: 'SITE_YOK', taslaklar: [] };

  const taslaklar = await db.contentDraft.findMany({
    where: { tenantId, status: 'PUBLISHED' },
    orderBy: { publishedAt: 'asc' },
    take: enFazla,
  });
  /* ⚠️⚠️ "HİÇ YAYIN YOK" ile "HEPSİ TAZE" AYNI ŞEY DEĞİL. İkisini de boş liste
     olarak döndürmek, hiç içerik yayınlamamış bir siteye "içerikleriniz güncel"
     demek olurdu. */
  if (!taslaklar.length) return { olculdu: false, sebep: 'YAYIN_YOK', taslaklar: [] };
  return { olculdu: true, sebep: null, taslaklar };
}

/**
 * Markanın kendi alan adı. Öz-tanıtım oranı bunsuz ölçülemez.
 *
 * ⚠️⚠️ İKİNCİ KOPYA VE BUNU BİLEREK YAZIYORUM. Aynı hesap
 *    `controllers/socialController.js` içinde de var; skill yolu onu hiç
 *    geçirmediği için AYNI gönderi, hangi kapıdan yazıldığına göre farklı
 *    denetimden geçiyordu (HTTP'de ENGEL, skill'de yalnız "ölçülemedi"
 *    uyarısı). Kalıcı çözüm hesabı üretene (`services/social/gonderi.js`)
 *    taşımak, yani `taslakYaz`ın kendisinin okuması; o dosya bu turun
 *    kapsamında değil, bu yüzden şimdilik parametre geçiliyor ve iki kopya
 *    var. Taşındığı gün burası SİLİNMELİ.
 */
export async function kendiAlanAdiOku(tenantId, { db = prisma } = {}) {
  if (!tenantId) return null;
  const t = await db.tenant.findUnique({ where: { id: tenantId }, select: { url: true } });
  if (!t?.url) return null;
  try {
    return new URL(t.url).hostname.replace(/^www\./, '').toLowerCase();
  } catch {
    /* Şemasız ya da bozuk adres: uydurmak yerine "bilinmiyor" diyoruz; denetim
       katmanı bunu "ölçemedik" olarak bildiriyor. */
    return null;
  }
}

export default { markaProfiliOku, kaynakBoslugGirdisi, tazelikGirdisi, kendiAlanAdiOku };
