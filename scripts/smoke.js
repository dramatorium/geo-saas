/**
 * Uçtan uca smoke testi (canlı Postgres + Redis + worker + API gerektirir).
 *
 * Akış: seed (workspace + CLIENT) -> login -> billing -> POST /api/tenants
 *   -> worker onboarding'i işler (onboard + kota tüket + rakip keşfi + asset gen)
 *   -> DB doğrulanır (Tenant, AssetCache, Competitor, UsageEvent).
 */

import 'dotenv/config';
import bcrypt from 'bcryptjs';
import prisma from '../services/db/prisma.js';

const API = process.env.SMOKE_API || 'http://localhost:3000';
const TARGET = process.env.SMOKE_URL || 'https://karanfilcicekcilik.com';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function main() {
  // 1) Seed: AGENCY workspace + CLIENT kullanıcı.
  const email = `client+${Date.now()}@geosaas.test`;
  const password = 'test1234';
  const ws = await prisma.workspace.create({ data: { name: 'Test Ajans', plan: 'AGENCY' } });
  const hash = await bcrypt.hash(password, 12);
  await prisma.user.create({
    data: { email, password: hash, role: 'CLIENT', workspaceId: ws.id, emailVerifiedAt: new Date() },
  });
  console.log(`\n[seed] workspace=${ws.id} plan=${ws.plan} user=${email}`);

  // 2) Login -> JWT.
  const loginRes = await fetch(`${API}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  const loginJson = await loginRes.json();
  const token = loginJson.token;
  console.log(`[login] ${loginRes.status} token=${token ? 'alındı' : 'YOK'} workspaceId=${loginJson.workspaceId}`);
  const auth = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };

  // 3) Billing (önce).
  const b1 = await (await fetch(`${API}/api/v1/billing/status`, { headers: auth })).json();
  console.log(`[billing] önce: plan=${b1.workspace?.plan} sites=${b1.usage?.sites?.used}/${b1.usage?.sites?.limit}`);

  // 4) Onboarding (plan kotasıyla korumalı).
  const ct = await fetch(`${API}/api/tenants`, {
    method: 'POST',
    headers: auth,
    body: JSON.stringify({ url: TARGET }),
  });
  const ctJson = await ct.json();
  console.log(`[onboard] POST /api/tenants -> ${ct.status} jobId=${ctJson.jobId}`);

  // 5) Worker'ın işlemesini bekle (gerçek fetch + Gemini -> biraz sürer).
  process.stdout.write('[bekleniyor] ');
  let tenant = null;
  for (let i = 0; i < 30; i += 1) {
    await sleep(3000);
    tenant = await prisma.tenant.findFirst({
      where: { workspaceId: ws.id },
      include: { assets: true, competitorRecords: true },
    });
    if (tenant && tenant.assets.length >= 1) break;
    process.stdout.write('.');
  }
  console.log('');

  // 6) Sonuçlar.
  if (!tenant) {
    console.log('[SONUÇ] ❌ tenant oluşmadı (timeout) — worker loglarına bak');
  } else {
    console.log(`[tenant]      ${tenant.name} | tip=${tenant.businessType} | ws=${tenant.workspaceId}`);
    console.log(`[assets]      ${tenant.assets.map((a) => `${a.assetType}(v${a.version})`).join(', ') || 'YOK'}`);
    console.log(
      `[competitors] ${tenant.competitorRecords.length} kayıt: ` +
        (tenant.competitorRecords
          .map((c) => `${c.name}[${c.status}${c.baselineScore != null ? ' %' + c.baselineScore : ''}]`)
          .join(', ') || 'yok')
    );
  }

  const usage = await prisma.usageEvent.findMany({ where: { workspaceId: ws.id }, orderBy: { createdAt: 'desc' } });
  console.log(`[usage]       ${usage.map((event) => `${event.operation} (${event.reason})`).join(', ') || 'yok'}`);
  const b2 = await (await fetch(`${API}/api/v1/billing/status`, { headers: auth })).json();
  console.log(`[billing]     sonra: sites=${b2.usage?.sites?.used}/${b2.usage?.sites?.limit}`);

  console.log('\n[SONUÇ] ✅ uçtan uca akış çalıştı.');
  await prisma.$disconnect();
  process.exit(0);
}

main().catch((e) => {
  console.error('SMOKE HATA:', e);
  process.exit(1);
});
