/**
 * NÖBETÇİ: `Json?` kolonuna düz `null` YAZILMASIN.
 *
 * ⚠️⚠️ SINIF (bu depoda ÜÇÜNCÜ kez çıktı): Prisma'da opsiyonel bir `Json` alanına
 *    düz JS `null` yazmak `PrismaClientValidationError` (HTTP 500) veriyor; doğru
 *    yazım `Prisma.DbNull` (kolonu SQL NULL yapar) ya da `Prisma.JsonNull` (JSON
 *    'null' değerini yazar). Görülen üç örnek:
 *      1. `controllers/authController.js` → notificationPrefs (düzeltilmiş, yorumu duruyor)
 *      2. `services/boost/contentMonitor.js` → "işlenmedi" kaydı (08-14; kolonlar
 *         bu yüzden Json? DEĞİL, dört nullable skaler yapıldı)
 *      3. `controllers/queryController.js` → queryWeights, ÜÇ ayrı yol
 *         ("Sorguları yeniden üret" ucu gerçek istemciyle patlıyordu)
 *
 * ⚠️⚠️ NEDEN STATİK NÖBETÇİ: sahte Prisma (`test/helpers/fakePrisma.js`) düz `null`u
 *    sorunsuz kabul ediyor, yani DAVRANIŞSAL bir test bu sınıfı ASLA yakalayamaz;
 *    testler yeşilken canlı 500 verir. Ağa/DB'ye çıkmadan yakalamanın tek yolu
 *    kaynağı taramak.
 *
 * ⚠️ TARAMA MODEL-FARKINDA: alan adına bakmak yetmiyor. `JobQueueTracker.context`
 *    `String?` ama `BoostRun.context` `Json?`; yalnız ada bakan bir tarayıcı her
 *    `createTracker` çağrısını yanlışlıkla işaretliyordu. Bu yüzden önce
 *    `prisma|tx|db.<model>.<create|update|...>` çağrısı bulunuyor, sonra YALNIZ o
 *    modelin `Json?` alanları aranıyor.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TARANAN_DIZINLER = ['controllers', 'services', 'middleware', 'routes', 'workers'];
const YAZMA_METOTLARI = ['create', 'createMany', 'update', 'updateMany', 'upsert'];

/**
 * `where` KABUL EDEN metotlar (okuma + koşullu yazma).
 *
 * ⚠️⚠️ NEDEN EKLENDİ (2026-08-28 karşıt inceleme turu). Nöbetçi yalnız YAZMA
 *    yolunu tarıyordu, oysa aynı sınıf OKUMA tarafında da var ve orada daha
 *    sessiz: `services/studio/impactService.js`
 *    `NOT: { impactBaseline: null }` yazıyordu. Üretilen sözleşme doğrulandı,
 *    `JsonNullableFilter.equals/not` yalnız
 *    `InputJsonValue | JsonFieldRefInput | JsonNullValueFilter` kabul ediyor;
 *    DÜZ `null` YOK (karşılaştırma için: `StringNullableFilter` düz null'u
 *    açıkça kabul ediyor). Yani sorgu üretimde `PrismaClientValidationError`
 *    ile düşüyor ve etki nöbeti hiçbir dağıtımı ölçüme alamıyordu.
 *    Sahte istemci düz `null`u kabul ettiği için davranış testi bu sınıfı
 *    ASLA yakalayamaz; tek yol kaynağı taramak.
 */
const WHERE_METOTLARI = [
  ...YAZMA_METOTLARI,
  'delete', 'deleteMany',
  'findUnique', 'findUniqueOrThrow', 'findFirst', 'findFirstOrThrow', 'findMany',
  'count', 'aggregate', 'groupBy',
];

/**
 * Gerekçeli muafiyet listesi. Boş bırakılıyor: bugün hiçbir yazım muaf değil.
 * Buraya bir satır eklemek "bu yazım gerçekten güvenli" demektir, gerekçesini yaz.
 * Biçim: `<dosya>:<alan>`.
 */
