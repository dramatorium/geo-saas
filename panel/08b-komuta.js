/* ═══════════ PANEL KAYNAGI · KOMUTA MERKEZI ═══════════
   Otomatik islerin tek ekrani: onay bekleyenler, son kosumlar, harcama.

   DOSYA ADI NEDEN "08b" (uyari 1): parcalar tek kuresel kapsami paylasiyor ve
     `09-yonlendirme.js` sonundaki `route()` her seyin tanimli olmasina
     guveniyor, yani yonlendirme EN SONDA kalmak zorunda. Klasorun alfabetik
     sirasi ile `server.js` -> PANEL_PARCALARI ve `scripts/build-js.mjs` ->
     HEDEFLER listeleri BIREBIR ayni olmali (nobetci:
     test/panel-parca-butunlugu.test.js). "08b" bu ucunu de bozmadan araya
     giriyor. Alternatif `09-komuta.js` + yonlendirmeyi `10`a tasimakti;
     deponun kendi kaydi bu tur yeniden numaralamayi zaten "uc listeyi birden
     riske atar" diye eliyor (bkz. `03` numarasinin bilerek bos birakilmasi).

   UYARI 2: GORUNUR METINDE JARGON YOK (test/gorunen-dil-sade.test.js).
     Yasakli kokler: injector, boost, verdict, lift, deploy, prompt, workspace,
     SERP, revision, tenant, atif. Bu ekranda "otomasyon", "yayinlama",
     "hesap", "site" kullaniliyor.

   UYARI 3: UC DURUM AYRI GOSTERILIYOR ve karistirilmiyor:
     - kosum TAMAMLANDI  = is bitti
     - kosum EKSIK       = bitti ama tavan asildi ya da sonuc eksik
     - maliyet OLCULEMEDI= fiyat listesi girilmediginden para hesaplanamadi
     Sonuncusu "0 harcandi" DEGIL. Bunlari tek rozete indirmek, urunun
     dogruluk iddiasinin karsiti olurdu.

   UYARI 4: BOS/YUKLENIYOR/HATA durumlari ayri yaziliyor. Veri gelmeden once
     "hic is yok" yazmak, gelmeyen veriyi "yok" diye okutur; bu depoda
     olculmus bir hata sinifi (blog listesi canlida bosalmisti). */

/* Ekranin son okunan ozeti: onay/ret sonrasi listeyi yeniden cizerken
   gereksiz istek atmamak icin tutuluyor. */
var komutaOzetiSon = null;

function komutaScreenHtml(){
  return `<section class="screen yogun" data-screen="komuta" style="display:none">
    <section class="hero"><div class="greet">
      <div style="display:flex;align-items:center;gap:14px">
        <button class="backbtn" data-screen="overview" aria-label="Geri dön"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M19 12H5M11 18l-6-6 6-6"/></svg></button>
        <div><h1>Komuta Merkezi</h1><div class="sub">Otomatik işler, onay bekleyenler ve harcama</div></div>
      </div>
    </div></section>

    <!-- Kartlar panelin STANDART kabinda: screen-body (1600px tavan + 26px yan
         dolgu). Bu dort ekran onu kullanmiyordu ve kartlar pencerenin tamamini
         kaplayip iki yandan kenara dayaniyordu; panelin geri kalani boyle degil.
         UYARI: bu yoruma TERS TIRNAK koyma. Sablon bir template literal ve ters
         tirnak dizeyi ORADA kapatiyor; tam bu hata yapildi ve ekran hic
         yuklenmedi (ReferenceError: body is not defined). -->
    <div class="screen-body">
    ${otonomSeridi('komuta')}

    <div class="card" id="komutaOnaylar">
      <div class="card-h"><h3>Onay bekleyenler</h3><span class="muted" id="komutaOnaySayi"></span></div>
      <div id="komutaOnayGovde" class="muted">Yükleniyor…</div>
    </div>

    <div class="card" id="komutaMaliyet">
      <div class="card-h"><h3>Harcama</h3></div>
      <div id="komutaMaliyetGovde" class="muted">Yükleniyor…</div>
    </div>

    <div class="card" id="komutaKosumlar">
      <div class="card-h"><h3>Son çalışmalar</h3><span class="muted" id="komutaKosumSayi"></span></div>
      <div id="komutaKosumGovde" class="muted">Yükleniyor…</div>
    </div>

    <div class="card" id="komutaCuzdan">
      <div class="card-h"><h3>Harcama sınırı</h3><span class="muted" id="komutaCuzdanDurum"></span></div>
      <div id="komutaCuzdanGovde" class="muted">Yükleniyor…</div>
    </div>

    <div class="card" id="komutaPerformans">
      <div class="card-h"><h3>Otomasyon performansı</h3><span class="muted" id="komutaPerfPencere"></span></div>
      <div id="komutaPerfGovde" class="muted">Yükleniyor…</div>
    </div>

    <div class="card" id="komutaYetenek">
      <div class="card-h">
        <h3>Yetenekler</h3>
        <span class="muted" id="komutaYetenekSayi"></span>
      </div>
      <div id="komutaYetenekGovde" class="muted">Yükleniyor…</div>
      <div id="komutaYetenekCalistir" hidden></div>
    </div>

    <div class="card" id="komutaPlanli">
      <div class="card-h"><h3>Saati bekleyenler</h3><span class="muted" id="komutaPlanliSayi"></span></div>
      <div id="komutaPlanliGovde" class="muted">Yükleniyor…</div>
    </div>

    <div class="card" id="komutaBaglanti">
      <div class="card-h"><h3>Bağlantı durumu</h3><span class="muted" id="komutaBaglantiSayi"></span></div>
      <div id="komutaBaglantiGovde" class="muted">Yükleniyor…</div>
    </div>

    <div class="card" id="komutaOnarim">
      <div class="card-h">
        <h3>Otomatik arıza taraması</h3>
        <button class="btn btn-ghost" id="komutaOnarimBtn" type="button">Şimdi tara</button>
      </div>
      <div id="komutaOnarimGovde" class="muted">Taramayı başlatmak için "Şimdi tara" düğmesine basın.</div>
    </div>

    <div class="card" id="komutaAjanlar">
      <div class="card-h"><h3>Otomasyonlar</h3><span class="muted" id="komutaAjanSayi"></span></div>
      <div id="komutaAjanGovde" class="muted">Yükleniyor…</div>
    </div>
    </div>
  </section>`;
}

