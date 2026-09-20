/* ═══════════ PANEL KAYNAĞI · PARÇA 2/9 · HESAP ve ÖDEME ═══════════
   Giriş/kayıt/2FA ekranları, profil, plan kartları, iyzico checkout, fatura alanları, CSP ihlal toplayıcı.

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
/* ——— HERO'DAN GELEN SİTE ADRESİ (`/register?url=...`) ———
   ⚠️⚠️ ZİYARETÇİNİN GİRDİĞİ TEK VERİ BUYDU VE KAYBOLUYORDU (2026-08-28 ölçümü).
      Landing hero'sundaki arama kutusu `/register?url=<girilen>` açıyor
      (`landing/src/components/sections/Hero.tsx` -> `window.location.href`),
      ama kayıt akışı yalnız `paket` parametresini okuyordu: sihirbazın "Web
      siteniz" alanı BOŞ geliyor ve kullanıcı adresini ikinci kez yazmak zorunda
      kalıyordu. Sayfanın ana dönüşüm yolunda toplanan tek bilgi buydu.
   ⚠️ DEĞER GÜVENİLMEZ, ADRES ÇUBUĞUNDAN GELİYOR. Üç kapı:
        1) uzunluk (200 karakter): alana roman yapıştırılmasın,
        2) `new URL` ile GERÇEKTEN ayrıştırılıyor ve yalnız http/https kabul
           ediliyor, yani `javascript:` gibi bir şema alana hiç girmiyor,
        3) ana adda en az bir nokta aranıyor: hero kutusuna marka adı da
           yazılabiliyor ("okami"), o durumda alan BOŞ bırakılıyor. Sebep
           sihirbazdaki alanın `type="url"` olması; geçersiz bir değeri
           doldurmak kullanıcıyı tarayıcı doğrulamasıyla çıkmaza sokardı.
   ⚠️ ŞEMASIZ YAZIM (`okami.com`) KABUL EDİLİYOR ve `https://` ekleniyor;
      hero kutusunun kendisi de şema istemiyor.
   ⚠️ HTML KAÇIŞI BURADA DEĞİL: değer `onboardingWizard.url`e yazılıyor ve
      ekrana `wizardField` -> `esc(value)` ile basılıyor. Buraya ikinci bir
      kaçış koyarsan `&amp;` taşıyan çift kaçışlı adresler çıkar. */
function kayitSitesiParametresi() {
  const ham = (routeParams().get('url') || '').trim();
  if (!ham || ham.length > 200) return '';
  const aday = /^[a-z][a-z0-9+.-]*:/i.test(ham) ? ham : `https://${ham}`;
  try {
    const u = new URL(aday);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return '';
    /* Nokta yoksa ana ad değil, marka adıdır (`localhost` da burada eleniyor). */
    if (!u.hostname.includes('.') || u.hostname.length < 4) return '';
    return u.href;
  } catch {
    return '';
  }
}

function renderAuth(mode = 'login') {
  if (mode === 'login') return renderLogin();
  if (mode === 'register') {
    /* ⚠️ Paketi ve adresi BURADA yakala: kayıt formu gönderilince URL değişiyor
       ve parametreler kayboluyor. Sihirbaz durumuna erken yaz. */
    return renderSignupOnboarding({
      paket: routeParams().get('paket') || '',
      url: kayitSitesiParametresi(),
    });
  }
  /* ⚠️⚠️ BURADAN AŞAĞISI ULAŞILAMAZ. `renderAuth` yalnız iki değerle
     çağrılıyor (`panel/09-yonlendirme.js` -> '/register' ve '/login') ve
     ikisi de yukarıda erken dönüyor. Aşağıdaki sekmeli giriş/kayıt formu
     (ve içindeki "Web siten" alanı) bugün HİÇ çizilmiyor.
     ⚠️ SİLİNMEDİ, çünkü `renderLogin` ve sihirbazın hesap adımı bu formun
        işaretlemesinden türedi ve karşılaştırma için duruyor. Ama BURAYI
        DÜZELTEREK bir hata gidermeye çalışma: kullanıcının gördüğü kayıt
        formu `panel/00-cekirdek.js` -> `accountStepContent()`, site alanı ise
        sihirbazın 1. adımı (`panel/01-sihirbaz.js`). */
  const isLogin = mode === 'login';
  chrome(false);
  forceLightSurface();
  view().innerHTML = `
    <div class="okami-auth">
      <!-- ⚠️⚠️ MARKA PANELİ KALDIRILDI (08-10, kullanıcı bildirdi).
           aside.auth-brand içinde kurt görseli, marka logosu, "%32 → %47"
           kutusu ve "TARA → DEPLOY → DOĞRULA" şeridi vardı ama BU
           SINIFLARIN HİÇBİRİNİN CSS'İ YOKTU (ölçüldü: .auth-brand, .b-wolf,
           .b-brand, .w-result, .wp-mantra, .b-loop → 0 kural). Sonuç: 818px
           genişliğindeki kurt doğal boyutunda basılıyor ve .okami-auth'ın
           dikey flex'inde formu ekranın çok altına itiyordu. 11 auth
           ekranının HEPSİ bozuktu.
           ⚠️ Geri getirmek istersen ÖNCE CSS'ini yaz — işaretlemeyi tek
              başına eklemek bu hatayı aynen geri getirir.
           ⚠️⚠️ BU YORUM TEMPLATE LITERAL İÇİNDE: ters tırnak KULLANMA,
              dizeyi kapatır. Tam bu hata yapıldı, node --check yakaladı. -->
      <main class="auth-form">
        
        <div class="fcard">
          <!-- ⚠️⚠️ AÇIK TEMA LOGOSUNU (logo-okami.svg) BASMA, light varyantı kullan:
               kelime markası koyu renk ve bu kabuk KOŞULSUZ KOYU (.okami-auth
               notuna bak), o yüzden "Okami" yazısı zemine karışıp kayboluyordu —
               kurt işareti görünüyor, yazı görünmüyordu. 08-10'da kullanıcı
               "şifremi unuttum" ekranında bildirdi; giriş ekranı zaten doğrusunu
               kullanıyordu, ikisi ayrışmıştı.
               ⚠️ BU YORUMA TERS TIRNAK KOYMA: blok bir şablon dizesinin içinde,
                  ters tırnak dizeyi kapatıp app.js'i bozuyor (iki kez yaşandı). -->
          <a class="f-brand" href="/" aria-label="Okami"><img class="f-logo" src="/img/logo-okami-light.svg" alt="Okami" width="79" height="30"></a>
          <div class="f-head"><h1>Çalışma alanını oluştur</h1><p>İlk teknik taraman ve AI görünürlük ölçümün için hesabını aç.</p></div>
          <form id="authForm">
            <div class="frow"><label class="fl">Ad Soyad</label><input class="input" name="name" required autocomplete="name" placeholder="Adınız Soyadınız"></div>
            <div class="frow"><label class="fl">Şirket / çalışma alanı</label><input class="input" name="workspaceName" required autocomplete="organization" placeholder="Acme Ajans"></div>
            <div class="frow"><label class="fl">E-posta</label><input class="input" name="email" type="email" required autocomplete="email" placeholder="ad@sirket.com"></div>
            <div class="frow"><label class="fl">Parola <span style="color:var(--sub);font-weight:400">(en az 8 karakter)</span></label>
              <div class="pw"><input class="input" name="password" type="password" required autocomplete="new-password" minlength="8" placeholder="Güçlü bir parola oluştur">
                <button type="button" class="pwtog" data-pw-toggle aria-label="Şifreyi göster"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7z"/><circle cx="12" cy="12" r="3"/></svg></button>
              </div>
            </div>
            <div class="frow"><label class="fl">Web siten</label><input class="input" name="website" type="text" inputmode="url" required autocomplete="url" placeholder="siteniz.com"></div>
            <div class="frow"><label class="fl">Sektör</label><input class="input" name="sector" required placeholder="ör. e-ticaret, hukuk, sağlık, emlak"></div>
            <div class="frow"><label class="fl">Telefon</label><input class="input" name="phone" type="tel" required autocomplete="tel" placeholder="05xx xxx xx xx"></div>
            <div class="frow"><label class="fl">Bizi nereden duydun?</label><select class="input" name="heardFrom" required><option value="">Seçin…</option><option>Google / arama</option><option>Sosyal medya</option><option>Tavsiye</option><option>Ajans / iş ortağı</option><option>Yapay zekâ asistanı</option><option>Diğer</option></select></div>
            <label style="display:flex;align-items:flex-start;gap:8px;font-size:12px;color:var(--sub);margin:4px 0 18px;line-height:1.45;cursor:pointer;"><input type="checkbox" name="consent" style="margin-top:2px;flex-shrink:0;accent-color:var(--accent);"> <span><a href="/sozlesme" target="_blank" class="flink">Kullanım Şartları</a>'nı okudum ve kabul ediyorum.</span></label>
            <button type="submit" class="btn btn-ink">Hesap oluştur</button>
          </form>
          <div class="vhint" style="text-align:left;">Giriş yapmadan önce e-posta adresini doğrulaman gerekir.</div>
          <div class="divider">hızlı kurulum</div>
          <div class="foot">Zaten hesabın var mı? <a href="/login">Giriş yap →</a></div>
        </div>
      </main>
    </div>`;
  bindThemeControls(view());

  view().querySelectorAll('.authtab').forEach((b) => b.onclick = () => renderAuth(b.dataset.mode));
  view().querySelectorAll('[data-pw-toggle]').forEach((btn) => {
    btn.onclick = () => {
      const inp = btn.parentElement.querySelector('input');
      if (!inp) return;
      const show = inp.type === 'password';
      inp.type = show ? 'text' : 'password';
      btn.setAttribute('aria-label', show ? 'Parolayı gizle' : 'Parolayı göster');
      btn.innerHTML = show
        ? '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20C5 20 1 12 1 12a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"/><line x1="1" y1="1" x2="23" y2="23"/></svg>'
        : '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M1 12s4-7 11-7 11 7 11 7-4 7-11 7-11-7-11-7z"/><circle cx="12" cy="12" r="3"/></svg>';
    };
  });
  $('#authForm').onsubmit = async (e) => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.target));
    const btn = e.target.querySelector('button[type=submit]');
    btn.disabled = true; btn.textContent = '…';
    try {
      if (isLogin) {
        const resp = await api('/api/auth/login', { method: 'POST', auth: false, body: { email: f.email, password: f.password } });
        if (resp.totpRequired) { render2faPrompt(f.email, f.password); return; }
        store.token = resp.token; store.refreshToken = resp.refreshToken; store.role = resp.role;
      } else {
        if (!f.consent) {
          toast('Devam etmek için KVKK Aydınlatma Metni ve Kullanım Şartları onayı gerekli.', 'error');
          btn.disabled = false; btn.textContent = 'Hesap oluştur';
          return;
        }
        const result = await api('/api/auth/register', { method: 'POST', auth: false, body: { email: f.email, password: f.password, workspaceName: f.workspaceName, name: f.name, website: f.website, sector: f.sector, phone: f.phone, heardFrom: f.heardFrom } });
        // register = onboarding: otomatik giriş (token döner) → ayrı "e-posta gönderildi"
        // ekranı yerine sihirbaza kesintisiz geç. Doğrulama e-postası yine gitti (nag panelde).
        store.token = result.token; store.refreshToken = result.refreshToken; store.role = result.role;
        toast('Hesabın hazır, kuruluma devam et.', 'ok');
        /* ⚠️⚠️ `paket` BURADA TAŞINMAK ZORUNDA (08-12'de eksikti ve ödeme
           adımını tamamen atlatıyordu). Akış şu: `/register?paket=<id>`
           açılırken paket okunuyor (bkz. `routeParams().get('paket')` ile
           çağrılan diğer `renderSignupOnboarding`), ama hesap oluşturulduktan
           SONRA sihirbaz yeniden kuruluyor ve burada paket geçilmeyince
           `paket: prefill.paket || ''` boş kalıyordu. Boş paket demek
           `odemeBekliyor = Boolean('')` yani FALSE demek: ücretli paket seçen
           kullanıcı ödeme adımını hiç görmeden kuruluma, oradan panele
           düşüyordu. Kullanıcı bunu "ödeme yapılmadan hesap açılıyor" diye
           bildirdi.
           ⚠️ URL'den okunuyor, `onboardingWizard`dan DEĞİL: bu satır çalışırken
              sihirbaz durumu yeniden kuruluyor, yani eski değer zaten gitmiş
              oluyor. Adres çubuğu ise kayıt boyunca değişmiyor. */
        renderSignupOnboarding({ url: f.website, sector: f.sector, paket: routeParams().get('paket') || '' });
        return;
      }
      navigate('/dashboard', { replace: true });
    } catch (err) {
      toast(err.message, 'error');
      // Doğrulanmamış e-postayla giriş denemesi (403) -> "yeniden gönder" ipucunu göster.
      if (isLogin && (err.status === 403 || err.code === 'EMAIL_NOT_VERIFIED')) {
        $('#loginVerifyHint')?.classList.remove('hidden');
      }
      btn.disabled = false; btn.textContent = isLogin ? 'Giriş yap' : 'Hesap oluştur';
    }
  };
  if (!isLogin) wireSectorAutofill();
}

