/**
 * SAĞLAYICI FRENİ — hız sınırına yakalanan sağlayıcıyı DAHA ÇOK zorlamamak.
 *
 * ⚠️⚠️ NEDEN VAR (08-21, kapasite ölçümünden çıktı). Bugünkü davranış şu:
 *    bir motor 429 alınca `withRetry` üstel backoff'la İKİ KEZ DAHA deniyor.
 *    Tek çağrı için doğru, ama sağlayıcı GENELİNDE yanlış: `ai_overview`,
 *    `ai_mode` ve `copilot` üçü de SerpApi ve o şerit taramanın dar boğazı
 *    (45 sıralı çağrı, diğerlerinin üç katı). SerpApi hız sınırına takıldığında
 *    aynı anda koşan iki tarama × üç motor × üç deneme, sınırı yiyen isteği
 *    KATLIYOR. Yangına benzin.
 *
 * ⚠️⚠️ FREN ÇEKİLİNCE MOTOR ATLANIYOR, İŞ PARK EDİLMİYOR. Bu ayrım önemli:
 *    kiracı devre kesicisi (`queue/circuitBreaker.js`) işi DLQ'ya park ediyor
 *    çünkü orada müşterinin sitesi çökmüş. Burada ise yalnız BİR sağlayıcı
 *    yorgun; kalan motorlarla ölçüm yapmak hâlâ anlamlı ve sistem eksik kapsamı
 *    zaten DÜRÜSTÇE raporluyor (`failedEngines`, `coverage.complete = false`).
 *    İşi park etmek, ölçülebilecek bir taramayı çöpe atmak olurdu.
 *
 * ⚠️ SÜRE KISA, KİRACI KESİCİSİNİNKİ GİBİ 1 SAAT DEĞİL. Hız sınırları
 *    saniye/dakika ölçeğinde sıfırlanıyor; bir saatlik fren, sekiz motorun
 *    üçünü bir saat boyunca düşürür ve ölçümü sebepsiz sakatlar.
 *
 * ⚠️⚠️ AÇILAMAZSA ENGELLEMİYOR (fail-open). Redis erişilemezse fren "kapalı"
 *    sayılıyor: bir izleme mekanizması yüzünden ürünün ana işini durdurmak,
 *    korumanın kendisinden büyük zarar. Aynı gerekçe `circuitBreaker.js`te de var.
 */

import logger from '../logger.js';

/**
 * ⚠️⚠️ REDIS TEMBEL YÜKLENİYOR VE `cacheConnection` KULLANILIYOR — ikisi de
 *    bilinçli, ikisi de ölçülmüş bir arızadan sonra.
 *    1) TEMBEL: bu modülü `citation/engines/index.js` import ediyor. Üstte
 *       statik import olsaydı, motor kayıt defterini import eden HER test
 *       Redis bağlantısı açardı ve süreç kapanmazdı (bu depoda belgelenmiş
 *       tuzak; ilk denemede chaos testi 5 dakika asıldı).
 *    2) `cacheConnection`: ana `connection` BullMQ için `maxRetriesPerRequest:
 *       null` ile açılıyor, yani Redis düşünce komutlar SONSUZA KADAR asılıyor.
 *       Bir fren kontrolünün taramayı asması, frenin çözdüğü sorundan beter.
 *       `cacheConnection` fail-fast (commandTimeout 2 sn, offline kuyruk yok).
 */
let _store = null;

/**
 * ⚠️⚠️ HERMETİK TEST KİPİNDE REDIS'E HİÇ GİDİLMİYOR. `test/setup.js`
 *    `globalThis.__geoPrisma__`ı kuruyor ve süitin tamamı bu işarete göre
 *    hermetik koşuyor. İşaret varken fren, komut yutan bir sahte store
 *    kullanıyor.
 *    NEDEN GEREKLİ: fren `citation/engines/index.js` üzerinden ALTI ayrı test
 *    dosyasına giriyor. Her birinin freni elle enjekte etmesini beklemek
 *    kırılgan; biri unutulduğu anda o dosya Redis bağlantısı açıyor ve
 *    `--test-isolation=process` altında ÇOCUK SÜREÇ HİÇ KAPANMIYOR (süit
 *    asılıyor, bu turda iki kez yaşandı).
 * ⚠️ Bu dal ÜRETİMDE ASLA çalışmaz: `__geoPrisma__` yalnız test kurulumunda
 *    atanıyor. Frenin GERÇEK davranışı `test/saglayici-freni.test.js`te sahte
 *    store enjekte edilerek sınanıyor, yani kapsam kaybı yok.
 */
const SESSIZ_STORE = {
  async exists() { return 0; },
  async incr() { return 0; },
  async expire() { return 1; },
  async set() { return 'OK'; },
  async del() { return 0; },
};

async function varsayilanStore() {
  if (globalThis.__geoPrisma__) return SESSIZ_STORE;
  if (_store) return _store;
  const mod = await import('../queue/connection.js');
  _store = mod.cacheConnection;
  return _store;
}

/** Bu kadar hız-sınırı hatası aynı pencerede görülürse fren çekilir. */
export const ESIK = 3;
/** Sayaç penceresi (sn). */
/**
 * Sayaç ömrü: son hatadan bu kadar saniye sonra sıfırlanıyor.
 * ⚠️ SABİT PENCERE DEĞİL (2026-08-22): ad bilerek "sessizlik" anlamında.
 *    Ayrıntı `hataKaydet` içindeki nota bakılmalı.
 */
export const PENCERE_SN = 60;
/** Fren süresi (sn). ⚠️ Kısa tutuldu; gerekçe dosya başında. */
export const FREN_SN = 120;

