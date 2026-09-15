/**
 * HOŞ GELDİN MEKTUBU (2026-09-15, 09-16 denetim düzeltmeleri).
 *
 * Kurucu ortağın imzasıyla, KAYITTAN BİR SAAT SONRA giden kişisel mektup
 * (metin kullanıcının şablonu, `templates.js` -> `renderHosgeldinEmail`).
 *
 * İki yol aynı `hosgeldinGonder`i çağırıyor:
 *   1. Worker nöbeti (`hosgeldinSupur`, beş dakikada bir,
 *      `services/scheduler/agentHeartbeat.js` -> `startHosgeldinNobeti`): kaydı
 *      `GECIKME_DK`dan eski, `SUPURME_PENCERESI_GUN`den yeni hesaplar. Parolalı
 *      kayıt, Google ile kayıt ve davet kabulü aynı yoldan geçiyor; hepsinde
 *      "kayıt anı" `User.createdAt`.
 *   2. Operatörün elle çalıştırdığı toplu betik (`hosgeldinToplu`,
 *      `scripts/ops/hosgeldin-toplu.js`): YALNIZ pencereden eski hesaplar. İki
 *      yolun kümesi AYRIK; bir saat kuralı tek yerde (nöbette) yaşıyor.
 *
 * ⚠️⚠️ KİRA İLE TESLİM AYRI (09-16 denetimi). Önceden tek alan hem kilit hem
 *    "gönderildi" işaretiydi: gönderim sırasında deploy gelince (deploy.sh her
 *    push'ta worker'ı durduruyor) satır "gönderildi" kalıyor, mektup kalıcı ve
 *    sessizce kayboluyordu. Şimdi:
 *      `hosgeldinSahiplenildiAt` = kira (gönderimden ÖNCE, koşullu updateMany),
 *      `hosgeldinGonderildiAt`   = yalnız SMTP kabulünden SONRA.
 *    Süreç ölürse kira `KIRA_DK` sonra düşer, satır yeniden aday olur.
 *    Bilinen bedel: SMTP iletiyi kabul edip süreç işaretlemeden ölürse (milisaniyelik
 *    pencere) mektup nadiren ikinci kez gider. Sessiz kayıp yerine nadir tekrar
 *    bilerek seçildi.
 * ⚠️⚠️ İKİ KEZ GİTMEZ (eşzamanlılık). Kira koşullu güncellemeyle alınıyor: nöbet ve
 *    toplu betik aynı satırı aynı anda yakalasa da yalnız biri `count: 1` alır.
 * ⚠️⚠️ BAŞARISIZ GÖNDERİM KİRAYI BIRAKMIYOR. Önceden bırakılıyordu ve kalıcı SMTP
 *    reddinde her aday beş dakikada bir, üç gün boyunca yeniden deneniyordu.
 *    Şimdi başarısız satır kira süresince (`KIRA_DK`) bekliyor. Deneme sayacı
 *    YALNIZ alıcıya özgü kalıcı reddi sayıyor (SMTP `RCPT TO` 5xx) ve
 *    `MAKS_DENEME`de satır bırakılıyor; sağlayıcı geneli arıza ya da deploy
 *    kesintisi kimsenin hakkını tüketmiyor (09-16 doğrulama bulgusu: her
 *    sahiplenmeyi saysaydık üç saatlik bir SMTP arızası kullanıcıları kalıcı
 *    olarak mektupsuz bırakırdı). Nöbet ayrıca `SUPURME_ARDISIK_HATA` ardışık
 *    hatada turu kesiyor ve `SOGUMA_MS` boyunca yeni tur başlatmıyor: aynı SMTP
 *    hesabı doğrulama ve parola sıfırlama e-postalarını da taşıyor, sağlayıcı
 *    hesabı kısıtlarsa onlar da düşer.
 * ⚠️⚠️ NEDEN GECİKMELİ İŞ KUYRUĞU DEĞİL. Bir saatlik gecikme kullanıcı kararı
 *    (09-15). Gecikmeli BullMQ işi Redis kaybında SESSİZCE yok olur; süpürme
 *    veritabanına bakıyor, kaçırdığını sonraki turda yakalıyor.
 * ⚠️⚠️ DOĞRULAMA ŞARTI YOK, BİLEREK. Kullanıcı "kaydolunca bir saat sonra" dedi.
 *    Bedeli bilinerek kabul edildi: yazım hatalı adrese giden mektup geri döner
 *    (doğrulama e-postası da zaten o adrese gidiyor). Geçici e-posta alan adları
 *    kayıtta zaten reddediliyor (`emailGuard`).
 * ⚠️ YASAKLI HESABA GİTMEZ (sahiplenme koşulunda `bannedAt: null`).
 * ⚠️ PAZARLAMA DEĞİL, hesap bilgilendirmesi: kampanya, indirim ya da paket önerisi
 *    içermiyor. Bu yüzden `productUpdates` rızasına bağlı değil. Toplu betikle eski
 *    hesaplara gönderimin KVKK açısından değerlendirmesi operatörün kararı
 *    (landing/src/app/kvkk/page.tsx: zorunlu olmayan ticari ileti açık rızayla).
 * ⚠️ HATA YUTULUYOR. Nöbet ve betik tek bir adres yüzünden düşmemeli.
 */

