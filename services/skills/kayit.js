/**
 * SKILL KAYIT DEFTERİ — aranabilir, sürümlü, ajana atanabilir.
 *
 * ⚠️⚠️ TEK KAYIT, İKİNCİ LİSTE YOK. Panel, API ve ajan atamaları hep buradan
 *    okuyor. İkinci bir liste, "hangi skill'ler var" sorusunun iki farklı
 *    cevabı olması demekti.
 *
 * ⚠️⚠️ AÇILIŞTA DOĞRULANIYOR. Bozuk bir skill (şeması geçersiz, kalite kuralı
 *    yazılmamış, uygulaması yokken eksiği belirtilmemiş) ilk isteği beklemeden
 *    patlıyor.
 *
 * ⚠️⚠️ ÖRNEKLER GİRDİ ŞEMASINA GÖRE DOĞRULANIYOR. Şemaya uymayan bir örnek,
 *    kullanıcıya ÇALIŞMAYAN bir kullanım gösterir; bu, dokümantasyonun en
 *    sinsi yalanı çünkü kimse test etmez.
 */

import { skillDogrula, skillGorunumu, ALANLAR } from './sozlesme.js';
import { semaDogrula } from '../agents/sema.js';
import { SEO_SKILLERI } from './seo.js';
import { ICERIK_SKILLERI } from './icerik.js';
import { SOSYAL_SKILLERI } from './sosyal.js';
import { URETIM_SKILLERI } from './uretim.js';
import { AppError } from '../../middleware/errorHandler.js';

const TUMU = [...SEO_SKILLERI, ...ICERIK_SKILLERI, ...SOSYAL_SKILLERI, ...URETIM_SKILLERI];

/**
 * Bir skill listesini doğrular.
 *
 * ⚠️⚠️ DIŞA AÇIK, ÇÜNKÜ AÇILIŞTA KOŞAN BİR KONTROL TEST EDİLEMEZ. Modül
 *    yüklenirken atılan bir hata, nöbetçinin gözlemleyebileceği bir şey değil;
 *    mutasyon turunda "örnek doğrulaması kaldırıldı" mutasyonu tam bu yüzden
 *    KAÇTI. Aynı fonksiyon hem açılışta hem testte çağrılıyor.
 */
export function kayitlariDogrula(skiller) {
  const adlar = new Set();
  for (const s of skiller) {
    skillDogrula(s);
    /* ⚠️ ÇİFT AD SESSİZ GEÇMİYOR: ikinci kayıt birincisini gölgeler ve
       hangisinin koştuğu belirsizleşir. */
    if (adlar.has(s.ad)) throw new Error(`Skill adı iki kez kayıtlı: ${s.ad}`);
    adlar.add(s.ad);

    for (const [i, o] of s.ornekler.entries()) {
      const r = semaDogrula(s.girdiSemasi, o?.girdi);
      if (!r.gecerli) {
        throw new Error(`${s.ad}: ${i}. örnek girdi şemasına uymuyor -> ${r.hatalar.join('; ')}`);
      }
    }
  }
  return skiller;
}

/* Açılış doğrulaması: bozuk kayıt ilk isteği beklemeden patlasın. */
kayitlariDogrula(TUMU);

export const SKILLER = Object.freeze(TUMU.map((s) => Object.freeze(s)));

/** Ada göre skill (iç kullanım; `uygulama` taşır). */
export function skillAl(ad, { kayit = SKILLER } = {}) {
  const s = kayit.find((x) => x.ad === ad);
  if (!s) throw new AppError(`Bilinmeyen skill: ${ad}`, 404, { code: 'SKILL_UNKNOWN' });
  return s;
}

/**
 * Aranabilir liste.
 *
 * ⚠️ `uygulandi` süzgeci VARSAYILAN OLARAK KAPALI: uygulanmamış skill'leri
 *    gizlemek, katalogda ne olduğunu ve ne olmadığını görünmez yapardı.
 */
