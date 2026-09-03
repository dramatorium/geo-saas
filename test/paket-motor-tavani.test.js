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
import { getPlanLimits, getPaketLimitleri, getBillingPackage } from '../config/plans.js';
import { motorlariTavanaKes } from '../services/queue/processors/citationScannerProcessor.js';
import { ALL_ENGINES } from '../services/citation/engines/index.js';
import { panelKaynagi } from './helpers/panelKaynak.js';

const KOK = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const oku = (...p) => readFileSync(path.join(KOK, ...p), 'utf8');
const kod = (s) => s.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/^\s*\/\/.*$/gm, ' ');

/* ═══ 1) KADEME VE PAKET TAVANLARI ═══ */

test('⚠️⚠️ tavanlar kullanıcının verdiği sayılarla birebir', () => {
  /* "ücretsiz 2, seoda 3, geo 1. paket 4, geo 2. paket hepsi" */
  assert.equal(getPlanLimits('FREE').motorTavani, 2, 'ücretsiz kademe tavanı değişmiş');
  assert.equal(getPaketLimitleri('PRO', 'seo-danismanlik').motorTavani, 3, 'SEO Paketi tavanı değişmiş');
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
  for (const id of ['seo-danismanlik', 'yapay-zeka-danismanlik', 'kurumsal-danismanlik']) {
    const t = getPaketLimitleri('PRO', id).motorTavani;
    assert.ok(t <= pro, `${id}: paket tavanı (${t}) kademeyi (${pro}) aşıyor`);
  }
});

test('paket adları beklenen kimliklerle eşleşiyor (yanlış pakete tavan koyulmadı)', () => {
  assert.match(getBillingPackage('seo-danismanlik').name, /SEO Paketi/);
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
