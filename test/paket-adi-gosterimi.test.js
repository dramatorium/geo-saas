/**
 * Panelde iç kademe (PRO/AGENCY) değil SATILAN PAKET adı gösterilsin.
 *
 * Kullanıcı bildirimi (08-15): profil çipinde "PRO" yazıyordu, "burada pro
 * kısmı gözükmemeli" dedi. Ürünün iki ayrı plan kavramı var:
 *   · `Workspace.plan` = iç kademe (FREE / PRO / AGENCY), yetki tavanı
 *   · `BILLING_PACKAGES` = satılan paket (SEO / Yapay Zeka / Kurumsal
 *     Danışmanlık)
 * Müşteri "PRO" satın almıyor. Üstelik üç paketin ikisi de kademe olarak PRO,
 * yani o kod müşterinin hangi paketi aldığını söylemiyor bile; sadece iç bir
 * uygulama ayrıntısını sızdırıyor.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { kunyeliWorkspace } from '../controllers/authController.js';
import { BILLING_PACKAGES } from '../config/plans.js';
import { panelKaynagi } from './helpers/panelKaynak.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const appjs = panelKaynagi();

/* ─── SUNUCU: paketAdi eşlemesi ─── */

test('aktif abonelikte paket adı dönüyor', () => {
  const ws = kunyeliWorkspace({
    name: 'D', plan: 'PRO',
    billingSubscription: { packageId: 'yapay-zeka-danismanlik', status: 'ACTIVE' },
  });
  assert.equal(ws.paketAdi, BILLING_PACKAGES['yapay-zeka-danismanlik'].name);
});

test('ham abonelik kaydı panele SIZMIYOR', () => {
  const ws = kunyeliWorkspace({
    name: 'D', plan: 'PRO',
    billingSubscription: { packageId: 'yapay-zeka-danismanlik', status: 'ACTIVE' },
  });
  assert.equal(ws.billingSubscription, undefined,
    'abonelik nesnesi olduğu gibi gönderiliyor; panelin ihtiyacı yalnız görünen ad.');
  assert.equal(ws.plan, 'PRO', 'kademe alanı kalmalı: yetki kapıları (AGENCY white-label) onu okuyor.');
});

test('abonelik aktif değilse paket adı YOK', () => {
  for (const durum of ['CANCELED', 'PASSIVE', 'UNPAID', 'PENDING', '']) {
    const ws = kunyeliWorkspace({
      plan: 'PRO', billingSubscription: { packageId: 'kurumsal-danismanlik', status: durum },
    });
    assert.equal(ws.paketAdi, null,
      `"${durum}" durumunda paket adı basılıyor: sahip olunmayan bir hak ilan edilmiş olur.`);
  }
});

test('bilinmeyen packageId uydurmuyor', () => {
  const ws = kunyeliWorkspace({ plan: 'PRO', billingSubscription: { packageId: 'plan-pro', status: 'ACTIVE' } });
  assert.equal(ws.paketAdi, null, 'katalogda olmayan kimlik için ad üretiliyor.');
});

test('aboneliksiz workspace: paketAdi null', () => {
  assert.equal(kunyeliWorkspace({ plan: 'FREE', billingSubscription: null }).paketAdi, null);
  assert.equal(kunyeliWorkspace({ plan: 'FREE' }).paketAdi, null);
});

test('workspace yoksa patlamıyor', () => {
  assert.equal(kunyeliWorkspace(null), null);
  assert.equal(kunyeliWorkspace(undefined), undefined);
});

/* ─── İSTEMCİ: çipte ham kademe basılmıyor ─── */

function paketEtiketiniKostur(user) {
  const imza = 'function paketEtiketi(user) {';
  const bas = appjs.indexOf(imza);
  assert.ok(bas !== -1, 'paketEtiketi bulunamadı');
  const sonrasi = appjs.slice(bas);
  const kaynak = sonrasi.slice(0, sonrasi.indexOf('\n}\n') + 2);
  return new Function(`${kaynak}\nreturn paketEtiketi(arguments[0]);`)(user);
}

test('DAVRANIŞ: çip etiketi paket adını basıyor, kademeyi basmıyor', () => {
  assert.equal(
    paketEtiketiniKostur({ workspace: { plan: 'PRO', paketAdi: 'SEO + AI SEO + AI SEO Paketi' } }),
    'SEO + AI SEO + AI SEO Paketi',
  );
  assert.equal(paketEtiketiniKostur({ workspace: { plan: 'PRO', paketAdi: null } }), '',
    'paket adı yokken kademe koduna düşülüyor; kullanıcının kaldırttığı davranış tam olarak bu.');
  assert.equal(paketEtiketiniKostur({ workspace: { plan: 'AGENCY' } }), '');
  assert.equal(paketEtiketiniKostur({}), '');
  assert.equal(paketEtiketiniKostur(null), '');
});

test('profil çipi workspace.plan okumuyor', () => {
  const satir = appjs.split('\n').find((s) => s.includes("byId('topWho')") || s.includes('topWho'));
  assert.ok(satir !== undefined, 'çip satırı bulunamadı');
  const cipBlok = appjs.slice(appjs.indexOf("const who = byId('topWho')"), appjs.indexOf("const who = byId('topWho')") + 400);
  assert.ok(!cipBlok.includes('workspace.plan'),
    'çip yine ham kademeyi basıyor (PRO). Paket adı için `paketEtiketi` kullan.');
  assert.ok(cipBlok.includes('paketEtiketi('), 'çip paketEtiketi kullanmıyor.');
});
