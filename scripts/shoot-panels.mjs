// Final-CTA (.nf-showcase) panel kareleri — CONTEXT.md'deki panel-vis-live reçetesinin aynısı.
// prototype-panel-demo.html → [data-screen] geçişi evaluate içinden (locator.click() timeout veriyor)
// → 1600x1100 @2x PNG → sharp/cwebp ile 1400px webp.
//
// KULLANIM:  node scripts/shoot-panels.mjs <çıkış-klasörü>     (sunucu :3000'de ayakta olmalı)
//   sonra:   ffmpeg -i X.png -vf scale=1400:-1 X-1400.png
//            cwebp -q 80 -sharp_yuv -m 6 X-1400.png -o public/img/panel-X.webp
//
// ⚠️ playwright projenin node_modules'ında DEĞİL (npx önbelleğinde). Çalıştırmadan önce:
//    ln -sfn "$(ls -d ~/.npm/_npx/*/node_modules | head -1)" <çıkış-klasörü>/node_modules
//    ya da `npm i -D playwright`.
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';

const OUT = process.argv[2];
mkdirSync(OUT, { recursive: true });

const SCREENS = ['overview', 'visibility', 'content', 'competitors', 'setup'];

// ⚠️ playwright'ın kendi chromium'u bu makinede kurulu DEĞİL (~/Library/Caches/ms-playwright'ta
// yalnız ffmpeg var). 150MB'lık indirme yerine sistemdeki Google Chrome kullanılıyor.
const browser = await chromium.launch({ channel: 'chrome' });
const page = await browser.newPage({
  viewport: { width: 1600, height: 1100 },
  deviceScaleFactor: 2,
  colorScheme: 'light',
  reducedMotion: 'reduce', // sayaç/animasyon bitmiş halde yakalansın
});

await page.goto('http://localhost:3000/prototype-panel-demo.html', { waitUntil: 'networkidle' });
await page.evaluate(() => document.fonts.ready);

for (const s of SCREENS) {
  await page.evaluate((sel) => {
    const el = document.querySelector(`.topbar-inner [data-screen="${sel}"]`);
    if (el) el.click();            // ⚠️ locator.click() timeout veriyor, evaluate içinden
    window.scrollTo(0, 0);
  }, s);
  await page.waitForTimeout(1200); // ekran geçişi + sayaçlar otursun
  await page.screenshot({ path: `${OUT}/${s}.png`, animations: 'disabled' });
  console.log('shot', s);
}

await browser.close();
