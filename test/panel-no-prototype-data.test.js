/**
 * Panel şablonunda KİŞİSEL / MÜŞTERİ verisi bulunmamalı.
 *
 * NEDEN: 2026-08-01'de bu hata iki kez vurdu. Panel şablonu (`renderOverview` içindeki
 * ~1300 satırlık markup) prototipten kopyalanmıştı ve prototipin demo kimliğini de
 * beraberinde getirmişti: "Kadirhan Aydın", "kadirhan@lagantyapi.com", "Merve Yılmaz",
 * "Lagant Dijital" ve 9 yerde gerçek bir müşterinin alan adı.
 *
 * MUTLU YOLDA GÖRÜNMÜYORLARDI — `bindAccount()` ve `.tn-name` doldurucusu gerçek veriyle
 * eziyordu. İki delik vardı:
 *   1. İlk boyamada FLAŞ (şablon senkron basılır, veri async gelir);
 *   2. `/api/auth/me` patlarsa `bindAccount` HİÇ çalışmaz → sahte kimlik KALICI olur.
 * Yani başka bir kullanıcı, yükleme anında ve API hatasında kalıcı olarak bir başkasının
 * adını, e-postasını ve bir müşterinin alan adını görebiliyordu.
 *
 * İlk düzeltme yalnız BİR örneği (hata ekranındaki selamlama) kapattı; sınıf açık kaldı ve
 * ikinci turda hepsi bulundu. Bu test SINIFI kilitler: prototipten yeni bir ekran
 * kopyalandığında demo kimliği sessizce geri gelemez.
 *
 * ⚠️ TUZAK — "Aydın" kara listeye KONMAZ: Türkçe'de "Aydınlatma Metni" (KVKK) ve
 * "Aydınlık tema" olarak geçiyor. Kara liste yalnız TEK ANLAMLI belirteçler içerir.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { panelKaynagi } from './helpers/panelKaynak.js';

const ROOT = path.dirname(fileURLToPath(new URL('../package.json', import.meta.url)));
const APP_JS = panelKaynagi();
/** Yorumlar hariç: kod yorumları bug'ı ANLATABİLİR, kullanıcıya gösterilmez. */
const CODE = APP_JS.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

/**
 * Kullanıcıya GÖRÜNEN metin: JS yorumlarına EK OLARAK `<!-- … -->` HTML
 * yorumları da düşülüyor.
 *
 * ⚠️ NEDEN AYRI BİR SÜRÜM GEREKTİ: panelin markup'ı dev bir şablon dizesi ve
 *    içindeki açıklamalar HTML yorumu biçiminde. Aşağıdaki nöbetçiler tam da
 *    kaldırdığımız uydurma verileri arıyor; o verileri "burada şu vardı, geri
 *    koyma" diye ANLATAN yorumlar taranırsa nöbetçi kendi açıklamasına takılır.
 * ⚠️ Sıra önemli: önce JS yorumları, sonra HTML yorumları.
 */
const GORUNEN = CODE.replace(/<!--[\s\S]*?-->/g, '');

/** Meşru e-postalar: kendi iletişim adresimiz + form placeholder'ları.
 *  ⚠️ BURAYA EKLEMEDEN ÖNCE DÜŞÜN. Bu nöbetçinin işi GERÇEK kişi verisini
 *     yakalamak (`kadirhan@lagantyapi.com` tam olarak böyle sızmıştı, bir
 *     input'un `value`sunda). Listeye yalnız GENERİK, kimseye ait olmayan
 *     placeholder'lar girer; gerçek bir adres eklemek nöbetçiyi işlevsiz
 *     kılar. `adiniz@eposta.com` giriş ekranının placeholder'ı (08-08 login
 *     tasarımıyla geldi) — uydurma alan adı, kimsenin adresi değil. */
const ALLOWED_EMAILS = new Set(['info@okamihub.com', 'ad@sirket.com', 'adiniz@eposta.com']);

/**
 * 2026-08-01'de sızmış ve temizlenmiş kimlikler — regresyon nöbetçisi.
 * Yalnız TEK ANLAMLI belirteçler (bkz. yukarıdaki "Aydın" tuzağı).
 */
const LEAKED_IDENTITIES = ['Kadirhan', 'lagantyapi', 'Lagant Dijital', 'Merve Yılmaz', 'Ahmet Er'];

/**
 * ⚠️⚠️ KENDİ YASAL ADIMIZ İSTİSNA — SİLME, GEVŞETME.
 * 08-08'de bu nöbetçi YANLIŞ ALARM verdi: `Kullanım Şartları` ekranına
 * 6563 s. E-Ticaret Kanunu md.3'ün zorunlu kıldığı künye eklendi
 * ("Hizmet sağlayıcı: Kadirhan Aydın … VKN … Adres …") ve `Kadirhan`
 * belirteci ona takıldı.
 * ⚠️ ÇÖZÜM `Kadirhan`I LİSTEDEN ÇIKARMAK DEĞİLDİ. Asıl sızıntı
 *    `kadirhan@lagantyapi.com` idi; belirteci silseydik o desen geri
 *    gelse nöbetçi susardı. Bunun yerine yalnız TAM yasal ad taranan
 *    metinden düşülüyor — yalın `Kadirhan` (e-posta, müşteri kaydı,
 *    prototip verisi) HÂLÂ yakalanıyor.
 * ⚠️ Yasal ad değişirse (unvan tescili, şirketleşme) burayı da güncelle,
 *    yoksa nöbetçi yine yanlış alarm verir. Tek kaynak:
 *    `landing/src/lib/kunye.ts` → `ad`.
 */
const KENDI_YASAL_AD = 'Kadirhan Aydın';

test('panel şablonunda daha önce sızmış kimlikler geri gelmemiş', () => {
  const taranan = CODE.split(KENDI_YASAL_AD).join('');
  const hits = LEAKED_IDENTITIES.filter((needle) => taranan.includes(needle));
  assert.deepEqual(
    hits,
    [],
    'Prototip kimliği panel şablonuna geri gelmiş. Bunlar GERÇEK kişi/müşteri verisi:\n'
    + 'yükleme anında flaş eder, /api/auth/me patlarsa KALICI görünür.\n'
    + `Bulunanlar: ${JSON.stringify(hits)}`
  );
});

