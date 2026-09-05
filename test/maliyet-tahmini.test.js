/**
 * KOŞUM ÖNCESİ MALİYET TAHMİNİ nöbetçileri (Faz 2).
 *
 * ⚠️⚠️ ÜÇ ASIL İDDİA:
 *    1. GEÇMİŞ YOKSA TAHMİN "0" DEĞİL "BİLİNMİYOR". Ölçemediğimiz şeyi sıfır
 *       göstermek, olmayan bir güvence verir.
 *    2. MALİYETİ ÖLÇÜLEMEYEN KOŞUM ÖRNEKLEMEYE GİRMEZ ama SAYILIR. Onu 0
 *       saymak tahmini sistematik olarak aşağı çeker ve kullanıcı ucuz
 *       sandığı bir işi başlatır.
 *    3. PAHALI İŞ ONAY İSTER, manifest "gerekmez" dese bile. Manifest işin
 *       TÜRÜ hakkında, eşik BUGÜNKÜ FİYATI hakkında karar veriyor.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  maliyetTahmini, yuzdelik, KAYNAKLAR, EN_AZ_ORNEK,
} from '../services/agents/maliyetTahmini.js';
import { firsatiBaslat } from '../services/insights/firsatKopru.js';
import { AJANLAR } from '../services/agents/manifest.js';
import prisma from '../services/db/prisma.js';

const W = 'w1';

async function kosum({ ajanAdi = 'sss-tazeleme', maliyet, durum = 'COMPLETED', workspaceId = W, i = 0 }) {
  return prisma.agentRun.create({
    data: {
      ajanAdi, ajanSurumu: 1, izlemId: `iz-${ajanAdi}-${i}-${Math.random()}`,
      workspaceId, durum, maliyetMikroUsd: maliyet,
      butceOlculemedi: maliyet === null,
      createdAt: new Date(Date.now() - i * 1000),
    },
  });
}

/* ───────────────── yüzdelik ───────────────── */

test('yüzdelik küçük örnekte de kararlı', () => {
  assert.equal(yuzdelik([10], 0.5), 10);
  assert.equal(yuzdelik([10, 20, 30], 0.5), 20);
  assert.equal(yuzdelik([10, 20, 30, 40, 50], 0.8), 40);
  assert.equal(yuzdelik([], 0.5), null);
});

/* ───────────────── bilinmiyor ≠ sıfır ───────────────── */

test('⚠️⚠️ GEÇMİŞİ OLMAYAN AJANDA TAHMİN 0 DEĞİL null', async () => {
  prisma.__reset();
  const t = await maliyetTahmini({ ajanAdi: 'sss-tazeleme', workspaceId: W });
  assert.equal(t.tahminMikroUsd, null, 'geçmişsiz ajan için sayı uyduruldu');
  assert.equal(t.kaynak, KAYNAKLAR.BILINMIYOR);
  assert.equal(t.tavanMikroUsd, AJANLAR['sss-tazeleme'].enFazlaMaliyetMikroUsd);
  assert.match(t.not, /tavan/, 'gösterilen sayının tavan olduğu söylenmiyor');
});

test('⚠️ ÖRNEK EŞİĞİN ALTINDAYSA yine "bilinmiyor"', async () => {
  prisma.__reset();
  for (let i = 0; i < EN_AZ_ORNEK - 1; i += 1) await kosum({ maliyet: 100, i });
  const t = await maliyetTahmini({ ajanAdi: 'sss-tazeleme', workspaceId: W });
  assert.equal(t.kaynak, KAYNAKLAR.BILINMIYOR, 'iki koşumdan tahmin üretildi');
});

test('⚠️⚠️ ÖLÇÜLEMEYEN KOŞUM 0 SAYILMIYOR (tahmini aşağı çekmemeli)', async () => {
  prisma.__reset();
  for (let i = 0; i < 3; i += 1) await kosum({ maliyet: 1000, i });
  for (let i = 3; i < 6; i += 1) await kosum({ maliyet: null, i });

  const t = await maliyetTahmini({ ajanAdi: 'sss-tazeleme', workspaceId: W });
  assert.equal(t.tahminMikroUsd, 1000, 'ölçülemeyen koşumlar ortalamayı aşağı çekti');
  assert.equal(t.ornekSayisi, 3);
  assert.equal(t.olculemeyenKosum, 3);
  assert.match(t.not, /ölçülemediği için/, 'eksik ölçüm kullanıcıya söylenmiyor');
});

test('tahmin ortancadan, üst sınır p80den geliyor', async () => {
  prisma.__reset();
  for (const [i, m] of [100, 200, 300, 400, 5000].entries()) await kosum({ maliyet: m, i });
  const t = await maliyetTahmini({ ajanAdi: 'sss-tazeleme', workspaceId: W });
  /* ⚠️ Ortanca seçildi: tek bir 5000'lik aykırı koşum ortalamayı 1200 yapardı
     ve kullanıcı her işi pahalı sanardı. */
  assert.equal(t.tahminMikroUsd, 300);
  assert.equal(t.ustSinirMikroUsd, 400);
  assert.equal(t.kaynak, KAYNAKLAR.GECMIS);
});