import prisma from '../db/prisma.js';
import logger from '../logger.js';
import { sendRawEmail } from '../mailer.js';
import { renderHosgeldinEmail } from './templates.js';

const GUN_MS = 24 * 60 * 60 * 1000;
const DAKIKA_MS = 60 * 1000;

/** Kayıttan bu kadar dakika sonra (kullanıcı kararı). */
export const GECIKME_DK = 60;
/** Nöbetin geriye baktığı süre: worker bir süre kapalı kalsa da kaçırılmasın. */
export const SUPURME_PENCERESI_GUN = 3;
export const SUPURME_TAVANI = 50;
/** Gönderim kirası. Mailer zaman aşımlarının (en kötü ~1 dk) çok üstünde olmalı. */
export const KIRA_DK = 15;
/** Alıcıya özgü kalıcı red (RCPT TO 5xx) bu sayıya ulaşınca satır bırakılır (ölü posta kutusu sonsuz denenmesin). */
export const MAKS_DENEME = 5;
/** Nöbet turunun süre sınırı; kalanlar sonraki tura kalır. */
export const TUR_SURESI_MS = 4 * 60 * 1000;
/** Nöbette arka arkaya bu kadar hata gelirse tur kesilir ve soğuma başlar. */
export const SUPURME_ARDISIK_HATA = 3;
export const SOGUMA_MS = 30 * 60 * 1000;
/** Nöbette iki gönderim arası (sağlayıcıya art arda yüklenmemek için). */
export const SUPURME_BEKLEME_MS = 500;
/** Bu yaştan eski hesap "mevcut kullanıcı" metnini alıyor. */
export const MEVCUT_ESIGI_GUN = 7;
export const TOPLU_TAVAN = 100;
export const TOPLU_BEKLEME_MS = 2000;
/** Toplu gönderimde arka arkaya bu kadar hata gelirse dur (sağlayıcı sınırı). */
export const ARDISIK_HATA_SINIRI = 5;
/**
 * Gelen kutusunda görünen gönderen adı. Adres yine `MAIL_FROM` (noreply@):
 * SPF/DKIM o adrese ait. Mektup kurucunun imzasını taşıdığı için gönderen adı
 * da onun; "Okami" yazan bir gönderenden "Ben Kadirhan" diye başlayan mektup
 * çelişkili okunuyor.
 */
export const MEKTUP_GONDEREN_ADI = 'Kadirhan Aydın | Okami';

/* Süreç içi soğuma: kalıcı SMTP arızasında nöbet her beş dakikada sağlayıcıyı
   yeniden zorlamasın. Süreç yeniden başlarsa sıfırlanır; bu kabul edilebilir,
   çünkü deneme sayacı ve kira satırda duruyor. */
let sogumaBitis = 0;

/** Testler için. */
export function sogumayiSifirla() {
  sogumaBitis = 0;
}

