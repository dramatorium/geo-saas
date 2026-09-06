/**
 * SKILL SÖZLEŞMESİ — sürümlü, aranabilir, ajana atanabilir yetenek tanımı.
 *
 * ⚠️⚠️⚠️ SKILL BİR UYGULAMA DEĞİL, BİR SÖZLEŞMEDİR. Katalogdaki 34 skill'in
 *    çoğunun KODU BU DEPODA ZATEN VAR (on-page denetimi, teknik tarama, meta
 *    üretici, şema doğrulayıcı, SERP sıralaması, rakip karşılaştırması...).
 *    Skill kaydı o kodu YENİDEN YAZMIYOR; ona bir ad, sürüm, girdi/çıktı şeması
 *    ve kalite kuralı bağlıyor. Yeniden yazmak, aynı işi yapan ikinci bir
 *    sistem üretmek olurdu ve iki sürüm er ya da geç ayrışırdı.
 *
 * ⚠️⚠️ UYGULAMASI OLMAYAN SKILL "VAR" GÖRÜNMÜYOR. `uygulama` bağlanmamışsa
 *    kayıt `uygulandi: false` ve `eksik` alanında NEYİN eksik olduğu yazılı.
 *    Katalogda adı geçen ama çalışmayan bir yetenek, çalışıyormuş gibi
 *    listelenirse kullanıcı onu dener ve ürün güvenini kaybeder. Görev
 *    tanımının değişmez maddesi.
 *
 * ⚠️⚠️ ŞEMA DİLİ YENİDEN YAZILMADI: `services/agents/sema.js` kullanılıyor.
 *    İkinci bir şema dili, iki farklı doğrulama davranışı demekti.
 *
 * ⚠️ KALİTE KURALLARI METİN DEĞİL SÖZLEŞME: her kural bir kod ve bir cümle
 *    taşıyor; "iyi içerik üret" gibi ölçülemeyen bir cümle kural sayılmıyor.
 */

import { semayiDogrula } from '../agents/sema.js';
import { promptKunyesi } from '../llm/promptKaydi.js';

/** Skill'in bağlı olduğu alan (arama ve gruplama için). */
export const ALANLAR = Object.freeze([
  'seo', 'geo', 'icerik', 'sosyal', 'analitik', 'buyume',
]);

/** Bir skill'i çalıştırabilecek ajanlar (manifest adları) ya da 'elle'. */
export const SAHIPLER = Object.freeze(['sss-tazeleme', 'icerik-munazarasi', 'icerik-yayini', 'elle']);

/** Skill'in kullanabileceği araçlar. `services/agents/manifest.js` ile aynı sözlük. */
export const ARACLAR = Object.freeze([
  'llm.uret', 'site.oku', 'tenant.oku', 'tenant.yaz', 'kuyruk.ekle',
]);

/**
 * ÜCRETLİ DIŞ KAYNAKLAR: "bu yetenek para harcar mı" sorusunun LLM DIŞINDAKİ
 * cevapları.
 *
 * ⚠️⚠️ NEDEN AYRI BİR SÖZLÜK (09-06 ölçümü). `maliyetli` eskiden yalnız
 *    `izinliAraclar.includes('llm.uret')` idi. `izinliAraclar` bir İZİN
 *    listesi ("neye dokunabilir"), maliyet listesi değil; ikisi aynı sanılınca
 *    `rank-tracking` `maliyetli: false` görünüyordu, oysa her çağrıda ÜCRETLİ
 *    SerpApi araması yapıyor (sorgu başına 1, tavan 8). Panel `maliyetli`
 *    false olduğu için ne uyarı çiziyor ne onay soruyordu: kullanıcı tek tıkla
 *    ücretli kotadan yiyordu.
 * ⚠️⚠️ 'LLM' BU LİSTEDE YOK, BİLEREK. Model çağrısı zaten `llm.uret` aracıyla
 *    beyan ediliyor; ikinci bir yere daha yazmak, aynı sorunun iki cevabı ve
 *    zamanla iki farklı cevabı demekti. Aşağıdaki doğrulayıcı 'LLM' yazılmasını
 *    reddediyor.
 * ⚠️ SerpApi'nin aracı `ARACLAR`a EKLENMEDİ: o sözlük ajan manifestiyle birebir
 *    aynı olmak zorunda (nöbetçili) ve ajan tarafında böyle bir araç yok.
 *    Sözlüğü tek taraflı büyütmek, "bu neye erişebilir" sorusunun iki cevabı
 *    olması demekti.
 */
export const UCRETLI_KAYNAKLAR = Object.freeze(['SERPAPI']);

const ZORUNLU = [
  'ad', 'surum', 'alan', 'amac', 'girdiSemasi', 'ciktiSemasi',
  'sahip', 'izinliAraclar', 'kaliteKurallari', 'ornekler',
];