const sayacAnahtari = (s) => `sf:hata:${s}`;
const frenAnahtari = (s) => `sf:fren:${s}`;

/**
 * Hata HIZ SINIRI mı?
 *
 * ⚠️⚠️ `insufficient_quota` BURAYA GİRMİYOR, bilerek. O kalıcı bir durum
 *    (fatura/plan kotası bitti) ve frenlemek hiçbir şey düzeltmiyor: iki dakika
 *    sonra da aynı hatayı alacağız. Fren yalnız GEÇİCİ sıkışma için.
 *    `withRetry.isTransientError` de aynı ayrımı yapıyor.
 */
export function hizSiniriHatasiMi(err) {
  if (!err) return false;
  const kod = String(err.code || err.error?.code || '').toLowerCase();
  if (kod === 'insufficient_quota') return false;
  const mesaj = String(err.message || '').toLowerCase();
  if (mesaj.includes('insufficient_quota')) return false;
  const durum = err.status || err.statusCode || err.response?.status || 0;
  if (durum === 429) return true;
  return /rate.?limit|too many requests|\b429\b/.test(mesaj);
}

/** Sağlayıcı şu an frenli mi? */
export async function frenliMi(saglayici, { store = null } = {}) {
  if (!saglayici) return false;
  try {
    const s = store || await varsayilanStore();
    return (await s.exists(frenAnahtari(saglayici))) === 1;
  } catch {
    return false; // fail-open
  }
}

/**
 * Hız sınırı hatası kaydeder; eşiğe ulaşılırsa freni çeker.
 * @returns {Promise<boolean>} fren YENİ çekildiyse true
 */
export async function hataKaydet(saglayici, err, { store = null } = {}) {
  if (!saglayici || !hizSiniriHatasiMi(err)) return false;
  try {
    const s = store || await varsayilanStore();
    const adet = await s.incr(sayacAnahtari(saglayici));
    /* ⚠️⚠️ `expire` HER ARTIRIMDA (2026-08-22 denetim bulgusu). Eskiden yalnız
       ilk `incr`de konuyordu; o tek komut başarısız olursa sayaç TTL'SİZ kalıyor
       ve 60 saniyelik pencere SONSUZA dönüyordu. Ölçüldü (TTL'i modelleyen
       sahte store):
         1) normal            -> sayac 1, TTL 60
         2) expire ETIMEDOUT  -> sayac 1, TTL YOK
            ...günler sonra 2 hata daha -> fren çekildi
       Tetikleyici gerçekçi: `cacheConnection` bilerek `commandTimeout: 2000` ile
       açılıyor ve Redis'in yavaşladığı an, sağlayıcının 429 verdiği anla büyük
       ölçüde örtüşüyor. Sonuç, günler sonra tek bir 429 dalgasında gereksiz
       120 saniyelik fren, yani belgelenen değişmezin ("60 sn pencere") ihlali.
       ⚠️⚠️ PENCERE ARTIK SABİT DEĞİL, SESSİZLİK PENCERESİ (2026-08-22 ikinci
          tur denetimi bunu adlandırma sorunu olarak işaretledi). Eskiden sayaç
          İLK hatadan 60 sn sonra ölüyordu; şimdi SON hatadan 60 sn sonra
          ölüyor. Yani aralarında 59'ar saniye olan 3 hata (118 saniyeye
          yayılmış) da freni çekiyor.
          Değişmez şu hâle geldi: "ardarda gelen ve aralarında 60 sn'den az
          boşluk olan 3 hata". Sapma freni daha ERKEN çektiren yönde ve
          `basariKaydet` sayacı sildiği için pratik etki dar; ama belgelenen
          değişmez değişti, o yüzden burada AÇIKÇA yazılı.
          ⚠️ Alternatif (`SET key 1 EX 60 NX` + `INCR`) pencereyi sabit tutardı;
             seçilmedi çünkü iki komut arası yarışta TTL yine kaçabiliyor ve
             bu modülün fail-open tasarımında basitlik daha değerli. */
    await s.expire(sayacAnahtari(saglayici), PENCERE_SN);
    if (adet >= ESIK) {
      await s.set(frenAnahtari(saglayici), '1', 'EX', FREN_SN);
      await s.del(sayacAnahtari(saglayici));
      logger.warn('[saglayici-freni] fren çekildi', { saglayici, esik: ESIK, sureSn: FREN_SN });
      return true;
    }
    return false;
  } catch {
    return false; // fail-open
  }
}

/**
 * Başarılı çağrı: sayaç sıfırlanır.
 * ⚠️ FRENİ AÇMIYOR, yalnız sayacı siliyor. Fren süresi dolmadan açmak, hız
 *    sınırının sıfırlandığını VARSAYMAK olurdu; sağlayıcı tarafında öyle bir
 *    garanti yok ve erken dönmek freni anlamsız kılar.
 */
export async function basariKaydet(saglayici, { store = null } = {}) {
  if (!saglayici) return;
  try {
    const s = store || await varsayilanStore();
    await s.del(sayacAnahtari(saglayici));
  } catch {
    /* yut: sayaç temizliği ürünün işini durdurmamalı */
  }
}

/** Frenli sağlayıcıların listesi (teşhis yüzeyi için). */
export async function frenliSaglayicilar(saglayicilar = [], { store = null } = {}) {
  const cikti = [];
  for (const s of saglayicilar) {
    if (await frenliMi(s, { store })) cikti.push(s);
  }
  return cikti;
}

export default {
  frenliMi, hataKaydet, basariKaydet, hizSiniriHatasiMi, frenliSaglayicilar,
  ESIK, PENCERE_SN, FREN_SN,
};
