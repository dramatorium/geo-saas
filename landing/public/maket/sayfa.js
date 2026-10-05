/* ═══════════════════════════════════════════════════════════════════════
   MAKETIN SATIR ICI BETIKLERI — okami-maket/index.html sonundaki uc
   `<script>` blogu (2026-09-30'da tasindi).

   ⚠️⚠️ BUNLAR ILK TASIMADA ATLANDI ve uc davranis canlida OLU kaldi:
        1. ust menunun kaydirinca daralip acik renge donmesi (`.yapisik`)
        2. footer "basa don" dugmesi
        3. hero bulut videosunun gorununce oynayip cikinca durmasi
      Sebep: govde donusturucusu isaretlemeyi ilk `<script` etiketine kadar
      almisti, yani sondaki satir ici bloklar hic kopyalanmadi.
   ⚠️ Maketten BIREBIR alindi, yeniden yazilmadi; ic yorumlar da orada
      yazildigi gibi duruyor.
   ═══════════════════════════════════════════════════════════════════════ */
  /* Cubugun alt cizgisi yalniz kaydirildiginda beliriyor.
     ⚠️ `scroll` dinleyicisi `passive`: pasif olmayan dinleyici Chrome'da
        kaydirmayi ana is parcacigina bagliyor ve mobilde takilma uretiyor.
     ⚠️ Is `requestAnimationFrame`e sikistiriliyor; her scroll olayinda
        sinif degistirmek gereksiz stil hesabi demek. */
  (function () {
    var c = document.getElementById('ustmenu-sarmal');
    if (!c) return;
    var bekleyen = false;
    function bak() {
      bekleyen = false;
      c.classList.toggle('yapisik', window.scrollY > 4);
    }
    window.addEventListener('scroll', function () {
      if (bekleyen) return;
      bekleyen = true;
      requestAnimationFrame(bak);
    }, { passive: true });
    bak();
      /* ⚠️ Maketteki `?kaydir=<px>` gelistirme kancasi TASINMADI: olcum
         harness'i icindi. Yayinda adres cubugundan sayfa konumu zorlamak
         istenmeyen bir yuzey; maket dosyasinda duruyor. */
  })();

  /* Basa don dugmesi: `<a href="#">` yerine `<button>` oldugu icin
     davranis burada. Reduce-motion'da aninda gidiyor. */
  (function () {
    var b = document.getElementById('kunye-basa');
    if (!b) return;
    b.addEventListener('click', function () {
      var kisik = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      window.scrollTo({ top: 0, behavior: kisik ? 'auto' : 'smooth' });
    });
  })();

(function () {
  var video = document.getElementById('hero-bulut-video');
  /* ⚠️⚠️ NULL KAPISI (2026-10-05, 404 sayfasinda yakalandi). Bu betik
     layout'tan HER SAYFADA yukleniyor ama `hero-bulut-video` yalniz ana
     sayfada var; ikisi arasinda kapi yoktu ve `observe(null)` her alt
     sayfada "Failed to execute 'observe' on 'IntersectionObserver'" diye
     patliyordu. Hata SESSIZ degildi (konsola dusuyordu) ama kimse bakmiyordu
     ve ayni IIFE'nin geri kalani (`visibilitychange`, `reduce` dinleyicisi)
     hic baglanmiyordu.
     ⚠️ Hemen ustteki IIFE'de ayni kapi ZATEN VAR (`kunye-basa`); bu blokta
        yazilmasi unutulmus. */
  if (!video) return;
  var reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
  var visible = false;
  function update() {
    if (reduce.matches || !visible || document.hidden) { video.pause(); return; }
    if (!video.getAttribute('src')) video.src = 'img/soz-duman.mp4';
    video.playbackRate = .65;
    var playing = video.play();
    if (playing) playing.catch(function () {});
  }
  new IntersectionObserver(function (entries) {
    visible = entries[0].isIntersecting;
    update();
  }).observe(video);
  reduce.addEventListener('change', update);
  document.addEventListener('visibilitychange', update);
})();
