/**
 * Auth ekranlarının marka hizası — yapısal kilit.
 *
 * NEDEN: 2026-08-01'e kadar login (`.okami-auth`) ve signup (`.okami-onb`) terk edilmiş
 * MOR/SOĞUK sistemdeydi (--accent #9333ea, --page #edeff4 Apple grisi, marka paneli mor
 * gradyan) — landing ise krem + terrakota + sıcak espresso. Krem bir landing'den buz gibi
 * mor bir giriş ekranına düşülüyordu.
 *
 * KÖK NEDEN kopyalanmış token setiydi: iki kapsam AYNI bloğu ayrı ayrı taşıyordu ve
 * birbirinden bağımsız sapabiliyordu. Kod düzeltildi ama bunu koruyan hiçbir şey yoktu —
 * mor zaten bir kez yasal sayfalara ve landing token'larına geri sızmıştı.
 *
 * Bu dosya üç şeyi kilitler:
 *   1. Auth kapsamlarında terk edilmiş mor DEĞERLER bulunmasın.
 *   2. İki kapsam PAYLAŞTIĞI token'larda AYNI değeri versin (sapma = sorunun kök nedeni).
 *   3. Şifre göz ikonu kuralları HER İKİ kapsamı da kapsasın (bug buydu: yalnız
 *      `.okami-auth`'a yazılmıştı, signup'ta ikon input'un ALTINA düşüyordu).
 *
 * Metin üzerinden çalışır — `public/app.js`/`app.html` tarayıcı dosyaları, Node testinde
 * import edilemez. Aynı desen `test/edge-injector-beacons.test.js`'te de kullanılıyor.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { panelKaynagi } from './helpers/panelKaynak.js';

const ROOT = path.dirname(fileURLToPath(new URL('../package.json', import.meta.url)));
const APP_HTML = readFileSync(path.join(ROOT, 'public', 'app.html'), 'utf8');

/** Terk edilmiş mor/macenta sistemin değerleri. Auth kapsamlarında olmamalı. */
const ABANDONED_PURPLE = ['#9333ea', '#c026d3', '#a855f7', '#d946ef', '#f3e8ff', 'rgba(147,51,234', 'rgba(147, 51, 234'];

/** `selector{` sonrası dengeli süslü parantezle blok gövdesini çıkarır. */
function ruleBody(src, selector) {
  const start = src.indexOf(`${selector}{`);
  assert.notEqual(start, -1, `seçici bulunamadı: ${selector} — CSS yeniden düzenlendiyse testi güncelle`);
  let i = src.indexOf('{', start) + 1;
  let depth = 1;
  const from = i;
  while (i < src.length && depth > 0) {
    if (src[i] === '{') depth += 1;
    else if (src[i] === '}') depth -= 1;
    i += 1;
  }
  return src.slice(from, i - 1);
}

