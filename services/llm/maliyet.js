/**
 * LLM ÇAĞRI MALİYETİ: jeton çıkarımı, fiyatlandırma, kayıt.
 *
 * ⚠️⚠️ NEDEN VAR (Faz 0 ölçümü, 2026-09-03). `services/llm/generate.js` ve
 *    `text.js` içinde jeton ya da maliyet geçen SIFIR satır vardı. Yazılım her
 *    taramada, her taslakta gerçek para harcıyor ve harcadığını hiçbir yere
 *    yazmıyordu. Bugüne kadar tolere edilebildi çünkü çağrı sayısı KODDA SABİT
 *    ve `config/plans.js` her limitin yanına ölçülmüş çağrı sayısını yazıyor.
 *    Ajan katmanında çağrı sayısı VERİYE bağlı olacak; bütçe tavanı
 *    ölçülemeyen bir şeyin üstüne konulamaz.
 *
 * ⚠️⚠️ JETON VERİSİ ZATEN GELİYORDU, OKUNMUYORDU. Her iki sağlayıcı da kullanım
 *    bloğunu yanıt gövdesinde döndürüyor ve `runQuery` onu `raw` alanında
 *    çağırana kadar taşıyor:
 *      Gemini : `usageMetadata.{promptTokenCount,candidatesTokenCount,totalTokenCount}`
 *      OpenAI : `usage.{prompt_tokens,completion_tokens,total_tokens}`
 *    Yani bu modül yeni bir ağ çağrısı YAPMIYOR, var olan yanıtı okuyor.
 *    Maliyet ölçümünün kendi maliyeti sıfır.
 *
 * ⚠️⚠️ FİYAT UYDURULMUYOR, ORTAMDAN GELİYOR. Sağlayıcı fiyatları bizim
 *    kontrolümüzde değil, sık değişiyor ve hesap/kademeye göre farklı.
 *    `config/plans.js` deseni BİZİM fiyatlarımız için doğru (orada her sayının
 *    yanında ölçülmüş gerekçe var); sağlayıcı fiyatını koda gömmek, bu deponun
 *    tekrar tekrar yakaladığı "bayat sayı" sınıfının aynısı olurdu.
 *    Kural: JETON HER ZAMAN yazılır (ölçülen gerçek), MALİYET yalnız o model
 *    için fiyat tanımlıysa yazılır. Fiyat yoksa `null` yazılır, SIFIR DEĞİL.
 *    Sıfır "bedavaya çalıştı" demek olurdu ve bu, ürünün dürüst ölçüm
 *    iddiasının tam karşıtı.
 *
 * ⚠️⚠️ DÜŞÜNME JETONU AYRI SAYILIR VE ÇIKTI FİYATINDAN ÜCRETLENİR.
 *    Bu, CANLI ÖLÇÜMDE bulunan bir hata (2026-09-03, ilk üretim çağrısı):
 *      promptTokenCount 10 · candidatesTokenCount 2 · thoughtsTokenCount 63
 *      totalTokenCount 75
 *    İlk sürüm maliyeti yalnız girdi+çıktı üzerinden hesaplıyordu, yani 75
 *    jetonun 12'sini sayıyordu: ALTI KAT EKSİK ölçüm. Düşünen modellerde
 *    (Gemini 2.5, OpenAI o-serisi) düşünme jetonu tipik olarak toplamın
 *    çoğunluğu; onu saymayan bir bütçe tavanı hiçbir şeyi tutmaz.
 *    ⚠️ Sağlayıcı bu jetonları ÇIKTI fiyatından faturalandırıyor; formül de
 *       öyle yapıyor. Alan AYRI saklanıyor ki bu varsayım görünür kalsın ve
 *       fiyatlandırma değişirse tek yerden düzeltilebilsin.
 *
 * ⚠️ FİYAT BİRİMİ: sağlayıcıların ilan ettiği birimle AYNI, yani
 *    "1 milyon jeton başına ABD doları". Böylece ortam değişkenine yazılan sayı
 *    fiyat sayfasından KOPYALANABİLİR; birim çevirmek elle hata kaynağı olurdu.
 *    Kayıt birimi mikro-dolar (tam sayı): kayan noktalı para saklanmıyor.
 *    Dönüşüm sadeleşiyor: jeton x (dolar/milyon) = mikro-dolar.
 *      1.000 jeton x 0,30 $/1M = 300 mikro-dolar = 0,0003 $
 */

