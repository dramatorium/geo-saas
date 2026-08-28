/**
 * Blog yazıları — panel (ADMIN) ve genel okuma uçları.
 *
 * 08-15 kullanıcı isteği: "blog için ayrı panel sistemi, o panelde blog yazılıp
 * paylaşılabilir olsun". Öncesinde yazılar `landing/src/lib/yazilar.ts` içinde
 * sabit bir diziydi ve yeni yazı yayınlamak DEPLOY gerektiriyordu.
 *
 * ⚠️⚠️ İKİ AYRI OKUYUCU VAR, KARIŞTIRMA:
 *    · `listele`/`getir` (ADMIN)  -> taslaklar DÂHİL, panel bunları gösteriyor
 *    · `genelListe`/`genelGetir`  -> YALNIZ yayında olanlar, Next bunları çekiyor
 *    Genel uçta taslak sızarsa yayımlanmamış metin siteye düşer.
 */
import prisma from '../services/db/prisma.js';
import { AppError } from '../middleware/errorHandler.js';
import { yeniden } from '../services/blog/nextYenile.js';

/* ——— DOĞRULAMA ———
   ⚠️ Panel doğrulaması YETMEZ: uç doğrudan da çağrılabilir. Biçim burada
      zorlanıyor, çünkü bozuk bir `bolumler` landing tarafında sessizce boş
      bölüm çizer (hata vermez, sadece yazı yarım görünür). */
const DILIM_DESENI = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/**
 * `dilim` benzersizlik yarışını 409'a çevirir.
 *
 * ⚠️⚠️ 2026-08-28: `olustur`/`guncelle` OKU-SONRA-YAZ yapıyor
 *    (`findUnique(dilim)` -> `create/update`). İki ADMIN aynı anda aynı adresle
 *    kaydederse ikinci yazma veritabanı kısıtına takılıp `P2002` alıyordu ve
 *    hiçbir yerde yakalanmıyordu: kullanıcı prod'da "Beklenmeyen bir sunucu
 *    hatası oluştu." (500) görüyordu, oysa hata KULLANICI HATASI ve tam
 *    karşılığı zaten yazılı: "Bu adres zaten kullanılıyor." (409).
 *    Aynı sınıf `controllers/authController.js`te (3 yerde) düzgün 409'a
 *    çevriliyor; desen oradan alındı.
 * ⚠️ Oku-sonra-yaz kontrolü KALDIRILMADI: yarış dışındaki normal durumda
 *    kullanıcıya boşuna bir veritabanı hatası ürettirmemek daha iyi; buradaki
 *    yakalama o kontrolün ATLADIĞI dar pencereyi kapatıyor.
 */
function adresCakismasi(err) {
  if (err?.code === 'P2002') throw new AppError('Bu adres zaten kullanılıyor.', 409);
  throw err;
}

/**
 * Prisma "kayıt yok" hatasını 404'e çevirir, DİĞER HER HATAYI yukarı fırlatır.
 *
 * ⚠️⚠️ 2026-08-28: `yayindanKaldir`/`sil` `.catch(() => null)` ile HER Prisma
 *    hatasını yutuyordu; bağlantı kopması da operatöre "Yazı bulunamadı." (404)
 *    olarak dönüyordu, yani arıza yanlış katmanda aranıyordu. Prisma
 *    "bulunamadı"yı `P2025` ile söylüyor.
 */
function kayitYok(err) {
  if (err?.code === 'P2025') return null;
  throw err;
}

function metin(v, ad, { zorunlu = true, tavan = 400 } = {}) {
  const s = typeof v === 'string' ? v.trim() : '';
  if (!s) {
    if (zorunlu) throw new AppError(`${ad} boş olamaz.`, 400);
    return null;
  }
  if (s.length > tavan) throw new AppError(`${ad} en fazla ${tavan} karakter olabilir.`, 400);
  return s;
}

function metinDizisi(v, ad, { tavan = 40, uzunluk = 4000 } = {}) {
  if (v === undefined || v === null) return [];
  if (!Array.isArray(v)) throw new AppError(`${ad} bir liste olmalı.`, 400);
  if (v.length > tavan) throw new AppError(`${ad} en fazla ${tavan} öğe alabilir.`, 400);
  return v
    .map((x) => (typeof x === 'string' ? x.trim() : ''))
    .filter(Boolean)
    .map((x) => {
      if (x.length > uzunluk) throw new AppError(`${ad} içindeki bir metin çok uzun.`, 400);
      return x;
    });
}

