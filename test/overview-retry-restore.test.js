/**
 * `wireOverviewData()` hata dalında GİZLEDİĞİ her şeyi, sonraki çalıştırmada GERİ AÇMALI.
 *
 * NEDEN: "Tekrar dene" butonu `wireOverviewData()`'yı yeniden çağırır. Hata turunda
 * gizlenen ögeler fonksiyonun başında sıfırlanmazsa, BAŞARILI bir tekrar denemeden sonra
 * ekranda kalıcı olarak eksik kalırlar — kullanıcı verisini görür ama tenant seçicisi ve
 * bütün aksiyon butonları (Haftalık/Aylık · Dışa Aktar · Yeni Tarama) gitmiştir; sayfayı
 * yenilemekten başka çaresi yoktur.
 *
 * Bu, fonksiyonun KENDİ konvansiyonuna aykırı: aynı dosyada `scoreDelta`, `.areawrap`
 * kartı, vaka kartı ve SoV kartı hep "gizle → sonraki turda `display=''` ile geri aç"
 * deseniyle yazılmış. Hata dalı bu deseni izlemiyor.
 *
 * ✅ DÜZELTİLDİ (2026-08-01, ana oturum). Hata `9cbc590` ile gelmişti; otomatik vardiya
 * `public/app.js`'e dokunamadığı için (geçici kilit) yalnız RAPORLAMIŞTI. Kilit direktörün
 * oturumunda kalktı, düzeltme `wireOverviewData` prologuna uygulandı ve KNOWN_UNRESTORED
 * boşaltıldı. Bu test artık açık hatayı belgelemiyor — REGRESYONU BEKLİYOR.
 *
 * ★ TARAYICIDA YENİDEN ÜRETİLDİ (kod okuması değil, ÇALIŞTIRILDI):
 *   Kurulum: `public/` statik servis · `localStorage.geo_token` sahte · `window.fetch`
 *   taklit → `/api/dashboard/portfolio` 500, `/api/auth/me` 200 · `/dashboard`'a git.
 *
 *   Aşama 1 (portföy BAŞARISIZ):
 *     #errorView görünür · #ovSubFull GİZLİ · #tenantBtn GİZLİ · .greet-actions GİZLİ
 *   Aşama 2 (fetch DÜZELTİLDİ → #errRetry tıklandı → portföy BAŞARILI):
 *     #errorView gizli ✓ · #fullView görünür ✓  (veri geldi, doğru)
 *     #ovSubFull  → HÂLÂ GİZLİ  ✗
 *     #tenantBtn  → HÂLÂ GİZLİ  ✗
 *     .greet-actions → HÂLÂ GİZLİ ✗
 *     görünen aksiyon butonu sayısı: 0
 *
 *   Yani kullanıcı panelini ve verisini görüyor ama tenant seçicisi ve TEK BİR aksiyon
 *   butonu bile yok. Ekran görüntüsüyle de doğrulandı.
 *
 * UYGULANAN DÜZELTME (fonksiyonun başına, view sıfırlamalarının yanına):
 *     const _sf0=byId('ovSubFull');  if(_sf0) _sf0.hidden=false;
 *     const _se0=byId('ovSubEmpty'); if(_se0) _se0.hidden=true;
 *     const _tb0=byId('tenantBtn');  if(_tb0) _tb0.style.display='';
 *     const _ga0=root.querySelector('.greet-actions'); if(_ga0) _ga0.style.display='';
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { panelKaynagi } from './helpers/panelKaynak.js';

const ROOT = path.dirname(fileURLToPath(new URL('../package.json', import.meta.url)));
const APP_JS = panelKaynagi();

/** `wireOverviewData` gövdesi: tanımından bir sonraki üst-seviye fonksiyona kadar. */
function overviewBody() {
  const start = APP_JS.indexOf('async function wireOverviewData');
  assert.notEqual(start, -1, 'wireOverviewData bulunamadı — yeniden adlandırıldıysa testi güncelle');
  const rest = APP_JS.slice(start + 10);
  const nextFn = rest.search(/\n(async )?function [a-zA-Z_]/);
  return APP_JS.slice(start, nextFn === -1 ? APP_JS.length : start + 10 + nextFn);
}

