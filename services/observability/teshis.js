/**
 * OPERATÖR TEŞHİSİ — "SQL yazmadan neyin bozulduğunu gör".
 *
 * ⚠️⚠️ NEDEN VAR. Admin panosunda bugüne kadar SAYAÇLAR vardı (`dataHealth`:
 *    kaç stale rezervasyon, kaç süresi dolmuş davet) ama operatörün gerçekten
 *    sorduğu dört soru cevapsızdı:
 *      · Bu ölçüm neden başarısız oldu?
 *      · Hangi sağlayıcı hata verdi?
 *      · Hangi rezervasyon açık kaldı?
 *      · Hangi dağıtım takılı bekliyor?
 *    Bu dosya o dördünü kayıttan okuyor. Veri zaten vardı; eksik olan onu
 *    birleştirip gösteren yüzeydi.
 *
 * ⚠️⚠️ HER SATIR İZLEM KİMLİĞİ TAŞIYOR. Teşhisin asıl kazancı burada: panelde
 *    "bu iş patladı" satırını görüp kimliği log'a taşıyabilmek. Kimlik olmadan
 *    operatör yine dosya taramasına düşüyor.
 *
 * ⚠️ BU MODÜL YAZMIYOR, YALNIZ OKUYOR. Teşhis yüzeyinin yan etkisi olmamalı;
 *    bir olayın ortasında "bakayım" demek durumu değiştirmemeli.
 */

import prisma from '../db/prisma.js';
/* ⚠️ 2026-08-28: `logger` KULLANILIYORDU ama IMPORT EDİLMEMİŞTİ. `sayHata`
   gövdesi `logger.warn` çağırıyor; sayım sorgusu düşünce ReferenceError
   fırlıyor, `Promise.all` reddediyor ve admin teşhis ucu 500 veriyordu.
   Yani "sayı bilinmiyorsa null dön" savunmasının kendisi, tam da
   devreye girmesi gereken anda ucu düşürüyordu. */
import logger from '../logger.js';
import { frenliSaglayicilar } from '../citation/saglayiciFreni.js';
import { ALL_ENGINES } from '../citation/engines/index.js';
import { summarizeMetricCoverage } from '../citation/measurement.js';
import { kiyaslanabilirMi } from '../citation/protokol.js';

/** Açık sayılma eşiği: bu kadar saatten uzun RESERVED kalan rezervasyon sızmış. */
export const ACIK_REZERVASYON_SAAT = 6;

/** Dağıtım bu kadar saatten uzun ara durumda kalırsa takılı sayılır. */
export const TAKILI_DAGITIM_SAAT = 2;

/* ⚠️ ARA DURUMLAR: `PENDING` henüz gönderilmedi, `DELIVERED` gönderildi ama
   canlı doğrulanmadı, `LIVE` canlı ama doğrulama beklemiyor.
   `VERIFIED`/`FAILED`/`ROLLED_BACK`/`CANCELLED` terminaldir, takılamaz. */
const ARA_DAGITIM_DURUMLARI = ['PENDING', 'DELIVERED'];

/** Başarısız/duraklatılmış işler, izlem kimliğiyle. */
export async function basarisizIsler({ limit = 20, db = prisma } = {}) {
  const satirlar = await db.jobQueueTracker.findMany({
    where: { status: { in: ['FAILED', 'PAUSED'] } },
    orderBy: { updatedAt: 'desc' },
    take: Math.min(Math.max(Number(limit) || 20, 1), 100),
    select: {
      id: true, jobType: true, status: true, context: true, errorLog: true,
      skipCode: true, skipReason: true, tenantId: true, workspaceId: true,
      izlemId: true, createdAt: true, updatedAt: true,
    },
  });
  return satirlar.map((s) => ({
    ...s,
    /* ⚠️ Hata metni KISALTILIYOR ama SİLİNMİYOR: panelde yığın izi basmak hem
       okunmaz hem sızıntı yüzeyi; ilk satır teşhis için yeterli, tamamı log'da. */
    hataOzeti: s.errorLog ? String(s.errorLog).split('\n')[0].slice(0, 200) : null,
  }));
}

