/**
 * FIRSAT KÖPRÜSÜ nöbetçileri: fırsat -> onay -> kuyruk -> koşum.
 *
 * ⚠️⚠️ ASIL İDDİA: "otomatikleştiremiyoruz" ile "bir şey ters gitti" AYRI.
 *    Coaching 15 aksiyon üretiyor, bugün yalnız birinin otomatik karşılığı
 *    var. Ötekiler insanın yapacağı işler; onları hata olarak sunmak,
 *    kullanıcıya var olmayan bir arıza göstermek olurdu.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { AJAN_ESLEMESI, otomatiklestirilebilir, firsatiBaslat } from '../services/insights/firsatKopru.js';
import { ISLER, isAl, calistirilabilir } from '../services/agents/isler.js';
import { AJANLAR } from '../services/agents/manifest.js';
import prisma from '../services/db/prisma.js';

const KOK = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const T = 't1';

/* ───────────────── eşleşme ───────────────── */

test('⚠️⚠️ EŞLEŞMESİ OLMAYAN fırsat HATA değil, "elle yapılır"', async () => {
  prisma.__reset();
  const r = await firsatiBaslat({ tenantId: T, actionCode: 'niyet_icerik_blogu' });
  assert.equal(r.elle, true);
  assert.equal(r.ajanAdi, null);
});

test('eşleşme haritasındaki her ajan GERÇEKTEN tanımlı', () => {
  for (const [kod, ajan] of Object.entries(AJAN_ESLEMESI)) {
    assert.ok(AJANLAR[ajan], `${kod} -> ${ajan}: manifest yok`);
    assert.ok(calistirilabilir(ajan), `${kod} -> ${ajan}: uygulaması yok`);
  }
});

test('⚠️ MANİFESTİ olup İŞİ olmayan ajan çalıştırılamıyor (sessizce geçmiyor)', () => {
  /* `icerik-yayini` manifesti var ama uygulaması bilerek yok (otomatik yayın
     kararı bekliyor). Sessizce hiçbir şey yapmak, kullanıcının işi
     başlattığını sanmasına yol açardı. */
  assert.ok(AJANLAR['icerik-yayini'], 'ön koşul: manifest var');
  assert.equal(calistirilabilir('icerik-yayini'), false);
  assert.throws(() => isAl('icerik-yayini'), /uygulaması yok/);
});

test('otomatiklestirilebilir hem eşleşme hem uygulama arıyor', () => {
  assert.equal(otomatiklestirilebilir('sss_genislet'), true);
  assert.equal(otomatiklestirilebilir('bilinmeyen_kod'), false);
});

/* ───────────────── onaysız yol: kuyruğa ───────────────── */

test('⚠️⚠️ ONAY GEREKTİRMEYEN iş KUYRUĞA giriyor, istek içinde KOŞMUYOR', async () => {
  prisma.__reset();
  let kuyrukCagrisi = null;
  const r = await firsatiBaslat({
    tenantId: T,
    workspaceId: 'w1',
    actionCode: 'sss_genislet',
    enqueueFn: async (d) => { kuyrukCagrisi = d; return { id: 'job-1' }; },
  });
  assert.equal(r.elle, false);
  assert.equal(r.jobId, 'job-1');
  assert.equal(r.ajanAdi, 'sss-tazeleme');
  assert.deepEqual(kuyrukCagrisi, {
    ajanAdi: 'sss-tazeleme', tenantId: T, workspaceId: 'w1', onayId: null,
  });
});

/* ───────────────── onaylı yol: talep açılıyor ───────────────── */

