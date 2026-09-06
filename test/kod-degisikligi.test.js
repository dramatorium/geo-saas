/**
 * SAYFA DEĞİŞİKLİĞİ DEFTERİ nöbetçileri (kod ajanı, 09-06).
 *
 * ⚠️⚠️ BEŞ ASIL İDDİA, hepsi tek tek ve mutasyonla sınandı:
 *    1. HER SORGU KİRACI KAPSAMINDA. Başka bir müşterinin sayfasındaki
 *       değişiklik okunamaz, geçirilemez, geri alınamaz.
 *    2. SAYFAYI BOZABİLEN DEĞİŞİKLİK (kademe 2) ONAYSIZ UYGULANAMAZ ve kapı
 *       duruma değil ONAYLAYAN KİMLİĞİNE bakıyor.
 *    3. KADEME 0 DIŞINDA TOPLU UYGULAMA YOK; uygun olmayan tek satır varsa
 *       HİÇBİRİ uygulanmıyor (yan etkiden önce denetim).
 *    4. `oncesi` BOŞ OLAN DEĞİŞİKLİK GERİ ALINAMAZ ve bu açıkça söyleniyor;
 *       sessizce "geri aldık" dönmüyor.
 *    5. UYGULANAMAYAN DEĞİŞİKLİK BASARISIZ DEĞİL: durumu yerinde kalıyor,
 *       sebebi yazılıyor. "Bilmiyoruz" da uygulamayı durduruyor.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  DURUM, GECISLER, EN_FAZLA_TOPLU, geriAlinabilirMi, degisiklikYaz, durumGecir,
  topluOnayla, topluUygula, geriAlmaPlani, geriAl, sayfaDegisiklikleri, ozet,
} from '../services/coding/degisiklik.js';
import { KADEME, POLITIKA } from '../services/coding/risk.js';
import prisma from '../services/db/prisma.js';
import { canonicalUrlKey } from '../services/studio/urlKey.js';

const KOK = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const T = 't1';
const T2 = 't2';
const SAYFA = 'https://lagant.com/hizmetler';

async function kur() {
  prisma.__reset();
  await prisma.tenant.create({ data: { id: T, name: 'Lagant', url: 'https://lagant.com', industryKeywords: [] } });
  await prisma.tenant.create({ data: { id: T2, name: 'Baska', url: 'https://baska.com', industryKeywords: [] } });
}

/** Kademe 0 (yalnız ekleyen) kayıt. */
function ekleyen(ek = {}) {
  return {
    tenantId: T, sayfaUrl: SAYFA, tur: 'PRECONNECT', hedef: 'head', kanal: 'EDGE',
    secici: 'head', sonrasi: '<link rel="preconnect" href="https://fonts.gstatic.com">',
    ...ek,
  };
}

/** Kademe 2 (yürütmeye dokunan) kayıt. */
function yurutme(ek = {}) {
  return {
    tenantId: T, sayfaUrl: SAYFA, tur: 'SCRIPT_DEFER', hedef: 'head', kanal: 'EDGE',
    secici: 'script[src$="app.js"]',
    oncesi: '<script src="/app.js"></script>',
    sonrasi: '<script defer src="/app.js"></script>',
    ...ek,
  };
}

/* ───────────────── kayıt yazma ───────────────── */

test('⚠️⚠️ KADEME ÇAĞIRANDAN ALINMIYOR, TÜRDEN TÜRETİLİYOR', async () => {
  /* Çağıranın verdiği kademe kabul edilseydi, `SCRIPT_DEFER` için 0 geçen bir
     istek sayfayı bozabilen bir değişikliği onaysız uygulanabilir yapardı. */
  await kur();
  const s = await degisiklikYaz({ ...yurutme(), kademe: 0 });
  assert.equal(s.kademe, KADEME.YURUTME, 'kademe çağırandan alınmış');
  assert.equal(s.etkinKademe, KADEME.YURUTME);
  assert.equal(s.insanOnayiGerekli, true);
});

test('⚠️ durum çağırandan alınmıyor: her kayıt ONERILDI ile açılıyor', async () => {
  await kur();
  const s = await degisiklikYaz({ ...ekleyen(), durum: DURUM.UYGULANDI });
  assert.equal(s.durum, DURUM.ONERILDI, 'kayıt uygulanmış olarak açılabiliyor');
  assert.equal(s.uygulananAn ?? null, null);
});

test('tanınmayan tür, hedef ve kanal 400 veriyor (sessiz geçmiyor)', async () => {
  await kur();
  await assert.rejects(() => degisiklikYaz(ekleyen({ tur: 'HAYALET' })), /Tanınmayan değişiklik türü/);
  await assert.rejects(() => degisiklikYaz(ekleyen({ hedef: 'footer' })), /Tanınmayan hedef/);
  await assert.rejects(() => degisiklikYaz(ekleyen({ kanal: 'FTP' })), /Tanınmayan kanal/);
  await assert.rejects(() => degisiklikYaz(ekleyen({ sayfaUrl: '  ' })), /Sayfa adresi zorunlu/);
  await assert.rejects(() => degisiklikYaz(ekleyen({ tenantId: null })), /Site kimliği zorunlu/);
});

test('⚠️⚠️ PROTOTİP ADLARI TÜR/KANAL SAYILMIYOR (constructor, toString)', async () => {
  /* Düz sözlükte `TURLER['constructor']` prototipten dolu döner; tür adı istek
     gövdesinden geliyor ve kademesi tanımsız bir "tür" onay kapısına kadar
     ilerleyebilirdi. */
  await kur();
  for (const sahte of ['constructor', 'toString', '__proto__']) {
    await assert.rejects(() => degisiklikYaz(ekleyen({ tur: sahte })), /Tanınmayan değişiklik türü/);
    await assert.rejects(() => degisiklikYaz(ekleyen({ kanal: sahte })), /Tanınmayan kanal/);
  }
});

test('⚠️ sözlükten kalkmış tür taşıyan eski satır okunabiliyor (panel 500 vermiyor)', async () => {
  /* Okunamayan satır geri de alınamaz; bu yüzden tanınmayan tür fırlatmıyor,
     EN RİSKLİ kademe sayılıyor. */
  await kur();
  const s = await degisiklikYaz(ekleyen());
  await prisma.sayfaDegisikligi.update({ where: { id: s.id }, data: { tur: 'ARTIK_YOK' } });
  const liste = await sayfaDegisiklikleri({ tenantId: T, sayfaUrl: SAYFA });
  assert.equal(liste[0].etkinKademe, KADEME.YURUTME, 'tanınmayan tür en riskli sayılmadı');
  assert.equal(liste[0].kanalYazabilir, false);
  await assert.rejects(
    () => durumGecir({ tenantId: T, degisiklikId: s.id, yeniDurum: DURUM.UYGULANDI }),
    (h) => h.details.kod === 'INSAN_ONAYI_YOK',
  );
});

test('⚠️ AÇIK aynı öneri iki kez yazılmıyor (kuyruk işi yeniden deneniyor)', async () => {
  await kur();
  const bir = await degisiklikYaz(ekleyen());
  const iki = await degisiklikYaz(ekleyen());
  assert.equal(iki.id, bir.id, 'aynı öneri ikinci kez yazıldı');
  assert.equal(await prisma.sayfaDegisikligi.count({ where: { tenantId: T } }), 1);
});