const MUAF = new Map();

/** schema.prisma → { modelAdı: Set(Json? alanları) } */
function jsonAlanlari() {
  const schema = readFileSync(path.join(ROOT, 'prisma', 'schema.prisma'), 'utf8');
  const modeller = new Map();
  let aktif = null;
  for (const rawLine of schema.split('\n')) {
    const line = rawLine.replace(/\/\/.*$/, '');
    const model = line.match(/^\s*model\s+(\w+)\s*\{/);
    if (model) { aktif = model[1]; modeller.set(aktif, new Set()); continue; }
    if (!aktif) continue;
    if (/^\s*\}/.test(line)) { aktif = null; continue; }
    const alan = line.match(/^\s*(\w+)\s+Json\?/);
    if (alan) modeller.get(aktif).add(alan[1]);
  }
  return modeller;
}

/** Prisma istemci anahtarı (`tenant`) → model adı (`Tenant`). */
function istemciAnahtari(model) {
  return model.charAt(0).toLowerCase() + model.slice(1);
}

function* jsDosyalari(dir) {
  let girisler;
  try { girisler = readdirSync(dir); } catch { return; }
  for (const ad of girisler) {
    const p = path.join(dir, ad);
    if (statSync(p).isDirectory()) yield* jsDosyalari(p);
    else if (p.endsWith('.js')) yield p;
  }
}

/** Yorumları BOŞLUKLA doldurur (satır/sütun numaraları korunsun; nöbetçi kendi
    açıklamasına takılmasın, `panel-no-prototype-data` dersinin aynısı). */
function yorumsuz(kaynak) {
  return kaynak
    .replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '))
    .replace(/(^|\s)\/\/[^\n]*/g, (m) => m.replace(/[^\n]/g, ' '));
}

/** `start` konumundan itibaren dengeli parantez içeriğini döndürür. */
function cagriArgumani(kod, start) {
  let derinlik = 0;
  for (let i = start; i < kod.length; i += 1) {
    const c = kod[i];
    if ('([{'.includes(c)) derinlik += 1;
    else if (')]}'.includes(c)) {
      derinlik -= 1;
      if (derinlik === 0) return kod.slice(start, i + 1);
    }
  }
  return kod.slice(start);
}

/** `alan:` sonrasındaki değer ifadesi (aynı seviyedeki virgüle/kapanışa kadar). */
function degerIfadesi(kod, start) {
  let derinlik = 0;
  let i = start;
  for (; i < kod.length; i += 1) {
    const c = kod[i];
    if ('([{'.includes(c)) derinlik += 1;
    else if (')]}'.includes(c)) {
      if (derinlik === 0) break;
      derinlik -= 1;
    } else if (c === ',' && derinlik === 0) break;
  }
  return kod.slice(start, i);
}

/** Değer ifadesi düz `null` yazıyor mu (karşılaştırmalar sayılmaz). */
function nullYaziyorMu(ifade) {
  const temiz = ifade.replace(/[=!]==?\s*null|null\s*[=!]==?/g, ' ');
  return /(^|[^.\w$])null\b/.test(temiz);
}

/**
 * Bir DEĞER İFADESİ null yazıyor mu? Literal `null` dışında, `let x = null`
 * ile bildirilmiş bir DEĞİŞKENİN adı da sayılır.
 *
 * ⚠️⚠️ NEDEN GEREKLİ (08-17): sınıfın beşinci çıkışında (`Tenant.services`)
 *    gerçek yazım şuydu:
 *      let services = null;
 *      if (Array.isArray(b.services)) services = ...;
 *      const data = { services };
 *    Yani hiçbir yerde literal `null` GEÇMİYOR. Yalnız literal arayan bir
 *    dedektör bu biçimi asla göremez ve nöbetçi "temiz" der.
 * ⚠️ Kaba ama dürüst bir yaklaşım: `null` ile bildirilip SONRADAN başka bir
 *    değer atanabilen değişken de bayrak alıyor. Yanlış pozitif riski var, ama
 *    `Prisma.DbNull` yazmak zaten her koşulda doğru; maliyeti düşük, kaçırmanın
 *    maliyeti 500.
 */
