/**
 * İSTEMCİ ↔ SUNUCU UÇ SÖZLEŞMESİ.
 *
 * ⚠️⚠️ NEDEN VAR (09-06 bulgusu, canlıda doğrulandı). `panel/07-admin.js`
 *    `/api/v1/auth/me` çağırıyordu ama auth router `/api/auth` altına mount
 *    edilmiş; istek HER ZAMAN 404 alıyordu. Çağrı sessiz bir `catch` içindeydi,
 *    o yüzden hiçbir yerde görünmüyordu: İletişim ekranındaki "Mesajınız X
 *    adresiyle iletilecek" cümlesi HİÇ çıkmıyordu ve kimse fark etmedi.
 *    Aynı dosyanın diğer on çağrısı doğru adresi kullanıyordu; tek harflik bir
 *    sapma, tamamen görünmez bir arıza.
 *
 * ⚠️⚠️ BU, DEPODA TEKRAR EDEN SINIFIN İSTEMCİ TARAFI: "kod pakette var ama
 *    çağrılan şey yok". Aynısı WordPress eklentisinde de yaşandı (gövde
 *    yazıcısı var olmayan bir uca gidiyordu, hata yolu boş liste döndürdüğü
 *    için sayfa "değişiklik yok" görünüyordu).
 *
 * ⚠️ YÖNTEM DE KARŞILAŞTIRILIYOR: yalnız yolu eşleştirmek, `GET` beklenen bir
 *    ucu `POST` ile çağıran bir istemciyi kaçırırdı ve Express o durumda 404
 *    döndürüyor (405 değil), yani arıza yine sessiz olurdu.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const KOK = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const oku = (p) => readFileSync(path.join(KOK, p), 'utf8');
const yorumsuz = (s) => s.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/^\s*\/\/.*$/gm, ' ');

/**
 * Yolu karşılaştırılabilir biçime indirger.
 *
 * ⚠️ Değişken segmentler (`${...}`, `:ad`) tek bir işarete iniyor; sabit
 *    segmentler AYNEN kalıyor. Hepsini `:p` yapmak, `/discover` ile
 *    `/manifest` arasındaki farkı silerdi ve nöbetçi her şeyi eşleşmiş sanardı.
 */
function normalize(yol) {
  return yol
    .split('?')[0]
    .replace(/\$\{[^}]*\}/g, ':p')
    .replace(/\/:[A-Za-z_]\w*/g, '/:p')
    .replace(/\/+/g, '/')
    .replace(/\/$/, '') || '/';
}

