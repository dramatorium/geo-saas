/**
 * SLO VE ERROR BUDGET — "sistem çalışıyor" yerine ölçülebilir hedefler.
 *
 * ⚠️⚠️ HEDEFLER ÖLÇÜMDEN TÜRETİLDİ, UYDURULMADI. 2026-08-21'de üretim verisi
 *    okundu (226 iş, 2026-06-03 → 08-19):
 *      CITATION_SCAN   150 tamam / 11 hata  → %93,2   · uçtan uca p95 2.026 sn
 *      ONBOARDING       27 / 0              → %100    · p95 47 sn
 *      ASSET_GEN        34 / 0              → %100    · p95 23 sn
 *      STUDIO_AI_WRITE   3 / 1              → %75 (n=4, anlamsız)
 *      TOPLAM          214 / 226            → %94,7
 *    Kullanıcının örneğindeki "%99" bugün konsaydı ilk günden ihlal sayılırdı
 *    ve hedef, ekibi yönlendirmek yerine görmezden gelinen bir sayıya dönerdi.
 *
 * ⚠️⚠️ KÜÇÜK ÖRNEKLEMDE ORAN TEK BAŞINA YALAN SÖYLER. 226 işte %94,7 demek,
 *    gerçek oranın %91-97 arasında bir yerde olduğunu bilmek demek. Bu yüzden
 *    her oran SLO'su ürünün kendi metriğinde kullandığı **Wilson %95** aralığıyla
 *    raporlanıyor ve aralık hedefi KESİYORSA "ihlal" ya da "uyumlu" DENMİYOR;
 *    `karar: 'belirsiz'` dönüyor. Ölçüm belirsizken hüküm vermek, bu depoda
 *    tekrar eden en pahalı hata sınıfı.
 *
 * ⚠️ VERİSİ OLMAYAN SLO SİLİNMİYOR, "veri yok" diye duruyor. Silmek, ölçülmeyen
 *    bir alanı görünmez yapardı: dağıtım doğrulaması bugün ölçülemiyor çünkü
 *    üretimde HİÇ dağıtım kaydı yok (ölçüldü: 0 satır). Bu bilginin kendisi
 *    değerli.
 */

import prisma from '../db/prisma.js';
import { wilsonInterval } from '../citation/confidence.js';

/** Varsayılan değerlendirme penceresi. */
export const PENCERE_GUN = 30;

/* İş kapanış durumları.
   ⚠️ `SKIPPED` BAŞARISIZLIK DEĞİL: plan/kota kararıyla üretim yapılmadı, iş
      düzgün bitti. Paydaya da katılmıyor: "yapılmayan iş"in başarı oranını
      ölçmek anlamsız ve oranı yapay olarak şişirirdi. */
const BASARILI = ['COMPLETED'];
const BASARISIZ = ['FAILED', 'PAUSED'];

/**
 * SLO tanımları.
 *
 * ⚠️ Her hedefin yanında ÖLÇÜLEN taban var: hedefin nereden geldiği kaybolursa
 *    bir sonraki tur onu keyfî sanır ve gelişigüzel değiştirir.
 */
export const HEDEFLER = Object.freeze([
  {
    id: 'is-basari-orani',
    baslik: 'İş başarı oranı',
    aciklama: 'Kapanan işlerin kaçı başarıyla bitti (SKIPPED sayılmaz).',
    tur: 'oran',
    hedef: 0.95,
    olculenTaban: '2026-08-21: 214/226 = %94,7 (tüm zaman)',
    gerekce: 'Ölçülen taban %94,7. %99 hedefi ilk günden ihlal üretirdi; %95 ulaşılabilir ve anlamlı bir çıta.',
  },
  {
    id: 'citation-uctan-uca-p95',
    baslik: 'Atıf taraması uçtan uca p95',
    aciklama: 'Kuyruğa girişten bitişe kadar geçen sürenin 95. yüzdeliği.',
    tur: 'sure',
    hedef: 2700, // saniye (45 dakika)
    olculenTaban: '2026-08-21: p95 2.026 sn (~34 dk), medyan 486 sn, en uzun 2.584 sn',
    gerekce: 'Ölçülen p95 2.026 sn. 45 dakika, en uzun gözlemin (2.584 sn) üstünde ve bugünkü performansa makul pay bırakıyor.',
  },
  {
    id: 'is-baslama-p95',
    baslik: 'İşin başlama gecikmesi p95',
    aciklama: 'Kuyruğa girişten worker\'ın işi almasına kadar geçen süre.',
    tur: 'sure',
    hedef: 300, // saniye (5 dakika)
    olculenTaban: 'VERİ YOK: `startedAt` kolonu 2026-08-21\'de eklendi, geçmiş kayıtlarda yok.',
    gerekce: 'Taban ölçülene kadar geçici. İlk 30 günlük veri geldiğinde hedef ölçüme göre düzeltilmeli.',
  },
  {
    id: 'dagitim-dogrulama-p95',
    baslik: 'Dağıtım doğrulama p95',
    aciklama: 'Dağıtımın oluşturulmasından doğrulanmasına kadar geçen süre.',
    tur: 'sure',
    hedef: 3600, // saniye (1 saat)
    olculenTaban: 'VERİ YOK: üretimde HİÇ ContentDeployment kaydı yok (ölçüldü, 0 satır).',
    gerekce: 'Stüdyo dağıtım yolu üretimde henüz hiç koşmadı. Hedef ilk gerçek dağıtımlardan sonra düzeltilmeli.',
  },
]);

