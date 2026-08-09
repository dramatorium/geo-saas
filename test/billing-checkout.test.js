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
