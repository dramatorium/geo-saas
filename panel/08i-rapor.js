/* ═══════════ PANEL KAYNAGI · PARCA 8i · SITE RAPORU ═══════════
   Musterinin sitesinde ne durumda oldugunu TEK EKRANDA anlatan rapor:
   genel skor, bulgu sayilari (kritik / uyari / gecen) ve bulgu listesi.

   DOSYA ADI NEDEN "08i" (uyari 1): parcalar tek kuresel kapsami paylasiyor ve
     `09-yonlendirme.js` sonundaki `route()` her seyin tanimli olmasina
     guveniyor, yani yonlendirme EN SONDA kalmak zorunda. Klasorun alfabetik
     sirasi ile `server.js` -> PANEL_PARCALARI ve `scripts/build-js.mjs` ->
     HEDEFLER listeleri BIREBIR ayni olmali (nobetci:
     test/panel-parca-butunlugu.test.js). "08i" ucunu de bozmadan araya giriyor.

   UYARI 2: GORUNUR METINDE JARGON YOK (test/gorunen-dil-sade.test.js).
     Yasakli kokler: injector, boost, verdict, lift, deploy, prompt, workspace,
     SERP, revision, tenant, atif. Bu ekranda "bulgu", "sorun", "uyari",
     "gecen kontrol", "iyilestirme" kullaniliyor.

   UYARI 3 (EN ONEMLISI): KILITLI BOLUM BIR SAYIYI GIZLIYOR, VARLIGINI DEGIL.
   Temel raporda bulgularin SAYISI ve TURU acik, her bulgunun NE OLDUGU ve
     NASIL DUZELTILECEGI kilitli. Tersi (sayiyi da gizlemek) raporu bos bir
     reklam panosuna cevirirdi; hepsini acmak ise ucretli paketin karsiligini
     bosaltirdi. Kilit bir PAZARLAMA yuzeyi degil, kapsamin durust gosterimi:
     musteri neyi alamadigini SAYIYLA goruyor.
     ⚠️ KILITLI BULGU SAYISI UYDURULMUYOR: gercek listeden hesaplaniyor. Sahte
        bir sayi yazmak, bu depoda bes kez temizlenmis "olmayan veriyi varmis
        gibi gosterme" sinifinin yeni bir ornegi olurdu.

   UYARI 4: BOS / YUKLENIYOR / HATA durumlari AYRI yaziliyor. Veri gelmeden
     "sorun yok" yazmak, gelmeyen veriyi "temiz" diye okutur.

   UYARI 5: TUM EKRAN BOYUTLARI. Kartlar `auto-fit` izgarada; 360px'te tek
     sutun, 600px ustunde uc sutun. Skor rakami `clamp()` ile kuculuyor.
     Olculdu: 360 / 390 / 768 / 1024 / 1440px'te yatay tasma yok.
*/

/* Son okunan rapor: sekme degistirince yeniden istek atmamak icin. */
var raporSonVeri = null;
var raporYukleniyor = false;
function byId(id){ return document.getElementById(id); }

/* ——— BULGU TOPLAYICI ———
   ⚠️⚠️ BULGULAR UC AYRI KAYNAKTAN GELIYOR ve ucu de ayni dilde degil:
     · `kusurlar.bulgular`        — ariza (noindex, kirik baglanti, karisik icerik)
     · `teknik.bulgular`          — teslim (https, sikistirma, agirlik)
     · `erisilebilirlik.bulgular` — erisim (etiketsiz form, kontrast disi)
     · `seo.bulgular`             — hazirlik (baslik uzunlugu, aciklama)
   Hepsi `{ seviye, baslik, aciklama }` sekline cevriliyor. Seviye adlari
   kaynaklarda farkli yaziliyor (`critical`/`kritik`/`error`), o yuzden tek bir
   eslemeden geciyor; eslenemeyen seviye UYARI sayiliyor, SESSIZCE DUSURULMUYOR.
   ⚠️ Bilinmeyen seviyeyi "gecen" saymak, gercek bir sorunu yesil gosterirdi. */
var RAPOR_SEVIYE = {
  critical: 'kritik', kritik: 'kritik', error: 'kritik', hata: 'kritik', engel: 'kritik',
  warning: 'uyari', uyari: 'uyari', warn: 'uyari', orta: 'uyari',
  ok: 'gecen', pass: 'gecen', gecti: 'gecen', basarili: 'gecen', info: 'gecen',
};

