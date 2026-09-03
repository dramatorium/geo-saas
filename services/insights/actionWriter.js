/**
 * Öncelikli Aksiyonlar — LLM ile DİNAMİK yazım, KAPALI DÜNYA doğrulamasıyla.
 *
 * NE DEĞİŞTİ. Aksiyonlar 17 Ağustos'a kadar tamamen kurallıydı: `coaching.js`
 * içinde 11 sabit `addAction(...)` çağrısı, her biri bir `if`'in içinde, önceliği
 * çağrı yerinde düz metin olarak yazılı. Doğru ve denetlenebilirdi ama sonluydu:
 * asbest sökümü yapan firmayla diş kliniğine aynı cümle gidiyordu.
 *
 * NE YAPIYOR. Artık HANGİ aksiyonun çıkacağına, hangi SIRAYLA çıkacağına ve
 * metnin nasıl kurulacağına model karar veriyor. Sektöre, ölçüme ve pakete göre
 * her kiracıda farklı bir liste çıkıyor.
 *
 * ⚠️⚠️ AMA KAPALI DÜNYADA. Bu dosyanın asıl işi üretim değil, ÜRETİLENİ REDDETME.
 *    Ürünün duruşu "ölçmediğini gösterme"; serbest bir model bunu tek cümlede
 *    yıkabilir ("rakipleriniz %40 önde" gibi ölçülmemiş bir sayı uydurarak).
 *    Bu yüzden üç kapı var ve üçü de DETERMİNİSTİK, yani doğrulama için modele
 *    hiç sorulmuyor (aynı desen: `services/brand/validator.js`):
 *
 *      1) KOD KÜMESİ. Model yalnız `coaching.js`in o kiracı için GERÇEKTEN
 *         tetiklediği aksiyon kodlarından seçebiliyor. Yeni bir iş TÜRÜ
 *         uyduramıyor, tetiklenmemiş bir aksiyonu geri getiremiyor.
 *      2) SAYI KAPISI. Metinde geçen her sayı, olgu paketinde geçen sayılar
 *         kümesinde olmak zorunda. "%38 görünürlük" ancak gerçekten 38 ölçüldüyse
 *         yazılabiliyor.
 *      3) SORGU KAPISI. `targetQueries` yalnız gerçekten ölçülmüş sorgulardan
 *         seçilebiliyor.
 *
 *    İhlalde TEK BİR aksiyon değil TÜM yanıt reddediliyor ve kurallı sürüme
 *    dönülüyor. Kısmi kabul, modele "birini geçirirsen kâr" öğretirdi.
 *
 * ⚠️ BAŞARISIZLIK = SESSİZ GERİ DÜŞÜŞ, HATA DEĞİL. LLM yoksa, yavaşsa, bozuk
 *    JSON dönerse ya da kapılardan birine takılırsa `null` dönüyor ve çağıran
 *    kurallı aksiyonları kullanıyor. Panelin en görünür kartı bir sağlayıcı
 *    kesintisinde boş kalmamalı.
 *
 * ⚠️ MALİYET ÇAĞIRANDA SINIRLANIYOR. Bu modül her çağrıldığında bir LLM isteği
 *    yapar; `getInsights` her panel açılışında koşuyor. Önbellek anahtarı OLGU
 *    ÖZETİNDEN türüyor (`olguOzeti`), prompt metninden değil: ölçüm değişmedikçe
 *    aynı anahtar, yani kiracı başına tarama başına bir çağrı.
 */

import { createHash } from 'node:crypto';

import { generate } from '../llm/generate.js';
import { promptKunyesi } from '../llm/promptKaydi.js';
import logger from '../logger.js';

/** Model yanıtının üst sınırları (uzun metin panelde kartı taşırıyor). */
const SINIR = Object.freeze({
  baslik: 90,
  neden: 240,
  nasil: 620,
  aksiyon: 6,
  hedefSorgu: 5,
});

const ONCELIKLER = Object.freeze(['high', 'medium', 'low']);
const EFORLAR = Object.freeze(['low', 'medium', 'high']);

