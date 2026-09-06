/**
 * KOMUTA MERKEZİ ÖZETİ: panelin tek çağrıda okuduğu ajan durumu.
 *
 * ⚠️⚠️ HER SORGU WORKSPACE KAPSAMLI. Bu dosyadaki hiçbir okuma kapsamsız
 *    olamaz: panel ucu kullanıcının kendi hesabını gösteriyor, "bütün
 *    kiracıların ajan koşumları" gibi bir görünüm operatöre bile buradan
 *    verilmiyor (o `services/observability/teshis.js` işi, ADMIN korumalı).
 *
 * ⚠️⚠️ "TESLİM EDİLDİ", "CANLIDA" VE "FAYDA SAĞLADI" AYRI KALIYOR. Bu özet
 *    yalnız KOŞUM durumunu ve HARCAMAYI taşıyor; bir koşumun COMPLETED olması
 *    "işe yaradı" demek DEĞİL ve panel de öyle yazmayacak. Etki ölçümü ayrı
 *    eksende (`ImpactState`, `services/studio/impactService.js`).
 *
 * ⚠️⚠️ MALİYET "ÖLÇÜLEN" VE "ÖLÇÜLEMEYEN" DİYE İKİYE AYRILIYOR. Fiyat tablosu
 *    tanımlı olmayan bir model kullanıldıysa o çağrının maliyeti `null`;
 *    onları 0 sayıp toplama katmak "bugün 0,002 dolar harcadık" gibi GÜVEN
 *    VEREN ama YANLIŞ bir sayı üretirdi. Panel iki sayıyı da görüyor ve
 *    ölçülemeyen varsa toplamı "en az" diye yazacak.
 */

import prisma from '../db/prisma.js';
import { AJANLAR } from './manifest.js';
import { ONAY } from './onay.js';

/** Panelde gösterilecek en fazla satır (liste şişmesin). */
export const LISTE_TAVANI = 20;

function gunBasi(simdi) {
  const d = new Date(simdi);
  d.setHours(0, 0, 0, 0);
  return d;
}

function ayBasi(simdi) {
  const d = new Date(simdi);
  d.setHours(0, 0, 0, 0);
  d.setDate(1);
  return d;
}

/**
 * Bir zaman aralığındaki LLM harcamasını böler.
 *
 * @returns {{mikroUsd:number, cagri:number, olculemeyenCagri:number}}
 */
export async function harcamaOzeti({ workspaceId, baslangic, db = prisma }) {
  const satirlar = await db.llmCall.findMany({
    where: { workspaceId, createdAt: { gte: baslangic } },
  });
  let mikroUsd = 0;
  let olculemeyenCagri = 0;
  for (const s of satirlar) {
    if (Number.isFinite(s.maliyetMikroUsd)) mikroUsd += s.maliyetMikroUsd;
    else olculemeyenCagri += 1;
  }
  return { mikroUsd, cagri: satirlar.length, olculemeyenCagri };
}

/** Sağlık bilgisinin bayatlama eşiği. Bundan eskisi "bilinmiyor" sayılıyor. */
export const SAGLIK_TAZELIK_SAAT = 48;

/**
 * Kurulu bağlantıların sağlık durumu.
 *
 * ⚠️⚠️ CANLI KONTROL YAPILMIYOR, SON BİLİNEN DURUM OKUNUYOR. Ekran her
 *    açılışında her bağlantıya istek atmak, müşterinin sitesine bizim
 *    ürettiğimiz trafik ve saniyelerce bekleme demek olurdu.
 *
 * ⚠️⚠️ "KONTROL EDİLMEDİ" İLE "SAĞLIKLI" AYRI. Hiç sağlık kaydı yoksa ya da
 *    kayıt bayatsa durum `BILINMIYOR`; bunu `SAGLIKLI` saymak, kopuk bir
 *    bağlantıyı çalışıyor göstermek olurdu ve kullanıcı ilk yayın denemesinde
 *    öğrenirdi. Bu depoda tekrar tekrar düzeltilen sınıfın aynısı.
 */
export function entegrasyonSagligi(kurulumlar = [], kiraciAdi = new Map(), simdi = Date.now()) {
  const bayatSinir = simdi - SAGLIK_TAZELIK_SAAT * 3600 * 1000;
  return kurulumlar.slice(0, LISTE_TAVANI).map((k) => {
    const kontrolAni = k.lastHealth?.checkedAt ? new Date(k.lastHealth.checkedAt).getTime() : null;
    let durum = 'BILINMIYOR';
    if (k.revokedAt) durum = 'IPTAL';
    else if (k.status && k.status !== 'ACTIVE') durum = 'PASIF';
    else if (kontrolAni && kontrolAni >= bayatSinir) durum = k.lastHealth?.ok === true ? 'SAGLIKLI' : 'SORUNLU';

    return {
      id: k.id,
      kiraci: kiraciAdi.get(k.tenantId) || null,
      tur: k.connectorType,
      surum: k.version || null,
      durum,
      sonGorulme: k.lastSeenAt || null,
      sonKontrol: kontrolAni ? new Date(kontrolAni).toISOString() : null,
      /* ⚠️ Bayatlık AÇIKÇA söyleniyor: kullanıcı yeşil bir rozeti "az önce
         kontrol edildi" diye okumasın. */
      bayat: Boolean(kontrolAni && kontrolAni < bayatSinir),
    };
  });
}

/**
 * Komuta merkezi özeti.
 *
 * ⚠️ MANİFEST LİSTESİ DE DÖNÜYOR ama yalnız GÖSTERİLEBİLİR alanlarla.
 *    `izinliAraclar` müşteriye gitmiyor: hangi ajanın hangi iç aracı
 *    çağırabildiği bir iç güvenlik ayrıntısı, panelde işi yok.
 */
