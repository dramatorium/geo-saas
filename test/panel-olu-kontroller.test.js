/**
 * PANELDE ÖLÜ KONTROL KALMASIN — nöbetçi.
 *
 * 2026-08-14'te panelin tamamı taranınca çıkan sınıf şuydu: ekran bir eylemi
 * VAAT EDİYOR (düğme, kutucuk, alt başlık) ama arkasında bağlama yok. Uçların
 * çoğu HAZIRDI; eksik olan yalnız istemci tarafıydı. En pahalı dördü:
 *
 *   1. "Aboneliği Onayla" hiçbir koşulda checkout açmıyordu (gelir kaybı):
 *      `startCheckout` `#billingProfileForm` arıyor, o form yalnız kayıt
 *      sihirbazında vardı. Kotası dolan kullanıcıya sunucu "planınızı
 *      yükseltin" diyor ve yükseltecek yer yoktu.
 *   2. Aksiyon kutucukları `cursor:pointer` ile tıklanabilir görünüyor ama
 *      hiçbir dinleyicileri yoktu → ilerleme çubuğu sonsuza kadar 0.
 *   3. İçerik taslakları onaylanamıyor/yayınlanamıyordu; kartın alt başlığı
 *      "Üret → onayla → WordPress'e yayınla" diyordu.
 *   4. `/auth/me` düşerse Profil + Ayarlar SESSİZCE ölüyordu (~25 ölü kontrol,
 *      hiçbir yerde sebep yok).
 *
 * ⚠️⚠️ TARAMA YORUMSUZ METİN ÜZERİNDE. Bu dosyadaki iddiaların hepsini
 *    açıklayan yorumlar `public/app.js` içinde de var; yorumlar taranırsa
 *    nöbetçi kendi açıklamasına takılır ve mutasyon testinde YEŞİL kalır
 *    (yani hiçbir şey korumaz). Önce JS yorumları, sonra HTML yorumları
 *    düşülüyor.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { telefonuE164eCevir } from '../services/payments/telefon.js';
import { panelKaynagi, fonksiyonKaynagi } from './helpers/panelKaynak.js';

const ROOT = path.dirname(fileURLToPath(new URL('../package.json', import.meta.url)));
const APP_JS = panelKaynagi();
const APP_HTML = readFileSync(path.join(ROOT, 'public', 'app.html'), 'utf8');
const ODEME_JS = readFileSync(path.join(ROOT, 'public', 'odeme.js'), 'utf8');
/** Sunucu tarafı sözleşme kaynağı: istemci deseni bununla karşılaştırılıyor. */
const BILLING_PROFILE_JS = readFileSync(path.join(ROOT, 'services', 'payments', 'billingProfile.js'), 'utf8');

