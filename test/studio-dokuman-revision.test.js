/**
 * Kapı 1 — doküman + revision kalıcılığı: tenant izolasyonu, idempotency,
 * onay kapıları, geçersiz geçişin reddi.
 *
 * ⚠️⚠️ EN KRİTİK İKİ TEST:
 *    1) "doğrulaması FAILED revision ONAYLANAMAZ" — marka doğrulamasının bir
 *       uyarı değil GERÇEK KAPI olduğunu kilitler.
 *    2) "başka tenant'ın dokümanı 404" — merkezî modelde id tek başına tekil
 *       olduğu için `findUnique({ where:{ id } })` yazan biri çapraz tenant
 *       okuma açardı. Bu testler o kodda DÜŞER.
 */

import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';

import prisma from '../services/db/prisma.js';
import {
  discoverDocuments,
  findDocumentByUrl,
  getDocument,
  listDocuments,
  upsertDocument,
} from '../services/studio/documentService.js';
import {
  approveRevision,
  buildRevisionDiff,
  createRevision,
  getCurrentRevision,
  getRevision,
  recordValidation,
  submitForReview,
} from '../services/studio/revisionService.js';

const TENANT = 'tenant-a';
const OTHER = 'tenant-b';

beforeEach(() => {
  prisma.__reset();
  prisma.__seed('tenant', [
    { id: TENANT, name: 'A', url: 'https://a.example' },
    { id: OTHER, name: 'B', url: 'https://b.example' },
  ]);
});

async function hazirDokuman(tenantId = TENANT, url = 'https://a.example/hizmet') {
  const { document } = await upsertDocument({ tenantId, canonicalUrl: url, title: 'Hizmet' });
  return document;
}

async function onaylanabilirRevision(documentId, tenantId = TENANT) {
  const revision = await createRevision({
    tenantId,
    documentId,
    seo: { title: 'Yeni başlık', metaDescription: 'Yeni açıklama' },
  });
  await submitForReview({ tenantId, revisionId: revision.id });
  await recordValidation({ tenantId, revisionId: revision.id, passed: true });
  return revision;
}

// ─────────────────────────── doküman ───────────────────────────

test('WordPress OLMADAN doküman açılabilir (yalnız adres yeter)', async () => {
  const { document, created } = await upsertDocument({
    tenantId: TENANT,
    canonicalUrl: 'https://a.example/hakkimizda',
  });
  assert.equal(created, true);
  assert.equal(document.sourceType, 'URL');
  // Merkezî modelde CMS kimlikleri ZORUNLU DEĞİL.
  assert.equal(document.externalDocumentId, null);
  assert.equal(document.connectorType, null);
});

test('aynı sayfanın farklı yazımı İKİNCİ doküman açmaz (idempotent keşif)', async () => {
  const ilk = await upsertDocument({ tenantId: TENANT, canonicalUrl: 'https://a.example/x' });
  const ikinci = await upsertDocument({ tenantId: TENANT, canonicalUrl: 'http://www.a.example/x/' });
  assert.equal(ikinci.created, false);
  assert.equal(ikinci.document.id, ilk.document.id);
  assert.equal(await prisma.contentDocument.count({ where: { tenantId: TENANT } }), 1);
});

test('İKİ TENANT aynı adresi ayrı ayrı açabilir (izolasyon)', async () => {
  await upsertDocument({ tenantId: TENANT, canonicalUrl: 'https://ortak.example/x' });
  const b = await upsertDocument({ tenantId: OTHER, canonicalUrl: 'https://ortak.example/x' });
  assert.equal(b.created, true, 'bileşik tekillik tenant"a kapsamlı olmalı');
  assert.equal(await prisma.contentDocument.count({}), 2);
});

test('yeniden keşif elle girilmiş başlığı SİLMEZ', async () => {
  const { document } = await upsertDocument({ tenantId: TENANT, canonicalUrl: 'https://a.example/x', title: 'Elle Girilen' });
  const tekrar = await upsertDocument({ tenantId: TENANT, canonicalUrl: 'https://a.example/x', title: null });
  assert.equal(tekrar.document.title, 'Elle Girilen');
  assert.equal(tekrar.document.id, document.id);
});

