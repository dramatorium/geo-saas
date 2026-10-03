/**
 * KREDİ AZALDI UYARISI VE OTOMATİK EK KREDİ KANCASI.
 *
 * ⚠️⚠️ "OTOMATİK ÇEKİM" BUGÜN YAPILAMIYOR VE BU DOSYA ONU GİZLEMİYOR.
 *    Kullanıcı kararı "müşteri izin verirse otomatik kredi çekebilir yoksa
 *    dursun" idi ve izin ayarı eklendi (`Workspace.krediOtomatikAlim`). Ama
 *    çekimi yapacak şey yok: bu kod tabanında SAKLI KART YOK. Ölçüldü,
 *    `cardUserKey` / `cardToken` hiçbir yerde geçmiyor; abonelikte kartı
 *    iyzico kendi planında tutuyor ve o kartla KEYFİ bir tutar çekmek ayrı bir
 *    entegrasyon (saklı kartla ödeme + açık rıza metni).
 *    Bu yüzden akış şöyle kuruldu:
 *      izin AÇIK  → ödeme kaydı açılmıyor, müşteriye "krediniz bitti, tek
 *                   tıkla yükleyin" e-postası + panelde uyarı gidiyor
 *      izin KAPALI→ yalnız uyarı gidiyor
 *    İkisi arasındaki fark bugün CÜMLE; kart saklama eklenince izinli dal
 *    `otomatikCekim` kancasına bağlanacak ve kapılar (tavan, aylık sayaç)
 *    ZATEN burada duruyor.
 *
 * ⚠️ SESSİZ KALMAK EN KÖTÜSÜ: kredi bitince işler duruyor ve müşteri sebebini
 *    ancak panele girip bakarsa anlıyor. Bu dosyanın asıl işi o sessizliği
 *    kapatmak.
 */

import prisma from '../db/prisma.js';
import logger from '../logger.js';
import { sendRawEmail } from '../mailer.js';
import env from '../../config/env.js';
import { getPlanLimits, getPaketLimitleri, listKrediPaketleri } from '../../config/plans.js';
import { krediFiyati } from '../../config/krediler.js';

/* Bir turda en fazla kaç workspace işlenir (nöbet bütçesi). */
const TUR_BASINA = 200;

/**
 * Uyarı eşiği: aylık kredinin bu oranı ya da altı kaldıysa haber ver.
 *
 * ⚠️ ORAN, SABİT SAYI DEĞİL: ücretsiz kademede 15, ajansta 5.500 kredi var;
 *    sabit bir eşik (ör. 20 kredi) birinde "neredeyse bitti", ötekinde
 *    "daha çok var" demek olurdu.
 * ⚠️ TEK ÖLÇÜMLÜK TABAN: oran küçük paketlerde çok erken ateşlenmesin diye
 *    eşik en az bir ölçüm fiyatı (10 kredi) kadar.
 */
const UYARI_ORANI = 0.2;

export function uyariEsigi(aylikKredi) {
  const oransal = Math.ceil((Number(aylikKredi) || 0) * UYARI_ORANI);
  return Math.max(oransal, krediFiyati('MANUAL_SCAN') || 10);
}

/** Bu workspace'in aylık kredi hakkı (paket övergüsü dahil). */
function aylikHak(ws) {
  const limitler = ws.planPackageId
    ? getPaketLimitleri(ws.plan, ws.planPackageId)
    : getPlanLimits(ws.plan);
  return Number(limitler.aylikKredi) || 0;
}

/**
 * Aynı dönemde ikinci kez uyarmamak için defterdeki iz.
 *
 * ⚠️ İZ `KrediHareketi`DE DEĞİL `Workspace.planHatirlatma`DA DA DEĞİL: ikisi de
 *    başka işin kaydı. Ayrı bir alan açmak yerine son uyarıdan bu yana KREDİ
 *    YÜKLENDİ Mİ diye bakıyoruz: yüklendiyse yeni dönem başlamış demektir.
 *    Böylece ek alan ve ek migration gerekmiyor.
 */
async function buDonemUyarildiMi(db, workspaceId, sonYuklemeAt) {
  if (!sonYuklemeAt) return false;
  const uyari = await db.krediHareketi.findFirst({
    where: { workspaceId, tur: 'ELLE', aciklama: { contains: '[kredi-uyarisi]' } },
    orderBy: { createdAt: 'desc' },
    select: { createdAt: true },
  });
  return Boolean(uyari && uyari.createdAt > sonYuklemeAt);
}

function panelLinki() {
  const taban = env.AUTH_PUBLIC_BASE_URL || 'https://www.okamihub.com';
  return `${taban.replace(/\/$/, '')}/billing`;
}

