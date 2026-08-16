/**
 * WordPress REST yayın aktüatörü — onaylı içerik taslağını tenant'ın KENDİ
 * sitesine DRAFT post olarak basar ve dönen post id/URL ile taslağın yaşam
 * döngüsünü kapatır (markContentDraftPublished). "Boşluğu bul → taslağı üret →
 * onayla → WP'ye bas" döngüsünün son halkası: tek öneren değil YAPAN olmak.
 *
 * Güvenlik:
 *  - Application Password DB'de DÜZ saklanmaz; secretBox (AES-256-GCM) ile
 *    şifreli tutulur (GscConnection refresh token ile aynı kalıp). Şifreleme
 *    anahtarı yoksa bağlanma kapalıdır.
 *  - Dış istekler ssrfGuard ile korunur (public-http zorunlu, özel IP / DNS
 *    rebinding / redirect kaçışı engellenir).
 *  - siteUrl host'u tenant.url host'uyla AYNI olmalı; aktüatör tenant'ın kendi
 *    sitesi dışına asla post atamaz (kimlik-bilgisi sızması / SSRF yarıçapı).
 */

import axios from 'axios';
import prisma from '../db/prisma.js';
import { AppError } from '../../middleware/errorHandler.js';
import {
  isEncryptionConfigured,
  encryptSecret,
  decryptSecret,
} from '../crypto/secretBox.js';
import {
  assertPublicHttpUrl,
  safeHttpAgents,
  assertRedirectAllowed,
} from '../ssrfGuard.js';
import { markContentDraftPublished } from './contentDrafts.js';
import logger from '../logger.js';

const REST_TIMEOUT_MS = 12_000;
const USER_AGENT = 'GEO-SaaS-Bot/1.0';

function cleanText(value, max) {
  return String(value || '').replace(/\s+/g, ' ').trim().slice(0, max);
}

/** WP yayını yapılandırılmış mı? (şifreleme anahtarı zorunlu.) */
export function isWpPublishingConfigured() {
  return isEncryptionConfigured();
}

/** İki URL aynı kayıtlı alana mı ait? (www normalize edilir.) */
function sameHost(a, b) {
  try {
    const host = (url) => new URL(url).hostname.replace(/^www\./, '').toLowerCase();
    return host(a) === host(b);
  } catch {
    return false;
  }
}

/** Verilen aday (veya tenant.url) → normalize WP REST tabanı (origin, sondaki / atılmış). */
function resolveSiteUrl(candidate, tenantUrl) {
  const raw = cleanText(candidate, 1000) || tenantUrl;
  let parsed;
  try {
    parsed = new URL(raw, tenantUrl);
  } catch {
    throw new AppError('Geçersiz WordPress site adresi.', 400);
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new AppError('WordPress adresi http/https olmalı.', 400);
  }
  // Application Password, HTTP Basic ile taşınır. Public HTTP üzerinde sır
  // ağda açık metin sayılır; bu aktüatör yalnız TLS ile bağlanır.
  if (parsed.protocol !== 'https:') {
    throw new AppError('WordPress bağlantısı HTTPS kullanmalıdır.', 400);
  }
  if (!sameHost(parsed.toString(), tenantUrl)) {
    throw new AppError('WordPress adresi tenant websitesiyle aynı alan adında olmalı.', 400);
  }
  // Origin + (varsa) alt dizin yolu; trailing slash atılır. /wp-json buna eklenir.
  return parsed.toString().replace(/\/+$/, '');
}

function restUrl(siteUrl, path) {
  return `${siteUrl}/wp-json/wp/v2/${path.replace(/^\/+/, '')}`;
}

function authHeader(username, applicationPassword) {
  // WP Application Password REST için HTTP Basic. Boşluklar WP tarafında önemsiz.
  const token = Buffer.from(`${username}:${applicationPassword}`, 'utf8').toString('base64');
  return `Basic ${token}`;
}

/**
 * SSRF'e karşı sertleştirilmiş JSON istek (GET/POST). Kullanıcı-kontrollü WP
 * host'una giden HER çağrı bundan geçer.
 */
async function safeRequest(method, rawUrl, { body, headers = {}, validateStatus = () => true } = {}) {
  const url = await assertPublicHttpUrl(rawUrl); // şekil + ilk DNS doğrulaması
  const { httpAgent, httpsAgent } = safeHttpAgents();
  return axios({
    method,
    url,
    ...(body !== undefined ? { data: body } : {}),
    timeout: REST_TIMEOUT_MS,
    maxRedirects: 2,
    httpAgent,
    httpsAgent,
    beforeRedirect: (options) => assertRedirectAllowed(options),
    validateStatus,
    headers: { 'User-Agent': USER_AGENT, 'Content-Type': 'application/json', ...headers },
  });
}