/* Mikro-dolari okunur paraya cevirir.
   UYARI: `null` "0" DEGIL. Fiyat listesi girilmemisse toplam hesaplanamaz ve
     ekran bunu acikca soyluyor; 0 yazmak "bedavaya calisti" yalanini uretirdi. */
function komutaPara(mikroUsd){
  if (mikroUsd === null || mikroUsd === undefined) return null;
  var usd = mikroUsd / 1000000;
  if (usd > 0 && usd < 0.01) return '0,01 $ altı';
  return usd.toFixed(2).replace('.', ',') + ' $';
}

function komutaTarih(deger){
  if (!deger) return '';
  try { return new Date(deger).toLocaleString('tr-TR', { dateStyle: 'short', timeStyle: 'short' }); }
  catch (e) { return ''; }
}

/* Kosum durumunun GORUNUR karsiligi.
   UYARI: "Tamamlandi" ile "Eksik" ayri. DEGRADED bu depoda "sonuc var ama
     eksiksiz degil" demek; onu yesil gostermek tavani anlamsiz kilardi. */
function komutaDurumRozeti(kosum){
  var d = String(kosum && kosum.durum || '');
  if (d === 'COMPLETED') return '<span style="color:var(--pos)">Tamamlandı</span>';
  if (d === 'DEGRADED')  return '<span style="color:var(--warn)">Eksik tamamlandı</span>';
  if (d === 'FAILED')    return '<span style="color:var(--neg)">Başarısız</span>';
  if (d === 'RUNNING')   return '<span class="muted">Çalışıyor…</span>';
  return '<span class="muted">Bekliyor</span>';
}

/* UYARI: TAHMINI MALIYET SATIRI KALDIRILDI (2026-09-06, kullanici karari).
   Satir cogu zaman "hesaplanamiyor (fiyat listesi girilmemis)" yaziyordu, cunku
   `LLM_FIYAT_TABLOSU` hala girilmedi; yani karar ekraninda karara katkisi olmayan
   bir uyari duruyordu. Sayi ciktigi durumlarda da TAHMINDI: gercek harcama
   kosum bitince olculuyor ve "Harcama" kartinda zaten gorunuyor.
   UYARI 2: ALAN SILINMEDI. `tahminiMaliyetMikroUsd` sunucudan gelmeye devam
   ediyor (`komutaOzeti.js`) ve butce/cuzdan mantiginda kullaniliyor; burada
   yalniz GOSTERIM kalkti. */
/* Kalan sureyi KISA yazar: "13.09.2026 22:35" bir onay satirinda tam tarih
   olarak yer kapliyordu ve uc satirda birebir ayni goruntuyu tekrarliyordu.
   Karara giren bilgi tam an degil, ACELE ETMELI MIYIM. */
/* UYARI: TAM CUMLE DONUYOR, PARCA DEGIL. Once yalniz sure donuyordu ve cagiran
   sonuna ' gecerli' ekliyordu; suresi dolmus bir onayda ekranda
   "suresi doldu gecerli" yaziyordu (2026-09-07 bulgusu). Iki dal ayni ekin
   alamaz, o yuzden cumleyi kuran taraf tek: burasi. */
function komutaKalanGun(deger){
  if (!deger) return '';
  var fark = new Date(deger).getTime() - Date.now();
  if (!Number.isFinite(fark)) return '';
  if (fark <= 0) return 'süresi doldu';
  var saat = Math.floor(fark / 3600000);
  if (saat < 1) return 'bir saatten az geçerli';
  if (saat < 48) return saat + ' saat geçerli';
  return Math.round(saat / 24) + ' gün geçerli';
}

function komutaOnayKarti(o){
  /* KOMPAKT DUZEN. Eskiden her onay ~245 piksel kapliyordu: baslik, gerekce,
     risk, tam tarihli gecerlilik ve KENDI SATIRINDA iki buyuk dugme. Uc onay
     ekrani dolduruyordu.
     UYARI: KISALTMA BILGI SILEREK YAPILMADI. Karara giren ne varsa duruyor;
     yalniz tam tarih kalan sureye indi ve dugmeler basligin YANINA tasindi.
     UYARI 2: RISK NOTU HALA KENDI SATIRINDA ve amber. Onay kararinin asil
     girdisi o; gerekcenin icine gomup kisaltmak, kullanicinin okumadan
     onaylamasini kolaylastirirdi. */
  var meta = [];
  if (o.gerekce) meta.push(esc(o.gerekce));
  if (o.planlananAn) meta.push('Planlanan: ' + esc(komutaTarih(o.planlananAn)));
  var kalan = komutaKalanGun(o.sonKullanma);
  if (kalan) meta.push(esc(kalan));

  return '<div class="okp-row onay-satir" data-onay="' + esc(o.id) + '">'
    + '<div class="onay-govde">'
    + '<div class="onay-baslik">' + esc(o.ozet) + '</div>'
    + (meta.length ? '<div class="onay-meta">' + meta.join(' · ') + '</div>' : '')
    + (o.riskNotu ? '<div class="onay-risk">Dikkat: ' + esc(o.riskNotu) + '</div>' : '')
    + '</div>'
    + '<div class="onay-dugmeler">'
    + '<button class="btn btn-ink btn-kck" data-komuta-onayla="' + esc(o.id) + '">Onayla</button>'
    + '<button class="btn btn-ghost-d btn-kck" data-komuta-reddet="' + esc(o.id) + '">Reddet</button>'
    + '</div></div>';
}

