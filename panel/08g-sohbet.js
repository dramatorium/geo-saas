/* ═══════════ PANEL KAYNAGI · SOHBET EKRANI ═══════════
   Soruyu yaziyorsun, cevap OLCULMUS veriden geliyor.

   UYARI 1 (ASIL OLAN): BU DOSYADA `innerHTML` YOK ve OLMAYACAK.
     Cevap alani `document.createElement` + `textContent` ile ciziliyor.
     Sebep mimari: bu yuzeyin girdisi kullanicinin yazdigi serbest metin ve
     cevabin bir kismi sunucudan gelen cumleler. Ileride bir model esleyici
     takilirsa (bugun takili DEGIL) o zincire model ciktisi da girer;
     `innerHTML` onu dogrudan calisan HTML'e cevirirdi. `textContent` ile bir
     metin ne kadar kotu niyetli olursa olsun METIN kalir. Ayni karar
     08d-uretken.js dosyasinda da verildi ve nobetcisi var.
     Ekran KABUGU (asagidaki sablon) bizim yazdigimiz sabit HTML; oraya hicbir
     zaman veri gomulmuyor.

   UYARI 2: SOHBET SERBEST BIR MODEL SOHBETI DEGIL. Soru kapali bir konu
     listesinden birine eslenir ve cevabin tamami veritabanindan gelir. Hicbir
     sayi modelden gelmez. Eslenemeyen soruya cevap URETILMEZ: "bunu
     olcmuyorum" der ve neyi olctugunu listeler.

   UYARI 3: DORT DURUM AYRI YAZILIYOR ve karistirilmiyor:
     - YUKLENIYOR : istek gitti, cevap gelmedi
     - HATA       : istek dustu (sebebi ayri yaziliyor)
     - BOS        : cevap geldi ama o konuda kayit yok
     - EKSIK      : cevap geldi ama bir kismi olculemedi
     Veri gelmeden "kayit yok" yazmak, gelmeyen veriyi "yok" diye okutur; bu
     depoda olculmus bir hata sinifi.

   UYARI 4: "NEYI OLCUYORUM" LISTESI SUNUCUDAN GELIYOR, burada elle yazili
     DEGIL. Iki liste olsaydi biri digerinden bagimsiz bayatlar ve kullanici
     ekranda gordugu ama sunucunun tanimadigi bir konuyu sorardi.

   UYARI 5: GORUNUR METINDE JARGON YOK (test/gorunen-dil-sade.test.js).

   DOSYA ADI NEDEN "08g": parcalar tek kuresel kapsami paylasiyor ve
     `09-yonlendirme.js` EN SONDA kalmak zorunda; klasorun alfabetik sirasi ile
     server.js -> PANEL_PARCALARI ve scripts/build-js.mjs -> HEDEFLER listeleri
     BIREBIR ayni olmali (nobetci: test/panel-parca-butunlugu.test.js). */

/* Ekranin secili sitesi: takvim sorusu siteye bagli. */
var sohbetSeciliTenant = null;
/* Konu listesi bir kez cekiliyor; sabit bir sozluk, her soruda tazelemek
   gereksiz istek olurdu. */
var sohbetKonulari = null;

function sohbetScreenHtml(){
  return `<section class="screen yogun" data-screen="sohbet" style="display:none">
    <section class="hero"><div class="greet">
      <div style="display:flex;align-items:center;gap:14px">
        <button class="backbtn" data-screen="overview" aria-label="Geri dön"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M19 12H5M11 18l-6-6 6-6"/></svg></button>
        <div><h1>Sohbet</h1><div class="sub">Sorunu yaz, cevap ölçülmüş veriden gelsin</div></div>
      </div>
    </div></section>

    <!-- Kartlar panelin STANDART kabinda: screen-body (1600px tavan + 26px yan
         dolgu). Bu dort ekran onu kullanmiyordu ve kartlar pencerenin tamamini
         kaplayip iki yandan kenara dayaniyordu; panelin geri kalani boyle degil.
         UYARI: bu yoruma TERS TIRNAK koyma. Sablon bir template literal ve ters
         tirnak dizeyi ORADA kapatiyor; tam bu hata yapildi ve ekran hic
         yuklenmedi (ReferenceError: body is not defined). -->
    <div class="screen-body">
    ${otonomSeridi('sohbet')}

    <div class="card" id="sohbetSorKart">
      <div class="card-h"><h3>Soru sor</h3><span class="muted" id="sohbetDurum"></span></div>
      <label class="muted" for="sohbetSoru">Sorunu kendi cümlelerinle yazabilirsin.</label>
      <textarea class="field" id="sohbetSoru" rows="3" maxlength="500" placeholder="Örnek: Onay bekleyen iş var mı?"></textarea>
      <div style="display:flex;gap:8px;margin-top:10px;align-items:center">
        <button class="btn btn-ink" id="sohbetSorBtn" type="button">Sor</button>
        <span class="muted" id="sohbetIpucu">Cevaplarda hiçbir sayı tahmin edilmez.</span>
      </div>
    </div>

    <div class="card" id="sohbetCevapKart">
      <div class="card-h"><h3>Cevap</h3><span class="muted" id="sohbetKonuEtiket"></span></div>
      <div id="sohbetCevap" class="muted">Henüz bir soru sormadın.</div>
    </div>

    <div class="card" id="sohbetKonuKart">
      <div class="card-h"><h3>Neyi ölçüyorum</h3><span class="muted" id="sohbetKonuSayi"></span></div>
      <div id="sohbetKonular" class="muted">Yükleniyor…</div>
    </div>
    </div>
  </section>`;
}

