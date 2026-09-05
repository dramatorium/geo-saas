/**
 * AJAN CÜZDANI nöbetçileri.
 *
 * ⚠️⚠️ DÖRT ASIL İDDİA:
 *    1. DURDURMA ANAHTARI KOŞULSUZ. Tavan hesabına, ölçüm durumuna, manifeste
 *       bakmadan durdurur. "Şu durumda geçerli" bir istisna, anahtarı ihtiyaç
 *       anında işe yaramaz yapar.
 *    2. İKİNCİ MUHASEBE DEFTERİ YOK. Harcama `LlmCall`dan okunuyor; cüzdan
 *       yalnız POLİTİKA tutuyor. İki defter er ya da geç ayrışır.
 *    3. "TAVANI AŞMADI" İLE "TAVANI ÖLÇEMEDİK" AYRI. Fiyatı bilinmeyen çağrı
 *       varken toplam eksiktir ve bunu söylemeyen bir bütçe, olmayan bir
 *       güvence verir.
 *    4. BU BİR ÖDEME SİSTEMİ DEĞİL. Gerçek para hareketi yok; sınırlanan şey
 *       bizim sağlayıcıya ödediğimiz LLM maliyeti.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  cuzdanAyarla, cuzdanAl, butceKapisi, cuzdanOzeti, RET_SEBEPLERI, BILINMEYEN_MALIYET,
} from '../services/agents/cuzdan.js';
import prisma from '../services/db/prisma.js';

const KOK = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const W = 'w1';

async function kur() {
  prisma.__reset();
  await prisma.workspace.create({ data: { id: W, name: 'Test' } });
}

/** `LlmCall` satırı: harcamanın TEK kaynağı. */
async function cagri({ mikroUsd, an = new Date() }) {
  return prisma.llmCall.create({
    data: {
      workspaceId: W, saglayici: 'gemini', amac: 'test',
      maliyetMikroUsd: mikroUsd, fiyatDurumu: mikroUsd === null ? 'FIYAT_YOK' : 'HESAPLANDI',
      createdAt: an,
    },
  });
}

/* ───────────────── durdurma anahtarı ───────────────── */

test('⚠️⚠️ DURDURMA ANAHTARI TAVANDAN BAĞIMSIZ: harcama sıfırken bile durduruyor', async () => {
  await kur();
  await cuzdanAyarla({ workspaceId: W, durduruldu: true, durdurmaGerekcesi: 'kaçak döngü', durduranId: 'u1' });
  const kapi = await butceKapisi({ workspaceId: W });
  assert.equal(kapi.gecti, false);
  assert.equal(kapi.sebep, RET_SEBEPLERI.CUZDAN_DURDURULDU);
});

test('⚠️ durdurma kim/ne zaman/neden damgalanıyor', async () => {
  await kur();
  await cuzdanAyarla({ workspaceId: W, durduruldu: true, durdurmaGerekcesi: 'fatura şoku', durduranId: 'u1' });
  const c = await cuzdanAl(W);
  assert.equal(c.durdurmaGerekcesi, 'fatura şoku');
  assert.equal(c.durduranId, 'u1');
  assert.ok(c.durdurmaAni instanceof Date, 'durdurma anı damgalanmadı');
});

test('durdurma kaldırılınca damgalar temizleniyor', async () => {
  await kur();
  await cuzdanAyarla({ workspaceId: W, durduruldu: true, durdurmaGerekcesi: 'x', durduranId: 'u1' });
  await cuzdanAyarla({ workspaceId: W, durduruldu: false });
  const c = await cuzdanAl(W);
  assert.equal(c.durduruldu, false);
  assert.equal(c.durdurmaGerekcesi, null, 'eski gerekçe kaldı, panel yanlış gösterir');
  assert.equal(c.durdurmaAni, null);
});