import env from '../../config/env.js';

/** Fiyat durumu kodları. Panel ve operatör ekranı bunlara göre metin yazar. */
export const FIYAT_DURUMU = Object.freeze({
  HESAPLANDI: 'HESAPLANDI',
  FIYAT_YOK: 'FIYAT_YOK',
  JETON_YOK: 'JETON_YOK',
});

/**
 * Sağlayıcı yanıtından jeton sayılarını çıkarır.
 *
 * ⚠️ EKSİK VERİ SIFIRA ÇEVRİLMİYOR. Sağlayıcı kullanım bloğunu göndermezse
 *    (eski model, akış yanıtı, hata gövdesi) `kaynak:'yok'` dönüyor ve
 *    sayılar `null` kalıyor. Bilinmeyeni sıfır yazmak, toplam maliyeti
 *    sistematik olarak DÜŞÜK gösterirdi ve bütçe tavanı yanlış yerden geçerdi.
 *
 * @param {object|null} raw Sağlayıcının ham yanıt gövdesi.
 * @param {string} saglayici 'gemini' | 'openai'
 * @returns {{girdi:number|null, cikti:number|null, dusunce:number|null, toplam:number|null, kaynak:'saglayici'|'yok'}}
 */
export function jetonCikar(raw, saglayici) {
  const bos = { girdi: null, cikti: null, dusunce: null, toplam: null, kaynak: 'yok' };
  if (!raw || typeof raw !== 'object') return bos;

  if (saglayici === 'gemini') {
    const u = raw.usageMetadata;
    if (!u || typeof u !== 'object') return bos;
    const girdi = tamSayi(u.promptTokenCount);
    const cikti = tamSayi(u.candidatesTokenCount);
    const dusunce = tamSayi(u.thoughtsTokenCount);
    const toplam = tamSayi(u.totalTokenCount);
    if (girdi === null && cikti === null && toplam === null) return bos;
    return { girdi, cikti, dusunce, toplam: toplam ?? topla(girdi, cikti, dusunce), kaynak: 'saglayici' };
  }

  if (saglayici === 'openai') {
    const u = raw.usage;
    if (!u || typeof u !== 'object') return bos;
    const girdi = tamSayi(u.prompt_tokens);
    const cikti = tamSayi(u.completion_tokens);
    /* OpenAI o-serisinde düşünme jetonu burada ve `completion_tokens` İÇİNDE
       zaten sayılı; ayrı satır yalnız görünürlük için, maliyete İKİNCİ KEZ
       eklenmiyor (aşağıdaki `ciftSayim` bayrağı). */
    const dusunce = tamSayi(u.completion_tokens_details?.reasoning_tokens);
    const toplam = tamSayi(u.total_tokens);
    if (girdi === null && cikti === null && toplam === null) return bos;
    return { girdi, cikti, dusunce, toplam: toplam ?? topla(girdi, cikti), kaynak: 'saglayici', ciftSayim: true };
  }

  return bos;
}

function tamSayi(v) {
  return Number.isFinite(v) && v >= 0 ? Math.round(v) : null;
}

function topla(...sayilar) {
  if (sayilar.every((s) => s === null || s === undefined)) return null;
  return sayilar.reduce((acc, s) => acc + (s || 0), 0);
}

/**
 * Çağrıda gerçekten kullanılan model adı.
 *
 * ⚠️ ÖNCE YANITTAN, SONRA AYARDAN. OpenAI kullandığı modeli gövdede döndürüyor
 *    (`data.model`) ve bu, ayardaki addan FARKLI olabilir: sağlayıcı takma adı
 *    somut sürüme çözüyor (`gpt-4o` -> `gpt-4o-2024-08-06`). Fiyat sürüme
 *    bağlı olduğu için gerçek ad kaydedilmeli. Gemini modeli gövdede
 *    döndürmüyor (adres satırında), o yüzden orada ayara düşülüyor.
 */
