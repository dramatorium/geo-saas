/**
 * YER TUTUCU TESLİM ANINDA ÇÖZÜLÜYOR MU.
 *
 * ⚠️⚠️ ÖLÇÜLEN AÇIK (2026-08-19). Zincirin üç halkası tek tek doğruydu, ucu
 *    açıktı:
 *      1. `services/brand/autoFix.js` kilitli alanın DÜZ değerini `[TELEFON]`
 *         jetonuna çeviriyor. Doğru: kilitli değer içerikte düz yazılmasın.
 *      2. `services/brand/validator.js` jetonu YALNIZ KONTROL için çözüyor
 *         (`resolvePlaceholders` orada, çıktısı kalıcılaştırılmıyor).
 *      3. `services/studio/deploymentService.js` `revision.bodyHtml`i ve
 *         `revision.seo`yu manifeste OLDUĞU GİBİ koyuyordu.
 *    Sonuç: kilitli telefonu olan bir müşterinin CANLI SAYFASINDA `[TELEFON]`
 *    yazıyordu. Ürünün sattığı şey "uydurma olgu yayına çıkmaz"; burada
 *    uydurma değil ama ANLAMSIZ bir şey çıkıyordu ve daha görünürdü.
 *
 * ⚠️ ÇÖZÜM NEDEN TESLİM ANINDA, DOĞRULAMADA DEĞİL: doğrulama anında çözersek
 *    `autoFix` bir sonraki turda değeri yine jetona çevirir ve salınım kurulur.
 *    Jeton depoda KALMALI (kilitli değer revision'da düz yazılmasın), yalnız
 *    teslim edilirken gerçek değere dönmeli.
 * ⚠️ Çözüm `manifestHashOf`tan ÖNCE koşuyor, yani makbuz gerçekten uygulanan
 *    içeriği doğruluyor. Sonra koşsaydı makbuz bir şeyi, müşterinin sayfası
 *    başka bir şeyi taşırdı.
 *
 * ⚠️⚠️ 2026-08-28: AYNI AÇIK CONNECTOR UCUNDAN GERİ AÇILMIŞTI. Manifest
 *    doğruydu, TESLİM EDİLEN PAKET değildi: `deliveryService` connector'lara HAM
 *    `revision` geçiriyor, connector'lar da müşteriye giden `seo` bloğunu ondan
 *    üretiyordu. Ölçüldü, WordPress gövdesi `title: "Kombi servisi - [TELEFON]"`.
 *    Eklenti yalnız o üst düzey bloğu yazdığı için jeton canlı sayfaya çıkıyordu.
 * ⚠️⚠️ VE BU DOSYADAKİ NÖBETÇİ ONU GÖREMİYORDU: yalnız `previewDelivery`
 *    kaynağında `buildDeploymentManifest(` çağrısını METİN olarak arıyordu,
 *    üretilen paketin içine hiç bakmıyordu. Aşağıya ÇIKTI ÜZERİNDEN koşan
 *    testler eklendi; yapısal test kaldı (bağlantıyı o kilitliyor) ama artık
 *    tek başına değil.
 */

import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import prisma from '../services/db/prisma.js';
import { encryptSecret } from '../services/crypto/secretBox.js';
import { setLockedFields, upsertBrandProfile } from '../services/brand/brandProfile.js';
import { upsertDocument } from '../services/studio/documentService.js';
import { approveRevision, createRevision, submitForReview } from '../services/studio/revisionService.js';
import { validateRevision } from '../services/studio/validationRunner.js';
import { buildDeploymentManifest, manifestHashOf } from '../services/studio/deploymentService.js';
import {
  createTarget,
  deliverRevision,
  previewDelivery,
  verifyDeploymentLive,
} from '../services/connectors/deliveryService.js';
import { signReceipt } from '../services/connectors/manifest.js';

