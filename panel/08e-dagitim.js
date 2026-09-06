/* ═══════════ PANEL KAYNAGI · DAGITIM EKRANI ═══════════
   Kiraci duzeyindeki dort seyi tek ekranda toplar: icerik takvimi, sosyal
   gonderi taslaklari, kampanyalar (UGC + influencer) ve baglanti katalogu.

   NEDEN TEK EKRAN (uyari 1): dordu icin dort ayri ekran acmak nav'i sisirir ve
     hicbiri tek basina bir ekrani doldurmaz. Ayrica dordu de AYNI soruyu
     cevapliyor: "disariya ne cikacak, ne zaman, hangi kanaldan".

   UYARI 2: BU EKRANDAN HICBIR SEY YAYINLANMIYOR. Sosyal gonderiler taslak;
     Reddit ve Hacker News'e KALICI olarak elle paylasiliyor, X ve LinkedIn ise
     baglanti olmadigi icin bugun elle. UGC tarafinda video saglayicisi
     secilmedi. Influencer tarafi kimseye ulasmiyor, sozlesme ve odeme yapmiyor.
     Ekran bunlari SAKLAMIYOR, her kartta yaziyor.

   UYARI 3: "HAZIR DEGIL" ile "BOS" AYRI. Planlanan bir entegrasyon "aktif"
     gibi gosterilmiyor ve neyin eksik oldugu yaziliyor.

   UYARI 4: GORUNUR METINDE JARGON YOK (test/gorunen-dil-sade.test.js).

   DOSYA ADI NEDEN "08e": parcalar tek kuresel kapsami paylasiyor ve
     `09-yonlendirme.js` EN SONDA kalmak zorunda; klasorun alfabetik sirasi ile
     server.js -> PANEL_PARCALARI ve scripts/build-js.mjs -> HEDEFLER listeleri
     BIREBIR ayni olmali (nobetci: test/panel-parca-butunlugu.test.js). */

function dagitimScreenHtml(){
  return `<section class="screen yogun" data-screen="dagitim" style="display:none">
    <section class="hero"><div class="greet">
      <div style="display:flex;align-items:center;gap:14px">
        <button class="backbtn" data-screen="overview" aria-label="Geri dön"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M19 12H5M11 18l-6-6 6-6"/></svg></button>
        <div><h1>Dağıtım</h1><div class="sub">Takvim, gönderi taslakları, kampanyalar ve bağlantılar</div></div>
      </div>
    </div></section>

    <!-- Kartlar panelin STANDART kabinda: screen-body (1600px tavan + 26px yan
         dolgu). Bu dort ekran onu kullanmiyordu ve kartlar pencerenin tamamini
         kaplayip iki yandan kenara dayaniyordu; panelin geri kalani boyle degil.
         UYARI: bu yoruma TERS TIRNAK koyma. Sablon bir template literal ve ters
         tirnak dizeyi ORADA kapatiyor; tam bu hata yapildi ve ekran hic
         yuklenmedi (ReferenceError: body is not defined). -->
    <div class="screen-body">
    ${otonomSeridi('dagitim')}

    <div class="card" id="dagTakvim">
      <div class="card-h"><h3>İçerik takvimi</h3><span class="muted" id="dagTakvimOzet"></span></div>
      <div id="dagTakvimGovde" class="muted">Yükleniyor…</div>
    </div>

    <div class="card" id="dagSosyal">
      <div class="card-h"><h3>Gönderi taslakları</h3><span class="muted" id="dagSosyalSayi"></span></div>
      <div id="dagSosyalGovde" class="muted">Yükleniyor…</div>
    </div>

    <div class="card" id="dagKampanya">
      <div class="card-h"><h3>Kampanyalar</h3><span class="muted" id="dagKampanyaSayi"></span></div>
      <div id="dagKampanyaGovde" class="muted">Yükleniyor…</div>
    </div>

    <div class="card" id="dagDuzeltme">
      <div class="card-h"><h3>Sayfa düzeltmeleri</h3><span class="muted" id="dagDuzeltmeOzet"></span></div>
      <div id="dagDuzeltmeGovde" class="muted">Yükleniyor…</div>
    </div>

    <div class="card" id="dagBaglanti">
      <div class="card-h"><h3>Bağlantılar</h3><span class="muted" id="dagBaglantiSayi"></span></div>
      <div id="dagBaglantiGovde" class="muted">Yükleniyor…</div>
    </div>
    </div>
  </section>`;
}

