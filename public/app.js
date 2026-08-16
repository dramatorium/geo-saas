/* Okami — Panel (no-build, vanilla ES module). Mevcut JSON API'ye JWT ile konuşur. */

// ───────────────────────── Durum & depolama ─────────────────────────
const TOKEN_KEY = 'geo_token';
const ROLE_KEY = 'geo_role';
const REFRESH_KEY = 'geo_refresh';
const THEME_KEY = 'geo_theme';
const store = {
  get token() { return localStorage.getItem(TOKEN_KEY); },
  set token(v) { v ? localStorage.setItem(TOKEN_KEY, v) : localStorage.removeItem(TOKEN_KEY); },
  get role() { return localStorage.getItem(ROLE_KEY); },
  set role(v) { v ? localStorage.setItem(ROLE_KEY, v) : localStorage.removeItem(ROLE_KEY); },
  get refreshToken() { return localStorage.getItem(REFRESH_KEY); },
  set refreshToken(v) { v ? localStorage.setItem(REFRESH_KEY, v) : localStorage.removeItem(REFRESH_KEY); },
  /* Sihirbaz kaydı da siliniyor: sessionStorage sekmeye bağlı, aynı sekmede
     çıkış yapıp BAŞKA biri giriş yaparsa öncekinin site/marka bilgisi yarım
     kalmış bir sihirbaz olarak karşısına çıkardı. Fonksiyon bildirimi olduğu
     için burada (tanımından önce) çağrılabiliyor.

     FATURA İSTEĞİ DE SİLİNİYOR (08-15 denetim bulgusu, AĞIR). Aynı gerekçe
     buraya yazılmıştı ama yalnız sihirbaz kaydına uygulanmıştı; asıl hassas
     kayıt kapsam dışında kalmıştı. `okami:odeme-istegi` içinde fatura profili
     duruyor: TCKN/VKN, ad soyad, AÇIK ADRES, telefon. Çıkışta silinmediği ve
     `faturaFormunuDoldur` yalnız 45 dakikalık tazeliğe baktığı için ölçülen
     senaryo şuydu: A ödeme başlatır, çıkış yapar (aynı sekme, aynı belge,
     `navigate` pushState); 45 dakika içinde B aynı sekmede giriş yapıp
     Faturalandırma ekranını açar ve formda A'nın TCKN'sini, adını, açık
     adresini ve telefonunu görür. Devtools gerekmiyor.
     Paylaşılan iş istasyonu, ajans, demo dizüstü ve ekran paylaşımı gerçek
     ortamlar. TCKN üçüncü kişiye hiçbir koşulda gösterilmemeli. */
  clear() {
    localStorage.removeItem(TOKEN_KEY); localStorage.removeItem(ROLE_KEY); localStorage.removeItem(REFRESH_KEY);
    sihirbazDurumunuSil();
    odemeIsteginiSil();
    /* Kapatılmış uyarı işaretleri kullanıcıya değil TARAYICIYA bağlıydı ve
       anahtarın içinde tenant kimliği yazıyor (`geo_anomaly_dismiss_<id>`).
       Aynı sekmede giriş yapan sonraki kişi öncekinin tenant kimliklerini
       görüyordu. Bedeli yalnız bir kez daha kapatılacak bir bant.
       ADS DAMGASI (`okami:ads-donusum`) BİLEREK DURUYOR: o liste aynı ödemenin
       Google'a ikinci kez sayılmasını engelliyor ve çıkışta silinseydi
       yeniden giriş yapan kullanıcı dönüşümü çift saydırabilirdi. İçinde
       yalnız opak ödeme kimlikleri var, kişisel veri yok. */
    try {
      /* ÖDEME DÖNÜŞ İŞARETİ DE SİLİNİYOR (08-15 denetim bulgusu). 45 dakika
         ömürlü ve `{t, paket}` tutuyor; `route()` onu okuyup sihirbazın ödeme
         adımını açıyor. Çıkışta kalınca ölçülen sonuç: A ödeme oturumu açıp
         vazgeçer ve çıkar, aynı tarayıcıda giriş yapan B panel yerine A'nın
         seçtiği paketin "Aboneliğini başlat" ekranını görüyordu. Kişisel veri
         taşımıyor ama B'ye hiç seçmediği bir paketi ve fiyatı gösteriyor.
         Ads damgasının bilerek kalma gerekçesi buraya UYMUYOR: bu işaret çift
         sayımı değil akış yönlendirmesini besliyor. */
      localStorage.removeItem('okami:odeme-donus');
      for (const anahtar of Object.keys(localStorage)) {
        if (anahtar.startsWith('geo_anomaly_dismiss_')) localStorage.removeItem(anahtar);
      }
    } catch { /* özel mod: zaten yazılamamıştır */ }
  },
};
function currentUserId() {
  const t = store.token;
  if (!t) return null;
  try {
    const part = t.split('.')[1];
    if (!part) return null;
    const json = JSON.parse(atob(part.replace(/-/g, '+').replace(/_/g, '/')));
    return json.sub || null;
  } catch { return null; }
}
const actionPayloads = new Map();
const installDownloadPayloads = new Map();
/* ⚠️⚠️ `sozlesme` VE `rehber` BU DESENDEN ÇIKARILDI (08-14 denetim bulgusu).
   İkisi de listedeydi ve aşağıdaki tıklama yakalayıcısı onları SPA rotası
   sanıp `navigate()` ile yakalıyordu; `route()` de Express'teki eski
   `renderTerms()` / `renderGuide()` metnini basıyordu. Sonuç ölçüldü: aynı
   `/sozlesme` adresinde İKİ FARKLI Kullanım Şartları metni vardı, hangisini
   göreceğin giriş yoluna bağlıydı (panelden tıklarsan eski Express metni,
   adres çubuğuna yazarsan Next sürümü). Yasal metinde bu ayrışma kabul
   edilemez.
   ⚠️ Tek gerçek NEXT sürümü: üretimde Caddy bu iki yolu `@express` eşleyicisine
      KOYMUYOR, yani istek `landing:3100`e gidiyor ve `landing/src/app/sozlesme`
      + `landing/src/app/rehber` sayfaları basılıyor. Desenden çıkınca panel
      içindeki bağlantılar da tam sayfa gezinme yapıyor ve oraya düşüyor.
   ⚠️ Express'teki `renderTerms()` / `renderGuide()` artık ÖLÜ KOD: yalnız
      doğrudan `localhost:3000/sozlesme` açılırsa çalışır (yerel geliştirme).
      Silmedim çünkü Next tarafı düşerse tek yedek onlar; ama metni onlarda
      DEĞİL Next'te güncelle, yoksa ayrışma geri gelir. */
/* `kurulum` EKLENDİ (08-15): sihirbazın kendi adresi. Gerekçenin tamamı
   `sihirbazAdresiniKoru()` üstünde; burada olmak zorunda, yoksa panel içinden
   `/kurulum`a giden bağlantı SPA rotası sayılmaz ve tam sayfa gezinme yapar. */
const APP_ROUTE_PATTERN = /^\/(?:login|register|forgot-password|resend-verification|verify-email|reset-password|dashboard|admin|billing|tenant|kurulum)(?:\/|$)/;

function isAppRoutePath(pathname) {
  return APP_ROUTE_PATTERN.test(pathname);
}

function navigate(path, { replace = false } = {}) {
  const target = String(path || '/dashboard');
  history[replace ? 'replaceState' : 'pushState'](null, '', target);
  route();
}

function normalizeLegacyRoute() {
  if (location.hash.startsWith('#/')) {
    const legacy = location.hash.slice(1);
    const target = legacy === '/'
      ? '/dashboard'
      : legacy.startsWith('/?')
        ? `/dashboard${legacy.slice(1)}`
        : legacy;
    history.replaceState(null, '', target);
    return;
  }
  if (location.pathname.endsWith('/app.html')) {
    history.replaceState(null, '', store.token ? '/dashboard' : '/login');
  }
}

const themeStore = {
  get value() {
    try {
      const saved = localStorage.getItem(THEME_KEY);
      if (saved === 'light' || saved === 'dark') return saved;
      return window.matchMedia?.('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
    } catch {
      return 'dark';
    }
  },
  set value(v) {
    try { localStorage.setItem(THEME_KEY, v); } catch { /* tema tercihi kaydedilemeyebilir */ }
  },
};

// ───────────────────────── API istemcisi ─────────────────────────
// Access token kısa ömürlü; 401'de refresh token ile BİR KEZ sessizce yenilenir.
// Paralel 401'ler tek yenileme paylaşır (refreshInFlight). /refresh ham fetch
// kullanır → api() özyinelemesi yok.
let refreshInFlight = null;
function tryRefreshToken() {
  if (!store.refreshToken) return Promise.resolve(false);
  if (!refreshInFlight) {
    refreshInFlight = (async () => {
      try {
        const res = await fetch('/api/auth/refresh', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ refreshToken: store.refreshToken }),
        });
        if (!res.ok) return false;
        const data = await res.json().catch(() => null);
        if (!data?.token) return false;
        store.token = data.token;
        if (data.refreshToken) store.refreshToken = data.refreshToken;
        if (data.role) store.role = data.role;
        return true;
      } catch { return false; }
    })().finally(() => { refreshInFlight = null; });
  }
  return refreshInFlight;
}

async function api(path, { method = 'GET', body, auth = true, _retry = false } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (auth && store.token) headers.Authorization = `Bearer ${store.token}`;
  const res = await fetch(path, { method, headers, body: body ? JSON.stringify(body) : undefined });
  let data = null;
  try { data = await res.json(); } catch { /* boş gövde olabilir */ }
  if (res.status === 401 && auth) {
    // Süresi dolan access token'ı bir kez sessizce yenile + isteği tekrar dene.
    if (!_retry && store.refreshToken && await tryRefreshToken()) {
      return api(path, { method, body, auth, _retry: true });
    }
    store.clear(); navigate('/login', { replace: true }); throw new Error('Oturum süresi doldu, tekrar giriş yapın.');
  }
  if (!res.ok) {
    const error = new Error(data?.message || `İstek başarısız (HTTP ${res.status})`);
    error.status = res.status;
    /* ⚠️ KOD İKİ YERDE OLABİLİR: errorHandler kodu `trace.details.code` altına
       yazıyor, düz `data.code` DEĞİL. Yalnız `data.code` okunduğu sürece
       `err.code` her zaman null kalıyordu ve arayan taraf 403'ün sebebini
       (doğrulanmamış e-posta mı, yetki reddi mi) ayırt edemiyordu. */
    error.code = data?.code || data?.trace?.details?.code || null;
    /* ⚠️ AYRINTILAR DA TAŞINIYOR (08-14): sunucu `AppError(msg, status, details)`
       ile yapısal bilgi gönderiyor ve `errorHandler` onu `trace.details` altına
       yazıyor. İstemci yalnız `message`ı okuduğu için 402'de KALAN KOTA
       (`details.usage`) ve 429'da BEKLEME SÜRESİ (`details.retryAfterMinutes`)
       ekrana hiç ulaşmıyordu; kullanıcı "neden durdu, ne zaman tekrar
       deneyeyim" sorularının cevabını göremiyordu. */
    error.details = data?.trace?.details || null;
    /* ⚠️ SAĞLAYICININ KENDİ HATA METNİ (08-12). `iyzicoClient` başarısız
       istekte `providerMessage` (iyzico'nun `errorMessage`/`errorCode`)
       taşıyor ve `errorHandler` bunu `trace.details` altında istemciye
       GÖNDERİYOR — ama burada okunmadığı için ekranda hep genel
       "Ödeme sağlayıcısı isteği başarısız." yazıyordu ve checkout'un neden
       açılmadığı görülemiyordu. Artık asıl sebep de mesaja giriyor. */
    error.providerMessage = data?.trace?.details?.providerMessage || null;
    if (error.providerMessage) error.message = `${error.message} (${error.providerMessage})`;
    if (error.code === 'EMAIL_NOT_VERIFIED' && store.token) dogrulamaUyarisi();
    throw error;
  }
  return data;
}

/* ——— "E-POSTANI DOĞRULA" ŞERİDİ ———
   ⚠️⚠️ ÖLÇÜLMÜŞ BOŞLUĞUN KARŞILIĞI: kayıt denetleyicisi "doğrulama NON-BLOCKING,
      nag panelde" diye not düşmüş ama panelde öyle bir uyarı hiç yoktu. Sihirbaz
      biten doğrulanmamış kullanıcı panele düşünce `/api/dashboard/portfolio`
      403 dönüyor, ekranda tek kırmızı satır + sonsuza kadar dönen iskeletler
      kalıyordu; ne sebebi ne çıkışı görünüyordu.
   ⚠️ `api()` İÇİNDEN çağrılıyor, tek tek ekranlardan değil: hangi uç 403 verirse
      versin şerit çıksın, yeni ekran eklenince unutulmasın.
   ⚠️ Tek örnek: kimliğe bakıp erken dönüyor, yoksa her başarısız istek yeni bir
      şerit basardı. */
function dogrulamaUyarisi() {
  if (document.getElementById('dogrulamaSeridi')) return;
  const s = document.createElement('div');
  s.id = 'dogrulamaSeridi';
  s.setAttribute('role', 'status');
  /* ⚠️⚠️ ZEMİNSİZ (kullanıcı kararı 08-10: "arkaplanı olmasın sadece kırmızı
     yazı"). Önce koyu sarı bir şeritti; kullanıcı bandı fazla buldu.
     ⚠️⚠️ `pointer-events:none` ŞART — ŞERİT ZEMİNSİZ AMA HÂLÂ TAM GENİŞLİKTE
        VE `position:fixed`: görünmez bir dikdörtgen olarak sayfanın altındaki
        tıklamaları yutardı. Bu tam olarak aynı gün çerez şeridinde ölçülen
        kusurun ta kendisi (mobilde giriş düğmesi tıklanamıyordu) — orada
        şeridin zemini vardı ve en azından görülebiliyordu, burada görünmez
        bile olurdu. Bağlantı tekrar `auto`ya alınıyor ki tıklanabilsin.
     ⚠️ #ff6b6b: koyu panel yüzeyinde ölçülmüş güvenli kırmızı (`--neg`);
        `:root`taki açık tema kırmızısı (#b63d32) burada AA altında kalıyor. */
  s.style.cssText = 'position:fixed;left:0;right:0;bottom:0;z-index:60;pointer-events:none;display:flex;flex-wrap:wrap;gap:10px;align-items:center;justify-content:center;padding:12px 16px;color:#ff6b6b;font-size:13px;';
  /* METİN 08-14'TE YANLIŞLAŞTI, DÜZELTİLDİ. Şerit "panel verilerini görmek için
     gelen kutundaki bağlantıya tıkla" diyordu; oysa aynı gün panel uçlarının bir
     kısmı doğrulama zorunluluğundan bilerek gevşetildi. Doğrulanmamış kullanıcı
     paneli zaten görüyor, yani şerit olmayan bir engeli ilan ediyordu ve
     "tıkladım, hâlâ göremiyorum" sanısı üretiyordu.
     HANGİ UCUN GEVŞEK OLDUĞU BURAYA YAZILMIYOR (08-15 denetim bulgusu). Bu dosya
     derlenmeden servis ediliyor, yani liste kaydolan herkes için okunabilir bir
     keşif haritasıydı. Sunucu kapıyı gerçekten uyguluyor (atlatma değil), ama
     hiç deneme yapmadan öğrenilebilmesi gereksiz. Politikanın tamamı
     `middleware/auth.js` içinde ve orası tarayıcıya inmiyor.
     Aşağıdaki kullanıcıya basılan cümle sıkı işlemleri zaten sayıyor; aynı cümle
     Ayarlar > E-posta kartında da var, ikisi ayrışırsa kullanıcı hangisine
     bakarsa ona inanıyor. */
  s.innerHTML = 'E-posta adresin henüz doğrulanmadı; paneli kullanabilirsin ama şifre değiştirme, 2FA, ekip daveti ve hesap silme doğrulama isteyecek.'
    + ' <a href="/resend-verification" style="pointer-events:auto;color:#ff6b6b;text-decoration:underline;font-weight:600">Bağlantıyı yeniden gönder</a>';
  document.body.appendChild(s);
}

// ───────────────────────── UI yardımcıları ─────────────────────────
const $ = (sel) => document.querySelector(sel);
const view = () => $('#view');
function esc(s) { return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
function pct(v) { return typeof v === 'number' ? `%${Math.round(v)}` : '—'; }
function num(v) { return Math.round(Number(v) || 0).toLocaleString('tr-TR'); }
/**
 * KİŞİ baş harfleri: "Mehmet Demir" → MD.
 *
 * ⚠️ 08-01 HATA DÜZELTMESİ: eskiden `String(name).slice(0,2)` kullanılıyordu — bu adın
 * ilk İKİ KARAKTERİNİ alır, baş harflerini DEĞİL. "Mehmet Demir" → "ME" (olması gereken
 * "MD"), "Ali Veli" → "AL" ("AV" olmalı). Yalnızca bazı iki kelimeli adlarda TESADÜFEN doğru
 * çıkıyordu (K-a ile K.A. çakışıyor), o yüzden gözden kaçmıştı.
 *
 * Tek isimde ilk iki harf, e-postada yerel kısım kullanılır.
 * Büyütme `tr` yerelinde: Türkçe'de "i" → "İ", "ı" → "I" (varsayılan toUpperCase yanlış verir).
 */
function personInitials(value) {
  const raw = String(value ?? '').trim();
  if (!raw) return '?';
  const local = raw.includes('@') ? raw.split('@')[0] : raw;
  const parts = local.split(/[\s._-]+/).filter(Boolean);
  const pick = parts.length >= 2 ? parts[0][0] + parts[parts.length - 1][0] : local.slice(0, 2);
  return pick.toLocaleUpperCase('tr') || '?';
}
function aiPerformanceScore(visibility, readiness, trust, weights = {}) {
  if (typeof visibility !== 'number' || typeof readiness !== 'number') return null;
  const clamp = (value) => Math.min(100, Math.max(0, Number(value) || 0));
  const visibilityWeight = typeof weights.visibility === 'number' ? weights.visibility : 0.7;
  const readinessWeight = typeof weights.readiness === 'number' ? weights.readiness : 0.2;
  const trustWeight = typeof weights.trust === 'number' ? weights.trust : 0.1;
  return Math.round((
    clamp(visibility) * visibilityWeight
      + clamp(readiness) * readinessWeight
      + clamp(trust) * trustWeight
  ) * 100) / 100;
}
function dateTR(v) {
  if (!v) return '—';
  try {
    return new Intl.DateTimeFormat('tr-TR', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(v));
  } catch {
    return '—';
  }
}
/**
 * Panoya kopyala, TEK doğru yol.
 *
 * ⚠️⚠️ `navigator.clipboard.writeText` PROMISE DÖNDÜRÜYOR: senkron bir
 *    `try/catch` reddetmeyi YAKALAMAZ. Bu tuzağa `renderSetupCode` düşmüştü
 *    (kendi mini kopyalayıcısını yazmıştı) ve izin verilmeyen bağlamda
 *    kopyalama başarısızken bile "Kopyalandı." diyordu. Kopyalayan her yer
 *    buradan geçmeli.
 * ⚠️ `execCommand` yedeği ŞART: clipboard API yalnız güvenli bağlamda (https /
 *    localhost) ve kullanıcı hareketiyle çalışıyor.
 * ⚠️ `execCommand` DÖNÜŞ DEĞERİ okunuyor: false dönerse kopyalama olmamıştır,
 *    başarı toast'ı basmak yalan olur.
 */
async function copyText(value) {
  const text = String(value || '');
  if (!text) return false;
  try {
    await navigator.clipboard.writeText(text);
    toast('Kopyalandı.', 'ok');
    return true;
  } catch { /* izin yok / güvensiz bağlam: aşağıdaki yedek */ }
  let ok = false;
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    ok = document.execCommand('copy');
    ta.remove();
  } catch { ok = false; }
  toast(ok ? 'Kopyalandı.' : 'Kopyalanamadı; metni elle seçip kopyalayabilirsin.', ok ? 'ok' : 'error');
  return ok;
}
function downloadTextFile(filename, content, mime = 'text/plain;charset=utf-8') {
  const blob = new Blob([String(content || '')], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
async function downloadProtectedFile(path, filename) {
  const res = await fetch(path, { headers: store.token ? { Authorization: `Bearer ${store.token}` } : {} });
  if (!res.ok) {
    let data = null;
    try { data = await res.json(); } catch { /* binary/error body olabilir */ }
    throw new Error(data?.message || `İndirme başarısız (HTTP ${res.status})`);
  }
  const url = URL.createObjectURL(await res.blob());
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
function bindCopyButtons(root = document) {
  root.querySelectorAll('[data-copy-value]').forEach((btn) => {
    btn.onclick = () => copyText(btn.dataset.copyValue);
  });
}
function bindInstallDownloadButtons(root = document) {
  root.querySelectorAll('[data-install-download]').forEach((btn) => {
    btn.onclick = () => {
      const payload = installDownloadPayloads.get(btn.dataset.installDownload);
      if (!payload) {
        toast('İndirilecek dosya hazırlanamadı.', 'error');
        return;
      }
      downloadTextFile(payload.filename, payload.content, payload.mime);
    };
  });
  root.querySelectorAll('[data-protected-download]').forEach((btn) => {
    btn.onclick = async () => {
      btn.disabled = true;
      try {
        await downloadProtectedFile(btn.dataset.protectedDownload, btn.dataset.filename || 'download');
      } catch (err) {
        toast(err.message, 'error');
      }
      btn.disabled = false;
    };
  });
}
function toast(msg, kind = 'info') {
  const t = $('#toast');
  t.innerHTML = esc(msg);
  t.className = `fixed top-4 right-4 z-50 glass rounded-lg px-4 py-3 text-sm max-w-sm ${kind === 'error' ? 'text-red-300' : kind === 'ok' ? 'text-emerald-300' : 'text-gray-200'}`;
  t.classList.remove('hidden');
  clearTimeout(toast._t);
  toast._t = setTimeout(() => t.classList.add('hidden'), 4000);
}
// Tema ikonları. Panelin ikon dili Feather (zil/profil ile birebir: 18px, stroke, currentColor);
// ☀/☾ metin glifi 18px SVG'lerin yanında yabancı duruyordu. Eski kabuğun glif düğmesi olduğu gibi
// çalışmaya devam eder — SVG isteyen düğme `data-theme-icon-svg` taşır, diğerleri textContent alır.
const THEME_ICON_SUN = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/></svg>';
const THEME_ICON_MOON = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>';
function syncThemeControls(root = document) {
  const theme = document.documentElement.dataset.theme === 'light' ? 'light' : 'dark';
  root.querySelectorAll('[data-theme-toggle]').forEach((btn) => {
    const nextLabel = theme === 'dark' ? 'Aydınlık tema' : 'Koyu tema';
    btn.setAttribute('title', nextLabel);
    btn.setAttribute('aria-label', nextLabel);
    const icon = btn.querySelector('[data-theme-icon]');
    if (!icon) return;
    // İkon mevcut temayı değil, TIKLAYINCA GİDİLECEK temayı gösterir (etiketle aynı yön).
    if (icon.hasAttribute('data-theme-icon-svg')) icon.innerHTML = theme === 'dark' ? THEME_ICON_SUN : THEME_ICON_MOON;
    else icon.textContent = theme === 'dark' ? '☀' : '☾';
  });
}
function applyTheme(theme) {
  const normalized = theme === 'light' ? 'light' : 'dark';
  document.documentElement.dataset.theme = normalized;
  document.documentElement.classList.toggle('dark', normalized === 'dark');
  themeStore.value = normalized;
  syncThemeControls();
}
function toggleTheme() {
  applyTheme(document.documentElement.dataset.theme === 'light' ? 'dark' : 'light');
}
function bindThemeControls(root = document) {
  root.querySelectorAll('[data-theme-toggle]').forEach((btn) => {
    if (btn.dataset.themeBound) return;
    btn.dataset.themeBound = '1';
    btn.addEventListener('click', toggleTheme);
  });
  syncThemeControls(root);
}
function spinner(label = 'Yükleniyor…') {
  return `<div class="flex items-center gap-3 text-gray-400 py-10 justify-center"><span class="spin inline-block w-5 h-5 border-2 border-gray-600 border-t-cyan-400 rounded-full"></span> ${esc(label)}</div>`;
}
/* 07-27 kullanıcı "panel dışında karanlık mod olmayacak": auth (giriş/kayıt/şifre/davet) ve kayıt
   sihirbazı HER ZAMAN aydınlık render olur; karanlık mod yalnız panelde yaşar.
   ⚠️ Kullanıcının panel tercihi BOZULMAZ: burada yalnız DOM'a yazılır, themeStore'a (localStorage)
   DOKUNULMAZ — panele dönünce kaydedilmiş tema aynen geri gelir. */
function forceLightSurface() {
  document.documentElement.dataset.theme = 'light';
  document.documentElement.classList.remove('dark');
}
function restorePanelTheme() {
  const t = themeStore.value === 'dark' ? 'dark' : 'light';
  document.documentElement.dataset.theme = t;
  document.documentElement.classList.toggle('dark', t === 'dark');
  syncThemeControls();
}
function chrome(show) {
  restorePanelTheme();          // panel varsayılanı; auth/onboarding bunu hemen ardından ezer
  // Tam-genişlik kabı VARSAYILAN OLARAK KAPALI: chrome() her render'ın başında çalışır,
  // yalnız renderOverview() hemen ardından geri açar (bkz. app.html `#view.view-bleed`).
  // Böylece panelden başka bir ekrana geçince sınırlı kap kendiliğinden geri gelir.
  $('#view')?.classList.remove('view-bleed');
  $('#topbar').classList.toggle('hidden', !show);
  document.querySelector('.app-footer')?.classList.toggle('hidden', !show);
  $('#adminNav')?.classList.toggle('hidden', store.role !== 'ADMIN');
  // Admin sınırsızdır; billing menüsü gösterilmez.
  $('#billingNav')?.classList.toggle('hidden', store.role === 'ADMIN');
}

function routeParams() {
  return new URLSearchParams(location.search);
}

function authShell(content) {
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
          <!-- ⚠️⚠️ fbody SARMALAYICISI ŞART — kartın iç dolgusu ORADAN geliyor.
               Bu ekranlar içeriği doğrudan fcard'a koyuyordu, yani yatay dolgu
               YOKTU: kart 460px'e çıkarılınca giriş alanı ve düğme kartın
               kenarlarına yapıştı (kullanıcı bildirdi: "kart büyüt diğerlerini
               küçült"). Giriş ekranı bu sarmalayıcıyı zaten kullanıyordu —
               ikisi ayrışmıştı, hizalandı.
               ⚠️ İçeriği tekrar doğrudan fcard'a koyma; dolguyu fcard'a
                  eklemek de çözüm değil, giriş ekranında çift dolgu yapar. -->
          <div class="fbody">
            <a class="f-brand" href="/" aria-label="Okami"><img class="f-logo" src="/img/logo-okami-light.svg" alt="Okami" width="79" height="30"></a>
            ${content}
          </div>
        </div>
      </main>
    </div>`;
  bindThemeControls(view());
}

// ───────────────────────── Onboarding Wizard ─────────────────────────
const INSTALL_METHODS = {
  wordpress: 'WordPress',
  cloudflare: 'Cloudflare',
  manual: 'Manuel',
};

const BUSINESS_SECTORS = [
  'Yönetim danışmanlığı',
  'İş danışmanlığı',
  'Strateji danışmanlığı',
  'İnsan kaynakları danışmanlığı',
  'Kariyer danışmanlığı',
  'Eğitim danışmanlığı',
  'Yurt dışı eğitim danışmanlığı',
  'Göçmenlik danışmanlığı',
  'Gayrimenkul danışmanlığı',
  'Finans danışmanlığı',
  'Yatırım danışmanlığı',
  'Vergi danışmanlığı',
  'Sürdürülebilirlik danışmanlığı',
  'Bilgi teknolojileri danışmanlığı',
  'Siber güvenlik danışmanlığı',
  'Dijital dönüşüm danışmanlığı',
  'Pazarlama ajansı',
  'Reklam ajansı',
  'Dijital pazarlama',
  'SEO ajansı',
  'Sosyal medya ajansı',
  'Web tasarım ajansı',
  'Yazılım şirketi',
  'SaaS',
  'Mobil uygulama',
  'E-ticaret',
  'Muhasebe',
  'Mali müşavirlik',
  'Sigorta acentesi',
  'Banka ve finans',
  'Avukatlık bürosu',
  'Arabuluculuk',
  'Diş kliniği',
  'Özel klinik',
  'Doktor muayenehanesi',
  'Psikolog',
  'Diyetisyen',
  'Fizyoterapi',
  'Veteriner kliniği',
  'Eczane',
  'Güzellik salonu',
  'Kuaför ve berber',
  'Spor salonu',
  'Yoga ve pilates',
  'Restoran',
  'Kafe',
  'Pastane ve fırın',
  'Catering',
  'Otel ve konaklama',
  'Seyahat acentesi',
  'Turizm',
  'Emlak ofisi',
  'İnşaat şirketi',
  'Mimarlık',
  'İç mimarlık',
  'Dekorasyon',
  'Tadilat ve boya',
  'Elektrikçi',
  'Tesisatçı',
  'Temizlik şirketi',
  'Peyzaj',
  'Nakliyat ve lojistik',
  'Oto servis',
  'Oto kiralama',
  'Oto galeri',
  'Çiçekçi',
  'Market',
  'Mağaza ve perakende',
  'Mobilya',
  'Tekstil ve moda',
  'Kuyumcu',
  'Üretim ve sanayi',
  'Makine ve ekipman',
  'Gıda üretimi',
  'Tarım ve hayvancılık',
  'Özel okul',
  'Kurs ve eğitim merkezi',
  'Dil kursu',
  'Fotoğraf ve video',
  'Organizasyon ve etkinlik',
];

/* ⚠️⚠️ 'Tarama' ADIMI KALDIRILDI (08-14, kullanıcı: "kurulumdan sonra tarama
   gelmesin direkt panele yönlendirsin, panelde ise otomatik tarama olsun").
   Kurulum bitince `submitOnboardingWizard` panele geçiyor; tarama arka planda
   koşuyor ve panel onu gösteriyor.
   ⚠️ Sihirbazın 5. adım ekranı (`wizardStepContent` sonundaki tarama görünümü)
      ve `pollOnboardingStatus` SİLİNMEDİ: kullanıcı "yeni site ekle" akışında
      panel içinden sihirbazı tekrar açabiliyor ve orada hâlâ kullanılıyorlar.
      Kaldırılan tek şey KAYIT akışının sonundaki bekleme ekranı. */
const WIZARD_STEPS = ['Site', 'İşletme', 'Rakipler', 'Kurulum'];

let onboardingPollTimer = null;
/* ⚠️ Ödeme adımının paket özeti için. `/billing/status` katalogdan geliyor;
   fiyat İSTEMCİDE SABİT YAZILMIYOR — sunucu ne diyorsa o gösteriliyor.
   Buraya elle rakam yazma: bu projede fiyat sürüklenmesi iki kez oldu. */
let billingPaketleri = [];

/* ⚠️ "Ödemeye geç"e basıldığı andan itibaren sihirbazı dondurur (kullanıcı:
   "checkout sayfası sabit kalsın"). Donma olmadan durum yoklaması (4 sn'de
   bir) ve adım geçişleri ekranı sıfırlıyor. Yalnız `odemeyiAtla` açıyor,
   yani vazgeçen kullanıcı sıkışmıyor.
   ⚠️ TANIM BURADA, kullanıldığı yerin yanında DEĞİL: `renderOnboardingWizard`
      bu bayrağı okuyor ve dosyada çok daha yukarıda tanımlı. `let` geçici
      ölü bölge (TDZ) yarattığı için tanımı kullanımdan sonraya bırakmak,
      render'ın erken çağrıldığı bir senaryoda ReferenceError üretirdi. */
let odemeKilidi = false;
const onboardingWizard = {
  step: 1,
  url: '',
  normalizedUrl: '',
  reachable: null,
  businessName: '',
  sector: '',
  city: '',
  competitors: [],
  selectedCompetitorUrls: [],
  /* ——— KEŞİF KAPALI ≠ ADIM KAPALI (08-14 sunucu değişikliği) ———
     ⚠️⚠️ BU BAYRAĞIN ANLAMI DARALDI. Eskiden FREE'de `competitorsPerSite: 0`
        idi ve 403 gerçekten "rakip takibi yok" demekti; adım kapatılıyor,
        manuel alan hiç basılmıyordu. Artık FREE 1 rakip TAKİP EDEBİLİYOR,
        yalnız adayları BİZİM bulmamız ücretli (`competitorDiscovery`, istek
        başına arama destekli LLM çağrısı). Yani 403 bugün şunu söylüyor:
        "otomatik bulma kapalı", "rakip giremezsin" DEĞİL.
     ⚠️ Adımı kapalı göstermeye devam etseydik, ücretsiz kullanıcı hakkı olan
        1 rakibi hiç giremezdi (sunucu elle girileni kabul ediyor). */
  rakipKapali: false,
  /* Kaç rakip takip edilebilir; 403'ün gövdesinden (`details.limits.
     competitorsPerSite`) okunuyor, İSTEMCİDE SABİT YAZILMIYOR.
     ⚠️ null = bilinmiyor (yanıt alan taşımıyor): o hâlde sayı basmıyoruz,
        uydurmuyoruz. Bu dosyanın her yerindeki kural. */
  rakipHakki: null,
  /* Kayıt yanıtı "doğrulama e-postası gönderilemedi" dediyse true; sihirbaz
     her adımda kalıcı bir uyarı satırı basıyor. */
  epostaGitmedi: false,
  installMethod: 'wordpress',
  loading: false,
  loadingCompetitors: false,
  trackerId: '',
  status: null,
  /* ——— SEÇİLEN PAKET (landing'den gelir) ———
     ⚠️ `/register?paket=<id>` ile taşınıyor. Doluysa sihirbazın SONUNA bir
        "Ödeme" adımı ekleniyor; boşsa akış eskisi gibi panelle bitiyor
        (ücretsiz kademe). Kimlik `config/plans.js`teki paket id'si. */
  paket: '',
  odemeBekliyor: false,
  /* Ödeme TAMAMLANDI (dönüşte set edilir). Adım çubuğunda 'Hesap' ve 'Ödeme'
     tikli görünsün ve içerik SİTE adımından devam etsin diye. */
  odendi: false,
  /* ——— HESAP ADIMINDAN TAŞINAN FATURA ALANLARI ———
     ⚠️ Hesap adımı zaten ad soyad ve telefon topluyor (User.name / User.phone).
        Ödeme adımı aynı ikisini boş kutuyla TEKRAR soruyordu; kullanıcı aynı
        şeyi iki kez yazıyordu. Burada tutulup fatura formuna değer olarak
        basılıyorlar. Alanlar düzenlenebilir kalıyor: fatura adı hesap adından
        farklı olabilir (şirket adına kesilen fatura). */
  hesapAdi: '',
  hesapTelefonu: '',
};

/* ─── SİHİRBAZ DURUMU YENİLEMEYE DAYANIKLI ───
   ⚠️⚠️ KULLANICI BİLDİRİMİ (08-14): "onboarding ekranında refresh atınca panele
      atıyordu." Ölçüm doğruladı: `onboardingWizard` SAF BELLEK içi bir nesne ve
      sihirbazın kendi adresi YOK (kayıt akışı `/register` üstünde, "Yeni site"
      akışı panelin üstünde çiziliyor, ikisi de `navigate` etmiyor). Yani F5,
      sekme çökmesi, mobilde arka plana atılıp geri gelme ya da oturum yenileme
      sonrası `step` başa dönüyor, girilen site/marka/rakip bilgisi gidiyor ve
      `route()` kullanıcıyı panele düşürüyordu. Beş adımlık akışta bu, yeni
      kullanıcının ürünle ilk temasının koptuğu yer.
   ⚠️⚠️ HASSAS ALAN SAKLANMIYOR. Hesap adımı (step 0) hiç yazılmıyor: orada
      PAROLA var ve o adım zaten token'sız, yenilenince kullanıcı `/register`
      formuna dönüyor (kayıp: yalnız e-posta/ad, parola hiçbir yere yazılmadı).
      Kayıt yalnız step >= 1 için, yani "yeniden girilmesi zahmetli iş bilgisi"
      için tutuluyor.
   ⚠️ SÜRÜM DAMGASI ŞART: alan listesi değişince eski kayıt sessizce yanlış bir
      ekran açmasın diye sürüm tutmayan kayıt yok sayılıyor.
   ⚠️ sessionStorage, localStorage DEĞİL: sekme ömrü kadar yaşasın, aylar sonra
      açılan panelde yarım kalmış bir sihirbaz karşımıza çıkmasın. Ayrıca
      `store.clear()` (çıkış ve 401) kaydı siliyor: aynı sekmeye başka biri giriş
      yaparsa öncekinin site/marka bilgisini görmesin.
   ⚠️ `status`, `loading`, `loadingCompetitors` SAKLANMIYOR: üçü de anlık ve
      yeniden türetiliyor; saklanan bir `loading:true` ekranı kilitli açardı. */
const SIHIRBAZ_DURUM_ANAHTARI = 'okami:sihirbaz-durumu';
/* ⚠️ SÜRÜM 1 → 2 (08-14): alan listesine `rakipHakki` eklendi. Damgayı
   yükseltmezsek eski sekmede duran kayıt geri yüklenir ve 3. adım "kaç rakip
   girebilirsin" sorusunu bilmeden açılır (hak bilinmiyor → sayısız metin).
   Eski kayıt artık yok sayılıyor, kullanıcı adımı baştan görüyor. */
const SIHIRBAZ_DURUM_SURUMU = 2;
const SIHIRBAZ_DURUM_OMRU = 6 * 60 * 60 * 1000; // 6 saat
const SIHIRBAZ_SAKLANAN_ALANLAR = [
  'signup', 'step', 'odendi', 'paket', 'odemeBekliyor',
  'url', 'normalizedUrl', 'reachable', 'businessName', 'sector', 'city',
  'competitors', 'selectedCompetitorUrls', 'rakipKapali', 'rakipHakki', 'epostaGitmedi',
  'installMethod', 'trackerId', 'hesapAdi', 'hesapTelefonu',
];

/* Sihirbaz durumu `sessionStorage`da (sürüm damgalı, 6 saat).
   ⚠️⚠️ KAYIT YALNIZ `/register` YOLUNDA GERİ YÜKLENİYOR (08-14 kullanıcı
      kararı; gerekçenin tamamı `route()` içindeki geri yükleme notunda).
      Amaç kayıt akışında F5'e dayanmak; panel adresleri kaydı YOK SAYIYOR,
      böylece sihirbazda kalan kullanıcı `/dashboard`a giderek her zaman panele
      ulaşabiliyor. Bu kuralı gevşetmeden önce adımlara görünür bir çıkış geri
      koy, yoksa kullanıcı 6 saat panele giremez (ölçülmüş kafes). */
const SIHIRBAZ_ADRESI = '/kurulum';

/* SİHİRBAZIN KENDİ ADRESİ (08-15).

   KULLANICI BİLDİRİMİ: "onboarding'de sayfaya F5 yapınca yine panele atıyor."
   Ölçüldü ve doğrulandı: kayıt akışı `/register` üstünde çizildiği için orada
   F5 çalışıyordu, ama sihirbazın diğer iki girişi (panelden "yeni site ekle" ve
   ödeme dönüşü) `/dashboard` üstünde çiziliyordu ve `route()` kaydı O YOLDA
   bilerek yok sayıyordu. Yani ödemesini yapmış müşteri kurulumun ortasında
   yenileme yapınca boş panele düşüyordu.

   NEDEN "BİLEREK YOK SAYIYORDU": sihirbazda görünür bir çıkış düğmesi yok
   (08-14 kullanıcı kararı, "Panele dön" komple kaldırıldı). Kayıt `/dashboard`da
   da geri yüklenseydi, 2. adımda bırakan kullanıcı her panel ziyaretinde
   sihirbaza geri fırlar ve panele HİÇ ulaşamazdı. Denetimde bu kafes ölçülmüştü.

   ÇÖZÜM İKİSİNİ BİRDEN VERİYOR: sihirbaz kendi adresine taşındı. `/kurulum`
   sihirbazın evi, `/dashboard` HER KOŞULDA panel. Yenileme sihirbazda kalıyor
   çünkü adres sihirbazın; kafes kurulamıyor çünkü panelin adresi ayrı ve kayda
   hiç bakmıyor. İki kararı birbirine bağlayan kırılgan denge ortadan kalktı.

   BU ADRESİ KALDIRIRSAN İKİSİNDEN BİRİNİ FEDA EDERSİN. Önce hangisini
   kaybettiğini ölç. */
function sihirbazAdresiniKoru() {
  /* `/register` DOKUNULMUYOR: kayıt akışının hesap adımında token yok ve o adım
     kendi adresinde doğru çalışıyor. `/kurulum` token istiyor (aşağıda). */
  if (location.pathname === SIHIRBAZ_ADRESI || location.pathname === '/register') return;
  /* `pushState`, `navigate` DEĞİL: `navigate` `route()`u yeniden koşturur, o da
     ekranı baştan çizip yazmakta olduğun formu sıfırlar. Burada yalnız adres
     çubuğunu düzeltiyoruz, ekran zaten doğru.
     `replaceState` DEĞİL, `pushState` (08-15 denetim bulgusu): `replaceState`
     geldiğimiz `/dashboard` geçmiş girdisini SİLİYORDU, yani geri tuşu panele
     değil uygulamanın dışına çıkarıyordu (ölçüldü: "blank"). `pushState` panel
     girdisini geçmişte bırakıyor, `popstate` dinleyicisi de `route()` çağırdığı
     için geri tuşu paneli açıyor.
     Fonksiyon `/kurulum`dayken zaten erken dönüyor, yani giriş başına TEK push
     oluyor; geçmiş şişmiyor. */
  try { history.pushState(null, '', SIHIRBAZ_ADRESI); } catch { /* eski tarayıcı: F5 dayanıklılığı kaybolur, akış çalışır */ }
}

function sihirbazDurumunuYaz() {
  // Hesap adımı yazılmıyor (parola + token yok); gerekçe yukarıda.
  if (!(Number(onboardingWizard.step) >= 1)) return;
  /* ÖDEME ADIMI DA KAYDEDİLİYOR (08-15 değişikliği). Burada `odemeBekliyor`
     kaydı atlayan bir kapı vardı; gerekçesi "kaydedersek `route()` kullanıcıyı
     her panel ziyaretinde ödeme ekranına geri fırlatır, duvar kafese döner"di.
     O gerekçe sihirbaz kendi adresine taşınınca geçersiz kaldı: `/dashboard`
     artık kaydı hiç okumuyor, yani panel ziyareti sihirbazı açamıyor. Kapı
     dururken ödeme adımında F5 yapan kullanıcı sihirbazı kaybediyordu.
     Ödeme adımına tek kullanımlık dönüş yolu (`okami:odeme-paketi`) YERİNDE
     duruyor; o `/odeme` sayfasının kendini yenilemesi için, bu ise F5 için. */
  const veri = { s: SIHIRBAZ_DURUM_SURUMU, t: Date.now(), d: {} };
  SIHIRBAZ_SAKLANAN_ALANLAR.forEach((ad) => { veri.d[ad] = onboardingWizard[ad]; });
  try { sessionStorage.setItem(SIHIRBAZ_DURUM_ANAHTARI, JSON.stringify(veri)); }
  catch { /* özel mod / kota: yenilemeye dayanıklılık kaybolur, akış çalışır */ }
}

function sihirbazDurumunuOku() {
  try {
    const ham = sessionStorage.getItem(SIHIRBAZ_DURUM_ANAHTARI);
    if (!ham) return null;
    const v = JSON.parse(ham);
    if (!v || v.s !== SIHIRBAZ_DURUM_SURUMU || !v.d) return null;
    if (typeof v.t === 'number' && Date.now() - v.t > SIHIRBAZ_DURUM_OMRU) {
      sessionStorage.removeItem(SIHIRBAZ_DURUM_ANAHTARI);
      return null;
    }
    if (!(Number(v.d.step) >= 1)) return null;
    return v.d;
  } catch { return null; }
}

function sihirbazDurumunuSil() {
  try { sessionStorage.removeItem(SIHIRBAZ_DURUM_ANAHTARI); } catch { /* yok say */ }
}

/**
 * Kayıtlı sihirbaz durumunu ekrana geri getirir (yenileme sonrası).
 *
 * ⚠️ `renderSignupOnboarding` KULLANILAMAZ: o fonksiyon alanları SIFIRLIYOR
 *    (url/businessName/competitors), yani tam kaybetmemek istediğimiz veriyi
 *    siler. Burada kabuk aynı, durum ise kayıttan geliyor.
 * ⚠️ Anlık alanlar (`loading`, `loadingCompetitors`, `status`) bilerek
 *    sıfırlanıyor; kayıtta da yoklar.
 */
function kayitliSihirbaziAc(kayit) {
  chrome(false);
  forceLightSurface();
  clearTimeout(onboardingPollTimer);
  Object.assign(onboardingWizard, kayit, { loading: false, loadingCompetitors: false, status: null });
  view().innerHTML = onboardingWizardShell();
  renderOnboardingWizard();
  /* Ödeme adımında açıldıysa özet için paket kataloğu gerekiyor (aynı yükleme
     `renderSignupOnboarding` içinde de var; oradan kopyalandı). */
  if (onboardingWizard.odemeBekliyor && !billingPaketleri.length) {
    billingDurumunuGetir()
      .then((b) => { billingPaketleri = b?.packages || []; renderOnboardingWizard(); })
      .catch(() => { /* özet paket adıyla basılır */ });
  }
  bindThemeControls(view());
}

function installMethodLabel(method) {
  return INSTALL_METHODS[method] || INSTALL_METHODS.wordpress;
}

function normalizeWizardUrl(value) {
  let url = String(value || '').trim();
  if (!url) return '';
  if (!/^https?:\/\//i.test(url)) url = `https://${url}`;
  try {
    const parsed = new URL(url);
    parsed.hash = '';
    return parsed.toString().replace(/\/$/, '');
  } catch {
    return url;
  }
}

function domainLabel(url) {
  try {
    return new URL(normalizeWizardUrl(url)).hostname.replace(/^www\./, '');
  } catch {
    return String(url || '').replace(/^https?:\/\//, '').replace(/^www\./, '').split('/')[0];
  }
}

function wizardField({ label, name, value = '', type = 'text', placeholder = '', required = false }) {
  return `<div class="frow"><label class="fl">${esc(label)}</label>
    <input name="${esc(name)}" type="${esc(type)}" ${required ? 'required' : ''} value="${esc(value)}" placeholder="${esc(placeholder)}" class="input"></div>`;
}

function wizardSectorField() {
  return `<div class="frow"><label class="fl">Sektör</label>
    <input name="sector" type="text" list="businessSectorOptions" required value="${esc(onboardingWizard.sector)}" placeholder="Seçin veya sektörünüzü yazın" autocomplete="off" class="input">
    <datalist id="businessSectorOptions">${BUSINESS_SECTORS.map((sector) => `<option value="${esc(sector)}"></option>`).join('')}</datalist>
    <div class="hint">Listede yoksa kendi sektörünüzü yazabilirsiniz.</div></div>`;
}

// Hesap adımı (signup mode — register = onboarding'in 1. adımı, step 0). prototype-onboarding step 1.
function accountStepContent() {
  return `<div class="whead"><h1>Hesabını oluştur</h1><p>2 dakikada işletmenin AI motorlarındaki görünürlüğünü ölçmeye başla.</p></div>
  <form id="wizardAccountForm">
    <div class="frow two">
      <div><label class="fl">Ad Soyad</label><input class="input" name="name" required placeholder="Adınız Soyadınız"></div>
      <div><label class="fl">Telefon</label><input class="input" name="phone" type="tel" placeholder="05xx xxx xx xx"></div>
    </div>
    <div class="frow"><label class="fl">İş e-postası</label><input class="input" name="email" type="email" required autocomplete="email" placeholder="ad@sirket.com"></div>
    <div class="frow"><label class="fl">Şifre</label>
      <div class="pw"><input class="input" name="password" type="password" required minlength="8" autocomplete="new-password" placeholder="En az 8 karakter">
        <button type="button" class="pwtog" data-pw-toggle aria-label="Şifreyi göster"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7z"/><circle cx="12" cy="12" r="3"/></svg></button>
      </div>
      <div class="hint">Göster ikonuyla yazım hatasını kolayca yakala.</div>
    </div>
    <div class="frow"><label class="fl">Bizi nereden duydun?</label><select class="input" name="heardFrom"><option value="">Seç…</option><option>Google / arama</option><option>LinkedIn</option><option>Sosyal medya</option><option>Tavsiye</option><option>Ajans / iş ortağı</option><option>Yapay zekâ asistanı</option><option>Diğer</option></select></div>
    <label style="display:flex;align-items:flex-start;gap:8px;font-size:12px;color:var(--sub);margin:4px 0 0;line-height:1.45;cursor:pointer;"><input type="checkbox" name="consent" style="margin-top:2px;flex-shrink:0;accent-color:var(--accent);"> <span><a href="/sozlesme" target="_blank" class="flink">Kullanım Şartları</a>'nı okudum, kabul ediyorum.</span></label>
    <div class="wnav"><span class="sp">Adım 1 / ${WIZARD_STEPS.length + 1}</span><button class="btn btn-ink" ${onboardingWizard.loading ? 'disabled' : ''}>${onboardingWizard.loading ? 'Oluşturuluyor…' : 'Devam'} <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M5 12h14M13 6l6 6-6 6"/></svg></button></div>
  </form>`;
}

// Prototip stepper. Signup mode: "Hesap" + WIZARD_STEPS (hesap=step 0). Tenant mode: WIZARD_STEPS (step 1-5).
function wizardProgress() {
  /* ⚠️ "Ödeme" adımı YALNIZ paket seçilmişse görünür. Ücretsiz kademeden
     gelen kullanıcıya ödeme adımı göstermek akışı yanlış yerde kesiyor. */
  /* ⚠️⚠️ ÖDEME "HESAP"TAN HEMEN SONRA, "SITE"DEN ÖNCE (kullanıcı kararı,
     08-10). Ücretsiz akışta bu adım HİÇ YOK — paketle gelen ile ücretsiz
     kaydolan aynı sihirbazı görmüyor, kullanıcı bunu açıkça istedi. */
  const temel = onboardingWizard.signup ? ['Hesap', ...WIZARD_STEPS] : WIZARD_STEPS;
  const odemeli = Boolean(onboardingWizard.paket) || onboardingWizard.odendi;
  const labels = odemeli ? ['Hesap', 'Ödeme', ...WIZARD_STEPS] : temel;

  /* ⚠️⚠️ ÖDEMELİ AKIŞTA ÇUBUK İLE İÇERİK ADIMLARI BİR KAYIYOR, ve bu kayma
     08-13'e kadar HESABA KATILMAMIŞTI. `odemeBekliyor` bilerek ayrı bir bayrak
     (adım numaralarını kaydırmak `step === 2/3/4` kontrollerinin hepsini
     bozardı), yani ödeme ekranı da `step === 1`de yaşıyor. Ama çubukta
     'Ödeme' 1., 'Site' 2. sırada. Naif `step === idx` eşlemesi ödeme
     alındıktan sonra 'Site' içeriği çizerken çubukta 'Ödeme'yi işaretliyordu.
     Doğru eşleme: çubuk sırası 2'den itibaren içerik adımı = idx - 1.
     ⚠️ Ücretsiz akışta (paket yok) eski eşleme AYNEN korunuyor. */
  const durumHesapla = (idx) => {
    if (!odemeli) {
      const pos = onboardingWizard.signup ? idx : idx + 1;
      return onboardingWizard.step === pos ? 'active' : (onboardingWizard.step > pos ? 'done' : '');
    }
    if (idx === 0) return (onboardingWizard.step > 0 || onboardingWizard.odendi) ? 'done' : 'active';
    if (idx === 1) {
      if (onboardingWizard.odendi) return 'done';
      return onboardingWizard.odemeBekliyor ? 'active' : '';
    }
    if (onboardingWizard.odemeBekliyor) return ''; // ödeme ekranındayken kurulum adımları pasif
    const icerikAdim = idx - 1; // 'Site' → step 1
    return onboardingWizard.step === icerikAdim ? 'active' : (onboardingWizard.step > icerikAdim ? 'done' : '');
  };

  return `<div class="onb-stepper">
    ${labels.map((label, idx) => {
      const durum = durumHesapla(idx);
      const cls = durum ? ` ${durum}` : '';
      const inner = durum === 'done' ? '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"><path d="m5 12 5 5 9-11"/></svg>' : (idx + 1);
      return `<div class="stp${cls}"><span class="sd">${inner}</span><span class="sl">${esc(label)}</span></div>`;
    }).join('')}
  </div>`;
}

/**
 * `/odeme` sayfasının bıraktığı ödeme-dönüş işaretini TEK KULLANIMLIK okur.
 *
 * ⚠️⚠️ BU İŞARET "ÖDENDİ" DEMEK DEĞİL, "BU KULLANICI ÖDEME OTURUMUNA GİRDİ"
 *    DEMEK. 08-14 denetiminde ölçülen kusur tam buradaydı: işaret checkout
 *    oturumu açılınca bırakılıyor (yani iyzico kart formu çizilince), ama
 *    `route()` onu görünce sihirbaza `odendi:true` veriyordu. Kart reddedilen,
 *    3DS'te düşen ya da sekmeyi kapatan kullanıcı 45 dakika içinde panele
 *    dönünce çubukta 'Ödeme' TİKLİ görünüyordu, planı hâlâ FREE'yken.
 *    Eski pencere (checkout API'sinin patlaması) nadirdi; bu yeni pencere
 *    (kart reddi / vazgeçme) günlük.
 * ⚠️ Ödendi hükmünü artık `odemeDonusunuIsle` veriyor: sunucunun `?status`
 *    parametresi ya da `/api/v1/billing/status` abonelik durumu.
 * ⚠️ Zaman sınırı şart: işaret kalıcı depoda; süresiz kalsaydı aylar sonra
 *    panele giren kullanıcı yine sihirbaza fırlardı. 45 dakika, 3DS + banka
 *    yönlendirmesi için fazlasıyla yeterli.
 */
function odemeDonusIsareti() {
  try {
    const ham = localStorage.getItem('okami:odeme-donus');
    if (!ham) return null;
    localStorage.removeItem('okami:odeme-donus');
    const v = JSON.parse(ham);
    if (!v || typeof v.t !== 'number' || Date.now() - v.t > 45 * 60 * 1000) return null;
    return v;
  } catch { return null; }
}

/**
 * Sunucunun ödeme sonucu parametresi.
 * ⚠️ Kaynağı `controllers/billingController.js` → `billingResultRedirect()`:
 *    `BILLING_RESULT_URL`e (bugün `/dashboard`) `?status=success|failure|pending`
 *    ekliyor. `success` YALNIZ `processIyzicoCallback` `paymentStatus==='ACTIVE'`
 *    döndüğünde yazılıyor, yani sunucunun "abonelik açıldı" hükmü.
 * ⚠️ Beklenmeyen bir değer gelirse boş dönüyoruz: bilinmeyen durum "ödendi"
 *    sayılmaz.
 */
function odemeSonucParametresi() {
  const v = routeParams().get('status') || '';
  return (v === 'success' || v === 'failure' || v === 'pending') ? v : '';
}

/**
 * `/api/v1/billing/status` yanıtından "abonelik gerçekten açıldı mı".
 *
 * ⚠️ İKİ SİNYAL: `workspace.billingSubscription.status === 'ACTIVE'` (asıl
 *    kayıt, `provisionSubscriptionCheckout` yazıyor) ve workspace planının
 *    FREE'den çıkmış olması (aynı işlem `workspace.plan`i de güncelliyor).
 *    Biri yeterli; ikisi de yoksa ödenmemiş sayılıyor.
 * ⚠️ Yanıt yoksa (uç patladı / 403) FALSE: veri yokluğu ölçüm değil, ödendi
 *    hükmü verilmez. Bu dosyanın her yerinde aynı kural.
 */
/* ——— KULLANICIYA GÖSTERİLEN PAKET ETİKETİ ———
   ⚠️⚠️ KULLANICI BİLDİRİMİ (08-15): profil çipinde "PRO" yazıyordu, "burada
      pro kısmı gözükmemeli" dedi. Panel `workspace.plan`i ham basıyordu ve o
      alan İÇ KADEME: FREE / PRO / AGENCY. Müşteri "PRO" satın almıyor, "Yapay
      Zeka Danışmanlığı" satın alıyor. Üstelik üç paketin ikisi de kademe
      olarak PRO, yani o kod müşterinin hangi paketi aldığını söylemiyor bile.
   ⚠️ Ad SUNUCUDAN geliyor (`/api/auth/me` -> `workspace.paketAdi`) ve yalnız
      abonelik AKTİFKEN dolu. İstemcide paket adı türetmiyoruz: `packageId`den
      ada eşleme katalogda ve katalog tek kaynak olmalı.
   ⚠️ FREE'de ve paket yokken BOŞ dönüyor, "FREE" yazmıyor. Çipte ücretsiz
      kullanıcıya kademe adı basmanın bir faydası yok, üstelik aynı yerde bir
      gün "PRO" yazma hatasına geri dönmenin yolu bu olurdu.
   ⚠️ Veri gelmemişken de BOŞ: ölçülmemiş bir şeyi ilan etmiyoruz (panelin
      genel kuralı). */
function paketEtiketi(user) {
  const ws = (user && user.workspace) || null;
  const ad = ws && ws.paketAdi;
  return ad ? String(ad) : '';
}

function abonelikAktifMi(durum) {
  if (!durum) return false;
  const ws = durum.workspace || null;
  const sub = ws && ws.billingSubscription;
  if (sub && sub.status === 'ACTIVE') return true;
  const plan = String(durum.plan || (ws && ws.plan) || '').toUpperCase();
  return Boolean(plan) && plan !== 'FREE';
}

/* Paylaşılan `/billing/status` isteği.
   ⚠️ NEDEN: ödeme dönüşünde iki ayrı yer aynı ucu istiyor (doğrulama +
      sihirbazın sipariş özeti için paket kataloğu). İkisi de kendi isteğini
      atsaydı aynı yükleme anında iki özdeş çağrı giderdi. Uçuştaki söz
      paylaşılıyor; hata önbelleğe ALINMIYOR ki sonraki deneme yeniden istesin. */
let _billingDurumSozu = null;
function billingDurumunuGetir(taze) {
  if (taze || !_billingDurumSozu) {
    _billingDurumSozu = api('/api/v1/billing/status');
    _billingDurumSozu.catch(() => { _billingDurumSozu = null; });
  }
  return _billingDurumSozu;
}

function onboardingWizardShell() {
  /* Signup (tam sayfa) → üst bar (Okami + Giriş yap + tema). Tenant (dashboard içi) → bar yok.
     ⚠️⚠️ LOGO HESAP AÇILDIKTAN SONRA PANELE GİDİYOR (08-14). Adres koşulsuz kök
        (/) idi ve o yol SPA'nın dışına çıkıyor (ön kapı Next). Hesabı olan
        kullanıcı için doğru hedef panel; geri yükleme artık YALNIZ `/register`de
        olduğu için bu bağlantı gerçekten panele ulaştırıyor (gerekçe `route()`
        içindeki geri yükleme notunda).
     ⚠️ Hesap adımında (step 0) hâlâ kök: henüz token yok, /dashboard girişe
        yönlendirirdi.
     ⚠️⚠️ KABUK BİR KEZ BASILIYOR (adım geçişleri yalnız #onboardingWizard
        içeriğini çiziyor), o yüzden buradaki değer YALNIZ ilk boyama için
        doğru; her turda tazeleyen kod wireOnboardingWizard içinde. Kimlik
        (onbLogo) o yüzden var. */
  const hesapVar = Number(onboardingWizard.step) >= 1;
  /* ÜST ÇUBUK ARTIK HER İKİ AKIŞTA DA BASILIYOR (08-15 denetim bulgusu, KAFES).
     Eskiden yalnız `signup` akışında basılıyordu; panelden "Siteni ekle" ile
     açılan sihirbaz (`renderAddTenant` -> `signup = false`) logosuz kalıyordu.
     Adımlarda çıkış düğmesi de yok (kullanıcı kaldırttı), yani o akışta panele
     dönmenin TEK yolu F5'ti. Sihirbaz kendi adresine taşınınca F5 de sihirbazda
     tuttuğu için çıkış tamamen kapandı ve kafes geri geldi.
     LOGO "PANELE DÖN" DÜĞMESİ DEĞİL: kullanıcının kaldırttığı şey adımların
     içindeki düğmeydi. Logo marka işareti ve depodaki nöbetçi test onu zaten
     "sihirbazda kalan kullanıcının panele ulaşma yolu" diye tanımlıyor; eksik
     olan yalnız ikinci akışta basılmamasıydı.
     GİRİŞ BAĞLANTISI yalnız kayıt akışında: giriş yapmış kullanıcıya
     "Zaten hesabın var mı" sormak anlamsız. */
  const logo = `<a id="onbLogo" href="${hesapVar || !onboardingWizard.signup ? '/dashboard' : '/'}" aria-label="Okami" style="display:flex;align-items:center;"><img src="/img/logo-okami-light.svg" alt="Okami" width="79" height="30" style="height:30px;width:auto;display:block;"></a>`;
  const top = `<div style="display:flex;align-items:center;gap:14px;margin-bottom:26px;">
        ${logo}
        ${onboardingWizard.signup ? '<a href="/login" style="margin-left:auto;font-size:13px;color:var(--sub);">Zaten hesabın var mı? <b style="color:var(--ink);">Giriş yap</b></a>' : ''}
      </div>`;
  return `<section class="okami-onb">${top}<div id="onboardingWizard"></div></section>`;
}

// Kayıt = onboarding birleşik akışı: register sonrası (otomatik giriş) sihirbazı tam-sayfa
// başlatır; URL/sektör hesap formundan prefill gelir. Adım 2-5 auth token ile çalışır.
function renderSignupOnboarding(prefill = {}) {
  chrome(false);
  forceLightSurface();
  clearTimeout(onboardingPollTimer);
  /* ⚠️ `odemeBekliyor` ARTIK DIŞARIDAN VERİLEBİLİYOR (08-12). Tek çağıranı
     `route()`: checkout formu sayfayı yenilemek zorunda kaldığında kullanıcıyı
     hesap adımına değil kaldığı ÖDEME adımına geri koyuyor. Kayıt akışında
     hâlâ false başlıyor ve kayıt bitince paketten türetiliyor. */
  /* ⚠️ `odendi` ile gelindiğinde hesap adımına DÖNÜLMEZ: hesap zaten var,
     ödeme de alındı. İçerik SİTE adımından (step 1) başlıyor. */
  /* ⚠️⚠️ ÖDEME ADIMIYLA AÇILIRKEN `step` 0 KALAMAZ (08-14 ölçümü). `step === 0`
     `wizardStepContent` içinde HER ŞEYDEN ÖNCE `accountStepContent()` döndürüyor,
     yani hesabı ZATEN OLAN kullanıcıya "Hesabını oluştur" formu çıkıyordu ve
     ödeme adımı hiç görünmüyordu. Bugüne kadar görünmemesinin sebebi bu yolun
     ölü olmasıydı (`odemePaketiniSakla` hiç çağrılmıyordu); `/odeme` 400 dönüşü
     onu canlandırdığı için burada düzeltildi. Kayıt akışının kendi geçişi zaten
     doğruydu: `step = 1` + `odemeBekliyor = true`. */
  const odemeAdimi = Boolean(prefill.odemeBekliyor && prefill.paket);
  Object.assign(onboardingWizard, {
    signup: true, step: (prefill.odendi || odemeAdimi) ? 1 : 0, odendi: Boolean(prefill.odendi),
    paket: prefill.paket || '', odemeBekliyor: odemeAdimi,
    url: prefill.url || '', normalizedUrl: '', reachable: null,
    businessName: '', sector: prefill.sector || '', city: '',
    competitors: [], selectedCompetitorUrls: [], rakipKapali: false, rakipHakki: null,
    epostaGitmedi: false, installMethod: 'wordpress',
    loading: false, loadingCompetitors: false, trackerId: '', status: null,
  });
  view().innerHTML = onboardingWizardShell();
  renderOnboardingWizard();
  /* Ödeme adımıyla açıldıysa özet için paket kataloğu şart; kayıt akışında
     bu yükleme adım geçişinde yapılıyor, burada tekrar ediliyor. */
  if (onboardingWizard.odemeBekliyor && !billingPaketleri.length) {
    billingDurumunuGetir()
      .then((b) => { billingPaketleri = b?.packages || []; renderOnboardingWizard(); })
      .catch(() => { /* özet paket adıyla basılır */ });
  }
  bindThemeControls(view());
}

/**
 * Ödeme dönüşünü karara bağlar: kullanıcı ÖDEDİ Mİ?
 *
 * ⚠️⚠️ 08-14 DENETİM BULGUSU (kritik): eskiden `route()` yalnız dönüş
 *    işaretine bakıp `renderSignupOnboarding({odendi:true})` çağırıyordu.
 *    İşaret ise checkout OTURUMU açılınca bırakılıyor, ödeme başarılı olunca
 *    değil (bkz. odeme.js oturumAcildi). Yani kartı reddedilen kullanıcı da
 *    çubukta 'Ödeme ✓' görüyordu. Hüküm artık burada ve iki kaynağı var:
 *      1. HIZLI YOL: sunucunun `?status=success` parametresi. iyzico
 *         callback'i yalnız abonelik ACTIVE olduğunda bunu yazıyor.
 *      2. DOĞRULAYICI: `/api/v1/billing/status` abonelik kaydı. Parametre
 *         kaybolduysa (kullanıcı adres çubuğundan geldi, sekme kapandı) ya da
 *         `pending` ise tek gerçek bu.
 * ⚠️ VARSAYILAN "ÖDENMEDİ": doğrulama isteği patlarsa kullanıcı ödeme adımında
 *    kalıyor. Yanlış tarafa düşmenin bedeli asimetrik; ödediği hâlde ödeme
 *    adımında bekleyen kullanıcı tekrar deneyip 409 görür ve doğru mesajı alır
 *    (odeme.js), ödemediği hâlde tik görene ise kimse doğruyu söylemiyor.
 */
/* ══════════ GOOGLE ADS DÖNÜŞÜMÜ ARTIK BU DOSYADA DEĞİL ══════════
   ⚠️⚠️ 2026-08-14 KARARI: "Abonelik Başlatıldı" dönüşümü GERÇEK bir onay
      sayfasına taşındı (`public/tesekkur.html`). Sebep, Google'ın kurulum
      talimatının kendisi: olay "dönüşüm tamamlandıktan SONRA açılan satın alma
      onay sayfasında" tetiklenmeli. Bizde öyle bir sayfa yoktu; ödeme dönüşü
      `BILLING_RESULT_URL` ile `/dashboard`a düşüyordu, yani onay sayfası PANELDİ.
      Snippet panele konsaydı panel her açıldığında dönüşüm sayılırdı.
      Burada duran `adsAbonelikDonusumu()` bunu damga + abonelik doğrulaması ile
      tolere ediyordu; yeni sayfa devreye girince İKİSİ BİRDEN çalışsaydı aynı
      ödeme iki kez sayılabilirdi, o yüzden bu taraf KALDIRILDI.
   ⚠️⚠️ DAMGA BİÇİMİ SÖZLEŞME OLARAK KALDI: `/tesekkur` dönüşümü gönderdikten
      sonra `localStorage['okami:ads-donusum']` listesine `odeme:<Payment.id>`
      yazıyor. Bu, ESKİ SÜRÜMÜ AÇIK BIRAKMIŞ bir panel sekmesinin (dağıtım
      anında olur) aynı ödemeyi ikinci kez saymasını da engelliyor: o sekmedeki
      eski kod aynı listeyi aynı biçimle okuyor. Biçimi değiştirme.
   ⚠️ `okamiCerez.donusum()` (cerez.js) YERİNDE DURUYOR ve rıza kapılı; onay
      sayfası onu BİLEREK kullanmıyor (orada etiket koşulsuz yükleniyor,
      gerekçesi tesekkur.html başında). Panel bu yüzden hiçbir dönüşüm olayı
      göndermiyor; buraya yeni bir gönderim eklemeden önce çift sayımı düşün. */

function odemeDonusunuIsle(isaret) {
  const paket = (isaret && isaret.paket) || '';
  const sonuc = odemeSonucParametresi();
  /* Adres çubuğu temizleniyor: `?status` tek seferlik bir bildirim, sayfa
     yenilenince ya da paylaşılınca anlamı kalmıyor. */
  try { if (routeParams().get('status')) history.replaceState(null, '', location.pathname); } catch { /* eski tarayıcı: kalsın */ }
  if (sonuc === 'success') {
    renderSignupOnboarding({ paket, odendi: true });
    /* ⚠️ BURADA ADS DÖNÜŞÜMÜ YOK (2026-08-14). Eskiden bu dal
       `billingDurumunuGetir(true)` ile aboneliği doğrulayıp dönüşüm
       gönderiyordu; olay artık ödeme onay sayfasında (`/tesekkur`) ve iki
       yerden birden gönderilseydi aynı ödeme iki kez sayılabilirdi.
       Gerekçenin tamamı yukarıdaki blokta. */
    return;
  }
  /* Sunucu 'success' demedi. Doğrulama isteğini ÖNCE başlatıyoruz ki alttaki
     render aynı uçuştaki sözü paylaşsın (tek ağ isteği). */
  const dogrulama = billingDurumunuGetir(true);
  /* Paket bilinmiyorsa ödeme adımı çizilemez (`renderSignupOnboarding`
     `odemeBekliyor`u pakete bağlıyor); kullanıcıyı panele alıp doğrulamanın
     sonucunu bekliyoruz. */
  if (paket) renderSignupOnboarding({ paket, odemeBekliyor: true });
  else renderOverview();
  dogrulama.then((b) => {
    if (b && Array.isArray(b.packages) && b.packages.length) billingPaketleri = b.packages;
    if (abonelikAktifMi(b)) {
      /* Ödeme gerçekten alınmış (callback gecikmiş ya da parametre kaybolmuş).
         Şimdi tik hak edilmiş durumda.
         ⚠️ Ads dönüşümü burada da GÖNDERİLMİYOR: tek kaynak `/tesekkur`
            (gerekçe bu fonksiyonun üstündeki blokta). */
      renderSignupOnboarding({ paket, odendi: true });
      toast('Ödemen alındı. Kuruluma kaldığın yerden devam edelim.', 'ok');
      return;
    }
    if (paket) renderOnboardingWizard(); // katalog geldi, sipariş özeti tazelensin
    toast(
      sonuc === 'failure'
        ? 'Ödeme tamamlanamadı, aboneliğin başlatılmadı. Dilersen tekrar deneyebilirsin.'
        : 'Ödemen henüz doğrulanmadı. Banka onayı gecikmiş olabilir; birkaç dakika sonra bu ekranı yenile.',
      sonuc === 'failure' ? 'error' : 'info',
    );
  }).catch(() => {
    toast('Ödeme durumun şu an doğrulanamadı. Panelin Faturalandırma ekranından planını kontrol edebilirsin.', 'info');
  });
}

// Giriş-yapmış kullanıcı "Yeni tenant ekle" → onboarding sihirbazı (signup'sız, adım 1'den).
/* ⚠️ `forceLightSurface()` BURADA DA ŞART (08-14 denetim bulgusu): sihirbazın
   diğer iki girişi (`renderSignupOnboarding`, `kayitliSihirbaziAc`) çağırıyordu,
   bu çağırmıyordu. Koyu temadaki kullanıcı aynı ekranı iki farklı kabukta
   görüyordu (kart kendi koyu token setini taşıyor, ama sayfanın geri kalanı
   panel temasında kalıyordu). */
function renderAddTenant(){
  chrome(false);
  forceLightSurface();
  onboardingWizard.signup = false;
  view().innerHTML = onboardingWizardShell();
  resetOnboardingWizard();
  bindThemeControls(view());
}

function validationNote() {
  if (onboardingWizard.reachable === null) return '';
  if (onboardingWizard.reachable) {
    return `<div class="onb-note" style="color:var(--pos);background:var(--pos-soft);border-color:transparent;">URL doğrulandı: ${esc(onboardingWizard.normalizedUrl)}</div>`;
  }
  return `<div class="onb-note">URL biçimi geçerli, fakat site içeriği şu an okunamadı. Yine de devam edebilirsiniz.</div>`;
}

function selectedCompetitors() {
  const selected = new Set(onboardingWizard.selectedCompetitorUrls);
  return onboardingWizard.competitors.filter((c) => selected.has(c.url));
}

/** Kaç rakip GİRİLEBİLİR: sunucunun 403 gövdesinden gelen hak; bilinmiyorsa null. */
function rakipHakkiSayisi() {
  const h = onboardingWizard.rakipHakki;
  return typeof h === 'number' && Number.isFinite(h) ? h : null;
}
/** Hak dolduysa true (bilinmiyorsa asla true: bilmediğimiz için kapatmıyoruz). */
function rakipHakkiDoldu() {
  const hak = rakipHakkiSayisi();
  return hak !== null && selectedCompetitors().length >= hak;
}
/** 3. adımın sayaç cümlesi ("1 / 1 rakip seçili…"). */
function rakipSayacMetni() {
  const hak = rakipHakkiSayisi();
  if (hak === null || hak === 0) return '';
  return `${selectedCompetitors().length} / ${hak} rakip seçili.`
    + (rakipHakkiDoldu() ? ' Bu paketin hakkı doldu; birinin işaretini kaldırırsanız yerine başkasını ekleyebilirsiniz.' : '');
}
/* Sayaç + manuel form durumunu YERİNDE günceller (sihirbazı yeniden çizmeden).
   ⚠️ Kutucuk dinleyicisinden çağrılıyor; yeniden çizim odağı kaybettiriyor. */
function rakipSayaciniTazele() {
  const sayac = document.getElementById('rakipSayaci');
  if (sayac) sayac.textContent = rakipSayacMetni();
  const form = document.getElementById('manualCompetitorForm');
  if (form) form.style.display = rakipHakkiDoldu() ? 'none' : '';
}

function competitorRows() {
  if (onboardingWizard.loadingCompetitors) return `<div class="onb-note">Rakipler bulunuyor…</div>`;
  /* ——— KEŞİF KAPALI: ADIM AÇIK KALIYOR ———
     ⚠️⚠️ 08-14: BURASI "bu adımı atlıyoruz" DİYORDU ve manuel alan hiç
        basılmıyordu. Sunucu artık ücretsiz pakette 1 rakibi kabul ediyor
        (`competitorsPerSite: 1`), yani o cümle kullanıcının SAHİP OLDUĞU bir
        hakkı kapatıyordu. Cümle şimdi iki şeyi ayrı ayrı söylüyor: kaç rakip
        girebilirsin (hak) ve neyin ücretli olduğu (keşif).
     ⚠️ Hak BİLİNMİYORSA sayı yazmıyoruz; alan yine açık kalıyor, sunucu
        kesmek zorunda kalırsa kesileni yine söylüyor (`competitorLimit`). */
  if (onboardingWizard.rakipKapali && !onboardingWizard.competitors.length) {
    const hak = rakipHakkiSayisi();
    const hakMetni = hak === null
      ? 'Rakip adreslerini aşağıya elle yazabilirsiniz.'
      : (hak === 0
        ? 'Bu pakette rakip takibi yok; bu adımı atlayabilirsiniz.'
        : `Bu pakette ${hak} rakibi takip edebilirsiniz, adresini aşağıya yazın.`);
    return `<div class="onb-note">${hakMetni} Rakipleri sizin yerinize bulmamız ücretli paketlerde.</div>`;
  }
  if (!onboardingWizard.competitors.length) {
    return `<div class="onb-note">Otomatik rakip bulunamadı. Aşağıdan manuel URL ekleyebilirsiniz.</div>`;
  }
  const selected = new Set(onboardingWizard.selectedCompetitorUrls);
  return onboardingWizard.competitors.map((c) => `<label class="opt">
    <input type="checkbox" data-competitor-url="${esc(c.url)}" ${selected.has(c.url) ? 'checked' : ''}>
    <span class="ck"><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"><path d="m5 12 5 5 9-11"/></svg></span>
    <span class="ot">${esc(c.name || domainLabel(c.url))}<span class="od">${esc(c.url)}</span></span>
  </label>`).join('');
}

function statusBadge(state) {
  const map = {
    pending: 'text-cyan-300 bg-cyan-500/10',
    running: 'text-amber-300 bg-amber-500/10',
    completed: 'text-emerald-300 bg-emerald-500/10',
    failed: 'text-red-300 bg-red-500/10',
  };
  return `<span class="text-xs rounded px-2 py-1 ${map[state?.state] || map.pending}">${esc(state?.label || 'Bekliyor')}</span>`;
}

function wizardStepContent() {
  if (onboardingWizard.step === 0) return accountStepContent();

  /* ——— ÖDEME ADIMI — HESAPTAN SONRA, SİTEDEN ÖNCE ———
     ⚠️⚠️ SIRA KULLANICI KARARI (08-10): fiyat kartından gelen müşteri önce
        hesabını açıyor, HEMEN ARDINDAN ödüyor, sonra site kurulumuna
        geçiyor. Ücretsiz kaydolan bu adımı hiç görmüyor.
     ⚠️⚠️ İYZİCO'YA GİDİP DÖNÜNCE SİHİRBAZ DURUMU KAYBOLUYOR — ve bu
        BİLEREK böyle bırakıldı. Ödeme başarılı olunca kullanıcı
        `BILLING_RESULT_URL` ile `/dashboard`a düşüyor; orada tenant'ı
        olmadığı için onboarding paneli zaten açılıyor ve kurulum Site
        adımından devam ediyor. Yani round-trip'i localStorage ile
        taşımaya gerek yok — hesap ve abonelik kalıcı, kaybolan tek şey
        henüz doldurulmamış form alanları.
        ⚠️ `BILLING_RESULT_URL`i değiştirirsen bu varsayım çöker; dönüşün
           panele düştüğünden emin ol.
     ⚠️ Ödeme atlanamaz: bu adımda "İleri" yok. Vazgeçen kullanıcı
        `/dashboard`a gidip ücretsiz kademede devam edebilir. */
  if (onboardingWizard.odemeBekliyor) {
    const p = (billingPaketleri || []).find((x) => x.id === onboardingWizard.paket);
    /* ⚠️ `available === false` = iyzico plan referansi tanimli degil (abonelik
       modulu hesapta kapaliyken tum paketler boyle geliyor). Panelde de ayni
       bayrak "Aboneligi Onayla"yi kapatiyor. Paket katalogda hic yoksa da
       (p yok) odeme baslatilamaz, o yuzden ikisi ayni kefede. */
    const alinabilir = Boolean(p) && p.available !== false;
    /* ⚠️⚠️ ÖDEME KENDİ EKRANI, HİÇBİR ŞEY ÜSTE AÇILMIYOR (08-13, kullanici:
       "odeme ekrani olsun bir yerden cikmasin"). Ekranin iki fazi var ve
       IKISI DE AYNI YUZEYDE:
         faz 1 (fatura) : sol fatura alanlari + sag siparis ozeti
         faz 2 (kart)   : ayni ekran tek sutuna gecer, fatura formu kapanir,
                          iyzico kart formu YUVAYA gomulu cizilir
       Yani kullanici hep ayni sayfada kalir; overlay/modal yok.
       ⚠️ Faz gecisini `mountCheckoutForm` yapiyor (kartModunaGec).

       ⚠️⚠️ POPUP KIPI DENENDI VE GERI ALINDI. Yuva 08-13'te bir sure
          kaldirilmisti; yuva yoksa `mountCheckoutForm` "popup" kipine
          dusuyor ve iyzico KENDI tam ekran modalini aciyor, yani form
          "bir yerden cikiyor". Kullanici bunu istemedi. Yuvanin
          kaldirilma gerekcesi olan uc sorunun UCU DE baska turlu cozulu:
            · yeniden cizim formu siliyordu  -> `odemeKilidi` + render
              korumasi (#iyzipay-checkout-form varsa cizme) zaten var,
              ayrica mount aninda durum yoklamasi durduruluyor;
            · yuva bos kutu gibi duruyordu   -> `hidden`, yalnizca
              checkout basladiginda aciliyor;
            · hata gorunmuyordu              -> `odemeHatasiGoster` artik
              yuvaya bagli degil, ekrana yaziyor.
          Yani popup kipine donmek icin bir sebep KALMADI.

       ⚠️⚠️ BU YORUM BIR TEMPLATE LITERAL'IN ICINDE: TERS TIRNAK KULLANMA
          (backtick). Ilk ters tirnak dizeyi kapatir ve app.js'in TAMAMI
          ayristirilamaz hale gelir; 08-13'te tam olarak bu oldu. */
    const lim = p && p.limitler ? p.limitler : null;
    const ozellikler = lim ? [
      lim.injector ? 'Yapısal sinyaller sitene yayınlanır' : 'Genel SEO danışmanlığı',
      lim.taramaSikligi ? `${String(lim.taramaSikligi).toLocaleLowerCase('tr')} otomatik tarama, 6 AI motoru` : '',
      'Öncesi ve sonrası ölçümü',
    ].filter(Boolean) : [];
    return `<div class="whead">
        <h1>Aboneliğini başlat</h1>
        <p>Hesabın hazır. Fatura bilgilerini gir, kart adımı bu ekranda açılacak.</p>
      </div>
      <div class="odeme-grid" id="odemeGrid">
        <div class="odeme-sol">
          <form id="billingProfileForm">
            ${faturaAlanlariSihirbaz()}
          </form>
          <!-- Kart formu BURAYA gömülüyor (iyzico "responsive" kip).
               Bos kaldiginda gorunmuyor: hidden, mount aninda aciliyor. -->
          <div id="iyzicoYuva" class="odeme-yuva" hidden></div>
          <!-- ⚠️⚠️ ODEME DUVARI (08-12, kullanici: "odeme yapilmadan hesap
               acilmasin"). Eskiden burada KOSULSUZ bir "Simdilik ucretsiz
               devam et" dugmesi vardi; ucretli paket secen kisi odemeyi
               atlayip kuruluma geciyordu.
               ⚠️ DUVAR KOSULLU, ve bu SART: paket satin alinamiyorken
                  (available:false, yani iyzico abonelik modulu kapaliyken)
                  atlama yolunu da kaldirirsak kayit olmus kullanici HICBIR
                  yere gidemez, panel tamamen kilitlenir. O durumda odeme
                  zaten teknik olarak mumkun degil, dolayisiyla cikis yolu
                  aciik kalir ve sebebi yazilir.
               ⚠️ Hesap her kosulda FREE aciliyor (authController), yani
                  atlayan kisi ucretli ozelliklere ZATEN erisemiyordu; bu
                  degisiklik akisi netlestiriyor, bir guvenlik acigini
                  kapatmiyor. -->
          ${alinabilir ? '' : `<p class="oz-not" style="margin:0 0 10px">Online abonelik şu anda kapalı. Paketi başlatmak için <a href="/#iletisim">bizimle iletişime geçin</a>; bu arada ücretsiz kademeyle devam edebilirsiniz.</p>`}
          <!-- ⚠️ Devir uyarisi: iyzico'nun kart formu KENDI beyaz yuzeyini
               getiriyor ve onu markalayamayiz (bizim DOM'umuzda cizilse de
               destekledikleri bir arayuz degil). Yapabilecegimiz tek sey
               kullaniciyi hazirlamak; surpriz olmasin. Dugme metni de bunu
               soyluyor: "Odemeye gec" degil "Kart bilgilerine gec". -->
          ${alinabilir ? `<p class="oz-not oz-devir">Devam edince <b>iyzico'nun güvenli kart formu bu ekranda açılır</b>. Kart bilgilerin bize hiç ulaşmaz.</p>` : ''}
          <div class="wnav">
            ${alinabilir ? '' : `<button type="button" id="odemeAtla" class="btn btn-ghost">Ücretsiz kademeyle devam et</button>`}
            <button type="button" data-checkout-package="${esc(onboardingWizard.paket)}" class="btn btn-ink"${alinabilir ? '' : ' disabled style="opacity:.55; cursor:not-allowed"'}>Kart bilgilerine geç</button>
          </div>
        </div>
        <aside class="odeme-ozet">
          <h4>Sipariş özeti</h4>
          ${p ? `
            <div class="oz-paket">
              <span class="oz-ad">${esc(p.name)}</span>
              <span class="oz-alt">Aylık abonelik</span>
            </div>
            ${ozellikler.length ? `<ul class="oz-ozellik">${ozellikler.map((o) => `<li>${esc(o)}</li>`).join('')}</ul>` : ''}
            ${p.indirimliTRY && Number(p.indirimliTRY) < Number(p.priceTRY) ? `
              <div class="oz-satir"><span>Liste fiyatı</span><span class="oz-ustu-cizili">${tryPrice(p.priceTRY)}</span></div>
              <div class="oz-satir"><span>İlk ${p.indirimAySayisi} ay indirimi</span><span class="oz-indirim">−${tryPrice(p.priceTRY - p.indirimliTRY)}</span></div>
              <div class="oz-toplam"><span>Bugün ödenecek</span><strong>${tryPrice(p.indirimliTRY)}</strong></div>
              <p class="oz-not">${p.indirimAySayisi} ay boyunca ${tryPrice(p.indirimliTRY)}/ay, sonra ${tryPrice(p.priceTRY)}/ay.</p>
            ` : `
              <div class="oz-toplam"><span>Bugün ödenecek</span><strong>${tryPrice(p.priceTRY)}</strong></div>
              <p class="oz-not">Her ay ${tryPrice(p.priceTRY)} tahsil edilir.</p>
            `}
          ` : `<div class="oz-paket"><span class="oz-ad">${esc(onboardingWizard.paket)}</span></div>`}
          <p class="oz-not">
            Kart bilgilerin bize ulaşmaz; tahsilat iyzico üzerinden yapılır.
            <a href="/iade">İptal ve iade koşulları</a>
          </p>
        </aside>
      </div>`;
  }
  if (onboardingWizard.step === 1) {
    return `<div class="whead"><h1>Hoş geldiniz</h1><p>Başlamak için web sitenizin adresini girin; profilinizi sizin için çıkaralım.</p></div>
    <form id="wizardUrlForm">
      ${wizardField({ label: 'Web siteniz', name: 'url', type: 'url', value: onboardingWizard.url || onboardingWizard.normalizedUrl, placeholder: 'https://siteniz.com', required: true })}
      ${validationNote()}
      <!-- 08-14 KULLANICI KARARI: adimlarda "Panele don" / "Sonra tamamla"
           CIKIS DUGMESI YOK ("o kismi kaldir komple"). Bir sure basildi ve geri
           alindi; yerine geri yukleme daraltildi. Kullanicinin panele ulasma
           yolu artik dogrudan panel adresi: /dashboard sihirbazi GERI ACMIYOR,
           kayitli durum yalnizca /register yolunda geri yukleniyor (gerekcesi
           route icindeki geri yukleme notunda). Bu ikisi birlikte durmak
           zorunda: dugme yokken geri yukleme genis birakilirsa kullanici
           panele hic ulasamaz.
           UYARI: bu yoruma TERS TIRNAK koyma, sablon dizesi erken kapanir. -->
      <div class="wnav"><span class="sp">Adım ${onboardingWizard.signup ? 2 : 1} / ${WIZARD_STEPS.length + (onboardingWizard.signup ? 1 : 0)}</span><button class="btn btn-ink" ${onboardingWizard.loading ? 'disabled' : ''}>${onboardingWizard.loading ? 'Doğrulanıyor…' : 'Devam et'} <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M5 12h14M13 6l6 6-6 6"/></svg></button></div>
    </form>`;
  }

  if (onboardingWizard.step === 2) {
    return `<div class="whead"><h1>Marka profilinizi inceleyin</h1><p>Web sitenize dayalı bir marka profili oluşturduk. İnceleyip düzenleyebilirsiniz.</p></div>
    <form id="wizardBusinessForm">
      <div class="onb-note">Bilgiler markanızı tam yansıtmıyorsa düzenleyin. Cloudflare gibi bot koruması erişimimizi kısıtlamış olabilir.</div>
      ${wizardField({ label: 'Marka adı', name: 'businessName', value: onboardingWizard.businessName, placeholder: 'Acme Diş Kliniği', required: true })}
      ${wizardSectorField()}
      ${wizardField({ label: 'Ana konum', name: 'city', value: onboardingWizard.city, placeholder: 'İstanbul', required: true })}
      <div class="wnav"><button type="button" data-wizard-back class="btn btn-ghost"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M19 12H5M11 18l-6-6 6-6"/></svg> Geri</button><button class="btn btn-ink">Devam et <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M5 12h14M13 6l6 6-6 6"/></svg></button></div>
    </form>`;
  }

  if (onboardingWizard.step === 3) {
    /* ——— MANUEL ALAN ARTIK PLAN KAPALIYKEN DE BASILIYOR (08-14) ———
       ⚠️⚠️ Eski kural "plan kapalıysa alanı hiç basma" idi ve o gün DOĞRUYDU:
          FREE'nin hakkı 0'dı, girilen URL'ler sunucuda `slice(0, 0)` ile
          sessizce siliniyordu. Sunucu değişti (FREE 1 rakip takip ediyor,
          yalnız KEŞİF ücretli); aynı kural bugün kullanıcının hakkını
          elinden alıyor. Alan artık HAK BİTİNCE kapanıyor, plan yüzünden
          değil.
       ⚠️ Hak bilinmiyorsa (yanıt alan taşımadı) alan AÇIK kalıyor: bilmediğimiz
          için kapatmak, olmayan bir sınırı ilan etmek olurdu. Fazlası girilirse
          sunucu keser ve kesileni yanıtta söyler (`competitorLimit.detail`),
          panel de o cümleyi basar. */
    const rakipHak = rakipHakkiSayisi();
    const alanAcik = !rakipHakkiDoldu();
    /* ⚠️⚠️ SAYAÇ VE FORM YENİDEN ÇİZİMLE DEĞİL, YERİNDE GÜNCELLENİYOR
       (`rakipSayaciniTazele`). Kutucuk işaretlemesi sihirbazı yeniden
       çizmiyor (bilerek: yeniden çizim odağı kaybediyor, klavye kullanıcısı
       her tıkta listenin başına düşerdi). O yüzden sayaç bir kimlik taşıyor
       ve form hak dolunca SİLİNMİYOR, yalnız gizleniyor: silinseydi kullanıcı
       bir rakibin işaretini kaldırdığında geri gelmezdi. */
    const sayacMetni = rakipHak === null || rakipHak === 0
      ? ''
      : `<div class="onb-note" id="rakipSayaci" style="margin-top:10px">${rakipSayacMetni()}</div>`;
    return `<div class="whead"><h1>Rakiplerinizi inceleyin</h1><p>${onboardingWizard.rakipKapali ? 'Rakipleri sizin yerinize bulmamız ücretli paketlerde; adreslerini kendiniz yazabilirsiniz.' : 'Bu rakipler pazar konumunuzu analiz etmemize yardımcı olur. İnceleyip düzenleyebilirsiniz.'}</p></div>
    ${competitorRows()}
    ${sayacMetni}
    ${rakipHak === 0 ? '' : `<form id="manualCompetitorForm" class="addrow"${alanAcik ? '' : ' style="display:none"'}>
      <input name="url" type="url" placeholder="https://rakip-site.com" class="input">
      <button class="btn btn-ghost">Ekle</button>
    </form>`}
    <div class="wnav"><button type="button" data-wizard-back class="btn btn-ghost"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M19 12H5M11 18l-6-6 6-6"/></svg> Geri</button><button type="button" id="wizardCompetitorNext" class="btn btn-ink">Devam et <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M5 12h14M13 6l6 6-6 6"/></svg></button></div>`;
  }

  if (onboardingWizard.step === 4) {
    return `<div class="whead"><h1>Kurulumu tamamlayın</h1><p>Sitenizi nasıl bağlayacağınızı seçin ve ilk taramayı başlatın.</p></div>
    <div id="installMethodChoices">
      ${Object.entries(INSTALL_METHODS).map(([key, label]) => {
        const active = onboardingWizard.installMethod === key;
        const desc = key === 'wordpress' ? 'Eklenti ile bağlanır' : key === 'cloudflare' ? 'Worker üzerinden bağlanır' : 'API çıktıları manuel alınır';
        return `<button type="button" data-install-method="${key}" class="opt" style="width:100%;text-align:left;font-family:inherit;${active ? 'border-color:var(--accent);background:var(--accent-soft);' : ''}"><span class="ot">${esc(label)}<span class="od">${desc}</span></span></button>`;
      }).join('')}
    </div>
    <div style="margin-top:18px;">
      <div class="sumrow"><span class="k">Site</span><span class="v">${esc(domainLabel(onboardingWizard.normalizedUrl || onboardingWizard.url))}</span></div>
      <div class="sumrow"><span class="k">Marka</span><span class="v">${esc(onboardingWizard.businessName) || '—'}</span></div>
      <div class="sumrow"><span class="k">Sektör · konum</span><span class="v">${esc([onboardingWizard.sector, onboardingWizard.city].filter(Boolean).join(' · ')) || '—'}</span></div>
      ${/* ⚠️ ÖZET ARTIK SEÇİLENİ SAYIYOR. "otomatik keşif kapalı" yazıyordu ve
            elle rakip giren ücretsiz kullanıcıya girdiği rakip HİÇ görünmüyordu
            (adım kapalı sanılıyordu, bkz. competitorRows notu). Hak biliniyorsa
            "1 / 1" biçiminde, bilinmiyorsa yalnız sayı. */''}
      <div class="sumrow"><span class="k">Rakip</span><span class="v">${rakipHakkiSayisi() === null ? `${selectedCompetitors().length || 0} seçili` : `${selectedCompetitors().length || 0} / ${rakipHakkiSayisi()} seçili`}</span></div>
    </div>
    <div class="wnav"><button type="button" data-wizard-back class="btn btn-ghost"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M19 12H5M11 18l-6-6 6-6"/></svg> Geri</button><button type="button" id="wizardSubmit" class="btn btn-accent" ${onboardingWizard.loading ? 'disabled' : ''}>${onboardingWizard.loading ? 'Başlatılıyor…' : 'İlk taramayı başlat'} <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M5 3l14 9-14 9V3z"/></svg></button></div>`;
  }

  // Adım 5 — gerçek onboarding/tarama durumu (poll ile güncellenir); prototip tarama→bitti görünümü
  const status = onboardingWizard.status;
  const scanState = status?.scan?.state;
  /* ⚠️⚠️ `status.onboarding.state` DİYE BİR ALAN YOK, `status` VAR. Eski kod
     `onboarding.state` okuyordu ve HER ZAMAN `undefined` dönüyordu; sonucu
     aşağıdaki `stage` hep 0 kalıyor, yani ilerleme listesi iş bitmiş olsa
     bile sonsuza kadar "Site içeriği taranıyor"da duruyordu (08-13, kullanıcı
     "burada takılıp kaldı" diye bildirdi; sunucuda onboarding COMPLETED,
     ilk tarama ACTIVE idi, yani takılan tek şey EKRANDI).
     ⚠️ `scan.state` GERÇEKTEN var (`scanState()` üretiyor), `onboarding` ve
        `firstScan` ise ham Prisma durumunu (`PENDING/ACTIVE/COMPLETED/...`)
        taşıyor. İkisini karıştırma; sözleşme `tenantController.getOnboardingStatus`. */
  const onbStatus = status?.onboarding?.status;
  const ilkTaramaStatus = status?.firstScan?.status;
  if (scanState === 'completed') {
    const score = status?.latestMetric ? pct(status.latestMetric.score) : '—';

    return `<div class="done">
      <span class="badge ok"><span style="width:6px;height:6px;border-radius:50%;background:var(--pos);display:inline-block"></span> Tarama tamamlandı</span>
      <div class="bigscore">${score}</div>
      <h1 style="margin:0 0 6px;font-size:20px;letter-spacing:-.02em;color:var(--ink);">Panelin hazır 🎉</h1>
      <p style="color:var(--sub);margin:0 0 22px;font-size:14px;">İlk görünürlük skorun <b style="color:var(--ink);">${score}</b>. Şimdi yapısal sinyalleri yayınlayıp yükseltebilirsin.</p>
      ${status?.tenant ? `<a class="btn btn-ink" href="/tenant/${status.tenant.id}" style="text-decoration:none;">${esc(domainLabel(onboardingWizard.normalizedUrl || onboardingWizard.url))} paneline git <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M5 12h14M13 6l6 6-6 6"/></svg></a>` : ''}
      <div style="margin-top:18px;"><button type="button" id="wizardReset" class="btn btn-ghost">Yeni site ekle</button></div>
    </div>`;
  }
  if (scanState === 'failed' || onbStatus === 'FAILED' || onbStatus === 'PAUSED') {
    return `<div class="scan">
      <h1>Tarama tamamlanamadı</h1>
      <p>${esc(status?.onboarding?.label || status?.scan?.label || 'Bir hata oluştu.')}</p>
      ${status?.onboarding?.errorLog ? `<div class="onb-note" style="margin-top:14px;text-align:left;white-space:pre-wrap;">${esc(status.onboarding.errorLog)}</div>` : ''}
      <div style="margin-top:18px;"><button type="button" id="wizardReset" class="btn btn-ghost">Yeniden dene</button></div>
    </div>`;
  }
  /* İlerleme dört satırın hangisinde olduğumuzu GERÇEK iş durumundan türetiyor:
       0 site içeriği   → onboarding henüz bitmedi (scrape + profil çıkarımı orada)
       1 sorgular       → onboarding bitti, ilk tarama daha kuyrukta
       2 motorlar       → ilk tarama çalışıyor (asıl uzun adım, dakikalar sürer)
       3 skor           → tarama bitti, metrik yazılıyor
     ⚠️ Metrik gelince `scanState === 'completed'` yukarıda devreye girip
        "tamamlandı" ekranını çiziyor, buraya hiç düşmüyor. */
  const stage = ilkTaramaStatus === 'COMPLETED' ? 3
    : (ilkTaramaStatus === 'ACTIVE' ? 2
      : (onbStatus === 'COMPLETED' ? 1 : 0));
  const stages = ['Site içeriği taranıyor', 'Türkçe sorgular üretiliyor', 'AI motorlarında atıf aranıyor', 'Görünürlük skoru hesaplanıyor'];
  return `<div class="scan">
    <div class="halka"><svg viewBox="0 0 96 96"><circle cx="48" cy="48" r="42" fill="none" stroke="var(--hair)" stroke-width="9"/><circle cx="48" cy="48" r="42" fill="none" stroke="var(--accent)" stroke-width="9" stroke-linecap="round" stroke-dasharray="264" stroke-dashoffset="${(264 * (1 - (stage + 1) / 4)).toFixed(0)}" style="transition:stroke-dashoffset .4s linear"/></svg><div class="rv"><span class="spin"></span></div></div>
    <h1>Görünürlüğün ölçülüyor…</h1>
    <p>Bu birkaç dakika sürebilir, sayfada kalman gerekmez.</p>
    <div class="slog">
      ${stages.map((s, i) => `<div class="si ${i < stage ? 'ok' : (i === stage ? 'on' : '')}"><span class="ic">${i < stage ? '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"><path d="m5 12 5 5 9-11"/></svg>' : (i === stage ? '<span class="spin"></span>' : '')}</span> ${esc(s)}</div>`).join('')}
    </div>
    <div style="margin-top:18px;"><button type="button" id="wizardReset" class="btn btn-ghost">Yeni site ekle</button></div>
  </div>`;
}

/* ⚠️⚠️ GÖMÜLÜ CHECKOUT FORMU VARKEN YENİDEN ÇİZME (08-12).
   Kullanıcı "checkout formu açılıyor sonra kayboluyor" diye bildirdi ve
   sebebi tam olarak aşağıdaki `innerHTML` ataması: iyzico formu `#iyzicoYuva`
   içine gömülüyor, o da bu kabın İÇİNDE. Sihirbazı yeniden çizen HER çağrı
   (20'den fazla var: durum yoklaması, paket kataloğu yüklenmesi, adım
   geçişleri) formu sessizce siliyordu. Kullanıcı kart bilgilerini girerken
   ekranın boşalması demek.
   ⚠️ `zorla` KAPISI ŞART: ödemeden vazgeçen kullanıcı (`odemeyiAtla`)
      sihirbazı gerçekten yeniden çizmek zorunda, yoksa ekran donuk kalır.
      Yalnız o yol true geçiyor.
   ⚠️ Formu silmek `window.iyziInit`i SIFIRLAMIYOR; bu yüzden silinen bir
      formdan sonra ikinci deneme sayfayı yeniliyor (bkz. `mountCheckoutForm`).
      Yani bu koruma olmadan kullanıcı hem formu kaybediyor hem de yeniden
      denediğinde sayfa yenileniyordu. */
function renderOnboardingWizard(zorla = false) {
  const el = $('#onboardingWizard');
  if (!el) return;
  /* ⚠️ KAYIT BURADA, tek tek adım geçişlerinde DEĞİL: durumu değiştiren her yol
     (adım ilerletme, URL doğrulama, rakip keşfi, kurulum yöntemi seçimi, ödeme
     atlama) sonunda bu fonksiyona uğruyor. Tek huni olduğu için yeni bir adım
     eklendiğinde kaydı yazmayı unutmak mümkün değil. Erken dönüş kapısının
     ÜSTÜNDE: çizim atlansa bile durum yazılmalı. */
  sihirbazDurumunuYaz();
  /* Adres düzeltmesi de aynı huniden geçiyor (08-15). Sihirbazın üç girişi var
     (kayıt, panelden yeni site, ödeme dönüşü) ve hepsi buraya uğruyor; girişlerin
     her birine tek tek koysaydık yeni bir giriş eklendiğinde unutulurdu. */
  sihirbazAdresiniKoru();
  /* ⚠️⚠️ İKİ AYRI KOŞUL, İKİSİ DE GEREKLİ (08-12, kullanıcı: "checkout
     sayfası sabit kalsın"):
       · `odemeKilidi` → "Ödemeye geç"e basıldığı ANDAN itibaren donuyoruz.
         Yalnız forma bakmak yetmiyordu: istek uçarken (ya da başarısız
         olduğunda form hiç gömülmediği için) sihirbaz yeniden çizilip
         ekranı sıfırlıyordu.
       · form varlığı → kilit bir şekilde sıfırlanırsa gömülü form yine de
         korunsun. */
  if (!zorla && (odemeKilidi || document.getElementById('iyzipay-checkout-form'))) return;
  /* E-posta gönderilemediyse KALICI satır (gerekçe: kayıt akışındaki
     `epostaGitmedi` atamasında). Adım içeriğinin ÜSTÜNDE duruyor ki
     kullanıcı gelmeyen e-postayı beklemesin. */
  const epostaUyarisi = onboardingWizard.epostaGitmedi
    ? `<div class="onb-note" style="color:var(--warn)">Doğrulama e-postası şu anda gönderilemedi (posta servisimiz yanıt vermedi). Kurulumun etkilenmez; adresini sonra <a href="/resend-verification" class="flink">yeniden gönder</a> ile doğrulayabilirsin.</div>`
    : '';
  el.innerHTML = `${wizardProgress()}<div class="onb-card"><div class="ostep">${epostaUyarisi}${wizardStepContent()}</div></div>`;
  /* ⚠️ Kabuk YALNIZ ödeme adımında genişliyor: `.okami-onb` 760px, iki sütun +
     iyzico formu için dar. Diğer adımlar dar kalmalı — tek alanlı formlar 1040px
     içinde ortada yüzer gibi duruyor. Sınıf burada, `wizardStepContent()` içinde
     değil: o yalnız kabın İÇİNİ döndürüyor, kabuğa erişemiyor. */
  document.querySelector('.okami-onb')?.classList.toggle('is-odeme', Boolean(onboardingWizard.odemeBekliyor));
  wireOnboardingWizard();
}

async function validateWizardUrl() {
  onboardingWizard.loading = true;
  onboardingWizard.reachable = null;
  renderOnboardingWizard();
  try {
    const result = await api('/api/tenants/validate-url', {
      method: 'POST',
      body: { url: onboardingWizard.url },
    });
    onboardingWizard.normalizedUrl = result.url;
    onboardingWizard.reachable = result.reachable;
    onboardingWizard.businessName ||= result.profile?.businessName || '';
    onboardingWizard.sector ||= result.profile?.sector || '';
    onboardingWizard.city ||= result.profile?.city || '';
    onboardingWizard.step = 2;
  } catch (err) {
    toast(err.message, 'error');
  }
  onboardingWizard.loading = false;
  renderOnboardingWizard();
}

async function discoverWizardCompetitors() {
  onboardingWizard.loadingCompetitors = true;
  renderOnboardingWizard();
  try {
    const result = await api('/api/tenants/discover-competitors', {
      method: 'POST',
      body: {
        url: onboardingWizard.normalizedUrl || onboardingWizard.url,
        businessName: onboardingWizard.businessName,
        sector: onboardingWizard.sector,
        city: onboardingWizard.city,
      },
    });
    onboardingWizard.competitors = (result.competitors || []).map((c) => ({
      name: c.name || domainLabel(c.url),
      url: normalizeWizardUrl(c.url),
    })).filter((c) => c.url);
    onboardingWizard.selectedCompetitorUrls = onboardingWizard.competitors.map((c) => c.url);
  } catch (err) {
    onboardingWizard.competitors = [];
    onboardingWizard.selectedCompetitorUrls = [];
    /* ⚠️⚠️ 403 "PLAN_UPGRADE_REQUIRED" BAŞARISIZ KEŞİF DEĞİL, KAPALI ÖZELLİK.
       İstemci bunu bir ara "Otomatik rakip bulunamadı, aşağıdan manuel URL
       ekleyebilirsiniz." diye gösteriyordu; o gün FREE'nin hakkı 0'dı, yani
       kullanıcı veri giriyor ve sunucu `slice(0, 0)` ile sessizce siliyordu.
       ⚠️⚠️ 08-14: SUNUCU DEĞİŞTİ, SEBEP DE DEĞİŞTİ. Reddedilen özellik artık
          `competitorDiscovery` (adayları BİZİM bulmamız, arama destekli LLM
          çağrısı) ve aynı yanıt kalan hakkı da söylüyor:
          `details.limits.competitorsPerSite` (FREE'de 1). Adımı komple kapalı
          göstermek bu yüzden ARTIK YANLIŞ: kullanıcının hakkı olan rakibi
          girmesini engellerdi.
       ⚠️ Hakkı yanıttan okuyoruz, istemcide sabit yazmıyoruz: paket bazında
          değişiyor (`seo-danismanlik` 3) ve iki kaynak ayrışırsa ekran yanlış
          sayı basar.
       ⚠️ Toast basmıyoruz: bu bir hata değil, plan sınırı. */
    if (err && err.code === 'PLAN_UPGRADE_REQUIRED') {
      onboardingWizard.rakipKapali = true;
      const hak = err.details && err.details.limits && err.details.limits.competitorsPerSite;
      onboardingWizard.rakipHakki = typeof hak === 'number' && hak >= 0 ? hak : null;
    } else {
      onboardingWizard.rakipKapali = false;
      toast(err.message, 'error');
    }
  }
  onboardingWizard.loadingCompetitors = false;
  renderOnboardingWizard();
}

async function submitOnboardingWizard() {
  onboardingWizard.loading = true;
  renderOnboardingWizard();
  try {
    const result = await api('/api/tenants', {
      method: 'POST',
      body: {
        url: onboardingWizard.normalizedUrl || onboardingWizard.url,
        businessName: onboardingWizard.businessName,
        sector: onboardingWizard.sector,
        city: onboardingWizard.city,
        competitors: selectedCompetitors(),
        competitorsReviewed: true,
        installMethod: onboardingWizard.installMethod,
      },
    });
    onboardingWizard.trackerId = result.trackerId || '';
    onboardingWizard.status = null;
    /* ——— KESİLEN RAKİP SESSİZCE DÜŞMÜYOR (08-14 sunucu sözleşmesi) ———
       ⚠️⚠️ `competitorLimit` yanıtta HER ZAMAN var:
            { plan, packageId, limit, accepted, dropped, droppedDomains, reason, detail }
          `dropped > 0` ise sunucunun hazır Türkçe cümlesi (`detail`) basılıyor;
          panel kendi cümlesini KURMUYOR (iki yüzey ayrışmasın).
       ⚠️ TOAST DEĞİL: bu satırdan hemen sonra `/dashboard`a gidiyoruz ve toast
          4 saniyede kayboluyor; kullanıcı ekran değişirken onu okuyamaz.
          Bilgi kurulum izleyicisiyle birlikte taşınıyor ve panelde "Kurulumun
          hazırlanıyor" kutusunun altında KALICI olarak duruyor.
       ⚠️ `dropped === 0` iken satır hiç basılmıyor: kesme yokken "3 rakipten
          3'ü alındı" demek gürültü. */
    const kesme = result && result.competitorLimit;
    const kesmeNotu = (kesme && Number(kesme.dropped) > 0 && kesme.detail) ? String(kesme.detail) : '';
    /* ⚠️⚠️ ARTIK BEKLEME EKRANI YOK, DOĞRUDAN PANEL (08-14 kullanıcı kararı).
       Eskiden `step = 5` yapılıp sihirbazın içinde dakikalarca dönen bir
       tarama ekranı gösteriliyordu. Tarama zaten arka planda koşuyor ve
       panelde görünüyor; kullanıcıyı orada tutmanın bir kazancı yok.
       ⚠️⚠️ BURADA `loadOperations()` + `pollTenants()` ÇAĞRILIYORDU VE İKİSİ DE
          SESSİZ NO-OP: ikisi de `#operationList` / `#tenantList` arıyor, o
          kimlikler yalnız artık çağrılmayan `renderDashboard()` içinde. Yani
          "panel kendini tazeler" varsayımı YANLIŞTI ve kullanıcı 202'nin
          ardından boş panele düşüyordu (uç Tenant'ı asenkron yaratıyor).
       ⚠️ Yerine `trackerId` sessionStorage'a yazılıyor; panelin boş dalı onu
          okuyup `GET /api/tenants/onboarding/:trackerId` ile yokluyor ve
          "kurulumun hazırlanıyor" durumunu gösteriyor (gerekçe:
          kurulumIzleyicisiniIsle). */
    if (onboardingWizard.trackerId) kurulumIzleyicisiniYaz(onboardingWizard.trackerId, kesmeNotu);
    /* ⚠️ İzleyici yoksa (uç `trackerId` döndürmedi) kalıcı satırın yeri de yok;
       bilgiyi büsbütün kaybetmemek için toast'a düşüyoruz. Kısa ömürlü, ama
       sessizce yutmaktan iyi. */
    toast(kesmeNotu || 'Kurulum tamam. Tarama arka planda başladı.', kesmeNotu ? 'info' : 'ok');
    onboardingWizard.loading = false;
    /* ⚠️⚠️ KAYIT BURADA SİLİNMEK ZORUNDA. Sihirbaz bitti; kayıt kalırsa
       `route()` bir sonraki `/dashboard` ziyaretinde kullanıcıyı 4. adıma geri
       fırlatır ve panele HİÇ ulaşamaz (yenilemeye dayanıklılık, panele
       girememeye dönerdi). */
    sihirbazDurumunuSil();
    refreshPlan();
    navigate('/dashboard', { replace: true });
    return;
  } catch (err) {
    toast(err.message, 'error');
  }
  onboardingWizard.loading = false;
  refreshPlan();
  renderOnboardingWizard();
}

/* ⚠️ Ödemeyi atlayan kullanıcı KAYBEDİLMİYOR: ücretsiz kademede kurulum
   adımlarına devam ediyor, paketi sonradan panelden başlatabiliyor.
   Zorunlu ödeme duvarı koymak, hesabı açmış ama tereddüt eden müşteriyi
   tamamen kaybetmek olurdu. */
function odemeyiAtla() {
  onboardingWizard.odemeBekliyor = false;
  onboardingWizard.paket = '';
  odemeKilidi = false; // vazgeçildi: sihirbaz yeniden çizilebilsin
  /* ⚠️ `zorla: true` — gömülü checkout formu varken sihirbaz kendini
     çizmiyor (gerekçesi `renderOnboardingWizard` başında). Vazgeçen
     kullanıcının ekranı o korumaya takılıp donuk kalmasın diye tek
     bypass burası. */
  renderOnboardingWizard(true);
}

async function pollOnboardingStatus() {
  clearTimeout(onboardingPollTimer);
  if (!onboardingWizard.trackerId) return;
  try {
    onboardingWizard.status = await api(`/api/tenants/onboarding/${onboardingWizard.trackerId}`);
    renderOnboardingWizard();
    if (onboardingWizard.status?.scan?.state === 'completed') {
      await loadTenants();
      await loadOperations();
      return;
    }
    if (onboardingWizard.status?.scan?.state !== 'failed') {
      onboardingPollTimer = setTimeout(pollOnboardingStatus, 4000);
    }
  } catch (err) {
    toast(err.message, 'error');
  }
}

function resetOnboardingWizard() {
  clearTimeout(onboardingPollTimer);
  /* ÖDEME ALANLARI DA SIFIRLANIYOR (08-15 denetim bulgusu). Üçü listede yoktu
     ve `wizardStepContent` ödeme adımını `step`ten ÖNCE kontrol ettiği için,
     ödeme ekranını bir kez görmüş kullanıcının "Siteni ekle"si site formunu
     değil ÖDEME ekranını açıyordu. O ekranda "İleri" yok; üst çubuk da
     basılmadığı için (o da bu sette düzeltildi) hiçbir çıkış kalmıyordu.
     Eskiden zararsızdı çünkü adres `/dashboard`ta kalıyor ve ödeme adımı
     kaydedilmiyordu, yani F5 kullanıcıyı panele çıkarıp durumu temizliyordu;
     sihirbaz kendi adresine taşınınca o iki emniyet de kalktı. */
  Object.assign(onboardingWizard, {
    signup: false,
    step: 1,
    odemeBekliyor: false,
    paket: '',
    odendi: false,
    url: '',
    normalizedUrl: '',
    reachable: null,
    businessName: '',
    sector: '',
    city: '',
    competitors: [],
    selectedCompetitorUrls: [],
    rakipKapali: false,
    rakipHakki: null,
    epostaGitmedi: false,
    installMethod: 'wordpress',
    loading: false,
    loadingCompetitors: false,
    trackerId: '',
    status: null,
  });
  renderOnboardingWizard();
}

function wireOnboardingWizard() {
  // Hesap adımı (signup, step 0): register → otomatik giriş → onboarding step 1.
  $('#wizardAccountForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.target));
    if (!f.consent) { toast('Devam etmek için Kullanım Şartları onayı gerekli.', 'error'); return; }
    onboardingWizard.loading = true; renderOnboardingWizard();
    try {
      const result = await api('/api/auth/register', { method: 'POST', auth: false, body: { email: f.email, password: f.password, name: f.name, phone: f.phone, heardFrom: f.heardFrom } });
      store.token = result.token; store.refreshToken = result.refreshToken; store.role = result.role;
      onboardingWizard.loading = false;
      /* Fatura formu bunları prefill eder (aynı bilgiyi iki kez sordurma). */
      onboardingWizard.hesapAdi = String(f.name || '').trim();
      onboardingWizard.hesapTelefonu = String(f.phone || '').trim();
      /* ⚠️ Paketle gelindiyse Site'ye DEĞİL ödemeye git. `odemeBekliyor`
         ayrı bir bayrak: adım numaralarını kaydırmak `step === 2/3/4`
         kontrollerinin hepsini bozardı. */
      onboardingWizard.step = 1;
      onboardingWizard.odemeBekliyor = Boolean(onboardingWizard.paket);
      /* ⚠️⚠️ DOĞRULAMA E-POSTASI GİDEMEDİYSE SÖYLE (08-14). Sunucu bunu ZATEN
         raporluyor (`verificationEmailSent` + `emailDelivery.sent/configured`)
         ama istemci yanıtın yalnız token alanlarını okuyordu: SMTP düşükse
         kullanıcı hiç gelmeyecek bir e-postayı bekliyordu.
         ⚠️ Toast DEĞİL kalıcı satır: toast 4 saniyede kayboluyor ve sihirbaz
            zaten yeniden çiziliyor. Satır `renderOnboardingWizard` içinde
            basılıyor ki adım değişse de kalsın.
         ⚠️ `=== false` KONTROLÜ ŞART: alan hiç gelmeyen bir sürümde
            `undefined` olur ve o zaman uyarı basmak yanlış olurdu. */
      onboardingWizard.epostaGitmedi = (result && result.verificationEmailSent === false);
      /* ⚠️ Paket özeti için katalog. Hata YUTULUYOR: özet gösterilemese bile
         ödeme düğmesi çalışmalı — `startCheckout` paketi sunucuda doğruluyor.
         ⚠️ Fiyat sunucudan; istemcide sabit rakam yazma. */
      if (onboardingWizard.odemeBekliyor && !billingPaketleri.length) {
        try {
          const b = await api('/api/v1/billing/status');
          billingPaketleri = b?.packages || [];
        } catch { /* özet olmadan devam */ }
      }
      renderOnboardingWizard();
    } catch (err) {
      toast(err.message, 'error');
      onboardingWizard.loading = false; renderOnboardingWizard();
    }
  });
  document.querySelectorAll('.okami-onb [data-pw-toggle]').forEach((btn) => {
    btn.onclick = () => { const inp = btn.parentElement.querySelector('input'); if (inp) inp.type = inp.type === 'password' ? 'text' : 'password'; };
  });

  /* Ödeme adımı her yeniden çizimde formu SIFIRDAN basıyor; son denemedeki
     değerleri geri koyuyoruz ve `/odeme` bir düzeltme notu bıraktıysa onu
     gösteriyoruz (gerekçe `faturaFormunuDoldur` / `faturaDuzeltmeNotu`). */
  const faturaFormu = $('#billingProfileForm');
  if (faturaFormu) { faturaFormunuDoldur(faturaFormu); faturaDuzeltmeNotu(faturaFormu); }

  $('#wizardUrlForm')?.addEventListener('submit', (e) => {
    e.preventDefault();
    onboardingWizard.url = new FormData(e.target).get('url');
    validateWizardUrl();
  });

  $('#wizardBusinessForm')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const data = Object.fromEntries(new FormData(e.target));
    onboardingWizard.businessName = data.businessName;
    onboardingWizard.sector = data.sector;
    onboardingWizard.city = data.city;
    onboardingWizard.step = 3;
    renderOnboardingWizard();
    discoverWizardCompetitors();
  });

  $('#manualCompetitorForm')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const url = normalizeWizardUrl(new FormData(e.target).get('url'));
    if (!url) return;
    /* ⚠️⚠️ HAK DOLUYSA EKLEME (08-14). Sunucu fazlasını zaten kesiyor ve
       kestiğini söylüyor, ama kullanıcının 5 rakip girip 4'ünün "eklenmedi"
       cümlesiyle karşılaşması kötü bir sıra: sınırı ekleme ANINDA söylemek
       daha dürüst. Zaten seçiliyse (tekrar) sessizce geçiyoruz, o bir kesme
       değil yinelenen kayıt.
       ⚠️ Hak bilinmiyorsa ENGELLEMİYORUZ (bkz. rakipHakkiDoldu): olmayan bir
          sınırı ilan etmektense sunucunun kesme cümlesine güveniyoruz. */
    const zatenVar = onboardingWizard.selectedCompetitorUrls.includes(url);
    if (!zatenVar && rakipHakkiDoldu()) {
      const hak = rakipHakkiSayisi();
      toast(`Bu pakette site başına ${hak} rakip takip edilebiliyor; fazlası eklenmiyor.`, 'info');
      return;
    }
    if (!onboardingWizard.competitors.some((c) => c.url === url)) {
      onboardingWizard.competitors.push({ name: domainLabel(url), url });
    }
    if (!zatenVar) onboardingWizard.selectedCompetitorUrls.push(url);
    renderOnboardingWizard();
  });

  document.querySelectorAll('[data-competitor-url]').forEach((input) => {
    input.addEventListener('change', () => {
      const url = input.dataset.competitorUrl;
      const selected = new Set(onboardingWizard.selectedCompetitorUrls);
      /* ⚠️ HAK DOLUYKEN YENİ İŞARET ALINMIYOR: sunucu fazlasını keserdi ve
         kullanıcı ancak kurulumdan SONRA öğrenirdi. İşaret geri alınıyor
         (kutucuk kendi durumunu değiştirdi, DOM'u da geri çeviriyoruz). */
      if (input.checked && !selected.has(url) && rakipHakkiDoldu()) {
        input.checked = false;
        toast(`Bu pakette site başına ${rakipHakkiSayisi()} rakip takip edilebiliyor.`, 'info');
        return;
      }
      if (input.checked) selected.add(url);
      else selected.delete(url);
      onboardingWizard.selectedCompetitorUrls = [...selected];
      /* ⚠️ Durum yazımı burada ELLE: bu yol `renderOnboardingWizard`a
         uğramıyor (odak kaybı), yani tek huni kuralının bilinçli istisnası.
         Yazmazsak yenilemeden sonra seçim geri gelmez. */
      sihirbazDurumunuYaz();
      rakipSayaciniTazele();
    });
  });

  document.querySelectorAll('[data-install-method]').forEach((btn) => {
    btn.onclick = () => {
      onboardingWizard.installMethod = btn.dataset.installMethod;
      renderOnboardingWizard();
    };
  });

  /* ⚠️⚠️ CHECKOUT DİNLEYİCİSİ BURADA DA BAĞLANMALI. `data-checkout-package`
     düğmeleri faturalandırma ekranının render'ında bağlanıyordu; sihirbaz
     ayrı bir render olduğu için oradaki düğme DİNLEYİCİSİZ kalıyordu ve
     "Ödemeye geç" hiçbir şey yapmıyordu (kullanıcı bildirdi). */
  document.querySelectorAll('[data-checkout-package]').forEach((btn) => {
    btn.onclick = () => startCheckout(btn.dataset.checkoutPackage, btn);
  });
  document.getElementById('odemeAtla')?.addEventListener('click', odemeyiAtla);
  document.querySelectorAll('[data-wizard-back]').forEach((btn) => {
    btn.onclick = () => {
      onboardingWizard.step = Math.max(1, onboardingWizard.step - 1);
      renderOnboardingWizard();
    };
  });
  /* Üst çubuktaki logo (yalnız kayıt akışında var) hesap açıldıktan sonra panele
     gider; gerekçe `onboardingWizardShell` içinde. Kabuk BİR KEZ basıldığı için
     (adım geçişleri yalnız `#onboardingWizard` içeriğini çiziyor) adres burada,
     her turda tazeleniyor.
     ⚠️ Özel bir dinleyici YOK: belge düzeyindeki bağlantı yakalayıcısı
        `/dashboard`ı zaten SPA içinde çözüyor ve o adres sihirbazı geri
        AÇMIYOR (geri yükleme yalnız `/register`de). Bağlantının normal bir
        bağlantı olması yeterli. */
  const onbLogo = document.getElementById('onbLogo');
  if (onbLogo) onbLogo.setAttribute('href', Number(onboardingWizard.step) >= 1 ? '/dashboard' : '/');

  $('#wizardCompetitorNext')?.addEventListener('click', () => {
    onboardingWizard.step = 4;
    renderOnboardingWizard();
  });
  $('#wizardSubmit')?.addEventListener('click', submitOnboardingWizard);
  $('#wizardReset')?.addEventListener('click', resetOnboardingWizard);
}

// ───────────────────────── Plan rozeti ─────────────────────────
async function refreshPlan() {
  if (store.role === 'ADMIN') {
    const badge = $('#planBadge');
    if (badge) badge.innerHTML = '<span class="text-amber-300 font-semibold">ADMIN</span>';
    return;
  }
  try {
    const { workspace, usage } = await api('/api/v1/billing/status');
    const remaining = usage?.manualScans?.remaining;
    $('#planBadge').innerHTML = `<span class="text-cyan-300 font-semibold">${esc(workspace.plan)}</span>${Number.isInteger(remaining) ? ` · ${remaining} tarama kaldı` : ''}`;
  } catch { /* sessiz */ }
}

// ───────────────────────── Görünüm: Giriş / Kayıt ─────────────────────────
// Okami login — prototip tasarımı (split-screen: koyu kurt paneli + açık form). Login-only;
// kayıt /register'a (onboarding) gider. Form mantığı/2FA korunur.
function renderLogin() {
  chrome(false);
  forceLightSurface();
  view().innerHTML = `
    <div class="okami-auth">
      <div class="fcard">
        <div class="fbody">
          <a class="f-brand" href="/" aria-label="Okami"><img class="f-logo" src="/img/logo-okami-light.svg" alt="Okami" width="79" height="30"></a>
          <div class="f-head"><h1>Tekrar hoş geldin</h1><p>Hesabına giriş yap ve panele dön.</p></div>
          <form id="authForm">
            <div class="frow"><label class="fl" for="lgEmail">E-posta</label><input id="lgEmail" class="input" name="email" type="email" required autocomplete="email" placeholder="adiniz@eposta.com"></div>
            <div class="frow"><label class="fl" for="lgPass">Şifre</label>
              <div class="pw"><input id="lgPass" class="input" name="password" type="password" required autocomplete="current-password" placeholder="Şifren">
                <button class="pwtog" type="button" data-pw-toggle aria-label="Şifreyi göster"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7z"/><circle cx="12" cy="12" r="3"/></svg></button>
              </div>
            </div>
            <div class="frow-flex">
              <label class="rem"><input type="checkbox" name="remember" checked><span class="box"><svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"><path d="m5 12 5 5 9-11"/></svg></span> Beni hatırla</label>
              <a href="/forgot-password" class="flink">Şifremi unuttum?</a>
            </div>
            <button type="submit" class="btn btn-ink">Giriş yap</button>
          </form>
          <div id="loginVerifyHint" class="vhint hidden"><span class="vhint-warn">E-postanız henüz doğrulanmamış.</span> <a href="/resend-verification" class="flink">Doğrulama e-postasını yeniden gönder</a></div>
        </div>
        <div class="fstrip">Hesabın yok mu? <a href="/register">Ücretsiz dene →</a></div>
      </div>
      <div class="fmeta">
        <span>© ${new Date().getFullYear()} Okami</span>
        <a href="/kvkk.html">KVKK</a>
        <a href="/gizlilik.html">Gizlilik</a>
        <a href="/sozlesme">Kullanım Şartları</a>
      </div>
    </div>`;
  bindThemeControls(view());
  view().querySelectorAll('[data-pw-toggle]').forEach((btn) => {
    btn.onclick = () => {
      const inp = btn.parentElement.querySelector('input');
      if (!inp) return;
      const show = inp.type === 'password';
      inp.type = show ? 'text' : 'password';
      btn.setAttribute('aria-label', show ? 'Şifreyi gizle' : 'Şifreyi göster');
      btn.innerHTML = show
        ? '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M9.9 4.2A9.1 9.1 0 0 1 12 4c7 0 10 8 10 8a13 13 0 0 1-1.7 2.7M6.6 6.6A13 13 0 0 0 2 12s3 8 10 8a9 9 0 0 0 4.4-1.1"/><path d="m2 2 20 20"/></svg>'
        : '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7z"/><circle cx="12" cy="12" r="3"/></svg>';
    };
  });
  $('#authForm').onsubmit = async (e) => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.target));
    const btn = e.target.querySelector('button[type=submit]');
    btn.disabled = true; btn.textContent = '…';
    try {
      const resp = await api('/api/auth/login', { method: 'POST', auth: false, body: { email: f.email, password: f.password } });
      if (resp.totpRequired) { render2faPrompt(f.email, f.password); return; }
      store.token = resp.token; store.refreshToken = resp.refreshToken; store.role = resp.role;
      navigate('/dashboard', { replace: true });
    } catch (err) {
      toast(err.message, 'error');
      if (err.status === 403 || err.code === 'EMAIL_NOT_VERIFIED') $('#loginVerifyHint')?.classList.remove('hidden');
      btn.disabled = false; btn.textContent = 'Giriş yap';
    }
  };
}

// Dönen 3B ASCII kurt (prosedürel nokta-bulutu + z-buffer gölgeleme). prototype-login.html'den.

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
  const planPackages = packages.filter((pkg) => pkg.plan);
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

/* UYARI: İKİNCİ PARAMETRE (08-15): haftalık serideki rakip alanları sunucuda
   "hiç taranmış rakip yoksa 0" varsayımıyla dolduruluyor, yani seriye bakarak
   ölçülmüş sıfır ile ölçülmemiş ayırt edilemiyor. Hükmü insights yükü veriyor
   (`rakipOrtalamasiVar`); ölçüm yoksa rakip ve fark rozetleri tire basıyor. */
function visibilityTimelinePanel(timeline, insights) {
  const weeks = Array.isArray(timeline?.weeks) ? timeline.weeks : [];
  const latest = weeks[weeks.length - 1] || null;
  const previous = weeks.length > 1 ? weeks[weeks.length - 2] : null;
  const scoreDelta = latest && previous ? latest.clientScore - previous.clientScore : null;
  const rakipOlculdu = rakipOrtalamasiVar(insights);
  const gap = (latest && rakipOlculdu) ? latest.clientGap : null;

  return `<section class="card mb-6">
    <div class="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-3 mb-4">
      <div>
        <div class="text-sm font-semibold text-white">AI Visibility Timeline</div>
        <div class="text-xs text-gray-500 mt-1">Haftalık marka görünürlüğü ve rakip ortalaması</div>
      </div>
      <div class="flex flex-wrap gap-2 text-[11px]">
        <span class="rounded bg-cyan-500/10 text-cyan-300 px-2 py-1">Marka ${latest ? pct(latest.clientScore) : '—'}</span>
        <span class="rounded bg-amber-500/10 text-amber-300 px-2 py-1">Rakip ${(latest && rakipOlculdu) ? pct(latest.avgCompetitorScore) : '—'}</span>
        <span class="rounded bg-white/5 text-gray-300 px-2 py-1">Fark ${typeof gap === 'number' ? signedPoints(gap) : '—'} puan</span>
        <span class="rounded bg-white/5 text-gray-300 px-2 py-1">Hafta ${typeof scoreDelta === 'number' ? signedPoints(scoreDelta) : '—'} puan</span>
      </div>
    </div>
    <div class="grid xl:grid-cols-[1.35fr_.65fr] gap-5">
      <div>
        ${visibilityTimelineChart(weeks, rakipOlculdu)}
        <div class="flex flex-wrap gap-4 text-[11px] text-gray-400 mt-3">
          <span class="inline-flex items-center gap-2"><span class="w-3 h-1 rounded bg-cyan-400"></span> Marka görünürlüğü</span>
          ${rakipOlculdu ? '<span class="inline-flex items-center gap-2"><span class="w-3 h-1 rounded bg-amber-500"></span> Rakip ortalaması</span>' : ''}
        </div>
      </div>
      <div class="space-y-5">
        ${weeklySummaryPanel(timeline?.weeklySummary)}
        <div>
          <div class="text-sm font-semibold text-white mb-3">Yükselen / düşen sorgular</div>
          ${queryChangeRows(timeline?.queryChanges)}
        </div>
      </div>
    </div>
  </section>`;
}

// ───────────────────────── Görünüm: Site detayı ─────────────────────────
// Önce/Sonra ticari paneli — pilot raporundan (before/after, kazanılan/kaybedilen sorgu, rakip farkı).
function pilotPanel(report) {
  if (!report || !report.beforeAfter || !report.successMetrics) return '';
  const ba = report.beforeAfter;
  const sm = report.successMetrics;
  const vis = sm.visibility || {};
  if (vis.baseline == null && vis.current == null) return ''; // hiç tarama yok

  const wins = (sm.queryWins && sm.queryWins.queries) || [];
  const losses = (sm.queryLosses && sm.queryLosses.queries) || [];
  const gap = sm.competitorGap || {};
  const goals = report.goalProgress || {};
  const meta = report.pilot || {};

  // Ölçüm bütünlüğü: motor seti değiştiyse havuz % kıyaslanamaz → ortak-motor farkını
  // başlık yap (yanlış "düştü" paniğini önler), havuz rakamlarını alttaki nota indir.
  const ce = ba.commonEngines;
  const useCommon = Boolean(ce && ce.engineSetChanged && ce.comparable);
  const beforeVal = useCommon ? ce.baselineScore : vis.baseline;
  const afterVal = useCommon ? ce.currentScore : vis.current;
  const lift = useCommon
    ? ce.deltaScore
    : ba.hasComparison && typeof ba.deltaScore === 'number' ? ba.deltaScore : null;
  const liftBadge = lift === null ? ''
    : lift > 0 ? `<span class="badge pos" style="font-size:13px;">▲ +${lift} puan</span>`
    : lift < 0 ? `<span class="badge neg" style="font-size:13px;">▼ ${lift} puan</span>`
    : '<span class="badge neutral" style="font-size:13px;">değişim yok</span>';

  const compDelta = (typeof vis.current === 'number' && typeof gap.avgCompetitor === 'number')
    ? Math.round(vis.current - gap.avgCompetitor) : null;

  const chips = (list, rateColor) => list.length
    ? list.slice(0, 6).map((q) =>
        `<div class="rowline">
          <span class="truncate">${esc(q.query)}</span>
          <span style="color:${rateColor}; white-space:nowrap;">${pct((q.baselineRate || 0) * 100)} → ${pct((q.currentRate || 0) * 100)}</span>
        </div>`).join('')
    : '<div class="tiny" style="padding:9px 0;">—</div>';

  const heroTag = useCommon ? ' <span class="tiny" style="text-transform:none; letter-spacing:0;">(ortak motorlar)</span>' : '';
  const hero = ba.hasComparison
    ? `<div style="text-align:center;">
         <div class="tiny" style="text-transform:uppercase; letter-spacing:0.08em;">Kurulumdan önce${heroTag}</div>
         <div class="stat-n" style="color:var(--sub); margin-top:7px;">${pct(beforeVal)}</div>
       </div>
       <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="var(--sub)" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14"/><path d="M13 6l6 6-6 6"/></svg>
       <div style="text-align:center;">
         <div class="tiny" style="text-transform:uppercase; letter-spacing:0.08em;">${meta.windowDays || 7} gün sonra${heroTag}</div>
         <div class="stat-n" style="color:var(--accent); margin-top:7px;">${pct(afterVal)}</div>
       </div>
       <div>${liftBadge}</div>`
    : `<div style="text-align:center;">
         <div class="tiny" style="text-transform:uppercase; letter-spacing:0.08em;">Taban görünürlük (kurulum)</div>
         <div class="stat-n" style="color:var(--accent); margin-top:7px;">${pct(vis.baseline ?? vis.current)}</div>
       </div>
       <div class="tiny" style="max-width:20rem;">İçerikleri ekleyip ikinci taramayı çalıştırınca önce/sonra karşılaştırması burada görünür.</div>`;

  // Motor seti değiştiyse: havuz %'sinin kıyaslanamazlığını dürüstçe açıkla + düşen motorları göster.
  const coverageNote = (ce && ce.engineSetChanged) ? `
      <div style="margin-bottom:18px; border:1px solid color-mix(in srgb, var(--warn) 25%, transparent); background:var(--warn-soft); border-radius:12px; padding:8px 12px; font-size:11px; color:var(--warn);">
        Motor seti bu taramada değişti: <b>havuz %'si</b> (tüm motorlar: ${pct(vis.baseline)} → ${pct(vis.current)}) önceki taramayla doğrudan kıyaslanamaz; yukarıdaki rakamlar ortak motorlardan. ${ce.dropped && ce.dropped.length ? `Bu taramada ölçülemeyen: <b>${ce.dropped.map((d) => esc(d.label)).join(', ')}</b> (kota/limit olabilir).` : ''}
      </div>` : '';

  return `
    <section class="card" style="margin-bottom:18px;">
      <div style="display:flex; align-items:center; justify-content:space-between; gap:12px; flex-wrap:wrap; margin-bottom:18px;">
        <div class="kicker"><span class="mk"></span> Önce / Sonra: kurulumun etkisi</div>
        <div class="tiny">Pilot ${meta.dayNumber || 1}. gün · ${sm.scans || 0} tarama · hedef ${goals.done || 0}/${goals.total || 5}</div>
      </div>

      <div style="display:flex; align-items:center; gap:26px; flex-wrap:wrap; margin-bottom:18px;">
        ${hero}
        <div style="margin-left:auto; text-align:right;">
          <div class="tiny" style="text-transform:uppercase; letter-spacing:0.08em;">Rakip farkı</div>
          <div style="font-size:20px; font-weight:700; margin-top:6px; color:${compDelta === null ? 'var(--sub)' : compDelta >= 0 ? 'var(--pos)' : 'var(--neg)'};">${compDelta === null ? '—' : `${compDelta >= 0 ? '+' : ''}${compDelta}`}</div>
          <div class="tiny">rakip ort. ${pct(gap.avgCompetitor)}</div>
        </div>
      </div>

      ${coverageNote}

      <div class="grid2">
        <div>
          <div class="sub" style="color:var(--pos); font-weight:600; margin-bottom:8px;">Kazanılan sorgular (${(sm.queryWins && sm.queryWins.count) || 0})</div>
          ${chips(wins, 'var(--pos)')}
        </div>
        <div>
          <div class="sub" style="color:var(--neg); font-weight:600; margin-bottom:8px;">Hâlâ kaybedilen sorgular (${(sm.queryLosses && sm.queryLosses.count) || 0})</div>
          ${chips(losses, 'var(--sub)')}
        </div>
      </div>
    </section>`;
}

// Takip edilen sorguları yönet (#10): düzenle/sil/ağırlıklandır + versiyon geri yükle.
async function renderQueryManager(id) {
  chrome(true);
  view().innerHTML = `<a href="/tenant/${esc(id)}" class="text-sm text-gray-400 hover:text-white">← Tenant'a dön</a><div class="mt-4">${spinner('Sorgular yükleniyor…')}</div>`;
  let data;
  try { data = await api(`/api/tenants/${id}/queries`); }
  catch (err) { view().innerHTML = `<div class="text-red-300">${esc(err.message)}</div>`; return; }

  // #3 — sektör-özel sorgu paketi önerisi (opsiyonel; tek-tık eklenir).
  let sectorPack = null;
  try { sectorPack = await api(`/api/v1/insights/${encodeURIComponent(id)}/sector-queries`); } catch { /* öneri opsiyonel */ }

  const maxQ = data.maxQueries || 8;
  let rows = (data.queries || []).map((q) => ({ text: q.text, weight: Number(q.weight) || 1 }));
  let versions = data.versions || [];

  const rowHtml = (r, i) => `
    <div class="flex items-center gap-2" data-qrow="${i}">
      <input data-qtext class="flex-1 bg-black/30 border border-white/10 rounded-lg px-3 py-2 text-sm focus:border-cyan-400 outline-none" value="${esc(r.text)}" placeholder="marka-nötr sorgu (örn. en iyi rize çiçekçi öner)">
      <input data-qweight type="number" min="0.1" max="10" step="0.5" class="w-20 bg-black/30 border border-white/10 rounded-lg px-2 py-2 text-sm focus:border-cyan-400 outline-none text-center" value="${Number(r.weight) || 1}" title="ağırlık (skordaki önem; 1 = normal)">
      <button data-qdel type="button" class="btn text-red-300 hover:text-red-200 px-2 py-2 text-sm" title="sil">✕</button>
    </div>`;

  function collectRows() {
    return [...view().querySelectorAll('[data-qrow]')].map((el) => ({
      text: el.querySelector('[data-qtext]').value.trim(),
      weight: Number(el.querySelector('[data-qweight]').value) || 1,
    })).filter((r) => r.text);
  }

  function qstatus(msg, kind) {
    const s = $('#qstatus'); if (!s) return;
    const p = { info: 'border-sky-500/40 bg-sky-500/10 text-sky-200', success: 'border-emerald-500/40 bg-emerald-500/10 text-emerald-200', error: 'border-red-500/40 bg-red-500/10 text-red-200' };
    s.className = 'mt-3 text-xs rounded-lg px-3 py-2 border ' + (p[kind] || p.info);
    s.textContent = msg; s.classList.remove('hidden');
  }

  function paint() {
    const versionOptions = versions.map((v) => `<option value="${v.version}">v${v.version} · ${v.count} sorgu · ${dateShortTR(v.savedAt)}${v.note ? ' · ' + esc(v.note) : ''}</option>`).join('');
    view().innerHTML = `
      <a href="/tenant/${esc(id)}" class="text-sm text-gray-400 hover:text-white">← Tenant'a dön</a>
      <h1 class="text-xl font-bold text-white mt-3 mb-1">Takip edilen sorguları yönet</h1>
      <p class="text-sm text-gray-400 mb-5">Bunlar AI motorlarında görünürlüğünü ölçtüğümüz <b>marka-nötr</b> sorgular. Düzenle, sil veya ekle; <b>ağırlık</b> ile bir sorgunun skordaki önemini artır (1 = normal). En fazla ${maxQ} sorgu.</p>

      <div class="card mb-4">
        <div class="flex items-center gap-2 text-[11px] text-gray-500 mb-2 px-1"><span class="flex-1">Sorgu</span><span class="w-20 text-center">Ağırlık</span><span class="w-8"></span></div>
        <div id="qrows" class="space-y-2">${rows.map(rowHtml).join('')}</div>
        <button id="qadd" type="button" class="btn text-cyan-300 hover:text-cyan-200 text-sm mt-3">+ Sorgu ekle</button>
        <div id="qstatus" class="hidden mt-3 text-xs rounded-lg px-3 py-2 border"></div>
        <div class="flex flex-wrap gap-2 mt-4">
          <button id="qsave" type="button" class="dbtn dbtn-solid dbtn-sm text-sm">Kaydet</button>
          <button id="qregen" type="button" class="btn bg-white/5 hover:bg-white/10 border border-white/10 px-4 py-2 rounded-lg text-sm">🤖 AI ile yeniden üret</button>
        </div>
        <p class="text-[11px] text-gray-500 mt-3">Sorgu setini değiştirmek skor zaman serisini etkiler; karşılaştırma için tutarlı kalması iyidir. Her kayıt bir versiyon oluşturur. Marka/firma adı içeren sorgular adil ölçüm için elenir.</p>
        ${sectorPack && Array.isArray(sectorPack.queries) && sectorPack.queries.length ? `
        <div class="mt-4 pt-3 border-t border-white/5">
          <div class="text-[11px] text-gray-500 mb-2">💡 <b>${esc(sectorPack.label)}</b> için hazır öneriler (tıkla → ekle):</div>
          <div class="flex flex-wrap gap-1.5">${sectorPack.queries.map((q) => `<button type="button" data-qsugg="${esc(q)}" class="btn text-[11px] rounded-full bg-cyan-500/10 hover:bg-cyan-500/20 border border-cyan-400/20 text-cyan-200 px-2.5 py-1">+ ${esc(q)}</button>`).join('')}</div>
        </div>` : ''}
      </div>

      <div class="card">
        <div class="text-sm font-semibold text-white mb-2">Versiyon geçmişi</div>
        ${versions.length ? `<div class="flex flex-wrap gap-2 items-center">
          <select id="qversion" class="bg-black/30 border border-white/10 rounded-lg px-3 py-2 text-sm">${versionOptions}</select>
          <button id="qrestore" type="button" class="btn bg-white/5 hover:bg-white/10 border border-white/10 px-3 py-2 rounded-lg text-sm">Bu versiyonu geri yükle</button>
        </div>` : '<div class="text-sm text-gray-500">Henüz kaydedilmiş versiyon yok.</div>'}
      </div>`;
    bind();
  }

  function bind() {
    $('#qadd').onclick = () => {
      rows = collectRows();
      if (rows.length >= maxQ) { qstatus(`En fazla ${maxQ} sorgu ekleyebilirsiniz.`, 'error'); return; }
      rows.push({ text: '', weight: 1 }); paint();
    };
    view().querySelectorAll('[data-qdel]').forEach((b) => b.onclick = () => {
      rows = collectRows(); rows.splice(Number(b.closest('[data-qrow]').dataset.qrow), 1); paint();
    });
    view().querySelectorAll('[data-qsugg]').forEach((b) => b.onclick = () => {
      rows = collectRows();
      if (rows.length >= maxQ) { qstatus(`En fazla ${maxQ} sorgu ekleyebilirsiniz.`, 'error'); return; }
      const text = b.dataset.qsugg;
      if (rows.some((r) => r.text.toLowerCase() === text.toLowerCase())) { qstatus('Bu sorgu zaten ekli.', 'info'); return; }
      rows.push({ text, weight: 1 }); paint();
    });
    $('#qsave').onclick = async () => {
      const queries = collectRows();
      if (!queries.length) { qstatus('En az bir sorgu gerekli.', 'error'); return; }
      $('#qsave').disabled = true; qstatus('Kaydediliyor…', 'info');
      try {
        const r = await api(`/api/tenants/${id}/queries`, { method: 'PUT', body: { queries } });
        rows = (r.queries || []).map((q) => ({ text: q.text, weight: Number(q.weight) || 1 })); versions = r.versions || versions; paint();
        qstatus('Kaydedildi. Sonraki taramada bu set + ağırlıklar kullanılır.', 'success');
      } catch (err) { $('#qsave').disabled = false; qstatus(err.message, 'error'); }
    };
    $('#qregen').onclick = async () => {
      if (!window.confirm('Sorgular AI ile yeniden üretilecek; mevcut set bir versiyona kaydedilecek. Devam edilsin mi?')) return;
      $('#qregen').disabled = true; qstatus('AI sorguları üretiyor…', 'info');
      try {
        const r = await api(`/api/tenants/${id}/queries/regenerate`, { method: 'POST', body: {} });
        rows = (r.queries || []).map((q) => ({ text: q.text, weight: Number(q.weight) || 1 })); versions = r.versions || versions; paint();
        qstatus(r.regenerated ? 'Yeni sorgular üretildi.' : (r.message || 'Üretilemedi; mevcut set korundu.'), r.regenerated ? 'success' : 'error');
      } catch (err) { $('#qregen').disabled = false; qstatus(err.message, 'error'); }
    };
    const restoreBtn = $('#qrestore');
    if (restoreBtn) restoreBtn.onclick = async () => {
      const version = Number($('#qversion').value);
      restoreBtn.disabled = true; qstatus('Geri yükleniyor…', 'info');
      try {
        const r = await api(`/api/tenants/${id}/queries/restore`, { method: 'POST', body: { version } });
        rows = (r.queries || []).map((q) => ({ text: q.text, weight: Number(q.weight) || 1 })); versions = r.versions || versions; paint();
        qstatus(`v${version} geri yüklendi.`, 'success');
      } catch (err) { restoreBtn.disabled = false; qstatus(err.message, 'error'); }
    };
  }

  paint();
}

// Ses Payı (SoV) tablosu (rakip incelemesinden): tenant + rakipler AYNI marka-nötr
// sorgularda skorlanır (fair benchmark). YALNIZ mevcut son benchmark'ı kullanır —
// YENİ tarama tetiklemez. Veri eksikse (tenant skoru yok / skorlu rakip yok) gizli.
function sovPanel(insights) {
  const you = typeof insights?.clientScore === 'number' ? insights.clientScore : null;
  const rivals = (insights?.competitors || [])
    .filter((c) => typeof c.score === 'number')
    .map((c) => ({ name: c.name, score: c.score, isYou: false }));
  if (you === null || !rivals.length) return '';

  const yourName = insights?.tenant?.name || '';
  const participants = [{ name: yourName, score: you, isYou: true }, ...rivals]
    .sort((a, b) => b.score - a.score);
  const total = participants.reduce((sum, p) => sum + Math.max(0, p.score), 0);
  const topRivalScore = Math.max(...rivals.map((r) => r.score));
  const leading = you > 0 && you >= topRivalScore; // öndeyken (veya zirvede berabere) yeşil rozet
  const yourRank = participants.findIndex((p) => p.isYou) + 1;
  const avgRival = typeof insights?.avgCompetitorScore === 'number' ? insights.avgCompetitorScore : null;

  const rows = participants.map((p) => {
    const share = total > 0 ? Math.round((Math.max(0, p.score) / total) * 100) : 0;
    return `<div style="padding:8px 0;">
      <div style="display:flex; align-items:center; justify-content:space-between; gap:12px; font-size:13px;">
        <span class="truncate" style="${p.isYou ? 'color:var(--accent); font-weight:600;' : 'color:var(--ink);'}">${p.isYou ? 'Siz' : esc(p.name)}${p.isYou && yourName ? ` <span class="tiny" style="font-weight:400;">· ${esc(yourName)}</span>` : ''}</span>
        <span style="flex-shrink:0; ${p.isYou ? 'color:var(--accent);' : 'color:var(--sub);'}">${pct(p.score)} <span class="tiny">· ses payı %${share}</span></span>
      </div>
      <div class="bar${p.isYou ? '' : ' muted'}" style="margin-top:6px;"><i style="width:${Math.max(2, share)}%"></i></div>
    </div>`;
  }).join('');

  return `<section class="card" style="margin-bottom:18px;${leading ? ' border-color:color-mix(in srgb, var(--pos) 28%, transparent);' : ''}">
    <div style="display:flex; align-items:flex-start; justify-content:space-between; gap:12px; flex-wrap:wrap; margin-bottom:14px;">
      <div>
        <div class="kicker"><span class="mk"></span> Ses Payı (SoV)</div>
        <div class="sub" style="margin-top:8px;">Siz ve rakipleriniz AYNI marka-nötr sorgularda ölçülür. Siz %${Math.round(you)}${avgRival !== null ? ` · Rakip ort. %${Math.round(avgRival)}` : ''}.</div>
      </div>
      ${leading
        ? '<span class="badge pos">Öndesiniz</span>'
        : `<span class="badge neutral">${yourRank}. sıradasınız</span>`}
    </div>
    <div>${rows}</div>
    <div class="tiny" style="margin-top:12px;">Ses payı = bu sorgulardaki toplam görünürlük içindeki göreli payınız. Görünürlük oranları son tamamlanmış taramadan gelir; bu tablo yeni tarama yapmaz.</div>
  </section>`;
}

// Tenant detay bölümleri sol sidebar'da: Genel bakış / AI Görünürlük / SEO / İçerik / Kurulum.
function tenantNavItem(key, label, active) {
  const icons = { overview: '▦', visibility: '◉', seo: '↗', content: '◇', setup: '⌁' };
  return `<button type="button" data-tenant-tab="${key}" class="tenant-nav-item${active ? ' is-active' : ''}" aria-current="${active ? 'page' : 'false'}"><span class="ic" aria-hidden="true">${icons[key] || '·'}</span>${esc(label)}</button>`;
}
function tenantSidebar(visibilityScore, competitorGap) {
  const gap = (competitorGap === null || competitorGap === undefined) ? ''
    : `<span title="Rakip ortalamasına göre fark" style="color:${competitorGap >= 0 ? 'var(--pos)' : 'var(--neg)'};font-weight:650;">${competitorGap >= 0 ? '+' : ''}${competitorGap}</span>`;
  return `<aside class="tenant-sidebar">
    <div class="tenant-nav-score">
      <div class="l">Görünürlük</div>
      <div class="v"><strong>${pct(visibilityScore)}</strong>${gap}</div>
    </div>
    <nav class="tenant-nav" id="tenantTabs" aria-label="Site bölümleri">
      ${tenantNavItem('overview', 'Genel bakış', true)}
      ${tenantNavItem('visibility', 'AI görünürlük', false)}
      ${tenantNavItem('seo', 'SEO', false)}
      ${tenantNavItem('content', 'İçerik', false)}
      ${tenantNavItem('setup', 'Kurulum', false)}
    </nav>
  </aside>`;
}
function wireTenantTabs() {
  const bar = $('#tenantTabs');
  if (!bar) return;
  const items = bar.querySelectorAll('[data-tenant-tab]');
  items.forEach((btn) => {
    btn.onclick = () => {
      const key = btn.dataset.tenantTab;
      items.forEach((b) => {
        const on = b.dataset.tenantTab === key;
        b.classList.toggle('is-active', on);
        b.setAttribute('aria-current', on ? 'page' : 'false');
      });
      document.querySelectorAll('[data-tab-panel]').forEach((p) => {
        p.classList.toggle('hidden', p.dataset.tabPanel !== key);
      });
      try { window.scrollTo({ top: 0, behavior: 'smooth' }); } catch { window.scrollTo(0, 0); }
    };
  });
}

// Teknik SEO crawl paneli (#Faz 4b): kırık link + redirect zinciri + duplicate.
function technicalCrawlPanelHtml(s) {
  const latest = s?.latest || null;
  const isAdmin = store.role === 'ADMIN';
  if (!latest && !isAdmin) return ''; // veri yok + admin değil → gizli
  const runBtn = isAdmin
    ? '<button type="button" data-tech-run class="btn shrink-0 rounded-lg border border-sky-400/30 bg-sky-500/10 px-3 py-1.5 text-[11px] text-sky-200 hover:bg-sky-500/20">Şimdi tara</button>'
    : '';
  const head = `<div class="flex items-start justify-between gap-3 mb-3 flex-wrap">
      <div>
        <div class="kicker"><span class="mk"></span>Teknik SEO taraması</div>
        <div class="text-xs text-gray-500 mt-1">Kırık link, redirect zinciri ve duplicate içerik. Sitenizi sınırlı + güvenli tarar (ücretsiz).</div>
      </div>
      ${runBtn}
    </div>`;
  if (!latest) {
    return `<section class="card mb-6 border border-sky-400/15">${head}
      <div class="text-sm text-gray-400">Henüz tarama yok. "Şimdi tara" ile başlatın.</div>
    </section>`;
  }
  const r = latest.results || {};
  const broken = Array.isArray(r.brokenLinks) ? r.brokenLinks : [];
  const redirects = Array.isArray(r.redirectChains) ? r.redirectChains : [];
  const dups = Array.isArray(r.duplicates) ? r.duplicates : [];
  const stat = (n, label, cls) => `<div class="text-center"><div class="text-2xl font-bold ${n ? cls : 'text-emerald-300'}">${n}</div><div class="text-[11px] text-gray-500">${label}</div></div>`;
  const list = (items, render) => items.length
    ? `<div class="space-y-1 mt-2">${items.slice(0, 6).map(render).join('')}</div>`
    : '<div class="text-[11px] text-gray-600 mt-1">Yok 👍</div>';
  return `<section class="card mb-6 border border-sky-400/15">${head}
    <div class="flex gap-6 mb-3">
      ${stat(broken.length, 'kırık link', 'text-red-300')}
      ${stat(redirects.length, 'redirect', 'text-amber-300')}
      ${stat(dups.length, 'duplicate grup', 'text-amber-300')}
      <div class="text-center"><div class="text-2xl font-bold text-gray-300">${r.pagesCrawled || 0}</div><div class="text-[11px] text-gray-500">sayfa tarandı</div></div>
    </div>
    <div class="grid sm:grid-cols-2 gap-4 text-xs">
      <div><div class="text-[11px] uppercase tracking-wide text-gray-500">Kırık linkler</div>
        ${list(broken, (b) => `<div class="flex justify-between gap-2"><span class="text-gray-300 truncate">${esc(b.url)}</span><span class="text-red-300 shrink-0">${b.status || 'erişilemedi'}</span></div>`)}</div>
      <div><div class="text-[11px] uppercase tracking-wide text-gray-500">Redirect zincirleri</div>
        ${list(redirects, (rc) => `<div class="flex justify-between gap-2"><span class="text-gray-300 truncate">${esc(rc.url)}${rc.loop ? ' 🔁' : ''}</span><span class="text-amber-300 shrink-0">${rc.hops} hop → ${rc.finalStatus || '?'}</span></div>`)}</div>
    </div>
    ${dups.length ? `<div class="mt-3 text-xs"><div class="text-[11px] uppercase tracking-wide text-gray-500">Duplicate içerik grupları</div>${dups.slice(0, 4).map((d) => `<div class="text-gray-400 mt-1 truncate">${d.urls.map((u) => esc(u)).join(' = ')}</div>`).join('')}</div>` : ''}
    ${(broken.length || redirects.length || dups.length) && isAdmin ? `<div class="mt-3 pt-3 border-t border-white/5">
      <button type="button" data-tech-fix-wp class="btn rounded-lg border border-emerald-400/30 bg-emerald-500/10 px-3 py-1.5 text-[11px] text-emerald-200 hover:bg-emerald-500/20">📝 WP'ye düzeltme taslağı gönder</button>
      <span class="text-[10px] text-gray-600 ml-2">Bulgular + on-page düzeltmeler tenant WP'sine DRAFT görev-listesi olarak basılır (yayınlanmaz).</span>
    </div>` : ''}
    <div class="text-[10px] text-gray-600 mt-3">Son tarama: ${dateTR(latest.checkedAt)} · ${r.linksChecked || 0} link kontrol edildi.</div>
  </section>`;
}

async function loadTechnicalCrawlPanel(id) {
  const host = $('#technicalCrawlPanel');
  if (!host) return;
  let s;
  try { s = await api(`/api/v1/insights/${encodeURIComponent(id)}/technical-crawl`); }
  catch { host.innerHTML = ''; return; }
  host.innerHTML = technicalCrawlPanelHtml(s);
  host.querySelector('[data-tech-run]')?.addEventListener('click', async (e) => {
    const btn = e.currentTarget; const old = btn.textContent;
    if (!window.confirm('Siteniz taranacak (sınırlı sayıda sayfa/link). Devam edilsin mi?')) return;
    btn.disabled = true; btn.textContent = 'Taranıyor…';
    try {
      const res = await api(`/api/v1/insights/${encodeURIComponent(id)}/technical-crawl/run`, { method: 'POST', body: {} });
      toast(res.skipped ? `Atlandı: ${res.reason}` : `Tarama bitti: ${res.brokenLinks?.length || 0} kırık, ${res.redirectChains?.length || 0} redirect, ${res.duplicates?.length || 0} duplicate.`, res.skipped ? 'info' : 'ok');
      await loadTechnicalCrawlPanel(id);
    } catch (err) { toast(err.message, 'error'); btn.disabled = false; btn.textContent = old; }
  });
  // #14: düzeltme listesini WP'ye DRAFT görev-sayfası olarak gönder (içerik autopilot'unun WP yolu).
  host.querySelector('[data-tech-fix-wp]')?.addEventListener('click', async (e) => {
    const btn = e.currentTarget; const old = btn.textContent;
    btn.disabled = true; btn.textContent = 'Gönderiliyor…';
    try {
      const res = await api(`/api/v1/insights/${encodeURIComponent(id)}/technical-fix/publish`, { method: 'POST', body: {} });
      if (res.skipped) toast('Düzeltilecek bulgu yok 👍', 'info');
      else toast(`WP'de düzeltme taslağı oluşturuldu (${res.count} madde).${res.wpUrl ? ' WP panelinden açabilirsiniz.' : ''}`, 'ok');
    } catch (err) { toast(err.message, 'error'); }
    btn.disabled = false; btn.textContent = old;
  });
}

// Basit inline SVG sparkline (motor-bazlı trend, A2). null noktalar atlanır.
function sparkline(points, { w = 88, h = 22 } = {}) {
  const arr = Array.isArray(points) ? points : [];
  const vals = arr.map((p, i) => ({ p, i })).filter((d) => typeof d.p === 'number');
  if (vals.length < 2) return '';
  const n = arr.length;
  const x = (i) => (n > 1 ? (i / (n - 1)) * w : 0);
  const y = (p) => h - (Math.max(0, Math.min(100, p)) / 100) * h;
  const d = vals.map((v, k) => `${k === 0 ? 'M' : 'L'}${x(v.i).toFixed(1)},${y(v.p).toFixed(1)}`).join(' ');
  return `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" style="overflow:visible"><path d="${d}" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round" stroke-linecap="round"/></svg>`;
}

// Doğrulama döngüsü ilerleme checklist'i (B1).
function verificationLoopWidget(p) {
  if (!p || !Array.isArray(p.steps)) return '';
  const dot = (done) => done ? '<span class="text-emerald-400">●</span>' : '<span class="text-gray-600">○</span>';
  return `<div class="card mb-4">
    <div class="flex items-center justify-between mb-3">
      <div class="text-sm font-semibold text-white">Sonuca giden yol</div>
      <div class="text-xs text-gray-400">${esc(p.done)}/${esc(p.total)} adım${p.percent === 100 ? ' · tamamlandı 🎉' : ''}</div>
    </div>
    <div class="h-1.5 bg-white/10 rounded-full overflow-hidden mb-3"><div class="h-full bg-emerald-400" style="width:${esc(p.percent)}%"></div></div>
    <div class="grid sm:grid-cols-2 gap-1.5 text-sm">
      ${p.steps.map((s) => `<div class="flex items-center gap-2 ${s.done ? 'text-gray-300' : 'text-gray-500'}">${dot(s.done)} ${esc(s.label)}</div>`).join('')}
    </div>
  </div>`;
}

// Anlık anomali/uyarı banner'ı (B2): çözülmemiş WARNING/CRITICAL.
// Uyarı bandı kapat/ertele durumu localStorage'da, uyarı setinin imzasına bağlı:
// yeni/farklı uyarı gelince (imza değişince) bant tekrar görünür — gerçek sorunu kalıcı susturmaz.
function anomalySignature(anomalies) {
  return anomalies.map((a) => `${a.severity || ''}:${a.description || ''}:${a.createdAt || ''}`).join('|');
}
function anomalyDismissKey(tenantId) { return `geo_anomaly_dismiss_${tenantId || 'x'}`; }
function anomalyIsHidden(tenantId, sig) {
  try {
    const s = JSON.parse(localStorage.getItem(anomalyDismissKey(tenantId)) || 'null');
    if (!s || s.sig !== sig) return false;          // farklı uyarı seti → tekrar göster
    return s.until === 0 || Date.now() < s.until;   // kalıcı kapatıldı VEYA erteleme süresi dolmadı
  } catch { return false; }
}
function anomalyBanner(anomalies, tenantId) {
  if (!Array.isArray(anomalies) || !anomalies.length) return '';
  const sig = anomalySignature(anomalies);
  if (anomalyIsHidden(tenantId, sig)) return '';
  return `<div class="anomaly-banner mb-4 rounded-xl border border-amber-500/25 bg-amber-500/10 px-4 py-3" data-anomaly-sig="${esc(sig)}">
    <div class="flex items-start justify-between gap-3 mb-1">
      <div class="text-[13px] font-semibold text-amber-200">⚠️ Dikkat gerektiren ${esc(anomalies.length)} uyarı</div>
      <div style="display:flex;align-items:center;gap:6px;flex-shrink:0;">
        <button type="button" data-anomaly-snooze title="1 gün sonra tekrar göster" style="font-size:11px;font-weight:600;color:var(--warn);background:transparent;border:1px solid color-mix(in srgb,var(--warn) 32%,transparent);border-radius:8px;padding:3px 9px;cursor:pointer;line-height:1;">Sonra hatırlat</button>
        <button type="button" data-anomaly-dismiss aria-label="Uyarıyı kapat" title="Kapat" style="font-size:14px;color:var(--warn);background:transparent;border:0;border-radius:8px;padding:2px 7px;cursor:pointer;line-height:1;">✕</button>
      </div>
    </div>
    <ul class="text-xs text-amber-100/90 space-y-1">
      ${anomalies.map((a) => `<li>${a.severity === 'CRITICAL' ? '🔴' : '🟠'} ${esc(a.description)} <span class="text-amber-300/60">· ${dateShortTR(a.createdAt)}</span></li>`).join('')}
    </ul>
  </div>`;
}
function wireAnomalyBanner(tenantId) {
  const banner = document.querySelector('.anomaly-banner');
  if (!banner) return;
  const sig = banner.dataset.anomalySig || '';
  const close = (until, msg) => {
    try { localStorage.setItem(anomalyDismissKey(tenantId), JSON.stringify({ sig, until })); } catch { /* localStorage engelli/dolu olabilir */ }
    banner.style.transition = 'opacity .2s ease, transform .2s ease';
    banner.style.opacity = '0';
    banner.style.transform = 'translateY(-4px)';
    setTimeout(() => banner.remove(), 200);
    toast(msg, 'ok');
  };
  const dis = banner.querySelector('[data-anomaly-dismiss]');
  const sno = banner.querySelector('[data-anomaly-snooze]');
  if (dis) dis.onclick = () => close(0, 'Uyarı kapatıldı.');
  if (sno) sno.onclick = () => close(Date.now() + 86400000, '1 gün sonra tekrar hatırlatılacak.');
}

// GEO içerik teknikleri kartı (Princeton; canlı sayfadan ölçülür, T1.3).
function geoTechPanel(gt) {
  if (!gt || !gt.signals) return '';
  const s = gt.signals;
  const chip = (ok, label) => `<span class="text-xs ${ok ? 'text-emerald-300' : 'text-rose-300'}">${ok ? '✓' : '✕'} ${esc(label)}</span>`;
  const recs = (gt.recommendations || []).map((r) => `<li class="text-[11px] text-gray-400">→ ${esc(r)}</li>`).join('');
  const badge = gt.grade === 'good' ? 'bg-emerald-500/10 text-emerald-300' : gt.grade === 'warning' ? 'bg-amber-500/10 text-amber-300' : 'bg-rose-500/10 text-rose-300';
  return `<div class="card mb-6">
    <div class="flex items-center justify-between mb-3">
      <div class="text-sm font-semibold text-white">GEO içerik teknikleri</div>
      <span class="text-xs font-mono rounded px-2 py-1 ${badge}">${esc(gt.score)}/100</span>
    </div>
    <div class="flex flex-wrap gap-3 mb-2">${chip(s.citations, 'Kaynak')}${chip(s.statistics, 'İstatistik')}${chip(s.quotations, 'Alıntı')}${chip(s.faq, 'SSS')}</div>
    ${recs ? `<ul class="space-y-1">${recs}</ul>` : ''}
    <div class="text-[11px] text-gray-500 mt-2">Canlı sayfanızda ölçüldü. AI görünürlüğünü en çok artıran içerik teknikleri (Princeton GEO).</div>
  </div>`;
}

function engineTrendsPanel(trends) {
  if (!Array.isArray(trends) || !trends.length) return '';
  return `<div class="card mb-6">
    <div class="text-sm font-semibold text-white mb-3">Motor-bazlı görünürlük trendi</div>
    <div class="grid sm:grid-cols-2 gap-x-6 gap-y-2">
      ${trends.map((t) => `<div class="flex items-center justify-between gap-3 text-sm py-1">
        <span class="text-gray-300 truncate">${esc(t.label)}</span>
        <span class="flex items-center gap-2 ${t.delta > 0 ? 'text-emerald-300' : t.delta < 0 ? 'text-rose-300' : 'text-gray-400'}">${sparkline(t.points)}<span class="text-xs w-20 text-right">%${esc(t.latest)} (${t.delta > 0 ? '+' : ''}${esc(t.delta)})</span></span>
      </div>`).join('')}
    </div>
    <div class="text-[11px] text-gray-500 mt-3">Her motorun zaman içindeki görünürlük skoru. Genel skordan bağımsızdır; motor seti değişse de motor-bazlı trend güvenilir kalır.</div>
  </div>`;
}

async function renderTenant(id) {
  id = String(id).split(/[?#]/)[0];
  const gscReturn = routeParams().get('gsc');
  chrome(true); refreshPlan();
  view().innerHTML = `<a href="/dashboard" class="text-sm text-gray-400 hover:text-white">← Panele dön</a><div class="mt-4">${spinner()}</div>`;

  let tenant; let insights = null;
  try {
    ({ tenant } = await api(`/api/tenants/${id}`));
  } catch (err) { view().innerHTML = `<div class="text-red-300">${esc(err.message)}</div>`; return; }
  // URL'de ham CUID yerine slug göster (varsa) — yeniden render etmeden temizle.
  // Alt API çağrıları slug'ı da çözer (requireTenantAccess id-veya-slug), bu yüzden güvenli.
  if (tenant.slug && id !== tenant.slug) {
    history.replaceState(null, '', `/tenant/${tenant.slug}`);
    id = tenant.slug;
  }
  try { insights = await api(`/api/v1/insights/${id}`); } catch { /* tarama yoksa olabilir */ }
  let pilotReport = null;
  try { pilotReport = (await api(`/api/v1/insights/${id}/pilot`))?.pilot; } catch { /* pilot raporu yoksa */ }

  const sim = typeof tenant.semanticSimilarityScore === 'number' ? Math.round(tenant.semanticSimilarityScore * 100) : null;
  const senti = typeof tenant.sentimentScore === 'number' ? tenant.sentimentScore.toFixed(2) : '—';
  const faqCount = Array.isArray(tenant.faqItems) ? tenant.faqItems.length : 0;
  const sameAs = Array.isArray(tenant.sameAsLinks) ? tenant.sameAsLinks : [];
  const assets = tenant.assets || [];
  const visibilityScore = typeof insights?.clientScore === 'number' ? insights.clientScore : null;
  const trustSignalScore = typeof insights?.trustSignalScore === 'number' ? insights.trustSignalScore : null;
  const performanceInitial = visibilityScore === null ? 'İlk AI taraması bekleniyor' : 'Teknik tarama bekleniyor';
  const terminalTenant = tenant.slug || id;
  const tenantInitial = (tenant.name || domainLabel(tenant.url) || 'G').trim().charAt(0).toLocaleUpperCase('tr-TR');
  const tenantState = tenant.deployNudge?.needed
    ? { label: 'Kurulum gerekli', cls: 'needs-setup' }
    : visibilityScore === null
      ? { label: 'Tarama bekliyor', cls: 'waiting' }
      : { label: 'Aktif izleme', cls: 'active' };
  /* KRİTİK: 08-15: RAKİP ORTALAMASI VE FARKI ORTAK KAPIDAN. Sunucu hiç taranmış
     rakip yokken ortalamayı 0 gönderiyordu ve bu ekran "Rakip görünürlüğü %0" +
     kenar çubuğunda yeşil "+42" basıyordu; hiç yapılmamış bir ölçüme dayanan
     üstünlük iddiası. `rakipOrtalamasi` ölçülmüş rakip yoksa (ya da paket rakip
     AI ölçümü içermiyorsa) null döndürüyor.
     UYARI: Bu ekran bugün route()tan çağrılmıyor (eski tenant detayı); yine de
        düzeltildi, çünkü aynı yalanı iki katmanda birden bırakmak istemiyoruz. */
  const rakipOlcumuAcik = rakipAiOlculuyorMu(insights);
  const competitorScore = rakipOrtalamasi(insights);
  const competitorGap = rakipFarki(insights);

  const compRows = (insights?.competitors || []).map((c) =>
    `<div class="flex justify-between text-sm py-1.5 border-b border-white/5"><span class="text-gray-300 truncate">${esc(c.name)}</span><span class="text-gray-400">${pct(c.score)}</span></div>`).join('') || '<div class="text-gray-500 text-sm">Rakip verisi yok</div>';

  view().innerHTML = `
    <div class="tenant-page">
      <a href="/dashboard" class="tenant-back"><span aria-hidden="true">←</span> Tüm siteler</a>
      <section style="padding:6px 0 22px;">
        <div style="display:grid;grid-template-columns:1.2fr .8fr;gap:44px;align-items:end;" class="l-hero-grid">
          <div>
            <div class="eyebrow label"><span class="mk"></span>Site çalışma alanı</div>
            <h1 class="display" style="font-size:clamp(34px,5.2vw,60px);margin-top:14px;">${esc(tenant.name)}</h1>
            <div style="display:flex;flex-wrap:wrap;align-items:center;gap:8px 16px;margin-top:16px;color:var(--sub);font-size:14px;">
              <a href="${esc(tenant.url)}" target="_blank" rel="noopener" style="color:var(--sub);">${esc(domainLabel(tenant.url))} <span aria-hidden="true">↗</span></a>
              ${tenant.businessType ? `<span style="color:var(--rule);">·</span><span>${esc(tenant.businessType)}</span>` : ''}
              ${tenant.city ? `<span style="color:var(--rule);">·</span><span>${esc(tenant.city)}</span>` : ''}
              <span style="color:var(--rule);">·</span>
              <span style="display:inline-flex;align-items:center;gap:7px;color:${tenantState.cls === 'active' ? 'var(--pos)' : tenantState.cls === 'waiting' ? 'var(--warn)' : 'var(--neg)'};font-weight:600;"><span class="dot" style="background:currentColor;"></span>${tenantState.label}</span>
            </div>
          </div>
          <div style="border-left:1px solid var(--hair);padding-left:30px;" class="l-hero-stat">
            <div class="label" style="color:var(--sub);">Gerçek AI görünürlüğü</div>
            <div style="display:flex;align-items:flex-end;gap:12px;margin-top:8px;">
              <div class="num" style="font-size:clamp(50px,8vw,76px);line-height:.82;">${pct(visibilityScore)}</div>
              ${competitorGap !== null ? `<div class="num ${competitorGap >= 0 ? 'pos' : 'neg'}" style="font-size:16px;margin-bottom:10px;">${competitorGap >= 0 ? '+' : ''}${competitorGap}</div>` : ''}
            </div>
            <div style="color:var(--sub);font-size:13px;margin-top:8px;">${competitorGap === null ? 'İlk karşılaştırma bekleniyor.' : `Rakip ortalamasına göre <span style="color:var(--ink);font-weight:600;">${competitorGap >= 0 ? '+' : ''}${competitorGap} puan</span> ${competitorGap >= 0 ? 'önde' : 'geride'}.`}</div>
          </div>
        </div>
        <div style="display:flex;flex-wrap:wrap;gap:10px;margin-top:28px;">
          <button id="scanBtn" class="btn btn-solid"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 2v6h-6"/><path d="M3 12a9 9 0 0 1 15-6.7L21 8"/><path d="M3 22v-6h6"/><path d="M21 12a9 9 0 0 1-15 6.7L3 16"/></svg> Yeni tarama</button>
          <a href="/tenant/${esc(id)}/queries" class="btn"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 6h18M3 12h18M3 18h12"/></svg> Sorguları yönet</a>
          <button id="sharedReportBtn" class="btn" title="Tek tık: paylaşılabilir GEO+SEO sağlık raporu (login'siz link)"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="M8.6 13.5l6.8 4M15.4 6.5l-6.8 4"/></svg> Rapor paylaş</button>
          <button id="csvExportBtn" class="btn" title="Metrik geçmişini CSV indir (ajans raporlaması)"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="M7 10l5 5 5-5"/><path d="M12 15V3"/></svg> CSV</button>
        </div>
      </section>
      <div id="sharedReportResult" class="hidden mb-4"></div>
    ${anomalyBanner(tenant.anomalies, id)}
    ${verificationLoopWidget(tenant.verificationLoopProgress)}
    ${tenant.result ? `<div class="mb-4 rounded-2xl border border-emerald-400/30 bg-emerald-500/10 px-5 py-4">
      <div class="text-[11px] font-semibold uppercase tracking-wide text-emerald-300">✓ Doğrulanmış sonuç</div>
      <div class="text-2xl font-bold text-white mt-1">AI görünürlüğü %${esc(tenant.result.beforePct)} → %${esc(tenant.result.afterPct)}${tenant.result.deltaPct > 0 ? ` <span class="text-emerald-300">(+${esc(tenant.result.deltaPct)} puan)</span>` : ''}</div>
      <div class="text-xs text-emerald-200/80 mt-1">${esc(tenant.result.measuredQueries)} hedef sorguda${tenant.result.days ? `, ${esc(tenant.result.days)} günde` : ''} ölçülen önce/sonra artışı. Paylaşılabilir rapora da yansır.</div>
      ${tenant.result.significant === true
        ? `<div class="text-xs text-emerald-300 mt-2 font-semibold">✓ İstatistiksel olarak anlamlı (%95 Wilson${tenant.result.sampleRuns ? `, ${esc(tenant.result.sampleRuns)} koşu` : ''})</div>`
        : tenant.result.significant === false
          ? `<div class="text-xs text-amber-300/90 mt-2">Eğilim olumlu; örneklem küçük olduğundan istatistiksel kesinlik henüz oluşmadı.</div>`
          : ''}
      ${tenant.guarantee ? `<div class="mt-2 text-xs ${tenant.guarantee.status === 'met' ? 'text-emerald-300' : tenant.guarantee.status === 'not_met' ? 'text-amber-300' : 'text-gray-400'}" title="${esc(tenant.guarantee.detail)}">🛡️ ${esc(tenant.guarantee.headline)}</div>` : ''}
      <button id="caseStudyBtn" class="btn mt-3 bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-400/30 text-emerald-100 text-xs px-3 py-1.5 rounded-lg" title="Bu sonuçtan paylaşılır vaka çalışması (login'siz link) üret">🏅 Vaka çalışması oluştur</button>
      <div id="caseStudyResult" class="hidden mt-2"></div>
    </div>` : ''}
    ${tenant.querySetDrift?.drifted ? `<div class="mb-4 rounded-xl border border-amber-500/25 bg-amber-500/10 px-4 py-3 text-[13px] text-amber-200">
      ⚠️ <b>Sorgu seti değişti.</b> Takip sorgularınız ölçülen taramalardan farklı (${esc(tenant.querySetDrift.addedCount)} eklendi, ${esc(tenant.querySetDrift.removedCount)} çıkarıldı${tenant.querySetDrift.seriesChanged ? ', seri içinde de değişmiş' : ''}). Bu nedenle <b>genel skor zaman serisi (önce→sonra) bu noktada doğrudan kıyaslanamaz.</b> Boost önce/sonra ölçümü sabit hedef sorgular kullandığı için bundan etkilenmez.
    </div>` : ''}
    ${tenant.deployNudge?.needed ? `<div class="mb-4 rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-[13px] text-rose-200">
      🚀 <b>Injector henüz canlı değil.</b> ${esc(tenant.deployNudge.reason || '')} AI motorlarının sitenizi görüp atıf ölçümünün başlaması için yapısal sinyalleri (JSON-LD + llms.txt) <b>Kurulum</b> sekmesinden sitenize kurun.
    </div>` : ''}

    ${tenant.seoFirstWarning ? `<div class="mb-4 rounded-xl border border-orange-500/25 bg-orange-500/10 px-4 py-3 text-[13px] text-orange-200">
      📉 <b>Klasik SEO sıralamanız düşük.</b> Gemini ve Google AI Overviews güçlü organik sıralama ister; AI görünürlüğü için önce klasik SEO'yu (içerik + teknik) güçlendirin.
    </div>` : ''}

    <div class="tenant-shell">
      ${tenantSidebar(visibilityScore, competitorGap)}
      <div class="tenant-main">
      <div class="tenant-tab tenant-panel-stack" data-tab-panel="overview">
    <details class="performance-details tenant-performance" open>
      <summary>
        <div class="tenant-performance-intro">
          <div class="tenant-section-label">Genel sağlık</div>
          <h2>AI Performans Skoru</h2>
          <p>Görünürlük, teknik hazırlık ve güven sinyallerinin birleşik özeti.</p>
        </div>
        <div class="tenant-performance-score" id="performanceScoreRing" style="--performance-score:0">
          <div>
            <strong id="performanceScore">—</strong>
            <span>100 üzerinden</span>
          </div>
        </div>
        <div class="tenant-performance-summary">
          <span id="performanceStatus">${esc(performanceInitial)}</span>
          <small>Skoru oluşturan ölçümleri görmek için tıklayın.</small>
        </div>
        <span class="performance-chevron" aria-hidden="true">⌄</span>
      </summary>
      <div class="tenant-performance-body">
        <div class="tenant-performance-grid">
          ${performanceMetric('Gerçek AI görünürlüğü', pct(visibilityScore), insights?.weightsCustomized && typeof insights?.weightedScore === 'number' ? `Eşit-ağırlıklı oran. Sorgu ağırlıklarınıza göre: %${insights.weightedScore}` : 'AI cevaplarında test edilen sorgularda anılma/atıf oranı')}
          ${performanceMetric('Teknik AI hazırlığı', '<span id="readinessScore">Ölçülüyor…</span>', 'Schema, okunabilirlik ve içerik netliği; görünürlük oranı değildir')}
          ${performanceMetric('Güven sinyalleri', pct(trustSignalScore), 'Google yorum ölçümü ve bağlı marka profilleri')}
          ${performanceMetric('Rakip görünürlüğü', pct(competitorScore), rakipOlcumuAcik === false
            ? 'Rakiplerin AI skoru bu pakette ölçülmüyor'
            : 'Rakiplerin AI cevaplarındaki ortalama görünürlüğü')}
          ${performanceMetric('İçerik örtüşmesi', sim !== null ? `%${sim}` : '—', 'Rakiplerle anlamsal örtüşme (düşük = boşluk)')}
        </div>
        <div class="tenant-performance-note">AI Performans Skoru genel yönü gösterir. Karar verirken gerçek görünürlük, teknik hazırlık ve güven sinyallerini ayrı ayrı inceleyin.</div>
        ${tenant.comparableScore?.available ? `<div class="tenant-comparable-note"><b>Karşılaştırılabilir skor</b> · ortak ${esc(tenant.comparableScore.engines.length)} motor: taban %${esc(tenant.comparableScore.baseline)} → güncel %${esc(tenant.comparableScore.current)}${typeof tenant.comparableScore.delta === 'number' ? ` (${tenant.comparableScore.delta > 0 ? '+' : ''}${esc(tenant.comparableScore.delta)} puan)` : ''}. Sabit motorlar üzerinden gerçek değişimi gösterir.</div>` : ''}
      </div>
    </details>

    ${measurementCoveragePanel(insights?.measurement)}
    ${geoTechPanel(tenant.geoTechniques)}
    ${engineTrendsPanel(tenant.engineTrends)}

    <details class="tenant-profile-card">
      <summary>
        <span>
          <strong>Marka ve otorite bilgileri</strong>
          <small>Zengin schema, E-E-A-T ve GA4 köprüsü</small>
        </span>
        <span class="tenant-profile-chevron" aria-hidden="true">⌄</span>
      </summary>
      <div class="tenant-profile-body">
      <div class="grid sm:grid-cols-2 gap-3">
        <input id="profAuthorName" value="${esc(tenant.authorName || '')}" maxlength="120" placeholder="Yazar/sorumlu adı" class="bg-black/30 border border-white/10 rounded-lg px-3 py-2 text-sm outline-none focus:border-cyan-400">
        <input id="profAuthorTitle" value="${esc(tenant.authorTitle || '')}" maxlength="160" placeholder="Ünvan/kimlik (örn. Kurucu · 15 yıl)" class="bg-black/30 border border-white/10 rounded-lg px-3 py-2 text-sm outline-none focus:border-cyan-400">
        <input id="profAuthorUrl" value="${esc(tenant.authorUrl || '')}" maxlength="300" placeholder="Yazar profili URL (LinkedIn vb.)" class="bg-black/30 border border-white/10 rounded-lg px-3 py-2 text-sm outline-none focus:border-cyan-400">
        <input id="profFoundingYear" value="${esc(tenant.foundingYear || '')}" type="number" placeholder="Kuruluş yılı" class="bg-black/30 border border-white/10 rounded-lg px-3 py-2 text-sm outline-none focus:border-cyan-400">
      </div>
      <textarea id="profServices" rows="4" placeholder="Her satır bir hizmet: Ad | Açıklama" class="w-full mt-3 bg-black/30 border border-white/10 rounded-lg px-3 py-2 text-sm outline-none focus:border-cyan-400">${esc((tenant.services || []).map((s) => s.name + (s.description ? ' | ' + s.description : '')).join('\n'))}</textarea>
      <div class="text-[11px] text-gray-500 mt-1">Bu GERÇEK bilgiler sonraki boost'ta JSON-LD'ye author (Person), hizmetler (OfferCatalog) ve kuruluş yılı olarak basılır (AI otorite/E-E-A-T sinyali). Uydurmayın.</div>
      <div class="mt-3 grid sm:grid-cols-2 gap-3">
        <input id="profGa4Id" value="${esc(tenant.ga4MeasurementId || '')}" maxlength="40" placeholder="GA4 Measurement ID (G-XXXX)" class="bg-black/30 border border-white/10 rounded-lg px-3 py-2 text-sm outline-none focus:border-cyan-400">
        <input id="profGa4Secret" type="password" autocomplete="new-password" value="" placeholder="${tenant.ga4ApiSecretSet ? 'GA4 API Secret (ayarlı, değiştirmek için yaz)' : 'GA4 API Secret'}" class="bg-black/30 border border-white/10 rounded-lg px-3 py-2 text-sm outline-none focus:border-cyan-400">
      </div>
      <div class="text-[11px] text-gray-500 mt-1">GA4 köprüsü (ops.): AI ziyaret/dönüşümleri kendi GA4 property'ne <code>ai_referral</code>/<code>ai_conversion</code> event'i olarak iletilir (bizim atfımız GA4'ten daha doğru). ID + Secret: GA4 → Yönetici → Veri Akışları → Measurement Protocol API secrets. Secret şifreli saklanır, geri gösterilmez.</div>
      <button id="profSaveBtn" class="dbtn dbtn-solid dbtn-sm text-sm mt-2">Kaydet</button>
      </div>
    </details>
      </div>

      <div class="tenant-tab tenant-panel-stack hidden" data-tab-panel="visibility">
      ${pilotPanel(pilotReport)}
      ${sovPanel(insights)}
      <div id="sectorBenchmarkPanel"></div>
      <div id="holdoutPanel"></div>
      <div id="aiTrafficPanel"></div>
      <div id="aiCrawlersPanel"></div>
      ${visibilityTimelinePanel(insights?.timeline, insights)}
      ${insights?.headline ? `<div class="card mb-6"><div class="text-sm font-semibold text-white mb-1">${esc(insights.headline)}</div><div class="text-sm text-gray-400">${esc(insights.recommendation || '')}</div></div>` : ''}
      ${coachingPanel(insights?.coaching)}
      <div class="grid sm:grid-cols-2 gap-4">
        <div class="card">
          <div class="text-sm font-semibold text-white mb-3">Rakipler</div>
          ${compRows}
        </div>
        <div class="card">
          <div class="text-sm font-semibold text-white mb-3">Sinyaller</div>
          <div class="space-y-2 text-sm">
            <div class="flex justify-between gap-3"><span class="text-gray-400">Sektör</span><span class="text-gray-200 text-right">${esc(tenant.sector || '—')}</span></div>
            <div class="flex justify-between gap-3"><span class="text-gray-400">Şehir</span><span class="text-gray-200 text-right">${esc(tenant.city || '—')}</span></div>
            <div class="flex justify-between gap-3"><span class="text-gray-400">Kurulum</span><span class="text-gray-200 text-right">${esc(tenant.installMethod ? installMethodLabel(tenant.installMethod) : '—')}</span></div>
            <div class="flex justify-between"><span class="text-gray-400">Google puanı</span><span class="text-amber-300">${typeof tenant.googleRating === 'number' ? `${tenant.googleRating} ⭐ (${tenant.googleReviewCount || 0})` : '—'}</span></div>
            <div class="flex justify-between"><span class="text-gray-400">Duygu skoru</span><span class="text-gray-200">${senti}</span></div>
            <div class="flex justify-between"><span class="text-gray-400">SSS (FAQ) sayısı</span><span class="text-gray-200">${faqCount}</span></div>
            <div class="flex justify-between"><span class="text-gray-400">Bağlı profiller (sameAs)</span><span class="text-gray-200">${sameAs.length}</span></div>
            <div class="flex justify-between"><span class="text-gray-400">Üretilen varlıklar</span><span class="text-gray-200">${assets.map((a) => `${esc(a.assetType)} v${a.version}`).join(', ') || '—'}</span></div>
          </div>
          ${sameAs.length ? `<div class="mt-3 flex flex-wrap gap-1.5">${sameAs.map((u) => `<a href="${esc(u)}" target="_blank" class="text-[11px] bg-white/5 rounded px-2 py-0.5 text-cyan-300 hover:bg-white/10 truncate max-w-[140px]">${esc(u.replace(/^https?:\/\//, ''))}</a>`).join('')}</div>` : ''}
        </div>
      </div>
    </div>

    <div class="tenant-tab tenant-panel-stack hidden" data-tab-panel="seo">
      ${googleOpportunityPanel(insights?.coaching?.googleOpportunity)}
      <div id="gscPanel"></div>
      <div id="serpRankPanel"></div>
      <div id="technicalCrawlPanel"></div>
      <div id="competitorSeoPanel"></div>
      <div id="entityAuditPanel"></div>
      <div id="robotsAuditPanel"></div>
      <div id="directoryPresencePanel"></div>
    </div>

    <div class="tenant-tab tenant-panel-stack hidden" data-tab-panel="content">
      ${freshnessPanel(insights?.freshnessAlerts)}
      ${contentDraftPanel(insights?.contentDrafts)}
      <div id="boostHistoryPanel"></div>
    </div>

    <div class="tenant-tab tenant-panel-stack hidden" data-tab-panel="setup">
      ${injectorSetupPanel(tenant, assets)}
    </div>
      </div>
    </div>
    </div>`;

  const profBtn = $('#profSaveBtn');
  if (profBtn) profBtn.onclick = async () => {
    const services = ($('#profServices').value || '').split('\n').map((l) => l.trim()).filter(Boolean)
      .map((l) => { const i = l.indexOf('|'); return i === -1 ? { name: l.trim() } : { name: l.slice(0, i).trim(), description: l.slice(i + 1).trim() || undefined }; })
      .filter((s) => s.name);
    profBtn.disabled = true; profBtn.textContent = 'Kaydediliyor…';
    try {
      await api(`/api/tenants/${id}/profile`, { method: 'PUT', body: {
        authorName: $('#profAuthorName').value, authorTitle: $('#profAuthorTitle').value,
        authorUrl: $('#profAuthorUrl').value, foundingYear: $('#profFoundingYear').value, services,
        ga4MeasurementId: $('#profGa4Id').value, ga4ApiSecret: $('#profGa4Secret').value,
      } });
      toast('Marka bilgileri kaydedildi. Sonraki boost zengin schema basacak.', 'ok');
    } catch (err) { toast(err.message, 'error'); }
    finally { profBtn.disabled = false; profBtn.textContent = 'Kaydet'; }
  };

  $('#scanBtn').onclick = async (e) => {
    e.target.disabled = true; e.target.textContent = 'Kuyruğa alınıyor…';
    try { await api(`/api/tenants/${id}/scan`, { method: 'POST' }); toast('Atıf taraması kuyruğa alındı. Sonuçlar birkaç dakikada güncellenir.', 'ok'); }
    catch (err) { toast(err.message, 'error'); }
    e.target.disabled = false; e.target.textContent = 'Atıf taraması başlat'; refreshPlan();
  };
  // Paylaşılabilir GEO+SEO sağlık raporu (#13): tek tık → public token link (ajans kozu).
  $('#sharedReportBtn').onclick = async (e) => {
    const btn = e.currentTarget; btn.disabled = true; const old = btn.textContent; btn.textContent = 'Üretiliyor…';
    try {
      const res = await api(`/api/v1/insights/${id}/shared-report`, { method: 'POST', body: {} });
      const box = $('#sharedReportResult');
      box.className = 'mb-4 glass rounded-xl p-4 border border-fuchsia-400/20';
      box.innerHTML = `<div class="text-sm text-fuchsia-200 font-semibold mb-1">Paylaşılabilir rapor hazır</div>
        <div class="text-xs text-gray-400 mb-2">Login gerektirmez; müşteriye/aday'a gönderebilirsin (90 gün geçerli). Sayfada "Yazdır → PDF" ile PDF alınır.</div>
        <div class="flex items-center gap-2 flex-wrap">
          <input readonly value="${esc(res.url)}" class="flex-1 min-w-0 bg-black/30 border border-white/10 rounded px-2 py-1 text-xs text-gray-200" />
          <button data-copy-value="${esc(res.url)}" class="btn text-xs bg-white/5 hover:bg-white/10 border border-white/10 px-3 py-1 rounded">Kopyala</button>
          <a href="${esc(res.url)}" target="_blank" rel="noopener" class="btn text-xs bg-fuchsia-500/10 hover:bg-fuchsia-500/20 text-fuchsia-200 border border-fuchsia-400/20 px-3 py-1 rounded">Aç</a>
        </div>`;
      box.querySelector('[data-copy-value]')?.addEventListener('click', (ev) => {
        navigator.clipboard?.writeText(ev.currentTarget.dataset.copyValue);
        toast('Bağlantı kopyalandı.', 'ok');
      });
      toast('Paylaşılabilir rapor oluşturuldu.', 'ok');
    } catch (err) { toast(err.message, 'error'); }
    btn.disabled = false; btn.textContent = old;
  };

  // CSV export (F1): authed fetch → blob indirme (api() JSON döner; burada ham text gerekir).
  const csvBtn = $('#csvExportBtn');
  if (csvBtn) csvBtn.onclick = async (e) => {
    const btn = e.currentTarget; btn.disabled = true; const old = btn.textContent; btn.textContent = 'Hazırlanıyor…';
    try {
      const r = await fetch(`/api/v1/insights/${encodeURIComponent(id)}/export`, {
        headers: store.token ? { Authorization: `Bearer ${store.token}` } : {},
      });
      if (!r.ok) throw new Error(`İndirme başarısız (${r.status})`);
      const blob = await r.blob();
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `geo-export-${id}.csv`;
      document.body.appendChild(a); a.click(); a.remove();
      URL.revokeObjectURL(a.href);
      toast('CSV indirildi.', 'ok');
    } catch (err) { toast(err.message, 'error'); }
    btn.disabled = false; btn.textContent = old;
  };

  // Vaka çalışması (C): doğrulanmış boost önce/sonra → paylaşılır sonuç one-pager'ı.
  const caseBtn = $('#caseStudyBtn');
  if (caseBtn) caseBtn.onclick = async (e) => {
    const btn = e.currentTarget; btn.disabled = true; const old = btn.textContent; btn.textContent = 'Üretiliyor…';
    try {
      const res = await api(`/api/v1/insights/${id}/case-study`, { method: 'POST', body: {} });
      const box = $('#caseStudyResult');
      const embed = res.badgeUrl ? `<a href="${esc(res.url)}" target="_blank" rel="noopener"><img src="${esc(res.badgeUrl)}" alt="AI görünürlüğü doğrulandı" width="360" height="70"></a>` : '';
      box.className = 'mt-2 rounded-xl p-4 border border-emerald-400/20 bg-emerald-500/5';
      box.innerHTML = `<div class="text-sm text-emerald-200 font-semibold mb-1">🏅 Vaka çalışması hazır</div>
        <div class="text-xs text-gray-400 mb-2">Login'siz, paylaşılır sonuç sayfası (120 gün). Satış/aday görüşmelerinde gönder; "Yazdır → PDF" ile PDF al.</div>
        <div class="flex items-center gap-2 flex-wrap">
          <input readonly value="${esc(res.url)}" class="flex-1 min-w-0 bg-black/30 border border-white/10 rounded px-2 py-1 text-xs text-gray-200" />
          <button data-copy-value="${esc(res.url)}" class="btn text-xs bg-white/5 hover:bg-white/10 border border-white/10 px-3 py-1 rounded">Kopyala</button>
          <a href="${esc(res.url)}" target="_blank" rel="noopener" class="btn text-xs bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-200 border border-emerald-400/20 px-3 py-1 rounded">Aç</a>
        </div>
        ${embed ? `<div class="mt-3 pt-3 border-t border-white/5">
          <div class="text-xs text-gray-300 mb-2">Siteye gömülebilir rozet (sonuç + tanıtım):</div>
          <div class="mb-2">${embed}</div>
          <div class="flex items-center gap-2 flex-wrap">
            <input readonly value='${esc(embed)}' class="flex-1 min-w-0 bg-black/30 border border-white/10 rounded px-2 py-1 text-[11px] text-gray-200 font-mono" />
            <button data-copy-value='${esc(embed)}' class="btn text-xs bg-white/5 hover:bg-white/10 border border-white/10 px-3 py-1 rounded">Kodu kopyala</button>
          </div>
        </div>` : ''}`;
      box.classList.remove('hidden');
      box.querySelectorAll('[data-copy-value]').forEach((el) => el.addEventListener('click', (ev) => {
        navigator.clipboard?.writeText(ev.currentTarget.dataset.copyValue);
        toast('Kopyalandı.', 'ok');
      }));
      toast('Vaka çalışması oluşturuldu.', 'ok');
    } catch (err) { toast(err.message, 'error'); }
    btn.disabled = false; btn.textContent = old;
  };
  wireTenantTabs();
  wireAnomalyBanner(id);
  if (tenant.planAccess?.injectorAllowed) wireInjectorSetup(tenant);
  wireActionProgress(id);
  wireContentDrafts(id);
  loadReadinessScore(
    tenant,
    visibilityScore,
    trustSignalScore,
    insights?.performanceScoreConfig?.weights
  );

  // GSC: callback dönüşünde bilgilendir + URL'den parametreyi temizle (tekrar toast olmasın).
  if (gscReturn) {
    const msgs = {
      connected: ['Search Console bağlandı.', 'ok'],
      noproperty: ['Bağlandı ama bu sitenin Search Console property’si bulunamadı. Doğru Google hesabıyla mı girdiniz?', 'error'],
      norefresh: ['Google izni tamamlanamadı (yenileme jetonu gelmedi). Lütfen tekrar deneyin.', 'error'],
      error: ['Search Console bağlanamadı.', 'error'],
    };
    const [m, k] = msgs[gscReturn] || [];
    if (m) toast(m, k);
    history.replaceState(null, '', `/tenant/${id}`);
  }
  // GSC paneli Redis/dış API'ye bağlı + opsiyonel → tembel yükle (ana render'ı bloklamaz).
  loadGscPanel(id);
  loadSerpRankPanel(id);
  loadTechnicalCrawlPanel(id);
  loadCompetitorSeoPanel(id);
  loadEntityAuditPanel(id);
  loadRobotsAuditPanel(id);
  loadDirectoryPresencePanel(id);
  loadBoostHistory(id);
  // AI-kaynaklı trafik atfı: yerel/hızlı ama panel render'ını bloklamasın diye tembel yükle.
  loadAiTrafficPanel(id);
  loadSectorBenchmarkPanel(id);
  loadHoldoutPanel(id);
  loadAiCrawlersPanel(id);
}

function boostSourceLabel(source) {
  if (source === 'ONBOARDING') return 'İlk üretim';
  if (source === 'AUTO_REBOOST') return 'Otomatik re-boost';
  if (source === 'CONTENT_CHANGE') return 'Website içerik değişikliği';
  if (source === 'ROLLBACK') return 'Geri alma';
  return 'Varlık üretimi';
}

const BOOST_STATUS = {
  GENERATED: { t: 'Üretildi', c: 'text-gray-300 bg-white/5 border-white/10' },
  DEPLOYED: { t: 'Canlıda', c: 'text-cyan-300 bg-cyan-500/10 border-cyan-500/30' },
  VERIFIED: { t: 'Doğrulandı ✓', c: 'text-emerald-300 bg-emerald-500/10 border-emerald-500/30' },
  FAILED: { t: 'Dağıtılamadı', c: 'text-red-300 bg-red-500/10 border-red-500/30' },
  ROLLED_BACK: { t: 'Geri alındı', c: 'text-amber-300 bg-amber-500/10 border-amber-500/30' },
};
function boostStatusBadge(status) {
  const s = BOOST_STATUS[status] || BOOST_STATUS.GENERATED;
  return `<span class="shrink-0 text-[10px] rounded px-2 py-0.5 border ${s.c}">${s.t}</span>`;
}
function boostDeploymentChips(d) {
  if (!d || (!d.jsonLd && !d.llmsTxt)) return '';
  const chip = (ok, label) => `<span class="${ok ? 'text-emerald-300' : 'text-red-300'}">${ok ? '✓' : '✗'} ${label}</span>`;
  // JSON-LD: tam eşleşme → güncel; SEO eklentisi varken birleşik/bastırılmış olabilir
  // (found ama contentMatch değil) → kırmızı ✗ değil, nötr "compat" göster.
  const jsonLdChip = d.jsonLd && d.jsonLd.contentMatch
    ? chip(true, 'JSON-LD güncel')
    : (d.jsonLd && d.jsonLd.found
      ? '<span class="text-gray-400">◐ JSON-LD (SEO eklentisiyle birleşik)</span>'
      : chip(false, 'JSON-LD'));
  return `<div class="mt-2 flex flex-wrap gap-3 text-[11px]">${jsonLdChip}${chip(d.llmsTxt && d.llmsTxt.contentMatch, '/llms.txt güncel')}</div>`;
}
const BOOST_VERDICT = {
  improved: { t: 'Görünürlük arttı', c: 'text-emerald-300' },
  worse: { t: 'Görünürlük düştü', c: 'text-red-300' },
  flat: { t: 'Anlamlı değişiklik yok', c: 'text-gray-400' },
  pending: { t: 'Ölçüm bekleniyor', c: 'text-gray-500' },
};
function boostImpactBlock(impact) {
  if (!impact) return '';
  const v = BOOST_VERDICT[impact.verdict] || BOOST_VERDICT.pending;
  const measured = (impact.queries || []).filter((q) => q.measured);
  const rows = measured.slice(0, 5).map((q) => {
    const b = Math.round((q.before || 0) * 100);
    const a = Math.round((q.after || 0) * 100);
    const cls = (q.delta || 0) > 0 ? 'text-emerald-300' : ((q.delta || 0) < 0 ? 'text-red-300' : 'text-gray-300');
    return `<div class="flex items-center justify-between gap-2 text-[11px]"><span class="text-gray-400 truncate">${esc(q.query)}</span><span class="shrink-0 text-gray-500">%${b} → <span class="${cls}">%${a}</span></span></div>`;
  }).join('');
  const avg = typeof impact.avgDelta === 'number' ? ` (ort. ${impact.avgDelta > 0 ? '+' : ''}${Math.round(impact.avgDelta * 100)} puan)` : '';
  return `<div class="mt-2 rounded-lg border border-white/5 bg-black/20 p-2"><div class="text-[11px] font-semibold ${v.c} mb-1">Etki: ${v.t}${avg}</div>${rows || '<div class="text-[10px] text-gray-600">Hedef sorgular sonraki taramada ölçülemedi.</div>'}</div>`;
}

function boostHistoryHtml(runs) {
  if (!runs.length) {
    return `<div class="card mb-6">
      <div class="text-sm font-semibold text-white">Boost geçmişi</div>
      <div class="text-xs text-gray-500 mt-2">Henüz kaydedilmiş bir Boost çalışması yok.</div>
    </div>`;
  }
  const rows = runs.slice(0, 12).map((run) => {
    const before = (run.beforeAssets || []).map((asset) => `${asset.assetType} v${asset.version}`).join(', ') || 'varlık yok';
    const after = (run.afterAssets || []).map((asset) => `${asset.assetType} v${asset.version}`).join(', ') || 'varlık yok';
    const targets = (run.targetQueries || []).slice(0, 3);
    const targetPages = (run.targetPages || []).slice(0, 3);
    const canVerify = ['GENERATED', 'DEPLOYED', 'FAILED'].includes(run.status);
    const canRollback = run.status !== 'ROLLED_BACK' && run.source !== 'ROLLBACK';
    const policy = run.boostPolicy || null;
    return `<div class="rounded-xl border border-white/10 bg-black/10 p-3">
      <div class="flex items-start justify-between gap-3">
        <div class="min-w-0">
          <div class="flex items-center gap-2"><span class="text-sm font-semibold text-white">${esc(boostSourceLabel(run.source))}</span>${boostStatusBadge(run.status)}</div>
          <div class="text-[11px] text-gray-500 mt-0.5">${dateTR(run.createdAt)} · başlangıç skoru ${pct(run.baselineScore)}</div>
        </div>
        <div class="flex shrink-0 gap-1.5">
          ${canVerify ? `<button type="button" data-boost-verify="${esc(run.id)}" class="btn rounded-lg border border-white/10 bg-white/5 px-2.5 py-1.5 text-[11px] text-gray-300 hover:border-cyan-400/30 hover:text-cyan-200">Şimdi doğrula</button>` : ''}
          ${canRollback ? `<button type="button" data-boost-rollback="${esc(run.id)}" class="btn rounded-lg border border-white/10 bg-white/5 px-2.5 py-1.5 text-[11px] text-gray-300 hover:border-amber-400/30 hover:text-amber-200">Öncesine dön</button>` : ''}
        </div>
      </div>
      ${run.reason ? `<div class="text-xs text-gray-400 mt-2">${esc(run.reason)}</div>` : ''}
      <div class="text-[11px] text-gray-500 mt-2">${esc(before)} → <span class="text-cyan-300">${esc(after)}</span></div>
      ${targets.length ? `<div class="mt-2 flex flex-wrap gap-1">${targets.map((q) => `<span class="rounded bg-white/5 px-2 py-0.5 text-[10px] text-gray-400">${esc(q)}</span>`).join('')}</div>` : ''}
      ${targetPages.length ? `<div class="mt-2 space-y-1">${targetPages.map((item) => `<div class="text-[10px] text-gray-500"><span class="text-cyan-300">${esc(item.query)}</span> → <span class="break-all">${esc(item.targetPage)}</span></div>`).join('')}</div>` : ''}
      ${boostDeploymentChips(run.deployment)}
      ${boostImpactBlock(run.impact)}
      ${policy?.expandedQueries?.length ? `<div class="mt-2 text-[11px] text-emerald-300 bg-emerald-500/10 rounded px-2 py-1">Başarılı strateji genişletildi: ${esc(policy.expandedQueries.join(', '))}</div>` : ''}
      ${policy?.avoidedKeywords?.length ? `<div class="mt-2 text-[11px] text-amber-300 bg-amber-500/10 rounded px-2 py-1">Önceki etkisiz strateji tekrar kullanılmadı: ${esc(policy.avoidedKeywords.join(', '))}</div>` : ''}
      ${run.verifyNote ? `<div class="mt-2 text-[11px] text-amber-300 bg-amber-500/10 rounded px-2 py-1">${esc(run.verifyNote)}</div>` : ''}
    </div>`;
  }).join('');
  return `<div class="card mb-6">
    <div class="flex items-center justify-between gap-3 mb-3">
      <div>
        <div class="text-sm font-semibold text-white">Boost geçmişi</div>
        <div class="text-xs text-gray-500 mt-1">Her üretimin önce/sonra sürümü kaydedilir; gerektiğinde önceki varlıklara dönebilirsiniz.</div>
      </div>
      <span class="text-[11px] text-gray-500">${runs.length} kayıt</span>
    </div>
    <div class="space-y-2">${rows}</div>
  </div>`;
}

function wireBoostHistory(host, id) {
  host.querySelectorAll('[data-boost-verify]').forEach((button) => {
    button.onclick = async () => {
      const old = button.textContent;
      button.disabled = true;
      button.textContent = 'Doğrulanıyor…'; // canlı site çekilir, birkaç sn sürebilir
      try {
        const r = await api(`/api/tenants/${encodeURIComponent(id)}/boost-runs/${encodeURIComponent(button.dataset.boostVerify)}/verify`, { method: 'POST' });
        const st = r && r.boostRun && r.boostRun.status;
        const msg = st === 'VERIFIED' ? 'Etki doğrulandı ✓'
          : st === 'DEPLOYED' ? 'Canlı dağıtım doğrulandı.'
            : st === 'FAILED' ? 'Canlıda bulunamadı. Injector (WP/Cloudflare) kurulu/güncel mi?'
              : 'Doğrulandı.';
        toast(msg, st === 'FAILED' ? 'error' : 'ok');
        await loadBoostHistory(id);
      } catch (err) {
        toast(err.message, 'error');
        button.disabled = false;
        button.textContent = old;
      }
    };
  });
  host.querySelectorAll('[data-boost-rollback]').forEach((button) => {
    button.onclick = async () => {
      if (!window.confirm('Bu Boost çalışmasının ÖNCESİNDEKİ varlıklar geri yüklenecek. İlk üretim geri alınırsa varlıklar kaldırılabilir. Devam edilsin mi?')) return;
      const old = button.textContent;
      button.disabled = true;
      button.textContent = 'Geri alınıyor…';
      try {
        await api(`/api/tenants/${encodeURIComponent(id)}/boost-runs/${encodeURIComponent(button.dataset.boostRollback)}/rollback`, {
          method: 'POST',
          body: { reason: 'Dashboard üzerinden manuel geri alma' },
        });
        toast('Boost varlıkları önceki snapshot’a geri döndürüldü.', 'ok');
        await renderTenant(id);
      } catch (err) {
        toast(err.message, 'error');
        button.disabled = false;
        button.textContent = old;
      }
    };
  });
}

async function loadBoostHistory(id) {
  const host = $('#boostHistoryPanel');
  if (!host) return;
  try {
    const result = await api(`/api/tenants/${encodeURIComponent(id)}/boost-runs?limit=30`);
    host.innerHTML = boostHistoryHtml(result?.boostRuns || []);
    wireBoostHistory(host, id);
  } catch {
    host.innerHTML = '';
  }
}

const GSC_SEV = {
  critical: 'text-red-300 bg-red-500/10 border-red-500/30',
  warning: 'text-amber-300 bg-amber-500/10 border-amber-500/30',
  good: 'text-emerald-300 bg-emerald-500/10 border-emerald-500/30',
  info: 'text-gray-300 bg-white/5 border-white/10',
};

// "AI'dan gelen trafik" paneli (ChatGPT/Perplexity/Gemini… → ziyaret = gelir ölçümü).
function aiTrafficPanelHtml(s) {
  const total = Number(s?.totalHits) || 0;
  const windowDays = s?.windowDays || 30;  const head = `<div class="flex items-center justify-between gap-3 mb-3 flex-wrap">
      <div class="kicker"><span class="mk"></span>AI'dan gelen trafik<span class="text-[11px] text-gray-500">· son ${windowDays} gün</span></div>
      ${total && s?.lastHitAt ? `<span class="text-[11px] text-gray-500">son ziyaret: ${dateTR(s.lastHitAt)}</span>` : ''}
    </div>`;

  if (!total) {
    return `<div class="card mb-6 border border-violet-400/20">
      ${head}
      <div class="text-sm text-gray-400">Henüz AI motorlarından (ChatGPT, Perplexity, Gemini…) ölçülen ziyaret yok.</div>
      <div class="text-[11px] text-gray-600 mt-1">Injector (WordPress eklentisi / Cloudflare Worker) kuruluysa, biri sizi bir AI motorunda bulup sitenize tıkladığında ziyaret burada görünür. Bu, "GEO bana ziyaretçi getiriyor mu?" sorusunun doğrudan ölçümüdür.</div>
    </div>`;
  }

  const byEngine = Array.isArray(s.byEngine) ? s.byEngine : [];
  const topPages = Array.isArray(s.topPages) ? s.topPages : [];
  const max = byEngine.reduce((m, e) => Math.max(m, Number(e.count) || 0), 0) || 1;
  const engineRows = byEngine.map((e) => {
    const w = Math.max(4, Math.round(((Number(e.count) || 0) / max) * 100));
    return `<div class="mb-2">
      <div class="flex justify-between text-xs mb-0.5"><span class="text-gray-300 truncate">${esc(e.label || e.engine)}</span><span class="text-violet-300 font-semibold shrink-0">${num(e.count)}</span></div>
      <div class="h-1.5 rounded bg-white/5 overflow-hidden"><div class="h-full bg-violet-400/70" style="width:${w}%"></div></div>
    </div>`;
  }).join('');
  const pageRows = topPages.length
    ? topPages.map((p) => `<div class="text-[11px] flex justify-between gap-3 bg-white/5 rounded px-2 py-1"><span class="text-gray-300 truncate">${esc(p.path)}</span><span class="text-gray-500 shrink-0">${num(p.count)}</span></div>`).join('')
    : '<div class="text-[11px] text-gray-600">—</div>';

  // A2 — dönüşüm/gelir bloğu: AI ziyaretinin form/arama/satın almaya dönüşmesi (ROI ölçümü).
  const conv = s.conversions || {};
  const convTotal = Number(conv.total) || 0;
  const typeLabel = { form: 'Form', call: 'Telefon', email: 'E-posta', purchase: 'Satın alma', signup: 'Kayıt', custom: 'Diğer' };
  const valueStr = (Array.isArray(conv.byCurrency) && conv.byCurrency.length)
    ? conv.byCurrency.map((c) => `${num(c.value)} ${esc(c.currency)}`).join(' · ')
    : (conv.totalValue ? num(conv.totalValue) : '—');
  const convRatePct = ((Number(conv.conversionRate) || 0) * 100).toFixed(1);
  // C/ROI — tahmini ₺ değer + canlı ayarlanabilir lead değeri (varsayım, dürüstçe etiketli).
  const roi = conv.roi || null;
  const purchaseCount = (Array.isArray(conv.byType) ? conv.byType : []).find((t) => t.type === 'purchase')?.count || 0;
  const nonPurchaseCount = Math.max(0, convTotal - purchaseCount);
  const realPurchaseValue = Number(roi?.realPurchaseValue) || 0;
  const roiBlock = roi && roi.hasData ? `<div class="mt-3 pt-3 border-t border-white/5">
        <div class="text-[11px] uppercase tracking-wide text-gray-500 mb-1">Tahmini değer <span class="text-gray-600 normal-case">(varsayım, düzeltilebilir)</span></div>
        <div class="flex flex-wrap items-center gap-x-4 gap-y-2">
          <span class="text-2xl font-bold text-emerald-200" id="aiRoiValue">${num(roi.estimatedValue)} ₺</span>
          <span class="text-[11px] text-gray-500">aylık ≈ <span id="aiRoiMonthly" class="text-emerald-300">${num(roi.monthlyProjection)} ₺</span></span>
          <label class="text-[11px] text-gray-400 flex items-center gap-1.5">lead başına ₺
            <input type="number" id="aiRoiLeadValue" value="500" min="0" step="50" class="w-24 bg-black/30 border border-white/10 rounded px-2 py-1 text-xs text-gray-200 outline-none focus:border-emerald-400" data-window="${num(s.windowDays || 30)}" data-purchase="${realPurchaseValue}" data-nonpurchase="${nonPurchaseCount}">
          </label>
        </div>
        <div class="text-[10px] text-gray-600 mt-1">Form/arama/e-posta dönüşümlerine varsayım birim değer; satın alma gerçek tutarı. Kendi ortalama müşteri/lead değerinle düzelt.</div>
      </div>` : '';
  const convBlock = convTotal ? `<div class="mt-4 pt-4 border-t border-white/5">
      <div class="kicker" style="margin-bottom:8px;"><span class="mk"></span>AI'dan gelen dönüşümler${conv.lastAt ? `<span class="text-[11px] text-gray-500 font-normal">· son: ${dateTR(conv.lastAt)}</span>` : ''}</div>
      <div class="flex flex-wrap gap-5 mb-3">
        <div><div class="text-[11px] text-gray-500 uppercase tracking-wide">Dönüşüm</div><div class="text-2xl font-bold text-emerald-200">${num(convTotal)}</div></div>
        <div><div class="text-[11px] text-gray-500 uppercase tracking-wide">Gelir</div><div class="text-2xl font-bold text-emerald-200">${valueStr}</div></div>
        <div><div class="text-[11px] text-gray-500 uppercase tracking-wide">Dönüşüm oranı</div><div class="text-2xl font-bold text-emerald-200">%${convRatePct}</div></div>
      </div>
      ${(Array.isArray(conv.byType) && conv.byType.length) ? `<div class="flex flex-wrap gap-1.5">${conv.byType.map((t) => `<span class="text-[10px] rounded bg-emerald-500/10 text-emerald-300 px-2 py-1">${esc(typeLabel[t.type] || t.type)} · ${num(t.count)}</span>`).join('')}</div>` : ''}
      ${roiBlock}
      <div class="text-[10px] text-gray-600 mt-2">AI motorundan gelen ziyaretçinin form/arama/e-posta/satın alma yapması: oturum içi atıfla AI'a bağlandı. AI trafiği klasik aramadan belirgin yüksek dönüşür.</div>
    </div>` : '';

  return `<div class="card mb-6 border border-violet-400/20">
    ${head}
    <div class="flex items-end gap-4 flex-wrap mb-4">
      <div>
        <div class="text-[11px] text-gray-500 uppercase tracking-wide">AI motorlarından ziyaret</div>
        <div class="text-3xl font-bold text-violet-200">${num(total)}</div>
      </div>
      <div class="text-[11px] text-gray-600 mb-1 max-w-xs">Gelir ölçümü: bu ziyaretler bir AI motorunun (ChatGPT/Perplexity/Gemini…) sizi önermesi ve kullanıcının tıklamasıyla geldi.</div>
    </div>
    <div class="grid sm:grid-cols-2 gap-4">
      <div>
        <div class="text-xs font-semibold text-gray-300 mb-2">Motor kırılımı</div>
        ${engineRows}
      </div>
      <div>
        <div class="text-xs font-semibold text-gray-300 mb-2">En çok inilen sayfalar</div>
        <div class="space-y-1">${pageRows}</div>
      </div>
    </div>
    ${convBlock}
    <div class="text-[10px] text-gray-600 mt-3">Not: bu sayı bir <strong class="text-gray-500">alt sınırdır</strong>. LiteSpeed/CDN önbelleği sayfayı PHP'siz sunduğunda o ziyaretin beacon'ı çalışmaz; gerçek AI trafiği daha yüksek olabilir.${s.sampleCapped ? ` Yüksek hacim: son ${num(total)} ziyaret üzerinden özetlendi.` : ''}</div>
  </div>`;
}

// Yerel/hızlı ama ana render'ı bloklamasın diye tembel yüklenir.
async function loadAiTrafficPanel(id) {
  const host = $('#aiTrafficPanel');
  if (!host) return;
  let s;
  try { s = await api(`/api/v1/insights/${encodeURIComponent(id)}/ai-traffic`); }
  catch { host.innerHTML = ''; return; }
  host.innerHTML = aiTrafficPanelHtml(s);
  // C/ROI — lead değeri input'u canlı yeniden hesaplar (varsayım birim × parasal-olmayan + gerçek sipariş).
  const roiInput = host.querySelector('#aiRoiLeadValue');
  if (roiInput) {
    const recompute = () => {
      const lead = Math.max(0, Number(roiInput.value) || 0);
      const np = Number(roiInput.dataset.nonpurchase) || 0;
      const purchase = Number(roiInput.dataset.purchase) || 0;
      const days = Number(roiInput.dataset.window) || 30;
      const est = Math.round(np * lead + purchase);
      const monthly = Math.round((est / days) * 30);
      const v = host.querySelector('#aiRoiValue');
      const m = host.querySelector('#aiRoiMonthly');
      if (v) v.textContent = `${est.toLocaleString('tr-TR')} ₺`;
      if (m) m.textContent = `${monthly.toLocaleString('tr-TR')} ₺`;
    };
    roiInput.addEventListener('input', recompute);
  }
}

// Moat — sektör benchmark: anonim agrega; sektör ort. vs sen (yeterli veri yoksa dürüst).
function sectorBenchmarkPanelHtml(s) {
  if (!s || s.skipped) return '';
  const c = s.comparison || {};
  if (!c.available) {
    if (!s.sector) return '';
    return `<section class="card mb-6 border border-white/10">
      <div class="text-sm font-semibold text-white">Sektör kıyası</div>
      <div class="text-xs text-gray-500 mt-1">"${esc(s.sector)}" için yeterli anonim veri yok (en az ${num(s.minSample)} marka gerekir). Müşteri tabanı büyüdükçe otomatik açılır.</div>
    </section>`;
  }
  const cls = c.standing === 'above' ? 'text-emerald-300' : c.standing === 'below' ? 'text-rose-300' : 'text-amber-300';
  const word = c.standing === 'above' ? 'üstündesin' : c.standing === 'below' ? 'altındasın' : 'civarındasın';
  const deltaTxt = c.delta > 0 ? `+${num(c.delta)} puan ` : c.delta < 0 ? `${num(c.delta)} puan ` : '';
  return `<section class="card mb-6 border border-violet-400/15">
    <div class="text-sm font-semibold text-white mb-1">Sektör kıyası <span class="text-[11px] text-gray-500 font-normal">· "${esc(c.sector)}" (anonim, ${num(c.sampleSize)} marka)</span></div>
    <div class="flex flex-wrap items-end gap-6 mt-2">
      <div><div class="text-[11px] text-gray-500 uppercase tracking-wide">Sen</div><div class="text-2xl font-bold ${cls}">%${num(c.tenantScore)}</div></div>
      <div><div class="text-[11px] text-gray-500 uppercase tracking-wide">Sektör ort.</div><div class="text-2xl font-bold text-gray-300">%${num(c.sectorAvg)}</div></div>
      <div><div class="text-[11px] text-gray-500 uppercase tracking-wide">Sektör en iyi</div><div class="text-2xl font-bold text-gray-400">%${num(c.sectorTop)}</div></div>
    </div>
    <div class="text-xs ${cls} mt-2">Sektör ortalamasının ${deltaTxt}${word}.</div>
    <div class="text-[10px] text-gray-600 mt-1">Anonim agrega; tekil marka verisi paylaşılmaz (k-anonimlik ≥ ${num(s.minSample)}).</div>
  </section>`;
}
async function loadSectorBenchmarkPanel(id) {
  const host = $('#sectorBenchmarkPanel');
  if (!host) return;
  let s;
  try { s = await api(`/api/v1/insights/${encodeURIComponent(id)}/sector-benchmark`); }
  catch { host.innerHTML = ''; return; }
  host.innerHTML = sectorBenchmarkPanelHtml(s);
}

// Moat — holdout/kontrol grubu: boost'lanan vs boost'lanmayan sorgu diff-in-diff (nedensellik).
function holdoutPanelHtml(s) {
  if (!s || !s.available) return '';
  const v = s.verdict;
  const meta = {
    causal: ['✓ Nedensel sonuç', 'text-emerald-300', 'border-emerald-400/25'],
    trend: ['Genel trend (boost\'a izole edilemiyor)', 'text-amber-300', 'border-amber-400/20'],
    flat: ['Anlamlı fark yok', 'text-gray-400', 'border-white/10'],
    insufficient: ['Yeterli ölçülen sorgu yok', 'text-gray-500', 'border-white/10'],
  }[v] || ['—', 'text-gray-400', 'border-white/10'];
  const did = s.diffInDiff;
  const line = v === 'causal'
    ? `Boost'lanan sorgular kontrol grubundan <b>+${num(did)} puan</b> daha çok arttı → artış boost'tan kaynaklanıyor (genel trend değil).`
    : v === 'trend'
      ? `Boost'lanan sorgular arttı (+${num(s.treatmentDeltaPct)}) ama kontrol grubu da arttı (+${num(s.controlDeltaPct)}); fark sadece ${num(did)} puan → boost etkisi izole edilemiyor (dürüst).`
      : `Boost'lanan +${num(s.treatmentDeltaPct)} puan, kontrol +${num(s.controlDeltaPct)} puan.`;
  return `<section class="card mb-6 border ${meta[2]}">
    <div class="flex items-start justify-between gap-3 mb-1">
      <div>
        <div class="text-sm font-semibold ${meta[0] && v === 'causal' ? 'text-emerald-200' : 'text-white'}">Holdout / kontrol grubu <span class="text-[11px] text-gray-500 font-normal">· nedensellik (diff-in-diff)</span></div>
        <div class="text-xs text-gray-500 mt-1">Boost'lanan ${num(s.treatmentCount)} sorgu vs boost'lanmayan ${num(s.controlCount)} kontrol sorgusu: önce/sonra artış farkı.</div>
      </div>
      <span class="text-[11px] rounded px-2 py-1 whitespace-nowrap shrink-0 ${meta[1]} bg-white/5">${meta[0]}</span>
    </div>
    <div class="text-xs ${meta[1]} mt-2">${line}</div>
    <div class="text-[10px] text-gray-600 mt-2">Korelasyon değil nedensellik: kontrol grubu olmadan "boost mu yoksa genel trend mi" ayrılamaz. Bu kıyas onu ayırır.</div>
  </section>`;
}
async function loadHoldoutPanel(id) {
  const host = $('#holdoutPanel');
  if (!host) return;
  let s;
  try { s = await api(`/api/v1/insights/${encodeURIComponent(id)}/holdout`); }
  catch { host.innerHTML = ''; return; }
  host.innerHTML = holdoutPanelHtml(s);
}

// "AI tarayıcıları" paneli (GPTBot/ClaudeBot/PerplexityBot… → "AI seni tarıyor" öncü göstergesi).
const CRAWLER_CATEGORY_TR = {
  user: { label: 'anlık çekim', cls: 'text-emerald-300 bg-emerald-500/10 border-emerald-500/30' },
  search: { label: 'arama indeksi', cls: 'text-sky-300 bg-sky-500/10 border-sky-500/30' },
  training: { label: 'eğitim taraması', cls: 'text-gray-400 bg-white/5 border-white/10' },
};

function aiCrawlersPanelHtml(s) {
  const total = Number(s?.totalHits) || 0;
  const windowDays = s?.windowDays || 30;  const head = `<div class="flex items-center justify-between gap-3 mb-3 flex-wrap">
      <div class="kicker"><span class="mk"></span>AI tarayıcıları<span class="text-[11px] text-gray-500">· son ${windowDays} gün</span></div>
      ${total && s?.lastHitAt ? `<span class="text-[11px] text-gray-500">son tarama: ${dateTR(s.lastHitAt)}</span>` : ''}
    </div>`;

  if (!total) {
    return `<div class="card mb-6 border border-cyan-400/20">
      ${head}
      <div class="text-sm text-gray-400">Henüz ölçülen AI tarayıcı (GPTBot, ClaudeBot, PerplexityBot…) çekimi yok.</div>
      <div class="text-[11px] text-gray-600 mt-1">WordPress eklentisi v1.7.0+ kuruluysa, bir AI botu sitenizi taradığında burada görünür. Tarama, atıf ve trafiğin ÖNCÜ göstergesidir: tarama → indeksleme → atıf/ziyaret.</div>
    </div>`;
  }

  const byBot = Array.isArray(s.byBot) ? s.byBot : [];
  const topPages = Array.isArray(s.topPages) ? s.topPages : [];
  const max = byBot.reduce((m, b) => Math.max(m, Number(b.count) || 0), 0) || 1;
  const botRows = byBot.map((b) => {
    const w = Math.max(4, Math.round(((Number(b.count) || 0) / max) * 100));
    const cat = CRAWLER_CATEGORY_TR[b.category] || CRAWLER_CATEGORY_TR.training;
    return `<div class="mb-2">
      <div class="flex justify-between items-center gap-2 text-xs mb-0.5">
        <span class="text-gray-300 truncate">${esc(b.label || b.bot)} <span class="text-gray-600">· ${esc(b.operator || '')}</span></span>
        <span class="flex items-center gap-1.5 shrink-0"><span class="text-[10px] px-1.5 py-px rounded border ${cat.cls}">${cat.label}</span><span class="text-cyan-300 font-semibold">${num(b.count)}</span></span>
      </div>
      <div class="h-1.5 rounded bg-white/5 overflow-hidden"><div class="h-full bg-cyan-400/70" style="width:${w}%"></div></div>
    </div>`;
  }).join('');
  const pageRows = topPages.length
    ? topPages.map((p) => `<div class="text-[11px] flex justify-between gap-3 bg-white/5 rounded px-2 py-1"><span class="text-gray-300 truncate">${esc(p.path)}</span><span class="text-gray-500 shrink-0">${num(p.count)}</span></div>`).join('')
    : '<div class="text-[11px] text-gray-600">—</div>';
  const onDemand = Number(s.onDemandHits) || 0;
  // Agent Analytics (#3): tarama × atıf korelasyon matrisi.
  const corr = s.correlation;
  const corrMeta = {
    cited: ['✓ tarıyor + alıntılıyor', 'text-emerald-300'],
    crawled_not_cited: ['⚠ tarıyor, seçmiyor (fırsat)', 'text-amber-300'],
    cited_not_crawled: ['alıntılıyor, tarama yok', 'text-gray-400'],
    absent: ['ne tarıyor ne alıntılıyor', 'text-rose-300'],
  };
  const corrBlock = (corr && Array.isArray(corr.rows) && corr.rows.length) ? `<div class="mt-4 pt-4 border-t border-white/5">
      <div class="text-xs font-semibold text-gray-300 mb-1">Tarama → Atıf korelasyonu</div>
      <div class="text-[10px] text-gray-600 mb-2">AI seni TARIYOR mu × o motorda ALINTILANIYOR musun. "Tarıyor ama seçmiyor" = içerik/otorite fırsatı.</div>
      <div class="space-y-1">${corr.rows.map((r) => {
        const m = corrMeta[r.status] || ['', 'text-gray-400'];
        return `<div class="flex items-center justify-between gap-3 text-[11px]"><span class="text-gray-300">${esc(r.label)}</span><span class="${m[1]} shrink-0">${m[0]}${r.cited ? ` · %${num(r.visibilityPct)}` : ''}</span></div>`;
      }).join('')}</div>
      ${corr.topOpportunity ? `<div class="text-[11px] text-amber-300 mt-2">➜ ${esc(corr.topOpportunity.label)} seni tarıyor ama alıntılamıyor. İçeriği/otoriteyi güçlendir (şema + kaynak + off-site).</div>` : ''}
    </div>` : '';
  // G5 — eğitim-botu & Pay-Per-Crawl advisory.
  const adv = s.crawlerAdvisory;
  const advBlock = (adv && adv.hasTraining) ? `<div class="mt-4 pt-4 border-t border-white/5">
      <div class="text-xs font-semibold text-gray-300 mb-1">Eğitim botları & Pay-Per-Crawl</div>
      <div class="text-[11px] text-gray-400 mb-2">${adv.trainingBots.slice(0, 6).map((b) => `${esc(b.label)} (${num(b.count)})`).join(', ')} içeriğini eğitim için tarıyor. Seçenekler:</div>
      <div class="space-y-1">${adv.options.map((o) => `<div class="text-[11px]"><span class="text-cyan-300">${esc(o.label)}:</span> <span class="text-gray-500">${esc(o.text)}</span></div>`).join('')}</div>
    </div>` : '';

  return `<div class="card mb-6 border border-cyan-400/20">
    ${head}
    <div class="flex items-end gap-4 flex-wrap mb-4">
      <div>
        <div class="text-[11px] text-gray-500 uppercase tracking-wide">AI bot çekimi</div>
        <div class="text-3xl font-bold text-cyan-200">${num(total)}</div>
      </div>
      ${onDemand ? `<div>
        <div class="text-[11px] text-gray-500 uppercase tracking-wide">anlık çekim</div>
        <div class="text-3xl font-bold text-emerald-300">${num(onDemand)}</div>
      </div>` : ''}
      <div class="text-[11px] text-gray-600 mb-1 max-w-xs">Öncü gösterge: AI motorları içeriğinizi topluyor. ${onDemand ? '"Anlık çekim" = bir kullanıcı AI\'a sorduğu anda sayfanız çekildi (en güçlü sinyal).' : 'Tarama → indeksleme → atıf/ziyaret bu sırayla gelir.'}</div>
    </div>
    <div class="grid sm:grid-cols-2 gap-4">
      <div>
        <div class="text-xs font-semibold text-gray-300 mb-2">Bot kırılımı</div>
        ${botRows}
      </div>
      <div>
        <div class="text-xs font-semibold text-gray-300 mb-2">En çok taranan sayfalar</div>
        <div class="space-y-1">${pageRows}</div>
      </div>
    </div>
    ${corrBlock}
    ${advBlock}
    <div class="text-[10px] text-gray-600 mt-3">Not: bot kimliği User-Agent beyanıdır (taklit edilebilir); kesin ölçüm değil, gösterge. Ayrıca bu sayı bir <strong class="text-gray-500">alt sınırdır</strong>: önbellek/CDN PHP'yi atladığında o çekimin beacon'ı çalışmaz, gerçek tarama daha yüksek olabilir.${s.sampleCapped ? ` Yüksek hacim: son ${num(total)} çekim üzerinden özetlendi.` : ''}</div>
  </div>`;
}

async function loadAiCrawlersPanel(id) {
  const host = $('#aiCrawlersPanel');
  if (!host) return;
  let s;
  try { s = await api(`/api/v1/insights/${encodeURIComponent(id)}/ai-crawlers`); }
  catch { host.innerHTML = ''; return; }
  host.innerHTML = aiCrawlersPanelHtml(s);
}

function gscPanelHtml(s) {
  const signal = s?.signal || {};
  const sev = GSC_SEV[signal.severity] || GSC_SEV.info;
  const summary = s?.summary;
  const perf = summary?.searchPerformance;
  const totals = perf?.totals;
  const queries = Array.isArray(perf?.queries) ? perf.queries.slice(0, 5) : [];
  const pages = Array.isArray(perf?.pages) ? perf.pages.slice(0, 5) : [];
  const lowCtr = Array.isArray(perf?.lowCtr) ? perf.lowCtr.slice(0, 5) : [];
  const targetRoutes = Array.isArray(perf?.targetRoutes) ? perf.targetRoutes.slice(0, 5) : [];
  const routeIssues = Array.isArray(perf?.routeIssues) ? perf.routeIssues : [];
  const count = (value) => Math.round(Number(value) || 0).toLocaleString('tr-TR');
  const ctr = (value) => `%${Math.round((Number(value) || 0) * 1000) / 10}`;
  const head = `<div class="flex items-center justify-between gap-3 mb-3">
      <div class="text-sm font-semibold text-white">Google Search Console <span class="text-[11px] text-gray-500">· index + sorgu/sayfa performansı</span></div>
      ${s?.connected ? `<span class="shrink-0 text-[11px] rounded px-2 py-0.5 ${sev}">${esc(signal.title || '')}</span>` : ''}
    </div>`;

  if (!s?.connected) {
    return `<div class="card mb-6">
      ${head}
      <div class="text-sm text-gray-400 mb-3">${esc(signal.detail || 'Search Console’u bağlayarak sayfalarının Google’da indexlenip indexlenmediğini gör; index dışı sayfa AI tarafından da alıntılanamaz.')}</div>
      ${s?.lastError ? `<div class="text-xs text-amber-300 bg-amber-500/10 rounded-lg px-3 py-2 mb-3">${esc(s.lastError)}</div>` : ''}
      <button data-gsc-connect class="btn text-sm bg-cyan-500/10 hover:bg-cyan-500/20 border border-cyan-500/30 text-cyan-200 px-4 py-2 rounded-lg">Search Console bağla</button>
    </div>`;
  }

  const indexed = summary ? `${summary.indexed}/${summary.checked} sayfa indexli` : 'Henüz senkronlanmadı';
  const problems = Array.isArray(summary?.problems) ? summary.problems : [];
  return `<div class="card mb-6">
    ${head}
    ${signal.detail ? `<div class="rounded-xl border px-3 py-2 mb-3 ${sev}"><div class="text-sm">${esc(signal.detail)}</div></div>` : ''}
    <div class="flex flex-wrap items-center gap-2 text-xs text-gray-400 mb-3">
      <span class="truncate max-w-[260px]">${esc(s.propertyUrl || '—')}</span><span>·</span><span>${esc(indexed)}</span>
      ${s.lastSyncedAt ? `<span>· son: ${dateTR(s.lastSyncedAt)}</span>` : ''}
    </div>
    ${problems.length ? `<div class="mb-3"><div class="text-[11px] font-semibold text-amber-300 mb-1">Index dışı / sorunlu sayfalar</div><div class="space-y-1">${problems.slice(0, 5).map((p) => `<div class="text-xs flex justify-between gap-3 bg-white/5 rounded px-2 py-1"><span class="text-gray-300 truncate">${esc(p.url)}</span><span class="text-amber-300 shrink-0">${esc(p.coverageState || p.verdict || '')}</span></div>`).join('')}</div></div>` : ''}
    ${totals ? `<div class="grid grid-cols-2 sm:grid-cols-4 gap-2 mb-3">
      <div class="rounded-lg bg-white/5 px-2 py-1.5"><div class="text-[10px] text-gray-500">Gösterim</div><div class="text-sm text-white">${count(totals.impressions)}</div></div>
      <div class="rounded-lg bg-white/5 px-2 py-1.5"><div class="text-[10px] text-gray-500">Tıklama</div><div class="text-sm text-white">${count(totals.clicks)}</div></div>
      <div class="rounded-lg bg-white/5 px-2 py-1.5"><div class="text-[10px] text-gray-500">CTR</div><div class="text-sm text-white">${ctr(totals.ctr)}</div></div>
      <div class="rounded-lg bg-white/5 px-2 py-1.5"><div class="text-[10px] text-gray-500">Ort. pozisyon</div><div class="text-sm text-white">${Number(totals.position || 0).toFixed(1)}</div></div>
    </div>` : ''}
    ${queries.length ? `<div class="mb-3"><div class="text-[11px] font-semibold text-gray-300 mb-1">Gösterim alan sorgular</div><div class="space-y-1">${queries.map((q) => `<div class="text-[11px] flex justify-between gap-3 bg-white/5 rounded px-2 py-1"><span class="text-gray-300 truncate">${esc(q.query)}</span><span class="text-gray-500 shrink-0">${count(q.impressions)} gösterim · ${ctr(q.ctr)} CTR</span></div>`).join('')}</div></div>` : ''}
    ${pages.length ? `<div class="mb-3"><div class="text-[11px] font-semibold text-gray-300 mb-1">Sayfa performansı</div><div class="space-y-1">${pages.map((p) => `<div class="text-[11px] flex justify-between gap-3 bg-white/5 rounded px-2 py-1"><span class="text-gray-300 truncate">${esc(p.page)}</span><span class="${p.indexState === 'not_indexed' ? 'text-amber-300' : 'text-gray-500'} shrink-0">${count(p.impressions)} gösterim · ${ctr(p.ctr)} CTR${p.indexState === 'not_indexed' ? ' · index dışı' : ''}</span></div>`).join('')}</div></div>` : ''}
    ${lowCtr.length ? `<div class="mb-3"><div class="text-[11px] font-semibold text-amber-300 mb-1">Gösterim var, tıklama düşük</div><div class="space-y-1">${lowCtr.map((q) => `<div class="text-[11px] bg-amber-500/5 rounded px-2 py-1"><div class="flex justify-between gap-3"><span class="text-gray-300 truncate">${esc(q.query)}</span><span class="text-amber-300 shrink-0">${count(q.impressions)} · ${ctr(q.ctr)}</span></div><div class="text-[10px] text-gray-600 truncate">${esc(q.page)}</div></div>`).join('')}</div></div>` : ''}
    ${targetRoutes.length ? `<div class="mb-3"><div class="text-[11px] font-semibold text-cyan-300 mb-1">Boost hedef sorgu → sayfa</div><div class="space-y-1">${targetRoutes.map((route) => `<div class="text-[11px] ${route.boostEligible === false ? 'bg-amber-500/5' : 'bg-cyan-500/5'} rounded px-2 py-1"><div><span class="${route.boostEligible === false ? 'text-amber-200' : 'text-cyan-200'}">${esc(route.query)}</span><span class="text-gray-600"> → </span><span class="text-gray-400 break-all">${esc(route.targetPage)}</span></div><div class="text-[10px] ${route.boostEligible === false ? 'text-amber-300' : 'text-emerald-300'}">${route.boostEligible === false ? 'Önce index sorununu çöz; Boost bu sayfaya yönlendirilmez.' : 'Boost için uygun hedef sayfa'}</div></div>`).join('')}</div></div>` : ''}
    ${routeIssues.length ? `<div class="text-[11px] text-amber-300 mb-3">${routeIssues.length} Boost rotası index sorunu çözülene kadar durduruldu.</div>` : ''}
    ${perf?.syncError ? `<div class="text-[11px] text-amber-300 mb-3">Search Analytics bu senkron sırasında yenilenemedi; önceki veri gösteriliyor.</div>` : ''}
    <div class="flex gap-2">
      <button data-gsc-sync class="btn text-xs bg-white/5 hover:bg-white/10 border border-white/10 px-3 py-1.5 rounded-lg">Şimdi senkronla</button>
      <button data-gsc-disconnect class="btn text-xs bg-white/5 hover:bg-red-500/20 border border-white/10 hover:border-red-500/30 text-gray-300 hover:text-red-200 px-3 py-1.5 rounded-lg">Bağlantıyı kaldır</button>
    </div>
  </div>`;
}

function wireGscPanel(host, id) {
  host.querySelector('[data-gsc-connect]')?.addEventListener('click', async (e) => {
    const btn = e.currentTarget; btn.disabled = true; btn.textContent = 'Yönlendiriliyor…';
    try {
      const { consentUrl } = await api(`/api/v1/gsc/${encodeURIComponent(id)}/connect`);
      window.location.href = consentUrl; // tarayıcıyı Google onayına gönder
    } catch (err) { toast(err.message, 'error'); btn.disabled = false; btn.textContent = 'Search Console bağla'; }
  });
  host.querySelector('[data-gsc-sync]')?.addEventListener('click', async (e) => {
    const btn = e.currentTarget; const old = btn.textContent; btn.disabled = true; btn.textContent = 'Senkronlanıyor…';
    try { await api(`/api/v1/gsc/${encodeURIComponent(id)}/sync`, { method: 'POST' }); toast('Index ve arama performansı güncellendi.', 'ok'); await loadGscPanel(id); }
    catch (err) { toast(err.message, 'error'); btn.disabled = false; btn.textContent = old; }
  });
  host.querySelector('[data-gsc-disconnect]')?.addEventListener('click', async (e) => {
    if (!window.confirm('Search Console bağlantısı kaldırılsın mı?')) return;
    const btn = e.currentTarget; btn.disabled = true; btn.textContent = 'Kaldırılıyor…';
    try { await api(`/api/v1/gsc/${encodeURIComponent(id)}`, { method: 'DELETE' }); toast('Bağlantı kaldırıldı.', 'ok'); await loadGscPanel(id); }
    catch (err) { toast(err.message, 'error'); btn.disabled = false; btn.textContent = 'Bağlantıyı kaldır'; }
  });
}

// GSC opsiyonel + dış API'ye bağlı: ana render'ı bloklamasın diye tembel yüklenir.
// Yapılandırılmamışsa (operatör OAuth kurmadı) panel sessizce gizlenir.
async function loadGscPanel(id) {
  const host = $('#gscPanel');
  if (!host) return;
  let s;
  try { s = await api(`/api/v1/gsc/${encodeURIComponent(id)}/status`); }
  catch { host.innerHTML = ''; return; }
  if (!s || !s.configured) { host.innerHTML = ''; return; }
  host.innerHTML = gscPanelHtml(s);
  wireGscPanel(host, id);
}

// SERP rank paneli (#Faz 3b): tracked sorgular için Google sıralaması + trend +
// "Şimdi ölç" (ADMIN). SerpApi yapılandırılmamış + veri yoksa gizli.
function serpRankPosClass(pos) {
  if (typeof pos !== 'number' || pos <= 0) return 'text-gray-500';
  if (pos <= 10) return 'text-emerald-300';
  if (pos <= 20) return 'text-amber-300';
  return 'text-red-300';
}

function serpRankTrendChip(prev, cur) {
  const has = (v) => typeof v === 'number' && v > 0;
  if (!has(prev) && has(cur)) return '<span class="text-[10px] text-emerald-300">🟢 yeni</span>';
  if (has(prev) && !has(cur)) return '<span class="text-[10px] text-red-300">🔴 düştü</span>';
  if (has(prev) && has(cur)) {
    const delta = prev - cur; // pozitif = yükseldi (sıra küçüldü)
    if (delta > 0) return `<span class="text-[10px] text-emerald-300">▲ ${delta}</span>`;
    if (delta < 0) return `<span class="text-[10px] text-red-300">▼ ${Math.abs(delta)}</span>`;
    return '<span class="text-[10px] text-gray-500">=</span>';
  }
  return '';
}

function serpRankPanelHtml(s) {
  const configured = Boolean(s?.configured);
  const history = Array.isArray(s?.history) ? s.history : [];
  const latest = s?.latest || null;
  if (!configured && !history.length) return ''; // SerpApi yok + veri yok → gizli
  const isAdmin = store.role === 'ADMIN';
  const trackBtn = (isAdmin && configured)
    ? '<button type="button" data-serp-track class="btn shrink-0 rounded-lg border border-sky-400/30 bg-sky-500/10 px-3 py-1.5 text-[11px] text-sky-200 hover:bg-sky-500/20">Şimdi ölç</button>'
    : '';
  const head = `<div class="flex items-start justify-between gap-3 mb-3 flex-wrap">
      <div>
        <div class="kicker"><span class="mk"></span>SERP rank<span class="text-[11px] text-gray-500">· Google sıralaması</span></div>
        <div class="text-xs text-gray-500 mt-1">Hedef (marka-nötr) sorgularda Google'da kaçıncı sıradasınız. GSC göründüğünüz sorgulara, bu rank almak istediğiniz sorgulara bakar.</div>
      </div>
      ${trackBtn}
    </div>`;

  if (!latest) {
    return `<section class="card mb-6 border border-sky-400/15">
      ${head}
      <div class="text-sm text-gray-400">${configured ? 'Henüz ölçüm yok. "Şimdi ölç" ile başlatın (her sorgu bir SerpApi araması harcar).' : 'SerpApi yapılandırılmamış.'}</div>
    </section>`;
  }

  const prevMap = new Map((history[1]?.results || []).map((r) => [r.query, r.position]));
  const rows = (Array.isArray(latest.results) ? latest.results : [])
    .slice()
    .sort((a, b) => (a.position ?? 999) - (b.position ?? 999))
    .map((r) => {
      const posTxt = (typeof r.position === 'number' && r.position > 0) ? `${r.position}.` : 'yok';
      return `<div class="flex items-center justify-between gap-3 text-xs py-1.5 border-b border-white/5 last:border-0">
        <span class="text-gray-300 truncate">${esc(r.query)}</span>
        <span class="shrink-0 flex items-center gap-2">
          ${serpRankTrendChip(prevMap.get(r.query), r.position)}
          <span class="${serpRankPosClass(r.position)} font-semibold">${posTxt}</span>
        </span>
      </div>`;
    }).join('');
  const avg = (typeof latest.avgPosition === 'number') ? latest.avgPosition : null;

  return `<section class="card mb-6 border border-sky-400/15">
    ${head}
    <div class="flex items-end gap-4 flex-wrap mb-3">
      <div>
        <div class="text-[11px] text-gray-500 uppercase tracking-wide">Ortalama pozisyon</div>
        <div class="text-3xl font-bold ${serpRankPosClass(avg)}">${avg !== null ? avg : '—'}</div>
      </div>
      <div class="text-[11px] text-gray-500 mb-1">${latest.rankedCount}/${latest.totalQueries} sorgu ilk sayfada/sıralamada · son ölçüm: ${dateTR(latest.checkedAt)}</div>
    </div>
    <div>${rows || '<div class="text-xs text-gray-500">Sorgu yok.</div>'}</div>
    <div class="text-[10px] text-gray-600 mt-3">Pozisyon küçük = daha iyi. ▲/▼ önceki ölçüme göre değişim. Veri SerpApi'den gelir (ücretli).</div>
  </section>`;
}

// Rakip karşılaştırması (#12): tenant + rakip on-page SEO + SERP rank yan yana.
function competitorSeoPanelHtml(data) {
  const onPage = data?.onPage;
  const serp = data?.serpRank;
  const comps = Array.isArray(onPage?.competitors) ? onPage.competitors : [];
  if ((!onPage || onPage.skipped || !comps.length) && !(serp && serp.competitors?.length)) return '';

  const gradeColor = (g) => (g === 'good' ? 'bg-emerald-400/70' : g === 'warning' ? 'bg-amber-400/70' : 'bg-red-400/70');
  const scoreRow = (site, isTenant) => {
    if (!site) return '';
    const name = isTenant ? `${esc(site.name || 'Siz')} (siz)` : esc(site.name);
    const nameCls = isTenant ? 'text-cyan-200 font-semibold' : 'text-gray-300';
    if (!site.ok) {
      return `<div class="flex items-center justify-between gap-2 text-xs py-1.5 border-b border-white/5 last:border-0"><span class="${nameCls} truncate">${name}</span><span class="text-gray-600 text-[11px] shrink-0">çekilemedi</span></div>`;
    }
    const w = Math.max(3, Math.round(Number(site.score) || 0));
    return `<div class="py-1.5 border-b border-white/5 last:border-0">
      <div class="flex items-center justify-between gap-2 text-xs mb-1"><span class="${nameCls} truncate">${name}</span><span class="shrink-0 font-semibold ${nameCls}">${Math.round(Number(site.score) || 0)}</span></div>
      <div class="h-1.5 rounded bg-white/5 overflow-hidden"><div class="h-full ${gradeColor(site.grade)}" style="width:${w}%"></div></div>
    </div>`;
  };
  const onPageRows = onPage && !onPage.skipped
    ? [scoreRow(onPage.tenant, true), ...comps.map((c) => scoreRow(c, false))].join('')
    : '';

  let serpRows = '';
  if (serp && Array.isArray(serp.competitors) && serp.competitors.length) {
    const t = serp.tenant || {};
    const tenantRow = `<div class="flex justify-between text-xs py-1 border-b border-white/5"><span class="text-cyan-200 font-semibold truncate">${esc(data.tenant?.name || 'Siz')} (siz)</span><span class="text-cyan-200 shrink-0">${t.avgPosition === null || t.avgPosition === undefined ? 'sıralanmıyor' : `ort. poz. ${t.avgPosition}`}</span></div>`;
    const compRows = serp.competitors.map((c) => `<div class="flex justify-between text-xs py-1 border-b border-white/5 last:border-0"><span class="text-gray-300 truncate">${esc(c.name)}</span><span class="text-gray-400 shrink-0">${c.avgPosition === null || c.avgPosition === undefined ? '—' : `ort. poz. ${c.avgPosition}`}</span></div>`).join('');
    serpRows = `<div class="mt-4"><div class="text-[11px] uppercase tracking-wide text-gray-500 mb-2">SERP sıralaması (Google) · ort. pozisyon (düşük = iyi)</div>${tenantRow}${compRows}</div>`;
  }

  // Teknik crawl (#12-B): tenant + rakip kırık/redirect/duplicate; ADMIN per-rakip "tara".
  const crawl = data?.crawl;
  const isAdmin = store.role === 'ADMIN';
  const crawlCounts = (c) => c ? `<span class="text-gray-400">${c.brokenCount} kırık · ${c.redirectCount} yönl. · ${c.duplicateCount} dup.</span>` : '<span class="text-gray-600">tarama yok</span>';
  const crawlByComp = new Map((crawl?.competitors || []).map((c) => [c.competitorId, c]));
  const crawlCompRows = comps.map((c) => {
    const cc = crawlByComp.get(c.id);
    const btn = isAdmin ? `<button data-crawl-competitor="${esc(c.id)}" class="text-[10px] rounded px-1.5 py-0.5 text-fuchsia-300 bg-fuchsia-500/10 hover:bg-fuchsia-500/20 ml-2">tara</button>` : '';
    return `<div class="flex items-center justify-between gap-2 text-xs py-1 border-b border-white/5 last:border-0"><span class="text-gray-300 truncate">${esc(c.name)}</span><span class="shrink-0 text-[11px] flex items-center">${crawlCounts(cc)}${btn}</span></div>`;
  }).join('');
  const crawlBlock = (crawl && (crawl.tenant || (crawl.competitors || []).length || isAdmin)) ? `<div class="mt-4">
      <div class="text-[11px] uppercase tracking-wide text-gray-500 mb-2">Teknik tarama · kırık link / yönlendirme / duplicate</div>
      <div class="flex items-center justify-between gap-2 text-xs py-1 border-b border-white/5"><span class="text-cyan-200 font-semibold truncate">${esc(data.tenant?.name || 'Siz')} (siz)</span><span class="shrink-0 text-[11px] text-cyan-200">${crawl.tenant ? `${crawl.tenant.brokenCount} kırık · ${crawl.tenant.redirectCount} yönl. · ${crawl.tenant.duplicateCount} dup.` : 'tarama yok'}</span></div>
      ${crawlCompRows}
      ${isAdmin ? '<div class="text-[10px] text-gray-600 mt-1.5">Rakip taraması ağırdır (≤12 sayfa); tek tek tetiklenir.</div>' : ''}
    </div>` : '';

  return `<section class="card mb-6 border border-fuchsia-400/20">
    <div class="kicker" style="margin-bottom:6px;"><span class="mk"></span>Rakip karşılaştırması<span class="text-[11px] text-gray-500">· teknik + sıralama</span></div>
    <div class="text-xs text-gray-500 mb-3">Rakip sitelerinin on-page SEO skoru, Google sıralaması ve teknik sağlığı yan yana. (AI görünürlük karşılaştırması "AI Görünürlük" sekmesindeki rakip farkında.)</div>
    ${onPageRows ? `<div class="text-[11px] uppercase tracking-wide text-gray-500 mb-2">On-page SEO skoru (0-100)</div><div>${onPageRows}</div>` : ''}
    ${serpRows}
    ${crawlBlock}
  </section>`;
}

async function loadCompetitorSeoPanel(id) {
  const host = $('#competitorSeoPanel');
  if (!host) return;
  let data;
  try { data = await api(`/api/v1/insights/${encodeURIComponent(id)}/competitor-seo`); }
  catch { host.innerHTML = ''; return; }
  host.innerHTML = competitorSeoPanelHtml(data);
  // ADMIN: rakip teknik crawl tetikle (ağır, tek rakip).
  host.querySelectorAll('[data-crawl-competitor]').forEach((btn) => {
    btn.onclick = async () => {
      const cid = btn.dataset.crawlCompetitor;
      btn.disabled = true; btn.textContent = '…';
      try {
        const res = await api(`/api/v1/insights/${encodeURIComponent(id)}/competitors/${encodeURIComponent(cid)}/crawl`, { method: 'POST', body: {} });
        toast(res.skipped ? `Atlandı: ${res.reason}` : `Rakip tarandı (${res.pagesCrawled} sayfa, ${res.brokenLinks?.length ?? 0} kırık).`, res.skipped ? 'info' : 'ok');
        await loadCompetitorSeoPanel(id);
      } catch (err) { toast(err.message, 'error'); btn.disabled = false; btn.textContent = 'tara'; }
    };
  });
}

async function loadSerpRankPanel(id) {
  const host = $('#serpRankPanel');
  if (!host) return;
  let s;
  try { s = await api(`/api/v1/insights/${encodeURIComponent(id)}/serp-rank`); }
  catch { host.innerHTML = ''; return; }
  host.innerHTML = serpRankPanelHtml(s);
  host.querySelector('[data-serp-track]')?.addEventListener('click', async (e) => {
    const btn = e.currentTarget; const old = btn.textContent;
    if (!window.confirm('Her tracked sorgu bir SerpApi araması harcar. Şimdi ölçülsün mü?')) return;
    btn.disabled = true; btn.textContent = 'Ölçülüyor…';
    try {
      const res = await api(`/api/v1/insights/${encodeURIComponent(id)}/serp-rank/track`, { method: 'POST', body: {} });
      toast(res.skipped ? `Atlandı: ${res.reason}` : `Rank ölçüldü (${res.rankedCount}/${res.totalQueries} sıralamada).`, res.skipped ? 'info' : 'ok');
      await loadSerpRankPanel(id);
    } catch (err) { toast(err.message, 'error'); btn.disabled = false; btn.textContent = old; }
  });
}

// C3 — entity/otorite hazırlığı (lazy): sameAs boşlukları + konum + Wikidata.
function entityAuditPanelHtml(s) {
  if (!s || s.skipped || typeof s.score !== 'number') return '';
  const sa = s.sameAs || {};
  const gradeColor = s.grade === 'good' ? 'text-emerald-300' : s.grade === 'warning' ? 'text-amber-300' : 'text-rose-300';
  const recs = Array.isArray(s.recommendations) ? s.recommendations : [];
  const wd = s.wikidata;
  return `<section class="card mb-6 border border-fuchsia-400/15">
    <div class="flex items-start justify-between gap-3 mb-2">
      <div>
        <div class="text-sm font-semibold text-white">Entity / otorite hazırlığı</div>
        <div class="text-xs text-gray-500 mt-1">AI seni bir "varlık" olarak tanıdıkça daha güvenilir alıntılar: sameAs kapsamı + konum + Wikidata.</div>
      </div>
      <span class="text-2xl font-bold ${gradeColor} shrink-0">${num(s.score)}<span class="text-xs text-gray-500">/100</span></span>
    </div>
    ${wd ? `<div class="text-[11px] mb-2 ${wd.exists ? 'text-emerald-300' : 'text-gray-400'}">${wd.checked ? (wd.exists ? `✓ Wikidata kaydı bulundu${wd.id ? ` (${esc(wd.id)})` : ''}` : 'Wikidata kaydı yok: otorite çıpası fırsatı') : 'Wikidata kontrol edilemedi'}</div>` : ''}
    <div class="flex flex-wrap gap-1.5 mb-3">
      ${(sa.present || []).map((p) => `<span class="text-[10px] rounded bg-emerald-500/10 text-emerald-300 px-2 py-1">✓ ${esc(p.label)}</span>`).join('')}
      ${(sa.missing || []).map((p) => `<span class="text-[10px] rounded bg-white/5 text-gray-500 px-2 py-1">○ ${esc(p.label)}</span>`).join('')}
    </div>
    ${recs.length ? `<div class="space-y-1">${recs.slice(0, 5).map((r) => `<div class="text-[11px] text-gray-300 bg-white/5 rounded px-2 py-1">➜ ${esc(r.text)}</div>`).join('')}</div>` : ''}
  </section>`;
}
async function loadEntityAuditPanel(id) {
  const host = $('#entityAuditPanel');
  if (!host) return;
  let s;
  try { s = await api(`/api/v1/insights/${encodeURIComponent(id)}/entity-audit`); }
  catch { host.innerHTML = ''; return; }
  host.innerHTML = entityAuditPanelHtml(s);
}

// F2 — robots.txt AI-bot erişim denetimi: cevap-motoru botları engelliysen görünmezsin.
function robotsAuditPanelHtml(s) {
  if (!s || s.skipped || s.robotsFound === undefined) return '';
  const issue = s.hasIssue;
  if (!s.robotsFound) {
    return `<section class="card mb-6 border border-emerald-400/15">
      <div class="text-sm font-semibold text-white">robots.txt: AI erişimi <span class="text-emerald-300 text-[11px]">✓ açık</span></div>
      <div class="text-xs text-gray-500 mt-1">robots.txt yok/boş → tüm AI botlarına açık (sorun yok).</div>
    </section>`;
  }
  return `<section class="card mb-6 border ${issue ? 'border-rose-400/25' : 'border-emerald-400/15'}">
    <div class="flex items-start justify-between gap-3 mb-1">
      <div>
        <div class="text-sm font-semibold ${issue ? 'text-rose-200' : 'text-white'}">robots.txt: AI erişimi ${issue ? '⚠️ engel var' : '✓ açık'}</div>
        <div class="text-xs text-gray-500 mt-1">AI tarayıcıları (GPTBot/PerplexityBot/Google-Extended…) sayfanı çekemezse AI'da görünemezsin.</div>
      </div>
    </div>
    ${issue ? `<div class="text-xs text-rose-200/90 mt-1">Engellenen cevap-motoru botları: <b>${s.blocked.filter((b) => b.critical).map((b) => esc(b.label)).join(', ')}</b></div>
      <div class="text-[11px] text-gray-400 mt-1">${esc((s.recommendations || [])[0] || '')}</div>`
    : `<div class="text-[11px] text-gray-500 mt-1">Cevap-motoru AI botlarına tam-blok yok. ${(s.blocked || []).length ? `(Yalnız eğitim botları engelli: ${s.blocked.map((b) => esc(b.label)).join(', ')}; bu senin tercihin olabilir.)` : ''}</div>`}
  </section>`;
}
async function loadRobotsAuditPanel(id) {
  const host = $('#robotsAuditPanel');
  if (!host) return;
  let s;
  try { s = await api(`/api/v1/insights/${encodeURIComponent(id)}/robots-audit`); }
  catch { host.innerHTML = ''; return; }
  host.innerHTML = robotsAuditPanelHtml(s);
}

// 3. taraf otorite-dizin varlık denetimi (#1) — proaktif "profilin var mı" checklist'i.
function directoryPresencePanelHtml(s) {
  if (!s || !Array.isArray(s.directories) || !s.directories.length) return '';
  const chip = (st) => st === 'cited'
    ? '<span class="text-[10px] text-emerald-300 shrink-0">✓ AI alıntılıyor</span>'
    : st === 'detected' ? '<span class="text-[10px] text-cyan-300 shrink-0">○ profil var</span>'
      : '<span class="text-[10px] text-amber-300 shrink-0">✕ tespit edilemedi</span>';
  const recs = (s.recommendations || []).map((r) => `<div class="rounded-xl border border-white/5 bg-white/5 p-3">
    <div class="flex items-start justify-between gap-3">
      <div class="text-xs font-semibold text-white">${esc(r.label)}</div>
      <span class="text-[10px] rounded bg-amber-500/10 text-amber-300 px-2 py-0.5 shrink-0">öncelik ${num(r.importance)}/5</span>
    </div>
    <div class="text-[11px] text-gray-400 mt-1.5">${esc(r.why)}</div>
    <div class="text-[11px] text-emerald-300/90 mt-1">➜ ${esc(r.action)}</div>
  </div>`).join('');
  const grid = s.directories.map((d) => `<div class="flex items-center justify-between gap-2 text-sm py-1 border-b border-white/5 last:border-0"><span class="text-gray-300 truncate">${esc(d.label)}</span>${chip(d.status)}</div>`).join('');
  return `<section class="card mb-6 border border-violet-400/15">
    <div class="flex items-start justify-between gap-3 mb-2">
      <div>
        <div class="text-sm font-semibold text-white">3. taraf otorite dizinleri</div>
        <div class="text-xs text-gray-500 mt-1">AI motorları markaları en çok bağımsız dizinlerden (Wikipedia/Trustpilot/G2/Crunchbase…) doğrular. Buralarda yoksan AI görünürlüğün zayıflar.</div>
      </div>
      <span class="text-[11px] rounded px-2 py-1 whitespace-nowrap ${s.summary?.coveragePct >= 50 ? 'bg-emerald-500/10 text-emerald-300' : 'bg-amber-500/10 text-amber-300'}">%${num(s.summary?.coveragePct)} kapsam</span>
    </div>
    ${recs ? `<div class="text-[10px] uppercase tracking-wide text-gray-500 mb-1 mt-2">Öncelikli eksikler</div><div class="space-y-2 mb-3">${recs}</div>` : '<div class="text-[11px] text-emerald-300/90 my-2">Tüm öncelikli dizinlerde tespit edildin 🎉</div>'}
    <details class="mt-1"><summary class="cursor-pointer text-[11px] text-gray-500">Tüm dizinler (${num(s.directories.length)})</summary><div class="mt-2">${grid}</div></details>
    <div class="text-[10px] text-gray-600 mt-3">"Tespit edilemedi" kesin yokluk değildir; profilini kontrol et, yoksa oluştur. (Tespit: kendi sameAs beyanın + AI'ın alıntıladığı kaynaklar.)</div>
  </section>`;
}
async function loadDirectoryPresencePanel(id) {
  const host = $('#directoryPresencePanel');
  if (!host) return;
  let s;
  try { s = await api(`/api/v1/insights/${encodeURIComponent(id)}/directory-presence`); }
  catch { host.innerHTML = ''; return; }
  host.innerHTML = directoryPresencePanelHtml(s);
}

function performanceMetric(label, value, hint) {
  return `<div class="l-metric-row">
    <div class="mr-l">
      <div class="mr-name">${esc(label)}</div>
      <div class="label" style="color:var(--sub);margin-top:3px;">${esc(hint)}</div>
    </div>
    <div class="mr-val">${value}</div>
  </div>`;
}

function measurementCoveragePanel(measurement) {
  if (!measurement || !Array.isArray(measurement.engines) || !measurement.engines.length) return '';
  const engines = measurement.engines.map((engine) => {
    const value = engine.complete && typeof engine.score === 'number' ? pct(engine.score) : 'Ölçülemedi';
    const cls = engine.complete ? 'text-cyan-300' : 'text-amber-300';
    return `<div class="flex items-center justify-between gap-3 py-1.5 border-b border-white/5 last:border-0">
      <span class="text-gray-300">${esc(engine.label || engine.id)}</span>
      <span class="${cls}">${esc(value)}</span>
    </div>`;
  }).join('');
  const status = measurement.complete
    ? '<span class="text-emerald-300">Tam kapsamlı ölçüm</span>'
    : '<span class="text-amber-300">Eksik ölçüm: genel yüzde yayınlanmadı</span>';
  return `<div class="card mb-6 border border-white/5">
    <div class="flex items-center justify-between gap-3 mb-2">
      <div class="text-xs font-semibold text-white">AI motoru ölçüm kapsamı</div>
      <div class="text-[11px]">${status}</div>
    </div>
    <div class="text-xs">${engines}</div>
  </div>`;
}

async function loadReadinessScore(tenant, visibilityScore, trustSignalScore, weights) {
  const node = $('#readinessScore');
  const performanceNode = $('#performanceScore');
  const performanceStatus = $('#performanceStatus');
  const performanceRing = $('#performanceScoreRing');
  if (!node) return;
  try {
    const result = await api('/api/audit', {
      method: 'POST',
      auth: false,
      body: {
        websiteUrl: tenant.url,
        companyName: tenant.name,
        businessType: tenant.businessType || '',
        sector: tenant.sector || '',
        industryKeywords: Array.isArray(tenant.industryKeywords) ? tenant.industryKeywords : [],
      },
    });
    const readinessScore = result?.fetched && typeof result?.report?.globalScore === 'number'
      ? result.report.globalScore
      : null;
    node.textContent = readinessScore === null ? 'Erişilemedi' : pct(readinessScore);
    const performance = aiPerformanceScore(visibilityScore, readinessScore, trustSignalScore, weights);
    if (performanceNode) performanceNode.textContent = performance === null ? '—' : pct(performance);
    if (performanceRing) performanceRing.style.setProperty('--performance-score', performance === null ? 0 : Math.round(performance));
    if (performanceStatus) {
      performanceStatus.textContent = visibilityScore === null
        ? 'İlk tam AI taraması bekleniyor'
        : readinessScore === null
          ? 'Canlı teknik tarama tamamlanamadı'
          : `Görünürlük ${pct(visibilityScore)} · hazırlık ${pct(readinessScore)} · güven ${pct(trustSignalScore)}`;
    }
  } catch {
    node.textContent = '—';
    if (performanceNode) performanceNode.textContent = '—';
    if (performanceRing) performanceRing.style.setProperty('--performance-score', 0);
    if (performanceStatus) {
      performanceStatus.textContent = visibilityScore === null
        ? 'İlk tam AI taraması bekleniyor'
        : 'Canlı teknik tarama tamamlanamadı';
    }
  }
}

function severityMeta(severity) {
  if (severity === 'critical') return { label: 'Kritik', cls: 'text-red-300 bg-red-500/10 border-red-400/20' };
  if (severity === 'warning') return { label: 'Uyarı', cls: 'text-amber-300 bg-amber-500/10 border-amber-400/20' };
  return { label: 'Bilgi', cls: 'text-cyan-300 bg-cyan-500/10 border-cyan-400/20' };
}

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

function effortLabel(effort) {
  return effort === 'high' ? 'yüksek efor' : effort === 'low' ? 'düşük efor' : 'orta efor';
}

function actionPayload(action) {
  return {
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

function observationMeta(observation, done) {
  if (!done) {
    return {
      cls: 'text-gray-400 bg-white/5 border-white/10',
      text: 'Yapıldı işaretlendiğinde mevcut skor karşılaştırma için kaydedilir.',
    };
  }
  if (observation?.status === 'measured') {
    const delta = typeof observation.delta === 'number' ? Math.round(observation.delta) : 0;
    return {
      cls: delta >= 0 ? 'text-emerald-300 bg-emerald-500/10 border-emerald-400/20' : 'text-red-300 bg-red-500/10 border-red-400/20',
      text: `${observation.label || 'İlk tam tarama farkı hesaplandı.'} (${pct(observation.beforeScore)} -> ${pct(observation.afterScore)}${observation.scannedAt ? `, ${dateShortTR(observation.scannedAt)}` : ''}) ${observation.disclaimer || 'Bu fark nedensellik ölçümü değildir.'}`,
    };
  }
  return {
    cls: 'text-amber-300 bg-amber-500/10 border-amber-400/20',
    text: `${observation?.label || 'Tamamlanma sonrası ilk tam tarama bekleniyor.'}${typeof observation?.beforeScore === 'number' ? ` Karşılaştırma skoru: ${pct(observation.beforeScore)}.` : ''}`,
  };
}

async function wireActionProgress(tenantId) {
  document.querySelectorAll('[data-action-toggle]').forEach((btn) => {
    btn.onclick = async () => {
      const key = btn.dataset.actionKey;
      const action = actionPayloads.get(key);
      if (!key || !action) {
        toast('Aksiyon bilgisi bulunamadı.', 'error');
        return;
      }

      const nextDone = btn.dataset.actionDone !== 'true';
      const original = btn.innerHTML;
      btn.disabled = true;
      btn.innerHTML = nextDone ? 'Kaydediliyor…' : 'Geri alınıyor…';
      try {
        await api(`/api/v1/insights/${tenantId}/actions/${encodeURIComponent(key)}`, {
          method: 'PATCH',
          body: { done: nextDone, action },
        });
        toast(nextDone ? 'Aksiyon yapıldı olarak işaretlendi.' : 'Aksiyon tekrar açık duruma alındı.', 'ok');
        await renderTenant(tenantId);
      } catch (err) {
        toast(err.message, 'error');
        btn.disabled = false;
        btn.innerHTML = original;
      }
    };
  });
}

function sourceGapPanel(sourceGap) {
  const gaps = Array.isArray(sourceGap?.gaps) ? sourceGap.gaps.slice(0, 6) : [];
  // Vitrin (rakip incelemesinden): AI'ın sizi göstermediği sorgularda alıntıladığı
  // domainlerin birleşik sıralaması — RAKİPLER DAHİL (yalnız fırsat değil).
  const showcase = (Array.isArray(sourceGap?.sourceDomains) ? sourceGap.sourceDomains : [])
    .filter((item) => (item.gapCount || 0) > 0)
    .slice(0, 6);
  if (!gaps.length && !showcase.length) return '';
  const sourceTypeLabel = {
    competitor: 'Rakip',
    directory: 'Dizin',
    review: 'Yorum platformu',
    social: 'Sosyal profil',
    authority: 'Editoryal otorite',
    opaque: 'Yönlendirmeli kaynak',
  };

  return `<section class="card mb-6 border border-violet-400/15">
    <div class="flex items-start justify-between gap-3 mb-4">
      <div>
        <div class="text-sm font-semibold text-white">Alıntı kaynakları</div>
        <div class="text-xs text-gray-500 mt-1">AI seni değil bunları gösteriyor: sizi göstermediği sorgularda alıntıladığı rakip, dizin ve otorite kaynakları.</div>
      </div>
      <span class="text-[11px] rounded bg-violet-500/10 text-violet-300 px-2 py-1 whitespace-nowrap">${sourceGap?.summary?.externalDomains || 0} boşluk domaini · %${Math.round((Number(sourceGap?.summary?.sourceCoverage?.sourceRate) || 0) * 100)} koşu kaynaklı</span>
    </div>
    <div class="grid lg:grid-cols-2 gap-4">
      <div>
        <div class="text-[11px] uppercase tracking-wide text-gray-500 mb-2">AI bunları gösteriyor · alıntı sıralaması</div>
        <div class="space-y-2">${showcase.map((item) => `<div class="rounded-xl border border-white/5 bg-white/5 p-3">
          <div class="flex items-start justify-between gap-3">
            <a href="${esc(item.sampleUrl)}" target="_blank" rel="noopener noreferrer" class="text-xs font-semibold ${item.type === 'competitor' ? 'text-amber-300' : 'text-violet-300'} break-all">${esc(item.competitorName || item.domain)}</a>
            <span class="text-[10px] rounded bg-black/30 border border-white/5 px-2 py-0.5 text-gray-300 shrink-0">${item.gapCount}× alıntı</span>
          </div>
          <div class="text-[10px] ${item.type === 'competitor' ? 'text-amber-300/90' : 'text-violet-300'} mt-1">${esc(sourceTypeLabel[item.type] || 'Editoryal otorite')}${item.competitorName ? ` · ${esc(item.domain)}` : ''}</div>
          <div class="text-[11px] text-gray-500 mt-1">${esc((item.gapQueries || item.queries || []).slice(0, 3).join(' · '))}</div>
        </div>`).join('') || '<div class="text-xs text-gray-500">Alıntı kaynağı henüz tespit edilmedi.</div>'}</div>
      </div>
      <div>
        <div class="text-[11px] uppercase tracking-wide text-gray-500 mb-2">Sorgu bazlı boşluklar</div>
        <div class="space-y-2">${gaps.map((gap) => `<div class="rounded-xl border border-white/5 bg-white/5 p-3">
          <div class="text-xs text-gray-200">${esc(gap.message)}</div>
          <div class="text-[10px] text-gray-500 mt-1">${gap.evidenceRuns || 1} kaynaklı başarısız koşuda gözlendi</div>
          <div class="mt-2 flex flex-wrap gap-1.5">${(gap.sources || []).slice(0, 5).map((source) => `<a href="${esc(source.uri)}" target="_blank" rel="noopener noreferrer" title="${esc(sourceTypeLabel[source.type] || 'Kaynak')}" class="text-[10px] rounded bg-black/25 border border-white/5 px-2 py-1 ${source.type === 'competitor' ? 'text-amber-300' : 'text-violet-300'}">${esc(source.competitorName || source.domain)} · ${source.count || 1}x</a>`).join('')}</div>
        </div>`).join('') || '<div class="text-xs text-gray-500">Kaynak boşluğu bulunmadı.</div>'}</div>
      </div>
    </div>
  </section>`;
}

// A1 — Off-site GEO oyun kitabı: alıntı kaynaklarını türlere ayırıp (Reddit/Wikipedia/
// haber…) markanın görünmediği yüksek-değerli kaynaklar için önceliklendirilmiş plan.
function offSitePanel(strategy) {
  const recs = Array.isArray(strategy?.recommendations) ? strategy.recommendations : [];
  const byType = Array.isArray(strategy?.byType) ? strategy.byType : [];
  if (!recs.length && !byType.length) return '';
  const s = strategy?.summary || {};
  const prioMeta = (p) => (p >= 5 ? ['text-rose-300 bg-rose-500/10', 'Yüksek']
    : p >= 4 ? ['text-amber-300 bg-amber-500/10', 'Orta-yüksek']
      : p >= 3 ? ['text-cyan-300 bg-cyan-500/10', 'Orta'] : ['text-gray-300 bg-white/5', 'Düşük']);
  const emoji = { reddit: '👽', wikipedia: '📚', news: '📰', qa: '❓', youtube: '▶️', review: '⭐', directory: '🗂️', social: '🔗', competitor: '🏁', other: '•' };
  return `<section class="card mb-6 border border-emerald-400/15">
    <div class="flex items-start justify-between gap-3 mb-1">
      <div>
        <div class="text-sm font-semibold text-white">Off-site GEO oyun kitabı</div>
        <div class="text-xs text-gray-500 mt-1">AI motorları en çok bağımsız 3. taraf kaynakları (Reddit, Wikipedia, haber…) alıntılar. Bu kaynaklarda görünmek için somut plan.</div>
      </div>
      <span class="text-[11px] rounded px-2 py-1 whitespace-nowrap ${s.ownCited ? 'bg-emerald-500/10 text-emerald-300' : 'bg-white/5 text-gray-400'}">${s.ownCited ? '✓ Kendi siteniz alıntılanıyor' : 'Kendi siteniz henüz alıntılanmadı'}</span>
    </div>
    ${byType.length ? `<div class="flex flex-wrap gap-1.5 my-3">${byType.slice(0, 8).map((t) => `<span class="text-[10px] rounded bg-black/25 border border-white/5 px-2 py-1 text-gray-300">${emoji[t.type] || '•'} ${esc(t.label)} · ${num(t.citations)}${t.gapCitations ? ` <span class="text-rose-300">(${num(t.gapCitations)} boşluk)</span>` : ''}</span>`).join('')}</div>` : ''}
    ${recs.length ? `<div class="space-y-2">${recs.map((r) => {
      const [cls, plabel] = prioMeta(r.priority);
      return `<div class="rounded-xl border border-white/5 bg-white/5 p-3">
        <div class="flex items-start justify-between gap-3">
          <div class="text-xs font-semibold text-white">${emoji[r.type] || '•'} ${esc(r.label)}</div>
          <div class="flex items-center gap-1.5 shrink-0">
            <span class="text-[10px] rounded px-2 py-0.5 ${cls}">${plabel} öncelik</span>
            <span class="text-[10px] rounded bg-black/30 border border-white/5 px-2 py-0.5 text-gray-300">${num(r.gapCitations)}× boşluk</span>
          </div>
        </div>
        <div class="text-[11px] text-gray-400 mt-1.5">${esc(r.why)}</div>
        <div class="text-[11px] text-emerald-300/90 mt-1">➜ ${esc(r.action)}</div>
        ${(r.exampleQueries && r.exampleQueries.length) ? `<div class="text-[10px] text-gray-500 mt-1.5">Örnek sorgular: ${esc(r.exampleQueries.join(' · '))}</div>` : ''}
        ${r.competitorPresent ? '<div class="text-[10px] text-amber-300/80 mt-1">Bu kaynak türünde rakip alıntılanıyor.</div>' : ''}
      </div>`;
    }).join('')}</div>` : '<div class="text-xs text-gray-500">Aksiyon gerektiren off-site boşluk tespit edilmedi.</div>'}
  </section>`;
}

// G2 — persona kapsaması: hangi alıcı-zihniyeti sorgularını izliyorsun (✓/○ + öneri).
function personaPanel(p) {
  if (!p || !Array.isArray(p.personas) || !p.personas.length) return '';
  const pct = p.total ? Math.round((p.coveredCount / p.total) * 100) : 0;
  const badge = pct >= 60 ? 'bg-emerald-500/10 text-emerald-300' : pct >= 30 ? 'bg-amber-500/10 text-amber-300' : 'bg-rose-500/10 text-rose-300';
  return `<section class="card mb-6 border border-violet-400/15">
    <div class="flex items-start justify-between gap-3 mb-2">
      <div>
        <div class="text-sm font-semibold text-white">Persona kapsaması <span class="text-[11px] text-gray-500 font-normal">· alıcı-zihniyeti</span></div>
        <div class="text-xs text-gray-500 mt-1">Funnel aşamayı, persona niyet-tonunu ölçer. İzlemediğin persona = göremediğin açık.</div>
      </div>
      <span class="text-[11px] rounded ${badge} px-2 py-1 whitespace-nowrap shrink-0">%${pct} kapsama</span>
    </div>
    <div class="space-y-1.5">
      ${p.personas.map((x) => `<div class="flex items-center justify-between gap-3 text-xs">
        <span class="flex items-center gap-2 min-w-0"><span class="${x.covered ? 'text-emerald-300' : 'text-gray-600'} shrink-0">${x.covered ? '✓' : '○'}</span><span class="${x.covered ? 'text-gray-300' : 'text-gray-200'}">${esc(x.label)}</span><span class="text-[10px] text-gray-600 truncate">${esc(x.desc)}</span></span>
        ${x.covered ? '' : `<span class="text-[10px] text-violet-300 shrink-0">+ "${esc(x.suggestedQuery)}"</span>`}
      </div>`).join('')}
    </div>
  </section>`;
}

// G3 — içerik brief'i: fan-out'tan üretilmiş yazılacak sayfa iskeleti (H2'ler + durum).
function contentBriefPanel(b) {
  if (!b || !Array.isArray(b.sections) || !b.sections.length) return '';
  return `<section class="card mb-6 border border-cyan-400/15">
    <div class="text-sm font-semibold text-white mb-1">İçerik brief'i <span class="text-[11px] text-gray-500 font-normal">· yazılacak sayfa iskeleti</span></div>
    <div class="text-xs text-gray-500 mb-3">${esc(b.pillarTitle)} <span class="text-gray-600">· ${num(b.coveredCount)}/${num(b.total)} bölüm mevcut</span></div>
    <div class="space-y-1.5">
      ${b.sections.map((s) => `<div class="flex items-start gap-2 text-xs">
        <span class="${s.covered ? 'text-emerald-300' : 'text-gray-600'} shrink-0 mt-0.5">${s.covered ? '✓' : '○'}</span>
        <div><div class="${s.covered ? 'text-gray-400' : 'text-gray-200'}">H2: ${esc(s.heading)}</div><div class="text-[10px] text-gray-600">${esc(s.guidance)}</div></div>
      </div>`).join('')}
    </div>
    <div class="text-[10px] text-gray-500 mt-3">Önerilen şema: ${b.schemaHints.map((h) => esc(h)).join(' · ')}</div>
    <div class="text-[10px] text-gray-600 mt-1">${esc(b.note)}</div>
  </section>`;
}

// D2 — query fan-out: AI'ın sorguyu böldüğü alt-soruları + içerik kapsamanı göster.
function fanOutPanel(fo) {
  if (!fo || !Array.isArray(fo.fanOut) || !fo.fanOut.length) return '';
  const pct = Math.round((Number(fo.coverageRate) || 0) * 100);
  const badge = pct >= 60 ? 'bg-emerald-500/10 text-emerald-300' : pct >= 30 ? 'bg-amber-500/10 text-amber-300' : 'bg-rose-500/10 text-rose-300';
  return `<section class="card mb-6 border border-sky-400/15">
    <div class="flex items-start justify-between gap-3 mb-2">
      <div>
        <div class="text-sm font-semibold text-white">Alt-soru kapsaması <span class="text-[11px] text-gray-500 font-normal">· query fan-out</span></div>
        <div class="text-xs text-gray-500 mt-1">AI, "${esc(fo.query)}" sorgusunu şu alt-sorulara böler; cevabı bu niyet ağından kurar. Kapsamadığın alt-sorular = içerik boşluğu.</div>
      </div>
      <span class="text-[11px] rounded ${badge} px-2 py-1 whitespace-nowrap shrink-0">%${pct} kapsama</span>
    </div>
    <div class="space-y-1">
      ${fo.fanOut.map((f) => `<div class="flex items-center gap-2 text-xs">
        <span class="${f.covered ? 'text-emerald-300' : 'text-gray-600'} shrink-0">${f.covered ? '✓' : '○'}</span>
        <span class="${f.covered ? 'text-gray-300' : 'text-gray-400'}">${esc(f.question)}</span>
      </div>`).join('')}
    </div>
    <div class="text-[10px] text-gray-600 mt-2">Kapsama bilinen içeriğine (FAQ + hizmetler) göredir; "○" alt-soruları bir H2/FAQ ile cevapla (içerik taslağı üretebilirsin).</div>
  </section>`;
}

// D1 — olgusal doğruluk: AI iddialarını doğrulanmış veriyle kıyasla (yanlış-anlatım alarmı).
function factualityPanel(f) {
  if (!f || !f.measuredRuns) return '';
  const flagged = f.flaggedRuns > 0;
  const types = Array.isArray(f.flagTypes) ? f.flagTypes : [];
  return `<section class="card mb-6 border ${flagged ? 'border-rose-400/25' : 'border-emerald-400/15'}">
    <div class="flex items-start justify-between gap-3 mb-1">
      <div>
        <div class="text-sm font-semibold ${flagged ? 'text-rose-200' : 'text-white'}">${flagged ? '⚠️ AI seni yanlış anlatıyor olabilir' : '✓ Olgusal tutarsızlık bulunamadı'}</div>
        <div class="text-xs text-gray-500 mt-1">AI yanıtlarındaki iddialar, doğruladığın veriyle (kuruluş yılı, Google puanı, iş kolu) karşılaştırılır.</div>
      </div>
      ${flagged ? `<span class="text-[11px] rounded bg-rose-500/10 text-rose-300 px-2 py-1 whitespace-nowrap shrink-0">${num(f.flaggedRuns)} yanıt</span>` : ''}
    </div>
    ${flagged ? `<div class="flex flex-wrap gap-1.5 my-2">${types.map((t) => `<span class="text-[10px] rounded bg-rose-500/10 text-rose-300 px-2 py-1">${esc(t.label)} · ${num(t.count)}</span>`).join('')}</div>
      ${f.sample ? `<div class="text-[11px] text-rose-200/90 bg-white/5 rounded px-3 py-2">"${esc(f.sample.query)}"${f.sample.engine ? ` (${esc(f.sample.engine)})` : ''} → ${esc(f.sample.message)}</div>` : ''}
      <div class="text-[10px] text-gray-600 mt-2">Heuristik tespit: "kesin hata" değil, doğrulanması gereken olası tutarsızlık. Doğruysa sitende/yorumlarda doğru bilgiyi netleştir (schema + içerik).</div>`
    : '<div class="text-[10px] text-gray-600 mt-1">Taranan yanıtlarda doğrulanmış verinle çelişen iddia yok.</div>'}
  </section>`;
}

// C2 — yanıt kalitesi: kaçıncı sırada anılıyorsun + çevresindeki duygu (heuristik).
function answerQualityPanel(aq) {
  if (!aq || !aq.measured) return '';
  const s = aq.sentiment || {};
  const total = (s.positive || 0) + (s.neutral || 0) + (s.negative || 0);
  if (aq.avgPosition == null && !total) return '';
  const sentLabel = { positive: 'Olumlu', neutral: 'Nötr', negative: 'Olumsuz' };
  const sentColor = { positive: 'text-emerald-300', neutral: 'text-gray-400', negative: 'text-rose-300' };
  return `<section class="card mb-6 border border-cyan-400/15">
    <div class="text-sm font-semibold text-white mb-1">Yanıt kalitesi <span class="text-[11px] text-gray-500 font-normal">· nasıl anlatılıyorsun (tahmini)</span></div>
    <div class="text-xs text-gray-500 mb-3">AI yanıtlarında "var/yok"un ötesi: kaçıncı sırada anılıyorsun + çevrendeki dil olumlu mu.</div>
    <div class="flex flex-wrap gap-6">
      ${aq.avgPosition != null ? `<div><div class="text-[11px] text-gray-500 uppercase tracking-wide">Ort. sıra</div><div class="text-2xl font-bold text-cyan-200">${aq.avgPosition}.</div><div class="text-[10px] text-gray-600">en iyi: ${aq.bestPosition}.</div></div>` : ''}
      ${total ? `<div><div class="text-[11px] text-gray-500 uppercase tracking-wide">Duygu (tahmini)</div>
        <div class="flex gap-3 mt-1.5 text-xs">
          <span class="text-emerald-300">▲ ${num(s.positive || 0)}</span>
          <span class="text-gray-400">● ${num(s.neutral || 0)}</span>
          <span class="text-rose-300">▼ ${num(s.negative || 0)}</span>
        </div></div>` : ''}
    </div>
    ${aq.sample ? `<div class="mt-3 text-[11px] ${sentColor[aq.sample.sentiment] || 'text-gray-400'}">${aq.negativeAlarm ? '⚠️ ' : ''}AI seni şöyle anlatıyor: "${esc(aq.sample.query)}"${aq.sample.engine ? ` (${esc(aq.sample.engine)})` : ''} → ${esc(sentLabel[aq.sample.sentiment] || aq.sample.sentiment)}</div>` : ''}
    ${(Array.isArray(aq.competitorSentiment) && aq.competitorSentiment.length) ? `<div class="mt-3 pt-3 border-t border-white/5">
      ${aq.competitorEdge ? `<div class="text-[11px] text-amber-300 mb-2">⚠️ AI rakibini senden daha olumlu anlatıyor: <strong>${esc(aq.competitorEdge.name)}</strong> (▲${num(aq.competitorEdge.positive)} vs sen ▲${num(s.positive || 0)})</div>` : '<div class="text-[10px] uppercase tracking-wide text-gray-500 mb-1">AI rakipleri nasıl anlatıyor</div>'}
      <div class="space-y-1">${aq.competitorSentiment.map((c) => `<div class="flex items-center justify-between gap-3 text-[11px]"><span class="text-gray-300 truncate">${esc(c.name)}</span><span class="shrink-0"><span class="text-emerald-300">▲${num(c.positive)}</span> <span class="text-gray-500">●${num(c.neutral)}</span> <span class="text-rose-300">▼${num(c.negative)}</span></span></div>`).join('')}</div>
    </div>` : ''}
    <div class="text-[10px] text-gray-600 mt-2">Duygu sözlük-tabanlı tahmindir (negasyonu tam çözmez); yön gösterir, kesin değildir.</div>
  </section>`;
}

// B3 — içerik tazelik çürümesi: bayatlamış yayınları "yenile" uyarısı olarak göster.
function freshnessPanel(fresh) {
  const items = Array.isArray(fresh?.items) ? fresh.items : [];
  if (!items.length) return '';
  return `<section class="card mb-6 border border-amber-400/20">
    <div class="flex items-start justify-between gap-3 mb-2">
      <div>
        <div class="kicker"><span class="mk"></span>İçerik tazeliği</div>
        <div class="text-xs text-gray-500 mt-1">${num(fresh.staleDays)}+ gündür güncellenmemiş yayınlar. Çeyrekte güncellenmeyen sayfalar AI alıntısını ~3× hızlı kaybeder; güncel bilgiyle yenileyin (tarih + yeni veri, uydurmadan).</div>
      </div>
      <span class="text-[11px] rounded bg-amber-500/10 text-amber-300 px-2 py-1 whitespace-nowrap">${num(fresh.staleCount)} sayfa</span>
    </div>
    <div class="space-y-1.5">
      ${items.map((it) => `<div class="flex items-center justify-between gap-3 text-xs bg-white/5 rounded px-3 py-2">
        <span class="text-gray-300 truncate">${it.wpUrl ? `<a href="${esc(it.wpUrl)}" target="_blank" rel="noopener noreferrer" class="text-cyan-300 hover:text-cyan-200">${esc(it.title)}</a>` : esc(it.title)}</span>
        <span class="text-amber-300/80 shrink-0">${num(it.ageDays)} gün</span>
      </div>`).join('')}
    </div>
    <div class="text-[10px] text-gray-600 mt-2">ADMIN "WP'ye düzeltme taslağı gönder" akışı bu sayfaları "yenile" görevine ekler.</div>
  </section>`;
}

function contentDraftPanel(contentDrafts) {
  const drafts = Array.isArray(contentDrafts)
    ? contentDrafts.filter((draft) => draft.status !== 'ARCHIVED').slice(0, 8)
    : [];
  const statusMeta = {
    DRAFT: ['Onay bekliyor', 'text-amber-300 bg-amber-500/10 border-amber-400/20'],
    APPROVED: ['WordPress yayınına hazır', 'text-cyan-300 bg-cyan-500/10 border-cyan-400/20'],
    PUBLISHED: ['Yayınlandı', 'text-emerald-300 bg-emerald-500/10 border-emerald-400/20'],
    FAILED: ['Başarısız', 'text-red-300 bg-red-500/10 border-red-400/20'],
  };
  const cards = drafts.map((draft) => {
    const [status, statusClass] = statusMeta[draft.status] || [draft.status, 'text-gray-300 bg-white/5 border-white/10'];
    const faqs = Array.isArray(draft.faqItems) ? draft.faqItems.slice(0, 5) : [];
    const evidence = Array.isArray(draft.evidence?.pages) ? draft.evidence.pages.slice(0, 5) : [];
    const gap = draft.evidence?.gap || null;
    const gapBlock = gap && ((gap.competitors && gap.competitors.length) || (gap.sourceDomains && gap.sourceDomains.length))
      ? `<div class="mt-2 rounded-lg border border-amber-400/20 bg-amber-500/10 px-2.5 py-1.5"><div class="text-[10px] uppercase tracking-wide text-amber-300/80">${gap.hasCompetitor ? '🎯 Rakip boşluğu' : 'Kaynak boşluğu'}</div><div class="text-[11px] text-amber-200 mt-0.5">${esc(gap.reason || '')}</div></div>`
      : '';
    // D3 — yayın-öncesi GEO skoru: zayıfsa eksik teknikleri (kaynak/istatistik/alıntı) göster.
    const gs = draft.geoScore;
    const gsColor = (g) => (g === 'good' ? 'text-emerald-300' : g === 'warning' ? 'text-amber-300' : 'text-rose-300');
    const geoBlock = gs ? `<div class="mt-3 rounded-lg border ${gs.grade === 'good' ? 'border-emerald-400/20 bg-emerald-500/5' : gs.grade === 'warning' ? 'border-amber-400/20 bg-amber-500/5' : 'border-rose-400/20 bg-rose-500/5'} px-2.5 py-2">
        <div class="flex items-center justify-between gap-2">
          <span class="text-[10px] uppercase tracking-wide text-gray-500">Yayın-öncesi GEO skoru</span>
          <span class="text-xs font-bold ${gsColor(gs.grade)}">${num(gs.score)}/100</span>
        </div>
        ${(gs.recommendations && gs.recommendations.length && gs.grade !== 'good') ? `<ul class="mt-1 space-y-0.5">${gs.recommendations.slice(0, 3).map((r) => `<li class="text-[10px] text-gray-400">• ${esc(r)}</li>`).join('')}</ul>` : ''}
      </div>` : '';
    return `<article class="rounded-xl border border-white/5 bg-white/5 p-4">
      <div class="flex items-start justify-between gap-3">
        <div class="min-w-0">
          <div class="text-[10px] uppercase tracking-wide text-gray-500">Hedef sorgu</div>
          <div class="text-xs text-cyan-300 mt-1">${esc(draft.targetQuery)}</div>
        </div>
        <span class="shrink-0 rounded border px-2 py-1 text-[10px] ${statusClass}">${esc(status)}</span>
      </div>
      ${gapBlock}
      <div class="mt-4">
        <div class="text-[10px] uppercase tracking-wide text-gray-500">Önerilen H2</div>
        <div class="text-sm font-semibold text-white mt-1">${esc(draft.h2)}</div>
      </div>
      <div class="mt-3">
        <div class="text-[10px] uppercase tracking-wide text-gray-500">Kısa cevap</div>
        <div class="text-xs text-gray-300 mt-1">${esc(draft.shortAnswer)}</div>
      </div>
      ${draft.targetPage ? `<div class="mt-3"><div class="text-[10px] uppercase tracking-wide text-gray-500">Önerilen hedef sayfa</div><a href="${esc(draft.targetPage)}" target="_blank" rel="noopener noreferrer" class="block text-[11px] text-cyan-300 mt-1 break-all hover:underline">${esc(draft.targetPage)}</a></div>` : ''}
      ${draft.serviceScope ? `<div class="mt-3"><div class="text-[10px] uppercase tracking-wide text-gray-500">Hizmet kapsamı</div><div class="text-xs text-gray-400 mt-1">${esc(draft.serviceScope)}</div></div>` : ''}
      ${faqs.length ? `<details class="mt-3 rounded-lg border border-white/5 bg-black/20 p-3"><summary class="cursor-pointer text-xs text-gray-300">${faqs.length} grounded FAQ</summary><div class="mt-2 space-y-2">${faqs.map((faq) => `<div><div class="text-xs text-white">${esc(faq.question)}</div><div class="text-[11px] text-gray-500 mt-0.5">${esc(faq.answer)}</div></div>`).join('')}</div></details>` : ''}
      ${evidence.length ? `<div class="mt-3"><div class="text-[10px] uppercase tracking-wide text-gray-500">Dayanak sayfalar</div><div class="mt-1 flex flex-wrap gap-1.5">${evidence.map((page) => `<a href="${esc(page.url)}" target="_blank" rel="noopener noreferrer" class="text-[10px] text-violet-300 bg-violet-500/10 rounded px-2 py-1">${esc(page.title || page.url)}</a>`).join('')}</div></div>` : ''}
      ${geoBlock}
      <div class="mt-4 flex flex-wrap items-center gap-2">
        ${draft.status === 'DRAFT' ? `<button type="button" data-content-draft-approve="${esc(draft.id)}" class="btn rounded-lg border border-cyan-400/20 bg-cyan-500/10 px-3 py-2 text-xs text-cyan-300 hover:bg-cyan-500/15">WordPress yayını için onayla</button>` : ''}
        ${draft.status === 'APPROVED' ? '<span class="text-[11px] text-cyan-300">WordPress eklentisinde tek tıkla yayınlanabilir.</span>' : ''}
        ${draft.status === 'PUBLISHED' && draft.wpUrl ? `<a href="${esc(draft.wpUrl)}" target="_blank" rel="noopener noreferrer" class="text-[11px] text-emerald-300 hover:underline">Yayınlanan sayfayı aç ↗</a>` : ''}
      </div>
    </article>`;
  }).join('');

  return `<section class="card mb-6 border border-cyan-400/15">
    <div class="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3 mb-4">
      <div>
        <div class="text-sm font-semibold text-white">Gerçek website içerik taslakları</div>
        <div class="text-xs text-gray-500 mt-1">Rakibin alıntılandığı ama sizin görünmediğiniz sorgular önceliklidir; taranmış website metninden grounded H2, kısa cevap, FAQ ve hizmet kapsamı üretir.</div>
      </div>
      <button type="button" id="generateContentDrafts" class="btn rounded-lg border border-cyan-400/20 bg-cyan-500/10 px-3 py-2 text-xs text-cyan-300 hover:bg-cyan-500/15">Grounded taslak üret</button>
    </div>
    <div class="text-[11px] text-amber-300 mb-4">Taslaklar websiteyi otomatik değiştirmez. Panel onayı olmadan WordPress eklentisine gönderilmez.</div>
    <div class="grid lg:grid-cols-2 gap-3">${cards || '<div class="text-sm text-gray-500 lg:col-span-2">Henüz içerik taslağı yok. Tamamlanmış taramadaki başarısız sorgulardan üretmek için butonu kullanın.</div>'}</div>
  </section>`;
}

function wireContentDrafts(tenantId) {
  const generateButton = $('#generateContentDrafts');
  if (generateButton) {
    generateButton.onclick = async () => {
      generateButton.disabled = true;
      generateButton.textContent = 'Website taranıyor ve taslak üretiliyor…';
      try {
        await api(`/api/v1/insights/${tenantId}/content-drafts/generate`, { method: 'POST', body: {} });
        toast('Grounded website içerik taslakları üretildi.', 'ok');
        await renderTenant(tenantId);
      } catch (err) {
        toast(err.message, 'error');
        generateButton.disabled = false;
        generateButton.textContent = 'Grounded taslak üret';
      }
    };
  }

  document.querySelectorAll('[data-content-draft-approve]').forEach((button) => {
    button.onclick = async () => {
      if (!window.confirm('Bu taslak WordPress eklentisinde tek tıkla yayınlanabilir hale gelecek. Onaylıyor musunuz?')) return;
      const original = button.textContent;
      button.disabled = true;
      button.textContent = 'Onaylanıyor…';
      try {
        await api(`/api/v1/insights/${tenantId}/content-drafts/${encodeURIComponent(button.dataset.contentDraftApprove)}/approve`, {
          method: 'PATCH',
          body: {},
        });
        toast('İçerik taslağı WordPress yayını için onaylandı.', 'ok');
        await renderTenant(tenantId);
      } catch (err) {
        toast(err.message, 'error');
        button.disabled = false;
        button.textContent = original;
      }
    };
  });
}

// Sorgu hunisi (#4/#7): Keşif → Değerlendirme → Karar. Hangi satın alma
// aşamasında görünmediğini gösterir; aşamaya uygun içerik aksiyonu önerir.
const FUNNEL_TONE = {
  good: 'text-emerald-300',
  warning: 'text-amber-300',
  critical: 'text-red-300',
  info: 'text-gray-500',
};
const FUNNEL_STAGE_CHIP = {
  discovery: { label: 'keşif', cls: 'bg-sky-500/10 text-sky-300 border-sky-500/30' },
  evaluation: { label: 'değerlendirme', cls: 'bg-violet-500/10 text-violet-300 border-violet-500/30' },
  decision: { label: 'karar', cls: 'bg-emerald-500/10 text-emerald-300 border-emerald-500/30' },
};

function funnelStageChip(stage) {
  const meta = FUNNEL_STAGE_CHIP[stage];
  if (!meta) return '';
  return ` <span class="text-[10px] rounded border px-1.5 py-px align-middle ${meta.cls}">${meta.label}</span>`;
}

function funnelPanelHtml(funnel) {
  const stages = Array.isArray(funnel?.stages) ? funnel.stages : [];
  if (!stages.length) return '';
  const rows = stages.map((s) => {
    const chip = FUNNEL_STAGE_CHIP[s.stage] || FUNNEL_STAGE_CHIP.evaluation;
    const tone = FUNNEL_TONE[s.tone] || FUNNEL_TONE.info;
    const score = s.avgVisibility === null || s.avgVisibility === undefined
      ? '<span class="text-gray-600">—</span>'
      : `<span class="${tone} font-semibold">%${Math.round(s.avgVisibility)}</span>`;
    const counts = s.queryCount
      ? `${s.queryCount} sorgu${s.failingCount ? ` · <span class="text-red-300">${s.failingCount} zayıf</span>` : ''}`
      : 'sorgu yok';
    return `<div class="rounded-lg border border-white/5 bg-black/20 px-3 py-2">
      <div class="flex items-center justify-between gap-2 text-xs">
        <span><span class="text-[10px] rounded border px-1.5 py-px ${chip.cls}">${chip.label}</span> <span class="text-gray-500 text-[11px]">${esc(s.description || '')}</span></span>
        <span class="shrink-0">${score}</span>
      </div>
      <div class="text-[11px] text-gray-500 mt-1">${counts}</div>
      ${s.advice ? `<div class="text-[11px] text-cyan-200/90 mt-1.5">→ ${esc(s.advice)}</div>` : ''}
    </div>`;
  }).join('');
  // Marka talebi (#10): GSC gerçek aramaları huniye göre kırılır → Karar aşaması
  // (marka talebi) tracked'da boş kalırken gerçek gösterim/tık ile dolar.
  const gsc = funnel.gscDemand;
  const fmt = (v) => (Number(v) || 0).toLocaleString('tr-TR');
  const gscBlock = gsc && Array.isArray(gsc.stages) && gsc.totalImpressions ? `<div class="mt-3 pt-3 border-t border-white/5">
      <div class="text-[11px] uppercase tracking-wide text-gray-500 mb-2">Gerçek arama talebi · Search Console <span class="text-gray-600 normal-case">(${fmt(gsc.totalImpressions)} gösterim)</span></div>
      <div class="space-y-1.5">${gsc.stages.map((s) => {
        const chip = FUNNEL_STAGE_CHIP[s.stage] || FUNNEL_STAGE_CHIP.evaluation;
        const isBrand = s.stage === 'decision';
        return `<div class="rounded-lg border ${isBrand ? 'border-emerald-400/30 bg-emerald-500/5' : 'border-white/5 bg-black/20'} px-3 py-2">
          <div class="flex items-center justify-between gap-2 text-xs">
            <span><span class="text-[10px] rounded border px-1.5 py-px ${chip.cls}">${chip.label}</span>${isBrand ? ' <span class="text-[10px] text-emerald-300">marka talebi</span>' : ''} <span class="text-gray-500 text-[11px]">${s.queryCount} sorgu</span></span>
            <span class="shrink-0 text-[11px]"><span class="text-gray-400">${fmt(s.impressions)} gösterim</span> · <span class="text-cyan-300">${fmt(s.clicks)} tık</span></span>
          </div>
          <div class="h-1.5 rounded bg-white/5 overflow-hidden mt-1.5"><div class="h-full ${isBrand ? 'bg-emerald-400/70' : 'bg-violet-400/60'}" style="width:${Math.max(2, Number(s.impressionShare) || 0)}%"></div></div>
        </div>`;
      }).join('')}</div>
    </div>` : '';

  return `<div class="mt-4">
    <div class="text-[11px] uppercase tracking-wide text-gray-500 mb-2">Sorgu hunisi · görünürlük aşaması</div>
    <div class="space-y-1.5">${rows}</div>
    ${funnel.note ? `<div class="text-[10px] text-gray-600 mt-2">${esc(funnel.note.replace(/\*\*/g, ''))}</div>` : ''}
    ${gscBlock}
  </div>`;
}

// CTR fırsat radarı (#6, rakip incelemesinden): GSC'de zaten ilk sayfada sıradayken
// beklenenin altında tıklanan "hızlı kazanım" sorguları. GSC bağlı değilse boş → gizli.
function googleOpportunityPanel(opp) {
  const items = Array.isArray(opp?.opportunities) ? opp.opportunities.slice(0, 5) : [];
  if (!items.length) return '';
  const totalPot = Math.round(Number(opp?.summary?.totalPotentialClicks) || 0);
  const rows = items.map((o) => `<div class="flex items-center justify-between gap-3 text-xs py-1.5 border-b border-white/5 last:border-0">
    <span class="text-gray-300 truncate">${esc(o.query)}</span>
    <span class="shrink-0 flex items-center gap-2 text-[11px]">
      <span class="text-gray-500">poz. ${Math.round(o.position)}</span>
      <span class="text-amber-300">%${(Number(o.ctr) * 100).toFixed(1)} CTR</span>
      <span class="text-emerald-300">+${Math.round(o.potentialClicks)} tık?</span>
    </span>
  </div>`).join('');
  return `<section class="card mb-6 border border-amber-400/20">
    <div class="flex items-start justify-between gap-3 mb-3 flex-wrap">
      <div>
        <div class="kicker"><span class="mk"></span>CTR fırsat radarı<span class="text-[11px] text-gray-500">· Google Search Console</span></div>
        <div class="text-xs text-gray-500 mt-1">Zaten ilk sayfada sıradasınız ama beklenenin altında tıklanıyorsunuz; başlık/snippet/schema ile hızlı kazanım.</div>
      </div>
      <span class="text-[11px] rounded bg-amber-500/10 text-amber-300 px-2 py-1 whitespace-nowrap">~${totalPot} potansiyel ek tıklama</span>
    </div>
    <div>${rows}</div>
    <div class="text-[10px] text-gray-600 mt-3">Potansiyel tıklama = gösterim × (pozisyona göre beklenen CTR − gerçek CTR); tahmindir, garanti değildir.</div>
  </section>`;
}

function coachingPanel(coaching) {
  actionPayloads.clear();
  if (!coaching) return '';

  const reasons = coaching.diagnosis?.reasons || [];
  const actions = coaching.actions || [];
  const completedActions = coaching.completedActions || [];
  const failing = coaching.failingQueries || [];
  const confidence = coaching.diagnosis?.confidence;
  const confidenceText = confidence && typeof confidence.scoreLow === 'number' && typeof confidence.scoreHigh === 'number'
    ? `Güven aralığı: %${Math.round(confidence.scoreLow)}-%${Math.round(confidence.scoreHigh)} · n=${confidence.n}`
    : 'Güven aralığı henüz yok';

  const reasonCards = reasons.map((reason) => {
    const meta = severityMeta(reason.severity);
    return `<div class="rounded-xl border border-white/5 bg-white/5 p-3">
      <div class="flex items-start justify-between gap-2">
        <div class="text-sm font-semibold text-white">${esc(reason.title)}</div>
        <span class="shrink-0 text-[10px] rounded border px-2 py-0.5 ${meta.cls}">${meta.label}</span>
      </div>
      <div class="text-xs text-gray-400 mt-1">${esc(reason.evidence || '')}</div>
      <div class="text-xs text-gray-500 mt-2">${esc(reason.explanation || '')}</div>
    </div>`;
  }).join('') || '<div class="text-sm text-gray-500">Belirgin teşhis yok. Düzenli tarama ile izleyin.</div>';

  const failingRows = failing.length
    ? `<div class="mt-4">
        <div class="text-[11px] uppercase tracking-wide text-gray-500 mb-2">En zayıf sorgular</div>
        <div class="space-y-1.5">
          ${failing.slice(0, 4).map((item) => `<div class="flex items-center justify-between gap-3 text-xs">
            <span class="text-gray-300 truncate">${esc(item.query)}${funnelStageChip(item.funnelStage)}${item.estVolume != null ? ` <span class="text-[10px] text-cyan-300/80" title="GSC arama gösterimi (hacim proxy'si)">~${num(item.estVolume)} gösterim</span>` : ''}</span>
            <span class="text-red-300 shrink-0">%${Math.round(item.score || 0)}</span>
          </div>`).join('')}
        </div>
      </div>`
    : '';

  // B1 — ROI önceliği: tahmini hacim (GSC proxy) × görünürlük boşluğu ile sıralı sorgular.
  const roi = Array.isArray(coaching.roiPriority) ? coaching.roiPriority : [];
  const roiBlock = roi.length
    ? `<div class="mt-4">
        <div class="text-[11px] uppercase tracking-wide text-gray-500 mb-2">ROI önceliği <span class="text-gray-600 normal-case">· tahmini hacim (GSC proxy) × boşluk</span></div>
        <div class="space-y-1">
          ${roi.map((r) => `<div class="flex items-center justify-between gap-3 text-[11px] bg-white/5 rounded px-2 py-1">
            <span class="text-gray-300 truncate">${esc(r.query)}</span>
            <span class="text-cyan-300 shrink-0">~${num(r.estVolume)} gösterim · ROI ${num(r.roiScore)}</span>
          </div>`).join('')}
        </div>
      </div>`
    : '';

  const funnelSection = funnelPanelHtml(coaching.funnel);

  const renderActionCard = (action, index) => {
    const meta = taskPriorityMeta(action);
    const queries = (action.targetQueries || []).slice(0, 3);
    const sections = (action.suggestedSections || []).slice(0, 4);
    const done = Boolean(action.done);
    const key = action.actionKey || `action-${index}`;
    const observation = observationMeta(action.scoreObservation, done);
    actionPayloads.set(key, actionPayload(action));

    return `<div class="rounded-xl border ${done ? 'border-emerald-400/20 bg-emerald-500/[0.06]' : 'border-white/5 bg-white/5'} p-4">
      <div class="flex items-start justify-between gap-3">
        <div class="min-w-0">
          <div class="text-[11px] text-gray-500">Görev ${index + 1}</div>
          <div class="text-sm font-semibold ${done ? 'text-gray-400 line-through' : 'text-white'} mt-0.5">${esc(action.title)}</div>
        </div>
        <button type="button" class="btn shrink-0 rounded-lg border px-2.5 py-1.5 text-[11px] ${done ? 'border-emerald-400/30 bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/15' : 'border-white/10 bg-black/20 text-gray-300 hover:bg-white/10'}" data-action-toggle data-action-key="${esc(key)}" data-action-done="${done ? 'true' : 'false'}">
          <span class="inline-flex items-center gap-1.5"><span class="inline-flex h-3.5 w-3.5 items-center justify-center rounded border ${done ? 'border-emerald-300 bg-emerald-400 text-black' : 'border-gray-500'}">${done ? '✓' : ''}</span>${done ? 'Yapıldı' : 'Yapıldı işaretle'}</span>
        </button>
      </div>
      <div class="mt-3 flex flex-wrap gap-1.5 text-[10px]">
        <span class="rounded border px-2 py-0.5 ${meta.cls}">${meta.tier === 'urgent' ? '⚡ ' : ''}${meta.label}</span>
        <span class="rounded border border-white/10 bg-white/5 px-2 py-0.5 text-gray-300">Efor: ${esc(effortLabel(action.effort))}</span>
      </div>
      <div class="text-xs text-gray-400 mt-2">${esc(action.why || '')}</div>
      <div class="text-xs text-gray-300 mt-2">${esc(action.how || '')}</div>
      ${queries.length ? `<div class="mt-3 flex flex-wrap gap-1.5">${queries.map((q) => `<span class="text-[11px] rounded bg-cyan-500/10 text-cyan-300 px-2 py-0.5">${esc(q)}</span>`).join('')}</div>` : ''}
      ${sections.length ? `<div class="mt-3 grid sm:grid-cols-2 gap-1.5">${sections.map((s) => `<div class="text-[11px] rounded bg-black/25 border border-white/5 px-2 py-1 text-gray-400">${esc(s)}</div>`).join('')}</div>` : ''}
      <div class="text-[11px] text-emerald-300 mt-3"><span class="text-gray-500">Beklenen etki:</span> ${esc(action.expectedImpact || 'Bir sonraki taramada görünürlük sinyalini iyileştirmesi beklenir.')}</div>
      <div class="mt-3 rounded-lg border px-3 py-2 text-[11px] ${observation.cls}">${esc(observation.text)}</div>
    </div>`;
  };

  // Görev listesi sırası: yapılmamış görevler önce, sonra aciliyet (rank) sırası.
  const orderedActions = actions.slice().sort((a, b) => {
    const doneDiff = (a.done ? 1 : 0) - (b.done ? 1 : 0);
    if (doneDiff) return doneDiff;
    return taskPriorityMeta(a).rank - taskPriorityMeta(b).rank;
  });
  const doneInList = actions.filter((a) => a.done).length;
  const urgentOpen = actions.filter((a) => !a.done && taskPriorityMeta(a).tier === 'urgent').length;
  const actionCards = orderedActions.map((action, index) => renderActionCard(action, index)).join('') || '<div class="text-sm text-gray-500">Şimdilik görev yok.</div>';
  const completedCards = completedActions.length
    ? `<div class="mt-5 pt-4 border-t border-white/5">
        <div class="text-[11px] uppercase tracking-wide text-gray-500 mb-1">Tamamlanan aksiyonlar ve sonraki ilk tarama farkı</div>
        <div class="text-[11px] text-gray-600 mb-3">Skor farkı, aksiyonun değişime neden olduğunu doğrulamaz.</div>
        <div class="space-y-3">${completedActions.map((action, index) => renderActionCard(action, actions.length + index)).join('')}</div>
      </div>`
    : '';

  return `${sourceGapPanel(coaching.sourceGap)}${offSitePanel(coaching.offSiteStrategy)}${factualityPanel(coaching.factuality)}${answerQualityPanel(coaching.answerQuality)}${fanOutPanel(coaching.fanOut)}${contentBriefPanel(coaching.contentBrief)}${personaPanel(coaching.personaCoverage)}<section class="grid2" style="margin-bottom:18px;">
    <div class="card">
      <div style="display:flex; align-items:flex-start; justify-content:space-between; gap:12px; margin-bottom:12px;">
        <div>
          <div class="kicker"><span class="mk"></span> ${esc(coaching.diagnosis?.title || 'Neden alıntılanmadınız?')}</div>
          <div class="sub" style="margin-top:8px;">${esc(coaching.diagnosis?.summary || '')}</div>
          ${coaching.measurementPower ? `<div class="tiny" style="margin-top:4px;">Ölçüm gücü: n=${num(coaching.measurementPower.currentN)}${coaching.measurementPower.mdePct != null ? ` · saptanabilir en küçük fark ≈${num(coaching.measurementPower.mdePct)} puan` : ''}${coaching.measurementPower.requiredN != null ? ` · 15 puan fark için ~${num(coaching.measurementPower.requiredN)} koşu` : ''}${coaching.measurementPower.sufficient ? ' (yeterli)' : ''}</div>` : ''}
        </div>
        <span class="badge neutral" style="white-space:nowrap;">${esc(confidenceText)}</span>
      </div>
      <div class="space-y-2">${reasonCards}</div>
      ${failingRows}
      ${roiBlock}
      ${funnelSection}
    </div>
    <div class="card">
      <div style="display:flex; align-items:flex-start; justify-content:space-between; gap:12px; margin-bottom:12px;">
        <div>
          <div class="kicker"><span class="mk"></span> Görev listesi</div>
          <div class="sub" style="margin-top:8px;">${actions.length} görev · ${urgentOpen} acil · ${doneInList} tamamlandı${coaching.actionSummary?.pendingNextScan ? ` · ${coaching.actionSummary.pendingNextScan} sonraki taramayı bekliyor` : ''}</div>
        </div>
      </div>
      <div class="space-y-3">${actionCards}</div>
      ${completedCards}
    </div>
  </section>`;
}

function assetBadge(assets) {
  const hasJsonLd = assets.some((a) => a.assetType === 'JSON_LD');
  const hasLlms = assets.some((a) => a.assetType === 'LLMS_TXT');
  if (hasJsonLd && hasLlms) return { text: 'Varlık hazır', cls: 'text-emerald-300 bg-emerald-500/10' };
  return { text: 'Varlık bekleniyor', cls: 'text-amber-300 bg-amber-500/10' };
}

/* ⚠️⚠️ METİN KADEMEYİ SUÇLAMIYOR ARTIK (08-14 sunucu değişikliği). Burada
   "FREE planda kullanılamaz, PRO veya AGENCY aboneliğine geçin" yazıyordu.
   Yetki kapısı artık kademeye DEĞİL satın alınan PAKETE bakıyor
   (`services/billing/planLimits.js`): üç self-servis paketin de kademesi PRO
   ama `seo-danismanlik` (₺10.000) injector'ı kapatıyor. Yani PRO müşteri bu
   kartı görüyor ve "zaten PRO'yum" diyor; cümle yanlış katmanı işaret ediyordu.
   ⚠️ `planAccess.packageId` yanıtta VAR; hangi paketin kapattığını söylemek
      destek biletinde ilk sorulan şey. */
function injectorSetupPanel(tenant, assets) {
  if (!tenant.planAccess?.injectorAllowed) {
    const paket = tenant.planAccess?.packageId;
    return `
      <section class="card mt-6 border border-amber-400/20" id="injectorSetup">
        <div class="text-sm font-semibold text-white">Injector kurulumu</div>
        <div class="text-sm text-gray-400 mt-2">Yapısal sinyal dağıtımı (JSON-LD + llms.txt enjeksiyonu ve edge anahtarları) bu pakette yok${paket ? ` (${esc(paket)})` : ''}. Dağıtımı içeren bir pakete geçince açılır.</div>
        <a href="/billing" class="btn inline-flex mt-4 bg-cyan-500 hover:bg-cyan-400 text-black font-semibold rounded-lg px-4 py-2 text-sm">Paketleri görüntüle</a>
      </section>`;
  }
  const badge = assetBadge(assets);
  return `
    <section class="card mt-6" id="injectorSetup">
      <div class="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3 mb-5">
        <div>
          <div class="text-sm font-semibold text-white">Injector kurulumu</div>
          <div class="text-xs text-gray-500 mt-1">JSON-LD ve llms.txt varlıklarını gerçek siteye bağlayın.</div>
        </div>
        <span class="text-[11px] rounded px-2 py-1 w-fit ${badge.cls}">${badge.text}</span>
      </div>

      <div class="grid lg:grid-cols-[1.05fr_0.95fr] gap-5">
        <div>
          <div class="flex flex-wrap gap-2 mb-4" id="injectorTabs">
            <button type="button" data-install-tab="wordpress" class="btn install-tab rounded-lg px-3 py-2 text-xs bg-cyan-500/15 text-cyan-300 border border-cyan-400/20">WordPress</button>
            <button type="button" data-install-tab="cloudflare" class="btn install-tab rounded-lg px-3 py-2 text-xs bg-white/5 text-gray-300 border border-white/10">Cloudflare</button>
            <button type="button" data-install-tab="manual" class="btn install-tab rounded-lg px-3 py-2 text-xs bg-white/5 text-gray-300 border border-white/10">Manuel</button>
          </div>
          <div id="injectorInstallPanel"></div>
        </div>

        <div id="edgeKeyPanel">${spinner('Edge anahtarları yükleniyor…')}</div>
      </div>
    </section>`;
}

function valueRow(label, value, tone = 'text-gray-200', copyable = true) {
  return `<div class="flex items-start justify-between gap-3 py-2 border-b border-white/5 last:border-0">
    <div class="min-w-0">
      <div class="text-[11px] text-gray-500">${esc(label)}</div>
      <div class="text-xs ${tone} font-mono break-all">${esc(value)}</div>
    </div>
    ${copyable ? `<button type="button" class="btn shrink-0 text-[11px] text-cyan-300 hover:text-cyan-200" data-copy-value="${esc(value)}">Kopyala</button>` : ''}
  </div>`;
}

/* ⚠️ TÜRKÇE HARFLER ÖNCE LATİNLEŞTİRİLİYOR (08-14, tarayıcıda görüldü).
   Eski hâli `[^a-z0-9-]` ile hepsini siliyordu ve "Örnek Yapı" → "rnek-yap"
   çıkıyordu; bu ad hem indirilen dosyada hem kurulum snippet'indeki
   `wrangler deploy --config` satırında GÖRÜNÜYOR, yani müşteriye bozuk bir
   marka adı gösteriyorduk. `toLowerCase()` yerine `toLocaleLowerCase('tr')`
   kullanılmıyor: o "I" harfini noktasız "ı"ya çeviriyor ve tablo onu yine
   eleyecekti; önce harf harf eşleyip sonra düz küçültmek doğru sonucu veriyor. */
const SLUG_TR = { ç: 'c', ğ: 'g', ı: 'i', İ: 'i', ö: 'o', ş: 's', ü: 'u', Ç: 'c', Ğ: 'g', Ö: 'o', Ş: 's', Ü: 'u' };
function fileSlug(value) {
  return String(value || 'tenant')
    .replace(/[çğıİöşüÇĞÖŞÜ]/g, (c) => SLUG_TR[c] || c)
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48) || 'tenant';
}

function cloudflareWorkerTemplate() {
  return `/**
 * Okami Cloudflare Worker
 *
 * Kurulum:
 * 1. Bu dosyayi geo-saas-cloudflare-worker.js olarak kaydedin.
 * 2. wrangler.toml dosyasini ayni klasore koyun.
 * 3. wrangler secret put EDGE_KEY
 * 4. wrangler deploy
 */

const ASSET_TTL_SECONDS = 300;

function edgeAuthHeaders(env) {
  return env.EDGE_KEY ? { 'x-edge-key': env.EDGE_KEY } : {};
}

async function getAssets(env) {
  const assetUrl = \`\${env.ASSETS_API}/api/v1/edge/assets/\${env.TENANT_ID}\`;
  const cacheKey = new Request(assetUrl);
  const cache = caches.default;
  const cached = await cache.match(cacheKey);
  if (cached) return cached.json();

  const res = await fetch(assetUrl, { headers: edgeAuthHeaders(env) });
  if (!res.ok) return null;

  const body = await res.text();
  await cache.put(cacheKey, new Response(body, {
    headers: {
      'content-type': 'application/json',
      'Cache-Control': \`max-age=\${ASSET_TTL_SECONDS}\`,
    },
  }));
  return JSON.parse(body);
}

async function getLlmsTxt(env) {
  const llmsUrl = \`\${env.ASSETS_API}/api/v1/edge/llms-txt/\${env.TENANT_ID}\`;
  const cacheKey = new Request(llmsUrl);
  const cache = caches.default;
  const cached = await cache.match(cacheKey);
  if (cached) return cached.text();

  const res = await fetch(llmsUrl, { headers: edgeAuthHeaders(env) });
  if (!res.ok) return null;

  const body = await res.text();
  await cache.put(cacheKey, new Response(body, {
    headers: {
      'content-type': 'text/markdown; charset=utf-8',
      'Cache-Control': \`max-age=\${ASSET_TTL_SECONDS}\`,
    },
  }));
  return body;
}

// AI trafigi beacon'lari (WP eklentisiyle parite): crawl izleme + ziyaret atfi.
// UA/Referer on-filtresi gereksiz volume'u onler; sunucu KESIN siniflandirir.
// Tumu non-blocking (ctx.waitUntil) -> yanit yolunu geciktirmez, hata yutulur.
const AI_BOT_TOKENS = ['gptbot','oai-searchbot','chatgpt-user','claudebot','claude-user','claude-web','anthropic-ai','perplexitybot','perplexity-user','google-extended','applebot-extended','meta-externalagent','facebookbot','bytespider','ccbot','amazonbot','youbot','cohere-ai','diffbot'];
const AI_REFERRER_HOSTS = ['chatgpt.com','chat.openai.com','perplexity.ai','gemini.google.com','claude.ai','copilot.microsoft.com','chat.deepseek.com','chat.mistral.ai','grok.com','you.com','poe.com'];

function refHost(ref) {
  try { const h = new URL(ref).hostname.toLowerCase(); return h.indexOf('www.') === 0 ? h.slice(4) : h; } catch (e) { return ''; }
}

function sendBeacon(env, kind, path, extra) {
  return fetch(env.ASSETS_API + '/api/v1/edge/' + kind + '/' + env.TENANT_ID, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-edge-key': env.EDGE_KEY || '' },
    body: JSON.stringify(Object.assign({ path: path }, extra)),
  }).catch(function () {});
}

function reportAiTraffic(request, env, ctx, url) {
  if (!ctx) return;
  const ua = request.headers.get('user-agent') || '';
  const uaL = ua.toLowerCase();
  if (ua && AI_BOT_TOKENS.some(function (t) { return uaL.indexOf(t) !== -1; })) {
    ctx.waitUntil(sendBeacon(env, 'crawl', url.pathname, { userAgent: ua }));
  }
  const ref = request.headers.get('referer') || '';
  if (ref && request.method === 'GET' && (request.headers.get('accept') || '').indexOf('text/html') !== -1) {
    const rh = refHost(ref);
    if (rh && AI_REFERRER_HOSTS.some(function (h) { return rh === h || rh.endsWith('.' + h); })) {
      ctx.waitUntil(sendBeacon(env, 'visit', url.pathname, { referrer: ref }));
    }
  }
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);

    reportAiTraffic(request, env, ctx, url);

    if (url.pathname === '/llms.txt' || url.pathname === '/.well-known/llms.txt') {
      const markdown = await getLlmsTxt(env);
      if (markdown == null) return new Response('llms.txt not configured', { status: 502 });
      return new Response(markdown, {
        headers: { 'content-type': 'text/markdown; charset=utf-8' },
      });
    }

    const originResponse = await fetch(request);
    const contentType = originResponse.headers.get('content-type') || '';
    if (!contentType.includes('text/html')) return originResponse;

    const assets = await getAssets(env);
    if (!assets || !assets.scriptBlock) return originResponse;

    // SEO meta (title/description/OG) YALNIZ ana sayfada uygulanir: uretilen meta
    // site-duzeyinde TEK oldugundan ic sayfalara basmak yinelenen baslik/aciklama
    // (kotu SEO) yaratir. Ic sayfalar yalniz JSON-LD + llms.txt alir.
    const isHome = url.pathname === '/' || url.pathname === '';
    const meta = isHome && assets.meta ? assets.meta : null;
    const ogBlock = isHome ? (assets.metaBlock || '') : '';
    const escAttr = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    let descFound = false;

    const rewriter = new HTMLRewriter()
      .on('head', {
        element(head) {
          head.append(assets.scriptBlock, { html: true });
          head.append('<link rel="alternate" type="text/markdown" href="/llms.txt" title="llms.txt">', { html: true });
          if (ogBlock) head.append(ogBlock, { html: true });
          head.onEndTag((end) => {
            if (meta && meta.description && !descFound) {
              end.before('<meta name="description" content="' + escAttr(meta.description) + '">', { html: true });
            }
          });
        },
      });

    if (meta && meta.title) {
      rewriter.on('title', { element(el) { el.setInnerContent(meta.title); } });
    }
    if (meta && meta.description) {
      rewriter.on('meta[name="description"]', {
        element(el) { el.setAttribute('content', meta.description); descFound = true; },
      });
    }

    return rewriter.transform(originResponse);
  },
};
`;
}

/* Worker dosyasının ADI TEK YERDE.
   ⚠️⚠️ ÖLÇÜLMÜŞ KUSUR (08-14): indirilen worker `geo-saas-cloudflare-worker-
      <slug>.js` adıyla iniyordu ama `wrangler.toml` `main = "geo-saas-
      cloudflare-worker.js"` diyordu. Yani iki dosyayı da indirip `wrangler
      deploy` diyen kullanıcı "main module not found" alıyordu; kurulum
      talimatının kendisi çalışmıyordu. Slug'ı atmak yerine tek kaynağa
      bağladık: aynı kullanıcı birden çok site kurabiliyor ve iki tenant'ın
      worker'ı aynı klasöre inince biri diğerini ezerdi. */
function cloudflareWorkerDosyaAdi(tenant) {
  return `geo-saas-cloudflare-worker-${fileSlug(tenant.name || tenant.id)}.js`;
}
function wranglerTomlDosyaAdi(tenant) {
  return `wrangler-${fileSlug(tenant.name || tenant.id)}.toml`;
}

function wranglerTomlTemplate(tenant, apiBase) {
  const name = `geo-saas-${fileSlug(tenant.name || tenant.id)}`;
  return `name = "${name}"
main = "${cloudflareWorkerDosyaAdi(tenant)}"
compatibility_date = "2026-06-05"

[vars]
ASSETS_API = "${apiBase}"
TENANT_ID = "${tenant.id}"

# Edge anahtarini secret olarak girin:
# wrangler secret put EDGE_KEY
`;
}

function manualPhpTemplate(tenant, apiBase) {
  return `<?php
/**
 * Okami manuel server-side enjeksiyon ornegi.
 *
 * Bu dosya bir tema include'u veya kendi backend katmaniniz icindir.
 * EDGE_KEY degerini client-side HTML'e acik etmeyin.
 */

$api_base  = '${apiBase}';
$tenant_id = '${tenant.id}';
$edge_key  = getenv('GEO_SAAS_EDGE_KEY') ?: '<panelden-olusturulan-edge-anahtari>';

function geo_saas_edge_get($url, $edge_key) {
    $ch = curl_init($url);
    curl_setopt_array($ch, array(
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_TIMEOUT => 5,
        CURLOPT_HTTPHEADER => array('x-edge-key: ' . $edge_key),
    ));
    $body = curl_exec($ch);
    $code = (int) curl_getinfo($ch, CURLINFO_HTTP_CODE);
    curl_close($ch);
    return $code === 200 ? $body : null;
}

// AI tarayici izleme + AI-kaynakli ziyaret atfi (WP eklentisiyle parite).
// En iyi caba: yalniz AI bot/referrer ile tetiklenir (cogu istek atlar), kisa timeout.
function geo_saas_beacon($url, $edge_key, $payload) {
    $ch = curl_init($url);
    curl_setopt_array($ch, array(
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_TIMEOUT => 2,
        CURLOPT_POST => true,
        CURLOPT_POSTFIELDS => json_encode($payload),
        CURLOPT_HTTPHEADER => array('content-type: application/json', 'x-edge-key: ' . $edge_key),
    ));
    curl_exec($ch);
    curl_close($ch);
}

$geo_ua   = isset($_SERVER['HTTP_USER_AGENT']) ? $_SERVER['HTTP_USER_AGENT'] : '';
$geo_ref  = isset($_SERVER['HTTP_REFERER']) ? $_SERVER['HTTP_REFERER'] : '';
$geo_path = isset($_SERVER['REQUEST_URI']) ? strtok($_SERVER['REQUEST_URI'], '?') : '/';
$geo_bot_tokens = array('gptbot','oai-searchbot','chatgpt-user','claudebot','claude-user','claude-web','anthropic-ai','perplexitybot','perplexity-user','google-extended','applebot-extended','meta-externalagent','facebookbot','bytespider','ccbot','amazonbot','youbot','cohere-ai','diffbot');
$geo_ref_hosts  = array('chatgpt.com','chat.openai.com','perplexity.ai','gemini.google.com','claude.ai','copilot.microsoft.com','chat.deepseek.com','chat.mistral.ai','grok.com','you.com','poe.com');

$geo_ua_l = strtolower($geo_ua);
if ($geo_ua_l !== '') {
    foreach ($geo_bot_tokens as $geo_t) {
        if (strpos($geo_ua_l, $geo_t) !== false) {
            geo_saas_beacon($api_base . '/api/v1/edge/crawl/' . rawurlencode($tenant_id), $edge_key, array('userAgent' => $geo_ua, 'path' => $geo_path));
            break;
        }
    }
}
if ($geo_ref !== '') {
    $geo_rh = strtolower((string) parse_url($geo_ref, PHP_URL_HOST));
    if (strpos($geo_rh, 'www.') === 0) { $geo_rh = substr($geo_rh, 4); }
    foreach ($geo_ref_hosts as $geo_h) {
        if ($geo_rh === $geo_h || substr($geo_rh, -(strlen($geo_h) + 1)) === '.' . $geo_h) {
            geo_saas_beacon($api_base . '/api/v1/edge/visit/' . rawurlencode($tenant_id), $edge_key, array('referrer' => $geo_ref, 'path' => $geo_path));
            break;
        }
    }
}

$assets_json = geo_saas_edge_get($api_base . '/api/v1/edge/assets/' . rawurlencode($tenant_id), $edge_key);
$assets = $assets_json ? json_decode($assets_json, true) : null;

if (is_array($assets) && !empty($assets['scriptBlock'])) {
    echo "\\n<!-- Okami -->\\n";
    echo $assets['scriptBlock'];
    echo "\\n<link rel=\\"alternate\\" type=\\"text/markdown\\" href=\\"/llms.txt\\" title=\\"llms.txt\\">\\n";
    echo "<!-- /Okami -->\\n";
}
`;
}

function manualEndpointsTemplate(tenant, apiBase, latestRawKey) {
  const edgeKey = latestRawKey || '<panelden-olusturulan-edge-anahtari>';
  return [
    'Okami manuel kurulum notlari',
    '',
    `Tenant ID: ${tenant.id}`,
    `API Adresi: ${apiBase}`,
    '',
    'Assets JSON-LD:',
    `curl -H "x-edge-key: ${edgeKey}" ${apiBase}/api/v1/edge/assets/${tenant.id}`,
    '',
    'llms.txt:',
    `curl -H "x-edge-key: ${edgeKey}" ${apiBase}/api/v1/edge/llms-txt/${tenant.id}`,
    '',
    'AI tarayici beacon (server-side; istek UA bir AI botu icerince gonderin):',
    `curl -X POST -H "x-edge-key: ${edgeKey}" -H "content-type: application/json" -d '{"userAgent":"GPTBot","path":"/"}' ${apiBase}/api/v1/edge/crawl/${tenant.id}`,
    '',
    'AI ziyaret atfi beacon (server-side; ziyaretci Referer bir AI motoru olunca):',
    `curl -X POST -H "x-edge-key: ${edgeKey}" -H "content-type: application/json" -d '{"referrer":"https://chatgpt.com/","path":"/"}' ${apiBase}/api/v1/edge/visit/${tenant.id}`,
    '',
    'Not: Edge anahtarini client-side kaynak kodunda yayinlamayin; manuel entegrasyonu (asset enjeksiyonu + beacon) server-side yapin. PHP ornegi bunlari hazir icerir.',
  ].join('\n');
}

function registerInstallDownloads(tab, tenant, latestRawKey) {
  const apiBase = location.origin;
  const slug = fileSlug(tenant.name || tenant.id);
  const items = [];

  if (tab === 'cloudflare') {
    items.push({
      key: `cloudflare-worker-${tenant.id}`,
      label: 'Worker indir (.js)',
      /* ⚠️ Ad `cloudflareWorkerDosyaAdi`dan: `wrangler.toml` içindeki `main`
         alanı da aynı fonksiyondan besleniyor. İkisi ayrı yazıldığı sürece
         `wrangler deploy` "main module not found" veriyordu. */
      filename: cloudflareWorkerDosyaAdi(tenant),
      mime: 'text/javascript;charset=utf-8',
      content: cloudflareWorkerTemplate(),
    });
    items.push({
      key: `cloudflare-wrangler-${tenant.id}`,
      label: 'wrangler.toml indir',
      filename: wranglerTomlDosyaAdi(tenant),
      mime: 'text/plain;charset=utf-8',
      content: wranglerTomlTemplate(tenant, apiBase),
    });
  }

  if (tab === 'manual') {
    items.push({
      key: `manual-php-${tenant.id}`,
      label: 'PHP örneği indir',
      filename: `geo-saas-manual-injection-${slug}.php`,
      mime: 'text/x-php;charset=utf-8',
      content: manualPhpTemplate(tenant, apiBase),
    });
    items.push({
      key: `manual-endpoints-${tenant.id}`,
      label: 'Endpoint notları indir',
      filename: `geo-saas-endpoints-${slug}.txt`,
      mime: 'text/plain;charset=utf-8',
      content: manualEndpointsTemplate(tenant, apiBase, latestRawKey),
    });
  }

  items.forEach((item) => installDownloadPayloads.set(item.key, item));
  return items;
}

function installSnippet(tab, tenant, latestRawKey) {
  const apiBase = location.origin;
  const edgeKey = latestRawKey || '<panelden-olusturulan-edge-anahtari>';
  if (tab === 'cloudflare') {
    /* ⚠️⚠️ SNIPPET TEK BAŞINA ÇALIŞMIYORDU (08-14 ölçümü). Eski hâli dört satırdı
       (`ASSETS_API=…`, `TENANT_ID=…`, `wrangler secret put EDGE_KEY`,
       `wrangler deploy`) ve DEPLOY EDİLECEK ŞEYİ hiç vermiyordu: worker kaynağı
       ve `wrangler.toml` yalnız artık çağrılmayan `installPanel` ekranında
       üretiliyordu. Üstelik ilk iki satır kabuk değişkeni gibi görünüyor ama
       gerçekte `wrangler.toml` içindeki `[vars]` alanları, yani kopyalayıp
       terminale yapıştıran kullanıcı hiçbir şey yapılandırmıyordu.
       Artık iki dosya da kartın altından indiriliyor ve komutlar o dosyaların
       ADLARINI söylüyor.
       ⚠️ `--config` ŞART: dosya adı tenant slug'ı taşıyor (aynı klasöre iki
          sitenin dosyası inebilir), wrangler varsayılan olarak `wrangler.toml`
          arıyor ve bulamıyor. */
    return [
      '# 1) Kartın altındaki iki dosyayı aynı klasöre indirin:',
      `#    ${cloudflareWorkerDosyaAdi(tenant)}`,
      `#    ${wranglerTomlDosyaAdi(tenant)}`,
      '#    (ASSETS_API ve TENANT_ID değerleri .toml içine yazılı geliyor)',
      '',
      '# 2) Edge anahtarını secret olarak girin (panelde üretilen anahtar):',
      `wrangler secret put EDGE_KEY --config ${wranglerTomlDosyaAdi(tenant)}`,
      '',
      '# 3) Yayına alın:',
      `wrangler deploy --config ${wranglerTomlDosyaAdi(tenant)}`,
    ].join('\n');
  }
  if (tab === 'manual') {
    return [
      `curl -H "x-edge-key: ${edgeKey}" ${apiBase}/api/v1/edge/assets/${tenant.id}`,
      `curl -H "x-edge-key: ${edgeKey}" ${apiBase}/api/v1/edge/llms-txt/${tenant.id}`,
    ].join('\n');
  }
  return [
    `API Adresi: ${apiBase}`,
    `Tenant ID: ${tenant.id}`,
    `Edge Anahtarı: ${edgeKey}`,
    'WordPress > Ayarlar > Okami alanlarına girin.',
  ].join('\n');
}

// GÜVENLİK: AI promptuna gerçek edge anahtarını GÖMME — üçüncü taraf bir AI'a
// (Claude/Cursor/ChatGPT) sır sızdırmamak için yer tutucu bırakılır.
const AI_PROMPT_EDGE_KEY_PLACEHOLDER = '<panelden-aldığın-edge-anahtarı>';

// "AI asistanına kurdur" (rakip incelemesinden): kullanıcının Claude/Cursor/ChatGPT'ye
// yapıştırıp injector kurulumunu yaptırabileceği, yönteme özel hazır Türkçe prompt.
function aiSetupPrompt(tab, tenant) {
  const apiBase = location.origin;
  const methodLabel = { wordpress: 'WordPress', cloudflare: 'Cloudflare Worker', manual: 'manuel (server-side)' }[tab] || 'manuel';
  const lines = [
    `Bir Okami "injector" kurulumunu ${methodLabel} yöntemiyle yapmana ihtiyacım var. Aşağıdaki bilgilerle adım adım rehberlik et ve gerektiğinde kod/komut yaz.`,
    '',
    '## Bağlantı bilgileri',
    `- API adresi: ${apiBase}`,
    `- Tenant ID: ${tenant.id}`,
    `- Edge anahtarı: ${AI_PROMPT_EDGE_KEY_PLACEHOLDER}`,
    '  (Bu bir yer tutucudur. Gerçek değeri Okami panelindeki "Edge anahtarları" bölümünden ben gireceğim. Anahtarı ASLA herkese açık HTML/JS içine yazma; yalnızca sunucu tarafında kullan.)',
    '',
    '## Edge API sözleşmesi',
    'İki endpoint var; ikisi de "x-edge-key" HTTP header\'ı ile kimlik doğrular (anahtar yoksa/yanlışsa 401 döner):',
    `- GET ${apiBase}/api/v1/edge/assets/${tenant.id}`,
    '  → JSON döner; "scriptBlock" alanı sayfanın <head>\'ine eklenecek hazır JSON-LD bloğudur.',
    `- GET ${apiBase}/api/v1/edge/llms-txt/${tenant.id}`,
    '  → text/markdown döner; /llms.txt ve /.well-known/llms.txt adreslerinden sunulmalı.',
    'Hızlı doğrulama:',
    `  curl -H "x-edge-key: ${AI_PROMPT_EDGE_KEY_PLACEHOLDER}" ${apiBase}/api/v1/edge/assets/${tenant.id}`,
    '  (geçerli anahtar → 200 + scriptBlock; eksik/yanlış anahtar → 401)',
    '',
  ];

  if (tab === 'wordpress') {
    lines.push(
      '## Yapılacaklar (WordPress)',
      '1. Okami panelindeki "WordPress eklentisini indir (.zip)" ile geo-saas-injector.zip dosyasını indir.',
      '2. WordPress yönetimi > Eklentiler > Yeni Ekle > Eklenti Yükle ile zip\'i kur ve etkinleştir.',
      '3. Ayarlar > Okami sayfasını aç ve şu alanları doldur:',
      `   - API Adresi: ${apiBase}`,
      `   - Tenant ID: ${tenant.id}`,
      `   - Edge Anahtarı: ${AI_PROMPT_EDGE_KEY_PLACEHOLDER}`,
      '   - "Etkin" kutusunu işaretleyip kaydet.',
      '4. "Bağlantı Durumu" yeşile dönmeli. Eklenti <head>\'e JSON-LD ekler ve /llms.txt adresini sunar.',
      '5. Doğrula: sitenin /llms.txt adresini aç (markdown künye görünmeli) ve bir sayfanın kaynak kodunda (Sayfa Kaynağını Görüntüle) "Okami" içeren JSON-LD bloğunu ara.',
      'Not: Eklenti edge anahtarını sunucu tarafında tutar, HTML\'e sızdırmaz.',
    );
  } else if (tab === 'cloudflare') {
    lines.push(
      '## Yapılacaklar (Cloudflare Worker)',
      '1. Okami panelinden "Worker indir (.js)" ve "wrangler.toml indir" dosyalarını al; ikisini aynı klasöre koy.',
      `2. wrangler.toml içinde ASSETS_API=${apiBase} ve TENANT_ID=${tenant.id} dolu olmalı (panelden gelen dosyada hazırdır).`,
      '3. Edge anahtarını secret olarak gir (HTML\'e DEĞİL, secret\'a):',
      '   wrangler secret put EDGE_KEY',
      `   (değer olarak ${AI_PROMPT_EDGE_KEY_PLACEHOLDER} gir)`,
      '4. wrangler deploy',
      '5. Worker\'ı sitenin alan adına route et (Cloudflare panosu > Workers Routes / Triggers).',
      '6. Doğrula: /llms.txt açılmalı; bir HTML sayfanın kaynağında scriptBlock (JSON-LD) ve llms.txt link etiketi görünmeli.',
      'Worker mantığı: origin HTML yanıtına HTMLRewriter ile <head> içine scriptBlock + llms.txt link\'i eklenir; /llms.txt ve /.well-known/llms.txt için edge\'den markdown sunulur; yanıtlar ~300 sn cache\'lenir.',
    );
  } else {
    lines.push(
      '## Yapılacaklar (Manuel / server-side)',
      '1. Backend\'inde (tema include\'u veya kendi katmanın) server-side olarak edge API\'yi çağır:',
      '   - Edge anahtarını ortam değişkeninde tut (ör. GEO_SAAS_EDGE_KEY); kaynak koda veya client-side HTML\'e GÖMME.',
      `   - GET ${apiBase}/api/v1/edge/assets/${tenant.id} (x-edge-key header ile) çağır; dönen JSON\'daki scriptBlock\'u sayfanın <head>\'ine bas.`,
      `   - /llms.txt ve /.well-known/llms.txt istekleri için GET ${apiBase}/api/v1/edge/llms-txt/${tenant.id} çıktısını text/markdown olarak döndür.`,
      '2. Sayfanın <head>\'ine llms.txt link etiketi ekle:',
      '   <link rel="alternate" type="text/markdown" href="/llms.txt" title="llms.txt">',
      '3. Edge yanıtlarını kısa süreli (ör. 300 sn) cache\'le; edge erişilemezse sayfayı BOZMA (scriptBlock yoksa hiçbir şey ekleme; graceful).',
      '4. Doğrula:',
      `   curl -H "x-edge-key: ${AI_PROMPT_EDGE_KEY_PLACEHOLDER}" ${apiBase}/api/v1/edge/assets/${tenant.id}`,
      '   200 + scriptBlock dönmeli; site /llms.txt açılmalı; sayfa kaynağında JSON-LD görünmeli.',
      'GÜVENLİK: Edge anahtarı yalnızca server-side kullanılır; tarayıcıya/HTML\'e asla yazma.',
    );
  }

  lines.push(
    '',
    'Adımları sırayla uygula. Bir adımda hata/karşılık alırsam tam çıktıyı sana ileteceğim; birlikte çözelim.',
  );
  return lines.join('\n');
}

function aiSetupPromptBox(tab, tenant) {
  const prompt = aiSetupPrompt(tab, tenant);
  return `
    <div class="mt-3 rounded-xl border border-violet-400/20 bg-violet-500/[0.06] p-4">
      <div class="flex items-start justify-between gap-3">
        <div class="min-w-0">
          <div class="kicker"><span class="mk"></span>AI asistanına kurdur</div>
          <div class="text-[11px] text-gray-400 mt-1">Bu hazır Türkçe promptu Claude, Cursor veya ChatGPT'ye yapıştırın; kurulumu adım adım sizin için yapsın.</div>
        </div>
        <button type="button" class="btn shrink-0 rounded-lg border border-violet-400/30 bg-violet-500/15 px-3 py-2 text-[11px] text-violet-200 hover:bg-violet-500/25" data-copy-value="${esc(prompt)}">Promptu kopyala</button>
      </div>
      <div class="text-[11px] text-amber-300/90 mt-2">Güvenlik: prompt edge anahtarınızı İÇERMEZ, yer tutucu (<code>${esc(AI_PROMPT_EDGE_KEY_PLACEHOLDER)}</code>) bırakılır. Gerçek anahtarı üçüncü taraf bir AI'a yapıştırmaktan kaçının; tercihen kurulum sırasında siz girin.</div>
      <details class="mt-3">
        <summary class="cursor-pointer text-[11px] text-violet-300 hover:text-violet-200">Promptu önizle</summary>
        <pre class="mt-2 text-[11px] leading-5 whitespace-pre-wrap break-words bg-black/30 rounded-lg p-3 text-gray-300 border border-white/5 max-h-72 overflow-auto">${esc(prompt)}</pre>
      </details>
    </div>`;
}

function installPanel(tab, tenant, latestRawKey) {
  const apiBase = location.origin;
  const snippet = installSnippet(tab, tenant, latestRawKey);
  const downloadItems = registerInstallDownloads(tab, tenant, latestRawKey);
  const tabTitles = {
    wordpress: 'WordPress eklentisi',
    cloudflare: 'Cloudflare Worker',
    manual: 'Manuel API testi',
  };
  const rows = tab === 'manual'
    ? [
        valueRow('Assets endpoint', `${apiBase}/api/v1/edge/assets/${tenant.id}`),
        valueRow('llms.txt endpoint', `${apiBase}/api/v1/edge/llms-txt/${tenant.id}`),
      ].join('')
    : [
        valueRow('API Adresi', apiBase),
        valueRow('Tenant ID', tenant.id),
        valueRow('Edge Anahtarı', latestRawKey || 'Yeni anahtar oluşturun', latestRawKey ? 'text-emerald-200' : 'text-amber-300', Boolean(latestRawKey)),
      ].join('');

  const downloadBlock = tab === 'wordpress'
    ? `<div class="mb-3">
        <button type="button" data-protected-download="/api/v1/edge/injector/wordpress" data-filename="geo-saas-injector.zip" class="btn inline-flex items-center gap-2 bg-cyan-500 hover:bg-cyan-400 text-black font-semibold rounded-lg px-3 py-2 text-xs">⬇ WordPress eklentisini indir (.zip)</button>
        <div class="text-[11px] text-gray-500 mt-2">Eklentiler &gt; Yeni Ekle &gt; Eklenti Yükle ile kurun; sonra Ayarlar &gt; Okami alanlarını aşağıdaki değerlerle doldurup "Kurulum Doğrulama" panelini kontrol edin.</div>
      </div>`
    : downloadItems.length
      ? `<div class="mb-3">
          <div class="flex flex-wrap gap-2">
            ${downloadItems.map((item) => `<button type="button" class="btn inline-flex items-center gap-2 bg-cyan-500 hover:bg-cyan-400 text-black font-semibold rounded-lg px-3 py-2 text-xs" data-install-download="${esc(item.key)}">⬇ ${esc(item.label)}</button>`).join('')}
          </div>
          <div class="text-[11px] text-gray-500 mt-2">${tab === 'cloudflare' ? 'Worker dosyasını ve wrangler.toml dosyasını aynı klasöre koyun; EDGE_KEY değerini Cloudflare secret olarak girin.' : 'Manuel örnek server-side kullanım içindir; edge anahtarını public HTML içinde yayınlamayın.'}</div>
        </div>`
      : '';

  return `
    <div class="bg-black/25 border border-white/5 rounded-xl p-4">
      <div class="flex items-center justify-between gap-3 mb-3">
        <div class="text-sm font-semibold text-white">${esc(tabTitles[tab])}</div>
        <button type="button" class="btn text-[11px] text-cyan-300 hover:text-cyan-200" data-copy-value="${esc(snippet)}">Tümünü kopyala</button>
      </div>
      ${downloadBlock}
      <div class="mb-3">${rows}</div>
      <pre class="text-xs leading-5 whitespace-pre-wrap break-words bg-black/30 rounded-lg p-3 text-gray-300 border border-white/5">${esc(snippet)}</pre>
      ${aiSetupPromptBox(tab, tenant)}
    </div>`;
}

function keyStatus(key) {
  if (key.revokedAt) return { text: 'İptal', cls: 'text-red-300 bg-red-500/10' };
  if (key.lastUsedAt) return { text: 'Aktif', cls: 'text-emerald-300 bg-emerald-500/10' };
  return { text: 'Bekliyor', cls: 'text-cyan-300 bg-cyan-500/10' };
}

function renderEdgeKeys(keys, latestRawKey = '') {
  const raw = latestRawKey ? `
    <div class="mb-4 border border-emerald-400/20 bg-emerald-500/10 rounded-xl p-3">
      <div class="text-xs font-semibold text-emerald-200 mb-2">Yeni anahtar</div>
      <div class="flex items-start gap-2">
        <code class="text-xs text-emerald-100 break-all flex-1">${esc(latestRawKey)}</code>
        <button type="button" class="btn shrink-0 text-[11px] text-emerald-200" data-copy-value="${esc(latestRawKey)}">Kopyala</button>
      </div>
      <div class="text-[11px] text-emerald-200/70 mt-2">Bu değer tekrar gösterilmez.</div>
    </div>` : '';

  const rows = keys.length ? keys.map((key) => {
    const s = keyStatus(key);
    return `<div class="py-3 border-b border-white/5 last:border-0">
      <div class="flex items-start justify-between gap-3">
        <div class="min-w-0">
          <div class="text-sm text-gray-200 truncate">${esc(key.label)}</div>
          <div class="text-[11px] text-gray-500 font-mono truncate">${esc(key.id)}</div>
        </div>
        <span class="text-[11px] rounded px-2 py-0.5 shrink-0 ${s.cls}">${s.text}</span>
      </div>
      <div class="flex items-center justify-between gap-3 mt-2 text-[11px] text-gray-500">
        <span>Oluşturma: ${dateTR(key.createdAt)}</span>
        <span>Son kullanım: ${dateTR(key.lastUsedAt)}</span>
      </div>
      ${key.revokedAt ? `<div class="text-[11px] text-red-300/80 mt-1">İptal: ${dateTR(key.revokedAt)}</div>` : `
        <button type="button" class="btn text-[11px] text-red-300 hover:text-red-200 mt-2" data-revoke-key="${esc(key.id)}">İptal et</button>`}
    </div>`;
  }).join('') : '<div class="text-sm text-gray-500 py-4">Henüz edge anahtarı yok.</div>';

  return `
    <div class="bg-black/25 border border-white/5 rounded-xl p-4">
      <div class="text-sm font-semibold text-white mb-3">Edge anahtarları</div>
      ${raw}
      <form id="edgeKeyForm" class="flex gap-2 mb-3">
        <input name="label" maxlength="120" placeholder="WordPress canlı site" class="flex-1 min-w-0 bg-black/30 border border-white/10 rounded-lg px-3 py-2 text-xs focus:border-cyan-400 outline-none">
        <button class="btn bg-cyan-500 hover:bg-cyan-400 text-black font-semibold px-3 rounded-lg text-xs">Oluştur</button>
      </form>
      <div>${rows}</div>
    </div>`;
}

function setInstallTab(activeTab, tenant, latestRawKey) {
  $('#injectorInstallPanel').innerHTML = installPanel(activeTab, tenant, latestRawKey);
  $('#injectorTabs').querySelectorAll('[data-install-tab]').forEach((btn) => {
    const active = btn.dataset.installTab === activeTab;
    btn.className = `btn install-tab rounded-lg px-3 py-2 text-xs border ${active ? 'bg-cyan-500/15 text-cyan-300 border-cyan-400/20' : 'bg-white/5 text-gray-300 border-white/10'}`;
  });
  bindCopyButtons($('#injectorInstallPanel'));
  bindInstallDownloadButtons($('#injectorInstallPanel'));
}

function wireInjectorSetup(tenant) {
  let activeTab = ['wordpress', 'cloudflare', 'manual'].includes(tenant.installMethod)
    ? tenant.installMethod
    : 'wordpress';
  let latestRawKey = '';
  const keyPanel = $('#edgeKeyPanel');

  const loadKeys = async () => {
    keyPanel.innerHTML = spinner('Edge anahtarları yükleniyor…');
    try {
      const { keys = [] } = await api(`/api/v1/edge/tenants/${tenant.id}/keys`);
      keyPanel.innerHTML = renderEdgeKeys(keys, latestRawKey);
      bindCopyButtons(keyPanel);

      const form = keyPanel.querySelector('#edgeKeyForm');
      if (!form) return;
      form.onsubmit = async (e) => {
        e.preventDefault();
        const label = new FormData(e.target).get('label');
        const btn = e.target.querySelector('button');
        btn.disabled = true;
        try {
          const created = await api(`/api/v1/edge/tenants/${tenant.id}/keys`, { method: 'POST', body: { label } });
          latestRawKey = created.rawKey;
          toast('Edge anahtarı oluşturuldu.', 'ok');
          setInstallTab(activeTab, tenant, latestRawKey);
          await loadKeys();
        } catch (err) {
          toast(err.message, 'error');
          btn.disabled = false;
        }
      };

      keyPanel.querySelectorAll('[data-revoke-key]').forEach((btn) => {
        btn.onclick = async () => {
          if (!confirm('Bu edge anahtarı iptal edilsin mi?')) return;
          btn.disabled = true;
          try {
            await api(`/api/v1/edge/tenants/${tenant.id}/keys/${btn.dataset.revokeKey}`, { method: 'DELETE' });
            toast('Edge anahtarı iptal edildi.', 'ok');
            await loadKeys();
          } catch (err) {
            toast(err.message, 'error');
            btn.disabled = false;
          }
        };
      });
    } catch (err) {
      keyPanel.innerHTML = `<div class="bg-black/25 border border-red-400/20 rounded-xl p-4 text-sm text-red-300">${esc(err.message)}</div>`;
    }
  };

  $('#injectorTabs').querySelectorAll('[data-install-tab]').forEach((btn) => {
    btn.onclick = () => {
      activeTab = btn.dataset.installTab;
      setInstallTab(activeTab, tenant, latestRawKey);
    };
  });

  setInstallTab(activeTab, tenant, latestRawKey);
  loadKeys();
}

// ───────────────────────── Router ─────────────────────────
// PANEL TASARIM RESET (kullanıcı isteği): panel sıfırdan tasarlanacak; tüm giriş-yapılmış panel
// route'ları geçici placeholder'a iner. Login/register/onboarding korunur. Render fonksiyonları
// (renderDashboard/renderTenant/renderBilling vs.) kodda durur ama route'ta bypass edilir
// — yeniden tasarım başlayınca bu fonksiyon + aşağıdaki tek satır kaldırılıp eski dispatch geri açılır.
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
  <!-- ÜST NAVBAR (koyu) — profil EN SAĞDA -->
  <header class="topbar">
    <div class="topbar-inner">
      <button class="hamb" id="hambBtn" aria-label="Menü"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 6h16M4 12h16M4 18h16"/></svg></button>
      <div class="brand"><img class="logo-swap is-light" src="/img/logo-okami.svg" alt="Okami" width="79" height="30"><img class="logo-swap is-dark" src="/img/logo-okami-light.svg" alt="" aria-hidden="true" width="79" height="30"></div>
      <nav class="nav">
        <a href="#" class="active" data-screen="overview">Genel Bakış</a>
        <a href="#" data-screen="visibility">AI Görünürlük</a>
        <a href="#" data-screen="seo">SEO</a>
        <a href="#" data-screen="content">İçerik</a>
        <a href="#" data-screen="competitors">Rakipler</a>
        <a href="#" data-screen="setup">Kurulum</a>
      </nav>
      <!-- ⚠️⚠️ 08-14: TENANT SEÇİCİ HERO'DAN ÜST ÇUBUĞA TAŞINDI.
           Seçici YALNIZ Genel Bakış hero'sunun içindeydi;
           Görünürlük/SEO/İçerik/Rakipler/Kurulum ekranlarında alt başlık
           "· siteniz" diyor ama site DEĞİŞTİRİLEMİYORDU: kullanıcı önce Genel
           Bakış'a dönmek, oradan siteyi seçmek ve tekrar o ekrana gitmek
           zorundaydı. Üst çubuk her ekranda duruyor.
           ⚠️ Kimlikler (#tenantBtn / #tenantDD / #tnPill) DEĞİŞMEDİ:
              wireOverviewData bunları kimlikle buluyor.
           ⚠️ Ikinci bir açılır liste KOPYALANMADI: iki liste iki ayrı durum
              demek ve biri bayatlar.
           UYARI: bu yoruma TERS TIRNAK koyma. -->
      <div class="tenant" id="tenantBtn" tabindex="0" role="button" aria-haspopup="true" aria-expanded="false" aria-label="Aktif siteyi değiştir"><span class="g"></span> <span id="tnPill">—</span> <svg class="cv" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="m6 9 6 6 6-6"/></svg>
        <div class="dd tenant-dd" id="tenantDD">
          <div class="dd-h"><b>Sitelerim</b><span data-screen="portfolio">Tümü →</span></div>
          <div class="tadd"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 5v14M5 12h14"/></svg> Yeni site ekle</div>
        </div>
      </div>
      <div class="top-right">
        <!-- Tema anahtarı. Panelde HİÇ yoktu: tek data-theme-toggle düğmesi eski kabuktaydı
             (<header id="topbar">) ve panel chrome(false) ile onu gizliyor → kullanıcı işletim
             sisteminin temasına mahkûm kalıyordu. Etiket/ikon/tıklama işini var olan
             bindThemeControls + syncThemeControls yürütür; burada yalnız kancalar duruyor. -->
        <button class="iconbtn" data-theme-toggle title="Tema değiştir" aria-label="Tema değiştir"><span data-theme-icon data-theme-icon-svg></span></button>
        <div class="dd-wrap">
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
    </div>
  </header>

  <!-- Mobil drawer -->
  <div class="drawer-bd" id="drawerBd"></div>
  <aside class="drawer" id="drawer">
    <div class="dbrand"><img class="logo-swap is-light" src="/img/logo-okami.svg" alt="Okami" width="79" height="30"><img class="logo-swap is-dark" src="/img/logo-okami-light.svg" alt="" aria-hidden="true" width="79" height="30"></div>
    <a href="#" class="active" data-screen="overview">Genel Bakış</a>
    <a href="#" data-screen="visibility">AI Görünürlük</a>
    <a href="#" data-screen="seo">SEO</a>
    <a href="#" data-screen="content">İçerik</a>
    <a href="#" data-screen="competitors">Rakipler</a>
    <a href="#" data-screen="setup">Kurulum</a>
  </aside>

  <div id="screens">

  <!-- ═══════════ EKRAN: GENEL BAKIŞ ═══════════ -->
  <section class="screen" data-screen="overview">
  <!-- KOYU HERO -->
  <section class="hero">
    <div class="greet">
      <div>
        <h1>Tekrar hoş geldin 👋</h1>
        <div class="sub"><span id="ovSubFull">Son 30 günde <b id="tnGreet">—</b> için AI görünürlük özeti</span><span id="ovSubEmpty" hidden>Henüz veri yok. İlk taramayı başlat, skorun ~2 dakikada hazır</span></div>
        <!-- Tenant seçici artık ÜST ÇUBUKTA (her ekranda görünsün diye); gerekçe orada. -->
      </div>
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
    <div id="ovShareResult" hidden style="margin-top:16px"></div>
  </section>

  <main>
    <div class="cols" id="fullView">
      <!-- SOL KOLON -->
      <div class="col">

        <!-- KPI satırı -->
        <div class="kpis">
          <div class="kpi">
            <div class="top">
              <span class="lbl">Taranan Prompt</span>
              <span class="ic"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/></svg></span>
            </div>
            <!-- 08-14: SAHTE BAŞLANGIÇ DEĞERLERİ MARKUP'TAN ÇIKARILDI.
                 Burada 24 promptluk bir sayaç, yukarı tırmanan bir sparkline ve
                 +6 deltasi vardi; hicbiri veriye bagli degildi. loadKpis()
                 gercek seriyi bastigi icin mutlu yolda gorunmuyorlardi ama
                 sifir siteli kullanicida ve /kpis patladiginda ekranda
                 kaliyorlardi. Kural: sahteyi JS ile gizleme, markup'a yazma.
                 UYARI: bu yoruma TERS TIRNAK koyma, sablon dizesi erken kapanir. -->
            <div class="num"><span class="count" id="kpiPrompt">—</span></div>
            <div class="foot">
              <svg class="spark" viewBox="0 0 96 30" fill="none"><polyline id="spkPrompt" points="0,15 96,15" stroke="var(--accent-line)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>
              <span class="delta up" id="dlPrompt" style="display:none"></span>
            </div>
          </div>
          <div class="kpi">
            <div class="top">
              <span class="lbl">Aylık Atıf</span>
              <span class="ic"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 11.5a8.4 8.4 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.4 8.4 0 0 1-3.8-.9L3 21l1.9-5.7a8.4 8.4 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.4 8.4 0 0 1 3.8-.9h.5a8.5 8.5 0 0 1 8 8z"/></svg></span>
            </div>
            <div class="num"><span class="count" id="kpiAtif">—</span></div>
            <div class="foot">
              <svg class="spark" viewBox="0 0 96 30" fill="none"><polyline id="spkAtif" points="0,15 96,15" stroke="var(--accent-line)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>
              <span class="delta up" id="dlAtif" style="display:none"></span>
            </div>
          </div>
          <div class="kpi">
            <div class="top">
              <span class="lbl">Rakip Açığı</span>
              <span class="ic"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M16 3h5v5"/><path d="M21 3 9 15"/><path d="M21 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h6"/></svg></span>
            </div>
            <div class="num"><span class="count" id="kpiGap">—</span></div>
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
              <!-- ⚠️⚠️ "6 motor" SABIT DEGIL: son taramada motorlarin bir kismi
                   dusmusse (kota, hiz siniri, zaman asimi) bu cumle olculmemis
                   motoru olculmus gibi sayar. Kullanicinin YASADIGI hata sinifi:
                   2026-06-17'de skor %38'den %20'ye dustu sanildi, gercekte
                   OpenAI kotasi bitmisti. motorKapsaminiYaz sunucunun
                   measurement alanina bakip bu metni gerektiginde
                   "2 / 6 motor olculdu"ye cevirir; olcum yoksa sabit metin
                   urunun kendisini anlatir ve dogru kalir.
                   UYARI: bu yoruma TERS TIRNAK koyma. -->
              <div class="card-h" style="margin:0"><div><div class="t">AI Görünürlük Aktivitesi</div><div class="s" id="ovEngKapsam">Haftalık birleşik atıf oranı · 6 motor</div></div></div>
              <div class="chart-figures"><span class="big" id="actBig">—</span><span class="delta up" id="actDelta" hidden></span></div>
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
              <rect id="chartHit" x="40" y="40" width="680" height="190" fill="transparent" style="cursor:crosshair"/>
            </svg>
          </div>
        </div>

        <!-- Önce/Sonra vaka kartı (doğrulanmış lift) -->
        <div class="card">
          <div class="card-h"><div><div class="t">Doğrulanmış Lift</div><div class="s">Son boost · 7 günlük önce/sonra ölçümü</div></div><span class="badge" id="liftBadge"><span class="pt"></span>—</span></div>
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

        <!-- Pazar Payı (SoV) -->
        <div class="card">
          <div class="card-h"><div><div class="t">Pazar Payı (SoV)</div><div class="s">Hedef sorgularda sen vs rakipler</div></div><span class="badge" id="sovGap"><span class="pt"></span>—</span></div>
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

        <!-- Skor halkası (donut) -->
        <div class="card">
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

        <!-- Yapısal sinyal / sonuç durumu -->
        <div class="card">
          <div class="card-h"><div class="t">Yapısal Sinyal</div><span class="badge ok" id="sigBadge"><span class="pt"></span>—</span></div>
          <div style="display:flex; flex-direction:column; gap:11px">
            <div style="display:flex; justify-content:space-between; font-size:13px"><span style="color:var(--sub)">Injector kanalı</span><b id="sigInjector">—</b></div>
            <div style="display:flex; justify-content:space-between; font-size:13px"><span style="color:var(--sub)">Son boost verdict'i</span><span id="sigVerdict" style="color:var(--sub)">—</span></div>
            <button class="btn btn-ink" id="sigResult" data-screen="content" data-sub="boost" style="justify-content:center; margin-top:4px">Boost geçmişini aç</button>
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
        <p>İlk siteni ekle: 6 AI motorunda görünürlüğünü ölçelim. Kurulum 2 dakika, ilk skor birkaç dakika sonra hazır.</p>
        <button class="btn btn-ink" id="emptyStart"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 5v14M5 12h14"/></svg> Siteni ekle</button>
      </div>
    </div>

  </main>
  </section><!-- /ekran: genel bakış -->
  <section class="screen" data-screen="visibility" style="display:none">
    <section class="hero">
      <div class="greet">
        <div>
          <h1>AI Görünürlük</h1>
          <!-- ⚠️ Motor sayisi VE cumlenin tamami motorKapsaminiYaz tarafindan
               yeniden yaziliyor (gerekce Genel Bakis'taki ikizinde). Hic tarama
               yokken "6 motorda gorunurluk" olmayan bir olcumu ilan ediyordu.
               UYARI: bu yoruma TERS TIRNAK koyma. -->
          <div class="sub"><span id="visEngKapsam">6 motorda hedef sorgu görünürlüğü</span> · <b class="tn-name">siteniz</b></div>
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
        <div class="card-h"><div class="t">Sinyaller</div><span class="tiny" style="color:var(--sub)">tenant profili</span></div>
        <div id="visSignals"></div>
      </div>
      <div class="card">
        <div class="card-h"><div><div class="t">Rakipler</div><div class="s">Hedef sorgularda kiminle yarışıyorsun</div></div><span class="seeall" data-screen="competitors">Tümü →</span></div>
        <div class="sov" id="visMotorSov"></div>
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
            <div class="note2" style="margin-top:0">Kart bilgileri güvenli <b>Iyzico</b> ödeme sayfasında alınır; burada saklanmaz. "Aboneliği Onayla" sizi Iyzico'ya yönlendirir.</div>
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
              <div class="srow">KDV %20<b id="sumKdv">—</b></div>
              <div class="stotal">Toplam<span id="sumTotal">—</span></div>
              <!-- Indirimli pakette "3 ay boyunca X, sonra Y" notu buraya
                   yaziliyor; indirim yoksa gizli kaliyor. -->
              <p class="oz-not" id="sumNote" style="margin:8px 0 0" hidden></p>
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
        <div class="kpi"><div class="top"><span class="lbl">Doğrulanmış Lift</span><span class="ic"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M9 12l2 2 4-4"/><circle cx="12" cy="12" r="9"/></svg></span></div><div class="num">—</div><div class="foot"><span class="tiny" style="color:var(--sub)">doğrulanmış boost</span></div></div>
        <div class="kpi"><div class="top"><span class="lbl">Açık Uyarı</span><span class="ic" style="background:var(--warn-soft); color:var(--warn)"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h16.9a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/><path d="M12 9v4M12 17h.01"/></svg></span></div><div class="num">—</div><div class="foot"><span class="tiny" style="color:var(--sub)">anomali kaydı</span></div></div>
      </div>
      <div class="card">
        <div class="card-h"><div><div class="t">Tüm Siteler</div><div class="s">Skora göre sıralı · uyarısı olanlar öncelikli</div></div></div>
        <div class="tblwrap"><table>
          <thead><tr><th>Site</th><th>Görünürlük</th><th>30g</th><th>Uyarı</th><th>Son tarama</th><th>Deploy</th><th></th></tr></thead>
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
        <div class="card-h"><div><div class="t">Pazar Payı (SoV)</div><div class="s">Tüm hedef sorgular ortalaması</div></div><span class="badge no" id="compGap"><span class="pt"></span>—</span></div>
        <div class="sov" id="compSov"></div>
      </div>
      <div class="card">
        <div class="card-h"><div><div class="t">Seni Geçtiği Promptlar</div><div class="s">Önceliklendir: en çok kayıp burada</div></div></div>
        <!-- ⚠️⚠️ 08-14: BASLIKLAR VERIYLE UYUSMUYORDU. Sutunlar
             "Prompt | Rakip | Motor | Senin poz. | Onun poz." diyordu ama
             bindCompetitors su hucreleri basiyor: sorgu, rakip adi,
             "3x alinti", "%12", "onde". Yani "Motor" sutununda ALINTI SAYISI,
             "Senin poz." sutununda YUZDE vardi ve "Onun poz." sutunu bir
             pozisyon degil sabit bir kelime. Basliklar veriye hizalandi;
             hucreler zaten dogru olcumu tasiyordu.
             UYARI: bu yoruma TERS TIRNAK koyma. -->
        <div class="tblwrap"><table>
          <thead><tr><th>Prompt</th><th>Rakip</th><th>Rakibin alıntısı</th><th>Senin görünürlüğün</th><th>Durum</th></tr></thead>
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
        <button class="subnav-item active" data-sub="teknik"><span class="sni"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 3v18h18"/><path d="m7 14 4-4 3 3 5-6"/></svg></span>Teknik &amp; Sıralama</button>
        <button class="subnav-item" data-sub="otorite"><span class="sni"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg></span>Otorite &amp; Erişim</button>
      </aside>
      <div class="vis-content">
       <div class="vis-sub" data-sub="teknik">
      <!-- ⚠️⚠️ 08-14: BU KART STATIKTI VE BAGLIYKEN BILE "bagla" DIYORDU.
           bindSeo bes uc cekiyor ama GSC durumunu HIC cekmiyordu; oysa uclar
           hazir (GET /gsc/:id/status, POST /gsc/:id/sync, DELETE /gsc/:id).
           Sonuc: baglantiyi kuran kullanici ayni dugmeyi gormeye devam ediyor,
           senkronu tetikleyemiyor ve baglantiyi kesemiyordu.
           Kart govdesi artik bindSeo tarafindan yaziliyor.
           UYARI: bu yoruma TERS TIRNAK koyma. -->
      <div class="card" id="seoGscCard">
        <div class="card-h"><div><div class="t">Google Search Console</div><div class="s">index + sorgu/sayfa performansı</div></div><span class="badge no" id="gscBadge"><span class="pt"></span>—</span></div>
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
      <div class="card">
        <div class="card-h"><div><div class="t">SERP Sıralaması · Google</div><div class="s">Takip edilen anahtar kelimeler</div></div></div>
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
        <button class="subnav-item" data-sub="boost"><span class="sni"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M13 2 3 14h7l-1 8 10-12h-7z"/></svg></span>Boost</button>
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
        <div class="tblwrap"><table>
          <thead><tr><th>Başlık</th><th>Durum</th><th>Hedef sorgu</th><th class="right-num">Tarih</th><th></th></tr></thead>
          <tbody id="contentDrafts">
            <!-- 08-14: uc uydurma taslak satiri kaldirildi; bindContent
                 ins.contentDrafts ile dolduruyor, bos ise nasil uretilecegini
                 soyluyor. -->
            <tr><td colspan="5" style="color:var(--sub);padding:12px 2px">Yükleniyor…</td></tr>
          </tbody>
        </table></div>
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
        <!-- 08-14: rozet notr basliyor. Burada sabit "Injector aktif" yaziyordu;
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
          <div class="chan-card"><span class="ci"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M17.5 19a4.5 4.5 0 1 0 0-9h-1.3A7 7 0 1 0 4 16.9"/></svg></span><div class="cn">Cloudflare Worker</div><div class="cd">Edge'de enjeksiyon · CMS bağımsız</div></div>
          <div class="chan-card"><span class="ci"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="m18 16 4-4-4-4M6 8l-4 4 4 4M14.5 4l-5 16"/></svg></span><div class="cn">Edge API</div><div class="cd">Kendi sunucundan çek · tam kontrol</div></div>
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
        <div class="note2" id="setupWpNot">Kurduktan sonra eklentiye aşağıdaki Tenant ID ile bir Edge anahtarını gir. İndirme, yapısal sinyal dağıtımı (injector) içeren paketlerde açık.</div>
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
        <div class="note2 setup-vnote" style="margin-top:0">Injector kurulduktan sonra JSON-LD/llms.txt canlı doğrulaması ve AI-crawl kayıtları burada görünür. Güncel ölçüm: Genel Bakış.</div>
      </div>
    </div>
  </section><!-- /ekran: kurulum -->

  <!-- ═══════════ EKRAN: ÖNCELİKLİ AKSİYONLAR ═══════════ -->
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
          <div style="display:flex; align-items:center; justify-content:space-between; gap:10px; margin-top:6px; padding-top:16px; border-top:1px solid var(--hair)">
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
          <div class="switch-row"><div><div class="sw-t">Boost doğrulandı</div><div class="sw-d">Önce/sonra sonucu hazır olunca</div></div><button class="switch on" data-switch aria-label="Aç/kapa"></button></div>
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
          <div class="gstep"><span class="gn">1</span><div><div class="gt">Teşhis</div><div class="gd">6 AI motorunda hedef sorgularda görünürlüğünü ölç, rakip açığını gör.</div></div></div>
          <div class="gstep"><span class="gn">2</span><div><div class="gt">Düzelt</div><div class="gd">Eksik yapısal sinyalleri (schema, llms.txt, sameAs) ve içerik boşluklarını belirle.</div></div></div>
          <div class="gstep"><span class="gn">3</span><div><div class="gt">Deploy</div><div class="gd">Düzeltmeleri sitende sunucu-tarafı yayınla: WordPress eklentisi ya da kod snippet'i.</div></div></div>
          <div class="gstep"><span class="gn">4</span><div><div class="gt">Doğrula</div><div class="gd">Before/after taramayla gerçek lift'i doğrula: şişirilmiş değil, VERIFIED skor.</div></div></div>
          <div class="gstep"><span class="gn">5</span><div><div class="gt">Kazan</div><div class="gd">Daha fazla AI alıntısı → daha fazla nitelikli trafik ve müşteri.</div></div></div>
        </div>
      </div>

      <div class="card">
        <div class="card-h"><div><div class="t">Temel Kavramlar</div><div class="s">GEO sözlüğü: panelde geçen terimler</div></div></div>
        <dl style="margin:0">
          <div class="gdef"><dt>GEO</dt><dd>Generative Engine Optimization: AI motorlarının cevaplarında alıntılanmak için optimizasyon. SEO sıralama içindir; GEO alıntı içindir.</dd></div>
          <div class="gdef"><dt>Atıf (citation)</dt><dd>Bir AI motorunun cevabında markanı/sayfanı kaynak göstermesi. Asıl ölçtüğümüz şey budur.</dd></div>
          <div class="gdef"><dt>Görünürlük Skoru</dt><dd>6 motorda hedef sorgularında alıntılanma oranından türetilen 0–100 puan.</dd></div>
          <div class="gdef"><dt>SoV</dt><dd>Share of Voice: rakiplerle kıyasla toplam alıntı içindeki payın.</dd></div>
          <div class="gdef"><dt>Rakip Açığı</dt><dd>Rakibin alıntılandığı ama senin görünmediğin sorgu sayısı (negatif = geridesin).</dd></div>
          <div class="gdef"><dt>Yapısal Sinyal</dt><dd>AI'ın seni anlamasını sağlayan makine-okunur veri: JSON-LD schema, llms.txt, sameAs.</dd></div>
          <div class="gdef"><dt>llms.txt</dt><dd>Sitenin kökünde, AI motorlarına işini özetleyen standart metin dosyası.</dd></div>
          <div class="gdef"><dt>sameAs / Entity</dt><dd>Markanı dış kaynaklara (LinkedIn, Wikidata…) bağlayan kimlik-doğrulama bağlantıları.</dd></div>
          <div class="gdef"><dt>Boost</dt><dd>Bir düzeltme paketinin üretilip yayınlanması; öncesi/sonrası kaydedilir, geri alınabilir.</dd></div>
          <div class="gdef"><dt>Before/After</dt><dd>Aynı sorgu setiyle önce/sonra ölçüp gerçek lift'i izole etme; sonuç VERIFIED rozeti alır.</dd></div>
        </dl>
      </div>

       </div>
       <div class="vis-sub" data-sub="konular" hidden>
      <div class="card">
        <div class="card-h"><div class="t">Konular</div></div>
        <div class="guide-grid">
          <button type="button" class="gtopic" data-screen="setup"><span class="gi"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M5 3l14 9-14 9V3z"/></svg></span><div class="gtt">Başlarken</div><div class="gtd">Hesap kurulumu, ilk tarama ve tenant ekleme.</div></button>
          <button type="button" class="gtopic" data-screen="visibility"><span class="gi"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7z"/><circle cx="12" cy="12" r="3"/></svg></span><div class="gtt">AI Görünürlük</div><div class="gtd">Skor, motor performansı, atıf ve kaybedilen sorgular.</div></button>
          <button type="button" class="gtopic" data-screen="setup"><span class="gi"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="m8 6-6 6 6 6M16 6l6 6-6 6"/></svg></span><div class="gtt">Yapısal Sinyaller</div><div class="gtd">JSON-LD schema, llms.txt ve meta etiketleri.</div></button>
          <button type="button" class="gtopic" data-screen="setup"><span class="gi"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M16 16l-4-4-4 4M12 12v9"/><path d="M20 16.6A5 5 0 0 0 18 7h-1.3A8 8 0 1 0 4 15.3"/></svg></span><div class="gtt">Deploy &amp; Eklenti</div><div class="gtd">WordPress eklentisi, kod snippet'i ve doğrulama.</div></button>
          <button type="button" class="gtopic" data-screen="content" data-sub="boost"><span class="gi"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 3v18h18"/><path d="m7 14 4-4 3 3 5-6"/></svg></span><div class="gtt">Before/After Sonucu</div><div class="gtd">Boost, holdout ve VERIFIED lift ölçümü.</div></button>
          <button type="button" class="gtopic" data-screen="seo" data-sub="otorite"><span class="gi"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="7"/><path d="m21 21-4.3-4.3"/></svg></span><div class="gtt">SEO &amp; Entity</div><div class="gtd">Teknik sağlık, sameAs, otorite dizinleri.</div></button>
          <button type="button" class="gtopic" data-screen="competitors"><span class="gi"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/></svg></span><div class="gtt">Rakip Analizi</div><div class="gtd">Rakip açığı, SoV ve kıyaslama.</div></button>
          <button type="button" class="gtopic" data-screen="billing"><span class="gi"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 10h18"/></svg></span><div class="gtt">Faturalandırma</div><div class="gtd">Plan, kota ve fatura yönetimi.</div></button>
        </div>
      </div>

       </div>
       <div class="vis-sub" data-sub="adimlar" hidden>
      <div class="card">
        <div class="card-h"><div><div class="t">Adım Adım: İlk Skordan İlk Sonuca</div><div class="s">~1 hafta içinde ilk VERIFIED lift</div></div></div>
        <div class="ghd">1 · Hesabını ve siteni bağla</div>
        <p class="gp">Onboarding'de web siteni gir: sektör/konum otomatik algılanır, doğru schema tipi (LocalBusiness vb.) seçilir. <b>Hedef sorgularını</b> ve 1–2 rakibini ekle.</p>
        <div class="ghd">2 · İlk taramayı çalıştır</div>
        <p class="gp">6 motorda hedef sorgularında alıntılanıp alıntılanmadığın taranır; ~2 dakikada ilk görünürlük skorun ve rakip açığın hazır olur.</p>
        <div class="gtip"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><path d="M12 16v-4M12 8h.01"/></svg>İlk skorun düşükse panik yok, bu <b>başlangıç çizgisi</b>. Asıl önemli olan deploy sonrası lift.</div>
        <div class="ghd">3 · Eksikleri gör (Diagnose)</div>
        <p class="gp">AI Görünürlük → <b>Kaybedilenler</b> ve <b>Kaynaklar</b>'da neden alıntılanmadığını; SEO → <b>Otorite &amp; Erişim</b>'de yapısal/entity eksiklerini incele.</p>
        <div class="ghd">4 · Düzelt &amp; Deploy</div>
        <p class="gp">Kurulum'dan schema/llms.txt/meta sinyallerini üret, WordPress eklentisi ya da snippet ile <b>sunucu-tarafı yayınla</b>. Onaylamadan hiçbir şey canlıya gitmez.</p>
        <div class="ghd">5 · Doğrula (Prove → Earn)</div>
        <p class="gp">İçerik → <b>Boost Geçmişi</b>'nden öncesi/sonrası taramayı doğrula. Lift yalnızca gerçekse <b>VERIFIED</b> rozeti alır; sonra daha fazla alıntı = daha fazla trafik.</p>
        <div class="gtip warn"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/><path d="M12 9v4M12 17h.01"/></svg>Skor "düştü" gibi görünürse önce <b>motor seti</b> aynı mı ve <b>kota</b> bitmiş mi bak; çoğu sahte düşüş kotadandır.</div>
      </div>

       </div>
       <div class="vis-sub" data-sub="sss" hidden>
      <div class="card">
        <div class="card-h"><div class="t">Sık Sorulan Sorular</div></div>
        <details class="faq"><summary>GEO nedir, SEO'dan farkı ne? <span class="fqx">+</span></summary><div class="fqa">SEO Google'da sıralama için; GEO (Generative Engine Optimization) ChatGPT/Gemini/Perplexity gibi AI motorlarının cevaplarında <b>alıntılanmak</b> için. GEO yapısal sinyal + otorite + dürüst ölçüm gerektirir.</div></details>
        <details class="faq"><summary>Kaç AI motorunda ölçüyorsunuz? <span class="fqx">+</span></summary><div class="fqa">6 motor: Gemini, OpenAI (ChatGPT), Perplexity, Claude, Grok, Copilot. Her birinde hedef sorgularında alıntılanıp alıntılanmadığını tarar.</div></details>
        <details class="faq"><summary>Skorum neden düştü? <span class="fqx">+</span></summary><div class="fqa">Önce <b>motor seti</b> değişti mi ve <b>kota</b> bitti mi bak; bir motorun kotası biterse o motor sayılmaz ve skor sahte düşebilir. Gerçek düşüş ise kaybedilen sorgular ve rakip içeriğinde görünür.</div></details>
        <details class="faq"><summary>Deploy sitemi otomatik mi değiştirir? <span class="fqx">+</span></summary><div class="fqa">Hayır. Taslaklar ve sinyaller <b>panel onayın olmadan</b> yayınlanmaz; sen onayladıktan sonra WordPress eklentisi/snippet ile uygulanır. Her zaman önceki sürüme dönebilirsin.</div></details>
        <details class="faq"><summary>Before/after ölçümü nasıl çalışır? <span class="fqx">+</span></summary><div class="fqa">Bir Boost öncesi ve sonrası aynı sorgu setiyle tarama yapılır; lift yalnızca <b>doğrulanan</b> fark olarak (VERIFIED) gösterilir; vanity metrik yok.</div></details>
        <details class="faq"><summary>Hangi siteler/CMS destekleniyor? <span class="fqx">+</span></summary><div class="fqa">WordPress için tek-tık eklenti var; diğer sistemlerde (özel/headless) küçük bir kod snippet'i ya da edge/DNS ile sunucu-tarafı enjeksiyon yapılır.</div></details>
        <details class="faq"><summary>Tarama kotası nasıl işliyor? <span class="fqx">+</span></summary><div class="fqa">Her plan aylık tarama hakkı içerir (ör. 200). Bir tarama = tüm hedef sorgular × motorlar. Kota bitince yeni tarama yapılmaz; bir motorun kotası biterse o motor o turda sayılmaz (skoru sahte düşürmemek için).</div></details>
        <!-- ⚠️ 08-14: "AGENCY planında çok-tenant" DENİYORDU ama panelden AGENCY
             SATIN ALINAMIYOR: self-servis üç paketin üçü de PRO kademesi veriyor
             (config/plans.js), Ajans Ortaklığı teklif usulü. Var olmayan bir
             planı satmayan bir cümleyle değiştirildi; sayılar kademe
             limitlerinden (FREE 1 / PRO 3). -->
        <details class="faq"><summary>Birden fazla site ekleyebilir miyim? <span class="fqx">+</span></summary><div class="fqa">Ücretsiz kademede 1 site, ücretli paketlerde 3 site izleyebilirsin. Üstteki site seçicisinden geçiş yap; her sitenin skoru, rakipleri ve raporları ayrı tutulur. Daha fazlası için Ajans Ortaklığı var, o paket teklif usulü.</div></details>
        <details class="faq"><summary>Verilerim güvende mi (KVKK)? <span class="fqx">+</span></summary><div class="fqa">Veriler şifreli saklanır; hesabını sildiğinde tüm tenant verisi, taramalar ve raporlar kalıcı olarak silinir (geri alınamaz, 15 sn geri-alma süresiyle).</div></details>
      </div>

       </div>
       <div class="vis-sub" data-sub="ipuclari" hidden>
      <div class="card">
        <div class="card-h"><div class="t">İpuçları &amp; En İyi Pratikler</div></div>
        <div class="gtip"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><path d="M12 16v-4M12 8h.01"/></svg>Hedef sorgularını <b>marka-nötr</b> yaz ("en iyi yapı market İstanbul"), sadece marka adınla değil; gerçek müşteri böyle sorar.</div>
        <p class="gp">• <b>Önce yüksek-niyet sorgular:</b> "fiyat / öneri / en iyi" içerenler satışa yakın; onlara öncelik ver.</p>
        <p class="gp">• <b>Wikidata + LinkedIn:</b> entity otoritesinin en hızlı kazanımı; sameAs ile bağla.</p>
        <p class="gp">• <b>llms.txt'i güncel tut:</b> her Boost sonrası cache temizle; eski sürüm eşleşmezse uyarı çıkar.</p>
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
    <div class="foot-grid">
      <div class="foot-brand">
        <div class="brand"><img class="logo-swap is-light" src="/img/logo-okami.svg" alt="Okami" width="79" height="30"><img class="logo-swap is-dark" src="/img/logo-okami-light.svg" alt="" aria-hidden="true" width="79" height="30"></div>
        <!-- 08-12: footer tanitim metni ve "DIAGNOSE -> FIX -> DEPLOY -> SEE
             THE GROWTH" seridi kullanici istegiyle kaldirildi. Panel oturum
             acmis musterinin calisma alani; orada urunun satis cumlesini
             tekrarlamanin isi yok. Geri eklemek istersen once neden gerektigini
             yaz. -->
      </div>
      <div class="foot-col"><h4>Ürün</h4><a data-screen="overview">Genel Bakış</a><a data-screen="visibility">AI Görünürlük</a><a data-screen="seo">SEO</a><a data-screen="content">İçerik</a><a data-screen="competitors">Rakipler</a><a data-screen="setup">Kurulum</a></div>
      <div class="foot-col"><h4>Hesap</h4><a data-screen="portfolio">Portföy</a><a data-screen="billing">Faturalandırma</a><a data-screen="actions">Aksiyonlar</a><a data-screen="profile">Profil</a><a data-screen="settings">Ayarlar</a><a href="#" data-screen="rehber">Rehber</a></div>
      <!-- ⚠️⚠️ 08-14: 19 ÖLÜ BAĞLANTI KALDIRILDI/GERÇEK ADRESE BAĞLANDI.
           Hepsi href="#" idi ve panelin global tıklama yakalayıcısı onu
           /dashboard# diye çözüp preventDefault + navigate('/dashboard')
           yapıyordu: kullanıcı hangi ekranda olursa olsun Genel Bakış'a
           düşüyor ve bütün API çağrıları baştan koşuyordu.
           ⚠️ KARŞILIĞI OLMAYANLAR SİLİNDİ (Dokümanlar, API, Blog, Hakkımızda,
              Ekip, Kariyer, Ajanslar, KOBİ, E-ticaret, Kurumsal, Twitter,
              LinkedIn, GitHub, YouTube): var olmayan sayfaya bağlantı,
              çalışmayan bağlantıdan iyi değil.
           ⚠️ Yasal metinler Next tarafında YAYINDA (ölçüldü: 200) ve panelden
              erişilebilir olmak zorunda. Bunlar SPA rotası DEĞİL, tam sayfa
              gezinme.
           ⚠️⚠️ BURADAKİ ESKİ İDDİA YANLIŞTI (08-14 denetim bulgusu): yorum
              "isAppRoutePath onları tanımıyor" diyordu ama APP_ROUTE_PATTERN
              sozlesme ve rehber'i İÇERİYORDU, yani yakalayıcı /sozlesme
              tıklamasını yutup Express'teki eski metni basıyordu. Desen
              düzeltildi (gerekçe tanımının başında); artık gerçekten tam sayfa
              gezinme oluyor ve Next sürümü açılıyor.
           UYARI: bu yoruma TERS TIRNAK koyma. -->
      <div class="foot-col"><h4>Kaynaklar</h4><a href="#" data-screen="rehber">Rehber</a><a href="/llms.txt">llms.txt</a><a href="/sss">Sık sorulanlar</a></div>
      <div class="foot-col"><h4>Şirket</h4><a href="/#iletisim">İletişim</a><a href="mailto:info@okamihub.com">info@okamihub.com</a></div>
    </div>
    <div class="foot-legal">
      <div style="display:flex; align-items:center; gap:14px; flex-wrap:wrap">
        <span>© 2026 Okami</span>
      </div>
      <div class="foot-legal-links"><a href="/kvkk">KVKK</a><a href="/gizlilik">Gizlilik</a><a href="/sozlesme">Şartlar</a><a href="/cerezler">Çerezler</a><a href="/iade">İptal ve iade</a></div>
    </div>
  </footer>
</div>`;
  wireOverview();
  wireOverviewData();
}
// Deep-link hedef ekranı: route() bir panel URL'ine (/profil, /billing…) geldiğinde set edilir,
// wireOverview render sonrası bu ekrana geçer (null = varsayılan overview).
let pendingPanelScreen = null;
// Dropdown'dan seçilen aktif tenant (null = ilk skorlu tenant). wireOverviewData buna göre primary seçer.
let selectedTenantId = null;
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
     UYARI: İkinci cümlede EKRAN ADRESİ VERİLMİYOR: rakip SEO kıyasını çizen tek
        yüzey (competitorSeoPanelHtml) route()tan çağrılmayan eski tenant
        ekranında; yeni SEO ekranı beş ucu çekiyor ve competitor-seo onlarda
        yok. Olmayan bir ekrana yol göstermek ölü düğmeden farksız olurdu. */
  const aiOlcum = panelOzellikAcik('rakipAiOlcumu');
  const nobet = rakipSkoruTazeleniyorMu();
  const parcalar = [];
  if (typeof hak === 'number' && hak > 0) parcalar.push('Bu pakette site başına ' + hak + ' rakip takip edilebiliyor.');
  else if (hak === 0) parcalar.push('Bu pakette rakip takibi yok.');
  if (kesif === false) parcalar.push('Rakipleri senin yerine bulmamız ücretli paketlerde; adreslerini kurulumda kendin yazıyorsun.');
  if (aiOlcum === false) parcalar.push('Rakiplerin AI skoru bu pakette ölçülmüyor; listede takip ediliyorlar, atıf skorları üretilmiyor.');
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
  const kp = r.querySelector('#kpiPrompt'); if (kp) kp.textContent = (k && typeof k.queryCount==='number') ? String(k.queryCount) : '—';
  const ka = r.querySelector('#kpiAtif'); if (ka) ka.textContent = (k && typeof k.citedQueryCount==='number') ? String(k.citedQueryCount) : '—';
  const kg = r.querySelector('#kpiGap');
  /* ⚠️ #kpiGap KİMLİĞİ KORUNUYOR: eskiden `.num` kabının innerHTML'i kimliksiz
     bir span ile eziliyordu, yani ikinci çağrı (Haftalık/Aylık geçişi) öğeyi
     bulamıyor ve KPI ilk değerinde donuyordu. */
  if (kg) kg.textContent = (k && typeof k.gap==='number') ? ((k.gap<0?'−':'+')+Math.abs(k.gap)) : '—';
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
  try {
    const r = await api('/api/dashboard/notifications');
    list = (r && r.notifications) || [];
    if (r && typeof r.unread === 'number') okunmamis = r.unread;
    dahaVar = Boolean(r && r.hasMore);
  } catch {}
  const sayi = okunmamis === null ? list.length : okunmamis;
  const dot = document.querySelector('#bellBtn .dot'); if(dot) dot.style.display = sayi > 0 ? '' : 'none';
  /* Nokta 7px, içine rakam sığmıyor; sayı ekran okuyucuya ve ipucuna yazılıyor.
     Görsel sayı istenirse rozetin boyutu da değişmeli, o ayrı bir tasarım işi. */
  const bell = document.getElementById('bellBtn');
  if (bell){
    const etiket = sayi > 0 ? ('Bildirimler · ' + sayi + ' okunmamış') : 'Bildirimler · okunmamış yok';
    bell.setAttribute('title', etiket);
    bell.setAttribute('aria-label', etiket);
  }
  const head = dd.querySelector('.dd-h');
  const rows = list.length
    ? list.map(function(n){ const c = n.tone==='neg'?'var(--neg)':n.tone==='warn'?'var(--warn)':n.tone==='pos'?'var(--pos)':'var(--accent)'; return '<div class="notif"><span class="nd" style="background:'+c+'"></span><div class="nx"><b>'+esc(n.title||'Uyarı')+'</b><span>'+esc([n.tenant, n.at?dateTR(n.at):''].filter(Boolean).join(' · '))+'</span></div></div>'; }).join('')
    : '<div class="notif"><div class="nx"><span style="color:var(--sub)">Yeni bildirim yok.</span></div></div>';
  const kalan = dahaVar && okunmamis !== null ? Math.max(0, okunmamis - list.length) : 0;
  const dahaSatiri = kalan > 0
    ? '<div class="notif"><div class="nx"><span style="color:var(--sub)">' + kalan + ' uyarı daha var; en yenileri listeleniyor.</span></div></div>'
    : '';
  dd.innerHTML = (head?head.outerHTML:'') + rows + dahaSatiri;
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
function wireOverview(){
  const pb=document.getElementById('profileBtn'), pm=document.getElementById('pmenu');
  // ADMIN: #screens'e admin ekranı + profil menüsüne "Yönetim" linki (yalnız ADMIN, idempotent).
  if (store.role === 'ADMIN'){
    const _scr = view().querySelector('#screens');
    if (_scr && !_scr.querySelector('[data-screen="admin"]')) _scr.insertAdjacentHTML('beforeend', adminScreenHtml());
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
      const acik = !pm.classList.contains('open');
      pm.classList.toggle('open', acik);
      pb.setAttribute('aria-expanded', acik?'true':'false');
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
      document.addEventListener('click',()=>{
        const m = document.getElementById('pmenu'); if (m) m.classList.remove('open');
        const b = document.getElementById('profileBtn'); if (b) b.setAttribute('aria-expanded','false');
      });
    }
  }
  const bell=document.getElementById('bellBtn'), nDD=document.getElementById('notifDD');
  if(bell&&nDD){ bell.setAttribute('aria-haspopup','true'); bell.setAttribute('aria-expanded','false'); bell.addEventListener('click',function(e){ e.stopPropagation(); nDD.classList.toggle('open'); bell.setAttribute('aria-expanded', nDD.classList.contains('open')?'true':'false'); var pmx=document.getElementById('pmenu'); if(pmx) pmx.classList.remove('open'); }); document.addEventListener('click',function(){ nDD.classList.remove('open'); bell.setAttribute('aria-expanded','false'); }); }
  // Tema anahtarı: panel markup'ı ÇALIŞMA ANINDA basıldığı için açılıştaki global
  // bindThemeControls() (dosya sonu) bu düğmeyi göremez — panel render edilince tekrar bağla.
  // İçeride dataset.themeBound koruması var, tekrar çağırmak zararsız.
  bindThemeControls(view());
  const lo=document.getElementById('logoutLink');
  if(lo) lo.addEventListener('click',e=>{ e.preventDefault(); document.getElementById('logoutBtn')?.click(); });
  // Mobil hamburger → drawer aç/kapa (delegation drawer'ı kapatır; açan tek yol burası)
  const hb=document.getElementById('hambBtn'), drw=document.getElementById('drawer'), drwBd=document.getElementById('drawerBd');
  if(hb&&drw&&!hb.dataset.wired){ hb.dataset.wired='1'; hb.setAttribute('aria-expanded','false'); hb.setAttribute('aria-controls','drawer'); hb.addEventListener('click',function(e){ e.stopPropagation(); const open=!drw.classList.contains('open'); drw.classList.toggle('open',open); hb.setAttribute('aria-expanded', open?'true':'false'); if(drwBd) drwBd.style.display=open?'block':'none'; }); }
  if(drwBd&&drw&&!drwBd.dataset.wired){ drwBd.dataset.wired='1'; drwBd.addEventListener('click',function(){ drw.classList.remove('open'); if(hb) hb.setAttribute('aria-expanded','false'); drwBd.style.display='none'; }); }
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
    const d=document.getElementById('drawer'); if(d) d.classList.remove('open');
    const db=document.getElementById('drawerBd'); if(db) db.style.display='none';
    const h=document.getElementById('hambBtn'); if(h) h.setAttribute('aria-expanded','false');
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
   *      · "Boost geçmişini aç"   → İçerik/Boost yerine İçerik/Fırsatlar
   *      · "Vaka raporu →"        → aynı yere
   *      · "Before/After Sonucu"  → aynı yere
   *      · Rehber "SEO & Entity"  → SEO/Otorite yerine SEO/Teknik
   *    Yani düğme "çalışıyor" görünüyor ama söz verdiği içeriği açmıyordu.
   * ⚠️ Alt sekme geçişi, ekran GÖRÜNÜR olduktan sonra yapılıyor: `hidden`
   *    özniteliği görünmeyen bir kapta da çalışır ama sekme düğmesinin
   *    `active` sınıfı aynı düzende aranıyor, o yüzden sıra korunuyor.
   */
  function ovSwitch(key, sub){
    const r=view();
    let found=false;
    r.querySelectorAll('.screen').forEach(function(s){ const m=s.getAttribute('data-screen')===key; if(m) found=true; s.style.display=m?'':'none'; });
    if(!found){ r.querySelectorAll('.screen').forEach(function(s){ s.style.display=(s.getAttribute('data-screen')==='soon')?'':'none'; }); }
    r.querySelectorAll('.nav a[data-screen]').forEach(function(a){ a.classList.toggle('active', a.getAttribute('data-screen')===key); });
    r.querySelectorAll('.drawer a[data-screen]').forEach(function(a){ a.classList.toggle('active', a.getAttribute('data-screen')===key); });
    if (sub && found){
      const ekran = r.querySelector('.screen[data-screen="'+key+'"]');
      const dugme = ekran && ekran.querySelector('.subnav-item[data-sub="'+sub+'"]');
      const duzen = dugme && dugme.closest('.vis-layout');
      if (duzen){
        duzen.querySelectorAll('.subnav-item').forEach(function(b){ b.classList.toggle('active', b===dugme); });
        duzen.querySelectorAll('.vis-sub').forEach(function(s){ s.hidden = (s.getAttribute('data-sub')!==sub); });
      }
    }
    window.scrollTo(0,0);
  }
  // Event delegation: dinamik (bind sonrası) eklenen [data-screen] linkleri de çalışsın
  // (portföy "Aç →", "Tümü →", kart-içi "seeall" vb. bind'lerden sonra oluşuyor).
  // view() kalıcı → delegation'ı bir kez bağla (renderOverview tekrar çalışırsa çift bağlama olmasın).
  const _v = view();
  if (!_v.dataset.ovDelegated){
    _v.dataset.ovDelegated = '1';
    _v.addEventListener('click', function(e){
      if (!e.target.closest) return;
      // ekran-içi alt-sekme geçişi (data-sub: visibility/seo/content/settings subnav)
      const subItem = e.target.closest('.subnav-item[data-sub]');
      if (subItem && _v.contains(subItem)){
        const sub = subItem.getAttribute('data-sub');
        const layout = subItem.closest('.vis-layout');
        if (layout){
          layout.querySelectorAll('.subnav-item').forEach(function(b){ b.classList.toggle('active', b===subItem); });
          layout.querySelectorAll('.vis-sub').forEach(function(s){ s.hidden = (s.getAttribute('data-sub')!==sub); });
        }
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
        if (yeni && yeni !== selectedTenantId){ selectedTenantId = yeni; wireOverviewData(); }
        ovSwitch('overview');
        return;
      }
      // ekran geçişi (data-screen) — yalnız nav LİNKLERİ; .screen section container'larını dışla
      // (aksi halde bir ekranın içindeki HER tıklama ovSwitch+preventDefault tetikler → bozulur)
      const el = e.target.closest('[data-screen]');
      if (!el || el.classList.contains('screen') || !_v.contains(el)) return;
      e.preventDefault(); ovSwitch(el.getAttribute('data-screen'), el.getAttribute('data-sub'));
      var pmx=document.getElementById('pmenu'); if(pmx) pmx.classList.remove('open');
      var drx=document.getElementById('drawer'); if(drx) drx.classList.remove('open');
      var drxb=document.getElementById('drawerBd'); if(drxb) drxb.style.display='none';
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
      atıf taraması HİÇ koşmuyor: işlemci kapısı competitorId taşıyan işi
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
    tablolar: [['pfRows',7], ['compBeat',5], ['seoSerp',3], ['contentOpps',5], ['contentDrafts',5]],
    kartlar: ['visLost','visTasks','visSources','visQuality','visFunnel','visTraffic','seoOtorite','contentBoost'],
    // ⚠️ `heatgrid` listeden çıktı: kartın kendisi markup'tan kaldırıldı (gerekçe orada).
    kaplar: ['seoBento','compCards','compSov','visEngGrid','visSignals','visMotorSov','ovActList','visTlNotes','actOpen','actDone','sovBody','ovEngBars','seoGsc','contentWp'],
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
    tablolar: [['compBeat',5], ['contentOpps',5], ['contentDrafts',5]],
    kartlar: ['visLost','visTasks','visSources','visQuality','visFunnel'],
    kaplar: ['compCards','compSov','visEngGrid','visSignals','visMotorSov','ovActList','visTlNotes','actOpen','actDone','sovBody','ovEngBars'],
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
   ⚠️⚠️ ÖNCE ÜÇÜ DE `display:none` OLUYORDU (trend grafiği, Doğrulanmış Lift,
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
  root.querySelectorAll('.greet-actions button').forEach(function(b){ b.style.display=''; });
  /* ⚠️ İKİ ADIM ŞART: `clearTimeout` yalnız BEKLEYEN zamanlayıcıyı iptal eder,
     UÇUŞTAKİ bir `yokla()`yı durduramaz (gerekçe `_kurulumNesil` tanımında).
     Nesli artırmak o yoklayı da susturuyor. */
  clearTimeout(_kurulumPollTimer); _kurulumNesil += 1;
  /* Bu turun nesli: geç gelen async bind reddetmeleri BİR ÖNCEKİ tura aitse
     bandı yeniden çizmesin (tenant değişince eski tenant'ın hatası yeni
     ekranda bant olarak asılı kalıyordu). */
  const _turNesli = ++_wireNesil;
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
  // ★ 08-01 — KULLANICI kimliği TENANT verisinden bağımsız (/api/auth/me ayrı çağrı),
  // o yüzden portfolioFailed erken-dönüşünün ÜSTÜNE alındı. Eskiden altındaydı ve hata
  // ekranında başlık alanı İSKELET PLACEHOLDER'larıyla kalıyordu:
  //   · şablonun SABİT örnek-isimli selamlama metni ekranda kalıyordu →
  //     BAŞKA bir kullanıcı hata durumunda onun adıyla selamlanıyordu;
  //   · profil çipi "—", tenant hapı "—";
  //   · "Son 30 günde — için AI görünürlük özeti" gibi yarım cümleler.
  const fname = String((me && ((me.user && me.user.name) || me.name)) || '').trim().split(/\s+/)[0] || '';
  const h1 = root.querySelector('.greet h1');
  if (h1) h1.textContent = fname ? ('Tekrar hoş geldin, ' + fname + ' 👋') : 'Tekrar hoş geldin 👋';
  // Topbar profil çipi (gerçek kullanıcı): ad + plan · rol + baş harfler
  const u = (me && me.user) || me || {};
  const who = byId('topWho');
  // 07-27 kullanici: cipte ROL (ADMIN/USER) gosterilmiyor. 08-15: PLAN da gosterilmiyor, PAKET ADI gosteriliyor.
  if (who){ who.innerHTML = '<b>'+esc(u.name||u.email||'Hesap')+'</b><span>'+esc(paketEtiketi(u))+'</span>'; }
  const avEl = root.querySelector('#profileBtn .av'); if (avEl){ if(u.avatarUrl){ avEl.textContent=''; avEl.style.backgroundImage='url("'+String(u.avatarUrl).replace(/["')]/g,'')+'")'; avEl.style.backgroundSize='cover'; avEl.style.backgroundPosition='center'; } else { avEl.style.backgroundImage=''; avEl.textContent = personInitials(u.name||u.email); } }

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
    _bind('admin',   function(){ return bindAdmin(root); });
    /* ⚠️ Son işlemler de portföyden bağımsız (`/api/dashboard/operations`
       workspace bazlı). Bu dala eklenmeseydi kart kalıcı "Yükleniyor…"da
       donardı; bu dosyanın kapattığı sınıflardan biri tam olarak o. */
    _bind('islemler', function(){ return bindPanelIslemleri(root); });
    dogrulamaSeridiGerekiyorsa(me);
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
       sahte veri 9 ekranda ekranda kalıyordu (AGENCY rozeti, "Injector aktif",
       uydurma sorgular/rakipler/siteler, ₺2.990'lık plan özeti). Sahte markup
       da temizlendi, ama bağlayıcılar yine koşmalı ki her ekran kendi dürüst
       boş-durumunu bassın.
       ⚠️ İkisi tenant'a BAĞLI DEĞİL, gerçekten veri getiriyor: bindAccount
          (/auth/me) ve bindBilling (/billing/status). Diğerleri boş girdiyle
          çağrılıyor. */
    _bind('account',      function(){ bindAccount(root, me); });
    _bind('billing',      function(){ return bindBilling(root, billingStatus, billingHata); });
    /* ⚠️ Sıfır siteli kullanıcıda TARAMA DA YOK: "6 motorda hedef sorgu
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
    _bind('competitors',  function(){ bindCompetitors(root, null); });
    _bind('portfolio',    function(){ bindPortfolio(root, []); });
    _bind('seo',          function(){ return bindSeo(root, ''); });
    _bind('content',      function(){ bindContent(root, null, ''); });
    _bind('setup',        function(){ bindSetup(root, null); });
    // ⚠️ Boş dalda da: kart içindeki "Grounded taslak üret" gizlenmiyor (gerekçe
    //    wirePanelActions başında), bağsız kalırsa ölü düğme olur.
    _bind('panelActions', function(){ wirePanelActions(root, ''); });
    _bind('admin',        function(){ return bindAdmin(root); });
    const ovAct = byId('ovActList'); if (ovAct) ovAct.innerHTML = '<div class="s" style="padding:10px 2px">Aksiyonlar ilk tam taramadan sonra burada listelenir.</div>';
    dogrulamaSeridiGerekiyorsa(me);
    kurulumIzleyicisiniIsle(root, byId);
    _bandGoster = function(){ bindBandiBas(root, byId, _bindFails); };
    if (_bindFails.length) _bandGoster();
    loadNotifications();
    return;
  }
  const primary = (selectedTenantId && tenants.find(function(t){ return t.id===selectedTenantId || t.slug===selectedTenantId; }))
    || tenants.find(t=>typeof t.score==='number') || tenants[0];
  const dom = domainLabel(primary.url) || primary.name || 'site';
  setTxt('tnGreet', dom); setTxt('tnPill', dom);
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
    const rows = tenants.map(function(t){ const d=domainLabel(t.url)||t.name||'?'; const ini=String(t.name||d).slice(0,2).toUpperCase(); const sc=yuzdeYazi(t.score); const cur=((t.slug||t.id)===curId); return '<div class="trow'+(cur?' on':'')+'" data-tid="'+esc(t.slug||t.id)+'"><span class="tg">'+esc(ini)+'</span><div class="tn"><b>'+esc(d)+'</b><span>'+esc(sectorLabelTR(t.businessType)||t.city||'')+'</span></div><span class="ts"'+(cur?' style="color:var(--accent)"':'')+'>'+sc+'</span></div>'; }).join('');
    dd.innerHTML = (head?head.outerHTML:'') + rows + (add?add.outerHTML:'');
    // tenant satırına tıkla → aktif tenant değiştir + paneli o tenant için yeniden yükle
    dd.querySelectorAll('.trow[data-tid]').forEach(function(row){
      row.addEventListener('click', function(e){ e.stopPropagation(); dd.classList.remove('open'); const id=row.getAttribute('data-tid'); if(id && id!==curId){ selectedTenantId=id; wireOverviewData(); } });
    });
    const addRow = dd.querySelector('.tadd');
    if (addRow) addRow.addEventListener('click', function(e){ e.stopPropagation(); dd.classList.remove('open'); renderAddTenant(); });
  }
  const tb = byId('tenantBtn');
  // bir kez bağla (tenant-switch wireOverviewData'yı yeniden çalıştırır → listener birikmesin)
  if (tb && dd && !tb.dataset.wired){ tb.dataset.wired='1'; const tgl=function(){ dd.classList.toggle('open'); tb.setAttribute('aria-expanded', dd.classList.contains('open')?'true':'false'); }; tb.addEventListener('click', function(e){ if (e.target.closest && e.target.closest('#tenantDD')) return; e.stopPropagation(); tgl(); }); tb.addEventListener('keydown', function(e){ if (e.key==='Enter' || e.key===' '){ e.preventDefault(); tgl(); } }); document.addEventListener('click', function(){ const d=byId('tenantDD'); if(d) d.classList.remove('open'); tb.setAttribute('aria-expanded','false'); }); }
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
    const pts = weeks.map(function(w){ return typeof w.clientScore==='number'?w.clientScore:null; }).filter(function(v){ return v!=null; });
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
      setTxt('actBig', '%'+Math.round(pts[pts.length-1]));
      const adEl=byId('actDelta');
      if(adEl){ const dv=Math.round((pts[pts.length-1]-pts[0])*10)/10; const upd=dv>=0; adEl.hidden=false; adEl.className='delta '+(upd?'up':'down'); adEl.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"><path d="'+(upd?'m6 15 6-6 6 6':'m6 9 6 6 6-6')+'"/></svg>'+Math.abs(dv)+'%'; }
      root.querySelectorAll('.areawrap svg circle').forEach(function(c){ c.style.display='none'; });
      root.querySelectorAll('.areawrap svg line[stroke-dasharray]').forEach(function(l){ l.style.display='none'; });
      const tip=byId('chartTip'); if(tip) tip.style.display='none';
    } else {
      /* ⚠️ İki ayrı sebep, iki ayrı cümle: hiç tarama yok mu, yoksa taramalar
         tek haftaya mı sıkışmış? İkincisi kafa karıştırıcı olan: kullanıcı üç
         tarama yaptığı hâlde grafik gelmiyor ve sebebi görünmüyor. */
      setTxt('actBig','—');
      const adEl0=byId('actDelta'); if(adEl0) adEl0.hidden=true;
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
    kartBosDurum(caseEl, 'Doğrulanmış lift, bir boost yayına alındıktan 7 gün sonra önce/sonra ölçümü tamamlanınca burada çıkıyor.');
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
         ||0` yüzünden SEO paketinde (rakip atıf taraması hiç koşmuyor, sunucu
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
        const ahead = !r.you && clientScoreV!==null && r.score>clientScoreV;
        const w = Math.round(r.score/max*100);
        return '<div class="sovrow"><span class="sl'+(r.you?' you':'')+'">'+esc(r.name)+'</span><div class="sovbar'+(r.you?' you':'')+'"><i style="width:'+w+'%"></i></div><span class="sv">%'+r.score+(ahead?'<small>▲ önde</small>':'')+'</span></div>';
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
  _bind('competitors', function(){ bindCompetitors(root, ins); });
  _bind('portfolio',   function(){ bindPortfolio(root, tenants); });
  // ── SEO ekranı (ağır 5 uç → arka planda, overview'i bloklamaz)
  _bind('seo',         function(){ return bindSeo(root, tid); });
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
  // ── Yapısal Sinyal kartı (overview): gerçek injector durumu + son boost verdict
  // ⚠️ Üç durumlu okuma (deployDurumu); boolean `deployNeeded` "varlık yok"u
  //    "canlı" diye gösteriyordu, gerekçe yardımcının başında.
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
      } else { vEl.textContent = 'Henüz boost yok'; }
    } catch { /* sessiz */ }
  })();
}

// Motor rozet rengi/harfi — id'ye dayanıklı (substring eşleşmesi); bilinmeyen → nötr.
function engineBrand(id, label){
  const k = String(id||'').toLowerCase();
  if (k.includes('gemini')) return { c:'#4285f4', a:'G' };
  if (k.includes('openai')||k.includes('chatgpt')||k.includes('gpt')) return { c:'#10a37f', a:'O' };
  if (k.includes('perplex')) return { c:'#20808d', a:'P' };
  if (k.includes('claude')||k.includes('anthropic')) return { c:'#d97757', a:'C' };
  if (k.includes('grok')||k==='xai') return { c:'#1d1d1f', a:'X' };
  if (k.includes('copilot')||k.includes('bing')) return { c:'#6e6e73', a:'Co' };
  if (k.includes('overview')) return { c:'#4285f4', a:'AO' };
  if (k.includes('mode')) return { c:'#1a73e8', a:'AM' };
  return { c:'var(--rule)', a:(String(label||'?').trim()[0]||'?').toUpperCase() };
}
// Overview sağ kolon: kompakt yatay bar (SoV stilini yeniden kullanır).
function engBarHtml(e, max){
  const b = engineBrand(e.id, e.label);
  const score = Math.round(Number(e.score)||0);
  const w = Math.max(3, Math.round(score/(max||100)*100));
  return '<div class="sovrow"><span class="sl" style="display:flex;align-items:center;gap:7px;min-width:0">'
    + '<span class="eb" style="width:18px;height:18px;font-size:9px;flex:none;background:'+b.c+'">'+esc(b.a)+'</span>'
    + '<span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">'+esc(e.label||e.id||'?')+'</span></span>'
    + '<div class="sovbar"><i style="width:'+w+'%"></i></div><span class="sv">%'+score+'</span></div>';
}
// Visibility detay: prototip eng-card (rozet + ad + skor). Sahte delta/sparkline YOK.
function engCardHtml(e){
  const b = engineBrand(e.id, e.label);
  const score = Math.round(Number(e.score)||0);
  const runs = Number(e.runs)||0;
  return '<div class="eng-card"><div class="eh"><span class="eb" style="background:'+b.c+'">'+esc(b.a)+'</span>'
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
      ekranda hâlâ "6 motor" ve tek bir yüzde vardı.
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
};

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
         beklemede). Burada "6 motorda görünürlük" demek, olmayan bir ölçümü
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

/** Kapsam notunu (varsa) hedefin ARDINA koyar; tamsa eski notu siler. */
function kapsamNotunuYaz(hedef, kimlik, kapsam){
  if (!hedef) return;
  /* ⚠️ Not KARDEŞ olarak aranıyor, `document.getElementById` ile DEĞİL: aynı
     kimlik iki ekranda da geçiyor olabilir ve bağlayıcı `root` içinde çalışıyor;
     belge geneli arama yanlış düğümü bulup notu öteki ekrana taşırdı. */
  const kardes = hedef.nextElementSibling;
  const eski = kardes && kardes.id === kimlik ? kardes : null;
  // ⚠️ Not YALNIZ açıklanacak bir düşen motor varken basılıyor: "hiç tarama yok"
  //    hâli eksik ölçüm değil, ölçümün henüz başlamamış olması.
  if (!kapsam || kapsam.tam || !kapsam.eksikler.length){ if (eski) eski.remove(); return; }
  const kutu = eski || document.createElement('div');
  kutu.id = kimlik;
  /* ⚠️ RENK ÖLÇÜLDÜ: `--warn` açık temada (#9a6a08 / #ffffff) 4,73, koyu temada
     (#e0a13a / #121622) 7,94; ikisi de AA üstü. Gövde `--sub` ve zemin `--card`
     (4,83). `--neg` KULLANILMIYOR: bu bir arıza değil, eksik ölçüm. */
  const eksikMetni = kapsam.eksikler.length
    ? kapsam.eksikler.map(function(e){ return esc(e.ad)+' ('+esc(e.sebep)+')'; }).join(', ')
    : '';
  kutu.style.cssText = 'margin-top:12px;padding:11px 13px;border:1px solid var(--rule);border-radius:10px;background:var(--card)';
  kutu.innerHTML = '<div style="font-size:12.5px;font-weight:600;color:var(--warn)">'
    + 'Bu tarama eksik: '+kapsam.toplam+' motorun '+kapsam.olculen+' tanesi ölçüldü.</div>'
    + (eksikMetni ? '<div style="font-size:12.5px;color:var(--sub);margin-top:4px">Ölçülemeyen: '+eksikMetni+'.</div>' : '')
    + '<div style="font-size:12.5px;color:var(--sub);margin-top:4px">Yüzde yalnız ölçülen motorlardan geliyor; '
    + 'motor seti değiştiği için önceki taramalarla kıyaslanabilir değil.</div>';
  if (!eski) hedef.insertAdjacentElement('afterend', kutu);
}

/**
 * "6 motor" iddiasını ölçüme göre yeniden yazar ve kapsam notunu basar.
 * ⚠️ Şablondaki sabit metin ürünün kendisini anlatıyor (6 motorda ölçüyoruz) ve
 *    ölçüm bilgisi YOKKEN doğru; yalnız ölçüm geldiğinde ve EKSİKSE değişiyor.
 */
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
     Şablon "Haftalık birleşik atıf oranı" diyor; `seo-danismanlik` paketinde
     otomatik AI taraması YOK (`otomatikAiTaramasi:false`), yani orada haftalık
     diye bir şey koşmuyor ve ekrandaki oran kullanıcının en son BAŞLATTIĞI
     taramadan geliyor. Kelime pakete göre seçiliyor; bilinmiyorsa (null) eski
     metin aynen kalıyor. */
  const otomatikYok = panelOzellikAcik('otomatikAiTaramasi') === false;
  const ovOnEk = otomatikYok ? 'Son ölçümüne göre birleşik atıf oranı' : 'Haftalık birleşik atıf oranı';
  if (kapsam && kapsam.olcumYok){
    /* Hiç tamamlanmış tarama yok: motor sayısı iddiası ölçüme değil ürüne ait
       olurdu ve bu ekran ölçüm ekranı. Sayı yerine durumu söylüyoruz. */
    if (ovBaslik) ovBaslik.textContent = ovOnEk+' · ilk tarama bekleniyor';
    if (visBaslik) visBaslik.textContent = 'Hedef sorgu görünürlüğü, ilk tarama bekleniyor';
  } else if (kapsam && !kapsam.tam){
    if (ovBaslik) ovBaslik.textContent = ovOnEk+' · '+kapsam.olculen+' / '+kapsam.toplam+' motor ölçüldü';
    if (visBaslik) visBaslik.textContent = kapsam.olculen+' / '+kapsam.toplam+' motorda ölçülen hedef sorgu görünürlüğü';
  } else if (kapsam){
    if (ovBaslik) ovBaslik.textContent = ovOnEk+' · '+kapsam.toplam+' motor';
    if (visBaslik) visBaslik.textContent = kapsam.toplam+' motorda hedef sorgu görünürlüğü';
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
  if (visBaslik && panelOzellikAcik('otomatikAiTaramasi') === false){
    visBaslik.textContent += ' · otomatik tarama yok, ölçümü sen başlatıyorsun';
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
  /* ⚠️⚠️ HİÇBİR MOTOR ÖLÇÜLEMEDİYSE KARTI GİZLEME. Liste boşken kart dürüstçe
     gizleniyordu ("veri yoksa gösterme"), ama TÜM motorlar düştüğünde de liste
     boş geliyor; gizlemek o durumda sebebi de gizliyordu ve geriye yalnız
     başlıktaki sayı kalıyordu. Sebep (kota / hız sınırı) kartın içinde kalmalı. */
  // ⚠️ Açıklanacak bir düşen motor yoksa (ör. hiç tarama yok) kart yine gizlenir.
  const eksikVar = Boolean(kapsam && !kapsam.tam && kapsam.eksikler.length);
  const list = Array.isArray(engines) ? engines : [];
  const hideCard = (el) => { const c = el && el.closest('.card'); if(c) c.style.display='none'; };
  const showCard = (el) => { const c = el && el.closest('.card'); if(c) c.style.display=''; };
  const bars = root.querySelector('#ovEngBars');
  if (bars){
    if (list.length){
      const max = Math.max.apply(null, [1].concat(list.map((e)=>Number(e.score)||0)));
      bars.innerHTML = list.map((e)=>engBarHtml(e, max)).join('');
      showCard(bars);
    } else if (eksikVar){ bars.innerHTML = ''; showCard(bars); }
    else { hideCard(bars); }
  }
  const grid = root.querySelector('#visEngGrid');
  if (grid){
    if (list.length){ grid.innerHTML = list.map(engCardHtml).join(''); showCard(grid); }
    else if (eksikVar){ grid.innerHTML = ''; showCard(grid); }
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
   ⚠️⚠️ `aiVisibilityLock.message` paket ADIYLA kuruluyor ("SEO Danışmanlığı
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
      "Injector kanalı: Kurulu · canlı" deniyor, hemen altında "Son boost
      verdict'i: Henüz boost yok" yazıyordu; kart kendi içinde çelişiyordu.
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
  const tags = a.done
    ? '<span class="tag eff">Tamamlandı</span>'
    : '<span class="tag imp">Etki: '+impW(a.priority)+'</span><span class="tag eff">Efor: '+effW(a.effort)+'</span>';
  return '<div class="act'+(a.done?' done':'')+'">'+chk+'<div class="ab"><div class="atitle">'+esc(a.title||'')+'</div><div class="atags">'+tags+'</div></div></div>';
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
      ? rows.map(function(r){ const ahead=!r.you&&r.score>cs; return '<div class="sovrow"><span class="sl'+(r.you?' you':'')+'">'+esc(r.name)+'</span><div class="sovbar'+(r.you?' you':'')+'"><i style="width:'+Math.round(r.score/max*100)+'%"></i></div><span class="sv">%'+r.score+(ahead?'<small>▲ önde</small>':'')+'</span></div>'; }).join('')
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
        return '<div class="fstage"><div class="fp">'+(v==null?'—':'%'+v)+'</div><div class="fl">'+esc(lbl[s.stage]||s.stage)+'</div><div class="fn">'+(Number(s.queryCount)||0)+' prompt'+(s.failingCount?' · '+s.failingCount+' zayıf':'')+'</div><div class="fbar"><i style="width:'+(v==null?0:v)+'%"></i></div></div>';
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
      trf.innerHTML = '<div class="card"><div class="card-h"><div><div class="t">AI Trafiği &amp; Tarayıcıları</div><div class="s">Botlar siteni tarar (öncü gösterge) → kullanıcılar AI\'dan ziyaret eder (sonuç)</div></div><span class="tiny" style="color:var(--sub)">'+esc(pencereEtiketi)+'</span></div><div class="aiflow"><div><div class="colh">AI Tarayıcıları · '+cTotal+' çekim</div>'+crawlRows+'</div><div class="aiarrow"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M5 12h14M13 6l6 6-6 6"/></svg></div><div><div class="colh">AI\'dan Gelen Trafik · '+vTotal+' ziyaret</div>'+visitRows+'</div></div><div style="margin-top:16px;padding-top:14px;border-top:1px solid var(--hair);font-size:11.5px;color:var(--sub)">Akış: tarama → indeksleme → atıf/ziyaret. Veri WP eklentisi / Cloudflare Worker beacon\'larından gelir; KVKK dostu (IP / tam URL saklanmaz).</div></div>';
    } else if (trafikHatasi){
      /* ⚠️ VERİ YOKLUĞU ≠ UÇ ARIZASI. Bu iki cümleyi karıştırmak kullanıcıyı
         var olmayan bir kurulum sorununu çözmeye yolluyordu. */
      trf.innerHTML = '<div class="card"><div class="s" style="padding:18px 4px;text-align:center;color:var(--sub)">AI trafik ve tarayıcı verileri alınamadı.<br>'
        + '<button type="button" class="hata-tekrar" style="background:none;border:0;padding:0;margin-top:10px;color:var(--accent);cursor:pointer;font:inherit;text-decoration:underline">Tekrar dene</button></div></div>';
    } else {
      trf.innerHTML = emptyVis('Henüz AI tarayıcı/ziyaret verisi yok. Injector (WP/Cloudflare) kuruluysa AI motorları siteni tarayıp ziyaret geldiğinde burada görünür.');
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
    if (nums[2]) nums[2].textContent = '—'; // doğrulanmış lift portfolio ucunda yok → dürüstçe —
    if (nums[3]) nums[3].textContent = alerts;
  }
  if (rowsEl){
    if (!list.length){ rowsEl.innerHTML = '<tr><td colspan="7" style="color:var(--sub);padding:14px 2px">Henüz site yok.</td></tr>'; return; }
    rowsEl.innerHTML = list.slice().sort(function(a,b){ return (Number(b.score)||0)-(Number(a.score)||0); }).map(function(t){
      const dom = domainLabel(t.url)||t.name||'?';
      const ini = String(t.name||dom).slice(0,2).toUpperCase();
      const sc = (typeof t.score==='number') ? '%'+Math.round(t.score) : '—';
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
      return '<tr><td><div class="qcell"><span class="qi" style="font-weight:700;font-size:11px;color:var(--accent)">'+esc(ini)+'</span><div><b>'+esc(dom)+'</b><span>'+esc(sectorLabelTR(t.businessType))+'</span>'+icerikBlokRozeti(t.contentBlock)+'</div></div></td><td><div class="visc"><b>'+sc+'</b></div></td><td>'+d+'</td><td>'+al+'</td><td>'+esc(last)+'</td><td>'+dep+'</td><td style="white-space:nowrap"><button type="button" class="seeall" data-tenant-ac="'+acId+'" style="background:none;border:0;padding:0;font:inherit;cursor:pointer;color:var(--accent)">Aç →</button> <button class="btn" data-tenant-del="'+esc(t.id)+'" data-tenant-name="'+esc(dom)+'" title="Siteyi sil" style="font-size:11.5px;color:var(--neg);border:1px solid var(--rule);background:var(--card);margin-left:8px;padding:4px 10px">Sil</button></td></tr>';
    }).join('');
    rowsEl.querySelectorAll('[data-tenant-del]').forEach(function(b){ b.onclick = async function(e){
      e.stopPropagation();
      if (!confirm('"'+b.dataset.tenantName+'" sitesi ve tüm tarama/boost/skor verisi KALICI silinecek. Geri alınamaz.\n\nDevam edilsin mi?')) return;
      b.disabled = true;
      try { await api('/api/tenants/'+encodeURIComponent(b.dataset.tenantDel), { method:'DELETE' }); toast('Site silindi.','ok'); location.reload(); }
      catch(err){ toast(err.message,'error'); b.disabled = false; }
    }; });
  }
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
       sonra burada görünür" o pakette yalan: rakip atıf taraması hiç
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
      return '<div class="sovrow"><span class="sl'+(r.you?' you':'')+'">'+esc(r.name)+'</span><div class="sovbar'+(r.you?' you':'')+'"><i style="width:'+Math.round(r.score/max*100)+'%"></i></div><span class="sv">%'+r.score+(ahead?'<small>▲ önde</small>':'')+'</span></div>';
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
    beat.innerHTML = rows.length ? rows.join('') : '<tr><td colspan="5" style="color:var(--sub);padding:12px 2px">Rakibin seni geçtiği prompt tespit edilmedi.</td></tr>';
  }
}

// SEO ekranı ← serp-rank + technical-crawl + entity-audit + robots-audit + directory-presence.
// Async, kendi fetch'li, fire-and-forget (overview yükünü bloklamaz). Sahte yok → veri yoksa boş-durum.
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
      seoTeknikNotuYaz(root, tid, 'Son tarama: '+(L.checkedAt?dateTR(L.checkedAt):'—')+' · '+(L.pagesCrawled||0)+' sayfa');
    } else if (ucHatalari['technical-crawl']){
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
      serpEl.innerHTML = '<tr><td colspan="3" style="color:var(--sub);padding:12px 2px">SERP verisi alınamadı. '+TEKRAR+'</td></tr>';
    } else {
      serpEl.innerHTML = '<tr><td colspan="3" style="color:var(--sub);padding:12px 2px">'+((serp && serp.configured===false)?'SERP takibi için SerpApi anahtarı gerekli.':'Henüz SERP ölçümü yok.')+'</td></tr>';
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
      gscEl.innerHTML = '<p style="font-size:13px; color:var(--sub); line-height:1.6; margin:0 0 16px">Google Search Console\'u bağlayınca sayfalarının Google\'da indexlenip indexlenmediğini görürüz; index dışı sayfa AI tarafından da alıntılanamaz.</p>'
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
    ? ('Sitende bir değişiklik algılandı' + neZaman + ' ama işlenmedi: ' + (sebep || 'paketin Boost üretimini kapsamıyor.'))
    : ('Sitende bir değişiklik algılandı' + neZaman + ' ama henüz işlenmedi.' + (sebep ? ' ' + sebep : ''));
  const yukseltilebilir = planKarari && blok.limit === 'boostRuns';
  const alt = planKarari
    ? (yukseltilebilir
      ? 'Boost üretimi olan bir pakete geçince ilk nöbette işlenecek. <span class="seeall" data-screen="billing">Paketleri gör →</span>'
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
      return '<tr><td><b>'+esc(q.query)+'</b></td><td><span class="badge no" style="padding:2px 8px">Eksik / zayıf</span></td><td><span style="color:var(--sub)">—</span></td><td>'+prio+'</td><td><span class="seeall" data-screen="actions">Aksiyon →</span></td></tr>';
    }).join('') : '<tr><td colspan="5" style="color:var(--sub);padding:12px 2px">Tam tarama sonrası içerik fırsatları burada listelenir.</td></tr>';
  }
  const drafts = root.querySelector('#contentDrafts');
  if (drafts){
    const list = (ins && Array.isArray(ins.contentDrafts) ? ins.contentDrafts : []).filter(function(d){ return d.status!=='ARCHIVED'; });
    const stMeta = { DRAFT:['Taslak','no'], APPROVED:['Onaylandı','warn'], PUBLISHED:['Yayında','ok'], PUBLISHING:['Yayınlanıyor','warn'], FAILED:['Başarısız','no'] };
    const kucukBtn = 'font-size:11.5px;padding:4px 10px;border:1px solid var(--rule);background:var(--card);color:var(--ink)';
    drafts.innerHTML = list.length ? list.map(function(d){
      const m = stMeta[d.status] || [d.status||'—','no'];
      const dt = d.createdAt||d.updatedAt;
      /* ⚠️ Her durumda TEK bir sonraki adım gösteriliyor: DRAFT → onayla,
         APPROVED → yayınla, PUBLISHED → yayınlanan sayfaya git. Onay kapısı
         korunuyor (sunucu da APPROVED olmayanı reddediyor). */
      let islem = '<span style="color:var(--sub)">—</span>';
      if (d.status === 'DRAFT') islem = '<button class="btn" data-taslak-onayla="'+esc(d.id)+'" style="'+kucukBtn+'">Onayla</button>';
      else if (d.status === 'APPROVED') islem = '<button class="btn" data-taslak-yayinla="'+esc(d.id)+'" style="'+kucukBtn+'">WordPress\'e yayınla</button>';
      else if (d.status === 'PUBLISHED' && d.wpUrl) islem = '<a class="seeall" href="'+esc(d.wpUrl)+'" target="_blank" rel="noopener">Sayfayı aç ↗</a>';
      return '<tr><td><b>'+esc(d.title||'—')+'</b></td><td><span class="badge '+m[1]+'"><span class="pt"></span>'+esc(m[0])+'</span></td><td>'+esc(d.targetQuery||'—')+'</td><td class="right-num">'+(dt?esc(dateTR(dt)):'—')+'</td><td style="white-space:nowrap">'+islem+'</td></tr>';
    }).join('') : '<tr><td colspan="5" style="color:var(--sub);padding:12px 2px">Henüz taslak yok. "Grounded taslak üret" ile başarısız sorgulardan üret.</td></tr>';
    /* ——— ONAY VE YAYIN: UÇLAR ZATEN HAZIRDI ———
       ⚠️⚠️ Kartın alt başlığı "Üret → onayla → WordPress'e yayınla" diyordu ama
          tabloda ne onay ne yayın düğmesi vardı; çalışan tek onay düğmesi artık
          çağrılmayan `renderTenant` içindeydi. Deploy halkası taslakta
          duruyordu.
       ⚠️ Yayın DRAFT olarak basılıyor (sunucu kararı): son onay WordPress
          tarafında veriliyor, biz kimsenin sitesine kendiliğinden yayın
          yapmıyoruz. Metin bunu söylemek zorunda. */
    drafts.querySelectorAll('[data-taslak-onayla]').forEach(function(b){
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
      const inp = 'background:var(--inset);border:1px solid var(--rule);border-radius:8px;padding:8px 11px;font-size:13px;color:var(--ink);width:100%';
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
        + '<div class="set-field" style="margin:0"><label for="wpSite">Site adresi</label><input id="wpSite" name="siteUrl" placeholder="https://siteniz.com (boş = tenant adresi)" style="'+inp+'"></div>'
        + '<div class="set-row"><div class="set-field" style="margin:0"><label for="wpUser">WordPress kullanıcı adı</label><input id="wpUser" name="username" required style="'+inp+'"></div>'
        + '<div class="set-field" style="margin:0"><label for="wpPass">Application password</label><input id="wpPass" name="applicationPassword" type="password" required autocomplete="off" style="'+inp+'"></div></div>'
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
    boostEl.innerHTML = emptyVis('Boost geçmişi ilk site eklendikten sonra burada görünür.');
  } else if (boostEl){
    (async function(){
      let runs = [];
      try { const r = await api('/api/tenants/'+encodeURIComponent(tid)+'/boost-runs'); runs = (r && r.boostRuns) || []; } catch {}
      if (runs.length){
        boostEl.innerHTML = '<div class="card"><div class="card-h"><div><div class="t">Boost Geçmişi</div><div class="s">Her üretimin önce/sonra sürümü kaydedilir</div></div><span class="tiny" style="color:var(--sub)">'+runs.length+' kayıt</span></div>'
          + runs.map(function(b){
              const m = boostDurumu(b.status);   // eşleme tek yerde (gerekçe orada)
              const chips = (Array.isArray(b.targetQueries)?b.targetQueries:[]).slice(0,4).map(function(q){ return '<span class="br-chip">'+esc(q)+'</span>'; }).join('');
              const dt = b.deployedAt||b.createdAt;
              return '<div class="boost-run"><div class="br-h"><div class="br-title">Boost <span class="badge '+m[1]+'" style="padding:3px 9px">'+esc(m[0])+'</span></div></div><div class="br-meta">'+(dt?esc(dateTR(dt)):'—')+'</div>'+(chips?'<div class="br-chips">'+chips+'</div>':'')+'</div>';
            }).join('') + '</div>';
      } else {
        boostEl.innerHTML = emptyVis('Henüz boost üretimi yok. Bir tarama sonrası varlık üretip dağıtınca geçmiş burada görünür.');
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
  const titles = { wordpress:'WordPress eklentisi', cloudflare:'Cloudflare Worker', manual:'Edge API (manuel)' };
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

/* ——— KANALA ÖZEL DOSYA İNDİRMELERİ ———
 * ⚠️⚠️ ÖLÇÜLMÜŞ KUSUR (08-14): Cloudflare snippet'i "wrangler deploy" diyordu
 *    ama DEPLOY EDİLECEK DOSYALARI hiçbir yerde vermiyordu; manuel kanal da
 *    curl komutlarını gösterip PHP örneğini vermiyordu. Üreticiler (
 *    `cloudflareWorkerTemplate`, `wranglerTomlTemplate`, `manualPhpTemplate`,
 *    `manualEndpointsTemplate`) ÇALIŞIYORDU ama tek yüzeyleri artık
 *    `route()`tan çağrılmayan `renderTenant → installPanel` zinciriydi. Bu,
 *    WordPress .zip'inde yaşananın aynısı: uç ve üretici hazır, düğme ölü
 *    ekranda.
 * ⚠️ MEKANİZMA KORUNDU: dosyalar sunucudan çekilmiyor, istemcide üretilip
 *    `installDownloadPayloads` haritasına yazılıyor ve `data-install-download`
 *    ile indiriliyor (`data-protected-download` yalnız WordPress .zip'i için;
 *    o gerçekten sunucudan geliyor ve plan kapısı orada).
 * ⚠️⚠️ PLAN KAPISI: bu dosyalar edge anahtarı olmadan işe yaramıyor ve anahtar
 *    üretimi injector'a bağlı (`POST /edge/tenants/:id/keys`). Paket injector
 *    içermiyorsa (ör. `seo-danismanlik`) dosyayı verip kullanıcıyı boşuna
 *    uğraştırmak yerine sebebi yazıyoruz. Cümle PAKETİ suçluyor, kademeyi
 *    değil: üç self-servis paketin de kademesi PRO.
 * ⚠️ Yetki BİLİNMİYORSA (`/billing/status` gelmedi) düğmeler basılıyor: veri
 *    yokluğunu "paketin yetmiyor" diye sunmak bu dosyanın yasak listesinde.
 * ⚠️ WordPress kanalında bu kart BOŞ kalıyor, bilerek: onun indirmesi kendi
 *    kartında (`#setupWpCard`) ve sunucudan geliyor. İkinci bir düğme aynı
 *    dosyayı iki yerden vaat ederdi.
 */
function setupIndirmeleriniYaz(card, channel, tenant){
  if (!card) return;
  let kap = card.querySelector('#setupDownloads');
  if (!kap){
    kap = document.createElement('div');
    kap.id = 'setupDownloads';
    kap.style.cssText = 'margin-top:14px';
    card.appendChild(kap);
  }
  const items = registerInstallDownloads(channel, tenant, null);
  if (!items.length){ kap.innerHTML = ''; return; }
  if (panelOzellikAcik('injector') === false){
    kap.innerHTML = '<div class="note2" style="margin-top:0">Bu kanalın dosyaları yapısal sinyal dağıtımı (injector) içeren paketlerde indirilebiliyor; '
      + 'bu pakette edge anahtarı üretilemediği için dosyalar çalışmaz. '
      + '<span class="seeall" data-screen="billing">Paketleri gör →</span></div>';
    return;
  }
  kap.innerHTML = '<div class="tiny" style="color:var(--sub);margin-bottom:8px">Deploy edilecek dosyalar</div>'
    + '<div style="display:flex;gap:8px;flex-wrap:wrap">'
    + items.map(function(item){
      return '<button type="button" class="btn" data-install-download="'+esc(item.key)+'" style="border:1px solid var(--rule);background:var(--card);font-size:12.5px">'
        + '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="M7 10l5 5 5-5"/><path d="M12 15V3"/></svg> '
        + esc(item.label) + '</button>';
    }).join('')
    + '</div>';
  /* ⚠️ BAĞLAMA HER ÇİZİMDEN SONRA: `bindSetup` başındaki tek çağrı yalnız o
     andaki düğmeleri bağlıyor; bu kart kanal değiştikçe yeniden yazılıyor ve
     yeni düğmeler bağsız kalırdı (bu dosyanın klasik tuzağı). */
  bindInstallDownloadButtons(kap);
}

function bindSetup(root, tenant){
  const screen = root.querySelector('.screen[data-screen="setup"]');
  if (!screen) return;
  /* ⚠️ İNDİRME DÜĞMESİ TENANT'TAN BAĞIMSIZ BAĞLANIR. Eklenti zip'i workspace
     planına bağlı (uç: /api/v1/edge/injector/wordpress), tenant'a değil; sıfır
     siteli kullanıcı da indirip önceden kurabilmeli. Bu satır aşağıdaki erken
     dönüşün ÜSTÜNDE durmak zorunda. */
  bindInstallDownloadButtons(screen);
  /* ⚠️ PAKET KAPALIYSA ÖNCEDEN SÖYLE (08-14 sunucu değişikliği). Sunucu 403
     döndüğü için indirme zaten çalışmıyordu; kullanıcı bunu ancak tıklayıp
     öğreniyordu. Düğme kaldırılmıyor (özelliğin varlığı saklanmasın), yanına
     sebep yazılıyor. */
  const wpNot = screen.querySelector('#setupWpNot');
  if (wpNot && panelOzellikAcik('injector') === false){
    wpNot.style.color = 'var(--warn)';
    wpNot.textContent = 'Yapısal sinyal dağıtımı (injector) bu pakette yok; indirme sunucu tarafında reddedilir. Dağıtımı içeren bir pakete geçince açılır.';
  }
  const stBadge = screen.querySelector('.greet-actions .badge');
  if (!tenant || !tenant.id){
    // Sıfır siteli kullanıcı: rozet "kurulacak bir şey yok" desin, sahte "aktif" değil.
    if (stBadge){ stBadge.style.cssText = 'background:var(--inset);color:var(--sub)'; stBadge.innerHTML = '<span class="pt"></span>Önce site ekle'; }
    return;
  }
  const tid = tenant.id;
  // injector durum rozeti (gerçek, üç durumlu: bkz. deployDurumu)
  if (stBadge){
    const d = deployDurumu(tenant);
    const canli = d.ton === 'ok';
    stBadge.style.cssText = canli
      ? 'background:var(--accent-soft);color:var(--accent);border:1px solid color-mix(in srgb,var(--accent) 22%, transparent)'
      : (d.ton === 'no' ? 'background:var(--neg-soft);color:var(--neg)' : (d.ton === 'warn' ? 'background:var(--warn-soft);color:var(--warn)' : 'background:var(--inset);color:var(--sub)'));
    stBadge.innerHTML = '<span class="pt"'+(canli?' style="background:var(--accent-bright)"':'')+'></span>Injector: '+esc(d.etiket);
  }
  // bağlantı + edge anahtarı kartı (idempotent → en üste)
  const body = screen.querySelector('.screen-body');
  if (body && !screen.querySelector('#setupConnCard')){
    const card = document.createElement('div');
    card.className = 'card';
    card.id = 'setupConnCard';
    card.innerHTML = '<div class="card-h"><div><div class="t">Bağlantı Bilgileri &amp; Edge Anahtarı</div><div class="s">Injector\'ın API ile konuşması için gerekli değerler</div></div></div>'
      + '<div style="display:flex;flex-direction:column;gap:9px;font-size:13px;margin-bottom:14px">'
      + '<div style="display:flex;justify-content:space-between;gap:12px;align-items:center"><span style="color:var(--sub)">API adresi</span><code style="font-size:12px;background:var(--inset);padding:3px 8px;border-radius:6px">'+esc(location.origin)+'</code></div>'
      + '<div style="display:flex;justify-content:space-between;gap:12px;align-items:center"><span style="color:var(--sub)">Tenant ID</span><code style="font-size:12px;background:var(--inset);padding:3px 8px;border-radius:6px">'+esc(tid)+'</code></div>'
      + '</div><div id="setupKeys">'+spinner('Edge anahtarları yükleniyor…')+'</div>';
    body.insertBefore(card, body.firstChild);
  }
  // "Canlı Doğrulama" kartındaki sahte zaman damgalı satırları kaldır → dürüst not
  screen.querySelectorAll('.card').forEach(function(c){
    const t = c.querySelector('.t');
    if (t && t.textContent.indexOf('Canlı Doğrulama')>=0){
      c.querySelectorAll('.verify-row').forEach(function(r){ r.remove(); });
      if (!c.querySelector('.setup-vnote')) c.insertAdjacentHTML('beforeend','<div class="note2 setup-vnote" style="margin-top:0">Injector kurulduktan sonra JSON-LD/llms.txt canlı doğrulaması ve AI-crawl kayıtları burada görünür. Güncel ölçüm: Genel Bakış.</div>');
    }
  });
  // Yayın kanalı (chan-card) → "Kurulum Kodu" kartı per-kanal snippet. Kartlar
  // sırayla wordpress/cloudflare/manual (markup sabit); onclick + ilk seçili render.
  const chanWrap = screen.querySelector('.chan');
  let codeCard = null;
  screen.querySelectorAll('.card .card-h .t').forEach(function(t){
    if (t.textContent.indexOf('Kurulum Kodu') >= 0) codeCard = t.closest('.card');
  });
  if (chanWrap && codeCard){
    const CH = ['wordpress','cloudflare','manual'];
    const ccards = chanWrap.querySelectorAll('.chan-card');
    ccards.forEach(function(c, i){
      const ch = CH[i] || 'manual';
      c.setAttribute('data-channel', ch);
      c.onclick = function(){ renderSetupCode(codeCard, ch, tenant); };
    });
    const sel = chanWrap.querySelector('.chan-card.sel') || ccards[0];
    renderSetupCode(codeCard, sel ? (sel.getAttribute('data-channel') || 'wordpress') : 'wordpress', tenant);
  }
  loadSetupKeys(root, tid);
}
async function loadSetupKeys(root, tid, rawKey){
  const host = root.querySelector('#setupKeys');
  if (!host) return;
  let keys;
  /* ⚠️⚠️ 08-14: BU HATA METNİ YANLIŞ KATMANI SUÇLUYORDU. Listeleme ucunun
     (`GET /edge/tenants/:id/keys`) kapısı YALNIZ SAHİPLİK; plan kapısı
     POST'ta. Yani burada bir hata alındığında sebep 5xx, ağ ya da yetki
     olabilir, plan neredeyse hiç değil; kullanıcı da olmayan bir plan
     sorununu çözmeye çalışıyordu. Sunucunun kendi mesajı zaten doğruyu
     söylüyor, onu gösteriyoruz. */
  try { const r = await api('/api/v1/edge/tenants/'+encodeURIComponent(tid)+'/keys'); keys = r.keys || []; }
  catch (err){ host.innerHTML = '<div class="note2" style="margin-top:0;color:var(--warn)">Edge anahtarları alınamadı: '+esc(err.message||'Bilinmeyen hata')+'</div>'; return; }
  const rawBlock = rawKey ? '<div class="br-warn" style="margin-bottom:12px"><b>Yeni anahtar (yalnız şimdi görünür, kopyala):</b><br><code style="word-break:break-all">'+esc(rawKey)+'</code></div>' : '';
  const rows = keys.length ? keys.map(function(k){
    const revoked = Boolean(k.revokedAt);
    return '<div class="verify-row"><span class="vi"'+(revoked?' style="background:var(--inset);color:var(--sub)"':'')+'><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"><path d="m5 12 5 5 9-11"/></svg></span><div style="flex:1;min-width:0"><b>'+esc(k.label||'Anahtar')+'</b><div class="tiny" style="color:var(--sub);word-break:break-all">'+esc(k.id)+(revoked?' · iptal edildi':'')+'</div></div>'+(revoked?'':'<button class="btn" data-revoke="'+esc(k.id)+'" style="border:1px solid var(--rule);color:var(--neg);background:var(--card);font-size:12px">İptal</button>')+'</div>';
  }).join('') : '<div class="tiny" style="color:var(--sub);margin:6px 0">Henüz edge anahtarı yok.</div>';
  /* ⚠️⚠️ 08-14: FORM YETKİSİ OLMAYANA DA BASILIYORDU VE HER DENEME 403 İLE
     BİTİYORDU. Oluşturma ucu injector özelliğine bağlı; listeleme ve iptal ise
     yalnız sahiplik istiyor, yani yetki düşse bile eski anahtarlar görülüp iptal
     edilebiliyor (güvenlik hijyeni, bilerek).
     ⚠️⚠️ KAPI KADEME DEĞİL PAKET (08-14 sunucu değişikliği): üç self-servis
        paketin de kademesi PRO ama `seo-danismanlik` injector'ı KAPATIYOR.
        "FREE ise kapalı" kuralı o müşteriye yanlış cevap verirdi.
     ⚠️ ADMIN DIŞARIDA BIRAKILMIYOR: workspace'siz (pilot/operatör) tenant'larda
        injector kapısı açık ve o tenant'lar yalnız ADMIN tarafından yaratılıyor
        (`panelOzellikAcik` ADMIN'e her zaman true diyor).
     ⚠️ Yetki BİLİNMİYORSA (`/billing/status` gelmedi) form basılıyor: veri
        yokluğunu "paketin yetmiyor" diye sunmak bu dosyanın yasak listesinde. */
  const uretimKapali = panelOzellikAcik('injector') === false;
  const formHtml = uretimKapali
    ? '<div class="note2" style="margin-top:12px">Edge anahtarı üretmek yapısal sinyal dağıtımı (injector) içeren paketlerde açık; bu pakette sunucu reddediyor. '
      + '<span class="seeall" data-screen="billing">Paketleri gör →</span></div>'
    : '<form id="setupKeyForm" style="display:flex;gap:8px;margin-top:12px;flex-wrap:wrap;align-items:flex-start">'
      /* ⚠️ Alan bir `.fld` kabına sarıldı: doğrulama hatası (`<p class="fhata">`)
         eskiden doğrudan flex satırına giriyor ve input ile düğmenin ARASINA
         sıkışıyordu (`alanHatasiGoster` kap bulamayınca `parentElement`e
         düşüyor). Şimdi hata kendi kabında, inputun altında. */
      + '<div class="fld" style="flex:1;min-width:180px"><label for="edgeKeyLabel" style="display:block;font-size:12.5px;font-weight:600;margin-bottom:6px">Anahtar etiketi</label>'
      + '<input id="edgeKeyLabel" name="label" maxlength="120" required placeholder="örn. WP canlı" style="width:100%;background:var(--inset);border:1px solid var(--rule);border-radius:8px;padding:8px 11px;font-size:13px;color:var(--ink)"></div>'
      + '<button class="btn btn-ink" type="submit" style="margin-top:25px">Oluştur</button></form>';
  host.innerHTML = rawBlock + rows + formHtml;
  const form = host.querySelector('#setupKeyForm');
  if (form) form.onsubmit = async function(e){
    e.preventDefault();
    const label = new FormData(e.target).get('label');
    const btn = e.target.querySelector('button'); btn.disabled = true;
    try { const created = await api('/api/v1/edge/tenants/'+encodeURIComponent(tid)+'/keys', { method:'POST', body:{ label } }); toast('Edge anahtarı oluşturuldu.','ok'); await loadSetupKeys(root, tid, created.rawKey); }
    catch (err){ toast(err.message,'error'); btn.disabled = false; }
  };
  host.querySelectorAll('[data-revoke]').forEach(function(btn){
    btn.onclick = async function(){
      if (!confirm('Bu edge anahtarı iptal edilsin mi?')) return;
      btn.disabled = true;
      try { await api('/api/v1/edge/tenants/'+encodeURIComponent(tid)+'/keys/'+encodeURIComponent(btn.dataset.revoke), { method:'DELETE' }); toast('İptal edildi.','ok'); await loadSetupKeys(root, tid); }
      catch (err){ toast(err.message,'error'); btn.disabled = false; }
    };
  });
}

// 2FA kartı (status + setup/enable/disable) — gerçek /auth/2fa uçları, yeni tasarımda.
function bind2fa(card, user){
  const enabled = Boolean(user.totpEnabled);
  const badge = card.querySelector('.badge');
  if (badge){ badge.className = 'badge '+(enabled?'ok':'no'); badge.innerHTML = '<span class="pt"></span>'+(enabled?'Açık':'Kapalı'); }
  const btn = card.querySelector('.btn-ink');
  if (!btn || btn.dataset.wired) return;
  btn.dataset.wired = '1';
  btn.textContent = enabled ? "2FA'yı devre dışı bırak" : "2FA'yı etkinleştir";
  btn.onclick = async function(){
    if (btn.dataset.busy) return;
    if (enabled){
      const pw = prompt("2FA'yı kapatmak için parolanı gir:"); if (!pw) return;
      try { await api('/api/auth/2fa/disable', { method:'POST', body:{ password: pw } }); toast('2FA kapatıldı.','ok'); const m = await api('/api/auth/me'); bind2fa(card, (m&&m.user)||{}); }
      catch(err){ toast(err.message,'error'); }
      return;
    }
    btn.dataset.busy = '1'; btn.disabled = true;
    try {
      const s = await api('/api/auth/2fa/setup', { method:'POST' });
      btn.disabled = false; btn.dataset.busy = '';
      if (card.querySelector('#twoFaSetup')) return;
      card.insertAdjacentHTML('beforeend', '<div id="twoFaSetup" style="margin-top:14px;border-top:1px solid var(--hair);padding-top:14px"><img src="'+s.qr+'" alt="2FA QR" style="width:160px;height:160px;border-radius:8px;background:#fff;padding:6px"/><div class="tiny" style="color:var(--sub);margin:8px 0">Authenticator ile QR\'ı tara, sonra 6 haneli kodu gir.</div><div style="display:flex;gap:8px;max-width:320px"><input id="twoFaToken" inputmode="numeric" maxlength="6" placeholder="123456" style="flex:1;background:var(--inset);border:1px solid var(--rule);border-radius:8px;padding:8px 11px;color:var(--ink)"><button class="btn btn-ink" id="twoFaVerify" type="button">Doğrula</button></div></div>');
      const v = card.querySelector('#twoFaVerify');
      v.onclick = async function(){
        const token = (card.querySelector('#twoFaToken').value||'').trim();
        if (token.length < 6){ toast('6 haneli kodu gir.','error'); return; }
        v.disabled = true;
        try {
          const r = await api('/api/auth/2fa/enable', { method:'POST', body:{ token } });
          const codes = (r.backupCodes||[]).map(function(c){ return '<code style="background:var(--inset);padding:2px 7px;border-radius:5px">'+esc(c)+'</code>'; }).join(' ');
          card.querySelector('#twoFaSetup').innerHTML = '<div class="br-warn"><b>2FA açıldı.</b> Yedek kodlarını güvenli sakla (tekrar gösterilmez):<div style="margin-top:8px;display:flex;flex-wrap:wrap;gap:8px">'+codes+'</div></div>';
          toast('2FA etkinleştirildi.','ok');
        } catch(err){ toast(err.message,'error'); v.disabled = false; }
      };
    } catch(err){ toast(err.message,'error'); btn.disabled = false; btn.dataset.busy = ''; }
  };
}
// Profil + Ayarlar ekranları ← /auth/me + gerçek aksiyonlar (change-password/2fa/delete/logout-all/invite).
// Backend'i OLMAYAN formlar (ad/bio/e-posta düzenleme · bildirim · white-label) dürüstçe işaretlenir.
// ═══════════ ADMIN EKRANI (yeni tasarım port — §17.5) ═══════════
// Legacy renderAdmin (Tailwind-dark, route'ta bypass) → yeni panel diline (okp/card/
// vis-layout) port. AŞAMALI: TUR-1 = shell + Genel sekmesi (stats/dataHealth/technique).
// Workspace&Kullanıcı + Operasyon + Güvenlik sonraki turlarda. Uçlar/aksiyonlar korunur.
function adminScreenHtml(){
  return `<section class="screen" data-screen="admin" style="display:none">
    <section class="hero"><div class="greet">
      <div style="display:flex;align-items:center;gap:14px">
        <button class="backbtn" data-screen="overview" aria-label="Geri dön"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M19 12H5M11 18l-6-6 6-6"/></svg></button>
        <div><h1>Yönetim</h1><div class="sub">Workspace · kullanıcı · plan · operasyon (ADMIN)</div></div>
      </div>
      <!-- Arama alaninin etiketi YOKTU (ekran okuyucu "duzenleme alani" diyordu).
           Gorsel etiket bu hero satirina sigmiyor; aria-label dogru karsilik.
           UYARI: bu yoruma TERS TIRNAK koyma, sablon dizesi erken kapanir. -->
      <div class="greet-actions"><form id="admSearch" style="display:flex;gap:8px" role="search"><input id="admSearchInput" name="q" aria-label="Workspace, kullanıcı veya tenant ara" placeholder="Workspace / kullanıcı / tenant ara" style="background:var(--inset);border:1px solid var(--rule);border-radius:8px;padding:8px 11px;font-size:13px;color:var(--ink);min-width:200px"><button class="btn btn-ink" type="submit">Ara</button></form></div>
    </div></section>
    <div class="screen-body"><div class="vis-layout">
      <aside class="subnav">
        <button class="subnav-item active" data-sub="genel"><span class="sni"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="7" height="9"/><rect x="14" y="3" width="7" height="5"/><rect x="14" y="12" width="7" height="9"/><rect x="3" y="16" width="7" height="5"/></svg></span>Genel</button>
        <button class="subnav-item" data-sub="workspace"><span class="sni"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/></svg></span>Workspace &amp; Kullanıcı</button>
        <button class="subnav-item" data-sub="operasyon"><span class="sni"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="3"/><path d="M19 12a7 7 0 0 0-.1-1l2-1.6-2-3.4-2.4 1a7 7 0 0 0-1.7-1l-.3-2.5h-4l-.3 2.5a7 7 0 0 0-1.7 1l-2.4-1-2 3.4 2 1.6a7 7 0 0 0 0 2l-2 1.6 2 3.4 2.4-1a7 7 0 0 0 1.7 1l.3 2.5h4l.3-2.5a7 7 0 0 0 1.7-1l2.4 1 2-3.4-2-1.6a7 7 0 0 0 .1-1z"/></svg></span>Operasyon</button>
        <button class="subnav-item" data-sub="guvenlik"><span class="sni"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg></span>Güvenlik</button>
      </aside>
      <div class="vis-content">
        <div class="vis-sub" data-sub="genel">
          <div class="card"><div class="card-h"><div><div class="t">Özet</div><div class="s">Portföy geneli sayılar</div></div></div><div id="admStats">${spinner('Yükleniyor…')}</div></div>
          <div class="card"><div class="card-h"><div><div class="t">Veri Sağlığı</div><div class="s">Retention/sweep birikimi + tutarlılık sinyalleri</div></div></div><div id="admHealth"></div></div>
          <div class="card"><div class="card-h"><div><div class="t">🔬 Teknik-bazlı A/B etki (GEO)</div><div class="s">Hangi içerik tekniği AI görünürlüğünü en çok artırdı (portföy ölçümü)</div></div></div><div id="admTech"></div></div>
        </div>
        <div class="vis-sub" data-sub="workspace" hidden>
          <div id="admDupWrap"></div>
          <div class="card"><div class="card-h"><div><div class="t">Workspace'ler</div><div class="s">Plan değişikliği + white-label rapor markası</div></div></div><div id="admWs">${spinner('Yükleniyor…')}</div></div>
          <div class="card"><div class="card-h"><div><div class="t">Kullanıcılar</div><div class="s">Son kayıtlar ve roller · ADMIN silebilir</div></div></div><div id="admUsers"></div></div>
          <div class="card"><div class="card-h"><div><div class="t">Tenant listesi</div><div class="s">Son eklenen siteler ve son skor</div></div></div><div id="admTenants"></div></div>
        </div>
        <div class="vis-sub" data-sub="operasyon" hidden>
          <div class="card"><div class="card-h"><div><div class="t">Dead-letter kuyruğu (DLQ)</div><div class="s">Circuit breaker'ın park ettiği işler: replay veya sil</div></div></div><div id="admDlq">${spinner('DLQ yükleniyor…')}</div></div>
          <div class="card"><div class="card-h"><div><div class="t">Hatalı job / tarama işleri</div><div class="s">FAILED ve PAUSED kayıtları</div></div></div><div id="admJobs"></div></div>
          <div class="card"><div class="card-h"><div><div class="t">Ödeme izleme</div><div class="s">FAILED ve PENDING ödemeler</div></div></div><div id="admPayments"></div></div>
          <div class="card"><div class="card-h"><div><div class="t">Son taramalar</div><div class="s">En güncel citation metrikleri</div></div></div><div id="admScans"></div></div>
          <div class="card"><div class="card-h"><div><div class="t">Kullanım hareketleri</div><div class="s">Son tamamlanan plan kullanımları</div></div></div><div id="admUsage"></div></div>
        </div>
        <div class="vis-sub" data-sub="guvenlik" hidden>
          <div class="card"><div class="card-h"><div><div class="t">Güvenlik denetim izi</div><div class="s">Son login/parola/silme/admin olayları (forensik)</div></div></div><div id="admAudit">${spinner('Denetim kaydı yükleniyor…')}</div></div>
        </div>
      </div>
    </div></div>
  </section>`;
}
function admStatsHtml(s){
  s = s || {};
  const items = [['Workspace', s.workspaces], ['Kullanıcı', s.users], ['Tenant', s.tenants], ['Hatalı job', s.failedJobs], ['Ödeme takibi', s.attentionPayments], ['Kullanım', s.listedUsageEvents]];
  return '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(118px,1fr));gap:10px">'
    + items.map(function(it){ return '<div style="border:1px solid var(--hair);border-radius:10px;padding:12px 14px"><div style="color:var(--sub);font-size:12px">'+esc(it[0])+'</div><div style="font-size:23px;font-weight:700;margin-top:2px">'+esc(it[1] ?? 0)+'</div></div>'; }).join('')
    + '</div>';
}
function admHealthHtml(h){
  h = h || {};
  const items = [['Stale rezervasyon (>6sa)', h.staleReservations], ['Süresi dolmuş davet', h.expiredInvites], ['Süresi dolmuş rapor', h.expiredReports], ['Cross-WS duplicate', h.duplicateGroups]];
  return '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(128px,1fr));gap:10px">'
    + items.map(function(it){ const n = it[1] || 0; const warn = n > 0; return '<div style="border-radius:10px;padding:10px 12px;background:'+(warn?'var(--warn-soft)':'var(--inset)')+';color:'+(warn?'var(--warn)':'var(--sub)')+'"><div style="font-size:18px;font-weight:700">'+esc(n)+'</div><div style="font-size:11px">'+esc(it[0])+'</div></div>'; }).join('')
    + '</div><div class="note2" style="margin-top:8px">Hepsi 0 = sağlıklı. Haftalık retention/sweep düşürür; sürekli yüksekse bakım gerekir.</div>';
}
function admTechHtml(ti){
  ti = ti || {};
  const techs = Array.isArray(ti.techniques) ? ti.techniques : [];
  if (!ti.analyzedRuns) return '<div class="note2" style="margin-top:0">Henüz ölçülmüş boost yok (deploy + 7g sonra etki). Yeterli önce/sonra verisi birikince hangi tekniğin görünürlüğü artırdığı burada çıkar.</div>';
  const vb = { helps:['Artırıyor','var(--pos)'], hurts:['Düşürüyor','var(--neg)'], neutral:['Nötr','var(--sub)'], insufficient:['Yetersiz','var(--sub)'] };
  const sign = function(n){ return n > 0 ? '+'+n : ''+n; };
  const top = ti.topTechnique;
  return '<div style="display:flex;flex-wrap:wrap;gap:6px 14px;font-size:12px;margin-bottom:10px"><span style="color:var(--sub)">'+esc(ti.analyzedRuns)+' ölçülmüş boost</span><span style="color:var(--sub)">Güven: '+esc(ti.confidence || '—')+'</span>'+(top ? '<span style="color:var(--pos)">En etkili: '+esc(top.label)+' ('+esc(sign(top.marginalLift))+' p)</span>' : '')+'</div>'
    + '<div style="overflow-x:auto"><table style="width:100%;font-size:13px;border-collapse:collapse"><thead><tr style="color:var(--sub);font-size:11px;text-align:left"><th style="padding:6px 8px 6px 0">Teknik</th><th style="padding:6px 8px">Etki</th><th style="padding:6px 8px;text-align:right">Marjinal lift</th><th style="padding:6px 0;text-align:right">Var / Yok</th></tr></thead><tbody>'
    + techs.map(function(t){ const v = vb[t.verdict] || vb.insufficient; const lc = t.marginalLift > 0 ? 'var(--pos)' : t.marginalLift < 0 ? 'var(--neg)' : 'var(--sub)'; return '<tr style="border-top:1px solid var(--hair)"><td style="padding:6px 8px 6px 0">'+esc(t.label)+'</td><td style="padding:6px 8px"><span style="font-size:11px;color:'+v[1]+'">'+v[0]+'</span></td><td style="padding:6px 8px;text-align:right;color:'+lc+'">'+(t.marginalLift == null ? '—' : esc(sign(t.marginalLift))+' p')+'</td><td style="padding:6px 0;text-align:right;color:var(--sub)">'+esc(t.withCount)+' / '+esc(t.withoutCount)+'</td></tr>'; }).join('')
    + '</tbody></table></div>'+(ti.note ? '<div class="note2" style="margin-top:8px">'+esc(ti.note)+'</div>' : '');
}
// TUR-2: Workspace & Kullanıcı sekmesi yardımcıları (yeni tasarım).
function admWsHtml(workspaces){
  workspaces = Array.isArray(workspaces) ? workspaces : [];
  if (!workspaces.length) return '<div class="note2" style="margin-top:0">Workspace yok.</div>';
  const inp = 'background:var(--inset);border:1px solid var(--rule);border-radius:8px;padding:7px 10px;font-size:12px;color:var(--ink)';
  const btn = 'border:1px solid var(--rule);background:var(--card);color:var(--ink);font-size:12px';
  return '<div style="display:flex;flex-direction:column;gap:12px">'
    + workspaces.map(function(ws){
      const c = ws._count || {};
      /* ⚠️ Etiket `planAdi()`den, DEĞER ham kademe kodundan. İkisi ayrı: uç
         (`PATCH /api/admin/workspaces/:id/plan`) FREE/PRO/AGENCY bekliyor ama
         ekrana iç kademe kodu basılmaz — kural `PLAN_ADI` tanımında yazılı ve
         bu satır 08-16'ya kadar onu deliyordu (yanındaki `planAdi(ws.plan)`
         "Profesyonel" derken açılır liste "PRO" diyordu). */
      const opts = ['FREE','PRO','AGENCY'].map(function(p){ return '<option value="'+p+'"'+(ws.plan===p?' selected':'')+'>'+esc(planAdi(p))+'</option>'; }).join('');
      return '<div style="border:1px solid var(--hair);border-radius:12px;padding:14px">'
        + '<div style="display:flex;justify-content:space-between;gap:12px;align-items:flex-start"><div style="min-width:0"><div style="font-weight:600">'+esc(ws.name||'—')+'</div><div class="tiny" style="color:var(--sub);font-family:monospace;word-break:break-all">'+esc(ws.id)+'</div></div>'
        + '<div style="text-align:right;flex-shrink:0"><div style="font-size:17px;font-weight:700">'+esc(planAdi(ws.plan))+'</div><div class="tiny" style="color:var(--accent)">'+esc(c.usageEvents||0)+' kullanım</div></div></div>'
        + '<div style="display:grid;grid-template-columns:repeat(3,1fr);gap:6px;margin-top:10px">'
        + '<div style="background:var(--inset);border-radius:6px;padding:5px 8px;font-size:11px;color:var(--sub)">'+esc(c.users||0)+' kullanıcı</div>'
        + '<div style="background:var(--inset);border-radius:6px;padding:5px 8px;font-size:11px;color:var(--sub)">'+esc(c.tenants||0)+' tenant</div>'
        + '<div style="background:var(--inset);border-radius:6px;padding:5px 8px;font-size:11px;color:var(--sub)">'+esc(c.payments||0)+' ödeme</div></div>'
        /* ⚠️ Üç alanın da etiketi yoktu; yalnız placeholder vardı ve placeholder
           ETİKET DEĞİLDİR (yazmaya başlayınca kayboluyor, ekran okuyucu her
           tarayıcıda okumuyor). Görsel düzen bozulmadan `aria-label` verildi. */
        + '<form data-admin-plan-form data-workspace-id="'+esc(ws.id)+'" style="display:flex;gap:8px;margin-top:12px"><select name="plan" aria-label="Workspace planı" style="'+inp+'">'+opts+'</select><button class="btn" type="submit" style="'+btn+'">Planı güncelle</button></form>'
        + '<form data-admin-brand-form data-workspace-id="'+esc(ws.id)+'" style="display:grid;gap:8px;margin-top:8px"><div class="tiny" style="color:var(--sub)">White-label rapor markası: paylaşılabilir raporda görünür</div>'
        + '<input name="brandName" aria-label="White-label marka adı" value="'+esc(ws.brandName||'')+'" maxlength="80" placeholder="Marka adı (boş = Okami)" style="'+inp+'">'
        + '<input name="brandLogoUrl" aria-label="White-label logo adresi" value="'+esc(ws.brandLogoUrl||'')+'" maxlength="500" placeholder="Logo URL (https://...)" style="'+inp+'">'
        + '<button class="btn" type="submit" style="'+btn+';justify-self:start;padding:7px 14px">Markayı kaydet</button></form></div>';
    }).join('') + '</div>';
}
function admUsersHtml(users, selfId){
  users = Array.isArray(users) ? users : [];
  if (!users.length) return '<div class="note2" style="margin-top:0">Kullanıcı yok.</div>';
  return '<div style="overflow-x:auto"><table style="width:100%;font-size:13px;border-collapse:collapse"><thead><tr style="color:var(--sub);font-size:11px;text-align:left"><th style="padding:6px 8px 6px 0">Kullanıcı</th><th style="padding:6px 8px">Rol</th><th style="padding:6px 8px">Workspace</th><th style="padding:6px 8px">Doğrulama</th><th style="padding:6px 0;text-align:right">İşlem</th></tr></thead><tbody>'
    + users.map(function(u){
      const roleC = u.role==='ADMIN' ? 'var(--warn)' : 'var(--accent)';
      const action = u.id===selfId ? '<span class="tiny" style="color:var(--sub)">siz</span>' : '<button data-user-delete="'+esc(u.id)+'" data-user-email="'+esc(u.email)+'" class="btn" style="font-size:11px;color:var(--neg);border:1px solid var(--rule);background:var(--card)">Sil</button>';
      return '<tr style="border-top:1px solid var(--hair)"><td style="padding:7px 8px 7px 0"><div style="white-space:nowrap">'+esc(u.email)+'</div><div class="tiny" style="color:var(--sub);font-family:monospace">'+esc(u.id)+'</div></td>'
        + '<td style="padding:7px 8px"><span style="font-size:11px;color:'+roleC+'">'+esc(u.role)+'</span></td>'
        + '<td style="padding:7px 8px;color:var(--sub);white-space:nowrap">'+esc((u.workspace&&u.workspace.name)||'—')+'</td>'
        + '<td style="padding:7px 8px;color:var(--sub);white-space:nowrap">'+(u.emailVerifiedAt?dateTR(u.emailVerifiedAt):'Bekliyor')+'</td>'
        + '<td style="padding:7px 0;text-align:right;white-space:nowrap">'+action+'</td></tr>';
    }).join('') + '</tbody></table></div>';
}
function admTenantsHtml(tenants){
  tenants = Array.isArray(tenants) ? tenants : [];
  if (!tenants.length) return '<div class="note2" style="margin-top:0">Tenant yok.</div>';
  return '<div style="overflow-x:auto"><table style="width:100%;font-size:13px;border-collapse:collapse"><thead><tr style="color:var(--sub);font-size:11px;text-align:left"><th style="padding:6px 8px 6px 0">Tenant</th><th style="padding:6px 8px">Workspace</th><th style="padding:6px 8px">Sektör</th><th style="padding:6px 8px">Skor</th><th style="padding:6px 0">Durum</th></tr></thead><tbody>'
    + tenants.map(function(t){
      const sektor = esc(t.sector || t.businessType || '—') + (t.city ? ' · '+esc(t.city) : '');
      const skor = t.latestMetric ? (pct(t.latestMetric.score)+' · '+dateShortTR(t.latestMetric.scannedAt)) : '—';
      const durum = t.isActive ? '<span style="font-size:11px;color:var(--pos)">Aktif</span>' : '<span style="font-size:11px;color:var(--sub)">Pasif</span>';
      return '<tr style="border-top:1px solid var(--hair)"><td style="padding:7px 8px 7px 0"><a href="/tenant/'+esc(t.id)+'" style="color:var(--accent)">'+esc(t.name)+'</a><div class="tiny" style="color:var(--sub);max-width:280px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">'+esc(t.url)+'</div></td>'
        + '<td style="padding:7px 8px;color:var(--sub);white-space:nowrap">'+esc((t.workspace&&t.workspace.name)||'—')+'</td>'
        + '<td style="padding:7px 8px;color:var(--sub);white-space:nowrap">'+sektor+'</td>'
        + '<td style="padding:7px 8px;white-space:nowrap">'+skor+'</td>'
        + '<td style="padding:7px 0;white-space:nowrap">'+durum+'</td></tr>';
    }).join('') + '</tbody></table></div>';
}
function admDupHtml(groups){
  groups = Array.isArray(groups) ? groups : [];
  if (!groups.length) return '';
  return '<div class="card"><div class="card-h"><div><div class="t">⚠️ Cross-workspace duplicate site</div><div class="s">Aynı site birden fazla workspace\'te onboard; metrik/sonuç parçalanır</div></div></div><div style="display:flex;flex-direction:column;gap:8px">'
    + groups.map(function(g){
      return '<div style="border:1px solid var(--warn);border-radius:10px;padding:10px 12px;background:var(--warn-soft)"><div style="display:flex;justify-content:space-between;gap:10px"><div style="font-weight:600;color:var(--warn)">'+esc(g.host)+'</div><div class="tiny" style="color:var(--warn);flex-shrink:0">'+esc(g.count)+' tenant · '+esc(g.workspaceCount)+' workspace</div></div><div style="margin-top:6px;display:flex;flex-direction:column;gap:3px">'
        + (Array.isArray(g.tenants)?g.tenants:[]).map(function(t){ return '<div class="tiny" style="color:var(--sub);display:flex;align-items:center;gap:8px"><a href="/tenant/'+esc(t.id)+'" style="color:var(--accent)">'+esc(t.name||t.id)+'</a><span style="color:var(--sub);font-family:monospace">ws: '+esc(t.workspaceId||'∅')+'</span><button class="btn" data-tenant-del="'+esc(t.id)+'" data-tenant-name="'+esc(t.name||t.id)+'" style="font-size:10px;color:var(--neg);border:1px solid var(--rule);background:var(--card);padding:1px 6px;margin-left:auto">Sil</button></div>'; }).join('')
        + '</div></div>';
    }).join('') + '</div></div>';
}
function wireAdminActions(root, q){
  const screen = root.querySelector('.screen[data-screen="admin"]'); if (!screen) return;
  /* ⚠️⚠️ PLAN DEĞİŞİMİ TAHSİLATI DURDURMUYOR, OPERATÖR BUNU BİLMELİ (08-14,
     sunucu sözleşmesi `d0985b1`). Uç artık yanıtta `activeSubscription` ve
     `subscriptionLookupFailed` döndürüyor; panel yanıtı hiç okumadan "Plan
     güncellendi." basıyordu. Planı elle düşürmek yalnız ERİŞİMİ kapatıyor;
     iyzico aboneliği canlı kalıyor ve müşteriden para çekilmeye devam ediyor
     (yerelde CANCELED yazmak iyzico'yu durdurmuyor, bir sonraki webhook üstüne
     ACTIVE yazar). Uyarı kalıcı olsun diye toast DEĞİL kart içine yazılıyor;
     tahsilat uyarısı 4 saniyede kaybolmamalı.
     ⚠️ `subscriptionLookupFailed` ayrı bir cümle: "abonelik yok" ile "abonelik
        durumunu okuyamadık" aynı şey değil. */
  screen.querySelectorAll('[data-admin-plan-form]').forEach(function(form){
    form.onsubmit = async function(e){ e.preventDefault(); const plan = new FormData(form).get('plan'); const b = form.querySelector('button'); b.disabled = true;
      /* ⚠️ UYARI EKRANIN KÖKÜNE BASILIYOR, formun yanına DEĞİL: hemen ardından
         çağrılan `loadAdminOverview` `#admWs` gövdesini komple yeniden yazıyor
         ve form da onun içinde, yani formun yanındaki uyarı bir saniye sonra
         silinirdi. Ekran kökü o yenilemede yerinde kalıyor. */
      const uyar = function(metin, ton){
        const kok = screen;
        const eski = kok.querySelector('#admPlanUyari');
        if (eski) eski.remove();
        const p = document.createElement('div');
        p.id = 'admPlanUyari';
        p.className = 'note2';
        p.setAttribute('role', 'alert');
        p.style.cssText = 'margin:0 0 14px;border:1px solid currentColor;border-radius:12px;padding:12px 14px;color:'+(ton === 'neg' ? 'var(--neg)' : 'var(--warn)');
        p.textContent = metin + ' ';
        const kapat = document.createElement('button');
        kapat.type = 'button';
        kapat.textContent = 'Kapat';
        kapat.style.cssText = 'background:none;border:0;padding:0 0 0 6px;color:inherit;font:inherit;text-decoration:underline;cursor:pointer';
        kapat.onclick = function(){ p.remove(); };
        p.appendChild(kapat);
        kok.insertBefore(p, kok.firstChild);
      };
      try {
        const r = await api('/api/admin/workspaces/'+form.dataset.workspaceId+'/plan', { method:'PATCH', body:{ plan } });
        toast('Plan güncellendi.','ok');
        const ab = r && r.activeSubscription;
        if (ab){
          uyar('Plan değişti ama iyzico aboneliği hâlâ canlı, tahsilat sürüyor'
            + (ab.status ? ' (durum: '+ab.status+')' : '')
            + (ab.subscriptionReferenceCode ? ' · ref: '+ab.subscriptionReferenceCode : '')
            + '. Aboneliği iyzico tarafında da iptal etmen gerekiyor.', 'neg');
        } else if (r && r.subscriptionLookupFailed){
          uyar('Plan değişti; abonelik durumu okunamadı, tahsilat sürüyor olabilir. iyzico tarafını elle kontrol et.', 'warn');
        }
        loadAdminOverview(root, q);
      }
      catch(err){ toast(err.message,'error'); b.disabled = false; } };
  });
  screen.querySelectorAll('[data-admin-brand-form]').forEach(function(form){
    form.onsubmit = async function(e){ e.preventDefault(); const fd = new FormData(form); const b = form.querySelector('button'); b.disabled = true;
      try { await api('/api/admin/workspaces/'+form.dataset.workspaceId+'/brand', { method:'PATCH', body:{ brandName:fd.get('brandName'), brandLogoUrl:fd.get('brandLogoUrl') } }); toast('Marka kaydedildi.','ok'); loadAdminOverview(root, q); }
      catch(err){ toast(err.message,'error'); b.disabled = false; } };
  });
  screen.querySelectorAll('[data-user-delete]').forEach(function(b){
    b.onclick = async function(){ const email = b.dataset.userEmail || b.dataset.userDelete;
      if (!confirm('"'+email+'" hesabı kalıcı silinecek. Geri alınamaz.\n\nDevam?')) return; b.disabled = true;
      try { await api('/api/admin/users/'+b.dataset.userDelete, { method:'DELETE' }); toast('Kullanıcı silindi.','ok'); loadAdminOverview(root, q); }
      catch(err){ toast(err.message,'error'); b.disabled = false; } };
  });
  screen.querySelectorAll('[data-tenant-del]').forEach(function(b){
    b.onclick = async function(){ const name = b.dataset.tenantName || b.dataset.tenantDel;
      if (!confirm('"'+name+'" sitesi ve tüm tarama/boost verisi KALICI silinecek. Geri alınamaz.\n\nDevam?')) return; b.disabled = true;
      try { await api('/api/tenants/'+encodeURIComponent(b.dataset.tenantDel), { method:'DELETE' }); toast('Site silindi.','ok'); loadAdminOverview(root, q); }
      catch(err){ toast(err.message,'error'); b.disabled = false; } };
  });
}
// TUR-3: Operasyon + Güvenlik yardımcıları (yeni tasarım).
function admStatusBadge(status){
  /* ⚠️ SKIPPED BİLEREK LİSTEDE YOK → varsayılan `--sub` (nötr). Atlanan iş bir
     arıza değil, plan/kota kararı; kırmızı ya da amber vermek operatörü de
     yanlış yönlendirirdi (`services/queue/jobSkip.js` aynı gerekçeyle
     `errorLog` yazmıyor). */
  const m = { FAILED:'var(--neg)', PAUSED:'var(--warn)', PENDING:'var(--warn)', PAID:'var(--pos)', ACTIVE:'var(--accent)', COMPLETED:'var(--pos)' };
  return m[status] || 'var(--sub)';
}
/* Ham iş durumunun Türkçe karşılığı; bilinmeyen değer OLDUĞU GİBİ basılıyor.
   ⚠️ Burada ham basmak BİLİNÇLİ (panelin geri kalanındaki kuralın tersi): bu
      liste ADMIN ekranında ve operatörün gördüğü sabit, veritabanındaki değerle
      birebir eşleşmeli. Yeni bir enum değeri eklendiğinde ekranda görünsün,
      sessizce "Bilinmiyor"a düşmesin.
   ⚠️ `SKIPPED` 08-14'te eklendi (`prisma/schema.prisma` → JobStatus). */
const ADM_DURUM_ETIKETI = {
  PENDING: 'Kuyrukta', ACTIVE: 'İşleniyor', COMPLETED: 'Tamamlandı',
  FAILED: 'Başarısız', PAUSED: 'Duraklatıldı', SKIPPED: 'Atlandı', PAID: 'Ödendi',
};
function admDurumEtiketi(status){
  const k = String(status || '').trim();
  return ADM_DURUM_ETIKETI[k] || k || '—';
}
function admJobsHtml(jobs){
  jobs = Array.isArray(jobs) ? jobs : [];
  if (!jobs.length) return '<div class="note2" style="margin-top:0">Hatalı/duraklatılmış job yok.</div>';
  return '<div style="display:flex;flex-direction:column;gap:8px">'+jobs.map(function(j){
    return '<div style="border:1px solid var(--hair);border-radius:10px;padding:10px 12px"><div style="display:flex;justify-content:space-between;gap:10px"><div style="min-width:0"><div style="font-size:13px">'+esc(operationLabel(j.jobType))+'</div><div class="tiny" style="color:var(--sub);overflow:hidden;text-overflow:ellipsis;white-space:nowrap">'+esc((j.tenant&&j.tenant.name)||isBaglamEtiketi(j.context)||j.tenantId||'—')+' · '+esc((j.workspace&&j.workspace.name)||'—')+'</div></div><span style="font-size:11px;color:'+admStatusBadge(j.status)+';flex-shrink:0" title="'+esc(j.status||'')+'">'+esc(admDurumEtiketi(j.status))+'</span></div>'+(j.errorLog?'<div style="margin-top:6px;font-size:12px;color:var(--neg);background:var(--inset);border-radius:8px;padding:6px 10px;word-break:break-word">'+esc(String(j.errorLog).slice(0,400))+'</div>':'')+'<div class="tiny" style="color:var(--sub);margin-top:6px">'+dateTR(j.updatedAt)+'</div></div>';
  }).join('')+'</div>';
}
function admPaymentsHtml(payments){
  payments = Array.isArray(payments) ? payments : [];
  if (!payments.length) return '<div class="note2" style="margin-top:0">İzlenecek başarısız/bekleyen ödeme yok.</div>';
  return '<div style="display:flex;flex-direction:column;gap:8px">'+payments.map(function(p){
    return '<div style="border:1px solid var(--hair);border-radius:10px;padding:10px 12px"><div style="display:flex;justify-content:space-between;gap:10px"><div style="min-width:0"><div style="font-size:13px">'+esc((p.workspace&&p.workspace.name)||p.workspaceId)+'</div><div class="tiny" style="color:var(--sub);overflow:hidden;text-overflow:ellipsis;white-space:nowrap">'+esc(p.packageId)+' · '+esc(p.providerRef||p.id)+'</div></div><span style="font-size:11px;color:'+admStatusBadge(p.status)+';flex-shrink:0">'+esc(p.status)+'</span></div><div style="margin-top:6px;display:flex;flex-wrap:wrap;gap:8px;font-size:11px;color:var(--sub)"><span>'+tryPrice(p.amount,p.currency||'TRY')+'</span>'+(p.planGranted?'<span>'+esc(p.planGranted)+' plan</span>':'')+'<span>'+dateTR(p.paidAt||p.createdAt)+'</span></div></div>';
  }).join('')+'</div>';
}
function admScansHtml(scans){
  scans = Array.isArray(scans) ? scans : [];
  if (!scans.length) return '<div class="note2" style="margin-top:0">Tarama kaydı yok.</div>';
  return '<div style="display:flex;flex-direction:column;gap:6px">'+scans.slice(0,12).map(function(s){
    return '<div style="display:flex;justify-content:space-between;gap:10px;border:1px solid var(--hair);border-radius:10px;padding:7px 12px"><div style="min-width:0"><div style="font-size:13px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">'+esc((s.tenant&&s.tenant.name)||s.tenantId)+'</div><div class="tiny" style="color:var(--sub)">'+esc((s.tenant&&s.tenant.workspace&&s.tenant.workspace.name)||'—')+' · '+dateTR(s.scannedAt)+'</div></div><div style="font-weight:600;flex-shrink:0">'+pct(s.score)+'</div></div>';
  }).join('')+'</div>';
}
function admUsageHtml(logs){
  logs = Array.isArray(logs) ? logs : [];
  if (!logs.length) return '<div class="note2" style="margin-top:0">Kullanım hareketi yok.</div>';
  return '<div style="display:flex;flex-direction:column;gap:6px">'+logs.slice(0,12).map(function(l){
    return '<div style="display:flex;justify-content:space-between;gap:10px;border:1px solid var(--hair);border-radius:10px;padding:7px 12px"><div style="min-width:0"><div style="font-size:13px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">'+esc((l.workspace&&l.workspace.name)||l.workspaceId)+'</div><div class="tiny" style="color:var(--sub)">'+esc(operationLabel(l.operation))+' · '+esc(l.reason||'')+' · '+dateTR(l.createdAt)+'</div></div><div style="font-weight:600;color:var(--pos);flex-shrink:0">'+esc(l.amount)+' kullanım</div></div>';
  }).join('')+'</div>';
}
function admDlqRowsHtml(jobs){
  jobs = Array.isArray(jobs) ? jobs : [];
  if (!jobs.length) return '<div class="note2" style="margin-top:0">Park edilmiş (dead-letter) iş yok. 🎉</div>';
  return '<div style="display:flex;flex-direction:column;gap:8px">'+jobs.map(function(j){
    const who = j.tenantId||j.url||j.workspaceId||'—';
    return '<div style="border:1px solid var(--hair);border-radius:10px;padding:10px 12px"><div style="display:flex;justify-content:space-between;gap:10px"><div style="min-width:0"><div style="font-size:13px">'+esc(dlqOriginLabel(j.originQueue))+(j.scheduled?' <span class="tiny" style="color:var(--accent)">· zamanlanmış</span>':'')+'</div><div class="tiny" style="color:var(--sub);overflow:hidden;text-overflow:ellipsis;white-space:nowrap">'+esc(who)+(j.competitorId?' · rakip: '+esc(j.competitorId):'')+'</div></div><span class="tiny" style="color:var(--sub);flex-shrink:0">'+dateTR(j.parkedAt||j.failedAt)+'</span></div>'+(j.reason?'<div style="margin-top:6px;font-size:12px;color:var(--warn);background:var(--warn-soft);border-radius:8px;padding:6px 10px;word-break:break-word">'+esc(String(j.reason).slice(0,400))+'</div>':'')+'<div style="margin-top:8px;display:flex;gap:8px"><button data-dlq-replay="'+esc(j.id)+'" class="btn" style="font-size:12px;color:var(--pos);border:1px solid var(--rule);background:var(--card)">Yeniden çalıştır</button><button data-dlq-discard="'+esc(j.id)+'" class="btn" style="font-size:12px;color:var(--neg);border:1px solid var(--rule);background:var(--card)">Sil</button></div></div>';
  }).join('')+'</div>';
}
function admAuditHtml(logs){
  logs = Array.isArray(logs) ? logs : [];
  if (!logs.length) return '<div class="note2" style="margin-top:0">Henüz denetim kaydı yok.</div>';
  const danger = ['login_failed','account_delete','admin_user_delete','logout_all','login_locked'];
  return '<div style="display:flex;flex-direction:column">'+logs.map(function(l){
    const c = danger.indexOf(l.action)>=0 ? 'var(--neg)' : 'var(--accent)';
    return '<div style="display:flex;justify-content:space-between;gap:10px;font-size:12px;border-bottom:1px solid var(--hair);padding:6px 0"><span style="display:flex;gap:8px;min-width:0;align-items:center"><span style="font-size:10px;color:'+c+'">'+esc(l.action)+'</span><span style="color:var(--sub);overflow:hidden;text-overflow:ellipsis;white-space:nowrap">'+esc((l.meta&&l.meta.email)||l.userId||'—')+(l.ip?' · '+esc(l.ip):'')+'</span></span><span style="color:var(--sub);flex-shrink:0">'+esc(timeAgo(l.createdAt))+'</span></div>';
  }).join('')+'</div>';
}
async function loadAdminDlqNew(root){
  const host = root.querySelector('#admDlq'); if (!host) return;
  try {
    const data = await api('/api/admin/dlq'); const jobs = data.jobs||[]; const count = data.count ?? jobs.length;
    host.innerHTML = '<div class="tiny" style="color:var(--sub);margin-bottom:8px">'+esc(String(count))+' park edilmiş iş</div>'+admDlqRowsHtml(jobs);
    /* ⚠️⚠️ 409 = REPLAY ATLANDI, HATA DEĞİL (08-14 sunucu değişikliği). `services/
       queue/dlq.js` replay'i plan/kota kapısından geçiriyor ve kapı kapalıysa
       `DLQ_REPLAY_SKIPPED` + 409 dönüyor; İŞ DLQ'DA KALIYOR. Kırmızı "error"
       toast'ı operatöre "sistem patladı" dedirtiyordu ve daha kötüsü, iş
       listeden düşmediği hâlde ne olduğu söylenmiyordu. Sebep sunucunun
       cümlesinden geliyor (panel kendi metnini uydurmuyor) ve liste yeniden
       yükleniyor: kayıt hâlâ orada, operatör bunu görüyor. */
    host.querySelectorAll('[data-dlq-replay]').forEach(function(b){ b.onclick = async function(){ b.disabled=true; try { const r = await api('/api/admin/dlq/'+encodeURIComponent(b.dataset.dlqReplay)+'/replay', { method:'POST' }); toast('İş yeniden kuyruğa alındı'+(r.newJobId?' (#'+r.newJobId+')':'')+'.','ok'); loadAdminDlqNew(root); } catch(err){ const atlandi = err.code === 'DLQ_REPLAY_SKIPPED' || err.status === 409; toast(atlandi ? (err.message||'Replay atlandı.')+' İş DLQ\'da kaldı.' : err.message, atlandi ? 'info' : 'error'); if (atlandi) loadAdminDlqNew(root); else b.disabled=false; } }; });
    host.querySelectorAll('[data-dlq-discard]').forEach(function(b){ b.onclick = async function(){ if(!confirm('Bu park edilmiş iş kalıcı silinsin mi? (replay yapılmaz)')) return; b.disabled=true; try { await api('/api/admin/dlq/'+encodeURIComponent(b.dataset.dlqDiscard), { method:'DELETE' }); toast('İş silindi.','ok'); loadAdminDlqNew(root); } catch(err){ toast(err.message,'error'); b.disabled=false; } }; });
  } catch(err){ host.innerHTML = '<div class="note2" style="margin-top:0;color:var(--warn)">DLQ yüklenemedi: '+esc(err.message)+'</div>'; }
}
async function loadAdminAuditNew(root){
  const host = root.querySelector('#admAudit'); if (!host) return;
  try { const data = await api('/api/admin/audit-logs?limit=50'); host.innerHTML = admAuditHtml(data.logs||[]); }
  catch(err){ host.innerHTML = '<div class="note2" style="margin-top:0;color:var(--warn)">Denetim kaydı yüklenemedi: '+esc(err.message)+'</div>'; }
}
async function bindAdmin(root){
  if (store.role !== 'ADMIN') return;
  const screen = root.querySelector('.screen[data-screen="admin"]');
  if (!screen) return;
  const sf = screen.querySelector('#admSearch');
  if (sf && !sf.dataset.wired){ sf.dataset.wired = '1'; sf.onsubmit = function(e){ e.preventDefault(); loadAdminOverview(root, new FormData(e.target).get('q') || ''); }; }
  loadAdminOverview(root, '');
}
async function loadAdminOverview(root, q){
  const screen = root.querySelector('.screen[data-screen="admin"]'); if (!screen) return;
  const stHost = screen.querySelector('#admStats'); if (stHost) stHost.innerHTML = spinner('Yükleniyor…');
  let data;
  try { data = await api('/api/admin/overview'+(q ? ('?q='+encodeURIComponent(q)) : '')); }
  catch(err){ if (stHost) stHost.innerHTML = '<div class="note2" style="margin-top:0;color:var(--warn)">'+esc(err.message || 'Yüklenemedi')+'</div>'; return; }
  if (stHost) stHost.innerHTML = admStatsHtml(data.stats);
  const hHost = screen.querySelector('#admHealth'); if (hHost) hHost.innerHTML = admHealthHtml(data.dataHealth);
  const tHost = screen.querySelector('#admTech'); if (tHost) tHost.innerHTML = admTechHtml(data.techniqueImpact);
  // TUR-2: Workspace & Kullanıcı
  const dupHost = screen.querySelector('#admDupWrap'); if (dupHost) dupHost.innerHTML = admDupHtml(data.duplicateUrlGroups);
  const wsHost = screen.querySelector('#admWs'); if (wsHost) wsHost.innerHTML = admWsHtml(data.workspaces);
  const usHost = screen.querySelector('#admUsers'); if (usHost) usHost.innerHTML = admUsersHtml(data.users, currentUserId());
  const tnHost = screen.querySelector('#admTenants'); if (tnHost) tnHost.innerHTML = admTenantsHtml(data.tenants);
  // TUR-3: Operasyon (overview verisi) + DLQ/audit (ayrı uçlar, tembel)
  const jHost = screen.querySelector('#admJobs'); if (jHost) jHost.innerHTML = admJobsHtml(data.jobs);
  const pHost = screen.querySelector('#admPayments'); if (pHost) pHost.innerHTML = admPaymentsHtml(data.payments);
  const scHost = screen.querySelector('#admScans'); if (scHost) scHost.innerHTML = admScansHtml(data.recentScans);
  const uHost = screen.querySelector('#admUsage'); if (uHost) uHost.innerHTML = admUsageHtml(data.recentUsage);
  wireAdminActions(root, q);
  loadAdminDlqNew(root);
  loadAdminAuditNew(root);
}

function bindAccount(root, me){
  /* ⚠️⚠️ VERİ YOKLUĞU ≠ "DOĞRULANMAMIŞ" (08-14 düzeltmesi). `wireOverviewData`
     `/api/auth/me` çağrısını `.catch(()=>null)` ile yutuyor; `me` null gelince
     burada `user = {}` oluyordu ve aşağıdaki `Boolean(user.emailVerifiedAt)`
     false çıkıyordu → doğrulanmış kullanıcıya KIRMIZI "Doğrulanmadı" rozeti.
     Aynı boşluk profil alanlarını da boş "kaydedilebilir" hâlde bırakıyordu.
     Çözüm: `me` yoksa Profil/Ayarlar kartlarına HİÇ dokunma. */
  /* ⚠️⚠️ AMA SESSİZCE DÖNMEK DE YANLIŞTI (08-14, ikinci tur). `bindAccount`
     hiçbir şey FIRLATMADIĞI için `_bind('account', …)` sarmalayıcısı bandı
     tetikleyemiyordu: `/api/auth/me` 429 (dashboard limiter 100/dk; tek bir
     `wireOverviewData` turu 10+ istek atıyor ve ekranda 13 "Tekrar dene"
     girişi var), 5xx ya da ağ kesintisi olduğunda Profil ve Ayarlar
     SESSİZCE ÖLÜYORDU: boş alanlar, ölü "Hesabı sil"/"Değişiklikleri
     kaydet"/"İptal", JS ile gizlenmesi gereken iki kapak düğmesi GÖRÜNÜR,
     Ayarlar'da 11 düğme ve 5 alan bağsız. Toplam ~25 ölü kontrol ve hiçbir
     yerde sebep yok.
     ⚠️ Desen `bindSeo`/`bindBilling` ile aynı: ekrana dürüst bir "alınamadı"
        kutusu + "Tekrar dene" bas, kontrolleri kapat, SONUNDA reddet.
     ⚠️ `.backbtn` ve alt sekme düğmeleri KAPATILMIYOR: kullanıcıyı ekranda
        hapsetmek arızayı büyütür. */
  if (!me){
    const st0 = root.querySelector('.screen[data-screen="settings"] .greet .sub');
    if (st0) st0.textContent = 'Güvenlik, bildirim ve ekip tercihleri';
    ['profile', 'settings'].forEach(function(ad){
      const ekran = root.querySelector('.screen[data-screen="'+ad+'"]');
      if (!ekran) return;
      const govde = ekran.querySelector('.screen-body');
      if (govde && !govde.querySelector('.hesap-hata')){
        govde.insertAdjacentHTML('afterbegin',
          '<div class="card hesap-hata" style="display:flex;align-items:center;justify-content:space-between;gap:12px;padding:14px 18px">'
          + '<span style="font-size:13px;color:var(--sub)"><b style="color:var(--ink)">Hesap bilgileri alınamadı.</b> '
          + 'Bu bölümdeki alanlar ve düğmeler bu yüzden kapalı; yanlış bilgiyle kayıt yapmanı istemiyoruz.</span>'
          + '<button type="button" class="btn btn-ink hesap-tekrar" style="flex:none">Tekrar dene</button></div>');
      }
      ekran.querySelectorAll('button, input, textarea, select').forEach(function(el){
        if (el.classList.contains('hesap-tekrar') || el.classList.contains('backbtn') || el.classList.contains('subnav-item')) return;
        el.disabled = true;
      });
      // Kapak düğmeleri normalde JS ile gizleniyor; `me` yokken görünür kalıyorlardı.
      ekran.querySelectorAll('.cover-btns .cbtn').forEach(function(b){ b.style.display = 'none'; });
    });
    root.querySelectorAll('.hesap-tekrar').forEach(function(b){
      b.onclick = function(){ wireOverviewData(); };
    });
    throw new Error('Hesap bilgileri alınamadı (/api/auth/me yanıt vermedi)');
  }
  /* Önceki turdan kalmış hata kutusu varsa temizle: bu tur veri geldi. */
  root.querySelectorAll('.hesap-hata').forEach(function(k){ k.remove(); });
  ['profile', 'settings'].forEach(function(ad){
    const ekran = root.querySelector('.screen[data-screen="'+ad+'"]');
    if (ekran) ekran.querySelectorAll('button[disabled], input[disabled], textarea[disabled], select[disabled]').forEach(function(el){ el.disabled = false; });
  });
  const user = (me && me.user) || me || {};
  // ===== PROFİL =====
  const pf = root.querySelector('.screen[data-screen="profile"]');
  if (pf){
    const inputs = pf.querySelectorAll('.set-field input.input');
    const parts = String(user.name||'').trim().split(/\s+/).filter(Boolean);
    if (inputs[0]){ inputs[0].value = parts[0] || ''; }
    if (inputs[1]){ inputs[1].value = parts.slice(1).join(' '); }
    if (inputs[2]){ inputs[2].value = user.username || ''; inputs[2].readOnly = false; inputs[2].placeholder = 'kullanici-adi'; }
    const bio = pf.querySelector('#bioField');
    const bioCount = pf.querySelector('#bioCount');
    const updBio = function(){ if (bio && bioCount) bioCount.textContent = (160 - bio.value.length) + ' karakter kaldı'; };
    if (bio){ bio.value = user.bio || ''; bio.readOnly = false; bio.placeholder = 'Kısa biyografi (en fazla 160 karakter)'; bio.oninput = updBio; updBio(); }
    // Avatar (profil görseli) — URL tabanlı (yükleme altyapısı yok; brandLogoUrl deseni). pavatar tıkla→URL gir.
    let avatarState = user.avatarUrl || '';
    const pav = pf.querySelector('.pavatar');
    const paintAvatar = function(){ if(!pav) return; const up=pav.querySelector('.av-up'); if(avatarState){ pav.style.backgroundImage='url("'+avatarState.replace(/["')]/g,'')+'")'; pav.style.backgroundSize='cover'; pav.style.backgroundPosition='center'; pav.classList.add('has-img'); if(up) up.style.display='none'; } else { pav.style.backgroundImage=''; pav.classList.remove('has-img'); if(up) up.style.display=''; } };
    paintAvatar();
    if (pav && !pav.dataset.wired){ pav.dataset.wired='1'; pav.style.cursor='pointer'; pav.title='Profil görseli adresi (URL) ekle/değiştir';
      pav.onclick = function(){ const v = prompt('Profil görseli adresi (http(s) URL); boş bırak = kaldır:', avatarState); if(v===null) return; avatarState = v.trim(); paintAvatar(); }; }
    // Kapak foto cbtn'leri: depolama alanı yok → gizle (kozmetik; yanıltıcı ölü buton bırakma)
    pf.querySelectorAll('.cover-btns .cbtn').forEach(function(b){ b.style.display='none'; });
    const delBtn = pf.querySelector('.btn-danger');
    if (delBtn && !delBtn.dataset.wired){ delBtn.dataset.wired='1'; delBtn.onclick = async function(){
      const pw = prompt('Hesabını kalıcı silmek için parolanı gir:'); if (!pw) return;
      if (!confirm('Hesabın ve (tek kullanıcıysan) tüm verilerin KALICI silinecek. Geri alınamaz.\n\nDevam?')) return;
      try { await api('/api/auth/me', { method:'DELETE', body:{ password: pw } }); toast('Hesabınız silindi.','ok'); store.clear(); navigate('/login',{ replace:true }); }
      catch(err){ toast(err.message,'error'); }
    }; }
    const saveBtn = pf.querySelector('.btn-ink');
    if (saveBtn && !saveBtn.dataset.wired){ saveBtn.dataset.wired='1'; saveBtn.onclick = async function(){
      const nm = [inputs[0]&&inputs[0].value, inputs[1]&&inputs[1].value].map(function(s){ return (s||'').trim(); }).filter(Boolean).join(' ');
      const un = inputs[2] ? inputs[2].value.trim() : '';
      const bo = bio ? bio.value.trim() : '';
      saveBtn.disabled = true;
      try {
        const r = await api('/api/auth/me', { method:'PATCH', body:{ name: nm, username: un, bio: bo, avatarUrl: avatarState } });
        if (r && r.user){ user.name = r.user.name; user.username = r.user.username; user.bio = r.user.bio; user.avatarUrl = r.user.avatarUrl;
          const tav=document.querySelector('#profileBtn .av'); if(tav){ if(user.avatarUrl){ tav.textContent=''; tav.style.backgroundImage='url("'+String(user.avatarUrl).replace(/["')]/g,'')+'")'; tav.style.backgroundSize='cover'; tav.style.backgroundPosition='center'; } else { tav.style.backgroundImage=''; tav.textContent=personInitials(user.name||user.email); } } }
        toast('Profil güncellendi.','ok');
      } catch(err){ toast(err.message,'error'); }
      finally { saveBtn.disabled = false; }
    }; }
    const cancelBtn = Array.prototype.find.call(pf.querySelectorAll('.btn'), function(b){ return b.textContent.trim()==='İptal'; });
    if (cancelBtn && !cancelBtn.dataset.wired){ cancelBtn.dataset.wired='1'; cancelBtn.onclick = function(){
      if (inputs[0]) inputs[0].value = parts[0]||'';
      if (inputs[1]) inputs[1].value = parts.slice(1).join(' ');
      if (inputs[2]) inputs[2].value = user.username||'';
      if (bio){ bio.value = user.bio||''; updBio(); }
      avatarState = user.avatarUrl||''; paintAvatar();
    }; }
  }
  // ===== AYARLAR =====
  const st = root.querySelector('.screen[data-screen="settings"]');
  if (!st) return;
  const sub = st.querySelector('.greet .sub');
  // 08-15: iç kademe (PRO) değil paket adı; gerekçe `paketEtiketi` tanımında.
  if (sub) { const pe = paketEtiketi(user); sub.innerHTML = 'Güvenlik, bildirim ve ekip tercihleri · <b>'+esc(user.name||user.email||'Hesap')+(pe?' · '+esc(pe):'')+'</b>'; }
  const guv = st.querySelector('.vis-sub[data-sub="guvenlik"]');
  if (guv){
    const cards = guv.querySelectorAll('.card');
    const emailInput = guv.querySelector('input[type="email"]'); if (emailInput){ emailInput.value = user.email||''; emailInput.readOnly = true; }
    /* ——— E-POSTA KARTI: DOĞRULAMA DURUMU + GERÇEK AKSİYON ———
       ⚠️⚠️ BU KART ÖLÜYDÜ: düğme yalnız "E-posta değiştirme yakında." toast'ı
          basıyordu ve kart doğrulama hakkında hiçbir şey söylemiyordu. Panel
          08-14'te doğrulama beklemeden açıldığı için (bkz. middleware/auth.js)
          kullanıcının "doğruladım mı, doğrulamazsam ne olmaz" sorusunun
          cevabını görebileceği tek yer burası kaldı.
       ⚠️ E-POSTA DEĞİŞTİRME HÂLÂ YOK ve uydurulmuyor: `updateMe` e-postayı
          bilerek dışarıda bırakıyor (değişim yeniden doğrulama akışı ister).
          Alan salt-okunur kalıyor; düğme artık var olan bir uca bağlı.
       ⚠️ Metin doğrulanmamış hâlde NE OLMADIĞINI somut söylüyor; genel bir
          "lütfen doğrulayın" cümlesi kullanıcıya hiçbir şey anlatmıyordu. */
    if (cards[0] && !cards[0].dataset.wired){
      cards[0].dataset.wired='1';
      const dogrulandi = Boolean(user.emailVerifiedAt);
      const bas = cards[0].querySelector('.card-h .t');
      if (bas && !bas.querySelector('.eposta-rozet')){
        bas.insertAdjacentHTML('beforeend',
          '<span class="eposta-rozet" style="margin-left:10px; font-size:11px; font-weight:700; letter-spacing:.02em;'
          + ' padding:3px 9px; border-radius:999px; vertical-align:middle;'
          + (dogrulandi
            ? ' color:var(--pos); background:var(--pos-soft);">Doğrulandı'
            : ' color:var(--neg); background:var(--neg-soft);">Doğrulanmadı')
          + '</span>');
      }
      const alt = cards[0].querySelector('.card-h .s');
      if (alt){
        alt.textContent = dogrulandi
          ? 'Girişte ve bildirimlerde kullanılır. Adresin doğrulandı.'
          : 'Girişte ve bildirimlerde kullanılır. Adresin henüz doğrulanmadı: paneli kullanabilirsin ama şifre değiştirme, iki adımlı doğrulama, ekip daveti ve hesap silme doğrulama isteyecek.';
      }
      const b = cards[0].querySelector('.btn-ink');
      if (b){
        if (dogrulandi){
          b.style.display = 'none';
        } else {
          b.textContent = 'Doğrulama bağlantısını gönder';
          b.onclick = async function(){
            b.disabled = true;
            try {
              /* ⚠️ `auth:false` — uç public (authLimiter'lı) ve yanıtı bilerek
                 nötr: adres kayıtlı değilse bile aynı mesajı döner. */
              await api('/api/auth/resend-verification', { method:'POST', auth:false, body:{ email: user.email } });
              toast('Doğrulama bağlantısı ' + (user.email||'adresine') + ' gönderildi.', 'ok');
            } catch(err){ toast(err.message,'error'); }
            finally { b.disabled = false; }
          };
        }
      }
    }
    if (cards[1] && !cards[1].dataset.wired){ cards[1].dataset.wired='1';
      const btn = cards[1].querySelector('.btn-ink');
      if (btn) btn.onclick = async function(){
        const pws = cards[1].querySelectorAll('input[type="password"]');
        const cur = pws[0]&&pws[0].value, nw = pws[1]&&pws[1].value, rp = pws[2]&&pws[2].value;
        if (!cur || !nw){ toast('Mevcut ve yeni şifre gerekli.','error'); return; }
        if (nw !== rp){ toast('Yeni şifreler eşleşmiyor.','error'); return; }
        btn.disabled = true;
        try { await api('/api/auth/change-password', { method:'POST', body:{ currentPassword:cur, newPassword:nw } }); toast('Şifre güncellendi.','ok'); pws.forEach(function(p){ p.value=''; }); }
        catch(err){ toast(err.message,'error'); } finally { btn.disabled = false; }
      };
    }
    if (cards[2]) bind2fa(cards[2], user);
    /* ⚠️ 08-12: BURADA SAHTE CİHAZ SATIRLARI JS İLE SİLİNİYORDU
       (`.team-row` remove + yerine not ekleme). Sorun şuydu: temizlik yalnız
       OTURUM AÇILDIKTAN sonra çalışıyordu, oturumsuz iskelette uydurma
       "iPhone · Safari · 2 gün önce" satırı ekranda duruyordu ve kullanıcı
       onu gördü. Sahte satırlar markup'tan tamamen çıkarıldı, not da statik
       hâle geldi; burada yalnız düğmeyi bağlamak kaldı.
       ⚠️ Kural: sahteyi JS ile GİZLEME, markup'a hiç yazma. */
    if (cards[3] && !cards[3].dataset.wired){ cards[3].dataset.wired='1';
      const lo = cards[3].querySelector('#oturumlariKapat') || cards[3].querySelector('.btn');
      if (lo) lo.onclick = async function(){
        if (!confirm('Bu hesabın TÜM cihazlardaki oturumları kapatılacak (bu cihaz dâhil).\n\nDevam edilsin mi?')) return;
        try { await api('/api/auth/logout-all', { method:'POST' }); toast('Tüm oturumlar kapatıldı. Tekrar giriş yapın.','ok'); }
        catch(err){ toast(err.message,'error'); }
        store.clear(); navigate('/login', { replace:true });
      };
    }
  }
  const bilSub = st.querySelector('.vis-sub[data-sub="bildirim"]');
  if (bilSub && !bilSub.dataset.wired){ bilSub.dataset.wired='1';
    const prefs = (user.notificationPrefs && typeof user.notificationPrefs==='object') ? user.notificationPrefs : {};
    const nkeys = ['weeklyReport','anomalyAlerts','boostVerified','productUpdates'];
    const sws = bilSub.querySelectorAll('.switch[data-switch]');
    const readState = function(){ const o={}; sws.forEach(function(sw,i){ if(nkeys[i]) o[nkeys[i]] = sw.classList.contains('on'); }); return o; };
    sws.forEach(function(sw,i){
      const k = nkeys[i]; if(!k) return;
      const on = k==='productUpdates' ? (prefs[k]===true) : (prefs[k]!==false);
      sw.classList.toggle('on', on);
      sw.onclick = async function(){
        sw.classList.toggle('on');
        try { const r = await api('/api/auth/me',{ method:'PATCH', body:{ notificationPrefs: readState() } }); if(r&&r.user) user.notificationPrefs=r.user.notificationPrefs; toast('Bildirim tercihi kaydedildi.','ok'); }
        catch(err){ sw.classList.toggle('on'); toast(err.message||'Kaydedilemedi','error'); }
      };
    });
    const bilCard = bilSub.querySelector('.card');
    if (bilCard && !bilCard.querySelector('.bil-note')) bilCard.insertAdjacentHTML('beforeend','<div class="note2 bil-note">Tercihler anında kaydedilir. "Haftalık rapor" kapalıysa pazartesi pilot e-postası sana gönderilmez.</div>');
  }
  const ekipSub = st.querySelector('.vis-sub[data-sub="ekip"]');
  if (ekipSub && !ekipSub.dataset.wired){ ekipSub.dataset.wired='1';
    const cards = ekipSub.querySelectorAll('.card');
    const teamCard = cards[0];
    if (teamCard){
      const inv = teamCard.querySelector('.btn-ink');
      if (inv) inv.onclick = async function(){ const email = prompt('Davet edilecek e-posta adresi:'); if (!email) return; try { await api('/api/auth/invite', { method:'POST', body:{ email } }); toast('Davet gönderildi.','ok'); } catch(err){ toast(err.message,'error'); } };
      // sahte üye satırları → gerçek "siz" + dürüst not (ekip-liste ucu henüz yok)
      teamCard.querySelectorAll('.team-row').forEach(function(r){ r.remove(); });
      // 08-15: iç kademe (PRO) değil paket adı; gerekçe `paketEtiketi` tanımında.
      const tsub = teamCard.querySelector('.card-h .s'); if (tsub) { const pe = paketEtiketi(user); tsub.textContent = pe ? (pe+' paketi') : 'Ekip yönetimi'; }
      const ini = personInitials(user.name||user.email);
      teamCard.querySelector('.card-h').insertAdjacentHTML('afterend', '<div class="team-row"><span class="tav">'+esc(ini)+'</span><div class="ti"><b>'+esc(user.name||'Sen')+' (sen)</b><span>'+esc(user.email||'')+'</span></div><span class="badge no" style="padding:2px 9px">Sahip</span></div><div class="note2" style="margin-top:6px">Ekip üyesi listesi yakında; şimdilik e-posta ile davet gönderebilirsin.</div>');
    }
    const wlCard = cards[1];
    if (wlCard){
      const plan = user.workspace && user.workspace.plan;
      const ws = user.workspace || {};
      const isAgency = plan==='AGENCY';
      const nameInput = wlCard.querySelector('input.input');
      if (nameInput){ nameInput.value = ws.brandName || ''; nameInput.placeholder='Marka adı (boş = Okami)'; nameInput.readOnly = !isAgency; }
      // "Logo yükle" butonunu logo URL girişine çevir (kodtabanı brandLogoUrl = http(s) URL deseni)
      let logoInput = wlCard.querySelector('input.wl-logo');
      const logoBtn = Array.prototype.find.call(wlCard.querySelectorAll('.btn'), function(b){ return /logo/i.test(b.textContent) && !b.classList.contains('btn-ink'); });
      /* ⚠️ `id` ŞART: etiketin `for="setLogoUrl"` bağı bu düğüme işaret ediyor.
         Düğme yerine input konurken kimlik verilmezse etiket boşa bağlanır ve
         alan ekran okuyucuda yine adsız kalır. */
      if (logoBtn && !logoInput){ logoInput = document.createElement('input'); logoInput.className='input wl-logo'; logoInput.id='setLogoUrl'; logoInput.placeholder='Logo görsel adresi (http(s) URL)'; logoBtn.replaceWith(logoInput); }
      if (logoInput){ logoInput.value = ws.brandLogoUrl || ''; logoInput.readOnly = !isAgency; }
      const wlBtn = wlCard.querySelector('.btn-ink');
      if (wlBtn){
        /* ⚠️ 08-14: "Planını yükselt" DİYORDU ve yükseltilecek yer YOKTU:
           self-servis paketlerin üçü de PRO veriyor, AGENCY yalnız teklif usulü
           Ajans Ortaklığı'yla geliyor. Kullanıcıyı olmayan bir düğmeye
           yolluyorduk. */
        if (!isAgency){ wlBtn.onclick = function(){ toast('White-label rapor Ajans Ortaklığı paketinde açılıyor; o paket teklif usulü, bizimle iletişime geçebilirsin.','info'); }; }
        else { wlBtn.onclick = async function(){
          wlBtn.disabled = true;
          try { const r = await api('/api/auth/workspace/brand',{ method:'PATCH', body:{ brandName: nameInput?nameInput.value.trim():'', brandLogoUrl: logoInput?logoInput.value.trim():'' } });
            if (r){ ws.brandName=r.brandName; ws.brandLogoUrl=r.brandLogoUrl; } toast('White-label markası kaydedildi.','ok'); }
          catch(err){ toast(err.message||'Kaydedilemedi','error'); } finally { wlBtn.disabled = false; }
        }; }
      }
      if (!isAgency && !wlCard.querySelector('.wl-note')) wlCard.insertAdjacentHTML('beforeend','<div class="note2 wl-note" style="margin-top:0">White-label marka ayarı Ajans Ortaklığı paketinde açılıyor; o paket panelden satın alınmıyor, teklif usulü.</div>');
    }
  }
}

// Faturalandırma ekranı ← /billing/status (mevcut plan) + gerçek checkout (startCheckout, Iyzico).
// Backend'de yalnız AYLIK plan-pro/plan-agency var → yıllık toggle + sahte kart dürüstçe gizlenir.
/**
 * @param status       önceden çekilmiş `/api/v1/billing/status` yanıtı (ya da null)
 * @param statusHatasi o isteğin reddetmesi (ya da null)
 *
 * ⚠️⚠️ İSTEK ARTIK BURADA ATILMIYOR (08-14): aynı yanıt `wireOverviewData`
 *    turunun başında bir kez çekiliyor, çünkü etkin plan yetkisi (`usage.limits`)
 *    Kurulum/İçerik/Rakipler ekranlarına da lazım ve onlar bu bağlayıcıdan ÖNCE
 *    çiziliyor. İki ayrı istek atmak hem gereksiz hem de iki farklı ana ait iki
 *    doğru üretiyordu.
 */
async function bindBilling(root, status, statusHatasi){
  const screen = root.querySelector('.screen[data-screen="billing"]');
  if (!screen) return;
  /* ⚠️ HATA SAKLANMIYOR, SONA ERTELENİYOR (08-14 denetim bulgusu). Eskiden
     `catch {}` vardı: `bindBilling` ASLA reddetmiyordu, dolayısıyla
     `_bind('billing', …)` sarmalayıcısının bağladığı "Bazı bölümler
     yüklenemedi" bandı bu bölüm için hiç çıkmıyordu (kodun kendi yorumu
     çıktığını söylüyordu). Ekran önce dürüst boş hâliyle çiziliyor, sonra
     fonksiyonun sonunda hata yeniden fırlatılıyor; band böylece bölümün adını
     söylüyor ve "Tekrar dene" gerçekten çalışıyor. */
  status = status || null;
  statusHatasi = statusHatasi || null;
  const curPlan = (status && (status.plan || (status.workspace && status.workspace.plan))) || null;
  const fmt = (n) => '₺' + Number(n||0).toLocaleString('tr-TR');
  /* ⚠️⚠️ FİYATLAR ARTIK SABİT DEĞİL — TEK KAYNAK config/plans.js.
     Burada 'plan-pro': 2990 / 'plan-agency': 9990 yazıyordu ve ikisi de
     GERÇEK KATALOGLA ALAKASIZDI: güncel paketler SEO Danışmanlığı 10.000,
     Yapay Zeka Danışmanlığı 15.000, Kurumsal Danışmanlık 20.000. Yani panel,
     müşteriye gerçeğin ~1/4'ü olan bir fiyat gösteriyordu. Aynı sürüklenme
     08-08'de JSON-LD'de, 08-11'de llms-full.txt'te de yakalandı; üçüncü yer
     burasıydı. Buraya bir daha rakam YAZMA. */
  const paketler = (status && Array.isArray(status.packages)) ? status.packages : [];
  /* ⚠️⚠️ KATALOĞU ORTAK DEĞİŞKENE DE YAZ (08-14 tarayıcı turunda ölçüldü).
     `startCheckout` ödeme sayfasına taşınacak paket kaydını `billingPaketleri`
     içinden buluyor, ama o değişken YALNIZ kayıt sihirbazının ödeme adımında
     dolduruluyordu (`onboardingWizard.odemeBekliyor` dalları). Panelin
     Faturalandırma ekranından başlatılan checkout'ta liste boş kalıyor ve
     `paket: null` yazılıyordu; sonuç: `/odeme` sayfasında SİPARİŞ ÖZETİ hiç
     çizilmiyordu (ölçüm: `#ozetKutu` hidden=true). Kullanıcı kart bilgilerini
     paket adını, tutarı, KDV notunu ve "kart bilgilerin bize ulaşmaz"
     güvencesini GÖRMEDEN giriyordu.
     ⚠️ Fiyat yine SUNUCUDAN geldiği hâliyle taşınıyor; burada rakam
        üretilmiyor (bu ekranın kalıcı kuralı, bir üstteki nota bak).
     ⚠️ Boş listede EZMİYORUZ: `/billing/status` bir tur patlarsa sihirbazın
        doldurduğu katalog silinmemeli. */
  if (paketler.length) billingPaketleri = paketler;
  /* ROZETTE İÇ KADEME DEĞİL PAKET ADI (08-15). `curPlan` hâlâ gerekli, çünkü
     rozetin AKTİF görünüp görünmeyeceğini o belirliyor (FREE ise sönük); ama
     yazının kendisi paket adı olmalı, müşteri "PRO" değil "Yapay Zeka
     Danışmanlığı" satın alıyor. Gerekçenin tamamı `paketEtiketi` tanımında.
     ⚠️ Ad burada `/billing/status`tan türetiliyor (katalog + aboneliğin
        `packageId`si), `/auth/me`den değil: bu ekran zaten o yanıtı elinde
        tutuyor ve aynı bilgiyi iki kaynaktan okumak ayrışma üretir.
     ⚠️ `paketler`den SONRA olmak zorunda: yukarıda dursaydı `const` erişim
        sırası yüzünden çalışma zamanında patlardı. */
  const aktifPaketAdi = (function(){
    const sub = status && status.workspace && status.workspace.billingSubscription;
    if (!sub || sub.status !== 'ACTIVE' || !sub.packageId) return null;
    const kayit = paketler.find(function(p){ return p && p.id === sub.packageId; });
    return kayit && kayit.name ? kayit.name : null;
  })();
  // mevcut plan rozeti + alt başlık (sahte tarih kaldırıldı)
  const badge = screen.querySelector('.greet-actions .badge');
  if (badge){
    const active = curPlan && curPlan !== 'FREE';
    badge.style.cssText = active ? 'background:var(--accent-soft);color:var(--accent);border:1px solid color-mix(in srgb,var(--accent) 22%, transparent)' : 'background:var(--inset);color:var(--sub)';
    /* ⚠️⚠️ VERİ YOKLUĞU ≠ FREE (08-14 denetim bulgusu). Burada
       `esc(curPlan||'FREE')` vardı: `/billing/status` bir an patladığında PRO
       müşteriye rozette "FREE" yazıyordu, yani ölçmediğimiz bir şeyi ilan
       ediyorduk. Aynı kural `bindAccount`ta ve doğrulama şeridinde de var.
       Plan bilinmiyorsa tire basıyoruz; gerçek plan yanıt gelince yazılıyor. */
    /* Sıra: paket adı > "Ücretsiz" > tire. Ham kademe kodu (PRO/AGENCY) hiçbir
       koşulda basılmıyor. Tire hâlâ gerekli: veri gelmemişken "Ücretsiz"
       yazmak ölçmediğimiz bir şeyi ilan etmek olur (bir üstteki notun kuralı). */
    const rozetYazi = aktifPaketAdi || (status ? (curPlan === 'FREE' || !curPlan ? 'Ücretsiz' : 'Aktif plan') : '—');
    badge.innerHTML = '<span class="pt"'+(active?' style="background:var(--accent-bright)"':'')+'></span>'+esc(rozetYazi)+(active?' · aktif':'');
  }
  const sub = screen.querySelector('.greet .sub'); if (sub) sub.textContent = 'Planını yönet ve yükselt';
  /* ⚠️ "Yıllık toggle'ı gizle" satırı KALDIRILDI: anahtar markup'tan çıktı.
     Var olmayan bir kampanyayı ("2 ay bedava") JS ile gizlemek, oturumsuz
     iskelette ve veri gelene kadar ekranda bırakıyordu. */
  // ── Kullanım & kota: /billing/status zaten `usage` döndürüyor, hiç okunmuyordu.
  const usageEl = screen.querySelector('#billUsage');
  if (usageEl){
    const u = status && status.usage;
    if (!u){
      /* ⚠️ Veri yokluğu ölçüm gibi sunulmuyor: "kotan bitti" ile "kotayı
         okuyamadık" ayrı cümleler. */
      usageEl.innerHTML = '<div class="s" style="padding:10px 2px;color:var(--sub)">'
        + (statusHatasi ? 'Kullanım verisi alınamadı.' : 'Kullanım verisi bu hesap için gelmedi.') + '</div>';
    } else {
      const donem = { MONTHLY:'ay', WEEKLY:'hafta', LIFETIME:'toplam' };
      const satir = function(baslik, k, birim){
        const kullanilan = (Number(k.used)||0) + (Number(k.reserved)||0);
        const limit = Number(k.limit)||0;
        const oran = limit > 0 ? Math.min(100, Math.round(kullanilan/limit*100)) : 0;
        const bitti = limit > 0 && kullanilan >= limit;
        const rez = (Number(k.reserved)||0) > 0 ? ' (' + k.reserved + ' rezerve)' : '';
        return '<div style="margin-bottom:14px">'
          + '<div style="display:flex;justify-content:space-between;font-size:13px;margin-bottom:6px">'
          + '<span style="color:var(--sub)">' + esc(baslik) + '</span>'
          + '<b' + (bitti ? ' style="color:var(--neg)"' : '') + '>' + kullanilan + ' / ' + limit + ' ' + esc(birim) + esc(rez) + '</b></div>'
          + '<div class="aprog"><i style="width:' + oran + '%' + (bitti ? ';background:var(--neg)' : '') + '"></i></div></div>';
      };
      const per = donem[(u.manualScans && u.manualScans.period) || ''] || 'dönem';
      /* ⚠️ İÇERİK TASLAĞI AYRI KOVA (08-14 sunucu değişikliği): LLM parası
         harcadığı için satılan manuel tarama hakkından ayrıldı. Kullanıcı
         402'yi görmeden önce kalan hakkını burada görebilmeli. */
      const taslakVar = u.contentDrafts && Number(u.contentDrafts.limit) > 0;
      const sikligi = _panelYetki && _panelYetki.limits && _panelYetki.limits.taramaSikligi;
      /* ⚠️⚠️ BİRİM SUNUCUDAN OKUNUYOR, KODA SABİTLENMİYOR (08-14, sunucu
         sözleşmesi `d0985b1`). Burada sabit 'taslak' yazıyordu ve YANLIŞTI:
         kota istek başına sayıyor, bir istek `draftsPerRun` kadar taslak
         üretiyor. Yani "10 / 30 taslak" gerçekte 30 ÜRETİM (en fazla 90 taslak)
         demek. Alan gelmeyen eski sunucuda 'taslak'a düşülüyor. */
      const taslakBirim = (u.contentDrafts && u.contentDrafts.unitLabel) || 'taslak';
      const taslakBasina = Number(u.contentDrafts && u.contentDrafts.draftsPerRun) || 0;
      /* ⚠️⚠️ BOOST KOVASI PANELDE HİÇBİR YERDE OKUNMUYORDU (08-14 denetim
         bulgusu). Sunucu Boost/varlık üretimini de plan + kota kapısının
         arkasına aldı (`usage.boostRuns`, FREE 0 / PRO 30 / AGENCY 300) ama kapı
         kapandığında kullanıcıya giden TEK işaret sunucu logu idi: ürünün ana
         vaadi (site değişince yapısal sinyaller yeniden üretilir) sessizce
         duruyor, panel eski varlıkları güncelmiş gibi göstermeye devam
         ediyordu. Kalan hak artık kotayı bitirmeden görülebiliyor.
         ⚠️ BİRİM KOŞU, VARLIK DEĞİL: bir koşu JSON-LD + llms.txt + meta
            etiketlerini BİRLİKTE yazıyor. Etiket sunucudan geliyor
            (`unitLabel` = "üretim koşusu"); üçle ÇARPMA, yanlış olur.
         ⚠️ `u.boostRuns` HİÇ YOKSA satır basılmıyor: alanı göndermeyen eski bir
            sunucuda "bu pakette kapalı" demek ölçmediğimiz bir şeyi ilan etmek
            olurdu (aynı kural rozette ve halkada da var).
         ⚠️ Kurulumda üretilen ilk varlık seti bu sayaca girmiyor (sunucu
            `source:'ONBOARDING'` koşularını muaf tutuyor), yani yeni kullanıcı
            burada "1 / 0" görmez. */
      const boost = u.boostRuns || null;
      const boostBirim = (boost && boost.unitLabel) || 'üretim koşusu';
      usageEl.innerHTML = satir('Site', u.sites || {}, 'site')
        + satir('Manuel tarama (' + per + ')', u.manualScans || {}, 'tarama')
        + (taslakVar
          ? satir('İçerik taslağı (ay)', u.contentDrafts, taslakBirim)
            + (taslakBasina > 1 ? '<div class="note2" style="margin:-6px 0 14px">Her üretim en fazla ' + taslakBasina + ' taslak çıkarır.</div>' : '')
          : '<div style="display:flex;justify-content:space-between;font-size:13px;margin-bottom:14px"><span style="color:var(--sub)">İçerik taslağı</span><b>bu pakette kapalı</b></div>')
        + (boost
          ? (Number(boost.limit) > 0
            ? satir('Yapısal sinyal üretimi (ay)', boost, boostBirim)
              + '<div class="note2" style="margin:-6px 0 14px">Bir koşu JSON-LD, llms.txt ve meta etiketlerini birlikte yeniler; Boost geçmişinde tek satır olarak görünür.</div>'
            : '<div style="display:flex;justify-content:space-between;font-size:13px;margin-bottom:14px"><span style="color:var(--sub)">Yapısal sinyal üretimi</span><b>bu pakette kapalı</b></div>')
          : '')
        + (sikligi ? '<div style="display:flex;justify-content:space-between;font-size:13px;margin-bottom:14px"><span style="color:var(--sub)">Otomatik tarama</span><b>' + esc(String(sikligi).toLocaleLowerCase('tr')) + '</b></div>' : '')
        + '<div class="note2" style="margin-top:0">Rezerve edilenler başlamış ama bitmemiş işlerdir; iş düşerse hak geri verilir.</div>';
    }
  }
  // ── Ödeme geçmişi: `recentPayments` de zaten geliyordu, hiç basılmıyordu.
  const payEl = screen.querySelector('#billPayments');
  if (payEl){
    const list = (status && Array.isArray(status.recentPayments)) ? status.recentPayments : [];
    const paketAdi = function(id){ const p = paketler.find(function(x){ return x.id===id; }); return (p && p.name) || id || '—'; };
    const durumRozeti = function(s){
      if (s === 'PAID') return '<span class="badge ok"><span class="pt"></span>Ödendi</span>';
      if (s === 'FAILED') return '<span class="badge" style="color:var(--neg);background:var(--neg-soft)">Başarısız</span>';
      return '<span class="badge warn" style="padding:2px 9px"><span class="pt"></span>Bekliyor</span>';
    };
    payEl.innerHTML = list.length
      ? list.map(function(p){
          return '<tr><td>' + esc(dateTR(p.paidAt || p.createdAt)) + '</td><td>' + esc(paketAdi(p.packageId)) + '</td>'
            + '<td>' + durumRozeti(p.status) + '</td>'
            + '<td class="right-num">' + esc(tryPrice(p.amount, p.currency || 'TRY')) + '</td></tr>';
        }).join('')
      : '<tr><td colspan="4" style="color:var(--sub);padding:12px 2px">'
        + (statusHatasi ? 'Ödeme geçmişi alınamadı.' : 'Henüz ödeme kaydı yok.') + '</td></tr>';
  }
  /* ⚠️ 08-12: BURADA SAHTE KART VE İNDİRİM KODU JS İLE GİZLENİYORDU
     (`.pay` display:none + `.disc` display:none + dinamik Iyzico notu).
     Aynı kusur `Aktif Oturumlar`daki gibiydi: gizleme yalnız oturum
     açıldıktan sonra çalışıyor, oturumsuz iskelette "•••• 4242 · Visa"
     ekranda duruyordu ve kullanıcı onu gördü ("sahte şeyler yani").
     Sahte blok markup'tan silindi, Iyzico notu statik hâle geldi; burada
     yapılacak bir şey kalmadı.
     ⚠️ Kural: sahteyi JS ile GİZLEME, markup'a hiç yazma. */
  /* Plan kartları API'den üretiliyor. Özellik satırları da uydurulmuyor:
     paketin kendi `limitler` alanından türetiliyor, yani panelde yazan şey
     kullanıcının gerçekten alacağı kota. */
  const limitSatirlari = function(p){
    const L = (p && (p.limitler || p.limits)) || {};
    const out = [];
    if (L.sites) out.push(L.sites + ' site');
    if (L.manualScans) out.push(L.manualScans + ' tarama/' + (L.manualScanPeriod === 'MONTHLY' ? 'ay' : 'dönem'));
    /* ⚠️ toLocaleLowerCase('tr') ŞART: düz toLowerCase() "HAFTALIK" → "haftalik"
       veriyor (noktasız ı yerine noktalı i). Türkçe yerelde doğru sonuç
       "haftalık". Panelde başka yerlerde de bu kural var, bozma. */
    if (L.taramaSikligi) out.push(String(L.taramaSikligi).toLocaleLowerCase('tr') + ' otomatik tarama');
    if (L.competitorsPerSite) out.push(L.competitorsPerSite + ' rakip/site');
    if (L.injector) out.push('Injector (JSON-LD + llms.txt)');
    return out;
  };
  const planKap = screen.querySelector('#planList');
  if (planKap){
    planKap.innerHTML = paketler.length ? paketler.map(function(p, i){
      const indirimVar = p.indirimliTRY && p.indirimliTRY < p.priceTRY;
      const ind = indirimVar
        ? '<div class="pnote">ilk ' + esc(p.indirimAySayisi || 3) + ' ay ' + esc(fmt(p.indirimliTRY)) + '</div>'
        : '';
      const feats = limitSatirlari(p).map(function(t){
        return '<li><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"><path d="m5 12 5 5 9-11"/></svg>' + esc(t) + '</li>';
      }).join('');
      return '<div class="plan' + (i === 0 ? ' sel' : '') + '" data-plan data-id="' + esc(p.id) + '" data-price="' + esc(p.priceTRY) + '">'
        + '<div class="ph"><span class="radio"></span>'
        /* ⚠️ `p.plan` (PRO/AGENCY) BURAYA YAZILMAZ — o iç plan kodumuz, müşteri
           için anlamsız ve paket adıyla çelişiyor ("SEO Danışmanlığı" ama
           altında "PRO plan" yazıyordu). Katalogda müşteriye dönük bir
           açıklama alanı olursa buraya o gelmeli. */
        + '<div><div class="pname">' + esc(p.name) + '</div></div>'
        + '<div class="pprice"><b>' + esc(fmt(p.priceTRY)) + '</b><span>/ay + KDV</span>' + ind + '</div>'
        + '</div><ul class="feat">' + feats + '</ul></div>';
    }).join('') : '<div class="note2">Paket listesi alınamadı. Sayfayı yenileyin.</div>';
  }
  const planCards = screen.querySelectorAll('.plan[data-plan]');
  const sumPlan = screen.querySelector('#sumPlan'), sumKdv = screen.querySelector('#sumKdv'), sumTotal = screen.querySelector('#sumTotal');
  const sumDisc = screen.querySelector('#sumDisc'), sumNote = screen.querySelector('#sumNote');
  let secili = paketler.length ? paketler[0] : null;
  const sumPlanEt = sumPlan && sumPlan.parentElement;
  /* ⚠️⚠️ İNDİRİM ARTIK ÖZETE GİRİYOR (08-12, kullanıcı bildirdi).
     ESKİ HÂLİ YANLIŞTI ve müşteriye İKİ FARKLI RAKAM gösteriyordu: plan
     kartında "ilk 3 ay ₺9.000" yazarken özet liste fiyatını alıp
     "Toplam ₺12.000" diyordu, indirim satırı da sabit "—" idi.
     ⚠️ DOĞRU MANTIK ONBOARDING SİHİRBAZINDA ZATEN VARDI (`odemeBekliyor`
        dalı): liste fiyatı, indirim satırı, "bugün ödenecek" ve "N ay
        boyunca X, sonra Y" notu. Burası ona hizalandı; iki ödeme yüzeyi
        aynı hesabı göstermek zorunda, yoksa hangisine bakarsa ona
        inanıyor.
     ⚠️ KDV İNDİRİMLİ TUTAR ÜZERİNDEN: müşteri bugün indirimli bedeli
        ödüyor, vergi de onun üzerinden hesaplanır. Liste fiyatından KDV
        almak müşteriden fazla tahsil ilan etmek olurdu. */
  const updateSummary = function(){
    /* ⚠️⚠️ SEÇİLİ PAKET YOKSA HESAP YOK (08-14, üçüncü tur bulgusu). Markup'taki
       sabit ₺3.588 tireye çevrilmişti ama bu fonksiyon KOŞULSUZ çağrılıyor ve
       `secili` null iken ₺0 basıyordu: `/billing/status` 5xx/429/ağ kesintisi
       → `paketler=[]` → ekranda yan yana "Paket listesi alınamadı. Sayfayı
       yenileyin." ve "Plan ₺0 · KDV %20 ₺0 · Toplam ₺0". Rozet düzeltilirken
       özet unutulmuştu; veri yokluğu burada da ölçüm gibi görünüyordu. */
    if (!secili){
      if (sumPlanEt && sumPlanEt.childNodes[0]) sumPlanEt.childNodes[0].nodeValue = 'Plan';
      if (sumPlan) sumPlan.textContent = '—';
      if (sumDisc) sumDisc.textContent = '—';
      if (sumKdv) sumKdv.textContent = '—';
      if (sumTotal) sumTotal.textContent = '—';
      if (sumNote){ sumNote.hidden = true; sumNote.textContent = ''; }
      return;
    }
    const liste = secili ? Number(secili.priceTRY) || 0 : 0;
    const indirimli = secili && secili.indirimliTRY && Number(secili.indirimliTRY) < liste
      ? Number(secili.indirimliTRY) : null;
    const odenecek = indirimli !== null ? indirimli : liste;
    const kdv = Math.round(odenecek * 0.2);
    if (sumPlanEt && secili) sumPlanEt.childNodes[0].nodeValue = 'Plan (' + secili.name + ', aylık)';
    if (sumPlan) sumPlan.textContent = fmt(liste);
    if (sumDisc) sumDisc.textContent = indirimli !== null ? '−' + fmt(liste - indirimli) : '—';
    if (sumKdv) sumKdv.textContent = fmt(kdv);
    if (sumTotal) sumTotal.textContent = fmt(odenecek + kdv);
    if (sumNote){
      if (indirimli !== null){
        const ay = secili.indirimAySayisi || 3;
        sumNote.textContent = ay + ' ay boyunca ' + fmt(indirimli) + '/ay, sonra ' + fmt(liste) + '/ay (KDV hariç).';
        sumNote.hidden = false;
      } else { sumNote.hidden = true; sumNote.textContent = ''; }
    }
  };
  planCards.forEach(function(card, i){
    card.onclick = function(){
      planCards.forEach(function(c){ c.classList.remove('sel'); });
      card.classList.add('sel');
      secili = paketler[i] || paketler[0] || null;
      updateSummary();
    };
  });
  updateSummary();
  /* Fatura formu: son denemedeki değerler geri, `/odeme` bir düzeltme notu
     bıraktıysa o da forma (gerekçe `faturaFormunuDoldur` / `faturaDuzeltmeNotu`).
     ⚠️ Sıra önemli: önce doldur, sonra notu bas; not hatalı alanı işaretliyor ve
        doldurma `aria-invalid` işaretini görmezden geliyor. */
  const faturaFormu = screen.querySelector('#billingProfileForm');
  if (faturaFormu) { faturaFormunuDoldur(faturaFormu); faturaDuzeltmeNotu(faturaFormu); }
  const confirmBtn = screen.querySelector('.summary .btn-ink');
  const not = screen.querySelector('.summary .qs-note');
  /* ⚠️⚠️ `dataset.wired` KAPISI KALDIRILDI (08-14, bayat kapanış hatası).
     İşleyici İLK turda bağlanıyordu ve ilk turun `secili` değişkenini
     taşıyordu; `bindBilling` ise tenant değiştirmede, 13 "Tekrar dene"
     düğmesinde, `generateDrafts` sonunda ve `runScan` yoklamasında yeniden
     koşuyor ve `#planList`i YENİDEN çiziyor. Yani kullanıcı ikinci turda başka
     bir paketi seçse bile düğme birinci turun paketiyle checkout açardı.
     Bugüne kadar zararsızdı, çünkü checkout hiç başlamıyordu; başlar başlamaz
     "seçtiğinden başka paketle abone olma" hatasına dönüşürdü.
     ⚠️ `onclick` ATAMASI birikmiyor (addEventListener değil): her tur öncekini
        eziyor, o yüzden kapıya gerek yok. */
  const kapat = function(mesaj){
    if (!confirmBtn) return;
    confirmBtn.disabled = true;
    confirmBtn.style.opacity = '.55';
    confirmBtn.style.cursor = 'not-allowed';
    confirmBtn.onclick = null;
    if (not) not.textContent = mesaj;
  };
  const ac = function(){
    if (!confirmBtn) return;
    confirmBtn.disabled = false;
    confirmBtn.style.opacity = '';
    confirmBtn.style.cursor = '';
    if (not) not.textContent = 'Güvenli ödeme · Iyzico · istediğin zaman iptal et';
  };
  if (confirmBtn){
    if (!secili){
      /* ⚠️ 08-14: PAKET LİSTESİ GELMEDİĞİNDE DÜĞME ÖLÜ AMA TIKLANABİLİRDİ.
         `secili` null olduğu için `onclick` hiçbir şey yapmıyordu, ekranda ise
         birincil bir düğme duruyordu. `available:false` dalı bunu zaten doğru
         yapıyordu; aynı davranış buraya da geldi. */
      kapat(statusHatasi
        ? 'Paket listesi alınamadı; ödeme şu an başlatılamıyor. "Tekrar dene" ile yeniden yükleyebilirsin.'
        : 'Bu hesap için satın alınabilir paket bulunamadı.');
    } else if (paketler.every(function(p){ return p.available === false; })){
      /* ⚠️ `available:false` = iyzico plan referansı tanımlı değil (abonelik
         modülü hesapta kapalıyken tüm paketler böyle gelir). Butonu açık
         bırakmak kullanıcıyı çalışmayan bir akışa sokar. */
      kapat('Online abonelik şu anda kapalı. Paket için bizimle iletişime geçin.');
    } else {
      ac();
      confirmBtn.onclick = function(){ startCheckout(secili.id, confirmBtn); };
    }
  }
  /* ⚠️ EKRAN ÇİZİLDİKTEN SONRA fırlatıyoruz: kullanıcı dürüst boş hâli görsün,
     band da bölümün adını söylesin. Sıra ters olsaydı Faturalandırma ekranı
     bayat markup'la kalırdı. Gerekçenin tamamı `statusHatasi` tanımında. */
  if (statusHatasi) throw statusHatasi;
}

// CSV dışa aktarma (metrik geçmişi) — gerçek /export ucu → indir.
/* ═══════════ PAYLAŞILABİLİR RAPOR ═══════════
   ⚠️⚠️ ÜCRETSİZ KATMANIN TEK ÇIKTISI (08-14 ürün kararı: "ücretsiz sadece rapor
      almak için"). FREE'de site 1, manuel tarama ÖMÜR BOYU 1, içerik/boost/
      injector/haftalık tarama kapalı; o kullanıcının aldığı değer skor + rapor.
   ⚠️ Uç plan kapılı DEĞİL (`routes/insights.js` → yalnız authenticate +
      checkRole + requireTenantAccess), yani burada plan kapısı KURMUYORUZ.
   ⚠️⚠️ ÖLÇÜLEN KUSUR: bu akışın çalışan hâli `renderTenant` içindeydi ve o ekran
      `route()`tan hiç çağrılmıyor; yani düğme canlı panelde YOKTU. Buraya
      taşındı, sıfırdan yazılmadı.
   ⚠️ 100/dk `dashboardLimiter` altında: düğme istek boyunca kilitli.
   ⚠️ Sonuç kutusu HERO'nun altında ve `--card` zeminde: hero saydam, `--page`
      üstünde duruyor; `--sub` orada 4,20 (AA altı), `--card` üstünde 4,83. */
const RAPOR_TTL_NOTU = 'Bağlantıyı bilen herkes görebilir, giriş gerekmez.';

async function raporPaylas(tid, btn){
  const kutu = document.getElementById('ovShareResult');
  /* ⚠️⚠️ ÖLÇÜM YOKKEN RAPOR ÜRETME (bu turlarda dördüncü kez aynı sınıf).
     Sunucu `clientScore`u yalnız TAMAMLANMIŞ bir taramadan yayınlıyor
     (`completeMetrics[0]`), yani sayı değilse ortada paylaşılacak bir ölçüm
     yok ve uç boş bir rapor üretirdi. Uç 409 vermiyor, kapı burada.
     ⚠️ `_lastIns` YOKSA ENGELLEMİYORUZ: insights isteği patlamış olabilir ve
        "bilmiyoruz"u "ölçüm yok" saymak da aynı hatanın tersi olurdu. */
  if (_lastIns && typeof _lastIns.clientScore !== 'number'){
    toast('Paylaşılacak ölçüm yok: rapor ilk tarama tamamlandıktan sonra üretilebiliyor.','info');
    return;
  }
  const eski = btn ? btn.innerHTML : '';
  if (btn){ btn.disabled = true; btn.textContent = 'Üretiliyor…'; }
  try {
    const res = await api('/api/v1/insights/'+encodeURIComponent(tid)+'/shared-report', { method:'POST', body:{} });
    const adres = (res && res.url) || '';
    if (!adres) throw new Error('Sunucu rapor adresi döndürmedi.');
    /* ⚠️ MOTOR KAPSAMI RAPORA DA TAŞINIYOR: rapor eksik ölçümle üretildiyse
       kullanıcı onu paylaşmadan önce bilmeli (aynı turda motor kapsamı
       yüzeyiyle tutarlı). Rapor SAYFASININ içine bu satırı yazmak sunucu işi;
       burada üreten kişiye söylüyoruz. */
    const kapsam = _lastIns ? olcumKapsami(_lastIns.measurement) : null;
    const kapsamNotu = kapsam && !kapsam.tam && kapsam.eksikler.length
      ? '<div style="font-size:12.5px;color:var(--warn);margin-top:8px">Bu rapor '+kapsam.olculen+' / '+kapsam.toplam
        + ' motorla ölçülen veriyle üretildi; ölçülemeyen motorlar raporda yok.</div>'
      : '';
    const bitis = res.expiresAt ? dateTR(res.expiresAt) : '';
    if (kutu){
      kutu.innerHTML = '<div style="max-width:var(--maxw);margin:0 auto;padding:0 26px">'
        + '<div style="background:var(--card);border:1px solid var(--rule);border-radius:12px;padding:14px 16px">'
        + '<div style="font-size:13.5px;font-weight:600;color:var(--ink)">Paylaşılabilir rapor hazır</div>'
        + '<div style="font-size:12.5px;color:var(--sub);margin-top:3px">'+esc(RAPOR_TTL_NOTU)
        + (bitis ? ' Bağlantı '+esc(bitis)+' tarihine kadar geçerli.' : '')
        + ' Sayfada "Yazdır → PDF" ile PDF alınır.</div>'
        + '<div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-top:11px">'
        + '<input readonly id="ovShareUrl" value="'+esc(adres)+'" aria-label="Rapor bağlantısı" '
        + 'style="flex:1;min-width:220px;background:var(--inset);border:1px solid var(--rule);border-radius:8px;padding:8px 11px;font-size:12.5px;color:var(--ink)">'
        + '<button class="btn" id="ovShareCopy" style="border:1px solid var(--rule);background:var(--card);color:var(--ink)">Kopyala</button>'
        + '<a class="btn btn-ink" href="'+esc(adres)+'" target="_blank" rel="noopener">Aç</a>'
        + '</div>'+kapsamNotu+'</div></div>';
      kutu.hidden = false;
      const kop = kutu.querySelector('#ovShareCopy');
      /* ⚠️ `copyText` ORTAK YARDIMCI: `navigator.clipboard` promise döndürüyor ve
         senkron catch reddetmeyi görmüyor; kendi kopyalayıcısını yazan yer
         başarısız kopyalamada bile "Kopyalandı" diyordu (gerekçe copyText'te). */
      if (kop) kop.onclick = function(){ copyText(adres); };
    }
    toast('Paylaşılabilir rapor oluşturuldu.','ok');
  } catch(err){
    toast(err.message || 'Rapor üretilemedi.','error');
  } finally {
    if (btn){ btn.disabled = false; btn.innerHTML = eski; }
  }
}

async function exportTenantCsv(tid){
  try {
    const r = await fetch('/api/v1/insights/'+encodeURIComponent(tid)+'/export', { headers: store.token ? { Authorization:'Bearer '+store.token } : {} });
    if (!r.ok) throw new Error('Dışa aktarma başarısız ('+r.status+')');
    const blob = await r.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a'); a.href=url; a.download=(String(tid||'tenant').replace(/[^a-z0-9.-]/gi,'_'))+'-metrikler.csv';
    document.body.appendChild(a); a.click(); a.remove(); URL.revokeObjectURL(url);
    toast('CSV indirildi.','ok');
  } catch(err){ toast(err.message,'error'); }
}
// Google Search Console bağla → onay sayfasına yönlendir.
async function connectGsc(tid){
  try { const r = await api('/api/v1/gsc/'+encodeURIComponent(tid)+'/connect'); if (r && r.consentUrl) location.href=r.consentUrl; else toast('GSC bağlantısı şu an kullanılamıyor.','info'); }
  catch(err){ toast(err.message,'error'); }
}
/* İçerik taslağı üret (başarısız sorgulardan, LLM) → /content-drafts/generate.
   ⚠️⚠️ UÇ ARTIK PLAN KAPILI + KOTALI (08-14). İki reddetme de yapısal bilgi
      taşıyor ve düz `err.message` onu ekrana getirmiyordu:
        · 403 `PLAN_UPGRADE_REQUIRED` → hangi özellik/paket kapattı,
        · 402 → `details.usage.contentDrafts` içinde KALAN KOTA.
      "Plan kullanım limitiniz doldu" cümlesi tek başına kullanıcıya kaç hakkı
      kaldığını söylemiyor; sayı elimizdeydi, göstermiyorduk. */
/**
 * Kota döneminden ("2026-08") insan-okur yenilenme cümlesi üretir.
 *
 * ⚠️ AYRIŞTIRAMAZSA TARİH UYDURMUYOR: bilinmeyen bir biçim gelirse eski genel
 *    cümleye düşüyor. "1 Eylül'de yenilenir" yanlışsa kullanıcı o gün gelip
 *    yine kapalı bulur, bu da güveni kotanın kendisinden çok yıpratır.
 * ⚠️ Dönem AYLIK varsayılıyor çünkü sunucu bugün yalnız 'YYYY-MM' üretiyor
 *    (usageService periodKeyFromLimits). Haftalık/günlük bir anahtar eklenirse
 *    buraya da karşılığı yazılmalı; o güne kadar genel cümle basılıyor.
 */
function kotaYenilenmeMetni(periodKey){
  const genel = 'Kota her ay yenilenir.';
  const m = /^(\d{4})-(\d{2})$/.exec(String(periodKey || '').trim());
  if (!m) return genel;
  const yil = Number(m[1]);
  const ay = Number(m[2]);
  if (!(ay >= 1 && ay <= 12)) return genel;
  // Sonraki ayın 1'i (aralık → ocak, yıl artar).
  const sonraki = new Date(Date.UTC(ay === 12 ? yil + 1 : yil, ay === 12 ? 0 : ay, 1));
  if (!Number.isFinite(sonraki.getTime())) return genel;
  let metin;
  try { metin = new Intl.DateTimeFormat('tr-TR', { day: 'numeric', month: 'long', timeZone: 'UTC' }).format(sonraki); }
  catch { return genel; }
  return 'Kota ' + metin + ' günü yenilenir.';
}

async function generateDrafts(tid){
  toast('İçerik taslakları üretiliyor… (LLM, ~30 sn)','info');
  try { await api('/api/v1/insights/'+encodeURIComponent(tid)+'/content-drafts/generate',{method:'POST'}); toast('Taslaklar üretildi.','ok'); wireOverviewData(); }
  catch(err){
    if (err.code === 'PLAN_UPGRADE_REQUIRED'){
      toast('İçerik taslağı üretimi bu pakette kapalı; taslak kotası olan bir pakete geçince açılıyor.','info');
      return;
    }
    const kota = err.status === 402 && err.details && err.details.usage && err.details.usage.contentDrafts;
    if (kota){
      const kullanilan = (Number(kota.used)||0) + (Number(kota.reserved)||0);
      /* ⚠️ Birim yanıttan: sayaç ÜRETİM sayıyor, taslak değil (gerekçe
         `bindBilling` kullanım satırında). Eski sunucuda alan yoksa 'taslak'. */
      const birim = kota.unitLabel || 'taslak';
      /* ⚠️ "her ay yenilenir" TARİH VERMİYORDU: kullanıcı bugün mü yarın mı
         deneyeceğini bilemiyordu. Sunucu dönemi `periodKey` ile söylüyor
         ('2026-08'); yenilenme bir sonraki ayın 1'i. Ayrıştırılamazsa eski
         cümleye düşüyoruz, uydurma tarih basmıyoruz. */
      const yenilenme = kotaYenilenmeMetni(kota.periodKey);
      toast('Bu dönemin '+birim+' kotası doldu ('+kullanilan+' / '+(Number(kota.limit)||0)+'). '+yenilenme,'error');
      return;
    }
    toast(err.message,'error');
  }
}
/* Teknik SEO taramasını şimdi çalıştır → /technical-crawl/run.
   ⚠️⚠️ BAŞARISIZ TARAMAYA "TAMAMLANDI" DENİYORDU (08-14 denetim bulgusu). Site
      kapalı / DNS çözülmüyor / TLS bozuk / zaman aşımı olduğunda
      `services/seo/technicalCrawl.js` hatayı yutup `{skipped:true,
      reason:'error'}` döndürüyor ve controller 200 basıyor. Bu satır yanıtın
      GÖVDESİNE hiç bakmadan yeşil toast atıp `bindSeo`yu yeniden çiziyordu:
      kullanıcı "tamamlandı" görüp DEĞİŞMEMİŞ (bayat) veriye bakıyordu. Uç aynı
      turda ADMIN'den CLIENT'e açıldığı için bu yanlış "başarılı" ilk kez
      müşteri ekranındaydı; ürünün ana iddiası dürüst ölçüm.
   ⚠️⚠️ İKİ YANIT ŞEKLİ DE KARŞILANIYOR ve bu 08-14'te İŞE YARADI: sunucu aynı
      gün düzeltildi (`d0985b1`), artık 200 dönmüyor. Yeni sözleşme:
        201 = başarılı (`skipped:false`, `reason:null`, `checkId`)
        409 `TECHNICAL_CRAWL_NO_URL` · 404 tenant yok · 502
        `TECHNICAL_CRAWL_FAILED` · 429 `CRAWL_COOLDOWN` (artık BAŞARISIZ
        denemeden sonra da kuruluyor)
      Gövdedeki `skipped` kontrolü yine de duruyor: dağıtım sırası garanti değil
      ve eski sunucuya düşen bir istemci yine yalan söylememeli.
   ⚠️ BAŞARISIZLIKTA `bindSeo` ÇAĞRILMIYOR: çizilecek yeni bir şey yok ve
      yeniden çizim "bir şey güncellendi" izlenimi veriyor. Sebep, 4 saniyede
      kaybolan toast'ın yanında teknik kartın alt satırına (`#seoTechMeta`)
      yazılıyor.
   ⚠️⚠️ "KALICI" İDDİASI ÖNCE YANLIŞTI (08-14 denetim bulgusu): satır yalnız
      toast'a göre kalıcıydı. `bindSeo` her koştuğunda (tenant değiştirip dönmek,
      "Tekrar dene", ekranlar arası geçiş) aynı düğümün üzerine yazıyordu ve
      sebep kayboluyordu. Sebep artık `_teknikSonHata`da tenant kimliğiyle
      birlikte duruyor; `bindSeo` onu her çizimde geri koyuyor ve BAŞARILI bir
      tarama temizliyor. */
/* Son BAŞARISIZ teknik tarama denemesi: `{ tid, metin }`.
   ⚠️ Tenant kimliği ŞART: kimliksiz saklarsak A sitesinin hatası B sitesinin
      kartında görünür ve panel yalan söyler. */
let _teknikSonHata = null;
/** Teknik kartın alt satırı: temel bilgi + (varsa) o tenant'ın son hata sebebi. */
function seoTeknikNotuYaz(root, tid, temel){
  const el = (root || document).querySelector('#seoTechMeta');
  if (!el) return;
  const hata = (_teknikSonHata && _teknikSonHata.tid === tid) ? _teknikSonHata.metin : '';
  el.textContent = hata ? (temel + ' · ' + hata) : temel;
}
async function runCrawl(tid){
  toast('Teknik tarama başlatıldı…','info');
  const teknikNotu = function(metin){
    _teknikSonHata = { tid: tid, metin: metin };
    const el = document.getElementById('seoTechMeta'); if (el) el.textContent = metin;
  };
  const SEBEPLER = {
    no_tenant: 'Site kaydı bulunamadı.',
    // Yeni sunucuda bu iki hâl gövdede değil DURUM KODUNDA geliyor (409/502);
    // eşleme eski yanıt şekli için duruyor, ikisi de aynı cümleyi kullansın.
    no_url: 'Bu sitenin adresi tanımlı değil.',
    error: 'Siteye ulaşılamadı (bağlantı, DNS, sertifika ya da zaman aşımı).',
  };
  try {
    const r = await api('/api/v1/insights/'+encodeURIComponent(tid)+'/technical-crawl/run',{method:'POST'});
    /* ⚠️ `!r` de başarısızlık sayılıyor: gövdesiz bir 200'de taramanın koştuğunu
       DOĞRULAYAMIYORUZ, doğrulayamadığımız şeyi tamamlandı diye ilan etmiyoruz. */
    if (!r || r.skipped === true || r.error === true){
      const sebep = (r && SEBEPLER[r.reason]) || (r ? 'Tarama tamamlanamadı.' : 'Sunucu tarama sonucunu döndürmedi.');
      // `error` bugün hata METNİ (string), yarın bayrak (boolean) olabilir; ikisi de okunuyor.
      const ayrinti = (r && typeof r.error === 'string' && r.error) || (r && r.message) || '';
      toast('Teknik tarama tamamlanamadı: '+sebep+(ayrinti ? ' ('+ayrinti+')' : ''),'error');
      teknikNotu('Son deneme başarısız: '+sebep+(ayrinti ? ' · '+ayrinti : ''));
      return;
    }
    const sayfa = Number(r.pagesCrawled);
    const kirik = Array.isArray(r.brokenLinks) ? r.brokenLinks.length : null;
    const ozet = Number.isFinite(sayfa)
      ? ' '+sayfa+' sayfa tarandı'+(kirik === null ? '.' : ', '+kirik+' kırık link.')
      : '';
    toast('Teknik tarama tamamlandı.'+ozet,'ok');
    /* Başarılı tarama eski sebebi TEMİZLİYOR: aksi hâlde "son deneme başarısız"
       satırı taze ve başarılı bir taramanın yanında durmaya devam ederdi. */
    if (_teknikSonHata && _teknikSonHata.tid === tid) _teknikSonHata = null;
    /* ⚠️ `bindSeo` AWAIT EDİLMİYOR ve artık reddedebiliyor (eşik 5/5 → 1): kendi
       `.catch`i olmadan bu satır try/catch'in dışında bir "unhandled rejection"
       bırakırdı. Ekran zaten bölüm bazında "alınamadı" yazıyor. */
    bindSeo(view(), tid).catch(function(err){ console.error('[panel] SEO yeniden yükleme hatası', err); });
  }
  catch(err){
    /* ⚠️ 08-14: uç CLIENT'e açıldı ama tenant başına 10 dakikalık bekleme var
       (429 `CRAWL_COOLDOWN`). Sunucu kalan dakikayı `details.retryAfterMinutes`
       ile de veriyor.
       ⚠️⚠️ PANEL SUNUCUNUN CÜMLESİNİ EZİYORDU (08-14, ikinci tur). Burada sabit
          bir metin vardı ("Teknik tarama az önce çalıştı; N dakika sonra tekrar
          deneyebilirsin.") ve `err.message` bu dalda HİÇ kullanılmıyordu. Sunucu
          aynı gün o cümleyi bilerek KİŞİSİZLEŞTİRDİ (bekleme kullanıcıya değil
          SİTEYE ait; taramayı aynı workspace'teki başka biri ya da destek
          sırasında operatör de başlatmış olabilir), ama panel metni yuttuğu için
          ekranda değişen hiçbir şey olmadı: müşteriye hâlâ "sen az önce
          çalıştırdın" deniyordu. Artık sunucunun kendi cümlesi basılıyor.
       ⚠️ DAKİKA İKİ KEZ YAZILMASIN: sunucunun cümlesi kalan süreyi zaten
          söylüyor. Sayı ancak metinde geçmiyorsa ekleniyor (metin değişirse ya da
          eski bir sunucuya düşersek "ne zaman" sorusunun cevabı yine görünsün).
       ⚠️ KAPI ARTIK `bekleme`, `dk` DEĞİL: dakika alanı gelmese bile 429 bir
          ARIZA değil. `dk`ya bakan eski kapı, alan eksik geldiğinde hem kırmızı
          toast atıyor hem de kartın altına "Son deneme başarısız" yazıyordu. */
    const bekleme = err.code === 'CRAWL_COOLDOWN';
    const dkSayi = bekleme && err.details ? Number(err.details.retryAfterMinutes) : NaN;
    const dk = Number.isFinite(dkSayi) && dkSayi > 0 ? dkSayi : 0;
    const sunucuMetni = String(err.message || '').trim();
    // Sunucu metninde "…12 dakika…" zaten geçiyor mu? Geçiyorsa tekrar etme.
    const dkYazili = dk > 0 && new RegExp('(^|[^0-9])' + dk + '\\s*dakika').test(sunucuMetni);
    /* Sunucu susarsa (ağ hatası, gövdesiz yanıt) yedek cümle de KİŞİSİZ kalıyor;
       tek satırlık bir yedek için sunucunun düzelttiği hatayı geri getirmeyelim. */
    const beklemeMetni = sunucuMetni
      ? (sunucuMetni + (dk > 0 && !dkYazili ? ' (' + dk + ' dakika)' : ''))
      : ('Bu site için teknik tarama az önce çalıştı' + (dk > 0 ? '; ' + dk + ' dakika sonra tekrar denenebilir.' : '.'));
    /* Sunucunun kendi cümlesi zaten Türkçe ve yeterli; kod eşlemesi yalnız
       kullanıcının NE YAPACAĞINI söylemek için (adres yoksa çözüm tarama değil,
       site adresini girmek). */
    const yonlendirme = err.code === 'TECHNICAL_CRAWL_NO_URL'
      ? ' Site adresini Kurulum ekranından ekleyip tekrar dene.'
      : (err.code === 'TECHNICAL_CRAWL_FAILED' ? ' Site kapalı, DNS/sertifika bozuk ya da zaman aşımına uğramış olabilir.' : '');
    toast(bekleme ? beklemeMetni : ((sunucuMetni || 'Tarama başarısız.')+yonlendirme), bekleme ? 'info' : 'error');
    /* Bekleme (429) bir ARIZA değil, kartın altına "başarısız" yazmak yanlış
       olurdu; diğer hatalarda sebep toast'tan sonra da ekranda kalıyor. */
    if (!bekleme) teknikNotu('Son deneme başarısız: '+(sunucuMetni || 'Tarama başarısız.'));
  }
}
// AI atıf taramasını yeniden çalıştır → POST /tenants/:id/scan (kota-korumalı, async).
// Sonuç worker'da üretilir → /dashboard/portfolio'da lastScanAt değişene kadar yokla, sonra paneli yenile.
/* ——— TARAMA YOKLAMA NESLİ ———
   ⚠️⚠️ ÖLÇÜLMÜŞ YARIŞ (08-14): `runScan` içindeki `tick` (8 sn × 24) hiçbir
      nesil doğrulaması taşımıyordu. Panelde taramayı tetikleyen İKİ giriş var
      (Genel Bakış hero'su ve boş-durumdaki düğme) ve tenant değiştirme sırasında
      ikincisine basılabiliyor: iki döngü birden koşuyor, ikisi de tamamlandığında
      `wireOverviewData()` çağırıyor, yani panel arka arkaya iki kez kuruluyor ve
      kullanıcının baktığı ekran sıfırlanıyor. Aynı sınıfın çözümü dosyada zaten
      vardı (`_kurulumNesil`); burada da nesil sayacı kullanılıyor. */
let _taramaNesli = 0;
async function runScan(tid, btn){
  const nesil = ++_taramaNesli;
  const guncelMi = function(){ return nesil === _taramaNesli; };
  const restore = function(){ if(btn){ btn.disabled=false; btn.innerHTML = btn.dataset.scanOld || btn.innerHTML; } };
  const tenantOf = function(p){ return (p && Array.isArray(p.tenants) ? p.tenants : []).find(function(x){ return x.id===tid || x.slug===tid; }); };
  if (btn){ btn.dataset.scanOld = btn.innerHTML; btn.disabled=true; btn.textContent='Tarama başladı…'; }
  let beforeAt = null;
  try { const p = await api('/api/dashboard/portfolio'); const t = tenantOf(p); beforeAt = t && t.lastScanAt; } catch {}
  if (!guncelMi()){ restore(); return; }
  try {
    await api('/api/tenants/'+encodeURIComponent(tid)+'/scan', { method:'POST' });
    toast('AI taraması başladı: 6 motorda ölçülüyor (~1-2 dk).','ok');
    let tries = 0;
    const tick = async function(){
      if (!guncelMi()) return;                    // yeni bir tarama turu başladı
      tries += 1;
      try { const p = await api('/api/dashboard/portfolio'); const t = tenantOf(p); if (!guncelMi()) return; if (t && t.lastScanAt && t.lastScanAt !== beforeAt){ toast('AI taraması tamamlandı, skor güncellendi.','ok'); restore(); wireOverviewData(); return; } } catch {}
      /* ⚠️ AWAIT'TEN SONRA TEKRAR: yarışın tam yeri burası. İstek uçarken yeni
         bir tarama başlatılırsa, bu satır olmadan eski döngü yeni bir
         zamanlayıcı kurup yetim bir yoklama zinciri bırakıyordu. */
      if (!guncelMi()) return;
      if (tries < 24) setTimeout(tick, 8000);
      else { restore(); toast('Tarama hâlâ sürüyor olabilir; panele döndüğünde sonuç görünür.','info'); }
    };
    setTimeout(tick, 8000);
  } catch(err){ toast(err.message || 'Tarama başlatılamadı (kota dolmuş olabilir).','error'); restore(); }
}
/* ——— PANEL AKSİYON DÜĞMELERİ ———
   ⚠️⚠️ METİN EŞLEŞMESİ BIRAKILDI (08-14). Bu fonksiyon düğmeleri kimlikle değil
      YAZILARIYLA bağlıyordu (`textContent.indexOf('Dışa Aktar')`). Dokuz düğme
      bu kırılgan mekanizmaya asılıydı: bir düğmenin metnini değiştiren kişi
      farkında olmadan işlevini de koparıyordu ve hiçbir test bunu görmüyordu.
      Ölü desen de birikmişti: `İçerik üret` diye bir düğme artık yok ama desen
      duruyordu. Ayrıca metin eşleşmesi role/plan durumuna göre gizleme
      gerektiğinde çalışmaz (aynı yazıyı taşıyan iki düğmeyi ayıramaz).
      Sözleşme artık `data-panel-action="export|scan|crawl|drafts|competitor"`.
   ⚠️ `Search Console bağla` BU LİSTEDE YOK, bilerek: o kartın gövdesini `bindSeo`
      async olarak yeniden yazıyor, yani buradan atanan `onclick` siliniyordu.
      Bağlama artık `bindSeo` içinde, kartın çizildiği yerde.
   ⚠️ `.onclick` ATAMASI (addEventListener değil): tenant değişince fonksiyon
      yeniden koşuyor ve yeni `tid` ile eskisini eziyor; dinleyici birikmiyor. */
function wirePanelActions(root, tid){
  /* ⚠️⚠️ SIFIR SİTELİ KULLANICIDA DA KOŞUYOR (08-14). Bu fonksiyon YALNIZ dolu
     dalda çağrılıyordu; hero düğmeleri o dalda gizlendiği için sorun görünmüyordu
     ama İçerik ekranının KART İÇİNDEKİ "Grounded taslak üret" düğmesi
     `.greet-actions` dışında ve gizlenmiyor: sıfır siteli kullanıcıda görünür ve
     tamamen bağsız kalıyordu. Tenant yoksa düğme artık sebebini söylüyor. */
  if (!tid){
    root.querySelectorAll('[data-panel-action]').forEach(function(b){
      b.onclick = function(){ toast('Bu işlem için önce bir site eklemen gerekiyor.', 'info'); };
    });
    return;
  }
  root.querySelectorAll('[data-panel-action]').forEach(function(b){
    const eylem = b.getAttribute('data-panel-action');
    if (eylem === 'export') b.onclick = function(){ exportTenantCsv(tid); };
    else if (eylem === 'share') b.onclick = function(){ raporPaylas(tid, b); };
    else if (eylem === 'drafts') b.onclick = function(){ generateDrafts(tid); };
    else if (eylem === 'crawl') b.onclick = function(){ runCrawl(tid); };
    else if (eylem === 'scan') b.onclick = function(){ runScan(tid, b); };
    else if (eylem === 'competitor') b.onclick = function(){
      /* ⚠️⚠️ İKİ CÜMLE DE ESKİMİŞTİ (08-14). (a) "Rakip takibi bu pakette
         kapalı" dalı `competitorsPerSite === false`a bakıyordu ve o değer
         FREE'de artık 1, yani dal hiç koşmuyor. (b) Kalan cümle "rakipler
         kurulum sihirbazında OTOMATİK KEŞFEDİLİYOR" diyordu; keşif ücretli
         (`competitorDiscovery`), ücretsiz kullanıcı adresi kendisi yazıyor.
         Yani düğme, paketinde olmayan bir mekanizmayı tarif ediyordu.
         ⚠️ Dürüst placeholder KALIYOR: panelden tekil rakip ekleme ucu GERÇEKTEN
            yok (`POST /:id/compare` var ama tenant'ın listesini komple
            değiştiriyor, "ekle" değil). Düğme kaldırılmadı çünkü rakip
            eklemenin bir yolu var (kurulum); düğme onu tarif ediyor. */
      const kesif = panelOzellikAcik('competitorDiscovery');
      const kapsam = rakipKapsamCumlesi();
      const yol = kesif === false
        ? 'Rakip adreslerini kurulum sihirbazında kendin yazıyorsun; panelden tekil rakip ekleme henüz yok.'
        : 'Rakipler kurulum sihirbazında keşfediliyor; panelden tekil rakip ekleme henüz yok.';
      toast(kapsam ? kapsam + ' ' + yol : yol, 'info');
    };
  });
  /* ——— İÇERİK TASLAĞI DÜĞMELERİ PAKETE BAĞLI (08-14 sunucu değişikliği) ———
     ⚠️⚠️ `POST /content-drafts/generate` artık plan kapılı + kotalı: kapalı
        pakette 403 `PLAN_UPGRADE_REQUIRED`, kota bitince 402. Üç düğme de
        (Toplu taslak ×2, Grounded taslak üret) hiçbir şey bilmeden çağırıyordu,
        yani kullanıcı ancak deneyip hata alarak öğreniyordu.
     ⚠️ Düğmeler GİZLENMİYOR, DÜRÜSTLEŞİYOR: gizlemek özelliğin varlığını da
        saklar; burada sorun özelliğin yokluğu değil paketin kapsamı. */
  if (panelOzellikAcik('contentDrafts') === false){
    root.querySelectorAll('[data-panel-action="drafts"]').forEach(function(b){
      b.title = 'İçerik taslağı üretimi bu pakette kapalı';
      b.onclick = function(){ toast('İçerik taslağı üretimi bu pakette kapalı; taslak kotası olan bir pakete geçince açılıyor.', 'info'); };
    });
  }
}

function renderPanelPlaceholder() {
  chrome(false);
  view().innerHTML = `
    <div style="min-height:80vh;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:16px;text-align:center;padding:48px 20px;">
      <div style="font-size:13px;font-weight:700;letter-spacing:.04em;text-transform:uppercase;opacity:.5;">Okami</div>
      <h1 style="margin:0;font-size:clamp(22px,4vw,32px);font-weight:700;letter-spacing:-.02em;">Panel yeniden tasarlanıyor</h1>
      <p style="margin:0;max-width:440px;opacity:.6;font-size:14px;line-height:1.55;">Bu alan sıfırdan tasarlanıyor. Yeni panel çok yakında burada olacak.</p>
      <button id="phLogout" type="button" style="margin-top:6px;padding:9px 18px;border:1px solid currentColor;border-radius:8px;background:transparent;font-size:13px;font-weight:600;cursor:pointer;opacity:.75;color:inherit;">Çıkış yap</button>
    </div>`;
  const lo = $('#phLogout');
  if (lo) lo.onclick = () => { document.getElementById('logoutBtn')?.click(); };
}

function route() {
  const path = location.pathname;
  if (path === '/verify-email') return renderVerifyEmail();
  if (path === '/resend-verification') return renderResendVerification();
  if (path === '/reset-password') return renderResetPassword();
  if (path === '/forgot-password') return renderForgotPassword();
  if (path === '/rehber') return renderGuide();
  if (path === '/davet') return renderAcceptInvite();
  if (path === '/sozlesme') return renderTerms();
  const billingResult = path.match(/^\/billing\/result\/([^/?#]+)/);
  if (billingResult) return renderBillingResult(decodeURIComponent(billingResult[1]));
  if (!store.token && path === '/register') return renderAuth('register');
  if (!store.token && path === '/login') return renderAuth('login');
  if (!store.token) { navigate('/login', { replace: true }); return; }
  /* ⚠️⚠️ ÖDEME ADIMINA GERİ DÖN (08-12). `mountCheckoutForm` ikinci checkout
     denemesinde sayfayı yenilemek zorunda (`iyziInit` sıfırlanamıyor) ve
     yenileme bellekteki `onboardingWizard`ı siliyordu; geriye token kaldığı
     için kullanıcı doğruca PANELE düşüyordu. Kullanıcı bunu "ödemeye geç
     diyince oluşmamış hesabın panel kısmına atıyor" diye bildirdi.
     Yenilemeden önce paket sessionStorage'a yazılıyor; burada okunup sihirbaz
     doğrudan ödeme adımında yeniden kuruluyor.
     ⚠️ Okuma TEK KULLANIMLIK (`saklananOdemePaketi` okurken siliyor): aksi
        hâlde kullanıcı ödemeden vazgeçip panele gitse bile her yenilemede
        ödeme ekranına geri fırlardı. */
  /* ⚠️⚠️ ÖDEMEDEN DÖNEN KULLANICIYI PANELE DEĞİL SİHİRBAZA AL (08-13).
     Ödeme bitince iyzico callback'e, sunucu da `BILLING_RESULT_URL`e
     (bugün `/dashboard`) yolluyor. Sihirbaz bellekte olmadığı için kullanıcı
     kurulumun ORTASINDA panele düşüyordu: ne sitesini girmiş ne taraması
     başlamıştı, üstelik e-postası doğrulanmadığı için panel uçları 403
     dönüp "Veriler yüklenemedi" yazıyordu. Kullanıcı bunu ekran görüntüsüyle
     bildirdi ("diğer adımlara gidilmeli direkt panele atılmamalı").
     İşareti `/odeme` sayfası bırakıyor; gerekçesi orada.
     ⚠️⚠️ İŞARET "ÖDENDİ" DEMEK DEĞİL (08-14 düzeltmesi): burada doğrudan
        `odendi:true` veriliyordu ve kartı reddedilen kullanıcı da 'Ödeme ✓'
        görüyordu. Hüküm `odemeDonusunuIsle`ye taşındı; orası `?status`
        parametresini ve `/billing/status` abonelik kaydını okuyor. */
  const odemeDonusu = odemeDonusIsareti();
  if (odemeDonusu) {
    odemeDonusunuIsle(odemeDonusu);
    return;
  }
  const bekleyenOdeme = saklananOdemePaketi();
  if (bekleyenOdeme) {
    renderSignupOnboarding({ paket: bekleyenOdeme, odemeBekliyor: true });
    return;
  }
  /* YARIM KALAN SİHİRBAZI BIRAKTIĞI ADIMDA AÇ — SİHİRBAZIN KENDİ ADRESLERİNDE.
     Kullanıcının iki kez bildirdiği bug: "onboarding'de F5 yapınca panele
     atıyor". Liste 08-14'te yalnız `/register`di ve o gün eksikti: sihirbaz
     panelden "yeni site ekle" ile ve ödeme dönüşünde `/dashboard` üstünde de
     çiziliyor, orada F5 kullanıcıyı panele düşürüyordu (08-15'te ölçüldü).
     ARTIK `/kurulum` VAR ve sihirbaz oraya taşınıyor; gerekçesi
     `sihirbazAdresiniKoru()` üstünde.

     `/dashboard` VE KÖK LİSTEDE YOK, DEĞİŞMEDİ. Sihirbazda görünür çıkış
     düğmesi yok (08-14 kullanıcı kararı, "Panele dön" komple kaldırıldı); panel
     adresleri kaydı geri yükleseydi 2.-4. adımda bırakan kullanıcı her panel
     ziyaretinde sihirbaza fırlar ve panele hiç ulaşamazdı (denetimde ölçülen
     kafes). Panelin adresi kayda bakmıyor, sihirbazın adresi bakıyor: ikisi
     ayrı olduğu için artık birinden feragat etmek gerekmiyor.

     Kayıt iki yerde siliniyor: kurulum tamamlanınca ve `store.clear()` (çıkış /
     401). Bunun dışında 6 saatlik ömrüyle ya da sekme kapanınca sönümleniyor
     (`sessionStorage`). */
  const sihirbazYolu = path === '/register' || path === SIHIRBAZ_ADRESI;
  const yarimSihirbaz = sihirbazYolu ? sihirbazDurumunuOku() : null;
  if (yarimSihirbaz) {
    kayitliSihirbaziAc(yarimSihirbaz);
    return;
  }
  /* KAYITSIZ `/kurulum` PANELE GİDER (08-15). Bu adrese üç yoldan gelinebilir:
     yenileme (kayıt var, yukarıda yakalandı), adres çubuğuna elle yazma ve
     ödeme onay sayfasından dönüş. Son ikisinde kurulacak bir şey yoksa boş
     sihirbaz açmak yanlış olurdu: aboneliğini YENİLEYEN mevcut müşteri de
     ödeme sonrası buraya düşebiliyor ve ona "yeni site ekle" formu çıkardı.
     Kayıt yoksa hüküm net: kurulum yok, panele git. */
  if (path === SIHIRBAZ_ADRESI) {
    navigate('/dashboard', { replace: true });
    return;
  }
  // PANEL YENİDEN TASARIM: yeni prototip overview = VARSAYILAN panel ekranı (/, /dashboard, vb.).
  // deep-link: panel URL'leri yeni overview-içi ekranlara açılır.
  // /admin → yeni tasarım admin ekranı (wireOverview ADMIN ise #screens'e ekler).
  /* ⚠️⚠️ 08-14: BURADAKİ ESKİ YORUM YALAN SÖYLÜYORDU. "(/tenant/* → overview =
     tenant görünümü)" yazıyordu ama `deepMap` içinde `/tenant` YOKTU ve
     `renderTenant` da `route()`tan çağrılmıyor. Sonuç: Yönetim ekranındaki
     tenant adlarına (ve duplicate listesindekilere) tıklayan ADMIN genel Genel
     Bakış'a düşüyor, adres çubuğunda `/tenant/:id` kalıyor ve BAŞKA bir
     tenant'ın verisi açılıyordu.
     ⚠️ Kimlik `selectedTenantId`e yazılıyor: `wireOverviewData` primary tenant'ı
        zaten bu değişkenden seçiyor, yani ayrı bir ekran yazmaya gerek yok.
     ⚠️ Yönetim ekranından gelen kimlik BAŞKA bir workspace'e ait olabilir; o
        durumda portföyde bulunmaz ve panel kendi ilk tenant'ını gösterir
        (uçlar zaten sahiplik kapısında, sızıntı yok). */
  const tenantYolu = path.match(/^\/tenant\/([^/?#]+)/);
  if (tenantYolu){
    selectedTenantId = decodeURIComponent(tenantYolu[1]);
    pendingPanelScreen = 'overview';
    return renderOverview();
  }
  const deepMap = { '/profil': 'profile', '/billing': 'billing', '/queries': 'visibility', '/admin': 'admin' };
  if (deepMap[path]) pendingPanelScreen = deepMap[path];
  return renderOverview();
}

$('#logoutBtn').onclick = async () => {
  // Sunucuda refresh token ailesini iptal et (en iyi çaba; ağ hatası akışı bozmaz).
  try { await fetch('/api/auth/logout', { method: 'POST', headers: { 'Content-Type': 'application/json', ...(store.token ? { Authorization: `Bearer ${store.token}` } : {}) }, body: JSON.stringify({ refreshToken: store.refreshToken }) }); } catch { /* yok say */ }
  store.clear(); navigate('/login', { replace: true });
};
// Tüm cihazlardaki oturumları kapat: sessionVersion bump (tüm access JWT'ler düşer)
// + tüm refresh token'lar iptal. Token sızıntısında kill-switch.
$('#logoutAllBtn').onclick = async () => {
  if (!confirm('Bu hesabın TÜM cihazlardaki oturumları kapatılacak (bu cihaz dâhil). Token sızdığını düşünüyorsan kullan.\n\nDevam edilsin mi?')) return;
  try {
    await api('/api/auth/logout-all', { method: 'POST' });
    toast('Tüm oturumlar kapatıldı. Tekrar giriş yapın.', 'ok');
  } catch (err) {
    toast(err.message, 'error');
  }
  store.clear(); navigate('/login', { replace: true });
};
applyTheme(themeStore.value);
bindThemeControls();
normalizeLegacyRoute();
document.addEventListener('click', (event) => {
  if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  const anchor = event.target.closest?.('a[href]');
  if (!anchor || anchor.target || anchor.hasAttribute('download')) return;
  const url = new URL(anchor.href, location.origin);
  if (url.origin !== location.origin || !isAppRoutePath(url.pathname)) return;
  event.preventDefault();
  navigate(`${url.pathname}${url.search}`);
});
// ───────────────────── Sade alan doğrulaması (native balon YOK) ─────────────────────
/* Kullanıcı isteği (08-08): "hata mesajı kutu içinde çıkmasın, daha sade olsun,
   kırmızı yazı olsun". Chrome'un kendi doğrulama baloncuğu (beyaz kutu +
   turuncu ünlem) kaldırıldı; yerine alanın altında düz kırmızı satır geliyor.

   ⚠️⚠️ İKİ PARÇA BİRLİKTE ÇALIŞIYOR, BİRİNİ KALDIRIRSAN DİĞERİ ÖLÜR:
     1. `form.noValidate` — bu OLMADAN tarayıcı formu kendisi durdurur,
        `submit` olayı HİÇ ateşlenmez ve aşağıdaki kod çalışmaz. Balon geri
        gelir.
     2. Yakalama evresindeki `submit` dinleyicisi — `capture:true` ŞART.
        Formların kendi işleyicileri `form.onsubmit = ...` şeklinde, yani hedef
        evresinde. Belge üzerinde yakalama evresi onlardan ÖNCE çalışıyor;
        `stopPropagation` ile geçersiz form asla kendi işleyicisine ulaşmıyor.
        `capture` olmadan istek yine de sunucuya giderdi.

   ⚠️⚠️ MutationObserver GEREKLİ, tek seferlik tarama YETMEZ. Bu bir SPA:
      formlar `view().innerHTML = ...` ile sonradan basılıyor. Boot anında
      taransaydı yalnız o an ekranda olan form korunurdu; login'e sonradan
      gidildiğinde balon geri gelirdi.

   ⚠️ Mesajlar `textContent` ile yazılıyor, `innerHTML` ile DEĞİL — metnin bir
      kısmı alan etiketinden (DOM'dan) geliyor.

   ⚠️ `checkValidity()` kullanılıyor, `reportValidity()` DEĞİL. İkincisi
      balonu geri getirir. */
let _hataSayaci = 0;

function alanHataMetni(el) {
  const v = el.validity;
  /* ⚠️⚠️ `.set-field` LİSTEYE EKLENDİ (08-14). Yeni panelin form dili bu sınıfı
     kullanıyor; kap listesinde olmadığı için hata mesajları hep genel
     "Bu alanı doldurun."a düşüyordu ve kullanıcı hangi alanın eksik olduğunu
     ancak kırmızı satırın konumundan anlıyordu. */
  const etiket = (el.closest('.frow, .fld, .set-field')?.querySelector('label')?.textContent || '').trim();
  if (v.valueMissing) {
    if (el.type === 'checkbox') return 'Devam etmek için bu kutuyu işaretleyin.';
    if (el.type === 'email') return 'E-posta adresinizi yazın.';
    if (el.type === 'password') return 'Şifrenizi yazın.';
    if (el.tagName === 'SELECT') return 'Bir seçim yapın.';
    return etiket ? etiket + ' alanını doldurun.' : 'Bu alanı doldurun.';
  }
  if (v.typeMismatch && el.type === 'email') return 'Geçerli bir e-posta adresi yazın.';
  if (v.typeMismatch && el.type === 'url') return 'Adres https:// ile başlamalı.';
  if (v.tooShort) return `En az ${el.minLength} karakter olmalı.`;
  /* ⚠️ `title` VARSA O KAZANIR (08-14): "Bu alanın biçimi uygun değil." cümlesi
     hangi biçimin beklendiğini söylemiyor ve fatura formunda tam bu yüzden
     çıkmaza dönüyordu (telefon/ad desenleri eklendi, kullanıcı neyi
     düzelteceğini göremiyordu). Alanlar beklenen biçimi `title` ile taşıyor. */
  if (v.patternMismatch) return String(el.title || '').trim() || 'Bu alanın biçimi uygun değil.';
  // Son çare: tarayıcının kendi metni (balon değil, sadece metin).
  return el.validationMessage || 'Bu alan geçersiz.';
}

function alanHatasiGoster(el, metin) {
  // ⚠️ `.set-field` burada da şart: yoksa hata satırı flex bir satırın içine
  //    girip input ile düğmenin arasına sıkışıyor (gerekçe `alanHataMetni`de).
  const kap = el.closest('.frow, .fld, .frow-flex, .set-field') || el.parentElement;
  if (!kap) return;
  const id = `fhata-${++_hataSayaci}`;
  const p = document.createElement('p');
  p.className = 'fhata';
  p.id = id;
  // rol=alert: ekran okuyucu satırı belirdiği anda okusun.
  p.setAttribute('role', 'alert');
  p.textContent = metin;
  kap.appendChild(p);
  el.setAttribute('aria-invalid', 'true');
  el.setAttribute('aria-describedby', id);
}

function alanHatasiTemizle(kok) {
  kok.querySelectorAll('.fhata').forEach((x) => x.remove());
  kok.querySelectorAll('[aria-invalid="true"]').forEach((x) => {
    x.removeAttribute('aria-invalid');
    x.removeAttribute('aria-describedby');
  });
}

/**
 * Bir formu SADE hata satırlarıyla doğrular; geçerliyse true döner.
 *
 * ⚠️⚠️ `form.reportValidity()` YERİNE BUNU KULLAN. `reportValidity()`
 *    `noValidate` bayrağını dinlemez ve TARAYICI BALONCUĞUNU yine gösterir —
 *    08-08'de fatura formunda tam bu oldu: bütün formlarda baloncuk
 *    kaldırılmıştı ama checkout yolunda geri geliyordu, çünkü orası submit
 *    olayından değil doğrudan `reportValidity()`den geçiyor.
 * ⚠️ Yakalama evresindeki submit dinleyicisi bu yolu GÖRMÜYOR (form hiç
 *    submit edilmiyor, buton `onclick` ile checkout'u başlatıyor).
 */
function formGecerliMi(form) {
  if (!form) return false;
  alanHatasiTemizle(form);
  const hatalilar = Array.from(form.elements).filter((el) => el.willValidate && !el.checkValidity());
  if (!hatalilar.length) return true;
  hatalilar.forEach((el) => alanHatasiGoster(el, alanHataMetni(el)));
  hatalilar[0].focus();
  hatalilar[0].scrollIntoView({ block: 'center', behavior: 'smooth' });
  return false;
}

function sadeDogrulamaKur() {
  const balonuKapat = (kok) => {
    if (kok.nodeType !== 1 && kok.nodeType !== 9) return;
    if (kok.tagName === 'FORM') kok.noValidate = true;
    kok.querySelectorAll?.('form').forEach((f) => { f.noValidate = true; });
  };
  balonuKapat(document);
  new MutationObserver((kayitlar) => {
    kayitlar.forEach((k) => k.addedNodes.forEach(balonuKapat));
  }).observe(document.documentElement, { childList: true, subtree: true });

  document.addEventListener('submit', (e) => {
    const f = e.target;
    if (!(f instanceof HTMLFormElement)) return;
    alanHatasiTemizle(f);
    const hatalilar = Array.from(f.elements).filter((el) => el.willValidate && !el.checkValidity());
    if (!hatalilar.length) return;
    e.preventDefault();
    e.stopPropagation();
    hatalilar.forEach((el) => alanHatasiGoster(el, alanHataMetni(el)));
    hatalilar[0].focus();
  }, true);

  /* ─── TELEFONU ODAKTAN ÇIKARKEN E.164'E ÇEVİR ───
     ⚠️⚠️ Gerekçe `telefonNormalize` tanımında: Türkiye'de yazılan `05551112233`
        sunucunun `^\+[1-9]\d{9,14}$` desenine takılıyor ve 08-14'e kadar bu
        istemciden geçip 400'e, oradan da kırılmaz bir "Tekrar dene" döngüsüne
        dönüşüyordu. Dönüşüm GÖRÜNÜR olsun diye alanın kendi değerine yazılıyor.
     ⚠️ `blur` KABARMAZ, yakalama evresi ŞART (`true`); `focusout` yerine blur
        seçildi ki dinleyici yalnız alanın kendisinde koşsun.
     ⚠️ TEK DİNLEYİCİ, BELGE ÜZERİNDE: fatura formu iki yüzeyde (panel +
        sihirbaz) ve her yeniden çizimde sıfırdan basılıyor; alana tek tek
        bağlamak hem birikirdi hem yeni yüzeyde unutulurdu. */
  document.addEventListener('blur', (e) => {
    const el = e.target;
    if (!el || el.tagName !== 'INPUT' || el.name !== 'gsmNumber') return;
    const yeni = telefonNormalize(el.value);
    if (yeni !== el.value) el.value = yeni;
  }, true);

  // Kullanıcı düzeltmeye başlayınca o alanın satırı hemen gitsin.
  const temizle = (e) => {
    const el = e.target;
    if (!el?.getAttribute || el.getAttribute('aria-invalid') !== 'true') return;
    el.removeAttribute('aria-invalid');
    const id = el.getAttribute('aria-describedby');
    if (id) document.getElementById(id)?.remove();
    el.removeAttribute('aria-describedby');
  };
  document.addEventListener('input', temizle, true);
  document.addEventListener('change', temizle, true);
}

sadeDogrulamaKur();

window.addEventListener('popstate', route);
route();
