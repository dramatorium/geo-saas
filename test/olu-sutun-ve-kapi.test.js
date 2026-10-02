/* ═══════════ 2026-10-02 TURU: ÖLÜ SÜTUN, BOŞ KPI, AÇIK UÇ ═══════════
 *
 * Kullanıcının bildirdiği dört kusur, dördü de aynı sınıftan: EKRAN BİR ŞEY
 * SÖYLÜYOR, ARKASINDA KARŞILIĞI YOK.
 *
 *   20. "Doğrulanmış Artış" KPI'si portföyde SABİT `—` basıyordu; koddaki
 *       yorum bunu "uçta yok" diye gerekçelendiriyordu. Uç sayıyı veremeyecek
 *       durumda değildi, hiç sorulmamıştı. Demo kurgu veriyle dolu olduğu için
 *       kusur yalnız gerçek hesapta görünüyordu.
 *   21. İçerik Fırsatları tablosunun "Hedef motor" sütunu satır şablonunda elle
 *       yazılmış bir tireydi. Veri ölçülüyordu (`coaching.js`), API'ye
 *       taşınmıyordu.
 *   22. `/api/v1/agents/*` uçları yalnız `authenticate` taşıyordu; ekran
 *       panelden kaldırılmıştı ama ücretsiz hesap onay verebiliyor ve harcama
 *       tavanını değiştirebiliyordu. Ekranın görünmemesi yetki sınırı değildir.
 *   24. Kurulum şablonları `location.origin` yazıyordu; `/demo` gerçek panel
 *       olduğu için demoda yerel adres sızıyordu.
 *
 * ⚠️ TARAMA YORUMSUZ METİN ÜZERİNDE: bu dosyadaki iddiaların açıklaması kodda
 *    da yorum olarak duruyor; yorumlar taranırsa nöbetçi kendi gerekçesini
 *    görür ve yalancı-yeşil kalır.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { panelKaynagi, fonksiyonKaynagi } from './helpers/panelKaynak.js';

const oku = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');
/** JS yorumlarını düşer; nöbetçi kendi açıklamasına takılmasın. */
function yorumsuz(kod) {
  return kod.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/^\s*\/\/.*$/gm, ' ');
}

const APP_JS = panelKaynagi();
const PORTFOY = oku('../controllers/dashboardController.js');
const COACHING = oku('../services/insights/coaching.js');
const AGENTS = oku('../routes/agents.js');

/* ───────── 20 · doğrulanmış artış KPI'si ───────── */

test('portföy ucu doğrulanmış iyileştirme sayısını GÖNDERİYOR', () => {
  assert.match(
    PORTFOY, /verifiedLiftCount/,
    'Portföy satırı doğrulanmış iyileştirme sayısını taşımıyor; panel yine tire basar.',
  );
  assert.match(
    PORTFOY, /status:\s*'VERIFIED'/,
    'Sayım VERIFIED koşulundan geçmiyor; her koşu doğrulanmış sayılırsa KPI yalan söyler.',
  );
});

test('panel KPI\'si sabit tire DEĞİL, gelen sayıyı yazıyor', () => {
  const kod = yorumsuz(APP_JS);
  assert.ok(
    !/nums\[2\]\.textContent\s*=\s*'—'/.test(kod),
    'ÖLÇÜLMÜŞ KUSUR: "Doğrulanmış Artış" KPI\'si sabit tire basıyordu.',
  );
  assert.match(kod, /verifiedLiftCount/, 'Panel yeni alanı hiç okumuyor.');
});

test('veri yokken rozet "—" bırakılmıyor, bekleme durumu yazılıyor', () => {
  const kod = yorumsuz(APP_JS);
  const i = kod.indexOf('Doğrulanmış artış, bir iyileştirme yayına alındıktan');
  assert.notEqual(i, -1, 'Boş-durum cümlesi kayboldu.');
  const pencere = kod.slice(i, i + 600);
  assert.match(
    pencere, /liftBadge/,
    'Kart boş-durum cümlesine dönüyor ama başlıktaki rozet markup\'tan gelen tire ile kalıyor.',
  );
});

/* ───────── 21 · hedef motor sütunu ───────── */

test('coaching başarısız sorgu başına MOTOR KIRILIMI üretiyor', () => {
  assert.match(COACHING, /engineBreakdown/, 'Motor kırılımı hiç hesaplanmıyor.');
  assert.match(
    COACHING, /engineVisible/,
    'Yalnız koşu sayısı tutuluyor; "hangi motorda görünmedin" sorusu cevapsız kalır.',
  );
  const i = COACHING.indexOf('failingQueries: failingQueries.slice');
  assert.notEqual(i, -1, 'failingQueries çıktısı bulunamadı.');
  assert.match(
    COACHING.slice(i, i + 700), /engineBreakdown/,
    'Kırılım hesaplanıyor ama API yanıtına konmuyor; panel yine tire basar.',
  );
});

