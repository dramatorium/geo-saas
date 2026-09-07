/**
 * Citation Engine Registry + çoklu motor orkestrasyonu.
 *
 * Etkin motorlar = anahtarı olan (isAvailable) VE CITATION_ENGINES izin listesine
 * uyan motorlar. Anahtarı olmayan motor sessizce atlanır (sahte skor üretilmez).
 *
 * runBrandScan(): bir markayı tüm etkin motorlarda sorgular, her çalıştırmayı
 * detectBrand ile değerlendirir, motor-kırılımlı sonuç döndürür. Bir motor hata
 * verirse o motor 'error' ile işaretlenir; diğerleri etkilenmez (graceful degrade).
 */

import env from '../../../config/env.js';
import { ilerlemeYaz } from '../taramaDurumu.js';
import logger from '../../logger.js';
import { detectBrand } from '../detect.js';
import { checkAnswerFactuality } from '../factCheck.js';
import { confidenceFromRuns } from '../confidence.js';
import { motorKunyeleri } from '../protokol.js';
import { frenliMi, hataKaydet, basariKaydet } from '../saglayiciFreni.js';

/* ⚠️⚠️ FREN ENJEKTE EDİLEBİLİR, ve bu bir test kolaylığı DEĞİL zorunluluk:
   fren Redis'e bakıyor, `runBrandScan`i çağıran birim testleri ise hermetik
   (bkz. test/setup.js). Enjeksiyon olmadan her tarama testi Redis bağlantısı
   açardı ve süreç kapanmazdı. */
const VARSAYILAN_FREN = { frenliMi, hataKaydet, basariKaydet };

/**
 * Geçici hatada ilk bekleme (ms). 2 tekrarla gerçekleşen bekleme: 3sn, 6sn.
 *
 * ⚠️ Eski değer 400 ms idi ve o zaman doğruydu, çünkü motor bağdaştırıcıları
 *    kendi içlerinde ASIL backoff'u yapıyordu. O iç döngüler kaldırıldı
 *    (çarpım bug'ı, 2026-09-06); backoff'un tek sahibi burası olduğu için
 *    değer hız sınırına anlamlı gelen aralığa çekildi.
 */
const TEKRAR_TABAN_MS = 3_000;

/**
 * Tarama yolunda `Retry-After`a uyulabilecek EN UZUN süre.
 *
 * ⚠️⚠️ VARSAYILAN TAVAN (20 sn) BURADA TERS TEPİYORDU. `withRetry` sağlayıcı
 *    tavandan uzun bekleme isterse HİÇ tekrar etmiyor. Bunun sonucu bir uçurum:
 *      sunucu "20 sn bekle" derse -> bekleyip 3 çağrı yapıyoruz,
 *      sunucu "21 sn bekle" derse -> HİÇ beklemeden 1 çağrıda pes ediyoruz.
 *    Bir saniyelik fark ölçüm çabasını üçte bire indiriyordu ve ters yönde:
 *    sağlayıcı biraz daha fazla sabır isteyince biz daha ÇABUK vazgeçiyorduk.
 *
 * ⚠️⚠️ AYNI BORUDA ZATEN 65 SANİYE BEKLENİYOR. Önleyici jeton bütçesi
 *    (`services/citation/jetonButcesi.js`, `EN_UZUN_BEKLEME_MS`) pencere
 *    dolduğunda 65 saniyeye kadar bekliyor ve bu kabul edilmiş bir bedel.
 *    Tepkisel yolun 21 saniyeyi reddetmesi kendi borusuyla çelişiyordu.
 *
 * ⚠️⚠️ EN KÖTÜ HÂL MOTOR BAŞINA 2 x TAVAN VE BU DOĞAL SINIR ÖLÇÜLDÜ. İlk
 *    yazımda "5 sorgu x 3 tekrar x 2 uyku x 60 sn = 30 dakika" diye korkulup
 *    ayrı bir bekleme bütçesi eklenmişti; ölçüm bunu çürüttü. `motorTara` bir
 *    koşu kalıcı olarak düşünce motorun TAMAMINI bırakıyor (`motor hatası ->
 *    atlandı`), yani döngü sonraki sorgulara HİÇ geçmiyor. Sahte 429 ile
 *    ölçülen gerçek davranış:
 *      Retry-After 21 sn -> 3 çağrı, 42 sn bekleme
 *      Retry-After 45 sn -> 3 çağrı, 90 sn bekleme
 *      Retry-After 90 sn -> 1 çağrı, 0 sn bekleme (tavanı aşıyor, kısa kesiliyor)
 *    Ayrı bir bütçe bu sınırın üstüne İKİNCİ bir mekanizma koyardı ve hiç
 *    devreye girmezdi; eklenmedi.
 *
 * ⚠️ YALNIZ KUYRUK YOLU. `withRetry` varsayılanı (20 sn) DEĞİŞMEDİ: aynı
 *    yardımcı senkron HTTP uçlarında da kullanılıyor ve orada 60 saniyelik
 *    bir bekleme müşterinin isteğini asardı.
 */
