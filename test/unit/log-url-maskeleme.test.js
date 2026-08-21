/**
 * Regresyon: SORGU DİZESİNDEKİ SIRLAR LOG'A VE SENTRY'YE YAZILMASIN.
 *
 * ⚠️⚠️ BULUNDUĞU HÂL (08-14 üçüncü tur denetimi): `server.js` gövde ayrıştırma
 *    log'unda sorguyu özenle soyuyor ve yorumunda "log'a token yazmanın karşılığı
 *    yok" diyordu, ama 40 satır aşağıda `middleware/errorHandler.js`:
 *      console.error(`[ERROR] ${req.method} ${req.originalUrl} …`)     → ham sorgu
 *      captureException(err, { url: req.originalUrl })                 → ham sorgu
 *    Tetikleme: `?token=…` taşıyan herhangi bir yolda 4xx/5xx (e-posta doğrulama,
 *    şifre sıfırlama, `/davet`). Savunma gerçekte yoktu.
 *
 * ⚠️ İKİNCİ SIZINTI (aynı turda ölçüldü, @sentry/node 8.55.2 kaynağında):
 *    SDK çağıran hiçbir şey vermese bile olaya isteğin tam adresini, çerezleri ve
 *    `Authorization` başlığını kendi ekliyor; giden isteklerin iz kaydına da ham
 *    sorgu dizesini koyuyor. Bu üründe Gemini anahtarı sorguda gidiyor
 *    (`services/citation/gemini.js`), yani sağlayıcı anahtarı Sentry'ye düşebilirdi.
 *
 * ⚠️ Bu dosya AĞSIZ: Sentry hiç başlatılmıyor, temizleyiciler saf fonksiyon
 *    olarak çağrılıyor.
 */

import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import {
  maskeliUrl,
  sentryOlayiniTemizle,
  sentryIziniTemizle,
} from '../../services/observability/urlMask.js';
import { errorHandler, notFoundHandler, hataBaglami, AppError } from '../../middleware/errorHandler.js';
import { mockReq, mockRes } from '../helpers/http.js';
import logger from '../../services/logger.js';

// guvenlik-izin: KASTEN gercekci gorunen SAHTE jeton; maskelemenin calistigini kanitlamak icin var
const GERCEK_TOKEN = 'a3f9c1e7b2d84f60a1c5e9d3b7f2a8c4';

test('maskeliUrl: yol ve anahtarlar kalır, DEĞERLER gider', () => {
  assert.equal(maskeliUrl(`/dogrula?token=${GERCEK_TOKEN}`), '/dogrula?token=***');
  assert.equal(maskeliUrl('/davet?token=abc&ws=42'), '/davet?token=***&ws=***');
  // Sorgusuz adres aynen kalmalı; maskeleme hata ayıklamayı körleştirmemeli.
  assert.equal(maskeliUrl('/api/v1/audit'), '/api/v1/audit');
  // Sentry'nin `request.url` alanı mutlak geliyor.
  assert.equal(
    maskeliUrl(`https://api.okamihub.com/sifre-sifirla?token=${GERCEK_TOKEN}`),
    'https://api.okamihub.com/sifre-sifirla?token=***',
  );
  // Boş sorgu, değersiz parametre, string olmayan girdi: fırlatmamalı.
  assert.equal(maskeliUrl('/x?'), '/x');
  assert.equal(maskeliUrl('/x?debug'), '/x?***');
  assert.equal(maskeliUrl(undefined), '');
  assert.equal(maskeliUrl(null), '');
});

test('maskeliUrl: uzun sorgu log satırını şişirmez (300 karakter tavanı)', () => {
  const uzun = `/api/x?${Array.from({ length: 200 }, (_, i) => `p${i}=deger${i}`).join('&')}`;
  const cikti = maskeliUrl(uzun);
  assert.ok(cikti.length <= 300, `uzunluk: ${cikti.length}`);
  assert.ok(!cikti.includes('deger1'), 'değer sızmamalı');
});

test('errorHandler: log satırında token YOK (ham originalUrl basılmıyor)', () => {
  /* ⚠️⚠️ KURALA BAĞLI, MEKANİZMAYA DEĞİL (08-21 düzeltmesi). Bu test
     `console.error` çağrılarını sayıyordu; `errorHandler` Winston'a geçirilince
     (izlem bağlamı oradan geliyor) DAVRANIŞ hiç değişmediği hâlde kırmızıya
     döndü. Korunan kural aynı ve güvenlikle ilgili: hata satırında ham
     `originalUrl` basılmamalı, yani `?token=…` log'a sızmamalı.
     ⚠️ Yakalama artık logger üzerinden; hata satırı bir gün başka bir kanala
        taşınırsa yine burası kırmızıya döner ve kural yeniden bağlanır. */
  const satirlar = [];
  mock.method(logger, 'error', (satir) => { satirlar.push(String(satir)); });
  mock.method(console, 'error', (satir) => { satirlar.push(String(satir)); });
  try {
    errorHandler(
      new AppError('Doğrulama bağlantısı geçersiz.', 400),
      mockReq({ method: 'GET', originalUrl: `/dogrula?token=${GERCEK_TOKEN}` }),
      mockRes(),
      () => {},
    );
  } finally {
    mock.restoreAll();
  }

  assert.equal(satirlar.length, 1);
  assert.ok(!satirlar[0].includes(GERCEK_TOKEN), `token log'a yazıldı: ${satirlar[0]}`);
  // Yol ve anahtar adı durmalı, yoksa hata ayıklanamaz.
  assert.match(satirlar[0], /\/dogrula\?token=\*\*\*/);
  assert.match(satirlar[0], /-> 400/);
});

