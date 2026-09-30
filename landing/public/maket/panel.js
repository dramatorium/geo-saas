/* ——— CANLI PANEL ———
   landing/src/components/sections/LivePanel.tsx'in acik temali, React'siz hali.
   Sayilar ORADAN birebir; turetilenler burada da turetiliyor, elle yazilmiyor. */

(function () {
  'use strict';

  /* ⚠️ Sayilar LivePanel.tsx'in sabitleri. Degistirirsen ORAYI da degistir,
     yoksa maket ile urun ayrisir. */
  var KPI = [
    { etiket: 'Sorulan soru', deger: 24, delta: '6', artis: true,
      nokta: '0,22 14,20 28,18 42,15 56,13 70,10 82,9 96,6' },
    { etiket: 'Aylık anılma', deger: 7, delta: '2', artis: true,
      nokta: '0,24 14,22 28,21 42,17 56,15 70,12 82,11 96,8' },
    { etiket: 'Rakip farkı', deger: -12, delta: '3', artis: false,
      nokta: '0,8 14,11 28,10 42,14 56,16 70,19 82,18 96,22' },
  ];

  var SKOR = 38;
  var GECEN_DONEM = 28;
  /* ⚠️ TURETILIYOR: ortalama = skor - rakip farki = 38 - (-12) = 50.
     "Rakip farki" karti degisirse bu satir kendiliginden uyar. */
  var RAKIP_ORTALAMASI = SKOR - KPI[2].deger;
  /* ⚠️ TURETILIYOR: delta = bu donem - gecen donem = 38 - 28 = 10. */
  var DELTA = SKOR - GECEN_DONEM;

  var ISLER = [
    { t: 'Sık sorulan sorular bölümü ekle', kazanc: 'yüksek', zahmet: 'düşük' },
    { t: '"laminat parke" sorusu için içerik yaz', kazanc: 'yüksek', zahmet: 'orta' },
    { t: 'Hizmet kapsamını sitene tanıt', kazanc: 'orta', zahmet: 'düşük' },
  ];

  var SERILER = [
    { id: 'gunluk', ad: 'Günlük', veri: [
      ['31 Ağu',34],['1 Eyl',36],['2 Eyl',33],['3 Eyl',37],['4 Eyl',39],
      ['5 Eyl',36],['6 Eyl',34],['7 Eyl',37],['8 Eyl',40],['9 Eyl',38],
      ['10 Eyl',35],['11 Eyl',37],['12 Eyl',36],['13 Eyl',39],['14 Eyl',38]] },
    { id: 'haftalik', ad: 'Haftalık', veri: [
      ['16 Haz',29],['23 Haz',31],['30 Haz',33],['7 Tem',36],['14 Tem',34],
      ['21 Tem',35],['28 Tem',33],['4 Ağu',31],['11 Ağu',30],['18 Ağu',32],
      ['25 Ağu',35],['1 Eyl',36],['8 Eyl',38]] },
    { id: 'aylik', ad: 'Aylık', veri: [
      ['Oca',18],['Şub',22],['Mar',26],['Nis',45],['May',30],
      ['Haz',27],['Tem',35],['Ağu',32],['Eyl',38]] },
  ];
  /* ⚠️ VARSAYILAN AYLIK, ilk sekme DEGIL. Gunluk 15 gunluk bir pencere;
     onu varsayilan yapmak o pencereyi "urunun hikayesi" diye gostermek olurdu. */
  var VARSAYILAN = 2;

  var KISIK = window.matchMedia('(prefers-reduced-motion: reduce)');

  /* Catmull-Rom -> kubik bezier. Koseli polyline "grafik" degil "tablo"
     gibi okunuyordu (LivePanel notu). */
  function egri(p) {
    var d = 'M' + p[0].x + ',' + p[0].y;
    for (var i = 0; i < p.length - 1; i++) {
      var p0 = p[i - 1] || p[i], p1 = p[i], p2 = p[i + 1], p3 = p[i + 2] || p2;
      d += ' C' + (p1.x + (p2.x - p0.x) / 6) + ',' + (p1.y + (p2.y - p0.y) / 6)
         + ' ' + (p2.x - (p3.x - p1.x) / 6) + ',' + (p2.y - (p3.y - p1.y) / 6)
         + ' ' + p2.x + ',' + p2.y;
    }
    return d;
  }

  function el(etiket, sinif, metin) {
    var n = document.createElement(etiket);
    if (sinif) n.className = sinif;
    if (metin != null) n.textContent = metin;
    return n;
  }

  /* ⚠️ Sayi yazimi TURKCE: yuzde sayidan ONCE, ondalik VIRGUL. */
  function yuzde(n) { return '%' + sayi(n); }

  /* ⚠️ EKSI ISARETI U+2212, duz tire DEGIL. Tire bazi ekran okuyucularda
     atlaniyor ve "-12" on iki diye duyuluyor; ayrica tipografik olarak
     rakam yuksekliginde degil. Panel ve maket ikisi de "−12" yaziyor. */
  function sayi(n) { return n < 0 ? '\u2212' + Math.abs(n) : String(n); }

  var kok = document.getElementById('cp');
  if (!kok) return;

  /* ——— KPI kartlari ——— */
  var kpiKap = kok.querySelector('.cp-kpiler');
  KPI.forEach(function (k) {
    var kart = el('div', 'cp-kart');
    kart.appendChild(el('div', 'cp-kpi-etiket', k.etiket.toUpperCase()));
    var deger = el('div', 'cp-kpi-deger', '0');
    deger.dataset.hedef = String(k.deger);
    kart.appendChild(deger);

    var alt = el('div', 'cp-kpi-alt');
    alt.innerHTML = '<svg viewBox="0 0 96 30" width="96" height="30" aria-hidden="true">'
      + '<polyline fill="none" stroke="' + (k.artis ? '#2ea86a' : '#d9534f')
      + '" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" points="' + k.nokta + '"/></svg>';
    var rozet = el('span', 'cp-rozet ' + (k.artis ? 'art' : 'eks'),
      (k.artis ? '▲ ' : '▼ ') + k.delta);
    alt.appendChild(rozet);
    kart.appendChild(alt);
    kpiKap.appendChild(kart);
  });

  /* ——— skor halkasi ——— */
  var R = 40, CEVRE = 2 * Math.PI * R;
  kok.querySelector('.cp-halka').innerHTML =
    '<svg viewBox="0 0 96 96" width="96" height="96" aria-hidden="true">'
    + '<circle cx="48" cy="48" r="' + R + '" fill="none" stroke="#eceff4" stroke-width="9"/>'
    + '<circle id="cp-yay" cx="48" cy="48" r="' + R + '" fill="none" stroke="#2ea86a" stroke-width="9"'
    + ' stroke-linecap="round" stroke-dasharray="' + CEVRE + '" stroke-dashoffset="' + CEVRE + '"/></svg>'
    + '<div class="cp-halka-ic"><div class="buyuk" id="cp-skor-sayi">%0</div>'
    + '<div class="kucuk">görünürlük</div></div>';

  var skorListe = kok.querySelector('.cp-skor-liste');
  [['#2ea86a', 'Bu dönem', SKOR], ['#9aa3b5', 'Rakip ortalaması', RAKIP_ORTALAMASI],
   ['#d5d9e2', 'Geçen dönem', GECEN_DONEM]].forEach(function (s) {
    var satir = el('div', 'cp-skor-satir');
    var nokta = el('span', 'cp-nokta'); nokta.style.background = s[0];
    satir.appendChild(nokta);
    satir.appendChild(el('span', null, s[1]));
    satir.appendChild(el('span', 'deger', yuzde(s[2])));
    skorListe.appendChild(satir);
  });
  kok.querySelector('.cp-skor-rozet').textContent = '▲ ' + DELTA;

  /* ——— sirada ne var ——— */
  var isKap = kok.querySelector('.cp-isler');
  ISLER.forEach(function (i) {
    var satir = el('div', 'cp-is');
    satir.appendChild(el('span', 'cp-kutu'));
    var sag = el('div');
    sag.appendChild(el('div', 'cp-is-metin', i.t));
    var cipler = el('div', 'cp-cipler');
    cipler.appendChild(el('span', 'cp-cip ' + (i.kazanc === 'yüksek' ? 'kazanc-yuksek' : 'kazanc-orta'),
      'Kazanç: ' + i.kazanc));
    cipler.appendChild(el('span', 'cp-cip zahmet', 'Zahmet: ' + i.zahmet));
    sag.appendChild(cipler);
    satir.appendChild(sag);
    isKap.appendChild(satir);
  });

  /* ——— aktivite grafigi ——— */
  var G = { w: 640, h: 190, ust: 14, alt: 18, sol: 6, sag: 6 };
  var svg = kok.querySelector('.cp-grafik svg');
  var balon = kok.querySelector('.cp-balon');
  var eksen = kok.querySelector('.cp-eksen');
  var yuzdeYazi = kok.querySelector('.cp-akt-yuzde');
  var puanRozet = kok.querySelector('.cp-akt-rozet');
  var aktif = VARSAYILAN;

  function noktalar(veri) {
    var vs = veri.map(function (d) { return d[1]; });
    var enAz = Math.min.apply(null, vs), enCok = Math.max.apply(null, vs);
    var aralik = Math.max(1, enCok - enAz);
    var ic = G.w - G.sol - G.sag;
    return veri.map(function (d, i) {
      return {
        x: G.sol + (veri.length === 1 ? ic / 2 : (i / (veri.length - 1)) * ic),
        y: G.ust + (1 - (d[1] - enAz) / aralik) * (G.h - G.ust - G.alt),
        et: d[0], v: d[1],
      };
    });
  }

  function ciz(indeks) {
    var seri = SERILER[indeks];
    var p = noktalar(seri.veri);
    var d = egri(p);
    var alan = d + ' L' + p[p.length - 1].x + ',' + G.h + ' L' + p[0].x + ',' + G.h + ' Z';

    svg.setAttribute('viewBox', '0 0 ' + G.w + ' ' + G.h);
    svg.innerHTML =
      '<defs><linearGradient id="cp-dolgu" x1="0" y1="0" x2="0" y2="1">'
      + '<stop offset="0%" stop-color="#2ea86a" stop-opacity=".26"/>'
      + '<stop offset="100%" stop-color="#2ea86a" stop-opacity="0"/></linearGradient></defs>'
      + '<path d="' + alan + '" fill="url(#cp-dolgu)"/>'
      + '<path id="cp-cizgi" d="' + d + '" fill="none" stroke="#2ea86a" stroke-width="2.5"'
      + ' stroke-linecap="round" stroke-linejoin="round"/>'
      + '<circle id="cp-imlec" r="4.5" fill="#2ea86a" stroke="#fff" stroke-width="2" opacity="0"/>';

    /* Cizgi cizimi OTONOM: reduce'ta calismaz, dogrudan son halinde durur. */
    var cizgi = svg.querySelector('#cp-cizgi');
    if (!KISIK.matches) {
      var boy = cizgi.getTotalLength();
      cizgi.style.strokeDasharray = boy;
      cizgi.style.strokeDashoffset = boy;
      cizgi.getBoundingClientRect();
      cizgi.style.transition = 'stroke-dashoffset 1.1s cubic-bezier(.19,1,.22,1)';
      cizgi.style.strokeDashoffset = '0';
    }

    eksen.innerHTML = '';
    var adim = Math.max(1, Math.floor(seri.veri.length / 5));
    seri.veri.forEach(function (d, i) {
      if (i % adim === 0 || i === seri.veri.length - 1) eksen.appendChild(el('span', null, d[0]));
    });

    var ilk = seri.veri[0][1], son = seri.veri[seri.veri.length - 1][1];
    yuzdeYazi.textContent = yuzde(son);
    /* ⚠️ Puan farki TURETILIYOR (son - ilk), elle yazilmiyor. */
    var fark = son - ilk;
    puanRozet.textContent = (fark >= 0 ? '▲ ' : '▼ ') + Math.abs(fark) + ' puan';
    puanRozet.className = 'cp-rozet cp-akt-rozet ' + (fark >= 0 ? 'art' : 'eks');

    kok.querySelector('.cp-sr').textContent =
      'Okami paneli, örnek görünüm. ' + seri.ad + ' seri: '
      + seri.veri.map(function (d) { return d[0] + ' yüzde ' + d[1]; }).join(', ') + '.';

    return p;
  }

  var pNoktalar = ciz(aktif);

  /* Gezinme KULLANICININ EYLEMI: reduce'ta da calisir, yalniz gecis 0. */
  var sarmal = kok.querySelector('.cp-grafik');
  sarmal.addEventListener('mousemove', function (e) {
    var kutu = svg.getBoundingClientRect();
    var oran = (e.clientX - kutu.left) / kutu.width;
    var x = oran * G.w;
    var en = pNoktalar[0], enUzak = Infinity;
    pNoktalar.forEach(function (p) {
      var f = Math.abs(p.x - x);
      if (f < enUzak) { enUzak = f; en = p; }
    });
    var imlec = svg.querySelector('#cp-imlec');
    imlec.setAttribute('cx', en.x); imlec.setAttribute('cy', en.y);
    imlec.setAttribute('opacity', '1');
    balon.innerHTML = en.et + ' &nbsp;<b>' + yuzde(en.v) + '</b>';
    balon.style.left = (en.x / G.w * 100) + '%';
    balon.style.top = (en.y / G.h * 100) + '%';
    balon.classList.add('acik');
  });
  sarmal.addEventListener('mouseleave', function () {
    balon.classList.remove('acik');
    var imlec = svg.querySelector('#cp-imlec');
    if (imlec) imlec.setAttribute('opacity', '0');
  });

  /* ——— donem sekmeleri: gercek sekme kalibi ——— */
  var dugmeler = [].slice.call(kok.querySelectorAll('.cp-donemler button'));
  function sec(i, odakla) {
    aktif = i;
    dugmeler.forEach(function (b, j) {
      b.setAttribute('aria-selected', j === i ? 'true' : 'false');
      b.tabIndex = j === i ? 0 : -1;   /* roving tabindex */
    });
    pNoktalar = ciz(i);
    if (odakla) dugmeler[i].focus();
  }
  dugmeler.forEach(function (b, i) {
    b.addEventListener('click', function () { sec(i, false); });
    b.addEventListener('keydown', function (e) {
      var y = null;
      if (e.key === 'ArrowRight' || e.key === 'ArrowDown') y = (i + 1) % dugmeler.length;
      else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') y = (i - 1 + dugmeler.length) % dugmeler.length;
      else if (e.key === 'Home') y = 0;
      else if (e.key === 'End') y = dugmeler.length - 1;
      if (y === null) return;
      /* ⚠️ preventDefault sart: yoksa yukari/asagi ok sayfayi da kaydirir
         ve sekme degisirken ekran ziplar. */
      e.preventDefault();
      sec(y, true);
    });
  });
  sec(VARSAYILAN, false);

  /* ——— acilis: sayaclar ve halka ———
     OTONOM (zamana bagli), yani reduce'ta calismaz: her sey dogrudan
     son degerinde render edilir. */
  function bitir() {
    kok.querySelectorAll('.cp-kpi-deger').forEach(function (n) {
      n.textContent = sayi(Number(n.dataset.hedef));
    });
    kok.querySelector('#cp-skor-sayi').textContent = yuzde(SKOR);
    var yay = kok.querySelector('#cp-yay');
    yay.style.strokeDashoffset = String(CEVRE * (1 - SKOR / 100));
  }

  function oynat() {
    if (KISIK.matches) { bitir(); return; }
    var sure = 1100, bas = null;
    function kare(t) {
      if (bas === null) bas = t;
      var o = Math.min(1, (t - bas) / sure);
      var e = 1 - Math.pow(1 - o, 3);
      kok.querySelectorAll('.cp-kpi-deger').forEach(function (n) {
        n.textContent = sayi(Math.round(Number(n.dataset.hedef) * e));
      });
      kok.querySelector('#cp-skor-sayi').textContent = yuzde(Math.round(SKOR * e));
      kok.querySelector('#cp-yay').style.strokeDashoffset = String(CEVRE * (1 - (SKOR / 100) * e));
      if (o < 1) requestAnimationFrame(kare); else bitir();
    }
    requestAnimationFrame(kare);
  }

  if ('IntersectionObserver' in window) {
    var izleyici = new IntersectionObserver(function (girdiler) {
      girdiler.forEach(function (g) {
        if (g.isIntersecting) { oynat(); izleyici.disconnect(); }
      });
    }, { threshold: 0.25 });
    izleyici.observe(kok);
  } else {
    oynat();
  }
})();

