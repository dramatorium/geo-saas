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
function renderAuth(mode = 'login') {
  if (mode === 'login') return renderLogin();
  if (mode === 'register') {
    /* ⚠️ Paketi BURADA yakala: kayıt formu gönderilince URL değişiyor ve
       parametre kayboluyor. Sihirbaz durumuna erken yaz. */
    return renderSignupOnboarding({ paket: routeParams().get('paket') || '' });
  }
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
            <div class="frow"><label class="fl">Web siten</label><input class="input" name="website" type="url" required autocomplete="url" placeholder="https://siteniz.com"></div>
            <div class="frow"><label class="fl">Sektör</label><input class="input" name="sector" required placeholder="ör. e-ticaret, hukuk, sağlık, emlak"></div>
            <div class="frow"><label class="fl">Telefon</label><input class="input" name="phone" type="tel" required autocomplete="tel" placeholder="+90 ..."></div>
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

function render2faPrompt(email, password) {
  authShell(`
      <div class="f-head"><h1>İki adımlı doğrulama</h1><p>Authenticator uygulamandaki 6 haneli kodu gir.</p></div>
      <form id="totpForm">
        <div class="frow"><input class="input" id="totpCode" inputmode="numeric" autocomplete="one-time-code" maxlength="32" placeholder="123456" style="text-align:center;letter-spacing:.3em;font-size:18px"></div>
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

// Profil 2FA kartı — durum makinesi: kapalı → (kur→QR+kod onayı→yedek kodlar) → açık → (parola→kapat).
function render2faCard(enabled) {
  const host = $('#twoFaCard');
  if (!host) return;
  if (enabled) {
    host.innerHTML = `
      <div class="text-sm font-semibold text-white mb-1">İki adımlı doğrulama (2FA)</div>
      <div class="text-xs text-emerald-300 mb-3">✓ Etkin: girişte parolaya ek olarak authenticator kodu gerekiyor.</div>
      <div class="flex flex-wrap gap-2 items-center">
        <input id="disable2faPw" type="password" autocomplete="current-password" placeholder="Mevcut parola" class="bg-black/30 border border-white/10 rounded-lg px-3 py-2 text-sm outline-none focus:border-cyan-400">
        <button id="disable2faBtn" class="btn text-sm bg-white/5 hover:bg-white/10 border border-white/10 text-amber-200 px-4 py-2 rounded-lg">Devre dışı bırak</button>
      </div>`;
    $('#disable2faBtn').onclick = async () => {
      const password = $('#disable2faPw').value;
      if (!password) { toast('Parola gerekli.', 'error'); return; }
      const btn = $('#disable2faBtn'); btn.disabled = true;
      try {
        await api('/api/auth/2fa/disable', { method: 'POST', body: { password } });
        toast('2FA devre dışı bırakıldı.', 'ok');
        render2faCard(false);
      } catch (err) { toast(err.message, 'error'); btn.disabled = false; }
    };
    return;
  }
  host.innerHTML = `
    <div class="text-sm font-semibold text-white mb-1">İki adımlı doğrulama (2FA)</div>
    <div class="text-xs text-gray-400 mb-3">Ekstra güvenlik: girişte parolaya ek authenticator kodu (Google Authenticator / Authy / 1Password). Önerilir.</div>
    <button id="setup2faBtn" class="btn text-sm bg-cyan-500 hover:bg-cyan-400 text-black font-semibold px-4 py-2 rounded-lg">Etkinleştir</button>
    <div id="twoFaSetup" class="hidden mt-4"></div>`;
  $('#setup2faBtn').onclick = async () => {
    const sbtn = $('#setup2faBtn'); sbtn.disabled = true; sbtn.textContent = '…';
    let data;
    try { data = await api('/api/auth/2fa/setup', { method: 'POST' }); }
    catch (err) { toast(err.message, 'error'); sbtn.disabled = false; sbtn.textContent = 'Etkinleştir'; return; }
    const box = $('#twoFaSetup');
    box.classList.remove('hidden');
    box.innerHTML = `
      <div class="text-xs text-gray-400 mb-2">1) Authenticator uygulamanla QR'ı tara (veya kodu elle gir):</div>
      <img src="${esc(data.qr)}" alt="2FA QR" class="w-40 h-40 rounded bg-white p-1">
      <div class="text-[11px] text-gray-500 mt-1 break-all">Elle giriş kodu: <code class="text-cyan-300">${esc(data.secret)}</code></div>
      <div class="text-xs text-gray-400 mt-3 mb-1">2) Uygulamadaki 6 haneli kodu gir:</div>
      <div class="flex gap-2 items-center">
        <input id="enable2faCode" inputmode="numeric" maxlength="6" placeholder="123456" class="w-32 bg-black/30 border border-white/10 rounded-lg px-3 py-2 text-center tracking-widest outline-none focus:border-cyan-400">
        <button id="enable2faBtn" class="btn text-sm bg-cyan-500 hover:bg-cyan-400 text-black font-semibold px-4 py-2 rounded-lg">Onayla ve aç</button>
      </div>`;
    $('#enable2faCode').focus();
    sbtn.disabled = false; sbtn.textContent = 'Etkinleştir';
    $('#enable2faBtn').onclick = async () => {
      const token = $('#enable2faCode').value.trim();
      if (!token) { toast('Kodu gir.', 'error'); return; }
      const b = $('#enable2faBtn'); b.disabled = true;
      try {
        const r = await api('/api/auth/2fa/enable', { method: 'POST', body: { token } });
        host.innerHTML = `
          <div class="text-sm font-semibold text-emerald-300 mb-1">✓ 2FA etkinleştirildi</div>
          <div class="text-xs text-amber-300 mb-2">⚠️ Bu yedek kurtarma kodlarını GÜVENLİ bir yere kaydet; telefonunu kaybedersen tek giriş yolun. Tekrar gösterilmez.</div>
          <div class="grid grid-cols-2 gap-1 font-mono text-sm text-gray-200 bg-black/30 rounded-lg p-3 mb-2">${(r.backupCodes || []).map((c) => `<span>${esc(c)}</span>`).join('')}</div>
          <button id="twoFaDone" class="btn text-sm bg-white/5 hover:bg-white/10 border border-white/10 text-gray-200 px-4 py-2 rounded-lg">Kaydettim, tamam</button>`;
        $('#twoFaDone').onclick = () => render2faCard(true);
      } catch (err) { toast(err.message, 'error'); b.disabled = false; }
    };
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

// ───────────────────────── Görünüm: Dashboard ─────────────────────────
async function renderDashboard() {
  chrome(true); refreshPlan();
  view().innerHTML = `
    <div class="dashboard-page">
      <section class="dashboard-hero">
        <div class="dashboard-hero-copy">
          <div class="dashboard-eyebrow"><span></span>GEO çalışma alanı</div>
          <h1 class="dashboard-title">AI görünürlüğünüz,<br>tek bir merkezde.</h1>
          <p class="dashboard-lead">Sitelerinizin görünürlük skorunu, değişimini ve aksiyon bekleyen noktalarını hızlıca takip edin.</p>
        </div>
        <div class="dashboard-hero-actions">
          <button id="openOnboardingBtn" class="dbtn dbtn-solid dashboard-primary-action">
            <span aria-hidden="true">＋</span> Yeni site ekle
          </button>
          <a href="/rehber" class="dbtn">Kurulum rehberi</a>
        </div>
      </section>

      <div id="portfolioSummary" class="dashboard-metric-grid" aria-live="polite">
        ${Array.from({ length: 4 }, () => '<div class="dashboard-metric is-loading"><span></span><strong></strong><small></small></div>').join('')}
      </div>

      <details id="onboardingPanel" class="dashboard-onboarding" ${onboardingWizard.step > 1 ? 'open' : ''}>
        <summary>
          <span class="dashboard-onboarding-icon">＋</span>
          <span>
            <strong>Yeni site ekle</strong>
            <small>Doğrulama, rakip seçimi ve ilk tarama</small>
          </span>
          <span class="dashboard-onboarding-chevron" aria-hidden="true">⌄</span>
        </summary>
        <div class="dashboard-onboarding-body">${onboardingWizardShell()}</div>
      </details>

      <section class="dashboard-section">
        <div class="dashboard-section-head">
          <div>
            <div class="dashboard-section-kicker">Portföy</div>
            <h2>Siteleriniz</h2>
          </div>
          <span class="dashboard-section-note">Kartı açarak ayrıntılı analiz ve aksiyonlara ulaşın.</span>
        </div>
        <div id="tenantList">${spinner('Siteler yükleniyor…')}</div>
      </section>

      <div class="dashboard-lower-grid">
        <div id="operationList">${spinner('Son işlemler yükleniyor…')}</div>
        <details class="dashboard-utility">
          <summary>
            <span>
              <strong>Toplu site ekleme</strong>
              <small>Ajanslar ve geniş portföyler için</small>
            </span>
            <span class="dashboard-utility-plus" aria-hidden="true">＋</span>
          </summary>
          <div class="dashboard-utility-body">
            <p>Her satıra bir site adresi yazın. Siteler plan limitiniz dahilinde ayrı ayrı kuyruğa alınır.</p>
            <textarea id="bulkUrls" rows="5" class="dashboard-field w-full" placeholder="ornek1.com&#10;ornek2.com&#10;https://ornek3.com"></textarea>
            <div class="flex items-center gap-3 mt-3">
              <button id="bulkAddBtn" class="dbtn dbtn-solid dbtn-sm text-sm">Siteleri ekle</button>
              <span id="bulkAddStatus" class="text-xs text-gray-400"></span>
            </div>
          </div>
        </details>
      </div>

      <div class="dashboard-footer-note">Hesap, güvenlik ve parola ayarları için <a href="/profil">Profil</a> sayfasına gidin.</div>
    </div>`;

  // dashboard sihirbazı HEP tenant-mode; signup (/register) bayrağı sızdıysa temizle.
  if (onboardingWizard.signup) resetOnboardingWizard(); else renderOnboardingWizard();
  loadOperations();
  loadTenants();

  $('#openOnboardingBtn').onclick = () => {
    const panel = $('#onboardingPanel');
    panel.open = true;
    panel.scrollIntoView({ behavior: 'smooth', block: 'start' });
    setTimeout(() => panel.querySelector('input')?.focus({ preventScroll: true }), 350);
  };

  $('#bulkAddBtn').onclick = async () => {
    const lines = ($('#bulkUrls').value || '').split(/[\n,]/).map((s) => s.trim()).filter(Boolean);
    if (!lines.length) { toast('En az bir site adresi girin.', 'error'); return; }
    const btn = $('#bulkAddBtn'); const status = $('#bulkAddStatus');
    btn.disabled = true;
    let ok = 0; let fail = 0;
    for (let i = 0; i < lines.length; i += 1) {
      status.textContent = `${i + 1}/${lines.length} ekleniyor…`;
      try {
        await api('/api/tenants', { method: 'POST', body: { url: lines[i], competitorsReviewed: true } });
        ok += 1;
      } catch { fail += 1; }
    }
    status.textContent = `${ok} eklendi${fail ? `, ${fail} başarısız (plan limiti olabilir)` : ''}.`;
    btn.disabled = false;
    $('#bulkUrls').value = '';
    loadOperations();
    loadTenants();
  };
}

// ───────────────────────── Görünüm: Profil ─────────────────────────
function profileRow(label, valueHtml) {
  return `<div class="flex justify-between gap-4 py-2 border-b border-white/5"><dt class="text-gray-500">${label}</dt><dd class="text-gray-200 text-right">${valueHtml}</dd></div>`;
}

async function renderProfile() {
  chrome(true); refreshPlan();
  view().innerHTML = `<a href="/dashboard" class="text-sm text-gray-400 hover:text-white">← Panele dön</a><div class="mt-4">${spinner('Profil yükleniyor…')}</div>`;
  let me;
  try { ({ user: me } = await api('/api/auth/me')); }
  catch (err) { view().innerHTML = `<div class="text-red-300">${esc(err.message)}</div>`; return; }

  view().innerHTML = `
    <a href="/dashboard" class="text-sm text-gray-400 hover:text-white">← Panele dön</a>
    <h1 class="text-xl font-bold text-white mt-3 mb-6">Profil</h1>

    <div class="grid lg:grid-cols-2 gap-6">
      <div class="card">
        <div class="text-sm font-semibold text-white mb-3">Hesap bilgileri</div>
        <dl class="text-sm">
          ${me.name ? profileRow('Ad Soyad', esc(me.name)) : ''}
          ${profileRow('E-posta', esc(me.email || '—'))}
          ${me.phone ? profileRow('Telefon', esc(me.phone)) : ''}
          ${profileRow('Rol', esc(me.role || '—'))}
          ${profileRow('Workspace', esc(me.workspace?.name || '—'))}
          ${profileRow('Plan', esc(me.workspace?.plan || '—'))}
          ${profileRow('E-posta doğrulama', me.emailVerifiedAt ? '<span class="text-emerald-300">Doğrulandı</span>' : '<span class="text-amber-300">Beklemede</span>')}
          ${profileRow('Üyelik', me.createdAt ? dateTR(me.createdAt) : '—')}
        </dl>
      </div>

      <div class="card">
        <div class="text-sm font-semibold text-white mb-3">Parola değiştir</div>
        <form id="changePwForm" class="space-y-3">
          <input name="currentPassword" type="password" autocomplete="current-password" placeholder="Mevcut parola" required class="w-full bg-black/30 border border-white/10 rounded-lg px-3 py-2 text-sm focus:border-cyan-400 outline-none">
          <input name="newPassword" type="password" autocomplete="new-password" minlength="8" placeholder="Yeni parola (en az 8 karakter)" required class="w-full bg-black/30 border border-white/10 rounded-lg px-3 py-2 text-sm focus:border-cyan-400 outline-none">
          <input name="confirmPassword" type="password" autocomplete="new-password" minlength="8" placeholder="Yeni parola tekrar" required class="w-full bg-black/30 border border-white/10 rounded-lg px-3 py-2 text-sm focus:border-cyan-400 outline-none">
          <button class="dbtn dbtn-solid dbtn-sm text-sm">Parolayı güncelle</button>
          <div class="text-[11px] text-gray-500">Parola değişince diğer tüm cihazlardaki oturumlar kapanır.</div>
        </form>
      </div>
    </div>

    <div class="card mt-6">
      <div class="text-sm font-semibold text-white mb-2">Oturum güvenliği</div>
      <div class="text-xs text-gray-400 mb-3">Token sızdığından şüpheleniyorsanız tüm cihazlardaki oturumları kapatın (bu cihaz dâhil).</div>
      <button id="profileLogoutAll" class="btn text-sm bg-white/5 hover:bg-white/10 border border-white/10 text-amber-200 px-4 py-2 rounded-lg">Tüm oturumları kapat</button>
    </div>

    <div class="card mt-6" id="twoFaCard"></div>

    ${me.workspaceId ? `<div class="card mt-6">
      <div class="text-sm font-semibold text-white mb-2">Ekip / müşteri daveti</div>
      <div class="text-xs text-gray-400 mb-3">Workspace'inize ekip üyesi veya müşteri davet edin. Davet edilen kişi kendi parolasıyla bu workspace'e katılır (CLIENT rolü). Link 7 gün geçerlidir.</div>
      <button id="inviteCreateBtn" class="btn text-sm bg-white/5 hover:bg-white/10 border border-white/10 text-cyan-200 px-4 py-2 rounded-lg">Davet linki oluştur</button>
      <div id="inviteResult" class="hidden mt-3 text-xs"></div>
    </div>` : ''}

    <div class="mt-6">
      <details class="text-sm">
        <summary class="cursor-pointer text-gray-500 hover:text-red-300 select-none">Hesabı sil</summary>
        <div class="mt-3 glass rounded-xl p-4 border border-red-500/20 max-w-md">
          <div class="text-sm text-red-300 font-semibold mb-1">Hesabı kalıcı olarak sil</div>
          <div class="text-xs text-gray-400 mb-3">Bu hesabın <strong>tek kullanıcısıysanız</strong> tüm siteleriniz, taramalarınız ve verileriniz de silinir. Bu işlem <strong>GERİ ALINAMAZ</strong>.</div>
          <input id="deleteAccountPw" type="password" placeholder="Mevcut parolanız" autocomplete="current-password" class="w-full bg-black/30 border border-white/10 rounded px-2 py-1.5 text-sm text-gray-200 mb-2" />
          <button id="deleteAccountBtn" class="btn text-sm bg-red-500/15 hover:bg-red-500/25 text-red-200 border border-red-500/30 px-4 py-1.5 rounded-lg">Hesabımı kalıcı olarak sil</button>
        </div>
      </details>
    </div>`;

  render2faCard(Boolean(me.totpEnabled));

  $('#changePwForm').onsubmit = async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const currentPassword = fd.get('currentPassword');
    const newPassword = fd.get('newPassword');
    if (newPassword !== fd.get('confirmPassword')) { toast('Yeni parolalar eşleşmiyor.', 'error'); return; }
    const btn = e.target.querySelector('button'); btn.disabled = true; btn.textContent = 'Güncelleniyor…';
    try {
      const r = await api('/api/auth/change-password', { method: 'POST', body: { currentPassword, newPassword } });
      if (r.token) store.token = r.token;            // bu oturumun taze access token'ı
      if (r.refreshToken) store.refreshToken = r.refreshToken;
      e.target.reset();
      toast('Parola güncellendi. Diğer cihazlardaki oturumlar kapatıldı.', 'ok');
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      btn.disabled = false; btn.textContent = 'Parolayı güncelle';
    }
  };

  const inviteBtn = $('#inviteCreateBtn');
  if (inviteBtn) inviteBtn.onclick = async () => {
    inviteBtn.disabled = true; inviteBtn.textContent = 'Oluşturuluyor…';
    try {
      const r = await api('/api/auth/invite', { method: 'POST', body: {} });
      const box = $('#inviteResult');
      box.classList.remove('hidden');
      box.innerHTML = `<div class="text-gray-400 mb-1">Davet linki (paylaşın):</div><input readonly value="${esc(r.link)}" onclick="this.select()" class="w-full bg-black/30 border border-white/10 rounded px-2 py-1.5 text-gray-200">`;
    } catch (err) { toast(err.message, 'error'); }
    finally { inviteBtn.disabled = false; inviteBtn.textContent = 'Davet linki oluştur'; }
  };

  $('#profileLogoutAll').onclick = async () => {
    if (!confirm('TÜM cihazlardaki oturumlar kapatılacak (bu cihaz dâhil).\n\nDevam edilsin mi?')) return;
    try {
      await api('/api/auth/logout-all', { method: 'POST' });
      store.clear();
      toast('Tüm oturumlar kapatıldı.', 'ok');
      navigate('/login', { replace: true });
    } catch (err) { toast(err.message, 'error'); }
  };

  $('#deleteAccountBtn').onclick = async () => {
    const pw = $('#deleteAccountPw').value;
    if (!pw) { toast('Mevcut parolanızı girin.', 'error'); return; }
    if (!confirm('Hesabınız ve (tek kullanıcıysanız) tüm verileriniz KALICI olarak silinecek. Bu işlem geri alınamaz.\n\nDevam edilsin mi?')) return;
    const btn = $('#deleteAccountBtn'); btn.disabled = true; btn.textContent = 'Siliniyor…';
    try {
      await api('/api/auth/me', { method: 'DELETE', body: { password: pw } });
      store.clear();
      toast('Hesabınız silindi.', 'ok');
      navigate('/', { replace: true });
    } catch (err) {
      toast(err.message, 'error');
      btn.disabled = false; btn.textContent = 'Hesabımı kalıcı olarak sil';
    }
  };
}

// ───────────────────────── Görünüm: Davet kabul ─────────────────────────
async function renderAcceptInvite() {
  chrome(false);
  forceLightSurface();
  const token = routeParams().get('token') || '';
  view().innerHTML = `<div class="max-w-md mx-auto mt-16 glass rounded-2xl p-6">
    <h1 class="h1">Workspace davetini kabul et</h1>
    <p class="text-sm text-gray-400 mt-2">${token ? 'Hesabınızı oluşturun; bu workspace ekibine katılacaksınız.' : 'Davet bağlantısı eksik veya hatalı.'}</p>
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
      toast('Workspace\'e katıldınız.', 'ok');
      navigate('/dashboard', { replace: true });
    } catch (err) { toast(err.message, 'error'); btn.disabled = false; btn.textContent = 'Katıl'; }
  };
}

