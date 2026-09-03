/**
 * PANEL İÇİ İLETİŞİM FORMU (destek ucu + ekran).
 *
 * ⚠️⚠️ NEDEN VAR (09-03 kullanıcı isteği: "panelde iletişime geçince
 *    landingdeki iletişime gitmesin, panel içindeki iletişim formu olsun").
 *    Panelin üç yerindeki "İletişim" bağlantısı kullanıcıyı `/#iletisim` ile
 *    SPA'nın dışına, pazarlama sayfasına atıyordu.
 *
 * ⚠️⚠️ BU SÜİTİN KORUDUĞU EN ÖNEMLİ İKİ ŞEY:
 *   1. E-POSTA GÖVDEDEN OKUNMUYOR. Okunsaydı herhangi bir müşteri başkasının
 *      adresiyle destek talebi açabilir, yanıt yanlış kişiye giderdi.
 *   2. KVKK ONAY KUTUSU YOK VE OLMAMALI. Landing formunda rıza var çünkü orada
 *      anonim ziyaretçi ilk kez veri bırakıyor; panelde ad/e-posta zaten
 *      hesapta ve işleme sebebi sözleşmenin ifası. Kutu koymak işleme sebebini
 *      yanlış beyan etmek, arka planda `consent:true` göndermek ise verilmemiş
 *      bir onayı uydurmak olurdu.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { panelKaynagi, fonksiyonKaynagi } from './helpers/panelKaynak.js';

const KOK = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const oku = (...p) => readFileSync(path.join(KOK, ...p), 'utf8');
/** Yorumları düşürür: niyet yorumda değil kodda kanıtlanmalı. */
const kod = (s) => s.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/^\s*\/\/.*$/gm, ' ');

const CTRL = kod(oku('controllers', 'supportController.js'));
const ROTA = kod(oku('routes', 'support.js'));
const SERVER = kod(oku('server.js'));
const PANEL = panelKaynagi();

/* ═══ 1) KİMLİK ═══ */