// 2FA login 2. adımı: parola doğru ama 2FA açık → TOTP/yedek-kod iste, sonra tokenları al.
// email+password kapanışta (bellekte, TLS üstü) tutulur; sunucuya yeniden gönderilir.
// Kayıt formu: web sitesi girilince siteyi public uçtan inceleyip Sektör'ü otomatik doldur (yalnız boşsa).
function wireSectorAutofill() {
  const form = $('#authForm');
  if (!form) return;
  const web = form.querySelector('[name="website"]');
  const sec = form.querySelector('[name="sector"]');
  if (!web || !sec) return;
  /* POSTEL (2026-09-21): alan artik `type="url"` DEGIL. Tarayicinin kendi
     dogrulamasi "siteniz.com" girdisini reddedip anlamsiz bir balon
     gosteriyordu; kayit akisindaki en kritik alanda kisi neyin yanlis
     oldugunu anlamadan takiliyordu.
     Sema odak cikisinda tamamlaniyor ve kullanici DUZELTILMIS hali goruyor;
     sessizce arkada duzeltmek, bir dahaki sefere yine eksik yazmasina yol
     acar. `required` duruyor, yani bos gecilemiyor.
     UYARI `adresiTamamla` panel/00-cekirdek.js icinde, TEK KAYNAK. */
  web.addEventListener('blur', function(){
    const t = adresiTamamla(web.value);
    if (t && t !== web.value) web.value = t;
  });
  let lastUrl = '';
  let busy = false;
  const infer = async () => {
    const url = (web.value || '').trim();
    if (busy || !url || url === lastUrl || !url.includes('.')) return;
    lastUrl = url;
    if (sec.value.trim()) return;                 // kullanıcı zaten doldurduysa dokunma
    busy = true;
    const ph = sec.getAttribute('placeholder');
    sec.setAttribute('placeholder', 'Siteniz inceleniyor…');
    sec.style.opacity = '0.6';
    try {
      const r = await api('/api/auth/infer-site', { method: 'POST', auth: false, body: { url } });
      if (r && r.sector && !sec.value.trim()) sec.value = r.sector;
    } catch { /* sessizce geç — elle doldurulabilir */ }
    sec.style.opacity = '';
    sec.setAttribute('placeholder', ph);
    busy = false;
  };
  web.addEventListener('blur', infer);
}

/* ⚠️⚠️ `inputmode="numeric"` KALDIRILDI (2026-08-28). Bu tek alan İKİ şey
   kabul ediyor: 6 haneli TOTP kodu VE alfanümerik yedek kurtarma kodu
   (`maxlength="32"` ve hemen altındaki "yedek kurtarma kodu kullanacağım"
   kutusu bunun için). `inputmode="numeric"` mobilde SAYISAL klavye açıyordu,
   yani telefonunu kaybeden kullanıcı, yani bu alanın var olma sebebi olan
   kullanıcı, kodunu YAZAMIYORDU.
   ⚠️ Yedek kodlar 08-28'de 80 bite çıkarılırken tireli hâle de geldi
      (`7cd8f-b2229-...`), yani sorun büyüdü; ama eski 10 hex kodlar da harf
      içeriyordu, kusur o günden beri vardı.
   ⚠️ `autocomplete="one-time-code"` KALDI: iOS SMS/authenticator önerisi bu
      alanda hâlâ doğru. `autocapitalize`/`autocorrect`/`spellcheck` kapalı,
      yoksa mobil klavye kodun ilk harfini büyütüp düzeltmeye çalışıyor.
      (`consumeBackupCode` büyük harfi zaten normalleştiriyor, ama kullanıcıya
      yanlış görünen bir alan güven vermiyor.) */
function render2faPrompt(email, password) {
  authShell(`
      <div class="f-head"><h1>İki adımlı doğrulama</h1><p>Authenticator uygulamandaki 6 haneli kodu gir.</p></div>
      <form id="totpForm">
        <div class="frow"><input class="input" id="totpCode" autocapitalize="off" autocorrect="off" spellcheck="false" autocomplete="one-time-code" maxlength="32" placeholder="123456" style="text-align:center;letter-spacing:.3em;font-size:18px"></div>
        <label class="rem" style="font-size:12px"><input type="checkbox" id="useBackup"><span class="box"><svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"><path d="m5 12 5 5 9-11"/></svg></span> Telefonum yok, yedek kurtarma kodu kullanacağım</label>
        <button type="submit" class="btn btn-ink">Doğrula</button>
      </form>
      <div class="foot"><a href="/login" class="flink">← Girişe dön</a></div>
  `);
  bindThemeControls(view());
  $('#totpCode').focus();
  $('#totpForm').onsubmit = async (e) => {
    e.preventDefault();
    const code = $('#totpCode').value.trim();
    const useBackup = $('#useBackup').checked;
    if (!code) { toast('Kodu gir.', 'error'); return; }
    const btn = e.target.querySelector('button[type=submit]');
    btn.disabled = true; btn.textContent = '…';
    try {
      const body = { email, password, ...(useBackup ? { backupCode: code } : { totpToken: code }) };
      const resp = await api('/api/auth/login', { method: 'POST', auth: false, body });
      if (resp.totpRequired) { toast('2FA kodu gerekli.', 'error'); btn.disabled = false; btn.textContent = 'Doğrula'; return; }
      store.token = resp.token; store.refreshToken = resp.refreshToken; store.role = resp.role;
      navigate('/dashboard', { replace: true });
    } catch (err) {
      toast(err.message, 'error');
      btn.disabled = false; btn.textContent = 'Doğrula';
    }
  };
}

/**
 * Google akışının ikinci adımı — parola yolundaki ikizi `render2faPrompt`.
 *
 * ⚠️⚠️ AYRI FONKSİYON, ÇÜNKÜ TAŞIDIĞI KİMLİK FARKLI. `render2faPrompt`
 *    e-posta+parolayı yeniden gönderiyor; Google yolunda parola YOK (hatta
 *    hesabın parolası hiç olmayabilir). Onun yerine tek kullanımlık
 *    `dogrulamaBileti` gönderiliyor. İkisini tek fonksiyonda birleştirmek
 *    gövdeyi koşullu hâle getirir ve kimlik kodunda o koşul en pahalı hata
 *    kaynağı olurdu.
 * ⚠️ "Girişe dön" bağlantısı duruyor: bilet 5 dakikada düşüyor ve yanlış kod
 *    onu hemen tüketiyor, yani kullanıcının çıkışı olmalı.
 */
function googleIkiAsamaliSor(dogrulamaBileti) {
  authShell(`
      <div class="f-head"><h1>İki adımlı doğrulama</h1><p>Google hesabın doğrulandı. Şimdi authenticator uygulamandaki 6 haneli kodu gir.</p></div>
      <form id="totpForm">
        <div class="frow"><input class="input" id="totpCode" autocapitalize="off" autocorrect="off" spellcheck="false" autocomplete="one-time-code" maxlength="32" placeholder="123456" style="text-align:center;letter-spacing:.3em;font-size:18px"></div>
        <label class="rem" style="font-size:12px"><input type="checkbox" id="useBackup"><span class="box"><svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"><path d="m5 12 5 5 9-11"/></svg></span> Telefonum yok, yedek kurtarma kodu kullanacağım</label>
        <button type="submit" class="btn btn-ink">Doğrula</button>
      </form>
      <div class="foot"><a href="/login" class="flink">← Girişe dön</a></div>
  `);
  bindThemeControls(view());
  $('#totpCode').focus();
  $('#totpForm').onsubmit = async (e) => {
    e.preventDefault();
    const code = $('#totpCode').value.trim();
    const useBackup = $('#useBackup').checked;
    if (!code) { toast('Kodu gir.', 'error'); return; }
    const btn = e.target.querySelector('button[type=submit]');
    btn.disabled = true; btn.textContent = '…';
    try {
      const body = { dogrulamaBileti, ...(useBackup ? { backupCode: code } : { totpToken: code }) };
      const resp = await api('/api/auth/google/2fa', { method: 'POST', auth: false, body });
      googleOturumunuKur(resp);
      navigate(resp.yeni ? '/kurulum' : '/dashboard', { replace: true });
    } catch (err) {
      /* ⚠️ Bilet tek denemelik: yanlış kodda kullanıcı burada kalmasın, akışa
         baştan başlasın. Aksi hâlde ikinci deneme her zaman "süresi doldu"
         der ve arıza kullanıcıya sebepsiz görünürdü. */
      toast(err.message || 'Kod doğrulanamadı.', 'error');
      navigate('/login', { replace: true });
    }
  };
}

function renderEmailSent({ title, message, email, devLink = '', devLinkLabel = 'Bağlantıyı aç' } = {}) {
  authShell(`
    <div class="f-head"><h1>${esc(title || 'E-posta gönderildi')}</h1><p>${esc(message || 'İşlem bağlantısı e-posta adresinize gönderildi.')}</p></div>
    ${email ? `<div class="frow"><span class="input" style="display:block;opacity:.8">${esc(email)}</span></div>` : ''}
    ${devLink ? `<a href="${esc(devLink)}" class="btn btn-ink" style="text-align:center;margin-bottom:12px">${esc(devLinkLabel)}</a>` : ''}
    <div class="foot"><a href="/login" class="flink">← Girişe dön</a> · <a href="/forgot-password" class="flink">Şifre sıfırla</a></div>`);
}

function renderResendVerification() {
  authShell(`
    <div class="f-head"><h1>Doğrulama e-postasını yeniden gönder</h1><p>Hesabınız doğrulanmamışsa yeni doğrulama bağlantısı e-postanıza gönderilir.</p></div>
    <form id="resendVerificationForm">
      <div class="frow"><label class="fl">E-posta</label><input class="input" name="email" type="email" required placeholder="ad@sirket.com"></div>
      <button type="submit" class="btn btn-ink">Doğrulama e-postası gönder</button>
    </form>
    <div class="foot"><a href="/login" class="flink">← Girişe dön</a></div>`);

  $('#resendVerificationForm').onsubmit = async (e) => {
    e.preventDefault();
    const form = e.target;
    const email = new FormData(form).get('email');
    const btn = form.querySelector('button[type=submit]');
    btn.disabled = true;
    btn.textContent = 'Gönderiliyor…';
    try {
      const result = await api('/api/auth/resend-verification', {
        method: 'POST',
        auth: false,
        body: { email },
      });
      renderEmailSent({
        title: 'İstek alındı',
        message: result.message,
        email,
        devLink: result.verificationLink,
        devLinkLabel: 'Doğrulama bağlantısını aç',
      });
    } catch (err) {
      toast(err.message, 'error');
      btn.disabled = false;
      btn.textContent = 'Doğrulama e-postası gönder';
    }
  };
}