export function modelAdi(raw, saglayici) {
  const yanittan = typeof raw?.model === 'string' && raw.model.trim() ? raw.model.trim() : null;
  if (yanittan) return yanittan;
  if (saglayici === 'gemini') return env.GEMINI_MODEL || null;
  if (saglayici === 'openai') return env.OPENAI_GEN_MODEL || env.OPENAI_MODEL || null;
  return null;
}

/**
 * Ortamdaki fiyat tablosunu çözer.
 *
 * Biçim (1 milyon jeton başına ABD doları):
 *   LLM_FIYAT_TABLOSU={"gemini-2.5-flash":{"girdi":0.30,"cikti":2.50}}
 *
 * ⚠️ BOZUK JSON SESSİZCE BOŞ TABLOYA DÜŞÜYOR, ÇAĞRIYI DÜŞÜRMÜYOR. Fiyat
 *    tablosu bir ÖLÇÜM zenginleştirmesi; yanlış yazılmış bir ortam değişkeni
 *    yüzünden müşterinin içerik üretimi durmamalı. Sonuç `FIYAT_YOK` olur ve
 *    bu panelde görünür, yani hata sessiz kalmıyor sadece zararsız kalıyor.
 */
export function fiyatTablosu(ham = env.LLM_FIYAT_TABLOSU) {
  if (!ham) return {};
  if (typeof ham === 'object') return ham;
  try {
    const c = JSON.parse(String(ham));
    return c && typeof c === 'object' && !Array.isArray(c) ? c : {};
  } catch {
    return {};
  }
}

/**
 * Mikro-dolar maliyet.
 *
 * ⚠️ MODEL ADI TAM EŞLEŞME ARIYOR, ÖNEK EŞLEŞMESİ YOK. `gpt-4o` fiyatını
 *    `gpt-4o-mini`ye uygulamak sessiz ve büyük bir hata olurdu (mini onlarca
 *    kat ucuz). Eşleşme yoksa `FIYAT_YOK`; operatör tabloya satır ekler.
 *
 * ⚠️⚠️ DÜŞÜNME JETONU ÇIKTI FİYATINDAN EKLENİR (canlı ölçümde bulunan hata).
 *    Gemini'de `thoughtsTokenCount` `candidatesTokenCount`ın DIŞINDA, yani
 *    ayrıca eklenmeli. OpenAI o-serisinde ise `reasoning_tokens`
 *    `completion_tokens`ın İÇİNDE, yani eklenirse ÇİFT SAYILIR; `ciftSayim`
 *    bayrağı bu farkı taşıyor. İki sağlayıcının aynı kavramı farklı
 *    muhasebeleştirmesi, tek formülle geçilemeyecek bir fark.
 *
 * @returns {{mikroUsd:number|null, durum:string}}
 */
export function maliyetHesapla({ model, girdi, cikti, dusunce = null, ciftSayim = false, tablo = null } = {}) {
  if (girdi === null && cikti === null) {
    return { mikroUsd: null, durum: FIYAT_DURUMU.JETON_YOK };
  }
  const t = tablo || fiyatTablosu();
  const satir = model ? t[model] : null;
  if (!satir || typeof satir !== 'object') {
    return { mikroUsd: null, durum: FIYAT_DURUMU.FIYAT_YOK };
  }
  const gFiyat = Number(satir.girdi);
  const cFiyat = Number(satir.cikti);
  if (!Number.isFinite(gFiyat) || !Number.isFinite(cFiyat) || gFiyat < 0 || cFiyat < 0) {
    return { mikroUsd: null, durum: FIYAT_DURUMU.FIYAT_YOK };
  }
  // Düşünme jetonu çıktı fiyatından; sağlayıcı onu çıktının içinde saymışsa ekleme.
  const ciktiJetonu = (cikti || 0) + (ciftSayim ? 0 : (dusunce || 0));
  const mikroUsd = Math.round((girdi || 0) * gFiyat + ciktiJetonu * cFiyat);
  return { mikroUsd, durum: FIYAT_DURUMU.HESAPLANDI };
}

export default { FIYAT_DURUMU, jetonCikar, modelAdi, fiyatTablosu, maliyetHesapla };
