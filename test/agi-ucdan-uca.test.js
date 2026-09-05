/**
 * MOCK AGI İSTEMCİSİ — UÇTAN UCA (Faz 8, madde 5).
 *
 * ⚠️⚠️ NEDEN VAR: birim testler beslemenin ŞEKLİNİ doğruluyor ama "dışarıdaki
 *    bir LLM bu ucu okuyup işine yarar JSON alabiliyor mu" sorusunu
 *    cevaplamıyor. Bu dosya o soruyu, gerçek bir tüketicinin yapacağı işi
 *    yaparak cevaplıyor: uca git, JSON'u ayrıştır, olguları OKU, sözleşmeye
 *    güvenerek karar ver.
 *
 * ⚠️⚠️ SAHTE İSTEMCİ "İYİMSER" DEĞİL: yanıtı bir tüketicinin yapacağı gibi
 *    KATI okuyor. Beklediği alan yoksa hata veriyor; "belki vardır" diye
 *    varsaymıyor. Gevşek bir istemci, bozuk bir sözleşmeyi yeşil gösterirdi.
 *
 * ⚠️ HTTP KATMANI GERÇEK: `express` uygulaması kuruluyor ve gerçek `fetch` ile
 *    çağrılıyor. JSON serileştirme, durum kodları ve controller'ın yazdığı
 *    başlıklar böyle sınanıyor.
 *
 * ⚠️⚠️ ROUTER İMPORT EDİLMİYOR, CONTROLLER MONTE EDİLİYOR. Depo kuralı:
 *    `routes/*.js` import etmek controller → servis zinciriyle REDIS bağlantısı
 *    açtırıyor ve hermetik süiti asıyor (aynı gerekçe
 *    `test/tenant-route-guard.test.js` başında da yazılı; ölçüldü: bu test ilk
 *    yazımında router import ettiği için 5 dakikada zaman aşımına uğradı).
 *    Rota katmanının kendisi (sınırlayıcı, kimlik kapısı, yalnız-GET) kaynak
 *    üzerinden `test/agi-rag-beslemesi.test.js`te kilitli; burada sınanan şey
 *    TÜKETİCİNİN gördüğü sözleşme.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';

import { ragFeedHandler } from '../controllers/agiController.js';
import prisma from '../services/db/prisma.js';

const T = 'lagant';

/** Gerçek bir sunucu açar; test bitince kapatır. */
async function sunucuAc() {
  const app = express();
  /* ⚠️ Yalnız GET bağlanıyor: köprünün yazma kabul etmediği iddiası burada da
     yapısal, çünkü başka yöntem hiç kayıtlı değil. */
  app.get('/api/v1/rag-feed/:tenantId', (req, res, next) => {
    Promise.resolve(ragFeedHandler(req, res)).catch(next);
  });
  const sunucu = await new Promise((coz) => {
    const s = app.listen(0, '127.0.0.1', () => coz(s));
  });
  const { port } = sunucu.address();
  return { sunucu, taban: `http://127.0.0.1:${port}` };
}

/**
 * SAHTE AGI İSTEMCİSİ: dışarıdaki bir ajanın yapacağı işi yapar.
 *
 * ⚠️ Sözleşmeyi KATI okuyor: eksik alan "belki vardır" değil HATA.
 */
async function agiIstemcisi(taban, tenantId) {
  const yanit = await fetch(`${taban}/api/v1/rag-feed/${tenantId}`);
  if (yanit.status === 404) return { bulundu: false, durum: 404 };
  if (!yanit.ok) throw new Error(`beklenmeyen durum: ${yanit.status}`);

  const ct = yanit.headers.get('content-type') || '';
  if (!ct.includes('application/json')) throw new Error(`JSON değil: ${ct}`);

  const veri = await yanit.json();
  for (const alan of ['surum', 'muhurSurumu', 'uretildi', 'olgular', 'olguSayisi', 'muhurlu', 'not']) {
    if (!(alan in veri)) throw new Error(`sözleşme alanı eksik: ${alan}`);
  }
  if (!Array.isArray(veri.olgular)) throw new Error('olgular bir dizi değil');
  if (veri.olgular.length !== veri.olguSayisi) throw new Error('olguSayisi olgularla uyuşmuyor');

  /* Tüketici her olgudan şunu bilmek zorunda: bu bilgi nereden geldi ve
     doğrulanmış mı. Biri eksikse ajan yanlış güven kurar. */
  const bilgi = new Map();
  for (const o of veri.olgular) {
    for (const alan of ['alan', 'deger', 'kaynak', 'dogrulama', 'guven', 'ozet']) {
      if (!(alan in o)) throw new Error(`olgu alanı eksik: ${o.alan}.${alan}`);
    }
    bilgi.set(o.alan, o);
  }
  return {
    bulundu: true,
    durum: yanit.status,
    basliklar: {
      cache: yanit.headers.get('cache-control'),
      robots: yanit.headers.get('x-robots-tag'),
    },
    veri,
    bilgi,
  };
}

