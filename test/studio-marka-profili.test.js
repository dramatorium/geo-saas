/**
 * Kapı 2 — Marka Profili kalıcılığı, sınırlı otomatik düzeltme ve doğrulamanın
 * revision akışına BAĞLANMASI.
 *
 * ⚠️⚠️ EN KRİTİK TEST: "doğrulama başarısızsa onay ve dağıtım YOK". Marka
 *    doğrulaması bir uyarı değil, gerçek bir kapı olmalı; bu dosya o kapıyı
 *    uçtan uca (profil → taslak → doğrulama → onay reddi) kanıtlıyor.
 */

import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';

import prisma from '../services/db/prisma.js';
import {
  getBrandProfile,
  profileCompleteness,
  setLockedFields,
  upsertBrandProfile,
} from '../services/brand/brandProfile.js';
import { MAX_AI_FIX_ROUNDS, applyDeterministicFixes, canRequestAiFix } from '../services/brand/autoFix.js';
import { hadUnsafeContent, sanitizeHtml } from '../services/brand/htmlSanitizer.js';
import { upsertDocument } from '../services/studio/documentService.js';
import { approveRevision, createRevision, submitForReview } from '../services/studio/revisionService.js';
import { createDeployment } from '../services/studio/deploymentService.js';
import { collectSiteFacts, validateRevision } from '../services/studio/validationRunner.js';

const TENANT = 'tenant-a';
const OTHER = 'tenant-b';

beforeEach(() => {
  prisma.__reset();
  prisma.__seed('tenant', [
    { id: TENANT, name: 'A', url: 'https://a.example' },
    { id: OTHER, name: 'B', url: 'https://b.example' },
  ]);
});

async function profilKur(patch = {}) {
  await upsertBrandProfile(TENANT, {
    legalName: 'Örnek Yapı',
    phone: '+90 212 000 00 00',
    email: 'bilgi@ornek.com',
    address: 'Kadıköy, İstanbul',
    serviceAreas: ['İstanbul'],
    offerings: [{ name: 'Çatı yalıtımı', price: '12500 TL' }],
    foundingYear: 2010,
    ...patch,
  });
  return getBrandProfile(TENANT);
}

// ─────────────────────────── profil ───────────────────────────

test('profil oluşturulur ve tenant"a kapsamlıdır', async () => {
  await profilKur();
  const a = await getBrandProfile(TENANT);
  assert.equal(a.phone, '+90 212 000 00 00');
  assert.equal(await getBrandProfile(OTHER), null, 'profil tenant sınırını aşmamalı');
});

test('kısmi güncelleme DOLDURULMAMIŞ alanları silmez', async () => {
  await profilKur();
  await upsertBrandProfile(TENANT, { address: 'Beşiktaş, İstanbul' });
  const profile = await getBrandProfile(TENANT);
  assert.equal(profile.address, 'Beşiktaş, İstanbul');
  assert.equal(profile.phone, '+90 212 000 00 00', 'gönderilmeyen alan korunmalı');
  assert.equal(profile.email, 'bilgi@ornek.com');
});

test('açıkça null gönderilen alan TEMİZLENİR', async () => {
  await profilKur();
  await upsertBrandProfile(TENANT, { phone: null });
  assert.equal((await getBrandProfile(TENANT)).phone, null);
});

test('geçersiz kuruluş yılı 400', async () => {
  await assert.rejects(
    () => upsertBrandProfile(TENANT, { foundingYear: 1500 }),
    (err) => { assert.equal(err.statusCode, 400); return true; }
  );
  await assert.rejects(
    () => upsertBrandProfile(TENANT, { foundingYear: new Date().getFullYear() + 5 }),
    (err) => { assert.equal(err.statusCode, 400); return true; }
  );
});

test('kilitlenemeyen alan adı REDDEDİLİR (sessizce yutulmaz)', async () => {
  await profilKur();
  await assert.rejects(
    () => setLockedFields(TENANT, ['phone', 'sacma_alan']),
    (err) => { assert.equal(err.statusCode, 400); assert.match(err.message, /sacma_alan/); return true; }
  );
  // Hiçbiri yazılmamalı: kullanıcı "kilitledim" sanmamalı.
  assert.deepEqual((await getBrandProfile(TENANT)).lockedFields, []);
});