const uyku = (ms) => new Promise((coz) => { setTimeout(coz, ms); });

/**
 * Metin türü.
 *   `mevcut`: özellikten önce açılmış hesap ("yakın zamanda kaydoldunuz" yanlış olur)
 *   `davet`:  başkasının çalışma alanına katılan
 *   `yeni`:   kendi hesabını yeni açan
 */
export function hosgeldinTuru({ createdAt, simdi, ekipte }) {
  const acilis = createdAt instanceof Date ? createdAt : new Date(createdAt);
  if (!Number.isNaN(acilis.getTime()) && simdi.getTime() - acilis.getTime() > MEVCUT_ESIGI_GUN * GUN_MS) {
    return 'mevcut';
  }
  return ekipte ? 'davet' : 'yeni';
}

/** Kirası boş ya da süresi dolmuş, deneme hakkı kalmış satır koşulu. */
function uygunKosul(an) {
  const kiraSiniri = new Date(an.getTime() - KIRA_DK * DAKIKA_MS);
  return {
    hosgeldinGonderildiAt: null,
    bannedAt: null,
    hosgeldinDenemeSayisi: { lt: MAKS_DENEME },
    OR: [{ hosgeldinSahiplenildiAt: null }, { hosgeldinSahiplenildiAt: { lt: kiraSiniri } }],
  };
}

/**
 * Kirayı bırakır. Yalnız gönderim denemesi SAYILMAYAN durumlarda (SMTP
 * yapılandırılmamış, adres yok). Başarısız GÖNDERİMDE kira BIRAKILMIYOR
 * (gerekçe dosya başında).
 */
async function kirayiBirak(db, userId) {
  try {
    await db.user.update({
      where: { id: userId },
      data: { hosgeldinSahiplenildiAt: null },
    });
  } catch (err) {
    logger.warn('[hosgeldin] kira bırakılamadı; süresi dolunca kendiliğinden düşecek', { userId, error: err?.message });
  }
}

/**
 * Teslimi işaretler. Bir kez yeniden deniyor: SMTP iletiyi kabul etti, burada
 * düşmek mektubun kira sonrası İKİNCİ KEZ gitmesi demek.
 */
async function teslimiIsaretle(db, userId, an) {
  for (let deneme = 1; deneme <= 2; deneme += 1) {
    try {
      await db.user.update({
        where: { id: userId },
        data: { hosgeldinGonderildiAt: an, hosgeldinSahiplenildiAt: null },
      });
      return true;
    } catch (err) {
      if (deneme === 2) {
        logger.error('[hosgeldin] mektup GİTTİ ama işaretlenemedi; kira düşünce ikinci kez gidebilir', {
          userId, error: err?.message,
        });
      }
    }
  }
  return false;
}

/**
 * SMTP sunucusu ALICIYI kalıcı olarak mı reddetti (olmayan ya da kapalı posta
 * kutusu). ⚠️ `MAIL FROM` reddi (ör. 553 gönderen yetkisiz) ve `AUTH` hatası
 * alıcıya YAZILMIYOR: onlar bizim yapılandırmamızın sorunu, kullanıcının değil.
 */
export function kaliciAliciReddi(sonuc) {
  return String(sonuc?.komut || '').toUpperCase() === 'RCPT TO' && Number(sonuc?.kod) >= 500;
}

async function denemeyiSay(db, userId) {
  try {
    const satir = await db.user.update({
      where: { id: userId },
      data: { hosgeldinDenemeSayisi: { increment: 1 } },
      select: { hosgeldinDenemeSayisi: true },
    });
    return typeof satir?.hosgeldinDenemeSayisi === 'number' ? satir.hosgeldinDenemeSayisi : null;
  } catch (err) {
    logger.warn('[hosgeldin] deneme sayılamadı', { userId, error: err?.message });
    return null;
  }
}

/** `signupMeta` JSON'undan kayıtta yazılan site (yoksa null). */
function kayitSitesiOku(signupMeta) {
  if (!signupMeta || typeof signupMeta !== 'object' || Array.isArray(signupMeta)) return null;
  return typeof signupMeta.website === 'string' ? signupMeta.website : null;
}

