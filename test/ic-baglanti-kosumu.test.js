/**
 * İÇ BAĞLANTI ÇAĞRI KATMANI nöbetçileri.
 *
 * ⚠️⚠️ NEDEN VAR. `services/coding/govde.js` ve `icBaglanti.js` yazıldı, test
 *    edildi, mutasyondan geçti; ama HİÇBİR YERDEN ÇAĞRILMIYORDU. Bu depoda
 *    dokuz kez yakalanan sınıf: kod pakette var ama çağrılmıyor, yani müşteri
 *    için ürün yok. Bu dosya zincirin kurulu kaldığını kilitliyor.
 *
 * ⚠️⚠️ EN ÖNEMLİ İDDİA: bu katman HİÇBİR ŞEY UYGULAMIYOR. Yazdığı her satır
 *    `ONERILDI`; uygulama ayrı bir karar ve kademe 2'de insan onayı istiyor.
 */

import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import prisma from '../services/db/prisma.js';
import {
  icBaglantiOner, firsatlariOku, sayfayaGore, SEBEP, EN_FAZLA_SAYFA,
} from '../services/coding/icBaglantiKosumu.js';
import { DURUM } from '../services/coding/degisiklik.js';

const KOK = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const T = 't-icb';

const SAYFA_HTML = `<!doctype html><html lang="tr"><head><title>Çatı Yalıtımı</title></head>`
  + `<body><main><h1>Çatı Yalıtımı</h1>`
  + `<p>Binalarda mantolama uygulaması ısı kaybını azaltır ve fatura düşer. `
  + `Ekibimiz bu işi on yıldır yapıyor ve her projede ölçüm yapıyor.</p>`
  + `</main></body></html>`;

beforeEach(async () => {
  prisma.__reset();
  await prisma.tenant.create({ data: { id: T, name: 'Lagant', url: 'https://lagant.com', industryKeywords: [] } });
});

async function belgeler() {
  await prisma.contentDocument.create({
    data: {
      id: 'doc-kaynak', tenantId: T, canonicalUrl: 'https://lagant.com/cati-yalitimi',
      canonicalUrlKey: 'lagant.com/cati-yalitimi', title: 'Çatı Yalıtımı', isActive: true,
    },
  });
  await prisma.contentDocument.create({
    data: {
      id: 'doc-hedef', tenantId: T, canonicalUrl: 'https://lagant.com/mantolama',
      canonicalUrlKey: 'lagant.com/mantolama', title: 'Mantolama', isActive: true,
    },
  });
}

async function kosum(metrics) {
  await prisma.analysisRun.create({
    data: { id: 'run1', tenantId: T, scope: 'SITE', engine: 'site-graph', state: 'COMPLETED', metrics, completedAt: new Date(2026, 8, 5) },
  });
}

const FIRSAT = {
  fromDocumentId: 'doc-kaynak',
  toDocumentId: 'doc-hedef',
  priority: 0.8,
  topicSimilarity: 0.7,
  sharedTopicIds: ['yalitim'],
};

/* ───────────────── ölçemedik ≠ yok ───────────────── */

test('⚠️⚠️ HİÇ TARAMA YOKKEN "FIRSAT YOK" DENMİYOR', async () => {
  await belgeler();
  const r = await icBaglantiOner({ tenantId: T, htmlGetir: async () => SAYFA_HTML });
  assert.equal(r.olculdu, false);
  assert.equal(r.sebep, SEBEP.TARAMA_YOK);
  assert.equal(r.uretilen, 0);
});

test('⚠️⚠️ BAĞLANTI VERİSİ OLMAYAN TARAMA "FIRSAT YOK" DEĞİL', async () => {
  /* `siteGraphService` kenarsız grafikte bu alanı `null` yazıyor, çünkü
     "zaten bağlı" süzgeci hiç uygulanamıyor ve her çift sahte fırsat olurdu. */
  await belgeler();
  await kosum({ internalLinkOpportunities: null });
  const r = await icBaglantiOner({ tenantId: T, htmlGetir: async () => SAYFA_HTML });
  assert.equal(r.olculdu, false);
  assert.equal(r.sebep, SEBEP.BAGLANTI_VERISI_YOK);
});

test('⚠️ ölçüldü ve gerçekten fırsat yok: AYRI sebep', async () => {
  await belgeler();
  await kosum({ internalLinkOpportunities: [] });
  const r = await firsatlariOku(T);
  assert.equal(r.olculdu, true, 'ölçülmüş boş sonuç "ölçemedik" sayılıyor');
  assert.equal(r.sebep, SEBEP.FIRSAT_YOK);
});

test('⚠️⚠️ SAYFA ÇEKİLEMEDİĞİNDE "OPTİMİZE" SAYILMIYOR', async () => {
  await belgeler();
  await kosum({ internalLinkOpportunities: [FIRSAT] });
  const r = await icBaglantiOner({ tenantId: T, htmlGetir: async () => null });
  assert.equal(r.uretilen, 0);
  assert.equal(r.sayfalar[0].durum, 'SAYFA_ALINAMADI', 'erişilemeyen sayfa ölçülmüş gibi kaydedildi');
});