/* ——— cizim yardimcilari (hepsi textContent) ——— */

function shMetin(etiket, sinif, deger){
  var el = document.createElement(etiket);
  if (sinif) el.className = sinif;
  /* textContent: bu satir dosyanin varlik sebebi. */
  el.textContent = String(deger == null ? '' : deger);
  return el;
}

function shSatir(deger){ return shMetin('div', 'komuta-satir', deger); }

/* Mikro-dolari okunur paraya cevirir.
   UYARI: `null` "0" DEGIL. Fiyat listesi girilmemisse toplam hesaplanamaz ve
     ekran bunu acikca soyluyor; 0 yazmak "bedavaya calisti" yalanini uretirdi.
     Ayni donusum komuta ekraninda da var; ikisi ayni cumleyi kurmali. */
function shPara(mikroUsd){
  if (mikroUsd === null || mikroUsd === undefined) return null;
  var usd = mikroUsd / 1000000;
  if (usd > 0 && usd < 0.01) return '0,01 $ altı';
  return usd.toFixed(2).replace('.', ',') + ' $';
}

function shTarih(deger){
  if (!deger) return '';
  try { return new Date(deger).toLocaleString('tr-TR', { dateStyle: 'short', timeStyle: 'short' }); }
  catch (e) { return ''; }
}

/* Kosum durumunun GORUNUR karsiligi.
   UYARI: "Tamamlandi" ile "Eksik tamamlandi" AYRI. Eksik olani yesil
     gostermek, tavani ve sinirlari anlamsiz kilardi. */
function shDurumMetni(d){
  if (d === 'COMPLETED') return 'Tamamlandı';
  if (d === 'DEGRADED') return 'Eksik tamamlandı';
  if (d === 'FAILED') return 'Başarısız';
  if (d === 'RUNNING') return 'Çalışıyor';
  return 'Bekliyor';
}

/* Bir harcama penceresini cumleye cevirir.
   UYARI: `mikroUsd === null` = HIC OLCULEMEDI. Sunucu bunu bilerek null
     birakiyor (hic cagri yoksa 0 doner, cagri var ama fiyati bilinmiyorsa
     null). Burada 0 yazmak sunucunun dururlugunu ekranda bozmak olurdu. */
function shHarcamaCumlesi(etiket, h){
  if (!h) return etiket + ': ölçülemedi.';
  if (h.cagri === 0) return etiket + ': hiç yapay zekâ çağrısı yapılmadı.';
  if (h.mikroUsd === null) {
    return etiket + ': ' + h.cagri + ' çağrı yapıldı ama tutar hesaplanamadı (fiyat listesi girilmemiş).';
  }
  var para = shPara(h.mikroUsd);
  return etiket + ': ' + (h.enAz ? 'en az ' : '') + para + ' · ' + h.cagri + ' çağrı';
}

/* ——— konuya gore cevap govdesi ———
   UYARI: HER KONU KENDI BOS DURUMUNU YAZIYOR. Tek bir "veri yok" cumlesi,
     "hic onay yok" ile "takvim bos" arasindaki farki siler. */
