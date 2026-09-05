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

/* Tek dugumu cizer. Bilinmeyen tur `null` doner (cagiran atlar). */
function ugDugum(d) {
  if (!d || typeof d !== 'object') return null;

  if (d.tur === 'baslik') return ugMetin('h3', 'ug-baslik', d.metin);
  if (d.tur === 'paragraf') return ugMetin('p', 'ug-paragraf', d.metin);

  if (d.tur === 'rozet') {
    return ugMetin('span', 'ug-rozet ' + ugTonSinifi(d.ton), d.metin);
  }

  if (d.tur === 'uyari') {
    return ugMetin('div', 'ug-uyari ' + ugTonSinifi(d.ton), d.metin);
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
    var calistir = UGEylemler[d.eylem];
    /* Eylemi olmayan dugme hic cizilmiyor: hicbir sey yapmayan bir dugme,
       kullaniciya olmayan bir yetenek gosterir. */
    if (typeof calistir !== 'function') return null;
    b.addEventListener('click', calistir);
    return b;
  }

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
    kok.appendChild(ugMetin('p', 'ug-paragraf', 'Gosterilecek bir sey yok.'));
  }
  hedef.appendChild(kok);

  var atilan = bilgi && bilgi.atilan ? bilgi.atilan : 0;
  var kirpildi = !!(bilgi && bilgi.kirpildi);
  if (atilan || kirpildi) {
    var notlar = [];
    if (atilan) notlar.push(atilan + ' bolum taninmadigi icin gosterilmedi.');
    if (kirpildi) notlar.push('Liste uzun oldugu icin kisaltildi.');
    hedef.appendChild(ugMetin('p', 'ug-eksik-notu', notlar.join(' ')));
  }
}
