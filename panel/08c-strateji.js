/* ═══════════ PANEL KAYNAGI · STRATEJI HAFIZASI ═══════════
   Markanin kararlari: dugum ve kenar olarak, artı zorunlu liste gorunumu.

   DOSYA ADI NEDEN "08c": yonlendirme (`09-…`) en sonda kalmak zorunda ve
     klasorun alfabetik sirasi `server.js` -> PANEL_PARCALARI ile
     `scripts/build-js.mjs` -> HEDEFLER listelerine BIREBIR esit olmali
     (nobetci: test/panel-parca-butunlugu.test.js). "08b" komuta merkezini
     aldi, bu parca "08c" ile araya giriyor. Ayni gerekce.

   UYARI 1: GRAF TEK YUZEY DEGIL, LISTE ZORUNLU. Karar 2026-09-03'te verildi:
     yalniz tuval cizen bir ekran klavye ve ekran okuyucu kullanicisini
     strateji hafizasindan tamamen disari birakir. Ayni veri iki yuzeyde;
     liste varsayilan olarak gorunur, tuval onun yaninda.

   UYARI 2: GORSEL DIL KOKEN ANLATIYOR, SUS DEGIL.
     duz cizgi  = kaynakli bag (ONAYLI)
     kesik cizgi= onerilen bag (henuz insan onaylamadi)
     halka      = kilitli kayit (makine yeniden yazamaz)
     kirmizi    = hicbir seye bagli olmayan kayit (strateji boslugu)

   UYARI 3: BOSLUK BULGUSU SUNUCUDAN GELIYOR, BURADA HESAPLANMIYOR.
     `services/strategy/graf.js` hem durustluk kapisini hem bulgulari
     uretiyor; panelde ikinci bir hesap yapmak iki kaynak yaratirdi ve
     ikisi er ya da gec ayrisirdi.

   UYARI 4: TUVAL BAGIMLILIKSIZ. Panelde hic frontend bagimliligi yok ve
     bu parca da eklemiyor; yerlesim basit bir kuvvet benzetimi. */

var stratejiSon = null;
var stratejiTuval = null;
var stratejiYerlesim = null;

var STRATEJI_TUR_ADI = {
  SIRKET: 'Şirket', ICP: 'Hedef müşteri', KONUMLANDIRMA: 'Konumlandırma',
  RAKIP: 'Rakip', MARKA_SESI: 'Marka sesi', ICERIK_SUTUNU: 'İçerik sütunu',
  KANAL: 'Kanal', PLAN: 'Plan', YOLCULUK: 'Müşteri yolculuğu',
};

function stratejiScreenHtml(){
  return `<section class="screen yogun" data-screen="strateji" style="display:none">
    <section class="hero"><div class="greet">
      <div style="display:flex;align-items:center;gap:14px">
        <button class="backbtn" data-screen="overview" aria-label="Geri dön"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M19 12H5M11 18l-6-6 6-6"/></svg></button>
        <div><h1>Strateji Hafızası</h1><div class="sub">Markanızın kararları ve aralarındaki bağlar</div></div>
      </div>
    </div></section>

    <!-- Kartlar panelin STANDART kabinda: screen-body (1600px tavan + 26px yan
         dolgu). Bu dort ekran onu kullanmiyordu ve kartlar pencerenin tamamini
         kaplayip iki yandan kenara dayaniyordu; panelin geri kalani boyle degil.
         UYARI: bu yoruma TERS TIRNAK koyma. Sablon bir template literal ve ters
         tirnak dizeyi ORADA kapatiyor; tam bu hata yapildi ve ekran hic
         yuklenmedi (ReferenceError: body is not defined). -->
    <div class="screen-body">
    ${otonomSeridi('strateji')}

    <div class="card">
      <div class="card-h"><h3>Durum</h3></div>
      <div id="stratejiBulgular" class="muted">Yükleniyor…</div>
    </div>

    <div class="card">
      <div class="card-h"><h3>Bağlantı haritası</h3><span class="muted" id="stratejiSayi"></span></div>
      <div id="stratejiTuvalKap" style="position:relative">
        <canvas id="stratejiTuval" width="900" height="440"
          style="width:100%;height:auto;display:block;border:1px solid var(--line);border-radius:8px"
          role="img" aria-label="Strateji kayıtlarının bağlantı haritası. Aynı bilgi aşağıdaki listede de var."></canvas>
      </div>
      <!-- Cizgi aciklamasi: harita GERCEKTEN cizildiginde gorunur. Bos tuvalin
           altinda durdugunda, var olmayan bir haritanin sembollerini anlatan bir
           metin oluyordu. UYARI: bu yoruma TERS TIRNAK koyma. -->
      <div id="stratejiEfsane" class="muted" style="margin-top:10px;font-size:13px;display:none">
        Düz çizgi onaylanmış bağ, kesik çizgi öneri. Halkalı kayıt kilitli, otomatik değiştirilemez.
        Kırmızı kayıt hiçbir şeye bağlı değil.
      </div>
    </div>

    <div class="card">
      <div class="card-h"><h3>Kayıtlar</h3><span class="muted">haritanın liste hâli</span></div>
      <div id="stratejiListe" class="muted">Yükleniyor…</div>
    </div>
    </div>
  </section>`;
}