const DOC = { id: 'd1', canonicalUrl: 'https://yer-tutucu.test/a', externalDocumentId: null };
const REV = {
  id: 'r1',
  tenantId: 't1',
  documentId: 'd1',
  revisionNumber: 3,
  contentHash: 'h1',
  seo: { title: 'Acme [TELEFON] hattı', metaDescription: 'Bize [EPOSTA] yazın.' },
  bodyHtml: '<p>Telefon: [TELEFON] · E-posta: [EPOSTA]</p>',
};
const PROFIL = {
  phone: '+90 555 111 22 33',
  email: 'destek@acme.test',
  lockedFields: ['phone', 'email'],
};

const manifest = (opts = {}) => buildDeploymentManifest({
  document: DOC, revision: REV, connectorType: 'MANUAL', ...opts,
});

test('⚠️⚠️ TESLİM MANİFESTİNDE HAM JETON KALMIYOR', () => {
  const m = manifest({ profile: PROFIL });
  for (const metin of [m.seo.title, m.seo.metaDescription, m.bodyHtml]) {
    assert.doesNotMatch(
      metin, /\[[A-Z_]+\]/,
      `müşterinin canlı sayfasına ham jeton gidiyor: ${metin}`,
    );
  }
  assert.match(m.bodyHtml, /\+90 555 111 22 33/, 'gerçek telefon konmamış');
  assert.match(m.bodyHtml, /destek@acme\.test/, 'gerçek e-posta konmamış');
  assert.match(m.seo.title, /\+90 555 111 22 33/, 'seo alanları da çözülmeli');
});

test('profil o alanı taşımıyorsa TESLİM DURUYOR (ham jeton gönderilmiyor)', () => {
  /* Doğrulama bunu `BRAND_PLACEHOLDER_UNRESOLVED` ile bloklamalıydı; buraya
     düşmesi profilin ONAYDAN SONRA boşaltıldığı anlamına gelir. Sessizce ham
     jeton basmaktansa teslimi durdurmak doğru. */
  assert.throws(
    () => manifest({ profile: { lockedFields: ['phone', 'email'] } }),
    (err) => {
      assert.equal(err.details?.code, 'CONTENT_PLACEHOLDER_UNRESOLVED');
      assert.deepEqual([...err.details.placeholders].sort(), ['[EPOSTA]', '[TELEFON]']);
      return true;
    },
  );
});

test('profil HİÇ verilmezse de jeton kaçmıyor (savunmacı kapı)', () => {
  /* `buildDeploymentManifest` dışa açık ve ileride profil geçirmeyi unutan bir
     çağıran eklenebilir. O hâlde çözüm hiç koşmaz; ham jetonun sessizce
     geçmemesi için metinler ayrıca taranıyor. */
  assert.throws(
    () => manifest(),
    (err) => err.details?.code === 'CONTENT_PLACEHOLDER_UNRESOLVED',
  );
});

test('jetonsuz içerik profil olmadan da teslim edilebiliyor (aşırı düzeltme yok)', () => {
  /* Kapının kapsamı dar tutulmalı: yer tutucu kullanmayan içerik, marka profili
     hiç kurulmamış bir tenant'ta da teslim edilebilmeli. */
  const temiz = { ...REV, seo: { title: 'Acme kurumsal' }, bodyHtml: '<p>Merhaba</p>' };
  const m = buildDeploymentManifest({
    document: DOC, revision: temiz, connectorType: 'MANUAL',
  });
  assert.equal(m.bodyHtml, '<p>Merhaba</p>');
  assert.equal(m.seo.title, 'Acme kurumsal');
});

test('hash ÇÖZÜLMÜŞ gövdeyi özetliyor (makbuz uygulananı doğruluyor)', () => {
  /* Çözüm hash'ten sonra koşsaydı makbuz jetonlu metni, müşterinin sayfası
     çözülmüş metni taşırdı ve "bunu gerçekten sizin sisteminiz mi uyguladı"
     sorusu yanlış cevaplanırdı. */
  const cozulmus = manifestHashOf(manifest({ profile: PROFIL }));
  const jetonlu = manifestHashOf({
    ...manifest({ profile: PROFIL }),
    bodyHtml: REV.bodyHtml,
  });
  assert.notEqual(cozulmus, jetonlu, 'hash gövdeye duyarsız, makbuz hiçbir şeyi doğrulamıyor');
});

