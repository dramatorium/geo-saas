/**
 * KAPASİTE MODELİ — "kaç müşteri taşır?" sorusunun cevabı tahmin olmasın.
 *
 * ⚠️⚠️ MODEL SABİTLERİ İÇERİ AKTARILIYOR, KOPYALANMIYOR. Sorgu tavanı, tekrar
 *    sayısı ve motor listesi ürünün kendi modüllerinden okunuyor; biri
 *    değişince model KENDİLİĞİNDEN güncelleniyor. Elle kopyalansaydı model
 *    sessizce eskiyip yanlış kapasite sayısı üretirdi ve bu, kapasite
 *    modelinin en tehlikeli arıza biçimi: kimse yanlış olduğunu fark etmez.
 *
 * ⚠️⚠️ SÜRELER ÜRETİMDEN GELİYOR, VARSAYILMIYOR. Bir taramanın ne kadar
 *    sürdüğü sağlayıcı gecikmesine bağlı ve tahmin edilemez; `JobQueueTracker`
 *    içindeki gerçek süreler okunuyor.
 *
 * ⚠️ MODEL BİR ÜST SINIR VERİR, GARANTİ DEĞİL. Sağlayıcı yavaşlaması, kota
 *    bitmesi ve yeniden denemeler gerçek hızı DÜŞÜRÜR. Rakamlar "en iyi hâlde
 *    bu kadar" diye okunmalı.
 */

import prisma from '../db/prisma.js';
import { ALL_ENGINES, getEnabledEngines } from '../citation/engines/index.js';
import { VARSAYILAN_TEKRAR } from '../queue/processors/citationScannerProcessor.js';
import { MAX_QUERIES } from '../citation/queryGenerator.js';
import { ESZAMANLILIK } from '../../config/kuyrukEszamanlilik.js';

/**
 * Bir taramada sorulan en fazla ÜRETİLEN sorgu.
 *
 * ⚠️⚠️ ARTIK KOPYA DEĞİL (2026-08-22 denetim bulgusu): `queryGenerator`ın kendi
 *    `MAX_QUERIES` sabitinden okunuyor. Eskiden `5` elle yazılıydı, yani bu
 *    dosyanın başındaki "sabitler kopyalanmıyor" iddiası doğru değildi.
 * ⚠️⚠️ BU TAVAN GERÇEK BİR TAVAN DEĞİL, ALT SINIR. `sanitizeQueries` üretilen
 *    listeyi 5'e kırpıyor, ama hemen ardından `mergeActiveBoostQueries` en yeni
 *    3 boost'un hedef sorgularını KIRPMASIZ ekliyor (yalnız tekilleştiriyor).
 *    Yani gerçek çağrı hacmi bundan yüksek olabilir ve model kapasiteyi
 *    OLDUĞUNDAN İYİ gösterir. Raporda ayrıca işaretleniyor.
 */
export const SORGU_TAVANI = MAX_QUERIES;

/**
 * Atıf kuyruğunun eş zamanlılığı.
 * ⚠️ Bu sayı ÜRÜNÜN FRENİ: aynı anda en fazla bu kadar tarama koşuyor.
 * ⚠️ `config/kuyrukEszamanlilik.js`ten okunuyor; `worker.js` de oradan okuyor,
 *    yani ikisi ayrışamaz (2026-08-22'ye kadar elle kopyaydı).
 */
export const ATIF_ESZAMANLILIK = ESZAMANLILIK.CITATION_SCAN;

/**
 * Süre yüzdeliklerinin hüküm verebilmesi için asgari örneklem.
 *
 * ⚠️⚠️ NEDEN VAR (2026-08-22 ikinci tur denetimi). `startedAt` kolonu
 *    08-21'de eklendi, yani 30 günlük pencerede damgalı kayıt bugün yaklaşık
 *    BİR GÜNLÜK. `p95` o avuç dolusu satırdan çıkıyor ve `gunlukTavan.kotumser`
 *    -> `binTenant.birikmeGun` zinciri doğrudan ona dayanıyor.
 *    Aynı depoda `slo.js` küçük örneklemde hüküm vermeyi REDDEDİYOR ("ölçüm
 *    belirsizken hüküm vermek, bu depoda tekrar eden en pahalı hata sınıfı").
 *    Kapasite modelinde böyle bir kapı yoktu: `ornek: 3` ile de `ornek: 300`
 *    ile de aynı kesinlikte "1000 tenant = 2,8 gün birikme" cümlesi
 *    üretiliyordu ve o cümle yatırım kararına giriyor.
 * ⚠️ 20 keyfî değil: p95'in en büyük gözleme yapışmaması için gereken en küçük
 *    makul örneklem (`slo.js` doğrusal ara değer notuyla aynı gerekçe).
 */