export function skilleriAra({ q = '', alan = null, yalnizUygulanan = false } = {}) {
  const arama = String(q || '').toLocaleLowerCase('tr').trim();
  return SKILLER
    .filter((s) => (!alan || s.alan === alan))
    .filter((s) => (!yalnizUygulanan || typeof s.uygulama === 'function'))
    .filter((s) => {
      if (!arama) return true;
      const havuz = `${s.ad} ${s.amac} ${s.alan}`.toLocaleLowerCase('tr');
      return havuz.includes(arama);
    })
    .map(skillGorunumu)
    .sort((a, b) => a.ad.localeCompare(b.ad, 'tr'));
}

/** Katalog özeti: kaçı gerçekten çalışıyor. */
export function skillOzeti() {
  const uygulanan = SKILLER.filter((s) => typeof s.uygulama === 'function').length;
  return {
    toplam: SKILLER.length,
    uygulanan,
    /* ⚠️ EKSİK SAYISI GİZLENMİYOR: katalogda adı geçen ama çalışmayan yetenek
       sayısı, ürünün kendisi hakkında dürüst bir sayıdır. */
    uygulanmayan: SKILLER.length - uygulanan,
    alanlar: ALANLAR.map((a) => ({
      alan: a,
      toplam: SKILLER.filter((s) => s.alan === a).length,
      uygulanan: SKILLER.filter((s) => s.alan === a && typeof s.uygulama === 'function').length,
    })),
  };
}

/**
 * Skill'i çalıştırır.
 *
 * ⚠️⚠️ GİRDİ ŞEMADAN GEÇMEDEN ÇALIŞMIYOR ve ÇIKTI DA DOĞRULANIYOR. Şemayı
 *    beyan edip denetlememek, olmayan bir güvence vermek olurdu (aynı karar
 *    ajan koşumunda da verildi).
 *
 * ⚠️⚠️ UYGULANMAMIŞ SKILL SESSİZCE BOŞ DÖNMÜYOR, 501 veriyor ve eksiğini
 *    söylüyor. Boş sonuç, çalışan ama sonuç bulamayan bir skill'le karışırdı.
 */
export async function skillCalistir(ad, girdi = {}, { kayit = SKILLER } = {}) {
  /* ⚠️ `kayit` ENJEKTE EDİLEBİLİR: sözleşmeyi ihlal eden bir çıktı üretecek
     gerçek bir skill yok (hepsi açık seçim yapıyor) ve olmamalı da; ama çıktı
     kapısının GERÇEKTEN çalıştığı sınanabilmeli. Mutasyon turunda o kapıyı
     kaldıran sürüm bu yüzden kaçmıştı. */
  const s = skillAl(ad, { kayit });
  if (typeof s.uygulama !== 'function') {
    throw new AppError(`Bu yetenek henüz hazır değil: ${s.eksik}`, 501, {
      code: 'SKILL_NOT_IMPLEMENTED', skill: s.ad, eksik: s.eksik,
    });
  }

  const g = semaDogrula(s.girdiSemasi, girdi);
  if (!g.gecerli) {
    throw new AppError(`Girdi şemaya uymuyor: ${g.hatalar.join('; ')}`, 400, {
      code: 'SKILL_INPUT_INVALID', hatalar: g.hatalar,
    });
  }

  const sonuc = await s.uygulama(girdi);

  const c = semaDogrula(s.ciktiSemasi, sonuc);
  if (!c.gecerli) {
    /* ⚠️ ÇIKTI UYMUYORSA SONUÇ DÖNDÜRÜLMÜYOR. Sözleşmeye uymayan bir çıktıyı
       geçirmek, tüketicinin ona güvenip karar vermesi demek. */
    throw new AppError('Yetenek sözleşmesine uymayan bir sonuç üretti.', 502, {
      code: 'SKILL_OUTPUT_INVALID', skill: s.ad, hatalar: c.hatalar,
    });
  }
  return { skill: s.ad, surum: s.surum, sonuc };
}

export default { SKILLER, skillAl, skilleriAra, skillOzeti, skillCalistir, kayitlariDogrula };
