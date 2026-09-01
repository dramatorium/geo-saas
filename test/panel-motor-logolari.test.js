/**
 * MOTOR ROZETLERİ: HARF KUTUSU DEĞİL GERÇEK LOGO.
 *
 * ⚠️⚠️ NEDEN VAR (09-01, kullanıcı ekran görüntüsüyle istedi: "şunların
 *    logolarını hallet"). Motor listesi "G / AO / C / AM / P / O / X / Co"
 *    harf kutularıyla çiziliyordu; sekiz motorun sekizi de artık gerçek marka
 *    işaretini taşıyor.
 *
 * ⚠️⚠️ KAYNAK VE LİSANS ÖLÇÜLDÜ: @lobehub/icons-static-svg v1.94.0, MIT.
 *    Simple Icons KULLANILAMADI: openai/grok/copilot oradan kaldırılmış
 *    (404 ölçüldü). Varlık kuralı: yalnız açık-ticari lisans.
 *
 * ⚠️⚠️ BİLİNMEYEN MOTOR LOGO TAŞIMAZ, HARFE DÜŞER. Sahte/yanlış logo basmak,
 *    logo hiç olmamasından kötü: kullanıcı rozetten markayı tanıyor.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const KOK = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const VERI = readFileSync(path.join(KOK, 'panel/06-veri.js'), 'utf8');
const APP = readFileSync(path.join(KOK, 'public/app.html'), 'utf8');

function kaynak(m) {
  return m.replace(/\/\*[\s\S]*?\*\//g, '').replace(/<!--[\s\S]*?-->/g, '').replace(/^\s*\/\/.*$/gm, '');
}
const KOD = kaynak(VERI);

test('⚠️⚠️ yedi logo haritada ve path\'ler gerçek (elle çizilmiş kırpık değil)', () => {
  const blok = KOD.match(/const MOTOR_LOGOLARI = \{([\s\S]*?)\n\};/);
  assert.ok(blok, 'MOTOR_LOGOLARI haritası yok');
  for (const ad of ['openai', 'gemini', 'claude', 'perplexity', 'grok', 'copilot', 'google']) {
    const g = blok[1].match(new RegExp(`\\b${ad}:\\s*(\\[|')`));
    assert.ok(g, `\`${ad}\` logosu haritada yok`);
  }
  /* Path'ler paketten aynen alındı; elle kısaltılmış bir path bozuk çizim
     demektir. En kısa gerçek path 402 karakterdi (perplexity, ölçüldü). */
  const dler = [...blok[1].matchAll(/'((?:[^'\\]|\\.)+)'/g)].map((m) => m[1]);
  assert.ok(dler.length >= 10, `haritadan yalnız ${dler.length} path çıktı`);
  /* ⚠️ Bu eşik yalnız BARİZ kırpığı yakalar (en kısa gerçek path 402 krk;
     google'ın 4 parçası 100-250 arası, o yüzden eşik 90). Path'in görsel
     doğruluğunu test ölçemez; onu ekran görüntüsü doğrular (09-01'de sekiz
     rozet tek karede doğrulandı). */
  const kisa = dler.filter((d) => d.length < 90);
  assert.deepEqual(kisa.map((d) => d.slice(0, 30)), [], 'şüpheli kısa path(ler) var; elle mi yazıldı?');
});

test('⚠️⚠️ SEKİZ motor dalının HEPSİ logo taşıyor, BİLİNMEYEN dal TAŞIMIYOR', () => {
  const fn = KOD.slice(KOD.indexOf('function engineBrand'));
  const govde = fn.slice(0, fn.indexOf('\n}'));
  /* ⚠️ Koşulun kendisi parantez içeriyor (`k.includes('gemini')`); ilk yazım
     `[^)]+` ile ilk kapanışta durup SIFIR dal buldu. Tembel eşleşme şart. */
  const dallar = [...govde.matchAll(/if \(.*?\) return \{[^}]*\}/g)].map((m) => m[0]);
  assert.equal(dallar.length, 8, `sekiz motor dalı bekleniyordu, ${dallar.length} bulundu`);
  for (const dal of dallar) {
    assert.match(dal, /svg: MOTOR_LOGOLARI\./, `bir motor dalı logosuz kalmış: ${dal.slice(0, 60)}`);
  }
  const sonDonus = govde.slice(govde.lastIndexOf('return'));
  assert.doesNotMatch(
    sonDonus,
    /svg:/,
    'bilinmeyen motora da logo verilmiş: sahte logo basmak, harf basmaktan kötü',
  );
});

test('⚠️ rozet içeriği tek yardımcıdan geçiyor ve svg yoksa harfe düşüyor', () => {
  assert.match(KOD, /function engRozetIci\(b\)/, 'rozet yardımcısı yok');
  const fn = KOD.slice(KOD.indexOf('function engRozetIci'));
  const govde = fn.slice(0, fn.indexOf('\n}'));
  assert.match(govde, /if \(!b\.svg\) return esc\(b\.a\)/, 'harf yedeği kalkmış: bilinmeyen motor boş rozet çizer');
  assert.match(govde, /viewBox="0 0 24 24"/, 'SVG viewBox 24x24 değil; paketin ölçüsü buydu');

  /* İki çağrı yeri de yardımcıyı kullanmalı; biri esc(b.a)'ya dönerse o
     yüzey logosuz kalır ve kimse fark etmez (öteki yüzeyde logo durur). */
  /* ⚠️ Yalnız ŞABLON BİRLEŞTİRME bağlamı sayılıyor (`'+engRozetIci(b)+'`):
     ilk yazım fonksiyonun TANIMINI da sayıyordu ve mutasyon testi deliği
     buldu (bir yüzey harfe dönünce sayaç yine tutuyordu). */
  const cagri = (KOD.match(/\+engRozetIci\(b\)\+/g) || []).length;
  assert.equal(cagri, 2, `rozet yardımcısı ${cagri} yüzeyde; iki yüzey olmalı (kart + kompakt bar)`);
});

test('⚠️ rozet CSS\'i: SVG yüzdeyle boyutlanıyor (18px barda da 26px kartta da oranlı)', () => {
  const css = kaynak(APP);
  assert.match(css, /\.okp \.eb svg\{ width:64%; height:64%/, 'rozet SVG boyut kuralı yok; logo taşar ya da görünmez');
  assert.match(css, /\.okp \.eb\{[^}]*display:inline-flex/, 'genel rozet kuralı yok; 18px bardaki SVG ortalanmaz');
});
