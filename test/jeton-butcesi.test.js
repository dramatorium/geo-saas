/**
 * JETON BÜTÇESİ nöbetçisi.
 *
 * ⚠️⚠️ BU DOSYA ÖLÇÜLMÜŞ BİR ARIZANIN KARŞILIĞI (2026-09-06). Canlı hesapta
 *    ölçüldü: `x-ratelimit-limit-tokens: 45000`, bir tarama sorgusu ~17.500
 *    jeton, yani dakikada ~2,6 sorgu. Tarama 15 çağrıyı ~8 sn arayla
 *    gönderiyordu (sınırın 2,9 katı) ve motor kabaca 3. çağrıda 429 yiyip
 *    "ölçüm yapamadı" oluyordu.
 *
 * ⚠️ Fail-open davranışı burada BİLEREK kilitleniyor: bir hız yönetimi
 *    mekanizmasının kendi arızası ürünün ana işini durduramaz.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  EN_UZUN_BEKLEME_MS, VARSAYILAN_MALIYET, EMNIYET_PAYI_MS,
  butceOlustur, sureyiMsCevir, basliklardanOku, maliyetOku,
  guncelle, beklemeSuresi, butceyeUy,
} from '../services/citation/jetonButcesi.js';

const AN = 1_000_000;

/* ══════════════ süre biçimleri ══════════════ */

test('⚠️ OpenAI\'nin BÜTÜN süre biçimleri okunuyor (tek biçim varsaymak sessiz sıfır üretir)', () => {
  assert.equal(sureyiMsCevir('38.044s'), 38044);
  assert.equal(sureyiMsCevir('120ms'), 120);
  assert.equal(sureyiMsCevir('1m30s'), 90_000);
  assert.equal(sureyiMsCevir('6m0s'), 360_000);
  assert.equal(sureyiMsCevir('2h'), 7_200_000);
});

test('okunamayan süre null (sıfır DEĞİL: sıfır "bekleme gerekmiyor" demek)', () => {
  assert.equal(sureyiMsCevir(''), null);
  assert.equal(sureyiMsCevir('yakında'), null);
  assert.equal(sureyiMsCevir(null), null);
});

/* ══════════════ başlık okuma ══════════════ */

test('gerçek başlıklar okunuyor (canlı ölçümden birebir)', () => {
  const o = basliklardanOku({
    'x-ratelimit-limit-tokens': '45000',
    'x-ratelimit-remaining-tokens': '16466',
    'x-ratelimit-reset-tokens': '38.044s',
  });
  assert.deepEqual(o, { kalan: 16466, sifirlamaMs: 38044 });
});

test('başlık adı büyük/küçük harf duyarsız', () => {
  assert.ok(basliklardanOku({ 'X-RateLimit-Remaining-Tokens': '100', 'X-RateLimit-Reset-Tokens': '1s' }));
});

test('⚠️ başlık yoksa null: uydurma bütçe üretilmiyor', () => {
  assert.equal(basliklardanOku({}), null);
  assert.equal(basliklardanOku(null), null);
  assert.equal(basliklardanOku({ 'x-ratelimit-remaining-tokens': 'abc' }), null);
});

test('maliyet yanıttan okunuyor, yoksa null', () => {
  assert.equal(maliyetOku({ usage: { total_tokens: 17636 } }), 17636);
  assert.equal(maliyetOku({ usage: {} }), null);
  assert.equal(maliyetOku(null), null);
});

/* ══════════════ bekleme kararı ══════════════ */

test('⚠️⚠️ BÜTÇE YETİYORSA BEKLEME YOK (sabit hız değil, gerçek bütçe)', () => {
  const b = butceOlustur();
  guncelle(b, {
    basliklar: { 'x-ratelimit-remaining-tokens': '40000', 'x-ratelimit-reset-tokens': '30s' },
    veri: { usage: { total_tokens: 17500 } },
    simdi: AN,
  });
  assert.equal(beklemeSuresi(b, { simdi: AN }), 0,
    'sabit gecikme koysaydık bütçe boşken de bekletir, taramayı sebepsiz uzatırdık');
});

