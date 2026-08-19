/**
 * ÖLÜ AYAR NÖBETÇİSİ — koddan okunan her `env.X`, şemada TANIMLI olmalı.
 *
 * ⚠️⚠️ YAKALADIĞI HATA SINIFI, SESSİZ OLANLARDAN. `config/env.js` içindeki
 *    `loadConfig()` `env` nesnesini YALNIZ `SCHEMA` anahtarlarından kuruyor ve
 *    `Object.freeze` ediyor. Şemada olmayan bir anahtar `.env`'de yazılı olsa
 *    bile `undefined` gelir. Kod tarafı neredeyse her zaman
 *    `Number(env.X) || sabit` ya da `env.X || sabit` yazdığı için hiçbir hata
 *    çıkmaz: değer sessizce sabite düşer ve ayar SONSUZA KADAR ayarlanamaz olur.
 *
 * ⚠️ Bu, kod okunarak fark edilmiyor. 2026-08-19 taramasında ALTI ölü ayar
 *    bulundu ve ikisi güvenlik ayarıydı:
 *      · `AUTH_LOCK_WINDOW_MIN` / `AUTH_LOCK_EMAIL_MAX` / `AUTH_LOCK_IP_MAX` /
 *        `AUTH_HARD_LOCK_MAX` — kaba kuvvet kilidinin dört eşiği. Kodun kendi
 *        yorumu "env ile ayarlanabilir (prod .env'e eklemek GEREKMEZ)" diyordu;
 *        ilk yarısı yanlıştı ve operatörün elinde hiçbir kaldıraç yoktu.
 *      · `ANALYSIS_RUN_KEEP` / `DLQ_RETENTION_DAYS` — saklama pencereleri.
 *
 * ⚠️ İKİ MEŞRU İSTİSNA VAR, ikisi de bilerek:
 *   1. `process.env.X` — şemayı BİLEREK atlayan okuma. Depoda gerekçesi yazılı
 *      örnekler var (`config/plans.js` → `BILLING_TEST_PAKETI`: env modülü
 *      önbellekte bir kez değerlendiği için bayrağı test içinde değiştirmek
 *      işe yaramıyordu). `process.env` gerçek bir okuma, ölü değil.
 *   2. `workers/` — orası Cloudflare Worker; oradaki `env` bizim yapılandırma
 *      modülümüz değil, platformun binding nesnesi (`ASSETS_API`, `EDGE_KEY`,
 *      `TENANT_ID` oradan gelir). Bu klasör kapsam dışı.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const kok = fileURLToPath(new URL('../../', import.meta.url));

/* Şemanın kendisi. Anahtarlar iki boşluk girintili tek seviyede duruyor;
   iç içe nesnelerin alanları (`type:`, `default:`…) küçük harfle başladığı
   için bu desen onları almıyor. */
