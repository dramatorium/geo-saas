/**
 * "Google ile devam et" düğmesinin OKUNABİLİRLİĞİ.
 *
 * ⚠️⚠️ NEDEN VAR. 08-19'da düğme yayına beyaz üstüne beyaz metinle çıktı:
 *    zemin `#fff` diye SABİTLENMİŞ, metin ise `var(--ink)` diye JETONDAN
 *    geliyordu. İki kimlik kabuğu da koşulsuz koyu (`--ink:#f7f7f5`), yani
 *    metin görünmüyordu. Kullanıcı ekran görüntüsüyle bildirdi.
 *
 *    Sınıf şu: BİR YÜZEYİN ZEMİNİ SABİT, ÖN PLANI JETONDAN GELİYORSA iki ayrı
 *    renk sistemi kurulmuş olur ve ikisi ilk palet değişiminde ayrışır. Test
 *    metin taraması yapmıyor; CSS'ten jetonları çözüp GERÇEK kontrast oranını
 *    hesaplıyor, yani "beyaz üstüne beyaz" 1,0 ile anında düşüyor.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const HTML = readFileSync(new URL('../public/app.html', import.meta.url), 'utf8');

/** Bir kural gövdesi (yalnız jeton blokları için; eleman değerleri cascade'den gelir). */
function kuralGovdesi(secici) {
  const at = HTML.indexOf(secici);
  assert.notEqual(at, -1, `kural bulunamadı: ${secici}`);
  const bas = HTML.indexOf('{', at) + 1;
  const son = HTML.indexOf('}', bas);
  return HTML.slice(bas, son).replace(/\/\*[\s\S]*?\*\//g, '');
}

/**
 * TARAYICININ GERÇEKTEN UYGULADIĞI DEĞER.
 *
 * ⚠️⚠️ İLK YAZIMDA BU TEST TEK BİR KURALI OKUYORDU VE YALANCI YEŞİL VERDİ.
 *    Düğmenin sınıfı `btn btn-ghost gbtn`; `.okami-auth .btn` de
 *    `border:1px solid transparent` yazıyor ve `.gbtn`den SONRA geliyor. İkisi
 *    de (0,2,0) özgüllükte olduğu için kenar saydama düşüyordu, ama nöbetçi
 *    yalnız `.gbtn` bloğuna baktığı için "kenar var" diyordu. Ekran görüntüsü
 *    çürüttü. Artık eşleşen TÜM kurallar toplanıp özgüllük + kaynak sırasına
 *    göre çözülüyor, yani ölçülen şey ekrandaki değer.
 */
const KURALLAR = (() => {
  const stil = [...HTML.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map((m) => m[1]).join('\n')
    .replace(/\/\*[\s\S]*?\*\//g, '');
  const cikti = [];
  /* @media / @supports gövdeleri bilerek DIŞARIDA: bu düğmenin sorumlu olduğu
     hiçbir kural sorgu içinde değil ve düz bir ayrıştırıcı onları yanlış
     eşleştirirdi. Aşağıdaki nöbetçi kapsamın daralmadığını kolluyor. */
  for (const m of stil.matchAll(/([^{}@]+)\{([^{}]*)\}/g)) {
    const secici = m[1].trim();
    if (!secici || secici.startsWith('@')) continue;
    for (const tek of secici.split(',')) cikti.push({ secici: tek.trim(), govde: m[2], sira: cikti.length });
  }
  return cikti;
})();

/** (sınıf+sözde, etiket) — id kullanılmıyor. */
function ozgulluk(sec) {
  return [
    (sec.match(/\.[a-zA-Z_-]+|:[a-z-]+(?!\()/g) || []).length,
    (sec.match(/(^|[\s>+~])[a-z]+(?![\w-])/g) || []).length,
  ];
}

/**
 * `SHELL TARGET` biçimli bir seçici, verilen sınıf listesindeki `<a>`yı seçiyor mu?
 * Torun seçicileri (`a.gbtn svg`) ve başka etiketler elenir.
 */
function eslesir(sec, kabuk, siniflar, hover) {
  const parca = sec.split(/\s+/);
  if (parca.length !== 2) return false;
  if (parca[0] !== kabuk.replace('{', '')) return false;
  let hedef = parca[1];
  if (hedef.includes(':hover')) {
    if (!hover) return false;
    hedef = hedef.replace(':hover', '');
  } else if (hedef.includes(':')) return false;
  const etiket = hedef.match(/^[a-z]+/);
  if (etiket && etiket[0] !== 'a') return false;
  const gerekli = hedef.match(/\.[a-zA-Z_-]+/g) || [];
  if (!gerekli.length) return false;
  return gerekli.every((c) => siniflar.includes(c.slice(1)));
}

/** Elemanın SON değeri: eşleşen kurallar özgüllük + sıra ile çözülür. */
function hesaplanan(ad, kabuk, { hover = false, siniflar = ['btn', 'btn-ghost', 'gbtn'] } = {}) {
  const uygun = KURALLAR
    .filter((k) => eslesir(k.secici, kabuk, siniflar, hover))
    .map((k) => ({ ...k, oz: ozgulluk(k.secici) }))
    .sort((x, y) => (x.oz[0] - y.oz[0]) || (x.oz[1] - y.oz[1]) || (x.sira - y.sira));
  let deger = null;
  for (const k of uygun) {
    const d = bildirim(k.govde, ad);
    if (d) deger = d;
    /* Kısa yazım uzun yazımı ezer: `border: 1px solid X` sonrası gelen
       `border-color: Y` kazanır ama TERSİ de doğru, sıra belirleyici. */
    if (ad === 'border-color') {
      const kisa = bildirim(k.govde, 'border');
      if (kisa) deger = kisa.replace(/^\s*\S+\s+\S+\s+/, '');
    }
  }
  return deger;
}

function bildirim(govde, ad) {

  const m = govde.match(new RegExp(`(?:^|;)\\s*${ad}\\s*:\\s*([^;]+)`));
  return m ? m[1].trim() : null;
}

/** Kabuk jetonları: `.okami-auth{ --card:#232327; ... }`. */
function jetonlar(secici) {
  const govde = kuralGovdesi(secici);
  const harita = {};
  for (const m of govde.matchAll(/(--[a-z-]+)\s*:\s*([^;]+)/g)) harita[m[1]] = m[2].trim();
  return harita;
}

/** `#rgb` / `#rrggbb` → [r,g,b]. `rgba(...)` zemine KARIŞTIRILIR. */
function renk(deger, zemin) {
  const v = String(deger).trim();
  const rgba = v.match(/^rgba?\(([^)]+)\)$/);
  if (rgba) {
    const [r, g, b, a = '1'] = rgba[1].split(',').map((x) => x.trim());
    const alfa = Number(a);
    const on = [Number(r), Number(g), Number(b)];
    if (!zemin) return on;
    /* Yarı saydam renk EKRANDA zeminle karışıyor; ham değeri ölçmek yanlış
       sonuç verir (bu depoda kenar renkleri hep rgba). */
    return on.map((k, i) => Math.round(k * alfa + zemin[i] * (1 - alfa)));
  }
  const hex = v.replace('#', '');
  const tam = hex.length === 3 ? hex.split('').map((c) => c + c).join('') : hex;
  assert.match(tam, /^[0-9a-fA-F]{6}$/, `renk çözülemedi: ${deger}`);
  return [0, 2, 4].map((i) => parseInt(tam.slice(i, i + 2), 16));
}

/** `var(--x)` / `transparent` / düz renk → [r,g,b]. */
function coz(deger, tokenlar, kartRengi) {
  const v = String(deger).trim();
  if (v === 'transparent') {
    assert.ok(kartRengi, 'transparent çözmek için kart rengi gerekli');
    return kartRengi;
  }
  const va = v.match(/^var\(\s*(--[a-z-]+)\s*(?:,\s*([^)]+))?\)$/);
  if (va) {
    const ham = tokenlar[va[1]] || va[2];
    assert.ok(ham, `jeton tanımsız: ${va[1]}`);
    return coz(ham, tokenlar, kartRengi);
  }
  return renk(v, kartRengi);
}

function bagilParlaklik([r, g, b]) {
  const k = [r, g, b].map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * k[0] + 0.7152 * k[1] + 0.0722 * k[2];
}

function kontrast(a, b) {
  const [x, y] = [bagilParlaklik(a), bagilParlaklik(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}

const KABUKLAR = ['.okami-auth{', '.okami-onb{'];
const KABUK_SEC = { '.okami-auth{': '.okami-auth', '.okami-onb{': '.okami-onb' };

test('⚠️⚠️ düğme metni HER İKİ kimlik kabuğunda da OKUNUYOR (AA)', () => {
  for (const kabuk of KABUKLAR) {
    const sec = KABUK_SEC[kabuk];
    const t = jetonlar(kabuk);
    const zeminHam = hesaplanan('background', sec);
    const metinHam = hesaplanan('color', sec);
    assert.ok(zeminHam && metinHam, `${sec}: düğme zemini ya da metin rengi hiç uygulanmıyor`);

    const kart = coz(t['--card'], t, null);
    const zemin = coz(zeminHam, t, kart);
    const metin = coz(metinHam, t, zemin);
    const oran = kontrast(metin, zemin);
    assert.ok(
      oran >= 4.5,
      `${sec} içinde düğme metni okunmuyor: ${oran.toFixed(2)}:1 `
      + `(metin ${metinHam} → rgb(${metin}), zemin ${zeminHam} → rgb(${zemin})). `
      + 'AA eşiği 4,5. Zemin SABİT bir renkse metin de sabit olmalı; ikisi ayrı '
      + 'kaynaktan gelirse ilk palet değişiminde ayrışırlar.',
    );
  }
});

test('⚠️ HOVER da okunuyor (basınca metin kaybolmamalı)', () => {
  /* İlk yazımda hover zemini `var(--inset)` ile koyuya dönüyordu; düğme
     basılınca yüzeyini komple değiştiriyordu ve metin ancak O ZAMAN okunur
     hâle geliyordu. Yani hatanın yönü tersineydi, ikisini de ölçmek gerek. */
  for (const kabuk of KABUKLAR) {
    const sec = KABUK_SEC[kabuk];
    const t = jetonlar(kabuk);
    const kart = coz(t['--card'], t, null);
    const zeminHam = hesaplanan('background', sec, { hover: true });
    assert.ok(zeminHam, `${sec}: hover zemini yok`);
    const zemin = coz(zeminHam, t, kart);
    const metin = coz(hesaplanan('color', sec, { hover: true }), t, zemin);
    const oran = kontrast(metin, zemin);
    assert.ok(oran >= 4.5, `${sec} hover'da metin okunmuyor: ${oran.toFixed(2)}:1`);
  }
});

test('⚠️⚠️ düğme kenarı EKRANDA görünür (cascade sonrası, kural içinde değil)', () => {
  /* ⚠️⚠️ BU TESTİN İLK SÜRÜMÜ YALANCI YEŞİLDİ. Yalnız `.gbtn` bloğuna bakıyordu
     ve orada `border:1px solid var(--rule)` yazıyordu, ama ekranda kenar YOKTU:
     `.okami-auth .btn` aynı özgüllükte `border:1px solid transparent` diyor ve
     SONRA geliyor. Üstelik iki kabuk ayrışmıştı: `.okami-onb .btn-ghost` kenarı
     geri koyuyor, `.okami-auth .btn-ghost` diye bir kural yok. Kullanıcı
     ekran görüntüsüyle bildirdi; nöbetçi görmedi çünkü YANLIŞ ŞEYİ ölçüyordu.
     Kenar tek yapısal ipucu: zemin kartla aynı renkte olduğu için düğmenin
     nerede bittiğini yalnız o söylüyor. */
  for (const kabuk of KABUKLAR) {
    const sec = KABUK_SEC[kabuk];
    const t = jetonlar(kabuk);
    const kart = coz(t['--card'], t, null);
    const kenarHam = hesaplanan('border-color', sec);
    assert.ok(kenarHam, `${sec}: düğmenin kenarı yok`);
    assert.notEqual(kenarHam.trim(), 'transparent', `${sec}: kenar saydam, düğme sınırsız görünüyor`);
    const oran = kontrast(coz(kenarHam, t, kart), kart);
    assert.ok(oran >= 1.2, `${sec} kenarı kartla kaynaşmış: ${oran.toFixed(2)}:1 (${kenarHam})`);
    assert.ok(oran <= 4.5, `${sec} kenarı fazla baskın: ${oran.toFixed(2)}:1`);
  }
});

test('⚠️ iki kabuk AYNI düğmeyi çiziyor', () => {
  /* 08-01'de bu iki kabuğun jetonları ayrı yazıldığı için birinde görünen stil
     ötekinde uygulanmıyordu; 08-19'da aynı ayrışma kenar üzerinden tekrarladı
     (kayıt ekranında kenarlı, giriş ekranında kenarsız). Değerler cascade
     sonrası karşılaştırılıyor. */
  for (const ad of ['background', 'color', 'border-color']) {
    assert.equal(
      hesaplanan(ad, '.okami-auth'), hesaplanan(ad, '.okami-onb'),
      `giriş ve kayıt ekranlarında düğmenin \`${ad}\` değeri ayrışmış`,
    );
  }
});

test('⚠️ zemin ve metin AYNI kaynaktan geliyor (sabit renk + jeton karışımı yok)', () => {
  /* Kontrast testi bugünkü paletle geçse bile, sabit bir zemin + jeton bir
     metin gelecek palet değişiminde ayrışır. Asıl hata buydu; sayıyı değil
     KURALI kolluyoruz. */
  const zemin = hesaplanan('background', '.okami-auth');
  const metin = hesaplanan('color', '.okami-auth');
  const sabit = (v) => /^#|^rgba?\(/.test(String(v).trim());
  assert.equal(
    sabit(zemin), sabit(metin),
    `düğmenin zemini (${zemin}) ve metni (${metin}) FARKLI kaynaklardan geliyor: `
    + 'biri sabit renk, öteki jeton. Palet değişince ayrışırlar (08-19 hatası).',
  );
});

test('⚠️ düğmenin hiçbir kuralı @media içine kaçmadı', () => {
  /* Cascade çözücü `@media` gövdelerini bilerek atlıyor. Bugün düğmenin hiçbir
     kuralı sorgu içinde değil; biri oraya taşınırsa çözücü onu göremez ve
     testler sessizce eksik ölçmeye başlar. */
  const stil = HTML.replace(/\/\*[\s\S]*?\*\//g, '');
  for (const m of stil.matchAll(/@(?:media|supports)[^{]*\{([\s\S]*?)\n\s{6}\}/g)) {
    assert.ok(!/\.gbtn/.test(m[1]), '`.gbtn` kuralı bir @media bloğuna taşınmış; cascade çözücü onu göremiyor');
  }
});

test('⚠️⚠️ düğme GEOMETRİSİNİ kendi yazmıyor (birincil düğmeyle aynı ölçüde kalsın)', () => {
  /* ⚠️⚠️ ÖLÇÜLDÜ: elle `min-height:46px` yazınca düğme 72px oluyordu, birincil
     "Giriş yap" ise 47,75px. Sebep `box-sizing`: bu kabuklarda `border-box`
     YOK (yalnız `.okp *` alıyor), yani 46 içerik + 24 padding + 2 kenar = 72.
     Sayıyı düzeltmek YETMEZDİ: iki kabuğun `.btn` ölçüleri bilerek farklı
     (auth 12px/14.5px/10px, onb 11px/14px/12px) ve elle yazılan tek bir değer
     ikisinden birinde mutlaka tutmazdı. Kural şu: geometri paylaşılan `.btn`
     kuralından DEVRALINIR, `.gbtn` yalnız RENK ve yerleşim söyler. */
  const govde = kuralGovdesi('.okami-auth a.gbtn, .okami-onb a.gbtn{');
  const yasak = ['min-height', 'height', 'padding', 'font-size', 'border-radius', 'border-width'];
  for (const ad of yasak) {
    assert.equal(
      bildirim(govde, ad), null,
      `\`${ad}\` .gbtn içinde yazılmış; geometri .btn'den devralınmalı, yoksa `
      + 'Google düğmesi birincil düğmeden farklı ölçüde çizilir (08-19: 72px vs 47,75px).',
    );
  }
  /* `border` KISA YAZIMI da yasak: içinde genişlik taşıyor ve `.btn`inkini ezer. */
  assert.equal(bildirim(govde, 'border'), null, '`border` kısa yazımı genişliği de eziyor; yalnız `border-color` yaz');
  assert.ok(bildirim(govde, 'border-color'), 'kenar rengi hiç verilmemiş');
});

test('⚠️ seçici KAYNAK SIRASINDAN bağımsız kazanıyor', () => {
  /* `.gbtn` (0,2,0) ile `.okami-auth .btn` (0,2,0) eşit; sonra gelen kazanıyordu
     ve `.btn` sonra geliyor. `a` eklemek (0,2,1) yapıyor, yani kural nereye
     yazılırsa yazılsın ve ileride hangi `.btn` kuralı eklenirse eklensin
     kazanıyor. Bu, düzeltmenin KENDİSİ; sayıyı değil dayanıklılığı kolluyoruz. */
  const gbtn = KURALLAR.find((k) => /a\.gbtn$/.test(k.secici));
  assert.ok(gbtn, '`a.gbtn` seçicisi yok; etiket düşürülmüş, kural yine sıraya bağımlı');
  const rakipler = KURALLAR.filter((k) => /\.(btn|btn-ghost)$/.test(k.secici) && k.secici.includes('okami-'));
  assert.ok(rakipler.length, 'karşılaştırılacak `.btn` kuralı bulunamadı');
  for (const r of rakipler) {
    const [a1, b1] = ozgulluk(gbtn.secici);
    const [a2, b2] = ozgulluk(r.secici);
    assert.ok(a1 > a2 || (a1 === a2 && b1 > b2), `\`${r.secici}\` \`${gbtn.secici}\`i ezebiliyor`);
  }
});
