/* Okami — AKT0 açılış perdesi first-paint kapısı (yalnız index.html'de, head'de blocking).
   Karar boyamadan ÖNCE: ilk ziyaretse <html>.intro-on ekler ve bayrağı ANINDA yazar
   ("ilk açılışta göster, sonra gösterme" — tüketim gösterim anında). CSS varsayılanı
   html:not(.intro-on) .act-open{display:none} → tekrar-ziyaret/no-JS'de perde hiç yer kaplamaz, flash yok.
   Önizleme: ?intro=1 → her yüklemede zorla göster (bayrak YAZMAZ — tekrar izlenebilir) · ?intro=0 → zorla gizle.
   CSP script-src 'self' için harici dosya. */
(function () {
  var force = null;
  try { force = new URLSearchParams(location.search).get('intro'); } catch (e) {}
  if (force === '0') return;                                  // zorla gizle
  if (force !== '1') {                                        // normal ziyaretçi yolu
    try {
      if (localStorage.getItem('okami-intro-seen')) return;   // daha önce gördü → perde yok
      localStorage.setItem('okami-intro-seen', '1');          // ilk gösterimde tüketildi
    } catch (e) { return; }                                   // storage engelli → normal sayfa
  }
  document.documentElement.classList.add('intro-on');
})();
