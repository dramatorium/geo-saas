// Case-study kareleri: GERÇEK ekran görüntüsü tek piksel bile değişmeden, marka çerçevesine oturtulur.
// ⚠️ Ekran görüntüleri ÖLÇÜMÜN KENDİSİ — hiçbir AI modeli üzerinden geçirilmiyor; yalnız çerçeve/zemin/etiket ekleniyor.
// Zemin higgsfield'de üretildi (yalnız prompt; hiçbir dosya yüklenmedi).
import { chromium } from 'playwright';
import { readFileSync, writeFileSync } from 'node:fs';

const DIR = import.meta.dirname;

const CARDS = [
  { f: 's1.png', w: 1200, h: 772,
    chip: 'Google İşletme Profili',
    title: '118 işletme profili etkileşimi',
    sub: 'Şubat – Temmuz 2026 · Lagant Yapı' },
  // ⚠️ crop = YALNIZ BOŞ SAYFA KENARI kırpılır (Google/Gemini sayfalarının sağı bomboş).
  // İçerik, rakam, isim, URL hiçbir yerde kırpılmıyor — ölçümün kendisine dokunulmuyor.
  { f: 's2.png', w: 1863, h: 934, crop: [0, 0, 1240, 934],
    chip: 'Google · arama sonuçları',
    title: '“rize boyacı” — yerel pakette ilk sırada',
    sub: 'Harita paketi + organik sonuç, aynı sorguda' },
  { f: 's3.png', w: 1870, h: 911,
    chip: 'Google Search Console',
    title: '154 tıklama · 4,35 B gösterim · ort. konum 3,2',
    sub: 'Son 6 ay · lagantyapi.com' },
  { f: 's4.png', w: 1598, h: 917,
    chip: 'ChatGPT',
    title: 'AI cevabında markaya atıf',
    sub: '“bana rizede boyacı önerir misin?”' },
  { f: 's5.png', w: 1870, h: 929, crop: [430, 68, 1060, 861],
    chip: 'Gemini',
    title: 'AI cevabında markaya atıf',
    sub: '“bana rizede boyacı önerir misin?”' },
  { f: 's6.png', w: 1914, h: 1384,
    chip: 'AI asistanı',
    title: 'AI cevabında ilk sırada önerildi',
    sub: '“Rize’de boyacı önerir misin?”' },
];

const CARD_W = 2000, CANVAS_W = 2400, PAD_TOP = 300, PAD_BOT = 260;

const geo = (c) => {
  const [cx, cy, cw, ch] = c.crop || [0, 0, c.w, c.h];
  const scale = CARD_W / cw;
  return { cardH: Math.round(ch * scale),
           imgW: Math.round(c.w * scale), imgH: Math.round(c.h * scale),
           left: Math.round(-cx * scale), top: Math.round(-cy * scale) };
};

const page_html = (c) => {
  const g = geo(c);
  const cardH = g.cardH;
  const H = PAD_TOP + cardH + PAD_BOT;
  return `<!doctype html><html><head><meta charset="utf-8"><style>
@font-face{font-family:'Urbanist';src:url(urbanist-var-latin.woff2) format('woff2');font-weight:100 900;unicode-range:U+0000-00FF,U+0131,U+0152-0153,U+2000-206F;}
@font-face{font-family:'Urbanist';src:url(urbanist-var-latinext.woff2) format('woff2');font-weight:100 900;unicode-range:U+0100-024F,U+1E00-1EFF,U+2C60-2C7F,U+A720-A7FF;}
@font-face{font-family:'PJS';src:url(pjs-var-latin.woff2) format('woff2');font-weight:200 800;unicode-range:U+0000-00FF,U+0131,U+0152-0153,U+2000-206F;}
@font-face{font-family:'PJS';src:url(pjs-var-latinext.woff2) format('woff2');font-weight:200 800;unicode-range:U+0100-024F,U+1E00-1EFF,U+2C60-2C7F,U+A720-A7FF;}
*{margin:0;padding:0;box-sizing:border-box}
html,body{width:${CANVAS_W}px;height:${H}px}
body{position:relative;overflow:hidden;background:#f7f2ea}
.bg{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;object-position:center bottom}
.veil{position:absolute;inset:0;background:linear-gradient(180deg,rgba(255,253,249,.55),rgba(255,253,249,.18) 42%,rgba(247,242,234,.30));}
.in{position:relative;padding:96px 200px}
.chip{display:inline-flex;align-items:center;gap:14px;font-family:'PJS';font-size:26px;font-weight:700;
  letter-spacing:.02em;color:#6b5b4c;background:rgba(255,255,255,.72);border:1px solid #ece4da;
  padding:14px 26px;border-radius:999px;box-shadow:0 4px 14px rgba(64,38,20,.06)}
.chip i{width:10px;height:10px;border-radius:50%;background:#bf4d24;display:block}
h1{font-family:'Urbanist';font-size:64px;font-weight:600;letter-spacing:-.02em;line-height:1.1;
  color:#241a12;margin:34px 0 10px}
p.sub{font-family:'PJS';font-size:30px;font-weight:500;color:#6b5b4c;line-height:1.4}
.shot{position:relative;margin-top:58px;width:${CARD_W}px;height:${cardH}px;border-radius:26px;overflow:hidden;
  background:#fff;border:1px solid #e6dcd0;box-shadow:0 40px 90px rgba(64,38,20,.16),0 10px 26px rgba(64,38,20,.10)}
.shot img{position:absolute;display:block;width:${g.imgW}px;height:${g.imgH}px;left:${g.left}px;top:${g.top}px}
.foot{position:absolute;left:200px;right:200px;bottom:96px;display:flex;align-items:center;
  justify-content:space-between;font-family:'PJS';font-size:24px;color:#93826f}
.brand{display:flex;align-items:center;gap:14px;font-weight:700;color:#241a12;font-size:28px}
.brand img{width:40px;height:40px;display:block}
</style></head><body>
<img class="bg" src="bg.jpg" alt="">
<div class="veil"></div>
<div class="in">
  <span class="chip"><i></i>${c.chip}</span>
  <h1>${c.title}</h1>
  <p class="sub">${c.sub}</p>
  <div class="shot"><img src="${c.f}" alt=""></div>
</div>
<div class="foot">
  <span class="brand"><img src="mark.svg" alt="">Okami</span>
  <span>Gerçek ölçüm · ekran görüntüsü rötuşsuz</span>
</div>
</body></html>`;
};

const browser = await chromium.launch({ channel: 'chrome', args: ['--allow-file-access-from-files'] });
for (const [i, c] of CARDS.entries()) {
  const H = PAD_TOP + geo(c).cardH + PAD_BOT;
  const htmlPath = `${DIR}/_page${i}.html`;
  writeFileSync(htmlPath, page_html(c));
  const page = await browser.newPage({ viewport: { width: CANVAS_W, height: H }, deviceScaleFactor: 1 });
  await page.goto('file://' + htmlPath);
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${DIR}/out-${i + 1}.png` });
  await page.close();
  console.log('ok', i + 1, `${CANVAS_W}x${H}`, c.chip);
}
await browser.close();
