/**
 * KADEMELİ AÇILIŞ (feature flag) — deterministik, tablosuz.
 *
 * ⚠️⚠️ DETERMİNİSTİK OLMAK ZORUNDA. Rastgele bir yüzde, aynı kullanıcıyı bir
 *    istekte içeride bir istekte dışarıda bırakır: özellik yanıp söner,
 *    kullanıcı çıldırır ve hata raporu üretilemez. Karar `hash(bayrak + kimlik)`
 *    ile alınıyor, yani aynı hesap her zaman aynı tarafta.
 *
 * ⚠️⚠️ BAYRAK ADI HASH'E GİRİYOR. Yalnız kimliği hash'lemek, %10'luk her
 *    bayrağın AYNI %10'a açılması demekti; ilk gruptaki hesaplar bütün yeni
 *    özelliklerin kobayı olurdu.
 *
 * ⚠️ TABLO AÇILMADI: yapılandırma env'den geliyor ve kademeli açılış operasyon
 *    kararı, kullanıcı verisi değil. Kiracı bazlı istisna gerektiği gün ayrı
 *    bir kayıt gerekir; bugün ihtiyaç yok ve olmayan ihtiyaç için tablo açmak
 *    bakımı olan ölü kod demek.
 */

import { createHash } from 'node:crypto';
import env from '../config/env.js';

/**
 * Bilinen bayraklar.
 *
 * ⚠️ KAYITLI OLMAYAN BAYRAK SORULAMAZ: yazım hatası sessizce "kapalı" dönerse,
 *    açılmış sanılan bir özellik hiç açılmaz ve kimse fark etmez.
 */
export const BAYRAKLAR = Object.freeze({
  /* Kırmızı takım incelemesinin otomatik akışa bağlanması (bkz. münazara). */
  KIRMIZI_TAKIM: 'KIRMIZI_TAKIM',
  /* Sentetik kitle simülasyonunun otomatik akışa bağlanması. */
  SENTETIK_KITLE: 'SENTETIK_KITLE',
  /* Vektörel bilgi katmanının panelde gösterilmesi. */
  BILGI_KATMANI: 'BILGI_KATMANI',
});

/** `OZELLIK_YUZDELERI` ayrıştırması: `KIRMIZI_TAKIM=10,BILGI_KATMANI=100` */
export function yuzdeleriCoz(ham) {
  const harita = new Map();
  for (const parca of String(ham || '').split(',')) {
    const [ad, deger] = parca.split('=').map((s) => (s || '').trim());
    if (!ad) continue;
    const n = Number(deger);
    /* ⚠️ BOZUK DEĞER 0 SAYILIYOR (kapalı), 100 değil: yapılandırma hatasının
       güvenli tarafı "özellik açılmadı", "herkese açıldı" değil. */
    harita.set(ad, Number.isFinite(n) && n >= 0 && n <= 100 ? n : 0);
  }
  return harita;
}

/** 0-99 arası kararlı kova. */
export function kova(bayrak, kimlik) {
  const h = createHash('sha256').update(`${bayrak}:${kimlik}`).digest();
  return h.readUInt16BE(0) % 100;
}

/**
 * Bayrak bu kimlik için açık mı.
 *
 * @param {string} bayrak `BAYRAKLAR` içindeki ad.
 * @param {string|null} kimlik Genelde `workspaceId`.
 */
export function bayrakAcik(bayrak, kimlik, { yuzdeler = null } = {}) {
  if (!Object.values(BAYRAKLAR).includes(bayrak)) {
    throw new Error(`Kayıtlı olmayan özellik bayrağı: ${bayrak}`);
  }
  const harita = yuzdeler || yuzdeleriCoz(env.OZELLIK_YUZDELERI);
  const yuzde = harita.get(bayrak) ?? 0;
  if (yuzde <= 0) return false;
  if (yuzde >= 100) return true;
  /* ⚠️ KİMLİK YOKSA KAPALI. Kimliksiz bir çağrıyı rastgele açmak, kademeli
     açılışı anlamsız kılar ve hata ayıklanamaz hâle getirir. */
  if (!kimlik) return false;
  return kova(bayrak, kimlik) < yuzde;
}

/** Panel/operasyon görünürlüğü: hangi bayrak hangi yüzdede. */
export function bayrakDurumu({ yuzdeler = null } = {}) {
  const harita = yuzdeler || yuzdeleriCoz(env.OZELLIK_YUZDELERI);
  return Object.values(BAYRAKLAR).map((b) => ({ bayrak: b, yuzde: harita.get(b) ?? 0 }));
}

export default { bayrakAcik, bayrakDurumu, yuzdeleriCoz, kova, BAYRAKLAR };