test('geçersiz adres 400 ile reddedilir, sessiz boş anahtar yazılmaz', async () => {
  await assert.rejects(
    () => upsertDocument({ tenantId: TENANT, canonicalUrl: 'javascript:alert(1)' }),
    (err) => { assert.equal(err.statusCode, 400); return true; }
  );
  assert.equal(await prisma.contentDocument.count({}), 0);
});

test('başka tenant"ın dokümanı 404 (id tahmini işe yaramaz)', async () => {
  const document = await hazirDokuman(TENANT);
  await assert.rejects(
    () => getDocument(OTHER, document.id),
    (err) => { assert.equal(err.statusCode, 404); return true; }
  );
});

test('toplu keşif: bozuk adres tüm turu düşürmez', async () => {
  const sonuc = await discoverDocuments(TENANT, [
    { canonicalUrl: 'https://a.example/1' },
    { canonicalUrl: 'bozuk girdi' },
    { canonicalUrl: 'https://a.example/2' },
  ]);
  assert.equal(sonuc.created, 2);
  assert.equal(sonuc.skipped, 1);
  assert.equal(sonuc.errors.length, 1);
});

test('listDocuments ve findDocumentByUrl tenant sınırını aşmaz', async () => {
  await hazirDokuman(TENANT, 'https://a.example/x');
  assert.equal((await listDocuments(OTHER)).length, 0);
  assert.equal(await findDocumentByUrl(OTHER, 'https://a.example/x'), null);
  assert.ok(await findDocumentByUrl(TENANT, 'https://a.example/x/'));
});

// ─────────────────────────── revision ───────────────────────────

test('yeni revision her zaman DRAFT + PENDING doğrulama ile açılır', async () => {
  const document = await hazirDokuman();
  const revision = await createRevision({ tenantId: TENANT, documentId: document.id, seo: { title: 'T' } });
  assert.equal(revision.state, 'DRAFT');
  assert.equal(revision.validationState, 'PENDING');
  assert.equal(revision.revisionNumber, 1);
  assert.match(revision.contentHash, /^[0-9a-f]{64}$/);
});

test('AI taslağı da DRAFT olur — origin yalnız rozeti değiştirir', async () => {
  const document = await hazirDokuman();
  const revision = await createRevision({
    tenantId: TENANT, documentId: document.id, seo: { title: 'T' }, origin: 'GENERATED_DRAFT',
  });
  assert.equal(revision.state, 'DRAFT', 'AI çıktısı ayrıcalıklı bir durumda doğmamalı');
  assert.equal(revision.origin, 'GENERATED_DRAFT');
});

test('revisionNumber doküman içinde artar', async () => {
  const document = await hazirDokuman();
  const bir = await createRevision({ tenantId: TENANT, documentId: document.id, seo: { title: '1' } });
  const iki = await createRevision({ tenantId: TENANT, documentId: document.id, seo: { title: '2' } });
  assert.equal(bir.revisionNumber, 1);
  assert.equal(iki.revisionNumber, 2);
});

test('DOĞRULAMASI FAILED revision ONAYLANAMAZ', async () => {
  const document = await hazirDokuman();
  const revision = await createRevision({ tenantId: TENANT, documentId: document.id, seo: { title: 'T' } });
  await submitForReview({ tenantId: TENANT, revisionId: revision.id });
  await recordValidation({
    tenantId: TENANT, revisionId: revision.id, passed: false,
    report: { issues: [{ code: 'BRAND_CLAIM_UNSUPPORTED', message: 'garanti iddiası' }] },
  });

  await assert.rejects(
    () => approveRevision({ tenantId: TENANT, revisionId: revision.id }),
    (err) => { assert.equal(err.statusCode, 409); assert.match(err.message, /başarısız/i); return true; }
  );
  assert.equal((await getRevision(TENANT, revision.id)).state, 'REVIEW_REQUIRED');
});