// ───────────────────────── Görünüm: Billing ─────────────────────────
const PLAN_ORDER = { FREE: 0, PRO: 1, AGENCY: 2 };

/* ——— KADEME ADLARININ TÜRKÇE KARŞILIĞI ———
   ⚠️⚠️ PRISMA ENUM'U DEĞİŞMEDİ VE DEĞİŞMEMELİ. `Plan` enum'u (FREE/PRO/
      AGENCY) veritabanında, middleware'de ve API sözleşmesinde kullanılıyor;
      yeniden adlandırmak migration + tüm çağrı yerlerinin değişmesi demek ve
      hiçbir kullanıcı faydası yok. Değişen YALNIZ ekranda görünen etiket.
   ⚠️ "Deneme" adı landing'deki ücretsiz kartla birebir aynı — iki yüzeyde
      farklı ad kullanmak müşteride "hangisi bu?" sorusu doğuruyor.
   ⚠️ Ekrana `plan` değişkenini DOĞRUDAN basma; hep `planAdi()` üzerinden geç. */
const PLAN_ADI = { FREE: 'Deneme', PRO: 'Profesyonel', AGENCY: 'Ajans' };
const planAdi = (plan) => PLAN_ADI[plan] || plan || '—';

function tryPrice(value, currency = 'TRY') {
  const amount = Number(value || 0);
  try {
    return new Intl.NumberFormat('tr-TR', { style: 'currency', currency }).format(amount);
  } catch {
    return `${amount.toFixed(2)} ${currency}`;
  }
}

function planTone(plan, currentPlan) {
  if (plan === currentPlan) return 'text-emerald-300 bg-emerald-500/10 border-emerald-400/20';
  if ((PLAN_ORDER[plan] || 0) < (PLAN_ORDER[currentPlan] || 0)) return 'text-gray-400 bg-white/5 border-white/10';
  return 'text-cyan-300 bg-cyan-500/10 border-cyan-400/20';
}

function paymentStatus(status) {
  if (status === 'PAID') return { text: 'Ödendi', cls: 'text-emerald-300 bg-emerald-500/10' };
  if (status === 'FAILED') return { text: 'Başarısız', cls: 'text-red-300 bg-red-500/10' };
  return { text: 'Bekliyor', cls: 'text-cyan-300 bg-cyan-500/10' };
}

