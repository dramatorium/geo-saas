/**
 * SOSYAL PLATFORM KAYIT DEFTERİ — sürümlü kurallar, saf ve ağsız.
 *
 * ⚠️⚠️ HİÇBİR PLATFORM "BAĞLI" DEĞİL ve bu kayıt bunu açıkça söylüyor.
 *    `baglanti: 'YOK'` her platformda sabit: bugün ne OAuth uygulaması ne de
 *    erişim jetonu var. Görev tanımının değişmez maddesi: "Çalışmayan veya
 *    yalnız planlanmış bir entegrasyonu aktifmiş gibi gösterme."
 *
 * ⚠️⚠️ REDDIT VE HACKER NEWS KALICI OLARAK ELLE YAYIN. Bu bir eksiklik değil,
 *    ürün kararı ve görev tanımında yazılı: "Reddit hesabından otomatik
 *    gönderim yapma. Kullanıcı kendi hesabından paylaşmalı." Her iki toplulukta
 *    otomatik gönderim topluluk kurallarını ihlal eder ve markayı yakar.
 *    OAuth gelse bile bu ikisi `otomatikYayin: false` kalacak.
 *
 * ⚠️ KURALLAR SÜRÜMLÜ: platform kuralları değişiyor ve bir taslak HANGİ kural
 *    sürümüne göre denetlendiğini taşımak zorunda; yoksa altı ay önce "uygun"
 *    denmiş bir taslak bugünkü kurallarla uygun sanılır.
 */

export const BAGLANTI = Object.freeze({
  /** Ne OAuth uygulaması ne jeton var. Bugün hepsi bu. */
  YOK: 'YOK',
  /** Yapılandırılmış ama doğrulanmamış. */
  YAPILANDIRILDI: 'YAPILANDIRILDI',
  /** Canlı olarak doğrulanmış. */
  DOGRULANDI: 'DOGRULANDI',
});

/**
 * Platformlar.
 *
 * `otomatikYayin: false` = bu platforma BİZ gönderemeyiz, kullanıcı kendi
 * hesabından paylaşır. `null` alanlar "bilinmiyor" değil "sınır yok" demek.
 */
export const PLATFORMLAR = Object.freeze({
  reddit: Object.freeze({
    ad: 'reddit',
    etiket: 'Reddit',
    kuralSurumu: 1,
    /* ⚠️ KALICI. Gerekçe dosya başında. */
    otomatikYayin: false,
    otomatikYayinGerekcesi: 'Topluluk kuralları otomatik gönderimi yasaklıyor; kullanıcı kendi hesabından paylaşır.',
    baglanti: BAGLANTI.YOK,
    enFazlaKarakter: 40000,
    enFazlaBaglanti: 1,
    /* Kendi sitesine bağlantı oranı tavanı (0-1). Reddit'te öz-tanıtım
       topluluk kuralıyla sınırlı ve aşılması ban sebebi. */
    ozTanitimTavani: 0.1,
    aciklamaZorunlu: true,
    aciklamaMetni: 'Markayla ilişkinizi açıkça belirtin (örn. "kurucusuyum").',
  }),
  hackernews: Object.freeze({
    ad: 'hackernews',
    etiket: 'Hacker News',
    kuralSurumu: 1,
    otomatikYayin: false,
    otomatikYayinGerekcesi: 'HN yönergeleri otomatik gönderimi ve oy manipülasyonunu yasaklıyor; kullanıcı kendi hesabından paylaşır.',
    baglanti: BAGLANTI.YOK,
    enFazlaKarakter: 80,
    enFazlaBaglanti: 1,
    ozTanitimTavani: 0.2,
    aciklamaZorunlu: true,
    aciklamaMetni: 'Show HN gönderilerinde ürünle ilişkinizi ilk yorumda belirtin.',
  }),
  x: Object.freeze({
    ad: 'x',
    etiket: 'X',
    kuralSurumu: 1,
    /* ⚠️ Teknik olarak mümkün AMA bugün bağlantı YOK; yayın yolu yazılmadı. */
    otomatikYayin: true,
    otomatikYayinGerekcesi: null,
    baglanti: BAGLANTI.YOK,
    enFazlaKarakter: 280,
    enFazlaBaglanti: 1,
    ozTanitimTavani: null,
    aciklamaZorunlu: false,
    aciklamaMetni: null,
  }),
  linkedin: Object.freeze({
    ad: 'linkedin',
    etiket: 'LinkedIn',
    kuralSurumu: 1,
    otomatikYayin: true,
    otomatikYayinGerekcesi: null,
    baglanti: BAGLANTI.YOK,
    enFazlaKarakter: 3000,
    enFazlaBaglanti: 3,
    ozTanitimTavani: null,
    aciklamaZorunlu: false,
    aciklamaMetni: null,
  }),
});

export const PLATFORM_ADLARI = Object.freeze(Object.keys(PLATFORMLAR));

/** Platformu getirir; bilinmeyen ad sessizce geçmiyor. */
export function platformAl(ad) {
  const p = PLATFORMLAR[ad];
  if (!p) throw new Error(`Bilinmeyen platform: ${ad}`);
  return p;
}

/**
 * Bu platforma BİZ gönderebilir miyiz.
 *
 * ⚠️⚠️ İKİ KOŞUL BİRDEN: platform otomatik yayına izin vermeli VE bağlantı
 *    doğrulanmış olmalı. Bugün ikincisi hiçbir platformda sağlanmıyor, yani
 *    fonksiyon her yerde `false` dönüyor. Tek koşula indirmek, OAuth eklendiği
 *    gün Reddit'e de gönderim açardı.
 */
export function yayinlanabilirMi(ad) {
  const p = platformAl(ad);
  return p.otomatikYayin === true && p.baglanti === BAGLANTI.DOGRULANDI;
}

export default { PLATFORMLAR, PLATFORM_ADLARI, platformAl, yayinlanabilirMi, BAGLANTI };
