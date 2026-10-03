#!/usr/bin/env node
/**
 * iyzico'da abonelik ÜRÜNLERİNİ ve FİYAT PLANLARINI oluşturur.
 *
 * ⚠️⚠️ NEDEN BETİK, NEDEN PANEL DEĞİL: sandbox panelinde "Abonelik" menüsü
 *    görünmüyor (modül bazı hesaplarda kapalı) ama API açık. Ayrıca elle
 *    kurmak altı planın tutarını/tekrarını yanlış girme riski taşıyor —
 *    burada değerler `config/plans.js`ten TÜRETİLİYOR, elle yazılmıyor.
 *
 * ⚠️⚠️ İDEMPOTENT DEĞİL — İKİ KEZ ÇALIŞTIRIRSAN İKİ SET PLAN OLUŞUR.
 *    iyzico aynı adla ikinci bir ürünü reddetmiyor. Çalıştırmadan önce
 *    `--liste` ile mevcut ürünleri gör.
 *    ⚠️ 2026-10-03'te KISMİ KORUMA EKLENDİ: `--kur` artık iyzico'daki mevcut
 *       ürünleri önce okuyor ve adı eşleşen paketi ATLIYOR. Koruma AD
 *       üzerinden, yani ürün adı değişirse çalışmaz; `--liste` yine de ilk
 *       adım olmalı.
 *
 * ⚠️⚠️ TEK PAKET KURMAK İÇİN KİMLİK VER (2026-10-03). Katalogda yeni bir
 *    paket açıldığında (`baslangic-paketi`) eskilerin planları ZATEN VAR;
 *    argümansız `--kur` hepsini yeniden oluşturup ikinci set üretirdi.
 *      node scripts/ops/iyzico-plan-kur.js --kur baslangic-paketi
 *
 * ⚠️ Referans kodlarını `.env`e KENDİ YAZMAZ, ekrana basar. Yazma işini
 *    bilerek insana bırakıyorum: `.env`i betikle düzenlemek, hata hâlinde
 *    üretim sırlarını bozma riski taşıyor.
 *
 * Kullanım (SUNUCUDA, /opt/geo-saas içinde):
 *   node scripts/ops/iyzico-plan-kur.js --liste              → mevcut ürünleri listeler
 *   node scripts/ops/iyzico-plan-kur.js --kur <paketId>      → YALNIZ o paketi kurar
 *   node scripts/ops/iyzico-plan-kur.js --kur                → kurulmamış TÜM paketleri kurar
 */

import crypto from 'node:crypto';
import { BILLING_PACKAGES } from '../../config/plans.js';
import env from '../../config/env.js';

const BASE = env.IYZICO_BASE_URL || 'https://sandbox-api.iyzipay.com';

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

async function istek(path, { method = 'POST', body = null } = {}) {
  const bodyString = body === null ? '' : JSON.stringify(body);
  const auth = yetki(path, bodyString);
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: {
      Authorization: auth.authorization,
      'x-iyzi-rnd': auth.randomKey,
      'Content-Type': 'application/json',
    },
    ...(body === null ? {} : { body: bodyString }),
  });
  const data = await res.json().catch(() => null);
  if (!res.ok || data?.status !== 'success') {
    const mesaj = data?.errorMessage || data?.errorCode || `HTTP ${res.status}`;
    throw new Error(`${method} ${path} → ${mesaj}`);
  }
  return data;
}

async function listele() {
  /* ⚠️⚠️ SORGU DİZESİ KULLANMA — İMZAYI BOZUYOR. Ölçüldü: `?page=1&count=100`
     ile 401 "Authentication token is not verified", sorgusuz hâliyle 200.
     iyzico v2 imzası yolu birebir eşleştiriyor. Sayfalama gerekirse önce
     imzanın sorgu dizesiyle nasıl kurulduğunu doğrula. */
  const d = await istek('/v2/subscription/products', { method: 'GET' });
  const urunler = d?.data?.items || [];
  if (!urunler.length) return console.log('  (hiç ürün yok)');
  for (const u of urunler) {
    console.log(`  ürün: ${u.name}  → ${u.referenceCode}`);
    for (const p of u.pricingPlans || []) {
      console.log(
        `      plan: ${String(p.name).padEnd(22)} ${String(p.price).padStart(8)} ${p.currencyCode}` +
          `  tekrar:${p.recurrenceCount ?? '∞'}  → ${p.referenceCode}`,
      );
    }
  }
}

