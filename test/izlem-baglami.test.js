/**
 * İZLEM BAĞLAMI — uçtan uca korelasyon nöbetçisi.
 *
 * ⚠️⚠️ NE KORUYOR. "Dünkü ölçümüm neden çalışmadı?" sorusu bugüne kadar log
 *    dosyalarında avlanarak cevaplanıyordu: HTTP isteği, rezervasyon, BullMQ
 *    işi, sağlayıcı çağrısı ve DB yazımı ayrı satırlardı ve aralarında ortak
 *    kimlik YOKTU (tarandı: kod tabanında `requestId`/`correlationId` hiç yok).
 *
 * ⚠️ `services/queue/index.js` BU DOSYADA IMPORT EDİLMİYOR, dosya olarak
 *    okunuyor: o modül BullMQ/Redis bağlantısı açıyor ve süit hermetik
 *    (bkz. test/setup.js); import etmek test sürecini asıyor.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import winston from 'winston';
import Transport from 'winston-transport';
import {
  izlem, izlemId, izlemIle, izlemKimligiUret, kimlikTemizle, traceparentCoz,
  baglamEkle, tasinacakBaglam, isBaglami, TASINAN_ALANLAR,
} from '../services/observability/izlem.js';
import logger from '../services/logger.js';
import { izlemBaglami, gelenKimlik } from '../middleware/izlemBaglami.js';

const KOK = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const oku = (p) => readFileSync(path.join(KOK, p), 'utf8');

/* ─── Kimlik ─── */

test('üretilen kimlik W3C trace-id biçiminde (32 hex)', () => {
  /* ⚠️ Biçim keyfi değil: OpenTelemetry'ye geçildiğinde bu kimlik doğrudan
     trace id olarak kullanılabiliyor. Rastgele bir biçim seçmek o geçişte
     bütün geçmiş kayıtları eşleşmez yapardı. */
  const k = izlemKimligiUret();
  assert.match(k, /^[0-9a-f]{32}$/);
  assert.notEqual(k, izlemKimligiUret(), 'kimlikler tekrar ediyor');
});

test('⚠️⚠️ LOG ENJEKSİYONU: geçersiz kimlik reddediliyor', () => {
  /* Bu değer istemciden geliyor ve HER log satırına yazılıyor. Süzülmezse
     içine satır sonu/JSON kaçışı konarak uydurma log kaydı üretilebilir. */
  const kotu = [
    'abc\ndef', 'abcd1234\r\ninjected', '"; DROP', 'ZZZZ', 'abc', null, undefined, 42, {},
    'a'.repeat(65), '<script>', 'abcd 1234',
  ];
  for (const k of kotu) assert.equal(kimlikTemizle(k), null, `kabul edilmemeliydi: ${JSON.stringify(k)}`);
  assert.equal(kimlikTemizle('ABCDEF12'), 'abcdef12', 'geçerli kimlik normalize edilmiyor');
  assert.equal(kimlikTemizle('  abcdef1234567890  '), 'abcdef1234567890');
});

test('W3C traceparent çözülüyor, bozuk olan reddediliyor', () => {
  const iz = 'a'.repeat(32);
  assert.equal(traceparentCoz(`00-${iz}-${'b'.repeat(16)}-01`), iz);
  assert.equal(traceparentCoz('01-' + iz + '-' + 'b'.repeat(16) + '-01'), null, 'bilinmeyen sürüm kabul edildi');
  assert.equal(traceparentCoz('bozuk'), null);
  assert.equal(traceparentCoz(null), null);
});

/* ─── Bağlam ─── */

test('bağlam asenkron çağrı ağacı boyunca taşınıyor', async () => {
  /* ⚠️ Bu, `AsyncLocalStorage` seçilmesinin bütün gerekçesi: bağlamı elden ele
     geçirmek yüzlerce imza değişikliği ve bir yerde unutulunca sessiz kopma
     demekti. */
  assert.equal(izlem(), null, 'bağlam dışında bağlam görünüyor');
  await izlemIle({ izlemId: 'a'.repeat(32), workspaceId: 'w1' }, async () => {
    assert.equal(izlemId(), 'a'.repeat(32));
    await new Promise((r) => setTimeout(r, 5));
    await Promise.resolve().then(() => {
      assert.equal(izlem().workspaceId, 'w1', 'bağlam zincir içinde kayboldu');
    });
  });
  assert.equal(izlem(), null, 'bağlam çağrı ağacından sızdı');
});

