/**
 * SEMANTİK SERVİS: SOĞUK BAŞLANGIÇ VE BELLEK TAVANI.
 *
 * 08-16 ölçümü sırasında iki açık bulundu ve ikisi de SESSİZ sınıfından:
 *
 * 1. Modeller `nlp.py` içinde LAZY yükleniyordu ve `/warm-up` ucunu hiçbir yer
 *    çağırmıyordu. Her yeniden başlatmadan sonraki İLK gerçek istek torch + iki
 *    BERT'i diskten yüklemeyi bekliyordu (tipik 5-20 sn). Çağıranın zaman aşımı
 *    5000 ms'ydi → istek kopar, `pythonBridge.js` boş skora düşer, hiçbir yerde
 *    hata görünmez. Üretimde 30 günde yaşanmamıştı ama açık duruyordu.
 * 2. `docker-compose.yml`de semantic servisinin BELLEK TAVANI yoktu; ölçülen
 *    kullanım 1,93 GB. Aynı dosyada `render` 1536m, tor'lar 256m ile sınırlı.
 *
 * ⚠️ `/health` bu işi ÇÖZMÜYOR ve çözmemeli: model yüklemeden 357 ms'de 200
 *    dönüyor, yani soğuk servis "yeşil" görünüyor. Hazır olmayı `/ready`
 *    söylüyor. `/health`in davranışı bilerek korundu (`healthcheck.sh` onu
 *    kullanıyor).
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const KOK = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const oku = (p) => readFileSync(path.join(KOK, p), 'utf8');

/** docker-compose.yml içindeki `semantic:` bloğu. */
function semanticBlogu() {
  const s = oku('docker-compose.yml');
  const bas = s.indexOf('\n  semantic:');
  assert.notEqual(bas, -1, 'compose içinde semantic servisi yok.');
  const sonraki = s.indexOf('\n  render:', bas);
  return s.slice(bas, sonraki === -1 ? undefined : sonraki);
}

test('semantic servisinin BELLEK TAVANI var', () => {
  const blok = semanticBlogu();
  assert.match(blok, /mem_limit:\s*\d+/,
    'semantic tavansız: sızıntı hâlinde OOM killer postgres ya da api\'yi alabilir.');
});

test('sağlık kontrolü /ready yokluyor, /health değil', () => {
  /* ⚠️ Fark kritik: `/health` modelleri yüklemeden 200 dönüyor. Healthcheck ona
     bakarsa soğuk servis sağlıklı sayılır ve bu düzeltmenin tamamı boşa gider. */
  const blok = semanticBlogu();
  assert.match(blok, /healthcheck:/, 'semantic servisinde healthcheck yok.');
  assert.match(blok, /\/ready/, 'healthcheck /ready ucunu yoklamıyor.');
  assert.ok(!/test:.*8000\/health/.test(blok),
    'healthcheck /health yokluyor: soğuk servis yeşil görünür.');
  assert.match(blok, /start_period:\s*\d+s/,
    'start_period yok: ilk model yüklemesi sırasında konteyner sağlıksız sayılır.');
});

test('servis AÇILIŞTA ısınıyor (lazy yüklemeyi ilk isteğe bırakmıyor)', () => {
  const py = oku('geo-semantic-service/main.py');
  assert.match(py, /lifespan/, 'açılış kancası yok: modeller ilk isteğe kadar yüklenmiyor.');
  assert.match(py, /nlp\.warm_up\(\)/, 'açılışta warm_up çağrılmıyor.');
  /* ⚠️ Isınma ARKA PLANDA ve hatası yutuluyor olmalı: aksi hâlde model
     yüklenemezse servis komple ayağa kalkmaz ve bu düzeltme yeni bir düşme
     yolu açar. */
  assert.match(py, /asyncio\.to_thread/, 'ısınma bloklayan çağrıyı ayrı iş parçacığına almıyor.');
  assert.match(py, /except Exception/, 'ısınma hatası yutulmuyor: servis hiç açılmayabilir.');
});

test('/ready modeller yüklenene kadar 503 dönüyor, /health hep 200', () => {
  const py = oku('geo-semantic-service/main.py');
  const ready = py.slice(py.indexOf('def ready('));
  assert.match(ready, /status_code = 503/, '/ready hazır değilken 503 dönmüyor.');
  const health = py.slice(py.indexOf('def health('), py.indexOf('def ready('));
  assert.ok(!health.includes('503'),
    '/health 503 dönmeye başlamış; healthcheck.sh onu kullanıyor, davranışı korunmalı.');
});

test('çağıran tarafın zaman aşımı soğuk başlangıçtan uzun', () => {
  /* Ölçülen soğuk yükleme 5-20 sn. Varsayılan 5000 ms ise ilk istek sessizce
     boş skora düşer. */
  const env = oku('config/env.js');
  const blok = env.slice(env.indexOf('SEMANTIC_TIMEOUT_MS:'), env.indexOf('RENDER_SERVICE_URL:'));
  const m = blok.match(/default:\s*(\d+)/);
  assert.ok(m, 'SEMANTIC_TIMEOUT_MS varsayılanı okunamadı.');
  assert.ok(Number(m[1]) >= 15000,
    `zaman aşımı ${m[1]} ms; ölçülen soğuk yükleme 5-20 sn, ilk istek kopar.`);
});
