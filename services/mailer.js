/**
 * Mail delivery.
 *
 * Uses SMTP via nodemailer when MAIL_* env is configured. In development with
 * no mail config, it preserves the old clear log fallback so signup/reset flows
 * keep working without throwing.
 */

import nodemailer from 'nodemailer';
import env from '../config/env.js';
import logger from './logger.js';
import { renderAuthEmail } from './email/templates.js';

let cachedTransporter = null;

function mailFrom() {
  const address = env.MAIL_FROM;
  const name = env.MAIL_FROM_NAME;
  return name ? `${name} <${address}>` : address;
}

/**
 * Tek e-posta için görünen gönderen adı (09-15, kurucu mektubu). ⚠️ ADRES
 * DEĞİŞMİYOR, yalnız ad: SPF/DKIM `MAIL_FROM`a ait; başka adresten göndermek
 * spam klasörüne düşürür. Ad verilmezse ortam varsayılanı (`MAIL_FROM_NAME`).
 */
export function gonderenAdresi(fromName) {
  return fromName ? { name: fromName, address: env.MAIL_FROM } : mailFrom();
}

export function missingMailConfig() {
  const required = ['MAIL_HOST', 'MAIL_USER', 'MAIL_PASS', 'MAIL_FROM'];
  return required.filter((key) => !env[key]);
}

export function isMailConfigured() {
  return missingMailConfig().length === 0;
}

function transporter() {
  if (!cachedTransporter) {
    cachedTransporter = nodemailer.createTransport({
      host: env.MAIL_HOST,
      port: env.MAIL_PORT,
      secure: env.MAIL_SECURE === 'true',
      /* ⚠️ Zaman aşımları AÇIK (09-16 denetimi). nodemailer varsayılanları
         dakikalar sürüyor; SMTP paket düşürünce hoş geldin nöbetinin tek turu
         saatlere uzuyordu. Aynı sınır doğrulama ve sıfırlama e-postalarında da
         isteği gereksiz yere bekletmiyor. */
      connectionTimeout: 15_000,
      greetingTimeout: 10_000,
      socketTimeout: 30_000,
      auth: {
        user: env.MAIL_USER,
        pass: env.MAIL_PASS,
      },
    });
  }
  return cachedTransporter;
}

/**
 * Yanıt adresi (09-15). Gönderen `noreply@` olabilir; müşteri "Yanıtla" deyince
 * mesaj okunan bir kutuya düşmeli. Şablonlar "bu e-postayı yanıtlayabilirsiniz"
 * diyor, bu satır o cümleyi doğru kılıyor.
 */
export function varsayilanYanitAdresi() {
  return env.MAIL_REPLY_TO || env.CONTACT_INBOX || undefined;
}

export function buildMailOptions({ to, subject, purpose, link, text }) {
  const rendered = renderAuthEmail({ purpose, link, text });
  return {
    from: mailFrom(),
    to,
    replyTo: varsayilanYanitAdresi(),
    subject: subject || rendered.subject,
    text: rendered.text,
    html: rendered.html,
  };
}

function fallbackLog({ to, subject, purpose, link, text, missing }) {
  logger.info('[mail:fallback] SMTP yapılandırılmamış; auth bağlantısı loglandı', {
    to,
    subject,
    purpose,
    link,
    text,
    missing,
  });
}

/**
 * Send a transactional email. Never throws to callers; auth flows must not fail
 * because a provider is unavailable.
 */
export async function sendEmail({ to, subject, text, link, purpose }) {
  const missing = missingMailConfig();
  if (missing.length) {
    fallbackLog({ to, subject, purpose, link, text, missing });
    return {
      delivered: false,
      configured: false,
      provider: 'smtp',
      fallback: 'log',
      missing,
    };
  }

  const mail = buildMailOptions({ to, subject, purpose, link, text });
  try {
    const result = await transporter().sendMail(mail);
    logger.info('[mail] email gönderildi', {
      to,
      purpose,
      messageId: result.messageId,
      envelope: result.envelope,
    });
    return {
      delivered: true,
      configured: true,
      provider: 'smtp',
      messageId: result.messageId,
      envelope: result.envelope,
    };
  } catch (err) {
    logger.error('[mail] email gönderilemedi', {
      to,
      purpose,
      error: err.message,
    });
    return {
      delivered: false,
      configured: true,
      provider: 'smtp',
      error: err.message,
    };
  }
}

/**
 * Send a pre-rendered email (subject/html/text already built). Used by
 * non-auth flows (e.g. pilot weekly report). Same configured/fallback/never-throw
 * contract as sendEmail.
 */
/**
 * ⚠️ `replyTo` 09-03'te EKLENDİ (panel destek formu için). Gönderen adres
 *    `MAIL_FROM` olmak zorunda (SPF/DKIM bize ait), ama operatör gelen kutuda
 *    "Yanıtla" deyince mesaj MÜŞTERİYE gitmeli; `replyTo` olmadan yanıt kendi
 *    gönderen adresimize dönüyordu.
 * ⚠️ Verilmediğinde `varsayilanYanitAdresi()` (09-15). Önceden boş kalıyordu ve
 *    yanıt `MAIL_FROM`a dönüyordu; gönderen `noreply@` olunca yanıt okunmayan
 *    bir kutuya düşerdi.
 * ⚠️ Landing iletişim formu (`contactController`) bunu HENÜZ kullanmıyor;
 *    orada da mantıklı ama ayrı bir karar, bu turda kapsam dışı bırakıldı.
 */
export async function sendRawEmail({ to, subject, html, text, replyTo, fromName, purpose = 'notification' }) {
  const missing = missingMailConfig();
  if (missing.length) {
    logger.info('[mail:fallback] SMTP yapılandırılmamış; email gönderilmedi (loglandı)', {
      to, subject, purpose, missing,
    });
    return { delivered: false, configured: false, provider: 'smtp', fallback: 'log', missing };
  }

  try {
    const result = await transporter().sendMail({
      from: gonderenAdresi(fromName), to, replyTo: replyTo || varsayilanYanitAdresi(), subject, text, html,
    });
    logger.info('[mail] email gönderildi', { to, purpose, messageId: result.messageId });
    return { delivered: true, configured: true, provider: 'smtp', messageId: result.messageId };
  } catch (err) {
    logger.error('[mail] email gönderilemedi', { to, purpose, error: err.message });
    /* `kod`/`komut` (09-16): nodemailer SMTP yanıt kodunu ve komutu dolduruyor.
       Hoş geldin mektubu yalnız alıcıya özgü kalıcı reddi (RCPT TO 5xx) deneme
       sayıyor; sağlayıcı geneli arıza kimsenin hakkını tüketmesin. */
    return {
      delivered: false, configured: true, provider: 'smtp', error: err.message,
      kod: err.responseCode ?? null, komut: err.command ?? null,
    };
  }
}

export default { sendEmail, sendRawEmail, isMailConfigured, missingMailConfig, buildMailOptions };
