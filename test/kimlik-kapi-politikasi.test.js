/**
 * E-POSTA DOĞRULAMA KAPISI: SIKI/GEVŞEK POLİTİKASININ İKİ YÖNLÜ NÖBETÇİSİ.
 *
 * ⚠️⚠️ NEDEN VAR (2026-08-28 mutasyon kampanyası). `middleware/auth.js` kendini
 *    "bu politikanın TEK doğru kaynağı" ilan ediyor ama liste DÜZYAZIYDI ve
 *    hiçbir test onu okumuyordu. Ölçüldü: `routes/auth.js`te dört ucun kapısı
 *    `authenticate` -> `authenticateOnboarding` olarak kaydırıldı ve süit
 *    3246/3246 YEŞİL kaldı:
 *      POST /change-password · POST /2fa/enable · POST /invite · POST /logout-all
 *    Politikanın kendi gerekçesi "doğrulanmamış adres bir BAŞKASININ adresi
 *    olabilir". Kapılar kayarsa böyle bir hesap parola değiştirebilir, 2FA
 *    kurabilir ve WORKSPACE DAVETİ gönderebilir.
 *
 * ⚠️⚠️ NÖBETÇİ İKİ YÖNLÜ, bilerek. Yalnız "sıkı olan sıkı kalsın" deseydik,
 *    daraltma turu yapan biri `GET /:tenantId/status` ya da `DELETE /me` gibi
 *    BİLEREK gevşetilmiş uçları sıkıya çeker ve taze kullanıcının Kurulum
 *    ekranı yeniden sessizce bozulurdu (o gevşetmelerin her biri canlıda
 *    ölçülmüş bir kusurun karşılığı; gerekçeler `middleware/auth.js`te).
 *
 * ⚠️ ROTA DOSYALARI IMPORT EDİLMİYOR, kaynak metni okunuyor: `routes/*.js`
 *    import etmek controller -> service zinciriyle Redis bağlantısı açtırıyor ve
 *    süit hermetik (bkz. test/setup.js). Kardeş nöbetçiler
 *    (`tenant-route-guard`, `studio-plan-kapisi`) da aynı gerekçeyle metin okuyor.
 *
 * ⚠️⚠️ TAKMA ADLAR ÇÖZÜLÜYOR, metin aranmıyor. `routes/studio.js`, `routes/edge.js`
 *    ve `routes/insights.js` `authenticateOnboarding as authenticate` diye import
 *    ediyor; rota satırında yazan `authenticate` kelimesi orada GEVŞEK kapı
 *    demek. Adı metin olarak arayan bir nöbetçi tam tersini söylerdi.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { GEVSEK_UCLAR, SIKI_UCLAR } from '../middleware/auth.js';

const KOK = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/** Yorumları ayıklar, satır sayısını korur (bulguyu bulmak kolay olsun). */
function yorumsuz(ham) {
  return ham
    .replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '))
    .replace(/^[ \t]*\/\/.*$/gm, '');
}

/**
 * Bir rota dosyasının kapı haritasını çıkarır.
 *
 * @returns {{rotalar: Map<string, 'SIKI'|'GEVSEK'|null>, dosyaKapisi: 'SIKI'|'GEVSEK'|null}}
 */
