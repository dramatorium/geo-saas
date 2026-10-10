/* ——— TAM EKRAN SOZ ———
   landing/src/components/sections/Statement.tsx mekanigi, Framer Motion
   yerine tek bir scroll dinleyicisi.

   Vurus tablosu KAYNAKTAN birebir (0-1 araligi):
     girisYikama [0, 0.24]   zemin karanliktan terrakotaya yikanir
     ustEtiket   [0.10, 0.20]  ⚠️ KAYNAKTA YOK, 10-01'de eklendi
     satir i     [0.1 + i*0.14, 0.26 + i*0.14]
     ayrac       [0.44, 0.54]
     paragraf    [0.52, 0.68]
     cikis       0.85'ten sonra terrakota yeniden karanliga doner */

(function () {
  'use strict';

  var kok = document.getElementById('soz');
  if (!kok) return;

  var sahne = kok.querySelector('.soz-sahne');
  var doku = kok.querySelector('.soz-doku');
  var video = kok.querySelector('.soz-duman-video');
  var ic = kok.querySelector('.soz-ic');
  var goz = kok.querySelector('.soz-goz');
  var satirlar = [].slice.call(kok.querySelectorAll('.soz-satir span'));
  var ayrac = kok.querySelector('.soz-ayrac');
  var para = kok.querySelector('.soz-p');
  var sayac = kok.querySelector('.soz-sayac');

  var KISIK = window.matchMedia('(prefers-reduced-motion: reduce)');

  var GIRIS = [0, 0.24];
  /* ⚠️⚠️ UST ETIKETIN VURUSU YOKTU ve p=0'da opaklik 1 ile duruyordu
     (olculdu 10-01: zemin hala rgb(27,27,30), yani SAYFA KOYUSU, etiket
     tam gorunur). Bolumun her ogesi kaydirmaya bagli sahnelenirken tek
     bu satir bastan aciktı; kullanici "bu turuncuda cikmasi lazimdi ama
     erken cikiyor" dedi.
     ⚠️ Aralik ZEMIN YIKAMASININ ICINDE: 0,10'da yikama %42, 0,20'de %83
        (rgb(164,70,35)), yani etiket ancak alan terrakota okunurken
        beliriyor ve yikama biterken tam aciliyor.
     ⚠️⚠️ ILK BASLIK SATIRIYLA AYNI YERDE BASLIYOR (0,10) ama DAHA HIZLI
        kapaniyor (0,20'ye karsi 0,26): etiket bir KICKER, basligin
        ardindan belirmemeli. Bir tur [0,12 - 0,22] denendi ve OLCULDU:
        p=0,12'de etiket 0 iken ilk satir 0,33 opaklikta cizilliyordu,
        yani baslik once geliyordu. Baslamayi geciktirme, biteni oynat.
     ⚠️ Satir vuruslarini oynatirsan bu araligi da oynat. */
  var GOZ = [0.10, 0.20];
  var AYRAC = [0.44, 0.54];
  var PARA = [0.52, 0.68];
  /* ⚠️⚠️ CIKIS SABIT DEGIL, ORTUYE BAGLI (2026-10-05 duzeltmesi).
     0,72 degeri pistin son ~%24'u bir sonraki bolum tarafindan ORTULDUGU icin
     secilmisti: icerik ortulmeden once sonmus olmali. 10-05'te TELEFONDA O
     ORTU KALDIRILDI (`taban.css` -> `.ustkat` dar ekran blogu) ama buradaki
     sayi sabit kaldi, yani metin artik hicbir seyin altina girmeden, acikta
     soniyordu.
     ⚠️⚠️ OLCULDU (390x844, canli sayfa): paragraf TAM okunur halde yalnizca
        12 PIKSEL kaliyordu (pist 506px). Bir basparmak hareketi o araligi
        tamamen atliyor. Kullanici bildirimi: "yazilar hizlica kaybolmasin".
     ⚠️ ESIK CSS'TEN OKUNUYOR, BURAYA IKINCI BIR KIRILIM YAZILMIYOR. Ayni
        900px'i iki dosyaya yazmak, birini degistirip otekini unutmanin yolu;
        bu depoda ayni sinif hata daha once cikti. Olcut ORTUNUN KENDISI:
        negatif ust pay varsa ortu var. */
  var ORTULU_CIKIS = 0.72;
  var ACIK_CIKIS = 0.90;
  var ustkat = document.querySelector('.ustkat');
  var CIKIS = ORTULU_CIKIS;
  function cikisiOlc() {
    var ortuVar = false;
    if (ustkat) {
      var mt = parseFloat(window.getComputedStyle(ustkat).marginTop);
      ortuVar = !isNaN(mt) && mt < -1;
    }
    CIKIS = ortuVar ? ORTULU_CIKIS : ACIK_CIKIS;
  }
  cikisiOlc();

  function kelepce(v, a, b) { return Math.min(b, Math.max(a, v)); }
  function oran(v, a, b) { return b === a ? 1 : kelepce((v - a) / (b - a), 0, 1); }
  /* Kaynaktaki `YUMUSAK` egrisinin yaklasigi: hizli cik, yavas otur. */
  function yumusak(t) { return 1 - Math.pow(1 - t, 3); }

  function hex(c) {
    return [parseInt(c.slice(1, 3), 16), parseInt(c.slice(3, 5), 16), parseInt(c.slice(5, 7), 16)];
  }
  /* ⚠️ Karisim SRGB'de dogrusal: kaynak da oyle yapiyor. Renk uzayi
     degistirirsen terrakotanin ortasi koyulasip kontrast olcumu bozulur. */
  function karistir(a, b, t) {
    var x = hex(a), y = hex(b);
    t = kelepce(t, 0, 1);
    return 'rgb(' + x.map(function (v, i) {
      return Math.round(v + (y[i] - v) * t);
    }).join(',') + ')';
  }

  /* ⚠️ TANIM KULLANIMDAN ONCE: `uygula()` bu degiskeni okuyor ve `var`
     hoisting'i sayesinde asagida tanimlansa da calisirdi, ama o zaman
     `uygula`nin daha erken cagrildigi bir duzenlemede sessizce `undefined`
     (yani "zayif degil") olurdu. Olcut `hero-ascii-kurt.js`teki ile AYNI;
     esikler orada gerekcesiyle yazili. */
  var cekirdek = navigator.hardwareConcurrency;
  var bellek = navigator.deviceMemory;
  var zayifCihaz = (typeof cekirdek === 'number' && cekirdek <= 4)
    || (typeof bellek === 'number' && bellek <= 4);

  /* Gelistirici kancasi: ?soz=0.5 ilerlemeyi ELLE verir. Bassiz tarayici
     bu sayfayi kaydirilmis halde boyamadigi icin vuruslari boyle
     denetliyoruz. Parametre yoksa hicbir sey degismiyor. */
  var ZORLA = null;
  var mm = /[?&]soz=([0-9.]+)/.exec(location.search);
  if (mm) ZORLA = kelepce(parseFloat(mm[1]), 0, 1);

  function ilerleme() {
    if (ZORLA !== null) return ZORLA;
    var kutu = kok.getBoundingClientRect();
    var yol = kok.offsetHeight - window.innerHeight;
    if (yol <= 0) return 0;
    return kelepce(-kutu.top / yol, 0, 1);
  }

  function uygula() {
    var p = ilerleme();
    var kisik = KISIK.matches;

    /* ——— ZEMIN ———
       0 -> 0.24 karanliktan terrakotaya, 0.85 -> 1 terrakotadan karanliga. */
    /* ⚠️ Zemin artik karanliga DONMUYOR: ustune kayan bolum zaten
       kapatiyor, geri donduruldugunde kayma sirasinda turuncu kayboluyor
       ve efekt goruntu kaybediyor. Terrakota sonuna kadar kaliyor. */
    var zemin;
    if (p > CIKIS) zemin = '#bf4d24';
    else if (p < GIRIS[1]) zemin = karistir('#1b1b1e', '#bf4d24', p / GIRIS[1]);
    else zemin = '#bf4d24';
    sahne.style.backgroundColor = zemin;

    /* ——— DOKU ———
       Opaklik girise bagli, hafif buyume ve donus sahneye derinlik veriyor.
       ⚠️ Bu kaydirmaya bagli, yani reduce'ta da YASIYOR; kapanan tek sey
       donus (yon degistiren hareket). */
    /* ⚠️⚠️ DOKU SIFIRDAN BASLAR VE SIFIRA BITER. Once `0.30 + ...` idi,
       yani p=0'da bile gorunuyordu: tur baslamadan sahne ekranda oldugu
       icin sayfanin ustunde dikdortgen bir leke kaliyordu. Iki rampa var,
       biri girerken biri cikarken; ikisi carpiliyor. */
    var giris = yumusak(oran(p, 0, 0.16));
    var cikis = 1 - oran(p, 0.86, 1);
    var d = yumusak(oran(p, 0, 0.35));
    doku.style.opacity = String(giris * cikis * 0.78);
    doku.style.transform = kisik ? 'none'
      : 'scale(' + (1.10 - d * 0.08) + ') rotate(' + (-2 + d * 2) + 'deg)';

    /* ——— UST ETIKET ———
       ⚠️ Opaklik kaydirmaya bagli, yani reduce'ta da YASIYOR (deponun
       07-12 kurali); kapanan tek sey y kaymasi. */
    if (goz) {
      var gt = yumusak(oran(p, GOZ[0], GOZ[1]));
      goz.style.opacity = String(gt);
      goz.style.transform = kisik ? 'none' : 'translateY(' + ((1 - gt) * 12) + 'px)';
    }

    /* ——— BASLIK SATIRLARI ——— */
    satirlar.forEach(function (sp, i) {
      var a = 0.1 + i * 0.14, b = 0.26 + i * 0.14;
      var t = yumusak(oran(p, a, b));
      sp.style.opacity = String(t);
      sp.style.transform = kisik ? 'none' : 'translateY(' + ((1 - t) * 100) + '%)';
    });

    /* ——— AYRAC ——— */
    var ay = yumusak(oran(p, AYRAC[0], AYRAC[1]));
    ayrac.style.opacity = String(ay);
    ayrac.style.transform = 'scaleX(' + ay + ')';

    /* ——— PARAGRAF + SAYAC ——— */
    var pt = yumusak(oran(p, PARA[0], PARA[1]));
    para.style.opacity = String(pt);
    para.style.transform = kisik ? 'none' : 'translateY(' + ((1 - pt) * 14) + 'px)';
    if (sayac) sayac.textContent = String(Math.round(pt * 100));

    /* ——— CIKIS ———
       ⚠️ Bulaniklik reduce'ta KAPALI, opaklik ACIK: sahne cikarken
       kaybolmazsa bir sonraki bolumun ustune biniyor. */
    var c = oran(p, CIKIS, 1);
    ic.style.opacity = String(1 - c);
    /* ⚠️⚠️ BULANIKLIK ZAYIF CIHAZDA KAPALI (2026-10-03, kullanici bildirimi:
       "bazi cihazlarda donmalara sebep oluyormus"). `filter: blur()` her
       kaydirma karesinde DEGISIYOR ve blur yariçapi degisince tarayici o
       katmani bastan rasterlestirmek zorunda: bolum tam ekran oldugu icin
       alan buyuk ve islem GPU'da degil cogu zaman CPU'da bitiyor.
       ⚠️ CIKIS KAYBOLMUYOR: opaklik HER CIHAZDA aciik ve asil isi o yapiyor
          (sahne cikarken kaybolmazsa bir sonraki bolumun ustune biniyor).
          Kapanan sey yalniz suslemesi.
       ⚠️ Olcut `prefers-reduced-motion` DEGIL: bu bir erisilebilirlik tercihi
          degil guc sorunu. Iki kapi ayri ayri duruyor. */
    ic.style.filter = (kisik || zayifCihaz) ? 'none' : 'blur(' + (c * 8) + 'px)';
    ic.style.transform = kisik ? 'none' : 'scale(' + (1 - c * 0.04) + ')';
  }

  var bekleyen = false;
  function tetikle() {
    if (bekleyen) return;
    bekleyen = true;
    requestAnimationFrame(function () { bekleyen = false; uygula(); });
  }

  /* ⚠️ VIDEO OTONOM: reduce'ta duraklatiliyor ve poster karesi kaliyor.
     CSS bir videoyu duraklatamaz, bunu JS yapmak zorunda.

     ⚠️⚠️ GORUNURLUK KAPISI EKLENDI (2026-10-03, donma arastirmasi). Video
        `autoPlay` ile sayfa acilir acilmaz basliyordu ve EKRANDAN CIKINCA DA
        OYNAMAYA DEVAM EDIYORDU: kullanici fiyatlara ya da SSS'e indiginde bile
        kod cozme suruyor, yani surekli CPU/GPU yuku ve pil tuketimi. Kardes
        video (`hero-bulut-video`, `sayfa.js`) bu kapiyi en bastan tasiyordu;
        bu dosyada eksikti.
     ⚠️ SEKME GIZLENINCE DE DURUYOR: arka plan sekmesinde kod cozmeye devam
        etmek icin bir sebep yok. */
  var gorunur = true;
  function videoyuAyarla() {
    if (!video) return;
    if (KISIK.matches) { video.pause(); video.currentTime = 0; return; }
    if (!gorunur || document.hidden) { video.pause(); return; }
    video.play().catch(function () {});
  }
  if (video && 'IntersectionObserver' in window) {
    new IntersectionObserver(function (girdiler) {
      gorunur = girdiler[0].isIntersecting;
      videoyuAyarla();
    }).observe(video);
  }
  document.addEventListener('visibilitychange', videoyuAyarla);
  videoyuAyarla();
  KISIK.addEventListener('change', videoyuAyarla);

  window.addEventListener('scroll', tetikle, { passive: true });
  /* ⚠️ Olcum once, cizim sonra: ekran dondugunde ortu gelip gidebiliyor
     (telefon yatayda 874px, yani 900px kapisinin ALTINDA kaliyor). */
  window.addEventListener('resize', function () { cikisiOlc(); tetikle(); });
  KISIK.addEventListener('change', uygula);
  uygula();
})();
