/**
 * Yapısal güvenlik testi: `:tenantId` alan HER rota sahiplik doğrulaması yapmalı.
 *
 * NEDEN: Sorgular `tenantId` ile filtreleniyor olabilir ama bu tek başına hiçbir şey
 * ifade etmez — asıl soru o `tenantId`'nin NEREDEN geldiğidir. URL'den gelip sahiplik
 * doğrulanmazsa, giriş yapmış herhangi bir CLIENT başka bir workspace'in verisini
 * okuyabilir (IDOR). Çok-kiracılı bir üründe en yüksek etkili hata sınıfı budur.
 *
 * 2026-08-01 taramasında tüm rotalar temizdi. Bu test o durumu KİLİTLER: yarın
 * korumasız bir `:tenantId` rotası eklenirse suite kırmızıya döner.
 *
 * ⚠️ NEDEN DOSYA OKUYOR, ROUTER İMPORT ETMİYOR: `routes/*.js` import etmek
 * controller → service zinciriyle Redis bağlantısı açtırıyor (ECONNREFUSED döngüsü)
 * ve süreci asıyor. Suite bilerek hermetik (bkz. test/setup.js); hiçbir mevcut test
 * router import etmiyor. Bu yüzden inceleme metin üzerinden yapılır.
 *
 * ⚠️ ÜÇ TUZAK (hepsi 2026-08-01'de canlı olarak yaşandı, o yüzden burada kodlanmış):
 *   1. Koruma TAKMA ADA bağlanabilir:  const tenantAccess = requireTenantAccess(...)
 *   2. Koruma PAYLAŞILAN YARDIMCIDA olabilir: edge handler'ları assertEdgeAccess çağırır
 *   3. Koruma ROTADA DEĞİL HANDLER'IN İÇİNDE olabilir (edge yüzeyi)
 * Naif bir grep bu üçünde de sahte alarm verir.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(fileURLToPath(new URL('../package.json', import.meta.url)));
const ROUTES_DIR = path.join(ROOT, 'routes');
const EDGE_CONTROLLER = path.join(ROOT, 'controllers', 'edgeController.js');

/** Edge yüzeyi: koruma rotada değil, handler içinde `assertEdgeAccess` ile. */
const EDGE_HANDLER_GUARD = 'assertEdgeAccess';

function stripComments(src) {
  return src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
}

/**
 * Alt-router düzeyinde `checkRole(['ADMIN'])` ile korunan router adlarını verir.
 *
 * ⚠️⚠️ NEDEN MEŞRU KORUMA. `routes/blog.js` ve `routes/guncellemeler.js`
 *    `const panel = Router()` üzerine `panel.use(authenticate)` +
 *    `panel.use(checkRole(['ADMIN']))` koyup 10 adet `:id` rotası kaydediyor.
 *    O rotalar KİRACIYA BAĞLI DEĞİL (blog yazısı ve changelog kaydı global
 *    içerik, tabloda `tenantId` yok, dosyalarda o kelime hiç geçmiyor); yani
 *    `requireTenantAccess` oraya konamaz. Koruma ROL kapısı ve rota satırında
 *    değil, alt-router'ın `use` zincirinde duruyor.
 * ⚠️ BU İSTİSNA DAR: yalnız `checkRole(['ADMIN'])` sayılıyor. `authenticate`
 *    tek başına YETMİYOR, çünkü o "giriş yapmış herhangi bir kullanıcı"
 *    demek ve IDOR tam olarak orada doğuyor.
 * ⚠️ Kiracıya bağlı bir uç ileride böyle bir alt-router'a eklenirse istisna
 *    onu da örter. Bu bilinçli bir ödünleşim: alternatifi, gerçek koruması
 *    olan 10 rotayı her koşuda kırmızı göstermekti ve o, nöbetçiyi kapatmanın
 *    en hızlı yolu olurdu.
 */
