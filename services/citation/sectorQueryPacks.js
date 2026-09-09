/**
 * Sektör-özel sorgu paketleri — rakip-boşluğu kapatma (#3).
 *
 * Rakipler (Sheltron vb.) "sektör-özel GEO" satıyor. Bu katman, tenant'ın sektörüne
 * göre AI'da en değerli (karar/değerlendirme niyetli) TR takip-sorgusu şablonlarını
 * önerir — onboarding/sorgu yönetiminde tek-tık eklenir.
 *
 * DÜRÜSTLÜK: yalnız ŞABLON önerir (uydurma metrik/garanti yok); şehir varsa yerele
 * uyarlar, yoksa genel bırakır. SAF: ağsız, DB'siz.
 */

// Her paket: anahtar etiketler (sector+keywords sinyalinde aranır) + karar-niyetli
// TR sorgu şablonları ({hizmet}=sektör adı, {şehir}=varsa il). En değerli GEO sorguları:
// "en iyi", "tavsiye", "nasıl seçilir", "güvenilir", karşılaştırma.
import { sorguSehri } from '../geo/hizmetKapsami.js';

const PACKS = [
  { key: 'hukuk', label: 'Hukuk / Avukatlık', tags: ['hukuk', 'avukat', 'hukuki', 'dava', 'legal'],
    templates: ['{şehir} en iyi avukat', '{hizmet} konusunda uzman avukat tavsiye', 'güvenilir avukat nasıl seçilir', '{şehir} {hizmet} avukatı ücretleri', 'boşanma/icra/ceza avukatı önerisi {şehir}'] },
  { key: 'saglik', label: 'Sağlık / Klinik', tags: ['sağlık', 'saglik', 'klinik', 'doktor', 'diş', 'dis', 'estetik', 'hastane', 'tıp'],
    templates: ['{şehir} en iyi {hizmet} kliniği', '{hizmet} için doktor tavsiye {şehir}', '{hizmet} tedavisi nerede yaptırılır', 'güvenilir {hizmet} kliniği nasıl seçilir', '{şehir} {hizmet} fiyatları yorumları'] },
  { key: 'emlak', label: 'Emlak / Gayrimenkul', tags: ['emlak', 'gayrimenkul', 'konut', 'real estate', 'inşaat', 'insaat', 'proje'],
    templates: ['{şehir} güvenilir emlak danışmanı', '{şehir} yatırımlık konut tavsiye', 'emlak ofisi nasıl seçilir', '{şehir} {hizmet} fiyatları', 'en iyi gayrimenkul danışmanlığı {şehir}'] },
  { key: 'eticaret', label: 'E-ticaret / Perakende', tags: ['e-ticaret', 'eticaret', 'mağaza', 'magaza', 'satış', 'perakende', 'online', 'ürün'],
    templates: ['en iyi {hizmet} markası', '{hizmet} nereden alınır güvenilir', '{hizmet} önerisi yorumları', '{hizmet} hangi marka iyi', 'uygun fiyatlı {hizmet} tavsiye'] },
  /* ⚠️⚠️ HABER PAKETİ (2026-09-08). On paketin hiçbiri yayıncılığı
     kapsamıyordu; haber sitesi eklendiğinde sektör eşleşmiyor ve tenant
     jenerik sorgularla ölçülüyordu.
     ⚠️ ŞABLONLAR DİĞERLERİNDEN FARKLI KURULDU ve sebebi ürünün kendisi:
        diğer sektörlerde değerli sorgu KARAR niyetli ("en iyi", "tavsiye"),
        haberde ise BİLGİ niyetli. Kimse "en iyi haber sitesi" diye sormuyor;
        motorlar haber sitesini bir OLAYI anlatırken kaynak gösteriyor. Bu
        yüzden şablonlar olay/konu ekseninde: "ne oldu", "son durum",
        "açıklaması". `{hizmet}` burada yayının konu alanı (ekonomi, spor...).
     ⚠️ `{şehir}` yerel yayıncılar için anlamlı, ulusal yayında boş kalıyor;
        paket bunu diğerleriyle aynı mekanizmadan alıyor. */
  { key: 'haber', label: 'Haber / Yayıncılık', tags: ['haber', 'gazete', 'medya', 'yayın', 'yayin', 'dergi', 'ajans', 'news', 'basın', 'basin'],
    templates: ['{hizmet} son dakika ne oldu', '{şehir} {hizmet} haberleri', '{hizmet} açıklaması ayrıntıları', '{hizmet} konusunda güvenilir kaynak', '{hizmet} son durum ne'] },
  /* ⚠️⚠️ SPOR PAKETİ (2026-09-10). Haber paketiyle AYNI SEBEPTEN bilgi
     niyetli: kimse "en iyi futbol kulübü" diye sormuyor, motorlar spor
     sitesini bir MAÇI, SKORU ya da FİKSTÜRÜ anlatırken kaynak gösteriyor.
     Karar niyetli şablon vermek bu sektörde ölçülemeyen sorgu üretirdi.
     ⚠️ `{hizmet}` burada takım/lig/branş adı (Galatasaray, Süper Lig,
        basketbol...), diğer sektörlerdeki gibi bir "hizmet" değil.
     ⚠️⚠️ SPOR SALONU BU PAKETE GİRMEMELİ ve İLK YAZIMDA GİRİYORDU. Ölçüldü
        (2026-09-10): `spor` etiketi "spor salonu"nu da yakalıyor ve paket
        "spor salonu maçı ne zaman" gibi kimsenin sormayacağı bir sorgu
        üretiyordu. Salon bir YEREL İŞLETME: doğru sorgu karar niyetli
        ("en iyi spor salonu Rize"). Bu yüzden pakete `haric` listesi eklendi;
        eleşen salon/fitness/pilates/yoga/stüdyo genel pakete düşüyor. */
  { key: 'spor', label: 'Spor / Kulüp / Spor yayıncılığı',
    tags: ['spor', 'futbol', 'basketbol', 'voleybol', 'kulüp', 'kulup', 'lig', 'maç', 'mac', 'fikstür', 'fikstur', 'taraftar', 'sport', 'football'],
    haric: ['salon', 'fitness', 'pilates', 'yoga', 'stüdyo', 'studyo', 'gym'],
    templates: ['{hizmet} maçı ne zaman', '{hizmet} puan durumu', '{hizmet} son maç sonucu', '{hizmet} fikstür bilgisi', '{hizmet} kadro ve son durum'] },
  { key: 'yazilim', label: 'Yazılım / SaaS / Teknoloji', tags: ['yazılım', 'yazilim', 'saas', 'software', 'teknoloji', 'uygulama', 'platform', 'b2b', 'fintech'],
    templates: ['en iyi {hizmet} yazılımı', '{hizmet} için hangi araç', '{hizmet} alternatifleri karşılaştırma', 'KOBİ için {hizmet} önerisi', 'güvenilir {hizmet} platformu tavsiye'] },
  { key: 'danismanlik', label: 'Danışmanlık / Ajans / Hizmet', tags: ['danışmanlık', 'danismanlik', 'ajans', 'agency', 'hizmet', 'pazarlama', 'consulting'],
    templates: ['{şehir} en iyi {hizmet} ajansı', 'güvenilir {hizmet} danışmanlığı tavsiye', '{hizmet} firması nasıl seçilir', '{şehir} {hizmet} hizmeti fiyatları', 'kurumsal {hizmet} önerisi'] },
  { key: 'egitim', label: 'Eğitim / Kurs', tags: ['eğitim', 'egitim', 'kurs', 'okul', 'akademi', 'dershane', 'sertifika'],
    templates: ['{şehir} en iyi {hizmet} kursu', 'güvenilir {hizmet} eğitimi tavsiye', '{hizmet} sertifikası nereden alınır', '{şehir} {hizmet} kursu fiyatları yorumları', 'online {hizmet} eğitimi önerisi'] },
  { key: 'turizm', label: 'Turizm / Otel / Restoran', tags: ['turizm', 'otel', 'restoran', 'seyahat', 'konaklama', 'cafe', 'kafe', 'yeme'],
    templates: ['{şehir} en iyi {hizmet}', '{şehir} {hizmet} tavsiye', 'güvenilir {hizmet} önerisi {şehir}', '{şehir} {hizmet} fiyatları yorumları', 'ailece gidilecek {hizmet} {şehir}'] },
  { key: 'guzellik', label: 'Güzellik / Estetik / Bakım', tags: ['güzellik', 'guzellik', 'estetik', 'kuaför', 'kuafor', 'spa', 'bakım', 'cilt', 'saç'],
    templates: ['{şehir} en iyi {hizmet} merkezi', 'güvenilir {hizmet} tavsiye {şehir}', '{hizmet} nerede yaptırılır {şehir}', '{şehir} {hizmet} fiyatları yorumları', '{hizmet} salonu nasıl seçilir'] },
  { key: 'finans', label: 'Finans / Muhasebe / Sigorta', tags: ['finans', 'muhasebe', 'mali müşavir', 'sigorta', 'yatırım', 'vergi', 'kredi'],
    templates: ['{şehir} güvenilir {hizmet} tavsiye', 'en iyi {hizmet} firması', '{hizmet} hizmeti nasıl seçilir', '{şehir} {hizmet} ücretleri', 'KOBİ için {hizmet} önerisi'] },
];

