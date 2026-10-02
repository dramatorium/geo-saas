/**
 * KURULUMDA UYGULANAN RAKİP TAVANI.
 *
 * ⚠️⚠️ ÖLÇÜLEN KUSUR (08-28). İşlemci tavanı `getPlanLimits(workspace?.plan
 *    || 'FREE')` ile çözüyordu. Workspace'siz tenant (ADMIN/pilot) FREE'ye
 *    düşüyor ve tavan 1 oluyordu; oysa AYNI istekte `createTenant` ADMIN için
 *    AGENCY tavanını uygulayıp 3 rakibi KABUL etmişti. Yani operatör 3 rakip
 *    giriyor, uç 3'ünü de alıyor, worker 2'sini SESSİZCE düşürüyordu: ne yanıt
 *    ne log ne panel bunu söylüyordu.
 *
 * ⚠️ Depo genelinde workspace'siz tenant = ADMIN/pilot = AGENCY tavanı
 *    (`planLimits.getTenantPlanAccess`, `planAccess.assertTenantInjectorAccess`).
 *    Bu işlemci o kuralın dışında kalmış tek yerdi.
 *
 * ⚠️ Kesme artık SESSİZ DEĞİL: `logger.warn` kaç rakibin düştüğünü yazıyor.
 *    Rakip başına bir baseline atıf taraması kuyruğa girdiği için sayı doğrudan
 *    sağlayıcı faturası demek (rakip başına ~40 çağrı).
 *
 * ⚠️ `processOnboarding` bütün olarak hermetik koşulamıyor (ilk satırda
 *    `onboardFromUrl` ile AĞA çıkıyor, test takımı ağsız). Karar mantığı bu
 *    yüzden saf/enjekte edilebilir işlevlere ayrıldı; kablonun takılı olduğu ise
 *    kaynak üzerinden doğrulanıyor (aynı gerekçe `kuyruk-kota-kacaklari`de de var).
 */

