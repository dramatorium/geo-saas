/**
 * ÖZ-ONARIM nöbetçileri.
 *
 * ⚠️⚠️ ASIL İDDİA, SINIRIN KENDİSİ: "self-healing" burada tekrar eden bir arıza
 *    örüntüsünü tanıyıp GÜVENLİ, İÇ, GERİ ALINABİLİR bir düğmeyi çevirmeyi
 *    ÖNERMEK demek. Kodu değiştirmek, PR açmak, dağıtım yapmak DEĞİL.
 *    Hiçbir çare kendiliğinden uygulanmıyor; hepsi mevcut onay kuyruğuna gidiyor.
 *
 * ⚠️⚠️ "BULGU YOK" ≠ "SİSTEM SAĞLIKLI". Örnek az olabilir, pencere dar olabilir.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { teshisEt, BULGULAR, CARELER, ESIKLER } from '../services/selfheal/teshis.js';
import { sinyalleriTopla, tarayipOner, PENCERE_SAAT } from '../services/selfheal/tarama.js';
import prisma from '../services/db/prisma.js';

const KOK = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const W = 'w1';

async function kur() {
  prisma.__reset();
  await prisma.workspace.create({ data: { id: W, name: 'T' } });
}

async function cagri({ saglayici = 'gemini', basarili = true, hataKodu = null, fiyatDurumu = 'HESAPLANDI', an = new Date() }) {
  return prisma.llmCall.create({
    data: { workspaceId: W, saglayici, amac: 'test', basarili, hataKodu, fiyatDurumu, createdAt: an },
  });
}

/* ───────────────── teşhis: saf ───────────────── */

test('⚠️⚠️ AZ ÖRNEKTE HÜKÜM VERİLMİYOR', () => {
  /* Üç çağrının üçü de düşmüş olabilir ve bu bir şey ifade etmez. Bulgu
     üretmemek "sorun yok" demek DEĞİL; veri yetmiyor demek. */
  const b = teshisEt({ saglayicilar: [{ saglayici: 'gemini', toplam: 3, basarisiz: 3, kodlar: { http_429: 3 } }] });
  assert.equal(b.length, 0, `az örnekte bulgu üretildi: ${JSON.stringify(b)}`);
});

test('kota tükenmesi tanınıyor ve İÇ DÜĞME çaresi öneriliyor', () => {
  const b = teshisEt({
    saglayicilar: [{ saglayici: 'openai', toplam: 20, basarisiz: 12, kodlar: { insufficient_quota: 12 } }],
  });
  const kota = b.find((x) => x.kod === BULGULAR.KOTA_BITTI);
  assert.ok(kota, 'kota bulgusu yok');
  assert.equal(kota.care, CARELER.IC_DUGME);
  assert.equal(kota.saglayici, 'openai');
});

test('⚠️⚠️ MOTOR SETİ DEĞİŞİMİ UYARISI ÇAREYE YAZILI', () => {
  /* Bir motoru kapatmak skorları önceki ölçümle kıyaslanamaz hâle getirir.
     Bu depoda "skor düştü" panikleri tam olarak buradan çıktı. */
  const b = teshisEt({ saglayicilar: [{ saglayici: 'openai', toplam: 20, basarisiz: 12, kodlar: { http_429: 12 } }] });
  assert.match(b[0].ayrinti, /kıyaslanamaz/i, 'motor seti uyarısı yok');
});

test('zaman aşımı artışı İNSAN İŞİ olarak işaretleniyor', () => {
  const b = teshisEt({
    saglayicilar: [{ saglayici: 'gemini', toplam: 20, basarisiz: 6, kodlar: { etimedout: 6 } }],
  });
  const za = b.find((x) => x.kod === BULGULAR.ZAMAN_ASIMI_ARTTI);
  assert.ok(za);
  assert.equal(za.care, CARELER.INSAN_ISI, 'zaman aşımı ayarı otomatik değiştirilebilir sayıldı');
});

test('⚠️ FİYAT TABLOSU EKSİKSE "bütçe ÖLÇÜLEMEZ" deniyor', () => {
  const b = teshisEt({ saglayicilar: [{ saglayici: 'grok', toplam: 20, basarisiz: 0, fiyatsiz: 15, kodlar: {} }] });
  const f = b.find((x) => x.kod === BULGULAR.FIYAT_TABLOSU_EKSIK);
  assert.ok(f);
  assert.match(f.ayrinti, /ÖLÇÜLEMEZ/);
  assert.equal(f.care, CARELER.INSAN_ISI);
});