test('kimlik verilmezse üretiliyor (bağlamsız çağrı olmuyor)', () => {
  izlemIle({ kaynak: 'test' }, () => {
    assert.match(izlemId(), /^[0-9a-f]{32}$/);
  });
});

test('baglamEkle zenginleştiriyor, boş değerle ezmiyor', () => {
  izlemIle({ izlemId: 'b'.repeat(32), workspaceId: 'w1' }, () => {
    baglamEkle({ tenantId: 't1' });
    assert.equal(izlem().tenantId, 't1');
    /* ⚠️ Var olan bir alanı null ile ezmek, elimizdeki tek ipucunu silmek olurdu. */
    baglamEkle({ workspaceId: null, tenantId: '', userId: undefined });
    assert.equal(izlem().workspaceId, 'w1', 'null değer var olan alanı ezdi');
    assert.equal(izlem().tenantId, 't1', 'boş dize var olan alanı ezdi');
  });
});

test('bağlam yokken baglamEkle sessizce false dönüyor', () => {
  assert.equal(baglamEkle({ tenantId: 't1' }), false);
});

/* ─── Kuyruk köprüsü ─── */

test('⚠️ iş yüküne bağlamın TAMAMI değil, taşınan alanlar konuyor', () => {
  /* İş yükü Redis'te duruyor; gereksiz alan hem yer hem sızıntı yüzeyi. */
  izlemIle({ izlemId: 'c'.repeat(32), workspaceId: 'w1', rol: 'ADMIN', yol: '/gizli/yol' }, () => {
    const t = tasinacakBaglam();
    assert.deepEqual(Object.keys(t).sort(), ['izlemId', 'workspaceId']);
    assert.equal(t.rol, undefined, 'taşınmaması gereken alan iş yüküne sızdı');
    assert.equal(t.yol, undefined, 'istek yolu iş yüküne sızdı');
  });
});

test('bağlam yokken tasinacakBaglam boş nesne (cron/açılış)', () => {
  assert.deepEqual(tasinacakBaglam(), {});
});

test('isBaglami: iş yükünden bağlam geri kuruluyor', () => {
  const b = isBaglami({ izlem: { izlemId: 'd'.repeat(32), workspaceId: 'w9' }, tenantId: 't9' });
  assert.equal(b.izlemId, 'd'.repeat(32));
  assert.equal(b.workspaceId, 'w9');
  assert.equal(b.tenantId, 't9', 'iş yükünün kendi alanından tenant alınmıyor');
});

test('⚠️⚠️ İŞ YÜKÜ DE DIŞ VERİ: uydurma kimlik temizleniyor', () => {
  /* Kuyruğa erişebilen biri (Redis parolası 08-18\'de eklendi, öncesi
     parolasızdı) iş yüküne enjeksiyon taşıyan bir kimlik yazabilir. */
  const b = isBaglami({ izlem: { izlemId: 'kotu\nsatir' } });
  assert.match(b.izlemId, /^[0-9a-f]{32}$/, 'geçersiz kimlik olduğu gibi kabul edildi');
});

test('isBaglami ek alanları birleştiriyor', () => {
  const b = isBaglami({}, { kaynak: 'job', kuyruk: 'citation', jobId: '42' });
  assert.equal(b.kaynak, 'job');
  assert.equal(b.kuyruk, 'citation');
  assert.equal(b.jobId, '42');
});

test('TASINAN_ALANLAR dondurulmuş (yanlışlıkla büyütülmesin)', () => {
  assert.ok(Object.isFrozen(TASINAN_ALANLAR));
});

/* ─── Logger entegrasyonu (asıl kaldıraç) ─── */

class YakalayiciTransport extends Transport {
  constructor() { super(); this.satirlar = []; }
  log(info, next) { this.satirlar.push(info); next(); }
}

