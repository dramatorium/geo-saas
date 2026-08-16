/**
 * Auth tam-ekran katmanı ile bildirim (toast) katmanının YIĞILMA SIRASI.
 *
 * NEDEN KRİTİK: giriş ve kayıt ekranlarında kullanıcıya gösterilen HER hata
 * `toast(err.message, 'error')` üzerinden gidiyor — "şifre yanlış", "e-posta
 * doğrulanmamış", "KVKK onayı gerekli" hepsi. 2026-08-01'de auth ekranı panelin
 * içerik kabından çıkarılmak için `position:fixed; inset:0; z-index:40` aldı.
 *
 * Toast `z-50` (Tailwind) ile SABİT konumlu ve aynı yığılma bağlamında.
 * 40 < 50 olduğu sürece hata mesajı auth ekranının ÜSTÜNDE görünür.
 * Biri auth'un z-index'ini 50'ye eşit/üstüne çıkarırsa **giriş hataları tamamen
 * görünmez olur**: kullanıcı butona basar, hiçbir şey olmaz gibi görünür.
 * Sessiz, yüksek etkili ve testsiz bir kırılma olurdu.
 *
 * NOT: panelin z-index ölçeği ad-hoc (0,1,2,30,40,50,60,70,75,80,85,86,90,95,120,130).
 * Bu test ölçeği düzeltmiyor — yalnız DOĞRULUĞU etkileyen tek ilişkiyi kilitliyor.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { panelKaynagi } from './helpers/panelKaynak.js';

const ROOT = path.dirname(fileURLToPath(new URL('../package.json', import.meta.url)));
const APP_HTML = readFileSync(path.join(ROOT, 'public', 'app.html'), 'utf8');
const APP_JS = panelKaynagi();

/** `.okami-auth{ … }` gövdesini dengeli süslü parantezle çıkarır. */
function authRuleBody() {
  const start = APP_HTML.indexOf('.okami-auth{');
  assert.notEqual(start, -1, '.okami-auth kuralı bulunamadı — CSS yeniden düzenlendiyse testi güncelle');
  let i = APP_HTML.indexOf('{', start) + 1;
  const from = i;
  let depth = 1;
  while (i < APP_HTML.length && depth > 0) {
    if (APP_HTML[i] === '{') depth += 1;
    else if (APP_HTML[i] === '}') depth -= 1;
    i += 1;
  }
  return APP_HTML.slice(from, i - 1).replace(/\/\*[\s\S]*?\*\//g, '');
}

/** toast() gövdesindeki Tailwind `z-N` sınıfından sayıyı çeker. */
function toastZIndex() {
  const at = APP_JS.indexOf('function toast');
  assert.notEqual(at, -1, 'toast() bulunamadı');
  const body = APP_JS.slice(at, at + 900);
  const m = body.match(/\bz-(\d+)\b/);
  assert.ok(m, 'toast() içinde Tailwind z-N sınıfı bulunamadı — bildirim katmanı nasıl konumlanıyor?');
  return Number(m[1]);
}

test('auth ekranı tam-ekran katmanı olarak konumlanıyor (kabın dışına çıkıyor)', () => {
  const body = authRuleBody();
  assert.match(body, /position:\s*fixed/, 'auth ekranı panelin #view kabından çıkmak için fixed olmalı');
  assert.match(body, /inset:\s*0/, 'inset:0 olmadan viewport\'u doldurmaz (kabın dolgusu kenarlarda gri bırakır)');
  assert.match(body, /overflow:\s*auto/, 'dar ekranda içerik viewport\'tan uzun olabilir → kendi içinde kaydırmalı');
});

test('auth katmanı bildirim (toast) katmanının ALTINDA kalır — yoksa giriş hataları görünmez', () => {
  const authZ = Number(authRuleBody().match(/z-index:\s*(\d+)/)?.[1]);
  const toastZ = toastZIndex();

  assert.ok(Number.isFinite(authZ), 'auth katmanının z-index\'i okunamadı');
  assert.ok(
    authZ < toastZ,
    `auth z-index (${authZ}) toast z-index'inin (${toastZ}) ALTINDA olmalı.\n`
    + 'Aksi hâlde giriş/kayıt hataları ("şifre yanlış", "e-posta doğrulanmamış", "KVKK onayı\n'
    + 'gerekli") auth ekranının arkasında kalır ve kullanıcı butona basınca hiçbir şey olmamış\n'
    + 'gibi görünür. Auth katmanını yükseltmen gerekiyorsa toast\'ı da yükselt.'
  );
});

test('auth hataları gerçekten toast ile yüzeye çıkıyor (test anlamını korusun)', () => {
  // Bu iddia olmazsa yukarıdaki sıralama testi, hata yüzeyi değiştiğinde sessizce
  // anlamsızlaşırdı — hâlâ geçer ama artık hiçbir şeyi korumaz.
  //
  // ⚠️ İLK HÂLİ YETERSİZDİ (mutasyonla yakalandı): pencerede `toast(..., 'error')`
  // ARAMAK yetmiyor, çünkü aynı handler'da başka bir hata toast'ı daha var (KVKK
  // onayı uyarısı). Yakalanan hatayı `err.message` ile YÜZEYE ÇIKARAN yolu aramak
  // gerekiyor — mutasyon testi tam olarak bunu ortaya çıkardı.
  const at = APP_JS.indexOf("$('#authForm').onsubmit");
  assert.notEqual(at, -1, 'auth form submit handler bulunamadı');
  const authSubmit = APP_JS.slice(at, at + 1600);

  const catchBodies = [...authSubmit.matchAll(/catch\s*\(\s*(\w+)\s*\)\s*\{([\s\S]{0,300}?)\}/g)]
    .map((m) => ({ param: m[1], body: m[2] }));
  assert.ok(catchBodies.length > 0, 'auth submit handler\'ında catch bloğu yok — hata yolu nerede?');

  const surfacesError = catchBodies.some(({ param, body }) =>
    new RegExp(`toast\\(\\s*${param}\\.message`).test(body));
  assert.ok(
    surfacesError,
    'auth submit\'in catch bloğu yakalanan hatayı toast(err.message, ...) ile göstermeli.\n'
    + 'Hata yüzeyi değiştiyse (ör. inline uyarı, modal) yukarıdaki z-index sıralama testi\n'
    + 'artık doğru katmanı korumuyor demektir — ikisini birlikte güncelle.'
  );
});
