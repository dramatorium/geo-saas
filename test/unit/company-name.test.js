/**
 * `deriveCompanyFromUrl` (services/companyName.js): companyName gönderilmediğinde
 * rapor başlığına yazılan ad. 08-14 denetiminde İKİ kusur ölçüldü ve ikisi de
 * hem controller'daki hem MCP'deki kopyada vardı:
 *   1. `'istanbulticaret'.charAt(0).toUpperCase()` → 'I' (Türkçe'de 'İ' olmalı).
 *   2. `https://blog.acme.com` → 'Blog' (alt alan adı marka sanılıyordu).
 *
 * ⚠️⚠️ İKİNCİ TURDA 2 NUMARANIN DÜZELTMESİ KENDİ REGRESYONUNU ÜRETTİ ve bu dosya
 *    onu görmedi: yalnız listedeki iki soneki (`com.tr`, `co.uk`) deniyordu, oysa
 *    listede OLMAYAN her çok parçalı sonekte soneki marka sanıyorduk
 *    (`acme.co.za` → 'Co', `nhs.gov.uk` → 'Gov'). Aşağıdaki `SONEK_TABLOSU` o
 *    yüzden var: her sonek ailesinden en az bir örnek, ve "eskisinden kötü
 *    olamaz" kuralı ayrı bir testte kilitli.
 *
 * ⚠️ Bu dosya AĞSIZ ve saf: fonksiyon DNS'e/DB'ye dokunmuyor.
 * ⚠️ Türetilen ad JSON-LD Organization'a GİTMEZ (`/api/boost` companyName'i hâlâ
 *    zorunlu tutuyor); etki rapor başlığıyla sınırlı, o yüzden burada tek ölçüt
 *    doğruluk, davranış değişikliği riski değil.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { deriveCompanyFromUrl } from '../../services/companyName.js';

/* host → beklenen marka adı. "Beklenen" = kayıt edilebilir alan adının etiketi,
   yani insanın o adrese bakınca okuduğu marka. */
const SONEK_TABLOSU = [
  // Tek parçalı sonek (temel dava)
  ['acme.com', 'Acme'],
  ['blog.acme.com', 'Acme'],
  ['mail.blog.acme.com', 'Acme'],
  // Bilinen çok parçalı sonekler
  ['lagantyapi.com.tr', 'Lagantyapi'],
  ['shop.acme.com.tr', 'Acme'],
  ['ornek.co.uk', 'Ornek'],
  /* ⚠️ LİSTEDE OLMAYAN çok parçalı sonekler. Denetçinin 08-14 ölçümü tam olarak
     bu sekiz satırdı; ilk düzeltme hepsinde soneki marka sanıyordu. */
  ['acme.co.za', 'Acme'],
  ['acme.co.kr', 'Acme'],
  ['nhs.gov.uk', 'Nhs'],
  ['acme.co.at', 'Acme'],
  ['acme.com.sg', 'Acme'],
  ['acme.com.ar', 'Acme'],
  ['acme.sch.uk', 'Acme'],
  ['acme.com.vn', 'Acme'],
  /* Listede olmayan sonek + alt alan adı: burada NE eski kod ('Blog') NE de ilk
     düzeltme ('Co') doğruyu veriyordu; yalnız geriye yürüyen sürüm veriyor. */
  ['blog.acme.co.za', 'Acme'],
  /* Barındırma/site kurucu sonekleri (PSL private). Bir TR esnafının Shopify
     mağazası ya da GitHub Pages vitrini bu adreslerde oluyor. */
  ['mysite.github.io', 'Mysite'],
  ['acme.myshopify.com', 'Acme'],
  ['kucukisletme.wixsite.com', 'Kucukisletme'],
];

test('sonek tablosu: marka etiketi doğru, sonek etiketi marka sanılmıyor', () => {
  for (const [host, beklenen] of SONEK_TABLOSU) {
    assert.equal(deriveCompanyFromUrl(`https://${host}`), beklenen, `host: ${host}`);
    // `www.` ön eki sonucu değiştirmemeli.
    assert.equal(deriveCompanyFromUrl(`https://www.${host}`), beklenen, `host: www.${host}`);
  }
});

/**
 * ⚠️⚠️ ASIL REGRESYON KİLİDİ. Kural (modül başında da yazılı): sonek listeleri
 * YALNIZ İYİLEŞTİRİR. Bir girdide eski "ilk etiket" davranışı doğruyu veriyorsa
 * yeni kod da doğruyu vermek ZORUNDA. İlk düzeltme tam burada kırılıyordu:
 * `acme.co.za` için eski 'Acme' (doğru), yeni 'Co' (yanlış).
 */
