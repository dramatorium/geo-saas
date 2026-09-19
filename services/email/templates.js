/**
 * E-posta şablonları (Türkçe).
 *
 * ⚠️ 09-15'TE HEPSİ ORTAK KABUĞA TAŞINDI (`kabuk.js`): logo, renk, düğme ve alt
 *    bilgi tek yerde. Buradaki fonksiyonlar yalnız konu, metin ve gövdeyi
 *    kuruyor. İmzaları DEĞİŞMEDİ; çağıranlar etkilenmiyor.
 * ⚠️ Her e-postanın DÜZ METİN sürümü var. Bazı kurumsal istemciler HTML'i
 *    kapatıyor, spam filtreleri de metinsiz HTML'i şüpheli sayıyor.
 */

import { domainToUnicode } from 'node:url';
import {
  kabuk, baslik, paragraf, dugme, yedekBaglanti, detayTablosu, dipNot, mektupImzasi, metinKapanisi, siteAdresi, MARKA,
} from './kabuk.js';

/** Tek düğmeli işlem e-postası (doğrulama, davet, sıfırlama, hatırlatma). */
function layout({ title, intro, actionText, link, note, onBaslik = '', neden }) {
  const text = [
    title,
    '',
    intro,
    '',
    `${actionText}: ${link}`,
    '',
    note,
    metinKapanisi(),
  ].join('\n');

  const govde = [
    baslik(title),
    paragraf(intro),
    dugme(actionText, link),
    yedekBaglanti(link),
    dipNot(note),
  ].join('\n');

  return { text, html: kabuk({ sayfaBasligi: title, onBaslik, govde, neden }) };
}

export function renderAuthEmail({ purpose, link, text }) {
  if (purpose === 'verify-email') {
    return {
      subject: `${MARKA} · E-posta doğrulama`,
      ...layout({
        title: 'E-posta adresinizi doğrulayın',
        intro: text || 'Okami hesabınızı kullanmaya devam etmek için e-posta adresinizi doğrulayın. Tek tıklama yeterli.',
        actionText: 'E-posta adresimi doğrula',
        link,
        onBaslik: 'Hesabınızı doğrulamak için tek tıklama yeterli.',
        note: 'Bu doğrulama bağlantısı süreli ve tek kullanımlıktır. Bu işlemi siz başlatmadıysanız bu e-postayı yok sayabilirsiniz.',
      }),
    };
  }

  /* ⚠️⚠️ DAVET POSTASI ARTIK SUNUCUDAN GİDİYOR (2026-08-28 güvenlik düzeltmesi).
     Eskiden davet jetonu API yanıtında ÇAĞIRANA dönüyordu ve panel onu ekranda
     gösteriyordu. Bu, hesap ön-ele geçirmeye açıktı: saldırgan kendi
     workspace'ine kurbanın adresine PİNLİ bir davet üretip jetonu kendi eline
     alıyor ve daveti kendisi kabul ediyordu; kurbanın adresine ait satır
     saldırganın bildiği bir parolayla, saldırganın workspace'inde açılıyordu.
     Pin bu saldırıyı durdurmuyor çünkü pini de saldırgan koyuyor.
     Jeton yalnız DAVET EDİLEN posta kutusuna ulaşırsa, daveti kabul eden kişi o
     kutunun sahibidir; savunma buna dayanıyor. Gerekçenin tamamı
     `controllers/authController.js` -> `createWorkspaceInvite` başında. */
  if (purpose === 'workspace-invite') {
    return {
      subject: `${MARKA} · Ekip daveti`,
      ...layout({
        title: 'Ekibe davet edildiniz',
        intro: text || 'Bir Okami hesabı sizi kendi çalışma alanına davet etti.',
        actionText: 'Daveti kabul et',
        link,
        onBaslik: 'Bir Okami çalışma alanına davet edildiniz.',
        note: 'Bu davet bağlantısı süreli ve tek kullanımlıktır. Beklemediğiniz bir davetse bu e-postayı yok sayabilirsiniz; hesabınızda hiçbir şey değişmez.',
        /* Davet edilenin henüz hesabı yok; "hesabınızla ilgili" demek yanlış olurdu. */
        neden: 'Bu e-postayı, bir Okami kullanıcısı sizi çalışma alanına davet ettiği için aldınız.',
      }),
    };
  }

  if (purpose === 'reset-password') {
    return {
      subject: `${MARKA} · Şifre sıfırlama`,
      ...layout({
        title: 'Şifrenizi sıfırlayın',
        intro: text || 'Okami hesabınız için şifre sıfırlama isteği aldık.',
        actionText: 'Şifremi sıfırla',
        link,
        onBaslik: 'Şifre sıfırlama isteğiniz.',
        note: 'Bu sıfırlama bağlantısı süreli ve tek kullanımlıktır. Bu isteği siz yapmadıysanız şifreniz değişmez.',
      }),
    };
  }

  return {
    subject: `${MARKA} bildirimi`,
    ...layout({
      title: 'Okami bildirimi',
      intro: text || 'Okami hesabınızla ilgili bir işlem var.',
      actionText: 'Bağlantıyı aç',
      link,
      note: 'Bu bağlantı süreli olabilir. Bu işlemi siz başlatmadıysanız bu e-postayı yok sayabilirsiniz.',
    }),
  };
}