function shCevapGovdesi(kap, niyet, veri){
  if (niyet === 'bekleyenOnaylar'){
    if (!veri.sayi){ kap.appendChild(shMetin('p', 'muted', 'Senden karar bekleyen iş yok.')); return; }
    kap.appendChild(shSatir(veri.sayi + ' iş karar bekliyor.'));
    veri.isler.forEach(function(i){
      var s = shSatir(i.ozet || i.ajanAdi);
      /* Tahmini maliyet burada da yazilmiyor; gerekce komuta ekraninin
         `komutaOnayKarti` fonksiyonunda. Iki yuzey ayni veriyi gosteriyor,
         birini birakmak tutarsizlik olurdu. */
      s.appendChild(shMetin('div', 'muted', 'Geçerlilik bitişi: ' + shTarih(i.sonKullanma)));
      if (i.riskNotu) s.appendChild(shMetin('div', 'muted', 'Dikkat: ' + i.riskNotu));
      kap.appendChild(s);
    });
    return;
  }

  if (niyet === 'planliIsler'){
    if (!veri.sayi){ kap.appendChild(shMetin('p', 'muted', 'Sırasını bekleyen iş yok.')); return; }
    kap.appendChild(shSatir(veri.sayi + ' iş sırasını bekliyor.'));
    veri.isler.forEach(function(i){
      var s = shSatir(i.ozet || i.ajanAdi);
      s.appendChild(shMetin('div', 'muted', 'Çalışma zamanı: ' + shTarih(i.planlananAn)));
      kap.appendChild(s);
    });
    return;
  }

  if (niyet === 'harcama'){
    kap.appendChild(shSatir(shHarcamaCumlesi('Bugün', veri.bugun)));
    kap.appendChild(shSatir(shHarcamaCumlesi('Bu ay', veri.buAy)));
    if (!veri.sinir){
      kap.appendChild(shMetin('div', 'muted', 'Harcama sınırı bilgisi bu cevapta yok.'));
      return;
    }
    if (veri.sinir.durduruldu){
      kap.appendChild(shSatir('Otomatik harcama şu an durdurulmuş.'
        + (veri.sinir.gerekce ? ' Gerekçe: ' + veri.sinir.gerekce : '')));
    }
    /* UYARI: TAVAN `null` ise "sinir yok" yaziliyor, 0 DEGIL. 0 "hakkin bitti"
       diye okunur ve kullanici calisan bir otomasyonu kapatir. */
    kap.appendChild(shSatir('Günlük sınır: '
      + (veri.sinir.gunlukTavanMikroUsd === null ? 'sınır yok' : shPara(veri.sinir.gunlukTavanMikroUsd))));
    kap.appendChild(shSatir('Aylık sınır: '
      + (veri.sinir.aylikTavanMikroUsd === null ? 'sınır yok' : shPara(veri.sinir.aylikTavanMikroUsd))));
    return;
  }

  if (niyet === 'sonCalismalar'){
    if (!veri.sayi){ kap.appendChild(shMetin('p', 'muted', 'Henüz çalışmış bir iş yok.')); return; }
    var d = veri.dagilim;
    kap.appendChild(shSatir(d.tamamlanan + ' tamamlandı · ' + d.eksik + ' eksik tamamlandı · '
      + d.basarisiz + ' başarısız · ' + d.calisan + ' çalışıyor'));
    veri.calismalar.forEach(function(k){
      var s = shSatir(k.ajanAdi + ' · ' + shDurumMetni(k.durum));
      var alt = shTarih(k.bitis || k.baslangic);
      if (k.hataKodu) alt = alt + ' · ' + k.hataKodu;
      s.appendChild(shMetin('div', 'muted', alt));
      kap.appendChild(s);
    });
    return;
  }

  if (niyet === 'performans'){
    if (!veri.ajanlar || !veri.ajanlar.length){
      kap.appendChild(shMetin('p', 'muted', 'Bu dönemde çalışmış bir iş yok.'));
      return;
    }
    kap.appendChild(shSatir('Bakılan dönem: son ' + veri.pencereGun + ' gün'));
    veri.ajanlar.forEach(function(a){
      var s = shSatir(a.ajanAdi + ' · ' + a.kosum + ' çalışma');
      /* UYARI: ORAN `null` ise YUZDE YAZILMIYOR. Iki calismanin birinden
         "%50 basarisizlik" cikarmak, olmayan bir oruntuyu ilan etmektir. */
      s.appendChild(shMetin('div', 'muted', a.basarisizlikOrani === null
        ? 'Oran gösterilmedi: yeterli veri yok.'
        : 'Başarısızlık oranı: %' + Math.round(a.basarisizlikOrani * 100)));
      kap.appendChild(s);
    });
    return;
  }

  if (niyet === 'takvim'){
    var gunler = veri.gunler || [];
    var tarihsiz = veri.tarihsiz || [];
    if (!gunler.length && !tarihsiz.length){
      kap.appendChild(shMetin('p', 'muted', 'Planlanmış ya da yayınlanmış bir şey yok.'));
      return;
    }
    kap.appendChild(shSatir(veri.ozet.zamanlanan + ' zamanlı · '
      + veri.ozet.canliDogrulanan + ' sitede doğrulandı · ' + veri.ozet.teslimEdilen + ' gönderildi'));
    /* UYARI: BASARISIZ KOVASI AYRI YAZILIYOR (09-06 duzeltmesi). Sunucu
       `ozet.basarisiz`i gonderiyordu, panel basmiyordu; olculdu: 5 basarisiz
       yayin ve 3 taslak olan bir hesapta ekranda "0 zamanli · 0 sitede
       dogrulandi · 0 gonderildi" ve altinda "5 is" yaziyordu. Kullanici bunu
       "bes sey cikmis" diye okuyordu; besi de dusmustu. Depo bu ayrimi her
       yerde koruyor (takvim servisi FAILED/ROLLED_BACK'i ozellikle ayiriyor),
       yalniz bu yuzey kovayi dusuruyordu.
       UYARI 2: SIFIRKEN YAZILMIYOR. "0 basarisiz" satiri her cevaba gurultu
       ekler; onemli olan sifir OLMADIGINDA gorunmesi. */
    if (veri.ozet.basarisiz) {
      kap.appendChild(shSatir(veri.ozet.basarisiz + ' iş başarısız oldu.'));
    }
    if (veri.ozet.taslak) {
      kap.appendChild(shSatir(veri.ozet.taslak + ' taslak henüz onaylanmadı.'));
    }
    gunler.forEach(function(g){
      kap.appendChild(shSatir(g.gun + ' · ' + g.ogeler.length + ' iş'));
    });
    /* UYARI: TARIHSIZLER GIZLENMIYOR. "Takvimde gorunmuyor" ile "yok" ayri
       seyler ve kullanici planlanmayi bekleyen isi gormeli. */
    if (tarihsiz.length){
      kap.appendChild(shSatir('Tarihi verilmemiş: ' + tarihsiz.length + ' iş'));
    }
    return;
  }

  if (niyet === 'yetenekler'){
    kap.appendChild(shSatir(veri.uygulanan + ' yetenek çalışıyor · '
      + veri.uygulanmayan + ' yetenek henüz hazır değil'));
    /* UYARI: HAZIR OLMAYAN GIZLENMIYOR ve EKSIGI YAZILIYOR. Katalogda adi
       gecip calismayan bir yetenegi saklamak, urunun ne yapabildigini ve ne
       yapamadigini gorunmez kilar. */
    (veri.hazirOlmayan || []).forEach(function(h){
      var s = shSatir(h.ad + ' · henüz hazır değil');
      if (h.eksik) s.appendChild(shMetin('div', 'muted', 'Eksik: ' + h.eksik));
      kap.appendChild(s);
    });
    return;
  }

  if (niyet === 'baglantilar'){
    if (!veri.sayi){ kap.appendChild(shMetin('p', 'muted', 'Kurulu bağlantı yok.')); return; }
    var b = veri.dagilim;
    /* UYARI: "KONTROL EDILMEDI" YESIL DEGIL ve ayri sayiliyor. */
    kap.appendChild(shSatir(b.saglikli + ' sağlıklı · ' + b.sorunlu + ' sorunlu · '
      + b.bilinmiyor + ' durumu bilinmiyor'));
    (veri.baglantilar || []).forEach(function(k){
      var s = shSatir((k.kiraci || k.tur) + ' · ' + (k.durum === 'SAGLIKLI' ? 'sağlıklı'
        : (k.durum === 'SORUNLU' ? 'sorunlu' : (k.durum === 'PASIF' ? 'pasif'
          : (k.durum === 'IPTAL' ? 'iptal edilmiş' : 'durumu bilinmiyor')))));
      if (k.bayat) s.appendChild(shMetin('div', 'muted', 'Son kontrol eski: ' + shTarih(k.sonKontrol)));
      kap.appendChild(s);
    });
    return;
  }

  /* Sunucu tanidigi ama bu dosyanin cizmeyi bilmedigi bir konu dondurduyse
     SESSIZ GECMIYORUZ: bos bir kart "kayit yok" diye okunur. */
  kap.appendChild(shMetin('p', 'muted', 'Bu konunun cevabı burada gösterilemedi.'));
}

