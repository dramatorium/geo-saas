/**
 * SİTE SLOTU (ONBOARDING kotası) GERİ DÖNÜŞTÜRÜLEBİLİYOR MU.
 *
 * ⚠️⚠️ ÖLÇÜLEN KAÇAK (08-28). `usageCount` ONBOARDING dalı yalnız CANLI tenant +
 *    RESERVED rezervasyon sayıyordu; site silme ise SERT silme (`deleteTenant`).
 *    FREE hesap "site ekle -> sil -> tekrar ekle" döngüsüyle kurulum slotunu
 *    sınırsız kez açabiliyordu ve her tur gerçek para yakıyor:
 *      · rakip başına baseline atıf taraması (~40 sağlayıcı çağrısı) ve o tarama
 *        HİÇBİR rezervasyon taşımıyor, yani ölçüm kovasıyla frenlenmiyor;
 *      · yorum + sameAs + SSS için birkaç LLM çağrısı.
 *    `config/plans.js` FREE'yi "ömür boyu bir kez" diye satıyordu, kod tutmuyordu.
 *
 * ⚠️⚠️ İKİNCİ İDDİA EN AZ BİRİNCİSİ KADAR ÖNEMLİ: ÖMÜR BOYU SAYAÇ ÜCRETLİ
 *    PAKETLERİ KİLİTLEMİYOR. AGENCY 25 site satıyor; bir ajans yıl içinde 25'ten
 *    fazla kurulum yapar (müşteri girer çıkar) ve sayaç orada da işleseydi kapı
 *    ödenmiş bir hakkı kapatırdı. Aşağıdaki "ücretli" testleri o aşırı düzeltmeyi
 *    kolluyor.
 */

import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import prisma from '../services/db/prisma.js';
import {
  USAGE_OPERATIONS,
  consumeUsageReservation,
  getWorkspaceUsage,
  releaseUsageReservation,
  reserveUsage,
} from '../services/billing/usageService.js';

const WS = 'ws-slot';

beforeEach(() => {
  prisma.__reset();
  prisma.__seed('workspace', [{ id: WS, name: 'Slot W', plan: 'FREE' }]);
});

/** Bir kurulumu baştan sona koşturur: hak ayır -> tüket -> tenant yarat. */
async function kurulumTamamla(tenantId) {
  const rez = await reserveUsage({
    workspaceId: WS, operation: USAGE_OPERATIONS.ONBOARDING, reason: 'kurulum',
  });
  assert.ok(rez, `kurulum slotu ayrilamadi (${tenantId})`);
  await consumeUsageReservation(rez.id, { tenantId });
  prisma.__seed('tenant', [{
    id: tenantId, name: tenantId, url: `https://${tenantId}.test`, workspaceId: WS, isActive: true,
  }]);
  return rez;
}

const siteSlotuAyir = () => reserveUsage({
  workspaceId: WS, operation: USAGE_OPERATIONS.ONBOARDING, reason: 'yeni kurulum',
});

/* ═══════════ FREE: ÖMÜR BOYU ═══════════ */

test('ON KOSUL: FREE ilk kurulumu yapabiliyor', async () => {
  const rez = await siteSlotuAyir();
  assert.ok(rez, 'ilk kurulum kapandi: asiri duzeltme');
  assert.equal(rez.periodKey, 'sites');
});

test('⚠️⚠️ FREE: SIL + YENIDEN EKLE ikinci kurulumu ACMIYOR', async () => {
  await kurulumTamamla('tnt-1');
  await prisma.tenant.delete({ where: { id: 'tnt-1' } });

  assert.equal(await prisma.tenant.count({ where: { workspaceId: WS } }), 0, 'on kosul: canli site kalmadi');
  assert.equal(
    await siteSlotuAyir(), null,
    'ESKI KODDA HER TURDA ~40 SAGLAYICI CAGRISI + LLM parasi yaniyordu',
  );
});

test('⚠️ FREE: canli site DURURKEN de ikinci kurulum yok (mevcut davranis korunuyor)', async () => {
  await kurulumTamamla('tnt-1');
  assert.equal(await siteSlotuAyir(), null);
});

