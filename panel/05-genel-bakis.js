/* ═══════════ PANEL KAYNAĞI · PARÇA 5/9 · GENEL BAKIŞ ═══════════
   Genel bakış markup’ı (renderOverview), KPI yükleme, yetki kapıları, rakip cümleleri, hata bantları.

   ⚠️⚠️ BU DOSYA TEK BAŞINA SERVİS EDİLMİYOR. `panel/` altındaki dokuz parça
      sunucu açılışında SIRAYLA birleştirilip tek adresten veriliyor:
      `/app.js`. Birleştirme `server.js` -> `PANEL_PARCALARI` listesinde.
      Tarayıcıya giden dosya bölünmeden önceki `public/app.js` ile birebir
      aynı; bölme yalnız KAYNAĞI okunur kılmak için.

   ⚠️⚠️ SIRA ANLAMLI, DOSYA ADINDAKİ NUMARA SÜS DEĞİL. Parçalar tek bir küresel
      kapsamı paylaşıyor (import/export YOK) ve dosyanın en sonundaki açılış
      bloğu (`route()`, `sadeDogrulamaKur()`) her şeyin tanımlı olmasına
      güveniyor. Yeni parça eklersen numarayı ve `server.js` listesini
      birlikte güncelle; nöbetçi test ikisinin eşleştiğini kolluyor.

   ⚠️ KLASÖR `public/` ALTINDA DEĞİL, BİLEREK: `express.static` orayı olduğu
      gibi yayınlıyor; parçalar public'te olsaydı aynı kaynak ikinci bir
      adresten de (robots'ta yasaklanmamış hâlde) okunabilirdi.
*/
// ───────────────────────── Router ─────────────────────────
// PANEL YENİDEN TASARIM (08-13 sonrası): tek ekran (`renderOverview`) içinde
// `#screens` altındaki `.screen[data-screen]` bölümleri; geçiş `ovSwitch` ile.
// ⚠️ 08-19: buradaki eski not "renderDashboard/renderTenant/renderBilling kodda
//    durur ama route'ta bypass edilir" diyordu. Doğruydu ve tam bu yüzden o
//    fonksiyonlar SİLİNDİ (ölçüm: 3.400+ satır her açılışta tarayıcıya iniyordu,
//    hiçbiri çizilmiyordu). Geri dönüş yolu artık sürüm geçmişinde; buraya
//    "geçici" diye kod bırakma.
// ── PANEL YENİDEN TASARIM: prototype-panel-topnav.html birebir kopya (overview ekrani).
// .okp altinda scoped CSS app.html'de. Statik veri (sonra canli veriye baglanacak). #screens + .okp kapatilir.
function renderOverview(){
  chrome(false);
  _visPencere = 7; // taze markup: seçici Haftalık'ta açılıyor, etiket de onunla uyumlu kalsın
  // Panel kendi zeminini boyar ve ortalamayı iç kapları yapar → `#view`'in
  // max-width/mx-auto/padding sınırını kaldır, yoksa iki yanda body zemini şerit olarak
  // görünür (farklı --page yüzünden dikiş olarak). Ayrıntı: app.html `#view.view-bleed`.
  view().classList.add('view-bleed');
  view().innerHTML = `<div class="okp">
  <!-- ═══════════ SOL KENAR ÇUBUĞU (tasarım referansı A1) ═══════════
       ⚠️⚠️ GEZİNME YATAY ŞERİTTEN SOL ÇUBUĞA TAŞINDI. Referans dizisinin
          tamamı sol çubuklu ve gerekçesi ölçülmüştü: sekiz sekme yatay şeritte
          1400px altında kayıyordu ve son sekme görüntü dışında kalıyordu
          (09-06 ölçümü, eski gerekçe bu dosyada duruyordu). Dikey çubukta
          sekme sayısı genişlik sorunu değil.
       ⚠️ SINIF ADI ".nav" DEĞİŞMEDİ, BİLEREK: plan kilidi
          (navKilidiniUygula) ve aktif-sekme senkronu (ovSwitch) bu seçiciyle
          çalışıyor, nöbetçi de sekme sayısını ".nav" üzerinden sayıyor.
          Taşınan şey konum ve görünüm; sözleşme aynı.
       ⚠️ GRUP BAŞLIKLARI "<div>", "<a>" DEĞİL: ".nav a[data-screen]" sayımına
          karışmamaları gerekiyor.
       ⚠️ Gruplama referanstan KOPYALANAMADI (referansın Agents/Money/Rules/
          Record başlıklarının bizde karşılığı yok, docs/referans/
          panel-tasarim/README.md bölüm G). Bizim ekseni: önce ölçüm, sonra
          iyileştirme, sonra kurulum.
       UYARI: bu yoruma TERS TIRNAK koyma; şablon dizesi erken kapanır. -->
  <aside class="sidebar" id="sidebar">
    <div class="sb-brand">
      <a href="/dashboard" class="brand"><img class="logo-swap is-light" src="/img/logo-okami.svg" alt="Okami" width="105" height="40"><img class="logo-swap is-dark" src="/img/logo-okami-light.svg" alt="" aria-hidden="true" width="105" height="40"></a>
      <!-- ⚠️⚠️ DARALTMA DÜĞMESİ (referans A1, marka satırının sağ ucu).
           Süs değil: çubuk ikon-only hâline iniyor ve tercih hatırlanıyor.
           ⚠️ ETİKETLER GİZLENİNCE İKONLAR TEK BAŞINA KALIYOR, o yüzden her
              öğeye "title" yazılıyor; ikon tek başına bir bölümün adını
              söylemiyor ve çubuk daraltılmışken kullanıcı tahmin etmek
              zorunda kalırdı.
           ⚠️ TERCİH "localStorage"DA ve okuma try/catch içinde: gizli
              pencerede ve site verisi kapalıyken erişim FIRLATIYOR, panelin
              tamamını kabuk çizilirken düşürürdü.
           UYARI: bu yoruma TERS TIRNAK koyma. -->
      <button type="button" class="sb-fold" id="sbFoldBtn" aria-label="Menüyü daralt" aria-expanded="true" title="Menüyü daralt">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2.5"/><path d="M9.5 4v16"/></svg>
      </button>
    </div>
    <nav class="nav" aria-label="Panel bölümleri">
      <a href="#" class="active" data-screen="overview" title="Genel Bakış"><span class="ic"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3.5" y="3.5" width="7" height="7" rx="1.5"/><rect x="13.5" y="3.5" width="7" height="7" rx="1.5"/><rect x="3.5" y="13.5" width="7" height="7" rx="1.5"/><rect x="13.5" y="13.5" width="7" height="7" rx="1.5"/></svg></span><span class="tx">Genel Bakış</span></a>
      <div class="nav-grp">Ölçüm</div>
      <a href="#" data-screen="visibility" title="AI Görünürlük"><span class="ic"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2.5 12s3.5-6 9.5-6 9.5 6 9.5 6-3.5 6-9.5 6-9.5-6-9.5-6Z"/><circle cx="12" cy="12" r="2.5"/></svg></span><span class="tx">AI Görünürlük</span></a>
      <div class="nav-alt" data-alt="visibility" hidden>
        <a href="#" class="nav-alt-item" data-screen="visibility" data-sub="motorlar" title="Motorlar"><span class="ic"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7z"/><circle cx="12" cy="12" r="3"/></svg></span><span class="tx">Motorlar</span></a>
        <a href="#" class="nav-alt-item" data-screen="visibility" data-sub="kaybedilen" title="Kaybedilenler"><span class="ic"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h16.9a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/><path d="M12 9v4M12 17h.01"/></svg></span><span class="tx">Kaybedilenler</span></a>
        <a href="#" class="nav-alt-item" data-screen="visibility" data-sub="gorevler" title="Görevler"><span class="ic"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M9 5H7a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2"/><rect x="9" y="3" width="6" height="4" rx="1"/><path d="m9 14 2 2 4-4"/></svg></span><span class="tx">Görevler</span></a>
        <a href="#" class="nav-alt-item" data-screen="visibility" data-sub="kaynaklar" title="Kaynaklar"><span class="ic"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M9 17H7A5 5 0 0 1 7 7h2M15 7h2a5 5 0 0 1 0 10h-2M8 12h8"/></svg></span><span class="tx">Kaynaklar</span></a>
        <a href="#" class="nav-alt-item" data-screen="visibility" data-sub="kalite" title="Kalite"><span class="ic"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="m9 12 2 2 4-4"/><circle cx="12" cy="12" r="9"/></svg></span><span class="tx">Kalite</span></a>
        <a href="#" class="nav-alt-item" data-screen="visibility" data-sub="huni" title="Huni"><span class="ic"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polygon points="22 3 2 3 10 12.46 10 19 14 21 14 12.46 22 3"/></svg></span><span class="tx">Huni</span></a>
        <a href="#" class="nav-alt-item" data-screen="visibility" data-sub="trafik" title="Trafik"><span class="ic"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="m3 17 6-6 4 4 8-8"/><path d="M21 7v4h-4"/></svg></span><span class="tx">Trafik</span></a>
        <a href="#" class="nav-alt-item" data-screen="visibility" data-sub="sorgular" title="Sorgular"><span class="ic"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="7"/><path d="m21 21-4.3-4.3"/></svg></span><span class="tx">Sorgular</span></a>
      </div>
      <a href="#" data-screen="competitors" title="Rakipler"><span class="ic"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" aria-hidden="true"><path d="M4 20.5v-6h4.5v6"/><path d="M9.75 20.5V9h4.5v11.5"/><path d="M15.5 20.5v-8H20v8"/><path d="M2.5 20.5h19"/></svg></span><span class="tx">Rakipler</span></a>
      <a href="#" data-screen="rapor" title="Rapor"><span class="ic"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4.5" y="3" width="15" height="18" rx="2"/><path d="M8 16v-2M12 16v-5M16 16v-3M7.5 18.5h9"/></svg></span><span class="tx">Rapor</span></a>
      <div class="nav-grp">İyileştirme</div>
      <a href="#" data-screen="seo" title="SEO"><span class="ic"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5"/><path d="m15.5 15.5 4.5 4.5"/><path d="M8 11.5v2M10.5 8.5v5M13 10v3.5"/></svg></span><span class="tx">SEO</span></a>
      <div class="nav-alt" data-alt="seo" hidden>
        <a href="#" class="nav-alt-item" data-screen="seo" data-sub="sayfa" title="Sayfa Denetimi"><span class="ic"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/><path d="M9 15h6M9 11h3"/></svg></span><span class="tx">Sayfa Denetimi</span></a>
        <a href="#" class="nav-alt-item" data-screen="seo" data-sub="teknik" title="Teknik &amp; Sıralama"><span class="ic"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 3v18h18"/><path d="m7 14 4-4 3 3 5-6"/></svg></span><span class="tx">Teknik &amp; Sıralama</span></a>
        <a href="#" class="nav-alt-item" data-screen="seo" data-sub="otorite" title="Otorite &amp; Erişim"><span class="ic"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg></span><span class="tx">Otorite &amp; Erişim</span></a>
      </div>
      <a href="#" data-screen="content" title="İçerik"><span class="ic"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" aria-hidden="true"><path d="M5 3.5h9l5 5V20.5H5z"/><path d="M14 3.5v5h5"/><path d="M8.5 13h7M8.5 16.5h4.5"/></svg></span><span class="tx">İçerik</span></a>
      <div class="nav-alt" data-alt="content" hidden>
        <a href="#" class="nav-alt-item" data-screen="content" data-sub="firsatlar" title="Fırsatlar"><span class="ic"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="4"/></svg></span><span class="tx">Fırsatlar</span></a>
        <a href="#" class="nav-alt-item" data-screen="content" data-sub="taslaklar" title="Taslaklar"><span class="ic"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/></svg></span><span class="tx">Taslaklar</span></a>
        <a href="#" class="nav-alt-item" data-screen="content" data-sub="boost" title="İyileştirmeler"><span class="ic"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M13 2 3 14h7l-1 8 10-12h-7z"/></svg></span><span class="tx">İyileştirmeler</span></a>
      </div>
      <a href="#" data-screen="studio" title="Studio"><span class="ic"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" aria-hidden="true"><path d="M12 3.5 4 8v8l8 4.5 8-4.5V8z"/><path d="m4 8 8 4.5L20 8"/><path d="M12 12.5v8"/></svg></span><span class="tx">Studio</span></a>
      <div class="nav-alt" data-alt="studio" hidden>
        <a href="#" class="nav-alt-item" data-screen="studio" data-sub="genel" title="Genel Bakış"><span class="ic"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="7" height="9" rx="1.5"/><rect x="14" y="3" width="7" height="5" rx="1.5"/><rect x="14" y="12" width="7" height="9" rx="1.5"/><rect x="3" y="16" width="7" height="5" rx="1.5"/></svg></span><span class="tx">Genel Bakış</span></a>
        <a href="#" class="nav-alt-item" data-screen="studio" data-sub="sayfalar" title="Sayfalar"><span class="ic"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/><path d="M9 13h6M9 17h4"/></svg></span><span class="tx">Sayfalar</span></a>
        <a href="#" class="nav-alt-item" data-screen="studio" data-sub="marka" title="Marka Profili"><span class="ic"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 3 4 6v6c0 4.4 3.2 8.2 8 9 4.8-.8 8-4.6 8-9V6z"/><path d="m9 12 2 2 4-4"/></svg></span><span class="tx">Marka Profili</span></a>
        <a href="#" class="nav-alt-item" data-screen="studio" data-sub="baglanti" title="Bağlantılar"><span class="ic"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M9 17H7A5 5 0 0 1 7 7h2M15 7h2a5 5 0 0 1 0 10h-2M8 12h8"/></svg></span><span class="tx">Bağlantılar</span></a>
      </div>
      <div class="nav-grp">Kurulum</div>
      <a href="#" data-screen="setup" title="Kurulum"><span class="ic"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" aria-hidden="true"><path d="M9 3.5v5M15 3.5v5"/><path d="M6.5 8.5h11v4a5.5 5.5 0 0 1-11 0z"/><path d="M12 18v3"/></svg></span><span class="tx">Kurulum</span></a>
      <!-- Komuta girisi yayindan kaldirildi; gerekce komuta-dortlusu notunda. -->
    </nav>
    <div class="sb-foot">
      <!-- ⚠️ REFERANSTAKİ KIRMIZI ÇERÇEVELİ KUTUNUN KARŞILIĞI (Emergency
           controls). Referansta bu bir NAV ÖĞESİ, anahtarın kendisi değil;
           burada da öyle: Ayarlar > Güvenlik'e gidiyor, oradaki
           #oturumlariKapat düğmesi gerçek işi yapıyor. İkinci bir yüzeye
           ikinci bir çağrı yazılmadı; iki yüzey iki durum demek.
           ⚠️ ".nav" DIŞINDA: içinde olsaydı sekme sayısı dokuza çıkar ve
              nöbetçi (test/panel-free-nav-kilidi.test.js) düşerdi.
           UYARI: bu yoruma TERS TIRNAK koyma. -->
      <button type="button" class="sb-acil" data-screen="settings" data-sub="guvenlik">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" aria-hidden="true"><path d="M12 9v4"/><path d="M12 16.5h.01"/><path d="M10.3 3.9 2.6 17.4A1.6 1.6 0 0 0 4 19.8h16a1.6 1.6 0 0 0 1.4-2.4L13.7 3.9a1.6 1.6 0 0 0-2.8 0z"/></svg>
        <span>Güvenlik ve oturumlar</span>
      </button>
      <!-- ⚠️⚠️ KULLANICI KARTI ÜST ÇUBUKTAN ÇUBUĞUN DİBİNE TAŞINDI (referans A1
           en alt bloğu). İki ölçülmüş kazanç: (1) üst sağdaki ".who" kutusunun
           genişlik sınırı yoktu ve uzun bir şirket adı yatay sekme şeridinden
           100px'e kadar yer alıyordu (09-06 ölçümü, gerekçe eski nav yorumunda
           yazılıydı); şerit gidince o baskı da gitti. (2) Referansta hesap
           kimliği her zaman çubuğun dibinde.
           ⚠️ KİMLİKLER DEĞİŞMEDİ (#profileBtn / .av / #topWho / #pmenu):
              bindAccount bunları kimlikle buluyor, açılır yazıcı da
              ("acilirAcKapa") #pmenu'yu adıyla tanıyor.
           ⚠️ MENÜ YUKARI AÇILIYOR: çubuğun dibinde aşağı açılan bir menü
              görüntünün dışında kalır. Kural app.html'de ".sb-foot .pmenu".
           UYARI: bu yoruma TERS TIRNAK koyma. -->
          <div class="profile" id="profileBtn">
            <span class="av">?</span>
            <span class="who" id="topWho"><b>—</b><span></span></span>
            <svg class="cv" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="m6 9 6 6 6-6"/></svg>
            <div class="pmenu" id="pmenu">
              <a href="#" data-screen="profile"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/></svg> Profil</a>
              <a href="#" data-screen="settings"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.38a2 2 0 0 0-.73-2.73l-.15-.09a2 2 0 0 1-1-1.74v-.51a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"/><circle cx="12" cy="12" r="3"/></svg> Ayarlar</a>
              <a href="#" data-screen="billing"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 10h18"/></svg> Faturalandırma</a>
              <a href="#" data-screen="rehber"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/></svg> Rehber</a>
              <div class="sep"></div>
              <a href="#" class="danger" id="logoutLink"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="m16 17 5-5-5-5"/><path d="M21 12H9"/></svg> Çıkış yap</a>
            </div>
          </div>
    </div>
  </aside>

  <!-- ═══════════ TELEFON BAŞLIK SATIRI (tasarım referansı, mobil) ═══════════
       Kullanıcı kararı (10-04): "üst çubuk olmayacak, her şey tamamen bu
       olacak." Referansın üç mobil ekranında da tek bir başlık satırı var ve
       her ekranda aynı: solda avatar + iki satır, sağda dönem kapsülü. Başka
       çubuk yok.

       ⚠️⚠️ ÜST ÇUBUK SİLİNMİYOR, TELEFONDA GİZLENİYOR. Tablet ve masaüstü
          onu kullanmaya devam ediyor; bu satır yalnız 672px altında onun
          yerine geçiyor. İkisi aynı anda GÖRÜNMÜYOR.
       ⚠️⚠️ ÜST ÇUBUĞUN TAŞIDIĞI HİÇBİR ŞEY KAYBOLMUYOR. Tema, bildirim,
          profil menüsü ve çıkış avatarın çekmecesine giriyor; okunmamış
          bildirim sayısı avatarın rozetinde. Marka telefonda gösterilmiyor,
          referansta da yok.
       ⚠️ ÜÇ AYRI DOKUNMA HEDEFİ: avatar (hesap), ad bloğu (site değiştirici),
          dönem kapsülü (dönem). Üçü de 44px dokunma hedefi taşıyor; avatarın
          görünen dairesi 36px, hedefi görünmez payla büyütülüyor.
       ⚠️ İÇİ MARKUP'TA BOŞ: ad, alt satır ve rozet bağlayıcılardan geliyor.
          Buraya site adı ya da rakam yazma.
       UYARI: bu yoruma TERS TIRNAK koyma. -->
  <header class="mbas" id="mobilBaslik">
    <button type="button" class="mb-av" id="mbHesap" aria-label="Hesap ve ekran eylemleri" aria-haspopup="dialog">
      <!-- ⚠️ BOŞ BAŞLIYOR, "?" DEĞİL: soru işareti marka renkli bir dairede
           arıza gibi okunuyordu (kullanıcı bildirimi, 10-05). Baş harfleri
           06-veri.js'teki avatarYaz yazıyor (masaüstü çipiyle AYNI yazıcı);
           yazılamazsa nötr yer tutucu CSS'ten geliyor
           (.okp .mbas .mb-av .av:empty).
           UYARI: bu yoruma TERS TIRNAK koyma. -->
      <span class="av" id="mbAvatar"></span>
      <span class="mb-rozet" id="mbRozet" hidden></span>
    </button>
    <button type="button" class="mb-kimlik" id="mbSite" aria-label="Siteyi değiştir" aria-haspopup="dialog">
      <b id="mbSiteAd">—</b><span>izlenen site</span>
    </button>
    <!-- ⚠️⚠️ DÖNEM ÇİPİ, ÜÇ PARÇALI HAP DEĞİL. Hap (Günlük|Haftalık|Aylık)
         telefonda 180px ve başlık satırını 79px'e çıkarıyordu (ölçüldü);
         referansın başlığında sağda TEK kapsül var. Çip aktif dönemi yazıyor,
         dokununca çekmece üçünü listeliyor.
         ⚠️ KENDİ DURUMU YOK: metni açık ekranın kendi hap düğmelerinden
            okuyor, seçim de o düğmeye tıklayarak yapılıyor. İkinci bir
            "hangi dönem" durumu tutulsaydı biri bayatlardı.
         UYARI: bu yoruma TERS TIRNAK koyma. -->
    <button type="button" class="mb-donem" id="mbDonem" aria-haspopup="dialog" hidden>
      <span id="mbDonemAd">—</span>
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>
    </button>
  </header>

  <div class="kabuk">
  <!-- ÜST ÇUBUK: arama solda ve geniş, sağ taraf durum alanı (referans A2) -->
  <header class="topbar">
    <div class="topbar-inner">
      <button class="hamb" id="hambBtn" aria-label="Menü"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 6h16M4 12h16M4 18h16"/></svg></button>
      <!-- ⚠️⚠️ MARKA DAR EKRANDA ÜST ÇUBUKTA. Masaüstünde logo sol kenar
           çubuğunun tepesinde (referans A1) ama çubuk 1176px altında gizli;
           bu satır olmasaydı telefonda ve tablette panelin HİÇBİR yerinde
           logo kalmıyordu (ölçüldü: hamburger, tema, zil ve kullanıcı kartı
           dışında üst çubuk boş).
           ⚠️ İKİ LOGO AMA TEK DURUM: logo durağan bir görsel, site seçici ya
              da kullanıcı kartı gibi bayatlayacak bir verisi yok. Aynı karar
              mobil çekmecede de verilmişti (.dbrand).
           UYARI: bu yoruma TERS TIRNAK koyma. -->
      <a href="/dashboard" class="brand brand-dar"><img class="logo-swap is-light" src="/img/logo-okami.svg" alt="Okami" width="79" height="30"><img class="logo-swap is-dark" src="/img/logo-okami-light.svg" alt="" aria-hidden="true" width="79" height="30"></a>
      <!-- ═══════════ ARAMA (referans A2) ═══════════
           ⚠️⚠️ İKİ ÖLÜ CSS BLOĞU CANLANDI, YENİ STİL YAZILMADI. app.html'de
              ".okp .search" (odak halkası, kbd rozeti, 1176px altında 150px'e
              inme) ve ".okp .kbar / .kpanel / .kfield / .klist / .kcat /
              .kitem" (komut paleti, 11 kural) duruyordu ama HİÇBİRİNİN
              markup'ı yoktu: panel prototipten porte edilirken stiller
              geldi, yüzeyler gelmedi. Ölçüldü (10-04): panel kaynağında
              "kbar", "kfield", "kitem" ve "search" sınıfları sıfır kez
              kullanılıyordu. Referansın üst çubuğundaki geniş arama tam bu
              kuralların tarif ettiği şey.
           ⚠️⚠️ DÜĞME ÖLÜ DEĞİL: paleti açıyor ve palet gerçekten gezindiriyor
              (sekiz bölüm + hesabın siteleri). Kısayol da gerçek: ⌘K / Ctrl+K.
              Dead-control nöbetçisi (test/panel-olu-kontroller.test.js) tam bu
              yüzden var; tıklanabilir ama hiçbir şey yapmayan bir alan
              eklenmedi.
           ⚠️ ALAN DEĞİL DÜĞME: ikinci bir metin kutusu ikinci bir arama durumu
              demek ve biri bayatlar. Yazma işi paletin kendi alanında.
           UYARI: bu yoruma TERS TIRNAK koyma. -->
      <button type="button" class="search" id="aramaAc" aria-label="Panelde ara (Command K)">
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>
        <span class="ph">Ekran, site ya da sorgu ara</span>
        <kbd>⌘K</kbd>
      </button>
      <div class="top-right">
        <!-- Tema anahtarı. Panelde HİÇ yoktu: tek data-theme-toggle düğmesi eski kabuktaydı
             (<header id="topbar">) ve panel chrome(false) ile onu gizliyor → kullanıcı işletim
             sisteminin temasına mahkûm kalıyordu. Etiket/ikon/tıklama işini var olan
             bindThemeControls + syncThemeControls yürütür; burada yalnız kancalar duruyor. -->
        <button class="iconbtn" data-theme-toggle title="Tema değiştir" aria-label="Tema değiştir"><span data-theme-icon data-theme-icon-svg></span></button>
        <div class="dd-wrap">
          <!-- ⚠️⚠️ NOKTA DEĞİL SAYI (referans A1'deki "Approvals (7)" rozetinin
               bizdeki karşılığı). Referans o rozeti bir GEZİNME ÖĞESİNE
               koyuyor; bizde "seni bekleyen iş" sayısı bir ekranda değil
               bildirim listesinde duruyor, yani rozetin doğru yeri zil.
               ⚠️ BU DEĞİŞİKLİĞİ KODUN KENDİ YORUMU İSTİYORDU: loadNotifications
                  içinde "Nokta 7px, içine rakam sığmıyor; görsel sayı
                  istenirse rozetin boyutu da değişmeli" yazıyordu. Rozet
                  büyütüldü, sayı artık görünür.
               ⚠️ SINIF ADI ".dot" DEĞİŞMEDİ: loadNotifications onu bu adla
                  buluyor ve hata dalında BİLEREK dokunmuyor (gizlemek
                  "okunmamış yok" demenin sessiz hâli olurdu).
               ⚠️ 9'DAN SONRASI "9+": iki haneli bir sayı 38px'lik düğmenin
                  köşesinden taşıyor ve zil ikonunu örtüyor.
               UYARI: bu yoruma TERS TIRNAK koyma. -->
          <button class="iconbtn" id="bellBtn" title="Bildirimler"><span class="dot" style="display:none"></span>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 8a6 6 0 1 0-12 0c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.7 21a2 2 0 0 1-3.4 0"/></svg>
          </button>
          <div class="dd notif-dd" id="notifDD">
            <!-- 08-14: ETIKET ILE DAVRANIS AYRISMISTI, IKISI DE DUZELDI.
                 Uc eskiden resolved:true yaziyordu; ayni kosul portfoydeki
                 uyari rozetini ve anomali dedupe penceresini de besliyor, yani
                 "okundu" diyen dugme ACIK uyarilari kapatiyordu. Ayni gun
                 sunucu tarafi AnomalyLog.readAt alanina gecti ve resolved'a
                 dokunmuyor; etiket artik gercegi soyluyor.
                 UYARI: etiketi degistirmeden once ucun hangi alani yazdigina
                 bak (controllers/dashboardController.js markNotificationsRead).
                 UYARI: bu yoruma TERS TIRNAK koyma. -->
            <div class="dd-h"><b>Bildirimler</b><span title="Uyarıları okundu işaretler; çözülmemiş uyarılar portföyde görünmeye devam eder.">Tümünü okundu işaretle</span></div>
          </div>
        </div>
        <!-- ═══════════ CANLI DURUM ROZETİ (referans A2 sağ taraf) ═══════════
             ⚠️⚠️ SAĞ TARAF HER EKRANDA YOK: referansın cüzdan detayında bu rozet
                ve zil var, sihirbazında ve onay detayında İKİSİ DE yok
                (docs/referans/panel-tasarim/README.md, A2 tablosu). Panelde
                sihirbaz ayrı bir adreste (SIHIRBAZ_ADRESI) ve bu kabuğu hiç
                kullanmıyor, yani kural kendiliğinden tutuyor.
             ⚠️ İÇİ MARKUP'TA BOŞ ve rozet GİZLİ başlıyor: sayıyı
                bindTenantPicker yazıyor (panel/06-veri.js). Buraya rakam yazma;
                bu depoda prototip rakamı iki kez canlıya çıktı.
             UYARI: bu yoruma TERS TIRNAK koyma. -->
        <span class="livepill" id="livePill" hidden><span class="pt"></span><span id="livePillTx"></span></span>
        <!-- ⚠️⚠️ KULLANICI KARTININ DAR EKRANDAKİ YERİ. Kart masaüstünde sol
             çubuğun dibinde (referans A1), ama çubuk 1176px altında gizli ve
             TELEFONDA çekmece de gizli (08-29 kullanıcı kararı): kart orada
             kalsaydı dar ekranda Profil, Ayarlar, Faturalandırma ve ÇIKIŞ'a
             ulaşan hiçbir yol kalmazdı. Ölçülmüş kafes, kenar durum değil.
             ⚠️ İKİNCİ BİR KART KOPYALANMADI: tek #profileBtn düğümü iki yuva
                arasında TAŞINIYOR (profilYeriniAyarla). İki kart iki ayrı
                durum demek ve biri bayatlar; aynı gerekçe site seçicisinde de
                yazılı.
             UYARI: bu yoruma TERS TIRNAK koyma. -->
        <span class="profil-yuva" id="profilYuvasi"></span>
      </div>
    </div>
  </header>

  <!-- Mobil drawer -->
  <div class="drawer-bd" id="drawerBd"></div>
  <aside class="drawer" id="drawer">
    <div class="dbrand"><img class="logo-swap is-light" src="/img/logo-okami.svg" alt="Okami" width="79" height="30"><img class="logo-swap is-dark" src="/img/logo-okami-light.svg" alt="" aria-hidden="true" width="79" height="30"></div>
    <a href="#" class="active" data-screen="overview">Genel Bakış</a>
    <a href="#" data-screen="visibility">AI Görünürlük</a>
    <a href="#" data-screen="rapor">Rapor</a>
    <a href="#" data-screen="seo">SEO</a>
    <a href="#" data-screen="content">İçerik</a>
    <a href="#" data-screen="studio">Studio</a>
    <a href="#" data-screen="competitors">Rakipler</a>
    <!-- Komuta girisi yayindan kaldirildi; gerekce ust navbarda. -->
    <a href="#" data-screen="setup">Kurulum</a>
  </aside>

  <!-- ALT GEZINME CUBUGU (yalniz telefon + dokunmatik; kosul CSS'te).
       NEDEN VAR (08-29 olcumu): panelde gezinme TEK yoldan yapiliyordu, sol
       ustteki hamburger. Her ekran degisimi iki dokunus (menuyu ac, ogeyi sec)
       ve hedef ekranin sol UST kosesi, yani basparmagin en uzak noktasi.
       UYARI 1: TUM BOLUMLER BURADA, "Menu" ogesi YOK (kullanici karari,
         08-29: "menu kismi olmasin, tum kisimlar alttaki seylerde olsun").
         Sigmayinca iPhone kamera modu secici gibi YATAY KAYIYOR. Yani telefonda
         cekmece de sol ustteki hamburger de gereksiz; ikisi de gizleniyor.
         Cekmece 672-1176px araliginda YERINDE DURUYOR: orada alt cubuk yok ve
         ust navbar da gizli, yani cekmece o araligin tek gezinme yolu.
       UYARI 2: SIRA CEKMECEYLE AYNI ve oyle kalmali. Iki yuzey ayni bolumleri
         farkli sirada gosterirse kullanici her gecisde yeniden ariyor.
       UYARI 3: bu bir DORDUNCU gezinme yuzeyi. navKilidiniUygula() plan
         kilitli ekranlari uc yuzeyden siliyordu (nav, drawer, footer); bu
         cubuk da o listeye eklendi. Cubuk artik telefonun TEK gezinme yolu
         oldugu icin bu kapinin onemi de artti.
       UYARI 4: aktif durum ovSwitch icinde ayrica senkronlaniyor; yalnizca
         markup'a active yazmak yetmez. Ustelik aktif oge KAYDIRILARAK ortaya
         getiriliyor, yoksa derin baglantiyla acilan bir ekranin sekmesi
         goruntunun disinda kalir ve cubuk "yanlis yerdesin" der.
       UYARI 5: bu yoruma TERS TIRNAK koyma. -->
  <nav class="tabbar" id="tabbar" aria-label="Bolumler">
    <a href="#" class="active" data-screen="overview">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3.5" y="3.5" width="7" height="7" rx="1.5"/><rect x="13.5" y="3.5" width="7" height="7" rx="1.5"/><rect x="3.5" y="13.5" width="7" height="7" rx="1.5"/><rect x="13.5" y="13.5" width="7" height="7" rx="1.5"/></svg>
      <span>Genel</span></a>
    <a href="#" data-screen="visibility">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2.5 12s3.5-6 9.5-6 9.5 6 9.5 6-3.5 6-9.5 6-9.5-6-9.5-6Z"/><circle cx="12" cy="12" r="2.5"/></svg>
      <span>Görünürlük</span></a>
  <!-- ═══════════ TELEFONDA BİRİNCİL EYLEM (referans E7) ═══════════
       Referansın mobil ekranlarında alt çubuğun ortasında yuvarlak bir birincil
       düğme var. Bizim alt çubuğumuzda sekiz bölüm kayıyor (08-29 kullanıcı
       kararı: "tüm kısımlar alttaki şeylerde olsun"), yani ortaya düğme koymak
       iki bölümü örterdi; düğme çubuğun ÜSTÜNDE, sağ köşede duruyor.

       ⚠️⚠️ KENDİ MANTIĞI YOK, VEKİL. Hero'daki "Yeni Tarama" düğmesine
          tıklamayı iletiyor. İkinci bir "data-panel-action="scan"" yazılsaydı
          bağlayıcı İKİ düğmeye birden "runScan" bağlardı ve ikisi birbirinin
          durumunu bilmezdi: biri "Taranıyor…" derken öbürü hâlâ basılabilir
          olurdu. Vekilde tek bağlı kontrol var; o devre dışıysa tıklama
          kendiliğinden hiçbir şey yapmıyor.
       ⚠️ YALNIZ GENEL BAKIŞ'TA: taramanın ilerleme şeridi (#ovScanStatus)
          o ekranın hero'sunda. Başka bir ekranda düğmeyi göstermek,
          kullanıcıyı göremeyeceği bir ilerlemeye tıklatmak olurdu. Kapı CSS'te
          (".okp[data-ekran="overview"]"), "ovSwitch" özniteliği yazıyor.
       UYARI: bu yoruma TERS TIRNAK koyma. -->
    <button type="button" class="fab" id="fabTara" aria-label="Yeni tarama başlat" title="Yeni tarama">
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 3H5a2 2 0 0 0-2 2v3M16 3h3a2 2 0 0 1 2 2v3M3 16v3a2 2 0 0 0 2 2h3M21 16v3a2 2 0 0 1-2 2h-3"/><path d="M12 8v8M8 12h8"/></svg>
    </button>
    <!-- ⚠️ RAPOR ALT CUBUKTA DA VAR (2026-10-02): telefonda alt cubuk TEK
         gezinme yolu (hamburger ve cekmece gizli), yani buraya yazilmayan bir
         ekrana telefondan ulasilamaz. Nobetci bunu kolluyor
         (test/panel-mobil-uyum.test.js). -->
    <a href="#" data-screen="rapor">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4.5" y="3" width="15" height="18" rx="2"/><path d="M8 16v-2M12 16v-5M16 16v-3M7.5 18.5h9"/></svg>
      <span>Rapor</span></a>
    <a href="#" class="tb-ikincil" data-screen="seo">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5"/><path d="m15.5 15.5 4.5 4.5"/><path d="M8 11.5v2M10.5 8.5v5M13 10v3.5"/></svg>
      <span>SEO</span></a>
    <a href="#" class="tb-ikincil" data-screen="content">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" aria-hidden="true"><path d="M5 3.5h9l5 5V20.5H5z"/><path d="M14 3.5v5h5"/><path d="M8.5 13h7M8.5 16.5h4.5"/></svg>
      <span>İçerik</span></a>
    <a href="#" class="tb-ikincil" data-screen="studio">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" aria-hidden="true"><path d="M12 3.5 4 8v8l8 4.5 8-4.5V8z"/><path d="m4 8 8 4.5L20 8"/><path d="M12 12.5v8"/></svg>
      <span>Studio</span></a>
    <a href="#" class="tb-ikincil" data-screen="competitors">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" aria-hidden="true"><path d="M4 20.5v-6h4.5v6"/><path d="M9.75 20.5V9h4.5v11.5"/><path d="M15.5 20.5v-8H20v8"/><path d="M2.5 20.5h19"/></svg>
      <span>Rakipler</span></a>
    <!-- Komuta girisi yayindan kaldirildi; gerekce ust navbarda. -->
    <a href="#" class="tb-ikincil" data-screen="setup">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" aria-hidden="true"><path d="M9 3.5v5M15 3.5v5"/><path d="M6.5 8.5h11v4a5.5 5.5 0 0 1-11 0z"/><path d="M12 18v3"/></svg>
      <span>Kurulum</span></a>
      <!-- ⚠️⚠️ "DAHA FAZLA": alt çubuk telefonda DÖRT bölüm + ortada yuvarlak
         düğme taşıyor (tasarım referansı E7). Kalan beş bölüm bu düğmenin
         çekmecesinde.
         ⚠️⚠️ 08-29 KARARI DEĞİŞTİ, KULLANICI İSTEDİ (10-04). O gün "menü
            kısmı olmasın, tüm kısımlar alttaki şeylerde olsun" denmişti ve
            sekiz bölüm çubuğa yatay kayarak sığdırılmıştı; referansla kalan
            tek fark buydu ve kullanıcı "onu da yap" dedi.
         ⚠️ HİÇBİR BÖLÜM KAYBOLMUYOR: beşi de çekmecede ve çekmece listeyi
            ÇUBUĞUN KENDİSİNDEN okuyor, yani plan kilidi (navKilidiniUygula)
            kilitli bölümü çubuktan silince çekmeceden de siliniyor. Ayrı bir
            liste yazılsaydı kilidin beşinci yüzeyi gerekirdi.
         ⚠️ ÇEKMECESİ BOŞ KALIRSA DÜĞME DE GİZLİ: ücretsiz kademede beş
            ikincil bölümün hepsi kilitli ve boş bir "Daha fazla" tıklanınca
            hiçbir şey açmayan bir düğme olurdu.
         UYARI: bu yoruma TERS TIRNAK koyma. -->
    <button type="button" class="tb-daha" id="tbDaha" aria-haspopup="dialog" hidden>
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="7" cy="7" r="2"/><circle cx="17" cy="7" r="2"/><circle cx="7" cy="17" r="2"/><circle cx="17" cy="17" r="2"/></svg>
      <!-- ⚠️ "Daha fazla" -> "Diğer" (10-05): etiket yuvasını tamamen
           dolduruyordu ve 375px'te kırpılıyordu. iOS'un karşılığı da tek
           kelime ("More"). -->
      <span>Diğer</span>
    </button>
  </nav>

  <div id="screens">

  <!-- ═══════════ EKRAN: GENEL BAKIŞ ═══════════ -->
  <section class="screen" data-screen="overview">
  <!-- KOYU HERO -->
  <section class="hero">
    <div class="greet">
      <div>
        <!-- SITE SECICI: ust cubuktan buraya tasindi (09-01, kullanici karari).
             NEDEN: kullanici once "tenant secimi sadece genelde olsun" dedi,
             sonra ust cubuktaki iki tasarimi da begenmedi. Secici ZATEN yalniz
             bu ekranda gorunuyorsa ust cubukta durmasi icin bir sebep kalmiyor;
             yeri bu ekranin kendi basligi.
             UYARI 1: KIMLIKLER DEGISMEDI (#tenantBtn / #tenantDD / #tnPill).
               bindTenantPicker (panel/06-veri.js) ve acilir yazicisi
               (acilirAcKapa) bu kimliklere bakiyor; degistirmek ikisini de
               sessizce koparirdi.
             UYARI 2: "asagi kaydirinca kaybolsun" istegi artik KENDILIGINDEN
               karsilaniyor: secici hero'nun icinde ve hero kaydirilinca zaten
               gidiyor. Yon olcen kod bu yuzden KALDIRILDI, gizlenmedi.
             UYARI 3: alt yazidaki site adi CIKARILDI, yoksa ad iki kez
               yaziliyordu (olculdu: ekranda 2 kez). Adin yeri artik secici.
             UYARI 4: bu yoruma TERS TIRNAK koyma. -->
        <!-- ⚠️⚠️ KİMLİK SATIRI (tasarım referansı E1). Referansın mobil üst
             bloğu TEK SATIR: solda kimlik, sağda dönem seçici. Bizde seçici
             eylem şeridinin içindeydi ve telefonda başlıktan ÜÇ satır
             aşağıdaydı.
             ⚠️ YUVA BOŞ BAŞLIYOR: seçiciyi buraya "donemYeriniAyarla"
                taşıyor, yalnız telefonda. İkinci bir seçici kopyalanmadı;
                iki seçici iki ayrı "hangi dönem" durumu demek ve biri
                bayatlar. Aynı desen kullanıcı kartında ve skor kartında da
                kullanıldı.
             UYARI: bu yoruma TERS TIRNAK koyma. -->
        <div class="hero-kimlik">
        <div class="tenant" id="tenantBtn" tabindex="0" role="button" aria-haspopup="true" aria-expanded="false" aria-label="Aktif siteyi değiştir"><span id="tnPill">—</span> <svg class="cv" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="m6 9 6 6 6-6"/></svg>
        <div class="dd tenant-dd" id="tenantDD">
          <div class="dd-h"><b>Sitelerim</b><span data-screen="portfolio">Tümü →</span></div>
          <div class="tadd"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 5v14M5 12h14"/></svg> Yeni site ekle</div>
        </div>
      </div>
        <span class="hero-donem-yuva" id="donemYuvasi"></span>
        </div>
        <h1 class="greet-welcome">Tekrar hoş geldin 👋</h1>
        <h1 class="mobil-ozet-baslik">Genel bakış</h1>
        <div class="sub"><span id="ovSubFull">Son 30 günde AI görünürlük özeti</span><span id="ovSubEmpty" hidden>Henüz veri yok. İlk taramayı başlat, skorun ~2 dakikada hazır</span></div>
      </div>
      <!-- ⚠️⚠️ YUVA METİN BLOĞU İLE EYLEM ŞERİDİ ARASINDA, BİLEREK. Referansın
           mobil başlık bloğunda sıra: kimlik satırı → BÜYÜK SAYI → (gerisi).
           İlk yazımda yuva ".greet"in DIŞINDAYDI ve sıra kimlik → alt yazı →
           düğmeler → sayı oluyordu; sayı, referansta hemen kimliğin altında
           olması gereken yerde değildi.
           ⚠️ MASAÜSTÜNDE ETKİSİZ: ".greet" iki uca yaslanmış bir satır ve yuva
              orada BOŞ, yani genişliği sıfır bir esnek öğe olarak duruyor.
           UYARI: bu yoruma TERS TIRNAK koyma. -->
      <div id="skorYuvasiMobil"></div>
      <div class="greet-actions">
        <div class="seg" data-seg id="ovSeg">
          <button class="on">Haftalık</button><button>Aylık</button>
        </div>
        <!-- ⚠️⚠️ RAPOR PAYLAS: UCRETSIZ KATMANIN TEK CIKTISI (08-14 urun karari:
             "ucretsiz sadece rapor almak icin"). Uc plan kapili DEGIL
             (routes/insights.js POST /:tenantId/shared-report), ama panelde
             dugmesi YOKTU: tek yuzeyi route()tan hic cagrilmayan renderTenant
             ekranindaydi. FREE kullanicinin aldigi deger skor + rapor; dugme
             olmadan o deger teslim edilmiyordu.
             ⚠️ CSV'NIN YERINE GECMIYOR: CSV metrik gecmisi (ajans raporlamasi),
                bu ise login'siz paylasilabilir tek sayfa.
             UYARI: bu yoruma TERS TIRNAK koyma. -->
        <button class="btn btn-ghost-d" data-panel-action="share" title="Paylaşılabilir rapor: giriş gerektirmeyen tek sayfa"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="M8.6 13.5l6.8 4M15.4 6.5l-6.8 4"/></svg> Rapor paylaş</button>
        <button class="btn btn-ghost-d" data-panel-action="export"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="M7 10l5 5 5-5"/><path d="M12 15V3"/></svg> Dışa Aktar</button>
        <button class="btn btn-ink" data-panel-action="scan"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 5v14M5 12h14"/></svg> Yeni Tarama</button>
      </div>
    </div>
    <!-- Rapor uretilince buraya adres kutusu basiliyor (raporPaylas). Bos
         kalirsa gizli; hero'nun altinda, dugmenin hemen yaninda gorunsun diye
         burada. UYARI: bu yoruma TERS TIRNAK koyma. -->
    <!-- ⚠️⚠️ TELEFONDA SKORUN YUVASI, HERO'NUN İÇİNDE (tasarım referansı, mobil
         üst blok). Referansın mobilinde renkli alan bir KART değil, sayfanın
         TAM GENİŞLİK başlık bloğu: kimlik satırı, büyük sayı ve etiket hepsi
         onun içinde, ölçü şeridi de alt kenarına biniyor.
         ⚠️⚠️ İLK YAZIMDA YUVA SOL KOLONDAYDI ve sonuç referansa benzemiyordu:
            renkli alan sayfanın ortasında, iki yanı paylı bir kutu olarak
            duruyordu; üstünde beyaz bir üst çubuk, altında gri zemin vardı.
            Kullanıcı bunu "mobil hiç benzemiyor" diye bildirdi. Yuva hero'ya
            taşındı, böylece renkli blok üst çubuktan başlayıp ölçü şeridine
            kadar TEK parça oluyor.
         ⚠️ Kart yine TEK DÜĞÜM, iki yuva arasında taşınıyor; gerekçesi
            skorYeriniAyarla'da.
         UYARI: bu yoruma TERS TIRNAK koyma. -->
    <div id="ovShareResult" class="hero-serit" hidden style="margin-top:16px"></div>
    <!-- Calisan taramanin durumu. Panel her acildiginda sunucudan yeniden
         kuruluyor (wirePanelActions), yani sekmeyi kapatmak takibi oldurmuyor.
         UYARI: bu yoruma TERS TIRNAK koyma. -->
    <div id="ovScanStatus" class="hero-serit" hidden style="margin-top:16px"></div>
  </section>

  <main>
    <div class="cols" id="fullView">
      <!-- SOL KOLON -->
      <div class="col">

        <!-- KPI satırı -->
        <!-- ⚠️⚠️ TELEFONDA SKOR KARTININ YUVASI (referans E2). Referansın mobil
             düzeninde sıra: üst blok → RENKLİ VURGU KARTI (tek büyük sayı) →
             yatay kayan ölçü şeridi. Bizde skor kartı SAĞ kolonda ve telefonda
             tek sütuna inince ölçü kartlarının ÇOK altında kalıyordu: ekranın
             ilk görüntüsünde ürünün ana sayısı yoktu.
             ⚠️ İKİNCİ KART KOPYALANMADI: tek düğüm iki yuva arasında taşınıyor,
                aynı desen kullanıcı kartında da var. İki kart iki ayrı durum
                demek ve biri bayatlar; üstelik skoru yazan bağlayıcı kimlikle
                buluyor (#gaugeArc / #tnScore / #gCur), ikinci bir kopya onları
                ikizleyip ilkini bulunamaz hâle getirirdi.
             UYARI: bu yoruma TERS TIRNAK koyma. -->
        <!-- ═══════════ E3-ek · ONAY ŞERİDİ (tasarım referansı) ═══════════
             Referansın mobil düzeninde yatay kart şeridinin hemen altında tek
             satırlık bir eylem kartı var: solda ikon + iki satır, sağda tutar
             ve iki yuvarlak düğme (reddet / onayla). İşi listeye girmeden
             akışın içinde çözüyor.

             ⚠️⚠️ REDDETME YARISI YAPILMADI VE SEBEBİ UÇTA: taslağı reddeden
                bir uç YOK. "ARCHIVED" durumu var ama onu yalnız yeni bir
                üretim turu içeriden yazıyor (services/content/contentDrafts.js);
                panelden çağrılabilen bir "reddet" yolu hiç yazılmadı.
                Kırmızı bir ✕ koymak ya ölü bir düğme olurdu ya da sunucuya
                yeni bir uç yazmayı gerektirirdi; ikincisi bir ÜRÜN kararı
                (reddetmek siler mi, arşivler mi, krediyi iade eder mi) ve
                kullanıcı bunu istemedi. Şeridin sağında onay düğmesi ve
                listeye giden bağlantı var.
             ⚠️ İÇİ MARKUP'TA BOŞ ve şerit GİZLİ başlıyor: bekleyen taslak
                yoksa hiç çizilmiyor. Gövdeyi bindContent yazıyor, çünkü taslak
                listesini zaten o çekiyor; ikinci bir istek aynı veriyi iki kez
                getirip iki bayatlama noktası üretirdi.
             UYARI: bu yoruma TERS TIRNAK koyma. -->
        <div class="onay-serit" id="ovOnaySerit" hidden></div>
        <div class="kpis">
          <div class="kpi">
            <div class="top">
              <span class="lbl">Sorulan Soru</span>
              <span class="ic"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/></svg></span>
            </div>
            <!-- 08-14: SAHTE BAŞLANGIÇ DEĞERLERİ MARKUP'TAN ÇIKARILDI.
                 Burada 24 promptluk bir sayaç, yukarı tırmanan bir sparkline ve
                 +6 deltasi vardi; hicbiri veriye bagli degildi. loadKpis()
                 gercek seriyi bastigi icin mutlu yolda gorunmuyorlardi ama
                 sifir siteli kullanicida ve /kpis patladiginda ekranda
                 kaliyorlardi. Kural: sahteyi JS ile gizleme, markup'a yazma.
                 UYARI: bu yoruma TERS TIRNAK koyma, sablon dizesi erken kapanir. -->
            <div class="num"><span class="count" id="kpiPrompt">—</span><span class="birim" id="bmPrompt" hidden>soru</span></div>
            <div class="foot">
              <svg class="spark" viewBox="0 0 96 30" fill="none"><polyline id="spkPrompt" points="0,15 96,15" stroke="var(--accent-line)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>
              <span class="delta up" id="dlPrompt" style="display:none"></span>
            </div>
          </div>
          <div class="kpi">
            <div class="top">
              <span class="lbl">Aylık Anılma</span>
              <span class="ic"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 11.5a8.4 8.4 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.4 8.4 0 0 1-3.8-.9L3 21l1.9-5.7a8.4 8.4 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.4 8.4 0 0 1 3.8-.9h.5a8.5 8.5 0 0 1 8 8z"/></svg></span>
            </div>
            <div class="num"><span class="count" id="kpiAtif">—</span><span class="birim" id="bmAtif" hidden>soru</span></div>
            <div class="foot">
              <svg class="spark" viewBox="0 0 96 30" fill="none"><polyline id="spkAtif" points="0,15 96,15" stroke="var(--accent-line)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>
              <span class="delta up" id="dlAtif" style="display:none"></span>
            </div>
          </div>
          <div class="kpi">
            <div class="top">
              <span class="lbl">Rakip Farkı</span>
              <span class="ic"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M16 3h5v5"/><path d="M21 3 9 15"/><path d="M21 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h6"/></svg></span>
            </div>
            <div class="num"><span class="count" id="kpiGap">—</span><span class="birim" id="bmGap" hidden>puan</span></div>
            <div class="foot">
              <svg class="spark" viewBox="0 0 96 30" fill="none"><polyline id="spkGap" points="0,15 96,15" stroke="var(--neg)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>
              <span class="delta down" id="dlGap" style="display:none"></span>
            </div>
          </div>
        </div>

        <!-- 08-14: UYDURMA NUDGE BLOĞU KALDIRILDI.
             Burada sabit bir uyari vardi (bir rakibin adiyla, "3 promptta seni
             gecti"). Hicbir veriye bagli degildi; wireOverviewData onu her
             yuklemede JS ile siliyordu, yani yalniz gizleniyordu. Gercek
             uyarilarin iki yeri var: topbar bildirim zili (loadNotifications)
             ve anomalyBanner. Buraya sabit metin geri koyma.
             UYARI: bu yoruma TERS TIRNAK koyma, sablon dizesi erken kapanir. -->

        <!-- Alan grafiği: AI Görünürlük Aktivitesi -->
        <div class="card">
          <div class="chart-top">
            <div>
              <!-- ⚠️⚠️ MOTOR KAPSAMI IKI KATMANLI: sabit metin SUNUCUNUN bildirdigi
                   ETKIN motor sayisini yaziyor (motorSayisiMetni), olcum gelince
                   ustune GERCEKTEN kosan sayi biniyor. Son taramada motorlarin bir kismi
                   dusmusse (kota, hiz siniri, zaman asimi) bu cumle olculmemis
                   motoru olculmus gibi sayar. Kullanicinin YASADIGI hata sinifi:
                   2026-06-17'de skor %38'den %20'ye dustu sanildi, gercekte
                   OpenAI kotasi bitmisti. motorKapsaminiYaz sunucunun
                   measurement alanina bakip bu metni gerektiginde
                   "2 / 8 motor olculdu"ye cevirir; olcum yoksa sabit metin
                   urunun kendisini anlatir ve dogru kalir.
                   UYARI: bu yoruma TERS TIRNAK koyma. -->
              <!-- ⚠️ KIRILIM YOLU (tasarım referansı E5-ek): grafikte bir nokta
                   SEÇİLİNCE başlık "AI Görünürlük Aktivitesi > 13 Şub" oluyor.
                   ⚠️ GİZLİ BAŞLIYOR ve içi BOŞ: seçim yokken yol diye bir şey
                      yok, yazılsaydı olmayan bir durumu ilan ederdi. İçini
                      grafikSecimiYaz yazıyor (panel/06-veri.js).
                   UYARI: bu yoruma TERS TIRNAK koyma. -->
              <div class="card-h" style="margin:0"><div><div class="t">AI Görünürlük Aktivitesi<span class="ch-yol" id="actYol" hidden></span></div><div class="s" id="ovEngKapsam">Haftalık birleşik anılma oranı · ${motorSayisiMetni()}</div></div></div>
              <div class="chart-figures"><span class="big" id="actBig">—</span><span class="delta up" id="actDelta" hidden></span></div>
              <!-- ⚠️⚠️ KIYAS SATIRI (tasarım referansı E5-ek). Referansın grafik
                   kartında büyük sayının ve değişim rozetinin ALTINDA soluk bir
                   karşılaştırma satırı var: "$91 spent in 20 transaction in
                   Nov 13". Rozet DEĞİŞİMİ söylüyor ama NEYE GÖRE değiştiğini
                   söylemiyor; o satır onu söylüyor.
                   ⚠️ İÇİ MARKUP'TA BOŞ ve satır GİZLİ başlıyor: sayıyı
                      bindOverview seriden yazıyor. Buraya rakam yazma; bu
                      depoda prototip rakamı iki kez canlıya çıktı.
                   UYARI: bu yoruma TERS TIRNAK koyma. -->
              <div class="chart-kiyas" id="actKiyas" hidden></div>
            </div>
          </div>
          <div class="areawrap">
            <div class="tip" id="chartTip" style="display:none"></div>
            <svg viewBox="0 0 760 280" preserveAspectRatio="none" role="img" aria-label="Görünürlük trendi">
              <defs>
                <linearGradient id="ag" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0" stop-color="var(--accent-bright)" stop-opacity=".28"/>
                  <stop offset="1" stop-color="var(--accent-bright)" stop-opacity="0"/>
                </linearGradient>
              </defs>
              <!-- yatay grid -->
              <g stroke="var(--hair)" stroke-width="1">
                <line x1="40" y1="60" x2="720" y2="60"/><line x1="40" y1="110" x2="720" y2="110"/>
                <line x1="40" y1="160" x2="720" y2="160"/><line x1="40" y1="210" x2="720" y2="210"/>
              </g>
              <!-- 08-14: iki path BOŞ geliyor. Eskiden burada uydurma bir
                   yukselis egrisi (ve onun uzerinde bir isaret noktasi + ay
                   etiketleri) vardi; veri yokken ekranda "yukseliyorsun" diyen
                   sahte bir grafik kaliyordu. Gercek yol: wireOverviewData ve
                   loadKpis timeline.weeks'ten d ozniteligini yaziyor, iki
                   noktadan az veri varsa kartin tamami gizleniyor.
                   UYARI: bu yoruma TERS TIRNAK koyma. -->
              <path d="" fill="url(#ag)"/>
              <path d="" fill="none" stroke="var(--accent-line)" stroke-width="2.5" stroke-linecap="round"/>
              <line x1="344" y1="96" x2="344" y2="230" stroke="var(--accent-line)" stroke-width="1" stroke-dasharray="4 4" opacity="0"/>
              <circle cx="344" cy="96" r="5.5" fill="var(--card)" stroke="var(--accent-line)" stroke-width="3" opacity="0"/>
              <line id="chartCross" x1="344" y1="40" x2="344" y2="230" stroke="var(--accent-line)" stroke-width="1" stroke-dasharray="4 4" opacity="0"/>
              <circle id="chartHot" cx="344" cy="96" r="5.5" fill="var(--card)" stroke="var(--accent-line)" stroke-width="3" opacity="0"/>
              <rect id="chartHit" x="40" y="40" width="680" height="190" fill="transparent" style="cursor:crosshair" tabindex="0" role="slider" aria-label="Grafikte hafta seç"/>
            </svg>
            <!-- ⚠️⚠️ X ETİKETLERİ HTML, SVG DEĞİL. svg "preserveAspectRatio=none"
                 ile çiziliyor, yani yatayda ve dikeyde FARKLI oranda esniyor;
                 içine konan metin eğilip genişlerdi. Etiketler kabın üstünde
                 mutlak konumlu HTML olarak duruyor ve esnemiyor.
                 ⚠️ İçi BOŞ: etiketleri seriden bindOverview yazıyor. Buraya ay
                    adı yazma; bu grafikte bir kez uydurma etiketler vardı ve
                    08-14'te silindi.
                 UYARI: bu yoruma TERS TIRNAK koyma. -->
            <div class="chart-x" id="chartX"></div>
          </div>
        </div>

        <!-- Önce/Sonra vaka kartı (doğrulanmış lift) -->
        <div class="card">
          <div class="card-h"><div><div class="t">Doğrulanmış Artış</div><div class="s">Son iyileştirme · 7 günlük önce/sonra ölçümü</div></div><span class="badge" id="liftBadge"><span class="pt"></span>—</span></div>
          <!-- 08-14: onceki/sonraki yuzdeler BOS. Sabit %24 → %32 ve
               "5 motorda dogrulandi · +8 puan" yaziyordu; kart yalniz gercek
               olcum varken aciliyor (wireOverviewData before/after dalinda),
               veri yoksa gizleniyor. Rakam yazma. -->
          <div class="case">
            <div class="cside"><div class="cl">Önce</div><div class="cn">—</div></div>
            <div class="carrow"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M5 12h14M13 6l6 6-6 6"/></svg></div>
            <div class="cside after"><div class="cl">Sonra</div><div class="cn">—</div></div>
          </div>
          <div style="display:flex; align-items:center; justify-content:space-between; margin-top:14px; font-size:12.5px; color:var(--sub)">
            <!-- data-sub: bu bağlantı Boost alt sekmesini hedefliyor; onsuz
                 İçerik ekranının ilk sekmesi (Fırsatlar) açılıyordu. -->
            <span id="liftSummary"></span><span class="seeall" data-screen="content" data-sub="boost">Vaka raporu →</span>
          </div>
        </div>

        <!-- Pazar Payı -->
        <div class="card">
          <div class="card-h"><div><div class="t">Pazar Payı</div><div class="s">Hedef sorgularda sen vs rakipler</div></div><span class="badge" id="sovGap"><span class="pt"></span>—</span></div>
          <!-- 08-14: uydurma rakip satirlari (bir marka adiyla, %44 "onde")
               kaldirildi. Kart yalniz ins.competitors doluysa aciliyor;
               bos kalirsa wireOverviewData onu gizliyor. -->
          <div class="sov" id="sovBody"></div>
        </div>

        <!-- 08-14: "SON ATIFLAR" KARTI KALDIRILDI (markup + JS gizlemesi).
             Besi uydurma satir vardi (prompt, motor, pozisyon, tarih, skor
             katkisi) ve wireOverviewData karti HER yuklemede JS ile
             gizliyordu, yani hicbir kullanici veri goremiyordu ama sahte
             satirlar dosyada duruyordu. Bu tabloyu besleyecek bir uc yok:
             atif kirilimi bugun AI Gorunurluk ekraninda (kaybedilen/kazanan
             sorgular). Geri getirmek istersen once ucu yaz.
             UYARI: bu yoruma TERS TIRNAK koyma. -->
      </div>

      <!-- SAĞ KOLON -->
      <div class="col">

        <!-- Skor halkası (donut)
             ⚠️ KİMLİK EKLENDİ: telefonda bu kart sol kolonun en üstüne
                TAŞINIYOR (referans E2, gerekçesi skorYeriniAyarla'da) ve
                taşıyıcı onu kimlikle buluyor. -->
        <div class="card" id="skorKart">
          <div class="card-h"><div class="t">Görünürlük Skoru</div><span class="delta up" id="scoreDelta" style="display:none"></span></div>
          <div class="gauge">
            <div class="halka">
              <svg viewBox="0 0 118 118">
                <circle cx="59" cy="59" r="52" fill="none" stroke="var(--hair)" stroke-width="12"/>
                <circle id="gaugeArc" cx="59" cy="59" r="52" fill="none" stroke="var(--accent)" stroke-width="12" stroke-linecap="round" stroke-dasharray="326.7" stroke-dashoffset="326.7"/>
              </svg>
              <span class="gtarget"></span>
              <div class="gv"><b><span class="count" id="tnScore">—</span></b><span>görünürlük</span></div>
            </div>
            <!-- 08-14: sabit %32 / %45 / %28 degerleri kaldirildi. Skor ve
                 onceki donem gercek metrikten yaziliyor; "Sektor hedefi"
                 satirinin arkasinda HICBIR olcum yok, o yuzden markup'ta bos
                 ve wireOverviewData satiri gizliyor. Sayi uydurma. -->
            <div class="gmeta">
              <div class="gline"><span><span class="gdot" style="background:var(--accent)"></span>Bu dönem</span><b id="gCur">—</b></div>
              <div class="gline" style="display:none"><span><span class="gdot" style="background:var(--ink)"></span>Sektör hedefi</span><b id="gTarget">—</b></div>
              <div class="gline"><span><span class="gdot" style="background:var(--rule)"></span>Geçen dönem</span><b id="gPrev">—</b></div>
            </div>
          </div>
        </div>


        <!-- Öncelikli Aksiyonlar (koçing) -->
        <div class="card">
          <div class="card-h"><div><div class="t">Öncelikli Aksiyonlar</div><div class="s">Skoru en çok yükseltecek işler</div></div><span class="seeall" data-screen="actions">Tümü</span></div>
          <!-- 08-14: dort uydurma aksiyon satiri kaldirildi ("+1.8 puan"
               gozlemi dahil). wireOverviewData bu karti YALNIZ
               coaching.actions varsa dolduruyordu, yani coaching gelmeyen
               tenant'ta sahte satirlar ekranda kaliyordu.
               UYARI: doldurucu artik #ovActList kimligine yaziyor; eskiden
               ilk .act ogesini bulup ebeveynine yaziyordu ve satirlar
               silinince o secici bos donuyordu. Kimligi degistirme. -->
          <div id="ovActList"><div class="s" style="padding:10px 2px">Aksiyonlar ilk tam taramadan sonra burada listelenir.</div></div>
        </div>

        <!-- Motor Performansı (gerçek veri: insights.engines; veri yoksa gizlenir) -->
        <div class="card">
          <div class="card-h">
            <div><div class="t">Motor Performansı</div><div class="s">Motor başına görünürlük</div></div>
          </div>
          <div id="ovEngBars" style="display:flex;flex-direction:column;gap:11px"></div>
        </div>

        <!-- Yapısal sinyal / sonuç durumu
             UYARI: FREE'DE GIZLENIYOR (id=sigCard, kapi wireOverviewData'da).
                Kartin iki satiri da ucretsiz kademede KAPALI olan seyleri
                anlatiyor: katalogda FREE injector:false ve boostRuns:0.
                Yani ucretsiz kullaniciya yapamayacagi iki isin durumunu ve
                "Boost gecmisini ac" dugmesini gosteriyorduk. Kullanici bildirdi.
                Kart markup'ta DURUYOR, kosullu basilmiyor: wireOverviewData
                ayni dugumleri kimlikle dolduruyor (sigBadge/sigInjector/
                sigVerdict) ve kosullu markup o doldurucuyu da dallandirmayi
                gerektirirdi. Gizleme tek yerde. -->
        <div class="card" id="sigCard">
          <div class="card-h"><div class="t">Yapısal Sinyal</div><span class="badge ok" id="sigBadge"><span class="pt"></span>—</span></div>
          <div style="display:flex; flex-direction:column; gap:11px">
            <div style="display:flex; justify-content:space-between; font-size:13px"><span style="color:var(--sub)">Siteye bağlantı</span><b id="sigInjector">—</b></div>
            <div style="display:flex; justify-content:space-between; font-size:13px"><span style="color:var(--sub)">Son iyileştirmenin sonucu</span><span id="sigVerdict" style="color:var(--sub)">—</span></div>
            <button class="btn btn-ink" id="sigResult" data-screen="content" data-sub="boost" style="justify-content:center; margin-top:4px">İyileştirme geçmişini aç</button>
          </div>
        </div>

        <!-- ⚠️⚠️ SON ISLEMLER: ARKA PLANDA NE OLDU (08-14).
             GET /api/dashboard/operations uzun suredir vardi ama panelin
             CAGIRDIGI uclar arasinda YOKTU: tek yuzeyi route() tarafindan hic
             cagrilmayan eski renderDashboard ekraniydi. Sonuc: urunun "bu hafta
             senin icin sunu urettim" kaydi kullaniciya hic gorunmuyordu.
             ⚠️ ATLANDI HATA DEGIL: plan/kota kapisi kapaliyken is basariyla
                bitiyor (outcome SKIPPED, hasError false). Kirmizi hata satiri
                BASMA; notr rozet + sunucunun skipLabel/skipReason cumlesi.
             ⚠️ YESIL DE VERME: status COMPLETED atlanan iste de COMPLETED
                geliyor; renk outcome alanindan secilir, status'ten degil.
             UYARI: bu yoruma TERS TIRNAK koyma. -->
        <div class="card" id="ovOpsCard">
          <div class="card-h"><div><div class="t">Son İşlemler</div><div class="s">Arka planda çalışan işler</div></div><span class="badge" id="ovOpsRozet" style="background:var(--inset);color:var(--sub)"><span class="pt"></span>—</span></div>
          <div id="ovOpsList"><div class="s" style="color:var(--sub);padding:6px 2px">Yükleniyor…</div></div>
        </div>

      </div>
    </div>

    <!-- Skeleton (yükleniyor) durumu -->
    <div id="skeletonView" style="display:none">
      <div class="skgrid">
        <div style="display:flex; flex-direction:column; gap:20px">
          <div style="display:grid; grid-template-columns:repeat(3,1fr); gap:16px">
            <div class="skcard"><div class="sk" style="height:13px; width:60%"></div><div class="sk" style="height:30px; width:50%; margin:14px 0 12px"></div><div class="sk" style="height:24px"></div></div>
            <div class="skcard"><div class="sk" style="height:13px; width:60%"></div><div class="sk" style="height:30px; width:50%; margin:14px 0 12px"></div><div class="sk" style="height:24px"></div></div>
            <div class="skcard"><div class="sk" style="height:13px; width:60%"></div><div class="sk" style="height:30px; width:50%; margin:14px 0 12px"></div><div class="sk" style="height:24px"></div></div>
          </div>
          <div class="skcard"><div class="sk" style="height:13px; width:40%"></div><div class="sk" style="height:200px; margin-top:14px"></div></div>
          <div class="skcard"><div class="sk" style="height:13px; width:30%"></div><div class="sk" style="height:130px; margin-top:14px"></div></div>
        </div>
        <div style="display:flex; flex-direction:column; gap:20px">
          <div class="skcard"><div class="sk" style="height:13px; width:50%; margin-bottom:14px"></div><div class="sk" style="height:118px; width:118px; border-radius:50%"></div></div>
          <div class="skcard"><div class="sk" style="height:13px; width:50%"></div><div class="sk" style="height:90px; margin-top:14px"></div></div>
          <div class="skcard"><div class="sk" style="height:13px; width:50%"></div><div class="sk" style="height:150px; margin-top:14px"></div></div>
        </div>
      </div>
    </div>

    <!-- Hata durumu (API erişilemedi — boş-durumdan AYRI, "hiç siten yok" deme) -->
    <div id="errorView" style="display:none">
      <div class="card" style="max-width:480px; margin:60px auto; text-align:center; padding:34px 28px">
        <div style="font-size:15px; font-weight:700; margin-bottom:6px">Veriler yüklenemedi</div>
        <div style="font-size:13px; color:var(--sub); margin-bottom:18px">Sunucuya ulaşılamadı ya da geçici bir sorun oluştu. Sitelerin güvende, tekrar dene.</div>
        <button class="btn btn-ink" id="errRetry" style="justify-content:center; margin:0 auto">Tekrar dene</button>
      </div>
    </div>

    <!-- Boş durum (henüz hiç site yok)
         ⚠️ 08-14 METİN DÜZELTMESİ: burada "Bu tenant için ilk taramayı başlat"
            yazıyordu; oysa bu ekran tam olarak HİÇ tenant'ı olmayan kullanıcıya
            çıkıyor. Cümle kullanıcının olmayan bir şeyine atıf yapıyordu ve
            düğme onu sihirbaza atıyordu (ikinci kez tamamlarsa aynı site için
            ikinci onboarding işi kuyruğa giriyordu).
         ⚠️ Kurulumu yeni bitmiş kullanıcı bu kutuyu GÖRMEZ: wireOverviewData
            izleyici (trackerId) varsa yerine "kurulumun hazırlanıyor" durumunu
            basıyor. -->
    <div id="emptyView" style="display:none">
      <div class="empty" id="emptyBox">
        <span class="ei"><svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M3 3v18h18"/><path d="m7 14 4-4 3 3 5-6"/></svg></span>
        <h3>Henüz siten yok</h3>
        <p>İlk siteni ekle: ${motorlardaMetni()} görünürlüğünü ölçelim. Kurulum 2 dakika, ilk skor birkaç dakika sonra hazır.</p>
        <button class="btn btn-ink" id="emptyStart"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 5v14M5 12h14"/></svg> Siteni ekle</button>
      </div>
    </div>

  </main>
  </section><!-- /ekran: genel bakış -->

  <!-- ═══════════ EKRAN: CONTENT STUDIO ═══════════
       Sayfa seviyesinde icerik: kesif, analiz, revision, onay, teslim,
       canli dogrulama, etki. Icerigi panel/08-studio.js dolduruyor.
       Bu bolumde SAHTE VERI YOK: her kap bos durumla aciliyor ve gercek veri
       geldiginde doluyor. Statik ornek satirlar koymak, kullaniciya hic
       olmayan sayfalari varmis gibi gosterirdi.
       NOT: bu yorum bir JS sablon dizesinin ICINDE; ters tirnak KULLANILAMAZ
       (kullanilirsa sablon erken kapanir ve panel komple bozulur). -->
  <!-- ═══════════ EKRAN: CONTENT STUDIO ═══════════
       UYARI: bu yoruma TERS TIRNAK koyma (sablon dizesini bitirir).
       08-17'de YENIDEN KURULDU. Eskiden dort kutu alt alta duran tek bir
       main.wrap idi: ne sol menu vardi ne panelin kart dili. Olculdu: ekranin
       1333 sinifindan yalniz 2'si panelin tasarim sistemindendi (%0), oysa
       Ayarlar ekrani %41 kullaniyor. Sonuc, kullanicinin bildirdigi hal:
       gri ustune gri, kartlar zeminden ayrismiyor.
       Yapi AI GORUNURLUK ekranindan KOPYALANMADI, AYNISI KULLANILDI:
       vis-layout + aside.subnav + vis-sub. ovSwitch ve tiklama delegasyonu bu
       sozlesmeyi zaten genel olarak yonetiyor, yani yeni hicbir JS gerekmedi.
       Ilk panel hidden DEGIL, kalanlar hidden: delegasyon ilk tiklamada
       devraliyor. Sira bozulursa ekran bos acilir. -->
  <section class="screen" data-screen="studio" style="display:none">
    <section class="hero">
      <div class="greet">
        <div>
          <h1>Content Studio</h1>
          <p class="sub">Sayfalarınızın başlık, açıklama, sosyal ve tanıtım kodu (JSON-LD) alanlarını düzenleyin;
             onaylayın ve hedefe teslim edin · <b class="tn-name">siteniz</b></p>
        </div>
      </div>
    </section>
    <div class="screen-body">
     <div class="vis-layout">
      <aside class="subnav">
        <button class="subnav-item active" data-sub="genel"><span class="sni"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="7" height="9" rx="1.5"/><rect x="14" y="3" width="7" height="5" rx="1.5"/><rect x="14" y="12" width="7" height="9" rx="1.5"/><rect x="3" y="16" width="7" height="5" rx="1.5"/></svg></span>Genel Bakış</button>
        <button class="subnav-item" data-sub="sayfalar"><span class="sni"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/><path d="M9 13h6M9 17h4"/></svg></span>Sayfalar</button>
        <button class="subnav-item" data-sub="marka"><span class="sni"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 3 4 6v6c0 4.4 3.2 8.2 8 9 4.8-.8 8-4.6 8-9V6z"/><path d="m9 12 2 2 4-4"/></svg></span>Marka Profili</button>
        <button class="subnav-item" data-sub="baglanti"><span class="sni"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M9 17H7A5 5 0 0 1 7 7h2M15 7h2a5 5 0 0 1 0 10h-2M8 12h8"/></svg></span>Bağlantılar</button>
      </aside>
      <div class="vis-content">
        <div class="vis-sub" data-sub="genel">
          <div id="studio-overview"></div>
        </div>
        <div class="vis-sub" data-sub="sayfalar" hidden>
          <div id="studio-docs"></div>
          <div id="studio-detail"></div>
        </div>
        <div class="vis-sub" data-sub="marka" hidden>
          <div id="studio-brand"></div>
        </div>
        <div class="vis-sub" data-sub="baglanti" hidden>
          <div id="studio-install"></div>
        </div>
      </div>
     </div>
    </div>
  </section><!-- /ekran: studio -->

  <section class="screen" data-screen="visibility" style="display:none">
    <section class="hero">
      <div class="greet">
        <div>
          <h1>AI Görünürlük</h1>
          <!-- ⚠️ Motor sayisi VE cumlenin tamami motorKapsaminiYaz tarafindan
               yeniden yaziliyor (gerekce Genel Bakis'taki ikizinde). Hic tarama
               yokken "N motorda gorunurluk" olmayan bir olcumu ilan ediyordu.
               UYARI: bu yoruma TERS TIRNAK koyma. -->
          <div class="sub"><span id="visEngKapsam">${motorlardaMetni()} hedef sorgu görünürlüğü</span> · <b class="tn-name">siteniz</b></div>
        </div>
        <div class="greet-actions">
          <div class="seg" data-seg id="visSeg"><button>Günlük</button><button class="on">Haftalık</button><button>Aylık</button></div>
          <button class="btn btn-ghost-d" data-panel-action="export"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="M7 10l5 5 5-5"/><path d="M12 15V3"/></svg> Dışa Aktar</button>
        </div>
      </div>
    </section>
    <div class="screen-body">
     <div class="vis-layout">
      <aside class="subnav">
        <button class="subnav-item active" data-sub="motorlar"><span class="sni"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7z"/><circle cx="12" cy="12" r="3"/></svg></span>Motorlar</button>
        <button class="subnav-item" data-sub="kaybedilen"><span class="sni"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h16.9a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/><path d="M12 9v4M12 17h.01"/></svg></span>Kaybedilenler</button>
        <button class="subnav-item" data-sub="gorevler"><span class="sni"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M9 5H7a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2"/><rect x="9" y="3" width="6" height="4" rx="1"/><path d="m9 14 2 2 4-4"/></svg></span>Görevler</button>
        <button class="subnav-item" data-sub="kaynaklar"><span class="sni"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M9 17H7A5 5 0 0 1 7 7h2M15 7h2a5 5 0 0 1 0 10h-2M8 12h8"/></svg></span>Kaynaklar</button>
        <button class="subnav-item" data-sub="kalite"><span class="sni"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="m9 12 2 2 4-4"/><circle cx="12" cy="12" r="9"/></svg></span>Kalite</button>
        <button class="subnav-item" data-sub="huni"><span class="sni"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polygon points="22 3 2 3 10 12.46 10 19 14 21 14 12.46 22 3"/></svg></span>Huni</button>
        <button class="subnav-item" data-sub="trafik"><span class="sni"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="m3 17 6-6 4 4 8-8"/><path d="M21 7v4h-4"/></svg></span>Trafik</button>
        <button class="subnav-item" data-sub="sorgular"><span class="sni"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="7"/><path d="m21 21-4.3-4.3"/></svg></span>Sorgular</button>
      </aside>
      <div class="vis-content">
       <div class="vis-sub" data-sub="motorlar">
      <div class="card">
        <div class="card-h"><div><div class="t">AI Görünürlük Zaman Çizelgesi</div><div class="s">Haftalık marka görünürlüğü ve rakip ortalaması</div></div><div style="display:flex; gap:7px; flex-wrap:wrap" id="visTlBadges"><span class="badge ok" style="padding:3px 10px"><span class="pt"></span>—</span></div></div>
        <div class="tl-grid">
          <div>
            <svg viewBox="0 0 420 150" preserveAspectRatio="none" style="width:100%; height:auto">
              <defs><linearGradient id="tlg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="var(--accent-bright)" stop-opacity=".25"/><stop offset="1" stop-color="var(--accent-bright)" stop-opacity="0"/></linearGradient></defs>
              <g stroke="var(--hair)" stroke-width="1"><line x1="0" y1="40" x2="420" y2="40"/><line x1="0" y1="80" x2="420" y2="80"/><line x1="0" y1="120" x2="420" y2="120"/></g>
              <!-- 08-14: iki path BOS. Burada uydurma bir yukselis egrisi ve
                   onun ustunde bir "rakip ortalamasi" cizgisi vardi; timeline
                   verisi olmayan tenant grafikte tirmanis goruyordu.
                   bindVisibility gercek weeks dizisinden d ozniteligini yaziyor,
                   veri yoksa bos birakiyor. -->
              <path id="visTlArea" d="" fill="url(#tlg)"/>
              <path id="visTlLine" d="" fill="none" stroke="var(--accent-line)" stroke-width="2.5" stroke-linecap="round"/>
            </svg>
            <div style="display:flex; gap:16px; font-size:11.5px; color:var(--sub); margin-top:8px"><span><span style="display:inline-block; width:10px; height:3px; background:var(--accent-line); vertical-align:middle; margin-right:5px"></span>Marka görünürlüğü</span></div>
          </div>
          <div id="visTlNotes">
            <div class="tl-sub">Bu hafta ne değişti?</div>
          </div>
        </div>
      </div>
      <div class="card">
        <div class="card-h"><div><div class="t">Motor Performansı</div><div class="s">Her motorda birleşik görünürlük</div></div></div>
        <div class="eng-grid" id="visEngGrid"></div>
        <!-- 08-14: alti sahte motor karti (Gemini %41, OpenAI %38 …) markup'tan
             cikarildi. bindEngineMotors gercek ins.engines listesiyle
             dolduruyor, liste bossa karti gizliyor. Rakam yazma. -->
      </div>
      <!-- 08-14: ISI HARITASI KARTI MARKUP'TAN KALDIRILDI.
           Kart hicbir veriye bagli degildi: bindVisibility onu KOSULSUZ
           gizliyordu (heatgrid kabinin .card atasi display:none), yani
           mutlu yolda hic gorunmuyordu. Ama portfoy HATA dalindaki
           kartiAc:true onu geri aciyor ve "Veriler alinamadi" yaziyordu.
           Sonuc absurttu: kart YALNIZ ARIZA halinde gorunuyordu.
           Prompt x motor kirilimini besleyecek bir uc yok; geri getirmek
           istersen once ucu yaz. CSS (.heatgrid/.heatleg) app.html'de duruyor.
           UYARI: bu yoruma TERS TIRNAK koyma. -->
      <div class="card">
        <div class="card-h"><div class="t">Sinyaller</div><span class="tiny" style="color:var(--sub)">site profili</span></div>
        <div id="visSignals"></div>
      </div>
      <div class="card">
        <div class="card-h"><div><div class="t">Rakipler</div><div class="s">Hedef sorgularda kiminle yarışıyorsun</div></div><span class="seeall" data-screen="competitors">Tümü →</span></div>
        <div class="sov" id="visMotorSov"></div>
      </div>
       </div>
       <!-- 08-20: SORGU YONETIMININ PANEL YUZEYI HIC YOKTU. Dort uc
            (GET/PUT /:id/queries, /queries/regenerate, /queries/restore)
            08-14'ten beri canliydi ve HICBIR istemci onlari cagirmiyordu;
            buna karsilik Rehber kullaniciya "Hedef sorgularini marka-notr
            yaz" diye TALIMAT veriyordu. Yani kullaniciya yapamayacagi bir
            eylem tarif ediliyordu. Sihirbaz da sorgu sormuyor: sorgular
            kurulumda otomatik uretiliyor.
            UYARI: bu yoruma TERS TIRNAK koyma. -->
       <div class="vis-sub" data-sub="sorgular" id="visSorgularSekme" hidden>
      <div class="card span2">
        <div class="card-h">
          <div><div class="t">Takip Edilen Sorgular</div><div class="s" id="visSorguMeta">Ölçümün tamamı bu sorgu setiyle yapılır</div></div>
          <div style="display:flex; gap:8px; flex-wrap:wrap">
            <button type="button" class="btn" id="visSorguYenidenUret" style="border:1px solid var(--rule); color:var(--ink); background:var(--card); white-space:nowrap">Yeniden üret</button>
            <button type="button" class="btn btn-ink" id="visSorguKaydet" style="white-space:nowrap">Kaydet</button>
          </div>
        </div>
        <div id="visSorgular">Yükleniyor…</div>
        <!-- 08-20: sektor sorgu paketi (GET /insights/:id/sector-queries) de
             hicbir istemci tarafindan cagrilmiyordu. Buraya ait: kullanici
             sorgu yazarken "ne yazayim" sorusunun cevabi.
             UYARI: bu yoruma TERS TIRNAK koyma. -->
        <div id="visSorguOneri" style="margin-top:12px"></div>
        <div class="note2">Sorgular <b>marka-nötr</b> olmalı: sen ve rakiplerin AYNI sorgu setiyle ölçülüyor, o yüzden marka adın ya da alan adın geçen sorgular kaydedilirken eleniyor. "Yeniden üret" bir ölçüm hakkı harcar.</div>
      </div>
      <div class="card">
        <div class="card-h"><div><div class="t">Sürümler</div><div class="s">Her kayıt öncesi otomatik anlık görüntü alınır</div></div></div>
        <div id="visSorguSurumler"></div>
      </div>
       </div>
       <div class="vis-sub" data-sub="kaybedilen" id="visLost" hidden>
      <!-- 08-14: dort uydurma "kaybedilen sorgu" satiri ve uc uydurma teshis
           kutusu (rakip alan adlariyla, "Guven araligi %17-%32 · n=120")
           markup'tan cikarildi. bindVisibility burayi coaching.failingQueries
           + diagnosis.reasons ile dolduruyor; veri yoksa durust bos-durum
           basiyor. Buraya sabit sorgu/oran yazma.
           UYARI: bu yoruma TERS TIRNAK koyma. -->
   
       </div>
       <div class="vis-sub" data-sub="gorevler" id="visTasks" hidden>
      <!-- 08-14: uc uydurma gorev satiri kaldirildi; bindVisibility
           coaching.actions ile dolduruyor, bosta "Su an acik gorev yok." -->
   
       </div>
       <div class="vis-sub" data-sub="kaynaklar" id="visSources" hidden>
      <!-- 08-14: alinti kaynaklari (alan adlariyla ve "93x alinti" gibi
           sayilarla), sorgu bosluklari ve off-site oyun kitabi maddeleri
           kaldirildi; hepsi prototip verisiydi. bindVisibility burayi
           coaching.sourceGap + offSiteStrategy ile dolduruyor. -->
   
       </div>
       <div class="vis-sub" data-sub="kalite" id="visQuality" hidden>
      <!-- 08-14: yanit kalitesi (ort. sira 1., duygu sayaclari), olgusal
           tutarsizlik kutusu, alt-soru/persona kapsamasi ve icerik brief'i
           satirlarinin TAMAMI uydurmaydi. bindVisibility bunlari
           coaching.answerQuality / factuality / fanOut / personaCoverage /
           contentBrief ile uretiyor; veri yoksa bos-durum. -->
   
       </div>
       <div class="vis-sub" data-sub="huni" id="visFunnel" hidden>
      <!-- 08-14: %42/%31/%22 huni degerleri kaldirildi; bindVisibility
           coaching.funnel.stages ile ciziyor. -->
   
       </div>
       <div class="vis-sub" data-sub="trafik" id="visTraffic" hidden>
      <!-- 08-14: sahte bot/ziyaret satirlari (GPTBot 18, ClaudeBot 11 …)
           kaldirildi. bindVisibility /ai-crawlers + /ai-traffic uclarindan
           ciziyor; injector kurulu degilse durust bos-durum basiyor. -->
   
       </div>
      </div>
     </div>
    </div>
  </section><!-- /ekran: ai görünürlük -->

  <!-- ═══════════ EKRAN: FATURALANDIRMA ═══════════ -->
  <section class="screen" data-screen="billing" style="display:none">
    <section class="hero">
      <div class="greet">
        <div>
          <h1>Faturalandırma</h1>
          <!-- 08-14: "sonraki yenileme 14 Tem 2026" ve "AGENCY · aktif" rozeti
               markup'tan cikarildi. Ikisi de prototip verisiydi: tarih hicbir
               abonelikten gelmiyordu, rozet de FREE kullaniciya ajans plani
               ilan ediyordu. bindBilling ikisini de /billing/status'tan
               yaziyor; veri gelmeden notr kalirlar.
               UYARI: bu yoruma TERS TIRNAK koyma. -->
          <div class="sub">Planını yönet ve yükselt</div>
        </div>
        <div class="greet-actions">
          <span class="badge" style="background:var(--inset); color:var(--sub)"><span class="pt"></span>—</span>
        </div>
      </div>
    </section>
    <div class="screen-body">
      <div class="bill-grid">
        <div class="col">
        <div class="card">
          <div class="card-h"><div class="t">Plan seç</div></div>
          <!-- 08-14: AYLIK/YILLIK ANAHTARI MARKUP'TAN KALDIRILDI.
               Yillik paket YOK; dugme "2 ay bedava" diye var olmayan bir kampanya
               ilan ediyordu ve bindBilling onu JS ile gizliyordu, yani
               /billing/status gelene kadar (her panel acilisinda) ekranda
               kaliyordu. Geriye tek secenekli bir anahtar kalinca "Aylik" dugmesi
               de anlamsizdi (zaten hicbir seye bagli degildi).
               Dosyanin kendi kurali: sahteyi JS ile gizleme, markup'a hic yazma.
               Yillik paket gercekten eklenirse anahtar da geri gelir.
               PLAN KARTLARI BURADA SABIT DEGIL: /api/v1/billing/status icindeki
               packages dizisinden JS ile uretiliyor. Eskiden burada iki sabit kart
               vardi (PRO 2.990 / AGENCY 9.990) ve ikisi de gercek katalogla
               ALAKASIZDI. Buraya bir daha rakam YAZMA; tek kaynak config/plans.js.
               UYARI: bu yoruma TERS TIRNAK koyma, sablon dizesi erken kapanir. -->
          <div id="planList"></div>
        </div>
        <!-- ⚠️ 08-14: KOTA / KULLANIM / ODEME GECMISI HICBIR EKRANDA YOKTU.
             /api/v1/billing/status zaten usage, recentUsage, recentReservations
             ve recentPayments donduruyor; bindBilling yalnizca plan ve packages
             okuyordu. Sonuc: kullanici kotasinin bittigini "Yeni Tarama" 402
             verene kadar goremiyordu. Erisilemez eski ekran (renderBilling)
             hepsini gosteriyordu, yenisi gostermiyordu.
             UYARI: bu yoruma TERS TIRNAK koyma. -->
        <!-- 08-20: PAKET SURESI HICBIR YERDE YAZMIYORDU.
             Banka karti yinelenen cekim icin saklanamiyor, yani banka kartiyla
             odeyen musteride OTOMATIK YENILEME YOK. Akisin kalani saglamdi
             (odeme sure yaziyor, gunluk nobet suresi dolani FREE'ye cekiyor,
             sure birikimli) ama arada hicbir sey yoktu: musteri 30 gun sonra
             bir sabah panelin kisitlandigini gorup sebebini kendisi
             cikariyordu. Govdeyi bindBilling yaziyor; abonelikte ve elle
             atanmis planda bu kart HIC cizilmiyor (orada sureyi iyzico
             yurutuyor, cumle de farkli olmali).
             UYARI: bu yoruma TERS TIRNAK koyma. -->
        <div class="card" id="billSureKart" hidden>
          <div class="card-h"><div><div class="t">Paket Süresi</div><div class="s" id="billSureAlt">Tek çekim paketlerde otomatik yenileme yok</div></div></div>
          <div id="billSure"></div>
        </div>
        <!-- ⚠️⚠️ KREDI KARTI PLAN KARTININ HEMEN ALTINDA (2026-10-02). Kredi,
             isi durduran tek sayi; kullanim dokumunun altina konsaydi musteri
             "neden durdu" sorusunun cevabini ucuncu kartta arardi.
             ⚠️ Govdeyi bindKredi yaziyor (panel/06-veri.js). Markup'a RAKAM
                YAZMA: bu depoda prototip rakamlari iki kez canliya cikti.
             UYARI: bu yoruma TERS TIRNAK koyma; sablon dizesi erken kapanir ve
             node --check "Unexpected identifier" veriyor. Bu satirin kendisi de
             bir kez o tuzaga dustu. -->
        <div class="card" id="billKrediKart">
          <div class="card-h"><div><div class="t">Krediniz</div><div class="s">Ölçüm, içerik ve iyileştirme çalışmaları bu bakiyeden harcanır</div></div></div>
          <div id="billKredi"><div class="s" style="color:var(--sub)">Yükleniyor…</div></div>
          <!-- ⚠️⚠️ EK KREDI SATIN ALMA AYNI KARTIN ICINDE (2026-10-02). Ayri bir
               kart acmak "paket al" ile "kredi al" arasinda ikinci bir karar
               noktasi uretirdi; kredisi biten musterinin istedigi sey paket
               degistirmek degil devam etmek.
               ⚠️ Govdeyi bindKrediPaketleri yaziyor; buraya FIYAT YAZMA, tek
                  kaynak config/plans.js.
               UYARI: bu yoruma TERS TIRNAK koyma; sablon dizesi erken kapanir. -->
          <div id="billKrediPaketleri" style="margin-top:14px"></div>
        </div>
        <div class="card">
          <div class="card-h"><div><div class="t">Kullanım &amp; Kota</div><div class="s">Bu dönem tüketilen haklar</div></div></div>
          <div id="billUsage"></div>
        </div>
        <div class="card">
          <div class="card-h"><div><div class="t">Ödeme Geçmişi</div><div class="s">Son işlemler</div></div></div>
          <div class="tblwrap"><table>
            <thead><tr><th>Tarih</th><th>Paket</th><th>Durum</th><th class="right-num">Tutar</th></tr></thead>
            <tbody id="billPayments"><tr><td colspan="4" style="color:var(--sub);padding:12px 2px">Yükleniyor…</td></tr></tbody>
          </table></div>
        </div>
        </div>
        <div class="col">
          <!-- ⚠️⚠️ 08-14: FATURA ALANLARI BURAYA TASINDI. "Aboneligi Onayla"
               startCheckout'u cagiriyor, o da #billingProfileForm ariyordu; form
               YALNIZ kayit sihirbazinin odeme adiminda vardi, yani panelden
               odeme baslatmanin HICBIR yolu yoktu (dugme her seferinde
               "kayit akisindan baslatabilirsin" toast'i basiyordu).
               Alan adlari FATURA_ALAN_ADLARI ile birebir ayni olmak zorunda.
               UYARI: bu yoruma TERS TIRNAK koyma. -->
          <div class="card">
            <div class="card-h"><div><div class="t">Fatura Bilgileri</div><div class="s">Iyzico faturası bu bilgilerle kesilir</div></div></div>
            <form id="billingProfileForm">${faturaAlanlariPanel()}</form>
          </div>
          <div class="card">
            <div class="card-h"><div class="t">Ödeme Yöntemi</div></div>
            <!-- SAHTE KART BLOGU KALDIRILDI (08-12, kullanici istegi).
                 Burada "4242" numarali sahte bir Visa karti, "Yeni Kart"
                 dugmesi ve calismayan bir indirim kodu alani vardi. Ucu yoktu:
                 kart bilgisi Iyzico'nun kendi sayfasinda aliniyor, bizde hicbir
                 zaman saklanmiyor; indirim kodu icin de bir uc yok.
                 bindBilling() bunlari her yuklemede JS ile gizliyordu, yani
                 kullanici oturumsuz iskelette yine de goruyordu. Gizlemek
                 yerine kaldirildi.
                 UYARI: buraya sahte kart/indirim geri koyma. Gercek bir kayitli
                 kart listesi istenirse once uc yazilmali. -->
            <!-- ⚠️ DÜĞME ETİKETİ BURADA ALINTILANMIYOR (09-03). Eskiden "Aboneliği
                 Onayla" diye tırnak içinde yazıyordu; kart tipi seçicisi
                 eklenince banka kartında düğme "Ödemeyi Onayla" oluyor ve not
                 ekranda olmayan bir düğmeyi tarif ediyordu. -->
            <div class="note2" style="margin-top:0">Kart bilgileri güvenli <b>Iyzico</b> ödeme sayfasında alınır; burada saklanmaz. Onay düğmesi sizi Iyzico'ya yönlendirir.</div>
          </div>
          <div class="card">
            <div class="card-h"><div class="t">Sipariş Özeti</div></div>
            <!-- 08-14: ozetteki sabit rakamlar (PRO ₺2.990 · KDV ₺598 ·
                 Toplam ₺3.588) kaldirildi. Guncel katalog 10.000/15.000/20.000,
                 yani panel musteriye gercegin ~1/4'unu gosteriyordu. Tek kaynak
                 config/plans.js → /billing/status; bindBilling → updateSummary
                 dolduruyor. Buraya rakam YAZMA. -->
            <div class="summary">
              <div class="srow">Plan<b id="sumPlan">—</b></div>
              <div class="srow disc-row">İndirim<b id="sumDisc">—</b></div>
              <!-- ⚠️ "dahil" ŞART (08-18): fiyatlar KDV dahil, bu satır
                   toplama EKLENMİYOR, toplamın içinden ayrıştırılmış tutarı
                   gösteriyor. Etiketten "dahil" düşerse müşteri bu sayının
                   üstüne ekleneceğini sanar. -->
              <div class="srow">KDV %20 (dahil)<b id="sumKdv">—</b></div>
              <div class="stotal">Toplam<span id="sumTotal">—</span></div>
              <!-- Indirimli pakette "3 ay boyunca X, sonra Y" notu buraya
                   yaziliyor; indirim yoksa gizli kaliyor. -->
              <p class="oz-not" id="sumNote" style="margin:8px 0 0" hidden></p>
              <!-- ⚠️⚠️ KART TİPİ SEÇİCİSİ (09-03, kullanıcı: "faturalandırma
                   kısmına debit kartı seçenegide ekleyelim cunku eksik").
                   Panelden ödemeye giden yolda kart tipi HİÇ sorulmuyordu:
                   düğme doğrudan abonelik paketiyle /odeme'ye gidiyordu, yani
                   banka kartı yolu (tek çekim kardeş paket) sihirbazda vardı
                   panelde yoktu.
                   ⚠️ KUTU BURADA BOŞ, içeriği bindBilling dolduruyor: seçicinin
                      çizilip çizilmeyeceği KOŞULLU (iki yol da alınabilir
                      olmalı) ve o bilgi yalnız /billing/status yanıtında var.
                   ⚠️ ÖZETİN ALTINDA, düğmenin ÜSTÜNDE olmak zorunda: seçim
                      toplamı ve indirim satırını değiştiriyor, kullanıcı
                      değişikliği onaylamadan ÖNCE görmeli. -->
              <div id="sumKartTipi"></div>
              <button class="btn btn-ink" style="width:100%; justify-content:center; margin-top:14px">Aboneliği Onayla</button>
              <div class="qs-note" style="text-align:center; margin-top:10px">Güvenli ödeme · Iyzico · istediğin zaman iptal et</div>
            </div>
          </div>
        </div>
      </div>
    </div>
  </section><!-- /ekran: faturalandırma -->

  <!-- ═══════════ EKRAN: PORTFÖY ═══════════ -->
  <section class="screen" data-screen="portfolio" style="display:none">
    <section class="hero">
      <div class="greet">
        <div style="display:flex; align-items:center; gap:14px">
          <button class="backbtn" data-screen="overview" aria-label="Geri dön"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M19 12H5M11 18l-6-6 6-6"/></svg></button>
          <!-- 08-14: musteriye gorunen dil TEK olsun. Panelin her yerinde
               "site" deniyor, yalniz bu ekran "tenant" (ic terimimiz)
               kullaniyordu; site secici ust cubuga tasinirken orada da
               "Sitelerim / Yeni site ekle" yazildi ve iki yuzey ayristi. -->
          <div><h1>Portföy</h1><div class="sub">Tüm sitelerini tek ekrandan yönet · <b>—</b></div></div>
        </div>
        <div class="greet-actions">
          <button class="btn btn-ghost-d" data-panel-action="export"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="M7 10l5 5 5-5"/><path d="M12 15V3"/></svg> Dışa Aktar</button>
          <button class="btn btn-ink" id="pfNewTenant"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 5v14M5 12h14"/></svg> Yeni site</button>
        </div>
      </div>
    </section>
    <div class="screen-body">
      <div class="psum" id="pfSum">
        <!-- 08-14: dort KPI'nin sabit degerleri (5 tenant · %31 · 3 lift ·
             3 uyari) kaldirildi; bindPortfolio gercek listeden hesapliyor.
             Dogrulanmis lift portfolio ucunda YOK, o yuzden orada durustce
             tire kaliyor. -->
        <div class="kpi"><div class="top"><span class="lbl">Toplam Site</span><span class="ic"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/></svg></span></div><div class="num">—</div><div class="foot"><span class="tiny" style="color:var(--sub)">aktif izleniyor</span></div></div>
        <div class="kpi"><div class="top"><span class="lbl">Ort. Görünürlük</span><span class="ic"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 3v18h18"/><path d="m7 14 4-4 3 3 5-6"/></svg></span></div><div class="num">—</div><div class="foot"><span class="tiny" style="color:var(--sub)">skorlanan siteler</span></div></div>
        <div class="kpi"><div class="top"><span class="lbl">Doğrulanmış Artış</span><span class="ic"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M9 12l2 2 4-4"/><circle cx="12" cy="12" r="9"/></svg></span></div><div class="num">—</div><div class="foot"><span class="tiny" style="color:var(--sub)">doğrulanmış iyileştirme</span></div></div>
        <div class="kpi"><div class="top"><span class="lbl">Açık Uyarı</span><span class="ic" style="background:var(--warn-soft); color:var(--warn)"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h16.9a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/><path d="M12 9v4M12 17h.01"/></svg></span></div><div class="num">—</div><div class="foot"><span class="tiny" style="color:var(--sub)">anomali kaydı</span></div></div>
      </div>
      <div class="card">
        <div class="card-h"><div><div class="t">Tüm Siteler</div><div class="s">Skora göre sıralı · uyarısı olanlar öncelikli</div></div></div>
        <div class="tblwrap"><table>
          <thead><tr><th>Site</th><th>Görünürlük</th><th>30g</th><th>Uyarı</th><th>Son tarama</th><th>Yayın</th><th></th></tr></thead>
          <tbody id="pfRows">
            <!-- 08-14: bes uydurma site satiri (alan adlari, skorlar, "Canli"
                 deploy rozetleri) markup'tan cikarildi; bindPortfolio gercek
                 /dashboard/portfolio listesini basiyor, liste bossa
                 "Henuz tenant yok." satiri geliyor. -->
            <tr><td colspan="7" style="color:var(--sub);padding:14px 2px">Yükleniyor…</td></tr>
          </tbody>
        </table></div>
      </div>
    </div>
  </section><!-- /ekran: portföy -->

  <!-- ═══════════ EKRAN: RAKİPLER ═══════════ -->
  <section class="screen" data-screen="competitors" style="display:none">
    <section class="hero">
      <div class="greet">
        <div><h1>Rakipler</h1><div class="sub">Hedef sorgularda kiminle yarışıyorsun · <b class="tn-name">siteniz</b></div></div>
        <div class="greet-actions"><button class="btn btn-ghost-d" data-panel-action="competitor"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 5v14M5 12h14"/></svg> Rakip ekle</button></div>
      </div>
    </section>
    <div class="screen-body">
      <div class="card">
        <div class="card-h"><div><div class="t">Rakip Görünürlüğü</div><div class="s" id="compHdr">Hedef sorgularda rakip görünürlüğü</div></div></div>
        <!-- 08-14: uc uydurma rakip karti (marka adlari, %44 "12 onde") kaldirildi;
             bindCompetitors gercek ins.competitors listesinden ciziyor,
             liste bossa durust bir satir basiyor. -->
        <div class="comp" id="compCards"></div>
      </div>
      <div class="card">
        <div class="card-h"><div><div class="t">Pazar Payı</div><div class="s">Tüm hedef sorgular ortalaması</div></div><span class="badge no" id="compGap"><span class="pt"></span>—</span></div>
        <div class="sov" id="compSov"></div>
      </div>
      <div class="card">
        <div class="card-h"><div><div class="t">Seni Geçtiği Sorular</div><div class="s">Önceliklendir: en çok kayıp burada</div></div></div>
        <!-- ⚠️⚠️ 08-14: BASLIKLAR VERIYLE UYUSMUYORDU. Sutunlar
             "Prompt | Rakip | Motor | Senin poz. | Onun poz." diyordu ama
             bindCompetitors su hucreleri basiyor: sorgu, rakip adi,
             "3x alinti", "%12", "onde". Yani "Motor" sutununda ALINTI SAYISI,
             "Senin poz." sutununda YUZDE vardi ve "Onun poz." sutunu bir
             pozisyon degil sabit bir kelime. Basliklar veriye hizalandi;
             hucreler zaten dogru olcumu tasiyordu.
             UYARI: bu yoruma TERS TIRNAK koyma. -->
        <div class="tblwrap"><table>
          <thead><tr><th>Soru</th><th>Rakip</th><th>Rakibin alıntısı</th><th>Senin görünürlüğün</th><th>Durum</th></tr></thead>
          <tbody id="compBeat">
            <!-- 08-14: uc uydurma satir kaldirildi; bindCompetitors
                 coaching.failingQueries + topCompetitors ile dolduruyor. -->
            <tr><td colspan="5" style="color:var(--sub);padding:12px 2px">Yükleniyor…</td></tr>
          </tbody>
        </table></div>
      </div>
    </div>
  </section><!-- /ekran: rakipler -->

  <!-- ═══════════ EKRAN: SEO ═══════════ -->
  <section class="screen" data-screen="seo" style="display:none">
    <section class="hero">
      <div class="greet">
        <div><h1>SEO</h1><div class="sub">Teknik sağlık + on-page denetimi · <b class="tn-name">siteniz</b></div></div>
        <div class="greet-actions"><button class="btn btn-ghost-d" data-panel-action="crawl"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M23 4v6h-6M1 20v-6h6"/><path d="M3.5 9a9 9 0 0 1 14.8-3.4L23 10M1 14l4.7 4.4A9 9 0 0 0 20.5 15"/></svg> Yeniden tara</button></div>
      </div>
    </section>
    <div class="screen-body">
     <div class="vis-layout">
      <aside class="subnav">
        <!-- SAYFA DENETIMI (2026-09-20): varsayilan alt sekme. Tek bir sayfayi
             adresiyle denetleyip kategorilere bolunmus kontrol listesi
             cikariyor. Veri /api/audit ucundan; o uc bu paneli beklemeden
             uretiyordu ve hicbir yerde gosterilmiyordu.
             UYARI: bu yoruma ters tirnak koyma. -->
        <button class="subnav-item active" data-sub="sayfa"><span class="sni"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/><path d="M9 15h6M9 11h3"/></svg></span>Sayfa Denetimi</button>
        <button class="subnav-item" data-sub="teknik"><span class="sni"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 3v18h18"/><path d="m7 14 4-4 3 3 5-6"/></svg></span>Teknik &amp; Sıralama</button>
        <button class="subnav-item" data-sub="otorite"><span class="sni"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg></span>Otorite &amp; Erişim</button>
      </aside>
      <div class="vis-content">
       <!-- ═══ ALT SEKME: SAYFA DENETIMI ═══
            Iskelet bos; govdeyi bindSayfaDenetimi yaziyor. Buraya ornek kontrol
            ya da ornek puan YAZMA: bu depoda uydurma yuzey defalarca temizlendi
            (bkz. asagidaki 08-14 notlari). Olculmemis sayi gosterme. -->
       <div class="vis-sub" data-sub="sayfa">
        <div class="card span2">
          <div class="card-h">
            <div><div class="t">Sayfa denetimi</div><div class="s">Bir sayfayi adresiyle denetle: meta, icerik, teknik, tarama, yapisal veri ve erisilebilirlik</div></div>
          </div>
          <!-- Adres alani: bos birakilirsa sitenin ana sayfasi denetleniyor.
               type=url DEGIL type=text: tarayicinin kendi dogrulamasi
               "site.com" gibi semasiz girdiyi reddediyor ve kullanici neden
               reddedildigini anlamiyor; semayi biz tamamliyoruz. -->
          <form id="sdForm" class="sd-form">
            <label class="sr-only" for="sdUrl">Denetlenecek sayfa adresi</label>
            <input id="sdUrl" type="text" inputmode="url" spellcheck="false" placeholder="https://siteniz.com/sayfa" autocomplete="off">
            <button type="submit" class="btn btn-ink" id="sdBtn">Denetle</button>
          </form>
          <div id="sdNot" class="note2" style="margin-top:8px"></div>
        </div>
        <div class="card span2" id="sdSonucKart" hidden>
          <div id="sdEngel"></div>
          <div class="sd-ust">
            <div class="sd-puan" id="sdPuan"><b>—</b><span>on-page</span></div>
            <div class="sd-kategoriler" id="sdKategoriler"></div>
          </div>
          <div id="sdListe" class="sd-liste"></div>
        </div>
       </div>
       <div class="vis-sub" data-sub="teknik" hidden>
      <!-- ⚠️⚠️ 08-14: BU KART STATIKTI VE BAGLIYKEN BILE "bagla" DIYORDU.
           bindSeo bes uc cekiyor ama GSC durumunu HIC cekmiyordu; oysa uclar
           hazir (GET /gsc/:id/status, POST /gsc/:id/sync, DELETE /gsc/:id).
           Sonuc: baglantiyi kuran kullanici ayni dugmeyi gormeye devam ediyor,
           senkronu tetikleyemiyor ve baglantiyi kesemiyordu.
           Kart govdesi artik bindSeo tarafindan yaziliyor.
           UYARI: bu yoruma TERS TIRNAK koyma. -->
      <div class="card" id="seoGscCard">
        <div class="card-h"><div><div class="t">Google Search Console</div><div class="s">Google'da görünme + soru/sayfa performansı</div></div><span class="badge no" id="gscBadge"><span class="pt"></span>—</span></div>
        <div id="seoGsc"><div class="s" style="color:var(--sub)">Yükleniyor…</div></div>
      </div>
      <div class="card span2">
        <div class="card-h"><div><div class="t">Teknik SEO Sağlığı</div><div class="s" id="seoTechMeta">Teknik tarama bulguları</div></div><span class="badge ok" id="seoTechScore" style="display:none"><span class="pt"></span></span></div>
        <!-- 08-14: alti sahte teknik bulgu ("LCP 3.4s", "42/42 sayfa
             indexlenebilir", "3 kirik link") kaldirildi. bindSeo bunlari
             technical-crawl ucundan uretiyor; tarama yoksa "Henuz teknik
             tarama yok" karti basiyor. -->
        <div class="bento" id="seoBento"></div>
      </div>
      <!-- 10-13: TARAMA KIYASI. Panelde bugune kadar yalniz SKOR farki vardi
           (comparableDelta); "su kirik link duzeldi" bilgisi hicbir yerde
           yoktu, oysa urunun anlattigi dongu tam bu: olc, uygula, tekrar olc.
           Govdeyi bindSeo yaziyor (technical-crawl yanitindaki kiyas alani).
           Veri yoksa kart kendini gizliyor; bos kart "hicbir sey degismedi"
           diye okunurdu. UYARI: bu yoruma TERS TIRNAK koyma. -->
      <div class="card span2" id="seoKiyasKart" style="display:none">
        <div class="card-h"><div><div class="t">Tarama Kıyası</div><div class="s" id="seoKiyasMeta">Önceki taramaya göre ne değişti</div></div></div>
        <div id="seoKiyas"></div>
      </div>
      <!-- 08-20: RAKIP SEO KARSILASTIRMASININ YUZEYI HIC YOKTU. Uc
           (GET /insights/:id/competitor-seo) 08-14'ten beri canli ve
           config/plans.js SEO paketinde rakip AI olcumunu kapatirken
           gerekcesini TAM BURAYA dayandiriyor ("rakip kiyasi kaybolmuyor,
           SEO tarafindan geliyor"). Ciziliyor sanilan tek yuzey
           (competitorSeoPanelHtml) route()tan hic cagrilmayan eski tenant
           ekranindaydi, yani musteri kiyasi GORMUYORDU. Bu depoda dokuzuncu
           kez ayni sinif: sunucu uretiyor, panel gostermiyor.
           UYARI: bu yoruma TERS TIRNAK koyma. -->
      <div class="card span2" id="seoRakipKart">
        <div class="card-h"><div><div class="t">Rakip SEO Karşılaştırması</div><div class="s" id="seoRakipMeta">On-page skoru, sıra ve teknik bulgular yan yana</div></div></div>
        <div class="tblwrap"><table>
          <thead><tr><th>Site</th><th class="right-num">On-page</th><th class="right-num">Ort. sıra</th><th class="right-num">Kırık link</th></tr></thead>
          <tbody id="seoRakip"><tr><td colspan="4" style="color:var(--sub);padding:12px 2px">Yükleniyor…</td></tr></tbody>
        </table></div>
      </div>
      <div class="card">
        <div class="card-h"><div><div class="t">Google Sıralaması</div><div class="s">Takip edilen anahtar kelimeler</div></div></div>
        <div class="tblwrap"><table>
          <thead><tr><th>Sorgu</th><th>Pozisyon</th><th class="right-num">30 günlük</th></tr></thead>
          <tbody id="seoSerp">
            <!-- 08-14: dort uydurma sira satiri kaldirildi; bindSeo serp-rank
                 ucundan yaziyor, olcum yoksa sebebini soyluyor. -->
            <tr><td colspan="3" style="color:var(--sub);padding:12px 2px">Yükleniyor…</td></tr>
          </tbody>
        </table></div>
      </div>

       </div>
       <div class="vis-sub" data-sub="otorite" id="seoOtorite" hidden>
      <!-- 08-14: entity skoru (32/100), sameAs cipleri (Instagram/Facebook
           "var" isaretli), robots.txt "acik" karti ve bes dizin onerisi
           markup'tan cikarildi; hicbiri olculmemisti. bindSeo bu alt-sekmeyi
           entity-audit + robots-audit + directory-presence uclarindan
           uretiyor, veri yoksa durust bos-durum basiyor.
           UYARI: bu yoruma TERS TIRNAK koyma. -->
   
       </div>
      </div>
     </div>
    </div>
  </section><!-- /ekran: seo -->

  <!-- ═══════════ EKRAN: İÇERİK ═══════════ -->
  <section class="screen" data-screen="content" style="display:none">
    <section class="hero">
      <div class="greet">
        <div><h1>İçerik</h1><div class="sub">AI'ya yem olacak içerik fırsatları · <b class="tn-name">siteniz</b></div></div>
        <div class="greet-actions"><button class="btn btn-ghost-d" data-panel-action="drafts"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/></svg> Toplu taslak</button></div>
      </div>
    </section>
    <div class="screen-body">
     <!-- ⚠️ PLAN YUZUNDEN ISLENMEYEN SITE DEGISIKLIGI. Sunucu bunu
          GET /api/v1/insights/:tenantId yanitinda contentBlock alaniyla
          veriyor; bindContent (icerikBlokNotunuYaz) burayi dolduruyor.
          Bekleyen bir durum yoksa alan null gelir ve kap GIZLI kalir, yani
          bos bir kutu asilmaz.
          ⚠️⚠️ KIRMIZI DEGIL: plan karari bir ariza degil. Sunucu ayni gerekce
             ile JobQueueTracker.errorLog'a da yazmiyor (testle kilitli);
             panelin tonu onunla ayni kalmali. Kirmiziya cevirirsen kullanici
             sitesinde bir sey bozuldu saniyor.
          ⚠️ Alt sekmelerin (Firsatlar/Taslaklar/Boost) DISINDA: bu bilgi ucu
             sekmeyi de ilgilendiriyor ve varsayilan sekme Firsatlar.
          UYARI: bu yoruma TERS TIRNAK koyma (dosyanin en pahali tuzagi; bu
          satirin kendisi de bir kez o tuzaga dustu ve node --check yakaladi). -->
     <div id="contentBlokNot" hidden></div>
     <div class="vis-layout">
      <aside class="subnav">
        <button class="subnav-item active" data-sub="firsatlar"><span class="sni"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="4"/></svg></span>Fırsatlar</button>
        <button class="subnav-item" data-sub="taslaklar"><span class="sni"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/></svg></span>Taslaklar</button>
        <button class="subnav-item" data-sub="boost"><span class="sni"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M13 2 3 14h7l-1 8 10-12h-7z"/></svg></span>İyileştirmeler</button>
      </aside>
      <div class="vis-content">
       <div class="vis-sub" data-sub="firsatlar">
      <div class="card">
        <div class="card-h"><div><div class="t">İçerik Fırsatları</div><div class="s">Görünürlük açığını kapatacak öneriler</div></div></div>
        <div class="tblwrap"><table>
          <thead><tr><th>Konu</th><th>Tür</th><th>Hedef motor</th><th>Öncelik</th><th></th></tr></thead>
          <tbody id="contentOpps">
            <!-- 08-14: dort uydurma icerik firsati kaldirildi; bindContent
                 coaching.failingQueries ile dolduruyor. -->
            <tr><td colspan="5" style="color:var(--sub);padding:12px 2px">Yükleniyor…</td></tr>
          </tbody>
        </table></div>
      </div>
       </div>
       <div class="vis-sub" data-sub="taslaklar" hidden>
      <div class="card">
        <div class="card-h"><div><div class="t">İçerik Taslakları</div><div class="s">Üret → onayla → WordPress'e yayınla</div></div></div>
        <!-- ⚠️⚠️ 08-14: BU KARTIN ALT BASLIGI BIR VAAT, KARSILIGI YOKTU.
             Tablo yalniz durum gosteriyordu: onaylama ve yayinlama dugmeleri
             hicbir yerde yoktu, yani deploy halkasi taslakta duruyordu ve
             musteri LLM'e para harcatip ciktiyi kullanamiyordu. Uclar hazirdi
             (PATCH .../approve, POST .../publish). "Islem" sutunu bu yuzden
             eklendi; bos-durum satirlarinin colspan'i 4 degil 5.
             UYARI: bu yoruma TERS TIRNAK koyma. -->
        <!-- ═══════════ ONAY LİSTESİ KALIBI (referans B2) ═══════════
             Tasarım referansındaki Approvals ekranı
             (docs/referans/panel-tasarim/gorseller/02-onay-listesi.png).
             Beş sütunlu tablo yerine iki satırlı kayıtlar; telefonda tablo
             yatay kayıyordu ve "Hedef sorgu" sütunu kırpılıyordu.

             ⚠️⚠️ REFERANSIN BAŞLIK CÜMLESİ NE OLDUĞUNU VE NE OLMADIĞINI BİRDEN
                SÖYLÜYOR: "Seven payments are waiting on a human. $13,240 is
                held and nothing has been charged." Bizdeki karşılığı da iki
                parça: kaç taslak beklediği VE hiçbirinin yayına çıkmadığı.
                Cümleyi bindContent yazıyor; buraya SAYI YAZMA.
             ⚠️ SEKMELER SAYIYI ETİKETE GÖMÜYOR (referans: "Pending 7").
                Süzgeç istemci tarafında, yeni uç yok: liste zaten tamamı
                geliyor ve durum alanı üstünde.
             ⚠️ İKİNCİ ROZET YAZILMADI. Referansta iki rozet var (risk ve
                sebep) çünkü iki ayrı soruyu cevaplıyorlar; bizde taslağın
                yalnız DURUMU var, risk ölçümü yok. İkinci bir rozet
                uydurmak ekrana bilgi değil gürültü koyardı; o yüzden ikinci
                satır hedef sorgu, yani "bu taslak hangi açığı kapatıyor".
             UYARI: bu yoruma TERS TIRNAK koyma. -->
        <div class="onay-bas" id="draftOzet">Yükleniyor…</div>
        <div class="onay-sekme" id="draftSekme" role="tablist" aria-label="Taslak durumu"></div>
        <div class="onay-liste" id="contentDrafts">
          <div class="onay-bos">Yükleniyor…</div>
        </div>
      </div>

      <!-- ⚠️ WordPress baglantisi: "Yayinla" dugmesinin karsiligi. Uc yok
           degil, VAR (GET/POST/DELETE .../wordpress) ama panelde hicbir
           yuzeyi yoktu; baglantisiz "Yayinla" her seferinde hata verirdi.
           bindContent burayi dolduruyor. -->
      <!-- ⚠️⚠️ BASLIK STATIK, GOVDE AYRI KAP (#contentWp). Once bindContent
           kartin TAMAMINI yeniden yaziyordu; portfoy ucu patlayinca baglayici
           hic kosmuyor ve kart kalici "Yukleniyor..." kaliyordu. Govde ayri
           bir kap olunca hata dolgusu (hataKaplariniDoldur) basligi silmeden
           icine "alinamadi" yazabiliyor. Ayni desen GSC kartinda da var. -->
      <div class="card" id="contentWpCard">
        <div class="card-h"><div><div class="t">WordPress bağlantısı</div><div class="s">Onaylı taslaklar sitene TASLAK yazı olarak basılır; yayına almayı sen yaparsın</div></div><span class="badge no" id="contentWpRozet"><span class="pt"></span>—</span></div>
        <div id="contentWp"><div class="s" style="color:var(--sub)">Yükleniyor…</div></div>
      </div>

      <div class="card">
        <div class="card-h"><div><div class="t">Gerçek Website İçerik Taslakları</div><div class="s">Rakibin alıntılandığı ama senin görünmediğin sorgular önceliklidir; taranmış site metninden grounded H2, kısa cevap, FAQ ve hizmet kapsamı üretir.</div></div><button class="btn" data-panel-action="drafts" style="border:1px solid var(--rule); color:var(--ink); background:var(--card); white-space:nowrap">Grounded taslak üret</button></div>
        <div style="font-size:12.5px; color:var(--warn); margin:2px 0 12px">⚠ Taslaklar websiteyi otomatik değiştirmez. Panel onayı olmadan WordPress eklentisine gönderilmez.</div>
        <div class="note2" style="margin-top:0">Tamamlanmış taramadaki başarısız sorgulardan üretmek için butonu kullan. Üretilen taslaklar yukarıdaki "İçerik Taslakları" listesinde görünür.</div>
      </div>

       </div>
       <div class="vis-sub" data-sub="boost" id="contentBoost" hidden>
      <!-- 08-14: uydurma bir boost kaydi ("1 kayit", "Dagitilamadi",
           "20 Haz 2026 18:00", varlik surumleri ve iki calismayan dugme)
           kaldirildi. bindContent burayi /tenants/:id/boost-runs ile
           dolduruyor; kayit yoksa durust bos-durum basiyor.
           UYARI: bu yoruma TERS TIRNAK koyma. -->
   
       </div>
      </div>
     </div>
    </div>
  </section><!-- /ekran: içerik -->

  <!-- ═══════════ EKRAN: KURULUM ═══════════ -->
  <section class="screen" data-screen="setup" style="display:none">
    <section class="hero">
      <div class="greet">
        <div><h1>Kurulum</h1><div class="sub">Yapısal sinyalleri sitende yayınla · <b class="tn-name">siteniz</b></div></div>
        <!-- 08-14: rozet notr basliyor. Burada sabit "Site bağlantısı aktif" yaziyordu;
             hicbir sey kurmamis kullaniciya kurulum canlı gibi gorunuyordu.
             bindSetup gercek deployStatus'u yaziyor (Varlik yok / Kurulum
             bekliyor / Beklemede / Canli). -->
        <div class="greet-actions"><span class="badge" style="background:var(--inset); color:var(--sub)"><span class="pt"></span>—</span></div>
      </div>
    </section>
    <div class="screen-body">
      <div class="card">
        <div class="card-h"><div><div class="t">Yayın Kanalı</div><div class="s">Varlıkları sunucu tarafında basan kanal: rakiplerin yapmadığı</div></div></div>
        <div class="chan">
          <div class="chan-card sel"><span class="badge" style="background:var(--inset); color:var(--sub)">Önerilen</span><span class="ci"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><path d="M2 12h20M12 2a15 15 0 0 1 0 20a15 15 0 0 1 0-20z"/></svg></span><div class="cn">WordPress eklentisi</div><div class="cd">Tek tık kurulum · otomatik güncelleme</div></div>
          <div class="chan-card"><span class="ci"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M17.5 19a4.5 4.5 0 1 0 0-9h-1.3A7 7 0 1 0 4 16.9"/></svg></span><div class="cn">Cloudflare Worker</div><div class="cd">Sitene otomatik eklenir · altyapı fark etmez</div></div>
          <div class="chan-card"><span class="ci"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="m18 16 4-4-4-4M6 8l-4 4 4 4M14.5 4l-5 16"/></svg></span><div class="cn">Kendi sistemin (API)</div><div class="cd">Kendi sunucundan çek · tam kontrol</div></div>
        </div>
      </div>
      <!-- ⚠️ 08-14: WORDPRESS EKLENTİSİNİ İNDİRMENİN PANELDE HİÇBİR YOLU YOKTU.
           Varsayilan kanal WordPress ve karti "Tek tik kurulum" diyor, ama
           indirme dugmesi YALNIZ artik cagrilmayan installPanel() icinde
           kalmisti; kullanici zip'i nereden alacagini hicbir yerde
           goremiyordu. Dugme uc: GET /api/v1/edge/injector/wordpress
           (authenticate + requirePlanFeature injector). FREE planda 403
           donuyor ve mesaji oldugu gibi gosteriyoruz; sessizce gizlemek
           "tek tik kurulum" vaadini yine karsiliksiz birakirdi.
           UYARI: bu yoruma TERS TIRNAK koyma. -->
      <div class="card" id="setupWpCard">
        <div class="card-h"><div><div class="t">WordPress eklentisi</div><div class="s">Zip dosyasını indir, WordPress panelinde Eklentiler → Yeni Ekle → Eklenti Yükle ile kur</div></div></div>
        <button class="btn btn-ink" data-protected-download="/api/v1/edge/injector/wordpress" data-filename="geo-saas-injector.zip" style="width:auto"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="M7 10l5 5 5-5"/><path d="M12 15V3"/></svg> Eklentiyi indir (.zip)</button>
        <!-- 08-14: "ucretsiz kademede sunucu reddeder" YANLIS KATMANI
             sucluyordu. Yetki kapisi artik kademeye degil SATIN ALINAN PAKETE
             bakiyor: uc self-servis paketin de kademesi PRO ama SEO
             Danismanligi injector'i kapatiyor. Cumle pakete tasindi; kapali
             pakette bindSetup ayrica uyari basiyor. -->
        <div class="note2" id="setupWpNot">Kurduktan sonra eklentiye aşağıdaki Tenant ID ile bir Edge anahtarını gir. İndirme, site iyileştirmesi içeren paketlerde açık.</div>
      </div>
      <div class="card">
        <div class="card-h"><div><div class="t">Kurulum Kodu</div><div class="s">Kanalı seçince kod burada oluşur</div></div></div>
        <!-- 08-14: sabit Cloudflare Worker ornegi kaldirildi. Kart varsayilan
             olarak WordPress secili aciliyordu ama kod bloğu Cloudflare
             gosteriyordu; renderSetupCode secili kanala gore gercek snippet'i
             (tenant kimligiyle) basiyor. -->
        <div class="codeblock"><span class="cmt">// Kanal seçildiğinde kurulum kodu burada oluşur.</span></div>
      </div>
      <div class="card">
        <div class="card-h"><div><div class="t">Canlı Doğrulama</div><div class="s">Varlıklar sitende gerçekten görünüyor mu</div></div></div>
        <!-- 08-14: uc sahte dogrulama satiri ("JSON-LD enjekte edildi · 2 sa
             once", "llms.txt yayinda: 200 OK", "Son AI crawl: GPTBot")
             markup'tan cikarildi. bindSetup bunlari zaten JS ile siliyordu,
             yani yalniz oturum acmis kullanicida gizleniyorlardi.
             UYARI: bu yoruma TERS TIRNAK koyma. -->
        <div class="note2 setup-vnote" style="margin-top:0">Site bağlantısı kurulunca JSON-LD/llms.txt canlı doğrulaması ve yapay zekâ ziyaret kayıtları burada görünür. Güncel ölçüm: Genel Bakış.</div>
      </div>
    </div>
  </section><!-- /ekran: kurulum -->

  <!-- ═══════════ EKRAN: ÖNCELİKLİ AKSİYONLAR ═══════════ -->
  <!-- ═══════════ İLETİŞİM (panel içi destek formu) ═══════════
       UYARI: bu yorumlara TERS TIRNAK koyma, sablon dizesi erken kapanir
       (ayni tuzaga 09-03te iki kez dusuldu, nobetci yakaladi).
       ⚠️⚠️ 09-03 kullanıcı isteği: "panelde iletişime geçince landingdeki
          iletişime gitmesin, panel içindeki iletişim formu olsun". Panelin
          üç yerindeki bağlantı (footer, genel bakış, sihirbaz) kullanıcıyı
          /#iletisim ile SPA'nın dışına, pazarlama sayfasına atıyordu.
       ⚠️⚠️ FORM AD/E-POSTA SORMUYOR, bilerek: kimlik oturumdan geliyor
          (POST /api/v1/support gövdeden e-posta OKUMUYOR). Sormak hem
          gereksiz sürtünme hem de kullanıcının başkasının adresini yazmasına
          açık kapı olurdu.
       ⚠️⚠️ KVKK ONAY KUTUSU DA YOK, ve bu bir eksiklik DEĞİL: landing formunda
          rıza var çünkü orada anonim ziyaretçi ilk kez veri bırakıyor. Burada
          ad ve e-posta zaten hesapta, işleme sebebi sözleşmenin ifası. Kutu
          koymak işleme sebebini yanlış beyan etmek olurdu. Gerekçenin tamamı
          controllers/supportController.js başında; oraya bakmadan buraya
          onay kutusu EKLEME. -->
  <section class="screen" data-screen="iletisim" style="display:none">
    <section class="hero">
      <div class="greet">
        <div style="display:flex; align-items:center; gap:14px">
          <button class="backbtn" data-screen="overview" aria-label="Geri dön"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M19 12H5M11 18l-6-6 6-6"/></svg></button>
          <div><h1>İletişim</h1><div class="sub">Sorunuzu buradan yazın, ekibimiz yanıtlasın</div></div>
        </div>
      </div>
    </section>
    <div class="screen-body">
      <div class="card" style="max-width:680px">
        <div class="card-h"><div class="t">Bize yazın</div></div>
        <!-- Kimden gittiği AÇIKÇA yazılıyor: kullanıcı ne gönderdiğini
             görmeden "Gönder"e basmamalı. Adres bindIletisim dolduruyor. -->
        <p class="note2" id="iltKimden" style="margin:0 0 14px">Hesabınızdaki e-posta adresiyle gönderilecek.</p>
        <form id="iletisimForm" novalidate>
          <div class="set-field">
            <label for="ilt-konu">Konu</label>
            <select class="input" id="ilt-konu" name="topic"></select>
          </div>
          <div class="set-field" style="margin-top:12px">
            <label for="ilt-mesaj">Mesajınız</label>
            <textarea class="input" id="ilt-mesaj" name="message" rows="7" placeholder="Neye ihtiyacınız olduğunu birkaç cümleyle anlatın." required></textarea>
          </div>
          <p class="qs-note" id="iltDurum" style="margin:10px 0 0" hidden></p>
          <div style="display:flex; gap:10px; align-items:center; margin-top:14px">
            <button type="submit" class="btn btn-ink" id="iltGonder">Gönder</button>
            <!-- ⚠️ Doğrudan e-posta yolu HER ZAMAN görünür: SMTP kapalıysa ya da
                 kullanıcının e-postası doğrulanmamışsa (uç sıkı authenticate
                 altında) form çalışmaz ve tek çıkış bu bağlantıdır. -->
            <span class="qs-note">ya da <a href="mailto:info@okamihub.com">info@okamihub.com</a></span>
          </div>
        </form>
      </div>
    </div>
  </section>

  <section class="screen" data-screen="actions" style="display:none">
    <section class="hero">
      <div class="greet">
        <div style="display:flex; align-items:center; gap:14px">
          <button class="backbtn" data-screen="overview" aria-label="Geri dön"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M19 12H5M11 18l-6-6 6-6"/></svg></button>
          <div><h1>Öncelikli Aksiyonlar</h1><div class="sub">Skoru en çok yükseltecek işler · <b class="tn-name">siteniz</b></div></div>
        </div>
        <div class="greet-actions"><button class="btn btn-ink" data-panel-action="drafts"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 5v14M5 12h14"/></svg> Toplu taslak</button></div>
      </div>
    </section>
    <div class="screen-body">
      <div class="card">
        <div class="card-h"><div><div class="t">İlerleme</div><div class="s">Tamamlanan aksiyonlar skoru yükseltir</div></div><span class="badge ok" id="aprogEarned" style="display:none"><span class="pt"></span></span></div>
        <div style="display:flex; align-items:baseline; gap:12px; margin-bottom:10px"><b style="font-size:20px; letter-spacing:-.01em" id="aprogLbl">—</b><span class="sub" style="font-size:13px">tamamlandı</span></div>
        <div class="aprog"><i id="aprogBar" style="width:0%"></i></div>
      </div>

      <div class="card">
        <div class="card-h"><div><div class="t">Açık Aksiyonlar</div><div class="s">Etki sırasına göre</div></div></div>
        <!-- 08-14: bes uydurma aksiyon karti (puan tahminleri, "Taslak
             olustur"/"Yazar ekle" gibi bagsiz dugmeler dahil) kaldirildi;
             bindActions coaching.actions ile dolduruyor, bos ise durustce
             "Su an acik aksiyon yok." diyor. -->
        <div class="actions-list" id="actOpen"></div>
      </div>

      <div class="card">
        <div class="card-h"><div><div class="t">Tamamlanan</div><div class="s">Gözlemlenen skor değişimi: nedensellik ölçümü değil, gözlem</div></div></div>
        <div class="actions-list" id="actDone"></div>
      </div>

      <!-- 10-14: KARSILASTIRMA GRUBU SONUCU. Uc (GET /insights/:id/holdout)
           uzun suredir canliydi ve panel onu HIC okumuyordu; urunun en guclu
           parcasi (artis bizden mi, genel trendden mi) musteriye hic
           gorunmuyordu. Ustteki "Tamamlanan" karti bilerek "gozlem" diyor,
           bu kart o gozlemin nedensellik tarafini soyluyor.
           Govdeyi bindHoldout yaziyor. UYARI: bu yoruma TERS TIRNAK koyma. -->
      <div class="card span2" id="holdoutKart">
        <div class="card-h"><div><div class="t">Karşılaştırma Grubu</div><div class="s" id="holdoutMeta">Artış iyileştirmeden mi geliyor</div></div><span class="badge no" id="holdoutRozet" style="display:none"><span class="pt"></span></span></div>
        <div id="holdoutGovde"><div class="s" style="color:var(--sub)">Yükleniyor…</div></div>
      </div>
    </div>
  </section><!-- /ekran: aksiyonlar -->

  <!-- ═══════════ EKRAN: PROFİL ═══════════ -->
  <section class="screen" data-screen="profile" style="display:none">
    <section class="hero">
      <div class="greet">
        <div style="display:flex; align-items:center; gap:14px">
          <button class="backbtn" data-screen="overview" aria-label="Geri dön"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M19 12H5M11 18l-6-6 6-6"/></svg></button>
          <div><h1>Profil</h1></div>
        </div>
      </div>
    </section>
    <div class="screen-body" style="max-width:680px">
      <div class="card" style="padding:0; overflow:hidden">
        <div style="display:flex; align-items:center; justify-content:space-between; padding:18px 22px; border-bottom:1px solid var(--hair)"><div class="t">Profili Düzenle</div></div>
        <div class="pcover">
          <span class="clabel">Varsayılan profil arka planı</span>
          <div class="cover-btns">
            <button class="cbtn" title="Görsel ekle"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-5-5L5 21"/></svg></button>
            <button class="cbtn" title="Kaldır"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 6 6 18M6 6l12 12"/></svg></button>
          </div>
          <div class="pavatar"><span class="av-up"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-5-5L5 21"/></svg></span></div>
        </div>
        <div style="padding:48px 22px 22px">
          <div class="set-row">
            <div class="set-field"><label for="pfAd">Ad</label><input class="input" id="pfAd" name="ad" autocomplete="given-name" value="" placeholder="Adın" /></div>
            <div class="set-field"><label for="pfSoyad">Soyad</label><input class="input" id="pfSoyad" name="soyad" autocomplete="family-name" value="" placeholder="Soyadın" /></div>
          </div>
          <div class="set-field"><label for="pfKullanici">Kullanıcı adı</label><div class="input-check"><input class="input" id="pfKullanici" name="kullaniciAdi" autocomplete="username" value="" placeholder="kullanici-adi" /><svg class="ic-check" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"><path d="m5 12 5 5 9-11"/></svg></div></div>
          <div class="set-field"><label for="bioField">Biyografi</label><textarea class="input" id="bioField" name="biyografi" maxlength="160" rows="3" placeholder="Kısa biyografi (en fazla 160 karakter)" style="resize:vertical; min-height:78px"></textarea><div class="char-count" id="bioCount">— karakter kaldı</div></div>
          <!-- ⚠️ SARMA VAR (10-05, iPhone 17'de olculdu): "Hesabi sil" + "Iptal"
               + "Degisiklikleri kaydet" tek satirda 239 CSS px istiyor, satira
               237 dusuyordu ve sagdaki dugmenin 4 pikseli kirpiliyordu.
               flex-wrap satiri yalniz tasacagi zaman ikiye boluyor; masaustunde
               hicbir sey degismiyor.
               UYARI: bu yoruma TERS TIRNAK koyma, sablon dizesi erken kapanir. -->
          <div style="display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:10px; margin-top:6px; padding-top:16px; border-top:1px solid var(--hair)">
            <!-- 08-12: silme akisi bindAccount icinde bagli (secici
                 .btn-danger); buraya kimlik verildi ki secici kazara
                 degisirse de yakalansin. Uc: DELETE /api/auth/me, parola
                 zorunlu (authController re-auth istiyor: ele gecen bir
                 oturum hesabi silemesin).
                 UYARI: bu yoruma TERS TIRNAK koyma, sablon dizesi erken
                 kapanir (bu dosyada besinci kez oldu). -->
            <button class="btn btn-danger" id="hesabiSil">Hesabı sil</button>
            <div style="display:flex; gap:10px">
              <button class="btn" style="border:1px solid var(--rule); color:var(--ink); background:var(--card)">İptal</button>
              <button class="btn btn-ink">Değişiklikleri kaydet</button>
            </div>
          </div>
        </div>
      </div>
    </div>
  </section><!-- /ekran: profil -->

  <!-- ═══════════ EKRAN: AYARLAR ═══════════ -->
  <section class="screen" data-screen="settings" style="display:none">
    <section class="hero">
      <div class="greet">
        <div style="display:flex; align-items:center; gap:14px">
          <button class="backbtn" data-screen="overview" aria-label="Geri dön"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M19 12H5M11 18l-6-6 6-6"/></svg></button>
          <div><h1>Ayarlar</h1><div class="sub">Güvenlik, bildirim ve ekip tercihleri · <b>hesabın</b></div></div>
        </div>
      </div>
    </section>
    <div class="screen-body">
     <div class="vis-layout">
      <aside class="subnav">
        <button class="subnav-item active" data-sub="guvenlik"><span class="sni"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg></span>Güvenlik</button>
        <button class="subnav-item" data-sub="bildirim"><span class="sni"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 8a6 6 0 1 0-12 0c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.7 21a2 2 0 0 1-3.4 0"/></svg></span>Bildirimler</button>
        <button class="subnav-item" data-sub="ekip"><span class="sni"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/></svg></span>Ekip</button>
      </aside>
      <div class="vis-content">

       <div class="vis-sub" data-sub="guvenlik">
        <div class="card">
          <div class="card-h"><div><div class="t">E-posta Adresi</div><div class="s">Girişte ve bildirimlerde kullanılır</div></div></div>
          <div class="set-field"><label for="setEposta">E-posta</label><input class="input" id="setEposta" name="eposta" type="email" autocomplete="email" value="" placeholder="ad@sirket.com" /></div>
          <button class="btn btn-ink">E-postayı güncelle</button>
        </div>
        <div class="card">
          <div class="card-h"><div class="t">Şifre</div></div>
          <div class="set-field"><label for="setMevcutSifre">Mevcut şifre</label><input class="input" id="setMevcutSifre" name="mevcutSifre" type="password" autocomplete="current-password" placeholder="••••••••" /></div>
          <div class="set-row">
            <div class="set-field"><label for="setYeniSifre">Yeni şifre</label><input class="input" id="setYeniSifre" name="yeniSifre" type="password" autocomplete="new-password" /></div>
            <div class="set-field"><label for="setYeniSifre2">Yeni şifre (tekrar)</label><input class="input" id="setYeniSifre2" name="yeniSifreTekrar" type="password" autocomplete="new-password" /></div>
          </div>
          <button class="btn btn-ink">Şifreyi güncelle</button>
        </div>
        <div class="card">
          <div class="card-h"><div><div class="t">İki Adımlı Doğrulama (2FA)</div><div class="s">Authenticator uygulamasıyla ekstra güvenlik</div></div><span class="badge no"><span class="pt"></span>Kapalı</span></div>
          <p style="font-size:13px; color:var(--sub); line-height:1.6; margin:0 0 14px">Etkinleştirince girişte 6 haneli kod istenir; hesabını ele geçirilmeye karşı korur.</p>
          <button class="btn btn-ink">2FA'yı etkinleştir</button>
        </div>
        <div class="card">
          <div class="card-h"><div class="t">Aktif Oturumlar</div></div>
          <!-- SAHTE CIHAZ LISTESI KALDIRILDI (08-12, kullanici: "acik olmayan
               cihazlar olmamali"). Burada "macOS · Chrome · Istanbul · su an
               aktif" ve "iPhone · Safari · Istanbul · 2 gun once" diye IKI
               UYDURMA satir vardi; ikisi de sabit metindi, hicbir veriye
               bagli degildi. Konum bilgisi de uydurmaydi.
               UYARI: gercek bir liste icin BACKEND YOK. routes/auth.js
               yalniz logout ve logout-all sunuyor; oturumlari cihaz cihaz
               listeleyen bir uc yazilmadan bu bolum doldurulamaz. Uydurma
               satir geri koyma.
               UYARI: bu yoruma TERS TIRNAK koyma, sablon dizesi erken
               kapanir. -->
          <p style="font-size:13px; color:var(--sub); line-height:1.6; margin:0 0 14px">Şu anda bu cihazda oturum açıksınız. Parolanızın veya bir cihazınızın ele geçtiğini düşünüyorsanız tüm oturumları kapatın; bu cihaz dâhil her yerde yeniden giriş gerekir.</p>
          <button class="btn" id="oturumlariKapat" style="border:1px solid var(--rule); color:var(--ink); background:var(--card); margin-top:0">Tüm oturumları kapat</button>
        </div>
       </div>

       <div class="vis-sub" data-sub="bildirim" hidden>
        <div class="card">
          <div class="card-h"><div><div class="t">Bildirim Tercihleri</div><div class="s">Hangi olaylarda haber verelim</div></div></div>
          <div class="switch-row"><div><div class="sw-t">Haftalık rapor e-postası</div><div class="sw-d">Her pazartesi görünürlük özeti</div></div><button class="switch on" data-switch aria-label="Aç/kapa"></button></div>
          <div class="switch-row"><div><div class="sw-t">Anomali uyarıları</div><div class="sw-d">Skor düşüşü / rakip geçişi</div></div><button class="switch on" data-switch aria-label="Aç/kapa"></button></div>
          <div class="switch-row"><div><div class="sw-t">İyileştirme doğrulandı</div><div class="sw-d">Önce/sonra sonucu hazır olunca</div></div><button class="switch on" data-switch aria-label="Aç/kapa"></button></div>
          <div class="switch-row"><div><div class="sw-t">Ürün güncellemeleri</div><div class="sw-d">Yeni özellikler ve duyurular</div></div><button class="switch" data-switch aria-label="Aç/kapa"></button></div>
        </div>
       </div>

       <div class="vis-sub" data-sub="ekip" hidden>
        <div class="card">
          <div class="card-h"><div><div class="t">Ekip Üyeleri</div><div class="s">Ekip yönetimi</div></div><button class="btn btn-ink" style="font-size:13px"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 5v14M5 12h14"/></svg> Üye davet et</button></div>
        </div>
        <div class="card">
          <!-- ⚠️ Rozet "AGENCY planı" diyordu; o kademe panelden satın alınamıyor
               (self-servis üç paket de PRO veriyor), bu yüzden musterinin
               gorebilecegi ad kullaniliyor. -->
          <div class="card-h"><div><div class="t">White-label Rapor</div><div class="s">Ajans markanla paylaşılabilir raporlar</div></div><span class="badge" style="padding:2px 9px; background:var(--inset); color:var(--sub)">Ajans Ortaklığı</span></div>
          <div class="set-field"><label for="setMarkaAdi">Marka adı</label><input class="input" id="setMarkaAdi" name="markaAdi" value="" placeholder="Marka adı (boş = Okami)" /></div>
          <div class="set-field"><label for="setLogoUrl">Logo</label><button class="btn" style="border:1px solid var(--rule); color:var(--ink); background:var(--card)">Logo yükle</button></div>
          <button class="btn btn-ink">Kaydet</button>
        </div>
       </div>

      </div>
     </div>

     <!-- YASAL VE KAYNAKLAR, YALNIZ TELEFONDA (08-31).
          NEDEN VAR: kullanici footer'in mobilde HIC olmamasini istedi
          ("panelin mobil kisminda footer olmasin"). Footer gidince bu
          baglantilarin telefonda baska kapisi kalmiyordu; olculdu (panele
          girmis kullanici acisindan):
            /cerezler ve /sss  -> YALNIZ footer'da
            /kvkk /gizlilik /iade -> yalniz kayit ve sihirbaz ekranlarinda,
              yani oturum acmis kullanici oralara ULASAMIYOR
          Cerez bagi ozellikle onemli: cerez bandinin kendi metni "Tercihinizi
          sonradan degistirebilirsiniz" diyor. Baglantiyi kaldirmak, yasal bir
          bildirimde verilen sozu bos cikarirdi.
          NEDEN AYARLAR EKRANI: mobil uygulamalarda yasal/hakkinda bloklarinin
          bilinen yeri burasi ve ekran profil menusunden iki dokunus uzakta.
          UYARI 1: kart ALT SEKMELERIN DISINDA (vis-layout'tan sonra), yoksa
            "Guvenlik / Bildirimler / Ekip" sekmelerinden birinin arkasina
            saklanirdi ve yasal baglantinin gizli olmasi kabul edilemez.
          UYARI 2: liste footer'la BIREBIR ayni; ikisi ayrisirsa telefonda
            eksik yasal yuzey olusur ve kimse fark etmez. Nobetci ikisini
            karsilastiriyor.
          UYARI 3: masaustunde GIZLI (CSS), cunku orada footer duruyor;
            gorunur olsaydi ayni bloktan iki tane olurdu.
          UYARI 4: bu yoruma TERS TIRNAK koyma. -->
     <div class="card okp-mobil-yasal">
       <div class="card-h"><div><div class="t">Yasal ve kaynaklar</div><div class="s">Sözleşmeler, çerez tercihi ve iletişim</div></div></div>
       <div class="mobil-yasal-baglar">
         <a href="#" data-screen="rehber">Rehber</a>
         <a href="/llms.txt">llms.txt</a>
         <a href="/sss">Sık sorulanlar</a>
         <a href="#" data-screen="iletisim">İletişim</a>
         <a href="mailto:info@okamihub.com">info@okamihub.com</a>
       </div>
       <div class="mobil-yasal-baglar mobil-yasal-hukuk">
         <a href="/kvkk">KVKK</a>
         <a href="/gizlilik">Gizlilik</a>
         <a href="/sozlesme">Şartlar</a>
         <a href="/cerezler">Çerezler</a>
         <a href="/iade">İptal ve iade</a>
       </div>
       <div class="mobil-yasal-telif">© 2026 Okami</div>
     </div>
    </div>
  </section><!-- /ekran: profil & ayarlar -->

  <!-- ═══════════ EKRAN: REHBER ═══════════ -->
  <section class="screen" data-screen="rehber" style="display:none">
    <section class="hero">
      <div class="greet">
        <div style="display:flex; align-items:center; gap:14px">
          <button class="backbtn" data-screen="overview" aria-label="Geri dön"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M19 12H5M11 18l-6-6 6-6"/></svg></button>
          <div><h1>Rehber</h1><div class="sub">Okami'yi en verimli kullanman için kılavuz</div></div>
        </div>
      </div>
    </section>
    <div class="screen-body">
     <div class="vis-layout">
      <aside class="subnav">
        <button class="subnav-item active" data-sub="baslangic"><span class="sni"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M5 3l14 9-14 9V3z"/></svg></span>Başlangıç</button>
        <button class="subnav-item" data-sub="konular"><span class="sni"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/></svg></span>Konular</button>
        <button class="subnav-item" data-sub="adimlar"><span class="sni"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M10 6h11M10 12h11M10 18h11M4 6h.01M4 12h.01M4 18h.01"/></svg></span>Adımlar</button>
        <button class="subnav-item" data-sub="sss"><span class="sni"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><path d="M9.1 9a3 3 0 0 1 5.8 1c0 2-3 3-3 3"/><path d="M12 17h.01"/></svg></span>SSS</button>
        <button class="subnav-item" data-sub="ipuclari"><span class="sni"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M9 18h6M10 22h4M12 2a7 7 0 0 0-4 12.7c.5.4.8 1 .8 1.6V17h6.4v-.7c0-.6.3-1.2.8-1.6A7 7 0 0 0 12 2z"/></svg></span>İpuçları</button>
      </aside>
      <div class="vis-content">
       <div class="vis-sub" data-sub="baslangic">
      <div class="card">
        <div class="card-h"><div><div class="t">Hızlı Başlangıç</div><div class="s">Doğrulama döngüsü: 5 adımda AI'da görünür ol</div></div></div>
        <div class="gsteps">
          <div class="gstep"><span class="gn">1</span><div><div class="gt">Teşhis</div><div class="gd">${motorlardaMetni()} hedef sorgularda görünürlüğünü ölç, rakip açığını gör.</div></div></div>
          <div class="gstep"><span class="gn">2</span><div><div class="gt">Düzelt</div><div class="gd">Eksik yapısal sinyalleri (JSON-LD, llms.txt, sameAs) ve içerik boşluklarını belirle.</div></div></div>
          <div class="gstep"><span class="gn">3</span><div><div class="gt">Yayınla</div><div class="gd">Düzeltmeleri sitene ekle: WordPress eklentisi ya da hazır kod.</div></div></div>
          <div class="gstep"><span class="gn">4</span><div><div class="gt">Doğrula</div><div class="gd">Önce/sonra taramayla gerçek artış doğrulanır: şişirilmiş değil, doğrulanmış skor.</div></div></div>
          <div class="gstep"><span class="gn">5</span><div><div class="gt">Kazan</div><div class="gd">Daha fazla AI alıntısı → daha fazla nitelikli trafik ve müşteri.</div></div></div>
        </div>
      </div>

      <div class="card">
        <div class="card-h"><div><div class="t">Temel Kavramlar</div><div class="s">GEO sözlüğü: panelde geçen terimler</div></div></div>
        <dl style="margin:0">
          <div class="gdef"><dt>GEO</dt><dd>Generative Engine Optimization: AI motorlarının cevaplarında alıntılanmak için optimizasyon. SEO sıralama içindir; GEO alıntı içindir.</dd></div>
          <div class="gdef"><dt>Anılma (markanın cevapta geçmesi)</dt><dd>Bir AI motorunun cevabında markanı/sayfanı kaynak göstermesi. Asıl ölçtüğümüz şey budur.</dd></div>
          <div class="gdef"><dt>Görünürlük Skoru</dt><dd>${motorlardaMetni()} hedef sorularında anılma oranından türetilen 0–100 puan.</dd></div>
          <div class="gdef"><dt>Pazar Payı (SoV)</dt><dd>Rakiplerle kıyasla, yapay zekâ cevaplarındaki toplam anılma içindeki payın.</dd></div>
          <div class="gdef"><dt>Rakip Farkı</dt><dd>Rakibin anıldığı ama senin görünmediğin soru sayısı (eksi = geridesin).</dd></div>
          <div class="gdef"><dt>Yapısal Sinyal</dt><dd>Yapay zekânın seni doğru anlaması için siteye eklenen tanıtım kodları: JSON-LD, llms.txt, sameAs.</dd></div>
          <div class="gdef"><dt>llms.txt</dt><dd>Sitenin kökünde, AI motorlarına işini özetleyen standart metin dosyası.</dd></div>
          <div class="gdef"><dt>sameAs / Entity</dt><dd>Markanı dış kaynaklara (LinkedIn, Wikidata…) bağlayan kimlik-doğrulama bağlantıları.</dd></div>
          <div class="gdef"><dt>İyileştirme</dt><dd>Site için üretilen düzeltmelerin yayınlanması; öncesi/sonrası kaydedilir, geri alınabilir.</dd></div>
          <div class="gdef"><dt>Before/After</dt><dd>Aynı soru setiyle önce/sonra ölçülür; artış gerçekse Doğrulandı rozeti alır.</dd></div>
        </dl>
      </div>

       </div>
       <div class="vis-sub" data-sub="konular" hidden>
      <div class="card">
        <div class="card-h"><div class="t">Konular</div></div>
        <div class="guide-grid">
          <button type="button" class="gtopic" data-screen="setup"><span class="gi"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M5 3l14 9-14 9V3z"/></svg></span><div class="gtt">Başlarken</div><div class="gtd">Hesap kurulumu, ilk tarama ve site ekleme.</div></button>
          <button type="button" class="gtopic" data-screen="visibility"><span class="gi"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7z"/><circle cx="12" cy="12" r="3"/></svg></span><div class="gtt">AI Görünürlük</div><div class="gtd">Skor, motor performansı, anılma ve kaybedilen sorular.</div></button>
          <button type="button" class="gtopic" data-screen="setup"><span class="gi"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="m8 6-6 6 6 6M16 6l6 6-6 6"/></svg></span><div class="gtt">Yapısal Sinyaller</div><div class="gtd">JSON-LD schema, llms.txt ve meta etiketleri.</div></button>
          <button type="button" class="gtopic" data-screen="setup"><span class="gi"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M16 16l-4-4-4 4M12 12v9"/><path d="M20 16.6A5 5 0 0 0 18 7h-1.3A8 8 0 1 0 4 15.3"/></svg></span><div class="gtt">Yayınlama ve Eklenti</div><div class="gtd">WordPress eklentisi, kod snippet'i ve doğrulama.</div></button>
          <button type="button" class="gtopic" data-screen="content" data-sub="boost"><span class="gi"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 3v18h18"/><path d="m7 14 4-4 3 3 5-6"/></svg></span><div class="gtt">Before/After Sonucu</div><div class="gtd">İyileştirme ve doğrulanmış artış ölçümü.</div></button>
          <button type="button" class="gtopic" data-screen="seo" data-sub="otorite"><span class="gi"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="7"/><path d="m21 21-4.3-4.3"/></svg></span><div class="gtt">SEO &amp; Entity</div><div class="gtd">Teknik sağlık, sameAs, otorite dizinleri.</div></button>
          <button type="button" class="gtopic" data-screen="competitors"><span class="gi"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/></svg></span><div class="gtt">Rakip Analizi</div><div class="gtd">Rakip farkı, pazar payı ve kıyaslama.</div></button>
          <button type="button" class="gtopic" data-screen="billing"><span class="gi"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 10h18"/></svg></span><div class="gtt">Faturalandırma</div><div class="gtd">Plan, kota ve fatura yönetimi.</div></button>
        </div>
      </div>

       </div>
       <div class="vis-sub" data-sub="adimlar" hidden>
      <div class="card">
        <div class="card-h"><div><div class="t">Adım Adım: İlk Skordan İlk Sonuca</div><div class="s">~1 hafta içinde ilk doğrulanmış artış</div></div></div>
        <div class="ghd">1 · Hesabını ve siteni bağla</div>
        <p class="gp">Onboarding'de web siteni gir: sektör/konum otomatik algılanır, doğru schema tipi (LocalBusiness vb.) seçilir. 1–2 rakibini ekle. <b>Hedef sorgular kurulumda senin için üretilir</b>; AI Görünürlük → Sorgular sekmesinden görebilir, düzenleyebilir ve yeniden ürettirebilirsin.</p>
        <div class="ghd">2 · İlk taramayı çalıştır</div>
        <p class="gp">${motorlardaMetni()} hedef sorgularında alıntılanıp alıntılanmadığın taranır; ~2 dakikada ilk görünürlük skorun ve rakip açığın hazır olur.</p>
        <div class="gtip"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><path d="M12 16v-4M12 8h.01"/></svg>İlk skorun düşükse panik yok, bu <b>başlangıç çizgisi</b>. Asıl önemli olan yayın sonrası gerçek artış.</div>
        <div class="ghd">3 · Eksikleri gör (Diagnose)</div>
        <p class="gp">AI Görünürlük → <b>Kaybedilenler</b> ve <b>Kaynaklar</b>'da neden alıntılanmadığını; SEO → <b>Otorite &amp; Erişim</b>'de yapısal/entity eksiklerini incele.</p>
        <div class="ghd">4 · Düzelt ve Yayınla</div>
        <p class="gp">Kurulum'dan schema/llms.txt/meta sinyallerini üret, WordPress eklentisi ya da snippet ile <b>sunucu-tarafı yayınla</b>. Onaylamadan hiçbir şey canlıya gitmez.</p>
        <div class="ghd">5 · Doğrula (Prove → Earn)</div>
        <p class="gp">İçerik → <b>İyileştirme Geçmişi</b>'nden önce/sonra taramayı doğrula. Artış yalnızca gerçekse <b>Doğrulandı</b> rozeti alır; sonra daha fazla alıntı = daha fazla trafik.</p>
        <div class="gtip warn"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/><path d="M12 9v4M12 17h.01"/></svg>Skor "düştü" gibi görünürse önce <b>hedef sorgu seti</b> değişti mi bak; sonra kaybedilen sorgulara ve rakip içeriğine in.</div>
      </div>

       </div>
       <div class="vis-sub" data-sub="sss" hidden>
      <div class="card">
        <div class="card-h"><div class="t">Sık Sorulan Sorular</div></div>
        <details class="faq"><summary>GEO nedir, SEO'dan farkı ne? <span class="fqx">+</span></summary><div class="fqa">SEO Google'da sıralama için; GEO (Generative Engine Optimization) ChatGPT/Gemini/Perplexity gibi AI motorlarının cevaplarında <b>alıntılanmak</b> için. GEO yapısal sinyal + otorite + dürüst ölçüm gerektirir.</div></details>
        <details class="faq"><summary>Kaç AI motorunda ölçüyorsunuz? <span class="fqx">+</span></summary><div class="fqa">Şu anda ${motorSayisiMetni()}${aktifMotorlar().length ? ": <b>${esc(aktifMotorlar().join(', '))}</b>" : ''}. Her birinde hedef sorgularında alıntılanıp alıntılanmadığını tarar. Motor kırılımı kartında hangi motorda ne skor aldığını tek tek görürsün.</div></details>
        <details class="faq"><summary>Skorum neden düştü? <span class="fqx">+</span></summary><div class="fqa">Önce <b>hedef sorgu setin</b> değişti mi bak: soru listesi değişince skor da değişir. Gerçek düşüş ise kaybedilen sorgular ve rakip içeriğinde görünür.</div></details>
        <details class="faq"><summary>Yayınlama sitemi otomatik mi değiştirir? <span class="fqx">+</span></summary><div class="fqa">Hayır. Taslaklar ve sinyaller <b>panel onayın olmadan</b> yayınlanmaz; sen onayladıktan sonra WordPress eklentisi/snippet ile uygulanır. Her zaman önceki sürüme dönebilirsin.</div></details>
        <details class="faq"><summary>Before/after ölçümü nasıl çalışır? <span class="fqx">+</span></summary><div class="fqa">Bir iyileştirme öncesi ve sonrası aynı soru setiyle tarama yapılır; artış yalnızca <b>doğrulanan</b> fark olarak (Doğrulandı) gösterilir; şişirme yok.</div></details>
        <details class="faq"><summary>Hangi siteler/CMS destekleniyor? <span class="fqx">+</span></summary><div class="fqa">WordPress için tek-tık eklenti var; diğer sistemlerde (özel/headless) küçük bir hazır kod ya da sunucu tarafında otomatik ekleme kullanılır.</div></details>
        <details class="faq"><summary>Tarama kotası nasıl işliyor? <span class="fqx">+</span></summary><div class="fqa">Her paketin bir tarama hakkı var; hakkın, DÖNEMİ ve kalanı Kullanım kartında yazılı (ücretsiz kademede dönem AYLIK DEĞİL, ömür boyu 1 ölçüm). Bir tarama = tüm hedef sorgular × motorlar. Kota bitince yeni tarama yapılmaz.</div></details>
        <!-- ⚠️ 08-14: "AGENCY planında çok-tenant" DENİYORDU ama panelden AGENCY
             SATIN ALINAMIYOR: self-servis üç paketin üçü de PRO kademesi veriyor
             (config/plans.js), Ajans Ortaklığı teklif usulü. Var olmayan bir
             planı satmayan bir cümleyle değiştirildi; sayılar kademe
             limitlerinden (FREE 1 / PRO 3). -->
        <details class="faq"><summary>Birden fazla site ekleyebilir miyim? <span class="fqx">+</span></summary><div class="fqa">Ücretsiz kademede 1 site, ücretli paketlerde 3 site izleyebilirsin. Üstteki site seçicisinden geçiş yap; her sitenin skoru, rakipleri ve raporları ayrı tutulur. Daha fazlası için Ajans Ortaklığı var, o paket teklif usulü.</div></details>
        <details class="faq"><summary>Verilerim güvende mi (KVKK)? <span class="fqx">+</span></summary><div class="fqa">Veriler şifreli saklanır; hesabını sildiğinde tüm site verisi, taramalar ve raporlar kalıcı olarak silinir. <b>Geri alınamaz</b>: silme anında uygulanır, bekleme ya da geri alma süresi yoktur.</div></details>
      </div>

       </div>
       <div class="vis-sub" data-sub="ipuclari" hidden>
      <div class="card">
        <div class="card-h"><div class="t">İpuçları &amp; En İyi Pratikler</div></div>
        <div class="gtip"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><path d="M12 16v-4M12 8h.01"/></svg>Sorgularını AI Görünürlük → <b>Sorgular</b> sekmesinden düzenle ve <b>marka-nötr</b> tut ("en iyi yapı market İstanbul"), sadece marka adınla değil; gerçek müşteri böyle sorar.</div>
        <p class="gp">• <b>Önce yüksek-niyet sorgular:</b> "fiyat / öneri / en iyi" içerenler satışa yakın; onlara öncelik ver.</p>
        <p class="gp">• <b>Wikidata + LinkedIn:</b> entity otoritesinin en hızlı kazanımı; sameAs ile bağla.</p>
        <p class="gp">• <b>llms.txt'i güncel tut:</b> her iyileştirme sonrası önbelleği temizle; eski sürüm eşleşmezse uyarı çıkar.</p>
        <p class="gp">• <b>Haftalık tara:</b> AI cevapları sık değişir; haftalık rapor e-postasıyla düşüşleri erken yakala.</p>
        <p class="gp" style="margin-bottom:0">• <b>Rakip açığını kapat:</b> rakibin alıntılandığı sorgularda eksik içeriği grounded taslakla üret.</p>
      </div>

      <div class="card" style="display:flex; align-items:center; justify-content:space-between; gap:16px; flex-wrap:wrap">
        <div><div class="t" style="font-size:15px; font-weight:650">Aradığını bulamadın mı?</div><div style="font-size:13px; color:var(--sub); margin-top:3px">Ekibimiz Türkçe destek veriyor; genelde birkaç saat içinde döneriz.</div></div>
        <a class="btn btn-ink" href="mailto:info@okamihub.com"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg> Destek'e yaz</a>
      </div>
       </div>
      </div>
     </div>
    </div>
  </section><!-- /ekran: rehber -->

  <!-- ═══════════ EKRAN: YAKINDA ═══════════ -->
  <section class="screen" data-screen="soon" style="display:none">
    <section class="hero"><div class="greet"><div><h1 id="soonTitle">Ekran bulunamadı</h1><div class="sub">Aradığın bölüm panelde yok</div></div></div></section>
    <div class="screen-body">
      <div class="empty" style="margin-top:0">
        <span class="ei"><svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><circle cx="12" cy="12" r="9"/><path d="M12 8v4l3 2"/></svg></span>
        <!-- 08-14: metin eskimisti ("SEO, Icerik, Rakipler, Kurulum siradaki
             turda gelecek") - o dort ekran YAPILDI. Bu ekran artik yalnizca
             bilinmeyen bir data-screen degeri istenirse aciliyor, yani bir
             yazim hatasinin son duragi. Metin de onu soyluyor.
             UYARI: bu yoruma TERS TIRNAK koyma. -->
        <h3>Bu ekran bulunamadı</h3>
        <p>Aradığın bölüm panelde yok ya da adresi değişmiş. Genel Bakış'a dönüp üstteki menüden devam edebilirsin.</p>
        <button class="btn btn-ink" data-screen="overview"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="m12 19-7-7 7-7M5 12h14"/></svg> Genel Bakış'a dön</button>
      </div>
    </div>
  </section><!-- /ekran: yakında -->
</div>
  <footer class="sitefoot">
    <div class="foot-legal">
      <div class="foot-meta">
        <a href="#" data-screen="overview" class="foot-logo" aria-label="Genel Bakış"><img class="logo-swap is-light" src="/img/logo-okami.svg" alt="Okami" width="103" height="39"><img class="logo-swap is-dark" src="/img/logo-okami-light.svg" alt="" aria-hidden="true" width="103" height="39"></a>
        <span class="foot-copy">© 2026 Okami</span>
      </div>
      <nav class="foot-legal-links" aria-label="Panel alt bağlantıları">
        <a href="#" data-screen="iletisim">İletişim</a><a href="mailto:info@okamihub.com">info@okamihub.com</a>
        <span class="foot-sep" aria-hidden="true"></span>
        <a href="/kvkk">KVKK</a><a href="/gizlilik">Gizlilik</a><a href="/sozlesme">Şartlar</a><a href="/cerezler">Çerezler</a><a href="/iade">İptal ve iade</a>
        <span class="foot-sep" aria-hidden="true"></span>
        <a href="/sss">Sık sorulanlar</a><a href="/llms.txt">llms.txt</a>
      </nav>
    </div>
  </footer>

  </div><!-- /.kabuk -->

  <!-- ═══════════ ALTTAN ÇEKMECE (ortak bileşen) ═══════════
       Dört yerde aynı bileşen: hesap · site · dönem · alt sekmeler. Tek kural
       seti, tek erişilebilirlik işi.
       ⚠️⚠️ TEK DÜĞÜM, DÖRT İÇERİK. Her yüzey için ayrı bir çekmece yazmak
          dört ayrı odak tuzağı, dört ayrı Escape ve dört ayrı perde demekti;
          biri eksik kalırdı. Gövdeyi açan taraf dolduruyor.
       ⚠️ "aria-modal" ve "role="dialog"" ŞART: çekmece açıkken arkadaki
          içerik ekran okuyucuya kapanmalı.
       ⚠️ BAŞLIK BOŞ BAŞLIYOR ve "aria-labelledby" onu gösteriyor; açan taraf
          yazıyor, yoksa çekmece adsız bir diyalog olurdu.
       UYARI: bu yoruma TERS TIRNAK koyma. -->
  <div class="cek-perde" id="cekPerde" hidden></div>
  <div class="cek" id="cek" role="dialog" aria-modal="true" aria-labelledby="cekBaslik" hidden>
    <div class="cek-tut" aria-hidden="true"></div>
    <div class="cek-bas"><b id="cekBaslik"></b>
      <button type="button" class="cek-kapat" id="cekKapat" aria-label="Kapat">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg>
      </button>
    </div>
    <div class="cek-govde" id="cekGovde"></div>
  </div>

  <!-- ═══════════ KOMUT PALETİ (⌘K) ═══════════
       ⚠️⚠️ STİLLER HAZIRDI, YÜZEY YOKTU (10-04). app.html'deki 11 kural
          (kbar / kpanel / kfield / klist / kcat / kitem / ki / kk / kitem.hide)
          hiçbir markup tarafından kullanılmıyordu. Markup bu kuralların
          beklediği şekli birebir izliyor; yeni sınıf uydurulmadı.
       ⚠️ FİLTRE "kitem.hide" İLE: kural zaten o adla yazılmıştı, yani liste
          bir kez basılıp gizlenerek süzülüyor. Yeniden çizim yok, bu yüzden
          klavye seçimi de kaymıyor.
       ⚠️ SİTE SATIRLARI MARKUP'TA YOK: onları bindTenantPicker yazıyor
          (panel/06-veri.js). Buraya site adı yazma.
       ⚠️ GİZLİ EKRANLARA GİRİŞ VERMİYOR: tıklama ovSwitch'ten geçiyor, o da
          plan kilidini (gizliEkranlar) uyguluyor. Yine de palet kilitli
          ekranı LİSTELEMEMELİ, yoksa olmayan bir şeyi vaat eder; süzgeç
          navKilidiniUygula ile aynı listeyi kullanıyor.
       UYARI: bu yoruma TERS TIRNAK koyma. -->
  <div class="kbar" id="kbar" role="dialog" aria-modal="true" aria-label="Panelde ara">
    <div class="kpanel">
      <div class="kfield">
        <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>
        <input id="kInput" type="text" autocomplete="off" spellcheck="false" placeholder="Ekran ya da site ara" aria-label="Ara" />
        <kbd class="kk">esc</kbd>
      </div>
      <div class="klist" id="kList" role="listbox" aria-label="Sonuçlar">
        <div class="kcat" data-kcat="ekran">Bölümler</div>
        <div class="kitem" data-screen="overview" role="option" tabindex="-1"><span class="ki"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M3 10.5 12 3l9 7.5"/><path d="M5 9.5V21h14V9.5"/></svg></span><span class="kt">Genel Bakış</span></div>
        <div class="kitem" data-screen="visibility" role="option" tabindex="-1"><span class="ki"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M3 17.5 9 11l4 4 8-8.5"/><path d="M21 6.5h-5"/><path d="M21 6.5v5"/></svg></span><span class="kt">AI Görünürlük</span></div>
        <div class="kitem" data-screen="competitors" role="option" tabindex="-1"><span class="ki"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M4 20.5v-6h4.5v6"/><path d="M9.75 20.5V9h4.5v11.5"/><path d="M15.5 20.5v-8H20v8"/><path d="M2.5 20.5h19"/></svg></span><span class="kt">Rakipler</span></div>
        <div class="kitem" data-screen="rapor" role="option" tabindex="-1"><span class="ki"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M6 3.5h8l4 4V20.5H6z"/><path d="M14 3.5v4h4"/><path d="M9 12.5h6M9 16h4"/></svg></span><span class="kt">Rapor</span></div>
        <div class="kitem" data-screen="seo" role="option" tabindex="-1"><span class="ki"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5"/><path d="m15.5 15.5 4.5 4.5"/><path d="M8 11.5v2M10.5 8.5v5M13 10v3.5"/></svg></span><span class="kt">SEO</span></div>
        <div class="kitem" data-screen="content" role="option" tabindex="-1"><span class="ki"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M5 3.5h9l5 5V20.5H5z"/><path d="M14 3.5v5h5"/><path d="M8.5 13h7M8.5 16.5h4.5"/></svg></span><span class="kt">İçerik</span></div>
        <div class="kitem" data-screen="studio" role="option" tabindex="-1"><span class="ki"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M12 3.5 4 8v8l8 4.5 8-4.5V8z"/><path d="m4 8 8 4.5L20 8"/><path d="M12 12.5v8"/></svg></span><span class="kt">Studio</span></div>
        <div class="kitem" data-screen="setup" role="option" tabindex="-1"><span class="ki"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M9 3.5v5M15 3.5v5"/><path d="M6.5 8.5h11v4a5.5 5.5 0 0 1-11 0z"/><path d="M12 18v3"/></svg></span><span class="kt">Kurulum</span></div>
        <div class="kitem" data-screen="billing" role="option" tabindex="-1"><span class="ki"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 10h18"/></svg></span><span class="kt">Faturalandırma</span></div>
        <div class="kitem" data-screen="profile" role="option" tabindex="-1"><span class="ki"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/></svg></span><span class="kt">Profil</span></div>
        <div class="kitem" data-screen="settings" role="option" tabindex="-1"><span class="ki"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="M12 2.5v3M12 18.5v3M4.2 7l2.6 1.5M17.2 15.5 19.8 17M4.2 17l2.6-1.5M17.2 8.5 19.8 7"/></svg></span><span class="kt">Ayarlar</span></div>
        <div class="kitem" data-screen="rehber" role="option" tabindex="-1"><span class="ki"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/></svg></span><span class="kt">Rehber</span></div>
        <div class="kcat" data-kcat="site" hidden>Siteler</div>
        <div id="kSiteler"></div>
        <div class="kcat" id="kBos" hidden>Sonuç yok</div>
      </div>
    </div>
  </div>
</div>`;
  wireOverview();
  wireOverviewData();
}
// Deep-link hedef ekranı: route() bir panel URL'ine (/profil, /billing…) geldiğinde set edilir,
// wireOverview render sonrası bu ekrana geçer (null = varsayılan overview).
let pendingPanelScreen = null;
// Dropdown'dan seçilen aktif tenant (null = ilk skorlu tenant). wireOverviewData buna göre primary seçer.
let selectedTenantId = null;
/* ⚠️⚠️ SEÇİLİ SİTENİN ADRESİ (2026-10-02, rapor ekranı için). `selectedTenantId`
   yalnız kimliği taşıyor; rapor ucu (`/api/audit`) ADRES istiyor ve site
   listesi `wireOverviewData`nın içinde yerel bir değişkende duruyor, yani
   dışarıdan okunamıyordu.
   ⚠️ KİMLİKLE BİRLİKTE YAZILIYOR (`panel/06-veri.js`, `selectedTenantId` ile
      aynı satır grubunda): ikisi ayrı yerlerde güncellenirse ekran bir sitenin
      kimliğiyle başka bir sitenin adresini kullanır. Bu depoda aynı sınıf bir
      kez yaşandı: `selectedTenantId` elle seçilene kadar null kalıyordu ve
      Studio "önce bir site seçin" basıyordu. */
let selectedTenantUrl = '';
// Görünürlük dönem-toggle'ı (Günlük/Haftalık/Aylık) için son insights+tenant (AI trafik penceresini yeniler).
let _lastIns = null, _lastTid = null;
/* ——— ETKİN YETKİ: KADEME DEĞİL, SATIN ALINAN PAKET ———
   ⚠️⚠️ NİYE GEREKLİ: panelin dört yeri kullanıcıya PAKETİNDE OLMAYAN bir eylemi
      tarif ediyordu (rakip ekleme, edge anahtarı üretme, rakip karşılaştırması,
      içerik taslağı üretme). Sunucu bunları 403 ile reddediyor, yani kullanıcı
      ancak deneyip hata alarak öğreniyordu.
   ⚠️⚠️ KADEMEYE BAKMAK YETMİYOR (08-14 sunucu değişikliği): üç self-servis
      paketin de kademesi PRO ama `seo-danismanlik` (₺10.000) injector'ı
      KAPATIYOR. "FREE ise kapalı" kuralı bu müşteriye yanlış cevap verir ve
      yanlış katmanı (kademeyi) suçlar. Doğru kaynak `/api/v1/billing/status`
      → `usage` yükü: `{ plan, packageId, limits }`.
   ⚠️ VERİ YOKLUĞU ≠ KAPALI: yük gelmezse null kalıyor ve pakete bağlı cümleler
      YAZILMIYOR (nötr metin basılıyor). Bu dosyanın her yerindeki kural. */
let _panelYetki = null;
/* ⚠️⚠️ ÜÇ DURUMU AYIRIYOR, İKİSİNİ DEĞİL: `undefined` "veri hiç gelmedi",
   `null` "site hiç ölçülmemiş", tarih "şu an ölçülmüş". İkiye indirseydik
   (ör. yalnız `null`) panel açılışında, veri gelmeden, "Henüz ölçülmedi"
   rozeti yanıp sönerdi ve ölçülmüş bir siteye bakan kullanıcı bir an için
   yanlış bilgi görürdü. Başlangıç değeri bilerek `undefined`.
   Yazan: `bindOverview` (panel/06-veri.js). Okuyan: `taramaRozeti`. */
let _panelSonTarama;
/* ⚠️⚠️ AÇIK EKRANIN ADI, SATIR İÇİ STİLDEN OKUNMUYOR. İlk yazımda veri
   bağlayıcısı açık ekranı `:not([style*="display: none"])` ile arıyordu; iki
   sebeple yanlış: (1) o seçici boşluklu yazıma bağlı (`display:none` yazan bir
   satır eşleşmez), (2) bir nöbetçi kapsamsız `[data-screen]` seçicisi
   kullanımını kolluyor ve haklı olarak kırdı. Hangi ekranın açık olduğunu
   zaten `ovSwitch` biliyor; söylemesi yeterli. */
let _acikEkran = 'overview';
/** Bir limit anahtarının etkin değeri; yük gelmediyse `null` (hüküm yok). */
function panelLimiti(ad){
  if (!_panelYetki || !_panelYetki.limits) return null;
  const v = _panelYetki.limits[ad];
  return v === undefined ? null : v;
}
/** Özellik açık mı? `true` / `false` / `null` (bilinmiyor). ADMIN her zaman açık. */
function panelOzellikAcik(ad){
  if (store.role === 'ADMIN') return true;
  const v = panelLimiti(ad);
  if (v === null) return null;
  return typeof v === 'number' ? v > 0 : Boolean(v);
}

/* ——— PAKETE GÖRE GİZLENEN EKRANLAR (08-18, kullanıcı kararları) ———
   ⚠️⚠️ KADEMEYE DEĞİL PAKETE BAKIYOR. Üç self-servis paketin de kademesi PRO;
      kademeye bakan bir kural SEO müşterisiyle Kurumsal müşterisini ayıramaz.
      Doğru kaynak `/api/v1/billing/status` → `usage.packageId`. Aynı ders
      `services/payments/paymentService.js` → `pricingPlanReference` başında da
      yazılı: 08-09'da kademeye bakmak yanlış tahsilata yol açmıştı.

   ⚠️⚠️ BU BİR GÜVENLİK KAPISI DEĞİL, GÖRÜNÜM KARARI. Nav'dan bağlantı silmek
      erişimi engellemez. Asıl kapı sunucuda (`middleware/planAccess.js`,
      uç bazlı `requirePlanFeature`). Buradaki işin tamamı, kullanıcıya
      çalışmayacak bir kapı göstermemek.

   ⚠️⚠️ SEO PAKETİNDE AI GÖRÜNÜRLÜK VE RAKİPLER AÇIK, BİLEREK. İlk istek
      "SEO'da yalnız Genel Bakış, Öncelikli Aksiyonlar ve SEO görünsün"
      biçimindeydi ve ödenmiş iki hakkı ulaşılamaz kılıyordu:
        · paket AYDA 2 AI ölçümü veriyor (`manualScans:2`, sayının gerekçesi
          `config/plans.js`te ölçülerek yazılmış) ve sonucu AI Görünürlük
          ekranında görünüyor,
        · paket 3 rakip veriyor (08-14 kararı: "seoda 3 rakip sadece") ve
          "Rakip ekle" düğmesi YALNIZ Rakipler ekranında duruyor.
      Ayrıca `config/plans.js` SEO paketinin başında 08-14'te kullanıcının
      birebir sözünü taşıyor: "SEO pakette ai ölçüm olmalı freedeki gibi".
      Çelişki kullanıcıya gösterildi; karar bu iki ekranı AÇIK bırakmak oldu.
      Bu satırı daraltmadan önce o kararı da geri alman gerekir.

   ⚠️ `billing`, `profil` ve `actions` HİÇBİR LİSTEDE YOK, bilerek:
        · `billing` → müşterinin plan yükseltebileceği tek yer; gizlemek
          ürünün satın alma yolunu kapatırdı,
        · `actions` (Öncelikli Aksiyonlar) → navbarda zaten yok, Genel Bakış
          içindeki "Tümü →" bağlantısından açılıyor. Kullanıcı kararı: olduğu
          gibi kalsın. Buraya eklersen o bağlantı ölür.

   ⚠️ Listede OLMAYAN paket hiçbir şey gizlemiyor. Yapay Zeka ve Kurumsal
      paketleri tüm sekmeleri görüyor; operatörün elle verdiği plan da
      (`packageId` boş) öyle. Yeni bir paket eklerken burada karşılığı yoksa
      davranış "her şey açık" olur: sessiz KISITLAMA değil sessiz GENİŞLEME.
      Güvenli taraf bu, çünkü müşteriyi ödediği şeyden mahrum bırakmıyor. */
const PAKET_GIZLI_EKRANLAR = Object.freeze({
  /* Ücretsiz kademe: paket yok, anahtar kademenin kendisi. */
  /* ⚠️ `sohbet` de burada: cevapları hesabın onaylarını, harcamasını ve
     bağlantı durumunu taşıyor, yani ücretli yüzeylerin özeti. Listeye
     yazılmasaydı ücretsiz hesap o ekranı görmeye devam ederdi ve kusur
     sessiz olurdu. */
  /* ⚠️⚠️ `visibility` VE `competitors` 2026-10-05'TE AÇILDI (kullanıcı kararı:
     "ücretsiz pakete daha fazla özellik ekleyelim ki insanlar daha fazla vakit
     geçirsin"). Ücretsiz hesap önceden SEKİZ ekrandan sonra yalnız Genel
     Bakış'ta tek bir sayı görüyordu: ayda bir tarama yapıp çıkıyordu.
     ⚠️⚠️ İKİSİNİN DE EK MALİYETİ SIFIR, SEBEBİ BU: ücretsiz taramanın kendisi
        zaten 8 motor × 5 sorgu × 3 tekrar koşuyor ve rakip karşılaştırmasını
        da yapıyor (`rakipAiOlcumu: true`, `competitorsPerSite: 1`). O veri
        ÜRETİLİYOR, saklanıyor ve uçtan dönüyor; panel yalnız GÖSTERMİYORDU.
        Yani açılan şey yeni bir sağlayıcı çağrısı değil, ödenmiş bir ölçümün
        görünür hâli.
     ⚠️ UÇLARDA KAPI YOK, KONTROL EDİLDİ: `routes/insights.js` okuma yolunda
        `requirePlanFeature` taşımıyor (yalnız `contentDrafts` yazma dalında
        var), rakip keşfi ise AYRI ve kapalı kalıyor
        (`competitorDiscovery:false`, `POST /discover-competitors`).
     ⚠️ ÖTEKİ SEKİZ EKRAN KAPALI KALIYOR ve gerekçesi ortak: hepsi ücretsiz
        hesapta ÜRETİLMEYEN bir şeyi gösteriyor (içerik taslağı, yapısal sinyal
        üretimi, dağıtım, SEO nöbeti) ya da ücretli yüzeylerin özeti. Onları
        açmak boş ekran göstermek olurdu, bu da ürünü küçük gösterir. */
  FREE: ['seo', 'content', 'studio', 'setup', 'komuta', 'strateji', 'dagitim', 'sohbet'],
  /* SEO Paketi: ölçüm ve rakip AÇIK, düzeltme/dağıtım araçları KAPALI. */
  /* ⚠️ `seo-danismanlik` kaydı 2026-09-07'de kaldırıldı: paket satıştan kalktı
     ve katalogda karşılığı yok. Eski aboneler `HALEF_PAKETLER` ile AI SEO
     paketine çözülüyor ve o paket bu ekranları GİZLEMİYOR, yani düzeltme
     araçları onlara açılıyor. Ölü kayıt bırakmak, okuyanın bir şeyin
     gizlendiğini sanmasına yol açardı. */
});

/**
 * Tek çekim kardeşini abonelik paketine indirger.
 *
 * ⚠️⚠️ ŞART. Banka kartıyla ödeyen müşterinin paket kimliği
 *    `seo-danismanlik-tek-aylik`; bu indirgeme olmadan o müşteri SEO paketi
 *    almış olmasına rağmen HİÇBİR kısıt görmez, yani aynı parayı ödeyen iki
 *    müşteri farklı yüzey görür. Katalog tarafındaki karşılığı `kaynakPaketId`
 *    (`config/plans.js` → `tekCekimTuret`).
 */
function paketKoku(id){
  if (!id) return null;
  return String(id).replace(/-tek-(aylik|yillik)$/, '');
}

/**
 * Bu hesapta gizlenecek ekranlar.
 *
 * ⚠️⚠️ VERİ YOKLUĞU ≠ KISITLI. Yetki yükü gelmediyse (uç patladı ya da 403)
 *    BOŞ dizi dönüyor, yani hiçbir şey gizlenmiyor. Aksi hâlde
 *    `/api/v1/billing/status` bir kez tökezlediğinde ödeme yapmış müşterinin
 *    navigasyonu boşalırdı. Yanlış tarafta hata yapmanın bedeli burada
 *    asimetrik: fazla göstermek bir görünüm kusuru, fazla gizlemek müşteriyi
 *    kendi ürününden kilitlemek.
 */
function gizliEkranlar(){
  if (store.role === 'ADMIN') return [];
  const plan = _panelYetki && _panelYetki.plan;
  if (!plan) return [];
  if (String(plan).toUpperCase() === 'FREE') return PAKET_GIZLI_EKRANLAR.FREE;
  const kok = paketKoku(_panelYetki.packageId);
  return (kok && PAKET_GIZLI_EKRANLAR[kok]) || [];
}

/** Kilitli ekranların gezinme bağlantılarını kaldırır. */
function navKilidiniUygula(){
  const gizli = gizliEkranlar();
  if (!gizli.length) return;
  const r = view();
  if (!r) return;
  gizli.forEach(function(ekran){
    const secici = '.nav a[data-screen="' + ekran + '"], .drawer a[data-screen="' + ekran + '"], .tabbar a[data-screen="' + ekran + '"]';
    r.querySelectorAll(secici).forEach(function(a){ a.remove(); });
  });
}
/* ——— RAKİP KAPSAMI: ÜÇ AYRI GERÇEK, TEK CÜMLE KURUCU ———
   ⚠️⚠️ NİYE TEK YERDE (08-14): panelin üç yüzeyi (Rakipler ekranı, Görünürlük
      SoV kartı, "Rakip ekle" düğmesi) rakip kapsamını AYRI AYRI anlatıyordu ve
      hepsi tek bir sayıya (`competitorsPerSite`) bakıyordu. Sunucu o sayıyı
      FREE'de 0'dan 1'e çıkarınca üçü birden yanlış cevap verdi: "rakip takibi
      bu pakette kapalı" dalı artık HİÇ koşmuyor (1 > 0) ve geriye kalan
      cümleler kullanıcının gerçekte ne alabildiğini söylemiyordu.
   ⚠️ ÜÇ GERÇEK AYRI ANAHTARDA, KARIŞTIRMA:
        competitorsPerSite  → kaç rakip TAKİP edilebiliyor (FREE 1 · seo 3 · 25)
        competitorDiscovery → adayları BİZ mi buluyoruz (FREE'de kapalı, LLM parası)
        otomatikAiTaramasi  → rakip ATIF skoru nöbette tazeleniyor mu
      Üçüncüsü olmadan cümle eksik kalıyor: ücretsiz kullanıcının rakip skoru
      kurulumda BİR KEZ ölçülüyor ve bir daha değişmiyor; "haftalık takip"
      izlenimi vermek bu depoda dört kez çıkan "veri yokluğunu ölçüm gibi
      sunma" sınıfının kardeşi olurdu.
   ⚠️⚠️ ÜÇÜNCÜ ANAHTAR `scheduledScans` DEĞİL `otomatikAiTaramasi` (08-14 ikinci
      tur). `seo-danismanlik` paketinde `scheduledScans` AÇIK (haftalık nöbet
      koşuyor) ama nöbet ATIF taraması yerine teknik SEO taraması yapıyor, yani
      RAKİP SKORU orada da tazelenmiyor. Yalnız `scheduledScans`e baksaydık o
      paketin müşterisine sessizce "rakiplerin haftalık takip ediliyor" demiş
      olurduk. Alan gelmeyen (eski) sunucuda `scheduledScans`e düşülüyor.
   ⚠️ Bilinmeyen (`null`) alan hakkında cümle KURULMUYOR: `/billing/status`
      gelmediyse hüküm yok. Boş dize dönerse çağıran kendi nötr metnini basıyor.
   ⚠️ Paket adı GEÇMİYOR ("Ücretsiz pakette…" demiyoruz): aynı kapanma paket
      övergüsüyle ücretli bir pakette de olabilir (`seo-danismanlik` 3 rakip).
      Sunucunun kendi cümlesi (`competitorLimit.detail`) plan adını biliyor ve
      onu OLDUĞU GİBİ basıyoruz; panelin kendi ürettiği cümle plan adı uydurmuyor. */
/** Rakip ATIF skoru nöbette tazeleniyor mu: `true` / `false` / `null`. */
function rakipSkoruTazeleniyorMu(){
  const ozel = panelOzellikAcik('otomatikAiTaramasi');
  return ozel === null ? panelOzellikAcik('scheduledScans') : ozel;
}
function rakipKapsamCumlesi(){
  const hak = panelLimiti('competitorsPerSite');
  const kesif = panelOzellikAcik('competitorDiscovery');
  /* KRİTİK: DÖRDÜNCÜ ANAHTAR, ÖLÇÜLMÜŞ (08-15): rakipAiOlcumu. SEO paketinde bu
     bayrak kapalı ve kullanıcı rakip skorunu KENDİ DE BAŞLATAMIYOR: atıf
     işlemcisi competitorId taşıyan her işi reddediyor, /scan ucu competitorId
     almıyor, manuel yol yok. Panel buna rağmen "yeni ölçümü sen başlatıyorsun"
     diyordu, yani kullanıcıya yapamayacağı bir eylem tarif ediliyordu.
     "Tazelenmiyor" cümlesi artık YALNIZ ölçüm açık + nöbet kapalı hâlinde.
     ⚠️ 08-20: RAKİP SEO KIYASININ ARTIK YÜZEYİ VAR (SEO ekranı → Teknik &
        Sıralama → "Rakip SEO Karşılaştırması"). Eskiden yoktu ve bu cümle
        bilerek adres vermiyordu; olmayan bir ekrana yol göstermek ölü düğmeden
        farksız olurdu. Artık adres verilebiliyor ve veriliyor. */
  const aiOlcum = panelOzellikAcik('rakipAiOlcumu');
  const nobet = rakipSkoruTazeleniyorMu();
  const parcalar = [];
  if (typeof hak === 'number' && hak > 0) parcalar.push('Bu pakette site başına ' + hak + ' rakip takip edilebiliyor.');
  else if (hak === 0) parcalar.push('Bu pakette rakip takibi yok.');
  if (kesif === false) parcalar.push('Rakipleri senin yerine bulmamız ücretli paketlerde; adreslerini kurulumda kendin yazıyorsun.');
  if (aiOlcum === false) parcalar.push('Rakiplerin AI skoru bu pakette ölçülmüyor; listede takip ediliyorlar, atıf skorları üretilmiyor. Rakip kıyasını SEO ekranındaki "Rakip SEO Karşılaştırması" kartında görürsün (on-page, sıra ve teknik bulgular).');
  else if (nobet === false) parcalar.push('Rakip skoru otomatik tazelenmiyor; yeni ölçümü sen başlatıyorsun.');
  return parcalar.join(' ');
}
// Seçili trafik penceresi (gün). Kart etiketi bundan türetiliyor; markup'ta
// sabit "Son 30 gün" yazıyordu ve Günlük seçilince yalan söylüyordu.
let _visPencere = 7;
// Dönem toggle → AI trafiğini seçilen pencereyle (gün) yeniden çek + Trafik alt-sekmesini güncelle.
// (Atıf/citation metrikleri haftalık tarama temelli olduğundan değişmez — yalnız trafik penceresi.)
async function setVisPeriod(days){
  if (!_lastTid) return;
  let traf=null, crawl=null, hata=false;
  /* ⚠️⚠️ ÖLÇÜLMÜŞ KUSUR (08-14): iki reddetme de `catch {}` ile yutuluyordu ve
     `bindVisibility` boş girdiyle "Henüz AI tarayıcı/ziyaret verisi yok"
     basıyordu. En somut tetikleyici tam burasıydı: kullanıcı Günlük/Haftalık/
     Aylık çipine basıyor, uç bir an patlıyor ve EKRANDAKİ GERÇEK TRAFİK VERİSİ
     boş-durum metniyle DEĞİŞİYORDU. Yani arıza "veri yok" diye sunuluyordu.
     Artık hata bayrağı taşınıyor ve kart sebebini söylüyor. */
  try { traf = await api('/api/v1/insights/'+encodeURIComponent(_lastTid)+'/ai-traffic?days='+days); } catch { hata = true; }
  try { crawl = await api('/api/v1/insights/'+encodeURIComponent(_lastTid)+'/ai-crawlers?days='+days); } catch { hata = true; }
  _visPencere = days;
  bindVisibility(view(), _lastIns, traf, crawl, days, hata);
}
// Overview KPI'ları dönem-pencereyle yükle (Haftalık=7 / Aylık=30) → /insights/:id/kpis?days.
// Taranan prompt + atıf = pencere içi tüm taramaların toplamı; gap = pencere-ort skor − rakip ort.
async function loadKpis(tid, days){
  if (!tid) return;
  let k = null;
  try { k = await api('/api/v1/insights/'+encodeURIComponent(tid)+'/kpis?days='+days); } catch {}
  const r = view();
  /* ⚠️⚠️ BİRİM YALNIZ SAYI VARKEN GÖRÜNÜYOR (08-31). Ölçü kartları telefonda
     "24 sorgu" biçiminde okunuyor; ölçüm yoksa değer "—" oluyor ve yanında
     "sorgu" yazması "— sorgu" gibi anlamsız, üstelik ölçüm varmış izlenimi
     veren bir satır üretirdi. Bu depoda "veri yokluğunu ölçüm gibi sunma"
     sınıfı altı kez çıktı; birim de o kuralın kapsamında. */
  const birimYaz = function(id, varMi){ const b = r.querySelector('#'+id); if (b) b.hidden = !varMi; };
  const promptVar = Boolean(k && typeof k.queryCount==='number');
  const atifVar = Boolean(k && typeof k.citedQueryCount==='number');
  const kp = r.querySelector('#kpiPrompt'); if (kp) kp.textContent = promptVar ? String(k.queryCount) : '—';
  const ka = r.querySelector('#kpiAtif'); if (ka) ka.textContent = atifVar ? String(k.citedQueryCount) : '—';
  birimYaz('bmPrompt', promptVar); birimYaz('bmAtif', atifVar);
  const kg = r.querySelector('#kpiGap');
  /* ⚠️ #kpiGap KİMLİĞİ KORUNUYOR: eskiden `.num` kabının innerHTML'i kimliksiz
     bir span ile eziliyordu, yani ikinci çağrı (Haftalık/Aylık geçişi) öğeyi
     bulamıyor ve KPI ilk değerinde donuyordu. */
  const gapVar = Boolean(k && typeof k.gap==='number');
  if (kg) kg.textContent = gapVar ? ((k.gap<0?'−':'+')+Math.abs(k.gap)) : '—';
  birimYaz('bmGap', gapVar);
  // ── KPI sparkline + delta (per-tarama serisinden; tek nokta → düz çizgi, delta gizli)
  const series = (k && Array.isArray(k.series)) ? k.series : [];
  const spark = function(polyId, field){
    const poly = r.querySelector('#'+polyId); if(!poly) return;
    const vals = series.map(function(s){ return s[field]; }).filter(function(v){ return typeof v==='number'; });
    if (vals.length < 2){ poly.setAttribute('points','0,15 96,15'); return; }
    const mn=Math.min.apply(null,vals), mx=Math.max.apply(null,vals), rng=(mx-mn)||1;
    poly.setAttribute('points', vals.map(function(v,i){ return (i/(vals.length-1)*96).toFixed(1)+','+(28-((v-mn)/rng)*24).toFixed(1); }).join(' '));
  };
  const delta = function(elId, field){
    const el = r.querySelector('#'+elId); if(!el) return;
    const vals = series.map(function(s){ return s[field]; }).filter(function(v){ return typeof v==='number'; });
    if (vals.length < 2){ el.style.display='none'; return; }
    const d = Math.round(vals[vals.length-1]-vals[0]);
    el.style.display=''; el.className='delta '+(d>=0?'up':'down');
    el.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"><path d="'+(d>=0?'m6 15 6-6 6 6':'m6 9 6 6 6-6')+'"/></svg>'+Math.abs(d);
  };
  spark('spkPrompt','queryCount'); delta('dlPrompt','queryCount');
  spark('spkAtif','citedQueryCount'); delta('dlAtif','citedQueryCount');
  spark('spkGap','gap'); delta('dlGap','gap');
  // ── Büyük "AI Görünürlük Aktivitesi" çizelgesi: döneme göre pencerele (Haftalık=son 6 hafta / Aylık=tümü)
  if (_lastIns && _lastIns.timeline && Array.isArray(_lastIns.timeline.weeks)){
    const allW = _lastIns.timeline.weeks.map(function(w){ return typeof w.clientScore==='number'?w.clientScore:null; }).filter(function(v){ return v!=null; });
    const pts = days<=7 ? allW.slice(-6) : allW;
    const paths = r.querySelectorAll('.areawrap svg path');
    const p = buildChartPaths(pts, 40, 720, 40, 230);
    if (p && paths.length>=2){ paths[0].setAttribute('d', p.area); paths[1].setAttribute('d', p.line); const actBig=r.querySelector('#actBig'); if(actBig) actBig.textContent='%'+Math.round(pts[pts.length-1]); }
  }
}
/* Topbar bildirim zili ← /api/dashboard/notifications (AnomalyLog). Sahte yok →
   boşsa "yok" + nokta gizli.
   ⚠️⚠️ ROZET ARTIK `unread`E BAĞLI, LİSTE UZUNLUĞUNA DEĞİL (08-14, sunucu
      sözleşmesi `d0985b1` ile değişti). Liste en fazla 12 kayıt döndürüyor;
      sayaç ise gerçek toplam. Liste uzunluğuna bakmak, 12'den fazla okunmamış
      uyarısı olan hesapta "hepsini gördün" demek oluyordu.
   ⚠️ ESKİ SUNUCUYA DÜŞÜLEBİLİR: `unread` gelmezse liste uzunluğuna geri
      dönülüyor, yani dağıtım sırası bu ekranı kırmıyor.
   ⚠️ `hasMore` doluysa listenin altında kaç tanesinin gösterilmediği yazıyor;
      sessizce kırpmak "toplam bu kadar" demenin başka bir yolu olurdu. */
async function loadNotifications(){
  const dd = document.getElementById('notifDD'); if(!dd) return;
  let list = [];
  let okunmamis = null;
  let dahaVar = false;
  /* ⚠️⚠️ "GELMEDİ" İLE "YOK" AYRI TUTULUYOR (bu deponun tekrarlayan sınıfı;
     aynısı 2026-08-20'de blog listesinde canlıda ölçülüp düzeltilmişti).
     `catch` boştu: uç 500/503 verince zilin kırmızı noktası GİZLENİYOR ve
     listeye "Yeni bildirim yok." yazılıyordu. Açık uyarısı OLAN müşteri hiç
     uyarısı yokmuş gibi görüyordu, üstelik ekranda tek bir sebep satırı bile
     kalmıyordu. */
  let hataMi = false;
  try {
    const r = await api('/api/dashboard/notifications');
    list = (r && r.notifications) || [];
    if (r && typeof r.unread === 'number') okunmamis = r.unread;
    dahaVar = Boolean(r && r.hasMore);
  } catch { hataMi = true; }
  const sayi = okunmamis === null ? list.length : okunmamis;
  /* ⚠️ HATA DALINDA NOKTAYA DOKUNULMUYOR: gizlemek "okunmamış yok" demenin
     sessiz hâli olurdu. Önceki turdan kalan işaret neyse o kalıyor. */
  const dot = document.querySelector('#bellBtn .dot');
  if (dot && !hataMi){
    dot.style.display = sayi > 0 ? '' : 'none';
    /* ⚠️ 9'DAN SONRASI "9+": iki hane rozeti büyütüp zil ikonunu örtüyor
       (rozet 38px'lik düğmenin köşesinde). Gerçek sayı ekran okuyucuya ve
       ipucuna yazılmaya devam ediyor, yani bilgi kırpılmıyor yalnız gösterim
       kısalıyor. */
    dot.textContent = sayi > 9 ? '9+' : String(sayi);
  }
  /* ⚠️ TELEFON BAŞLIĞININ AVATAR ROZETİ AYNI SAYIYI TAŞIYOR: zil telefonda
     yok (üst çubuk gizli) ve okunmamış bildirim sayısının tek görünür yeri
     avatarın köşesi. Hata dalında DOKUNULMUYOR, zille aynı gerekçe:
     gizlemek "okunmamış yok" demenin sessiz hâli olurdu. */
  const mbRozet = document.getElementById('mbRozet');
  if (mbRozet && !hataMi){
    mbRozet.hidden = !(sayi > 0);
    mbRozet.textContent = sayi > 9 ? '9+' : String(sayi);
  }
  const bell = document.getElementById('bellBtn');
  if (bell){
    /* ⚠️ Ekran okuyucuya da yalan söylemiyoruz: sayı bilinmiyorsa "okunmamış
       yok" değil, alınamadığı yazılıyor. */
    const etiket = hataMi ? 'Bildirimler · durum alınamadı'
      : (sayi > 0 ? ('Bildirimler · ' + sayi + ' okunmamış') : 'Bildirimler · okunmamış yok');
    bell.setAttribute('title', etiket);
    bell.setAttribute('aria-label', etiket);
  }
  const head = dd.querySelector('.dd-h');
  /* ⚠️ SINIF ADI `hata-tekrar` DEĞİL, BİLEREK. Görünüm dosyanın kendi hata
     kalıbıyla birebir aynı (o sınıfın CSS'i yok, biçim satır içi), ama
     `hataKaplariniDoldur` sonunda `root.querySelectorAll('.hata-tekrar')` ile
     TOPLU bağlama yapıyor ve `#notifDD` de `view()` ağacının içinde: aynı sınıf
     kullanılsaydı zil menüsündeki düğme sessizce Genel Bakış'ın tam turuna
     bağlanır ve `stopPropagation` kaybolduğu için tıklayınca menü kapanırdı. */
  const TEKRAR = '<button type="button" class="bildirim-tekrar" style="background:none;border:0;padding:0;margin-left:6px;color:var(--accent);cursor:pointer;font:inherit;text-decoration:underline">Tekrar dene</button>';
  const rows = hataMi
    ? '<div class="notif"><div class="nx"><span style="color:var(--sub)">Bildirimler alınamadı.' + TEKRAR + '</span></div></div>'
    : (list.length
      ? list.map(function(n){ const c = n.tone==='neg'?'var(--neg)':n.tone==='warn'?'var(--warn)':n.tone==='pos'?'var(--pos)':'var(--accent)'; return '<div class="notif"><span class="nd" style="background:'+c+'"></span><div class="nx"><b>'+esc(n.title||'Uyarı')+'</b><span>'+esc([n.tenant, n.at?dateTR(n.at):''].filter(Boolean).join(' · '))+'</span></div></div>'; }).join('')
      : '<div class="notif"><div class="nx"><span style="color:var(--sub)">Yeni bildirim yok.</span></div></div>');
  const kalan = dahaVar && okunmamis !== null ? Math.max(0, okunmamis - list.length) : 0;
  const dahaSatiri = kalan > 0
    ? '<div class="notif"><div class="nx"><span style="color:var(--sub)">' + kalan + ' uyarı daha var; en yenileri listeleniyor.</span></div></div>'
    : '';
  dd.innerHTML = (head?head.outerHTML:'') + rows + dahaSatiri;
  /* Dosyanın kendi kalıbı: hata satırındaki düğme aynı yüklemeyi tekrar
     çalıştırıyor (menü açık kalsın diye tıklama yukarı taşınmıyor). */
  dd.querySelectorAll('.bildirim-tekrar').forEach(function(b){
    b.onclick = function(e){ e.stopPropagation(); loadNotifications(); };
  });
  // "Tümünü okundu işaretle" → POST /notifications/read (head outerHTML tekrar
  // basıldığı için listener her render'da yeniden bağlanır). Boşsa no-op.
  // ⚠️ Metin uçla aynı şeyi söylüyor: uç `AnomalyLog.readAt` yazıyor, `resolved`a
  //    DOKUNMUYOR; yani portföydeki uyarı rozeti yerinde kalıyor (gerekçe markup'ta).
  const mark = dd.querySelector('.dd-h span');
  if (mark) mark.onclick = async function(e){
    e.stopPropagation();
    if (!sayi) return;   // ⚠️ liste boş ama sayaç doluysa da çalışsın
    try { await api('/api/dashboard/notifications/read', { method:'POST' }); toast('Bildirimler okundu işaretlendi.','ok'); await loadNotifications(); }
    catch(err){ toast(err.message,'error'); }
  };
}
// schema.org businessType → okunur TR sektör etiketi (dropdown + portföy).
function sectorLabelTR(bt){
  const m = { ProfessionalService:'Profesyonel hizmet', HomeAndConstructionBusiness:'Yapı & inşaat', Dentist:'Diş hekimi', Physician:'Doktor', MedicalBusiness:'Sağlık', Hospital:'Hastane', Florist:'Çiçekçi', Store:'Mağaza', Restaurant:'Restoran', LocalBusiness:'Yerel işletme', Organization:'İşletme', LegalService:'Hukuk', FinancialService:'Finans', RealEstateAgent:'Emlak', AutomotiveBusiness:'Otomotiv', AutoRepair:'Oto servis', BeautySalon:'Güzellik salonu', HealthAndBeautyBusiness:'Sağlık & güzellik', EducationalOrganization:'Eğitim', School:'Okul', Hotel:'Otel', LodgingBusiness:'Konaklama', TravelAgency:'Seyahat', SoftwareApplication:'Yazılım', WebSite:'Web sitesi', Corporation:'Şirket' };
  const k = String(bt||'').trim();
  return m[k] || k || 'İşletme';
}
/* ⚠️⚠️ İKİ TABLONUN KENDİ SIRASI VAR, GENEL KURAL ONLARDA ANLAMSIZ SATIR
   ÜRETİYORDU. Genel kural "son veri sütunu satırın baş değeridir" diyor;
   doğru olduğu beş tabloda dokunulmadı, olmadığı ikisinde sıra elle
   yazıldı. Dizideki sıra: [kimlik, baş değer, sol alt, sağ alt, ...artan].
     · `pfRows` (Portföy): genel kuralda baş değer "Yayın" rozeti oluyordu,
       yani satırın en büyük sayısı görünürlük skoru olduğu hâlde sağ üstte
       bir durum etiketi duruyordu. Sıra: Site | Görünürlük · Son tarama |
       30g; artan: Uyarı, Yayın.
     · `seoRakip` (rakip SEO): baş değer "Kırık link" oluyordu; rakip
       karşılaştırmasının baş sayısı ortalama sıra. Sıra: Site | Ort. sıra ·
       On-page | Kırık link.
   ⚠️ ANAHTAR `tbody` KİMLİĞİ: tablo sırası ya da başlık metni değişse de
      eşleme tutsun. Kimliği olmayan tablo genel kurala düşüyor.
   ⚠️ `null` = O YUVA BOŞ KALSIN. Portföyde kimlik hücresi zaten iki satırlı
      bir blok (`.qcell`: baş harf kutusu + ad + sektör); altına bir satır
      daha koymak ekranda ÖLÇÜLDÜ, site adını kırpıyordu (iPhone 17'de
      uzun bir alan adı son harfinden kesiliyordu). O sütun kaybolmuyor,
      üçüncü satıra iniyor.
   ⚠️ ARTAN SÜTUN BAŞLIĞI ARTIK KENDİ İNDEKSİNDEN okunuyor (`basliklar[idx]`),
      sabit `3 + i`den değil: elle sıra yazılan tabloda sabit sayı yanlış
      başlığı yapıştırırdı. */
const MOBIL_SUTUN_SIRASI = {
  pfRows: [0, 1, null, 2, 4, 3, 5],
  seoRakip: [0, 2, 1, 3],
};

/* ⚠️⚠️ NEDEN MODÜL KAPSAMINDA, `wireOverview` İÇİNDE DEĞİL. Yazıcının kendisi
   (`tabloSatirlari`) o fonksiyonun içinde, ama onu çağıran
   `tabloListeleriniKur()` fonksiyonun BAŞINDA koşuyor; eşleme fonksiyon
   gövdesinin SONUNDA `const` ile tanımlanmış olsaydı çağrı anında geçici
   ölü bölgede (TDZ) kalır ve ReferenceError atardı. `var`a çevirmek de
   çözmezdi: hoisting ad'ı taşır, DEĞERİ taşımaz. */

function wireOverview(){
  /* ⚠️ KOMUTA EKRANI KILAVUZ ÇAĞRISINDAN ÖNCE ENJEKTE EDİLİYOR, sırası
     anlamlı: `kilavuzDugmeleriniTak` yalnız O AN DOM'da olan ekranlara düğme
     takıyor. Sonra enjekte edilseydi kendi takma çağrısı gerekirdi ve
     `test/panel-ekran-kilavuzlari.test.js` çağrı sayısını kolluyor (fazladan
     çağrı, "her ekran kendi takmasını yapsın" dağınıklığının başlangıcı olurdu).
     ⚠️ Rol kapısı YOK: ekran her hesaba açık ve yalnız kendi hesabının işlerini
        gösteriyor (sunucu kapsamı `req.user.workspaceId`). Paket kapısı ayrı
        (`PAKET_GIZLI_EKRANLAR`). */
  {
    /* ⚠️⚠️ SEÇİCİ `.screen[data-screen=...]`, ÇIPLAK `[data-screen=...]` DEĞİL.
       Çıplak seçici GEZİNME BAĞLANTILARINI da yakalıyor. 09-06'da tam bu oldu:
       Komuta ekranının içine dört bölümün ortak şeridi eklendi, şeritte
       `data-screen="dagitim"` taşıyan bir bağlantı var ve kontrol onu EKRAN
       sanıp Dağıtım, Strateji ve Sohbet ekranlarını hiç enjekte etmedi; üçü de
       "Ekran bulunamadı" verdi. Bu depoda aynı sınıf daha önce de yakalandı
       (bkz. panel/08g-sohbet.js ve 08b-komuta.js dinleyici seçicileri). */
    const _kscr = view().querySelector('#screens');
    if (_kscr && !_kscr.querySelector('.screen[data-screen="komuta"]')) {
      _kscr.insertAdjacentHTML('beforeend', komutaScreenHtml());
      komutaDinleyicileriTak();
    }
    if (_kscr && !_kscr.querySelector('.screen[data-screen="dagitim"]')) {
      _kscr.insertAdjacentHTML('beforeend', dagitimScreenHtml());
    }
    if (_kscr && !_kscr.querySelector('.screen[data-screen="strateji"]')) {
      _kscr.insertAdjacentHTML('beforeend', stratejiScreenHtml());
    }
    /* ⚠️ Sohbet ekranı da burada enjekte ediliyor ve dinleyicileri HEMEN
       takılıyor (Komuta ile aynı desen): düğmeler ekran markup'ıyla birlikte
       doğuyor, dinleyici sonraya bırakılırsa ilk tıklama ölü olur. */
    if (_kscr && !_kscr.querySelector('.screen[data-screen="sohbet"]')) {
      _kscr.insertAdjacentHTML('beforeend', sohbetScreenHtml());
      sohbetDinleyicileriTak();
    }
    /* ⚠️ RAPOR EKRANI (2026-10-02). Kardeşleriyle aynı desen: markup bir kez
       enjekte ediliyor, verisi ekran AÇILDIĞINDA yükleniyor (`raporEkraniAcildi`).
       Veriyi burada çekmek, ekranı hiç açmayan her kullanıcı için `/api/audit`
       çağrısı demekti ve o uç gerçek bir sayfa çekimi yapıyor. */
    if (_kscr && !_kscr.querySelector('.screen[data-screen="rapor"]')) {
      _kscr.insertAdjacentHTML('beforeend', raporScreenHtml());
    }
  }
  /* Ekran kilavuzu dugmeleri (bilgi isareti): kaydi olan her ekranin
     basligina 03-kilavuz.js takar. Idempotent, o yuzden her wire'da
     cagirmak guvenli. */
  kilavuzDugmeleriniTak(document);
  /* ═══════ ÜST ÇUBUK AÇILIRLARI: BİRİ AÇILINCA DİĞERLERİ KAPANIR ═══════
     ⚠️⚠️ ÖLÇÜLEN KUSUR (08-31, kullanıcı ekran görüntüsüyle bildirdi):
        üç açılır (site seçici · bildirim · profil) birbirinden habersizdi ve
        kapatma ASİMETRİKTİ: zil açılırken profili kapatıyordu ama profil
        açılırken zili kapatmıyordu. Ölçüldü: zil sonra profil -> İKİSİ DE AÇIK,
        panelleri üst üste biniyor ve alttaki okunamıyor.
     ⚠️⚠️ İKİNCİ KUSUR AYNI YERDE: kapanan açılırın `aria-expanded`ı BAYAT
        kalıyordu. Ölçüldü: profil menüsü kapandıktan sonra `ariaProfil` hâlâ
        "true"; ekran okuyucu kullanıcısına kapalı bir menüyü "açık" diye
        bildiriyordu.
     ⚠️ ÇÖZÜM TEK YAZICI: durum üç yerde birden duruyor (kabın `open` sınıfı ve
        tetikleyicinin `aria-expanded`ı), her çağrı yeri elle yazarsa dördüncü
        bir açılır eklendiğinde aynı ayrışma geri gelir. Aynı desen çekmecede
        de uygulanmıştı (`cekmeceAcKapa`).
     ⚠️ LİSTE VERİ: yeni bir açılır eklenince buraya bir satır yazmak yetiyor;
        kapatma mantığına dokunmak gerekmiyor. */
  const UST_ACILIRLAR = [
    { kap: 'tenantDD', dugme: 'tenantBtn' },
    { kap: 'notifDD', dugme: 'bellBtn' },
    { kap: 'pmenu', dugme: 'profileBtn' },
  ];
  /**
   * Bir açılırı açar/kapatır ve DİĞERLERİNİ kapatır.
   * @param {string|null} kapId açılacak kabın kimliği; `null` ise hepsi kapanır
   * @param {boolean} [ac] verilmezse mevcut durumun tersi (aç/kapa)
   * @returns {boolean} işlem sonrası hedef açık mı
   */
  /* ⚠️ KAYDIRMA YÖNÜ ÖLÇEN KOD 09-01'DE KALDIRILDI. "Aşağı kaydırınca
     kaybolsun" isteği seçici üst çubuğun ikinci satırındayken bir kod
     gerektiriyordu; seçici Genel Bakış'ın hero'suna taşınınca istek
     KENDİLİĞİNDEN karşılandı (hero kaydırılınca zaten gidiyor).
     ⚠️ Kaldırılan kodun bir dersi kayda geçti: şerit gizlenince üst çubuk
        44px kısalıyor, sayfa kısalıyor, tarayıcı kaydırmayı geri çekiyor ve
        kod bunu "yukarı kaydırma" sanıp şeridi geri açıyordu (kendi kendini
        geri alan döngü; izlendi: y=600 -> gizle, y=592 -> geri aç). Yapışkan
        bir çubuğu kaydırma yönüne göre daraltacaksan düzen oturana kadar
        yeni karar verme. */

  window.acilirAcKapa = acilirAcKapa;
  /* ⚠️⚠️ PENCEREYE ASILIYOR ÇÜNKÜ ÜÇÜNCÜ AÇICI BAŞKA PARÇADA: site seçici
     `panel/06-veri.js` içinde bağlanıyor (`bindTenantPicker`) ve bu
     fonksiyonun kapsamını göremiyor. Ölçüldü: yazıcı kurulduktan sonra bile
     seçici zili kapatmıyordu, çünkü kendi kopyasını çalıştırıyordu.
     ⚠️ Parçalar tek küresel kapsamı paylaşıyor ama `wireOverview` bir
        fonksiyon; içindeki bildirim dışarıdan görünmez. */
  function acilirAcKapa(kapId, ac){
    let sonuc = false;
    UST_ACILIRLAR.forEach(function(a){
      const kap = document.getElementById(a.kap);
      const dugme = document.getElementById(a.dugme);
      if (!kap) return;
      let acik = false;
      if (a.kap === kapId){
        acik = (typeof ac === 'boolean') ? ac : !kap.classList.contains('open');
        sonuc = acik;
      }
      kap.classList.toggle('open', acik);
      /* ⚠️ `aria-expanded` KAPANIRKEN DE yazılıyor: eski kod yalnız açarken
         yazıyordu ve kapanan menü "açık" olarak duyuruluyordu. */
      if (dugme) dugme.setAttribute('aria-expanded', acik ? 'true' : 'false');
    });
    return sonuc;
  }

  const pb=document.getElementById('profileBtn'), pm=document.getElementById('pmenu');
  // ADMIN: #screens'e admin ekranı + profil menüsüne "Yönetim" linki (yalnız ADMIN, idempotent).
  if (store.role === 'ADMIN'){
    const _scr = view().querySelector('#screens');
    if (_scr && !_scr.querySelector('[data-screen="admin"]')) {
      _scr.insertAdjacentHTML('beforeend', adminScreenHtml());
      /* Yonetim ekrani DOM'a simdi girdi; kilavuz dugmesi de simdi takilir
         (wire sirasinda bu ekran daha yoktu). */
      kilavuzDugmeleriniTak(document);
    }
    if (pm && !pm.querySelector('[data-screen="admin"]')){
      const _a = document.createElement('a'); _a.href = '#'; _a.setAttribute('data-screen','admin');
      _a.innerHTML = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg> Yönetim';
      pm.insertBefore(_a, pm.firstChild);
    }
  }
  /* ——— PROFİL MENÜSÜ: KLAVYEYLE DE AÇILMALI ———
     ⚠️⚠️ ÖLÇÜLMÜŞ KUSUR (08-14): bu öğe `<div class="profile">` ve `role`/`aria`
        atanıyordu ama TABINDEX ATANMIYOR, `keydown` de yoktu. Menü kapalıyken
        `display:none` olduğu için `#logoutLink` de tab sırasında yok; eski
        `#logoutBtn` panelde `chrome(false)` ile gizli; footer'daki "Hesap"
        bağlantıları `href` taşımıyor. Yani klavye/ekran-okuyucu kullanıcısı için
        ÇIKIŞ, Profil, Ayarlar, Faturalandırma ve Yönetim tamamen erişilemezdi.
     ⚠️ Doğru desen zaten dosyadaydı: `#tenantBtn` hem `tabindex="0"` hem
        Enter/Space işleyicisi taşıyor. Buraya birebir aynısı uygulandı.
     ⚠️ Klavyeyle açılınca ODAK MENÜYE TAŞINIYOR: menü açılıp odak dışarıda
        kalırsa kullanıcı Tab'a basana kadar nerede olduğunu bilemez. */
  if(pb&&pm){
    pb.setAttribute('role','button');
    pb.setAttribute('aria-haspopup','true');
    pb.setAttribute('aria-expanded','false');
    pb.setAttribute('tabindex','0');
    const pmAcKapa = function(odakla){
      const acik = acilirAcKapa('pmenu');
      if (acik && odakla){ const ilk = pm.querySelector('a'); if (ilk) ilk.focus(); }
    };
    pb.addEventListener('click',e=>{ if(e.target.closest && e.target.closest('#pmenu')) return; e.stopPropagation(); pmAcKapa(false); });
    pb.addEventListener('keydown', function(e){
      if (e.target !== pb) return;                 // menü içindeki linkin Enter'ı buraya düşmesin
      if (e.key !== 'Enter' && e.key !== ' ') return;
      e.preventDefault(); e.stopPropagation();
      pmAcKapa(true);
    });
    /* ⚠️ Belge dinleyicisi TEK KEZ: `renderOverview` her çalıştığında yenisi
       ekleniyordu ve her biri o turun (artık DOM'dan çıkmış) `pm`sini
       tutuyordu. Kimlikle yeniden okumak hem birikmeyi hem bayat referansı
       bitiriyor. */
    if (!document.body.dataset.okpProfilKapat){
      document.body.dataset.okpProfilKapat = '1';
      /* Dışarı tıklama: hepsi kapanır (tek yazıcı `aria`yı da temizliyor). */
      document.addEventListener('click', function(){ acilirAcKapa(null); });
    }
  }
  const bell=document.getElementById('bellBtn'), nDD=document.getElementById('notifDD');
  /* ⚠️ Zilin KENDİ belge dinleyicisi KALDIRILDI: `renderOverview` her
     çalıştığında yenisi ekleniyordu (profil menüsünde aynı hata 08-14'te
     düzeltilmişti, zil atlanmıştı). Dışarı tıklama artık tek yerde. */
  if(bell&&nDD){
    bell.setAttribute('aria-haspopup','true');
    bell.setAttribute('aria-expanded','false');
    bell.addEventListener('click', function(e){ e.stopPropagation(); acilirAcKapa('notifDD'); });
  }
  // Tema anahtarı: panel markup'ı ÇALIŞMA ANINDA basıldığı için açılıştaki global
  // bindThemeControls() (dosya sonu) bu düğmeyi göremez — panel render edilince tekrar bağla.
  // İçeride dataset.themeBound koruması var, tekrar çağırmak zararsız.
  bindThemeControls(view());
  const lo=document.getElementById('logoutLink');
  if(lo) lo.addEventListener('click',e=>{ e.preventDefault(); document.getElementById('logoutBtn')?.click(); });
  /**
   * Alt çubuktaki AKTİF sekmeyi görünür alanın ortasına kaydırır.
   *
   * ⚠️⚠️ NEDEN GEREKLİ. Çubuk yedi bölümü taşıyor ve telefona dördü sığıyor
   *    (ölçüldü, 390px); geri kalanı yatay kaydırarak geliyor. Kaydırma
   *    yapılmazsa derin bağlantıyla ya da başka bir düğmeyle açılan ekranın
   *    sekmesi GÖRÜNTÜNÜN DIŞINDA kalır: kullanıcı "Kurulum" ekranındadır ama
   *    çubukta hiçbir şey vurgulu değildir, yani çubuk nerede olduğunu
   *    söylemek yerine YANLIŞ söyler. Bu, sekmeyi vurgulamanın kendisinden
   *    daha önemli: vurgu görünmüyorsa yok demektir.
   *
   * ⚠️ `scrollIntoView` KULLANILMIYOR: en yakın kaydırılabilir ataya kadar
   *    çıkıyor ve SAYFAYI da kaydırabiliyor. Burada tek istenen şey çubuğun
   *    kendi `scrollLeft`i; hesap elle yapılıyor ve sayfaya hiç dokunulmuyor.
   *
   * ⚠️ HAREKET AZALTMA: kullanıcı hareketi azaltmışsa anında konumlanıyor.
   *    Panelin CSS tarafı yalnız `animation`ı kapatıyor, `behavior:'smooth'`
   *    ondan etkilenmiyor; karar burada veriliyor.
   *
   * ⚠️ ÇUBUK GÖRÜNMEZKEN (masaüstü, tablet) HİÇ ÇALIŞMIYOR: `clientWidth` 0
   *    olur, hesap anlamsız bir değer üretirdi.
   */
  /* ⚠️ İKİNCİ PARAMETRE 09-06'DA EKLENDİ, ADI DEĞİŞMEDİ. Aynı hesap artık
     masaüstü üst şeridi (`.nav`) için de gerekiyor: sekme sayısı 11'e çıkınca
     şerit 1280px altında kaydırılabilir hâle geldi ve aktif sekme görüntünün
     dışında kalabiliyor. Mantık tek yerde duruyor; ikinci bir kopya, ikisinin
     er ya da geç ayrışması demekti.
     ⚠️ FONKSİYON ADI BİLEREK KORUNDU ("tabbar" artık dar geliyor olsa da): bir
        nöbetçi adı ve gövdesini pinliyor (test/panel-mobil-uyum.js) ve o dosya
        bu turun kapsamı dışında. Yeniden adlandırma ayrı bir tur işi. */
  function tabbarAktifiGoster(aktif, kapSecici){
    if (!aktif) return;
    const cubuk = aktif.closest(kapSecici || '.tabbar');
    if (!cubuk || !cubuk.clientWidth) return;
    if (cubuk.scrollWidth <= cubuk.clientWidth + 1) return;
    const hedef = aktif.offsetLeft - (cubuk.clientWidth - aktif.offsetWidth) / 2;
    const azalt = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    try { cubuk.scrollTo({ left: hedef, behavior: azalt ? 'auto' : 'smooth' }); }
    catch (e) { cubuk.scrollLeft = hedef; }
  }

  /* Mobil çekmece aç/kapa.
     ⚠️⚠️ TEK YAZICI, İKİ TETİKLEYİCİ (08-29). Çekmeceyi artık iki düğme
        açıyor: üstteki hamburger ve alt çubuğun "Menü" öğesi. Durum üç yerde
        birden duruyor (çekmecenin `open` sınıfı, arka perdenin `display`i,
        tetikleyicilerin `aria-expanded`ı) ve daha önce her çağrı yeri bunu
        elle yazıyordu. İkinci tetikleyici gelince bu kopyala-yapıştır kalıbı
        sessiz bir ayrışma üretirdi: alttan açılan çekmece, üstteki hamburger'in
        `aria-expanded`ını 'false' bırakır, ekran okuyucu "kapalı" der.
        Durumu artık tek fonksiyon yazıyor, tetikleyici listesi tek yerde. */
  /* ⚠️ 08-29 (ikinci tur): "Menü" öğesi alt çubuktan KALDIRILDI (kullanıcı
     kararı), çubuk artık bütün bölümleri kendisi taşıyor. Geriye tek
     tetikleyici kaldı ama liste DURUYOR: aynı gün ikinci bir tetikleyici
     eklendiğinde durumu üç yerde elle yazma kalıbı geri gelmesin. */
  const CEKMECE_TETIKLERI = ['hambBtn'];
  function cekmeceAcKapa(ac){
    const d = document.getElementById('drawer');
    if (!d) return;
    const acik = (typeof ac === 'boolean') ? ac : !d.classList.contains('open');
    d.classList.toggle('open', acik);
    const perde = document.getElementById('drawerBd');
    if (perde) perde.style.display = acik ? 'block' : 'none';
    CEKMECE_TETIKLERI.forEach(function(id){
      const t = document.getElementById(id);
      if (t) t.setAttribute('aria-expanded', acik ? 'true' : 'false');
    });
  }
  const drw=document.getElementById('drawer'), drwBd=document.getElementById('drawerBd');
  CEKMECE_TETIKLERI.forEach(function(id){
    const t = document.getElementById(id);
    if (!t || !drw || t.dataset.wired) return;
    t.dataset.wired = '1';
    t.setAttribute('aria-expanded', 'false');
    t.setAttribute('aria-controls', 'drawer');
    t.addEventListener('click', function(e){ e.stopPropagation(); e.preventDefault(); cekmeceAcKapa(); });
  });
  if(drwBd&&drw&&!drwBd.dataset.wired){ drwBd.dataset.wired='1'; drwBd.addEventListener('click',function(){ cekmeceAcKapa(false); }); }

  /* ═══════════ KOMUT PALETİ (⌘K) ═══════════
     Referansın üst çubuğundaki arama + kısayol rozeti bu yüzeye bağlanıyor;
     stil kuralları app.html'de ZATEN vardı ve hiçbir markup kullanmıyordu
     (gerekçe paletin markup'ında).

     ⚠️⚠️ TIKLAMA ovSwitch'TEN GEÇİYOR, navigate'ten DEĞİL. `navigate('/queries')`
        gibi bir adres kullanılsaydı `route()` baştan `renderOverview()` çağırır,
        kabuk yeniden çizilir ve TÜM veri bağlayıcıları yeniden koşardı; palet
        bir ekran değiştirme yüzeyi, sayfa yenileyici değil.
     ⚠️ KİLİTLİ EKRAN LİSTELENMİYOR: `gizliEkranlar()` plan kilidini söylüyor ve
        palet onu `navKilidiniUygula` ile aynı kaynaktan okuyor. Kilitli bir
        satır bırakılsaydı palet olmayan bir şeyi vaat ederdi (ovSwitch onu
        sessizce Genel Bakış'a çevirir, yani kullanıcı YANLIŞ yere düşer).
     ⚠️ SÜZGEÇ TÜRKÇE KÜÇÜLTMEYLE: `toLocaleLowerCase('tr')` olmadan "İçerik"
        aramak için "İ" yazmak gerekiyordu; `'İçerik'.toLowerCase()` "i̇çerik"
        üretiyor ve "icerik" yazımıyla eşleşmiyor. Aksansız yazımı da kabul
        ediyoruz (ı/i, ş/s, ğ/g, ü/u, ö/o, ç/c): klavyesi Türkçe olmayan
        kullanıcı "gorunurluk" yazabiliyor. */
  /* ═══════════ TELEFONDA SKOR KARTINI YUKARI AL (referans E2) ═══════════
     ⚠️⚠️ CSS İLE YAPILAMIYOR, ÖLÇÜLDÜ. Kart sağ kolonun (`.col`) içinde, ölçü
        kartları sol kolonun; ikisi `.cols` ızgarasının AYRI çocukları. CSS
        `order` yalnız aynı kabın çocuklarını sıralıyor, farklı kapların
        torunlarını taşıyamıyor. Sağ kolonun tamamını `order:-1` ile yukarı
        almak ise skorla birlikte "Öncelikli Aksiyonlar"ı da ölçü kartlarının
        üstüne çıkarırdı.
     ⚠️ KIRILMA NOKTASI 672px: referansın mobil düzeni telefon içindi; tablette
        iki kolon zaten yan yana ve kart sağda doğru yerde.
     ⚠️ ASIL YERİ HATIRLANIYOR: geri taşırken kartı kolonun BAŞINA koymak
        gerekiyor, sonuna değil; sağ kolonda skor en üstte. */
  const skorYeriniAyarla = function(){
    const kok = view().querySelector('.okp');
    if (!kok) return;
    const kart = kok.querySelector('#skorKart');
    const yuva = kok.querySelector('#skorYuvasiMobil');
    const sagKolon = kok.querySelector('.screen[data-screen="overview"] .cols > .col:last-child');
    if (!kart || !yuva || !sagKolon) return;
    const dar = window.matchMedia('(max-width: 672px)').matches;
    const hedef = dar ? yuva : sagKolon;
    if (kart.parentElement === hedef) return;
    if (dar) hedef.appendChild(kart);
    else hedef.insertBefore(kart, hedef.firstChild);
  };
  skorYeriniAyarla();
  if (!document.body.dataset.okpSkorYuva){
    document.body.dataset.okpSkorYuva = '1';
    const mqS = window.matchMedia('(max-width: 672px)');
    const el = function(){ skorYeriniAyarla(); };
    if (mqS.addEventListener) mqS.addEventListener('change', el);
    else if (mqS.addListener) mqS.addListener(el);
  }

  /* ═══════════ KULLANICI KARTINI DOĞRU YUVAYA TAŞI ═══════════
     Masaüstünde sol çubuğun dibi (referans A1), dar ekranda üst çubuğun sağı.
     Gerekçe ve neden kopyalanmadığı, üst çubuktaki yuvanın yorumunda.

     ⚠️⚠️ ÖLÇÜ CSS İLE AYNI YERDEN: 1176px, çubuğun gizlendiği kırılma noktası
        (app.html, `.okp .sidebar{ display:none }`). İki sayı ayrışırsa kart
        ya iki yerde birden görünür ya hiçbir yerde.
     ⚠️ DİNLEYİCİ BİR KEZ: `wireOverview` her ekran çiziminde koşuyor. Taşımanın
        KENDİSİ her koşuda yapılıyor (kabuk yeniden çizilince düğüm yenidir),
        ama `change` dinleyicisi gövdeye bir kez bağlanıyor.
     ⚠️ TELEFONU ÇEVİRMEK DE BU DALA GİRİYOR: iPhone 17 yatayda 874px, yani
        kırılma noktasının altında kalıyor ama dikeyden yataya geçiş `change`
        tetikliyor; kart taşınmazsa gizli çubuğun içinde kalıp kaybolur. */
  const profilTasi = function(){
    const kart = document.getElementById('profileBtn');
    const yuva = document.getElementById('profilYuvasi');
    const dip = document.querySelector('.okp .sb-foot');
    if (!kart || !yuva || !dip) return;
    const genis = window.matchMedia('(min-width: 1177px)').matches;
    const hedef = genis ? dip : yuva;
    if (kart.parentElement !== hedef) hedef.appendChild(kart);
  };
  profilTasi();
  if (!document.body.dataset.okpProfilYuva){
    document.body.dataset.okpProfilYuva = '1';
    const mq = window.matchMedia('(min-width: 1177px)');
    const elden = function(){ profilTasi(); };
    if (mq.addEventListener) mq.addEventListener('change', elden);
    else if (mq.addListener) mq.addListener(elden);
  }

  /* ═══════════ KENAR ÇUBUĞUNU DARALT (referans A1) ═══════════
     ⚠️⚠️ TERCİH HATIRLANIYOR: her ekran çiziminde kabuk yeniden kuruluyor
        (renderOverview innerHTML yazıyor), yani durum DOM'da tutulamaz;
        tutulsaydı kullanıcı her gezinmede çubuğu yeniden daraltırdı.
     ⚠️⚠️ `localStorage` ERİŞİMİ try/catch İÇİNDE. Gizli pencerede ve site
        verisi kapalıyken `localStorage`a dokunmak FIRLATIYOR; sarmalanmazsa
        bu satır kabuk çizilirken panelin tamamını düşürür.
     ⚠️ KAPI 1176px: çubuk zaten gizliyken daraltmanın anlamı yok ve düğme de
        gizli (CSS). Dar ekranda tercih OKUNUYOR ama uygulanmıyor, yoksa
        kullanıcı masaüstünde daralttığında telefonda bir şey değişmiş gibi
        görünürdü. */
  const CUBUK_ANAHTARI = 'okami.panel.cubukDar';
  const cubukTercihi = function(){
    try { return localStorage.getItem(CUBUK_ANAHTARI) === '1'; } catch { return false; }
  };
  const cubukYaz = function(dar){
    try { localStorage.setItem(CUBUK_ANAHTARI, dar ? '1' : '0'); } catch { /* yazılamıyorsa oturumluk kalsın */ }
  };
  const cubukUygula = function(dar){
    const kok = view().querySelector('.okp');
    const dugme = document.getElementById('sbFoldBtn');
    if (kok) kok.classList.toggle('cubuk-dar', dar);
    if (dugme){
      dugme.setAttribute('aria-expanded', dar ? 'false' : 'true');
      /* ⚠️ Etiket DURUMU değil EYLEMİ söylüyor: "Daraltılmış" demek düğmenin
         ne yapacağını değil ne olduğunu anlatır ve ekran okuyucu kullanıcısı
         basmadan önce sonucu bilemez. */
      const etiket = dar ? 'Menüyü genişlet' : 'Menüyü daralt';
      dugme.setAttribute('aria-label', etiket);
      dugme.setAttribute('title', etiket);
    }
  };
  cubukUygula(cubukTercihi());
  const foldBtn = document.getElementById('sbFoldBtn');
  if (foldBtn && !foldBtn.dataset.wired){
    foldBtn.dataset.wired = '1';
    foldBtn.addEventListener('click', function(e){
      e.preventDefault();
      const dar = !cubukTercihi();
      cubukYaz(dar);
      cubukUygula(dar);
    });
  }

  /* ⚠️ VEKİL: kendi `runScan` çağrısı yok, hero düğmesine tıklamayı iletiyor.
     Gerekçe markup'ta. Düğme devre dışıysa `click()` kendiliğinden hiçbir şey
     yapmıyor, yani çift tarama koruması da hero düğmesinin kendisinde kalıyor. */
  const fab = document.getElementById('fabTara');
  if (fab && !fab.dataset.wired){
    fab.dataset.wired = '1';
    fab.addEventListener('click', function(e){
      e.preventDefault();
      /* ⚠️⚠️ ÖNCE GENEL BAKIŞ'A GEÇİYOR, SONRA TIKLIYOR (10-04). Düğme artık
         alt çubuğun ortasında ve HER ekranda görünüyor (referans E7); oysa
         taramanın ilerleme şeridi (#ovScanStatus) Genel Bakış'ın hero'sunda.
         Geçiş olmadan kullanıcı başka bir ekranda tarama başlatıp hiçbir
         ilerleme göremezdi. Eskiden düğme yalnız Genel Bakış'ta görünüyordu
         ve bu sorun yoktu; çubuğun ortasına taşınınca ortaya çıktı. */
      if (_acikEkran !== 'overview') ovSwitch('overview');
      const asil = view().querySelector('.screen[data-screen="overview"] [data-panel-action="scan"]');
      if (asil) asil.click();
    });
  }

  /* ═══════════ ALTTAN ÇEKMECE MOTORU ═══════════
     Dört yüzeyin ortak bileşeni: hesap · site · dönem · alt sekmeler.

     ⚠️⚠️ ODAK TUZAĞI VAR, BİLEREK. Panelin öbür açılırları (profil menüsü,
        bildirim, site seçici) tuzak KULLANMIYOR ve o doğruydu: onlar küçük
        menüler, arkadaki içerik hâlâ görünür. Çekmece farklı, `aria-modal`
        ve tam genişlik perde ile arkayı KAPATIYOR; tuzaksız bir modal
        klavye kullanıcısını perdenin arkasındaki görünmez bağlantılarda
        dolaştırır.
     ⚠️ ODAK AÇAN ÖĞEYE GERİ VERİLİYOR: kap gizlenince odaklı düğme ekrandan
        kalkıyor ve odak body'ye düşüyor. Aynı kural Escape bloğunda ve komut
        paletinde de yazılı.
     ⚠️ GÖVDE HER AÇILIŞTA YENİDEN YAZILIYOR: içerik (site listesi, okunmamış
        sayısı, aktif dönem) bağlayıcılardan geliyor ve bayatlamamalı. Bu
        yüzden tıklama dinleyicisi GÖVDEYE DEĞİL kabın kendisine bağlı,
        delegasyonla; yoksa her açılışta bir dinleyici daha eklenirdi. */
  /* ═══════════ BAŞLIK SATIRININ ÜÇ GİRİŞİ ═══════════
     Avatar → hesap çekmecesi (Bu ekran + Hesap) · Ad bloğu → site çekmecesi ·
     Dönem kapsülü → dönem çekmecesi.

     ⚠️⚠️ ÇEKMECE GÖVDELERİ VAR OLAN YÜZEYLERDEN TÜRETİLİYOR, YENİDEN
        YAZILMIYOR. Hesap satırları profil menüsünün (#pmenu) kendi
        bağlantılarından, site listesi site seçicinin (#tenantDD) satırlarından,
        ekran eylemleri açık ekranın `.greet-actions` düğmelerinden okunuyor.
        İkinci bir liste yazmak ikinci bir bakım noktası demekti ve plan kilidi
        (navKilidiniUygula) yalnız ilkini biliyor olurdu.
     ⚠️ TIKLAMA VEKİL: çekmecedeki satır asıl düğmeye tıklıyor. Mantık tek
        yerde kalıyor; aynı desen telefon birincil eylem düğmesinde de var. */
  const cekSatir = function(ikonHtml, metin, veri){
    return '<button type="button" class="cek-satir" ' + veri + '>'
      + (ikonHtml ? '<span class="cs-ik">' + ikonHtml + '</span>' : '')
      + '<span class="cs-tx">' + metin + '</span></button>';
  };
  const hesapCekIkonu = function(ad){
    const cizimler = {
      share:'<circle cx="18" cy="5" r="2.5"/><circle cx="6" cy="12" r="2.5"/><circle cx="18" cy="19" r="2.5"/><path d="m8.3 10.8 7.3-4.4m-7.3 6.8 7.3 4.4"/>',
      export:'<path d="M12 3v11m-4-4 4 4 4-4"/><path d="M4 16v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3"/>',
      scan:'<path d="M8 4H6a2 2 0 0 0-2 2v2m12-4h2a2 2 0 0 1 2 2v2M4 16v2a2 2 0 0 0 2 2h2m12-4v2a2 2 0 0 1-2 2h-2"/><path d="M12 8v8m-4-4h8"/>',
      new:'<path d="M12 5v14M5 12h14"/>',
      profile:'<circle cx="12" cy="8" r="3.5"/><path d="M5 20a7 7 0 0 1 14 0"/>',
      settings:'<path d="M4 6h16M4 12h16M4 18h16"/><circle cx="9" cy="6" r="2" fill="var(--card)"/><circle cx="16" cy="12" r="2" fill="var(--card)"/><circle cx="10" cy="18" r="2" fill="var(--card)"/>',
      billing:'<rect x="3" y="5" width="18" height="14" rx="3"/><path d="M3 10h18m-13 5h4"/>',
      rehber:'<path d="M12 5.5c-2.5-1.6-5.4-1.9-8-1v14c2.6-.9 5.5-.6 8 1 2.5-1.6 5.4-1.9 8-1v-14c-2.6-.9-5.5-.6-8 1Zm0 0v14"/>',
      logout:'<path d="M10 4H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h4m3-12 4 4-4 4m4-4H9"/>',
      notifications:'<path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9ZM10 21h4"/>',
      theme:'<path d="M20 14.2A8.5 8.5 0 0 1 9.8 4 8.5 8.5 0 1 0 20 14.2Z"/>',
      other:'<path d="M5 12h14m-6-6 6 6-6 6"/>',
    };
    return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+(cizimler[ad] || cizimler.other)+'</svg>';
  };
  window.cekIsleriYurut = function(is, deger, satir){
    if (is === 'tikla'){
      const hedef = document.querySelector(deger);
      if (hedef) hedef.click();
      return;
    }
    if (is === 'ekran'){ ovSwitch(deger, satir.getAttribute('data-cek-sub') || null); return; }
    if (is === 'site'){
      const tid = deger;
      if (tid && tid !== selectedTenantId){
        selectedTenantId = tid; wireOverviewData(); if (typeof studioTenantDegisti === 'function') studioTenantDegisti(tid); if (typeof rakipSeoTenantDegisti === 'function') rakipSeoTenantDegisti(tid);
      }
      return;
    }
    if (is === 'alt-sekme'){
      const ekran = view().querySelector('.screen[data-screen="' + _acikEkran + '"]');
      const dugme = ekran && ekran.querySelector('.subnav-item[data-sub="' + deger + '"]');
      const duzen = dugme && dugme.closest('.vis-layout');
      if (duzen) altSekmeyeGec(duzen, deger);
      return;
    }
  };

  /* ═══════════ ALT ÇUBUK: "DAHA FAZLA" ═══════════
     ⚠️⚠️ LİSTE ÇUBUĞUN KENDİSİNDEN OKUNUYOR. Plan kilidi
        (`navKilidiniUygula`) kilitli bölümü `.tabbar`dan siliyor; çekmece de
        oradan okuduğu için kilit kendiliğinden geçerli oluyor. Ayrı bir liste
        yazılsaydı kilidin bir yüzeyi daha olurdu ve biri geride kalırdı.
     ⚠️ ÇEKMECE BOŞ KALIRSA DÜĞME GİZLİ: ücretsiz kademede beş ikincil bölümün
        hepsi kilitli ve tıklanınca hiçbir şey açmayan bir düğme kalırdı. */
  tabloListeleriniKur();

  const tbDaha = document.getElementById('tbDaha');
  const tbIkincilListe = function(){
    return Array.prototype.slice.call(view().querySelectorAll('.tabbar a.tb-ikincil[data-screen]'));
  };
  const tbDahaYaz = function(){
    if (!tbDaha) return;
    const liste = tbIkincilListe();
    tbDaha.hidden = liste.length === 0;
    /* Açık ekran ikincil bölümlerden biriyse düğme de vurgulu: çubuk
       "neredesin" sorusuna doğru cevap vermek zorunda. */
    tbDaha.classList.toggle('active', liste.some(function(a){ return a.getAttribute('data-screen') === _acikEkran; }));
  };
  window.tbDahaYaz = tbDahaYaz;
  if (tbDaha && !tbDaha.dataset.wired){
    tbDaha.dataset.wired = '1';
    tbDaha.addEventListener('click', function(e){
      e.preventDefault();
      let html = '';
      tbIkincilListe().forEach(function(a){
        const ekran = a.getAttribute('data-screen');
        const ad = (a.querySelector('span') ? a.querySelector('span').textContent : a.textContent || '').trim();
        const ik = a.querySelector('svg') ? a.querySelector('svg').outerHTML : '';
        const sec = ekran === _acikEkran;
        html += '<button type="button" class="cek-satir' + (sec ? ' on' : '') + '"'
          + ' data-cek-is="ekran" data-cek-deger="' + esc(ekran) + '">'
          + (ik ? '<span class="cs-ik">' + ik + '</span>' : '')
          + '<span class="cs-tx">' + esc(ad) + '</span>'
          + (sec ? '<span class="cs-tik"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6"><path d="m5 12 5 5 9-11"/></svg></span>' : '')
          + '</button>';
      });
      window.cekAcKapa.ac('Bölümler', html, tbDaha);
    });
  }

  const mbHesap = document.getElementById('mbHesap');
  if (mbHesap && !mbHesap.dataset.wired){
    mbHesap.dataset.wired = '1';
    mbHesap.addEventListener('click', function(){
      if (typeof window.cekAcKapa !== 'function' && !(window.cekAcKapa && window.cekAcKapa.ac)) return;
      const kok = view();
      let html = '';
      /* ── Bu ekran: açık ekranın kendi eylem düğmeleri ── */
      const eylemler = Array.prototype.slice.call(
        kok.querySelectorAll('.screen[data-screen="' + _acikEkran + '"] .greet-actions .btn'),
      );
      if (eylemler.length){
        html += '<div class="cek-grp">Bu ekran</div>';
        eylemler.forEach(function(b, i){
          const ad = (b.textContent || '').trim();
          if (!ad) return;
          if (!b.id) b.id = 'mbEylem' + i + '-' + _acikEkran;
          const ikon = b.dataset.panelAction === 'share' ? 'share'
            : b.dataset.panelAction === 'export' ? 'export'
            : b.dataset.panelAction === 'scan' ? 'scan'
            : /yeni site/i.test(ad) ? 'new' : 'other';
          html += cekSatir(hesapCekIkonu(ikon), esc(ad),
            'data-cek-is="tikla" data-cek-deger="#' + b.id + '"');
        });
      }
      /* ── Hesap: profil menüsünün kendi bağlantıları ── */
      const pmenu = document.getElementById('pmenu');
      if (pmenu){
        html += '<div class="cek-grp">Hesap</div>';
        /* ⚠️ SEÇİCİ `.pmenu` İLE KAPSANMIŞ (nöbetçi bunu kolluyor): kapsamsız
           bir `a[data-screen]` ekran bölümü yerine NAV BAĞLANTISINI döndürür.
           Burada kök zaten profil menüsü ama seçici tek başına okunduğunda da
           kapsamlı görünmeli, yoksa kural kopyalanırken tuzak taşınır. */
        Array.prototype.slice.call(pmenu.querySelectorAll('.pmenu a[data-screen], .pmenu a#logoutLink')).forEach(function(a){
          const ekran = a.getAttribute('data-screen');
          const ad = (a.textContent || '').trim();
          const ik = hesapCekIkonu(ekran || 'logout');
          if (ekran) html += cekSatir(ik, esc(ad), 'data-cek-is="ekran" data-cek-deger="' + ekran + '"');
          else html += cekSatir(ik, esc(ad), 'data-cek-is="tikla" data-cek-deger="#logoutLink"');
        });
      }
      /* ── Bildirimler ve tema: üst çubuktan gelen iki kontrol ── */
      const nokta = document.querySelector('#bellBtn .dot');
      const okunmamis = (nokta && nokta.style.display !== 'none') ? (nokta.textContent || '') : '';
      html += cekSatir(hesapCekIkonu('notifications'), 'Bildirimler' + (okunmamis ? ' <span class="cs-sy">' + esc(okunmamis) + '</span>' : ''),
        'data-cek-is="tikla" data-cek-deger="#bellBtn"');
      html += cekSatir(hesapCekIkonu('theme'), 'Temayı değiştir', 'data-cek-is="tikla" data-cek-deger="[data-theme-toggle]"');
      window.cekAcKapa.ac('Hesap', html, mbHesap);
    });
  }

  /* ═══════════ DÖNEM ÇİPİ ═══════════
     ⚠️⚠️ ÇİP AÇIK EKRANIN KENDİ HAP DÜĞMELERİNİ OKUYOR. Her ekranın kendi
        dönem seçicisi var (`#ovSeg`, `#visSeg`…) ve hepsi `.seg` kalıbında;
        çip aktif düğmenin metnini gösteriyor, seçim de o düğmeye tıklayarak
        yapılıyor. Kendi durumunu tutsaydı ekran değişince bayatlardı.
     ⚠️ DÖNEM SEÇİCİSİ OLMAYAN EKRANDA ÇİP GİZLİ: boş bir kapsül "burada bir
        seçim var" der ve yoktur. */
  const mbDonem = document.getElementById('mbDonem');
  const donemSerit = function(){
    return view().querySelector('.screen[data-screen="' + _acikEkran + '"] .seg[data-seg]');
  };
  const mbDonemYaz = function(){
    if (!mbDonem) return;
    const serit = donemSerit();
    const aktif = serit && serit.querySelector('button.on');
    mbDonem.hidden = !aktif;
    const ad = document.getElementById('mbDonemAd');
    if (ad && aktif) ad.textContent = (aktif.textContent || '').trim();
  };
  window.mbDonemYaz = mbDonemYaz;
  if (mbDonem && !mbDonem.dataset.wired){
    mbDonem.dataset.wired = '1';
    mbDonem.addEventListener('click', function(){
      const serit = donemSerit();
      if (!serit) return;
      let html = '';
      Array.prototype.slice.call(serit.querySelectorAll('button')).forEach(function(b, i){
        if (!b.id) b.id = 'mbDon' + i + '-' + _acikEkran;
        const sec = b.classList.contains('on');
        html += '<button type="button" class="cek-satir' + (sec ? ' on' : '') + '"'
          + ' data-cek-is="tikla" data-cek-deger="#' + b.id + '">'
          + '<span class="cs-tx">' + esc((b.textContent || '').trim()) + '</span>'
          + (sec ? '<span class="cs-tik"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6"><path d="m5 12 5 5 9-11"/></svg></span>' : '')
          + '</button>';
      });
      window.cekAcKapa.ac('Dönem', html, mbDonem);
    });
  }

  const mbSite = document.getElementById('mbSite');
  if (mbSite && !mbSite.dataset.wired){
    mbSite.dataset.wired = '1';
    mbSite.addEventListener('click', function(){
      const dd = document.getElementById('tenantDD');
      let html = '';
      if (dd){
        Array.prototype.slice.call(dd.querySelectorAll('.trow[data-tid]')).forEach(function(r){
          const ad = r.querySelector('.tn b');
          const alt = r.querySelector('.tn span');
          html += cekSatir('', '<b>' + esc(ad ? ad.textContent : '—') + '</b>'
            + (alt && alt.textContent ? '<span class="cs-alt">' + esc(alt.textContent) + '</span>' : ''),
            'data-cek-is="site" data-cek-deger="' + esc(r.getAttribute('data-tid')) + '"');
        });
      }
      html += cekSatir('', '<b>Tüm siteleri yönet</b><span class="cs-alt">Portföy ve marka logoları</span>', 'data-cek-is="ekran" data-cek-deger="portfolio"');
      window.cekAcKapa.ac('Siteler', html, mbSite);
    });
  }

  const cek = document.getElementById('cek');
  const cekPerde = document.getElementById('cekPerde');
  if (cek && cekPerde && !cek.dataset.wired){
    cek.dataset.wired = '1';
    let cekAcan = null;
    const odaklanabilir = function(){
      return Array.prototype.slice.call(cek.querySelectorAll(
        'button:not([disabled]), a[href], input, select, textarea, [tabindex]:not([tabindex="-1"])',
      )).filter(function(e){ return e.offsetParent !== null; });
    };
    const cekKapat = function(){
      if (cek.hidden) return;
      cek.hidden = true; cekPerde.hidden = true;
      document.body.classList.remove('cek-acik');
      const geri = cekAcan;
      cekAcan = null;
      if (geri && geri.focus) geri.focus();
    };
    const cekAc = function(baslik, govdeHtml, acan){
      cekAcan = acan || document.activeElement;
      cek.classList.toggle('cek-bolumler', baslik === 'Bölümler');
      cek.classList.toggle('cek-hesap', baslik === 'Hesap');
      const b = document.getElementById('cekBaslik'); if (b) b.textContent = baslik;
      const g = document.getElementById('cekGovde'); if (g) g.innerHTML = govdeHtml;
      cek.hidden = false; cekPerde.hidden = false;
      /* ⚠️ Gövde kaydırması çekmecenin içinde kalsın: arkadaki sayfa
         kaymasın (iOS'ta "scroll chaining"). */
      document.body.classList.add('cek-acik');
      const ilk = odaklanabilir()[0];
      if (ilk) ilk.focus();
    };
    window.cekAcKapa = { ac: cekAc, kapat: cekKapat };
    cekPerde.addEventListener('click', cekKapat);
    const kapatBtn = document.getElementById('cekKapat');
    if (kapatBtn) kapatBtn.addEventListener('click', cekKapat);
    cek.addEventListener('keydown', function(e){
      if (e.key === 'Escape'){ e.preventDefault(); cekKapat(); return; }
      if (e.key !== 'Tab') return;
      const liste = odaklanabilir();
      if (!liste.length) return;
      const ilk = liste[0], son = liste[liste.length - 1];
      if (e.shiftKey && document.activeElement === ilk){ e.preventDefault(); son.focus(); }
      else if (!e.shiftKey && document.activeElement === son){ e.preventDefault(); ilk.focus(); }
    });
    /* Satır tıklaması: önce çekmeceyi kapat, sonra işi yap. Sıra önemli,
       aksi hâlde kapanış odağı yeni ekrandan geri çalıyor. */
    cek.addEventListener('click', function(e){
      const satir = e.target && e.target.closest ? e.target.closest('[data-cek-is]') : null;
      if (!satir) return;
      const is = satir.getAttribute('data-cek-is');
      const deger = satir.getAttribute('data-cek-deger') || '';
      cekKapat();
      if (typeof window.cekIsleriYurut === 'function') window.cekIsleriYurut(is, deger, satir);
    });
  }

  const paletKap = document.getElementById('kbar');
  const paletAlan = document.getElementById('kInput');
  if (paletKap && paletAlan && !paletKap.dataset.wired){
    paletKap.dataset.wired = '1';
    /* Aksanı düşür + Türkçe küçült: iki yazımı tek anahtarda buluşturuyor. */
    const anahtar = function(t){
      return String(t == null ? '' : t).toLocaleLowerCase('tr')
        .replace(/ı/g,'i').replace(/ş/g,'s').replace(/ğ/g,'g')
        .replace(/ü/g,'u').replace(/ö/g,'o').replace(/ç/g,'c');
    };
    const satirlar = function(){ return Array.prototype.slice.call(paletKap.querySelectorAll('.kitem')); };
    const suz = function(){
      const q = anahtar(paletAlan.value).trim();
      let gorunen = 0;
      satirlar().forEach(function(it){
        const ad = anahtar(it.textContent);
        const uygun = !q || ad.indexOf(q) !== -1;
        it.classList.toggle('hide', !uygun);
        if (uygun) gorunen++;
      });
      /* Kategori başlığı, altında görünen satır kalmadıysa gizleniyor: boş bir
         "Siteler" başlığı "site yok" demek değil, "aramanla eşleşen site yok"
         demek ve ikisi aynı şey değil. */
      paletKap.querySelectorAll('.kcat[data-kcat]').forEach(function(c){
        let n = c.nextElementSibling, say = 0;
        while (n && !(n.classList && n.classList.contains('kcat'))){
          if (n.classList && n.classList.contains('kitem') && !n.classList.contains('hide')) say++;
          else if (n.querySelectorAll) say += n.querySelectorAll('.kitem:not(.hide)').length;
          n = n.nextElementSibling;
        }
        c.hidden = say === 0;
      });
      const bos = document.getElementById('kBos'); if (bos) bos.hidden = gorunen !== 0;
    };
    let acanOge = null;
    const paletAc = function(ac){
      const acik = ac === undefined ? !paletKap.classList.contains('open') : Boolean(ac);
      if (acik){
        /* Kilitli ekranları HER AÇILIŞTA yeniden eliyoruz: plan verisi
           palet basıldıktan SONRA gelebilir (bindYetki ayrı bir turda). */
        const kilitli = (typeof gizliEkranlar === 'function') ? gizliEkranlar() : [];
        satirlar().forEach(function(it){
          const ek = it.getAttribute('data-screen');
          if (ek && kilitli.indexOf(ek) !== -1) it.remove();
        });
        acanOge = document.activeElement;
        paletKap.classList.add('open');
        paletAlan.value = '';
        suz();
        paletAlan.focus();
      } else {
        paletKap.classList.remove('open');
        /* Odak açan düğmeye geri: palet `display:none` olunca odaklı alan
           ekrandan kalkıyor ve odak body'ye düşüyor (aynı gerekçe Escape
           bloğunda yazılı). */
        const geri = (acanOge && acanOge.focus) ? acanOge : document.getElementById('aramaAc');
        if (geri && geri.focus) geri.focus();
        acanOge = null;
      }
    };
    window.paletAcKapa = paletAc;
    paletAlan.addEventListener('input', suz);
    /* Perdeye tıklama kapatıyor, panelin içine tıklama KAPATMIYOR. */
    paletKap.addEventListener('click', function(e){ if (e.target === paletKap) paletAc(false); });
    paletAlan.addEventListener('keydown', function(e){
      if (e.key === 'Escape'){ e.preventDefault(); paletAc(false); return; }
      if (e.key === 'Enter'){
        const ilk = paletKap.querySelector('.kitem:not(.hide)');
        if (ilk){ e.preventDefault(); ilk.click(); }
        return;
      }
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp'){
        const acik = Array.prototype.slice.call(paletKap.querySelectorAll('.kitem:not(.hide)'));
        if (!acik.length) return;
        e.preventDefault();
        (e.key === 'ArrowDown' ? acik[0] : acik[acik.length-1]).focus();
      }
    });
    /* Satırlar arası ok gezinmesi: `tabindex="-1"` taşıyorlar, yani odak
       alabiliyor ama Tab sırasına girmiyorlar (palet kapalıyken on iki
       durak eklemek gezinmeyi bozar). */
    paletKap.addEventListener('keydown', function(e){
      const hedef = e.target;
      if (!hedef || !hedef.classList || !hedef.classList.contains('kitem')) return;
      if (e.key === 'Escape'){ e.preventDefault(); paletAc(false); return; }
      if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
      e.preventDefault();
      const acik = Array.prototype.slice.call(paletKap.querySelectorAll('.kitem:not(.hide)'));
      const i = acik.indexOf(hedef);
      if (i === -1) return;
      const sonraki = e.key === 'ArrowDown' ? acik[i+1] : acik[i-1];
      if (sonraki) sonraki.focus(); else paletAlan.focus();
    });
    /* Satır tıklaması: paleti kapat, SONRA ekranı değiştir. Sıra önemli,
       aksi hâlde kapanış odağı yeni ekrandan geri çalıyor. */
    paletKap.addEventListener('click', function(e){
      const it = e.target && e.target.closest ? e.target.closest('.kitem') : null;
      if (!it) return;
      const ekran = it.getAttribute('data-screen');
      const tid = it.getAttribute('data-tid');
      paletAc(false);
      if (tid){
        /* Site satırı: aktif tenant'ı değiştir ve paneli o site için tazele.
           Bitişiklik (`selectedTenantId = ...; wireOverviewData()`) bilerek
           korunuyor; bir nöbetçi onu kilitliyor (test/panel-olu-kontroller). */
        if (tid !== selectedTenantId){
          /* ⚠️⚠️ İKİ HABER VERME AYNI SATIRDA, BİLEREK. Bir nöbetçi
             (test/rakip-seo-yuzeyi.test.js) `studioTenantDegisti` geçen HER
             SATIRDA `rakipSeoTenantDegisti` de arıyor; iki çağrıyı ayrı
             satırlara bölmek o kapıyı deliyor. Kural satır biçimi için değil:
             Studio aynı sınıf hatayı 08-17'de yaşadı ve iki tenant değiştirme
             yolu ayrı ayrı düzeltilmek zorunda kaldı. */
          selectedTenantId = tid; wireOverviewData();
          if (typeof studioTenantDegisti === 'function') studioTenantDegisti(tid); if (typeof rakipSeoTenantDegisti === 'function') rakipSeoTenantDegisti(tid);
        }
        ovSwitch('overview');
        return;
      }
      if (ekran) ovSwitch(ekran);
    });
    const ac = document.getElementById('aramaAc');
    if (ac && !ac.dataset.wired){ ac.dataset.wired='1'; ac.addEventListener('click', function(e){ e.preventDefault(); paletAc(true); }); }
    /* ⚠️ KISAYOL BELGEYE BİR KEZ: `wireOverview` her ekran çiziminde koşuyor,
       koşulsuz bağlanırsa her turda bir dinleyici daha eklenir. */
    if (!document.body.dataset.okpPalet){
      document.body.dataset.okpPalet = '1';
      document.addEventListener('keydown', function(e){
        if (e.key !== 'k' && e.key !== 'K') return;
        if (!(e.metaKey || e.ctrlKey)) return;
        /* Panel ekranda değilken (giriş, sihirbaz) kısayol çalışmamalı. */
        if (!document.getElementById('kbar')) return;
        e.preventDefault();
        if (typeof window.paletAcKapa === 'function') window.paletAcKapa();
      });
    }
  }
  /* ─── ESCAPE: AÇIK ÇEKMECE/AÇILIR MENÜLERİ KAPAT ───
     ⚠️⚠️ ODAĞI GERİ VER (08-14 denetim bulgusu). Kapatma ve odak tuzağının
        olmaması zaten doğruydu, ama menü klavyeyle açıldığında odak MENÜNÜN
        İÇİNE taşınıyor (`pmAcKapa(true)`); kap `display:none` olunca odaklı
        bağlantı ekrandan kalkıyor ve odak `<body>`ye düşüyor. Klavye kullanıcısı
        yerini kaybedip baştan Tab'lıyor. Odak açan düğmeye dönmek zorunda.
     ⚠️ Odak YALNIZ kapanan kabın İÇİNDEYSE taşınıyor: kullanıcı menüyü açık
        bırakıp sayfadaki başka bir alana yazıyor olabilir; Escape onun imlecini
        çalmamalı.
     ⚠️ Odak verilecek düğme gizliyse (mobil çekmece hamburger'i masaüstünde
        `display:none`) `focus()` sessizce hiçbir şey yapmaz; o yüzden görünür
        olan bir yedeğe düşmüyoruz, kapanan kabın kendi tetikleyicisi yeterli. */
  if (!document.body.dataset.okpEsc){ document.body.dataset.okpEsc='1'; document.addEventListener('keydown', function(e){
    if (e.key!=='Escape') return;
    const odak = document.activeElement;
    const icindeMi = function(kapId){ const k=document.getElementById(kapId); return Boolean(k && odak && k.contains(odak)); };
    const geriVer = [];
    if (icindeMi('drawer')) geriVer.push('hambBtn');
    if (icindeMi('pmenu')) geriVer.push('profileBtn');
    if (icindeMi('notifDD')) geriVer.push('bellBtn');
    if (icindeMi('tenantDD')) geriVer.push('tenantBtn');
    cekmeceAcKapa(false);
    /* ⚠️ PALET DE KAPANIYOR: kendi keydown'u var ama odak paletin DIŞINDAYKEN
       (perdeye tıklanmış, sonra Escape) o dinleyiciye hiç ulaşmıyordu. */
    if (document.getElementById('kbar') && document.getElementById('kbar').classList.contains('open')
        && typeof window.paletAcKapa === 'function') window.paletAcKapa(false);
    ['pmenu','notifDD','tenantDD'].forEach(function(id){ const el=document.getElementById(id); if(el) el.classList.remove('open'); });
    const pb2=document.getElementById('profileBtn'); if(pb2) pb2.setAttribute('aria-expanded','false');
    const bl2=document.getElementById('bellBtn'); if(bl2) bl2.setAttribute('aria-expanded','false');
    geriVer.forEach(function(id){ const b=document.getElementById(id); if(b && b.focus) b.focus(); });
  }); }
  /**
   * Ekran (ve istenirse ALT SEKME) değiştir.
   *
   * ⚠️⚠️ `sub` PARAMETRESİ 08-14'TE EKLENDİ, ÖLÇÜLMÜŞ DÖRT KURBAN VARDI.
   *    `ovSwitch` yalnız `data-screen` biliyordu, `data-sub` bilmiyordu; alt
   *    sekme hedefleyen kısayollar hep ekranın İLK sekmesine düşüyordu:
   *      · "İyileştirme geçmişini aç"   → İçerik/Boost yerine İçerik/Fırsatlar
   *      · "Vaka raporu →"        → aynı yere
   *      · "Before/After Sonucu"  → aynı yere
   *      · Rehber "SEO & Entity"  → SEO/Otorite yerine SEO/Teknik
   *    Yani düğme "çalışıyor" görünüyor ama söz verdiği içeriği açmıyordu.
   * ⚠️ Alt sekme geçişi, ekran GÖRÜNÜR olduktan sonra yapılıyor: `hidden`
   *    özniteliği görünmeyen bir kapta da çalışır ama sekme düğmesinin
   *    `active` sınıfı aynı düzende aranıyor, o yüzden sıra korunuyor.
   */
  /* ═══ ALT SEKMELERE SEKME SEMANTIGI (2026-09-20, Jakob's Law turu) ═══
     Ekran ici alt gezinme ("Teknik & Siralama", "Otorite & Erisim" gibi) duz
     <button> idi: klavye kullanicisi icin bunlar bagimsiz dugmeler, ekran
     okuyucu icin de oyle. Oysa AYNI URUNUN Studio ekrani ayni isi dogru
     yapiyordu (role="tablist"/"tab"/"tabpanel" + aria-selected). Yani kalip
     urunun kendi icinde tutarsizdi.

     JAKOB'S LAW: kullanici zamanini baska arayuzlerde geciriyor ve sekme
     denen seyin nasil davrandigini oradan biliyor. Beklenen davranis:
       · yatay/dikey ok tuslariyla sekmeler arasinda gezinme
       · Home/End ile ilk/son sekme
       · yalniz ETKIN sekmenin Tab sirasinda olmasi (roving tabindex)
     Uc davranis da asagida.

     UYARI SEMANTIK KOD ICINDE VERILIYOR, MARKUP'TA DEGIL. Alti ayri subnav
       blogu var; hepsini elle isaretlemek alti kopya kural demek ve yedincisi
       eklendiginde sessizce eksik kalir. Burasi tek yer.
     UYARI `aria-orientation` DIKEY: ray dikey bir kenar cubugu. Yatay yazarsan
       ekran okuyucu sol/sag ok bekler, kullanici yukari/asagi basar.
     UYARI bu yoruma ters tirnak koyma. */
  function sekmeSemantigiKur(kok){
    if (!kok || !kok.querySelectorAll) return;
    kok.querySelectorAll('.vis-layout').forEach(function(duzen, di){
      const ray = duzen.querySelector('.subnav');
      if (!ray || ray.dataset.sekmeKuruldu === '1') return;
      ray.dataset.sekmeKuruldu = '1';
      ray.setAttribute('role', 'tablist');
      ray.setAttribute('aria-orientation', 'vertical');
      duzen.querySelectorAll('.subnav-item[data-sub]').forEach(function(b){
        const sub = b.getAttribute('data-sub');
        const tabId = 'vistab-' + di + '-' + sub;
        const panelId = 'vissub-' + di + '-' + sub;
        b.setAttribute('role', 'tab');
        b.id = tabId;
        b.setAttribute('aria-controls', panelId);
        const aktif = b.classList.contains('active');
        b.setAttribute('aria-selected', aktif ? 'true' : 'false');
        b.tabIndex = aktif ? 0 : -1;
        const panel = duzen.querySelector('.vis-sub[data-sub="' + sub + '"]');
        if (panel){
          panel.id = panelId;
          panel.setAttribute('role', 'tabpanel');
          panel.setAttribute('aria-labelledby', tabId);
          /* Panelin kendisi odaklanabilir: sekmeden sonra Tab'a basan kullanici
             panel icerigine giriyor, sayfanin basina donmuyor. */
          if (!panel.hasAttribute('tabindex')) panel.tabIndex = 0;
        }
      });
    });
  }

  /* Alt sekme gecisinin TEK YERI: hem tiklama hem `ovSwitch` hem klavye
     buradan geciyor. Uc ayri yerde ayni dort satiri yazmak, birinde
     aria guncellemesini unutmak demekti. */
  /* ═══════════ KENAR ÇUBUĞUNDAKİ ALT BAŞLIĞI SENKRONLA ═══════════
     ⚠️⚠️ İKİ YÜZEY, TEK DOĞRU. Alt sekmeler iki yerde birden duruyor: ekranın
        içindeki şerit (`.subnav`, dar ekranda görünür) ve kenar çubuğu
        (`.nav-alt`, masaüstünde görünür). Hangisinden geçilirse geçilsin
        diğeri de güncellenmek zorunda; aksi hâlde kullanıcı telefonda şeritten
        "Sorgular"a geçip pencereyi büyüttüğünde çubuk hâlâ "Motorlar" der.
     ⚠️ DOĞRU KAYNAK EKRANIN KENDİSİ: hangi alt sekmenin açık olduğunu
        `.subnav-item.active` biliyor (ilk açılışta markup'tan, sonra
        `altSekmeyeGec`ten). Çubuk ondan okuyor, ayrı bir değişken tutulmuyor;
        ikinci bir durum ikinci bir bayatlama noktası demek. */
  /* ═══════════ A3 · SAYFA BAŞLIĞI BLOĞU (tasarım referansı) ═══════════
     Referanstaki sıra: kırıntı yolu (soluk, `›` ayraçlı) → büyük başlık +
     yanında durum rozeti → aynı satırın sağ ucunda eylem düğmeleri → altta tek
     satır açıklama. Panelde başlık, açıklama ve eylemler ZATEN vardı; eksik
     olan ilk iki parçaydı.

     ⚠️⚠️ İKİSİ DE MARKUP'A ELLE YAZILMADI, ÇİZİLİYOR. On iki ekranın her
        birine kırıntı yolu yazmak on iki ayrı bakım noktası demekti ve bölüm
        adı değişince biri mutlaka geride kalırdı. Yol, kenar çubuğundaki
        gezinmeden TÜRETİLİYOR: bölüm adı `.nav > a.active` başlığından, alt
        başlık `.nav-alt-item.active` başlığından, site adı `#tnPill`den.
        Yani adların tek kaynağı var.
     ⚠️⚠️ ROZET UYDURMUYOR. Referanstaki "● Active" bir ürün durumu; bizim
        karşılığımız seçili sitenin ÖLÇÜM TAZELİĞİ, çünkü panelin söyleyeceği
        tek dürüst "durum" bu. Üç hâl var ve üçü de gerçek veriden:
          · tarih yok   -> "Henüz ölçülmedi" (nötr)  — uydurma bir tarih değil
          · 48 saatten eski -> "N gün önce ölçüldü" (uyarı)
          · taze        -> "N saat önce ölçüldü" (olumlu)
        Veri gelmediyse rozet HİÇ ÇİZİLMİYOR; boş bir rozet "ölçüm yok"
        demenin sessiz hâli olurdu.
     ⚠️ KIRINTI YOLU GENEL BAKIŞ'TA YOK: orası hiyerarşinin kökü ve kendine
        giden bir yol göstermek bilgi değil gürültü. Referansta da sihirbazda
        kırıntı yok, yerini adım göstergesi alıyor. */
  function taramaRozeti(){
    const at = _panelSonTarama;
    if (at === undefined) return null;          // veri hiç gelmedi: rozet yok
    if (!at) return { sinif: 'no', metin: 'Henüz ölçülmedi' };
    const ms = Date.now() - new Date(at).getTime();
    if (!Number.isFinite(ms) || ms < 0) return null;
    const saat = Math.floor(ms / 3600000);
    if (saat < 1) return { sinif: 'ok', metin: 'Az önce ölçüldü' };
    if (saat < 48) return { sinif: 'ok', metin: saat + ' saat önce ölçüldü' };
    return { sinif: 'warn', metin: Math.floor(saat / 24) + ' gün önce ölçüldü' };
  }

  function sayfaBasligiYaz(ekranAnahtari){
    const r = view();
    const ekran = r.querySelector('.screen[data-screen="' + ekranAnahtari + '"]');
    if (!ekran) return;
    const hero = ekran.querySelector('.hero');
    if (!hero) return;

    /* ─── kırıntı yolu ─── */
    let yol = hero.querySelector('.kirinti');
    const bolum = r.querySelector('.nav > a[data-screen="' + ekranAnahtari + '"]');
    const altAktif = r.querySelector('.nav-alt[data-alt="' + ekranAnahtari + '"] .nav-alt-item.active');
    const siteAdi = (function(){ const t = document.getElementById('tnPill'); const v = t && t.textContent.trim(); return (v && v !== '—') ? v : null; })();
    const parcalar = [];
    if (siteAdi) parcalar.push(siteAdi);
    if (bolum) parcalar.push((bolum.getAttribute('title') || '').trim());
    if (altAktif) parcalar.push((altAktif.getAttribute('title') || '').trim());
    const gorunur = ekranAnahtari !== 'overview' && parcalar.filter(Boolean).length >= 2;
    if (!gorunur){
      if (yol) yol.remove();
    } else {
      if (!yol){
        yol = document.createElement('nav');
        yol.className = 'kirinti';
        yol.setAttribute('aria-label', 'Konum');
        hero.insertBefore(yol, hero.firstChild);
      }
      /* ⚠️ SON PARÇA `aria-current`: ekran okuyucuya "buradasın" diyen şey
         rengin kendisi değil. */
      yol.innerHTML = parcalar.filter(Boolean).map(function(ad, i, dizi){
        const son = i === dizi.length - 1;
        return '<span class="kp"' + (son ? ' aria-current="page"' : '') + '>' + esc(ad) + '</span>'
          + (son ? '' : '<span class="ka" aria-hidden="true">›</span>');
      }).join('');
    }

    /* ─── başlık yanındaki durum rozeti ─── */
    const h1 = hero.querySelector('.greet h1');
    if (!h1) return;
    let rozet = hero.querySelector('.baslik-rozet');
    const d = taramaRozeti();
    if (!d){
      if (rozet) rozet.remove();
      return;
    }
    if (!rozet){
      rozet = document.createElement('span');
      rozet.className = 'badge baslik-rozet';
      h1.insertAdjacentElement('afterend', rozet);
    }
    rozet.className = 'badge ' + d.sinif + ' baslik-rozet';
    rozet.innerHTML = '<span class="pt"></span>' + esc(d.metin);
  }

  /* ═══════════ TELEFONDA ALT SEKME ÇİPİ (4+ sekmeli ekranlarda) ═══════════
     ⚠️⚠️ ÖLÇÜLDÜ: sekiz sekmelik şerit telefonda 146px, yani başlık satırının
        iki katından fazla. Çip 44px; Görünürlük'te ilk veri 295'ten ~193'e
        iniyor.
     ⚠️⚠️ KAYDIRMA DEĞİL ÇEKMECE, ve bu ayrım önemli: 08-29'da yatay kaydırma
        ölçülüp ELENMİŞTİ (sekiz sekmeden ikisi görünüyor, kalanının var
        olduğu belli olmuyordu). Çipte aktif sekmenin ADI her zaman yazılı,
        sayaç kaçının olduğunu söylüyor, ok listeyi vaat ediyor. Hiçbir şey
        görünmez olmuyor; yalnız bir dokunuş uzakta.
     ⚠️ ÜÇ VE ALTI SEKMEDE ÇİP YOK: ızgara zaten tek sıra ve 44px, bir dokunuş
        daha istemek bedava olmazdı. Kapı `data-cok` özniteliğinde; CSS
        çocuk sayısını kendi başına sayamıyor.
     ⚠️ ÇİP HER EKRAN GEÇİŞİNDE YENİDEN YAZILIYOR: ekranlar markup'ta duruyor
        ve alt sekme seçimi ekran başına ayrı. */
  function altSekmeCipiYaz(ekranAnahtari){
    const r = view();
    const ekran = r.querySelector('.screen[data-screen="' + ekranAnahtari + '"]');
    if (!ekran) return;
    const duzen = ekran.querySelector('.vis-layout');
    const serit = duzen && duzen.querySelector('.subnav');
    if (!duzen || !serit) return;
    const sekmeler = Array.prototype.slice.call(serit.querySelectorAll('.subnav-item[data-sub]'));
    duzen.setAttribute('data-cok', sekmeler.length >= 4 ? '1' : '0');
    if (sekmeler.length < 4){
      const eski = duzen.querySelector('.alt-cip');
      if (eski) eski.remove();
      return;
    }
    let cip = duzen.querySelector('.alt-cip');
    if (!cip){
      cip = document.createElement('button');
      cip.type = 'button';
      cip.className = 'alt-cip';
      cip.setAttribute('aria-haspopup', 'dialog');
      duzen.insertBefore(cip, serit);
    }
    const aktif = serit.querySelector('.subnav-item.active[data-sub]');
    const sira = aktif ? sekmeler.indexOf(aktif) + 1 : 1;
    cip.innerHTML = '<span class="ac-ad">' + esc(aktif ? (aktif.textContent || '').trim() : '—') + '</span>'
      + '<span class="ac-sy">' + sira + ' / ' + sekmeler.length + '</span>'
      + '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>';
    cip.setAttribute('aria-label', 'Alt bölüm: ' + (aktif ? (aktif.textContent || '').trim() : ''));
    if (!cip.dataset.wired){
      cip.dataset.wired = '1';
      cip.addEventListener('click', function(){
        const liste = Array.prototype.slice.call(serit.querySelectorAll('.subnav-item[data-sub]'));
        let html = '';
        liste.forEach(function(b){
          const sec = b.classList.contains('active');
          const ik = b.querySelector('.sni') ? b.querySelector('.sni').innerHTML : '';
          html += '<button type="button" class="cek-satir' + (sec ? ' on' : '') + '"'
            + ' data-cek-is="alt-sekme" data-cek-deger="' + esc(b.getAttribute('data-sub')) + '">'
            + (ik ? '<span class="cs-ik">' + ik + '</span>' : '')
            + '<span class="cs-tx">' + esc((b.textContent || '').trim()) + '</span>'
            + (sec ? '<span class="cs-tik"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6"><path d="m5 12 5 5 9-11"/></svg></span>' : '')
            + '</button>';
        });
        window.cekAcKapa.ac('Alt bölümler', html, cip);
      });
    }
  }

  /* ═══════════ M4 · TABLODAN LİSTE SATIRINA (telefon) ═══════════
     Tasarım referansının mobil ekranlarında TABLO YOK; bilgi satır olarak
     duruyor: solda ad + alt satır, sağda değer + alt satır.
     (`gorseller/06-mobil-uclu.png`, "Latest transactions" kartı.)

     ⚠️⚠️ İKİNCİ BİR VERİ YOLU AÇILMIYOR. Yedi tabloyu yazan yedi bağlayıcıya
        dokunulmadı; bu yardımcı var olan `<table>`ı OKUYUP satırları
        üretiyor. Bağlayıcılar tabloyu yeniden yazdığında satırlar da
        yeniden üretilsin diye her tablo bir `MutationObserver` ile
        izleniyor. Alternatif (her bağlayıcıda hem tablo hem satır yazmak)
        yedi ayrı bakım noktası ve yedi ayrı bayatlama ihtimali demekti.
     ⚠️⚠️ HİÇBİR SÜTUN KAYBOLMUYOR. Eşleme: ilk sütun sol üst, son veri
        sütunu sağ üst, sonraki ikisi sol alt ve sağ alt; ARTAN sütunlar
        üçüncü satıra BAŞLIĞIYLA birlikte iniyor. Portföy tablosu yedi
        sütunlu ve üçü üçüncü satırda; sessizce düşen sütun yok.
     ⚠️ EYLEM SÜTUNU AYRI: içinde düğme ya da bağlantı olan son sütun değer
        değil EYLEM; satırın sağ ucuna, kendi yuvasına gidiyor.
     ⚠️ UYDURMA İKON YOK: yuvarlak ikon kutusu ancak ilk hücrede gerçek bir
        görsel (logo/svg) varsa çiziliyor. Referansta ikon var diye boş bir
        daire koymak, veri taşımayan bir öğe koymak olurdu.
     ⚠️ MASAÜSTÜ DEĞİŞMİYOR: tablo duruyor, satır listesi CSS ile yalnız
        telefonda görünüyor. */
  function tabloSatirlari(tablo){
    const basliklar = Array.prototype.slice.call(tablo.querySelectorAll('thead th'))
      .map(function(th){ return (th.textContent || '').trim(); });
    const govde = tablo.querySelector('tbody');
    const ozelSira = govde && govde.id ? MOBIL_SUTUN_SIRASI[govde.id] : null;
    const govdeSatirlari = Array.prototype.slice.call(tablo.querySelectorAll('tbody tr'));
    return govdeSatirlari.map(function(tr){
      const hucreler = Array.prototype.slice.call(tr.children);
      /* Boş-durum satırı (tek hücre, colspan): olduğu gibi aktarılıyor. */
      if (hucreler.length <= 1){
        return '<div class="m-bos">' + (hucreler[0] ? hucreler[0].innerHTML : '') + '</div>';
      }
      let veri = hucreler.slice();
      let eylem = '';
      let eylemTek = false;
      const son = veri[veri.length - 1];
      if (son && son.querySelector('button, a')){
        eylem = son.innerHTML;
        /* ⚠️⚠️ TEK DENETİM SAĞ SÜTUNA, BİRDEN ÇOĞU KENDİ SATIRINA. Portföyde
           eylem hücresinde iki düğme var ("Aç →" + "Sil") ve ikisini satırın
           sağ ucundaki dar sütuna sıkıştırmak site adını kırpıyordu
           (iPhone 17'de ölçüldü). Tek düğmeli satırlarda sütun kazancı
           gerçek: liste yüksekliği 394'ten 237'ye o değişiklikle inmişti. */
        eylemTek = son.querySelectorAll('button, a').length === 1;
        veri = veri.slice(0, -1);
      }
      if (!veri.length) return '';
      /* Sıra = sütun İNDEKSLERİ. Özel sıra varsa o, yoksa genel kural:
         [0, son, 1, 2, 3, ...]. Özel sıradaki kapsam dışı indeksler atılıyor
         (tablo sütunu kaldırılırsa satır bozulmasın). */
      let sira;
      if (ozelSira){
        sira = ozelSira.filter(function(i){ return i === null || (i >= 0 && i < veri.length); });
        /* Sırada adı geçmeyen sütun SESSİZCE DÜŞMESİN: sona ekleniyor. */
        for (let i = 0; i < veri.length; i += 1){ if (sira.indexOf(i) === -1) sira.push(i); }
      } else {
        sira = [0];
        if (veri.length > 1) sira.push(veri.length - 1);
        for (let i = 1; i < veri.length - 1; i += 1) sira.push(i);
      }
      const yuva = function(n){ return sira[n] === null || sira[n] === undefined ? null : veri[sira[n]]; };
      const ilk = yuva(0);
      if (!ilk) return '';
      const gorsel = ilk.querySelector('img, svg');
      const solUst = ilk.innerHTML;
      const sagUst = yuva(1) ? yuva(1).innerHTML : '';
      const solAlt = yuva(2) ? yuva(2).innerHTML : '';
      const sagAlt = yuva(3) ? yuva(3).innerHTML : '';
      const artan = sira.slice(4).map(function(idx){
        if (idx === null || idx === undefined) return '';
        const bas = basliklar[idx] || '';
        const deg = (veri[idx].textContent || '').trim();
        if (!deg || deg === '—') return '';
        /* ⚠️ ETİKET TEKRARI YUTULUYOR. "Yayın" başlığı + "Yayında" değeri
           ekranda "Yayın Yayında" diye çıkıyordu; değer zaten başlığın
           kendisiyle başlıyorsa etiket gereksiz. Başlık değerin İÇİNDE
           geçmiyorsa etiket DURUYOR: etiketsiz bir sayı hangi sütun
           olduğunu söylemez. */
        const tekrar = bas && deg.toLocaleLowerCase('tr').indexOf(bas.toLocaleLowerCase('tr')) === 0;
        return (bas && !tekrar ? esc(bas) + ' ' : '') + deg;
      }).filter(Boolean);
      return '<div class="m-satir' + (eylem && eylemTek ? ' m-satir-eylem' : '') + '">'
        + (gorsel ? '<span class="ms-ik">' + gorsel.outerHTML + '</span>' : '')
        + '<span class="ms-sol"><b>' + solUst + '</b>'
          + (solAlt ? '<span>' + solAlt + '</span>' : '') + '</span>'
        + '<span class="ms-sag"><b>' + sagUst + '</b>'
          + (sagAlt ? '<span>' + sagAlt + '</span>' : '') + '</span>'
        + (artan.length ? '<span class="ms-ek">' + artan.join(' · ') + '</span>' : '')
        + (eylem ? '<span class="ms-eylem">' + eylem + '</span>' : '')
        + '</div>';
    }).join('');
  }

  function tabloyuSatirlaraCevir(kap){
    const tablo = kap.querySelector('table');
    if (!tablo) return;
    let liste = kap.parentElement && kap.parentElement.querySelector(':scope > .m-liste');
    if (!liste){
      liste = document.createElement('div');
      liste.className = 'm-liste';
      kap.parentElement.insertBefore(liste, kap.nextSibling);
      liste.addEventListener('click', function(e){
        const button = e.target && e.target.closest ? e.target.closest('[data-logo-bul]') : null;
        if (!button) return;
        e.stopPropagation();
        if (typeof logoBulAc === 'function') logoBulAc(button.dataset.logoBul, button.dataset.logoAd);
      });
    }
    liste.innerHTML = tabloSatirlari(tablo);
  }

  /* ⚠️ GÖZLEMCİ BİR KEZ: `wireOverview` her ekran çiziminde koşuyor ve
     kabuk yeniden kurulduğunda düğümler yeni, ama aynı turda ikinci bir
     gözlemci bağlamamak için kap işaretleniyor. */
  function tabloListeleriniKur(){
    view().querySelectorAll('.tblwrap').forEach(function(kap){
      tabloyuSatirlaraCevir(kap);
      if (kap.dataset.mliste) return;
      kap.dataset.mliste = '1';
      const govde = kap.querySelector('tbody');
      if (!govde || typeof MutationObserver !== 'function') return;
      new MutationObserver(function(){ tabloyuSatirlaraCevir(kap); })
        .observe(govde, { childList: true, subtree: true, characterData: true });
    });
  }

  function kenarAltSenkron(ekranAnahtari){
    const r = view();
    const ekran = r.querySelector('.screen[data-screen="' + ekranAnahtari + '"]');
    const aktif = ekran && ekran.querySelector('.subnav-item.active[data-sub]');
    const sub = aktif ? aktif.getAttribute('data-sub') : null;
    r.querySelectorAll('.nav-alt[data-alt="' + ekranAnahtari + '"] .nav-alt-item').forEach(function(a){
      const secili = sub !== null && a.getAttribute('data-sub') === sub;
      a.classList.toggle('active', secili);
      if (secili) a.setAttribute('aria-current', 'true');
      else a.removeAttribute('aria-current');
    });
  }

  function altSekmeyeGec(duzen, sub, odakla){
    if (!duzen) return;
    duzen.querySelectorAll('.subnav-item[data-sub]').forEach(function(b){
      const secili = b.getAttribute('data-sub') === sub;
      b.classList.toggle('active', secili);
      if (b.hasAttribute('role')){
        b.setAttribute('aria-selected', secili ? 'true' : 'false');
        b.tabIndex = secili ? 0 : -1;
        if (secili && odakla) b.focus();
      }
    });
    duzen.querySelectorAll('.vis-sub').forEach(function(p){
      p.hidden = (p.getAttribute('data-sub') !== sub);
    });
    /* ⚠️ Çubuk da takip ediyor: gerekçe `kenarAltSenkron` tanımında. */
    const sahipEkran = duzen.closest('.screen[data-screen]');
    if (sahipEkran){
      const ad = sahipEkran.getAttribute('data-screen');
      kenarAltSenkron(ad);
      altSekmeCipiYaz(ad);
      /* Kırıntı yolunun son parçası alt başlık: sekme değişince yol da
         değişmeli, yoksa "Motorlar"dayken yol "Sorgular" der. */
      sayfaBasligiYaz(ad);
    }
  }

  function ovSwitch(key, sub){
    /* ⚠️⚠️ DERİN BAĞLANTI KAPISI. Nav'dan bağlantı silmek TEK BAŞINA yetmiyor:
       ekran içi "→" kısayolları, `pendingPanelScreen` üzerinden gelen adres
       yolu (`/dashboard` üstündeki derin bağlantılar) ve tarayıcı geçmişi aynı
       ekrana götürebiliyor. FREE hesapta kilitli bir ekran istenirse Genel
       Bakış'a düşülüyor.
       ⚠️⚠️ BU YORUM "sunucu kapısının yerine geçmiyor, onu TAMAMLIYOR" diyordu
          ve o cümle YANLIŞTI (2026-09-07, yerelde ölçüldü). Bu dört ekranın
          uçlarında (`routes/agents.js`, `routes/skills.js`,
          `routes/strategy.js`) plan kapısı YOK: yalnız `authenticate` +
          hız sınırı + rol/kiracı kontrolü var. Doğrulanmış bir FREE hesapla
          ölçüldü, beş ucun beşi de 200 döndü (`/agents/ozet`,
          `/agents/cuzdan`, `/agents/performans`, `/skills`,
          `/strategy/:id/graf`). Yani buradaki gizleme ŞU AN TEK kapı ve
          kozmetik: adresi bilen bir FREE hesap veriye erişiyor.
          Kapının sunucuya taşınması PAKET kararı (hangi bayrak, hangi paket)
          ve kullanıcıya ayrıca soruldu; yorum o karar verilene kadar
          gerçeği söylüyor. Buradaki işin kendisi değişmedi: kullanıcıyı boş
          bir ekranda bırakmamak. */
    if (gizliEkranlar().indexOf(key) !== -1){
      key = 'overview'; sub = null;
    }
    const r=view();
    let found=false;
    r.querySelectorAll('.screen').forEach(function(s){ const m=s.getAttribute('data-screen')===key; if(m) found=true; s.style.display=m?'':'none'; });
    if(!found){ r.querySelectorAll('.screen').forEach(function(s){ s.style.display=(s.getAttribute('data-screen')==='soon')?'':'none'; }); }
    /* ⚠️⚠️ ÜST ŞERİDİN AKTİF SEKMESİ DE GÖRÜNTÜYE GETİRİLİYOR (09-06). Şerit
       11 sekmeyle 1280px altında kaydırılabilir oldu (gerekçe ve ölçüm nav
       markup'ının başında). Kaydırma yapılmazsa derin bağlantıyla ya da
       çekmeceden açılan bir ekranın sekmesi görüntünün dışında kalır ve şerit
       nerede olduğunu söylemek yerine YANLIŞ söyler.
       ⚠️ Şerit sığıyorsa (masaüstü) fonksiyon hiçbir şey yapmıyor: içeriden
          `scrollWidth <= clientWidth` kapısı var. */
    /* ⚠️⚠️ ALT EKRANLAR ÜST MENÜDE EBEVEYNİNİ AKTİF GÖSTERİYOR (09-06).
       Komuta, Strateji, Dağıtım ve Sohbet menüde TEK giris ("Komuta") olarak
       duruyor; aralarındaki geçiş ekran içindeki şeritten yapılıyor. Bu eşleme
       olmadan Strateji'deyken menüde HİÇBİR sekme aktif olmuyor ve şerit
       "neredesin" sorusunu cevaplamak yerine cevapsız bırakıyor. Aynı dosyada
       birkaç satır yukarıda yazan kural: şerit yanlış söylemektense doğru
       söylemeli. */
    const ustEkran = { strateji: 'komuta', dagitim: 'komuta', sohbet: 'komuta' };
    const navKey = ustEkran[key] || key;
    let navAktif = null;
    /* ⚠️⚠️ `.nav > a` DOĞRUDAN ÇOCUK, `.nav a` DEĞİL (10-04). Kenar çubuğuna
       alt başlıklar eklendi (`.nav-alt` içindeki `.nav-alt-item`) ve onlar da
       `data-screen` taşıyor; eski seçici hepsini "aktif" yapıyordu, yani
       AI Görünürlük açıkken sekiz alt başlığın SEKİZİ de vurgulu çıkıyordu.
       Alt başlıkların vurgusu `kenarAltSenkron` içinde, `data-sub` ile. */
    r.querySelectorAll('.nav > a[data-screen]').forEach(function(a){
      const secili = a.getAttribute('data-screen')===navKey;
      a.classList.toggle('active', secili);
      if (secili) navAktif = a;
    });
    /* ⚠️ ALT BAŞLIKLAR AKORDİYON: yalnız açık bölümünki görünüyor. Hepsi birden
       açık olsaydı çubuk 8 + 18 = 26 satır olur ve kısa bir ekranda dip bloğu
       (güvenlik kutusu + kullanıcı kartı) görüntünün dışına çıkardı. */
    r.querySelectorAll('.nav .nav-alt').forEach(function(b){
      b.hidden = b.getAttribute('data-alt') !== navKey;
    });
    tabbarAktifiGoster(navAktif, '.nav');
    r.querySelectorAll('.drawer a[data-screen]').forEach(function(a){ a.classList.toggle('active', a.getAttribute('data-screen')===navKey); });
    /* ⚠️ ALT ÇUBUK DA SENKRONLANIYOR (08-29). Yalnız markup'a `active` yazmak
       yetmez: kullanıcı çekmeceden "Rakipler"e geçtiğinde alt çubuk hâlâ
       "Genel"i vurgulu gösterir ve nerede olduğunu YANLIŞ söyler.
       ⚠️ `aria-current` da veriliyor: renk tek başına ekran okuyucuya bir şey
          anlatmıyor. */
    let tabbarAktif = null;
    r.querySelectorAll('.tabbar a[data-screen]').forEach(function(a){
      /* Alt çubuk da ebeveyni gösteriyor: telefonda Strateji'deyken hiçbir
         sekmenin yanmaması, çubuğun asıl işini (neredesin) yapmaması demek. */
      const secili = a.getAttribute('data-screen')===navKey;
      a.classList.toggle('active', secili);
      if (secili){ a.setAttribute('aria-current','page'); tabbarAktif = a; }
      else a.removeAttribute('aria-current');
    });
    tabbarAktifiGoster(tabbarAktif);
    /* ⚠️⚠️ OTONOM ŞERİDİN AKTİF SEKMESİ DE GÖRÜNTÜYE GETİRİLİYOR (09-07).
       Şerit 390px'te kaydırılabilir (ölçüldü: içerik 401px, görünen 271px) ve
       hiç kaydırılmadığı için Sohbet'te aktif sekme 365-477 aralığında, yani
       EKRANIN TAMAMEN DIŞINDA kalıyordu; Dağıtım'da yarısı kesiliyordu.
       Telefonda kullanıcı hangi bölümde olduğunu göremiyordu.
       ⚠️ Aynı yardımcı üst şerit ve alt çubuk için de kullanılıyor; ikinci bir
          kaydırma mantığı yazılmadı. Şerit sığıyorsa (masaüstü) fonksiyon
          içindeki `scrollWidth <= clientWidth` kapısı zaten hiçbir şey yapmıyor. */
    const otoAktif = r.querySelector('.screen[data-screen="' + key + '"] .oto-serit .oto-sekme.active');
    if (otoAktif) tabbarAktifiGoster(otoAktif, '.oto-serit');
    /* ⚠️ SİTE SEÇİCİ İÇİN BURADA İŞ YOK (09-01). "Yalnız Genel Bakış'ta
       görünsün" isteği önce burada `hidden` ile çözülmüştü; seçici sonra
       Genel Bakış'ın KENDİ markup'ına taşındı, yani başka ekranlarda zaten
       çizilmiyor. Yapısal ayrım, koşullu ayrımdan güvenli: unutulacak bir
       satır kalmıyor. */
    /* ⚠️ STUDIO VERISI EKRAN ACILINCA YUKLENIYOR, PANEL ACILISINDA DEGIL.
       Genel Bakis her acilista beklerken Studio'nun dokuman listesini ve
       analiz ozetini de cekmek, o ekrani hic kullanmayan musteride her
       oturumda iki gereksiz istek demekti. `wireStudio` kendi bos/hata
       durumlarini yonetiyor (panel/08-studio.js). */
    if (key === 'studio' && found && typeof wireStudio === 'function'){
      wireStudio(selectedTenantId);
    }
    /* ⚠️⚠️ RAKİP SEO KIYASI DA EKRAN AÇILINCA, Studio ile aynı gerekçe.
       O uç rakip ana sayfalarını CANLI indiriyor (tenant + en fazla 8 rakip,
       her biri ayrı HTTP) ve önbelleği yok. `bindSeo` ile birlikte koşarken
       panele her giriş 2-9 dış istek üretiyordu — SEO ekranı hiç açılmasa,
       hatta plan yüzünden gizli olsa bile (`gizliEkranlar()` yalnız nav
       bağlantısını siliyor, markup duruyor). */
    if (key === 'seo' && found && typeof bindRakipSeo === 'function'){
      bindRakipSeo(view(), selectedTenantId).catch(function(err){ console.error('[panel] rakip SEO yükleme hatası', err); });
    }
    /* ⚠️⚠️ KOMUTA VERİSİ EKRAN AÇILINCA YÜKLENİYOR, Studio/SEO ile AYNI
       gerekçe: panel açılışında çekmek, o ekranı hiç kullanmayan müşteride
       her oturumda gereksiz bir istek demek.
       ⚠️⚠️ BU SATIR OLMADAN EKRAN SONSUZA KADAR "Yükleniyor…" GÖSTERİR ve
          yüklendiği hâlde boş görünür. Kusur canlıya çıkan pakette yakalandı:
          `komutaYukle` yalnız tanımlanıp onay/ret sonrası çağrılıyordu, açılış
          yolu HİÇ yoktu. Ders: "kod bundle'da var" ile "kod çağrılıyor" ayrı
          sorular; ikincisi ancak çağrı zincirini izleyerek görülüyor. */
    if (key === 'komuta' && found && typeof komutaYukle === 'function'){
      komutaYukle(selectedTenantId);
    }
    /* ⚠️⚠️ RAPOR DA EKRAN AÇILINCA YÜKLENİYOR, kardeşleriyle aynı gerekçe:
       `/api/audit` müşterinin sitesini CANLI indiriyor. Panel açılışında
       çekmek, raporu hiç açmayan her kullanıcı için bir sayfa çekimi demekti.
       ⚠️⚠️ İKİNCİ AÇILIŞTA YENİDEN İSTEK YOK: sonuç bellekte (`raporSonVeri`).
          Uç IP başına dakikada 20 ile sınırlı ve sekme değiştirmek o kotayı
          yakacak bir sebep değil. Tazelemeyi kullanıcı site değiştirerek ya da
          sayfayı yenileyerek yapıyor.
       ⚠️ ADRES SEÇİLİ SİTEDEN: rapor "şu an baktığın site" hakkında. Site
          seçici değişince bellekteki rapor da düşürülüyor, yoksa ekran başka
          bir sitenin raporunu gösterir. */
    if (key === 'rapor' && found && typeof raporEkraniAcildi === 'function'){
      raporEkraniAcildi();
    }
    /* Strateji grafiği de ekran açılınca yükleniyor (aynı gerekçe) ve
       SEÇİLİ SİTEYE bağlı: hafıza kiracı başına. */
    /* ⚠️ EKRAN AÇILIŞINDA YÜKLENİYOR. Bu depoda daha önce iki kez yaşandı:
       yükleyici tanımlı ama hiçbir yerden çağrılmıyor, ekran boş açılıyordu. */
    if (key === 'dagitim' && found && typeof dagitimYukle === 'function'){
      dagitimYukle(selectedTenantId);
    }
    if (key === 'strateji' && found && typeof stratejiYukle === 'function'){
      stratejiYukle(selectedTenantId);
    }
    /* ⚠️⚠️ SOHBET DE EKRAN AÇILINCA YÜKLENİYOR ve bu satır olmadan ekran
       sonsuza kadar "Yükleniyor…" gösterir. Aynı kusur `komutaYukle` ile bir
       kez CANLIYA çıktı: yükleyici tanımlıydı ama açılış yolu hiç yoktu.
       ⚠️ Yalnız KONU LİSTESİ çekiliyor; soru kendiliğinden sorulmuyor. Ekran
          açılışında bir soru göndermek, kullanıcının istemediği bir okumayı
          tetiklemek olurdu. */
    if (key === 'sohbet' && found && typeof sohbetYukle === 'function'){
      sohbetYukle(selectedTenantId);
    }
    if (sub && found){
      const ekran = r.querySelector('.screen[data-screen="'+key+'"]');
      const dugme = ekran && ekran.querySelector('.subnav-item[data-sub="'+sub+'"]');
      const duzen = dugme && dugme.closest('.vis-layout');
      if (duzen) altSekmeyeGec(duzen, sub);
    }
    /* ⚠️ `sub` VERİLMESE DE KOŞUYOR: ekran değiştirmek alt başlık bloğunu
       görünür yapıyor ve o blok bir önceki ziyaretten kalma vurguyu taşıyor
       olabilir. `altSekmeyeGec` yalnız `sub` verildiğinde çağrılıyor, yani
       tek başına yetmez. */
    _acikEkran = found ? key : 'soon';
    /* ⚠️ AÇIK EKRANIN ADI KÖKTE: telefondaki birincil eylem düğmesi yalnız
       Genel Bakış'ta görünüyor ve kapı CSS'te. JS'te ekran ekran göstermek
       yerine tek öznitelik yazmak, yeni bir ekran eklendiğinde unutulacak bir
       satır bırakmıyor. */
    const kok = r.querySelector('.okp');
    if (kok) kok.setAttribute('data-ekran', _acikEkran);
    kenarAltSenkron(navKey);
    /* Çip açık ekranın kendi dönem seçicisinden okuyor; ekran değişince
       yeniden yazılmak zorunda. */
    if (typeof window.mbDonemYaz === 'function') window.mbDonemYaz();
    altSekmeCipiYaz(navKey);
    if (typeof window.tbDahaYaz === 'function') window.tbDahaYaz();
    /* ⚠️ KENAR ALT SENKRONUNDAN SONRA: kırıntı yolunun son parçası aktif alt
       başlıktan okunuyor, yani o vurgu önce yerine oturmak zorunda. */
    sayfaBasligiYaz(key);
    window.scrollTo(0,0);
  }
  // Event delegation: dinamik (bind sonrası) eklenen [data-screen] linkleri de çalışsın
  // (portföy "Aç →", "Tümü →", kart-içi "seeall" vb. bind'lerden sonra oluşuyor).
  // view() kalıcı → delegation'ı bir kez bağla (renderOverview tekrar çalışırsa çift bağlama olmasın).
  const _v = view();
  /* Semantik her cizimde yeniden kuruluyor: ekranlar sonradan basiliyor ve
     yeni bir subnav geldiginde isaretsiz kalmasin. Kurucu kendi bayragiyla
     ayni rayi iki kez islemiyor. */
  sekmeSemantigiKur(_v);
  if (!_v.dataset.ovDelegated){
    _v.dataset.ovDelegated = '1';
    /* ——— SEKME KLAVYESI (2026-09-20) ———
       Ok tuslari, Home ve End. Delegasyon: raylar sonradan basiliyor.
       UYARI `preventDefault` SART: yukari/asagi ok tusu aksi halde sayfayi
       kaydiriyor ve sekme degisirken ekran ziplyor. */
    _v.addEventListener('keydown', function(e){
      if (!e.target.closest) return;
      const sekme = e.target.closest('.subnav-item[role="tab"]');
      if (!sekme || !_v.contains(sekme)) return;
      const duzen = sekme.closest('.vis-layout');
      if (!duzen) return;
      const sekmeler = [].slice.call(duzen.querySelectorAll('.subnav-item[role="tab"]'));
      const i = sekmeler.indexOf(sekme);
      if (i < 0) return;
      let hedef = -1;
      if (e.key === 'ArrowDown' || e.key === 'ArrowRight') hedef = (i + 1) % sekmeler.length;
      else if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') hedef = (i - 1 + sekmeler.length) % sekmeler.length;
      else if (e.key === 'Home') hedef = 0;
      else if (e.key === 'End') hedef = sekmeler.length - 1;
      if (hedef < 0) return;
      e.preventDefault();
      altSekmeyeGec(duzen, sekmeler[hedef].getAttribute('data-sub'), true);
    });
    _v.addEventListener('click', function(e){
      if (!e.target.closest) return;
      // ekran-içi alt-sekme geçişi (data-sub: visibility/seo/content/settings subnav)
      const subItem = e.target.closest('.subnav-item[data-sub]');
      if (subItem && _v.contains(subItem)){
        const sub = subItem.getAttribute('data-sub');
        const layout = subItem.closest('.vis-layout');
        if (layout) altSekmeyeGec(layout, sub);
        return;
      }
      // setup yayın-kanalı seçimi (.chan-card → .sel)
      const chan = e.target.closest('.chan-card');
      if (chan && _v.contains(chan)){
        const wrap = chan.closest('.chan');
        if (wrap) wrap.querySelectorAll('.chan-card').forEach(function(c){ c.classList.toggle('sel', c===chan); });
        return;
      }
      /* ⚠️⚠️ SATIR SEVİYESİNDE TENANT AÇMA (08-14). Portföydeki "Aç →" yalnız
         ekran değiştiriyordu; iki siteli hesapta B satırı A'nın verisini
         açıyordu. Burada önce aktif tenant değiştiriliyor, sonra tam tur
         koşuyor (skor halkası, KPI'lar, tüm ekranlar o tenant'a geçsin diye).
         ⚠️ `data-screen` kontrolünden ÖNCE: aynı düğme ekranı da değiştiriyor,
            iki dal birbirini yemesin. */
      const tAc = e.target.closest('[data-tenant-ac]');
      if (tAc && _v.contains(tAc)){
        e.preventDefault();
        const yeni = tAc.getAttribute('data-tenant-ac');
        if (yeni && yeni !== selectedTenantId){ selectedTenantId = yeni; wireOverviewData(); /* ⚠️ Studio, wireOverviewData'nin yeniden bagladigi ekranlar arasinda DEGIL; ayrica haber vermek sart (08-17). Cagri wireOverviewData'DAN SONRA: `selectedTenantId = yeni; wireOverviewData()` bitisikligini bir nobetci kilitliyor (test/panel-olu-kontroller.test.js). */ if (typeof studioTenantDegisti === 'function') studioTenantDegisti(yeni); /* ⚠️ Rakip SEO tablosu da `ovSwitch` disinda tazelenmiyor; gerekce rakipSeoTenantDegisti tanimindadir. */ if (typeof rakipSeoTenantDegisti === 'function') rakipSeoTenantDegisti(yeni); }
        ovSwitch('overview');
        return;
      }
      // ekran geçişi (data-screen) — yalnız nav LİNKLERİ; .screen section container'larını dışla
      // (aksi halde bir ekranın içindeki HER tıklama ovSwitch+preventDefault tetikler → bozulur)
      const el = e.target.closest('[data-screen]');
      if (!el || el.classList.contains('screen') || !_v.contains(el)) return;
      e.preventDefault(); ovSwitch(el.getAttribute('data-screen'), el.getAttribute('data-sub'));
      var pmx=document.getElementById('pmenu'); if(pmx) pmx.classList.remove('open');
      cekmeceAcKapa(false);
    });
  }
  view().querySelectorAll('[data-seg]').forEach(function(seg){
    seg.querySelectorAll('button').forEach(function(b, idx){ b.addEventListener('click', function(){ seg.querySelectorAll('button').forEach(function(x){ x.classList.remove('on'); }); b.classList.add('on'); if (seg.id==='visSeg'){ setVisPeriod([1,7,30][idx] || 7); } else if (seg.id==='ovSeg'){ loadKpis(_lastTid, [7,30][idx] || 7); } }); });
  });
  // deep-link: doğrudan /profil /billing vb. URL ile gelindiyse ilgili ekrana geç (route() ayarlar)
  if (pendingPanelScreen){ ovSwitch(pendingPanelScreen); pendingPanelScreen = null; }
}

/* ——— ÖLÇÜM VAR MI? ÜÇ YÜZEYİN ORTAK KAPISI ———
   ⚠️⚠️ ÖLÇÜLMÜŞ SINIF (08-14 denetimi): "hiç ölçüm yok" hâli `Number(x)||0`
      ile SIFIRA düşürülüp ekrana "%0" diye basılıyordu. Hiç taranmamış
      kullanıcıya "görünürlüğün %0" demek, ölçülmüş bir düşüşü ilan etmekle
      aynı şey; markup'tan sildiğimiz sahte veriyi JS'e taşımak olurdu.
   ⚠️ SUNUCU SÖZLEŞMESİ: ölçüm yoksa alan gerçekten null geliyor
      (insightsController → clientScore = latestMetric?.score ?? null;
      dashboardController → score: latest?.score ?? null). Yani "sayı mı"
      kontrolü ölçümün var/yok testidir.
   ⚠️⚠️ NEDEN ORTAK YARDIMCI: ilk düzeltmede yalnız bindVisibility kapatılmıştı
      ve sınıf açık kaldı, Rakipler ekranı ile Genel Bakış halkası aynı "%0"ı
      basmaya devam etti. Dört yüzey de (Genel Bakış halkası + SoV kartı,
      tenant seçicisi, Görünürlük, Rakipler) buradan geçiyor ki biri düzelip
      diğeri yalan söylemesin. */
function olculduMu(ins){ return Boolean(ins) && typeof ins.clientScore === 'number'; }
/** Sayıysa yüzde metni, değilse tire. Ölçülmemiş bir skoru ASLA 0 yapmaz. */
function yuzdeYazi(v){ return (typeof v === 'number' && Number.isFinite(v)) ? '%' + Math.round(v) : '—'; }

/* ——— RAKİBİN AI SKORU: ÖLÇÜLDÜ MÜ, ÖLÇÜLECEK Mİ, HİÇ ÖLÇÜLMEYECEK Mİ ———
   KRİTİK: AYNI SINIFIN ALTINCISI (08-15 denetimi, ölçüldü). SEO paketinde rakip
      anılma taraması HİÇ koşmuyor: işlemci kapısı competitorId taşıyan işi
      ATLANDI ile döndürüyor, Competitor satırı PENDING kalıyor ve sunucu
      rakipleri score:null ile gönderiyor. Panel bunu Number(c.score)||0 ile
      sıfıra çeviriyordu; sonuç, hiç yapılmamış bir ölçüme dayanarak ekranda
      "%0" ve yeşil "42 geride" / "+42 önde" rozetleri. Ölçülmemiş rakibi
      ölçülmüş sıfır gibi göstermek, uydurma veri basmakla aynı şey.
   UYARI: SÖZLEŞME (controllers/insightsController.js):
        measurementScope = { runsPerQuery, planRunsPerQuery, narrowedByPlan,
                             competitorAiMeasured }
      Alan yoksa (eski sunucu) paket limitine düşülüyor: limits.rakipAiOlcumu.
      İkisi de yoksa null döner ve HİÇBİR HÜKÜM KURULMAZ, bu dosyanın kuralı.
   UYARI: SIRA: önce insights, sonra paket limiti. Insights TENANT bazında doğru
      cevabı biliyor (ADMIN/pilot tenant'ın workspace'i yok, orada ölçüm açık).
   @returns true (ölçülüyor) | false (ölçülmüyor) | null (bilinmiyor) */
function rakipAiOlculuyorMu(ins){
  const kapsam = ins && ins.measurementScope;
  if (kapsam && typeof kapsam.competitorAiMeasured === 'boolean') return kapsam.competitorAiMeasured;
  return panelOzellikAcik('rakipAiOlcumu');
}
/** Rakibin ÖLÇÜLMÜŞ skoru; ölçülmemişse null. Number(x)||0 tuzağının kapısı. */
function rakipSkoru(c){
  const v = c && c.score;
  return (typeof v === 'number' && Number.isFinite(v)) ? v : null;
}
/** Yalnız skoru ölçülmüş rakipler: yüzde ve çubuk sadece bunlar için çizilir. */
function olculenRakipler(ins){
  const liste = (ins && Array.isArray(ins.competitors)) ? ins.competitors : [];
  return liste.filter(function(c){ return rakipSkoru(c) !== null; });
}
/* ——— RAKİP ORTALAMASI VE FARKI: İKİ TARAF DA ÖLÇÜLDÜYSE ———
   KRİTİK: SUNUCUNUN SAYISINA KÖRÜ KÖRÜNE GÜVENMİYORUZ. insightsController rakip
      ortalamasını "hiç taranmış rakip yoksa 0" diye kuruyordu ve clientGap onun
      üstünden hesaplanıyordu: 42 - 0 = +42. Yani hem SEO paketinde (ölçüm
      kapalı) hem de taraması henüz bitmemiş AI paketinde ekranda "+42 önde"
      çıkıyordu. Sunucu tarafı ayrıca düzeltiliyor; panel de kendi başına
      dayanıklı olsun diye ortalama ÖLÇÜLMÜŞ rakip listesinden doğrulanıyor.
   UYARI: Ölçülmüş 0 ile ölçülmemiş AYRI: tipe bakılıyor, truthy'ye değil. */
function rakipOrtalamasiVar(ins){
  return rakipAiOlculuyorMu(ins) !== false && olculenRakipler(ins).length > 0;
}
/** Ekrana basılabilir rakip ortalaması; ölçüm yoksa null. */
function rakipOrtalamasi(ins){
  if (!rakipOrtalamasiVar(ins)) return null;
  const v = ins && ins.avgCompetitorScore;
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  // Sunucu alanı vermediyse ölçülmüş rakiplerden türetiliyor (uydurma yok).
  const skorlar = olculenRakipler(ins).map(rakipSkoru);
  return skorlar.length ? skorlar.reduce(function(a,b){ return a+b; }, 0) / skorlar.length : null;
}
/** Ekrana basılabilir rakip farkı (puan); iki taraftan biri ölçülmemişse null. */
function rakipFarki(ins){
  if (!olculduMu(ins) || !rakipOrtalamasiVar(ins)) return null;
  const ort = rakipOrtalamasi(ins);
  if (ort === null) return null;
  return (typeof ins.clientGap === 'number' && Number.isFinite(ins.clientGap))
    ? Math.round(ins.clientGap)
    : Math.round(ins.clientScore - ort);
}
/* Farkın basılamadığı hâlde rozetin ne diyeceği. Rozet ESKİ DEĞERDE
   BIRAKILMIYOR: wireOverviewData tenant değişiminde yeniden koşuyor ama markup
   yeniden çizilmiyor, yani A sitesinin farkı B sitesinin kartında kalıyordu. */
function rakipFarkRozetiniNotrle(el, ins){
  if (!el) return;
  el.className = 'badge';
  /* UYARI: Renk gerekçesi comp-card rozetiyle aynı: --sub üstüne --inset tarayıcıda
     4,47 ölçtü (AA eşiği 4,5). Kart zemininde aynı metin 4,83 ölçüyor. */
  el.setAttribute('style', 'color:var(--sub);background:transparent;border:1px solid var(--rule)');
  /* KRİTİK: VERİ YOKLUĞU ≠ HÜKÜM. `ins` hiç yoksa (insights ucu patladı ya da
     kullanıcının sitesi yok) rozet SEBEP YAZMIYOR, nötr tire kalıyor: tarayıcıda
     ölçüldü, uç 500 verirken kartın gövdesi "Görünürlük verileri alınamadı."
     derken rozet "kıyas için ölçüm gerekiyor" diyordu, yani arıza ölçüm durumu
     gibi sunuluyordu (düzelttiğimiz sınıfın küçük kardeşi). */
  el.textContent = !ins ? '—'
    : (rakipAiOlculuyorMu(ins) === false ? 'rakip ölçümü kapalı' : 'kıyas için ölçüm gerekiyor');
}
/* Pazar Payı kartlarının boş-durum cümlesi (iki ekran da aynı kaynaktan).
   UYARI: SEBEP CÜMLESİ TEK YERDE: paketin gerçeğini `rakipKapsamCumlesi` anlatıyor,
      burada yalnız kartın NEDEN boş olduğu yazıyor. İkisi ayrı yazılsaydı aynı
      olay iki farklı cümleyle anlatılırdı (bu dosyada üç kez oldu).
   UYARI: "İlk taramadan sonra görünür" cümlesi ölçüm KAPALIYKEN yalan olur: o
      tarama hiç koşmayacak. */
function rakipSovBosCumlesi(ins, olcum){
  const kapsam = rakipKapsamCumlesi();
  const rakipVar = ((ins && Array.isArray(ins.competitors)) ? ins.competitors.length : 0) > 0;
  const bas = (rakipAiOlculuyorMu(ins) === false && rakipVar)
    ? 'Pazar payı kıyası çizilmedi.'
    : (olcum ? 'Henüz taranmış rakip yok.' : 'Karşılaştırma ilk tam taramadan sonra görünür.');
  return kapsam ? bas + ' ' + kapsam : bas;
}

/* ——— EKRAN-BAĞIMSIZ BANT ŞERİDİ ———
   ⚠️⚠️ ÖLÇÜLMÜŞ KUSUR (08-14, üçüncü tur): üç bandın üçü de (#insErr,
      #bindErr, #kurulumBandi) #fullView içine çiziliyordu, o da yalnız
      section[data-screen=overview] altında. Kullanıcı Görünürlük/Rakipler/SEO
      ekranına geçtiğinde ekranda HİÇBİR arıza işareti kalmıyordu: insights
      ucu patlamış ÖLÇÜLMÜŞ bir tenant "hiç taranmamış" gibi görünüyordu.
   ⚠️ Şerit #screens'in ilk çocuğu ve `.screen` DEĞİL, yani ovSwitch'in
      display kapatması ona düşmüyor; hangi ekran açıksa onun üstünde duruyor.
   ⚠️ Ölçüler `.greet` ile birebir (max-width var(--maxw) + padding 0 26px);
      başka bir hizaya koymak bandı hero'dan kaydırırdı. */
function bantSeridi(root){
  const scr = root.querySelector('#screens');
  if (!scr) return null;
  let s = scr.querySelector('#panelBantlari');
  if (!s){
    /* ⚠️ DİKEY BOŞLUK ŞERİTTE DEĞİL, BANTLARDA (margin-top:16px). Şeride
       padding vermek, bantlar kaldırıldıktan sonra (prolog temizliği ya da
       kullanıcının "Kapat"ı) hero'nun üstünde KALICI 16px'lik boş bir bant
       bırakıyordu; şerit DOM'da kalıyor çünkü sonraki tur onu yeniden
       kullanıyor. Boş flex kabın yüksekliği bu hâliyle 0. */
    scr.insertAdjacentHTML('afterbegin',
      '<div id="panelBantlari" style="max-width:var(--maxw);margin:0 auto;padding:0 26px;display:flex;flex-direction:column"></div>');
    s = scr.querySelector('#panelBantlari');
  }
  return s;
}

/* Bağlayıcı anahtarı → kullanıcının gördüğü ekran adı.
   ⚠️ Band eskiden ham anahtarları basıyordu (billing, seo, engineMotors,
      panelActions); müşteriye gösterilecek bir dil değil. */
const BAGLAYICI_EKRAN_ADI = {
  account: 'Profil ve Ayarlar', billing: 'Faturalandırma', engineMotors: 'Motor kırılımı',
  visibility: 'AI Görünürlük', actions: 'Aksiyonlar', competitors: 'Rakipler',
  portfolio: 'Portföy', seo: 'SEO', content: 'İçerik', setup: 'Kurulum',
  admin: 'Yönetim', panelActions: 'Panel aksiyonları', aiTrafik: 'AI trafiği',
  islemler: 'Son işlemler',
};

/* ——— "Bazı bölümler yüklenemedi" bandı ———
   ⚠️ Tek yerde: hem tenant'lı hem boş dal aynı bandı kullanıyor, üstelik geç
      gelen async reddetmelerde metni GÜNCELLİYOR (yeniden basmıyor). Eskiden
      band yalnız senkron `throw`larda ve yalnız `#fullView` içinde çıkıyordu;
      boş durumda hiç çıkmıyordu.
   ⚠️⚠️ ARTIK ŞERİTTE: #fullView içindeyken band yalnız Genel Bakış'ta
      görünüyordu, oysa adını söylediği ekranlar (SEO, Faturalandırma…)
      başkaydı; kullanıcı o ekranlara geçince arıza işareti kayboluyordu.
   ⚠️ BAYAT BAND: bu yardımcı mevcut bandı yalnız GÜNCELLİYOR, kaldırmıyor.
      Temizlik wireOverviewData prologunda (tam başarılı bir turdan sonra
      band ekranda kalmasın). */
function bindBandiBas(root, byId, adlar){
  /* ⚠️⚠️ PANEL KABUĞU YOKSA HİÇ BASMA (08-14 denetim bulgusu). `_bindHata`
     yalnız TUR neslini doğruluyor; kullanıcı panelden ÇIKARSA (çıkış yap,
     oturum düşmesi, `/login`e gitme) nesil artmıyor ve geç gelen bir bağlayıcı
     reddetmesi bandı basmaya devam ediyordu. Kap zincirinin sonu
     `root.querySelector('main')` ve auth kabuğunda `<main class="auth-form">`
     VAR: yani "Bazı bölümler yüklenemedi" bandı GİRİŞ EKRANINA çizilebiliyordu.
     `#screens` yalnız panel kabuğunda var, tek kapı o. */
  if (!root || !root.querySelector('#screens')) return;
  const ekranAdlari = (Array.isArray(adlar) ? adlar : []).map(function(a){ return BAGLAYICI_EKRAN_ADI[a] || a; });
  const metin = '<b style="color:var(--ink)">Bazı bölümler yüklenemedi.</b> '
    + esc(ekranAdlari.join(', ')) + '. Panelin geri kalanı çalışıyor; "Tekrar dene" ile yeniden yükleyebilirsin. Sorun sürerse bize yaz.';
  const mevcut = byId('bindErr');
  if (mevcut){ const sp = mevcut.querySelector('span'); if (sp) sp.innerHTML = metin; return; }
  const gorunur = (el) => el && el.style.display !== 'none' && !el.hidden;
  const kap = bantSeridi(root)
    || (gorunur(byId('fullView')) && byId('fullView'))
    || (gorunur(byId('emptyView')) && byId('emptyView'))
    || root.querySelector('.screen[data-screen="overview"] main')
    || root.querySelector('main');
  if (!kap) return;
  kap.insertAdjacentHTML('beforeend',
    '<div id="bindErr" class="card" style="grid-column:1/-1; display:flex; align-items:center; justify-content:space-between; gap:12px; padding:14px 18px; margin-top:16px">'
    + '<span style="font-size:13px; color:var(--sub)">' + metin + '</span>'
    + '<button class="btn btn-ink" id="bindRetry" style="flex:none">Tekrar dene</button></div>');
  /* ⚠️⚠️ "TEKRAR DENE" ARTIK KISILIYOR (08-15). Bu düğme `wireOverviewData()`
     çağırıyor ve o da ÖLÇÜLDÜĞÜ üzere 15 hız-sınırlı istek atıyor. Bandın en
     sık sebebi zaten hız sınırının dolması; kullanıcı bandı görüp düğmeye üst
     üste bastığında her basış kovayı biraz daha dolduruyor ve band kalıcı hâle
     geliyordu. Canlı kayıtta ölçüldü: 11 saniyede 5 panel kurulumu, yani
     kullanıcı bu döngünün içindeydi.
     Düğme basılır basılmaz kilitleniyor ve geri sayım gösteriyor; erken basma
     mümkün değil, ama kullanıcı ne kadar bekleyeceğini görüyor. */
  const br = byId('bindRetry');
  if (br) br.onclick = function(){
    if (br.disabled) return;
    br.disabled = true;
    const b = byId('bindErr'); if (b) b.remove();
    wireOverviewData();
    let kalan = 5;
    const eskiMetin = br.textContent;
    br.textContent = 'Tekrar dene (' + kalan + ')';
    const sayac = setInterval(function(){
      kalan -= 1;
      const guncel = document.getElementById('bindRetry');
      if (!guncel) { clearInterval(sayac); return; }
      if (kalan <= 0){ clearInterval(sayac); guncel.disabled = false; guncel.textContent = eskiMetin || 'Tekrar dene'; return; }
      guncel.textContent = 'Tekrar dene (' + kalan + ')';
    }, 1000);
  };
}

/* ——— HATA DALI: HER EKRANA DÜRÜST "VERİ ALINAMADI" BAS ———
   ⚠️⚠️ ÖLÇÜLMÜŞ REGRESYON (08-14 denetimi): portföy ucu patladığında
      `wireOverviewData` hata kutusunu basıp HİÇBİR bağlayıcı çalıştırmadan
      dönüyordu. Uydurma markup temizlendiği için geriye kalıcı yarım ekran
      kaldı: pfRows / compBeat / seoSerp / contentOpps / contentDrafts sonsuza
      kadar "Yükleniyor…", visLost · visTasks · visSources · visQuality ·
      visFunnel · visTraffic · seoOtorite · contentBoost ise bomboş.
      Tetikleyici: 5xx, ağ kesintisi ya da dashboardLimiter 100/dk aşımı.
   ⚠️⚠️ BOŞ-DURUM BAĞLAYICILARINI BURADA ÇAĞIRMIYORUZ, BİLEREK. Onlar "Henüz
      siten yok", "Henüz teknik tarama yok", "Henüz taranmış rakip yok" gibi
      cümleler basıyor; portföy gelmediğinde bu cümlelerin DOĞRU OLUP
      OLMADIĞINI BİLMİYORUZ. Veri yokluğunu ölçüm gibi sunmak bu dosyanın
      yasak listesinde (aynı kural bindAccount'ta ve plan rozetinde de var).
      Sitesi olan kullanıcıya "henüz siten yok" demek, sahte veriden farksız.
   ⚠️ İki ayrı biçim şart: tablo gövdesine colspan'lı SATIR, alt-sekmeye KART.
      Tek innerHTML deseni tablo düzenini bozardı (tbody içine div girmez).
   ⚠️ Düğme ölü değil: `tekrarDene` gerçekten `wireOverviewData`yı çağırıyor,
      yani kullanıcı hangi ekrandaysa oradan yenileyebiliyor.
   ⚠️⚠️ RENK `--sub`, `--faint` DEĞİL, ve bu ÖLÇÜLDÜ: komşu "Yükleniyor…"
      satırları `--faint` kullanıyor ama o token beyaz kart üstünde 2,60
      kontrast veriyor (#9aa1ad/#ffffff), yani AA'nın 4,5 eşiğinin altında.
      Geçici bir yükleme metninde tartışılabilir, KALICI bir hata metninde
      değil. `--sub` ölçümü: açık temada 4,83 (#6b7280/#ffffff), koyu temada
      7,12 (#9aa3b5/#121622). Bağlantı rengi `--accent` de ölçüldü: 6,51 açık
      (#2b6a3a/#ffffff), 5,31 koyu (#3f9d5a/#121622).
      ⚠️ Koyu temada `--faint` de sınıfta kalıyor (3,85); aynı tuzak orada. */
function hataKaplariniDoldur(root, tekrarDene, kume){
  const MESAJ = (kume && kume.mesaj) || 'Veriler alınamadı.';
  const BAG = 'background:none;border:0;padding:0;color:var(--accent);cursor:pointer;font:inherit;text-decoration:underline';
  const DUGME = '<button type="button" class="hata-tekrar" style="'+BAG+';margin-top:10px">Tekrar dene</button>';
  const satir = function(sutun){
    return '<tr><td colspan="'+sutun+'" style="color:var(--sub);padding:14px 2px">'+MESAJ
      + ' <button type="button" class="hata-tekrar" style="'+BAG+'">Tekrar dene</button></td></tr>';
  };
  // tbody kimliği → colspan (thead sütun sayısıyla birebir; ayrışırsa tablo kayar)
  (kume.tablolar || []).forEach(function(t){
    const el = root.querySelector('#'+t[0]);
    if (el) el.innerHTML = satir(t[1]);
  });
  // Alt-sekmeler: içleri kart barındırıyor, emptyVis ile aynı görünüm.
  (kume.kartlar || []).forEach(function(id){
    const el = root.querySelector('#'+id);
    if (el) el.innerHTML = '<div class="card"><div class="s" style="padding:18px 4px;text-align:center;color:var(--sub)">'+MESAJ+'<br>'+DUGME+'</div></div>';
  });
  // Kart İÇİ boş kaplar: kart başlığı duruyor ama gövde boş kalıyordu.
  (kume.kaplar || []).forEach(function(id){
    const el = root.querySelector('#'+id);
    if (!el) return;
    el.innerHTML = '<div class="s" style="padding:12px 2px;color:var(--sub)">'+MESAJ+'</div>';
    /* ⚠️ KARTI GERİ AÇ: bindEngineMotors ve overview SoV bloğu veri yokken
       kabın `.card` atasını display:none yapıyor. Hata mesajını gizli bir
       karta yazmak sessizlikten farksız olurdu. */
    if (kume.kartiAc){ const c = el.closest && el.closest('.card'); if (c) c.style.display=''; }
  });
  root.querySelectorAll('.hata-tekrar').forEach(function(b){ b.onclick = tekrarDene; });
}

/** Portföy ucu patladı: hiçbir bağlayıcı koşmadı, 16 kap yarım kalıyordu.
 *
 * ⚠️⚠️ YENİ KAP EKLERKEN BURAYI DA GÜNCELLE. 08-14'te tam bu atlandı: SEO
 *    ekranına Search Console kartı (`#seoGsc`) ve İçerik ekranına WordPress
 *    kartı (`#contentWp`) eklendi ama listeye girmediler; portföy 500 dönünce
 *    13 kabın 13'ü "Veriler alınamadı" derken bu ikisi KALICI "Yükleniyor…"
 *    kalıyordu. Nöbetçi: `test/panel-olu-kontroller.test.js` içindeki
 *    "hata dalında hiçbir kap Yükleniyor'da donmuyor" testi.
 * ⚠️ Faturalandırma ve Yönetim kapları BURADA YOK, bilerek: onlar tenant'a
 *    bağlı değil ve hata dalında GERÇEKTEN bağlanıyorlar (bkz. wireOverviewData
 *    portföy hatası dalı). Onları "alınamadı" diye boyamak, çalışan bir bölümü
 *    bozuk göstermek olurdu. */
function ekranlariHataylaDoldur(root, tekrarDene){
  hataKaplariniDoldur(root, tekrarDene, {
    mesaj: 'Veriler alınamadı.',
    tablolar: [['pfRows',7], ['compBeat',5], ['seoSerp',3], ['seoRakip',4], ['contentOpps',5]],
    kartlar: ['visLost','visTasks','visSources','visQuality','visFunnel','visTraffic','seoOtorite','contentBoost'],
    // ⚠️ `visSorgular` KAP listesinde: içinde tablo değil satırlar var.
    // ⚠️ `heatgrid` listeden çıktı: kartın kendisi markup'tan kaldırıldı (gerekçe orada).
    // ⚠️ `holdoutGovde` listede: kendi ucundan (/holdout) beslense de açılış
    //    "Yükleniyor…" ile başlıyor; portföy patlayıp bağlayıcılar hiç
    //    koşmazsa o metin kalıcı donardı (nöbetçi bunu yakaladı).
    kaplar: ['contentDrafts','draftOzet','seoBento','compCards','compSov','visEngGrid','visSignals','visMotorSov','ovActList','visTlNotes','actOpen','actDone','holdoutGovde','sovBody','ovEngBars','seoGsc','contentWp','visSorgular','visSorguSurumler','visSorguOneri','billSure','billKredi'],
    kartiAc: true,
  });
  /* Kart başlıklarının yanındaki durum rozetleri de nötre çekiliyor: gövdede
     "alınamadı" yazarken başlıkta "Bağlı değil" demek ölçmediğimiz bir şeyi
     ilan etmek olurdu. */
  [['gscBadge','Bilinmiyor'], ['contentWpRozet','Bilinmiyor']].forEach(function(x){
    const el = root.querySelector('#'+x[0]);
    if (el){ el.className = 'badge no'; el.innerHTML = '<span class="pt"></span>'+x[1]; }
  });
}

/* ——— INSIGHTS UCU PATLARSA: O UCA BAĞLI YÜZEYLER "ALINAMADI" DESİN ———
   ⚠️⚠️ ÖLÇÜLMÜŞ KUSUR (08-14, üçüncü tur): hata dalı düzeltmesi TEK TARAFLIYDI,
      yalnız portföy ucu için koşuyordu. Portföy 200 ama
      GET /api/v1/insights/:tid patlarsa bağlayıcılar `ins=null` ile koşuyor ve
      DÜRÜST GÖRÜNEN AMA YANLIŞ cümleler basıyordu:
        · Görünürlük  → "Henüz ölçüm yok" + "İlk tam tarama tamamlanınca…"
        · Rakipler    → "Karşılaştırma ilk tam taramadan sonra görünür"
        · İçerik      → "Tam tarama sonrası içerik fırsatları burada listelenir"
        · Aksiyonlar  → "Şu an açık aksiyon yok" / "…ilk tam taramadan sonra"
      Yani ölçülmüş tenant "hiç taranmamış" gibi görünüyordu.
   ⚠️⚠️ NEDEN TAM SET DEĞİL: SEO bento/SERP/otorite, boost geçmişi ve AI trafiği
      AYRI uçlardan geliyor (bindSeo · /boost-runs · /ai-traffic · /ai-crawlers).
      Onları da "alınamadı" yapmak, çalışan bir bölümü bozuk göstermek olurdu.
   ⚠️ Bağlayıcılardan SONRA çağrılıyor: hepsi senkron yazıyor, önce çağrılsa
      kendi "henüz yok" metinleriyle ezilirdi. */
function gorunurlukEkranlariniHataylaDoldur(root, tekrarDene){
  hataKaplariniDoldur(root, tekrarDene, {
    mesaj: 'Görünürlük verileri alınamadı.',
    tablolar: [['compBeat',5], ['contentOpps',5]],
    kartlar: ['visLost','visTasks','visSources','visQuality','visFunnel'],
    kaplar: ['contentDrafts','draftOzet','compCards','compSov','visEngGrid','visSignals','visMotorSov','ovActList','visTlNotes','actOpen','actDone','sovBody','ovEngBars'],
    kartiAc: true,
  });
  /* Zaman çizelgesi rozeti ayrı: içi badge dizisi, düz metin kutusu oraya
     uymuyor. "Henüz ölçüm yok" rozeti burada YALAN olurdu. */
  const tlb = root.querySelector('#visTlBadges');
  if (tlb) tlb.innerHTML = '<span class="badge no" style="padding:3px 10px"><span class="pt"></span>Veri alınamadı</span>';
}

/* ——— DOĞRULAMA ŞERİDİ: PANELE GİREN HERKESE ———
   ⚠️⚠️ ÖLÇÜLMÜŞ BOŞLUK (08-14): panel uçları doğrulama zorunluluğundan
      gevşetildi (doğru karardı) ama hatırlatmanın TEK kaynağı o 403'tü. Şerit
      yalnız `EMAIL_NOT_VERIFIED` hatasında, ikinci tetikleyici yalnız portföy
      hata dalında, Ayarlar rozeti de `bindAccount` içindeydi ve o da sıfır
      siteli kullanıcıda hiç koşmuyordu. Üç yüzey birden kapalıydı: yeni
      kullanıcı doğrulama gerektiğini HİÇ görmüyordu.
   ⚠️ Veri zaten elde: `GET /api/auth/me` `emailVerifiedAt` döndürüyor.
   ⚠️ `me` NULL ise şerit BASILMAZ: veri yokluğu ile "doğrulanmamış" aynı şey
      değil (aynı hata Ayarlar rozetinde de vardı). */
function dogrulamaSeridiGerekiyorsa(me){
  const user = me && (me.user || me);
  if (!user || !user.email) return;      // /me gelmedi → hüküm verme
  if (user.emailVerifiedAt) return;      // doğrulanmış
  dogrulamaUyarisi();
}

/* ——— KURULUM SONRASI "HAZIRLANIYOR" DURUMU ———
   ⚠️⚠️ ÖLÇÜLMÜŞ HATA (08-14): `POST /api/tenants` 202 dönüyor ve Tenant'ı worker
      ASENKRON yaratıyor; sihirbaz cevabı alır almaz panele gidiyordu, portföy o
      an boş oluyordu ve kullanıcı "Henüz veri yok" kutusunu görüyordu. Kodun
      kendi yorumu "pollTenants() 5 saniyede bir portföyü tazeliyor" diyordu,
      TAZELEMİYORDU: pollTenants → loadTenants → #tenantList, o kimlik yalnız
      artık çağrılmayan renderDashboard içinde, yani sessiz no-op.
   ⚠️ Uç `authenticateOnboarding` altında ve `scan.state` + `onboarding.status`
      veriyor; tenant yaratılınca yanıtta `tenant` alanı doluyor.
   ⚠️ İzleyici `sessionStorage`da: sekme ömrü kadar yaşasın, aylar sonra başka
      bir kayıtta "hazırlanıyor" gösterip kullanıcıyı kilitlemesin. 30 dakika
      sonra da yok sayılıyor. */
const KURULUM_IZLEYICI_ANAHTARI = 'okami:kurulum-izleyici';
let _kurulumPollTimer = null;
/* ——— YOKLAMA NESLİ: ÇİFT DÖNGÜ YARIŞINI KAPATAN SAYAÇ ———
   ⚠️⚠️ ÖLÇÜLMÜŞ YARIŞ (08-14, üçüncü tur): `clearTimeout(_kurulumPollTimer)`
      UÇUŞTAKİ bir `yokla()`yı durduramıyor. O yokla bittiğinde kendi
      `setTimeout`unu kuruyor, sonra dolu daldaki ikinci
      `kurulumIzleyicisiniIsle` çağrısı handle'ı EZİYOR: ilk döngü artık
      durdurulamaz hâle geliyordu.
      Tetikleyici: ikinci site eklenirken kullanıcının "Tekrar dene"ye basması
      ya da tenant değiştirmesi, tıklama yoklama isteğinin uçuşta olduğu
      ~50-300 ms penceresine denk gelirse.
      Sonucu üç kat: (a) yoklama iki katı, (b) tenant hazır olunca
      `wireOverviewData()` İKİ KEZ koşuyor ve kullanıcının baktığı ekran
      sıfırlanıyor, (c) yetim döngü 60. tura ulaşırsa sağlıklı panele
      "Kurulum beklenenden uzun sürüyor" bandı çiziyor.
   ⚠️ Çözüm zamanlayıcı handle'ı değil, NESİL: her yokla kendi neslini
      biliyor ve her adımda (await'ten önce ve sonra) doğruluyor; eskiyse
      hiçbir şey yapmadan dönüyor. `clearTimeout` yine duruyor, bekleyen
      zamanlayıcıyı boşuna çalıştırmamak için. */
let _kurulumNesil = 0;
/**
 * @param not Kuruluma ait KALICI bir bilgi satırı (bugün: plan yüzünden kesilen
 *        rakipler, sunucunun `competitorLimit.detail` cümlesi).
 *
 * ⚠️⚠️ NİYE İZLEYİCİYLE BİRLİKTE: cümle `submitOnboardingWizard` içinde eline
 *    geçiyor ama okunacağı yer PANEL (sihirbaz o an kapanıyor ve `/dashboard`a
 *    gidiliyor). Toast 4 saniyede kayboluyor ve tam o anda ekran değişiyor,
 *    yani kullanıcı okuyamıyor. İzleyici zaten sessionStorage'da ve panelde
 *    okunuyor; bilgi onunla birlikte taşınırsa kutunun altında KALICI duruyor.
 * ⚠️ Kesme yoksa alan boş: satır hiç basılmıyor.
 */
function kurulumIzleyicisiniYaz(trackerId, not){
  const veri = { id: trackerId, t: Date.now() };
  if (not) veri.not = String(not).slice(0, 400);
  try { sessionStorage.setItem(KURULUM_IZLEYICI_ANAHTARI, JSON.stringify(veri)); }
  catch { /* depolama kapalı: eski davranış (boş durum) */ }
}
function kurulumIzleyicisiniSil(){
  try { sessionStorage.removeItem(KURULUM_IZLEYICI_ANAHTARI); } catch { /* yok say */ }
}
function kurulumIzleyicisi(){
  try {
    const ham = sessionStorage.getItem(KURULUM_IZLEYICI_ANAHTARI);
    if (!ham) return null;
    const v = JSON.parse(ham);
    if (!v || !v.id || typeof v.t !== 'number') { kurulumIzleyicisiniSil(); return null; }
    if (Date.now() - v.t > 30 * 60 * 1000) { kurulumIzleyicisiniSil(); return null; }
    return v;
  } catch { return null; }
}
/**
 * @param secenekler `{ tenants }` verilirse DOLU dal: boş-durum kutusu yerine
 *        panelin üstüne bant çiziliyor.
 *
 * ⚠️⚠️ 08-14 DENETİM BULGUSU: bu yardımcı YALNIZ `if (!tenants.length)` dalında
 *    çağrılıyordu, oysa `renderAddTenant()` (Portföy → "Yeni tenant") aynı
 *    sihirbazı ve aynı `submitOnboardingWizard`ı kullanıyor. Bir sitesi olan
 *    kullanıcı ikinci siteyi eklediğinde uç 202 dönüyor, panel DOLU dala
 *    giriyordu ve yeni site listede yoktu, kendiliğinden de gelmiyordu:
 *    izleyici yazılıyor ama hiç okunmuyordu.
 * ⚠️ Dolu dalda boş-durum kutusuna çizmek işe yaramaz: `#emptyBox` DOM'da var
 *    ama `#emptyView` gizli, yani mesaj görünmez bir yere yazılırdı.
 * ⚠️ Tenant zaten listedeyse yoklama biter ve panel YENİDEN YÜKLENMEZ: gereksiz
 *    tam tazeleme kullanıcının baktığı ekranı sıfırlar.
 */
function kurulumIzleyicisiniIsle(root, byId, secenekler){
  const izleyici = kurulumIzleyicisi();
  if (!izleyici) return;
  /* Bu çağrının nesli. Bundan sonra kurulan her yokla bu sayıyı taşıyor;
     yeni bir tur (ya da wireOverviewData prologu) sayacı artırınca eski
     döngü kendini susturuyor. Gerekçe sayacın tanımında. */
  const nesil = ++_kurulumNesil;
  const guncelMi = function(){ return nesil === _kurulumNesil; };
  const mevcutTenantlar = (secenekler && Array.isArray(secenekler.tenants)) ? secenekler.tenants : [];
  const doluDal = mevcutTenantlar.length > 0;
  const listedeVar = function(tid){
    return Boolean(tid) && mevcutTenantlar.some(function(t){ return t && (t.id === tid || t.slug === tid); });
  };
  const kutu = byId('emptyBox');
  if (!doluDal && !kutu) return;
  /* DOLU DAL: panelin üstünde ince bir bant. Ekranı kaplamıyor, kullanıcı
     mevcut sitesiyle çalışmaya devam edebiliyor. */
  const bantCiz = function(baslik, metin, calisiyor){
    /* ⚠️ ŞERİTTE, #fullView'de DEĞİL: bant Genel Bakış'ın içine çizilince
       kullanıcı başka bir ekrana geçtiğinde "kurulumun hazırlanıyor" bilgisi
       kayboluyordu (aynı kusur #insErr ve #bindErr'de de vardı). */
    const kap = bantSeridi(root) || byId('fullView');
    if (!kap) return;
    let el = byId('kurulumBandi');
    if (!el){
      kap.insertAdjacentHTML('beforeend',
        '<div id="kurulumBandi" class="card" style="grid-column:1/-1;display:flex;align-items:center;gap:12px;padding:14px 18px;margin-top:16px">'
        + '<span class="kb-ikon" style="flex:none;display:flex"></span><span class="kb-metin" style="font-size:13px;color:var(--sub)"></span></div>');
      el = byId('kurulumBandi');
    }
    if (!el) return;
    const ikon = el.querySelector('.kb-ikon');
    /* ⚠️ prefers-reduced-motion: `.okp *{animation:none}` dönmeyi zaten
       durduruyor, halka statik kalıyor (bilgi kaybı yok). */
    if (ikon) ikon.innerHTML = calisiyor
      ? '<span class="spin" style="display:inline-block;width:16px;height:16px;border:2px solid currentColor;border-right-color:transparent;border-radius:50%"></span>'
      : '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 9v4M12 17h.01"/><path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h16.9a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/></svg>';
    const m = el.querySelector('.kb-metin');
    /* ⚠️ innerHTML DEĞİL, DOM düğümü: başlık kalın olsun diye dizeye `<b>`
       gömmek kaçış sorusunu geri getirirdi. Böyle yazınca metin hiç
       ayrıştırılmıyor. Üç bant da aynı düzende (kalın giriş + açıklama);
       tarayıcıda "Kurulumun hazırlanıyor Siteni kaydettik" diye yapışık
       görünüyordu. */
    if (m){
      m.textContent = '';
      const kalin = document.createElement('b');
      kalin.style.color = 'var(--ink)';
      kalin.textContent = baslik;
      m.appendChild(kalin);
      m.appendChild(document.createTextNode(' ' + metin));
      /* ⚠️ KESİLEN RAKİP SATIRI (08-14): sunucunun cümlesi olduğu gibi, AYRI
         satırda. `textContent` ile yazılıyor, `innerHTML` ile değil: metin
         sunucudan geliyor ve bir gün kullanıcının girdiği alan adını taşıyabilir
         (`droppedDomains`). Ton nötr: bu bir arıza değil, paketin kapsamı. */
      if (izleyici.not){
        const ek = document.createElement('div');
        ek.style.cssText = 'margin-top:4px;color:var(--sub)';
        ek.textContent = izleyici.not;
        m.appendChild(ek);
      }
    }
    /* ⚠️ YOKLAMA BİTTİYSE KAPATMA YOLU ŞART: dönen halka durunca bant "bekliyor"
       gibi görünmeye devam ederdi ve kullanıcının onu kaldıracak bir yolu
       olmazdı (boş-durum sürümünde çıkış "Yeni site ekle" düğmesi). */
    let kapat = el.querySelector('.kb-kapat');
    if (!calisiyor && !kapat){
      el.insertAdjacentHTML('beforeend', '<button type="button" class="btn btn-ghost-d kb-kapat" style="margin-left:auto;flex:none">Kapat</button>');
      kapat = el.querySelector('.kb-kapat');
      if (kapat) kapat.onclick = function(){ el.remove(); };
    }
  };
  const bandiKaldir = function(){ const el = byId('kurulumBandi'); if (el) el.remove(); };
  const ciz = doluDal ? bantCiz : function(baslik, metin, calisiyor){
    /* ⚠️ Dönen halka satır içi stille çiziliyor: paneldeki `.spin` yalnız
       animasyonu taşıyor, görünümü (kenarlık/yarıçap) `.okami-onb` altında.
       ⚠️ prefers-reduced-motion: `.okp *{animation:none}` kuralı zaten
          dönmeyi durduruyor, halka statik kalıyor (bilgi kaybı yok). */
    kutu.innerHTML = '<span class="ei">'
      + (calisiyor
        ? '<span class="spin" style="display:inline-block;width:20px;height:20px;border:2px solid currentColor;border-right-color:transparent;border-radius:50%"></span>'
        : '<svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M12 9v4M12 17h.01"/><path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h16.9a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/></svg>')
      + '</span><h3>' + esc(baslik) + '</h3><p>' + esc(metin) + '</p>'
      /* ⚠️ Kesilen rakip satırı burada da: kullanıcıların çoğu bu kutuyu görüyor
         (ilk site = boş dal). `esc` şart, metin sunucudan geliyor. */
      + (izleyici.not ? '<p style="color:var(--sub)">' + esc(izleyici.not) + '</p>' : '')
      + '<button class="btn btn-ink" id="emptyStart2">Yeni site ekle</button>';
    const b = byId('emptyStart2');
    if (b) b.onclick = function(){ kurulumIzleyicisiniSil(); renderAddTenant(); };
  };
  ciz('Kurulumun hazırlanıyor', 'Siteni kaydettik; profil çıkarımı ve ilk tarama arka planda çalışıyor. Bu ekran kendiliğinden güncellenir, beklemek zorunda değilsin.', true);
  let tur = 0;
  const yokla = async function(){
    if (!guncelMi()) return;           // eski nesil: yeni bir tur başlamış
    tur += 1;
    let durum = null;
    try { durum = await api('/api/tenants/onboarding/' + encodeURIComponent(izleyici.id)); }
    catch { /* geçici hata: bir sonraki turda tekrar dener */ }
    /* ⚠️ AWAIT'TEN SONRA TEKRAR: yarışın tam yeri burası. İstek uçarken
       kullanıcı "Tekrar dene"ye basarsa yeni tur başlıyor; bu satır olmadan
       eski yokla yeni bir zamanlayıcı kurup yetim bir döngü yaratıyordu. */
    if (!guncelMi()) return;
    if (durum && durum.tenant){
      // Tenant yaratıldı: izleyiciyi bırak, paneli gerçek veriyle yeniden kur.
      kurulumIzleyicisiniSil();
      /* ⚠️ Dolu dalda ve tenant ZATEN listedeyse yeniden kurmuyoruz: kullanıcı
         onu görüyor, tam tazeleme yalnız baktığı ekranı sıfırlardı. */
      if (doluDal && listedeVar(durum.tenant.id)){ bandiKaldir(); return; }
      if (doluDal) toast('Yeni siten hazır, panele eklendi.', 'ok');
      /* ⚠️ Bant burada da kaldırılıyor: `wireOverviewData` yeniden koşarken
         izleyici artık silinmiş olacağı için bu yardımcı erken dönüyor ve
         bandı kimse toplamıyordu (prologdaki temizlik ikinci güvence). */
      bandiKaldir();
      wireOverviewData();
      return;
    }
    const st = durum && durum.onboarding && durum.onboarding.status;
    if (st === 'FAILED' || st === 'PAUSED'){
      kurulumIzleyicisiniSil();
      ciz('Kurulum tamamlanamadı', (durum.onboarding.errorLog || durum.onboarding.label || 'Bir hata oluştu.') + ' Siteni yeniden ekleyebilirsin.', false);
      return;
    }
    if (tur >= 60){ // 60 × 5 sn = 5 dakika
      kurulumIzleyicisiniSil();
      ciz('Kurulum beklenenden uzun sürüyor', 'İş hâlâ kuyrukta olabilir. Sayfayı birazdan yenile; sorun sürerse bize yaz.', false);
      return;
    }
    _kurulumPollTimer = setTimeout(yokla, 5000);
  };
  _kurulumPollTimer = setTimeout(yokla, 3000);
}

/* Panel kurulum turu sayacı: geç gelen async reddetmelerin hangi tura ait
   olduğunu ayırt etmek için (tenant değiştirme / "Tekrar dene" turları
   birbirinin üstüne biniyor). */
let _wireNesil = 0;
/* ——— VERİ YOKKEN KART GİZLENMİYOR, SEBEBİNİ SÖYLÜYOR (08-16) ———
   ⚠️⚠️ ÖNCE ÜÇÜ DE `display:none` OLUYORDU (trend grafiği, Doğrulanmış Artış,
      Pazar Payı) ve sol kolon komple boşalıyordu. Sağ kolon uzun olduğu için
      ekranda kocaman bir delik kalıyordu; kullanıcı bunu "buranın altı neden
      boş" diye bildirdi. Ölçüm (Lagant Yapı): 3 tarama vardı ama üçü de aynı
      ISO haftasındaydı, `buildVisibilityTimeline` haftaya göre grupladığı için
      tek nokta çıkıyordu ve grafik iki nokta istiyor.
   ⚠️ SAHTE VERİ ÇÖZÜM DEĞİL (08-14 temizliğinin tamamı bunun içindi). Üçüncü
      yol: kart duruyor, gövdesi yerine TEK CÜMLE neyin eksik olduğunu ve ne
      zaman dolacağını yazıyor. Buraya tahmin ya da örnek rakam YAZMA.
   ⚠️ Not öğesi kartın SONUNA ekleniyor ve `data-bos-durum` ile işaretli:
      veri gelince silinmiyor, gizleniyor — tenant değiştirince tekrar
      kullanılabilsin diye. */
function kartBosDurum(govdeEl, metin){
  const kart = govdeEl && govdeEl.closest ? govdeEl.closest('.card') : null;
  if (!kart) return;
  kart.style.display = '';
  govdeEl.style.display = 'none';
  let not = kart.querySelector('[data-bos-durum]');
  if (!not){
    not = document.createElement('div');
    not.setAttribute('data-bos-durum','1');
    not.className = 'note2';
    kart.appendChild(not);
  }
  not.textContent = metin;
  not.style.display = '';
}
function kartVeriDurumu(govdeEl){
  const kart = govdeEl && govdeEl.closest ? govdeEl.closest('.card') : null;
  if (!kart) return;
  kart.style.display = '';
  govdeEl.style.display = '';
  const not = kart.querySelector('[data-bos-durum]');
  if (not) not.style.display = 'none';
}