/**
 * Tek kullanıcıya hoş geldin mektubu. Asla fırlatmaz.
 *
 * @returns {Promise<{durum:'gonderildi'|'atlandi'|'basarisiz', neden?:string, tur?:string, hata?:string}>}
 */
export async function hosgeldinGonder(userId, { db = prisma, gonder = sendRawEmail, simdi = null } = {}) {
  if (!userId) return { durum: 'atlandi', neden: 'kimlik-yok' };
  const an = simdi instanceof Date ? simdi : new Date();

  let kira;
  try {
    kira = await db.user.updateMany({
      where: { id: userId, ...uygunKosul(an) },
      data: { hosgeldinSahiplenildiAt: an },
    });
  } catch (err) {
    logger.warn('[hosgeldin] sahiplenilemedi', { userId, error: err?.message });
    return { durum: 'basarisiz', neden: 'hata', hata: err?.message };
  }
  if (!kira?.count) return { durum: 'atlandi', neden: 'gonderilmis-kirada-ya-da-yasakli' };

  let user = null;
  try {
    user = await db.user.findUnique({
      where: { id: userId },
      select: { id: true, email: true, name: true, workspaceId: true, createdAt: true },
    });
    if (!user?.email) {
      await kirayiBirak(db, userId);
      return { durum: 'atlandi', neden: 'adres-yok' };
    }

    let oncekiUye = null;
    let site = null;
    let calismaAlani = null;
    if (user.workspaceId) {
      [oncekiUye, site, calismaAlani] = await Promise.all([
        db.user.findFirst({
          where: { workspaceId: user.workspaceId, id: { not: user.id }, createdAt: { lt: user.createdAt } },
          select: { id: true },
        }),
        db.tenant.findFirst({
          where: { workspaceId: user.workspaceId },
          select: { url: true },
          orderBy: { createdAt: 'asc' },
        }),
        db.workspace.findUnique({ where: { id: user.workspaceId }, select: { signupMeta: true } }),
      ]);
    }
    const tur = hosgeldinTuru({ createdAt: user.createdAt, simdi: an, ekipte: Boolean(oncekiUye) });

    const posta = renderHosgeldinEmail({
      ad: user.name,
      tur,
      siteAdresi: site?.url || null,
      kayitSitesi: kayitSitesiOku(calismaAlani?.signupMeta),
    });
    const sonuc = await gonder({
      to: user.email,
      subject: posta.subject,
      html: posta.html,
      text: posta.text,
      fromName: MEKTUP_GONDEREN_ADI,
      purpose: 'hosgeldin',
    });

    if (!sonuc?.delivered) {
      if (sonuc?.configured === false) {
        /* SMTP hiç yok: bu bir gönderim denemesi değil, yapılandırma eksikliği. */
        await kirayiBirak(db, userId);
        return { durum: 'basarisiz', neden: 'smtp-yok' };
      }
      if (kaliciAliciReddi(sonuc)) {
        const deneme = await denemeyiSay(db, userId);
        if (deneme !== null && deneme >= MAKS_DENEME) {
          logger.error('[hosgeldin] alıcı kalıcı olarak reddedildi, deneme hakkı bitti; bir daha denenmeyecek', {
            userId, deneme, error: sonuc?.error,
          });
        }
        return { durum: 'basarisiz', neden: 'alici-reddi', hata: sonuc?.error };
      }
      return { durum: 'basarisiz', neden: 'gonderilemedi', hata: sonuc?.error };
    }
    await teslimiIsaretle(db, userId, an);
    return { durum: 'gonderildi', tur };
  } catch (err) {
    /* Kira bırakılmıyor: süresi dolunca satır yeniden aday olur. Deneme SAYILMIYOR:
       süreç/veritabanı hatası kullanıcının adresiyle ilgili değil. */
    logger.warn('[hosgeldin] gönderilemedi', { userId, error: err?.message });
    return { durum: 'basarisiz', neden: 'hata', hata: err?.message };
  }
}