/** Süre yüzdeliği (girdi sıralanmış olmak zorunda değil). */
export function yuzdelik(degerler, p) {
  const s = degerler.filter((x) => Number.isFinite(x)).sort((a, b) => a - b);
  if (!s.length) return null;
  /* ⚠️ Doğrusal ara değer: küçük örneklemde "en yakın sıra" yöntemi p95'i
     en büyük gözleme yapıştırıyor ve hedef her zaman ihlal görünüyor. */
  const i = (s.length - 1) * p;
  const alt = Math.floor(i);
  const ust = Math.ceil(i);
  return alt === ust ? s[alt] : s[alt] + (s[ust] - s[alt]) * (i - alt);
}

/**
 * Oran SLO'su + error budget.
 *
 * ⚠️⚠️ KARAR ÜÇ DEĞERLİ: 'uyumlu' | 'ihlal' | 'belirsiz'. Güven aralığı hedefi
 *    kesiyorsa hüküm verilmiyor. İki değerli bir karar, 20 işlik bir haftada
 *    tek bir hatayı "SLO ihlali" ilan eder ve ekibi olmayan bir yangına koşturur.
 */
export function oranDegerlendir({ basarili, toplam, hedef }) {
  if (!toplam) {
    return { veriYok: true, karar: 'veri-yok', toplam: 0 };
  }
  /* ⚠️⚠️ HAM WILSON, `confidenceFromRuns` DEĞİL (2026-08-22 denetim bulgusu).
     `confidenceFromRuns` sınırları `Math.round(low * 100)` ile TAM SAYI YÜZDEYE
     yuvarlıyor (panel skor bandı için doğru); burada `/100` ile geri çevirmek
     yarım puanlık bir hata bırakıyordu ve o hata KARARIN KENDİSİNİ çeviriyordu.
     Ölçüldü (hedef %95, iki yönde de):
       17/20 -> ham üst 0,94763 = İHLAL, yuvarlanmışta 0,95 = "belirsiz"
       67/67 -> ham alt 0,94577 = BELİRSİZ, yuvarlanmışta 0,95 = "uyumlu"
     Birincisi gerçek bir ihlali "veri topla"ya düşürüyor, ikincisi sıfır hatalı
     ama küçük bir örneklemden "özellik geliştirilebilir" yeşil ışığı üretiyor.
     Bu dosyanın başındaki üç değerli karar kuralının tam olarak delindiği yer. */
  const ham = wilsonInterval(basarili, toplam);
  const oran = basarili / toplam;
  const alt = ham.low;
  const ust = ham.high;

  let karar;
  if (alt >= hedef) karar = 'uyumlu';
  else if (ust < hedef) karar = 'ihlal';
  else karar = 'belirsiz';

  /* ERROR BUDGET: hedefin izin verdiği hata sayısı ve ne kadarının yendiği.
     ⚠️ Bütçe İŞ SAYISI cinsinden veriliyor, yüzde değil: "bütçenin %40'ı
        yandı" cümlesi 20 işlik pencerede yanıltıcı; "izin verilen 1, olan 2"
        somut ve tartışılabilir. */
  const izinVerilenHata = (1 - hedef) * toplam;
  const olanHata = toplam - basarili;
  return {
    veriYok: false,
    toplam,
    basarili,
    oran,
    guven: { alt, ust, yontem: 'wilson95' },
    karar,
    butce: {
      izinVerilenHata: Math.round(izinVerilenHata * 100) / 100,
      olanHata,
      kalan: Math.round((izinVerilenHata - olanHata) * 100) / 100,
      tukendi: olanHata > izinVerilenHata,
    },
  };
}

/** Süre SLO'su (p95 hedefi). */
export function sureDegerlendir({ degerler, hedef }) {
  const p95 = yuzdelik(degerler, 0.95);
  if (p95 === null) return { veriYok: true, karar: 'veri-yok', ornek: 0 };
  return {
    veriYok: false,
    ornek: degerler.length,
    p95: Math.round(p95),
    medyan: Math.round(yuzdelik(degerler, 0.5)),
    enYuksek: Math.round(Math.max(...degerler)),
    karar: p95 <= hedef ? 'uyumlu' : 'ihlal',
    /* ⚠️ Süre SLO'sunda "bütçe" hata SAYISI değil, hedefi aşan iş oranı. */
    hedefiAsan: degerler.filter((d) => d > hedef).length,
  };
}

const SANIYE = (a, b) => (new Date(a).getTime() - new Date(b).getTime()) / 1000;

