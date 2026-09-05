/**
 * RAG BESLEMESİ: dışarıdaki AI ajanlarının okuyacağı makine-okur veri katmanı.
 *
 * ⚠️⚠️ KAYNAK GERÇEK VERİTABANI, STATİK DOSYA DEĞİL. `public/llms.txt` OKAMI'nin
 *    kendi tanıtımı; bu besleme MÜŞTERİNİN verisini veriyor ve doğrudan
 *    `Tenant` + `BrandProfile`tan okunuyor. İkisini karıştırmak, müşterinin
 *    sayfası güncellendiğinde beslemenin bayat kalması demek olurdu.
 *
 * ⚠️⚠️ STRATEJİ HAFIZASI BU BESLEMEYE GİRMİYOR, GÜVENLİK KARARI.
 *    `StrategyDocument` markanın İÇ kararlarını tutuyor (kime satıyoruz, hangi
 *    rakibe karşı nasıl konumlanıyoruz, 30/60/90 planı). Bunlar müşterinin
 *    sitesinde YAYINLANMIŞ bilgi DEĞİL; dışarıya açmak rakibe strateji
 *    servis etmek olurdu. Beslemede yalnız müşterinin sitesinde ZATEN KAMUYA
 *    AÇIK olan sınıf var: kimlik, hizmetler, fiyat, şartlar, SSS, llms.txt.
 *    ⚠️ Bu ayrım bir nöbetçiyle kilitli; yeni alan eklerken "bu bilgi
 *       müşterinin sitesinde zaten var mı" sorusu sorulmak zorunda.
 *
 * ⚠️⚠️ UYDURMA YOK, BOŞLUK BOŞ KALIR. Bilinmeyen alan beslemede YER ALMIYOR;
 *    "bilinmiyor" diye bir değer de uydurulmuyor. Dışarıdaki ajan eksik alanı
 *    kendi kararına katar; biz olmayan bir bilgiyi varmış gibi sunmayız.
 *
 * ⚠️ HER OLGU KÖKEN + ÖZET + (anahtar varsa) MÜHÜR taşıyor → `services/agi/muhur.js`.
 */

import prisma from '../db/prisma.js';
import { olguPaketle, muhurluMu, MUHUR_SURUMU } from './muhur.js';

/** Besleme sözleşmesinin sürümü. Biçim değişirse tüketici bunu görür. */
export const BESLEME_SURUMU = 1;

/**
 * Beslemeye girebilecek alanlar.
 *
 * ⚠️⚠️ BEYAZ LİSTE, KARA LİSTE DEĞİL. Kara liste, yeni bir alan eklendiğinde
 *    onu SESSİZCE dışarı sızdırırdı. Yeni alan buraya yazılmadıkça beslemeye
 *    çıkmıyor ve bu, "unutmak" yönünde güvenli olan taraf.
 */
export const IZINLI_ALANLAR = Object.freeze([
  'ad', 'adres', 'telefon', 'eposta', 'hizmetBolgeleri', 'kurulusYili',
  'hizmetler', 'teklifler', 'garantiSartlari', 'teslimatSartlari',
  'sertifikalar', 'sikSorulanlar', 'bagliProfiller', 'llmsTxt', 'sektor',
]);

function dizi(v) {
  return Array.isArray(v) ? v : [];
}

/**
 * Bir olguyu listeye ekler; değer boşsa EKLEMEZ.
 *
 * ⚠️ Boş değer `null` olarak da gönderilmiyor: tüketici için "alan yok" ile
 *    "alan var ama boş" farklı şeyler ve ikincisini iddia edemeyiz.
 */
export function ekle(liste, alan, deger, koken = {}) {
  if (deger === null || deger === undefined) return;
  if (typeof deger === 'string' && !deger.trim()) return;
  if (Array.isArray(deger) && !deger.length) return;
  if (!IZINLI_ALANLAR.includes(alan)) return;
  liste.push(olguPaketle({ alan, deger, ...koken }));
}

