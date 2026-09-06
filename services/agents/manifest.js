/**
 * AJAN MANİFESTİ: bir ajanın ne yapabileceğinin sürümlü, denetlenebilir tanımı.
 *
 * ⚠️⚠️ MANİFESTLER KODDA, VERİTABANINDA DEĞİL. Bilinçli ve güvenlik gerekçeli:
 *    araç izin listesi ve bütçe tavanı bir GÜVENLİK SINIRI. Veritabanından
 *    düzenlenebilir olsaydı, bir ajanın neyi çağırabileceğini ve ne kadar
 *    harcayabileceğini değiştirmek kod incelemesinden GEÇMEDEN mümkün olurdu.
 *    Bu depo aynı kararı zaten iki yerde vermiş: `config/plans.js` (kota) ve
 *    `services/connectors/registry.js` (hangi platforma yazabiliriz).
 *    ⚠️ Sonuç: yeni bir ajan eklemek DEPLOY gerektirir. Bu bir maliyet değil,
 *       istenen davranış.
 *
 * ⚠️⚠️ İKİNCİ DURUM SÖZLÜĞÜ KURULMADI. Koşum durumu `AnalysisState`
 *    (PENDING/RUNNING/COMPLETED/FAILED/DEGRADED) ile ifade ediliyor; o enum
 *    zaten tam bu anlamları taşıyor ve `DEGRADED`i "kısmen çalıştı, sonuç
 *    EKSİK" diye tanımlıyor. Ajanlara özel yeni bir enum, aynı kavramın iki
 *    adı olurdu.
 *
 * ⚠️⚠️ BÜTÇE BUGÜN SONRADAN-KONTROL, ÖNCEDEN-KAPI DEĞİL. Dürüstçe yazılıyor:
 *    bir LLM çağrısının maliyeti ancak çağrı DÖNDÜKTEN sonra biliniyor
 *    (jetonlar yanıtta geliyor). `enFazlaMaliyetMikroUsd` bu yüzden koşum
 *    BİTİNCE ve çok adımlı ajanlarda ADIMLAR ARASINDA denetleniyor; tek bir
 *    çağrının kendi başına tavanı aşmasını engellemiyor.
 *    ⚠️ Bunu "bütçe koruması var" diye yazmak, bu depoda üç kez yakalanan
 *       abartılı iddia sınıfına girerdi. Gerçek koruma şu: kaçak bir DÖNGÜ
 *       (retry fırtınası, adım tekrarı) ilk aşımda kesilir.
 */

import { AppError } from '../../middleware/errorHandler.js';
import { semayiDogrula } from './sema.js';

/** Bir ajanın beyan edebileceği araçlar. Beyan edilmeyen araç kullanılamaz. */
export const ARACLAR = Object.freeze([
  'llm.uret', // services/llm/generate.js
  'site.oku', // çekilen sayfa metni (güvenilmeyen içerik)
  'tenant.oku',
  'tenant.yaz',
  'kuyruk.ekle',
]);

/**
 * Bir ajanın çalıştırılabileceği yollar.
 *
 * ⚠️ BEYAN EDİLMEYEN TETİKLEYİCİ KULLANILAMAZ. "Günlük koşabilir mi" sorusunun
 *    cevabı zamanlayıcının içinde gömülü kalırsa, bir ajanın hangi yollardan
 *    çalışabildiği yalnız kod okunarak öğrenilir ve denetlenemez.
 */
export const TETIKLEYICILER = Object.freeze([
  'manuel', 'gunluk', 'haftalik', 'olay', 'onaySonrasi', 'zamanli',
]);

/**
 * Ajanın erişebileceği tenant veri sınıfları.
 *
 * ⚠️ Araç listesinden AYRI: `tenant.oku` "okuyabilir" der, bu liste "NEYİ
 *    okuyabilir" der. İkisini tek listede toplamak, bir gün strateji hafızasına
 *    erişen bir ajanın onu okuyabildiğinin manifestte görünmemesi demekti.
 */