/** Sızmış (uzun süredir RESERVED) kullanım rezervasyonları. */
export async function acikRezervasyonlar({ saat = ACIK_REZERVASYON_SAAT, limit = 20, now = Date.now(), db = prisma } = {}) {
  const sinir = new Date(now - saat * 3600 * 1000);
  const satirlar = await db.usageReservation.findMany({
    where: { status: 'RESERVED', createdAt: { lt: sinir } },
    orderBy: { createdAt: 'asc' },
    take: Math.min(Math.max(Number(limit) || 20, 1), 100),
    select: {
      id: true, workspaceId: true, tenantId: true, operation: true, periodKey: true,
      amount: true, reason: true, createdAt: true, jobTrackerId: true, queueJobId: true,
      consumeFailedAt: true, consumeFailReason: true,
    },
  });
  return satirlar.map((s) => ({
    ...s,
    yasSaat: Math.floor((now - new Date(s.createdAt).getTime()) / 3600000),
    /* ⚠️ `consumeFailedAt` DOLU olan rezervasyon "sızmış" değil BORÇLU: ürün
       çıktı ama kullanım yazılamadı. İkisi farklı arıza ve farklı müdahale
       istiyor (biri bırakılır, öteki settlePendingConsumptions ile kapatılır). */
    tur: s.consumeFailedAt ? 'borclu' : 'sizmis',
  }));
}

/**
 * Son ölçümlerde HANGİ MOTOR kaç kez hata verdi.
 *
 * ⚠️⚠️ BU, "SKOR NEDEN DÜŞTÜ" SORUSUNUN İLK DURAĞI. Bu depoda ölçülmüş olay
 *    (2026-06-17): OpenAI kotası bitti, motor seti daraldı, skor %38'den %20'ye
 *    indi ve GERÇEK gerileme sanıldı. Kayıt o bilgiyi `selfMentions.coverage`
 *    içinde tutuyordu ama hiçbir ekran göstermiyordu.
 */
export async function motorArizalari({ gun = 7, limit = 100, now = Date.now(), db = prisma } = {}) {
  const sinir = new Date(now - gun * 24 * 3600 * 1000);
  const metrikler = await db.citationMetric.findMany({
    where: { scannedAt: { gte: sinir } },
    orderBy: { scannedAt: 'desc' },
    take: Math.min(Math.max(Number(limit) || 100, 1), 500),
    select: { id: true, tenantId: true, score: true, scannedAt: true, selfMentions: true },
  });

  /* ⚠️ `Object.create(null)`: anahtarlar motor kimliğinden geliyor ve düz bir
     nesnede `__proto__` adlı bir kimlik `Object.prototype`i döndürürdü. Bugün
     kimlikler iç kayıt defterinden geliyor, yani erişilemez; bedelsiz kapanan
     bir yüzeyi açık bırakmanın gerekçesi yok. */
  const motorlar = Object.create(null);
  let eksikKapsam = 0;
  for (const m of metrikler) {
    /* ⚠️⚠️ HAM `coverage` DEĞİL, SERTLEŞTİRİLMİŞ OKUYUCU (2026-08-22 bulgusu).
       Burası `kapsam.failedEngines` içindeki girdileri NESNE sanıyordu
       (`basarisiz?.id`) ve DİZE biçimini (`['openai']`) sessizce düşürüyordu.
       Ölçüldü: `failedEngines: ['openai']` olan bir kayıtta çıktı kendi
       kendisiyle çelişiyordu, "1 eksik kapsamlı ölçüm var, 0 arızalı motor
       var", ve `kotaSuphesi` false kalıyordu. Yani bu fonksiyonun VARLIK
       SEBEBİ olan sinyal (2026-06-17 kota olayı) tam da o biçimde kayboluyordu.
       `summarizeMetricCoverage` iki biçimi de normalize ediyor ve dışarıya
       `failedEngines: string[]` + hata metnini `engines[].error` içinde
       veriyor; ikinci kazancı, 08-17 öncesi kayıtların koşulsuz `complete:true`
       yalanına da düşmemek. */
    const kapsam = summarizeMetricCoverage(m);
    if (!kapsam) continue;
    if (kapsam.complete === false) eksikKapsam += 1;
    const hataMetni = new Map(
      (Array.isArray(kapsam.engines) ? kapsam.engines : []).map((e) => [e.id, e.error])
    );
    for (const id of Array.isArray(kapsam.failedEngines) ? kapsam.failedEngines : []) {
      if (typeof id !== 'string' || !id) continue;
      const hata = hataMetni.get(id) || null;
      const kayit = motorlar[id] || (motorlar[id] = { motor: id, adet: 0, sonHata: null, sonOlcum: null, kotaSuphesi: false });
      kayit.adet += 1;
      if (!kayit.sonHata && hata) {
        kayit.sonHata = String(hata).slice(0, 200);
        kayit.sonOlcum = m.id;
      }
      /* ⚠️ Kota/oran-sınırı ÖZEL OLARAK işaretleniyor: operatörün müdahalesi
         farklı (anahtar/kota yenile), ve bu depodaki en pahalı yanlış teşhisin
         kaynağı tam olarak bu sınıftı. */
      if (/quota|rate.?limit|too many|\b429\b|insufficient/i.test(hata || '')) {
        kayit.kotaSuphesi = true;
      }
    }
  }
  return {
    incelenenOlcum: metrikler.length,
    eksikKapsamliOlcum: eksikKapsam,
    motorlar: Object.values(motorlar).sort((a, b) => b.adet - a.adet),
  };
}