/* ═══════════ HOŞ GELDİN MEKTUBU (09-15, kullanıcının şablonu) ═══════════
 *
 * Kayıttan bir saat sonra kurucu ortağın imzasıyla giden kişisel mektup.
 * Gönderim kuralları (kime, ne zaman, neden bir kez) `hosgeldin.js`te.
 *
 * ⚠️⚠️ METİN KULLANICININ ŞABLONU (Kadirhan Aydın, 09-15). Üç bilinçli sapma:
 *    1. Şablon "web sitemizi ziyaret ettiğinizi fark ettik" diyordu. Alıcı
 *       ziyaretçi değil, KAYITLI kullanıcı; ziyaretin izlendiğini ima eden
 *       cümle hem yanlış hem çerez rızası açısından sorunlu olurdu.
 *       "Kaydolduğunuzu gördük" yazıyor.
 *    2. Yardım paragrafına "bu e-postayı yanıtlamanız yeterli" eklendi. Gönderen
 *       `noreply@` olduğu için okuyan kişi yanıtın okunmayacağını varsayar;
 *       yanıt adresi `CONTACT_INBOX` (mailer.js -> `varsayilanYanitAdresi`).
 *    3. Eski hesaplarda (`mevcut`, yalnız toplu betik) giriş "Okami’yi tercih
 *       ettiğiniz için teşekkür ederiz" ve konu "Okami’den kısa bir not":
 *       aylardır kayıtlı birine "yakın zamanda kaydoldunuz, hoş geldiniz"
 *       demek yanlış. Şablonun ikinci cümlesi bu türde de AYNEN korunuyor.
 * ⚠️⚠️ ÖZEL MESAJ YALNIZ GERÇEK VERİDEN. Şablonun köşeli parantezli bölümü "özel
 *    detay yoksa bu bölüm çıkar" diyor. Uydurma kişiselleştirme ("ilginizi
 *    çeken hizmet") yazılmıyor; elde yalnız kurulumda eklenen site, kayıtta
 *    yazılan site ve ekibe katılım var. Hiçbiri yoksa paragraf HİÇ basılmıyor.
 * ⚠️ ÜRÜNDE OLMAYAN BİR ŞEY VAAT ETME, TANITIM EKLEME (kampanya, indirim):
 *    eklenirse mektup ticari ileti sayılır ve rızaya bağlanmalı
 *    (gerekçe `hosgeldin.js` başında).
 */

export const MEKTUP_IMZASI = { kapanis: 'Saygılarımla,', ad: 'Kadirhan Aydın', unvan: 'Kurucu Ortak', sirket: 'Okami' };

/**
 * Adresten gösterilecek alan adı ("https://www.Ornek.com/yol" -> "ornek.com").
 * ⚠️ Geçerli bir alan adı değilse null: kullanıcı kayıtta serbest metin
 *    yazabiliyor ve mektupta "adresini eklediniz: şirketim" gibi bir cümle
 *    kurmak özensiz görünür.
 */