function kapiHaritasi(dosya) {
  const kod = yorumsuz(readFileSync(path.join(KOK, dosya), 'utf8'));

  /* 1) `middleware/auth.js` importundan YEREL AD -> GERÇEK AD haritası. */
  const yerel = new Map();
  const imp = kod.match(/import\s*\{([^}]*)\}\s*from\s*'[^']*middleware\/auth\.js'/);
  if (imp) {
    for (const parca of imp[1].split(',')) {
      const m = parca.trim().match(/^(\w+)(?:\s+as\s+(\w+))?$/);
      if (!m) continue;
      if (m[1] === 'authenticate' || m[1] === 'authenticateOnboarding') {
        yerel.set(m[2] || m[1], m[1] === 'authenticate' ? 'SIKI' : 'GEVSEK');
      }
    }
  }

  /* 2) Dosya geneli kapılar (`router.use(x)`), KONUMLARIYLA: Express ara
     katmanları sırayla işliyor, yani blanket kapı yalnız KENDİNDEN SONRA
     tanımlanan rotaları kapsıyor. `routes/tenants.js` ve `routes/gsc.js` tam
     olarak bu sıraya güveniyor (dosyalarının kendi yorumları uyarıyor). */
  const blanket = [...kod.matchAll(/router\.use\(\s*(\w+)\s*\)/g)]
    .filter((m) => yerel.has(m[1]))
    .map((m) => ({ index: m.index, kapi: yerel.get(m[1]) }));

  /* 3) Rota çağrıları. ⚠️ SATIR DEĞİL DENGELİ PARANTEZ: `routes/tenants.js`teki
     `router.post('/', authenticateOnboarding, ...)` çağrısı ÇOK SATIRLI ve
     kapı ikinci satırda; satır bazlı bir tarayıcı onu kapısız sanardı. */
  const rotalar = new Map();
  for (const m of kod.matchAll(/router\.(get|post|put|patch|delete)\(\s*'([^']+)'/g)) {
    let i = m.index + m[0].length - 1;
    let derinlik = 0;
    /* Çağrının başındaki `(` konumundan başlayıp dengeli kapanışı buluyoruz. */
    let bas = kod.indexOf('(', m.index);
    for (i = bas; i < kod.length; i += 1) {
      if (kod[i] === '(') derinlik += 1;
      else if (kod[i] === ')') { derinlik -= 1; if (derinlik === 0) break; }
    }
    const cagri = kod.slice(m.index, i + 1);

    let kapi = null;
    for (const [ad, tur] of yerel) {
      if (new RegExp(`\\b${ad}\\b`).test(cagri.slice(cagri.indexOf(',') + 1))) { kapi = tur; break; }
    }
    if (!kapi) {
      for (const b of blanket) if (b.index < m.index) kapi = b.kapi;
    }
    rotalar.set(`${m[1].toUpperCase()} ${m[2]}`, kapi);
  }

  return { rotalar, blanket };
}

/* Aynı dosyayı defalarca okumayalım. */
const onbellek = new Map();
function harita(dosya) {
  if (!onbellek.has(dosya)) onbellek.set(dosya, kapiHaritasi(dosya));
  return onbellek.get(dosya);
}

const BEKLENEN = { GEVSEK: 'GEVSEK', SIKI: 'SIKI' };

function denetle(liste, beklenen) {
  const sapan = [];
  for (const giris of liste) {
    const h = harita(giris.dosya);
    if (giris.kapsam === 'DOSYA') {
      /* ⚠️ Dosya geneli iddia: "TERS kapıya geçmiş uç var mı". Kapıdan ÖNCE
         tanımlı public uçlar (ör. iyzico callback) `null` döner ve iddianın
         dışında; onları kollayan ayrı nöbetçiler var. */
      const ters = [...h.rotalar.entries()]
        .filter(([, kapi]) => kapi && kapi !== beklenen)
        .map(([k]) => `${giris.dosya} ${k}`);
      sapan.push(...ters);
      const dogru = [...h.rotalar.values()].filter((k) => k === beklenen).length;
      assert.ok(dogru > 0,
        `${giris.dosya}: ${beklenen} kapıda TEK BİR rota bile yok. `
        + 'Dosya yeniden düzenlendiyse GEVSEK_UCLAR/SIKI_UCLAR listesini güncelle.');
      continue;
    }
    const anahtar = `${giris.fiil} ${giris.yol}`;
    const kapi = h.rotalar.get(anahtar);
    assert.ok(kapi !== undefined,
      `${giris.dosya} içinde ${anahtar} rotası bulunamadı (yeniden adlandırıldı mı?). `
      + 'Politika listesi middleware/auth.js içinde; rotayı taşıdıysan listeyi de taşı.');
    if (kapi !== beklenen) sapan.push(`${giris.dosya} ${anahtar} -> ${kapi || 'KAPISIZ'}`);
  }
  return sapan;
}

