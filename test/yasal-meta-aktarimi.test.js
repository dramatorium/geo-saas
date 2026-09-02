/**
 * YASAL METİN ↔ META KANALI BAĞI.
 *
 * ⚠️⚠️ BU TESTİN ÖNERMESİ: kod Meta'ya veri gönderiyorsa, üç yasal metin de
 *    bunu yazmak zorunda. Depoda bu sınıftan hata ALTI KEZ çıktı ve hepsi aynı
 *    biçimde oluştu: etiket eklendi, metin unutuldu, sayfa aylarca yalan
 *    söyledi (08-07 "reklam amacıyla paylaşılmaz", 08-15 "analitik çerez
 *    kullanılmamaktadır", 08-22 "rıza öncesi istek gitmez"). Bağı elle
 *    kurmak yetmiyor, çünkü kodu değiştiren kişi metni görmüyor.
 *
 * ⚠️⚠️ İKİ YÖNLÜ. Yalnız "metin Meta'yı sayıyor mu" diye bakmıyor; metnin
 *    Meta'yı UYGULAMADAN GENİŞ anlatmamasını da kolluyor. En kritik olanı
 *    ödeme onay sayfası istisnası: o istisna YALNIZ Google etiketi için
 *    geçerli, Meta kanalı `/tesekkur`da da rızaya tabi
 *    (`services/attribution/metaCapi.js` -> `rizaVarMi`). Metin bunu
 *    ayırmazsa, kodun yapmadığı bir şeyi vaat etmiş olur.
 *
 * ⚠️ Kapı `metaCapi.js` VARLIĞINA bağlı: modül silinirse bu testler de düşer
 *    ve metinler serbest kalır. Meta'yı kaldırırsan üç metinden de çıkar.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const KOK = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/** Sayfanın KULLANICIYA GÖRÜNEN metni: JSX yorumları ve etiketler düşülüyor. */
function gorunenMetin(...parcalar) {
  return readFileSync(path.join(KOK, ...parcalar), 'utf8')
    .replace(/\{\/\*[\s\S]*?\*\/\}/g, ' ')
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/\{"\s*"\}/g, ' ')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&rsquo;/g, '’')
    .replace(/\s+/g, ' ');
}

const YASAL_SAYFALAR = [
  ['/cerezler', ['landing', 'src', 'app', 'cerezler', 'page.tsx']],
  ['/gizlilik', ['landing', 'src', 'app', 'gizlilik', 'page.tsx']],
  ['/kvkk', ['landing', 'src', 'app', 'kvkk', 'page.tsx']],
];

/* ═════════ ÖNERME: KOD GERÇEKTEN META'YA GÖNDERİYOR ═════════ */

test('Meta kanalı kurulu (bu dosyanın geri kalanının şartı)', () => {
  assert.ok(
    existsSync(path.join(KOK, 'services', 'attribution', 'metaCapi.js')),
    'metaCapi.js yok. Meta kanalını kaldırdıysan üç yasal metinden de Meta paragraflarını çıkar '
    + 've bu dosyayı sil; metin, olmayan bir aktarımı anlatmasın.',
  );
});

/* ═════════ 1. ALICI ADIYLA SAYILIYOR ═════════ */

for (const [yol, parcalar] of YASAL_SAYFALAR) {
  test(`${yol}: Meta alıcı olarak adıyla geçiyor`, () => {
    const metin = gorunenMetin(...parcalar);
    assert.match(
      metin, /Meta/,
      'Alıcı hiç sayılmamış. Tebliğ md.5/ı alıcı grubunun belirtilmesini, md.5/g muğlaklık '
      + 'yasağını istiyor; "iş ortaklarımız" demek yetmez.',
    );
  });
}

