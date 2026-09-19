/**
 * RIZA ÖNCESİ ÜÇÜNCÜ TARAF İSTEĞİ YOK — VE ÜÇ YASAL METİN BUNU SÖYLÜYOR.
 *
 * KRİTİK: BU DOSYA 09-19'DA TERSİNE ÇEVRİLDİ. Eski hâli ödeme onay sayfasının
 *    ÇEREZ İSTİSNASINI sabitliyordu: `public/tesekkur.html` Google Ads etiketini
 *    rızadan bağımsız yüklüyordu (08-14 kullanıcı kararı) ve üç yasal metin bu
 *    istisnayı yazmak ZORUNDAYDI, yoksa yayınlanmış metin yalan olurdu.
 *    İstisna kaldırıldı, nöbetçi de karşı yöne çevrildi.
 *
 * NEDEN KALDIRILDI: etiket yüklenirken googletagmanager.com'a giden istek tek
 *    başına IP, User-Agent ve tam sayfa adresi taşıyor. Bu, rızaya tabi bir
 *    işlemeyi rızadan ÖNCE yapmak demek. KVKK Çerez Rehberi (Yayın No: 69,
 *    Temmuz 2025) rıza gerektiren çerezin YERLEŞTİRİLMEDEN ÖNCE rıza alınmasını
 *    istiyor (s.28-29); Kurul'un 08/08/2024 tarihli 2024/1361 sayılı kararı da
 *    "kesinlikle gerekli olmayan" çerezlerle yapılan işlemenin geçerli açık rıza
 *    olmadan Kanun'un 5'inci maddesindeki hiçbir şarta dayanmadığını söylüyor.
 *    Kendi reklam/analitik ölçümümüz "kesinlikle gerekli" değil.
 *
 * UYARI: SONRADAN KAPATMAK İHLALİ GERİ ALMIYOR. Ayar panelindeki anahtar
 *    kapatıldığında aktarım duruyor, ama rıza alınmadan önce gitmiş istek
 *    gitmiş oluyor. Kapı bu yüzden `consent` sinyalinde DEĞİL, yüklemenin
 *    kendisinde; testler de yüklemeye bakıyor.
 *
 * UYARI: BAĞ ÇİFT YÖNLÜ. Sayfa bir gün etiketi yeniden koşulsuz yüklemeye
 *    başlarsa bu test kırmızı verir ve üç metnin birlikte geri alınmasını
 *    zorlar. İstisnayı sessizce geri getirmek, sessizce kaldırmak kadar
 *    tehlikeli.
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
/* UYARI: HTML yorumları düşülüyor: dosya eski koşulsuz etiketi "kaldırıldı" diye
   ANLATIYOR. Yorumdaki betik adı gerçek betikle karıştırılırsa nöbetçi kendi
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

/* ═════════ 1. ÖNERMENİN KENDİSİ: SAYFA RIZASIZ İSTEK ATMIYOR ═════════ */