/* Baglanti satiri. Durum metinleri BILEREK ayri: BILINMIYOR yesil degil. */
function komutaBaglantiSatiri(b){
  var etiket = { SAGLIKLI: 'Calisiyor', SORUNLU: 'Sorun var', PASIF: 'Pasif', IPTAL: 'Iptal edildi' }[b.durum]
    || 'Kontrol edilmedi';
  var sinif = { SAGLIKLI: 'ok', SORUNLU: 'bad', PASIF: 'muted', IPTAL: 'muted' }[b.durum] || 'muted';
  var not = b.bayat ? ' (bilgi eski)' : '';
  return '<div class="komuta-satir"><strong>' + esc(b.kiraci || b.tur) + '</strong>'
    + ' <span class="muted">' + esc(b.tur) + (b.surum ? ' ' + esc(b.surum) : '') + '</span>'
    + ' <span class="chip ' + sinif + '">' + esc(etiket + not) + '</span></div>';
}

function komutaCiz(ozet){
  komutaOzetiSon = ozet;
  var onaylar = (ozet && ozet.bekleyenOnaylar) || [];
  var kosumlar = (ozet && ozet.sonKosumlar) || [];
  var ajanlar = (ozet && ozet.ajanlar) || [];
  var m = (ozet && ozet.maliyet) || null;

  var onaySayi = document.getElementById('komutaOnaySayi');
  if (onaySayi) onaySayi.textContent = onaylar.length ? String(onaylar.length) : '';
  var onayGovde = document.getElementById('komutaOnayGovde');
  if (onayGovde) {
    onayGovde.className = onaylar.length ? '' : 'muted';
    onayGovde.innerHTML = onaylar.length
      ? onaylar.map(komutaOnayKarti).join('')
      : 'Onay bekleyen iş yok. Sitenize bir şey yayınlanacağı zaman burada sorulur.';
  }

  /* SAATI BEKLEYENLER: karar verilmis ama zamani gelmemis isler.
     UYARI: onay listesiyle KARISTIRILMIYOR. Biri "karar bekliyor", digeri
       "karar verildi, saati bekliyor"; tek listede gostermek kullaniciya
       yapacak isi varmis gibi gosterirdi. */
  var planli = (ozet && ozet.planlananIsler) || [];
  var ps = document.getElementById('komutaPlanliSayi');
  if (ps) ps.textContent = planli.length ? String(planli.length) : '';
  var pg = document.getElementById('komutaPlanliGovde');
  if (pg) {
    pg.className = planli.length ? '' : 'muted';
    pg.innerHTML = planli.length
      ? planli.map(function(i){
          return '<div class="komuta-satir"><strong>' + esc(i.ozet || i.ajanAdi) + '</strong>'
            + '<span class="muted"> · ' + esc(komutaTarih(i.planlananAn)) + '</span></div>';
        }).join('')
      : 'Zamanlanmis is yok.';
  }

  /* BAGLANTI DURUMU: SON BILINEN durum, canli kontrol DEGIL.
     UYARI: "kontrol edilmedi" ile "saglikli" AYRI gosteriliyor. Bilinmeyeni
       yesil gostermek, kopuk bir baglantiyi calisiyor gibi okutur ve kullanici
       bunu ilk yayin denemesinde ogrenir. */
  var baglar = (ozet && ozet.entegrasyonlar) || [];
  var bs = document.getElementById('komutaBaglantiSayi');
  if (bs) bs.textContent = baglar.length ? String(baglar.length) : '';
  var bg = document.getElementById('komutaBaglantiGovde');
  if (bg) {
    bg.className = baglar.length ? '' : 'muted';
    bg.innerHTML = baglar.length
      ? baglar.map(komutaBaglantiSatiri).join('')
      : 'Bağlı bir site yok.';
  }

  var mg = document.getElementById('komutaMaliyetGovde');
  if (mg) {
    if (!m) { mg.className = 'muted'; mg.textContent = 'Harcama bilgisi gelmedi.'; }
    else {
      var bugun = komutaPara(m.bugun && m.bugun.mikroUsd);
      var ay = komutaPara(m.buAy && m.buAy.mikroUsd);
      /* UYARI: olculemeyen cagri varsa gosterilen toplam "en az" degeridir.
         Tek sayi gostermek, eksik bir toplami kesin gibi sunmak olurdu. */
      var onek = m.eksikOlcum ? 'en az ' : '';
      mg.className = '';
      mg.innerHTML = '<div>Bugün: <strong>' + esc(onek + (bugun || '0,00 $')) + '</strong>'
        + ' <span class="muted">(' + esc(String(m.bugun ? m.bugun.cagri : 0)) + ' çağrı)</span></div>'
        + '<div style="margin-top:4px">Bu ay: <strong>' + esc(onek + (ay || '0,00 $')) + '</strong>'
        + ' <span class="muted">(' + esc(String(m.buAy ? m.buAy.cagri : 0)) + ' çağrı)</span></div>'
        + (m.eksikOlcum
          ? '<div style="margin-top:8px;color:var(--warn)">Bazı çağrıların ücreti hesaplanamadı: '
            + 'kullanılan model için fiyat listesi girilmemiş. Çağrı sayısı doğru, tutar eksik.</div>'
          : '');
    }
  }

  var ks = document.getElementById('komutaKosumSayi');
  if (ks) ks.textContent = kosumlar.length ? String(kosumlar.length) : '';
  var kg = document.getElementById('komutaKosumGovde');
  if (kg) {
    kg.className = kosumlar.length ? '' : 'muted';
    kg.innerHTML = kosumlar.length
      ? kosumlar.map(function(k){
        var para = komutaPara(k.maliyetMikroUsd);
        return '<div style="padding:10px 0;border-top:1px solid var(--line)">'
          + '<div style="display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap">'
          + '<span style="font-weight:600">' + esc(k.ajanAdi) + '</span>'
          + komutaDurumRozeti(k) + '</div>'
          + '<div class="muted" style="margin-top:4px">' + esc(komutaTarih(k.baslangic))
          + ' · ' + esc(String(k.cagriSayisi || 0)) + ' çağrı · '
          + (k.butceOlculemedi ? 'ücret hesaplanamadı' : esc(para || '0,00 $'))
          + (k.butceAsildi ? ' · <span style="color:var(--warn)">bütçe sınırı aşıldı</span>' : '')
          + (k.hataKodu ? ' · <span style="color:var(--neg)">' + esc(k.hataKodu) + '</span>' : '')
          + '</div></div>';
      }).join('')
      : 'Henüz çalışma yok. Otomatik işler haftalık kontrolde başlar.';
  }

  var as = document.getElementById('komutaAjanSayi');
  if (as) as.textContent = ajanlar.length ? String(ajanlar.length) : '';
  var ag = document.getElementById('komutaAjanGovde');
  if (ag) {
    ag.className = ajanlar.length ? '' : 'muted';
    ag.innerHTML = ajanlar.length
      ? ajanlar.map(function(a){
        return '<div style="padding:10px 0;border-top:1px solid var(--line)">'
          + '<div style="font-weight:600">' + esc(a.ad) + '</div>'
          + '<div class="muted" style="margin-top:4px">' + esc(a.amac) + '</div>'
          + '<div class="muted" style="margin-top:4px">'
          + (a.onayGerekir ? 'Çalışmadan önce sizin onayınızı ister' : 'Onay istemez, kendi verinizde çalışır')
          + '</div></div>';
      }).join('')
      : 'Tanımlı otomasyon yok.';
  }
}