/** Ara durumda takılı kalmış dağıtımlar. */
export async function takiliDagitimlar({ saat = TAKILI_DAGITIM_SAAT, limit = 20, now = Date.now(), db = prisma } = {}) {
  const sinir = new Date(now - saat * 3600 * 1000);
  const satirlar = await db.contentDeployment.findMany({
    where: { state: { in: ARA_DAGITIM_DURUMLARI }, createdAt: { lt: sinir } },
    orderBy: { createdAt: 'asc' },
    take: Math.min(Math.max(Number(limit) || 20, 1), 100),
    select: {
      id: true, tenantId: true, state: true, connectorType: true, targetId: true,
      documentId: true, revisionId: true, createdAt: true, deliveredAt: true,
      failureReason: true, idempotencyKey: true,
    },
  });
  return satirlar.map((s) => ({
    ...s,
    yasSaat: Math.floor((now - new Date(s.createdAt).getTime()) / 3600000),
  }));
}

/** Dört sorunun cevabını tek çağrıda toplar. */
export async function teshisOzeti({ now = Date.now(), db = prisma } = {}) {
  /* ⚠️ FRENLİ SAĞLAYICILAR DA GÖSTERİLİYOR. Fren sessizce çalışırsa operatör
     "skor neden düştü" sorusunda motor setinin daraldığını görür ama SEBEBİNİ
     göremez; frenin kendisi görünür olmadan teşhis yarım kalır. */
  const saglayicilar = [...new Set(ALL_ENGINES.map((e) => e.provider || e.id))];
  const rezSinir = new Date(now - ACIK_REZERVASYON_SAAT * 3600 * 1000);
  const dagSinir = new Date(now - TAKILI_DAGITIM_SAAT * 3600 * 1000);
  /* ⚠️⚠️ ÖZET SAYAÇLARI AYRI `count()` SORGULARINDAN (2026-08-22 bulgusu).
     Eskiden `ozet.basarisizIs` gibi alanlar KIRPILMIŞ listenin `.length`'iydi
     (`take: 20`). Ölçüldü: 500 FAILED iş varken özet 20 diyordu. Kitlesel arıza
     anında operatör 20 ile 20.000'i ayırt edemiyor, yani "SQL yazmadan neyin
     bozulduğunu gör" yüzeyi tam da işe yarayacağı anda yanlış büyüklük veriyor.
     Listeler kırpılmaya devam ediyor (pano onları basıyor); sayı artık gerçek. */
  /* ⚠️⚠️ SAYIM DÜŞERSE `null`, `0` DEĞİL (2026-08-22 ikinci tur denetimi).
     İlk hâli `() => 0` idi ve hatayı loglamadan yutuyordu: `count()` timeout
     alırsa (yani 20.000 başarısız iş varken, tam da timeout'a en yatkın anda)
     panel `0` diyor ve `kirpildi: false` ile "her şey görünüyor" iddiasında
     bulunuyordu. Yanlış büyüklükten beteri, TERS YÖNDE yanlış büyüklük.
     Düzeltmenin kendi gerekçesi "operatör 20 ile 20.000'i ayırt edemiyor" idi;
     sıfır, ölçülmemişin yerine geçemez. */
  const sayHata = (tablo) => (err) => {
    logger.warn('[teshis] sayım sorgusu başarısız; sayı "bilinmiyor" olarak dönüyor', {
      tablo, error: err?.message,
    });
    return null;
  };
  const [isler, rezervasyonlar, motor, dagitimlar, frenli,
    isSayisi, rezSayisi, borcSayisi, dagSayisi] = await Promise.all([
    basarisizIsler({ db }),
    acikRezervasyonlar({ now, db }),
    motorArizalari({ now, db }),
    takiliDagitimlar({ now, db }),
    frenliSaglayicilar(saglayicilar).catch(() => []),
    db.jobQueueTracker.count({ where: { status: { in: ['FAILED', 'PAUSED'] } } }).catch(sayHata('jobQueueTracker')),
    /* ⚠️⚠️ `sayHata(...)` ÇAĞRILARAK geçiliyor (2026-08-28 bulgusu). Eskiden
       burada `.catch(sayHata)` yazılıydı: curry'nin DIŞ katmanı `err` ile
       çağrılıyor ve geriye `null` değil bir FONKSİYON dönüyordu. Sonucu iki
       katmanda birden yanlıştı: `JSON.stringify` fonksiyonu atladığı için
       `ozet.acikRezervasyon` alanı yanıttan TAMAMEN kayboluyor, `kirpik()` de
       `null` görmediği için `liste.length < fonksiyon` (NaN kıyası, hep false)
       hesaplayıp `kirpildi: false` diyordu. Yukarıdaki notun ("sıfır,
       ölçülmemişin yerine geçemez") tam tersi: alan hiç yok, iddia yerinde.
       ⚠️ İki `usageReservation` sayımının etiketi AYRI: logda "hangi sayım
          düştü" sorusu ancak böyle cevaplanıyor. */
    db.usageReservation.count({ where: { status: 'RESERVED', createdAt: { lt: rezSinir } } })
      .catch(sayHata('usageReservation:acik')),
    db.usageReservation.count({
      where: { status: 'RESERVED', createdAt: { lt: rezSinir }, consumeFailedAt: { not: null } },
    }).catch(sayHata('usageReservation:borclu')),
    db.contentDeployment.count({
      where: { state: { in: ARA_DAGITIM_DURUMLARI }, createdAt: { lt: dagSinir } },
    }).catch(sayHata('contentDeployment')),
  ]);
  /* ⚠️ Liste kırpıldıysa panel bunu SÖYLESİN: "20 satır gösteriliyor, 500 var"
     ile "20 satır var" aynı ekranda aynı görünmemeli. */
  /* ⚠️ Sayı bilinmiyorsa (null) `kirpildi` de BİLİNMİYOR: `false` demek
     "her şey görünüyor" iddiası olurdu ve o iddia ölçülmedi. */
  const kirpik = (liste, sayi) => (sayi === null ? null : liste.length < sayi);
  const bayraklar = [
    kirpik(isler, isSayisi), kirpik(rezervasyonlar, rezSayisi), kirpik(dagitimlar, dagSayisi),
  ];
  const kirpildi = bayraklar.some((b) => b === true)
    ? true
    : (bayraklar.some((b) => b === null) ? null : false);
  return {
    basarisizIsler: isler,
    acikRezervasyonlar: rezervasyonlar,
    motorArizalari: motor,
    takiliDagitimlar: dagitimlar,
    frenliSaglayicilar: frenli,
    ozet: {
      frenliSaglayici: frenli.length,
      basarisizIs: isSayisi,
      acikRezervasyon: rezSayisi,
      borcluRezervasyon: borcSayisi,
      /* ⚠️ Motor sayısı KIRPILMIYOR: `motorlar` benzersiz motor listesi, en
         fazla kayıtlı motor sayısı kadar olabilir. Ama incelenen ÖLÇÜM sayısı
         tavanlı, o yüzden ayrı alanda görünür kalıyor. */
      arizaliMotor: motor.motorlar.length,
      incelenenOlcum: motor.incelenenOlcum,
      kotaSuphesi: motor.motorlar.some((m) => m.kotaSuphesi),
      takiliDagitim: dagSayisi,
      kirpildi,
      gosterilenSatir: {
        basarisizIs: isler.length,
        acikRezervasyon: rezervasyonlar.length,
        takiliDagitim: dagitimlar.length,
      },
    },
  };
}

