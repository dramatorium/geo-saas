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
 * @returns {{girdi:number|null, cikti:number|null, toplam:number|null, kaynak:'saglayici'|'yok'}}
 */
export function jetonCikar(raw, saglayici) {
  const bos = { girdi: null, cikti: null, toplam: null, kaynak: 'yok' };
  if (!raw || typeof raw !== 'object') return bos;

  if (saglayici === 'gemini') {
    const u = raw.usageMetadata;
    if (!u || typeof u !== 'object') return bos;
    const girdi = tamSayi(u.promptTokenCount);
    const cikti = tamSayi(u.candidatesTokenCount);
    const toplam = tamSayi(u.totalTokenCount);
    if (girdi === null && cikti === null && toplam === null) return bos;
    return { girdi, cikti, toplam: toplam ?? topla(girdi, cikti), kaynak: 'saglayici' };
  }

  if (saglayici === 'openai') {
    const u = raw.usage;
    if (!u || typeof u !== 'object') return bos;
    const girdi = tamSayi(u.prompt_tokens);
    const cikti = tamSayi(u.completion_tokens);
    const toplam = tamSayi(u.total_tokens);
    if (girdi === null && cikti === null && toplam === null) return bos;
    return { girdi, cikti, toplam: toplam ?? topla(girdi, cikti), kaynak: 'saglayici' };
  }

  return bos;
}

function tamSayi(v) {
  return Number.isFinite(v) && v >= 0 ? Math.round(v) : null;
}

function topla(a, b) {
  if (a === null && b === null) return null;
  return (a || 0) + (b || 0);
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
 * @returns {{mikroUsd:number|null, durum:string}}
 */
export function maliyetHesapla({ model, girdi, cikti, tablo = null } = {}) {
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
  const mikroUsd = Math.round((girdi || 0) * gFiyat + (cikti || 0) * cFiyat);
  return { mikroUsd, durum: FIYAT_DURUMU.HESAPLANDI };
}

export default { FIYAT_DURUMU, jetonCikar, modelAdi, fiyatTablosu, maliyetHesapla };
