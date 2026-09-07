/**
 * PAKET BAŞINA MOTOR TAVANI (09-03 kullanıcı kararı).
 *
 * ⚠️⚠️ BU DARALTMA DAHA ÖNCE REDDEDİLMİŞTİ VE GEREKÇESİ HÂLÂ GEÇERLİ.
 *    `config/plans.js` içindeki eski not aynen duruyor: "motor 8 -> 3 ...
 *    KIYASLANABİLİRLİĞİ BOZUYOR". Sebep: müşteri paket değiştirince skoru da
 *    değişiyor ve bu GERÇEK bir görünürlük değişimi değil. Depoda ölçülmüş
 *    tuzak (2026-06-17): motor seti eksilince skor %38'den %20'ye "düştü"
 *    sanıldı, gerçekte OpenAI kotası bitmişti.
 *
 * ⚠️⚠️ KARAR BİLEREK ALINDI, AMA BEDELİ KARŞILANMAK ZORUNDA: daraltma tarama
 *    kaydına yazılıyor, uçtan geçiyor ve panelde SÖYLENİYOR. Bu süitin asıl
 *    işi o zinciri kollamak; sessiz daraltma bu depoda beş kez çıkan "eksik
 *    ölçümü tam ölçüm gibi sunma" sınıfının yeni bir örneği olurdu.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { getPlanLimits, getPaketLimitleri, getBillingPackage, getAnyPackage } from '../config/plans.js';
import { motorlariTavanaKes } from '../services/queue/processors/citationScannerProcessor.js';
import { ALL_ENGINES } from '../services/citation/engines/index.js';
import { panelKaynagi } from './helpers/panelKaynak.js';

const KOK = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const oku = (...p) => readFileSync(path.join(KOK, ...p), 'utf8');
const kod = (s) => s.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/^\s*\/\/.*$/gm, ' ');

/* ═══ 1) KADEME VE PAKET TAVANLARI ═══ */

test('⚠️⚠️ tavanlar kullanıcının verdiği sayılarla birebir', () => {
  /* "ücretsiz 2, seoda 3, geo 1. paket 4, geo 2. paket hepsi" (09-03)
     ⚠️⚠️ ÜCRETSİZ 2 -> 3 (2026-09-07 kullanıcı kararı: "ücretsiz planda google
        ai mod da olsun"). Ücretsiz paket artık TAVANLA değil AÇIK LİSTEYLE
        tanımlı, çünkü `ai_mode` öncelik sırasında 6. ve tavan yalnız "ilk N"
        diyebiliyor. Sayı listenin uzunluğu; ikisi ayrışırsa site satmadığı
        kapsamı vaat eder, o yüzden aşağıda ayrıca kilitli. */
  assert.equal(getPlanLimits('FREE').motorTavani, 3, 'ücretsiz kademe tavanı değişmiş');
  assert.deepEqual(getPlanLimits('FREE').motorlar, ['gemini', 'openai', 'ai_mode'],
    'ücretsiz paketin motor listesi değişmiş');
  /* ⚠️ `seo-danismanlik` satırı 2026-09-07'de düştü: paket kaldırıldı ve
     kullanıcının 09-03'te verdiği "seoda 3" sayısı artık bir pakete karşılık
     gelmiyor. Kalan üç sayı kullanıcının verdiği hâliyle duruyor. */
  assert.equal(getPaketLimitleri('PRO', 'yapay-zeka-danismanlik').motorTavani, 4, 'SEO + AI SEO Paketi tavanı değişmiş');
  assert.equal(getPaketLimitleri('PRO', 'kurumsal-danismanlik').motorTavani, ALL_ENGINES.length,
    'Pro paketi tüm motorları almıyor');
});

test('⚠️ üst paket tavanı MOTOR SAYISIYLA aynı (sabit 8 kalmasın)', () => {
  /* Kademe tavanı elle "8" yazılı; yeni bir motor eklenirse bu satır sessizce
     eskir ve Pro paketi yeni motoru GÖRMEZ. Test sayıyı listeye bağlıyor. */
  assert.equal(getPlanLimits('PRO').motorTavani, ALL_ENGINES.length,
    `kademe tavanı ${getPlanLimits('PRO').motorTavani}, motor sayısı ${ALL_ENGINES.length}: yeni motor eklendiyse tavanı da güncelle`);
});