test('⚠️ uygulanmış bir değişikliğin aynısı YENİDEN önerilebiliyor', async () => {
  /* Tekilleştirme yalnız açık önerilerde; aksi hâlde geri alınan bir düzeltme
     bir daha hiç önerilemezdi. */
  await kur();
  const bir = await degisiklikYaz(ekleyen());
  await durumGecir({ tenantId: T, degisiklikId: bir.id, yeniDurum: DURUM.UYGULANDI });
  const iki = await degisiklikYaz(ekleyen());
  assert.notEqual(iki.id, bir.id, 'uygulanmış öneri yeniden açılamadı');
});

/* ───────────────── kiracı kapsamı ───────────────── */

test('⚠️⚠️ BAŞKA KİRACININ DEĞİŞİKLİĞİ OKUNAMIYOR', async () => {
  await kur();
  const s = await degisiklikYaz(ekleyen());
  assert.deepEqual(await sayfaDegisiklikleri({ tenantId: T2, sayfaUrl: SAYFA }), [],
    'çapraz kiracı listesi sızdı');
  const o = await ozet({ tenantId: T2 });
  assert.equal(o.toplam, 0, 'çapraz kiracı özeti sızdı');
  assert.equal(o.durumlar[DURUM.ONERILDI], 0);
  await assert.rejects(() => geriAlmaPlani({ tenantId: T2, degisiklikId: s.id }), /bulunamadı/);
});

test('⚠️⚠️ BAŞKA KİRACININ DEĞİŞİKLİĞİ GEÇİRİLEMİYOR VE GERİ ALINAMIYOR', async () => {
  await kur();
  const s = await degisiklikYaz(yurutme());
  await assert.rejects(
    () => durumGecir({ tenantId: T2, degisiklikId: s.id, yeniDurum: DURUM.ONAYLI, kullaniciId: 'u9' }),
    /bulunamadı/,
  );
  await assert.rejects(() => geriAl({ tenantId: T2, degisiklikId: s.id }), /bulunamadı/);
  const sonra = await prisma.sayfaDegisikligi.findFirst({ where: { id: s.id } });
  assert.equal(sonra.durum, DURUM.ONERILDI, 'çapraz kiracı satırın durumunu değiştirdi');
  assert.equal(sonra.onaylayanId, null);
});

test('⚠️⚠️ TOPLU İŞLEMLER DE KİRACI KAPSAMINDA', async () => {
  await kur();
  const s = await degisiklikYaz(ekleyen());
  await assert.rejects(() => topluUygula({ tenantId: T2, idler: [s.id] }), /bulunamadı/);
  const onay = await topluOnayla({ tenantId: T2, idler: [s.id], kullaniciId: 'u9' });
  assert.equal(onay.onaylanan.length, 0, 'çapraz kiracı toplu onayı geçti');
  assert.match(onay.atlanan[0].sebep, /bulunamadı/);
  assert.equal(
    (await prisma.sayfaDegisikligi.findFirst({ where: { id: s.id } })).durum,
    DURUM.ONERILDI,
  );
});

/* ───────────────── kademe 2 onay kapısı ───────────────── */

test('⚠️⚠️ KADEME 2 ONAYSIZ UYGULANAMIYOR', async () => {
  await kur();
  assert.equal(POLITIKA[KADEME.YURUTME].insanOnayi, true, 'kademe 2 onay politikası gevşetilmiş');
  const s = await degisiklikYaz(yurutme());
  await assert.rejects(
    () => durumGecir({ tenantId: T, degisiklikId: s.id, yeniDurum: DURUM.UYGULANDI }),
    (h) => h.statusCode === 409 && h.details.kod === 'INSAN_ONAYI_YOK',
  );
  assert.equal(
    (await prisma.sayfaDegisikligi.findFirst({ where: { id: s.id } })).durum,
    DURUM.ONERILDI,
    'onaysız uygulama satırı ilerletti',
  );

  await durumGecir({ tenantId: T, degisiklikId: s.id, yeniDurum: DURUM.ONAYLI, kullaniciId: 'u1' });
  const uygulanan = await durumGecir({ tenantId: T, degisiklikId: s.id, yeniDurum: DURUM.UYGULANDI });
  assert.equal(uygulanan.durum, DURUM.UYGULANDI);
  assert.ok(uygulanan.uygulananAn instanceof Date);
  assert.equal(uygulanan.onaylayanId, 'u1');
});

test('⚠️⚠️ ONAY KAPISI DURUMA DEĞİL ONAYLAYAN KİMLİĞİNE BAKIYOR', async () => {
  /* Durum ileride başka bir yoldan (toplu işlem, göç betiği) ONAYLI
     yazılabilir; onaylayan kimliği ancak bilerek yazılır. */
  await kur();
  const s = await degisiklikYaz(yurutme());
  await prisma.sayfaDegisikligi.update({ where: { id: s.id }, data: { durum: DURUM.ONAYLI } });
  await assert.rejects(
    () => durumGecir({ tenantId: T, degisiklikId: s.id, yeniDurum: DURUM.UYGULANDI }),
    (h) => h.details.kod === 'INSAN_ONAYI_YOK',
  );
});

test('⚠️ onaylayan kişi yazılmadan onay kaydedilmiyor', async () => {
  await kur();
  const s = await degisiklikYaz(yurutme());
  await assert.rejects(
    () => durumGecir({ tenantId: T, degisiklikId: s.id, yeniDurum: DURUM.ONAYLI }),
    (h) => h.statusCode === 400 && h.details.kod === 'ONAYLAYAN_YOK',
  );
  await assert.rejects(
    () => topluOnayla({ tenantId: T, idler: [s.id] }),
    (h) => h.details.kod === 'ONAYLAYAN_YOK',
  );
});

test('⚠️⚠️ KADEME KOLONU ELLE DÜŞÜRÜLSE BİLE ONAY KAPISI AÇILMIYOR', async () => {
  /* Satırdaki kademe bir göç betiğiyle ya da eski bir sürümle yanlış
     yazılabilir; kapı türün kademesi ile kolonun BÜYÜĞÜNE bakıyor. */
  await kur();
  const s = await degisiklikYaz(yurutme());
  await prisma.sayfaDegisikligi.update({ where: { id: s.id }, data: { kademe: KADEME.EKLEYEN } });
  await assert.rejects(
    () => durumGecir({ tenantId: T, degisiklikId: s.id, yeniDurum: DURUM.UYGULANDI }),
    (h) => h.details.kod === 'INSAN_ONAYI_YOK',
  );
});

test('⚠️⚠️ TÜR KADEMESİ DÜŞÜK OLSA BİLE YÜKSEK KOLON KAPIYI KAPATIYOR', async () => {
  /* Ters yön: tür sözlüğü yarın bir türü daha düşük kademeye taşırsa, dün
     kademe 2 olarak yazılmış satır yine onay istemeli. */
  await kur();
  const s = await degisiklikYaz(ekleyen());
  await prisma.sayfaDegisikligi.update({ where: { id: s.id }, data: { kademe: KADEME.YURUTME } });
  await assert.rejects(
    () => durumGecir({ tenantId: T, degisiklikId: s.id, yeniDurum: DURUM.UYGULANDI }),
    (h) => h.details.kod === 'INSAN_ONAYI_YOK',
  );
});