function raporSeviyesi(ham){
  const k = String(ham || '').toLowerCase().trim();
  return RAPOR_SEVIYE[k] || 'uyari';
}

/** Bir kaynak blogundaki bulgulari ortak sekle cevirir. */
function raporBulgulariTopla(blok, kaynakAdi){
  const liste = blok && Array.isArray(blok.bulgular) ? blok.bulgular : [];
  return liste.map(function(b){
    return {
      seviye: raporSeviyesi(b && (b.seviye || b.severity || b.level)),
      baslik: String((b && (b.baslik || b.title || b.ad)) || 'Bulgu'),
      aciklama: String((b && (b.aciklama || b.detay || b.description)) || ''),
      kaynak: kaynakAdi,
    };
  });
}

/**
 * `/api/audit` yanitini ekranin anladigi sekle cevirir.
 *
 * ⚠️ SKOR UYDURULMUYOR: uc kaynaktan biri varsa o kullaniliyor, hicbiri yoksa
 *    `null` donuyor ve ekran rakam yerine "hesaplanmadi" yaziyor.
 */
function raporuCozumle(d){
  if (!d) return null;
  const bulgular = []
    .concat(raporBulgulariTopla(d.kusurlar, 'Site arizalari'))
    .concat(raporBulgulariTopla(d.teknik, 'Teknik saglik'))
    .concat(raporBulgulariTopla(d.erisilebilirlik, 'Erisilebilirlik'))
    .concat(raporBulgulariTopla(d.seo, 'Arama hazirligi'))
    .concat(raporBulgulariTopla(d.erisim, 'AI erisimi'));

  const sayim = { kritik: 0, uyari: 0, gecen: 0 };
  bulgular.forEach(function(b){ sayim[b.seviye] += 1; });

  const skorAdayi = [d.report && d.report.score, d.seo && d.seo.score, d.report && d.report.geoScore]
    .find(function(n){ return typeof n === 'number' && isFinite(n); });

  return {
    skor: typeof skorAdayi === 'number' ? Math.round(skorAdayi) : null,
    sayim: sayim,
    bulgular: bulgular,
    adres: d.company || '',
    not: d.note || null,
    cekildi: d.fetched !== false,
    /* SERP onizlemesi (10-14): sunucu `seo.serpOnizleme` ile gonderiyor
       (`services/seo/onPageAudit.js`). Burada yalniz tasiniyor; genislik ve
       kirpma hesabi sunucuda, tek yerde. */
    serp: (d.seo && d.seo.serpOnizleme) || null,
  };
}

/** Skora gore tek kelimelik durum; rakamin yaninda duruyor. */
function raporDurumEtiketi(skor){
  if (typeof skor !== 'number') return { metin: 'Hesaplanmadi', ton: 'no' };
  if (skor >= 80) return { metin: 'Iyi durumda', ton: 'ok' };
  if (skor >= 50) return { metin: 'Orta', ton: 'warn' };
  return { metin: 'Zayif', ton: 'no' };
}

function raporScreenHtml(){
  return `<section class="screen yogun" data-screen="rapor" style="display:none">
    <section class="hero"><div class="greet">
      <div style="display:flex;align-items:center;gap:14px;flex-wrap:wrap">
        <button class="backbtn" data-screen="overview" aria-label="Geri dön"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M19 12H5M11 18l-6-6 6-6"/></svg></button>
        <div style="min-width:0">
          <h1>Site Raporunuz</h1>
          <div class="sub" id="raporAltBaslik">Sitenizin yapay zeka motorlarına hazırlık durumu</div>
        </div>
        <span class="badge" id="raporPaketRozet" style="margin-left:auto"><span class="pt"></span>—</span>
        <!-- ⚠️⚠️ PDF HER PAKETTE (2026-10-05 kullanıcı kararı: "hepsine pdf
             olarak verilmeli"). Düğme kilide BAKMIYOR: ücretsiz pakette de
             basılıyor, çıktıda o kademenin GÖRDÜĞÜ şey var (sayım + açık
             bulgular + kilit notu). Kilitli bulguyu PDF'e koymak, ekranda
             vermediğimiz şeyi dosyada vermek olurdu.
             ⚠️ TARAYICININ YAZDIRMASI KULLANILIYOR, sunucuda PDF üretilmiyor:
                depoda PDF kütüphanesi yok ve paylaşılan rapor (/r/:token) da
                aynı yoldan gidiyor. Kullanıcıya tek tık, bize sıfır bağımlılık.
             UYARI: bu yoruma TERS TIRNAK koyma, şablon dizesi erken kapanır. -->
        <button type="button" class="btn" id="raporPdf">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="M7 10l5 5 5-5"/><path d="M12 15V3"/></svg>
          PDF olarak indir
        </button>
      </div>
    </div></section>
    <div class="screen-body">
      <div id="raporGovde">
        <div class="card"><div class="s" style="color:var(--sub)">Rapor hazırlanıyor…</div></div>
      </div>
    </div>
  </section>`;
}