test('⚠️⚠️ GENEL DURDURMA VERİTABANI OKUNMADAN ÖNCE devrede', () => {
  /* Veritabanı erişilemezken de durdurabilmek gerekiyor: env kapısı, cüzdan
     sorgusundan ÖNCE. Sıra bozulursa anahtar tam ihtiyaç anında çalışmaz. */
  const src = readFileSync(path.join(KOK, 'services/agents/cuzdan.js'), 'utf8');
  const kod = src.replace(/\/\*[\s\S]*?\*\//g, '');
  const govde = kod.slice(kod.indexOf('export async function butceKapisi'));
  const envYeri = govde.indexOf('AJANLAR_DURDURULDU');
  const dbYeri = govde.indexOf('cuzdanAl(');
  assert.ok(envYeri > -1 && dbYeri > -1, 'kapı ayrıştırılamadı');
  assert.ok(envYeri < dbYeri, 'genel durdurma, veritabanı okumasından SONRA bakılıyor');
});

/* ───────────────── tavanlar ───────────────── */

test('tavan altında kapı geçiyor, üstünde kapanıyor', async () => {
  await kur();
  await cuzdanAyarla({ workspaceId: W, gunlukTavanMikroUsd: 1000 });
  await cagri({ mikroUsd: 400 });
  assert.equal((await butceKapisi({ workspaceId: W })).gecti, true);

  await cagri({ mikroUsd: 700 });
  const kapi = await butceKapisi({ workspaceId: W });
  assert.equal(kapi.gecti, false);
  assert.equal(kapi.sebep, RET_SEBEPLERI.GUNLUK_TAVAN);
});

test('⚠️ TAVANA TAM OTURAN harcama henüz aşım değil', async () => {
  await kur();
  await cuzdanAyarla({ workspaceId: W, gunlukTavanMikroUsd: 1000 });
  await cagri({ mikroUsd: 1000 });
  assert.equal((await butceKapisi({ workspaceId: W })).gecti, true, 'tavana eşit harcama aşım sayıldı');
});

test('⚠️ TAVAN 0 ile TAVAN YOK aynı şey değil', async () => {
  await kur();
  await cuzdanAyarla({ workspaceId: W, gunlukTavanMikroUsd: 0 });
  assert.equal((await butceKapisi({ workspaceId: W })).gecti, true, 'harcamasız durumda 0 tavan kapattı');
  await cagri({ mikroUsd: 1 });
  assert.equal((await butceKapisi({ workspaceId: W })).gecti, false, 'tavan 0 iken ilk harcama geçti');

  await cuzdanAyarla({ workspaceId: W, gunlukTavanMikroUsd: null });
  assert.equal((await butceKapisi({ workspaceId: W })).gecti, true, 'tavan kaldırıldı ama kapı hâlâ kapalı');
});

test('aylık tavan günlükten bağımsız kapatabiliyor', async () => {
  await kur();
  const simdi = new Date('2026-09-15T12:00:00Z').getTime();
  await cuzdanAyarla({ workspaceId: W, aylikTavanMikroUsd: 500 });
  await cagri({ mikroUsd: 600, an: new Date('2026-09-02T10:00:00Z') });

  const kapi = await butceKapisi({ workspaceId: W, simdi });
  assert.equal(kapi.sebep, RET_SEBEPLERI.AYLIK_TAVAN);
  assert.equal(kapi.gunluk.mikroUsd, 0, 'ayın başındaki harcama bugüne sayıldı');
});

test('⚠️⚠️ BAŞKA ÇALIŞMA ALANININ HARCAMASI SAYILMIYOR', async () => {
  await kur();
  await prisma.workspace.create({ data: { id: 'w2', name: 'Diğer' } });
  await prisma.llmCall.create({
    data: { workspaceId: 'w2', saglayici: 'gemini', amac: 'test', maliyetMikroUsd: 99999, fiyatDurumu: 'HESAPLANDI' },
  });
  await cuzdanAyarla({ workspaceId: W, gunlukTavanMikroUsd: 10 });
  assert.equal((await butceKapisi({ workspaceId: W })).gecti, true, 'çapraz çalışma alanı harcaması sızdı');
});

/* ───────────────── ölçüm dürüstlüğü ───────────────── */

test('⚠️⚠️ FİYATI BİLİNMEYEN ÇAĞRI VARSA TOPLAM "KESİN" DEĞİL', async () => {
  await kur();
  await cagri({ mikroUsd: 100 });
  await cagri({ mikroUsd: null });
  const kapi = await butceKapisi({ workspaceId: W });
  assert.equal(kapi.kesin, false, 'eksik ölçüm kesin gibi raporlandı');
  assert.equal(kapi.gecti, true, 'varsayılan politika UYAR iken koşum durdu');
});

test("⚠️ 'DURDUR' politikasında ölçülemeyen maliyet koşumu kapatıyor", async () => {
  await kur();
  await cuzdanAyarla({ workspaceId: W, bilinmeyenMaliyet: BILINMEYEN_MALIYET.DURDUR });
  await cagri({ mikroUsd: null });
  const kapi = await butceKapisi({ workspaceId: W });
  assert.equal(kapi.gecti, false);
  assert.equal(kapi.sebep, RET_SEBEPLERI.OLCULEMEYEN_MALIYET);
});

test('⚠️ ÖLÇÜLEMEYEN MALİYET 0 SAYILMIYOR (toplama katılmıyor)', async () => {
  await kur();
  await cagri({ mikroUsd: null });
  const kapi = await butceKapisi({ workspaceId: W });
  assert.equal(kapi.gunluk.mikroUsd, 0);
  assert.equal(kapi.gunluk.olculemeyenCagri, 1, 'fiyatsız çağrı sayılmadı, yani görünmez oldu');
});

test('⚠️ çalışma alanı bilinmiyorsa kapı geçiyor ama KESİN DEĞİL diyor', async () => {
  await kur();
  const kapi = await butceKapisi({});
  assert.equal(kapi.gecti, true);
  assert.equal(kapi.kesin, false, 'tavansız geçiş kesinmiş gibi raporlandı');
});

/* ───────────────── özet ───────────────── */

test('özet: tavan yoksa kalan 0 DEĞİL null', async () => {
  await kur();
  await cagri({ mikroUsd: 250 });
  const ozet = await cuzdanOzeti({ workspaceId: W });
  assert.equal(ozet.gunluk.tavan, null);
  assert.equal(ozet.gunluk.kalan, null, 'tavansız cüzdanda kalan 0 gösterildi (bitmiş gibi okunur)');
  assert.equal(ozet.gunluk.harcanan, 250);
});

test('özet kalanı doğru hesaplıyor ve eksi göstermiyor', async () => {
  await kur();
  await cuzdanAyarla({ workspaceId: W, gunlukTavanMikroUsd: 100 });
  await cagri({ mikroUsd: 250 });
  const ozet = await cuzdanOzeti({ workspaceId: W });
  assert.equal(ozet.gunluk.kalan, 0);
  assert.equal(ozet.olcumKesin, true);
});

/* ───────────────── girdi doğrulama ───────────────── */

test('⚠️ negatif ve kesirli tavan reddediliyor', async () => {
  await kur();
  await assert.rejects(() => cuzdanAyarla({ workspaceId: W, gunlukTavanMikroUsd: -1 }), /tam sayı/);
  await assert.rejects(() => cuzdanAyarla({ workspaceId: W, aylikTavanMikroUsd: 0.5 }), /tam sayı/);
  await assert.rejects(() => cuzdanAyarla({ workspaceId: W, durduruldu: 'true' }), /true ya da false/);
  await assert.rejects(() => cuzdanAyarla({ workspaceId: W, bilinmeyenMaliyet: 'X' }), /UYAR/);
});

test('kapsamsız çağrı fırlatıyor', async () => {
  await assert.rejects(() => cuzdanAyarla({}), /workspaceId zorunlu/);
  await assert.rejects(() => cuzdanAl(null), /workspaceId zorunlu/);
});

/* ───────────────── sınırın kendisi ───────────────── */

test('⚠️⚠️ CÜZDAN İKİNCİ MUHASEBE DEFTERİ AÇMIYOR', () => {
  /* Harcama `LlmCall`dan okunuyor. Cüzdan tablosuna maliyet yazılsaydı aynı
     para iki yerde sayılır ve iki sayı er ya da geç ayrışırdı. */
  const src = readFileSync(path.join(KOK, 'services/agents/cuzdan.js'), 'utf8');
  const kod = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
  assert.ok(!/agentWallet\.(create|update|updateMany)[\s\S]{0,400}?(harcanan|mikroUsd:)/.test(kod),
    'cüzdana harcama yazılıyor');
  assert.match(kod, /harcamaOzeti/, 'harcama mevcut toplayıcıdan okunmuyor');

  const sema = readFileSync(path.join(KOK, 'prisma/schema.prisma'), 'utf8');
  const model = sema.slice(sema.indexOf('model AgentWallet'), sema.indexOf('model AgentWallet') + 1400);
  for (const yasak of ['harcananMikroUsd', 'bakiye', 'toplamMaliyet']) {
    assert.ok(!model.includes(yasak), `cüzdan şemasında harcama kolonu var: ${yasak}`);
  }
});

test('⚠️⚠️ ÖDEME SİSTEMİ OLMADIĞI KODA VE ŞEMAYA YAZILI', () => {
  /* Gerçek para hareketi yok. Bunu yazmamak, ileride birinin "ajan cüzdanı"
     adına bakıp M2M ödeme var sanmasına yol açar. */
  const src = readFileSync(path.join(KOK, 'services/agents/cuzdan.js'), 'utf8');
  assert.match(src, /ÖDEME SİSTEMİ DEĞİL/);
  const sema = readFileSync(path.join(KOK, 'prisma/schema.prisma'), 'utf8');
  assert.match(sema, /BU BİR ÖDEME SİSTEMİ DEĞİL/);
});

/* ───────────────── koşuma bağlanması ───────────────── */

test('⚠️⚠️ DURDURULMUŞ CÜZDANDA AJAN HİÇ KOŞMUYOR ve KAYIT DA AÇILMIYOR', async () => {
  /* ⚠️ BU TESTİ MUTASYON ZORLADI: `ajaniKosur` içindeki kapıyı devre dışı
     bırakan sürüm süiti yeşil bırakıyordu, yani cüzdan kodu doğruydu ama
     KOŞUMA BAĞLI OLDUĞU hiçbir yerde ölçülmüyordu. "Kod var" ile "kod
     çağrılıyor" ayrı şeyler ve bu depoda daha önce de yakalandı.
     ⚠️ `AgentRun` satırının AÇILMAMASI da iddianın parçası: "durduruldu"
        demek, hiçbir şey başlamadı demek. */
  const { ajaniKosur, DURUMLAR } = await import('../services/agents/kosum.js');
  await kur();
  await cuzdanAyarla({ workspaceId: W, durduruldu: true, durdurmaGerekcesi: 'kaçak döngü' });

  let calisti = false;
  const sonuc = await ajaniKosur('sss-tazeleme', {
    workspaceId: W,
    tenantId: 't1',
    calistir: async () => { calisti = true; return { sssSayisi: 1 }; },
  });

  assert.equal(calisti, false, 'durdurulmuş cüzdanda ajan işi ÇALIŞTI');
  assert.equal(sonuc.durum, DURUMLAR.FAILED);
  assert.equal(sonuc.butceSebebi, RET_SEBEPLERI.CUZDAN_DURDURULDU);
  assert.equal(sonuc.kosumId, null, 'durdurulmuş koşum için AgentRun satırı açıldı');
  assert.equal((await prisma.agentRun.findMany({ where: { workspaceId: W } })).length, 0);
});

test('⚠️ TAVANI DOLMUŞ ÇALIŞMA ALANINDA AJAN KOŞMUYOR', async () => {
  const { ajaniKosur } = await import('../services/agents/kosum.js');
  await kur();
  await cuzdanAyarla({ workspaceId: W, gunlukTavanMikroUsd: 10 });
  await cagri({ mikroUsd: 50 });

  let calisti = false;
  const sonuc = await ajaniKosur('sss-tazeleme', {
    workspaceId: W, tenantId: 't1', calistir: async () => { calisti = true; },
  });
  assert.equal(calisti, false);
  assert.equal(sonuc.butceSebebi, RET_SEBEPLERI.GUNLUK_TAVAN);
});

test('cüzdanı olmayan çalışma alanında ajan normal koşuyor (tavansız)', async () => {
  const { ajaniKosur, DURUMLAR } = await import('../services/agents/kosum.js');
  await kur();
  let calisti = false;
  const sonuc = await ajaniKosur('sss-tazeleme', {
    workspaceId: W, tenantId: 't1', calistir: async () => { calisti = true; return { sssSayisi: 1 }; },
  });
  assert.equal(calisti, true, 'cüzdansız çalışma alanında ajan engellendi');
  assert.equal(sonuc.durum, DURUMLAR.COMPLETED);
});
