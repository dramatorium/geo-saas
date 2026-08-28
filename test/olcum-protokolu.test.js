/**
 * ÖLÇÜM PROTOKOLÜ KÜNYESİ — nöbetçi.
 *
 * ⚠️⚠️ NE KORUYOR. Bu ürünün sattığı şey bir sayı ("AI görünürlüğünüz %38") ve
 *    o sayı yalnız üretildiği koşullarla anlamlı. Motor seti ve tekrar sayısı
 *    zaten kayıttaydı; MODEL SÜRÜMÜ, ALGILAYICI SÜRÜMÜ, SORGU SETİ SÜRÜMÜ ve
 *    SKOR FORMÜLÜ değildi. Bunlar env'den okunuyor ve saklanmıyordu, yani
 *    `OPENAI_MODEL` değiştiği gün bütün geçmiş skorlar sessizce kıyaslanamaz
 *    hâle geliyor ve ne zaman değiştiğinin kaydı hiçbir yerde bulunmuyordu.
 *
 * ⚠️⚠️ EN ÖNEMLİ İDDİA: GERÇEK MOTORLARIN HEPSİ KÜNYE BİLDİRİYOR. Yeni bir motor
 *    `surum()` yazmadan eklenirse kayıtta `model: null` görünür; sayı üretilir
 *    ama hangi modelin ürettiği bilinmez. Aşağıdaki test o motoru yakalıyor.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  PROTOKOL_SURUMU, SKOR_YONTEMI, ALGILAYICI_SURUMU,
  motorKunyeleri, olcumProtokolu, kiyaslanabilirMi, sorguSetiParmakIzi,
} from '../services/citation/protokol.js';
import { ALL_ENGINES } from '../services/citation/engines/index.js';
import { persistCitationMeasurement } from '../services/analytics/benchmarking.js';

/* ─── Künye toplama ─── */

test('⚠️⚠️ KAYITLI MOTORLARIN HEPSİ `surum()` bildiriyor', () => {
  const eksik = ALL_ENGINES.filter((e) => typeof e.surum !== 'function').map((e) => e.id);
  assert.deepEqual(eksik, [],
    `Şu motorlar ölçüm künyesi bildirmiyor: ${eksik.join(', ')}. `
    + 'Künyesiz motor skoru etkiler ama hangi modelin ürettiği kayıtta görünmez; '
    + 'model değiştiğinde eski ölçümlerle kıyas sessizce yanlış olur.');
});

test('⚠️ her motorun künyesi sağlayıcı adı taşıyor', () => {
  for (const e of ALL_ENGINES) {
    const k = e.surum();
    assert.ok(k && typeof k === 'object', `${e.id}: künye nesne değil`);
    assert.ok(typeof k.saglayici === 'string' && k.saglayici.length,
      `${e.id}: künyede sağlayıcı yok; "hangi sağlayıcı yavaşladı" sorusu cevapsız kalır`);
    assert.ok('model' in k, `${e.id}: künyede model alanı yok`);
  }
});

test('SerpApi motorları bölge bilgisini de taşıyor', () => {
  /* ⚠️ Aynı SerpApi motoru farklı `gl`/`hl` ile FARKLI cevap veriyor; bölge
     künyeye girmezse iki ölçüm aynı koşulda alınmış sanılır. */
  for (const id of ['ai_overview', 'ai_mode', 'copilot']) {
    const e = ALL_ENGINES.find((x) => x.id === id);
    assert.ok(e, `${id} motoru kayıtlı değil`);
    const k = e.surum();
    assert.equal(k.saglayici, 'serpapi');
    assert.ok(k.bolge && typeof k.bolge === 'object', `${id}: bölge bilgisi yok`);
  }
});

test('künye toplama: id -> {saglayici, model}', () => {
  const sahte = [
    { id: 'a', provider: 'p1', surum: () => ({ saglayici: 'p1', model: 'm-1' }) },
    { id: 'b', provider: 'p2', surum: () => ({ saglayici: 'p2', model: 'm-2', bolge: { gl: 'tr' } }) },
  ];
  const k = motorKunyeleri(sahte);
  assert.deepEqual(k.a, { saglayici: 'p1', model: 'm-1' });
  assert.deepEqual(k.b, { saglayici: 'p2', model: 'm-2', bolge: { gl: 'tr' } });
});