test('hataBaglami: Sentry bağlamındaki url de maskeli (captureException aynısını alıyor)', () => {
  const baglam = hataBaglami(mockReq({ method: 'POST', originalUrl: `/api/v1/davet?token=${GERCEK_TOKEN}&ws=7` }), 500);
  assert.deepEqual(baglam, { method: 'POST', url: '/api/v1/davet?token=***&ws=***', statusCode: 500 });
  // req hiç yoksa (process guard yolu) da fırlatmamalı.
  assert.deepEqual(hataBaglami(undefined, 500), { method: undefined, url: '', statusCode: 500 });
});

test('notFoundHandler: 404 mesajı token taşımıyor (mesaj log + istemci + Sentry\'ye gidiyor)', () => {
  let yakalanan = null;
  notFoundHandler(
    mockReq({ method: 'GET', originalUrl: `/dogrula?token=${GERCEK_TOKEN}` }),
    mockRes(),
    (err) => { yakalanan = err; },
  );
  assert.ok(yakalanan instanceof AppError);
  assert.equal(yakalanan.statusCode, 404);
  assert.ok(!yakalanan.message.includes(GERCEK_TOKEN), `404 mesajında token: ${yakalanan.message}`);
  assert.equal(yakalanan.message, 'Route not found: GET /dogrula?token=***');
});

test('sentryOlayiniTemizle: url + çerez + Authorization temizlenir, olay DÜŞMEZ', () => {
  const olay = {
    request: {
      url: `https://api.okamihub.com/dogrula?token=${GERCEK_TOKEN}`,
      query_string: `token=${GERCEK_TOKEN}`,
      cookies: { refresh_token: GERCEK_TOKEN },
      headers: {
        authorization: `Bearer ${GERCEK_TOKEN}`,
        cookie: `refresh_token=${GERCEK_TOKEN}`,
        'x-edge-key': GERCEK_TOKEN,
        'user-agent': 'okami-test',
      },
    },
  };

  const cikti = sentryOlayiniTemizle(olay);
  assert.ok(cikti, 'olay düşürülmemeli (null dönerse hata izleme kaybolur)');
  assert.equal(cikti.request.url, 'https://api.okamihub.com/dogrula?token=***');
  assert.equal(cikti.request.query_string, '[maskelendi]');
  assert.equal(cikti.request.cookies, undefined);
  assert.equal(cikti.request.headers.authorization, '***');
  assert.equal(cikti.request.headers.cookie, '***');
  assert.equal(cikti.request.headers['x-edge-key'], '***');
  // Hata ayıklamaya yarayan başlık korunmalı; temizlik "hepsini sil" olmamalı.
  assert.equal(cikti.request.headers['user-agent'], 'okami-test');

  const tumOlay = JSON.stringify(cikti);
  assert.ok(!tumOlay.includes(GERCEK_TOKEN), 'olayın hiçbir yerinde sır kalmamalı');
});

test('sentryOlayiniTemizle: istek bloğu olmayan/bozuk olay olduğu gibi döner', () => {
  const olay = { exception: { values: [] } };
  assert.equal(sentryOlayiniTemizle(olay), olay);
  assert.equal(sentryOlayiniTemizle(null), null);
  assert.equal(sentryOlayiniTemizle(undefined), undefined);
});

test('sentryIziniTemizle: giden çağrının ham sorgusu (Gemini anahtarı) maskelenir', () => {
  /* @sentry/node 8.55.2: iz kaydında `data.url` sorgusuz ama `data['http.query']`
     HAM. `services/citation/gemini.js` anahtarı sorguda gönderiyor. */
  const iz = {
    category: 'http',
    data: {
      url: 'https://generativelanguage.googleapis.com/v1beta/models/x:generateContent',
      'http.query': `?key=${GERCEK_TOKEN}`,
      'http.method': 'POST',
      status_code: 500,
    },
  };
  const cikti = sentryIziniTemizle(iz);
  assert.ok(cikti, 'iz düşürülmemeli');
  assert.equal(cikti.data['http.query'], '?key=***');
  assert.equal(cikti.data['http.method'], 'POST', 'sorgu dışı alanlara dokunulmamalı');
  assert.ok(!JSON.stringify(cikti).includes(GERCEK_TOKEN));
  // Veri bloğu olmayan iz (ör. log izi) olduğu gibi geçer.
  const duz = { category: 'console', message: 'x' };
  assert.equal(sentryIziniTemizle(duz), duz);
});

test('temizleyiciler Sentry.init\'e GERÇEKTEN bağlı (yalnız tanımlı kalmasın)', async () => {
  /* ⚠️ Bu dosyadaki diğer testler saf fonksiyonları ölçüyor; fonksiyonlar doğru
     olup init'e bağlanmazsa sızıntı aynen sürer. `Sentry.init` yalnız SENTRY_DSN
     varken çalıştığı için burada davranış değil BAĞLANTI denetleniyor. */
  const fs = await import('node:fs');
  const kaynak = fs.readFileSync(new URL('../../services/observability/sentry.js', import.meta.url), 'utf8');
  assert.match(kaynak, /beforeSend:\s*sentryOlayiniTemizle/);
  assert.match(kaynak, /beforeBreadcrumb:\s*sentryIziniTemizle/);
});