/** `if (portfolioFailed){ … }` bloğu — dengeli süslü parantezle. */
function errorBranch(body) {
  const at = body.indexOf('if (portfolioFailed){');
  assert.notEqual(at, -1, 'portfolioFailed dalı bulunamadı');
  let i = body.indexOf('{', at) + 1;
  const from = i;
  let depth = 1;
  while (i < body.length && depth > 0) {
    if (body[i] === '{') depth += 1;
    else if (body[i] === '}') depth -= 1;
    i += 1;
  }
  return body.slice(from, i - 1);
}

/** Fonksiyonun ilk `await`'ten önceki kısmı: her çalıştırmada koşan sıfırlama alanı. */
function prologue(body) {
  const at = body.indexOf('await');
  return at === -1 ? body : body.slice(0, at);
}

/**
 * Yerel değişken → DOM hedefi haritası.
 *
 * ⚠️ Kod şu biçimde yazılmış: `const sf=byId('ovSubFull'); if(sf) sf.hidden=true;`
 * Yani önce değişkene ATANIYOR, özellik SONRA set ediliyor. Tek ifade varsayan naif bir
 * regex noktalı virgülde durur ve HİÇBİR ŞEY bulamaz — ilk yazdığım parser tam bu yüzden
 * 0 sonuç döndürdü ve "test bağlantısı canlı" nöbetçisi onu yakaladı. Bu yüzden iki adım:
 * önce değişkeni hedefe bağla, sonra özelliği değişken üzerinden ara.
 */
function varTargets(src) {
  const map = new Map();
  // `const` ŞART DEĞİL: prolog `const _fv=byId(..), _sk=byId(..), _ev=byId(..)` biçiminde
  // virgülle zincirlenmiş; anahtar kelime arayan bir regex yalnız İLKİNİ yakalar.
  for (const m of src.matchAll(/([a-zA-Z_$][\w$]*)\s*=\s*byId\('([a-zA-Z]+)'\)/g)) map.set(m[1], `#${m[2]}`);
  for (const m of src.matchAll(/([a-zA-Z_$][\w$]*)\s*=\s*(?:root\.)?querySelector\('(\.[a-zA-Z-]+)'\)/g)) map.set(m[1], m[2]);
  return map;
}

/** Değişken haritası TÜM gövdeden kurulur; arama ise verilen parçada yapılır. */
function collect(scope, propRe) {
  const out = new Set();
  for (const [name, target] of VARS) {
    if (new RegExp(`\\b${name}\\.(?:style\\.)?${propRe}`).test(scope)) out.add(target);
  }
  return out;
}

/**
 * TOPLU BİÇİM: `root.querySelectorAll('.x').forEach(function(el){ el.style.display='none'; })`
 *
 * ⚠️ 2026-08-14'te EKLENDİ ve testi GÜÇLENDİRİR, gevşetmez. O tarihte boş-durum
 * dalı BÜTÜN hero aksiyonlarını gizlemeye başladı; prolog da hepsini toplu
 * biçimde geri açıyor. Parser yalnız "değişkene ata, sonra özelliği set et"
 * biçimini tanıdığı için toplu geri-açmayı GÖREMİYORDU ve doğru kodu kırık
 * sanıp kırmızı yanıyordu. Artık iki biçim de görülüyor; yani bir dal toplu
 * gizleyip geri açmayı unutursa test bunu da yakalar.
 * ⚠️ Pencere 220 karakter: `forEach` gövdesi tek satırda yazılıyor, daha
 *    genişletmek komşu ifadeleri yanlışlıkla eşleştirir.
 */
function collectAll(scope, propRe) {
  const out = new Set();
  for (const m of scope.matchAll(/querySelectorAll\('(\.[a-zA-Z-]+)'\)/g)) {
    const pencere = scope.slice(m.index, m.index + 220);
    if (new RegExp(`\\.(?:style\\.)?${propRe}`).test(pencere)) out.add(m[1]);
  }
  return out;
}