test('kademe 0 ve 1 onay istemiyor (gereksiz tıklama üretilmiyor)', async () => {
  await kur();
  const sifir = await degisiklikYaz(ekleyen());
  const bir = await degisiklikYaz(ekleyen({ tur: 'GORSEL_LAZY', secici: 'img.kapak', oncesi: '<img src="a.jpg">', sonrasi: '<img loading="lazy" src="a.jpg">' }));
  assert.equal(sifir.insanOnayiGerekli, false);
  assert.equal(bir.insanOnayiGerekli, false);
  assert.equal((await durumGecir({ tenantId: T, degisiklikId: sifir.id, yeniDurum: DURUM.UYGULANDI })).durum, DURUM.UYGULANDI);
  assert.equal((await durumGecir({ tenantId: T, degisiklikId: bir.id, yeniDurum: DURUM.UYGULANDI })).durum, DURUM.UYGULANDI);
});

/* ───────────────── kanal gücü ───────────────── */

test('⚠️⚠️ KANALIN YAZAMADIĞI DEĞİŞİKLİK BASARISIZ DEĞİL, SEBEBİ YAZILI', async () => {
  await kur();
  const s = await degisiklikYaz(ekleyen({ kanal: 'MANUAL' }));
  await assert.rejects(
    () => durumGecir({ tenantId: T, degisiklikId: s.id, yeniDurum: DURUM.UYGULANDI }),
    (h) => h.statusCode === 409 && h.details.kod === 'KANAL_YAZAMIYOR',
  );
  const sonra = await prisma.sayfaDegisikligi.findFirst({ where: { id: s.id } });
  assert.equal(sonra.durum, DURUM.ONERILDI, 'kanal sınırı arıza olarak kaydedilmiş');
  assert.notEqual(sonra.durum, DURUM.BASARISIZ);
  assert.ok(sonra.hataMesaji && sonra.hataMesaji.length > 10, 'sebep satıra yazılmamış');
});

test('⚠️⚠️ KANAL AYARINI BİLMİYORSAK UYGULAMIYORUZ ("bilmemek evet değil")', async () => {
  await kur();
  const s = await degisiklikYaz({
    tenantId: T, sayfaUrl: SAYFA, tur: 'IC_BAGLANTI', hedef: 'govde', kanal: 'WORDPRESS',
    secici: 'p.giris', oncesi: 'hizmetlerimiz', sonrasi: '<a href="/hizmet">hizmetlerimiz</a>',
  });
  assert.equal(s.kanalBilinmiyor, true, 'bilinmeyen kanal ayarı "biliniyor" sayıldı');
  assert.equal(s.kanalYazabilir, false);
  await assert.rejects(
    () => durumGecir({ tenantId: T, degisiklikId: s.id, yeniDurum: DURUM.UYGULANDI }),
    (h) => h.details.kod === 'KANAL_BILINMIYOR',
  );

  /* Kapalı olduğunu BİLİYORSAK sebep başka, sonuç yine "uygulanmadı". */
  await assert.rejects(
    () => durumGecir({ tenantId: T, degisiklikId: s.id, yeniDurum: DURUM.UYGULANDI, govdeAcik: false }),
    (h) => h.details.kod === 'KANAL_YAZAMIYOR',
  );

  const acik = await durumGecir({ tenantId: T, degisiklikId: s.id, yeniDurum: DURUM.UYGULANDI, govdeAcik: true });
  assert.equal(acik.durum, DURUM.UYGULANDI);
});

/* ───────────────── toplu işlemler ───────────────── */

test('⚠️⚠️ KADEME 0 DIŞINDA TOPLU UYGULAMA YOK VE HİÇBİRİ UYGULANMIYOR', async () => {
  /* Yan etkiden ÖNCE denetim: "uygunları uygula, ötekini atla" kullanıcıya
     kırk değişikliği uyguladığını sandırırdı. */
  await kur();
  const a = await degisiklikYaz(ekleyen());
  const b = await degisiklikYaz(ekleyen({ tur: 'LCP_PRELOAD', secici: 'img.hero', sonrasi: '<link rel="preload" as="image" href="/hero.webp">' }));
  const c = await degisiklikYaz(ekleyen({ tur: 'GORSEL_LAZY', secici: 'img.alt', oncesi: '<img src="b.jpg">', sonrasi: '<img loading="lazy" src="b.jpg">' }));
  assert.equal(POLITIKA[KADEME.OGE].topluUygulanabilir, false, 'kademe 1 toplu uygulamaya açılmış');

  await assert.rejects(
    () => topluUygula({ tenantId: T, idler: [a.id, b.id, c.id] }),
    (h) => h.statusCode === 409 && h.details.kod === 'TOPLU_UYGULANAMAZ' && h.details.idler.includes(c.id),
  );
  for (const id of [a.id, b.id, c.id]) {
    assert.equal(
      (await prisma.sayfaDegisikligi.findFirst({ where: { id } })).durum,
      DURUM.ONERILDI,
      'toplu red sonrası satır yine de uygulanmış',
    );
  }
});

test('kademe 0 toplu uygulanıyor (rapor tek tek dönüyor)', async () => {
  await kur();
  const a = await degisiklikYaz(ekleyen());
  const b = await degisiklikYaz(ekleyen({ tur: 'LCP_PRELOAD', secici: 'img.hero', sonrasi: '<link rel="preload" as="image" href="/hero.webp">' }));
  const rapor = await topluUygula({ tenantId: T, idler: [a.id, b.id] });
  assert.deepEqual(rapor.uygulanan.sort(), [a.id, b.id].sort());
  assert.deepEqual(rapor.atlanan, []);

  /* ⚠️ İkinci çağrı (kuyruk yeniden denemesi) fırlatmıyor, atlanan olarak
     raporluyor: satırlar zaten uygulanmış. */
  const tekrar = await topluUygula({ tenantId: T, idler: [a.id, b.id] });
  assert.equal(tekrar.uygulanan.length, 0);
  assert.equal(tekrar.atlanan.length, 2);
  assert.equal(tekrar.atlanan[0].kod, 'IZINSIZ_GECIS');
});

test('⚠️⚠️ TOPLU ONAY VAR AMA ONAYLANANLAR TOPLU UYGULANAMIYOR', async () => {
  await kur();
  const a = await degisiklikYaz(yurutme());
  const b = await degisiklikYaz(yurutme({ secici: 'script[src$="b.js"]', oncesi: '<script src="/b.js"></script>', sonrasi: '<script defer src="/b.js"></script>' }));
  const onay = await topluOnayla({ tenantId: T, idler: [a.id, b.id], kullaniciId: 'u1' });
  assert.equal(onay.onaylanan.length, 2);
  assert.deepEqual(onay.atlanan, []);
  assert.equal((await prisma.sayfaDegisikligi.findFirst({ where: { id: a.id } })).onaylayanId, 'u1',
    'toplu onayda onaylayan satıra yazılmadı');

  await assert.rejects(
    () => topluUygula({ tenantId: T, idler: [a.id, b.id] }),
    (h) => h.details.kod === 'TOPLU_UYGULANAMAZ',
  );
});

