/**
 * Turkish transactional email templates for auth flows.
 */

const BRAND = 'GEO SaaS';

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
      subject: 'GEO SaaS email doğrulama',
      ...layout({
        title: 'Email adresinizi doğrulayın',
        intro: text || 'GEO SaaS hesabınızı kullanmaya başlamak için email adresinizi doğrulayın.',
        actionText: 'Emailimi doğrula',
        link,
        note: 'Bu doğrulama bağlantısı süreli ve tek kullanımlıktır. Bu işlemi siz başlatmadıysanız bu emaili yok sayabilirsiniz.',
      }),
    };
  }

  if (purpose === 'reset-password') {
    return {
      subject: 'GEO SaaS şifre sıfırlama',
      ...layout({
        title: 'Şifrenizi sıfırlayın',
        intro: text || 'GEO SaaS hesabınız için şifre sıfırlama isteği aldık.',
        actionText: 'Şifremi sıfırla',
        link,
        note: 'Bu sıfırlama bağlantısı süreli ve tek kullanımlıktır. Bu isteği siz yapmadıysanız şifreniz değişmez.',
      }),
    };
  }

  return {
    subject: 'GEO SaaS bildirimi',
    ...layout({
      title: 'GEO SaaS bildirimi',
      intro: text || 'GEO SaaS hesabınızla ilgili bir işlem var.',
      actionText: 'Bağlantıyı aç',
      link,
      note: 'Bu bağlantı süreli olabilir. Bu işlemi siz başlatmadıysanız bu emaili yok sayabilirsiniz.',
    }),
  };
}

export default { renderAuthEmail };