/* Acilista "Yukleniyor..." yazan BUTUN kaplar, TEK listede.
   UYARI: eskiden hata dalinda yalnizca DORT kimlik elle yaziliydi ve kalan bes
   kart (harcama siniri, otomasyon performansi, yetenekler, planlananlar,
   baglantilar) yukleme basarisiz olunca SONSUZA KADAR "Yukleniyor..." kaliyordu.
   Canli ekranda olculdu. Bu dosyanin kendi kurali "gelmeyen veriyi yokmus gibi
   okutma" diyor; kural dogruydu, uygulamasi eksikti.
   UYARI: `komutaOnarimGovde` BILEREK DISARIDA. O kart elle tetikleniyor ve kendi
   yonergesini tasiyor; oraya hata yazmak, hic denenmemis bir taramayi
   basarisiz gostermek olurdu. */
const KOMUTA_GOVDELERI = [
  'komutaOnayGovde', 'komutaMaliyetGovde', 'komutaKosumGovde',
  'komutaCuzdanGovde', 'komutaPerfGovde', 'komutaYetenekGovde',
  'komutaPlanliGovde', 'komutaBaglantiGovde', 'komutaAjanGovde',
];

/* UYARI: HATA ile BOS AYRI. "Yok" yazmak, gelmeyen veriyi yokmus gibi okutur;
   bu depoda olculmus bir hata sinifi.
   UYARI 2: `bilgi:true` ARIZA DEGIL DURUM demek ve kirmizi kullanmiyor. Calisma
   alani olmayan hesapta ekranin bos olmasi bir bozukluk degil, o hesabin
   kapsaminin olmamasi; kirmiziya boyamak kullaniciyi olmayan bir arizayi
   aramaya gonderirdi. */
function komutaHata(mesaj, secenek){
  var bilgi = secenek && secenek.bilgi;
  /* ⚠️⚠️ ONCE BAYAT BILDIRIM KALKIYOR (2026-09-07 bulgusu). `komutaTekBildirim`
     kartlarin hepsini `hidden` yapiyor ve kendi kartini birakiyor; bu fonksiyon
     ise METNI o gizli kartlarin GOVDESINE yaziyordu. Yani calisma alani
     olmayan bir hesap once bildirimi aliyor, sonra gercek bir sunucu hatasi
     olustugunda ekranda hala "bu hesap bir calisma alanina bagli degil"
     yaziyor ve asil hata hicbir yerde gorunmuyordu. Iki durum birbirini
     dislar; ekran hangisindeyse onu gostermeli. */
  komutaBildirimiKaldir();
  KOMUTA_GOVDELERI.forEach(function(id){
    var el = document.getElementById(id);
    if (!el) return;
    el.className = bilgi ? 'muted' : '';
    el.innerHTML = bilgi ? esc(mesaj) : '<span style="color:var(--neg)">' + esc(mesaj) + '</span>';
  });
}

/* TEK BILDIRIM: ekranin TAMAMI icin gecerli bir durum varsa kartlarin her
   birine ayni paragrafi basmak yerine bir kez soyleniyor ve kartlar gizleniyor.

   UYARI: BU DUZELTME BENIM ONCEKI DUZELTMEMIN SONUCU. Hata dali once yalniz
   DORT karta yaziyordu ve kalan bes kart sonsuza kadar "Yukleniyor" kaliyordu;
   dokuza cikardim ve bu sefer AYNI iki satirlik paragraf dokuz kez basildi.
   Canli ekranda olculdu: dokuz tekrar, ekranin tamami. Kural dogruydu (gelmeyen
   veriyi yokmus gibi okutma), uygulamasi asiriya kacti.

   UYARI 2: KARTLAR GIZLENIYOR AMA BILGI SILINMIYOR. Bildirim ekranin ne ise
   yaradigini ve neden bos oldugunu soyluyor; dokuz bos baslik ayni seyi
   soylemiyor, yalnizca tekrar ediyor. Durum duzelince kartlar geri geliyor. */