export const ASGARI_ORNEK = 20;

/**
 * Bir taramanın sağlayıcı maliyeti ve ŞERİT yapısı.
 *
 * ⚠️⚠️ ŞERİT KAVRAMI BURADA KRİTİK. Tarama sağlayıcı bazında paralel, şerit
 *    İÇİ sıralı (`runBrandScan`). Yani taramanın süresi motor sayısına değil,
 *    EN KALABALIK ŞERİDE bağlı. Bugün `ai_overview`, `ai_mode` ve `copilot`
 *    üçü de SerpApi: o şerit tek başına diğerlerinin üç katı çağrı taşıyor ve
 *    taramanın süresini o belirliyor. Motor eklerken sorulacak soru "kaç motor
 *    oldu" değil, "hangi şeride bindi".
 */
/* ⚠️⚠️ VARSAYILAN `getEnabledEngines()`, `ALL_ENGINES` DEĞİL (2026-08-22 denetim
   bulgusu). Tarama ETKİN motorlarla koşuyor: anahtarı olmayan ve
   `CITATION_ENGINES` izin listesi dışındaki motorlar eleniyor. Model 8 motoru
   varsayarken `CITATION_ENGINES=gemini,openai` ayarlıysa gerçek tarama 2 motorla
   koşuyor ve `/api/admin/kapasite` hâlâ "serpapi dar boğazı" raporluyordu, yani
   var olmayan bir dar boğaza yatırım önerebilirdi.
   ⚠️ Kayıtlı motor listesi kaybolmuyor: rapor `kayitliMotorSayisi` ile ikisini
      birlikte veriyor ki "neden 2 motor" sorusu cevapsız kalmasın. */
export function taramaMaliyeti({ motorlar = null, sorgu = SORGU_TAVANI, tekrar = VARSAYILAN_TEKRAR } = {}) {
  const secili = motorlar || (typeof getEnabledEngines === 'function' ? getEnabledEngines() : ALL_ENGINES);
  return taramaMaliyetiHesapla({ motorlar: secili, sorgu, tekrar });
}

function taramaMaliyetiHesapla({ motorlar, sorgu, tekrar }) {
  const motorBasina = sorgu * tekrar;
  const seritler = {};
  for (const m of motorlar) {
    const s = m.provider || m.id;
    seritler[s] = (seritler[s] || 0) + 1;
  }
  const seritCagrilari = Object.fromEntries(
    Object.entries(seritler).map(([s, adet]) => [s, adet * motorBasina]),
  );
  const enUzunSerit = Object.entries(seritCagrilari).sort((a, b) => b[1] - a[1])[0] || [null, 0];

  return {
    sorgu,
    /* ⚠️ Sorgu tavanı GERÇEK bir tavan değil: aktif boost'ların hedef sorguları
       `mergeActiveBoostQueries` ile KIRPMASIZ ekleniyor. Model bu yüzden bir
       ALT SINIR; rapor bunu açıkça söylüyor. */
    sorguTavaniKesinMi: false,
    tekrar,
    motorSayisi: motorlar.length,
    /** Kayıtlı (ama bu yapılandırmada etkin olmayabilen) motor sayısı. */
    kayitliMotorSayisi: ALL_ENGINES.length,
    /** Toplam sağlayıcı çağrısı: sorgu × tekrar × motor. */
    saglayiciCagrisi: motorBasina * motorlar.length,
    motorBasinaCagri: motorBasina,
    seritler: seritCagrilari,
    /** Süreyi belirleyen şerit (en çok sıralı çağrı taşıyan). */
    darBogazSerit: enUzunSerit[0],
    darBogazCagri: enUzunSerit[1],
  };
}