/**
 * ARKA PLAN EMNİYETİ, panel tavanı DEĞİL.
 *
 * ⚠️⚠️ Kullanıcının beklediği süreyi bu sabit belirlemiyor. Panel tarafındaki
 *    gerçek tavan `controllers/insightsController.js` → `resolveDinamikAksiyonlar`
 *    içinde 2,5 sn ve orada yarış zaman aşımına düşünce KURALLI liste dönüyor.
 *    Buradaki süre, o yarıştan sonra ARKA PLANDA devam eden üretimin sonsuza
 *    kadar asılı kalmasını engelliyor: sağlayıcı hiç cevap vermezse promise
 *    sızar ve önbellek satırı hiç dolmazdı.
 */
const ARKA_PLAN_EMNIYETI_MS = 20000;

/**
 * Metindeki SAYILARI çıkarır.
 *
 * ⚠️ Yüzde işareti, binlik ayracı ve ondalık virgül temizleniyor: "%38",
 *    "1.250" ve "38,5" aynı kapıdan geçsin diye. Karşılaştırma DİZE üzerinden,
 *    çünkü olgu paketindeki sayılar da aynı normalleştirmeden geçiyor.
 */
export function sayilariCikar(metin) {
  const out = new Set();
  for (const m of String(metin == null ? '' : metin).matchAll(/\d[\d.,]*/g)) {
    const ham = m[0].replace(/[.,]+$/, '');
    if (!ham) continue;
    out.add(ham);
    // Binlik/ondalık ayraçsız hâli de kabul: "1.250" -> "1250", "38,5" -> "385"
    const sade = ham.replace(/[.,]/g, '');
    if (sade) out.add(sade);
  }
  return out;
}

/**
 * Olgu paketinde geçen TÜM sayıların kümesi.
 *
 * ⚠️ Paket JSON'a çevrilip taranıyor, alan alan gezilmiyor: yeni bir olgu alanı
 *    eklendiğinde bu fonksiyonu güncellemeyi unutmak, o alanın sayısını "uydurma"
 *    saydırıp geçerli üretimleri reddettirirdi.
 */
export function izinliSayilar(olgular) {
  const kume = sayilariCikar(JSON.stringify(olgular ?? {}));
  /* Sıra numaraları ve tek haneli küçük sayılar serbest: model "3 adım", "ilk 2
     sayfa" gibi ifadeler kurabilsin. Bunlar ölçüm iddiası taşımıyor. */
  for (let i = 0; i <= 10; i += 1) kume.add(String(i));
  return kume;
}

/**
 * Kiracı için ölçülmüş olguların KAPALI paketi. Model bunun dışını göremez.
 *
 * @param {string[]} [tamamlanan] kullanıcının "yapıldı" işaretlediği aksiyon kodları.
 *   ⚠️⚠️ PROMPT'A GİRER, ÖNBELLEK ANAHTARINA GİRMEZ (bkz. `olguOzeti`).
 *      Tamamlama ucu geri alınabilir (`done` gövdeden gelen bir boole), yani
 *      anahtara koysaydık işaretleyip geri alan biri her tıklamada yeni bir
 *      ücretli üretim tetiklerdi. Modelin bilmesi metni iyileştiriyor, ama
 *      metnin 24 saat içinde tazelenmemesi kabul edilebilir bir bedel.
 *   ⚠️ Sıranın GARANTİSİ bu değil: model yine de yapılmışı başa koyabilir.
 *      Sert garanti sunucu tarafındaki sıralamada (`attachActionProgress`).
 */