function nullOlabilirDegisken(kod, ifade) {
  const ad = String(ifade || '').trim().replace(/,$/, '');
  if (!/^[A-Za-z_$][\w$]*$/.test(ad)) return false;
  return new RegExp(`(?:let|var|const)\\s+${ad}\\s*=\\s*null\\s*;`).test(kod);
}

function bulgular() {
  const modeller = jsonAlanlari();
  const anahtarToModel = new Map(
    [...modeller.keys()].map((model) => [istemciAnahtari(model), model]),
  );
  const cikti = [];

  for (const dizin of TARANAN_DIZINLER) {
    for (const dosya of jsDosyalari(path.join(ROOT, dizin))) {
      const kod = yorumsuz(readFileSync(dosya, 'utf8'));
      const goreli = path.relative(ROOT, dosya);
      const cagri = /\b(?:prisma|tx|db|client)\.(\w+)\.(\w+)\s*\(/g;
      let m;
      while ((m = cagri.exec(kod))) {
        const model = anahtarToModel.get(m[1]);
        if (!model || !YAZMA_METOTLARI.includes(m[2])) continue;
        const alanlar = modeller.get(model);
        if (!alanlar.size) continue;

        const argBaslangic = kod.indexOf('(', m.index + m[0].length - 1);
        const arg = cagriArgumani(kod, argBaslangic);
        for (const alan of alanlar) {
          const alanRe = new RegExp(`\\b${alan}\\s*:`, 'g');
          let a;
          while ((a = alanRe.exec(arg))) {
            const deger = degerIfadesi(arg, a.index + a[0].length);
            if (!nullYaziyorMu(deger) && !nullOlabilirDegisken(kod, deger)) continue;
            if (MUAF.has(`${goreli}:${alan}`)) continue;
            const satir = kod.slice(0, argBaslangic + a.index).split('\n').length;
            cikti.push(`${goreli}:~${satir} → ${model}.${alan}`);
          }
        }
      /* ⚠️⚠️ DEĞİŞKENDE kurulan `data` da taranıyor (08-17'de eklendi).
         `prisma.x.update({ data })` biçiminde çağrının parantezi yalnız bir
         DEĞİŞKEN ADI taşıyor; alan yazımları yukarıda, ayrı bir `const data = {}`
         bloğunda. Eski dedektör yalnız parantez içine baktığı için bu biçimi
         HİÇ göremiyordu ve sınıf bu depoda BEŞİNCİ kez çıktı
         (`Tenant.services`, 08-17). Uyarı yazmak yetmiyor; dedektörün gerçek
         yazım biçimlerini görmesi gerekiyor.
         ⚠️ Yaklaşım kaba ama dürüst: çağrının argümanı sade bir tanımlayıcıysa,
            AYNI DOSYADA o adla kurulan nesne literalini bulup onu tarıyoruz.
            Bulamazsak sessiz kalıyoruz (yanlış pozitif üretmemek için). */
      /* `data` KISAYOL ÖZELLİK olarak (`data,`) veya `data: birDegisken`
         biçiminde geçebiliyor; argümanın TAMAMINI test etmek (ilk denemem)
         hiçbir zaman eşleşmiyordu çünkü arg çok satırlı bir nesne literali. */
      const kisayol = /\bdata\s*[,}]/.test(arg);
      const atama = arg.match(/\bdata\s*:\s*([A-Za-z_$][\w$]*)\s*[,}]/);
      const degiskenAdi = atama ? atama[1] : (kisayol ? 'data' : null);
      if (degiskenAdi) {
        /* ⚠️ İKİ YAZIM BİÇİMİ VAR ve ikisini de görmek zorundayız:
             (a) `const data = { alan: null }`   — nesne literali
             (b) `const data = {}; data.alan = null;` — ATAMA
           İlk denememde yalnız (a) taranıyordu ve gerçek kod (b) biçimindeydi,
           yani nöbetçi bilerek geri konan hatayı YAKALAYAMADI. Dedektörü,
           yakalayacağını iddia ettiği şeyi gerçekten yakalayana kadar
           doğrulamak şart. */
        for (const alan of alanlar) {
          const atamaRe = new RegExp(`\\b${degiskenAdi}\\.${alan}\\s*=\\s*([^;\\n]+)`, 'g');
          let t;
          while ((t = atamaRe.exec(kod))) {
            if (!nullYaziyorMu(t[1]) && !nullOlabilirDegisken(kod, t[1])) continue;
            if (MUAF.has(`${goreli}:${alan}`)) continue;
            const satir = kod.slice(0, t.index).split('\n').length;
            cikti.push(`${goreli}:~${satir} → ${model}.${alan} (değişkene atama)`);
          }
        }
        const bildirim = new RegExp(`(?:const|let|var)\\s+${degiskenAdi}\\s*=\\s*\\{`);
        const bIdx = kod.search(bildirim);
        if (bIdx !== -1) {
          const acilis = kod.indexOf('{', bIdx);
          const blok = cagriArgumani(kod, acilis - 1) || kod.slice(acilis, acilis + 2000);
          for (const alan of alanlar) {
            const alanRe = new RegExp(`\\b${alan}\\s*:`, 'g');
            let a;
            while ((a = alanRe.exec(blok))) {
              if (!nullYaziyorMu(degerIfadesi(blok, a.index + a[0].length))) continue;
              if (MUAF.has(`${goreli}:${alan}`)) continue;
              const satir = kod.slice(0, acilis + a.index).split('\n').length;
              cikti.push(`${goreli}:~${satir} → ${model}.${alan} (değişkende kurulan data)`);
            }
          }
        }
      }
      }

    }
  }
  return cikti;
}