/** WP hata gövdesinden okunabilir mesaj çıkarır. */
function wpErrorMessage(response, fallback) {
  const data = response?.data;
  if (data && typeof data === 'object' && data.message) return cleanText(data.message, 300);
  return fallback;
}

/** Bağlantının panele dönen güvenli görünümü (sır SIZMAZ). */
function publicConnection(connection) {
  if (!connection) return null;
  return {
    tenantId: connection.tenantId,
    siteUrl: connection.siteUrl,
    username: connection.username,
    status: connection.status,
    lastPublishedAt: connection.lastPublishedAt || null,
    lastError: connection.lastError || null,
    connectedAt: connection.connectedAt,
    updatedAt: connection.updatedAt,
  };
}

export async function getWordpressConnection(tenantId) {
  const connection = await prisma.wpConnection.findUnique({ where: { tenantId } });
  return publicConnection(connection);
}

/**
 * WP bağlantısını kurar/günceller. Kimlik bilgilerini /users/me (context=edit)
 * ile DOĞRULAR, ardından application password'ü ŞİFRELİ saklar. Yetkisiz/yanlış
 * kimlik → 400; sitenin REST'i kapalı/erişilemez → 502.
 */
export async function connectWordpress(tenantId, { username, applicationPassword, siteUrl } = {}, {
  requestFn = safeRequest,
} = {}) {
  if (!isWpPublishingConfigured()) {
    throw new AppError('WordPress yayını yapılandırılmamış (şifreleme anahtarı yok).', 503);
  }
  const tenant = await prisma.tenant.findUnique({ where: { id: tenantId } });
  if (!tenant) throw new AppError('Tenant bulunamadı.', 404);

  const user = cleanText(username, 200);
  const secret = String(applicationPassword || '').trim();
  if (!user || !secret) throw new AppError('WordPress kullanıcı adı ve application password gerekli.', 400);

  const base = resolveSiteUrl(siteUrl, tenant.url);
  let response;
  try {
    response = await requestFn('get', restUrl(base, 'users/me?context=edit'), {
      headers: { Authorization: authHeader(user, secret) },
    });
  } catch (err) {
    logger.warn('[wp] bağlantı doğrulaması erişilemedi', { tenantId, error: err.message });
    throw new AppError('WordPress REST adresine ulaşılamadı.', 502);
  }
  if (response.status === 401 || response.status === 403) {
    throw new AppError('WordPress kimlik bilgileri reddedildi (kullanıcı adı / application password).', 400);
  }
  if (response.status < 200 || response.status >= 300) {
    throw new AppError(wpErrorMessage(response, `WordPress REST beklenmedik yanıt: ${response.status}.`), 502);
  }
  const caps = response.data?.capabilities || {};
  if (caps.edit_posts !== true && caps.publish_posts !== true) {
    throw new AppError('Bu WordPress kullanıcısının içerik oluşturma yetkisi yok.', 400);
  }

  const data = {
    siteUrl: base,
    username: user,
    appPasswordEnc: encryptSecret(secret),
    status: 'CONNECTED',
    lastError: null,
  };
  const connection = await prisma.wpConnection.upsert({
    where: { tenantId },
    create: { tenantId, ...data },
    update: data,
  });
  logger.info('[wp] bağlantı kuruldu', { tenantId, siteUrl: base, username: user });
  return publicConnection(connection);
}

export async function disconnectWordpress(tenantId) {
  const existing = await prisma.wpConnection.findUnique({ where: { tenantId } });
  if (!existing) throw new AppError('WordPress bağlantısı bulunamadı.', 404);
  await prisma.wpConnection.delete({ where: { tenantId } });
  return { disconnected: true };
}

/**
 * Onaylı bir içerik taslağını WP'ye DRAFT post olarak basar ve taslağın yaşam
 * döngüsünü kapatır (status PUBLISHED + wpPostId/wpUrl).
 *
 * Akış: taslak APPROVED olmalı → WP /posts (status:draft) → dönen {id, link} ile
 * markContentDraftPublished. Aynı taslak ikinci kez basılırsa markContentDraft-
 * Published idempotent koruması (farklı post id'de 409) devreye girer.
 */
/**
 * Tenant'ın WP'sine DRAFT post oluşturan ORTAK aktüatör (içerik taslağı + teknik-fix
 * köprüsü #14 paylaşır). status:'draft' → insan WP panelinde son onayı verir.
 * @returns {Promise<{wpPostId:number, wpUrl:string|null}>}
 */
