/**
 * ÖLÇÜM PROTOKOLÜ KÜNYESİ — bir skorun hangi koşullarda üretildiğini kaydeder.
 *
 * ⚠️⚠️ NEDEN VAR. Bu ürünün sattığı şey bir sayı: "AI görünürlüğünüz %38".
 *    O sayı YALNIZ üretildiği koşullarla birlikte anlamlı. Bugün kayıtta motor
 *    seti, tekrar sayısı ve güven aralığı var (iyi), ama şunlar YOKTU:
 *      · hangi MODEL cevapladı (hangi arama modeli sürümü)
 *      · hangi ALGILAYICI sürümü "anıldı/atıf verildi" dedi
 *      · hangi SORGU SETİ sürümü soruldu
 *      · skorun kendisi hangi FORMÜLLE hesaplandı
 *    Bunlar env'den okunuyor ve ölçümle birlikte saklanmıyordu; yani
 *    `OPENAI_MODEL` değiştiği gün bütün geçmiş skorlar sessizce kıyaslanamaz
 *    hâle geliyor ve NE ZAMAN değiştiğinin kaydı hiçbir yerde yok.
 *
 * ⚠️⚠️ BU DEPO O TUZAĞI BİR KEZ YAŞADI. 2026-06-17'de skor %38'den %20'ye
 *    düştü ve gerçek gerileme sanıldı; sebep OpenAI kotasının bitmesiyle motor
 *    setinin daralmasıydı. Kayıt o gün "tam ölçüm" diyordu. Motor seti alanı o
 *    olaydan sonra eklendi; bu dosya aynı dersin bir katman derinidir.
 *
 * ⚠️ KÜNYE ÖLÇÜM ANINDA TOPLANIYOR, YAZMA ANINDA DEĞİL. Motorlar model adını
 *    her çağrıda env'den okuyor; künyeyi sonradan yeniden türetmek, tarama
 *    sırasında değişen bir ayarı kaçırır ve YANLIŞ künye üretir. `runBrandScan`
 *    künyeyi gerçekten kullandığı motorlardan topluyor.
 *
 * ⚠️ SÜRÜM SABİTLERİNİ DEĞİŞTİREN, DEĞERİ ARTIRMAK ZORUNDA. Formülü ya da
 *    algılayıcıyı değiştirip sabiti bırakmak, iki farklı şeyi aynı ada koymak
 *    demek; geçmiş veri o an yorumlanamaz olur ama kimse fark etmez.
 */

import crypto from 'node:crypto';
import { ALGILAYICI_SURUMU } from './detect.js';

/** Künye şemasının kendi sürümü. Alan eklenip çıkarıldıkça artar. */
export const PROTOKOL_SURUMU = 1;

/**
 * Skor formülünün sürümü.
 * v1 = görünür koşu / tamamlanan toplam koşu (yüzde), Wilson %95 bandıyla.
 * ⚠️ Formül değişirse burayı artır; yoksa iki farklı hesap aynı adla saklanır.
 */
export const SKOR_YONTEMI = 'gorunurluk-orani-v1';

export { ALGILAYICI_SURUMU };

/**
 * Motor listesinden künye toplar.
 *
 * ⚠️ `surum()` OLMAYAN motor SESSİZCE ATLANMIYOR, `{ model: null }` yazılıyor.
 *    Atlamak, künyeye bakan birinin "bu motor taramaya girmemiş" sanmasına yol
 *    açardı; oysa girmiş ama kimliğini bildirmemiştir. İkisi farklı şeyler.
 */
export function motorKunyeleri(motorlar = []) {
  const cikti = {};
  for (const m of Array.isArray(motorlar) ? motorlar : []) {
    if (!m?.id) continue;
    let k = null;
    try {
      k = typeof m.surum === 'function' ? m.surum() : null;
    } catch {
      k = null;
    }
    /* ⚠️⚠️ `arama` ALANI KÜNYEDE TAŞINIYOR (09-06). Canlı aramayı açıp kapamak,
       model sürümünü değiştirmekle aynı ağırlıkta: kapalı kipte motor kendi
       hafızasından cevap veriyor ve atıf oranı yapısal olarak sıfır oluyor.
       İki kip arasındaki skorlar kıyaslanamaz ve künyede iz kalmazsa bu fark
       sessizce "skor düştü" diye okunur. Beyaz liste bilerek dar: künyeye
       yazılan her alan geçmiş kayıtlarla kıyaslanabilirliğin parçası. */
    cikti[m.id] = k && typeof k === 'object'
      ? {
        saglayici: k.saglayici ?? null,
        model: k.model ?? null,
        ...(k.bolge ? { bolge: k.bolge } : {}),
        ...(k.arama ? { arama: k.arama } : {}),
      }
      : { saglayici: m.provider ?? null, model: null };
  }
  return cikti;
}

