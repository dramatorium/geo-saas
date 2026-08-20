/**
 * SORGU YÖNETİMİNİN PANEL YÜZEYİ (AI Görünürlük → Sorgular).
 *
 * ⚠️⚠️ NEDEN VAR. Dört uç (`GET`/`PUT /tenants/:id/queries`,
 *    `/queries/regenerate`, `/queries/restore`) 08-14'ten beri canlıydı ve
 *    HİÇBİR istemci onları çağırmıyordu. Buna karşılık panelin Rehberi
 *    kullanıcıya "Hedef sorgularını marka-nötr yaz" diye TALİMAT veriyordu ve
 *    kurulum sihirbazı sorgu hiç sormuyor (sorgular otomatik üretiliyor).
 *    Yani kullanıcıya YAPAMAYACAĞI bir eylem tarif ediliyordu.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { panelKodu, panelKaynagi, fonksiyonKaynagi } from './helpers/panelKaynak.js';

const KOD = panelKodu();
const KAYNAK = panelKaynagi();
const ROUTES = readFileSync(new URL('../routes/tenants.js', import.meta.url), 'utf8');
const SERVER = readFileSync(new URL('../server.js', import.meta.url), 'utf8');
const FN = fonksiyonKaynagi('async function bindSorgular(root, tid)', KOD);

test('⚠️⚠️ DÖRT UCUN DA panelde ÇAĞIRANI var', () => {
  for (const [desen, ad] of [
    [/api\(yol\)/, 'GET /queries'],
    [/api\(yol, \{ method:'PUT'/, 'PUT /queries'],
    [/api\(yol\+'\/regenerate'/, 'POST /queries/regenerate'],
    [/api\(yol\+'\/restore'/, 'POST /queries/restore'],
  ]) assert.match(FN, desen, `${ad} panelden hiç çağrılmıyor`);
});

test('⚠️⚠️ ADRES ÖNEKİ GERÇEK ROTAYLA AYNI (`/api/tenants`, `/api/v1` DEĞİL)', () => {
  /* Sürüm öneki uçtan uca aynı değil: insights/gsc/billing `/api/v1` altında,
     tenants değil. Yanlış önek 404 veriyor ve kart "alınamadı" diyor; belirti
     "uç bozuk" gibi görünüyor, oysa adres yanlış. İlk yazımda tam bu oldu. */
  assert.match(SERVER, /app\.use\('\/api\/tenants', tenantsRouter\)/, 'tenant rotasının kökü değişmiş');
  assert.match(FN, /'\/api\/tenants\/'\+encodeURIComponent\(tid\)\+'\/queries'/, 'panel yanlış önek kullanıyor');
  for (const yol of ["'/:id/queries'", "'/:id/queries/restore'"]) {
    assert.ok(ROUTES.includes(yol), `${yol} rotası yok ama panel çağırıyor`);
  }
  assert.match(ROUTES, /'\/:id\/queries\/regenerate'/, 'regenerate rotası yok ama panel çağırıyor');
});

test('⚠️ sekme ve kaplar markup`ta (çizim yeri olmadan bağlayıcı anlamsız)', () => {
  assert.match(KAYNAK, /data-sub="sorgular"/, 'alt-sekme düğmesi yok');
  assert.match(KAYNAK, /id="visSorgular"/, 'liste kabı yok');
  assert.match(KAYNAK, /id="visSorguSurumler"/, 'sürüm kabı yok');
  /* ⚠️ SINIR `<section class="screen" …>` ETİKETİNDEN: `data-screen="…"`
     ifadesi menü bağlantılarında ve "Tümü →" kısayollarında da geçiyor, o
     yüzden ilk eşleşmeye göre dilimlemek ekranın DIŞINI ölçer (ilk yazımda
     dilim ters dönüp boş kaldı ve test sahte-kırmızı verdi). */
  const bas = KAYNAK.indexOf('<section class="screen" data-screen="visibility"');
  const gorunurluk = KAYNAK.slice(bas, KAYNAK.indexOf('<section class="screen"', bas + 10));
  assert.ok(gorunurluk.includes('id="visSorgular"'), 'kart AI Görünürlük ekranının dışında kalmış');
});