test('DOĞRULANMAMIŞ (PENDING) revision de ONAYLANAMAZ', async () => {
  const document = await hazirDokuman();
  const revision = await createRevision({ tenantId: TENANT, documentId: document.id, seo: { title: 'T' } });
  await submitForReview({ tenantId: TENANT, revisionId: revision.id });
  await assert.rejects(
    () => approveRevision({ tenantId: TENANT, revisionId: revision.id }),
    (err) => { assert.equal(err.statusCode, 409); return true; }
  );
});

test('İNCELEME ADIMI ATLANAMAZ: DRAFT doğrudan onaylanamaz', async () => {
  const document = await hazirDokuman();
  const revision = await createRevision({ tenantId: TENANT, documentId: document.id, seo: { title: 'T' } });
  await recordValidation({ tenantId: TENANT, revisionId: revision.id, passed: true });
  await assert.rejects(
    () => approveRevision({ tenantId: TENANT, revisionId: revision.id }),
    (err) => { assert.equal(err.statusCode, 409); return true; }
  );
});

test('onay İDEMPOTENT: ikinci çağrı yeni damga üretmez', async () => {
  const document = await hazirDokuman();
  const revision = await onaylanabilirRevision(document.id);
  const ilk = await approveRevision({ tenantId: TENANT, revisionId: revision.id, approvedById: 'u1' });
  const ikinci = await approveRevision({ tenantId: TENANT, revisionId: revision.id, approvedById: 'u2' });
  assert.equal(ikinci.state, 'APPROVED');
  assert.equal(ikinci.approvedById, 'u1', 'ikinci çağrı onaylayanı DEĞİŞTİRMEMELİ');
  assert.equal(new Date(ikinci.approvedAt).getTime(), new Date(ilk.approvedAt).getTime());
});

test('yeni onay eskisini SUPERSEDED yapar ve doküman işaretçisi taşınır', async () => {
  const document = await hazirDokuman();
  const eski = await onaylanabilirRevision(document.id);
  await approveRevision({ tenantId: TENANT, revisionId: eski.id });

  const yeni = await onaylanabilirRevision(document.id);
  await approveRevision({ tenantId: TENANT, revisionId: yeni.id });

  assert.equal((await getRevision(TENANT, eski.id)).state, 'SUPERSEDED');
  assert.equal((await getRevision(TENANT, yeni.id)).state, 'APPROVED');
  assert.equal((await getDocument(TENANT, document.id)).currentRevisionId, yeni.id);
  assert.equal((await getCurrentRevision(TENANT, document.id)).id, yeni.id);
});

test('doğrulama yeniden koşabilir: PASSED → (profil değişti) → FAILED', async () => {
  const document = await hazirDokuman();
  const revision = await createRevision({ tenantId: TENANT, documentId: document.id, seo: { title: 'T' } });
  await recordValidation({ tenantId: TENANT, revisionId: revision.id, passed: true });
  const sonra = await recordValidation({ tenantId: TENANT, revisionId: revision.id, passed: false });
  assert.equal(sonra.validationState, 'FAILED');
  assert.equal(sonra.validationAttempts, 2, 'deneme sayacı otomatik düzeltme sınırını besliyor');
});

test('SUPERSEDED revision yeniden doğrulanamaz', async () => {
  const document = await hazirDokuman();
  const eski = await onaylanabilirRevision(document.id);
  await approveRevision({ tenantId: TENANT, revisionId: eski.id });
  const yeni = await onaylanabilirRevision(document.id);
  await approveRevision({ tenantId: TENANT, revisionId: yeni.id });

  await assert.rejects(
    () => recordValidation({ tenantId: TENANT, revisionId: eski.id, passed: true }),
    (err) => { assert.equal(err.statusCode, 409); return true; }
  );
});