test('⚠️ toplu onayda atlanan satır sessiz geçmiyor', async () => {
  await kur();
  const a = await degisiklikYaz(yurutme());
  await durumGecir({ tenantId: T, degisiklikId: a.id, yeniDurum: DURUM.REDDEDILDI });
  const rapor = await topluOnayla({ tenantId: T, idler: [a.id], kullaniciId: 'u1' });
  assert.equal(rapor.onaylanan.length, 0);
  assert.equal(rapor.atlanan.length, 1);
  assert.equal(rapor.atlanan[0].kod, 'IZINSIZ_GECIS');
  assert.equal(rapor.istenen, 1);
});

test('⚠️ toplu çağrı tavanı var (büyük yığın insan gözünden kaçar)', async () => {
  await kur();
  const idler = Array.from({ length: EN_FAZLA_TOPLU + 1 }, (_, i) => `id-${i}`);
  await assert.rejects(() => topluUygula({ tenantId: T, idler }), (h) => h.details.kod === 'LISTE_UZUN');
  await assert.rejects(() => topluOnayla({ tenantId: T, idler, kullaniciId: 'u1' }), (h) => h.details.kod === 'LISTE_UZUN');
  await assert.rejects(() => topluUygula({ tenantId: T, idler: [] }), (h) => h.details.kod === 'LISTE_BOS');
});

/* ───────────────── geri alma ───────────────── */

test('⚠️⚠️ ÖNCESİ KAYDEDİLMEMİŞ DEĞİŞİKLİK GERİ ALINAMIYOR VE BU SÖYLENİYOR', async () => {
  await kur();
  const s = await degisiklikYaz(ekleyen()); // `oncesi` yok: yalnız ekleyen değişiklik
  assert.equal(s.geriAlinabilir, false, 'öncesi olmayan satır geri alınabilir görünüyor');
  assert.match(s.geriAlinamamaSebebi, /önceki hâli kaydedilmedi/);

  await durumGecir({ tenantId: T, degisiklikId: s.id, yeniDurum: DURUM.UYGULANDI });
  await assert.rejects(
    () => geriAl({ tenantId: T, degisiklikId: s.id }),
    (h) => h.statusCode === 409 && h.details.kod === 'GERI_ALINAMAZ' && /elinizle/.test(h.message),
  );
  /* ⚠️ SESSİZ BAŞARI YOK: satır hâlâ uygulanmış durumda. */
  const sonra = await prisma.sayfaDegisikligi.findFirst({ where: { id: s.id } });
  assert.equal(sonra.durum, DURUM.UYGULANDI);
  assert.equal(sonra.geriAlinanAn, null);
});

test('⚠️ yalnız boşluktan oluşan "öncesi" de boş sayılıyor', async () => {
  await kur();
  const s = await degisiklikYaz(ekleyen({ oncesi: '   \n  ' }));
  assert.equal(s.oncesi, null, 'boşluk metni gerçek içerik sayıldı');
  await durumGecir({ tenantId: T, degisiklikId: s.id, yeniDurum: DURUM.UYGULANDI });
  await assert.rejects(() => geriAl({ tenantId: T, degisiklikId: s.id }), /önceki hâli kaydedilmedi/);
});

test('⚠️ geri alma TEK TEK çalışıyor ve geri yazılacak içeriği veriyor', async () => {
  await kur();
  const s = await degisiklikYaz(yurutme());
  await durumGecir({ tenantId: T, degisiklikId: s.id, yeniDurum: DURUM.ONAYLI, kullaniciId: 'u1' });
  await durumGecir({ tenantId: T, degisiklikId: s.id, yeniDurum: DURUM.UYGULANDI });

  const sonuc = await geriAl({ tenantId: T, degisiklikId: s.id, kullaniciId: 'u1' });
  assert.equal(sonuc.durum, DURUM.GERI_ALINDI);
  assert.ok(sonuc.geriAlinanAn instanceof Date);
  assert.equal(sonuc.geriYazilacak, '<script src="/app.js"></script>',
    'kanalın geri yazacağı içerik dönmedi');
});

test('⚠️⚠️ GERİ ALMA KAPISI durumGecir İLE ATLANAMIYOR', async () => {
  /* `durumGecir(..., GERI_ALINDI)` serbest olsaydı `oncesi` denetimi atlanır ve
     önceki hâli olmayan satır "geri alındı" damgası yerdi. */
  await kur();
  const s = await degisiklikYaz(ekleyen());
  await durumGecir({ tenantId: T, degisiklikId: s.id, yeniDurum: DURUM.UYGULANDI });
  await assert.rejects(
    () => durumGecir({ tenantId: T, degisiklikId: s.id, yeniDurum: DURUM.GERI_ALINDI }),
    (h) => h.statusCode === 409 && h.details.kod === 'GERI_ALMA_AYRI_KAPI',
  );
  assert.equal((await prisma.sayfaDegisikligi.findFirst({ where: { id: s.id } })).durum, DURUM.UYGULANDI);
});

test('⚠️ uygulanmamış değişiklik geri alınamıyor', async () => {
  await kur();
  const s = await degisiklikYaz(yurutme());
  await assert.rejects(() => geriAl({ tenantId: T, degisiklikId: s.id }), /uygulanmış durumda değil/);
});

test('⚠️ geri alma planı DURUMA DOKUNMUYOR (önce yaz, sonra deftere işle)', async () => {
  await kur();
  const s = await degisiklikYaz(yurutme());
  await durumGecir({ tenantId: T, degisiklikId: s.id, yeniDurum: DURUM.ONAYLI, kullaniciId: 'u1' });
  await durumGecir({ tenantId: T, degisiklikId: s.id, yeniDurum: DURUM.UYGULANDI });
  const plan = await geriAlmaPlani({ tenantId: T, degisiklikId: s.id });
  assert.equal(plan.geriAlinabilir, true);
  assert.equal(plan.geriYazilacak, '<script src="/app.js"></script>');
  assert.equal(plan.suAndaki, '<script defer src="/app.js"></script>');
  assert.equal((await prisma.sayfaDegisikligi.findFirst({ where: { id: s.id } })).durum, DURUM.UYGULANDI,
    'plan çağrısı durumu değiştirdi');
});