const TEKRAR_TAVAN_MS = 60_000;
import { sanitizeSources } from '../sourceGap.js';
import { withRetry } from '../../withRetry.js';
import gemini from './gemini.js';
import openai from './openai.js';
import perplexity from './perplexity.js';
import claude from './claude.js';
import aiOverview from './aiOverview.js';
import aiMode from './aiMode.js';
import copilot from './copilot.js';
import grok from './grok.js';

// Kayıtlı tüm motorlar (öncelik sırası: gemini birincil). claude = Anthropic
// (web_search; anahtar yoksa atlanır). ai_overview = Google AI Overviews (SerpApi).
// ai_mode = Google AI Mode (SerpApi, ayrı konuşma yüzeyi). grok = xAI (canlı arama).
export const ALL_ENGINES = [gemini, openai, perplexity, claude, aiOverview, aiMode, copilot, grok];

/** CITATION_ENGINES + anahtar durumuna göre etkin motorları döndürür. */
/**
 * Motor kimliğini müşteriye gösterilebilir etikete çevirir.
 *
 * ⚠️ NEDEN VAR: `coverage.failedEngines` KİMLİK tutuyor (`openai`), panel ise
 *    müşteriye ad göstermek zorunda ("ChatGPT"); depo kuralı görünür jargonu
 *    yasaklıyor. Etiket motorun kendi tanımında zaten var, ikinci bir sözlük
 *    kurmak o tanımla ayrışırdı.
 * ⚠️ Tanınmayan kimlik GİZLENMİYOR, kimliğiyle dönüyor: adsız bırakmak
 *    kullanıcının hangi motorun düştüğünü hiç bilmemesi demek olurdu.
 */
export function motorEtiketi(id) {
  const motor = ALL_ENGINES.find((e) => e.id === id);
  return motor ? motor.label : String(id || '');
}

export function getEnabledEngines() {
  const setting = String(env.CITATION_ENGINES || 'auto').trim().toLowerCase();
  const allow =
    setting && setting !== 'auto'
      ? new Set(setting.split(',').map((s) => s.trim()).filter(Boolean))
      : null;
  return ALL_ENGINES.filter((e) => e.isAvailable() && (!allow || allow.has(e.id)));
}

/**
 * Tek motorun bütün sorgu × tekrar turunu koşar.
 *
 * ⚠️ SORGU VE TEKRAR DÖNGÜSÜ BİLEREK SIRALI. Paralellik motor değil SAĞLAYICI
 *    düzeyinde (aşağıda); böylece tek bir sağlayıcıya aynı anda birden fazla
 *    istek gitmiyor ve hız limiti yeme riski artmıyor.
 * ⚠️ Hata yalıtımı burada: bir motor yarıda kesilirse kısmi cevapları skora
 *    KATILMIYOR (aksi hâlde ilk başarılı cevap %100 görünür, kalan 429/503 ise
 *    yanıltıcı skor üretir) ve diğer motorlar etkilenmiyor.
 */
/**
 * Fren yazımını toplayıcıya ekler (hatası yutulur: fren yazımı ölçümü düşürmez).
 * Toplayıcı verilmezse eski davranış, yani ateşle-unut.
 */
function frenYazimiTopla(toplayici, p) {
  const guvenli = Promise.resolve(p).catch(() => {});
  if (Array.isArray(toplayici)) toplayici.push(guvenli);
  return guvenli;
}

