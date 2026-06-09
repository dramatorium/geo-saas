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
