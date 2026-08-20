/**
 * TEK ÇEKİM YENİLEME HATIRLATMASI.
 *
 * ⚠️⚠️ NEDEN VAR (08-20). Banka kartı yinelenen çekim için saklanamıyor, yani
 *    banka kartıyla ödeyen müşteride otomatik yenileme YOK. Akışın kalanı
 *    sağlamdı (ödeme süre yazıyor, `planExpiry` süresi dolanı FREE'ye çekiyor,
 *    süre birikimli) ama ARADA HİÇBİR ŞEY YOKTU: müşteri 30 gün sonra bir sabah
 *    panelin kısıtlandığını görüyor ve sebebini kendisi çıkarıyordu.
 *    Otomatik yenilemenin olmaması sorun değil; haber vermemek sorundu.
 *
 * ⚠️⚠️ YALNIZ `ONE_TIME`. Abonelikte yenilemeyi ve bildirimi iyzico yapıyor;
 *    aynı müşteriye iki taraftan hatırlatma göndermek onu "ödeme mi alınacak,
 *    almadı mı" ikilemine sokardı. Elle atanmış plan (`MANUAL`) zaten süre
 *    taşımıyor.
 *
 * ⚠️⚠️ AYNI EŞİK İKİ KEZ GÖNDERİLMİYOR ve bu tesadüfe bırakılamaz: günlük nöbet
 *    her gün koşuyor. `Workspace.planHatirlatma` gönderilen eşikleri ve hangi
 *    `planPaidUntil` için gönderildiğini tutuyor; müşteri yenileyince tarih
 *    ileri gidiyor ve sayaç kendiliğinden sıfırlanıyor.
 *
 * ⚠️ HATA YUTULUYOR. Bu iş günlük nöbetin içinde koşuyor; SMTP tökezlediği
 *    için taramayı düşürmek doğru olmazdı. Aynı sözleşme `odemeBildirimi` ve
 *    `faturaTakibi`de de var.
 *
 * ⚠️ İŞLEMSEL BİLDİRİM, PAZARLAMA DEĞİL: müşterinin ÖDEDİĞİ hizmetin ne zaman
 *    biteceğini söylüyor, o yüzden `notificationPrefs` kapısına takılmıyor
 *    (o kapı haftalık rapor ve ürün duyuruları için, gerekçesi
 *    `controllers/authController.js` profil notunda).
 */

import prisma from '../db/prisma.js';
import logger from '../logger.js';
import env from '../../config/env.js';
import { sendRawEmail } from '../mailer.js';
import { renderYenilemeHatirlatmaEmail } from '../email/templates.js';
import { getAnyPackage } from '../../config/plans.js';

/**
 * Hatırlatma eşikleri (kalan gün).
 *
 * ⚠️ SIFIR DA LİSTEDE: süre dolduğu gün gönderilen mesaj farklı cümle kuruyor
 *    ("süren doldu, şunları kaybettin"). Yalnız öncesini uyarmak, kısıtların
 *    neden devreye girdiğini açıklamıyor.
 * ⚠️ 7/3/1 aralığı bilerek sıkışık DEĞİL: aylık bir pakette 14 gün önce
 *    hatırlatmak erken, yalnız son gün hatırlatmak geç.
 */
export const ESIKLER = [7, 3, 1, 0];

/** Bir turda işlenecek workspace sayısı (uzun kilit tutmamak için). */
export const TUR_BASINA = 200;

const GUN_MS = 24 * 60 * 60 * 1000;

/** Panelin faturalandırma ekranı (e-postadaki düğme). */
function yenilemeLinki() {
  const taban = String(env.AUTH_PUBLIC_BASE_URL || '').replace(/\/$/, '');
  return taban ? `${taban}/billing` : '';
}

/**
 * Kalan tam gün sayısı.
 *
 * ⚠️ `Math.ceil`, `floor` DEĞİL: bitişe 6 saat kalan müşteriye "0 gün kaldı"
 *    demek, süresi dolmuş gibi okunuyor. Yukarı yuvarlayınca son gün "1 gün"
 *    kalıyor ve dolmuş mesajı ancak gerçekten dolunca gidiyor.
 */
export function kalanGunSayisi(paidUntil, simdi) {
  const fark = paidUntil.getTime() - simdi.getTime();
  if (fark <= 0) return 0;
  return Math.ceil(fark / GUN_MS);
}

/**
 * Bu workspace için ŞU AN gönderilmesi gereken eşik (yoksa null).
 *
 * ⚠️ EN KÜÇÜK UYGUN EŞİK SEÇİLİYOR. Nöbet bir gün atlarsa (worker kapalıydı,
 *    kilit başkasındaydı) kalan gün 7'den 2'ye düşmüş olabilir; o hâlde 7'yi
 *    değil 3'ü göndermek gerekiyor, yoksa müşteriye "7 gün kaldı" derken
 *    gerçekte 2 gün kalmış olur.
 * ⚠️ ATLANAN EŞİKLER GÖNDERİLMİŞ SAYILIYOR: yukarıdaki örnekte 7 bir daha
 *    hiç gönderilmemeli, yoksa bir sonraki tur onu yakalar ve sıra bozulur.
 */