/* ——— DAR EKRANDA PANEL BIR URUN FOTOGRAFI ———
   ⚠️ 900px altinda `.hero-panel` %42 ve altina olcekleniyor; icindeki
      donem dugmeleri 16x7px olculdu, yani WCAG 2.5.8'in 24px tabaninin
      bile altinda ve parmakla dokunulamaz. `inert` hem tiklamayi hem Tab
      sirasini kaldiriyor, `aria-hidden` da ekran okuyucuyu maketin sahte
      rakamlari arasinda dolastirmiyor.
   ⚠️ TUR SEKMELERI (.sahne-sekmeler) BU KAPSAMIN DISINDA (markupta
      `.hero-panel`den once geliyor), yani tur dar ekranda da calisiyor. */
(function () {
  'use strict';
  var panel = document.querySelector('.hero-panel');
  if (!panel) return;
  var dar = window.matchMedia('(max-width: 900px)');

  function uygula(e) {
    if (e.matches) {
      panel.setAttribute('inert', '');
      panel.setAttribute('aria-hidden', 'true');
    } else {
      panel.removeAttribute('inert');
      panel.removeAttribute('aria-hidden');
    }
  }
  uygula(dar);
  (dar.addEventListener ? dar.addEventListener.bind(dar, 'change')
                        : dar.addListener.bind(dar))(uygula);
})();