function renderForgotPassword() {
  authShell(`
    <div class="f-head"><h1>Şifremi unuttum</h1><p>Hesabınız kayıtlıysa sıfırlama bağlantısı e-postanıza gönderilir.</p></div>
    <form id="forgotForm">
      <div class="frow"><label class="fl">E-posta</label><input class="input" name="email" type="email" required placeholder="ad@sirket.com"></div>
      <button type="submit" class="btn btn-ink">Sıfırlama e-postası gönder</button>
    </form>
    <div class="foot"><a href="/login" class="flink">← Girişe dön</a></div>`);

  $('#forgotForm').onsubmit = async (e) => {
    e.preventDefault();
    const form = e.target;
    const email = new FormData(form).get('email');
    const btn = form.querySelector('button[type=submit]');
    btn.disabled = true;
    btn.textContent = 'Gönderiliyor…';
    try {
      const result = await api('/api/auth/forgot-password', {
        method: 'POST',
        auth: false,
        body: { email },
      });
      renderEmailSent({
        // Hesabın varlığını sızdırmamak için NÖTR kalır (gönderildi/gönderilmedi demez).
        title: 'İstek alındı',
        message: result.message || 'Bu e-posta kayıtlıysa şifre sıfırlama bağlantısı gönderilir.',
        email,
        devLink: result.resetLink,
        devLinkLabel: 'Sıfırlama bağlantısını aç',
      });
    } catch (err) {
      toast(err.message, 'error');
      btn.disabled = false;
      btn.textContent = 'Sıfırlama e-postası gönder';
    }
  };
}

function renderResetPassword() {
  const token = routeParams().get('token') || '';
  authShell(`
    <div class="f-head"><h1>Şifre sıfırla</h1><p>${token ? 'Yeni parolanızı belirleyin.' : 'Sıfırlama bağlantısı eksik veya hatalı.'}</p></div>
    ${token ? `<form id="resetForm">
      <div class="frow"><label class="fl">Yeni parola</label><input class="input" name="password" type="password" required minlength="8" placeholder="En az 8 karakter"></div>
      <div class="frow"><label class="fl">Yeni parola tekrar</label><input class="input" name="confirmPassword" type="password" required minlength="8" placeholder="Tekrar"></div>
      <button type="submit" class="btn btn-ink">Şifreyi güncelle</button>
    </form>` : ''}
    <div class="foot"><a href="/forgot-password" class="flink">Yeni bağlantı iste</a></div>`);

  const form = $('#resetForm');
  if (!form) return;
  form.onsubmit = async (e) => {
    e.preventDefault();
    const data = Object.fromEntries(new FormData(e.target));
    if (data.password !== data.confirmPassword) {
      toast('Parolalar eşleşmiyor.', 'error');
      return;
    }
    const btn = e.target.querySelector('button[type=submit]');
    btn.disabled = true;
    btn.textContent = 'Güncelleniyor…';
    try {
      await api('/api/auth/reset-password', {
        method: 'POST',
        auth: false,
        body: { token, password: data.password },
      });
      authShell(`
        <div class="f-head"><h1>Şifre sıfırlandı</h1><p>Yeni parolanızla giriş yapabilirsiniz.</p></div>
        <a href="/login" class="btn btn-ink" style="text-align:center">Giriş yap</a>`);
    } catch (err) {
      toast(err.message, 'error');
      btn.disabled = false;
      btn.textContent = 'Şifreyi güncelle';
    }
  };
}

async function renderVerifyEmail() {
  const token = routeParams().get('token') || '';
  if (!token) {
    authShell(`
      <div class="f-head"><h1>E-posta doğrulama</h1><p style="color:#d2493d">Doğrulama bağlantısı eksik veya hatalı.</p></div>
      <a href="/login" class="btn btn-ink" style="text-align:center">← Girişe dön</a>`);
    return;
  }

  authShell(`<div style="padding:24px 0;text-align:center">${spinner('E-posta doğrulanıyor…')}</div>`);
  try {
    await api('/api/auth/verify-email', {
      method: 'POST',
      auth: false,
      body: { token },
    });
    authShell(`
      <div class="f-head"><h1>E-posta doğrulandı ✓</h1><p>Hesabınız doğrulandı. Panelde oturum açabilirsiniz.</p></div>
      <a href="/login" class="btn btn-ink" style="text-align:center">Giriş yap</a>`);
  } catch (err) {
    /* ⚠️⚠️ İKİNCİ TIKLAMA "BAŞARISIZLIK" DEĞİL. Kurumsal e-posta tarayıcıları
       (Outlook Safe Links, antivirüs) linkleri kendiliğinden AÇIYOR; token tek
       kullanımlık olduğu için kullanıcının kendi tıkladığı ikinci istek
       "Token daha önce kullanılmış." diyordu ve ekranda tek çıkış "← Girişe
       dön"dü. Yani e-postası ASLINDA doğrulanmış kullanıcı kırmızı bir
       "Doğrulama başarısız" görüyordu.
       ⚠️ Mesaj metni sözleşme: `services/authTokens.js` "Token daha önce
          kullanılmış." / "Token süresi dolmuş." döndürüyor. Metin değişirse
          buradaki ayrıştırma da güncellenmeli (kod alanı yok, o yüzden
          metne bakıyoruz).
       ⚠️⚠️ İKİNCİ METİN DE AYNI OLAY (08-14, üçüncü tur): `authTokens.js`
          "Token artık geçerli değil." de dönebiliyor. Bu, aynı token'ın YARIŞ
          hâli: `updateMany` count 0, yani iki istek aynı anda tüketmeye
          çalışmış. Outlook Safe Links taraması ile kullanıcının tıklaması
          eşzamanlı olursa tam bu mesaj geliyordu ve kullanıcı kırmızı
          "Doğrulama tamamlanamadı" ekranına düşüyordu. Desende ikisi de var.
       ⚠️ Her koşulda /resend-verification çıkışı var: süresi dolan token'ın
          tek çözümü yeni bağlantı ve kullanıcı onu göremiyordu. */
    const mesaj = String((err && err.message) || '');
    const zatenKullanildi = /daha önce kullan|artık geçerli değil/i.test(mesaj);
    authShell(zatenKullanildi
      ? `<div class="f-head"><h1>Bu bağlantı zaten kullanılmış</h1><p>Adresin büyük olasılıkla doğrulandı: doğrulama bağlantısı tek kullanımlıktır ve e-posta tarayıcıları bazen bağlantıyı kendiliğinden açar. Giriş yapıp devam edebilirsin.</p></div>
      <a href="/login" class="btn btn-ink" style="text-align:center">Giriş yap</a>
      <div class="foot">Hâlâ doğrulanmadı uyarısı görüyorsan <a href="/resend-verification" class="flink">yeni bağlantı iste</a>.</div>`
      : `<div class="f-head"><h1>Doğrulama tamamlanamadı</h1><p style="color:#d2493d">${esc(mesaj)}</p></div>
      <a href="/resend-verification" class="btn btn-ink" style="text-align:center">Yeni doğrulama bağlantısı gönder</a>
      <div class="foot"><a href="/login" class="flink">← Girişe dön</a></div>`);
  }
}

// ───────────────────────── Görünüm: Davet kabul ─────────────────────────
async function renderAcceptInvite() {
  chrome(false);
  forceLightSurface();
  const token = routeParams().get('token') || '';
  view().innerHTML = `<div class="max-w-md mx-auto mt-16 glass rounded-2xl p-6">
    <h1 class="h1">Ekip davetini kabul et</h1>
    <p class="text-sm text-gray-400 mt-2">${token ? 'Hesabınızı oluşturun; bu ekibe katılacaksınız.' : 'Davet bağlantısı eksik veya hatalı.'}</p>
    ${token ? `<form id="acceptInviteForm" class="space-y-3 mt-4">
      <input name="email" type="email" required placeholder="E-posta" class="w-full bg-black/30 border border-white/10 rounded-lg px-3 py-2 text-sm focus:border-cyan-400 outline-none">
      <input name="password" type="password" required minlength="8" placeholder="Parola (en az 8 karakter)" class="w-full bg-black/30 border border-white/10 rounded-lg px-3 py-2 text-sm focus:border-cyan-400 outline-none">
      <button class="dbtn dbtn-solid dbtn-sm text-sm w-full">Katıl</button>
    </form>` : '<a href="/login" class="text-cyan-400 hover:underline text-sm">Girişe dön</a>'}
  </div>`;
  const form = $('#acceptInviteForm');
  if (form) form.onsubmit = async (e) => {
    e.preventDefault();
    const fd = new FormData(form);
    const btn = form.querySelector('button'); btn.disabled = true; btn.textContent = 'Katılınıyor…';
    try {
      const r = await api('/api/auth/accept-invite', { method: 'POST', auth: false, body: { token, email: fd.get('email'), password: fd.get('password') } });
      store.token = r.token; store.refreshToken = r.refreshToken; store.role = r.role;
      toast('Ekibe katıldınız.', 'ok');
      navigate('/dashboard', { replace: true });
    } catch (err) { toast(err.message, 'error'); btn.disabled = false; btn.textContent = 'Katıl'; }
  };
}

/* ——— KADEME ADLARININ TÜRKÇE KARŞILIĞI ———
   ⚠️⚠️ PRISMA ENUM'U DEĞİŞMEDİ VE DEĞİŞMEMELİ. `Plan` enum'u (FREE/PRO/
      AGENCY) veritabanında, middleware'de ve API sözleşmesinde kullanılıyor;
      yeniden adlandırmak migration + tüm çağrı yerlerinin değişmesi demek ve
      hiçbir kullanıcı faydası yok. Değişen YALNIZ ekranda görünen etiket.
   ⚠️⚠️ FREE ETİKETİ "Deneme" İDİ, "Test et" OLDU (2026-08-28). Bu satırın
      üstündeki not "landing'deki ücretsiz kartla birebir aynı" diyordu ve
      ARTIK DEĞİLDİ: landing kartının adı iki kez değişmiş ("Ücretsiz" ->
      "Deneme" -> "Test et", `landing/src/lib/paketler.ts` -> `PAKETLER[0].ad`),
      panel ve `llms.txt` ikinci adımda kalmıştı. Üçü eşitlendi ve nöbetçiye
      bağlandı: `test/landing-yeniden-adlandirma.test.js`.
   ⚠️ Ad yine değişirse landing kartı, `Pricing.tsx` -> `SUTUNLAR[0]`,
      `public/llms.txt`, `public/llms-full.txt` ve BURASI birlikte değişmeli.
   ⚠️ Ekrana `plan` değişkenini DOĞRUDAN basma; hep `planAdi()` üzerinden geç. */
const PLAN_ADI = { FREE: 'Test et', PRO: 'Profesyonel', AGENCY: 'Ajans' };
const planAdi = (plan) => PLAN_ADI[plan] || plan || '—';

function tryPrice(value, currency = 'TRY') {
  const amount = Number(value || 0);
  try {
    return new Intl.NumberFormat('tr-TR', { style: 'currency', currency }).format(amount);
  } catch {
    return `${amount.toFixed(2)} ${currency}`;
  }
}

/* ⚠️⚠️ AŞAĞIDAKİ `abonelikIptalBlogu` BİLEREK BIRAKILDI (08-19 ölü kod turu).
   Ölçüm: tek çağıranı `renderBilling`di ve o ekran `route()`tan hiç
   çağrılmıyordu, yani blok bugün HİÇBİR yerde çizilmiyor. Buna rağmen
   silinmedi, iki sebeple:
     1. 08-18'de yayına alınan "aboneliği iptal et" özelliğinin PANEL
        tarafındaki tek uygulaması bu. Silmek, geri bağlanacak yüzeyi de yok
        ederdi; sunucu ucu (`POST /api/v1/billing/subscription/cancel`) canlı.
     2. `test/abonelik-iptali.test.js` bu fonksiyonu kaynaktan okuyup GERÇEKTEN
        çalıştırıyor (FREE'de çizilmiyor, tek çekimde çizilmiyor kuralları
        orada ölçülüyor). Bu tur o dosyanın kapsamı dışındaydı.
   ⚠️ 08-19'DA BAĞLANDI: `bindBilling` (panel/07-admin.js) bu bloğu canlı
      Faturalandırma ekranına çiziyor ve düğmeyi `POST /api/v1/billing/
      subscription/cancel` ucuna bağlıyor. Fonksiyon burada duruyor çünkü
      şablon üreticisi; bağlayan taraf orada. */