function komutaTekBildirim(baslik, mesaj){
  var ekran = document.querySelector('.screen[data-screen="komuta"]');
  if (!ekran) return;
  /* Kartlar `.screen-body` kabinin ICINDE (panelin standart kabi); ekranin
     DOGRUDAN cocugu degiller. `:scope > .card` yazmak hicbir karti bulmuyordu
     ve bildirim gorunurken kartlar da altta duruyordu. */
  var kap0 = ekran.querySelector('.screen-body') || ekran;
  kap0.querySelectorAll(':scope > .card').forEach(function(k){ k.hidden = true; });
  var kap = ekran.querySelector('.komuta-bildirim');
  if (!kap){
    kap = document.createElement('div');
    kap.className = 'card komuta-bildirim';
    var serit = ekran.querySelector('.oto-serit');
    if (serit && serit.parentNode) serit.parentNode.insertBefore(kap, serit.nextSibling);
    else kap0.appendChild(kap);
  }
  kap.hidden = false;
  kap.innerHTML = '<div class="card-h"><h3>' + esc(baslik) + '</h3></div>'
    + '<div class="muted">' + esc(mesaj) + '</div>';
}

/** Bildirimi kaldirir ve kartlari geri acar. */
function komutaBildirimiKaldir(){
  var ekran = document.querySelector('.screen[data-screen="komuta"]');
  if (!ekran) return;
  var kap = ekran.querySelector('.komuta-bildirim');
  if (kap) kap.remove();
  var govde = ekran.querySelector('.screen-body') || ekran;
  govde.querySelectorAll(':scope > .card').forEach(function(k){ k.hidden = false; });
}

/* Yuzdeyi okunur metne cevirir. `null` "0" DEGIL: olculemeyen oran gosterilmez.
   UYARI: bu ayrim urunun kendisi. Iki kosumdan "%50 basarisizlik" yazmak
     olmayan bir oruntu uydurmaktir; sunucu o yuzden `null` donuyor. */
function komutaOran(deger){
  if (deger === null || deger === undefined) return 'yeterli veri yok';
  return Math.round(deger * 100) + '%';
}

/* CUZDAN: harcama tavani ve durdurma anahtari.
   UYARI 1: TAVAN YOKSA "0" DEGIL "sinir yok" yaziliyor; 0 yazmak "hakkiniz
     bitti" diye okunur.
   UYARI 2: OLCUM KESIN DEGILSE soyleniyor. Fiyat listesi eksikken hesaplanan
     bir toplam, olmayan bir guvence verir. */
function komutaCuzdanCiz(c){
  var govde = document.getElementById('komutaCuzdanGovde');
  var durum = document.getElementById('komutaCuzdanDurum');
  if (!govde) return;
  if (!c) { govde.className = 'muted'; govde.textContent = 'Harcama bilgisi gelmedi.'; return; }

  if (durum) {
    durum.textContent = c.durduruldu ? (c.genelDurdurma ? 'tümü durduruldu' : 'durduruldu') : '';
    durum.className = c.durduruldu ? 'chip bad' : 'muted';
  }

  var satir = function(etiket, blok){
    if (!blok) return '';
    var tavan = blok.tavan === null || blok.tavan === undefined
      ? '<span class="muted">sınır yok</span>'
      : komutaPara(blok.tavan);
    var kalan = blok.kalan === null || blok.kalan === undefined ? '' :
      ' · kalan <strong>' + esc(komutaPara(blok.kalan)) + '</strong>';
    var eksik = blok.olculemeyenCagri
      ? ' <span class="chip">' + blok.olculemeyenCagri + ' çağrı ölçülemedi</span>' : '';
    return '<div class="komuta-satir">' + esc(etiket) + ': <strong>'
      + esc(komutaPara(blok.harcanan) || '0,00 $') + '</strong> / ' + tavan + kalan + eksik + '</div>';
  };

  govde.className = '';
  govde.innerHTML = satir('Bugün', c.gunluk) + satir('Bu ay', c.aylik)
    + (c.durduruldu
      ? '<div class="komuta-satir bad">Otomatik işler durduruldu'
        + (c.gerekce ? ': ' + esc(c.gerekce) : '') + '</div>'
      : '')
    + (c.olcumKesin === false
      ? '<div class="muted">⚠ Bu toplam eksik: bazı çağrıların maliyeti hesaplanamadı.</div>'
      : '');
}

/* PERFORMANS: ne yapildi, ne ise yaradi DEGIL.
   UYARI: sunucu yeterli ornek yoksa oran DONDURMUYOR ve ekran da uydurmuyor. */
function komutaPerfCiz(p){
  var govde = document.getElementById('komutaPerfGovde');
  var pencere = document.getElementById('komutaPerfPencere');
  if (!govde) return;
  if (pencere && p) pencere.textContent = 'son ' + p.pencereGun + ' gün';
  var liste = (p && p.ajanlar) || [];
  if (!liste.length) {
    govde.className = 'muted';
    govde.textContent = 'Bu dönemde otomatik iş çalışmadı.';
    return;
  }
  govde.className = '';
  govde.innerHTML = liste.map(function(a){
    return '<div class="komuta-satir"><strong>' + esc(a.ajanAdi) + '</strong>'
      + ' <span class="muted">' + a.kosum + ' çalışma</span>'
      + ' · başarısız <strong>' + esc(komutaOran(a.basarisizlikOrani)) + '</strong>'
      + ' · eksik <strong>' + esc(komutaOran(a.eksikOrani)) + '</strong>'
      + (a.onerilen ? ' · onay <strong>' + esc(komutaOran(a.kabulOrani)) + '</strong>' : '')
      + (a.olculemeyenMaliyet
          ? ' <span class="chip">' + a.olculemeyenMaliyet + ' çalışmanın maliyeti ölçülemedi</span>' : '')
      + '</div>';
  }).join('') + '<div class="muted">' + esc(p.not || '') + '</div>';
}