function planLimitSummary(limits = {}) {
  const scanPeriod = limits.manualScanPeriod === 'LIFETIME' ? 'toplam' : 'aylık';
  return [
    `${limits.sites ?? 0} site`,
    `${limits.manualScans ?? 0} ${scanPeriod} manuel tarama`,
    limits.scheduledScans ? 'haftalık otomatik tarama' : 'otomatik tarama yok',
    `${limits.competitorsPerSite ?? 0} rakip/site`,
    limits.injector ? 'injector dahil' : 'injector yok',
  ].join(' · ');
}

function billingPackageCard(pkg, { currentPlan, subscription = null }) {
  const targetPlan = pkg.plan || null;
  const unavailable = pkg.available === false;
  const subscriptionLocked = targetPlan && ['ACTIVE', 'PENDING', 'UNPAID'].includes(subscription?.status);
  /* ⚠️⚠️ "MEVCUT PLAN" KARARI PAKETE BAKAR, KADEMEYE DEĞİL. Üç paketin de
     kademesi PRO; kademeye bakan sürüm, PRO abonesine ÜÇÜNÜ birden "mevcut
     plan" diye gösteriyordu ve müşteri üst pakete geçemiyordu.
     `BillingSubscription.packageId` hangi paketin alındığını zaten saklıyor. */
  const buPaket = subscription?.packageId === pkg.id;
  const alreadyCovered = unavailable || buPaket;
  const buttonText = targetPlan
    ? (unavailable
        ? 'Abonelik yapılandırılıyor'
        : subscriptionLocked
        ? 'Abonelik aktif'
        : (buPaket ? 'Mevcut paketiniz' : 'Aboneliği başlat'))
    : 'Aboneliği başlat';
  return `
    <div class="card flex flex-col min-h-[190px]">
      <div class="flex items-start justify-between gap-3 mb-3">
        <div>
          <div class="text-sm font-semibold text-white">${esc(pkg.name)}</div>
          <div class="text-xs text-gray-500 mt-1">${esc(planLimitSummary(pkg.limits))}</div>
        </div>
        ${targetPlan ? `<span class="text-[11px] rounded px-2 py-1 border ${planTone(targetPlan, currentPlan)}">${esc(planAdi(targetPlan))}</span>` : ''}
      </div>
      <div class="text-2xl font-bold text-white mt-1">${tryPrice(pkg.priceTRY)}${pkg.billingType === 'SUBSCRIPTION' ? '<span class="text-xs font-normal text-gray-500"> / ay</span>' : ''}</div>
      ${pkg.indirimliTRY ? `<div class="text-xs text-cyan-300 mt-1">İlk ${pkg.indirimAySayisi} ay ${tryPrice(pkg.indirimliTRY)} — sonra liste fiyatı</div>` : ''}
      <div class="text-xs text-gray-500 mt-1">Abonelik aktif kaldığı sürece plan hakları kullanılabilir.</div>
      <button type="button" data-checkout-package="${esc(pkg.id)}" class="btn mt-auto bg-cyan-500 hover:bg-cyan-400 text-black font-semibold px-4 py-2 rounded-lg text-sm disabled:opacity-50 disabled:cursor-not-allowed" ${alreadyCovered ? 'disabled' : ''}>${esc(buttonText)}</button>
    </div>`;
}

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

function planCard(plan, currentPlan, packages, subscription) {
  if (plan === 'FREE') {
    return `
      <div class="card min-h-[190px]">
        <div class="flex items-start justify-between gap-3 mb-3">
          <div>
            <div class="text-sm font-semibold text-white">${planAdi('FREE')}</div>
            <div class="text-xs text-gray-500 mt-1">Başlangıç planı</div>
          </div>
          <span class="text-[11px] rounded px-2 py-1 border ${planTone('FREE', currentPlan)}">${currentPlan === 'FREE' ? 'Mevcut' : 'Alt plan'}</span>
        </div>
        <div class="text-2xl font-bold text-white">₺0</div>
        <div class="text-xs text-gray-500 mt-1">1 site · toplam 1 manuel tarama · rakip ve injector yok.</div>
      </div>`;
  }
  const pkg = packages.find((item) => item.plan === plan);
  return pkg ? billingPackageCard(pkg, { currentPlan, subscription }) : '';
}

function usageHistoryRows(rows = []) {
  if (!rows.length) return '<div class="text-sm text-gray-500 py-6">Henüz kullanım kaydı yok.</div>';
  return rows.map((row) => {
    return `<div class="flex items-center justify-between gap-3 py-3 border-b border-white/5 last:border-0">
      <div class="min-w-0">
        <div class="text-sm text-gray-200 truncate">${esc(operationLabel(row.operation))}</div>
        <div class="text-[11px] text-gray-500 truncate">${esc(row.reason || '')}</div>
        <div class="text-[11px] text-gray-500">${dateTR(row.createdAt)}</div>
      </div>
      <div class="text-sm font-semibold text-emerald-300">${esc(row.amount)} kullanım</div>
    </div>`;
  }).join('');
}

function reservationRows(rows = []) {
  if (!rows.length) return '<div class="text-sm text-gray-500 py-6">Henüz rezervasyon yok.</div>';
  return rows.map((row) => {
    const s = reservationStatus(row.status);
    return `<div class="flex items-center justify-between gap-3 py-3 border-b border-white/5 last:border-0">
      <div class="min-w-0">
        <div class="text-sm text-gray-200 truncate">${esc(operationLabel(row.operation))}</div>
        <div class="text-[11px] text-gray-500 truncate">${esc(row.reason || '')} · ${dateTR(row.createdAt)}</div>
      </div>
      <div class="flex items-center gap-2 shrink-0">
        <span class="text-xs text-gray-400">${row.amount} kullanım</span>
        <span class="text-[11px] rounded px-2 py-0.5 ${s.cls}">${s.text}</span>
      </div>
    </div>`;
  }).join('');
}

function paymentRows(rows = [], packages = []) {
  if (!rows.length) return '<div class="text-sm text-gray-500 py-6">Henüz ödeme kaydı yok.</div>';
  const packageNames = Object.fromEntries(packages.map((pkg) => [pkg.id, pkg.name]));
  return rows.map((row) => {
    const s = paymentStatus(row.status);
    return `<div class="flex items-center justify-between gap-3 py-3 border-b border-white/5 last:border-0">
      <div class="min-w-0">
        <div class="text-sm text-gray-200 truncate">${esc(packageNames[row.packageId] || row.packageId)}</div>
        <div class="text-[11px] text-gray-500">${dateTR(row.paidAt || row.createdAt)}</div>
      </div>
      <div class="flex items-center gap-2 shrink-0">
        <span class="text-xs text-gray-400">${tryPrice(row.amount, row.currency || 'TRY')}</span>
        <span class="text-[11px] rounded px-2 py-0.5 ${s.cls}">${s.text}</span>
      </div>
    </div>`;
  }).join('');
}

/* ——— İYZİCO CHECKOUT FORMUNU BİNDİR ———
   ⚠️⚠️ `#iyzipay-checkout-form` KABI ŞART VE İSMİ SABİT: iyzico'nun `bundle.js`i
      formu YALNIZ bu kimlikteki öğenin içine çiziyor. Kap olmadan betikler
      sorunsuz çalışıyor, bundle iniyor, hiçbir hata da basılmıyor — sadece
      ekranda hiçbir şey olmuyor. 08-10'da canlıda tam olarak bu ölçüldü:
      checkout 201 dönüyor, `#iyzicoCheckoutHost` DOM'da var ama
      `getBoundingClientRect().height === 0` ve tek bir iframe yok. Kullanıcının
      gördüğü belirti: "ödemeye geç"e basınca hiçbir şey açılmıyor.

   ⚠️⚠️ KAP BETİKLERDEN ÖNCE DOM'DA OLMALI: bundle çalıştığı anda kabı arıyor;
      betikleri önce eklersen yarış koşulu doğuyor. Bu yüzden önce host+kap
      body'ye bağlanıyor, betikler EN SON enjekte ediliyor.

   ⚠️ `class="popup"`: iyzico'nun kendi kaplayan modalı. `responsive` seçersen
      form kabın DURDUĞU yere, yani sayfanın en altına çizilir — sihirbaz
      içeriği ekranda kalır ve kullanıcı formu görmez.

   ⚠️ `innerHTML` betikleri ÇALIŞTIRMAZ (HTML5 kuralı); bu yüzden her `<script>`
      yeniden oluşturulup değiştiriliyor. Kaldırma.

   ⚠️ İKİNCİ TIKLAMA: iyzico betikleri `if (typeof iyziInit == 'undefined')` ile
      korumalı, yani host'u silmek `iyziInit`i sıfırlamıyor — aynı sayfada ikinci
      kez bindirme sessizce boş kalırdı. Bu yüzden ikinci kez çağrılırsa sayfa
      yeniden yükleniyor (checkout token'ı sunucuda zaten yeniden üretiliyor). */
/* ——— İYZİCO "Sandbox" ŞERİDİNİ GİZLE (kullanıcı isteği 08-10) ———
   ⚠️⚠️ CSS İLE DEĞİL, METİNLE BULUNUYOR — ve bu bilinçli. Şeridin sınıfı
      `css-17a62y7-Sandbox`, yani derleyici üretimi bir HASH: iyzico sürüm
      geçtiğinde değişir. Yapısal seçici (`#checkoutform-box > div > div:first-child`)
      denenebilirdi ama daha tehlikeli: iyzico araya bir kap eklerse o seçici
      YANLIŞ öğeyi gizler — ödeme formunda sekme çubuğunu ya da kart alanlarını
      yok edebilir. Metne bakan sürüm en kötü ihtimalle HİÇBİR ŞEY yapmaz
      (şerit görünür kalır, kozmetik), asla yanlış öğeyi gizlemez.
   ⚠️ Tam eşleşme (`=== 'Sandbox'`) ve yalnız yaprak düğüm: "Sandbox" kelimesi
      başka bir cümlenin içinde geçerse o kutuyu gizlemesin.
   ⚠️ Gecikmeli deneme: form asenkron çiziliyor, tek seferlik arama erken kalıyor.
      12 x 500ms denenip bırakılıyor — bulunca da duruyor.
   ⚠️ CANLIDA ZATEN YOK: iyzico bu şeridi yalnız sandbox anahtarlarıyla basıyor,
      yani canlıya geçince bu kod sessizce hiçbir şey yapmaz. Bu yüzden
      "sandbox'tayım" uyarısını kaybetmenin bedeli var — env'e bakarak teyit et. */
function sandboxSeridiniGizle(kap) {
  let kalan = 12;
  const dene = () => {
    const hedef = [...kap.querySelectorAll('div,span')].find(
      (e) => e.children.length === 0 && (e.textContent || '').trim() === 'Sandbox',
    );
    if (hedef) {
      const kutu = hedef.parentElement && hedef.parentElement !== kap ? hedef.parentElement : hedef;
      kutu.style.display = 'none';
      return;
    }
    if (--kalan > 0) setTimeout(dene, 500);
  };
  dene();
}