/**
 * Log satırlarını yakalar.
 *
 * ⚠️⚠️ SEVİYE GEÇİCİ OLARAK YÜKSELTİLİYOR. `test/setup.js` süit boyunca
 *    `LOG_LEVEL=error` yapıyor (winston'ı susturmak için) ve winston önce
 *    LOGGER seviyesinde süzüyor, transport'a hiç ulaşmıyor. Bu yüzden
 *    dosya TEK BAŞINA koşarken test yeşil, süit içinde kırmızı oluyordu;
 *    ürün kusuru değil, harness farkı. Seviye `finally`de geri alınıyor ki
 *    sonraki testler yine sessiz koşsun.
 */
function loglariYakala(fn) {
  const y = new YakalayiciTransport();
  const eskiSeviye = logger.level;
  logger.level = 'silly';
  logger.add(y);
  try {
    fn();
  } finally {
    logger.remove(y);
    logger.level = eskiSeviye;
  }
  return y.satirlar;
}

test('⚠️⚠️ HER LOG SATIRI BAĞLAMI TAŞIYOR (çağrı yerine dokunmadan)', () => {
  /* Bu değişikliğin en yüksek kaldıraçlı noktası: depodaki yüzlerce
     `logger.info(...)` çağrısının hiçbirine dokunmadan hepsi kimlik kazanıyor.
     Alternatif her çağrıya elle alan eklemekti; biri unutulunca zincir sessizce
     koparadı. */
  const satirlar = loglariYakala(() => {
    izlemIle({ izlemId: 'e'.repeat(32), workspaceId: 'w5' }, () => {
      logger.info('bağlam içi satır');
    });
    logger.info('bağlam dışı satır');
  });
  const icerde = satirlar.find((s) => s.message === 'bağlam içi satır');
  const disarda = satirlar.find((s) => s.message === 'bağlam dışı satır');
  assert.ok(icerde, 'log satırı yakalanamadı');
  assert.equal(icerde.izlemId, 'e'.repeat(32), 'log satırında izlem kimliği yok');
  assert.equal(icerde.workspaceId, 'w5');
  /* ⚠️ Bağlam yoksa alan EKLENMİYOR: boş `izlemId: null` satırları gürültüden
     başka bir şey üretmezdi. */
  assert.equal(disarda.izlemId, undefined, 'bağlamsız satıra boş kimlik yazıldı');
});

test('çağrının kendi verdiği alan bağlamdakini eziyor', () => {
  /* Çağıran daha spesifik bir tenant biliyorsa (başka tenant adına iş) onunki
     doğrudur. */
  const satirlar = loglariYakala(() => {
    izlemIle({ izlemId: 'f'.repeat(32), tenantId: 'baglam-tenant' }, () => {
      logger.info('ozel', { tenantId: 'cagri-tenant' });
    });
  });
  const satir = satirlar.find((x) => x.message === 'ozel');
  assert.ok(satir, 'log satırı yakalanamadı (seviye süzgeci?)');
  assert.equal(satir.tenantId, 'cagri-tenant');
});

test('⚠️⚠️ HATA SATIRLARI DA ZİNCİRE BAĞLI (üretimde ölçülen açık)', async () => {
  /* ⚠️⚠️ BU TESTİN GERÇEK BİR SEBEBİ VAR. İzlem eklendikten sonra üretimde
     doğrulandı: `X-Request-Id` başlığı geliyordu ama HİÇBİR log satırında
     `izlemId` yoktu. Sebep, `errorHandler`ın `console.error` kullanmasıydı;
     yani Winston'dan geçmiyor, ne izlem kimliği ne JSON yapısı alıyordu.
     Korelasyonun EN ÇOK gerektiği satırlar (4xx/5xx) tam da zincirin
     dışındaydı. `console.error`a geri dönülürse bu test kırmızıya döner. */
  const { errorHandler } = await import('../middleware/errorHandler.js');
  const { mockReq, mockRes } = await import('./helpers/http.js');
  const satirlar = loglariYakala(() => {
    izlemIle({ izlemId: '9'.repeat(32), workspaceId: 'w7' }, () => {
      const err = new Error('test hatası');
      err.statusCode = 404;
      err.isOperational = true;
      errorHandler(err, mockReq({ method: 'GET', originalUrl: '/api/yok' }), mockRes(), () => {});
    });
  });
  const hata = satirlar.find((s) => String(s.message).includes('[ERROR]'));
  assert.ok(hata, 'hata satırı logger üzerinden geçmiyor (console.error mi kullanılıyor?)');
  assert.equal(hata.izlemId, '9'.repeat(32), 'hata satırında izlem kimliği yok');
  assert.equal(hata.statusCode, 404, 'durum kodu ayrı alan olarak yazılmıyor (JSON süzülemez)');
});