// Sektörü bilinmeyen/eşleşmeyen tenant için genel karar-niyetli paket.
const GENERIC = {
  key: 'genel', label: 'Genel (karar niyetli)',
  templates: ['en iyi {hizmet} {şehir}', 'güvenilir {hizmet} tavsiye', '{hizmet} nasıl seçilir', '{şehir} {hizmet} fiyatları yorumları', '{hizmet} firması önerisi'],
};

/* ⚠️ `city` ÜLKE GENELİYSE BOŞ GELİYOR (`sorguSehri`), yani `{şehir}` yer
   tutucusu siliniyor ve sorgu ulusal kalıyor. Şablona "Türkiye geneli"
   yazmak "Türkiye geneli en iyi avukat" gibi kimsenin sormadığı bir sorgu
   üretirdi; doğru davranış yereli KALDIRMAK. */
function fill(template, { service, city }) {
  let q = template.replace(/\{hizmet\}/g, service || 'hizmet');
  if (city) q = q.replace(/\{şehir\}/g, city);
  else q = q.replace(/\s*\{şehir\}\s*/g, ' ').trim();
  return q.replace(/\s{2,}/g, ' ').trim();
}

/**
 * @param {object} args
 * @param {string}   [args.sector]
 * @param {string}   [args.city]
 * @param {string[]} [args.keywords]
 * @returns {{matched, label, queries, source}}
 */
