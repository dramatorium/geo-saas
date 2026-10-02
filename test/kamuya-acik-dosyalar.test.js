/**
 * KAMUYA AÇIK DOSYALAR: `robots.txt` ve `llms.txt`.
 *
 * ⚠️⚠️ İKİSİ DE HERKESE AÇIK VE TAM OLARAK AI TARAYICILARININ OKUDUĞU DOSYALAR.
 *    `robots.txt` 183 satırdı ve 74'ü iç mühendislik yorumuydu: denetim bulgu
 *    tarihleri, dosya boyutları, karar geçmişi, "şu bir zamanlar açıktı" gibi
 *    notlar. Kullanıcı bildirdi ("profesyonel gözükmüyor"). Gerekçeler değerli
 *    ama yeri depo (`brain/CONTEXT.md`), yayına çıkan artefakt değil.
 *
 * ⚠️⚠️ `llms.txt`te İKİ YANLIŞ İDDİA VARDI ve bu ürünün tezine ters:
 *      · "SEO Paketi … tüm rakipler"  → gerçekte site başına 3 rakip,
 *        yani üç paketin EN KISITLISI.
 *      · "SEO + AI SEO Paketi Pro — çok siteli" → gerçekte 3 site, diğer ikisiyle
 *        AYNI; farkı günlük tarama.
 *    Dürüst ölçüm satan bir ürünün, AI motorlarının okuduğu dosyada yanlış
 *    kapsam ilan etmesi en pahalı hata türü.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { BILLING_PACKAGES, getPaketLimitleri, getPlanLimits } from '../config/plans.js';
import { ucretsizKartAdi } from './helpers/landingPaketAdi.js';

const ROBOTS = readFileSync(new URL('../public/robots.txt', import.meta.url), 'utf8');
const LLMS = readFileSync(new URL('../public/llms.txt', import.meta.url), 'utf8');

/* ⚠️⚠️ KARDEŞ DOSYA 2026-08-28'E KADAR HİÇBİR NÖBETÇİNİN KAPSAMINDA DEĞİLDİ.
   `llms-full.txt` de herkese açık ve aynı AI tarayıcıları okuyor, ama bu dosya
   yalnız `llms.txt`e bakıyordu. Ölçüm: kardeş dosyada tam olarak bu testin
   ADIYLA yasakladığı iki abartı duruyordu ("tüm rakipler", "çok siteli").
   Artık plan/abartı denetimleri İKİSİNDE de koşuyor. */
const LLMS_FULL = readFileSync(new URL('../public/llms-full.txt', import.meta.url), 'utf8');
const KAMUYA_ACIK = [
  ['public/llms.txt', LLMS],
  ['public/llms-full.txt', LLMS_FULL],
];

test('⚠️⚠️ robots.txt İÇ NOT taşımıyor', () => {
  const yorum = ROBOTS.split('\n').filter((l) => l.trim().startsWith('#'));
  assert.ok(
    yorum.length <= 8,
    `robots.txt ${yorum.length} yorum satırı taşıyor. Bu dosya herkese açık; `
    + 'gerekçeler `brain/CONTEXT.md`e ait, yayına çıkan artefakta değil.',
  );
  /* İç dile ait izler: tarih damgası, denetim bulgusu, dosya boyutu. */
  for (const desen of [/\d{2}-\d{2} denetim/, /KB\b/, /ÖLÇÜLDÜ/, /⚠️/]) {
    assert.ok(!desen.test(ROBOTS), `robots.txt içinde iç not izi var: ${desen}`);
  }
});

test('⚠️ robots.txt`in yönergeleri KORUNDU (temizlik yanlışlıkla kural silmesin)', () => {
  /* Yorum ayıklarken bir `Disallow` düşerse panel yüzeyi tarayıcılara açılır.
     Bu test sayıyı değil, kritik yolların VARLIĞINI kolluyor. */
  for (const yol of ['/api/', '/mcp', '/app.js', '/app.html', '/dashboard', '/admin', '/billing', '/profil']) {
    assert.ok(ROBOTS.includes(`Disallow: ${yol}`), `kritik engel kaybolmuş: ${yol}`);
  }
  for (const yol of ['/sss', '/geo', '/seo', '/danismanlik', '/llms.txt', '/sitemap.xml']) {
    assert.ok(ROBOTS.includes(`Allow: ${yol}`), `izin kaybolmuş: ${yol}`);
  }
  assert.match(ROBOTS, /^Sitemap: https:\/\/www\.okamihub\.com\/sitemap\.xml$/m, 'sitemap satırı düşmüş');
});

