/* Okami — animasyon önizleme kapısı (?anim=1).
   Kullanıcının Mac'inde "hareketi azalt" (prefers-reduced-motion) AÇIK; 07-12 kararıyla otonom
   animasyonlar bu tercihe saygıdan kapalı. ?anim=1 ile <html>.anim-on eklenir → reduce-motion
   bloklarının html:not(.anim-on) koşulu düşer, animasyonlar açılır (yalnız bu önizleme oturumunda).
   Normal ziyaretçinin tercihi korunur. localStorage YAZMAZ (her yüklemede ?anim=1 gerekir, geri dönülebilir).
   Head'de blocking: ilk boyamadan önce class → animasyon ilk kareden itibaren doğru. CSP script-src 'self'. */
(function () {
  try {
    var v = new URLSearchParams(location.search).get('anim');
    if (v === '1') document.documentElement.classList.add('anim-on');
    else if (v === '0') document.documentElement.classList.add('anim-off'); // zorla kapat (test)
  } catch (e) {}
})();