/* ───────────────── üretim ve defter ───────────────── */

test('⚠️⚠️ ÜRETİLEN ÖNERİ DEFTERE `ONERILDI` OLARAK YAZILIYOR', async () => {
  await belgeler();
  await kosum({ internalLinkOpportunities: [FIRSAT] });
  const r = await icBaglantiOner({ tenantId: T, htmlGetir: async () => SAYFA_HTML });

  assert.equal(r.olculdu, true);
  assert.ok(r.yazilan >= 1, `deftere hiçbir şey yazılmadı (üretilen: ${r.uretilen})`);

  const satirlar = await prisma.sayfaDegisikligi.findMany({ where: { tenantId: T } });
  assert.equal(satirlar.length, r.yazilan);
  for (const s of satirlar) {
    assert.equal(s.durum, DURUM.ONERILDI, 'öneri katmanı bir satırı uygulanmış yazmış');
    assert.equal(s.onaylayanId, null, 'öneri katmanı onay damgası basmış');
    assert.equal(s.uygulananAn, null);
    assert.equal(s.tur, 'IC_BAGLANTI');
    assert.equal(s.kademe, 0);
    assert.equal(s.hedef, 'govde');
    assert.ok(s.oncesi && s.sonrasi, 'geri alınamayan satır yazılmış');
    assert.ok(s.gerekce && s.gerekce.length > 20, 'gerekçe yazılmamış');
  }
});

test('⚠️⚠️ AYNI KOŞUM İKİ KEZ ÇALIŞINCA İKİNCİ KAYIT AÇILMIYOR', async () => {
  /* Kuyruk işleri yeniden deneniyor; aynı öneri panelde iki kez görünmemeli. */
  await belgeler();
  await kosum({ internalLinkOpportunities: [FIRSAT] });
  await icBaglantiOner({ tenantId: T, htmlGetir: async () => SAYFA_HTML });
  const ilk = await prisma.sayfaDegisikligi.count({ where: { tenantId: T } });
  await icBaglantiOner({ tenantId: T, htmlGetir: async () => SAYFA_HTML });
  const ikinci = await prisma.sayfaDegisikligi.count({ where: { tenantId: T } });
  assert.equal(ikinci, ilk, 'ikinci koşum aynı öneriyi tekrar yazdı');
});

test('⚠️ kanal çağırandan geliyor, tahmin edilmiyor', async () => {
  await belgeler();
  await kosum({ internalLinkOpportunities: [FIRSAT] });
  await icBaglantiOner({ tenantId: T, kanal: 'EDGE', htmlGetir: async () => SAYFA_HTML });
  const s = await prisma.sayfaDegisikligi.findFirst({ where: { tenantId: T } });
  assert.equal(s.kanal, 'EDGE');
});

test('⚠️⚠️ HAM EŞLEŞMESİ ÇIKARILAMAYAN SATIR DEFTERE YAZILMIYOR', async () => {
  /* ⚠️ Bu nöbetçi bir MUTASYON KAÇAĞINDAN doğdu. WordPress kanalı tam metin
     eşleştiriyor; ham parçası olmayan bir satır orada ASLA uygulanamaz.
     Deftere yazmak, uygulanmayacak bir işi bekleyen iş gibi göstermek ve
     kullanıcıyı sonsuza kadar "uygula" düğmesine baktırmak olurdu. */
  await belgeler();
  await kosum({ internalLinkOpportunities: [FIRSAT] });

  /* Üretecin çıktısını taklit eden bir kaynak: biri ham eşleşmeli, biri değil. */
  const sahteUretec = () => ({
    degisiklikler: [
      {
        tur: 'IC_BAGLANTI', hedef: 'govde', secici: 'main > p', hamEslesme: true,
        oncesi: 'mantolama', sonrasi: '<a href="/mantolama">mantolama</a>',
        gerekce: 'Site yapısı ölçümü bu sayfadan hedefe bağlantı fırsatı buldu.',
      },
      {
        tur: 'IC_BAGLANTI', hedef: 'govde', secici: 'main > h1', hamEslesme: false,
        hamSebep: 'BENZERSIZ_DEGIL',
        oncesi: 'yalıtım', sonrasi: '<a href="/yalitim">yalıtım</a>',
        gerekce: 'Ham eşleşme çıkarılamadı.',
      },
    ],
    atlanan: [],
    sayac: {},
  });

  const r = await icBaglantiOner({
    tenantId: T,
    htmlGetir: async () => SAYFA_HTML,
    uretecFn: sahteUretec,
  });
  const satirlar = await prisma.sayfaDegisikligi.findMany({ where: { tenantId: T } });
  assert.equal(satirlar.length, 1, 'ham eşleşmesi olmayan satır da deftere yazıldı');
  assert.equal(satirlar[0].secici, 'main > p');
  assert.ok(r.atlanan >= 1, 'atlanan satır sayılmıyor');
});

/* ───────────────── sıra ve tavan ───────────────── */