/**
 * Worker nöbeti: kaydı en az `GECIKME_DK`, en fazla `SUPURME_PENCERESI_GUN`
 * önce yapılmış ve mektup almamış hesaplar.
 *
 * @returns {Promise<{aday:number, gonderilen:number, basarisiz:number, durduruldu:string|null}>}
 */
export async function hosgeldinSupur({
  db = prisma,
  gonder = sendRawEmail,
  simdi = null,
  tavan = SUPURME_TAVANI,
  bekle = uyku,
  beklemeMs = SUPURME_BEKLEME_MS,
  saat = () => Date.now(),
} = {}) {
  if (saat() < sogumaBitis) {
    return { aday: 0, gonderilen: 0, basarisiz: 0, durduruldu: 'soğuma: önceki turda ardışık gönderim hatası' };
  }
  const an = simdi instanceof Date ? simdi : new Date();
  const enGec = new Date(an.getTime() - GECIKME_DK * DAKIKA_MS);
  const enErken = new Date(an.getTime() - SUPURME_PENCERESI_GUN * GUN_MS);
  const adaylar = await db.user.findMany({
    where: { ...uygunKosul(an), createdAt: { gte: enErken, lte: enGec } },
    select: { id: true },
    orderBy: { createdAt: 'asc' },
    take: tavan,
  });

  const baslangic = saat();
  let gonderilen = 0;
  let basarisiz = 0;
  let ardisikHata = 0;
  let durduruldu = null;
  for (let i = 0; i < adaylar.length; i += 1) {
    if (saat() - baslangic > TUR_SURESI_MS) {
      durduruldu = 'tur süresi doldu; kalanlar sonraki turda';
      break;
    }
    /* Enjekte edilmemişse her gönderimde GERÇEK saat: kira zamanı turun
       başlangıcına sabitlenirse uzun turda kira erken düşerdi. */
    const sonuc = await hosgeldinGonder(adaylar[i].id, { db, gonder, simdi: simdi instanceof Date ? simdi : new Date() });
    if (sonuc.durum === 'gonderildi') { gonderilen += 1; ardisikHata = 0; }
    /* Alıcıya özgü red sağlayıcı arızası değil: sigortayı ilerletmiyor. */
    if (sonuc.durum === 'basarisiz') { basarisiz += 1; if (sonuc.neden !== 'alici-reddi') ardisikHata += 1; }
    if (sonuc.neden === 'smtp-yok') { durduruldu = 'SMTP yapılandırılmamış'; break; }
    if (ardisikHata >= SUPURME_ARDISIK_HATA) {
      sogumaBitis = saat() + SOGUMA_MS;
      durduruldu = `arka arkaya ${ardisikHata} gönderim başarısız, ${SOGUMA_MS / DAKIKA_MS} dk soğuma: ${sonuc.hata || sonuc.neden}`;
      logger.error('[hosgeldin] nöbet durdu', { durduruldu });
      break;
    }
    if (sonuc.durum === 'gonderildi' && i < adaylar.length - 1 && beklemeMs > 0) await bekle(beklemeMs);
  }
  return { aday: adaylar.length, gonderilen, basarisiz, durduruldu };
}

/** Kuru koşu çıktısında adresi tam göstermemek için. */
export function adresiMaskele(email) {
  const [yerel = '', alan = ''] = String(email || '').split('@');
  if (!alan) return '***';
  return `${yerel.slice(0, 2)}***@${alan}`;
}

/**
 * Var olan kullanıcılara toplu gönderim. VARSAYILAN KURU KOŞU.
 *
 * ⚠️⚠️ YALNIZ NÖBET PENCERESİNDEN ESKİ HESAPLAR (09-16 denetimi). Önceden yaş
 *    sınırı yoktu: dakikalar önce kaydolmuş (davet ve Google hesapları zaten
 *    doğrulanmış sayılıyor) kullanıcıya mektup bir saat kuralını delerek anında
 *    gidiyordu. Son `SUPURME_PENCERESI_GUN` gün nöbetin işi.
 * ⚠️ Tekrar çalıştırmak güvenli: gönderilenler işaretleniyor, sonraki tur yalnız
 *    kalanları alıyor. Tavan dolduysa sonuç bunu açıkça söylüyor.
 * ⚠️ Doğrulanmamış adresler varsayılanda DIŞARIDA. Nöbetten farklı, bilerek:
 *    eski ve hiç doğrulanmamış hesapların çoğu terk edilmiş ya da sahte; toplu
 *    gönderimde geri dönen e-posta oranı alan adının itibarını düşürür.
 * ⚠️ Arka arkaya `ARDISIK_HATA_SINIRI` hata gelirse duruyor: bu çoğunlukla
 *    sağlayıcının saatlik sınırıdır ve devam etmek her adresi boşa yakar.
 */