test('revision tenant sınırını aşmaz', async () => {
  const document = await hazirDokuman();
  const revision = await createRevision({ tenantId: TENANT, documentId: document.id, seo: { title: 'T' } });
  await assert.rejects(
    () => getRevision(OTHER, revision.id),
    (err) => { assert.equal(err.statusCode, 404); return true; }
  );
  await assert.rejects(
    () => approveRevision({ tenantId: OTHER, revisionId: revision.id }),
    (err) => { assert.equal(err.statusCode, 404); return true; }
  );
});

test('başka tenant"ın dokümanına revision açılamaz', async () => {
  const document = await hazirDokuman(TENANT);
  await assert.rejects(
    () => createRevision({ tenantId: OTHER, documentId: document.id, seo: { title: 'T' } }),
    (err) => { assert.equal(err.statusCode, 404); return true; }
  );
});

test('şekil ihlali olan SEO 400 ile reddedilir, revision yazılmaz', async () => {
  const document = await hazirDokuman();
  await assert.rejects(
    () => createRevision({ tenantId: TENANT, documentId: document.id, seo: { canonicalUrl: 'javascript:x' } }),
    (err) => { assert.equal(err.statusCode, 400); return true; }
  );
  assert.equal(await prisma.contentRevision.count({}), 0);
});

test('diff: canlı yapılandırma yoksa önceki revision"a düşer', async () => {
  const document = await hazirDokuman();
  await createRevision({ tenantId: TENANT, documentId: document.id, seo: { title: 'Eski' } });
  const yeni = await createRevision({ tenantId: TENANT, documentId: document.id, seo: { title: 'Yeni' } });

  const diff = await buildRevisionDiff(TENANT, yeni.id);
  assert.equal(diff.baseline, 'previous_revision');
  assert.deepEqual(diff.changes.find((c) => c.field === 'title'), { field: 'title', before: 'Eski', after: 'Yeni' });
});

test('diff: CANLI yapılandırma varsa "önce" odur (kullanıcı gerçek farkı görür)', async () => {
  const document = await hazirDokuman();
  await prisma.seoConfiguration.create({
    data: { tenantId: TENANT, documentId: document.id, title: 'Canlı Başlık' },
  });
  const yeni = await createRevision({ tenantId: TENANT, documentId: document.id, seo: { title: 'Önerilen' } });

  const diff = await buildRevisionDiff(TENANT, yeni.id);
  assert.equal(diff.baseline, 'live');
  assert.deepEqual(diff.changes.find((c) => c.field === 'title'), {
    field: 'title', before: 'Canlı Başlık', after: 'Önerilen',
  });
});

test('hiç değişmemiş revision diff"i BOŞ döner (sahte fark yok)', async () => {
  const document = await hazirDokuman();
  await prisma.seoConfiguration.create({
    data: { tenantId: TENANT, documentId: document.id, title: 'Aynı', robotsIndex: true, robotsFollow: true },
  });
  const revision = await createRevision({ tenantId: TENANT, documentId: document.id, seo: { title: 'Aynı' } });
  const diff = await buildRevisionDiff(TENANT, revision.id);
  assert.deepEqual(diff.changes, []);
});

test('YABANCI ALAN ADI kesifte reddedilir, tur devam eder', async () => {
  /* ⚠️ `belongsToOrigin` yazilmis ve "tenant sinirinda kullanilir" diyordu ama
     hicbir yerden cagrilmiyordu. Kapi olmayinca herhangi bir hesap rakip bir
     siteyi dokuman diye ekleyip analiz ettirebiliyordu: sunucumuz ucuncu tarafin
     sayfasini cekiyor, gerekirse headless tarayiciya veriyordu.
     ⚠️ Kapi ILKELDE degil TOPLU KESIFTE: ilkel, katmanli savunma testlerinin
        kasten sinir disi kayit uretmesine izin vermeli. */
  const sonuc = await discoverDocuments(TENANT, [
    { canonicalUrl: 'https://a.example/kendi-sayfam' },
    { canonicalUrl: 'https://rakip-site.example/fiyatlar' },
  ]);
  assert.equal(sonuc.created, 1, 'kendi adresi eklenmeliydi');
  assert.equal(sonuc.skipped, 1, 'yabanci adres atlanmaliydi');
  assert.match(sonuc.errors[0].message, /sitenize ait değil/);

  // Tek yabanci adres TUM turu dusurmemeli.
  const kayitlar = await prisma.contentDocument.findMany({ where: { tenantId: TENANT } });
  assert.equal(kayitlar.length, 1);
});

