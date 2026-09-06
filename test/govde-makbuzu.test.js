/**
 * EKLENTİ MAKBUZU nöbetçileri: uygulamanın SONUCU sunucuya dönüyor.
 *
 * ⚠️⚠️ NEDEN VAR. WordPress kanalı ÇEKME kanalı: sunucu yazmıyor, eklenti
 *    yazıyor. Eklenti her değişiklik için sebep üretiyordu (`eslesmedi`,
 *    `zaten_var`, `eksik_alan`, `bicim`) ama o sebepler HİÇBİR YERE
 *    GİTMİYORDU: sunucu bir satırın gerçekten uygulanıp uygulanmadığını
 *    bilmiyor, kullanıcı da "uygula" dedikten sonra sitesinde neden bir şey
 *    değişmediğini göremiyordu.
 *
 * ⚠️⚠️ MAKBUZ BİR İDDİA, ÖLÇÜM DEĞİL. "Eklenti uyguladığını söyledi" ile
 *    "canlı sayfada gördük" ayrı; ikincisi `canliDogrulamaKosumu`nun işi ve
 *    `DOGRULANDI` damgası yalnız oradan geliyor.
 */

import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import prisma from '../services/db/prisma.js';
import { makbuzIsle, SONUCLAR, EN_FAZLA_SATIR } from '../services/coding/makbuz.js';
import { DURUM } from '../services/coding/degisiklik.js';

const KOK = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const T = 't-mkb';
const SAYFA = 'https://a.com/urun';

beforeEach(async () => {
  prisma.__reset();
  await prisma.tenant.create({ data: { id: T, name: 'A', url: 'https://a.com', industryKeywords: [] } });
});

async function satir(ek = {}) {
  return prisma.sayfaDegisikligi.create({
    data: {
      tenantId: T, sayfaUrl: SAYFA, sayfaUrlKey: 'a.com/urun',
      tur: 'ALT_METIN', kademe: 0, hedef: 'govde', kanal: 'WORDPRESS',
      durum: DURUM.ONAYLI, secici: 'img',
      oncesi: '<img src="/f.jpg">', sonrasi: '<img src="/f.jpg" alt="A">',
      onaylayanId: 'u1', ...ek,
    },
  });
}

/* ───────────────── uygulandı bildirimi ───────────────── */

test('⚠️⚠️ EKLENTİ "UYGULADIM" DEYİNCE SATIR UYGULANDI OLUYOR', async () => {
  const s = await satir();
  const r = await makbuzIsle({ tenantId: T, sayfaUrl: SAYFA, sonuclar: [{ id: s.id, sonuc: 'uygulandi' }] });

  assert.equal(r.uygulandi, 1);
  const kayit = await prisma.sayfaDegisikligi.findUnique({ where: { id: s.id } });
  assert.equal(kayit.durum, DURUM.UYGULANDI);
  assert.ok(kayit.uygulananAn, 'uygulama anı yazılmamış');
});

test('⚠️⚠️ MAKBUZ KADEME 2 ONAY KAPISINI ATLAMIYOR', async () => {
  /* Eklenti "uyguladım" dese bile onaysız bir kademe 2 satırı UYGULANDI
     olamaz; aksi hâlde en riskli değişiklik türü insan onayı olmadan
     deftere geçerdi. */
  const s = await satir({
    tur: 'SCRIPT_DEFER', kademe: 2, durum: DURUM.ONERILDI, onaylayanId: null,
    oncesi: '<script src="/a.js"></script>', sonrasi: '<script defer src="/a.js"></script>',
  });
  const r = await makbuzIsle({ tenantId: T, sayfaUrl: SAYFA, sonuclar: [{ id: s.id, sonuc: 'uygulandi' }] });

  assert.equal(r.uygulandi, 0, 'onaysız kademe 2 satırı makbuzla uygulandı');
  assert.equal(r.kapiyaTakilan, 1, 'kapıya takılan satır sessiz kaldı');
  const kayit = await prisma.sayfaDegisikligi.findUnique({ where: { id: s.id } });
  assert.equal(kayit.durum, DURUM.ONERILDI);
});

/* ───────────────── uygulanmadı sebepleri ───────────────── */

