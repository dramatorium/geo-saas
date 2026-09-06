/**
 * KOD DEĞİŞİKLİĞİ uçları: müşterinin sayfasında yapılan değişikliklerin
 * defteri, onayı ve geri alınması.
 *
 * ⚠️⚠️ BU YÜZEY ÖNCEKİ HER ŞEYDEN FARKLI RİSKLİ. Bugüne kadar panelden
 *    tetiklenen her şey ETKİSİZ malzeme üretiyordu (JSON-LD, meta, llms.txt);
 *    yanlış olsa bile müşterinin sayfası çalışmaya devam ediyordu. Buradan
 *    onaylanan bir satır var olan işaretlemeyi DEĞİŞTİRİYOR ve yanlışsa sayfa
 *    bozulur. Bu yüzden her uç `services/coding/degisiklik.js` içindeki
 *    kapılardan geçiyor; burada ikinci bir kural seti YOK.
 *
 * ⚠️⚠️ SERVİS KATMANI YENİDEN YAZILMIYOR. Kapılar (kademe 2 onayı, toplu
 *    uygulama sınırı, `oncesi` yoksa geri alınamaz) tek yerde duruyor.
 *    Controller'da bir kopyasını tutmak, iki sürümün zamanla ayrışması ve
 *    birinin gevşemesi demekti.
 *
 * ⚠️ HER UÇ `tenantId` KAPSAMINDA. Kapı rota katmanında
 *    (`requireTenantAccess`), servis katmanında da `tenantId` zorunlu; ikisi
 *    birbirinin yedeği değil, ikisi de gerekli.
 */

import {
  degisiklikYaz,
  durumGecir,
  topluOnayla,
  topluUygula,
  geriAlmaPlani,
  geriAl,
  sayfaDegisiklikleri,
  ozet,
  DURUM,
} from '../services/coding/degisiklik.js';
import { icBaglantiOner } from '../services/coding/icBaglantiKosumu.js';
import { degisiklikGorunumu } from '../services/coding/degisiklikGorunumu.js';
import { betikErtelemeOner } from '../services/coding/betikErtelemeKosumu.js';
import { canliDogrulamaKosumu } from '../services/coding/canliDogrulamaKosumu.js';
import { AppError } from '../middleware/errorHandler.js';

/** İstek gövdesinden id listesi okur. */
function idListesi(govde) {
  const idler = govde && Array.isArray(govde.idler) ? govde.idler : null;
  if (!idler || !idler.length) throw new AppError('En az bir değişiklik seçilmeli.', 400);
  if (idler.some((i) => typeof i !== 'string' || !i.trim())) {
    throw new AppError('Geçersiz değişiklik kimliği.', 400);
  }
  return idler;
}

/**
 * Gövde yazımının açık olup olmadığı isteği yapanın bildirdiği bir bilgi.
 *
 * ⚠️⚠️ ÜÇ DEĞER, İKİ DEĞİL: `true`, `false` ve BİLİNMİYOR (`null`). WordPress
 *    eklentisi `apply_body` ayarını sunucuya bildirmiyor, yani sunucu bir
 *    sitenin gövdeye yazıp yazamayacağını çoğu zaman BİLMİYOR. Verilmeyen
 *    değeri `false` saymak "kapalı" demek olurdu ve bu bir iddia; `true`
 *    saymak ise uygulanamayacak bir değişikliği uygulanmış göstermek olurdu.
 *    Bilmemek ayrı bir durum ve `degisiklik.js` onu ayrı kodla döndürüyor.
 */
function govdeAcikOku(kaynak) {
  const v = kaynak?.govdeAcik;
  if (v === true || v === 'true' || v === '1') return true;
  if (v === false || v === 'false' || v === '0') return false;
  return null;
}

/** GET /api/v1/kod-degisikligi/:tenantId/ozet */
export async function ozetHandler(req, res) {
  const o = await ozet({ tenantId: req.params.tenantId });
  return res.status(200).json({ error: false, ozet: o });
}

