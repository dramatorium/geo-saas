import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  discoverSitemap,
  parseRobotsSitemaps,
  parseSitemapXml,
  prioritizeSiteUrls,
} from '../../services/boost/sitemap.js';
import { extractSiteContent } from '../../services/boost/semanticExtractor.js';

function urlset(urls) {
  return `<?xml version="1.0"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${
    urls.map((url) => `<url><loc>${url}</loc></url>`).join('')
  }</urlset>`;
}

test('robots.txt sitemap satırlarını case-insensitive çıkarır', () => {
  assert.deepEqual(parseRobotsSitemaps(`
    User-agent: *
    Sitemap: https://example.com/sitemap.xml
    sitemap: https://example.com/sitemap-index.xml
  `), [
    'https://example.com/sitemap.xml',
    'https://example.com/sitemap-index.xml',
  ]);
});

test('sitemap XML urlset ve sitemapindex türlerini yapısal olarak ayrıştırır', () => {
  assert.deepEqual(parseSitemapXml(urlset(['https://example.com/a'])), {
    type: 'urlset',
    urls: ['https://example.com/a'],
  });
  assert.deepEqual(parseSitemapXml(`
    <sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
      <sitemap><loc>https://example.com/pages.xml</loc></sitemap>
    </sitemapindex>
  `), {
    type: 'index',
    urls: ['https://example.com/pages.xml'],
  });
  assert.deepEqual(parseSitemapXml('<html>not xml sitemap</html>'), { type: 'unknown', urls: [] });
});

test('sitemap keşfi indexleri açar, aynı-site sınırını korur ve önemli sayfaları önceliklendirir', async () => {
  const responses = new Map([
    ['https://www.example.com/robots.txt', `
      Sitemap: https://example.com/sitemap-index.xml
      Sitemap: https://evil.example.net/sitemap.xml
    `],
    ['https://example.com/sitemap-index.xml', `
      <sitemapindex>
        <sitemap><loc>https://example.com/pages.xml</loc></sitemap>
        <sitemap><loc>https://evil.example.net/private.xml</loc></sitemap>
      </sitemapindex>
    `],
    ['https://www.example.com/sitemap.xml', urlset([
      'https://www.example.com/iletisim',
      'https://www.example.com/privacy',
      'https://www.example.com/catalog.pdf',
      'https://evil.example.net/stolen',
    ])],
    ['https://example.com/pages.xml', urlset([
      'https://example.com/blog/yazi',
      'https://example.com/hizmetler/danismanlik',
      'https://example.com/hakkimizda',
      'https://example.com/tag/geo',
    ])],
  ]);
  const calls = [];
  const fetcher = async (url) => {
    calls.push(url);
    if (!responses.has(url)) throw new Error('404');
    return { data: responses.get(url) };
  };

  const result = await discoverSitemap('https://www.example.com/', { fetcher, maxUrls: 10 });

  assert.deepEqual(result.pageUrls, [
    'https://www.example.com/iletisim',
    'https://example.com/hakkimizda',
    'https://example.com/hizmetler/danismanlik',
    'https://example.com/blog/yazi',
  ]);
  assert.equal(calls.some((url) => url.includes('evil.example.net')), false);
  assert.equal(result.sitemapUrls.includes('https://example.com/sitemap-index.xml'), true);
  assert.equal(result.sitemapUrls.includes('https://example.com/pages.xml'), true);
});

test('URL önceliklendirme aynı siteyi, HTML sayfalarını ve limiti uygular', () => {
  const urls = prioritizeSiteUrls([
    'https://example.com/blog/post',
    'https://example.com/hizmetler',
    'https://example.com/file.pdf',
    'https://example.com/gizlilik-politikasi',
    'https://other.example/hizmetler',
    'https://example.com/hizmetler',
  ], 'https://example.com', 2);
  assert.deepEqual(urls, [
    'https://example.com/hizmetler',
    'https://example.com/blog/post',
  ]);
});

test('semantik içerik ana sayfa ile sitemap sayfalarını birleştirir ve başarısız sayfayı atlar', async () => {
  const calls = [];
  const result = await extractSiteContent('https://example.com', {
    maxPages: 3,
    discoverFn: async () => ({
      sitemapUrls: ['https://example.com/sitemap.xml'],
      pageUrls: ['https://example.com/hizmetler', 'https://example.com/iletisim'],
    }),
    extractFn: async (url) => {
      calls.push(url);
      if (url.endsWith('/iletisim')) throw new Error('timeout');
      return { title: `Başlık ${url}`, description: '', text: `İçerik ${url}` };
    },
  });

  assert.deepEqual(calls, [
    'https://example.com/',
    'https://example.com/hizmetler',
    'https://example.com/iletisim',
  ]);
  assert.deepEqual(result.pages, [
    'https://example.com/',
    'https://example.com/hizmetler',
  ]);
  assert.match(result.text, /SAYFA: https:\/\/example\.com\/hizmetler/);
  assert.equal(result.sitemapUrls.length, 1);
});

test('semantik içerik GSC hedef sayfasını sitemap sırasından önce tarar', async () => {
  const fetched = [];
  const result = await extractSiteContent('https://example.com/', {
    maxPages: 3,
    priorityPages: ['https://example.com/hedef', 'https://evil.test/dis'],
    discoverFn: async () => ({
      sitemapUrls: ['https://example.com/sitemap.xml'],
      pageUrls: ['https://example.com/diger'],
    }),
    extractFn: async (url) => {
      fetched.push(url);
      return { title: url, description: '', text: `Yeterli gerçek içerik: ${url}` };
    },
  });
  assert.deepEqual(fetched, [
    'https://example.com/',
    'https://example.com/hedef',
    'https://example.com/diger',
  ]);
  assert.equal(result.pages.includes('https://evil.test/dis'), false);
});

test('sitemap bulunamazsa semantik içerik ana sayfaya güvenli biçimde düşer', async () => {
  const result = await extractSiteContent('https://example.com', {
    discoverFn: async () => {
      throw new Error('sitemap yok');
    },
    extractFn: async (url) => ({ title: 'Ana Sayfa', description: '', text: `İçerik ${url}` }),
  });

  assert.deepEqual(result.pages, ['https://example.com/']);
  assert.deepEqual(result.sitemapUrls, []);
});