test('⚠️⚠️ UYGULANMAYAN SATIRIN SEBEBİ KAYDA GİRİYOR', async () => {
  /* Kullanıcının "uygula dedim, neden değişmedi" sorusunun cevabı bu. */
  const s = await satir();
  await makbuzIsle({ tenantId: T, sayfaUrl: SAYFA, sonuclar: [{ id: s.id, sonuc: 'eslesmedi' }] });

  const kayit = await prisma.sayfaDegisikligi.findUnique({ where: { id: s.id } });
  assert.ok(kayit.hataMesaji, 'sebep yazılmadı');
  assert.match(kayit.hataMesaji, /bulunamadı|değişmiş/, 'sebep anlaşılır değil');
});

test('⚠️⚠️ UYGULANMAYAN SATIR `BASARISIZ` YAPILMIYOR', async () => {
  /* `zaten_var` bir arıza DEĞİL (düzeltme zaten sayfada) ve `eslesmedi` de
     geri dönülemez bir başarısızlık değil (sayfa değişmiş olabilir, yeniden
     ölçülür). Durumu bozmak, olmayan bir arıza uydurmak olurdu. */
  for (const sonuc of ['eslesmedi', 'zaten_var', 'eksik_alan', 'bicim']) {
    const s = await satir();
    await makbuzIsle({ tenantId: T, sayfaUrl: SAYFA, sonuclar: [{ id: s.id, sonuc }] });
    const kayit = await prisma.sayfaDegisikligi.findUnique({ where: { id: s.id } });
    assert.equal(kayit.durum, DURUM.ONAYLI, `${sonuc}: durum bozuldu`);
  }
});

/* ───────────────── kapsam ───────────────── */

test('⚠️⚠️ BAŞKA KİRACININ SATIRI MAKBUZLA DEĞİŞTİRİLEMİYOR', async () => {
  await prisma.tenant.create({ data: { id: 't2', name: 'B', url: 'https://b.com', industryKeywords: [] } });
  const baskasi = await prisma.sayfaDegisikligi.create({
    data: {
      tenantId: 't2', sayfaUrl: SAYFA, sayfaUrlKey: 'a.com/urun', tur: 'ALT_METIN', kademe: 0,
      hedef: 'govde', kanal: 'WORDPRESS', durum: DURUM.ONAYLI, secici: 'img',
      oncesi: '<img src="/f.jpg">', sonrasi: '<img src="/f.jpg" alt="A">', onaylayanId: 'u1',
    },
  });
  const r = await makbuzIsle({ tenantId: T, sayfaUrl: SAYFA, sonuclar: [{ id: baskasi.id, sonuc: 'uygulandi' }] });

  assert.equal(r.uygulandi, 0);
  assert.equal(r.bilinmeyen, 1, 'başka kiracının satırı tanınmış gibi işlendi');
  const kayit = await prisma.sayfaDegisikligi.findUnique({ where: { id: baskasi.id } });
  assert.equal(kayit.durum, DURUM.ONAYLI, 'başka kiracının satırı değiştirildi');
});

test('⚠️⚠️ BAŞKA SAYFANIN SATIRI BU SAYFANIN MAKBUZUYLA DEĞİŞMİYOR', async () => {
  const s = await satir({ sayfaUrl: 'https://a.com/baska', sayfaUrlKey: 'a.com/baska' });
  const r = await makbuzIsle({ tenantId: T, sayfaUrl: SAYFA, sonuclar: [{ id: s.id, sonuc: 'uygulandi' }] });
  assert.equal(r.bilinmeyen, 1);
  assert.equal((await prisma.sayfaDegisikligi.findUnique({ where: { id: s.id } })).durum, DURUM.ONAYLI);
});

test('⚠️ adres varyantı aynı sayfa sayılıyor', async () => {
  /* Eklenti `https://www.a.com/urun/` bildirebiliyor; ham metin eşleştirmek
     makbuzu sessizce boşa düşürürdü. */
  const s = await satir();
  const r = await makbuzIsle({ tenantId: T, sayfaUrl: 'https://www.a.com/urun/', sonuclar: [{ id: s.id, sonuc: 'uygulandi' }] });
  assert.equal(r.uygulandi, 1, 'adres varyantında makbuz boşa düştü');
});

/* ───────────────── kapalı sözlük ve sınırlar ───────────────── */

