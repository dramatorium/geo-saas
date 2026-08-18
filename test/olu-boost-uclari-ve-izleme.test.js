/**
 * KALDIRILAN DEMO UÇLARI GERİ GELMİYOR + İZLEME ÖN KAPIYI GÖRÜYOR.
 *
 * ⚠️⚠️ `/api/boost` NEDEN KALDIRILDI (08-18 inceleme bulgusu). Hiçbir
 *    tüketicisi yoktu (landing, panel, test: hiçbiri çağırmıyordu) ama üç
 *    gerçek maliyeti vardı:
 *      · KİMLİKSİZDİ ve her istekte `config/mockStore.json`'a SENKRON
 *        yazıyordu, diziye sınırsız `push` ile. Tavan/TTL/budama yoktu; dosya
 *        büyüdükçe her istek Node olay döngüsünü TÜM SÜREÇ için blokluyordu.
 *      · Yanıtında bugüne kadar girilmiş HER `companyName`/`websiteUrl`
 *        listesini döndürüyordu, yani aday müşteri listesi kimliksiz
 *        okunabiliyordu. (`/api/deployments` ADMIN kapısına alınmıştı ama bu
 *        uç aynı veriyi kimliksiz verdiği için o kapı YARIM kalmıştı.)
 *      · "Anonymous trial" kabul ediyordu, yani abonelik kapısı fiilen yoktu.
 *
 * ⚠️⚠️ İZLEME KÖR NOKTASI. `healthcheck.sh` `landing` konteynerini kontrol
 *    etmiyordu ve tek HTTP yoklaması `/api/health`ti (Express). Caddy ana alan
 *    adını Next'e veriyor: landing çökerse SİTE TAMAMEN KAPALI ama izleme
 *    yeşil kalıyordu. Arıza ancak müşteri haber verince öğrenilirdi.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const oku = (yol) => readFileSync(new URL(yol, import.meta.url), 'utf8');

const ROTA = oku('../routes/api.js');
const GEO = oku('../controllers/geoController.js');
const SAGLIK = oku('../scripts/ops/healthcheck.sh');

/* ─────────────── kaldırılan uçlar ─────────────── */

test('⚠️⚠️ `/api/boost` rotası GERİ GELMEDİ', () => {
  /* Geri konarsa kimliksiz, sınırsız disk yazan bir uç yeniden açılır. */
  assert.ok(!/router\.(post|get|use)\(\s*['"]\/boost['"]/.test(ROTA), '/api/boost rotasi geri gelmis');
});

test('⚠️⚠️ `/api/deployments` rotası GERİ GELMEDİ', () => {
  assert.ok(!/router\.(post|get|use)\(\s*['"]\/deployments['"]/.test(ROTA), '/api/deployments rotasi geri gelmis');
});

test('⚠️⚠️ mockStore YAZAN yol tamamen kapalı', () => {
  /* `simulateWebhookDeploy` ve mock `listDeployments` YALNIZ bu iki
     denetleyiciden çağrılıyordu; çağrı kalmayınca dosyaya yazan yol da
     kapanıyor. Biri geri gelirse senkron disk yazımı da geri gelir. */
  assert.ok(!/boostEngine\.simulateWebhookDeploy/.test(GEO), 'mockStore yazan cagri geri gelmis');
  assert.ok(!/boostEngine\.listDeployments/.test(GEO), 'mock deployment listesi geri gelmis');
});

test('DENETLEYİCİLER de kaldırıldı (ölü dışa aktarım kalmadı)', () => {
  assert.ok(!/export async function boostHandler/.test(GEO), 'boostHandler duruyor');
  assert.ok(!/export async function deploymentsHandler/.test(GEO), 'deploymentsHandler duruyor');
});

test('⚠️ `boostEngine` KALDIRILMADI: gerçek üretim yolları kullanıyor', () => {
  /* Ön koşul. `generateSemanticAssets`/`generateLlmTxt` onboarding, içerik
     taslakları ve kuyruk işlemcilerinde kullanılıyor. Temizlik turu yapan
     birinin "kullanılmıyor" deyip modülü silmesi ürünü bozar. */
  const kullananlar = [
    '../services/onboarding.js',
    '../services/content/contentDrafts.js',
    '../controllers/geoController.js',
  ].filter((yol) => /boostEngine/.test(oku(yol)));
  assert.ok(kullananlar.length >= 2, `boostEngine kullanani kalmamis: ${kullananlar.length}`);
});

test('AUDIT ucu duruyor (landing tarama formu ona bağlı)', () => {
  /* Regresyon kapısı: temizlik komşu ucu götürmemeli. */
  assert.match(ROTA, /router\.post\('\/audit'/);
});

/* ─────────────── izleme ─────────────── */

test('⚠️⚠️ İZLEME: `landing` konteyneri kontrol ediliyor', () => {
  /* Listede yoktu; Caddy ana alan adını Next'e veriyor, yani landing çökerse
     site kapalı ama izleme yeşil kalıyordu. */
  const satir = SAGLIK.split('\n').find((s) => s.startsWith('required_services='));
  assert.ok(satir, 'required_services satiri bulunamadi');
  assert.match(satir, /\blanding\b/, 'landing konteyneri izlenmiyor');
});

test('⚠️⚠️ İZLEME: ÖN KAPI gerçek HTTP isteğiyle yoklanıyor', () => {
  /* Konteyner "running" görünüp uygulama cevap vermeyebilir (OOM sonrası
     yeniden başlatma döngüsü, derleme hatası). Durum kontrolü tek başına
     yetmiyor. */
  assert.match(SAGLIK, /curl[^\n]*"\$API_URL\/"/, 'kok adrese HTTP yoklamasi yok');
  assert.match(SAGLIK, /landing ön kapısı cevap vermiyor/, 'basarisizlik mesaji yok');
});

test('İZLEME: mevcut kontroller bozulmadı (regresyon)', () => {
  assert.match(SAGLIK, /\$API_URL\/api\/health/, 'public health kontrolu kaybolmus');
  assert.match(SAGLIK, /api\/v1\/health\/deep/, 'deep health kontrolu kaybolmus');
  for (const servis of ['caddy', 'api', 'worker', 'postgres', 'redis']) {
    assert.match(SAGLIK, new RegExp(`required_services=[^\\n]*\\b${servis}\\b`), `${servis} listeden dusmus`);
  }
});