/* Bölümler landing'deki `RehberBolum` ile birebir aynı şekle indirgeniyor:
   { baslik, paragraflar?, liste? }. Fazla alan atılıyor. */
function bolumleriDogrula(v) {
  if (v === undefined || v === null) return [];
  if (!Array.isArray(v)) throw new AppError('Bölümler bir liste olmalı.', 400);
  if (v.length > 40) throw new AppError('En fazla 40 bölüm eklenebilir.', 400);
  return v.map((b, i) => {
    const baslik = metin(b && b.baslik, `Bölüm ${i + 1} başlığı`, { tavan: 200 });
    const paragraflar = metinDizisi(b && b.paragraflar, `Bölüm ${i + 1} paragrafları`);
    const liste = metinDizisi(b && b.liste, `Bölüm ${i + 1} maddeleri`, { uzunluk: 600 });
    if (!paragraflar.length && !liste.length) {
      throw new AppError(`Bölüm ${i + 1} boş: en az bir paragraf ya da madde gerekiyor.`, 400);
    }
    const kayit = { baslik };
    if (paragraflar.length) kayit.paragraflar = paragraflar;
    if (liste.length) kayit.liste = liste;
    return kayit;
  });
}

function govdeyiOku(body) {
  const dilim = metin(body?.dilim, 'Adres (dilim)', { tavan: 120 });
  if (!DILIM_DESENI.test(dilim)) {
    throw new AppError('Adres yalnız küçük harf, rakam ve tire içerebilir (örnek: yazinin-adresi).', 400);
  }
  return {
    dilim,
    baslik: metin(body?.baslik, 'Başlık', { tavan: 200 }),
    /* ⚠️ 160 KARAKTER: özet hem liste kartında hem meta açıklamasında
       kullanılıyor; aşarsa arama sonucunda cümle yarım görünür. */
    ozet: metin(body?.ozet, 'Özet', { tavan: 160 }),
    giris: metinDizisi(body?.giris, 'Giriş paragrafları'),
    bolumler: bolumleriDogrula(body?.bolumler),
    rehberler: metinDizisi(body?.rehberler, 'İlgili rehberler', { tavan: 10, uzunluk: 120 }),
    yazar: metin(body?.yazar, 'Yazar', { zorunlu: false, tavan: 120 }),
    yontemNotu: metin(body?.yontemNotu, 'Yöntem notu', { zorunlu: false, tavan: 1200 }),
  };
}

/* ——— PANEL UÇLARI (ADMIN) ——— */

/* ⚠️⚠️ LİSTE TAVANI (2026-08-28 denetim bulgusu). İki liste ucu da `take`
   taşımıyordu ve tabloyu BÜTÜN olarak döndürüyordu; `genelListe` üstelik
   kimlik doğrulaması olmadan herkese açık. Kardeş yüzey
   (`guncellemeController`) aynı turda aynı tavana bağlandı, ikisi ayrışmasın.
   ⚠️ SAYFALAMA YOK ve bu bilinçli: tavanı aşan blog sayısına daha ulaşılmadı.
      Aşıldığı gün doğru hamle tavanı büyütmek DEĞİL, sayfalama eklemek;
      sessizce düşen en eski yazılar Next tarafında görünmez olur. */
const LISTE_TAVANI = 200;

export async function listele(_req, res) {
  const yazilar = await prisma.blogYazisi.findMany({
    orderBy: [{ yayinTarihi: 'desc' }, { updatedAt: 'desc' }],
    take: LISTE_TAVANI,
    select: {
      id: true, dilim: true, baslik: true, ozet: true, durum: true,
      yayinTarihi: true, updatedAt: true, yazar: true,
    },
  });
  res.status(200).json({ error: false, yazilar });
}

export async function getir(req, res) {
  const yazi = await prisma.blogYazisi.findUnique({ where: { id: req.params.id } });
  if (!yazi) throw new AppError('Yazı bulunamadı.', 404);
  res.status(200).json({ error: false, yazi });
}

export async function olustur(req, res) {
  const veri = govdeyiOku(req.body);
  const varMi = await prisma.blogYazisi.findUnique({ where: { dilim: veri.dilim }, select: { id: true } });
  if (varMi) throw new AppError('Bu adres zaten kullanılıyor.', 409);
  const yazi = await prisma.blogYazisi.create({
    data: { ...veri, olusturan: req.user?.sub || null },
  }).catch(adresCakismasi);
  res.status(201).json({ error: false, yazi });
}