export const VERI_KAPSAMLARI = Object.freeze([
  'marka', 'sss', 'icerik', 'strateji', 'olcum', 'sorgu',
]);

/** Sağlayıcı politikası: hangi motorlar, hangi sırayla. */
export const SAGLAYICILAR = Object.freeze(['gemini', 'openai', 'claude', 'perplexity']);

const ZORUNLU_ALANLAR = [
  'ad', 'surum', 'amac', 'izinliAraclar', 'enFazlaCagri',
  'enFazlaMaliyetMikroUsd', 'zamanAsimiMs', 'onayGerekir', 'disIslem',
  'girdiSemasi', 'ciktiSemasi', 'tetikleyiciler', 'veriKapsami',
  'saglayiciPolitikasi', 'yenidenDeneme', 'tekillestirmeAlanlari',
];

/**
 * ⚠️⚠️ HER AJAN GİRDİSİNDE OLAN İKİ ALAN. `ajaniKosur` ajanın girdisini
 *    `{ tenantId, workspaceId, ...girdi }` diye kuruyor ve `sema.js` beyaz
 *    liste (şemada olmayan alan REDDEDİLİYOR). Yani bu iki alanı beyan
 *    etmeyen bir manifest, ilk koşumda "bilinmeyen alan" ile düşer.
 *    ⚠️ Gerekçe `services/agents/kosum.js` içinde uzun uzun yazılı:
 *       `workspaceId` mantıken koşum bağlamı ama iş fonksiyonuna TEK nesne
 *       geçen bir sınır var (`agentRunProcessor`), bağlama koyulan alan orada
 *       düşüyor ve kademeli açılış bu yüzden üretimde hiç açılmıyordu.
 */
const ORTAK_GIRDI = Object.freeze({
  tenantId: Object.freeze({ tur: 'metin', zorunlu: true, enAz: 1, enFazla: 64 }),
  /* ⚠️ ZORUNLU DEĞİL: nöbet ve elle tetikleme workspaceId'siz de koşabiliyor
     (eski kiracılarda kolon null olabilir). Zorunlu yapmak, bugün çalışan
     akışları koşum başlamadan reddetmek olurdu. */
  workspaceId: Object.freeze({ tur: 'metin', zorunlu: false, enFazla: 64 }),
});

/**
 * Kayıtlı ajanlar.
 *
 * ⚠️ `onayGerekir` ve `disIslem` BİRLİKTE okunur: dış dünyaya çıkan
 *    (müşterinin sitesine yazan, sosyal gönderi atan, PR açan) bir ajan
 *    `disIslem: true` taşır ve `onayGerekir: false` OLAMAZ. Şekil denetimi
 *    bunu açılışta reddediyor.
 */
