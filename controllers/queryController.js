/**
 * Tracked Query Management (#10) — kullanıcılar takip edilen sorguları
 * düzenler/siler/ağırlıklandırır ve versiyonları yönetir.
 *
 * `Tenant.trackedQueries` (String[]) KANONİK tarama seti olarak kalır (üretici +
 * tarayıcı onu okur). Bunun yanında:
 *   - queryWeights : { "<sorgu>": ağırlık } — skorda görece önem (yoksa 1.0)
 *   - queryVersions: [{ version, queries, weights, savedAt, note }] — geri yükleme
 *
 * Marka-nötrlük invaryantı korunur (sanitizeQueries): tenant + rakipler AYNI
 * sorgu setiyle ölçülür, o yüzden marka/domain geçen sorgular elenir.
 */

import { Prisma } from '@prisma/client';
import prisma from '../services/db/prisma.js';
import { AppError } from '../middleware/errorHandler.js';
import { sanitizeQueries, refreshTenantTrackedQueries } from '../services/citation/queryGenerator.js';
import { normalizeWeight } from '../services/citation/weighting.js';
import logger from '../services/logger.js';

const MAX_USER_QUERIES = 8; // tarama maliyeti sorgu sayısıyla artar (maliyet kontrolü)
const MAX_VERSIONS = 10;    // saklanan snapshot sayısı

/* ⚠️⚠️ `Tenant.queryWeights` bir `Json?` KOLONU: düz JS `null` yazmak Prisma'da
   PrismaClientValidationError (HTTP 500) veriyor, `Prisma.DbNull` sentineli
   gerekiyor. Bu dosyada ÜÇ yerde düz `null` vardı (ağırlıkları sıfırlayan üç yol:
   elle düzenleme, yeniden üretme, versiyon geri yükleme), yani "Sorguları yeniden
   üret" ucu gerçek istemciyle patlıyordu. Sahte Prisma (test/helpers/fakePrisma.js)
   düz null'u kabul ettiği için testler yeşildi ve sınıf görünmüyordu; aynı sınıf
   bu depoda üçüncü kez çıktı (`controllers/authController.js` notificationPrefs,
   `services/boost/contentMonitor.js` blok kolonları) ve artık statik nöbetçisi var
   (`test/prisma-json-null.test.js`).
   ⚠️ ANLAM: `DbNull` = kolon gerçekten BOŞALIR (SQL NULL). Okuyucular
      (`weightMap`, `hasCustomWeights`) `null` bekliyor; boş nesne `{}` yazmak
      "ağırlık yok" ile "ağırlıklar boş" ayrımını bozardı. */
const AGIRLIK_YOK = Prisma.DbNull;

const SELECT = {
  id: true, name: true, url: true,
  trackedQueries: true, queryWeights: true, queryVersions: true,
};

function domainOf(url) {
  try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return ''; }
}

function weightMap(weights) {
  return weights && typeof weights === 'object' && !Array.isArray(weights) ? weights : {};
}

function viewQueries(tenant) {
  const w = weightMap(tenant.queryWeights);
  return (tenant.trackedQueries || []).map((text) => ({ text, weight: normalizeWeight(w[text]) }));
}

function viewVersions(tenant) {
  const arr = Array.isArray(tenant.queryVersions) ? tenant.queryVersions : [];
  return arr
    .map((v) => ({
      version: Number(v.version) || 0,
      savedAt: v.savedAt || null,
      count: Array.isArray(v.queries) ? v.queries.length : 0,
      note: v.note || '',
    }))
    .sort((a, b) => b.version - a.version);
}

/** Mevcut seti yeni bir snapshot olarak geçmişe ekler (son MAX_VERSIONS tutulur). */
function snapshot(tenant, note) {
  const history = Array.isArray(tenant.queryVersions) ? tenant.queryVersions.slice() : [];
  const nextVersion = history.reduce((m, v) => Math.max(m, Number(v.version) || 0), 0) + 1;
  history.push({
    version: nextVersion,
    queries: tenant.trackedQueries || [],
    weights: weightMap(tenant.queryWeights),
    savedAt: new Date().toISOString(),
    note: note || '',
  });
  return history.slice(-MAX_VERSIONS);
}

async function loadTenant(id) {
  const tenant = await prisma.tenant.findUnique({ where: { id }, select: SELECT });
  if (!tenant) throw new AppError('Tenant bulunamadı.', 404);
  return tenant;
}

/** GET /api/tenants/:id/queries */
export async function getQueries(req, res) {
  const tenant = await loadTenant(req.params.id);
  res.status(200).json({
    error: false,
    queries: viewQueries(tenant),
    versions: viewVersions(tenant),
    maxQueries: MAX_USER_QUERIES,
  });
}