for (const [ad, metin] of KAMUYA_ACIK) {
  test(`⚠️⚠️ ${ad} plan kapsamları KATALOGLA uyuşuyor`, () => {
    /* Sayılar elle yazılıyor (ikisi de düz metin), o yüzden ayrışması kolay ve
       sessiz. Nöbetçi her paket için katalogtaki gerçek rakamın metinde
       geçtiğini doğruluyor. */
    for (const p of Object.values(BILLING_PACKAGES)) {
      const l = getPaketLimitleri(p.plan, p.id);
      const satir = metin.split('\n').find((x) => x.includes(`**${p.name}**`));
      assert.ok(satir, `${ad} icinde ${p.name} satiri yok`);
      assert.ok(satir.includes(`${l.competitorsPerSite} rakip`),
        `${p.name}: katalog ${l.competitorsPerSite} rakip diyor, ${ad} farklı → "${satir.trim()}"`);
      assert.ok(satir.includes(`${l.manualScans} manuel tarama`),
        `${p.name}: katalog ${l.manualScans} tarama diyor, ${ad} farklı`);
      assert.ok(satir.includes(`${l.sites} site`),
        `${p.name}: katalog ${l.sites} site diyor, ${ad} farklı → "${satir.trim()}"`);
    }
    /* ⚠️ Ücretsiz kartın ADI ELLE YAZILMIYOR: landing kartından okunuyor, çünkü
       o ad iki kez değişti ("Ücretsiz" → "Deneme" → "Test et") ve her seferinde
       bu iki dosya geride kaldı. Tek kaynak `lib/paketler.ts`. */
    const f = getPlanLimits('FREE');
    const ucretsizSatir = metin.split('\n').find((x) => x.includes(`**${ucretsizKartAdi()}**`));
    assert.ok(ucretsizSatir, `${ad} icinde "${ucretsizKartAdi()}" satiri yok (landing kartıyla ayrışmış)`);
    assert.ok(ucretsizSatir.includes(`${f.competitorsPerSite} rakip`),
      `${ad}: ücretsiz satır FREE rakip hakkıyla uyuşmuyor`);
  });

  test(`⚠️⚠️ ${ad} ABARTILI kapsam iddiası taşımıyor`, () => {
    /* "tüm rakipler" ve "çok siteli" tam olarak buradaki iki yanlış iddiaydı.
       ⚠️⚠️ "ÇOK SİTELİ" YASAĞININ GEREKÇESİ 2026-10-02'DE DEĞİŞTİ, YASAK
          DURUYOR. Eski gerekçe "üç paketin de site hakkı AYNI (3), yani ayırt
          edici bir şey söylemiyor" idi; `baslangic-paketi` 1 site verince site
          hakkı gerçekten ayrıştı. Yasak yine de kalıyor çünkü asıl sorun
          ayırt edicilik değil ÖLÇÜLEBİLİRLİKTİ: "çok siteli" sayı vermeyen bir
          vaat ve bu dosyalar AI motorlarının okuduğu metin. Sayı yazılmalı. */
    for (const abarti of ['tüm rakipler', 'sınırsız', 'çok siteli']) {
      assert.ok(!metin.toLocaleLowerCase('tr').includes(abarti.toLocaleLowerCase('tr')),
        `${ad} doğrulanamayan kapsam iddiası taşıyor: "${abarti}"`);
    }
    /* Her paketin site hakkı METİNDE SAYIYLA yazılı olmalı (yukarıdaki kapsam
       iddiası bunu paket paket zaten doğruluyor); bu satır yalnız sayının
       kaynağının katalog olduğunu kaydeder. */
    const siteler = Object.values(BILLING_PACKAGES).map((p) => getPaketLimitleri(p.plan, p.id).sites);
    assert.ok(siteler.every((n) => Number.isInteger(n) && n > 0),
      'bir paketin site hakkı sayı değil: metne yazılacak rakam katalogdan türetilemiyor');
  });
}

