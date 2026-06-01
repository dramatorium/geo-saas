/**
 * Mail delivery seam.
 *
 * SMTP/provider integration is intentionally not implemented yet. For now the
 * auth flows call this function and it logs the generated link clearly so a
 * real mailer can replace this module later without changing controllers.
 */

import logger from './logger.js';

export async function sendEmail({ to, subject, text, link, purpose }) {
  logger.info('[mail:stub] Email delivery not configured; generated auth link', {
    to,
    subject,
    purpose,
    link,
    text,
  });
  return { delivered: false, stub: true };
}

export default { sendEmail };