/** PUT /api/tenants/:id/queries  body: { queries: [{ text, weight }] } */
export async function saveQueries(req, res) {
  const id = req.params.id;
  const tenant = await loadTenant(id);

  const incoming = Array.isArray(req.body?.queries) ? req.body.queries : null;
  if (!incoming) throw new AppError('queries dizisi gerekli.', 400);

  // metin (normalize edilmiş) -> ağırlık; sanitize sadece metin döndürdüğü için önce eşle.
  const wByKey = new Map();
  const texts = [];
  for (const item of incoming) {
    const text = typeof item?.text === 'string' ? item.text : '';
    texts.push(text);
    const key = text.replace(/\s+/g, ' ').trim().toLocaleLowerCase('tr');
    wByKey.set(key, normalizeWeight(item?.weight));
  }

  const clean = sanitizeQueries(texts, {
    brandName: tenant.name, domain: domainOf(tenant.url), max: MAX_USER_QUERIES,
  });
  if (!clean.length) {
    throw new AppError('Geçerli sorgu kalmadı (marka-nötr, 5–120 karakter, tekil olmalı).', 400);
  }

  const weights = {};
  for (const t of clean) {
    const w = wByKey.get(t.toLocaleLowerCase('tr'));
    if (w && w !== 1) weights[t] = w; // yalnız 1'den farklı ağırlıkları sakla (sparse)
  }

  const updated = await prisma.tenant.update({
    where: { id },
    data: {
      trackedQueries: clean,
      queryWeights: Object.keys(weights).length ? weights : AGIRLIK_YOK,
      queryVersions: snapshot(tenant, 'manuel düzenleme'),
    },
    select: SELECT,
  });
  logger.info('[queries] sorgu seti güncellendi', { tenantId: id, count: clean.length });
  res.status(200).json({ error: false, queries: viewQueries(updated), versions: viewVersions(updated) });
}

/**
 * Yeniden üretim akışının GÖVDESİ (Express'ten bağımsız).
 *
 * ⚠️ NEDEN AYRI: `yenidenUret` bir TEST SEAM'i. Akışın iki dalı da (üretim
 *    başarılı / boş) davranışsal olarak sınanabilsin diye; test ortamında LLM
 *    anahtarları bilerek boş (`test/setup.js`), yani gerçek üretici HER ZAMAN
 *    boş dönerdi ve "başarı" dalı ölçülemezdi.
 * ⚠️ Seam Express imzasına DEĞİL bu fonksiyona konuldu: handler'a dördüncü bir
 *    parametre eklemek `asyncHandler`/`settleUsage`in `(req,res,next)` çağrısıyla
 *    sessizce çakışabilirdi.
 * @returns {Promise<object>} 200 gövdesi
 */
export async function yenidenUretimAkisi(id, { yenidenUret = refreshTenantTrackedQueries } = {}) {
  const tenant = await loadTenant(id);

  /* ⚠️⚠️ SIRA DEĞİŞTİ (08-19 hata düzeltmesi). Eskiden `queryWeights: AGIRLIK_YOK`
     snapshot ile AYNI update'te, yani ÜRETİMDEN ÖNCE yazılıyordu. Üretim
     patlayınca (`refreshTenantTrackedQueries` hiçbir zaman fırlatmıyor, boş dizi
     dönüyor) sorgular yerinde kalıyor ama AĞIRLIKLAR SİLİNMİŞ oluyordu ve yanıt
     "mevcut set korundu" diyordu. `queryWeights` panelde `weightedScore`u
     besliyor: kullanıcının elle verdiği önem sıralaması, hiçbir şey üretilmemiş
     bir istekte sessizce sıfırlanıyordu.
     ⚠️ Snapshot YİNE ÖNCE alınıyor: geri yükleme yolu (`restoreQueries`) üretim
        başarılı olsa da olmasa da eski seti + ağırlıkları bulabilmeli. Snapshot
        veri EKLİYOR, silmiyor; sıfırlama ise siliyor, o yüzden ikisi ayrıldı. */
  await prisma.tenant.update({
    where: { id },
    data: { queryVersions: snapshot(tenant, 'yeniden üretim öncesi') },
  });
  const queries = await yenidenUret(id, { force: true });

  if (!queries.length) {
    /* ⚠️⚠️ FIRLATIYORUZ, 200 DÖNMÜYORUZ (08-19). İki sebep:
       1. KOTA: uç artık `usageGuard` + `settleUsage` arkasında. `settleUsage`
          rezervasyonu YALNIZ handler fırlatınca bırakıyor; 200 dönseydik
          hiçbir şey üretilmemiş bir istek müşterinin ölçüm hakkından düşerdi.
          Aynı sözleşme `generateContentDrafts`ta da böyle (reddi fırlatıyor).
       2. SÖZLEŞME KIRILMASI RİSKİ BUGÜN SIFIR: bu ucun panel tarafındaki tek
          çağıranı `panel/03-tenant.js` idi ve o dosya 08-19'da ölü kod olarak
          SİLİNDİ (bkz. `server.js` → `PANEL_PARCALARI`), yani 200 gövdesini
          okuyan canlı bir istemci kalmadı. Uç hâlâ yönlendirmede ve kimlikli;
          kapılar da bu yüzden duruyor.
       ⚠️ 503 (4xx değil): bu bir istek hatası değil, sağlayıcı tarafı. 5xx
          Sentry'ye düşüyor ve düşmeli; üç ücretli çağrı yapıp elimizde hiçbir
          şey kalmadıysa bunu bilmemiz gerekiyor (sağlayıcı hatasını yutma). */
    const korunmus = await loadTenant(id);
    logger.warn('[queries] yeniden üretim boş döndü; set ve ağırlıklar korundu', {
      tenantId: id, mevcutSorgu: (korunmus.trackedQueries || []).length,
    });
    throw new AppError(
      'AI şu an yeni sorgu üretemedi; mevcut sorgu setiniz ve ağırlıklarınız korundu. Birazdan tekrar deneyin.',
      503,
      { code: 'QUERY_GENERATION_FAILED', regenerated: false },
    );
  }

  /* Ağırlıklar ANCAK yeni set yazıldıktan sonra sıfırlanıyor: eski ağırlıklar
     eski sorgu METİNLERİNE anahtarlı, yeni sette karşılıkları yok. */
  await prisma.tenant.update({ where: { id }, data: { queryWeights: AGIRLIK_YOK } });
  const updated = await loadTenant(id);

  return {
    error: false,
    regenerated: true,
    queries: viewQueries(updated),
    versions: viewVersions(updated),
  };
}

