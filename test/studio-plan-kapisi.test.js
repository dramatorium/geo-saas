/**
 * STUDIO PLAN KAPISI — panelin gizlemesi kapı DEĞİLDİR.
 *
 * ⚠️⚠️ NEDEN VAR (2026-08-22 ikinci tur denetimi). `routes/studio.js`teki 33
 *    rotanın YALNIZ BİRİNDE plan kapısı vardı. Panel Studio ekranını FREE ve
 *    `seo-danismanlik` paketlerinde gizliyor ve panelin kendi yorumu şöyle
 *    diyor: "BU BİR GÜVENLİK KAPISI DEĞİL, GÖRÜNÜM KARARI. Asıl kapı sunucuda
 *    (`requirePlanFeature`)." O cümle `content`, `setup` ve `competitors` için
 *    doğruydu, STUDIO için DEĞİLDİ.
 *    Ölçüldü: `seo-danismanlik` müşterisi (₺10.000/ay, `injector:false`)
 *    geçerli bir JWT ile keşif, analiz, revizyon, hedef ve TESLİM uçlarının
 *    hepsini çağırabiliyordu. "Yapısal sinyal deploy" iki paket arasındaki
 *    ₺5.000'lik farkın satılan gerekçesi.
 *
 * ⚠️ ROUTER IMPORT EDİLMİYOR, kaynak metni okunuyor: `routes/*.js` import etmek
 *    controller → service zinciriyle Redis bağlantısı açtırıyor ve süit
 *    hermetik (bkz. test/setup.js). Kardeş nöbetçi `tenant-route-guard` da
 *    aynı gerekçeyle metin okuyor.
 */
import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import prisma from '../services/db/prisma.js';
import { requirePlanFeature } from '../middleware/planAccess.js';
import { mockReq, mockRes, runMiddleware } from './helpers/http.js';

const KOK = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const KAYNAK = readFileSync(path.join(KOK, 'routes/studio.js'), 'utf8');

/**
 * `router.<fiil>('<yol>', ...)` çağrılarını çıkarır (yorumlar hariç).
 *
 * ⚠️⚠️ ÇOK SATIRLI ROTA DESTEKLENİYOR (09-05 düzeltmesi). Önceki ayrıştırıcı
 *    tek satır varsayıyordu ve çok satırlı bir rota eklenince `match` `null`
 *    dönüp nöbetçi TypeError ile çöküyordu. Çökme en azından sesliydi ama
 *    ayrıştırıcının kırılganlığı gerçek bir risk: uzun bir rota satırı
 *    biçimlendirici tarafından bölünse aynı şey olurdu. Artık çağrının tamamı
 *    dengeli parantezle kesiliyor (aynı desen `tenant-route-guard`da da var).
 */
function rotalar() {
  const bulgular = [];
  const re = /\brouter\.(get|post|put|patch|delete)\s*\(/g;
  let m;
  while ((m = re.exec(KAYNAK))) {
    let derinlik = 1;
    let i = re.lastIndex;
    while (i < KAYNAK.length && derinlik > 0) {
      const c = KAYNAK[i];
      if (c === '(') derinlik += 1;
      else if (c === ')') derinlik -= 1;
      i += 1;
    }
    const govde = KAYNAK.slice(re.lastIndex, i - 1);
    const yol = govde.match(/^\s*'([^']+)'/);
    /* ⚠️ Yolu okunamayan bir rota SESSİZCE ATLANMIYOR: atlamak, plan kapısı
       taşımayan bir ucun nöbetçiden görünmez olması demek. */
    assert.ok(yol, `rota yolu ayrıştırılamadı: ${govde.slice(0, 80)}`);
    bulgular.push({ fiil: m[1].toUpperCase(), yol: yol[1], satir: govde.replace(/\s+/g, ' ') });
  }
  return bulgular;
}

/**
 * Plan kapısı ZORUNLU uçlar.
 *
 * ⚠️ İki ölçüt: (a) müşterinin sitesine ya da dış dünyaya YAZIYOR/ULAŞIYOR,
 *    (b) gerçek altyapı maliyeti yakıyor (dış çekim, headless render, LLM).
 *    Okuma uçları BİLEREK dışarıda: paketi düşen müşteri eski dağıtımlarını ve
 *    kurulumlarını GÖREBİLMELİ (güvenlik hijyeni; aynı gerekçe `routes/edge.js`
 *    içinde anahtar listeleme/iptal için de yazılı).
 */