/* ——— ABONELİK İPTALİ (08-18, kullanıcı isteği) ———
   ⚠️⚠️ KOŞUL PLANA DEĞİL ABONELİK SATIRINA BAKIYOR ve bu ikisi aynı şey değil:
      · FREE kullanıcının abonelik satırı YOK → blok hiç çizilmiyor. Kullanıcı
        "freede gözükmesin" dedi; kural bunu kendiliğinden sağlıyor, ayrıca
        plan kontrolü koymaya gerek yok.
      · TEK ÇEKİMLE ödeyen müşterinin de abonelik satırı yok ve bu DOĞRU: tek
        çekim yinelenmediği için iptal edilecek bir şey de yok. Planı
        `planPaidUntil` dolunca kendiliğinden bitiyor. Buraya "plan FREE değilse
        göster" yazsaydık o müşteriye iptal edilemeyecek bir düğme gösterirdik.
   ⚠️ İptal edilmiş abonelikte düğme yerine BİLGİ satırı basılıyor: müşteri
      "iptal ettim mi?" sorusunu panelde cevaplayabilmeli. */
function abonelikIptalBlogu(subscription) {
  if (!subscription) return '';
  const durum = String(subscription.status || '').toUpperCase();
  const iptalEdilebilir = ['ACTIVE', 'PENDING', 'UNPAID'].includes(durum);

  if (!iptalEdilebilir) {
    /* Terminal durum: iptal edilmiş ya da süresi dolmuş. */
    if (!subscription.canceledAt) return '';
    const bitis = subscription.endAt ? dateTR(subscription.endAt) : null;
    return `
    <section class="mb-7">
      <div class="card">
        <div class="card-h"><div>
          <div class="t">Abonelik iptal edildi</div>
          <div class="s">${bitis
            ? `Ödediğiniz dönem ${esc(bitis)} tarihinde bitiyor; o güne kadar tüm özellikler açık kalır.`
            : 'Ödediğiniz dönemin sonuna kadar tüm özellikler açık kalır.'}</div>
        </div></div>
      </div>
    </section>`;
  }

  const bitis = subscription.endAt ? dateTR(subscription.endAt) : null;
  return `
    <section class="mb-7">
      <div class="card">
        <div class="card-h"><div>
          <div class="t">Aboneliği iptal et</div>
          <div class="s">Yenileme durur, ödediğiniz dönemi sonuna kadar kullanmaya devam edersiniz.</div>
        </div></div>
        <div class="tiny" style="margin:6px 0 12px">
          ${bitis
            ? `Mevcut dönem <b>${esc(bitis)}</b> tarihinde bitiyor. O tarihe kadar hiçbir özelliğiniz kapanmaz; sonrasında hesabınız ücretsiz plana döner.`
            : 'Ödediğiniz dönem bitene kadar hiçbir özelliğiniz kapanmaz; sonrasında hesabınız ücretsiz plana döner.'}
          İstediğiniz zaman yeniden abone olabilirsiniz.
        </div>
        <button type="button" id="abonelikIptalBtn" class="btn btn-danger">Aboneliği iptal et</button>
      </div>
    </section>`;
}

/* ⚠️⚠️ PANEL İÇİ GÖMÜLÜ İYZİCO CHECKOUT'U 08-19'DA SİLİNDİ (ölü kod turu).
   Silinen zincir: `mountCheckoutForm` -> `kartFormuGozcusu` -> `kartModunaGec`,
   `sandboxSeridiniGizle`, `odemePaketiniSakla`, `odemeHatasiGoster`,
   `eskiGomuluCheckout`, `CSP_NONCE` ve CSP ihlal toplayıcısı. Hepsinin tek
   girişi `eskiGomuluCheckout`tu ve onu çağıran kalmamıştı: `startCheckout`
   artık `window.location.href = '/odeme'` diyor, kart formunu o AYRI sayfa
   kuruyor (`public/odeme.js`).
   ⚠️ `ODEME_ANAHTARI` + `saklananOdemePaketi` DURUYOR ve durmak ZORUNDA:
      anahtarı artık `public/odeme.js` yazıyor (`PAKET_ANAHTARI`, aynı dize),
      panel ise `route()` içinde okuyup kullanıcıyı ödeme adımına geri koyuyor.
      Yazan taraf başka sayfada diye "kimse yazmıyor" sanma. */

/* ⚠️⚠️ SİHİRBAZ DURUMUNU YENİLEMEYE DAYANIKLI KIL.
   `onboardingWizard` bellekte duruyor; aşağıdaki `location.reload()` onu
   siliyor ve geriye yalnız token kalıyor, yani `route()` kullanıcıyı PANELE
   atıyor. Kullanıcı bunu "ödemeye geç diyince oluşmamış hesabın panel kısmına
   atıyor" diye bildirdi (08-12).
   Çözüm: yenilemeden önce paketi sessionStorage'a yaz, sihirbaz yeniden
   kurulurken oradan oku. sessionStorage bilerek (sekme ömrü kadar yaşıyor,
   localStorage gibi aylarca kalıp bir dahaki kayıtta yanlış paket önermiyor). */
const ODEME_ANAHTARI = 'okami:odeme-paketi';

function saklananOdemePaketi() {
  try {
    const v = sessionStorage.getItem(ODEME_ANAHTARI);
    if (v) sessionStorage.removeItem(ODEME_ANAHTARI); // tek kullanımlık
    return v || '';
  } catch { return ''; }
}

/* ——— FATURA ALANLARI — TEK KAYNAK ———
   ⚠️⚠️ İKİ YERDE KULLANILIYOR: faturalandırma ekranı ve onboarding'in ödeme
      adımı. Kopyalama — `startCheckout` bu alan adlarını (`contactName`,
      `identityNumber`, `gsmNumber`, `address`, `city`, `country`, `zipCode`)
      birebir okuyor; ikinci bir kopyada bir alan adı kayarsa checkout
      sessizce eksik profille başlar.
   ⚠️ Cayma onayı kutusu da BURADA — hukuki dayanak, gerekçesi içinde yazılı. */
/* ——— ALAN ADLARI TEK LİSTE ———
   ⚠️⚠️ ÜÇ SÜRÜM VAR (panel Tailwind'i, sihirbaz CSS'i, Faturalandırma ekranı) ve
      üçü de bu adları kullanmak ZORUNDA. `startCheckout` FormData'dan tam bu
      anahtarlarla okuyor; bir sürümde ad kayarsa checkout SESSİZCE eksik
      profille başlar ve iyzico tarafında anlamsız bir hatayla düşer.
      Liste tek yerde tutuluyor ki okuyan ile yazan ayrışmasın. */
const FATURA_ALAN_ADLARI = ['contactName', 'identityNumber', 'gsmNumber', 'address', 'city', 'country', 'zipCode'];

/* ─── BİÇİM SÖZLEŞMESİ: SUNUCUNUN İSTEDİĞİ NEYSE ALAN DA ONU İSTESİN ───
   ⚠️⚠️ ÖLÇÜLEN ÇIKMAZ (08-14 denetimi): `gsmNumber` alanında hiç `pattern`
      YOKTU. `formGecerliMi` yalnız `checkValidity()`ye bakıyor ve `type="tel"`
      tarayıcıda BİÇİM doğrulaması getirmiyor; `required` sağlandığı için
      Türkiye'de standart yazım olan `05551112233` istemciden geçiyordu. Sunucu
      (`services/payments/billingProfile.js`) E.164 istediği için 400 dönüyor,
      ödeme sayfasındaki "Tekrar dene" ise AYNI profili yeniden gönderdiğinden
      matematiksel olarak asla başarılı olamıyordu. Aynı döngüyü tek kelimelik
      ad ("Ahmet") "ad ve soyad gerekli" ile üretiyordu.
      Asimetri de buradaydı: `identityNumber` alanı desenini taşıyordu, telefon
      ile ad taşımıyordu.
   ⚠️ Desenler `services/payments/billingProfile.js` ile BİREBİR: telefon
      `^\+[1-9]\d{9,14}$`, ad ise en az iki parça (`split(' ').length < 2`).
      Sunucu deseni değişirse burası da değişmeli; nöbetçi test ikisini
      karşılaştırıyor (test/panel-olu-kontroller.test.js).
   ⚠️ Adda baştaki/sondaki boşluğa izin var: iki taraf da trim ediyor, kullanıcı
      sondaki boşluk yüzünden kırmızı satır görmesin. */
const FATURA_TEL_DESENI = '0[0-9]{10}|\\+[1-9][0-9]{9,14}';
const FATURA_AD_DESENI = '\\s*\\S+(\\s+\\S+)+\\s*';
const FATURA_TEL_BASLIK = 'Türk numarasını 0 ile yaz: 05551112233. Yurt dışı numarasını ülke koduyla yaz: +447911123456.';
const FATURA_AD_BASLIK = 'Ad ve soyadını birlikte yaz; fatura için ikisi de gerekli.';
const FATURA_TEL_IPUCU = 'Biçim: 05551112233 · yurt dışı numarası için ülke kodu yaz';

/* Türkiye alan kodları (sabit hat) + KKTC 392. Mobil ayrı ele alınıyor (5XX),
   kurumsal/ücretsiz/ödemeli üç ön ek de listede (0850 · 0800 · 0900).
   ⚠️⚠️ LİSTE ŞART, "üç hane + yedi hane" YETMİYORDU (08-14 denetim ölçümü):
      ABD'nin 10 haneli ulusal yazımı (2025550123) o gevşek desene uyuyor ve
      +90 eklenince GERÇEKTEN var olabilecek bir Türk numarasına dönüşüyordu.
      Sunucu da onu kabul ediyordu, yani fatura ve 3-D Secure SMS'i yanlış
      kişiye gidebilirdi. 202 burada yok, dolayısıyla numaraya dokunulmuyor.
   ⚠️ Liste ULUSAL PLANIN kendisi, kapsamlı olması gerekiyor; bir kod eksikse o
      numaranın sahibi telefonunu +90'lı yazmak zorunda kalır (kırmızı satır
      biçimi söylüyor, çıkmaz sokak değil). */
const TR_ALAN_KODLARI = new Set(('212 216 222 224 226 228 232 236 242 246 248 252 256 258 262 264 266 272 274 276 282 284 286 288 '
  + '312 318 322 324 326 328 332 338 342 344 346 348 352 354 356 358 362 364 366 368 370 372 374 376 378 380 382 384 386 388 392 '
  + '412 414 416 422 424 426 428 432 434 436 438 442 446 452 454 456 458 462 464 466 472 474 476 478 482 484 486 488 '
  + '800 850 900').split(' '));

/** Ülke kodu OLMADAN yazılmış 10 hane gerçekten bir TR abone numarası mı? */
function trAboneNumarasiMi(s) {
  if (!/^[0-9]{10}$/.test(s)) return false;
  if (s[0] === '5') return true;                 // mobil: tüm operatörler 5XX
  return TR_ALAN_KODLARI.has(s.slice(0, 3));
}