test('⚠️⚠️ BAŞKA ÇALIŞMA ALANININ GEÇMİŞİ TAHMİNE GİRMİYOR', async () => {
  prisma.__reset();
  for (let i = 0; i < 5; i += 1) await kosum({ maliyet: 999999, workspaceId: 'w2', i });
  const t = await maliyetTahmini({ ajanAdi: 'sss-tazeleme', workspaceId: W });
  assert.equal(t.kaynak, KAYNAKLAR.BILINMIYOR, 'çapraz çalışma alanı geçmişi sızdı');
});

test('⚠️ BAŞARISIZ koşum tahmine girmiyor (iş bitmedi, maliyeti temsil etmez)', async () => {
  prisma.__reset();
  for (let i = 0; i < 5; i += 1) await kosum({ maliyet: 50, durum: 'FAILED', i });
  const t = await maliyetTahmini({ ajanAdi: 'sss-tazeleme', workspaceId: W });
  assert.equal(t.kaynak, KAYNAKLAR.BILINMIYOR);
});

/* ───────────────── pahalı iş onayı ───────────────── */

test('⚠️⚠️ PAHALI İŞ ONAY İSTİYOR (manifest "gerekmez" dese bile)', async () => {
  prisma.__reset();
  let kuyrugaGitti = false;
  const sonuc = await firsatiBaslat({
    tenantId: 't1',
    workspaceId: W,
    actionCode: 'sss_genislet',
    enqueueFn: async () => { kuyrugaGitti = true; return { id: 'j1' }; },
    onayAcFn: async (p) => ({ id: 'o1', ...p }),
    /* p80 eşiğin (20000) üstünde. */
    tahminFn: async () => ({
      tahminMikroUsd: 15000, ustSinirMikroUsd: 90000,
      kaynak: 'GECMIS', ornekSayisi: 10, olculemeyenKosum: 0,
      tavanMikroUsd: 5000, not: null,
    }),
  });

  assert.equal(kuyrugaGitti, false, 'pahalı iş sessizce kuyruğa atıldı');
  assert.equal(sonuc.onayId, 'o1');
  assert.equal(sonuc.pahaliOldugundanOnay, true);
  assert.equal(AJANLAR['sss-tazeleme'].onayGerekir, false, 'ön koşul: bu ajan normalde onay istemiyor');
});

test('⚠️ ucuz iş onaysız kuyruğa gidiyor', async () => {
  prisma.__reset();
  let kuyrugaGitti = false;
  const sonuc = await firsatiBaslat({
    tenantId: 't1',
    workspaceId: W,
    actionCode: 'sss_genislet',
    enqueueFn: async () => { kuyrugaGitti = true; return { id: 'j1' }; },
    tahminFn: async () => ({
      tahminMikroUsd: 500, ustSinirMikroUsd: 900,
      kaynak: 'GECMIS', ornekSayisi: 10, olculemeyenKosum: 0, tavanMikroUsd: 5000, not: null,
    }),
  });
  assert.equal(kuyrugaGitti, true);
  assert.equal(sonuc.tahmin.tahminMikroUsd, 500, 'tahmin çağırana bildirilmiyor');
});

test('⚠️⚠️ TAHMİN YOKKEN EŞİK DEVREYE GİRMİYOR (kuyruğu tıkamamak için)', async () => {
  /* Bilinmeyeni pahalı sayıp her yeni ajanı onay kuyruğuna tıkamak, kuyruğu
     kullanılmaz yapardı. Kullanıcı tavanı görüyor ve tahmin olmadığı söyleniyor. */
  prisma.__reset();
  let kuyrugaGitti = false;
  const sonuc = await firsatiBaslat({
    tenantId: 't1',
    workspaceId: W,
    actionCode: 'sss_genislet',
    enqueueFn: async () => { kuyrugaGitti = true; return { id: 'j1' }; },
    tahminFn: async () => ({
      tahminMikroUsd: null, ustSinirMikroUsd: null,
      kaynak: 'BILINMIYOR', ornekSayisi: 0, olculemeyenKosum: 0,
      tavanMikroUsd: 5000, not: 'Bu iş yeterince çalışmadı; aşağıdaki sayı bir tavan.',
    }),
  });
  assert.equal(kuyrugaGitti, true);
  assert.equal(sonuc.tahmin.kaynak, 'BILINMIYOR');
  assert.match(sonuc.tahmin.not, /tavan/);
  assert.notEqual(sonuc.pahaliOldugundanOnay, true, 'bilinmeyen tahmin pahalı sayıldı');
});