test('⚠️⚠️ GERİ ALMA DA YARIŞ KAPISI TAŞIYOR (araya giren durum ezilmiyor)', async () => {
  /* Bu nöbetçi bir MUTASYON KAÇIŞINDAN doğdu: `geriAl` içindeki koşullu yazımın
     `durum: { in: UYGULANMIS_DURUMLAR }` koşulunu silmek süiti yeşil bırakıyordu,
     çünkü aynı denetimi plan aşaması zaten yapıyor. Plan ile yazım arasında
     satırın durumu değişebilir (ikinci sekmeden gelen bir karar, kanaldan dönen
     bir arıza kaydı); koşul olmadan o karar sessizce GERI_ALINDI ile ezilirdi. */
  await kur();
  const s = await degisiklikYaz(yurutme());
  await durumGecir({ tenantId: T, degisiklikId: s.id, yeniDurum: DURUM.ONAYLI, kullaniciId: 'u1' });
  await durumGecir({ tenantId: T, degisiklikId: s.id, yeniDurum: DURUM.UYGULANDI });

  let araya = true;
  const arayaGiren = {
    sayfaDegisikligi: {
      findFirst: async (a) => {
        const satir = await prisma.sayfaDegisikligi.findFirst(a);
        if (araya) {
          araya = false;
          await prisma.sayfaDegisikligi.update({
            where: { id: s.id },
            data: { durum: DURUM.BASARISIZ, hataMesaji: 'Kenar düğümü yazımı reddetti.' },
          });
        }
        return satir;
      },
      findMany: (a) => prisma.sayfaDegisikligi.findMany(a),
      updateMany: (a) => prisma.sayfaDegisikligi.updateMany(a),
      create: (a) => prisma.sayfaDegisikligi.create(a),
      count: (a) => prisma.sayfaDegisikligi.count(a),
      groupBy: (a) => prisma.sayfaDegisikligi.groupBy(a),
    },
  };

  await assert.rejects(
    () => geriAl({ tenantId: T, degisiklikId: s.id, db: arayaGiren }),
    (h) => h.statusCode === 409 && h.details.kod === 'YARIS',
  );
  const sonra = await prisma.sayfaDegisikligi.findFirst({ where: { id: s.id } });
  assert.equal(sonra.durum, DURUM.BASARISIZ, 'araya giren karar geri alma tarafından ezildi');
  assert.equal(sonra.geriAlinanAn, null);
});

test('⚠️⚠️ TOPLU GERİ ALMA YOK (hangi değişikliğin bozduğu bilgisi silinmesin)', () => {
  const kaynak = readFileSync(path.join(KOK, 'services/coding/degisiklik.js'), 'utf8');
  const kod = kaynak.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
  assert.ok(!/topluGeriAl|hepsiniGeriAl/i.test(kod), 'toplu geri alma yolu açılmış');
});

/* ───────────────── durum makinesi ───────────────── */

test('⚠️ izinsiz geçiş 409 veriyor', async () => {
  await kur();
  const s = await degisiklikYaz(ekleyen());
  await assert.rejects(
    () => durumGecir({ tenantId: T, degisiklikId: s.id, yeniDurum: DURUM.DOGRULANDI }),
    (h) => h.statusCode === 409 && h.details.kod === 'IZINSIZ_GECIS',
  );
  await assert.rejects(
    () => durumGecir({ tenantId: T, degisiklikId: s.id, yeniDurum: 'HAYALET' }),
    /Tanınmayan durum/,
  );
});

test('⚠️⚠️ TERMİNAL DURUMDAN ÇIKIŞ YOK', async () => {
  await kur();
  const red = await degisiklikYaz(yurutme());
  await durumGecir({ tenantId: T, degisiklikId: red.id, yeniDurum: DURUM.REDDEDILDI });
  for (const hedef of [DURUM.ONAYLI, DURUM.UYGULANDI, DURUM.ONERILDI]) {
    await assert.rejects(
      () => durumGecir({ tenantId: T, degisiklikId: red.id, yeniDurum: hedef, kullaniciId: 'u1' }),
      (h) => h.details.kod === 'IZINSIZ_GECIS',
    );
  }
  assert.deepEqual([...GECISLER[DURUM.REDDEDILDI]], []);
  assert.deepEqual([...GECISLER[DURUM.GERI_ALINDI]], []);

  const geri = await degisiklikYaz(ekleyen({ oncesi: '<link rel="preconnect" href="https://eski">' }));
  await durumGecir({ tenantId: T, degisiklikId: geri.id, yeniDurum: DURUM.UYGULANDI });
  await geriAl({ tenantId: T, degisiklikId: geri.id });
  await assert.rejects(
    () => durumGecir({ tenantId: T, degisiklikId: geri.id, yeniDurum: DURUM.UYGULANDI }),
    (h) => h.details.kod === 'IZINSIZ_GECIS',
  );
  await assert.rejects(() => geriAl({ tenantId: T, degisiklikId: geri.id }), /zaten geri alındı/);
});

test('⚠️⚠️ SEBEPSİZ BASARISIZ KAYDI AÇILAMIYOR (sağlayıcı hatası yutulmasın)', async () => {
  await kur();
  const s = await degisiklikYaz(ekleyen());
  await assert.rejects(
    () => durumGecir({ tenantId: T, degisiklikId: s.id, yeniDurum: DURUM.BASARISIZ }),
    (h) => h.statusCode === 400 && h.details.kod === 'SEBEP_YOK',
  );
  await assert.rejects(
    () => durumGecir({ tenantId: T, degisiklikId: s.id, yeniDurum: DURUM.BASARISIZ, hataMesaji: '   ' }),
    (h) => h.details.kod === 'SEBEP_YOK',
  );
  const bozuk = await durumGecir({
    tenantId: T, degisiklikId: s.id, yeniDurum: DURUM.BASARISIZ,
    hataMesaji: 'WORKER_5xx: kenar düğümü 502 döndü',
  });
  assert.equal(bozuk.durum, DURUM.BASARISIZ);
  assert.match(bozuk.hataMesaji, /502/);
});

test('⚠️ başarılı uygulama önceki engel notunu temizliyor', async () => {
  await kur();
  const s = await degisiklikYaz(ekleyen({ kanal: 'MANUAL' }));
  await assert.rejects(() => durumGecir({ tenantId: T, degisiklikId: s.id, yeniDurum: DURUM.UYGULANDI }), /elle/);
  await prisma.sayfaDegisikligi.update({ where: { id: s.id }, data: { kanal: 'EDGE' } });
  const ok = await durumGecir({ tenantId: T, degisiklikId: s.id, yeniDurum: DURUM.UYGULANDI });
  assert.equal(ok.hataMesaji, null, 'eski engel notu uygulandıktan sonra da duruyor');
});

test('⚠️ red kararı onaylayan kimliğini YAZMIYOR', async () => {
  /* Reddedilmiş satır "onaylayanı var" görünürse kademe 2 kapısı yanlış tarafa
     düşer. */
  await kur();
  const s = await degisiklikYaz(yurutme());
  const red = await durumGecir({
    tenantId: T, degisiklikId: s.id, yeniDurum: DURUM.REDDEDILDI,
    kullaniciId: 'u1', hataMesaji: 'Bu betik ertelenemez, ödeme formunu kırıyor.',
  });
  assert.equal(red.onaylayanId, null, 'reddeden kişi onaylayan alanına yazılmış');
  assert.match(red.hataMesaji, /ödeme formunu/);
});

test('⚠️⚠️ ARAYA GİREN DURUM DEĞİŞİKLİĞİ SESSİZCE EZİLMİYOR (yarış)', async () => {
  /* Okuma ile yazma arasında satırın durumu değişirse koşullu yazım 0 satır
     günceller. Koşul `where`den çıkarılırsa bu test kırmızıya döner. */
  await kur();
  const s = await degisiklikYaz(ekleyen());
  const arayaGiren = {
    sayfaDegisikligi: {
      findFirst: async (a) => {
        const satir = await prisma.sayfaDegisikligi.findFirst(a);
        await prisma.sayfaDegisikligi.update({
          where: { id: s.id }, data: { durum: DURUM.REDDEDILDI },
        });
        return satir;
      },
      findMany: (a) => prisma.sayfaDegisikligi.findMany(a),
      updateMany: (a) => prisma.sayfaDegisikligi.updateMany(a),
      create: (a) => prisma.sayfaDegisikligi.create(a),
      count: (a) => prisma.sayfaDegisikligi.count(a),
      groupBy: (a) => prisma.sayfaDegisikligi.groupBy(a),
    },
  };
  await assert.rejects(
    () => durumGecir({ tenantId: T, degisiklikId: s.id, yeniDurum: DURUM.UYGULANDI, db: arayaGiren }),
    (h) => h.statusCode === 409 && h.details.kod === 'YARIS',
  );
  assert.equal(
    (await prisma.sayfaDegisikligi.findFirst({ where: { id: s.id } })).durum,
    DURUM.REDDEDILDI,
    'araya giren karar ezildi',
  );
});