test('⚠️ `surum()` OLMAYAN motor ATLANMIYOR, model:null yazılıyor', () => {
  /* Atlamak, künyeye bakan birinin "bu motor taramaya girmemiş" sanmasına yol
     açardı; oysa girmiş ama kimliğini bildirmemiştir. İkisi farklı şeyler. */
  const k = motorKunyeleri([{ id: 'x', provider: 'px' }]);
  assert.ok('x' in k, 'künyesiz motor kayıttan tamamen düştü');
  assert.deepEqual(k.x, { saglayici: 'px', model: null });
});

test('⚠️ `surum()` PATLARSA tarama çökmüyor', () => {
  /* Künye bir yan üründür; onu üretememek ölçümü kaybettirmemeli. */
  const k = motorKunyeleri([{ id: 'y', provider: 'py', surum() { throw new Error('bozuk'); } }]);
  assert.deepEqual(k.y, { saglayici: 'py', model: null });
});

/* ─── Künye kurulumu ─── */

test('künye tüm metodoloji alanlarını taşıyor', () => {
  const p = olcumProtokolu({
    motorKunye: { openai: { saglayici: 'openai', model: 'gpt-x' } },
    guven: { method: 'wilson95' },
    runsPerQuery: 3,
    sorguSeti: { surum: 4, adet: 5, parmakIzi: 'abc123def456' },
  });
  assert.equal(p.surum, PROTOKOL_SURUMU);
  assert.equal(p.skorYontemi, SKOR_YONTEMI);
  assert.equal(p.algilayici, ALGILAYICI_SURUMU);
  assert.equal(p.guvenYontemi, 'wilson95');
  assert.equal(p.runsPerQuery, 3);
  assert.deepEqual(p.sorguSeti, { surum: 4, adet: 5, parmakIzi: 'abc123def456' });
  assert.deepEqual(p.motorlar.openai, { saglayici: 'openai', model: 'gpt-x' });
});

test('eksik girdiyle de künye üretiliyor (ölçüm kaybolmasın)', () => {
  const p = olcumProtokolu({});
  assert.equal(p.surum, PROTOKOL_SURUMU);
  assert.equal(p.guvenYontemi, null);
  assert.equal(p.runsPerQuery, null);
  assert.deepEqual(p.motorlar, {});
});

test('sürüm sabitleri anlamlı değerler', () => {
  assert.ok(Number.isInteger(PROTOKOL_SURUMU) && PROTOKOL_SURUMU >= 1);
  assert.match(SKOR_YONTEMI, /-v\d+$/, 'skor yöntemi sürümsüz; değiştiğinde fark edilmez');
  assert.match(ALGILAYICI_SURUMU, /-v\d+$/, 'algılayıcı sürümsüz');
});

/* ─── Kıyaslanabilirlik ─── */

test('aynı künye kıyaslanabilir', () => {
  const p = olcumProtokolu({ motorKunye: { a: { saglayici: 'x', model: 'm1' } }, runsPerQuery: 3 });
  assert.equal(kiyaslanabilirMi(p, p).kiyaslanabilir, true);
});

test('⚠️⚠️ AYNI motorun ALTINDAKİ model değişimi yakalanıyor', () => {
  /* Bu, motor listesine HİÇ yansımayan ve tamamen görünmez olan değişim.
     `compareCommonEngines` motor SETİNİ karşılaştırıyor; bu ondan bağımsız. */
  const a = olcumProtokolu({ motorKunye: { openai: { saglayici: 'openai', model: 'gpt-4o' } } });
  const b = olcumProtokolu({ motorKunye: { openai: { saglayici: 'openai', model: 'gpt-5' } } });
  const s = kiyaslanabilirMi(a, b);
  assert.equal(s.kiyaslanabilir, false);
  assert.match(s.sebepler.join(' '), /openai modeli değişti/);
});

test('algılayıcı ve tekrar sayısı değişimi yakalanıyor', () => {
  /* ⚠️ SAHTE SÜRÜM, SABİT LİTERAL DEĞİL (08-28). Burada 'detect-v2' yazılıydı;
     `detect.js` gerçekten v2'ye çıkınca iki künye AYNI algılayıcıyı taşır oldu
     ve test "değişim yakalanıyor" derken hiçbir değişim ölçmüyordu (kırmızı
     verdi, yani şansımız vardı; vermeseydi sessizce boşa dönerdi). Sahte sürüm
     artık GERÇEK sabitten türetiliyor: bir sonraki sürüm artışında da farklı
     kalır. */
  const a = olcumProtokolu({ runsPerQuery: 3 });
  const b = { ...olcumProtokolu({ runsPerQuery: 2 }), algilayici: `${ALGILAYICI_SURUMU}-sahte` };
  const s = kiyaslanabilirMi(a, b);
  assert.equal(s.kiyaslanabilir, false);
  assert.equal(s.sebepler.length, 2, `beklenen iki sebep, gelen: ${s.sebepler.join(' | ')}`);
});