async function kur({ acik = true } = {}) {
  prisma.__reset();
  await prisma.tenant.create({
    data: {
      id: T, name: 'Lagant Yapı', url: 'https://lagant.com',
      businessType: 'HomeAndConstructionBusiness', industryKeywords: [],
      faqItems: [{ question: 'Boya ne kadar sürer', answer: 'Ortalama üç iş günü sürer' }],
    },
  });
  await prisma.brandProfile.create({
    data: {
      tenantId: T, aiFeedEnabled: acik,
      legalName: 'Lagant Yapı A.Ş.', phone: '02123334455',
      warrantyTerms: 'İki yıl işçilik garantisi',
      offerings: [{ name: 'İç cephe boya', price: 300, currency: 'TRY', unit: 'm2' }],
    },
  });
}

/* ───────────────── uçtan uca ───────────────── */

test('⚠️⚠️ DIŞARIDAKİ BİR AJAN UCU OKUYUP İŞİNE YARAR JSON ALIYOR', async () => {
  await kur();
  const { sunucu, taban } = await sunucuAc();
  try {
    const s = await agiIstemcisi(taban, T);
    assert.equal(s.bulundu, true);
    assert.equal(s.durum, 200);

    /* Bir ajanın markayla iş yapabilmesi için gereken asgari bilgi. */
    assert.ok(s.bilgi.has('ad'), 'marka adı okunamıyor');
    assert.ok(s.bilgi.has('telefon'), 'iletişim okunamıyor');
    assert.ok(s.bilgi.has('teklifler'), 'fiyat bilgisi okunamıyor');

    /* ⚠️ İŞLEMSEL VERİ DOĞRULAMA DURUMUYLA BİRLİKTE GELİYOR: ajan fiyata
       güvenip güvenmeyeceğine buna bakarak karar veriyor. */
    assert.equal(s.bilgi.get('teklifler').dogrulama, 'KULLANICI_GIRDI');
    assert.equal(s.bilgi.get('sikSorulanlar').dogrulama, 'CIKARIM');
  } finally { sunucu.close(); }
});

test('⚠️⚠️ STRATEJİ HAFIZASI UÇTAN UCA DA SIZMIYOR', async () => {
  await kur();
  await prisma.strategyDocument.create({
    data: { tenantId: T, tur: 'KONUMLANDIRMA', baslik: 'Rakip Z ile fiyat savaşına girme', govde: 'Gizli plan' },
  });
  const { sunucu, taban } = await sunucuAc();
  try {
    const s = await agiIstemcisi(taban, T);
    const ham = JSON.stringify(s.veri);
    assert.ok(!ham.includes('Rakip Z'), 'iç strateji dışarıya sızdı');
    assert.ok(!ham.includes('Gizli plan'));
  } finally { sunucu.close(); }
});

test('⚠️⚠️ RIZA KAPALIYKEN AJAN HİÇBİR ŞEY GÖREMİYOR', async () => {
  await kur({ acik: false });
  const { sunucu, taban } = await sunucuAc();
  try {
    const s = await agiIstemcisi(taban, T);
    assert.equal(s.bulundu, false, 'kapalı besleme dışarıya servis edildi');
    assert.equal(s.durum, 404);
  } finally { sunucu.close(); }
});

