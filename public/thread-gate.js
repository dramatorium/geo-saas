/* Okami — sayfa-boyu scrollytelling ipliği ÖNİZLEME kapısı (?thread=a|b|c).
   08-02: üç aday iplik canlı sayfada yan yana denenebilsin diye. Parametresiz sayfa
   DEĞİŞMEZ — üçü de kapalı, canlı ziyaretçi hiçbirini görmez. Karar verilince kazanan
   varsayılana alınır, diğer ikisinin CSS'i ve markup'ı silinir.

   a = görünürlük rayı · b = tek soru, parça parça cevap · c = kurt yolculuğu

   `anim-gate.js` deseninin birebir kardeşi: head'de blocking (ilk boyamadan önce sınıf →
   iplik ilk kareden itibaren doğru yerde, sıçrama yok), localStorage YAZMAZ (her yüklemede
   parametre gerekir, geri dönülebilir), CSP script-src 'self' için ayrı dosya.

   ⚠️ İplikler `--p`yi <body>'den okur; onu scrolly.js'in [data-scrub] motoru yazıyor.
   Kapı yalnız hangi ipliğin GÖRÜNECEĞİNİ seçer, ilerlemeyi hesaplamaz. */
(function () {
  try {
    var v = new URLSearchParams(location.search).get('thread');
    if (v === 'a' || v === 'b' || v === 'c') {
      document.documentElement.classList.add('thread-on', 'thread-' + v);
    }
  } catch (e) {}
})();