/* Cevabi ekrana cizer. */
function sohbetCevabiCiz(y){
  var kap = document.getElementById('sohbetCevap');
  var etiket = document.getElementById('sohbetKonuEtiket');
  if (!kap) return;
  kap.textContent = '';
  kap.className = '';

  var konu = sohbetKonuBul(y.niyet);
  if (etiket) etiket.textContent = konu ? konu.etiket : '';

  /* Eslenemeyen soru: cevap UYDURULMUYOR, ne olctugumuz listeleniyor. */
  if (!y.niyet){
    kap.appendChild(shMetin('p', '', y.not || 'Bunu ölçmüyorum.'));
    var oneriler = y.secenekler || [];
    if (oneriler.length){
      var kutu = document.createElement('div');
      kutu.style.display = 'flex';
      kutu.style.flexWrap = 'wrap';
      kutu.style.gap = '8px';
      kutu.style.marginTop = '10px';
      oneriler.forEach(function(o){
        /* Tiklaninca ORNEK SORUYU soruyor: olu dugme birakmiyoruz. */
        var b = document.createElement('button');
        b.type = 'button';
        b.className = 'chip';
        b.textContent = o.etiket;
        b.setAttribute('data-sohbet-ornek', o.ornek || o.etiket);
        kutu.appendChild(b);
      });
      kap.appendChild(kutu);
    }
    return;
  }

  if (y.veri === null || y.veri === undefined){
    /* Konu tanindi ama veri okunamadi (ornegin site secilmemis). Sunucunun
       kendi cumlesi basiliyor; burada ikinci bir aciklama uydurulmuyor. */
    kap.appendChild(shMetin('p', 'muted', y.not || 'Bu soruya şu an cevap veremiyorum.'));
  } else {
    shCevapGovdesi(kap, y.niyet, y.veri);
    if (y.not) kap.appendChild(shMetin('p', 'muted', y.not));
  }

  /* UYARI: EKSIK OLCUM GIZLENMIYOR ve cevabin govdesinden AYRI duruyor.
     Rakamin altinda "bu sayi eksik" notu olmadan gosterilen bir cevap,
     olmayan bir kesinlik verir. */
  var eksik = y.olculemeyen || [];
  if (eksik.length){
    var blok = document.createElement('div');
    blok.style.marginTop = '10px';
    blok.appendChild(shMetin('strong', '', 'Ölçülemeyenler'));
    var ul = document.createElement('ul');
    eksik.forEach(function(e){ ul.appendChild(shMetin('li', '', e)); });
    blok.appendChild(ul);
    kap.appendChild(blok);
  }
}