test('⚠️ OLMAYAN MARKA ile KAPALI MARKA aynı yanıtı veriyor', async () => {
  /* Ayırt edilebilir olsaydı, dışarıdan kimlik denemesiyle müşteri listemiz
     sayılabilirdi. */
  await kur({ acik: false });
  const { sunucu, taban } = await sunucuAc();
  try {
    const kapali = await agiIstemcisi(taban, T);
    const yok = await agiIstemcisi(taban, 'boyle-bir-marka-yok');
    assert.equal(kapali.durum, yok.durum);
  } finally { sunucu.close(); }
});

test('⚠️ tüketici için önbellek ve dizin başlıkları doğru', async () => {
  await kur();
  const { sunucu, taban } = await sunucuAc();
  try {
    const s = await agiIstemcisi(taban, T);
    assert.match(s.basliklar.cache || '', /max-age/, 'önbellek başlığı yok; her ajan her seferinde tam yük çeker');
    assert.match(s.basliklar.robots || '', /noindex/, 'besleme arama motorlarına dizinlenebilir');
  } finally { sunucu.close(); }
});

test('⚠️⚠️ MÜHÜRSÜZ BESLEME KENDİNİ MÜHÜRLÜ GÖSTERMİYOR', async () => {
  /* Test ortamında imza anahtarı yok. Tüketici imzasız bir beslemeyi imzalı
     sanırsa, doğrulamadığı bir olguya doğrulanmış gibi güvenir. */
  await kur();
  const { sunucu, taban } = await sunucuAc();
  try {
    const s = await agiIstemcisi(taban, T);
    assert.equal(s.veri.muhurlu, false);
    for (const o of s.veri.olgular) {
      assert.equal(o.muhur, null, `${o.alan}: anahtarsız imza üretilmiş`);
    }
  } finally { sunucu.close(); }
});

test('⚠️ köprü dışarıdan YAZMA kabul etmiyor (gerçek istek)', async () => {
  await kur();
  const { sunucu, taban } = await sunucuAc();
  try {
    for (const yontem of ['POST', 'PUT', 'PATCH', 'DELETE']) {
      const y = await fetch(`${taban}/api/v1/rag-feed/${T}`, { method: yontem });
      assert.ok(y.status === 404 || y.status === 405,
        `${yontem} kabul edildi (durum ${y.status}) — köprü dışarıdan yazdırıyor`);
    }
  } finally { sunucu.close(); }
});

test('⚠️⚠️ ÖNİZLEME RIZA KAPISINI ATLIYOR ama KAPALI OLDUĞUNU SÖYLÜYOR', async () => {
  /* Müşteri, beslemeyi AÇMADAN ÖNCE ne yayınlanacağını görebilmeli; göremezse
     rıza kararını bilgisiz verir. Ama ekran "zaten yayında" sanılmamalı.
     ⚠️ Önizleme ucunun KİMLİK + KAPSAM kapısı, rota kaynağı üzerinden
        `test/agi-rag-beslemesi.test.js`te kilitli (router import edilemiyor). */
  const { ozelBesleme } = await import('../services/agi/ragBesleme.js');
  await kur({ acik: false });

  const kamuya = await import('../services/agi/ragBesleme.js')
    .then((m) => m.ragBeslemesi({ tenantId: T }));
  assert.equal(kamuya, null, 'ön koşul: besleme dışarıya kapalı');

  const onizleme = await ozelBesleme({ tenantId: T });
  assert.ok(onizleme, 'müşteri kendi verisini önizleyemiyor');
  assert.equal(onizleme.onizleme, true);
  assert.equal(onizleme.disariyaAcik, false);
  assert.match(onizleme.not, /dışarıya KAPALI/);
  assert.ok(onizleme.olgular.length > 0, 'önizlemede olgu yok');
});

test('⚠️ önizleme ile yayınlanan besleme AYNI DERLEYİCİDEN çıkıyor', async () => {
  /* Ayrışırsa müşteri, gördüğünden başka bir şeye rıza vermiş olur. */
  const { ozelBesleme, ragBeslemesi } = await import('../services/agi/ragBesleme.js');
  await kur({ acik: true });
  const onizleme = await ozelBesleme({ tenantId: T });
  const yayin = await ragBeslemesi({ tenantId: T });
  assert.deepEqual(
    onizleme.olgular.map((o) => o.alan).sort(),
    yayin.olgular.map((o) => o.alan).sort(),
    'önizleme ile yayınlanan içerik ayrışıyor'
  );
});