/**
 * Skill kaydının şeklini doğrular.
 *
 * ⚠️ Açılışta koşuyor: bozuk bir kayıt ilk isteği beklemeden patlasın.
 */
export function skillDogrula(s) {
  for (const alan of ZORUNLU) {
    if (s?.[alan] === undefined) throw new Error(`Skill eksik alan: ${alan} (${s?.ad})`);
  }
  if (!/^[a-z0-9-]+$/.test(s.ad)) throw new Error(`${s.ad}: skill adı küçük harf ve tire olmalı`);
  if (!Number.isInteger(s.surum) || s.surum < 1) throw new Error(`${s.ad}: surum pozitif tam sayı olmalı`);
  if (!ALANLAR.includes(s.alan)) throw new Error(`${s.ad}: bilinmeyen alan "${s.alan}"`);
  if (!SAHIPLER.includes(s.sahip)) throw new Error(`${s.ad}: bilinmeyen sahip "${s.sahip}"`);

  if (!Array.isArray(s.izinliAraclar)) throw new Error(`${s.ad}: izinliAraclar dizi olmalı`);
  for (const a of s.izinliAraclar) {
    if (!ARACLAR.includes(a)) throw new Error(`${s.ad}: bilinmeyen araç "${a}"`);
  }

  /* ⚠️ ÜCRETLİ KAYNAK BEYANI DOĞRULANIYOR: yazım hatası "bedava" görünen bir
     ücretli yetenek üretirdi ve tam da düzeltilen hata bu. */
  if (s.ucretliKaynaklar !== undefined) {
    if (!Array.isArray(s.ucretliKaynaklar)) throw new Error(`${s.ad}: ucretliKaynaklar dizi olmalı`);
    for (const k of s.ucretliKaynaklar) {
      if (k === 'LLM') {
        throw new Error(`${s.ad}: LLM maliyeti "llm.uret" aracıyla beyan edilir, ikinci yere yazılmaz`);
      }
      if (!UCRETLI_KAYNAKLAR.includes(k)) throw new Error(`${s.ad}: bilinmeyen ücretli kaynak "${k}"`);
    }
  }

  semayiDogrula(s.girdiSemasi, `${s.ad}.girdiSemasi`);
  semayiDogrula(s.ciktiSemasi, `${s.ad}.ciktiSemasi`);

  /* ⚠️⚠️ KALİTE KURALI ÖLÇÜLEBİLİR OLMALI. "İyi içerik üret" bir kural değil,
     bir temenni; kod+cümle zorunluluğu onu ayıklıyor. */
  if (!Array.isArray(s.kaliteKurallari) || !s.kaliteKurallari.length) {
    throw new Error(`${s.ad}: en az bir kalite kuralı yazılmalı`);
  }
  for (const k of s.kaliteKurallari) {
    if (!k?.kod || !/^[A-Z0-9_]+$/.test(k.kod)) throw new Error(`${s.ad}: kalite kuralı kodu büyük harf olmalı`);
    if (typeof k.kural !== 'string' || k.kural.trim().length < 10) {
      throw new Error(`${s.ad}: ${k.kod} kuralı yazılmamış`);
    }
  }

  /* ⚠️ ÖRNEK ZORUNLU ve GİRDİ ŞEMASINA UYMAK ZORUNDA: uymayan bir örnek,
     kullanıcıya çalışmayan bir kullanım gösterir. Doğrulama `kayit.js`te
     şema doğrulayıcıyla ayrıca yapılıyor. */
  if (!Array.isArray(s.ornekler) || !s.ornekler.length) {
    throw new Error(`${s.ad}: en az bir örnek yazılmalı`);
  }

  /* ⚠️⚠️ PROMPT ADI AÇILIŞTA DOĞRULANIYOR. `services/llm/promptKaydi.js`
     nöbetçisi çağrı noktasında LİTERAL bir `promptKunyesi('x')` arıyor ve bu
     skill'ler adı ortak çekirdeğe DEĞİŞKEN olarak geçiriyor, yani nöbetçi
     onları göremiyor. Korumanın kendisi (yazım hatası CI'da düşsün) burada
     yeniden kuruluyor: bilinmeyen ad `promptKunyesi` içinde FIRLATIYOR ve bu
     modül yüklenirken oluyor.
     ⚠️ Aynı ders bu turda bir kez daha çıktı: açılışta koşan bir kontrol
        gözlemlenemez; bu yüzden doğrulama `kayitlariDogrula` üzerinden dışa
        açık ve testte doğrudan çağrılabiliyor. */
  if (s.promptAdi !== undefined) {
    if (typeof s.promptAdi !== 'string' || !s.promptAdi) {
      throw new Error(`${s.ad}: promptAdi metin olmalı`);
    }
    promptKunyesi(s.promptAdi);
  }

  /* ⚠️⚠️ "MODEL ÇAĞIRIYORUM" BEYANI İKİ YERDE BİRDEN TUTARLI OLMAK ZORUNDA
     (09-06). Ölçüm: beş skill (`ugc-video`, `reddit-post`, `hackernews-post`,
     `x-post`, `linkedin-post`) `llm.uret` beyan ediyordu ama uygulamaları hiç
     model çağırmıyordu; kullanıcıya her çalıştırmada "ücret doğurur" onayı
     soruluyordu. Ters yönü daha pahalı: model çağıran ama beyan etmeyen bir
     skill sessizce para harcardı.
     Bağ mekanik: model çağıran her yol künyeli bir prompt kullanmak zorunda
     (`services/llm/promptKaydi.js`), yani `llm.uret` ile `promptAdi` birbirini
     gerektiriyor. Bunu insan disiplinine bırakmak, tam da bu hatanın
     tekrarlanması demekti. */
  const modelAraci = s.izinliAraclar.includes('llm.uret');
  if (modelAraci && s.promptAdi === undefined) {
    throw new Error(`${s.ad}: "llm.uret" beyan edildi ama promptAdi yok (model çağıran yol künyeli prompt kullanır)`);
  }
  if (!modelAraci && s.promptAdi !== undefined) {
    throw new Error(`${s.ad}: promptAdi var ama "llm.uret" beyan edilmemiş`);
  }

  /* ⚠️⚠️ UYGULAMASI OLMAYAN SKILL, EKSİĞİNİ YAZMAK ZORUNDA. "Yakında" bilgi
     vermez; "topical map üreticisi henüz yazılmadı" verir. */
  const uygulandi = typeof s.uygulama === 'function';
  if (!uygulandi && (typeof s.eksik !== 'string' || s.eksik.trim().length < 10)) {
    throw new Error(`${s.ad}: uygulaması yok ve NEYİN eksik olduğu yazılmamış`);
  }
  if (uygulandi && s.eksik) {
    throw new Error(`${s.ad}: hem uygulama hem "eksik" var; ikisi birden olamaz`);
  }
  return s;
}