test('⚠️⚠️ TANINMAYAN SONUÇ "UYGULANDI" SAYILMIYOR', async () => {
  const s = await satir();
  const r = await makbuzIsle({
    tenantId: T, sayfaUrl: SAYFA,
    sonuclar: [{ id: s.id, sonuc: 'her-sey-yolunda' }, { id: s.id, sonuc: 'constructor' }],
  });
  assert.equal(r.uygulandi, 0);
  assert.equal(r.bilinmeyen, 2);
  assert.equal((await prisma.sayfaDegisikligi.findUnique({ where: { id: s.id } })).durum, DURUM.ONAYLI);
});

test('⚠️ makbuz boyutu sınırlı', async () => {
  const cok = Array.from({ length: EN_FAZLA_SATIR + 1 }, (_, i) => ({ id: `x${i}`, sonuc: 'uygulandi' }));
  await assert.rejects(() => makbuzIsle({ tenantId: T, sayfaUrl: SAYFA, sonuclar: cok }));
});

test('⚠️ eksik alanlar reddediliyor', async () => {
  await assert.rejects(() => makbuzIsle({ sayfaUrl: SAYFA, sonuclar: [] }));
  await assert.rejects(() => makbuzIsle({ tenantId: T, sayfaUrl: '', sonuclar: [] }));
  await assert.rejects(() => makbuzIsle({ tenantId: T, sayfaUrl: SAYFA, sonuclar: 'liste degil' }));
});

/* ───────────────── eklenti ile sözleşme ───────────────── */

const eklenti = () => readFileSync(path.join(KOK, 'wp-plugin/geo-saas-injector/includes/govde-yazici.php'), 'utf8');

test('⚠️⚠️ EKLENTİNİN ÜRETTİĞİ SEBEP KODLARI SUNUCUNUN SÖZLÜĞÜYLE AYNI', async () => {
  /* Ayrışırsa makbuz sessizce "bilinmeyen" olur ve sebep hiç görünmez: tam
     olarak kapatılmaya çalışılan arıza yeniden doğar. */
  const kod = eklenti();
  const kodlar = new Set([...kod.matchAll(/'sebep' => '([a-z_]+)'/g)].map((m) => m[1]));
  assert.ok(kodlar.size >= 4, `eklentide sebep kodu bulunamadı (${kodlar.size})`);
  for (const k of kodlar) {
    assert.ok(Object.hasOwn(SONUCLAR, k), `eklenti "${k}" üretiyor ama sunucu sözlüğünde yok`);
  }
});

test('⚠️⚠️ MAKBUZ YALNIZ SONUÇ DEĞİŞİNCE GÖNDERİLİYOR', async () => {
  /* Her sayfa görüntülemesinde bildirmek, müşterinin sitesini bizim ağ
     turumuza bağlar ve sunucuya trafiğin tamamı kadar istek gelirdi. */
  const kod = eklenti();
  assert.match(kod, /if \(get_transient\(\$anahtar\) === \$imza\) \{\s*return;/, 'imza kontrolü yok');
  assert.match(kod, /set_transient\(\$anahtar, \$imza/, 'imza kaydedilmiyor');
});

test('⚠️⚠️ MAKBUZ İSTEĞİ SAYFAYI BEKLETMİYOR', async () => {
  /* Makbuz bir raporlama işi; müşterinin sayfası onu beklememeli. */
  const kod = eklenti();
  const bas = kod.indexOf('function okami_govde_makbuz_gonder');
  const govde = kod.slice(bas, kod.indexOf('\n}', kod.indexOf('wp_remote_post', bas)));
  assert.match(govde, /'blocking'\s*=>\s*false/, 'istek engelleyici');
  assert.match(govde, /'timeout'\s*=>\s*[1-5],/, 'zaman aşımı yüksek');
  assert.match(govde, /'redirection'\s*=>\s*0/, 'yönlendirme takip ediliyor; anahtar sızabilir');
  assert.match(govde, /geo_saas_api_url/, 'adres güvenli kurucudan geçmiyor');
});

test('⚠️⚠️ EKLENTİNİN ÇAĞIRDIĞI MAKBUZ ADRESİ SUNUCUDA VAR', async () => {
  const kod = eklenti();
  assert.match(kod, /'\/api\/v1\/edge\/govde\/' \. rawurlencode\(\$s\['tenant_id'\]\) \. '\/makbuz'/,
    'makbuz adresi beklenen biçimde değil');
  const rota = readFileSync(path.join(KOK, 'routes/edge.js'), 'utf8');
  assert.match(rota, /router\.post\('\/govde\/:tenantId\/makbuz'/, 'makbuz ucu bağlı değil');
});