test('farklı profil farklı hash üretiyor (teslim edilen içerik gerçekten değişti)', () => {
  const a = manifestHashOf(manifest({ profile: PROFIL }));
  const b = manifestHashOf(manifest({
    profile: { ...PROFIL, phone: '+90 555 999 88 77' },
  }));
  assert.notEqual(a, b, 'profil değişimi manifeste yansımıyor');
});

/* ═══════ 2026-08-22: ÖNİZLEME de aynı kapıdan geçiyor ═══════ */

test('⚠️⚠️ ÖNİZLEME yolu da manifest kapısından geçiyor (yapısal)', () => {
  /* ⚠️ ÖLÇÜLEN AÇIK (2026-08-22 denetimi): `previewDelivery`
     `buildDeploymentManifest`i HİÇ ÇAĞIRMIYORDU ve marka profilini hiç
     okumuyordu. Teslim yolunun 409 ile durdurduğu içerik, önizlemede
     KOPYALA-YAPIŞTIRA HAZIR paket olarak çıkıyordu:
       meta-block.html -> <title>Kombi servisi - [TELEFON]</title>
       KURULUM.txt     -> "meta-block.html içeriğini <head> bölümüne yapıştırın"
     Müşteri sitesinin başlığında `[TELEFON]` yazması, ürünün "kapalı dünya"
     sözünü doğrudan bozan görünür bir hata.
     ⚠️ İKİNCİ KUSUR AYNI ÇAĞRIDA: `manifest`/`manifestHash` connector'a hiç
        geçirilmiyordu, pakete `manifest.json` olarak `{}` yazılıyordu.
     ⚠️ BU TEST YAPISAL KALDI, AMA ARTIK TEK BAŞINA DEĞİL: aşağıdaki bölüm
        aynı yolu ÇIKTI üzerinden ölçüyor. Yapısal olan, "önizleme manifest
        kapısına bağlı" sözleşmesini kilitliyor; çıktı testi ise o kapıdan
        çıkanın gerçekten temiz olduğunu.
     ⚠️ Eski gerekçe notu ("deliveryService import edilirse Redis açılır")
        ölçümle çürütüldü: `deliveryService` yalnız prisma + studio servislerini
        çekiyor, kuyruk bağlantısı açan zincir `controllers/` tarafında. */
  const kaynak = readFileSync(
    path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'services/connectors/deliveryService.js'),
    'utf8',
  );
  const i = kaynak.indexOf('export async function previewDelivery');
  assert.ok(i > 0, 'previewDelivery bulunamadı');
  const govde = kaynak.slice(i, kaynak.indexOf('\n}', i));
  assert.match(govde, /getBrandProfile\(tenantId\)/,
    'önizleme marka profilini okumuyor: yer tutucular çözülmeden pakete giriyor');
  assert.match(govde, /buildDeploymentManifest\(/,
    'önizleme manifest kapısından geçmiyor: teslimde 409 olan içerik burada serbest');
  assert.match(govde, /manifestHash: manifestHashOf\(manifest\)/,
    'connector\'a manifest hash geçmiyor: pakete manifest.json olarak {} yazılır');
});

/* ═══════ 2026-08-28: CONNECTOR'IN GERÇEKTEN GÖNDERDİĞİ PAKET ═══════
 *
 * ⚠️⚠️ BURADAN AŞAĞISI ÇIKTI ÖLÇÜYOR, KAYNAK METNİ DEĞİL. Yukarıdaki yapısal
 *    test "manifest üretiliyor mu" diye bakıyordu ve üretilen manifest DOĞRU
 *    olduğu hâlde connector'a HAM revision geçen bir kodda YEŞİL kalıyordu.
 *    Bir nöbetçi, koruduğu şeyin çıktısına bakmıyorsa yalnız niyeti ölçer.
 */