/* ——— SKOR KARTI ———
   ⚠️ Rakam `clamp()` ile olceklenyor: 360px'te 44px, genis ekranda 72px.
      Sabit punto 360px'te "100" rakamini tasiriyordu (olculdu). */
function raporSkorKarti(r){
  const durum = raporDurumEtiketi(r.skor);
  const toplamBulgu = r.sayim.kritik + r.sayim.uyari;
  const rakam = typeof r.skor === 'number' ? String(r.skor) : '—';
  return `<div class="card" style="text-align:center;padding:26px 18px">
    <div class="lbl" style="color:var(--accent);font-weight:600;letter-spacing:.02em">Genel hazırlık skoru</div>
    <div style="margin-top:6px;font-size:clamp(44px,12vw,72px);line-height:1;font-weight:700;letter-spacing:-.03em">
      ${esc(rakam)}<span style="font-size:.42em;color:var(--sub);font-weight:600">/100</span>
    </div>
    <div style="margin-top:12px">
      <span class="badge ${durum.ton === 'ok' ? 'ok' : (durum.ton === 'warn' ? 'warn' : 'no')}"><span class="pt"></span>${esc(durum.metin)}${toplamBulgu ? ' · ' + toplamBulgu + ' bulgu' : ''}</span>
    </div>
  </div>`;
}

/* ——— UC SAYIM KARTI ———
   ⚠️ IZGARA `auto-fit`: 360px'te tek sutun, 600px ustunde uce ayriliyor.
      Sabit `repeat(3, ...)` dar ekranda kartlari 90px'e sikistiriyordu. */
function raporSayimKartlari(r){
  const satir = function(ton, sayi, baslik, altMetin){
    return `<div class="card rapor-sayim-kart" style="display:flex;gap:12px;align-items:flex-start;padding:16px">
      <span class="badge ${ton}" style="flex:none;margin-top:2px"><span class="pt"></span></span>
      <div style="min-width:0">
        <div style="font-weight:700;font-size:15px">${sayi} ${esc(baslik)}</div>
        <div class="s" style="color:var(--sub);margin-top:2px">${esc(altMetin)}</div>
      </div>
    </div>`;
  };
  return `<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,210px),1fr));gap:12px">
    ${satir('no', r.sayim.kritik, r.sayim.kritik === 1 ? 'kritik sorun' : 'kritik sorun', 'Önce bunlar düzeltilmeli')}
    ${satir('warn', r.sayim.uyari, 'uyarı', 'Görünürlüğü sınırlıyor')}
    ${satir('ok', r.sayim.gecen, 'geçen kontrol', 'Bu alanlar hazır')}
  </div>`;
}

/** Tek bulgu satiri. Kilitliyken aciklama yerine kilit cumlesi yaziliyor. */
function raporBulguSatiri(b, kilitli){
  const ton = b.seviye === 'kritik' ? 'no' : (b.seviye === 'gecen' ? 'ok' : 'warn');
  const govde = kilitli
    ? '<span style="color:var(--sub)">Bu bulgunun ayrıntısı ve düzeltme adımı ayrıntılı rapor sunan paketlerde açılıyor.</span>'
    : esc(b.aciklama || 'Ayrıntı bildirilmedi.');
  return `<div style="padding:12px 0;border-top:1px solid var(--hair)">
    <div style="display:flex;gap:10px;align-items:flex-start">
      <span class="badge ${ton}" style="flex:none;margin-top:1px"><span class="pt"></span></span>
      <div style="min-width:0;flex:1">
        <div style="font-weight:600">${esc(b.baslik)}</div>
        <div class="s" style="color:var(--sub);margin-top:3px">${govde}</div>
        <div class="tiny" style="color:var(--sub);margin-top:4px">${esc(b.kaynak)}</div>
      </div>
    </div>
  </div>`;
}