/**
 * Ölçüm künyesini kurar.
 *
 * @param {object}   o
 * @param {object}   [o.motorKunye]   `motorKunyeleri()` çıktısı.
 * @param {object}   [o.guven]        `confidenceFromRuns()` çıktısı (`method` alanı okunur).
 * @param {number}   [o.runsPerQuery] Sorgu başına tekrar.
 * @param {object}   [o.sorguSeti]    `{ surum, adet }`.
 * @returns {object} `CitationMetric.protokol` alanına yazılacak blok.
 */
/**
 * Sorgu setinin İÇERİK PARMAK İZİ.
 *
 * ⚠️⚠️ NEDEN SÜRÜM NUMARASI YETMİYOR (2026-08-22 denetim bulgusu). Künyeye
 *    `tenant.queryVersions`in SON kaydının numarası yazılıyordu ve iki ayrı
 *    kusuru vardı:
 *      1. BİR GECİKME. `queryController.snapshot()` arşive MEVCUT seti, yani
 *         değişiklikten ÖNCEKİNİ yazıyor. Künyedeki `surum` o arşiv kaydını
 *         gösteriyor ama `adet` güncel setin uzunluğu: tek kayıt içinde iki
 *         farklı setin künyesi karışıyor ve kendi içinde çelişiyor. Ölçüldü:
 *         "sürüm 1, 2 sorgu" diyor, sürüm 1 kaydının içeriği 3 sorgu.
 *      2. HİÇ İLERLEMİYOR. Üretimdeki BASKIN yol
 *         `refreshTenantTrackedQueries` (onboarding + her tarama + boost
 *         sorgularının girip çıkması) `trackedQueries`i yeniden yazıyor ama
 *         `queryVersions`a hiç dokunmuyor. Ölçüldü: sorgu seti TAMAMEN
 *         değiştiği hâlde künyedeki sürüm sabit kaldı.
 *    Sonucu bu dosyanın varlık sebebini boşa çıkarıyordu: operatör "skor neden
 *    düştü" diye künyeye bakıyor, `surum` aynı görünüyor ve "sorgu seti
 *    değişmedi, gerçek düşüş" hükmünü veriyor. 2026-06-17 olayının aynı sınıfı.
 * ⚠️ Parmak izi, YAZANIN kim olduğundan bağımsız: gerçekten sorulan setten
 *    türetiliyor, yani `queryVersions`ın snapshot semantiğine hiç bağlı değil.
 * ⚠️ SIRALI özet: sorguların sırası ölçümü değiştirmiyor, o yüzden sıralama
 *    farkı sahte bir "set değişti" sinyali üretmemeli.
 */
export function sorguSetiParmakIzi(sorgular) {
  const liste = (Array.isArray(sorgular) ? sorgular : [])
    .map((q) => String(q ?? '').trim().toLowerCase())
    .filter(Boolean)
    .sort();
  if (!liste.length) return null;
  return crypto.createHash('sha256').update(liste.join('\u0000')).digest('hex').slice(0, 12);
}

export function olcumProtokolu({
  motorKunye = {},
  guven = null,
  runsPerQuery = null,
  sorguSeti = null,
} = {}) {
  return {
    surum: PROTOKOL_SURUMU,
    skorYontemi: SKOR_YONTEMI,
    algilayici: ALGILAYICI_SURUMU,
    /* Güven aralığı yöntemi zaten `confidence` içinde taşınıyor; künyede de
       bulunması, künyeye tek başına bakınca metodolojinin tamamının görünmesi
       içindir (rapor/denetim yüzeyi `selfMentions`ın tamamını okumuyor). */
    guvenYontemi: guven?.method ?? null,
    runsPerQuery: Number.isFinite(runsPerQuery) ? runsPerQuery : null,
    sorguSeti: sorguSeti && typeof sorguSeti === 'object'
      ? {
        /* ⚠️ `surum` KORUNUYOR ama ARTIK BELİRLEYİCİ DEĞİL: arşiv numarası,
           yukarıdaki iki kusur yüzünden setin kendisini tanımlamıyor. Geçmiş
           kayıtlarla süreklilik için duruyor. */
        surum: sorguSeti.surum ?? null,
        adet: sorguSeti.adet ?? null,
        /** Gerçekten sorulan setin içerik parmak izi (bkz. `sorguSetiParmakIzi`). */
        parmakIzi: sorguSeti.parmakIzi ?? null,
      }
      : null,
    motorlar: motorKunye && typeof motorKunye === 'object' ? motorKunye : {},
  };
}

