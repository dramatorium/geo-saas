/**
 * SÜRELİ IP YASAĞI: kuralın TEK yeri.
 *
 * ⚠️⚠️ NEDEN SÜRELİ. Kullanıcı kararı (2026-09-09) ve gerekçesi ölçülebilir bir
 *    gerçeğe dayanıyor: Türkiye'de mobil operatörler CGNAT kullanıyor, yani tek
 *    bir çıkış IP'sinin arkasında binlerce abone olabiliyor; ofis ağında da tek
 *    IP tüm şirket demek. Kalıcı yasak, hedeflediği kişiyi TUTMAZKEN (modemi
 *    kapatıp açan ev kullanıcısı yeni IP alıyor, VPN bir tık) masum müşteriyi
 *    süresiz dışarıda bırakırdı. Süre dolunca satır kendiliğinden geçersiz
 *    oluyor; temizleyen bir iş yazılmadı çünkü sorgular `expiresAt > now` ile
 *    bakıyor.
 *
 * ⚠️⚠️ HESAP YASAĞININ KOPYASI DEĞİL, KARDEŞİ (`hesapYasagi.js`). O bir
 *    KİMLİĞİ kapatıyor ve oturumun doğduğu beş kapıda okunuyor; bu bir AĞ
 *    ADRESİNİ kapatıyor ve yalnız ÖN KAPIDA (kayıt + giriş) okunuyor. İkisini
 *    tek dosyaya katlamak, biri saf/diğeri veritabanına giden iki farklı şeyi
 *    aynı yerde tutmak olurdu.
 *
 * ⚠️⚠️ ORTAK IP KORUMASI. Bir hesabın IP'si otomatik yasaklanmadan önce, o
 *    IP'yi BAŞKA ve yasaklı olmayan bir kullanıcının da kullanıp kullanmadığına
 *    bakılıyor. Kullanıyorsa IP ATLANIYOR ve sebebi çağırana bildiriliyor.
 *    Bu kontrol olmadan tek bir ofis ya da operatör IP'si yüzünden ödeme yapan
 *    müşteriler günlerce dışarıda kalabilirdi; yasağın kendisinden pahalı.
 *
 * ⚠️ IP KAYNAĞI `AuditLog.ip`: ayrı bir "kullanıcı IP geçmişi" tablosu
 *    AÇILMADI, çünkü aynı bilgiyi zaten bu tablo tutuyor (login, login_failed,
 *    parola değişimi vb. hepsi `ip` yazıyor). İkinci bir kayıt yolu açmak, iki
 *    kaynağın ayrı düşmesi demekti.
 *
 * ⚠️ `req.ip` GÜVENİLİR: `server.js` `trust proxy` 1 ile çalışıyor, yani
 *    Caddy'nin arkasındaki gerçek istemci adresi okunuyor. Bu ayar kalkarsa
 *    burada herkes aynı IP'den geliyormuş gibi görünür ve TEK bir yasak tüm
 *    trafiği keser; ayarı oynatan bu dosyaya baksın.
 */

import prisma from '../db/prisma.js';
import { AppError } from '../../middleware/errorHandler.js';

/** Varsayılan yasak süresi (gün). Admin ucu bunu ezebiliyor. */
export const VARSAYILAN_GUN = 7;

/** Bir hesabın kaç günlük geçmişinden IP toplanıyor. */
export const GECMIS_GUN = 30;

/** Tek bir hesap askısında en fazla kaç IP yasaklanır (kaza büyümesin). */
export const EN_FAZLA_IP = 5;

/** Ortak IP kontrolünde "başka kullanıcı da kullandı mı" penceresi (gün). */
export const ORTAKLIK_PENCERESI_GUN = 90;

const GUN_MS = 24 * 60 * 60 * 1000;

/** Kaba IP doğrulaması: boş, aşırı uzun ya da yerel adresleri eler. */
export function ipGecerliMi(ham) {
  const ip = String(ham || '').trim();
  if (!ip || ip.length > 45) return false;
  /* ⚠️ Yerel adresler ASLA yasaklanmıyor. Sağlık kontrolü, iç servisler ve
     yerel geliştirme aynı adresten geliyor; `127.0.0.1`i yasaklamak kendi
     izleme uçlarımızı kapatırdı. */
  if (ip === '127.0.0.1' || ip === '::1' || ip === '::ffff:127.0.0.1') return false;
  return true;
}

/**
 * IP şu an yasaklı mı. Yasaklıysa kaydı, değilse `null` döner.
 *
 * ⚠️ FAIL-OPEN: sorgu patlarsa `null` dönüyor, yani giriş/kayıt AÇIK kalıyor.
 *    Aynı gerekçe bu depodaki diğer koruma katmanlarında da yazılı
 *    (`saglayiciFreni.js`, `jetonButcesi.js`): bir koruma mekanizmasının
 *    arızası yüzünden ürünün ana işini durdurmak, korumanın kendisinden büyük
 *    zarar. Yasak zaten TEK savunma değil; hesap askısı ayrıca duruyor.
 */
export async function ipYasakliMi(ham, { db = prisma, simdi = new Date() } = {}) {
  const ip = String(ham || '').trim();
  if (!ip || !db?.bannedIp?.findFirst) return null;
  try {
    return await db.bannedIp.findFirst({ where: { ip, expiresAt: { gt: simdi } } });
  } catch {
    return null;
  }
}

