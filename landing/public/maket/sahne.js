/* ——— SINEMATIK KAMERA TURU ———
   landing/src/components/sections/Sonuc.tsx (PanelSonuc) mekanigi,
   Framer Motion yerine duz CSS gecisi.

   Durak degerleri ORADAN birebir: s (olcek), cx/cy (odak, 0-1),
   rx/ry (iki eksende donus, derece), lab + metin. */

(function () {
  'use strict';

  var DURAKLAR = [
    /* ⚠️⚠️ METINLER KULLANICIDAN BIREBIR (2026-09-29). Durak sayisi BESTEN
       DORDE indi; kamera degerleri (s / cx / cy / rx / ry) eski duraklardan
       korundu, yalniz artik dort tane.
       ⚠️ Kaldirilan durak "Tek sayi, uc referans"ti: yeni metinlerde
          karsiligi yok ve anlattigi sey (gecen donem / su an / rakip
          ortalamasi) zaten "Rakiplerinizle karsilastirin" duraginda.
       ⚠️ Ilk durak neredeyse DUZ (kaynakta 13 / -9 idi): hero'nun ilk
          karesinde panel duz durup "yukseliyor" gibi giriyor, egim tur
          ilerledikce geliyor. */
    { s: 1,    cx: 0.5,   cy: 0.5,   rx: 3,  ry: -2,
      lab: 'Markanızı tanımlayın',
      metin: 'Marka, sektör ve hedef sorgularınızı belirleyin.' },
    { s: 1.75, cx: 0.298, cy: 0.293, rx: 6,  ry: -7,
      lab: 'Görünürlüğünüzü ölçün',
      metin: 'ChatGPT, Gemini ve diğer yapay zeka motorlarında markanızın görünürlüğünü takip edin.' },
    { s: 2.2,  cx: 0.761, cy: 0.287, rx: 5,  ry: 8,
      lab: 'Rakiplerinizle karşılaştırın',
      metin: 'Rakiplerinizin hangi sorgularda öne çıktığını ve aradaki görünürlük farkını görün.' },
    { s: 2.05, cx: 0.772, cy: 0.628, rx: -4, ry: 7,
      lab: 'Sonuçları analiz edin',
      metin: 'Verileri inceleyerek görünürlüğünüzü artırmanız gereken alanları ve öncelikli fırsatları keşfedin.' },
  ];

  /* Sure mesafeyle uzuyor ama tavani var: bes durak otesine 2 saniyeden uzun
     ucus tiklamaya cevap vermiyor gibi okunuyor (Sonuc notu). */
  var TABAN = 0.9, ADIM = 0.35, TAVAN = 1.9;
  var SINEMA = 'cubic-bezier(.65,0,.35,1)';

  var kare = document.getElementById('sahne-kare');
  var kamera = document.getElementById('sahne-kamera');
  var panel = document.getElementById('cp');
  if (!kare || !kamera || !panel) return;

  var lab = document.getElementById('sahne-lab');
  var metin = document.getElementById('sahne-p');
  var cizgiKap = document.getElementById('sahne-sekmeler');
  var duyuru = document.getElementById('sahne-duyuru');

  var KISIK = window.matchMedia('(prefers-reduced-motion: reduce)');
  var aktif = 0;

  /* ⚠️ KADRAJIN BOYU PANELDEN OLCULUYOR, elle yazilmiyor. Panel icerigi
     degisince (bir kart eklenince) kadraj kendiliginde uyar; sabit bir
     yukseklik yazsaydik panel buyudugunde alttan kirpilirdi. */
  function kadrajiOlc() {
    kare.style.height = '';
    /* ⚠️⚠️ `offsetHeight`, `getBoundingClientRect().height` DEGIL.
       Ustte `.hero-panel { zoom: .78 }` var. getBoundingClientRect GORSEL
       piksel dondurur (zaten 0.78 ile carpilmis); onu geri CSS yuksekligi
       olarak yazinca zoom IKINCI kez uygulaniyor ve kadraj panelin altini
       kesiyor. offsetHeight ogenin KENDI koordinat uzayinda, ata zoom'undan
       etkilenmiyor. Olculdu: rect 437px, offsetHeight 560px. */
    kare.style.height = panel.offsetHeight + 'px';
  }

  /* kelepce: panelin disi kadraja girmesin.
     Kaynaktaki `kelepce(v, s, oran)` ile ayni; burada oran = 1, cunku
     kadraj panelle AYNI kutuda (masaustu davranisi). */
  function kelepce(v, s) { return Math.min(0, Math.max(1 - s, v)); }

  function uygula(i, sure) {
    var d = DURAKLAR[i];
    var kisik = KISIK.matches;
    var gecis = kisik ? '0s' : sure + 's ' + SINEMA;

    /* Donus KADRAJDA, yakinlasma KAMERADA. Ayni ogede birlesirse
       panel egilirken kayiyor. */
    kare.style.transition = 'transform ' + gecis;
    kare.style.transform = kisik ? 'none'
      : 'rotateX(' + d.rx + 'deg) rotateY(' + d.ry + 'deg)';

    var x = kelepce(0.5 - d.cx * d.s, d.s) * 100;
    var y = kelepce(0.5 - d.cy * d.s, d.s) * 100;
    kamera.style.transition = 'transform ' + gecis;
    kamera.style.transform = 'translate(' + x + '%, ' + y + '%) scale(' + d.s + ')';

    /* ⚠️ "· Örnek görünüm" eki KALDIRILDI (kullanici karari). Ekrandaki
       veriler yine de gercek musteri verisi DEGIL; panelin kendi demo
       degerleri. Yayina alinirken ya bu ek geri gelmeli ya da bolumun
       bir yerinde ayni uyari durmali. */
    lab.textContent = d.lab;
    metin.textContent = d.metin;
    duyuru.textContent = 'Durak ' + (i + 1) + ' / ' + DURAKLAR.length + ': ' + d.lab + '. ' + d.metin;

    [].forEach.call(cizgiKap.children, function (b, j) {
      b.setAttribute('aria-selected', j === i ? 'true' : 'false');
      b.tabIndex = j === i ? 0 : -1;   /* roving tabindex */
    });
  }

  function git(i, odakla) {
    i = Math.max(0, Math.min(DURAKLAR.length - 1, i));
    var mesafe = Math.abs(i - aktif);
    var sure = Math.min(TAVAN, TABAN + ADIM * Math.max(0, mesafe - 1));
    aktif = i;
    uygula(i, sure);
    if (odakla) cizgiKap.children[i].focus();
  }

  /* Panelin ustundeki bes beyaz durak dugmesi. */
  DURAKLAR.forEach(function (d, i) {
    var b = document.createElement('button');
    b.type = 'button';
    b.textContent = d.lab;
    b.setAttribute('aria-controls', 'sahne-kare');
    b.setAttribute('role', 'tab');
    b.setAttribute('aria-label', (i + 1) + '. durak: ' + d.lab);
    b.addEventListener('click', function () { git(i, false); });
    b.addEventListener('keydown', function (e) {
      var y = null;
      if (e.key === 'ArrowRight' || e.key === 'ArrowDown') y = i + 1;
      else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') y = i - 1;
      else if (e.key === 'Home') y = 0;
      else if (e.key === 'End') y = DURAKLAR.length - 1;
      if (y === null) return;
      e.preventDefault();   /* yoksa ok tusu sayfayi da kaydirir */
      git(y, true);
    });
    cizgiKap.appendChild(b);
  });


  /* Sahne uzerinde sol/sag ok: kontrollere gitmeden gezinmek icin. */
  kare.tabIndex = 0;
  kare.setAttribute('aria-label', 'Panel turu, sol ve sağ ok tuşlarıyla gezinin');
  kare.addEventListener('keydown', function (e) {
    if (e.key === 'ArrowRight') { e.preventDefault(); git(aktif + 1, false); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); git(aktif - 1, false); }
  });

  /* Dokunmatik yatay kaydirma. Dikey kaydirmayi CALMAZ: yatay hareket
     dikeyden belirgin olarak buyuk degilse olayi bos geciyoruz. */
  var bx = 0, by = 0;
  kare.addEventListener('touchstart', function (e) {
    bx = e.touches[0].clientX; by = e.touches[0].clientY;
  }, { passive: true });
  kare.addEventListener('touchend', function (e) {
    var dx = e.changedTouches[0].clientX - bx;
    var dy = e.changedTouches[0].clientY - by;
    if (Math.abs(dx) < 40 || Math.abs(dx) < Math.abs(dy) * 1.5) return;
    git(aktif + (dx < 0 ? 1 : -1), false);
  }, { passive: true });

  KISIK.addEventListener('change', function () { uygula(aktif, 0); });

  /* Panel JS'i kartlari kendisi kuruyor; kadraji ONDAN SONRA olc. */
  function baslat() {
    kadrajiOlc();
    /* Adresteki #durak-3 gibi bir cengel varsa o duraktan basla.
       Belirli bir duragi paylasmaya ve denetlemeye yariyor. */
    var m = /^#durak-(\d+)$/.exec(location.hash);
    aktif = m ? Math.max(0, Math.min(DURAKLAR.length - 1, Number(m[1]) - 1)) : 0;
    uygula(aktif, 0);
  }
  if (document.readyState === 'complete') baslat();
  else window.addEventListener('load', baslat);
  window.addEventListener('resize', function () { kadrajiOlc(); uygula(aktif, 0); });
})();
