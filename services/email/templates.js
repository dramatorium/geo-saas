/**
 * Turkish transactional email templates for auth flows.
 */

const BRAND = 'Okami';

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function layout({ title, intro, actionText, link, note }) {
  const safeTitle = escapeHtml(title);
  const safeIntro = escapeHtml(intro);
  const safeAction = escapeHtml(actionText);
  const safeLink = escapeHtml(link);
  const safeNote = escapeHtml(note);

  const text = [
    title,
    '',
    intro,
    '',
    `${actionText}: ${link}`,
    '',
    note,
    '',
    `${BRAND} ekibi`,
  ].join('\n');

  const html = `<!doctype html>
<html lang="tr">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>${safeTitle}</title>
  </head>
  <body style="margin:0;background:#f6f8fb;color:#18212f;font-family:Arial,Helvetica,sans-serif;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#f6f8fb;padding:32px 12px;">
      <tr>
        <td align="center">
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;background:#ffffff;border:1px solid #e5e9f0;border-radius:8px;">
            <tr>
              <td style="padding:28px 28px 10px;font-size:14px;font-weight:700;color:#0f766e;">${BRAND}</td>
            </tr>
            <tr>
              <td style="padding:0 28px 8px;">
                <h1 style="margin:0;font-size:22px;line-height:1.35;color:#18212f;">${safeTitle}</h1>
              </td>
            </tr>
            <tr>
              <td style="padding:0 28px 22px;font-size:15px;line-height:1.6;color:#334155;">${safeIntro}</td>
            </tr>
            <tr>
              <td style="padding:0 28px 24px;">
                <a href="${safeLink}" style="display:inline-block;background:#0f766e;color:#ffffff;text-decoration:none;font-weight:700;font-size:15px;padding:12px 18px;border-radius:6px;">${safeAction}</a>
              </td>
            </tr>
            <tr>
              <td style="padding:0 28px 20px;font-size:13px;line-height:1.55;color:#64748b;">
                Buton çalışmazsa bu bağlantıyı tarayıcınıza yapıştırın:<br>
                <a href="${safeLink}" style="color:#0f766e;word-break:break-all;">${safeLink}</a>
              </td>
            </tr>
            <tr>
              <td style="padding:18px 28px 28px;border-top:1px solid #e5e9f0;font-size:13px;line-height:1.55;color:#64748b;">${safeNote}</td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;

  return { text, html };
}

export function renderAuthEmail({ purpose, link, text }) {
  if (purpose === 'verify-email') {
    return {
      subject: 'Okami email doğrulama',
      ...layout({
        title: 'Email adresinizi doğrulayın',
        intro: text || 'Okami hesabınızı kullanmaya başlamak için email adresinizi doğrulayın.',
        actionText: 'Emailimi doğrula',
        link,
        note: 'Bu doğrulama bağlantısı süreli ve tek kullanımlıktır. Bu işlemi siz başlatmadıysanız bu emaili yok sayabilirsiniz.',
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
      subject: 'Okami ekip daveti',
      ...layout({
        title: 'Ekibe davet edildiniz',
        intro: text || 'Bir Okami hesabı sizi kendi çalışma alanına davet etti.',
        actionText: 'Daveti kabul et',
        link,
        note: 'Bu davet bağlantısı süreli ve tek kullanımlıktır. Beklemediğiniz bir davetse bu epostayı yok sayabilirsiniz; hesabınızda hiçbir şey değişmez.',
      }),
    };
  }

  if (purpose === 'reset-password') {
    return {
      subject: 'Okami şifre sıfırlama',
      ...layout({
        title: 'Şifrenizi sıfırlayın',
        intro: text || 'Okami hesabınız için şifre sıfırlama isteği aldık.',
        actionText: 'Şifremi sıfırla',
        link,
        note: 'Bu sıfırlama bağlantısı süreli ve tek kullanımlıktır. Bu isteği siz yapmadıysanız şifreniz değişmez.',
      }),
    };
  }

  return {
    subject: 'Okami bildirimi',
    ...layout({
      title: 'Okami bildirimi',
      intro: text || 'Okami hesabınızla ilgili bir işlem var.',
      actionText: 'Bağlantıyı aç',
      link,
      note: 'Bu bağlantı süreli olabilir. Bu işlemi siz başlatmadıysanız bu emaili yok sayabilirsiniz.',
    }),
  };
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

/** Ödeme onayının satır tablosu (etiket/değer çiftleri). */
function detaySatirlari(satirlar) {
  return satirlar
    .filter(([, deger]) => deger !== null && deger !== undefined && deger !== '')
    .map(([etiket, deger]) => `
            <tr>
              <td style="padding:7px 0;font-size:14px;color:#64748b;">${escapeHtml(etiket)}</td>
              <td style="padding:7px 0;font-size:14px;color:#18212f;text-align:right;font-weight:600;">${escapeHtml(deger)}</td>
            </tr>`)
    .join('');
}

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
  const baslik = yenileme ? 'Aboneliğiniz yenilendi' : 'Ödemeniz alındı';
  /* ⚠️ YENİLEMEDE FARKLI CÜMLE, bilerek: aboneliğini unutmuş bir müşteriye
     "ödemeniz alındı" demek yetmiyor, PARANIN NEDEN ÇEKİLDİĞİNİ söylemek
     gerekiyor. Bunu söylememek itiraz ve iade talebi üretir. */
  const giris = yenileme
    ? 'Aboneliğiniz yenilendi ve ödemeniz kartınızdan tahsil edildi.'
    : 'Ödemeniz başarıyla alındı, planınız hesabınıza tanımlandı.';

  const satirlar = [
    ['Paket', paketAdi],
    ['Tutar', tutarYazi ? `${tutarYazi} (KDV dahil)` : null],
    ['Tarih', tarihYazi],
    ['Ödeme numarası', odemeKimligi],
  ];

  const metin = [
    baslik,
    '',
    giris,
    '',
    ...satirlar.filter(([, d]) => d).map(([e, d]) => `${e}: ${d}`),
    '',
    'Faturanız hazırlanıyor ve hazır olduğunda tarafınıza iletilecek.',
    ...(panelLinki ? ['', `Ödeme geçmişiniz: ${panelLinki}`] : []),
    '',
    'Bu e-posta bir fatura değildir.',
    '',
    `${BRAND} ekibi`,
  ].join('\n');

  const html = `<!doctype html>
<html lang="tr">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>${escapeHtml(baslik)}</title>
  </head>
  <body style="margin:0;background:#f6f8fb;color:#18212f;font-family:Arial,Helvetica,sans-serif;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#f6f8fb;padding:32px 12px;">
      <tr>
        <td align="center">
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;background:#ffffff;border:1px solid #e5e9f0;border-radius:8px;">
            <tr>
              <td style="padding:28px 28px 10px;font-size:14px;font-weight:700;color:#0f766e;">${BRAND}</td>
            </tr>
            <tr>
              <td style="padding:0 28px 8px;">
                <h1 style="margin:0;font-size:22px;line-height:1.35;color:#18212f;">${escapeHtml(baslik)}</h1>
              </td>
            </tr>
            <tr>
              <td style="padding:0 28px 18px;font-size:15px;line-height:1.6;color:#334155;">${escapeHtml(giris)}</td>
            </tr>
            <tr>
              <td style="padding:0 28px 20px;">
                <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border-top:1px solid #e5e9f0;border-bottom:1px solid #e5e9f0;">${detaySatirlari(satirlar)}
                </table>
              </td>
            </tr>
            <tr>
              <td style="padding:0 28px 20px;font-size:14px;line-height:1.6;color:#334155;">Faturanız hazırlanıyor ve hazır olduğunda tarafınıza iletilecek.</td>
            </tr>${panelLinki ? `
            <tr>
              <td style="padding:0 28px 24px;">
                <a href="${escapeHtml(panelLinki)}" style="display:inline-block;background:#0f766e;color:#ffffff;text-decoration:none;font-weight:700;font-size:15px;padding:12px 18px;border-radius:6px;">Ödeme geçmişim</a>
              </td>
            </tr>` : ''}
            <tr>
              <td style="padding:18px 28px 28px;border-top:1px solid #e5e9f0;font-size:13px;line-height:1.55;color:#64748b;">Bu e-posta bir fatura değildir. Sorunuz varsa bu iletiyi yanıtlayabilirsiniz.</td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;

  return { subject: `${BRAND} · ${baslik}`, text: metin, html };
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
  const baslik = doldu ? 'Paketinin süresi doldu' : `Paketinin süresine ${kalanGun} gün kaldı`;
  const giris = doldu
    ? `${paketAdi} paketinin süresi ${bitisYazi} tarihinde doldu ve hesabın ücretsiz kademeye düştü. `
      + 'Otomatik tarama, rakip takibi ve yapısal sinyal yayını şu anda kapalı. Aynı paketi yenilediğinde '
      + 'her şey kaldığı yerden devam ediyor; verilerin duruyor.'
    : `${paketAdi} paketin ${bitisYazi} tarihinde sona eriyor. Banka kartıyla alınan paketlerde otomatik `
      + 'yenileme yok, o yüzden hatırlatıyoruz. Şimdi yenilersen kalan günlerin kaybolmuyor, yeni süre '
      + 'üzerine ekleniyor.';
  return {
    subject: doldu ? 'Okami paket süresi doldu' : `Okami paket süresi: ${kalanGun} gün kaldı`,
    ...layout({
      title: baslik,
      intro: giris,
      actionText: doldu ? 'Paketi yenile' : 'Şimdi yenile',
      link,
      note: 'Kredi kartı kullanıyorsan otomatik yenilemeli aboneliğe geçebilirsin; o zaman bu hatırlatmalar durur. '
        + 'Bu e-posta ödediğin hizmetin süresiyle ilgili işlemsel bir bildirimdir.',
    }),
  };
}

export default { renderAuthEmail, renderOdemeOnayEmail, renderYenilemeHatirlatmaEmail };
