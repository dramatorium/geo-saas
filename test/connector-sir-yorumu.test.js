/**
 * CONNECTOR PAYLAŞILAN SIRRI: YORUM İLE KOD AYNI ŞEYİ Mİ SÖYLÜYOR.
 *
 * ⚠️⚠️ ÖLÇÜLEN AÇIK (2026-08-28). Üç ayrı ⚠️ yorumu "ham paylaşılan sır
 *    sunucuda TUTULMUYOR, veritabanında yalnız sha256'sı var" diyordu
 *    (`services/connectors/installations.js` başlığı, `deliveryService.js`
 *    teslim dalı, `manifest.js` `hashSecret`). Kod bunun tersini yapıyor: ham
 *    sır AES-256-GCM ile `ConnectorInstallation.secretEnc` kolonunda duruyor ve
 *    `resolveInstallationSecret` HER TESLİMDE çözüyor.
 *
 * ⚠️⚠️ BURADA KOD DOĞRU, YORUM YANLIŞTI. Doğru karar `prisma/schema.prisma`da
 *    gerekçesiyle yazılı: HMAC bir API anahtarı değil PAYLAŞILAN SIRDIR, imzayı
 *    yeniden hesaplamak gerekiyor, yalnız hash saklansaydı bir hedefe İKİNCİ
 *    teslim imkânsız olurdu. Yanlış yorumun bedeli yanlış bir tehdit modeli:
 *    "veritabanı sızsa bile sır çıkmaz" sanan biri anahtar rotasyonunu
 *    (`GSC_TOKEN_ENC_KEY`) tehdit modelinin dışında bırakır.
 *
 * ⚠️ BU YÜZDEN NÖBETÇİ İKİ YÖNLÜ. Yalnız yorumu kollasaydık, birisi "yorumu
 *    doğru yapmak için" `secretEnc`i silebilir ve ikinci teslimi kırabilirdi.
 *    Önce DAVRANIŞ kilitleniyor (sır gerçekten geri elde edilebiliyor), sonra
 *    yorumun o davranışı anlattığı.
 *
 * ⚠️⚠️ TARİHÇE KORUNUYOR AMA KALIP TEKRAR EDİLMİYOR. İlk yazımda yorumlar eski
 *    yanlış cümleyi tırnak içinde anıyor, nöbetçi de tırnaklı bölümleri eliyordu.
 *    ÖLÇÜLDÜ, ÇALIŞMADI: bu depoda yorumlarda kesme işareti yerine `"` yazılıyor
 *    (`connector"ın`), dolayısıyla tırnak çiftleri hizalanmıyor ve eleme yanlış
 *    yerden kesiyordu. Artık yasak kalıp dosyanın HER yerinde aranıyor; üç
 *    yorum da olayı kalıbı tekrar etmeden anlatıyor. Yasak bir cümleyi anmanın
 *    tek güvenli yolu, onu yazmamaktır.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import prisma from '../services/db/prisma.js';
import {
  createInstallation,
  resolveInstallationSecret,
  publicInstallation,
} from '../services/connectors/installations.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const SIR_YORUMU_OLAN_DOSYALAR = [
  'services/connectors/installations.js',
  'services/connectors/manifest.js',
  'services/connectors/deliveryService.js',
];

test('⚠️⚠️ HAM SIR GERÇEKTEN GERİ ELDE EDİLEBİLİYOR (ikinci teslim mümkün)', async () => {
  prisma.__reset();
  prisma.__seed('tenant', [{ id: 't-sir', name: 'A', url: 'https://a.example' }]);

  const { installation, secret } = await createInstallation({
    tenantId: 't-sir', connectorType: 'WORDPRESS',
  });

  assert.ok(installation.secretEnc, 'şifreli sır saklanmıyor: ikinci teslim imkânsız olur');
  assert.notEqual(installation.secretEnc, secret, 'sır DÜZ saklanmış');
  assert.equal(await resolveInstallationSecret('t-sir', installation.id), secret,
    'sır çözülemiyor: HMAC yeniden hesaplanamaz, makbuz doğrulanamaz');
});

test('⚠️ SIR PANELE ÇIKMIYOR (saklanıyor olması gösteriliyor demek değil)', async () => {
  prisma.__reset();
  prisma.__seed('tenant', [{ id: 't-sir', name: 'A', url: 'https://a.example' }]);
  const { installation, secret } = await createInstallation({
    tenantId: 't-sir', connectorType: 'EDGE',
  });

  // ⚠️ Önce saklamanın gerçekten olduğunu doğrula: `secretEnc` boş olsaydı
  //    aşağıdaki `includes('')` her zaman true döner ve test yanlış sebeple kırılırdı.
  assert.ok(installation.secretEnc && installation.secretHash, 'kurulum sırrı hiç yazmamış');

  const gorunum = publicInstallation(installation);
  const duz = JSON.stringify(gorunum);
  assert.ok(!duz.includes(secret), 'ham sır panele sızıyor');
  assert.ok(!duz.includes(installation.secretEnc), 'şifreli paket panele sızıyor');
  assert.ok(!duz.includes(installation.secretHash), 'hash panele sızıyor');
  assert.equal(gorunum.secretHint, secret.slice(-4), 'ipucu (son 4 hane) kaybolmuş');
});

test('⚠️⚠️ YORUMLAR "sır saklanmıyor" DEMİYOR (kodun tersini anlatmıyor)', () => {
  const yanlisIddialar = [
    /ham sır[^.\n]{0,60}(tutulmaz|tutulmuyor|saklanmıyor|asla yazılmaz)/i,
    /sır sunucuda tutulmuyor/i,
    /yalnız (sha256|hash)['"’]?[sı]{0,2}[ıi]? (var|duruyor|saklanıyor)/i,
  ];

  for (const gorece of SIR_YORUMU_OLAN_DOSYALAR) {
    const metin = readFileSync(path.join(ROOT, gorece), 'utf8');
    for (const iddia of yanlisIddialar) {
      assert.doesNotMatch(metin, iddia,
        `${gorece}: yorum kodun tersini söylüyor (${iddia}); ham sır secretEnc içinde SAKLANIYOR`);
    }
  }
});

test('⚠️ ÜÇ DOSYA DA `secretEnc` GERÇEĞİNİ ANLATIYOR (sessiz kalmak da yanlış)', () => {
  /* Yanlış cümleyi silip yerine hiçbir şey yazmamak, aynı yanlış tehdit
     modelinin bir sonraki okuyucuda yeniden doğması demekti. */
  for (const gorece of SIR_YORUMU_OLAN_DOSYALAR) {
    const metin = readFileSync(path.join(ROOT, gorece), 'utf8');
    assert.match(metin, /secretEnc/,
      `${gorece}: sırrın şifreli saklandığı hiç yazmıyor`);
  }

  const installations = readFileSync(path.join(ROOT, 'services/connectors/installations.js'), 'utf8');
  assert.match(installations, /GSC_TOKEN_ENC_KEY/,
    'tehdit modeli eksik: şifreleme anahtarının rotasyonu anılmıyor');
  assert.match(installations, /AES-256-GCM/,
    'hangi şifrelemenin kullanıldığı yazmıyor');
});