/** Dışarıya (panel/API) verilecek güvenli görünüm. */
export function skillGorunumu(s) {
  return {
    ad: s.ad,
    surum: s.surum,
    alan: s.alan,
    amac: s.amac,
    /* ⚠️ Gerçek durum: uygulaması yoksa `false` ve sebebi yanında. */
    uygulandi: typeof s.uygulama === 'function',
    eksik: s.eksik || null,
    sahip: s.sahip,
    girdiAlanlari: Object.keys(s.girdiSemasi),
    ciktiAlanlari: Object.keys(s.ciktiSemasi),
    /* ⚠️⚠️ GİRDİ ŞEMASI DIŞARI VERİLİYOR, BİLEREK. Panel formu bu sözleşmeden
       üretiyor; 38 skill için 38 form elle yazmak, şemayla arayüzün ilk
       değişiklikte ayrışması demekti. Şemada sır yok: yalnız alan adı, tip,
       zorunluluk ve sınır. `izinliAraclar` ve `uygulama` HÂLÂ dışarı çıkmıyor. */
    girdiSemasi: s.girdiSemasi,
    /* ⚠️⚠️ TÜRETİLMİŞ VE GÜVENLİ: "bu skill para harcar mı". Araç listesinin
       kendisi dışarı çıkmıyor (hangi skill'in hangi iç aracı çağırdığı bir
       güvenlik ayrıntısı) ama kullanıcı çalıştırmadan ÖNCE maliyeti olduğunu
       bilmek zorunda.
       ⚠️⚠️ ARTIK YALNIZ `llm.uret`E BAKMIYOR (09-06). Model çağrısı ücretin tek
          kaynağı değil: `rank-tracking` SerpApi kotasından yiyor ve eski
          türetme onu "bedava" gösteriyordu. */
    maliyetli: s.izinliAraclar.includes('llm.uret') || (s.ucretliKaynaklar || []).length > 0,
    kaliteKurallari: s.kaliteKurallari.map((k) => ({ kod: k.kod, kural: k.kural })),
    ornekSayisi: s.ornekler.length,
    /* ⚠️ `izinliAraclar` DIŞARI VERİLMİYOR: hangi skill'in hangi iç aracı
       çağırabildiği bir güvenlik ayrıntısı (aynı karar ajan manifestinde de
       verildi, bkz. komutaOzeti). */
  };
}

export default { skillDogrula, skillGorunumu, ALANLAR, SAHIPLER, ARACLAR, UCRETLI_KAYNAKLAR };
