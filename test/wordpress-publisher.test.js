import { after, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';

// secretBox şifreleme anahtarını app modülleri YÜKLENMEDEN ÖNCE ayarla: secretBox
// env'i import anında dondurur, bu yüzden tüm uygulama modülleri dinamik import
// edilir (statik import'lar bu atamadan önce çalışırdı). Böylece global setup'ın
// "şifreleme testte kapalı" varsayımı bozulmadan WP yayını gerçekçi test edilir.
process.env.GSC_TOKEN_ENC_KEY = 'test-wp-enc-key-please-change-32ch';

const prisma = (await import('../services/db/prisma.js')).default;
const {
  connectWordpress,
  publishContentDraftToWordpress,
  getWordpressConnection,
  autoPublishApprovedDrafts,
} = await import('../services/content/wordpressPublisher.js');
const { decryptSecret } = await import('../services/crypto/secretBox.js');
const { cacheConnection, connection } = await import('../services/queue/connection.js');

const TENANT_ID = 'wp_tenant';
const APP_PASSWORD = 'abcd EFGH ijkl MNOP';

function seedTenant() {
  prisma.__seed('tenant', [{ id: TENANT_ID, name: 'Rize Çiçek', url: 'https://example.com/' }]);
}

function seedApprovedDraft(overrides = {}) {
  prisma.__seed('contentDraft', [{
    id: 'draft_1',
    tenantId: TENANT_ID,
    status: 'APPROVED',
    targetQuery: 'rize kurumsal çiçek',
    targetPage: 'https://example.com/kurumsal',
    title: 'Rize Kurumsal Çiçek',
    h2: 'Rize kurumsal çiçek gönderimi',
    shortAnswer: 'Aynı gün kurumsal çiçek gönderiyoruz.',
    faqItems: [],
    contentHtml: '<!-- wp:paragraph --><p>Aynı gün.</p><!-- /wp:paragraph -->',
    approvedAt: new Date('2026-06-11T08:00:00Z'),
    ...overrides,
  }]);
}

/** Çağrıları kaydeden, kanned yanıt döndüren sahte SSRF-güvenli istek. */
function fakeRequest(responder) {
  const calls = [];
  const fn = async (method, url, options = {}) => {
    calls.push({ method, url, ...options });
    return responder(method, url, options);
  };
  fn.calls = calls;
  return fn;
}

beforeEach(() => {
  prisma.__reset();
  seedTenant();
});

after(() => {
  connection.disconnect();
  cacheConnection.disconnect();
});

test('connectWordpress kimliği doğrular ve application password ŞİFRELİ saklanır (düz metin sızmaz)', async () => {
  const requestFn = fakeRequest(() => ({ status: 200, data: { capabilities: { publish_posts: true } } }));
  const result = await connectWordpress(
    TENANT_ID,
    { username: 'editor', applicationPassword: APP_PASSWORD },
    { requestFn },
  );

  assert.equal(result.username, 'editor');
  assert.equal(result.status, 'CONNECTED');
  assert.equal(result.siteUrl, 'https://example.com'); // origin, trailing slash atılmış
  // /users/me?context=edit doğrulamasına Basic auth ile gidilmiş olmalı.
  assert.match(requestFn.calls[0].url, /\/wp-json\/wp\/v2\/users\/me\?context=edit$/);
  assert.match(requestFn.calls[0].headers.Authorization, /^Basic /);

  const stored = await prisma.wpConnection.findUnique({ where: { tenantId: TENANT_ID } });
  assert.notEqual(stored.appPasswordEnc, APP_PASSWORD); // DÜZ saklanmaz
  assert.match(stored.appPasswordEnc, /^v1:/); // secretBox paketi
  assert.equal(decryptSecret(stored.appPasswordEnc), APP_PASSWORD); // geri çözülür
});

test('connectWordpress farklı alan adındaki siteUrl’i reddeder (kendi sitesi dışına bağlanamaz)', async () => {
  const requestFn = fakeRequest(() => ({ status: 200, data: {} }));
  await assert.rejects(
    () => connectWordpress(
      TENANT_ID,
      { username: 'editor', applicationPassword: APP_PASSWORD, siteUrl: 'https://baska-site.com' },
      { requestFn },
    ),
    /aynı alan adında/,
  );
  assert.equal(requestFn.calls.length, 0); // doğrulama isteği bile atılmaz
});

test('connectWordpress public HTTP üzerinde Application Password göndermez', async () => {
  prisma.__seed('tenant', [{ id: 'wp_http', name: 'HTTP Site', url: 'http://plain.example.com/' }]);
  const requestFn = fakeRequest(() => ({ status: 200, data: { capabilities: { edit_posts: true } } }));
  await assert.rejects(
    () => connectWordpress(
      'wp_http',
      { username: 'editor', applicationPassword: APP_PASSWORD },
      { requestFn },
    ),
    /HTTPS/,
  );
  assert.equal(requestFn.calls.length, 0);
});

test('connectWordpress yetenek bilgisi eksik kullanıcıyı yazabilir varsaymaz', async () => {
  const requestFn = fakeRequest(() => ({ status: 200, data: {} }));
  await assert.rejects(
    () => connectWordpress(
      TENANT_ID,
      { username: 'subscriber', applicationPassword: APP_PASSWORD },
      { requestFn },
    ),
    /içerik oluşturma yetkisi yok/,
  );
  assert.equal(await getWordpressConnection(TENANT_ID), null);
});

test('connectWordpress yanlış kimlikte (401) 400 fırlatır ve sır saklanmaz', async () => {
  const requestFn = fakeRequest(() => ({ status: 401, data: { message: 'reddedildi' } }));
  await assert.rejects(
    () => connectWordpress(TENANT_ID, { username: 'editor', applicationPassword: 'yanlis' }, { requestFn }),
    /reddedildi/,
  );
  assert.equal(await getWordpressConnection(TENANT_ID), null);
});

test('publishContentDraftToWordpress onaylı taslağı DRAFT olarak basar ve yaşam döngüsünü kapatır', async () => {
  await connectWordpress(
    TENANT_ID,
    { username: 'editor', applicationPassword: APP_PASSWORD },
    { requestFn: fakeRequest(() => ({ status: 200, data: { capabilities: { publish_posts: true } } })) },
  );
  seedApprovedDraft();

  const requestFn = fakeRequest(() => ({ status: 201, data: { id: 123, link: 'https://example.com/?p=123' } }));
  const published = await publishContentDraftToWordpress(TENANT_ID, 'draft_1', { requestFn });

  assert.equal(published.status, 'PUBLISHED');
  assert.equal(published.wpPostId, 123);
  assert.equal(published.wpUrl, 'https://example.com/?p=123');

  const post = requestFn.calls[0];
  assert.equal(post.method, 'post');
  assert.match(post.url, /\/wp-json\/wp\/v2\/posts$/);
  assert.equal(post.body.status, 'draft'); // İNSAN onayı WP panelinde kalır
  assert.equal(post.body.content, '<!-- wp:paragraph --><p>Aynı gün.</p><!-- /wp:paragraph -->');
  assert.match(post.headers.Authorization, /^Basic /);

  const conn = await getWordpressConnection(TENANT_ID);
  assert.ok(conn.lastPublishedAt);
  assert.equal(conn.status, 'CONNECTED');
});

test('publish onaylanmamış taslağı reddeder (onay kapısı)', async () => {
  await connectWordpress(
    TENANT_ID,
    { username: 'editor', applicationPassword: APP_PASSWORD },
    { requestFn: fakeRequest(() => ({ status: 200, data: { capabilities: { publish_posts: true } } })) },
  );
  seedApprovedDraft({ id: 'draft_open', status: 'DRAFT' });
  const requestFn = fakeRequest(() => ({ status: 201, data: { id: 9 } }));
  await assert.rejects(
    () => publishContentDraftToWordpress(TENANT_ID, 'draft_open', { requestFn }),
    /onaylı taslaklar/,
  );
  assert.equal(requestFn.calls.length, 0); // WP'ye hiç gidilmez
});

test('publish bağlantı yokken 409 fırlatır', async () => {
  seedApprovedDraft();
  const requestFn = fakeRequest(() => ({ status: 201, data: { id: 9 } }));
  await assert.rejects(
    () => publishContentDraftToWordpress(TENANT_ID, 'draft_1', { requestFn }),
    /WordPress bağlantısı/i,
  );
  assert.equal(requestFn.calls.length, 0);
});

test('autopilot WP bağlantısı yokken sessizce atlar (fırlatmaz, heartbeat’i bozmaz)', async () => {
  seedApprovedDraft();
  const result = await autoPublishApprovedDrafts(TENANT_ID);
  assert.equal(result.published, 0);
  assert.match(result.skipped, /bağlantısı yok/i);
});

test('autopilot tüm onaylı taslakları WP draft olarak basar; bir taslağın hatası diğerini engellemez', async () => {
  await connectWordpress(
    TENANT_ID,
    { username: 'editor', applicationPassword: APP_PASSWORD },
    { requestFn: fakeRequest(() => ({ status: 200, data: { capabilities: { publish_posts: true } } })) },
  );
  seedApprovedDraft({ id: 'ok_1' });
  seedApprovedDraft({ id: 'ok_2', targetQuery: 'rize günlük çiçek' });

  let calls = 0;
  const publishFn = async (tenantId, draftId) => {
    calls += 1;
    if (draftId === 'ok_1') throw new Error('geçici WP hatası');
    return { id: draftId, status: 'PUBLISHED' };
  };
  const result = await autoPublishApprovedDrafts(TENANT_ID, { publishFn });
  assert.equal(calls, 2); // ikisi de denendi
  assert.equal(result.published, 1); // biri hata, diğeri başarılı
  assert.equal(result.skipped, null);
});

test('publish WP hatasında (5xx) bağlantıyı ERROR işaretler ve taslağı yayınlamaz', async () => {
  await connectWordpress(
    TENANT_ID,
    { username: 'editor', applicationPassword: APP_PASSWORD },
    { requestFn: fakeRequest(() => ({ status: 200, data: { capabilities: { publish_posts: true } } })) },
  );
  seedApprovedDraft();
  const requestFn = fakeRequest(() => ({ status: 500, data: { message: 'sunucu hatası' } }));
  await assert.rejects(
    () => publishContentDraftToWordpress(TENANT_ID, 'draft_1', { requestFn }),
    /sunucu hatası/,
  );
  const draft = await prisma.contentDraft.findUnique({ where: { id: 'draft_1' } });
  assert.equal(draft.status, 'APPROVED'); // yayınlanmadı
  const conn = await getWordpressConnection(TENANT_ID);
  assert.equal(conn.status, 'ERROR');
});