/* ───────────────── okuma yüzeyleri ───────────────── */

test('⚠️ sayfa listesi yalnız o sayfanın satırlarını veriyor (yeniden eskiye)', async () => {
  await kur();
  const a = await degisiklikYaz(ekleyen());
  const b = await degisiklikYaz(ekleyen({ sayfaUrl: 'https://lagant.com/iletisim', secici: 'head#2' }));
  const liste = await sayfaDegisiklikleri({ tenantId: T, sayfaUrl: SAYFA });
  assert.deepEqual(liste.map((x) => x.id), [a.id]);
  assert.notEqual(liste[0].id, b.id);
  await assert.rejects(() => sayfaDegisiklikleri({ tenantId: T, sayfaUrl: '' }), /Sayfa adresi zorunlu/);
});

test('⚠️⚠️ ÖZET "YAZILDI" İLE "CANLIDA ÖLÇÜLDÜ"YÜ AYRI SAYIYOR', async () => {
  await kur();
  const a = await degisiklikYaz(ekleyen());
  const b = await degisiklikYaz(ekleyen({ tur: 'LCP_PRELOAD', secici: 'img.hero', sonrasi: '<link rel="preload" as="image" href="/h.webp">' }));
  await durumGecir({ tenantId: T, degisiklikId: a.id, yeniDurum: DURUM.UYGULANDI });
  await durumGecir({ tenantId: T, degisiklikId: b.id, yeniDurum: DURUM.UYGULANDI });
  await durumGecir({ tenantId: T, degisiklikId: b.id, yeniDurum: DURUM.DOGRULANDI });

  const o = await ozet({ tenantId: T });
  assert.equal(o.toplam, 2);
  assert.equal(o.durumlar[DURUM.UYGULANDI], 1);
  assert.equal(o.durumlar[DURUM.DOGRULANDI], 1);
  assert.equal(o.dogrulamaBekleyen, 1, 'ölçülmemiş yazım ölçülmüş sayıldı');
  assert.equal(o.kademeler[KADEME.EKLEYEN], 2);
  assert.equal(o.durumlar[DURUM.GERI_ALINDI], 0, 'durum sözlüğü sıfırla doldurulmamış');
});

test('⚠️⚠️ ÖZET GERİ ALINAMAYAN DEĞİŞİKLİKLERİ AYRI SAYIYOR VE SÖYLÜYOR', async () => {
  await kur();
  const a = await degisiklikYaz(ekleyen()); // öncesi yok
  const b = await degisiklikYaz(yurutme()); // öncesi var
  await durumGecir({ tenantId: T, degisiklikId: a.id, yeniDurum: DURUM.UYGULANDI });
  await durumGecir({ tenantId: T, degisiklikId: b.id, yeniDurum: DURUM.ONAYLI, kullaniciId: 'u1' });
  await durumGecir({ tenantId: T, degisiklikId: b.id, yeniDurum: DURUM.UYGULANDI });

  const o = await ozet({ tenantId: T });
  assert.equal(o.geriAlinamayan, 1, 'geri alınamayan uygulanmış değişiklik sayılmadı');
  assert.match(o.geriAlinamayanNotu, /elle geri koymanız/);
  assert.ok(o.not && o.not.length > 20, 'özetin sınırı yazılmamış');
});

test('okuma yüzeyi hangi ölçümün gerektiğini söylüyor', async () => {
  await kur();
  const s = await degisiklikYaz(yurutme());
  assert.equal(s.dogrulamaTuru, POLITIKA[KADEME.YURUTME].canliDogrulama);
  assert.equal(s.dogrulamaTuru, 'SAYFA_CALISIYOR');
  const e = await degisiklikYaz(ekleyen());
  assert.equal(e.dogrulamaTuru, 'ETIKET_YERINDE');
});

test('geriAlinabilirMi saf: veritabanı olmadan da karar veriyor', () => {
  assert.equal(geriAlinabilirMi(null).geriAlinabilir, false);
  assert.equal(geriAlinabilirMi({ durum: DURUM.UYGULANDI, oncesi: 'x' }).geriAlinabilir, true);
  assert.equal(geriAlinabilirMi({ durum: DURUM.UYGULANDI, oncesi: '' }).geriAlinabilir, false);
  assert.equal(geriAlinabilirMi({ durum: DURUM.ONERILDI, oncesi: 'x' }).geriAlinabilir, false);
});

/* ───────────────── dil ve sınır ───────────────── */

test('⚠️ defter siteye YAZMIYOR (ağ, dosya, git yolu yok)', () => {
  const kaynak = readFileSync(path.join(KOK, 'services/coding/degisiklik.js'), 'utf8');
  const kod = kaynak.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
  for (const yasak of ['writeFile', 'child_process', 'octokit', 'axios', 'https://']) {
    assert.ok(!kod.includes(yasak), `deftere dışarı yazma yolu girmiş (${yasak})`);
  }
});

test('⚠️ kullanıcıya giden metinde jargon ve yasak kelime yok', () => {
  const kaynak = readFileSync(path.join(KOK, 'services/coding/degisiklik.js'), 'utf8');
  assert.ok(!/kanıt|proof/i.test(kaynak), 'yasak kelime kullanılmış');
  assert.ok(!kaynak.includes('\u2014'), 'uzun tire kullanılmış');
  /* Panelde görünen cümlelerde teknik jargon aranıyor (yorumlar hariç). */
  const cumleler = [...kaynak.matchAll(/'([^'\\]{25,200})'/g)].map((m) => m[1]);
  for (const c of cumleler) {
    assert.ok(!/\bdeploy\b|\btenant\b|\bprompt\b|\bboost\b/i.test(c), `jargon sızmış: ${c}`);
  }
});

/* ───────────────── adres normalleştirme ───────────────── */

test('⚠️⚠️ YAZARKEN NORMALLEŞTİRİLMİŞ ANAHTAR DA KAYDEDİLİYOR', async () => {
  /* ⚠️ Bu nöbetçi bir MUTASYON KAÇAĞINDAN doğdu: `sayfaUrlKey` hesabını
     `null`a çeviren mutasyon tüm süiti yeşil bırakıyordu, çünkü kardeş
     testler satırları doğrudan tohumluyor ve yazma yolunu hiç geçmiyordu.
     Kolon yazılmazsa normalleştirmenin tamamı ölü kod olur. */
  await kur();
  const s = await degisiklikYaz(ekleyen({ sayfaUrl: 'https://www.LAGANT.com/Hizmetler/' }));
  const kayit = await prisma.sayfaDegisikligi.findUnique({ where: { id: s.id } });
  assert.ok(kayit.sayfaUrlKey, 'normalleştirilmiş anahtar yazılmamış');
  assert.equal(kayit.sayfaUrlKey, canonicalUrlKey('https://www.LAGANT.com/Hizmetler/'));
  /* Ham adres AYNEN korunuyor: kullanıcıya gösterilen ve geri yazılan o. */
  assert.equal(kayit.sayfaUrl, 'https://www.LAGANT.com/Hizmetler/');
});