export const AJANLAR = Object.freeze({
  'sss-tazeleme': Object.freeze({
    ad: 'sss-tazeleme',
    surum: 1,
    amac: 'Site içeriği değiştiğinde işletmenin sık sorulan soru setini tazeler.',
    izinliAraclar: Object.freeze(['llm.uret', 'site.oku', 'tenant.oku', 'tenant.yaz']),
    /* Ölçüldü, tahmin değil: `refreshTenantFaqs` bir `generate()` çağrısı
       yapıyor. Tavan 2, çünkü Gemini düşerse OpenAI'a fallback ediliyor ve
       o İKİNCİ bir sağlayıcı çağrısı demek (ikisi de ayrı satır yazıyor). */
    enFazlaCagri: 2,
    /* ~0,005 USD. Ölçülen gerçek çağrı 59 jeton mertebesinde; tavan iki
       büyüklük üstünde, yani normal kullanımı KESMİYOR, kaçak döngüyü kesiyor.
       ⚠️ Fiyat tablosu tanımlı değilse maliyet `null` gelir ve tavan
          DENETLENEMEZ; koşum o zaman `butceOlculemedi` ile işaretleniyor,
          sessizce "geçti" sayılmıyor. */
    enFazlaMaliyetMikroUsd: 5000,
    zamanAsimiMs: 120_000,
    // Kendi veritabanımıza yazıyor, müşterinin sitesine DEĞİL.
    onayGerekir: false,
    disIslem: false,
    promptlar: Object.freeze(['sss-uretimi']),
    /* Ölçüldü: `refreshTenantFaqs(tenantId)` tek argüman alıyor.
       ⚠️⚠️ `siteMetniUzunlugu` BEYAN EDİLMEK ZORUNDAYDI ve değildi (09-06'da
          ölçüldü). Gerçek çağıran `services/scheduler/agentHeartbeat.js` bu
          alanı gönderiyor; beyaz liste onu reddedince koşum daha başlamadan
          "bilinmeyen alan: siteMetniUzunlugu" ile FIRLIYORDU. Fırlatma
          `monitorTenantContent` içinde yakalanıp uyarıya çevriliyordu, yani
          site her değiştiğinde SSS tazeleme (ve aynı `Promise.all`daki sameAs
          tazelemesi) sessizce hiç koşmuyordu. Nöbetçi artık gerçek çağıranın
          gönderdiği alanları şemaya karşı doğruluyor. */
    girdiSemasi: Object.freeze({
      ...ORTAK_GIRDI,
      siteMetniUzunlugu: Object.freeze({ tur: 'tamsayi', zorunlu: false, enAz: 0 }),
    }),
    /* ⚠️ ÇIKTI ŞEMASI DA GERÇEK: koşum sonrası doğrulanıyor ve tutmayan çıktı
       koşumu DEGRADED yapıyor. `refreshTenantFaqs` sonucunda kaç SSS yazıldığı
       dönüyor; sayı gelmezse "tazeledik" diyemeyiz. */
    ciktiSemasi: Object.freeze({
      sssSayisi: Object.freeze({ tur: 'tamsayi', zorunlu: false, enAz: 0 }),
      degisti: Object.freeze({ tur: 'mantik', zorunlu: false }),
    }),
    tetikleyiciler: Object.freeze(['manuel', 'olay']),
    veriKapsami: Object.freeze(['marka', 'sss']),
    /* Gemini birincil, OpenAI yedek. ⚠️ Yedek AYRI bir çağrı ve AYRI para;
       `enFazlaCagri: 2` tam bu yüzden. */
    saglayiciPolitikasi: Object.freeze({ birincil: 'gemini', yedek: Object.freeze(['openai']) }),
    /* ⚠️ Sağlayıcı retry'ı `services/withRetry.js`de ve ajan seviyesinde
       TEKRAR denenmiyor: iki katman üst üste binerse 2x2 çağrı olur ve fatura
       sessizce dörde katlanır. */
    yenidenDeneme: Object.freeze({ enFazla: 0, gerekce: 'sağlayıcı katmanı zaten backoff ile deniyor' }),
    /* ⚠️ BOŞ ve bu doğru: SSS tazelemesi tenant başına bir iş, aynı gün ikinci
       kez tetiklemek aynı işi ikinci kez faturalar. `siteMetniUzunlugu` her
       taramada değiştiği için anahtara GİRMEMELİ (girseydi gün bazlı
       tekilleştirme hiç tutmazdı). */
    tekillestirmeAlanlari: Object.freeze([]),
  }),

  /**
   * İçerik münazarası: deterministik doğrulayıcı + kırmızı takım + sentetik kitle.
   *
   * ⚠️⚠️ AJAN KOŞUMU OLARAK TANIMLI, çünkü bütçe tavanı, durdurma anahtarı,
   *    maliyet kaydı ve zaman aşımı oradan bedava geliyor. Ayrı bir
   *    ajanlar-arası kuyruk açmak, aynı işi yapan ikinci bir sistem olurdu.
   */
  'icerik-munazarasi': Object.freeze({
    ad: 'icerik-munazarasi',
    surum: 1,
    amac: 'Bir içerik taslağını deterministik doğrulayıcı ve iki eleştirmenle inceler.',
    izinliAraclar: Object.freeze(['llm.uret', 'tenant.oku', 'tenant.yaz']),
    /* Ölçüldü: kırmızı takım 1 + sentetik kitle 5 persona = 6; sağlayıcı
       yedeğe düşerse ikiye katlanabilir. */
    enFazlaCagri: 12,
    /* ⚠️ Kırmızı takımdan pahalı: altı ayrı çağrı. Tavan kaçak döngüyü kesmek
       için, tipik maliyeti temsil etmiyor. */
    enFazlaMaliyetMikroUsd: 60000,
    zamanAsimiMs: 180_000,
    /* Kendi veritabanımıza rapor yazıyor, müşterinin sitesine DEĞİL. */
    onayGerekir: false,
    disIslem: false,
    promptlar: Object.freeze(['kirmizi-takim', 'sentetik-kitle']),
    girdiSemasi: Object.freeze({
      ...ORTAK_GIRDI,
      revisionId: Object.freeze({ tur: 'metin', zorunlu: true, enAz: 1, enFazla: 64 }),
    }),
    ciktiSemasi: Object.freeze({
      calisti: Object.freeze({ tur: 'mantik', zorunlu: true }),
      sebep: Object.freeze({ tur: 'metin', zorunlu: false, enFazla: 64 }),
      sonuc: Object.freeze({
        tur: 'metin', zorunlu: false,
        secenekler: Object.freeze(['DETERMINISTIK_RET', 'TEMIZ', 'COZULMEDI', 'OLCULEMEDI']),
      }),
      supheSayisi: Object.freeze({ tur: 'tamsayi', zorunlu: false, enAz: 0 }),
      /* ⚠️ KAÇ ELEŞTİRMEN ÖLÇÜLEMEDİ, koşum kaydında da görünsün: "inceleme
         koştu" ile "inceleme TAM koştu" ayrı şeyler ve ikincisi kaydın
         okunduğu her yerde (panel, denetim izi) ayırt edilebilmeli. */
      olculemeyenElestirmen: Object.freeze({ tur: 'tamsayi', zorunlu: false, enAz: 0 }),
    }),
    tetikleyiciler: Object.freeze(['manuel', 'olay']),
    veriKapsami: Object.freeze(['icerik', 'marka']),
    saglayiciPolitikasi: Object.freeze({ birincil: 'gemini', yedek: Object.freeze(['openai']) }),
    yenidenDeneme: Object.freeze({ enFazla: 0, gerekce: 'sağlayıcı katmanı zaten backoff ile deniyor; ikinci katman faturayı katlar' }),
    /* ⚠️⚠️ REVİZYON ANAHTARA GİRİYOR (09-06 düzeltmesi, ölçüldü). Eskiden
       onaysız işlerin anahtarı `ajan+tenant+gün`dü: kullanıcı A revizyonu için
       inceleme başlatıp hemen ardından B revizyonu için başlatınca ikinci
       istek MEVCUT işi geri alıyordu, B'ye hiç `munazaraRaporu` yazılmıyordu
       ve `approveRevision` raporu `null` gördüğü için beyan kapısı da
       açılmıyordu; yani B BEYANSIZ onaylanabiliyordu. */
    tekillestirmeAlanlari: Object.freeze(['revisionId']),
  }),

  /* ⚠️⚠️ BU AJANIN ÜRETİMDE ÇAĞIRANI HENÜZ YOK ve bu bilerek. Manifest, onay
     kapısının GERÇEK bir dış-işlem ajanıyla sınanabilmesi için tanımlı;
     çağıran, otomatik yayının hangi kanalda kabul edilebilir olduğuna dair
     ürün kararı verildikten sonra bağlanacak (bugün `autoPublishApprovedDrafts`
     nöbette onaylı taslakları KENDİLİĞİNDEN yayınlıyor ve bu davranışı
     kullanıcı kararı olmadan değiştirmiyoruz).
     ⚠️ "Kullanılmıyor diye silme": kapının dış-işlem yolunu sınayan testler
        buna dayanıyor ve `sss-tazeleme` onay gerektirmediği için o yolu
        sınayamıyor. */
  'icerik-yayini': Object.freeze({
    ad: 'icerik-yayini',
    surum: 1,
    amac: 'Onaylanmış içerik taslağını müşterinin sitesine yayınlar.',
    izinliAraclar: Object.freeze(['tenant.oku', 'kuyruk.ekle']),
    enFazlaCagri: 1,
    enFazlaMaliyetMikroUsd: 1000,
    zamanAsimiMs: 180_000,
    /* Müşterinin SİTESİNE yazıyor: görev tanımının değişmez maddesi gereği
       insan yetkisi zorunlu. Şekil denetimi zaten `disIslem: true` iken
       `onayGerekir: false` yazmayı reddediyor. */
    onayGerekir: true,
    disIslem: true,
    promptlar: Object.freeze([]),
    girdiSemasi: Object.freeze({
      ...ORTAK_GIRDI,
      revisionId: Object.freeze({ tur: 'metin', zorunlu: true, enAz: 1, enFazla: 64 }),
    }),
    ciktiSemasi: Object.freeze({
      deploymentId: Object.freeze({ tur: 'metin', zorunlu: false, enFazla: 64 }),
      durum: Object.freeze({ tur: 'metin', zorunlu: false, secenekler: Object.freeze(['PENDING', 'DELIVERED', 'FAILED']) }),
    }),
    /* ⚠️ `manuel` YOK: dış dünyaya yazan bir ajan yalnız ONAY SONRASI koşar.
       Manuel tetiklemeye izin vermek, onay kapısının yanından geçen bir yol
       açmak olurdu. */
    tetikleyiciler: Object.freeze(['onaySonrasi']),
    veriKapsami: Object.freeze(['icerik']),
    /* LLM çağırmıyor; yayın işi. */
    saglayiciPolitikasi: Object.freeze({ birincil: null, yedek: Object.freeze([]) }),
    yenidenDeneme: Object.freeze({ enFazla: 0, gerekce: 'yayın idempotent değil; tekrar denemek çift yayın riski' }),
    /* ⚠️ Onaylı işlerde anahtar zaten `onayId` (tek kullanımlık onay = tek iş);
       yine de beyan ediliyor, çünkü onay kapısı bir gün kalkarsa iki farklı
       revizyonun yayını aynı güne düşüp birbirini yutardı. */
    tekillestirmeAlanlari: Object.freeze(['revisionId']),
  }),
});