/* Takvim durumunun GORUNUR karsiligi.
   UYARI: "Teslim edildi" ile "Canli dogrulandi" AYRI. Ikisini tek kelimeye
     indirmek, olmayan bir kesinlik verirdi. */
var DAG_TAKVIM_ETIKET = {
  TASLAK: 'Taslak',
  ONAYLI: 'Onaylı',
  ZAMANLANDI: 'Zamanlandı',
  TESLIM_EDILDI: 'Gönderildi',
  CANLI_DOGRULANDI: 'Sitede doğrulandı',
  BASARISIZ: 'Başarısız',
};
var DAG_TAKVIM_SINIF = {
  CANLI_DOGRULANDI: 'ok', TESLIM_EDILDI: 'ok', BASARISIZ: 'bad', ZAMANLANDI: 'warn',
};

function dagTakvimCiz(t){
  var govde = document.getElementById('dagTakvimGovde');
  var ozet = document.getElementById('dagTakvimOzet');
  if (!govde) return;
  if (!t) { govde.className = 'muted'; govde.textContent = 'Takvim gelmedi.'; return; }

  if (ozet && t.ozet) {
    ozet.textContent = t.ozet.zamanlanan + ' zamanlı · ' + t.ozet.canliDogrulanan + ' doğrulanmış';
  }

  var gun = function(g){
    return '<div class="komuta-satir"><strong>' + esc(g.gun) + '</strong> '
      + g.ogeler.map(function(o){
          var s = DAG_TAKVIM_SINIF[o.durum] || '';
          return '<span class="chip ' + s + '">' + esc(DAG_TAKVIM_ETIKET[o.durum] || o.durum)
            + (o.baslik ? ': ' + esc(o.baslik) : '') + '</span>';
        }).join(' ')
      + '</div>';
  };

  var parcalar = (t.gunler || []).map(gun);
  /* TARIHSIZLER GIZLENMIYOR: "takvimde gorunmuyor" ile "yok" ayri seyler ve
     kullanici planlanmayi bekleyen isi gormeli. */
  if ((t.tarihsiz || []).length) {
    parcalar.push('<div class="komuta-satir"><strong>Tarihi verilmemiş</strong> '
      + t.tarihsiz.map(function(o){
          return '<span class="chip">' + esc(DAG_TAKVIM_ETIKET[o.durum] || o.durum)
            + (o.baslik ? ': ' + esc(o.baslik) : '') + '</span>';
        }).join(' ')
      + '<div class="muted">Bunlara gün atanmadı; atanmadan takvimde yer almazlar.</div></div>');
  }

  if (!parcalar.length) {
    govde.className = 'muted';
    govde.textContent = 'Planlanmış ya da yayınlanmış bir şey yok.';
    return;
  }
  govde.className = '';
  govde.innerHTML = parcalar.join('');
}

var DAG_SOSYAL_ETIKET = {
  TASLAK: 'Taslak', INCELEME_BEKLIYOR: 'İnceleniyor', ONAYLI: 'Onaylı',
  ELLE_YAYINLANDI: 'Siz paylaştınız', REDDEDILDI: 'Reddedildi',
};