/**
 * `where` içinde `Json?` kolonunu düz `null` ile süzen çağrılar.
 *
 * ⚠️ Kaynak listesi enjekte edilebiliyor: nöbetçinin KENDİSİ sentetik kodla
 *    sınanabilsin (aşağıdaki mutasyon testi). Varsayılan = gerçek dosyalar.
 * ⚠️ YAZMA yolundaki "null ile bildirilmiş DEĞİŞKEN de sayılır" sezgisi burada
 *    BİLEREK yok: `where: { id: birDegisken }` biçimi çok yaygın ve o sezgi
 *    burada yanlış pozitif üretirdi. Literal `null` aranıyor.
 */
function whereBulgulari(kaynaklar = null) {
  const modeller = jsonAlanlari();
  const anahtarToModel = new Map(
    [...modeller.keys()].map((model) => [istemciAnahtari(model), model]),
  );
  const girdiler = kaynaklar || (function* dosyalar() {
    for (const dizin of TARANAN_DIZINLER) {
      for (const dosya of jsDosyalari(path.join(ROOT, dizin))) {
        yield [path.relative(ROOT, dosya), readFileSync(dosya, 'utf8')];
      }
    }
  }());

  const cikti = [];
  for (const [goreli, ham] of girdiler) {
    const kod = yorumsuz(ham);
    const cagri = /\b(?:prisma|tx|db|client)\.(\w+)\.(\w+)\s*\(/g;
    let m;
    while ((m = cagri.exec(kod))) {
      const model = anahtarToModel.get(m[1]);
      if (!model || !WHERE_METOTLARI.includes(m[2])) continue;
      const alanlar = modeller.get(model);
      if (!alanlar.size) continue;

      const argBaslangic = kod.indexOf('(', m.index + m[0].length - 1);
      const arg = cagriArgumani(kod, argBaslangic);
      const whereIdx = arg.indexOf('where:');
      if (whereIdx === -1) continue;
      /* ⚠️ YALNIZ `where` bloğu taranıyor, çağrının tamamı değil: aynı çağrıdaki
         `data: { alan: null }` YAZMA tarafının işi ve onu yukarıdaki tarayıcı
         zaten görüyor; ikisini karıştırmak çift rapor üretirdi. */
      const whereBlok = degerIfadesi(arg, whereIdx + 'where:'.length);
      for (const alan of alanlar) {
        const alanRe = new RegExp(`\\b${alan}\\s*:`, 'g');
        let a;
        while ((a = alanRe.exec(whereBlok))) {
          if (!nullYaziyorMu(degerIfadesi(whereBlok, a.index + a[0].length))) continue;
          if (MUAF.has(`${goreli}:${alan}`)) continue;
          const satir = kod.slice(0, argBaslangic).split('\n').length;
          cikti.push(`${goreli}:~${satir} → ${model}.${alan} (where)`);
        }
      }
    }
  }
  return cikti;
}

test('hiçbir Json? kolonuna düz null yazılmıyor (Prisma.DbNull kullanılmalı)', () => {
  const liste = bulgular();
  assert.deepEqual(
    liste,
    [],
    'Json? kolonuna düz `null` yazan çağrı(lar) var; gerçek Prisma bunlara 500 verir:\n'
    + liste.join('\n')
    + '\nDüzeltme: `Prisma.DbNull` (kolonu boşaltır) ya da `Prisma.JsonNull` (JSON null yazar).',
  );
});

test('⚠️⚠️ hiçbir Json? kolonu WHERE içinde düz null ile SÜZÜLMÜYOR', () => {
  const liste = whereBulgulari();
  assert.deepEqual(
    liste,
    [],
    '`Json?` kolonunu düz `null` ile süzen sorgu(lar) var; gerçek Prisma\n'
    + 'PrismaClientValidationError fırlatır ve o kod yolu üretimde HİÇ koşmaz:\n'
    + liste.join('\n')
    + '\nDüzeltme: `{ not: Prisma.DbNull }` / `{ equals: Prisma.DbNull }`.',
  );
});

test('WHERE nöbetçisi gerçekten arıyor (sentetik mutasyon)', () => {
  /* Nöbetçinin kendisi bozulursa yukarıdaki test sonsuza kadar yeşil kalırdı.
     ⚠️ `NOT: { ... }` biçimi ayrıca sınanıyor: gerçek kusur tam bu biçimdeydi. */
  const yakalanmali = [
    ['sahte/duz.js', "await prisma.contentDeployment.findMany({ where: { impactBaseline: null } });"],
    ['sahte/not.js', "await prisma.contentDeployment.findMany({ where: { state: 'LIVE', NOT: { impactBaseline: null } } });"],
    ['sahte/equals.js', "await prisma.contentDeployment.count({ where: { impactBaseline: { equals: null } } });"],
  ];
  for (const [ad, kod] of yakalanmali) {
    assert.equal(whereBulgulari([[ad, kod]]).length, 1, `${ad}: yakalanmadı`);
  }

  const temiz = [
    ['sahte/dogru.js', "await prisma.contentDeployment.findMany({ where: { impactBaseline: { not: Prisma.DbNull } } });"],
    ['sahte/skaler.js', "await prisma.contentDeployment.findMany({ where: { rollbackOfId: null } });"],
    // `data` yazma tarafının işi: burada çift rapor üretmemeli.
    ['sahte/data.js', "await prisma.contentDeployment.update({ where: { id }, data: { impactBaseline: null } });"],
  ];
  for (const [ad, kod] of temiz) {
    assert.deepEqual(whereBulgulari([[ad, kod]]), [], `${ad}: yanlış pozitif`);
  }
});

/* Nöbetçinin KENDİSİ çalışıyor mu (mutasyon sınaması): sentetik bir kaynakta
   yakalaması gereken ve yakalamaması gereken satırlar. Bu test olmadan
   `bulgular()` sessizce hiçbir şey aramaz hâle gelebilir ve yukarıdaki test
   sonsuza kadar yeşil kalırdı. */
test('nöbetçi gerçekten arıyor: model-farkında, karşılaştırmayı ayırıyor', () => {
  const modeller = jsonAlanlari();
  assert.ok(modeller.get('Tenant')?.has('queryWeights'), 'şema okuması bozuk');
  assert.ok(!modeller.get('JobQueueTracker')?.has('context'), 'JobQueueTracker.context String?, Json? değil');
  assert.ok(modeller.get('BoostRun')?.has('context'), 'BoostRun.context Json?');

  assert.equal(nullYaziyorMu(' null'), true);
  assert.equal(nullYaziyorMu(' Object.keys(w).length ? w : null'), true, 'üçlü operatörün null dalı da yazımdır');
  assert.equal(nullYaziyorMu(' data.context ?? null'), true);
  assert.equal(nullYaziyorMu(' Prisma.DbNull'), false, 'doğru yazım işaretlenmemeli');
  assert.equal(nullYaziyorMu(' row.x !== null ? row.x : {}'), false, 'karşılaştırma yazım değildir');
});

/* Sahte Prisma sentineli NULL sayıyor mu: doğru yazılmış kod testte de
   `null` görsün, yoksa `Prisma.DbNull` kullanan kodu cezalandırırdık. */
test('sahte Prisma `Prisma.DbNull`u NULL olarak saklıyor', async () => {
  const { Prisma } = await import('@prisma/client');
  const { default: prisma } = await import('../services/db/prisma.js');
  prisma.__reset();
  prisma.__seed('tenant', [{ id: 'tnt-json', name: 'T', url: 'https://j.example', queryWeights: { a: 2 } }]);

  await prisma.tenant.update({ where: { id: 'tnt-json' }, data: { queryWeights: Prisma.DbNull } });
  const guncel = await prisma.tenant.findUnique({ where: { id: 'tnt-json' } });
  assert.equal(guncel.queryWeights, null, 'sentinel satıra nesne olarak yazılmamalı');

  const yeni = await prisma.tenant.create({
    data: { id: 'tnt-json-2', name: 'T2', url: 'https://j2.example', queryWeights: Prisma.JsonNull },
  });
  assert.equal(yeni.queryWeights, null, 'create yolu da sentineli çözmeli');
});

/* Düzeltilen üç yoldan LLM'siz olanı (PUT /queries) uçtan uca koşuyor: anlamın
   korunduğunu (kolon gerçekten BOŞALIYOR, boş nesne yazılmıyor) gösteriyor.
   ⚠️ `regenerateQueries` ve `restoreQueries` burada koşturulmuyor: ilki
   `refreshTenantTrackedQueries` ile LLM'e çıkıyor, bu takımda ağ yok. Onları
   koruyan tek şey yukarıdaki statik nöbetçi. */
test('PUT /queries: özel ağırlık kalmayınca kolon BOŞALIYOR (boş nesne değil)', async () => {
  const { default: prisma } = await import('../services/db/prisma.js');
  const { saveQueries } = await import('../controllers/queryController.js');
  const { mockReq, mockRes } = await import('./helpers/http.js');

  prisma.__reset();
  prisma.__seed('tenant', [{
    id: 'tnt-w', name: 'Örnek', url: 'https://ornek.example',
    trackedQueries: ['istanbul geo danışmanlık'],
    queryWeights: { 'istanbul geo danışmanlık': 2 },
    queryVersions: null,
  }]);

  await saveQueries(
    mockReq({
      params: { id: 'tnt-w' },
      body: { queries: [{ text: 'istanbul geo danışmanlık', weight: 1 }] },
    }),
    mockRes(),
  );

  const tenant = await prisma.tenant.findUnique({ where: { id: 'tnt-w' } });
  assert.equal(tenant.queryWeights, null, 'ağırlık kalmadıysa kolon NULL olmalı');
  assert.deepEqual(tenant.trackedQueries, ['istanbul geo danışmanlık'], 'sorgu seti korunmalı');
});