/* Son okunan yetenek listesi; calistirma formu bunun uzerinden kuruluyor. */
var komutaYetenekListesi = [];
/* Acik olan yetenegin adi. UYARI: DOM'dan geri okumak yerine burada tutuluyor;
   DOM'a yazip geri okumak, iki gercek kaynagi olmasi demekti. */
var komutaYetenekAcikAd = null;
/* Secili site. UYARI: FORMDAN SORULMUYOR; kullaniciya baska bir kiracinin
   kimligini yazdirmak IDOR yuzeyi acardi (sunucu reddeder ama form hic
   sormamali). Ekran acilisinda `ovSwitch` veriyor. */
var komutaSeciliTenant = null;

/* Sema alanindan form girdisi uretir.
   UYARI: 38 skill icin 38 form ELLE yazilmadi. Alan adi, tip, zorunluluk ve
     sinir zaten SOZLESMEDE var; formu oradan uretmek, sema ile arayuzun ilk
     degisiklikte ayrismasini engelliyor. */
function komutaAlanGirdisi(ad, kural){
  var zorunlu = kural && kural.zorunlu ? ' required' : '';
  var etiket = '<label class="lbl">' + esc(ad) + (kural && kural.zorunlu ? ' *' : '') + '</label>';

  if (kural && Array.isArray(kural.secenekler)) {
    return etiket + '<select data-skill-alan="' + esc(ad) + '"' + zorunlu + '>'
      + kural.secenekler.map(function(s){ return '<option value="' + esc(s) + '">' + esc(s) + '</option>'; }).join('')
      + '</select>';
  }
  if (kural && (kural.tur === 'tamsayi' || kural.tur === 'sayi')) {
    return etiket + '<input type="number" data-skill-alan="' + esc(ad) + '" data-skill-tur="'
      + esc(kural.tur) + '"' + zorunlu + '>';
  }
  if (kural && kural.tur === 'mantik') {
    return etiket + '<input type="checkbox" data-skill-alan="' + esc(ad) + '" data-skill-tur="mantik">';
  }
  /* Uzun metin alanlari icin cok satirli kutu; sinir sozlesmeden. */
  var uzun = kural && kural.enFazla && kural.enFazla > 400;
  return etiket + (uzun
    ? '<textarea rows="4" data-skill-alan="' + esc(ad) + '" maxlength="' + Number(kural.enFazla) + '"' + zorunlu + '></textarea>'
    : '<input type="text" data-skill-alan="' + esc(ad) + '"' + (kural && kural.enFazla ? ' maxlength="' + Number(kural.enFazla) + '"' : '') + zorunlu + '>');
}

/* Calistirma formunu acar.
   UYARI 1: MALIYET ONCE SOYLENIYOR. Bazi yetenekler model cagiriyor ve para
     harciyor; kullanici tiklamadan once bunu bilmeli.
   UYARI 2: HAZIR OLMAYAN YETENEK CALISTIRILAMIYOR ama gizlenmiyor de; sebebi
     yaziliyor. */
function komutaYetenekAc(ad){
  var kap = document.getElementById('komutaYetenekCalistir');
  var s = komutaYetenekListesi.filter(function(x){ return x.ad === ad; })[0];
  if (!kap || !s) return;
  komutaYetenekAcikAd = ad;

  if (!s.uygulandi) {
    kap.hidden = false;
    kap.className = 'muted';
    kap.textContent = 'Bu yetenek henüz hazır değil: ' + (s.eksik || 'sebep bildirilmedi');
    return;
  }

  var sema = s.girdiSemasi || {};
  var alanlar = Object.keys(sema).filter(function(a){ return a !== 'tenantId'; });
  kap.hidden = false;
  kap.className = '';
  kap.innerHTML = '<div class="komuta-satir"><strong>' + esc(s.ad) + '</strong>'
    + ' <span class="muted">' + esc(s.amac) + '</span></div>'
    + (s.maliyetli
        ? '<div class="komuta-satir warn">Bu yetenek yapay zekâ çağrısı yapar ve ücret doğurur.</div>'
        : '')
    + alanlar.map(function(a){ return '<div class="fld">' + komutaAlanGirdisi(a, sema[a]) + '</div>'; }).join('')
    + '<div class="komuta-satir"><button class="btn btn-primary" id="komutaYetenekCalisBtn" type="button">Çalıştır</button>'
    + ' <button class="btn btn-ghost" id="komutaYetenekKapatBtn" type="button">Kapat</button></div>'
    + '<div id="komutaYetenekSonuc" class="muted"></div>';
}

/* Formu okuyup ucu cagirir.
   UYARI: TENANT KIMLIGI FORMDAN DEGIL, SECILI SITEDEN geliyor; kullaniciya
     baska bir kiracinin kimligini yazdirmak IDOR yuzeyi acardi (sunucu zaten
     reddeder ama form onu hic sormamali). */