export function olgulariTopla({ tenant, coaching, clientScore, avgCompetitorScore, aiKilitli, tamamlanan }) {
  const aksiyonlar = Array.isArray(coaching?.actions) ? coaching.actions : [];
  const bitenler = Array.isArray(tamamlanan) ? tamamlanan.filter(Boolean).slice(0, 12) : [];
  return {
    tamamlananAksiyonlar: bitenler,
    sektor: String(tenant?.businessType || '').slice(0, 80) || null,
    marka: String(tenant?.name || '').slice(0, 80) || null,
    aiOlcumuKilitli: Boolean(aiKilitli),
    gorunurlukYuzdesi: Number.isFinite(clientScore) ? Math.round(clientScore) : null,
    rakipOrtalamasi: Number.isFinite(avgCompetitorScore) ? Math.round(avgCompetitorScore) : null,
    gorunmedigiSorgular: (coaching?.failingQueries || [])
      .slice(0, 8)
      .map((q) => ({ sorgu: q.query, yuzde: q.score, kosuSayisi: q.totalRuns })),
    gerekceler: (coaching?.reasons || []).slice(0, 6).map((r) => ({
      kod: r.code, onem: r.severity, baslik: r.title, gozlem: r.evidence,
    })),
    /* ⚠️ Kurallı aksiyonlar modele SEÇENEK olarak veriliyor, kopyalasın diye
       değil: kod + neden tetiklendiği + varsa hedef sorgular. Metni kendisi
       yazacak, ama listedeki kodların DIŞINA çıkamayacak. */
    secilebilirAksiyonlar: aksiyonlar.map((a) => ({
      kod: a.code,
      varsayilanOncelik: a.priority,
      konu: a.title,
      tetikleyen: a.why,
      hedefSorgular: (a.targetQueries || []).slice(0, SINIR.hedefSorgu),
      /* ⚠️ TAŞINMAK ZORUNDA: `dogrula` kabul ettiği aksiyona bunu kurallı
         katmandan geri yazıyor (modele bırakılmıyor). Burada taşımazsak
         model geçerli bir yanıt verse bile bölüm önerileri sessizce boşalır,
         panelde o satır kaybolurdu. Yeni testin yakaladığı hata tam buydu. */
      bolumOnerileri: (a.suggestedSections || []).slice(0, 6),
    })),
  };
}

/**
 * Önbellek anahtarı: yalnız ÖLÇÜLEN alanlardan türer.
 *
 * ⚠️⚠️ KULLANICININ DÜZENLEYEBİLDİĞİ ALANLAR ANAHTARA GİRMEZ. `sektor` ve
 *    `marka` panelden serbestçe değiştirilebiliyor; anahtara girseydi bunları
 *    arka arkaya düzenleyen biri her düzenlemede yeni bir ücretli üretim
 *    tetiklerdi. Bu tam olarak deponun 08-14'te kapattığı sınıf:
 *    "ömür boyu 1 tarama hakkı olan FREE hesap sınırsız LLM üretimi
 *    tetikleyebiliyor" (bkz. `services/boost/boostQuota.js` başı).
 *
 * ⚠️ İki alan PROMPT'ta duruyor (sektöre özgü metnin tek kaynağı onlar), yalnız
 *    ANAHTARDAN çıkarıldı. Bedeli: sektörünü düzelten kullanıcı yeni metni
 *    24 saat sonra ya da bir sonraki taramada görür. Ölçülmeyen maliyet
 *    kapısının karşılığında kabul edilebilir.
 *
 * ⚠️ Anahtara giren her alan ölçümden geliyor ve ölçüm zaten kotalı
 *    (`usageService` → tarama hakkı), yani üretim sayısı da kotalı.
 */
export function olguOzeti(olgular) {
  const olculen = {
    aiOlcumuKilitli: olgular?.aiOlcumuKilitli ?? null,
    gorunurlukYuzdesi: olgular?.gorunurlukYuzdesi ?? null,
    rakipOrtalamasi: olgular?.rakipOrtalamasi ?? null,
    gorunmedigiSorgular: olgular?.gorunmedigiSorgular ?? [],
    gerekceler: olgular?.gerekceler ?? [],
    secilebilirAksiyonlar: olgular?.secilebilirAksiyonlar ?? [],
  };
  return createHash('sha1').update(JSON.stringify(olculen)).digest('hex').slice(0, 16);
}

