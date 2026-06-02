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
      auth: {
        user: env.MAIL_USER,
        pass: env.MAIL_PASS,
      },
    });
  }
  return cachedTransporter;
}

export function buildMailOptions({ to, subject, purpose, link, text }) {
  const rendered = renderAuthEmail({ purpose, link, text });
  return {
    from: mailFrom(),
    to,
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

export default { sendEmail, isMailConfigured, missingMailConfig, buildMailOptions };
