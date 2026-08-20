/**
 * OAuth `state`ini İSTEYEN TARAYICIYA bağlayan ortak katman.
 *
 * ⚠️⚠️ NEDEN VAR (08-20 denetimi, İKİ akışta birden ölçüldü). İmzalı bir state
 *    tek başına "bu akışı bu tarayıcı başlattı" demiyor, yalnız "bu state'i biz
 *    ürettik" diyor. Saldırgan meşru bir kullanıcı olarak KENDİ state'ini alıp
 *    kurbanı o state ile onay ekranına düşürdüğünde, Google kurbanın `code`unu
 *    saldırganın state'iyle geri getiriyor ve sunucu ikisini eşleştiriyor:
 *      · Giriş akışında sonuç, kurbanın tarayıcısında SALDIRGANIN oturumu
 *        (kurbanın girdiği TCKN/adres/telefon saldırganın hesabına düşüyor).
 *      · Search Console akışında sonuç, KURBANIN Search Console yetkisinin
 *        saldırganın tenant'ına bağlanması (kurbanın arama verisi okunuyor).
 *    Bağ şöyle kuruluyor: rastgele bir nonce üretiliyor, HAM hâli `HttpOnly`
 *    çereze, yalnız SHA-256 ÖZETİ state JWT'sine giriyor. Çerez okunsa state
 *    üretilemiyor, state okunsa çerez üretilemiyor.
 *
 * ⚠️⚠️ ORTAK MODÜL, ÇÜNKÜ İKİ AKIŞ AYNI HATAYA AYNI ANDA DÜŞTÜ. Kopyalamak bu
 *    deponun en pahalı hata sınıfı (elle ikiz: biri güncellenir öteki kalır) ve
 *    burada kalan taraf bir GÜVENLİK açığı olurdu.
 *
 * ⚠️ Çerez yolu DAR tutuluyor (yalnız ilgili callback ucu): uygulamanın geri
 *    kalanı bu çerezi hiç görmüyor. Uygulama Bearer JWT kullanıyor ve
 *    `Allow-Credentials` göndermiyor; bu çerezler o kuralın istisnası değil,
 *    ondan tamamen ayrı yollarda yaşıyor.
 */

import crypto from 'crypto';
import env from '../../config/env.js';

/** Yeni nonce (ham hâli çereze gider). */
export function nonceUret() {
  return crypto.randomBytes(32).toString('base64url');
}

/**
 * Bu akışa özgü çerez ADI.
 *
 * ⚠️⚠️ TEK BİR ÇEREZ ADI, İKİ SEKMEYİ BİRBİRİNE KIRDIRIYORDU (08-20 denetim
 *    bulgusu). Kullanıcı iki sekmede "Google ile devam et"e basınca ikinci
 *    başlatma birincinin çerezini EZİYOR; önce birinci sekmedeki onayı
 *    tamamlarsa callback "state bu tarayıcıya ait değil" deyip girişi
 *    reddediyordu. Ekrandaki cümle de yanlış sebebi söylüyordu ("süresi doldu").
 *    Bu davranış bağ eklenmeden önce YOKTU, yani bir gerileme.
 *    Çözüm: çerez adına state'in `jti`sinden türetilmiş bir sonek ekleniyor,
 *    yani her başlatma KENDİ çerezini yazıyor ve sekmeler birbirine dokunmuyor.
 * ⚠️ Güvenlik özelliği DEĞİŞMİYOR: her state hâlâ kendi çerezini gerektiriyor.
 *    Sonek sır değil (state'te açıkça duruyor), yalnız bir ayraç.
 * ⚠️ Sonek `[A-Za-z0-9_-]` ile sınırlanıyor: çerez adına ayırıcı karakter
 *    (`;` `=` boşluk) sızarsa başlık ayrıştırması bozulurdu.
 */
export function cerezAdi(taban, jti) {
  const temiz = String(jti || '').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 16);
  return temiz ? `${taban}_${temiz}` : taban;
}

