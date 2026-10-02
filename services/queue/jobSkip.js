/**
 * "ATLANDI" kaydı: plan/kota kararıyla HİÇ ÜRETİLMEMİŞ işlerin izlenebilir hâli.
 *
 * ⚠️⚠️ NEDEN VAR (08-14, dördüncü tur). Boost üretimi plan/kota kapısının
 *    arkasına alındığında reddedilen iş FIRLATMIYOR (bilerek: `attempts:5` ile beş
 *    kez tekrarlanmasının anlamı yok). Sonuç: BullMQ işi başarıyla biter, worker
 *    `completed` olayında izleyiciye **COMPLETED** yazar ve izlemede "başarıyla
 *    tamamlandı" gibi durur. Yani ürünün "bu hafta senin için şunu ürettim"
 *    kaydı, hiçbir şey üretilmemişken de aynı görünüyordu.
 *
 * ⚠️⚠️ ŞEMA AÇILDI (08-14, beşinci tur): artık `JobStatus.SKIPPED` + iki kolon
 *    (`JobQueueTracker.skipCode` / `skipReason`) var, TEK DOĞRULUK KAYNAĞI onlar.
 *    Önceki turun `errorLog`a yazdığı `ATLANDI::KOD::sebep` damgası, sırf şema o
 *    turda kapalı olduğu için kurulmuştu ve çalışıyordu; ama `errorLog` HATA
 *    KANALI: `getOnboardingStatus` o kolonu HAM döndürüyor, panel de kırmızı
 *    kutuda basıyor (public/app.js:1276), yani plan kararı arıza gibi görünme
 *    riski taşıyordu.
 *    Damga OKUMA yolunda hâlâ destekleniyor (silme, migration'dan ÖNCE yazılmış
 *    satırlar var) ve YAZMA yolunda geçici olarak sürüyor; gerekçe:
 *    `controllers/dashboardController.js` (başka ajanın dosyası) `atlamaCoz`u
 *    `j.errorLog` ile çağırıyor. O satır `atlamaCoz(j)`ye çevrildiği an
 *    `jobTracker.js`teki tek satırlık köprü (`errorLog: atlamaNotu(...)`)
 *    silinebilir; sözleşme (outcome/skipped/skipCode/skipReason/skipLabel)
 *    değişmez.
 * ⚠️ Admin'in "Hatalı job" listesi `status IN (FAILED, PAUSED)` süzüyor; SKIPPED
 *    oraya DÜŞMEZ (test/is-atlama-kaydi.test.js ile kilitli).
 *
 * ⚠️ KOD TÜRETME BURADA (kapının içinde değil): sebep dizelerini
 *    `services/boost/boostQuota.js` ve `services/content/contentDrafts.js`
 *    üretiyor, ikisi de bu turda başka bir ajanın kapsamında. `atlamaKodu`
 *    onların ürettiği GERÇEK dizelerle testte kilitli (`test/is-atlama-kaydi.test.js`),
 *    yani metin değişirse test kırılır. Kapılara `kod` alanı eklenirse bu eşleme
 *    silinmeli, tek doğruluk kaynağı kapı olmalı.
 */

export const ATLAMA_ONEKI = 'ATLANDI::';
const AYRAC = '::';

/** `JobStatus.SKIPPED`, izleyicinin "bitti ama üretmedi" durumu. */
export const ATLAMA_DURUMU = 'SKIPPED';

/** Panelin çevireceği makine kodları. Yeni kod eklerken `KOD_ETIKETLERI`ni de doldur. */
export const ATLAMA_KODLARI = Object.freeze({
  PLAN: 'PLAN',
  KOTA: 'KOTA',
  TEKRAR: 'TEKRAR',
  BILINMEYEN: 'BILINMEYEN',
});

/* Sunucunun önerdiği kısa Türkçe etiket. Panel isterse kendi cümlesini kurar;
   alan yine de dolu gelir ki yeni bir kod eklendiğinde ekranda ham sabit
   (`PLAN`) görünmesin. */