test('kilit listesi yazılır ve tekilleşir', async () => {
  await profilKur();
  const profile = await setLockedFields(TENANT, ['phone', 'email', 'phone']);
  assert.deepEqual([...profile.lockedFields].sort(), ['email', 'phone']);
});

test('profil doluluk oranı eksikleri sayar', async () => {
  await profilKur({ address: null });
  const rapor = profileCompleteness(await getBrandProfile(TENANT));
  assert.ok(rapor.missing.includes('address'));
  assert.ok(rapor.percent < 100);
});

// ─────────────────── otomatik düzeltme (sınırlı) ───────────────────

test('deterministik düzeltme: EŞLEŞEN telefon yer tutucuya çevrilir', () => {
  const profile = { phone: '+90 212 000 00 00', lockedFields: ['phone'] };
  const sonuc = applyDeterministicFixes({
    profile,
    seo: { metaDescription: 'Bizi 0212 000 00 00 numarasından arayın.' },
    issues: [{ code: 'BRAND_LOCKED_FIELD_LITERAL', severity: 'error' }],
  });
  assert.equal(sonuc.changed, true);
  assert.match(sonuc.seo.metaDescription, /\[TELEFON\]/);
});

test('deterministik düzeltme: EŞLEŞMEYEN telefona DOKUNMAZ (ihlal gizlenmez)', () => {
  // Yanlış numarayı yer tutucuya çevirmek, yanlış bilgiyi doğruya dönüştürüp
  // ihlali GİZLEMEK olurdu. Bulgu insana düşmeli.
  const profile = { phone: '+90 212 000 00 00', lockedFields: ['phone'] };
  const sonuc = applyDeterministicFixes({
    profile,
    seo: { metaDescription: 'Bizi 0216 999 99 99 numarasından arayın.' },
    issues: [{ code: 'BRAND_LOCKED_FIELD_LITERAL', severity: 'error' }],
  });
  assert.equal(sonuc.changed, false);
  assert.match(sonuc.seo.metaDescription, /0216 999 99 99/);
});

test('AI düzeltme turu SINIRLI', () => {
  const validation = { passed: false, issues: [{ code: 'BRAND_SERVICE_UNKNOWN', severity: 'error' }] };
  assert.equal(canRequestAiFix({ autoFixRounds: 0 }, validation).allowed, true);
  assert.equal(canRequestAiFix({ autoFixRounds: MAX_AI_FIX_ROUNDS }, validation).allowed, false);
  assert.match(canRequestAiFix({ autoFixRounds: MAX_AI_FIX_ROUNDS }, validation).reason, /sınır/i);
});

test('profilde OLMAYAN bilgi için AI turu HARCANMAZ', () => {
  // Kaç tur dönersek dönelim model o bilgiyi bilmiyor; doğru davranış
  // kullanıcıdan bilgi istemek.
  const validation = {
    passed: false,
    issues: [{ code: 'BRAND_PHONE_UNSUPPORTED', severity: 'error' }],
  };
  const karar = canRequestAiFix({ autoFixRounds: 0 }, validation);
  assert.equal(karar.allowed, false);
  assert.equal(karar.needsProfileInput, true);
});

test('doğrulama geçtiyse düzeltme turu istenmez', () => {
  assert.equal(canRequestAiFix({ autoFixRounds: 0 }, { passed: true, issues: [] }).allowed, false);
});

// ─────────────────── uçtan uca: doğrulama kapısı ───────────────────

test('UÇTAN UCA: uydurma fiyat içeren AI taslağı ONAYLANAMAZ ve DAĞITILAMAZ', async () => {
  await profilKur();
  const { document } = await upsertDocument({ tenantId: TENANT, canonicalUrl: 'https://a.example/catı' });

  const revision = await createRevision({
    tenantId: TENANT,
    documentId: document.id,
    origin: 'GENERATED_DRAFT',
    claims: { services: ['Çatı yalıtımı'] },
    seo: { title: 'Çatı yalıtımı', metaDescription: 'Yalnızca 3.999 TL!' },
  });

  const { revision: dogrulanmis, validation } = await validateRevision({ tenantId: TENANT, revisionId: revision.id });
  assert.equal(validation.passed, false);
  assert.equal(dogrulanmis.validationState, 'FAILED');
  assert.ok(validation.issues.some((i) => i.code === 'BRAND_PRICE_MISMATCH'));

  await submitForReview({ tenantId: TENANT, revisionId: revision.id });
  await assert.rejects(
    () => approveRevision({ tenantId: TENANT, revisionId: revision.id }),
    (err) => { assert.equal(err.statusCode, 409); return true; }
  );

  // Dağıtım hedefi olsa bile kayıt açılamaz.
  const target = await prisma.deploymentTarget.create({
    data: { tenantId: TENANT, connectorType: 'MANUAL', label: 'Dışa aktarma', capabilities: {} },
  });
  await assert.rejects(
    () => createDeployment({ tenantId: TENANT, revisionId: revision.id, targetId: target.id }),
    (err) => { assert.equal(err.statusCode, 409); return true; }
  );
  assert.equal(await prisma.contentDeployment.count({}), 0);
});