/**
 * İki künye KIYASLANABİLİR mi?
 *
 * ⚠️⚠️ "Skor düştü" paniğinde sorulacak İLK soru bu. Bu depoda ölçülmüş bir
 *    olay var: motor seti daraldığı için düşen skor gerçek gerileme sanıldı.
 *    Model ya da algılayıcı sürümü değiştiyse iki sayı YAN YANA KONULAMAZ.
 *
 * @returns {{kiyaslanabilir:boolean, sebepler:string[]}}
 */
/**
 * İki ölçüm künyesinin ALGILAYICI sürümü aynı mı.
 *
 * ⚠️⚠️ NEDEN AYRI BİR FONKSİYON (2026-08-28). `kiyaslanabilirMi` bu farkı zaten
 *    görüyordu ama ÜRETİMDE TEK ÇAĞIRANI vardı: operatör teşhis ekranı. Müşteriye
 *    giden hiçbir önce/sonra kıyası algılayıcı sürümünü ayırmıyordu.
 *    Somut zarar: 08-28'de `ALGILAYICI_SURUMU` v1'den v2'ye çıktı (marka
 *    algılamadaki sahte pozitif düzeltildi). Bir Boost'un tabanı v1 ile yazılmış,
 *    takip taraması v2 ile koşuyor. Çok kelimeli, kısa adıyla anılan bir markada
 *    `mentioned` v1'de true v2'de false olabiliyor; `perQueryVisibility` tam o
 *    alanı okuyor, oran düşüyor, verdict 'worse' oluyor ve ürün müşteriye
 *    "görünürlük düştü, bu boost'u geri almayı değerlendir" diyor. SİTE HİÇ
 *    DEĞİŞMEMİŞKEN. Aynı sınır e-postadaki lift'i ve giriş gerektirmeyen public
 *    raporu da negatife çeviriyor.
 *    ⚠️ Bu, CONTEXT'te kayıtlı 2026-06-17 olayının (sahte %38 -> %20) birebir
 *       tekrarı, motor ekseninde değil ALGILAYICI ekseninde.
 *
 * ⚠️ NEDEN `kiyaslanabilirMi`nin tamamı KULLANILMIYOR: o fonksiyon künye
 *    taşımayan (08-21 öncesi) her kaydı da kıyaslanamaz sayıyor ve motor/sorgu
 *    setini de kolluyor. Çağıranlar o iki ekseni ZATEN ayrı ayrı ele alıyor;
 *    tamamını uygulamak aynı uyarıyı iki kez kurar ve gerekçesini bulanıklaştırır.
 *    Bu fonksiyon tek bir soruyu soruyor.
 *
 * ⚠️⚠️ KÜNYESİZ KAYIT "BİLİNMİYOR" DEĞİL, `detect-v1` SAYILIYOR. İlk yazımda
 *    fail-closed yaptım (künye yoksa kıyaslanamaz) ve süit sekiz testte kırmızı
 *    verdi; sebebi doğruydu: künyesi OLMAYAN İKİ ölçüm birbirine göre AYNI
 *    algılayıcıyla ölçülmüştür, çünkü ikisi de protokol damgasının başladığı
 *    08-21'den öncedir ve o gün yürürlükteki sürüm `detect-v1`di. Onları
 *    kıyaslanamaz saymak, gerçek bir kıyası sebepsiz kapatmak olurdu.
 *    Varsayım BİLİNÇLİ ve dar: eksik künye "v1" demek, "bilinmiyor" demek değil.
 *    Zararlı olan durum tam olarak KARIŞIK çift (künyesiz taban + v2 takip) ve
 *    bu kural onu doğru biçimde YAKALIYOR.
 *    ⚠️ Yeni bir sürüme geçilirse (v3) bu varsayım aynen çalışır; değiştirmen
 *       gereken tek şey yok, çünkü karşılaştırma ada göre.
 *
 * @returns {{ayni: boolean, sebep: string|null}}
 */
export function algilayiciAyni(a, b) {
  /* Künyesiz kayıt = protokol damgası öncesi = `detect-v1` (gerekçe yukarıda). */
  const KUNYESIZ = 'detect-v1';
  const aAd = a?.algilayici || KUNYESIZ;
  const bAd = b?.algilayici || KUNYESIZ;
  if (aAd !== bAd) {
    return { ayni: false, sebep: `algılayıcı değişti (${aAd} -> ${bAd})` };
  }
  return { ayni: true, sebep: null };
}