test('skor formülü değişimi yakalanıyor', () => {
  const a = olcumProtokolu({});
  const b = { ...olcumProtokolu({}), skorYontemi: 'yeni-formul-v2' };
  assert.equal(kiyaslanabilirMi(a, b).kiyaslanabilir, false);
});

test('künyesi olmayan ölçümle kıyas yapılmıyor', () => {
  /* 08-21 öncesi kayıtlarda künye YOK (protokolSurumu = 0). Onları yenilerle
     yan yana koymak, tam da kaçınmak istediğimiz sessiz hata. */
  assert.equal(kiyaslanabilirMi(null, olcumProtokolu({})).kiyaslanabilir, false);
  assert.equal(kiyaslanabilirMi(olcumProtokolu({}), undefined).kiyaslanabilir, false);
});

test('⚠️⚠️ MOTOR SETİ değişimi kıyaslanamazlık sebebi (2026-06-17 olayının kendisi)', () => {
  /* ⚠️ BU TEST ESKİDEN TERSİNİ SÖYLÜYORDU ("set farkı burada değil,
     `compareCommonEngines` ele alıyor") ve o yüzden gerçek kusuru KİLİTLİYORDU.
     Ölçüldü: openai düşmüş iki künye `{kiyaslanabilir:true, sebepler:[]}`
     veriyordu. Bu, dosyanın başında "bu depo o tuzağı bir kez yaşadı" diye
     anlatılan olayın birebir kendisi: motor seti daraldı, skor düştü, gerçek
     gerileme sanıldı. Fonksiyonun adı ve dokümantasyonu "iki skoru yan yana
     koyabilir miyim" sorusuna cevap veriyormuş gibi duruyor; başka bir
     fonksiyona güvenmek o vaadi tutmamak demekti. */
  const a = olcumProtokolu({ motorKunye: { x: { saglayici: 's', model: 'm' }, openai: { saglayici: 'openai', model: 'g' } } });
  const b = olcumProtokolu({ motorKunye: { x: { saglayici: 's', model: 'm' } } });
  const r = kiyaslanabilirMi(a, b);
  assert.equal(r.kiyaslanabilir, false, 'motor seti daraldı ama "kıyaslanabilir" deniyor');
  assert.ok(r.sebepler.some((x) => x.includes('daraldı') && x.includes('openai')),
    `sebep motoru adlandırmıyor: ${JSON.stringify(r.sebepler)}`);

  const g = kiyaslanabilirMi(b, a);
  assert.equal(g.kiyaslanabilir, false);
  assert.ok(g.sebepler.some((x) => x.includes('genişledi')), 'set genişlemesi sebep sayılmıyor');
});

test('AYNI motor setinde model değişimi hâlâ yakalanıyor (aşırı düzeltme yok)', () => {
  const a = olcumProtokolu({ motorKunye: { x: { saglayici: 's', model: 'm' } } });
  const b = olcumProtokolu({ motorKunye: { x: { saglayici: 's', model: 'n' } } });
  const r = kiyaslanabilirMi(a, b);
  assert.equal(r.kiyaslanabilir, false);
  assert.ok(r.sebepler.some((x) => x.includes('modeli değişti')));
});

test('⚠️⚠️ SORGU SETİ değişimi kıyaslanamazlık sebebi', () => {
  /* Künyeye özellikle yazılan alan karşılaştırmada HİÇ okunmuyordu: farklı
     sorular sorulup aynı skor karşılaştırılıyordu. */
  const a = olcumProtokolu({ sorguSeti: { surum: 4, adet: 5, parmakIzi: 'aaaaaaaaaaaa' } });
  const b = olcumProtokolu({ sorguSeti: { surum: 4, adet: 5, parmakIzi: 'bbbbbbbbbbbb' } });
  const r = kiyaslanabilirMi(a, b);
  assert.equal(r.kiyaslanabilir, false, 'sorgu seti değişti ama "kıyaslanabilir" deniyor');
  assert.ok(r.sebepler.some((x) => x.includes('sorgu seti değişti')));
});