test('onaysız ajan için ONAY TALEBİ AÇILMIYOR (aşırı düzeltme yok)', async () => {
  /* ⚠️ İLK YAZIMDA BU TESTİN ADI "ONAY GEREKTİREN iş kuyruğa alınmıyor" idi ama
     `sss_genislet` -> `sss-tazeleme` eşlemesi ONAYSIZ bir ajana gidiyor, yani
     test adının söylediği şeyi HİÇ sınamıyordu. Ad ile kapsam ayrışması bu
     oturumda ikinci kez yakalandı (öteki: sahte "zaman aşımı" testi). */
  prisma.__reset();
  let kuyrugaGirdi = false;
  let acilanTalep = null;
  const r = await firsatiBaslat({
    tenantId: T,
    workspaceId: 'w1',
    actionCode: 'sss_genislet',
    enqueueFn: async () => { kuyrugaGirdi = true; return { id: 'x' }; },
    onayAcFn: async (d) => { acilanTalep = d; return { id: 'onay-1' }; },
  });
  assert.equal(kuyrugaGirdi, true, 'onaysız ajan kuyruğa girmeli');
  assert.equal(acilanTalep, null, 'onaysız ajan için talep açılmamalı');
  assert.equal(r.onayId, undefined);
});

test('⚠️⚠️ ONAYLI YOL BUGÜN ULAŞILAMAZ ve bu DÜRÜSTÇE kaydedildi', () => {
  /* Onay dalı yazılı ama bugün hiçbir aksiyon ona gitmiyor: onay gerektiren
     tek manifest (`icerik-yayini`) eşleme haritasında YOK ve uygulaması da
     yok (otomatik yayın kararı bekliyor).
     ⚠️ BU TEST BİR HATIRLATICI: dış-işlem yapan bir ajan eşlemeye eklendiği
        gün burası kırmızı verecek ve onaylı yolun DAVRANIŞ testi yazılmadan
        geçilemeyecek. "Yazdım ama hiç koşmadı" hâli sessiz kalmasın. */
  const onayliEslesenler = Object.entries(AJAN_ESLEMESI)
    .filter(([, ajan]) => AJANLAR[ajan]?.onayGerekir);
  assert.deepEqual(
    onayliEslesenler, [],
    'Onay gerektiren bir ajan artık eşlemede: onaylı yolun davranış testini yaz '
    + '(talep açılıyor mu, kuyruğa ALINMIYOR mu) ve bu testi güncelle.'
  );
});

test('⚠️⚠️ ONAY KARARI MANİFESTTEN okunuyor, köprü kendi kuralını koymuyor', () => {
  /* İki yerde iki politika olsaydı biri bayatlar ve dış dünyaya çıkan bir iş
     onaysız koşabilirdi. */
  const src = readFileSync(path.join(KOK, 'services/insights/firsatKopru.js'), 'utf8');
  const kod = src.replace(/\/\*[\s\S]*?\*\//g, '');
  assert.match(kod, /manifest\.onayGerekir/, 'onay kararı manifestten okunmuyor');
  assert.ok(!/onayGerekir\s*[:=]\s*(true|false)/.test(kod), 'köprü kendi onay kuralını koymuş');
});

/* ───────────────── kapsam ───────────────── */

test('site seçilmeden iş başlatılamıyor', async () => {
  prisma.__reset();
  await assert.rejects(() => firsatiBaslat({ actionCode: 'sss_genislet' }), /Site seçilmeden/);
});

/* ───────────────── kuyruk sözleşmesi ───────────────── */

test('⚠️⚠️ AGENT_RUN kuyruğu DLQ replay haritasında (park edilen iş kurtarılabilsin)', () => {
  /* Bu kuyruk bilerek `attempts: 1`; haritada olmasaydı park edilen bir koşum
     `DLQ_UNKNOWN_ORIGIN` ile bir daha hiç çalıştırılamazdı. Aynı hata 08-17'de
     STUDIO_WRITE için yapılmıştı. */
  const dlq = readFileSync(path.join(KOK, 'services/queue/dlq.js'), 'utf8');
  assert.match(dlq, /QUEUE_NAMES\.AGENT_RUN\]:\s*enqueueAgentRun/);
});