export function suggestSectorQueries({ sector = '', city = '', keywords = [] } = {}) {
  const signal = [sector, ...(Array.isArray(keywords) ? keywords : [])].join(' ').toLowerCase();
  /* ⚠️ `haric` (varsa) etiketten SONRA bakılıyor: bir paket kelimeyi yakalasa
     bile dışlama listesindeki bir ifade geçiyorsa o paket ATLANIYOR ve arama
     devam ediyor. Tek kullanıcısı bugün spor paketi ("spor salonu" bir kulüp
     değil, yerel işletme); gerekçe orada yazılı. */
  const pack =
    PACKS.find(
      (p) =>
        p.tags.some((t) => signal.includes(t)) &&
        !(p.haric || []).some((h) => signal.includes(h)),
    ) || GENERIC;
  // {hizmet} için en somut sinyal: sector adı (yoksa ilk anahtar kelime).
  const service = (sector && sector.trim()) || (Array.isArray(keywords) && keywords[0]) || '';
  const queries = [...new Set(pack.templates.map((t) => fill(t, { service: service.toLowerCase(), city: sorguSehri(city) })))]
    .filter(Boolean);
  return {
    matched: pack !== GENERIC,
    key: pack.key,
    label: pack.label,
    queries,
    source: 'sector-query-packs-2026',
  };
}

export default { suggestSectorQueries };
