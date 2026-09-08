/**
 * HİZMET KAPSAMI: "hangi il" ile "ülke geneli" ayrı şeyler.
 *
 * ⚠️⚠️ NEDEN VAR (2026-09-08 kullanıcı isteği: "işletme Türkiye geneli de
 *    olabilir, il il olmamalı"). Kurulum sihirbazı "Ana konum"u ZORUNLU
 *    soruyor ve tek kabul ettiği şey bir ildi; ülke geneli çalışan marka
 *    sahip olmadığı bir il yazmak zorundaydı. Bedeli kozmetik değildi:
 *    girilen il sorgu şablonlarına giriyor ve marka kimsenin o şekilde
 *    aramadığı yerel sorgularla ölçülüyordu.
 *
 * ⚠️⚠️ ASIL İDDİA: "ülke geneli" ile "bilinmiyor" AYNI DEĞERE DÜŞMEMELİ.
 *    Eski kod `detectLocation` 'Türkiye' döndüğünde onu boş dizeye
 *    çeviriyordu; biri bir KARAR, diğeri bir BOŞLUK.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  ULKE_GENELI, ulkeGeneliMi, kapsamiNormalize, sorguSehri, yerelSinyalGecerli,
} from '../services/geo/hizmetKapsami.js';
import { suggestSectorQueries } from '../services/citation/sectorQueryPacks.js';

test('⚠️⚠️ ÜLKE GENELİ ile BİLİNMİYOR AYRI DEĞER', () => {
  assert.equal(kapsamiNormalize('Türkiye geneli'), ULKE_GENELI);
  assert.equal(kapsamiNormalize(''), '', 'boş girdi ülke geneline çevrilmemeli');
  assert.equal(kapsamiNormalize('   '), '');
  assert.notEqual(kapsamiNormalize('Türkiye geneli'), kapsamiNormalize(''),
    'iki farklı durum tek değere düşmüş: karar ile boşluk ayırt edilemez');
});

test('⚠️ algılama sentineli (`Türkiye`) de ülke geneline eşleniyor', () => {
  /* `detectLocation` il bulamayınca 'Türkiye' döndürüyor; iki ayrı sabit
     tutmak er ya da geç ayrışırdı. */
  assert.equal(kapsamiNormalize('Türkiye'), ULKE_GENELI);
  assert.ok(ulkeGeneliMi('turkiye'));
  assert.ok(ulkeGeneliMi('TÜRKİYE GENELİ'));
  assert.ok(ulkeGeneliMi('Turkiye geneli'));
});

test('il adı olduğu gibi korunuyor', () => {
  assert.equal(kapsamiNormalize('Ankara'), 'Ankara');
  assert.equal(kapsamiNormalize('  Gaziantep '), 'Gaziantep');
  assert.ok(!ulkeGeneliMi('Ankara'));
});

test('⚠️⚠️ SORGUDA "Türkiye geneli" YAZILMIYOR, yer tutucu SİLİNİYOR', () => {
  /* Şablona yazılsaydı "Türkiye geneli en iyi avukat" gibi kimsenin sormadığı
     bir sorgu çıkardı; doğru davranış yereli KALDIRMAK. */
  assert.equal(sorguSehri(ULKE_GENELI), '');
  assert.equal(sorguSehri('Türkiye'), '');
  assert.equal(sorguSehri('Ankara'), 'Ankara');

  const ulke = suggestSectorQueries({ sector: 'avukat', city: ULKE_GENELI, keywords: [] });
  const hepsi = ulke.queries.join(' | ');
  assert.ok(!/Türkiye/i.test(hepsi), `sorguya ülke adı sızmış: ${hepsi}`);
  assert.ok(!/\{şehir\}/.test(hepsi), 'yer tutucu işlenmemiş');
  assert.ok(ulke.queries.includes('en iyi avukat'), `ulusal sorgu üretilmemiş: ${hepsi}`);
});

test('⚠️ il girilince sorgu yerelleşmeye devam ediyor (kural kaybolmadı)', () => {
  const il = suggestSectorQueries({ sector: 'avukat', city: 'Ankara', keywords: [] });
  assert.ok(il.queries.some((q) => q.includes('Ankara')), 'il sorgudan düşmüş');
});