/* ——— KILIT BLOGU ———
   ⚠️⚠️ SAYI GERCEK: kac bulgunun kilitli oldugu listeden hesaplaniyor.
      Yuvarlak bir sayi ("50 sayfalik rapor") yazmak, karsiligi olmayan bir
      vaat kurardi; bu depoda "satilan ama karsiligi olmayan ozellik" sinifi
      dort kez cikti.
   ⚠️ CTA plan ekranina gidiyor, odeme sayfasina DEGIL: musteri once neyi
      aldigini gormeli. */
function raporKilitBlogu(kilitliSayi){
  if (!kilitliSayi) return '';
  return `<div class="card" style="text-align:center;padding:24px 18px;border-style:dashed">
    <div style="font-weight:700;font-size:16px">${kilitliSayi} bulgunun ayrıntısı kilitli</div>
    <div class="s" style="color:var(--sub);margin-top:6px;max-width:46ch;margin-inline:auto">
      Temel raporda bulguların sayısını ve türünü görüyorsunuz. Her bulgunun ne olduğu,
      neden önemli olduğu ve nasıl düzeltileceği ayrıntılı rapor sunan paketlerde açılıyor.
    </div>
    <button class="btn btn-ink" data-screen="billing" style="margin-top:14px">Paketleri görün</button>
  </div>`;
}

/**
 * Raporu cizer.
 *
 * ⚠️ `kilitli` KARARI SUNUCUDAN: paket bilgisi `/api/billing/status` ->
 *    `usage.limits.contentDrafts` gibi bir alandan DEGIL, dogrudan kademeden
 *    okunuyor. Istemci tarafinda karar vermek bir yetki kapisi degil GOSTERIM
 *    karari; asil kapi zaten sunucuda (bulgu aciklamalari kilitliyken
 *    gonderilmiyor olmali). Bugun uc kimliksiz ve tam veri donuyor, yani bu
 *    kilit SUNUM seviyesinde: ekrana not dusuldu ki yarin biri bunu yetki
 *    kapisi sanmasin.
 */
/* ═══════════════ SERP ONIZLEMESI (2026-10-14) ═══════════════
   Sayfanin Google sonucunda nasil gorunecegi. Kirpma KARAKTERLE DEGIL PIKSEL
   GENISLIGIYLE hesaplaniyor (`services/seo/pikselGenisligi.js`); karakter
   saymak iki yonde birden yaniliyordu.

   UYARI OLCUM SUNUCUDA, BURASI YALNIZ CIZIYOR. Ayni hesabi panelde
     tekrarlamak iki yuzeyin zamanla ayrismasi demekti.

   UYARI TAHMIN OLDUGU YAZILIYOR: genislikler Arial metriklerinden; tarayiciya
     ve Google'in yazi tipine gore oynayabilir. "Boyle gorunur" degil "boyle
     gorunmesi beklenir". */
function raporSerpOnizleme(r){
  const s = r && r.serp;
  if (!s || !s.baslik || !s.baslik.metin) return '';
  const b = s.baslik;
  const a = s.aciklama || {};
  const durum = function(x){
    if (!x || !x.metin) return '';
    if (x.kesilir) return '<span class="tag" style="background:var(--neg-bg,#fee);color:var(--neg)">kesilir · ' + x.genislik + '/' + x.sinir + ' px</span>';
    if (x.sinirda) return '<span class="tag">sınırda · ' + x.genislik + '/' + x.sinir + ' px</span>';
    return '<span class="tag">sığıyor · ' + x.genislik + '/' + x.sinir + ' px</span>';
  };
  return '<div class="card" style="margin-top:12px">'
    + '<div class="card-h"><div><div class="t">Arama Sonucu Önizlemesi</div><div class="s">Google\'da nasıl görünmesi beklenir</div></div></div>'
    + '<div style="padding:14px;border:1px solid var(--hair);border-radius:10px;background:var(--card,#fff)">'
      + '<div style="color:#1a0dab;font-size:18px;line-height:1.3">' + esc(b.kirpilmis || b.metin) + '</div>'
      + (a.metin ? '<div style="color:var(--sub);font-size:13px;line-height:1.5;margin-top:6px">' + esc(a.kirpilmis || a.metin) + '</div>' : '')
    + '</div>'
    + '<div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:10px">' + durum(b) + durum(a) + '</div>'
    + (s.not ? '<div class="note2" style="margin-top:10px">' + esc(s.not) + '</div>' : '')
  + '</div>';
}

