/**
 * ARIZA ENJEKSİYONU DÜZENEĞİ — idempotency'yi iddia etmek yerine KANITLAMAK için.
 *
 * ⚠️⚠️ NEDEN VAR. Bu depoda idempotency garantileri GERÇEKTEN var: koşullu
 *    `updateMany` geçişleri, `Serializable` işlemler, veritabanı seviyesinde
 *    `@unique` idempotency anahtarları (`ContentDeployment`, `WpDeploymentReceipt`,
 *    `Payment.providerRef`, `UsageReservation.jobTrackerId`). Eksik olan şey
 *    garantiler değil, KANIT: hiçbiri arıza altında sınanmamıştı. Kullanıcının
 *    koyduğu çıta buydu — "yalnız kod incelemesiyle değil, fault-injection
 *    testleriyle kanıtla".
 *
 * ⚠️⚠️ BU DÜZENEK `$transaction` GERİ ALMASINA BAĞIMLI. `test/helpers/fakePrisma.js`
 *    08-21'e kadar geri alma YAPMIYORDU; o hâliyle işlem ortasında patlatmak,
 *    gerçek Postgres'in geri alacağı yazımları KALICI sayardı ve ürün kodu doğru
 *    olduğu hâlde "çift kayıt" raporlardı. Yani düzenek, olmayan bir hatayı
 *    kanıtlardı. Geri alma önce eklendi, bu dosya sonra yazıldı.
 *
 * Kullanım:
 *   const enj = arizaEnjektoru(prisma);
 *   await herNoktadaPatlat({ enj, hazirla, calistir, dogrula });
 */

/** Enjekte edilen arıza; gerçek altyapı hatasından ayırt edilebilsin diye kendi sınıfı var. */
export class EnjekteArıza extends Error {
  constructor(nokta) {
    super(`enjekte edilen arıza: ${nokta}`);
    this.name = 'EnjekteArıza';
    this.enjekte = true;
    this.nokta = nokta;
  }
}

const SARILAN_METOTLAR = [
  'create', 'findUnique', 'findFirst', 'findMany', 'update', 'updateMany',
  'upsert', 'delete', 'deleteMany', 'count', 'groupBy',
];

/**
 * Sahte Prisma'nın her tablo çağrısını sayar ve istenen sırada patlatır.
 *
 * ⚠️ YALNIZ YAZMA ÇAĞRILARINDA PATLATMAK YETMEZ, okuma çağrıları da sayılıyor:
 *    gerçek dünyada süreç herhangi bir `await`te ölür, "yazmadan hemen önce"
 *    diye bir imtiyaz yoktur. Okuma sonrası ölüm, oku-değiştir-yaz yarışını
 *    tetikleyen tam noktadır.
 */
export function arizaEnjektoru(fake) {
  let hedef = null;
  let sayac = 0;
  const izler = [];

  for (const [tabloAdi, tablo] of Object.entries(fake)) {
    if (!tablo || typeof tablo !== 'object' || tabloAdi.startsWith('__') || tabloAdi.startsWith('$')) continue;
    for (const metot of SARILAN_METOTLAR) {
      if (typeof tablo[metot] !== 'function' || tablo.__ariza) continue;
      const orijinal = tablo[metot].bind(tablo);
      tablo[metot] = async (...args) => {
        sayac += 1;
        const nokta = `${tabloAdi}.${metot}#${sayac}`;
        izler.push(nokta);
        if (hedef !== null && sayac === hedef) throw new EnjekteArıza(nokta);
        return orijinal(...args);
      };
    }
    Object.defineProperty(tablo, '__ariza', { value: true, enumerable: false, configurable: true });
  }

  return {
    /** `n`inci veritabanı çağrısında patlat (`null` = patlatma). */
    patlat(n) { hedef = n; },
    /** Sayacı ve iz kaydını sıfırla. */
    sifirla() { sayac = 0; hedef = null; izler.length = 0; },
    /** Şu ana kadarki çağrı sayısı. */
    get cagriSayisi() { return sayac; },
    /** Çağrı izleri (hata mesajlarında hangi noktada patladığını göstermek için). */
    get izler() { return izler.slice(); },
  };
}

/**
 * Bir iş akışını HER veritabanı çağrısında ayrı ayrı patlatır, sonra yeniden
 * çalıştırır ve değişmezleri doğrular.
 *
 * Her tur şu senaryoyu canlandırıyor: worker işi yaparken öldü (BullMQ işi
 * `attempts` ile yeniden deniyor), aynı iş baştan koştu.
 *
 * @param {object}   o
 * @param {object}   o.enj        `arizaEnjektoru()` çıktısı
 * @param {Function} o.hazirla    her turdan önce temiz durum kurar (async olabilir)
 * @param {Function} o.calistir   sınanan iş akışı (async)
 * @param {Function} o.dogrula    `(tur) => void` — değişmezleri sınar, ihlalde fırlatır
 * @param {number}   [o.enFazla]  güvenlik tavanı (sonsuz döngü olmasın)
 * @returns {Promise<{turlar:number, patlayan:number, temiz:number}>}
 */
export async function herNoktadaPatlat({ enj, hazirla, calistir, dogrula, enFazla = 60 }) {
  /* 1) Önce ARIZASIZ bir tur: kaç veritabanı çağrısı olduğunu öğren.
     ⚠️ Bu sayı sabit varsayılmıyor; iş akışı değişince tur sayısı kendiliğinden
        değişsin diye ölçülüyor. Elle yazılan bir sayı eskir ve yeni eklenen
        çağrılar hiç sınanmadan kalır. */
  enj.sifirla();
  await hazirla();
  await calistir();
  const toplamCagri = Math.min(enj.cagriSayisi, enFazla);
  if (toplamCagri === 0) throw new Error('herNoktadaPatlat: iş akışı hiç veritabanı çağrısı yapmadı');

  let patlayan = 0;
  let temiz = 0;
  for (let n = 1; n <= toplamCagri; n += 1) {
    enj.sifirla();
    await hazirla();

    /* 2) n'inci çağrıda öl. */
    enj.patlat(n);
    let nokta = null;
    try {
      await calistir();
      temiz += 1; // o çağrıya hiç ulaşılmadı (dallanma) — sorun değil
    } catch (err) {
      if (!err?.enjekte) throw err; // gerçek hata: yut ma, göster
      patlayan += 1;
      nokta = err.nokta;
    }

    /* 3) BullMQ yeniden denemesi: aynı iş baştan koşuyor. */
    enj.patlat(null);
    await calistir();

    /* 4) Değişmezler hâlâ geçerli mi? */
    try {
      await dogrula({ n, nokta });
    } catch (err) {
      err.message = `[arıza noktası ${nokta || `#${n} (ulaşılmadı)`}] ${err.message}`;
      throw err;
    }
  }
  return { turlar: toplamCagri, patlayan, temiz };
}

export default { arizaEnjektoru, herNoktadaPatlat, EnjekteArıza };
