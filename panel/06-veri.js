/* ═══════════ PANEL KAYNAĞI · PARÇA 6/9 · VERİ BAĞLAMA ═══════════
   Genel bakış veri bağlama, motor kartları, arka plan işleri, ölçüm kapsamı, AI ölçümü kilidi.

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
async function wireOverviewData(){
  const root = view();
  const byId = (id) => root.querySelector('#'+id);
  const setTxt = (id,v) => { const e=byId(id); if(e && v!=null) e.textContent = v; };
  // Skeleton-first: gerçek veri gelene dek prototip şablonunu GÖSTERME (sahte-veri flaşı yok).
  const _fv=byId('fullView'), _sk=byId('skeletonView'), _ev=byId('errorView'), _em=byId('emptyView');
  if(_fv) _fv.style.display='none';
  if(_em) _em.style.display='none';
  if(_ev) _ev.style.display='none';
  if(_sk) _sk.style.display='';
  const _ie=byId('insErr'); if(_ie) _ie.remove(); // tenant-switch/retry'da bayat banner kalmasın
  /* Kurulum bandı da bayatlayabilir (izleyici bitmiş ama bant DOM'da kalmış);
     hâlâ gerekliyse bu turun sonunda yeniden çiziliyor. */
  const _kb=byId('kurulumBandi'); if(_kb) _kb.remove();
  /* ⚠️⚠️ #bindErr TEMİZLİĞİ (08-14, üçüncü tur bulgusu): prolog diğer iki bandı
     topluyordu ama bunu ATLIYORDU ve `bindBandiBas` mevcut bandı yalnız
     GÜNCELLİYOR, kaldırmıyor. Sonuç ölçüldü: 1. turda billing patlıyor → band
     çıkıyor; 2. tur (tenant değiştir / dönem toggle / 13 `.hata-tekrar`
     düğmesinden biri) TAMAMEN başarılı → `_bindFails` boş → band güncellenmiyor
     ve ekranda kalıyor. Bu turda 13 yeni tekrar-deneme girişi eklendiği için
     olasılık da arttı. */
  const _be=byId('bindErr'); if(_be) _be.remove();
  /* Aksiyon yükleri her turda yeniden yazılıyor: eski turdan kalan kayıtlar
     silinmiş bir aksiyonun gövdesini taşıyabilir ve sunucu anahtar-gövde
     eşleşmesini doğruluyor (`createActionKey`). */
  _panelAksiyonYuku.clear();
  // ★ 08-01 — "Tekrar dene" ONARIMI. Aşağıdaki hata ve boş dalları başlık altını gizliyor
  // (ovSubFull · ovSubEmpty · tenantBtn · .greet-actions). "Tekrar dene" bu fonksiyonu BAŞTAN
  // çağırdığı için, gizlenenler burada geri açılmazsa BAŞARILI bir tekrar denemeden sonra
  // kullanıcı verisini görür ama alt başlık, tenant seçicisi ve BÜTÜN aksiyon butonları
  // (Haftalık/Aylık · Dışa Aktar · Yeni Tarama) kalıcı olarak kaybolurdu — sayfayı
  // yenilemekten başka çare yoktu. (Tarayıcıda yeniden üretildi; test/overview-retry-restore.)
  // Dosyanın kendi deseni bu: gizleyen her dal, sonraki turda buradan geri açılır.
  // display='' / hidden=false satır-içi geçersiz kılmayı SİLER → şablon+CSS varsayılanına döner.
  const _sf0=byId('ovSubFull');  if(_sf0) _sf0.hidden=false;
  const _se0=byId('ovSubEmpty'); if(_se0) _se0.hidden=true;  // şablon varsayılanı zaten hidden
  const _tb0=byId('tenantBtn');  if(_tb0) _tb0.style.display='';
  /* ⚠️ HEPSİ geri açılıyor, yalnız ilki değil: boş-durum dalı artık BÜTÜN
     ekranların hero aksiyonlarını gizliyor (tenant'sız hiçbiri çalışmıyor),
     tek öğeyi geri açmak "tekrar dene"den sonra diğerlerini kaybettirirdi. */
  root.querySelectorAll('.greet-actions').forEach(function(g){ g.style.display=''; });
  /* ⚠️ DÜĞME BAZINDA da geri açılıyor: boş-durum dalı artık kabı tümden
     gizlemek yerine Portföy'de TEK düğmeyi ("Yeni site") ayakta bırakıp
     kardeşini gizliyor (gerekçe orada). Bu satır olmadan sıfır siteli
     kullanıcı ilk sitesini ekleyince "Dışa Aktar" kalıcı olarak kaybolurdu;
     dosyanın kuralı: gizleyen her dal, sonraki turda burada geri açılır. */
  /* ⚠️⚠️ `disabled` DA SIFIRLANIYOR (08-17 hata düzeltmesi). Buradaki prolog
     yalnız `style.display`i geri açıyordu; `runScan` düğmeyi `disabled = true`
     + "Tarama başladı…" yapıyor ve tenant değişimi o kilidi çözmüyordu.
     Sonuç: A sitesinde tarama başlatıp B'ye geçen kullanıcı, B'de "Yeni Tarama"
     düğmesini KİLİTLİ ve üzerinde "Tarama başladı…" yazarken buluyor; B için
     tarama başlatamıyor (en fazla ~3 dakika). */
  root.querySelectorAll('.greet-actions button').forEach(function(b){
    b.style.display='';
    // ⚠️ `innerHTML`: `runScan` da onu saklıyor (düğmede ikon işaretlemesi var).
    if (b.disabled && b.dataset.scanOld) { b.disabled = false; b.innerHTML = b.dataset.scanOld; b.dataset.scanOld = ''; }
  });
  /* ⚠️ İKİ ADIM ŞART: `clearTimeout` yalnız BEKLEYEN zamanlayıcıyı iptal eder,
     UÇUŞTAKİ bir `yokla()`yı durduramaz (gerekçe `_kurulumNesil` tanımında).
     Nesli artırmak o yoklayı da susturuyor. */
  clearTimeout(_kurulumPollTimer); _kurulumNesil += 1;
  /* Bu turun nesli: geç gelen async bind reddetmeleri BİR ÖNCEKİ tura aitse
     bandı yeniden çizmesin (tenant değişince eski tenant'ın hatası yeni
     ekranda bant olarak asılı kalıyordu). */
  const _turNesli = ++_wireNesil;
  /* Yeni tur = veri tazelenmiş olabilir; rakip kıyası ekran bir daha açılınca
     yeniden çekilsin (yoksa tarama bittikten sonra eski tabloyu gösterirdi). */
  if (typeof rakipSeoYenidenYuklensin === 'function') rakipSeoYenidenYuklensin();
  let tenants=[], me=null, portfolioFailed=false, portfolioHata=null;
  /* ——— BAĞLAYICI KOŞUCUSU (her dal kullanabilsin diye YUKARIDA) ———
     ⚠️ Boş-durum dalı da bağlayıcıları çalıştırmak zorunda: markup'ta artık
        prototip verisi yok, yani bağlayıcı koşmazsa ekranlar yarım kalır
        ("Yükleniyor…" satırları). Eskiden bu dal `return` ediyordu ve 11
        bind'in hiçbiri koşmuyordu.
     ⚠️ ASYNC REDDETME DE BANDA GİRİYOR (08-14): eskiden yalnız `console.error`
        vardı, yani geç reddeden bağlayıcılar sessizce ölüyordu. Geç gelen
        reddetmeler için bandı yeniden çizen `_bandGoster` var.
     ⚠️⚠️ AMA SARMALAMAK TEK BAŞINA YETMİYOR (08-14 denetim bulgusu): `bindSeo`
        ve `bindBilling` hatalarını KENDİ İÇLERİNDE yutuyordu, yani hiç
        reddetmiyorlardı ve band bu ikisi için pratikte hiç çıkmıyordu. İkisi
        de düzeltildi: ekranı dürüst boş hâliyle çizip sonunda reddediyorlar
        (bindBilling → `statusHatasi`, bindSeo → beş ucun beşi de patlarsa).
     ⚠️ `bindAdmin` BİLEREK reddetmiyor: hatasını kendi ekranına (`#admStats`)
        yazıyor ve orada "Tekrar dene" yerine arama formu var; band onu
        adlandırmaz. */
  const _bindFails = [];
  let _bandGoster = null;
  const _bindHata = function(ad, err){
    console.error('[panel] bind hatası: '+ad, err);
    if (_turNesli !== _wireNesil) return;   // bu reddetme önceki tura ait: yeni ekranda bant asma
    if (_bindFails.indexOf(ad) < 0) _bindFails.push(ad);
    if (_bandGoster) _bandGoster();
  };
  const _bind = function(name, fn){
    try {
      const r = fn();
      if (r && typeof r.catch === 'function') r.catch(function(err){ _bindHata(name, err); });
    } catch (err) { _bindHata(name, err); }
  };
  /* portfolio + me + billing paralel (ardışık await yükleme penceresini uzatıyordu).
     ⚠️⚠️ BILLING BURAYA ALINDI (08-14): eskiden `bindBilling` kendi isteğini
        atıyordu ve yanıt DİĞER bağlayıcılardan sonra geliyordu. Ama etkin plan
        yetkisi (`usage.limits`, paket övergüsüyle) o yanıtın içinde ve Kurulum
        (edge anahtarı), İçerik (taslak üretimi) ve Rakipler ekranları ondan
        ÖNCE çiziliyordu: pakete bağlı cümleler bir tur geç, yani ilk açılışta
        YANLIŞ oluyordu. Tek istek, tek kaynak. */
  let billingStatus = null, billingHata = null;
  const [_rp, _rm, _rb] = await Promise.all([
    api('/api/dashboard/portfolio').catch(function(e){ portfolioFailed=true; portfolioHata=e; return null; }),
    api('/api/auth/me').catch(function(){ return null; }),
    api('/api/v1/billing/status').catch(function(e){ billingHata=e; return null; })
  ]);
  tenants = (_rp && _rp.tenants) || [];
  me = _rm;
  billingStatus = _rb;
  /* Etkin yetki: paket övergüsü dâhil (`getWorkspacePlanAccess`). Yük gelmezse
     null kalıyor ve pakete bağlı cümleler basılmıyor (gerekçe tanımında). */
  _panelYetki = (billingStatus && billingStatus.usage)
    ? { plan: billingStatus.usage.plan || null, packageId: billingStatus.usage.packageId || null, limits: billingStatus.usage.limits || null }
    : null;
  /* ⚠️ NAV KİLİDİ TAM BURADA, ATAMANIN HEMEN ARDINDAN. `navKilidiniUygula`
     kararını `_panelYetki.plan`den okuyor; daha erken çağrılırsa plan henüz
     `null` olur ve fonksiyon (doğru biçimde) hiçbir şey yapmadan döner, yani
     FREE kullanıcı kilitli sekmeleri görmeye devam ederdi. Sessiz kırılma. */
  if (typeof navKilidiniUygula === 'function') navKilidiniUygula();
  /* ⚠️⚠️ "DAHA FAZLA" DÜĞMESİ KİLİTTEN SONRA TAZELENİYOR, KİLİDİN İÇİNDEN
     DEĞİL. `navKilidiniUygula` saf tutulmak zorunda: bir nöbetçi onu
     kaynaktan çıkarıp NODE'da çalıştırıyor (test/panel-free-nav-kilidi.test.js)
     ve orada `window` yok; fonksiyonun içine `window.tbDahaYaz` yazmak o
     testleri ReferenceError ile düşürüyordu (10-04'te yaşandı).
     ⚠️ TAZELEME ŞART: kilit çubuktan bölüm siliyor; hepsi kilitliyse düğme
        tıklanınca boş bir çekmece açardı. */
  if (typeof window !== 'undefined' && typeof window.tbDahaYaz === 'function') window.tbDahaYaz();
  // ★ 08-01 — KULLANICI kimliği TENANT verisinden bağımsız (/api/auth/me ayrı çağrı),
  // o yüzden portfolioFailed erken-dönüşünün ÜSTÜNE alındı. Eskiden altındaydı ve hata
  // ekranında başlık alanı İSKELET PLACEHOLDER'larıyla kalıyordu:
  //   · şablonun SABİT örnek-isimli selamlama metni ekranda kalıyordu →
  //     BAŞKA bir kullanıcı hata durumunda onun adıyla selamlanıyordu;
  //   · profil çipi "—", tenant hapı "—";
  //   · "Son 30 günde — için AI görünürlük özeti" gibi yarım cümleler.
  const fname = String((me && ((me.user && me.user.name) || me.name)) || '').trim().split(/\s+/)[0] || '';
  const h1 = root.querySelector('.greet h1');
  /* ⚠️ textContent KULLANMA (09-01): başlığın içinde artık kılavuz düğmesi de
     var (03-kilavuz.js) ve textContent onu siliyordu. Yalnız metin düğümü
     güncelleniyor; düğme yerinde kalıyor. */
  if (h1) {
    const selam = fname ? ('Tekrar hoş geldin, ' + fname + ' 👋') : 'Tekrar hoş geldin 👋';
    const tn = h1.firstChild;
    if (tn && tn.nodeType === 3) tn.nodeValue = selam;
    else h1.insertBefore(document.createTextNode(selam), h1.firstChild);
  }
  // Topbar profil çipi (gerçek kullanıcı): ad + plan · rol + baş harfler
  const u = (me && me.user) || me || {};
  const who = byId('topWho');
  // 07-27 kullanici: cipte ROL (ADMIN/USER) gosterilmiyor. 08-15: PLAN da gosterilmiyor, PAKET ADI gosteriliyor.
  if (who){ who.innerHTML = '<b>'+esc(u.name||u.email||'Hesap')+'</b><span>'+esc(paketEtiketi(u))+'</span>'; }
  /* ⚠️⚠️ İKİ AVATAR BİRDEN DOLDURULUYOR (2026-10-05). Telefon başlığındaki
     avatar (`#mbAvatar`) HİÇBİR YERDE yazılmıyordu: markup'taki "?" kalıcıydı
     ve kullanıcı telefonda hep soru işareti görüyordu. Kusur sessizdi çünkü
     masaüstü çipi doğru çalışıyor ve iki yüzeye bakan tek bir yer yoktu.
     ⚠️ TEK YAZICI: iki avatara ayrı ayrı kod yazmak, birini güncellemeyi
        unutmanın yolu. `avatarYaz` ikisini de aynı kaynaktan besliyor. */
  const avatarYaz = function(el){
    if (!el) return;
    if (u.avatarUrl){
      el.textContent = '';
      el.style.backgroundImage = 'url("' + String(u.avatarUrl).replace(/["')]/g, '') + '")';
      el.style.backgroundSize = 'cover';
      el.style.backgroundPosition = 'center';
      return;
    }
    el.style.backgroundImage = '';
    /* ⚠️ Baş harf ÜRETİLEMİYORSA boş bırakılıyor, "?" YAZILMIYOR: soru işareti
       marka renkli bir dairede arıza gibi okunuyor (kullanıcı bildirimi).
       Boş avatarın nötr görünümü CSS'te (`.av:empty`). */
    el.textContent = personInitials(u.name || u.email) || '';
  };
  avatarYaz(root.querySelector('#profileBtn .av'));
  avatarYaz(byId('mbAvatar'));

  // API hatası ≠ "hiç siten yok": portföy çekilemediyse hata ekranı + tekrar dene.
  if (portfolioFailed){
    if(_sk) _sk.style.display='none';
    // TENANT'a bağlı ne varsa gizle: veri yokken "—" gösteren yarım cümle/kontrol bırakma.
    // (Dönem seçici, Dışa Aktar ve Yeni Tarama da tenant olmadan zaten çalışmaz.)
    const sf=byId('ovSubFull'); if(sf) sf.hidden=true;
    const se=byId('ovSubEmpty'); if(se) se.hidden=true;
    const tb=byId('tenantBtn'); if(tb) tb.style.display='none';
    /* ⚠️ ÇOĞUL (08-14 denetim bulgusu): burada tekil `querySelector` vardı,
       yani yalnız Genel Bakış'ın hero aksiyonları gizleniyordu. Kullanıcı hata
       ekranındayken Portföy/SEO/İçerik ekranlarına geçebiliyor ve orada
       "Dışa Aktar", "Yeni tenant", "Yeniden tara" düğmelerini görüyordu; hepsi
       tenant kimliği istiyor, yani ölü düğmelerdi. Boş-durum dalı ve prolog
       çoğul kullanıyor, bu dal da aynı kuralda. */
    root.querySelectorAll('.greet-actions').forEach(function(g){ if (g.querySelector('button')) g.style.display='none'; });
    /* ⚠️⚠️ DİĞER EKRANLAR BOŞ/YARIM KALMASIN (08-14 regresyonu). Bu dal hiçbir
       bağlayıcı çalıştırmadan dönüyordu; uydurma markup silindiği için geriye
       KALICI yarım ekran kalıyordu: 5 tablo "Yükleniyor…"da donuyor, 8
       alt-sekme bomboş açılıyordu. */
    ekranlariHataylaDoldur(root, function(){ wireOverviewData(); });
    /* ⚠️⚠️ "SUNUCUYA ULAŞILAMADI" HER ZAMAN DOĞRU DEĞİL. En sık sebep bu değil:
       taze kayıt olmuş kullanıcının e-postası doğrulanmamıştır ve panel uçları
       (`authenticate`) 403 `EMAIL_NOT_VERIFIED` döner. Kullanıcı 08-13'te tam
       bunu yaşadı: ödemesi geçmiş, planı PRO olmuş, panel "Veriler yüklenemedi,
       sunucuya ulaşılamadı" diyordu. Sebep ağ değildi ve "Tekrar dene" hiçbir
       zaman işe yaramayacaktı.
       ⚠️ Kapıyı GEVŞETMİYORUZ (doğrulama bilinçli bir güvenlik kararı, gerekçe
          middleware/auth.js'te); yalnız sebebi ve çıkışı dürüstçe söylüyoruz. */
    if(_ev){
      _ev.style.display='';
      const dogrulanmadi = portfolioHata && portfolioHata.code === 'EMAIL_NOT_VERIFIED';
      const bas = _ev.querySelector('div > div:first-child');
      const alt = _ev.querySelector('div > div:nth-child(2)');
      const rb = byId('errRetry');
      if (dogrulanmadi){
        if (bas) bas.textContent = 'Önce e-postanı doğrula';
        if (alt) alt.textContent = 'Panel verilerini görebilmek için sana gönderdiğimiz doğrulama bağlantısına tıklaman gerekiyor. Kurulumun ve ödemen kaydedildi, hiçbir şey kaybolmadı.';
        if (rb){ rb.textContent = 'Doğrulama bağlantısını yeniden gönder'; rb.onclick = function(){ navigate('/resend-verification'); }; }
        dogrulamaUyarisi();
      } else {
        if (rb) rb.onclick = function(){ wireOverviewData(); };
      }
    }
    /* ⚠️⚠️ TENANT'A BAĞLI OLMAYAN BAĞLAYICILAR BU DALDA DA KOŞUYOR (08-14
       regresyon turu). Bu dal hepsini atlıyordu, oysa üçünün portföyle hiçbir
       ilgisi yok ve verileri AYNI turda zaten çekildi:
         · bindAccount  → /api/auth/me      (Profil + Ayarlar)
         · bindBilling  → /api/v1/billing/status  (plan kartları, kota, ödeme
           geçmişi ve "Aboneliği Onayla" düğmesinin bağlanması)
         · bindAdmin    → /api/admin/*      (ADMIN ekranındaki dört bölüm)
       Atlanınca ne oluyordu: `#billPayments` kalıcı "Yükleniyor…", `#billUsage`
       bomboş, plan listesi boş, "Aboneliği Onayla" GÖRÜNÜR AMA ÖLÜ (onclick
       hiç atanmıyor), Profil/Ayarlar bağsız ve ADMIN'de dört bölüm sonsuz
       dönen halkada. Yani portföy ucunun arızası, onunla alakası olmayan üç
       ekranı da düşürüyordu.
       ⚠️ Bunları `ekranlariHataylaDoldur` listesine EKLEMİYORUZ: çalışan bir
          bölümü "alınamadı" diye boyamak yanlış olurdu (aynı gerekçe o
          fonksiyonun başında yazılı). */
    _bind('account', function(){ bindAccount(root, me); });
    _bind('billing', function(){ return bindBilling(root, billingStatus, billingHata); });
    /* ⚠️ İletişim TENANT'A BAĞLI DEĞİL, bu dalda da koşmalı: sitesi henüz
       olmayan yeni kullanıcı forma en çok orada ihtiyaç duyuyor. */
    _bind('iletisim', function(){ return bindIletisim(root); });
    _bind('admin',   function(){ return bindAdmin(root); });
    /* ⚠️ Son işlemler de portföyden bağımsız (`/api/dashboard/operations`
       workspace bazlı). Bu dala eklenmeseydi kart kalıcı "Yükleniyor…"da
       donardı; bu dosyanın kapattığı sınıflardan biri tam olarak o. */
    _bind('islemler', function(){ return bindPanelIslemleri(root); });
    dogrulamaSeridiGerekiyorsa(me);
    /* ⚠️ Şerit her turda YENİDEN değerlendiriliyor: müşteri yenileyince aynı
       oturumda kaybolmalı, sayfa yenilemesi beklememeli. */
    paketSuresiUyarisiniKaldir();
    paketSuresiUyarisi(billingStatus && billingStatus.workspace);
    loadNotifications();
    _bandGoster = function(){ bindBandiBas(root, byId, _bindFails); };
    if (_bindFails.length) _bandGoster();
    return;
  }
  const esb=byId('emptyStart'); if(esb) esb.onclick=function(){ renderAddTenant(); };
  const pnt=byId('pfNewTenant'); if(pnt) pnt.onclick=function(){ renderAddTenant(); };
  if (!tenants.length){
    if(_sk) _sk.style.display='none';
    const ev=byId('emptyView'); if(ev){ ev.hidden=false; ev.style.display=''; }
    const sf=byId('ovSubFull'); if(sf) sf.hidden=true;
    const se=byId('ovSubEmpty'); if(se) se.hidden=false;
    const tp0=byId('tnPill'); if(tp0) tp0.textContent='site ekle';
    setTxt('mbSiteAd', 'Site ekle');
    const tbz=byId('tenantBtn'); if(tbz) tbz.style.display='none'; // seçilecek tenant yok
    /* ⚠️ HERO AKSİYONLARI GİZLENİYOR (bulgu 10): "Yeni Tarama", "Dışa Aktar",
       "Yeniden tara", "Rakip ekle" ve Haftalık/Aylık seçicisi tenant olmadan
       çalışamaz; bağlayıcıları da tenant kimliği ister. Ölü düğme bırakmak
       yerine gizleniyorlar.
       ⚠️⚠️ TEK İSTİSNA "Yeni site" (08-14 TARAYICI TURUNDA ÖLÇÜLDÜ). Toptan
          gizleme onu da kapatıyordu ve sıfır siteli kullanıcı Portföy ekranında
          ÇIKMAZA düşüyordu: tablo "Henüz site yok." diyor, ekranda görünür TEK
          BİR düğme kalmıyordu (ölçüm: Portföy ekranındaki görünür düğme sayısı
          0). Üstelik düğmenin tıklama bağı birkaç satır YUKARIDA kuruluyor
          (`pfNewTenant` → `renderAddTenant`), yani gizlenen şey ölü değil
          çalışan bir düğmeydi ve tenant kimliği de istemiyor.
          Çıkış yolu artık iki yerde: Genel Bakış'taki "Siteni ekle" ve burası.
       ⚠️ Kardeşi "Dışa Aktar" GİZLİ KALIYOR: o tenant kimliği istiyor.
       Faturalandırma ve Kurulum ekranlarındaki rozetler (düğme değil) kalıyor. */
    root.querySelectorAll('.greet-actions').forEach(function(g){
      const dugmeler = g.querySelectorAll('button');
      if (!dugmeler.length) return;
      const yeniSite = g.querySelector('#pfNewTenant');
      if (!yeniSite){ g.style.display='none'; return; }
      dugmeler.forEach(function(b){ if (b !== yeniSite) b.style.display='none'; });
    });
    /* ⚠️⚠️ BAĞLAYICILAR BOŞ DURUMDA DA KOŞUYOR (08-14). Eskiden bu dal doğrudan
       `return` ediyordu: 11 bind'in hiçbiri çalışmıyor, prototipten kopyalanmış
       sahte veri 9 ekranda ekranda kalıyordu (AGENCY rozeti, "Site bağlantısı aktif",
       uydurma sorgular/rakipler/siteler, ₺2.990'lık plan özeti). Sahte markup
       da temizlendi, ama bağlayıcılar yine koşmalı ki her ekran kendi dürüst
       boş-durumunu bassın.
       ⚠️ İkisi tenant'a BAĞLI DEĞİL, gerçekten veri getiriyor: bindAccount
          (/auth/me) ve bindBilling (/billing/status). Diğerleri boş girdiyle
          çağrılıyor. */
    _bind('account',      function(){ bindAccount(root, me); });
    _bind('billing',      function(){ return bindBilling(root, billingStatus, billingHata); });
    /* ⚠️ Sıfır siteli kullanıcıda TARAMA DA YOK: "N motorda hedef sorgu
       görünürlüğü" başlığı olmayan bir ölçümü ilan ediyordu (ücretsiz kullanıcı
       turunda ekranda görüldü). Sunucunun "hiç tamamlanmış tarama yok"
       sözleşmesiyle aynı şekli veriyoruz; başlık "ilk tarama bekleniyor" olur. */
    _bind('engineMotors', function(){
      bindEngineMotors(root, [], { complete: false, configuredEngines: [], completedEngines: [], failedEngines: [], engines: [] });
    });
    /* ⚠️ İşlem listesi TENANT'A BAĞLI DEĞİL (workspace bazlı): sıfır siteli
       kullanıcıda da koşuyor ve dürüst boş-durumunu basıyor. */
    _bind('islemler',     function(){ return bindPanelIslemleri(root); });
    _bind('visibility',   function(){ bindVisibility(root, null, null, null, _visPencere); });
    _bind('actions',      function(){ bindActions(root, null, ''); });
    _bind('iletisim', function(){ return bindIletisim(root); });
    _bind('competitors',  function(){ bindCompetitors(root, null); });
    _bind('portfolio',    function(){ bindPortfolio(root, []); });
    _bind('seo',          function(){ return bindSeo(root, ''); });
    _bind('sorgular',     function(){ return bindSorgular(root, ''); });
    _bind('content',      function(){ bindContent(root, null, ''); });
    _bind('setup',        function(){ bindSetup(root, null); });
    // ⚠️ Boş dalda da: kart içindeki "Grounded taslak üret" gizlenmiyor (gerekçe
    //    wirePanelActions başında), bağsız kalırsa ölü düğme olur.
    _bind('panelActions', function(){ wirePanelActions(root, ''); });
    _bind('admin',        function(){ return bindAdmin(root); });
    const ovAct = byId('ovActList'); if (ovAct) ovAct.innerHTML = '<div class="s" style="padding:10px 2px">Aksiyonlar ilk tam taramadan sonra burada listelenir.</div>';
    dogrulamaSeridiGerekiyorsa(me);
    /* ⚠️ Şerit her turda YENİDEN değerlendiriliyor: müşteri yenileyince aynı
       oturumda kaybolmalı, sayfa yenilemesi beklememeli. */
    paketSuresiUyarisiniKaldir();
    paketSuresiUyarisi(billingStatus && billingStatus.workspace);
    kurulumIzleyicisiniIsle(root, byId);
    _bandGoster = function(){ bindBandiBas(root, byId, _bindFails); };
    if (_bindFails.length) _bandGoster();
    loadNotifications();
    return;
  }
  const primary = (selectedTenantId && tenants.find(function(t){ return t.id===selectedTenantId || t.slug===selectedTenantId; }))
    || tenants.find(t=>typeof t.score==='number') || tenants[0];
  /* ⚠️⚠️ SECILI TENANT KIMLIGI BURADA YAZILIYOR (08-17 hata duzeltmesi).
     Eskiden `primary` YALNIZ bu fonksiyonun icinde hesaplanip ekrana
     basiliyordu; `selectedTenantId` ise kullanici site secicisini ELLE
     degistirene kadar `null` kaliyordu. Sonuc: ust cubukta site GORUNUYOR ama
     o degiskeni okuyan baska bir ekran "site secilmedi" saniyordu.
     Canlida olculdu: ust cubukta site secili gorunurken Studio ekrani
     "Once bir site secin" bos durumunu basiyordu.
     ⚠️ Bu satir davranisi DEGISTIRMIYOR, yalnizca degiskeni GERCEGE
        esitliyor: `primary` zaten ayni tenant, asagidaki tum ekranlar da onu
        kullaniyor. */
  selectedTenantId = primary.id;
  /* ⚠️ ADRES DE BURADA: rapor ekranı `/api/audit`e adres gönderiyor ve bu
     değişken olmadan site listesine ulaşamıyor (liste bu fonksiyonun yerel
     kapsamında). Kimlikle AYNI satır grubunda kalmak zorunda; ayrışırsa ekran
     bir sitenin kimliğiyle başka bir sitenin adresini kullanır. */
  selectedTenantUrl = String(primary.url || '');
  const dom = domainLabel(primary.url) || primary.name || 'site';
  setTxt('tnGreet', dom); setTxt('tnPill', dom); setTxt('mbSiteAd', dom);
  // 6 ekranın hero alt-başlığındaki sabit ".tn-name" → aktif tenant alan adı (sabit bir örnek alan adı değil)
  root.querySelectorAll('.tn-name').forEach(function(el){ el.textContent = dom; });
  // Portföy hero alt-başlığı artık bindPortfolio içinde (boş durumda da doğru olsun diye).
  // 08-14: uydurma nudge bloğu ve "Sektör hedefi %45" satırı artık markup'ta
  // yok (ikisi de burada JS ile gizleniyordu, yani oturumsuz/sıfır siteli
  // kullanıcı onları görüyordu). Gizleme satırlarına gerek kalmadı.
  /* ⚠️ 08-14: "hedefi olmayan .seeall linklerini kaldır" temizliği KALDIRILDI.
     Artık NO-OP: şablondaki yedi `.seeall` öğesinin yedisi de `data-screen`
     taşıyor, yani seçici hiçbir zaman eşleşmiyordu. Dahası tehlikeliydi:
     bağlayıcıların ürettiği yeni `.seeall` öğeleri (ör. taslak satırındaki
     "Sayfayı aç ↗") data-screen taşımıyor ve bu satır onları silebilirdi.
     Bir daha eklenecekse ölü linkleri ÜRETEN yer düzeltilmeli. */
  /* ⚠️⚠️ ÖLÇÜM YOKKEN HALKA "%0" DİYORDU (08-14, üçüncü tur; canlı tarayıcıda
     ölçüldü: sitesi olan ama taraması tamamlanmamış kullanıcıda halka "%0",
     "Bu dönem %0", komşu KPI'ların hepsi dürüstçe tire). Burada
     `Number(primary.score)||0` vardı; sunucu ölçüm yokken `score: null`
     gönderiyor (dashboardController → `latest?.score ?? null`) ve `||0` onu
     sıfıra çeviriyordu. Sınıf `bindVisibility`/`bindCompetitors` ile aynı,
     kapısı da aynı: sayı değilse hüküm yok. */
  /* ⚠️⚠️ SAYFA BAŞLIĞINDAKİ DURUM ROZETİ BURADAN BESLENİYOR (10-04).
     Referansın başlık yanındaki "● Active" rozetinin bizdeki karşılığı seçili
     sitenin ÖLÇÜM TAZELİĞİ; panelin söyleyebileceği tek dürüst durum bu.
     ⚠️ `null` İLE `undefined` AYRI TUTULUYOR: alan gelmemişse (eski sunucu,
        kısmi yanıt) `null` yazılıyor ve rozet "Henüz ölçülmedi" diyor; o cümle
        DOĞRU, çünkü bu uç tarama olmuş bir sitede tarihi gönderiyor. Değişkenin
        başlangıç değeri `undefined` ve orada rozet HİÇ çizilmiyor; gerekçe
        tanımında.
     ⚠️ ROZET SİTE DEĞİŞİNCE DE TAZELENİYOR: bu bağlayıcı tenant değişiminde
        baştan koşuyor, yani ayrı bir tetikleyici gerekmiyor. */
  _panelSonTarama = primary.lastScanAt || null;
  /* Açık ekran hangisiyse onun başlığı tazeleniyor; on iki ekranı birden
     dolaşmak görünmeyen on birini boşuna çizmek olurdu. Hangisinin açık
     olduğunu `ovSwitch` söylüyor (`_acikEkran`); satır içi stilden okumak
     yazım biçimine bağlı ve kırılgan olurdu. */
  if (typeof sayfaBasligiYaz === 'function' && typeof _acikEkran === 'string') sayfaBasligiYaz(_acikEkran);
  const score = (typeof primary.score === 'number' && Number.isFinite(primary.score))
    ? Math.round(Math.max(0, Math.min(100, primary.score)))
    : null;
  /* ⚠️ Yay da çizilmiyor: dolu bir halka "ölçtük ve sıfır çıktı" demektir.
     326,7 = tam çevre, yani stroke-dashoffset'i çevreye eşitlemek yayı
     tamamen gizler (markup varsayılanı da bu). */
  const arc = byId('gaugeArc'); if (arc) arc.setAttribute('stroke-dashoffset', (score===null ? 326.7 : 326.7*(1-score/100)).toFixed(1));
  /* ⚠️ Yüzde işareti artık SPAN'in içinde: markup'ta sabit "32" + dışarıda "%"
     duruyordu, veri gelmeden ekranda "—%" gibi yarım bir değer kalıyordu.
     data-to özniteliği kaldırıldı; prototipin sayaç animasyonu porte
     edilmemişti, yani onu okuyan hiçbir kod yok. */
  const ts = byId('tnScore'); if (ts){ ts.textContent = yuzdeYazi(score); }
  setTxt('gCur', yuzdeYazi(score));
  const delta = (score !== null && typeof primary.comparableDelta==='number') ? Math.round(primary.comparableDelta) : null;
  if (delta!=null){
    setTxt('gPrev', yuzdeYazi(Math.max(0, score-delta)));
    const sd=byId('scoreDelta'); if(sd){ sd.style.display=''; sd.textContent = (delta>=0?'▲ ':'▼ ')+Math.abs(delta); } // tenant-switch'te geri göster
  } else {
    // karşılaştırılabilir delta yok → prototipin statik "4.2"/"%28" değerlerini GÖSTERME
    setTxt('gPrev', '—');
    const sd=byId('scoreDelta'); if(sd) sd.style.display='none';
  }
  const dd = byId('tenantDD');
  if (dd){
    const head = dd.querySelector('.dd-h');
    const add = dd.querySelector('.tadd');
    const curId = primary.slug || primary.id;
    /* ⚠️ Seçicideki skor da `yuzdeYazi`den geçiyor: burada `Number(t.score)||0`
       vardı ve taraması bitmemiş site listede "%0" görünüyordu, oysa Portföy
       tablosu AYNI alan için dürüstçe tire basıyor (bindPortfolio). İki yüzey
       aynı veriyi farklı anlatıyordu. */
    const rows = tenants.map(function(t){ const d=domainLabel(t.url)||t.name||'?'; const ini=String(t.name||d).slice(0,2).toUpperCase(); const sc=yuzdeYazi(t.score); const cur=((t.slug||t.id)===curId); return '<div class="trow'+(cur?' on':'')+'" data-tid="'+esc(t.slug||t.id)+'"><span class="tg">'+(t.logoUrl?'<img src="'+esc(t.logoUrl)+'" alt="" loading="lazy">':esc(ini))+'</span><div class="tn"><b>'+esc(d)+'</b><span>'+esc(sectorLabelTR(t.businessType)||t.city||'')+'</span></div><span class="ts"'+(cur?' style="color:var(--accent)"':'')+'>'+sc+'</span></div>'; }).join('');
    dd.innerHTML = (head?head.outerHTML:'') + rows + (add?add.outerHTML:'');
    // tenant satırına tıkla → aktif tenant değiştir + paneli o tenant için yeniden yükle
    dd.querySelectorAll('.trow[data-tid]').forEach(function(row){
      row.addEventListener('click', function(e){ e.stopPropagation(); dd.classList.remove('open'); const id=row.getAttribute('data-tid'); if(id && id!==curId){ selectedTenantId=id; wireOverviewData(); /* ⚠️ Studio, wireOverviewData'nin yeniden bagladigi ekranlar arasinda DEGIL; ayrica haber vermek sart (08-17). Cagri wireOverviewData'DAN SONRA: `selectedTenantId = yeni; wireOverviewData()` bitisikligini bir nobetci kilitliyor (test/panel-olu-kontroller.test.js). */ if (typeof studioTenantDegisti === 'function') studioTenantDegisti(id); /* ⚠️ Rakip SEO tablosu da `ovSwitch` disinda tazelenmiyor; gerekce rakipSeoTenantDegisti tanimindadir. */ if (typeof rakipSeoTenantDegisti === 'function') rakipSeoTenantDegisti(id); } });
    });
    const addRow = dd.querySelector('.tadd');
    if (addRow) addRow.addEventListener('click', function(e){ e.stopPropagation(); dd.classList.remove('open'); renderAddTenant(); });
  }
  /* ═══════════ KOMUT PALETİNİN SİTE SATIRLARI + CANLI DURUM ROZETİ ═══════════
     İkisi de AYNI listeden (`tenants`) besleniyor ve bilerek burada duruyorlar:
     site listesini zaten bu bağlayıcı çekiyor, ikinci bir istek atmak aynı
     veriyi iki kez getirip iki ayrı bayatlama noktası üretirdi.

     ⚠️⚠️ ROZET SAYI UYDURMUYOR. Rozet markup'ta GİZLİ başlıyor ve içi boş;
        sayı yalnız burada, gerçek liste uzunluğundan yazılıyor. Liste boşsa
        (yeni hesap, hiç site eklenmemiş) rozet gizli KALIYOR: "0 site
        izleniyor" cümlesi doğru ama işe yaramaz, referansın o alandaki işi
        "sistem çalışıyor" demek.
     ⚠️ Metin "izlenen site", "aktif" DEĞİL: bir sitenin izlemede olması onun
        o an taranıyor olması demek değil ve panelin başka hiçbir yerinde
        "aktif site" diye bir durum yok. Referansın "18 agents active"
        cümlesini birebir çevirmek burada yalan olurdu.
     ⚠️ ADRES SATIRINDAKİ `data-tid` SLUG (ya da id) OLMAK ZORUNDA: palet
        tıklaması bu değeri `selectedTenantId`e yazıyor ve uçlar onu
        bekliyor; seçicideki `.trow` ile aynı anahtar kullanılıyor. */
  const paletSiteler = byId('kSiteler');
  if (paletSiteler){
    const curId2 = primary.slug || primary.id;
    paletSiteler.innerHTML = tenants.map(function(t){
      const d = domainLabel(t.url) || t.name || '?';
      const ini = String(t.name || d).slice(0, 2).toUpperCase();
      return '<div class="kitem" data-tid="' + esc(t.slug || t.id) + '" role="option" tabindex="-1">'
        + '<span class="ki">' + esc(ini) + '</span><span class="kt">' + esc(d) + '</span>'
        + ((t.slug || t.id) === curId2 ? '<span class="kk">açık</span>' : '') + '</div>';
    }).join('');
    const bas = document.querySelector('.kcat[data-kcat="site"]');
    if (bas) bas.hidden = tenants.length === 0;
  }
  const rozet = byId('livePill');
  if (rozet){
    const n = tenants.length;
    setTxt('livePillTx', n === 1 ? '1 site izleniyor' : n + ' site izleniyor');
    rozet.hidden = n === 0;
  }
  const tb = byId('tenantBtn');
  // bir kez bağla (tenant-switch wireOverviewData'yı yeniden çalıştırır → listener birikmesin)
  /* ⚠️⚠️ ÜST ÇUBUK AÇILIRLARININ ORTAK YAZICISI KULLANILIYOR (08-31).
     Burada kendi `toggle` kopyası vardı ve diğer iki açılırdan (bildirim,
     profil) habersizdi: ölçüldü, site seçici açılınca bildirim paneli AÇIK
     kalıyor ve ikisi üst üste biniyordu. Yazıcı `wireOverview` içinde
     tanımlı ve `window`a asılı; gerekçesi orada.
     ⚠️ Kendi belge dinleyicisi de KALDIRILDI: `bindTenantPicker` her veri
        turunda koşuyor, yani her turda bir dinleyici daha ekleniyordu.
        Dışarı tıklama artık tek yerde. */
  if (tb && dd && !tb.dataset.wired){
    tb.dataset.wired='1';
    const tgl = function(){
      if (typeof window.acilirAcKapa === 'function'){ window.acilirAcKapa('tenantDD'); return; }
      /* Yedek: yazıcı henüz kurulmadıysa (bu bağlayıcı `wireOverview`den önce
         koşarsa) eski davranış. Diğer açılırları kapatmaz ama seçiciyi
         çalışır bırakır. */
      dd.classList.toggle('open');
      tb.setAttribute('aria-expanded', dd.classList.contains('open')?'true':'false');
    };
    tb.addEventListener('click', function(e){ if (e.target.closest && e.target.closest('#tenantDD')) return; e.stopPropagation(); tgl(); });
    tb.addEventListener('keydown', function(e){ if (e.key==='Enter' || e.key===' '){ e.preventDefault(); tgl(); } });
  }
  const kp=byId('kpiPrompt'); if(kp) kp.textContent='—';
  const ka=byId('kpiAtif'); if(ka) ka.textContent='—';
  /* ⚠️ SPAN'İ SİLME: burada `num.textContent='—'` vardı ve #kpiGap düğümünü
     yok ediyordu; hemen ardından çalışan loadKpis onu bulamadığı için Rakip
     Açığı KPI'ı gerçek veri gelse bile sonsuza kadar "—" kalıyordu. */
  const kg=byId('kpiGap'); if(kg) kg.textContent='—';
  // ── chunk 2: insights + pilot + AI trafik — 4 uç PARALEL (ardışık await'ler yükleme penceresini katlıyordu)
  const tid = primary.slug || primary.id;
  let ins=null, pil=null, insFailed=false;
  const _tidUrl = '/api/v1/insights/'+encodeURIComponent(tid);
  /* ⚠️ PENCERE AÇIKÇA GÖNDERİLİYOR. Eskiden days'siz çağrılıyordu ve sunucu
     varsayılanı 30 gün; oysa Görünürlük ekranındaki seçici "Haftalık" seçili
     açılıyor. Yani kart 7 gün diyor, veri 30 günlüktü. */
  /* ⚠️ AI trafik/tarayıcı reddetmeleri ARTIK SAYILIYOR (08-14): eskiden
     `.catch(()=>null)` ile yutuluyordu ve ekran "Henüz AI tarayıcı/ziyaret
     verisi yok" diyordu, yani uç arızası "veri yok" gibi görünüyordu. */
  let trafikHatasi = false;
  const [_ri, _rpil, traf, crawl] = await Promise.all([
    api(_tidUrl).catch(function(){ insFailed=true; return null; }),
    api(_tidUrl+'/pilot').catch(function(){ return null; }),
    api(_tidUrl+'/ai-traffic?days='+_visPencere).catch(function(){ trafikHatasi=true; return null; }),
    api(_tidUrl+'/ai-crawlers?days='+_visPencere).catch(function(){ trafikHatasi=true; return null; })
  ]);
  if (trafikHatasi) _bindHata('aiTrafik', new Error('AI trafik / tarayıcı uçları yanıt vermedi'));
  ins = _ri; pil = _rpil && _rpil.pilot;
  _lastIns = ins; _lastTid = tid; // dönem-toggle (loadKpis/setVisPeriod) için erkenden sakla
  if (ins){
    /* 08-14: burada okunmayan bir `cs` değişkeni vardı (clientScore yoksa
       tenant skoruna düşüyordu). Hiçbir yerde kullanılmıyordu; ölçüm-yokluğu
       düzeltmesinde yanlışlıkla "sıfıra düşür" desenine örnek olmasın diye
       silindi. */
    // KPI'lar (taranan prompt / atıf / rakip açığı) dönem-pencereli → /kpis (varsayılan Haftalık=7).
    // Overview "Haftalık/Aylık" toggle'ı (ovSeg) bu pencereyi değiştirir.
    loadKpis(tid, 7);
    const weeks = ins.timeline && Array.isArray(ins.timeline.weeks) ? ins.timeline.weeks : [];
    /* ⚠️⚠️ SERİ TEK PARÇADA SÜZÜLÜYOR, DEĞER VE ETİKET BİRLİKTE. Eski kod
       yalnız sayıları süzüyordu (`pts`) ve haftaların kendisi (`weeks`)
       süzülmemiş hâlde kalıyordu; ölçümü olmayan tek bir hafta, etiketlerle
       değerleri BİR İNDEKS KAYDIRIRDI. Bugün etiket kullanılmadığı için
       belirti vermiyordu, X ekseni eklenince verecekti. */
    const seri = weeks
      .filter(function(w){ return typeof w.clientScore === 'number'; })
      .map(function(w){ return { deger: w.clientScore, etiket: String((w && w.label) || '') }; });
    const pts = seri.map(function(x){ return x.deger; });
    if (pts.length>=2){
      kartVeriDurumu(root.querySelector('.areawrap')); // veri-fakiri tenant'tan geçişte gövdeyi geri getir
      const X0=40,X1=720,Y0=40,Y1=230;
      const xf=function(i){ return X0+(i/(pts.length-1))*(X1-X0); };
      const yf=function(v){ return Y1-(Math.max(0,Math.min(100,v))/100)*(Y1-Y0); };
      let line=''; for(let i=0;i<pts.length;i++){ line+=(i?' L':'M')+xf(i).toFixed(1)+','+yf(pts[i]).toFixed(1); }
      const area=line+' L'+xf(pts.length-1).toFixed(1)+','+Y1+' L'+xf(0).toFixed(1)+','+Y1+' Z';
      const paths=root.querySelectorAll('.areawrap svg path');
      if(paths[0]) paths[0].setAttribute('d', area);
      if(paths[1]) paths[1].setAttribute('d', line);
      /* Eski işaret noktası ve kesik çizgisi (markup'ta sabit duran çift)
         gizleniyor; seçim katmanı kendi `#chartCross` / `#chartHot` çiftini
         kullanıyor. */
      root.querySelectorAll('.areawrap svg circle:not(#chartHot)').forEach(function(c){ c.style.display='none'; });
      root.querySelectorAll('.areawrap svg line[stroke-dasharray]:not(#chartCross)').forEach(function(l){ l.style.display='none'; });
      grafigiKur(root, seri, { X0: X0, X1: X1, Y0: Y0, Y1: Y1 });
    } else {
      /* ⚠️ İki ayrı sebep, iki ayrı cümle: hiç tarama yok mu, yoksa taramalar
         tek haftaya mı sıkışmış? İkincisi kafa karıştırıcı olan: kullanıcı üç
         tarama yaptığı hâlde grafik gelmiyor ve sebebi görünmüyor. */
      setTxt('actBig','—');
      const adEl0=byId('actDelta'); if(adEl0) adEl0.hidden=true;
      /* Trend yokken kıyas da yok: "şuna göre değişti" diyecek ikinci bir
         ölçüm yok ve boş bir satır bırakmak kart boşluğunu açıklamazdı. */
      const kiyas0=byId('actKiyas'); if(kiyas0) kiyas0.hidden=true;
      grafigiKur(root, [], null);
      kartBosDurum(root.querySelector('.areawrap'), weeks.length
        ? 'Trend çizgisi için en az iki FARKLI hafta gerekiyor; şu ana kadar tek hafta ölçüldü. Aynı hafta içinde tekrar taramak yeni nokta üretmiyor, ikinci nokta gelecek haftanın taramasıyla geliyor.'
        : 'İlk tarama tamamlanınca görünürlük trendi burada çizilmeye başlıyor.');
    }
  }
  if (!ins){ kartBosDurum(root.querySelector('.areawrap'), 'Görünürlük verisi şu an alınamadı. Bağlantı düzelince trend burada çizilir.'); }
  const before = (pil && typeof pil.beforePct==='number') ? pil.beforePct : (primary.result && primary.result.beforePct);
  const after = (pil && typeof pil.afterPct==='number') ? pil.afterPct : (primary.result && primary.result.afterPct);
  const caseEl = root.querySelector('.case');
  if (typeof before==='number' && typeof after==='number'){
    kartVeriDurumu(caseEl); // geçişte gövdeyi geri getir
    const cns = root.querySelectorAll('.case .cside .cn');
    if(cns[0]) cns[0].textContent='%'+Math.round(before);
    if(cns[1]) cns[1].textContent='%'+Math.round(after);
    const liftDelta = Math.round(after-before);
    const engCount = (pil && pil.engineCount) || (ins && Array.isArray(ins.engines) ? ins.engines.length : 0);
    const lsum = byId('liftSummary');
    if (lsum) lsum.innerHTML = (engCount?engCount+' motorda doğrulandı · ':'')+'<b style="color:var(--'+(liftDelta>=0?'pos':'neg')+')">'+(liftDelta>=0?'+':'')+liftDelta+' puan</b>';
    // Rozet: statik "VERIFIED" yerine gerçek ölçüm yönü (pozitif=Doğrulandı, negatif=düşüş)
    const lb = byId('liftBadge');
    if (lb){ if(liftDelta>=0){ lb.className='badge ok'; lb.innerHTML='<span class="pt"></span>Doğrulandı'; } else { lb.className='badge warn'; lb.innerHTML='<span class="pt"></span>Ölçüldü · düşüş'; } }
  } else if (caseEl){
    kartBosDurum(caseEl, 'Doğrulanmış artış, bir iyileştirme yayına alındıktan 7 gün sonra önce/sonra ölçümü tamamlanınca burada çıkıyor.');
    /* ⚠️ 2026-10-02: ROZET DE YAZILIYOR. Kartın gövdesi boş-durum cümlesine
       dönüyordu ama başlıktaki rozet markup'tan gelen `—` ile kalıyordu, yani
       kart "bir şey hesaplanamadı" gibi okunuyordu. Rozet artık bekleme
       durumunu söylüyor; sayı ya da yön UYDURMUYOR. */
    const lbBos = byId('liftBadge');
    if (lbBos){ lbBos.className = 'badge no'; lbBos.innerHTML = '<span class="pt"></span>Ölçüm bekliyor'; }
    const lsumBos = byId('liftSummary');
    if (lsumBos) lsumBos.textContent = '';
  }
  /* ── chunk 2b: Öncelikli Aksiyonlar (coaching.actions)
     ⚠️ 08-14: HEDEF ARTIK #ovActList. Eskiden ilk `.act` öğesi bulunup
        ebeveyn kart doldruluyordu; prototipin sahte `.act` satırları
        markup'tan çıkınca o seçici hiçbir şey bulamaz olurdu. Ayrıca
        `if (ins && …)` dışında bir else yoktu, yani coaching gelmeyen
        tenant'ta sahte satırlar olduğu gibi kalıyordu. */
  const ovActList = byId('ovActList');
  if (ovActList){
    const acts = (ins && ins.coaching && Array.isArray(ins.coaching.actions)) ? ins.coaching.actions.slice() : [];
    acts.sort(function(a,b){ return ((a.done?1:0)-(b.done?1:0)) || (taskPriorityMeta(a).rank - taskPriorityMeta(b).rank); });
    /* ⚠️ Satır çizimi `actionItemHtml`e devredildi: kutucuk artık uca bağlı bir
       düğme (`aksiyonKutucugu`) ve üç yüzeyin de aynı parçayı kullanması şart,
       yoksa Genel Bakış'taki kutucuk yine ölü kalırdı. */
    const itemsHtml = acts.slice(0,4).map(actionItemHtml).join('');
    ovActList.innerHTML = itemsHtml || '<div class="s" style="padding:10px 2px">Aksiyonlar ilk tam taramadan sonra burada listelenir.</div>';
  }
  // ── chunk 3: Pazar Payı (SoV, competitors'tan). Rakip verisi yoksa (ör. insights hatası → ins=null)
  // prototipin sahte satırlarını ("Northwind %44 ▲önde") GÖSTERME → kartı gizle (dürüst ölçüm).
  const sov = byId('sovBody');
  /* ⚠️ 08-16: burada bir `sovCard` değişkeni vardı ve kartı `display:none`
     yapıyordu; artık kart duruyor, gövdesi `kartBosDurum` ile açıklamaya
     dönüyor. Kartı komple gizleyen deseni geri getirme, ekranda delik açar. */
  if (ins && Array.isArray(ins.competitors) && ins.competitors.length){
    kartVeriDurumu(sov);
    /* ⚠️⚠️ "SİZ %0" BURADA DA VARDI (08-14, üçüncü tur). `clientScore` null
       gelince `score`a düşülüyordu, o da `Number(primary.score)||0` ile zaten
       sıfıra çekilmişti; sonuç, hiç ölçülmemiş kullanıcının SoV kartında
       "Siz %0" satırıydı. Ortak kapı `olculduMu`; ölçüm yoksa kendi satırımızı
       çizmiyoruz (rakip skorları gerçek, onlar kalıyor). */
    const olcum = olculduMu(ins);
    const clientScoreV = olcum ? Math.round(ins.clientScore) : null;
    if (sov){
      const clientDom = domainLabel(primary.url) || primary.name || 'Siz';
      /* KRİTİK: 08-15: RAKİP SATIRLARI DA ÖLÇÜM SÜZGECİNDEN GEÇİYOR. `Number(c.score)
         ||0` yüzünden SEO paketinde (rakip anılma taraması hiç koşmuyor, sunucu
         score:null gönderiyor) üç rakip de "%0" çubuğuyla çiziliyordu. Kendi
         satırımız için kapatılan kapı rakip satırları için AÇIK kalmıştı. */
      const rivals = olculenRakipler(ins).map(function(c){ return {name:c.name||domainLabel(c.url)||'?', score:Math.round(rakipSkoru(c)), you:false}; });
      const rows = (olcum ? [{name:clientDom, score:clientScoreV, you:true}] : []).concat(rivals);
      rows.sort(function(a,b){ return b.score-a.score; });
      const max = Math.max.apply(null, [1].concat(rows.map(function(r){ return r.score; })));
      /* ⚠️ RENK `--sub`, `--faint` DEĞİL ve bu TARAYICIDA ÖLÇÜLDÜ: komşu `.tiny`
         notlar `--faint` kullanıyor ama o token beyaz kart üstünde 2,60 veriyor
         (AA eşiği 4,5). `--sub` aynı zeminde 4,83. Kalıcı bir açıklama metni
         okunabilir olmak zorunda; komşularıyla birebir aynı tonda olmak
         zorunda değil. */
      const notSatirlari = [];
      if (!olcum) notSatirlari.push('Kendi skorun ilk tam tarama tamamlanınca bu listeye eklenir.');
      const olculmeyenSayisi = ins.competitors.length - rivals.length;
      if (olculmeyenSayisi > 0) notSatirlari.push(rakipAiOlculuyorMu(ins) === false
        ? olculmeyenSayisi + ' rakip listede takip ediliyor; AI skorları bu pakette ölçülmüyor.'
        : olculmeyenSayisi + ' rakibin ilk ölçümü henüz tamamlanmadı.');
      const notu = notSatirlari.length
        ? '<div class="tiny" style="color:var(--sub);padding:8px 2px">'+esc(notSatirlari.join(' '))+'</div>'
        : '';
      sov.innerHTML = rows.map(function(r){
        return sovSatiriHtml({
          ad: r.name, skor: r.score, max: max, siz: r.you,
          onde: !r.you && clientScoreV !== null && r.score > clientScoreV,
        });
      }).join('') + notu;
    }
    /* KRİTİK: "+42 ÖNDE" ROZETİ ÖLÇÜLMEMİŞ RAKİBE KARŞI BASILIYORDU (08-15). Sunucu
       hiç taranmış rakip yokken ortalamayı 0 kabul ediyor, clientGap de
       42 - 0 = 42 geliyordu; ekranda ölçülmüş bir üstünlük gibi duruyordu.
       Rozet artık iki taraf da ölçüldüyse çiziliyor, değilse sebebiyle
       nötrleniyor (tenant değişiminde eski değerde de kalmıyor). */
    const gapEl = byId('sovGap');
    const fark = rakipFarki(ins);
    if (gapEl && fark !== null){
      gapEl.className = 'badge ' + (fark>=0?'ok':'no');
      gapEl.removeAttribute('style');
      gapEl.innerHTML = '<span class="pt"></span>'+(fark>=0?('+'+fark+' önde'):(fark+' açık'));
    } else {
      rakipFarkRozetiniNotrle(gapEl, ins);
    }
  } else if (sov){
    kartBosDurum(sov, 'Pazar payı için rakip gerekiyor; bu siteye henüz rakip eklenmemiş. Rakip ekleyince aynı sorgularda sen ve rakiplerin yan yana ölçülür.');
  }
  // 08-14: burada "Son Atıflar" kartını gizleyen satır vardı; kartın kendisi
  // markup'tan kaldırıldı (uydurma 5 satır + besleyen uç yok), gizlemeye de
  // gerek kalmadı.
  // ── Ekran bağlayıcıları. HER BİRİ BAĞIMSIZ İZOLE.
  //
  // ⚠️ NEDEN: bu 12 çağrı eskiden korumasız, arka arkaya yapılıyordu ve iskeleti kapatan
  // REVEAL satırı hepsinin başarılı bitmesine bağlıydı. Tek bir bind fırlatınca REVEAL'e
  // HİÇ ULAŞILAMIYOR → panel SONSUZA KADAR iskelette kalıyor: kullanıcı yalnız gri kutular
  // görüyor, ne veri ne hata mesajı var, sayfayı yenilemek de çözmüyor. (2026-08-01'de
  // canlıda bu haliyle gözlendi.) Bir ekranın bozuk verisi TÜM paneli karartmamalı.
  //
  // Aynı ilke edge worker'da da uygulandı (bkz. workers/geo-inject-worker.js): bizim
  // eklediğimiz hiçbir şey kullanıcının gördüğü şeyi komple düşürmesin.
  //
  // Hata YUTULMUYOR: konsola tam hata nesnesiyle yazılır ve görünür banner çıkar
  // (async reddetmeler dâhil; koşucu fonksiyonun başında tanımlı).
  // ── per-engine motor (gerçek veri: ins.engines) — overview bar listesi + visibility eng-grid
  /* ⚠️ `measurement` DE GEÇİYOR: motor listesi "kim koştu"yu söylüyor, kapsam
     "kim koşamadı"yı. İkisi ayrı verilmezse eksik tarama tam görünüyor. */
  _bind('engineMotors', function(){ bindEngineMotors(root, ins && Array.isArray(ins.engines) ? ins.engines : [], ins && ins.measurement, ins); });
  /* ⚠️ AI ölçümü pakette kapalıysa Genel Bakış'ın AI kartları (halka, motor
     barları, atıf KPI'ları) kalıcı olarak boş kalıyor. Sebebi ekranın en üstünde
     söylüyoruz; kilit bilinmiyorsa hiçbir şey basılmıyor (bkz. aiOlcumuKilitli). */
  /* ⚠️⚠️ HEDEF `#fullView`, `.screen-body` DEĞİL (tarayıcıda ölçüldü, 08-14):
     Genel Bakış ekranının `.screen-body` kabı YOK; diğer 12 ekranın aksine
     içeriği doğrudan `.cols#fullView` içinde. İlk sürüm `.screen-body`
     arıyordu ve seçici hiçbir şey bulamadığı için not SESSİZCE BASILMIYORDU
     (başlık değişiyordu, yani kusur ekranda yarım görünüyordu). */
  _bind('aiKilit',      function(){ aiKilitNotunuYaz(root.querySelector('.screen[data-screen="overview"] #fullView'), ins); });
  _bind('islemler',     function(){ return bindPanelIslemleri(root); });
  // ── Görünürlük ekranı alt-sekmeleri (gerçek veri: ins.coaching.* + AI trafik uçları — yukarıda paralel çekildi)
  _bind('visibility', function(){ bindVisibility(root, ins, traf, crawl, _visPencere, trafikHatasi); });
  _lastIns = ins; _lastTid = tid; // dönem-toggle için sakla
  // ── Aksiyonlar + Rakipler + Portföy ekranları (gerçek veri: ins.coaching / ins.competitors / tenants)
  _bind('actions',     function(){ bindActions(root, ins, tid); });
  _bind('iletisim', function(){ return bindIletisim(root); });
  _bind('competitors', function(){ bindCompetitors(root, ins); });
  _bind('portfolio',   function(){ bindPortfolio(root, tenants); });
  // ── SEO ekranı (ağır 5 uç → arka planda, overview'i bloklamaz)
  _bind('seo',         function(){ return bindSeo(root, tid); });
  /* Sayfa denetimi AYRI baglaniyor ve UC CAGIRMIYOR: yalnizca formu kuruyor,
     denetim kullanici "Denetle" deyince kosuyor. bindSeo'nun icine konsaydi
     onun bes ucluk yukune gereksizce baglanirdi.
     Adres on doldurmak icin aktif tenant'in adresi geciriliyor. */
  _bind('sayfaDenetimi', function(){ return bindSayfaDenetimi(root, tid, primary && primary.url); });
  // ── Sorgu yönetimi (GET/PUT /queries + regenerate/restore)
  _bind('sorgular',    function(){ return bindSorgular(root, tid); });
  // ── İçerik ekranı (fırsatlar/taslaklar ins'ten; boost geçmişi ayrı uçtan)
  _bind('content',     function(){ bindContent(root, ins, tid); });
  // ── Kurulum ekranı (gerçek edge-key API + bağlantı bilgileri; injector id ile)
  _bind('setup',       function(){ bindSetup(root, primary); });
  // ── Profil + Ayarlar ekranları (gerçek /auth/me + change-password/2fa/delete/invite)
  _bind('account',     function(){ bindAccount(root, me); });
  // ── Faturalandırma ekranı (gerçek /billing/status + Iyzico checkout)
  _bind('billing',     function(){ return bindBilling(root, billingStatus, billingHata); });
  // ── Aksiyon butonları (Dışa Aktar / GSC bağla) — gerçek uçlar
  _bind('panelActions',function(){ wirePanelActions(root, tid); });
  _bind('admin',       function(){ return bindAdmin(root); }); // ADMIN ise admin ekranını veriyle doldurur
  // ── REVEAL: bind'ler bitti (biri patlamış OLSA BİLE) → skeleton'ı kapat, gerçek veriyi göster.
  if(_sk) _sk.style.display='none';
  if(_fv) _fv.style.display='';
  // Bind patladıysa SESSİZ KALMA: hangi ekranın bozulduğunu adıyla söyle.
  // ⚠️ `_bandGoster` REVEAL'den SONRA atanıyor: async bind'ler saniyeler sonra
  //    reddedebiliyor ve bandın o zaman da çıkması gerekiyor.
  _bandGoster = function(){ bindBandiBas(root, byId, _bindFails); };
  if (_bindFails.length) _bandGoster();
  /* ── insights çekilemedi (API hatası).
     ⚠️⚠️ İKİ İŞ BİRDEN, ve ikincisi 08-14'ün üçüncü turunda eklendi: bant TEK
        BAŞINA yetmiyordu. Bağlayıcılar `ins=null` ile koşup "Henüz ölçüm yok",
        "Karşılaştırma ilk tam taramadan sonra görünür", "Şu an açık aksiyon
        yok" basıyordu; kullanıcı Genel Bakış'tan çıkınca bandı da göremediği
        için ölçülmüş tenant "hiç taranmamış" görünüyordu. Gerekçenin tamamı
        `gorunurlukEkranlariniHataylaDoldur` başında.
     ⚠️ Bağlayıcılardan SONRA: hepsi senkron yazıyor. */
  if (insFailed){
    gorunurlukEkranlariniHataylaDoldur(root, function(){ wireOverviewData(); });
    const _serit = bantSeridi(root);
    if (_serit && !byId('insErr')){
      _serit.insertAdjacentHTML('beforeend',
        '<div id="insErr" class="card" style="grid-column:1/-1; display:flex; align-items:center; justify-content:space-between; gap:12px; padding:14px 18px; margin-top:16px">'
        + '<span style="font-size:13px; color:var(--sub)"><b style="color:var(--ink)">Görünürlük verileri yüklenemedi.</b> Bu ekranlardaki ölçümler eksik görünüyor; geçici bir sorun olabilir.</span>'
        + '<button class="btn btn-ink" id="insRetry" style="flex:none">Tekrar dene</button></div>');
      const ir=byId('insRetry'); if(ir) ir.onclick=function(){ const b=byId('insErr'); if(b) b.remove(); wireOverviewData(); };
    }
  }
  /* ── "Kurulum hazırlanıyor" izleyicisi DOLU DALDA DA çalışıyor (08-14).
     ⚠️ Portföy → "Yeni tenant" ile ikinci siteyi ekleyen kullanıcı buraya
        düşüyor; izleyici yalnız boş dalda okunduğu için yeni site listede
        görünmüyor ve kendiliğinden de gelmiyordu. Gerekçenin tamamı
        yardımcının başında.
     ⚠️ REVEAL'den SONRA: bant ekran-bağımsız şeride giriyor (`bantSeridi`),
        panelin görünür hâle gelmesini bekliyor. */
  kurulumIzleyicisiniIsle(root, byId, { tenants: tenants });
  // ── Topbar bildirim zili (gerçek uyarılar)
  loadNotifications();
  /* ── Doğrulama şeridi: SİTESİ OLAN kullanıcı için de geçerli.
     Panel uçları 08-14'te doğrulama zorunluluğundan gevşetildi; hatırlatmanın
     tek kaynağı olan 403 artık gelmiyor, yani şerit hiç çıkmıyordu. Şart
     `me.user.emailVerifiedAt`, gerekçesi yardımcının başında. */
  dogrulamaSeridiGerekiyorsa(me);
    /* ⚠️ Şerit her turda YENİDEN değerlendiriliyor: müşteri yenileyince aynı
       oturumda kaybolmalı, sayfa yenilemesi beklememeli. */
    paketSuresiUyarisiniKaldir();
    paketSuresiUyarisi(billingStatus && billingStatus.workspace);
  // ── Yapısal Sinyal kartı (overview): gerçek injector durumu + son boost verdict
  // ⚠️ Üç durumlu okuma (deployDurumu); boolean `deployNeeded` "varlık yok"u
  //    "canlı" diye gösteriyordu, gerekçe yardımcının başında.
  /* ⚠️⚠️ FREE'DE KART HİÇ GÖSTERİLMİYOR. Katalogda ücretsiz kademe
     `injector:false` + `boostRuns:0`, yani kartın iki satırı da kullanıcının
     YAPAMAYACAĞI işlerin durumunu anlatıyordu ve altındaki düğme onu
     kullanamayacağı bir ekrana çağırıyordu. Kullanıcı bildirdi.
     ⚠️ `style.display` kullanılıyor, `hidden` DEĞİL: bu depoda `[hidden]`ın bir
        sınıf kuralıyla (`display:...`) sessizce ezildiği bir kez ölçüldü
        (`.okami-onb .btn`), panelin kendi kalıbı da `style.display='none'`.
     ⚠️ Erken dönüş boost-runs isteğini de ATLIYOR: FREE'de o uç zaten boş
        dönecek ve her panel açılışında bir istek boşa gidiyordu. */
  const sigKart = byId('sigCard');
  /* ⚠️⚠️ KARAR KADEMEDEN DEĞİL ETKİN LİMİTTEN (2026-08-22 denetim bulgusu).
     Kart yalnız `plan === 'FREE'` ise gizleniyordu; `seo-danismanlik` kademesi
     PRO olduğu için kart GÖRÜNÜYOR, oysa o pakette `injector:false` ve
     `boostRuns:0`. Ölçülen sonuç: ₺10.000'lik SEO müşterisi, satın ALMADIĞI bir
     özellik için amber "Beklemede" rozeti ve "Siteye bağlantı: Kurulmadı"
     satırı görüyor; altındaki tek düğme de kilitli bir ekrana gidiyor.
     Kartı FREE'de gizleme gerekçesi zaten yukarıda yazılı ve harfi harfine
     burada da geçerli. Ayrıca "Henüz iyileştirme yok" cümlesi, "bu pakette boost yok"
     gerçeğini "henüz yapmadın" diye sunuyordu: veri yokluğunu ölçüm gibi
     sunmak, bu deponun tekrarlayan sınıfı.
     ⚠️ `panelOzellikAcik` `/billing/status`ten gelen ETKİN limitleri okuyor,
        yani paket övergüsünü de kapsıyor; kademe tek başına yetmiyor. */
  const injectorKapali = panelOzellikAcik('injector') === false;
  if (ucretsizPlanMi(me) || injectorKapali) {
    if (sigKart) sigKart.style.display = 'none';
    return;
  }
  if (sigKart) sigKart.style.display = '';
  const sigD = deployDurumu(primary);
  const sigBadge = byId('sigBadge'); if (sigBadge){ sigBadge.className='badge '+(sigD.ton||''); sigBadge.innerHTML='<span class="pt"></span>'+esc(sigD.etiket); }
  const sigInj = byId('sigInjector'); if (sigInj) sigInj.textContent = sigD.kisa;
  (async function(){
    const vEl = byId('sigVerdict'); if (!vEl) return;
    try {
      const r = await api('/api/tenants/'+encodeURIComponent(tid)+'/boost-runs');
      const runs = (r && r.boostRuns) || [];
      if (runs.length){
        const x = boostDurumu(runs[0].status);   // eşleme tek yerde (gerekçe orada)
        vEl.outerHTML = '<span id="sigVerdict" class="badge '+x[1]+'" style="padding:2px 9px"><span class="pt"></span>'+esc(x[0])+'</span>';
      } else { vEl.textContent = 'Henüz iyileştirme yok'; }
    } catch { /* sessiz */ }
  })();
}

/* ═══════ MOTOR LOGOLARI (09-01, kullanıcı isteği: "şunların logolarını hallet") ═══════
   Harf kutuları ("G", "AO", "Co"...) yerine gerçek marka işaretleri.
   KAYNAK VE LİSANS: @lobehub/icons-static-svg v1.94.0, MIT (ölçüldü: paket
   package.json'ı). Simple Icons KULLANILAMADI: openai/grok/copilot oradan
   kaldırılmış (404 ölçüldü). Varlık kuralı: yalnız açık-ticari lisans.
   ⚠️ Path'ler PAKETTEN AYNEN alındı, elle çizilmedi: yanlış çizilmiş bir
      marka logosu, logo hiç olmamasından kötü.
   ⚠️ Hepsi 24x24 viewBox + tek renk (currentColor): rozet zemini marka
      rengi, logo beyaz. Google 4 parçalı (G harfi), dizi olarak duruyor.
   ⚠️ AI Overviews ve AI Mode İKİSİ DE Google logosu taşıyor; ayrım etiketle
      (satırda ad zaten yazıyor). İki ayrı uydurma varyant çizmek yanlış olurdu. */
const MOTOR_LOGOLARI = {
  openai: 'M9.205 8.658v-2.26c0-.19.072-.333.238-.428l4.543-2.616c.619-.357 1.356-.523 2.117-.523 2.854 0 4.662 2.212 4.662 4.566 0 .167 0 .357-.024.547l-4.71-2.759a.797.797 0 00-.856 0l-5.97 3.473zm10.609 8.8V12.06c0-.333-.143-.57-.429-.737l-5.97-3.473 1.95-1.118a.433.433 0 01.476 0l4.543 2.617c1.309.76 2.189 2.378 2.189 3.948 0 1.808-1.07 3.473-2.76 4.163zM7.802 12.703l-1.95-1.142c-.167-.095-.239-.238-.239-.428V5.899c0-2.545 1.95-4.472 4.591-4.472 1 0 1.927.333 2.712.928L8.23 5.067c-.285.166-.428.404-.428.737v6.898zM12 15.128l-2.795-1.57v-3.33L12 8.658l2.795 1.57v3.33L12 15.128zm1.796 7.23c-1 0-1.927-.332-2.712-.927l4.686-2.712c.285-.166.428-.404.428-.737v-6.898l1.974 1.142c.167.095.238.238.238.428v5.233c0 2.545-1.974 4.472-4.614 4.472zm-5.637-5.303l-4.544-2.617c-1.308-.761-2.188-2.378-2.188-3.948A4.482 4.482 0 014.21 6.327v5.423c0 .333.143.571.428.738l5.947 3.449-1.95 1.118a.432.432 0 01-.476 0zm-.262 3.9c-2.688 0-4.662-2.021-4.662-4.519 0-.19.024-.38.047-.57l4.686 2.71c.286.167.571.167.856 0l5.97-3.448v2.26c0 .19-.07.333-.237.428l-4.543 2.616c-.619.357-1.356.523-2.117.523zm5.899 2.83a5.947 5.947 0 005.827-4.756C22.287 18.339 24 15.84 24 13.296c0-1.665-.713-3.282-1.998-4.448.119-.5.19-.999.19-1.498 0-3.401-2.759-5.947-5.946-5.947-.642 0-1.26.095-1.88.31A5.962 5.962 0 0010.205 0a5.947 5.947 0 00-5.827 4.757C1.713 5.447 0 7.945 0 10.49c0 1.666.713 3.283 1.998 4.448-.119.5-.19 1-.19 1.499 0 3.401 2.759 5.946 5.946 5.946.642 0 1.26-.095 1.88-.309a5.96 5.96 0 004.162 1.713z',
  gemini: 'M20.616 10.835a14.147 14.147 0 01-4.45-3.001 14.111 14.111 0 01-3.678-6.452.503.503 0 00-.975 0 14.134 14.134 0 01-3.679 6.452 14.155 14.155 0 01-4.45 3.001c-.65.28-1.318.505-2.002.678a.502.502 0 000 .975c.684.172 1.35.397 2.002.677a14.147 14.147 0 014.45 3.001 14.112 14.112 0 013.679 6.453.502.502 0 00.975 0c.172-.685.397-1.351.677-2.003a14.145 14.145 0 013.001-4.45 14.113 14.113 0 016.453-3.678.503.503 0 000-.975 13.245 13.245 0 01-2.003-.678z',
  claude: 'M4.709 15.955l4.72-2.647.08-.23-.08-.128H9.2l-.79-.048-2.698-.073-2.339-.097-2.266-.122-.571-.121L0 11.784l.055-.352.48-.321.686.06 1.52.103 2.278.158 1.652.097 2.449.255h.389l.055-.157-.134-.098-.103-.097-2.358-1.596-2.552-1.688-1.336-.972-.724-.491-.364-.462-.158-1.008.656-.722.881.06.225.061.893.686 1.908 1.476 2.491 1.833.365.304.145-.103.019-.073-.164-.274-1.355-2.446-1.446-2.49-.644-1.032-.17-.619a2.97 2.97 0 01-.104-.729L6.283.134 6.696 0l.996.134.42.364.62 1.414 1.002 2.229 1.555 3.03.456.898.243.832.091.255h.158V9.01l.128-1.706.237-2.095.23-2.695.08-.76.376-.91.747-.492.584.28.48.685-.067.444-.286 1.851-.559 2.903-.364 1.942h.212l.243-.242.985-1.306 1.652-2.064.73-.82.85-.904.547-.431h1.033l.76 1.129-.34 1.166-1.064 1.347-.881 1.142-1.264 1.7-.79 1.36.073.11.188-.02 2.856-.606 1.543-.28 1.841-.315.833.388.091.395-.328.807-1.969.486-2.309.462-3.439.813-.042.03.049.061 1.549.146.662.036h1.622l3.02.225.79.522.474.638-.079.485-1.215.62-1.64-.389-3.829-.91-1.312-.329h-.182v.11l1.093 1.068 2.006 1.81 2.509 2.33.127.578-.322.455-.34-.049-2.205-1.657-.851-.747-1.926-1.62h-.128v.17l.444.649 2.345 3.521.122 1.08-.17.353-.608.213-.668-.122-1.374-1.925-1.415-2.167-1.143-1.943-.14.08-.674 7.254-.316.37-.729.28-.607-.461-.322-.747.322-1.476.389-1.924.315-1.53.286-1.9.17-.632-.012-.042-.14.018-1.434 1.967-2.18 2.945-1.726 1.845-.414.164-.717-.37.067-.662.401-.589 2.388-3.036 1.44-1.882.93-1.086-.006-.158h-.055L4.132 18.56l-1.13.146-.487-.456.061-.746.231-.243 1.908-1.312-.006.006z',
  perplexity: 'M19.785 0v7.272H22.5V17.62h-2.935V24l-7.037-6.194v6.145h-1.091v-6.152L4.392 24v-6.465H1.5V7.188h2.884V0l7.053 6.494V.19h1.09v6.49L19.786 0zm-7.257 9.044v7.319l5.946 5.234V14.44l-5.946-5.397zm-1.099-.08l-5.946 5.398v7.235l5.946-5.234V8.965zm8.136 7.58h1.844V8.349H13.46l6.105 5.54v2.655zm-8.982-8.28H2.59v8.195h1.8v-2.576l6.192-5.62zM5.475 2.476v4.71h5.115l-5.115-4.71zm13.219 0l-5.115 4.71h5.115v-4.71z',
  grok: 'M9.27 15.29l7.978-5.897c.391-.29.95-.177 1.137.272.98 2.369.542 5.215-1.41 7.169-1.951 1.954-4.667 2.382-7.149 1.406l-2.711 1.257c3.889 2.661 8.611 2.003 11.562-.953 2.341-2.344 3.066-5.539 2.388-8.42l.006.007c-.983-4.232.242-5.924 2.75-9.383.06-.082.12-.164.179-.248l-3.301 3.305v-.01L9.267 15.292M7.623 16.723c-2.792-2.67-2.31-6.801.071-9.184 1.761-1.763 4.647-2.483 7.166-1.425l2.705-1.25a7.808 7.808 0 00-1.829-1A8.975 8.975 0 005.984 5.83c-2.533 2.536-3.33 6.436-1.962 9.764 1.022 2.487-.653 4.246-2.34 6.022-.599.63-1.199 1.259-1.682 1.925l7.62-6.815',
  copilot: 'M9 23l.073-.001a2.53 2.53 0 01-2.347-1.838l-.697-2.433a2.529 2.529 0 00-2.426-1.839h-.497l-.104-.002c-4.485 0-2.935-5.278-1.75-9.225l.162-.525C2.412 3.99 3.883 1 6.25 1h8.86c1.12 0 2.106.745 2.422 1.829l.715 2.453a2.53 2.53 0 002.247 1.823l.147.005.534.001c3.557.115 3.088 3.745 2.156 7.206l-.113.413c-.154.548-.315 1.089-.47 1.607l-.163.525C21.588 20.01 20.116 23 17.75 23h-8.75zm8.22-15.89l-3.856.001a2.526 2.526 0 00-2.35 1.615L9.21 15.04a2.529 2.529 0 01-2.43 1.847l3.853.002c1.056 0 1.992-.661 2.361-1.644l1.796-6.287a2.529 2.529 0 012.43-1.848z',
  google: ['M23 12.245c0-.905-.075-1.565-.236-2.25h-10.54v4.083h6.186c-.124 1.014-.797 2.542-2.294 3.569l-.021.136 3.332 2.53.23.022C21.779 18.417 23 15.593 23 12.245z', 'M12.225 23c3.03 0 5.574-.978 7.433-2.665l-3.542-2.688c-.948.648-2.22 1.1-3.891 1.1a6.745 6.745 0 01-6.386-4.572l-.132.011-3.465 2.628-.045.124C4.043 20.531 7.835 23 12.225 23z', 'M5.84 14.175A6.65 6.65 0 015.463 12c0-.758.138-1.491.361-2.175l-.006-.147-3.508-2.67-.115.054A10.831 10.831 0 001 12c0 1.772.436 3.447 1.197 4.938l3.642-2.763z', 'M12.225 5.253c2.108 0 3.529.892 4.34 1.638l3.167-3.031C17.787 2.088 15.255 1 12.225 1 7.834 1 4.043 3.469 2.197 7.062l3.63 2.763a6.77 6.77 0 016.398-4.572z'],
};
/** Rozet içeriği: logosu olan motor SVG, olmayan harf (fail-safe). */
function engRozetIci(b){
  if (!b.svg) return esc(b.a);
  const ds = Array.isArray(b.svg) ? b.svg : [b.svg];
  return '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">'
    + ds.map(function(d){ return '<path d="'+d+'"/>'; }).join('') + '</svg>';
}
// Motor rozet rengi/harfi — id'ye dayanıklı (substring eşleşmesi); bilinmeyen → nötr.
function engineBrand(id, label){
  const k = String(id||'').toLowerCase();
  if (k.includes('gemini')) return { c:'#4285f4', a:'G', svg: MOTOR_LOGOLARI.gemini };
  if (k.includes('openai')||k.includes('chatgpt')||k.includes('gpt')) return { c:'#10a37f', a:'O', svg: MOTOR_LOGOLARI.openai };
  if (k.includes('perplex')) return { c:'#20808d', a:'P', svg: MOTOR_LOGOLARI.perplexity };
  if (k.includes('claude')||k.includes('anthropic')) return { c:'#d97757', a:'C', svg: MOTOR_LOGOLARI.claude };
  if (k.includes('grok')||k==='xai') return { c:'#1d1d1f', a:'X', svg: MOTOR_LOGOLARI.grok };
  if (k.includes('copilot')||k.includes('bing')) return { c:'#6e6e73', a:'Co', svg: MOTOR_LOGOLARI.copilot };
  if (k.includes('overview')) return { c:'#4285f4', a:'AO', svg: MOTOR_LOGOLARI.google };
  if (k.includes('mode')) return { c:'#1a73e8', a:'AM', svg: MOTOR_LOGOLARI.google };
  /* Bilinmeyen motor: logo YOK, baş harf var — sahte logo basmaktansa harf. */
  return { c:'var(--rule)', a:(String(label||'?').trim()[0]||'?').toUpperCase() };
}
/* ═══════════ GRAFİK: NOKTA SEÇİMİ, X EKSENİ, KIRILIM YOLU ═══════════
   ⚠️⚠️ NEDEN VAR. Markup'ta vuruş dikdörtgeni (`#chartHit`, `cursor:crosshair`),
      kesik çizgi (`#chartCross`), işaret noktası (`#chartHot`) ve ipucu kutusu
      (`#chartTip`) VARDI ama hiçbirini bağlayan TEK SATIR KOD YOKTU: kullanıcı
      grafiğin üstünde artı imleci görüyor, tıklıyor, hiçbir şey olmuyordu.
      Tasarım referansının ertelenen iki maddesi (başlıkta kırılım yolu, X
      ekseninde dolgulu seçili etiket) de bu etkileşimin üstüne oturuyor.

   ⚠️⚠️ SEÇİM KARTIN TAMAMINI DEĞİŞTİRİYOR, yalnız bir ipucu göstermiyor.
      Büyük sayı, değişim rozeti ve kıyas satırı seçili haftaya göre yeniden
      yazılıyor; yoksa başlıktaki yol bir şey anlatmayan süs olurdu. Seçim
      temizlenince hepsi SON haftaya dönüyor.

   ⚠️ DEĞİŞİM ROZETİNİN ANLAMI KORUNDU: "seçili hafta eksi İLK hafta". Seçim
      gelince "bir önceki haftaya göre"ye çevirmek, aynı rozetin iki farklı
      şey söylemesi olurdu.

   ⚠️ UYDURMA YOK: etiketler sunucunun `timeline.weeks[].label` alanından
      (`weekLabel`, "13 Şub"); etiketi olmayan hafta için etiket üretilmiyor,
      o konuma hiçbir şey yazılmıyor. */
let _grafik = null;

/* ⚠️⚠️ DÜĞÜMLER `kok` ÜZERİNDEN BULUNUYOR, `byId` İLE DEĞİL. İlk yazım
   `byId(...)` ve `setTxt(...)` çağırıyordu; ikisi de `wireOverviewData`nın
   İÇİNDE tanımlı yerel kapalılar (`panel/06-veri.js` başı) ve bu fonksiyonlar
   modül kapsamında. Sonuç CANLIDA ölçüldü (10-05): ReferenceError, veri
   bağlaması komple düşüyor ve panel iskelet ekranında TAKILI KALIYOR.
   ⚠️ NÖBETÇİ BUNU GÖREMEDİ ÇÜNKÜ EKSİĞİ KENDİSİ TAMAMLIYORDU: test
      `new Function('byId','setTxt','esc', ...)` ile üç bağımlılığı enjekte
      ediyordu, yani kodun gerçekte bulamadığı şeyi teste elle veriyordum.
      Bu depoda "yalıtılmış kapsam eksiği" sınıfı daha önce de çıktı; farkı,
      bu kez eksiği testin kendisi gizledi. Test de düzeltildi. */
function grafikDugumu(kok, id){ return kok ? kok.querySelector('#' + id) : null; }
function grafikMetni(kok, id, v){ const e = grafikDugumu(kok, id); if (e) e.textContent = v; }

/** Seçili noktayı (ya da seçim yoksa son noktayı) karta yazar. */
function grafikSecimiYaz(secili){
  const g = _grafik;
  if (!g || !g.seri.length) return;
  const kok = g.kok;
  const n = g.seri.length;
  const i = (secili === null || secili === undefined) ? n - 1 : Math.max(0, Math.min(n - 1, secili));
  const deger = Math.round(g.seri[i].deger);
  const ilk = Math.round(g.seri[0].deger);

  grafikMetni(kok, 'actBig', '%' + deger);

  const adEl = grafikDugumu(kok, 'actDelta');
  if (adEl){
    const dv = Math.round((g.seri[i].deger - g.seri[0].deger) * 10) / 10;
    const yukari = dv >= 0;
    adEl.hidden = false;
    adEl.className = 'delta ' + (yukari ? 'up' : 'down');
    adEl.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"><path d="'
      + (yukari ? 'm6 15 6-6 6 6' : 'm6 9 6 6 6-6') + '"/></svg>' + Math.abs(dv) + '%';
  }

  /* ⚠️⚠️ KIYAS SATIRI: rozet DEĞİŞİMİ söylüyor, bu satır NEYE GÖRE
     değiştiğini. Referansın grafik kartında da büyük sayının altında soluk bir
     karşılaştırma satırı var (E5-ek).
     ⚠️ SAYI SERİDEN, TÜRETME DEĞİL: ilk ölçülen haftanın kendi değeri
        yazılıyor, "şimdiki eksi fark" diye hesaplanmıyor. İkisi aynı sonucu
        verir ama hesaplanan sayı, seri bir gün yuvarlanırsa sessizce kayar.
     ⚠️ HAFTA SAYISI ARALIK sayısı, nokta sayısı değil: iki noktalı bir seride
        "1 hafta önce" doğru, "2 hafta" değil.
     ⚠️ İLK NOKTA SEÇİLİYSE KIYAS YOK: kendisiyle kıyaslanan bir satır
        ("0 hafta önce %48 ölçülmüştü") bilgi taşımaz. */
  const kiyas = grafikDugumu(kok, 'actKiyas');
  if (kiyas){
    const aralik = i;
    if (aralik < 1){ kiyas.hidden = true; kiyas.textContent = ''; }
    else {
      kiyas.hidden = false;
      /* ⚠️ `innerHTML` AMA KAÇIŞSIZ DEĞİL: iki değer de sayı ve `Number()` ile
         zorlanıyor. Buraya dize eklenirse `esc()` şart. */
      const yuzde = '<b class="ck-sayi">%' + Number(ilk) + '</b>';
      kiyas.innerHTML = aralik === 1
        ? 'Bir hafta önce ' + yuzde + ' ölçülmüştü'
        : '<b class="ck-sayi">' + Number(aralik) + '</b> hafta önce ' + yuzde + ' ölçülmüştü';
    }
  }

  const yol = grafikDugumu(kok, 'actYol');
  if (yol){
    const etiket = secili === null || secili === undefined ? '' : g.seri[i].etiket;
    yol.hidden = !etiket;
    yol.textContent = etiket ? ' › ' + etiket : '';
  }

  const kesik = grafikDugumu(kok, 'chartCross');
  const nokta = grafikDugumu(kok, 'chartHot');
  const ipucu = grafikDugumu(kok, 'chartTip');
  const gorunur = secili !== null && secili !== undefined;
  const x = g.X0 + (n === 1 ? 0 : (i / (n - 1)) * (g.X1 - g.X0));
  const y = g.Y1 - (Math.max(0, Math.min(100, g.seri[i].deger)) / 100) * (g.Y1 - g.Y0);
  if (kesik){
    kesik.style.display = '';
    kesik.setAttribute('x1', x); kesik.setAttribute('x2', x);
    kesik.setAttribute('opacity', gorunur ? '1' : '0');
  }
  if (nokta){
    nokta.style.display = '';
    nokta.setAttribute('cx', x); nokta.setAttribute('cy', y);
    nokta.setAttribute('opacity', gorunur ? '1' : '0');
  }
  if (ipucu){
    if (!gorunur){ ipucu.style.display = 'none'; }
    else {
      ipucu.style.display = '';
      /* ⚠️ Kutu noktanın ÜSTÜNDE ve yüzdeyle hizalı; `left` oran olarak
         veriliyor çünkü svg esniyor, piksel değeri kayardı. */
      ipucu.style.left = (x / 760 * 100) + '%';
      ipucu.style.top = 'calc(' + (y / 280 * 100) + '% - 52px)';
      ipucu.style.transform = 'translateX(-50%)';
      ipucu.innerHTML = (g.seri[i].etiket
        ? '<span class="t-tarih">' + esc(g.seri[i].etiket) + '</span>' : '')
        + '%' + Number(Math.round(g.seri[i].deger));
    }
  }

  const eksen = grafikDugumu(kok, 'chartX');
  if (eksen){
    /* ⚠️⚠️ ETİKET LİSTEDEKİ SIRASIYLA DEĞİL, KENDİ SERİ İNDEKSİYLE eşleşiyor.
       İlk yazım `forEach(function(sp, j){ j === i })` idi ve YANLIŞTI:
       etiketler seyreltildiği için listedeki sıra (0,1,2…) seri indeksine
       (0,2,4…) eşit değil. Simülatörde ölçüldü: "03 Şub" seçiliyken dolgulu
       kapsül "24 Şub"un üstündeydi, yani seçim yanlış haftayı gösteriyordu. */
    eksen.querySelectorAll('span').forEach(function(sp){
      sp.classList.toggle('secili', gorunur && Number(sp.dataset.i) === i);
    });
  }
  const vurus = grafikDugumu(kok, 'chartHit');
  if (vurus){
    vurus.setAttribute('aria-valuenow', String(i));
    vurus.setAttribute('aria-valuetext', (g.seri[i].etiket ? g.seri[i].etiket + ', ' : '') + '%' + deger);
  }
  g.secili = secili === null || secili === undefined ? null : i;
}

/** X ekseni etiketlerini basar. */
function grafikEkseniYaz(){
  const g = _grafik;
  const eksen = grafikDugumu(g && g.kok, 'chartX');
  if (!eksen) return;
  if (!g || g.seri.length < 2){ eksen.innerHTML = ''; return; }
  const n = g.seri.length;
  /* ⚠️⚠️ ETİKET SEYRELTİLİYOR, HEPSİ BASILMIYOR. 12 haftalık bir seride on iki
     etiket 402px'lik telefonda üst üste biner ve okunmaz. En fazla altı etiket
     gösteriliyor; ARALARI EŞİT seçiliyor ve İLK ile SON her zaman içeride,
     yoksa eksenin uçları anlamsız kalırdı.
     ⚠️ SEÇİLİ NOKTA ETİKETSİZ KALABİLİR ve bu sorun değil: tarih ipucu
        kutusunda ve başlıktaki yolda yazıyor. */
  const enFazla = 6;
  const adim = Math.max(1, Math.ceil((n - 1) / (enFazla - 1)));
  const indeksler = [];
  for (let i = 0; i < n; i += adim) indeksler.push(i);
  /* ⚠️⚠️ SON ETİKET İÇERİDE AMA KOMŞUSUNU EZEREK. İlk yazım sonuncuyu koşulsuz
     ekliyordu ve sekiz noktalı seride 6 ile 7 YAN YANA düşüyordu: simülatörde
     "17 Şub" ile "24 Şub" üst üste bindi. Sonuncu, bir öncekine `adim`dan
     yakınsa onun YERİNE geçiyor. */
  if (indeksler[indeksler.length - 1] !== n - 1){
    if (n - 1 - indeksler[indeksler.length - 1] < adim) indeksler.pop();
    indeksler.push(n - 1);
  }
  let h = '';
  indeksler.forEach(function(i){
    const et = g.seri[i].etiket;
    if (!et) return;
    const x = g.X0 + (i / (n - 1)) * (g.X1 - g.X0);
    /* ⚠️ UÇLAR ORTALANMIYOR: ilk etiket sola, son etiket sağa yaslanıyor.
       Ortalanmış hâlde ikisinin yarısı kartın dışına taşıyordu (ölçüldü).
       Aradakiler noktanın tam altında kalıyor. */
    const kaydir = i === 0 ? 'translateX(0)' : (i === n - 1 ? 'translateX(-100%)' : 'translateX(-50%)');
    h += '<span data-i="' + i + '" style="left:' + (x / 760 * 100).toFixed(2) + '%;transform:' + kaydir + '">'
      + esc(et) + '</span>';
  });
  eksen.innerHTML = h;
}

/**
 * Grafiği seriye bağlar: ekseni basar, seçimi sıfırlar, etkileşimi BİR KEZ kurar.
 * ⚠️ `olcu` null ise seri yok demek; eksen temizleniyor ve seçim kapanıyor.
 */
function grafigiKur(root, seri, olcu){
  if (!olcu || !Array.isArray(seri) || seri.length < 2){
    _grafik = null;
    const eksen = grafikDugumu(root, 'chartX'); if (eksen) eksen.innerHTML = '';
    const yol = grafikDugumu(root, 'actYol'); if (yol){ yol.hidden = true; yol.textContent = ''; }
    const ipucu = grafikDugumu(root, 'chartTip'); if (ipucu) ipucu.style.display = 'none';
    const kesik = grafikDugumu(root, 'chartCross'); if (kesik) kesik.setAttribute('opacity', '0');
    const nokta = grafikDugumu(root, 'chartHot'); if (nokta) nokta.setAttribute('opacity', '0');
    return;
  }
  _grafik = { kok: root, seri: seri, X0: olcu.X0, X1: olcu.X1, Y0: olcu.Y0, Y1: olcu.Y1, secili: null };
  grafikEkseniYaz();
  grafikSecimiYaz(null);

  const vurus = grafikDugumu(root, 'chartHit');
  if (!vurus) return;
  /* ⚠️ SINIRLAR HER TURDA YAZILIYOR, bağlamayla birlikte DEĞİL: seri uzunluğu
     siteye ve döneme göre değişiyor ve `aria-valuemax` ilk turun uzunluğunda
     donup kalırdı. */
  vurus.setAttribute('aria-valuemin', '0');
  vurus.setAttribute('aria-valuemax', String(seri.length - 1));
  if (vurus.dataset.wired) return;
  vurus.dataset.wired = '1';

  /* Olay konumunu en yakın nokta indeksine çeviriyor. */
  const indeksBul = function(ev){
    const g = _grafik;
    if (!g) return null;
    const svg = vurus.ownerSVGElement;
    const r = svg.getBoundingClientRect();
    if (!r.width) return null;
    const oran = (ev.clientX - r.left) / r.width;          // 0..1, esnemeden bağımsız
    const vb = oran * 760;                                  // viewBox birimi
    const t = (vb - g.X0) / (g.X1 - g.X0);
    return Math.max(0, Math.min(g.seri.length - 1, Math.round(t * (g.seri.length - 1))));
  };

  /* ⚠️⚠️ ÜZERİNE GELME GEÇİCİ, TIKLAMA KALICI. Yalnız hover olsaydı telefonda
     hiç çalışmazdı (dokunmatikte hover yok); yalnız tıklama olsaydı fareyle
     gezerken grafik ölü dururdu. İkisi bir arada: hover önizliyor, tıklama
     kilitliyor, ikinci tıklama ya da Escape bırakıyor. */
  let kilit = null;
  vurus.addEventListener('pointermove', function(ev){
    if (ev.pointerType === 'touch') return;                 // dokunuşta sürükleme seçim değil
    if (kilit !== null) return;
    grafikSecimiYaz(indeksBul(ev));
  });
  vurus.addEventListener('pointerleave', function(){
    if (kilit === null) grafikSecimiYaz(null);
  });
  vurus.addEventListener('click', function(ev){
    const i = indeksBul(ev);
    kilit = (kilit === i) ? null : i;                       // aynı noktaya ikinci tık bırakıyor
    grafikSecimiYaz(kilit);
  });
  /* ⚠️ Klavye: vuruş dikdörtgeni `tabindex="0"` ve `role="slider"`; ok tuşları
     noktalar arasında geziyor, Escape seçimi bırakıyor. Fare gerektiren bir
     grafik, klavyeyle gezen kullanıcıya kapalı bir veri demekti. */
  vurus.addEventListener('keydown', function(ev){
    const g = _grafik;
    if (!g) return;
    const son = g.seri.length - 1;
    if (ev.key === 'ArrowRight' || ev.key === 'ArrowUp'){
      kilit = kilit === null ? son : Math.min(son, kilit + 1);
    } else if (ev.key === 'ArrowLeft' || ev.key === 'ArrowDown'){
      kilit = kilit === null ? son : Math.max(0, kilit - 1);
    } else if (ev.key === 'Home'){ kilit = 0; }
    else if (ev.key === 'End'){ kilit = son; }
    else if (ev.key === 'Escape'){ kilit = null; }
    else return;
    ev.preventDefault();
    grafikSecimiYaz(kilit);
  });
}

/* ═══════════ M5 · PAY SATIRI: TEK YAZICI ═══════════
   ⚠️⚠️ AYNI DİZE DÖRT YERDE YAZILIYDI (`sovBody`, `visMotorSov`, `compSov`,
      `engBarHtml`) ve telefon düzeni için "▲ önde" `.sv`nin İÇİNDEN çıkıp
      kendi öğesine taşınmak zorundaydı. Dört kopyadan birini unutmak, o
      yüzeyde eski düzenin kalması demekti; bu depoda "aynı dize iki yerde"
      sınıfı daha önce ölçüldü.
   ⚠️ "ÖNDE" AYRI ÖĞE, `.sv` İÇİNDE `<small>` DEĞİL: telefonda yüzde SOLA,
      ad ortaya, trend SAĞA gidiyor (M5 referansı). İç içe yazılsaydı trend
      yüzdenin peşine takılır, satırın sağ ucuna gidemezdi.
   ⚠️⚠️ EN AZ GENİŞLİK ÇAĞIRANIN KARARI (`enAz`), yazıcının değil. Motor
      çubuklarında (`engBarHtml`) %3 taban VARDI ve kalıyor; rakip pay
      satırlarında YOKTU ve eklenmiyor. Tabanı herkese vermek, sıfır skorlu
      bir rakibi ekranda sıfırdan BÜYÜK göstermek olurdu; bu dosyanın yasak
      listesinde "ölçümü olduğundan iyi gösterme" maddesi var. */
function sovSatiriHtml(r){
  const skor = Math.round(Number(r.skor) || 0);
  const ham = Math.round(skor / (Number(r.max) || 100) * 100);
  const w = Math.max(Number(r.enAz) || 0, ham);
  const siz = r.siz ? ' you' : '';
  return '<div class="sovrow">'
    + '<span class="sl' + siz + '">' + (r.ikonHtml || '')
      + '<span class="sl-ad">' + esc(r.ad) + '</span></span>'
    + '<div class="sovbar' + siz + '"><i style="width:' + w + '%"></i></div>'
    + '<span class="sv">%' + skor + '</span>'
    + (r.onde ? '<span class="sov-onde">▲ önde</span>' : '')
    + '</div>';
}
// Overview sağ kolon: kompakt yatay bar (SoV stilini yeniden kullanır).
function engBarHtml(e, max){
  const b = engineBrand(e.id, e.label);
  const score = Math.round(Number(e.score)||0);
  const w = Math.max(3, Math.round(score/(max||100)*100));
  void w;
  return sovSatiriHtml({
    ad: e.label || e.id || '?',
    skor: score,
    max: max || 100,
    enAz: 3,
    ikonHtml: '<span class="eb" style="width:18px;height:18px;font-size:9px;flex:none;background:'+b.c+'">'+engRozetIci(b)+'</span>',
  });
}
// Visibility detay: prototip eng-card (rozet + ad + skor). Sahte delta/sparkline YOK.
function engCardHtml(e){
  const b = engineBrand(e.id, e.label);
  const score = Math.round(Number(e.score)||0);
  const runs = Number(e.runs)||0;
  return '<div class="eng-card"><div class="eh"><span class="eb" style="background:'+b.c+'">'+engRozetIci(b)+'</span>'
    + '<span class="en">'+esc(e.label||e.id||'?')+'</span></div><div class="es">%'+score+'</div>'
    + (runs ? '<div class="tiny" style="color:var(--sub);margin-top:6px">'+runs+' koşu</div>' : '')
    + '</div>';
}
/* ═══════════ SON İŞLEMLER (arka plan işleri) ═══════════
   ⚠️⚠️ NEDEN YENİ BAĞLAYICI: `GET /api/dashboard/operations` uzun süredir
      vardı ama panelin çağırdığı uçlar arasında DEĞİLDİ; tek yüzeyi
      `route()`tan hiç çağrılmayan eski `renderDashboard` ekranıydı. Kullanıcı
      arka planda ne olduğunu (tarama koştu mu, boost üretildi mi, atlandı mı)
      hiçbir yerde göremiyordu.
   ⚠️⚠️ ÜÇ AYRI SONUÇ, ÜÇ AYRI TON. Sunucu sözleşmesi (dashboardController →
      operations): `outcome` = 'OK' | 'SKIPPED' | 'FAILED'.
        · SKIPPED: plan/kota kapısı iş hiç üretmeden kapattı. İş BAŞARIYLA
          bitti (`status:'COMPLETED'`, `hasError:false`), yani KIRMIZI HATA
          SATIRI YANLIŞ olur; nötr bilgi rozeti.
        · OK: gerçekten üretildi.
        · FAILED: patladı/duraklatıldı.
      ⚠️ RENK `status`TAN SEÇİLMEZ: atlanan iş de COMPLETED geliyor; ona yeşil
         "Tamamlandı" vermek "senin için şunu ürettim" yalanının ta kendisi.
   ⚠️ `skipLabel` sunucunun hazır kısa cümlesi, `skipReason` gerekçesi; ikisi de
      olduğu gibi basılıyor, panel kendi cümlesini uydurmuyor.
   ⚠️ Yükseltme bağlantısı YALNIZ `skipCode === 'PLAN'`: 'KOTA' ay başında
      kendiliğinden yenileniyor, 'TEKRAR' zaten kullanıcı hatası değil. */
const IS_DURUM_ARA = { PENDING: 'Kuyrukta', ACTIVE: 'İşleniyor' };

/* ——— İŞİN NEDEN AÇILDIĞI: HAM SABİT EKRANA ÇIKMASIN ———
   ⚠️⚠️ `GET /api/dashboard/operations` → `context` alanı SÖZLÜK DEĞİL, karma bir
      dize: bir kısmı bizim büyük harfli sabitlerimiz (ONBOARDING, FIRST_SCAN,
      MANUAL_SCAN…), bir kısmı `izlemeBaglami` tarafından NESNEDEN türetilmiş
      tire-ayrık sebepler ('website-content-changed', 'content-gap',
      'visibility-gap-widening'), bir kısmı da `data.source` ('CONTENT_CHANGE',
      'AUTO_REBOOST'). Ham basılsaydı kullanıcı ekranında İngilizce sistem
      sabitleri görünürdü; bu dosyada aynı sınıf Boost durum rozetinde bir kez
      yaşandı (`GENERATED` çevrilmeden ve kırmızıyla basılıyordu).
   ⚠️⚠️ TANIMADIĞIMIZI HAM BASMIYORUZ, HİÇ BASMIYORUZ. Bilinmeyen bir bağlam
      geldiğinde satırın alt bilgisi yalnız zamanı gösteriyor. Motor hata
      sebeplerinde tam tersi kural var (orada ham kod bilgi taşıyor ve
      operatöre lazım); burada bağlam bir SÜS bilgi, yanlış çevirmektense
      susmak doğru.
   ⚠️ Sözlük büyüdükçe sunucu tarafıyla senkron tutulmalı: yeni bir bağlam
      `services/queue/index.js` (sabitler) ya da `izlemeBaglami` (nesne
      `reason`ları) üzerinden geliyor. */
const IS_BAGLAM_ETIKETI = {
  ONBOARDING: 'kurulum',
  FIRST_SCAN: 'ilk tarama',
  MANUAL_SCAN: 'elle başlatıldı',
  SCHEDULED_SCAN: 'zamanlanmış tarama',
  SCHEDULED_COMPETITOR_SCAN: 'zamanlanmış rakip taraması',
  COMPETITOR_BASELINE: 'rakip başlangıç ölçümü',
  SEO_CRAWL: 'SEO taraması',
  SEO_CRAWL_WEEKLY: 'haftalık SEO taraması',
  ASSET_GENERATION: 'varlık üretimi',
  CONTENT_CHANGE: 'site içeriği değişti',
  'website-content-changed': 'site içeriği değişti',
  AUTO_REBOOST: 'otomatik yeniden üretim',
  'content-gap': 'içerik açığı',
  'visibility-gap-widening': 'rakip açığı büyüyor',
};
function isBaglamEtiketi(ham){
  const k = String(ham || '').trim();
  return k ? (IS_BAGLAM_ETIKETI[k] || '') : '';
}

/* ⚠️⚠️ BAŞARISIZ ROZETİ KIRMIZI PİLLE DEĞİL KIRMIZI NOKTAYLA. Ölçüldü: panelin
   kırmızı rozet deseni (`--neg` #d2493d üstünde `--neg-soft` #fbe9e7) 3,75,
   AA eşiğinin (4,5) altında; `.badge.mid` de 4,09. Yeni bir AA-altı yüzey
   eklemek yerine metin AA geçen `.badge.no` (`--sub-strong` / `--inset` = 5,66)
   üzerinde kalıyor, kırmızı sinyali süs olan nokta taşıyor (o da 4,08, metin
   dışı 3:1 eşiğinin üstünde). Renk TEK kanal değil: kelime "Başarısız" ve
   altındaki sebep cümlesi aynı bilgiyi yazıyla da veriyor. */
function islemRozeti(o){
  // Bitmemiş iş: sonuç henüz yok, durumu söyle (nötr).
  const ara = IS_DURUM_ARA[o && o.status];
  if (ara) return '<span class="badge no"><span class="pt"></span>'+esc(ara)+'</span>';
  /* ⚠️⚠️ `status:'SKIPPED'` DE ATLANDI DEMEK (08-14 sunucu değişikliği: JobStatus
     enum'una SKIPPED eklendi). Sunucu bugün hem `outcome` hem `status`
     gönderiyor ve normalde ikisi birlikte geliyor; ama alt satırdaki varsayılan
     dal YEŞİL "Tamamlandı" basıyor, yani `outcome` bir gün gelmezse atlanan iş
     "senin için şunu ürettim" diye görünürdü. İki alandan HANGİSİ atlandı
     diyorsa atlanmış sayıyoruz (iyimser tarafa yuvarlamıyoruz). */
  if (o && (o.outcome === 'SKIPPED' || o.status === 'SKIPPED')){
    /* ⚠️ ATLANDI NÖTR: iş başarıyla bitti, plan/kota kararıyla üretim yapılmadı.
       Kırmızı basmak "sistemin bozuldu" demek olurdu; sunucu da aynı gerekçeyle
       `hasError:false` gönderiyor. */
    return '<span class="badge no"><span class="pt"></span>'+esc(o.skipLabel || 'Atlandı')+'</span>';
  }
  if (o && o.outcome === 'FAILED'){
    return '<span class="badge no"><span class="pt" style="background:var(--neg)"></span>Başarısız</span>';
  }
  return '<span class="badge ok"><span class="pt"></span>Tamamlandı</span>';
}

async function bindPanelIslemleri(root){
  const kap = root.querySelector('#ovOpsList');
  if (!kap) return;
  const rozet = root.querySelector('#ovOpsRozet');
  /* ⚠️ Rozet metni AA geçen `.badge.no` tonunda kalıyor (`--sub-strong` /
     `--inset` = 5,66); "çalışıyor" sinyalini `--warn` NOKTA taşıyor. Amber pil
     deseni (`--warn` / `--warn-soft`) ölçüldü: 4,09, eşiğin altında. */
  const rozetYaz = function(metin, canli){
    if (!rozet) return;
    rozet.className = 'badge no';
    rozet.style.cssText = '';
    rozet.innerHTML = '<span class="pt"'+(canli ? ' style="background:var(--warn)"' : '')+'></span>'+esc(metin);
  };
  let liste = [];
  try {
    const r = await api('/api/dashboard/operations');
    liste = (r && Array.isArray(r.operations)) ? r.operations : [];
  } catch (err) {
    rozetYaz('—', false);
    kap.innerHTML = '<div class="note2" style="margin-top:0">İşlem listesi alınamadı: '+esc(err.message||'')+'</div>';
    return;
  }
  if (!liste.length){
    rozetYaz('Sakin', false);
    kap.innerHTML = '<div class="s" style="color:var(--sub);padding:6px 2px">Henüz arka plan işi yok. İlk tarama başlayınca burada görünür.</div>';
    return;
  }
  const calisan = liste.some(function(o){ return o.status === 'PENDING' || o.status === 'ACTIVE'; });
  rozetYaz(calisan ? 'Çalışıyor' : 'Güncel', calisan);
  kap.innerHTML = liste.slice(0, 6).map(function(o){
    const baslik = jobTypeLabel(o.jobType) + (o.tenantName ? ' · ' + o.tenantName : '');
    /* ⚠️ İşin NEDEN açıldığı zaman satırının yanında: "Varlık üretimi" tek
       başına, nöbetin kendiliğinden açtığı işi kullanıcının tetiklediğinden
       ayırt ettirmiyordu. Tanınmayan bağlamda boş dize dönüyor (ham sabit
       ekrana çıkmaz, bkz. IS_BAGLAM_ETIKETI). */
    const baglam = isBaglamEtiketi(o.context);
    /* ⚠️ İKİ AYRI ALT SATIR, KARIŞTIRMA: atlanan işin gerekçesi `skipReason`,
       patlayan işin sebebi `error` (yalnız `hasError` doğruysa). Sunucu atlanan
       işte `error`u zaten null veriyor; yine de bayrağa bakıyoruz. */
    let alt = '';
    if (o.outcome === 'SKIPPED'){
      const sebep = String(o.skipReason || '').trim();
      const yukselt = o.skipCode === 'PLAN'
        ? ' <span class="seeall" data-screen="billing">Paketleri gör →</span>'
        : '';
      alt = (sebep ? esc(sebep) : 'Bu iş plan ya da kota kararıyla atlandı.') + yukselt;
    } else if (o.hasError && o.error){
      alt = esc(friendlyError(o.error));
    }
    return '<div style="display:flex;align-items:flex-start;gap:10px;padding:9px 0;border-bottom:1px solid var(--hair)">'
      + '<div style="flex:1;min-width:0">'
      + '<div style="font-size:13px;font-weight:600">'+esc(baslik)+'</div>'
      + '<div class="tiny" style="color:var(--sub);margin-top:2px">'+esc(timeAgo(o.updatedAt))+(baglam ? ' · '+esc(baglam) : '')+'</div>'
      + (alt ? '<div style="font-size:12.5px;color:var(--sub);margin-top:3px">'+alt+'</div>' : '')
      + '</div>'+islemRozeti(o)+'</div>';
  }).join('');
}

/* ═══════════ ÖLÇÜM KAPSAMI: EKSİK TARAMAYI EKSİK GÖSTER ═══════════
   ⚠️⚠️ BU SINIF DÖRT KEZ TEKRARLADI: altyapı arızasını (motor kotası, hız
      sınırı) ölçüm sonucu gibi sunmak. Kullanıcının kendi yaşadığı olay
      2026-06-17: skor %38'den %20'ye düştü sanıldı, gerçekte OpenAI kotası
      bitmişti; motor seti değiştiği için iki tarama zaten kıyaslanabilir
      değildi. Sunucu bunu dürüstçe söylüyor (`summarizeMetricCoverage` →
      `measurement.complete/failedEngines/engines[].error`), panel yutuyordu:
      ekranda hâlâ sabit motor sayısı ve tek bir yüzde vardı.
   ⚠️ Sunucunun sözleşmesi (controllers/insightsController.js → getInsights):
        measurement.complete           boolean, SON DENEME tam mı
        measurement.configuredEngines  o taramada hedeflenen motor kimlikleri
        measurement.completedEngines   gerçekten tamamlananlar
        measurement.failedEngines      tamamlanamayanlar
        measurement.engines[]          { id, label, score, totalRuns, error, complete }
      ⚠️ `clientScore` YİNE SON TAM TARAMADAN geliyor (sunucu eksik taramadan
         yüzde yayınlamıyor), yani ekrandaki yüzde "yanlış" değil; yanlış olan
         onu SON tarama sanmak. Cümleler buna göre yazıldı.
   ⚠️ VERİ YOKSA SESSİZ: `measurement` gelmediğinde (eski sunucu, hiç tarama
      yok) hiçbir iddia değiştirilmiyor; bilmediğimiz şeyi ilan etmiyoruz. */
/* Kimlik → okunur ad. `engineBrand` yalnız renk ve baş harf veriyor; kapsam
   cümlesinde tam ad gerekiyor. Sunucu `label` gönderirse o kazanır. */
const MOTOR_ADI = {
  gemini: 'Gemini', openai: 'ChatGPT', chatgpt: 'ChatGPT', perplexity: 'Perplexity',
  claude: 'Claude', anthropic: 'Claude', grok: 'Grok', xai: 'Grok', copilot: 'Copilot',
  /* ⚠️ 2026-10-02: iki Google yüzeyi eksikti ve bu tabloda kimlik ham çıkıyordu
     ("ai_overview"). İkisi AYRI ürün: AI Overviews arama sonucunun üstündeki
     özet, AI Modu ayrı bir sekme. Tek ada indirme. */
  ai_overview: 'AI Overviews', ai_mode: 'Google AI Modu',
};

/* ——— HEDEF MOTOR HÜCRESİ (İçerik Fırsatları tablosu) ———
   ⚠️⚠️ BU SÜTUN 2026-10-02'YE KADAR SABİT `—` BASIYORDU. Markup'ta başlık
      ("Hedef motor") vardı, satırda ise elle yazılmış bir tire; yani tablo
      müşteriye hiç dolmayan bir sütun gösteriyordu. Veri aslında ölçülüyordu
      (`services/insights/coaching.js` → `engineBreakdown`), yalnız API'ye
      taşınmıyordu.
   ⚠️ HEDEF = EN ÇOK KAYBEDİLEN MOTOR, rastgele biri değil: liste görünürlük
      oranı ARTAN sırada geliyor, ilk eleman en kötüsü. İkinciyi de yazmak
      satırı taşırıyordu (ölçüldü: üç motorda hücre iki satıra iniyor), o
      yüzden kalanı `title` içinde duruyor.
   ⚠️ UYDURMA YOK: ölçüm hiç yoksa (eski sunucu ya da tarama öncesi) yine `—`
      çıkıyor, ama artık bu "veri gelmedi" demek, "sütun ölü" demek değil. */
function hedefMotorHucresi(q){
  const liste = (q && Array.isArray(q.engineBreakdown)) ? q.engineBreakdown : [];
  if (!liste.length) return '<span style="color:var(--sub)">—</span>';
  const ad = function(e){ return MOTOR_ADI[String(e.engine)] || String(e.engine || 'motor'); };
  const ilk = liste[0];
  const yuzde = Math.round((Number(ilk.visibilityRate)||0)*100);
  const kalan = liste.slice(1).map(function(e){ return ad(e)+' %'+Math.round((Number(e.visibilityRate)||0)*100); });
  const baslik = kalan.length ? ' title="Diğer motorlar: '+esc(kalan.join(' · '))+'"' : '';
  return '<span'+baslik+'><b>'+esc(ad(ilk))+'</b> <span style="color:var(--sub)">%'+yuzde+'</span></span>';
}

const MOTOR_HATA_SEBEBI = {
  insufficient_quota: 'kota bitti',
  quota: 'kota bitti',
  quota_exceeded: 'kota bitti',
  rate_limit: 'hız sınırı',
  rate_limited: 'hız sınırı',
  timeout: 'zaman aşımı',
  unauthorized: 'anahtar geçersiz',
  invalid_api_key: 'anahtar geçersiz',
};

/** Ham hata kodunu kullanıcı diline çevirir; tanımadığını GİZLEMEZ, olduğu gibi yazar. */
function motorHataSebebi(ham){
  const k = String(ham || '').trim();
  if (!k) return 'sebep bildirilmedi';
  const anahtar = k.toLowerCase().replace(/[^a-z_]/g, '');
  return MOTOR_HATA_SEBEBI[anahtar] || MOTOR_HATA_SEBEBI[k.toLowerCase()] || k.slice(0, 60);
}

/**
 * `measurement`i tek bir kapsam özetine indirger.
 * @returns null (bilgi yok) | { tam, toplam, olculen, eksikler:[{ad,sebep}] }
 */
function olcumKapsami(measurement){
  if (!measurement || typeof measurement !== 'object') return null;
  const motorlar = Array.isArray(measurement.engines) ? measurement.engines : [];
  const hedeflenen = Array.isArray(measurement.configuredEngines) ? measurement.configuredEngines : [];
  const toplam = motorlar.length || hedeflenen.length;
  if (!toplam) {
    /* ⚠️⚠️ MOTOR KIRILIMI YOKSA İKİ AYRI HÂL VAR, KARIŞTIRMA:
       · `complete:false` → HİÇ tamamlanmış tarama yok (yeni hesap, ilk tarama
         beklemede). Burada "N motorda görünürlük" demek, olmayan bir ölçümü
         ilan etmek olur; ekran "ilk tarama bekleniyor" demeli.
       · `complete:true` → eski bir metrikte per-engine kırılımı yok ama tarama
         tamamlanmış. Motor sayısını bilmiyoruz; sabit ürün cümlesi doğru kalır
         ve DEĞİŞTİRİLMİYOR (bilmediğimizi uydurmuyoruz). */
    return measurement.complete === false
      ? { tam: false, toplam: 0, olculen: 0, eksikler: [], olcumYok: true }
      : null;
  }
  const tamamlananlar = Array.isArray(measurement.completedEngines) ? measurement.completedEngines : null;
  const olculen = motorlar.length
    ? motorlar.filter(function(e){ return e && e.complete; }).length
    : (tamamlananlar ? tamamlananlar.length : toplam);
  /* ⚠️ Görünen ad ÖNCE sunucudan (`label`); yoksa bilinen altı motorun okunur
     karşılığı, o da yoksa ham kimlik. Ham kimliği gizlemiyoruz: tanımadığımız
     bir motor eklenirse ekranda görünsün, sessizce düşmesin. */
  const eksikler = motorlar.filter(function(e){ return e && !e.complete; }).map(function(e){
    const kimlik = String(e.id || '').toLowerCase();
    return { ad: String(e.label || MOTOR_ADI[kimlik] || e.id || 'motor'), sebep: motorHataSebebi(e.error) };
  });
  /* ⚠️ İKİ KAYNAK DA OKUNUYOR: `complete` bayrağı ile motor listesi ayrışabilir
     (eski kayıt, kısmi yük). Hangisi "eksik" diyorsa eksik sayılır; ölçümü
     olduğundan iyi göstermek bu dosyanın yasak listesinde. */
  const tam = measurement.complete !== false && olculen >= toplam && !eksikler.length;
  return { tam, toplam, olculen, eksikler };
}

/**
 * KAPSAM NOTU ARTIK BASILMIYOR; bu fonksiyon yalnız ESKİ notu siler.
 *
 * ⚠️⚠️ ÜRÜN KARARI (2026-10-04, kullanıcı): "ne olursa olsun motor eksik olsa
 *    bile kullanıcıya söylenmemeli ve sonuç çıkmalı". Yani kısmi kapsam artık
 *    müşteri yüzeyinde bir OLAY değil: skor kaç motor ölçüldüyse onlardan
 *    hesaplanıp olduğu gibi gösteriliyor, düşen motorun adı ve sebebi
 *    müşteriye yazılmıyor.
 * ⚠️ FONKSİYON SİLİNMEDİ, bilerek: aynı oturumda ekranda zaten basılmış bir
 *    not kalabilir (kapsam değişince ikinci tur bu yolu çağırıyor). Gövde
 *    boşaltılsaydı o eski kutu ekranda ÖLÜ kalırdı.
 * ⚠️ SEBEP YÖNETİCİ YÜZEYLERİNDE DURUYOR: `services/observability/teshis.js`
 *    eksik kapsamı saymaya devam ediyor ve `07-admin.js` okuyor. Müşteriye
 *    söylenmiyor olması, bizim görmediğimiz anlamına gelmiyor.
 */
function kapsamNotunuYaz(hedef, kimlik, kapsam){
  if (!hedef) return;
  void kapsam;
  /* ⚠️ Not KARDEŞ olarak aranıyor, `document.getElementById` ile DEĞİL: aynı
     kimlik iki ekranda da geçiyor olabilir ve bağlayıcı `root` içinde çalışıyor;
     belge geneli arama yanlış düğümü bulup notu öteki ekrana taşırdı. */
  const kardes = hedef.nextElementSibling;
  const eski = kardes && kardes.id === kimlik ? kardes : null;
  if (eski) eski.remove();
}

/**
 * Motor sayısı iddiasını ÖLÇÜME göre yeniden yazar ve kapsam notunu basar.
 * ⚠️ Şablonda artık SABİT SAYI YOK: metin `motorlardaMetni()` ile sunucudan
 *    gelen etkin motor sayısından üretiliyor (08-20'den beri). Bu yorum
 *    08-22'ye kadar "sabit metin 6 motorda ölçüyoruz" diyordu ve kodun tersiydi;
 *    `test/motor-sayisi-iddiasi.test.js` blok yorumlarını ayıkladığı için
 *    sapmayı göremiyordu.
 * ⚠️ Ölçüm bilgisi YOKKEN metin olduğu gibi kalıyor; yalnız ölçüm geldiğinde ve
 *    kapsam EKSİKSE daraltılıyor.
 */
/**
 * Motor sayısı PAKET TAVANIYLA kısıldıysa bunu söyleyen ek.
 *
 * ⚠️⚠️ SESSİZ DARALTMA YASAK, BU FONKSİYONUN VAR OLMA SEBEBİ BU. 09-03'te paket
 *    başına motor tavanı geldi (ücretsiz 2, SEO 3, AI 4, Pro 8). Tavan
 *    olmadan başlık "3 motor" diyor ve kullanıcı bunu "sistemde 3 motor var"
 *    sanıyor; oysa 8 motor var ve paketi 3'ünü görüyor. Fark önemli çünkü
 *    müşteri paket yükseltince skoru DEĞİŞECEK ve bu gerçek bir görünürlük
 *    değişimi değil, ölçüm setinin genişlemesi. Depoda bu tuzak ölçülmüş
 *    (2026-06-17: motor eksilince skor "düştü" sanıldı, kota bitmişti).
 * ⚠️ KAYITTAN OKUNUYOR, paket limitinden DEĞİL (sunucu tarafındaki aynı
 *    gerekçe): eski taramalar gerçekten 8 motorla alınmıştı, limitten türetmek
 *    onları geriye dönük "daraltılmış" gösterirdi.
 * ⚠️ Alan yoksa (eski sunucu) BOŞ dönüyor ve hiçbir hüküm kurulmuyor; bu
 *    dosyanın genel kuralı.
 */
function paketKapsamiEki(ins){
  var kapsam = ins && ins.measurementScope;
  if (!kapsam || kapsam.enginesNarrowedByPlan !== true) return '';
  return ' (paketinizin kapsamı)';
}

function motorKapsaminiYaz(root, measurement, ins){
  const kapsam = olcumKapsami(measurement);
  const ovBaslik = root.querySelector('#ovEngKapsam');
  const visBaslik = root.querySelector('#visEngKapsam');
  /* ⚠️⚠️ KİLİT ÖNCE: AI ölçümü pakette kapalıysa `measurement` hiç gelmiyor ve
     alt daldaki "ilk tarama bekleniyor" cümlesi kullanıcıyı olmayan bir taramayı
     beklemeye itiyor. Kilit BİLİNMİYORSA (null) bu dal atlanıyor ve eski
     davranış aynen sürüyor. */
  if (aiOlcumuKilitli(ins) === true){
    if (ovBaslik) ovBaslik.textContent = 'AI görünürlük ölçümü bu pakette kapalı';
    if (visBaslik) visBaslik.textContent = 'AI görünürlük ölçümü bu pakette kapalı';
    kapsamNotunuYaz(root.querySelector('#ovEngBars'), 'ovEngKapsamNot', null);
    kapsamNotunuYaz(root.querySelector('#visEngGrid'), 'visEngKapsamNot', null);
    return kapsam;
  }
  /* ⚠️⚠️ "HAFTALIK" SÖZÜ PAKETE BAĞLI (08-14 ikinci tur, tarayıcıda görüldü).
     Şablon "Haftalık birleşik anılma oranı" diyor; `seo-danismanlik` paketinde
     otomatik AI taraması YOK (`otomatikAiTaramasi:false`), yani orada haftalık
     diye bir şey koşmuyor ve ekrandaki oran kullanıcının en son BAŞLATTIĞI
     taramadan geliyor. Kelime pakete göre seçiliyor; bilinmiyorsa (null) eski
     metin aynen kalıyor. */
  const otomatikYok = panelOzellikAcik('otomatikAiTaramasi') === false;
  const ovOnEk = otomatikYok ? 'Son ölçümüne göre birleşik anılma oranı' : 'Haftalık birleşik anılma oranı';
  if (kapsam && kapsam.olcumYok){
    /* Hiç tamamlanmış tarama yok: motor sayısı iddiası ölçüme değil ürüne ait
       olurdu ve bu ekran ölçüm ekranı. Sayı yerine durumu söylüyoruz. */
    if (ovBaslik) ovBaslik.textContent = ovOnEk+' · ilk tarama bekleniyor';
    if (visBaslik) visBaslik.textContent = 'Hedef sorgu görünürlüğü, ilk tarama bekleniyor';
  } else if (kapsam && !kapsam.tam){
    /* ⚠️⚠️ "N / M MOTOR ÖLÇÜLDÜ" KALKTI (2026-10-04 ürün kararı). Başlık artık
       GERÇEKTEN ölçülen motor sayısını yazıyor ve eksikliği olay yapmıyor.
       ⚠️ TAM SAYI (`toplam`) YAZILMIYOR: 8 motorun 2'si koştuysa "8 motorda
          görünürlük" demek ölçmediğimiz altı motoru ölçmüş gibi göstermek
          olurdu; kararın kapsamı "söyleme", "uydur" değil. Yazılan sayı her
          zaman arkasında ölçüm olan sayı. */
    if (ovBaslik) ovBaslik.textContent = ovOnEk+' · '+kapsam.olculen+' motor';
    if (visBaslik) visBaslik.textContent = kapsam.olculen+' motorda hedef sorgu görünürlüğü';
  } else if (kapsam){
    if (ovBaslik) ovBaslik.textContent = ovOnEk+' · '+kapsam.toplam+' motor'+paketKapsamiEki(ins);
    if (visBaslik) visBaslik.textContent = kapsam.toplam+' motorda hedef sorgu görünürlüğü'+paketKapsamiEki(ins);
  }
  /* ——— OTOMATİK TARAMA YOKSA BUNU SÖYLE (08-14 ikinci tur) ———
     ⚠️⚠️ `seo-danismanlik` paketinde AI ölçümü VAR ama nöbet onu koşturmuyor
        (`otomatikAiTaramasi:false`): ekrandaki skor, kullanıcının EN SON
        BAŞLATTIĞI taramanın sonucu ve kendiliğinden tazelenmiyor. Bunu
        söylemezsek müşteri bayat bir sayıyı güncel sanıyor; bu depoda
        "veri yokluğunu / bayatlığı ölçüm gibi sunma" sınıfı beş kez çıktı.
     ⚠️ Yalnız AI Görünürlük ekranının başlığına ekleniyor: Genel Bakış'ın
        başlığı zaten "haftalık birleşik atıf oranı" diyor ve orada dönem
        seçici var; iki yerde aynı cümle gürültü olurdu.
     ⚠️ Kilitli dalda buraya HİÇ gelinmiyor (yukarıda erken dönüş): kilit varken
        "ölçümü sen başlat" demek olmayan bir düğmeyi tarif etmek olurdu. */
  /* ⚠️⚠️ `+=` DEĞİL, TEK YAZIM (08-17 hata düzeltmesi). Üstteki üç dal
     (`olcumYok` / `!tam` / `tam`) `textContent`i ATIYOR, ama `olcumKapsami()`
     NULL döndüğünde hiçbiri koşmuyor ve bu satır her turda BİR KEZ DAHA
     ekleniyordu. `kapsam === null` iki hâlde oluyor: insights ucu patladı
     (429 en sık sebep) ya da eski metrikte per-engine kırılımı yok.
     Ölçüldü: dördüncü turda başlık şuna dönüyordu:
       "... · otomatik tarama yok ... · otomatik tarama yok ... · (×4)"
     Her `wireOverviewData()` turunda tekrarlanıyor: tenant değiştirme, aksiyon
     işaretleme, "Tekrar dene" düğmesi.
     ⚠️ `otomatikAiTaramasi: false` FREE planın KENDİSİNDE ve seo-danismanlik
        paketinde, yani en kalabalık segment.
     ⚠️ Temel metin null-kapsam dalında da AÇIKÇA atanıyor: birikme, "bazen
        atanır bazen eklenir" belirsizliğinden doğuyordu. */
  if (visBaslik) {
    /* ⚠️ ÖNBELLEK DEĞİL, SOY-VE-EKLE. Üstteki üç dal başlığı HER TURDA yeniden
       atıyor; ilk turda önbelleğe alınan bir "temel metin" onların yazdığını
       ezerdi (ilk denememde tam bu oldu, beş test yakaladı). Doğru kural: o an
       ne yazıyorsa onu al, varsa eski eki SOY, gerekiyorsa bir kez ekle.
       Böylece hem birikme bitiyor hem dalların yazdığı korunuyor. */
    const EK = ' · otomatik tarama yok, ölçümü sen başlatıyorsun';
    let temel = visBaslik.textContent || '';
    while (temel.endsWith(EK)) temel = temel.slice(0, -EK.length);
    visBaslik.textContent = panelOzellikAcik('otomatikAiTaramasi') === false ? temel + EK : temel;
  }
  kapsamNotunuYaz(root.querySelector('#ovEngBars'), 'ovEngKapsamNot', kapsam);
  kapsamNotunuYaz(root.querySelector('#visEngGrid'), 'visEngKapsamNot', kapsam);
  return kapsam;
}

// Motor kartlarını gerçek veriyle doldur; veri yoksa kartı dürüstçe gizle (her iki ekran).
/* ⚠️ `measurement` İKİNCİ PARAMETRE OLARAK GELİYOR: motor listesi "kim koştu"yu,
   measurement "kim koşamadı"yı söylüyor. Kart gizlense bile (liste boş) kapsam
   cümlesi başlıklarda kalmalı, o yüzden kapsam yazımı listeden önce. */
function bindEngineMotors(root, engines, measurement, ins){
  const kapsam = motorKapsaminiYaz(root, measurement, ins);
  /* ⚠️⚠️ BOŞ KART ARTIK AÇILMIYOR (2026-10-04). Eskiden tüm motorlar düştüğünde
     kart AÇIK bırakılıyordu çünkü içine düşen motorların sebebi (kota / hız
     sınırı) basılıyordu. O not ürün kararıyla kaldırıldı (`kapsamNotunuYaz`);
     kartı yine açık bırakmak, içinde hiçbir şey olmayan bir kutu göstermek
     olurdu. Liste boşsa kart kapanıyor. */
  const list = Array.isArray(engines) ? engines : [];
  const hideCard = (el) => { const c = el && el.closest('.card'); if(c) c.style.display='none'; };
  const showCard = (el) => { const c = el && el.closest('.card'); if(c) c.style.display=''; };
  const bars = root.querySelector('#ovEngBars');
  if (bars){
    if (list.length){
      const max = Math.max.apply(null, [1].concat(list.map((e)=>Number(e.score)||0)));
      bars.innerHTML = list.map((e)=>engBarHtml(e, max)).join('');
      showCard(bars);
    } else { hideCard(bars); }
  }
  const grid = root.querySelector('#visEngGrid');
  if (grid){
    if (list.length){ grid.innerHTML = list.map(engCardHtml).join(''); showCard(grid); }
    else { hideCard(grid); }
  }
}

/* ══════════ AI ÖLÇÜMÜ PAKETTE KİLİTLİ Mİ ══════════
   ⚠️⚠️ NEDEN VAR: ürün kararı (08-14) "SEO paketinde SEO ölçümü olur AI ölçüm
      yerine". O paketi alan müşteride AI görünürlük verisi HİÇ üretilmeyecek.
      Panelin bugünkü boş-durum cümleleri ise beklemeyi anlatıyor ("İlk tam
      tarama tamamlanınca burada görünür"), yani müşteriye ASLA GELMEYECEK bir
      şeyi bekletirdi. Bu depoda "veri yokluğunu ölçüm gibi sunma" sınıfı dört
      kez çıktı; beşincisi "kilitliyi boş gibi gösterme" olmasın.
   ⚠️⚠️ İKİ KAYNAK, İKİSİ DE OKUNUYOR (sunucu sözleşmesi 08-14'te geldi):
        1) `GET /api/v1/insights/:id` → `aiVisibilityLocked` (boolean) +
           `aiVisibilityLock` { reason, packageId, packageName, message,
           seoSurfaces[] }. TENANT bazında doğru cevap bu.
        2) `/api/v1/billing/status` → `usage.limits.aiVisibility` (boolean;
           false = kilitli). Insights gelmediğinde (ya da tenant yokken) tek
           bilgi kaynağı bu.
      İkisi de yoksa `null` döner ve HİÇBİR CÜMLE DEĞİŞMEZ: bilmediğimiz için
      kilit ilan etmiyoruz (bu dosyanın her yerindeki kural).
   ⚠️ SIRA ÖNEMLİ: insights alanı önce okunuyor. ADMIN/pilot tenant'lar
      (workspace'siz) sunucuda kilitlenmiyor; kademe limitine bakmak onlara
      yanlış cevap verirdi.
   @returns true (kilitli) | false (açık) | null (bilinmiyor) */
function aiOlcumuKilitli(ins){
  if (ins && typeof ins.aiVisibilityLocked === 'boolean') return ins.aiVisibilityLocked;
  const limit = panelLimiti('aiVisibility');
  if (typeof limit === 'boolean') return !limit;
  return null;
}
/* Kilit cümlesi: ÖNCE SUNUCUNUN CÜMLESİ.
   ⚠️⚠️ `aiVisibilityLock.message` paket ADIYLA kuruluyor ("SEO Paketi
      paketi AI motorlarında alıntılanma ölçümü içermiyor…"). Panelin kendi
      genel cümlesi doğru ama paket adını bilmiyor; iki yüzey aynı olayı iki
      farklı cümleyle anlatmasın diye sunucununki tercih ediliyor (bu dosyada
      429 bekleme mesajında ve kesilen rakip cümlesinde de aynı kural).
   ⚠️ Yedek cümle DURUYOR: `/billing/status` limitinden gelen kilitte (insights
      hiç gelmediyse) `message` de yok. */
const AI_KILIT_CUMLESI = 'AI görünürlük ölçümü bu pakette kapalı; bu paket SEO ölçümü içeriyor.';
function aiKilitMesaji(ins){
  const kilit = ins && ins.aiVisibilityLock;
  const m = kilit && typeof kilit.message === 'string' ? kilit.message.trim() : '';
  return m || AI_KILIT_CUMLESI;
}
function aiKilitliBeklemeCumlesi(ins, varsayilan){
  return aiOlcumuKilitli(ins) === true ? aiKilitMesaji(ins) : varsayilan;
}
/* Kilidin KARŞILIĞINDA ne verildiği: sunucu `seoSurfaces` ile hangi SEO
   ölçümlerinin açık olduğunu söylüyor (uç adları). Ham slug ekrana çıkmasın.
   ⚠️ Tanımadığımız slug SESSİZCE DÜŞÜYOR: yeni bir uç eklenirse ekranda
      'robots-audit' gibi bir sistem adı görünmesin. */
const AI_KILIT_SEO_ETIKETI = {
  'technical-crawl': 'teknik tarama',
  'serp-rank': 'sıra takibi',
  'competitor-seo': 'rakip SEO karşılaştırması',
  'robots-audit': 'robots denetimi',
  'entity-audit': 'varlık ve otorite denetimi',
};
function aiKilitSeoMetni(ins){
  const kilit = ins && ins.aiVisibilityLock;
  const liste = kilit && Array.isArray(kilit.seoSurfaces) ? kilit.seoSurfaces : [];
  const etiketler = liste.map(function(s){ return AI_KILIT_SEO_ETIKETI[s] || ''; }).filter(Boolean);
  return etiketler.length ? etiketler.join(', ') : '';
}
/** AI ekranlarının başına kilit notunu koyar (idempotent); kilitli değilse siler. */
function aiKilitNotunuYaz(kap, ins){
  if (!kap) return;
  const mevcut = kap.querySelector('#aiKilitNot');
  if (aiOlcumuKilitli(ins) !== true){ if (mevcut) mevcut.remove(); return; }
  const kilit = (ins && ins.aiVisibilityLock) || null;
  const seo = aiKilitSeoMetni(ins);
  /* ⚠️⚠️ ÇIKIŞ YOLU SEBEBE GÖRE DEĞİŞİYOR (sunucu `reason` ile ayırıyor):
       PACKAGE_WITHOUT_AI_VISIBILITY → ÖDEYEN müşteri. Panelde paket DEĞİŞTİRME
         akışı YOK (yalnız yeni abonelik başlatma var), yani "Paketleri gör"
         demek onu ölü bir yola sokardı; doğru yol destek.
       PLAN_WITHOUT_AI_VISIBILITY  → ücretsiz kademe, self-servis yükseltme
         gerçekten çalışıyor.
     ⚠️ Bilinmeyen `reason` geldiğinde yol GÖSTERMİYORUZ: yanlış yol, yol
        göstermemekten kötü. */
  const paketKilidi = kilit && kilit.reason === 'PACKAGE_WITHOUT_AI_VISIBILITY';
  const kademeKilidi = kilit && kilit.reason === 'PLAN_WITHOUT_AI_VISIBILITY';
  const yol = paketKilidi
    ? 'Paketini AI ölçümü içeren bir pakete taşımak için <a href="mailto:info@okamihub.com" style="color:var(--accent)">info@okamihub.com</a> adresine yazabilirsin.'
    : (kademeKilidi ? '<span class="seeall" data-screen="billing">Paketleri gör →</span>' : '');
  /* ⚠️ `grid-column:1/-1`: Genel Bakış'ta kap bir CSS grid (`.cols`) ve not tek
     sütuna sıkışıp yanındaki kartı aşağı itiyordu. Grid olmayan kapta (
     Görünürlük ekranının `.screen-body`si) bu özellik yok sayılıyor, yani tek
     satır iki yüzeye de yetiyor. */
  const html = '<div id="aiKilitNot" class="card" style="grid-column:1/-1;display:flex;gap:11px;align-items:flex-start">'
    + '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true" style="flex:none;margin-top:2px;color:var(--sub)"><rect x="4" y="10" width="16" height="10" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/></svg>'
    + '<div style="font-size:13px;line-height:1.55;min-width:0">'
    + '<div style="color:var(--ink);font-weight:600">' + esc(aiKilitMesaji(ins)) + '</div>'
    /* ⚠️ İkinci satır BOŞ EKRANIN sebebini söylüyor: kart ve tablolar boş
       kalacak, bu bir arıza değil. Kullanıcı "veri gelmiyor" diye destek
       yazmasın. Ardından KARŞILIĞINDA ne aldığı: SEO ekranı gerçekten dolu. */
    + '<div style="color:var(--sub);margin-top:3px">Bu ekrandaki AI kartları veri almıyor; bu bir arıza değil.'
    + (seo ? ' Paketindeki SEO ölçümleri açık (' + esc(seo) + '): <span class="seeall" data-screen="seo">SEO ekranı →</span>' : '')
    + (yol ? ' ' + yol : '')
    + '</div></div></div>';
  if (mevcut) mevcut.outerHTML = html;
  else kap.insertAdjacentHTML('afterbegin', html);
}

/* ——— BOOST DURUMU: ENUM'UN TAMAMI, TEK EŞLEME ———
   ⚠️⚠️ ÖLÇÜLMÜŞ KUSUR (08-14): panelin iki yerinde ayrı ayrı yazılmış eşlemeler
      vardı ve ikisi de EKSİKTİ. Gerçek enum `prisma/schema.prisma`:
      GENERATED | DEPLOYED | VERIFIED | FAILED | ROLLED_BACK. Eşlemelerde
      GENERATED ve ROLLED_BACK YOKTU; buna karşılık var olmayan iki değer
      (PENDING, DEPLOY_FAILED) vardı. GENERATED üstelik `@default`, yani EN SIK
      ara durum: ekrana `<span class="badge no">GENERATED</span>` diye,
      BAŞARISIZLIK tonuyla ve çevrilmemiş bir sistem sabitiyle çıkıyordu.
   ⚠️ Tek eşleme: Genel Bakış "Son boost verdict'i" ile İçerik > Boost geçmişi
      aynı kayda farklı isim vermesin.
   ⚠️ Bilinmeyen değer ham basılmıyor: enum büyürse "Bilinmiyor" diyoruz,
      İngilizce bir sabit göstermek yerine. */
function boostDurumu(status){
  const m = {
    GENERATED:   ['Üretildi', 'warn'],
    DEPLOYED:    ['Dağıtıldı', 'ok'],
    VERIFIED:    ['Doğrulandı', 'ok'],
    FAILED:      ['Başarısız', 'no'],
    ROLLED_BACK: ['Geri alındı', 'no'],
  };
  return m[status] || ['Bilinmiyor', 'no'];
}

/* ——— DAĞITIM DURUMU: ÜÇ DURUMLU ALANI ÜÇ DURUMLU OKU ———
   ⚠️⚠️ ÖLÇÜLMÜŞ HATA (08-14): panelin üç yeri `deployNeeded` boolean'ına
      bakıyordu ve "hiç varlık yok" durumu (`needed:false`, `status:'no_assets'`)
      "Canlı" diye okunuyordu. Sonuç: hiçbir şey kurmamış FREE kullanıcıya
      "Siteye bağlantı: Kurulu · canlı" deniyor, hemen altında "Son boost
      verdict'i: Henüz iyileştirme yok" yazıyordu; kart kendi içinde çelişiyordu.
      FREE planda injector zaten kapalı (config/plans.js), yani imkânsız bir
      durum canlı gösteriliyordu.
   ⚠️ API `deployStatus` dizesini ZATEN döndürüyor (dashboardController portföy
      yanıtı); yapılan iş yalnız onu tüketmek. Üç yüzey (Genel Bakış Yapısal
      Sinyal · Kurulum rozeti · Portföy Deploy sütunu) aynı eşlemeyi
      paylaşıyor ki biri düzelip diğeri yalan söylemesin.
   ⚠️ Eski kayıtlarda alan olmayabilir: dize yoksa boolean'a düşülüyor. */
function deployDurumu(t){
  const s = t && t.deployStatus;
  const m = {
    live:          { etiket:'Canlı',            kisa:'Kurulu · canlı',    ton:'ok' },
    no_assets:     { etiket:'Varlık yok',       kisa:'Henüz varlık yok',  ton:'' },
    pending_install:{ etiket:'Kurulum bekliyor', kisa:'Kurulum bekliyor',  ton:'warn' },
    not_deployed:  { etiket:'Beklemede',        kisa:'Kurulmadı',         ton:'warn' },
    deploy_failed: { etiket:'Dağıtılamadı',     kisa:'Doğrulanamadı',     ton:'no' },
    unknown:       { etiket:'Bilinmiyor',       kisa:'Bilinmiyor',        ton:'' },
  };
  if (s && m[s]) return m[s];
  if (!t) return m.unknown;
  return t.deployNeeded ? m.not_deployed : m.unknown;
}

// Boş-durum kartı (sahte veri yerine dürüst mesaj).
// ⚠️ Renk `--sub`: `--faint` bu zeminde 2,60 ölçtü (AA eşiği 4,5) ve bu kutu
//    KALICI bir mesaj taşıyor, geçici bir yükleme metni değil. Gerekçenin
//    tamamı app.html'deki token tanımında.
function emptyVis(msg){
  return '<div class="card"><div class="s" style="padding:18px 4px;text-align:center;color:var(--sub)">'+esc(msg)+'</div></div>';
}

/* ——— AKSİYON SIRALAMA VE YÜK YARDIMCILARI ———
   ⚠️ BURAYA `panel/03-tenant.js`TEN TAŞINDI (08-19 ölü kod temizliği). O parça
      tamamen `renderTenant` zinciriydi ve `route()`tan hiç çağrılmıyordu, yani
      dosya silindi; bu iki yardımcı ise CANLI: `wireOverviewData` aksiyonları
      `taskPriorityMeta(...).rank` ile sıralıyor, `aksiyonKutucugu` da
      `actionPayload` ile uca gidecek gövdeyi hazırlıyor.
      Denenip vazgeçilen yol: dosyayı olduğu gibi bırakıp yalnız içini boşaltmak;
      parça listesi (server.js + build-js.mjs) boş bir dosyayı taşımaya devam
      ederdi ve "neden duruyor" sorusu her okuyanda tekrar sorulurdu. */

// Görev önceliği (rakip incelemesinden): payload'daki MEVCUT etki (action.priority) + efor
// (action.effort) sinyallerinden türetilir — yeni alan UYDURULMAZ.
//  Acil   = yüksek etki + düşük/orta efor (hızlı yüksek-değer kazanım).
//  Yüksek = yüksek etki (yüksek efor) VEYA orta etki + düşük efor.
//  Orta   = kalanlar. rank = liste sıralaması (küçük = önce).
function taskPriorityMeta(action) {
  const impact = action?.priority === 'high' ? 2 : action?.priority === 'medium' ? 1 : 0;
  const effort = action?.effort === 'high' ? 2 : action?.effort === 'low' ? 0 : 1;
  if (impact === 2 && effort <= 1) return { tier: 'urgent', rank: 0, label: 'Acil', cls: 'text-red-300 bg-red-500/10 border-red-400/30' };
  if (impact === 2 || (impact === 1 && effort === 0)) return { tier: 'high', rank: 1, label: 'Yüksek', cls: 'text-amber-300 bg-amber-500/10 border-amber-400/20' };
  return { tier: 'medium', rank: 2, label: 'Orta', cls: 'text-cyan-300 bg-cyan-500/10 border-cyan-400/20' };
}

function actionPayload(action) {
  return {
    /* ⚠️⚠️ `code` GÖNDERİLMEK ZORUNDA (08-17). Sunucu `updateActionProgress`
       içinde anahtarı bu gövdeden YENİDEN hesaplıyor ve kimlik artık koddan
       türüyor. Kod düşerse hesap metin hash'ine düşer, adresteki kod hash'iyle
       eşleşmez ve ilk işaretlemede 400 döner ("Aksiyon anahtarı ile içerik
       eşleşmiyor"), yani "yapıldı" düğmesi hiç çalışmaz. */
    code: action.code || undefined,
    title: action.title,
    priority: action.priority,
    effort: action.effort,
    expectedImpact: action.expectedImpact || '',
    why: action.why || '',
    how: action.how || '',
    targetQueries: action.targetQueries || [],
    suggestedSections: action.suggestedSections || [],
  };
}

/* ——— AKSİYON KUTUCUĞU: ÜÇ YÜZEYİN ORTAK PARÇASI ———
   ⚠️⚠️ ÖLÇÜLMÜŞ KUSUR (08-14): kutucuklar `cursor:pointer` ile tıklanabilir
      GÖRÜNÜYOR ama hiçbir yerde dinleyicileri yoktu. Uç MEVCUT ve CLIENT'e açık
      (PATCH /api/v1/insights/:tid/actions/:actionKey); çalışan tek bağlama artık
      çağrılmayan eski ekranda kalmıştı (`[data-action-toggle]`).
      Sonucu üç kat: "İlerleme" çubuğu ve "N / M tamamlandı" sonsuza kadar 0,
      "Tamamlanan" kartı hep boş, "+X puan gözlemlendi" rozeti hiç çıkamıyor.
      Yani ürünün koçluk döngüsü panelden kapalıydı.
   ⚠️ `span` DEĞİL `button`: tıklanabilir bir öğe klavyeyle de erişilebilmeli.
      Görsel stil aynı kalıyor (app.html'de buton sıfırlaması var).
   ⚠️ YÜK (payload) ŞART: sunucu `action` gövdesini istiyor ve anahtarla
      eşleştiğini doğruluyor (`createActionKey`); anahtarı gönderip gövdeyi
      göndermezsek 400 alırız. Yük burada, çizim anında saklanıyor.
   ⚠️ `actionKey` yoksa kutucuk BUTON OLMUYOR: eski/eksik kayıtta tıklanabilir
      görünen ama çalışmayan bir düğme bırakmaktansa süs olarak kalsın. */
const _panelAksiyonYuku = new Map();
function aksiyonKutucugu(a, sinif){
  const ikon = '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"><path d="m5 12 5 5 9-11"/></svg>';
  const key = (a && a.actionKey) ? String(a.actionKey) : '';
  if (!key) return '<span class="'+sinif+'" aria-hidden="true">'+ikon+'</span>';
  _panelAksiyonYuku.set(key, actionPayload(a));
  const done = a.done ? 'true' : 'false';
  const etiket = (a.done ? 'Tamamlandı işaretini kaldır: ' : 'Tamamlandı olarak işaretle: ') + (a.title || '');
  return '<button type="button" class="'+sinif+'" data-aksiyon-kutu data-aksiyon-anahtar="'+esc(key)+'"'
    + ' data-aksiyon-yapildi="'+done+'" aria-pressed="'+done+'" title="'+esc(etiket)+'" aria-label="'+esc(etiket)+'">'+ikon+'</button>';
}

/** Kutucukları uca bağla. Tenant yoksa tıklama dürüstçe sebebini söylüyor. */
function aksiyonKutucuklariniBagla(root, tid){
  root.querySelectorAll('[data-aksiyon-kutu]').forEach(function(btn){
    btn.onclick = async function(){
      const key = btn.getAttribute('data-aksiyon-anahtar');
      const yuk = key ? _panelAksiyonYuku.get(key) : null;
      if (!tid){ toast('Aksiyon işaretlemek için önce bir site ekle.', 'info'); return; }
      if (!yuk){ toast('Aksiyon bilgisi bulunamadı; sayfayı yenileyip tekrar dene.', 'error'); return; }
      const yeni = btn.getAttribute('data-aksiyon-yapildi') !== 'true';
      btn.disabled = true;
      try {
        await api('/api/v1/insights/'+encodeURIComponent(tid)+'/actions/'+encodeURIComponent(key),
          { method:'PATCH', body:{ done: yeni, action: yuk } });
        toast(yeni ? 'Aksiyon tamamlandı olarak işaretlendi.' : 'Aksiyon tekrar açık duruma alındı.', 'ok');
        /* ⚠️ TAM TUR ŞART, tek satırı elle boyamak YETMEZ: ilerleme çubuğu,
           "N / M tamamlandı", "Tamamlanan" kartı ve gözlem rozeti aynı yanıttan
           besleniyor. Kullanıcının baktığı ekran değişmiyor (ovSwitch
           çağrılmıyor), yalnız kaplar yeniden doluyor. */
        wireOverviewData();
      } catch(err){ toast(err.message, 'error'); btn.disabled = false; }
    };
  });
}

// Aksiyon/görev satırı (overview + görevler ortak görünüm).
function actionItemHtml(a){
  const impW = (p) => p==='high'?'yüksek':p==='medium'?'orta':'düşük';
  const effW = (e) => e==='high'?'yüksek':e==='low'?'düşük':'orta';
  const chk = aksiyonKutucugu(a, 'chk');
  /* PUAN ROZETI (09-05). Sunucu aksiyonu alti boyutta olcuyor
     (services/insights/firsatPuani.js) ve olculemeyen boyutu ORTA DEGER
     YAPMIYOR.
     UYARI: "6 boyuttan 4'u olculdu" bilgisi GOSTERILIYOR. Yalniz puani
       gostermek, eksik olculmus bir sayiyi kesin gibi sunmak olurdu.
     UYARI: Puani olmayan aksiyonda rozet HIC cizilmiyor; "0 puan" yazmak
       "kotu firsat" diye okunurdu, oysa dogrusu "puanlayamadik". */
  var puanRozeti = '';
  if (a.puan && typeof a.puan.skor === 'number') {
    var eksik = (a.puan.eksikBoyutlar || []).length;
    var not = eksik
      ? ' (6 ölçütten ' + (6 - eksik) + '\u2019si ölçüldü)'
      : '';
    puanRozeti = '<span class="tag imp" title="Etki, güven, efor, maliyet, tazelik ve riskten hesaplanır'
      + esc(not) + '">Öncelik puanı: ' + esc(String(a.puan.skor)) + not + '</span>';
  }
  const tags = a.done
    ? '<span class="tag eff">Tamamlandı</span>'
    : puanRozeti + '<span class="tag imp">Etki: '+impW(a.priority)+'</span><span class="tag eff">Efor: '+effW(a.effort)+'</span>';

  /* BASLAT DUGMESI (09-05). Bazi isler otomatik yapilabiliyor
     (services/insights/firsatKopru.js). Panel HANGISININ otomatik oldugunu
     BILMIYOR; sunucu soyluyor.
     UYARI: DUGMEYI HERKESE CIZMIYORUZ. Otomatik karsiligi olmayan bir ise
       "Başlat" dugmesi koymak, basip "bu is elle yapilir" cevabi alan
       kullanicida bozuk bir ozellik izlenimi birakirdi. Sunucu
       `otomatik: true` dedigi aksiyonlarda cikiyor. */
  /* UYARI: `code` GONDERILIYOR, `actionKey` DEGIL. Ikisi ayni sey degil:
     `actionKey`, kodun sha256 ozeti (createActionKey). Uc esleme haritasini
     KODLA aritiyor; ozet gonderilirse hicbir zaman eslesmez ve uc SESSIZCE
     "bu is elle yapilir" der. Yani hata gorunmez olurdu: dugme calisir gibi
     gorunur, her seferinde ayni yanlis cevabi verirdi. */
  var baslatDugmesi = (!a.done && a.otomatik && a.code)
    ? '<button type="button" class="btn btn-ghost-d" data-firsat-baslat="' + esc(String(a.code))
      + '" style="margin-left:auto;flex:none">Başlat</button>'
    : '';

  return '<div class="act'+(a.done?' done':'')+'">'+chk+'<div class="ab"><div class="atitle">'+esc(a.title||'')+'</div><div class="atags">'+tags+'</div></div>'+baslatDugmesi+'</div>';
}

/* Baslat dugmelerini uca bagla.
   UYARI: DELEGASYON DEGIL dogrudan baglama kullaniliyor, cunku aksiyon
     satirlari `aksiyonKutucuklariniBagla` ile ayni turda yeniden ciziliyor ve
     o fonksiyon da dogrudan bagliyor; iki farkli desen ayni listede
     kafa karistirici olurdu. Yeniden cizim `onclick` uzerine yazdigi icin
     dinleyici birikmiyor. */
/* Mikro-dolari okunur paraya cevirir. `null` "0" DEGIL. */
function firsatPara(mikroUsd){
  if (mikroUsd === null || mikroUsd === undefined) return null;
  var usd = mikroUsd / 1000000;
  if (usd > 0 && usd < 0.01) return '0,01 $ altı';
  return usd.toFixed(2).replace('.', ',') + ' $';
}

/* Onay metni. UYARI: BILINMEYEN MALIYET "ucuz" diye sunulmuyor. */
function firsatMaliyetMetni(on){
  var t = on && on.tahmin ? on.tahmin : null;
  var satir = [];
  if (t && t.tahminMikroUsd !== null && t.tahminMikroUsd !== undefined) {
    satir.push('Tahmini maliyet: ' + firsatPara(t.tahminMikroUsd)
      + (t.ustSinirMikroUsd ? ' (bazen ' + firsatPara(t.ustSinirMikroUsd) + ' kadar)' : ''));
    satir.push('Bu tahmin son ' + t.ornekSayisi + ' çalışmanın ölçülen maliyetinden.');
  } else {
    satir.push('Bu işin maliyeti henüz ölçülemedi, yani bir tahmin veremiyoruz.');
    if (t && t.tavanMikroUsd) satir.push('Üst sınır ' + firsatPara(t.tavanMikroUsd) + '; bu bir tavan, tahmin değil.');
  }
  if (t && t.olculemeyenKosum) {
    satir.push(t.olculemeyenKosum + ' çalışmanın maliyeti ölçülemedi; gerçek tutar daha yüksek olabilir.');
  }
  satir.push('');
  satir.push(on && on.onayGerekecek
    ? (on.pahali ? 'Bu iş alışılmışın üzerinde tuttuğu için ayrıca onayınız istenecek.'
                 : 'Bu iş sitenize yazdığı için ayrıca onayınız istenecek.')
    : 'Başlatılsın mı?');
  return satir.join('\n');
}

function firsatBaslatDugmeleriniBagla(root, tid){
  root.querySelectorAll('[data-firsat-baslat]').forEach(function(btn){
    btn.onclick = async function(){
      const kod = btn.getAttribute('data-firsat-baslat');
      if (!tid){ toast('Önce bir site seçin.', 'info'); return; }
      btn.disabled = true;
      try {
        /* UYARI 1: MALIYET ONCE GOSTERILIYOR. Is baslatildiktan SONRA maliyet
             gostermek, para harcandiktan sonra haber vermek olurdu.
           UYARI 2: TAHMIN YOKSA "0" ya da "ucuz" DENMIYOR; bilinmedigi
             soyleniyor ve yerine TAVAN gosteriliyor, tavan oldugu da yaziliyor.
             Bu ayrim urunun kendisi: olcemedigimiz seyi sifir gostermek olmayan
             bir guvence verir. */
        const on = await api('/api/v1/insights/'+encodeURIComponent(tid)+'/firsat/'+encodeURIComponent(kod)+'/tahmin');
        if (on && on.elle) { toast('Bu iş sizde: otomatik yapılabilen bir karşılığı yok.', 'info'); btn.disabled = false; return; }
        if (!confirm(firsatMaliyetMetni(on))) { btn.disabled = false; return; }

        const r = await api('/api/v1/insights/'+encodeURIComponent(tid)+'/firsat/'+encodeURIComponent(kod)+'/baslat',
          { method:'POST', body:{} });
        /* UYARI: UC ELLE YAPILAN ISE DE 200 DONUYOR; "hata" gibi gostermiyoruz. */
        if (r && r.elle) { toast('Bu iş sizde: otomatik yapılabilen bir karşılığı yok.', 'info'); }
        else if (r && r.onayId) { toast('Onayınız için Komuta Merkezi\u2019ne eklendi.', 'ok'); }
        else { toast('İş sıraya alındı. Bitince Komuta Merkezi\u2019nde görünür.', 'ok'); }
      } catch(err){ toast(err.message, 'error'); }
      btn.disabled = false;
    };
  });
}
const COV_CHK = '<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"><path d="m5 12 5 5 9-11"/></svg>';
function covRow(covered, main, extra){
  return '<div class="cov-row '+(covered?'yes':'no')+'"><span class="ci2">'+(covered?COV_CHK:'')+'</span><div class="ct">'+main+'</div>'+(extra||'')+'</div>';
}
// Puan dizisinden SVG alan+çizgi path (verilen viewBox boyutlarında). <2 nokta → null.
function buildChartPaths(pts, X0, X1, Y0, Y1){
  const a = Array.isArray(pts) ? pts.filter(function(v){ return typeof v==='number'; }) : [];
  if (a.length < 2) return null;
  const xf = function(i){ return X0+(i/(a.length-1))*(X1-X0); };
  const yf = function(v){ return Y1-(Math.max(0,Math.min(100,v))/100)*(Y1-Y0); };
  let line=''; for(let i=0;i<a.length;i++){ line+=(i?' L':'M')+xf(i).toFixed(1)+','+yf(a[i]).toFixed(1); }
  return { line: line, area: line+' L'+xf(a.length-1).toFixed(1)+','+Y1+' L'+xf(0).toFixed(1)+','+Y1+' Z' };
}
// Görünürlük ekranı alt-sekmelerini ins.coaching.* + AI trafik uçları ile doldur (sahte yok → veri yoksa boş-durum).
function bindVisibility(root, ins, traf, crawl, pencereGun, trafikHatasi){
  const coaching = (ins && ins.coaching) ? ins.coaching : null;
  /* ⚠️ KİLİT NOTU EN ÜSTTE: AI ölçümü pakette kapalıysa bu ekranın kartları
     kalıcı olarak boş kalıyor ve altındaki cümleler "ilk tarama tamamlanınca"
     diyor. Sebep söylenmezse kullanıcı olmayan bir taramayı bekler. Kilit
     bilinmiyorsa (sözleşme alanı gelmediyse) hiçbir şey basılmıyor. */
  aiKilitNotunuYaz(root.querySelector('.screen[data-screen="visibility"] .screen-body'), ins);
  // ── Motorlar alt-sekmesi: timeline + SoV + Sinyaller (gerçek veri)
  /* ⚠️⚠️ ÖLÇÜM YOKKEN SAYI BASMA (08-14 denetim bulgusu). Burada koşulsuz
     `Number(ins && ins.clientScore)||0` vardı: `ins` yokken (sıfır siteli
     kullanıcı ya da anlık patlayan insights ucu) rozetlere "Marka %0 · Rakip
     %0" yazılıyordu. Markup nötr açılıyor (tire), JS onu sıfırla EZİYORDU;
     yani sahte veri markup'tan çıkarılıp JS'e taşınmış oluyordu. Hiç ölçüm
     yapılmamış kullanıcıya "görünürlüğün %0" demek, ölçülmüş bir düşüşü ilan
     etmekle aynı şey.
     ⚠️ `clientScore` SUNUCUDA null geliyor (insightsController: latestMetric
        yoksa `?? null`), yani "sayı mı" kontrolü ölçümün var/yok testi.
     ⚠️⚠️ KARAR ARTIK ORTAK YARDIMCIDA (`olculduMu`): ilk düzeltme yalnız bu
        fonksiyonu kapatmıştı ve sınıf açık kaldı, Rakipler ekranı ile Genel
        Bakış halkası aynı "%0"ı basmaya devam etti. Dördü de aynı kapıdan
        geçiyor. */
  /* KRİTİK: 08-15: `avgCompetitorScore` DOĞRUDAN OKUNUYORDU ve sunucu hiç taranmış
     rakip yokken oraya 0 yazıyordu; rozet "Rakip %0", not "rakip ortalaması %0"
     ve fark "+42 puan" diyordu. Ortak kapı `rakipOrtalamasi`/`rakipFarki`: ikisi
     de ölçülmüş rakip yoksa (ya da paket rakip AI ölçümü içermiyorsa) null
     döndürüyor, yani bu ekranda rakip tarafı komple susuyor. */
  const olculdu = olculduMu(ins);
  const cs = olculdu ? Math.round(ins.clientScore) : null;
  const acsHam = rakipOrtalamasi(ins);
  const acs = acsHam === null ? null : Math.round(acsHam);
  const gap = rakipFarki(ins);
  const tlb = root.querySelector('#visTlBadges');
  if (tlb){
    /* UYARI: `acs ? …` DEĞİL `acs !== null`: ölçülüp 0 çıkan rakip ortalaması da bir
       sonuç, truthy kontrolü onu ölçülmemiş sayıp fark rozetini yutuyordu. */
    tlb.innerHTML = olculdu
      ? '<span class="badge ok" style="padding:3px 10px"><span class="pt"></span>Marka %'+cs+'</span>'
        + (acs!==null ? '<span class="badge no" style="padding:3px 10px"><span class="pt"></span>Rakip %'+acs+'</span>' : '')
        + (gap!==null ? '<span class="badge" style="color:var(--accent); background:var(--accent-soft)">Fark '+(gap>=0?'+':'')+gap+' puan</span>' : '')
      : '<span class="badge" style="padding:3px 10px;color:var(--sub);background:var(--inset)"><span class="pt"></span>Henüz ölçüm yok</span>';
  }
  const weeks = ins && ins.timeline && Array.isArray(ins.timeline.weeks) ? ins.timeline.weeks : [];
  const tlPts = weeks.map(function(w){ return typeof w.clientScore==='number'?w.clientScore:null; });
  const tlArea = root.querySelector('#visTlArea'), tlLine = root.querySelector('#visTlLine');
  if (tlArea && tlLine){ const p = buildChartPaths(tlPts, 10, 410, 20, 140); tlArea.setAttribute('d', p?p.area:''); tlLine.setAttribute('d', p?p.line:''); }
  const tln = root.querySelector('#visTlNotes');
  if (tln){
    const win = coaching && Array.isArray(coaching.winningQueries) ? coaching.winningQueries.slice(0,3) : [];
    const fail = coaching && Array.isArray(coaching.failingQueries) ? coaching.failingQueries.slice(0,3) : [];
    /* ⚠️ Aynı kural rozetlerde de var: ölçüm yoksa cümle KURULMUYOR. Eskiden
       burası "Marka %0 · rakip ortalaması %0" yazıyordu. */
    let h = olculdu
      ? '<div class="tl-sub">Görünürlük özeti</div><div class="tl-note">Marka <b style="color:var(--ink)">%'+cs+'</b>'+(acs!==null?' · rakip ortalaması %'+acs:'')+(gap!==null?' · fark <b style="color:var(--accent)">'+(gap>=0?'+':'')+gap+' puan</b>':'')+'</div>'
      /* ⚠️ KİLİTLİ PAKETTE "ilk tam tarama tamamlanınca" YALAN OLUR: o tarama
         hiç koşmayacak. Cümle sebebi söylüyor (bkz. aiKilitliBeklemeCumlesi). */
      : '<div class="tl-sub">Görünürlük özeti</div><div class="tl-note">'
        + esc(aiKilitliBeklemeCumlesi(ins, 'İlk tam tarama tamamlanınca marka görünürlüğün ve rakip ortalaması burada görünür.'))
        + '</div>';
    if (win.length) h += '<div class="tl-sub" style="margin-top:16px">Güçlü sorgular</div>'+win.map(function(q){ return '<div class="tl-row"><span class="tq2">'+esc(q.query)+'</span><span class="tl-badge up">%'+Math.round(q.score)+'</span></div>'; }).join('');
    if (fail.length) h += '<div class="tl-sub" style="margin-top:16px">Zayıf sorgular</div>'+fail.map(function(q){ return '<div class="tl-row"><span class="tq2">'+esc(q.query)+'</span><span class="tl-badge dn">%'+Math.round(q.score)+'</span></div>'; }).join('');
    tln.innerHTML = h;
  }
  const msov = root.querySelector('#visMotorSov');
  if (msov){
    const clientDom = (ins && ins.tenant && ins.tenant.name) || 'Siz';
    /* KRİTİK: 08-15: RAKİP SATIRLARI ÖLÇÜM SÜZGECİNDEN GEÇİYOR. `Number(c.score)||0`
       yüzünden ölçülmemiş rakip "%0" çubuğuyla çiziliyor, üstelik `rows.length>1`
       şartını da doldurup kartı "veri var" hâline getiriyordu. */
    const rows = [{name:clientDom, score:cs, you:true}].concat(olculenRakipler(ins).map(function(c){ return {name:c.name||domainLabel(c.url)||'?', score:Math.round(rakipSkoru(c)), you:false}; }));
    rows.sort(function(a,b){ return b.score-a.score; });
    const max = Math.max.apply(null,[1].concat(rows.map(function(r){return r.score;})));
    /* ⚠️ `olculdu` ŞARTI EKLENDİ: ölçüm yokken kendi satırımız `score:null` ile
       çiziliyordu ve ekrana "%null" düşüyordu (cs artık sayı değil). Kıyas
       zaten anlamsız: karşılaştıracak bir skorumuz yok. */
    msov.innerHTML = (olculdu && rows.length>1)
      ? rows.map(function(r){ return sovSatiriHtml({ ad:r.name, skor:r.score, max:max, siz:r.you, onde:!r.you && r.score>cs }); }).join('')
      /* ⚠️ Rakip takibi KAPALIYSA "ilk tam taramadan sonra görünür" YANLIŞ:
         beklemekle gelmiyor. Kapı KADEME değil PAKET (competitorsPerSite).
         ⚠️⚠️ 08-14: `competitorsPerSite === false` dalı ARTIK KOŞMUYOR (FREE 1
            rakip alıyor) ve tek başına kaldığında yanlış cevap veriyordu:
            ücretsiz kullanıcıya "beklersen gelir" deniyordu, oysa rakibini
            kendisi girmediyse hiç gelmeyecek. Cümle ortak kaynaktan
            (`rakipSovBosCumlesi` → `rakipKapsamCumlesi`) geliyor; rakip AI
            ölçümü kapalı olan pakette "ilk taramadan sonra görünür" cümlesi
            hiç kurulmuyor (o tarama koşmayacak). */
      : '<div class="tiny" style="color:var(--sub);padding:8px 2px">'+esc(rakipSovBosCumlesi(ins, olculdu))+'</div>';
  }
  const sig = root.querySelector('#visSignals');
  if (sig){
    const lines = [];
    const sector = ins && ins.tenant && ins.tenant.businessType;
    if (sector) lines.push(['Sektör', esc(sectorLabelTR(sector))]);
    const aq = coaching && coaching.answerQuality;
    if (aq && aq.sentiment && aq.sentiment.measured){ const lbl={positive:'Olumlu',neutral:'Nötr',negative:'Olumsuz'}[aq.sentiment.dominant]||'—'; lines.push(['Yanıt duygusu (tahmini)', lbl]); }
    if (aq && aq.avgPosition!=null) lines.push(['Ortalama sıra', aq.avgPosition+'.']);
    sig.innerHTML = lines.length ? lines.map(function(l){ return '<div class="gline"><span>'+l[0]+'</span><b>'+l[1]+'</b></div>'; }).join('') : '<div class="tiny" style="color:var(--sub);padding:6px 0">Sinyal verisi için tam tarama gerekiyor.</div>';
  }
  // ⚠️ Isı haritasını gizleyen satır KALDIRILDI: kart markup'tan çıktı, gizlenecek
  //    bir şey kalmadı (gerekçe Görünürlük ekranındaki yorumda).
  // — Kaybedilenler: failingQueries + diagnosis.reasons
  const lost = root.querySelector('#visLost');
  if (lost){
    const fq = coaching && Array.isArray(coaching.failingQueries) ? coaching.failingQueries : [];
    const reasons = coaching && coaching.diagnosis && Array.isArray(coaching.diagnosis.reasons) ? coaching.diagnosis.reasons : [];
    let html = '';
    if (fq.length){
      const rows = fq.map(function(q){
        const sc = Math.round(Number(q.score)||0);
        const rivals = (Array.isArray(q.topCompetitors)&&q.topCompetitors.length)
          ? ' <span class="tiny" style="color:var(--sub)">· '+esc(q.topCompetitors.slice(0,2).map(function(c){return c.name;}).join(', '))+'</span>' : '';
        return '<div class="lost-row"><span class="lq">'+esc(q.query)+rivals+'</span><span class="lp">%'+sc+'</span></div>';
      }).join('');
      html += '<div class="card"><div class="card-h"><div><div class="t" style="color:var(--neg)">Hâlâ Kaybedilen Sorgular ('+fq.length+')</div><div class="s">AI yanıtlarında en zayıf göründüğün sorgular</div></div><span class="seeall" data-screen="actions">Aksiyon öner →</span></div>'+rows+'</div>';
    }
    if (reasons.length){
      const tagCls = (s) => s==='critical'?'high':s==='warning'?'med':'low';
      const tagTxt = (s) => s==='critical'?'Kritik':s==='warning'?'Önemli':'Bilgi';
      const items = reasons.map(function(r){
        return '<div class="reason-item"><div class="rh"><div class="rt">'+esc(r.title||'')+'</div><span class="tag '+tagCls(r.severity)+'">'+tagTxt(r.severity)+'</span></div><div class="rd">'+esc(r.explanation||r.evidence||'')+'</div></div>';
      }).join('');
      html += '<div class="card"><div class="card-h"><div><div class="t">Neden Alıntılanmadınız?</div><div class="s">AI yanıtlarında marka görünürlüğü teşhisi</div></div></div>'+items+'</div>';
    }
    lost.innerHTML = html || emptyVis('Henüz kaybedilen sorgu verisi yok; ilk tam tarama sonrası burada görünür.');
  }
  // — Görevler: coaching.actions
  const tasks = root.querySelector('#visTasks');
  if (tasks){
    const acts = coaching && Array.isArray(coaching.actions) ? coaching.actions : [];
    if (acts.length){
      const open = acts.filter(function(a){ return !a.done; }).length;
      tasks.innerHTML = '<div class="card"><div class="card-h"><div><div class="t">Görev Listesi</div><div class="s">'+acts.length+' görev · '+open+' açık</div></div><span class="seeall" data-screen="actions">Tümü →</span></div>'+acts.map(actionItemHtml).join('')+'</div>';
    } else tasks.innerHTML = emptyVis('Şu an açık görev yok.');
  }
  // — Kalite: answerQuality + factuality + fanOut + persona + contentBrief
  const qual = root.querySelector('#visQuality');
  if (qual){
    let html = '';
    const aq = coaching && coaching.answerQuality;
    if (aq && aq.measured){
      const s = aq.sentiment || {};
      const sLbl = { positive:'Olumlu', neutral:'Nötr', negative:'Olumsuz' };
      const quote = aq.sample
        ? '<div class="yq-quote">'+(aq.sample.sentiment==='negative'?'⚠ ':'')+'AI seni şöyle anlatıyor: "'+esc(aq.sample.query)+'"'+(aq.sample.engine?' ('+esc(aq.sample.engine)+')':'')+' → '+(sLbl[aq.sample.sentiment]||'')+'</div>' : '';
      html += '<div class="card"><div class="card-h"><div><div class="t">Yanıt Kalitesi</div><div class="s">"var/yok"un ötesi: kaçıncı sırada anılıyorsun + çevredeki dil</div></div></div>'
        + '<div class="yq"><div><div class="yl">Ort. sıra</div><div class="yrank">'+(aq.avgPosition!=null?aq.avgPosition+'.':'—')+'</div></div>'
        + '<div><div class="yl">Duygu (tahmini)</div><div class="sent"><span class="s-up">▲ '+(s.positive||0)+'</span><span class="s-neu">● '+(s.neutral||0)+'</span><span class="s-dn">▼ '+(s.negative||0)+'</span></div></div></div>'
        + quote + '<div class="note2">Duygu sözlük-tabanlı tahmindir (negasyonu tam çözmez); yön gösterir, kesin değildir.</div></div>';
    }
    const f = coaching && coaching.factuality;
    if (f && f.measuredRuns){
      const flagged = f.flaggedRuns > 0;
      const body = flagged
        ? (f.sample ? '"'+esc(f.sample.query)+'"'+(f.sample.engine?' ('+esc(f.sample.engine)+')':'')+' → '+esc(f.sample.message||'') : 'Bazı yanıtlarda doğrulanması gereken olası tutarsızlık var.')
        : 'Taranan yanıtlarda doğrulanmış verinle çelişen iddia yok; halüsinasyon riski düşük.';
      html += '<div class="card"><div class="card-h"><div><div class="t">'+(flagged?'⚠ Olası Olgusal Tutarsızlık':'<span style="color:var(--accent)">✓</span> Olgusal Tutarsızlık Bulunamadı')+'</div><div class="s">AI iddiaları doğruladığın veriyle (kuruluş yılı, Google puanı, iş kolu) karşılaştırılır</div></div></div><div class="note2" style="margin-top:0">'+body+'</div></div>';
    }
    const fo = coaching && coaching.fanOut;
    if (fo && Array.isArray(fo.fanOut) && fo.fanOut.length){
      const p = Math.round((Number(fo.coverageRate)||0)*100);
      const rows = fo.fanOut.map(function(x){ return covRow(x.covered, esc(x.question)); }).join('');
      html += '<div class="card"><div class="card-h"><div><div class="t">Alt-soru Kapsaması</div><div class="s">query fan-out: kapsamadığın = içerik boşluğu</div></div><span class="covbadge '+(p>=60?'ok':'warn')+'">%'+p+' kapsama</span></div><div class="cov">'+rows+'</div><div class="note2">"○" alt-soruları bir H2/FAQ ile cevapla (içerik taslağı üretebilirsin).</div></div>';
    }
    const pc = coaching && coaching.personaCoverage;
    if (pc && Array.isArray(pc.personas) && pc.personas.length){
      const p = pc.total ? Math.round((pc.coveredCount/pc.total)*100) : 0;
      const rows = pc.personas.map(function(x){
        const main = esc(x.label)+' <span style="color:var(--sub)">· '+esc(x.desc||'')+'</span>';
        const extra = x.covered ? '' : '<span class="cadd">+ "'+esc(x.suggestedQuery||'')+'"</span>';
        return covRow(x.covered, main, extra);
      }).join('');
      html += '<div class="card"><div class="card-h"><div><div class="t">Persona Kapsaması</div><div class="s">alıcı-zihniyeti: izlemediğin persona = göremediğin açık</div></div><span class="covbadge '+(p>=60?'ok':'warn')+'">%'+p+' kapsama</span></div><div class="cov">'+rows+'</div></div>';
    }
    const cb = coaching && coaching.contentBrief;
    if (cb && Array.isArray(cb.sections) && cb.sections.length){
      const rows = cb.sections.map(function(s){ return covRow(s.covered, 'H2: '+esc(s.heading)+'<div class="cn2">'+esc(s.guidance||'')+'</div>'); }).join('');
      html += '<div class="card"><div class="card-h"><div><div class="t">İçerik Brief\'i</div><div class="s">'+esc(cb.pillarTitle||'yazılacak sayfa iskeleti')+'</div></div><span class="covbadge ok">'+(Number(cb.coveredCount)||0)+'/'+(Number(cb.total)||cb.sections.length)+' bölüm</span></div><div class="cov">'+rows+'</div><div class="note2">'+esc(cb.note||'Eksik (○) bölümleri gerçek bilgiyle doldur; uydurma yok.')+'</div></div>';
    }
    qual.innerHTML = html || emptyVis('Yanıt kalitesi metrikleri için tam kapsamlı bir tarama gerekiyor.');
  }
  // — Huni: coaching.funnel.stages
  const fun = root.querySelector('#visFunnel');
  if (fun){
    const stages = coaching && coaching.funnel && Array.isArray(coaching.funnel.stages) ? coaching.funnel.stages : [];
    if (stages.length){
      const lbl = { discovery:'Keşif', evaluation:'Değerlendirme', decision:'Karar' };
      const cells = stages.map(function(s){
        const v = (s.avgVisibility==null) ? null : Math.round(s.avgVisibility);
        return '<div class="fstage"><div class="fp">'+(v==null?'—':'%'+v)+'</div><div class="fl">'+esc(lbl[s.stage]||s.stage)+'</div><div class="fn">'+(Number(s.queryCount)||0)+' soru'+(s.failingCount?' · '+s.failingCount+' zayıf':'')+'</div><div class="fbar"><i style="width:'+(v==null?0:v)+'%"></i></div></div>';
      }).join('');
      fun.innerHTML = '<div class="card"><div class="card-h"><div><div class="t">Satın Alma Hunisi</div><div class="s">Sorgu niyetine göre görünürlük: karara yaklaştıkça düşer</div></div></div><div class="funnel">'+cells+'</div></div>';
    } else fun.innerHTML = emptyVis('Huni kırılımı için tam kapsamlı bir tarama gerekiyor.');
  }
  // — Kaynaklar: coaching.sourceGap (alıntı kaynakları + sorgu boşlukları) + offSiteStrategy
  const src = root.querySelector('#visSources');
  if (src){
    const sg = coaching && coaching.sourceGap;
    const off = coaching && coaching.offSiteStrategy;
    const typeLbl = { competitor:'Rakip', directory:'Dizin', review:'Yorum platformu', social:'Sosyal profil', authority:'Editoryal otorite', opaque:'Yönlendirmeli kaynak' };
    let html = '';
    const showcase = (sg && Array.isArray(sg.sourceDomains) ? sg.sourceDomains : []).filter(function(i){ return (i.gapCount||0) > 0; }).slice(0, 8);
    const gaps = (sg && Array.isArray(sg.gaps) ? sg.gaps : []).slice(0, 6);
    if (showcase.length || gaps.length){
      const left = showcase.map(function(i){
        const q = esc((i.gapQueries||i.queries||[]).slice(0,3).join(' · '));
        return '<div class="src-card"><div class="sh"><span class="sd">'+esc(i.competitorName||i.domain||'?')+'</span><span class="scnt">'+(Number(i.gapCount)||0)+'× alıntı</span></div><div class="stype">'+esc(typeLbl[i.type]||'Editoryal otorite')+'</div>'+(q?'<div class="sq">'+q+'</div>':'')+'</div>';
      }).join('');
      const right = gaps.map(function(g){
        const chips = (g.sources||[]).slice(0,5).map(function(s){ return '<span class="gchip">'+esc(s.competitorName||s.domain||'?')+' · '+(s.count||1)+'x</span>'; }).join('');
        return '<div class="gap-card"><div class="gt">'+esc(g.message||'')+'</div><div class="gm">'+(g.evidenceRuns||1)+' kaynaklı başarısız koşuda gözlendi</div>'+(chips?'<div class="gchips">'+chips+'</div>':'')+'</div>';
      }).join('');
      const cov = Math.round((((sg.summary&&sg.summary.sourceCoverage&&sg.summary.sourceCoverage.sourceRate)||0))*100);
      const badge = '<span class="badge" style="color:var(--accent); background:var(--accent-soft)">'+((sg.summary&&sg.summary.externalDomains)||0)+' boşluk domaini · %'+cov+' koşu kaynaklı</span>';
      html += '<div class="card"><div class="card-h"><div><div class="t">Alıntı Kaynakları</div><div class="s">AI seni değil bunları gösteriyor: göstermediği sorgularda alıntıladığı kaynaklar</div></div>'+badge+'</div><div class="cite-grid"><div><div class="cite-colh">AI bunları gösteriyor · alıntı sıralaması</div>'+(left||'<div class="s">Kaynak tespit edilmedi.</div>')+'</div><div><div class="cite-colh">Sorgu bazlı boşluklar</div>'+(right||'<div class="s">Kaynak boşluğu bulunmadı.</div>')+'</div></div></div>';
    }
    if (off && ((Array.isArray(off.byType)&&off.byType.length) || (Array.isArray(off.recommendations)&&off.recommendations.length))){
      const chips = (off.byType||[]).slice(0,8).map(function(t){ return '<span class="offsite-chip">'+esc(t.label)+' · '+(Number(t.citations)||0)+(t.gapCitations?' <span class="gap">('+t.gapCitations+' boşluk)</span>':'')+'</span>'; }).join('');
      const prio = function(p){ return p>=5?['high','Yüksek']:p>=4?['med','Orta-yüksek']:p>=3?['med','Orta']:['low','Düşük']; };
      const items = (off.recommendations||[]).map(function(r){
        const pm = prio(r.priority);
        const q = (r.exampleQueries&&r.exampleQueries.length)?'<div class="oq"><b>Örnek sorgular:</b> '+esc(r.exampleQueries.join(' · '))+'</div>':'';
        return '<div class="offsite-item"><div class="oh"><span class="ot">'+esc(r.label)+'</span><span class="obadges"><span class="tag '+pm[0]+'">'+pm[1]+' öncelik</span><span class="tag">'+(Number(r.gapCitations)||0)+'× boşluk</span></span></div><div class="odesc">'+esc(r.why||'')+'</div><div class="oaction">➜ '+esc(r.action||'')+'</div>'+q+'</div>';
      }).join('');
      const okb = (off.summary&&off.summary.ownCited)?'<span class="badge ok"><span class="pt"></span>Kendi siteniz alıntılanıyor</span>':'';
      html += '<div class="card"><div class="card-h"><div><div class="t">Off-site GEO Oyun Kitabı</div><div class="s">AI en çok bağımsız 3. taraf kaynakları alıntılar; bu kaynaklarda görünme planı</div></div>'+okb+'</div>'+(chips?'<div class="offsite-chips">'+chips+'</div>':'')+items+'</div>';
    }
    src.innerHTML = html || emptyVis('Alıntı kaynağı verisi için tam kapsamlı bir tarama gerekiyor.');
  }
  /* ⚠️⚠️ "0 DÖNÜŞÜM" İKİ AYRI ŞEY (10-14). Panel bugüne kadar dönüşüm
     tarafını HİÇ göstermiyordu; gösterseydi de sıfır, "yapay zekâdan müşteri
     gelmiyor" diye okunurdu, oysa çoğu kurulumda ölçen bir şey YOK. Sunucu
     artık köprü durumunu ayırıyor (`services/attribution/aiTraffic.js` →
     getKopruDurumu); burası yalnız basıyor, kendi cümlesini uydurmuyor. */
  const koprudurumSatiri = function(t){
    const k = t && t.kopru;
    if (!k) return '';
    if (k.durum === 'calisiyor'){
      const adet = (t.conversions && Number(t.conversions.total)) || 0;
      return '<div class="note2" style="margin-bottom:12px">' + esc(k.baslik) + ' · bu dönemde ' + adet + ' dönüşüm.</div>';
    }
    const uyari = k.durum === 'bagli_degil';
    return '<div class="note2" style="margin-bottom:12px' + (uyari ? ';border-color:var(--neg)' : '') + '">'
      + '<b>' + esc(k.baslik) + '</b> ' + esc(k.aciklama || '')
      + (k.neYapmali ? ' ' + esc(k.neYapmali) : '')
      + '</div>';
  };

  // — Trafik: /ai-crawlers (botlar) + /ai-traffic (ziyaretler)
  const trf = root.querySelector('#visTraffic');
  if (trf){
    const bots = crawl && Array.isArray(crawl.byBot) ? crawl.byBot : [];
    const visits = traf && Array.isArray(traf.byEngine) ? traf.byEngine : [];
    if (bots.length || visits.length){
      const cTotal = (crawl && Number(crawl.totalHits)) || 0;
      const vTotal = (traf && Number(traf.totalHits)) || 0;
      const cmax = Math.max.apply(null, [1].concat(bots.map(function(b){ return Number(b.count)||0; })));
      const vmax = Math.max.apply(null, [1].concat(visits.map(function(e){ return Number(e.count)||0; })));
      const flowRow = function(id, label, count, max){
        const br = engineBrand(id, label);
        const w = Math.round((Number(count)||0)/max*100);
        return '<div class="airow"><span class="an"><span class="aib" style="background:'+br.c+'">'+esc(br.a)+'</span>'+esc(label||id||'?')+'</span><div class="ab2"><i style="width:'+w+'%"></i></div><span class="av">'+(Number(count)||0)+'</span></div>';
      };
      const crawlRows = bots.map(function(b){ return flowRow(b.bot, b.label, b.count, cmax); }).join('') || '<div class="tiny" style="color:var(--sub);padding:8px 2px">Henüz tarayıcı çekimi yok.</div>';
      const visitRows = visits.map(function(e){ return flowRow(e.engine, e.label, e.count, vmax); }).join('') || '<div class="tiny" style="color:var(--sub);padding:8px 2px">Henüz AI ziyareti yok.</div>';
      /* ⚠️ Etiket SEÇİLİ PENCEREDEN türetiliyor. Sabit "Son 30 gün" yazıyordu
         ama veri setVisPeriod ile 1/7/30 güne göre çekiliyor: kullanıcı
         Günlük seçtiğinde kart hâlâ 30 gün diyordu. */
      const pgun = Number(pencereGun) || 7;
      const pencereEtiketi = pgun === 1 ? 'Son 24 saat' : ('Son ' + pgun + ' gün');
      trf.innerHTML = '<div class="card">' + koprudurumSatiri(traf) + '<div class="card-h"><div><div class="t">AI Trafiği &amp; Tarayıcıları</div><div class="s">Botlar siteni tarar (öncü gösterge) → kullanıcılar AI\'dan ziyaret eder (sonuç)</div></div><span class="tiny" style="color:var(--sub)">'+esc(pencereEtiketi)+'</span></div><div class="aiflow"><div><div class="colh">AI Tarayıcıları · '+cTotal+' çekim</div>'+crawlRows+'</div><div class="aiarrow"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M5 12h14M13 6l6 6-6 6"/></svg></div><div><div class="colh">AI\'dan Gelen Trafik · '+vTotal+' ziyaret</div>'+visitRows+'</div></div><div style="margin-top:16px;padding-top:14px;border-top:1px solid var(--hair);font-size:11.5px;color:var(--sub)">Akış: tarama → dizine girme → anılma/ziyaret. Veri WP eklentisi / Cloudflare Worker beacon\'larından gelir; KVKK dostu (IP / tam URL saklanmaz).</div></div>';
    } else if (trafikHatasi){
      /* ⚠️ VERİ YOKLUĞU ≠ UÇ ARIZASI. Bu iki cümleyi karıştırmak kullanıcıyı
         var olmayan bir kurulum sorununu çözmeye yolluyordu. */
      trf.innerHTML = '<div class="card"><div class="s" style="padding:18px 4px;text-align:center;color:var(--sub)">AI trafik ve tarayıcı verileri alınamadı.<br>'
        + '<button type="button" class="hata-tekrar" style="background:none;border:0;padding:0;margin-top:10px;color:var(--accent);cursor:pointer;font:inherit;text-decoration:underline">Tekrar dene</button></div></div>';
    } else {
      /* ⚠️ Boş durumda da köprü satırı basılıyor: "veri yok" ile "ölçen bir şey
         yok" farkı tam burada en kritik. */
      trf.innerHTML = koprudurumSatiri(traf)
        + emptyVis('Henüz yapay zekâ ziyaret verisi yok. Site bağlantısı (WordPress/Cloudflare) kuruluysa yapay zekâ motorları siteni tarayıp ziyaret geldiğinde burada görünür.');
    }
    /* Kısmi arıza: bir uç geldi diğeri gelmedi. Ekranda gerçek veri var ama
       eksik; sessiz kalmak "hepsi bu kadar" demek olurdu. */
    if (trafikHatasi && (bots.length || visits.length)){
      trf.insertAdjacentHTML('beforeend', '<div class="note2" style="color:var(--warn)">Bu bölümün bir kısmı alınamadı; gösterilen sayılar eksik olabilir.</div>');
    }
    root.querySelectorAll('#visTraffic .hata-tekrar').forEach(function(b){
      b.onclick = function(){ setVisPeriod(Number(pencereGun) || 7); };
    });
  }
}

// Portföy ekranı ← /dashboard/portfolio (zaten fetch'li tenants). Sahte yok; veri yoksa —.
function bindPortfolio(root, tenants){
  const sum = root.querySelector('#pfSum');
  const rowsEl = root.querySelector('#pfRows');
  if (!sum && !rowsEl) return;
  const list = Array.isArray(tenants) ? tenants : [];
  /* Hero alt başlığı ("· 5 site") burada yazılıyor: eskiden wireOverviewData'nın
     tenant DOLU dalındaydı, yani sıfır siteli kullanıcıda prototipin sabit
     "5 site" metni ekranda kalıyordu. */
  const heroB = root.querySelector('[data-screen="portfolio"] .greet .sub b');
  if (heroB) heroB.textContent = list.length ? (list.length + ' site') : 'henüz site yok';
  if (sum){
    const scored = list.filter(function(t){ return typeof t.score==='number'; });
    const avg = scored.length ? Math.round(scored.reduce(function(a,t){ return a+t.score; },0)/scored.length) : 0;
    const alerts = list.filter(function(t){ return t.hasAlert; }).length;
    const nums = sum.querySelectorAll('.kpi .num');
    if (nums[0]) nums[0].textContent = list.length;
    if (nums[1]) nums[1].textContent = scored.length ? '%'+avg : '—';
    /* ⚠️⚠️ 2026-10-02: SABİT TİRE KALKTI. Burada `'—'` yazıyordu ve yorumu
       "portfolio ucunda yok" diyordu; uç artık satır başına `verifiedLiftCount`
       taşıyor (VERIFIED boost koşusu sayısı). Sabit tire, demoda dolu görünen
       KPI'nin gerçek hesapta hiç dolmamasının sebebiydi.
       ⚠️ 0 İLE TİRE AYRI ŞEY: 0 = ölçüldü, henüz doğrulanmış iyileştirme yok.
          Tire = uç bu alanı hiç göndermedi (eski sürüm sunucu). İkisini
          birleştirmek "ölçüm yok" ile "sonuç yok"u eşitlerdi. */
    if (nums[2]){
      const alanVar = list.some(function(t){ return typeof t.verifiedLiftCount === 'number'; });
      nums[2].textContent = alanVar
        ? String(list.reduce(function(a,t){ return a + (Number(t.verifiedLiftCount)||0); }, 0))
        : '—';
    }
    if (nums[3]) nums[3].textContent = alerts;
  }
  if (rowsEl){
    if (!list.length){ rowsEl.innerHTML = '<tr><td colspan="7" style="color:var(--sub);padding:14px 2px">Henüz site yok.</td></tr>'; return; }
    rowsEl.innerHTML = list.slice().sort(function(a,b){ return (Number(b.score)||0)-(Number(a.score)||0); }).map(function(t){
      const dom = domainLabel(t.url)||t.name||'?';
      const ini = String(t.name||dom).slice(0,2).toUpperCase();
      const sc = (typeof t.score==='number') ? '%'+Math.round(t.score) : '—';
      /* ⚠️⚠️ "EKSIK" ROZETI KALDIRILDI (2026-10-04 urun karari): "ne olursa
         olsun motor eksik olsa bile kullaniciya soylenmemeli ve sonuc
         cikmali". Rozet 09-19'da eklenmisti, cunku o gun sunucu en son
         taramayi (tam olmasa da) gostermeye baslamisti ve kapsam sessizce
         kaybolmasin isteniyordu. Bugunku karar bunun tersi: skor kac motor
         olculduyse onlardan hesaplanip rozetsiz gosteriliyor.
         ⚠️ `coverage` ALANI SUNUCUDA DURUYOR ve olu degil: `07-admin.js`
            ile `services/observability/teshis.js` eksik kapsami saymaya
            devam ediyor. Musteriye soylemiyoruz, kor degiliz.
         ⚠️ Delta sutunu zaten yalniz tam olcumlerden geliyor (sunucuda
            `comparableScoreSeries`) ve bu karardan ETKILENMEDI. */
      const dv = Math.abs(Math.round((Number(t.comparableDelta)||0)*10)/10);
      const d = (typeof t.comparableDelta==='number')
        ? (t.comparableDelta>=0
            ? '<span class="delta up"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"><path d="m6 15 6-6 6 6"/></svg>'+dv+'</span>'
            : '<span class="delta down"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"><path d="m6 9 6 6 6-6"/></svg>'+dv+'</span>')
        : '<span style="color:var(--sub)">—</span>';
      const al = t.hasAlert ? '<span class="badge warn" style="padding:2px 8px"><span class="pt"></span>!</span>' : '<span style="color:var(--sub)">—</span>';
      const dd0 = deployDurumu(t); // üç durumlu (deployStatus), boolean değil
      const dep = '<span class="badge '+(dd0.ton||'')+'"><span class="pt"></span>'+esc(dd0.etiket)+'</span>';
      const last = t.lastScanAt ? dateTR(t.lastScanAt) : '—';
      /* ⚠️⚠️ "Aç →" ARTIK TENANT SEÇİYOR (08-14 ölçümü). Eskiden yalnız
         `data-screen="overview"` taşıyordu ve `ovSwitch` tenant bilmiyordu:
         iki siteli hesapta B satırına basınca A'nın verisi açılıyordu, üstelik
         hiçbir uyarı olmadan. `data-tenant-ac` delegasyonda ayrı ele alınıyor
         (gerekçe `wireOverview` içinde).
         ⚠️ `<span>` DEĞİL `<button>`: satır seviyesinde gerçek bir gezinme
            eylemi, klavyeyle de erişilebilmeli. */
      const acId = esc(t.slug || t.id);
      return '<tr><td><div class="qcell"><span class="qi" style="font-weight:700;font-size:11px;color:var(--accent)">'+(t.logoUrl?'<img src="'+esc(t.logoUrl)+'" alt="" loading="lazy">':esc(ini))+'</span><div><b>'+esc(dom)+'</b><span>'+esc(sectorLabelTR(t.businessType))+'</span>'+icerikBlokRozeti(t.contentBlock)+'</div></div></td><td><div class="visc"><b>'+sc+'</b></div></td><td>'+d+'</td><td>'+al+'</td><td>'+esc(last)+'</td><td>'+dep+'</td><td style="white-space:nowrap"><button type="button" class="seeall" data-tenant-ac="'+acId+'" style="background:none;border:0;padding:0;font:inherit;cursor:pointer;color:var(--accent)">Aç →</button> <button type="button" class="seeall" data-logo-bul="'+esc(t.id)+'" data-logo-ad="'+esc(dom)+'" style="background:none;border:0;padding:0 0 0 8px;font:inherit;cursor:pointer;color:var(--accent)">Logo bul</button> <button class="btn" data-tenant-del="'+esc(t.id)+'" data-tenant-name="'+esc(dom)+'" title="Siteyi sil" style="font-size:11.5px;color:var(--neg);border:1px solid var(--rule);background:var(--card);margin-left:8px;padding:4px 10px">Sil</button></td></tr>';
    }).join('');
    rowsEl.querySelectorAll('[data-tenant-del]').forEach(function(b){ b.onclick = async function(e){
      e.stopPropagation();
      if (!confirm('"'+b.dataset.tenantName+'" sitesi ve tüm tarama/boost/skor verisi KALICI silinecek. Geri alınamaz.\n\nDevam edilsin mi?')) return;
      b.disabled = true;
      try { await api('/api/tenants/'+encodeURIComponent(b.dataset.tenantDel), { method:'DELETE' }); toast('Site silindi.','ok'); location.reload(); }
      catch(err){ toast(err.message,'error'); b.disabled = false; }
    }; });
    rowsEl.querySelectorAll('[data-logo-bul]').forEach(function(b){ b.onclick = function(e){ e.stopPropagation(); logoBulAc(b.dataset.logoBul, b.dataset.logoAd); }; });
  }
}

async function logoBulAc(tenantId, siteName){
  const dialog = document.createElement('dialog');
  dialog.className = 'logo-bul-dialog';
  dialog.innerHTML = '<div class="logo-bul-head"><div><span class="logo-bul-eyebrow">MARKA KİMLİĞİ</span><h2>'+esc(siteName)+' logosu</h2><p>Web sitesinde yayınlanan görselleri kontrol edin ve doğru logoyu seçin.</p></div><button type="button" class="logo-bul-kapat" aria-label="Kapat">×</button></div><div class="logo-bul-sonuc" aria-live="polite">Logo adayları aranıyor…</div>';
  document.body.appendChild(dialog);
  const close = function(){ dialog.close(); dialog.remove(); };
  dialog.querySelector('.logo-bul-kapat').onclick = close;
  dialog.addEventListener('click', function(e){ if (e.target === dialog) close(); });
  dialog.addEventListener('close', function(){ dialog.remove(); });
  dialog.showModal();
  const result = dialog.querySelector('.logo-bul-sonuc');
  try {
    const data = await api('/api/tenants/'+encodeURIComponent(tenantId)+'/logo-candidates');
    if (!dialog.isConnected) return;
    const candidates = Array.isArray(data.candidates) ? data.candidates : [];
    result.innerHTML = (candidates.length ? '<div class="logo-bul-grid">'+candidates.map(function(item, index){
      return '<button type="button" class="logo-bul-aday" data-logo-index="'+index+'"><span class="logo-bul-resim"><img src="'+esc(item.url)+'" alt="" loading="lazy"></span><b>'+esc(item.label)+'</b><small>'+esc(item.url)+'</small></button>';
    }).join('')+'</div>' : '<p>Bu sitede logo bulunamadı. Site sahibi logo meta verisi veya simge ekleyebilir.</p>')
      +(data.currentLogoUrl?'<button type="button" class="logo-bul-sil">Kaydedilen logoyu kaldır</button>':'');
    result.querySelectorAll('[data-logo-index]').forEach(function(button){
      const image = button.querySelector('img');
      if (image) image.addEventListener('error', function(){ button.disabled = true; button.querySelector('b').textContent = 'Görsel açılamadı'; });
      button.onclick = async function(){
      button.disabled = true;
      try {
        const item = candidates[Number(button.dataset.logoIndex)];
        await api('/api/tenants/'+encodeURIComponent(tenantId)+'/logo', { method:'PATCH', body:{ logoUrl:item.url } });
        toast('Marka logosu kaydedildi.','ok'); close(); wireOverviewData();
      } catch(error){ toast(error.message || 'Logo kaydedilemedi.','error'); button.disabled = false; }
      };
    });
    const remove = result.querySelector('.logo-bul-sil');
    if (remove) remove.onclick = async function(){
      remove.disabled = true;
      try { await api('/api/tenants/'+encodeURIComponent(tenantId)+'/logo', { method:'PATCH', body:{ logoUrl:null } }); toast('Logo kaldırıldı.','ok'); close(); wireOverviewData(); }
      catch(error){ toast(error.message || 'Logo kaldırılamadı.','error'); remove.disabled = false; }
    };
  } catch(error){ if (dialog.isConnected) result.textContent = error.message || 'Logo adayları okunamadı.'; }
}

// Aksiyonlar ekranı ← coaching.actions (+ actionSummary / completedActions). Sahte sayı yok.
// ⚠️ `tid` üçüncü parametre olarak geldi: kutucuklar PATCH .../actions/:key ucuna
//    bağlanıyor ve uç tenant kimliği istiyor (gerekçe `aksiyonKutucugu`da).
function bindActions(root, ins, tid){
  const open = root.querySelector('#actOpen');
  if (!open) return;
  const c = ins && ins.coaching;
  const acts = c && Array.isArray(c.actions) ? c.actions : [];
  const completed = c && Array.isArray(c.completedActions) ? c.completedActions : [];
  const sum = c && c.actionSummary;
  const openActs = acts.filter(function(a){ return !a.done; });
  const doneActs = acts.filter(function(a){ return a.done; }).concat(completed);
  const total = sum ? sum.total : (openActs.length + doneActs.length);
  const done = sum ? sum.completed : doneActs.length;
  const lbl = root.querySelector('#aprogLbl'); if (lbl) lbl.textContent = done + ' / ' + total;
  const bar = root.querySelector('#aprogBar'); if (bar) bar.style.width = (total ? Math.round(done/total*100) : 0) + '%';
  // Kazanılan puan = ölçülen (measured) gözlemlerin toplamı (gözlem, nedensellik değil).
  let earned = 0;
  doneActs.forEach(function(a){ const o=a.scoreObservation; if (o && o.status==='measured' && typeof o.delta==='number' && o.delta>0) earned += o.delta; });
  const earnedEl = root.querySelector('#aprogEarned');
  if (earnedEl){ if (earned>0){ earnedEl.style.display=''; earnedEl.innerHTML='<span class="pt"></span>+'+(Math.round(earned*10)/10)+' puan gözlemlendi'; } else earnedEl.style.display='none'; }
  const prW = function(p){ return p==='high'?['high','Yüksek']:p==='medium'?['med','Orta']:['low','Düşük']; };
  const efW = function(e){ return e==='high'?'Yüksek':e==='low'?'Düşük':'Orta'; };
  const card = function(a){
    const pm = prW(a.priority);
    const q = (Array.isArray(a.targetQueries)&&a.targetQueries.length) ? '<div class="aq">'+a.targetQueries.slice(0,4).map(function(x){ return '<span class="qchip">'+esc(x)+'</span>'; }).join('')+'</div>' : '';
    return '<div class="action-card">'+aksiyonKutucugu(a, 'ack')+'<div class="abody"><div class="atitle2">'+esc(a.title||'')+'</div><div class="atags2"><span class="tag '+pm[0]+'">Öncelik: '+pm[1]+'</span><span class="tag eff">Efor: '+efW(a.effort)+'</span></div>'+(a.why?'<div class="awhy">'+esc(a.why)+'</div>':'')+(a.how?'<div class="ahow"><b>Nasıl:</b> '+esc(a.how)+'</div>':'')+q+'</div></div>';
  };
  open.innerHTML = openActs.length ? openActs.map(card).join('') : '<div class="s" style="padding:14px 2px;color:var(--sub)">Şu an açık aksiyon yok.</div>';
  const doneEl = root.querySelector('#actDone');
  if (doneEl){
    doneEl.innerHTML = doneActs.length ? doneActs.map(function(a){
      const o = a.scoreObservation;
      const obs = (o && o.status==='measured' && typeof o.delta==='number') ? '<span class="tag imp">gözlem '+(o.delta>=0?'+':'')+(Math.round(o.delta*10)/10)+' puan</span>' : '';
      return '<div class="action-card done">'+aksiyonKutucugu(a, 'ack')+'<div class="abody"><div class="atitle2">'+esc(a.title||'')+'</div><div class="atags2"><span class="tag eff">Tamamlandı</span>'+obs+'</div>'+(a.why?'<div class="awhy">'+esc(a.why)+'</div>':'')+'</div></div>';
    }).join('') : '<div class="s" style="padding:14px 2px;color:var(--sub)">Henüz tamamlanan aksiyon yok.</div>';
  }
  /* ⚠️ BAĞLAMA EN SONDA: yukarıdaki üç `innerHTML` düğümleri yeniden yaratıyor,
     önce bağlansa yeni düğmeler bağsız kalırdı. Genel Bakış ve Görünürlük
     ekranlarındaki kutucuklar da bu tarama içinde (kök `root`). */
  aksiyonKutucuklariniBagla(root, tid);
  firsatBaslatDugmeleriniBagla(root, tid);
  bindHoldout(root, tid);
}

/* ═══════════════ KARSILASTIRMA GRUBU (2026-10-14) ═══════════════
   `GET /insights/:id/holdout` uzun suredir canliydi ve panel onu HIC
   okumuyordu. Urunun en savunulabilir parcasi (artis iyilestirmeden mi, genel
   trendden mi) musteriye hic gorunmuyordu; bu depoda tekrar eden sinifin bir
   ornegi daha: sunucu uretiyor, panel gostermiyor.

   UYARI HUKUM METNI SUNUCUDAN GELIYOR (`services/boost/holdout.js` ->
     HUKUM_METNI). Burada yeniden yazilsaydi iki yuzey zamanla ayrisir ve ayni
     sonuc iki yerde farkli okunurdu. Panel yalniz basiyor.

   UYARI KULLANILAMAZ HALI DE BASILIYOR. Uc "neden" + "ne yapmali" donduruyor;
     karti gizlemek musteriye sessiz bir cikmaz birakirdi. Ozellikle
     `no_control_group`: izlenen sorgularin tamami iyilestirilmisse artis
     ayristirilamaz ve bunun cozumu musterinin elinde. */
async function bindHoldout(root, tid){
  const kart = root.querySelector('#holdoutKart');
  const govde = root.querySelector('#holdoutGovde');
  if (!kart || !govde || !tid) return;

  let d = null;
  try { d = await api('/api/v1/insights/'+encodeURIComponent(tid)+'/holdout'); }
  catch { d = null; }

  const rozet = root.querySelector('#holdoutRozet');
  const meta = root.querySelector('#holdoutMeta');
  const rozetYaz = function(metin, sinif){
    if (!rozet) return;
    if (!metin){ rozet.style.display = 'none'; return; }
    rozet.style.display = '';
    rozet.className = 'badge ' + (sinif || 'no');
    rozet.innerHTML = '<span class="pt"></span>' + esc(metin);
  };

  if (!d){
    rozetYaz(null);
    govde.innerHTML = '<div class="s" style="color:var(--sub)">Karşılaştırma verisi alınamadı.</div>';
    return;
  }

  if (!d.available){
    rozetYaz(null);
    /* ⚠️ Sunucunun cumlesi aynen basiliyor; panel kendi gerekcesini uydurmuyor. */
    const satir = ['<div class="s" style="color:var(--sub)"><b>' + esc(d.baslik || 'Karşılaştırma yapılamadı.') + '</b></div>'];
    if (d.neYapmali) satir.push('<div class="note2" style="margin-top:10px">' + esc(d.neYapmali) + '</div>');
    if (d.reason === 'no_control_group' && typeof d.izlenenToplam === 'number'){
      satir.push('<div class="tiny" style="color:var(--sub);margin-top:8px">İzlenen sorgu: ' + d.izlenenToplam
        + ' · iyileştirilen: ' + (d.iyilestirilen || 0)
        + ' · dışarıda kalan: ' + (d.kontrolSayisi || 0) + '</div>');
    }
    govde.innerHTML = satir.join('');
    return;
  }

  const sinif = d.verdict === 'causal' ? 'ok' : (d.verdict === 'flat' ? 'no' : 'warn');
  rozetYaz(d.baslik || '', sinif);
  if (meta) meta.textContent = 'İyileştirilen ' + (d.treatmentCount || 0) + ' sorgu · dışarıda bırakılan ' + (d.controlCount || 0);

  const yuzde = function(n){ return (typeof n === 'number' ? (n > 0 ? '+' : '') + n : '—') + ' puan'; };
  govde.innerHTML = '<div class="bento">'
      + '<div class="seo-item"><span class="si ' + (d.treatmentDeltaPct > 0 ? 'ok' : 'warn') + '">' + esc(yuzde(d.treatmentDeltaPct)) + '</span>'
        + '<div class="sb"><div class="st">İyileştirilen sorgular</div><div class="sd">' + (d.treatmentN || 0) + ' sorguda ölçüldü</div></div></div>'
      + '<div class="seo-item"><span class="si warn">' + esc(yuzde(d.controlDeltaPct)) + '</span>'
        + '<div class="sb"><div class="st">Dokunulmayan sorgular</div><div class="sd">' + (d.controlN || 0) + ' sorguda ölçüldü</div></div></div>'
      + '<div class="seo-item"><span class="si ' + (sinif === 'ok' ? 'ok' : 'warn') + '">' + esc(yuzde(d.diffInDiff)) + '</span>'
        + '<div class="sb"><div class="st">Aradaki fark</div><div class="sd">İkisi arasındaki ayrım</div></div></div>'
    + '</div>'
    + (d.aciklama ? '<div class="note2" style="margin-top:12px">' + esc(d.aciklama) + '</div>' : '')
    /* ⚠️ ALT SINIR UYARISI: kontrol sorgulari da site geneline yayinlanan
       varliklardan etkileniyor (llms.txt / JSON-LD site capinda), yani olculen
       fark gercek etkinin alt siniri. Bu cumle olmadan "nedensel" sonucu
       oldugundan guclu okunur. */
    + '<div class="tiny" style="color:var(--sub);margin-top:8px">Dokunulmayan sorgular da site geneline yayınlanan dosyalardan etkilenebildiği için bu fark, etkinin alt sınırıdır.</div>';
}

// Rakipler ekranı ← ins.competitors + clientScore/clientGap + coaching.failingQueries. Sahte yok.
function bindCompetitors(root, ins){
  const cards = root.querySelector('#compCards');
  if (!cards) return;
  /* ——— KART ALT BAŞLIĞI PAKETİN GERÇEĞİNİ SÖYLÜYOR ———
     ⚠️ Şablonda sabit "Hedef sorgularda rakip görünürlüğü" yazıyor ve bu, kaç
        rakip izlendiğini de skorun tazelenip tazelenmediğini de söylemiyordu.
        Cümle biliniyorsa (billing yanıtı geldiyse) onun ARDINA ekleniyor;
        bilinmiyorsa şablon metni aynen kalıyor (uydurmuyoruz). */
  const kapsamCumlesi = rakipKapsamCumlesi();
  const hdr = root.querySelector('#compHdr');
  if (hdr && kapsamCumlesi) hdr.textContent = 'Hedef sorgularda rakip görünürlüğü · ' + kapsamCumlesi;
  /* ⚠️⚠️ ÖLÇÜM YOKKEN SAYI BASMA; AYNI SINIFIN İKİNCİ YÜZEYİ (08-14, üçüncü
     tur). Burada `Math.round(Number(ins && ins.clientScore)||0)` vardı: `ins`
     yokken (sıfır siteli kullanıcı → boş dal `bindCompetitors(root, null)`,
     ya da insights ucu patlamış ölçülmüş tenant) Pazar Payı kartında "Siz %0"
     satırı çiziliyor, rakip kartlarındaki "N önde/geride" farkı da o sıfıra
     göre hesaplanıyordu. Ortak kapı `olculduMu` (gerekçe orada). */
  const olcum = olculduMu(ins);
  const clientScore = olcum ? Math.round(ins.clientScore) : null;
  /* KRİTİK: ÖLÇÜLMEMİŞ RAKİBİ ÖLÇÜLMÜŞ SIFIR GİBİ GÖSTERME (08-15, aynı sınıfın
     altıncısı). Burada `Number(c.score)||0` vardı; SEO paketinde rakip atıf
     taraması hiç koşmadığı için sunucu score:null gönderiyor ve kart "%0" +
     yeşil "42 geride" basıyordu. Sıralama da aynı tuzağı taşıyordu: ölçülmemiş
     rakip "sıfır alan rakip" gibi en alta iniyordu. Ölçülmemişler artık listenin
     sonunda ama SEBEBİYLE. */
  const rakipOlcumu = rakipAiOlculuyorMu(ins);
  const comps = (ins && Array.isArray(ins.competitors) ? ins.competitors.slice() : [])
    .sort(function(a,b){
      const sa = rakipSkoru(a), sb = rakipSkoru(b);
      if (sa === null && sb === null) return 0;
      if (sa === null) return 1;
      if (sb === null) return -1;
      return sb - sa;
    });
  if (comps.length){
    cards.innerHTML = comps.map(function(c){
      const ham = rakipSkoru(c);
      const sc = ham === null ? null : Math.round(ham);
      const diff = (sc===null || clientScore===null) ? null : (sc - clientScore);
      /* Kıyas rozeti yalnız kıyaslanacak İKİ skor varken: ölçümsüz "N önde"
         demek, olmayan bir farkı ilan etmek olurdu. Ölçüm hiç yapılmayacaksa
         (paket kapalı) "tarama gerekiyor" da yanlış olur, o tarama gelmeyecek. */
      /* UYARI: ÜÇ AYRI SEBEP, ÜÇ AYRI CÜMLE (tarayıcıda okundu): rakibin skoru hiç
         ölçülmeyecek / henüz ölçülmedi / ölçüldü ama BİZİM skorumuz yok. Üçüne
         aynı metni basmak kullanıcıyı yanlış beklentiye sokuyordu. */
      const badge = diff===null
        /* ⚠️ `.badge.no` (color --sub / background --inset) KULLANILMADI: o
           bileşim tarayıcıda 4,47 ölçtü, yani AA'nın 4,5 eşiğinin hemen
           altında. Panelin her yerinde duran bu değeri değiştirmek ayrı bir
           iş; ama YENİ bir sub-AA örneği de eklemiyoruz. Kart zemininde aynı
           metin 4,83 ölçüyor (ölçüldü, 08-15), çerçeve de rozeti komşularından
           ayırıyor. */
        ? '<span class="badge" style="color:var(--sub);background:transparent;border:1px solid var(--rule)">'
          + (sc!==null ? 'kıyas için tarama gerekiyor'
            : (rakipOlcumu===false ? 'bu pakette ölçülmüyor' : 'ölçüm bekliyor'))
          + '</span>'
        : (diff>0
          ? '<span class="badge" style="color:var(--neg);background:var(--neg-soft)">'+diff+' önde</span>'
          : '<span class="badge ok"><span class="pt"></span>'+Math.abs(diff)+' geride</span>');
      /* UYARI: Çubuk ÇİZİLMİYOR: boş bir yuva (width:0) ekranda "ölçtük, sıfır çıktı"
         diye okunuyor. Sebep zaten iki kez yazılı (kart rozeti + kartın üst
         başlığındaki kapsam cümlesi); üçüncü bir not satırı aynı cümleyi tek
         ekranda üç kez tekrar ediyordu (tarayıcıda görüldü, 08-15). */
      const govde = sc===null
        ? '<div class="cscore">—</div>'
        : '<div class="cscore">%'+sc+'</div><div class="sovbar"><i style="width:'+Math.max(2,sc)+'%"></i></div>';
      return '<div class="comp-card"><div class="ch"><div><div class="cname">'+esc(c.name||domainLabel(c.url)||'?')+'</div><div class="cdom">'+esc(domainLabel(c.url)||'')+'</div></div>'+badge+'</div>'+govde+'</div>';
    }).join('');
  } else {
    /* ⚠️⚠️ 08-14: BU CÜMLE FREE KULLANICIYA PLANINDA OLMAYAN BİR EYLEM TARİF
       EDİYORDU. "Kurulum/Onboarding'dan rakip ekleyebilirsin" yazıyordu; oysa
       (a) FREE'de `competitorsPerSite: 0`, yani rakip HİÇ eklenemiyor ve
       sunucu elle girilenleri `slice(0,0)` ile sessizce siliyor, (b) Kurulum
       ekranında rakip arayüzü zaten HİÇ YOK, rakipler yalnız kayıt
       sihirbazında keşfediliyor. Sihirbaz aynı durumu doğru anlatıyordu; iki
       yüzey ayrışmıştı. */
    /* ⚠️⚠️ 08-14 (üçüncü tur): CÜMLE ARTIK ÜÇ ANAHTARDAN TÜRETİLİYOR ve tek
       kaynaktan geliyor (`rakipKapsamCumlesi`). Ara sürümde yalnız SAYI
       yazılıyordu ve iki şey eksikti: (a) ücretsiz pakette rakibi kullanıcının
       ELLE girdiği, (b) rakip skorunun haftalık TAZELENMEDİĞİ. İkincisi
       özellikle önemli: ekranda duran skor kurulum günündeki ölçüm ve
       kullanıcı onu güncel sanıyordu.
       ⚠️ "Rakip takibi bu pakette kapalı" dalı KALDIRILDI: `competitorsPerSite`
          artık FREE'de 1, yani o dal hiç koşmuyordu; hakkı 0 olan bir paket
          çıkarsa cümleyi `rakipKapsamCumlesi` zaten kuruyor.
       ⚠️ Limit BİLİNMİYORSA (yanıt gelmedi) sayı basmıyoruz. */
    /* UYARI: 08-15: KUYRUK CÜMLESİ ÖLÇÜM KAPALIYKEN BASILMIYOR. "İlk tam taramadan
       sonra burada görünür" o pakette yalan: rakip anılma taraması hiç
       koşmayacak, kullanıcı olmayan bir taramayı bekler. */
    cards.innerHTML = '<div class="s" style="padding:14px 2px;color:var(--sub)">Henüz taranmış rakip yok.'
      + (kapsamCumlesi ? ' '+esc(kapsamCumlesi) : '')
      + (rakipOlcumu === false ? '' : ' İlk tam taramadan sonra burada görünür.')
      + '</div>';
  }
  const sov = root.querySelector('#compSov');
  if (sov){
    const clientDom = (ins && ins.tenant && ins.tenant.name) || 'Siz';
    /* ⚠️ Kendi satırımız yalnız ölçüm varken. Eskiden koşulsuz çiziliyordu ve
       `you:true` satırı "%0" gösteriyordu.
       KRİTİK: 08-15: RAKİP SATIRLARI DA AYNI KAPIDAN GEÇİYOR. `Number(c.score)||0`
          yüzünden ölçülmemiş üç rakip de "%0" çubuğuyla çiziliyordu; pazar payı
          kartı, hiç yapılmamış bir ölçümü grafik hâline getiriyordu. */
    const rows = (olcum ? [{ name:clientDom, score:clientScore, you:true }] : [])
      .concat(olculenRakipler(ins).map(function(c){ return { name:c.name||domainLabel(c.url)||'?', score:Math.round(rakipSkoru(c)), you:false }; }));
    rows.sort(function(a,b){ return b.score-a.score; });
    const max = Math.max.apply(null, [1].concat(rows.map(function(r){ return r.score; })));
    const govde = rows.map(function(r){
      const ahead = !r.you && clientScore!==null && r.score>clientScore;
      return sovSatiriHtml({ ad:r.name, skor:r.score, max:max, siz:r.you, onde:ahead });
    }).join('');
    /* UYARI: Dört ayrı hâl: (1) hiç ölçülmüş satır yok → kartın kendi boş durumu
       (tarayıcıda ölçüldü: yalnız "kendi skorun eklenir" notu kalıyordu ve kart
       neden boş olduğunu söylemiyordu), (2) rakip var ölçüm yok → rakip
       satırları + not, (3) ikisi de var → düz liste, (4) yalnız BİZ ölçüldük,
       rakip ölçümü pakette kapalı → tek satır + sebep. */
    // ⚠️ Renk gerekçesi Genel Bakış SoV notundakiyle aynı (ölçüm: --faint 2,60 · --sub 4,83).
    const notlar = [];
    if (rows.length && !olcum) notlar.push('Kendi skorun ilk tam tarama tamamlanınca bu listeye eklenir.');
    const olculmeyen = comps.length - olculenRakipler(ins).length;
    if (olculmeyen > 0) notlar.push(rakipAiOlculuyorMu(ins) === false
      ? olculmeyen + ' rakip listede takip ediliyor; AI skorları bu pakette ölçülmüyor.'
      : olculmeyen + ' rakibin ilk ölçümü henüz tamamlanmadı.');
    sov.innerHTML = rows.length
      ? govde + (notlar.length ? '<div class="tiny" style="color:var(--sub);padding:8px 2px">'+esc(notlar.join(' '))+'</div>' : '')
      : '<div class="tiny" style="color:var(--sub);padding:8px 2px">'+esc(rakipSovBosCumlesi(ins, olcum))+'</div>';
  }
  /* KRİTİK: AÇIK FARKI: "+42 önde" ROZETİ ÖLÇÜLMEMİŞ RAKİBE KARŞI BASILIYORDU
     (08-15). Sunucu rakip ortalamasını hiç taranmış rakip yokken 0 kabul ediyor
     ve clientGap = 42 - 0 = 42 geliyordu. Rozet artık iki taraf da ölçüldüyse
     çiziliyor; değilse sebebiyle nötrleniyor (eski değerde de kalmıyor). */
  const gapEl = root.querySelector('#compGap');
  const fark = rakipFarki(ins);
  if (gapEl && fark !== null){
    gapEl.className = 'badge ' + (fark>=0?'ok':'no');
    gapEl.removeAttribute('style');
    gapEl.innerHTML = '<span class="pt"></span>'+(fark>=0?('+'+fark+' önde'):(fark+' açık'));
  } else {
    rakipFarkRozetiniNotrle(gapEl, ins);
  }
  const beat = root.querySelector('#compBeat');
  if (beat){
    const fq = ins && ins.coaching && Array.isArray(ins.coaching.failingQueries) ? ins.coaching.failingQueries : [];
    const rows = [];
    fq.forEach(function(q){
      (Array.isArray(q.topCompetitors)?q.topCompetitors:[]).slice(0,1).forEach(function(tc){
        rows.push('<tr><td><b>'+esc(q.query)+'</b></td><td>'+esc(tc.name||'?')+'</td><td><span class="tiny" style="color:var(--sub)">'+(tc.count||1)+'× alıntı</span></td><td>%'+Math.round(Number(q.score)||0)+'</td><td style="color:var(--neg);font-weight:600">önde</td></tr>');
      });
    });
    beat.innerHTML = rows.length ? rows.join('') : '<tr><td colspan="5" style="color:var(--sub);padding:12px 2px">Rakibin seni geçtiği soru tespit edilmedi.</td></tr>';
  }
}

/* ══════════ TAKİP EDİLEN SORGULAR (AI Görünürlük → Sorgular) ══════════
   ⚠️⚠️ 08-20: BU YÜZEY HİÇ YOKTU. Dört uç (GET/PUT `/tenants/:id/queries`,
      `/queries/regenerate`, `/queries/restore`) 08-14'ten beri canlıydı ve
      HİÇBİR istemci onları çağırmıyordu. Buna karşılık panelin Rehberi
      kullanıcıya "Hedef sorgularını marka-nötr yaz" diye TALİMAT veriyordu ve
      kurulum sihirbazı sorgu hiç sormuyor (sorgular otomatik üretiliyor).
      Yani kullanıcıya yapamayacağı bir eylem tarif ediliyordu; bu depoda
      onuncu kez aynı sınıf.
   ⚠️ SORGU SETİ ÖLÇÜMÜN TEMELİ: değiştirmek skoru da değiştirir. Kart bunu
      söylüyor, çünkü sessiz bir skor kayması "motor seti değişti mi" tuzağının
      ikizi olurdu (bkz. `test/motor-seti-kiyaslanabilirlik`).
   ⚠️ "Yeniden üret" ÖLÇÜM HAKKI HARCIYOR (uç `reserveUsage` ile sarılı), o
      yüzden onay isteniyor ve kartta yazılı. */
async function bindSorgular(root, tid){
  const kap = root.querySelector('#visSorgular');
  if (!kap) return;
  /* ⚠️⚠️ NESİL KORUMASI (08-20 denetimi). Bu fonksiyon İKİ `await` taşıyor ve
     düğme `onclick`ları en sona atanıyor. Kullanıcı A sitesinden B'ye hızlıca
     geçerse iki tur iç içe koşuyor; geç biten tur hem satırları hem
     `kaydetBtn.onclick` kapanışındaki `yol`u eziyor. Sonuç: üst çubukta B
     görünürken ekranda A'nın sorguları ve "Kaydet" A'ya PUT ediyor. Bu depoda
     aynı desen iki kez gerçekleşti (`_taramaNesli`, `_kurulumNesil`) ve
     çözümü de aynı. Buradaki bedel daha yüksek çünkü bu bir YAZMA yolu. */
  const _nesil = _wireNesil;
  const guncelMi = () => _nesil === _wireNesil;
  const meta = root.querySelector('#visSorguMeta');
  const surumKap = root.querySelector('#visSorguSurumler');
  const kaydetBtn = root.querySelector('#visSorguKaydet');
  const uretBtn = root.querySelector('#visSorguYenidenUret');
  const dugmeler = [kaydetBtn, uretBtn].filter(Boolean);

  if (!tid){
    kap.innerHTML = '<div class="s" style="color:var(--sub);padding:10px 2px">Takip edilen sorgular ilk site eklendikten sonra oluşur.</div>';
    if (surumKap) surumKap.innerHTML = '<div class="s" style="color:var(--sub)">Sürüm geçmişi yok.</div>';
    dugmeler.forEach(function(b){ b.disabled = true; b.style.opacity = '.55'; });
    return;
  }

  let enFazla = 8;
  /* Son ÇİZİLEN set: kullanıcının kaydetmediği düzenleme var mı sorusunun
     karşılaştırma tabanı (aşağıda `kaydedilmemisVar`). */
  let _cizilen = [];
  /* ⚠️ ÖNEK `/api/tenants`, `/api/v1/tenants` DEĞİL (server.js:514). Sürüm
     öneki uçtan uca aynı değil: insights/gsc/billing `/api/v1` altında,
     tenants değil. Yanlış önek 404 veriyor ve kart sessizce "alınamadı" der. */
  const yol = '/api/tenants/'+encodeURIComponent(tid)+'/queries';

  /* Satırlar DOM'dan okunuyor, ayrı bir durum nesnesi tutulmuyor: iki kopya
     tutmak (dizi + DOM) senkron kaymasının klasik kaynağı. */
  function satirlariOku(){
    return Array.prototype.map.call(kap.querySelectorAll('[data-sorgu-satir]'), function(row){
      const t = row.querySelector('[data-sorgu-metin]');
      const w = row.querySelector('[data-sorgu-agirlik]');
      return { text: t ? t.value.trim() : '', weight: w ? Number(w.value) : 1 };
    }).filter(function(q){ return q.text; });
  }

  function satirCiz(q){
    const agirlik = (typeof q.weight === 'number' && q.weight > 0) ? q.weight : 1;
    const secenekler = [0.5, 1, 1.5, 2].map(function(v){
      return '<option value="'+v+'"'+(Math.abs(v - agirlik) < 0.05 ? ' selected' : '')+'>'+(v === 1 ? 'normal' : '×'+v)+'</option>';
    }).join('');
    return '<div class="frow" data-sorgu-satir style="display:flex; gap:8px; align-items:center; margin-bottom:8px">'
      /* ⚠️ `aria-label` ŞART: satırlar dinamik üretiliyor ve GÖRÜNÜR bir etiketleri
         yok. Yer tutucu etiket sayılmaz (ekran okuyucu onu ad olarak kullanmaz ve
         alan dolunca kaybolur); ağırlık seçicisi de hangi sorguya ait olduğunu
         hiç söylemiyor. Etiketsiz alan ekran okuyucuda yalnız "düzenleme kutusu"
         diye okunur. */
      + '<input class="input" data-sorgu-metin type="text" maxlength="120" aria-label="Takip edilen sorgu" minlength="5" value="'+esc(q.text || '')+'" placeholder="en iyi yapı market İstanbul" style="flex:1">'
      + '<select class="input" data-sorgu-agirlik aria-label="Sorgu ağırlığı" style="width:110px">'+secenekler+'</select>'
      + '<button type="button" data-sorgu-sil class="btn" style="border:1px solid var(--rule); color:var(--sub); background:var(--card); padding:8px 12px" aria-label="Sorguyu sil">×</button>'
      + '</div>';
  }

  function ekleDugmesi(){
    return '<button type="button" id="visSorguEkle" class="btn" style="border:1px dashed var(--rule); color:var(--ink); background:transparent; width:100%">+ Sorgu ekle</button>';
  }

  function baglayicilar(){
    kap.querySelectorAll('[data-sorgu-sil]').forEach(function(b){
      b.onclick = function(){ const r = b.closest('[data-sorgu-satir]'); if (r) r.remove(); sayaciYaz(); };
    });
    const ekle = kap.querySelector('#visSorguEkle');
    if (ekle) ekle.onclick = function(){
      if (satirlariOku().length >= enFazla){ toast('En fazla '+enFazla+' sorgu takip edilebiliyor.', 'error'); return; }
      ekle.insertAdjacentHTML('beforebegin', satirCiz({ text: '', weight: 1 }));
      baglayicilar(); sayaciYaz();
      const sonuncu = kap.querySelectorAll('[data-sorgu-metin]');
      if (sonuncu.length) sonuncu[sonuncu.length - 1].focus();
    };
  }

  function sayaciYaz(){
    if (!meta) return;
    meta.textContent = satirlariOku().length + '/' + enFazla + ' sorgu · ölçümün tamamı bu setle yapılır';
  }

  function ciz(veri){
    /* ⚠️⚠️ DÜĞMELER HER BAŞARILI ÇİZİMDE GERİ AÇILIYOR (08-20 denetimi).
       Hata dalı onları `disabled` yapıyordu ve hiçbir yer geri açmıyordu: bir
       kez 429/500 alan kullanıcı, "Tekrar dene" ile satırları geri getirse bile
       düğmelere BASAMIYORDU ve sebebini de göremiyordu (gri düğme, açıklama
       yok). Tek çıkış sayfayı yenilemekti; deponun kendi takip ettiği "ölü
       düğme" sınıfı. */
    dugmeler.forEach(function(b){ b.disabled = false; b.style.opacity = ''; });
    /* ⚠️ `maxQueries` YALNIZ GELDİYSE güncelleniyor: `PUT`/`restore`/`regenerate`
       yanıtları bu alanı taşımıyor (yalnız `GET` gönderiyor). Koşulsuz
       `|| 8` yazmak, sunucudaki sayı değişirse kaydetmeden sonra sessizce
       8'e döndürürdü. */
    if (Number(veri && veri.maxQueries) > 0) enFazla = Number(veri.maxQueries);
    const liste = (veri && Array.isArray(veri.queries)) ? veri.queries : [];
    kap.innerHTML = liste.map(satirCiz).join('') + ekleDugmesi();
    baglayicilar(); sayaciYaz();
    _cizilen = satirlariOku();
    if (surumKap){
      const surumler = (veri && Array.isArray(veri.versions)) ? veri.versions : [];
      surumKap.innerHTML = surumler.length
        ? surumler.map(function(v){
          return '<div class="earow" style="display:flex; justify-content:space-between; gap:10px; align-items:center">'
            + '<span>v'+esc(String(v.version))+' · '+esc(v.note || '')+' <span style="color:var(--sub)">'+(v.savedAt ? esc(dateTR(v.savedAt)) : '')+'</span></span>'
            + '<button type="button" data-sorgu-geri="'+esc(String(v.version))+'" class="btn" style="border:1px solid var(--rule); color:var(--ink); background:var(--card); padding:6px 10px">Geri yükle</button>'
            + '</div>';
        }).join('')
        : '<div class="s" style="color:var(--sub)">Henüz sürüm yok; ilk kaydında otomatik anlık görüntü alınır.</div>';
      surumKap.querySelectorAll('[data-sorgu-geri]').forEach(function(b){
        b.onclick = async function(){
          b.disabled = true;
          try {
            const r = await api(yol+'/restore', { method:'POST', body:{ version: Number(b.getAttribute('data-sorgu-geri')) } });
            ciz(r); toast('v'+b.getAttribute('data-sorgu-geri')+' geri yüklendi.', 'ok');
          } catch(err){ toast(err.message || 'Geri yüklenemedi.', 'error'); b.disabled = false; }
        };
      });
    }
  }

  /* ⚠️⚠️ KAYDEDİLMEMİŞ DÜZENLEME EZİLMİYOR (08-20 denetimi). `bindSorgular`
     her `wireOverviewData()` turunda yeniden koşuyor ve o tur KULLANICI EYLEMİ
     GEREKTİRMEDEN de tetikleniyor: tarama yoklaması bitince, aksiyon
     işaretlenince, kurulum izleyicisi dönünce. Kullanıcı satır yazarken 8-190
     saniye içinde yazdıkları sessizce siliniyordu. Sessiz veri kaybı,
     kullanıcıyı sebebi anlamadan kota yakan "Yeniden üret"e itiyordu. */
  function kaydedilmemisVar(){
    if (!kap.querySelector('[data-sorgu-satir]')) return false;
    const simdi = satirlariOku();
    if (simdi.length !== _cizilen.length) return true;
    return simdi.some(function(q, i){
      return q.text !== _cizilen[i].text || Number(q.weight) !== Number(_cizilen[i].weight);
    });
  }

  let veri = null;
  try { veri = await api(yol); }
  catch(err){
    /* ⚠️ "Sorgu yok" DEMİYOR: veri gelmedi, yokluğunu ölçmedik. Yanlış cümle
       kullanıcıyı gereksiz "yeniden üret"e (ölçüm hakkı yakmaya) iterdi. */
    kap.innerHTML = '<div class="s" style="color:var(--sub);padding:10px 2px">Sorgu listesi alınamadı: '+esc(err.message || '')+'</div>';
    dugmeler.forEach(function(b){ b.disabled = true; b.style.opacity = '.55'; });
    return;
  }
  if (!guncelMi()) return;
  if (kaydedilmemisVar()){
    /* Sunucudaki liste değişmiş olabilir ama kullanıcının yazdığını silmek
       daha büyük zarar. Yeniden çizmiyoruz, yalnız haber veriyoruz. */
    dugmeler.forEach(function(b){ b.disabled = false; b.style.opacity = ''; });
    const not = root.querySelector('#visSorguMeta');
    if (not) not.textContent = satirlariOku().length + '/' + enFazla + ' sorgu · kaydedilmemiş değişikliklerin var';
  } else {
    ciz(veri);
  }

  /* ── SEKTÖR ÖNERİLERİ (GET /insights/:id/sector-queries) ──
     ⚠️ Bu uç da 08-20'ye kadar hiç çağrılmıyordu. Buraya ait: kullanıcı sorgu
        yazarken "ne yazayım" diye takılıyor ve boş bir metin kutusuyla baş başa
        kalıyordu.
     ⚠️ ÖNERİ ≠ KAYIT: tıklanan öneri yalnız satır olarak ekleniyor, kaydetmeyi
        kullanıcı yapıyor. Sessizce kaydetmek ölçüm setini kullanıcı onayı
        olmadan değiştirmek olurdu.
     ⚠️ Öneri gelmezse blok BOŞ kalıyor, hata gösterilmiyor: bu bir yardımcı,
        ekranın işlevi ona bağlı değil. */
  const oneriKap = root.querySelector('#visSorguOneri');
  if (oneriKap){
    try {
      const o = await api('/api/v1/insights/'+encodeURIComponent(tid)+'/sector-queries');
      if (!guncelMi()) return;
      const mevcut = new Set(satirlariOku().map(function(q){ return q.text.toLocaleLowerCase('tr'); }));
      const oneriler = ((o && Array.isArray(o.queries)) ? o.queries : [])
        .filter(function(q){ return q && !mevcut.has(String(q).toLocaleLowerCase('tr')); })
        .slice(0, 8);
      oneriKap.innerHTML = oneriler.length
        ? '<div class="cite-colh" style="margin-bottom:8px">'+(o.matched ? esc(o.label)+' sektörü için öneriler' : 'Genel öneriler')+'</div>'
          + '<div style="display:flex; gap:7px; flex-wrap:wrap">'
          + oneriler.map(function(q){ /* ⚠️ `font:inherit` ELLE: bu depoda global bir düğme sıfırlaması YOK,
             her bileşen kendi `font:inherit`ini yazıyor (`.btn`, `.seg button`,
             `.stateseg button`…). `.echip` bir `<span>` için tasarlandığı için
             onda yok; yazılmazsa çip tarayıcının varsayılan yazı tipiyle
             çizilir ve yanındaki çiplerden farklı görünür. */
          return '<button type="button" class="echip" data-sorgu-oneri="'+esc(q)+'" style="font:inherit;font-size:11.5px;cursor:pointer">+ '+esc(q)+'</button>'; }).join('')
          + '</div>'
        : '';
      oneriKap.querySelectorAll('[data-sorgu-oneri]').forEach(function(b){
        b.onclick = function(){
          if (satirlariOku().length >= enFazla){ toast('En fazla '+enFazla+' sorgu takip edilebiliyor.', 'error'); return; }
          const ekle = kap.querySelector('#visSorguEkle');
          if (!ekle) return;
          ekle.insertAdjacentHTML('beforebegin', satirCiz({ text: b.getAttribute('data-sorgu-oneri'), weight: 1 }));
          baglayicilar(); sayaciYaz();
          b.remove();
        };
      });
    } catch { oneriKap.innerHTML = ''; }
  }

  if (kaydetBtn) kaydetBtn.onclick = async function(){
    const queries = satirlariOku();
    if (!queries.length){ toast('En az bir sorgu gerekli.', 'error'); return; }
    kaydetBtn.disabled = true; kaydetBtn.textContent = 'Kaydediliyor…';
    try {
      const r = await api(yol, { method:'PUT', body:{ queries } });
      ciz(r);
      /* ⚠️ Sunucu marka geçen sorguları ELİYOR; kaç tanesinin düştüğünü
         söylemezsek kullanıcı "kaydetmedi" sanır. */
      /* ⚠️ SEBEP TEK DEĞİL: `sanitizeQueries` DÖRT ayrı sebeple düşürüyor —
         5 karakterden kısa, 120'den uzun, marka adı/alan adı geçen, ve
         TEKRAR eden. Eski metin yalnız "marka-nötr olmadığı için" diyordu;
         "kedi" yazan ya da aynı sorguyu iki kez giren kullanıcı marka adını
         arayıp bulamıyordu. Yanlış sebep, sebepsizlikten kötü. */
      const dusen = queries.length - ((r && r.queries) ? r.queries.length : queries.length);
      toast(dusen > 0
        ? 'Kaydedildi. '+dusen+' sorgu kaydedilmedi: sorgular marka-nötr olmalı, 5-120 karakter ve birbirinden farklı.'
        : 'Sorgular kaydedildi.', dusen > 0 ? 'info' : 'ok');
    } catch(err){ toast(err.message || 'Kaydedilemedi.', 'error'); }
    kaydetBtn.disabled = false; kaydetBtn.textContent = 'Kaydet';
  };

  if (uretBtn) uretBtn.onclick = async function(){
    /* ⚠️ ONAY ŞART: uç bir ÖLÇÜM HAKKI rezerve ediyor (usageGuard) ve mevcut
       set tamamen değişiyor. Sessiz tetiklemek FREE kullanıcının ömürlük tek
       hakkını yakabilirdi. */
    if (!window.confirm('Sorgular baştan üretilecek ve mevcut set değişecek. Bu işlem bir ölçüm hakkı harcar. Devam edilsin mi?')) return;
    uretBtn.disabled = true; uretBtn.textContent = 'Üretiliyor…';
    try {
      const r = await api(yol+'/regenerate', { method:'POST' });
      ciz(r); toast('Sorgular yeniden üretildi.', 'ok');
    } catch(err){ toast(err.message || 'Yeniden üretilemedi.', 'error'); }
    uretBtn.disabled = false; uretBtn.textContent = 'Yeniden üret';
  };
}

/* ══════════ RAKİP SEO KARŞILAŞTIRMASI (SEO ekranı açılınca) ══════════
   ⚠️⚠️ EKRAN AÇILINCA YÜKLENİYOR, PANEL AÇILIŞINDA DEĞİL. Uç rakip ana
      sayfalarını CANLI indiriyor (tenant + en fazla 8 rakip) ve önbelleği yok;
      `bindSeo` ile birlikte koşarken panele her giriş 2-9 dış istek üretiyordu,
      SEO ekranı hiç açılmasa bile. Desen Studio'nunkiyle aynı: `ovSwitch`
      ekranı gösterirken çağırıyor.
   ⚠️ TENANT BAŞINA BİR KEZ: aynı ekrana her dönüşte yeniden çekmek aynı bedeli
      geri getirirdi. Yeni bir `wireOverviewData` turu bayrağı sıfırlıyor, yani
      tarama bitince ya da "Tekrar dene"den sonra veri tazeleniyor. */
let _rakipSeoYuklenen = null;
function rakipSeoYenidenYuklensin(){ _rakipSeoYuklenen = null; }

/**
 * Üst çubuktan SİTE DEĞİŞTİRİLDİĞİNDE çağrılır.
 *
 * ⚠️⚠️ ÇAĞRILMAK ZORUNDA. `bindRakipSeo` YALNIZ `ovSwitch('seo')` içinden
 *    koşuyor. Kullanıcı SEO ekranındayken üst çubuktan site değiştirirse
 *    `ovSwitch` bir daha koşmuyor: ekranın yarısı yeni sitenin verisine
 *    geçiyor, `#seoRakip` tablosu ESKİ sitenin verisinde kalıyor. Tablonun ilk
 *    satırı eski alan adını taşıyıp yanında "siz" rozeti gösterdiği için sonuç
 *    yalnız bayat veri değil, YANLIŞ KİMLİK: başka bir sitenin skoru
 *    kullanıcının kendi sitesi diye sunuluyor.
 *    `rakipSeoYenidenYuklensin()` tek başına yetmiyor; o yalnız bayrağı
 *    sıfırlıyor, ekrandaki tabloya dokunmuyor.
 * ⚠️ EKRAN GÖRÜNÜR DEĞİLSE YENİDEN ÇEKMİYORUZ: uç rakip ana sayfalarını CANLI
 *    indiriyor (tenant + en fazla 8 rakip, her biri ayrı HTTP, önbelleksiz).
 *    Bayrak yine de sıfırlanıyor, böylece SEO ekranına sonradan girildiğinde
 *    bayat tablo bir an bile görünmüyor.
 * ⚠️ Desen Studio'nunkiyle birebir aynı (`studioTenantDegisti`); iki ekranın
 *    aynı sınıf hatayı iki farklı biçimde çözmesi ileride birini unutturur.
 */
function rakipSeoTenantDegisti(yeniTenantId){
  rakipSeoYenidenYuklensin();
  const ekran = document.querySelector('.screen[data-screen="seo"]');
  const gorunur = ekran && ekran.style.display !== 'none';
  if (!gorunur || typeof bindRakipSeo !== 'function') return;
  bindRakipSeo(view(), yeniTenantId).catch(function(err){ console.error('[panel] rakip SEO yükleme hatası', err); });
}

async function bindRakipSeo(root, tid){
  const rakipEl = root && root.querySelector('#seoRakip');
  if (!rakipEl) return;
  if (_rakipSeoYuklenen === (tid || '')) return;
  _rakipSeoYuklenen = tid || '';

  const meta = root.querySelector('#seoRakipMeta');
  if (!tid){
    rakipEl.innerHTML = '<tr><td colspan="4" style="color:var(--sub);padding:12px 2px">Rakip karşılaştırması için önce site ve rakip gerekiyor.</td></tr>';
    return;
  }
  const TEKRAR = '<button type="button" class="hata-tekrar" style="background:none;border:0;padding:0;color:var(--accent);cursor:pointer;font:inherit;text-decoration:underline">Tekrar dene</button>';
  rakipEl.innerHTML = '<tr><td colspan="4" style="color:var(--sub);padding:12px 2px">Yükleniyor…</td></tr>';

  let rakip = null;
  let ucHatasi = false;
  try { rakip = await api('/api/v1/insights/'+encodeURIComponent(tid)+'/competitor-seo'); }
  catch { ucHatasi = true; }

    const onPage = rakip && rakip.onPage;
    /* ⚠️ ÜÇ KAYNAK DA `Competitor.id` UZAYINDA (on-page prisma'dan, sıra
       `buildRankSnapshot`tan, teknik `getCompetitorCrawls`ten), yani satır
       kayması riski YOK; en kötü hâl bir sütunun "—" kalması.
       ⚠️ Sözlük anahtarında `||c.name` yedeği var ama ARAMA tarafında `c.id`
          her zaman dolu, yani yedek pratikte hiç çalışmıyor. Kaldırılmadı
          çünkü zararsız; ama "ad eşleşmesi çalışır" diye okunmasın. */
    const sira = new Map((((rakip||{}).serpRank||{}).competitors||[]).map(function(c){ return [c.id||c.name, c]; }));
    const teknik = new Map((((rakip||{}).crawl||{}).competitors||[]).map(function(c){ return [c.competitorId, c]; }));
    const sayi = function(v){ return (typeof v === 'number' && isFinite(v)) ? String(v) : '—'; };
    const satir = function(ad, kendi, p, sr, tk){
      const skor = (p && p.ok && typeof p.score === 'number') ? Math.round(p.score)+'/100' : '—';
      const not = (p && !p.ok) ? '<div class="s" style="color:var(--sub);font-size:11.5px">sayfa çekilemedi</div>' : '';
      return '<tr><td><b>'+esc(ad||'—')+'</b>'+(kendi?' <span class="badge ok" style="padding:1px 7px">siz</span>':'')+not+'</td>'
        + '<td class="right-num">'+skor+'</td>'
        + '<td class="right-num">'+(sr && typeof sr.avgPosition === 'number' ? '#'+sr.avgPosition : '—')+'</td>'
        + '<td class="right-num">'+sayi(tk && tk.brokenCount)+'</td></tr>';
    };
    if (onPage && onPage.skipped !== true){
      const kendiSira = ((rakip.serpRank||{}).tenant)||null;
      const kendiTeknik = ((rakip.crawl||{}).tenant)||null;
      const satirlar = [satir((onPage.tenant||{}).name, true, onPage.tenant, kendiSira, kendiTeknik)]
        .concat((onPage.competitors||[]).map(function(c){
          return satir(c.name, false, c, sira.get(c.id||c.name), teknik.get(c.id));
        }));
      /* ⚠️ RAKİP YOKKEN TABLO TEK SATIR KALIYOR ve sebebi YAZILIYOR: boş bir
         kıyas tablosu "kıyas yapılamıyor" demez, "rakibin yok" der. */
      rakipEl.innerHTML = satirlar.join('');
      if (meta){
        const n = (onPage.competitors||[]).length;
        meta.textContent = n
          ? n+' rakip · on-page canlı çekiliyor, sıra ve teknik son taramadan'
          : 'Henüz rakip eklenmedi; kıyas için Rakipler ekranından rakip ekle.';
      }
    } else if (ucHatasi){
      rakipEl.innerHTML = '<tr><td colspan="4" style="color:var(--sub);padding:12px 2px">Rakip karşılaştırması alınamadı. '+TEKRAR+'</td></tr>';
    } else {
      rakipEl.innerHTML = '<tr><td colspan="4" style="color:var(--sub);padding:12px 2px">Rakip karşılaştırması için önce site ve rakip gerekiyor.</td></tr>';
    }
  /* "Tekrar dene" bayrağı sıfırlayıp yeniden çekiyor (yoksa tek denemelik olurdu). */
  rakipEl.querySelectorAll('.hata-tekrar').forEach(function(b){
    b.onclick = function(){ _rakipSeoYuklenen = null; bindRakipSeo(root, tid); };
  });
}

// SEO ekranı ← serp-rank + technical-crawl + entity-audit + robots-audit + directory-presence.
// Async, kendi fetch'li, fire-and-forget (overview yükünü bloklamaz). Sahte yok → veri yoksa boş-durum.
/**
 * Teknik SEO kartındaki on-page puan rozetini yazar.
 *
 * ⚠️⚠️ ROZET 09-03'E KADAR ÖLÜ MARKUP'TI. `#seoTechScore` `display:none` ile
 *    basılıyordu ve HİÇBİR kod ona yazmıyordu (ölçüldü: panel kaynağında tek
 *    geçiş, o da tanım). `analyzeOnPageSeo` 0-100 puan üretiyor ama
 *    müşterinin KENDİ sitesi için hiç çağrılmıyordu; kullanıcı isteği
 *    ("seo puanını göstermeye çalış") bu boşluğu kapatıyor.
 *
 * ⚠️⚠️ PUAN YOKSA ROZET GİZLİ KALIYOR, "0" ya da "—" BASILMIYOR. Eski
 *    taramalar bu alanı taşımıyor ve ölçülmemiş bir siteye sıfır yazmak, bu
 *    depoda beş kez çıkan "veri yokluğunu ölçüm gibi sunma" sınıfının bir
 *    örneği olurdu. Sıfır puan gerçek bir bulgu; ölçüm yokluğu değil.
 *
 * ⚠️ RENK EŞİĞİ `onPageAudit` İLE AYNI KAYNAKTAN: `grade` sunucudan geliyor
 *    (good >= 80, warning >= 50, altı critical). Panelde ikinci bir eşik
 *    yazmak iki tarafı ayrıştırırdı.
 */
function seoPuanRozetiniYaz(root, tenantCrawl){
  var el = root && root.querySelector('#seoTechScore');
  if (!el) return;
  var puan = tenantCrawl && tenantCrawl.onPageScore;
  if (typeof puan !== 'number' || !isFinite(puan)) { el.style.display = 'none'; return; }
  var not = tenantCrawl.onPageGrade;
  var sinif = not === 'good' ? 'ok' : (not === 'warning' ? 'warn' : 'no');
  el.className = 'badge ' + sinif;
  el.innerHTML = '<span class="pt"></span>Sayfa içi SEO ' + Math.round(puan) + '/100';
  el.style.display = '';
  el.title = not === 'good' ? 'İyi' : (not === 'warning' ? 'İyileştirilebilir' : 'Kritik');
}

/**
 * 3B/SPA sitede taramanın nasıl yapıldığını söyler.
 *
 * ⚠️⚠️ SESSİZ KALAMAZ. Site JS ile çiziliyorsa sayfalar headless render'dan
 *    geçiyor ve render bütçesi (3 sayfa) dolduktan sonrakiler statik HTML ile
 *    taranıyor; o durumda kopya-içerik denetimi BASTIRILIYOR çünkü bir SPA'nın
 *    statik kabukları birebir aynı ve her sayfa "kopya" ilan edilirdi.
 *    Bastırmayı söylemeden yapmak, olmayan bir temizliği yapılmış göstermek
 *    olurdu.
 */
function seoRenderNotu(tenantCrawl){
  var r = tenantCrawl && tenantCrawl.render;
  if (!r || !r.kullanilan) return '';
  var n = ' · site JS ile çiziliyor, ' + r.kullanilan + ' sayfa tarayıcıda açılarak okundu';
  if (tenantCrawl.duplicateCheckSkipped) n += ' (kopya içerik denetimi bu turda atlandı)';
  return n;
}

/* ═══════════════ TARAMA KIYASI (2026-10-13) ═══════════════
   Iki tarama arasinda hangi bulgu duzeldi, hangisi yeni cikti, hangisi
   suruyor. Kaynak: technical-crawl yanitindaki `kiyas` alani; hesap sunucuda
   saf bir fonksiyonda (`services/seo/taramaKiyasi.js`), burasi yalniz cizim.

   UYARI "DUZELDI" KOLONU KOSULLU. Bir bulgunun kaybolmasi duzeldigi anlamina
     gelmiyor: link kumesi kirpiliyor, yani o link bu turda hic kontrol
     edilmemis olabilir. Sunucu bunu `duzelenDogrulanabilir` ve `belirsiz` ile
     ayiriyor; panel ayrimi AYNEN tasiyor. Belirsizi "duzeldi" diye gostermek,
     musteriye yapilmamis bir isi yapilmis gibi gostermek olurdu.

   UYARI KART VERI YOKSA GIZLENIYOR. Bos bir kiyas karti "hicbir sey
     degismedi" diye okunur; oysa dogru cumle "kiyas icin iki tarama yok". */
function seoKiyasiYaz(root, kiyas){
  var kart = root.querySelector('#seoKiyasKart');
  var kap = root.querySelector('#seoKiyas');
  if (!kart || !kap) return;
  if (!kiyas || !kiyas.kiyaslanabilir){
    kart.style.display = 'none';
    return;
  }
  kart.style.display = '';

  var meta = root.querySelector('#seoKiyasMeta');
  if (meta){
    var sf = kiyas.sayfaFarki || {};
    meta.textContent = 'Önceki taramaya göre ne değişti'
      + (sf.guncel != null && sf.onceki != null ? ' · ' + sf.onceki + ' → ' + sf.guncel + ' sayfa' : '');
  }

  var ozet = kiyas.ozet || {};
  var rozet = function(sinif, sayi, etiket){
    return '<div class="seo-item"><span class="si ' + sinif + '">' + (sayi || 0) + '</span>'
      + '<div class="sb"><div class="st">' + esc(etiket) + '</div></div></div>';
  };
  var html = '<div class="bento">'
    + rozet('ok', ozet.duzelen, 'düzeldi')
    + rozet('warn', ozet.yeni, 'yeni çıktı')
    + rozet('warn', ozet.suren, 'sürüyor')
    + (ozet.belirsiz ? rozet('warn', ozet.belirsiz, 'bu turda kontrol edilmedi') : '')
    + '</div>';

  var kategoriler = [
    { ad: 'Kırık link', v: kiyas.kirikLink },
    { ad: 'Yönlendirme zinciri', v: kiyas.yonlendirme },
    { ad: 'Kopya içerik', v: kiyas.kopya }
  ];
  var satirlar = [];
  kategoriler.forEach(function(k){
    var v = k.v || {};
    var listele = function(dizi, etiket, renk){
      (dizi || []).slice(0, 5).forEach(function(b){
        var hedef = b && b.url ? b.url : (b && b.urls ? b.urls.join(' · ') : '');
        satirlar.push('<tr><td><span style="color:' + renk + '">' + esc(etiket) + '</span></td>'
          + '<td>' + esc(k.ad) + '</td><td style="word-break:break-all">' + esc(hedef) + '</td></tr>');
      });
    };
    if (v.duzelenDogrulanabilir) listele(v.duzelen, 'düzeldi', 'var(--pos, #16a34a)');
    listele(v.yeni, 'yeni', 'var(--neg)');
    listele(v.belirsiz, 'kontrol edilmedi', 'var(--sub)');
  });

  if (satirlar.length){
    html += '<div class="tblwrap" style="margin-top:12px"><table>'
      + '<thead><tr><th>Durum</th><th>Tür</th><th>Adres</th></tr></thead>'
      + '<tbody>' + satirlar.join('') + '</tbody></table></div>';
  }

  var notlar = [];
  if (kiyas.kopyaNedeni) notlar.push(kiyas.kopyaNedeni);
  if (ozet.belirsiz){
    notlar.push('"Kontrol edilmedi" satırları önceki taramada bulgu olan ama bu turda taranmayan adresler; düzeldiği söylenemez.');
  }
  if (notlar.length){
    html += '<div class="note2" style="margin-top:12px">' + esc(notlar.join(' ')) + '</div>';
  }
  kap.innerHTML = html;
}

/* ═══════════════ SAYFA DENETIMI (2026-09-20) ═══════════════
   Kullanici istegi: "paneldeki seo kismini seobaz.com/site-ici-seo-analizi
   gibi yap". Referans: bir sayfa adresi girilir, kategorilere bolunmus
   kontrol listesi ve puan cikar.

   UYARI VERI ZATEN VARDI VE PANELDE HIC GOSTERILMIYORDU. `/api/audit` tek
     cagrida alti ayri kontrol blogu donduruyor (on-page 21, teknik 10,
     AI erisimi 10, erisilebilirlik 9, kusurlar 8, yapisal veri 5). Bu depoda
     defalarca yazilan sinifin bir orneği daha: sunucu uretiyor, panel
     gostermiyor.

   UYARI YENI "GENEL PUAN" UYDURULMADI. Basliktaki sayi `seo.score`, yani
     onPageAudit'in zaten hesapladigi ve agirliklari belgeli on-page skoru.
     Alti blogu harmanlayip yeni bir sayi turetmek, olculmemis bir metrigi
     olculmus gibi gostermek olurdu. Her kategori kendi "kactan kaci gecti"
     sayisini gosteriyor, o kadar.

   UYARI ENGELLER PUANIN USTUNDE. Denetimin kendi notu soyle diyor:
     "robots.txt kapaliyken sayfa ici iyilestirmenin karsiligi yok".
     `kusurlar.sayim.engel > 0` ya da `erisim.aiEngeli.sorunVar` ise kirmizi
     serit skorun onune geciyor. Sirayi bozma.

   UYARI UC `/api/audit`: kimliksiz, IP basina dakikada 20, 10 dakikalik
     onbellekli, LLM'siz ve deterministik. Panelden cagirmak plan kotasi
     TUKETMIYOR. Insan kullaniminda 20/dk sinirina carpilmaz; carpilirsa
     kimlikli bir sarmalayici gerekir, gevsetme.
   UYARI bu yorumlara ters tirnak koyma. */

/* onPageAudit durumu ve digger bloklarin `seviye` alani tek dile ceviriliyor.
   Referanstaki etiketler: Uygun / Iyilestir / Eksik / Bilgi. */
const SD_DURUM = {
  good: 'uygun', warning: 'iyilestir', critical: 'eksik', info: 'bilgi',
  engel: 'eksik', uyari: 'iyilestir', bilgi: 'bilgi',
};
const SD_ETIKET = { uygun: 'Uygun', iyilestir: 'İyileştir', eksik: 'Eksik', bilgi: 'Bilgi' };

/** onPageAudit kontrolu -> ortak oge. */
function sdOnPage(c){
  return {
    durum: SD_DURUM[c && c.status] || 'bilgi',
    baslik: (c && c.label) || '',
    detay: (c && c.detail) || '',
    duzeltme: (c && c.fix) || '',
  };
}
/** {kod,seviye,baslik,detay,duzeltme} bloklari -> ortak oge. */
function sdBulgu(b){
  return {
    durum: SD_DURUM[b && b.seviye] || 'bilgi',
    baslik: (b && b.baslik) || '',
    detay: (b && b.detay) || '',
    duzeltme: (b && b.duzeltme) || '',
  };
}
/* aiErisimi BASKA SEKILDE doner: yalniz {seviye, mesaj}. Basligi yok, o yuzden
   mesajin kendisi baslik oluyor. Ortak sekle zorlamak yerine burada cevriliyor;
   servisin sozlesmesini panel icin degistirmek yanlis yon. */
function sdErisim(b){
  return {
    durum: SD_DURUM[b && b.seviye] || 'bilgi',
    baslik: (b && b.mesaj) || '',
    detay: '',
    duzeltme: '',
  };
}

/** on-page kontrollerinden yalniz istenen anahtarlari, verilen sirayla alir. */
function sdSec(checks, anahtarlar){
  const liste = Array.isArray(checks) ? checks : [];
  const out = [];
  anahtarlar.forEach(function(k){
    liste.filter(function(c){ return c && c.key === k; }).forEach(function(c){ out.push(sdOnPage(c)); });
  });
  return out;
}

/* Kategoriler ve iceriklerini tek yerde tutuyoruz: sira ve adlar burada
   degisir, gerisi kendiliginden uyar. */
function sdKategorileriKur(d){
  const seo = (d && d.seo) || {};
  const checks = seo.checks || [];
  const teknik = (d && d.teknik) || {};
  const erisim = (d && d.erisim) || {};
  const a11y = (d && d.erisilebilirlik) || {};
  const yapisal = (d && d.yapisalDetay) || {};
  /* UYARI IKI FARKLI BLOK TURU VAR VE KARISTIRILIRSA EKRAN YALAN SOYLER
     (2026-09-20, gercek veriyle olculdu):
       tur 'kontrol' -> onPageAudit: HER kontrolu durumuyla dondurur
         (uygun olani da). "6 kontrolden 5'i uygun" demek anlamli.
       tur 'bulgu'   -> teknik / erisilebilirlik / kusurlar / yapisal detay:
         YALNIZ SORUN varsa oge uretir. Saglikli sayfada dizi BOS gelir.
         Bunu "0/0" ve bos cubuk diye cizmek, sorunsuz kategoriyi
         basarisiz gibi gosterirdi. Bos = SORUN YOK.
     Yeni kategori eklerken `tur`u DOGRU SEC; yanlis secim sessizce
     yaniltici bir ekran uretir. */
  return [
    { id:'meta', ad:'Meta ve yapı', tur:'kontrol',
      ogeler: sdSec(checks, ['title','metaDescription','h1','canonical','lang','viewport']) },
    { id:'icerik', ad:'İçerik ve bağlantı', tur:'kontrol',
      ogeler: sdSec(checks, ['imageAlt','internalLinks','openGraph']) },
    { id:'teknik', ad:'Teknik ve aktarım', tur:'bulgu',
      ogeler: (teknik.bulgular || []).map(sdBulgu) },
    { id:'tarama', ad:'Tarama ve AI erişimi', tur:'bulgu',
      ogeler: (erisim.bulgular || []).map(sdErisim) },
    { id:'yapisal', ad:'Yapısal veri', tur:'kontrol',
      ogeler: sdSec(checks, ['structuredData']).concat((yapisal.bulgular || []).map(sdBulgu)) },
    { id:'a11y', ad:'Erişilebilirlik', tur:'bulgu',
      ogeler: (a11y.bulgular || []).map(sdBulgu),
      /* Neyin OLCULEMEDIGINI acikca yaziyoruz: renk kontrasti ve odak
         gorunurlugu tarayici istiyor. "Kontrast iyi" demek uydurma olurdu. */
      not: Array.isArray(a11y.olculemeyen) && a11y.olculemeyen.length
        ? 'Tarayıcı gerektirdiği için ölçülemeyenler: ' + a11y.olculemeyen.join(', ')
        : '' },
  ];
}

const SD_IKON = {
  uygun: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"><path d="m5 12 5 5 9-11"/></svg>',
  iyilestir: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 9v4M12 17h.01"/><path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h16.9a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/></svg>',
  eksik: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M18 6 6 18M6 6l12 12"/></svg>',
  bilgi: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/></svg>',
};

/** Kategori ozeti. Bilgi ogeleri paydaya GIRMIYOR (referanstaki kural: bilgi
    skorlamaya dahil degil).
    `tur` 'bulgu' olan kategoride bos liste SORUN YOK demek; oran 100 ve etiket
    "Sorun yok". 'kontrol' turunde bos liste ise olculemedi demek. */
function sdSayim(kat){
  const ogeler = (kat && kat.ogeler) || [];
  const sayilan = ogeler.filter(function(o){ return o.durum !== 'bilgi'; });
  const gecen = sayilan.filter(function(o){ return o.durum === 'uygun'; }).length;
  const bulguTuru = kat && kat.tur === 'bulgu';
  if (bulguTuru){
    const sorun = sayilan.length;
    return {
      etiket: sorun ? sorun + ' sorun' : 'Sorun yok',
      oran: sorun ? 0 : 100,
      temiz: sorun === 0,
      olculmedi: false,
    };
  }
  if (!sayilan.length) return { etiket: 'Ölçülemedi', oran: 0, temiz: false, olculmedi: true };
  return {
    etiket: gecen + '/' + sayilan.length,
    oran: Math.round((gecen / sayilan.length) * 100),
    temiz: gecen === sayilan.length,
    olculmedi: false,
  };
}

function sdOgeHtml(o){
  const d = o.durum;
  return '<div class="sd-oge sd-' + d + '">'
    + '<span class="sd-i">' + SD_IKON[d] + '</span>'
    + '<div class="sd-g">'
    + '<div class="sd-b">' + esc(o.baslik) + '<span class="sd-et">' + esc(SD_ETIKET[d]) + '</span></div>'
    + (o.detay ? '<div class="sd-d">' + esc(o.detay) + '</div>' : '')
    + (o.duzeltme ? '<div class="sd-f">' + esc(o.duzeltme) + '</div>' : '')
    + '</div></div>';
}

function sdCiz(root, d){
  const kart = root.querySelector('#sdSonucKart');
  if (!kart) return;
  kart.hidden = false;

  /* ── ENGEL SERIDI (puanin USTUNDE) ── */
  const engelEl = root.querySelector('#sdEngel');
  const kusurlar = (d && d.kusurlar) || {};
  const engeller = (kusurlar.kusurlar || []).filter(function(k){ return k && k.seviye === 'engel'; });
  const aiEngeli = d && d.erisim && d.erisim.aiEngeli;
  const aiSorun = Boolean(aiEngeli && aiEngeli.sorunVar);
  if (engelEl){
    if (engeller.length || aiSorun){
      const satirlar = engeller.map(function(k){ return '<li>' + esc(k.baslik) + (k.detay ? ' · ' + esc(k.detay) : '') + '</li>'; });
      if (aiSorun){
        const liste = (aiEngeli.engellenen || []).join(', ');
        satirlar.unshift('<li>Yapay zekâ botları robots.txt ile engelleniyor' + (liste ? ' (' + esc(liste) + ')' : '') + '</li>');
      }
      engelEl.innerHTML = '<div class="sd-engel"><div class="sd-engel-b">Önce bunları çözün</div>'
        + '<ul>' + satirlar.join('') + '</ul>'
        + '<div class="sd-engel-n">Bunlar dururken sayfa içi iyileştirmelerin karşılığı yok.</div></div>';
    } else {
      engelEl.innerHTML = '';
    }
  }

  /* ── PUAN ── */
  const seo = (d && d.seo) || {};
  const puanEl = root.querySelector('#sdPuan');
  if (puanEl){
    const p = (typeof seo.score === 'number') ? Math.round(seo.score) : null;
    const ton = p === null ? '' : (p >= 80 ? ' sd-iyi' : (p >= 50 ? ' sd-orta' : ' sd-zayif'));
    puanEl.className = 'sd-puan' + ton;
    puanEl.innerHTML = '<b>' + (p === null ? '—' : p) + '</b><span>on-page' + (seo.grade ? ' · ' + esc(seo.grade) : '') + '</span>';
  }

  /* ── KATEGORI OZETLERI + LISTELER ── */
  const kategoriler = sdKategorileriKur(d);
  const katEl = root.querySelector('#sdKategoriler');
  if (katEl){
    katEl.innerHTML = kategoriler.map(function(k){
      const s = sdSayim(k);
      const sinif = 'sd-kat' + (s.temiz ? ' sd-kat-temiz' : '') + (s.olculmedi ? ' sd-kat-yok' : '');
      return '<button type="button" class="' + sinif + '" data-sd-kat="' + esc(k.id) + '">'
        + '<span class="sd-kat-a">' + esc(k.ad) + '</span>'
        + '<span class="sd-kat-s">' + esc(s.etiket) + '</span>'
        + '<span class="sd-bar"><i style="width:' + s.oran + '%"></i></span>'
        + '</button>';
    }).join('');
  }

  const listeEl = root.querySelector('#sdListe');
  if (listeEl){
    listeEl.innerHTML = kategoriler.map(function(k){
      if (!k.ogeler.length){
        /* Bos listenin anlami TURE gore degisiyor; ikisini ayni cumleyle
           gecistirmek kullaniciyi yaniltir. */
        const cumle = k.tur === 'bulgu'
          ? 'Bu kategoride sorun bulunmadı.'
          : 'Bu kategori ölçülemedi.';
        return '<section class="sd-blok" id="sd-blok-' + esc(k.id) + '"><h3>' + esc(k.ad) + '</h3>'
          + '<div class="note2">' + cumle + '</div>'
          + (k.not ? '<div class="note2" style="margin-top:6px">' + esc(k.not) + '</div>' : '')
          + '</section>';
      }
      return '<section class="sd-blok" id="sd-blok-' + esc(k.id) + '"><h3>' + esc(k.ad) + '</h3>'
        + k.ogeler.map(sdOgeHtml).join('')
        + (k.not ? '<div class="note2" style="margin-top:8px">' + esc(k.not) + '</div>' : '')
        + '</section>';
    }).join('');
  }

  /* Kategori karti -> ilgili bloga kaydir. Ayri bir akordeon durumu tutmuyoruz:
     hepsi acik, kartlar yalnizca gezinme. Akordeon yapilirsa klavye ve
     "hepsini ac" ihtiyaci dogar; bu ekranda kazanci yok. */
  if (katEl){
    katEl.querySelectorAll('[data-sd-kat]').forEach(function(b){
      b.onclick = function(){
        const hedef = root.querySelector('#sd-blok-' + b.getAttribute('data-sd-kat'));
        if (hedef && hedef.scrollIntoView) hedef.scrollIntoView({ behavior:'smooth', block:'start' });
      };
    });
  }
}

/* Adres tamamlama TEK KAYNAKTAN: `adresiTamamla` (panel/00-cekirdek.js).
   Burada ikinci bir kopya vardi ve protokol-goreli adresi ("//site.com")
   yanlis isliyordu; iki kopya tutmak bu depoda defalarca soruna donustu. */

async function bindSayfaDenetimi(root, tid, tenantUrl){
  const form = root.querySelector('#sdForm');
  if (!form || form.dataset.sdBagli === '1') return;
  form.dataset.sdBagli = '1';

  const girdi = root.querySelector('#sdUrl');
  const dugme = root.querySelector('#sdBtn');
  const not = root.querySelector('#sdNot');
  /* Adres on dolduruluyor: kullanicinin en sik denetleyecegi sayfa kendi ana
     sayfasi. Bos birakip "adres girin" demek her seferinde kopyalama isi. */
  if (girdi && tenantUrl && !girdi.value) girdi.value = tenantUrl;

  form.onsubmit = async function(e){
    e.preventDefault();
    const adres = adresiTamamla(girdi && girdi.value);
    if (!adres){
      if (not) not.textContent = 'Denetlenecek bir sayfa adresi girin.';
      return;
    }
    if (dugme){ dugme.disabled = true; dugme.textContent = 'Denetleniyor…'; }
    if (not) not.textContent = 'Sayfa indiriliyor ve denetleniyor…';
    try {
      /* `api` govdeyi KENDISI JSON'a ceviriyor (00-cekirdek.js): burada
         JSON.stringify cagirmak govdeyi iki kez sarar ve sunucu
         "websiteUrl gerekli" der. Ilk yazimin hatasi. */
      const d = await api('/api/audit', { method:'POST', body: { websiteUrl: adres } });
      sdCiz(root, d);
      /* `fetched` false ise sayfa CANLI cekilemedi; denetim yine dondu ama
         neye baktigini soylemek zorundayiz, yoksa kullanici eski/eksik bir
         olcumu canli saniyor. */
      if (not){
        not.textContent = d && d.fetched === false
          ? 'Sayfa canlı indirilemedi' + (d.note ? ' (' + d.note + ')' : '') + '; bulgular eksik olabilir.'
          : 'Denetlenen adres: ' + adres;
      }
    } catch (err){
      if (not) not.textContent = 'Denetim yapılamadı: ' + (err && err.message ? err.message : 'bilinmeyen hata');
    } finally {
      if (dugme){ dugme.disabled = false; dugme.textContent = 'Denetle'; }
    }
  };
}

async function bindSeo(root, tid){
  if (!root.querySelector('#seoBento') && !root.querySelector('#seoOtorite')) return;
  /* ⚠️ TENANT YOKKEN DE ÇAĞRILIYOR (sıfır siteli kullanıcı). Uçlara boş kimlikle
     gitmek yerine dürüst boş-durum basılıyor; ekranda prototip kalıntısı
     kalmasın diye üç kap da elle temizleniyor. */
  if (!tid){
    const b0 = root.querySelector('#seoBento');
    if (b0) b0.innerHTML = '<div class="seo-item"><span class="si warn"><svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 9v4M12 17h.01"/><path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h16.9a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/></svg></span><div class="sb"><div class="st">Henüz site eklenmedi</div><div class="sd">Teknik SEO taraması ilk site eklendikten sonra çalışır.</div></div></div>';
    const s0 = root.querySelector('#seoSerp');
    if (s0) s0.innerHTML = '<tr><td colspan="3" style="color:var(--sub);padding:12px 2px">Henüz site eklenmedi.</td></tr>';
    const o0 = root.querySelector('#seoOtorite');
    if (o0) o0.innerHTML = emptyVis('Otorite ve dizin denetimi ilk site eklendikten sonra çalışır.');
    const m0 = root.querySelector('#seoTechMeta'); if (m0) m0.textContent = 'Teknik tarama bulguları';
    seoPuanRozetiniYaz(root, null);
    const g0 = root.querySelector('#seoGsc');
    if (g0) g0.innerHTML = '<div class="s" style="color:var(--sub)">Search Console bağlantısı ilk site eklendikten sonra kurulabilir.</div>';
    return;
  }
  /* ⚠️ TEK UÇ PATLARSA EKRAN AYAKTA KALSIN: her istek kendi içinde yutuluyor,
     böylece dördü çalışırken beşincisi bütün SEO ekranını düşürmüyor.
     ⚠️⚠️ AMA "YUTMAK" SUSMAK DEĞİL (08-14, üçüncü tur bulgusu). Eşik 5/5 iken
        yalnız `technical-crawl` 500 verdiğinde bant çıkmıyordu ve bento
        "Henüz teknik tarama yok · Yeniden tara ile başlat" diyordu. Bu cümle
        TARAMASI OLAN tenant'a söyleniyordu ve düğmesi PARA yakıyor: manuel
        tarama plan kotasından düşüyor (FREE'de ömür boyu tek hak). Geçici bir
        okuma hatası kullanıcının tek hakkını yakabilirdi.
        Bu yüzden iki şey değişti: (1) hangi ucun patladığı bölüm bazında
        biliniyor ve o bölüm "veri alınamadı" diyor, (2) eşik 1'e indi, yani
        bir uç bile patlasa band bölümün adını söylüyor. */
  let _ucHatasi = 0;
  const ucHatalari = Object.create(null);
  const get = async (p) => {
    try { return await api('/api/v1/insights/'+encodeURIComponent(tid)+'/'+p); }
    catch { ucHatalari[p] = true; _ucHatasi += 1; return null; }
  };
  /* ⚠️⚠️ `competitor-seo` BU LİSTEDE DEĞİL, BİLEREK (08-20 denetim düzeltmesi).
     Uç rakip ana sayfalarını CANLI indiriyor (tenant + en fazla 8 rakip, her
     biri ayrı HTTP, 8 sn zaman aşımı) ve önbelleği yok. Buraya konunca panele
     her GİRİŞTE koşuyordu — üstelik SEO ekranı hiç açılmasa, hatta plan
     yüzünden GİZLİ olsa bile, çünkü `gizliEkranlar()` yalnız nav bağlantısını
     siliyor, markup duruyor. Ölçülen bedel: panel açılışı başına 2-9 giden
     istek, her tenant değişiminde ve her "Tekrar dene"de tekrar.
     Artık `bindRakipSeo` SEO ekranı AÇILDIĞINDA koşuyor; desen Studio'nunkiyle
     aynı (`ovSwitch` → `wireStudio`, gerekçesi orada yazılı). */
  const [serp, crawl, entity, robots, dir] = await Promise.all([
    get('serp-rank'), get('technical-crawl'), get('entity-audit'), get('robots-audit'), get('directory-presence'),
  ]);
  const TEKRAR = '<button type="button" class="hata-tekrar" style="background:none;border:0;padding:0;color:var(--accent);cursor:pointer;font:inherit;text-decoration:underline">Tekrar dene</button>';
  const WARN = '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 9v4M12 17h.01"/><path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h16.9a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/></svg>';
  const OK = '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"><path d="m5 12 5 5 9-11"/></svg>';
  // ── Teknik bento ← technical-crawl latest
  const bento = root.querySelector('#seoBento');
  if (bento){
    const L = crawl && crawl.latest;
    if (L){
      const item = function(ok, title, desc){ return '<div class="seo-item"><span class="si '+(ok?'ok':'warn')+'">'+(ok?OK:WARN)+'</span><div class="sb"><div class="st">'+esc(title)+'</div><div class="sd">'+esc(desc)+'</div></div></div>'; };
      const nb = Array.isArray(L.brokenLinks)?L.brokenLinks.length:0;
      const nr = Array.isArray(L.redirectChains)?L.redirectChains.length:0;
      const nd = Array.isArray(L.duplicates)?L.duplicates.length:0;
      bento.innerHTML = item(true, 'Taranan sayfa', (L.pagesCrawled||L.linksChecked||0)+' sayfa tarandı')
        + item(nb===0, 'Kırık linkler', nb===0?'Kırık link yok':nb+' kırık link bulundu')
        + item(nr===0, 'Yönlendirme zincirleri', nr===0?'Zincirleme yönlendirme yok':nr+' zincir bulundu')
        + item(nd===0, 'Yinelenen içerik', nd===0?'Yinelenen içerik yok':nd+' yinelenen bulundu');
      /* ⚠️ Doğrudan `textContent` DEĞİL: son başarısız denemenin sebebi bu
         satırda yaşıyor ve yeniden çizimde kaybolmamalı (gerekçe runCrawl). */
      /* ⚠️ Puan rozeti ve render notu burada: ikisi de EN GÜNCEL taramadan
         geliyor ve bento'yla aynı kaynağı kullanıyor (ayrı istek yok). */
      seoPuanRozetiniYaz(root, L);
      /* ⚠️ TAVAN YAZILIYOR (10-14): "12 sayfa tarandı" tek başına, sitenin
         tamamı mı yoksa paketin sınırı mı belli değildi. Tavana dayanıldıysa
         bunu söylemek, müşterinin taramayı yanlış sanmasını engelliyor. */
      var tavan = (crawl && crawl.taramaTavani) || null;
      var sayfa = L.pagesCrawled || 0;
      var sayfaNot = sayfa + ' sayfa';
      if (tavan && sayfa >= tavan) sayfaNot = sayfa + ' sayfa (paket sınırı ' + tavan + ')';
      else if (tavan) sayfaNot = sayfa + ' sayfa (sınır ' + tavan + ')';
      seoTeknikNotuYaz(root, tid, 'Son tarama: '+(L.checkedAt?dateTR(L.checkedAt):'—')+' · '+sayfaNot+seoRenderNotu(L));
      // Tarama yoksa/patladıysa rozet gizli kalır: puan yokluğuna sayı yazmıyoruz.
    } else if (ucHatalari['technical-crawl']){
      seoPuanRozetiniYaz(root, null);
      /* ⚠️ "Henüz tarama yok" DEĞİL: veri gelmedi, yokluğunu ölçmedik. Eski
         metin kullanıcıyı manuel taramaya (kota harcamaya) yolluyordu. */
      bento.innerHTML = '<div class="seo-item"><span class="si warn">'+WARN+'</span><div class="sb"><div class="st">Teknik tarama verisi alınamadı</div><div class="sd">Mevcut bulguları çekemedik; yeni bir tarama başlatman gerekmiyor. '+TEKRAR+'</div></div></div>';
    } else {
      bento.innerHTML = '<div class="seo-item"><span class="si warn">'+WARN+'</span><div class="sb"><div class="st">Henüz teknik tarama yok</div><div class="sd">"Yeniden tara" ile teknik SEO taramasını başlat.</div></div></div>';
    }
    if (!(crawl && crawl.latest)) {
      seoTeknikNotuYaz(root, tid, ucHatalari['technical-crawl'] ? 'Teknik tarama verisi alınamadı' : 'Teknik tarama bulguları');
    }
  }
  seoKiyasiYaz(root, crawl && crawl.kiyas);
  // ── SERP tablosu ← serp-rank latest.results (+ önceki tarama trendi)
  const serpEl = root.querySelector('#seoSerp');
  if (serpEl){
    const latest = serp && serp.latest;
    const prev = new Map(((serp && serp.history && serp.history[1] && serp.history[1].results) || []).map(function(r){ return [r.query, r.position]; }));
    const rows = (latest && Array.isArray(latest.results) ? latest.results.slice() : []).sort(function(a,b){ return (a.position==null?999:a.position)-(b.position==null?999:b.position); });
    if (rows.length){
      serpEl.innerHTML = rows.map(function(r){
        const pos = (typeof r.position==='number' && r.position>0) ? '#'+r.position : 'yok';
        const pv = prev.get(r.query);
        let trend = '<span class="badge no" style="padding:2px 8px">—</span>';
        if (typeof pv==='number' && typeof r.position==='number' && pv>0 && r.position>0){
          const d = pv - r.position;
          trend = d>0 ? '<span class="delta up" style="display:inline-flex"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"><path d="m6 15 6-6 6 6"/></svg>'+d+'</span>'
            : d<0 ? '<span class="delta down" style="display:inline-flex"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"><path d="m6 9 6 6 6-6"/></svg>'+Math.abs(d)+'</span>'
            : '<span class="badge no" style="padding:2px 8px">sabit</span>';
        }
        return '<tr><td><b>'+esc(r.query)+'</b></td><td>'+pos+'</td><td class="right-num">'+trend+'</td></tr>';
      }).join('');
    } else if (ucHatalari['serp-rank']){
      serpEl.innerHTML = '<tr><td colspan="3" style="color:var(--sub);padding:12px 2px">Google sıralaması alınamadı. '+TEKRAR+'</td></tr>';
    } else {
      serpEl.innerHTML = '<tr><td colspan="3" style="color:var(--sub);padding:12px 2px">'+((serp && serp.configured===false)?'Google sıralaması takibi için SerpApi anahtarı gerekli.':'Henüz Google sıralaması ölçümü yok.')+'</td></tr>';
    }
  }
  // ── Otorite alt-sekme ← entity-audit + robots-audit + directory-presence
  const ot = root.querySelector('#seoOtorite');
  if (ot){
    let html = '';
    if (entity && typeof entity.score==='number' && !entity.skipped){
      const sa = entity.sameAs || {};
      const scoreColor = entity.grade==='good'?'var(--accent)':entity.grade==='warning'?'var(--warn)':'var(--neg)';
      const wd = entity.wikidata;
      const wdNote = wd && wd.checked ? (wd.exists ? '✓ Wikidata kaydı bulundu'+(wd.id?' ('+esc(wd.id)+')':'') : 'Wikidata kaydı yok, otorite çıpası fırsatı') : '';
      const chips = (sa.present||[]).map(function(p){ return '<span class="echip on">✓ '+esc(p.label)+'</span>'; }).join('') + (sa.missing||[]).map(function(p){ return '<span class="echip">○ '+esc(p.label)+'</span>'; }).join('');
      const recs = (entity.recommendations||[]).slice(0,6).map(function(r){ return '<div class="earow"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M5 12h14M13 6l6 6-6 6"/></svg>'+esc(r.text)+'</div>'; }).join('');
      html += '<div class="card"><div class="card-h"><div><div class="t">Entity / Otorite Hazırlığı</div><div class="s">AI seni "varlık" olarak tanıdıkça daha güvenilir alıntılar: sameAs + konum + Wikidata</div></div><div style="font-size:24px; font-weight:700; letter-spacing:-.02em"><span style="color:'+scoreColor+'">'+Math.round(entity.score)+'</span><span style="font-size:14px; color:var(--sub)">/100</span></div></div>'+(wdNote?'<div style="font-size:12.5px; color:var(--warn); margin-bottom:14px">'+wdNote+'</div>':'')+(chips?'<div style="display:flex; gap:7px; flex-wrap:wrap; margin-bottom:16px">'+chips+'</div>':'')+recs+'</div>';
    }
    if (robots && robots.robotsFound!==undefined && !robots.skipped){
      if (!robots.robotsFound || !robots.hasIssue){
        html += '<div class="card"><div class="card-h"><div class="t"><span style="color:var(--accent)">✓</span> robots.txt: AI erişimi açık</div></div><p style="font-size:13px; color:var(--sub); margin:0">Cevap-motoru AI botlarına tam-blok yok.</p></div>';
      } else {
        const blocked = (robots.blocked||[]).filter(function(b){return b.critical;}).map(function(b){return esc(b.label);}).join(', ');
        html += '<div class="card"><div class="card-h"><div class="t" style="color:var(--neg)">⚠ robots.txt: AI erişimi engelli</div></div><p style="font-size:13px; color:var(--sub); margin:0 0 6px">AI tarayıcıları sayfanı çekemezse AI\'da görünemezsin.</p><p style="font-size:12px; color:var(--neg); margin:0">Engellenen: '+blocked+'</p></div>';
      }
    }
    if (dir && Array.isArray(dir.directories) && dir.directories.length){
      const cov = Math.round(Number(dir.summary && dir.summary.coveragePct)||0);
      const recs = (dir.recommendations||[]).map(function(r){ return '<div class="offsite-item"><div class="oh"><span class="ot">'+esc(r.label)+'</span><span class="obadges"><span class="covbadge warn">öncelik '+(Number(r.importance)||0)+'/5</span></span></div><div class="odesc">'+esc(r.why||'')+'</div><div class="oaction"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M5 12h14M13 6l6 6-6 6"/></svg>'+esc(r.action||'')+'</div></div>'; }).join('');
      html += '<div class="card span2"><div class="card-h"><div><div class="t">3. Taraf Otorite Dizinleri</div><div class="s">AI markaları en çok bağımsız dizinlerden (Wikipedia/Trustpilot/G2…) doğrular.</div></div><span class="covbadge '+(cov>=50?'ok':'warn')+'">%'+cov+' kapsam</span></div>'+(recs?'<div class="cite-colh" style="margin-bottom:10px">Öncelikli eksikler</div>'+recs:'<div class="note2" style="margin-top:0">Tüm öncelikli dizinlerde tespit edildin.</div>')+'<div class="note2">"Tespit edilemedi" kesin yokluk değildir; profilini kontrol et.</div></div>';
    }
    /* ⚠️ Üç ucun (entity/robots/directory) hepsi patladıysa bu bölüm hakkında
       hiçbir şey bilmiyoruz; "tarama gerekiyor" demek veri yokluğunu ölçüm
       gibi sunmak olurdu. */
    const otoriteHatasi = ucHatalari['entity-audit'] && ucHatalari['robots-audit'] && ucHatalari['directory-presence'];
    ot.innerHTML = html
      || (otoriteHatasi
        ? '<div class="card"><div class="s" style="padding:18px 4px;text-align:center;color:var(--sub)">Otorite / dizin verisi alınamadı.<br>'+TEKRAR+'</div></div>'
        : emptyVis('Otorite / dizin verisi için tarama gerekiyor.'));
  }
  /* ——— GOOGLE SEARCH CONSOLE: DURUM + SENKRON + BAĞLANTIYI KES ———
     ⚠️⚠️ ÖLÇÜLMÜŞ KUSUR (08-14): kart tamamen statikti, "Search Console bağla"
        düğmesi metin eşleşmesiyle `connectGsc`ye bağlıydı ve BAŞKA hiçbir şey
        yoktu. Bağlantısı olan kullanıcı da aynı düğmeyi görüyor, senkronu
        tetikleyemiyor, bağlantıyı kesemiyordu.
     ⚠️ Bağlama BURADA, `wirePanelActions`ta DEĞİL: o fonksiyon `bindSeo`nun
        async yazımından ÖNCE koşuyor, yani yazdığı `onclick` bu innerHTML ile
        siliniyordu.
     ⚠️ `configured:false` = sunucuda Google OAuth anahtarı yok. Bağla düğmesini
        açık bırakmak kullanıcıyı boş bir yönlendirmeye sokar. */
  const gscEl = root.querySelector('#seoGsc');
  const gscBadge = root.querySelector('#gscBadge');
  if (gscEl){
    let g = null, gHata = null;
    try { g = await api('/api/v1/gsc/'+encodeURIComponent(tid)+'/status'); } catch(err){ gHata = err; }
    const dugmeStili = 'border:1px solid var(--rule); color:var(--ink); background:var(--card)';
    if (gHata){
      if (gscBadge){ gscBadge.className='badge no'; gscBadge.innerHTML='<span class="pt"></span>Bilinmiyor'; }
      gscEl.innerHTML = '<div class="s" style="color:var(--sub)">Search Console durumu alınamadı. '+TEKRAR+'</div>';
    } else if (!g || !g.connected){
      if (gscBadge){ gscBadge.className='badge no'; gscBadge.innerHTML='<span class="pt"></span>Bağlı değil'; }
      const kapali = g && g.configured === false;
      gscEl.innerHTML = '<p style="font-size:13px; color:var(--sub); line-height:1.6; margin:0 0 16px">Google Search Console\'u bağlayınca sayfalarının Google\'da görünüp görünmediğini anlarız; Google\'ın görmediği sayfayı yapay zekâ da kaynak gösteremez.</p>'
        + (kapali
          ? '<div class="note2" style="margin-top:0">Search Console entegrasyonu bu kurulumda açık değil (Google OAuth anahtarı tanımlı değil). Bizimle iletişime geçebilirsin.</div>'
          : '<button class="btn" id="gscBaglaBtn" style="'+dugmeStili+'"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="7"/><path d="m21 21-4.3-4.3"/></svg> Search Console bağla</button>');
      const bb = gscEl.querySelector('#gscBaglaBtn');
      if (bb) bb.onclick = function(){ connectGsc(tid); };
    } else {
      if (gscBadge){ gscBadge.className='badge ok'; gscBadge.innerHTML='<span class="pt"></span>Bağlı'; }
      const oz = g.summary || {};
      const satir = function(ad, deger){
        return '<div style="display:flex;justify-content:space-between;gap:12px;font-size:13px;padding:6px 0;border-bottom:1px solid var(--hair)"><span style="color:var(--sub)">'+esc(ad)+'</span><b style="word-break:break-all">'+esc(deger)+'</b></div>';
      };
      gscEl.innerHTML = satir('Property', g.propertyUrl || '—')
        + satir('Son senkron', g.lastSyncedAt ? dateTR(g.lastSyncedAt) : 'Henüz yok')
        + (typeof oz.indexedCount === 'number' ? satir('Indexlenen sayfa', String(oz.indexedCount)) : '')
        + (g.lastError ? '<div class="note2" style="color:var(--warn)">Son hata: '+esc(g.lastError)+'</div>' : '')
        + '<div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:14px">'
        + '<button class="btn" id="gscSyncBtn" style="'+dugmeStili+'">Şimdi senkronla</button>'
        + '<button class="btn" id="gscKesBtn" style="border:1px solid var(--rule); color:var(--neg); background:var(--card)">Bağlantıyı kes</button></div>';
      const sy = gscEl.querySelector('#gscSyncBtn');
      if (sy) sy.onclick = async function(){
        sy.disabled = true; sy.textContent = 'Senkronlanıyor…';
        try { await api('/api/v1/gsc/'+encodeURIComponent(tid)+'/sync', { method:'POST' }); toast('Search Console verisi güncellendi.','ok'); }
        catch(err){ toast(err.message,'error'); }
        bindSeo(root, tid).catch(function(err){ console.error('[panel] SEO yeniden yükleme hatası', err); });
      };
      const ke = gscEl.querySelector('#gscKesBtn');
      if (ke) ke.onclick = async function(){
        if (!confirm('Search Console bağlantısı silinecek. Devam edilsin mi?')) return;
        ke.disabled = true;
        try { await api('/api/v1/gsc/'+encodeURIComponent(tid), { method:'DELETE' }); toast('Search Console bağlantısı kesildi.','ok'); }
        catch(err){ toast(err.message,'error'); }
        bindSeo(root, tid).catch(function(err){ console.error('[panel] SEO yeniden yükleme hatası', err); });
      };
    }
  }
  /* Bu bölümdeki her "Tekrar dene" SEO ekranını yeniden çeker (tam panel turu
     değil): kullanıcı baktığı yerde kalsın. */
  root.querySelectorAll('#seoBento .hata-tekrar, #seoSerp .hata-tekrar, #seoOtorite .hata-tekrar, #seoGsc .hata-tekrar')
    /* ⚠️ `.catch` ŞART: bindSeo artık TEK uç patlasa bile reddediyor (eşik 1).
       Yakalanmazsa her başarısız tekrar denemesi bir "unhandled rejection"
       üretirdi; ekranın kendisi zaten "alınamadı" yazıyor. */
    .forEach(function(b){ b.onclick = function(){ bindSeo(root, tid).catch(function(err){ console.error('[panel] SEO yeniden yükleme hatası', err); }); }; });
  /* Bir uç bile patladıysa bandın bölümün adını söylemesi için reddediyoruz
     (gerekçe `_ucHatasi` tanımında). Eşik eskiden 5/5 idi ve tek uçluk
     arızalar sessizce "henüz yok" diye görünüyordu.
     ⚠️ Ekran bu noktada zaten çizilmiş durumda: hangi bölüm gelmediyse orada
        "alınamadı" yazıyor, gelenler gerçek verisini gösteriyor. */
  if (_ucHatasi >= 1) throw new Error('SEO uçlarından '+_ucHatasi+' tanesi yanıt vermedi');
}

// İçerik ekranı ← coaching.failingQueries (fırsatlar) + ins.contentDrafts (taslaklar) + boost-runs.
/**
 * "Sitende bir değişiklik algılandı ama plan yüzünden işlenmedi" satırı.
 *
 * Sözleşme (`GET /api/v1/insights/:tenantId` → `contentBlock`, sunucu tarafında
 * `services/boost/contentMonitor.js` → `tenantIcerikBloku`):
 *   reason      makine-okur sabit ('PLAN_BLOCKED'), metin değişse de sabit kalır
 *   detail      sunucunun Türkçe cümlesi ("plan Boost üretimini kapsamıyor")
 *   detectedAt  İLK tespit (ISO); değişiklik haftalarca beklese de TAZELENMİYOR
 *   limit       hangi plan limiti kapattı ('boostRuns')
 *   contentHash yalnız hata ayıklama, ekrana yazılmıyor
 * Alan HER ZAMAN var; bekleyen durum yoksa `null`. `undefined` gelirse eski
 * sunucudur ve ikisi de aynı yere düşüyor: satır basılmıyor.
 *
 * ⚠️⚠️ KIRMIZI/HATA TONU YASAK. Bu bir arıza değil, bir PLAN KARARI. Sunucu da
 *    aynı gerekçeyle `JobQueueTracker.errorLog`a yazmıyor (o davranış testle
 *    kilitli); panel "hata" derse iki yüzey aynı olay için iki farklı şey söyler
 *    ve kullanıcı sitesinde bir şey bozuldu sanır.
 * ⚠️ TARİH SUNUCUDAN, "kaç gün önce" HESAPLAMASI YOK: damga ilk tespitte
 *    donuyor, yani "3 gün önce" bugün doğru olsa da yarın yanlış olurdu ve
 *    yanlışlığı görünmezdi.
 * ⚠️ YÜKSELTME BAĞLANTISI YALNIZ `limit === 'boostRuns'` İÇİN: başka bir limit
 *    kodu geldiğinde kullanıcıyı "paketleri gör" diye yollamak, çözümün orada
 *    olduğunu garanti etmek olurdu. Bilmediğimizde sessiz kalıyoruz.
 * ⚠️ Ayrı fonksiyon çünkü `bindContent` DOM'a ve uçlara bağlı; buranın tek
 *    girdisi kap + sözleşme nesnesi, davranışı doğrudan sınanabiliyor.
 */
/**
 * Portföy satırının içerik-bloğu rozeti (aynı sözleşme, tek satırlık yüzey).
 *
 * ⚠️⚠️ SUNUCU 08-14'TE `contentBlock`U PORTFÖY LİSTESİNE DE EKLEDİ
 *    (`GET /api/dashboard/portfolio` → satır başına, `insights`takiyle BİREBİR
 *    aynı şekil ve aynı eşleyici). Öncesinde bilgi yalnız tenant detayındaydı,
 *    yani 5 siteli bir ajans hangi sitenin plan yüzünden beklediğini ancak
 *    siteleri tek tek açarak görebiliyordu.
 * ⚠️⚠️ KIRMIZI OLMAYACAK. Bu bir arıza değil PLAN KARARI; sunucu da aynı
 *    gerekçeyle `errorLog`a yazmıyor ve `hasError:false` gönderiyor. Satırdaki
 *    "Uyarı" sütunu (anomali) ayrı bir şey, oraya karıştırma.
 * ⚠️ Sunucunun cümlesi `title`da: tabloda tam cümleye yer yok, ama bilgi
 *    kaybolmasın. Ayrıntının tamamı sitenin İçerik ekranında zaten basılıyor
 *    (`icerikBlokNotunuYaz`).
 * @returns '' (bekleyen yok / bilgi yok) | rozet HTML
 */
function icerikBlokRozeti(blok){
  if (!blok || !blok.reason) return '';
  const ipucu = String(blok.detail || 'Sitede algılanan değişiklik henüz işlenmedi.');
  /* ⚠️ `display:inline-flex` SATIR İÇİ STİLLE: `.okp .qcell span` KURALI TÜM
     torun span'leri `display:block` yapıyor (yalnız doğrudan çocukları değil),
     rozet o yüzden kendi satırına düşüp hücreyi üç satıra çıkarıyordu. */
  return '<span class="badge no" style="display:inline-flex;margin-top:4px;padding:2px 8px"'
    + ' title="'+esc(ipucu)+'"><span class="pt"></span>değişiklik bekliyor</span>';
}

function icerikBlokNotunuYaz(kap, blok){
  if (!kap) return;
  const reason = blok && blok.reason;
  if (!reason){ kap.hidden = true; kap.innerHTML = ''; return; }
  const tarih = blok.detectedAt ? dateTR(blok.detectedAt) : '';
  const neZaman = tarih && tarih !== '—' ? ' (' + esc(tarih) + ')' : '';
  /* Sunucunun cümlesi iki nokta üst üsteden sonra olduğu gibi geçiyor; sonuna
     nokta EKLEMİYORUZ eğer zaten bir noktalama ile bitiyorsa. */
  /* ⚠️ `esc` ŞART: metin sunucudan geliyor ve buraya `innerHTML` ile giriyor.
     "Sunucu bizim" gerekçesi yetmez; cümle bir gün kullanıcının girdiği bir
     alandan (site adı, sayfa başlığı) beslenirse enjeksiyon yüzeyi olur. */
  const ham = String(blok.detail || '').trim();
  const sebep = ham ? esc(/[.!?]$/.test(ham) ? ham : ham + '.') : '';
  const planKarari = reason === 'PLAN_BLOCKED';
  /* ⚠️ BİLİNMEYEN `reason` KODU İÇİN PLAN CÜMLESİ KURMUYORUZ: sunucu yarın
     başka bir sebep eklerse (ör. site erişilemedi) "planın kapsamıyor" demek
     düpedüz yanlış bilgi olur. O dalda yalnız gözlem yazılıyor. */
  const bas = planKarari
    ? ('Sitende bir değişiklik algılandı' + neZaman + ' ama işlenmedi: ' + (sebep || 'paketin iyileştirme üretimini kapsamıyor.'))
    : ('Sitende bir değişiklik algılandı' + neZaman + ' ama henüz işlenmedi.' + (sebep ? ' ' + sebep : ''));
  const yukseltilebilir = planKarari && blok.limit === 'boostRuns';
  const alt = planKarari
    ? (yukseltilebilir
      ? 'İyileştirme üretimi olan bir pakete geçince ilk otomatik turda işlenecek. <span class="seeall" data-screen="billing">Paketleri gör →</span>'
      : 'Plan kapsamı genişleyince ilk nöbette işlenecek.')
    : '';
  /* ⚠️ RENK TOKENI SEÇİMİ ÖLÇÜLDÜ: gövde `--sub`, zemin `--card`. Açık temada
     `--sub` (#6b7280) `--inset` (#f5f6f9) üstünde 4,47 (AA altı), `--card`
     (#ffffff) üstünde 4,83. Kutunun zeminini `--inset` yapma. */
  kap.innerHTML = '<div style="display:flex;gap:11px;align-items:flex-start;background:var(--card);border:1px solid var(--rule);border-radius:12px;padding:13px 15px;margin-bottom:16px">'
    + '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true" style="flex:none;margin-top:1px;color:var(--sub)"><circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 7.6v.6"/></svg>'
    + '<div style="font-size:13px;line-height:1.55;min-width:0">'
    + '<div style="color:var(--ink);font-weight:600">' + bas + '</div>'
    + (alt ? '<div style="color:var(--sub);margin-top:3px">' + alt + '</div>' : '')
    + '</div></div>';
  kap.hidden = false;
}

function bindContent(root, ins, tid){
  /* ⚠️ EN ÜSTTE VE `tid` KAPISININ DIŞINDA: bilgi ins'ten geliyor, ayrı bir uç
     çağrısı yok. Portföy/insights düşerse `ins` null olur ve satır basılmaz
     (bilmediğimizi uydurmuyoruz). */
  icerikBlokNotunuYaz(root.querySelector('#contentBlokNot'), ins && ins.contentBlock);
  const opps = root.querySelector('#contentOpps');
  if (opps){
    const fq = ins && ins.coaching && Array.isArray(ins.coaching.failingQueries) ? ins.coaching.failingQueries : [];
    opps.innerHTML = fq.length ? fq.map(function(q){
      const sc = Math.round(Number(q.score)||0);
      const prio = sc<15 ? '<span class="badge" style="color:var(--neg);background:var(--neg-soft)">Yüksek</span>' : '<span class="badge warn" style="padding:2px 8px">Orta</span>';
      return '<tr><td><b>'+esc(q.query)+'</b></td><td><span class="badge no" style="padding:2px 8px">Eksik / zayıf</span></td><td>'+hedefMotorHucresi(q)+'</td><td>'+prio+'</td><td><span class="seeall" data-screen="actions">Aksiyon →</span></td></tr>';
    }).join('') : '<tr><td colspan="5" style="color:var(--sub);padding:12px 2px">Tam tarama sonrası içerik fırsatları burada listelenir.</td></tr>';
  }
  const drafts = root.querySelector('#contentDrafts');
  if (drafts){
    /* ═══════════ ONAY LİSTESİ (tasarım referansı B2) ═══════════
       Referans: gorseller/02-onay-listesi.png. Beş sütunlu tablo iki satırlı
       kayıtlara dönüştü; telefonda tablo yatay kayıyor ve hedef sorgu
       kırpılıyordu.

       ⚠️⚠️ BAŞLIK CÜMLESİ NE OLDUĞUNU VE NE OLMADIĞINI BİRDEN SÖYLÜYOR.
          Referansın cümlesi: "Seven payments are waiting on a human. $13,240
          is held and nothing has been charged." Bizdeki iki parça: kaç
          taslağın onay beklediği VE o taslakların hiçbirinin yayına
          ÇIKMADIĞI. İkinci yarı önemli, çünkü üretim kredisi ZATEN harcandı
          ve müşteri "ödedim, yayında mı" diye sormamalı.
       ⚠️ KREDİ SAYISI ÜRETİLEN taslak başına (5) ama yalnız DRAFT ve APPROVED
          için yazılıyor: yayınlanmış bir taslağın maliyeti artık "bekleyen"
          bir tutar değil.
       ⚠️ SÜZGEÇ İSTEMCİDE: liste zaten tamamı geliyor, yeni uç yok. Seçim
          DOM'da tutuluyor (`data-secili`), ayrı bir değişken ikinci bir
          bayatlama noktası olurdu. */
    const list = (ins && Array.isArray(ins.contentDrafts) ? ins.contentDrafts : []).filter(function(d){ return d.status!=='ARCHIVED'; });
    const stMeta = { DRAFT:['Taslak','no'], APPROVED:['Onaylandı','warn'], PUBLISHED:['Yayında','ok'], PUBLISHING:['Yayınlanıyor','warn'], FAILED:['Başarısız','no'] };
    const TASLAK_KREDISI = 5;

    /* ── başlık cümlesi ── */
    const ozet = root.querySelector('#draftOzet');
    if (ozet){
      const bekleyen = list.filter(function(d){ return d.status==='DRAFT'; }).length;
      const yayinda = list.filter(function(d){ return d.status==='PUBLISHED'; }).length;
      if (!list.length){
        ozet.textContent = 'Henüz taslak yok. Başarısız sorgulardan taslak üretince burada listelenir.';
      } else if (bekleyen){
        ozet.innerHTML = '<b>' + bekleyen + ' taslak onayını bekliyor.</b> '
          + 'Üretimi için ' + (bekleyen * TASLAK_KREDISI) + ' kredi harcandı; '
          + (yayinda ? 'bu taslakların hiçbiri' : 'hiçbiri') + ' henüz yayına çıkmadı.';
      } else {
        ozet.innerHTML = '<b>Onay bekleyen taslak yok.</b> '
          + (yayinda ? yayinda + ' taslak yayında.' : 'Onaylananlar yayın bekliyor.');
      }
    }

    /* ── durum sekmeleri, sayı etiketin içinde ── */
    const sekmeKap = root.querySelector('#draftSekme');
    const sayim = { HEPSI: list.length };
    list.forEach(function(d){ sayim[d.status] = (sayim[d.status]||0) + 1; });
    const sekmeler = [['HEPSI','Hepsi']].concat(
      ['DRAFT','APPROVED','PUBLISHED','FAILED']
        .filter(function(k){ return sayim[k]; })
        .map(function(k){ return [k, stMeta[k] ? stMeta[k][0] : k]; }),
    );
    if (sekmeKap && list.length){
      const onceki = sekmeKap.getAttribute('data-secili') || 'HEPSI';
      const secili = sayim[onceki] ? onceki : 'HEPSI';
      sekmeKap.setAttribute('data-secili', secili);
      sekmeKap.innerHTML = sekmeler.map(function(x){
        return '<button type="button" class="onay-cip' + (x[0]===secili ? ' on' : '') + '" role="tab"'
          + ' aria-selected="' + (x[0]===secili ? 'true' : 'false') + '" data-durum="' + x[0] + '">'
          + esc(x[1]) + ' <span class="sy">' + (sayim[x[0]]||0) + '</span></button>';
      }).join('');
    } else if (sekmeKap){
      sekmeKap.innerHTML = '';
    }

    /* ── kayıtlar ── */
    const satir = function(d){
      const m = stMeta[d.status] || [d.status||'—','no'];
      const dt = d.createdAt||d.updatedAt;
      /* ⚠️ Her durumda TEK bir sonraki adım gösteriliyor: DRAFT → onayla,
         APPROVED → yayınla, PUBLISHED → yayınlanan sayfaya git. Onay kapısı
         korunuyor (sunucu da APPROVED olmayanı reddediyor). */
      let islem = '';
      if (d.status === 'DRAFT') islem = '<button class="btn onay-ok" data-taslak-onayla="'+esc(d.id)+'">Onayla</button>';
      else if (d.status === 'APPROVED') islem = '<button class="btn onay-ok" data-taslak-yayinla="'+esc(d.id)+'">Yayınla</button>';
      else if (d.status === 'PUBLISHED' && d.wpUrl) islem = '<a class="seeall" href="'+esc(d.wpUrl)+'" target="_blank" rel="noopener">Sayfayı aç ↗</a>';
      const bekliyor = d.status === 'DRAFT' || d.status === 'APPROVED';
      return '<div class="onay-kayit" data-durum="'+esc(d.status||'')+'">'
        + '<div class="ok-sol">'
          + '<div class="ok-ust"><b>'+esc(d.title||'—')+'</b>'
            + (bekliyor ? '<span class="ok-tutar tnum">'+TASLAK_KREDISI+' kredi</span>' : '')+'</div>'
          + '<div class="ok-alt"><span class="ok-sorgu">'+esc(d.targetQuery||'hedef sorgu yok')+'</span>'
            + '<span class="ok-tarih">'+(dt?esc(dateTR(dt)):'—')+'</span></div>'
          + '<div class="ok-rozet"><span class="badge '+m[1]+'"><span class="pt"></span>'+esc(m[0])+'</span></div>'
        + '</div>'
        + (islem ? '<div class="ok-islem">'+islem+'</div>' : '')
        + '</div>';
    };
    drafts.innerHTML = list.length
      ? list.map(satir).join('')
      : '<div class="onay-bos">Henüz taslak yok. "Grounded taslak üret" ile başarısız sorgulardan üret.</div>';

    /* ═══════════ GENEL BAKIŞ'TAKİ ONAY ŞERİDİ (referans E3-ek) ═══════════
       ⚠️⚠️ BURADAN YAZILIYOR ÇÜNKÜ VERİ BURADA. Şerit Genel Bakış ekranında
          duruyor ama taslak listesini bu bağlayıcı çekiyor; şeridi oradan
          doldurmak ikinci bir istek ve ikinci bir bayatlama noktası demekti.
       ⚠️ EN ESKİ BEKLEYEN seçiliyor, en yenisi değil: kuyruğun başındaki iş
          en uzun bekleyendir ve referansın şeridi de "şu an seni bekleyen"
          işi gösteriyor.
       ⚠️ REDDETME DÜĞMESİ YOK, gerekçesi markup'ta: taslağı reddeden bir uç
          yazılmadı ve yazmak bir ürün kararı.
       ⚠️ ONAY DÜĞMESİ KENDİ ÇAĞRISINI YAPMIYOR: `data-taslak-onayla` taşıyor
          ve aşağıdaki bağlayıcı onu da yakalıyor, yani onay mantığı tek
          yerde kalıyor. */
    const serit = root.querySelector('#ovOnaySerit');
    if (serit){
      const bekleyenler = list.filter(function(d){ return d.status === 'DRAFT'; });
      const enEski = bekleyenler.slice().sort(function(a,b){
        return new Date(a.createdAt||a.updatedAt||0) - new Date(b.createdAt||b.updatedAt||0);
      })[0];
      if (!enEski){
        serit.hidden = true;
        serit.innerHTML = '';
      } else {
        serit.hidden = false;
        serit.innerHTML = '<span class="os-ikon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">'
            + '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/></svg></span>'
          + '<span class="os-metin"><b>' + esc(enEski.title || 'Taslak') + '</b>'
            + '<span>' + esc(enEski.targetQuery || 'hedef sorgu yok')
            + (bekleyenler.length > 1 ? ' · ' + bekleyenler.length + ' taslak bekliyor' : '') + '</span></span>'
          + '<span class="os-eylem">'
            + '<span class="seeall" data-screen="content" data-sub="taslaklar">Tümü</span>'
            + '<button class="btn btn-ink os-ok" data-taslak-onayla="' + esc(enEski.id) + '" aria-label="Taslağı onayla">'
              + '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" aria-hidden="true"><path d="m5 12 5 5 9-11"/></svg>'
            + '</button></span>';
      }
    }

    /* ⚠️ SÜZGEÇ GÖRÜNÜRLÜK İLE, YENİDEN ÇİZİMLE DEĞİL: yeniden çizmek onay
       düğmelerinin dinleyicilerini koparır ve o düğmeler aşağıda bir kez
       bağlanıyor. */
    if (sekmeKap && !sekmeKap.dataset.wired){
      sekmeKap.dataset.wired = '1';
      sekmeKap.addEventListener('click', function(e){
        const b = e.target && e.target.closest ? e.target.closest('.onay-cip') : null;
        if (!b) return;
        const durum = b.getAttribute('data-durum');
        sekmeKap.setAttribute('data-secili', durum);
        sekmeKap.querySelectorAll('.onay-cip').forEach(function(x){
          const sec = x === b;
          x.classList.toggle('on', sec);
          x.setAttribute('aria-selected', sec ? 'true' : 'false');
        });
        drafts.querySelectorAll('.onay-kayit').forEach(function(k){
          k.hidden = durum !== 'HEPSI' && k.getAttribute('data-durum') !== durum;
        });
      });
    }
    if (sekmeKap){
      /* Yeniden çizimden sonra seçili süzgeci UYGULA: liste tazelendi ama
         kullanıcının seçimi duruyor. */
      const d2 = sekmeKap.getAttribute('data-secili') || 'HEPSI';
      drafts.querySelectorAll('.onay-kayit').forEach(function(k){
        k.hidden = d2 !== 'HEPSI' && k.getAttribute('data-durum') !== d2;
      });
    }
    /* ——— ONAY VE YAYIN: UÇLAR ZATEN HAZIRDI ———
       ⚠️⚠️ Kartın alt başlığı "Üret → onayla → WordPress'e yayınla" diyordu ama
          tabloda ne onay ne yayın düğmesi vardı; çalışan tek onay düğmesi artık
          çağrılmayan `renderTenant` içindeydi. Deploy halkası taslakta
          duruyordu.
       ⚠️ Yayın DRAFT olarak basılıyor (sunucu kararı): son onay WordPress
          tarafında veriliyor, biz kimsenin sitesine kendiliğinden yayın
          yapmıyoruz. Metin bunu söylemek zorunda. */
    /* ⚠️⚠️ KÖKTEN ARANIYOR, `drafts` KABINDAN DEĞİL (10-04). Onay düğmesi
       artık iki yerde: taslak listesinde ve Genel Bakış'taki şeritte. Kap
       içinden aramak şeridin düğmesini bağsız bırakırdı, yani tıklanabilir
       ama hiçbir şey yapmayan bir düğme kalırdı. Mantık yine TEK yerde. */
    root.querySelectorAll('[data-taslak-onayla]').forEach(function(b){
      b.onclick = async function(){
        if (!tid) return;
        if (!confirm('Bu taslak WordPress yayını için onaylanacak. Onaylıyor musun?')) return;
        b.disabled = true; const eski = b.textContent; b.textContent = 'Onaylanıyor…';
        try {
          await api('/api/v1/insights/'+encodeURIComponent(tid)+'/content-drafts/'+encodeURIComponent(b.dataset.taslakOnayla)+'/approve', { method:'PATCH', body:{} });
          toast('Taslak onaylandı; artık WordPress\'e yayınlanabilir.','ok');
          wireOverviewData();
        } catch(err){ toast(err.message,'error'); b.disabled=false; b.textContent=eski; }
      };
    });
    drafts.querySelectorAll('[data-taslak-yayinla]').forEach(function(b){
      b.onclick = async function(){
        if (!tid) return;
        if (!confirm('Taslak WordPress\'e TASLAK (draft) yazı olarak basılacak; yayına almayı WordPress panelinden sen yapacaksın.\n\nDevam edilsin mi?')) return;
        b.disabled = true; const eski = b.textContent; b.textContent = 'Yayınlanıyor…';
        try {
          await api('/api/v1/insights/'+encodeURIComponent(tid)+'/content-drafts/'+encodeURIComponent(b.dataset.taslakYayinla)+'/publish', { method:'POST', body:{} });
          toast('WordPress\'e taslak olarak basıldı.','ok');
          wireOverviewData();
        } catch(err){ toast(err.message,'error'); b.disabled=false; b.textContent=eski; }
      };
    });
  }
  /* ——— WORDPRESS BAĞLANTISI: "Yayınla"nın karşılığı ———
     ⚠️ Bağlantı olmadan yayın ucu 4xx/502 döner; kullanıcıya bağlantıyı
        kuracağı yeri göstermeden yayın düğmesi koymak ölü buton olurdu.
     ⚠️ Application password SUNUCUDA ŞİFRELİ saklanıyor ve yanıtta hiç
        dönmüyor; alan burada da sadece yazılıyor, hiç geri okunmuyor. */
  /* ⚠️⚠️ KARTIN TAMAMI DEĞİL GÖVDESİ YAZILIYOR (#contentWp). Eskiden
     `wpCard.innerHTML` ile başlık da yeniden çiziliyordu; o zaman kartın
     başlangıç içeriği ("Yükleniyor…") bağlayıcı hiç koşmadığında ekranda
     KALICI olarak kalıyordu ve hata dolgusunun yazacağı bir kabı yoktu.
     Rozet ayrı bir kimlikte, gövde ayrı: ikisi de tek tek güncelleniyor. */
  const wpGovde = root.querySelector('#contentWp');
  const wpRozet = root.querySelector('#contentWpRozet');
  const wpRozetYaz = function(sinif, metin){
    if (!wpRozet) return;
    wpRozet.className = 'badge ' + sinif;
    wpRozet.innerHTML = '<span class="pt"></span>' + esc(metin);
  };
  if (wpGovde && !tid){
    wpRozetYaz('no', 'Site yok');
    wpGovde.innerHTML = '<div class="note2" style="margin-top:0">İlk site eklendikten sonra buradan bağlanabilirsin.</div>';
  } else if (wpGovde){
    (async function(){
      let baglanti = null, hata = null;
      try { const r = await api('/api/v1/insights/'+encodeURIComponent(tid)+'/wordpress'); baglanti = r && r.connection; }
      catch(err){ hata = err; }
      if (hata){
        wpRozetYaz('no', 'Bilinmiyor');
        wpGovde.innerHTML = '<div class="note2" style="margin-top:0">Bağlantı durumu alınamadı: '+esc(hata.message||'')+'</div>';
        return;
      }
      wpRozetYaz(baglanti ? 'ok' : 'no', baglanti ? 'Bağlı' : 'Bağlı değil');
      if (baglanti){
        wpGovde.innerHTML = '<div style="display:flex;flex-direction:column;gap:8px;font-size:13px;margin-bottom:12px">'
          + '<div style="display:flex;justify-content:space-between;gap:12px"><span style="color:var(--sub)">Site</span><b style="word-break:break-all">'+esc(baglanti.siteUrl||'—')+'</b></div>'
          + '<div style="display:flex;justify-content:space-between;gap:12px"><span style="color:var(--sub)">Kullanıcı</span><b>'+esc(baglanti.username||'—')+'</b></div>'
          + '<div style="display:flex;justify-content:space-between;gap:12px"><span style="color:var(--sub)">Son yayın</span><b>'+esc(baglanti.lastPublishedAt?dateTR(baglanti.lastPublishedAt):'—')+'</b></div>'
          + (baglanti.lastError ? '<div class="note2" style="margin-top:0;color:var(--warn)">Son hata: '+esc(baglanti.lastError)+'</div>' : '')
          + '</div><button class="btn" id="wpKes" style="border:1px solid var(--rule);color:var(--neg);background:var(--card)">Bağlantıyı kes</button>';
        const kes = wpGovde.querySelector('#wpKes');
        if (kes) kes.onclick = async function(){
          if (!confirm('WordPress bağlantısı silinecek; onaylı taslaklar artık otomatik basılamaz.\n\nDevam edilsin mi?')) return;
          kes.disabled = true;
          try { await api('/api/v1/insights/'+encodeURIComponent(tid)+'/wordpress', { method:'DELETE' }); toast('WordPress bağlantısı kesildi.','ok'); bindContent(root, ins, tid); }
          catch(err){ toast(err.message,'error'); kes.disabled = false; }
        };
        return;
      }
      wpGovde.innerHTML = '<form id="wpBaglanForm" style="display:flex;flex-direction:column;gap:10px">'
        /* ⚠️ `class="input"` — ELLE YAZILMIŞ STİL DEĞİL (08-29). Bu üç alan panelin
           tek girdi bileşenini kopyalayan bir stil dizesi kullanıyordu ve o
           kopyada `font-size:13px` SATIR İÇİ yazılıydı; satır içi stil hiçbir
           CSS kuralıyla ezilemediği için iOS yakınlaştırma düzeltmesi
           (`--tap-yazi`) bu üç alana ULAŞAMIYORDU. Paneldeki diğer bütün
           `set-field` alanları zaten `.input` kullanıyor, yani bu bir tasarım
           değişikliği değil, tekilleştirme. */
        + '<div class="set-field" style="margin:0"><label for="wpSite">Site adresi</label><input class="input" id="wpSite" name="siteUrl" placeholder="https://siteniz.com (boş = sitenin adresi)"></div>'
        + '<div class="set-row"><div class="set-field" style="margin:0"><label for="wpUser">WordPress kullanıcı adı</label><input class="input" id="wpUser" name="username" required></div>'
        + '<div class="set-field" style="margin:0"><label for="wpPass">Application password</label><input class="input" id="wpPass" name="applicationPassword" type="password" required autocomplete="off"></div></div>'
        + '<button class="btn btn-ink" type="submit" style="align-self:flex-start">Bağlan</button></form>'
        + '<div class="note2">Application password WordPress\'te Kullanıcılar → Profil → Uygulama Parolaları bölümünden üretilir. Sunucuda şifreli saklanır, panele hiç geri dönmez.</div>';
      const form = wpGovde.querySelector('#wpBaglanForm');
      if (form) form.onsubmit = async function(e){
        e.preventDefault();
        if (!formGecerliMi(form)) return;
        const fd = new FormData(form);
        const btn = form.querySelector('button[type="submit"]');
        btn.disabled = true; btn.textContent = 'Doğrulanıyor…';
        try {
          await api('/api/v1/insights/'+encodeURIComponent(tid)+'/wordpress/connect', { method:'POST', body:{
            siteUrl: String(fd.get('siteUrl')||'').trim(),
            username: String(fd.get('username')||'').trim(),
            applicationPassword: String(fd.get('applicationPassword')||''),
          } });
          toast('WordPress bağlantısı kuruldu.','ok');
          bindContent(root, ins, tid);
        } catch(err){ toast(err.message,'error'); btn.disabled = false; btn.textContent = 'Bağlan'; }
      };
    })();
  }
  const boostEl = root.querySelector('#contentBoost');
  if (boostEl && !tid){
    // Tenant yokken uca boş kimlikle gitme; dürüst boş-durum yeter.
    boostEl.innerHTML = emptyVis('İyileştirme geçmişi ilk site eklendikten sonra burada görünür.');
  } else if (boostEl){
    (async function(){
      let runs = [];
      /* ⚠️⚠️ "GELMEDİ" İLE "YOK" AYRI. `catch` boştu ve uç 500/503 verince
         ekranda "Henüz boost üretimi yok" yazıyordu: gerçekte boost'ları OLAN
         müşteriye hiç boost yapılmamış gibi gösteriliyordu ve arıza görünmez
         kalıyordu. Aynı ucun `#sigVerdict` kardeşi bu tuzağa düşmüyor (hata
         dalında rozete hiç dokunmuyor); burası da onunla aynı hükme geldi,
         üstüne dosyanın kendi tekrar-dene kalıbı eklendi. */
      let ucHatasi = false;
      try { const r = await api('/api/tenants/'+encodeURIComponent(tid)+'/boost-runs'); runs = (r && r.boostRuns) || []; } catch { ucHatasi = true; }
      if (ucHatasi){
        boostEl.innerHTML = '<div class="card"><div class="s" style="padding:18px 4px;text-align:center;color:var(--sub)">İyileştirme geçmişi alınamadı.<br>'
          + '<button type="button" class="hata-tekrar" style="background:none;border:0;padding:0;margin-top:10px;color:var(--accent);cursor:pointer;font:inherit;text-decoration:underline">Tekrar dene</button></div></div>';
        boostEl.querySelectorAll('.hata-tekrar').forEach(function(b){
          b.onclick = function(){ bindContent(root, ins, tid); };
        });
        return;
      }
      if (runs.length){
        boostEl.innerHTML = '<div class="card"><div class="card-h"><div><div class="t">İyileştirme Geçmişi</div><div class="s">Her üretimin önce/sonra sürümü kaydedilir</div></div><span class="tiny" style="color:var(--sub)">'+runs.length+' kayıt</span></div>'
          + runs.map(function(b){
              const m = boostDurumu(b.status);   // eşleme tek yerde (gerekçe orada)
              const chips = (Array.isArray(b.targetQueries)?b.targetQueries:[]).slice(0,4).map(function(q){ return '<span class="br-chip">'+esc(q)+'</span>'; }).join('');
              const dt = b.deployedAt||b.createdAt;
              return '<div class="boost-run"><div class="br-h"><div class="br-title">İyileştirme <span class="badge '+m[1]+'" style="padding:3px 9px">'+esc(m[0])+'</span></div></div><div class="br-meta">'+(dt?esc(dateTR(dt)):'—')+'</div>'+(chips?'<div class="br-chips">'+chips+'</div>':'')+'</div>';
            }).join('') + '</div>';
      } else {
        boostEl.innerHTML = emptyVis('Henüz iyileştirme üretilmedi. Tarama sonrası üretilen dosyalar yayınlanınca geçmiş burada görünür.');
      }
    })();
  }
}

// Kurulum ekranı ← gerçek edge-key API (list/create/revoke; aynı uçlar, yeni tasarım) + bağlantı bilgileri.
// Setup "Kurulum Kodu" kartını seçili yayın kanalına göre doldurur. installSnippet
// per-kanal snippet üretir (wordpress/cloudflare/manual). Eskiden kart SABİT Cloudflare
// kodu gösteriyordu + chan-card seçimi yalnız görsel .sel yapıyordu (§17.5 kalan-minör).
function renderSetupCode(card, channel, tenant){
  if (!card || !tenant || !tenant.id) return;
  const titles = { wordpress:'WordPress eklentisi', cloudflare:'Cloudflare Worker', manual:'Kendi sistemin (API, manuel)' };
  const snippet = installSnippet(channel, tenant, null); // rawKey yok → güvenli placeholder (anahtar ayrı kartta)
  const sub = card.querySelector('.card-h .s');
  /* ⚠️ PAKET KAPALIYKEN "kopyala & yapıştır" DEMİYORUZ: kodun ilk satırı
     "kartın altındaki iki dosyayı indirin" diyor ama o pakette dosyalar
     verilmiyor (gerekçe `setupIndirmeleriniYaz`). Kod yine gösteriliyor
     (müşteri neyi satın alacağını görsün), yalnız ne olduğu doğru
     adlandırılıyor. Yetki bilinmiyorsa eski metin kalıyor. */
  const kapali = panelOzellikAcik('injector') === false && channel !== 'wordpress';
  if (sub) sub.textContent = (titles[channel] || 'Kurulum') + (kapali ? ': paketinde kapalı, önizleme' : ': kopyala & yapıştır');
  const block = card.querySelector('.codeblock');
  if (!block) return;
  block.innerHTML = '<button class="copybtn" type="button">Kopyala</button>'
    + '<pre style="margin:0;white-space:pre-wrap;word-break:break-word;font:inherit;color:inherit">'+esc(snippet)+'</pre>';
  const cb = block.querySelector('.copybtn');
  /* ⚠️ Buradaki mini kopyalayıcı KALDIRILDI: `writeText` promise döndürüyor,
     senkron catch reddetmeyi görmüyordu ve başarısız kopyalamada bile
     "Kopyalandı." basılıyordu. Doğru yardımcı dosyada zaten vardı
     (`copyText`: execCommand yedeği + tek toast). */
  if (cb) cb.onclick = function(){ copyText(snippet); };
  setupIndirmeleriniYaz(card, channel, tenant);
}


/* ═══════════ TABLO SÜTUN ADI DAMGALAYICISI SİLİNDİ (10-04) ═══════════
   ⚠️⚠️ `tabloEtiketleriniYaz` + `tabloEtiketGozlemcisiKur` BURADAYDI ve
      08-29'daki telefon KART düzeneğini besliyordu: CSS `attr()` yalnız
      `content` içinde çalıştığı için her hücreye `data-label` damgalanması
      şarttı. O düzenek M4 liste satırına (`.m-liste`) geçilince ulaşılamaz
      oldu (`.tblwrap` telefonda komple gizli) ve damgalayıcı ölü kaldı.
   ⚠️ SİLİNDİ, PARK EDİLMEDİ: gözlemci her bağlayıcı yazımında bütün
      tabloları tarıyordu; ölü bir düzeneği besleyen canlı bir gözlemci,
      hem boşa iş hem de "neden iki yerde tablo dönüşümü var" sorusu olurdu.
   ⚠️ Yerine geçen yardımcı `panel/05-genel-bakis.js` içinde
      (`tabloSatirlari` / `tabloyuSatirlaraCevir` / `tabloListeleriniKur`);
      o da aynı sebeple gözlemcili (satırları yedi ayrı bağlayıcı basıyor). */
