/**
 * Dört zayıf halkanın düzeltmesi (2026-10-14).
 *
 * 1) Tarama tavanı pakete bağlı, FREE'de eski davranış aynen duruyor.
 * 2) Holdout "kullanılamıyor" hâli çıplak kod değil, ne yapılacağını söylüyor.
 * 3) Dönüşüm köprüsü: "bağlı değil" ile "bağlı ama dönüşüm yok" ayrı.
 * 4) Hüküm metni tek kaynakta (panel kendi cümlesini uydurmuyor).
 */

import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import prisma from '../services/db/prisma.js';
import { getPlanLimits } from '../config/plans.js';
import { buildHoldoutAnalysis, HUKUM_METNI, EN_AZ_KONTROL } from '../services/boost/holdout.js';
import { getKopruDurumu } from '../services/attribution/aiTraffic.js';

beforeEach(() => prisma.__reset());

/* ── 1. TARAMA TAVANI ─────────────────────────────────────────────── */

test('tarama tavanı pakete bağlı ve kademeli artıyor', () => {
  const free = getPlanLimits('FREE').seoTaramaSayfa;
  const pro = getPlanLimits('PRO').seoTaramaSayfa;
  const agency = getPlanLimits('AGENCY').seoTaramaSayfa;
  assert.equal(free, 12, 'FREE eski sabitle AYNI kalmalı (davranış değişmesin)');
  assert.ok(pro > free, 'ücretli pakette tavan artmalı');
  assert.ok(agency > pro, 'ajans paketi en yüksek tavanı almalı');
});

/* ── 2. HOLDOUT: SESSİZ ÇIKMAZ YOK ────────────────────────────────── */

async function tohumHoldout({ izlenen, boostlanan }) {
  prisma.__seed('tenant', [{ id: 't1', trackedQueries: izlenen, workspaceId: 'ws1' }]);
  prisma.__seed('boostRun', [{ id: 'b1', tenantId: 't1', status: 'DEPLOYED', targetQueries: boostlanan }]);
}

test('⚠️ KONTROL GRUBU KALMAMIŞSA: sebep + ne yapılacağı + sayılar döner', async () => {
  await tohumHoldout({ izlenen: ['a', 'b'], boostlanan: ['a', 'b'] });
  const r = await buildHoldoutAnalysis('t1');

  assert.equal(r.available, false);
  assert.equal(r.reason, 'no_control_group');
  assert.match(r.baslik, /Karşılaştırma grubu/i);
  assert.match(r.neYapmali, /dışında bırakın|yeni sorgu/i, 'ne yapılacağı yazılmalı');
  assert.equal(r.izlenenToplam, 2, 'panel "kaçın kaçı" diyebilmeli');
  assert.equal(r.iyilestirilen, 2);
  assert.equal(r.kontrolSayisi, 0);
  assert.equal(r.gerekenKontrol, EN_AZ_KONTROL);
});

test('⚠️ HİÇ İYİLEŞTİRME YOKSA da sessiz kalmıyor', async () => {
  prisma.__seed('tenant', [{ id: 't1', trackedQueries: ['a', 'b', 'c'], workspaceId: 'ws1' }]);
  const r = await buildHoldoutAnalysis('t1');
  assert.equal(r.reason, 'no_boosted_queries');
  assert.ok(r.baslik, 'başlık boş olmamalı');
  assert.match(r.neYapmali, /iyileştirme/i);
});

test('⚠️ İKİ TARAMA YOKSA sebep kodu ile metin EŞLEŞİYOR (anahtar kayması tuzağı)', async () => {
  await tohumHoldout({ izlenen: ['a', 'b', 'c', 'd'], boostlanan: ['a', 'b'] });
  prisma.__seed('citationMetric', []);
  const r = await buildHoldoutAnalysis('t1');

  assert.equal(r.reason, 'need_two_scans');
  /* İlk yazımda metin haritasının anahtarı `not_enough_metrics`ti; kod başka
     bir dize döndürdüğü için müşteriye genel cümle giderdi. */
  assert.match(r.baslik, /Önce ve sonra/i, 'sebep koduna ait metin bulunmalı');
  assert.ok(r.neYapmali, 'ne yapılacağı boş kalmamalı');
});