test('⚠️⚠️ AYRIŞTIRILAMAYAN ADRES İÇİN ANAHTAR UYDURULMUYOR', async () => {
  await kur();
  const s = await degisiklikYaz(ekleyen({ sayfaUrl: 'bu bir adres degil' }));
  const kayit = await prisma.sayfaDegisikligi.findUnique({ where: { id: s.id } });
  assert.equal(kayit.sayfaUrlKey, null, 'çözülemeyen adres için anahtar uydurulmuş');
});

test('⚠️⚠️ ANAHTARI OLMAYAN ESKİ SATIR HÂLÂ BULUNUYOR', async () => {
  /* ⚠️ İkinci mutasyon kaçağı: okuma yolunu YALNIZ `sayfaUrlKey`e bağlayan
     mutasyon da süiti yeşil bırakıyordu. Kolon bu turda eklendi; ondan önce
     yazılmış her satırın anahtarı `null` ve yalnız anahtarla aramak onları
     görünmez yapardı, yani sayfada duran bir değişiklik listeden düşerdi. */
  await kur();
  await prisma.sayfaDegisikligi.create({
    data: {
      tenantId: T, sayfaUrl: SAYFA, sayfaUrlKey: null,
      tur: 'PRECONNECT', kademe: 0, hedef: 'head', kanal: 'EDGE',
      secici: 'head', sonrasi: '<link rel="preconnect">', durum: DURUM.ONERILDI,
    },
  });
  const liste = await sayfaDegisiklikleri({ tenantId: T, sayfaUrl: SAYFA });
  assert.equal(liste.length, 1, 'anahtarsız eski satır görünmez oldu');
});

test('⚠️ okuma yolu adres varyantlarını aynı sayfa sayıyor', async () => {
  await kur();
  await degisiklikYaz(ekleyen({ sayfaUrl: 'https://lagant.com/hizmetler' }));
  for (const varyant of [
    'https://www.lagant.com/hizmetler',
    'https://lagant.com/hizmetler/',
    'https://www.lagant.com/hizmetler/',
  ]) {
    const liste = await sayfaDegisiklikleri({ tenantId: T, sayfaUrl: varyant });
    assert.equal(liste.length, 1, `${varyant}: sayfa bulunamadı`);
  }
});

test('⚠️ normalleştirme komşu sayfayı karıştırmıyor', async () => {
  await kur();
  await degisiklikYaz(ekleyen({ sayfaUrl: 'https://lagant.com/hizmetler' }));
  await degisiklikYaz(ekleyen({ sayfaUrl: 'https://lagant.com/hizmet', secici: 'head > meta' }));
  const liste = await sayfaDegisiklikleri({ tenantId: T, sayfaUrl: 'https://www.lagant.com/hizmetler/' });
  assert.equal(liste.length, 1, 'komşu sayfanın satırı da geldi');
  assert.equal(liste[0].sayfaUrl, 'https://lagant.com/hizmetler');
});

/* ───────────────── tekilleştirme: kanal ve hedef ───────────────── */

test('⚠️⚠️ AYNI ÖNERİ FARKLI KANAL İÇİN YENİ SATIR AÇIYOR', async () => {
  /* ⚠️ 09-06 denetim bulgusu, ölçüldü. Tekilleştirme anahtarı `hedef` ve
     `kanal` taşımıyordu: aynı düzeltme önce EDGE için yazılıyor, sonra
     WORDPRESS için istendiğinde var olan EDGE satırı geri dönüyordu. Çağıran
     bunu başarı sayıp "yazdım" diyordu; edge ucu WordPress kanalında SIFIR
     satır servis ediyordu. Kullanıcı "N düzeltme yazıldı" görüyor, sitesinde
     hiçbir şey değişmiyordu. */
  await kur();
  const ortak = {
    tenantId: T, sayfaUrl: SAYFA, tur: 'ALT_METIN', hedef: 'govde',
    secici: 'img', oncesi: '<img src="/g.jpg">', sonrasi: '<img src="/g.jpg" alt="A">',
  };
  const a = await degisiklikYaz({ ...ortak, kanal: 'EDGE' });
  const b = await degisiklikYaz({ ...ortak, kanal: 'WORDPRESS' });
  assert.notEqual(a.id, b.id, 'farklı kanal için yeni satır açılmadı');
  assert.equal(b.kanal, 'WORDPRESS');

  const wp = await prisma.sayfaDegisikligi.count({ where: { tenantId: T, kanal: 'WORDPRESS' } });
  assert.equal(wp, 1, 'WordPress kanalında satır yok; eklentiye hiçbir şey servis edilmez');
});

test('⚠️⚠️ AYNI ÖNERİ FARKLI HEDEF İÇİN YENİ SATIR AÇIYOR', async () => {
  await kur();
  const ortak = {
    tenantId: T, sayfaUrl: SAYFA, tur: 'PRECONNECT', kanal: 'EDGE',
    secici: 'head', sonrasi: '<link rel="preconnect" href="https://fonts.gstatic.com">',
  };
  const a = await degisiklikYaz({ ...ortak, hedef: 'head' });
  const b = await degisiklikYaz({ ...ortak, hedef: 'govde' });
  assert.notEqual(a.id, b.id, 'farklı hedef için yeni satır açılmadı');
});

test('⚠️⚠️ TEKİLLEŞTİRİLEN SATIR "YENİ" SAYILMIYOR', async () => {
  /* Çağıran onu "yazdım" saymasın: `icBaglantiKosumu` bunu sayıyordu ve
     kullanıcıya bildirilen rakam şişiyordu. */
  await kur();
  const ortak = {
    tenantId: T, sayfaUrl: SAYFA, tur: 'ALT_METIN', hedef: 'govde', kanal: 'EDGE',
    secici: 'img', oncesi: '<img src="/h.jpg">', sonrasi: '<img src="/h.jpg" alt="A">',
  };
  const ilk = await degisiklikYaz(ortak);
  const ikinci = await degisiklikYaz(ortak);
  assert.equal(ilk.yeni, true);
  assert.equal(ikinci.yeni, false, 'tekilleştirilen satır yeni gibi bildiriliyor');
  assert.equal(ilk.id, ikinci.id);
});

/* ───────────────── toplu uygulama: yan etkiden önce denetim ───────────────── */

