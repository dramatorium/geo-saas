import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import prisma from '../services/db/prisma.js';
import { refreshTenantFaqs } from '../services/boost/faqGenerator.js';

const TENANT_ID = 'tenant-faq-refresh';

beforeEach(() => {
  prisma.__reset();
  prisma.__seed('tenant', [{
    id: TENANT_ID,
    name: 'FAQ İşletmesi',
    url: 'https://example.com',
    businessType: 'ProfessionalService',
    industryKeywords: ['GEO danışmanlığı'],
    faqItems: [],
  }]);
});

test('FAQ yenileme içerik monitörünün çok sayfalı metnini yeniden taramadan kullanır', async () => {
  let extracted = false;
  let suppliedText = null;
  const faqs = [{
    question: 'Hangi hizmetleri sunuyorsunuz?',
    answer: 'GEO danışmanlığı ve içerik analizi sunuyoruz.',
  }];

  const result = await refreshTenantFaqs(TENANT_ID, {
    siteText: 'SAYFA: /hizmetler GEO danışmanlığı ve içerik analizi.',
    extractFn: async () => {
      extracted = true;
      throw new Error('çağrılmamalı');
    },
    generateFn: async (input) => {
      suppliedText = input.siteText;
      return faqs;
    },
  });

  const tenant = await prisma.tenant.findUnique({ where: { id: TENANT_ID } });
  assert.equal(extracted, false);
  assert.match(suppliedText, /GEO danışmanlığı/);
  assert.deepEqual(result, faqs);
  assert.deepEqual(tenant.faqItems, faqs);
});

test('hazır site metni yoksa FAQ yenileme sitemap destekli çıkarıcıya düşer', async () => {
  let extractedUrl = null;
  let suppliedText = null;
  const result = await refreshTenantFaqs(TENANT_ID, {
    extractFn: async (url) => {
      extractedUrl = url;
      return { text: 'Ana sayfa ve hizmetler sayfasından birleşik içerik.' };
    },
    generateFn: async (input) => {
      suppliedText = input.siteText;
      return [{
        question: 'İçerik nereden geliyor?',
        answer: 'Website sayfalarından derlenmektedir.',
      }];
    },
  });

  assert.equal(extractedUrl, 'https://example.com');
  assert.match(suppliedText, /birleşik içerik/);
  assert.equal(result.length, 1);
});

test('geçerli boş FAQ sonucu eski SSS verisini temizler', async () => {
  await prisma.tenant.update({
    where: { id: TENANT_ID },
    data: {
      faqItems: [{ question: 'Eski soru?', answer: 'Artık geçersiz eski cevap.' }],
    },
  });

  const result = await refreshTenantFaqs(TENANT_ID, {
    siteText: 'Güncel site içeriği.',
    generateFn: async () => [],
  });

  const tenant = await prisma.tenant.findUnique({ where: { id: TENANT_ID } });
  assert.deepEqual(result, []);
  assert.deepEqual(tenant.faqItems, []);
});

test('FAQ üretim hatası eski doğrulanmış SSS verisini korur', async () => {
  const existing = [{ question: 'Geçerli soru?', answer: 'Geçerli mevcut cevap.' }];
  await prisma.tenant.update({ where: { id: TENANT_ID }, data: { faqItems: existing } });

  const result = await refreshTenantFaqs(TENANT_ID, {
    siteText: 'Güncel site içeriği.',
    generateFn: async () => { throw new Error('provider unavailable'); },
  });

  const tenant = await prisma.tenant.findUnique({ where: { id: TENANT_ID } });
  assert.equal(result, null);
  assert.deepEqual(tenant.faqItems, existing);
});