function dagSosyalCiz(s){
  var govde = document.getElementById('dagSosyalGovde');
  var sayi = document.getElementById('dagSosyalSayi');
  if (!govde) return;
  if (!s) { govde.className = 'muted'; govde.textContent = 'Gönderi bilgisi gelmedi.'; return; }
  if (sayi) sayi.textContent = (s.gonderiler || []).length ? String(s.gonderiler.length) : '';

  /* PLATFORM DURUMU: neden gonderemedigimiz YAZILIYOR. Sessiz bir "kapali",
     kullaniciya ariza gibi gorunur. */
  var platformlar = (s.platformlar || []).map(function(p){
    return '<div class="komuta-satir"><strong>' + esc(p.etiket) + '</strong> '
      + '<span class="chip">' + (p.yayinlanabilir ? 'bağlı' : 'siz paylaşıyorsunuz') + '</span>'
      + (p.neden ? ' <span class="muted">' + esc(p.neden) + '</span>' : '')
      + '</div>';
  }).join('');

  var liste = (s.gonderiler || []).length
    ? s.gonderiler.map(function(g){
        return '<div class="komuta-satir">'
          + '<span class="chip">' + esc(g.platform) + '</span> '
          + esc(g.baslik || g.hedef || 'Taslak')
          + ' <span class="chip ' + (g.durum === 'ELLE_YAYINLANDI' ? 'ok' : '') + '">'
          + esc(DAG_SOSYAL_ETIKET[g.durum] || g.durum) + '</span>'
          + (g.kuralGecti === false
              ? ' <span class="chip bad">' + g.engelSayisi + ' kural sorunu</span>' : '')
          + '</div>';
      }).join('')
    : '<div class="muted">Henüz gönderi taslağı yok.</div>';

  govde.className = '';
  govde.innerHTML = platformlar + liste;
}

function dagKampanyaCiz(ugc, inf){
  var govde = document.getElementById('dagKampanyaGovde');
  var sayi = document.getElementById('dagKampanyaSayi');
  if (!govde) return;

  var parcalar = [];

  /* UGC: video URETILMIYOR ve bu saklanmiyor. */
  if (ugc) {
    parcalar.push('<div class="komuta-satir"><strong>Kısa video</strong> '
      + '<span class="chip">' + (ugc.gercekSaglayiciVar ? 'sağlayıcı bağlı' : 'yalnız üretim tarifi') + '</span>'
      + (ugc.not ? '<div class="muted">' + esc(ugc.not) + '</div>' : '')
      + ((ugc.istekler || []).length
          ? ugc.istekler.map(function(i){
              return '<div class="komuta-satir">' + esc(i.oran) + ' · ' + i.sureSn + ' sn'
                + ' <span class="chip">' + esc(i.durum) + '</span>'
                + (i.gercekVideo ? '' : ' <span class="muted">dosya üretilmedi</span>') + '</div>';
            }).join('')
          : '<div class="muted">Video isteği yok.</div>')
      + '</div>');
  }

  /* INFLUENCER: TAKIP MODU oldugu yaziliyor. */
  if (inf) {
    parcalar.push('<div class="komuta-satir"><strong>İş birlikleri</strong>'
      + (inf.not ? '<div class="muted">' + esc(inf.not) + '</div>' : '')
      + ((inf.kampanyalar || []).length
          ? inf.kampanyalar.map(function(k){
              return '<div class="komuta-satir">' + esc(k.ad)
                + ' <span class="chip">' + esc(k.durum) + '</span>'
                + ' <span class="muted">' + k.creatorSayisi + ' kişi</span>'
                + (k.reklamAciklamasi ? '' : ' <span class="chip warn">reklam açıklaması yazılmadı</span>')
                + '</div>';
            }).join('')
          : '<div class="muted">Kampanya yok.</div>')
      + '</div>');
  }

  if (sayi) sayi.textContent = String(((ugc && ugc.istekler) || []).length + ((inf && inf.kampanyalar) || []).length);
  govde.className = parcalar.length ? '' : 'muted';
  govde.innerHTML = parcalar.length ? parcalar.join('') : 'Kampanya bilgisi gelmedi.';
}

/* BAGLANTILAR: "hazir" ile "planlanan" AYNI RENKTE DEGIL ve planlanan olanda
   NEYIN eksik oldugu yaziyor. "Yakinda" bilgi vermez. */
/* SAYFA DUZELTMELERI: sunucunun URETTIGI duzen tarifiyle ciziliyor.
   UYARI 1: Cizim `uretkenCiz` ile (panel/08d-uretken.js), yani bu kartin
     icerigi elle yazilmis HTML degil, sunucuda DOGRULANMIS bir bilesen agaci.
     Yeni bir olcum turu eklendiginde panel dosyasina dokunmak gerekmiyor.
     Ayni kalip `panel/08b-komuta.js` ariza taramasi kartinda da kullaniliyor.
   UYARI 2: YUKLENIYOR / HATA / BOS ayri yaziliyor. Veri gelmeden "duzeltme
     yok" yazmak, gelmeyen veriyi "temiz" diye okutur; bu urunde en pahali
     hata sinifi bu.
   UYARI 3: Ozet satiri "uygulandi" ile "canli dogrulandi" sayilarini AYRI
     gosteriyor. Ikisini toplamak, canlida hic olculmemis bir yazimi olculmus
     gibi sunmak olurdu. */
