/**
 * UGC VİDEO + INFLUENCER KAMPANYASI nöbetçileri (Faz 6 · katalog J, K).
 *
 * ⚠️⚠️ DÖRT ASIL İDDİA:
 *    1. GERÇEK VİDEO SAĞLAYICISI YOK ve ücretli çağrı yapılmıyor. Üretilen şey
 *       bir ÜRETİM TARİFİ; sahte bir dosya yolu yazıp "videonuz hazır" demek
 *       olmayan bir çıktıyı varmış gibi göstermek olurdu.
 *    2. MALİYET "0" DEĞİL "BİLİNMİYOR". Sağlayıcı seçilmedi; "bedava" demek
 *       gelecek faturayı gizlemek olurdu.
 *    3. INFLUENCER TARAFI KİMSEYE ULAŞMIYOR, SÖZLEŞME VE ÖDEME YAPMIYOR.
 *    4. TAKİPÇİ SAYISI GİBİ METRİKLER UYDURULMUYOR: kolon bile yok.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { saglayiciAl, gercekSaglayiciVarMi, saglayiciDogrula, ORANLAR } from '../services/ugc/saglayici.js';
import { istekAc, durumDegistir, uret, istekOzeti, uretimOnizlemesi, DURUMLAR } from '../services/ugc/istek.js';
import {
  kampanyaAc, creatorEkle, durumDegistir as kampanyaDurum, kampanyaOzeti,
  DURUMLAR as KD,
} from '../services/influencer/kampanya.js';
import prisma from '../services/db/prisma.js';

const KOK = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const T = 't1';

async function kur() {
  prisma.__reset();
  await prisma.tenant.create({ data: { id: T, name: 'X', url: 'https://x.com', industryKeywords: [] } });
}

/* ───────────────── UGC: yalan söylemeyen çıktı ───────────────── */

test('⚠️⚠️ GERÇEK VİDEO SAĞLAYICISI YOK ve kayıt bunu söylüyor', () => {
  assert.equal(gercekSaglayiciVarMi(), false, 'gerçek sağlayıcı varmış gibi görünüyor');
  assert.equal(saglayiciAl('mock').gercekVideo, false);
});

test('⚠️⚠️ MOCK ÇIKTISI SAHTE DOSYA YOLU ÜRETMİYOR', async () => {
  /* `video.mp4` gibi bir yol, kullanıcıya indirilebilir bir dosya varmış gibi
     gösterirdi. */
  const cikti = await saglayiciAl('mock').uret({ senaryo: { ozet: 'x' }, oran: '9:16', sureSn: 15 });
  assert.equal(cikti.dosya, null, 'sahte dosya yolu üretildi');
  assert.equal(cikti.gercekVideo, false);
  assert.match(cikti.not, /video dosyası üretilmedi/);
});

test('⚠️⚠️ MALİYET "0" DEĞİL null (bedava demek olurdu)', () => {
  assert.equal(saglayiciAl('mock').maliyetTahmini(), null);
  const on = uretimOnizlemesi();
  assert.equal(on.maliyetMikroUsd, null, 'sağlayıcı yokken maliyet 0 gösterildi');
  assert.match(on.not, /sağlayıcısı henüz seçilmedi/);
});

test('⚠️ sağlayıcı sözleşmesi `gercekVideo` beyanını ZORUNLU tutuyor', () => {
  assert.throws(() => saglayiciDogrula({ ad: 'x', oranlar: ['9:16'], maliyetTahmini: () => 1, uret: () => {} }),
    /gercekVideo/);
  assert.throws(() => saglayiciDogrula({ ad: 'x', gercekVideo: 'evet', oranlar: ['9:16'], maliyetTahmini: () => 1, uret: () => {} }),
    /boolean olmalı/);
});