const TENANT = 'tenant-jeton';
const SIR = 'x'.repeat(48);
const JETONLU_SEO = {
  title: 'Kombi servisi - [TELEFON]',
  metaDescription: 'Bize ulasin: [TELEFON] / [EPOSTA] uzerinden 7 gun 24 saat destek veriyoruz.',
};
const JETONLU_GOVDE = '<p>Telefon: [TELEFON] E-posta: [EPOSTA]</p>';
const GERCEK_TELEFON = '+90 555 111 22 33';
const GERCEK_EPOSTA = 'destek@acme.example';

let belgeId;

beforeEach(async () => {
  prisma.__reset();
  prisma.__seed('tenant', [{ id: TENANT, name: 'Acme', url: 'https://acme.example' }]);
  prisma.__seed('wpConnection', [{
    tenantId: TENANT,
    siteUrl: 'https://acme.example',
    username: 'admin',
    appPasswordEnc: encryptSecret('uygulama-parolasi'),
  }]);
  await upsertBrandProfile(TENANT, {
    legalName: 'Acme', phone: GERCEK_TELEFON, email: GERCEK_EPOSTA,
  });
  // ⚠️ Kilit ŞART: `autoFix` yalnız KİLİTLİ alanı jetona çevirir, yani jetonun
  //    varlık sebebi bu satır. Kilitsiz kurulumda senaryo hiç doğmaz.
  await setLockedFields(TENANT, ['phone', 'email']);

  const { document } = await upsertDocument({
    tenantId: TENANT, canonicalUrl: 'https://acme.example/kombi', externalDocumentId: '42',
  });
  belgeId = document.id;
});

/** Jetonlu ve ONAYLI bir revision üretir. */
async function jetonluOnayliRevision() {
  const revision = await createRevision({
    tenantId: TENANT, documentId: belgeId, seo: JETONLU_SEO, bodyHtml: JETONLU_GOVDE,
  });
  await validateRevision({ tenantId: TENANT, revisionId: revision.id });
  await submitForReview({ tenantId: TENANT, revisionId: revision.id });
  return approveRevision({ tenantId: TENANT, revisionId: revision.id });
}

/** Paketteki her metni tarar; ham jeton bulursa hangi dosyada olduğunu söyler. */
function jetonAra(paket) {
  const bulunan = [];
  for (const [ad, deger] of Object.entries(paket || {})) {
    const metin = typeof deger === 'string' ? deger : JSON.stringify(deger);
    if (typeof metin === 'string' && /\[[A-Z_]+\]/.test(metin)) bulunan.push(`${ad}: ${metin}`);
  }
  return bulunan;
}

test('⚠️⚠️ MANUEL PAKETTE ham jeton YOK (müşteri bunu <head>e yapıştırıyor)', async () => {
  const revision = await jetonluOnayliRevision();
  const hedef = await createTarget({ tenantId: TENANT, connectorType: 'MANUAL', label: 'Disa aktarma' });

  const { artifacts } = await deliverRevision({
    tenantId: TENANT, revisionId: revision.id, targetId: hedef.id,
  });

  assert.deepEqual(jetonAra(artifacts), [], 'teslim paketinde ham jeton var');
  assert.match(artifacts['meta-block.html'], /\+90 555 111 22 33/, 'gerçek telefon konmamış');
  assert.match(artifacts['icerik.html'], /destek@acme\.example/, 'gövde çözülmemiş');
});

test('⚠️⚠️ ÖNİZLEME PAKETİNDE de ham jeton YOK', async () => {
  /* Önizleme "kopyala-yapıştır"a hazır paket veriyor; teslimden farklı bir
     içerik göstermesi, müşterinin canlıya elle jeton basması demek. */
  const revision = await jetonluOnayliRevision();
  const hedef = await createTarget({ tenantId: TENANT, connectorType: 'MANUAL', label: 'Disa aktarma' });

  const { artifacts } = await previewDelivery({
    tenantId: TENANT, revisionId: revision.id, targetId: hedef.id,
  });
  assert.deepEqual(jetonAra(artifacts), [], 'önizleme paketinde ham jeton var');
});