/** Manifestin şeklini doğrular. Bozuk manifest süreç açılışında patlar. */
export function manifestDogrula(m) {
  for (const alan of ZORUNLU_ALANLAR) {
    if (m?.[alan] === undefined) throw new Error(`Ajan manifesti eksik alan: ${alan} (${m?.ad})`);
  }
  if (!Number.isInteger(m.surum) || m.surum < 1) throw new Error(`${m.ad}: surum pozitif tam sayı olmalı`);
  if (!Array.isArray(m.izinliAraclar) || !m.izinliAraclar.length) {
    throw new Error(`${m.ad}: izinliAraclar boş olamaz (araçsız ajan hiçbir şey yapamaz)`);
  }
  for (const arac of m.izinliAraclar) {
    if (!ARACLAR.includes(arac)) throw new Error(`${m.ad}: bilinmeyen araç "${arac}"`);
  }
  for (const [alan, enAz] of [['enFazlaCagri', 1], ['enFazlaMaliyetMikroUsd', 1], ['zamanAsimiMs', 1000]]) {
    if (!Number.isInteger(m[alan]) || m[alan] < enAz) throw new Error(`${m.ad}: ${alan} en az ${enAz} olmalı`);
  }
  /* ⚠️⚠️ DIŞ İŞLEM ONAYSIZ OLAMAZ. Görev tanımının değişmez maddesi: "Gerçek
     yayın, sosyal gönderi, PR açma, ödeme, veri silme ve deploy açık insan
     yetkisi gerektirir." Bunu manifest şeklinde zorlamak, unutulmasını
     imkânsız kılıyor. */
  if (m.disIslem === true && m.onayGerekir !== true) {
    throw new Error(`${m.ad}: dış dünyaya çıkan ajan onaysız olamaz (disIslem: true -> onayGerekir: true)`);
  }

  /* ⚠️ ŞEMALAR AÇILIŞTA DOĞRULANIYOR: tanınmayan bir kural ("pattern" gibi)
     yazan kişi doğrulama olduğunu sanır, oysa sessizce hiçbir şey olmaz. */
  semayiDogrula(m.girdiSemasi, `${m.ad}.girdiSemasi`);
  semayiDogrula(m.ciktiSemasi, `${m.ad}.ciktiSemasi`);

  /* ⚠️⚠️ ORTAK ALANLAR BEYAN EDİLMİŞ Mİ. `ajaniKosur` girdiyi
     `{ tenantId, workspaceId, ...girdi }` diye kuruyor ve şema beyaz liste.
     Beyan etmeyen manifest, ilk koşumda "bilinmeyen alan" ile düşer; bunu
     açılışta söylemek, üretimde bir kez daha keşfetmekten iyi. */
  for (const alan of Object.keys(ORTAK_GIRDI)) {
    if (!m.girdiSemasi?.[alan]) {
      throw new Error(`${m.ad}: girdiSemasi "${alan}" alanını beyan etmeli (koşum onu her girdiye ekliyor)`);
    }
  }

  /* ⚠️⚠️ TEKİLLEŞTİRME ALANI GİRDİ ŞEMASINDA OLMAK ZORUNDA. Yazım hatası
     (`revizyonId`) sessizce geçseydi kuyruk anahtarı ayırt edici parçasını
     kaybeder, iki farklı iş birbirini yutardı ve bunu ancak ikinci iş hiç
     koşmadığında fark ederdik (tam olarak 09-06'da ölçülen arıza). */
  if (!Array.isArray(m.tekillestirmeAlanlari)) {
    throw new Error(`${m.ad}: tekillestirmeAlanlari dizi olmalı (ayırt edici alan yoksa boş dizi)`);
  }
  for (const alan of m.tekillestirmeAlanlari) {
    if (!m.girdiSemasi?.[alan]) {
      throw new Error(`${m.ad}: tekillestirmeAlanlari "${alan}" girdi şemasında yok`);
    }
  }

  if (!Array.isArray(m.tetikleyiciler) || !m.tetikleyiciler.length) {
    throw new Error(`${m.ad}: tetikleyiciler boş olamaz (hiç çalıştırılamayan ajan)`);
  }
  for (const tg of m.tetikleyiciler) {
    if (!TETIKLEYICILER.includes(tg)) throw new Error(`${m.ad}: bilinmeyen tetikleyici "${tg}"`);
  }
  /* ⚠️⚠️ DIŞ İŞLEM AJANI OTOMATİK TETİKLENEMEZ. `gunluk`/`haftalik`/`olay`
     tetikleyicileri insanı devre dışı bırakır; onay kapısı varken bile
     zamanlayıcının onayı "beklemesi" gereken bir yol açmak, kapının yanından
     geçen ikinci bir yol demektir. Yalnız `onaySonrasi` ve `zamanli` kalır
     (ikisi de bir insan kararının ARDINDAN gelir). */
  if (m.disIslem === true) {
    const otomatik = m.tetikleyiciler.filter((tg) => ['gunluk', 'haftalik', 'olay', 'manuel'].includes(tg));
    if (otomatik.length) {
      throw new Error(`${m.ad}: dış işlem ajanı otomatik tetiklenemez (${otomatik.join(', ')})`);
    }
  }

  if (!Array.isArray(m.veriKapsami)) throw new Error(`${m.ad}: veriKapsami dizi olmalı`);
  for (const vk of m.veriKapsami) {
    if (!VERI_KAPSAMLARI.includes(vk)) throw new Error(`${m.ad}: bilinmeyen veri kapsamı "${vk}"`);
  }

  const sp = m.saglayiciPolitikasi;
  if (!sp || typeof sp !== 'object') throw new Error(`${m.ad}: saglayiciPolitikasi nesne olmalı`);
  for (const s of [sp.birincil, ...(Array.isArray(sp.yedek) ? sp.yedek : [])]) {
    if (s !== null && s !== undefined && !SAGLAYICILAR.includes(s)) {
      throw new Error(`${m.ad}: bilinmeyen sağlayıcı "${s}"`);
    }
  }
  /* ⚠️ LLM ARACI OLMAYAN AJANIN SAĞLAYICISI DA OLAMAZ ve tersi: beyan ile
     gerçek ayrışırsa manifest okunarak alınan maliyet kararı yanlış olur. */
  const llmKullaniyor = m.izinliAraclar.includes('llm.uret');
  if (llmKullaniyor && !sp.birincil) throw new Error(`${m.ad}: llm.uret var ama birincil sağlayıcı yok`);
  if (!llmKullaniyor && sp.birincil) throw new Error(`${m.ad}: sağlayıcı beyan edilmiş ama llm.uret aracı yok`);

  const yd = m.yenidenDeneme;
  if (!yd || !Number.isInteger(yd.enFazla) || yd.enFazla < 0 || yd.enFazla > 3) {
    throw new Error(`${m.ad}: yenidenDeneme.enFazla 0-3 arası tam sayı olmalı`);
  }
  /* ⚠️ GEREKÇE ZORUNLU: "neden 0" ya da "neden 2" sorusunun cevabı manifestte
     durmazsa, bir sonraki kişi sayıyı sebepsiz büyütür ve fatura katlanır. */
  if (yd.enFazla >= 0 && (typeof yd.gerekce !== 'string' || !yd.gerekce.trim())) {
    throw new Error(`${m.ad}: yenidenDeneme.gerekce yazılmalı`);
  }

  return m;
}