export function kiyaslanabilirMi(a, b) {
  const sebepler = [];
  if (!a || !b) return { kiyaslanabilir: false, sebepler: ['künyelerden biri yok'] };
  /* ⚠️⚠️ KÜNYE OLMAYAN GİRDİ "EŞİT" SAYILMIYOR (2026-08-22 denetim bulgusu).
     Boş iki nesne (`{}`) verildiğinde fonksiyon `kiyaslanabilir: true` diyordu:
     hiçbir alan farklı olmadığı için hiçbir sebep birikmiyordu. 08-21 öncesi
     kayıtlarda künye HİÇ YOK (`protokolSurumu: 0`), yani bu yol gerçek. */
  if (!a.skorYontemi || !b.skorYontemi) {
    return { kiyaslanabilir: false, sebepler: ['künye taşımayan ölçüm (protokol öncesi kayıt)'] };
  }
  if (a.skorYontemi !== b.skorYontemi) sebepler.push(`skor yöntemi değişti (${a.skorYontemi} → ${b.skorYontemi})`);
  if (a.surum !== b.surum) sebepler.push(`künye şeması değişti (${a.surum} → ${b.surum})`);
  if ((a.guvenYontemi ?? null) !== (b.guvenYontemi ?? null)) {
    sebepler.push(`güven yöntemi değişti (${a.guvenYontemi} → ${b.guvenYontemi})`);
  }
  if (a.algilayici !== b.algilayici) sebepler.push(`algılayıcı değişti (${a.algilayici} → ${b.algilayici})`);
  if (a.runsPerQuery !== b.runsPerQuery) sebepler.push(`tekrar sayısı değişti (${a.runsPerQuery} → ${b.runsPerQuery})`);

  /* ⚠️⚠️ SORGU SETİ DEĞİŞİMİ (2026-08-22). Künyeye özellikle yazılan alan
     karşılaştırmada HİÇ okunmuyordu: sorgu seti tamamen değişmiş iki ölçüm
     "kıyaslanabilir" çıkıyordu. Farklı sorular sorup aynı skoru karşılaştırmak,
     bu modülün engellemek için var olduğu şeyin ta kendisi. */
  const aSet = a.sorguSeti || {};
  const bSet = b.sorguSeti || {};
  if (aSet.parmakIzi && bSet.parmakIzi && aSet.parmakIzi !== bSet.parmakIzi) {
    sebepler.push(`sorgu seti değişti (${aSet.parmakIzi} → ${bSet.parmakIzi})`);
  } else if ((aSet.adet ?? null) !== (bSet.adet ?? null)) {
    /* Parmak izi yoksa (eski kayıt) elde kalan tek sinyal sorgu sayısı. */
    sebepler.push(`sorgu sayısı değişti (${aSet.adet} → ${bSet.adet})`);
  }

  const aMotor = a.motorlar || {};
  const bMotor = b.motorlar || {};
  /* ⚠️⚠️ MOTOR SETİNİN KENDİSİ (2026-08-22). Eski yorum "motor seti değişimini
     `compareCommonEngines` ele alıyor" diyordu ve bu fonksiyon o değişimi hiç
     raporlamıyordu; ölçüldü: openai düşmüş iki künye
     `{kiyaslanabilir:true, sebepler:[]}` veriyordu. Bu, dosyanın başında
     "bu depo o tuzağı bir kez yaşadı" diye anlatılan 2026-06-17 olayının
     BİREBİR kendisi. Ayrı bir fonksiyona güvenmek, bu fonksiyonun adının ve
     dokümantasyonunun vaat ettiği şeyi vermemek demekti. */
  const aIdler = Object.keys(aMotor).sort();
  const bIdler = Object.keys(bMotor).sort();
  const dusen = aIdler.filter((id) => !bIdler.includes(id));
  const eklenen = bIdler.filter((id) => !aIdler.includes(id));
  if (dusen.length) sebepler.push(`motor seti daraldı (düşen: ${dusen.join(', ')})`);
  if (eklenen.length) sebepler.push(`motor seti genişledi (eklenen: ${eklenen.join(', ')})`);
  /* ⚠️ ORTAK motorlarda model değişimi bakılıyor. Motor setinin kendisi
     değiştiyse onu `compareCommonEngines` zaten ele alıyor; burada aynı
     motorun ALTINDAKİ modelin değişmesi kolluyor, çünkü o değişim motor
     listesine hiç yansımıyor ve tamamen görünmez. */
  for (const id of Object.keys(aMotor)) {
    if (!bMotor[id]) continue;
    if ((aMotor[id].model ?? null) !== (bMotor[id].model ?? null)) {
      sebepler.push(`${id} modeli değişti (${aMotor[id].model} → ${bMotor[id].model})`);
    }
  }
  return { kiyaslanabilir: sebepler.length === 0, sebepler };
}

export default {
  PROTOKOL_SURUMU,
  SKOR_YONTEMI,
  ALGILAYICI_SURUMU,
  motorKunyeleri,
  olcumProtokolu,
  kiyaslanabilirMi,
};