/** iyzico'daki mevcut ürün adları (küçük harfe indirgenmiş). */
async function mevcutUrunAdlari() {
  const d = await istek('/v2/subscription/products', { method: 'GET' });
  return new Set((d?.data?.items || []).map((u) => String(u.name || '').trim().toLocaleLowerCase('tr')));
}

async function kur(paketId) {
  const cikti = [];

  /* ⚠️ HEDEF SEÇİMİ: kimlik verildiyse YALNIZ o paket. Yanlış kimlik sessizce
     "hiçbir şey yapmadım" demesin diye katalogda yoksa hata veriyor. */
  const hepsi = Object.values(BILLING_PACKAGES);
  const hedefler = paketId ? hepsi.filter((p) => p.id === paketId) : hepsi;
  if (paketId && !hedefler.length) {
    const adlar = hepsi.map((p) => p.id).join(', ');
    throw new Error(`katalogda böyle bir paket yok: ${paketId}\n   katalogdakiler: ${adlar}`);
  }

  /* ⚠️ MEVCUTLARI ÖNCE OKU: aynı ürünü ikinci kez açmak iki set plan demek ve
     hangi referansın canlı olduğu belirsizleşir. */
  const mevcut = await mevcutUrunAdlari();

  for (const pkg of hedefler) {
    if (mevcut.has(String(pkg.name).trim().toLocaleLowerCase('tr'))) {
      console.log(`\n── ${pkg.name}\n   ATLANDI: iyzico'da bu adla bir ürün zaten var.`);
      console.log('   Referansları görmek için: --liste');
      continue;
    }
    console.log(`\n── ${pkg.name}`);
    const urun = await istek('/v2/subscription/products', {
      body: { name: pkg.name, description: `${pkg.name} — aylık abonelik` },
    });
    const urunRef = urun.data.referenceCode;
    console.log(`   ürün oluşturuldu → ${urunRef}`);

    /* ⚠️ GİRİŞ planı `recurrenceCount: indirimAySayisi` ile — üç çekimden
       sonra biter ve `abonelikYukseltme` işi liste planına taşır. */
    const giris = await istek(`/v2/subscription/products/${urunRef}/pricing-plans`, {
      body: {
        name: `${pkg.name} — Giriş (%10 indirimli)`,
        price: pkg.indirimliTRY,
        currencyCode: 'TRY',
        paymentInterval: 'MONTHLY',
        paymentIntervalCount: 1,
        planPaymentType: 'RECURRING',
        recurrenceCount: pkg.indirimAySayisi,
      },
    });
    console.log(`   giriş planı ₺${pkg.indirimliTRY} ×${pkg.indirimAySayisi} → ${giris.data.referenceCode}`);

    /* ⚠️ LİSTE planında `recurrenceCount` YOK — iptal edilene kadar sürer. */
    const liste = await istek(`/v2/subscription/products/${urunRef}/pricing-plans`, {
      body: {
        name: `${pkg.name} — Liste`,
        price: pkg.priceTRY,
        currencyCode: 'TRY',
        paymentInterval: 'MONTHLY',
        paymentIntervalCount: 1,
        planPaymentType: 'RECURRING',
      },
    });
    console.log(`   liste planı ₺${pkg.priceTRY} sınırsız → ${liste.data.referenceCode}`);

    cikti.push(`${pkg.iyzicoGirisPlanRefEnv}=${giris.data.referenceCode}`);
    cikti.push(`${pkg.iyzicoListePlanRefEnv}=${liste.data.referenceCode}`);
  }

  if (!cikti.length) {
    console.log('\n\nHiçbir yeni plan oluşturulmadı (hepsi zaten vardı).');
    return;
  }
  console.log('\n\n════ .env İÇİNE YAZILACAK SATIRLAR ════\n');
  console.log(cikti.join('\n'));
  console.log('\n(bu değerler gizli değil — plan kimlikleri; anahtarlarla karıştırma)');
  console.log('\n⚠️ Yazdıktan SONRA servisi yeniden başlat: katalog `available` bayrağını');
  console.log('   bu değişkenlerden okuyor, yoksa paket panelde "satın alınamaz" görünür.');
}

const komut = process.argv[2];
try {
  if (komut === '--liste') await listele();
  else if (komut === '--kur') await kur(process.argv[3]);
  else console.log('kullanım: --liste | --kur [paketId]');
  process.exit(0);
} catch (err) {
  console.error('\n✗ HATA:', err.message);
  process.exit(1);
}