const KAPI_ZORUNLU = [
  'POST /:tenantId/documents',
  'POST /:tenantId/documents/:documentId/analyze',
  'POST /:tenantId/discover',
  'POST /:tenantId/discover-sitemap',
  'POST /:tenantId/site-graph',
  'POST /:tenantId/targets',
  'POST /:tenantId/revisions/:revisionId/preview',
  'POST /:tenantId/revisions/:revisionId/deliver',
  'POST /:tenantId/deployments/:deploymentId/verify',
  'POST /:tenantId/deployments/:deploymentId/measure-impact',
  'POST /:tenantId/deployments/:deploymentId/rollback',
  'POST /:tenantId/installations',
  /* ⚠️⚠️ `DELETE /:tenantId/installations/:installationId` BU LİSTEDEN
     ÇIKARILDI (2026-08-28). Kapı oradayken paketi düşen müşteri kurulumunu
     LİSTELEYEBİLİYOR ama sızmış olabilecek paylaşılan sırrı İPTAL EDEMİYOR,
     403 PLAN_UPGRADE_REQUIRED alıyordu.
     ⚠️ Ölçüt `routes/studio.js`in kendi kuralı: kapı YAZAN ve ALTYAPI
        HARCAYAN uçlarda. İptal ikisi de değil, erişimi AZALTIYOR.
     ⚠️ Kardeş yüzey bunu zaten böyle yapıyor: `routes/edge.js` anahtar
        silmede plan kapısı taşımıyor ve gerekçesi orada "güvenlik hijyeni"
        diye yazılı. İki yüzeyin ayrışması kusurdu.
     ⚠️ Uç KAPISIZ DEĞİL: `authenticate` + `tenantAccess` (sahiplik) +
        `tenantWriteLimiter` duruyor. Aşağıda ayrı bir test bunu kolluyor. */
];