test('⚠️⚠️ ajan koşumu TEKRAR DENENMİYOR (attempts: 1)', () => {
  /* Her deneme yeni bir LLM faturası; ayrıca onay TEK KULLANIMLIK, ilk deneme
     onayı tüketirse ikincisi anlamsız bir hatayla düşer. */
  const idx = readFileSync(path.join(KOK, 'services/queue/index.js'), 'utf8');
  const blok = idx.slice(idx.indexOf('export const agentRunQueue'));
  const govde = blok.slice(0, blok.indexOf('});'));
  assert.match(govde, /attempts:\s*1/, 'ajan koşumu tekrar deneniyor: çift fatura');
});

test('⚠️⚠️ TEKİLLEŞTİRME anahtarında onayId var', () => {
  /* Anahtar yalnız ajan+tenant+gün olsaydı, aynı gün ikinci kez onay veren
     kullanıcının işi sessizce atlanır ve onayı kullanılmadan süresi dolardı. */
  const idx = readFileSync(path.join(KOK, 'services/queue/index.js'), 'utf8');
  const blok = idx.slice(idx.indexOf('export async function enqueueAgentRun'));
  const govde = blok.slice(0, blok.indexOf('\nexport '));
  assert.match(govde, /data\.onayId[\s\S]{0,120}agent-run-\$\{data\.ajanAdi\}-\$\{data\.onayId\}/,
    'onaylı iş gün bazlı tekilleştirmeye düşüyor');
});