test('⚠️⚠️ BÜTÇE SONRAKİ ÇAĞRIYA YETMİYORSA pencere sıfırlanana kadar bekliyor', () => {
  const b = butceOlustur();
  guncelle(b, {
    basliklar: { 'x-ratelimit-remaining-tokens': '9000', 'x-ratelimit-reset-tokens': '38.044s' },
    veri: { usage: { total_tokens: 17500 } },
    simdi: AN,
  });
  assert.equal(beklemeSuresi(b, { simdi: AN }), 38044 + EMNIYET_PAYI_MS,
    '9.000 jeton kalmışken 17.500 jetonluk çağrı 429 yer; pencere sonuna emniyet payı ekleniyor');
});

test('maliyet hiç ölçülmediyse varsayılan tahmin kullanılıyor', () => {
  const b = butceOlustur();
  guncelle(b, {
    basliklar: { 'x-ratelimit-remaining-tokens': String(VARSAYILAN_MALIYET - 1), 'x-ratelimit-reset-tokens': '10s' },
    veri: {},
    simdi: AN,
  });
  assert.equal(beklemeSuresi(b, { simdi: AN }), 10_000 + EMNIYET_PAYI_MS);
  /* ⚠️ MUTLAK ALT SINIR. Yukarıdaki kurulum `VARSAYILAN_MALIYET`ten türetiliyor,
     yani sabit 1 yapıldığında test yine yeşildi ve kapı hiç beklemiyordu
     (mutasyonla ölçüldü). Ölçülen gerçek maliyet ~17.500 jeton. */
  assert.ok(VARSAYILAN_MALIYET >= 10_000,
    `varsayılan maliyet tahmini ${VARSAYILAN_MALIYET}'e düşmüş: bir tarama sorgusu `
    + 'ölçülen 17.500 jeton, düşük tahmin kapıyı hiç bekletmez ve 429 yenir');
});

test('⚠️ pencere zaten geçtiyse beklenmiyor', () => {
  const b = butceOlustur();
  guncelle(b, {
    basliklar: { 'x-ratelimit-remaining-tokens': '10', 'x-ratelimit-reset-tokens': '5s' },
    veri: { usage: { total_tokens: 17500 } },
    simdi: AN,
  });
  assert.equal(beklemeSuresi(b, { simdi: AN + 6000 }), 0);
});

test('⚠️ bekleme TAVANLI: bozuk başlık taramayı dakikalarca kilitleyemez', () => {
  const b = butceOlustur();
  guncelle(b, {
    basliklar: { 'x-ratelimit-remaining-tokens': '0', 'x-ratelimit-reset-tokens': '6m0s' },
    veri: { usage: { total_tokens: 17500 } },
    simdi: AN,
  });
  /* ⚠️⚠️ MUTLAK SAYI, SABİTİN KENDİSİ DEĞİL. Bu iddia `EN_UZUN_BEKLEME_MS`
     ile karşılaştırılıyordu, yani sabit büyüdükçe test onunla birlikte
     büyüyordu: 65 sn -> 300 sn yapıldığında test hâlâ yeşildi ve başlığındaki
     "dakikalarca kilitleyemez" sözü tam olarak yalanlanıyordu (mutasyonla
     ölçüldü). Sekiz motorlu bir taramada motor başına beş dakika sessiz
     bekleme kuyruk işini kilitler. */
  assert.equal(beklemeSuresi(b, { simdi: AN }), 65_000,
    '360 saniye beklemek yerine deneyip 429 görmek daha az zarar; fren arkada duruyor');
  assert.ok(EN_UZUN_BEKLEME_MS <= 90_000,
    `bekleme tavanı ${EN_UZUN_BEKLEME_MS} ms'ye çıkmış: bir TPM penceresi en fazla 60 sn, `
    + 'bundan uzun bekleme taramayı sebepsiz kilitler');
});

/* ══════════════ fail-open ══════════════ */

test('⚠️⚠️ BÜTÇE HİÇ OKUNMADIYSA BEKLEME YOK (fail-open)', () => {
  assert.equal(beklemeSuresi(butceOlustur(), { simdi: AN }), 0,
    'ilk çağrı ya da başlıksız sağlayıcı yüzünden ürün durmamalı');
  assert.equal(beklemeSuresi(null, { simdi: AN }), 0);
});