// Açılışta doğrula: bozuk bir manifest ilk isteği beklemeden görünsün.
for (const m of Object.values(AJANLAR)) manifestDogrula(m);

/** Manifesti getirir; bilinmeyen ad sessizce geçmez. */
export function manifestAl(ad) {
  const m = AJANLAR[ad];
  if (!m) throw new AppError(`Bilinmeyen ajan: ${ad}`, 400, { code: 'AGENT_UNKNOWN' });
  return m;
}

/** Ajan bu aracı beyan etmiş mi. */
export function aracIzinli(ad, arac) {
  return manifestAl(ad).izinliAraclar.includes(arac);
}

/**
 * Kuyruk tekilleştirme anahtarının ayırt edici parçası.
 *
 * ⚠️⚠️ FIRLATMIYOR, bilerek. Tek çağıranı `enqueueAgentRun` ve oranın işi
 *    tekilleştirme, manifest denetimi değil: bilinmeyen bir ad (DLQ replay'de
 *    adı değişmiş eski bir iş) burada patlarsa kurtarma akışı çöker. Manifest
 *    kapısı zaten işlemcide (`isAl`) ve koşumda (`manifestAl`) açık ve
 *    gürültülü.
 * ⚠️ Alan boş/eksikse anahtar SESSİZCE genişlemiyor: değeri olmayan alan
 *    `yok` diye yazılıyor, yani "revisionId gelmedi" ile "revizyon r1" aynı
 *    kovaya düşmüyor.
 *
 * @returns {string} `''` ya da `-<deger>-<deger>`
 */
export function tekillestirmeParcasi(ajanAdi, girdi = null) {
  const m = AJANLAR[ajanAdi];
  const alanlar = Array.isArray(m?.tekillestirmeAlanlari) ? m.tekillestirmeAlanlari : [];
  if (!alanlar.length) return '';
  const kaynak = girdi && typeof girdi === 'object' ? girdi : {};
  return alanlar
    .map((alan) => {
      const deger = kaynak[alan];
      return `-${typeof deger === 'string' || typeof deger === 'number' ? String(deger).slice(0, 64) : 'yok'}`;
    })
    .join('');
}

export default { AJANLAR, ARACLAR, manifestAl, manifestDogrula, aracIzinli, tekillestirmeParcasi };
