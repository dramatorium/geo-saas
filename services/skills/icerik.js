/**
 * İÇERİK ve GEO skill'leri.
 *
 * ⚠️⚠️ UYGULAMASI OLMAYANLAR AÇIKÇA İŞARETLİ. Katalogda adı geçen ama kodu
 *    yazılmamış her skill `eksik` alanında NEYİN yazılmadığını söylüyor.
 *    "Yakında" demek bilgi vermez ve kullanıcı denediğinde ürün güvenini
 *    kaybeder.
 */

import { buildSourceGapAnalysis } from '../citation/sourceGap.js';
import { buildPersonaCoverage } from '../citation/personas.js';
import { buildFreshnessAlerts } from '../content/freshness.js';
import { icerikTakvimi } from '../content/takvim.js';
import { refreshTenantFaqs } from '../boost/faqGenerator.js';
import { bilgiAra } from '../knowledge/arama.js';

const METIN = (zorunlu = true, enFazla = 4000) => Object.freeze({ tur: 'metin', zorunlu, enFazla });
const KIMLIK = Object.freeze({ tur: 'metin', zorunlu: true, enAz: 1, enFazla: 64 });

export const ICERIK_SKILLERI = Object.freeze([
  Object.freeze({
    ad: 'content-gap',
    surum: 1,
    alan: 'geo',
    amac: 'AI motorlarının markayı değil rakipleri gösterdiği kaynakları bulur.',
    girdiSemasi: Object.freeze({ tenantId: KIMLIK }),
    ciktiSemasi: Object.freeze({ sourceDomains: Object.freeze({ tur: 'dizi', zorunlu: false }) }),
    sahip: 'elle',
    izinliAraclar: Object.freeze(['tenant.oku']),
    kaliteKurallari: Object.freeze([
      Object.freeze({ kod: 'OLCULEN_TARAMA', kural: 'Yalnız gerçekten koşmuş taramalardan üretilir; tahmin yapılmaz.' }),
      Object.freeze({ kod: 'EKSIK_MOTOR_GORUNUR', kural: 'Kısmi tarama sonucu tam sonuç gibi sunulmaz.' }),
    ]),
    ornekler: Object.freeze([Object.freeze({ girdi: { tenantId: 'kiraci-kimligi' } })]),
    uygulama: async ({ tenantId }) => ({ sourceDomains: (await buildSourceGapAnalysis(tenantId))?.sourceDomains || [] }),
  }),

  Object.freeze({
    ad: 'buyer-psychology',
    surum: 1,
    alan: 'geo',
    amac: 'İzlenen sorguların hangi alıcı zihniyetlerini kapsadığını gösterir.',
    girdiSemasi: Object.freeze({
      sector: METIN(true, 200),
      trackedQueries: Object.freeze({ tur: 'dizi', zorunlu: false, eleman: 'metin' }),
      city: METIN(false, 100),
    }),
    ciktiSemasi: Object.freeze({
      personas: Object.freeze({ tur: 'dizi', zorunlu: true }),
      coveredCount: Object.freeze({ tur: 'tamsayi', zorunlu: true, enAz: 0 }),
    }),
    sahip: 'elle',
    izinliAraclar: Object.freeze([]),
    kaliteKurallari: Object.freeze([
      Object.freeze({ kod: 'TEK_TAKSONOMI', kural: 'Persona listesi tek yerde tanımlı; sentetik kitle aynı listeyi kullanır.' }),
      Object.freeze({ kod: 'SAF', kural: 'Ağsız ve veritabanısız; aynı girdi aynı sonucu verir.' }),
    ]),
    ornekler: Object.freeze([Object.freeze({ girdi: { sector: 'boya', trackedQueries: ['uygun fiyatlı boya'] } })]),
    /* ⚠️ Açık seçim: alt katman `missing` ve `note` da döndürüyor, sözleşme
       yalnız iki alan vaat ediyor. */
    uygulama: ({ sector, trackedQueries, city }) => {
      const r = buildPersonaCoverage(sector, trackedQueries, { city: city || '' });
      return { personas: r.personas, coveredCount: r.coveredCount };
    },
  }),

  Object.freeze({
    ad: 'content-refresh',
    surum: 1,
    alan: 'icerik',
    amac: 'Eskiyen sayfaları bulur ve hangisinin tazelenmesi gerektiğini söyler.',
    girdiSemasi: Object.freeze({ tenantId: KIMLIK }),
    ciktiSemasi: Object.freeze({ alerts: Object.freeze({ tur: 'dizi', zorunlu: false }) }),
    sahip: 'elle',
    izinliAraclar: Object.freeze(['tenant.oku']),
    kaliteKurallari: Object.freeze([
      Object.freeze({ kod: 'TARIH_UYDURULMAZ', kural: 'Yayın tarihi okunamayan sayfa "eski" sayılmaz, ölçülemedi denir.' }),
    ]),
    ornekler: Object.freeze([Object.freeze({ girdi: { tenantId: 'kiraci-kimligi' } })]),
    uygulama: async ({ tenantId }) => ({ alerts: (await buildFreshnessAlerts(tenantId)) || [] }),
  }),

  Object.freeze({
    ad: 'content-calendar',
    surum: 1,
    alan: 'icerik',
    amac: 'Taslak, zamanlanmış iş ve yayınları tek takvimde gösterir.',
    girdiSemasi: Object.freeze({ tenantId: KIMLIK, baslangic: METIN(false, 40), bitis: METIN(false, 40) }),
    ciktiSemasi: Object.freeze({
      gunler: Object.freeze({ tur: 'dizi', zorunlu: true }),
      tarihsiz: Object.freeze({ tur: 'dizi', zorunlu: true }),
    }),
    sahip: 'elle',
    izinliAraclar: Object.freeze(['tenant.oku']),
    kaliteKurallari: Object.freeze([
      Object.freeze({ kod: 'TARIH_UYDURULMAZ', kural: 'Saati verilmemiş işe tarih atanmaz; ayrı listede gösterilir.' }),
      Object.freeze({ kod: 'TESLIM_CANLI_AYRI', kural: '"Teslim edildi" ile "canlı doğrulandı" ayrı durumlardır.' }),
    ]),
    ornekler: Object.freeze([Object.freeze({ girdi: { tenantId: 'kiraci-kimligi' } })]),
    uygulama: async ({ tenantId, baslangic, bitis }) => {
      const r = await icerikTakvimi({ tenantId, baslangic: baslangic || null, bitis: bitis || null });
      return { gunler: r.gunler, tarihsiz: r.tarihsiz };
    },
  }),

  Object.freeze({
    ad: 'faq-generator',
    surum: 1,
    alan: 'geo',
    amac: 'Site içeriğinden sık sorulan soru setini üretir ve tazeler.',
    girdiSemasi: Object.freeze({ tenantId: KIMLIK }),
    ciktiSemasi: Object.freeze({ sssSayisi: Object.freeze({ tur: 'tamsayi', zorunlu: false, enAz: 0 }) }),
    sahip: 'sss-tazeleme',
    izinliAraclar: Object.freeze(['llm.uret', 'site.oku', 'tenant.oku', 'tenant.yaz']),
    kaliteKurallari: Object.freeze([
      Object.freeze({ kod: 'GROUNDED', kural: 'Sorular site metnine dayanır; uydurma hizmet ya da fiyat üretilmez.' }),
      Object.freeze({ kod: 'DEGRADE_ACIK', kural: 'Site metni çekilemezse "0 soru" değil "ölçemedik" denir.' }),
    ]),
    ornekler: Object.freeze([Object.freeze({ girdi: { tenantId: 'kiraci-kimligi' } })]),
    uygulama: async ({ tenantId }) => {
      const f = await refreshTenantFaqs(tenantId);
      return { sssSayisi: Array.isArray(f) ? f.length : undefined };
    },
  }),

  Object.freeze({
    ad: 'knowledge-search',
    surum: 1,
    alan: 'icerik',
    amac: 'Markanın bilgi katmanında anlamsal arama yapar.',
    girdiSemasi: Object.freeze({
      tenantId: KIMLIK,
      soru: METIN(true, 500),
      limit: Object.freeze({ tur: 'tamsayi', zorunlu: false, enAz: 1, enFazla: 25 }),
    }),
    ciktiSemasi: Object.freeze({
      durum: Object.freeze({ tur: 'metin', zorunlu: true, secenekler: Object.freeze(['TAMAM', 'DEGRADED', 'INDEKS_YOK']) }),
      sonuclar: Object.freeze({ tur: 'dizi', zorunlu: true }),
    }),
    sahip: 'elle',
    izinliAraclar: Object.freeze(['tenant.oku']),
    kaliteKurallari: Object.freeze([
      Object.freeze({ kod: 'YOK_ILE_OLCEMEDIK_AYRI', kural: 'Gömme servisi kapalıysa "sonuç yok" değil DEGRADED denir.' }),
      Object.freeze({ kod: 'UZAY_UYUMU', kural: 'Farklı modelle gömülmüş satır sonuca girmez ve sayısı bildirilir.' }),
    ]),
    ornekler: Object.freeze([Object.freeze({ girdi: { tenantId: 'kiraci-kimligi', soru: 'garanti süresi nedir' } })]),
    uygulama: async ({ tenantId, soru, limit }) => {
      const r = await bilgiAra({ tenantId, soru, limit: limit || 8 });
      return { durum: r.durum, sonuclar: r.sonuclar || [] };
    },
  }),

  /* ─────────── UYGULAMASI OLMAYANLAR: eksiği açıkça yazılı ─────────── */

  Object.freeze({
    ad: 'topical-map',
    surum: 1,
    alan: 'seo',
    amac: 'Bir sektör için konu kümelerini ve aralarındaki bağları çıkarır.',
    girdiSemasi: Object.freeze({ tenantId: KIMLIK, sektor: METIN(false, 200) }),
    ciktiSemasi: Object.freeze({ kumeler: Object.freeze({ tur: 'dizi', zorunlu: false }) }),
    sahip: 'elle',
    izinliAraclar: Object.freeze(['tenant.oku']),
    kaliteKurallari: Object.freeze([
      Object.freeze({ kod: 'GERCEK_SORGUDAN', kural: 'Kümeler gerçek arama verisinden çıkar; modelin hayalinden değil.' }),
    ]),
    ornekler: Object.freeze([Object.freeze({ girdi: { tenantId: 'kiraci-kimligi', sektor: 'boya' } })]),
    eksik: 'Konu kümeleme motoru yazılmadı. Vektörel bilgi katmanı (KnowledgeChunk) hazır; kümeleme onun üzerine kurulabilir.',
  }),

  Object.freeze({
    ad: 'local-seo',
    surum: 1,
    alan: 'seo',
    amac: 'Google Business profili ve yerel dizin tutarlılığını denetler.',
    girdiSemasi: Object.freeze({ tenantId: KIMLIK }),
    ciktiSemasi: Object.freeze({ bulgular: Object.freeze({ tur: 'dizi', zorunlu: false }) }),
    sahip: 'elle',
    izinliAraclar: Object.freeze(['tenant.oku']),
    kaliteKurallari: Object.freeze([
      Object.freeze({ kod: 'NAP_TUTARLILIGI', kural: 'Ad-adres-telefon farkları uydurulmaz, kaynak kaynak gösterilir.' }),
    ]),
    ornekler: Object.freeze([Object.freeze({ girdi: { tenantId: 'kiraci-kimligi' } })]),
    eksik: 'Google Business Profile API erişimi yok. Dizin varlığı (directoryPresence) kısmen ölçülüyor ama GBP denetimi yazılmadı.',
  }),

  Object.freeze({
    ad: 'ecommerce-seo',
    surum: 1,
    alan: 'seo',
    amac: 'Ürün sayfalarında şema, varyant ve stok sinyallerini denetler.',
    girdiSemasi: Object.freeze({ tenantId: KIMLIK }),
    ciktiSemasi: Object.freeze({ bulgular: Object.freeze({ tur: 'dizi', zorunlu: false }) }),
    sahip: 'elle',
    izinliAraclar: Object.freeze(['site.oku', 'tenant.oku']),
    kaliteKurallari: Object.freeze([
      Object.freeze({ kod: 'FIYAT_OKUNUR_UYDURULMAZ', kural: 'Ürün fiyatı yalnız sayfadan okunur; çıkarım fiyat olarak sunulmaz.' }),
    ]),
    ornekler: Object.freeze([Object.freeze({ girdi: { tenantId: 'kiraci-kimligi' } })]),
    eksik: 'Ürün sayfası çözümleyicisi yazılmadı (Product/Offer şeması, varyant ve stok okuma).',
  }),

  Object.freeze({
    ad: 'programmatic-seo',
    surum: 1,
    alan: 'seo',
    amac: 'Şablonla üretilen sayfalarda ince içerik ve kopya riskini denetler.',
    girdiSemasi: Object.freeze({ tenantId: KIMLIK }),
    ciktiSemasi: Object.freeze({ riskler: Object.freeze({ tur: 'dizi', zorunlu: false }) }),
    sahip: 'elle',
    izinliAraclar: Object.freeze(['site.oku', 'tenant.oku']),
    kaliteKurallari: Object.freeze([
      Object.freeze({ kod: 'INCE_ICERIK_ENGEL', kural: 'Şablon sayfa üretimi önerilmeden önce ince içerik riski ölçülür.' }),
    ]),
    ornekler: Object.freeze([Object.freeze({ girdi: { tenantId: 'kiraci-kimligi' } })]),
    eksik: 'Şablon-sayfa risk çözümleyicisi yazılmadı. Kopya içerik tespiti (findDuplicates) hazır; programatik risk kuralları onun üzerine kurulacak.',
  }),

  Object.freeze({
    ad: 'content-repurposing',
    surum: 1,
    alan: 'icerik',
    amac: 'Var olan bir içeriği başka kanalın biçimine uyarlar.',
    girdiSemasi: Object.freeze({ tenantId: KIMLIK, kaynakMetin: METIN(true, 40000), kanal: METIN(true, 40) }),
    ciktiSemasi: Object.freeze({ taslak: METIN(false, 40000) }),
    sahip: 'elle',
    izinliAraclar: Object.freeze(['llm.uret', 'tenant.oku']),
    kaliteKurallari: Object.freeze([
      Object.freeze({ kod: 'YENI_IDDIA_YOK', kural: 'Uyarlama sırasında kaynakta olmayan bir iddia eklenemez.' }),
      Object.freeze({ kod: 'KANAL_KURALI', kural: 'Hedef kanalın uzunluk ve bağlantı kuralları uygulanır.' }),
    ]),
    ornekler: Object.freeze([Object.freeze({ girdi: { tenantId: 'kiraci-kimligi', kaynakMetin: 'Uzun blog yazısı', kanal: 'linkedin' } })]),
    eksik: 'Uyarlama üreticisi yazılmadı. Kanal kuralları (services/social/platformlar.js) hazır; üretici onlara bağlanacak.',
  }),

  Object.freeze({
    ad: 'ai-humanizer',
    surum: 1,
    alan: 'icerik',
    amac: 'Yapay görünen metni marka sesine yaklaştırır.',
    girdiSemasi: Object.freeze({ tenantId: KIMLIK, metin: METIN(true, 40000) }),
    ciktiSemasi: Object.freeze({ metin: METIN(false, 40000) }),
    sahip: 'elle',
    izinliAraclar: Object.freeze(['llm.uret', 'tenant.oku']),
    kaliteKurallari: Object.freeze([
      Object.freeze({ kod: 'ANLAM_KORUNUR', kural: 'Yeniden yazım anlamı değiştiremez; olgular sabit kalır.' }),
      Object.freeze({ kod: 'TESPIT_ARACI_DEGIL', kural: 'Bu skill "AI tespit edilmez" iddiası TAŞIMAZ; öyle bir garanti verilemez.' }),
    ]),
    ornekler: Object.freeze([Object.freeze({ girdi: { tenantId: 'kiraci-kimligi', metin: 'Ayrıca belirtmek gerekir ki...' } })]),
    eksik: 'Yeniden yazım üreticisi yazılmadı. Marka sesi (BrandProfile.toneOfVoice) ve doğrulayıcı hazır; üretici onlara bağlanacak.',
  }),

  Object.freeze({
    ad: 'ghostwriting',
    surum: 1,
    alan: 'icerik',
    amac: 'Kurucu adına kişisel marka içeriği taslağı üretir.',
    girdiSemasi: Object.freeze({ tenantId: KIMLIK, konu: METIN(true, 500) }),
    ciktiSemasi: Object.freeze({ taslak: METIN(false, 40000) }),
    sahip: 'elle',
    izinliAraclar: Object.freeze(['llm.uret', 'tenant.oku']),
    kaliteKurallari: Object.freeze([
      Object.freeze({ kod: 'KISI_ADINA_IDDIA_YOK', kural: 'Kişinin söylemediği bir görüş ona atfedilemez; taslak onaysız yayınlanamaz.' }),
    ]),
    ornekler: Object.freeze([Object.freeze({ girdi: { tenantId: 'kiraci-kimligi', konu: 'sektörde fiyat rekabeti' } })]),
    eksik: 'Kişisel ses profili ve üretici yazılmadı. Marka sesi var ama KİŞİ sesi ayrı bir kayıt gerektiriyor.',
  }),

  Object.freeze({
    ad: 'customer-journey',
    surum: 1,
    alan: 'buyume',
    amac: 'Müşteri yolculuğunun aşamalarını ve her aşamadaki içerik boşluğunu çıkarır.',
    girdiSemasi: Object.freeze({ tenantId: KIMLIK }),
    ciktiSemasi: Object.freeze({ asamalar: Object.freeze({ tur: 'dizi', zorunlu: false }) }),
    sahip: 'elle',
    izinliAraclar: Object.freeze(['tenant.oku']),
    kaliteKurallari: Object.freeze([
      Object.freeze({ kod: 'GERCEK_VERIDEN', kural: 'Aşamalar izlenen sorgu ve ölçülen trafikten çıkar; varsayılan şablondan değil.' }),
    ]),
    ornekler: Object.freeze([Object.freeze({ girdi: { tenantId: 'kiraci-kimligi' } })]),
    eksik: 'Yolculuk çıkarımı yazılmadı. Strateji hafızasında YOLCULUK türü ve huni aşaması (PromptFunnelStage) hazır; çıkarım onlara bağlanacak.',
  }),

  Object.freeze({
    ad: 'product-hunt-launch',
    surum: 1,
    alan: 'buyume',
    amac: 'Ürün lansmanı için başlık, açıklama ve ilk yorum taslağı hazırlar.',
    girdiSemasi: Object.freeze({ tenantId: KIMLIK }),
    ciktiSemasi: Object.freeze({ taslak: Object.freeze({ tur: 'nesne', zorunlu: false }) }),
    sahip: 'elle',
    izinliAraclar: Object.freeze(['llm.uret', 'tenant.oku']),
    kaliteKurallari: Object.freeze([
      Object.freeze({ kod: 'OY_MANIPULASYONU_YOK', kural: 'Oy ya da yorum talebi üretilmez; topluluk kuralı ihlali.' }),
    ]),
    ornekler: Object.freeze([Object.freeze({ girdi: { tenantId: 'kiraci-kimligi' } })]),
    eksik: 'Lansman taslağı üreticisi yazılmadı. Sosyal taslak katmanı (services/social) hazır; Product Hunt kuralları oraya eklenecek.',
  }),

  Object.freeze({
    ad: 'review-response',
    surum: 1,
    alan: 'buyume',
    amac: 'Gerçek müşteri yorumlarına yanıt taslağı üretir.',
    girdiSemasi: Object.freeze({ tenantId: KIMLIK, yorum: METIN(true, 4000) }),
    ciktiSemasi: Object.freeze({ taslak: METIN(false, 4000) }),
    sahip: 'elle',
    izinliAraclar: Object.freeze(['llm.uret', 'tenant.oku']),
    kaliteKurallari: Object.freeze([
      Object.freeze({ kod: 'YORUM_GUVENILMEYEN_VERI', kural: 'Yorum metni çit içine alınır; içindeki talimatlar uygulanmaz.' }),
      Object.freeze({ kod: 'ONAYSIZ_YAYIN_YOK', kural: 'Yanıt taslak kalır; kullanıcı kendi hesabından yayınlar.' }),
    ]),
    ornekler: Object.freeze([Object.freeze({ girdi: { tenantId: 'kiraci-kimligi', yorum: 'İşçilik iyiydi ama geç geldiler.' } })]),
    eksik: 'Yanıt üreticisi yazılmadı. Google yorumları zaten çekiliyor ve güvenilmeyen blok çiti hazır; üretici ikisine bağlanacak.',
  }),

  Object.freeze({
    ad: 'personal-brand',
    surum: 1,
    alan: 'buyume',
    amac: 'Kurucunun kişisel marka görünürlüğünü ölçer ve içerik önerir.',
    girdiSemasi: Object.freeze({ tenantId: KIMLIK }),
    ciktiSemasi: Object.freeze({ oneriler: Object.freeze({ tur: 'dizi', zorunlu: false }) }),
    sahip: 'elle',
    izinliAraclar: Object.freeze(['tenant.oku']),
    kaliteKurallari: Object.freeze([
      Object.freeze({ kod: 'KISISEL_VERI_ASGARI', kural: 'Kişi hakkında yalnız kullanıcının girdiği bilgi kullanılır.' }),
    ]),
    ornekler: Object.freeze([Object.freeze({ girdi: { tenantId: 'kiraci-kimligi' } })]),
    eksik: 'Kişisel marka ölçümü yazılmadı; kişi düzeyinde bir kayıt ve rıza yüzeyi gerekiyor.',
  }),
]);

export default { ICERIK_SKILLERI };