/** Her akış başlatmasına özgü, tahmin edilmesi gerekmeyen kısa kimlik. */
export function jtiUret() {
  return crypto.randomBytes(8).toString('base64url');
}

/** Nonce'un state'e giren hâli. */
export function nonceOzeti(ham) {
  return crypto.createHash('sha256').update(String(ham)).digest('base64url');
}

/**
 * İstek başlığından tek bir çerezi okur.
 * ⚠️ Elle ayrıştırılıyor: uygulama `cookie-parser` kullanmıyor ve bu üç çerez
 *    için bir bağımlılık eklemek, tüm isteklere çerez ayrıştırma maliyeti
 *    bindirirdi.
 */
export function cerezOku(req, ad) {
  const ham = req?.headers?.cookie;
  if (typeof ham !== 'string' || !ham) return '';
  for (const parca of ham.split(';')) {
    const esit = parca.indexOf('=');
    if (esit === -1) continue;
    if (parca.slice(0, esit).trim() === ad) {
      /* ⚠️ ÇÖZME HATASI YUTULUYOR. Bozuk bir yüzde dizisi (`%zz`) `URIError`
         fırlatıyor ve bu çağrı `googleCallback`te `try` bloğunun DIŞINDA; zarif
         bir "state geçersiz" yönlendirmesi yerine 500 olurdu. Değeri biz her
         zaman `encodeURIComponent` ile yazıyoruz, yani bizden gelemez; ama üç
         OAuth ucunun tamamı bu fonksiyona bağlı ve sigorta tek satır. */
      try { return decodeURIComponent(parca.slice(esit + 1).trim()); } catch { return ''; }
    }
  }
  return '';
}

/**
 * Kısa ömürlü, yolu dar, `HttpOnly` çerez yazar.
 *
 * ⚠️ `Secure` yalnız üretimde: yerelde `http://localhost` üzerinden çalışan
 *    geliştirme akışında tarayıcı `Secure` çerezi hiç saklamaz ve akış sessizce
 *    kırılırdı. Üretimde HTTPS zorunlu (Caddy), yani koşul gerçek bir taviz
 *    değil, ortam farkı.
 * ⚠️ `SameSite=Lax` ZORUNLU, `Strict` DEĞİL: çerez Google'dan dönen ÜST DÜZEY
 *    yönlendirmede okunacak. `Strict` olsaydı tarayıcı onu göndermez ve her
 *    giriş "state bu tarayıcıya ait değil" ile reddedilirdi.
 */
export function cerezYaz(res, { ad, yol, deger, saniye }) {
  const parcalar = [
    `${ad}=${encodeURIComponent(deger)}`,
    `Path=${yol}`,
    `Max-Age=${saniye}`,
    'HttpOnly',
    'SameSite=Lax',
  ];
  if (env.NODE_ENV === 'production') parcalar.push('Secure');
  res.append('Set-Cookie', parcalar.join('; '));
}

export function cerezSil(res, { ad, yol }) {
  res.append('Set-Cookie', `${ad}=; Path=${yol}; Max-Age=0; HttpOnly; SameSite=Lax`);
}

/**
 * State'teki özet ile çerezdeki ham nonce eşleşiyor mu?
 *
 * ⚠️ `timingSafeEqual` uzunluk eşitliği istiyor; farklıysa kendisi FIRLATIYOR.
 *    Uzunluk önce kontrol ediliyor, yoksa "bağ yok" durumu bir 500'e dönüşürdü.
 */
export function nonceEslesiyorMu(beklenenOzet, hamNonce) {
  if (!hamNonce || !beklenenOzet) return false;
  const beklenen = Buffer.from(String(beklenenOzet));
  const gelen = Buffer.from(nonceOzeti(hamNonce));
  if (beklenen.length !== gelen.length) return false;
  return crypto.timingSafeEqual(beklenen, gelen);
}

export default { nonceUret, nonceOzeti, cerezAdi, jtiUret, cerezOku, cerezYaz, cerezSil, nonceEslesiyorMu };