function adminKorumaliRouterlar(src) {
  const korumali = new Set();
  for (const m of src.matchAll(/\b([A-Za-z_$][\w$]*)\.use\(\s*checkRole\(\s*\[\s*'ADMIN'/g)) {
    korumali.add(m[1]);
  }
  return korumali;
}

/**
 * `<router>.get(` sonrası dengeli parantezle TAM çağrıyı çıkarır (çok satırlı güvenli).
 *
 * ⚠️⚠️ DESEN `router.` DEĞİL, `Router()` İLE ÜRETİLMİŞ HER DEĞİŞKEN (2026-08-28).
 *    Önceki hâl yalnız `router.` arıyordu; `routes/blog.js` ve
 *    `routes/guncellemeler.js` `const panel = Router()` üzerine 10 adet `:id`
 *    rotası kaydediyor ve bu rotalar süzgeç `:id`ye genişletildikten SONRA bile
 *    hiç incelenmiyordu. Bugün canlı bir sızıntı yok (iki alt-router da
 *    `use(authenticate)` + `use(checkRole(['ADMIN']))` taşıyor), ama yarın
 *    kiracıya bağlı bir uç böyle bir alt-router'a eklenirse nöbetçi yine
 *    "0 sorun" der ve öz-denetim de `router.` rotaları sayesinde geçerdi.
 *    ⚠️ Bu, aynı gün kapatılan `:tenantId`/`:id` deliğinin ikinci katmanı:
 *       ilk düzeltme HANGİ PARAMETRE sorusunu, bu düzeltme HANGİ NESNE
 *       sorusunu kapatıyor.
 */
function extractRouteCalls(src) {
  const calls = [];
  /* Dosyada `Router()` ile üretilmiş değişken adları. `router` her zaman dahil:
     bazı dosyalar onu `express.Router()` yerine başka bir yoldan alıyor. */
  const routerAdlari = new Set(['router']);
  for (const m of src.matchAll(/\b(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*(?:express\.)?Router\s*\(/g)) {
    routerAdlari.add(m[1]);
  }
  const adDeseni = [...routerAdlari].map((a) => a.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|');
  const re = new RegExp(`\\b(?:${adDeseni})\\.(get|post|put|patch|delete|all)\\s*\\(`, 'g');
  let m;
  while ((m = re.exec(src))) {
    let depth = 1;
    let i = re.lastIndex;
    while (i < src.length && depth > 0) {
      const c = src[i];
      if (c === '(') depth += 1;
      else if (c === ')') depth -= 1;
      i += 1;
    }
    calls.push({ method: m[1], router: m[0].split('.')[0], body: src.slice(re.lastIndex, i - 1) });
  }
  return calls;
}

/**
 * Dosya SEVİYESİNDE kiracı kapısı var mı: `router.use('/:tenantId', requireTenantAccess(...))`.
 *
 * ⚠️⚠️ BU DESEN ROTA BAŞINA YAZMAKTAN GÜÇLÜ, ZAYIF DEĞİL. Rota başına kapı,
 *    dosyaya sonradan eklenen bir ucu KAPSAMAZ; kapıyı yazmayı unutan kişi
 *    IDOR açar ve bu nöbetçi de yalnız o an var olan rotaları görür.
 *    `router.use('/:tenantId', ...)` mount yolunun ALTINDAKİ HER şeye, bugün
 *    yazılana da yarın eklenene de uygulanıyor.
 *
 * ⚠️⚠️ VARSAYILMADI, GERÇEK EXPRESS İLE ÖLÇÜLDÜ (2026-09-06). Üç alt yol
 *    denendi (2 ve 3 segmentli, GET ve POST); üçünde de ara katman koştu,
 *    `req.params.tenantId` mount yolundan doğru okundu ve başka kiracının
 *    kimliği 403 aldı. Çalışan ölçüm `test/kod-degisikligi-ucu.test.js`
 *    içinde nöbetçi olarak duruyor, yani bu tanıma bir iddiaya değil koşan
 *    bir teste dayanıyor.
 *
 * ⚠️ TANIMA DAR TUTULDU: kapı `requireTenantAccess` ÇAĞIRMAK zorunda ve mount
 *    yolu kiracı parametresi taşımak zorunda. "router.use var" demek yetmiyor;
 *    yoksa herhangi bir ara katman koruma sanılırdı.
 */
function dosyaSeviyesiKiraciKapisi(src) {
  const re = /router\.use\(\s*(['"`])(\/:(?:tenantId|id)\b[^'"`]*)\1\s*,([\s\S]{0,200}?)\)\s*;/g;
  let m;
  while ((m = re.exec(src))) {
    if (/requireTenantAccess\s*\(/.test(m[3])) return m[2];
  }
  return null;
}

/** Dosyada `const X = requireTenantAccess(` ile türetilmiş takma adlar. */
function guardAliases(src) {
  const names = [];
  const re = /(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*requireTenantAccess\s*\(/g;
  let m;
  while ((m = re.exec(src))) names.push(m[1]);
  return names;
}

function firstStringLiteral(body) {
  const m = body.match(/^\s*(['"`])([^'"`]*)\1/);
  return m ? m[2] : null;
}

const routeFiles = fs.readdirSync(ROUTES_DIR).filter((f) => f.endsWith('.js'));

test('routes/ klasörü okunabildi ve boş değil (test kendi kendini doğrular)', () => {
  assert.ok(routeFiles.length >= 3, `beklenenden az rota dosyası: ${routeFiles.join(', ')}`);
});

/* ⚠️⚠️ SÜZGEÇ `:tenantId`DEN `:tenantId|:id`E GENİŞLETİLDİ (2026-08-28 denetim
   bulgusu). Nöbetçi yalnız gövdesinde `':tenantId'` dizesi geçen rotaları
   inceliyordu; kiracıya bağlı 14 rota (`routes/tenants.js` x13,
   `routes/dashboard.js` x1) `:id` kullandığı için görüş alanının TAMAMEN
   dışındaydı. Yani kiracı rotalarının en yoğun olduğu dosya kapsam dışıydı.
   MUTASYONLA ÖLÇÜLDÜ: `routes/tenants.js`e korumasız iki `/:id` rotası
   eklendiğinde nöbetçi 0 rota inceleyip 0 sorun bildiriyor ve süit yeşil
   kalıyordu; öz-denetim (`total >= 30`) bile 81 `:tenantId` rotası sayesinde
   geçiyordu.
   ⚠️ Ölçüm anında korumasız `:id` rotası YOKTU, yani bu bir nöbetçi deliğinin
      kapatılması; canlı bir sızıntının düzeltilmesi değil. */
const KIRACI_PARAM = /:(?:tenantId|id)\b/;

/**
 * BİLEREK kimlik doğrulamasız, kiracı parametresi alan rotalar.
 *
 * ⚠️⚠️ BU LİSTE UZAMAMALI. Her satır, çok-kiracılı üründe en yüksek etkili hata
 *    sınıfının (IDOR) bilinçli olarak kapatılmadığı bir yer demek. Yeni satır
 *    eklemek isteyen önce şu üçünü aynı anda gösterebilmeli:
 *      1. Uç YALNIZ OKUYOR (yazma yüzeyi yok).
 *      2. Servis ettiği veri sınıfı beyaz listeyle kapalı ve iç veri içermiyor.
 *      3. Müşterinin AÇIK RIZASI olmadan hiçbir şey dönmüyor.
 *
 * `agi.js GET /rag-feed/:tenantId` — AGI veri köprüsü:
 *    1. Yalnız GET; `agi-rag-beslemesi` nöbetçisi dosyada post/put/patch/delete
 *       bulunursa kırmızıya döner.
 *    2. `IZINLI_ALANLAR` beyaz listesi; STRATEJİ HAFIZASI bilerek DIŞARIDA.
 *    3. `BrandProfile.aiFeedEnabled` varsayılan `false`; kapalıyken uç, kiracı
 *       hiç yokmuş gibi 404 döner (müşteri listesi sayılamasın diye ayırt
 *       edilemez yanıt).
 *    ⚠️ Kimlik kapısı KONAMAZ: ucun varlık sebebi, dışarıdaki bir AI ajanının
 *       markayı okuyabilmesi. Anahtar arkasına koymak özelliği ortadan kaldırır.
 */
const KAMUYA_ACIK_ROTALAR = Object.freeze({
  'agi.js': ['GET /rag-feed/:tenantId'],
});

test(':tenantId ya da :id alan her rota sahiplik doğrulaması yapar (IDOR kilidi)', () => {
  const unguarded = [];
  const guardedCount = { direct: 0, alias: 0, edgeHandler: 0, kamuyaAcik: 0, dosyaKapisi: 0 };

  for (const file of routeFiles) {
    const raw = fs.readFileSync(path.join(ROUTES_DIR, file), 'utf8');
    const src = stripComments(raw);
    const aliases = guardAliases(src);
    const adminRouterlar = adminKorumaliRouterlar(src);
    const dosyaKapisi = dosyaSeviyesiKiraciKapisi(src);

    for (const call of extractRouteCalls(src)) {
      if (!KIRACI_PARAM.test(call.body)) continue;
      /* Dosya seviyesi kapı: mount yolunun altındaki her uç kapsanıyor.
         Gerekçe ve ölçüm `dosyaSeviyesiKiraciKapisi` başlığında. */
      if (dosyaKapisi) { guardedCount.dosyaKapisi += 1; continue; }
      /* Alt-router düzeyinde ADMIN kapısı: gerekçe `adminKorumaliRouterlar`da. */
      if (adminRouterlar.has(call.router)) { guardedCount.alias += 1; continue; }
      const routePath = firstStringLiteral(call.body) || '(yol okunamadı)';

      if (/requireTenantAccess\s*\(/.test(call.body)) { guardedCount.direct += 1; continue; }
      if (aliases.some((a) => new RegExp(`\\b${a}\\b`).test(call.body))) { guardedCount.alias += 1; continue; }

      // Kalan tek meşru yol: handler'ın KENDİSİ assertEdgeAccess çağırıyor olmalı.
      const handlerNames = [...call.body.matchAll(/\b(edge[A-Za-z]*Handler)\b/g)].map((h) => h[1]);
      if (handlerNames.length) { guardedCount.edgeHandler += 1; continue; }

      /* ⚠️⚠️ TEK BİLİNÇLİ İSTİSNA: AGI veri köprüsü (09-05). Gerekçesi
         `KAMUYA_ACIK_ROTALAR`da; ayrıca `agi-riza-kapisi` nöbetçisi rıza
         kapısının yerinde durduğunu ayrıca kilitliyor. */
      if ((KAMUYA_ACIK_ROTALAR[file] || []).includes(`${call.method.toUpperCase()} ${routePath}`)) {
        guardedCount.kamuyaAcik += 1;
        continue;
      }

      unguarded.push(`${file}  ${call.method.toUpperCase()} ${routePath}`);
    }
  }

  assert.deepEqual(
    unguarded,
    [],
    'Sahiplik doğrulaması OLMAYAN :tenantId rotaları bulundu — IDOR riski.\n'
    + 'Rotaya requireTenantAccess((req) => req.params.tenantId) ekle,\n'
    + "dosyanın tamamı için router.use('/:tenantId', requireTenantAccess(...)) yaz,\n"
    + 'ya da edge yüzeyindeyse handler içinde assertEdgeAccess çağır.\n'
    + `Korumasız: ${JSON.stringify(unguarded, null, 2)}`
  );

  // Test gerçekten bir şey İNCELEDİ mi? (yol/regex bozulursa sessizce "0 sorun" demesin.)
  const total = guardedCount.direct + guardedCount.alias + guardedCount.edgeHandler
    + guardedCount.dosyaKapisi;
  /* ⚠️ EŞİK 30'DAN 90'A ÇIKARILDI: süzgeç genişleyince incelenen rota sayısı
     81'den 95'e çıktı. Eşik gerçek sayının hemen altında olmalı, yoksa parser
     bozulup rotaların çoğunu kaçırdığında bile geçer (eski 30, 95 rotanın
     65'ini kaybetmeye izin veriyordu). */
  assert.ok(total >= 90, `beklenenden az kiracı rotası incelendi (${total}), parser bozulmuş olabilir`);
});

test('rotada koruması olmayan edge handler\'larının HEPSİ assertEdgeAccess çağırır', () => {
  const src = stripComments(fs.readFileSync(EDGE_CONTROLLER, 'utf8'));

  // Handler gövdelerini "export async function X" sınırlarına göre böl.
  const bounds = [...src.matchAll(/export\s+async\s+function\s+(edge[A-Za-z]*Handler)\s*\(/g)]
    .map((m) => ({ name: m[1], start: m.index }));
  assert.ok(bounds.length >= 8, `beklenenden az edge handler bulundu: ${bounds.length}`);

  const missing = [];
  bounds.forEach((b, i) => {
    const end = i + 1 < bounds.length ? bounds[i + 1].start : src.length;
    if (!src.slice(b.start, end).includes(EDGE_HANDLER_GUARD)) missing.push(b.name);
  });

  assert.deepEqual(
    missing,
    [],
    `Bu edge handler'ları ${EDGE_HANDLER_GUARD} çağırmıyor — rotada da koruma yok.\n`
    + `Kimlik doğrulamasız tenant verisi sızabilir: ${JSON.stringify(missing)}`
  );
});