/**
 * Telefonu Türkiye'de yazıldığı gibi kabul edip E.164'e çevirir.
 *
 * ⚠️⚠️ SADECE REDDETMEK YETMEZ, ÇEVİRİYORUZ. "Ülke kodu ekle" demek teknik
 *    olarak doğru ama Türkiye'de kimse telefonunu öyle yazmıyor; ölçülen
 *    davranış `0555 111 22 33`. Alan odaktan çıkınca değer dönüşüyor, yani
 *    kullanıcı GÖNDERİLECEK hâli ekranda görüyor (sessiz dönüşüm yok) ve
 *    alanın altında beklenen biçim yazıyor.
 * ⚠️⚠️ +90 YALNIZ TR ABONE DESENİNE UYUYORSA DÜŞÜYOR, ve bu bir DÜZELTME:
 *    eski sürümün yorumu "bilinmeyen biçime dokunmuyoruz" diyordu ama ölçüm
 *    aksini gösterdi. `07911 123456` (UK), `0170 1234567` (DE) ve `2025550123`
 *    (US) üçü de +90 alıp sunucudan GEÇİYORDU. Artık ülke kodu tanımadığımız
 *    bir ulusal yazıma dokunulmuyor; `pattern` reddediyor ve kullanıcı
 *    numarasını ülke koduyla yazıyor. Yanlış tarafa düşmenin bedeli asimetrik:
 *    reddedilen numara düzeltilir, sessizce değiştirilen numara fark edilmez.
 * ⚠️ `+` ile başlayan değere HİÇ dokunulmuyor: kullanıcı ülke kodunu kendisi
 *    yazmışsa doğrusunu o biliyor (yabancı numaralar bu yoldan geçiyor).
 * ⚠️ Sunucu yalnız `[\s()-]` siliyor; nokta/eğik çizgiyi de burada temizliyoruz
 *    ki alanda kalan değer ile gönderilen değer aynı olsun.
 */
function telefonNormalize(ham) {
  let s = String(ham == null ? '' : ham).trim().replace(/[\s()./-]/g, '');
  if (!s) return '';
  if (s.startsWith('00')) s = '+' + s.slice(2);                                          // 0090555… → +90555…
  if (s.startsWith('+90') && trAboneNumarasiMi(s.slice(3))) return '0' + s.slice(3);     // +90555… → 0555…
  if (s.startsWith('+')) return s;                                                       // yurt dışı: DOKUNMA
  if (s.length === 12 && s.startsWith('90') && trAboneNumarasiMi(s.slice(2))) return '0' + s.slice(2);
  if (s.length === 11 && s[0] === '0' && trAboneNumarasiMi(s.slice(1))) return s;        // zaten doğru biçim
  if (trAboneNumarasiMi(s)) return '0' + s;                                              // 5551112233 → 0555…
  return s;                                                                              // tanınmadı: desen reddedecek
}

/**
 * Alan kodu kuralını istemcide de uygular (`pattern` bunu ifade edemiyor).
 *
 * ⚠️⚠️ `pattern` YETMEZ, ÇÜNKÜ SADECE ŞEKLE BAKIYOR. `0[0-9]{10}` desenine
 *    Almanya'nın `01701234567` yazımı da uyuyor; sunucu alan kodu listesine
 *    bakıp reddediyor ve kullanıcı 400 görüyor. Ödeme ekranındaki "Tekrar dene"
 *    AYNI profili gönderdiği için o hata kırılmaz bir döngüye dönüşür (08-14'te
 *    tam bu ölçüldü). Kural burada da koşuyor ki kullanıcı formu gönderMEDEN
 *    kırmızı satırı görsün ve düzeltebilsin.
 * ⚠️ `+` ile başlayan değere karışmıyoruz: ülke kodunu kullanıcı yazmışsa
 *    doğrusunu o biliyor, şekli `pattern` zaten kolluyor.
 */
function telefonKuraliniUygula(el) {
  if (!el || el.name !== 'gsmNumber' || typeof el.setCustomValidity !== 'function') return;
  const v = String(el.value || '');
  if (!v || v.charAt(0) === '+') { el.setCustomValidity(''); return; }
  const gecerli = v.length === 11 && v.charAt(0) === '0' && trAboneNumarasiMi(v.slice(1));
  el.setCustomValidity(gecerli ? '' : FATURA_TEL_BASLIK);
}

/* ——— FATURA ALANLARI, SİHİRBAZ SÜRÜMÜ ———
   ⚠️⚠️ AYRI SÜRÜM ŞART, `faturaAlanlari()` BURADA KULLANILAMAZ. O sürüm
      panelin Tailwind sınıflarını taşıyor (`bg-black/30 border-white/10`);
      sihirbaz ise kendi CSS'iyle çiziliyor (`.frow` / `.fl` / `.input`).
      İkisi karışınca alanlar açık gri kutulara dönüşüyor ve yazı
      okunmuyordu — kullanıcı bunu ekran görüntüsüyle bildirdi.
   ⚠️⚠️ ALAN ADLARI İKİ SÜRÜMDE DE BİREBİR AYNI OLMAK ZORUNDA:
      contactName · identityNumber · gsmNumber · address · city · country ·
      zipCode · caymaOnayi. `startCheckout` bunları isimle okuyor; birinde
      ad kayarsa checkout sessizce eksik profille başlar.
   ⚠️ Cayma onayı kutusu burada da VAR — hukuki dayanak, gerekçesi
      `faturaAlanlari()` içinde yazılı. Kaldırma. */
function faturaAlanlariSihirbaz() {
  const alan = (label, name, ek = '', ipucu = '') =>
    `<div class="frow"><label class="fl">${esc(label)}</label>` +
    `<input class="input" name="${esc(name)}" required ${ek}>` +
    (ipucu ? `<div class="hint">${esc(ipucu)}</div>` : '') + `</div>`;
  /* Hesap adımından gelen değerle dolu alan. Kilitli DEĞİL, yalnız dolu:
     fatura adı hesap adından farklı olabilir. Rozet nereden geldiğini söylüyor. */
  const dolu = (label, name, value, ek = '', ipucu = '') =>
    `<div class="frow"><label class="fl">${esc(label)}` +
    (value ? ` <span class="fl-src">hesabından</span>` : '') +
    `</label><input class="input" name="${esc(name)}" required value="${esc(value)}" ${ek}>` +
    (ipucu ? `<div class="hint">${esc(ipucu)}</div>` : '') + `</div>`;
  return `
    <div class="frow two">
      <div>${dolu('Ad soyad', 'contactName', onboardingWizard.hesapAdi, `pattern="${FATURA_AD_DESENI}" title="${FATURA_AD_BASLIK}" autocomplete="name"`)}</div>
      <div>${alan('TCKN / VKN', 'identityNumber', 'inputmode="numeric" pattern="[0-9]{10,11}"')}</div>
    </div>
    <div class="frow two">
      <!-- Hesap adiminda girilen telefon ham geliyor (kayit formunda bicim
           zorunlulugu yok); E.164'e cevrilmeden basilirsa alan kendi deseniyle
           celisir ve kullanici hic dokunmadigi bir alanda kirmizi satir gorur.
           UYARI: bu yoruma TERS TIRNAK koyma, sablon dizesi erken kapanir. -->
      <div>${dolu('Telefon', 'gsmNumber', telefonNormalize(onboardingWizard.hesapTelefonu), `type="tel" pattern="${FATURA_TEL_DESENI}" title="${FATURA_TEL_BASLIK}" placeholder="05551112233" autocomplete="tel"`, FATURA_TEL_IPUCU)}</div>
      <div>${alan('Posta kodu', 'zipCode', 'autocomplete="postal-code"')}</div>
    </div>
    ${alan('Fatura adresi', 'address', 'autocomplete="street-address"')}
    <div class="frow two">
      <div>${alan('Şehir', 'city', 'autocomplete="address-level2"')}</div>
      <div><div class="frow"><label class="fl">Ülke</label><input class="input" name="country" required value="Turkey" autocomplete="country-name"></div></div>
    </div>
    <!-- UYARI: BURADAKI BAGLANTIYI 44px'E BUYUTME (08-29 karari). Dokunma
         hedefi taramasi bu baglantiyi 137x17 olctu ve kilavuzun altinda
         gorunuyor, ama WCAG 2.5.5'in ACIK bir istisnasi var: "hedef bir
         cumlenin ya da metin blogunun icindeyse". Bu tam olarak o durum.
         Buyutmek AKTIF ZARAR verirdi: baglanti bir etiketin (label) icinde ve
         etikete yapilan her dokunus onay kutusunu degistiriyor. Gorunmez bir
         before katmaniyla 44px'e tasimak, ustteki ve alttaki satirlara yapilan
         dokunuslari da baglantiya kaptirir; kullanici kutuyu isaretlemek
         isterken iade sayfasina gider.
         UYARI: bu yoruma TERS TIRNAK koyma (sablon dizesi icinde). -->
    <label style="display:flex;align-items:flex-start;gap:8px;font-size:12px;color:var(--sub);margin:10px 0 0;line-height:1.5">
      <input name="caymaOnayi" type="checkbox" required style="margin-top:3px;flex-shrink:0">
      <span>Hizmetin <b>hemen başlamasını</b> istiyorum ve bu nedenle cayma hakkımın
      sona ereceğini kabul ediyorum. <a href="/iade" target="_blank" style="text-decoration:underline">İptal ve İade Koşulları</a>'nı okudum.</span>
    </label>`;
}

/* ——— FATURA ALANLARI, PANEL SÜRÜMÜ (Faturalandırma ekranı) ———
   ⚠️⚠️ NEDEN ÜÇÜNCÜ BİR SÜRÜM: `faturaAlanlari()` panelin ESKİ Tailwind
      kabuğunun sınıflarını taşıyor (`bg-black/30 border-white/10 text-white`),
      `faturaAlanlariSihirbaz()` ise sihirbazın kendi CSS'ini (`.frow`/`.fl`).
      Yeni panelin form dili ayrı: `.set-field` + `<label for>` + `.input`.
      Birini diğerinin yerine koymak alanları okunmayan kutulara çeviriyor
      (sihirbazda bir kez yaşandı, kullanıcı ekran görüntüsüyle bildirdi).
   ⚠️⚠️ ALAN ADLARI `FATURA_ALAN_ADLARI` ile birebir; gerekçe orada.
   ⚠️ `for`/`id` çifti ŞART: panelde etiketlerin hiçbiri programatik değildi,
      ekran okuyucu alanları adsız okuyordu. Aynı çift `alanHataMetni`nin
      "hangi alan" cümlesini de düzeltiyor (`.set-field` kabı artık tanınıyor).
   ⚠️ Cayma onayı kutusu burada da VAR; hukuki dayanak, gerekçesi
      `faturaAlanlari()` içinde yazılı. Kaldırma. */
function faturaAlanlariPanel() {
  const alan = (label, name, ek = '', ipucu = '') =>
    `<div class="set-field"><label for="fp-${esc(name)}">${esc(label)}</label>`
    + `<input class="input" id="fp-${esc(name)}" name="${esc(name)}" required ${ek}>`
    + (ipucu ? `<div class="set-hint">${esc(ipucu)}</div>` : '') + `</div>`;
  return `
    <div class="set-row">
      ${alan('Ad soyad', 'contactName', `pattern="${FATURA_AD_DESENI}" title="${FATURA_AD_BASLIK}" autocomplete="name"`)}
      ${alan('TCKN / VKN', 'identityNumber', 'inputmode="numeric" pattern="[0-9]{10,11}" autocomplete="off"')}
    </div>
    <div class="set-row">
      ${alan('Telefon', 'gsmNumber', `type="tel" pattern="${FATURA_TEL_DESENI}" title="${FATURA_TEL_BASLIK}" placeholder="05551112233" autocomplete="tel"`, FATURA_TEL_IPUCU)}
      ${alan('Posta kodu', 'zipCode', 'autocomplete="postal-code"')}
    </div>
    ${alan('Fatura adresi', 'address', 'autocomplete="street-address"')}
    <div class="set-row">
      ${alan('Şehir', 'city', 'autocomplete="address-level2"')}
      <div class="set-field"><label for="fp-country">Ülke</label><input class="input" id="fp-country" name="country" required value="Turkey" autocomplete="country-name"></div>
    </div>
    <label style="display:flex;align-items:flex-start;gap:9px;font-size:12px;color:var(--sub);margin:2px 0 0;line-height:1.55">
      <input name="caymaOnayi" type="checkbox" required style="margin-top:3px;flex-shrink:0">
      <span>Hizmetin <b style="color:var(--ink)">hemen başlamasını</b> istiyorum ve bu nedenle cayma hakkımın
      sona ereceğini kabul ediyorum. <a href="/iade" target="_blank" rel="noopener" style="color:var(--accent);text-decoration:underline">İptal ve İade Koşulları</a>'nı okudum.</span>
    </label>`;
}

