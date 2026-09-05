/**
 * SOSYAL GÖNDERİ TASLAĞI nöbetçileri (Faz 4 · katalog G, H).
 *
 * ⚠️⚠️ DÖRT ASIL İDDİA:
 *    1. BU ÜRÜN HİÇBİR SOSYAL GÖNDERİYİ YAYINLAMIYOR. Yayın fonksiyonu yok,
 *       çağıranı yok, ucu yok. Görev tanımı: "Çalışmayan bir entegrasyonu
 *       aktifmiş gibi gösterme."
 *    2. REDDIT VE HACKER NEWS KALICI OLARAK ELLE. Topluluk kuralları otomatik
 *       gönderimi yasaklıyor; OAuth gelse bile değişmeyecek.
 *    3. `ELLE_YAYINLANDI` BİR ÖLÇÜM DEĞİL, KULLANICININ BEYANI. Gönderiyi biz
 *       görmüyoruz.
 *    4. KURAL DENETİMİ BİR LLM'E SORULMUYOR ve tamamı da değil; sınırı yazılı.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { PLATFORMLAR, PLATFORM_ADLARI, yayinlanabilirMi, BAGLANTI } from '../services/social/platformlar.js';
import { kurallariDenetle, baglantilariCikar, ONEM } from '../services/social/kuralDenetimi.js';
import { taslakYaz, durumDegistir, gonderiOzeti, yenidenDenetle, DURUMLAR } from '../services/social/gonderi.js';
import prisma from '../services/db/prisma.js';

const KOK = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const T = 't1';

async function kur() {
  prisma.__reset();
  await prisma.tenant.create({ data: { id: T, name: 'Lagant', url: 'https://lagant.com', industryKeywords: [] } });
}

/* ───────────────── yayın yok ───────────────── */

test('⚠️⚠️ HİÇBİR PLATFORMA BUGÜN GÖNDERİM YAPILAMIYOR', () => {
  for (const ad of PLATFORM_ADLARI) {
    assert.equal(yayinlanabilirMi(ad), false, `${ad}: yayınlanabilir görünüyor ama bağlantı yok`);
    assert.equal(PLATFORMLAR[ad].baglanti, BAGLANTI.YOK);
  }
});

test('⚠️⚠️ REDDIT VE HN KALICI OLARAK ELLE (OAuth gelse bile)', () => {
  for (const ad of ['reddit', 'hackernews']) {
    assert.equal(PLATFORMLAR[ad].otomatikYayin, false, `${ad}: otomatik gönderime açılmış`);
    assert.ok(PLATFORMLAR[ad].otomatikYayinGerekcesi, `${ad}: gerekçe yazılmamış`);
  }
});

