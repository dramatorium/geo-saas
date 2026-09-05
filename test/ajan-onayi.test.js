/**
 * AJAN ONAYI nöbetçileri.
 *
 * ⚠️⚠️ SINANAN DEĞİŞMEZ: "Gerçek yayın, sosyal gönderi, PR açma, ödeme, veri
 *    silme ve deploy açık insan yetkisi gerektirir." Bu maddeyi bir NİYET
 *    olmaktan çıkarıp KAPI yapan şey aşağıdaki testler; kapı koşumun içinde ve
 *    atlanamıyor.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  ONAY, RET_SEBEPLERI, onayTalebiAc, onayla, reddet, onayiTuket,
  planlananAnGeldi, suresiDolanlariKapat,
} from '../services/agents/onay.js';
import { ajaniKosur, DURUMLAR } from '../services/agents/kosum.js';
import { AJANLAR } from '../services/agents/manifest.js';
import prisma from '../services/db/prisma.js';

const KOK = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const oku = (p) => readFileSync(path.join(KOK, p), 'utf8');

async function talep(ek = {}) {
  return onayTalebiAc({
    ajanAdi: 'icerik-yayini',
    ajanSurumu: 1,
    tenantId: 't1',
    ozet: 'Taslak "GEO nedir" sayfası yayınlanacak.',
    ...ek,
  });
}

/* ───────────────── talep ───────────────── */

test('⚠️ ÖZETSİZ onay talebi açılamıyor (bilgilendirilmiş karar olsun)', async () => {
  prisma.__reset();
  await assert.rejects(() => talep({ ozet: '   ' }), /özetsiz açılamaz/);
});

test('talep BEKLIYOR durumunda ve son kullanma tarihiyle açılıyor', async () => {
  prisma.__reset();
  const o = await talep();
  assert.equal(o.durum, ONAY.BEKLIYOR);
  assert.ok(o.sonKullanma, 'süresiz onay ayakta duran bir izindir');
  assert.equal(o.kullanildiAn, null);
});

/* ───────────────── karar ───────────────── */

test('onayla / reddet yalnız BEKLIYOR durumunda çalışıyor', async () => {
  prisma.__reset();
  const o = await talep();
  const onayli = await onayla(o.id, { karariVerenId: 'u1', tenantId: 't1' });
  assert.equal(onayli.durum, ONAY.ONAYLANDI);
  assert.equal(onayli.karariVerenId, 'u1');
  assert.ok(onayli.kararAni);
  // İkinci karar geçmemeli (karar verilmiş bir talep yeniden kararlaştırılamaz).
  await assert.rejects(() => onayla(o.id, { karariVerenId: 'u2', tenantId: 't1' }), /karar bekleyen durumda değil/);
  await assert.rejects(() => reddet(o.id, { karariVerenId: 'u2', tenantId: 't1' }), /karar bekleyen durumda değil/);
});

test('ret gerekçesi kaydediliyor', async () => {
  prisma.__reset();
  const o = await talep();
  const r = await reddet(o.id, { karariVerenId: 'u1', tenantId: 't1', gerekce: 'metin marka sesine uymuyor' });
  assert.equal(r.durum, ONAY.REDDEDILDI);
  assert.match(r.redGerekcesi, /marka sesine/);
});

/* ───────────────── tüketim ───────────────── */

test('onaylı talep bir kez tüketiliyor', async () => {
  prisma.__reset();
  const o = await talep();
  await onayla(o.id, { karariVerenId: 'u1', tenantId: 't1' });
  const bir = await onayiTuket({ onayId: o.id, ajanAdi: 'icerik-yayini', tenantId: 't1' });
  assert.equal(bir.tamam, true);
});

test('⚠️⚠️ TEK KULLANIMLIK: ikinci tüketim reddediliyor', async () => {
  prisma.__reset();
  const o = await talep();
  await onayla(o.id, { karariVerenId: 'u1', tenantId: 't1' });
  await onayiTuket({ onayId: o.id, ajanAdi: 'icerik-yayini', tenantId: 't1' });
  const iki = await onayiTuket({ onayId: o.id, ajanAdi: 'icerik-yayini', tenantId: 't1' });
  assert.equal(iki.tamam, false);
  assert.equal(iki.sebep, RET_SEBEPLERI.KULLANILMIS,
    'tek kullanımlık olmasaydı bir onay sınırsız koşum yetkilendirirdi');
});