/* ——— CHECKOUT ARTIK BAĞIMSIZ `/odeme` SAYFASINDA ———
   ⚠️⚠️ NEDEN TAŞINDI (08-13, üç çakışma ölçüldükten sonra): iyzico'nun kart
      formu IFRAME DEĞİL, bizim DOM'umuza çiziliyor. Panelin içinde çizilince
      panel CSS'i onun markup'ına düşüyor ve art arda üç ayrı arıza çıktı:
        1. boş `#iyzipay-checkout-form` kendi kenarlığını çizip ekranda
           açıklamasız bir kutu bırakıyordu,
        2. `.okami-onb [hidden]{display:none !important}` iyzico'nun kendi
           ekran geçişlerini kilitledi: bundle ve tüm chunk'lar YÜKLENDİ,
           konsolda ölümcül hata YOKTU, form DOM'a çizildi ama görünmez kaldı,
        3. koyu tema override'ları (`:where(div,section,form,…)`) iyzico'nun
           renk/zemin kurgusunu eziyordu.
      Tek tek kural avlamak yerine SEBEP kaldırıldı: `/odeme` ayrı bir belge,
      Tailwind ve panel teması orada hiç yüklenmiyor.
   ⚠️ Bu fonksiyon ARTIK İSTEK ATMIYOR; yalnız formu doğrular, bilgileri
      `sessionStorage`a koyar ve yönlendirir. Checkout isteğini `/odeme` atıyor,
      böylece uzun `checkoutFormContent` sayfalar arasında taşınmıyor.
   ⚠️ İKİ EKRANI BİRDEN kapsıyor: sihirbazın ödeme adımı ve panelin
      faturalandırma ekranı. İkisi de `#billingProfileForm` + aynı alan
      adlarını kullanıyor, o yüzden tek değişiklik yetiyor. */
const ODEME_ISTEK_ANAHTARI = 'okami:odeme-istegi';
/* `/odeme` 400 alınca buraya bir düzeltme notu bırakıp kullanıcıyı forma geri
   yolluyor; gerekçe `faturaDuzeltmeNotu` tanımında. İki sayfa hiçbir modül
   paylaşmadığı için anahtar adı `public/odeme.js` içinde de yazılı, elle senkron. */
const ODEME_DUZELT_ANAHTARI = 'okami:odeme-duzelt';

/* Fatura isteğini düşürür. `store.clear()` (çıkış ve 401) buradan geçiyor;
   gerekçesi orada. Fonksiyon bildirimi, çünkü `store` tanımından önce çağrılıyor. */
function odemeIsteginiSil() {
  try {
    sessionStorage.removeItem(ODEME_ISTEK_ANAHTARI);
    sessionStorage.removeItem(ODEME_DUZELT_ANAHTARI);
  } catch { /* özel mod: zaten yazılamamıştır */ }
}

/**
 * Fatura formunu son checkout denemesindeki değerlerle geri doldurur.
 *
 * ⚠️⚠️ ÖLÇÜLEN KUSUR (08-14 denetimi): `/odeme` 400 dönünce tek çıkış "Panele
 *    dön"dü ve form hiçbir yerde saklanmadığı için kullanıcı YEDİ alanı baştan
 *    dolduruyordu. Değerler zaten `ODEME_ISTEK_ANAHTARI` içinde duruyordu
 *    (checkout isteği oradan gidiyor), yalnız geri yazılmıyordu.
 * ⚠️ CAYMA ONAYI KUTUSU DOLDURULMUYOR, bilerek: açık rıza her denemede yeniden
 *    alınmak zorunda (Mesafeli Sözleşmeler Yönetmeliği md.15/1-ğ). Kutu zaten
 *    `FATURA_ALAN_ADLARI` içinde de yok, yani bu döngü ona hiç dokunmuyor.
 * ⚠️ BOŞ DEĞER YAZMIYORUZ: sihirbaz sürümü ad/telefonu hesaptan prefill ediyor;
 *    saklanan profildeki boş bir alan o değeri silmemeli.
 * ⚠️ 45 dakikalık ömür `/odeme` ile aynı; süresi geçmiş kayda dokunmuyoruz.
 */
function faturaFormunuDoldur(form) {
  if (!form) return;
  let istek = null;
  try {
    const ham = sessionStorage.getItem(ODEME_ISTEK_ANAHTARI);
    if (!ham) return;
    istek = JSON.parse(ham);
  } catch { return; }
  const p = istek && istek.billingProfile;
  if (!p) return;
  /* SAHİPLİK KAPISI (08-15 denetim bulgusu). Kayıt yalnız yazan kullanıcıya
     geri doldurulur. `store.clear()` kaydı zaten siliyor, bu ikinci savunma:
     çıkış yapılmadan oturum el değiştiren yollar (token yenileme, aynı sekmede
     ikinci hesap) için tek koruma bu. Sahipsiz eski kayıt da doldurulmuyor;
     bedeli yalnız formu bir kez elle doldurmak, karşılığı başkasının TCKN'sini
     görmemek. */
  const sahip = currentUserId();
  if (!sahip || istek.sahip !== sahip) return;
  if (typeof istek.t === 'number' && Date.now() - istek.t > 45 * 60 * 1000) return;
  FATURA_ALAN_ADLARI.forEach((ad) => {
    const el = form.elements ? form.elements[ad] : null;
    const deger = String(p[ad] == null ? '' : p[ad]);
    if (el && deger) el.value = deger;
  });
}

/**
 * `/odeme` 400 ile döndürdüyse sebebi formun üstüne yazar (tek kullanımlık).
 *
 * ⚠️⚠️ NEDEN GEREKLİ: 400 "verin hatalı" demek, yani AYNI veriyle tekrar
 *    denemenin başarı ihtimali sıfır. Ödeme sayfası artık "Tekrar dene" yerine
 *    "Bilgileri düzelt" gösterip buraya döndürüyor; kullanıcı hangi alanın
 *    reddedildiğini görmezse geri dönmenin de faydası olmaz.
 * ⚠️ ALAN EŞLEŞMESİ YUMUŞAK: sunucunun mesaj metnine bakıyor
 *    (`services/payments/billingProfile.js`). Metin değişirse eşleşme düşer ve
 *    yalnız genel not kalır; hiçbir şey kırılmaz, o yüzden metin sözleşmesi
 *    kurmuyoruz.
 */
let _faturaDuzeltNotu = null;   // bellek kopyası (gerekçe aşağıda)
let _faturaDuzeltOdakVerildi = false;

function faturaDuzeltmeNotu(form) {
  if (!form) return;
  /* ⚠️⚠️ SESSIONSTORAGE'DAN BİR KEZ OKUNUP BELLEKTE TUTULUYOR. Sihirbazın ödeme
     adımı durum yoklamasıyla yeniden çizilebiliyor (`renderOnboardingWizard`)
     ve form her turda sıfırdan basılıyor; anahtarı okuyup silmekle yetinseydik
     ilk yeniden çizim mesajı ekrandan silerdi. Anahtar yine tek kullanımlık,
     mesaj ise sayfa ömrü boyunca yeniden basılabiliyor. */
  if (!_faturaDuzeltNotu) {
    try {
      const ham = sessionStorage.getItem(ODEME_DUZELT_ANAHTARI);
      if (!ham) return;
      sessionStorage.removeItem(ODEME_DUZELT_ANAHTARI);
      const v = JSON.parse(ham);
      const mesaj = v && String(v.mesaj || '').trim();
      if (!mesaj) return;
      if (typeof v.t === 'number' && Date.now() - v.t > 45 * 60 * 1000) return;
      _faturaDuzeltNotu = mesaj;
    } catch { return; }
  }
  const mesaj = _faturaDuzeltNotu;
  /* ⚠️ Önce temizle: `bindBilling` panelde AYNI markup üzerinde birden çok kez
     koşuyor (tenant değişimi, 13 "Tekrar dene", taslak üretimi sonrası). Temizlik
     olmadan not ve alan satırı her turda bir kez daha üst üste binerdi. */
  alanHatasiTemizle(form);
  const kutu = document.createElement('p');
  kutu.className = 'fhata fatura-duzelt';
  kutu.setAttribute('role', 'alert');
  kutu.style.margin = '0 0 14px';
  kutu.textContent = 'Ödeme başlatılamadı: ' + mesaj;
  form.insertBefore(kutu, form.firstChild);
  /* ⚠️⚠️ EŞLEŞTİRME BÜYÜK/KÜÇÜK HARFE DUYARSIZ, VE BUNUN ÖLÇÜLMÜŞ SEBEBİ VAR.
     08-19'da sunucunun telefon hatası "Telefon numarası ülke koduyla…"dan
     "Geçerli bir telefon numarası gerekli…"ye döndü; anahtar büyük harfli
     `'Telefon'` olduğu için eşleşme SESSİZCE düştü ve alan artık kırmızıyla
     işaretlenmiyordu. Kutu üstte duruyordu, yani hata görünürdü ama HANGİ
     alanın yanlış olduğu görünmezdi.
     ⚠️ Bu bağ metin üzerinden kurulu ve kırılgan; `test/panel-olu-kontroller.test.js`
        sunucunun fırlattığı HER mesajın buradaki bir anahtara düştüğünü
        kolluyor, yani sözleşme bir daha sessizce ayrışamıyor. */
  const kucult = (x) => String(x).toLocaleLowerCase('tr');
  const eslesme = [
    ['Telefon', 'gsmNumber'],
    ['TCKN', 'identityNumber'],
    ['ad ve soyad', 'contactName'],
    ['adresi', 'address'],
  ].find((c) => kucult(mesaj).includes(kucult(c[0])));
  const hedef = eslesme && form.elements ? form.elements[eslesme[1]] : null;
  if (!hedef) return;
  alanHatasiGoster(hedef, mesaj);
  /* ⚠️ ODAK YALNIZ İLK TURDA: yeniden çizim her seferinde odağı çalsaydı
     kullanıcı başka bir alanı doldururken imleç telefona atlardı. */
  if (!_faturaDuzeltOdakVerildi) { _faturaDuzeltOdakVerildi = true; hedef.focus(); }
}

