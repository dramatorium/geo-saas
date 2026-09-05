/**
 * İÇERİK TAKVİMİ — OKUMA MODELİ, YENİ DOĞRULUK KAYNAĞI DEĞİL.
 *
 * ⚠️⚠️ TAKVİM TABLOSU AÇILMADI, BİLEREK. "Ne zaman ne yayınlanacak" sorusunun
 *    cevabı ZATEN üç yerde duruyor:
 *      · `ContentDraft.status`        → taslak / onaylı / yayında
 *      · `AjanOnayi.planlananAn`      → onaylandı, saati bekliyor (SCHEDULED)
 *      · `ContentDeployment.state`    → teslim edildi / canlı / doğrulandı
 *    Dördüncü bir tablo, aynı gerçeğin dördüncü kaydı olurdu ve senkron kalması
 *    imkânsızdı: kullanıcı taslağı silince takvim satırı öksüz kalırdı.
 *
 * ⚠️⚠️ "PLANLANDI", "YAYINLANDI" ve "CANLI DOĞRULANDI" AYRI GÖSTERİLİYOR.
 *    Görev tanımının değişmez cümlesi: "Teslim edildi, canlıya çıktı ve fayda
 *    sağladı aynı durum değildir." Takvimde hepsini "yayınlandı" diye tek renge
 *    boyamak, kullanıcıya olmayan bir kesinlik verirdi.
 *
 * ⚠️ TARİHİ OLMAYAN İŞ TAKVİME KONMUYOR. Onaylanmış ama saati verilmemiş bir
 *    taslağa uydurma bir tarih atamak ("yarın yayınlanır") söz vermek olurdu.
 *    Onlar ayrı bir "tarihsiz" listede duruyor.
 */

import prisma from '../db/prisma.js';
import { ONAY } from '../agents/onay.js';

/** Takvimde bir satırın olabileceği durumlar. */
export const TAKVIM_DURUMLARI = Object.freeze({
  TASLAK: 'TASLAK',
  ONAYLI: 'ONAYLI',
  ZAMANLANDI: 'ZAMANLANDI',
  TESLIM_EDILDI: 'TESLIM_EDILDI',
  CANLI_DOGRULANDI: 'CANLI_DOGRULANDI',
  BASARISIZ: 'BASARISIZ',
});

/** Tek sorguda dönen en fazla satır. */
export const LISTE_TAVANI = 200;

function gunAnahtari(tarih) {
  return tarih ? new Date(tarih).toISOString().slice(0, 10) : null;
}

/**
 * Kiracının içerik takvimini derler.
 *
 * @param {{tenantId, baslangic?, bitis?, db?}} p
 * @returns {{gunler: Array, tarihsiz: Array, ozet: object}}
 */
export async function icerikTakvimi({ tenantId, baslangic = null, bitis = null, db = prisma } = {}) {
  if (!tenantId) throw new Error('icerikTakvimi: tenantId zorunlu');

  const zamanSuzgeci = {};
  if (baslangic) zamanSuzgeci.gte = new Date(baslangic);
  if (bitis) zamanSuzgeci.lte = new Date(bitis);
  const zamanli = Object.keys(zamanSuzgeci).length ? zamanSuzgeci : null;

  const [taslaklar, zamanlananlar, yayinlar] = await Promise.all([
    db.contentDraft.findMany({ where: { tenantId }, orderBy: { createdAt: 'desc' }, take: LISTE_TAVANI }),
    db.ajanOnayi.findMany({
      where: {
        tenantId,
        durum: ONAY.ONAYLANDI,
        ...(zamanli ? { planlananAn: zamanli } : { planlananAn: { not: null } }),
      },
      orderBy: { planlananAn: 'asc' },
      take: LISTE_TAVANI,
    }),
    db.contentDeployment.findMany({ where: { tenantId }, orderBy: { createdAt: 'desc' }, take: LISTE_TAVANI }),
  ]);

  const satirlar = [];

  for (const t of taslaklar) {
    /* ⚠️ Yayınlanmış taslak burada TEKRAR sayılmıyor: onun takvimdeki yeri
       dağıtım kaydı (gerçek yayın anı orada). */
    if (t.status === 'PUBLISHED') continue;
    satirlar.push({
      tur: 'icerik',
      id: t.id,
      baslik: t.title,
      durum: t.status === 'APPROVED' ? TAKVIM_DURUMLARI.ONAYLI
        : (t.status === 'FAILED' ? TAKVIM_DURUMLARI.BASARISIZ : TAKVIM_DURUMLARI.TASLAK),
      /* ⚠️ TARİH UYDURULMUYOR: taslağın planlanmış bir günü yok. */
      tarih: null,
    });
  }

  for (const o of zamanlananlar) {
    satirlar.push({
      tur: 'is',
      id: o.id,
      baslik: o.ozet,
      durum: TAKVIM_DURUMLARI.ZAMANLANDI,
      tarih: o.planlananAn,
    });
  }

  for (const d of yayinlar) {
    /* ⚠️⚠️ "TESLİM EDİLDİ" İLE "CANLI DOĞRULANDI" AYRI. VERIFIED, bağımsız bir
       kontrolün siteyi okuyup değişikliği GÖRDÜĞÜ anlamına geliyor; DELIVERED
       yalnız "gönderdik" demek. İkisini birleştirmek ürünün en temel
       iddiasını çürütürdü. */
    let durum = TAKVIM_DURUMLARI.TESLIM_EDILDI;
    if (d.state === 'VERIFIED') durum = TAKVIM_DURUMLARI.CANLI_DOGRULANDI;
    else if (d.state === 'FAILED' || d.state === 'ROLLED_BACK') durum = TAKVIM_DURUMLARI.BASARISIZ;
    else if (d.state === 'PENDING') durum = TAKVIM_DURUMLARI.ONAYLI;

    satirlar.push({
      tur: 'yayin',
      id: d.id,
      baslik: null,
      durum,
      tarih: d.deliveredAt || d.createdAt,
      dagitimDurumu: d.state,
    });
  }

  const tarihli = satirlar.filter((s) => s.tarih);
  const tarihsiz = satirlar.filter((s) => !s.tarih);

  const gunHarita = new Map();
  for (const s of tarihli) {
    const g = gunAnahtari(s.tarih);
    if (!gunHarita.has(g)) gunHarita.set(g, []);
    gunHarita.get(g).push(s);
  }
  const gunler = [...gunHarita.entries()]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([gun, ogeler]) => ({ gun, ogeler }));

  const say = (d) => satirlar.filter((s) => s.durum === d).length;
  return {
    gunler,
    /* ⚠️ Tarihsizler GİZLENMİYOR: "takvimde görünmüyor" ile "yok" ayrı şeyler
       ve kullanıcı planlanmayı bekleyen işi görmeli. */
    tarihsiz,
    ozet: {
      toplam: satirlar.length,
      taslak: say(TAKVIM_DURUMLARI.TASLAK),
      zamanlanan: say(TAKVIM_DURUMLARI.ZAMANLANDI),
      teslimEdilen: say(TAKVIM_DURUMLARI.TESLIM_EDILDI),
      canliDogrulanan: say(TAKVIM_DURUMLARI.CANLI_DOGRULANDI),
      basarisiz: say(TAKVIM_DURUMLARI.BASARISIZ),
    },
  };
}

export default { icerikTakvimi, TAKVIM_DURUMLARI, LISTE_TAVANI };