/* Kuvvet benzetimi: dugumleri daireye dagit, kenarlar cekip komsulari
   yakinlastirsin. Determinist (rastgelelik yok) ki her cizimde ayni yerlesim
   ciksin; zipladigini goren kullanici veriyi degismis sanar. */
function stratejiYerlesimHesapla(dugumler, kenarlar, en, boy){
  var n = dugumler.length;
  if (!n) return {};
  var yer = {};
  var merkezX = en / 2, merkezY = boy / 2;
  var yaricap = Math.min(en, boy) * 0.36;
  dugumler.forEach(function(d, i){
    var aci = (2 * Math.PI * i) / n - Math.PI / 2;
    yer[d.id] = { x: merkezX + yaricap * Math.cos(aci), y: merkezY + yaricap * Math.sin(aci) };
  });
  for (var tur = 0; tur < 60; tur += 1){
    kenarlar.forEach(function(k){
      var a = yer[k.kaynakId], b = yer[k.hedefId];
      if (!a || !b) return;
      var dx = b.x - a.x, dy = b.y - a.y;
      a.x += dx * 0.01; a.y += dy * 0.01;
      b.x -= dx * 0.01; b.y -= dy * 0.01;
    });
    // Itme: dugumler ust uste binmesin.
    for (var i = 0; i < n; i += 1){
      for (var j = i + 1; j < n; j += 1){
        var p = yer[dugumler[i].id], q = yer[dugumler[j].id];
        var ddx = q.x - p.x, ddy = q.y - p.y;
        var uz = Math.sqrt(ddx * ddx + ddy * ddy) || 1;
        if (uz < 90){
          var it = (90 - uz) / uz * 0.5;
          p.x -= ddx * it; p.y -= ddy * it;
          q.x += ddx * it; q.y += ddy * it;
        }
      }
    }
  }
  // Kenardan tasmayi engelle.
  dugumler.forEach(function(d){
    var p = yer[d.id];
    p.x = Math.max(60, Math.min(en - 60, p.x));
    p.y = Math.max(40, Math.min(boy - 40, p.y));
  });
  return yer;
}

function stratejiCizGraf(graf){
  var c = document.getElementById('stratejiTuval');
  if (!c || !c.getContext) return;
  var ctx = c.getContext('2d');
  var en = c.width, boy = c.height;
  ctx.clearRect(0, 0, en, boy);

  var stil = getComputedStyle(document.documentElement);
  var renkAksan = (stil.getPropertyValue('--accent') || '#2b6a3a').trim();
  var renkSilik = (stil.getPropertyValue('--ink-3') || '#8a8a8a').trim() || '#8a8a8a';
  var renkOlumsuz = (stil.getPropertyValue('--neg') || '#b04522').trim();
  var renkMetin = (stil.getPropertyValue('--ink') || '#16211a').trim();

  var dugumler = graf.dugumler || [];
  var kenarlar = graf.kenarlar || [];
  var efsane = document.getElementById('stratejiEfsane');
  if (!dugumler.length){
    /* UYARI: BOS TUVAL "kopuk" DEMIYOR. Hafiza kurulmadiginda bu bir kusur
       degil, henuz yapilmamis bir is.
       UYARI 2: 440 piksellik tuval ve cizgi aciklamasi ARTIK GIZLENIYOR
       (2026-09-06). Bos tuval ekranin yarisini kaplayan olu bir alan
       birakiyordu ve altindaki aciklama, var olmayan bir haritanin
       sembollerini anlatiyordu. Yerine tek cumle kaliyor. */
    c.style.display = 'none';
    if (efsane) efsane.style.display = 'none';
    var kap = document.getElementById('stratejiTuvalKap');
    if (kap && !kap.querySelector('.strateji-bos')){
      kap.insertAdjacentHTML('beforeend',
        '<div class="strateji-bos muted" style="font-size:13px">'
        /* "Ilk IKI kayit" YANLISTI: kapi `!dugumler.length`, yani TEK kayit
           girildiginde harita ciziliyor (tek dugum, bag yok). Kullaniciya
           gerceklesecekten daha yuksek bir esik soyleniyordu. */
        + 'İlk kayıt girilince harita burada çizilir. Şimdilik gösterilecek bağ yok.</div>');
    }
    return;
  }
  c.style.display = 'block';
  if (efsane) efsane.style.display = '';
  var eskiBos = document.querySelector('.strateji-bos');
  if (eskiBos) eskiBos.remove();

  var yer = stratejiYerlesimHesapla(dugumler, kenarlar, en, boy);
  stratejiYerlesim = yer;

  kenarlar.forEach(function(k){
    var a = yer[k.kaynakId], b = yer[k.hedefId];
    if (!a || !b) return;
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    // Kesik cizgi = henuz onaylanmamis oneri.
    ctx.setLineDash(k.durum === 'ONAYLI' ? [] : [5, 4]);
    ctx.strokeStyle = k.durum === 'ONAYLI' ? renkAksan : renkSilik;
    ctx.lineWidth = 1.5;
    ctx.stroke();
  });
  ctx.setLineDash([]);

  var yetimSet = {};
  (graf.yetimler || []).forEach(function(y){ yetimSet[y.id] = true; });

  dugumler.forEach(function(d){
    var p = yer[d.id];
    if (!p) return;
    var yetim = !!yetimSet[d.id];
    var r = 9 + Math.min(6, d.derece * 2);

    ctx.beginPath();
    ctx.arc(p.x, p.y, r, 0, 2 * Math.PI);
    ctx.fillStyle = yetim ? renkOlumsuz : renkAksan;
    ctx.fill();

    // Halka = kilitli kayit.
    if (d.kilitli){
      ctx.beginPath();
      ctx.arc(p.x, p.y, r + 5, 0, 2 * Math.PI);
      ctx.strokeStyle = yetim ? renkOlumsuz : renkAksan;
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }

    ctx.fillStyle = renkMetin;
    ctx.font = '600 12px system-ui, sans-serif';
    ctx.textAlign = 'center';
    var etiket = String(d.baslik || '');
    if (etiket.length > 22) etiket = etiket.slice(0, 21) + '…';
    ctx.fillText(etiket, p.x, p.y + r + 16);
  });
}