function promptKur(olgular) {
  const kodlar = olgular.secilebilirAksiyonlar.map((a) => a.kod);
  return [
    'Bir SEO/GEO danışmanısın. Aşağıda bir işletme için ÖLÇÜLMÜŞ veriler ve bu ölçümlerin',
    'tetiklediği aksiyon kodları var. Görevin: hangi aksiyonların bu işletme için en',
    'önemli olduğuna karar vermek, sıralamak ve metinlerini SEKTÖRE ÖZGÜ yazmak.',
    '',
    'KURALLAR (ihlal edersen yanıtın tamamen atılır):',
    `1. Yalnız şu kodları kullan: ${kodlar.join(', ')}. Yeni kod uydurma.`,
    '2. Verilerde GEÇMEYEN hiçbir sayı, yüzde veya oran yazma. Emin değilsen sayı kullanma.',
    '3. hedefSorgular yalnız "gorunmedigiSorgular" listesindeki sorgulardan seçilebilir.',
    '4. Bir sonuç GARANTI ETME. "artırır", "olasılığı yükseltir" gibi ifadeler kullan.',
    `5. En fazla ${SINIR.aksiyon} aksiyon döndür, en önemlisi başta olsun.`,
    ...(olgular.tamamlananAksiyonlar?.length
      ? [`6. Şu kodlar KULLANICI TARAFINDAN YAPILDI: ${olgular.tamamlananAksiyonlar.join(', ')}.`
        + ' Bunları en sona koy. Ölçüm hâlâ aynı sorunu gösteriyorsa tekrar önerebilirsin,'
        + ' ama o zaman "neden" alanında yapılan işin ölçüme henüz yansımadığını söyle.']
      : []),
    '',
    'Her aksiyon için:',
    '  kod       : yukarıdaki listeden',
    '  oncelik   : high | medium | low',
    '  efor      : low | medium | high',
    `  baslik    : en fazla ${SINIR.baslik} karakter, emir kipi, sektöre özgü`,
    `  neden     : en fazla ${SINIR.neden} karakter, ölçüme dayansın`,
    `  nasil     : en fazla ${SINIR.nasil} karakter, somut adımlar, bu sektörde ne yazılacağı`,
    '  hedefSorgular : dizi, boş olabilir',
    '',
    'ÖLÇÜLEN VERİLER:',
    JSON.stringify(olgular),
    '',
    'Yalnız şu biçimde JSON döndür, başka hiçbir şey yazma:',
    '{"aksiyonlar":[{"kod":"...","oncelik":"...","efor":"...","baslik":"...","neden":"...","nasil":"...","hedefSorgular":[]}]}',
  ].join('\n');
}

/** Model yanıtından JSON'u ayıklar (kod bloğu sarmalı yaygın). */
export function jsonAyikla(metin) {
  const ham = String(metin == null ? '' : metin).trim();
  if (!ham) return null;
  const blok = ham.replace(/^```(?:json)?/i, '').replace(/```$/, '').trim();
  const bas = blok.indexOf('{');
  const son = blok.lastIndexOf('}');
  if (bas < 0 || son <= bas) return null;
  try {
    return JSON.parse(blok.slice(bas, son + 1));
  } catch {
    return null;
  }
}

/**
 * ÜÇ KAPI. Geçerse temizlenmiş aksiyon dizisi, geçmezse reddedilir.
 *
 * ⚠️ Dönen nesne kurallı aksiyonla AYNI şekilde olmak zorunda: panel ve
 *    `createActionKey` aynı alanları okuyor. Eksik alan sessizce boş kart çizerdi.
 */