function sohbetKonuBul(ad){
  if (!ad || !sohbetKonulari) return null;
  for (var i = 0; i < sohbetKonulari.length; i++){
    if (sohbetKonulari[i].ad === ad) return sohbetKonulari[i];
  }
  return null;
}

/* "Neyi olcuyorum" listesi. Sunucudan geliyor; burada elle yazili DEGIL. */
function sohbetKonulariCiz(konular){
  var kap = document.getElementById('sohbetKonular');
  var sayi = document.getElementById('sohbetKonuSayi');
  if (!kap) return;
  kap.textContent = '';
  if (!konular || !konular.length){
    kap.className = 'muted';
    kap.textContent = 'Konu listesi gelmedi.';
    return;
  }
  kap.className = '';
  if (sayi) sayi.textContent = konular.length + ' konu';
  konular.forEach(function(k, i){
    var s = shSatir('');
    /* Satirlar birbirine yapismasin. `komuta-satir` sinifinin CSS karsiligi
       YOK (panelde yalnizca anlamsal bir ad), o yuzden ayrim burada veriliyor.
       Kalici cozum app.html'de bir kural, ama orasi bu turun kapsami disinda. */
    if (i) s.style.marginTop = '10px';
    var b = document.createElement('button');
    b.type = 'button';
    b.className = 'chip';
    b.textContent = k.etiket;
    b.setAttribute('data-sohbet-ornek', k.ornek || k.etiket);
    s.appendChild(b);
    s.appendChild(shMetin('div', 'muted', k.aciklama));
    /* Site kapsamli konuda bunu ONCEDEN soyluyoruz: kullanici once site
       secmeden sorunca bos cevap almasin. */
    if (k.kapsam === 'site') s.appendChild(shMetin('div', 'muted', 'Bu konu seçili siteye bağlıdır.'));
    kap.appendChild(s);
  });
}

