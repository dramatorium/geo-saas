/**
 * AJAN GİRDİ/ÇIKTI SÖZLEŞMESİ — küçük, tam ve dürüst bir şekil doğrulayıcı.
 *
 * ⚠️⚠️ NEDEN "JSON Schema" DEĞİL. Depoda ajv gibi bir doğrulayıcı yok ve JSON
 *    Schema'nın yarısını elle yazmak, DESTEKLENMEYEN anahtarları SESSİZCE yok
 *    sayan bir doğrulayıcı üretirdi: `format`, `pattern`, `oneOf` yazan biri
 *    doğrulandığını sanır, oysa hiçbiri çalışmaz. Sessizce çalışmayan bir
 *    güvenlik kontrolü, hiç olmayandan kötüdür. Bu yüzden burada KÜÇÜK ama
 *    TAMAMI UYGULANAN bir şekil dili var; tanımadığı bir kural görürse
 *    yok saymıyor, HATA veriyor.
 *
 * ⚠️⚠️ BEYAZ LİSTE: şemada olmayan alan girdide DE olamaz. Fazladan alanı
 *    geçirmek, bir gün eklenecek gizli bir alanın modele sessizce gitmesi
 *    demekti (bu depoda RAG beslemesinde aynı karar verildi).
 *
 * ⚠️ ŞEMA SÜSLEME DEĞİL: `ajaniKosur` girdiyi koşumdan ÖNCE, çıktıyı koşumdan
 *    SONRA bu doğrulayıcıdan geçiriyor. Geçmeyen girdi koşumu hiç başlatmıyor
 *    (para yakmıyor); geçmeyen çıktı koşumu DEGRADED yapıyor.
 */

/** Şemada kullanılabilecek tipler. Tanınmayan tip HATA verir, yok sayılmaz. */
export const TIPLER = Object.freeze(['metin', 'sayi', 'tamsayi', 'mantik', 'dizi', 'nesne']);

/** Bir alan tanımında kullanılabilecek kurallar. */
const KURALLAR = Object.freeze(['tur', 'zorunlu', 'enAz', 'enFazla', 'secenekler', 'eleman']);

/**
 * Şemanın kendisini doğrular. Bozuk şema, açılışta patlamalı.
 *
 * ⚠️ Şemayı doğrulamak, veriyi doğrulamak kadar önemli: tanınmayan bir kural
 *    ("pattern" gibi) yazan kişi doğrulama olduğunu sanır.
 */
export function semayiDogrula(sema, yol = 'sema') {
  if (!sema || typeof sema !== 'object' || Array.isArray(sema)) {
    throw new Error(`${yol}: şema bir nesne olmalı`);
  }
  for (const [alan, kural] of Object.entries(sema)) {
    if (!kural || typeof kural !== 'object' || Array.isArray(kural)) {
      throw new Error(`${yol}.${alan}: alan tanımı bir nesne olmalı`);
    }
    if (!TIPLER.includes(kural.tur)) {
      throw new Error(`${yol}.${alan}: bilinmeyen tip "${kural.tur}" (izinli: ${TIPLER.join(', ')})`);
    }
    for (const k of Object.keys(kural)) {
      if (!KURALLAR.includes(k)) {
        throw new Error(`${yol}.${alan}: bilinmeyen kural "${k}" — sessizce yok sayılmasın diye reddediliyor`);
      }
    }
    if (kural.secenekler !== undefined && !Array.isArray(kural.secenekler)) {
      throw new Error(`${yol}.${alan}: secenekler bir dizi olmalı`);
    }
    if (kural.eleman !== undefined) {
      if (kural.tur !== 'dizi') throw new Error(`${yol}.${alan}: "eleman" yalnız dizi tipinde kullanılır`);
      if (!TIPLER.includes(kural.eleman)) throw new Error(`${yol}.${alan}: bilinmeyen eleman tipi "${kural.eleman}"`);
    }
  }
  return sema;
}

function tipUyuyor(tur, deger) {
  if (tur === 'metin') return typeof deger === 'string';
  if (tur === 'sayi') return typeof deger === 'number' && Number.isFinite(deger);
  if (tur === 'tamsayi') return Number.isInteger(deger);
  if (tur === 'mantik') return typeof deger === 'boolean';
  if (tur === 'dizi') return Array.isArray(deger);
  if (tur === 'nesne') return deger !== null && typeof deger === 'object' && !Array.isArray(deger);
  return false;
}

function olcu(tur, deger) {
  if (tur === 'metin') return deger.length;
  if (tur === 'dizi') return deger.length;
  if (tur === 'sayi' || tur === 'tamsayi') return deger;
  return null;
}

/**
 * Değeri şemaya göre doğrular.
 *
 * @returns {{gecerli: boolean, hatalar: string[]}}
 */
export function semaDogrula(sema, deger) {
  const hatalar = [];
  if (deger === null || deger === undefined) deger = {};
  if (typeof deger !== 'object' || Array.isArray(deger)) {
    return { gecerli: false, hatalar: ['girdi bir nesne olmalı'] };
  }

  /* ⚠️ FAZLADAN ALAN REDDEDİLİYOR (beyaz liste). Sessizce geçirmek, yarın
     eklenecek bir alanın hiç denetlenmeden modele gitmesi demekti. */
  for (const alan of Object.keys(deger)) {
    if (!sema[alan]) hatalar.push(`bilinmeyen alan: ${alan}`);
  }

  for (const [alan, kural] of Object.entries(sema)) {
    const v = deger[alan];
    if (v === undefined || v === null) {
      if (kural.zorunlu) hatalar.push(`${alan}: zorunlu alan eksik`);
      continue;
    }
    if (!tipUyuyor(kural.tur, v)) {
      hatalar.push(`${alan}: ${kural.tur} bekleniyordu, ${Array.isArray(v) ? 'dizi' : typeof v} geldi`);
      continue;
    }
    const m = olcu(kural.tur, v);
    if (m !== null && Number.isInteger(kural.enAz) && m < kural.enAz) {
      hatalar.push(`${alan}: en az ${kural.enAz} olmalı (${m})`);
    }
    if (m !== null && Number.isInteger(kural.enFazla) && m > kural.enFazla) {
      hatalar.push(`${alan}: en fazla ${kural.enFazla} olmalı (${m})`);
    }
    if (Array.isArray(kural.secenekler) && !kural.secenekler.includes(v)) {
      hatalar.push(`${alan}: izinli değerler ${kural.secenekler.join(', ')}`);
    }
    if (kural.tur === 'dizi' && kural.eleman) {
      for (let i = 0; i < v.length; i += 1) {
        if (!tipUyuyor(kural.eleman, v[i])) hatalar.push(`${alan}[${i}]: ${kural.eleman} bekleniyordu`);
      }
    }
  }

  return { gecerli: hatalar.length === 0, hatalar };
}

export default { semaDogrula, semayiDogrula, TIPLER };