function postaGovdesi({ bakiye, esik, otomatikAcik, paketler }) {
  const satirlar = paketler
    .map((p) => `${p.name}: ${Number(p.priceTRY).toLocaleString('tr-TR')} TL`)
    .join(' · ');
  const bas = bakiye <= 0 ? 'Krediniz bitti' : 'Krediniz azaldı';
  const aciklama = bakiye <= 0
    ? 'Yeni ölçüm, içerik üretimi ve site iyileştirmesi şu anda açılmıyor.'
    : `Kalan ${bakiye} kredi bir görünürlük ölçümüne (${krediFiyati('MANUAL_SCAN')} kredi) yetmeyebilir.`;
  /* ⚠️ İZİN AÇIKKEN DE "otomatik çekildi" DENMİYOR: çekim yapılmadı ve
     yapılmadığını söylemek zorundayız. Bu üründe dürüstlük satıyoruz. */
  const otomatikNot = otomatikAcik
    ? 'Otomatik kredi alımını açmışsınız; kart saklama henüz kullanımda olmadığı için çekim yapılmadı, yükleme tek tıkla panelden tamamlanıyor.'
    : '';
  const metin = [
    `${bas}. ${aciklama}`,
    '',
    `Mevcut bakiye: ${bakiye} kredi (uyarı eşiği: ${esik}).`,
    satirlar ? `Ek kredi paketleri: ${satirlar}` : '',
    otomatikNot,
    '',
    `Panelden yükleyin: ${panelLinki()}`,
  ].filter(Boolean).join('\n');
  return {
    subject: `${bas} — Okami`,
    text: metin,
    html: metin.split('\n').map((s) => (s ? `<p>${s}</p>` : '')).join(''),
  };
}

/**
 * Kredisi eşiğin altına düşmüş workspace'leri uyarır.
 *
 * ⚠️ GÜNLÜK NÖBETTEN ÇAĞRILIYOR. Hatası yutuluyor ama loglanıyor; kardeş
 *    çağrılarla aynı duruş (uyarı gönderememek taramayı durdurmamalı).
 *
 * @returns {Promise<{uyarilan:number, atlanan:number}>}
 */
export async function krediUyarilariniGonder({ db = prisma, gonder = sendRawEmail } = {}) {
  /* ⚠️ ADAY SÜZGECİ GENİŞ, KARAR DAR: eşik workspace'e göre değiştiği için
     sorguya yazılamıyor; en büyük olası eşiğin altındakiler çekilip tek tek
     ölçülüyor. Üst sınır nöbet bütçesi. */
  const adaylar = await db.workspace.findMany({
    where: { krediBakiyesi: { lt: 1200 } },
    select: {
      id: true, plan: true, planPackageId: true, krediBakiyesi: true,
      krediOtomatikAlim: true, krediOtomatikPaketId: true,
    },
    take: TUR_BASINA,
  });

  const paketler = listKrediPaketleri();
  let uyarilan = 0;
  let atlanan = 0;

  for (const ws of adaylar) {
    const hak = aylikHak(ws);
    if (hak <= 0) { atlanan += 1; continue; }
    const esik = uyariEsigi(hak);
    if (ws.krediBakiyesi > esik) { atlanan += 1; continue; }

    // eslint-disable-next-line no-await-in-loop
    const sonYukleme = await db.krediHareketi.findFirst({
      where: { workspaceId: ws.id, tur: { in: ['PAKET_YENILEME', 'SATIN_ALMA'] } },
      orderBy: { createdAt: 'desc' },
      select: { createdAt: true },
    });
    // eslint-disable-next-line no-await-in-loop
    if (await buDonemUyarildiMi(db, ws.id, sonYukleme?.createdAt)) { atlanan += 1; continue; }

    // eslint-disable-next-line no-await-in-loop
    const kullanicilar = await db.user.findMany({
      where: { workspaceId: ws.id }, select: { email: true },
    });
    const alicilar = kullanicilar.map((u) => u.email).filter(Boolean);
    if (!alicilar.length) { atlanan += 1; continue; }

    const govde = postaGovdesi({
      bakiye: ws.krediBakiyesi,
      esik,
      otomatikAcik: ws.krediOtomatikAlim === true,
      paketler,
    });

    try {
      for (const to of alicilar) {
        // eslint-disable-next-line no-await-in-loop
        await gonder({ to, subject: govde.subject, html: govde.html, text: govde.text, purpose: 'kredi-uyarisi' });
      }
      /* ⚠️ İZ DEFTERE SIFIR MİKTARLI BİR SATIR OLARAK DEĞİL, AYRI BİR KAYIT
         OLARAK yazılıyor: defterin kuralı "bakiyeyi değiştiren her olay bir
         satır" ve bu olay bakiyeyi DEĞİŞTİRMİYOR. Satır `ELLE` türünde ve
         miktarı 0; `krediYukle` sıfırı reddettiği için doğrudan yazılıyor.
         ⚠️ `sonrakiBakiye` gerçek bakiye: mutabakat bu satırı toplasa bile
            sonuç değişmiyor (miktar 0). */
      // eslint-disable-next-line no-await-in-loop
      await db.krediHareketi.create({
        data: {
          workspaceId: ws.id,
          tur: 'ELLE',
          miktar: 0,
          sonrakiBakiye: ws.krediBakiyesi,
          aciklama: `[kredi-uyarisi] bakiye ${ws.krediBakiyesi}, eşik ${esik}`,
        },
      });
      uyarilan += 1;
    } catch (err) {
      atlanan += 1;
      logger.warn('[kredi] uyarı gönderilemedi', { workspaceId: ws.id, error: err?.message });
    }
  }

  if (uyarilan) logger.info('[kredi] azalan kredi uyarısı gönderildi', { uyarilan, atlanan });
  return { uyarilan, atlanan };
}

export default { krediUyarilariniGonder, uyariEsigi };