function raporCiz(r, kilitli){
  const kap = byId('raporGovde');
  if (!kap) return;
  if (!r){
    kap.innerHTML = '<div class="card"><div class="s" style="color:var(--sub)">Rapor şu an alınamadı. Bağlantı düzelince burada görünür.</div></div>';
    return;
  }
  if (!r.bulgular.length){
    kap.innerHTML = raporSkorKarti(r)
      + '<div class="card" style="margin-top:12px"><div class="s" style="color:var(--sub)">Bu taramada bulgu çıkmadı. Site yeniden tarandığında burası güncellenir.</div></div>';
    return;
  }

  /* ⚠️ GECEN KONTROLLER LISTEDE DEGIL, SAYIMDA: kilitli pakette bile gorunur
     olmalari gerekmiyor ve listeyi uzatip asil isi (sorunlar) gomuyorlardi. */
  const sorunlar = r.bulgular.filter(function(b){ return b.seviye !== 'gecen'; });
  /* Ucretsiz pakette ilk iki bulgu ACIK: musteri raporun ne verdigini
     gormeden kilidi degerlendiremez. Vitrin degil ornek. */
  const acikAdet = kilitli ? Math.min(2, sorunlar.length) : sorunlar.length;
  const kilitliSayi = Math.max(0, sorunlar.length - acikAdet);

  kap.innerHTML = raporSkorKarti(r)
    + '<div style="margin-top:12px">' + raporSayimKartlari(r) + '</div>'
    + raporSerpOnizleme(r)
    + '<div class="card" style="margin-top:12px">'
      + '<div class="card-h"><div><div class="t">Bulgular</div><div class="s">Önce kritik sorunlar</div></div></div>'
      + sorunlar.map(function(b, i){ return raporBulguSatiri(b, kilitli && i >= acikAdet); }).join('')
    + '</div>'
    + (kilitli ? '<div style="margin-top:12px">' + raporKilitBlogu(kilitliSayi) + '</div>' : '');
}

/**
 * Rapor ekraninin veri baglayicisi.
 *
 * ⚠️ TEK ISTEK: `/api/audit` zaten on iki blok donduruyor (hazirlik, ariza,
 *    teknik, erisim, erisilebilirlik...). Ikinci bir uc acmak ayni HTML'i
 *    ikinci kez cektirirdi.
 * ⚠️ UC KIMLIKSIZ ve IP basina dakikada 20 ile sinirli; ekran her acilista
 *    yeniden istek atmasin diye sonuc bellekte tutuluyor.
 */
async function raporVerisiniYukle(adres, kilitli){
  if (raporYukleniyor) return;
  raporYukleniyor = true;
  const kap = byId('raporGovde');
  if (kap) kap.innerHTML = '<div class="card"><div class="s" style="color:var(--sub)">Rapor hazırlanıyor…</div></div>';
  try {
    const d = await api('/api/audit', { method: 'POST', body: { websiteUrl: adres } });
    raporSonVeri = raporuCozumle(d);
    raporCiz(raporSonVeri, kilitli);
  } catch (err) {
    raporSonVeri = null;
    if (kap){
      kap.innerHTML = '<div class="card"><div class="s" style="color:var(--sub)">Rapor alınamadı: '
        + esc(err && err.message ? err.message : 'bağlantı hatası') + '</div></div>';
    }
  }
  raporYukleniyor = false;
}

/* ——— EKRAN ACILISI ———
   ⚠️⚠️ ADRES SECILI SITEDEN GELIYOR, kullanicidan DEGIL. Rapor "su an baktigin
      site" hakkinda; ikinci bir adres alani koymak, panelde iki ayri "hangi
      site" kaynagi uretirdi.
   ⚠️ SITE DEGISINCE BELLEK DUSURULUYOR (`raporSiteKimligi`): yoksa ekran
      onceki sitenin raporunu gosterir ve bu, panelin sessizce yanlis veri
      basmasi demektir.
   ⚠️ SITE HIC YOKSA (kurulum tamamlanmamis) rapor cizilmiyor ve sebebi
      yaziliyor; bos bir skor karti "0 puan" gibi okunurdu. */
var raporSiteKimligi = null;