test('⚠️ paket övergüsü TEK YÖNLÜ: tavanı büyütemez', () => {
  /* `kisitlayiciBirlesim` sayılarda Math.min uyguluyor. Bir paket kademeden
     fazlasını isteyemez; isteyebilseydi paket satın alarak kademe kapısı
     aşılırdı. */
  const pro = getPlanLimits('PRO').motorTavani;
  for (const id of ['yapay-zeka-danismanlik', 'kurumsal-danismanlik']) {
    const t = getPaketLimitleri('PRO', id).motorTavani;
    assert.ok(t <= pro, `${id}: paket tavanı (${t}) kademeyi (${pro}) aşıyor`);
  }
});

test('paket adları beklenen kimliklerle eşleşiyor (yanlış pakete tavan koyulmadı)', () => {
  /* ⚠️ `seo-danismanlik` 2026-09-07'de katalogdan çıkarıldı; kimliği artık
     `HALEF_PAKETLER` ile AI SEO'ya çözülüyor, kendi kaydı yok. */
  assert.equal(getBillingPackage('seo-danismanlik'), null, 'kaldırılan paket katalogda');
  assert.match(getAnyPackage('seo-danismanlik').name, /AI SEO Paketi$/,
    'eski kimlik halefine çözülmüyor: eski abone kademenin tamamını alır');
  assert.match(getBillingPackage('yapay-zeka-danismanlik').name, /AI SEO Paketi$/);
  assert.match(getBillingPackage('kurumsal-danismanlik').name, /Pro$/);
});

/* ═══ 2) KESME MANTIĞI ═══ */

const sahte = (n) => Array.from({ length: n }, (_, i) => ({ id: `e${i}` }));

test('⚠️ tavan listeyi ÖNCELİK SIRASINDA kesiyor', () => {
  const r = motorlariTavanaKes(sahte(8), { motorTavani: 3 });
  assert.deepEqual(r.motorlar.map((e) => e.id), ['e0', 'e1', 'e2'], 'sıra korunmuyor');
  assert.equal(r.daraltildi, true);
  assert.equal(r.motorTavani, 3);
});

test('⚠️⚠️ tavan etkin motor sayısından BÜYÜKSE daraltma YOK', () => {
  /* Anahtarı olmayan motor zaten listede değil; onu "paket daralttı" diye
     raporlamak 2026-06-17 olayının tam tersi hata olurdu (gerçek sebebi
     gizleyen yanlış açıklama). */
  const r = motorlariTavanaKes(sahte(2), { motorTavani: 8 });
  assert.equal(r.daraltildi, false, 'daraltma olmadığı hâlde daraltıldı deniyor');
  assert.equal(r.motorlar.length, 2);
});

test('tavan tam sayıya eşitse daraltma YOK', () => {
  assert.equal(motorlariTavanaKes(sahte(4), { motorTavani: 4 }).daraltildi, false);
});

test('⚠️ tavan tanımsız/bozuksa liste OLDUĞU GİBİ geçiyor', () => {
  /* Eski limitler bu alanı taşımıyor; orada daraltmak sessiz bir gerileme
     olurdu. */
  for (const limits of [undefined, {}, { motorTavani: 0 }, { motorTavani: -1 }, { motorTavani: 'çok' }]) {
    const r = motorlariTavanaKes(sahte(8), limits);
    assert.equal(r.motorlar.length, 8, `bozuk tavan (${JSON.stringify(limits)}) listeyi kesmiş`);
    assert.equal(r.daraltildi, false);
  }
});

/* ═══ 3) DARALTMA SESSİZ OLAMAZ: KAYIT -> UÇ -> PANEL ═══ */

const PROC = kod(oku('services', 'queue', 'processors', 'citationScannerProcessor.js'));
const INS = kod(oku('controllers', 'insightsController.js'));
const PANEL = kod(panelKaynagi());

