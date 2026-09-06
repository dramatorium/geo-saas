/**
 * AJAN KOŞUMU: manifest sözleşmesi altında bir işi çalıştırır ve kaydeder.
 *
 * ⚠️⚠️ HARCAMA ZİNCİRİ KENDİLİĞİNDEN KURULUYOR, İKİNCİ MUHASEBE YOK. Koşum
 *    kendi `izlemId`siyle bir `izlemIle` bağlamı açıyor; `services/llm/kayit.js`
 *    her LLM çağrısını ZATEN bağlamdaki `izlemId` ile yazıyor. Yani koşumun
 *    harcaması `LlmCall` üzerinde tek bir `where: { izlemId }` ile toplanıyor.
 *    Ajan başına ayrı bir maliyet tablosu açmak, aynı parayı iki yerde saymak
 *    olurdu (ve ikisi er ya da geç ayrışırdı).
 *
 * ⚠️⚠️ BÜTÇE SONRADAN-KONTROL, ÖNCEDEN-KAPI DEĞİL. Bir LLM çağrısının maliyeti
 *    ancak çağrı döndükten sonra biliniyor (jetonlar yanıtta geliyor). Bu
 *    yüzden tavan koşum BİTİNCE denetleniyor ve aşım `butceAsildi` ile
 *    işaretleniyor. Tek bir dev çağrıyı ENGELLEMİYOR; kaçak DÖNGÜYÜ (retry
 *    fırtınası, adım tekrarı) ilk aşımda görünür kılıyor.
 *    ⚠️ Bunu "bütçe koruması" diye yazmak abartı olurdu; kayıt ne olduğunu
 *       söylüyor, panel de öyle söyleyecek.
 *
 * ⚠️⚠️ FİYAT TABLOSU YOKSA BÜTÇE ÖLÇÜLEMEZ VE BU SESSİZ GEÇMİYOR.
 *    `maliyetMikroUsd` `null` gelen satırlar toplama katılamaz; koşum o zaman
 *    `butceOlculemedi: true` yazıyor. "Tavanı aşmadı" ile "tavanı ölçemedik"
 *    aynı şey değil ve bu depoda bu ayrım ürünün kendisi.
 */

import prisma from '../db/prisma.js';
import logger from '../logger.js';
import { izlemIle, izlemKimligiUret } from '../observability/izlem.js';
import { manifestAl } from './manifest.js';
import { onayiTuket, planlananAnGeldi, RET_SEBEPLERI } from './onay.js';
import { butceKapisi } from './cuzdan.js';
import { semaDogrula } from './sema.js';

/** Koşum durumları: `AnalysisState` ile AYNI sözlük (ikinci sözlük kurulmadı). */
export const DURUMLAR = Object.freeze({
  PENDING: 'PENDING',
  RUNNING: 'RUNNING',
  COMPLETED: 'COMPLETED',
  FAILED: 'FAILED',
  DEGRADED: 'DEGRADED',
});

/**
 * Bir koşumun LLM harcamasını `LlmCall`dan toplar.
 *
 * @returns {{mikroUsd:number, cagri:number, olculemeyen:number}}
 */
export async function kosumHarcamasi(izlemId, { db = prisma } = {}) {
  const satirlar = await db.llmCall.findMany({ where: { izlemId } });
  let mikroUsd = 0;
  let olculemeyen = 0;
  for (const s of satirlar) {
    if (Number.isFinite(s.maliyetMikroUsd)) mikroUsd += s.maliyetMikroUsd;
    else olculemeyen += 1;
  }
  return { mikroUsd, cagri: satirlar.length, olculemeyen };
}

/**
 * Zaman aşımıyla yarıştırır. Kazanan iş ise sonucu, değilse fırlatır.
 *
 * ⚠️ DIŞA AÇIK, çünkü manifest tavanı 120 sn ve gerçek bir koşumu bekleterek
 *    sınamak süiti 2 dakika yavaşlatırdı. Mekanizmanın kendisi burada
 *    doğrudan sınanıyor; ilk yazımda "zaman aşımı" adlı bir test vardı ama
 *    aslında KISA bir işi sınıyordu, yani hiçbir şey doğrulamıyordu.
 */