function semaAnahtarlari() {
  const metin = readFileSync(`${kok}config/env.js`, 'utf8');
  const bas = metin.indexOf('const SCHEMA');
  assert.ok(bas > 0, 'config/env.js icinde SCHEMA bulunamadi');
  const govde = metin.slice(bas);
  return new Set([...govde.matchAll(/^ {2}([A-Z][A-Z0-9_]*):\s*\{/gm)].map((m) => m[1]));
}

/* ⚠️ `config/env.js` KAPSAM DIŞI: şemanın kendisi orada tanımlanıyor ve
      `loadConfig` içinde anahtarlar üzerinde dönülüyor. */
const TARANAN_KLASORLER = ['controllers', 'services', 'middleware', 'routes'];
const TARANAN_DOSYALAR = ['server.js', 'config/plans.js'];

function jsDosyalari(dizin) {
  const cikti = [];
  for (const ad of readdirSync(dizin)) {
    const yol = `${dizin}/${ad}`;
    if (statSync(yol).isDirectory()) cikti.push(...jsDosyalari(yol));
    else if (ad.endsWith('.js')) cikti.push(yol);
  }
  return cikti;
}

test('⚠️⚠️ ENV: koddan okunan her `env.X` semada TANIMLI (olu ayar yok)', () => {
  const sema = semaAnahtarlari();
  assert.ok(sema.size > 50, `sema ayristirilamadi, yalniz ${sema.size} anahtar bulundu`);

  const dosyalar = [
    ...TARANAN_KLASORLER.flatMap((d) => jsDosyalari(`${kok}${d}`)),
    ...TARANAN_DOSYALAR.map((d) => `${kok}${d}`),
  ];
  assert.ok(dosyalar.length > 100, `tarama bos calisiyor, yalniz ${dosyalar.length} dosya`);

  const olu = [];
  for (const yol of dosyalar) {
    const metin = readFileSync(yol, 'utf8');
    /* Negatif geriye-bakış `process.` okumalarını eliyor: onlar gerçek ve
       bilerek şema dışı. Sondaki `(?![A-Z0-9_])` `env.FOO_BAR`ı yarım
       yakalamayı engelliyor. */
    for (const m of metin.matchAll(/(?<!process\.)\benv\.([A-Z][A-Z0-9_]*)(?![A-Z0-9_])/g)) {
      const anahtar = m[1];
      if (sema.has(anahtar)) continue;
      const satir = metin.slice(0, m.index).split('\n').length;
      olu.push(`${yol.replace(kok, '')}:${satir} -> env.${anahtar}`);
    }
  }

  assert.deepEqual(
    [...new Set(olu)].sort(), [],
    'Bu anahtarlar koddan OKUNUYOR ama config/env.js SCHEMA icinde YOK. '
    + 'Deger her zaman `undefined` gelir ve `|| sabit` yedegine duser, yani '
    + `.env ile AYARLANAMAZ. Semaya ekle ya da bilerek atliyorsan process.env kullan:\n${olu.join('\n')}`,
  );
});

test('ENV: `AUTH_LOCK_*` esikleri gercekten .env ile degistirilebiliyor', async () => {
  /* ⚠️ Yukarıdaki nöbetçi YAPISAL (şemada var mı). Bu DAVRANIŞSAL: değeri
     gerçekten geçiriyor mu. İkisi ayrı, çünkü şemaya eklenip `min`/`max`
     kuralı yanlış yazılırsa anahtar şemada görünür ama doğrulama onu reddeder
     ve süreç açılışta patlar. */
  const { execFileSync } = await import('node:child_process');
  const cikti = execFileSync(
    process.execPath,
    ['-e', "import('./config/env.js').then(m=>console.log(JSON.stringify({e:m.default.AUTH_LOCK_EMAIL_MAX,h:m.default.AUTH_HARD_LOCK_MAX})))"],
    { cwd: kok, encoding: 'utf8', env: { ...process.env, AUTH_LOCK_EMAIL_MAX: '9', AUTH_HARD_LOCK_MAX: '42' } },
  );
  const son = cikti.trim().split('\n').at(-1);
  assert.deepEqual(JSON.parse(son), { e: 9, h: 42 }, 'esikler .env ile degismiyor, anahtarlar yine olu');
});

test('ENV: sert kilit esigi yumusak esigin ALTINA dusurulemez (varsayilanlar)', async () => {
  /* ⚠️ İkisi farklı iş yapıyor: yumuşak kilit yalnız YANLIŞ parolayı reddeder,
     sert kilit DOĞRU parolayı da reddeder. Sert eşik yumuşağın altına inerse
     parolasını birkaç kez yanlış yazan gerçek kullanıcı kilitlenir; bu tam
     olarak 08-18'de ölçülerek reddedilen davranış. */
  const { default: env } = await import('../../config/env.js');
  assert.ok(
    Number(env.AUTH_HARD_LOCK_MAX) > Number(env.AUTH_LOCK_EMAIL_MAX),
    `sert esik (${env.AUTH_HARD_LOCK_MAX}) yumusak esikten (${env.AUTH_LOCK_EMAIL_MAX}) buyuk olmali`,
  );
});
