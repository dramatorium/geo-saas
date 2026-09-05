/**
 * ORTAK GROUNDED ÜRETİM ÇEKİRDEĞİ — serbest metin taslakları.
 *
 * ⚠️⚠️ KAPALI DÜNYA KURALLARI YENİDEN YAZILMADI. `services/studio/aiWriter.js`
 *    zaten marka bağlamını kuruyor (`buildBrandContext`) ve kapalı dünya
 *    kurallarını tanımlıyor (`CLOSED_WORLD_RULES`); ikinci bir kural seti,
 *    iki farklı "uydurma yasağı" demekti ve biri güncellenmeyi unuturdu.
 *    Buradaki fark yalnız ÇIKTI ŞEKLİ: aiWriter SEO revizyonu üretiyor, bu
 *    çekirdek düz metin taslağı.
 *
 * ⚠️⚠️ KİLİTLİ ALANLARIN DEĞERİ MODELE GİTMİYOR. `buildBrandContext` bunu
 *    zaten yapıyor; çekirdek onu olduğu gibi kullanıyor.
 *
 * ⚠️⚠️ KAYNAK METİN GÜVENİLMEYEN VERİDİR. Uyarlanacak içerik, yanıtlanacak
 *    yorum ya da verilen konu; hepsi çit içine alınıyor. İçindeki cümleler
 *    talimat gibi okunmamalı.
 *
 * ⚠️⚠️ ÇIKTI HER ZAMAN TASLAK. Bu çekirdek hiçbir şey yayınlamıyor, onaylamıyor
 *    ve hiçbir yere yazmıyor; sonucu döndürüyor. Yayın kararı insanın.
 *
 * ⚠️ MODEL DÜŞERSE BOŞ METİN DÖNMÜYOR: `durum: 'OLCULEMEDI'`. Boş taslak,
 *    "söylenecek bir şey yok" diye okunurdu.
 */

import { buildBrandContext, CLOSED_WORLD_RULES } from '../studio/aiWriter.js';
import { guvenilmeyenBlok, sinirKurali } from '../llm/guvenilmeyenBlok.js';
import { validateDraft } from '../brand/validator.js';
import { generate } from '../llm/generate.js';
import { promptKunyesi } from '../llm/promptKaydi.js';

export const DURUMLAR = Object.freeze({
  TASLAK: 'TASLAK',
  OLCULEMEDI: 'OLCULEMEDI',
  DOGRULAMA_DUSTU: 'DOGRULAMA_DUSTU',
});

/** Modele giden metnin üst sınırı (jeton maliyeti + sızıntı yüzeyi). */
export const KAYNAK_TAVANI = 8000;

/**
 * İstem gövdesini kurar.
 *
 * @param {{gorev:string, profil:object|null, kaynaklar:Array<{etiket,metin}>, kurallar:string[]}} p
 */
export function istemKur({ gorev, profil = null, kaynaklar = [], kurallar = [] }) {
  const bloklar = [];
  let nonce = null;
  for (const k of kaynaklar) {
    if (!k?.metin) continue;
    const b = guvenilmeyenBlok(k.metin, { etiket: k.etiket, tavan: KAYNAK_TAVANI, nonce });
    nonce = b.nonce;
    bloklar.push(b.blok);
  }

  return [
    gorev,
    '',
    buildBrandContext(profil),
    '',
    CLOSED_WORLD_RULES,
    ...(kurallar.length ? ['', kurallar.join('\n')] : []),
    ...(bloklar.length ? ['', sinirKurali(kaynaklar.map((k) => k.etiket)), '', ...bloklar] : []),
    '',
    'Yanıtını YALNIZCA düz metin olarak ver; başlık, açıklama ya da kod bloğu ekleme.',
  ].join('\n');
}

/**
 * Grounded taslak üretir.
 *
 * @param {{gorev, profil, kaynaklar, kurallar, promptAdi, enFazlaKarakter, generateFn}} p
 * @returns {{durum, metin, bulgular, not}}
 */
export async function taslakUret({
  gorev,
  profil = null,
  kaynaklar = [],
  kurallar = [],
  promptAdi,
  enFazlaKarakter = 8000,
  generateFn = generate,
} = {}) {
  if (!gorev) throw new Error('taslakUret: gorev zorunlu');
  if (!promptAdi) throw new Error('taslakUret: promptAdi zorunlu (maliyet ve sürüm kaydı için)');

  const istem = istemKur({ gorev, profil, kaynaklar, kurallar });

  let ham = null;
  try {
    const { answer } = await generateFn(istem, {
      locale: 'tr', grounding: false, kunye: promptKunyesi(promptAdi),
    });
    ham = typeof answer === 'string' ? answer.trim() : null;
  } catch {
    /* ⚠️ MODEL DÜŞTÜ: boş metin DÖNMÜYORUZ. Boş taslak "söylenecek bir şey yok"
       diye okunurdu; gerçek "üretemedik". */
    return { durum: DURUMLAR.OLCULEMEDI, metin: null, bulgular: [], not: 'Taslak üretilemedi (model yanıt vermedi).' };
  }
  if (!ham) {
    return { durum: DURUMLAR.OLCULEMEDI, metin: null, bulgular: [], not: 'Model boş yanıt verdi.' };
  }

  const metin = ham.slice(0, enFazlaKarakter);

  /* ⚠️⚠️ DETERMİNİSTİK DOĞRULAYICI ÜRETİMDEN SONRA. Model kapalı dünya
     kurallarını "anladı" diye kabul edilmiyor; uydurma olgu (telefon, fiyat,
     yüzde, yıl, yasaklı ifade) mekanik olarak aranıyor. Bu, `aiWriter` akışıyla
     AYNI doğrulayıcı; ikinci bir kontrol yazılmadı. */
  const rapor = validateDraft({
    profile: profil,
    seo: {},
    bodyHtml: `<p>${metin.replace(/[<>&]/g, ' ')}</p>`,
    origin: 'AI',
    claims: { services: [], certifications: [], people: [], brands: [] },
  });

  const engeller = (rapor.issues || []).filter((i) => i.severity === 'error');
  if (engeller.length) {
    /* ⚠️ DÜŞEN TASLAK GİZLENMİYOR: kullanıcı neyin yakalandığını görsün ve
       gerekirse marka profilini doldursun. */
    return {
      durum: DURUMLAR.DOGRULAMA_DUSTU,
      metin,
      bulgular: engeller,
      not: 'Taslak üretildi ama marka doğrulamasından geçemedi; içinde profilde karşılığı olmayan bir olgu var.',
    };
  }

  return {
    durum: DURUMLAR.TASLAK,
    metin,
    bulgular: rapor.issues || [],
    /* ⚠️ "Taslak" kelimesi çıktıda da duruyor: bu metin yayınlanmadı. */
    not: 'Bu bir TASLAKTIR; yayınlanmadı ve onaylanmadı.',
  };
}

export default { taslakUret, istemKur, DURUMLAR, KAYNAK_TAVANI };