export function alanAdi(adres) {
  const ham = String(adres || '').trim();
  if (!ham) return null;
  try {
    const url = new URL(/^https?:\/\//i.test(ham) ? ham : `https://${ham}`);
    if (!/^https?:$/.test(url.protocol)) return null;
    const host = url.hostname.replace(/^www\./i, '').toLowerCase();
    if (!/^[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}$/.test(host)) return null;
    /* ⚠️ Türkçe karakterli alan adı `URL` içinde punycode'a dönüyor
       ("xn--ztrkinaat-..."). Doğrulama ASCII biçimde, mektuba okunur biçim
       basılıyor (09-16 denetimi). */
    return domainToUnicode(host) || host;
  } catch {
    return null;
  }
}

/**
 * Mektubun kişisel paragrafı; veri yoksa null.
 * Öncelik: ekibe katılım > kurulumda eklenen site > kayıtta yazılan site.
 *
 * @param {object} p
 * @param {'yeni'|'davet'|'mevcut'} p.tur
 * @param {string|null} [p.siteAdresi]   Çalışma alanının ilk sitesi (`Tenant.url`)
 * @param {string|null} [p.kayitSitesi]  Kayıt formunda yazılan site (`signupMeta.website`)
 */
export function ozelMesaj({ tur, siteAdresi: eklenenAdres = null, kayitSitesi = null }) {
  const eklenen = alanAdi(eklenenAdres);
  if (tur === 'davet') {
    /* ⚠️ İkinci cümle yalnız çalışma alanında site VARSA (09-16 denetimi):
       sitesi olmayan bir ekibe "ölçümler sizi bekliyor" demek boş bir vaatti. */
    return eklenen
      ? `Ekibinizin Okami çalışma alanına katıldığınızı gördük. ${eklenen} için sonuçları panelinizden takip edebilirsiniz.`
      : 'Ekibinizin Okami çalışma alanına katıldığınızı gördük.';
  }
  if (eklenen) {
    return tur === 'mevcut'
      /* Cümle alan adıyla BAŞLAMIYOR: "ornek.com için..." küçük harfle açılan bir cümle gibi okunuyordu.
         "Ölçümleriniz sizi bekliyor" DENMİYOR: sitesi olup hiç taranmamış eski hesap da var. */
      ? `Panelinizden ${eklenen} için sonuçları takip edebilirsiniz.`
      : `Kurulumda ${eklenen} adresini eklediğinizi gördük. Okami, yapay zekâ asistanlarının cevaplarında ${eklenen} için ne kadar yer aldığınızı ölçüyor; tarama sonuçları hazır olduğunda panelinizde görünecek.`;
  }
  const yazilan = alanAdi(kayitSitesi);
  if (yazilan) {
    return `Kayıt sırasında ${yazilan} adresini paylaşmıştınız. Kurulumu panelden tamamladığınızda ${yazilan} için ilk tarama başlıyor.`;
  }
  return null;
}

/**
 * Hoş geldin mektubu.
 *
 * @param {object} p
 * @param {string|null} [p.ad]           Kullanıcının kayıtta yazdığı ad soyad
 * @param {'yeni'|'davet'|'mevcut'} [p.tur]
 * @param {string|null} [p.siteAdresi]
 * @param {string|null} [p.kayitSitesi]
 */
export function renderHosgeldinEmail({ ad = null, tur = 'yeni', siteAdresi: eklenenAdres = null, kayitSitesi = null }) {
  const isim = String(ad || '').trim().replace(/\s+/g, ' ').slice(0, 60);
  const selam = isim ? `Esenlikler, ${isim}.` : 'Esenlikler.';
  const tanitim = 'Ben Kadirhan Aydın, Okami’nin kurucu ortaklarından ve Okamihub web sitesinin yöneticisiyim.';
  /* ⚠️ Eski hesaba "yakın zamanda kaydoldunuz, hoş geldiniz" demek yanlış olurdu
     (toplu betikle giden `mevcut` türü). */
  const giris = tur === 'mevcut'
    ? 'Okami’yi tercih ettiğiniz için teşekkür ederiz. Okami’nin hizmetleriyle ilgilendiğinizi görmekten memnuniyet duyuyoruz.'
    : 'Yakın zamanda Okami’ye kaydolduğunuzu gördük. Öncelikle hoş geldiniz! Okami’nin hizmetleriyle ilgilendiğinizi görmekten memnuniyet duyuyoruz.';
  const kisisel = ozelMesaj({ tur, siteAdresi: eklenenAdres, kayitSitesi });
  const yardim = 'Herhangi bir sorunuz olması veya hizmetlerimiz hakkında daha fazla bilgi almak istemeniz hâlinde size memnuniyetle yardımcı oluruz; bu e-postayı yanıtlamanız yeterli. İhtiyaçlarınıza uygun çözümler sunmak bizim için önemlidir.';
  const geriBildirim = 'Ayrıca, web sitemizdeki deneyiminizi bizimle paylaşmanızdan büyük memnuniyet duyarız. Geri bildirimleriniz, müşteri deneyimini geliştirmemiz açısından bizim için oldukça değerlidir.';

  const paragraflar = [selam, tanitim, giris, kisisel, yardim, geriBildirim].filter(Boolean);
  const { kapanis, ad: imzaAdi, unvan, sirket } = MEKTUP_IMZASI;

  const subject = tur === 'mevcut' ? `${MARKA}’den kısa bir not` : `${MARKA}’ye hoş geldiniz`;
  const onBaslik = 'Okami’nin kurucu ortağından kısa bir not.';

  const text = [
    ...paragraflar.flatMap((p) => [p, '']),
    kapanis,
    '',
    imzaAdi,
    unvan,
    sirket,
    '',
    `${MARKA} · ${siteAdresi()}`,
  ].join('\n');

  const govde = [
    ...paragraflar.map((p) => paragraf(p)),
    mektupImzasi(MEKTUP_IMZASI),
  ].join('\n');

  /* Alt bilginin "neden aldınız" cümlesi mektuba özgü: genel "hesabınızla ilgili
     bilgilendirme" cümlesi bir kez gelen kişisel mektubu anlatmıyor. */
  const neden = tur === 'mevcut'
    ? 'Bu e-postayı Okami hesabınız olduğu için bir kez aldınız.'
    : 'Bu e-postayı Okami’de hesap açtığınız için bir kez aldınız.';
  return { subject, text, html: kabuk({ sayfaBasligi: subject, onBaslik, govde, neden }) };
}

/* ═══════════ ÖDEME ONAY E-POSTASI (08-18) ═══════════
 *
 * ⚠️⚠️ NEDEN VAR. Ödeme başarılı olduğunda müşteriye HİÇBİR ŞEY gitmiyordu.
 *    Teşekkür sayfası paket adını ve tutarı gösteriyor ama o sayfa tek
 *    kullanımlık, 15 dakikalık bir jetonla açılıyor: müşteri sekmeyi
 *    kapatınca elinde yazılı hiçbir şey kalmıyordu. ₺9.000 ödeyip hiçbir
 *    belge almamak destek yazışması üretir ve güven kaybettirir.
 *
 * ⚠️⚠️ BU BİR FATURA DEĞİL ve metin bunu açıkça söylüyor. Fatura ayrı bir
 *    yasal belge ve elle kesiliyor (`services/billing/faturaTakibi.js`).
 *    E-postada "faturanız" deyip fatura yerine geçtiğini ima etmek yanlış
 *    olurdu; "faturanız hazırlanıyor" diyoruz.
 *
 * ⚠️ SÜRE SÖZÜ VERİLMİYOR. "24 saat içinde" gibi bir cümle, tutamayacağımız
 *    bir taahhüt olurdu: fatura kesimi GİB portalında SMS imzası gerektiriyor
 *    ve operatörün müsaitliğine bağlı.
 *
 * ⚠️ TUTAR KDV DAHİL yazılıyor (08-18 fiyatlandırma kararı). Ödeme ekranıyla
 *    aynı cümleyi kurmak zorunda; ayrışırsa müşteri iki farklı sayı görür.
 */

/**
 * Ödeme onay e-postası.
 *
 * @param {object} p
 * @param {string} p.paketAdi
 * @param {string} p.tutarYazi   Biçimlenmiş tutar (ör. "₺9.000")
 * @param {string} p.tarihYazi
 * @param {string} p.odemeKimligi  Destek bu numarayla kaydı buluyor
 * @param {string} [p.panelLinki]
 * @param {boolean} [p.yenileme]   Abonelik yenilemesi mi (ilk ödeme değil)
 */
export function renderOdemeOnayEmail({
  paketAdi, tutarYazi, tarihYazi, odemeKimligi, panelLinki = null, yenileme = false,
}) {
  const baslikMetni = yenileme ? 'Aboneliğiniz yenilendi' : 'Ödemeniz alındı';
  /* ⚠️ YENİLEMEDE FARKLI CÜMLE, bilerek: aboneliğini unutmuş bir müşteriye
     "ödemeniz alındı" demek yetmiyor, PARANIN NEDEN ÇEKİLDİĞİNİ söylemek
     gerekiyor. Bunu söylememek itiraz ve iade talebi üretir. */
  const giris = yenileme
    ? 'Aboneliğiniz yenilendi ve ödemeniz kartınızdan tahsil edildi.'
    : 'Ödemeniz başarıyla alındı, planınız hesabınıza tanımlandı.';
  const faturaCumlesi = 'Faturanız hazırlanıyor ve hazır olduğunda tarafınıza iletilecek.';

  const satirlar = [
    ['Paket', paketAdi],
    ['Tutar', tutarYazi ? `${tutarYazi} (KDV dahil)` : null],
    ['Tarih', tarihYazi],
    ['Ödeme numarası', odemeKimligi],
  ];

  const metin = [
    baslikMetni,
    '',
    giris,
    '',
    ...satirlar.filter(([, d]) => d).map(([e, d]) => `${e}: ${d}`),
    '',
    faturaCumlesi,
    ...(panelLinki ? ['', `Ödeme geçmişiniz: ${panelLinki}`] : []),
    '',
    'Bu e-posta bir fatura değildir.',
    metinKapanisi(),
  ].join('\n');

  const govde = [
    baslik(baslikMetni),
    paragraf(giris),
    detayTablosu(satirlar),
    paragraf(faturaCumlesi),
    panelLinki ? dugme('Ödeme geçmişim', panelLinki) : '',
    dipNot('Bu e-posta bir fatura değildir. Sorunuz varsa bu iletiyi yanıtlayabilirsiniz.'),
  ].filter(Boolean).join('\n');

  return {
    subject: `${MARKA} · ${baslikMetni}`,
    text: metin,
    html: kabuk({ sayfaBasligi: baslikMetni, onBaslik: giris, govde }),
  };
}

/**
 * TEK ÇEKİM YENİLEME HATIRLATMASI.
 *
 * ⚠️⚠️ NEDEN VAR. Banka kartı yinelenen çekim için saklanamıyor, yani banka
 *    kartıyla ödeyen müşteride OTOMATİK YENİLEME YOK. Bugüne kadar süre
 *    dolduğunda plan sessizce FREE'ye düşüyordu: ne öncesinde uyarı vardı ne
 *    sonrasında açıklama. Otomatik yenilemenin olmaması sorun değil, HABER
 *    VERMEMEK sorundu.
 *
 * ⚠️ BU BİR PAZARLAMA E-POSTASI DEĞİL, işlemsel bildirim: müşterinin ÖDEDİĞİ
 *    hizmetin ne zaman biteceğini söylüyor. Bu yüzden `notificationPrefs`
 *    kapısına takılmıyor (o kapı haftalık rapor ve ürün duyuruları için).
 *
 * ⚠️ SÜRE DOLDUKTAN SONRAKİ MESAJ FARKLI CÜMLE KURUYOR: "birkaç gün kaldı" ile
 *    "süren doldu" aynı şey değil ve ikincisinde ne kaybedildiği yazılmalı;
 *    aksi hâlde müşteri panelin neden kısıtlandığını kendisi çıkarmak zorunda
 *    kalıyor (bugünkü durum tam olarak buydu).
 */
export function renderYenilemeHatirlatmaEmail({ paketAdi, kalanGun, bitisYazi, link }) {
  const doldu = Number(kalanGun) <= 0;
  const baslikMetni = doldu ? 'Paketinin süresi doldu' : `Paketinin süresine ${kalanGun} gün kaldı`;
  const giris = doldu
    ? `${paketAdi} paketinin süresi ${bitisYazi} tarihinde doldu ve hesabın ücretsiz kademeye düştü. `
      + 'Otomatik tarama, rakip takibi ve yapısal sinyal yayını şu anda kapalı. Aynı paketi yenilediğinde '
      + 'her şey kaldığı yerden devam ediyor; verilerin duruyor.'
    : `${paketAdi} paketin ${bitisYazi} tarihinde sona eriyor. Banka kartıyla alınan paketlerde otomatik `
      + 'yenileme yok, o yüzden hatırlatıyoruz. Şimdi yenilersen kalan günlerin kaybolmuyor, yeni süre '
      + 'üzerine ekleniyor.';
  return {
    subject: doldu ? `${MARKA} · Paket süresi doldu` : `${MARKA} · Paket süresi: ${kalanGun} gün kaldı`,
    ...layout({
      title: baslikMetni,
      intro: giris,
      actionText: doldu ? 'Paketi yenile' : 'Şimdi yenile',
      link,
      onBaslik: doldu ? 'Paketini yenilediğinde her şey kaldığı yerden devam ediyor.' : `Paketin ${bitisYazi} tarihinde sona eriyor.`,
      note: 'Kredi kartı kullanıyorsan otomatik yenilemeli aboneliğe geçebilirsin; o zaman bu hatırlatmalar durur. '
        + 'Bu e-posta ödediğin hizmetin süresiyle ilgili işlemsel bir bildirimdir.',
    }),
  };
}

/**
 * DENEME SÜRESİ BAŞLADI (2026-09-19).
 *
 * ⚠️⚠️ BU BİR ÖDEME ONAYI DEĞİL VE ONUN GİBİ OKUNMAMALI. Müşteri kartını
 *    verdi ama PARA ÇEKİLMEDİ. Metnin tek işi şunu net söylemek: ne zaman,
 *    ne kadar çekilecek ve nasıl vazgeçilir.
 *
 * ⚠️ "Ücretsiz" kelimesi deneme SÜRESİ için kullanılıyor, abonelik için
 *    değil. İkisi karışırsa müşteri hiç ödeme olmayacağını sanır.
 *
 * ⚠️ İPTAL YOLU YAZILMAK ZORUNDA: otomatik yenilemeye dönüşen bir denemede
 *    "nasıl vazgeçerim" bilgisini vermemek, itiraz ve iade talebi üretir.
 *    Mesafeli Sözleşmeler Yönetmeliği de ön bilgilendirme istiyor.
 */
export function renderDenemeBasladiEmail({
  paketAdi, tutarYazi, ilkCekimYazi, denemeGunu = null, panelLinki = null,
}) {
  const baslikMetni = 'Deneme süreniz başladı';
  const giris = denemeGunu
    ? `${paketAdi} ${denemeGunu} gün boyunca ücretsiz kullanımınızda. Bu süre içinde kartınızdan para çekilmez.`
    : `${paketAdi} deneme süresi boyunca ücretsiz kullanımınızda. Bu süre içinde kartınızdan para çekilmez.`;

  const satirlar = [
    ['Paket', paketAdi],
    ['İlk çekim tarihi', ilkCekimYazi],
    ['İlk çekim tutarı', tutarYazi ? `${tutarYazi} (KDV dahil)` : null],
  ];

  const iptalCumlesi = 'Deneme süresi dolmadan iptal ederseniz hiçbir ücret alınmaz. İptali Faturalandırma ekranından tek tıkla yapabilirsiniz.';

  const metin = [
    baslikMetni,
    '',
    giris,
    '',
    ...satirlar.filter(([, d]) => d).map(([e, d]) => `${e}: ${d}`),
    '',
    iptalCumlesi,
    ...(panelLinki ? ['', `Faturalandırma: ${panelLinki}`] : []),
    '',
    'Bu e-posta bir fatura değildir; henüz bir ödeme alınmadı.',
    metinKapanisi(),
  ].join('\n');

  const govde = [
    baslik(baslikMetni),
    paragraf(giris),
    detayTablosu(satirlar),
    paragraf(iptalCumlesi),
    panelLinki ? dugme('Faturalandırma', panelLinki) : '',
    dipNot('Bu e-posta bir fatura değildir; henüz bir ödeme alınmadı. Sorunuz varsa bu iletiyi yanıtlayabilirsiniz.'),
  ].filter(Boolean).join('\n');

  return {
    subject: `${MARKA} · ${baslikMetni}`,
    text: metin,
    html: kabuk({ sayfaBasligi: baslikMetni, onBaslik: giris, govde }),
  };
}

export default {
  renderAuthEmail,
  renderHosgeldinEmail,
  renderOdemeOnayEmail,
  renderYenilemeHatirlatmaEmail,
  renderDenemeBasladiEmail,
};
