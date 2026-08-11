/**
 * Tailwind build config — Play CDN'in yerine STATİK derleme (CSP sıkılaştırma için).
 * content: app.js + her iki HTML kabuğu taranır; KULLANILAN utility'ler public/tailwind.css'e yazılır.
 * app.js bazı sınıfları dinamik kurar (${badge} vb.) ama bunlar kaynakta literal string olarak
 * geçtiği için tarayıcı yakalar. Riskli/üretilen sınıflar için safelist altta.
 * Yeniden derle: `npm run build:css` (sınıf ekleyince ŞART).
 */
/** @type {import('tailwindcss').Config} */
module.exports = {
  /* ⚠️ 08-12: `index.html` ve `landing.js` çıkarıldı, eski landing silindi.
     Geriye YALNIZ panel kaldı; `public/tailwind.css` artık sadece onun
     kullandığı utility'leri taşıyor. */
  content: ['./public/app.js', './public/app.html'],
  theme: { extend: {} },
};
