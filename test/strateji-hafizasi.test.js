/**
 * STRATEJİ HAFIZASI ve GRAFİĞİ nöbetçileri.
 *
 * ⚠️⚠️ ASIL İDDİA: bu ekran KULLANICININ DOLDURMADIĞI bir formu kusur diye
 *    göstermiyor. Aynı hata bu depoda bir kez yapıldı: site grafiği, kenar
 *    verisi üretimde hiç yazılmıyorken BÜTÜN sayfaları yetim ilan ediyordu
 *    (6 sayfa, orphanCount=5). Matematik doğru, ürün yanlıştı.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { belgeYaz, bagYaz, bagKarari, kilitAyarla, YAZAR } from '../services/strategy/hafiza.js';
import { stratejiGrafi } from '../services/strategy/graf.js';
import prisma from '../services/db/prisma.js';

const KOK = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const T = 't1';

const bulguKodlari = (g) => g.bulgular.map((b) => b.kod);

async function belge(tur, baslik, ek = {}) {
  return belgeYaz({ tenantId: T, tur, baslik, ...ek });
}

/* ───────────────── dürüstlük kapısı ───────────────── */

test('⚠️⚠️ HAFIZA BOŞKEN "her şey kopuk" DEMİYOR', async () => {
  prisma.__reset();
  const g = await stratejiGrafi({ tenantId: T });
  assert.equal(g.hafizaKuruldu, false);
  assert.deepEqual(g.yetimler, [], 'kayıt yokken yetim hesaplanamaz');
  assert.deepEqual(bulguKodlari(g), ['hafiza_kurulmadi']);
});

test('⚠️⚠️ KAYIT VAR AMA BAĞ YOKKEN her kayıt "yetim" ilan EDİLMİYOR', async () => {
  prisma.__reset();
  await belge('ICP', 'KOBİ pazarlama sorumlusu');
  await belge('KONUMLANDIRMA', 'Ölçen ve uygulayan');

  const g = await stratejiGrafi({ tenantId: T });
  assert.equal(g.hafizaKuruldu, true);
  assert.equal(g.baglarKuruldu, false);
  assert.deepEqual(
    g.yetimler, [],
    'bağ kurulmadan yetimlik bulgusu, kullanıcının doldurmadığı formu kusur göstermek olur'
  );
  /* ⚠️ İDDİA TAM LİSTE DEĞİL, TEK DAVRANIŞ. İlk yazımda `deepEqual(kodlar,
     ['baglar_kurulmadi'])` idi ve bağdan BAĞIMSIZ doğru bulgular (kaynaksız
     kayıt) eklenince kırıldı. Test, ilgilendiği şeyi sınamalı: bağ yokken
     "bağsız kayıt" bulgusu ÇIKMAMALI. Tam liste iddiası, ilgisiz her doğru
     eklemeyi kırmızıya çevirir ve nöbetçiyi gürültüye boğar. */
  assert.ok(bulguKodlari(g).includes('baglar_kurulmadi'));
  assert.ok(!bulguKodlari(g).includes('bagsiz_kayit'), 'bağ yokken yetimlik bulgusu üretilmiş');
});

test('BAĞ KURULDUKTAN SONRA yetim gerçekten bulunuyor', async () => {
  prisma.__reset();
  const icp = await belge('ICP', 'KOBİ');
  const mesaj = await belge('KONUMLANDIRMA', 'Ölçen ve uygulayan');
  const yolculuk = await belge('YOLCULUK', 'Müşteri yolculuğu');
  await bagYaz({ tenantId: T, kaynakId: icp.id, hedefId: mesaj.id });

  const g = await stratejiGrafi({ tenantId: T });
  assert.equal(g.baglarKuruldu, true);
  assert.deepEqual(g.yetimler.map((y) => y.id), [yolculuk.id]);
  assert.ok(bulguKodlari(g).includes('bagsiz_kayit'));
});

test('REDDEDİLEN bağ grafiğe girmiyor', async () => {
  prisma.__reset();
  const a = await belge('ICP', 'A');
  const b = await belge('KANAL', 'B');
  const bag = await bagYaz({ tenantId: T, kaynakId: a.id, hedefId: b.id, yazan: YAZAR.MAKINE });
  await bagKarari({ tenantId: T, bagId: bag.id, onay: false });

  const g = await stratejiGrafi({ tenantId: T });
  assert.equal(g.kenarlar.length, 0);
  assert.equal(g.baglarKuruldu, false, 'reddedilen bağ "bağ var" saydırılmamalı');
});

/* ───────────────── köken ───────────────── */