export async function createWpDraftPost(tenantId, { title, contentHtml } = {}, { requestFn = safeRequest } = {}) {
  if (!isWpPublishingConfigured()) {
    throw new AppError('WordPress yayını yapılandırılmamış (şifreleme anahtarı yok).', 503);
  }
  const connection = await prisma.wpConnection.findUnique({ where: { tenantId } });
  if (!connection) throw new AppError('Önce WordPress bağlantısı kurun.', 409);

  let applicationPassword;
  try {
    applicationPassword = decryptSecret(connection.appPasswordEnc);
  } catch (err) {
    logger.error('[wp] application password çözülemedi', { tenantId, error: err.message });
    throw new AppError('WordPress kimlik bilgisi çözülemedi; bağlantıyı yeniden kurun.', 500);
  }

  const payload = {
    title: cleanText(title, 200) || 'Taslak',
    content: contentHtml,
    status: 'draft',
  };

  let response;
  try {
    response = await requestFn('post', restUrl(connection.siteUrl, 'posts'), {
      body: payload,
      headers: { Authorization: authHeader(connection.username, applicationPassword) },
    });
  } catch (err) {
    await prisma.wpConnection.update({ where: { tenantId }, data: { status: 'ERROR', lastError: cleanText(err.message, 300) } });
    logger.warn('[wp] taslak basımı erişilemedi', { tenantId, error: err.message });
    throw new AppError('WordPress REST adresine ulaşılamadı.', 502);
  }

  if (response.status === 401 || response.status === 403) {
    await prisma.wpConnection.update({ where: { tenantId }, data: { status: 'ERROR', lastError: 'Kimlik bilgileri reddedildi.' } });
    throw new AppError('WordPress kimlik bilgileri reddedildi; bağlantıyı yenileyin.', 400);
  }
  if (response.status < 200 || response.status >= 300) {
    const message = wpErrorMessage(response, `WordPress yayını başarısız: ${response.status}.`);
    await prisma.wpConnection.update({ where: { tenantId }, data: { status: 'ERROR', lastError: message } });
    throw new AppError(message, 502);
  }

  const wpPostId = Number(response.data?.id);
  if (!Number.isInteger(wpPostId) || wpPostId <= 0) {
    throw new AppError('WordPress geçerli bir post ID döndürmedi.', 502);
  }
  const wpUrl = cleanText(response.data?.link, 1000) || null;
  await prisma.wpConnection.update({ where: { tenantId }, data: { status: 'CONNECTED', lastError: null, lastPublishedAt: new Date() } });
  return { wpPostId, wpUrl };
}

export async function publishContentDraftToWordpress(tenantId, draftId, {
  requestFn = safeRequest,
} = {}) {
  const draft = await prisma.contentDraft.findUnique({ where: { id: draftId } });
  if (!draft || draft.tenantId !== tenantId) throw new AppError('İçerik taslağı bulunamadı.', 404);
  if (draft.status !== 'APPROVED' && draft.status !== 'PUBLISHED') {
    throw new AppError('Yalnız onaylı taslaklar yayınlanabilir.', 409);
  }

  const { wpPostId, wpUrl } = await createWpDraftPost(tenantId, {
    title: cleanText(draft.title, 200) || draft.h2,
    contentHtml: draft.contentHtml,
  }, { requestFn });

  const published = await markContentDraftPublished(tenantId, draftId, { wpPostId, wpUrl });
  logger.info('[wp] taslak DRAFT olarak basıldı', { tenantId, draftId, wpPostId });
  return published;
}

/**
 * Haftalık ajan için "autopilot" yayın — panelden onaylanmış (APPROVED) taslakları
 * tenant'ın WP'sine DRAFT post olarak basar. İnsan son onayı WP draft'ında verir
 * (onay kapısı korunur). WP bağlantısı / şifreleme yoksa SESSİZCE atlar ve ASLA
 * fırlatmaz — heartbeat'i durduramaz. Tek taslağın hatası diğerlerini engellemez.
 */
export async function autoPublishApprovedDrafts(tenantId, {
  publishFn = publishContentDraftToWordpress,
} = {}) {
  try {
    if (!isWpPublishingConfigured()) return { published: 0, skipped: 'şifreleme yapılandırılmamış' };
    const connection = await prisma.wpConnection.findUnique({ where: { tenantId } });
    if (!connection) return { published: 0, skipped: 'WordPress bağlantısı yok' };

    const approved = await prisma.contentDraft.findMany({ where: { tenantId, status: 'APPROVED' } });
    if (!approved.length) return { published: 0, skipped: null };

    let published = 0;
    for (const draft of approved) {
      try {
        await publishFn(tenantId, draft.id);
        published += 1;
      } catch (err) {
        logger.warn('[wp] autopilot taslak basımı atlandı', { tenantId, draftId: draft.id, error: err.message });
      }
    }
    if (published) logger.info('[wp] autopilot onaylı taslakları WP draft olarak bastı', { tenantId, published });
    return { published, skipped: null };
  } catch (err) {
    logger.warn('[wp] autopilot yayın atlandı', { tenantId, error: err.message });
    return { published: 0, skipped: err.message };
  }
}

export default {
  isWpPublishingConfigured,
  getWordpressConnection,
  connectWordpress,
  disconnectWordpress,
  publishContentDraftToWordpress,
  autoPublishApprovedDrafts,
};