/** Blok gövdesindeki `--ad:değer;` çiftlerini haritaya çevirir (yorumlar atılır). */
function customProps(body) {
  const clean = body.replace(/\/\*[\s\S]*?\*\//g, '');
  const out = new Map();
  for (const m of clean.matchAll(/(--[a-z0-9-]+)\s*:\s*([^;]+);/gi)) {
    out.set(m[1], m[2].trim());
  }
  return out;
}

/* ⚠️⚠️ KOYU TEMA BLOKLARI ARTIK YOK — TESTE GERİ EKLEME.
   Bu dosya `html[data-theme="dark"] .okami-auth` ve `.okami-onb` bloklarını da
   okuyordu; ikisi de `public/app.html`ten BİLEREK kaldırıldı. Gerekçe oradaki
   notta yazılı: giriş ekranı landing ile panel arasındaki köprü ve landing'in
   tek yüzeyi var (#1b1b1e); auth iki farklı yüzeye açılırsa marka kopuyor.
   Artık tek palet var ve ekran her zaman koyu.
   ⚠️ Testi bu yüzden gevşetmedik: aşağıdaki üç kilit (mor sızıntısı, login↔signup
      token eşitliği, göz ikonu kapsamı) AYNEN duruyor, yalnız taranan blok sayısı
      dörtten ikiye indi. Koyu tema geri gelirse blokları da kontrolleri de geri ekle. */
const AUTH = ruleBody(APP_HTML, '.okami-auth');
const ONB = ruleBody(APP_HTML, '.okami-onb');

test('auth kapsamlarında terk edilmiş MOR sistem kalmadı', () => {
  const scopes = { '.okami-auth': AUTH, '.okami-onb': ONB };
  const hits = [];
  for (const [name, body] of Object.entries(scopes)) {
    const lower = body.toLowerCase().replace(/\/\*[\s\S]*?\*\//g, '');
    for (const purple of ABANDONED_PURPLE) {
      if (lower.includes(purple)) hits.push(`${name} → ${purple}`);
    }
  }
  assert.deepEqual(
    hits,
    [],
    'Terk edilmiş mor/macenta değerler auth kapsamına geri sızmış.\n'
    + 'Canlı yön: krem #f4ede4 · espresso #241a12 · terrakota #bf4d24 (metin kesimi #b8481f).\n'
    + `Bulunanlar: ${JSON.stringify(hits, null, 2)}`
  );
});

test('login ve signup PAYLAŞTIĞI token\'larda aynı değeri verir (sapma kilidi)', () => {
  // --o-shadow BİLEREK hariç: `.okami-auth` tam-viewport grid, `.okami-onb` ortalanmış
  // kart → farklı yükseklik/elevation meşru. Diğer tüm ortak token'lar eşit olmalı.
  const EXEMPT = new Set(['--o-shadow']);

  // ⚠️ `KNOWN_DRIFT` BOŞALDI ve boş kalmalı. İçinde tek kayıt vardı
  // ('koyu tema:--page' — auth #161009 · onb #120d07, gerekçesiz bir dikkatsizlik);
  // koyu tema blokları kaldırılınca o sapma da ortadan kalktı. Yeni bir kayıt
  // eklemeden önce sapmayı DÜZELTMEYİ dene: bu liste kalıcılaşırsa gerçek
  // sapmaları maskelemeye başlar (aşağıdaki çürüme kontrolü tam bunun için var).
  const KNOWN_DRIFT = new Set();

  for (const [label, a, b] of [['tek palet', AUTH, ONB]]) {
    const A = customProps(a);
    const B = customProps(b);
    const shared = [...A.keys()].filter((k) => B.has(k) && !EXEMPT.has(k));
    assert.ok(shared.length >= 8, `${label}: beklenenden az ortak token (${shared.length}) — parser bozulmuş olabilir`);

    const drift = shared
      .filter((k) => A.get(k) !== B.get(k))
      .filter((k) => !KNOWN_DRIFT.has(`${label}:${k}`))
      .map((k) => `${k}: auth=${A.get(k)} · onb=${B.get(k)}`);
    assert.deepEqual(
      drift,
      [],
      `${label}: iki auth kapsamı ortak token'larda AYRIŞMIŞ. Signup'ın login'den bambaşka\n`
      + 'görünmesinin kök nedeni tam olarak buydu — değerleri eşitle ya da token\'ı tek yere taşı.\n'
      + `Sapanlar: ${JSON.stringify(drift, null, 2)}`
    );
  }

  // Bilinen-açık listesi ÇÜRÜMESİN: her kayıt hâlâ gerçekten sapıyor olmalı. Biri
  // düzeltip satırı silmezse, liste ileride GERÇEK bir sapmayı sessizce maskelerdi.
  const stale = [...KNOWN_DRIFT].filter((entry) => {
    const [label, key] = entry.split(':');
    void label;
    const [A, B] = [customProps(AUTH), customProps(ONB)];
    return A.get(key) === B.get(key);
  });
  assert.deepEqual(
    stale,
    [],
    'KNOWN_DRIFT kaydı artık geçerli değil — sapma düzeltilmiş. Bu satır(lar)ı listeden SİL,\n'
    + `yoksa ileride gerçek bir sapmayı maskeler: ${JSON.stringify(stale)}`
  );
});

test('şifre göz ikonu kuralları HER İKİ auth kapsamını da kapsar', () => {
  // Bug (08-01): .pw/.pwtag yalnız `.okami-auth`'a yazılmıştı; signup `.okami-onb`
  // kapsamında olduğu için ikon input'un İÇİNE değil ALTINA düşüyordu (ölçüldü).
  const css = APP_HTML.replace(/\/\*[\s\S]*?\*\//g, '');
  for (const sel of ['.pw', '.pwtog']) {
    const rules = [...css.matchAll(new RegExp(`([^{}\\n]*\\${sel}[^{}\\n]*)\\{`, 'g'))].map((m) => m[1]);
    assert.ok(rules.length > 0, `${sel} kuralı bulunamadı`);
    const kapsiyorAuth = rules.some((r) => r.includes('.okami-auth'));
    const kapsiyorOnb = rules.some((r) => r.includes('.okami-onb'));
    assert.ok(kapsiyorAuth, `${sel} kuralı .okami-auth kapsamını içermeli`);
    assert.ok(
      kapsiyorOnb,
      `${sel} kuralı .okami-onb (signup) kapsamını da içermeli — aksi hâlde şifre göz ikonu `
      + 'signup ekranında input\'un ALTINA düşer.'
    );
  }
});

test('ASCII kurt geri gelmedi (gerçek marka varlığı kullanılıyor)', () => {
  const appjs = panelKaynagi();
  assert.ok(!/initAuthWolf/.test(appjs), 'initAuthWolf geri gelmiş — 3400 noktalık 3B ASCII nokta bulutu, 60fps rAF döngüsü');
  assert.ok(!/id="wolf"/.test(appjs), '<pre id="wolf"> ASCII bloğu geri gelmiş');
  /* ⚠️⚠️ "MARKA PANELİ VAR MI" İDDİASI 08-10'da KALDIRILDI. Burada
     `class="b-wolf" … wolf-auth.webp` aranıyordu, yani panelin VARLIĞI şart
     koşuluyordu. Panel kaldırıldı çünkü SINIFLARININ HİÇBİRİNİN CSS'İ YOKTU
     (.auth-brand/.b-wolf/.b-loop → 0 kural) ve 818px'lik görsel 11 auth
     ekranının hepsinde formu ekran dışına itiyordu.
     ⚠️ ASCII kurt koruması YUKARIDA DURUYOR ve durmalı — o ayrı bir karar
        (3400 noktalık rAF nokta bulutu geri gelmesin). İkisini karıştırma.
     ⚠️ Marka panelini geri getirirsen ÖNCE CSS'ini yaz, sonra bu iddiayı
        geri ekle. */
});