/* ─── HTTP kapısı ─── */

function sahteIstek(headers = {}) {
  return { headers, method: 'GET', originalUrl: '/api/test' };
}
function sahteYanit() {
  const h = {};
  return { setHeader: (k, v) => { h[k] = v; }, basliklar: h };
}

test('middleware kimliği üretiyor ve yanıt başlığında bildiriyor', () => {
  const req = sahteIstek();
  const res = sahteYanit();
  let icerdekiId = null;
  izlemBaglami(req, res, () => { icerdekiId = izlemId(); });
  assert.match(res.basliklar['X-Request-Id'], /^[0-9a-f]{32}$/);
  assert.equal(icerdekiId, res.basliklar['X-Request-Id'], 'başlıktaki kimlik bağlamdakiyle aynı değil');
  assert.equal(req.izlemId, icerdekiId);
});

test('gelen geçerli x-request-id devralınıyor (zincir kopmasın)', () => {
  const gelen = 'ab12'.repeat(4);
  const req = sahteIstek({ 'x-request-id': gelen });
  const res = sahteYanit();
  izlemBaglami(req, res, () => {});
  assert.equal(res.basliklar['X-Request-Id'], gelen);
});

test('traceparent x-request-id\'den ÖNCELİKLİ (standart kazanır)', () => {
  const iz = 'c'.repeat(32);
  const req = sahteIstek({ traceparent: `00-${iz}-${'b'.repeat(16)}-01`, 'x-request-id': 'deadbeef' });
  assert.equal(gelenKimlik(req), iz);
});

test('⚠️ GEÇERSİZ gelen kimlik yok sayılıyor, istek DÜŞÜRÜLMÜYOR', () => {
  /* Kötü bir başlık yüzünden gerçek kullanıcıyı reddetmenin anlamı yok. */
  const req = sahteIstek({ 'x-request-id': 'kotu\nsatir' });
  const res = sahteYanit();
  let cagrildi = false;
  izlemBaglami(req, res, () => { cagrildi = true; });
  assert.equal(cagrildi, true, 'geçersiz başlık isteği düşürdü');
  assert.match(res.basliklar['X-Request-Id'], /^[0-9a-f]{32}$/);
});

/* ─── Kablolama nöbetçileri ─── */