export function zamanAsimiyla(sozVer, ms) {
  let zamanlayici;
  const saat = new Promise((_, red) => {
    zamanlayici = setTimeout(() => {
      const e = new Error(`Ajan zaman aşımına uğradı (${ms} ms)`);
      e.kod = 'AGENT_TIMEOUT';
      red(e);
    }, ms);
    /* ⚠️ `unref` ŞART: zamanlayıcı süreci ayakta tutarsa iş erken bitse bile
       worker kapanmaz ve testte süit asılır (bu depoda ölçülmüş tuzak). */
    if (typeof zamanlayici.unref === 'function') zamanlayici.unref();
  });
  return Promise.race([sozVer, saat]).finally(() => clearTimeout(zamanlayici));
}

/**
 * Onay kapısı: planlanan an geldi mi + onay tüketilebiliyor mu.
 *
 * ⚠️ SIRA ANLAMLI. Planlanan an ÖNCE sorulur, çünkü onayı tüketmek onu YAKAR
 *    (tek kullanımlık); zamanı gelmemiş bir işin onayını tüketmek, o işin bir
 *    daha hiç koşamaması demek olurdu.
 */
async function onayKapisi({ manifest, onayId, tenantId, kosumId, db }) {
  if (!onayId) return { tamam: false, sebep: RET_SEBEPLERI.YOK };
  const kayit = await db.ajanOnayi.findUnique({ where: { id: onayId } });
  if (!kayit) return { tamam: false, sebep: RET_SEBEPLERI.YOK };
  if (!planlananAnGeldi(kayit)) return { tamam: false, sebep: RET_SEBEPLERI.ERKEN };
  return onayiTuket({ onayId, ajanAdi: manifest.ad, tenantId, kosumId, db });
}

/**
 * Ajanı manifest sözleşmesi altında çalıştırır.
 *
 * ⚠️ İŞİN KENDİSİ DIŞARIDAN GELİYOR (`calistir`). Koşum modülü ne yapıldığını
 *    bilmiyor, yalnız SÖZLEŞMEYİ uyguluyor: kimlik, bağlam, zaman aşımı,
 *    harcama toplamı, durum. Böylece mevcut servisler ÇOĞALTILMADAN ajan
 *    sözleşmesine girebiliyor.
 *
 * @param {string} ad Manifest adı.
 * @param {object} o
 * @param {string|null} [o.tenantId]
 * @param {string|null} [o.workspaceId] Bütçe kapısı + kademeli açılış kimliği.
 *   ⚠️ Ajanın gördüğü girdiye de giriyor (aşağıdaki gerekçe), yani manifestin
 *      `girdiSemasi`nda beyan edilmiş olmalı.
 * @param {object} [o.girdi] Kayda yazılacak girdi özeti (sır İÇERMEMELİ).
 * @param {string|null} [o.onayId] `onayGerekir: true` manifestler için ZORUNLU.
 * @param {(baglam:{izlemId:string, manifest:object, girdi:object}) => Promise<any>} o.calistir
 *   `baglam.girdi` = `{ tenantId, workspaceId, ...girdi }`.
 * @returns {Promise<{kosumId:string, durum:string, sonuc:any, harcama:object}>}
 */