test('⚠️⚠️ "Yeniden üret" ONAY İSTİYOR (ölçüm hakkı harcıyor)', () => {
  /* Uç `reserveUsage` ile sarılı: sessiz tetiklemek FREE kullanıcının ömürlük
     TEK ölçüm hakkını yakabilirdi. */
  const blok = FN.slice(FN.indexOf('uretBtn.onclick'));
  assert.match(blok, /window\.confirm\(/, 'onay sorulmuyor: tek tıkla ölçüm hakkı yanabilir');
  assert.match(blok, /ölçüm hakkı harcar/, 'onay metni maliyeti söylemiyor');
  assert.match(KAYNAK, /"Yeniden üret" bir ölçüm hakkı harcar/, 'kartta maliyet yazılı değil');
});

test('⚠️ ELENEN sorgular kullanıcıya SÖYLENİYOR (sessiz kayıp yok)', () => {
  /* Sunucu marka/alan adı geçen sorguları eliyor. Söylenmezse kullanıcı
     "kaydetmedi" sanar ve aynı şeyi tekrar dener. */
  /* ⚠️ SEBEP TEK DEĞİL: `sanitizeQueries` dört ayrı sebeple düşürüyor (kısa,
     uzun, marka/alan adı, tekrar). Eski metin yalnız markayı söylüyordu ve
     "kedi" yazan kullanıcı marka adını arayıp bulamıyordu. */
  assert.match(FN, /sorgu kaydedilmedi: sorgular marka-nötr olmalı, 5-120 karakter ve birbirinden farklı/,
    'elenen sorgu sessizce kayboluyor ya da yanlış sebep gösteriliyor');
});

test('⚠️ hata dalında "sorgu yok" DENMİYOR (veri yokluğu ölçüm gibi sunulmaz)', () => {
  const blok = FN.slice(FN.indexOf('catch(err){'), FN.indexOf('ciz(veri);'));
  assert.match(blok, /alınamadı/, 'hata dalı sebebini söylemiyor');
  assert.ok(!/Henüz sorgu yok/.test(blok), 'veri gelmedi ama "sorgu yok" deniyor');
});

test('⚠️ satırlar TEK KAYNAKTAN (DOM) okunuyor, ikinci bir dizi tutulmuyor', () => {
  /* Dizi + DOM birlikte tutmak senkron kaymasının klasik kaynağı: kullanıcının
     yazdığı metin ile gönderilen metin ayrışır. */
  assert.match(FN, /function satirlariOku\(\)/, 'satır okuyucu yok');
  assert.match(FN, /querySelectorAll\('\[data-sorgu-satir\]'\)/, 'satırlar DOM`dan okunmuyor');
});

test('⚠️ site YOKKEN düğmeler kapalı (ölü düğme yok)', () => {
  const blok = FN.slice(FN.indexOf('if (!tid)'), FN.indexOf('let enFazla'));
  assert.match(blok, /disabled = true/, 'sitesiz kullanıcıda düğmeler açık kalıyor');
  assert.match(blok, /ilk site eklendikten sonra/, 'sebebi yazılmıyor');
});

test('Rehber artık YAPILABİLİR bir eylem tarif ediyor', () => {
  /* Eski metin "Onboarding'de hedef sorgularını ekle" diyordu; sihirbazda öyle
     bir alan yok ve olmadı. */
  const rehber = KOD.slice(KOD.indexOf('data-sub="rehber"'));
  assert.ok(!/Onboarding'de web siteni gir[\s\S]{0,200}<b>Hedef sorgularını<\/b> ve/.test(rehber),
    'Rehber hâlâ kurulumda sorgu girildiğini söylüyor');
  assert.match(KOD, /Sorgular<\/b> sekmesinden düzenle/, 'ipucu kullanıcıyı gerçek ekrana yollamıyor');
});

test('⚠️ SEKTÖR ÖNERİLERİ ucu da bağlandı (o da çağıransızdı)', () => {
  assert.match(FN, /'\/api\/v1\/insights\/'\+encodeURIComponent\(tid\)\+'\/sector-queries'/,
    'sector-queries hâlâ hiçbir istemciden çağrılmıyor');
  assert.match(KAYNAK, /id="visSorguOneri"/, 'öneri kabı markup`ta yok');
});

test('⚠️⚠️ ÖNERİ TIKLAMASI KAYDETMİYOR, yalnız satır ekliyor', () => {
  /* Sessizce kaydetmek, ölçüm setini kullanıcı onayı olmadan değiştirmek
     olurdu; skor da o anda değişirdi ve sebebi görünmezdi. */
  const blok = FN.slice(FN.indexOf('data-sorgu-oneri'), FN.indexOf('if (kaydetBtn)'));
  assert.ok(!/method:'PUT'/.test(blok), 'öneri tıklaması doğrudan kaydediyor');
  assert.match(blok, /insertAdjacentHTML/, 'öneri satır olarak eklenmiyor');
});

test('⚠️ öneri ucu patlarsa ekran BOZULMUYOR (yardımcı, zorunlu değil)', () => {
  const blok = FN.slice(FN.indexOf('const oneriKap'), FN.indexOf('if (kaydetBtn)'));
  assert.match(blok, /catch \{ oneriKap\.innerHTML = ''; \}/, 'öneri hatası ekrana hata basıyor');
});

test('⚠️ zaten listede olan öneri TEKRAR gösterilmiyor', () => {
  const blok = FN.slice(FN.indexOf('const oneriKap'), FN.indexOf('if (kaydetBtn)'));
  assert.match(blok, /mevcut\.has\(/, 'aynı sorgu iki kez önerilebiliyor');
});