function dagDuzeltmeCiz(d){
  var govde = document.getElementById('dagDuzeltmeGovde');
  var ozet = document.getElementById('dagDuzeltmeOzet');
  if (!govde) return;
  if (ozet) ozet.textContent = '';

  if (!d) {
    govde.className = 'muted';
    govde.textContent = 'Düzeltme kaydı okunamadı. Sayfayı yenileyip tekrar deneyin.';
    return;
  }
  govde.className = '';
  uretkenCiz(govde, d.gorunum, { atilan: d.gorunumAtilan, kirpildi: d.gorunumKirpildi });

  if (ozet && d.ozet) {
    var u = d.ozet.durumlar && d.ozet.durumlar.UYGULANDI ? d.ozet.durumlar.UYGULANDI : 0;
    var v = d.ozet.durumlar && d.ozet.durumlar.DOGRULANDI ? d.ozet.durumlar.DOGRULANDI : 0;
    ozet.textContent = d.ozet.toplam
      ? (u + ' uygulandı · ' + v + ' sitede doğrulandı')
      : '';
  }
}

function dagBaglantiCiz(k){
  var govde = document.getElementById('dagBaglantiGovde');
  var sayi = document.getElementById('dagBaglantiSayi');
  if (!govde) return;
  if (!k) { govde.className = 'muted'; govde.textContent = 'Bağlantı listesi gelmedi.'; return; }
  if (sayi) sayi.textContent = k.ozet.mevcut + ' hazır · ' + k.ozet.planlanan + ' planlanan';

  govde.className = '';
  govde.innerHTML =
    '<div class="komuta-satir"><strong>Hazır:</strong> '
      + (k.mevcut || []).map(function(m){
          return '<span class="chip ok">' + esc(m.etiket) + '</span>';
        }).join(' ')
    + '</div>'
    + '<div class="komuta-satir"><strong>Planlanan:</strong> '
      + (k.planlanan || []).map(function(p){
          return '<span class="chip" title="' + esc(p.eksik) + '">' + esc(p.etiket) + '</span>';
        }).join(' ')
      + '<div class="muted">Üzerine gelince neyin eksik olduğunu görürsünüz.</div>'
    + '</div>';
}

/* Ekrani doldurur.
   UYARI: BES AYRI UC, TEK EKRAN. Biri duserse digerleri ciziliyor; tek bir
     `Promise.all` hepsini birden karartirdi. */
async function dagitimYukle(tenantId){
  /* UYARI: KIRACI KIMLIGI CAGIRANDAN GELIYOR. Panelde secili kiraci
     `selectedTenantId` degiskeninde ve `ovSwitch` onu zaten biliyor; burada
     yeniden okumaya calismak, iki ayri gercek kaynagi olmasi demekti. */
  var tid = tenantId || null;
  if (!tid) {
    var g = document.getElementById('dagTakvimGovde');
    if (g) { g.className = 'muted'; g.textContent = 'Önce bir site seçin.'; }
    return;
  }
  var yol = function(p){ return '/api/v1/' + p.replace('{t}', encodeURIComponent(tid)); };
  var sessiz = function(){ return null; };

  const [takvim, sosyal, ugc, inf, katalog, duzeltme] = await Promise.all([
    api(yol('studio/{t}/takvim')).catch(sessiz),
    api(yol('social/{t}')).catch(sessiz),
    api(yol('campaigns/{t}/ugc')).catch(sessiz),
    api(yol('campaigns/{t}/influencer')).catch(sessiz),
    api(yol('studio/{t}/entegrasyonlar')).catch(sessiz),
    api(yol('kod-degisikligi/{t}/gorunum')).catch(sessiz),
  ]);

  dagTakvimCiz(takvim);
  dagSosyalCiz(sosyal);
  dagKampanyaCiz(ugc, inf);
  dagBaglantiCiz(katalog);
  dagDuzeltmeCiz(duzeltme);
}