/** GET /api/v1/kod-degisikligi/:tenantId/sayfa?sayfa=... */
export async function sayfaHandler(req, res) {
  const sayfa = typeof req.query.sayfa === 'string' ? req.query.sayfa.trim() : '';
  if (!sayfa) throw new AppError('Sayfa adresi zorunlu (`sayfa` parametresi).', 400);
  const degisiklikler = await sayfaDegisiklikleri({
    tenantId: req.params.tenantId,
    sayfaUrl: sayfa,
    govdeAcik: govdeAcikOku(req.query),
  });
  return res.status(200).json({ error: false, sayfa, degisiklikler });
}

/** POST /api/v1/kod-degisikligi/:tenantId */
export async function yazHandler(req, res) {
  const g = req.body && typeof req.body === 'object' ? req.body : {};
  const satir = await degisiklikYaz({
    tenantId: req.params.tenantId,
    sayfaUrl: g.sayfaUrl,
    tur: g.tur,
    hedef: g.hedef,
    secici: g.secici,
    oncesi: g.oncesi,
    sonrasi: g.sonrasi,
    gerekce: g.gerekce,
    kanal: g.kanal,
  });
  return res.status(201).json({ error: false, degisiklik: satir });
}

/**
 * POST /api/v1/kod-degisikligi/:tenantId/onayla
 *
 * ⚠️⚠️ ONAYLAYAN KİŞİ JETONDAN OKUNUYOR, GÖVDEDEN DEĞİL. Gövdeden almak,
 *    isteyenin kendini başkası olarak yazmasına izin verirdi ve kademe 2
 *    kapısı tam olarak bu alana bakıyor.
 */
export async function onaylaHandler(req, res) {
  const sonuc = await topluOnayla({
    tenantId: req.params.tenantId,
    idler: idListesi(req.body),
    kullaniciId: req.user.sub,
  });
  return res.status(200).json({ error: false, ...sonuc });
}

/**
 * POST /api/v1/kod-degisikligi/:tenantId/reddet
 *
 * ⚠️⚠️ REDDEDEN AYRI KOLONA YAZILIYOR (`reddedenId`), `onaylayanId`ye DEĞİL.
 *    Kademe 2 kapısı `onaylayanId`ye bakıyor; reddeden kişiyi oraya yazmak,
 *    reddedilmiş bir satırı "onaylayanı var" gösterirdi ve ileride açılan bir
 *    geçişte kapı yanlış tarafa düşerdi. Kolon açılana kadar bu soru
 *    "reddedeni hiç yazma" diye çözülüyordu, yani cevapsızdı.
 *
 * ⚠️ Kimlik JETONDAN okunuyor, gövdeden değil.
 */
export async function reddetHandler(req, res) {
  const g = req.body && typeof req.body === 'object' ? req.body : {};
  const sonuc = await durumGecir({
    tenantId: req.params.tenantId,
    degisiklikId: g.id,
    yeniDurum: DURUM.REDDEDILDI,
    kullaniciId: req.user.sub,
    hataMesaji: typeof g.gerekce === 'string' ? g.gerekce : null,
  });
  return res.status(200).json({ error: false, degisiklik: sonuc });
}

/**
 * POST /api/v1/kod-degisikligi/:tenantId/uygula  (TOPLU)
 *
 * ⚠️⚠️ "UYGULA" BURADA SİTEYE YAZMIYOR. Bu ürünün WordPress kanalı ÇEKME
 *    kanalı: eklenti kendi sayfasını üretirken listeyi çekip uyguluyor.
 *    Buradaki işlem defteri ilerletiyor, yani "bu satır artık servis
 *    edilsin" diyor. Sunucunun "yazdım" demesi, yapmadığı bir işi yapılmış
 *    göstermek olurdu; gerçekten uygulandığı, sayfada bırakılan işaretin
 *    canlıda görülmesiyle anlaşılıyor.
 *
 * ⚠️⚠️ TOPLU YOL YALNIZ KADEME 0'I KABUL EDİYOR ve bu servis katmanının
 *    kuralı, burada gevşetilmiyor. Kırk değişikliği tek seferde basıp sayfa
 *    bozulduğunda hangisinin bozduğunu bulmak, kırılabilen kademelerde
 *    imkânsıza yakın. Kademe 1 ve 2 için TEK TEK uygulanan kardeş uç var.
 */