/** Gizlenen hedefler: `X.hidden=true` ya da `X.style.display='none'`. */
function hiddenTargets(src) {
  return new Set([
    ...collect(src, "hidden\\s*=\\s*true"), ...collect(src, "display\\s*=\\s*'none'"),
    ...collectAll(src, "hidden\\s*=\\s*true"), ...collectAll(src, "display\\s*=\\s*'none'"),
  ]);
}

/** Geri açılan hedefler: `X.hidden=false` ya da `X.style.display=''`. */
function restoredTargets(src) {
  return new Set([
    ...collect(src, "hidden\\s*=\\s*false"), ...collect(src, "display\\s*=\\s*''"),
    ...collectAll(src, "hidden\\s*=\\s*false"), ...collectAll(src, "display\\s*=\\s*''"),
  ]);
}

/**
 * Şablonda ZATEN `hidden` başlayan ögeler — gizlemek no-op, geri açılmaları GEREKMEZ.
 * Bu bir muafiyet değil, doğru davranış. (Ölçüldü: `<span id="ovSubEmpty" hidden>`.)
 */
const HIDDEN_BY_DEFAULT = new Set(['#ovSubEmpty']);

/**
 * Bilinen-ve-kabul-edilen istisnalar. ✅ 2026-08-01: BOŞ — hata düzeltildi.
 *
 * Buraya bir hedef EKLEMEK, "bu öge gizleniyor ama geri açılmıyor ve bunu biliyoruz"
 * demektir; yani aşağıdaki asıl testi o hedef için susturur. Kalıcı çözüm değil, son çare:
 * eklersen NEDENİNİ ve kaldırma koşulunu yaz. Çürüme nöbetçisi (3. test) burada duran bir
 * kayıt geçersizleştiği anda kırılır, böylece liste sessizce eskiyip gerçek bir regresyonu
 * maskeleyemez.
 */
const KNOWN_UNRESTORED = new Set([]);

const BODY = overviewBody();
const ERR = errorBranch(BODY);
const PRO = prologue(BODY);
const VARS = varTargets(BODY);

test('hata dalı gerçekten bir şeyler gizliyor (test bağlantısı canlı)', () => {
  const hidden = hiddenTargets(ERR);
  assert.ok(
    hidden.size >= 3,
    `hata dalında beklenenden az gizleme bulundu (${hidden.size}) — parser bozulmuş ya da dal `
    + `yeniden yazılmış olabilir. Bulunanlar: ${JSON.stringify([...hidden])}`
  );
});

test('hata turunda gizlenen her öge, sonraki çalıştırmada geri açılır', () => {
  const hidden = [...hiddenTargets(ERR)];
  const restored = restoredTargets(PRO);
  const stuck = hidden.filter((t) => !restored.has(t) && !KNOWN_UNRESTORED.has(t) && !HIDDEN_BY_DEFAULT.has(t));

  assert.deepEqual(
    stuck,
    [],
    'Hata dalında gizlenen ama fonksiyonun başında geri açılmayan öge(ler) var.\n'
    + 'Sonuç: BAŞARILI bir "Tekrar dene"den sonra bu ögeler ekranda kalıcı olarak eksik kalır;\n'
    + 'kullanıcının sayfayı yenilemekten başka çaresi olmaz.\n'
    + `Takılı kalanlar: ${JSON.stringify(stuck)}`
  );
});

test('KNOWN_UNRESTORED çürümemiş (düzeltilen kayıt listede kalmamış)', () => {
  const restored = restoredTargets(PRO);
  const hidden = hiddenTargets(ERR);
  const stale = [...KNOWN_UNRESTORED].filter((t) => restored.has(t) || !hidden.has(t));

  assert.deepEqual(
    stale,
    [],
    'KNOWN_UNRESTORED kaydı artık geçerli değil — hata düzeltilmiş ya da öge artık gizlenmiyor.\n'
    + 'Bu satır(lar)ı listeden SİL, yoksa ileride gerçek bir regresyonu maskeler.\n'
    + `Geçersiz kayıtlar: ${JSON.stringify(stale)}`
  );
});
