#!/usr/bin/env node
/**
 * MEVCUT bir iyzico abonelik ürününe YENİ fiyat planı çifti ekler (giriş + liste).
 *
 * ⚠️⚠️ NEDEN VAR, `--kur` NEDEN OLMAZ: `iyzico-plan-kur.js --kur` üç ÜRÜNÜ de
 *    sıfırdan yaratır ve idempotent değildir; tek bir paketin fiyatını
 *    değiştirmek için çalıştırırsan katalogda ikinci bir "SEO Danışmanlığı",
 *    ikinci bir "Kurumsal Danışmanlık" belirir. Bu betik ürüne DOKUNMAZ,
 *    yalnız var olanın altına plan ekler.
 *
 * ⚠️⚠️ İYZİCO'DA PLAN FİYATI GÜNCELLENEMEZ. Plan güncelleme ucu yalnız ad ve
 *    deneme süresi alır; `price` sabittir. Fiyat değişimi = YENİ PLAN + `.env`
 *    referansını yeni plana çevirmek. Eski plan silinmez, öylece durur; üstünde
 *    abonelik varsa onlar eski fiyattan devam eder (istenen davranış).
 *
 * ⚠️ Referansları `.env`e KENDİ YAZMAZ, ekrana basar (kardeş betikle aynı kural:
 *    üretim sırlarını betikle düzenlemek riskli).
 *
 * Kullanım (SUNUCUDA, /opt/geo-saas içinde):
 *   node scripts/ops/iyzico-plan-ekle.js --urun <urunRef> --fiyat 1 --ad "Test 1 TL"
 *   node scripts/ops/iyzico-plan-ekle.js --urun <urunRef> --fiyat 15000 --giris 13500 --tekrar 3
 *
 * Seçenekler:
 *   --urun   ZORUNLU. Ürün referansı (`iyzico-plan-kur.js --liste` ile bul).
 *   --fiyat  ZORUNLU. Liste (sınırsız) plan tutarı, TRY.
 *   --giris  Giriş (indirimli) plan tutarı. Verilmezse `--fiyat` ile aynı.
 *   --tekrar Giriş planının tekrar sayısı (varsayılan 3).
 *   --ad     Plan adlarına eklenecek etiket (varsayılan tarihsiz "Plan").
 */

import crypto from 'node:crypto';
import env from '../../config/env.js';

const BASE = env.IYZICO_BASE_URL || 'https://sandbox-api.iyzipay.com';

function arg(ad, varsayilan = null) {
  const i = process.argv.indexOf(`--${ad}`);
  return i > -1 && process.argv[i + 1] ? process.argv[i + 1] : varsayilan;
}

function yetki(path, bodyString) {
  const rnd = `${Date.now()}${crypto.randomBytes(8).toString('hex')}`;
  const signature = crypto
    .createHmac('sha256', env.IYZICO_SECRET)
    .update(`${rnd}${path}${bodyString || ''}`)
    .digest('hex');
  const encoded = Buffer.from(
    `apiKey:${env.IYZICO_API_KEY}&randomKey:${rnd}&signature:${signature}`,
    'utf8',
  ).toString('base64');
  return { authorization: `IYZWSv2 ${encoded}`, randomKey: rnd };
}

async function istek(path, body) {
  const bodyString = JSON.stringify(body);
  const auth = yetki(path, bodyString);
  const res = await fetch(`${BASE}${path}`, {
    method: 'POST',
    headers: {
      Authorization: auth.authorization,
      'x-iyzi-rnd': auth.randomKey,
      'Content-Type': 'application/json',
    },
    body: bodyString,
  });
  const data = await res.json().catch(() => null);
  if (!res.ok || data?.status !== 'success') {
    throw new Error(`POST ${path} → ${data?.errorMessage || data?.errorCode || `HTTP ${res.status}`}`);
  }
  return data;
}

const urunRef = arg('urun');
const fiyat = Number(arg('fiyat'));
const girisFiyat = Number(arg('giris', String(fiyat)));
const tekrar = Number(arg('tekrar', '3'));
const etiket = arg('ad', 'Plan');

if (!urunRef || !Number.isFinite(fiyat) || fiyat <= 0) {
  console.error('kullanım: --urun <ref> --fiyat <TRY> [--giris <TRY>] [--tekrar 3] [--ad "etiket"]');
  process.exit(1);
}

try {
  console.log(`ürün ${urunRef} altına plan ekleniyor (${BASE})`);

  /* GİRİŞ planı: `recurrenceCount` ile sınırlı; bitince abonelikYukseltme
     işi aboneliği liste planına taşır. */
  const giris = await istek(`/v2/subscription/products/${urunRef}/pricing-plans`, {
    name: `${etiket} — Giriş`,
    price: girisFiyat,
    currencyCode: 'TRY',
    paymentInterval: 'MONTHLY',
    paymentIntervalCount: 1,
    planPaymentType: 'RECURRING',
    recurrenceCount: tekrar,
  });
  console.log(`  giriş  ₺${girisFiyat} ×${tekrar}  → ${giris.data.referenceCode}`);

  /* LİSTE planı: `recurrenceCount` YOK, iptal edilene kadar sürer. */
  const liste = await istek(`/v2/subscription/products/${urunRef}/pricing-plans`, {
    name: `${etiket} — Liste`,
    price: fiyat,
    currencyCode: 'TRY',
    paymentInterval: 'MONTHLY',
    paymentIntervalCount: 1,
    planPaymentType: 'RECURRING',
  });
  console.log(`  liste  ₺${fiyat} sınırsız → ${liste.data.referenceCode}`);

  console.log('\n════ .env İÇİNE YAZILACAK ════');
  console.log(`GIRIS=${giris.data.referenceCode}`);
  console.log(`LISTE=${liste.data.referenceCode}`);
  console.log('\n(plan kimlikleri gizli değil; anahtarlarla karıştırma)');
  process.exit(0);
} catch (err) {
  console.error('\n✗ HATA:', err.message);
  process.exit(1);
}