export function siradakiEsik(kalan, gonderilen) {
  const uygun = ESIKLER.filter((e) => kalan <= e && !gonderilen.includes(e));
  if (!uygun.length) return null;
  return Math.min(...uygun);
}

function hatirlatmaOku(ham, paidUntil) {
  const kayit = ham && typeof ham === 'object' && !Array.isArray(ham) ? ham : null;
  const until = kayit && typeof kayit.until === 'string' ? kayit.until : null;
  /* Tarih değiştiyse (müşteri yenilemiş) sayaç sıfırdan başlıyor. */
  if (!until || until !== paidUntil.toISOString()) return [];
  return Array.isArray(kayit.asamalar) ? kayit.asamalar.filter((x) => Number.isFinite(x)) : [];
}

/**
 * Süresi yaklaşan tek çekim planları için hatırlatma gönderir.
 *
 * @returns {Promise<{gonderilen:number, atlanan:number}>}
 */
export async function yenilemeHatirlatmalariniGonder({ db = prisma, simdi = null, gonder = sendRawEmail } = {}) {
  const an = simdi instanceof Date ? simdi : new Date();
  /* Üst sınır: en büyük eşik kadar ilerisi. Alt sınır YOK ama çok geride
     kalanlar da elenmeli, yoksa aylar önce düşmüş bir plan her gün "süren
     doldu" e-postası üretirdi. `planExpiry` zaten en fazla bir gün gecikmeyle
     düşürüyor, o yüzden iki günlük pencere yeterli. */
  const ust = new Date(an.getTime() + Math.max(...ESIKLER) * GUN_MS);
  const alt = new Date(an.getTime() - 2 * GUN_MS);

  const adaylar = await db.workspace.findMany({
    where: {
      planSource: 'ONE_TIME',
      planPaidUntil: { gte: alt, lte: ust },
    },
    select: { id: true, planPaidUntil: true, planPackageId: true, planHatirlatma: true },
    take: TUR_BASINA,
  });

  let gonderilen = 0;
  let atlanan = 0;

  for (const ws of adaylar) {
    const paidUntil = ws.planPaidUntil instanceof Date ? ws.planPaidUntil : new Date(ws.planPaidUntil);
    if (Number.isNaN(paidUntil.getTime())) { atlanan += 1; continue; }

    const gecmis = hatirlatmaOku(ws.planHatirlatma, paidUntil);
    const kalan = kalanGunSayisi(paidUntil, an);
    const esik = siradakiEsik(kalan, gecmis);
    if (esik === null) { atlanan += 1; continue; }

    /* ⚠️ ALICI: workspace'in kullanıcıları. Tek kullanıcılı hesapta bir kişi,
       paylaşılan workspace'te hepsi; ödemeyi kimin yaptığı kayıtlı değil ve
       yalnız birine göndermek yanlış kişiyi seçme riski taşıyor. */
    const kullanicilar = await db.user.findMany({
      where: { workspaceId: ws.id },
      select: { email: true },
    });
    const alicilar = kullanicilar.map((u) => u.email).filter(Boolean);
    if (!alicilar.length) { atlanan += 1; continue; }

    const paket = ws.planPackageId ? getAnyPackage(ws.planPackageId) : null;
    const govde = renderYenilemeHatirlatmaEmail({
      paketAdi: paket?.name || 'Okami',
      kalanGun: kalan,
      bitisYazi: paidUntil.toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', year: 'numeric' }),
      link: yenilemeLinki(),
    });

    try {
      for (const to of alicilar) {
        await gonder({ to, subject: govde.subject, html: govde.html, text: govde.text, purpose: 'plan-hatirlatma' });
      }
      /* ⚠️ ATLANAN EŞİKLER DE İŞARETLENİYOR (gerekçe `siradakiEsik`te): bu tur
         3 gönderildiyse 7 bir daha gönderilmemeli. */
      const yeniAsamalar = [...new Set([...gecmis, ...ESIKLER.filter((e) => e >= esik)])].sort((a, b) => b - a);
      await db.workspace.update({
        where: { id: ws.id },
        data: { planHatirlatma: { until: paidUntil.toISOString(), asamalar: yeniAsamalar } },
      });
      gonderilen += 1;
    } catch (err) {
      /* ⚠️ İŞARETLEME YAPILMIYOR: gönderim başarısızsa bir sonraki tur tekrar
         denesin. Hata yutuluyor ama sessiz değil. */
      atlanan += 1;
      logger.warn('[billing] yenileme hatırlatması gönderilemedi', { workspaceId: ws.id, error: err?.message });
    }
  }

  return { gonderilen, atlanan };
}

export default { yenilemeHatirlatmalariniGonder, kalanGunSayisi, siradakiEsik, ESIKLER };