test('⚠️⚠️ YARIDA KALAN KURULUM SLOTU YAKMIYOR (rezervasyon birakildi)', async () => {
  /* Kurulum işi patlarsa rezervasyon RELEASED oluyor ve `UsageEvent` HİÇ
     yazılmıyor. Ömür boyu sayaç olayları saydığı için müşteri "sitem eklenmedi
     ama hakkım gitti" durumuna düşmemeli. */
  const rez = await reserveUsage({
    workspaceId: WS, operation: USAGE_OPERATIONS.ONBOARDING, reason: 'patlayan kurulum',
  });
  await releaseUsageReservation(rez.id, 'job-failed');

  assert.ok(await siteSlotuAyir(), 'basarisiz kurulum omur boyu hakki yakti');
});

test('⚠️ BEKLEYEN REZERVASYON ESZAMANLI IKINCI KURULUMU ENGELLIYOR', async () => {
  await reserveUsage({ workspaceId: WS, operation: USAGE_OPERATIONS.ONBOARDING, reason: 'ilk' });
  assert.equal(await siteSlotuAyir(), null, 'iki eszamanli kurulum birden gecti');
});

/* ═══════════ ÜCRETLİ: ÖMÜR BOYU SAYAÇ ÇALIŞMIYOR ═══════════ */

test('⚠️⚠️ UCRETLI PAKET KILITLENMIYOR: silinen site slotu GERI GELIYOR', async () => {
  await prisma.workspace.update({ where: { id: WS }, data: { plan: 'PRO' } });
  await kurulumTamamla('tnt-p1');
  await kurulumTamamla('tnt-p2');
  await kurulumTamamla('tnt-p3');
  await prisma.tenant.delete({ where: { id: 'tnt-p2' } });

  assert.ok(
    await siteSlotuAyir(),
    'omur boyu sayac ucretli pakette de isliyor: odenmis site hakki kapandi',
  );
});

test('⚠️ UCRETLI: canli site TAVANI yine tutuyor (asiri gevseme yok)', async () => {
  await prisma.workspace.update({ where: { id: WS }, data: { plan: 'PRO' } });
  await kurulumTamamla('tnt-p1');
  await kurulumTamamla('tnt-p2');
  await kurulumTamamla('tnt-p3');
  assert.equal(await siteSlotuAyir(), null, 'PRO 3 site satiyor, 4. site acildi');
});

test('⚠️ KADEME YUKSELINCE FREE\'de biriken sayac KILIT ACIYOR', async () => {
  /* "Önce dene, sonra al" yolu kapanmamalı: FREE'de hakkını bitirmiş kullanıcı
     ödeme yapınca site ekleyebilmeli. */
  await kurulumTamamla('tnt-1');
  await prisma.tenant.delete({ where: { id: 'tnt-1' } });
  assert.equal(await siteSlotuAyir(), null, 'on kosul: FREE kapali');

  await prisma.workspace.update({ where: { id: WS }, data: { plan: 'PRO' } });
  assert.ok(await siteSlotuAyir(), 'odeme yapan musteriye site ekleme acilmadi');
});

/* ═══════════ PANEL KAPIYLA AYNI SAYIYI GÖRÜYOR ═══════════ */

test('⚠️⚠️ PANEL: silinmis kurulum sonrasi "kalan hak" 0 gosteriyor', async () => {
  /* Panel yalnız canlı tenant sayıyor olsaydı müşteri "0/1 kullandım, 1 hakkım
     var" görüp 402 yiyecekti; iki sayaç = panelin yalan söylediği bir hâl. */
  await kurulumTamamla('tnt-1');
  await prisma.tenant.delete({ where: { id: 'tnt-1' } });

  const kullanim = await getWorkspaceUsage(WS);
  assert.equal(kullanim.sites.used, 1, 'panel silinmis kurulumu saymiyor');
  assert.equal(kullanim.sites.remaining, 0, 'panel kapiyla celisiyor');
  assert.equal(kullanim.sites.canliSite, 0, 'canli site sayisi ayrica yazilmali (destek teshisi)');
  assert.equal(kullanim.sites.period, 'LIFETIME', 'FREE donemi omur boyu, aylik degil');
});

test('UCRETLI PANEL: sayi canli siteden geliyor, donem omur boyu DEGIL', async () => {
  await prisma.workspace.update({ where: { id: WS }, data: { plan: 'PRO' } });
  await kurulumTamamla('tnt-p1');
  await prisma.tenant.delete({ where: { id: 'tnt-p1' } });

  const kullanim = await getWorkspaceUsage(WS);
  assert.equal(kullanim.sites.used, 0, 'ucretli pakette silinen site kullanimda gorunuyor');
  assert.equal(kullanim.sites.remaining, 3);
  assert.equal(kullanim.sites.period, null);
});
