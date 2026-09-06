/**
 * `GET /api/v1/edge/govde/:tenantId?sayfa=...` nöbetçileri.
 *
 * ⚠️⚠️ BU UÇ DİĞER EDGE UÇLARINDAN FARKLI BİR SINIFTA. `assets`, `llms-txt`,
 *    `page` hep EKLENEN malzeme veriyor (JSON-LD, meta, içerik bloğu) ve
 *    yanlış olsalar bile sayfayı bozmuyorlar. Buradan dönen her satır var olan
 *    işaretlemenin BİR PARÇASINI DEĞİŞTİRİYOR; yanlış bir satır müşterinin
 *    sayfasını bozar.
 *
 * ⚠️⚠️ SÖZLEŞMENİN İKİ UCU AYRI DEPODA GİBİ: PHP eklentisi bu adresi çekiyor
 *    ve dönen alan adlarını okuyor. Uç ile eklentinin ayrışması SESSİZ bir
 *    arıza üretir (eklenti boş liste alır, sayfa "değişiklik yok" görünür).
 *    En alttaki nöbetçiler iki ucu birbirine bağlıyor.
 */

import { after, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import prisma from '../services/db/prisma.js';
import { createEdgeApiKey } from '../services/edgeApiKeys.js';
import { edgeGovdeHandler } from '../controllers/edgeController.js';
import { connection, cacheConnection } from '../services/queue/connection.js';
import { mockReq, mockRes } from './helpers/http.js';

const KOK = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const T = 'tenant_govde';
const T2 = 'tenant_govde_baska';

const gercekGet = cacheConnection.get.bind(cacheConnection);
const gercekSet = cacheConnection.set.bind(cacheConnection);
let depo = new Map();

beforeEach(() => {
  prisma.__reset();
  depo = new Map();
  cacheConnection.get = async (k) => (depo.has(k) ? depo.get(k) : null);
  cacheConnection.set = async (k, v) => { depo.set(k, v); return 'OK'; };
});

after(() => {
  cacheConnection.get = gercekGet;
  cacheConnection.set = gercekSet;
  connection.disconnect();
  cacheConnection.disconnect();
});

function kur() {
  prisma.__seed('workspace', [
    { id: 'ws-g', name: 'A', plan: 'PRO' },
    { id: 'ws-g2', name: 'B', plan: 'PRO' },
  ]);
  prisma.__seed('tenant', [
    { id: T, name: 'A', url: 'https://a.com', workspaceId: 'ws-g' },
    { id: T2, name: 'B', url: 'https://b.com', workspaceId: 'ws-g2' },
  ]);
}

let sayac = 0;
/** Deftere bir satır yazar. Varsayılanlar "servis edilmeli" hâlinde. */
function satir(ek = {}) {
  sayac += 1;
  return {
    id: `d${sayac}`,
    tenantId: T,
    sayfaUrl: 'https://a.com/hizmet',
    tur: 'GORSEL_LAZY',
    kademe: 1,
    hedef: 'govde',
    kanal: 'WORDPRESS',
    durum: 'ONAYLI',
    oncesi: `<img src="${sayac}.jpg">`,
    sonrasi: `<img src="${sayac}.jpg" loading="lazy">`,
    createdAt: new Date(2026, 8, 1, 0, 0, sayac),
    ...ek,
  };
}

async function iste(rawKey, sayfa, tenantId = T) {
  const req = mockReq({ headers: { 'x-edge-key': rawKey }, params: { tenantId }, query: { sayfa } });
  const res = mockRes();
  await edgeGovdeHandler(req, res);
  return res;
}

/* ───────────────── kimlik ve kapsam ───────────────── */

test('⚠️⚠️ EDGE ANAHTARI OLMADAN LİSTE ALINAMIYOR', async () => {
  kur();
  prisma.__seed('sayfaDegisikligi', [satir()]);
  const req = mockReq({ params: { tenantId: T }, query: { sayfa: 'https://a.com/hizmet' } });
  const res = mockRes();
  await assert.rejects(() => edgeGovdeHandler(req, res));
});

test('⚠️⚠️ BAŞKA KİRACININ ANAHTARIYLA LİSTE ALINAMIYOR (IDOR)', async () => {
  kur();
  prisma.__seed('sayfaDegisikligi', [satir()]);
  const { rawKey } = await createEdgeApiKey(T2, 'wp');
  const req = mockReq({ headers: { 'x-edge-key': rawKey }, params: { tenantId: T }, query: { sayfa: 'https://a.com/hizmet' } });
  const res = mockRes();
  await assert.rejects(() => edgeGovdeHandler(req, res));
});

test('⚠️⚠️ BAŞKA KİRACININ SATIRI SIZMIYOR', async () => {
  kur();
  prisma.__seed('sayfaDegisikligi', [
    satir(),
    /* Aynı sayfa adresi, BAŞKA kiracı: kapsam kırılırsa buradan sızar. */
    satir({ tenantId: T2, oncesi: '<img src="gizli.jpg">', sonrasi: '<img src="gizli.jpg" loading="lazy">' }),
  ]);
  const { rawKey } = await createEdgeApiKey(T, 'wp');
  const res = await iste(rawKey, 'https://a.com/hizmet');
  assert.equal(res.statusCode, 200);
  assert.equal(res.body.degisiklikSayisi, 1);
  assert.ok(!JSON.stringify(res.body).includes('gizli.jpg'), 'başka kiracının içeriği döndü');
});

/* ───────────────── sayfa kapsamı ───────────────── */

test('⚠️⚠️ SAYFA PARAMETRESİ ZORUNLU', async () => {
  /* Sayfasız istek "sitenin tamamı" anlamına gelirdi ve ana sayfada ölçülmüş
     bir değişikliği hiç bakmadığımız bir sayfaya basmak demekti. */
  kur();
  const { rawKey } = await createEdgeApiKey(T, 'wp');
  for (const bos of [undefined, '', '   ']) {
    const req = mockReq({ headers: { 'x-edge-key': rawKey }, params: { tenantId: T }, query: { sayfa: bos } });
    await assert.rejects(() => edgeGovdeHandler(req, mockRes()), /Sayfa adresi zorunlu/);
  }
});

test('⚠️⚠️ BAŞKA SAYFANIN DEĞİŞİKLİĞİ DÖNMÜYOR', async () => {
  kur();
  prisma.__seed('sayfaDegisikligi', [
    satir({ sayfaUrl: 'https://a.com/hizmet' }),
    satir({ sayfaUrl: 'https://a.com/iletisim', oncesi: '<img src="x.jpg">', sonrasi: '<img src="x.jpg" loading="lazy">' }),
  ]);
  const { rawKey } = await createEdgeApiKey(T, 'wp');
  const res = await iste(rawKey, 'https://a.com/hizmet');
  assert.equal(res.body.degisiklikSayisi, 1);
  assert.ok(!JSON.stringify(res.body).includes('x.jpg'));
});

/* ───────────────── hangi satırlar servis ediliyor ───────────────── */

test('⚠️⚠️ ÖNERİ SERVİS EDİLMİYOR (kimsenin karar vermediği değişiklik basılmaz)', async () => {
  kur();
  prisma.__seed('sayfaDegisikligi', [satir({ durum: 'ONERILDI' })]);
  const { rawKey } = await createEdgeApiKey(T, 'wp');
  const res = await iste(rawKey, 'https://a.com/hizmet');
  assert.equal(res.body.degisiklikSayisi, 0, 'karar verilmemiş bir değişiklik canlıya basılıyor');
});

test('⚠️⚠️ GERİ ALINAN / REDDEDİLEN / BAŞARISIZ SERVİS EDİLMİYOR', async () => {
  kur();
  for (const durum of ['GERI_ALINDI', 'REDDEDILDI', 'BASARISIZ']) {
    prisma.__reset();
    kur();
    prisma.__seed('sayfaDegisikligi', [satir({ durum })]);
    const { rawKey } = await createEdgeApiKey(T, 'wp');
    depo = new Map();
    const res = await iste(rawKey, 'https://a.com/hizmet');
    assert.equal(res.body.degisiklikSayisi, 0, `${durum} durumundaki satır hâlâ servis ediliyor`);
  }
});

test('⚠️⚠️ HÂLÂ İSTENEN DEĞİŞİKLİK HER İSTEKTE GERİ VERİLİYOR', async () => {
  /* Çekme kanalında bir satırı listeden çıkarmak, onu sayfadan KALDIRMAK
     demek. Yalnız "yeni olanları" vermek, önceki değişikliklerin bir sonraki
     sayfa üretiminde sessizce kaybolması olurdu. */
  kur();
  prisma.__seed('sayfaDegisikligi', [
    satir({ durum: 'UYGULANDI' }),
    satir({ durum: 'DOGRULANDI' }),
    satir({ durum: 'ONAYLI' }),
  ]);
  const { rawKey } = await createEdgeApiKey(T, 'wp');
  const res = await iste(rawKey, 'https://a.com/hizmet');
  assert.equal(res.body.degisiklikSayisi, 3);
});

test('⚠️⚠️ BAŞ BÖLÜMÜ (`head`) BU UÇTAN GİTMİYOR', async () => {
  /* `head` yazımı eklentinin kendi `wp_head` yolundan gidiyor; iki yoldan
     birden yazmak aynı etiketi iki kez basardı. */
  kur();
  prisma.__seed('sayfaDegisikligi', [satir({ hedef: 'head', tur: 'PRECONNECT', kademe: 0 })]);
  const { rawKey } = await createEdgeApiKey(T, 'wp');
  const res = await iste(rawKey, 'https://a.com/hizmet');
  assert.equal(res.body.degisiklikSayisi, 0);
});

test('⚠️⚠️ EDGE KANALI İÇİN ÜRETİLMİŞ SATIR WORDPRESS`E VERİLMİYOR', async () => {
  /* İki kanalın yeniden yazma mekaniği farklı ve EDGE satırının `oncesi`
     alanı Worker'ın gördüğü ham HTML'e göre çıkarıldı. */
  kur();
  prisma.__seed('sayfaDegisikligi', [satir({ kanal: 'EDGE' })]);
  const { rawKey } = await createEdgeApiKey(T, 'wp');
  const res = await iste(rawKey, 'https://a.com/hizmet');
  assert.equal(res.body.degisiklikSayisi, 0);
});

test('⚠️⚠️ EKSİK ALANLI SATIR GÖNDERİLMİYOR AMA SAYILIYOR', async () => {
  /* Eklentide zaten uygulanamaz; listeye koymak "gönderdik" saymak olurdu.
     Sessizce düşürmek ise defterdeki bir satırın canlıya hiç çıkmadığını
     görünmez yapardı. */
  kur();
  prisma.__seed('sayfaDegisikligi', [
    satir(),
    satir({ oncesi: null }),
    satir({ sonrasi: '' }),
  ]);
  const { rawKey } = await createEdgeApiKey(T, 'wp');
  const res = await iste(rawKey, 'https://a.com/hizmet');
  assert.equal(res.body.degisiklikSayisi, 1);
  assert.equal(res.body.elenen, 2, 'elenen satır sayısı gizleniyor');
});

test('⚠️⚠️ SIRA ESKİDEN YENİYE (üst üste binen değişiklikler)', async () => {
  /* İkinci bir değişikliğin `oncesi` alanı, birincisi uygulandıktan SONRAKİ
     metne göre çıkarılmış olabilir; ters sırada uygulamak ikincisini
     eşleşmez hâle getirirdi. */
  kur();
  prisma.__seed('sayfaDegisikligi', [
    satir({ id: 'sonra', createdAt: new Date(2026, 8, 2) }),
    satir({ id: 'once', createdAt: new Date(2026, 8, 1) }),
  ]);
  const { rawKey } = await createEdgeApiKey(T, 'wp');
  const res = await iste(rawKey, 'https://a.com/hizmet');
  assert.deepEqual(res.body.degisiklikler.map((d) => d.id), ['once', 'sonra']);
});

/* ───────────────── adres normalleştirme ───────────────── */

test('⚠️⚠️ www VE SONDAKİ EĞİK ÇİZGİ AYNI SAYFAYI BULUYOR', () => {
  /* Eklenti sayfayı `https://www.a.com/hizmet/` diye bildirirken defterde
     `https://a.com/hizmet` yazıyor olabiliyor. Ham metin eşleştirmek bu
     farkların her birinde SESSİZ sıfır sonuç veriyordu: değişiklik
     uygulanmıyor ve hiçbir yerde uyarı çıkmıyor. */
  kur();
  const s = satir({ sayfaUrl: 'https://a.com/hizmet', sayfaUrlKey: 'a.com/hizmet' });
  prisma.__seed('sayfaDegisikligi', [s]);
  return (async () => {
    const { rawKey } = await createEdgeApiKey(T, 'wp');
    for (const varyant of [
      'https://www.a.com/hizmet',
      'https://a.com/hizmet/',
      'https://www.a.com/hizmet/',
    ]) {
      depo = new Map();
      const res = await iste(rawKey, varyant);
      assert.equal(res.body.degisiklikSayisi, 1, `${varyant}: sayfa bulunamadı`);
    }
  })();
});

test('⚠️ BAŞKA bir sayfa normalleştirmeyle de karışmıyor', () => {
  kur();
  prisma.__seed('sayfaDegisikligi', [
    satir({ sayfaUrl: 'https://a.com/hizmet', sayfaUrlKey: 'a.com/hizmet' }),
    satir({ sayfaUrl: 'https://a.com/hizmetler', sayfaUrlKey: 'a.com/hizmetler', oncesi: '<img src="z.jpg">', sonrasi: '<img src="z.jpg" loading="lazy">' }),
  ]);
  return (async () => {
    const { rawKey } = await createEdgeApiKey(T, 'wp');
    const res = await iste(rawKey, 'https://www.a.com/hizmet/');
    assert.equal(res.body.degisiklikSayisi, 1);
    assert.ok(!JSON.stringify(res.body).includes('z.jpg'), 'komşu sayfanın satırı sızdı');
  })();
});

test('⚠️⚠️ ÖNBELLEK ANAHTARI İLE SORGU AYNI ÖLÇÜYÜ KULLANIYOR', () => {
  /* Ayrışıklarsa `https://www.x.com/a/` ile `https://x.com/a` AYNI önbellek
     girdisini paylaşıp FARKLI doğru yanıtlara sahip olur. */
  const kod = readFileSync(path.join(KOK, 'controllers/edgeController.js'), 'utf8');
  const bas = kod.indexOf('export async function edgeGovdeHandler');
  const govde = kod.slice(bas, kod.indexOf('\n}', bas));
  assert.match(govde, /const sayfaAnahtari = canonicalUrlKey\(sayfa\);/, 'anahtar bir kez hesaplanmıyor');
  assert.match(govde, /edge:govde:\$\{tenantId\}:\$\{sayfaAnahtari\}/, 'önbellek anahtarı ayrı ölçü kullanıyor');
  assert.match(govde, /sayfaUrlKey: sayfaAnahtari/, 'sorgu normalleştirilmiş anahtarı kullanmıyor');
});

/* ───────────────── eklenti ile sözleşme ───────────────── */

test('⚠️⚠️ EKLENTİNİN ÇEKTİĞİ ADRES GERÇEKTEN BAĞLI', async () => {
  /* Bu depoda dört kez yakalanan hata sınıfı: kod pakette var ama çağrılmıyor.
     Burada tersi mümkün: eklenti var olmayan bir adrese gider ve hata yolu boş
     liste döndürdüğü için hiçbir yerde görünmez. */
  const eklenti = readFileSync(path.join(KOK, 'wp-plugin/geo-saas-injector/includes/govde-yazici.php'), 'utf8');
  const m = eklenti.match(/'\/api\/v1\/edge\/([a-z]+)\/'/);
  assert.ok(m, 'eklentinin çektiği adres okunamadı');

  const rota = readFileSync(path.join(KOK, 'routes/edge.js'), 'utf8');
  assert.ok(rota.includes(`router.get('/${m[1]}/:tenantId'`), `eklenti /${m[1]} çekiyor ama böyle bir rota yok`);

  const sunucu = readFileSync(path.join(KOK, 'server.js'), 'utf8');
  assert.match(sunucu, /app\.use\('\/api\/v1\/edge', edgeRouter\)/, 'edge router /api/v1/edge altına bağlı değil');
});

test('⚠️⚠️ ALAN ADLARI EKLENTİNİN OKUDUĞUYLA AYNI', async () => {
  /* Ayrışırsa eklenti boş liste alır ve sayfa "değişiklik yok" görünür. */
  kur();
  prisma.__seed('sayfaDegisikligi', [satir()]);
  const { rawKey } = await createEdgeApiKey(T, 'wp');
  const res = await iste(rawKey, 'https://a.com/hizmet');

  const eklenti = readFileSync(path.join(KOK, 'wp-plugin/geo-saas-injector/includes/govde-yazici.php'), 'utf8');
  assert.ok(eklenti.includes("isset($govde['degisiklikler'])"), 'eklenti başka bir kök alan okuyor');
  assert.ok(Array.isArray(res.body.degisiklikler), 'uç `degisiklikler` dizisi döndürmüyor');

  for (const alan of ['id', 'oncesi', 'sonrasi']) {
    assert.ok(eklenti.includes(`$degisiklik['${alan}']`) || eklenti.includes(`$d['${alan}']`),
      `eklenti \`${alan}\` alanını okumuyor`);
    assert.ok(alan in res.body.degisiklikler[0], `uç \`${alan}\` alanını göndermiyor`);
  }
});

test('⚠️ eklentinin gönderdiği sorgu parametresi ile ucun okuduğu aynı', async () => {
  const eklenti = readFileSync(path.join(KOK, 'wp-plugin/geo-saas-injector/includes/govde-yazici.php'), 'utf8');
  const m = eklenti.match(/add_query_arg\('([a-z]+)'/);
  assert.ok(m, 'eklenti sorgu parametresi okunamadı');
  const kontrolor = readFileSync(path.join(KOK, 'controllers/edgeController.js'), 'utf8');
  const bas = kontrolor.indexOf('export async function edgeGovdeHandler');
  assert.ok(kontrolor.slice(bas, bas + 900).includes(`req.query.${m[1]}`),
    `eklenti \`${m[1]}\` gönderiyor ama uç onu okumuyor`);
});
