/**
 * Routes · /api/v1/health
 *
 *  GET /       → PUBLIC liveness (kök; `/live` ile birebir aynı yanıt)
 *  GET /live   → PUBLIC liveness (süreç ayakta mı; iç bilgi sızdırmaz)
 *  GET /ready  → PUBLIC readiness (DB + Redis erişilebilir mi; AYRINTI VERMEZ)
 *  GET /deep   → KORUMALI operasyon health (X-Health-Token veya ADMIN JWT)
 *
 * ⚠️⚠️ KÖK VE `ready` 08-14'TE EKLENDİ, İKİSİ DE 404 VERİYORDU. Canlıda ölçüldü:
 *      /api/health            → 200   (Express'in eski, sürümsüz ucu; DURUYOR)
 *      /api/v1/health         → 404   ← dış monitör buraya bakarsa hep kırmızı
 *      /api/v1/health/live    → 200
 *      /api/v1/health/ready   → 404
 *    Bu, CONTEXT'teki "sürüm ön eki tuzağı" hata sınıfının aynısı: aynı işin
 *    iki adresi var ve hangisinin gerçek olduğu dışarıdan görünmüyor.
 *    ⚠️ `/api/health` KALDIRILMADI ve kaldırılmamalı: `deploy.sh`,
 *       `scripts/ops/healthcheck.sh` ve rollback kontrolü onu yokluyor.
 */

import { Router } from 'express';
import { asyncHandler } from '../middleware/errorHandler.js';
import { healthAuth } from '../middleware/healthAuth.js';
import { deepHealth, liveness } from '../controllers/healthController.js';
import prisma from '../services/db/prisma.js';
import { cacheConnection } from '../services/queue/connection.js';

const router = Router();

/* ═══ READINESS ═══
   Liveness "süreç ayakta mı", readiness "istek alabilir mi" demek. Ayrımı
   koruyoruz: `/live` hiçbir bağımlılığa dokunmuyor, `/ready` DB + Redis'e
   bakıyor. Sağlıklı sayma kuralı `deepHealth` ile AYNI (database ok && redis ok)
   ki iki uç aynı olayda farklı şey söylemesin.

   ⚠️⚠️ AYRINTI BİLEREK VERİLMİYOR. `/deep` tam da bu yüzden token'lı: sürüm,
      kuyruk derinliği, sağlayıcı anahtar durumu dışarı çıkmasın. `/ready`
      yalnız `ready`/`not_ready` diyor; hangi bağımlılığın düştüğünü öğrenmek
      için `/deep` var.
   ⚠️⚠️ REDIS PING'İ `cacheConnection` ÜZERİNDEN, `connection` ÜZERİNDEN DEĞİL.
      BullMQ bağlantısı `maxRetriesPerRequest: null` + offline kuyruk ile
      açılıyor: Redis düştüğünde komut hata vermez, SONSUZA DEK kuyrukta
      bekler; oradan ping atmak isteği asardı. `cacheConnection` fail-fast
      (offline kuyruk kapalı, 2sn komut timeout'u).
   ⚠️ 3 SANİYELİK BELLEK İÇİ ÖNBELLEK + TEK-UÇUŞ: uç kimlik doğrulamasız, yük
      ne olursa olsun DB'ye/Redis'e 3 saniyede en fazla BİR kez dokunulur.
      ⚠️ ÖNBELLEK TEK BAŞINA YETMİYORDU: eş zamanlı istekler kontrolü aynı anda
         başlatıyordu, gerekçe ve ölçüm `readyDurumu`nun üstünde. Bu satırın
         eski hali ("saniyede yüzlerce istek gelse bile") yanlıştı.
      Önbellek Redis'te DEĞİL (kontrol ettiğimiz şeyin kendisi olamaz).
   ⚠️ Zaman aşımı sarmalayıcı ŞART: sağlıksız bir bağımlılık readiness'i
      askıya alırsa monitör "yanıt yok" görür, bu da 503'ten daha kötü teşhis. */
const READY_CACHE_MS = 3000;
const READY_TIMEOUT_MS = 2000;
let readyCache = { at: 0, ok: false };
let readyInflight = null;