export async function ajaniKosur(ad, {
  tenantId = null,
  workspaceId = null,
  girdi = null,
  onayId = null,
  calistir,
  db = prisma,
} = {}) {
  const manifest = manifestAl(ad);
  if (typeof calistir !== 'function') {
    throw new Error(`ajaniKosur(${ad}): calistir bir fonksiyon olmalı`);
  }

  /* ⚠️⚠️ CÜZDAN KAPISI KAYIT AÇILMADAN ÖNCE. Durdurma anahtarı açıkken bir
     `AgentRun` satırı bile yazmak istemiyoruz: "durduruldu" demek, hiçbir şey
     başlamadı demek. Onay kapısından farkı bilinçli; orada reddedilen DENEMEyi
     görmek denetim izinin işi, burada ise koşumun hiç başlamamış olması gerek.
     ⚠️ Kapı ÖNCEDEN "bu koşum tavanı aşacak mı"yı cevaplamıyor (maliyet ancak
        yanıt dönünce biliniyor); "bu çalışma alanı tavanı ZATEN doldurmuş mu"yu
        cevaplıyor. Kaçak döngüyü ikinci koşumda durduruyor, ilkini değil. */
  const kapi = await butceKapisi({ workspaceId, db });
  if (!kapi.gecti) {
    logger.warn('[ajan] koşum bütçe kapısında durduruldu', {
      ajan: manifest.ad, workspaceId, sebep: kapi.sebep,
    });
    return {
      kosumId: null,
      izlemId: null,
      durum: DURUMLAR.FAILED,
      sonuc: null,
      harcama: { mikroUsd: 0, cagri: 0, olculemeyen: 0 },
      butceSebebi: kapi.sebep,
      butceKesin: kapi.kesin,
    };
  }

  /* ⚠️⚠️ GİRDİ ŞEMASI KOŞUMDAN ÖNCE. Bozuk girdiyle koşmak, LLM çağrısı yapıp
     parayı yaktıktan sonra çıktının anlamsız olduğunu görmek demek. Kapı burada
     olunca hiç para harcanmıyor.
     ⚠️ Kayıt da açılmıyor: çağıran tarafın sözleşme hatası bir "ajan koşumu"
        değil, bir programlama hatası; koşum geçmişini onunla kirletmek,
        gerçek başarısızlıkları görünmez yapardı. */
  /* ⚠️ AJANIN GİRDİSİ = `{ tenantId, workspaceId, ...girdi }`. İkisi de çağrı
     imzasında ayrı parametre ama ajan için sıradan birer girdi alanı; ayrı
     tutmak, şemanın ajanın gerçekten aldığı nesneyi tarif etmemesi demekti.

     ⚠️⚠️ `workspaceId` 09-06'ya KADAR BURADA YOKTU ve kademeli açılış bunun
        yüzünden ÜRETİMDE HİÇ AÇILMIYORDU (ölçüldü, tahmin değil). Zincir:
        uç -> `enqueueAgentRun({workspaceId})` -> `processAgentRun` ->
        `ajaniKosur({workspaceId})` -> `calistir({girdi})` (workspaceId BURADA
        düşüyordu) -> `munazaraIsi` -> `revizyonMunazarasi(workspaceId=null)`
        -> `bayrakAcik('KIRMIZI_TAKIM', null)` -> HER ZAMAN false. Yani
        `OZELLIK_YUZDELERI=KIRMIZI_TAKIM=1..99` aralığındaki her ayar %0 açık
        demekti ve kimse fark etmiyordu (hiç hata üretmiyor, sessizce
        "BAYRAK_KAPALI" yazıyordu).

     ⚠️⚠️ NEDEN GİRDİYE KOYULDU, "koşum bağlamı" olarak AYRI GEÇİRİLMEDİ:
        işi çalıştıran sınır `services/queue/processors/agentRunProcessor.js`
        ve orada `calistir: ({ girdi }) => is(girdi)` yazıyor, yani iş
        fonksiyonu TEK bir nesne alıyor. Bağlama ayrı bir alan koymak, o alanın
        tam bu sınırda düşmesi demekti; düzeltmeye çalıştığımız hatanın
        aynısı. Bedeli: her manifest `workspaceId`yi girdi şemasında BEYAN
        ETMEK zorunda (beyaz liste bilinmeyen alanı reddediyor) ve bunu
        nöbetçi kilitliyor (`test/ajan-kosumu.test.js`).
     ⚠️ ALAN HER ZAMAN KONULUYOR, `null` iken bile: yalnız doluyken koymak,
        testte (workspaceId yok) geçen ama üretimde (workspaceId dolu) şema
        beyaz listesine takılan bir ajan üretirdi. En kötü kırılma biçimi bu. */
  const ajanGirdisi = {
    tenantId,
    workspaceId,
    ...(girdi && typeof girdi === 'object' ? girdi : {}),
  };
  const girdiKontrol = semaDogrula(manifest.girdiSemasi, ajanGirdisi);
  if (!girdiKontrol.gecerli) {
    logger.warn('[ajan] girdi şemaya uymuyor', { ajan: manifest.ad, hatalar: girdiKontrol.hatalar });
    throw new Error(`${manifest.ad}: girdi şemaya uymuyor — ${girdiKontrol.hatalar.join('; ')}`);
  }

  const izlemId = izlemKimligiUret();
  const kosum = await db.agentRun.create({
    data: {
      ajanAdi: manifest.ad,
      ajanSurumu: manifest.surum,
      izlemId,
      tenantId,
      workspaceId,
      durum: DURUMLAR.RUNNING,
      girdi: girdi ?? undefined,
      baslangic: new Date(),
    },
  });

  let durum = DURUMLAR.COMPLETED;
  let sonuc = null;
  let hataKodu = null;
  let hataMesaji = null;

  /* ⚠️⚠️ ONAY KAPISI KOŞUMUN İÇİNDE (bkz. services/agents/onay.js dosya başı).
     Çağırana bırakmak, yeni bir çağıranın kapıyı atlaması demekti ve bu depoda
     tekrar eden bir hata sınıfı.
     ⚠️ REDDEDİLEN DENEME DE KAYDEDİLİYOR (satır zaten açıldı, FAILED yazılıyor):
        "bir ajan onaysız koşmayı denedi" tam da denetim izinin göstermesi
        gereken şey; sessizce dönmek onu görünmez yapardı. */
  if (manifest.onayGerekir) {
    const karar = await onayKapisi({ manifest, onayId, tenantId, kosumId: kosum.id, db });
    if (!karar.tamam) {
      await db.agentRun.update({
        where: { id: kosum.id },
        data: {
          durum: DURUMLAR.FAILED,
          bitis: new Date(),
          hataKodu: 'AGENT_APPROVAL_REQUIRED',
          hataMesaji: `Onay geçersiz: ${karar.sebep}`,
        },
      });
      logger.warn('[ajan] onaysız koşum denemesi engellendi', {
        ajan: manifest.ad, kosumId: kosum.id, sebep: karar.sebep,
      });
      return {
        kosumId: kosum.id,
        izlemId,
        durum: DURUMLAR.FAILED,
        sonuc: null,
        harcama: { mikroUsd: 0, cagri: 0, olculemeyen: 0 },
        onaySebebi: karar.sebep,
      };
    }
  }

  try {
    sonuc = await izlemIle(
      { izlemId, tenantId, workspaceId, kaynak: 'agent', is: manifest.ad },
      () => zamanAsimiyla(
        Promise.resolve().then(() => calistir({ izlemId, manifest, girdi: ajanGirdisi })),
        manifest.zamanAsimiMs
      )
    );
  } catch (err) {
    /* ⚠️⚠️ DEGRADE İŞARETLİ HATA "BAŞARISIZ" DEĞİL. İş çalıştı ve kısmi bir
       sonuç üretti ya da ölçemedi; bunu FAILED saymak, gerçek arızaları
       (DLQ, SLO, öz-onarım ardışık-ret sayacı) sahte alarmla boğardı. Bu
       ayrım deponun her yerinde aynı: eksik ölçüm ≠ hata. */
    durum = err?.degrade === true ? DURUMLAR.DEGRADED : DURUMLAR.FAILED;
    hataKodu = err?.kod || err?.code || 'AGENT_ERROR';
    hataMesaji = String(err?.message || '').slice(0, 300);
    logger.warn('[ajan] koşum başarısız', { ajan: manifest.ad, kosumId: kosum.id, hataKodu });
  }

  /* Harcama HER DURUMDA toplanıyor: başarısız koşum da para harcamış olabilir
     (çağrı gitti, ayrıştırma patladı). Yalnız başarılıları saymak, faturayı
     sistematik olarak düşük gösterirdi. */
  let harcama = { mikroUsd: 0, cagri: 0, olculemeyen: 0 };
  try {
    harcama = await kosumHarcamasi(izlemId, { db });
  } catch (err) {
    logger.warn('[ajan] harcama toplanamadı', { kosumId: kosum.id, error: err?.message });
  }

  /* ⚠️⚠️ ÇIKTI ŞEMASI KOŞUMDAN SONRA ve BAŞARISIZLIK "TAMAM" DEĞİL DEGRADED.
     Ajan bir şey üretti ama beyan ettiği şekle uymuyorsa, o çıktıya güvenip
     karar veremeyiz. FAILED de demiyoruz: iş çalıştı ve para harcandı, yalnız
     sonucu sözleşmeye uymuyor. Bu ayrım faturayı ve SLO'yu doğru tutuyor. */
  let ciktiHatalari = [];
  if (durum === DURUMLAR.COMPLETED) {
    const kontrol = semaDogrula(manifest.ciktiSemasi, sonuc);
    if (!kontrol.gecerli) {
      ciktiHatalari = kontrol.hatalar;
      durum = DURUMLAR.DEGRADED;
      hataKodu = hataKodu || 'AGENT_OUTPUT_SCHEMA';
      hataMesaji = hataMesaji || `çıktı şemaya uymuyor: ${kontrol.hatalar.join('; ')}`.slice(0, 300);
      logger.warn('[ajan] çıktı şemaya uymuyor', { ajan: manifest.ad, kosumId: kosum.id, hatalar: kontrol.hatalar });
    }
  }

  const butceOlculemedi = harcama.olculemeyen > 0;
  const butceAsildi = !butceOlculemedi && harcama.mikroUsd > manifest.enFazlaMaliyetMikroUsd;
  const cagriAsildi = harcama.cagri > manifest.enFazlaCagri;

  /* ⚠️ AŞIM BAŞARIYI "FAILED" YAPMIYOR, `DEGRADED` YAPIYOR. İş gerçekten
     bitmişse "başarısız" demek yanlış olurdu; ama tavanı aşmış bir koşumu
     temiz "COMPLETED" saymak da tavanı anlamsız kılardı. `DEGRADED`in bu
     depodaki tanımı zaten bu: sonuç var ama eksiksiz/temiz değil. */
  if (durum === DURUMLAR.COMPLETED && (butceAsildi || cagriAsildi)) {
    durum = DURUMLAR.DEGRADED;
    logger.warn('[ajan] tavan aşıldı', {
      ajan: manifest.ad, kosumId: kosum.id,
      mikroUsd: harcama.mikroUsd, tavan: manifest.enFazlaMaliyetMikroUsd,
      cagri: harcama.cagri, cagriTavan: manifest.enFazlaCagri,
    });
  }

  await db.agentRun.update({
    where: { id: kosum.id },
    data: {
      durum,
      bitis: new Date(),
      maliyetMikroUsd: butceOlculemedi ? null : harcama.mikroUsd,
      cagriSayisi: harcama.cagri,
      butceOlculemedi,
      butceAsildi,
      hataKodu,
      hataMesaji,
    },
  });

  return { kosumId: kosum.id, izlemId, durum, sonuc, harcama, butceAsildi, butceOlculemedi, ciktiHatalari };
}

export default { ajaniKosur, kosumHarcamasi, DURUMLAR };