test('⚠️⚠️ e-posta OTURUMDAN okunuyor, gövdeden DEĞİL', () => {
  assert.match(CTRL, /req\.user\?\.email/, 'e-posta oturumdan alınmıyor');
  /* Gövdeden e-posta okunursa başkası adına talep açılabilir. */
  assert.ok(!/(req\.body|veri|body)\s*(\.|\[['"])email/.test(CTRL),
    'e-posta istek gövdesinden okunuyor: müşteri başkasının adresiyle talep açabilir, yanıt yanlış kişiye gider');
});

test('⚠️ oturumda e-posta yoksa 401, sessiz devam yok', () => {
  assert.match(CTRL, /if \(!email\) throw new AppError\([^)]*401\)/,
    'e-postasız oturumda mesaj gönderilmeye çalışılıyor');
});

test('⚠️⚠️ uç SIKI authenticate altında (doğrulanmamış e-posta giremez)', () => {
  assert.match(ROTA, /import \{ authenticate \}/, 'sıkı kimlik kapısı import edilmemiş');
  assert.ok(!/authenticateOnboarding/.test(ROTA),
    'gevşek kapı kullanılmış: doğrulanmamış e-postayla dışarıya posta gönderilir');
  assert.match(ROTA, /router\.use\(authenticate\)/, 'kimlik kapısı router seviyesinde değil');
});

test('sunucuya bağlı', () => {
  assert.match(SERVER, /app\.use\('\/api\/v1\/support', supportRouter\)/, 'rota server.js\'e bağlanmamış');
});

/* ═══ 2) RIZA MESELESİ ═══ */

test('⚠️⚠️ uç `consent` İSTEMİYOR ve arka planda UYDURMUYOR', () => {
  /* Landing ucu (`contactHandler`) rızayı zorunlu tutuyor; burada işleme sebebi
     sözleşmenin ifası. İkisini karıştırmak yanlış beyan olurdu. */
  assert.ok(!/consent/i.test(CTRL), 'destek ucuna rıza alanı sızmış: işleme sebebi yanlış beyan edilir');
});

test('⚠️⚠️ panel formunda onay kutusu ve ad/e-posta alanı YOK', () => {
  /* ⚠️ ÇIPA EKRANA ÖZEL (`class="screen"` ile birlikte): `data-screen` gezinme
     bağlantılarında da geçiyor ve ilk yazımda dilim nav'dan başlayıp boş
     çıkmıştı. */
  const bas = PANEL.indexOf('<section class="screen" data-screen="iletisim"');
  const son = PANEL.indexOf('<section class="screen" data-screen="actions"', bas);
  assert.notEqual(bas, -1, 'iletişim ekranı markup\'ta yok');
  assert.ok(son > bas, 'iletişim ekranının sınırı bulunamadı');
  const ekran = PANEL.slice(bas, son);
  assert.ok(ekran.length > 200, 'iletişim ekranı bulunamadı');
  assert.match(ekran, /id="iletisimForm"/, 'form yok');
  assert.match(ekran, /id="ilt-mesaj"/, 'mesaj alanı yok');
  assert.match(ekran, /id="ilt-konu"/, 'konu alanı yok');
  for (const [alan, sebep] of [
    ['type="checkbox"', 'onay kutusu eklenmiş: panelde işleme sebebi rıza değil, sözleşmenin ifası'],
    ['name="email"', 'e-posta alanı eklenmiş: kimlik oturumdan gelmeli'],
    ['name="name"', 'ad alanı eklenmiş: kimlik oturumdan gelmeli'],
  ]) {
    assert.ok(!ekran.includes(alan), sebep);
  }
});

/* ═══ 3) DOĞRULAMA VE DAYANIKLILIK ═══ */

test('mesaj alt sınırı landing formuyla aynı (10 karakter)', () => {
  assert.match(CTRL, /message\.length < 10/, 'sunucu alt sınırı düşmüş');
  assert.match(kod(PANEL), /metin\.length < 10/, 'istemci alt sınırı düşmüş: kullanıcı ağ turu bekler');
});

test('bilinmeyen konu sessizce "Diğer"e düşüyor', () => {
  assert.match(CTRL, /KONULAR\.get\(konuAnahtari\) \|\| KONULAR\.get\('diger'\)/,
    'tanınmayan konu hata üretiyor ya da boş kalıyor');
});

test('⚠️ bağlam okunamazsa mesaj YİNE gidiyor', () => {
  /* Ölçüm ucu bir tur patladı diye destek talebini düşürmek en kötü sonuç. */
  const at = CTRL.indexOf('prisma.workspace.findUnique');
  assert.notEqual(at, -1, 'bağlam okuması yok');
  const sonra = CTRL.slice(at, at + 400);
  assert.match(sonra, /catch/, 'bağlam okuması try/catch içinde değil: mesaj düşer');
});

test('⚠️ SMTP varken gönderim patlarsa BAŞARI gösterilmiyor', () => {
  assert.match(CTRL, /sonuc\.configured && !sonuc\.delivered/,
    'SMTP hatası yutuluyor: kullanıcı yazdığını gitti sanıp bekler');
});

test('⚠️ SMTP kapalıyken panel bunu KULLANICIYA söylüyor', () => {
  assert.match(kod(PANEL), /r\.delivered === false/,
    'panel `delivered:false` durumunu okumuyor: mesaj gitmediği hâlde "iletildi" der');
});

/* ═══ 4) POSTA BİÇİMİ ═══ */

test('⚠️⚠️ Reply-To müşteriye ayarlı (yanıt kendimize dönmesin)', () => {
  assert.match(CTRL, /replyTo: email/, 'replyTo yok: operatör "Yanıtla" deyince mesaj bize döner');
  assert.match(kod(oku('services', 'mailer.js')), /replyTo,/,
    'sendRawEmail replyTo taşımıyor: alan sessizce yok sayılır');
});

test('gelen kutusuna bağlam gidiyor (plan + siteler)', () => {
  for (const alan of ['Plan', 'Siteler']) {
    assert.ok(CTRL.includes(`'${alan}'`), `${alan} satırı yok: operatör her mesajda panele bakmak zorunda kalır`);
  }
});

/* ═══ 5) BAĞLANTILAR VE BAĞLAYICI ═══ */

test('⚠️⚠️ panelde `/#iletisim` KALMADI', () => {
  /* Asıl istek buydu: bağlantı kullanıcıyı SPA dışına atmasın. */
  const canli = kod(PANEL);
  assert.ok(!/href="\/#iletisim"/.test(canli),
    'panelde hâlâ landing iletişim bağlantısı var: kullanıcı pazarlama sayfasına atılıyor');
  assert.match(canli, /data-screen="iletisim"/, 'panel bağlantıları yeni ekrana yönlendirilmemiş');
});

test('⚠️ sihirbazda panel ekranı YOK, orada doğrudan e-posta', () => {
  /* Sihirbaz kabuğu panelin ekran sistemini çalıştırmıyor; oraya
     `data-screen` koymak ölü bağlantı üretirdi. */
  const sh = kod(oku('panel', '01-sihirbaz.js'));
  assert.match(sh, /mailto:info@okamihub\.com">bizimle iletişime geçin/,
    'sihirbazdaki iletişim bağlantısı düzeltilmemiş');
});

test('⚠️⚠️ bağlayıcı ÜÇ dalda da kayıtlı (tenant\'sız kullanıcı dahil)', () => {
  /* Sitesi henüz olmayan yeni kullanıcı forma en çok orada ihtiyaç duyuyor;
     yalnız tenant'lı dallara kaydedilirse o kullanıcıda ekran boş kalır. */
  const veri = oku('panel', '06-veri.js');
  const sayi = (veri.match(/_bind\('iletisim'/g) || []).length;
  assert.ok(sayi >= 3, `iletişim bağlayıcısı ${sayi} dalda kayıtlı, en az 3 olmalı (tenant'sız dal dahil)`);
});

test('bindIletisim tanımlı ve api gövdesini ÇİFT stringlemiyor', () => {
  const fn = fonksiyonKaynagi('async function bindIletisim(');
  assert.ok(fn.length > 200, 'bindIletisim bulunamadı');
  assert.ok(!/body: JSON\.stringify/.test(fn),
    'gövde iki kez stringleniyor: sunucu JSON yerine dize alır');
  assert.match(fn, /body: \{ topic:/, 'gövde nesne olarak geçmiyor');
});

test('⚠️ konu listesi SUNUCUDAN, panele sabit yazılmamış', () => {
  const fn = fonksiyonKaynagi('async function bindIletisim(');
  assert.match(fn, /\/api\/v1\/support\/konular/, 'konu listesi sunucudan alınmıyor');
  /* Liste alınamazsa form yine çalışmalı. */
  assert.match(fn, /catch[\s\S]{0,160}diger/, 'liste alınamazsa form kilitleniyor');
});

test('⚠️ yeni ekranın KILAVUZU var (kapsam nöbetçisiyle aynı kural)', () => {
  assert.match(oku('panel', '03-kilavuz.js'), /^\s{2}iletisim: \{/m,
    'iletişim ekranı kılavuzsuz: panelin her ekranı kılavuzlu olmak zorunda');
});