/* ⚠️⚠️ NONCE'U `document.currentScript`TEN OKUMA: app.js `type="module"` ile
   yükleniyor ve modüllerde `currentScript` HER ZAMAN null. Kardeş etiketten
   okunuyor.
   ⚠️ `[nonce]` ÖZNİTELİK SEÇİCİSİ İŞE YARAMAZ: tarayıcı ayrıştırmadan sonra
      içerik özniteliğini siler (nonce sızmasın diye). IDL özelliği `.nonce`
      okunabilir kalır — aradaki fark bu satırın çalışıp çalışmamasını belirler. */
const CSP_NONCE = document.querySelector('script[src*="/app.js"]')?.nonce || '';

/* ⚠️⚠️ SİHİRBAZ DURUMUNU YENİLEMEYE DAYANIKLI KIL.
   `onboardingWizard` bellekte duruyor; aşağıdaki `location.reload()` onu
   siliyor ve geriye yalnız token kalıyor, yani `route()` kullanıcıyı PANELE
   atıyor. Kullanıcı bunu "ödemeye geç diyince oluşmamış hesabın panel kısmına
   atıyor" diye bildirdi (08-12).
   Çözüm: yenilemeden önce paketi sessionStorage'a yaz, sihirbaz yeniden
   kurulurken oradan oku. sessionStorage bilerek (sekme ömrü kadar yaşıyor,
   localStorage gibi aylarca kalıp bir dahaki kayıtta yanlış paket önermiyor). */
const ODEME_ANAHTARI = 'okami:odeme-paketi';

function odemePaketiniSakla(paketId) {
  try { if (paketId) sessionStorage.setItem(ODEME_ANAHTARI, String(paketId)); } catch { /* özel mod */ }
}

function saklananOdemePaketi() {
  try {
    const v = sessionStorage.getItem(ODEME_ANAHTARI);
    if (v) sessionStorage.removeItem(ODEME_ANAHTARI); // tek kullanımlık
    return v || '';
  } catch { return ''; }
}

/* ——— CSP İHLAL TOPLAYICI ———
   ⚠️⚠️ NEDEN VAR: iyzico'nun `checkoutFormContent`i satır içi bir betik
   gönderiyor, o betik de kendi `bundle.js`ini DIŞARIDAN indiriyor. Bundle'ın
   host'u `script-src`te listeli değilse tarayıcı isteği SESSİZCE düşürüyor:
   konsola bir satır yazıyor ama sayfada hiçbir şey olmuyor, kap boş kalıyor.
   Kullanıcının gördüğü tek şey "açıklamasız boş kutu" oluyor.
   Bu dinleyici engellenen adresleri biriktiriyor ve aşağıdaki gözcü onları
   ekrana yazıyor; yani hangi host'un `securityHeaders.js`e eklenmesi
   gerektiği tahmin edilmiyor, EKRANDA YAZIYOR.
   ⚠️ Yalnız toplar, hiçbir şeyi engellemez veya gevşetmez. */
const cspIhlalleri = [];
document.addEventListener('securitypolicyviolation', (e) => {
  const kaynak = e.blockedURI || '';
  if (!kaynak || cspIhlalleri.includes(kaynak)) return;
  cspIhlalleri.push(kaynak);
});

/**
 * Kart formu gerçekten çizildi mi? iyzico'nun betiği kabın içine DOM üretmezse
 * ekranda açıklamasız boş bir kutu kalıyor ve kullanıcı "gözükmüyor" diyor
 * ama sebebini göremiyor (08-13'te tam olarak bu bildirildi).
 *
 * Yarım saniyede bir bakıyor; içerik gelirse sessizce çıkıyor. `SURE_MS`
 * dolduğunda hâlâ boşsa kutuyu okunur bir hata mesajına çeviriyor, varsa
 * engellenen CSP adreslerini listeliyor ve düğmeyi GERİ AÇIYOR (aksi halde
 * kullanıcı boş ekranda sıkışıyor; tekrar tıklama sayfayı yenileyip temiz
 * token alıyor, yani gerçek bir kurtarma yolu).
 */
function kartFormuGozcusu(kap) {
  const SURE_MS = 9000;
  const ADIM_MS = 500;
  let gecen = 0;
  const cizildi = () => kap.getBoundingClientRect().height > 90
    || (kap.innerText || '').trim().length > 0;
  const bak = () => {
    if (!kap.isConnected) return;              // ekran değişti, gözcüyü bırak
    if (cizildi()) { kartModunaGec(); return; } // ⚠️ FAZ 2'YE ANCAK BURADA GEÇ
    gecen += ADIM_MS;
    if (gecen < SURE_MS) { setTimeout(bak, ADIM_MS); return; }
    /* ⚠️⚠️ KAPTA ÇOCUK VARSA ÜSTÜNE ASLA YAZMA. 08-13'te tam bu oldu: iyzico
       formu DOM'a çizdi ama bizim bir CSS kuralımız onu görünmez bıraktı;
       `innerText` boş göründüğü için gözcü "yüklenemedi" deyip ÇALIŞAN FORMU
       sildi, yani teşhis aracı arızanın kendisi hâline geldi. Artık yalnız
       kap GERÇEKTEN BOŞSA hata basılıyor; doluysa sessizce çekiliyoruz ve
       yükleniyor satırını kaldırıp formu olduğu gibi bırakıyoruz. */
    if (kap.childElementCount > 0) {
      document.querySelector('.iyz-durum')?.remove();
      return;
    }
    const engellenen = cspIhlalleri.length
      ? `<br><br><b>Engellenen adresler:</b><br><span style="font-size:12px;opacity:.85;word-break:break-all">${cspIhlalleri.map((u) => esc(u)).join('<br>')}</span>`
      : '';
    /* iyzico'nun satır içi betiği çalıştıysa `window.iyziInit` tanımlanır.
       Tanımlı değilse sorun CSP/nonce (betik hiç koşmadı), tanımlıysa
       dışarıdan indirilen bundle takılmış demektir. Teşhisi ikiye ayırır. */
    const betikKostu = typeof window.iyziInit !== 'undefined';
    kap.innerHTML = `<div style="padding:16px;line-height:1.6">
      <b>Kart formu yüklenemedi.</b><br>
      Ödeme sağlayıcısının formu bu ekrana çizilemedi. Kartından para çekilmedi.
      <br><br><span style="font-size:12px;opacity:.75">Teknik ayrıntı: başlatma betiği ${betikKostu ? 'çalıştı ama kart formu kaba hiç çizilmedi' : 'HİÇ çalışmadı (içerik güvenlik politikası engellemiş olabilir)'}.</span>
      ${engellenen}
    </div>`;
    document.querySelectorAll('[data-checkout-package]').forEach((b) => {
      b.hidden = false;
      b.textContent = 'Tekrar dene';
    });
    const form = document.getElementById('billingProfileForm');
    if (form) form.hidden = false;             // bilgileri görebilsin
    document.getElementById('odemeGrid')?.classList.remove('kart-modu');
  };
  setTimeout(bak, ADIM_MS);
}

/**
 * Ödeme ekranını faz 2'ye (kart) alır. Sadece SINIF ve `hidden` oynatır, hiçbir
 * şeyi yeniden çizmez: kart formu DOM'a girdikten sonra bu ekranda `innerHTML`
 * yazan her şey onu siler.
 *
 * ⚠️ `.odeme-grid` iki sütundan tek sütuna geçiyor ve fatura formu kapanıyor;
 *    özet kalıyor çünkü kullanıcı kart girerken tutarı görmeye devam etmeli.
 * ⚠️ Durum yoklaması burada da durduruluyor. `odemeKilidi` zaten `startCheckout`
 *    başında set ediliyor ama bu fonksiyon panelin faturalandırma ekranından da
 *    çağrılabiliyor; iki kapı bir taneden ucuz.
 */
function kartModunaGec() {
  clearTimeout(onboardingPollTimer);
  odemeKilidi = true;
  document.getElementById('odemeGrid')?.classList.add('kart-modu');
  const form = document.getElementById('billingProfileForm');
  if (form) form.hidden = true;
  const devir = document.querySelector('.oz-devir');
  if (devir) devir.hidden = true;
  document.querySelector('.iyz-durum')?.remove(); // "yükleniyor" satırı gitsin
}

function mountCheckoutForm(html) {
  if (window.iyziInit || document.getElementById('iyzipay-checkout-form')) {
    /* ⚠️ `iyziInit` bir kez tanımlandıktan sonra SIFIRLANAMIYOR, o yüzden
       ikinci checkout denemesinde tek çıkar yol sayfayı yenilemek. Ama
       yenilemeden önce paketi saklıyoruz ki kullanıcı ödeme adımına dönsün,
       panele düşmesin. */
    odemePaketiniSakla(onboardingWizard && onboardingWizard.paket);
    window.location.reload();
    return;
  }
  /* ⚠️⚠️ `responsive` vs `popup` — TEK FARK BU SINIF, ve düzeni o belirliyor:
       responsive → form kabın DURDUĞU yere gömülü çizilir (ödeme ekranının içi)
       popup      → iyzico kendi kaplayan modalını açar, `document.body` seviyesine
     Sihirbazda GÖMÜLÜ istiyoruz: kullanıcı "ödeme ekranı olsun bir yerden
     çıkmasın" dedi (08-13), popup kipi tam da "bir yerden çıkma" demek.
     Yuva yoksa (panelin faturalandırma ekranı) modala düşüyoruz; orada
     ödeme ekranı diye bir yüzey yok. */
  const yuva = document.getElementById('iyzicoYuva');
  const host = document.createElement('div');
  host.id = 'iyzicoCheckoutHost';
  const kap = document.createElement('div');
  kap.id = 'iyzipay-checkout-form';
  kap.className = yuva ? 'responsive' : 'popup';
  host.appendChild(kap);
  if (yuva) {
    /* ⚠️⚠️ FAZ 2'YE BURADA GEÇME. Burada `kartModunaGec()` çağrılıyordu ve
       fatura formu, kart formunun GERÇEKTEN çizildiği doğrulanmadan
       gizleniyordu. iyzico çizemeyince kullanıcı hem boş bir kutu görüyor
       hem de girdiği fatura bilgilerini kaybediyordu (08-13'te ekran
       görüntüsüyle bildirildi). Geçişi artık gözcü yapıyor: yalnız kabın
       içinde gerçek içerik belirdiğinde. */
    yuva.hidden = false;
    /* Boş kap açıklamasız bir kutu gibi durmasın: ne beklendiğini yaz. */
    const durum = document.createElement('div');
    durum.className = 'iyz-durum';
    durum.textContent = 'Kart formu yükleniyor…';
    yuva.appendChild(durum);
    yuva.appendChild(host);
    /* ⚠️ GÖMÜLÜ MODDA "Kart bilgilerine geç" ARTIK ANLAMSIZ — gizleniyor. Modal
       değil gömülü çizildiği için düğme formun ALTINDA duruyordu ve tekrar
       basmak sayfayı yeniliyor (`iyziInit` sıfırlanamıyor), yani kullanıcı
       kart bilgilerini girdikten sonra yanlışlıkla basarsa her şeyi kaybediyor.
       ⚠️ "Şimdilik ücretsiz devam et" KALIYOR: vazgeçen kullanıcının çıkışı o. */
    document.querySelectorAll('[data-checkout-package]').forEach((b) => { b.hidden = true; });
    /* Form kadraja girsin: fatura alanları uzun, kart formu altta kalıyor. */
    if (yuva.scrollIntoView) yuva.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  } else {
    document.body.appendChild(host);
  }
  /* ⚠️⚠️ SANDBOX ŞERİDİ HER İKİ KİPTE DE GİZLENMELİ (08-13 düzeltmesi).
     Bu çağrı `if (yuva)` dalının İÇİNDEYDİ; yuva kaldırılınca popup kipine
     düşüldü ve iyzico'nun "Sandbox" rozeti müşterinin gördüğü tam ekran
     modalda görünür oldu. Şerit hangi kapta çizilirse çizilsin `kap`ın
     altında; dal dışına almanın maliyeti yok. */
  sandboxSeridiniGizle(kap);

  const gecici = document.createElement('div');
  gecici.innerHTML = html;
  gecici.querySelectorAll('script').forEach((eski) => {
    const betik = document.createElement('script');
    [...eski.attributes].forEach((a) => betik.setAttribute(a.name, a.value));
    /* ⚠️ `setAttribute('nonce', …)` DEĞİL, IDL özelliği: CSP denetimi `.nonce`
       özelliğine bakıyor ve tarayıcı özniteliği zaten siliyor. */
    if (CSP_NONCE) betik.nonce = CSP_NONCE;
    betik.text = eski.textContent || '';
    host.appendChild(betik);
  });

  /* ⚠️ Betikler eklendi, ama ÇİZİLDİĞİ ANLAMINA GELMİYOR: iyzico kendi
     bundle'ını dışarıdan indiriyor ve o istek CSP'ye ya da ağa takılabilir.
     Gözcü boş kalan kabı okunur bir hataya çeviriyor (gerekçe tanımında). */
  kartFormuGozcusu(kap);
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
const FATURA_TEL_DESENI = '\\+[1-9][0-9]{9,14}';
const FATURA_AD_DESENI = '\\s*\\S+(\\s+\\S+)+\\s*';
const FATURA_TEL_BASLIK = 'Ülke koduyla ve boşluksuz yaz: +905551112233. 0 ile başlayan TÜRK numarasına +90 otomatik ekleniyor; yurt dışı numarasını ülke koduyla yaz.';
const FATURA_AD_BASLIK = 'Ad ve soyadını birlikte yaz; fatura için ikisi de gerekli.';
const FATURA_TEL_IPUCU = 'Biçim: +905551112233 · 0 ile yazılan Türk numarasını biz çeviririz';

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
  if (s.startsWith('00')) s = '+' + s.slice(2);       // 00 90 … uluslararası önek
  if (s.startsWith('+')) return s;
  if (s.length === 11 && s[0] === '0' && trAboneNumarasiMi(s.slice(1))) return '+90' + s.slice(1);  // 0555… → +90555…
  if (s.length === 12 && s.startsWith('90') && trAboneNumarasiMi(s.slice(2))) return '+' + s;       // 90555… → +90555…
  if (trAboneNumarasiMi(s)) return '+90' + s;                                                       // 5551112233 → +90…
  return s;
}