test('⚠️ KAYNAKSIZ kayıt bulgu üretiyor (uydurma ile karar ayırt edilebilsin)', async () => {
  prisma.__reset();
  const a = await belge('ICP', 'Kaynaksız', { dogrulama: 'CIKARIM' });
  const b = await belge('KONUMLANDIRMA', 'Kaynaklı', {
    kaynakUrl: 'https://ornek.com/hakkimizda', dogrulama: 'KAYNAKLI',
  });
  await bagYaz({ tenantId: T, kaynakId: a.id, hedefId: b.id });

  const g = await stratejiGrafi({ tenantId: T });
  const bulgu = g.bulgular.find((x) => x.kod === 'kaynaksiz_kayit');
  assert.ok(bulgu, 'kaynaksız kayıt bulgusu yok');
  assert.deepEqual(bulgu.ilgili, [a.id], 'kaynaklı kayıt yanlışlıkla işaretlendi');
});

test('⚠️ KULLANICININ ELLE GİRDİĞİ kayıt "kaynaksız" sayılmıyor', async () => {
  prisma.__reset();
  const a = await belge('ICP', 'Kullanıcı yazdı', { dogrulama: 'KULLANICI_GIRDI' });
  const b = await belge('KANAL', 'LinkedIn', { dogrulama: 'KULLANICI_GIRDI' });
  await bagYaz({ tenantId: T, kaynakId: a.id, hedefId: b.id });

  const g = await stratejiGrafi({ tenantId: T });
  assert.ok(!bulguKodlari(g).includes('kaynaksiz_kayit'),
    'kullanıcının kendi kararı için kaynak URL istemek anlamsız');
});

test('düğüm köken alanlarını taşıyor (çizim düz/kesik çizgiyi buradan okuyor)', async () => {
  prisma.__reset();
  await belge('ICP', 'X', { kaynakUrl: 'https://a.com', guven: 'YUKSEK', dogrulama: 'KAYNAKLI' });
  const g = await stratejiGrafi({ tenantId: T });
  const d = g.dugumler[0];
  assert.equal(d.kaynakli, true);
  assert.equal(d.guven, 'YUKSEK');
  assert.equal(d.dogrulama, 'KAYNAKLI');
  assert.equal(d.kilitli, false);
});

test('⚠️ temel eksikse söyleniyor, uydurulmuyor', async () => {
  prisma.__reset();
  await belge('KANAL', 'Yalnız kanal var');
  const g = await stratejiGrafi({ tenantId: T });
  const temel = g.bulgular.filter((b) => b.kod === 'temel_eksik').map((b) => b.mesaj);
  assert.equal(temel.length, 2, 'hedef müşteri ve konumlandırma eksikliği ayrı söylenmeli');
});

/* ───────────────── kilit ───────────────── */

test('⚠️⚠️ KİLİTLİ kaydı MAKİNE yeniden yazamıyor', async () => {
  prisma.__reset();
  const b = await belge('ICP', 'Kullanıcının kararı');
  await kilitAyarla({ tenantId: T, belgeId: b.id, kilitli: true });

  await assert.rejects(
    () => belgeYaz({ tenantId: T, belgeId: b.id, tur: 'ICP', baslik: 'Model değiştirdi', yazan: YAZAR.MAKINE }),
    /kilitli/
  );
  const son = await prisma.strategyDocument.findFirst({ where: { id: b.id } });
  assert.equal(son.baslik, 'Kullanıcının kararı');
});

test('kilitli kaydı KULLANICI yazabiliyor (aşırı düzeltme yok)', async () => {
  prisma.__reset();
  const b = await belge('ICP', 'Eski');
  await kilitAyarla({ tenantId: T, belgeId: b.id, kilitli: true });
  const yeni = await belgeYaz({ tenantId: T, belgeId: b.id, tur: 'ICP', baslik: 'Yeni', yazan: YAZAR.KULLANICI });
  assert.equal(yeni.baslik, 'Yeni');
});

/* ───────────────── sürüm ───────────────── */

test('güncelleme sürümü artırıyor ve geçmişi yazıyor', async () => {
  prisma.__reset();
  const b = await belge('ICP', 'Birinci');
  await belgeYaz({ tenantId: T, belgeId: b.id, tur: 'ICP', baslik: 'İkinci', degistirenId: 'u1' });
  const son = await prisma.strategyDocument.findFirst({ where: { id: b.id } });
  assert.equal(son.surum, 2);

  const gecmis = await prisma.strategyRevision.findMany({ where: { belgeId: b.id } });
  assert.equal(gecmis.length, 1);
  assert.equal(gecmis[0].baslik, 'Birinci', 'geçmişte ESKİ hâl olmalı');
  assert.equal(gecmis[0].surum, 1);
});

/* ───────────────── bağ yetkisi ───────────────── */

