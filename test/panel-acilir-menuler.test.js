/**
 * ÜST ÇUBUK AÇILIRLARI: BİRİ AÇILINCA DİĞERLERİ KAPANIR.
 *
 * ⚠️⚠️ NEDEN VAR (08-31, kullanıcı ekran görüntüsüyle bildirdi). Üç açılır
 *    (site seçici · bildirim · profil) birbirinden habersizdi ve kapatma
 *    ASİMETRİKTİ: zil açılırken profili kapatıyordu ama profil açılırken zili
 *    kapatmıyordu. ÖLÇÜLDÜ (gerçek panel, 390px): zil sonra profil -> ikisi de
 *    açık, panelleri üst üste biniyor ve alttaki okunamıyor.
 *
 * ⚠️⚠️ İKİNCİ KUSUR AYNI YERDE: kapanan açılırın `aria-expanded`ı BAYAT
 *    kalıyordu. Ölçüldü: profil kapandıktan sonra `aria-expanded` hâlâ "true";
 *    ekran okuyucu kullanıcısına kapalı bir menü "açık" diye bildiriliyordu.
 *
 * ⚠️⚠️ ÜÇÜNCÜ AÇICI BAŞKA PARÇADA: site seçici `panel/06-veri.js` içinde
 *    bağlanıyor ve `wireOverview`in kapsamını göremiyor. İlk düzeltmede
 *    atlandı; ölçüm gösterdi (seçici açılınca bildirim AÇIK kalıyordu) ve
 *    yazıcı `window`a asılarak paylaşıldı. Bu dosya üçünü birden kolluyor.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { panelKaynagi } from './helpers/panelKaynak.js';

const KAYNAK = panelKaynagi();

/** Yorumları atar: iddialar yalnız GERÇEK kod üzerinde kurulsun. */
function kaynak(metin) {
  return metin.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
}

const KOD = kaynak(KAYNAK);

test('⚠️⚠️ üç açılır da TEK YAZICIDAN geçiyor', () => {
  assert.match(KOD, /function acilirAcKapa\(/, 'ortak açılır yazıcısı yok');

  /* Liste veri: yeni bir açılır eklemek bir satır yazmak olmalı. */
  const liste = KOD.match(/const UST_ACILIRLAR\s*=\s*\[([\s\S]*?)\];/);
  assert.ok(liste, '`UST_ACILIRLAR` listesi bulunamadı');
  for (const [kap, dugme] of [['tenantDD', 'tenantBtn'], ['notifDD', 'bellBtn'], ['pmenu', 'profileBtn']]) {
    assert.match(liste[1], new RegExp(`kap: '${kap}', dugme: '${dugme}'`),
      `\`${kap}\` listede yok; o açılır diğerlerini kapatmaz`);
  }
});

test('⚠️⚠️ hiçbir açılır KENDİ `classList.toggle` kopyasını çalıştırmıyor', () => {
  /* ⚠️⚠️ ASIL KUSUR BUYDU: her açıcı durumu elle yazıyordu ve biri diğerini
     bilmiyordu. Kopya bir toggle geri gelirse asimetri de geri gelir. */
  for (const [kap, ad] of [['notifDD', 'bildirim'], ['pmenu', 'profil']]) {
    const desen = new RegExp(`${kap}\\.classList\\.toggle\\('open'\\)|${kap}\\.classList\\.toggle\\("open"\\)`);
    assert.doesNotMatch(KOD, desen, `${ad} açılırı kendi toggle kopyasını çalıştırıyor`);
  }
  /* Profil menüsü değişkeni `pm`, zil `nDD`: değişken üzerinden de olmasın. */
  assert.doesNotMatch(KOD, /pm\.classList\.toggle\('open'/, 'profil menüsü kendi toggle kopyasını çalıştırıyor');
  assert.doesNotMatch(KOD, /nDD\.classList\.toggle\('open'/, 'bildirim açılırı kendi toggle kopyasını çalıştırıyor');
});

test('⚠️⚠️ `aria-expanded` KAPANIRKEN de yazılıyor (bayat kalmıyor)', () => {
  const fn = KOD.slice(KOD.indexOf('function acilirAcKapa'));
  const govde = fn.slice(0, fn.indexOf('\n  }'));
  /* ⚠️ Koşulsuz `setAttribute`: eski kod yalnız açarken yazıyordu. */
  assert.match(
    govde,
    /dugme\.setAttribute\('aria-expanded', acik \? 'true' : 'false'\)/,
    '`aria-expanded` yalnız açılırken yazılıyor; kapanan menü "açık" duyurulur',
  );
  /* Döngü BÜTÜN açılırları dolaşmalı: yalnız hedefe yazmak diğerlerini bayat bırakır. */
  assert.match(govde, /UST_ACILIRLAR\.forEach/, 'yazıcı bütün açılırları dolaşmıyor');
});

test('⚠️⚠️ site seçici (BAŞKA PARÇADA) da ortak yazıcıyı kullanıyor', () => {
  /* ⚠️⚠️ İlk düzeltmede atlandı ve ölçüm yakaladı: seçici açılınca bildirim
     paneli AÇIK kalıyordu. `06-veri.js` ayrı bir parça, `wireOverview`in
     kapsamını göremiyor; yazıcı bu yüzden `window`a asılı. */
  assert.match(KOD, /window\.acilirAcKapa = acilirAcKapa/, 'yazıcı paylaşılmıyor; başka parçadaki açıcı ona ulaşamaz');
  assert.match(KOD, /window\.acilirAcKapa\('tenantDD'\)/, 'site seçici ortak yazıcıyı çağırmıyor');
});

test('⚠️ dışarı tıklama TEK dinleyicide ve HEPSİNİ kapatıyor', () => {
  /* ⚠️⚠️ ÖLÇÜLMÜŞ SINIF: zilin kendi belge dinleyicisi `renderOverview` her
     çalıştığında yeniden ekleniyordu. Aynı hata profil menüsünde 08-14'te
     düzeltilmiş, zil ve site seçici atlanmıştı; ikisi de bu turda kaldırıldı. */
  const kapatmalar = (KOD.match(/acilirAcKapa\(null\)/g) || []).length;
  assert.ok(kapatmalar >= 1, 'dışarı tıklamada hepsini kapatan çağrı yok');

  /* Açılır kaplarını tek tek kapatan eski belge dinleyicileri kalmamalı. */
  assert.doesNotMatch(
    KOD,
    /document\.addEventListener\('click',\s*function\(\)\{\s*nDD\.classList\.remove/,
    'zilin kendi belge dinleyicisi duruyor; her çizimde bir tane daha ekleniyor',
  );
  assert.doesNotMatch(
    KOD,
    /document\.addEventListener\('click', function\(\)\{ const d=byId\('tenantDD'\)/,
    'site seçicinin kendi belge dinleyicisi duruyor; her veri turunda bir tane daha ekleniyor',
  );
});

test('⚠️ Escape hepsini kapatıyor ve odağı geri veriyor', () => {
  /* Bu davranış 08-14'te yazılmıştı; yazıcıya geçişte kaybolmamalı. */
  assert.match(KOD, /\['pmenu','notifDD','tenantDD'\]/, 'Escape dalı üç açılırı birden kapatmıyor');
  assert.match(KOD, /geriVer\.push\('bellBtn'\)/, 'Escape sonrası odak zile geri verilmiyor');
  assert.match(KOD, /geriVer\.push\('profileBtn'\)/, 'Escape sonrası odak profil düğmesine geri verilmiyor');
});
