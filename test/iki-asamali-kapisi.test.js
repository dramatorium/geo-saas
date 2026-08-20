/**
 * `ikiAsamaliDogrula` — KAPALI TARAFA DÜŞÜYOR MU?
 *
 * ⚠️⚠️ NEDEN VAR (08-20 denetim bulgusu). Eski satır `if (!user?.totpEnabled)
 *    return { ok: true }` idi: çağıran `totpEnabled`i `select` etmeyi
 *    unutursa değer `undefined` olup fonksiyon KOD SORMADAN geçiriyordu.
 *    Ölçüldü: `googleAuthController`ın select'inden alan düşürülünce
 *    `POST /google/2fa` hiçbir kod olmadan token üretiyor ve tüm süit yeşil
 *    kalıyordu — çünkü `test/helpers/fakePrisma.js` `select`i hiç uygulamıyordu.
 *    Bu, deponun 4 numaralı tekrar eden hata sınıfı (eksik alan → `undefined`)
 *    ve düzeltilen açığın kendisi de o sınıftandı.
 *
 * Düzenek de sertleştirildi: fakePrisma artık skaler `select`i uyguluyor, yani
 * aynı hata bir daha görünmez kalmıyor (aşağıdaki son test onu kolluyor).
 */

import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import prisma from '../services/db/prisma.js';
import { ikiAsamaliDogrula } from '../services/auth/ikiAsamali.js';

beforeEach(() => prisma.__reset());

test('⚠️⚠️ `totpEnabled` SEÇİLMEMİŞSE fırlatıyor, "kapalı" saymıyor', async () => {
  /* Kimlik kodunda varsayılan yön AÇIK olamaz. Fırlatmak 500 üretir; sessizce
     geçirmek ikinci faktörü tamamen kaldırır. İkisi arasında seçim net. */
  await assert.rejects(
    () => ikiAsamaliDogrula({ id: 'u1' }, { totpToken: '123456' }),
    /totpEnabled/,
  );
  await assert.rejects(() => ikiAsamaliDogrula(null, {}), /totpEnabled/);
  await assert.rejects(() => ikiAsamaliDogrula(undefined, {}), /totpEnabled/);
});

test('⚠️ bayrak AÇIK ama sır/yedek alanları seçilmemişse de fırlatıyor', async () => {
  /* Bu hâlde doğrulama YAPILAMAZ; sessizce reddetmek "kullanıcı yanlış kod
     giriyor" gibi görünen bir arıza üretirdi (aynı sınıf 08-17'de şifreleme
     anahtarı rotasyonunda ölçüldü). */
  await assert.rejects(
    () => ikiAsamaliDogrula({ id: 'u1', totpEnabled: true }, { totpToken: '123456' }),
    /totpSecret/,
  );
});

test('bayrak AÇIKÇA false ise kod sorulmuyor (aşırı düzeltme yok)', async () => {
  assert.deepEqual(await ikiAsamaliDogrula({ id: 'u1', totpEnabled: false }, {}), { ok: true });
});

test('bayrak açıkken KODSUZ istek `kodIstendi` ile reddediliyor', async () => {
  const r = await ikiAsamaliDogrula(
    { id: 'u1', totpEnabled: true, totpSecret: null, totpBackupCodes: [] }, {},
  );
  assert.deepEqual(r, { ok: false, kodIstendi: true });
});

test('⚠️⚠️ DÜZENEK `select`İ UYGULUYOR (eksik alan sınıfı artık görünür)', async () => {
  /* Bu iddia düzeneğe bakıyor, ürüne değil: `select` uygulanmazsa yukarıdaki
     testler gerçek bir regresyonu YAKALAYAMAZ, çünkü çağıran alanı seçmeyi
     unutsa bile sahte veritabanı satırın tamamını döndürür. */
  prisma.__seed('user', [{ id: 'u1', email: 'a@b.c', totpEnabled: true, totpSecret: 'x' }]);
  const dar = await prisma.user.findUnique({ where: { id: 'u1' }, select: { id: true, email: true } });
  assert.deepEqual(Object.keys(dar).sort(), ['email', 'id']);
  assert.equal('totpEnabled' in dar, false, 'select uygulanmıyor: eksik alan hataları görünmez kalır');

  const tam = await prisma.user.findUnique({ where: { id: 'u1' } });
  assert.equal(tam.totpEnabled, true, 'select yokken satırın tamamı dönmeli');
});