const KOD_ETIKETLERI = Object.freeze({
  PLAN: 'Paketiniz kapsamıyor',
  KOTA: 'Aylık kota dolu',
  TEKRAR: 'Aynı iş zaten kuyrukta',
  BILINMEYEN: 'Atlandı',
});

export function atlamaEtiketi(kod) {
  return KOD_ETIKETLERI[kod] || KOD_ETIKETLERI.BILINMEYEN;
}

/**
 * Kapının insan-okur sebebinden makine kodu türetir.
 * ⚠️ SIRA ÖNEMLİ: "aylık ... kotası dolu" önce bakılır, yoksa "plan kullanım
 *    limiti dolu" gibi ikisini de içeren dizeler yanlış kovaya düşer.
 */
export function atlamaKodu(sebep) {
  const metin = String(sebep || '');
  if (!metin.trim()) return ATLAMA_KODLARI.BILINMEYEN;
  /* ⚠️⚠️ "KREDİ" DE KOTA SAYILIYOR (2026-10-02). Kota kovaları tek bir kredi
     bakiyesine indirildi ve kapıların sebep cümlesi "kotası dolu" yerine
     "kredi yetmiyor" demeye başladı; bu satır güncellenmeseydi her kredi
     atlaması BILINMEYEN koduyla kaydedilir ve operatör ekranında "sebebi
     bilinmiyor" diye görünürdü.
     ⚠️ SIRA ANLAMLI: kredi/kota testi `plan|paket`ten ÖNCE. "Bu pakette kredi
        yetmiyor" gibi bir cümle ikisini birden içeriyor ve asıl sebep
        kredidir; ters sırada PLAN koduyla kaydedilirdi. */
  if (/kota|kredi/i.test(metin)) return ATLAMA_KODLARI.KOTA;
  if (/zaten kuyrukta|tekrar işlenmedi/i.test(metin)) return ATLAMA_KODLARI.TEKRAR;
  if (/plan|paket/i.test(metin)) return ATLAMA_KODLARI.PLAN;
  return ATLAMA_KODLARI.BILINMEYEN;
}

/**
 * `JobQueueTracker.errorLog`a yazılacak damgalı not (GEÇİŞ KÖPRÜSÜ).
 * Asıl kayıt artık `atlamaAlanlari` ile kolonlara gidiyor; bu not yalnız
 * `controllers/dashboardController.js` hâlâ `atlamaCoz(j.errorLog)` çağırdığı
 * için yazılıyor. O çağrı `atlamaCoz(j)` olduğunda burası da yazan yerler de
 * silinebilir (okuma yolu damgayı desteklemeye devam etmeli: migration'dan önce
 * yazılmış satırlar var).
 * @param {string} sebep  kapının döndürdüğü insan-okur sebep
 * @param {string} [kod]  verilmezse sebepten türetilir
 */
export function atlamaNotu(sebep, kod = null) {
  const gercekKod = kod && ATLAMA_KODLARI[kod] ? kod : atlamaKodu(sebep);
  const temizSebep = String(sebep || '').replace(/\s+/g, ' ').trim().slice(0, 400)
    || atlamaEtiketi(gercekKod);
  return `${ATLAMA_ONEKI}${gercekKod}${AYRAC}${temizSebep}`;
}

/** Sonuç nesnesini tek yerde kurar (kod normalizasyonu + etiket dolgusu). */
function atlamaSonucu(kodHam, sebepHam) {
  const kod = ATLAMA_KODLARI[kodHam] || ATLAMA_KODLARI.BILINMEYEN;
  return {
    atlandi: true,
    kod,
    sebep: String(sebepHam || '').trim() || atlamaEtiketi(kod),
    etiket: atlamaEtiketi(kod),
  };
}

/** Yalnız damgalı serbest metni çözer (migration ÖNCESİ satırlar + köprü). */
function damgayiCoz(errorLog) {
  const metin = String(errorLog || '');
  if (!metin.startsWith(ATLAMA_ONEKI)) return null;
  const govde = metin.slice(ATLAMA_ONEKI.length);
  const ayracIndex = govde.indexOf(AYRAC);
  const kodHam = ayracIndex === -1 ? govde : govde.slice(0, ayracIndex);
  const sebep = ayracIndex === -1 ? '' : govde.slice(ayracIndex + AYRAC.length);
  return atlamaSonucu(kodHam, sebep);
}