export async function komutaOzeti({ workspaceId, simdi = Date.now(), db = prisma } = {}) {
  if (!workspaceId) {
    /* ⚠️ KAPSAMSIZ ÇAĞRI FIRLATIYOR. Sessizce boş dönmek, bir rota hatasında
       "hiç ajanınız yok" diye yanlış bir ekran çizerdi. */
    throw new Error('komutaOzeti: workspaceId zorunlu');
  }

  /* ⚠️ Kiracı listesi ÖNCE: planlanmış yayın ve entegrasyon sağlığı kiracı
     kapsamlı tablolardan okunuyor, çalışma alanı kapsamı oradan türetiliyor.
     Kiracı süzgeci olmadan sorgu atmak, başka hesabın hedeflerini bu ekrana
     getirirdi. */
  const kiracilar = await db.tenant.findMany({ where: { workspaceId } });
  const kiraciIdler = kiracilar.map((k) => k.id);
  const kiraciAdi = new Map(kiracilar.map((k) => [k.id, k.name]));

  const [bekleyenOnaylar, sonKosumlar, bugun, buAy, planlananlar, kurulumlar] = await Promise.all([
    db.ajanOnayi.findMany({
      where: { workspaceId, durum: ONAY.BEKLIYOR },
      orderBy: { createdAt: 'desc' },
      take: LISTE_TAVANI,
    }),
    db.agentRun.findMany({
      where: { workspaceId },
      orderBy: { createdAt: 'desc' },
      take: LISTE_TAVANI,
    }),
    harcamaOzeti({ workspaceId, baslangic: gunBasi(simdi), db }),
    harcamaOzeti({ workspaceId, baslangic: ayBasi(simdi), db }),
    /* PLANLANMIŞ YAYIN = onaylanmış ama saati GELMEMİŞ iş.
       ⚠️ Bekleyen onaylarla KARIŞTIRILMIYOR: biri "karar bekliyor", diğeri
          "karar verildi, saati bekliyor". Tek listede göstermek, kullanıcının
          yapacak işi olduğunu sanmasına yol açardı. */
    db.ajanOnayi.findMany({
      where: { workspaceId, durum: ONAY.ONAYLANDI, planlananAn: { gt: new Date(simdi) } },
      orderBy: { planlananAn: 'asc' },
      take: LISTE_TAVANI,
    }),
    kiraciIdler.length
      /* ⚠️⚠️ SIRA DETERMİNİSTİK OLMAK ZORUNDA (09-06 denetim bulgusu).
         `entegrasyonSagligi` listeyi 20'de kesiyor; sıra verilmediğinde
         Postgres hangi 20'yi döndüreceğini garanti etmiyor, yani aynı hesap
         iki çağrıda FARKLI bağlantı kümesini "sağlıklı" görebiliyordu.
         Kesme kaçınılmaz, keyfi olması değil. */
      ? db.connectorInstallation.findMany({
        where: { tenantId: { in: kiraciIdler } },
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      })
      : Promise.resolve([]),
  ]);

  return {
    ajanlar: Object.values(AJANLAR).map((m) => ({
      ad: m.ad,
      surum: m.surum,
      amac: m.amac,
      onayGerekir: m.onayGerekir,
      disIslem: m.disIslem,
      enFazlaCagri: m.enFazlaCagri,
      enFazlaMaliyetMikroUsd: m.enFazlaMaliyetMikroUsd,
    })),
    bekleyenOnaylar: bekleyenOnaylar.map((o) => ({
      id: o.id,
      ajanAdi: o.ajanAdi,
      ozet: o.ozet,
      gerekce: o.gerekce,
      riskNotu: o.riskNotu,
      tahminiMaliyetMikroUsd: o.tahminiMaliyetMikroUsd,
      planlananAn: o.planlananAn,
      sonKullanma: o.sonKullanma,
      olusturuldu: o.createdAt,
    })),
    /* ⚠️ "Karar bekliyor" DEĞİL "saati bekliyor". Ayrı liste, ayrı kart. */
    planlananIsler: planlananlar.map((o) => ({
      id: o.id,
      ajanAdi: o.ajanAdi,
      ozet: o.ozet,
      planlananAn: o.planlananAn,
      sonKullanma: o.sonKullanma,
    })),
    entegrasyonlar: entegrasyonSagligi(kurulumlar, kiraciAdi, simdi),
    sonKosumlar: sonKosumlar.map((k) => ({
      id: k.id,
      ajanAdi: k.ajanAdi,
      ajanSurumu: k.ajanSurumu,
      durum: k.durum,
      maliyetMikroUsd: k.maliyetMikroUsd,
      butceOlculemedi: k.butceOlculemedi,
      butceAsildi: k.butceAsildi,
      cagriSayisi: k.cagriSayisi,
      hataKodu: k.hataKodu,
      baslangic: k.baslangic,
      bitis: k.bitis,
    })),
    maliyet: {
      bugun,
      buAy,
      /* ⚠️ PANELE AÇIKÇA SÖYLENİYOR: ölçülemeyen çağrı varsa gösterilen toplam
         "en az" değeridir. Bu bayrağı kaldırıp tek sayı göstermek, eksik bir
         toplamı kesin gibi sunmak olurdu. */
      eksikOlcum: bugun.olculemeyenCagri > 0 || buAy.olculemeyenCagri > 0,
    },
  };
}

export default { komutaOzeti, harcamaOzeti, LISTE_TAVANI };