/** Tüm SLO'ları değerlendirir. */
export async function sloDurumu({ gun = PENCERE_GUN, now = Date.now(), db = prisma } = {}) {
  const sinir = new Date(now - gun * 24 * 3600 * 1000);

  const isler = await db.jobQueueTracker.findMany({
    where: { createdAt: { gte: sinir } },
    select: { jobType: true, status: true, createdAt: true, updatedAt: true, startedAt: true },
  });
  const dagitimlar = await db.contentDeployment.findMany({
    where: { createdAt: { gte: sinir } },
    select: { createdAt: true, verifiedAt: true },
  });

  const kapanan = isler.filter((i) => BASARILI.includes(i.status) || BASARISIZ.includes(i.status));
  const basariliSayi = kapanan.filter((i) => BASARILI.includes(i.status)).length;

  const citationSureleri = isler
    .filter((i) => i.jobType === 'CITATION_SCAN' && BASARILI.includes(i.status))
    .map((i) => SANIYE(i.updatedAt, i.createdAt))
    .filter((s) => Number.isFinite(s) && s >= 0);

  const baslamaSureleri = isler
    .filter((i) => i.startedAt)
    .map((i) => SANIYE(i.startedAt, i.createdAt))
    .filter((s) => Number.isFinite(s) && s >= 0);

  const dagitimSureleri = dagitimlar
    .filter((d) => d.verifiedAt)
    .map((d) => SANIYE(d.verifiedAt, d.createdAt))
    .filter((s) => Number.isFinite(s) && s >= 0);

  const olcumler = {
    'is-basari-orani': oranDegerlendir({
      basarili: basariliSayi,
      toplam: kapanan.length,
      hedef: hedefBul('is-basari-orani'),
    }),
    'citation-uctan-uca-p95': sureDegerlendir({ degerler: citationSureleri, hedef: hedefBul('citation-uctan-uca-p95') }),
    'is-baslama-p95': sureDegerlendir({ degerler: baslamaSureleri, hedef: hedefBul('is-baslama-p95') }),
    'dagitim-dogrulama-p95': sureDegerlendir({ degerler: dagitimSureleri, hedef: hedefBul('dagitim-dogrulama-p95') }),
  };

  const satirlar = HEDEFLER.map((h) => ({ ...h, olcum: olcumler[h.id] }));
  const ihlal = satirlar.filter((s) => s.olcum.karar === 'ihlal');
  const belirsiz = satirlar.filter((s) => s.olcum.karar === 'belirsiz');
  const veriYok = satirlar.filter((s) => s.olcum.karar === 'veri-yok');
  const uyumluSayisi = satirlar.length - ihlal.length - belirsiz.length - veriYok.length;

  return {
    pencereGun: gun,
    slolar: satirlar,
    ozet: {
      ihlal: ihlal.length,
      belirsiz: belirsiz.length,
      veriYok: veriYok.length,
      uyumlu: uyumluSayisi,
      /* ⚠️⚠️ ERROR BUDGET KARARI (15. madde). Ekibin ne yapacağını söyleyen tek
         satır. `belirsiz` durumu ÖZELLİKLE "özellik geliştir" demiyor: ölçüm
         hüküm vermeye yetmiyorsa doğru cevap "daha çok veri topla", "hızlan"
         değil. */
      /* ⚠️⚠️ `veriYok` DA "ölçüm yetersiz" (2026-08-22 denetim bulgusu). Karar
         eskiden yalnız `ihlal` ve `belirsiz` sayıyordu; sessiz bir pencerede
         DÖRT SLO da veri-yok olunca hiçbiri sayılmıyor ve pano tertemiz
         "özellik geliştirilebilir" diyordu. Ölçüldü, boş pencere:
           {ihlal:0, belirsiz:0, veriYok:4, uyumlu:0} -> "ozellik-gelistirilebilir"
         Bu, dosyanın hemen üstünde "silmek, ölçülmeyen alanı görünmez yapardı"
         diye reddedilen şeyin karar satırındaki hâli: sıfır ölçümden yeşil ışık
         üretmek. Dördün ikisi (`is-baslama-p95`, `dagitim-dogrulama-p95`) zaten
         yapısal olarak veri-yok, yani senaryo teorik değil.
         ⚠️ `uyumlu > 0` iken veri-yok karara girmiyor: bir SLO gerçekten
            ölçülüp geçmişse, ölçülemeyen kardeşi onu geçersiz kılmamalı;
            o durum `veriYok` sayacında zaten görünüyor. */
      karar: ihlal.length > 0
        ? 'guvenilirlige-don'
        : (belirsiz.length > 0 || (veriYok.length > 0 && uyumluSayisi === 0)
            ? 'olcum-yetersiz'
            : 'ozellik-gelistirilebilir'),
    },
  };
}

function hedefBul(id) {
  const h = HEDEFLER.find((x) => x.id === id);
  if (!h) throw new Error(`slo: bilinmeyen hedef ${id}`);
  return h.hedef;
}

export default { HEDEFLER, PENCERE_GUN, sloDurumu, oranDegerlendir, sureDegerlendir, yuzdelik };