async function komutaYetenekCalistir(ad, tenantId){
  var s = komutaYetenekListesi.filter(function(x){ return x.ad === ad; })[0];
  var sonucKap = document.getElementById('komutaYetenekSonuc');
  if (!s || !sonucKap) return;

  var sema = s.girdiSemasi || {};
  var govde = {};
  if (sema.tenantId) {
    if (!tenantId) { sonucKap.className = 'muted'; sonucKap.textContent = 'Önce bir site seçin.'; return; }
    govde.tenantId = tenantId;
  }
  document.querySelectorAll('[data-skill-alan]').forEach(function(el){
    var a = el.getAttribute('data-skill-alan');
    var tur = el.getAttribute('data-skill-tur');
    if (tur === 'mantik') { if (el.checked) govde[a] = true; return; }
    var v = (el.value || '').trim();
    if (!v) return;
    govde[a] = (tur === 'tamsayi' || tur === 'sayi') ? Number(v) : v;
  });

  if (s.maliyetli && !confirm('Bu yetenek yapay zekâ çağrısı yapar ve ücret doğurur. Çalıştırılsın mı?')) return;

  sonucKap.className = 'muted';
  sonucKap.textContent = 'Çalışıyor…';
  try {
    var y = await api('/api/v1/skills/' + encodeURIComponent(ad) + '/calistir', { method: 'POST', body: govde });
    sonucKap.className = '';
    sonucKap.textContent = '';
    /* UYARI: SONUC HAM JSON OLARAK GOSTERILIYOR ve `textContent` ile basiliyor.
       Bir yetenegin ciktisi model uretimi olabilir; `innerHTML` ile basmak onu
       calisan HTML'e cevirirdi. */
    var pre = document.createElement('pre');
    pre.className = 'skill-sonuc';
    pre.textContent = JSON.stringify(y.sonuc, null, 2);
    sonucKap.appendChild(pre);
  } catch (e) {
    sonucKap.className = 'muted';
    /* UYARI: HAZIR OLMAYAN YETENEK (501) HATA GIBI GOSTERILMIYOR; sunucu sebebi
       zaten yaziyor. */
    sonucKap.textContent = (e && e.message) ? e.message : 'Yetenek çalıştırılamadı.';
  }
}

/* YETENEKLER: hazir olmayanlar GIZLENMIYOR.
   UYARI: katalogda adi gecen ama calismayan bir yetenegi gizlemek, urunun ne
     yapip ne yapamadigini gorunmez kilar. Sebebi de yaziliyor. */
function komutaYetenekCiz(y){
  var govde = document.getElementById('komutaYetenekGovde');
  var sayi = document.getElementById('komutaYetenekSayi');
  if (!govde) return;
  if (!y || !y.skiller) { govde.className = 'muted'; govde.textContent = 'Yetenek listesi gelmedi.'; return; }
  komutaYetenekListesi = y.skiller;
  if (sayi) sayi.textContent = y.ozet.uygulanan + ' / ' + y.ozet.toplam + ' hazır';

  var hazir = y.skiller.filter(function(s){ return s.uygulandi; });
  var bekleyen = y.skiller.filter(function(s){ return !s.uygulandi; });
  govde.className = '';
  govde.innerHTML =
    '<div class="komuta-satir"><strong>Hazır:</strong> '
      + hazir.map(function(s){
          return '<button type="button" class="chip ok" data-skill-ac="' + esc(s.ad) + '">' + esc(s.ad) + '</button>';
        }).join(' ')
    + '</div>'
    + (bekleyen.length
      ? '<div class="komuta-satir"><strong>Henüz hazır değil:</strong> '
        + bekleyen.map(function(s){
            return '<button type="button" class="chip" data-skill-ac="' + esc(s.ad)
              + '" title="' + esc(s.eksik || '') + '">' + esc(s.ad) + '</button>';
          }).join(' ')
        + '<div class="muted">Üzerine gelince neyin eksik olduğunu görürsünüz.</div></div>'
      : '');
}

async function komutaYukle(tenantId){
  /* UYARI: SITE KIMLIGI CAGIRANDAN. Panelde secili kiraci `selectedTenantId`
     degiskeninde ve `ovSwitch` onu zaten biliyor. */
  komutaSeciliTenant = tenantId || komutaSeciliTenant || null;
  try {
    /* UYARI: DORT AYRI UC, TEK EKRAN. Biri duserse digerleri cizilmeye devam
       ediyor; tek bir `Promise.all` hepsini birden karartirdi ve kullanici
       calisan kisimlari da goremezdi. */
    const [ozet, cuzdan, perf, yetenek] = await Promise.all([
      api('/api/v1/agents/ozet'),
      api('/api/v1/agents/cuzdan').catch(function(){ return null; }),
      api('/api/v1/agents/performans').catch(function(){ return null; }),
      api('/api/v1/skills').catch(function(){ return null; }),
    ]);
    komutaBildirimiKaldir();
    komutaCiz(ozet);
    komutaCuzdanCiz(cuzdan && cuzdan.cuzdan);
    komutaPerfCiz(perf);
    komutaYetenekCiz(yetenek);
  } catch (e) {
    var kod = e && e.code;
    if (kod === 'WORKSPACE_REQUIRED') {
      komutaTekBildirim(
        'Bu hesap bir çalışma alanına bağlı değil',
        'Komuta Merkezi bir çalışma alanına (ekip) bağlı çalışır: onay kuyruğu, '
        + 'harcama sınırı ve otomatik işler o alana aittir. Alan bağlanınca bu '
        + 'ekrandaki kartlar dolar.',
      );
    } else {
      komutaHata('Bilgiler yüklenemedi. Sayfayı yenileyip tekrar deneyin.');
    }
  }
}

