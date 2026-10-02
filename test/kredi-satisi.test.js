/* ═══════════ EK KREDİ SATIŞI — PLAN SATMAYAN TEK ÇEKİM ═══════════
 *
 * ⚠️⚠️ BU SÜİTİN ASIL İŞİ: kredi satışı PLANA DOKUNMASIN. Kredi paketleri de
 *    `ONE_TIME` ve aynı callback'e düşüyor; ayrım yapılmazsa iki şey olur:
 *      · ₺2.500 ödeyen müşteri PRO kademesine çıkar (`planGranted` yazılırsa),
 *      · ya da callback "paket katalogda yok" diye 409 verir ve para alınmış
 *        olduğu hâlde kredi hiç yüklenmez.
 *    İkisi de bu depoda ölçülmüş sınıflar (sessiz plan genişlemesi ve
 *    "para gidiyor, hiçbir yerde hata görünmüyor").
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  KREDI_PAKETLERI, getKrediPaketi, listKrediPaketleri, getAnyPackage,
  BILLING_PACKAGES, ONE_TIME_PACKAGES,
} from '../config/plans.js';

test('⚠️⚠️ kredi paketi PLAN TAŞIMIYOR (yetki genişlemesi imkânsız)', () => {
  for (const p of Object.values(KREDI_PAKETLERI)) {
    assert.equal(p.plan, undefined,
      `${p.id} bir kademe taşıyor: tek çekim yolu bunu okuyup müşteriyi o kademeye çıkarır`);
    assert.equal(p.limitler, undefined, `${p.id} limit övergüsü taşıyor: paket kısıtı hesabına girer`);
    assert.equal(p.krediPaketi, true, `${p.id} ayrım bayrağını taşımıyor: checkout doğru dala gidemez`);
  }
});

test('⚠️ her kredi paketinin KREDİ MİKTARI ve fiyatı var', () => {
  for (const p of listKrediPaketleri()) {
    assert.ok(Number.isInteger(p.kredi) && p.kredi > 0, `${p.id}: kredi miktarı yok, ödeme alınır kredi yüklenmez`);
    assert.ok(Number.isInteger(p.priceTRY) && p.priceTRY > 0, `${p.id}: fiyat yok`);
  }
});

test('⚠️⚠️ BİRİM FİYAT MERDİVENİ AZALIYOR (büyük paket ucuz kredi)', () => {
  /* Artan bir merdiven müşteriyi küçük paketler almaya iter ve "toplu al,
     ucuza gelsin" vaadi yalan olur. */
  const sirali = listKrediPaketleri().slice().sort((a, b) => a.kredi - b.kredi);
  for (let i = 1; i < sirali.length; i += 1) {
    const onceki = sirali[i - 1].priceTRY / sirali[i - 1].kredi;
    const simdiki = sirali[i].priceTRY / sirali[i].kredi;
    assert.ok(simdiki <= onceki,
      `${sirali[i].id}: kredi başına ${simdiki.toFixed(2)}₺, küçük paket ${onceki.toFixed(2)}₺ `
      + '(büyük paket pahalıya geliyor)');
  }
});

test('⚠️⚠️ EK KREDİ, PAKETE DAHİL KREDİDEN UCUZ DEĞİL', () => {
  /* Ucuz olsaydı müşteri en küçük paketi alıp krediyi tek tek satın alır ve
     pakete dahil kredi anlamsızlaşırdı. */
  const paketBirim = Object.values(BILLING_PACKAGES)
    .filter((p) => p.limitler?.aylikKredi)
    .map((p) => p.priceTRY / p.limitler.aylikKredi);
  const enUcuzPaket = Math.min(...paketBirim);
  for (const k of listKrediPaketleri()) {
    const birim = k.priceTRY / k.kredi;
    assert.ok(birim >= enUcuzPaket,
      `${k.id}: kredi başına ${birim.toFixed(2)}₺, en ucuz paket ${enUcuzPaket.toFixed(2)}₺ `
      + '(ek kredi paket yükseltmenin yerine geçiyor)');
  }
});

test('kredi paketleri birleşik katalogtan ÇÖZÜLÜYOR (makbuzda ad boş kalmasın)', () => {
  for (const id of Object.keys(KREDI_PAKETLERI)) {
    const p = getAnyPackage(id);
    assert.ok(p, `${id} birleşik katalogta yok: ödeme kaydı hangi ürüne ait olduğunu söyleyemez`);
    assert.ok(p.name);
  }
  assert.equal(getKrediPaketi('yok-boyle-bir-sey'), null);
});

test('⚠️ kredi paketleri PLAN kataloglarına SIZMIYOR', () => {
  /* `packages` listesi panelin "plan seç" ekranını besliyor; kredi kartı
     oraya karışsaydı müşteri paket aldığını sanırdı. */
  for (const id of Object.keys(KREDI_PAKETLERI)) {
    assert.ok(!(id in BILLING_PACKAGES), `${id} abonelik kataloğunda`);
    assert.ok(!(id in ONE_TIME_PACKAGES), `${id} tek çekim plan kataloğunda`);
  }
});