/**
 * Atlama bilgisini çözer. İki girdi de kabul edilir:
 *   - `JobQueueTracker` SATIRI (tercih edilen): `status`/`skipCode`/`skipReason`
 *     kolonlarından okur, kolonlar boşsa `errorLog` damgasına düşer.
 *   - serbest METİN (eski çağıranlar + migration öncesi satırlar): damga arar.
 * Atlama yoksa `null` döner (gerçek hata kaydıdır, dokunma).
 *
 * ⚠️ SATIR YOLU NEDEN KOLONA ÖNCELİK VERİYOR: damga silinebilir bir köprü, kolon
 *    kalıcı sözleşme. `status === 'SKIPPED'` ama kolon boşsa (elle müdahale ya da
 *    henüz güncellenmemiş bir çağıran) bilgi kaybolmasın diye BILINMEYEN koduyla
 *    yine atlama döner: durumun kendisi zaten "üretim yok" diyor.
 *
 * @param {string|{status?:string, skipCode?:string|null, skipReason?:string|null, errorLog?:string|null}|null} kaynak
 * @returns {{atlandi: true, kod: string, sebep: string, etiket: string}|null}
 */
export function atlamaCoz(kaynak) {
  if (!kaynak) return null;
  if (typeof kaynak === 'string') return damgayiCoz(kaynak);
  if (typeof kaynak !== 'object') return null;

  const kolonKodu = typeof kaynak.skipCode === 'string' ? kaynak.skipCode.trim() : '';
  const kolonSebebi = typeof kaynak.skipReason === 'string' ? kaynak.skipReason.trim() : '';
  if (kolonKodu || kolonSebebi) return atlamaSonucu(kolonKodu, kolonSebebi);
  const damga = damgayiCoz(kaynak.errorLog);
  if (damga) return damga;
  if (kaynak.status === ATLAMA_DURUMU) return atlamaSonucu(ATLAMA_KODLARI.BILINMEYEN, '');
  return null;
}

/**
 * İzleyiciye YAZILACAK atlama alanları. Tek yerde durmasının nedeni: durumu
 * (`SKIPPED`) ve gerekçe kolonlarını ayrı ayrı yazan iki çağıran çıkarsa biri
 * diğerini unutur ve satır yarım kalır.
 * @param {{kod?: string, sebep?: string}|null} atlama
 */
export function atlamaAlanlari(atlama) {
  if (!atlama) return null;
  const kod = ATLAMA_KODLARI[atlama.kod] || ATLAMA_KODLARI.BILINMEYEN;
  const sebep = String(atlama.sebep || '').replace(/\s+/g, ' ').trim().slice(0, 400)
    || atlamaEtiketi(kod);
  return { status: ATLAMA_DURUMU, skipCode: kod, skipReason: sebep };
}

/**
 * İşlemci sonucundan atlama bilgisini çıkarır.
 * Sözleşme: `{ skipped: 'sebep', skipKod?: 'PLAN' }`. `skipped` boş/undefined ise
 * iş gerçekten ÜRETMİŞTİR.
 * ⚠️ `skipped` bilerek DİZE: mevcut testler (`boost-uretim-kotasi`) sebebi
 *    üzerinde regex kuruyor, boolean'a çevirmek onları sessizce zayıflatırdı.
 */
export function sonucAtlamasi(result) {
  const sebep = result?.skipped;
  if (typeof sebep !== 'string' || !sebep.trim()) return null;
  const kod = result?.skipKod && ATLAMA_KODLARI[result.skipKod]
    ? result.skipKod
    : atlamaKodu(sebep);
  return { kod, sebep: sebep.trim() };
}

export default {
  ATLAMA_ONEKI,
  ATLAMA_DURUMU,
  ATLAMA_KODLARI,
  atlamaEtiketi,
  atlamaKodu,
  atlamaNotu,
  atlamaAlanlari,
  atlamaCoz,
  sonucAtlamasi,
};