/* ARIZA TARAMASI: sonucu SUNUCUNUN URETTIGI duzen tarifiyle cizer.
   UYARI 1: Cizim `uretkenCiz` ile yapiliyor (panel/08d-uretken.js), yani bu
     kartin icerigi elle yazilmis HTML degil, sunucudan gelen ve SUNUCUDA
     dogrulanmis bir bilesen agaci. Boylece yeni bir bulgu turu eklendiginde
     panel dosyasina dokunmak gerekmiyor.
   UYARI 2: Tarama onay kuyruguna satir YAZIYOR, o yuzden POST ve kullanici
     tiklamasiyla; ekran acilisinda kendiliginden calismiyor.
   UYARI 3: YUKLENIYOR / HATA / BOS ayri yaziliyor; veri gelmeden "sorun yok"
     yazmak, gelmeyen veriyi "temiz" diye okutur. */
async function ozOnarimTara(){
  var kart = document.getElementById('komutaOnarimGovde');
  var btn = document.getElementById('komutaOnarimBtn');
  if (!kart) return;
  if (btn) { btn.disabled = true; btn.textContent = 'Taranıyor…'; }
  kart.textContent = 'Taranıyor…';
  try {
    var y = await api('/api/v1/agents/oz-onarim/tara', { method: 'POST' });
    kart.classList.remove('muted');
    uretkenCiz(kart, y.gorunum, { atilan: y.gorunumAtilan, kirpildi: y.gorunumKirpildi });
    /* Yeni oneri acildiysa onay listesi bayatladi; tek cagriyla tazeleniyor. */
    if (y.acilanOneri && y.acilanOneri.length) komutaYukle();
  } catch (e) {
    kart.classList.add('muted');
    kart.textContent = (e && e.code === 'WORKSPACE_REQUIRED')
      ? 'Bu hesap henüz bir ekibe bağlı değil.'
      : 'Tarama yapılamadı. Biraz sonra tekrar deneyin.';
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = 'Şimdi tara'; }
  }
}

/* Onay/ret tiklamalari.
   UYARI: DELEGASYON kullaniliyor, kart basina dinleyici DEGIL. Liste her
     yenilemede yeniden ciziliyor; kart basina baglanan dinleyiciler her
     cizimde birikip ayni istegi birden fazla gonderirdi. */
/* ⚠️⚠️ SECICI `.screen` SINIFINI TASIMAK ZORUNDA (09-06 duzeltmesi).
   `data-screen="X"` panelde DORT yerde geciyor: ust gezinme, cekmece, alt
   cubuk ve ekran bolumunun kendisi. Belge sirasinda nav baglantisi ONCE
   geldigi icin `document.querySelector('[data-screen="X"]')` bir `<a>`
   donduruyordu ve dinleyici EKRANA DEGIL, MENU BAGLANTISINA takiliyordu.
   Sonuc: ekran aciliyor, listeler doluyor, ama HICBIR DUGME CALISMIYOR ve
   hicbir yerde hata da gorunmuyor.
   ⚠️ Bu, "kod pakette var ≠ kod cagriliyor" dersinin ucuncu bicimi: dinleyici
      takiliyor ama yanlis dugume. Nobetci artik gercek sablonu ayristirip ilk
      eslesmenin `<section>` oldugunu olcuyor; "cagriliyor mu" yetmiyor. */
function komutaDinleyicileriTak(){
  const kap = document.querySelector('.screen[data-screen="komuta"]');
  if (!kap || kap.__komutaBagli) return;
  kap.__komutaBagli = true;
  kap.addEventListener('click', async function(ev){
    if (ev.target.closest('#komutaOnarimBtn')) { ev.preventDefault(); ozOnarimTara(); return; }

    var acBtn = ev.target.closest('[data-skill-ac]');
    if (acBtn) { ev.preventDefault(); komutaYetenekAc(acBtn.getAttribute('data-skill-ac')); return; }
    if (ev.target.closest('#komutaYetenekKapatBtn')) {
      ev.preventDefault();
      var k = document.getElementById('komutaYetenekCalistir');
      if (k) { k.hidden = true; k.innerHTML = ''; }
      komutaYetenekAcikAd = null;
      return;
    }
    if (ev.target.closest('#komutaYetenekCalisBtn')) {
      ev.preventDefault();
      if (komutaYetenekAcikAd) komutaYetenekCalistir(komutaYetenekAcikAd, komutaSeciliTenant);
      return;
    }
    const onaylaBtn = ev.target.closest('[data-komuta-onayla]');
    const reddetBtn = ev.target.closest('[data-komuta-reddet]');
    if (!onaylaBtn && !reddetBtn) return;
    ev.preventDefault();
    const btn = onaylaBtn || reddetBtn;
    const id = btn.getAttribute(onaylaBtn ? 'data-komuta-onayla' : 'data-komuta-reddet');
    if (!id) return;

    /* UYARI: BUTON ANINDA KILITLENIYOR. Onay tek kullanimlik; cift tiklama
       ikinci istegi gonderir ve kullanici "onay kullanilmis" hatasi gorurdu. */
    const kardesler = btn.parentElement ? btn.parentElement.querySelectorAll('button') : [btn];
    kardesler.forEach(function(b){ b.disabled = true; });

    /* UYARI: RET SEBEBI BU EKRANDA SORULMUYOR. Tarayicinin engelleyici
       giris kutusu hem kotu bir deneyim hem de sayfayi kilitliyor; sunucu
       sebebi zaten istege bagli tutuyor. Sebep gerektiginde ayri bir yuzeyle
       eklenecek, yarim bir cozum simdi konmuyor. */
    try {
      await api('/api/v1/agents/onaylar/' + encodeURIComponent(id) + (onaylaBtn ? '/onayla' : '/reddet'), {
        method: 'POST',
        body: {},
      });
      toast(onaylaBtn ? 'Onaylandı.' : 'Reddedildi.');
      await komutaYukle();
    } catch (e) {
      kardesler.forEach(function(b){ b.disabled = false; });
      toast('İşlem tamamlanamadı. Sayfayı yenileyip tekrar deneyin.');
    }
  });
}
