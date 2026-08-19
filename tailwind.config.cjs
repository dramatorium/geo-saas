/**
 * Tailwind build config — Play CDN'in yerine STATİK derleme (CSP sıkılaştırma için).
 *
 * ⚠️⚠️ `content` PANELİN GERÇEK DOSYALARINI GÖSTERMEK ZORUNDA (08-17 düzeltmesi).
 *    Panel 80dc89d ile dokuz parçaya bölününce `public/app.js` DİSKTEN KALKTI ama
 *    bu liste hâlâ onu tarıyordu. Sonuç: Tailwind hiçbir kaynak bulamıyor,
 *    `public/tailwind.css` 19 Haziran'da donmuş hâlde kalıyor ve o tarihten
 *    sonra eklenen her sınıf SESSİZCE ÜRETİLMİYOR.
 *    Ölçüldü: Studio ekranının kullandığı `animate-pulse`, `h-3`,
 *    `bg-emerald-500/90`, `sr-only`, `line-clamp-2`, `divide-y`,
 *    `aspect-[1.91/1]` sınıflarının hiçbiri CSS'te yoktu; yükleme çubukları
 *    0px yüksekliğinde, birincil düğmeler zeminsiz, sosyal önizleme görünmez,
 *    ekran okuyucu için gizlenmiş etiket GÖRÜNÜR metin oluyordu.
 *    Belirti yok: derleme başarılı diyor, test yeşil, kimse fark etmiyor.
 *
 * ⚠️ Sınıflar kaynakta LİTERAL geçtiği sürece tarayıcı yakalar; şablon dizesiyle
 *    parça parça kurulan sınıflar (`'bg-' + renk`) YAKALANMAZ. Bu depoda öyle bir
 *    kullanım yok, eklenirse buraya `safelist` gerekir.
 *
 * ⚠️ `landing/` BURADA DEĞİL: Next kendi Tailwind derlemesini yapıyor.
 *    `public/tailwind.css` yalnız panele servis ediliyor.
 *
 * ⚠️ `content` JOKERLE yazılıyor (`./panel/*.js`), tek tek dosya adıyla DEĞİL.
 *    08-19'da `panel/03-tenant.js` silindi ve bu satır sayesinde burada hiçbir
 *    değişiklik gerekmedi; dosya adı listesi olsaydı silinen yol sessizce
 *    taranmaya devam eder, yukarıdaki 08-17 kırılması tekrarlanırdı.
 *    ⚠️ Parça silmenin ölçülen bedeli CSS'te GÖRÜNÜR: 27.171 -> 18.853 bayt
 *       (169 utility sınıfı düştü). Küçülme tek başına iyi haber DEĞİL, her
 *       seferinde "düşen sınıfları canlı işaretleme hâlâ kullanıyor mu" diye
 *       ölçülmeli; 08-19'da ölçüldü, canlı kayıp sıfır.
 *
 * ⚠️ Yeniden derle: `npm run build:css` (sınıf ekleyince ŞART).
 *    `test/panel-css-butunlugu.test.js` bunu unutmayı yakalar.
 */
/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ['./panel/*.js', './public/*.html', './public/*.js'],
  theme: { extend: {} },
};
