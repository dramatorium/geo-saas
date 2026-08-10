import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import prisma from '../services/db/prisma.js';
import { createCheckout } from '../services/payments/paymentService.js';

const WS = 'ws-bill';
const USER = 'user-bill';

beforeEach(() => {
  prisma.__reset();
  prisma.__seed('workspace', [{ id: WS, name: 'W', plan: 'FREE' }]);
  prisma.__seed('user', [{ id: USER, email: 'user@example.com', workspaceId: WS, role: 'CLIENT' }]);
});

test('legacy one-time and unknown packages are rejected', async () => {
  await assert.rejects(
    () => createCheckout({ workspaceId: WS, userId: USER, packageId: 'legacy-one-time-package', billingProfile: {} }),
    (err) => err.statusCode === 400
  );
  await assert.rejects(
    () => createCheckout({ workspaceId: WS, userId: USER, packageId: 'unknown', billingProfile: {} }),
    (err) => err.statusCode === 400
  );
});

test('existing active subscription blocks a second checkout', async () => {
  prisma.__seed('billingSubscription', [{
    id: 'sub-1',
    workspaceId: WS,
    provider: 'iyzico',
    packageId: 'yapay-zeka-danismanlik',
    plan: 'PRO',
    status: 'ACTIVE',
    subscriptionReferenceCode: 'ref-1',
  }]);
  await assert.rejects(
    () => createCheckout({ workspaceId: WS, userId: USER, packageId: 'yapay-zeka-danismanlik', billingProfile: {} }),
    (err) => err.statusCode === 409
  );
});

/* ⚠️⚠️ BU TEST BİR ÇALIŞMA-ZAMANI KUSURUNUN KARŞILIĞI, süs değil: billingController
   `getPaketLimitleri`i kullanıyor ama İMPORT ETMİYORDU → `billing/status` her
   çağrıda ReferenceError ile 500 dönüyordu. `node --check` bunu göremez (sözdizimi
   geçerli), ve kusur uzun süre e-posta kapısının 403'ü arkasında görünmedi.
   Denetleyiciyi GERÇEKTEN çağıran tek test bu — paket kataloğuna dokunursan koru. */
test('getStatus paket kataloğunu hatasız döndürür (import zinciri sağlam)', async () => {
  const { getStatus } = await import('../controllers/billingController.js');
  let govde = null;
  const res = { status: () => res, json: (d) => { govde = d; return res; } };
  await getStatus({ user: { sub: USER, workspaceId: WS, role: 'CLIENT' } }, res);
  assert.equal(govde.error, false);
  assert.ok(Array.isArray(govde.packages) && govde.packages.length >= 3);
  for (const p of govde.packages) {
    assert.ok(p.limitler, `paket ${p.id} için limitler hesaplanmalı`);
    assert.equal(typeof p.available, 'boolean');
  }
});
