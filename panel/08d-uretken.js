/* ═══════════ PANEL KAYNAGI · URETKEN GORUNUM CIZICI ═══════════
   Sunucudan gelen DUZEN TARIFINI ekrana cizer. Tarif, sabit bir bilesen
   sozlugunden secilmis dugumlerden olusuyor (services/ui/gorunumSemasi.js).

   UYARI 1 (ASIL OLAN): BU DOSYADA `innerHTML` YOK ve OLMAYACAK.
     Cizim `document.createElement` + `textContent` ile yapiliyor. Sebebi
     mimari: tarifi ureten taraf bir gun model ciktisi tasirsa, `innerHTML`
     onu dogrudan calisan HTML'e cevirirdi. `textContent` ile bir metin ne
     kadar kotu niyetli olursa olsun METIN kalir. Nobetci bunu kilitliyor
     (test/uretken-gorunum.test.js).

   UYARI 2: DUGME EYLEMLERI AD, ADRES DEGIL. Tarif `{ eylem: 'onaylariAc' }`
     diyebilir; adres ya da kod veremez. Adin ne yaptigini BU DOSYA biliyor,
     yani ureten taraf keyfi bir hedefe yonlendiremez (acik yonlendirme yok,
     `javascript:` yok).

   UYARI 3: BILINMEYEN BILESEN CIZILMIYOR ama SESSIZ DE GECMIYOR. Sunucu kac
     dugumun atildigini soyluyor ve ekranda bu yaziliyor; yoksa eksik bir kart
     "veri yok" diye okunur.

   UYARI 4: GORUNUR METINDE JARGON YOK (test/gorunen-dil-sade.test.js).

   UYARI 5 (SAYI TASIYAN BILESENLER): SAYI UYDURULMUYOR. Olculemeyen nokta
     CIZILMIYOR; sifir genislikte bir cubuk ya da sifira inen bir cizgi,
     "olculmedi"yi "dibe vurdu" diye okutur. Eksik nokta sayisi ekranda ayrica
     yaziliyor. Butun oranlar SUNUCUDA hesaplaniyor (services/ui/gorunumSemasi.js),
     bu dosya yalniz cizim yapiyor: hesabi istemciye tasimak, olcegi en kolay
     bozulacak yere koymak olurdu.

   UYARI 6: SUTUN GRAFIGINDE SVG/CANVAS YOK, `<div>` genisligi var. Genislik
     yuzde bir sayi; kacis gerektiren bir metin yolu hic acilmiyor. Zaman
     serisi SVG kullaniyor ama `viewBox` SABIT ve tum degerler sayiya
     zorlaniyor; SVG oznitelik ADLARI sabit bir beyaz listeden geliyor.

   DOSYA ADI NEDEN "08d": parcalar tek kuresel kapsami paylasiyor ve
     `09-yonlendirme.js` EN SONDA kalmak zorunda; klasor sirasi ile
     server.js -> PANEL_PARCALARI ve scripts/build-js.mjs -> HEDEFLER birebir
     ayni olmali (nobetci: test/panel-parca-butunlugu.test.js). */

/* Tarifteki eylem adlarinin karsiligi. Sunucudaki EYLEMLER listesiyle BIREBIR
   ayni olmali; nobetci ikisini karsilastiriyor. Listede olup burada olmayan bir
   ad, tiklaninca hicbir sey yapmayan bir dugme demek. */
var UGEylemler = {
  onaylariAc: function () { uretkenKarteGit('komutaOnaylar'); },
  ozOnarimTara: function () { ozOnarimTara(); },
};

/* Ayni ekrandaki bir karta goturur.
   UYARI: EKRAN DEGISTIRMIYOR. Panelin yonlendirmesi (`ovSwitch`) ic ice
     tanimli, yani bu dosyadan cagrilamiyor. Uretken gorunum zaten komuta
     ekraninda ciziliyor, dolayisiyla dogru davranis ayni ekranda ilgili karta
     goturmek. Kart yoksa hicbir sey yapilmiyor; sahte bir hareket uretmek,
     kullaniciya olmayan bir yer varmis gibi gosterirdi. */