/** Üretimden gerçek tarama sürelerini okur (saniye). */
export async function olculenSureler({ gun = 30, now = Date.now(), db = prisma } = {}) {
  const sinir = new Date(now - gun * 24 * 3600 * 1000);
  const isler = await db.jobQueueTracker.findMany({
    where: { jobType: 'CITATION_SCAN', status: 'COMPLETED', createdAt: { gte: sinir } },
    select: { createdAt: true, updatedAt: true, startedAt: true },
  });
  /* ⚠️⚠️ `updatedAt - startedAt`, `- createdAt` DEĞİL (2026-08-22 denetim
     bulgusu). `createdAt` kuyruğa GİRİŞ anı; farkı almak KUYRUK BEKLEMESİNİ de
     içeriyor. Şema yorumu bunu birebir söylüyor: "ikisinin farkı uçtan uca süre
     ve içinde kuyruk beklemesi ile çalışma süresi birbirine karışıyor."
     Model bu değeri "bir taramanın HİZMET süresi" sanıp 86400'e bölüyordu, yani:
       kuyruk birikince fark büyür -> model DAHA DÜŞÜK kapasite raporlar
       -> birikme tahmini daha da şişer.
     Model kendi ölçtüğü yükün fonksiyonu oluyordu ve tam da işe yarayacağı anda
     (yük altında) yanlış cevap veriyordu. Doğru kolon (`startedAt`) zaten var ve
     `slo.js` onu kullanıyordu.
     ⚠️ `startedAt` boş olan kayıtlar örneklemden DÜŞÜYOR (kolon 08-21'de
        eklendi, geçmiş kayıtlarda yok) ve kaç tanesinin düştüğü raporlanıyor:
        sessizce daraltılmış bir örneklem, yanlış güven verirdi. */
  const damgasiz = isler.filter((i) => !i.startedAt).length;
  const sureler = isler
    .filter((i) => i.startedAt)
    .map((i) => (new Date(i.updatedAt).getTime() - new Date(i.startedAt).getTime()) / 1000)
    .filter((s) => Number.isFinite(s) && s > 0)
    .sort((a, b) => a - b);
  if (!sureler.length) {
    return { ornek: 0, damgasiz, yeterliMi: false, medyan: null, p95: null, enUzun: null, olcum: 'calisma-suresi' };
  }
  const q = (p) => {
    const i = (sureler.length - 1) * p;
    const alt = Math.floor(i);
    const ust = Math.ceil(i);
    return alt === ust ? sureler[alt] : sureler[alt] + (sureler[ust] - sureler[alt]) * (i - alt);
  };
  return {
    ornek: sureler.length,
    /** `startedAt` taşımadığı için düşen kayıt (08-21 öncesi). */
    damgasiz,
    /** ⚠️ Yüzdelikler hüküm verecek kadar örneklem var mı (bkz. ASGARI_ORNEK). */
    yeterliMi: sureler.length >= ASGARI_ORNEK,
    medyan: Math.round(q(0.5)),
    p95: Math.round(q(0.95)),
    enUzun: Math.round(sureler[sureler.length - 1]),
    /** ⚠️ Ölçülen şey ÇALIŞMA süresi; kuyruk beklemesi dahil DEĞİL. */
    olcum: 'calisma-suresi',
  };
}

/**
 * Günlük tarama tavanı: eş zamanlılık ve süreye göre.
 *
 * ⚠️ İKİ SAYI VERİLİYOR (iyimser/kötümser), tek sayı DEĞİL. Medyanla hesaplanan
 *    tavan "her şey yolunda giderse", p95'le hesaplanan "sağlayıcı yavaşken".
 *    Aradaki fark 4 kata çıkabiliyor; tek sayı vermek o belirsizliği gizlerdi.
 */
export function gunlukTavan({ sureSn, eszamanlilik = ATIF_ESZAMANLILIK }) {
  if (!sureSn || sureSn <= 0) return null;
  /* ⚠️⚠️ `Math.floor` SIFIR ÜRETEBİLİYOR (2026-08-22 denetim bulgusu). Süre
     86400/eszamanlilik saniyeyi aşarsa tavan 0 çıkıyor ve `ayniGunBirikme`nin
     falsy kontrolü onu `null`a, yani "VERİ YOK"a çeviriyordu. Yani "sistem bu
     yükü HİÇ taşıyamıyor" durumu, panelde "ölçüm yok" ile aynı görünüyordu.
     Ölçüldü: sureSn 200000 -> tavan 0 -> birikmeGun null.
     Sıfır artık sıfır olarak dönüyor ve çağıran onu açıkça ele alıyor. */
  return Math.floor((86400 / sureSn) * eszamanlilik);
}

/**
 * Tam kapasite raporu.
 *
 * @param {object} o
 * @param {number} [o.tenant]  Kaç tenant senaryosu (varsayılan: üretimdeki aktif sayı)
 * @param {boolean} [o.ayniGun] Hepsi AYNI GÜN nöbete girerse (kullanıcının sorduğu senaryo)
 */