test('UÇTAN UCA: temiz AI taslağı doğrulanır, onaylanır, dağıtıma hazır olur', async () => {
  await profilKur();
  await setLockedFields(TENANT, ['phone']);
  const { document } = await upsertDocument({ tenantId: TENANT, canonicalUrl: 'https://a.example/catı' });

  const revision = await createRevision({
    tenantId: TENANT,
    documentId: document.id,
    origin: 'GENERATED_DRAFT',
    claims: { services: ['Çatı yalıtımı'] },
    seo: {
      title: 'Çatı Yalıtımı',
      metaDescription: 'İstanbul"da çatı yalıtımı. Bize [TELEFON] üzerinden ulaşın.',
    },
    bodyHtml: '<h2>Çatı yalıtımı</h2><p>Isı kaybını azaltır.</p>',
  });

  const { revision: dogrulanmis, validation } = await validateRevision({ tenantId: TENANT, revisionId: revision.id });
  assert.equal(validation.passed, true, JSON.stringify(validation.issues));
  assert.equal(dogrulanmis.validationState, 'PASSED');

  await submitForReview({ tenantId: TENANT, revisionId: revision.id });
  const onayli = await approveRevision({ tenantId: TENANT, revisionId: revision.id });
  assert.equal(onayli.state, 'APPROVED');

  const target = await prisma.deploymentTarget.create({
    data: { tenantId: TENANT, connectorType: 'MANUAL', label: 'Dışa aktarma', capabilities: {} },
  });
  const deployment = await createDeployment({ tenantId: TENANT, revisionId: revision.id, targetId: target.id });
  assert.equal(deployment.state, 'PENDING');
});

test('beyan bloğu AYRI KOLONDA saklanır ve doğrulayıcıya ulaşır', async () => {
  await profilKur();
  const { document } = await upsertDocument({ tenantId: TENANT, canonicalUrl: 'https://a.example/x' });
  const revision = await createRevision({
    tenantId: TENANT,
    documentId: document.id,
    origin: 'GENERATED_DRAFT',
    claims: { services: ['Asansör bakımı'] },
    seo: { title: 'X' },
  });
  // Beyan `seo` içine gömülseydi normalizeSeo onu düşürür ve doğrulayıcı
  // "beyan yok" derdi; hizmet ihlali hiç görülmezdi.
  assert.deepEqual(revision.claims, { services: ['Asansör bakımı'] });

  const { validation } = await validateRevision({ tenantId: TENANT, revisionId: revision.id });
  assert.ok(validation.issues.some((i) => i.code === 'BRAND_SERVICE_UNKNOWN'));
  assert.ok(!validation.issues.some((i) => i.code === 'BRAND_CLAIMS_MISSING'));
});

test('deterministik düzeltme doğrulama turuna DAHİL: kilitli literal düzelir ve geçer', async () => {
  await profilKur();
  await setLockedFields(TENANT, ['phone']);
  const { document } = await upsertDocument({ tenantId: TENANT, canonicalUrl: 'https://a.example/y' });

  const revision = await createRevision({
    tenantId: TENANT,
    documentId: document.id,
    origin: 'GENERATED_DRAFT',
    claims: { services: [] },
    // Kilitli alan: model DOĞRU numarayı yazmış ama yer tutucu kullanmamış.
    seo: { metaDescription: 'Bizi +90 212 000 00 00 numarasından arayın.' },
  });

  const { validation, fixesApplied } = await validateRevision({ tenantId: TENANT, revisionId: revision.id });
  assert.ok(fixesApplied.length > 0, 'deterministik düzeltme uygulanmalıydı');
  assert.equal(validation.passed, true, JSON.stringify(validation.issues));
});

