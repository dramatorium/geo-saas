import prisma from '../services/db/prisma.js';
import { AppError } from '../middleware/errorHandler.js';
import { discoverLogoCandidates } from '../services/brand/logoDiscovery.js';

async function tenantForLogo(id) {
  const tenant = await prisma.tenant.findUnique({ where: { id }, select: { id: true, url: true, logoUrl: true } });
  if (!tenant) throw new AppError('Site bulunamadı.', 404);
  return tenant;
}

export async function findTenantLogos(req, res) {
  const tenant = await tenantForLogo(req.params.id);
  try {
    const candidates = await discoverLogoCandidates(tenant.url);
    res.json({ error: false, siteUrl: tenant.url, currentLogoUrl: tenant.logoUrl, candidates });
  } catch (error) {
    throw new AppError(`Logo aranamadı: ${error.message}`, 422);
  }
}

export async function saveTenantLogo(req, res) {
  const tenant = await tenantForLogo(req.params.id);
  const logoUrl = req.body?.logoUrl;
  if (logoUrl !== null && (typeof logoUrl !== 'string' || !logoUrl || logoUrl.length > 500)) {
    throw new AppError('Geçerli bir logo adresi seçin.', 400);
  }
  if (logoUrl) {
    let candidates;
    try { candidates = await discoverLogoCandidates(tenant.url); }
    catch (error) { throw new AppError(`Logo doğrulanamadı: ${error.message}`, 422); }
    if (!candidates.some((candidate) => candidate.url === logoUrl)) {
      throw new AppError('Logo artık bu sitede bulunamadı. Yeniden arayın.', 400);
    }
  }
  const updated = await prisma.tenant.update({ where: { id: tenant.id }, data: { logoUrl: logoUrl || null }, select: { id: true, logoUrl: true } });
  res.json({ error: false, tenant: updated });
}