/* ═══════ 2026-08-22: yarış 500 değil 409 ═══════ */

test('⚠️⚠️ revision numarası yarışı 409 veriyor, ham Prisma hatası DEĞİL', async () => {
  /* Döngü üç deneme yapıyor; üçüncü P2002'de eski kod `throw err` ile HAM
     Prisma hatasını fırlatıyordu. `errorHandler` onda `statusCode` bulamadığı
     için HTTP 500 + jenerik "sunucu hatası" metni basıyor ve dosyanın kendi
     409 satırı ULAŞILAMAZ ölü kod oluyordu. Ölçüldü: aynı dokümana 6 eşzamanlı
     `createRevision`, üçü 500 alıyor.
     Sessiz veri kaybı YOK (bileşik tekillik tutuyor) ama kullanıcıya "tekrar
     deneyin" yerine 500 gidiyor ve operatör logunda uygulama hatası gibi
     görünüyordu.
     ⚠️ Yarış sahte istemcide `create`i P2002 ile üç kez reddederek taklit
        ediliyor; gerçek yarışı hermetik süitte kurmak mümkün değil. */
  const dokuman = await upsertDocument({ tenantId: TENANT, canonicalUrl: 'https://a.example/yaris' });
  const gercek = prisma.contentRevision.create.bind(prisma.contentRevision);
  let cagri = 0;
  prisma.contentRevision.create = async (arg) => {
    cagri += 1;
    const e = new Error('Unique constraint failed');
    e.code = 'P2002';
    e.meta = { target: ['documentId', 'revisionNumber'] };
    throw e;
  };
  try {
    await assert.rejects(
      () => createRevision({ tenantId: TENANT, documentId: dokuman.document.id, seo: { title: 'x' } }),
      (err) => {
        assert.equal(err.statusCode, 409,
          `yarış ${err.statusCode} döndürdü; ham Prisma hatası errorHandler'da 500 olur`);
        assert.equal(err.details?.code, 'REVISION_NUMBER_RACE');
        return true;
      },
    );
    assert.equal(cagri, 3, 'üç deneme yapılmadı');
  } finally {
    prisma.contentRevision.create = gercek;
  }
});

test('⚠️ BAŞKA bir P2002 yeniden DENENMİYOR (sessiz yanlış tekrar yok)', async () => {
  /* Eski kod her P2002'yi yutup döngüyü sürdürüyordu; `ContentRevision`a ikinci
     bir benzersizlik eklenirse döngü boşa üç kez döner ve yine hata verirdi. */
  const dokuman = await upsertDocument({ tenantId: TENANT, canonicalUrl: 'https://a.example/baska' });
  const gercek = prisma.contentRevision.create.bind(prisma.contentRevision);
  let cagri = 0;
  prisma.contentRevision.create = async () => {
    cagri += 1;
    const e = new Error('Unique constraint failed');
    e.code = 'P2002';
    e.meta = { target: ['contentHash'] };   // BAŞKA bir kısıt
    throw e;
  };
  try {
    await assert.rejects(
      () => createRevision({ tenantId: TENANT, documentId: dokuman.document.id, seo: { title: 'x' } }),
      (err) => err.code === 'P2002',
    );
    assert.equal(cagri, 1, 'ilgisiz bir kısıt ihlali için boşuna yeniden denendi');
  } finally {
    prisma.contentRevision.create = gercek;
  }
});