export function dogrula(cikti, olgular) {
  const liste = Array.isArray(cikti?.aksiyonlar) ? cikti.aksiyonlar : null;
  if (!liste || !liste.length) return { ok: false, sebep: 'bos_liste' };
  if (liste.length > SINIR.aksiyon) return { ok: false, sebep: 'fazla_aksiyon' };

  const kodlar = new Map(olgular.secilebilirAksiyonlar.map((a) => [a.kod, a]));
  const sorgular = new Set(olgular.gorunmedigiSorgular.map((q) => q.sorgu));
  const sayilar = izinliSayilar(olgular);
  const gorulen = new Set();
  const temiz = [];

  for (const a of liste) {
    const kod = String(a?.kod || '').trim();
    if (!kodlar.has(kod)) return { ok: false, sebep: `bilinmeyen_kod:${kod || 'bos'}` };
    if (gorulen.has(kod)) return { ok: false, sebep: `yinelenen_kod:${kod}` };
    gorulen.add(kod);

    const oncelik = String(a?.oncelik || '').trim();
    if (!ONCELIKLER.includes(oncelik)) return { ok: false, sebep: `gecersiz_oncelik:${kod}` };
    const efor = EFORLAR.includes(String(a?.efor || '').trim()) ? String(a.efor).trim() : 'medium';

    const baslik = String(a?.baslik || '').trim();
    const neden = String(a?.neden || '').trim();
    const nasil = String(a?.nasil || '').trim();
    if (!baslik || !neden || !nasil) return { ok: false, sebep: `eksik_metin:${kod}` };
    if (baslik.length > SINIR.baslik || neden.length > SINIR.neden || nasil.length > SINIR.nasil) {
      return { ok: false, sebep: `uzun_metin:${kod}` };
    }

    /* ⚠️ SAYI KAPISI. Ürünün en önemli sözü burada korunuyor: panelde ölçülmemiş
       bir sayı görünmeyecek. Üç alanın üçü de taranıyor. */
    for (const sayi of sayilariCikar(`${baslik} ${neden} ${nasil}`)) {
      if (!sayilar.has(sayi)) return { ok: false, sebep: `olculmemis_sayi:${kod}:${sayi}` };
    }

    const hedefler = (Array.isArray(a?.hedefSorgular) ? a.hedefSorgular : [])
      .map((q) => String(q || '').trim())
      .filter(Boolean)
      .slice(0, SINIR.hedefSorgu);
    for (const q of hedefler) {
      if (!sorgular.has(q)) return { ok: false, sebep: `olculmemis_sorgu:${kod}` };
    }

    const kaynak = kodlar.get(kod);
    temiz.push({
      code: kod,
      priority: oncelik,
      title: baslik,
      why: neden,
      how: nasil,
      targetQueries: hedefler,
      /* Bu iki alan modele bırakılmıyor: `suggestedSections` kurallı katmanda
         sektöre göre zaten üretiliyor, `expectedImpact` ise ürünün garanti
         vermeme sözü. İkisini de modele açmak kapıları delerdi. */
      suggestedSections: kaynak.bolumOnerileri || [],
      expectedImpact: 'Bir sonraki taramada anılma ihtimalini artırır; garanti edilmez.',
      effort: efor,
      source: 'llm',
    });
  }
  return { ok: true, aksiyonlar: temiz };
}

/**
 * Dinamik aksiyonları üretir. Başarısızlıkta `null` (çağıran kurallıya düşer).
 *
 * `generateFn` enjekte edilebilir: bu depoda modül mock'u yerine bağımlılık
 * enjeksiyonu deseni var (bkz. `resolveRecommendation` → `runQueryFn`).
 */
export async function dinamikAksiyonlar(olgular, { generateFn = generate, timeoutMs = ARKA_PLAN_EMNIYETI_MS } = {}) {
  if (!olgular?.secilebilirAksiyonlar?.length) return null;

  let cevap;
  try {
    const zamanAsimi = new Promise((_, red) => {
      const t = setTimeout(() => red(new Error('zaman asimi')), timeoutMs);
      if (typeof t.unref === 'function') t.unref();
    });
    /* maxRetries:0 — panel yolundayız, ilk hatada kurallıya düş. */
    const uretim = generateFn(promptKur(olgular), { locale: 'tr', grounding: false, multiline: true, maxRetries: 0, kunye: promptKunyesi('aksiyon-yazari') });
    cevap = await Promise.race([uretim, zamanAsimi]);
  } catch (err) {
    logger.warn('[actionWriter] uretim basarisiz, kuralli aksiyonlar kullaniliyor', { error: err && err.message });
    return null;
  }

  const sonuc = dogrula(jsonAyikla(cevap && cevap.answer), olgular);
  if (!sonuc.ok) {
    /* ⚠️ Sebep LOGLANIYOR. Kapılar sessizce çalışırsa hangi kuralın ne sıklıkla
       tetiklendiğini göremez, promptu iyileştiremeyiz. */
    logger.warn('[actionWriter] uretim REDDEDILDI, kuralli aksiyonlar kullaniliyor', { sebep: sonuc.sebep });
    return null;
  }
  logger.info('[actionWriter] dinamik aksiyon uretildi', { adet: sonuc.aksiyonlar.length });
  return sonuc.aksiyonlar;
}

export const __sinirlar = SINIR;