test('⚠️⚠️ UYGUN OLMAYAN TEK SATIR VARSA HİÇBİRİ UYGULANMIYOR', async () => {
  /* ⚠️ 09-06 denetim bulgusu, ölçüldü. Fonksiyonun kendi başlığı bu iddiayı
     taşıyordu ama yalnız KADEME kapısı yan etkiden önceydi; durum makinesi,
     insan onayı ve kanal kapıları döngünün İÇİNDE denetleniyordu, yani ilk
     satırlar zaten uygulanmış oluyordu. Ölçüm: üç kademe 0 satırından
     ortadaki `REDDEDILDI` iken sonuç `uygulanan: 2, atlanan: 1` idi. */
  await kur();
  const a = await degisiklikYaz(ekleyen({ secici: 'head' }));
  const b = await degisiklikYaz(ekleyen({ secici: 'head > meta' }));
  const c = await degisiklikYaz(ekleyen({ secici: 'head > title' }));
  await durumGecir({ tenantId: T, degisiklikId: b.id, yeniDurum: DURUM.REDDEDILDI });

  await assert.rejects(
    () => topluUygula({ tenantId: T, idler: [a.id, b.id, c.id] }),
    /hiçbiri uygulanmadı/,
  );
  for (const id of [a.id, c.id]) {
    const kayit = await prisma.sayfaDegisikligi.findUnique({ where: { id } });
    assert.equal(kayit.durum, DURUM.ONERILDI, 'yan etki denetimden önce oluşmuş');
  }
});

test('⚠️⚠️ ZATEN UYGULANMIŞ SATIR FIRLATMIYOR (kuyruk yeniden denemesi)', async () => {
  /* Ön denetim ile idempotans birlikte durmak zorunda: ikinci deneme
     fırlatırsa kuyruk işi kalıcı olarak başarısız olur, oysa istenen sonuç
     zaten sağlanmış. */
  await kur();
  const a = await degisiklikYaz(ekleyen());
  await topluUygula({ tenantId: T, idler: [a.id] });
  const tekrar = await topluUygula({ tenantId: T, idler: [a.id] });
  assert.equal(tekrar.uygulanan.length, 0);
  assert.equal(tekrar.atlanan.length, 1);
});

test('⚠️⚠️ ONAYSIZ KADEME 2 TOPLU YOLDA DA YAN ETKİDEN ÖNCE DURDURULUYOR', async () => {
  await kur();
  const a = await degisiklikYaz(ekleyen({ secici: 'head' }));
  const b = await degisiklikYaz(yurutme());
  /* Kademe kapısı zaten kademe 2'yi toplu yola sokmuyor; bu iddia o kapının
     yerinde durduğunu ve yan etkiden ÖNCE olduğunu kilitliyor. */
  await assert.rejects(() => topluUygula({ tenantId: T, idler: [a.id, b.id] }));
  const kayit = await prisma.sayfaDegisikligi.findUnique({ where: { id: a.id } });
  assert.equal(kayit.durum, DURUM.ONERILDI, 'ilk satır zaten uygulanmış');
});

test('⚠️⚠️ TOPLU İŞLEM TAVANI GERÇEKTEN UYGULANIYOR', async () => {
  /* ⚠️ Mutasyon kaçağıydı: `EN_FAZLA_TOPLU` 50'den 100000'e çıkarmak süiti
     yeşil bırakıyordu. Tavanın sebebi tek bir istekle defterin tamamını
     hareket ettirmeyi engellemek. */
  assert.ok(EN_FAZLA_TOPLU > 0 && EN_FAZLA_TOPLU <= 200,
    `toplu tavan ${EN_FAZLA_TOPLU}; tek istekle defterin tamamı hareket ettirilebilir`);

  await kur();
  const cokFazla = Array.from({ length: EN_FAZLA_TOPLU + 1 }, (_, i) => `id-${i}`);
  await assert.rejects(() => topluUygula({ tenantId: T, idler: cokFazla }));
  await assert.rejects(() => topluOnayla({ tenantId: T, idler: cokFazla, kullaniciId: 'u1' }));
});

/* ───────────────── kim reddetti, kim geri aldı ───────────────── */

test('⚠️⚠️ REDDEDEN AYRI KOLONA YAZILIYOR, ONAYLAYAN ALANINA DEĞİL', async () => {
  /* ⚠️ Kademe 2 kapısı `onaylayanId`ye bakıyor; reddeden kişiyi oraya yazmak,
     reddedilmiş bir satırı "onaylayanı var" gösterirdi ve ileride açılan bir
     geçişte kapı yanlış tarafa düşerdi. Kolon açılana kadar bu soru
     "reddedeni hiç yazma" diye çözülüyordu, yani cevapsızdı. */
  await kur();
  const s = await degisiklikYaz(yurutme());
  await durumGecir({
    tenantId: T, degisiklikId: s.id, yeniDurum: DURUM.REDDEDILDI,
    kullaniciId: 'reddeden-kisi', hataMesaji: 'gerek yok',
  });

  const kayit = await prisma.sayfaDegisikligi.findUnique({ where: { id: s.id } });
  assert.equal(kayit.durum, DURUM.REDDEDILDI);
  assert.equal(kayit.reddedenId, 'reddeden-kisi', 'reddeden kaydedilmedi');
  assert.equal(kayit.onaylayanId, null, 'reddeden onaylayan alanına yazılmış');
});

test('⚠️⚠️ GERİ ALAN AYRI KOLONA YAZILIYOR', async () => {
  /* "Bu değişikliği kim geri aldı" sorusu cevapsızdı; `hataMesaji` sebep
     taşıyor, kimlik değil. */
  await kur();
  const s = await degisiklikYaz(ekleyen({ oncesi: '<link rel="dns-prefetch">' }));
  await durumGecir({ tenantId: T, degisiklikId: s.id, yeniDurum: DURUM.UYGULANDI, govdeAcik: true });
  await geriAl({ tenantId: T, degisiklikId: s.id, kullaniciId: 'geri-alan-kisi', govdeAcik: true });

  const kayit = await prisma.sayfaDegisikligi.findUnique({ where: { id: s.id } });
  assert.equal(kayit.durum, DURUM.GERI_ALINDI);
  assert.equal(kayit.geriAlanId, 'geri-alan-kisi', 'geri alan kaydedilmedi');
  assert.equal(kayit.onaylayanId, null, 'geri alan onaylayan alanına yazılmış');
});

test('⚠️ üç fiil üç ayrı kolonda (birbirine karışmıyor)', async () => {
  await kur();
  const s = await degisiklikYaz(yurutme());
  await topluOnayla({ tenantId: T, idler: [s.id], kullaniciId: 'onaylayan-kisi' });
  await durumGecir({ tenantId: T, degisiklikId: s.id, yeniDurum: DURUM.UYGULANDI, govdeAcik: true });
  await geriAl({ tenantId: T, degisiklikId: s.id, kullaniciId: 'geri-alan-kisi', govdeAcik: true });

  const kayit = await prisma.sayfaDegisikligi.findUnique({ where: { id: s.id } });
  assert.equal(kayit.onaylayanId, 'onaylayan-kisi');
  assert.equal(kayit.geriAlanId, 'geri-alan-kisi');
  assert.equal(kayit.reddedenId, null);
});

test('⚠️ uçtan gelen kimlik JETONDAN, gövdeden değil', async () => {
  const kod = readFileSync(path.join(KOK, 'controllers/kodDegisikligiController.js'), 'utf8');
  const bas = kod.indexOf('export async function reddetHandler');
  const govde = kod.slice(bas, kod.indexOf('\nexport ', bas + 10));
  assert.match(govde, /kullaniciId: req\.user\.sub/, 'reddeden jetondan okunmuyor');
  assert.ok(!/kullaniciId: g\./.test(govde), 'reddeden gövdeden okunuyor');
});