test('işlemci ONAY KAPISINI kopyalamıyor (kapı koşumun içinde)', () => {
  const src = readFileSync(path.join(KOK, 'services/queue/processors/agentRunProcessor.js'), 'utf8');
  const kod = src.replace(/\/\*[\s\S]*?\*\//g, '');
  assert.ok(!/onayiTuket|durum: 'ONAYLI'/.test(kod),
    'kapı iki yerde: biri bayatlar');
  assert.match(kod, /onayId/, 'onayId taşınmıyor');
});

test('⚠️ başarısız koşum kuyrukta da BAŞARISIZ sayılıyor (SLO kirlenmesin)', () => {
  const src = readFileSync(path.join(KOK, 'services/queue/processors/agentRunProcessor.js'), 'utf8');
  assert.match(src, /durum === 'FAILED'[\s\S]{0,200}throw/,
    'başarısız koşum "tamamlandı" görünürse DLQ ve SLO ölçümü yanılır');
});

test('iş defterindeki her ad manifestte de var', () => {
  for (const ad of Object.keys(ISLER)) {
    assert.ok(AJANLAR[ad], `iş var, manifest yok: ${ad}`);
  }
});

/* ───────────────── HTTP sınırı ───────────────── */

test('⚠️⚠️ UÇ KAPILI: kimlik + rol + kiracı erişimi + YAZMA sınırlayıcısı', () => {
  const src = readFileSync(path.join(KOK, 'routes/insights.js'), 'utf8');
  const bas = src.indexOf("'/:tenantId/firsat/:actionCode/baslat'");
  assert.ok(bas > 0, 'uç rotada yok');
  const blok = src.slice(bas, bas + 400);
  assert.match(blok, /authenticate/, 'kimlik kapısı yok');
  assert.match(blok, /checkRole\(/, 'rol kapısı yok');
  assert.match(blok, /requireTenantAccess/, 'kiracı kapısı yok');
  assert.match(blok, /apiWriteLimiter/,
    'okuma sınırlayıcısı: bu uç kuyruğa PARA harcayan iş atıyor');
});

test('⚠️ uç kapsamı GÖVDEDEN okumuyor', () => {
  const src = readFileSync(path.join(KOK, 'controllers/insightsController.js'), 'utf8');
  const bas = src.indexOf('export async function firsatBaslatHandler');
  assert.ok(bas > 0, 'handler yok');
  const govde = src.slice(bas, bas + 900);
  assert.match(govde, /req\.params\.tenantId/, 'kiracı rotadan okunmuyor');
  assert.ok(!/req\.body\?\.tenantId|req\.body\.tenantId/.test(govde), 'kiracı gövdeden okunuyor: IDOR');
});

test('⚠️⚠️ ELLE yapılan iş 200 dönüyor, HATA değil', () => {
  /* 4xx dönmek kullanıcıya var olmayan bir arıza göstermek olurdu. */
  const src = readFileSync(path.join(KOK, 'controllers/insightsController.js'), 'utf8');
  const bas = src.indexOf('export async function firsatBaslatHandler');
  const govde = src.slice(bas, bas + 900);
  assert.match(govde, /status\(200\)/);
  assert.ok(!/status\(4\d\d\)/.test(govde), 'elle yapılan işe hata durumu dönülüyor');
});

/* ───────────────── panel <-> uç sözleşmesi ───────────────── */

test('⚠️⚠️ PANEL `code` GÖNDERİYOR, `actionKey` DEĞİL (sessiz kırılma)', () => {
  /* ⚠️ BU BİR GERİLEME TESTİ ve kusur commit ÖNCESİ yakalandı. `actionKey`,
     kodun sha256 özeti (`createActionKey`), kodun kendisi DEĞİL. Uç eşleme
     haritasını KODLA arıyor; özet gönderilseydi hiçbir zaman eşleşmez ve uç
     SESSİZCE "bu iş elle yapılır" derdi. Görünmez bir hata olurdu: düğme
     çalışıyor gibi görünür, her seferinde aynı yanlış cevabı verirdi. */
  const panel = readFileSync(path.join(KOK, 'panel/06-veri.js'), 'utf8');
  const bas = panel.indexOf('var baslatDugmesi');
  assert.ok(bas > 0, 'başlat düğmesi panelde yok');
  const govde = panel.slice(bas, bas + 420);
  assert.match(govde, /a\.code/, 'panel kodu göndermiyor');
  assert.ok(!/data-firsat-baslat="' \+ esc\(String\(a\.actionKey/.test(govde),
    'panel özet gönderiyor: uç hiçbir zaman eşleşmez');
});

test('⚠️⚠️ `otomatik` bayrağını SUNUCU söylüyor, panel TAHMİN ETMİYOR', () => {
  /* Panel eşleme haritasını bilseydi, harita değiştiğinde bayatlar ve olmayan
     bir işe "Başlat" düğmesi çizerdi. */
  const ctrl = readFileSync(path.join(KOK, 'controllers/insightsController.js'), 'utf8');
  assert.match(ctrl, /action\.otomatik = otomatiklestirilebilir\(action\.code\)/,
    'sunucu otomatik bayrağını yazmıyor');
  const panel = readFileSync(path.join(KOK, 'panel/06-veri.js'), 'utf8');
  const kod = panel.replace(/\/\*[\s\S]*?\*\//g, '');
  assert.ok(!/sss_genislet|AJAN_ESLEMESI/.test(kod),
    'panel eşleme haritasını kendi taşıyor: bayatlar');
});

test('⚠️ otomatik karşılığı OLMAYAN işe düğme çizilmiyor', () => {
  const panel = readFileSync(path.join(KOK, 'panel/06-veri.js'), 'utf8');
  const bas = panel.indexOf('var baslatDugmesi');
  const govde = panel.slice(bas, bas + 420);
  assert.match(govde, /a\.otomatik/,
    'düğme herkese çiziliyor: basıp "elle yapılır" alan kullanıcı bozuk özellik sanır');
});

test('⚠️ puanı OLMAYAN aksiyonda rozet çizilmiyor ("0 puan" kötü fırsat diye okunur)', () => {
  const panel = readFileSync(path.join(KOK, 'panel/06-veri.js'), 'utf8');
  const bas = panel.indexOf('var puanRozeti');
  assert.ok(bas > 0, 'puan rozeti yok');
  const govde = panel.slice(bas, bas + 600);
  assert.match(govde, /typeof a\.puan\.skor === 'number'/, 'puan yokluğu kontrol edilmiyor');
  assert.match(govde, /ölçüldü/, 'kaç ölçütün ölçüldüğü söylenmiyor');
});