/** Yorumsuz kod: JS blok/satır yorumları + HTML yorumları düşülür. */
const KOD = APP_JS
  .replace(/\/\*[\s\S]*?\*\//g, '')
  .replace(/^\s*\/\/.*$/gm, '')
  .replace(/<!--[\s\S]*?-->/g, '');
const ODEME_KOD = ODEME_JS.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
const CSS = APP_HTML.replace(/\/\*[\s\S]*?\*\//g, '');

/** Bir fonksiyonun gövdesi: imzadan sonraki N karakter (kaba ama yeterli). */
function govde(imza, uzunluk = 4000) {
  const at = KOD.indexOf(imza);
  assert.notEqual(at, -1, `fonksiyon bulunamadı: ${imza}`);
  /* ⚠️⚠️ PENCERE ARTIK KAPSAYAN FONKSİYONUN DIŞINA TAŞMIYOR (08-19 düzeltmesi).
     Eski hâli imzadan sonra sabit N karakter alıyordu ve mutasyon sınamasında
     ölçülen kusur şuydu: `faturaAlanlariSihirbaz`ın telefon deseni SİLİNDİĞİNDE
     pencere bir sonraki fonksiyona (`faturaAlanlariPanel`) sarkıyor, oradaki
     desen eşleşiyor ve nöbetçi YEŞİL kalıyordu. Yani test, korumak için
     yazıldığı şeyi silseniz bile geçiyordu.
     ⚠️ Aynı dosyada `fonksiyonKaynagi()` zaten dengeli parantezle çalışıyor ve
        yorumu "govde yerine bunu kullan" diyordu; ama `govde` 36 yerde
        çağrılıyordu. Çağrı yerlerini tek tek değiştirmek yerine pencerenin
        KENDİSİ sınırlandı: tek yerde düzeltme, 36 iddia birden doğrulanır hâle
        geliyor ve imzalar değişmediği için diff gürültüsü yok.
     ⚠️ Kural iki çapa türünü de kapsıyor: fonksiyon imzasında derinlik 0'a
        DÖNÜNCE, fonksiyon içindeki bir ifade çapasında derinlik NEGATİFE
        düşünce durulur. `uzunluk` üst sınır olarak duruyor.
     ⚠️ SINIR: dize/şablon/regex içindeki süslü parantezler sayılıyor.
        `fonksiyonKaynagi` de aynı sınırla yaşıyor; pencereyi DARALTAN bir hata
        olduğu için yönü güvenli (yalancı yeşil değil, yalancı kırmızı üretir). */
  let i = at;
  /* ⚠️⚠️ ÇAPA BİR FONKSİYON İMZASIYSA ÖNCE PARAMETRE LİSTESİ GEÇİLİYOR.
     Bu tuzağa ilk yazımda düşüldü: `async function api(path, { method = 'GET',
     … })` çağrısında YIKIMLI parametre nesnesinin süslü parantezi gövde sanıldı,
     pencere imza satırında kapandı ve gerçekten geçmesi gereken bir iddia
     kırmızı verdi. `fonksiyonKaynagi()` aynı tuzağı 08-14'te ölçüp belgelemiş;
     aynı çözüm burada da uygulanıyor.
     ⚠️ Yalnız fonksiyon çapalarında: ifade çapasında (`const br = byId(...)`)
        pencerenin KAPSAYAN fonksiyonda başlaması gerekiyor, parametre atlama
        oradaki anlamı bozardı. */
  if (/\bfunction\b/.test(imza)) {
    const parenAt = KOD.indexOf('(', at);
    const suslu = KOD.indexOf('{', at);
    if (parenAt !== -1 && (suslu === -1 || parenAt < suslu)) {
      let pd = 0;
      for (let j = parenAt; j < KOD.length; j += 1) {
        if (KOD[j] === '(') pd += 1;
        else if (KOD[j] === ')') { pd -= 1; if (pd === 0) { i = j + 1; break; } }
      }
    }
  }
  let derinlik = 0;
  let acildi = false;
  const son = Math.min(KOD.length, at + uzunluk);
  for (; i < son; i += 1) {
    const ch = KOD[i];
    if (ch === '{') { derinlik += 1; acildi = true; } else if (ch === '}') {
      derinlik -= 1;
      if (derinlik < 0) { i += 1; break; }
      if (acildi && derinlik === 0) { i += 1; break; }
    }
  }
  return KOD.slice(at, i);
}

/* `fonksiyonKaynagi` ORTAK MODÜLE TAŞINDI (`helpers/panelKaynak.js`).
 * Üç test dosyasında birebir kopyaydı; bir onarım tek kopyada yapılınca
 * diğerleri sessizce eski hâliyle kalıyor, yani aynı adı taşıyan nöbetçiler
 * farklı şey ölçüyordu. Bu dosyanın `govde()` uyarısı hâlâ geçerli:
 * ⚠️⚠️ `govde()` YERİNE `fonksiyonKaynagi()` kullan. `govde` imzadan sonra
 *    sabit N karakter alıyor ve komşu fonksiyona TAŞIYOR; mutasyon sınamasında
 *    `faturaAlanlariSihirbaz`ın telefon deseni silinince pencere
 *    `faturaAlanlariPanel`e sarkıyor, oradaki desen eşleşiyor ve nöbetçi
 *    YEŞİL kalıyordu. */

/** Kaynaktaki bir üst-düzey `const` bildirimi (bildirimden sonraki bilinen
 *  sınıra kadar). Çalıştırılabilir yardımcıya bağımlılık taşımak için. */
function bildirimKaynagi(bas, son) {
  const a = KOD.indexOf(bas);
  const b = KOD.indexOf(son, a + 1);
  assert.ok(a !== -1 && b > a, `bildirim bulunamadı: ${bas}`);
  return KOD.slice(a, b);
}

/**
 * Saf (yan etkisiz) bir yardımcıyı kaynaktan çıkarıp GERÇEKTEN çalıştırır.
 *
 * ⚠️ NEDEN: denetçinin haklı eleştirisi, testlerin `app.js`in birebir METNİNE
 *    bakması. Metin eşleşmesi zararsız bir biçimlendirmede kırmızı verir, kopan
 *    bağı da yakalamaz. Davranışa bakan iddia tercih ediliyor.
 * @param onEk fonksiyonun ihtiyaç duyduğu üst-düzey bildirimlerin kaynağı
 *        (ör. telefon normalizasyonunun alan kodu listesi). Yine GERÇEK kaynak;
 *        testte ikinci bir kopya tutmuyoruz.
 */
function calistirilabilirFonksiyon(imza, onEk = '') {
  // eslint-disable-next-line no-new-func
  return new Function(`${onEk}\nreturn (${fonksiyonKaynagi(imza)});`)();
}

/** İki `data-screen` işareti arasındaki markup dilimi. */
function ekranDilimi(ad, sonraki) {
  const bas = KOD.indexOf(`<section class="screen" data-screen="${ad}"`);
  assert.notEqual(bas, -1, `ekran bulunamadı: ${ad}`);
  const son = KOD.indexOf(`<section class="screen" data-screen="${sonraki}"`, bas + 1);
  assert.ok(son > bas, `sonraki ekran bulunamadı: ${sonraki}`);
  return KOD.slice(bas, son);
}

// ───────────────────────── 1. Panelden ödeme başlatılabiliyor ─────────────────────────

test('Faturalandırma ekranında fatura formu VAR (checkout panelden başlayabiliyor)', () => {
  const bil = ekranDilimi('billing', 'portfolio');
  assert.match(
    bil,
    /<form id="billingProfileForm">/,
    'Faturalandırma ekranında #billingProfileForm yok. startCheckout tam bu kimliği arıyor;\n'
    + 'form olmadan "Aboneliği Onayla" hiçbir koşulda checkout açmaz (2026-08-14 gelir kaybı).'
  );
  // Alanlar `faturaAlanlariPanel()` ile üretiliyor; adları ORADA doğruluyoruz.
  // startCheckout bu adları isimle okuyor: biri kayarsa checkout eksik profille başlar.
  const alanlar = govde('function faturaAlanlariPanel(', 2600);
  for (const ad of ['contactName', 'identityNumber', 'gsmNumber', 'address', 'city', 'country', 'zipCode']) {
    assert.ok(new RegExp(`'${ad}'|name="${ad}"`).test(alanlar), `fatura alanı eksik: ${ad}`);
  }
  assert.match(alanlar, /name="caymaOnayi"/, 'Cayma hakkı açık rızası kutusu yok (Mesafeli Sözleşmeler Yönetmeliği md.15/1-ğ).');
  assert.match(alanlar, /<label for="fp-/, 'Fatura alanlarının etiketleri programatik olarak bağlı değil.');
});

test('startCheckout artık "kayıt akışından başlat" çıkmazına düşmüyor', () => {
  const g = govde('async function startCheckout(');
  assert.ok(
    !/kayıt akışındaki ödeme adımından/.test(g),
    'startCheckout hâlâ kullanıcıyı kayıt sihirbazına yolluyor. O toast bir ÇIKMAZ SOKAKTI:\n'
    + 'panelden abonelik başlatmanın başka yolu yok.'
  );
  assert.match(g, /FATURA_ALAN_ADLARI/, 'Alan adları tek listeden okunmuyor; üç sürüm sessizce ayrışabilir.');
});

test('Aboneliği Onayla düğmesi her turda YENİDEN bağlanıyor (bayat kapanış yok)', () => {
  const g = govde('async function bindBilling(', 40000);
  assert.ok(
    !/confirmBtn\.dataset\.wired/.test(g),
    'confirmBtn `dataset.wired` kapısına geri dönmüş. O kapı işleyiciyi İLK turun `secili`\n'
    + 'paketine kilitliyor; bindBilling ise tenant değişiminde ve her "Tekrar dene"de yeniden\n'
    + 'koşup plan kartlarını yeniden çiziyor → kullanıcı seçtiğinden BAŞKA paketle abone olur.'
  );
  /* ⚠️⚠️ İDDİA TAM DİZGEDEN NİYETE ÇEVRİLDİ (09-03). Eskiden birebir
     `startCheckout(secili.id, confirmBtn)` aranıyordu; kart tipi seçicisi
     eklenince çağrı `odemePaketi()` üzerinden geçti ve test, DAVRANIŞ hiç
     bozulmadığı hâlde kırmızıya döndü. Bu dosyanın `govde` notu aynı dersi
     zaten yazıyor: nöbetçi kaynağın harfine değil kurala bağlı olmalı. */
  assert.match(g, /confirmBtn\.onclick = function\(\)/, 'Onay düğmesi her turda yeniden bağlanmıyor.');
  assert.match(g, /startCheckout\(/, 'Onay düğmesi startCheckout ile bağlanmıyor.');
  /* ⚠️⚠️ CHECKOUT'A GİDEN PAKET SEÇİME BAĞLI OLMAK ZORUNDA (09-03). Banka
     kartı seçiliyken `secili.id` gönderilirse seçici ekranda çalışır görünür
     ama ödeme yine ABONELİK olarak açılır: sessiz ve pahalı bir yalan. */
  assert.match(g, /const p = odemePaketi\(\);[\s\S]{0,80}startCheckout\(p\.id, confirmBtn\)/,
    'Onay düğmesi seçilen kart tipini yok sayıp doğrudan abonelik paketini gönderiyor.');
});

test('paket listesi gelmediğinde onay düğmesi kapatılıyor (ölü ama tıklanabilir değil)', () => {
  const g = govde('async function bindBilling(', 40000);
  assert.match(g, /if \(!secili\)\{/, 'secili yokken kapatma dalı yok.');
  assert.match(g, /kapat\(statusHatasi/, 'Paket listesi alınamadığında düğme kapatılmıyor.');
});

test('kota, kullanım ve ödeme geçmişi Faturalandırma ekranında', () => {
  const bil = ekranDilimi('billing', 'portfolio');
  assert.match(bil, /id="billUsage"/, 'Kullanım/kota kabı yok.');
  assert.match(bil, /id="billPayments"/, 'Ödeme geçmişi kabı yok.');
  const g = govde('async function bindBilling(', 40000);
  assert.match(g, /status\.usage/, 'bindBilling `usage` alanını okumuyor (veri zaten geliyordu).');
  assert.match(g, /status\.recentPayments/, 'bindBilling `recentPayments` alanını okumuyor.');
});

test('var olmayan "Yıllık · 2 ay bedava" kampanyası markup\'ta yok', () => {
  assert.ok(!/2 ay bedava/.test(KOD), 'Yıllık paket yok; markup var olmayan bir kampanya ilan ediyor.');
  assert.ok(!/data-period="yearly"/.test(KOD), 'Yıllık dönem düğmesi geri gelmiş.');
});

// ───────────────────────── 2. Aksiyonlar tamamlanabiliyor ─────────────────────────

test('aksiyon kutucukları gerçek uca bağlı (PATCH /actions/:key)', () => {
  assert.match(KOD, /data-aksiyon-kutu/, 'Kutucuklarda bağlama özniteliği yok.');
  const bagla = govde('function aksiyonKutucuklariniBagla(');
  assert.match(bagla, /\/actions\//, 'Kutucuk bağlayıcısı aksiyon ucunu çağırmıyor.');
  assert.match(bagla, /method:'PATCH'/, 'Aksiyon ucu PATCH ile çağrılmıyor.');
  assert.match(bagla, /action: yuk/, 'Aksiyon gövdesi gönderilmiyor; sunucu anahtar-gövde eşleşmesini doğruluyor (400).');
  const bindActions = govde('function bindActions(');
  assert.match(bindActions, /aksiyonKutucuklariniBagla\(root, tid\)/, 'bindActions kutucukları bağlamıyor.');
});

test('üç aksiyon yüzeyi de aynı kutucuk parçasını kullanıyor (biri ölü kalmasın)', () => {
  assert.match(govde('function actionItemHtml('), /aksiyonKutucugu\(a, 'chk'\)/, 'Görev listesi kutucuğu bağsız.');
  assert.match(govde('function bindActions(', 4000), /aksiyonKutucugu\(a, 'ack'\)/, 'Aksiyon kartı kutucuğu bağsız.');
  // Genel Bakış listesi actionItemHtml üzerinden çiziliyor.
  assert.match(KOD, /acts\.slice\(0,4\)\.map\(actionItemHtml\)/, 'Genel Bakış aksiyon listesi ortak parçayı kullanmıyor.');
  assert.ok(
    !/<span class="chk"><svg width="12"/.test(KOD) && !/<span class="ack"><svg width="12"/.test(KOD),
    'Bağsız (span) kutucuk çizimi geri gelmiş; o kutucuk tıklanabilir GÖRÜNÜR ama çalışmaz.'
  );
});

// ───────────────────────── 3. Taslak onay + yayın ─────────────────────────

test('içerik taslakları onaylanabiliyor ve yayınlanabiliyor', () => {
  const g = govde('function bindContent(', 9000);
  /* ⚠️ İKİ AYRI İDDİA ŞART: düğmenin markup'ta ÇİZİLMESİ ve o özniteliğin
     BAĞLANMASI. Tek bir "dize geçiyor mu" kontrolü, düğme silinip yalnız
     bağlayıcı kalsa bile yeşil kalıyordu (mutasyon sınamasında yakalandı). */
  assert.match(g, /data-taslak-onayla="'\+esc\(d\.id\)\+'"/, 'Onay düğmesi taslak satırında çizilmiyor.');
  assert.match(g, /querySelectorAll\('\[data-taslak-onayla\]'\)/, 'Onay düğmesi bağlanmıyor.');
  assert.match(g, /content-drafts\/'\+encodeURIComponent\(b\.dataset\.taslakOnayla\)\+'\/approve/, 'Onay ucu çağrılmıyor.');
  assert.match(g, /data-taslak-yayinla="'\+esc\(d\.id\)\+'"/, 'Yayın düğmesi taslak satırında çizilmiyor.');
  assert.match(g, /querySelectorAll\('\[data-taslak-yayinla\]'\)/, 'Yayın düğmesi bağlanmıyor.');
  assert.match(g, /content-drafts\/'\+encodeURIComponent\(b\.dataset\.taslakYayinla\)\+'\/publish/, 'Yayın ucu çağrılmıyor.');
});

test('WordPress bağlantısı panelden kurulabiliyor (yayın düğmesinin karşılığı)', () => {
  /* ⚠️⚠️ `govde` DEĞİL `fonksiyonKaynagi` (10-04). Bu iddia `bindContent`in
     gövdesini imzadan sonra SABİT 12.000 karakter alıyordu ve `bindContent`
     büyüyünce (taslak listesi onay kalıbına geçti, Genel Bakış'a onay şeridi
     eklendi) `wordpress/connect` o pencerenin DIŞINDA kaldı: nöbetçi, uç
     yerinde dururken kırdı. Dosyanın kendi uyarısı zaten bunu söylüyordu
     ("govde yerine fonksiyonKaynagi kullan") ve CONTEXT'te sabit pencere
     sınıfı üç kez ölçülmüş olarak kayıtlı; bu dördüncüsü.
     `fonksiyonKaynagi` dengeli parantezle çalışıyor, uzunluk sınırı yok. */
  const g = fonksiyonKaynagi('function bindContent(');
  assert.match(g, /wordpress\/connect/, 'WP bağlantı ucu panelde yok; "Yayınla" karşılıksız kalır.');
  assert.match(g, /method:'DELETE'/, 'WP bağlantısını kesme yolu yok.');
  const icerik = ekranDilimi('content', 'setup');
  assert.match(icerik, /id="contentWpCard"/, 'WordPress kartı markup\'ta yok.');
});

test('taslak listesinde her durumun TEK bir sonraki adımı var', () => {
  /* ⚠️⚠️ BU İDDİA 10-04'TE YENİDEN YAZILDI, KOLLADIĞI ŞEY DEĞİŞMEDİ.
     ESKİ GERÇEK: taslaklar beş sütunlu bir tabloydu ve iddia "işlem sütunu
     var mı, boş-durum colspan'i beşe uyuyor mu" diye soruyordu. O sütun
     08-14'te eklenmişti çünkü kartın alt başlığı "üret → onayla → yayınla"
     diyordu ama tabloda ne onay ne yayın düğmesi vardı: deploy halkası
     taslakta duruyor, müşteri LLM'e para harcatıp çıktıyı kullanamıyordu.
     YENİ GERÇEK: tablo, tasarım referansının onay listesi kalıbına geçti
     (gorseller/02-onay-listesi.png) ve sütun diye bir şey kalmadı.
     ⚠️ KOLLANAN HATA SINIFI AYNI: "ekranda bir sonraki adım yok". Sütun
        sayısı yerine DÜĞMELERİN kendisi denetleniyor, ki bu zaten daha
        doğrudan bir ölçü. */
  const icerik = ekranDilimi('content', 'setup');
  assert.match(icerik, /class="onay-liste" id="contentDrafts"/, 'taslak listesi kabı yok');
  assert.ok(!/<th>Hedef sorgu<\/th>/.test(icerik), 'eski beş sütunlu tablo geri gelmiş');
  /* Üç durumun üçü de bir sonraki adımı gösteriyor; onay kapısı korunuyor. */
  assert.match(KOD, /d\.status === 'DRAFT'[\s\S]{0,120}data-taslak-onayla/, 'taslakta onay düğmesi yok');
  assert.match(KOD, /d\.status === 'APPROVED'[\s\S]{0,120}data-taslak-yayinla/, 'onaylıda yayın düğmesi yok');
  assert.match(KOD, /d\.status === 'PUBLISHED' && d\.wpUrl/, 'yayındakinde sayfaya gidiş yok');
  /* Boş durum sessiz değil: nasıl üretileceğini söylüyor. */
  assert.match(KOD, /onay-bos">Henüz taslak yok/, 'boş durum metni yok');
});

test('⚠️⚠️ TASLAK ÖZETİ NE OLDUĞUNU VE NE OLMADIĞINI BİRDEN SÖYLÜYOR', () => {
  /* Referansın başlık cümlesi: "Seven payments are waiting on a human.
     $13,240 is held and nothing has been charged." İkinci yarı önemli:
     üretim kredisi ZATEN harcandı ve müşteri "ödedim, yayında mı" diye
     sormamalı. */
  assert.match(KOD, /taslak onayını bekliyor/, 'kaç taslağın beklediği yazılmıyor');
  assert.match(KOD, /kredi harcandı/, 'harcanan kredi söylenmiyor');
  assert.match(KOD, /henüz yayına çıkmadı/, 'yayına çıkmadığı söylenmiyor: müşteri ödediğini yayında sanır');
  /* Sayılar gerçek listeden; markup'a rakam yazılmamalı. */
  assert.ok(!/id="draftOzet"[^>]*>\s*\d/.test(KOD), 'özet cümlesine sabit rakam yazılmış');
});

test('⚠️ SÜZGEÇ ÇİPLERİ SAYIYI ETİKETİN İÇİNDE TAŞIYOR ve yeni uç açmıyor', () => {
  assert.match(KOD, /class="onay-cip/, 'durum çipleri yok');
  assert.match(KOD, /<span class="sy">' \+ \(sayim\[x\[0\]\]\|\|0\)/, 'çip sayıyı göstermiyor');
  /* Liste zaten tamamı geliyor; süzgeç için ikinci bir istek atmak aynı
     veriyi iki kez getirip iki bayatlama noktası üretirdi. */
  const b = KOD.slice(KOD.indexOf("const sekmeKap = root.querySelector('#draftSekme')"));
  assert.ok(!/api\(/.test(b.slice(0, 2500)), 'süzgeç sunucuya istek atıyor: liste zaten elde');
  /* ⚠️ Süzgeç GÖRÜNÜRLÜK ile: yeniden çizmek onay düğmelerinin
     dinleyicilerini koparır, o düğmeler aşağıda bir kez bağlanıyor. */
  assert.match(KOD, /k\.hidden = durum !== 'HEPSI'/, 'süzgeç listeyi yeniden çiziyor: düğme dinleyicileri kopar');
});

// ───────────────────────── 4. /auth/me düşerse sessiz ölüm yok ─────────────────────────

test('bindAccount `me` yokken ekranı dürüstçe kapatıyor ve REDDEDİYOR', () => {
  const g = govde('function bindAccount(', 3000);
  assert.match(g, /throw new Error\(/,
    'bindAccount `me` yokken hâlâ sessizce dönüyor. Hiçbir şey fırlatmadığı için `_bind` sarmalayıcısı\n'
    + '"Bazı bölümler yüklenemedi" bandını tetikleyemiyor: ~25 kontrol sebepsiz ölü kalıyor.');
  assert.match(g, /hesap-hata/, 'Ekrana "Hesap bilgileri alınamadı" kutusu basılmıyor.');
  assert.match(g, /hesap-tekrar/, '"Tekrar dene" çıkışı yok.');
  assert.match(g, /el\.disabled = true/, 'Ölü kontroller kapatılmıyor (kullanıcı boşuna tıklıyor).');
});

// ───────────────────────── 5. Klavyeyle çıkış yapılabiliyor ─────────────────────────

test('profil menüsü klavyeyle açılabiliyor (çıkış/Profil/Ayarlar erişilebilir)', () => {
  const g = govde('function wireOverview(', 4000);
  assert.match(g, /pb\.setAttribute\('tabindex','0'\)/,
    '#profileBtn odaklanabilir değil. Menü kapalıyken display:none olduğu için #logoutLink de tab\n'
    + 'sırasında yok; eski #logoutBtn panelde gizli, footer "Hesap" linkleri href taşımıyor →\n'
    + 'klavye kullanıcısı için ÇIKIŞ tamamen erişilemez.');
  assert.match(g, /pb\.addEventListener\('keydown'/, 'Enter/Space işleyicisi yok.');
  assert.match(CSS, /\.okp \.profile:focus-visible/, 'Odak halkası yok; görünmez odak erişilebilir değildir.');
});

test('kapalı çekmece odak sırasından da çıkıyor', () => {
  assert.match(
    CSS,
    /\.okp \.drawer\{[^}]*visibility:hidden/,
    'Kapalı çekmece yalnız transform ile kaydırılıyor: masaüstünde Tab odağı görünmeyen 6 bağlantıda geziniyor.'
  );
});

// ───────────────────────── Aynı turda ölçülen diğer sınıflar ─────────────────────────

test('boost durum eşlemesi enum\'un TAMAMINI kapsıyor (tek yerde)', () => {
  const g = govde('function boostDurumu(');
  for (const durum of ['GENERATED', 'DEPLOYED', 'VERIFIED', 'FAILED', 'ROLLED_BACK']) {
    assert.ok(g.includes(durum), `BoostRunStatus.${durum} eşlemede yok (prisma/schema.prisma ile ayrışmış).`);
  }
  assert.ok(!/DEPLOY_FAILED/.test(KOD), 'DEPLOY_FAILED enum\'da YOK; var olmayan bir duruma eşleme yazılmış.');
  assert.ok(
    !/PENDING:\['Beklemede','warn'\]/.test(KOD),
    'Boost için PENDING eşlemesi geri gelmiş; enum böyle bir değer içermiyor.'
  );
});

test('alt-sekme hedefleyen kısayollar doğru sekmeye düşüyor', () => {
  assert.match(KOD, /function ovSwitch\(key, sub\)/, 'ovSwitch alt sekme parametresi almıyor.');
  assert.match(KOD, /ovSwitch\(el\.getAttribute\('data-screen'\), el\.getAttribute\('data-sub'\)\)/,
    'Delegasyon data-sub değerini iletmiyor.');
  assert.match(KOD, /id="sigResult" data-screen="content" data-sub="boost"/, '"Boost geçmişini aç" yanlış sekmeye düşüyor.');
  assert.match(KOD, /data-screen="content" data-sub="boost">Vaka raporu/, '"Vaka raporu" yanlış sekmeye düşüyor.');
  assert.match(KOD, /data-screen="seo" data-sub="otorite"/, 'Rehber "SEO & Entity" yanlış sekmeye düşüyor.');
});

test('portföydeki "Aç →" gerçekten o tenant\'ı açıyor', () => {
  assert.match(KOD, /data-tenant-ac="/, 'Satır seviyesinde tenant kimliği taşınmıyor.');
  assert.match(KOD, /selectedTenantId = yeni; wireOverviewData\(\)/, 'Aktif tenant değiştirilmiyor: B satırı A\'nın verisini açar.');
});

test('/tenant/:id adresi gerçekten o tenant\'ı açıyor', () => {
  assert.match(KOD, /const tenantYolu = path\.match\(\/\^\\\/tenant\\\/\(\[\^\/\?#\]\+\)\/\)/,
    'route() /tenant/:id yolunu haritalamıyor; admin tenant bağlantıları genel panele düşüyor.');
});

test('panel aksiyonları metin eşleşmesiyle DEĞİL öznitelikle bağlanıyor', () => {
  const g = govde('function wirePanelActions(');
  assert.ok(!/textContent/.test(g), 'Metin eşleşmeli bağlama geri gelmiş: düğmenin yazısını değiştiren işlevini de koparır.');
  assert.match(g, /\[data-panel-action\]/, 'data-panel-action sözleşmesi yok.');
  const sayi = (KOD.match(/data-panel-action="/g) || []).length;
  assert.ok(sayi >= 9, `Beklenenden az data-panel-action bulundu (${sayi}); bazı düğmeler bağsız kalmış olabilir.`);
});

test('AI trafiği uç arızasını "veri yok" diye sunmuyor', () => {
  const g = govde('async function setVisPeriod(');
  assert.match(g, /hata = true/, 'setVisPeriod reddetmeleri hâlâ yutuyor: dönem çipine basmak GERÇEK veriyi boş-durumla değiştirir.');
  assert.match(KOD, /_bindHata\('aiTrafik'/, 'AI trafik arızası banda girmiyor.');
});

test('geç gelen bağlayıcı hatası GİRİŞ ekranına bant çizemiyor', () => {
  const g = govde('function bindBandiBas(');
  assert.match(g, /querySelector\('#screens'\)/,
    'Panel kabuğu kontrolü yok: auth kabuğunda da <main> var, band giriş ekranına düşebiliyor.');
});

test('tarama yoklaması TEK yerden başlıyor (ikinci zamanlayıcı yok)', () => {
  /* ⚠️⚠️ BU TESTİN ASIL İDDİASI DAVRANIŞ TESTİNE TAŞINDI (2026-09-07).
     Burada `if (!guncelMi()) return;` dizesi aranıyordu ve o dize VARDI, ama
     ürün yine de bozuktu: nesil sayacı ikinci döngüyü engelliyordu, düğmeyi
     devretmiyordu. Panelin tazelenmesi çalışan taramanın döngüsünü düşürüyor,
     eski döngü `return` ederken düğmeyi serbest bırakan satıra hiç
     ulaşmıyordu ("Tarama başladı..." kalıcı kilit). Kaynak taraması yeşildi.
     Gerçek nöbetçi artık `test/tarama-seridi.test.js` içinde ve döngüyü
     ÇALIŞTIRARAK ölçüyor; burada yalnız yapısal değişmez kalıyor. */
  const g = govde('async function taramaTakibiBaslat(');
  assert.match(g, /_taramaNesli/, 'takip nesil sayacı taşımıyor: iki döngü + iki wireOverviewData.');
  const r = govde('async function runScan(');
  assert.match(r, /taramaTakibiBaslat\(/,
    'runScan kendi döngüsünü kurmuş olabilir: takip TEK yerden başlamalı.');
  assert.ok(!/setTimeout\(/.test(r), 'runScan içinde kendi zamanlayıcısı var, nesil kontrolünü atlar.');
});

test('panel açılışında tarama durumu GERİ YÜKLENİYOR (sekme kapanınca takip ölmüyor)', () => {
  /* Eski akışta yoklama yalnız bellekte yaşıyordu: başka ekrana gidip dönmek ya
     da sayfayı yenilemek takibi tamamen kaybettiriyordu. */
  const g = govde('function wirePanelActions(root, tid){');
  assert.match(g, /taramaSeridiKur\(tid\)/, 'panel kurulumunda durum geri yüklenmiyor.');
});

test('tarama durumu işin KENDİSİNDEN okunuyor, lastScanAt üzerinden değil', () => {
  /* `lastScanAt` sunucuda `latestCompleteMetric()` ile süzülüyor, yani bir motor
     düştüğünde HİÇ değişmiyor ve panel biten taramayı "hâlâ sürüyor" sanıyordu. */
  assert.ok(!/lastScanAt !== beforeAt/.test(KOD),
    'panel yine skorun yan etkisini yokluyor; eksik kapsamlı tarama sessiz kalır.');
  assert.match(KOD, /scan-durumu/, 'durum ucu çağrılmıyor.');
});

test('kopyalama başarısızken "Kopyalandı" demiyor', () => {
  const g = govde('async function copyText(');
  assert.match(g, /ok = document\.execCommand\('copy'\)/, 'execCommand dönüşü okunmuyor.');
  assert.ok(
    !/navigator\.clipboard\.writeText\(snippet\)/.test(KOD),
    'renderSetupCode kendi senkron kopyalayıcısına dönmüş; promise reddetmesi yakalanmaz.'
  );
});

// ───────────────────────── Erişilebilirlik ölçümleri ─────────────────────────

test('kalıcı metinler AA altındaki --faint tokenından çıkarıldı', () => {
  // Ölçüm: --faint #9aa1ad/#ffffff = 2,60 (koyu 3,85) · --sub 4,83 / 7,12 · eşik 4,5.
  const kalici = [
    /\.okp thead th\{[^}]*var\(--faint\)/,
    /\.okp \.note2\{[^}]*var\(--faint\)/,
    /\.okp \.qs-note\{[^}]*var\(--faint\)/,
  ];
  for (const desen of kalici) {
    assert.ok(!desen.test(CSS), `Kalıcı bir metin --faint'e geri dönmüş: ${desen}`);
  }
  /* ⚠️ İKİNCİ TUR (08-14 denetimi): ilk tarama yalnız satır-içi kullanımları
     kapsamıştı, CSS KURALLARINI kaçırmıştı. Aşağıdakiler süs değil kontrol ya da
     bilgi taşıyan metin; ölçüm: #9aa1ad → --card 2,60 · --page 2,26 · --inset 2,41. */
  const kontroller = [
    /\.okp \.stateseg button\{[^}]*var\(--faint\)/,
    /\.okp details\.faq summary \.fqx\{[^}]*var\(--faint\)/,
    /\.okp \.search kbd\{[^}]*var\(--faint\)/,
    /\.okp \.xbtn\{[^}]*var\(--faint\)/,
    /\.okp \.kcat\{[^}]*var\(--faint\)/,
    /\.okp \.kitem \.kk\{[^}]*var\(--faint\)/,
    /\.okp \.pagefoot\{[^}]*var\(--faint\)/,
    /\.okp \.aiarrow\{[^}]*var\(--faint\)/,
  ];
  for (const desen of kontroller) {
    assert.ok(!desen.test(CSS), `Bir KONTROL --faint'e geri dönmüş (AA altı): ${desen}`);
  }
  assert.ok(
    !/color:var\(--faint\)/.test(KOD),
    'app.js içinde satır-içi --faint metni geri gelmiş (54 örnek --sub\'a taşınmıştı).'
  );
  assert.match(CSS, /--sub-strong:#5c6270/, '--sub-strong tokenı yok (--page ve --inset zeminleri AA altında kalır).');
  assert.match(CSS, /html\[data-theme="dark"\] \.okp\{[^}]*--sub-strong:/, 'Koyu temada --sub-strong tanımsız.');
});

test('dokunma hedefleri için pointer:coarse kuralı var', () => {
  assert.match(CSS, /@media \(pointer:coarse\)\{/, '.okp kapsamında hiç coarse-pointer kuralı yok (ölçüm: .btn ~37px, footer linki 23px).');
  assert.match(CSS, /--tap:calc\(44px \/ 1\.2\)/, 'Hedef boyu tokenı yok; .okp zoom:1.2 uyguluyor, 44px doğrudan yazılamaz.');
});

test('#actDelta hidden özniteliği gerçekten gizliyor', () => {
  assert.match(CSS, /\.okp \.delta\[hidden\]\{ display:none; \}/,
    'Tarayıcının [hidden] kuralı (0-1-0) `.okp .delta` (0-2-0) tarafından yeniliyor; rozet boşken de duruyor.');
});

// ───────────────── Hata dalında kalıcı "Yükleniyor" kalmasın ─────────────────

/**
 * Bir şablon dizesinin gövdesi: verilen imzadan sonraki ters tırnaktan eşleşen
 * kapanışa kadar. `${...}` içindeki süslü parantezler sayılıyor ki iç ifadeler
 * dizeyi erken kapatmasın.
 */
function sablonGovdesi(imza) {
  const at = KOD.indexOf(imza);
  assert.notEqual(at, -1, `şablon bulunamadı: ${imza}`);
  const bas = KOD.indexOf('`', at) + 1;
  let derinlik = 0;
  let i = bas;
  for (; i < KOD.length; i += 1) {
    const c = KOD[i];
    if (c === '\\') { i += 1; continue; }
    if (c === '$' && KOD[i + 1] === '{') { derinlik += 1; i += 1; continue; }
    if (c === '}' && derinlik > 0) { derinlik -= 1; continue; }
    if (c === '`' && derinlik === 0) break;
  }
  return KOD.slice(bas, i);
}

/**
 * ⚠️⚠️ ÖLÇÜLMÜŞ REGRESYON (08-14, dördüncü tur): SEO ekranına Search Console
 *    kartı eklenirken `ekranlariHataylaDoldur` listesine yazılmadı. Portföy ucu
 *    500 dönünce 13 kabın 13'ü "Veriler alınamadı. Tekrar dene" derken GSC kartı
 *    KALICI "Yükleniyor…" kalıyordu; kullanıcı için bu, bitmeyen bir istek
 *    demek. Aynı sınıfta ikinci kap: İçerik ekranındaki WordPress kartı.
 *
 * Kural: markup'ta "Yükleniyor" ile başlayan HER kabın iki çıkışından biri
 * olmak zorunda:
 *   (a) portföy hata dolgusunda adı geçiyor, ya da
 *   (b) o kabı dolduran bağlayıcı hata dalında GERÇEKTEN koşuyor.
 * (b) şıkkı ayrıca aşağıda doğrulanıyor; yoksa bu liste bir bahaneye dönerdi.
 */
const HATA_DALINDA_BAGLANANLAR = new Set([
  'billPayments',                              // bindBilling (tenant'a bağlı değil)
  'admStats', 'admWs', 'admDlq', 'admAudit',   // bindAdmin (tenant'a bağlı değil)
  /* Faturası kesilmemiş ödemeler (08-18). `loadAdminFaturalar` `bindAdmin`den
     çağrılıyor, yani DLQ/audit ile aynı dalda; portföy ucu patlasa da koşuyor
     ve kendi hata cümlesini basıyor ("Fatura listesi yüklenemedi: …").
     ⚠️ Liste WORKSPACE bazlı değil GLOBAL: tüm faturasız ödemeleri tarıyor,
        portföyle hiç ilgisi yok. */
  'admFatura',
  /* Ağ (IP) yasakları (09-09). `loadAdminIps` `bindAdmin` -> `loadAdminOverview`
     zincirinden çağrılıyor, yani portföy ucu patlasa da koşuyor; ayrıca genel
     bakış ucu patlasa bile hata dalından çağrılıyor ve kendi cümlesini basıyor
     ("Ağ yasakları okunamadı: ..."). Liste GLOBAL: yasak ağa konuyor,
     kiracıyla ilgisi yok. */
  'admIps',
  // bindPanelIslemleri → /api/dashboard/operations workspace bazlı, portföye
  // bağlı değil; portföy patlasa bile hata dalında koşuyor ve kendi cümlesini basıyor.
  'ovOpsList',
]);

test('hata dalında hiçbir kap kalıcı "Yükleniyor" metninde donmuyor', () => {
  const sablonlar = [
    sablonGovdesi('view().innerHTML = `<div class="okp">'),
    sablonGovdesi('function adminScreenHtml(){\n  return `'),
  ].join('\n');

  /* "Yükleniyor" taşıyan her kabın kimliği: metnin en yakın AÇIK atası.
     ⚠️ "önündeki en yakın id" kestirmesi YETMİYOR ve bu mutasyonla ölçüldü:
        kartın gövdesindeki kimlik silindiğinde, metnin önünde duran ama zaten
        KAPANMIŞ bir kardeş (kart başlığındaki rozet) yakalanıyor ve test
        yanlışlıkla yeşil kalıyordu. Etiket yığını gerçek atayı veriyor. */
  const VOID = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'param',
    'source', 'track', 'wbr', 'path', 'circle', 'rect', 'line', 'polyline', 'polygon', 'stop', 'use', 'ellipse']);
  const kaplar = new Set();
  const yigin = [];
  const belirtec = /<(\/?)([a-zA-Z][a-zA-Z0-9]*)\b([^>]*?)(\/?)>|Yükleniyor/g;
  let m;
  while ((m = belirtec.exec(sablonlar))) {
    if (m[0] === 'Yükleniyor') {
      const ata = [...yigin].reverse().find((x) => x.id);
      assert.ok(ata, 'bir "Yükleniyor" metninin kimlikli atası yok; hata dolgusu onu bulamaz');
      kaplar.add(ata.id);
      continue;
    }
    const [, kapanis, ad, oznitelik, kendiKapanan] = m;
    const isim = ad.toLowerCase();
    if (VOID.has(isim) || kendiKapanan === '/') continue;
    if (kapanis) { yigin.pop(); continue; }
    yigin.push({ isim, id: (oznitelik.match(/\sid="([a-zA-Z][\w-]*)"/) || [])[1] || null });
  }
  assert.ok(kaplar.size >= 8, `beklenenden az "Yükleniyor" kabı bulundu (${kaplar.size}) — ayrıştırıcı bozulmuş olabilir`);

  const dolgu = govde('function ekranlariHataylaDoldur(', 2500);
  const acikta = [...kaplar].filter((id) => !dolgu.includes(`'${id}'`) && !HATA_DALINDA_BAGLANANLAR.has(id));
  assert.deepEqual(
    acikta,
    [],
    'Portföy ucu patladığında bu kap(lar) kalıcı "Yükleniyor…" kalıyor.\n'
    + 'Ya `ekranlariHataylaDoldur` listesine ekle ya da onu dolduran bağlayıcıyı hata dalında çalıştır.\n'
    + `Açıkta kalanlar: ${JSON.stringify(acikta)}`
  );
});

test('tenant\'a bağlı olmayan bağlayıcılar portföy hatasında da koşuyor', () => {
  // Yukarıdaki allowlist bu satırlara dayanıyor; koşmuyorlarsa liste bahaneye döner.
  const dal = KOD.slice(KOD.indexOf('if (portfolioFailed){'), KOD.indexOf('const esb=byId(\'emptyStart\')'));
  assert.ok(dal.length > 200, 'portföy hata dalı bulunamadı');
  for (const ad of ['account', 'billing', 'admin']) {
    assert.ok(
      dal.includes(`_bind('${ad}'`),
      `Portföy hatasında ${ad} bağlayıcısı koşmuyor; o ekranlar portföyle alakasız olduğu hâlde düşüyor `
      + '(Faturalandırma\'da ölü "Aboneliği Onayla", Yönetim\'de sonsuz dönen halka).'
    );
  }
  assert.match(dal, /ekranlariHataylaDoldur\(/, 'tenant\'a bağlı kaplar doldurulmuyor');
});

// ───────── Paket-bazlı yetki (08-14 sunucu değişikliğinin istemci karşılığı) ─────────

/**
 * ⚠️⚠️ KADEMEYE BAKMAK ARTIK YANLIŞ CEVAP VERİYOR. `services/billing/planLimits.js`
 *    yetkileri satın alınan PAKETE göre hesaplıyor: üç self-servis paketin de
 *    kademesi PRO ama `yapay-zeka-danismanlik` (₺10.000) injector'ı kapatıyor. Panelde
 *    kalan her `plan === 'FREE'` kontrolü o müşteriye "ücretsiz kademedesin"
 *    diyor ve yanlış katmanı işaret ediyor.
 */
test('pakete bağlı kapılar kademeye DEĞİL limitlere bakıyor', () => {
  assert.ok(
    !/_panelPlan/.test(KOD),
    'Kademe temelli kapı (`_panelPlan`) geri gelmiş; paket övergüsünü görmez.'
  );
  assert.match(KOD, /function panelOzellikAcik\(ad\)\{/, 'Ortak yetki kapısı yok.');
  assert.match(KOD, /billingStatus\.usage/, 'Etkin yetki /billing/status → usage yükünden okunmuyor.');
  for (const ozellik of ['injector', 'contentDrafts']) {
    assert.ok(
      new RegExp(`panelOzellikAcik\\('${ozellik}'\\)`).test(KOD),
      `${ozellik} kapısı istemcide kullanılmıyor; kullanıcı ancak 403 alarak öğrenir.`
    );
  }
  /* ⚠️⚠️ RAKİP TARAFI 08-14'TE İKİYE AYRILDI, KAPI DA AYRILDI.
     `competitorsPerSite` artık BOOLEAN BİR KAPI DEĞİL, sayı: FREE'de 1 (eskiden
     0). `panelOzellikAcik('competitorsPerSite') === false` yazan üç yüzey bu
     yüzden sessizce ölü dala dönmüştü ve ölü dalın yanındaki cümleler ücretsiz
     kullanıcıya yanlış şey söylüyordu ("rakipler otomatik keşfediliyor" —
     keşif ücretli). Doğru kapı `competitorDiscovery`; sayı ise ekrana
     BASILMAK için okunuyor. */
  assert.ok(
    !/panelOzellikAcik\('competitorsPerSite'\)/.test(KOD),
    'Rakip sayısı boolean kapı olarak kullanılıyor; FREE\'de 1 olduğu için o dal '
    + 'hiç koşmaz ve yanındaki cümle sessizce yanlışa döner. Kapı: competitorDiscovery.'
  );
  assert.ok(
    /panelOzellikAcik\('competitorDiscovery'\)/.test(KOD),
    'Rakip KEŞFİ kapısı istemcide kullanılmıyor; ücretsiz kullanıcı adayları elle '
    + 'yazması gerektiğini ancak 403 alarak öğrenir.'
  );
  assert.ok(
    /panelLimiti\('competitorsPerSite'\)/.test(KOD),
    'Rakip hakkı sayısı hiçbir yerde okunmuyor; ekran kaç rakip izlendiğini söyleyemez.'
  );
});

test('kota / yetki reddetmeleri ekranda okunabilir hâle geliyor', () => {
  assert.match(govde('async function api(', 1800), /error\.details = data\?\.trace\?\.details/,
    'Sunucunun yapısal hata ayrıntısı (kalan kota, bekleme süresi) istemciye taşınmıyor.');
  const drafts = govde('async function generateDrafts(');
  assert.match(drafts, /PLAN_UPGRADE_REQUIRED/, 'Taslak üretimi 403 kodunu ayırt etmiyor.');
  assert.match(drafts, /details\.usage\.contentDrafts/, '402 dalında kalan kota gösterilmiyor.');
  assert.match(govde('async function runCrawl('), /CRAWL_COOLDOWN/, 'Teknik tarama 429 bekleme süresini göstermiyor.');
});

test('zil etiketi ucun YAZDIĞI alanla aynı şeyi söylüyor', () => {
  // Uç 08-14'te `resolved` yerine `AnomalyLog.readAt` yazmaya geçti: "okundu"
  // artık doğru kelime ve portföy uyarı rozeti YERİNDE kalıyor.
  assert.match(KOD, /Tümünü okundu işaretle/, 'Zil etiketi ucun davranışıyla ayrışmış.');
  assert.ok(!/Tümünü çözüldü işaretle/.test(KOD), 'Etiket "çözüldü" diyor ama uç yalnız okundu işaretliyor.');
});

// ═══════ Ödeme formu: istemci sözleşmesi SUNUCUNUNKİYLE aynı olmak zorunda ═══════

/**
 * ⚠️⚠️ ÖLÇÜLEN ÇIKMAZ (08-14): `gsmNumber` alanında `pattern` YOKTU. Türkiye'de
 *    standart yazım (`05551112233`) istemciden geçiyor, sunucu E.164 istediği
 *    için 400 dönüyor, ödeme ekranındaki "Tekrar dene" ise AYNI profili yeniden
 *    gönderdiği için matematiksel olarak asla başarılı olamıyordu. Aynı döngüyü
 *    tek kelimelik ad da üretiyordu.
 * ⚠️ Nöbetçi tek yönlü DEĞİL: sunucunun deseni dosyadan okunuyor ve istemcinin
 *    kabul ettiği her şeyin sunucuca da kabul edildiği DAVRANIŞ olarak
 *    sınanıyor. Sunucu deseni sıkılaşırsa test kırılır ve istemci de güncellenir.
 */
/* ⚠️ ARTIK REGEX KAZINMIYOR, GERÇEK FONKSİYON ÇAĞRILIYOR (08-19). Sunucu
   telefonu tek bir desenle reddetmiyor; `telefonuE164eCevir` ile ÇEVİRİYOR ve
   çözemediğinde boş dize dönüyor. Deseni metinden okuyan eski yardımcı bu
   sözleşmeyi ifade edemez; üstelik "dosyada şu regex var" demek "sunucu bunu
   kabul ediyor" demek değildi. */
function sunucuKabulEdiyorMu(deger) {
  return telefonuE164eCevir(deger) !== '';
}

function istemciDeseni(ad) {
  const m = KOD.match(new RegExp(`const ${ad} = '(.+?)';`));
  assert.ok(m, `${ad} bulunamadı`);
  return new RegExp(`^(?:${m[1].replace(/\\\\/g, '\\')})$`);
}

test('fatura alan adları sunucunun okuduğu alanlarla birebir', () => {
  const sunucuAlanlari = new Set(
    [...BILLING_PROFILE_JS.matchAll(/clean\(input\.([A-Za-z]+)/g)].map((m) => m[1])
  );
  assert.ok(sunucuAlanlari.size >= 7, 'sunucu alanları ayrıştırılamadı');
  const m = KOD.match(/const FATURA_ALAN_ADLARI = \[(.+?)\];/);
  assert.ok(m, 'FATURA_ALAN_ADLARI bulunamadı');
  const istemciAlanlari = new Set(m[1].split(',').map((x) => x.trim().replace(/'/g, '')).filter(Boolean));
  for (const ad of sunucuAlanlari) {
    assert.ok(istemciAlanlari.has(ad), `sunucu \`${ad}\` okuyor ama istemci göndermiyor: checkout eksik profille başlar`);
  }
  for (const ad of istemciAlanlari) {
    assert.ok(sunucuAlanlari.has(ad), `istemci \`${ad}\` gönderiyor ama sunucu okumuyor: sözleşme ayrışmış`);
  }
});

test('⚠️⚠️ istemcinin geçirdiği HER biçimi sunucu da kabul ediyor', () => {
  /* Bu nöbetçinin tamamı 08-14'te ölçülen çıkmaz için: istemci bir değeri
     geçirip sunucu reddederse, ödeme ekranındaki "Tekrar dene" AYNI profili
     gönderdiği için hata matematiksel olarak asla düzelmiyor. */
  const istemci = istemciDeseni('FATURA_TEL_DESENI');
  const kural = telefonKuraliniGetir();

  for (const ornek of ['05551112233', '02123334455', '08501234567', '+905551112233', '+441234567890', '+12025550123']) {
    assert.ok(istemci.test(ornek), `istemci deseni geçerli bir numarayı reddediyor: ${ornek}`);
    assert.equal(kural(ornek), '', `istemci kuralı geçerli bir numarayı reddediyor: ${ornek}`);
    assert.ok(sunucuKabulEdiyorMu(ornek), `sunucu reddediyor ama istemci geçiriyor: ${ornek}`);
  }
});

test('⚠️⚠️ TÜRK numarası 0 ile yazılıyor, +90 ZORUNLU DEĞİL', () => {
  /* Kullanıcının açık isteği (08-19): Türkiye'de kimse telefonunu ülke koduyla
     yazmıyor. `0` ile yazım istemcide de sunucuda da BİRİNCİL biçim; E.164
     dönüşümü yalnız iyzico sınırında oluyor. */
  const istemci = istemciDeseni('FATURA_TEL_DESENI');
  assert.ok(istemci.test('05551112233'), '0 ile yazım istemcide reddediliyor');
  assert.ok(sunucuKabulEdiyorMu('05551112233'), '0 ile yazım sunucuda reddediliyor');
  assert.equal(telefonuE164eCevir('05551112233'), '+905551112233', 'iyzico ülke kodu istiyor, dönüşüm yapılmamış');

  /* Görünen sözleşme de 0 demeli: alanın `title` ve ipucu metni kullanıcıya
     hangi biçimi beklediğimizi söyleyen tek yer. */
  for (const ad of ['FATURA_TEL_BASLIK', 'FATURA_TEL_IPUCU']) {
    const m = KOD.match(new RegExp(`const ${ad} = '(.+?)';`));
    assert.ok(m, `${ad} bulunamadı`);
    assert.match(m[1], /05551112233/, `${ad} artık 0 ile yazımı örneklemiyor`);
    assert.ok(!/\+90\d/.test(m[1]), `${ad} hâlâ +90'lı biçimi dayatıyor: ${m[1]}`);
  }
});

/** `telefonKuraliniUygula`yı sahte bir alanla çalıştırıp hata metnini döndürür. */
function telefonKuraliniGetir() {
  const onEk = bildirimKaynagi('const TR_ALAN_KODLARI', 'function trAboneNumarasiMi(')
    + fonksiyonKaynagi('function trAboneNumarasiMi(')
    + `\nconst FATURA_TEL_BASLIK = ${JSON.stringify('biçim hatası')};\n`;
  const uygula = calistirilabilirFonksiyon('function telefonKuraliniUygula(', onEk);
  return (deger) => {
    let mesaj = '';
    uygula({ name: 'gsmNumber', value: String(deger), setCustomValidity: (m) => { mesaj = m; } });
    return mesaj;
  };
}

/** Telefon normalizasyonu, alan kodu listesiyle birlikte gerçek kaynaktan. */
function telefonNormalizeGetir() {
  const onEk = bildirimKaynagi('const TR_ALAN_KODLARI', 'function trAboneNumarasiMi(')
    + fonksiyonKaynagi('function trAboneNumarasiMi(');
  return calistirilabilirFonksiyon('function telefonNormalize(', onEk);
}

test('istemci normalizasyonu her Türk yazımını 0 biçimine topluyor', () => {
  const normalize = telefonNormalizeGetir();
  const beklenen = {
    '05551112233': '05551112233',
    '0555 111 22 33': '05551112233',
    '(0555) 111-22-33': '05551112233',
    '5551112233': '05551112233',
    '905551112233': '05551112233',
    '00905551112233': '05551112233',
    '+90 555 111 22 33': '05551112233',
    '0212 555 12 34': '02125551234',
    '0850 123 45 67': '08501234567',
  };
  for (const [ham, bek] of Object.entries(beklenen)) {
    const sonuc = normalize(ham);
    assert.equal(sonuc, bek, `"${ham}" → "${sonuc}" (beklenen "${bek}")`);
    assert.ok(sunucuKabulEdiyorMu(sonuc), `"${sonuc}" sunucudan geçmiyor; 400 çıkmazı geri gelir`);
  }
  /* ⚠️ Yurt dışı numarasına DOKUNULMUYOR: ülke kodunu kullanıcı yazmışsa
     doğrusunu o biliyor. */
  assert.equal(normalize('+447911123456'), '+447911123456');
  // Bilinmeyen biçime uydurma ülke kodu EKLENMEZ.
  assert.equal(normalize('12'), '12');
  assert.equal(normalize(''), '');
});

/* ⚠️⚠️ 08-14 DENETİM ÖLÇÜMÜ: fonksiyonun yorumu "bilinmeyen biçime dokunmaz"
   diyordu ama ÜÇ yaygın yabancı ulusal yazım +90 alıp sunucudan GEÇİYORDU
   (UK 07911…, DE 0170…, US 2025550123). Sonuç, var olabilecek bir Türk
   numarası: fatura ve 3-D Secure SMS'i yanlış kişiye gidebilirdi. */
test('⚠️⚠️ yabancı ulusal yazımlara uydurma +90 EKLENMİYOR', () => {
  const normalize = telefonNormalizeGetir();
  const kural = telefonKuraliniGetir();
  const yabanci = {
    '07911 123456': 'UK mobil',
    '0170 1234567': 'DE mobil',
    2025550123: 'US 10 hane',
    '8 916 123 45 67': 'RU',
    '06 12 34 56 78': 'FR',
    3331234567: 'IT mobil',
  };
  for (const [ham, nereden] of Object.entries(yabanci)) {
    const sonuc = normalize(ham);
    assert.ok(!String(sonuc).startsWith('+90'), `${nereden} numarasına +90 eklenmiş: "${sonuc}"`);
    assert.ok(!sunucuKabulEdiyorMu(sonuc), `${nereden} ("${ham}") → "${sonuc}" sunucudan geçiyor: uydurma ülke kodu YANLIŞ numara üretir`);
    /* ⚠️ İstemci de reddetmeli: `pattern` yalnız ŞEKLE bakıyor ve DE'nin
       `01701234567` yazımı `0[0-9]{10}` desenine UYUYOR. Alan kodu kuralı
       olmasaydı kullanıcı formu gönderir, sunucudan 400 alır ve "Tekrar dene"
       döngüsüne düşerdi. */
    assert.notEqual(kural(sonuc), '', `${nereden} ("${sonuc}") istemcide kırmızı satır üretmiyor`);
  }
});

test('ad alanı tek kelimeyi reddediyor (sunucu ad+soyad istiyor)', () => {
  assert.match(
    BILLING_PROFILE_JS,
    /contactName\.split\(' '\)\.filter\(Boolean\)\.length < 2/,
    'sunucudaki ad kuralı değişmiş; istemci deseni de gözden geçirilmeli'
  );
  const istemci = istemciDeseni('FATURA_AD_DESENI');
  assert.ok(!istemci.test('Ahmet'), 'tek kelimelik ad geçiyor: sunucu 400 verir ve kullanıcı sebebini göremez');
  assert.ok(istemci.test('Ad Soyad'), 'iki kelimelik ad reddediliyor');
  assert.ok(istemci.test(' Ad Soyad '), 'baştaki/sondaki boşluk reddediliyor (iki taraf da trim ediyor)');
});

test('her fatura formu telefon/ad desenini taşıyor', () => {
  /* ⚠️ 08-19'a kadar ÜÇ form vardı; üçüncüsü (`faturaAlanlari`) ölü
     `renderBilling` ekranına aitti ve o gün silindi. İDDİA DEĞİŞMEDİ: panelde
     KAÇ fatura formu varsa hepsi aynı istemci doğrulamasını taşımak zorunda,
     yoksa sunucu 400 döner ve kullanıcı sebebini göremez. Liste yeni bir form
     eklendiğinde büyümeli. */
  for (const fn of ['function faturaAlanlariPanel(', 'function faturaAlanlariSihirbaz(']) {
    // ⚠️ `fonksiyonKaynagi`: sabit pencere komşu fonksiyona taşıyordu (gerekçe tanımında).
    const g = fonksiyonKaynagi(fn);
    assert.match(g, /FATURA_TEL_DESENI/, `${fn} telefon desenini taşımıyor`);
    assert.match(g, /FATURA_AD_DESENI/, `${fn} ad desenini taşımıyor`);
    assert.match(g, /name="gsmNumber"|'gsmNumber'/, `${fn} telefon alanını basmıyor`);
  }
});

test('/odeme 400 aldığında "Tekrar dene" değil forma dönüş gösteriyor', () => {
  assert.match(ODEME_KOD, /hataDurumu === 400 \? duzeltmeYoluHazirla\(/,
    '400 dalı forma dönüş yolunu hazırlamıyor: aynı bozuk profil sonsuza kadar yeniden gönderilir.');
  assert.match(ODEME_KOD, /const tekrarGoster = !abonelikVar && !duzeltVar/,
    'forma dönüş varken "Tekrar dene" de basılıyor; ikisi aynı ekranda çelişir.');
  assert.match(ODEME_KOD, /okami:odeme-duzelt/, 'düzeltme notu paneldeki forma taşınmıyor.');
  // Panel tarafı: not okunuyor ve alanlar geri dolduruluyor.
  assert.match(govde('function faturaFormunuDoldur(', 1400), /ODEME_ISTEK_ANAHTARI/,
    'form değerleri son checkout isteğinden geri yüklenmiyor (yedi alan baştan doldurulur).');
  assert.ok(
    !/FATURA_ALAN_ADLARI[\s\S]{0,400}caymaOnayi/.test(govde('function faturaFormunuDoldur(', 1400)),
    'cayma onayı kutusu geri dolduruluyor: açık rıza her denemede yeniden alınmalı.'
  );
  for (const fn of ['async function bindBilling(', 'function wireOnboardingWizard(']) {
    assert.match(govde(fn, 17000), /faturaFormunuDoldur\(/, `${fn} formu geri doldurmuyor`);
  }
});

test('ödeme sayfasında genel "Panele dön" düğmesi yok ama her dalın çıkışı var', () => {
  assert.ok(
    !/>Panele dön</.test(ODEME_KOD),
    'checkout ekranına genel "Panele dön" düğmesi geri gelmiş (08-14 kullanıcı isteğiyle kaldırıldı).'
  );
  const g = ODEME_KOD.slice(ODEME_KOD.indexOf('function hataGoster('), ODEME_KOD.indexOf('function adimlariCiz'));
  assert.match(g, /if \(!eylemler\.length\)/,
    'eylemsiz dal koruması yok: yeni bir çağrı biçimi kullanıcıyı ekranda kilitleyebilir.');
  assert.match(g, /Planımı gör/, '409 dalında anlamlı devam yolu yok.');
  assert.match(ODEME_KOD, /Fatura bilgilerini gir/, '"Ödeme bilgileri bulunamadı" dalı çıkışsız kalmış.');
});

/* ═══════ Vazgeçme bağlantısı: geldiği yere dönüyor ═══════
   ⚠️⚠️ 08-14 KULLANICI DÜZELTMESİ: üst çubuktaki bağlantı "Vazgeç ve panele dön"
      diyip koşulsuz `/dashboard`a gidiyordu ("bu kısım panele dön olmamalı hesap
      kısmına geri atmalı"). Ödemeden vazgeçen kullanıcı panelin genel bakışına
      düşünce akış bitmiş gibi görünüyordu. İddia METİN DEĞİL DAVRANIŞ:
      `donusHedefi` ve `vazgecBaglantisiniKur` gerçek kaynaktan koşuyor. */
function odemeFonksiyonu(imza, ekBaglam = {}) {
  const at = ODEME_KOD.indexOf(imza);
  assert.notEqual(at, -1, `odeme.js fonksiyonu bulunamadı: ${imza}`);
  let i = ODEME_KOD.indexOf('{', ODEME_KOD.indexOf(')', at));
  i += 1;
  let derinlik = 1;
  while (i < ODEME_KOD.length && derinlik > 0) {
    if (ODEME_KOD[i] === '{') derinlik += 1;
    else if (ODEME_KOD[i] === '}') derinlik -= 1;
    i += 1;
  }
  const adlar = Object.keys(ekBaglam);
  // eslint-disable-next-line no-new-func
  return new Function(...adlar, `${ODEME_KOD.slice(at, i)}\nreturn ${imza.replace(/^function\s+/, '').replace(/\(.*$/, '')};`)(
    ...adlar.map((k) => ekBaglam[k]),
  );
}

test('ödemeden vazgeçen kullanıcı PANELE değil geldiği fatura ekranına dönüyor', () => {
  const donusHedefi = odemeFonksiyonu('function donusHedefi(');

  const sihirbaz = donusHedefi({ sihirbaz: true, packageId: 'plan-pro' });
  assert.equal(sihirbaz.yol, '/dashboard',
    'sihirbazdan gelen kullanıcı fatura adımına dönmüyor. /dashboard + paket anahtarı, route() içinde\n'
    + 'sihirbazı DOĞRUDAN fatura/ödeme adımında yeniden kuruyor (saklananOdemePaketi).');
  assert.equal(sihirbaz.packageId, 'plan-pro', 'paket taşınmıyor: kullanıcı sihirbaza değil boş panele düşer.');

  for (const baglam of [{ sihirbaz: false, packageId: 'plan-pro' }, { sihirbaz: true }, null]) {
    assert.equal(donusHedefi(baglam).yol, '/billing',
      `panelden gelen (ya da bağlamı bilinmeyen) kullanıcı Faturalandırma'ya dönmüyor: ${JSON.stringify(baglam)}`);
  }

  for (const h of [sihirbaz, donusHedefi(null)]) {
    assert.ok(!/panele/i.test(h.etiket),
      `bağlantı hâlâ "panele dön" diyor: "${h.etiket}". Kullanıcı bu metni değiştirtti.`);
    assert.ok(h.etiket.length >= 8, 'vazgeçme bağlantısının metni yok.');
  }
});

test('vazgeçme bağlantısı hedefi ve izi TIKLAMA anında bırakıyor (sayfa açılışında değil)', () => {
  const yazilanlar = new Map();
  const depo = {
    getItem: (k) => (yazilanlar.has(k) ? yazilanlar.get(k) : null),
    setItem: (k, v) => { yazilanlar.set(k, String(v)); },
    removeItem: (k) => { yazilanlar.delete(k); },
  };
  const baglanti = {
    _oz: {}, _metin: '', _dinleyici: null,
    setAttribute(k, v) { this._oz[k] = String(v); },
    getAttribute(k) { return Object.prototype.hasOwnProperty.call(this._oz, k) ? this._oz[k] : null; },
    set textContent(v) { this._metin = String(v); },
    get textContent() { return this._metin; },
    addEventListener(tur, fn) { if (tur === 'click') this._dinleyici = fn; },
  };
  /* Dönüş işareti `localStorage`da yaşıyor (3DS yeni bağlam açabiliyor), paket
     izi `sessionStorage`da. İkisi ayrı depo, testte de ayrı. */
  const kalici = new Map();
  const kaliciDepo = {
    getItem: (k) => (kalici.has(k) ? kalici.get(k) : null),
    setItem: (k, v) => { kalici.set(k, String(v)); },
    removeItem: (k) => { kalici.delete(k); },
  };
  const izBirak = odemeFonksiyonu('function donusIzleriniBirak(', {
    sessionStorage: depo, localStorage: kaliciDepo,
    PAKET_ANAHTARI: 'okami:odeme-paketi', DONUS_ANAHTARI: 'okami:odeme-donus',
  });
  const kur = odemeFonksiyonu('function vazgecBaglantisiniKur(', {
    document: { getElementById: (id) => (id === 'sfVazgec' ? baglanti : null) },
    sessionStorage: depo,
    PAKET_ANAHTARI: 'okami:odeme-paketi',
    donusHedefi: odemeFonksiyonu('function donusHedefi('),
    donusIzleriniBirak: izBirak,
  });

  // Checkout oturumu açılmış gibi: dönüş işareti duruyor (oturumAcildi bırakır).
  kalici.set('okami:odeme-donus', JSON.stringify({ t: Date.now(), paket: 'plan-pro' }));

  kur({ sihirbaz: true, packageId: 'plan-pro' });
  assert.equal(baglanti.getAttribute('href'), '/dashboard', 'bağlantının adresi bağlama göre yazılmıyor.');
  assert.ok(!/panele/i.test(baglanti.textContent), `bağlantı metni hâlâ panele yolluyor: "${baglanti.textContent}"`);
  assert.equal(yazilanlar.size, 0,
    'paket anahtarı SAYFA AÇILIŞINDA yazılmış. O anahtar yazıldığı andan itibaren yaşıyor: ödemesini\n'
    + 'TAMAMLAYAN kullanıcı bile bir sonraki panel ziyaretinde ödeme adımına fırlatılırdı.');
  assert.ok(kalici.has('okami:odeme-donus'), 'dönüş işareti sayfa açılışında silinmiş; silme YALNIZ vazgeçme anında olmalı.');

  assert.equal(typeof baglanti._dinleyici, 'function', 'tıklama işleyicisi bağlanmamış: paket anahtarı hiç yazılmaz.');
  baglanti._dinleyici();
  assert.equal(yazilanlar.get('okami:odeme-paketi'), 'plan-pro', 'vazgeçince paket izi bırakılmıyor: kullanıcı boş panele düşer.');
  /* ⚠️⚠️ TARAYICIDA ÖLÇÜLDÜ (08-14): işaret kalınca panel `odemeDonusunuIsle`ye
     giriyor ve vazgeçen kullanıcıya "Ödemen henüz doğrulanmadı. Banka onayı
     gecikmiş olabilir…" diyordu. Ortada ödeme yok; kullanıcı kart bilgisi bile
     girmeden çıktı. */
  assert.ok(!kalici.has('okami:odeme-donus'),
    'vazgeçince ödeme DÖNÜŞ İŞARETİ silinmiyor: panel bu ziyareti ödeme dönüşü sanıp\n'
    + '"Ödemen henüz doğrulanmadı, banka onayı gecikmiş olabilir" diyor. Ödeme hiç denenmedi.');

  // Panelden gelen (sihirbazsız) kullanıcıda da işaret temizlenmeli, paket izi yazılmamalı.
  kalici.set('okami:odeme-donus', '{"t":1}');
  izBirak({ sihirbaz: false, packageId: '', yol: '/billing' });
  assert.ok(!kalici.has('okami:odeme-donus'), 'panel bağlamında dönüş işareti kalıyor.');
});

test('400 dalı ile vazgeçme bağlantısı AYNI hedef mantığını paylaşıyor', () => {
  assert.match(ODEME_KOD, /function duzeltmeYoluHazirla\([\s\S]{0,600}donusHedefi\(istek\)/,
    '400 dalı kendi yol mantığını taşıyor: iki yer ayrışırsa biri düzeltilip diğeri unutulur (bu dosyada yaşandı).');
  assert.match(ODEME_KOD, /vazgecBaglantisiniKur\(istek\)/, 'vazgeçme bağlantısı hiç kurulmuyor (statik yedek metin kalır).');
});

// ═══════ Teknik tarama: başarısızlığa "tamamlandı" denmiyor ═══════

test('teknik tarama patladığında yeşil "tamamlandı" toast\'ı çıkmıyor', () => {
  const g = govde('async function runCrawl(', 3200);
  assert.match(g, /r\.skipped === true/, 'yanıt gövdesindeki `skipped` okunmuyor (sunucu 200 + skipped döndürebiliyordu).');
  assert.match(g, /r\.error === true/, 'gövdedeki `error` bayrağı okunmuyor.');
  const kapiAt = g.indexOf('skipped === true');
  const tamamAt = g.indexOf('Teknik tarama tamamlandı');
  assert.ok(kapiAt !== -1 && tamamAt > kapiAt,
    'başarı toast\'ı başarısızlık kapısının ÖNÜNDE: patlayan tarama yine "tamamlandı" der.');
  const dal = g.slice(kapiAt, tamamAt);
  assert.match(dal, /return;/, 'başarısızlık dalı erken dönmüyor; akış başarı toast\'ına düşer.');
  assert.match(dal, /teknikNotu\(/, 'sebep ekranda kalmıyor (toast 4 saniyede kayboluyor).');
});

// ═══════ Klavye: Escape odağı kaybetmiyor ═══════

test('Escape ile kapanan menü odağı açan düğmeye geri veriyor', () => {
  const at = KOD.indexOf("document.body.dataset.okpEsc='1'");
  assert.notEqual(at, -1, 'Escape işleyicisi bulunamadı');
  const g = KOD.slice(at, at + 1600);
  assert.match(g, /document\.activeElement/,
    'Escape odağın nerede olduğuna bakmıyor; kapanan kabın içindeki odak <body>ye düşer.');
  for (const id of ['hambBtn', 'profileBtn', 'bellBtn', 'tenantBtn']) {
    assert.ok(g.includes(id), `Escape sonrası odak ${id} düğmesine dönmüyor`);
  }
  assert.match(g, /b\.focus\(\)/, 'odak hiçbir düğmeye verilmiyor.');
});

// ═══════ Sihirbaz yenilemeye dayanıklı ═══════

test('sihirbaz durumu yenilemeye dayanıklı (parola saklanmadan)', () => {
  const m = KOD.match(/const SIHIRBAZ_SAKLANAN_ALANLAR = \[([\s\S]*?)\];/);
  assert.ok(m, 'saklanan alan listesi yok: sihirbaz hâlâ saf bellek içi.');
  const alanlar = m[1].split(',').map((x) => x.trim().replace(/'/g, '')).filter(Boolean);
  for (const ad of ['step', 'url', 'businessName', 'sector', 'city', 'competitors']) {
    assert.ok(alanlar.includes(ad), `yeniden girilmesi zahmetli alan saklanmıyor: ${ad}`);
  }
  for (const yasak of ['password', 'sifre', 'token']) {
    assert.ok(!alanlar.some((a) => a.toLowerCase().includes(yasak)), `hassas alan saklanıyor: ${yasak}`);
  }
  const yaz = govde('function sihirbazDurumunuYaz()', 900);
  assert.match(yaz, /step\) >= 1/, 'hesap adımı (parola formu) da kaydediliyor.');
  /* ÖDEME ADIMI ARTIK KAYDEDİLİYOR (08-15). Burada tersi doğrulanıyordu: kayıt
     atlansın, yoksa "kullanıcı her panel ziyaretinde ödeme ekranına geri fırlar"
     deniyordu. O gerekçe sihirbaz kendi adresine (`/kurulum`) taşınınca
     geçersiz kaldı; panel adresleri kaydı hiç okumuyor, yani panel ziyareti
     sihirbazı açamıyor. Kapı dururken ödeme adımında F5 yapan kullanıcı
     ilerlemesini kaybediyordu. Yerini `test/sihirbaz-kendi-adresi.test.js`
     içindeki nöbetçi aldı. */
  assert.doesNotMatch(yaz, /odemeBekliyor\) return/,
    'ödeme adımını kaydetmeyen kapı geri konmuş: o adımda F5 yapan kullanıcı sihirbazı kaybeder.');
  assert.match(govde('function renderOnboardingWizard(', 900), /sihirbazDurumunuYaz\(\)/,
    'durum tek huniden (render) yazılmıyor; yeni adımda unutulur.');
  const rota = govde('function route()', 6000);
  assert.match(rota, /sihirbazDurumunuOku\(\)/, 'route() yarım kalan sihirbazı geri yüklemiyor.');
  /* ⚠️ HANGİ YOLLARIN geri yüklediği burada değil, DAVRANIŞSAL olarak
     `test/panel-sihirbaz-kalicilik.test.js` içinde ölçülüyor (gerçek karar bloğu
     çıkarılıp çalıştırılıyor). Burada yalnız kaydın var olduğu doğrulanıyor. */
  const silSayisi = (KOD.match(/sihirbazDurumunuSil\(\)/g) || []).length;
  assert.ok(silSayisi >= 3,
    `kayıt yeterince yerde silinmiyor (${silSayisi}); kurulum bitince ve çıkışta silinmezse bitmiş bir kurulum\n`
    + '/register ziyaretinde yeniden açılır. (Adımlardaki "bilerek çıkış" düğmesi 08-14 kullanıcı kararıyla kaldırıldı.)');
});

// ═══════ Sunucu sözleşmesi değişiklikleri (d0985b1) ═══════

test('zil rozeti gerçek okunmamış sayısına bağlı (liste 12 ile sınırlı)', () => {
  const g = govde('async function loadNotifications(', 3000);
  assert.match(g, /r\.unread/, 'rozet hâlâ liste uzunluğundan geliyor; liste en fazla 12 kayıt döndürüyor.');
  assert.ok(
    !/dot\.style\.display = list\.length/.test(g),
    'nokta liste uzunluğuna bağlı: 12\'den fazla okunmamış uyarıda yanlış sayı gösterir.'
  );
  assert.match(g, /hasMore/, '"daha eski uyarılar var" bilgisi kullanılmıyor.');
});

test('içerik taslağı kotasının birimi sunucudan okunuyor', () => {
  assert.match(govde('async function bindBilling(', 40000), /unitLabel/,
    'birim kodda sabit: kota ÜRETİM sayıyor, bir üretim 3 taslağa kadar çıkıyor.');
  assert.match(govde('async function generateDrafts(', 1800), /unitLabel/,
    '402 mesajı hâlâ "taslak" diyor; kullanıcı kalan hakkını yanlış okur.');
});

/* ═══════ Kullanım & kota listesi: GERÇEK kaynak, gerçek yük ═══════
   ⚠️ Bu blok `bindBilling` içindeki kullanım listesini kaynaktan çıkarıp
      ÇALIŞTIRIYOR. İddialar üretilen HTML üzerinde ve tamamı yükten geliyor
      (sayılar + `unitLabel`), yani panelin kopyası değişse de test doğru
      kalıyor; kopan tek şey sözleşme olursa kırmızı veriyor. */
function kullanimListesiCiz(usage) {
  const bas = KOD.indexOf("const donem = { MONTHLY:'ay'");
  const isaret = KOD.indexOf('Rezerve edilenler başlamış', bas);
  /* ⚠️ Bitişi ilk noktalı virgülden ARAMA: o cümlenin İÇİNDE noktalı virgül var
     ve dilim dizenin ortasından kesiliyordu (SyntaxError). Kapanış dizenin
     kendi sonu. */
  const kapanis = KOD.indexOf("</div>';", isaret);
  const son = kapanis + "</div>';".length;
  assert.ok(bas !== -1 && isaret > bas && kapanis > isaret, 'kullanım listesi bloğu bulunamadı (bindBilling yeniden yazılmış olabilir).');
  // eslint-disable-next-line no-new-func
  return new Function('u', '_panelYetki', 'usageEl',
    `${fonksiyonKaynagi('function esc(')}\n${KOD.slice(bas, son)}\nreturn usageEl.innerHTML;`)(usage, null, {});
}

const TEMEL_KULLANIM = {
  sites: { used: 1, reserved: 0, limit: 3 },
  manualScans: { used: 0, reserved: 0, limit: 5, period: 'MONTHLY' },
  contentDrafts: { used: 2, reserved: 0, limit: 30, unitLabel: 'üretim', draftsPerRun: 3 },
};

/* ⚠️⚠️ 08-14 DENETİM BULGUSU: sunucu `usage.boostRuns` kovasını ekledi ve Boost
   üretimini plan + kota kapısının arkasına aldı; panel bu alanı SIFIR kez
   okuyordu. Kapı kapandığında kullanıcıya giden tek işaret sunucu logu idi:
   ürünün ana vaadi (site değişince yapısal sinyaller yeniden üretilir) sessizce
   duruyor, panel eski varlıkları güncelmiş gibi göstermeye devam ediyordu. */
test('Boost üretim kotası Faturalandırma ekranında basılıyor (birim sunucudan)', () => {
  const html = kullanimListesiCiz({
    ...TEMEL_KULLANIM,
    boostRuns: { used: 3, reserved: 1, limit: 30, unitLabel: 'üretim koşusu', period: 'MONTHLY' },
  });
  assert.match(html, /4 \/ 30 üretim koşusu/,
    'Boost kotası basılmıyor (ya da kullanılan+rezerve toplanmıyor). Kapı kapandığında kullanıcı sebebi göremez.');
  assert.ok(!/\/ 90 /.test(html) && !/12 \/ /.test(html),
    'koşu sayısı varlıkla ÇARPILMIŞ: bir koşu üç varlık yazıyor ama kota KOŞU sayıyor.');
});

test('Boost kotası kapalı planda "kapalı", alan hiç yokken SESSİZ', () => {
  const kapali = kullanimListesiCiz({
    ...TEMEL_KULLANIM,
    boostRuns: { used: 0, reserved: 0, limit: 0, unitLabel: 'üretim koşusu', period: 'MONTHLY' },
  });
  assert.equal((kapali.match(/bu pakette kapalı/g) || []).length, 1,
    'limit 0 iken "bu pakette kapalı" satırı yok (ya da fazladan var): FREE kullanıcı üretimin neden durduğunu göremiyor.');

  const yok = kullanimListesiCiz({ ...TEMEL_KULLANIM });
  assert.equal((yok.match(/bu pakette kapalı/g) || []).length, 0,
    'alan hiç gelmediğinde "kapalı" deniyor: veri yokluğunu ölçüm gibi sunmak bu deponun kapattığı hata sınıfı.');
  assert.ok(!/üretim koşusu/.test(yok), 'alan yokken Boost satırı yine de basılıyor.');
});

test('sunucunun kullanım sözleşmesi panelin okuduğu alanları hâlâ veriyor', () => {
  const usageService = readFileSync(path.join(ROOT, 'services', 'billing', 'usageService.js'), 'utf8');
  /* ⚠️ ALAN ADLARINA bakılıyor, etiket METNİNE değil: birim yazısı sunucunun
     kararı ve panel onu yükten okuyor. Metni kilitlemek iki tarafı gereksiz
     yere birbirine bağlardı. */
  for (const alan of ['boostRuns:', 'contentDrafts:', 'unitLabel:', 'draftsPerRun:']) {
    assert.ok(usageService.includes(alan), `sunucu sözleşmesi kaymış, panel bu alanı okuyor: ${alan}`);
  }
  const boostBlok = usageService.slice(usageService.indexOf('boostRuns: {'));
  assert.match(boostBlok.slice(0, 400), /unitLabel:/,
    'boostRuns kovası birim etiketi göndermiyor; panel birimi koda sabitlemek zorunda kalır (koşu ≠ varlık).');
});

/* ═══════ Teknik tarama sebebi GERÇEKTEN kalıcı ═══════
   ⚠️ Kod "kalıcı" diyordu ama kalıcılık yalnız toast'a göreydi: `bindSeo` her
      koştuğunda (tenant değiştirip dönmek, "Tekrar dene", ekran geçişi) aynı
      düğümün üzerine yazıyordu ve sebep kayboluyordu. */
test('teknik tarama hata sebebi yeniden çizimde kayboluyor mu (hayır) ve tenant\'a sızıyor mu (hayır)', () => {
  const yap = (sonHata) => {
    // eslint-disable-next-line no-new-func
    const fn = new Function('_teknikSonHata', `${fonksiyonKaynagi('function seoTeknikNotuYaz(')}\nreturn seoTeknikNotuYaz;`)(sonHata);
    const el = { textContent: '' };
    const root = { querySelector: (s) => (s === '#seoTechMeta' ? el : null) };
    return { fn, el, root };
  };
  const hata = { tid: 't1', metin: 'Son deneme başarısız: Siteye ulaşılamadı.' };

  const a = yap(hata);
  a.fn(a.root, 't1', 'Son tarama: dün · 12 sayfa');
  assert.ok(a.el.textContent.includes('Son deneme başarısız'),
    'yeniden çizim sebebi siliyor: kullanıcı taramanın neden başarısız olduğunu bir daha göremez.');
  assert.ok(a.el.textContent.includes('Son tarama'), 'temel bilgi (son tarama damgası) kayboluyor.');

  const b = yap(hata);
  b.fn(b.root, 't2', 'Son tarama: dün · 4 sayfa');
  assert.ok(!b.el.textContent.includes('Son deneme başarısız'),
    'bir sitenin hatası BAŞKA sitenin kartında görünüyor: panel yalan söylüyor.');

  const bind = fonksiyonKaynagi('async function bindSeo(');
  assert.ok((bind.match(/seoTeknikNotuYaz\(root, tid,/g) || []).length >= 2,
    'bindSeo teknik satırı doğrudan yazıyor: sebep ilk yeniden çizimde kaybolur.');
  assert.match(fonksiyonKaynagi('async function runCrawl('), /_teknikSonHata = \{/,
    'runCrawl sebebi saklamıyor; kalıcılık iddiası yine yalnız toast\'a göre olur.');
});

test('plan değişimi tahsilatın sürdüğünü operatöre söylüyor', () => {
  const g = govde('function wireAdminActions(', 3200);
  assert.match(g, /activeSubscription/,
    'plan değişimi yanıtı okunmuyor: iyzico aboneliği canlıyken operatör "kapattım" sanıyor.');
  assert.match(g, /subscriptionLookupFailed/, 'abonelik okunamadığı durum sessiz geçiliyor.');
  assert.match(g, /admPlanUyari/, 'uyarı toast ile veriliyor: 4 saniyede kaybolan bir tahsilat uyarısı yetersiz.');
});

test('site seçici Genel Bakış hero\'sunda (09-01 kullanıcı kararı, 08-14\'ün TERSİ)', () => {
  /* ⚠️⚠️ BU İDDİA 09-01\'DE TERSİNE ÇEVRİLDİ VE SEBEBİ KAYDA GEÇİYOR.
     08-14\'te seçici hero\'dan üst çubuğa TAŞINMIŞTI; gerekçe şuydu: "hero
     içindeyken yalnız Genel Bakış\'ta görünüyordu, diğer beş ekranda site
     değiştirilemiyordu".
     ⚠️ Kullanıcı 09-01\'de bunun tersini istedi ve iki kez söyledi: "tenant
        seçimi sadece genelde olsun, diğer kısımlarda gözükmemeli" ·
        "bilgisayarda ve büyük ekranlarda tenant seçimi aynı şekilde sadece
        genelde olmalı".
     ⚠️⚠️ ÖDÜN AÇIK VE KABUL EDİLDİ: başka bir ekrandayken site değiştirmek
        için önce Genel Bakış\'a dönmek gerekiyor. Diğer ekranlar hangi siteye
        bakıldığını kendi alt başlıklarında zaten yazıyor, yani kullanıcı
        yanlış siteye baktığını fark edebiliyor; değiştirmek bir dokunuş
        uzakta (alt çubukta "Genel").
     ⚠️ Bu not silinmesin: aynı kararın 08-14\'te ters yönde alındığını bilmek,
        bir sonraki turda "neden burada değil" sorusunu ölçmeden yanıtlatır. */
  const heroBas = KOD.indexOf('<section class="hero">');
  const heroSon = KOD.indexOf('</section>', heroBas);
  assert.ok(heroBas !== -1 && heroSon > heroBas, 'hero bloğu ayrıştırılamadı');
  assert.match(KOD.slice(heroBas, heroSon), /id="tenantBtn"/,
    'Tenant seçici Genel Bakış hero\'sunda değil (09-01 kullanıcı kararı).');

  const ustCubuk = KOD.slice(KOD.indexOf('<header class="topbar">'), KOD.indexOf('</header>'));
  assert.doesNotMatch(ustCubuk, /id="tenantBtn"/,
    'Tenant seçici üst çubuğa geri dönmüş: kullanıcı onu yalnız Genel Bakış\'ta istedi.');
});

/**
 * ⚠️⚠️ SUNUCUNUN HER FATURA HATASI BİR ALANA DÜŞMELİ.
 *
 * ÖLÇÜLEN KIRILMA (08-19): telefon hatasının metni değişti
 * ("Telefon numarası ülke koduyla…" → "Geçerli bir telefon numarası gerekli…")
 * ve paneldeki eşleştirme anahtarı büyük harfli `'Telefon'` olduğu için eşleşme
 * SESSİZCE düştü. Hata kutusu üstte duruyordu, yani kullanıcı bir şeyin yanlış
 * olduğunu görüyordu ama HANGİ alanın yanlış olduğunu görmüyordu; formda dört
 * alan var ve hepsini tek tek denemek gerekiyordu.
 *
 * Bağ metin üzerinden kurulu (sunucu alan adı göndermiyor), o yüzden bir
 * nöbetçi şart: sunucunun fırlattığı HER mesaj panelin anahtarlarından birine
 * düşüyor mu.
 */
test('⚠️⚠️ sunucunun her fatura hata mesajı panelde bir ALANA eşleşiyor', () => {
  const mesajlar = [...BILLING_PROFILE_JS.matchAll(/new AppError\(\s*'([^']+)'/g)].map((m) => m[1]);
  assert.ok(mesajlar.length >= 4, `sunucu hata mesajları ayrıştırılamadı (${mesajlar.length})`);

  const m = KOD.match(/const eslesme = \[([\s\S]*?)\]\.find/);
  assert.ok(m, 'panel eşleştirme listesi bulunamadı');
  const anahtarlar = [...m[1].matchAll(/\['([^']+)', '([^']+)'\]/g)].map((x) => ({ anahtar: x[1], alan: x[2] }));
  assert.ok(anahtarlar.length >= 4, 'panel eşleştirme listesi ayrıştırılamadı');

  /* ⚠️⚠️ PANELİN KENDİ KARŞILAŞTIRMASI ÇALIŞTIRILIYOR, TESTİN KOPYASI DEĞİL.
     İlk yazımda burada testin kendi `kucult` yardımcısı vardı ve nöbetçi
     yalancı yeşildi: panel büyük/küçük harfe duyarlı hâline geri döndürülse
     bile test geçiyordu, çünkü ölçtüğü şey panelin davranışı değildi. Aynı
     sınıfı bu depoda bugün üçüncü kez düzeltiyoruz (govde/fonksiyonKaynagi,
     .gbtn cascade, burası): bir nöbetçi kuralı değil SONUCU ölçmeli. */
  const eslestirBlok = KOD.match(/const kucult = [\s\S]*?\]\.find\(\(c\) => [^;]+\);/);
  assert.ok(eslestirBlok, 'panel eşleştirme mantığı ayrıştırılamadı');
  // eslint-disable-next-line no-new-func
  const panelEslestir = new Function('mesaj', `${eslestirBlok[0]}\nreturn eslesme || null;`);

  for (const mesaj of mesajlar) {
    const bulundu = panelEslestir(mesaj);
    assert.ok(
      bulundu,
      `sunucu hatası hiçbir alana düşmüyor: "${mesaj}". Panel anahtarları: `
      + `${anahtarlar.map((a) => a.anahtar).join(', ')}. Kullanıcı hangi alanı düzelteceğini göremez.`,
    );
  }

  /* Ters yön: panelin beklediği alan formda gerçekten var mı. Olmayan bir alana
     eşleşen hata `form.elements[ad]` null döndürür ve satır hiç basılmaz. */
  const alanListesi = KOD.match(/const FATURA_ALAN_ADLARI = \[(.+?)\];/)[1]
    .split(',').map((x) => x.trim().replace(/'/g, ''));
  for (const a of anahtarlar) {
    assert.ok(alanListesi.includes(a.alan), `eşleştirme "${a.alan}" alanına işaret ediyor ama formda yok`);
  }
});
