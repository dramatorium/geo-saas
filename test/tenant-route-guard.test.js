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

/** `router.get(` sonrası dengeli parantezle TAM çağrıyı çıkarır (çok satırlı güvenli). */
function extractRouteCalls(src) {
  const calls = [];
  const re = /router\.(get|post|put|patch|delete|all)\s*\(/g;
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
    calls.push({ method: m[1], body: src.slice(re.lastIndex, i - 1) });
  }
  return calls;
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

test(':tenantId ya da :id alan her rota sahiplik doğrulaması yapar (IDOR kilidi)', () => {
  const unguarded = [];
  const guardedCount = { direct: 0, alias: 0, edgeHandler: 0 };

  for (const file of routeFiles) {
    const raw = fs.readFileSync(path.join(ROUTES_DIR, file), 'utf8');
    const src = stripComments(raw);
    const aliases = guardAliases(src);

    for (const call of extractRouteCalls(src)) {
      if (!KIRACI_PARAM.test(call.body)) continue;
      const routePath = firstStringLiteral(call.body) || '(yol okunamadı)';

      if (/requireTenantAccess\s*\(/.test(call.body)) { guardedCount.direct += 1; continue; }
      if (aliases.some((a) => new RegExp(`\\b${a}\\b`).test(call.body))) { guardedCount.alias += 1; continue; }

      // Kalan tek meşru yol: handler'ın KENDİSİ assertEdgeAccess çağırıyor olmalı.
      const handlerNames = [...call.body.matchAll(/\b(edge[A-Za-z]*Handler)\b/g)].map((h) => h[1]);
      if (handlerNames.length) { guardedCount.edgeHandler += 1; continue; }

      unguarded.push(`${file}  ${call.method.toUpperCase()} ${routePath}`);
    }
  }

  assert.deepEqual(
    unguarded,
    [],
    'Sahiplik doğrulaması OLMAYAN :tenantId rotaları bulundu — IDOR riski.\n'
    + 'Rotaya requireTenantAccess((req) => req.params.tenantId) ekle,\n'
    + 'ya da edge yüzeyindeyse handler içinde assertEdgeAccess çağır.\n'
    + `Korumasız: ${JSON.stringify(unguarded, null, 2)}`
  );

  // Test gerçekten bir şey İNCELEDİ mi? (yol/regex bozulursa sessizce "0 sorun" demesin.)
  const total = guardedCount.direct + guardedCount.alias + guardedCount.edgeHandler;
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