test('⚠️ yerel sinyaller ülke genelinde geçersiz sayılıyor', () => {
  /* Adres, çalışma saati ve yerel dizin sinyalleri bir ile bağlı; ülke geneli
     markada bunları beklemek olmayan bir kusuru rapora sokardı. */
  assert.equal(yerelSinyalGecerli('Ankara'), true);
  assert.equal(yerelSinyalGecerli(ULKE_GENELI), false);
  assert.equal(yerelSinyalGecerli(''), false);
});

test('⚠️⚠️ UÇ ARTIK ALGILANAN "Türkiye"Yİ BOŞA ÇEVİRMİYOR', () => {
  /* Bu satır kusurun kendisiydi: `detectedCity !== 'Türkiye' ? detectedCity : ''`.
     Kaynak taraması, çünkü uç canlı fetch yapıyor ve hermetik koşmuyor. */
  const kaynak = readFileSync(new URL('../controllers/tenantController.js', import.meta.url), 'utf8');
  assert.ok(!/detectedCity !== 'Türkiye' \? detectedCity : ''/.test(kaynak),
    'algılanan "Türkiye" yine boş dizeye çevriliyor: karar ile boşluk aynılaşır');
  assert.match(kaynak, /city: kapsamiNormalize\(detectedCity\)/,
    'kapsam normalleştirmesi uçta çağrılmıyor');
  assert.match(kaynak, /kapsamiNormalize\(cleanText\(body\.city/,
    'kullanıcının yazdığı değer normalleştirilmiyor: "türkiye" ile "Türkiye geneli" ayrı kayıtlar olur');
});

test('⚠️⚠️ SİHİRBAZ SEÇENEĞİ SUNUYOR ve alan hâlâ ZORUNLU', () => {
  /* ⚠️ İsteğe bağlı yapmak "ülke geneli" ile "boş bıraktım" ayrımını yine yok
     ederdi; kullanıcı bilinçli bir seçim yapmalı. */
  const cekirdek = readFileSync(new URL('../panel/00-cekirdek.js', import.meta.url), 'utf8');
  assert.match(cekirdek, /function wizardKonumField/, 'kapsam alanı yok');
  assert.match(cekirdek, /ULKE_GENELI_ETIKETI = 'Türkiye geneli'/, 'seçenek etiketi yok');
  const govde = cekirdek.slice(cekirdek.indexOf('function wizardKonumField'));
  const alan = govde.slice(0, govde.indexOf('function wizardSectorField'));
  assert.match(alan, /required/, 'alan zorunlu olmaktan çıkmış: boş ile ülke geneli aynılaşır');
  assert.match(alan, /list="wizardKonumOptions"/, 'öneri listesi bağlı değil');

  const sihirbaz = readFileSync(new URL('../panel/01-sihirbaz.js', import.meta.url), 'utf8');
  assert.match(sihirbaz, /\$\{wizardKonumField\(\)\}/, 'sihirbaz yeni alanı çağırmıyor');
  assert.ok(!/label: 'Ana konum'/.test(sihirbaz), 'eski serbest metin alanı duruyor');
});

test('⚠️ öneri listesinde ülke geneli İLK sırada', () => {
  /* En sık atlanan durum o ve datalist sıraya göre öneriyor. */
  const cekirdek = readFileSync(new URL('../panel/00-cekirdek.js', import.meta.url), 'utf8');
  const dizi = cekirdek.slice(cekirdek.indexOf('const KONUM_ONERILERI'));
  const govde = dizi.slice(dizi.indexOf('['), dizi.indexOf(']') + 1);
  /* ⚠️ İLK ÖĞE SABİT REFERANSI, TIRNAKLI DİZE DEĞİL. İlk yazımda yalnız
     tırnaklı değerler ayrıştırılıyordu ve test "İstanbul ilk sırada" diye
     kırmızı verdi; ürün doğruydu, ayrıştırma yanlıştı. */
  const ogeler = govde.replace(/[[\]\s]/g, '').split(',').filter(Boolean);
  assert.equal(ogeler[0], 'ULKE_GENELI_ETIKETI',
    `ilk öneri "${ogeler[0]}": ülke geneli listenin başında olmalı`);
  assert.ok(ogeler.length >= 5, 'öneri listesi fazla kısa');
  /* Sabitin gerçekten o etiket olduğu yukarıdaki testte kilitli. */
});