/** `server.js` mount tablosu + rota dosyaları -> tanımlı (YÖNTEM, yol) kümesi. */
function tanimliUclar() {
  const sunucu = yorumsuz(oku('server.js'));
  const mount = new Map();
  for (const m of sunucu.matchAll(/app\.use\('([^']+)',\s*(\w+)\)/g)) {
    if (!mount.has(m[2])) mount.set(m[2], []);
    mount.get(m[2]).push(m[1]);
  }
  const ithal = new Map();
  for (const m of sunucu.matchAll(/import\s+(\w+)\s+from\s+'\.\/routes\/([\w.]+)\.js'/g)) {
    ithal.set(m[1], `routes/${m[2]}.js`);
  }

  const kume = new Set();
  for (const [degisken, tabanlar] of mount) {
    const dosya = ithal.get(degisken);
    if (!dosya) continue;
    let kaynak;
    try { kaynak = yorumsuz(oku(dosya)); } catch { continue; }
    for (const taban of tabanlar) {
      for (const r of kaynak.matchAll(/router\.(get|post|put|patch|delete)\(\s*'([^']*)'/g)) {
        kume.add(`${r[1].toUpperCase()} ${normalize(`${taban.replace(/\/$/, '')}/${r[2].replace(/^\//, '')}`)}`);
      }
    }
  }
  return kume;
}

/** Panel/statik istemci dosyalarındaki `api(...)` çağrıları. */
function istemciCagrilari() {
  const dosyalar = [
    ...readdirSync(path.join(KOK, 'panel')).filter((f) => f.endsWith('.js')).map((f) => `panel/${f}`),
    ...readdirSync(path.join(KOK, 'public')).filter((f) => f.endsWith('.js')).map((f) => `public/${f}`),
  ];
  const cikti = [];
  for (const d of dosyalar) {
    const s = yorumsuz(oku(d));
    for (const m of s.matchAll(/api\(\s*[`'"]([^`'"]+)[`'"]/g)) {
      const yol = m[1];
      if (!yol.startsWith('/api')) continue;
      /* Sonu `/` olan dize bir ÖNEK: değişken sonraki satırda ekleniyor ve
         tam adres statik olarak bilinemiyor. */
      if (yol.endsWith('/')) continue;
      /* ⚠️⚠️ YÖNTEM, ÇAĞRININ KENDİ ARGÜMAN LİSTESİNDEN OKUNUYOR. İki basit
         yol da yanlış çıktı ve ikisi de SAHTE BULGU üretti:
           1. Seçenek nesnesini `\{...\}` diye yakalamak: iç içe bir `body: {}`
              varsa kapanış parantezi pencerenin ötesine düşüyor, eşleşme
              başarısız oluyor ve doğru yazılmış bir `POST` sessizce `GET`
              sayılıyordu.
           2. Sabit karakterlik pencere: KOMŞU bir çağrının `method`unu
              kapıyor ve seçeneksiz bir `GET` çağrısı `POST` sanılıyordu.
         Şimdi `api(` parantezinden başlayıp DENGELİ kapanışa kadar okunuyor. */
      const acilis = s.indexOf('(', m.index);
      let derinlik = 0;
      let son = acilis;
      for (let i = acilis; i < s.length && i < acilis + 4000; i += 1) {
        if (s[i] === '(') derinlik += 1;
        else if (s[i] === ')') { derinlik -= 1; if (derinlik === 0) { son = i; break; } }
      }
      const argumanlar = s.slice(acilis, son + 1);
      const ym = argumanlar.match(/method\s*:\s*['"](\w+)['"]/);
      cikti.push({ dosya: d, yol, yontem: (ym ? ym[1] : 'GET').toUpperCase() });
    }
  }
  return cikti;
}

test('nöbetçi gerçekten bir şey inceliyor (boşa dönmüyor)', () => {
  /* Desen bozulursa sıfır çağrı gezip "sorun yok" demek, kontrolün sessizce
     kapanması olurdu. */
  assert.ok(tanimliUclar().size >= 150, `tanımlı uç sayısı beklenenden az: ${tanimliUclar().size}`);
  assert.ok(istemciCagrilari().length >= 50, `istemci çağrısı beklenenden az: ${istemciCagrilari().length}`);
});

test('⚠️⚠️ PANELİN ÇAĞIRDIĞI HER ADRESİN SUNUCUDA KARŞILIĞI VAR', () => {
  const tanimli = tanimliUclar();
  const yollar = new Set([...tanimli].map((k) => k.slice(k.indexOf(' ') + 1)));

  /* ⚠️⚠️ DEĞİŞKEN SEGMENT JOKER SAYILIYOR, HER ŞEY DEĞİL. `${uc}` gibi bir
     segmentin değeri çalışma anında belli oluyor (`discover` ya da
     `discover-sitemap`); onu literal bir segmentle eşleştirmemek SAHTE BULGU
     üretirdi. Ama joker YALNIZ o segmente uygulanıyor: segment SAYISI ve
     literal segmentler aynen karşılaştırılıyor, yani `/auth/me` ile
     `/v1/auth/me` hâlâ eşleşmiyor ve asıl bulgu yakalanmaya devam ediyor. */
  const parcala = (y) => y.split('/').filter(Boolean);
  const uyuyor = (istemci, sunucu) => {
    const a = parcala(istemci);
    const b = parcala(sunucu);
    if (a.length !== b.length) return false;
    return a.every((p, i) => p === ':p' || b[i] === ':p' || p === b[i]);
  };

  const eksik = [];
  for (const { dosya, yol, yontem } of istemciCagrilari()) {
    const n = normalize(yol);
    const yolAdaylari = [...yollar].filter((y) => uyuyor(n, y));
    if (!yolAdaylari.length) {
      eksik.push(`${dosya}: ${yontem} ${yol}  (böyle bir yol yok)`);
      continue;
    }
    const yontemUyan = yolAdaylari.some((y) => tanimli.has(`${yontem} ${y}`));
    if (!yontemUyan) {
      const varOlan = [...tanimli]
        .filter((k) => yolAdaylari.includes(k.slice(k.indexOf(' ') + 1)))
        .map((k) => k.split(' ')[0]);
      eksik.push(`${dosya}: ${yontem} ${yol}  (yol var, yöntem yok; tanımlı: ${[...new Set(varOlan)].join(',')})`);
    }
  }

  assert.deepEqual(eksik, [],
    'İstemci, sunucuda karşılığı olmayan bir adrese gidiyor. Express eşleşmeyen '
    + 'yolda 404 döndürüyor (405 değil), yani arıza SESSİZ kalır.\n  ' + eksik.join('\n  '));
});

test('⚠️ auth uçları `/api/auth` altında, `/api/v1/auth` altında değil', () => {
  /* Bulgunun somut hâli: bu iki taban karışınca 404 alan çağrı, sessiz
     `catch` yüzünden hiçbir yerde görünmüyordu. */
  const sunucu = yorumsuz(oku('server.js'));
  assert.match(sunucu, /app\.use\('\/api\/auth', authRouter\)/, 'auth router beklenen tabanda değil');
  assert.ok(!/app\.use\('\/api\/v1\/auth'/.test(sunucu), 'ikinci bir auth tabanı açılmış');

  for (const { dosya, yol } of istemciCagrilari()) {
    assert.ok(!yol.startsWith('/api/v1/auth'), `${dosya}: ${yol} yanlış tabanı kullanıyor`);
  }
});