function stratejiListeHtml(graf){
  var dugumler = graf.dugumler || [];
  if (!dugumler.length) return 'Henüz kayıt yok. Hedef müşteri ve konumlandırma ile başlanır.';
  var yetimSet = {};
  (graf.yetimler || []).forEach(function(y){ yetimSet[y.id] = true; });

  return dugumler.map(function(d){
    var rozetler = [];
    if (yetimSet[d.id]) rozetler.push('<span style="color:var(--neg)">hiçbir şeye bağlı değil</span>');
    if (d.kilitli) rozetler.push('<span style="color:var(--accent)">kilitli</span>');
    rozetler.push(d.kaynakli
      ? '<span class="muted">kaynaklı</span>'
      : '<span style="color:var(--warn)">kaynağı yok</span>');
    rozetler.push('<span class="muted">' + esc(String(d.derece)) + ' bağ</span>');
    rozetler.push('<span class="muted">sürüm ' + esc(String(d.surum)) + '</span>');

    return '<div style="padding:12px 0;border-top:1px solid var(--line)">'
      + '<div style="display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap">'
      + '<span style="font-weight:600">' + esc(d.baslik) + '</span>'
      + '<span class="muted">' + esc(STRATEJI_TUR_ADI[d.tur] || d.tur) + '</span></div>'
      + '<div style="margin-top:6px;display:flex;gap:12px;flex-wrap:wrap;font-size:13px">'
      + rozetler.join('') + '</div>'
      + (d.kaynakUrl ? '<div class="muted" style="margin-top:4px;font-size:13px">Kaynak: ' + esc(d.kaynakUrl) + '</div>' : '')
      + '</div>';
  }).join('');
}

function stratejiBulguHtml(graf){
  var b = graf.bulgular || [];
  if (!b.length) return '<span style="color:var(--pos)">Strateji hafızasında açık bir boşluk görünmüyor.</span>';
  return b.map(function(x){
    var renk = x.onem === 'uyari' ? 'var(--warn)' : 'var(--ink-2)';
    return '<div style="padding:6px 0;color:' + renk + '">' + esc(x.mesaj) + '</div>';
  }).join('');
}

function stratejiCiz(graf){
  stratejiSon = graf;
  var bulgu = document.getElementById('stratejiBulgular');
  if (bulgu){ bulgu.className = ''; bulgu.innerHTML = stratejiBulguHtml(graf); }
  var sayi = document.getElementById('stratejiSayi');
  if (sayi){
    var d = (graf.dugumler || []).length, k = (graf.kenarlar || []).length;
    sayi.textContent = d ? (d + ' kayıt · ' + k + ' bağ') : '';
  }
  var liste = document.getElementById('stratejiListe');
  if (liste){ liste.className = ''; liste.innerHTML = stratejiListeHtml(graf); }
  stratejiCizGraf(graf);
}

function stratejiHata(mesaj){
  /* UYARI: HATA ile BOS AYRI (komuta ekraniyla ayni gerekce). */
  ['stratejiBulgular', 'stratejiListe'].forEach(function(id){
    var el = document.getElementById(id);
    if (!el) return;
    el.className = '';
    el.innerHTML = '<span style="color:var(--neg)">' + esc(mesaj) + '</span>';
  });
}

async function stratejiYukle(tenantId){
  if (!tenantId){ stratejiHata('Önce bir site seçin.'); return; }
  try {
    const graf = await api('/api/v1/strategy/' + encodeURIComponent(tenantId) + '/graf');
    stratejiCiz(graf);
  } catch (e) {
    stratejiHata('Strateji hafızası yüklenemedi. Sayfayı yenileyip tekrar deneyin.');
  }
}