test('⚠️⚠️ WORDPRESS GÖVDESİNDE ham jeton YOK (eklenti yalnız bu bloğu yazıyor)', async () => {
  /* ⚠️ Eklenti (`okami_rest_apply`) gövdedeki ÜST DÜZEY `seo` bloğunu post
     meta'ya yazıyor, `manifest.seo`ya hiç bakmıyor. Yani müşterinin canlı
     sayfasına çıkan şey tam olarak burada ölçülen nesne. */
  const revision = await jetonluOnayliRevision();
  const hedef = await createTarget({ tenantId: TENANT, connectorType: 'WORDPRESS', label: 'WP' });

  let gonderilen = null;
  const requestFn = async (method, url, { body } = {}) => {
    gonderilen = body;
    return {
      status: 200,
      data: {
        receipt: signReceipt({ manifestHash: body.manifestHash, secret: SIR, connectorVersion: '2.1.0' }),
        conflicts: [],
      },
    };
  };

  const { deployment } = await deliverRevision({
    tenantId: TENANT, revisionId: revision.id, targetId: hedef.id,
    secret: SIR, connectorOverrides: { requestFn },
  });

  assert.equal(deployment.state, 'DELIVERED', deployment.failureReason || '');
  assert.ok(gonderilen, 'connector hiç istek atmadı');
  assert.deepEqual(jetonAra(gonderilen.seo), [], 'eklentiye giden seo bloğunda ham jeton var');
  assert.equal(gonderilen.seo.title, `Kombi servisi - ${GERCEK_TELEFON}`);
  assert.match(gonderilen.seo.description, /destek@acme\.example/);
});

test('⚠️⚠️ TESLİM EDİLEN İÇERİK CANLI DOĞRULAMADAN GEÇEBİLİYOR', async () => {
  /* ⚠️ BULGUNUN İKİNCİ, DAHA SİNSİ SONUCU. `verifyDeploymentLive` beklentiyi
     MANİFESTTEN (çözülmüş) alıyor. Teslim jetonlu gitseydi sitede jeton
     görünür, beklenti ile canlı asla eşleşmez, `title`/`metaDescription`
     kritik alan olduğu için dağıtım SONSUZA KADAR DELIVERED'da kalırdı.
     Aşağıdaki sahte site, connector'ın GÖNDERDİĞİ şeyi aynen uyguluyor;
     yani bu test "gönderdiğimiz şey doğrulanabilir mi" sorusunu ölçüyor. */
  const revision = await jetonluOnayliRevision();
  const hedef = await createTarget({ tenantId: TENANT, connectorType: 'WORDPRESS', label: 'WP' });

  let uygulanan = null;
  const requestFn = async (method, url, { body } = {}) => {
    uygulanan = body.seo;
    return {
      status: 200,
      data: { receipt: signReceipt({ manifestHash: body.manifestHash, secret: SIR }), conflicts: [] },
    };
  };
  const { deployment } = await deliverRevision({
    tenantId: TENANT, revisionId: revision.id, targetId: hedef.id,
    secret: SIR, connectorOverrides: { requestFn },
  });
  assert.equal(deployment.state, 'DELIVERED');

  const sahteCanli = async () => ({
    data: `<html><head><title>${uygulanan.title}</title>`
      + `<meta name="description" content="${uygulanan.description}"></head><body></body></html>`,
  });

  const sonuc = await verifyDeploymentLive({
    tenantId: TENANT, deploymentId: deployment.id, fetchFn: sahteCanli,
  });

  assert.equal(sonuc.verification.passed, true,
    `teslim edilen içerik manifestle eşleşmiyor: ${JSON.stringify(sonuc.verification.criticalMismatches || sonuc.verification)}`);
  assert.equal(sonuc.deployment.state, 'LIVE', 'dağıtım DELIVERED\'da kilitli kalıyor');
});