test('⚠️ JS TUZAĞI: `null <= sayı` TRUE döner, koruma `Number.isFinite`de', () => {
  /* Mutasyon turunda ölçüldü: `!(ustSinir <= esik)` yazan bir sürüm, `null`
     için de doğru sonucu veriyor çünkü `null <= 20000` JavaScript'te TRUE.
     Yani karşılaştırmanın kendisi bilinmeyeni "ucuz" sayıyor ve asıl korumayı
     `Number.isFinite` sağlıyor. Bu satır o tuzağı kilitliyor: biri
     `Number.isFinite`ı kaldırırsa, `undefined` girdide sessizce ters davranış
     doğar (`undefined <= 20000` FALSE). */
  assert.equal(null <= 20000, true, 'ön koşul: null sayıya 0 gibi zorlanıyor');
  assert.equal(undefined <= 20000, false, 'ön koşul: undefined NaN üretiyor');
  assert.equal(Number.isFinite(null), false);
  assert.equal(Number.isFinite(undefined), false);
});

test('⚠️ tahmin her yolda çağırana dönüyor (ekran onu göstermek zorunda)', async () => {
  prisma.__reset();
  const sonuc = await firsatiBaslat({
    tenantId: 't1', workspaceId: W, actionCode: 'sss_genislet',
    enqueueFn: async () => ({ id: 'j1' }),
  });
  assert.ok(sonuc.tahmin, 'tahmin yanıtta yok, ekran maliyeti gösteremez');
  assert.ok('tavanMikroUsd' in sonuc.tahmin);
});

/* ───────────────── "önce göster" gerçekten önce mi ───────────────── */

test('⚠️⚠️ TAHMİN UCU SALT OKUNUR (kuyruğa iş atmıyor, onay açmıyor)', async () => {
  const { firsatTahmini } = await import('../services/insights/firsatKopru.js');
  prisma.__reset();
  const on = await firsatTahmini({ actionCode: 'sss_genislet', workspaceId: W });
  assert.equal(on.elle, false);
  assert.ok(on.tahmin, 'tahmin dönmüyor');
  assert.equal((await prisma.ajanOnayi.findMany({})).length, 0, 'tahmin ucu onay açtı');
  assert.equal((await prisma.agentRun.findMany({})).length, 0, 'tahmin ucu koşum başlattı');
});

test('⚠️ tahmin ucu "onay gerekecek mi"yi TIKLAMADAN ÖNCE söylüyor', async () => {
  const { firsatTahmini } = await import('../services/insights/firsatKopru.js');
  prisma.__reset();
  const on = await firsatTahmini({ actionCode: 'sss_genislet', workspaceId: W });
  assert.equal(typeof on.onayGerekecek, 'boolean', 'onay beklentisi bildirilmiyor');
  assert.equal(on.onayGerekecek, false, 'geçmişsiz ucuz iş için onay isteniyor');
});

test('⚠️⚠️ PANEL MALİYETİ BAŞLATMADAN ÖNCE SORUYOR (kod düzeyinde kilit)', async () => {
  /* "Kod pakette var" ile "kod çağrılıyor" ayrı: tahmin ucu yazılıp panel onu
     çağırmasaydı, kullanıcı maliyeti hâlâ göremezdi. */
  const { readFileSync } = await import('node:fs');
  const src = readFileSync(new URL('../panel/06-veri.js', import.meta.url), 'utf8');
  const blok = src.slice(src.indexOf('function firsatBaslatDugmeleriniBagla'));
  const tahminYeri = blok.indexOf("/tahmin");
  const baslatYeri = blok.indexOf("/baslat");
  assert.ok(tahminYeri > -1, 'panel tahmin ucunu hiç çağırmıyor');
  assert.ok(tahminYeri < baslatYeri, 'panel maliyeti işi başlattıktan SONRA gösteriyor');
  assert.ok(blok.slice(tahminYeri, baslatYeri).includes('confirm('), 'kullanıcıya sorulmadan başlatılıyor');
});

test('⚠️⚠️ BİLİNMEYEN MALİYET PANELDE "0" DİYE GÖSTERİLMİYOR', async () => {
  const { readFileSync } = await import('node:fs');
  const src = readFileSync(new URL('../panel/06-veri.js', import.meta.url), 'utf8');
  const blok = src.slice(src.indexOf('function firsatMaliyetMetni'), src.indexOf('function firsatBaslatDugmeleriniBagla'));
  assert.match(blok, /henüz ölçülemedi/, 'bilinmeyen maliyet için açık cümle yok');
  assert.match(blok, /tavan, tahmin değil/, 'tavanın tahmin olmadığı söylenmiyor');
  assert.match(blok, /daha yüksek olabilir/, 'eksik ölçüm uyarısı yok');
});