test('⚠️ ARDIŞIK RET aranıyor, toplam ret değil', () => {
  const az = teshisEt({ ajanlar: [{ ajanAdi: 'sss-tazeleme', ardisikRet: ESIKLER.ajanArdisikRet - 1 }] });
  assert.equal(az.length, 0);
  const cok = teshisEt({ ajanlar: [{ ajanAdi: 'sss-tazeleme', ardisikRet: ESIKLER.ajanArdisikRet }] });
  assert.equal(cok[0].kod, BULGULAR.AJAN_TEKRAR_DUSUYOR);
  assert.match(cok[0].ayrinti, /fren/, 'durdurmanın onarım olmadığı söylenmiyor');
});

test('iç düğme çareleri listede önde', () => {
  const b = teshisEt({
    saglayicilar: [
      { saglayici: 'a', toplam: 20, basarisiz: 0, fiyatsiz: 20, kodlar: {} },
      { saglayici: 'b', toplam: 20, basarisiz: 15, kodlar: { http_429: 15 } },
    ],
  });
  assert.equal(b[0].care, CARELER.IC_DUGME, 'kullanıcının yapabileceği şey sonda');
});

/* ───────────────── sinyal toplama ───────────────── */

test('sinyaller sağlayıcı başına sayılıyor', async () => {
  await kur();
  for (let i = 0; i < 12; i += 1) await cagri({ saglayici: 'gemini', basarili: false, hataKodu: 'http_429' });
  await cagri({ saglayici: 'gemini' });
  const s = await sinyalleriTopla({ workspaceId: W });
  const g = s.saglayicilar.find((x) => x.saglayici === 'gemini');
  assert.equal(g.toplam, 13);
  assert.equal(g.basarisiz, 12);
  assert.equal(g.kodlar.http_429, 12);
});

test('⚠️⚠️ BAŞKA ÇALIŞMA ALANININ ARIZASI SAYILMIYOR', async () => {
  await kur();
  await prisma.workspace.create({ data: { id: 'w2', name: 'D' } });
  await prisma.llmCall.create({ data: { workspaceId: 'w2', saglayici: 'gemini', amac: 't', basarili: false, hataKodu: 'http_429' } });
  const s = await sinyalleriTopla({ workspaceId: W });
  assert.equal(s.saglayicilar.length, 0, 'çapraz çalışma alanı sinyali sızdı');
});

test('⚠️ pencere dışındaki çağrı sayılmıyor', async () => {
  await kur();
  const eski = new Date(Date.now() - (PENCERE_SAAT + 2) * 3600 * 1000);
  await cagri({ basarili: false, hataKodu: 'http_429', an: eski });
  const s = await sinyalleriTopla({ workspaceId: W });
  assert.equal(s.saglayicilar.length, 0);
});

test('ardışık ret sayacı ilk başarıda duruyor', async () => {
  await kur();
  const t = (dk) => new Date(Date.now() - dk * 60000);
  await prisma.agentRun.create({ data: { ajanAdi: 'a', ajanSurumu: 1, izlemId: 'i1', workspaceId: W, durum: 'FAILED', baslangic: t(1) } });
  await prisma.agentRun.create({ data: { ajanAdi: 'a', ajanSurumu: 1, izlemId: 'i2', workspaceId: W, durum: 'FAILED', baslangic: t(2) } });
  await prisma.agentRun.create({ data: { ajanAdi: 'a', ajanSurumu: 1, izlemId: 'i3', workspaceId: W, durum: 'COMPLETED', baslangic: t(3) } });
  await prisma.agentRun.create({ data: { ajanAdi: 'a', ajanSurumu: 1, izlemId: 'i4', workspaceId: W, durum: 'FAILED', baslangic: t(4) } });

  const s = await sinyalleriTopla({ workspaceId: W });
  assert.equal(s.ajanlar[0].ardisikRet, 2, 'başarıdan önceki eski retler de sayıldı');
});

/* ───────────────── öneri açma ───────────────── */