/**
 * Kiracının RAG beslemesini derler.
 *
 * @returns {{surum, tenant, olgular, olguSayisi, muhurlu, uretildi, not}}
 */
export async function ragBeslemesi({ tenantId, db = prisma, rizaKapisi = true } = {}) {
  if (!tenantId) throw new Error('ragBeslemesi: tenantId zorunlu');

  const tenant = await db.tenant.findUnique({ where: { id: tenantId } });
  if (!tenant) return null;

  const profil = await db.brandProfile.findUnique({ where: { tenantId } });

  /* ⚠️⚠️ RIZA KAPISI. Köprü kimlik doğrulamasız; müşteri açıkça açmadıkça hiçbir
     şey yayınlanmıyor. Veri müşterinin kendi sitesinde zaten kamuya açık olsa
     bile, onu BİZİM alan adımızdan makine-okur biçimde yeniden yayınlamak ayrı
     bir fiil: ajanlar toplu okur, sonuç önbelleğe girer ve geri alınması bizim
     elimizde olmaz. Bu yüzden varsayılan KAPALI (`BrandProfile.aiFeedEnabled`).
     ⚠️ Profili hiç olmayan kiracı da kapalı sayılıyor: "kayıt yok" bir onay
        değildir ve `?.` ile true'ya düşmüyor.
     ⚠️ KAPALI ile YOK AYNI YANIT (`null` → 404), bilerek. Ayırt edilebilir bir
        403 dönmek, dışarıdan kimlik denemesiyle MÜŞTERİ LİSTEMİZİN sayılmasına
        izin verirdi; hangi markanın Okami kullandığı rakip istihbaratıdır.
        Müşteri zaten kendi panelinden açık mı kapalı mı olduğunu görüyor. */
  if (rizaKapisi && profil?.aiFeedEnabled !== true) return null;

  /* ⚠️ MARKA GERÇEKLERİ `BrandProfile`tan, KULLANICI GİRDİSİ sayılıyor: o tablo
     zaten kullanıcının doğruladığı/kilitlediği alanları tutuyor ve üretimde
     kapalı-dünya kaynağı. Site metninden ÇIKARILAN bir değer olsaydı
     `dogrulama: 'CIKARIM'` olurdu; bugün o yol beslemeye bağlı değil. */
  const kullaniciKokeni = { dogrulama: 'KULLANICI_GIRDI', guven: 'YUKSEK', kaynakUrl: tenant.url || null };

  const olgular = [];
  ekle(olgular, 'ad', profil?.legalName || tenant.name, kullaniciKokeni);
  ekle(olgular, 'sektor', tenant.businessType, { dogrulama: 'CIKARIM', guven: 'ORTA', kaynakUrl: tenant.url || null });
  ekle(olgular, 'adres', profil?.address, kullaniciKokeni);
  ekle(olgular, 'telefon', profil?.phone, kullaniciKokeni);
  ekle(olgular, 'eposta', profil?.email, kullaniciKokeni);
  ekle(olgular, 'hizmetBolgeleri', dizi(profil?.serviceAreas), kullaniciKokeni);
  ekle(olgular, 'kurulusYili', profil?.foundingYear, kullaniciKokeni);

  /* ⚠️⚠️ İŞLEMSEL VERİ (fiyat, birim, şart) DIŞARIYA AÇILAN EN HASSAS KISIM ve
     bu yüzden yalnız `BrandProfile`tan geliyor: orası kullanıcının kendi
     girdiği ve kilitleyebildiği tablo. Site metninden çıkarılmış bir fiyatı
     AGI'ye "gerçek fiyat" diye sunmak, yanlış fiyatla satış demek olurdu. */
  ekle(olgular, 'teklifler', profil?.offerings, kullaniciKokeni);
  ekle(olgular, 'hizmetler', tenant.services, kullaniciKokeni);
  ekle(olgular, 'garantiSartlari', profil?.warrantyTerms, kullaniciKokeni);
  ekle(olgular, 'teslimatSartlari', profil?.deliveryTerms, kullaniciKokeni);
  ekle(olgular, 'sertifikalar', profil?.certifications, kullaniciKokeni);

  ekle(olgular, 'sikSorulanlar', tenant.faqItems, { dogrulama: 'CIKARIM', guven: 'ORTA', kaynakUrl: tenant.url || null });
  ekle(olgular, 'bagliProfiller', dizi(tenant.sameAsLinks), kullaniciKokeni);
  ekle(olgular, 'llmsTxt', tenant.llmsTxtContent, { dogrulama: 'CIKARIM', guven: 'ORTA', kaynakUrl: tenant.url || null });

  return {
    surum: BESLEME_SURUMU,
    muhurSurumu: MUHUR_SURUMU,
    uretildi: new Date().toISOString(),
    tenant: { ad: tenant.name, adres: tenant.url },
    /* ⚠️ MÜHÜRSÜZ OLDUĞU AÇIKÇA SÖYLENİYOR. Tüketici imzasız bir beslemeyi
       imzalı sanmasın; anahtar yoksa uydurma imza atılmıyor. */
    muhurlu: muhurluMu(),
    olguSayisi: olgular.length,
    olgular,
    not: 'Bu besleme yalnız markanın kendi sitesinde kamuya açık olan bilgiyi taşır. '
      + 'Her olgunun kaynağı, alınma tarihi ve doğrulama durumu yanındadır; '
      + 'doğrulanmamış bir olgu doğrulanmış gibi sunulmaz.',
  };
}