test('şablonda sabit e-posta adresi yok (placeholder ve kendi adresimiz hariç)', () => {
  // `kadirhan@lagantyapi.com` tam olarak böyle gelmişti: bir input'un value'sunda.
  const found = [...new Set(CODE.match(/[a-zA-Z0-9._%-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g) || [])];
  const unexpected = found.filter((e) => !ALLOWED_EMAILS.has(e));
  assert.deepEqual(
    unexpected,
    [],
    'Şablonda beklenmeyen sabit e-posta adresi var. Kullanıcı e-postası JS ile doldurulur\n'
    + '(bindAccount → input[type=email].value); şablona yazılan adres başkasının verisidir.\n'
    + `İzinliler: ${[...ALLOWED_EMAILS].join(', ')}\nBulunanlar: ${JSON.stringify(unexpected)}`
  );
});

/* ⚠️ DESEN 08-14'TE GÜNCELLENDİ: etiketler artık `for` özniteliği taşıyor
   (aşağıdaki erişilebilirlik testi bunu ZORUNLU kılıyor), o yüzden eski
   `<label>` birebir eşleşmesi 0 alan buluyordu ve test "parser bozulmuş"
   diyerek düşüyordu. Öznitelikler yakalanıyor ama görmezden geliniyor;
   test hâlâ SADECE ön-doldurulmuş `value`ları arıyor. */
const SET_FIELD_DESENI = /<div class="set-field"><label[^>]*>([^<]*)<\/label><input class="input"([^>]*)>/g;

test('profil alanları BOŞ gönderilir (JS dolduruyor, şablon ön-doldurmaz)', () => {
  // bindAccount() inputs[0..2]'yi user.name/username ile doldurur; şablonda dolu bir
  // value kalırsa o değer başka kullanıcıya AİT görünür ve yanlışlıkla kaydedilebilir.
  const fields = [...CODE.matchAll(SET_FIELD_DESENI)];
  assert.ok(fields.length >= 4, `beklenenden az .set-field bulundu (${fields.length}) — parser bozulmuş olabilir`);

  /* ⚠️ NÖTR VARSAYILANLAR İSTİSNA, kişi verisi DEĞİL. Bugün tek örnek fatura
     formundaki `country="Turkey"`: iyzico profili ülke istiyor, hedef pazar
     Türkiye ve alan yine düzenlenebilir. Bu nöbetçinin işi BAŞKASININ
     verisini yakalamak (`kadirhan@lagantyapi.com` tam olarak bir `value`da
     sızmıştı); listeye kimseye ait olmayan sabitler girer.
     ⚠️ Buraya bir isim, e-posta, telefon ya da alan adı EKLEME. */
  const NOTR_VARSAYILANLAR = new Set(['Turkey']);
  const prefilled = fields
    .map(([, label, attrs]) => ({ label: label.trim(), value: (attrs.match(/value="([^"]*)"/) || [])[1] }))
    .filter(({ value }) => value != null && value !== '' && !value.includes('${') && !NOTR_VARSAYILANLAR.has(value));

  assert.deepEqual(
    prefilled,
    [],
    'Profil/hesap alanı şablonda ÖN-DOLDURULMUŞ. Boş bırak, JS gerçek kullanıcıyla doldursun.\n'
    + `Dolu gelenler: ${JSON.stringify(prefilled, null, 2)}`
  );
});

/**
 * Panelin form alanları PROGRAMATİK olarak etiketli olmalı.
 *
 * ⚠️⚠️ ÖLÇÜLMÜŞ KUSUR (08-14): paneldeki `<label>`ların HİÇBİRİ `for` taşımıyor
 *    ve hiçbiri input'u sarmalamıyordu. Ekran okuyucu 12 alanı adsız okuyordu
 *    (Ad, Soyad, Kullanıcı adı, Biyografi, E-posta, üç şifre alanı, Marka adı,
 *    Logo, fatura alanları). Yan etkisi görsel kullanıcıya da vardı:
 *    `alanHataMetni` etiketi kaptan okuyor, bulamayınca bütün hatalar genel
 *    "Bu alanı doldurun."a düşüyordu.
 * ⚠️ Bu nöbetçi SINIFI kilitliyor: yeni bir `.set-field` eklenirken `for`
 *    unutulursa test düşer.
 */
test('paneldeki her .set-field etiketi bir alana bağlı (for özniteliği var)', () => {
  const etiketler = [...CODE.matchAll(/<div class="set-field"[^>]*><label([^>]*)>([^<]*)<\/label>/g)];
  assert.ok(etiketler.length >= 8, `beklenenden az .set-field etiketi bulundu (${etiketler.length})`);
  const bagsiz = etiketler
    .filter(([, attrs]) => !/\bfor="/.test(attrs))
    .map(([, , metin]) => metin.trim());
  assert.deepEqual(
    bagsiz,
    [],
    'Etiketi bir alana BAĞLI OLMAYAN .set-field var. `for="alanId"` ekle (ve input\'a aynı id).\n'
    + `Bağsız etiketler: ${JSON.stringify(bagsiz)}`
  );
});

test('tenant rozetleri gerçek bir müşteri alan adıyla değil, nötr metinle gönderilir', () => {
  // `.tn-name` 6 ekranın alt başlığında; JS (satır ~7000) aktif tenant alan adıyla ezer.
  // Şablonda gerçek bir alan adı kalırsa yükleme anında o müşterinin adı flaş eder.
  const badges = [...CODE.matchAll(/<b class="tn-name">([^<]*)<\/b>/g)].map((m) => m[1].trim());
  assert.ok(badges.length > 0, '.tn-name rozeti bulunamadı — şablon değiştiyse testi güncelle');

  const looksLikeDomain = badges.filter((t) => /\.[a-z]{2,}(\.[a-z]{2,})?$/.test(t) && !t.startsWith('ornek'));
  assert.deepEqual(
    looksLikeDomain,
    [],
    'tn-name rozetinde gerçek görünen bir alan adı var; nötr bir metin kullan ("siteniz").\n'
    + `Bulunanlar: ${JSON.stringify(looksLikeDomain)}`
  );
});

/* ═══════════════════════════════════════════════════════════════════════════
   2026-08-14 · SINIFIN İKİNCİ YARISI: UYDURMA MARKA, METRİK, PLAN VE FİYAT

   Yukarıdaki dört nöbetçi yalnız GERÇEK KİŞİ kimliklerini (bir ad, bir
   müşterinin alan adı, bir e-posta) tarıyordu. Sınıf bu yüzden yarı açık
   kaldı: prototipten kopyalanan UYDURMA veriler kara listede değildi ve
   sıfır siteli kullanıcı 9 ekranda onları görüyordu (tarayıcıda ölçüldü):
     · Faturalandırma: "AGENCY · aktif" rozeti, "sonraki yenileme 14 Tem 2026",
       "Plan (PRO, aylık) 2.990 TL · KDV 598 TL" (gerçek katalog
       10.000/15.000/20.000, kullanıcı FREE).
     · Kurulum: "Injector aktif", "JSON-LD enjekte edildi · 2 sa önce".
     · AI Görünürlük: "Hâlâ Kaybedilen Sorgular (4)", "Güven aralığı · n=120".
     · Rakipler / Portföy / SEO: uydurma marka, alan adı ve ölçüm.

   Bu dosyadaki kural tek cümle: SAHTEYİ JS İLE GİZLEME, MARKUP'A HİÇ YAZMA.
   Aşağıdakiler o kuralın makine tarafından denetlenen hâli.
   ⚠️ Tarama `GORUNEN` üzerinde: HTML yorumları da düşülüyor, yoksa "burada şu
      vardı, geri koyma" diyen açıklamalar nöbetçiyi kendi kuyruğuna
      kovalatır.
   ═════════════════════════════════════════════════════════════════════════ */

/**
 * Prototipin uydurma markaları ve alan adları.
 * ⚠️ Bunlar GERÇEK bir müşteriye ait değil ama sahte veri olmaları yeter:
 *    kullanıcı ekranda başkasının rakiplerini ve sitelerini görüyordu.
 * ⚠️ Motor/bot adları (GPTBot, ClaudeBot…) BU LİSTEDE DEĞİL: onlar gerçek
 *    etiketler ve `engineBrand` içinde meşru olarak geçiyor.
 */
const UYDURMA_MARKALAR = [
  'Northwind', 'northwindyapi', 'XYZ Dekorasyon', 'xyzdekor', 'Usta Boya', 'ustaboya',
  'sputnikedu', 'moda-atolye', 'ornek-site.com', 'demoklinik', 'kahve-roastery',
  'koctas', 'armut.com', 'vertexaisearch',
];

test('panel şablonunda uydurma marka / alan adı yok', () => {
  const hits = UYDURMA_MARKALAR.filter((x) => GORUNEN.includes(x));
  assert.deepEqual(
    hits, [],
    'Prototipin uydurma markaları panele geri gelmiş. Sıfır siteli kullanıcı bunları\n'
    + 'GERÇEK verisi sanıyor (bind* çalışmadığı ekranlarda kalıcı olarak görünüyorlar).\n'
    + `Bulunanlar: ${JSON.stringify(hits)}`
  );
});

/**
 * Plan/durum İDDİALARI. Bunlar sayı değil, doğrudan yalan: FREE kullanıcıya
 * "AGENCY planındasın" ya da hiçbir şey kurmamışa "Injector aktif" demek.
 * Doğru kaynak: /billing/status (plan) ve portföy `deployStatus` (kurulum).
 */
const SAHTE_DURUM_IDDIALARI = ['AGENCY · aktif', 'Injector aktif', '3 üye'];

test('panel şablonu plan / kurulum durumu İDDİA etmiyor (JS gerçek durumu yazar)', () => {
  const hits = SAHTE_DURUM_IDDIALARI.filter((x) => GORUNEN.includes(x));
  assert.deepEqual(
    hits, [],
    'Şablon bir plan/kurulum durumunu sabit olarak ilan ediyor. Rozetler nötr başlar,\n'
    + 'bindBilling / bindSetup gerçek durumu yazar (deployDurumu üç durumlu okur).\n'
    + `Bulunanlar: ${JSON.stringify(hits)}`
  );
});

/**
 * ESKİ FİYATLAR: "fiyat sürüklenmesi" bu depoda dört ayrı yerde yakalandı
 * (panel özeti, JSON-LD, llms-full.txt, iyzico planı). Tek kaynak
 * `config/plans.js`; panele rakam yazılmaz.
 */
const ESKI_FIYATLAR = ['2.990', '3.588', '9.990', '₺598'];

test('panel şablonunda sabit fiyat yok (tek kaynak config/plans.js)', () => {
  const hits = ESKI_FIYATLAR.filter((x) => GORUNEN.includes(x));
  assert.deepEqual(
    hits, [],
    'Şablona fiyat yazılmış. Panel fiyatı SUNUCUDAN alır (/billing/status → packages);\n'
    + 'sabit rakam müşteriye gerçeğin dörtte birini gösterebiliyor (08-12 ölçümü).\n'
    + `Bulunanlar: ${JSON.stringify(hits)}`
  );
});

/**
 * Uydurma ÖLÇÜMLER: prototipin ekrana bastığı sayılar. Hepsi tarayıcıda
 * görüldü; hiçbirinin arkasında bir uç yok.
 */
/* ⚠️ "Güven aralığı" TEK BAŞINA KARA LİSTEYE GİRMEZ: hem rehber metninde
   kavramı anlatıyor hem de gerçek `confidence` verisinden hesaplanıp
   basılıyor. Prototipin sahte olan kısmı SAYIYDI (n=120), o yüzden yalnız
   sayı aranıyor. Nöbetçiyi geniş tutmak onu işlevsiz kılar. */
const UYDURMA_OLCUMLER = [
  'LCP 3.4s', '42/42', '3 kırık link', 'n=120',
  '12 önde', '8 geride', '14 geride', '5 promptta seni geçiyor',
  '18 boşluk domaini', '93× alıntı', '40 çekim', '17 ziyaret',
];

test('panel şablonunda uydurma ölçüm/sayı yok', () => {
  const hits = UYDURMA_OLCUMLER.filter((x) => GORUNEN.includes(x));
  assert.deepEqual(
    hits, [],
    'Şablonda arkasında ölçüm olmayan bir sayı var. Boş-durumda tire bas,\n'
    + 'gerçek değeri bind* yazsın; olmayan bir ölçümü ilan etme.\n'
    + `Bulunanlar: ${JSON.stringify(hits)}`
  );
});

test('panel şablonunda sabit tarih / "N sa önce" damgası yok', () => {
  // Tarihler dateTR() ile basılır; şablondaki sabit tarih prototip verisidir.
  const tarihler = [...GORUNEN.matchAll(/\b\d{1,2}\s(?:Oca|Şub|Mar|Nis|May|Haz|Tem|Ağu|Eyl|Eki|Kas|Ara)(?:\s20\d\d)?\b/g)].map((m) => m[0]);
  const bagilZaman = [...GORUNEN.matchAll(/>\s*\d+\s(?:sa|gün|dk)\s?önce/g)].map((m) => m[0].trim());
  const hits = [...new Set([...tarihler, ...bagilZaman])];
  assert.deepEqual(
    hits, [],
    'Şablonda sabit bir tarih/zaman damgası var; gerçek zaman dateTR/timeAgo ile yazılır.\n'
    + `Bulunanlar: ${JSON.stringify(hits)}`
  );
});

test('prototip sayaç özniteliği (data-to) şablonda kalmamış', () => {
  /* `data-to` prototipin sayaç animasyonundan kalma bir öznitelikti ve o
     animasyon panele HİÇ porte edilmedi; yani tek işlevi şablonda sahte bir
     başlangıç değeri taşımaktı (data-to="24" → "Taranan Prompt: 24"). */
  const hits = [...GORUNEN.matchAll(/data-to="[^"]*"/g)].map((m) => m[0]);
  assert.deepEqual(
    hits, [],
    'data-to özniteliği geri gelmiş: okuyan kod yok, tek etkisi sahte bir sayı göstermek.\n'
    + `Bulunanlar: ${JSON.stringify(hits)}`
  );
});

test('boş-durum dalı bağlayıcıları GERÇEKTEN çağırıyor (temizliğin ikinci yarısı)', () => {
  /* ⚠️ Markup'ı temizlemek tek başına yetmez: bağlayıcı koşmazsa ekranlar
     "Yükleniyor…" satırında donar ve kullanıcı yine dürüst bir boş-durum
     görmez. 08-14'e kadar bu dal doğrudan `return` ediyordu, yani 11 bind'in
     hiçbiri çalışmıyordu. */
  const bas = CODE.indexOf('if (!tenants.length){');
  const son = CODE.indexOf('const primary = (selectedTenantId');
  assert.ok(bas !== -1 && son > bas, 'boş-durum dalı bulunamadı; yeniden yazıldıysa testi güncelle');
  const dal = CODE.slice(bas, son);
  for (const ad of ['bindAccount', 'bindBilling', 'bindVisibility', 'bindPortfolio', 'bindSetup', 'bindCompetitors']) {
    assert.ok(dal.includes(ad), `boş-durum dalı ${ad} çağırmıyor; o ekran yarım kalır.`);
  }
});

/* ═══════════════════════════════════════════════════════════════════════════
   2026-08-14 · DENETİM TURU: "VERİ YOKLUĞUNU ÖLÇÜM GİBİ SUNMA" KURALININ
   PANEL DIŞINDAKİ DÖRT İHLALİ

   Bu dosyanın kuralı "sahteyi markup'a yazma" diye başlamıştı; denetim aynı
   sınıfın dört ihlalini daha buldu ve hepsi MARKUP'TA DEĞİL, JS'te:
     · ödeme oturumu açılmasını "ödendi" saymak (kartı reddedilen kullanıcıya
       adım çubuğunda 'Ödeme ✓');
     · portföy ucu patlayınca 13 kabı yarım bırakmak ("Yükleniyor…"da donmuş
       5 tablo, 8 boş alt-sekme);
     · ikinci site eklendiğinde kurulum izleyicisini hiç okumamak;
     · ölçüm yokken "Marka %0 · Rakip %0" basmak.
   Nöbetçiler bu yüzden burada duruyor: sınıf aynı, yüzey farklı.
   ═════════════════════════════════════════════════════════════════════════ */

/* ⚠️ Yorumlar düşülüyor: bu turun düzeltmeleri "eskiden şu yazıyordu" diye
   ANLATILIYOR da, yani ham dosyada aranan cümleler yorumlarda da geçiyor.
   Nöbetçi yorumlara takılırsa kendi açıklamasını hata sanar. */
const ODEME_JS = readFileSync(path.join(ROOT, 'public', 'odeme.js'), 'utf8')
  .replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

/** Dengeli süslü parantezle bir bloğun gövdesi (ilk `{`ten eşine kadar). */
function blokGovdesi(kaynak, imza) {
  const at = kaynak.indexOf(imza);
  assert.notEqual(at, -1, `blok bulunamadı: ${imza}`);
  let i = kaynak.indexOf('{', at) + 1;
  const bas = i;
  let derinlik = 1;
  while (i < kaynak.length && derinlik > 0) {
    if (kaynak[i] === '{') derinlik += 1;
    else if (kaynak[i] === '}') derinlik -= 1;
    i += 1;
  }
  return kaynak.slice(bas, i - 1);
}

test('ödeme dönüşü "ödendi" hükmünü SUNUCUDAN alıyor (işaretin varlığı yetmiyor)', () => {
  /* ⚠️ ÖLÇÜLEN KUSUR: `route()` dönüş işaretini görünce doğrudan
     `renderSignupOnboarding({odendi:true})` çağırıyordu. İşaret ise checkout
     OTURUMU açılınca bırakılıyor (odeme.js oturumAcildi), yani kartı
     reddedilen kullanıcı da 'Ödeme ✓' görüyordu. */
  const route = blokGovdesi(CODE, 'function route()');
  const isaretAt = route.indexOf('odemeDonusIsareti()');
  assert.notEqual(isaretAt, -1, 'route() dönüş işaretini okumuyor');
  const sonrasi = route.slice(isaretAt, isaretAt + 400);
  assert.ok(
    !/odendi:\s*true/.test(sonrasi),
    'route() dönüş işaretini görür görmez odendi:true veriyor. Ödeme oturumu açılmış olmak\n'
    + 'ödeme alınmış olmak DEĞİL; hüküm odemeDonusunuIsle içinde sunucu gerçeğine bağlanmalı.'
  );
  const karar = blokGovdesi(CODE, 'function odemeDonusunuIsle(');
  assert.match(karar, /odemeSonucParametresi\(\)/, 'sunucunun ?status parametresi okunmuyor');
  assert.match(karar, /billingDurumunuGetir\(true\)/, 'abonelik durumu doğrulanmıyor');
  assert.match(karar, /abonelikAktifMi\(/, 'abonelik kaydı kontrol edilmiyor');
  // `success` dışındaki hiçbir durum tek başına tik vermemeli.
  const hizli = karar.slice(karar.indexOf("sonuc === 'success'"), karar.indexOf("sonuc === 'success'") + 120);
  assert.match(hizli, /odendi:\s*true/, "?status=success hızlı yolu kalkmış");
});

test('abonelikAktifMi veri yokluğunu "ödendi" saymıyor', () => {
  const govde = blokGovdesi(CODE, 'function abonelikAktifMi(');
  assert.match(govde, /if\s*\(!durum\)\s*return false/, 'yanıt yokken false dönmüyor');
  assert.match(govde, /ACTIVE/, 'abonelik durumu okunmuyor');
});

test('portföy HATA dalı ekranları yarım bırakmıyor (13 kap dolduruluyor)', () => {
  /* ⚠️ Bu dal boş-durum bağlayıcılarını çağırAMAZ: onlar "Henüz siten yok"
     diyor ve portföy gelmediğinde bunun doğru olup olmadığını bilmiyoruz.
     Onun yerine dürüst "Veriler alınamadı" basılıyor. */
  const hataDali = blokGovdesi(CODE, 'if (portfolioFailed){');
  assert.match(hataDali, /ekranlariHataylaDoldur\(/, 'hata dalı ekranları doldurmuyor');
  const doldur = blokGovdesi(CODE, 'function ekranlariHataylaDoldur(');
  const kaplar = ['pfRows', 'compBeat', 'seoSerp', 'contentOpps', 'contentDrafts',
    'visLost', 'visTasks', 'visSources', 'visQuality', 'visFunnel', 'visTraffic',
    'seoOtorite', 'contentBoost'];
  const eksik = kaplar.filter((id) => !doldur.includes(id));
  assert.deepEqual(eksik, [], `hata dalında dokunulmayan kap(lar) kalıyor: ${JSON.stringify(eksik)}`);
  /* ⚠️ "Tekrar dene" çıkışı artık ORTAK çiziciye taşındı (aynı görünümü
     insights hata dolgusu da kullanıyor); nöbetçi onu takip ediyor. */
  assert.match(
    blokGovdesi(CODE, 'function hataKaplariniDoldur('), /hata-tekrar/,
    'hata durumunda tekrar-dene çıkışı yok (ölü ekran)'
  );
});

test('hata dalı hero aksiyonlarını TOPLU gizliyor (tekil querySelector değil)', () => {
  const hataDali = blokGovdesi(CODE, 'if (portfolioFailed){');
  assert.match(
    hataDali, /querySelectorAll\('\.greet-actions'\)/,
    'hata dalı yalnız ilk .greet-actions kümesini gizliyor; diğer ekranların ölü düğmeleri açık kalır.'
  );
});

test('kurulum izleyicisi DOLU dalda da işleniyor (ikinci site kayıp olmasın)', () => {
  /* ⚠️ `renderAddTenant()` (Portföy → "Yeni tenant") aynı sihirbazı kullanıyor
     ve 202 dönüyor; izleyici yalnız boş dalda okunursa ikinci site listeye
     hiç düşmüyor. */
  const cagrilar = [...CODE.matchAll(/kurulumIzleyicisiniIsle\(/g)].length;
  assert.ok(
    cagrilar >= 3,
    `kurulumIzleyicisiniIsle tanım + 2 çağrı beklenir, bulunan: ${cagrilar}. `
    + 'Dolu dal çağrısı kaldırıldıysa ikinci site kendiliğinden gelmez.'
  );
  assert.match(CODE, /kurulumIzleyicisiniIsle\(root,\s*byId,\s*\{\s*tenants:/, 'dolu dal çağrısı yok');
});

/**
 * Yeni panelin tamamı: `wireOverviewData` tanımından dosyanın sonuna kadar.
 * ⚠️ Ortak yardımcılar (`olculduMu`, `yuzdeYazi`) bu sınırın ÜSTÜNDE tanımlı,
 *    yani kendi gövdeleri taramaya girmiyor; aranan şey onların KULLANIMI.
 */
const YENI_PANEL = CODE.slice(CODE.indexOf('async function wireOverviewData'));

/** Verilen imzayı içeren TEK satır (tek satıra yazılmış atamaları sınamak için). */
function satirIceren(kaynak, imza) {
  const at = kaynak.indexOf(imza);
  assert.notEqual(at, -1, `satır bulunamadı: ${imza}`);
  const bas = kaynak.lastIndexOf('\n', at) + 1;
  const son = kaynak.indexOf('\n', at);
  return kaynak.slice(bas, son === -1 ? kaynak.length : son);
}

/* ═══════════════════════════════════════════════════════════════════════════
   2026-08-14 · ÜÇÜNCÜ TUR: "%0" SINIFI TEK EKRANDA DEĞİL, DÖRT YÜZEYDE

   İlk düzeltme yalnız `bindVisibility`i kapatmıştı ve NÖBETÇİ DE yalnız o
   fonksiyonun gövdesine bakıyordu; sınıf bu yüzden açık kaldı:
     · bindCompetitors → Pazar Payı kartında "Siz %0" (sıfır siteli kullanıcı
       boş dalda `bindCompetitors(root, null)` ile buraya düşüyor);
     · Genel Bakış SoV → clientScore null iken tenant skoruna düşüp "%0";
     · Genel Bakış HALKASI → `Number(primary.score)||0`, canlı tarayıcıda
       ölçüldü: halka "%0" derken komşu KPI'ların hepsi dürüstçe tire.
   Nöbetçi artık `wireOverviewData` sonrası TÜM bölgeye bakıyor.
   ═════════════════════════════════════════════════════════════════════════ */

test('ölçüm yokken hiçbir yüzey skoru sıfıra düşürmüyor (ortak kapı: olculduMu)', () => {
  const tanim = blokGovdesi(CODE, 'function olculduMu(');
  assert.match(
    tanim, /typeof ins\.clientScore === 'number'/,
    'olculduMu artık "sayı mı" diye bakmıyor; sunucu ölçüm yokken null gönderiyor.'
  );

  // `||0` deseni: `Number(ins && ins.clientScore)||0`, `ins.clientScore || 0` …
  const sifirlayan = [...YENI_PANEL.matchAll(/[^\n]*clientScore[^\n]*?\|\|\s*0[^\n]*/g)].map((m) => m[0].trim());
  assert.deepEqual(
    sifirlayan, [],
    'clientScore yine `||0` ile sıfıra düşürülüyor: hiç ölçülmemiş kullanıcıya "%0" denir.\n'
    + `Bulunan satır(lar): ${JSON.stringify(sifirlayan, null, 2)}`
  );

  // Üç yüzeyin üçü de ortak kapıdan geçmeli (biri düzelip diğeri yalan söylemesin).
  for (const [ad, imza] of [['Görünürlük', 'function bindVisibility('], ['Rakipler', 'function bindCompetitors(']]) {
    assert.match(
      blokGovdesi(CODE, imza), /olculduMu\(/,
      `${ad} ekranı ortak "ölçüldü mü" kapısını kullanmıyor; kendi kontrolü sessizce ayrışır.`
    );
  }
  const sovBlok = YENI_PANEL.slice(YENI_PANEL.indexOf("const sov = byId('sovBody')"), YENI_PANEL.indexOf("} else if (sovCard)"));
  assert.match(
    sovBlok, /olculduMu\(/,
    'Genel Bakış SoV kartı ölçüm kontrolü yapmıyor; clientScore null iken "Siz %0" satırı çizilir.'
  );
  /* ⚠️ İKİNCİ YARISI: kapı açılsa bile KENDİ SATIRIMIZ koşulsuz çiziliyorsa
     ekrana "Siz %null" düşer. Satırın kendisi de ölçüme bağlı olmalı.
     (İlk sürüm yalnız `||0` desenine bakıyordu ve bu mutasyonu kaçırıyordu.) */
  for (const [ad, kaynak] of [['Rakipler', blokGovdesi(CODE, 'function bindCompetitors(')], ['Genel Bakış SoV', sovBlok]]) {
    assert.match(
      satirIceren(kaynak, 'you:true'), /olcum\s*\?/,
      `${ad}: kendi satırımız koşulsuz çiziliyor; ölçüm yokken skor yerine boş değer basılır.`
    );
  }
});

test('Görünürlük halkası ölçüm yokken "%0" değil tire gösteriyor', () => {
  /* ⚠️ CANLI TARAYICIDA ÖLÇÜLDÜ (sitesi olan, taraması tamamlanmamış kullanıcı):
     halkaSkoru "%0" · buDonem "%0" · gecenDonem "—" · kpiGap "—". Yani aynı
     ekranda diğer kartlar dürüstçe tire derken halka sıfır iddia ediyordu.
     Sebep: sunucu `score: null` gönderiyor, `Number(null)||0` onu 0 yapıyordu. */
  const yasak = [...YENI_PANEL.matchAll(/Number\(primary\.score\)\s*\|\|\s*0/g)].map((m) => m[0]);
  assert.deepEqual(yasak, [], 'primary.score yine `||0` ile sıfıra düşürülüyor.');

  assert.match(
    satirIceren(YENI_PANEL, "byId('tnScore')"), /yuzdeYazi\(/,
    'Halka skoru doğrudan yazılıyor; ölçüm yoksa "%0" çıkar. yuzdeYazi() kullan.'
  );
  assert.match(
    satirIceren(YENI_PANEL, "setTxt('gCur'"), /yuzdeYazi\(/,
    '"Bu dönem" satırı doğrudan yazılıyor; ölçüm yoksa "%0" çıkar.'
  );
  assert.match(
    satirIceren(YENI_PANEL, "byId('gaugeArc')"), /score\s*===\s*null/,
    'Yay ölçüm yokken de çiziliyor; dolu bir halka "ölçtük ve sıfır çıktı" demektir.'
  );
  assert.match(
    blokGovdesi(CODE, 'function yuzdeYazi('), /'—'/,
    'yuzdeYazi sayı olmayan değerde tire dönmüyor.'
  );
});

test('ödeme sayfası damgalı anahtarla kendiliğinden yeni checkout atmıyor', () => {
  /* ⚠️ ÖLÇÜLEN KUSUR: başarılı ödemeden sonra GERİ tuşu → anahtar 45 dk
     yaşadığı için yeni checkout isteği → sunucu 409 → ekran "Kartından para
     çekilmedi." Parası çekilmiş kullanıcıya söylenen bu cümle yalandı. */
  const basla = blokGovdesi(ODEME_JS, 'async function basla()');
  assert.match(basla, /istek\.kullanildi && !yenidenIzinli/, 'damgalı anahtar kontrolü yok');
  assert.match(basla, /tekrarIstendiMi\(\)/, '"Tekrar dene" istisnası yok');
  assert.match(basla, /yedekTurMu\(\)/, 'kip yedeği istisnası yok (yedek yol ölür)');
  const oturum = blokGovdesi(ODEME_JS, 'function oturumAcildi(');
  assert.match(oturum, /kullanildi = true/, 'checkout oturumu açılınca anahtar damgalanmıyor');
  /* ⚠️ Anahtar adı ARTIK SABİTTE (`DONUS_ANAHTARI`): vazgeçme yolu aynı anahtarı
     SİLİYOR ve iki yerde ayrı dize tutmak o ikiliyi sessizce ayırırdı. Bu yüzden
     iddia ham dizeyi değil, aynı sabitin kullanıldığını arıyor. */
  assert.match(ODEME_JS, /const DONUS_ANAHTARI = 'okami:odeme-donus';/, 'dönüş işareti anahtarı tanımlı değil');
  assert.match(oturum, /localStorage\.setItem\(DONUS_ANAHTARI/, 'dönüş işareti anahtarla birlikte yönetilmiyor');
  assert.match(
    blokGovdesi(ODEME_JS, 'function donusIzleriniBirak('),
    /localStorage\.removeItem\(DONUS_ANAHTARI\)/,
    'vazgeçme yolu aynı işareti silmiyor: panel vazgeçen kullanıcıya "ödemen doğrulanmadı" der',
  );
});

test('ödeme hatası 409 dalında "para çekilmedi" demiyor', () => {
  const govde = blokGovdesi(ODEME_JS, 'function hataGoster(');
  assert.match(govde, /durum === 409/, '409 ayrı ele alınmıyor');
  const CUMLE = 'Kartından para çekilmedi.';
  /* ⚠️ NÖBETÇİ MUTASYONLA SINANDI: cümleyi koşulsuz hâle getirmek (ternary'yi
     düz atamaya çevirmek) bu testi KIRIYOR. İlk sürüm yalnız "abonelikVar
     cümleden önce geçiyor mu" diye bakıyordu ve mutasyonu kaçırıyordu, çünkü
     `const abonelikVar = durum === 409;` satırı yukarıda duruyor. Şimdi
     cümlenin BULUNDUĞU İFADE'ye bakılıyor.
     ⚠️ SAYIYA BAKMAK BIRAKILDI (08-14, ikinci tur). Test "cümle dosyada tam bir
        kez geçsin" diyordu; 400 dalı eklenince (aynı ternary'nin başka bir
        kolunda, yine koşullu) YANLIŞ ALARM verdi. Doğru kural sayı değil KOŞUL:
        cümlenin geçtiği HER ifade bir durum ayrımına dayanmak zorunda. Bu hâli
        eskisinden dar, çünkü tek bir örneği değil hepsini denetliyor. */
  const KOSUL = /abonelikVar|veriHatasi/;
  let at = govde.indexOf(CUMLE);
  let bulunan = 0;
  while (at !== -1) {
    bulunan += 1;
    const ifadeBas = Math.max(govde.lastIndexOf(';', at), govde.lastIndexOf('{', at)) + 1;
    const ifadeSon = govde.indexOf(';', at);
    const ifade = govde.slice(ifadeBas, ifadeSon === -1 ? govde.length : ifadeSon);
    assert.match(
      ifade, KOSUL,
      'cümle koşulsuz basılıyor: ödemesi geçmiş kullanıcıya "para çekilmedi" denir.\n'
      + `Bulunan ifade: ${ifade.trim()}`
    );
    at = govde.indexOf(CUMLE, at + 1);
  }
  assert.ok(bulunan >= 1, 'cümle hiç bulunamadı; metin değiştiyse nöbetçi de güncellenmeli');
  // Fonksiyonun DIŞINDA hiç geçmemeli: orada koşulu denetleyemeyiz.
  const disarida = (ODEME_JS.split(govde).join('').match(/Kartından para çekilmedi\./g) || []).length;
  assert.equal(disarida, 0, 'cümle hataGoster dışında da basılıyor; koşulsuz bir yol olabilir');
});

test('plan rozeti veri yokluğunda FREE demiyor', () => {
  /* ⚠️ `/billing/status` bir an patlarsa PRO müşteriye "FREE" yazıyordu;
     veri yokluğu ölçüm değil. */
  const govde = blokGovdesi(CODE, 'async function bindBilling(');
  assert.ok(
    !/esc\(curPlan\s*\|\|\s*'FREE'\)/.test(govde),
    'plan rozeti yanıt gelmeden FREE ilan ediyor; bilinmiyorsa tire basılmalı.'
  );
  assert.match(govde, /statusHatasi/, 'billing hatası yutuluyor; "Bazı bölümler yüklenemedi" bandı çıkmaz.');
});

test('dağıtım durumu üç durumlu okunuyor (deployNeeded boolean\'ına geri dönülmemiş)', () => {
  /* ⚠️ ÖLÇÜLMÜŞ HATA: `deployNeeded:false` "hiç varlık yok" durumunda da geliyor
     (`status:'no_assets'`), panel bunu "Canlı" okuyordu; hiçbir şey kurmamış
     FREE kullanıcıya "Injector kanalı: Kurulu · canlı" deniyordu. Üç yüzey de
     `deployDurumu()` yardımcısını paylaşmak zorunda. */
  assert.match(CODE, /function deployDurumu\(/, 'deployDurumu yardımcısı yok');
  assert.match(CODE, /no_assets/, 'deployStatus dizesi tüketilmiyor');
  /* ⚠️ TARAMA YALNIZ YENİ PANELDE. `deployNeeded` eski (artık çağrılmayan)
     dashboard ekranında da geçiyor (`portfolioCard`, `loadTenants` özeti);
     orası bu turun konusu değil ve düzeltilirse ayrı bir iş. Sınır:
     `wireOverviewData` tanımından dosyanın sonuna kadar; üç yüzeyin üçü de
     (Genel Bakış · Portföy · Kurulum) o bölgede.
     ⚠️ `deployDurumu`nun KENDİ gövdesi düşülüyor: boolean'a geri düşen
     yedek yol orada bilerek duruyor (eski kayıtlarda alan olmayabilir). */
  const yeniPanel = CODE.slice(CODE.indexOf('async function wireOverviewData'));
  const yardimciBas = yeniPanel.indexOf('function deployDurumu(');
  const yardimciSon = yeniPanel.indexOf('function emptyVis(', yardimciBas);
  const taranan = yeniPanel.slice(0, yardimciBas) + yeniPanel.slice(yardimciSon);
  const kotu = [...taranan.matchAll(/[!]?\w+\.deployNeeded/g)].map((m) => m[0]);
  assert.deepEqual(
    kotu, [],
    'Yeni panelde bir yüzey yine boolean deployNeeded üzerinden karar veriyor;\n'
    + 'deployDurumu() kullan (üç durumlu okuma, gerekçe yardımcının başında).\n'
    + `Bulunanlar: ${JSON.stringify(kotu)}`
  );
  assert.ok(
    (CODE.match(/deployDurumu\(/g) || []).length >= 4,
    'deployDurumu üç yüzeyin üçünde de çağrılmalı (tanım + 3 çağrı = 4).'
  );
});

/* ═══════════════════════════════════════════════════════════════════════════
   2026-08-14 · ÜÇÜNCÜ TUR: HATA DALLARININ GERİ KALANI

   Denetim, ikinci turda kapatılan dört kusurun hepsinin YARIM kapandığını
   ölçtü. Ortak desen: bir dal düzeltilirken KARDEŞ dal atlanmış.
     · hata dolgusu yalnız PORTFÖY ucu için koşuyordu (insights ucu patlarsa
       5 ekran "hiç taranmamış" gibi görünüyordu);
     · bantların üçü de yalnız Genel Bakış'ta çiziliyordu;
     · bindSeo eşiği 5/5'ti (tek uç patlayınca kullanıcıya kotasını yakan bir
       düğme öneriliyordu);
     · faturalandırma rozeti tireye çekilmişken ÖZET hâlâ ₺0 basıyordu.
   ═════════════════════════════════════════════════════════════════════════ */

test('insights ucu patlarsa o uca bağlı ekranlar "henüz yok" demiyor', () => {
  /* ⚠️ ÖLÇÜLEN CÜMLELER (ins=null ile koşan bağlayıcılar): "Henüz ölçüm yok",
     "Karşılaştırma ilk tam taramadan sonra görünür", "Tam tarama sonrası
     içerik fırsatları burada listelenir", "Aksiyonlar ilk tam taramadan sonra
     burada listelenir". Dördü de ÖLÇÜLMÜŞ tenant'a söyleniyordu. */
  const dal = YENI_PANEL.slice(YENI_PANEL.indexOf('if (insFailed){'), YENI_PANEL.indexOf('kurulumIzleyicisiniIsle(root, byId, {'));
  assert.ok(dal.length > 0, 'insFailed dalı bulunamadı; yeniden yazıldıysa testi güncelle');
  assert.match(
    dal, /gorunurlukEkranlariniHataylaDoldur\(/,
    'insights hata dalı ekranları dürüst hâle getirmiyor: bağlayıcılar "henüz ölçüm yok" basar,\n'
    + 'oysa ölçüm olabilir de olmayabilir de; bilmiyoruz.'
  );
  const doldur = blokGovdesi(CODE, 'function gorunurlukEkranlariniHataylaDoldur(');
  const kaplar = ['compCards', 'compSov', 'compBeat', 'visLost', 'visTasks', 'visMotorSov',
    'visTlNotes', 'ovActList', 'actOpen', 'actDone', 'contentOpps', 'contentDrafts'];
  const eksik = kaplar.filter((id) => !doldur.includes(id));
  assert.deepEqual(eksik, [], `insights hata dolgusunda atlanan kap(lar): ${JSON.stringify(eksik)}`);
  /* ⚠️ SEO / boost geçmişi / AI trafiği bilerek DIŞARIDA: ayrı uçlardan
     geliyorlar, "alınamadı" demek çalışan bir bölümü bozuk göstermek olurdu. */
  const olmamali = ['seoBento', 'seoSerp', 'seoOtorite', 'contentBoost', 'visTraffic'];
  const fazla = olmamali.filter((id) => doldur.includes(id));
  assert.deepEqual(fazla, [], `insights hata dolgusu başka ucun bölümünü de bozuyor: ${JSON.stringify(fazla)}`);
});

test('üç arıza bandı da ekran-bağımsız şeritte (yalnız Genel Bakış değil)', () => {
  /* ⚠️ ÖLÇÜLEN KUSUR: #insErr ve #bindErr `#fullView` içine, #kurulumBandi da
     aynı yere çiziliyordu; o kap `section[data-screen="overview"]` altında.
     Kullanıcı Görünürlük ekranına geçince hiçbir arıza işareti kalmıyordu. */
  const serit = blokGovdesi(CODE, 'function bantSeridi(');
  assert.match(serit, /#screens/, 'şerit #screens altına kurulmuyor; ekran değişince kaybolur');
  assert.match(serit, /panelBantlari/, 'şeridin kimliği yok');
  assert.match(
    blokGovdesi(CODE, 'function bindBandiBas('), /bantSeridi\(/,
    '"Bazı bölümler yüklenemedi" bandı şeridi kullanmıyor.'
  );
  const insDali = YENI_PANEL.slice(YENI_PANEL.indexOf('if (insFailed){'), YENI_PANEL.indexOf('kurulumIzleyicisiniIsle(root, byId, {'));
  assert.match(insDali, /bantSeridi\(/, '"Görünürlük verileri yüklenemedi" bandı şeridi kullanmıyor.');
  assert.match(
    blokGovdesi(CODE, 'function kurulumIzleyicisiniIsle('), /bantSeridi\(/,
    'Kurulum bandı şeridi kullanmıyor.'
  );
});

test('band ham bağlayıcı anahtarı yerine ekran adı gösteriyor', () => {
  const govde = blokGovdesi(CODE, 'function bindBandiBas(');
  assert.match(govde, /BAGLAYICI_EKRAN_ADI/, 'anahtarlar ekran adına çevrilmiyor (billing, seo, engineMotors…)');
  assert.match(CODE, /billing:\s*'Faturalandırma'/, 'eşleme tablosu eksik');
  assert.ok(
    !/tarayıcı konsolu/.test(govde),
    'band kullanıcıya "tarayıcı konsolu" diyor; müşteriye verilecek bir yönerge değil.'
  );
});

test('bayat "Bazı bölümler yüklenemedi" bandı sonraki turda temizleniyor', () => {
  /* ⚠️ ÖLÇÜLEN KUSUR: `bindBandiBas` mevcut bandı yalnız GÜNCELLİYOR. 1. turda
     billing patlar → band; 2. tur tamamen başarılı → `_bindFails` boş → band
     hiç güncellenmez ve ekranda kalır. Prolog #insErr ve #kurulumBandi'yi
     topluyordu, #bindErr'i atlıyordu. */
  const prolog = YENI_PANEL.slice(0, YENI_PANEL.indexOf('await'));
  for (const id of ['insErr', 'kurulumBandi', 'bindErr']) {
    assert.match(
      prolog, new RegExp(`byId\\('${id}'\\)[^\\n]*remove\\(\\)`),
      `#${id} prologda temizlenmiyor; başarılı bir turdan sonra bayat bant ekranda kalır.`
    );
  }
});

test('SEO bölümleri tek uç hatasında "henüz yok" iddia etmiyor', () => {
  /* ⚠️ NEDEN AĞIR: yalnız technical-crawl 500 verince, taraması OLAN tenant'a
     "Henüz teknik tarama yok · Yeniden tara ile başlat" deniyordu. Kullanıcı
     basınca manuel tarama PLAN KOTASINDAN düşüyor (FREE'de ömür boyu tek hak);
     geçici bir okuma hatası kullanıcının tek hakkını yakabilirdi. */
  const govde = blokGovdesi(CODE, 'async function bindSeo(');
  assert.match(govde, /ucHatalari\['technical-crawl'\]/, 'teknik tarama ucunun hatası bölüm bazında ayrılmıyor');
  assert.match(govde, /ucHatalari\['serp-rank'\]/, 'SERP ucunun hatası bölüm bazında ayrılmıyor');
  assert.match(govde, /_ucHatasi >= 1/, 'band eşiği hâlâ "hepsi patlarsa"; tek uç arızası sessiz kalır');
  assert.ok(
    !/_ucHatasi >= UC_SAYISI/.test(govde) && !/_ucHatasi >= 5/.test(govde),
    'eşik 5/5\'e geri dönmüş: dört uç çalışırken beşincisinin arızası görünmez olur.'
  );
  // "Yeniden tara" önerisi yalnız GERÇEKTEN veri yokken; hata dalı ondan önce gelmeli.
  const hataDali = govde.indexOf("ucHatalari['technical-crawl']");
  const kotaOnerisi = govde.indexOf('Henüz teknik tarama yok');
  assert.ok(
    hataDali !== -1 && hataDali < kotaOnerisi,
    'kota harcatan "Yeniden tara" önerisi uç hatasından ÖNCE geliyor; hata dalı onu yakalayamaz.'
  );
});

test('faturalandırma özeti seçili paket yokken ₺0 demiyor', () => {
  /* ⚠️ ÖLÇÜLEN KUSUR: `/billing/status` 5xx/429 → `paketler=[]` → `secili=null`
     → ekranda yan yana "Paket listesi alınamadı. Sayfayı yenileyin." ve
     "Plan ₺0 · KDV %20 ₺0 · Toplam ₺0". Rozet tireye çekilirken özet unutuldu. */
  const govde = blokGovdesi(CODE, 'const updateSummary = function()');
  const kapi = govde.indexOf('if (!secili)');
  const ilkHesap = govde.indexOf('fmt(');
  assert.ok(kapi !== -1, 'updateSummary "seçili paket yok" kapısı taşımıyor; ₺0 basar.');
  assert.ok(
    kapi < ilkHesap,
    'kapı hesaptan SONRA geliyor; özet yine ₺0 yazdıktan sonra düzeltiliyor olabilir.'
  );
  const kapiBlok = govde.slice(kapi, govde.indexOf('return;', kapi));
  for (const id of ['sumPlan', 'sumKdv', 'sumTotal']) {
    assert.match(kapiBlok, new RegExp(`${id}[^\\n]*'—'`), `${id} veri yokken tireye çekilmiyor.`);
  }
});

test('kurulum yoklaması nesil kontrollü (çift döngü yarışı kapalı)', () => {
  /* ⚠️ ÖLÇÜLEN YARIŞ: `clearTimeout` uçuştaki bir yokla()yı durduramıyor; o
     yokla bitince yeni timer kuruyor, ikinci çağrı handle'ı eziyor ve ilk
     döngü durdurulamaz hâle geliyordu. Sonuç: çift yoklama, iki kez
     wireOverviewData (kullanıcının baktığı ekran sıfırlanıyor) ve yetim
     döngünün sağlıklı panele "Kurulum beklenenden uzun sürüyor" bandı. */
  const govde = blokGovdesi(CODE, 'function kurulumIzleyicisiniIsle(');
  assert.match(govde, /\+\+_kurulumNesil/, 'yoklama nesli alınmıyor');
  assert.match(govde, /const guncelMi = function\(\)/, 'nesil karşılaştırıcısı yok');
  const yokla = govde.slice(govde.indexOf('const yokla = async function()'));
  const kontroller = (yokla.match(/if \(!guncelMi\(\)\) return;/g) || []).length;
  assert.ok(
    kontroller >= 2,
    `yokla() içindeki nesil kontrolü az (${kontroller}): await ÖNCESİ ve SONRASI gerekiyor, `
    + 'yoksa uçuştaki yokla yeni bir zamanlayıcı kurup yetim döngü yaratır.'
  );
  const prolog = YENI_PANEL.slice(0, YENI_PANEL.indexOf('await'));
  assert.match(prolog, /_kurulumNesil \+= 1/, 'yeni tur eski yoklama neslini geçersizleştirmiyor');
});

test('doğrulama linkinin YARIŞ hâli de "zaten kullanılmış" sayılıyor', () => {
  /* ⚠️ `services/authTokens.js` iki ayrı metin döndürüyor: "Token daha önce
     kullanılmış." (usedAt dolu) ve "Token artık geçerli değil." (updateMany
     count 0, yani iki istek aynı anda tüketmeye çalıştı). İkincisi Outlook
     Safe Links ile kullanıcının tıklaması eşzamanlı olunca geliyor ve kırmızı
     "Doğrulama tamamlanamadı" ekranına düşüyordu. */
  const govde = blokGovdesi(CODE, 'async function renderVerifyEmail()');
  assert.match(govde, /daha önce kullan/, 'ilk metin ayrıştırılmıyor');
  assert.match(govde, /artık geçerli değil/, 'yarış hâli ayrıştırılmıyor; kullanıcı kırmızı ekran görür');
});

test('ödeme sayfası ?tekrar=1 bayrağını adresten siliyor', () => {
  /* ⚠️ Parametre adreste kalınca geçmiş kaydına her dönüş damga kapısını
     atlayıp yeni bir checkout POST'u atıyordu. */
  const basla = blokGovdesi(ODEME_JS, 'async function basla()');
  assert.match(basla, /tekrarBayraginiSil\(\)/, '?tekrar=1 okunduktan sonra silinmiyor');
  const sil = blokGovdesi(ODEME_JS, 'function tekrarBayraginiSil()');
  assert.match(sil, /replaceState/, 'bayrak pushState ile siliniyor olabilir; geri tuşunu kırar');
  assert.match(sil, /delete\('tekrar'\)/, 'yalnız tekrar parametresi silinmeli');
});