export async function guncelle(req, res) {
  const veri = govdeyiOku(req.body);
  const mevcut = await prisma.blogYazisi.findUnique({ where: { id: req.params.id } });
  if (!mevcut) throw new AppError('Yazı bulunamadı.', 404);
  if (veri.dilim !== mevcut.dilim) {
    const cakisma = await prisma.blogYazisi.findUnique({ where: { dilim: veri.dilim }, select: { id: true } });
    if (cakisma) throw new AppError('Bu adres zaten kullanılıyor.', 409);
  }
  const yazi = await prisma.blogYazisi
    .update({ where: { id: req.params.id }, data: veri })
    /* ⚠️ İKİ FARKLI YARIŞ, İKİ FARKLI CEVAP: adres bu arada kapılmış olabilir
       (P2002 -> 409) ya da kaydın kendisi silinmiş olabilir (P2025 -> 404).
       İkisi de kullanıcı hatası; başka her kod yukarı çıkıyor (500 + log). */
    .catch((err) => {
      if (err?.code === 'P2025') throw new AppError('Yazı bulunamadı.', 404);
      return adresCakismasi(err);
    });
  /* Yayındaki bir yazı düzenlendiyse site kopyası bayat kalmasın. Eski adres
     de yenileniyor: dilim değiştiyse iki yol da tazelenmeli. */
  if (yazi.durum === 'YAYINDA') await yeniden([mevcut.dilim, yazi.dilim]);
  res.status(200).json({ error: false, yazi });
}

export async function yayinla(req, res) {
  const mevcut = await prisma.blogYazisi.findUnique({ where: { id: req.params.id } });
  if (!mevcut) throw new AppError('Yazı bulunamadı.', 404);
  if (!Array.isArray(mevcut.bolumler) || mevcut.bolumler.length === 0) {
    throw new AppError('Bölümü olmayan yazı yayınlanamaz.', 400);
  }
  const yazi = await prisma.blogYazisi.update({
    where: { id: req.params.id },
    data: {
      durum: 'YAYINDA',
      /* ⚠️ TARİH BİR KEZ YAZILIYOR. Sonraki düzenlemeler tarihi
         DEĞİŞTİRMİYOR; yoksa eski bir yazıyı düzeltmek onu listenin başına
         fırlatır ve okura "yeni yazı" gibi görünürdü. */
      yayinTarihi: mevcut.yayinTarihi || new Date(),
    },
  });
  await yeniden([yazi.dilim]);
  res.status(200).json({ error: false, yazi });
}

export async function yayindanKaldir(req, res) {
  const yazi = await prisma.blogYazisi.update({
    where: { id: req.params.id },
    data: { durum: 'TASLAK' },
  }).catch(kayitYok);
  if (!yazi) throw new AppError('Yazı bulunamadı.', 404);
  await yeniden([yazi.dilim]);
  res.status(200).json({ error: false, yazi });
}

export async function sil(req, res) {
  const yazi = await prisma.blogYazisi.delete({ where: { id: req.params.id } }).catch(kayitYok);
  if (!yazi) throw new AppError('Yazı bulunamadı.', 404);
  await yeniden([yazi.dilim]);
  res.status(200).json({ error: false });
}

/* ——— GENEL UÇLAR (Next bunları çekiyor) ———
   ⚠️⚠️ YALNIZ YAYINDA OLANLAR. Taslak sızarsa yayımlanmamış metin siteye düşer.
   ⚠️ Kimlik doğrulaması YOK, bilerek: içerik zaten kamuya açık ve Next bu uçları
      sunucu tarafında çağırıyor. */
export async function genelListe(_req, res) {
  const yazilar = await prisma.blogYazisi.findMany({
    where: { durum: 'YAYINDA' },
    orderBy: { yayinTarihi: 'desc' },
    take: LISTE_TAVANI,
    select: { dilim: true, baslik: true, ozet: true, yayinTarihi: true, yazar: true },
  });
  res.status(200).json({ error: false, yazilar });
}

export async function genelGetir(req, res) {
  const yazi = await prisma.blogYazisi.findFirst({
    where: { dilim: req.params.dilim, durum: 'YAYINDA' },
    select: {
      dilim: true, baslik: true, ozet: true, yayinTarihi: true, yazar: true,
      yontemNotu: true, giris: true, bolumler: true, rehberler: true,
    },
  });
  if (!yazi) throw new AppError('Yazı bulunamadı.', 404);
  res.status(200).json({ error: false, yazi });
}