test('hiçbir girdide eski davranıştan (ilk etiket) kötü sonuç vermez', () => {
  // Bu turdan önceki kod (MCP `deriveName`): ilk etiket + düz toUpperCase.
  const eskiDavranis = (u) => {
    try {
      const h = new URL(u).hostname.replace(/^www\./, '');
      const b = h.split('.')[0] || h;
      return b ? b.charAt(0).toUpperCase() + b.slice(1) : 'Site';
    } catch { return 'Site'; }
  };

  let eskininDogruSayisi = 0;
  for (const [host, beklenen] of SONEK_TABLOSU) {
    const url = `https://${host}`;
    if (eskiDavranis(url) !== beklenen) continue;
    eskininDogruSayisi += 1;
    assert.equal(deriveCompanyFromUrl(url), beklenen, `eski kod doğruyu veriyordu, yeni kod bozmamalı: ${host}`);
  }
  // Tablonun bu ölçüte anlamlı bir kesiti olmalı; yoksa test sessizce boşa döner.
  assert.ok(eskininDogruSayisi >= 10, `karşılaştırılan girdi sayısı: ${eskininDogruSayisi}`);
});

test('Türkçe büyük harf YALNIZ .tr host: izmirbeton.com.tr → İzmirbeton', () => {
  assert.equal(deriveCompanyFromUrl('https://www.izmirbeton.com.tr'), 'İzmirbeton');
  assert.equal(deriveCompanyFromUrl('https://istanbulticaret.com.tr'), 'İstanbulticaret');
  assert.equal(deriveCompanyFromUrl('https://izmir.gov.tr'), 'İzmir');
});

test('.tr DIŞINDA düz büyük harf: intel.com → Intel (İntel DEĞİL)', () => {
  /* ⚠️ Koşulsuz `toLocaleUpperCase('tr')` bunları 'İntel'/'İbm' yapıyordu; bu ad
     MCP `geo_audit` yüzeyine de gidiyor ve orası küresel. Gerekçe ve kabul edilen
     bedel services/companyName.js içinde. */
  assert.equal(deriveCompanyFromUrl('https://intel.com'), 'Intel');
  assert.equal(deriveCompanyFromUrl('https://www.ibm.com'), 'Ibm');
  // BİLİNÇLİ BEDEL: .com üzerindeki TR işletmesi düz 'I' alıyor (uzantı tek yerel sinyal).
  assert.equal(deriveCompanyFromUrl('https://istanbulticaret.com'), 'Istanbulticaret');
});

test('sonek etiketi tek başına marka olduğunda eski davranışla aynı kalır', () => {
  /* Solda parça kalmadığında geriye yürüme DURUYOR. 'co.com' gerçek bir kayıt
     kuruluşu ve eski kod da 'Co' veriyordu; burada iyileştirme YOK, kötüleşme de yok. */
  assert.equal(deriveCompanyFromUrl('https://co.com'), 'Co');
  assert.equal(deriveCompanyFromUrl('https://gov.uk'), 'Gov');
});

test('çözülemeyen girdilerde nötr ad döner, FIRLATMAZ (doğrulama işi değil)', () => {
  for (const girdi of ['', 'bu bir url değil', null, undefined, 'https://93.184.216.34', 'https://[::1]/']) {
    assert.equal(deriveCompanyFromUrl(girdi), 'Site', `girdi: ${String(girdi)}`);
  }
  // IDN host punycode gelir ('xn--...'); "Xn--irket-hva" gibi çöp bir marka adı
  // basmak yerine nötr ad. Gerekçe services/companyName.js içinde.
  assert.equal(deriveCompanyFromUrl('https://şirket.com'), 'Site');
});

test('iki yüzey de AYNI kaynağı kullanıyor (kopya kural geri gelmesin)', async () => {
  const fs = await import('node:fs');
  const path = await import('node:path');
  const { fileURLToPath } = await import('node:url');
  const kok = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

  for (const dosya of ['controllers/geoController.js', 'services/mcp/server.js']) {
    const kaynak = fs.readFileSync(path.join(kok, dosya), 'utf8');
    assert.match(kaynak, /companyName\.js/, `${dosya} ortak kuralı import etmeli`);
    /* ⚠️ Asıl regresyon kilidi: iki kopya 08-14'e kadar "yorumla senkron"du ve
       ikisi de aynı iki kusurla yakalandı. Yerel bir kopya geri gelirse burada
       düşsün (host'tan ad türeten satırın imzası: hostname + charAt(0)). */
    assert.doesNotMatch(kaynak, /charAt\(0\)\.toUpperCase\(\)/, `${dosya} içinde yerel kopya kalmamalı`);
  }
});