async function motorTara({ engine, brand, queries, runsPerQuery, factSet, fren = VARSAYILAN_FREN, frenYazimlari = null, uyku = undefined, kosuBitti = null }) {
  const stat = { label: engine.label, totalRuns: 0, cited: 0, mentioned: 0, visible: 0 };
  const engineRuns = [];
  let tamamlandi = false;
  try {
    for (const query of queries) {
      for (let i = 0; i < runsPerQuery; i += 1) {
        /* Dayanıklılık: geçici hatada (429/5xx/timeout/ağ) üstel backoff'la 2 kez
           daha dene → daha az "incomplete" metrik. Kalıcı hatada (kötü anahtar,
           insufficient_quota) hemen düşer.
           ⚠️⚠️ BU, TÜM ATIF YOLUNDAKİ TEK TEKRAR KATMANI (2026-09-06). Motor
              bağdaştırıcılarının kendi iç döngüleri vardı ve bu katmanla
              ÇARPILIYORDU; ölçüldü: tek sorgu için Gemini 12 çağrı / 106 saniye,
              OpenAI 9 çağrı / 28 saniye. Gerekçenin tamamı o iki bağdaştırıcının
              `runQuery` başında. Buraya ikinci bir tekrar katmanı EKLEME.
           ⚠️ `baseDelayMs` 400'den 3000'e çıkarıldı: iç döngüler kapanınca
              backoff'un tek sahibi burası kaldı ve 400 ms bir hız sınırına karşı
              beklemek sayılmaz. Yeni bütçe 3 çağrı / ~9 saniye, yani eski
              TASARIM niyetiyle aynı, eski DAVRANIŞIN dörtte biri. */
        const { answer, sources } = await withRetry(
          /* `butceBekle`: jeton butcesi beklemesi YALNIZ kuyruk yolunda.
             Ayni motor `services/llm/generate.js` uzerinden senkron HTTP
             uclarinda da cagriliyor ve orada 60 saniyelik bir bekleme istegi
             asardi. Gerekce `engines/openai.js` icinde. */
          () => engine.runQuery(query, { locale: 'tr', uyku, butceBekle: true }),
          { retries: 2, baseDelayMs: TEKRAR_TABAN_MS, maxDelayMs: TEKRAR_TAVAN_MS, sleep: uyku },
        );
        const storedSources = sanitizeSources(sources);
        const r = detectBrand({ answer, sources: storedSources, brand });
        const visible = Boolean(r.mentioned || r.cited);
        // D1 — olgusal doğruluk: yanıttaki iddiaları tenant gerçekleriyle kıyasla.
        const factFlags = factSet ? checkAnswerFactuality(answer, factSet, { mentioned: r.mentioned }) : [];
        stat.totalRuns += 1;
        /* ⚠️⚠️ İLERLEME BİRİMİ "KOŞU", "MOTOR" DEĞİL (2026-09-06). Motor sayınca
           çubuk sekiz motorlu bir taramada dakikalarca hiç kıpırdamıyor, sonra
           birden %12 atlıyor; kullanıcı donduğunu sanıyor. Koşu (sorgu × tekrar)
           gerçek iş birimi ve toplamı çağrı ANINDA biliniyor.
           ⚠️ Haber POSTGRES'E DEĞİL, çağırana gidiyor: sıcak yola veritabanı
              yazımı eklemek bu özelliğin bedeli olamazdı. Çağıran (işlemci)
              bunu BullMQ'nun Redis'teki ilerleme alanına yazıyor.
           ⚠️ Geri çağırım PATLARSA tarama düşmemeli: ölçüm asıl iş, ilerleme
              gösterimi süs. `try` bilerek burada, çağırana bırakılmadı. */
        if (kosuBitti) { try { kosuBitti(); } catch { /* ilerleme ölçümü bozamaz */ } }
        if (r.cited) stat.cited += 1;
        if (r.mentioned) stat.mentioned += 1;
        if (visible) stat.visible += 1;
        engineRuns.push({
          engineId: engine.id,
          engineLabel: engine.label,
          query,
          cited: r.cited,
          mentioned: r.mentioned,
          visible,
          competitorsFound: r.competitorsFound,
          position: r.position ?? null,   // C2 — yanıttaki sıra (rakiplere göre)
          sentiment: r.sentiment ?? null, // C2 — marka çevresi duygusu (heuristik)
          competitorSentiment: Array.isArray(r.competitorSentiment) ? r.competitorSentiment : [], // G1
          factFlags,                      // D1 — olgusal tutarsızlık bayrakları
          sources: storedSources,
        });
      }
    }
    tamamlandi = true;
    /* Sağlayıcı sağlıklı: hız sınırı sayacı sıfırlanıyor (fren AÇILMIYOR,
       gerekçe saglayiciFreni.js içinde). */
    frenYazimiTopla(frenYazimlari, fren.basariKaydet(engine.provider || engine.id));
  } catch (err) {
    /* ⚠️⚠️ SAĞLAYICI FRENİ (08-21). Hata hız sınırıysa sağlayıcı düzeyinde
       sayılıyor; eşiği geçerse o sağlayıcının TÜM motorları kısa süre atlanıyor.
       Gerekçe `services/citation/saglayiciFreni.js` başında: SerpApi üç motorda
       ortak ve şerit taramanın dar boğazı, 429'da daha çok denemek yangına
       benzin döküyor.
       ⚠️⚠️ ÇAĞRI ANINDA `await` YOK, AMA YAZIM ARTIK KAYBOLMUYOR (2026-08-22
          denetim bulgusu). Burada `await` etmek yanlış olurdu: `cacheConnection`
          bilerek `commandTimeout: 2000` ile açılıyor ve Redis yavaşladığında her
          motor çağrısına 2 saniyeye kadar gecikme eklerdi. Ama ateşle-unut
          bırakmak kayıp üretiyordu: `worker.js` `shutdown()` işleri kapatıp
          doğrudan `process.exit(0)` çağırıyor ve bu yazımlar iş promise'ine
          bağlı olmadığı için deploy sırasındaki SIGTERM'de sessizce düşüyordu,
          yani frenin durumu tam da yeniden başlatma anında kayboluyordu.
          Çözüm: yazımlar toplanıp `runBrandScan` DÖNMEDEN önce bekleniyor.
          Gecikme yok, kayıp da yok. */
    frenYazimiTopla(frenYazimlari, fren.hataKaydet(engine.provider || engine.id, err));
    // Bir motor yarıda kesildiyse kısmi cevaplarını genel skora katma.
    // Aksi halde ilk başarılı cevap %100, kalan 429/503 ise yanıltıcı skor üretir.
    stat.totalRuns = 0;
    stat.cited = 0;
    stat.mentioned = 0;
    stat.visible = 0;
    stat.error = err.message;
    logger.warn('[citation] motor hatası -> atlandı (diğerleri devam)', {
      engine: engine.id,
      error: err.message,
    });
  }
  /* ⚠️⚠️ KAYNAK VEREMEYEN MOTORDA ATIF ORANI `null`, `0` DEĞİL (09-06).
     `detect.js` içinde `cited = sources.some(...)`, yani kaynak döndüremeyen
     bir motorun atıf oranı YAPISAL olarak sıfır; onu `0` yazmak "ölçtük ve
     hiç alıntılanmamışsın" demek olurdu, oysa doğru cümle "bu motorda atıf
     ÖLÇÜLEMİYOR". Bu ayrım (`null` ≠ `0`) bu ürünün her yerinde korunuyor ve
     `providesSources` beyanı bugüne kadar hiçbir yerde OKUNMUYORDU: sekiz
     motorun sekizinde tanımlıydı ve hiçbir kapıyı beslemiyordu. */
  stat.kaynakVerebilir = engine.providesSources !== false;
  stat.citationRate = !stat.kaynakVerebilir
    ? null
    : (stat.totalRuns ? stat.cited / stat.totalRuns : 0);
  stat.mentionRate = stat.totalRuns ? stat.mentioned / stat.totalRuns : 0;
  stat.visibilityRate = stat.totalRuns ? stat.visible / stat.totalRuns : 0;
  stat.score = Math.round(stat.visibilityRate * 100);
  // Motor başına Wilson %95 güven aralığı (skor bandı) — non-determinizm görünür.
  stat.confidence = confidenceFromRuns(stat.visible, stat.totalRuns);
  /* Hata hâlinde kısmi koşular DÜŞÜYOR — bölmeden önceki davranışın aynısı:
     `runs.push(...)` try bloğunun son satırıydı, hata olunca hiç çalışmıyordu. */
  return { engineRuns: tamamlandi ? engineRuns : [], stat };
}

