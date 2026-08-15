/**
 * ÖDEME ONAY SAYFASININ ÇEREZ İSTİSNASI ÜÇ YASAL METİNDE DE YAZILI OLMALI.
 *
 * KRİTİK: TETİKLEYİCİ (08-15 denetimi): `public/tesekkur.html` Google Ads etiketini
 *    RIZADAN BAĞIMSIZ yüklüyor (kullanıcı kararı, 08-14) ve `cerez.js`i bilerek
 *    yüklemiyor. Taahhüt dört yüzeyde güncellendi (bant, tercih paneli,
 *    /cerezler, teşekkür dipnotu) ama iki yasal sayfa sweep dışında kaldı:
 *      · /gizlilik  "rıza vermezseniz etiket hiç yüklenmez" diyordu,
 *      · /kvkk      "tercihinizi belirtmeden ne çerez yazılır ne de Google'a
 *                    herhangi bir istek gönderilir" diyordu.
 *    Kararı olmayan kullanıcı /tesekkur'a düştüğünde consent varsayılanı
 *    `granted` yazılıyor: hem googletagmanager'a istek gidiyor hem `_gcl_au`
 *    yazılabiliyor. Yani iki cümle de gerçeğe aykırıydı.
 *
 * UYARI: BAĞ TEK YÖNLÜ DEĞİL: sayfa bir gün `cerez.js`i yüklemeye başlarsa (yani
 *    istisna kalkarsa) bu test kırmızı verir ve üç metnin yeniden okunmasını
 *    zorlar. İstisnayı sessizce kaldırmak da sessizce eklemek kadar tehlikeli.
 *
 * UYARI: JSX YORUMLARI ÖNCE DÜŞÜLÜYOR: cümleyi yalnız yorumda anlatan bir sayfa
 *    testi geçmemeli (mutasyonla sınandı).
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(fileURLToPath(new URL('../package.json', import.meta.url)));

const TESEKKUR_HTML = readFileSync(path.join(ROOT, 'public', 'tesekkur.html'), 'utf8');
/* UYARI: HTML yorumları düşülüyor: dosya cerez.js'i "bilerek yüklemiyoruz" diye
   ANLATIYOR. Yorumdaki ad, yüklenen betikle karıştırılırsa nöbetçi kendi
   açıklamasına takılır (bu dosyanın ilk sürümü tam olarak buna düştü). */
const TESEKKUR_KOD = TESEKKUR_HTML.replace(/<!--[\s\S]*?-->/g, ' ');

/** Sayfanın KULLANICIYA GÖRÜNEN metni: JSX yorumları ve etiketler düşülüyor. */
function gorunenMetin(...parcalar) {
  return readFileSync(path.join(ROOT, ...parcalar), 'utf8')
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

/* ═════════ 1. ÖNERMENİN KENDİSİ: SAYFA GERÇEKTEN RIZASIZ ÖLÇÜYOR ═════════ */

test('ödeme onay sayfası cerez.js YÜKLEMİYOR ve Google etiketini koşulsuz çağırıyor', () => {
  assert.ok(
    !/cerez\.js/.test(TESEKKUR_KOD),
    'public/tesekkur.html artık cerez.js yüklüyor. Bu, rıza kapısının o sayfada da '
    + 'çalıştığı anlamına gelir; üç yasal metindeki "tek istisna ödeme onay sayfasıdır" '
    + 'cümlesi o zaman YANLIŞ olur. Metinleri ve bu testi birlikte gözden geçir.',
  );
  assert.match(
    TESEKKUR_KOD, /googletagmanager\.com\/gtag\/js/,
    'Sayfa Google etiketini hiç yüklemiyorsa istisna cümlesine de gerek yok; '
    + 'önce sayfanın ne yaptığına karar ver.',
  );
});

/* ═════════ 2. ÜÇ METİN DE İSTİSNAYI TAŞIYOR ═════════ */

for (const [yol, parcalar] of YASAL_SAYFALAR) {
  test(`${yol} metni ödeme onay sayfası istisnasını yazıyor`, () => {
    const metin = gorunenMetin(...parcalar);
    assert.match(
      metin, /ödeme onay sayfas/i,
      `${yol} sayfası rıza taahhüdünü koşulsuz anlatıyor; ödeme onay sayfası istisnası eksik. `
      + 'Kullanıcı /tesekkur adresine düştüğünde bu metin gerçeğe aykırı oluyor.',
    );
    assert.match(
      metin, /rızadan bağımsız/i,
      `${yol} sayfası istisnanın NE OLDUĞUNU söylemiyor (etiket rızadan bağımsız yükleniyor).`,
    );
  });
}

test('istisna cümlesi reklam tercihi kapalıyken ne olduğunu da söylüyor', () => {
  for (const [yol, parcalar] of YASAL_SAYFALAR) {
    const metin = gorunenMetin(...parcalar);
    assert.match(
      metin, /çerezsiz çalışır/i,
      `${yol}: açık RED durumunun karşılığı yazılmamış. Sayfa reddi onurlandırıyor `
      + '(consent denied + ads_data_redaction), metin bunu söylemezse eksik bilgilendirme olur.',
    );
  }
});

/* ═════════ 3. JETON ÜÇÜNCÜ TARAFA SAYFA ADRESİ OLARAK GİTMİYOR ═════════ */

test('jeton adresten Google etiketinden ÖNCE siliniyor', () => {
  const jetonSilme = TESEKKUR_KOD.indexOf('okamiOdemeJetonu');
  const etiket = TESEKKUR_KOD.indexOf('googletagmanager.com/gtag/js');
  const config = TESEKKUR_KOD.indexOf("gtag('config'");
  assert.ok(jetonSilme > -1, 'Jetonu adresten silen blok kaldırılmış.');
  assert.ok(
    jetonSilme < etiket && jetonSilme < config,
    'ÖLÇÜLMÜŞ SIZINTI: gtag config satırı belge ayrıştırılırken koşuyor. Jeton adresten '
    + 'daha önce silinmezse ?jeton=<43 karakter> Google\'a sayfa adresi olarak bildiriliyor.',
  );
  assert.match(
    TESEKKUR_KOD, /history\.replaceState/,
    'Adres temizliği replaceState ile yapılmalı (geçmişe kayıt eklemesin, geri tuşu '
    + 'ödeme sağlayıcısına dönmesin).',
  );
});

test('tesekkur.js jetonu önce değişkenden okuyor, adres yedeği duruyor', () => {
  const betik = readFileSync(path.join(ROOT, 'public', 'tesekkur.js'), 'utf8');
  assert.match(
    betik, /window\.okamiOdemeJetonu/,
    'Sayfa jetonu adresten sildiği için betik onu değişkenden okumalı; yoksa makbuz hiç '
    + 'sorulmaz ve dönüşüm sessizce sıfırlanır.',
  );
  assert.match(
    betik, /URLSearchParams\(location\.search\)/,
    'Adres yedeği kaldırılmış: replaceState desteklemeyen tarayıcıda akış kırılır.',
  );
});