/** Kapıların fırlatacağı hata (403 + `IP_BANNED`). */
export function ipYasagiHatasi(kayit) {
  const bitis = kayit?.expiresAt ? new Date(kayit.expiresAt) : null;
  const tarih = bitis
    ? bitis.toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', year: 'numeric' })
    : null;
  /* ⚠️ GEREKÇE METNİ BURADA GÖSTERİLMİYOR, bitiş tarihi gösteriliyor. Yasak
     kişiye değil AĞA konuyor: aynı mesajı, yasağı hak etmemiş bir ofis
     çalışanı da görebiliyor. Ona "hesabın kötüye kullanıldı" demek yanlış
     olurdu; ne zaman açılacağını söylemek ve desteğe yönlendirmek doğru. */
  return new AppError(
    tarih
      ? `Bu ağdan giriş ve kayıt geçici olarak kapalı (${tarih} tarihine kadar). Sorun sizde değilse destek ile iletişime geçin.`
      : 'Bu ağdan giriş ve kayıt geçici olarak kapalı. Destek ile iletişime geçin.',
    403,
    { code: 'IP_BANNED', expiresAt: kayit?.expiresAt || null },
  );
}

/**
 * Kapıların tek satırlık kullanımı: yasaklıysa fırlatır.
 *
 * ⚠️ Üç kapı da (kayıt, giriş, Google) BUNU çağırıyor; kuralı kopyalamak, bu
 *    depoda daha önce ölçülmüş bir hataya (bir kapının unutulması) açık kapı
 *    bırakırdı.
 */
export async function ipKapisi(req, { db = prisma, simdi = new Date() } = {}) {
  const kayit = await ipYasakliMi(req?.ip, { db, simdi });
  if (kayit) throw ipYasagiHatasi(kayit);
}

/**
 * Bir hesabın son kullandığı IP'ler (yeniden eskiye, tekilleştirilmiş).
 *
 * ⚠️ Kaynak `AuditLog`: login, login_failed, parola değişimi gibi olayların
 *    hepsi `ip` yazıyor. Ayrı bir IP geçmişi tablosu açmak ikinci bir doğruluk
 *    kaynağı üretirdi.
 */
export async function hesabinIpleri(userId, { db = prisma, gun = GECMIS_GUN, enFazla = EN_FAZLA_IP, simdi = new Date() } = {}) {
  if (!userId || !db?.auditLog?.findMany) return [];
  const esik = new Date(simdi.getTime() - gun * GUN_MS);
  let satirlar = [];
  try {
    satirlar = await db.auditLog.findMany({
      where: { userId, createdAt: { gte: esik } },
      orderBy: { createdAt: 'desc' },
      select: { ip: true },
      take: 500,
    });
  } catch {
    return [];
  }
  const gorulen = [];
  for (const s of satirlar) {
    if (!ipGecerliMi(s?.ip)) continue;
    const ip = String(s.ip).trim();
    if (!gorulen.includes(ip)) gorulen.push(ip);
    if (gorulen.length >= enFazla) break;
  }
  return gorulen;
}

/**
 * Bu IP'yi BAŞKA (ve yasaklı olmayan) bir kullanıcı da kullanıyor mu.
 *
 * ⚠️ YASAKLI KULLANICILAR SAYILMIYOR: aynı kişinin ikinci hesabı ya da aynı
 *    ağdaki ikinci kötüye kullanım, IP'yi "paylaşımlı" göstermemeli. Ölçüt
 *    "burada korunacak MEŞRU biri var mı".
 */
export async function ipPaylasimliMi(ip, userId, { db = prisma, gun = ORTAKLIK_PENCERESI_GUN, simdi = new Date() } = {}) {
  if (!ip || !db?.auditLog?.findMany) return false;
  const esik = new Date(simdi.getTime() - gun * GUN_MS);
  let satirlar = [];
  try {
    satirlar = await db.auditLog.findMany({
      where: { ip, createdAt: { gte: esik } },
      select: { userId: true },
      take: 1000,
    });
  } catch {
    /* Kontrol edilemediyse GÜVENLİ tarafta kal: paylaşımlı say, IP'yi
       yasaklama. Yanlış yasağın bedeli, yasaklanmayan bir IP'den ağır. */
    return true;
  }
  const digerler = [...new Set(satirlar.map((s) => s?.userId).filter((id) => id && id !== userId))];
  if (!digerler.length) return false;
  try {
    const aktif = await db.user.count({ where: { id: { in: digerler }, bannedAt: null } });
    return aktif > 0;
  } catch {
    return true;
  }
}

/**
 * IP'leri süreli yasaklar. Paylaşımlı olanları ATLAR.
 *
 * @returns {{yasaklanan:string[], atlanan:string[]}}
 */
export async function ipleriYasakla(ipler, {
  db = prisma, userId = null, adminId = null, gun = VARSAYILAN_GUN,
  reason = null, simdi = new Date(),
} = {}) {
  const yasaklanan = [];
  const atlanan = [];
  const bitis = new Date(simdi.getTime() + Math.max(1, Number(gun) || VARSAYILAN_GUN) * GUN_MS);
  for (const ham of Array.isArray(ipler) ? ipler : []) {
    const ip = String(ham || '').trim();
    if (!ipGecerliMi(ip)) { atlanan.push(ip); continue; }
    if (await ipPaylasimliMi(ip, userId, { db, simdi })) { atlanan.push(ip); continue; }
    try {
      /* ⚠️ `upsert`: aynı IP ikinci kez yasaklanınca yeni satır değil, süresi
         UZAYAN tek satır. Kopya satırlar "hangisi geçerli" sorusunu doğurur. */
      await db.bannedIp.upsert({
        where: { ip },
        create: { ip, expiresAt: bitis, reason, userId, createdById: adminId },
        update: { expiresAt: bitis, reason, userId, createdById: adminId },
      });
      yasaklanan.push(ip);
    } catch {
      atlanan.push(ip);
    }
  }
  return { yasaklanan, atlanan };
}