export async function hosgeldinToplu({
  db = prisma,
  gonder = sendRawEmail,
  uygula = false,
  tavan = TOPLU_TAVAN,
  beklemeMs = TOPLU_BEKLEME_MS,
  dogrulanmamisDahil = false,
  bekle = uyku,
  simdi = null,
} = {}) {
  const an = simdi instanceof Date ? simdi : new Date();
  const temel = {
    ...uygunKosul(an),
    createdAt: { lt: new Date(an.getTime() - SUPURME_PENCERESI_GUN * GUN_MS) },
  };
  const where = dogrulanmamisDahil ? temel : { ...temel, emailVerifiedAt: { not: null } };

  const [dogrulanmisBekleyen, tumBekleyen] = await Promise.all([
    db.user.count({ where: { ...temel, emailVerifiedAt: { not: null } } }),
    db.user.count({ where: temel }),
  ]);
  const adaylar = await db.user.findMany({
    where,
    select: { id: true, email: true },
    orderBy: { createdAt: 'asc' },
    take: tavan,
  });

  const ozet = {
    kip: uygula ? 'uygula' : 'kuru',
    dogrulanmisBekleyen,
    dogrulanmamisBekleyen: tumBekleyen - dogrulanmisBekleyen,
    secilen: adaylar.length,
    tavanDoldu: adaylar.length >= tavan,
  };
  if (!uygula) {
    /* Operatör NE göndereceğini görsün (09-16 doğrulama bulgusu): kişisel veri
       kullanmadan, eski hesap metninin konusu ve düz metni. */
    const ornekMektup = renderHosgeldinEmail({ ad: null, tur: 'mevcut' });
    return {
      ...ozet,
      ornek: adaylar.slice(0, 10).map((u) => adresiMaskele(u.email)),
      ornekKonu: ornekMektup.subject,
      ornekMetin: ornekMektup.text,
    };
  }

  let gonderilen = 0;
  let atlanan = 0;
  let basarisiz = 0;
  let ardisikHata = 0;
  let durduruldu = null;
  for (let i = 0; i < adaylar.length; i += 1) {
    const sonuc = await hosgeldinGonder(adaylar[i].id, { db, gonder, simdi: simdi instanceof Date ? simdi : new Date() });
    if (sonuc.durum === 'gonderildi') { gonderilen += 1; ardisikHata = 0; }
    if (sonuc.durum === 'atlandi') atlanan += 1;
    /* Alıcıya özgü red sağlayıcı arızası değil: sigortayı ilerletmiyor. */
    if (sonuc.durum === 'basarisiz') { basarisiz += 1; if (sonuc.neden !== 'alici-reddi') ardisikHata += 1; }
    if (sonuc.neden === 'smtp-yok') { durduruldu = 'SMTP yapılandırılmamış'; break; }
    if (ardisikHata >= ARDISIK_HATA_SINIRI) {
      durduruldu = `arka arkaya ${ardisikHata} gönderim başarısız (sağlayıcı sınırı olabilir): ${sonuc.hata || sonuc.neden}`;
      break;
    }
    if (sonuc.durum === 'gonderildi' && i < adaylar.length - 1 && beklemeMs > 0) await bekle(beklemeMs);
  }
  return { ...ozet, gonderilen, atlanan, basarisiz, durduruldu };
}

export default {
  hosgeldinGonder, hosgeldinSupur, hosgeldinToplu, hosgeldinTuru, adresiMaskele, sogumayiSifirla, kaliciAliciReddi,
};