test('⚠️⚠️ EŞZAMANLI iki tüketimden yalnız BİRİ geçiyor (yarış kapalı)', async () => {
  prisma.__reset();
  const o = await talep();
  await onayla(o.id, { karariVerenId: 'u1', tenantId: 't1' });
  const sonuclar = await Promise.all([
    onayiTuket({ onayId: o.id, ajanAdi: 'icerik-yayini', tenantId: 't1' }),
    onayiTuket({ onayId: o.id, ajanAdi: 'icerik-yayini', tenantId: 't1' }),
    onayiTuket({ onayId: o.id, ajanAdi: 'icerik-yayini', tenantId: 't1' }),
  ]);
  const gecen = sonuclar.filter((s) => s.tamam).length;
  assert.equal(gecen, 1, 'findFirst+update deseni bu yarışı açardı; koşullu updateMany şart');
});

test('karar bekleyen onay tüketilemiyor', async () => {
  prisma.__reset();
  const o = await talep();
  const r = await onayiTuket({ onayId: o.id, ajanAdi: 'icerik-yayini', tenantId: 't1' });
  assert.equal(r.tamam, false);
  assert.equal(r.sebep, RET_SEBEPLERI.KARAR_BEKLIYOR);
});

test('reddedilen onay tüketilemiyor', async () => {
  prisma.__reset();
  const o = await talep();
  await reddet(o.id, { karariVerenId: 'u1', tenantId: 't1' });
  const r = await onayiTuket({ onayId: o.id, ajanAdi: 'icerik-yayini', tenantId: 't1' });
  assert.equal(r.sebep, RET_SEBEPLERI.REDDEDILDI);
});

test('⚠️ SÜRESİ DOLMUŞ onay tüketilemiyor', async () => {
  prisma.__reset();
  const o = await talep({ gecerlilikMs: 1000 });
  await onayla(o.id, { karariVerenId: 'u1', tenantId: 't1' });
  const r = await onayiTuket({
    onayId: o.id, ajanAdi: 'icerik-yayini', tenantId: 't1',
    simdi: Date.now() + 5000,
  });
  assert.equal(r.tamam, false);
  assert.equal(r.sebep, RET_SEBEPLERI.SURESI_DOLDU);
});

test('⚠️⚠️ BAŞKA AJANIN ya da BAŞKA KİRACININ onayı kullanılamıyor', async () => {
  prisma.__reset();
  const o = await talep();
  await onayla(o.id, { karariVerenId: 'u1', tenantId: 't1' });

  const baskaAjan = await onayiTuket({ onayId: o.id, ajanAdi: 'sss-tazeleme', tenantId: 't1' });
  assert.equal(baskaAjan.tamam, false);
  assert.equal(baskaAjan.sebep, RET_SEBEPLERI.ESLESMIYOR);

  const baskaKiraci = await onayiTuket({ onayId: o.id, ajanAdi: 'icerik-yayini', tenantId: 't2' });
  assert.equal(baskaKiraci.tamam, false);
  assert.equal(baskaKiraci.sebep, RET_SEBEPLERI.ESLESMIYOR);
});

test('olmayan onay kimliği reddediliyor', async () => {
  prisma.__reset();
  const r = await onayiTuket({ onayId: 'yok', ajanAdi: 'icerik-yayini', tenantId: 't1' });
  assert.equal(r.sebep, RET_SEBEPLERI.YOK);
});

/* ───────────────── zamanlama (SCHEDULED) ───────────────── */

test('planlanan an gelmemişse koşum reddediliyor AMA onay YANMIYOR', async () => {
  prisma.__reset();
  const gelecek = new Date(Date.now() + 3_600_000);
  const o = await talep({ planlananAn: gelecek });
  await onayla(o.id, { karariVerenId: 'u1', tenantId: 't1' });

  const r = await ajaniKosur('icerik-yayini', {
    tenantId: 't1', girdi: { revisionId: 'r1' }, onayId: o.id,
    calistir: () => ({ deploymentId: 'd1', durum: 'DELIVERED' }),
  });
  assert.equal(r.durum, DURUMLAR.FAILED);
  assert.equal(r.onaySebebi, RET_SEBEPLERI.ERKEN);

  /* ⚠️⚠️ ASIL İDDİA BU: onay TÜKETİLMEDİ. Tüketilseydi tek kullanımlık olduğu
     için zamanlanmış iş bir daha HİÇ koşamazdı. */
  const kayit = await prisma.ajanOnayi.findUnique({ where: { id: o.id } });
  assert.equal(kayit.kullanildiAn, null, 'zamanı gelmemiş onay yakıldı');
  assert.equal(kayit.durum, ONAY.ONAYLANDI);
});