test('⚠️⚠️ MAKİNE onaylı bağ KURAMIYOR, yalnız öneriyor', async () => {
  prisma.__reset();
  const a = await belge('ICP', 'A');
  const b = await belge('ICERIK_SUTUNU', 'B');
  const bag = await bagYaz({ tenantId: T, kaynakId: a.id, hedefId: b.id, yazan: YAZAR.MAKINE });
  assert.equal(bag.durum, 'ONERILEN',
    'model kendi uydurduğu ilişkiyi sonraki turda "kayıtlı gerçek" diye okurdu');
  assert.equal(bag.onaylayanId, null);
});

test('kullanıcının kurduğu bağ doğrudan onaylı', async () => {
  prisma.__reset();
  const a = await belge('ICP', 'A');
  const b = await belge('ICERIK_SUTUNU', 'B');
  const bag = await bagYaz({ tenantId: T, kaynakId: a.id, hedefId: b.id, onaylayanId: 'u1' });
  assert.equal(bag.durum, 'ONAYLI');
  assert.equal(bag.onaylayanId, 'u1');
});

test('öneri onaylanabiliyor, ikinci karar geçmiyor', async () => {
  prisma.__reset();
  const a = await belge('ICP', 'A');
  const b = await belge('KANAL', 'B');
  const bag = await bagYaz({ tenantId: T, kaynakId: a.id, hedefId: b.id, yazan: YAZAR.MAKINE });
  const onayli = await bagKarari({ tenantId: T, bagId: bag.id, onay: true, onaylayanId: 'u1' });
  assert.equal(onayli.durum, 'ONAYLI');
  await assert.rejects(() => bagKarari({ tenantId: T, bagId: bag.id, onay: false }), /karar bekleyen/);
});

/* ───────────────── kapsam ───────────────── */

test('⚠️⚠️ BAŞKA HESABIN kaydına bağ kurulamıyor', async () => {
  prisma.__reset();
  const benim = await belge('ICP', 'Benim');
  const baskasi = await belgeYaz({ tenantId: 't2', tur: 'KANAL', baslik: 'Başkasının' });
  await assert.rejects(
    () => bagYaz({ tenantId: T, kaynakId: benim.id, hedefId: baskasi.id }),
    /bulunamadı/
  );
});

test('⚠️ grafik başka hesabın kayıtlarını göstermiyor', async () => {
  prisma.__reset();
  await belge('ICP', 'Benim');
  await belgeYaz({ tenantId: 't2', tur: 'ICP', baslik: 'Başkasının' });
  const g = await stratejiGrafi({ tenantId: T });
  assert.equal(g.dugumler.length, 1);
  assert.equal(g.dugumler[0].baslik, 'Benim');
});

test('kapsamsız çağrı fırlatıyor', async () => {
  prisma.__reset();
  await assert.rejects(() => stratejiGrafi({}), /tenantId zorunlu/);
  await assert.rejects(() => belgeYaz({ tur: 'ICP', baslik: 'X' }), /kapsamsız/);
});

test('kayıt kendine bağlanamıyor', async () => {
  prisma.__reset();
  const a = await belge('ICP', 'A');
  await assert.rejects(() => bagYaz({ tenantId: T, kaynakId: a.id, hedefId: a.id }), /kendine bağlanamaz/);
});

/* ───────────────── yapısal ───────────────── */

test('⚠️⚠️ C++ motorunun KULLANILMADIĞI ve NEDEN kullanılmadığı yazılı', () => {
  /* Planda "aynı SiteGraph sınıfını çağırırız" denmişti. C++ sınıfı için doğru
     ama dış sözleşme sayfa şeklinde; strateji düğümlerini "sayfa" diye
     göndermek sözleşmeyi yalan yapar ve anlamsız kopya-içerik bulguları
     üretirdi. Karar koda yazılı olmalı, yoksa sonraki okuyan planı doğru
     sanar. */
  const src = readFileSync(path.join(KOK, 'services/strategy/graf.js'), 'utf8');
  assert.ok(src.includes('validateSnapshot'), 'sözleşme farkı yazılmamış');
  assert.ok(/YENİ BİR KİP|yeni bir kip/i.test(src), 'doğru yol yazılmamış');
  assert.ok(!/engineClient|runSiteGraph/.test(src.replace(/\/\*[\s\S]*?\*\//g, '')),
    'motor gerçekten çağrılıyorsa bu not yanlış');
});

test('⚠️ bulgular LLM\'den değil grafiğin matematiğinden çıkıyor', () => {
  const src = readFileSync(path.join(KOK, 'services/strategy/graf.js'), 'utf8');
  const kod = src.replace(/\/\*[\s\S]*?\*\//g, '');
  assert.ok(!/generate\(|llm\//.test(kod), 'bulgu üretimine LLM karışmış: uydurma cümle riski');
});
