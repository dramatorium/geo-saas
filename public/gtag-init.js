/* Google etiketi (Google Ads · AW-18344712328) — başlatma bloğu.
   ⚠️ NEDEN AYRI DOSYA: Google'ın verdiği kod parçasında bu blok INLINE <script>.
   middleware/securityHeaders.js'te `script-src: ['self']` var ve inline script
   BLOKLU (bilinçli katı politika — bkz. o dosyanın başındaki not). Politikayı
   'unsafe-inline' ile gevşetmek yerine blok same-origin bir dosyaya alındı;
   böylece script-src'ye yalnız googletagmanager.com eklemek yetti.
   ⚠️ Sayfa başına TEK Google etiketi: bu dosya ve gtag/js yükleyicisi her
   sayfada bir kez, <head> içinde çağrılır. */
window.dataLayer = window.dataLayer || [];
function gtag() {
  dataLayer.push(arguments);
}
gtag('js', new Date());
gtag('config', 'AW-18344712328');