function faturaAlanlari() {
  return `        <label class="text-xs text-gray-400">Ad soyad
          <input name="contactName" required pattern="${FATURA_AD_DESENI}" title="${FATURA_AD_BASLIK}" autocomplete="name" class="mt-2 w-full bg-black/30 border border-white/10 rounded-lg px-3 py-2 text-sm text-white outline-none focus:border-cyan-400">
        </label>
        <label class="text-xs text-gray-400">TCKN / VKN
          <input name="identityNumber" required inputmode="numeric" pattern="[0-9]{10,11}" autocomplete="off" class="mt-2 w-full bg-black/30 border border-white/10 rounded-lg px-3 py-2 text-sm text-white outline-none focus:border-cyan-400">
        </label>
        <label class="text-xs text-gray-400">Telefon
          <input name="gsmNumber" required type="tel" pattern="${FATURA_TEL_DESENI}" title="${FATURA_TEL_BASLIK}" placeholder="+905551112233" autocomplete="tel" class="mt-2 w-full bg-black/30 border border-white/10 rounded-lg px-3 py-2 text-sm text-white outline-none focus:border-cyan-400">
        </label>
        <label class="text-xs text-gray-400">Posta kodu
          <input name="zipCode" required autocomplete="postal-code" class="mt-2 w-full bg-black/30 border border-white/10 rounded-lg px-3 py-2 text-sm text-white outline-none focus:border-cyan-400">
        </label>
        <label class="text-xs text-gray-400 md:col-span-2">Fatura adresi
          <input name="address" required autocomplete="street-address" class="mt-2 w-full bg-black/30 border border-white/10 rounded-lg px-3 py-2 text-sm text-white outline-none focus:border-cyan-400">
        </label>
        <label class="text-xs text-gray-400">Şehir
          <input name="city" required autocomplete="address-level2" class="mt-2 w-full bg-black/30 border border-white/10 rounded-lg px-3 py-2 text-sm text-white outline-none focus:border-cyan-400">
        </label>
        <label class="text-xs text-gray-400">Ülke
          <input name="country" required value="Turkey" autocomplete="country-name" class="mt-2 w-full bg-black/30 border border-white/10 rounded-lg px-3 py-2 text-sm text-white outline-none focus:border-cyan-400">
        </label>
        <!-- ⚠️⚠️ CAYMA HAKKI AÇIK RIZASI — SÜS DEĞİL, HUKUKİ DAYANAK.
             Mesafeli Sözleşmeler Yönetmeliği md.15/1-(ğ): elektronik ortamda
             ANINDA İFA edilen hizmetlerde cayma hakkının kullanılamaması için
             tüketicinin AÇIK ONAYI gerekiyor. Onay alınmazsa istisnaya
             dayanılamaz ve 14 günlük cayma hakkı doğar.
             ⚠️ /iade sayfası "ödeme adımında ayrıca onaylamanız istenir"
                diye YAZIYOR. Bu kutuyu kaldırırsan o cümle YALAN olur ve
                dayanak da çöker. İkisi birlikte durmak zorunda.
             ⚠️ required: onaysız checkout başlamasın. Doğrulama
                formGecerliMi() üzerinden, sade kırmızı satırla.
             ⚠️⚠️ BU YORUM BİR TEMPLATE LITERAL'İN İÇİNDE — ters tırnak (backtick)
                KULLANMA, dizeyi kapatır ve dosya sözdizimi hatası verir.
                Tam bu hata yapıldı ve node --check yakaladı. -->
        <label class="text-xs text-gray-400 md:col-span-2 flex items-start gap-3 leading-relaxed">
          <input name="caymaOnayi" type="checkbox" required class="mt-0.5 shrink-0">
          <span>Hizmetin <b class="text-white">hemen başlamasını</b> istiyorum ve bu nedenle
          cayma hakkımın sona ereceğini kabul ediyorum.
          <a href="/iade" target="_blank" rel="noopener" class="underline underline-offset-2 hover:text-white">İptal ve İade Koşulları</a>&rsquo;nı okudum.</span>
        </label>`;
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
      <div>${dolu('Telefon', 'gsmNumber', telefonNormalize(onboardingWizard.hesapTelefonu), `type="tel" pattern="${FATURA_TEL_DESENI}" title="${FATURA_TEL_BASLIK}" placeholder="+905551112233" autocomplete="tel"`, FATURA_TEL_IPUCU)}</div>
      <div>${alan('Posta kodu', 'zipCode', 'autocomplete="postal-code"')}</div>
    </div>
    ${alan('Fatura adresi', 'address', 'autocomplete="street-address"')}
    <div class="frow two">
      <div>${alan('Şehir', 'city', 'autocomplete="address-level2"')}</div>
      <div><div class="frow"><label class="fl">Ülke</label><input class="input" name="country" required value="Turkey" autocomplete="country-name"></div></div>
    </div>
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
      ${alan('Telefon', 'gsmNumber', `type="tel" pattern="${FATURA_TEL_DESENI}" title="${FATURA_TEL_BASLIK}" placeholder="+905551112233" autocomplete="tel"`, FATURA_TEL_IPUCU)}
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

/* ⚠️⚠️ ÖDEME HATASINI EKRANDA BIRAK, yalnız toast'a güvenme (08-12).
   Checkout başarısız olduğunda tek geri bildirim birkaç saniyelik bir
   toast'tı; kullanıcı "olmadı" diyor ama sebebi göremiyorduk, üstelik
   sihirbazın periyodik yeniden çizimi mesajı zaten siliyordu. Hata artık
   iyzico yuvasına kalıcı olarak yazılıyor ve durum yoklaması durduruluyor,
   yani ekranda ne yazdığı okunabiliyor.
   ⚠️ `#iyzipay-checkout-form` kimliğini TAŞIYOR: `renderOnboardingWizard`
      korumasının baktığı seçici bu, yoksa mesaj da silinirdi. */
function odemeHatasiGoster(mesaj) {
  clearTimeout(onboardingPollTimer);
  /* ⚠️⚠️ YUVAYA BAĞLI KALMA (08-13 düzeltmesi). Burada
     `const yuva = getElementById('iyzicoYuva'); if (!yuva) return;` vardı.
     Aynı turda yuva sihirbazdan kaldırılınca bu fonksiyon SESSİZCE hiçbir şey
     yapmaz oldu ve `6085d20`in düzelttiği kusur ("ödeme hatası ekranda kalsın")
     geri geldi: kullanıcıya yine yalnız birkaç saniyelik toast kalıyordu.
     Artık hedef önce yuva, yoksa ödeme adımının sol sütunu; o da yoksa
     (faturalandırma ekranı) sihirbaz kabı. Hiçbiri yoksa çıkıyoruz.
     ⚠️ `#iyzipay-checkout-form` kimliği KORUNMAK ZORUNDA: renderOnboardingWizard
        yeniden-çizim koruması tam bu seçiciye bakıyor, yoksa mesajı da siler. */
  const hedef = document.getElementById('iyzicoYuva')
    || document.querySelector('.odeme-sol')
    || document.querySelector('#onboardingWizard .ostep');
  if (!hedef) return;
  hedef.hidden = false;
  const eski = document.getElementById('iyzipay-checkout-form');
  if (eski) eski.remove(); // ikinci hata öncekinin üstüne yığılmasın
  const kutu = document.createElement('div');
  kutu.id = 'iyzipay-checkout-form';
  kutu.className = 'note2';
  kutu.style.cssText = 'border:1px solid var(--hair); border-radius:12px; padding:14px; line-height:1.55; margin:14px 0 0';
  kutu.innerHTML = '<b>Ödeme başlatılamadı.</b><br>' + esc(String(mesaj || 'Bilinmeyen hata'))
    + '<br><span style="opacity:.7">Bu mesajı bize iletirsen sebebini hızlıca bulabiliriz.</span>';
  /* Düğmelerin ÜSTÜNE koy: hata mesajı "Ödemeye geç"in altında kalırsa
     kullanıcı önce düğmeyi görüp tekrar basıyor, sebebi hiç okumuyor. */
  const nav = hedef.querySelector('.wnav');
  if (nav) hedef.insertBefore(kutu, nav); else hedef.appendChild(kutu);
  if (kutu.scrollIntoView) kutu.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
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
  const eslesme = [
    ['Telefon', 'gsmNumber'],
    ['TCKN', 'identityNumber'],
    ['ad ve soyad', 'contactName'],
    ['adresi', 'address'],
  ].find((c) => mesaj.includes(c[0]));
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

/* ⚠️⚠️ ARTIK ÇAĞRILMIYOR — `/odeme` sayfası devraldı (gerekçe yukarıda).
   Silinmedi ki taşımanın neden yapıldığı ve gömülü kipin hangi tuzakları
   taşıdığı kayıtta kalsın. Geri açacaksan önce yukarıdaki üç maddeyi nasıl
   çözdüğünü yaz. */
async function eskiGomuluCheckout(packageId, btn) {
  const form = document.getElementById('billingProfileForm');
  if (!formGecerliMi(form)) return;
  const fields = new FormData(form);
  const billingProfile = Object.fromEntries(
    FATURA_ALAN_ADLARI.map((key) => [key, String(fields.get(key) || '').trim()])
  );
  /* Sihirbazı DONDUR: buradan sonra hiçbir yeniden çizim ekranı sıfırlamasın
     (gerekçe `odemeKilidi` tanımında). Durum yoklaması da duruyor. */
  odemeKilidi = true;
  clearTimeout(onboardingPollTimer);
  btn.disabled = true;
  const original = btn.textContent;
  btn.textContent = 'Checkout açılıyor…';
  try {
    const result = await api('/api/v1/billing/checkout', {
      method: 'POST',
      body: { packageId, billingProfile },
    });
    if (result.checkoutUrl) {
      window.location.href = result.checkoutUrl;
      return;
    }
    /* ⚠️ BAŞARIDA DA DÜĞMEYİ GERİ AÇ — eskiden burada `return` vardı ve düğme
       "Checkout açılıyor…" halinde DEVRE DIŞI kalıyordu. iyzico modalı kendi (×)
       düğmesiyle kapanabiliyor; kapandığında geriye tıklanamaz bir düğme kalıyor,
       kullanıcı ödemeyi ne sürdürebiliyor ne yeniden başlatabiliyordu. Modal
       zaten üstte duruyor, düğmeyi geri açmanın görsel maliyeti yok; ikinci
       tıklama `mountCheckoutForm` içinde sayfayı yenileyip temiz token alıyor.
       ⚠️ Hata toast'ı `else`e taşındı: `return` kaldırılıp düz bırakılırsa
          BAŞARILI bindirmeden sonra da "checkout adresi dönmedi" basılıyor. */
    if (result.checkoutFormContent) {
      mountCheckoutForm(result.checkoutFormContent);
      toast('Checkout formu açıldı.', 'ok');
    } else {
      /* iyzico 'success' döndü ama ne `checkoutUrl` ne `checkoutFormContent`
         verdi. Bu genelde abonelik planı referansının hesapta tanımsız
         olduğu durumda görülüyor. */
      toast('Ödeme sağlayıcısı checkout formu döndürmedi.', 'error');
      odemeHatasiGoster('Ödeme sağlayıcısı checkout formu döndürmedi (yanıt boş geldi). Abonelik planı referansı iyzico tarafında tanımlı olmayabilir.');
    }
  } catch (err) {
    toast(err.message, 'error');
    odemeHatasiGoster(err.message);
  }
  btn.disabled = false;
  btn.textContent = original;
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
      + step(2, "Injector'ı kurun", 'WordPress eklentisini (veya Cloudflare) kurup edge anahtarınızı girin; sitenize AI motorlarının okuduğu yapılandırılmış sinyaller (JSON-LD + llms.txt) eklenir.')
      + step(3, 'İlk taramayı başlatın', '“Atıf taraması başlat” ile işletmenizin AI cevaplarındaki güncel görünürlüğünü ölçün; bu sizin <b>taban (baseline)</b> skorunuzdur.')),

    card('📊 Panodaki rakamlar ne demek?',
      `<p><b>AI görünürlük %</b>: Markanızın, test edilen müşteri sorularına verilen AI cevaplarında anılma/atıf oranı. Yüksek = iyi.</p>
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

    card('🔌 Injector kurulumu',
      `<p>Injector, AI botlarının (JavaScript çalıştırmadan bile) gördüğü sinyalleri sitenize <b>sunucu tarafında</b> ekler:</p>
       <p>• <b>WordPress:</b> Site detayındaki <b>Kurulum</b> sekmesinden eklenti .zip'ini indirin, kurun, panelin verdiği API adresi / Tenant ID / Edge anahtarını girin. Ardından eklentideki <b>“Kurulum Doğrulama”</b> paneli API, anahtar, /llms.txt ve JSON-LD'nin canlı çalıştığını yeşil/sarı/kırmızı gösterir.</p>
       <p>• <b>Cloudflare:</b> Hazır Worker dosyası ve ayarlarla aynı sinyaller sunulur.</p>
       <p>Kurulum değerlerinizi her zaman site detayındaki <b>Kurulum</b> sekmesinde bulursunuz.</p>`),

    card('❓ Sık sorulanlar',
      `<p><b>Ne kadar sürede sonuç görürüm?</b> İçerik adımlarını uyguladıktan sonra genelde birkaç tarama içinde (1–2 hafta) görünürlükte hareket başlar; AI motorları içeriği zamanla işler.</p>
       <p><b>AI botları sitemi görüyor mu?</b> Bazı siteler farkında olmadan AI tarayıcılarını (GPTBot, ClaudeBot, Google-Extended) <code>robots.txt</code> ile engeller. <code>siteniz.com/robots.txt</code> dosyanızda bu botlar için engel olmadığından emin olun.</p>
       <p><b>llms.txt nedir?</b> Sitenizin AI'a yönelik sade bir “künye” dosyasıdır (<code>siteniz.com/llms.txt</code>); işletmenizi yapay zekânın kolay anlayacağı biçimde özetler.</p>
       <p><b>Verilerim güvende mi?</b> Injector sitenizi asla bozmaz (API erişilemezse zarifçe devre dışı kalır) ve yalnızca sizin yapılandırdığınız sinyalleri yayınlar.</p>`),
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

async function renderBilling() {
  chrome(true); refreshPlan();
  view().innerHTML = `${spinner('Billing yükleniyor…')}`;
  let data;
  try {
    data = await api('/api/v1/billing/status');
  } catch (err) {
    view().innerHTML = `<div class="text-red-300">${esc(err.message)}</div>`;
    return;
  }

  const packages = data.packages || [];
  /* ⚠️⚠️ TEST PAKETİ KART IZGARASINDAN SÜZÜLÜYOR. Katalogda olmak ZORUNDA
     (`startCheckout` paket kaydını bu listeden buluyor, bulamazsa ödeme
     sayfasının özeti boş kalır) ama normal ürün kartı gibi çizilmemeli:
     ₺100'e PRO veren bir kart, gerçek paketlerin yanında satılık görünürdü.
     Ayrı bir uyarı bloğunda gösteriliyor. */
  const testPaketleri = packages.filter((pkg) => pkg.testPaketi);
  const planPackages = packages.filter((pkg) => pkg.plan && !pkg.testPaketi);
  const currentPlan = data.workspace?.plan || 'FREE';
  const subscription = data.workspace?.billingSubscription || null;

  view().innerHTML = `
    <div class="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4 mb-6">
      <div>
        <h1 class="h1">Billing</h1>
        <div class="text-sm text-gray-500 mt-1">${esc(data.workspace?.name || 'Workspace')}</div>
      </div>
      <div class="glass rounded-2xl px-5 py-4 min-w-[220px]">
        <div class="text-xs text-gray-500">Mevcut plan</div>
        <div class="text-2xl font-bold text-white mt-1">${esc(currentPlan)}</div>
        <div class="text-xs text-cyan-300 mt-1">${esc(data.usage?.manualScans?.remaining ?? 0)} manuel tarama kaldı</div>
        <div class="text-[11px] text-gray-500 mt-1">${esc(data.usage?.sites?.used ?? 0)} / ${esc(data.usage?.sites?.limit ?? 0)} site kullanılıyor</div>
        ${subscription ? `<div class="text-[11px] text-gray-500 mt-1">Abonelik: ${esc(subscription.status)}</div>` : ''}
      </div>
    </div>

    <section class="mb-7">
      <div class="flex items-center justify-between gap-3 mb-3">
        <h2 class="text-sm font-semibold text-white">Fatura bilgileri</h2>
        <span class="text-[11px] text-gray-500">Yalnız ödeme sırasında Iyzico'ya iletilir</span>
      </div>
      <form id="billingProfileForm" class="card grid md:grid-cols-2 gap-4">
        ${faturaAlanlari()}
      </form>
    </section>

    <section class="mb-7">
      <div class="flex items-center justify-between gap-3 mb-3">
        <h2 class="text-sm font-semibold text-white">Aylık plan abonelikleri</h2>
      </div>
      <div class="grid md:grid-cols-3 gap-4">
        <!-- ⚠️⚠️ KADEME BAŞINA DEĞİL, KATALOGDAKİ HER PAKET. Eskiden
             ['FREE','PRO','AGENCY'] sabit listesi vardı ve her kademe için
             TEK paket aranıyordu. 08-10'da katalog landing'e eşitlenince üç
             paketin de kademesi PRO oldu; sonuç: panelde yalnız BİRİ
             görünüyordu (₺15.000 ve ₺20.000 hiç çizilmiyordu) ve AGENCY
             slotu boş kalıyordu. Satılabilir paketi gizlemek doğrudan gelir
             kaybı. Yeni paket eklendiğinde burada iş YOK — katalog tek kaynak. -->
        ${planCard('FREE', currentPlan, planPackages, subscription)}
        ${planPackages.map((pkg) => billingPackageCard(pkg, { currentPlan, subscription })).join('')}
      </div>
    </section>

    ${abonelikIptalBlogu(subscription)}

    ${testPaketleri.length ? `
    <section class="mb-7">
      <div class="card st-not st-not-wr">
        <div class="card-h">
          <div>
            <div class="t">Sembolik test paketleri</div>
            <div class="s">Ödeme hattının gerçekten para alıp almadığını denemek için. Gerçek müşteriye satılık değil.</div>
          </div>
          <span class="badge no">TEST</span>
        </div>
        ${testPaketleri.map((p) => {
          const yinelenen = p.billingType === 'SUBSCRIPTION';
          return `
        <div style="margin-bottom:14px">
          <div class="sub">
            ${esc(p.name)} · <b>₺${esc(p.priceTRY)}</b> ·
            ${yinelenen ? 'aylık <b>YİNELENEN</b> abonelik' : `tek çekim · ${esc(p.ayAdedi)} ay`} ·
            plan <b>${esc(p.plan)}</b>
          </div>
          <div class="tiny" style="margin:6px 0 8px">
            Kartından gerçekten ₺${esc(p.priceTRY)} çekilir.
            ${yinelenen ? '<b>Bu abonelik iptal edilmezse HER AY tekrar çeker.</b> Test bitince iyzico panelinden iptal et; yalnız bayrağı kapatmak yetmez.' : ''}
          </div>
          <button type="button" data-checkout-package="${esc(p.id)}" class="btn btn-danger">₺${esc(p.priceTRY)} ${yinelenen ? 'abonelik' : 'tek çekim'} testi başlat</button>
        </div>`;
        }).join('')}
        <div class="tiny">Yukarıdaki fatura bilgilerini doldurup başlat. Test bitince sunucuda <code>BILLING_TEST_PAKETI=false</code> yap.</div>
      </div>
    </section>` : ''}

    <section class="grid lg:grid-cols-3 gap-4">
      <div class="card">
        <div class="text-sm font-semibold text-white mb-3">Kullanım geçmişi</div>
        ${usageHistoryRows(data.recentUsage || [])}
      </div>
      <div class="card">
        <div class="text-sm font-semibold text-white mb-3">Kullanım rezervasyonları</div>
        ${reservationRows(data.recentReservations || [])}
      </div>
      <div class="card">
        <div class="text-sm font-semibold text-white mb-3">Ödeme geçmişi</div>
        ${paymentRows(data.recentPayments || [], packages)}
      </div>
    </section>`;

  view().querySelectorAll('[data-checkout-package]').forEach((btn) => {
    btn.onclick = () => startCheckout(btn.dataset.checkoutPackage, btn);
  });

  /* ⚠️⚠️ İPTAL GERİ ALINAMAZ, ONAY ŞART. Depodaki diğer yıkıcı işlemler
     (`logout-all`, hesap silme) de `confirm()` kullanıyor; aynı desen.
     ⚠️ Düğme çift tıklamaya kapatılıyor: iki istek gitse ikincisi zaten
        "zaten iptal edilmiş" döner (uç idempotent), ama kullanıcıya iki
        ayrı sonuç göstermenin anlamı yok.
     ⚠️ Başarıda ekran YENİDEN ÇİZİLİYOR: iptal düğmesi yerine "iptal edildi"
        bilgisi çıksın. Çizmezsek müşteri aynı düğmeye bakmaya devam eder ve
        iptalin işleyip işlemediğini anlayamaz. */
  const iptalBtn = view().querySelector('#abonelikIptalBtn');
  if (iptalBtn) {
    iptalBtn.onclick = async () => {
      if (!confirm('Aboneliğiniz iptal edilecek ve bir daha otomatik yenilenmeyecek.\n\nÖdediğiniz dönemin sonuna kadar tüm özellikleriniz açık kalır.\n\nDevam edilsin mi?')) return;
      iptalBtn.disabled = true;
      iptalBtn.textContent = 'İptal ediliyor…';
      try {
        const sonuc = await api('/api/v1/billing/subscription/cancel', { method: 'POST' });
        toast(sonuc?.message || 'Aboneliğiniz iptal edildi.', 'ok');
        await renderBilling();
      } catch (err) {
        /* ⚠️ Sağlayıcı çağrısı patlarsa sunucu yerel kaydı DEĞİŞTİRMİYOR, yani
           abonelik gerçekten sürüyor. Düğmeyi geri açmak doğru: müşteri
           tekrar deneyebilmeli. */
        toast(err.message, 'error');
        iptalBtn.disabled = false;
        iptalBtn.textContent = 'Aboneliği iptal et';
      }
    };
  }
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
  'citation-scanner-queue': 'Atıf taraması',
  'asset-generation-queue': 'Varlık üretimi',
  'comparison-queue': 'Rakip karşılaştırma',
};
function dlqOriginLabel(q) { return DLQ_ORIGIN_LABEL[q] || q || 'Bilinmeyen'; }

async function loadTenants() {
  try {
    // Portföy panosu (#6): skor + karşılaştırılabilir trend + deploy/drift uyarısı.
    const { tenants } = await api('/api/dashboard/portfolio');
    const el = $('#tenantList');
    if (!el) return;
    const summary = $('#portfolioSummary');
    if (summary) summary.innerHTML = portfolioSummaryHtml(tenants);
    if (!tenants.length) {
      el.innerHTML = `
        <div class="dashboard-empty">
          <span class="dashboard-empty-mark" aria-hidden="true">＋</span>
          <h3>İlk sitenizi ekleyin</h3>
          <p>AI motorlarındaki görünürlüğünüzü ölçmek ve rakiplerle karşılaştırmak için kurulumu başlatın.</p>
          <button type="button" class="dbtn dbtn-solid" data-empty-add-site>Site ekle</button>
        </div>`;
      el.querySelector('[data-empty-add-site]').onclick = () => $('#openOnboardingBtn')?.click();
      return;
    }
    el.innerHTML = `<div class="site-grid">${tenants.map(portfolioCard).join('')}</div>`;
  } catch (err) {
    const el = $('#tenantList'); if (el) el.innerHTML = `<div class="text-red-300 text-sm">${esc(err.message)}</div>`;
  }
}

function portfolioSummaryHtml(tenants = []) {
  const measured = tenants.filter((t) => typeof t.score === 'number');
  const average = measured.length
    ? Math.round(measured.reduce((sum, t) => sum + t.score, 0) / measured.length)
    : null;
  const improving = tenants.filter((t) => typeof t.comparableDelta === 'number' && t.comparableDelta > 0).length;
  const attention = tenants.filter((t) => t.deployNeeded || t.driftWarning || t.hasAlert).length;
  const latestScan = tenants
    .map((t) => t.lastScanAt ? new Date(t.lastScanAt).getTime() : 0)
    .filter(Number.isFinite)
    .reduce((latest, value) => Math.max(latest, value), 0);
  const metrics = [
    { label: 'Toplam site', value: tenants.length, note: tenants.length ? 'Aktif portföyünüz' : 'Henüz site eklenmedi', tone: 'neutral' },
    { label: 'Ort. görünürlük', value: average === null ? '—' : `%${average}`, note: measured.length ? `${measured.length} ölçülmüş site` : 'İlk tarama bekleniyor', tone: 'accent' },
    { label: 'Yükselen', value: improving, note: 'Önceki ölçüme göre', tone: improving ? 'positive' : 'neutral' },
    { label: 'Aksiyon bekleyen', value: attention, note: latestScan ? `Son tarama ${timeAgo(latestScan)}` : 'Uyarı ve kurulumlar', tone: attention ? 'warning' : 'positive' },
  ];
  return metrics.map((metric) => `
    <div class="dashboard-metric metric-${metric.tone}">
      <div class="dashboard-metric-top">
        <span>${esc(metric.label)}</span>
        <i aria-hidden="true"></i>
      </div>
      <strong>${esc(metric.value)}</strong>
      <small>${esc(metric.note)}</small>
    </div>`).join('');
}

function operationLabel(operation) {
  /* ⚠️ Bu eşleme İKİ ayrı sözlüğe hizmet ediyor: kullanım kayıtlarının
     `operation` alanı (MANUAL_SCAN…) ve admin iş listesinin `jobType` alanı
     (JobType enum). İkisinin de değerleri burada olmalı; eksik değer ham
     sabitle ekrana düşüyor (admin ekranı da olsa Türkçe konuşuyoruz).
     ⚠️ `SEO_CRAWL` + `ASSET_GEN` eklendi (08-14): ilki yeni JobType değeri,
        ikincisi zaten vardı ve bu listede unutulmuştu. */
  const labels = {
    ONBOARDING: 'Site ekleme',
    MANUAL_SCAN: 'Manuel atıf taraması',
    SCHEDULED_SCAN: 'Zamanlanmış atıf taraması',
    CITATION_SCAN: 'Atıf taraması',
    COMPARISON: 'Rakip karşılaştırma',
    ASSET_GEN: 'Varlık üretimi',
    SEO_CRAWL: 'Teknik SEO taraması',
  };
  return labels[operation] || operation || 'İşlem';
}

function reservationStatus(status) {
  if (status === 'CONSUMED') return { text: 'Tamamlandı', cls: 'text-emerald-300 bg-emerald-500/10' };
  if (status === 'RELEASED') return { text: 'İade edildi', cls: 'text-amber-300 bg-amber-500/10' };
  return { text: 'Kuyrukta', cls: 'text-cyan-300 bg-cyan-500/10' };
}

/* ⚠️⚠️ ENUM'UN TAMAMI OLMAK ZORUNDA (`prisma/schema.prisma` → JobType).
   Eşleme eksik kalırsa `jobStatusBadge`in kardeşi olan `jobTypeLabel` ham
   sabiti ekrana basıyor: bu dosyada aynı sınıf Boost durum rozetinde bir kez
   yaşandı (`GENERATED` çevrilmeden çıkıyordu).
   ⚠️ `SEO_CRAWL` 08-14'te eklendi: "SEO Danışmanlığı" paketinde haftalık nöbet
      atıf taraması yerine teknik SEO taraması kuyruğa alıyor. Bu satır olmadan
      o paketin müşterisi "Son işlemler" listesinde HER HAFTA `SEO_CRAWL`
      görürdü, yani panelin İngilizce sistem sabiti bastığı tek yer olurdu. */
const JOB_TYPE_LABEL = {
  ONBOARDING: 'Site ekleme',
  CITATION_SCAN: 'Atıf taraması',
  ASSET_GEN: 'Varlık üretimi',
  COMPARISON: 'Rakip karşılaştırma',
  SEO_CRAWL: 'Teknik SEO taraması',
  STUDIO_AI_WRITE: 'Studio icerik uretimi',
};
function jobTypeLabel(t) { return JOB_TYPE_LABEL[t] || t; }
function jobStatusBadge(s) {
  const m = {
    PENDING: { t: 'Kuyrukta', cls: 'text-gray-300 bg-white/10' },
    ACTIVE: { t: 'İşleniyor', cls: 'text-cyan-300 bg-cyan-500/10' },
    COMPLETED: { t: 'Tamamlandı', cls: 'text-emerald-300 bg-emerald-500/10' },
    FAILED: { t: 'Başarısız', cls: 'text-rose-300 bg-rose-500/10' },
    PAUSED: { t: 'Duraklatıldı', cls: 'text-amber-300 bg-amber-500/10' },
  };
  return m[s] || { t: s, cls: 'text-gray-300 bg-white/10' };
}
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

let operationsTimer = null;
// Tüm işlemler (site ekleme / atıf taraması / karşılaştırma) — iş takibinden.
// Aktif iş varken birkaç saniyede bir kendini tazeler (canlı ilerleme).
async function loadOperations() {
  const el = $('#operationList');
  if (!el) return;
  try {
    const { operations = [] } = await api('/api/dashboard/operations');
    if (!operations.length) {
      el.innerHTML = `
        <section class="dashboard-operations">
          <div class="dashboard-panel-head">
            <div><span>Aktivite</span><h2>Son işlemler</h2></div>
            <span class="badge neutral">Sakin</span>
          </div>
          <div class="dashboard-operations-empty">Henüz bir işlem yok. İlk taramanız başladığında ilerlemeyi burada göreceksiniz.</div>
        </section>`;
      return;
    }
    const live = operations.some((o) => o.status === 'PENDING' || o.status === 'ACTIVE');
    el.innerHTML = `
      <section class="dashboard-operations">
        <div class="dashboard-panel-head">
          <div><span>Aktivite</span><h2>Son işlemler</h2></div>
          <div class="dashboard-live ${live ? 'is-live' : ''}"><i></i>${live ? 'Canlı' : 'Güncel'}</div>
        </div>
        <div class="dashboard-operation-list">
          ${operations.slice(0, 12).map((o) => {
            const b = jobStatusBadge(o.status);
            const link = o.tenantId ? `/tenant/${o.tenantId}` : '/dashboard';
            const failed = o.status === 'FAILED' || o.status === 'PAUSED';
            const reason = failed && o.error ? friendlyError(o.error) : '';
            return `<a href="${link}" class="dashboard-operation-row">
              <span class="dashboard-operation-icon ${String(o.status || '').toLowerCase()}" aria-hidden="true"></span>
              <div class="dashboard-operation-copy">
                <strong>${esc(jobTypeLabel(o.jobType))}${o.tenantName ? ` · ${esc(o.tenantName)}` : ''}</strong>
                <small>${esc(timeAgo(o.updatedAt))}</small>
                ${reason ? `<p title="${esc(o.error)}">${esc(reason)}</p>` : ''}
              </div>
              <span class="dashboard-operation-status status-${String(o.status || '').toLowerCase()}">${b.t}</span>
            </a>`;
          }).join('')}
        </div>
      </section>`;
    // Canlı tazeleme: aktif iş varsa ve hâlâ panoda isek tekrar yokla.
    if (operationsTimer) { clearTimeout(operationsTimer); operationsTimer = null; }
    if (live && location.pathname === '/dashboard') {
      operationsTimer = setTimeout(loadOperations, 4000);
    }
  } catch {
    el.innerHTML = '';
  }
}

/* Onboarding asenkron: yeni tenant görünene kadar birkaç kez yokla.
   ⚠️⚠️ BU YOKLAYICI YALNIZ ESKİ `renderDashboard()` EKRANINDA İŞE YARAR.
      `loadTenants` → `#tenantList`, `loadOperations` → `#operationList`; iki
      kimlik de YENİ panelde YOK, ikisi de `if (!el) return` ile sessizce
      no-op ediyor. 08-14'e kadar `submitOnboardingWizard` buna güveniyordu
      ("panel 5 saniyede bir tazelenir") ve kullanıcı kurulumdan sonra boş
      panele düşüyordu. Yeni panelin karşılığı: `kurulumIzleyicisiniIsle`.
      Buraya yeni bir çağrı eklemeden önce hedef DOM'un var olduğunu doğrula. */
function pollTenants() {
  let n = 0;
  const tick = async () => {
    n += 1;
    await loadTenants();
    await loadOperations();
    if (n < 6) setTimeout(tick, 5000);
  };
  setTimeout(tick, 4000);
}

// Ajans portföy kartı (#6): skor + karşılaştırılabilir trend + son tarama + alarm rozetleri.
function portfolioCard(t) {
  const numericScore = typeof t.score === 'number' ? Math.max(0, Math.min(100, Math.round(t.score))) : null;
  const score = numericScore === null ? '—' : `%${numericScore}`;
  const delta = typeof t.comparableDelta === 'number' ? Math.round(t.comparableDelta) : null;
  const deltaClass = delta > 0 ? 'is-up' : delta < 0 ? 'is-down' : 'is-flat';
  const deltaLabel = delta === null ? 'Karşılaştırma yok' : `${delta > 0 ? '↑ +' : delta < 0 ? '↓ ' : '→ '}${delta} puan`;
  const badges = [];
  if (t.deployNeeded) badges.push('<span class="site-alert is-critical">Kurulum tamamlanmalı</span>');
  if (t.driftWarning) badges.push('<span class="site-alert is-warning">Sorgu seti değişti</span>');
  if (t.hasAlert) badges.push('<span class="site-alert is-warning">Yeni uyarı</span>');
  const state = t.deployNeeded
    ? { label: 'Kurulum gerekli', cls: 'needs-setup' }
    : numericScore === null
      ? { label: 'Tarama bekliyor', cls: 'waiting' }
      : { label: 'Aktif', cls: 'active' };
  const name = t.name || domainLabel(t.url) || 'İsimsiz site';
  const initial = name.trim().charAt(0).toLocaleUpperCase('tr-TR') || 'G';
  const tenantKey = encodeURIComponent(t.slug || t.id);
  return `
    <a href="/tenant/${tenantKey}" class="site-card">
      <div class="site-card-head">
        <div class="site-identity">
          <span class="site-avatar">${esc(initial)}</span>
          <div class="min-w-0">
            <h3>${esc(name)}</h3>
            <p>${esc(domainLabel(t.url))}</p>
          </div>
        </div>
        <span class="site-state ${state.cls}"><i></i>${state.label}</span>
      </div>
      <div class="site-card-metrics">
        <div class="site-score-ring" style="--score:${numericScore || 0}">
          <div><strong>${score}</strong><span>görünürlük</span></div>
        </div>
        <div class="site-card-data">
          <div>
            <span>Değişim</span>
            <strong class="${deltaClass}">${esc(deltaLabel)}</strong>
          </div>
          <div>
            <span>Son tarama</span>
            <strong>${t.lastScanAt ? esc(dateShortTR(t.lastScanAt)) : 'Henüz yok'}</strong>
          </div>
        </div>
      </div>
      <div class="site-card-foot">
        <div class="site-card-tags">
          ${badges.length ? badges.join('') : `<span class="site-type">${esc(t.businessType || 'Web sitesi')}</span>`}
        </div>
        <span class="site-card-link">Analizi aç <b aria-hidden="true">→</b></span>
      </div>
    </a>`;
}

function dateShortTR(v) {
  if (!v) return '—';
  try {
    return new Intl.DateTimeFormat('tr-TR', { day: '2-digit', month: 'short' }).format(new Date(v));
  } catch {
    return '—';
  }
}

function signedPoints(value) {
  if (typeof value !== 'number') return '—';
  const rounded = Math.round(value);
  if (rounded > 0) return `+${rounded}`;
  return String(rounded);
}

function trendBadge(item) {
  const delta = typeof item?.delta === 'number' ? Math.round(item.delta) : 0;
  if (item?.direction === 'new') return { label: `Yeni +${delta}`, cls: 'text-cyan-300 bg-cyan-500/10 border-cyan-400/20' };
  if (item?.direction === 'up') return { label: `${signedPoints(delta)} puan`, cls: 'text-emerald-300 bg-emerald-500/10 border-emerald-400/20' };
  if (item?.direction === 'down') return { label: `${signedPoints(delta)} puan`, cls: 'text-red-300 bg-red-500/10 border-red-400/20' };
  return { label: '0 puan', cls: 'text-gray-400 bg-white/5 border-white/10' };
}

/* UYARI: `rakipCizgisi` (08-15): rakip serisi sunucuda ölçüm yokken 0'a düşüyor ve
   grafikte tabana yapışık turuncu bir çizgi olarak çiziliyordu; bu, ölçülmüş
   bir "rakipler sıfır" sonucu gibi okunuyor. Ölçüm yoksa çizgi de nokta da
   çizilmiyor (efsane satırı çağıran tarafta zaten koşullu). */
function visibilityTimelineChart(weeks, rakipCizgisi) {
  const points = Array.isArray(weeks) ? weeks : [];
  if (!points.length) {
    return `<div class="h-[260px] rounded-xl border border-white/5 bg-white/[0.03] flex items-center justify-center text-sm text-gray-500">İlk tarama tamamlandığında haftalık grafik burada görünecek.</div>`;
  }

  const width = 720;
  const height = 240;
  const pad = { left: 44, right: 24, top: 18, bottom: 42 };
  const innerWidth = width - pad.left - pad.right;
  const innerHeight = height - pad.top - pad.bottom;
  const xFor = (index) => pad.left + (points.length === 1 ? innerWidth / 2 : (innerWidth * index) / (points.length - 1));
  const yFor = (value) => pad.top + innerHeight - (Math.max(0, Math.min(100, Number(value) || 0)) / 100) * innerHeight;
  const pathFor = (key) => points.map((point, index) => `${xFor(index).toFixed(1)},${yFor(point[key]).toFixed(1)}`).join(' ');
  const grid = [0, 25, 50, 75, 100].map((tick) => {
    const y = yFor(tick);
    return `<g>
      <line x1="${pad.left}" y1="${y.toFixed(1)}" x2="${width - pad.right}" y2="${y.toFixed(1)}" stroke="rgba(255,255,255,.07)" />
      <text x="12" y="${(y + 4).toFixed(1)}" fill="rgba(156,163,175,.85)" font-size="11">%${tick}</text>
    </g>`;
  }).join('');
  const labels = points.map((point, index) => {
    const x = xFor(index);
    const show = points.length <= 6 || index === 0 || index === points.length - 1 || index % 2 === 0;
    if (!show) return '';
    return `<text x="${x.toFixed(1)}" y="${height - 12}" text-anchor="middle" fill="rgba(156,163,175,.85)" font-size="11">${esc(point.label || dateShortTR(point.weekStart))}</text>`;
  }).join('');
  const clientDots = points.map((point, index) =>
    `<circle cx="${xFor(index).toFixed(1)}" cy="${yFor(point.clientScore).toFixed(1)}" r="4" fill="#22d3ee" stroke="#071014" stroke-width="2"><title>${esc(point.label || '')}: ${pct(point.clientScore)}</title></circle>`).join('');
  const competitorDots = rakipCizgisi ? points.map((point, index) =>
    `<circle cx="${xFor(index).toFixed(1)}" cy="${yFor(point.avgCompetitorScore).toFixed(1)}" r="3.5" fill="#f59e0b" stroke="#071014" stroke-width="2"><title>${esc(point.label || '')}: ${pct(point.avgCompetitorScore)}</title></circle>`).join('') : '';

  return `<div class="rounded-xl border border-white/5 bg-white/[0.03] p-3 overflow-x-auto">
    <svg class="min-w-[620px] w-full h-[260px]" viewBox="0 0 ${width} ${height}" role="img" aria-label="Haftalık AI görünürlük grafiği">
      ${grid}
      ${rakipCizgisi ? `<polyline points="${pathFor('avgCompetitorScore')}" fill="none" stroke="#f59e0b" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" opacity=".9" />` : ''}
      <polyline points="${pathFor('clientScore')}" fill="none" stroke="#22d3ee" stroke-width="4" stroke-linecap="round" stroke-linejoin="round" />
      ${competitorDots}
      ${clientDots}
      ${labels}
    </svg>
  </div>`;
}

function weeklySummaryPanel(summary) {
  const bullets = Array.isArray(summary?.bullets) ? summary.bullets : [];
  return `<div>
    <div class="text-sm font-semibold text-white">${esc(summary?.title || 'Bu hafta ne değişti?')}</div>
    <div class="space-y-2 mt-3">
      ${bullets.map((item) => `<div class="text-xs text-gray-300 bg-white/5 border border-white/5 rounded-lg px-3 py-2">${esc(item)}</div>`).join('') || '<div class="text-xs text-gray-500">Özet için yeterli veri yok.</div>'}
    </div>
  </div>`;
}

function queryChangeRows(items) {
  const rows = Array.isArray(items) ? items : [];
  if (!rows.length) return '<div class="text-sm text-gray-500">Sorgu değişimi için en az iki tarama gerekiyor.</div>';

  return `<div class="space-y-2">
    ${rows.slice(0, 6).map((item) => {
      const badge = trendBadge(item);
      const previous = typeof item.previousScore === 'number' ? pct(item.previousScore) : '—';
      return `<div class="rounded-xl border border-white/5 bg-white/5 px-3 py-2">
        <div class="flex items-start justify-between gap-3">
          <div class="min-w-0">
            <div class="text-xs text-gray-200 truncate">${esc(item.query)}</div>
            <div class="text-[11px] text-gray-500 mt-0.5">${previous} -> ${pct(item.currentScore)} · ${esc(item.currentRuns || 0)} koşu</div>
          </div>
          <span class="shrink-0 text-[10px] rounded border px-2 py-0.5 ${badge.cls}">${esc(badge.label)}</span>
        </div>
      </div>`;
    }).join('')}
  </div>`;
}