test('ÖN KOŞUL: politika listeleri dolu ve donmuş', () => {
  assert.ok(SIKI_UCLAR.length >= 9, `SIKI_UCLAR beklenenden kısa (${SIKI_UCLAR.length})`);
  assert.ok(GEVSEK_UCLAR.length >= 10, `GEVSEK_UCLAR beklenenden kısa (${GEVSEK_UCLAR.length})`);
  assert.ok(Object.isFrozen(SIKI_UCLAR) && Object.isFrozen(GEVSEK_UCLAR), 'listeler donmuş değil');
});

test('⚠️⚠️ SIKI listedeki uçların hepsi GERÇEKTEN sıkı kapıda', () => {
  const sapan = denetle(SIKI_UCLAR, BEKLENEN.SIKI);
  assert.deepEqual(sapan, [],
    'Sıkı olması gereken uç(lar) gevşek kapıya kaymış:\n  ' + sapan.join('\n  ') + '\n'
    + 'Politikanın gerekçesi (middleware/auth.js): doğrulanmamış adres bir BAŞKASININ '
    + 'adresi olabilir. Bu uçlar hesabın KONTROLÜNÜ değiştiriyor.');
});

test('⚠️⚠️ GEVŞEK listedeki uçların hepsi GERÇEKTEN gevşek kapıda', () => {
  const sapan = denetle(GEVSEK_UCLAR, BEKLENEN.GEVSEK);
  assert.deepEqual(sapan, [],
    'Bilerek gevşetilmiş uç(lar) sıkı kapıya çekilmiş:\n  ' + sapan.join('\n  ') + '\n'
    + 'Her biri canlıda ölçülmüş bir kusurun karşılığı (ödemesi geçmiş kullanıcı boş panel, '
    + 'Kurulum ekranında 403, sessizce başarısız çıkış). Gerekçeler middleware/auth.js`te.');
});

test('⚠️ takma ad çözümü çalışıyor (metin araması bu üç dosyada TERS cevap verir)', () => {
  /* `routes/studio.js`, `routes/edge.js` ve `routes/insights.js`
     `authenticateOnboarding as authenticate` diye import ediyor. Rota satırında
     yazan kelime `authenticate`, ama kapı GEVŞEK. Bu iddia düşerse yukarıdaki
     iki testin doğru cevabı tesadüf demektir. */
  for (const dosya of ['routes/studio.js', 'routes/edge.js', 'routes/insights.js']) {
    const kaynak = readFileSync(path.join(KOK, dosya), 'utf8');
    assert.match(kaynak, /authenticateOnboarding as authenticate/,
      `${dosya}: takma ad kalıbı değişmiş; bu testin varsayımı eskidi`);
    const h = harita(dosya);
    const gevsek = [...h.rotalar.values()].filter((k) => k === 'GEVSEK').length;
    assert.ok(gevsek > 0, `${dosya}: takma ad çözülemedi, hiçbir rota GEVŞEK görünmüyor`);
  }
});

test('⚠️ politika listesi rota dosyalarıyla ÖRTÜŞÜYOR (ölü giriş yok)', () => {
  /* ⚠️ Ölü giriş = silinmiş bir rotayı koruyormuş gibi duran satır. Liste
     zamanla çürürse nöbetçi işlevini kaybeder; `denetle` zaten "rota bulunamadı"
     diye patlıyor, bu test onu tek yerde toplayıp mesajı okunur yapıyor. */
  const eksik = [];
  for (const giris of [...SIKI_UCLAR, ...GEVSEK_UCLAR]) {
    if (giris.kapsam === 'DOSYA') continue;
    if (!harita(giris.dosya).rotalar.has(`${giris.fiil} ${giris.yol}`)) {
      eksik.push(`${giris.dosya} ${giris.fiil} ${giris.yol}`);
    }
  }
  assert.deepEqual(eksik, [], `Politika listesinde karşılığı olmayan giriş: ${eksik.join(', ')}`);
});