test('planlananAnGeldi: boşsa hemen, gelecekse hayır', () => {
  assert.equal(planlananAnGeldi({ planlananAn: null }), true);
  assert.equal(planlananAnGeldi({ planlananAn: new Date(Date.now() + 10_000) }), false);
  assert.equal(planlananAnGeldi({ planlananAn: new Date(Date.now() - 10_000) }), true);
});

test('süresi dolan bekleyen talepler kapatılıyor', async () => {
  prisma.__reset();
  await talep({ gecerlilikMs: 1000 });
  await talep({ gecerlilikMs: 10 * 60 * 1000 });
  const kapanan = await suresiDolanlariKapat({ simdi: Date.now() + 5000 });
  assert.equal(kapanan, 1);
});

/* ───────────────── kapı: koşumun içinde ───────────────── */

test('⚠️⚠️ ONAY GEREKTİREN AJAN ONAYSIZ KOŞMUYOR', async () => {
  prisma.__reset();
  let calisti = false;
  const r = await ajaniKosur('icerik-yayini', {
    tenantId: 't1',
    girdi: { revisionId: 'r1' },
    calistir: () => { calisti = true; return { durum: 'DELIVERED' }; },
  });
  assert.equal(calisti, false, 'iş onaysız çalıştı: değişmez ihlal edildi');
  assert.equal(r.durum, DURUMLAR.FAILED);
  assert.equal(r.onaySebebi, RET_SEBEPLERI.YOK);
});

test('⚠️ ENGELLENEN DENEME KAYDEDİLİYOR (denetim izi sessiz kalmasın)', async () => {
  prisma.__reset();
  await ajaniKosur('icerik-yayini', { tenantId: 't1', girdi: { revisionId: 'r1' }, calistir: () => ({ durum: 'DELIVERED' }) });
  const [k] = await prisma.agentRun.findMany({});
  assert.equal(k.durum, 'FAILED');
  assert.equal(k.hataKodu, 'AGENT_APPROVAL_REQUIRED');
  assert.match(k.hataMesaji, /onay_yok/);
});

test('geçerli onayla koşum çalışıyor ve onayı tüketiyor', async () => {
  prisma.__reset();
  const o = await talep();
  await onayla(o.id, { karariVerenId: 'u1', tenantId: 't1' });

  let calisti = false;
  const r = await ajaniKosur('icerik-yayini', {
    tenantId: 't1', onayId: o.id,
    girdi: { revisionId: 'r1' },
    calistir: () => { calisti = true; return { durum: 'DELIVERED' }; },
  });
  assert.equal(calisti, true);
  assert.equal(r.durum, DURUMLAR.COMPLETED);

  const kayit = await prisma.ajanOnayi.findUnique({ where: { id: o.id } });
  assert.ok(kayit.kullanildiAn, 'onay tüketilmedi, ikinci kez kullanılabilir kalır');
  assert.equal(kayit.kosumId, r.kosumId, 'onay hangi koşumu yetkilendirdiği kayıtlı değil');
});

test('⚠️ aynı onayla İKİNCİ koşum çalışmıyor', async () => {
  prisma.__reset();
  const o = await talep();
  await onayla(o.id, { karariVerenId: 'u1', tenantId: 't1' });
  await ajaniKosur('icerik-yayini', { tenantId: 't1', girdi: { revisionId: 'r1' }, onayId: o.id, calistir: () => ({ durum: 'DELIVERED' }) });

  let ikinciCalisti = false;
  const r2 = await ajaniKosur('icerik-yayini', {
    tenantId: 't1', onayId: o.id,
    girdi: { revisionId: 'r1' },
    calistir: () => { ikinciCalisti = true; return { durum: 'DELIVERED' }; },
  });
  assert.equal(ikinciCalisti, false, '"bir kez yayınla" dedin, ajan her hafta yayınlardı');
  assert.equal(r2.onaySebebi, RET_SEBEPLERI.KULLANILMIS);
});

