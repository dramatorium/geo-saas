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
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDeploymentManifest, manifestHashOf } from '../services/studio/deploymentService.js';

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
     ⚠️ Metin taraması yapılıyor çünkü `deliveryService` import edilirse
        controller -> service zinciri Redis bağlantısı açıyor ve süit hermetik. */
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
