/**
 * Güncelleme kayıtları (changelog) — panel (ADMIN) ve genel okuma uçları.
 *
 * 08-16 kullanıcı isteği: "aynı yazı olayını güncellemeler kısmı içinde yap,
 * elle yazmak istiyorum". Blogla aynı sözleşme, daha basit gövde.
 *
 * ⚠️⚠️ İKİ AYRI OKUYUCU: `listele`/`getir` (ADMIN) taslakları DA döndürüyor,
 *    `genelListe` yalnız yayında olanları. Taslak sızarsa yayımlanmamış bir
 *    değişiklik duyurusu siteye düşer.
 *
 * ⚠️ SAYFANIN KENDİ KURALI KORUNUYOR (`degisiklikler/page.tsx` notundan):
 *    "müşterinin GÖRDÜĞÜ değişiklik yazılır; iç refactor, yorum düzeltmesi,
 *    bağımlılık yükseltmesi YAZILMAZ". Bu kod onu zorlayamaz ama panel metni
 *    hatırlatıyor.
 */
import prisma from '../services/db/prisma.js';
import { AppError } from '../middleware/errorHandler.js';
import { yeniden } from '../services/blog/nextYenile.js';

/**
 * Liste tavanı.
 *
 * ⚠️⚠️ 2026-08-28: iki liste de `take` TAŞIMIYORDU ve `genelListe` KİMLİK
 *    DOĞRULAMASIZ, yani herkese açık bir uç tabloyu bütün olarak döndürüyordu.
 *    Changelog satırı ucuz ama sınırsız: yıllar içinde birikmiş bir tablo hem
 *    tek istekte tüm satırları taşır hem de landing sayfasını şişirir.
 * ⚠️ Sayfalama BİLEREK yok: changelog "yeniden eskiye" okunuyor ve sıralama
 *    `tarih desc`, yani tavan aşılırsa kaybolan şey EN ESKİ girdiler oluyor.
 *    Bu, sayfanın kendi vaadiyle ("tarihli, kısa") tutarlı. Gerçekten 200'ü
 *    aşan bir changelog olursa doğru çözüm sayfalama, tavanı büyütmek değil.
 */
const LISTE_TAVANI = 200;

/**
 * Prisma "kayıt yok" hatasını 404'e çevirir, DİĞER HER HATAYI yukarı fırlatır.
 *
 * ⚠️⚠️ 2026-08-28: dört uçta `.catch(() => null)` vardı ve HER Prisma hatasını
 *    yutuyordu. Bağlantı kopması, kolon uyuşmazlığı, geçersiz veri; hepsi
 *    operatöre "Kayıt bulunamadı." (404) olarak dönüyordu, yani arıza yanlış
 *    katmanda aranıyordu. Bu depoda aynı sınıf (sağlayıcı hatasını yutmak)
 *    iyzico `errorCode`u kaybolduğunda günlere mal oldu.
 *    Prisma "bulunamadı"yı `P2025` ile söylüyor; başka her kod fırlıyor ve
 *    `errorHandler` onu 500 + log yapıyor.
 */
function kayitYok(err) {
  if (err?.code === 'P2025') return null;
  throw err;
}

function metin(v, ad, tavan) {
  const s = typeof v === 'string' ? v.trim() : '';
  if (!s) throw new AppError(`${ad} boş olamaz.`, 400);
  if (s.length > tavan) throw new AppError(`${ad} en fazla ${tavan} karakter olabilir.`, 400);
  return s;
}

function govdeyiOku(body) {
  const ham = String(body?.tarih || '').trim();
  const tarih = new Date(ham);
  if (!ham || Number.isNaN(tarih.getTime())) {
    throw new AppError('Tarih geçersiz (YYYY-AA-GG bekleniyor).', 400);
  }
  return {
    baslik: metin(body?.baslik, 'Başlık', 200),
    /* ⚠️ 1200 karakter: changelog girdisi kısa olmalı, sayfanın kendi vaadi
       "tarihli, kısa, abartısız". Uzun anlatım blogun işi. */
    metin: metin(body?.metin, 'Metin', 1200),
    tarih,
  };
}

/* ——— PANEL (ADMIN) ——— */

export async function listele(_req, res) {
  const kayitlar = await prisma.guncellemeKaydi.findMany({
    orderBy: [{ tarih: 'desc' }, { updatedAt: 'desc' }],
    take: LISTE_TAVANI,
  });
  res.status(200).json({ error: false, kayitlar });
}

export async function getir(req, res) {
  const kayit = await prisma.guncellemeKaydi.findUnique({ where: { id: req.params.id } });
  if (!kayit) throw new AppError('Kayıt bulunamadı.', 404);
  res.status(200).json({ error: false, kayit });
}

export async function olustur(req, res) {
  const kayit = await prisma.guncellemeKaydi.create({
    data: { ...govdeyiOku(req.body), olusturan: req.user?.sub || null },
  });
  res.status(201).json({ error: false, kayit });
}

export async function guncelle(req, res) {
  const kayit = await prisma.guncellemeKaydi
    .update({ where: { id: req.params.id }, data: govdeyiOku(req.body) })
    .catch(kayitYok);
  if (!kayit) throw new AppError('Kayıt bulunamadı.', 404);
  if (kayit.durum === 'YAYINDA') await yeniden([], ['/degisiklikler']);
  res.status(200).json({ error: false, kayit });
}

export async function yayinla(req, res) {
  const kayit = await prisma.guncellemeKaydi
    .update({ where: { id: req.params.id }, data: { durum: 'YAYINDA' } })
    .catch(kayitYok);
  if (!kayit) throw new AppError('Kayıt bulunamadı.', 404);
  await yeniden([], ['/degisiklikler']);
  res.status(200).json({ error: false, kayit });
}

export async function yayindanKaldir(req, res) {
  const kayit = await prisma.guncellemeKaydi
    .update({ where: { id: req.params.id }, data: { durum: 'TASLAK' } })
    .catch(kayitYok);
  if (!kayit) throw new AppError('Kayıt bulunamadı.', 404);
  await yeniden([], ['/degisiklikler']);
  res.status(200).json({ error: false, kayit });
}

export async function sil(req, res) {
  const kayit = await prisma.guncellemeKaydi.delete({ where: { id: req.params.id } }).catch(kayitYok);
  if (!kayit) throw new AppError('Kayıt bulunamadı.', 404);
  await yeniden([], ['/degisiklikler']);
  res.status(200).json({ error: false });
}

/* ——— GENEL (Next çekiyor) ——— */

export async function genelListe(_req, res) {
  const kayitlar = await prisma.guncellemeKaydi.findMany({
    where: { durum: 'YAYINDA' },
    orderBy: { tarih: 'desc' },
    select: { id: true, baslik: true, metin: true, tarih: true },
    take: LISTE_TAVANI,
  });
  res.status(200).json({ error: false, kayitlar });
}