test('⚠️⚠️ ödeme onay sayfası Google etiketini KOŞULSUZ yüklemiyor', () => {
  /* Belge ayrıştırılırken inen bir `<script src=googletagmanager...>` etiketi,
     tanımı gereği rızadan önce istek atar. Böyle bir etiket olmamalı. */
  assert.ok(
    !/<script[^>]+src\s*=\s*["'][^"']*googletagmanager\.com/i.test(TESEKKUR_KOD),
    'public/tesekkur.html Google etiketini yeniden KOŞULSUZ yüklüyor. Bu, rıza '
    + 'alınmadan googletagmanager.com\'a IP + User-Agent + sayfa adresi taşıyan bir '
    + 'istek gitmesi demek. Geri almak istiyorsan üç yasal metni de geri al '
    + '(/cerezler, /gizlilik, /kvkk) ve bu testi birlikte gözden geçir.',
  );
});

test('⚠️⚠️ etiket rıza kapısının ARKASINDA yükleniyor (kapı gerçekten var)', () => {
  assert.match(
    TESEKKUR_KOD, /okamiReklamRizasi/,
    'Rıza bayrağı kaybolmuş. Etiket yükleyicisi kararı `okami_cerez` çerezinden '
    + 'okunan bu bayrağa bakmak zorunda.',
  );
  assert.match(
    TESEKKUR_KOD, /if\s*\(\s*!\s*window\.okamiReklamRizasi\s*\)\s*return/,
    'Yükleyicideki erken çıkış kaldırılmış: rıza yokken de gtag/js indirilir.',
  );
  /* Kapı SONRA gelirse hiçbir işe yaramaz: erken çıkış, betiği ekleyen satırdan
     önce olmak zorunda (mutasyonla sınandı). */
  const kapi = TESEKKUR_KOD.indexOf('okamiReklamRizasi) return');
  const yukleme = TESEKKUR_KOD.indexOf('googletagmanager.com/gtag/js');
  assert.ok(kapi > -1 && yukleme > -1 && kapi < yukleme,
    'Rıza kapısı betiği ekleyen satırdan SONRA çalışıyor; bu kapı değil süstür.');
});

/* ═════════ 2. ÜÇ METİN DE "RIZA ÖNCESİ İSTEK YOK" DİYOR ═════════ */

for (const [yol, parcalar] of YASAL_SAYFALAR) {
  test(`${yol} metni "rıza vermezseniz istek gönderilmez" diyor`, () => {
    const metin = gorunenMetin(...parcalar);
    assert.match(
      metin, /hiçbir istek/i,
      `${yol} sayfası rıza öncesi hiçbir istek gitmediğini söylemiyor. Kod bunu `
      + 'yapıyor; metin söylemezse kullanıcı eksik bilgilendirilmiş olur.',
    );
    assert.match(
      metin, /ödeme onay sayfası dâhil/i,
      `${yol} sayfası kuralın ödeme onay sayfasını da kapsadığını söylemiyor. `
      + 'O sayfa 08-14 ile 09-19 arasında istisnaydı; okuyucunun hâlâ istisna '
      + 'olduğunu sanmaması için kapsam açıkça yazılmalı.',
    );
  });

  test(`${yol} metninde ESKİ istisna cümlesi kalmamış`, () => {
    const metin = gorunenMetin(...parcalar);
    assert.ok(
      !/rızadan bağımsız/i.test(metin),
      `${yol} sayfasında "rızadan bağımsız" cümlesi duruyor ama kod artık öyle `
      + 'çalışmıyor. Metin uygulamadan GENİŞ kalırsa yayınlanmış yalan olur.',
    );
    assert.ok(
      !/çerezsiz çalışır/i.test(metin),
      `${yol}: "etiket çerezsiz çalışır" cümlesi advanced kipin kalıntısı. Etiket `
      + 'artık rıza yokken hiç yüklenmiyor, dolayısıyla çerezsiz de çalışmıyor.',
    );
  });
}

/* ═════════ 3. JETON ÜÇÜNCÜ TARAFA SAYFA ADRESİ OLARAK GİTMİYOR ═════════ */

test('jeton adresten Google etiketinden ÖNCE siliniyor', () => {
  const jetonSilme = TESEKKUR_KOD.indexOf('okamiOdemeJetonu');
  const etiket = TESEKKUR_KOD.indexOf('googletagmanager.com/gtag/js');
  const config = TESEKKUR_KOD.indexOf("gtag('config'");
  assert.ok(jetonSilme > -1, 'Jetonu adresten silen blok kaldırılmış.');
  assert.ok(
    jetonSilme < etiket && jetonSilme < config,
    'ÖLÇÜLMÜŞ SIZINTI: rıza varsa gtag config satırı belge ayrıştırılırken koşuyor. '
    + 'Jeton adresten daha önce silinmezse ?jeton=<43 karakter> Google\'a sayfa '
    + 'adresi olarak bildiriliyor.',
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