test('⚠️⚠️ TAVAN RASTGELE DEĞİL, ÖNCELİĞE GÖRE KESİYOR', async () => {
  /* Sırasız bırakmak, tavanın en değersiz fırsatları seçmesi demekti. */
  const firsatlar = [
    { fromDocumentId: 'a', toDocumentId: 'z', priority: 0.1 },
    { fromDocumentId: 'b', toDocumentId: 'z', priority: 0.9 },
    { fromDocumentId: 'c', toDocumentId: 'z', priority: 0.5 },
  ];
  const g = sayfayaGore(firsatlar, { enFazlaSayfa: 2 });
  assert.deepEqual([...g.keys()], ['b', 'c'], 'tavan en yüksek öncelikli sayfaları tutmadı');
});

test('⚠️ kaynak kimliği olmayan fırsat sessizce sayfa açmıyor', () => {
  const g = sayfayaGore([{ toDocumentId: 'z', priority: 1 }, FIRSAT]);
  assert.deepEqual([...g.keys()], ['doc-kaynak']);
});

test('⚠️ sayfa tavanı sabit ve makul', () => {
  assert.ok(EN_FAZLA_SAYFA > 0 && EN_FAZLA_SAYFA <= 50,
    `tek koşumda ${EN_FAZLA_SAYFA} sayfa çekmek müşterinin sitesini döver`);
});

/* ───────────────── zincir gerçekten kurulu ───────────────── */

const kaynak = (p) => readFileSync(path.join(KOK, p), 'utf8');

test('⚠️⚠️ ZİNCİR KURULU: uç -> koşum -> üreteç -> defter', () => {
  /* Halkalardan biri kopunca özellik sessizce yok olur ve testler yeşil kalır. */
  const kosumKodu = kaynak('services/coding/icBaglantiKosumu.js');
  assert.match(kosumKodu, /from '\.\/icBaglanti\.js'/, 'üreteç çağrılmıyor');
  assert.match(kosumKodu, /from '\.\/degisiklik\.js'/, 'defter çağrılmıyor');

  const kontrolor = kaynak('controllers/kodDegisikligiController.js');
  assert.match(kontrolor, /icBaglantiOner/, 'controller koşumu çağırmıyor');

  const rota = kaynak('routes/kodDegisikligi.js');
  assert.match(rota, /router\.post\('\/:tenantId\/oner\/ic-baglanti'/, 'uç bağlı değil');

  const sunucu = kaynak('server.js');
  assert.match(sunucu, /app\.use\('\/api\/v1\/kod-degisikligi', kodDegisikligiRouter\)/, 'router mount edilmemiş');
});

test('⚠️⚠️ ÖNERİ UCU `:degisiklikId` DESENİNDEN ÖNCE TANIMLI', () => {
  /* Sonra tanımlansaydı `/oner/ic-baglanti` yolu `/:degisiklikId/uygula`
     desenine düşerdi ve "oner" bir değişiklik kimliği sanılırdı. */
  const rota = kaynak('routes/kodDegisikligi.js');
  const oner = rota.indexOf("router.post('/:tenantId/oner/ic-baglanti'");
  const kimlikli = rota.indexOf("router.post('/:tenantId/:degisiklikId/");
  assert.ok(oner > -1 && kimlikli > -1);
  assert.ok(oner < kimlikli, 'öneri ucu kimlik deseninden sonra tanımlı; yol yakalanmaz');
});

test('⚠️⚠️ BU KATMANIN UYGULAMA YETKİSİ YOK', () => {
  /* Öneri üreten bir modülün uygulama yolu açması, insan onayı kapısını
     baypas eden en kısa yol olurdu. */
  const kod = kaynak('services/coding/icBaglantiKosumu.js')
    .replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
  for (const yasak of ['topluUygula', 'durumGecir', 'topluOnayla', 'geriAl', 'UYGULANDI', 'ONAYLI']) {
    assert.ok(!kod.includes(yasak), `öneri katmanı uygulama/onay yolu açmış (${yasak})`);
  }
});

test('⚠️⚠️ YENİ ÖLÇÜM TETİKLENMİYOR (ücretli/uzun iş başlatmıyor)', () => {
  const kod = kaynak('services/coding/icBaglantiKosumu.js')
    .replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
  for (const yasak of ['enqueue', 'analyzeSite', 'runSiteGraph', 'crawlTenantSite', 'generate(']) {
    assert.ok(!kod.includes(yasak), `öneri katmanı yeni ölçüm tetikliyor (${yasak})`);
  }
});

test('⚠️ ikinci bir sayfa çekici kurulmadı (SSRF koruması tek yerde)', () => {
  const kod = kaynak('services/coding/icBaglantiKosumu.js');
  assert.match(kod, /from '\.\.\/ssrfGuard\.js'/, 'SSRF korumalı çekici kullanılmıyor');
  const govde = kod.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
  for (const yasak of ['axios.get', 'fetch(', 'http.get', 'https.get']) {
    assert.ok(!govde.includes(yasak), `ikinci bir çekici var: ${yasak}`);
  }
});