test('hüküm metni dört hâli de kapsıyor ve tek kaynakta', () => {
  for (const h of ['causal', 'trend', 'flat', 'insufficient']) {
    assert.ok(HUKUM_METNI[h], h + ' için metin yok');
    assert.ok(HUKUM_METNI[h].baslik && HUKUM_METNI[h].aciklama);
  }
  /* ⚠️ "causal" bile garanti dili KULLANMAMALI: kontrol sorguları da site
     geneline yayınlanan dosyalardan etkileniyor. */
  assert.doesNotMatch(HUKUM_METNI.causal.aciklama, /garanti|kesin/i);
  assert.match(HUKUM_METNI.trend.aciklama, /bağlayamıyoruz|genel trend/i);
});

/* ── 3. DÖNÜŞÜM KÖPRÜSÜ ───────────────────────────────────────────── */

test('⚠️ SİNYAL YOKSA "ölçüm yok" denir, "dönüşüm olmadı" DENMEZ', async () => {
  const k = await getKopruDurumu('t1', { hits: 0, donusum: 0 });
  assert.equal(k.durum, 'bagli_degil');
  assert.match(k.aciklama, /ölçüm yok/i);
  assert.ok(k.neYapmali, 'kurulum yolu gösterilmeli');
  assert.equal(k.wpKurulu, false);
});

test('WordPress eklentisi kuruluysa köprü bağlı sayılır, dönüşüm yoksa ayrı söylenir', async () => {
  prisma.__seed('wordPressInstallation', [{
    id: 'w1', tenantId: 't1', instanceId: 'i1', origin: 'https://ornek.com',
    pluginVersion: '1.13.0', lastSeenAt: new Date(),
  }]);
  const k = await getKopruDurumu('t1', { hits: 0, donusum: 0 });
  assert.equal(k.durum, 'bagli_donusum_yok');
  assert.equal(k.wpKurulu, true);
  /* WP kuruluysa dönüşümü eklenti kendi yakalıyor → ek talimat gereksiz. */
  assert.equal(k.neYapmali, null);
});

test('ziyaret sinyali varsa köprü bağlı sayılır (WP olmadan da)', async () => {
  const k = await getKopruDurumu('t1', { hits: 5, donusum: 0 });
  assert.equal(k.durum, 'bagli_donusum_yok');
  assert.ok(k.neYapmali, 'WP dışı kurulumda dönüşüm ucu uyarısı kalmalı');
});

test('dönüşüm varsa durum çalışıyor', async () => {
  const k = await getKopruDurumu('t1', { hits: 10, donusum: 2 });
  assert.equal(k.durum, 'calisiyor');
  assert.equal(k.neYapmali, null);
});

test('kullanılmış edge anahtarı tek başına köprüyü bağlı sayar', async () => {
  prisma.__seed('edgeApiKey', [{
    id: 'k1', tenantId: 't1', keyHash: 'h1', label: 'edge', revokedAt: null, lastUsedAt: new Date(),
  }]);
  const k = await getKopruDurumu('t1', { hits: 0, donusum: 0 });
  assert.equal(k.anahtarKullanildi, true);
  assert.equal(k.durum, 'bagli_donusum_yok');
});

test('⚠️ HİÇ KULLANILMAMIŞ anahtar köprüyü bağlı SAYMAZ (anahtar üretmek kurulum değildir)', async () => {
  prisma.__seed('edgeApiKey', [{
    id: 'k1', tenantId: 't1', keyHash: 'h1', label: 'edge', revokedAt: null, lastUsedAt: null,
  }]);
  const k = await getKopruDurumu('t1', { hits: 0, donusum: 0 });
  assert.equal(k.durum, 'bagli_degil');
});
