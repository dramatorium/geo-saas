/**
 * KENDİ KENDİNİ ONARMA — TEŞHİS ÇEKİRDEĞİ (saf, veritabanısız).
 *
 * ⚠️⚠️⚠️ "SELF-HEALING" BURADA NE DEMEK, NE DEMEK DEĞİL.
 *    DEMEK:       tekrar eden bir arıza örüntüsünü sayılardan tanımak ve
 *                 GÜVENLİ, İÇ, GERİ ALINABİLİR bir düğmeyi çevirmeyi ÖNERMEK.
 *    DEMEK DEĞİL: kodu kendi kendine değiştirmek, PR açmak, dağıtım yapmak.
 *    Bu sınır ürünün kendisi: "yazılım kendini onardı" diye anlatılan şey
 *    çoğu üründe ya hiç olmayan ya da sessizce zarar veren bir şey.
 *
 * ⚠️⚠️ HİÇBİR ÇARE KENDİLİĞİNDEN UYGULANMIYOR. Öneriler mevcut onay
 *    mekanizmasına (`services/agents/onay.js`) gidiyor; insan onaylamadan
 *    hiçbir düğme çevrilmiyor. İkinci bir onay akışı da kurulmadı.
 *
 * ⚠️ TEŞHİS SAF: girdisi sayılmış sinyaller, çıktısı bulgu listesi. Veritabanı
 *    okuması `tarama.js`te. Ayrım, eşiklerin tek başına sınanabilmesi için.
 */

/** Bulgu sınıfları. Her biri BİLİNEN ve TANINABİLİR bir arıza örüntüsü. */
export const BULGULAR = Object.freeze({
  KOTA_BITTI: 'KOTA_BITTI',
  SAGLAYICI_DUSTU: 'SAGLAYICI_DUSTU',
  ZAMAN_ASIMI_ARTTI: 'ZAMAN_ASIMI_ARTTI',
  FIYAT_TABLOSU_EKSIK: 'FIYAT_TABLOSU_EKSIK',
  AJAN_TEKRAR_DUSUYOR: 'AJAN_TEKRAR_DUSUYOR',
});

/** Çare türleri. */
export const CARELER = Object.freeze({
  /* İç, geri alınabilir düğme. Onaydan sonra uygulanabilir. */
  IC_DUGME: 'IC_DUGME',
  /* Yalnız insan yapabilir (yapılandırma, kod, sağlayıcı hesabı). */
  INSAN_ISI: 'INSAN_ISI',
});

/**
 * Eşikler.
 *
 * ⚠️ ORAN VE SAYI BİRLİKTE: yalnız oran bakmak, 2 çağrının 2'si düştüğünde
 *    "sağlayıcı çöktü" dedirtirdi. Yalnız sayı bakmak, 1000 çağrının 20'si
 *    düştüğünde alarm üretirdi. İkisi birden gerekli.
 */
export const ESIKLER = Object.freeze({
  enAzCagri: 10,
  hataOrani: 0.4,
  zamanAsimiOrani: 0.25,
  fiyatsizOrani: 0.5,
  ajanArdisikRet: 3,
});

/** Kota tükenmesini gösteren hata kodları (sağlayıcıdan bağımsız normalize). */
const KOTA_KODLARI = new Set(['http_429', 'insufficient_quota', 'rate_limit_exceeded', 'resource_exhausted']);
const ZAMAN_ASIMI_KODLARI = new Set(['etimedout', 'econnaborted', 'econnreset', 'agent_timeout', 'http_504']);

function bulgu(kod, { saglayici = null, care, baslik, ayrinti, olcum }) {
  return { kod, saglayici, care, baslik, ayrinti, olcum };
}

/**
 * Sayılmış sinyallerden bulgu üretir.
 *
 * @param {{saglayicilar: Array<{saglayici, toplam, basarisiz, kodlar:object, fiyatsiz}>,
 *          ajanlar?: Array<{ajanAdi, ardisikRet}>}} sinyaller
 * @returns {Array} Bulgular, en ciddi önce.
 */