function withTimeout(promise) {
  let zamanlayici;
  const timeout = new Promise((resolve) => {
    zamanlayici = setTimeout(() => resolve(false), READY_TIMEOUT_MS);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(zamanlayici));
}

async function dependenciesOk() {
  const [db, redis] = await Promise.all([
    withTimeout(prisma.$queryRaw`SELECT 1`.then(() => true).catch(() => false)),
    withTimeout(cacheConnection.ping().then((p) => p === 'PONG').catch(() => false)),
  ]);
  return Boolean(db && redis);
}

/* ═══ TEK-UÇUŞ (single-flight) ═══
   ⚠️⚠️ ÖNCEDEN YALNIZ ÖNBELLEK VARDI VE EŞ ZAMANLI YÜKTE HİÇ ÇALIŞMIYORDU:
      önbellek kontrolü `await`ten ÖNCE, yazma `await`ten SONRA olduğu için
      aynı anda gelen N istek N ayrı `SELECT 1` + N ayrı `PING` üretiyordu.
      Yani savunma tam da savunmayı gerektiren senaryoda yoktu.
      ÖLÇÜLDÜ (gerçek Express zinciri, efemeral port, çağrılar sayıldı):
        eski kod, 50 eş zamanlı istek → DB 50, Redis 50
        yeni kod, 50 eş zamanlı istek → DB  1, Redis  1
      Regresyon kilidi: test/health-endpoints.test.js.
   ⚠️ NEDEN ÖNEMLİ: uç kimlik doğrulamasız. Prisma havuzu varsayılan
      `cpu*2+1` bağlantı; havuz dolunca GERÇEK uygulama sorguları
      `pool_timeout` ile düşer. Sağlık ucu, sağlığı bozan yüzeye dönerdi.
   ⚠️⚠️ HIZ SINIRLAYICI BİLEREK TAKILMADI (`edgeLimiter` değerlendirildi):
      1) Bu depodaki limiter'ların deposu Redis (`rl:edge:` sayacı
         `cacheConnection` üzerinden INCR). Uca takarsak HER istek yeniden
         bir Redis komutu üretir, yani tek-uçuşla kaldırdığımız "istek
         başına bağımlılık dokunuşu"nu geri getirir.
      2) Redis düştüğünde `waitForRedisReady` 2sn bekleyip fail-open oluyor;
         readiness'in kendi 2sn timeout'u üstüne binince monitör 503'ü ~4sn'de
         görürdü. Oysa Redis düşüşü bu ucun EN HIZLI raporlaması gereken olay.
      3) Tek-uçuş + 3sn önbellek zaten bağımlılık dokunuşunu 3 saniyede en
         fazla 1'e sabitliyor; geriye kalan maliyet küçük bir JSON yanıtı,
         o da statik dosya sunmakla aynı sınıf. HTTP seli ön kapının işi.
      Gerekirse doğru çözüm bellek içi depolu (store'suz) gevşek bir limiter
      olur; Redis'e dokunmaz. Bugün gerekmiyor, gerekirse buraya eklenir. */
function readyDurumu() {
  // Taze önbellek: hiçbir bağımlılığa dokunmadan yanıtla.
  if (Date.now() - readyCache.at <= READY_CACHE_MS) return Promise.resolve(readyCache.ok);
  // Uçuşta bir kontrol varsa ONA KATIL (asıl düzeltme bu satır).
  if (readyInflight) return readyInflight;

  const ucus = Promise.resolve()
    // `prisma.$queryRaw` bir template-tag; sürücü yoksa SENKRON fırlatabilir,
    // bu yüzden çağrı promise zincirinin içinde (senkron fırlatma da reject olur).
    .then(() => dependenciesOk())
    .catch(() => false)
    .then((ok) => {
      /* ⚠️ Zaman damgası kontrol BİTİŞİNDE alınıyor, başlangıçta değil: 2sn'lik
         timeout'a düşen bir kontrolde başlangıcı yazsaydık 3sn'lik pencere
         fiilen 1sn'ye inerdi, yani bağımlılık düşükken daha sık yoklardık. */
      readyCache = { at: Date.now(), ok };
      return ok;
    })
    // Yalnız KENDİ uçuşunu temizle: sonraki uçuş başladıysa onu iptal etmesin.
    .finally(() => { if (readyInflight === ucus) readyInflight = null; });

  readyInflight = ucus;
  return ucus;
}

/** Testler için: önbelleği ve uçuştaki kontrolü sıfırlar (modül-içi durum, dosya boyu sızar). */
export function __resetReadyCache() {
  readyCache = { at: 0, ok: false };
  readyInflight = null;
}

export async function readiness(_req, res) {
  // Yanıt, önbellek nesnesinden değil ÇÖZÜLEN değerden okunuyor: iki istek
  // arasında önbellek tazelenirse yanıt ile durum kodu ayrışmasın.
  const ok = await readyDurumu();
  res.status(ok ? 200 : 503).json({
    status: ok ? 'ready' : 'not_ready',
    service: 'geo-saas',
    timestamp: new Date().toISOString(),
  });
}

/* ⚠️ Kök `/` ile `/live` AYNI handler'ı paylaşıyor (kopya yanıt gövdesi yok):
   dış monitör hangi adrese bakarsa baksın aynı şeyi görmeli, yoksa iki uç
   zamanla ayrışır ve hangisinin doğru olduğu yine belirsiz kalır. */
router.get('/', liveness);
router.get('/live', liveness);
router.get('/ready', asyncHandler(readiness));
router.get('/deep', healthAuth, asyncHandler(deepHealth));

export default router;