test('⚠️⚠️ UGC KATMANINDA AĞ ÇAĞRISI YOK', () => {
  const adlar = readdirSync(path.join(KOK, 'services/ugc')).filter((f) => f.endsWith('.js'));
  /* ⚠️⚠️ TABAN SAYI İDDİASI: sıfır dosya gezen döngü her zaman yeşil döner. */
  assert.ok(adlar.length >= 2, `services/ugc boş görünüyor (${adlar.length}); nöbetçi boşa dönüyor`);
  const dosyalar = adlar.map((f) => path.join(KOK, 'services/ugc', f));
  for (const f of dosyalar) {
    const kod = readFileSync(f, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
    for (const yasak of ['axios', 'fetch(', 'https://', 'apiKey', 'API_KEY']) {
      assert.ok(!kod.includes(yasak), `${path.basename(f)}: ücretli sağlayıcı yolu açılmış (${yasak})`);
    }
  }
});

/* ───────────────── UGC akışı ───────────────── */

test('⚠️⚠️ ONAYSIZ ÜRETİM YOK (sağlayıcı bağlanınca onaysız harcama olurdu)', async () => {
  await kur();
  const i = await istekAc({ tenantId: T, istek: 'Ürün tanıtımı' });
  await assert.rejects(() => uret({ tenantId: T, istekId: i.id }), /Yalnız onaylanmış/);

  await durumDegistir({ tenantId: T, istekId: i.id, yeniDurum: DURUMLAR.ONAYLI });
  const uretilen = await uret({ tenantId: T, istekId: i.id });
  assert.equal(uretilen.durum, DURUMLAR.URETILDI);
  assert.equal(uretilen.gercekVideo, false, 'mock üretim gerçek video diye kaydedildi');
  assert.equal(uretilen.dosyaAdresi, null);
  assert.equal(uretilen.maliyetMikroUsd, null, 'bilinmeyen maliyet 0 yazıldı');
});

test('⚠️ `gercekVideo` sağlayıcıdan okunuyor, sabit yazılmıyor', () => {
  /* Gerçek sağlayıcı eklendiği gün kayıt kendiliğinden doğruyu söylemeli. */
  const kod = readFileSync(path.join(KOK, 'services/ugc/istek.js'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  assert.match(kod, /gercekVideo: cikti\.gercekVideo === true/);
  assert.ok(!/gercekVideo: false,\s*$/m.test(kod.split('export async function uret')[1] || ''), 'üretimde sabit false yazılmış');
});

test('oran ve süre doğrulanıyor', async () => {
  await kur();
  await assert.rejects(() => istekAc({ tenantId: T, istek: 'x', oran: '4:3' }), /Desteklenen oranlar/);
  await assert.rejects(() => istekAc({ tenantId: T, istek: 'x', sureSn: 600 }), /saniye arasında/);
  assert.ok(ORANLAR.includes('9:16'));
});

test('⚠️ terminal durumdan çıkış yok', async () => {
  await kur();
  const i = await istekAc({ tenantId: T, istek: 'x' });
  await durumDegistir({ tenantId: T, istekId: i.id, yeniDurum: DURUMLAR.IPTAL });
  await assert.rejects(() => durumDegistir({ tenantId: T, istekId: i.id, yeniDurum: DURUMLAR.ONAYLI }), /Bu geçiş yapılamaz/);
});

test('⚠️⚠️ BAŞKA KİRACININ İSTEĞİNE DOKUNULAMIYOR', async () => {
  await kur();
  await prisma.tenant.create({ data: { id: 't2', name: 'Y', url: 'https://y.com', industryKeywords: [] } });
  const i = await istekAc({ tenantId: T, istek: 'x' });
  await assert.rejects(() => durumDegistir({ tenantId: 't2', istekId: i.id, yeniDurum: DURUMLAR.ONAYLI }), /bulunamadı/);
  assert.equal((await istekOzeti({ tenantId: 't2' })).istekler.length, 0);
});

/* ───────────────── Influencer: takip modu ───────────────── */

test('⚠️⚠️ INFLUENCER KATMANI KİMSEYE ULAŞMIYOR / ÖDEME YAPMIYOR', () => {
  /* ⚠️⚠️ TEK DOSYA ADI DEĞİL, KLASÖRÜN TAMAMI. Eskiden yalnız `kampanya.js`
     adı elle yazılıydı; klasöre eklenecek ikinci bir dosya (örneğin bir ödeme
     ya da erişim modülü) nöbetçiden sessizce kaçardı. Aynı hata skill
     katmanında ölçüldü ve orada `uretim.js` gerçekten denetim dışında kalmıştı. */
  const adlar = readdirSync(path.join(KOK, 'services/influencer')).filter((f) => f.endsWith('.js'));
  assert.ok(adlar.length >= 1, `services/influencer boş görünüyor (${adlar.length}); nöbetçi boşa dönüyor`);
  for (const ad of adlar) {
    const kod = readFileSync(path.join(KOK, 'services/influencer', ad), 'utf8')
      .replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
    for (const yasak of ['axios', 'fetch(', 'sendMail', 'nodemailer', 'iyzico', 'payment', 'https://']) {
      assert.ok(!kod.includes(yasak), `${ad}: influencer katmanı dış işlem yapıyor (${yasak})`);
    }
  }
});

test('⚠️⚠️ REKLAM AÇIKLAMASI OLMADAN KAMPANYA YÜRÜTÜLEMİYOR (yasal)', async () => {
  /* Ücretli işbirliğinin belirtilmemesi müşteriye ceza getirir; uyarı
     seviyesinde bırakmak cezayı müşteriye yıkmak olurdu. */
  await kur();
  const k = await kampanyaAc({ tenantId: T, ad: 'Bahar kampanyası' });
  await kampanyaDurum({ tenantId: T, kampanyaId: k.id, yeniDurum: KD.KISA_LISTE });
  await kampanyaDurum({ tenantId: T, kampanyaId: k.id, yeniDurum: KD.ONAYLI });
  await assert.rejects(
    () => kampanyaDurum({ tenantId: T, kampanyaId: k.id, yeniDurum: KD.YURUTULUYOR }),
    /yasal zorunluluk/
  );

  await prisma.influencerKampanyasi.update({ where: { id: k.id }, data: { reklamAciklamasi: '#işbirliği' } });
  const son = await kampanyaDurum({ tenantId: T, kampanyaId: k.id, yeniDurum: KD.YURUTULUYOR });
  assert.equal(son.durum, KD.YURUTULUYOR);
});

test('⚠️⚠️ CREATOR METRİKLERİ UYDURULMUYOR (kolon bile yok)', () => {
  const sema = readFileSync(path.join(KOK, 'prisma/schema.prisma'), 'utf8');
  const bas = sema.indexOf('model InfluencerCreator');
  const model = sema.slice(bas, sema.indexOf('}', bas));
  for (const yasak of ['takipciSayisi', 'etkilesimOrani', 'sahteTakipci', 'followerCount', 'engagementRate']) {
    assert.ok(!model.includes(yasak), `ölçmediğimiz metrik için kolon var: ${yasak}`);
  }
  assert.match(model, /kaynak\s+String\s+@default\("KULLANICI_GIRDI"\)/, 'kaynak beyanı yok');
});

test('creator kaydı KULLANICI_GIRDI olarak işaretleniyor', async () => {
  await kur();
  const k = await kampanyaAc({ tenantId: T, ad: 'Kampanya' });
  const c = await creatorEkle({ tenantId: T, kampanyaId: k.id, ad: 'Bir kişi', profilAdresi: 'https://x.com/kisi' });
  assert.equal(c.kaynak, 'KULLANICI_GIRDI');
});

test('⚠️ özet, takip modu olduğunu AÇIKÇA söylüyor', async () => {
  await kur();
  const o = await kampanyaOzeti({ tenantId: T });
  assert.equal(o.mod, 'TAKIP');
  assert.match(o.not, /kimseye ulaşmaz ve ödeme yapmaz/);
});

test('⚠️⚠️ BAŞKA KİRACININ KAMPANYASINA CREATOR EKLENEMİYOR', async () => {
  await kur();
  await prisma.tenant.create({ data: { id: 't2', name: 'Y', url: 'https://y.com', industryKeywords: [] } });
  const k = await kampanyaAc({ tenantId: T, ad: 'Kampanya' });
  await assert.rejects(() => creatorEkle({ tenantId: 't2', kampanyaId: k.id, ad: 'Biri' }), /bulunamadı/);
  assert.equal((await kampanyaOzeti({ tenantId: 't2' })).kampanyalar.length, 0);
});

test('bütçe doğrulanıyor', async () => {
  await kur();
  await assert.rejects(() => kampanyaAc({ tenantId: T, ad: 'x', butceMikroUsd: -5 }), /negatif olmayan/);
  await assert.rejects(() => kampanyaAc({ tenantId: T, ad: '' }), /adı gerekli/);
});