test('⚠️⚠️ tavan taramada GERÇEKTEN uygulanıyor', () => {
  assert.match(PROC, /motorlariTavanaKes\(getEnabledEngines\(\), kapi\.limits\)/,
    'tarayıcı motor tavanını hesaplamıyor: limit yazılı ama uygulanmıyor');
  assert.match(PROC, /engines: kullanilacakMotorlar/,
    'kesilmiş liste tarama çağrısına geçmiyor: tavan ölü kalır');
});

test('⚠️⚠️ daraltma tarama KAYDINA yazılıyor', () => {
  assert.match(PROC, /enginesNarrowedByPlan: motorDaraltildi/, 'kayıt daraltmayı taşımıyor');
  assert.match(PROC, /motorTavani,/, 'kayıt tavanı taşımıyor');
});

test('⚠️⚠️ daraltma UÇTAN geçiyor ve KAYITTAN okunuyor', () => {
  assert.match(INS, /enginesNarrowedByPlan: Boolean\(latestMetric\?\.selfMentions\?\.coverage\?\.enginesNarrowedByPlan\)/,
    'uç daraltmayı yayınlamıyor ya da paket limitinden türetiyor');
  /* Limitten türetmek eski taramaları geriye dönük "daraltılmış" gösterirdi. */
  assert.ok(!/enginesNarrowedByPlan:[\s\S]{0,120}aiKilit\.limits/.test(INS),
    'daraltma paket limitinden türetiliyor: eski taramalar yanlış etiketlenir');
});

test('⚠️⚠️ PANEL DARALTMAYI SÖYLÜYOR (sessiz daraltma yasak)', () => {
  assert.match(PANEL, /function paketKapsamiEki\(ins\)/, 'panel yüzeyi kaldırılmış');
  assert.match(PANEL, /kapsam\.enginesNarrowedByPlan !== true/, 'panel alanı okumuyor');
  assert.match(PANEL, /paketinizin kapsamı/, 'kullanıcıya görünen cümle düşmüş');
  /* Ek, motor sayısının yazıldığı HER İKİ başlığa da gitmeli. */
  const sayi = (PANEL.match(/paketKapsamiEki\(ins\)/g) || []).length;
  assert.ok(sayi >= 3, `paketKapsamiEki ${sayi} yerde; tanım + iki başlık bekleniyor`);
});