test('⚠️⚠️ ÇARE UYGULANMIYOR, ONAY TALEBİ AÇILIYOR', async () => {
  await kur();
  for (let i = 0; i < 15; i += 1) await cagri({ saglayici: 'openai', basarili: false, hataKodu: 'insufficient_quota' });

  const r = await tarayipOner({ workspaceId: W });
  assert.equal(r.acilanOneri.length, 1);
  const onaylar = await prisma.ajanOnayi.findMany({ where: { workspaceId: W } });
  assert.equal(onaylar[0].durum, 'BEKLIYOR', 'öneri kendiliğinden uygulandı');
  assert.ok(onaylar[0].ozet, 'özetsiz onay açıldı (kullanıcı neyi onayladığını okuyamaz)');
  assert.equal(onaylar[0].onerilenDegisiklik.kod, BULGULAR.KOTA_BITTI);
});

test('⚠️⚠️ AYNI BULGU İÇİN İKİNCİ ÖNERİ AÇILMIYOR', async () => {
  await kur();
  for (let i = 0; i < 15; i += 1) await cagri({ saglayici: 'openai', basarili: false, hataKodu: 'insufficient_quota' });
  await tarayipOner({ workspaceId: W });
  const ikinci = await tarayipOner({ workspaceId: W });
  assert.equal(ikinci.acilanOneri.length, 0, 'kuyruk aynı arızanın kopyalarıyla doluyor');
  assert.equal((await prisma.ajanOnayi.findMany({ where: { workspaceId: W } })).length, 1);
});

test('⚠️⚠️ İNSAN İŞİ BULGU İÇİN ONAY AÇILMIYOR (uygulanamayacak onay olmaz)', async () => {
  await kur();
  for (let i = 0; i < 20; i += 1) await cagri({ saglayici: 'grok', fiyatDurumu: 'FIYAT_YOK' });
  const r = await tarayipOner({ workspaceId: W });
  assert.ok(r.bulgular.some((b) => b.kod === BULGULAR.FIYAT_TABLOSU_EKSIK), 'bulgu rapora girmedi');
  assert.equal(r.acilanOneri.length, 0, 'uygulanamayacak çare için onay istendi');
  assert.equal((await prisma.ajanOnayi.findMany({ where: { workspaceId: W } })).length, 0);
});

test('⚠️⚠️ BULGU YOKKEN "SİSTEM SAĞLIKLI" DENMİYOR', async () => {
  await kur();
  const r = await tarayipOner({ workspaceId: W });
  assert.equal(r.bulgular.length, 0);
  assert.match(r.not, /sorunsuz olduğu anlamına gelmez/);
});

/* ───────────────── sınırın kendisi ───────────────── */

test('⚠️⚠️ KOD DEĞİŞTİRME / PR AÇMA / DAĞITIM YOK ve sınır koda yazılı', () => {
  const teshis = readFileSync(path.join(KOK, 'services/selfheal/teshis.js'), 'utf8');
  assert.match(teshis, /DEMEK DEĞİL:\s*kodu kendi kendine değiştirmek, PR açmak, dağıtım yapmak/);

  for (const dosya of ['services/selfheal/teshis.js', 'services/selfheal/tarama.js']) {
    const kod = readFileSync(path.join(KOK, dosya), 'utf8')
      .replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
    for (const yasak of ['exec(', 'spawn(', 'git ', 'octokit', 'pulls.create', 'writeFile']) {
      assert.ok(!kod.includes(yasak), `${dosya}: öz-onarım dış işlem yapıyor (${yasak})`);
    }
  }
});

test('⚠️ İKİNCİ GÖZLEMLENEBİLİRLİK TABLOSU AÇILMADI', () => {
  const kod = readFileSync(path.join(KOK, 'services/selfheal/tarama.js'), 'utf8');
  assert.match(kod, /db\.llmCall\.findMany/, 'sinyaller mevcut tablodan okunmuyor');
  assert.match(kod, /db\.agentRun\.findMany/);
  const sema = readFileSync(path.join(KOK, 'prisma/schema.prisma'), 'utf8');
  for (const yasak of ['model HealthMetric', 'model SelfHealSignal', 'model OzOnarimSinyali']) {
    assert.ok(!sema.includes(yasak), `ikinci sağlık tablosu açılmış: ${yasak}`);
  }
});