import { after, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import prisma from '../services/db/prisma.js';
import {
  rakipTavaniniCoz,
  rakipleriTavanaKis,
} from '../services/queue/processors/onboardingProcessor.js';
import { RAKIP_HEPSI, getPlanLimits } from '../config/plans.js';
/* `services/queue/index.js` import zinciriyle BullMQ Redis bağlantısı açılıyor;
   kapatılmazsa alt-süreç asılı kalır. */
import { cacheConnection, connection } from '../services/queue/connection.js';

const ROOT = path.dirname(fileURLToPath(new URL('../package.json', import.meta.url)));
const WS = 'ws-rakip-tavan';

after(() => {
  connection.disconnect();
  cacheConnection.disconnect();
});

beforeEach(() => {
  prisma.__reset();
  prisma.__seed('workspace', [{ id: WS, name: 'W', plan: 'FREE' }]);
});

const RAKIPLER = (n) => Array.from({ length: n }, (_, i) => ({
  name: `Rakip ${i + 1}`, url: `https://r${i + 1}.example`,
}));

/* ═══════════ TAVAN ÇÖZÜMÜ ═══════════ */

test('⚠️⚠️ WORKSPACE\'SIZ TENANT (ADMIN/pilot) AGENCY tavanini aliyor', async () => {
  /* ESKİ KODDA 1'Dİ: operatörün girdiği 3 rakibin 2'si sessizce düşüyordu. */
  const tavan = await rakipTavaniniCoz(null);
  assert.equal(tavan.limit, getPlanLimits('AGENCY').competitorsPerSite);
  assert.equal(tavan.limit, RAKIP_HEPSI, 'AGENCY tavani degismis; kaynak tek yerde kalmali');
  assert.equal(tavan.kaynak, 'ADMIN');
});

test('FREE workspace 1 rakip aliyor (urun karari korunuyor)', async () => {
  const tavan = await rakipTavaniniCoz(WS);
  assert.equal(tavan.limit, 1);
  assert.equal(tavan.kaynak, 'FREE');
});

test('PRO workspace kademe tavanini aliyor', async () => {
  await prisma.workspace.update({ where: { id: WS }, data: { plan: 'PRO' } });
  const tavan = await rakipTavaniniCoz(WS);
  assert.equal(tavan.limit, RAKIP_HEPSI);
});

test('⚠️ ETKIN LIMIT: paketin daralttigi tavan uygulaniyor (kademe DEGIL)', async () => {
  /* ⚠️⚠️ ÖRNEK DEĞİŞTİ, KURAL DEĞİL (2026-09-07). Bu test rakip tavanının
     PAKETTEN okunduğunu ölçüyordu ve örneği `seo-danismanlik`in rakip
     kısıtıydı (25 -> 1); o paket kaldırıldı ve kalan paketler rakip sayısını
     kısmıyor. Ölçülen şey aynı: tavan KADEMEDEN değil ETKİN limitten geliyor.
     Bugün kısılan alan KREDİ (2026-10-02; ondan önce motor tavanıydı); rakip
     tarafında beklenen değer artık kademenin kendisi ve iddia onu kilitliyor. */
  await prisma.workspace.update({ where: { id: WS }, data: { plan: 'PRO' } });
  prisma.__seed('billingSubscription', [{
    id: 'sub-1', workspaceId: WS, provider: 'iyzico', packageId: 'yapay-zeka-danismanlik',
    plan: 'PRO', status: 'ACTIVE', subscriptionReferenceCode: 'r-1',
  }]);
  const { getPaketLimitleri } = await import('../config/plans.js');
  const etkin = getPaketLimitleri('PRO', 'yapay-zeka-danismanlik');
  const tavan = await rakipTavaniniCoz(WS);
  assert.equal(tavan.limit, etkin.competitorsPerSite,
    'tavan etkin limitten okunmuyor: kademeye bakan bir tavan paketin satmadığı rakibi kabul eder');
  /* ÖN KOŞUL: paket gerçekten bir şeyi kısıyor olmalı, yoksa bu test
     "daraltma uygulanıyor mu" sorusunu hiç sormamış olur. */
  /* ⚠️ ÖN KOŞUL ALANI 2026-10-02'DE DEĞİŞTİ: `motorTavani` kısıtı kalktı
     ("tüm paketlerde 8 motor olsun"), paketin kademeden ayrıştığı alan artık
     KREDİ. Ön koşulun kendisi aynı: paket gerçekten bir şeyi kısmıyorsa bu
     test "daraltma uygulanıyor mu" sorusunu hiç sormamış olur. */
  assert.ok(etkin.aylikKredi < (await import('../config/plans.js')).getPlanLimits('PRO').aylikKredi,
    'paket kademeden hiç ayrışmıyor: testin ön koşulu kalmamış');
  assert.match(tavan.kaynak, /yapay-zeka-danismanlik/);
});

test('WORKSPACE KAYDI YOKSA en kisitli kademe (fail-closed)', async () => {
  const tavan = await rakipTavaniniCoz('ws-silinmis');
  assert.equal(tavan.limit, getPlanLimits('FREE').competitorsPerSite);
});

/* ═══════════ KESME + DÜŞENLERİN SAYIMI ═══════════ */

test('⚠️⚠️ KESME SAYILIYOR: dusen rakip sayisi doniyor', async () => {
  const sonuc = rakipleriTavanaKis(RAKIPLER(3), 1);
  assert.equal(sonuc.rakipler.length, 1);
  assert.equal(sonuc.dusen, 2, 'ESKI KODDA BU BILGI HIC YOKTU (sadece slice)');
  assert.equal(sonuc.rakipler[0].url, 'https://r1.example');
});

test('tavan yetiyorsa hicbir sey dusmuyor', () => {
  const sonuc = rakipleriTavanaKis(RAKIPLER(2), RAKIP_HEPSI);
  assert.equal(sonuc.rakipler.length, 2);
  assert.equal(sonuc.dusen, 0);
});

test('⚠️ GECERSIZ TAVAN LISTEYI ACMIYOR (fail-closed)', () => {
  /* `slice(0, undefined)` listenin TAMAMINI geçiriyordu; bozuk bir limit
     tablosunda bu, sınırsız rakip demek. */
  for (const bozuk of [undefined, null, NaN, -3, 'hepsi']) {
    assert.equal(rakipleriTavanaKis(RAKIPLER(4), bozuk).rakipler.length, 0, `tavan ${String(bozuk)} listeyi acti`);
  }
  assert.deepEqual(rakipleriTavanaKis(null, 3).rakipler, []);
});

/* ═══════════ KABLO: İŞLEMCİ BU KARARLARI GERÇEKTEN KULLANIYOR ═══════════ */

test('⚠️ ISLEMCI tavani cozucuden aliyor ve dusenleri LOGLUYOR', () => {
  const kaynak = fs.readFileSync(
    path.join(ROOT, 'services/queue/processors/onboardingProcessor.js'), 'utf8',
  ).replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

  const bas = kaynak.indexOf('const tavan = await rakipTavaniniCoz(');
  assert.ok(bas > 0, 'islemci tavani cozucuden almiyor (yeniden adlandirildiysa bu testi guncelle)');
  const blok = kaynak.slice(bas, bas + 1200);
  assert.match(blok, /rakipleriTavanaKis\(adaylar, tavan\.limit\)/, 'kesme ortak islevden gecmiyor');
  assert.match(blok, /dusen > 0/, 'dusen rakip sayisi kontrol edilmiyor');
  assert.match(blok, /logger\.warn\(/, 'kesme yine SESSIZ: hicbir yuzeyde sebep yok');
  assert.doesNotMatch(
    kaynak, /getPlanLimits\(workspace\?\.plan \|\| 'FREE'\)/,
    'eski FREE varsayilani geri gelmis: workspace\'siz tenant 1 rakibe dusuyor',
  );
});