test('⚠️⚠️ KÜNYESİZ ölçüm "eşit" sayılmıyor', () => {
  /* Boş iki nesne `{kiyaslanabilir:true}` veriyordu: hiçbir alan farklı
     olmadığı için hiçbir sebep birikmiyordu. 08-21 öncesi kayıtlarda künye
     HİÇ YOK (`protokolSurumu: 0`), yani bu yol gerçek. */
  const r = kiyaslanabilirMi({}, {});
  assert.equal(r.kiyaslanabilir, false);
  assert.ok(r.sebepler[0].includes('künye taşımayan'));
});

test('⚠️ GÜVEN YÖNTEMİ değişimi kıyaslanamazlık sebebi', () => {
  const a = olcumProtokolu({ guven: { method: 'wilson95' } });
  const b = olcumProtokolu({ guven: { method: 'normal95' } });
  assert.equal(kiyaslanabilirMi(a, b).kiyaslanabilir, false);
});

/* ─── Sorgu seti parmak izi ─── */

test('⚠️⚠️ parmak izi SIRADAN bağımsız, İÇERİKTEN türetiliyor', () => {
  /* Sürüm numarası seti tanımlamıyordu: `snapshot()` değişiklikten ÖNCEKİ seti
     arşivliyor ve baskın yol (`refreshTenantTrackedQueries`) `queryVersions`a
     hiç dokunmuyor, yani sorgu seti tamamen değişse bile sürüm sabit kalıyordu.
     Parmak izi, yazanın kim olduğundan bağımsız. */
  const a = sorguSetiParmakIzi(['cati tamiri', 'cati yalitimi']);
  const b = sorguSetiParmakIzi(['cati yalitimi', 'cati tamiri']);
  const c = sorguSetiParmakIzi(['cati tamiri', 'teras cati']);
  assert.equal(a, b, 'sıra değişimi sahte "set değişti" sinyali üretiyor');
  assert.notEqual(a, c, 'farklı set aynı parmak izini üretti');
  assert.equal(sorguSetiParmakIzi([]), null);
  assert.equal(sorguSetiParmakIzi(null), null);
  assert.match(a, /^[0-9a-f]{12}$/);
});

/* ─── Yazma yolu ─── */

test('⚠️ künye GERÇEKTEN kaydediliyor (yazma yolu davranışsal)', async () => {
  const yazilan = [];
  const sahteDb = {
    async $transaction(fn) {
      return fn({
        competitor: { async findMany() { return []; } },
        citationMetric: { async create({ data }) { yazilan.push(data); return { id: 'm1', ...data }; } },
        benchmarkingResult: { async create({ data }) { return { id: 'b1', ...data }; } },
      });
    },
  };
  const protokol = olcumProtokolu({ motorKunye: { openai: { saglayici: 'openai', model: 'gpt-x' } }, runsPerQuery: 3 });
  await persistCitationMeasurement({
    tenantId: 't1',
    competitorMentions: {},
    selfMentions: {},
    score: 42,
    protokol,
    protokolSurumu: protokol.surum,
  }, sahteDb);

  assert.equal(yazilan.length, 1);
  assert.equal(yazilan[0].protokolSurumu, PROTOKOL_SURUMU,
    'künye sürümü skaler kolona yazılmıyor; "hangi ölçümler künyeli" sorusu JSON gezmeden cevaplanamaz');
  assert.equal(yazilan[0].protokol.motorlar.openai.model, 'gpt-x',
    'künye yazma yolunda düşüyor');
});

test('⚠️ şemada künye kolonları duruyor', async () => {
  /* Kolon düşerse yazma yolu sessizce çalışmaya devam etmez; ama şema
     düzenlemesi sırasında kazara silinmesini burada da yakalayalım. */
  const { readFileSync } = await import('node:fs');
  const { fileURLToPath } = await import('node:url');
  const path = await import('node:path');
  const kok = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const sema = readFileSync(path.join(kok, 'prisma/schema.prisma'), 'utf8');
  const model = sema.slice(sema.indexOf('model CitationMetric {'));
  const govde = model.slice(0, model.indexOf('\n}'));
  assert.match(govde, /protokol\s+Json\?/, 'CitationMetric.protokol kolonu yok');
  assert.match(govde, /protokolSurumu\s+Int\s+@default\(0\)/,
    'protokolSurumu kolonu yok ya da varsayılanı değişmiş; 0 = künyesiz eski kayıt anlamına geliyor');
});