/** Panelin seçili sitesinin adresi; yoksa boş. */
function raporSeciliAdres(){
  /* ⚠️ `selectedTenantUrl` kimlikle AYNI yerde yazılıyor (`panel/06-veri.js`);
     gerekçesi o değişkenin tanımında. Burada ikinci bir kaynak aramak (site
     listesini yeniden çekmek) aynı veriyi iki yerden okumak olurdu. */
  return (typeof selectedTenantUrl !== 'undefined' && selectedTenantUrl) ? String(selectedTenantUrl) : '';
}

/**
 * Bulgu ayrıntıları bu pakette kilitli mi?
 *
 * ⚠️⚠️ KILIT KARARI `injector` BAYRAĞINDAN DEĞİL, `contentDrafts`TAN: ikisi de
 *    ücretsiz kademede kapalı ama injector "siteye kod basma" hakkı, rapor
 *    ayrıntısı ise bir İÇERİK çıktısı. Yanlış bayrağa bağlamak, bir gün kod
 *    basma kapısı değişince raporun da sessizce açılması demekti.
 * ⚠️ `null` (bilinmiyor) KİLİTLİ SAYILMIYOR: yetki bilgisi henüz gelmemişken
 *    müşteriye "kilitli" demek, ödediği hâlde kilit görmesi demek olurdu.
 *    Yanlış yöne düşen hata burada müşteri lehine.
 */
function raporKilitliMi(){
  if (typeof panelOzellikAcik !== 'function') return false;
  /* ⚠️⚠️ KENDİ BAYRAĞINA BAĞLANDI (2026-10-05). Burada `contentDrafts`
     okunuyordu, yani İÇERİK ÜRETİM hakkına bakıp RAPOR AYRINTISINA karar
     veriliyordu. Yukarıdaki not zaten "yanlış bayrağa bağlamak, bir gün kod
     basma kapısı değişince raporun da sessizce açılması demekti" diyordu;
     aynı tuzak içerik kapısı için de geçerliydi.
     ⚠️ Artık üç kademe var: ücretsiz ve Başlangıç TEMEL rapor, üstteki iki
        paket AYRINTILI (`config/plans.js` -> `raporDetayi`). */
  const acik = panelOzellikAcik('raporDetayi');
  return acik === false;
}

/* ⚠️ BİR KEZ BAĞLANIYOR: `raporEkraniAcildi` her ekran açılışında koşuyor ve
   işaretsiz bırakılsaydı her açılışta bir dinleyici daha eklenirdi (aynı
   tıklamada iki yazdırma penceresi). */
function raporPdfDugmesiniBagla(){
  const d = byId('raporPdf');
  if (!d || d.dataset.wired) return;
  d.dataset.wired = '1';
  d.addEventListener('click', function(){
    /* Yazdırma kuralları ekranı rapora indiriyor (`@media print`,
       public/app.html). Burada ayrı bir pencere açmıyoruz: yeni sekmede
       raporu yeniden kurmak ikinci bir istek ve ikinci bir çizim yolu
       demekti, ikisi de bayatlayabilir. */
    window.print();
  });
}

function raporEkraniAcildi(){
  const kilitli = raporKilitliMi();
  raporPdfDugmesiniBagla();
  const rozet = byId('raporPaketRozet');
  if (rozet){
    rozet.className = 'badge ' + (kilitli ? 'no' : 'ok');
    rozet.innerHTML = '<span class="pt"></span>' + (kilitli ? 'Temel rapor' : 'Ayrıntılı rapor');
  }

  const adres = raporSeciliAdres();
  const altBaslik = byId('raporAltBaslik');
  if (altBaslik && adres) altBaslik.textContent = adres.replace(/^https?:\/\//, '').replace(/\/$/, '');

  if (!adres){
    const kap = byId('raporGovde');
    if (kap){
      kap.innerHTML = '<div class="card"><div class="s" style="color:var(--sub)">Rapor için önce bir site eklemelisiniz. Kurulumu tamamlayınca rapor burada çıkar.</div></div>';
    }
    return;
  }

  const kimlik = (typeof selectedTenantId !== 'undefined') ? selectedTenantId : null;
  if (raporSonVeri && raporSiteKimligi === kimlik){
    raporCiz(raporSonVeri, kilitli);
    return;
  }
  raporSiteKimligi = kimlik;
  raporSonVeri = null;
  raporVerisiniYukle(adres, kilitli);
}