/**
 * Kiracının KENDİ beslemesi (kimlik doğrulamalı).
 *
 * ⚠️⚠️ RIZA KAPISI BURADA UYGULANMIYOR ve bu doğru. Rıza kapısının koruduğu şey
 *    "bu bilgiyi HERKESE açalım mı" sorusuydu; müşterinin KENDİ verisini kendi
 *    hesabından okuması o soruyla ilgisiz. Kapıyı buraya da koymak, müşterinin
 *    yayınlamadan önce ne yayınlanacağını GÖREMEMESİ demekti — yani rıza
 *    kararını bilgisiz vermesi.
 *
 * ⚠️⚠️ AYNI DERLEYİCİ KULLANILIYOR, İKİNCİ BİR BESLEME KURULMADI. Önizleme ile
 *    yayınlanan içerik ayrışırsa, müşteri gördüğünden başka bir şeye rıza
 *    vermiş olur. `ragBeslemesi` tek kaynak; buradaki tek fark rıza kapısı.
 *
 * ⚠️ Kapsam çağırana bırakılmıyor: rota `requireTenantAccess` ile korunuyor ve
 *    bu fonksiyon da `tenantId` olmadan çalışmıyor.
 */
export async function ozelBesleme({ tenantId, db = prisma } = {}) {
  if (!tenantId) throw new Error('ozelBesleme: tenantId zorunlu');
  const tenant = await db.tenant.findUnique({ where: { id: tenantId } });
  if (!tenant) return null;
  const profil = await db.brandProfile.findUnique({ where: { tenantId } });

  const besleme = await ragBeslemesi({ tenantId, db, rizaKapisi: false });
  return besleme && {
    ...besleme,
    /* ⚠️ ÖNİZLEME OLDUĞU ve DIŞARIYA AÇIK OLMADIĞI açıkça söyleniyor: müşteri
       bu ekrana bakıp "zaten yayında" sanmasın. */
    onizleme: true,
    disariyaAcik: profil?.aiFeedEnabled === true,
    not: profil?.aiFeedEnabled === true
      ? besleme.not
      : 'Bu bir ÖNİZLEME. Besleme şu anda dışarıya KAPALI; açmadıkça hiçbir AI ajanı bu bilgiyi göremez.',
  };
}

export default { ragBeslemesi, ozelBesleme, BESLEME_SURUMU, IZINLI_ALANLAR, ekle };
