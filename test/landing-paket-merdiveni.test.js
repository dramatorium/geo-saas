/**
 * PAKET KARTLARI: her kart KAPSAMININ TAMAMINI yazıyor mu.
 *
 * ⚠️⚠️ KURAL 2026-09-07'DE DEĞİŞTİ (kullanıcı kararı: "testteki her şey ya da
 *    seo geodaki her şey gibi şeyler olmasın, tam özellikler yazsın hepsinde").
 *    Kartlar daha önce MERDİVEN kuruyordu: her kart bir öncekine atıf yapıp
 *    yalnız FARKI listeliyordu ("Test et'teki her şey +"). İki sorunu vardı:
 *      (1) Müşteri paketin ne verdiğini tek kartta göremiyordu; iki kartı
 *          zihninde toplaması gerekiyordu.
 *      (2) KIRILGANDI ve canlıda kırıldı: SEO Paketi kaldırılınca üstteki kart
 *          "SEO Paketi'ndeki her şey +" demeye devam etti, yani var olmayan bir
 *          pakete atıf yapıyordu ve süitin tamamı yeşildi.
 *
 * ⚠️ Bu dosya iki şeyi birden kolluyor: atıf geri gelmesin, ve kartlardaki
 *    SAYILAR katalogla aynı kalsın (satılan = verilen).
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { getPlanLimits, getPaketLimitleri } from '../config/plans.js';

const KOK = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const KAYNAK = readFileSync(path.join(KOK, 'landing/src/lib/paketler.ts'), 'utf8')
  .replace(/\/\*[\s\S]*?\*\//g, '')
  .replace(/^\s*\/\/.*$/gm, '');

/** Kartları dosya sırasında `{ ad, ozet[], yok[] }` olarak çıkarır. */
function kartlar() {
  const bas = KAYNAK.indexOf('export const PAKETLER');
  assert.ok(bas > 0, 'PAKETLER bulunamadı: dosya yeniden düzenlenmiş olabilir');
  const govde = KAYNAK.slice(bas);
  const out = [];
  const re = /ad:\s*"([^"]+)"/g;
  let m;
  while ((m = re.exec(govde)) !== null) {
    const sonraki = govde.indexOf('ad: "', m.index + 5);
    const dilim = govde.slice(m.index, sonraki > 0 ? sonraki : undefined);
    const alan = (ad) => {
      const d = dilim.match(new RegExp(`${ad}:\\s*\\[([\\s\\S]*?)\\]`));
      return d ? (d[1].match(/"([^"]*)"/g) || []).map((x) => x.slice(1, -1)) : [];
    };
    out.push({ ad: m[1], ozet: alan('ozet'), yok: alan('yok'), ham: dilim });
  }
  return out;
}

test('⚠️⚠️ HİÇBİR KART BAŞKA BİR PAKETE ATIF YAPMIYOR', () => {
  const k = kartlar();
  assert.ok(k.length >= 3, `beklenenden az kart bulundu (${k.length}): ayrıştırma bozuk`);
  const adlar = k.map((x) => x.ad);

  for (const kart of k) {
    assert.ok(!/devam:/.test(kart.ham),
      `"${kart.ad}" kartında merdiven alanı (\`devam\`) geri gelmiş: kart farkı değil kapsamı yazmalı`);
    for (const madde of [...kart.ozet, ...kart.yok]) {
      assert.ok(!/her şey/i.test(madde),
        `"${kart.ad}" kartında "${madde}": kart kapsamının tamamını yazmalı, başka pakete atıf yapmamalı`);
      const baskaPaket = adlar.filter((a) => a !== kart.ad && madde.includes(a));
      assert.deepEqual(baskaPaket, [],
        `"${kart.ad}" kartındaki "${madde}" başka bir paketi anıyor (${baskaPaket.join(', ')}); `
        + 'o paket kaldırıldığında cümle karşılıksız kalır');
    }
  }
});

test('⚠️⚠️ HER KART KAPSAMININ TAMAMINI YAZIYOR (fark değil)', () => {
  /* Merdiven kalkınca üst paketlerin kartı kısalırsa müşteri, alt paketin
     verdiğini üst pakette YOKMUŞ gibi okur. Ölçüt: üst paketin listesi alt
     paketinkinden kısa olamaz. */
  const k = kartlar();
  for (let i = 1; i < k.length; i += 1) {
    assert.ok(k[i].ozet.length >= k[i - 1].ozet.length,
      `"${k[i].ad}" kartı ${k[i].ozet.length} madde yazıyor, altındaki "${k[i - 1].ad}" ${k[i - 1].ozet.length}: `
      + 'üst paket kapsamının tamamını yazmıyor, müşteri eksik sanır');
  }
  /* Ücretsiz kart da tek başına anlaşılır olmalı. */
  assert.ok(k[0].ozet.length >= 4, 'ücretsiz kart kapsamı fazla kısa');
});

