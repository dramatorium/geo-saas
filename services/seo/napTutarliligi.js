/**
 * YEREL SEO — NAP (ad-adres-telefon) tutarlılığı, saf ve ağsız.
 *
 * ⚠️⚠️ GOOGLE BUSINESS PROFILE ERİŞİMİ YOK ve bu saklanmıyor. Yerel SEO'nun
 *    tamamı GBP'yi okumayı gerektiriyor; elimizde olan, markanın KENDİ
 *    sitesindeki ve bildirdiği profillerdeki bilgi. Sonuç `gbpDenetlendi:
 *    false` diyor; "yerel SEO tamam" demek, denetlenmemiş bir alanı denetlenmiş
 *    göstermek olurdu.
 *
 * ⚠️⚠️ FARK "HATA" DEĞİL "FARK". İki kaynakta farklı telefon olması bir yazım
 *    hatası da olabilir, iki gerçek şube de. Çıktı hangi kaynakta ne yazdığını
 *    gösteriyor; hangisinin doğru olduğuna kullanıcı karar veriyor.
 */

import prisma from '../db/prisma.js';

/** Telefonu karşılaştırılabilir hâle getirir (yalnız rakamlar, baştaki 0/90 düşer). */
export function telefonAnahtari(deger) {
  const rakam = String(deger || '').replace(/\D/g, '');
  if (!rakam) return null;
  return rakam.replace(/^(90|0)/, '');
}

/** Adresi karşılaştırılabilir hâle getirir. */
export function adresAnahtari(deger) {
  return String(deger || '')
    .toLocaleLowerCase('tr')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim() || null;
}

/**
 * Adı karşılaştırılabilir hâle getirir (şirket ekleri düşer).
 *
 * ⚠️⚠️ SIRA ÖNEMLİ: noktalama ÖNCE temizleniyor, şirket eki SONRA atılıyor.
 *    Ters sırada `\b` sınırları `a.ş.` gibi noktalı bir ekte tutmuyor ve ek
 *    "a ş" olarak metinde KALIYOR; ölçüldü, "Lagant Yapı A.Ş." ile
 *    "Lagant Yapı" farklı görünüyordu. Bu, iki kaynağı sahte bir NAP farkı
 *    olarak bildirmek demekti.
 */
const SIRKET_EKLERI = new Set(['a', 'ş', 'as', 'ltd', 'şti', 'sti', 'san', 'tic', 'inc', 'llc', 'ltd\u015fti']);

export function adAnahtari(deger) {
  const kelimeler = String(deger || '')
    .toLocaleLowerCase('tr')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  /* ⚠️ Ekler yalnız SONDAN atılıyor: "San Marino Boya" gibi bir adın başındaki
     "san" şirket eki değil, adın parçası. */
  while (kelimeler.length > 1 && SIRKET_EKLERI.has(kelimeler[kelimeler.length - 1])) {
    kelimeler.pop();
  }
  return kelimeler.join(' ') || null;
}

const NORMALIZE = { ad: adAnahtari, adres: adresAnahtari, telefon: telefonAnahtari };

/**
 * Kaynaklar arasında NAP tutarlılığını ölçer.
 *
 * @param {{kaynaklar: Array<{kaynak, ad?, adres?, telefon?}>}} p
 * @returns {{alanlar, farkVar, eksikAlanlar, gbpDenetlendi, not}}
 */
export function napTutarliligi({ kaynaklar = [] } = {}) {
  const gecerli = kaynaklar.filter((k) => k?.kaynak);
  const alanlar = [];
  const eksikAlanlar = [];

  for (const alan of ['ad', 'adres', 'telefon']) {
    const degerler = gecerli
      .map((k) => ({ kaynak: k.kaynak, ham: k[alan], anahtar: NORMALIZE[alan](k[alan]) }))
      .filter((d) => d.anahtar);

    if (!degerler.length) {
      /* ⚠️ HİÇ DEĞER YOKSA "TUTARLI" DEĞİL "EKSİK". Boş bir alanı tutarlı
         saymak, hiç doldurulmamış bir profili sağlıklı göstermek olurdu. */
      eksikAlanlar.push(alan);
      alanlar.push({ alan, durum: 'EKSIK', degerler: [] });
      continue;
    }
    if (degerler.length === 1) {
      /* ⚠️ TEK KAYNAKTAN TUTARLILIK ÖLÇÜLEMEZ. */
      alanlar.push({ alan, durum: 'TEK_KAYNAK', degerler });
      continue;
    }

    const benzersiz = new Set(degerler.map((d) => d.anahtar));
    alanlar.push({
      alan,
      durum: benzersiz.size === 1 ? 'TUTARLI' : 'FARKLI',
      degerler,
    });
  }

  return {
    kaynakSayisi: gecerli.length,
    alanlar,
    farkVar: alanlar.some((a) => a.durum === 'FARKLI'),
    eksikAlanlar,
    /* ⚠️⚠️ GBP DENETLENMEDİ ve bu her yanıtta yazılı. */
    gbpDenetlendi: false,
    not: 'Google Business Profile erişimi olmadığı için işletme profili denetlenmedi; '
      + 'bu ölçüm yalnız sitenizde ve bildirdiğiniz profillerde yazanları karşılaştırır. '
      + 'Fark bulmak "hata" demek değildir: iki gerçek şube de olabilir.',
  };
}

/**
 * Kiracının kayıtlı kaynaklarından NAP tutarlılığını ölçer.
 *
 * ⚠️ VERİTABANI OKUMASI BURADA, SKILL KATMANINDA DEĞİL. Skill bir sözleşme;
 *    iş yapan katman bu. Nöbetçi (`test/skill-kutuphanesi.test.js`) skill
 *    dosyalarında `prisma.` görmesine izin vermiyor ve haklı.
 */
export async function tenantNapTutarliligi(tenantId, { db = prisma } = {}) {
  if (!tenantId) throw new Error('tenantNapTutarliligi: tenantId zorunlu');
  const [tenant, profil] = await Promise.all([
    db.tenant.findUnique({ where: { id: tenantId } }),
    db.brandProfile.findUnique({ where: { tenantId } }),
  ]);
  return napTutarliligi({
    kaynaklar: [
      { kaynak: 'Marka profili', ad: profil?.legalName, adres: profil?.address, telefon: profil?.phone },
      { kaynak: 'Site kaydı', ad: tenant?.name, adres: tenant?.address, telefon: tenant?.phone },
    ],
  });
}

export default { napTutarliligi, tenantNapTutarliligi, telefonAnahtari, adresAnahtari, adAnahtari };