test('onay gerektirmeyen ajan onaysız çalışmaya devam ediyor (aşırı düzeltme yok)', async () => {
  prisma.__reset();
  const r = await ajaniKosur('sss-tazeleme', { tenantId: 't1', calistir: () => ({ sssSayisi: 1 }) });
  assert.equal(r.durum, DURUMLAR.COMPLETED);
});

/* ───────────────── yapısal ───────────────── */

test('⚠️⚠️ KAPI KOŞUMUN İÇİNDE, çağırana bırakılmamış', () => {
  const src = oku('services/agents/kosum.js');
  assert.ok(src.includes('manifest.onayGerekir'), 'koşum onayı kendi sormuyor');
  assert.ok(src.includes('onayKapisi('), 'onay kapısı koşumda değil');
});

test('⚠️ dış işlem yapan her manifest onay gerektiriyor', () => {
  for (const m of Object.values(AJANLAR)) {
    if (m.disIslem) assert.equal(m.onayGerekir, true, `${m.ad}: dış işlem onaysız`);
  }
});

test('⚠️ tüketim TEK ADIMLI koşullu yazım (findFirst+update yarışı yok)', () => {
  const src = oku('services/agents/onay.js');
  /* ⚠️ GÖVDE SINIRI "SONRAKİ export"A KADAR. İlk yazımda sınır `\n}` idi ve
     YANLIŞ yeri buluyordu: fonksiyonun yıkılmış parametre bloğu da
     `\n} = {}) {` ile bitiyor, yani dilim 129 karakterde kesiliyor ve gövdeyi
     hiç görmüyordu. Test kırmızı verdi ve haklıydı: kendi kapsamı boştu. */
  const bas = src.indexOf('export async function onayiTuket');
  const sonrakiExport = src.indexOf('\nexport ', bas + 10);
  const govde = src.slice(bas, sonrakiExport > 0 ? sonrakiExport : undefined);
  assert.ok(govde.length > 500, 'gövde dilimi beklenenden kısa, sınır deseni eskimiş');
  assert.ok(govde.includes('updateMany'), 'tüketim koşullu updateMany değil');
  assert.ok(govde.includes('kullanildiAn: null'), 'tek kullanımlık şartı where\'de değil');
  assert.ok(govde.includes('sonKullanma:'), 'süre şartı where\'de değil');
});

/* ───────────────── IDOR (izolasyon nöbetçisinin bulgusu) ───────────────── */

test('⚠️⚠️ BAŞKA KİRACININ onayı ONAYLANAMIYOR (IDOR)', async () => {
  /* ⚠️ BU BİR GERİLEME TESTİ. İlk yazımda `onayla` YALNIZ `id` ile yazıyordu ve
     `onayId` çağırandan geliyor; A kiracısının kullanıcısı B kiracısının
     onayını onaylayabilirdi. Kiracı izolasyon nöbetçisi bunu daha commit
     edilmeden yakaladı. */
  prisma.__reset();
  const o = await talep(); // tenantId: 't1'
  await assert.rejects(
    () => onayla(o.id, { karariVerenId: 'saldirgan', tenantId: 't2' }),
    /karar bekleyen durumda değil/
  );
  const kayit = await prisma.ajanOnayi.findUnique({ where: { id: o.id } });
  assert.equal(kayit.durum, ONAY.BEKLIYOR, 'başka kiracı onayı değiştirdi');
});

test('⚠️⚠️ BAŞKA KİRACININ onayı REDDEDİLEMİYOR (IDOR)', async () => {
  prisma.__reset();
  const o = await talep();
  await assert.rejects(
    () => reddet(o.id, { karariVerenId: 'saldirgan', tenantId: 't2' }),
    /karar bekleyen durumda değil/
  );
  const kayit = await prisma.ajanOnayi.findUnique({ where: { id: o.id } });
  assert.equal(kayit.durum, ONAY.BEKLIYOR);
});

test('⚠️⚠️ KAPSAMSIZ karar yazımı FIRLATIYOR (sessizce global yazmıyor)', async () => {
  prisma.__reset();
  const o = await talep();
  await assert.rejects(() => onayla(o.id, { karariVerenId: 'u1' }), /kapsamsız yazılamaz/);
  await assert.rejects(() => reddet(o.id, { karariVerenId: 'u1' }), /kapsamsız yazılamaz/);
  const kayit = await prisma.ajanOnayi.findUnique({ where: { id: o.id } });
  assert.equal(kayit.durum, ONAY.BEKLIYOR, 'kapsamsız çağrı yine de yazdı');
});