test('⚠️⚠️ YAYINLANABİLİRLİK İKİ KOŞULA BAĞLI (tek koşula indirilmemiş)', () => {
  /* Tek koşula indirmek, OAuth eklendiği gün Reddit'e de gönderim açardı. */
  const src = readFileSync(path.join(KOK, 'services/social/platformlar.js'), 'utf8');
  const kod = src.replace(/\/\*[\s\S]*?\*\//g, '');
  assert.match(kod, /otomatikYayin === true && p\.baglanti === BAGLANTI\.DOGRULANDI/,
    'yayınlanabilirlik tek koşula indirilmiş');
});

test('⚠️⚠️ KOD TABANINDA SOSYAL YAYIN YOLU YOK', () => {
  /* "Yayın fonksiyonu var ama çağrılmıyor" bile kabul edilmiyor: yarın biri
     çağırır. Hiç olmamalı. */
  const adlar = readdirSync(path.join(KOK, 'services/social')).filter((f) => f.endsWith('.js'));
  /* ⚠️⚠️ TABAN SAYI İDDİASI. Sıfır dosya gezen döngü her zaman yeşil döner ve
     "yayın yolu yok" iddiası o an hiç ölçülmemiş olur. Bu nöbetçi görev
     tanımının değişmez maddesini tutuyor: gerçek sosyal gönderi açık insan
     yetkisi ister, kod tabanında otomatik yayın yolu HİÇ olmamalı. */
  assert.ok(adlar.length >= 3, `services/social boş görünüyor (${adlar.length}); nöbetçi boşa dönüyor`);
  const dosyalar = adlar.map((f) => path.join(KOK, 'services/social', f));
  dosyalar.push(path.join(KOK, 'controllers/socialController.js'), path.join(KOK, 'routes/social.js'));
  for (const f of dosyalar) {
    const kod = readFileSync(f, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
    for (const yasak of ['axios', 'fetch(', 'oauth', 'api.twitter', 'api.reddit', 'api.linkedin']) {
      assert.ok(!kod.toLowerCase().includes(yasak), `${path.basename(f)}: sosyal yayın yolu açılmış (${yasak})`);
    }
  }
});

test('⚠️ durum sözlüğünde "YAYINLANDI" yok, "ELLE_YAYINLANDI" var', () => {
  assert.ok(!Object.values(DURUMLAR).includes('YAYINLANDI'), 'ürün yayınlıyormuş gibi bir durum var');
  assert.ok(Object.values(DURUMLAR).includes('ELLE_YAYINLANDI'));
});

/* ───────────────── kural denetimi ───────────────── */

test('uzunluk, bağlantı sayısı ve boş metin ENGEL üretiyor', () => {
  assert.equal(kurallariDenetle({ platform: 'x', metin: '' }).gecti, false);
  const uzun = kurallariDenetle({ platform: 'x', metin: 'a'.repeat(300) });
  assert.equal(uzun.gecti, false);
  assert.equal(uzun.engeller[0].kod, 'UZUNLUK');

  const cokBaglanti = kurallariDenetle({
    platform: 'x', metin: 'bak https://a.com ve https://b.com',
  });
  assert.ok(cokBaglanti.engeller.some((e) => e.kod === 'BAGLANTI_SAYISI'));
});

test('⚠️⚠️ AÇIKLAMA EKSİKLİĞİ UYARI DEĞİL ENGEL (Reddit/HN)', () => {
  /* Markayla ilişkiyi gizlemek hem topluluk kuralı ihlali hem tüketici
     yanıltması; uyarı seviyesinde bırakmak onaylanmasına izin verirdi. */
  const r = kurallariDenetle({ platform: 'reddit', metin: 'Harika bir araç var.' });
  const e = r.engeller.find((x) => x.kod === 'ACIKLAMA_EKSIK');
  assert.ok(e, 'açıklama eksikliği engel değil');
  assert.equal(e.onem, ONEM.ENGEL);
  assert.equal(kurallariDenetle({ platform: 'reddit', metin: 'x', aciklama: 'kurucusuyum' }).engeller
    .some((x) => x.kod === 'ACIKLAMA_EKSIK'), false);
});

test('⚠️⚠️ ÖZ-TANITIM ORANI ÖLÇÜLEMEDİYSE "GEÇTİ" DENMİYOR', () => {
  /* Alan adı bilinmiyorsa oran hesaplanamaz; sessizce geçirmek, bilinen bir
     ban sebebini görmezden gelmek olurdu. */
  const r = kurallariDenetle({ platform: 'reddit', metin: 'bak https://lagant.com', aciklama: 'kurucusuyum' });
  assert.ok(r.uyarilar.some((u) => u.kod === 'OZ_TANITIM_OLCULEMEDI'), 'ölçülemeyen oran sessiz geçti');
});

test('öz-tanıtım tavanı aşılınca ENGEL', () => {
  const r = kurallariDenetle({
    platform: 'reddit', metin: 'bak https://lagant.com/urun', aciklama: 'kurucusuyum',
    kendiAlanAdi: 'lagant.com',
  });
  assert.ok(r.engeller.some((e) => e.kod === 'OZ_TANITIM'), 'kendi sitesine tek bağlantı tavanı aşmadı sayıldı');
});

test('alt alan adı da kendi sitesi sayılıyor', () => {
  const r = kurallariDenetle({
    platform: 'reddit', metin: 'https://blog.lagant.com/x', aciklama: 'kurucusuyum', kendiAlanAdi: 'lagant.com',
  });
  assert.ok(r.engeller.some((e) => e.kod === 'OZ_TANITIM'), 'alt alan adı kendi sitesi sayılmadı');
});

test('⚠️⚠️ DENETİMİN SINIRI AÇIKÇA SÖYLENİYOR', () => {
  /* "Kural denetiminden geçti" ile "yayınlanabilir" aynı şey değil. */
  const r = kurallariDenetle({ platform: 'x', metin: 'kısa bir gönderi' });
  assert.match(r.not, /tamamı(nı)? değil|yalnız mekanik/i);
  assert.match(r.not, /Son karar sizindir/);
});

test('⚠️ denetim bir LLM\'e sorulmuyor (kod düzeyinde)', () => {
  const kod = readFileSync(path.join(KOK, 'services/social/kuralDenetimi.js'), 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '');
  for (const yasak of ['generate(', 'llm', 'openai', 'gemini']) {
    assert.ok(!kod.toLowerCase().includes(yasak), `kural denetimi modele soruluyor (${yasak})`);
  }
});

test('bağlantı çıkarıcı noktalama yutmuyor', () => {
  assert.deepEqual(baglantilariCikar('git https://a.com/x, sonra https://b.com.'),
    ['https://a.com/x', 'https://b.com']);
  assert.deepEqual(baglantilariCikar('bağlantı yok'), []);
});

test('kural sürümü raporda taşınıyor', () => {
  assert.equal(kurallariDenetle({ platform: 'reddit', metin: 'x', aciklama: 'y' }).kuralSurumu,
    PLATFORMLAR.reddit.kuralSurumu);
});

/* ───────────────── durum makinesi ───────────────── */

test('⚠️⚠️ KURAL DENETİMİNDEN GEÇMEYEN TASLAK ONAYLANAMIYOR', async () => {
  await kur();
  const g = await taslakYaz({ tenantId: T, platform: 'reddit', metin: 'Harika ürün.' }); // açıklama yok
  assert.equal(g.kuralRaporu.gecti, false);
  await durumDegistir({ tenantId: T, gonderiId: g.id, yeniDurum: DURUMLAR.INCELEME_BEKLIYOR });
  await assert.rejects(
    () => durumDegistir({ tenantId: T, gonderiId: g.id, yeniDurum: DURUMLAR.ONAYLI }),
    /Kural denetiminden geçmeyen/
  );
});

test('⚠️⚠️ "PAYLAŞTIM" BEYANI ADRESSİZ KABUL EDİLMİYOR', async () => {
  /* Adressiz bir beyan doğrulanamaz ve sonuç takibi de o adrese dayanıyor. */
  await kur();
  const g = await taslakYaz({ tenantId: T, platform: 'reddit', metin: 'Merhaba', aciklama: 'kurucusuyum', kendiAlanAdi: 'lagant.com' });
  await durumDegistir({ tenantId: T, gonderiId: g.id, yeniDurum: DURUMLAR.INCELEME_BEKLIYOR });
  await durumDegistir({ tenantId: T, gonderiId: g.id, yeniDurum: DURUMLAR.ONAYLI });
  await assert.rejects(
    () => durumDegistir({ tenantId: T, gonderiId: g.id, yeniDurum: DURUMLAR.ELLE_YAYINLANDI }),
    /adresini girin/
  );
  const son = await durumDegistir({
    tenantId: T, gonderiId: g.id, yeniDurum: DURUMLAR.ELLE_YAYINLANDI,
    yayinAdresi: 'https://reddit.com/r/x/comments/1', kullaniciId: 'u1',
  });
  assert.equal(son.durum, DURUMLAR.ELLE_YAYINLANDI);
  assert.equal(son.beyanEdenId, 'u1', 'beyanı kimin yaptığı kaydedilmedi');
});

test('⚠️ izinsiz geçiş reddediliyor (taslaktan doğrudan onaya atlanamıyor)', async () => {
  await kur();
  const g = await taslakYaz({ tenantId: T, platform: 'x', metin: 'kısa gönderi' });
  await assert.rejects(
    () => durumDegistir({ tenantId: T, gonderiId: g.id, yeniDurum: DURUMLAR.ONAYLI }),
    /Bu geçiş yapılamaz/
  );
});

test('⚠️ terminal durumdan çıkış yok', async () => {
  await kur();
  const g = await taslakYaz({ tenantId: T, platform: 'x', metin: 'kısa gönderi' });
  await durumDegistir({ tenantId: T, gonderiId: g.id, yeniDurum: DURUMLAR.REDDEDILDI });
  await assert.rejects(
    () => durumDegistir({ tenantId: T, gonderiId: g.id, yeniDurum: DURUMLAR.TASLAK }),
    /Bu geçiş yapılamaz/
  );
});

test('⚠️⚠️ BAŞKA KİRACININ GÖNDERİSİNE DOKUNULAMIYOR', async () => {
  await kur();
  await prisma.tenant.create({ data: { id: 't2', name: 'Y', url: 'https://y.com', industryKeywords: [] } });
  const g = await taslakYaz({ tenantId: T, platform: 'x', metin: 'kısa gönderi' });
  await assert.rejects(
    () => durumDegistir({ tenantId: 't2', gonderiId: g.id, yeniDurum: DURUMLAR.INCELEME_BEKLIYOR }),
    /bulunamadı/
  );
  const ozet = await gonderiOzeti({ tenantId: 't2' });
  assert.equal(ozet.gonderiler.length, 0, 'çapraz kiracı gönderisi listelendi');
});

test('yeniden denetim kural raporunu tazeliyor', async () => {
  await kur();
  const g = await taslakYaz({ tenantId: T, platform: 'reddit', metin: 'Merhaba' });
  assert.equal(g.kuralRaporu.gecti, false);
  await prisma.sosyalGonderi.update({ where: { id: g.id }, data: { aciklama: 'kurucusuyum' } });
  const rapor = await yenidenDenetle({ tenantId: T, gonderiId: g.id, kendiAlanAdi: 'lagant.com' });
  assert.equal(rapor.gecti, true);
});

test('⚠️ özet, gönderemediğimiz platformda SEBEBİNİ söylüyor', async () => {
  await kur();
  const ozet = await gonderiOzeti({ tenantId: T });
  for (const p of ozet.platformlar) {
    assert.equal(p.yayinlanabilir, false);
    assert.ok(p.neden, `${p.ad}: neden gönderilemediği söylenmiyor`);
  }
  const reddit = ozet.platformlar.find((p) => p.ad === 'reddit');
  assert.match(reddit.neden, /kendi hesabınızdan|Topluluk kuralları/i);
});