test('⚠️ başlıksız yanıt ESKİ bütçeyi bozmuyor ama maliyeti güncelliyor', () => {
  const b = butceOlustur();
  guncelle(b, {
    basliklar: { 'x-ratelimit-remaining-tokens': '5000', 'x-ratelimit-reset-tokens': '20s' },
    veri: { usage: { total_tokens: 17500 } }, simdi: AN,
  });
  guncelle(b, { basliklar: {}, veri: { usage: { total_tokens: 18000 } }, simdi: AN });
  assert.equal(b.kalan, 5000, 'başlık gelmediyse bilinen son bütçe korunmalı');
  assert.equal(b.sonMaliyet, 18000);
});

/* ══════════════ gerçekten bekliyor mu ══════════════ */

test('⚠️⚠️ butceyeUy GERÇEKTEN uyuyor ve sonra pencereyi sıfır sayıyor', async () => {
  const b = butceOlustur();
  guncelle(b, {
    basliklar: { 'x-ratelimit-remaining-tokens': '100', 'x-ratelimit-reset-tokens': '30s' },
    veri: { usage: { total_tokens: 17500 } }, simdi: AN,
  });
  const uykular = [];
  const ms = await butceyeUy(b, { simdi: AN, uyku: async (x) => { uykular.push(x); } });
  assert.equal(ms, 30_000 + EMNIYET_PAYI_MS);
  assert.deepEqual(uykular, [30_000 + EMNIYET_PAYI_MS]);
  /* Beklendikten SONRA ikinci kez beklenmemeli: pencere sıfırlandı ve bir
     sonraki yanıt gerçek değeri zaten yazacak. */
  assert.equal(beklemeSuresi(b, { simdi: AN }), 0, 'aynı pencere için iki kez beklenmemeli');
});

test('bekleme gerekmiyorsa hiç uyunmuyor', async () => {
  const b = butceOlustur();
  let uyundu = false;
  const ms = await butceyeUy(b, { simdi: AN, uyku: async () => { uyundu = true; } });
  assert.equal(ms, 0);
  assert.equal(uyundu, false);
});

/* ══════════════ senaryo: gerçek tarama ══════════════ */

test('⚠️⚠️ ÖLÇÜLEN SENARYO: 45.000 TPM / 17.500 jeton ile 15 çağrı TAMAMLANIYOR', async () => {
  /* Eskiden bu tarama 3. çağrıda 429 yiyip motoru komple düşürüyordu. */
  const b = butceOlustur();
  const TPM = 45_000;
  const MALIYET = 17_500;
  let kalan = TPM;
  let saat = AN;
  let toplamBekleme = 0;

  for (let i = 0; i < 15; i += 1) {
    const ms = await butceyeUy(b, {
      simdi: saat,
      uyku: async (x) => { toplamBekleme += x; saat += x; kalan = TPM; },
    });
    assert.ok(kalan >= MALIYET, `${i + 1}. çağrıda bütçe yetmedi: 429 yerdi`);
    kalan -= MALIYET;
    saat += 8000; // olculen cagri suresi
    guncelle(b, {
      basliklar: {
        'x-ratelimit-remaining-tokens': String(kalan),
        'x-ratelimit-reset-tokens': '60s',
      },
      veri: { usage: { total_tokens: MALIYET } },
      simdi: saat,
    });
    void ms;
  }
  assert.ok(toplamBekleme > 0, 'hiç beklenmediyse sınır aşılıyor demektir');
});


test('⚠️⚠️ pencerenin TAM bitişine uyanılmıyor: emniyet payı ekleniyor', () => {
  /* Kalan süre başlık OKUNDUĞU anda hesaplanıyor, uyku birkaç milisaniye SONRA
     başlıyor; pay olmadan o fark kadar ERKEN uyanılıyor ve pencere henüz
     dönmemiş oluyor. CI bunu kırmızıyla yakaladı (yerelde saat farkı sıfıra
     yuvarlandığı için görünmüyordu). Bedeli yarım saniye, karşılığı motorun
     komple düşmemesi. */
  const b = butceOlustur();
  guncelle(b, {
    basliklar: { 'x-ratelimit-remaining-tokens': '0', 'x-ratelimit-reset-tokens': '20s' },
    veri: { usage: { total_tokens: 17500 } }, simdi: AN,
  });
  const ms = beklemeSuresi(b, { simdi: AN });
  assert.ok(ms > 20_000, 'pencere süresinin TAM kendisi kadar beklemek erken uyanmak demek');
  assert.equal(ms, 20_000 + EMNIYET_PAYI_MS);
});