export async function uygulaHandler(req, res) {
  const sonuc = await topluUygula({
    tenantId: req.params.tenantId,
    idler: idListesi(req.body),
    govdeAcik: govdeAcikOku(req.body),
  });
  return res.status(200).json({ error: false, ...sonuc });
}

/**
 * POST /api/v1/kod-degisikligi/:tenantId/:degisiklikId/uygula  (TEK)
 *
 * ⚠️⚠️ AYRI UÇ, GİZLİ DAL DEĞİL. Toplu ucun "tek eleman gelirse kuralı
 *    yumuşat" diye davranması, aynı adresin bazen kademe 2'yi kabul edip
 *    bazen etmesi demekti; okuyan kişi hangi kuralın geçerli olduğunu
 *    adrese bakarak anlayamazdı. İki farklı kapı, iki farklı adres.
 *
 * ⚠️⚠️ KAPI GEVŞEMİYOR. Tek tek uygulama `durumGecir` üzerinden gidiyor ve o
 *    da aynı `uygulamaKapisi`ndan geçiyor: kademe 2 onaysız, kanal
 *    yazamıyorsa ya da yazıp yazamayacağı BİLİNMİYORSA uygulanmıyor.
 *    Toplu yoldan tek farkı, kademe kısıtının olmaması.
 */
export async function tekUygulaHandler(req, res) {
  const satir = await durumGecir({
    tenantId: req.params.tenantId,
    degisiklikId: req.params.degisiklikId,
    yeniDurum: DURUM.UYGULANDI,
    govdeAcik: govdeAcikOku(req.body),
  });
  return res.status(200).json({ error: false, degisiklik: satir });
}

/**
 * GET /api/v1/kod-degisikligi/:tenantId/:degisiklikId/geri-alma-plani
 *
 * ⚠️ PLAN AYRI BİR UÇ, ÇÜNKÜ GERİ ALMA HER ZAMAN MÜMKÜN DEĞİL. Kullanıcının
 *    düğmeye basmadan önce "bu geri alınabilir mi, alınamıyorsa neden" cevabını
 *    görmesi gerekiyor; cevabı basıştan sonra vermek, geri alınamayan bir
 *    değişikliği geri alınabilir sanmasına izin vermek olurdu.
 */
export async function geriAlmaPlaniHandler(req, res) {
  const plan = await geriAlmaPlani({
    tenantId: req.params.tenantId,
    degisiklikId: req.params.degisiklikId,
    govdeAcik: govdeAcikOku(req.query),
  });
  return res.status(200).json({ error: false, plan });
}

/** POST /api/v1/kod-degisikligi/:tenantId/:degisiklikId/geri-al */
export async function geriAlHandler(req, res) {
  const sonuc = await geriAl({
    tenantId: req.params.tenantId,
    degisiklikId: req.params.degisiklikId,
    kullaniciId: req.user.sub,
    govdeAcik: govdeAcikOku(req.body),
  });
  return res.status(200).json({ error: false, ...sonuc });
}

/**
 * POST /api/v1/kod-degisikligi/:tenantId/oner/ic-baglanti
 *
 * ⚠️⚠️ ÖNERİ ÜRETİYOR, HİÇBİR ŞEY UYGULAMIYOR. Yazılan her satır `ONERILDI`
 *    durumunda açılıyor; uygulama ayrı bir karar. Bu ucun uygulama yetkisi
 *    YOK ve olmayacak.
 *
 * ⚠️⚠️ YENİ ÖLÇÜM TETİKLEMİYOR. Son tamamlanmış site grafiği koşumunun
 *    sonucunu okuyor; tarama başlatmıyor. Bir öneri ucunun uzun/ücretli bir
 *    ölçümü tetiklemesi, kullanıcının beklemediği bir harcama olurdu.
 *
 * ⚠️ SAYFA ÇEKİYOR (müşterinin kendi sitesinden), o yüzden yazma
 *    sınırlayıcısında ve `POST`: birden çok dış istek yapan bir işi okuma
 *    sınırlayıcısına koymak, tek kullanıcının siteyi dövmesine izin verirdi.
 */