export async function kapasiteRaporu({ tenant = null, gun = 30, now = Date.now(), db = prisma } = {}) {
  const maliyet = taramaMaliyeti();
  const sure = await olculenSureler({ gun, now, db });
  const aktifTenant = tenant ?? await db.tenant.count({ where: { isActive: true } });

  /* ⚠️⚠️ ÖRNEKLEM YETMİYORSA TAVAN VERİLMİYOR (2026-08-22). Üç satırlık bir
     örneklemden çıkan p95 ile "kaç müşteri taşır" cümlesi kurmak, `slo.js`in
     reddettiği şeyin ta kendisi. `null` yerine açık bir işaret dönüyor ki
     "ölçüm yok" ile "hesaplanamadı" karışmasın. */
  const tavanIyimser = sure.yeterliMi ? gunlukTavan({ sureSn: sure.medyan }) : null;
  const tavanKotumser = sure.yeterliMi ? gunlukTavan({ sureSn: sure.p95 }) : null;

  /* ⚠️⚠️ KULLANICININ SORDUĞU SENARYO: "1.000 tenant aynı gün haftalık nöbete
     girerse ne olur?" Nöbet bugün tüm aktif tenant'ları TEK TURDA kuyruğa
     alıyor, yani yük güne yayılmıyor. */
  /* ⚠️ `tavan === 0` ile `tavan === null` AYNI ŞEY DEĞİL: biri "hiç taşıyamıyor",
     öteki "ölçüm yok". Falsy kontrolü ikisini birleştirip felaketi veri
     eksikliği gibi gösteriyordu (2026-08-22 bulgusu). */
  const ayniGunBirikme = (n, tavan) => {
    /* ⚠️ ÜÇ AYRI DURUM, ÜÇ AYRI CEVAP (`slo.js`teki `veri-yok`/`belirsiz`
       ayrımıyla aynı desen):
         hiç ölçüm yok        -> null            ("ölçmedik")
         ölçüm var ama az     -> 'olcum-yetersiz' ("hüküm veremeyiz")
         tavan sıfır          -> 'tavan-sifir'    ("hiç taşıyamıyoruz")
       İkisini birleştirmek, "ölçmedik" ile "yetmez" arasındaki farkı silerdi. */
    if (sure.ornek === 0) return null;
    if (!sure.yeterliMi) return 'olcum-yetersiz';
    if (tavan === null || tavan === undefined) return null;
    if (tavan <= 0) return 'tavan-sifir';
    return Math.round((n / tavan) * 10) / 10;
  };

  return {
    olcumPenceresiGun: gun,
    taramaBasina: {
      ...maliyet,
      /* ⚠️ Şerit dar boğazı ayrıca vurgulanıyor: motor eklemenin süreye etkisi
         motor SAYISINA değil, hangi şeride bindiğine bağlı. */
      not: maliyet.darBogazSerit
        ? `Süreyi '${maliyet.darBogazSerit}' şeridi belirliyor (${maliyet.darBogazCagri} sıralı çağrı).`
        : null,
    },
    olculenSure: sure,
    gunlukTavan: {
      iyimser: tavanIyimser,   // medyan süreyle
      kotumser: tavanKotumser, // p95 süreyle
      eszamanlilik: ATIF_ESZAMANLILIK,
      /* ⚠️ Modelin BUGÜN ne kadar hüküm verebildiği; `dbSagligi.yorumlanabilir`
         ve `slo.karar: belirsiz` ile aynı desen. */
      yeterliMi: sure.yeterliMi,
      asgariOrnek: ASGARI_ORNEK,
    },
    senaryo: {
      /* ⚠️ `tenant` parametresi verildiyse bu ÖLÇÜLEN değil VARSAYILAN bir sayı;
         "aktifTenant" adı altında kullanıcının yazdığı varsayımı döndürmek
         yanıltıcıydı (2026-08-22 bulgusu). Kaynak artık açıkça söyleniyor. */
      aktifTenant,
      tenantKaynagi: tenant === null ? 'olculdu' : 'senaryo-girdisi',
      /* Her tenant HAFTADA bir taranıyorsa haftalık toplam iş. */
      haftalikIs: aktifTenant,
      ayniGunBirikmeGun: {
        iyimser: ayniGunBirikme(aktifTenant, tavanIyimser),
        kotumser: ayniGunBirikme(aktifTenant, tavanKotumser),
      },
      binTenant: {
        haftalikIs: 1000,
        birikmeGun: {
          iyimser: ayniGunBirikme(1000, tavanIyimser),
          kotumser: ayniGunBirikme(1000, tavanKotumser),
        },
        darBogazSeritCagrisi: 1000 * maliyet.darBogazCagri,
        toplamSaglayiciCagrisi: 1000 * maliyet.saglayiciCagrisi,
      },
    },
  };
}

export default { taramaMaliyeti, olculenSureler, gunlukTavan, kapasiteRaporu, SORGU_TAVANI, ATIF_ESZAMANLILIK };
