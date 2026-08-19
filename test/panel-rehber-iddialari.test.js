/**
 * PANEL REHBERİNDEKİ SAYISAL İDDİALAR KATALOGLA BAĞLI.
 *
 * ⚠️⚠️ NEDEN VAR. 08-20 denetiminde Rehber'de ÜÇ yanlış iddia bulundu ve üçü de
 *    aynı sınıftandı: koda gömülü bir sayı, kaynağıyla bağı olmadan yaşıyordu.
 *      · "Her plan aylık tarama hakkı içerir (ör. 200)" → hiçbir pakete uymuyor
 *        (FREE ömür boyu 1 · SEO ayda 2 · PRO 30 · AGENCY 300).
 *      · "6 motor: … Copilot" → gerçek sayı 8 ve liste de yanlıştı.
 *      · "15 sn geri-alma süresiyle" → böyle bir süre hiç olmadı.
 *    İlk ikisi kaynağına bağlandı; bu dosya KALAN sayısal iddiaları kolluyor,
 *    çünkü prose içindeki sayı sessizce sürükleniyor ve kimse fark etmiyor.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { getPlanLimits } from '../config/plans.js';
import { panelKodu } from './helpers/panelKaynak.js';

const KOD = panelKodu();
/* ⚠️ DİLİM SINIRI İLERİ DOĞRU ARANIYOR. İlk yazımda bitiş için "İpuçları"
   kullanılmıştı; o kelime SSS'ten ÖNCE (alt-menü düğmesinde) geçiyor ve dilim
   ters dönüp BOŞ kalıyordu, yani test hiçbir şey ölçmeden kırmızı veriyordu.
   Aynı hata bu oturumda altıncı kez çıktı: sınır arayan nöbetçi, aradığı
   metnin BAŞKA bir bağlamda da geçebileceğini varsaymalı. */
const _sssBas = KOD.indexOf('Sık Sorulan Sorular');
const SSS = KOD.slice(_sssBas, KOD.indexOf('vis-sub', _sssBas + 20));

test('⚠️ "kaç site izleyebilirim" cümlesi kademe limitleriyle AYNI', () => {
  const free = getPlanLimits('FREE').sites;
  const pro = getPlanLimits('PRO').sites;
  assert.ok(SSS.includes(`Ücretsiz kademede ${free} site, ücretli paketlerde ${pro} site`),
    `Rehber site sayısı katalogla ayrışmış (katalog: FREE ${free}, PRO ${pro}). Cümleyi güncelle.`);
});

test('⚠️⚠️ REHBER OLMAYAN BİR SÜREYİ ANMIYOR (hesap silme anında uygulanıyor)', () => {
  /* "geri alınamaz, 15 sn geri-alma süresiyle" cümlesi kendisiyle çelişiyordu
     ve böyle bir bekleme hiç yazılmadı: `DELETE /api/auth/me` anında siliyor. */
  assert.ok(!/geri-alma süresi/.test(KOD), 'panel var olmayan bir geri alma süresi vaat ediyor');
  assert.ok(!/\d+\s*sn geri/.test(KOD), 'panel var olmayan bir geri alma süresi vaat ediyor');
});

test('⚠️ KOTA örneği ARTIK UYDURMA DEĞİL: ya katalogdan ya da hiç sayı yok', () => {
  const kota = SSS.slice(SSS.indexOf('Tarama kotası nasıl işliyor'));
  const bolum = kota.slice(0, kota.indexOf('</details>'));
  const sayilar = [...bolum.matchAll(/\b(\d+)\b/g)].map((m) => Number(m[1]));
  const gecerli = new Set([
    getPlanLimits('FREE').manualScans, getPlanLimits('PRO').manualScans, getPlanLimits('AGENCY').manualScans,
  ]);
  for (const n of sayilar) {
    assert.ok(gecerli.has(n), `kota cümlesinde katalogda karşılığı olmayan sayı: ${n} (geçerli: ${[...gecerli].join(', ')})`);
  }
});

test('⚠️ "2 dakikada ilk skor" iddiası TEK YERDE tanımlı değil ama TUTARLI', () => {
  /* Bu bir SÜRE tahmini, katalog değeri değil; kaynağa bağlanamaz. Tutarlılık
     yine de şart: iki ekran farklı süre söylerse biri yanlış olur. */
  const sureler = [...KOD.matchAll(/(\d+)\s*(?:dakika|dk)\s*(?:içinde|sonra|da|de)?[^.<]{0,40}(?:skor|tarama|hazır)/gi)]
    .map((m) => m[1]);
  assert.ok(new Set(sureler).size <= 1,
    `panel ilk skor için birden fazla süre söylüyor: ${[...new Set(sureler)].join(', ')}`);
});