test('⚠️⚠️ TESLİM ve ALTYAPI uçlarının hepsi plan kapısı taşıyor', () => {
  const bulunan = new Map(rotalar().map((r) => [`${r.fiil} ${r.yol}`, r.satir]));
  const kapisiz = [];
  for (const anahtar of KAPI_ZORUNLU) {
    const satir = bulunan.get(anahtar);
    assert.ok(satir, `rota bulunamadı (yeniden adlandırıldı mı?): ${anahtar}`);
    /* Kapı ya doğrudan `requirePlanFeature(...)` ya da ondan türetilmiş takma
       ad olabilir; ikisini de kabul et, yoksa nöbetçi ilk yeniden düzenlemede
       sahte alarm verir. */
    if (!/requirePlanFeature\(|injectorGerekli/.test(satir)) kapisiz.push(anahtar);
  }
  assert.deepEqual(kapisiz, [],
    `Plan kapısı olmayan Studio yazma/altyapı ucu var:\n  ${kapisiz.join('\n  ')}\n`
    + 'Panelde gizlemek kapı DEĞİLDİR: geçerli JWT ile doğrudan çağrılabilir.');
});

test('⚠️⚠️ kurulum İPTALİ plan kapısı taşımıyor, sahiplik ve limit taşıyor', () => {
  /* Bu testin ikinci yarısı birincisi kadar önemli: kapıyı kaldırırken
     sahipliği de düşürmek, plan deliğini IDOR deliğine çevirirdi. */
  const satir = new Map(rotalar().map((r) => [`${r.fiil} ${r.yol}`, r.satir]))
    .get('DELETE /:tenantId/installations/:installationId');
  assert.ok(satir, 'kurulum iptal rotası bulunamadı');
  assert.doesNotMatch(
    satir,
    /requirePlanFeature\(|injectorGerekli/,
    'iptal ucuna plan kapısı geri konmuş: paketi düşen müşteri sızmış sırrı iptal edemez',
  );
  assert.match(satir, /tenantAccess|requireTenantAccess\(/, 'iptal ucunda sahiplik doğrulaması yok (IDOR)');
  assert.match(satir, /tenantWriteLimiter/, 'iptal ucunda yazma limiti yok');
});

test('⚠️ ai-draft kapısı korunuyor (içerik taslağı ayrı limit)', () => {
  const satir = new Map(rotalar().map((r) => [`${r.fiil} ${r.yol}`, r.satir]))
    .get('POST /:tenantId/documents/:documentId/ai-draft');
  assert.ok(satir, 'ai-draft rotası bulunamadı');
  assert.match(satir, /requirePlanFeature\('contentDrafts'\)/,
    'içerik taslağı kapısı kaldırılmış: LLM maliyeti limitsiz kalır');
});

test('OKUMA uçları kapısız kalıyor (aşırı düzeltme yok)', () => {
  /* Paketi düşen müşteri eski kayıtlarını görebilmeli; kapatmak, ödediği
     dönemde ürettiği veriyi ondan saklamak olurdu. */
  const okuma = rotalar().filter((r) => r.fiil === 'GET');
  assert.ok(okuma.length >= 8, 'okuma ucu sayısı beklenenden az; dosya değişmiş olabilir');
  const kapali = okuma.filter((r) => /injectorGerekli/.test(r.satir)).map((r) => r.yol);
  assert.deepEqual(kapali, [],
    `okuma ucuna plan kapısı konmuş: ${kapali.join(', ')} (müşteri kendi geçmişini göremez)`);
});

/* ────────────────────────────────────────────────────────────────────────
   TAKMA ADIN ÇÖZÜMÜ

   ⚠️⚠️ NEDEN EKLENDİ (2026-08-28 mutasyon kampanyası). Yukarıdaki nöbetçiler
      rota satırında `injectorGerekli` ADINI metin olarak arıyor, o adın HANGİ
      özelliğe çözüldüğünü hiç sormuyordu. Ölçülen mutasyon:
        routes/studio.js:94
        -const injectorGerekli = requirePlanFeature('injector');
        +const injectorGerekli = requirePlanFeature('aiVisibility');
      Süit 3246/3246 YEŞİL kaldı. Oysa FREE'de `injector:false` ama
      `aiVisibility:true`, ve `seo-danismanlik` (₺10.000/ay) de kendi
      `limitler` övergüsünde `injector:false` taşıyor: tek satır 12 Studio
      yazma/altyapı ucunu hem FREE hesaplara hem SEO Paketi müşterilerine
      açıyordu. `controllers/studioController.js` içinde İKİNCİ bir injector
      doğrulaması YOK, tek kapı bu satır.
   ──────────────────────────────────────────────────────────────────────── */

/**
 * `const <ad> = requirePlanFeature('<ozellik>')` satırından özelliği çıkarır.
 * ⚠️ Router import EDİLMİYOR (dosya başındaki gerekçe), kaynak metni okunuyor.
 */
function takmaAdinOzelligi(ad) {
  const m = KAYNAK.match(new RegExp(`const\\s+${ad}\\s*=\\s*requirePlanFeature\\(\\s*'([^']+)'`));
  return m ? m[1] : null;
}

test('⚠️⚠️ `injectorGerekli` GERÇEKTEN injector özelliğine çözülüyor', () => {
  assert.equal(
    takmaAdinOzelligi('injectorGerekli'),
    'injector',
    'Studio kapısı başka bir özelliğe bağlanmış. Rota satırlarında ad DEĞİŞMEDİĞİ '
    + 'için diğer nöbetçiler bunu göremez; 12 yazma/altyapı ucu sessizce açılır.',
  );
});

test('⚠️ takma ad `enAz` övergüsü almıyor (sayısal kapı gibi davranmıyor)', () => {
  /* `requirePlanFeature('injector', { enAz: 0 })` bayrak dalını değiştirmez ama
     ileride sayısal bir özelliğe bağlanırsa 0 hakkı da geçirirdi. Satırı olduğu
     gibi sabitliyoruz ki ikinci argüman sessizce eklenemesin. */
  assert.match(
    KAYNAK,
    /const injectorGerekli = requirePlanFeature\('injector'\);/,
    'kapı satırı değişmiş: takma ada ikinci argüman eklenmiş olabilir',
  );
});

/* ── DAVRANIŞSAL: kapı gerçekten 403 veriyor mu ──────────────────────────
   ⚠️ Yukarıdaki iki test METİN sabitliyor. Metin doğru olup davranış yanlış
      olabilir (`requirePlanFeature` bir gün bayrağı yanlış okursa). Bu blok
      kapının FREE ve `seo-danismanlik` limitleriyle NE YAPTIĞINI ölçüyor ve
      aynı zamanda mutasyonun neden para/güvenlik meselesi olduğunu gösteriyor:
      aynı workspace'te `aiVisibility` kapısı AÇIK. */

const WS_FREE = 'ws-studio-free';
const WS_SEO = 'ws-studio-seo';

beforeEach(() => {
  prisma.__reset();
  prisma.__seed('workspace', [
    { id: WS_FREE, name: 'Free W', plan: 'FREE' },
    { id: WS_SEO, name: 'SEO Paketi W', plan: 'PRO' },
  ]);
  /* SEO Paketi: kademe PRO (injector:true) ama paket övergüsü injector:false.
     Kapının kademeye değil ETKİN limite bakması gerekiyor. */
  prisma.__seed('billingSubscription', [{
    id: 'sub-studio-seo',
    workspaceId: WS_SEO,
    provider: 'iyzico',
    packageId: 'seo-danismanlik',
    plan: 'PRO',
    status: 'ACTIVE',
    subscriptionReferenceCode: 'ref-studio-seo',
  }]);
});

test('⚠️⚠️ FREE workspace injector kapısından GEÇEMİYOR (403)', async () => {
  const req = mockReq({ user: { role: 'CLIENT', workspaceId: WS_FREE } });
  const err = await runMiddleware(requirePlanFeature('injector'), req, mockRes());

  assert.ok(err, 'FREE hesap injector kapısından geçti: 12 Studio yazma ucu açık');
  assert.equal(err.statusCode, 403);
  assert.equal(err.details.code, 'PLAN_UPGRADE_REQUIRED');
  assert.equal(err.details.feature, 'injector');
});

test('⚠️⚠️ FREE workspace `aiVisibility` kapısından GEÇİYOR (mutasyonun bedeli)', async () => {
  /* Bu test bilerek "kapı AÇIK" diyor. Değeri şurada: takma ad `aiVisibility`ye
     kaydırılırsa Studio'nun 12 ucu FREE'ye açılır. Yukarıdaki metin testiyle
     birlikte okunmalı; tek başına bir kapıyı değil, kaymanın maliyetini ölçüyor. */
  const req = mockReq({ user: { role: 'CLIENT', workspaceId: WS_FREE } });
  const err = await runMiddleware(requirePlanFeature('aiVisibility'), req, mockRes());

  assert.equal(err, undefined,
    'FREE için `aiVisibility` kapandıysa bu dosyanın varsayımı eskidi; '
    + 'takma ad testinin gerekçesini gözden geçir');
  assert.equal(req.plan, 'FREE');
});

test('⚠️⚠️ SEO Paketi (₺10.000/ay): enjektör AÇIK, rakip AI ölçümü KAPALI', async () => {
  /* ⚠️⚠️ BU TESTİN ÖNERMESİ 09-03'TE DEĞİŞTİ (kullanıcı kararı). Eskiden
     "enjektör kapalı olmazsa iki paket arasındaki ₺5.000 farkı satılamaz"
     diyordu. Kullanıcı paketin fazla içeriksiz kaldığına karar verdi ve
     düzeltme araçlarını açtı; fark artık AI ÖLÇÜMÜNDE (rakip AI ölçümü,
     otomatik tarama, ayda 30 vs 2 manuel tarama, 4 vs 3 motor) ve ÜRETİM
     HACMİNDE (30 vs 15 içerik, 30 vs 5 Boost).
     ⚠️ Fark tamamen kapanırsa bu test kırmızı verir: aşağıdaki satır iki
        paketin hâlâ ayrıştığını kolluyor. */
  const reddedilen = mockReq({ user: { role: 'CLIENT', workspaceId: WS_SEO } });
  const err = await runMiddleware(requirePlanFeature('rakipAiOlcumu'), reddedilen, mockRes());
  assert.ok(err, 'SEO Paketi ile üst paket arasında hiçbir fark kalmamış: ₺5.000 farkı satılamaz');
  assert.equal(err.statusCode, 403);
  assert.equal(err.details.kapatan, 'PAKET', 'kademe değil PAKET kapatmalı (403 cümlesi buna bağlı)');

  /* Enjektör artık GEÇİYOR: üretilen sinyalin yayınlanabilmesi buna bağlı. */
  const enjektor = mockReq({ user: { role: 'CLIENT', workspaceId: WS_SEO } });
  assert.equal(await runMiddleware(requirePlanFeature('injector'), enjektor, mockRes()), undefined,
    'enjektör geri kapanmış: müşteri üretilen sinyali yayınlayamaz');

  const gecen = mockReq({ user: { role: 'CLIENT', workspaceId: WS_SEO } });
  const err2 = await runMiddleware(requirePlanFeature('aiVisibility'), gecen, mockRes());
  assert.equal(err2, undefined,
    'SEO Paketi için `aiVisibility` kapandıysa varsayım eskidi (config/plans.js bunu bilerek açık bırakıyor)');
});