/**
 * Bir markayı etkin motorlarda tarar.
 *
 * ⚠️⚠️ SAĞLAYICI BAZINDA PARALEL (08-16). Önce üç iç içe döngüyle TAMAMEN
 *    SIRALIYDI: 5 sorgu × 3 tekrar × 8 motor = 120 ardışık sağlayıcı çağrısı.
 *    Üretimde ölçüldü: `CITATION_SCAN` medyanı 602 sn, en uzunu 2584 sn (138 iş)
 *    ve o süre boyunca CPU %0 — yani süre hesapta değil, beklemede geçiyordu.
 *
 * ⚠️⚠️ PARALELLİK MOTOR DEĞİL SAĞLAYICI DÜZEYİNDE, ve bu bir ayrıntı değil:
 *    `ai_overview`, `ai_mode` ve `copilot` ÜÇÜ DE SerpApi kullanıyor (tek ve
 *    ücretli sağlayıcı). Sekiz motoru körlemesine paralel açmak SerpApi'ye üç
 *    kat eşzamanlı yük bindirir, hız limiti yeme ve boşa maliyet riski doğurur.
 *    Motorlar `provider` etiketine göre şeritlere ayrılıyor; şeritler paralel,
 *    şerit İÇİ sıralı. Böylece hiçbir sağlayıcıya aynı anda ikinci istek gitmiyor.
 *    ⚠️ `provider` yazmayan motor kendi `id`'siyle tek başına şerit olur, yani
 *       etiket unutulursa davranış GÜVENLİ tarafta kalır (yalnız hızlanmaz).
 *
 * ⚠️ ÇIKTI SIRASI DEĞİŞMİYOR: `runs` ve `byEngine`, şeritler bitince `active`
 *    sırasına göre birleştiriliyor. Panelde ve metriklerde motor sırası
 *    paralelleştirmeden ETKİLENMEMELİ; nöbetçi test bunu kolluyor.
 *
 * ⚠️ İkinci kat eşzamanlılık: worker aynı anda 2 iş koşuyor
 *    (`services/queue/worker.js`), yani en kötü hâlde şerit sayısının iki katı
 *    eşzamanlı çağrı olur. Sağlayıcı hataları artarsa önce buraya bak.
 *
 * @param {object} args
 * @param {object} args.brand           detectBrand marka nesnesi
 * @param {string[]} args.queries       Türkçe sorgular
 * @param {number} [args.runsPerQuery]  her sorgunun motor başına tekrarı (vars. 1)
 * @param {object[]} [args.engines]     override (vars. getEnabledEngines())
 * @returns {Promise<{enabledEngineIds:string[], runs:object[], byEngine:object, motorKunye:object}>}
 */