test('motor kırılımı EN KÖTÜDEN iyiye sıralı (hedef = en çok kaybedilen)', () => {
  const fn = new Function(`${fonksiyonKaynagi('function hedefMotorHucresi(q)')}
    const MOTOR_ADI = { gemini: 'Gemini', openai: 'ChatGPT' };
    const esc = (s) => String(s);
    return hedefMotorHucresi;`)();
  const html = fn({
    engineBreakdown: [
      { engine: 'openai', runs: 3, visible: 0, visibilityRate: 0 },
      { engine: 'gemini', runs: 3, visible: 2, visibilityRate: 2 / 3 },
    ],
  });
  assert.match(html, /ChatGPT/, 'İlk sıradaki (en kötü) motor yazılmıyor.');
  assert.match(html, /%0/, 'Oran yazılmıyor; sütun yine bilgi taşımıyor.');
  assert.match(html, /Gemini/, 'Kalan motorlar başlıkta bile görünmüyor.');
});

test('ölçüm yokken UYDURMA motor adı yazılmıyor', () => {
  const fn = new Function(`${fonksiyonKaynagi('function hedefMotorHucresi(q)')}
    const MOTOR_ADI = {};
    const esc = (s) => String(s);
    return hedefMotorHucresi;`)();
  assert.match(fn({}), /—/, 'Veri yokken tire yerine bir şey uyduruluyor.');
  assert.match(fn({ engineBreakdown: [] }), /—/, 'Boş kırılımda tire basılmıyor.');
});

/* ───────── 22 · komuta uçlarının paket kapısı ───────── */

test('komuta uçlarının HEPSİ paket kapısından geçiyor', () => {
  assert.match(AGENTS, /requirePlanFeature/, 'Uçlarda paket kapısı yok.');
  const kod = yorumsuz(AGENTS);
  const rotalar = [...kod.matchAll(/router\.(get|post|put)\(\s*'([^']+)'([^\n]*)/g)];
  assert.ok(rotalar.length >= 6, `Rota sayısı beklenenden az: ${rotalar.length}`);
  for (const [, , yol, kalan] of rotalar) {
    const korumali = kalan.includes('komutaKapisi') || kalan.includes("checkRole(['ADMIN'])");
    assert.ok(
      korumali,
      `ÖLÇÜLMÜŞ KUSUR: ${yol} yalnız oturum istiyordu; ücretsiz hesap onay verebiliyor `
      + 've harcama tavanını değiştirebiliyordu. Ekranın panelden kaldırılmış olması yetki sınırı değil.',
    );
  }
});

/* ───────── 24 · kurulum adresinin demoda sızması ───────── */

test('kurulum şablonları adresi doğrudan `location.origin`den ALMIYOR', () => {
  const kod = yorumsuz(oku('../panel/04-injector.js'));
  assert.ok(
    !/const apiBase = location\.origin;/.test(kod),
    'ÖLÇÜLMÜŞ KUSUR: demoda yerel adres kurulum talimatı olarak gösteriliyordu.',
  );
  assert.match(kod, /kurulumApiAdresi\(\)/, 'Şablonlar ortak yardımcıdan geçmiyor.');
});

test('demo kipinde CANLI adres, gerçek hesapta tarayıcının adresi', () => {
  const kur = (demo) => new Function('demoKipi', 'location', `
    ${fonksiyonKaynagi('function kurulumApiAdresi()')}
    const CANLI_API_ADRESI = 'https://www.okamihub.com';
    return kurulumApiAdresi();`)(demo, { origin: 'http://localhost:3000' });
  assert.equal(
    kur(true), 'https://www.okamihub.com',
    'Demoda yerel adres sızıyor; vitrin ziyaretçisi kendi bilgisayarının adresini görüyor.',
  );
  assert.equal(
    kur(false), 'http://localhost:3000',
    'Gerçek hesapta adres sabitlendi; müşteri eriştiği adresten başkasını görüyor.',
  );
});

test('canlı adres TEK yerde yazılı', () => {
  const kod = oku('../panel/04-injector.js');
  const kac = (kod.match(/https:\/\/www\.okamihub\.com/g) || []).length;
  assert.equal(
    kac, 1,
    'Alan adı birden fazla yere yazılmış; 07-29 taşımasında kopyalanmış adres sessizce geride kalır.',
  );
});