test('site olguları CANLI yapılandırmadan toplanır ve adres DOKÜMANDAN gelir', async () => {
  const { document } = await upsertDocument({ tenantId: TENANT, canonicalUrl: 'https://a.example/iletisim' });
  await prisma.seoConfiguration.create({
    data: {
      tenantId: TENANT,
      documentId: document.id,
      title: 'İletişim',
      metaDescription: 'Telefon: 0216 555 55 55',
    },
  });

  const facts = await collectSiteFacts(TENANT);
  assert.equal(facts.length, 1);
  assert.equal(facts[0].canonicalUrl, 'https://a.example/iletisim', 'adres dokümandan okunmalı');
  assert.ok(facts[0].phones.length);

  // Kendi dokümanı hariç tutulur.
  assert.deepEqual(await collectSiteFacts(TENANT, { excludeDocumentId: document.id }), []);
  // Başka tenant görmez.
  assert.deepEqual(await collectSiteFacts(OTHER), []);
});

test('profil doğrulamadan SONRA değişirse damga BAYAT sayılır', async () => {
  await profilKur();
  const { document } = await upsertDocument({ tenantId: TENANT, canonicalUrl: 'https://a.example/z' });
  const revision = await createRevision({
    tenantId: TENANT,
    documentId: document.id,
    seo: { metaDescription: 'Bizi +90 212 000 00 00 numarasından arayın.' },
  });

  const ilk = await validateRevision({ tenantId: TENANT, revisionId: revision.id });
  assert.equal(ilk.validation.passed, true);

  // Telefon değişti: eski PASSED damgası artık yanlış içeriği onaylıyor olurdu.
  await upsertBrandProfile(TENANT, { phone: '+90 216 111 11 11' });
  const ikinci = await validateRevision({ tenantId: TENANT, revisionId: revision.id });
  assert.equal(ikinci.validation.passed, false);
  assert.equal(ikinci.revision.validationState, 'FAILED');
});

/* ═══════════ 08-17: DOGRULANAN ILE SAKLANAN AYNI SEY OLMALI ═══════════
   Karsit inceleme turunda olculdu: `applyDeterministicFixes` bellekte
   duzeltilmis bir govde uretiyor, dogrulama O DUZELTILMIS HAL uzerinde kosup
   PASSED yaziyor, ama duzeltilmis deger HICBIR YERE yazilmiyordu. Yani kapi A
   nesnesini onayliyor, sistem B nesnesini yayinliyordu: uydurma telefon,
   uydurma fiyat ya da `<script>` govdede DURUYOR, panelde "Dogrulama gecildi"
   yaziyor, manifest'e giriyor ve musterinin sitesine basiliyordu.
   Urunun kapali dunya sozu tam olarak burada cokuyordu. */

test('DOGRULANAN icerik ile SAKLANAN icerik ayni olmali (otomatik duzeltme kaydediliyor)', async () => {
  await profilKur();
  await setLockedFields(TENANT, ['phone']);
  const { document } = await upsertDocument({ tenantId: TENANT, canonicalUrl: 'https://a.example/kayit' });

  const revision = await createRevision({
    tenantId: TENANT,
    documentId: document.id,
    origin: 'GENERATED_DRAFT',
    claims: { services: [] },
    seo: { metaDescription: 'Bizi +90 212 000 00 00 numarasindan arayin.' },
  });
  assert.match(revision.seo.metaDescription, /\+90 212/, 'kurulum: ham deger yazilmis olmali');

  const { validation, fixesApplied, revision: sonrasi } = await validateRevision({
    tenantId: TENANT,
    revisionId: revision.id,
  });
  assert.ok(fixesApplied.length > 0, 'kurulum: deterministik duzeltme uygulanmaliydi');
  assert.equal(validation.passed, true, JSON.stringify(validation.issues));

  // ⚠️ ASIL IDDIA: dogrulamanin gordugu hal veritabanina da yazilmis olmali.
  assert.ok(
    !/\+90 212 000 00 00/.test(JSON.stringify(sonrasi.seo)),
    'duz telefon HALA kayitli: dogrulanan icerik ile saklanan icerik ayrismis',
  );
  assert.match(
    JSON.stringify(sonrasi.seo),
    /\[TELEFON\]/,
    'duzeltilmis yer tutucu kaydedilmemis',
  );

  // Veritabanindan taze okuma da ayni seyi soylemeli (donen nesne degil, KAYIT).
  const taze = await prisma.contentRevision.findFirst({ where: { id: revision.id, tenantId: TENANT } });
  assert.ok(
    !/\+90 212 000 00 00/.test(JSON.stringify(taze.seo)),
    'kayittaki seo hala ham: teslim edilen icerik dogrulanmamis olur',
  );
});