export async function icBaglantiOnerHandler(req, res) {
  const g = req.body && typeof req.body === 'object' ? req.body : {};
  const sonuc = await icBaglantiOner({
    tenantId: req.params.tenantId,
    /* ⚠️ Kanal çağırandan; tahmin edilmiyor. Yanlış kanal yazmak,
       uygulanamayacak bir öneriyi uygulanabilir göstermek olurdu. */
    kanal: typeof g.kanal === 'string' ? g.kanal : 'WORDPRESS',
  });
  return res.status(200).json({ error: false, ...sonuc });
}

/**
 * GET /api/v1/kod-degisikligi/:tenantId/gorunum
 *
 * ⚠️⚠️ HTML DEĞİL, DOĞRULANMIŞ BİR BİLEŞEN AĞACI dönüyor. Panel onu
 *    `createElement` ile çiziyor; sunucudan HTML göndermek panelin
 *    `innerHTML` kullanmasını gerektirirdi ve o yol bu üründe kapalı.
 *
 * ⚠️ `atilan` ve `kirpildi` GİZLENMİYOR: bir düğüm şemadan geçemediyse ekran
 *    eksik çiziliyor demektir ve kullanıcı bunu görmeli.
 */
export async function gorunumHandler(req, res) {
  const g = await degisiklikGorunumu({ tenantId: req.params.tenantId });
  return res.status(200).json({
    error: false,
    gorunum: g.gorunum,
    gorunumAtilan: g.atilan,
    gorunumKirpildi: g.kirpildi,
    ozet: g.ozet,
  });
}

/**
 * POST /api/v1/kod-degisikligi/:tenantId/oner/betik-erteleme
 *
 * ⚠️⚠️⚠️ ÜRÜNÜN EN RİSKLİ DEĞİŞİKLİK TÜRÜNÜ ÖNERİYOR. `SCRIPT_DEFER` kademe 2:
 *    betik yürütme sırasını değiştiriyor ve yanlışsa SAYFA ÇALIŞMAZ. Bu uç
 *    yalnız ÖNERİ açıyor; uygulama insan onayı istiyor ve toplu uygulamaya
 *    hiçbir koşulda girmiyor.
 *
 * ⚠️ Sayfa çekiyor, o yüzden yazma sınırlayıcısında ve `POST`.
 */
export async function betikErtelemeOnerHandler(req, res) {
  const g = req.body && typeof req.body === 'object' ? req.body : {};
  const sonuc = await betikErtelemeOner({
    tenantId: req.params.tenantId,
    kanal: typeof g.kanal === 'string' ? g.kanal : 'WORDPRESS',
  });
  return res.status(200).json({ error: false, ...sonuc });
}

/**
 * POST /api/v1/kod-degisikligi/:tenantId/dogrula
 *
 * ⚠️⚠️ "UYGULANDI"YI "DOĞRULANDI"YA ÇEVİREN TEK YOL BU ve ölçümle çeviriyor.
 *    Defterdeki geçiş eskiden ölçüm YAPMADAN damga vuruyordu, yani "canlıda
 *    doğrulandı" sayısı çağıranın sözüne dayanan bir iddiaydı.
 *
 * ⚠️⚠️ ÖLÇEMEDİĞİMİZ SATIR `UYGULANDI` KALIYOR. "Doğrulayamadık" bir sonuç
 *    değil, bir bekleme durumu; bir sonraki koşumda yeniden denenir.
 *
 * ⚠️ Canlı sayfa çekiyor, o yüzden yazma sınırlayıcısında ve `POST`.
 */
export async function canliDogrulaHandler(req, res) {
  const sonuc = await canliDogrulamaKosumu({ tenantId: req.params.tenantId });
  return res.status(200).json({ error: false, ...sonuc });
}

export default {
  gorunumHandler,
  betikErtelemeOnerHandler,
  canliDogrulaHandler,
  ozetHandler, sayfaHandler, yazHandler, onaylaHandler, reddetHandler,
  uygulaHandler, tekUygulaHandler, geriAlmaPlaniHandler, geriAlHandler,
  icBaglantiOnerHandler,
};