test('⚠️⚠️ llms.txt`teki SSS sayısı `lib/sss.ts` ile AYNI', () => {
  /* 08-28'de ölçüldü: `/sss` paylaşım kartı "35 soru" diyordu, gerçek 39.
     Kart artık `SSS.length`ten türetiliyor; `llms.txt` düz metin olduğu için
     TÜRETEMİYOR, o yüzden nöbetçi burada. */
  const kaynak = readFileSync(new URL('../landing/src/lib/sss.ts', import.meta.url), 'utf8');
  const govde = kaynak.slice(kaynak.indexOf('export const SSS: SssGirdi[] = ['));
  const gercek = (govde.match(/^\s{4}soru: /gm) || []).length;
  assert.ok(gercek > 0, 'sss.ts girdileri sayılamadı: sayaç deseni eskimiş olabilir');
  const iddia = LLMS.match(/(\d+)\s+soru-cevap/);
  assert.ok(iddia, 'llms.txt artık soru sayısı yazmıyor (yazmıyorsa bu test kaldırılabilir)');
  assert.equal(Number(iddia[1]), gercek,
    `llms.txt ${iddia[1]} soru diyor, lib/sss.ts ${gercek} girdi taşıyor`);
});

/* ═══════ BUILD BETİĞİ ÇALIŞMA AĞACINI BOZAMAZ ═══════ */

test('⚠️⚠️ `build:js` yerel çalışma ağacında ÇALIŞMAYI REDDEDİYOR', async () => {
  /* 08-20'de ölçüldü: betiğin başlığı "DEPODAKİ DOSYAYA DOKUNULMUYOR" diyordu
     ama bunu hiçbir şey ZORLAMIYORDU. Yerelde elle çalıştırılınca `panel/`
     altındaki dokuz kaynağı ve beş HTML kabuğunu YERİNDE sıkıştırdı (21 dosya);
     `git checkout` ile geri alındı ama fark edilmeseydi okunaklı kaynak
     commit'lenebilirdi ve panel kaynağını DÜZ METİN okuyan onlarca nöbetçi
     testin tamamı anlamsızlaşırdı.
     ⚠️ Ayırt edici işaret `.git`: `.dockerignore` onu bağlamdan çıkarıyor, yani
        imajın içinde yok. Dockerfile değişmeden çalışmaya devam ediyor. */
  const { readFileSync } = await import('node:fs');
  const betik = readFileSync(new URL('../scripts/build-js.mjs', import.meta.url), 'utf8');
  assert.match(betik, /existsSync\(path\.join\(KOK, '\.git'\)\)/, 'yerel çalışma kapısı yok');
  assert.match(betik, /process\.argv\.includes\('--yaz'\)/, 'bilinçli yazma yolu (--yaz) yok');
  assert.match(betik, /process\.exit\(1\)/, 'kapı yalnız uyarıyor, durdurmuyor');

  /* `.dockerignore` `.git`i dışarıda tutmazsa kapı imajın içinde de kapanır ve
     derleme sessizce yorumlu kaynak gönderir. */
  const yoksay = readFileSync(new URL('../.dockerignore', import.meta.url), 'utf8');
  assert.match(yoksay, /^\.git$/m, '`.git` build bağlamına giriyor: kapı imajda da kapanır');
});

test('⚠️ Dockerfile hâlâ bayraksız `npm run build:js` çağırıyor (kapı imajı bozmuyor)', async () => {
  const { readFileSync } = await import('node:fs');
  const df = readFileSync(new URL('../Dockerfile', import.meta.url), 'utf8');
  assert.match(df, /RUN npm run build:js\s*$/m, 'imaj derleme adımı değişmiş');
});