async function startCheckout(packageId, btn) {
  const form = document.getElementById('billingProfileForm');
  /* ⚠️⚠️ 08-14: BU DAL BİR ÇIKMAZ SOKAKTI, ARTIK OLMAMASI GEREKİYOR. Eskiden
     burada "paketi kayıt akışındaki ödeme adımından başlatabilirsin" toast'ı
     vardı ve panelden ödeme başlatmanın BAŞKA YOLU YOKTU: Faturalandırma ekranı
     fiyat kartlarını, KDV'li özeti ve birincil düğmeyi gösteriyor ama düğme
     hiçbir koşulda checkout açmıyordu. Kotası dolan kullanıcıya sunucu
     "planınızı yükseltin" diyor (middleware/usageGuard.js) ve yükseltecek yer
     yoktu. Fatura alanları artık Faturalandırma ekranında da basılıyor
     (`faturaAlanlariPanel`), yani form her iki yüzeyde de var.
     ⚠️ Yine de sessiz kalmıyoruz: form beklenmedik bir şekilde yoksa (bağlayıcı
        koşmadı, markup değişti) kullanıcı sebebini görsün. */
  if (!form) {
    toast('Fatura bilgileri formu yüklenemedi. Sayfayı yenileyip tekrar dene.', 'error');
    return;
  }
  /* ⚠️⚠️ DOĞRULAMADAN ÖNCE NORMALİZE ET. Blur dinleyicisi (sadeDogrulamaKur)
     çoğu turda bunu zaten yapıyor ama tek yol o DEĞİL: kullanıcı alandan
     çıkmadan Enter'a basabilir, otomatik doldurma alanı odaklamadan
     yazabilir. Burada çevirmezsek `0555…` desene takılıp gereksiz bir kırmızı
     satır üretir; oysa kabul edebileceğimiz bir girdi. */
  const telAlan = form.elements ? form.elements.gsmNumber : null;
  if (telAlan && telAlan.value) telAlan.value = telefonNormalize(telAlan.value);
  telefonKuraliniUygula(telAlan);
  /* ⚠️ `reportValidity()` DEĞİL: o `noValidate`i dinlemiyor ve tarayıcı
     baloncuğunu geri getiriyor. Gerekçe `formGecerliMi` tanımında. */
  if (!formGecerliMi(form)) return;
  const fields = new FormData(form);
  const billingProfile = Object.fromEntries(
    FATURA_ALAN_ADLARI.map((key) => [key, String(fields.get(key) || '').trim()])
  );
  btn.disabled = true;
  btn.textContent = 'Ödeme sayfası açılıyor…';
  try {
    sessionStorage.setItem(ODEME_ISTEK_ANAHTARI, JSON.stringify({
      packageId,
      billingProfile,
      /* Kaydın sahibi. Geri doldurma bunu kendi kullanıcısıyla karşılaştırıyor;
         gerekçe `faturaFormunuDoldur` içindeki sahiplik kapısında.
         UYARI: `/odeme` bu alanı OKUMUYOR, yalnız panel tarafı kullanıyor.
         Ödeme isteğinin kendisi sunucuda token'dan kimliklendiriliyor. */
      sahip: currentUserId(),
      /* ⚠️ ZAMAN DAMGASI ŞART: `/odeme` anahtarı artık okur okumaz SİLMİYOR
         ("Tekrar dene" ve popup kip yedeği onu tekrar okuyabilsin diye), o
         yüzden tazeliği buradan gelen damgayla ölçüyor. Damga yoksa istek
         süresiz taze sayılır. */
      t: Date.now(),
      // Özet oradan da çizilsin diye paket katalog kaydı taşınıyor (fiyat
      // yine SUNUCUDAN geldiği hâliyle; istemcide rakam üretilmiyor).
      paket: (billingPaketleri || []).find((x) => x.id === packageId) || null,
      /* ⚠️ Adım çubuğu YALNIZ kayıt sihirbazında gösterilsin diye. Panelin
         faturalandırma ekranından gelen kullanıcının sihirbazı yok; ona 7
         adımlık bir kurulum yolu göstermek yanlış olurdu. */
      sihirbaz: Boolean(onboardingWizard.signup && onboardingWizard.odemeBekliyor),
    }));
  } catch { /* sessionStorage kapalıysa /odeme kendi hatasını gösterir */ }
  window.location.href = '/odeme';
}

/* Kullanım Rehberi: kavramlar, kurulum ve haftalık döngü (giriş gerektirmez).
   ⚠️⚠️ ÖLÜ KOD (08-14), `renderTerms` ile aynı gerekçe: `/rehber` üretimde
      Next'e gidiyor, panel içindeki bağlantı da artık yakalanmıyor. Panelin
      KENDİ rehber ekranı ayrı ve yaşıyor (data-screen="rehber"). */
function renderGuide() {
  chrome(Boolean(store.token));
  const back = store.token
    ? '<a href="/dashboard" class="text-sm text-gray-400 hover:text-white">← Panele dön</a>'
    : '<a href="/login" class="text-sm text-cyan-300 hover:text-cyan-200">Girişe dön</a>';

  const card = (title, body) =>
    `<div class="card mb-5"><div class="text-base font-semibold text-white mb-3">${title}</div><div class="text-sm text-gray-300 space-y-2 leading-relaxed">${body}</div></div>`;
  const step = (n, t, d) =>
    `<div class="flex gap-3 mb-3"><div class="shrink-0 w-7 h-7 rounded-full bg-cyan-500/20 text-cyan-300 text-sm font-bold flex items-center justify-center">${n}</div><div><div class="text-sm font-semibold text-white">${t}</div><div class="text-sm text-gray-400">${d}</div></div></div>`;

  const sections = [
    card('🤖 GEO nedir, neden önemli?',
      `<p>Müşterileriniz artık her şeyi Google'da aramıyor; giderek daha çok <b>ChatGPT, Gemini, Perplexity</b> gibi yapay zekâlara soruyor: “Rize'de en iyi çiçekçi hangisi?” gibi.</p>
       <p><b>GEO (Generative Engine Optimization)</b>, işletmenizin bu yapay zekâ cevaplarında <b>önerilen / anılan</b> isim olmasıdır. Okami, işletmenizin AI cevaplarında ne kadar göründüğünü ölçer ve görünürlüğü artıracak somut adımları verir.</p>`),

    card('🚀 3 adımda başlangıç',
      step(1, 'Site ekleyin', 'Panelden “Yeni site ekle” ile işletmenizin web sitesini girin; ücretli planlarda rakipler de otomatik analiz edilir.')
      + step(2, "Site bağlantısını kurun", 'WordPress eklentisini (veya Cloudflare) kurup edge anahtarınızı girin; sitenize AI motorlarının okuduğu yapılandırılmış sinyaller (JSON-LD + llms.txt) eklenir.')
      + step(3, 'İlk taramayı başlatın', '“Anılma taraması başlat” ile işletmenizin AI cevaplarındaki güncel görünürlüğünü ölçün; bu sizin <b>taban (baseline)</b> skorunuzdur.')),

    card('📊 Panodaki rakamlar ne demek?',
      `<p><b>AI görünürlük %</b>: Markanızın, test edilen müşteri sorularına verilen AI cevaplarında anılma oranı. Yüksek = iyi.</p>
       <p><b>Rakip farkı</b>: Sizin görünürlüğünüz ile rakip ortalaması arasındaki fark. Pozitif (+) = öndesiniz.</p>
       <p><b>İçerik örtüşmesi</b>: Rakiplerle anlamsal benzerlik; düşük olması içerik <i>boşluğu</i> (fırsat) demektir.</p>
       <p><b>📈 Önce / Sonra paneli</b>: Kurulumdan önceki taban skorunuzla sonraki skorunuzu, kazanılan ve hâlâ kaybedilen sorgularla birlikte gösterir. <b>Ticari değerin ölçümü budur.</b></p>
       <p><b>Güven aralığı</b>: AI cevapları her seferinde birebir aynı olmaz; skor bir aralıkla verilir ki tek bir yanıltıcı yüzdeye aldanmayın.</p>`),

    card('🔄 Haftalık döngü: asıl değer burada',
      `<p>GEO “kur-unut” işi değil, küçük bir döngüdür:</p>`
      + step(1, 'Tarayın', 'Güncel görünürlüğü ölçün.')
      + step(2, 'Teşhisi okuyun', '“Neden alıntılanmadınız?” paneli zayıf sorgularınızı ve nedenlerini gösterir.')
      + step(3, 'Önerilen 3 içeriği ekleyin', 'Sistem en yüksek etkili 3 somut içerik adımını verir (FAQ, hizmet sayfası vb.).')
      + step(4, 'Tekrar tarayın', 'Aynı sorgu setiyle yeniden ölçün; artışı Önce/Sonra panelinde görün.')
      + `<p class="text-gray-400">Bu döngüyü tekrarladıkça görünürlüğünüz birikerek artar.</p>`),

    card('🔌 Site bağlantısı kurulumu',
      `<p>Bu bağlantı, yapay zekâ botlarının (JavaScript çalıştırmadan bile) gördüğü tanıtım kodlarını sitenize <b>sunucu tarafında</b> ekler:</p>
       <p>• <b>WordPress:</b> Site detayındaki <b>Kurulum</b> sekmesinden eklenti .zip'ini indirin, kurun, panelin verdiği API adresi / Tenant ID / Edge anahtarını girin. Ardından eklentideki <b>“Kurulum Doğrulama”</b> paneli API, anahtar, /llms.txt ve JSON-LD'nin canlı çalıştığını yeşil/sarı/kırmızı gösterir.</p>
       <p>• <b>Cloudflare:</b> Hazır Worker dosyası ve ayarlarla aynı sinyaller sunulur.</p>
       <p>Kurulum değerlerinizi her zaman site detayındaki <b>Kurulum</b> sekmesinde bulursunuz.</p>`),

    card('❓ Sık sorulanlar',
      `<p><b>Ne kadar sürede sonuç görürüm?</b> İçerik adımlarını uyguladıktan sonra genelde birkaç tarama içinde (1–2 hafta) görünürlükte hareket başlar; AI motorları içeriği zamanla işler.</p>
       <p><b>AI botları sitemi görüyor mu?</b> Bazı siteler farkında olmadan AI tarayıcılarını (GPTBot, ClaudeBot, Google-Extended) <code>robots.txt</code> ile engeller. <code>siteniz.com/robots.txt</code> dosyanızda bu botlar için engel olmadığından emin olun.</p>
       <p><b>llms.txt nedir?</b> Sitenizin AI'a yönelik sade bir “künye” dosyasıdır (<code>siteniz.com/llms.txt</code>); işletmenizi yapay zekânın kolay anlayacağı biçimde özetler.</p>
       <p><b>Verilerim güvende mi?</b> Bağlantı sitenizi asla bozmaz (panele erişilemezse kendini devre dışı bırakır) ve yalnızca sizin yapılandırdığınız sinyalleri yayınlar.</p>`),
  ].join('');

  view().innerHTML = `
    ${back}
    <div class="max-w-3xl mx-auto mt-4">
      <h1 class="h1">Kullanım Rehberi</h1>
      <p class="text-sm text-gray-400 mt-1 mb-6">Okami'yi en verimli kullanmanız için kısa kılavuz: kavramlar, kurulum ve haftalık döngü.</p>
      ${sections}
      <div class="text-center text-xs text-gray-600 mt-6 mb-10">Takıldığınız yerde panelden bize ulaşın. Başarılar! 🚀</div>
    </div>`;
}

// ── Yasal sayfalar (KVKK + Kullanım Şartları) — taslak, avukat onayı gerekir ──
function legalShell(title, updated, body) {
  chrome(Boolean(store.token));
  const back = store.token
    ? '<a href="/dashboard" class="text-sm text-gray-400 hover:text-white">← Panele dön</a>'
    : '<a href="/" class="text-sm text-cyan-300 hover:text-cyan-200">← Ana sayfa</a>';
  view().innerHTML = `
    ${back}
    <div class="max-w-3xl mx-auto mt-4">
      <h1 class="h1">${title}</h1>
      <p class="text-xs text-gray-500 mt-1 mb-4">Son güncelleme: ${updated}</p>
      <div class="space-y-5 text-sm text-gray-300 leading-relaxed">${body}</div>
      <div class="text-center text-xs text-gray-600 mt-8 mb-10"><a href="/sozlesme" class="hover:text-gray-400">Kullanım Şartları</a> · <a href="/rehber" class="hover:text-gray-400">Rehber</a></div>
    </div>`;
}

function legalSec(title, html) {
  return `<div><div class="text-base font-semibold text-white mb-2">${title}</div><div class="space-y-2">${html}</div></div>`;
}

/* `renderKvkk()` SİLİNDİ (08-15 denetim bulgusu). Fonksiyon hiçbir yerden
   çağrılmıyordu (`route()` yalnız `/sozlesme` ve `/rehber` bağlıyor), yani
   `renderTerms`/`renderGuide`in aksine YEREL GELİŞTİRMEDE BİLE ulaşılamıyordu:
   yedek değil, ölü ağırlıktı. Üstelik metni yarımdı: veri sorumlusu bölümünde
   adres ve VKN doldurulmamış yer tutucu olarak duruyordu. Bir gün birisi bu
   fonksiyona rota bağlasa hukuken yanlış bir KVKK metni yayımlanırdı.
   Gerçek metin Next tarafında: `landing/src/app/kvkk`, künyeyi
   `landing/src/lib/kunye.ts`ten okuyor. Yer tutucuları DOLDURMA yoluna gitme;
   kayıtlı adres ev adresi ve bu dosya derlenmeden servis ediliyor. */