/**
 * POST /api/tenants/:id/queries/regenerate (AI ile yeniden üret, force)
 *
 * ⚠️ PANEL ÇAĞIRANI YOK (08-19): `panel/03-tenant.js` silindiğinde "Sorguları
 *    yeniden üret" düğmesi de gitti. Uç yönlendirmede duruyor ve kimlikli her
 *    kullanıcıya açık, yani kapıları kaldırmak için sebep DEĞİL.
 *
 * ⚠️⚠️ MALİYET (rotadaki kapıların gerekçesi): `refreshTenantTrackedQueries`
 *    → `generateAll` Gemini + OpenAI'ı PARALEL çağırıyor (2 ücretli çağrı) ve
 *    üretim başarılıysa `classifyQueriesFunnel` 1 çağrı daha yapıyor; 429
 *    yolunda huni sınıflaması OpenAI'a düştüğünde toplam 4. Kapı yalnız
 *    `tenantWriteLimiter` (30/dk) iken bu uç dakikada 90-120 ücretli LLM
 *    çağrısı demekti. Kapılar `routes/tenants.js`te.
 *
 * ⚠️⚠️ İKİNCİ EKSEN, PARADAN DAHA SİNSİ: bu uç `Tenant.trackedQueries`i
 *    DEĞİŞTİRİYOR, yani skorun ölçüldüğü soru seti kayıyor. Pilotta yaşandı
 *    (`services/citation/queryGenerator.js` → `mergeActiveBoostQueries` notu:
 *    Boost 1, 19 Haziran'daki elle regenerasyonda kayboldu ve 17 gün ölçülemedi).
 *    Ölçüm hakkıyla aynı kovadan düşmesinin sebebi bu: seti kaç kez
 *    kaydırabileceğin, kaç kez ölçebileceğinle sınırlı olmalı.
 */
export async function regenerateQueries(req, res) {
  res.status(200).json(await yenidenUretimAkisi(req.params.id));
}

/** POST /api/tenants/:id/queries/restore  body: { version } */
export async function restoreQueries(req, res) {
  const id = req.params.id;
  const version = Number(req.body?.version);
  if (!Number.isInteger(version)) throw new AppError('Geçerli bir version gerekli.', 400);

  const tenant = await loadTenant(id);
  const arr = Array.isArray(tenant.queryVersions) ? tenant.queryVersions : [];
  const target = arr.find((v) => Number(v.version) === version);
  if (!target) throw new AppError('Versiyon bulunamadı.', 404);

  const restoredWeights = weightMap(target.weights);
  const updated = await prisma.tenant.update({
    where: { id },
    data: {
      trackedQueries: Array.isArray(target.queries) ? target.queries : [],
      queryWeights: Object.keys(restoredWeights).length ? restoredWeights : AGIRLIK_YOK,
      queryVersions: snapshot(tenant, `v${version} geri yüklenmeden önce`),
    },
    select: SELECT,
  });
  res.status(200).json({
    error: false, restored: version,
    queries: viewQueries(updated), versions: viewVersions(updated),
  });
}

export default { getQueries, saveQueries, regenerateQueries, restoreQueries };