/**
 * TEK ölçümün künyesi: neden bu skor çıktı.
 *
 * ⚠️ Bu, müşteri "dünkü ölçümüm neden böyle" dediğinde bakılacak yer. Motor
 *    seti, tamamlayan/başarısız motorlar ve ölçüm protokolü künyesi bir arada.
 */
export async function olcumAcikla(metricId, { db = prisma } = {}) {
  const m = await db.citationMetric.findUnique({
    where: { id: metricId },
    select: {
      id: true, tenantId: true, score: true, scannedAt: true,
      protokol: true, protokolSurumu: true, selfMentions: true,
    },
  });
  if (!m) return null;
  /* ⚠️ Bir ÖNCEKİ ölçüm: kıyaslanabilirlik sorusu ancak iki künyeyle sorulur.
     Aynı tenant, bu ölçümden önceki en yeni kayıt. */
  const onceki = await db.citationMetric.findFirst({
    where: { tenantId: m.tenantId, scannedAt: { lt: m.scannedAt } },
    orderBy: { scannedAt: 'desc' },
    select: { id: true, scannedAt: true, score: true, protokol: true },
  });
  /* ⚠️⚠️ HAM `coverage` OKUMAK BU DEPODA 7 KEZ PARA/İTİBAR KAYBETTİRDİ
     (2026-08-22 bulgusu, sınıfın 8. çıkışı). 2026-08-17 öncesi yazılmış her
     `CitationMetric` kaydında `coverage.complete` KOŞULSUZ `true` ve
     `enabledEngines`/`failedEngines` alanları hiç yok. Ham okuyunca 8 motorun
     7'si kotadan düşmüş bir taramada operatöre "kapsam tam, hiçbir motor
     patlamamış" deniyordu, üstelik tam da "müşteri neden böyle diye sorunca
     bakılacak yer" diye tarif edilen yüzeyde.
     `summarizeMetricCoverage` bu kayıtları eski türetmeye düşürüyor ve
     `failedEngines`i tek biçime (`string[]`) indiriyor; admin API'si artık
     bazen dize bazen nesne dizisi döndürmüyor. */
  const kapsam = summarizeMetricCoverage(m) || {};
  const ham = (m?.selfMentions?.coverage && typeof m.selfMentions.coverage === 'object')
    ? m.selfMentions.coverage : {};
  return {
    id: m.id,
    tenantId: m.tenantId,
    score: m.score,
    scannedAt: m.scannedAt,
    kapsam: {
      /* ⚠️⚠️ KAPSAM KAYDEDİLMEMİŞSE HÜKÜM YOK (2026-08-22 ikinci tur denetimi).
         `summarizeMetricCoverage`e geçmek yetmedi: 08-17 öncesi kayıtlarda o
         fonksiyon ESKİ TÜRETMEYE düşüyor ve `complete: true` diyor, çünkü
         türetme yalnız `selfMentions.engines`e (yani TAMAMLAYAN motorlara)
         bakıyor. Ölçüldü: 8 motorun 7'si kotadan düşmüş bir kayıtta hâlâ
         `tam: true`. Bayrak eklendi ama KARAR ALANI yeşil kaldı, yani bu
         dosyanın kendi kuralı ("bilmediğimizi yeşil saymıyoruz") uygulanmamıştı.
         Artık `tam` yalnız kapsam GERÇEKTEN kaydedilmişse hüküm veriyor. */
      tam: (Array.isArray(ham.enabledEngines) && ham.enabledEngines.length > 0)
        ? (kapsam.complete ?? null)
        : null,
      etkinMotorlar: kapsam.configuredEngines || [],
      tamamlayanMotorlar: kapsam.completedEngines || [],
      basarisizMotorlar: kapsam.failedEngines || [],
      /* Hata METİNLERİ ayrı alanda: `basarisizMotorlar` dize dizisi kalmalı. */
      motorHatalari: (Array.isArray(kapsam.engines) ? kapsam.engines : [])
        .filter((e) => e && e.error)
        .map((e) => ({ motor: e.id, hata: String(e.error).slice(0, 200) })),
      /* ⚠️ Bunlar türetilemeyen, yalnız kaydın kendi yazdığı alanlar; eski
         kayıtta `null` kalmaları doğru (uydurulmuyor). */
      tekrar: ham.runsPerQuery ?? null,
      paketTavani: ham.planRunsPerQuery ?? null,
      paketDaraltti: ham.narrowedByPlan ?? null,
      /* ⚠️⚠️ "TAM" HÜKMÜ NE KADAR GÜVENİLİR. 2026-08-17 öncesi kayıtlarda
         `enabledEngines` HİÇ yazılmamış ve `complete` koşulsuz `true` idi;
         o kayıtlar için `tam: true` bir ölçüm değil, eski yazıcının sabiti.
         Bu bayrak olmadan operatör ikisini ayırt edemiyor. `dbSagligi`deki
         `yorumlanabilir` ile aynı desen: bilmediğimizi yeşil saymamak. */
      kapsamKaydedilmis: Array.isArray(ham.enabledEngines) && ham.enabledEngines.length > 0,
    },
    guven: m?.selfMentions?.confidence || null,
    /* ⚠️ Künye 08-21 öncesi kayıtlarda YOK (`protokolSurumu` 0). `null` dönmek,
       "künye vardı ama boş" ile "hiç künye yok"u karıştırırdı; sürüm de
       veriliyor ki fark görünsün. */
    protokol: m.protokol || null,
    protokolSurumu: m.protokolSurumu ?? 0,
    /* ⚠️⚠️ KIYASLANABİLİRLİK BURADA CEVAPLANIYOR (2026-08-22 ikinci tur
       denetimi). `kiyaslanabilirMi` yazılmış, test edilmiş ve ÜRETİMDE HİÇ
       ÇAĞRILMIYORDU. Aynı commit serisi `migration-lint` için tam bu gerekçeyi
       yazıyor: "Yalnız elle çalıştırılan bir denetim, pratikte olmayan bir
       denetimdir." Kural oraya uygulanıp CI'ya bağlandı, buraya uygulanmadı.
       Bu yüzey "müşteri dünkü ölçümüm neden böyle dediğinde bakılacak yer";
       kıyaslanabilirlik sorusunun sorulacağı tek doğal yer burası. */
    kiyaslanabilirlik: onceki ? kiyaslanabilirMi(onceki.protokol, m.protokol) : null,
    oncekiOlcum: onceki ? { id: onceki.id, scannedAt: onceki.scannedAt, score: onceki.score } : null,
  };
}

export default {
  basarisizIsler,
  acikRezervasyonlar,
  motorArizalari,
  takiliDagitimlar,
  teshisOzeti,
  olcumAcikla,
  ACIK_REZERVASYON_SAAT,
  TAKILI_DAGITIM_SAAT,
};