test('otomatik duzeltme GOVDEYI de kaydediyor (guvensiz isaretleme kalmiyor)', async () => {
  await profilKur();
  const { document } = await upsertDocument({ tenantId: TENANT, canonicalUrl: 'https://a.example/govde' });

  const revision = await createRevision({
    tenantId: TENANT,
    documentId: document.id,
    origin: 'GENERATED_DRAFT',
    claims: { services: [] },
    seo: { title: 'Deneme' },
    bodyHtml: '<p>Merhaba</p><script>alert(1)</script>',
  });
  assert.match(revision.bodyHtml, /<script>/, 'kurulum: ham govde yazilmis olmali');

  const { revision: sonrasi } = await validateRevision({ tenantId: TENANT, revisionId: revision.id });

  const taze = await prisma.contentRevision.findFirst({ where: { id: revision.id, tenantId: TENANT } });
  assert.ok(!/<script>/.test(sonrasi.bodyHtml || ''), 'donen govdede script kalmis');
  assert.ok(!/<script>/.test(taze.bodyHtml || ''), 'KAYITTAKI govdede script kalmis: teslim edilecek olan bu');
});

test('h1 icindeki GORUNUR metin dogrulayiciya ulasiyor', async () => {
  /* ⚠️ `h1` guvenlik listesindeydi ve ICERIGIYLE siliniyordu; dogrulayici metni
     temizlenmis HTML uzerinden okudugu icin sayfanin EN GORUNUR satirini hic
     gormuyordu. Uydurma fiyat ve garanti iddiasi oradayken dogrulama YESIL
     geciyordu. Artik h1 h2'ye INIYOR, metin korunuyor. */
  await profilKur();
  const { document } = await upsertDocument({ tenantId: TENANT, canonicalUrl: 'https://a.example/h1' });

  const revision = await createRevision({
    tenantId: TENANT,
    documentId: document.id,
    origin: 'GENERATED_DRAFT',
    claims: { services: [] },
    seo: { title: 'Deneme' },
    bodyHtml: '<h1>Kesin sonuc garantisi veriyoruz</h1><p>Detay.</p>',
  });

  const { validation } = await validateRevision({ tenantId: TENANT, revisionId: revision.id });
  assert.ok(
    validation.issues.some((i) => i.code === 'BRAND_GUARANTEE_UNSUPPORTED'),
    'h1 icindeki garanti iddiasi gorulmedi; dogrulayici en gorunur satira kor:\n' +
      JSON.stringify(validation.issues, null, 2),
  );
});

test('zararsiz oznitelik dusmesi GUVENLIK bulgusu sayilmiyor', () => {
  /* ⚠️ `hadUnsafeContent` her oznitelik dusmesini guvenlik sayiyordu:
     `<p class="lead">` bile bloklayici HTML_UNSAFE_CONTENT uretiyordu. Bu,
     elle yapistirilan hemen her govdeyi "otomatik duzelt" yoluna sokuyordu. */
  const zararsiz = sanitizeHtml('<p class="lead" id="giris">Merhaba</p>');
  assert.equal(hadUnsafeContent(zararsiz.removed), false, 'class/id guvenlik bulgusu sayiliyor');

  const gercek = sanitizeHtml('<p>Merhaba</p><script>alert(1)</script>');
  assert.equal(hadUnsafeContent(gercek.removed), true, 'script guvenlik bulgusu sayilmiyor');

  const olay = sanitizeHtml('<img src="https://a.example/a.png" onerror="alert(1)">');
  assert.equal(hadUnsafeContent(olay.removed), true, 'onerror guvenlik bulgusu sayilmiyor');
});