test('⚠️⚠️ HER kuyruk iş yükü izlem taşıyor', () => {
  /* Kural: kuyruğa giren her iş bağlamı taşımalı. Biri unutulursa o iş türü
     için zincir tam kuyrukta kopar ve arıza yalnız o türde görünür. */
  const kaynak = oku('services/queue/index.js').replace(/\/\*[\s\S]*?\*\//g, '');
  /* ⚠️ 2026-08-28: `queue.add` çağrıları `izleyiciliEkle` yardımcısına taşındı
     (izleyici sızıntısı düzeltmesi, altı kuyruk tek gövdeden geçiyor). Yalnız
     `.add(` arayan eski desen DAVRANIŞ HİÇ DEĞİŞMEDEN kırmızıya dönüyordu; bu
     dosyanın hemen altındaki "desen ÇAĞRI BİÇİMİNE değil KURALA bağlı" notunun
     birebir tekrarı. Korunan kural aynı: iş adı + iş yükü veren HER çağrı
     `izlem` taşımalı. */
  const cagrilar = [...kaynak.matchAll(/(?:\.add|izleyiciliEkle)\(\s*(?:\w+,\s*)?'[^']+',\s*\{([\s\S]{0,400}?)\}/g)];
  assert.ok(cagrilar.length >= 6, `beklenen >=6 kuyruk ekleme, bulunan ${cagrilar.length}`);
  const izlemsiz = cagrilar.filter((m) => !/izlem/.test(m[1])).length;
  assert.equal(izlemsiz, 0, `${izlemsiz} kuyruk ekleme izlem bağlamı taşımıyor`);
});

test('⚠️ worker işleyicisi bağlamı geri kuruyor', () => {
  /* ⚠️ Desen ÇAĞRI BİÇİMİNE değil KURALA bağlı (2026-08-22): eski hâli
     `izlemIle(isBaglami(job.data` dizisini birebir arıyordu ve bağlamı bir
     kez kurup paylaştıran yeniden düzenlemede DAVRANIŞ HİÇ DEĞİŞMEDEN
     kırmızıya döndü. Korunan kural şu: işlemci `izlemIle` ile sarılı ve bağlam
     iş yükünden (`isBaglami(job.data...)`) kuruluyor. */
  const kaynak = oku('services/queue/worker.js');
  assert.match(kaynak, /izlemIle\(/, 'işlemci izlem bağlamıyla sarılmamış');
  assert.match(kaynak, /isBaglami\(job\.data/,
    'worker iş bağlamını iş yükünden kurmuyor; kuyruğun öbür ucunda zincir kopar');
});

test('⚠️⚠️ dinleyiciler İŞLEMCİNİN kimliğini kullanıyor, YENİ kimlik UYDURMUYOR', () => {
  /* `isBaglami` iş yükünde geçerli kimlik bulamazsa YENİSİNİ üretiyor (işlemci
     için doğru, dinleyici için değil). İlk düzeltmede dinleyiciler onu doğrudan
     çağırıyordu, yani bağlamsız bir işte üç farklı kimlik çıkıyordu.
     Düzeltmeden önce o satırlar kimliksizdi (dürüst boşluk); sonrasında geçerli
     GÖRÜNEN ama hiçbir şeye çözülmeyen bir kimlik taşıyorlardı. Uydurma kimlik,
     kimliksizlikten beter: operatörü yanlış grep'e gönderiyor. */
  const kaynak = oku('services/queue/worker.js');
  assert.match(kaynak, /const isBaglamlari = new Map\(\)/,
    'iş başına bağlam paylaşımı yok: dinleyiciler yeni kimlik uydurur');
  assert.match(kaynak, /isBaglamlari\.get\(/, 'dinleyiciler paylaşılan bağlamı okumuyor');
  assert.match(kaynak, /baglamiBirak\(job\)/, 'bağlam haritası temizlenmiyor: sızıntı');
});

test('⚠️ izlem middleware\'i EN ÖNCE monte ediliyor', () => {
  /* Bundan önce çalışan hiçbir şey bağlam görmez; o hatalar tam da en çok
     arandıkları anda zincire bağlanamaz. */
  const s = oku('server.js');
  const iz = s.indexOf('app.use(izlemBaglami)');
  assert.ok(iz > 0, 'izlemBaglami monte edilmemiş');
  const ilkDiger = s.search(/app\.use\((?!izlemBaglami)/);
  assert.ok(iz <= ilkDiger, 'izlemBaglami ilk middleware değil');
});

test('⚠️ izlem modülü logger import ETMİYOR (döngüsel bağımlılık)', () => {
  /* Logger bu modülü import ediyor; ters yön döngü üretir ve açılışta sessizce
     `undefined` logger'a yol açar. */
  const s = oku('services/observability/izlem.js');
  assert.doesNotMatch(s, /^import .*logger/m, 'izlem.js logger import ediyor: döngüsel bağımlılık');
});

/* ═══════ 2026-08-22: sır sızıntısı nöbetçisi ═══════ */

/** Log satırlarını yakalayan geçici taşıyıcı. */
function satirYakala() {
  const satirlar = [];
  class Yakala extends Transport {
    log(info, next) { satirlar.push(info); next(); }
  }
  const t = new Yakala({ level: 'silly' });
  logger.add(t);
  return { satirlar, birak: () => logger.remove(t) };
}

test('⚠️⚠️ SORGU DİZESİNDEKİ SIR HİÇBİR log satırına yazılmıyor (yalnız hata satırına değil)', () => {
  /* Bu, `services/observability/urlMask.js` başında 08-14'te kaydedilen sınıfın
     ÜÇÜNCÜ dönüşüydü: "savunma gerçekte yoktu, tek bir yerde vardı".
     `izlemBaglami` yolu HAM yazınca `services/logger.js` onu HER seviyeye
     kopyalıyor ve `urlMask` yalnız errorHandler satırını koruyor. Gerçek uçlar:
     `/api/v1/gsc/oauth/callback` ve `/api/auth/google/callback` aynı istek
     içinde `logger.info` atıyor; `?token=` taşıyan doğrulama/sıfırlama/davet
     yolları da aynı yüzeyde. */
  const SIR = 'GIZLI-YETKI-KODU-4x0AX4XfWh';
  const { satirlar, birak } = satirYakala();
  try {
    const req = {
      method: 'GET',
      originalUrl: `/api/v1/gsc/oauth/callback?code=${SIR}&state=eyJhbGciOiJIUzI1NiJ9.GIZLI`,
      headers: {},
    };
    const res = { setHeader() {} };
    izlemBaglami(req, res, () => {
      logger.info('[gsc] bağlantı kuruldu');
      logger.warn('[gsc] state bu tarayıcıya ait değil');
      logger.error('[ERROR] bir şey patladı');
    });
  } finally { birak(); }

  assert.equal(satirlar.length, 3, 'üç satır da yakalanmadı');
  for (const s of satirlar) {
    const hepsi = JSON.stringify(s);
    assert.ok(!hepsi.includes(SIR),
      `sır "${s.level}" seviyesindeki log satırına sızdı: ${s.yol}`);
    assert.ok(!hepsi.includes('eyJhbGciOiJIUzI1NiJ9'),
      `state JWT'si "${s.level}" satırına sızdı`);
  }
  /* Aşırı düzeltme kontrolü: anahtar ADLARI kalmalı, yoksa hata ayıklama körleşir. */
  assert.match(satirlar[0].yol, /code=\*\*\*/);
  assert.match(satirlar[0].yol, /^\/api\/v1\/gsc\/oauth\/callback\?/);
});

test('⚠️ bağlam REZERVE log alanlarını ezemiyor', () => {
  /* Koruma `info[alan] === undefined` idi ve hangi alanın korunduğu FORMAT
     SIRASINA bağlıydı: `timestamp` ve `stack` bu format'tan SONRA eklendiği
     için bağlamdan EZİLEBİLİYORDU. Sonucu: log satırının saati sessizce
     yanlış (toplayıcıda sıralama bozulur) ve sahte bir yığın izi. */
  const { satirlar, birak } = satirYakala();
  try {
    izlemIle({ izlemId: 'a'.repeat(32) }, () => {
      baglamEkle({ timestamp: '1970-01-01T00:00:00.000Z', stack: 'SAHTE', message: 'SAHTE', level: 'error' });
      logger.warn('gercek-mesaj');
    });
  } finally { birak(); }
  const s = satirlar[0];
  assert.equal(s.message, 'gercek-mesaj');
  assert.equal(s.level, 'warn');
  assert.notEqual(s.timestamp, '1970-01-01T00:00:00.000Z', 'bağlam log saatini ezdi');
  assert.notEqual(s.stack, 'SAHTE', 'bağlam sahte yığın izi bastı');
  assert.equal(s.izlemId, 'a'.repeat(32), 'aşırı düzeltme: izlem kimliği de düştü');
});

test('⚠️ Sentry olayına izlem kimliği geçiriliyor', () => {
  /* Operatörün bir olayda İLK açtığı yüzey Sentry; kimlik orada yoksa log
     satırlarına atlanamıyor ve zincir tam da hata yüzeyinde kopuyor. */
  const s = oku('middleware/errorHandler.js');
  assert.match(s, /captureException\(err,\s*\{\s*izlemId/,
    'Sentry olayı izlem kimliği taşımıyor');
});
