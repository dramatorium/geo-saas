/**
 * SİTE YAPISI — öksüz sayfa, çıkmaz sayfa ve derinlik (saf, ağsız).
 *
 * ⚠️⚠️ SAF VE AĞSIZ, BİLEREK. Girdi: sayfa listesi ve her sayfanın iç
 *    bağlantıları. Sayfaları ÇEKEN katman zaten var (`technicalCrawl`), onun
 *    içine gömmek bu matematiği tek başına sınanamaz yapardı.
 *
 * ⚠️⚠️ "ÖKSÜZ" İDDİASI TARAMA KAPSAMINA BAĞLI ve bu saklanmıyor. Tarama 12
 *    sayfayla sınırlı; bir sayfaya yalnız taranmayan bir sayfadan bağlantı
 *    varsa "öksüz" görünür ama değildir. Sonuç `kapsamTam` alanıyla bu sınırı
 *    açıkça söylüyor. Aksi hâlde kullanıcı var olmayan bir sorunu düzeltmeye
 *    çalışırdı.
 *
 * ⚠️ BAŞLANGIÇ SAYFASI ÖKSÜZ SAYILMIYOR: ana sayfaya iç bağlantı olmaması
 *    normaldir; onu bulgu olarak göstermek her sitede sahte bir uyarı üretirdi.
 */

/** Karşılaştırma için adresi sadeleştirir (şema, www, sondaki eğik çizgi). */
export function adresAnahtari(url) {
  try {
    const u = new URL(url);
    const yol = u.pathname.replace(/\/+$/, '') || '/';
    return `${u.hostname.replace(/^www\./, '').toLowerCase()}${yol}`;
  } catch { return null; }
}

/**
 * Sayfa grafiğini çözümler.
 *
 * @param {{sayfalar: Array<{url, links?: string[]}>, baslangic?: string}} p
 * @returns {{oksuzler, cikmazlar, derinlikler, ulasilamayan, kapsamTam, not}}
 */
export function siteYapisi({ sayfalar = [], baslangic = null } = {}) {
  const dugumler = new Map();
  for (const s of sayfalar) {
    const k = adresAnahtari(s?.url);
    if (!k) continue;
    dugumler.set(k, { url: s.url, anahtar: k, cikan: new Set(), gelen: new Set() });
  }

  for (const s of sayfalar) {
    const k = adresAnahtari(s?.url);
    if (!k || !dugumler.has(k)) continue;
    for (const l of (Array.isArray(s.links) ? s.links : [])) {
      const h = adresAnahtari(l);
      /* ⚠️ TARAMA DIŞI HEDEF SAYILMIYOR: taranmamış bir sayfaya giden bağlantı
         grafiğin bir kenarı değil; onu saymak "derinlik" sayısını bozardı. */
      if (!h || h === k || !dugumler.has(h)) continue;
      dugumler.get(k).cikan.add(h);
      dugumler.get(h).gelen.add(k);
    }
  }

  const kokAnahtar = baslangic ? adresAnahtari(baslangic) : null;

  /* Genişlik-öncelikli derinlik. Kök yoksa derinlik hesaplanmıyor ve bu
     söyleniyor; uydurma bir kök seçmek yanlış derinlik üretirdi. */
  const derinlik = new Map();
  const ulasilamayan = [];
  if (kokAnahtar && dugumler.has(kokAnahtar)) {
    derinlik.set(kokAnahtar, 0);
    const kuyruk = [kokAnahtar];
    while (kuyruk.length) {
      const a = kuyruk.shift();
      for (const b of dugumler.get(a).cikan) {
        if (derinlik.has(b)) continue;
        derinlik.set(b, derinlik.get(a) + 1);
        kuyruk.push(b);
      }
    }
    for (const [k, d] of dugumler) {
      if (!derinlik.has(k)) ulasilamayan.push(d.url);
    }
  }

  const oksuzler = [];
  const cikmazlar = [];
  for (const [k, d] of dugumler) {
    /* ⚠️ Kök sayfa öksüz sayılmıyor (gerekçe dosya başında). */
    if (!d.gelen.size && k !== kokAnahtar) oksuzler.push(d.url);
    if (!d.cikan.size) cikmazlar.push(d.url);
  }

  return {
    sayfaSayisi: dugumler.size,
    oksuzler,
    cikmazlar,
    ulasilamayan,
    derinlikler: [...derinlik.entries()].map(([k, d]) => ({ url: dugumler.get(k).url, derinlik: d })),
    /* ⚠️⚠️ KAPSAM SINIRI AÇIKÇA BİLDİRİLİYOR. Tarama sınırlıysa "öksüz" iddiası
       kesin değildir ve kullanıcı var olmayan bir sorunu düzeltmemeli. */
    kapsamTam: Boolean(kokAnahtar && dugumler.has(kokAnahtar)),
    not: kokAnahtar && dugumler.has(kokAnahtar)
      ? 'Bulgular yalnız TARANAN sayfalar arasındaki bağlantılara dayanır; taranmayan bir sayfadan gelen bağlantı görünmez.'
      : 'Başlangıç sayfası taranmadığı için derinlik ve erişilebilirlik hesaplanmadı; "öksüz" bulgusu bu yüzden kesin değildir.',
  };
}

export default { siteYapisi, adresAnahtari };