test('/kvkk ve /gizlilik alıcının TÜZEL KİŞİ adını yazıyor', () => {
  for (const yol of ['/kvkk', '/gizlilik']) {
    const parcalar = YASAL_SAYFALAR.find(([y]) => y === yol)[1];
    const metin = gorunenMetin(...parcalar);
    assert.match(
      metin, /Facebook|Instagram/,
      `${yol}: hangi hizmet olduğu yazılmamış; okuyucu "Meta" kelimesinden ne olduğunu anlamalı.`,
    );
  }
  assert.match(
    gorunenMetin(...YASAL_SAYFALAR.find(([y]) => y === '/kvkk')[1]),
    /Meta Platforms Ireland Limited/,
    '/kvkk: aktarım maddesinde tüzel kişi adı yok.',
  );
});

/* ═════════ 2. SUNUCU KANALI (ÇEREZDEN AYRI BİR AKTARIM) ═════════ */

for (const [yol, parcalar] of YASAL_SAYFALAR) {
  test(`${yol}: sunucu kanalı (Dönüşüm API'si) anlatılıyor`, () => {
    const metin = gorunenMetin(...parcalar);
    assert.match(
      metin, /sunucu/i,
      'Sunucu kanalı yazılmamış. Tarayıcı pikseli engellense bile sunucumuz aynı olayı Meta\'ya '
      + 'iletiyor; söylenmezse ziyaretçi "engelleyicim var, ölçülmüyorum" sanır ve metin eksik kalır.',
    );
    assert.match(
      metin, /şifrelen/i,
      'E-postanın hash\'lenerek gittiği yazılmamış: aktarılan verinin niteliği açıklanmadan '
      + 'aydınlatma tamamlanmaz.',
    );
  });
}

test('⚠️ metinler hash\'i "anonimleştirme" diye SATMIYOR', () => {
  for (const [yol, parcalar] of YASAL_SAYFALAR) {
    const metin = gorunenMetin(...parcalar);
    assert.equal(
      /anonimle/i.test(metin), false,
      `${yol}: hash "anonimleştirme" gibi anlatılmış. Hash eşleştirmeye yarayan bir TAKMA ADDIR; `
      + 'kişisel veri olmaktan çıkarmaz ve öyle sunmak yanıltıcı beyandır.',
    );
  }
});

/* ═════════ 3. RIZA KAPISI: İSTİSNA META'YI KAPSAMIYOR ═════════ */

test('⚠️⚠️ ödeme onay sayfası istisnasının Meta\'yı KAPSAMADIĞI yazılı', () => {
  /* Kod bunu böyle yapıyor: `metaCapi.rizaVarMi` `/tesekkur` dahil her yerde
     rıza arıyor. Metin genelleştirilirse uygulamadan GENİŞ olur. */
  for (const [yol, parcalar] of YASAL_SAYFALAR) {
    const metin = gorunenMetin(...parcalar);
    assert.match(
      metin, /Meta[^.]{0,120}(tercih|rıza|geçerli değil)/i,
      `${yol}: istisnanın Meta bakımından geçerli olmadığı söylenmemiş.`,
    );
  }
});

test('/cerezler çerez tablosunda _fbp ve _fbc var', () => {
  const ham = readFileSync(path.join(KOK, 'landing', 'src', 'app', 'cerezler', 'page.tsx'), 'utf8');
  for (const ad of ['_fbp', '_fbc']) {
    assert.match(ham, new RegExp(`ad: "${ad}"`), `Çerez tablosunda ${ad} yok; tablo eksik.`);
  }
});

/* ═════════ 4. SON GÜNCELLEME TARİHİ ═════════ */

test('⚠️ üç metnin tarihi Meta eklendiği günde ya da sonrasında', () => {
  const tarihler = readFileSync(path.join(KOK, 'landing', 'src', 'lib', 'sayfa-tarihleri.ts'), 'utf8');
  for (const yol of ['/kvkk', '/gizlilik', '/cerezler']) {
    const m = tarihler.match(new RegExp(`"${yol}": "(\\d{4}-\\d{2}-\\d{2})"`));
    assert.ok(m, `${yol} için tarih satırı yok.`);
    assert.ok(
      m[1] >= '2026-09-02',
      `${yol} tarihi ${m[1]}: metin değişti ama tarih eski kaldı. Yasal metnin tarihi süs değil, `
      + 'hangi tarihli metne rıza verildiğini belirliyor.',
    );
  }
});