test('⚠️ motor daraltması `narrowedByPlan`dan AYRI alan', () => {
  /* O bayrak TEKRAR sayısının daraltıldığını söylüyor. Tek bayrakta
     birleştirmek, panelde hangi daraltmanın olduğunu söyleyemez hâle
     getirirdi ve ikisi kıyaslanabilirlik açısından farklı şeyler. */
  assert.match(INS, /narrowedByPlan: Boolean\(/, 'tekrar daraltması bayrağı kaybolmuş');
  assert.ok(/engineCap:/.test(INS), 'motor tavanı ayrı alan olarak yayınlanmıyor');
});

test('⚠️⚠️ AÇIK LİSTE ile SAYI ayrışamaz (satılan = verilen)', () => {
  /* `motorTavani` siteye ve fiyat matrisine birebir yansıyor
     (`test/landing-motor-sayisi.test.js`). Liste ile sayı ayrışırsa site
     satmadığı kapsamı vaat eder ya da verdiğinden azını gösterir. */
  for (const kademe of ['FREE', 'PRO']) {
    const l = getPlanLimits(kademe);
    if (!Array.isArray(l.motorlar)) continue;
    assert.equal(l.motorTavani, l.motorlar.length,
      `${kademe}: liste ${l.motorlar.length} motor, tavan ${l.motorTavani} diyor`);
  }
});

test('⚠️⚠️ LİSTEDEKİ HER MOTOR GERÇEKTEN VAR (hayalet kimlik yok)', () => {
  /* Yanlış yazılmış bir kimlik (`ai-mode`, `aiMode`) sessizce düşer: paket bir
     motor vaat eder, tarama onu hiç koşturmaz ve kimse fark etmez. */
  const gecerli = new Set(ALL_ENGINES.map((m) => m.id));
  for (const kademe of ['FREE', 'PRO']) {
    const l = getPlanLimits(kademe);
    if (!Array.isArray(l.motorlar)) continue;
    const hayalet = l.motorlar.filter((id) => !gecerli.has(id));
    assert.deepEqual(hayalet, [],
      `${kademe} listesinde karşılığı olmayan motor: ${hayalet.join(', ')}`);
  }
});

test('⚠️⚠️ ÜCRETSİZ PAKET GERÇEKTEN Google AI Mode ÖLÇÜYOR (yapılandırma değil, SEÇİM)', () => {
  /* ⚠️⚠️ BU TESTİN NEDEN GEREKTİĞİ ÖLÇÜLDÜ. Açık liste dalı
     (`motorlariTavanaKes` içindeki `limits.motorlar`) devre dışı bırakılınca
     seçim sessizce tavana düşüyor ve ücretsiz paket Gemini + ChatGPT +
     PERPLEXITY alıyor, yani `ai_mode` HİÇ koşmuyor. Bu mutasyon 4876 testin
     hepsini yeşil bırakıyordu: yapılandırmayı okuyan testler doğru cevabı
     görüyor ama SEÇİMİ kimse ölçmüyordu.
     Kullanıcı kararı "ücretsiz planda google ai mod da olsun" tam olarak bu
     seçim; iddia da onun üstünde olmalı. */
  const secim = motorlariTavanaKes(ALL_ENGINES, getPlanLimits('FREE'));
  assert.deepEqual(secim.motorlar.map((m) => m.id), ['gemini', 'openai', 'ai_mode'],
    'ücretsiz paketin ölçtüğü motorlar değişmiş');
  assert.equal(secim.motorTavani, 3);
  assert.equal(secim.daraltildi, true, 'daraltma SÖYLENMELİ: sessiz daraltma bu üründe kabul edilemez');
});

test('⚠️ açık liste ÖNCELİK SIRASINI koruyor (kayıtta motor sırası pakete göre değişmiyor)', () => {
  /* Liste yazım sırası ne olursa olsun seçim `ALL_ENGINES` sırasında dönüyor;
     iki paketin metriği yan yana konduğunda motor sırası aynı olsun diye. */
  const secim = motorlariTavanaKes(ALL_ENGINES, { motorlar: ['ai_mode', 'gemini', 'openai'], motorTavani: 3 });
  assert.deepEqual(secim.motorlar.map((m) => m.id), ['gemini', 'openai', 'ai_mode']);
});

test('⚠️ listedeki motorun ANAHTARI YOKSA vaat edilmiyor (etkin olandan seçiliyor)', () => {
  /* SerpApi anahtarı yoksa `ai_mode` etkin listede değildir; o durumda ücretsiz
     paket iki motorla ölçer ve kayıt bunu `completedEngines` ile söyler.
     "Verdik" ile "ölçebildik" karışmamalı. */
  const anahtarsiz = ALL_ENGINES.filter((m) => m.provider !== 'serpapi');
  const secim = motorlariTavanaKes(anahtarsiz, getPlanLimits('FREE'));
  assert.deepEqual(secim.motorlar.map((m) => m.id), ['gemini', 'openai'],
    'etkin olmayan motor seçime sızmış');
  assert.equal(secim.daraltildi, true);
});

test('⚠️ açık listesi OLMAYAN paketler eski tavan kuralında kalıyor', () => {
  /* Yeni dal yalnız listesi olan pakete dokunmalı; ücretli paketlerin içeriği
     bu değişiklikten etkilenmemeli. */
  const ai = motorlariTavanaKes(ALL_ENGINES, getPaketLimitleri('PRO', 'yapay-zeka-danismanlik'));
  assert.deepEqual(ai.motorlar.map((m) => m.id), ['gemini', 'openai', 'perplexity', 'claude'],
    'AI SEO paketinin motor seti değişmiş: açık liste dalı ücretli pakete sızmış');
  const kurumsal = motorlariTavanaKes(ALL_ENGINES, getPaketLimitleri('PRO', 'kurumsal-danismanlik'));
  assert.equal(kurumsal.motorlar.length, ALL_ENGINES.length, 'Pro paketi tüm motorları almıyor');
  assert.equal(kurumsal.daraltildi, false);
});