export function teshisEt({ saglayicilar = [], ajanlar = [] } = {}) {
  const bulgular = [];

  for (const s of saglayicilar) {
    const toplam = Number(s?.toplam) || 0;
    /* ⚠️ AZ ÖRNEKTE HÜKÜM YOK. Üç çağrının üçü de düşmüş olabilir ve bu bir
       şey ifade etmez; "veri az" ile "sorun yok" ayrı şeyler ve burada
       bulgu ÜRETMEMEK, "sorun yok" demek DEĞİL. */
    if (toplam < ESIKLER.enAzCagri) continue;

    const kodlar = s?.kodlar && typeof s.kodlar === 'object' ? s.kodlar : {};
    const say = (kume) => Object.entries(kodlar)
      .reduce((t, [k, v]) => (kume.has(String(k).toLowerCase()) ? t + (Number(v) || 0) : t), 0);

    const kota = say(KOTA_KODLARI);
    const zamanAsimi = say(ZAMAN_ASIMI_KODLARI);
    const basarisiz = Number(s?.basarisiz) || 0;

    if (kota > 0 && kota / toplam >= ESIKLER.hataOrani) {
      bulgular.push(bulgu(BULGULAR.KOTA_BITTI, {
        saglayici: s.saglayici,
        care: CARELER.IC_DUGME,
        baslik: `${s.saglayici}: kota ya da hız sınırı doldu`,
        ayrinti: 'Bu sağlayıcıyı geçici olarak devre dışı bırakmak, kalan motorlarla '
          + 'ölçüme devam etmeyi sağlar. ⚠️ Motor seti değişeceği için skorlar önceki '
          + 'ölçümle DOĞRUDAN kıyaslanamaz; kıyas notu buna göre yazılmalı.',
        olcum: { toplam, kota, oran: Number((kota / toplam).toFixed(3)) },
      }));
    } else if (basarisiz / toplam >= ESIKLER.hataOrani) {
      bulgular.push(bulgu(BULGULAR.SAGLAYICI_DUSTU, {
        saglayici: s.saglayici,
        care: CARELER.IC_DUGME,
        baslik: `${s.saglayici}: çağrıların çoğu başarısız`,
        ayrinti: 'Sağlayıcı geçici olarak devre dışı bırakılabilir.',
        olcum: { toplam, basarisiz, oran: Number((basarisiz / toplam).toFixed(3)) },
      }));
    }

    if (zamanAsimi > 0 && zamanAsimi / toplam >= ESIKLER.zamanAsimiOrani) {
      bulgular.push(bulgu(BULGULAR.ZAMAN_ASIMI_ARTTI, {
        saglayici: s.saglayici,
        care: CARELER.INSAN_ISI,
        baslik: `${s.saglayici}: zaman aşımı oranı yükseldi`,
        ayrinti: 'Zaman aşımı süresi ya da eşzamanlılık ayarı gözden geçirilmeli. '
          + 'Bu bir yapılandırma kararı; otomatik değiştirilmiyor.',
        olcum: { toplam, zamanAsimi, oran: Number((zamanAsimi / toplam).toFixed(3)) },
      }));
    }

    const fiyatsiz = Number(s?.fiyatsiz) || 0;
    if (fiyatsiz / toplam >= ESIKLER.fiyatsizOrani) {
      bulgular.push(bulgu(BULGULAR.FIYAT_TABLOSU_EKSIK, {
        saglayici: s.saglayici,
        care: CARELER.INSAN_ISI,
        baslik: `${s.saglayici}: çağrıların maliyeti hesaplanamıyor`,
        ayrinti: 'Kullanılan modelin fiyatı `LLM_FIYAT_TABLOSU` içinde yok. '
          + 'Bütçe tavanı bu sağlayıcı için ÖLÇÜLEMEZ durumda; tavan aşılsa bile görünmez.',
        olcum: { toplam, fiyatsiz, oran: Number((fiyatsiz / toplam).toFixed(3)) },
      }));
    }
  }

  for (const a of ajanlar) {
    const ardisik = Number(a?.ardisikRet) || 0;
    if (ardisik < ESIKLER.ajanArdisikRet) continue;
    bulgular.push(bulgu(BULGULAR.AJAN_TEKRAR_DUSUYOR, {
      care: CARELER.IC_DUGME,
      baslik: `${a.ajanAdi}: art arda ${ardisik} koşum başarısız`,
      ayrinti: 'Ajan durdurma anahtarı çevrilerek kaçak döngü kesilebilir. '
        + 'Kök neden ayrıca incelenmeli; durdurma bir onarım değil, bir fren.',
      olcum: { ardisikRet: ardisik },
    }));
  }

  /* ⚠️ İÇ DÜĞME ÖNERİLERİ ÖNE: kullanıcı önce yapabileceği şeyi görsün. */
  const sira = { [CARELER.IC_DUGME]: 0, [CARELER.INSAN_ISI]: 1 };
  bulgular.sort((x, y) => (sira[x.care] - sira[y.care]) || x.kod.localeCompare(y.kod));
  return bulgular;
}

export default { teshisEt, BULGULAR, CARELER, ESIKLER };