test('⚠️⚠️ TEST YALITIMI SABİTLENDİ (`--test-isolation=process`)', () => {
  /* İki test dosyası (`google-iki-asamali`, `gsc-baglanti-cerezi`,
     `google-state-tarayici-bagi`) kendi süreçlerinde `process.env`e Google
     anahtarı yazıyor; beş GSC testi ise o anahtarların BOŞ olmasına dayanıyor.
     Bugün çalışıyor çünkü Node dosya başına ayrı süreç açıyor — ama bu
     VARSAYILAN, sözleşme değil. Varsayılan değişirse ya da biri
     `--test-isolation=none` eklerse o beş test sahte-kırmızıya döner ve sebebi
     bulmak saatler alır. Bayrak artık açıkça yazılı. */
  const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
  assert.match(pkg.scripts.test, /--test-isolation=process/,
    'test yalıtımı varsayılana bırakılmış: env yazan dosyalar birbirine sızabilir');
  assert.ok(!/--test-isolation=none/.test(pkg.scripts.test), 'yalıtım kapatılmış');
});

test('⚠️⚠️ SATIR İÇİ `<script>` GÖVDELERİ DE TEMİZLENİYOR', async () => {
  /* 08-20'de canlıda ölçüldü: HTML kabukları için yalnız `<!-- -->` yorumları
     ve `<style>` içindeki CSS yorumları temizleniyordu. Satır içi `<script>`
     gövdeleri HİÇ işlenmiyordu ve `public/tesekkur.html` tam orada 1.517
     baytlık iç not taşıyordu (4 adet ⚠️): Ads dönüşüm bloğunun neden birebir
     oraya konduğu, hangi değerin örnek olduğu, tekilleştirmenin nasıl
     çalıştığı. Sayfayı ÖDEME YAPAN her müşteri görüyor.
     ⚠️ İddia davranışsal: ayıklayıcı gerçek bir kabuk parçası üzerinde
        çalıştırılıp çıktısına bakılıyor, "fonksiyon var mı" denmiyor. */
  const { betikYorumlariniAyikla } = await import('../scripts/build-js.mjs');
  const ornek = [
    '<script src="/x.js"></script>',
    '<script type="application/ld+json">{"@type":"Article","ad":"/* sahte */"}</script>',
    '<script nonce="__CSP_NONCE__">',
    '  /* ⚠️ iç not: silinmeli */',
    '  window.okamiTest = function (a) { return a + 1; }; // sonda not',
    '</script>',
  ].join('\n');

  const { kod, silinenBayt } = await betikYorumlariniAyikla(ornek);
  assert.ok(!kod.includes('⚠️'), 'satır içi betik yorumu kalmış');
  assert.ok(!kod.includes('sonda not'), 'satır sonu yorumu kalmış');
  assert.ok(silinenBayt > 0, 'hiçbir şey silinmemiş');
  assert.match(kod, /window\.okamiTest/, 'kodun kendisi silinmiş');
  /* ⚠️ Açılış etiketi AYNEN korunmalı: `nonce` yer tutucusu orada ve sunucu
     istek başına dolduruyor; etiketi yeniden üretmek betiği CSP'ye takardı. */
  assert.match(kod, /<script nonce="__CSP_NONCE__">/, 'nonce yer tutucusu düşmüş');
  /* ⚠️ JSON-LD ayrıştırıcıdan geçmemeli: gövdesi JSON, JS değil. */
  assert.match(kod, /\{"@type":"Article","ad":"\/\* sahte \*\/"\}/, 'JSON-LD gövdesi değişmiş');
  assert.match(kod, /<script src="\/x\.js"><\/script>/, 'dış betik etiketi bozulmuş');
});

test('⚠️ ayıklayıcı HTML kabuğu akışına BAĞLI (yazılıp kullanılmamış olmasın)', () => {
  const betik = readFileSync(new URL('../scripts/build-js.mjs', import.meta.url), 'utf8');
  const govde = betik.slice(betik.indexOf('for (const bagil of HTML_HEDEFLER)'));
  assert.match(govde, /await betikYorumlariniAyikla\(/, 'ayıklayıcı HTML döngüsünde çağrılmıyor');
});