/* Soruyu sorar.
   UYARI: YUKLENIYOR / HATA / BOS ayri yaziliyor. Veri gelmeden "kayit yok"
     yazmak, gelmeyen veriyi "yok" diye okutur. */
async function sohbetSor(soru){
  var kutu = document.getElementById('sohbetSoru');
  var btn = document.getElementById('sohbetSorBtn');
  var kap = document.getElementById('sohbetCevap');
  var durum = document.getElementById('sohbetDurum');
  var metin = String(soru == null ? (kutu ? kutu.value : '') : soru).trim();
  if (!kap) return;
  if (!metin){
    kap.className = 'muted';
    kap.textContent = 'Önce bir soru yaz.';
    return;
  }
  if (kutu) kutu.value = metin;
  if (btn) { btn.disabled = true; btn.textContent = 'Bakıyorum…'; }
  if (durum) durum.textContent = '';
  kap.className = 'muted';
  kap.textContent = 'Bakıyorum…';
  try {
    var y = await api('/api/v1/chat/soru', {
      method: 'POST',
      body: { soru: metin, tenantId: sohbetSeciliTenant },
    });
    sohbetCevabiCiz(y);
  } catch (e) {
    kap.className = 'muted';
    kap.textContent = (e && e.code === 'WORKSPACE_REQUIRED')
      ? 'Bu hesap henüz bir ekibe bağlı değil, sorulara cevap veremiyorum.'
      : 'Cevap alınamadı. Biraz sonra tekrar deneyin.';
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = 'Sor'; }
  }
}

/* Tiklamalar.
   UYARI: DELEGASYON kullaniliyor, dugme basina dinleyici DEGIL. Konu ve oneri
     dugmeleri her cizimde yeniden olusuyor; dugme basina baglanan dinleyiciler
     birikip ayni istegi birden fazla gonderirdi. */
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
function sohbetDinleyicileriTak(){
  var kap = document.querySelector('.screen[data-screen="sohbet"]');
  if (!kap || kap.__sohbetBagli) return;
  kap.__sohbetBagli = true;
  kap.addEventListener('click', function(ev){
    if (ev.target.closest('#sohbetSorBtn')) { ev.preventDefault(); sohbetSor(); return; }
    var ornek = ev.target.closest('[data-sohbet-ornek]');
    if (ornek) { ev.preventDefault(); sohbetSor(ornek.getAttribute('data-sohbet-ornek')); }
  });
  /* Klavye: Ctrl/Cmd + Enter gonderiyor. Duz Enter BILEREK yeni satir
     birakiyor; cok satirli bir kutuda Enter'i gonderime baglamak, yazmaya
     devam etmek isteyen kullanicinin sorusunu yarim gonderir. */
  kap.addEventListener('keydown', function(ev){
    if (ev.key !== 'Enter' || !(ev.ctrlKey || ev.metaKey)) return;
    if (!ev.target.closest || !ev.target.closest('#sohbetSoru')) return;
    ev.preventDefault();
    sohbetSor();
  });
}

/* Ekrani hazirlar: konu listesi.
   UYARI: SORU KENDILIGINDEN SORULMUYOR. Ekran acilinca bir soru gondermek,
     kullanicinin istemedigi bir okumayi tetiklemek olurdu. */
async function sohbetYukle(tenantId){
  /* UYARI: SITE KIMLIGI CAGIRANDAN GELIYOR. Panelde secili site
     `selectedTenantId` degiskeninde ve `ovSwitch` onu zaten biliyor; burada
     yeniden okumaya calismak, iki ayri gercek kaynagi olmasi demekti. */
  sohbetSeciliTenant = tenantId || sohbetSeciliTenant || null;
  if (sohbetKonulari) { sohbetKonulariCiz(sohbetKonulari); return; }
  var kap = document.getElementById('sohbetKonular');
  try {
    var y = await api('/api/v1/chat/konular');
    sohbetKonulari = y.konular || [];
    sohbetKonulariCiz(sohbetKonulari);
  } catch (e) {
    if (!kap) return;
    kap.className = 'muted';
    kap.textContent = (e && e.code === 'WORKSPACE_REQUIRED')
      ? 'Bu hesap henüz bir ekibe bağlı değil.'
      : 'Konu listesi yüklenemedi. Sayfayı yenileyip tekrar deneyin.';
  }
}