export async function runBrandScan({
  brand, queries, runsPerQuery = 1, engines, factSet = null, fren = VARSAYILAN_FREN,
  /* İlerleme geri çağırımı: her tamamlanan koşudan sonra
     `{ tamamlanan, toplam }` ile çağrılıyor. Verilmezse hiçbir maliyeti yok. */
  ilerleme = null,
  /* ⚠️ Yalnız TEST için enjekte ediliyor. Üretimde `undefined` kalıyor ve
     `withRetry` kendi gerçek `setTimeout` uykusunu kullanıyor. Enjeksiyon
     olmasaydı, geçici hata (429) fırlatan her test 9 saniye UYUYARAK geçerdi. */
  uyku = undefined,
} = {}) {
  /** Bu taramanın fren yazımları; tarama dönmeden topluca bekleniyor. */
  const frenYazimlari = [];
  const active = engines || getEnabledEngines();

  /* Şeritler: sağlayıcı -> o sağlayıcının motorlarının INDEKSLERİ.
     İndeks tutuluyor (motor nesnesi değil) ki aynı motor iki kez verilse bile
     sonuçlar karışmasın ve `active` sırası birebir korunabilsin. */
  const seritler = new Map();
  active.forEach((engine, i) => {
    const anahtar = engine.provider || engine.id;
    if (!seritler.has(anahtar)) seritler.set(anahtar, []);
    seritler.get(anahtar).push(i);
  });

  /* ⚠️ TOPLAM ÇAĞRI ANINDA BİLİNİYOR ve bu, ilerlemenin dürüst olmasının şartı:
     yüzde, sonradan öğrenilen bir paydaya göre değil, baştan bilinen paydaya
     göre hesaplanıyor. Payda sonradan değişseydi çubuk geri gidebilirdi.
     ⚠️ Frenli şerit de bu paydanın içinde: atlanan motorun koşuları hiç
        yapılmıyor, yani çubuk %100'e ULAŞMAYABİLİR. Bu bir kusur değil, ölçümün
        eksik kaldığının kendisi; tamamlanma sinyali işin DURUMUNDAN geliyor,
        çubuğun dolmasından değil. */
  const toplamKosu = active.length * queries.length * runsPerQuery;
  let tamamlananKosu = 0;
  /* Tek iş parçacığı: paralel şeritler bu sayacı yarışsız artırıyor. */
  const kosuBitti = ilerleme
    ? function(){ tamamlananKosu += 1; ilerleme(ilerlemeYaz(tamamlananKosu, toplamKosu)); }
    : null;

  const sonuclar = new Array(active.length);
  /* `motorTara` kendi hatasını yutuyor, yani buradaki Promise.all reddedemez;
     bir şerit patlasa bile diğerleri tamamlanır. */
  await Promise.all(
    [...seritler.entries()].map(async ([saglayici, indeksler]) => {
      /* ⚠️⚠️ FREN ŞERİT BAŞINDA BİR KEZ SORULUYOR, her motor için değil. Şerit
         zaten sıralı koşuyor; ortada fren çekilirse kalan motorlar yine de
         denenecek ve bu DOĞRU: fren "artık hiç deneme" değil, "yeni tarama bu
         sağlayıcıyla başlamasın" demek. Her motor için sormak, taramanın
         ortasında kapsamı sebepsiz daraltırdı. */
      if (await fren.frenliMi(saglayici)) {
        for (const i of indeksler) {
          const e = active[i];
          sonuclar[i] = {
            engineRuns: [],
            stat: {
              label: e.label,
              totalRuns: 0, cited: 0, mentioned: 0, visible: 0,
              citationRate: 0, mentionRate: 0, visibilityRate: 0, score: 0,
              /* ⚠️ SEBEP AÇIKÇA YAZILIYOR: `coverage.failedEngines` bunu
                 kayda geçiriyor ve "skor neden düştü" sorusu ancak bu metinle
                 cevaplanabiliyor. Sessizce atlamak, kapsam daralmasını
                 görünmez yapardı. */
              error: `saglayici-freni: ${saglayici} hız sınırında, bu tarama atlandı`,
            },
          };
        }
        logger.warn('[citation] sağlayıcı frenli -> şerit atlandı', {
          saglayici, motor: indeksler.map((i) => active[i].id),
        });
        return;
      }
      for (const i of indeksler) {
        sonuclar[i] = await motorTara({ engine: active[i], brand, queries, runsPerQuery, factSet, fren, frenYazimlari, uyku, kosuBitti });
      }
    }),
  );

  /* ⚠️ Fren yazımları burada bekleniyor: çağrı anında beklenmiyor (gecikme
     eklememek için), ama tarama dönmeden tamamlanıyorlar ki kapanışta
     (SIGTERM) kaybolmasınlar. */
  await Promise.allSettled(frenYazimlari);

  const runs = [];
  const byEngine = {};
  for (let i = 0; i < active.length; i += 1) {
    runs.push(...sonuclar[i].engineRuns);
    byEngine[active[i].id] = sonuclar[i].stat;
  }

  /* ⚠️⚠️ ÖLÇÜM KÜNYESİ BURADA TOPLANIYOR, YAZMA ANINDA DEĞİL (08-21). Motorlar
     model adını her çağrıda env'den okuyor; künyeyi sonradan yeniden türetmek
     tarama sırasında değişen bir ayarı kaçırır ve YANLIŞ künye üretir. Burada
     GERÇEKTEN kullanılan motor nesnelerinden okunuyor.
     Gerekçenin tamamı `services/citation/protokol.js` başında. */
  return { enabledEngineIds: active.map((e) => e.id), runs, byEngine, motorKunye: motorKunyeleri(active) };
}

export default { getEnabledEngines, runBrandScan, ALL_ENGINES };