function uretkenKarteGit(kartId) {
  var kart = document.getElementById(kartId);
  if (!kart) return;
  kart.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function ugMetin(etiket, sinif, deger) {
  var el = document.createElement(etiket);
  if (sinif) el.className = sinif;
  /* textContent: bu satir dosyanin varlik sebebi. */
  el.textContent = String(deger == null ? '' : deger);
  return el;
}

function ugTonSinifi(ton) {
  if (ton === 'iyi') return 'ug-ton-iyi';
  if (ton === 'uyari') return 'ug-ton-uyari';
  if (ton === 'kotu') return 'ug-ton-kotu';
  return 'ug-ton-notr';
}

/* ⚠️⚠️ TON RENGI TEMA DEGISKENINDEN, SABIT KODDAN DEGIL. Panelin acik ve koyu
   iki temasi var; `#1f7a37` gibi sabit bir yesil acikta okunur, koyuda zemine
   gomulur. `var(--pos)` her iki temada tanimli ve kontrasti olculmus
   (acik 4,71:1 · koyu 8,68:1; uyari 4,84 / 7,00; kotu 4,75 / 5,86;
   notr 4,65 / 6,00). Hepsi AA esigi 4,5'in ustunde.
   ⚠️ `ug-ton-*` SINIFLARININ CSS KARSILIGI YOK: bu dosya `public/app.html`
      icindeki stil blogunu degistiremiyor, o yuzden renk satir ici veriliyor.
      Sinif adi yine de duruyor, cunku disaridan secici olarak kullaniliyor. */
function ugTonRengi(ton) {
  if (ton === 'iyi') return { yazi: 'var(--pos)', zemin: 'var(--pos-soft)' };
  if (ton === 'uyari') return { yazi: 'var(--warn)', zemin: 'var(--warn-soft)' };
  if (ton === 'kotu') return { yazi: 'var(--neg)', zemin: 'var(--neg-soft)' };
  return { yazi: 'var(--sub)', zemin: 'var(--inset)' };
}

/* Satir ici stil yazar.
   ⚠️ OZELLIK ADLARI HEP BU DOSYADAKI SABITLERDEN geliyor; tariften gelen hicbir
      dize bir CSS ozellik adina ya da secicisine donusmuyor. Degerler ya bizim
      sabitlerimiz ya da dogrulanmis bir orandan hesaplanmis sayilar. */
function ugStil(el, kurallar) {
  for (var ad in kurallar) {
    if (Object.prototype.hasOwnProperty.call(kurallar, ad)) el.style[ad] = kurallar[ad];
  }
  return el;
}

/* Eksik olcum / kirpilma notu. Ayri fonksiyon, cunku uc bilesen de ayni cumle
   bicimini kullaniyor ve ayrisirlarsa biri "0 nokta" yazmaya baslar. */
function ugEksikNotu(cumle) {
  var p = ugMetin('p', 'ug-eksik-notu', cumle);
  ugStil(p, { margin: '6px 0 0', fontSize: '12px', color: 'var(--sub)' });
  return p;
}

/* Birim ekini hazirlar ("12" -> "12 adet"). Birim yoksa bos dize. */
function ugBirimEki(birim) {
  return birim ? ' ' + birim : '';
}

/* ⚠️⚠️ ORAN SAYIYA ZORLANIYOR ve ARALIK DISI DEGER CIZILMIYOR. Dogrulayici
   zaten 0..1 arasi bir sayi veriyor; ama bu fonksiyon olmasa bir gun oraya
   gelen `undefined` genislik hesabinda `NaN%` uretir, tarayici bunu 0 px sayar
   ve okuyucu "olculmedi"yi "sifir" diye okur. Negatif oran da `null` donuyor:
   sifira kirpmak, olculmus bir degeri yok gibi gostermek olurdu. */
function ugOran(v) {
  if (typeof v !== 'number' || !isFinite(v) || v < 0) return null;
  return v > 1 ? 1 : v;
}

/* SVG icin izinli oznitelik adlari.
   ⚠️⚠️ AD BEYAZ LISTEDEN, DEGER SERBEST DEGIL. Ozellik adini disaridan almak,
      `onload` gibi bir olay oznitelini ya da `href` gibi bir adres yolunu
      acardi; bu liste o kapiyi yapisal olarak kapatiyor. Listede hicbir `on*`
      adi, `href`, `xlink:href`, `src` ya da `style` YOK ve nobetci bunu
      kontrol ediyor. */
var UG_SVG_AD_ALANI = 'http://www.w3.org/2000/svg';
var UG_SVG_OZNITELIK = [
  'viewBox', 'preserveAspectRatio', 'role', 'aria-label', 'focusable',
  'points', 'fill', 'stroke', 'stroke-width', 'stroke-linecap', 'stroke-linejoin',
  'vector-effect', 'x1', 'y1', 'x2', 'y2', 'opacity',
];

function ugSvg(etiket, oznitelikler) {
  var el = document.createElementNS(UG_SVG_AD_ALANI, etiket);
  for (var i = 0; i < UG_SVG_OZNITELIK.length; i++) {
    var ad = UG_SVG_OZNITELIK[i];
    if (oznitelikler && oznitelikler[ad] !== undefined && oznitelikler[ad] !== null) {
      el.setAttribute(ad, String(oznitelikler[ad]));
    }
  }
  return el;
}

/* Bir kesintisiz nokta kumesini cizer.
   ⚠️⚠️ BOSLUK BOSLUK OLARAK CIZILIYOR: olculemeyen noktanin iki yanindaki
      olcumler TEK bir cizgiyle birlestirilmiyor. Birlestirmek, aradaki
      degerleri olcmusuz gibi bir egim uydururdu; bu, eksik noktayi sifir
      cizmenin daha sinsi hali.
   ⚠️ TEK BASINA KALAN NOKTA DAIRE DEGIL KISA CIZGI: `preserveAspectRatio`
      "none" oldugu icin daire yatayda ezilip elips oluyor. Yuvarlak uclu kisa
      bir dikey cizgi, olcek ne olursa olsun nokta gibi gorunuyor. */
function ugSeriParcasi(svg, kume) {
  if (!kume.length) return;
  if (kume.length === 1) {
    svg.appendChild(ugSvg('line', {
      x1: kume[0].x.toFixed(2), y1: (kume[0].y - 0.4).toFixed(2),
      x2: kume[0].x.toFixed(2), y2: (kume[0].y + 0.4).toFixed(2),
      stroke: 'currentColor', 'stroke-width': 2.6, 'stroke-linecap': 'round',
      'vector-effect': 'non-scaling-stroke',
    }));
    return;
  }
  var noktalar = [];
  for (var i = 0; i < kume.length; i++) noktalar.push(kume[i].x.toFixed(2) + ',' + kume[i].y.toFixed(2));
  svg.appendChild(ugSvg('polyline', {
    points: noktalar.join(' '), fill: 'none', stroke: 'currentColor',
    'stroke-width': 1.6, 'stroke-linecap': 'round', 'stroke-linejoin': 'round',
    'vector-effect': 'non-scaling-stroke',
  }));
}

/* ⚠️⚠️ "VERI YOK" ile "OLCULEMEDI" AYRI IKI CUMLE ve BIRLESTIRILEMEZ.
   Birincisi bir SONUC (baktik, orada kayit yoktu); ikincisi sonucun YOKLUGU
   (bakamadik, orada kayit olabilir de olmayabilir de). Tek bir "bos" cumlesine
   indirmek, calismayan bir olcumu temiz sonuc diye okuturdu. */
var UG_BOS_SEBEP = {
  veriYok: 'Bu aralıkta kayıt bulunmadı.',
  olculemedi: 'Ölçüm yapılamadı, bu yüzden burada gösterilecek bir sonuç yok.',
};

/* Yon kelimeleri. Fark yaninda ISARET degil KELIME yaziliyor. */
var UG_YON_SOZU = { artis: 'artış', azalis: 'azalış', sabit: 'değişmedi' };

/* Yuzde neden hesaplanamadi. Sunucudaki YUZDE_NOTLARI ile birebir.
   ⚠️ SIFIR PAYDADA "%0" ya da "sonsuz" YAZILMIYOR: ikisi de uydurma sayi. */
var UG_YUZDE_NOTU = {
  hesaplanamaz: 'yüzde değişim hesaplanamaz',
  olculemedi: 'iki uçtan biri ölçülemedi',
};

/* Tek dugumu cizer. Bilinmeyen tur `null` doner (cagiran atlar). */
function ugDugum(d) {
  if (!d || typeof d !== 'object') return null;

  if (d.tur === 'baslik') return ugMetin('h3', 'ug-baslik', d.metin);
  if (d.tur === 'paragraf') return ugMetin('p', 'ug-paragraf', d.metin);

  if (d.tur === 'rozet') {
    var r = ugMetin('span', 'ug-rozet ' + ugTonSinifi(d.ton), d.metin);
    var rt = ugTonRengi(d.ton);
    ugStil(r, {
      display: 'inline-block', padding: '2px 9px', borderRadius: '999px',
      fontSize: '12px', fontWeight: '600', color: rt.yazi, background: rt.zemin,
    });
    return r;
  }

  if (d.tur === 'uyari') {
    var u = ugMetin('div', 'ug-uyari ' + ugTonSinifi(d.ton), d.metin);
    var ut = ugTonRengi(d.ton);
    /* ⚠️ RENK TEK BASINA BILGI TASIMIYOR: sol kenar cizgisi + zemin birlikte
       veriliyor, cunku renk korlugunde yalniz metin rengi ayirt edilmiyor. */
    ugStil(u, {
      padding: '8px 12px', borderRadius: '8px', margin: '8px 0',
      color: ut.yazi, background: ut.zemin, borderLeft: '3px solid ' + ut.yazi,
    });
    return u;
  }

  if (d.tur === 'olcum') {
    var o = document.createElement('div');
    o.className = 'ug-olcum';
    o.appendChild(ugMetin('span', 'ug-olcum-etiket', d.etiket));
    o.appendChild(ugMetin('strong', 'ug-olcum-deger', d.deger));
    /* Olcumun yanindaki pencere notu bilerek ayri: "3 hata" tek basina bir sey
       ifade etmiyor, "son 6 saatte" ediyor. */
    if (d.not) o.appendChild(ugMetin('span', 'ug-olcum-not', d.not));
    return o;
  }

  if (d.tur === 'liste') {
    var ul = document.createElement('ul');
    ul.className = 'ug-liste';
    for (var i = 0; i < d.maddeler.length; i++) ul.appendChild(ugMetin('li', '', d.maddeler[i]));
    return ul;
  }

  if (d.tur === 'dugme') {
    var b = document.createElement('button');
    b.type = 'button';
    b.className = 'btn ' + (d.ton === 'iyi' ? 'btn-primary' : 'btn-ghost');
    b.textContent = String(d.metin || '');
    /* UYARI: `Object.prototype.hasOwnProperty.call` SART, duz arama DEGIL
       (09-06 denetim bulgusu). `UGEylemler` duz bir sozluk oldugu icin
       `UGEylemler['constructor']`, `['toString']`, `['valueOf']` ve
       `['hasOwnProperty']` FONKSIYON donduruyor ve asagidaki kapiyi
       geciyordu; sonuc, tiklandiginda hicbir sey yapmayan bir dugme, yani bu
       yorumun tam olarak yasakladigi sey. Sunucu tarafi bugun bu adlari
       gecirmiyor (`EYLEMLER` bir DIZI), yani ikinci kapinin fail-open olmasi
       soz konusuydu; ikinci kapinin isi tam olarak birincisi delinince
       tutmak. */
    var calistir = Object.prototype.hasOwnProperty.call(UGEylemler, d.eylem)
      ? UGEylemler[d.eylem]
      : null;
    /* Eylemi olmayan dugme hic cizilmiyor: hicbir sey yapmayan bir dugme,
       kullaniciya olmayan bir yetenek gosterir. */
    if (typeof calistir !== 'function') return null;
    b.addEventListener('click', calistir);
    return b;
  }

  if (d.tur === 'tablo') return ugTablo(d);
  if (d.tur === 'sutunGrafik') return ugSutunGrafik(d);
  if (d.tur === 'zamanSerisi') return ugZamanSerisi(d);
  if (d.tur === 'karsilastirma') return ugKarsilastirma(d);
  if (d.tur === 'bosDurum') return ugBosDurum(d);

  if (d.tur === 'kart') {
    var k = document.createElement('div');
    k.className = 'ug-kart';
    if (d.baslik) k.appendChild(ugMetin('h4', 'ug-kart-baslik', d.baslik));
    var alt = Array.isArray(d.cocuklar) ? d.cocuklar : [];
    for (var j = 0; j < alt.length; j++) {
      var c = ugDugum(alt[j]);
      if (c) k.appendChild(c);
    }
    return k;
  }

  return null;
}

/* ══════════ SAYI TASIYAN BILESENLER ══════════
   Hepsinde ayni uc kural: (1) olculemeyen deger CIZILMIYOR ve sayiliyor,
   (2) olcek sunucuda hesaplandi, burada yalniz uygulaniyor, (3) hicbir metin
   `innerHTML` ile basilmiyor. */

/* Tablo. Sayisal sutunlar SAGA yaslanip `tabular-nums` aliyor: rakamlar esit
   genislikte olunca basamaklar alt alta dizilir ve iki sayi gozle
   karsilastirilabilir hale gelir.
   ⚠️ SAYISALLIK KARARI SUNUCUDAN (`sayisalSutunlar`): burada yeniden
      ayristirmak, "5,5" gibi bir METNI sayi sanip saga yaslamak demekti;
      dogrulayici o hucreyi bilerek metin saymisti.
   ⚠️ DAR EKRANDA SAYFA TASMASI YERINE TABLO KAYIYOR: sarmalayicidaki
      `overflow-x` olmasa 6 sutunlu tablo 390 px'de tum sayfayi yatay
      kaydirilabilir yapardi. */
function ugTablo(d) {
  var sar = document.createElement('div');
  sar.className = 'ug-tablo-sar';
  ugStil(sar, { margin: '10px 0' });
  if (d.baslik) sar.appendChild(ugMetin('h4', 'ug-kart-baslik', d.baslik));

  var basliklar = Array.isArray(d.basliklar) ? d.basliklar : [];
  var satirlar = Array.isArray(d.satirlar) ? d.satirlar : [];
  var sayisal = Array.isArray(d.sayisalSutunlar) ? d.sayisalSutunlar : [];
  if (!basliklar.length || !satirlar.length) return null;

  var kaydir = document.createElement('div');
  ugStil(kaydir, { overflowX: 'auto', maxWidth: '100%' });

  var t = document.createElement('table');
  t.className = 'ug-tablo';
  ugStil(t, {
    width: '100%', borderCollapse: 'collapse', fontSize: '13px',
    fontVariantNumeric: 'tabular-nums',
  });

  var thead = document.createElement('thead');
  var basSatir = document.createElement('tr');
  for (var bi = 0; bi < basliklar.length; bi++) {
    var th = ugMetin('th', 'ug-tablo-bas', basliklar[bi]);
    ugStil(th, {
      textAlign: sayisal[bi] ? 'right' : 'left', padding: '6px 10px',
      borderBottom: '1px solid var(--rule)', color: 'var(--sub)',
      fontWeight: '600', whiteSpace: 'nowrap',
    });
    basSatir.appendChild(th);
  }
  thead.appendChild(basSatir);
  t.appendChild(thead);

  var tbody = document.createElement('tbody');
  for (var si = 0; si < satirlar.length; si++) {
    var tr = document.createElement('tr');
    var satir = Array.isArray(satirlar[si]) ? satirlar[si] : [];
    for (var ci = 0; ci < basliklar.length; ci++) {
      var td = ugMetin('td', 'ug-tablo-hucre', satir[ci]);
      ugStil(td, {
        textAlign: sayisal[ci] ? 'right' : 'left', padding: '6px 10px',
        borderBottom: '1px solid var(--hair)',
        fontVariantNumeric: sayisal[ci] ? 'tabular-nums' : 'normal',
      });
      /* ⚠️⚠️ OLCULEMEYEN HUCRE BOS DEGIL, ISARETLI. Bos birakilan bir hucre
         "sifir" ya da "yok" diye okunuyor; taranmis zemin onu komsu hucreden
         gorsel olarak ayiriyor ve tablonun altinda kac tane oldugu da
         yaziliyor. Oraya "0" yazmak olculmemis bir degeri olculmus gosterirdi. */
      if (!td.textContent) ugStil(td, { background: 'var(--inset)' });
      tr.appendChild(td);
    }
    tbody.appendChild(tr);
  }
  t.appendChild(tbody);
  kaydir.appendChild(t);
  sar.appendChild(kaydir);

  if (d.not) {
    var nt = ugMetin('p', 'ug-tablo-not', d.not);
    ugStil(nt, { margin: '6px 0 0', fontSize: '12px', color: 'var(--sub)' });
    sar.appendChild(nt);
  }
  if (d.eksikHucre) sar.appendChild(ugEksikNotu(d.eksikHucre + ' hücre ölçülemedi, boş bırakıldı.'));
  return sar;
}

/* Yatay cubuk grafik.
   ⚠️⚠️ SVG/CANVAS YOK, `<div>` GENISLIGI VAR. Genislik yuzde cinsinden bir
      sayi; kacis gerektiren hicbir metin yolu acilmiyor ve tarayicinin kendi
      duzen motoru cizimi yapiyor.
   ⚠️⚠️ OLCULEMEYEN NOKTA ICIN RAY BILE CIZILMIYOR. Sifir genislikte bir dolgu
      "olctuk ve sifir cikti" demektir; onun yerine o satirda "ölçülemedi"
      yaziyor, yani okuyucu neyin eksik oldugunu gorur.
   ⚠️ SIFIR DEGERLI CUBUGA 2 px TABAN VERILIYOR: gercekten sifir olan bir
      olcum de gorunur kalsin, "hic cizilmemis" ile karismasin. */
function ugSutunGrafik(d) {
  var seri = Array.isArray(d.seri) ? d.seri : [];
  if (!seri.length) return null;

  var g = document.createElement('div');
  g.className = 'ug-grafik';
  ugStil(g, { margin: '10px 0' });
  if (d.baslik) g.appendChild(ugMetin('h4', 'ug-kart-baslik', d.baslik));
  var birim = ugBirimEki(d.birim);

  for (var i = 0; i < seri.length; i++) {
    var p = seri[i] || {};
    var satir = document.createElement('div');
    ugStil(satir, { display: 'flex', alignItems: 'center', gap: '10px', margin: '5px 0' });

    var et = ugMetin('span', 'ug-grafik-etiket', p.etiket);
    ugStil(et, {
      flex: '0 0 34%', maxWidth: '34%', overflow: 'hidden',
      textOverflow: 'ellipsis', whiteSpace: 'nowrap',
      fontSize: '12px', color: 'var(--sub)',
    });
    satir.appendChild(et);

    var oran = ugOran(p.oran);
    if (oran === null) {
      var yok = ugMetin('span', 'ug-grafik-yok', 'ölçülemedi');
      ugStil(yok, { flex: '1 1 auto', fontSize: '12px', color: 'var(--sub)', fontStyle: 'italic' });
      satir.appendChild(yok);
    } else {
      var ray = document.createElement('div');
      ugStil(ray, {
        flex: '1 1 auto', height: '10px', borderRadius: '999px',
        background: 'var(--inset)', overflow: 'hidden',
      });
      var dolgu = document.createElement('div');
      ugStil(dolgu, {
        height: '100%', width: (oran * 100) + '%', minWidth: '2px',
        borderRadius: '999px', background: 'var(--accent)',
      });
      ray.appendChild(dolgu);
      satir.appendChild(ray);

      var dg = ugMetin('span', 'ug-grafik-deger', p.deger + birim);
      ugStil(dg, {
        flex: '0 0 auto', fontSize: '12px', fontWeight: '600',
        fontVariantNumeric: 'tabular-nums', color: 'var(--ink)',
      });
      satir.appendChild(dg);
    }
    g.appendChild(satir);
  }

  if (d.eksik) g.appendChild(ugEksikNotu(d.eksik + ' nokta ölçülemedi, çizilmedi.'));
  return g;
}

/* Kucuk cizgi grafik (SVG).
   ⚠️⚠️ `viewBox` SABIT ve tarifle degismiyor: koordinat sistemi bizim, veri
      yalniz o sistemin icinde bir sayi. Degisken bir `viewBox`, cizimi ekran
      disina tasiyabilecek tek serbestlik olurdu.
   ⚠️⚠️ OLCEK TABANI SIFIR (sunucuda oranlandi): 1000'den 1001'e cikan bir seri
      duz gorunur, cunku duzdur. En kucuk-en buyuk arasina yayan bir olcek ayni
      seriyi ucurum gibi gosterirdi.
   ⚠️ CIZGI RENGI `currentColor`: acik ve koyu temada metin rengini izliyor,
      sabit bir renk koyuda zemine gomulurdu.
   ⚠️ EKRAN OKUYUCU icin `aria-label` var; sayilar ayrica ozet satirinda da
      METIN olarak yaziliyor, yani grafik gorulemese de sonuc okunabiliyor. */
function ugZamanSerisi(d) {
  var oranlar = Array.isArray(d.oranlar) ? d.oranlar : [];
  if (oranlar.length < 2) return null;

  var z = document.createElement('div');
  z.className = 'ug-seri';
  ugStil(z, { margin: '10px 0' });
  if (d.baslik) z.appendChild(ugMetin('h4', 'ug-kart-baslik', d.baslik));

  var birim = ugBirimEki(d.birim);
  var ozetCumlesi = 'En yüksek ' + d.enBuyuk + birim
    + ', en düşük ' + d.enKucuk + birim
    + ', son ölçülen ' + d.sonDeger + birim + '.';

  var svg = ugSvg('svg', {
    viewBox: '0 0 100 30', preserveAspectRatio: 'none',
    role: 'img', focusable: 'false',
    'aria-label': 'Zaman içindeki değişim. ' + ozetCumlesi,
  });
  ugStil(svg, { width: '100%', height: '48px', display: 'block', color: 'var(--accent)' });

  /* Sifir tabani. Olcegin nereden basladigi gorunmezse "yariya dustu" gibi
     yanlis okumalar cikiyor. */
  svg.appendChild(ugSvg('line', {
    x1: 0, y1: 29, x2: 100, y2: 29, stroke: 'currentColor',
    'stroke-width': 1, opacity: 0.2, 'vector-effect': 'non-scaling-stroke',
  }));

  var kume = [];
  for (var i = 0; i < oranlar.length; i++) {
    var o = ugOran(oranlar[i]);
    if (o === null) { ugSeriParcasi(svg, kume); kume = []; continue; }
    kume.push({ x: (i / (oranlar.length - 1)) * 100, y: 29 - o * 27 });
  }
  ugSeriParcasi(svg, kume);
  z.appendChild(svg);

  var ozet = document.createElement('div');
  ugStil(ozet, {
    display: 'flex', flexWrap: 'wrap', gap: '14px', marginTop: '6px',
    fontSize: '12px', color: 'var(--sub)', fontVariantNumeric: 'tabular-nums',
  });
  ozet.appendChild(ugMetin('span', '', 'En yüksek: ' + d.enBuyuk + birim));
  ozet.appendChild(ugMetin('span', '', 'En düşük: ' + d.enKucuk + birim));
  ozet.appendChild(ugMetin('span', '', 'Son ölçülen: ' + d.sonDeger + birim));
  z.appendChild(ozet);

  if (d.eksik) z.appendChild(ugEksikNotu(d.eksik + ' nokta ölçülemedi, çizgi orada kesildi.'));
  return z;
}

/* Once/sonra karsilastirmasi.
   ⚠️⚠️ YON KENDILIGINDEN RENKLENMIYOR. Artis her zaman iyi degil: hata
      sayisinin artmasi kotu, anilma oraninin artmasi iyi. Renk yalniz tarif
      "iyi olan yon" dediginde veriliyor; demediyse notr kaliyor. Otomatik
      "yukari = yesil" kurali yarisinda yanlis bir gorsel iddia olurdu.
   ⚠️⚠️ YUZDE YOKSA YERINE SAYI UYDURULMUYOR: sunucu "hesaplanamaz" ya da
      "olculemedi" diyorsa o cumle yaziliyor. `%0` yazmak "degismedi" demekti
      ve payda sifirken bu bilgi elimizde YOK. */
function ugKarsilastirma(d) {
  var k = document.createElement('div');
  k.className = 'ug-karsilastirma';
  ugStil(k, {
    display: 'flex', flexWrap: 'wrap', alignItems: 'baseline', gap: '6px 14px',
    padding: '8px 0', borderBottom: '1px dashed var(--hair)',
  });

  var etiket = ugMetin('div', 'ug-karsilastirma-etiket', d.etiket);
  ugStil(etiket, { flex: '1 0 100%', fontSize: '12px', color: 'var(--sub)' });
  k.appendChild(etiket);

  var birim = ugBirimEki(d.birim);
  k.appendChild(ugKarsilastirmaUcu(d.oncekiEtiket || 'Önce', d.onceki, birim));

  var ok = ugMetin('span', 'ug-karsilastirma-ok', '→');
  /* Ok yalniz gorsel bir baglac; ekran okuyucu iki ucu zaten etiketleriyle
     okuyor, ayrica "sag ok" demesi gurultu olurdu. */
  ok.setAttribute('aria-hidden', 'true');
  ugStil(ok, { color: 'var(--sub)' });
  k.appendChild(ok);

  k.appendChild(ugKarsilastirmaUcu(d.sonrakiEtiket || 'Sonra', d.sonraki, birim));

  var farkKutusu = document.createElement('span');
  ugStil(farkKutusu, {
    display: 'inline-flex', alignItems: 'baseline', gap: '6px',
    padding: '2px 9px', borderRadius: '999px', fontSize: '12px',
    fontWeight: '600', fontVariantNumeric: 'tabular-nums',
  });

  var renk = ugKarsilastirmaTonu(d);
  ugStil(farkKutusu, { color: renk.yazi, background: renk.zemin });

  if (d.fark) farkKutusu.appendChild(ugMetin('span', '', d.fark + birim));
  /* ⚠️ YUZDE PARANTEZ ICINDE. Onizlemede olculdu: yan yana iki sayi
     ("+6" ve "%33,33") ekran okuyucuda ve dar ekranda TEK bir sayi gibi
     okunuyordu ("+6%33,33"). Parantez ikisini ayiriyor; gorsel bosluk
     (flex gap) tek basina yetmiyor cunku metin okumasi bosluk gormuyor. */
  if (d.yuzde) {
    farkKutusu.appendChild(ugMetin('span', '', '(%' + d.yuzde + ' ' + (UG_YON_SOZU[d.yon] || '') + ')'));
  } else if (UG_YUZDE_NOTU[d.yuzdeNotu]) {
    farkKutusu.appendChild(ugMetin('span', '', '(' + UG_YUZDE_NOTU[d.yuzdeNotu] + ')'));
  }
  if (farkKutusu.childNodes.length) k.appendChild(farkKutusu);
  return k;
}

/* Karsilastirmanin tek ucu. Olculemeyen uc BOS DEGIL, "ölçülemedi" yaziyor. */
function ugKarsilastirmaUcu(baslik, deger, birim) {
  var uc = document.createElement('span');
  ugStil(uc, { display: 'inline-flex', flexDirection: 'column' });
  var b = ugMetin('span', 'ug-karsilastirma-uc-baslik', baslik);
  ugStil(b, { fontSize: '11px', color: 'var(--sub)' });
  uc.appendChild(b);
  var v = ugMetin('span', 'ug-karsilastirma-uc-deger', deger ? deger + birim : 'ölçülemedi');
  ugStil(v, {
    fontSize: deger ? '18px' : '13px', fontWeight: '700',
    fontVariantNumeric: 'tabular-nums',
    color: deger ? 'var(--ink)' : 'var(--sub)',
    fontStyle: deger ? 'normal' : 'italic',
  });
  uc.appendChild(v);
  return uc;
}

/* Fark rozetinin tonu. Gerekce ugKarsilastirma basinda. */
function ugKarsilastirmaTonu(d) {
  if (!d.iyiYon || !d.yon || d.yon === 'sabit') return ugTonRengi('notr');
  return ugTonRengi(d.yon === d.iyiYon ? 'iyi' : 'kotu');
}

/* Bos durum. Iki AYRI sebep, iki AYRI cumle (gerekce UG_BOS_SEBEP basinda). */
function ugBosDurum(d) {
  var cumle = UG_BOS_SEBEP[d.sebep];
  /* Taninmayan sebep cizilmiyor: varsayilan bir cumle secmek, olculemeyeni
     "kayit yok" diye okuturdu. Dogrulayici bunu zaten geciriyor; bu ikinci
     kapi, tarifin bir gun baska bir yerden gelmesi ihtimaline karsi. */
  if (!cumle) return null;

  var b = document.createElement('div');
  b.className = 'ug-bos';
  ugStil(b, {
    padding: '14px', borderRadius: '10px', margin: '10px 0',
    border: '1px dashed var(--rule)', background: 'var(--inset)',
  });
  if (d.baslik) {
    var bb = ugMetin('h4', 'ug-kart-baslik', d.baslik);
    ugStil(bb, { margin: '0 0 4px' });
    b.appendChild(bb);
  }
  var c = ugMetin('p', 'ug-bos-sebep', cumle);
  ugStil(c, { margin: '0', fontSize: '13px', color: 'var(--sub)' });
  b.appendChild(c);
  if (d.aciklama) {
    var a = ugMetin('p', 'ug-bos-aciklama', d.aciklama);
    ugStil(a, { margin: '4px 0 0', fontSize: '12px', color: 'var(--sub)' });
    b.appendChild(a);
  }
  return b;
}

/* Gorunum agacini hedef elemana cizer.
   `atilan` / `kirpildi` sunucudan geliyor ve EKRANDA soyleniyor. */
function uretkenCiz(hedef, gorunum, bilgi) {
  if (!hedef) return;
  hedef.textContent = '';

  var kok = document.createElement('div');
  kok.className = 'ug-kok';
  var liste = Array.isArray(gorunum) ? gorunum : [];
  for (var i = 0; i < liste.length; i++) {
    var el = ugDugum(liste[i]);
    if (el) kok.appendChild(el);
  }
  if (!kok.childNodes.length) {
    /* Turkce karakterler DUZELTILDI (09-06): bu cumle musteriye gorunuyordu ve
       "Gosterilecek bir sey yok." diye ASCII yaziliydi. Yorumlar bu dosyada
       ASCII kaliyor, ekrana cikan metin kalmiyor. */
    kok.appendChild(ugMetin('p', 'ug-paragraf', 'Gösterilecek bir şey yok.'));
  }
  hedef.appendChild(kok);

  var atilan = bilgi && bilgi.atilan ? bilgi.atilan : 0;
  var kirpildi = !!(bilgi && bilgi.kirpildi);
  if (atilan || kirpildi) {
    var notlar = [];
    /* ⚠️ CUMLE "taninmadigi icin" DEMIYOR ARTIK. `atilan` iki ayri sebebi
       birden sayiyor: (1) sozlukte olmayan bilesen, (2) sozlukte olan ama
       cizilemeyen veri (negatif deger, sebepsiz bos durum, etiketsiz cubuk).
       Ikincisine "taninmadi" demek yanlis bir teshis verirdi. */
    if (atilan) notlar.push(atilan + ' bölüm gösterilemedi (tanınmayan ya da çizilemeyen içerik).');
    if (kirpildi) notlar.push('Liste uzun olduğu için kısaltıldı.');
    hedef.appendChild(ugMetin('p', 'ug-eksik-notu', notlar.join(' ')));
  }
}