test('⚠️⚠️ KARTLARDAKİ SAYILAR KATALOGLA BİREBİR (satılan = verilen)', () => {
  /* Tam liste yazmanın bedeli: her kartta daha çok SAYI var ve her biri
     sessizce eskiyebilir. Kaynak `config/plans.js`. */
  const k = kartlar();
  const beklenen = {
    'Test et': getPlanLimits('FREE'),
    'SEO + AI SEO Paketi': getPaketLimitleri('PRO', 'yapay-zeka-danismanlik'),
    'SEO + AI SEO Paketi Pro': getPaketLimitleri('PRO', 'kurumsal-danismanlik'),
    'Ajans Ortaklığı': getPlanLimits('AGENCY'),
  };
  for (const kart of k) {
    const L = beklenen[kart.ad];
    assert.ok(L, `"${kart.ad}" kartının katalog karşılığı tanımlı değil`);
    const metin = kart.ozet.join(' | ');

    const motor = metin.match(/(\d+) AI motorunda ölçüm/);
    assert.ok(motor, `"${kart.ad}": motor sayısı maddesi yok`);
    assert.equal(Number(motor[1]), L.motorTavani,
      `"${kart.ad}": kart ${motor[1]} motor diyor, katalog ${L.motorTavani}`);

    const site = metin.match(/(?:^|\| )(\d+) site/);
    assert.ok(site, `"${kart.ad}": site sayısı maddesi yok`);
    assert.equal(Number(site[1]), L.sites,
      `"${kart.ad}": kart ${site[1]} site diyor, katalog ${L.sites}`);

    const rakip = metin.match(/(\d+) rakip takibi/);
    assert.ok(rakip, `"${kart.ad}": rakip sayısı maddesi yok`);
    assert.equal(Number(rakip[1]), L.competitorsPerSite,
      `"${kart.ad}": kart ${rakip[1]} rakip diyor, katalog ${L.competitorsPerSite}`);

    if (L.manualScanPeriod === 'MONTHLY') {
      const olcum = metin.match(/Ayda (\d+) AI görünürlük ölçümü/);
      assert.ok(olcum, `"${kart.ad}": aylık ölçüm kotası maddesi yok`);
      assert.equal(Number(olcum[1]), L.manualScans,
        `"${kart.ad}": kart ayda ${olcum[1]} diyor, katalog ${L.manualScans}`);
      const icerik = metin.match(/Ayda (\d+) içerik taslağı/);
      assert.ok(icerik, `"${kart.ad}": içerik taslağı maddesi yok`);
      assert.equal(Number(icerik[1]), L.contentDrafts,
        `"${kart.ad}": kart ayda ${icerik[1]} taslak diyor, katalog ${L.contentDrafts}`);
    }
  }
});

test('⚠️ otomatik tarama maddeleri katalogdaki SIKLIKLA aynı', () => {
  const k = kartlar();
  const SIKLIK = { HAFTALIK: 'Haftalık', 'GÜNLÜK': 'Günlük' };
  const beklenen = {
    'Test et': getPlanLimits('FREE'),
    'SEO + AI SEO Paketi': getPaketLimitleri('PRO', 'yapay-zeka-danismanlik'),
    'SEO + AI SEO Paketi Pro': getPaketLimitleri('PRO', 'kurumsal-danismanlik'),
    'Ajans Ortaklığı': getPlanLimits('AGENCY'),
  };
  for (const kart of k) {
    const L = beklenen[kart.ad];
    const metin = kart.ozet.join(' | ');
    if (L.otomatikAiTaramasi === true) {
      assert.ok(metin.includes(`${SIKLIK[L.taramaSikligi]} otomatik AI taraması`),
        `"${kart.ad}": katalog ${L.taramaSikligi} diyor, kartta o sıklık yok`);
    } else {
      assert.ok(!/otomatik AI taraması/.test(metin),
        `"${kart.ad}": katalogda otomatik AI taraması kapalı ama kart satıyor`);
    }
    /* Haftalık teknik SEO taraması 2026-09-07'de üst paketlere geçti. */
    if (L.otomatikSeoTaramasi === true) {
      assert.ok(metin.includes('Haftalık otomatik SEO taraması'),
        `"${kart.ad}": katalogda otomatik SEO taraması açık ama kart yazmıyor`);
    } else {
      assert.ok(!/otomatik SEO taraması/.test(metin),
        `"${kart.ad}": katalogda otomatik SEO taraması kapalı ama kart satıyor`);
    }
  }
});
