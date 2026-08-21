/**
 * DEPLOY SAĞLIK KONTROLÜ — geri almayı tetikleyen tek şey.
 *
 * ⚠️⚠️ NEDEN VAR. `scripts/ops/deploy-local.sh` sağlıksız deploy'u otomatik geri
 *    alıyor, ama geri almayı tetikleyen kontrol ne kadar zayıfsa koruma o kadar
 *    zayıf. 08-21'e kadar kontrol ÜÇ HTTP 200'den ibaretti ve şu üç felaket
 *    sınıfı YEŞİL geçiyordu:
 *      · veritabanı/Redis erişilemez  -> sayfalar açılır, hiçbir iş koşmaz
 *      · kimlik doğrulama düşmüş      -> korumalı uçlar HERKESE açık
 *      · panel paketi üretilmemiş     -> giriş yapan kullanıcı boş ekran görür
 *    Bu dosya o üç kontrolün yerinde kalmasını kolluyor. Biri sessizce
 *    silinirse otomatik geri alma o sınıfı bir daha hiç görmez.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const KOK = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const BETIK = readFileSync(path.join(KOK, 'scripts/ops/deploy-local.sh'), 'utf8');

/** `saglik_ok()` fonksiyonunun gövdesi. */
function saglikGovdesi() {
  const bas = BETIK.indexOf('saglik_ok() {');
  assert.notEqual(bas, -1, 'saglik_ok() fonksiyonu bulunamadı');
  const son = BETIK.indexOf('\n}', bas);
  return BETIK.slice(bas, son);
}

test('temel üç kontrol duruyor (Express, ön kapı, Next yönlendirmesi)', () => {
  /* Bu üçü 08-08 cutover'ında eklendi: tek noktaya dönmek, Next çökse bile
     deploy'u başarılı saydırıyordu. */
  const g = saglikGovdesi();
  assert.match(g, /\/api\/health/, 'Express kontrolü düştü');
  assert.match(g, /"\$API\/"/, 'ön kapı kontrolü düştü');
  assert.match(g, /\/sss/, 'Next yönlendirme kontrolü düştü (sessiz cutover hatası görünmez olur)');
});

test('⚠️⚠️ BAĞIMLILIK kontrolü: /deep çağrılıyor', () => {
  /* Uç zaten VARDI (veritabanı + Redis + kuyruk gecikmesi, DB/Redis düşükse
     503) ama deploy onu hiç çağırmıyordu; "site açılıyor ama hiçbir iş
     koşmuyor" hâli başarılı deploy sayılıyordu. */
  const g = saglikGovdesi();
  assert.match(g, /health\/deep/,
    'deploy artık bağımlılıkları doğrulamıyor: veritabanı/Redis düşükken deploy YEŞİL geçer');
  assert.match(g, /X-Health-Token/, '/deep jetonsuz çağrılıyor: 401 alır ve kontrol anlamsızlaşır');
});

test('⚠️ jeton yoksa deploy DÜŞÜRÜLMÜYOR, uyarılıyor', () => {
  /* Kontrol eklendiği gün GEO_HEALTH_TOKEN üretimde ayarlı değildi. Her
     deploy'u kırmak, eklenen korumadan çok daha büyük zarar verirdi. */
  const g = saglikGovdesi();
  assert.match(g, /ATLANDI/,
    'jeton yokken deploy kırılıyor: koruma eklemek üretimi durdurmamalı');
});

test('⚠️⚠️ KİMLİK DOĞRULAMA kontrolü: korumalı uç 401 dönmeli', () => {
  /* Bugünkü kontrolün tamamen kaçırdığı felaket sınıfı: middleware zinciri
     bozulup uç herkese açılsa üç HTTP 200 kontrolü de yeşil kalırdı.
     ⚠️ Burada "başarısız istek" SAĞLIK işaretidir; 200 gelmesi arızadır. */
  const g = saglikGovdesi();
  assert.match(g, /api\/admin\/teshis/, 'korumalı uç kontrolü düştü');
  assert.match(g, /!=\s*"401"/,
    '401 beklentisi kalkmış: kimlik doğrulama düşse bile deploy yeşil geçer');
});

test('⚠️ PANEL PAKETİ kontrolü: /app.js boyutu sınanıyor', () => {
  /* Panel dokuz parçadan birleştirilip servis ediliyor. Birleştirme bozulursa
     dosya 404 ya da çok küçük döner; sayfalar 200 verse bile giriş yapan
     kullanıcı boş ekran görür. */
  const g = saglikGovdesi();
  assert.match(g, /app\.js/, 'panel paketi kontrolü düştü');
  assert.match(g, /size_download/, 'boyut ölçülmüyor: 404 gövdesi de "200" sayılabilir');
});


test('⚠️⚠️ /deep 401 YAPILANDIRMA hatası sayılıyor, ARIZA değil', () => {
  /* ⚠️⚠️ BU AYRIM PAHALIYA ÖĞRENİLDİ (08-21). Kontrol ilk konduğunda 401 ile
     503 aynı kovadaydı: jeton adı yanlış olduğu için /deep 401 döndü, deploy
     DÜŞTÜ, geri alma koştu, sonra geri alınan sürüm de aynı 401'i aldığı için
     "rollback sonrası DA sağlıksız" alarmı verdi. Oysa site tamamen ayaktaydı
     (/, /api/health, /sss hepsi 200); yanlış olan tek şey ops betiklerinin
     GEO_HEALTH_TOKEN, uygulamanın HEALTH_CHECK_TOKEN okumasıydı.
     Yapılandırma hatası yüzünden ÇALIŞAN bir sürümü geri almak, korumanın
     kendisinden daha büyük zarar. */
  const g = saglikGovdesi();
  assert.match(g, /401\|403/,
    '401/403 ayrı ele alınmıyor: jeton yanlışsa çalışan sürüm geri alınır');
  /* Gerçek arıza (503 vb.) yine deploy'u düşürmeli. */
  assert.match(g, /\*\)[\s\S]{0,200}return 1/,
    'beklenmeyen durum kodu deploy\'u düşürmüyor: gerçek arıza sessizce geçer');
});

test('⚠️ sağlık kontrolü YAZMA yapmıyor (yan etkisiz olmalı)', () => {
  /* Deploy sırasında 30 kez tekrarlanıyor; yazan bir kontrol her deploy'da
     30 kayıt üretir ya da kota tüketir. */
  /* ⚠️ Tespit YALNIZ `curl` satırlarına bakıyor. İlk hâli tüm gövdeyi tarıyordu
     ve `tr -d '\r'` içindeki `-d`yi yazma bayrağı sandı; yanlış alarm veren bir
     nöbetçi ilk fırsatta kapatılır. */
  const yazmaBayragi = /-X\s*(POST|PUT|PATCH|DELETE)\b|--data\b|\s-d\s+['"]/;
  const suclu = saglikGovdesi()
    .split('\n')
    .filter((satir) => /\bcurl\b/.test(satir) && yazmaBayragi.test(satir));
  assert.deepEqual(suclu, [],
    `sağlık kontrolü yazma isteği gönderiyor (her deploy yan etki üretir):\n  ${suclu.join('\n  ')}`);
});

test('⚠️ geri alma yolu hâlâ bağlı', () => {
  /* Kontrolü güçlendirmek, başarısızlıkta geri alınmıyorsa işe yaramaz. */
  assert.match(BETIK, /if saglik_ok; then ok=1; break; fi/, 'sağlık döngüsü değişmiş');
  assert.match(BETIK, /rsync -a --delete .*"\$PREV"/, 'geri alma adımı bulunamadı');
});