/* ⚠️⚠️ ÖLÜ KOD (08-14): üretimde bu fonksiyona ULAŞILMIYOR. Caddy `/sozlesme`yi
   Next'e yolluyor ve `landing/src/app/sozlesme` sayfası basılıyor; panel içi
   bağlantılar da artık yakalanmıyor (gerekçe APP_ROUTE_PATTERN tanımında).
   Yalnız doğrudan Express'e (localhost:3000) gidilirse çalışır.
   ⚠️ METNİ BURADA GÜNCELLEME: tek gerçek Next sürümü. İki kopya ayrışırsa
      yasal metin giriş yoluna göre değişir, 08-14'te tam bu ölçüldü. */
function renderTerms() {
  legalShell('Kullanım Şartları', '7 Ağustos 2026', [
    /* KİMLİK BİLGİSİ BURADA YAZILI DEĞİL, KASITLI (08-15).
       6563 s. E-Ticaret K. md.3 hizmet sağlayıcının adı/adresi/VKN/iletişimini
       sitede kolayca ulaşılabilir kılmayı zorunlu tutuyor. O yükümlülüğü
       ÜRETİMDEKİ tek gerçek sürüm karşılıyor: `landing/src/app/sozlesme`,
       künyeyi `landing/src/lib/kunye.ts`ten okuyor. 08-15'te canlıda ölçüldü,
       ad + VKN + adres orada basılıyor.
       NEDEN BURADAN ÇIKARILDI: kayıtlı adres sahibin EV adresi ve bu dosya
       derlenmeden servis ediliyor. Metin burada dururken panele giren herkes
       "kaynağı görüntüle" ile adresi okuyabiliyordu, yasal sayfaya hiç
       uğramadan; arama motoru ve tarayıcı botları için de tek bir JS isteği
       yetiyordu. Ölçüm 08-15: canlı /app.js içinde VKN 1 kez geçiyordu.
       BURAYA GERİ YAZMA. Künye güncellenecekse `kunye.ts`te güncelle. */
    legalSec('1. Taraflar ve Kabul', `<p>Bu şartlar, <b>Okami</b> ("Hizmet Sağlayıcı") ile hizmeti kullanan siz ("Kullanıcı") arasındadır. Hesap oluşturarak bu şartları kabul etmiş olursunuz.</p>
      <p>Hizmet sağlayıcının yasal künyesi (ad, VKN, adres, iletişim) yayımlanan sözleşme metninde yer alır: <a href="/sozlesme" class="underline">okamihub.com/sozlesme</a>. İletişim: <b>info@okamihub.com</b>.</p>`),
    legalSec('2. Hizmet Tanımı', `<p>Okami, işletmenizin yapay zekâ motorlarındaki görünürlüğünü ölçen, JSON-LD/llms.txt gibi varlıklar üreten ve içerik önerileri sunan bir yazılım hizmetidir.</p>`),
    legalSec('3. Hesap ve Güvenlik', `<p>Doğru ve güncel bilgi vermekle ve hesap/parola güvenliğinizden yükümlüsünüz. Hesabınız altındaki etkinliklerden siz sorumlusunuz.</p>`),
    legalSec('4. Kabul Edilebilir Kullanım', `<p>Yalnızca sahibi olduğunuz veya analiz için yetkili olduğunuz siteleri tarayın. Hizmeti yasa dışı amaçlarla, başkalarının haklarını ihlal edecek veya sistemi kötüye kullanacak şekilde kullanmak yasaktır.</p>`),
    legalSec('5. Ücretlendirme ve Ödeme', `<p>PRO ve AGENCY planları Iyzico üzerinden aylık tekrarlayan abonelik olarak tahsil edilir. Her planın site, manuel tarama, rakip ve injector kullanım sınırları vardır. Abonelik tahsilatı başarısız olduğunda ücretli plan erişimi durdurulabilir. İade talepleri yürürlükteki mevzuat ve hizmetin kullanım durumuna göre değerlendirilir.</p>`),
    legalSec('6. Sorumluluk Reddi', `<p>Yapay zekâ motorlarındaki görünürlük; site otoritesi, harici bağlantılar, yorumlar gibi bu hizmetin tek başına kontrol edemediği birçok etkene bağlıdır. Bu nedenle belirli bir sıralama, atıf veya sonuç <b>garanti edilmez</b>. Hizmet "olduğu gibi" sunulur; dolaylı zararlardan Hizmet Sağlayıcı sorumlu tutulamaz.</p>`),
    legalSec('7. Fikri Mülkiyet', `<p>Yazılım ve markalar Hizmet Sağlayıcıya aittir. Sizin sağladığınız içerik ve siteniz size aittir; hizmeti sunmak için gereken sınırlı işleme hakkını bize vermiş olursunuz.</p>`),
    legalSec('8. Askıya Alma ve Fesih', `<p>Şartların ihlali hâlinde hesabınız askıya alınabilir veya kapatılabilir. Dilediğiniz zaman hesabınızı kapatma talebinde bulunabilirsiniz.</p>`),
    legalSec('9. Uygulanacak Hukuk ve Yetki', `<p>Bu şartlar Türkiye Cumhuriyeti hukukuna tabidir. Uyuşmazlıklarda <b>Okami'nin kayıtlı merkezinin bulunduğu yer</b> mahkemeleri ve icra daireleri yetkilidir.</p>`),
    legalSec('10. İletişim', `<p>Sorularınız için: <b>info@okamihub.com</b>.</p>`),
  ].join(''));
}

function renderBillingResult(statusRaw) {
  const authed = Boolean(store.token);
  chrome(authed);
  if (authed) refreshPlan();
  const status = String(statusRaw || '').toLowerCase();
  const result = status === 'success'
    ? {
        title: 'Ödeme başarılı',
        text: 'Ödeme doğrulandı. Abonelik planınız hesabınıza tanımlandı.',
        cls: 'text-emerald-300 bg-emerald-500/10 border-emerald-400/20',
      }
    : status === 'failure'
      ? {
          title: 'Ödeme başarısız',
          text: 'Ödeme tamamlanamadı. Kartınızdan ücret alındığını düşünüyorsanız ödeme geçmişini kontrol edin.',
          cls: 'text-red-300 bg-red-500/10 border-red-400/20',
        }
      : {
          title: 'Ödeme doğrulanıyor',
          text: 'Ödeme sonucu şu anda kesinleşmedi. Başarılı bildirim ulaştığında haklar otomatik tanımlanır.',
          cls: 'text-amber-300 bg-amber-500/10 border-amber-400/20',
        };
  view().innerHTML = `
    <div class="max-w-xl mx-auto mt-12 glass rounded-2xl p-6 border ${result.cls}">
      <div class="text-xl font-bold text-white">${esc(result.title)}</div>
      <p class="text-sm text-gray-400 mt-2">${esc(result.text)}</p>
      <div class="flex flex-wrap gap-2 mt-5">
        ${authed ? '<a href="/billing" class="dbtn dbtn-solid dbtn-sm text-sm">Billing ekranına dön</a>' : '<a href="/login" class="dbtn dbtn-solid dbtn-sm text-sm">Giriş yap</a>'}
        ${authed ? '<a href="/dashboard" class="btn bg-white/5 hover:bg-white/10 border border-white/10 text-sm px-4 py-2 rounded-lg">Panele dön</a>' : ''}
      </div>
    </div>`;
}

const DLQ_ORIGIN_LABEL = {
  'onboarding-queue': 'Site ekleme',
  'citation-scanner-queue': 'Anılma taraması',
  'asset-generation-queue': 'Varlık üretimi',
  'comparison-queue': 'Rakip karşılaştırma',
};
function dlqOriginLabel(q) { return DLQ_ORIGIN_LABEL[q] || q || 'Bilinmeyen'; }

function operationLabel(operation) {
  /* ⚠️ Bu eşleme İKİ ayrı sözlüğe hizmet ediyor: kullanım kayıtlarının
     `operation` alanı (MANUAL_SCAN…) ve admin iş listesinin `jobType` alanı
     (JobType enum). İkisinin de değerleri burada olmalı; eksik değer ham
     sabitle ekrana düşüyor (admin ekranı da olsa Türkçe konuşuyoruz).
     ⚠️ `SEO_CRAWL` + `ASSET_GEN` eklendi (08-14): ilki yeni JobType değeri,
        ikincisi zaten vardı ve bu listede unutulmuştu. */
  const labels = {
    ONBOARDING: 'Site ekleme',
    MANUAL_SCAN: 'Manuel anılma taraması',
    SCHEDULED_SCAN: 'Zamanlanmış anılma taraması',
    CITATION_SCAN: 'Anılma taraması',
    COMPARISON: 'Rakip karşılaştırma',
    ASSET_GEN: 'Varlık üretimi',
    SEO_CRAWL: 'Teknik SEO taraması',
  };
  return labels[operation] || operation || 'İşlem';
}

/* ⚠️⚠️ ENUM'UN TAMAMI OLMAK ZORUNDA (`prisma/schema.prisma` → JobType).
   Eşleme eksik kalırsa `jobStatusBadge`in kardeşi olan `jobTypeLabel` ham
   sabiti ekrana basıyor: bu dosyada aynı sınıf Boost durum rozetinde bir kez
   yaşandı (`GENERATED` çevrilmeden çıkıyordu).
   ⚠️ `SEO_CRAWL` 08-14'te eklendi: "SEO Paketi" paketinde haftalık nöbet
      anılma taraması yerine teknik SEO taraması kuyruğa alıyor. Bu satır olmadan
      o paketin müşterisi "Son işlemler" listesinde HER HAFTA `SEO_CRAWL`
      görürdü, yani panelin İngilizce sistem sabiti bastığı tek yer olurdu. */
const JOB_TYPE_LABEL = {
  ONBOARDING: 'Site ekleme',
  CITATION_SCAN: 'Anılma taraması',
  ASSET_GEN: 'Varlık üretimi',
  COMPARISON: 'Rakip karşılaştırma',
  SEO_CRAWL: 'Teknik SEO taraması',
  STUDIO_AI_WRITE: 'Studio icerik uretimi',
  AGENT_RUN: 'Otomatik iş',
};
function jobTypeLabel(t) { return JOB_TYPE_LABEL[t] || t; }
// Ham hata sebebini kullanıcıya anlaşılır Türkçe açıklamaya çevirir.
function friendlyError(raw) {
  const r = String(raw || '');
  if (/429|quota|rate.?limit/i.test(r)) return 'AI motoru kota/limit sınırına takıldı (429). Sistem birazdan otomatik tekrar dener.';
  if (/tüm motorlar/i.test(r)) return 'Hiçbir AI motoru ölçüm yapamadı (kota/limit). Otomatik tekrar denenecek.';
  if (/circuit|devre/i.test(r)) return 'Çok sayıda ardışık hata sonrası geçici olarak duraklatıldı (~1 saat). Otomatik yeniden denenecek.';
  if (/ETIMEDOUT|timeout|zaman aşımı/i.test(r)) return 'Zaman aşımı: hedef sistem zamanında yanıt vermedi.';
  if (/ENOTFOUND|ECONNREFUSED|getaddrinfo|EAI_AGAIN/i.test(r)) return 'Hedef siteye/servise ulaşılamadı.';
  if (/plan kullanım limiti|plan limiti/i.test(r)) return 'Plan kullanım limitiniz doldu.';
  return r.slice(0, 180); // bilinmeyen: ham sebebi kısaltıp göster
}
function timeAgo(d) {
  const s = Math.max(0, Math.floor((Date.now() - new Date(d).getTime()) / 1000));
  if (s < 60) return `${s} sn önce`;
  const mn = Math.floor(s / 60); if (mn < 60) return `${mn} dk önce`;
  const h = Math.floor(mn / 60); if (h < 24) return `${h} sa önce`;
  return `${Math.floor(h / 24)} gün önce`;
}

function dateShortTR(v) {
  if (!v) return '—';
  try {
    return new Intl.DateTimeFormat('tr-TR', { day: '2-digit', month: 'short' }).format(new Date(v));
  } catch {
    return '—';
  }
}

