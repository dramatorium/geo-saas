/* GEO SaaS — Panel (no-build, vanilla ES module). Mevcut JSON API'ye JWT ile konuşur. */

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
  clear() { localStorage.removeItem(TOKEN_KEY); localStorage.removeItem(ROLE_KEY); localStorage.removeItem(REFRESH_KEY); },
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
const APP_ROUTE_PATTERN = /^\/(?:login|register|forgot-password|resend-verification|verify-email|reset-password|dashboard|admin|billing|tenant|sozlesme|rehber)(?:\/|$)/;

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
    error.code = data?.code || null;
    throw error;
  }
  return data;
}

// ───────────────────────── UI yardımcıları ─────────────────────────
const $ = (sel) => document.querySelector(sel);
const view = () => $('#view');
function esc(s) { return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
function pct(v) { return typeof v === 'number' ? `%${Math.round(v)}` : '—'; }
function num(v) { return Math.round(Number(v) || 0).toLocaleString('tr-TR'); }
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
async function copyText(value) {
  const text = String(value || '');
  if (!text) return;
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    ta.remove();
  }
  toast('Kopyalandı.', 'ok');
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
function syncThemeControls(root = document) {
  const theme = document.documentElement.dataset.theme === 'light' ? 'light' : 'dark';
  root.querySelectorAll('[data-theme-toggle]').forEach((btn) => {
    const nextLabel = theme === 'dark' ? 'Aydınlık tema' : 'Koyu tema';
    btn.setAttribute('title', nextLabel);
    btn.setAttribute('aria-label', nextLabel);
    const icon = btn.querySelector('[data-theme-icon]');
    if (icon) icon.textContent = theme === 'dark' ? '☀' : '☾';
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
// v2 app-level sol sidebar (çalışma-alanı / workspace). #appSidebar'a yazar, gövdeyi grid'e alır.
function setAppSidebar(htmlStr, title) {
  const el = $('#appSidebar');
  if (!el) return;
  el.innerHTML = htmlStr;
  el.classList.remove('hidden');
  document.body.classList.add('has-sidebar', 'sidebar-mode');
  const tt = $('#topbarTitle');
  if (tt && title) { tt.textContent = title; tt.classList.remove('hidden'); }
}
function workspaceSidebar(active = 'sites') {
  const isAdmin = store.role === 'ADMIN';
  const link = (href, icon, label, isActive, badge) =>
    `<a class="gv2pf-nav-item${isActive ? ' is-active' : ''}" href="${href}"${isActive ? ' aria-current="page"' : ''}><span class="ic" aria-hidden="true">${icon}</span><span class="nm">${esc(label)}</span>${badge ? `<span class="bdg tnum">${esc(badge)}</span>` : ''}</a>`;
  return `<div class="gv2pf-side">
    <div class="gv2pf-brand"><span class="mk" aria-hidden="true">◧</span><span class="nm">geo-saas</span></div>
    <a class="gv2pf-ws" href="/dashboard" title="Tüm siteler"><span class="av" aria-hidden="true">◧</span><span class="meta"><span class="n">Tüm Siteler</span><span class="d">GEO çalışma alanı</span></span><span class="ar" aria-hidden="true">▾</span></a>
    <button type="button" class="gv2pf-search" id="gv2pfSearch" aria-label="Sitelerde ara"><span aria-hidden="true">⌕</span><span class="t">Ara…</span><span class="kbd">⌘K</span></button>
    <nav class="gv2pf-nav" aria-label="Çalışma alanı">
      <div class="gv2pf-grp">Çalışma Alanı</div>
      ${link('/dashboard', '▤', 'Siteleriniz', active === 'sites')}
      <button type="button" class="gv2pf-nav-item" id="gv2wsBulk"><span class="ic" aria-hidden="true">⟳</span><span class="nm">Toplu tarama</span></button>
      <div class="gv2pf-grp">Hesap</div>
      ${link('/rehber', '▦', 'Rehber', active === 'guide')}
      ${isAdmin ? link('/admin', '⚙', 'Yönetim', active === 'account', 'ADMIN') : link('/billing', '▤', 'Faturalandırma', active === 'account')}
      ${link('/profil', '⋯', 'Ayarlar', active === 'settings')}
    </nav>
  </div>`;
}

function chrome(show) {
  $('#topbar').classList.toggle('hidden', !show);
  $('#adminNav')?.classList.toggle('hidden', store.role !== 'ADMIN');
  // Admin sınırsızdır; billing menüsü gösterilmez.
  $('#billingNav')?.classList.toggle('hidden', store.role === 'ADMIN');
  // Sağ-üst profil (avatar + rol) — her oturumlu ekranda görünür.
  if (show) {
    const role = store.role || '';
    const avEl = $('#topProfileAv');
    if (avEl) avEl.textContent = (store.email || role || 'H').trim().charAt(0).toLocaleUpperCase('tr-TR') || 'H';
    const rlEl = $('#topProfileRole'); if (rlEl) rlEl.textContent = role;
  }
  // v2: çıkışta app sidebar'ı sıfırla (dashboard yeniden açar)
  $('#appSidebar')?.classList.add('hidden');
  document.body.classList.remove('has-sidebar', 'sidebar-mode');
  const _tt = $('#topbarTitle'); if (_tt) { _tt.textContent = ''; _tt.classList.add('hidden'); }
}

function routeParams() {
  return new URLSearchParams(location.search);
}

function authShell(content) {
  chrome(false);
  view().innerHTML = `
    <div class="max-w-md mx-auto mt-16">
      <div class="flex justify-end mb-4">
        <button type="button" class="theme-toggle btn glass rounded-full text-gray-300 hover:text-white" data-theme-toggle title="Tema değiştir" aria-label="Tema değiştir">
          <span data-theme-icon>☀</span>
        </button>
      </div>
      <div class="text-center mb-8">
        <div class="text-2xl font-bold text-white">GEO<span class="text-cyan-400">SaaS</span></div>
        <p class="text-gray-500 text-sm mt-1">AI motorlarında görünürlük paneli</p>
      </div>
      ${content}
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

const WIZARD_STEPS = ['Site', 'İşletme', 'Rakipler', 'Kurulum', 'Tarama'];

let onboardingPollTimer = null;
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
  installMethod: 'wordpress',
  loading: false,
  loadingCompetitors: false,
  trackerId: '',
  status: null,
};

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
  return `<label class="block">
    <span class="block mb-1.5" style="font-size:13px;font-weight:600;color:var(--ink);">${esc(label)}${required ? ' <span style="color:var(--neg);">*</span>' : ''}</span>
    <input name="${esc(name)}" type="${esc(type)}" ${required ? 'required' : ''} value="${esc(value)}" placeholder="${esc(placeholder)}" class="field">
  </label>`;
}

function wizardSectorField() {
  return `<label class="block">
    <span class="block mb-1.5" style="font-size:13px;font-weight:600;color:var(--ink);">Sektör</span>
    <input name="sector" type="text" list="businessSectorOptions" required value="${esc(onboardingWizard.sector)}" placeholder="Seçin veya sektörünüzü yazın" autocomplete="off" class="field">
    <datalist id="businessSectorOptions">
      ${BUSINESS_SECTORS.map((sector) => `<option value="${esc(sector)}"></option>`).join('')}
    </datalist>
    <span class="block mt-1" style="font-size:11px;color:var(--sub);">Listede yoksa kendi sektörünüzü yazabilirsiniz.</span>
  </label>`;
}

function wizardProgress() {
  return `<div class="wizard-dots">
    ${WIZARD_STEPS.map((_label, idx) => `<span class="wizard-dot${onboardingWizard.step === idx + 1 ? ' is-active' : ''}"></span>`).join('')}
  </div>`;
}

function onboardingWizardShell() {
  return `
    <section class="onboarding-card">
      <div class="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3 mb-4">
        <div>
          <h2 class="text-base font-semibold text-white">Yeni site kurulumu</h2>
          <p class="text-sm text-gray-500 mt-1">Siteyi doğrulayın, rakipleri seçin ve ilk görünürlük taramasını başlatın.</p>
        </div>
        <span class="badge neutral w-fit">Plan kotasına dahil</span>
      </div>
      <div id="onboardingWizard"></div>
    </section>`;
}

function validationNote() {
  if (onboardingWizard.reachable === null) return '';
  if (onboardingWizard.reachable) {
    return `<div class="text-xs text-emerald-300 bg-emerald-500/10 border border-emerald-400/20 rounded-lg px-3 py-2">URL doğrulandı: ${esc(onboardingWizard.normalizedUrl)}</div>`;
  }
  return `<div class="text-xs text-amber-300 bg-amber-500/10 border border-amber-400/20 rounded-lg px-3 py-2">URL biçimi geçerli, fakat site içeriği şu an okunamadı. Yine de devam edebilirsiniz.</div>`;
}

function selectedCompetitors() {
  const selected = new Set(onboardingWizard.selectedCompetitorUrls);
  return onboardingWizard.competitors.filter((c) => selected.has(c.url));
}

function competitorRows() {
  if (onboardingWizard.loadingCompetitors) return spinner('Rakipler bulunuyor…');
  if (!onboardingWizard.competitors.length) {
    return `<div class="wizard-note">Otomatik rakip bulunamadı. Aşağıdan manuel URL ekleyebilirsiniz.</div>`;
  }
  const selected = new Set(onboardingWizard.selectedCompetitorUrls);
  return `<div class="space-y-2">
    ${onboardingWizard.competitors.map((c) => `<label class="wizard-row" style="align-items:flex-start;cursor:pointer;">
      <input type="checkbox" data-competitor-url="${esc(c.url)}" ${selected.has(c.url) ? 'checked' : ''} style="margin-top:2px;accent-color:var(--accent);">
      <span class="min-w-0">
        <span class="block truncate" style="font-size:13.5px;color:var(--ink);">${esc(c.name || domainLabel(c.url))}</span>
        <span class="block truncate" style="font-size:11.5px;color:var(--sub);">${esc(c.url)}</span>
      </span>
    </label>`).join('')}
  </div>`;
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
  if (onboardingWizard.step === 1) {
    return `<div class="wizard-head"><h3>Hoş geldiniz</h3><p>Başlamak için web sitenizin adresini girin; profilinizi sizin için çıkaralım.</p></div>
    <form id="wizardUrlForm" class="space-y-4" style="max-width:440px;margin:0 auto;">
      ${wizardField({ label: 'Web siteniz', name: 'url', type: 'url', value: onboardingWizard.url || onboardingWizard.normalizedUrl, placeholder: 'https://siteniz.com', required: true })}
      ${validationNote()}
      <div class="wizard-actions">
        <button class="dbtn dbtn-solid" style="min-width:200px;justify-content:center;border-radius:12px;" ${onboardingWizard.loading ? 'disabled' : ''}>${onboardingWizard.loading ? 'Doğrulanıyor…' : 'Devam et'}</button>
      </div>
    </form>`;
  }

  if (onboardingWizard.step === 2) {
    return `<div class="wizard-head"><h3>Marka profilinizi inceleyin</h3><p>Web sitenize dayalı bir marka profili oluşturduk. Detayları inceleyip düzenleyebilirsiniz.</p></div>
    <form id="wizardBusinessForm" class="space-y-4" style="max-width:560px;margin:0 auto;">
      <div class="wizard-note">Aşağıdaki bilgiler markanızı tam yansıtmıyorsa düzenleyin. Cloudflare gibi bot koruması, sitenize erişimimizi kısıtlamış olabilir.</div>
      <div class="grid sm:grid-cols-2 gap-3">
        ${wizardField({ label: 'Marka adı', name: 'businessName', value: onboardingWizard.businessName, placeholder: 'Acme Diş Kliniği', required: true })}
        ${wizardSectorField()}
        ${wizardField({ label: 'Ana konum', name: 'city', value: onboardingWizard.city, placeholder: 'İstanbul', required: true })}
      </div>
      <div class="wizard-actions" style="justify-content:space-between;">
        <button type="button" data-wizard-back class="dbtn" style="min-width:140px;justify-content:center;border-radius:12px;">Geri</button>
        <button class="dbtn dbtn-solid" style="min-width:140px;justify-content:center;border-radius:12px;">Devam et</button>
      </div>
    </form>`;
  }

  if (onboardingWizard.step === 3) {
    return `<div class="wizard-head"><h3>Rakiplerinizi inceleyin</h3><p>Bu rakipler pazar konumunuzu analiz etmemize yardımcı olur. İnceleyip düzenleyebilirsiniz.</p></div>
    <div class="space-y-4" style="max-width:560px;margin:0 auto;">
      ${competitorRows()}
      <form id="manualCompetitorForm" class="flex gap-2">
        <input name="url" type="url" placeholder="https://rakip-site.com" class="field" style="flex:1;min-width:0;">
        <button class="dbtn" style="border-radius:12px;">Ekle</button>
      </form>
      <div class="wizard-actions" style="justify-content:space-between;">
        <button type="button" data-wizard-back class="dbtn" style="min-width:140px;justify-content:center;border-radius:12px;">Geri</button>
        <button type="button" id="wizardCompetitorNext" class="dbtn dbtn-solid" style="min-width:140px;justify-content:center;border-radius:12px;">Devam et</button>
      </div>
    </div>`;
  }

  if (onboardingWizard.step === 4) {
    return `<div class="wizard-head"><h3>Kurulumu tamamlayın</h3><p>Sitenizi nasıl bağlayacağınızı seçin ve ilk taramayı başlatın.</p></div>
    <div class="space-y-4" style="max-width:560px;margin:0 auto;">
      <div class="grid sm:grid-cols-3 gap-2" id="installMethodChoices">
        ${Object.entries(INSTALL_METHODS).map(([key, label]) => {
          const active = onboardingWizard.installMethod === key;
          return `<button type="button" data-install-method="${key}" style="text-align:left;border-radius:12px;border:1px solid ${active ? 'var(--accent)' : 'var(--hair)'};background:${active ? 'var(--accent-soft)' : 'var(--card)'};padding:13px;cursor:pointer;font-family:inherit;">
            <span style="display:block;font-size:13px;font-weight:660;color:var(--ink);">${esc(label)}</span>
            <span style="display:block;font-size:11px;color:var(--sub);margin-top:3px;">${key === 'wordpress' ? 'Eklenti ile bağlanır' : key === 'cloudflare' ? 'Worker üzerinden bağlanır' : 'API çıktıları manuel alınır'}</span>
          </button>`;
        }).join('')}
      </div>
      <div style="border:1px solid var(--hair);background:var(--card);border-radius:14px;padding:16px;">
        <div style="font-size:11px;letter-spacing:.1em;text-transform:uppercase;color:var(--sub);font-weight:600;margin-bottom:10px;">Özet</div>
        <div class="grid sm:grid-cols-2 gap-2" style="font-size:12.5px;">
          <div style="color:var(--sub);" class="truncate">Site: <span style="color:var(--ink);">${esc(onboardingWizard.normalizedUrl || onboardingWizard.url)}</span></div>
          <div style="color:var(--sub);" class="truncate">Marka: <span style="color:var(--ink);">${esc(onboardingWizard.businessName)}</span></div>
          <div style="color:var(--sub);" class="truncate">Sektör/konum: <span style="color:var(--ink);">${esc([onboardingWizard.sector, onboardingWizard.city].filter(Boolean).join(' · '))}</span></div>
          <div style="color:var(--sub);" class="truncate">Rakip: <span style="color:var(--ink);">${selectedCompetitors().length || 0} seçili</span></div>
        </div>
      </div>
      <div class="wizard-actions" style="justify-content:space-between;">
        <button type="button" data-wizard-back class="dbtn" style="min-width:140px;justify-content:center;border-radius:12px;">Geri</button>
        <button type="button" id="wizardSubmit" class="dbtn dbtn-solid" style="min-width:170px;justify-content:center;border-radius:12px;" ${onboardingWizard.loading ? 'disabled' : ''}>${onboardingWizard.loading ? 'Başlatılıyor…' : 'Kurulumu tamamla'}</button>
      </div>
    </div>`;
  }

  const status = onboardingWizard.status;
  return `<div class="space-y-4">
    <div class="bg-black/25 border border-white/5 rounded-xl p-4">
      <div class="flex items-start justify-between gap-3 mb-3">
        <div>
          <div class="text-sm font-semibold text-white">İlk tarama durumu</div>
          <div class="text-xs text-gray-500 mt-1">${esc(onboardingWizard.normalizedUrl || onboardingWizard.url)}</div>
        </div>
        ${statusBadge(status?.scan)}
      </div>
      <div class="grid sm:grid-cols-3 gap-3 text-xs">
        <div class="rounded-lg bg-white/5 border border-white/5 p-3"><div class="text-gray-500">Onboarding</div><div class="text-gray-200 mt-1">${esc(status?.onboarding?.label || 'Bekliyor')}</div></div>
        <div class="rounded-lg bg-white/5 border border-white/5 p-3"><div class="text-gray-500">İlk tarama</div><div class="text-gray-200 mt-1">${esc(status?.scan?.label || 'Bekliyor')}</div></div>
        <div class="rounded-lg bg-white/5 border border-white/5 p-3"><div class="text-gray-500">Skor</div><div class="text-gray-200 mt-1">${status?.latestMetric ? pct(status.latestMetric.score) : '—'}</div></div>
      </div>
      ${status?.tenant ? `<a href="/tenant/${status.tenant.id}" class="btn inline-block mt-4 bg-white/5 hover:bg-white/10 border border-white/10 text-sm px-4 py-2 rounded-lg">Site detayına git</a>` : ''}
      ${status?.onboarding?.errorLog ? `<div class="mt-3 text-xs text-red-300 bg-red-500/10 border border-red-400/20 rounded-lg p-3 whitespace-pre-wrap">${esc(status.onboarding.errorLog)}</div>` : ''}
    </div>
    <button type="button" id="wizardReset" class="btn text-sm text-cyan-300 hover:text-cyan-200">Yeni site ekle</button>
  </div>`;
}

function renderOnboardingWizard() {
  const el = $('#onboardingWizard');
  if (!el) return;
  el.innerHTML = `${wizardStepContent()}${wizardProgress()}`;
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
    toast(err.message, 'error');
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
    onboardingWizard.step = 5;
    onboardingWizard.status = null;
    toast('Onboarding başlatıldı.', 'ok');
    loadOperations();
    pollTenants();
    pollOnboardingStatus();
  } catch (err) {
    toast(err.message, 'error');
  }
  onboardingWizard.loading = false;
  refreshPlan();
  renderOnboardingWizard();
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
  Object.assign(onboardingWizard, {
    step: 1,
    url: '',
    normalizedUrl: '',
    reachable: null,
    businessName: '',
    sector: '',
    city: '',
    competitors: [],
    selectedCompetitorUrls: [],
    installMethod: 'wordpress',
    loading: false,
    loadingCompetitors: false,
    trackerId: '',
    status: null,
  });
  renderOnboardingWizard();
}

function wireOnboardingWizard() {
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
    if (!onboardingWizard.competitors.some((c) => c.url === url)) {
      onboardingWizard.competitors.push({ name: domainLabel(url), url });
    }
    if (!onboardingWizard.selectedCompetitorUrls.includes(url)) {
      onboardingWizard.selectedCompetitorUrls.push(url);
    }
    renderOnboardingWizard();
  });

  document.querySelectorAll('[data-competitor-url]').forEach((input) => {
    input.addEventListener('change', () => {
      const url = input.dataset.competitorUrl;
      const selected = new Set(onboardingWizard.selectedCompetitorUrls);
      if (input.checked) selected.add(url);
      else selected.delete(url);
      onboardingWizard.selectedCompetitorUrls = [...selected];
    });
  });

  document.querySelectorAll('[data-install-method]').forEach((btn) => {
    btn.onclick = () => {
      onboardingWizard.installMethod = btn.dataset.installMethod;
      renderOnboardingWizard();
    };
  });

  document.querySelectorAll('[data-wizard-back]').forEach((btn) => {
    btn.onclick = () => {
      onboardingWizard.step = Math.max(1, onboardingWizard.step - 1);
      renderOnboardingWizard();
    };
  });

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
function renderAuth(mode = 'login') {
  const isLogin = mode === 'login';
  chrome(false);
  view().innerHTML = `
    <div class="auth-page">
      <div class="auth-top">
        <a class="auth-home" href="/" aria-label="GEO SaaS ana sayfa">
          <span class="auth-home-mark" aria-hidden="true"></span>
          <span class="auth-home-name">GEO SaaS</span>
        </a>
        <button type="button" class="theme-toggle terminal-icon-btn" data-theme-toggle title="Tema değiştir" aria-label="Tema değiştir"><span data-theme-icon>☀</span></button>
      </div>
      <div class="auth-layout${isLogin ? '' : ' auth-solo'}">
        <section class="auth-story">
          <div class="auth-eyebrow">Türkiye için AI görünürlük platformu</div>
          <h1 class="auth-title">Yapay zekâda görünür ol. Sonucu kanıtla.</h1>
          <p class="auth-lead">Markanızın ChatGPT, Gemini ve diğer cevap motorlarında ne kadar görünür olduğunu ölçün; teknik iyileştirmeleri yayınlayın ve değişimi aynı sorgularla takip edin.</p>
          <div class="auth-benefits">
            <article class="auth-benefit">
              <span class="auth-benefit-icon">01</span>
              <div class="auth-benefit-title">Çoklu motor ölçümü</div>
              <p class="auth-benefit-copy">Marka-nötr sorgularla görünürlüğü ve alıntı kaynaklarını birlikte izleyin.</p>
            </article>
            <article class="auth-benefit">
              <span class="auth-benefit-icon">02</span>
              <div class="auth-benefit-title">Öneriden uygulamaya</div>
              <p class="auth-benefit-copy">JSON-LD, llms.txt ve içerik aksiyonlarını sitenize güvenli biçimde taşıyın.</p>
            </article>
            <article class="auth-benefit">
              <span class="auth-benefit-icon">03</span>
              <div class="auth-benefit-title">Kanıtlı önce / sonra</div>
              <p class="auth-benefit-copy">Aynı sorgularla ölçülen değişimi ve güven aralığını açıkça görün.</p>
            </article>
            <article class="auth-benefit">
              <span class="auth-benefit-icon">04</span>
              <div class="auth-benefit-title">Ajans çalışma alanı</div>
              <p class="auth-benefit-copy">Birden fazla siteyi tek portföyde yönetin ve markalı rapor paylaşın.</p>
            </article>
          </div>
          <div class="auth-proof">
            <span>Türkçe-native</span><span>KVKK odaklı</span><span>2FA destekli</span><span>Şeffaf ölçüm</span>
          </div>
        </section>
        <section class="auth-card">
          <div class="auth-card-head">
            <div class="auth-card-title">${isLogin ? 'Tekrar hoş geldiniz' : 'Çalışma alanınızı oluşturun'}</div>
            <p class="auth-card-copy">${isLogin ? 'GEO görünürlüğünüzü ve aksiyonlarınızı yönetmek için giriş yapın.' : 'İlk teknik taramanız ve AI görünürlük ölçümünüz için hesabınızı açın.'}</p>
          </div>
          <div class="auth-tabs">
            <button data-mode="login" class="authtab ${isLogin ? 'is-active' : ''}">Giriş</button>
            <button data-mode="register" class="authtab ${!isLogin ? 'is-active' : ''}">Kayıt ol</button>
          </div>
          <form id="authForm" class="auth-form">
          ${isLogin ? '' : `<div class="auth-field"><label>Ad Soyad</label><input name="name" required autocomplete="name" placeholder="Adınız Soyadınız"></div>`}
          ${isLogin ? '' : `<div class="auth-field"><label>Şirket / çalışma alanı</label><input name="workspaceName" required autocomplete="organization" placeholder="Acme Ajans"></div>`}
          <div class="auth-field"><label>E-posta</label><input name="email" type="email" required autocomplete="email" placeholder="siz@sirketiniz.com"></div>
          <div class="auth-field"><label>Parola ${isLogin ? '' : '<span class="muted">(en az 8 karakter)</span>'}</label><div class="pw-wrap"><input name="password" type="password" required autocomplete="${isLogin ? 'current-password' : 'new-password'}" minlength="${isLogin ? 1 : 8}" placeholder="${isLogin ? 'Parolanız' : 'Güçlü bir parola oluşturun'}"><button type="button" class="pw-toggle" data-pw-toggle aria-label="Parolayı göster" title="Göster / gizle"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M1 12s4-7 11-7 11 7 11 7-4 7-11 7-11-7-11-7z"/><circle cx="12" cy="12" r="3"/></svg></button></div></div>
          ${isLogin ? '' : `
          <div class="auth-field"><label>Web siteniz</label><input name="website" type="url" required autocomplete="url" placeholder="https://siteniz.com"></div>
          <div class="auth-field"><label>Sektör</label><input name="sector" required placeholder="ör. e-ticaret, hukuk, sağlık, emlak"></div>
          <div class="auth-field"><label>Telefon</label><input name="phone" type="tel" required autocomplete="tel" placeholder="+90 ..."></div>
          <div class="auth-field"><label>Bizi nereden duydunuz?</label><select name="heardFrom" required><option value="">Seçin…</option><option>Google / arama</option><option>Sosyal medya</option><option>Tavsiye</option><option>Ajans / iş ortağı</option><option>Yapay zekâ asistanı</option><option>Diğer</option></select></div>`}
          ${isLogin ? '' : `<label class="flex items-start gap-2 text-xs muted leading-snug"><input type="checkbox" name="consent" class="mt-0.5 shrink-0"><span><a href="/sozlesme" target="_blank" class="lnk">Kullanım Şartları</a>'nı okudum ve kabul ediyorum.</span></label>`}
          <button type="submit" class="auth-submit">${isLogin ? 'Giriş yap' : 'Hesap oluştur'}</button>
          </form>
          ${isLogin ? '<div class="auth-foot"><a href="/forgot-password">Şifremi unuttum</a></div><div id="loginVerifyHint" class="hidden mt-3 text-center text-sm"><span class="text-amber-300">E-postanız henüz doğrulanmamış.</span> <a href="/resend-verification" class="lnk underline">Doğrulama e-postasını yeniden gönder</a></div>' : '<div class="auth-foot">Giriş yapmadan önce e-posta adresinizi doğrulamanız gerekir.</div>'}
          ${isLogin ? '' : '<div class="auth-dots"><i class="on"></i><i></i><i></i><i></i><i></i></div><div class="auth-steplbl">Adım 1 / 5 · Hesap</div>'}
        </section>
      </div>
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
        const sent = Boolean(result.verificationEmailSent || result.emailDelivery?.sent);
        renderEmailSent({
          title: sent ? 'Doğrulama e-postası gönderildi' : 'Hesabınız oluşturuldu',
          message: sent
            ? 'E-postanızdaki doğrulama bağlantısını açarak hesabınızı doğrulayın.'
            : (result.verificationLink
              ? 'E-posta gönderilemedi (SMTP yapılandırılmamış). Aşağıdaki doğrulama bağlantısını kullanın.'
              : 'Doğrulama e-postası gönderilemedi. Giriş yapabilmek için doğrulama bağlantısını yeniden isteyin.'),
          email: f.email,
          devLink: result.verificationLink,
          devLinkLabel: 'Doğrulama bağlantısını aç',
        });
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
      <div class="glass rounded-2xl p-6">
        <div class="text-sm font-semibold text-white mb-1">İki adımlı doğrulama</div>
        <p class="text-xs text-gray-400 mb-4">Authenticator uygulamandaki 6 haneli kodu gir.</p>
        <form id="totpForm" class="space-y-3">
          <input id="totpCode" inputmode="numeric" autocomplete="one-time-code" maxlength="32" placeholder="123456" class="w-full bg-black/30 border border-white/10 rounded-lg px-3 py-2 text-center tracking-widest text-lg focus:border-cyan-400 outline-none">
          <label class="flex items-center gap-2 text-xs text-gray-500"><input type="checkbox" id="useBackup"> Telefonum yok — yedek kurtarma kodu kullanacağım</label>
          <button type="submit" class="btn w-full bg-cyan-500 hover:bg-cyan-400 text-black font-semibold py-2.5 rounded-lg">Doğrula</button>
        </form>
        <div class="mt-4 text-center"><a href="/login" class="text-xs text-gray-500 hover:text-gray-300">← Girişe dön</a></div>
      </div>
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
      <div class="text-xs text-emerald-300 mb-3">✓ Etkin — girişte parolaya ek olarak authenticator kodu gerekiyor.</div>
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
          <div class="text-xs text-amber-300 mb-2">⚠️ Bu yedek kurtarma kodlarını GÜVENLİ bir yere kaydet — telefonunu kaybedersen tek giriş yolun. Tekrar gösterilmez.</div>
          <div class="grid grid-cols-2 gap-1 font-mono text-sm text-gray-200 bg-black/30 rounded-lg p-3 mb-2">${(r.backupCodes || []).map((c) => `<span>${esc(c)}</span>`).join('')}</div>
          <button id="twoFaDone" class="btn text-sm bg-white/5 hover:bg-white/10 border border-white/10 text-gray-200 px-4 py-2 rounded-lg">Kaydettim, tamam</button>`;
        $('#twoFaDone').onclick = () => render2faCard(true);
      } catch (err) { toast(err.message, 'error'); b.disabled = false; }
    };
  };
}

function renderEmailSent({ title, message, email, devLink = '', devLinkLabel = 'Bağlantıyı aç' } = {}) {
  authShell(`
    <div class="glass rounded-2xl p-6">
      <div class="text-lg font-bold text-white">${esc(title || 'E-posta gönderildi')}</div>
      <p class="text-sm text-gray-400 mt-2">${esc(message || 'İşlem bağlantısı e-posta adresinize gönderildi.')}</p>
      ${email ? `<div class="text-sm text-cyan-300 bg-cyan-500/10 border border-cyan-400/20 rounded-lg px-3 py-2 mt-4 truncate">${esc(email)}</div>` : ''}
      ${devLink ? `<a href="${esc(devLink)}" class="btn block text-center mt-4 bg-white/5 hover:bg-white/10 border border-white/10 text-sm px-4 py-2 rounded-lg">${esc(devLinkLabel)}</a>` : ''}
      <div class="flex flex-wrap gap-2 mt-5">
        <a href="/login" class="dbtn dbtn-solid dbtn-sm text-sm">Girişe dön</a>
        <a href="/forgot-password" class="btn bg-white/5 hover:bg-white/10 border border-white/10 text-sm px-4 py-2 rounded-lg">Şifre sıfırla</a>
      </div>
    </div>`);
}

function renderResendVerification() {
  authShell(`
    <div class="glass rounded-2xl p-6">
      <div class="text-lg font-bold text-white">Doğrulama e-postasını yeniden gönder</div>
      <p class="text-sm text-gray-400 mt-2">Hesabınız doğrulanmamışsa yeni doğrulama bağlantısı e-posta adresinize gönderilir.</p>
      <form id="resendVerificationForm" class="space-y-4 mt-5">
        <div><label class="block text-xs text-gray-400 mb-1">E-posta</label><input name="email" type="email" required class="w-full bg-black/30 border border-white/10 rounded-lg px-3 py-2 text-sm focus:border-cyan-400 outline-none"></div>
        <button type="submit" class="btn w-full bg-cyan-500 hover:bg-cyan-400 text-black font-semibold py-2.5 rounded-lg">Doğrulama e-postası gönder</button>
      </form>
      <div class="mt-4 text-center"><a href="/login" class="text-sm text-cyan-300 hover:text-cyan-200">Girişe dön</a></div>
    </div>`);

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
    <div class="glass rounded-2xl p-6">
      <div class="text-lg font-bold text-white">Şifremi unuttum</div>
      <p class="text-sm text-gray-400 mt-2">Hesabınız kayıtlıysa sıfırlama bağlantısı e-posta adresinize gönderilir.</p>
      <form id="forgotForm" class="space-y-4 mt-5">
        <div><label class="block text-xs text-gray-400 mb-1">E-posta</label><input name="email" type="email" required class="w-full bg-black/30 border border-white/10 rounded-lg px-3 py-2 text-sm focus:border-cyan-400 outline-none"></div>
        <button type="submit" class="btn w-full bg-cyan-500 hover:bg-cyan-400 text-black font-semibold py-2.5 rounded-lg">Sıfırlama e-postası gönder</button>
      </form>
      <div class="mt-4 text-center"><a href="/login" class="text-sm text-cyan-300 hover:text-cyan-200">Girişe dön</a></div>
    </div>`);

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
    <div class="glass rounded-2xl p-6">
      <div class="text-lg font-bold text-white">Şifre sıfırla</div>
      <p class="text-sm text-gray-400 mt-2">${token ? 'Yeni parolanızı belirleyin.' : 'Sıfırlama bağlantısı eksik veya hatalı.'}</p>
      ${token ? `<form id="resetForm" class="space-y-4 mt-5">
        <div><label class="block text-xs text-gray-400 mb-1">Yeni parola</label><input name="password" type="password" required minlength="8" class="w-full bg-black/30 border border-white/10 rounded-lg px-3 py-2 text-sm focus:border-cyan-400 outline-none"></div>
        <div><label class="block text-xs text-gray-400 mb-1">Yeni parola tekrar</label><input name="confirmPassword" type="password" required minlength="8" class="w-full bg-black/30 border border-white/10 rounded-lg px-3 py-2 text-sm focus:border-cyan-400 outline-none"></div>
        <button type="submit" class="btn w-full bg-cyan-500 hover:bg-cyan-400 text-black font-semibold py-2.5 rounded-lg">Şifreyi güncelle</button>
      </form>` : ''}
      <div class="mt-4 text-center"><a href="/forgot-password" class="text-sm text-cyan-300 hover:text-cyan-200">Yeni bağlantı iste</a></div>
    </div>`);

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
        <div class="glass rounded-2xl p-6">
          <div class="text-lg font-bold text-white">Şifre sıfırlandı</div>
          <p class="text-sm text-gray-400 mt-2">Yeni parolanızla giriş yapabilirsiniz.</p>
          <a href="/login" class="btn inline-block mt-5 bg-cyan-500 hover:bg-cyan-400 text-black font-semibold px-4 py-2 rounded-lg text-sm">Giriş yap</a>
        </div>`);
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
      <div class="glass rounded-2xl p-6">
        <div class="text-lg font-bold text-white">E-posta doğrulama</div>
        <p class="text-sm text-red-300 mt-2">Doğrulama bağlantısı eksik veya hatalı.</p>
        <a href="/login" class="btn inline-block mt-5 bg-cyan-500 hover:bg-cyan-400 text-black font-semibold px-4 py-2 rounded-lg text-sm">Girişe dön</a>
      </div>`);
    return;
  }

  authShell(`<div class="glass rounded-2xl p-6">${spinner('E-posta doğrulanıyor…')}</div>`);
  try {
    await api('/api/auth/verify-email', {
      method: 'POST',
      auth: false,
      body: { token },
    });
    authShell(`
      <div class="glass rounded-2xl p-6">
        <div class="text-lg font-bold text-white">E-posta doğrulandı</div>
        <p class="text-sm text-gray-400 mt-2">Hesabınız doğrulandı. Panelde oturum açabilirsiniz.</p>
        <a href="/login" class="btn inline-block mt-5 bg-cyan-500 hover:bg-cyan-400 text-black font-semibold px-4 py-2 rounded-lg text-sm">Giriş yap</a>
      </div>`);
  } catch (err) {
    authShell(`
      <div class="glass rounded-2xl p-6">
        <div class="text-lg font-bold text-white">Doğrulama başarısız</div>
        <p class="text-sm text-red-300 mt-2">${esc(err.message)}</p>
        <a href="/login" class="btn inline-block mt-5 bg-cyan-500 hover:bg-cyan-400 text-black font-semibold px-4 py-2 rounded-lg text-sm">Girişe dön</a>
      </div>`);
  }
}

// ───────────────────────── Görünüm: Dashboard ─────────────────────────
async function renderDashboard() {
  chrome(true); refreshPlan();
  setAppSidebar(workspaceSidebar(), 'Siteleriniz');
  view().innerHTML = `
    <div class="dashboard-page gv2pf-scope">
      <section class="gv2pf-hero">
        <div>
          <div class="gv2pf-kick"><span class="sq"></span> GEO çalışma alanı</div>
          <h1 class="gv2pf-title">AI görünürlüğünüz,<br>tek bir merkezde.</h1>
          <p class="gv2pf-lead">Sitelerinizin görünürlük skorunu, değişimini ve aksiyon bekleyen noktalarını hızlıca takip edin.</p>
        </div>
        <div class="gv2pf-hero-cta">
          <button id="openOnboardingBtn" class="dbtn dbtn-solid">
            <span aria-hidden="true">＋</span> Yeni site ekle
          </button>
          <a href="/rehber" class="dbtn">Kurulum rehberi</a>
        </div>
      </section>

      <div id="portfolioSummary" class="gv2pf-kpis" aria-live="polite">
        ${Array.from({ length: 4 }, () => '<div class="gv2pf-kpi is-loading"><div class="gv2pf-kpi-top"><span class="gv2pf-kpi-lab"></span><span class="gv2pf-kpi-dot"></span></div><div class="gv2pf-kpi-num"></div><div class="gv2pf-kpi-foot"></div></div>').join('')}
      </div>

      <button type="button" id="gv2pfAddBar" class="gv2pf-addbar">
        <span class="pl">＋</span>
        <span><span class="t">Yeni site ekle</span><span class="s">Doğrulama, rakip seçimi ve ilk tarama</span></span>
        <span class="ch" aria-hidden="true">⌄</span>
      </button>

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
        <div class="gv2pf-sec-h">
          <div>
            <div class="gv2pf-kick"><span class="sq"></span> Portföy</div>
            <h2>Siteleriniz</h2>
          </div>
          <span class="note">Kartı açarak ayrıntılı analiz ve aksiyonlara ulaşın.</span>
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

  renderOnboardingWizard();
  loadOperations();
  loadTenants();

  $('#openOnboardingBtn').onclick = () => {
    const panel = $('#onboardingPanel');
    panel.open = true;
    panel.scrollIntoView({ behavior: 'smooth', block: 'start' });
    setTimeout(() => panel.querySelector('input')?.focus({ preventScroll: true }), 350);
  };

  /* renderDashboard() içinde, view().innerHTML şablonu set edildikten ve
   renderOnboardingWizard(); loadOperations(); loadTenants(); çağrıldıktan SONRA,
   mevcut $('#openOnboardingBtn').onclick tanımının hemen ardından ekle.
   CSP-güvenli: inline onclick yok, addEventListener ile bağlanır.
   Add-site bar, mevcut #onboardingPanel <details>'i açar (aynı #openOnboardingBtn davranışı). */
const gv2AddBar = document.getElementById('gv2pfAddBar');
if (gv2AddBar) {
  gv2AddBar.addEventListener('click', () => {
    const panel = document.getElementById('onboardingPanel');
    if (!panel) return;
    panel.open = true;
    panel.scrollIntoView({ behavior: 'smooth', block: 'start' });
    setTimeout(() => panel.querySelector('input')?.focus({ preventScroll: true }), 350);
  });
}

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

  // v2 çalışma-alanı sidebar etkileşimi (CSP-güvenli)
  loadSidebarUser();
  const wsBulk = $('#gv2wsBulk');
  if (wsBulk) wsBulk.onclick = () => { const d = document.querySelector('.dashboard-utility'); if (d) { d.open = true; d.scrollIntoView({ behavior: 'smooth', block: 'start' }); } };
  const wsSearch = $('#gv2pfSearch');
  if (wsSearch) wsSearch.onclick = () => { document.getElementById('tenantList')?.scrollIntoView({ behavior: 'smooth', block: 'start' }); };
}

// ───────────────────────── Görünüm: Profil ─────────────────────────
function profileRow(label, valueHtml) {
  return `<div class="flex justify-between gap-4 py-2 border-b border-white/5"><dt class="text-gray-500">${label}</dt><dd class="text-gray-200 text-right">${valueHtml}</dd></div>`;
}

async function renderProfile() {
  chrome(true); refreshPlan();
  setAppSidebar(workspaceSidebar('settings'), 'Profil');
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
  const alreadyCovered = unavailable || (targetPlan && (subscriptionLocked || (PLAN_ORDER[currentPlan] || 0) >= (PLAN_ORDER[targetPlan] || 0)));
  const buttonText = targetPlan
    ? (unavailable
        ? 'Abonelik yapılandırılıyor'
        : subscriptionLocked
        ? 'Abonelik aktif'
        : (alreadyCovered ? (currentPlan === targetPlan ? 'Mevcut plan' : 'Planınız daha yüksek') : `${targetPlan} aboneliğini başlat`))
    : 'Aboneliği başlat';
  return `
    <div class="card flex flex-col min-h-[190px]">
      <div class="flex items-start justify-between gap-3 mb-3">
        <div>
          <div class="text-sm font-semibold text-white">${esc(pkg.name)}</div>
          <div class="text-xs text-gray-500 mt-1">${esc(planLimitSummary(pkg.limits))}</div>
        </div>
        ${targetPlan ? `<span class="text-[11px] rounded px-2 py-1 border ${planTone(targetPlan, currentPlan)}">${esc(targetPlan)}</span>` : ''}
      </div>
      <div class="text-2xl font-bold text-white mt-1">${tryPrice(pkg.priceTRY)}${pkg.billingType === 'SUBSCRIPTION' ? '<span class="text-xs font-normal text-gray-500"> / ay</span>' : ''}</div>
      <div class="text-xs text-gray-500 mt-1">Iyzico aboneliği aktif kaldığı sürece plan hakları kullanılabilir.</div>
      <button type="button" data-checkout-package="${esc(pkg.id)}" class="btn mt-auto bg-cyan-500 hover:bg-cyan-400 text-black font-semibold px-4 py-2 rounded-lg text-sm disabled:opacity-50 disabled:cursor-not-allowed" ${alreadyCovered ? 'disabled' : ''}>${esc(buttonText)}</button>
    </div>`;
}

function planCard(plan, currentPlan, packages, subscription) {
  if (plan === 'FREE') {
    return `
      <div class="card min-h-[190px]">
        <div class="flex items-start justify-between gap-3 mb-3">
          <div>
            <div class="text-sm font-semibold text-white">FREE</div>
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

function mountCheckoutForm(html) {
  document.getElementById('iyzicoCheckoutHost')?.remove();
  const host = document.createElement('div');
  host.id = 'iyzicoCheckoutHost';
  host.innerHTML = html;
  document.body.appendChild(host);
  host.querySelectorAll('script').forEach((oldScript) => {
    const script = document.createElement('script');
    [...oldScript.attributes].forEach((attr) => script.setAttribute(attr.name, attr.value));
    script.text = oldScript.textContent || '';
    oldScript.replaceWith(script);
  });
}

async function startCheckout(packageId, btn) {
  const form = document.getElementById('billingProfileForm');
  if (!form?.reportValidity()) return;
  const fields = new FormData(form);
  const billingProfile = Object.fromEntries(
    ['contactName', 'identityNumber', 'gsmNumber', 'address', 'city', 'country', 'zipCode']
      .map((key) => [key, String(fields.get(key) || '').trim()])
  );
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
    if (result.checkoutFormContent) {
      mountCheckoutForm(result.checkoutFormContent);
      toast('Checkout formu açıldı.', 'ok');
      return;
    }
    toast('Ödeme sağlayıcısı checkout adresi döndürmedi.', 'error');
  } catch (err) {
    toast(err.message, 'error');
  }
  btn.disabled = false;
  btn.textContent = original;
}

// Kullanım Rehberi — kavramlar, kurulum ve haftalık döngü (giriş gerektirmez).
function renderGuide() {
  chrome(Boolean(store.token));
  if (store.token) setAppSidebar(workspaceSidebar('guide'), 'Rehber');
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
       <p><b>GEO (Generative Engine Optimization)</b>, işletmenizin bu yapay zekâ cevaplarında <b>önerilen / anılan</b> isim olmasıdır. GEO SaaS, işletmenizin AI cevaplarında ne kadar göründüğünü ölçer ve görünürlüğü artıracak somut adımları verir.</p>`),

    card('🚀 3 adımda başlangıç',
      step(1, 'Site ekleyin', 'Panelden “Yeni site ekle” ile işletmenizin web sitesini girin; ücretli planlarda rakipler de otomatik analiz edilir.')
      + step(2, "Injector'ı kurun", 'WordPress eklentisini (veya Cloudflare) kurup edge anahtarınızı girin — sitenize AI motorlarının okuduğu yapılandırılmış sinyaller (JSON-LD + llms.txt) eklenir.')
      + step(3, 'İlk taramayı başlatın', '“Atıf taraması başlat” ile işletmenizin AI cevaplarındaki güncel görünürlüğünü ölçün; bu sizin <b>taban (baseline)</b> skorunuzdur.')),

    card('📊 Panodaki rakamlar ne demek?',
      `<p><b>AI görünürlük %</b> — Markanızın, test edilen müşteri sorularına verilen AI cevaplarında anılma/atıf oranı. Yüksek = iyi.</p>
       <p><b>Rakip farkı</b> — Sizin görünürlüğünüz ile rakip ortalaması arasındaki fark. Pozitif (+) = öndesiniz.</p>
       <p><b>İçerik örtüşmesi</b> — Rakiplerle anlamsal benzerlik; düşük olması içerik <i>boşluğu</i> (fırsat) demektir.</p>
       <p><b>📈 Önce / Sonra paneli</b> — Kurulumdan önceki taban skorunuzla sonraki skorunuzu, kazanılan ve hâlâ kaybedilen sorgularla birlikte gösterir — <b>ticari değerin kanıtı budur.</b></p>
       <p><b>Güven aralığı</b> — AI cevapları her seferinde birebir aynı olmaz; skor bir aralıkla verilir ki tek bir yanıltıcı yüzdeye aldanmayın.</p>`),

    card('🔄 Haftalık döngü — asıl değer burada',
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
      <p class="text-sm text-gray-400 mt-1 mb-6">GEO SaaS'ı en verimli kullanmanız için kısa kılavuz — kavramlar, kurulum ve haftalık döngü.</p>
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

function renderKvkk() {
  legalShell('KVKK Aydınlatma Metni', 'Haziran 2026', [
    legalSec('1. Veri Sorumlusu', `<p>6698 sayılı Kişisel Verilerin Korunması Kanunu ("KVKK") uyarınca veri sorumlusu: <b>OgreWeb</b>, adres: <b>[OgreWeb kayıtlı adresi — eklenecek]</b>, VKN: <b>[vergi kimlik no — eklenecek]</b>. İletişim: <b>info@ogreweb.com</b>.</p>`),
    legalSec('2. İşlenen Kişisel Veriler', `<p>Kimlik/işletme bilgisi (ad, işletme adı), iletişim verisi (e-posta), hesap güvenliği (parola yalnızca geri döndürülemez özet/hash olarak), hedef site verileri (URL, sektör, şehir, kamuya açık site içeriği), kullanım ve işlem kayıtları, manuel ödeme/tahsilat kayıtları.</p>`),
    legalSec('3. İşleme Amaçları', `<p>Hesabın oluşturulması ve yönetimi; hizmetin sunulması (AI görünürlük analizi, içerik önerileri); bilgilendirme ve iletişim; faturalama ve tahsilat takibi; güvenlik ve kötüye kullanımın önlenmesi; yasal yükümlülüklerin yerine getirilmesi.</p>`),
    legalSec('4. Hukuki Sebepler (KVKK md. 5)', `<p>Sözleşmenin kurulması/ifası; veri sorumlusunun meşru menfaati; bir hakkın tesisi ve korunması; hukuki yükümlülük; gereken hâllerde açık rızanız.</p>`),
    legalSec('5. Aktarım ve Yurt Dışına Aktarım (md. 8–9)', `<p>Hizmetin sunulması için sınırlı veriler tedarikçilere aktarılabilir: yapay zekâ motorları (Google/Gemini, OpenAI — <b>yurt dışı</b>), Google Places, e-posta altyapısı ve sunucu barındırma. Yurt dışı aktarımlar KVKK md. 9 kapsamında gerekli güvenceler/rıza ile yapılır. Başlıca tedarikçiler: <b>Google</b> (Gemini, Places), <b>OpenAI</b> ve <b>Hostinger</b> (e-posta + sunucu barındırma).</p>`),
    legalSec('6. Saklama Süresi', `<p>Kişisel veriler işleme amacı sürdükçe ve ilgili mevzuatın öngördüğü süreler boyunca saklanır; sürenin sonunda silinir, yok edilir veya anonim hâle getirilir.</p>`),
    legalSec('7. Haklarınız (KVKK md. 11)', `<p>İşlenip işlenmediğini öğrenme, bilgi talep etme, düzeltilmesini veya silinmesini isteme, işlemeye itiraz etme ve zararın giderilmesini talep etme haklarına sahipsiniz. Başvurularınızı <b>info@ogreweb.com</b> adresine iletebilirsiniz.</p>`),
    legalSec('8. Değişiklikler', `<p>Bu metin güncellenebilir; güncel sürüm her zaman bu sayfada yayımlanır.</p>`),
  ].join(''));
}

function renderTerms() {
  legalShell('Kullanım Şartları', 'Haziran 2026', [
    legalSec('1. Taraflar ve Kabul', `<p>Bu şartlar, <b>OgreWeb</b> ("Hizmet Sağlayıcı") ile hizmeti kullanan siz ("Kullanıcı") arasındadır. Hesap oluşturarak bu şartları kabul etmiş olursunuz.</p>`),
    legalSec('2. Hizmet Tanımı', `<p>GEO SaaS, işletmenizin yapay zekâ motorlarındaki görünürlüğünü ölçen, JSON-LD/llms.txt gibi varlıklar üreten ve içerik önerileri sunan bir yazılım hizmetidir.</p>`),
    legalSec('3. Hesap ve Güvenlik', `<p>Doğru ve güncel bilgi vermekle ve hesap/parola güvenliğinizden yükümlüsünüz. Hesabınız altındaki etkinliklerden siz sorumlusunuz.</p>`),
    legalSec('4. Kabul Edilebilir Kullanım', `<p>Yalnızca sahibi olduğunuz veya analiz için yetkili olduğunuz siteleri tarayın. Hizmeti yasa dışı amaçlarla, başkalarının haklarını ihlal edecek veya sistemi kötüye kullanacak şekilde kullanmak yasaktır.</p>`),
    legalSec('5. Ücretlendirme ve Ödeme', `<p>PRO ve AGENCY planları Iyzico üzerinden aylık tekrarlayan abonelik olarak tahsil edilir. Her planın site, manuel tarama, rakip ve injector kullanım sınırları vardır. Abonelik tahsilatı başarısız olduğunda ücretli plan erişimi durdurulabilir. İade talepleri yürürlükteki mevzuat ve hizmetin kullanım durumuna göre değerlendirilir.</p>`),
    legalSec('6. Sorumluluk Reddi', `<p>Yapay zekâ motorlarındaki görünürlük; site otoritesi, harici bağlantılar, yorumlar gibi bu hizmetin tek başına kontrol edemediği birçok etkene bağlıdır. Bu nedenle belirli bir sıralama, atıf veya sonuç <b>garanti edilmez</b>. Hizmet "olduğu gibi" sunulur; dolaylı zararlardan Hizmet Sağlayıcı sorumlu tutulamaz.</p>`),
    legalSec('7. Fikri Mülkiyet', `<p>Yazılım ve markalar Hizmet Sağlayıcıya aittir. Sizin sağladığınız içerik ve siteniz size aittir; hizmeti sunmak için gereken sınırlı işleme hakkını bize vermiş olursunuz.</p>`),
    legalSec('8. Askıya Alma ve Fesih', `<p>Şartların ihlali hâlinde hesabınız askıya alınabilir veya kapatılabilir. Dilediğiniz zaman hesabınızı kapatma talebinde bulunabilirsiniz.</p>`),
    legalSec('9. Uygulanacak Hukuk ve Yetki', `<p>Bu şartlar Türkiye Cumhuriyeti hukukuna tabidir. Uyuşmazlıklarda <b>OgreWeb'in kayıtlı merkezinin bulunduğu yer</b> mahkemeleri ve icra daireleri yetkilidir.</p>`),
    legalSec('10. İletişim', `<p>Sorularınız için: <b>info@ogreweb.com</b>.</p>`),
  ].join(''));
}

async function renderBilling() {
  chrome(true); refreshPlan();
  setAppSidebar(workspaceSidebar('account'), 'Faturalandırma');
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
<div class="gv2bl-wrap">
  <div class="gv2bl-head">
    <h1 class="gv2bl-h1">Planını yükselt</h1>
    <p class="gv2bl-sub">${esc(data.workspace?.name || 'Workspace')} · şu an <b>${esc(currentPlan)}</b>${subscription?.status ? ` · abonelik ${esc(subscription.status)}` : ''}</p>
  </div>

  <div class="gv2bl-cols">
    <!-- SOL: plan seç -->
    <div>
      <div class="gv2bl-card">
        <p class="gv2bl-kick">1 · Plan seç</p>
        <div class="gv2bl-status">
          <span class="gv2bl-dot ${['ACTIVE','PENDING','UNPAID'].includes(subscription?.status) ? 'on' : ''}"></span>
          <span>Mevcut: <b>${esc(currentPlan)}</b> · ${esc(data.usage?.manualScans?.remaining ?? 0)} manuel tarama kaldı · ${esc(data.usage?.sites?.used ?? 0)}/${esc(data.usage?.sites?.limit ?? 0)} site</span>
        </div>

        ${planPackages.length
          ? planPackages
              .slice()
              .sort((a, b) => (PLAN_ORDER[a.plan] || 0) - (PLAN_ORDER[b.plan] || 0))
              .map((pkg) => {
                const targetPlan = pkg.plan;
                const unavailable = pkg.available === false;
                const subscriptionLocked = ['ACTIVE', 'PENDING', 'UNPAID'].includes(subscription?.status);
                const isCurrent = currentPlan === targetPlan;
                const alreadyCovered = unavailable || subscriptionLocked || (PLAN_ORDER[currentPlan] || 0) >= (PLAN_ORDER[targetPlan] || 0);
                const recommended = targetPlan === 'AGENCY';
                return `
        <div class="gv2bl-plan${recommended && !alreadyCovered ? ' sel' : ''}"
             data-gv2bl-plan="${esc(targetPlan)}"
             data-gv2bl-pkg="${esc(pkg.id)}"
             data-gv2bl-price="${esc(pkg.priceTRY)}"
             data-gv2bl-name="${esc(pkg.name)}"
             data-gv2bl-covered="${alreadyCovered ? '1' : '0'}"
             ${alreadyCovered ? 'aria-disabled="true"' : ''}
             role="button" tabindex="${alreadyCovered ? '-1' : '0'}">
          <div class="gv2bl-ptop">
            <span class="gv2bl-radio"></span>
            <span class="gv2bl-nm">${esc(targetPlan)}</span>
            ${isCurrent ? '<span class="gv2bl-cur">Mevcut</span>' : recommended ? '<span class="gv2bl-rec">Önerilen</span>' : ''}
            <span class="gv2bl-pr">${tryPrice(pkg.priceTRY)}<small>/ay</small></span>
          </div>
          <ul class="gv2bl-feat">
            ${planLimitSummary(pkg.limits).split(' · ').map((f) => `<li>${esc(f)}</li>`).join('')}
          </ul>
          ${alreadyCovered ? `<p class="gv2bl-note">${unavailable ? 'Abonelik yapılandırılıyor.' : subscriptionLocked ? 'Aboneliğin aktif — bu plana yükseltmek için mevcut aboneliği yönet.' : isCurrent ? 'Bu plandasın.' : 'Planın bu pakete eşit veya daha yüksek.'}</p>` : ''}
        </div>`;
              })
              .join('')
          : '<p class="gv2bl-note">Şu anda satın alınabilir abonelik paketi yok.</p>'}

        ${currentPlan !== 'FREE' ? `
        <div class="gv2bl-free">
          <div class="t"><b>FREE</b> · 1 site · toplam 1 manuel tarama · injector yok</div>
          <div class="p">₺0</div>
        </div>` : ''}
      </div>
    </div>

    <!-- SAĞ: fatura bilgisi + özet + öde -->
    <div>
      <div class="gv2bl-card">
        <p class="gv2bl-kick">2 · Fatura bilgileri</p>
        <p class="gv2bl-note">Yalnızca ödeme sırasında Iyzico'ya iletilir.</p>
        <form id="billingProfileForm" class="gv2bl-form">
          <label class="full"><span class="gv2bl-lab">Ad soyad</span>
            <input name="contactName" required autocomplete="name" class="gv2bl-inp"></label>
          <label><span class="gv2bl-lab">TCKN / VKN</span>
            <input name="identityNumber" required inputmode="numeric" pattern="[0-9]{10,11}" autocomplete="off" class="gv2bl-inp"></label>
          <label><span class="gv2bl-lab">Telefon</span>
            <input name="gsmNumber" required type="tel" placeholder="+905551112233" autocomplete="tel" class="gv2bl-inp"></label>
          <label class="full"><span class="gv2bl-lab">Fatura adresi</span>
            <input name="address" required autocomplete="street-address" class="gv2bl-inp"></label>
          <label><span class="gv2bl-lab">Şehir</span>
            <input name="city" required autocomplete="address-level2" class="gv2bl-inp"></label>
          <label><span class="gv2bl-lab">Posta kodu</span>
            <input name="zipCode" required autocomplete="postal-code" class="gv2bl-inp"></label>
          <label class="full"><span class="gv2bl-lab">Ülke</span>
            <input name="country" required value="Turkey" autocomplete="country-name" class="gv2bl-inp"></label>
        </form>

        <div class="gv2bl-sum" id="gv2blSummary">
          <div class="r"><span id="gv2blSumLabel">—</span><span id="gv2blSumBase">—</span></div>
          <div class="r"><span>KDV (%20)</span><span id="gv2blSumVat">—</span></div>
          <div class="r total"><span>Aylık toplam</span><span id="gv2blSumTotal">—</span></div>
        </div>

        <button type="button" id="gv2blPayBtn" class="gv2bl-pay">Yükselt ve öde</button>
        <p class="gv2bl-fine">Iyzico ile güvenli ödeme · istediğin zaman iptal · KDV dahil tutar ödeme sırasında kesinleşir</p>
      </div>
    </div>
  </div>

  <!-- ALT: gerçek geçmiş içerikleri (mevcut yardımcılar korunur) -->
  <div class="gv2bl-card">
    <div class="gv2bl-hist">
      <div>
        <p class="gv2bl-htitle">Kullanım geçmişi</p>
        ${usageHistoryRows(data.recentUsage || [])}
      </div>
      <div>
        <p class="gv2bl-htitle">Kullanım rezervasyonları</p>
        ${reservationRows(data.recentReservations || [])}
      </div>
      <div>
        <p class="gv2bl-htitle">Ödeme geçmişi</p>
        ${paymentRows(data.recentPayments || [], packages)}
      </div>
    </div>
  </div>
</div>`;

  // ---- gv2bl- restyle wiring (CSP-güvenli; innerHTML SONRASI çalışır) ----
(() => {
  const root = view();
  const plans = Array.from(root.querySelectorAll('[data-gv2bl-plan]'));
  const payBtn = root.querySelector('#gv2blPayBtn');
  const sumLabel = root.querySelector('#gv2blSumLabel');
  const sumBase = root.querySelector('#gv2blSumBase');
  const sumVat = root.querySelector('#gv2blSumVat');
  const sumTotal = root.querySelector('#gv2blSumTotal');
  if (!payBtn) return;

  function selectablePlan(el) {
    return el && el.dataset.gv2blCovered !== '1';
  }

  function syncSummary() {
    const sel = root.querySelector('.gv2bl-plan.sel');
    if (!sel || !selectablePlan(sel)) {
      if (sumLabel) sumLabel.textContent = 'Yükseltilebilir plan seçilmedi';
      [sumBase, sumVat, sumTotal].forEach((n) => { if (n) n.textContent = '—'; });
      payBtn.disabled = true;
      payBtn.textContent = 'Yükselt ve öde';
      return;
    }
    // priceTRY = KDV dahil aylık liste fiyatı (gerçek backend değeri). Özet görsel kırılım;
    // nihai tahsilat sunucuda paketId üzerinden çözülür.
    const gross = Number(sel.dataset.gv2blPrice || 0);
    const net = gross / 1.2;
    const vat = gross - net;
    if (sumLabel) sumLabel.textContent = `${sel.dataset.gv2blName || sel.dataset.gv2blPlan} · aylık`;
    if (sumBase) sumBase.textContent = tryPrice(net);
    if (sumVat) sumVat.textContent = tryPrice(vat);
    if (sumTotal) sumTotal.textContent = tryPrice(gross);
    payBtn.disabled = false;
    payBtn.textContent = `${sel.dataset.gv2blPlan} aboneliğine yükselt`;
  }

  function pick(el) {
    if (!selectablePlan(el)) return;
    plans.forEach((p) => p.classList.remove('sel'));
    el.classList.add('sel');
    syncSummary();
  }

  plans.forEach((el) => {
    el.addEventListener('click', () => pick(el));
    el.addEventListener('keydown', (ev) => {
      if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); pick(el); }
    });
  });

  // İlk seçili kartın görseli işaretliyse de seçilebilir değilse temizle
  const preSel = root.querySelector('.gv2bl-plan.sel');
  if (preSel && !selectablePlan(preSel)) preSel.classList.remove('sel');
  syncSummary();

  payBtn.addEventListener('click', () => {
    const sel = root.querySelector('.gv2bl-plan.sel');
    if (!sel || !selectablePlan(sel)) return;
    // Mevcut checkout akışı KORUNUR: startCheckout(packageId, btn)
    // → #billingProfileForm.reportValidity() + POST /api/v1/billing/checkout
    startCheckout(sel.dataset.gv2blPkg, payBtn);
  });
})();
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

function adminStatusBadge(status) {
  const s = String(status || '').toUpperCase();
  if (['COMPLETED', 'PAID', 'CONSUMED', 'ACTIVE'].includes(s)) return { text: s, cls: 'text-emerald-300 bg-emerald-500/10' };
  if (['FAILED'].includes(s)) return { text: s, cls: 'text-red-300 bg-red-500/10' };
  if (['PAUSED', 'PENDING', 'RESERVED'].includes(s)) return { text: s, cls: 'text-amber-300 bg-amber-500/10' };
  return { text: s || '—', cls: 'text-gray-300 bg-white/5' };
}

function adminStat(label, value, hint = '') {
  return `<div class="card">
    <div class="text-xs text-gray-500">${esc(label)}</div>
    <div class="text-2xl font-bold text-white mt-1">${esc(value)}</div>
    ${hint ? `<div class="text-[11px] text-gray-600 mt-1">${esc(hint)}</div>` : ''}
  </div>`;
}

function adminSection(title, subtitle, content) {
  return `<section class="card">
    <div class="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-2 mb-4">
      <div>
        <div class="text-sm font-semibold text-white">${esc(title)}</div>
        ${subtitle ? `<div class="text-xs text-gray-500 mt-1">${esc(subtitle)}</div>` : ''}
      </div>
    </div>
    ${content}
  </section>`;
}

function adminWorkspaces(workspaces = []) {
  if (!workspaces.length) return '<div class="text-sm text-gray-500 py-6">Workspace yok.</div>';
  return `<div class="grid xl:grid-cols-2 gap-4">
    ${workspaces.map((ws) => `<div class="rounded-xl border border-white/5 bg-white/5 p-4">
      <div class="flex items-start justify-between gap-3">
        <div class="min-w-0">
          <div class="text-sm font-semibold text-white truncate">${esc(ws.name)}</div>
          <div class="text-[11px] text-gray-500 font-mono truncate">${esc(ws.id)}</div>
        </div>
        <div class="text-right shrink-0">
          <div class="text-lg font-bold text-white">${esc(ws.plan)}</div>
          <div class="text-[11px] text-cyan-300">${esc(ws._count?.usageEvents || 0)} kullanım</div>
        </div>
      </div>
      <div class="grid grid-cols-3 gap-2 mt-3 text-[11px] text-gray-400">
        <div class="rounded bg-black/20 px-2 py-1">${esc(ws._count?.users || 0)} kullanıcı</div>
        <div class="rounded bg-black/20 px-2 py-1">${esc(ws._count?.tenants || 0)} tenant</div>
        <div class="rounded bg-black/20 px-2 py-1">${esc(ws._count?.payments || 0)} ödeme</div>
      </div>
      <form class="mt-4 flex gap-2" data-admin-plan-form data-workspace-id="${esc(ws.id)}">
        <select name="plan" class="bg-black/30 border border-white/10 rounded-lg px-3 py-2 text-xs outline-none focus:border-cyan-400">
          ${['FREE', 'PRO', 'AGENCY'].map((plan) => `<option value="${plan}" ${ws.plan === plan ? 'selected' : ''}>${plan}</option>`).join('')}
        </select>
        <button class="btn bg-white/5 hover:bg-white/10 border border-white/10 text-xs px-3 py-2 rounded-lg">Planı güncelle</button>
      </form>
      <form class="mt-2 grid grid-cols-1 gap-2" data-admin-brand-form data-workspace-id="${esc(ws.id)}">
        <div class="text-[11px] text-gray-500">White-label rapor markası (#13) — paylaşılabilir raporda görünür</div>
        <input name="brandName" value="${esc(ws.brandName || '')}" maxlength="80" placeholder="Marka adı (boş = GEO SaaS)" class="bg-black/30 border border-white/10 rounded-lg px-3 py-2 text-xs outline-none focus:border-cyan-400">
        <input name="brandLogoUrl" value="${esc(ws.brandLogoUrl || '')}" maxlength="500" placeholder="Logo URL (https://...)" class="bg-black/30 border border-white/10 rounded-lg px-3 py-2 text-xs outline-none focus:border-cyan-400">
        <button class="btn bg-white/5 hover:bg-white/10 border border-white/10 text-xs px-3 py-2 rounded-lg">Markayı kaydet</button>
      </form>
    </div>`).join('')}
  </div>`;
}

function adminDataHealth(h = {}) {
  const items = [
    ['Stale rezervasyon (>6sa)', h.staleReservations],
    ['Süresi dolmuş davet', h.expiredInvites],
    ['Süresi dolmuş rapor', h.expiredReports],
    ['Cross-WS duplicate', h.duplicateGroups],
  ];
  return `<div class="grid grid-cols-2 sm:grid-cols-4 gap-3">
    ${items.map(([label, n]) => `<div class="rounded-lg px-3 py-2 ${(n || 0) > 0 ? 'bg-amber-500/10 text-amber-200' : 'bg-black/20 text-gray-400'}">
      <div class="text-lg font-bold">${esc(n ?? 0)}</div><div class="text-[11px]">${esc(label)}</div>
    </div>`).join('')}
  </div>
  <div class="text-[11px] text-gray-500 mt-2">Hepsi 0 = sağlıklı. Haftalık retention/sweep çalışınca düşer; sürekli yüksekse bakım gerekir.</div>`;
}

function adminDuplicates(groups = []) {
  if (!groups.length) return '<div class="text-sm text-gray-500 py-6">Duplicate yok.</div>';
  return `<div class="space-y-3">
    ${groups.map((g) => `<div class="rounded-xl border border-amber-500/20 bg-amber-500/5 p-3">
      <div class="flex items-center justify-between gap-3">
        <div class="text-sm font-semibold text-amber-200">${esc(g.host)}</div>
        <div class="text-[11px] text-amber-300/80 shrink-0">${esc(g.count)} tenant · ${esc(g.workspaceCount)} workspace</div>
      </div>
      <div class="mt-2 space-y-1">
        ${g.tenants.map((t) => `<div class="text-[11px] text-gray-400 flex items-center gap-2">
          <a href="/tenant/${esc(t.id)}" class="text-cyan-300 hover:text-cyan-200 truncate">${esc(t.name || t.id)}</a>
          <span class="font-mono text-gray-600 shrink-0">ws: ${esc(t.workspaceId || '∅')}</span>
        </div>`).join('')}
      </div>
    </div>`).join('')}
  </div>`;
}

function adminTechniqueImpact(ti = {}) {
  const techniques = Array.isArray(ti.techniques) ? ti.techniques : [];
  if (!ti.analyzedRuns) {
    return '<div class="text-sm text-gray-500 py-6">Henüz ölçülmüş boost yok (deploy + 7g sonra etki gerekir). Yeterli önce/sonra verisi birikince hangi tekniğin görünürlüğü ne kadar artırdığı burada çıkacak.</div>';
  }
  const verdictBadge = {
    helps: ['Artırıyor', 'text-emerald-300 bg-emerald-500/10'],
    hurts: ['Düşürüyor', 'text-red-300 bg-red-500/10'],
    neutral: ['Nötr', 'text-gray-300 bg-white/5'],
    insufficient: ['Yetersiz veri', 'text-gray-500 bg-white/5'],
  };
  const confBadge = { high: 'text-emerald-300', medium: 'text-amber-300', low: 'text-gray-400' };
  const top = ti.topTechnique;
  const sign = (n) => (n > 0 ? `+${n}` : `${n}`);
  return `<div class="space-y-3">
    <div class="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px]">
      <span class="text-gray-400">${esc(ti.analyzedRuns)} ölçülmüş boost</span>
      <span class="${confBadge[ti.confidence] || 'text-gray-400'}">Güven: ${esc(ti.confidence || '—')}</span>
      ${top ? `<span class="text-emerald-300">En etkili: ${esc(top.label)} (${esc(sign(top.marginalLift))} puan)</span>` : ''}
    </div>
    <div class="overflow-x-auto">
      <table class="w-full text-sm">
        <thead class="text-xs text-gray-500"><tr>
          <th class="text-left py-2">Teknik</th><th class="text-left py-2">Etki</th>
          <th class="text-right py-2">Marjinal lift</th><th class="text-right py-2">Var / Yok</th>
          <th class="text-right py-2">Princeton ref</th>
        </tr></thead>
        <tbody>
          ${techniques.map((t) => {
            const [label, cls] = verdictBadge[t.verdict] || verdictBadge.insufficient;
            return `<tr class="border-t border-white/5">
              <td class="py-2 pr-4 text-gray-200">${esc(t.label)}</td>
              <td class="py-2 pr-4"><span class="text-[11px] rounded px-2 py-0.5 ${cls}">${esc(label)}</span></td>
              <td class="py-2 pr-4 text-right ${t.marginalLift > 0 ? 'text-emerald-300' : t.marginalLift < 0 ? 'text-red-300' : 'text-gray-400'}">${t.marginalLift == null ? '—' : esc(sign(t.marginalLift)) + ' p'}</td>
              <td class="py-2 pr-4 text-right text-gray-400">${esc(t.withCount)} / ${esc(t.withoutCount)}</td>
              <td class="py-2 text-right text-gray-500">${t.princetonRefPct == null ? '—' : '+' + esc(t.princetonRefPct) + '%'}</td>
            </tr>`;
          }).join('')}
        </tbody>
      </table>
    </div>
    ${ti.note ? `<div class="text-[11px] text-amber-300/80">${esc(ti.note)}</div>` : ''}
    <div class="text-[11px] text-gray-500">Marjinal lift = teknik VAR olan boost'ların ort. görünürlük artışı − YOK olanların. "Princeton ref" bağlam içindir, bizim ölçümümüz değildir. Kıyas için her grupta ≥2 boost gerekir.</div>
  </div>`;
}

function adminUsers(users = [], selfId = null) {
  if (!users.length) return '<div class="text-sm text-gray-500 py-6">Kullanıcı yok.</div>';
  return `<div class="overflow-x-auto">
    <table class="w-full text-sm">
      <thead class="text-xs text-gray-500"><tr><th class="text-left py-2">Kullanıcı</th><th class="text-left py-2">Rol</th><th class="text-left py-2">Workspace</th><th class="text-left py-2">Doğrulama</th><th class="text-left py-2">Kayıt</th><th class="text-right py-2">İşlem</th></tr></thead>
      <tbody>
        ${users.map((u) => `<tr class="border-t border-white/5">
          <td class="py-2 pr-4"><div class="text-gray-200 whitespace-nowrap">${esc(u.email)}</div><div class="text-[11px] text-gray-500 font-mono">${esc(u.id)}</div></td>
          <td class="py-2 pr-4"><span class="text-[11px] rounded px-2 py-0.5 ${u.role === 'ADMIN' ? 'text-amber-300 bg-amber-500/10' : 'text-cyan-300 bg-cyan-500/10'}">${esc(u.role)}</span></td>
          <td class="py-2 pr-4 text-gray-300 whitespace-nowrap">${esc(u.workspace?.name || '—')}</td>
          <td class="py-2 pr-4 text-gray-400 whitespace-nowrap">${u.emailVerifiedAt ? dateTR(u.emailVerifiedAt) : 'Bekliyor'}</td>
          <td class="py-2 pr-4 text-gray-500 whitespace-nowrap">${dateTR(u.createdAt)}</td>
          <td class="py-2 text-right whitespace-nowrap">${u.id === selfId
            ? '<span class="text-[11px] text-gray-600">siz</span>'
            : `<button data-user-delete="${esc(u.id)}" data-user-email="${esc(u.email)}" class="text-[11px] rounded px-2 py-1 text-red-300 bg-red-500/10 hover:bg-red-500/20 transition">Sil</button>`}</td>
        </tr>`).join('')}
      </tbody>
    </table>
  </div>`;
}

function adminTenants(tenants = []) {
  if (!tenants.length) return '<div class="text-sm text-gray-500 py-6">Tenant yok.</div>';
  return `<div class="overflow-x-auto">
    <table class="w-full text-sm">
      <thead class="text-xs text-gray-500"><tr><th class="text-left py-2">Tenant</th><th class="text-left py-2">Workspace</th><th class="text-left py-2">Sektör</th><th class="text-left py-2">Skor</th><th class="text-left py-2">Durum</th></tr></thead>
      <tbody>
        ${tenants.map((t) => `<tr class="border-t border-white/5">
          <td class="py-2 pr-4 min-w-[240px]"><a href="/tenant/${esc(t.id)}" class="text-cyan-300 hover:text-cyan-200">${esc(t.name)}</a><div class="text-[11px] text-gray-500 truncate max-w-[320px]">${esc(t.url)}</div></td>
          <td class="py-2 pr-4 text-gray-300 whitespace-nowrap">${esc(t.workspace?.name || '—')}</td>
          <td class="py-2 pr-4 text-gray-400 whitespace-nowrap">${esc(t.sector || t.businessType || '—')}${t.city ? ` · ${esc(t.city)}` : ''}</td>
          <td class="py-2 pr-4 text-gray-200 whitespace-nowrap">${t.latestMetric ? `${pct(t.latestMetric.score)} · ${dateShortTR(t.latestMetric.scannedAt)}` : '—'}</td>
          <td class="py-2 whitespace-nowrap"><span class="text-[11px] rounded px-2 py-0.5 ${t.isActive ? 'text-emerald-300 bg-emerald-500/10' : 'text-gray-400 bg-white/5'}">${t.isActive ? 'Aktif' : 'Pasif'}</span></td>
        </tr>`).join('')}
      </tbody>
    </table>
  </div>`;
}

function adminJobs(jobs = []) {
  if (!jobs.length) return '<div class="text-sm text-gray-500 py-6">Hatalı veya duraklatılmış job yok.</div>';
  return `<div class="space-y-2">
    ${jobs.map((job) => {
      const s = adminStatusBadge(job.status);
      return `<div class="rounded-xl border border-white/5 bg-white/5 p-3">
        <div class="flex items-start justify-between gap-3">
          <div class="min-w-0">
            <div class="text-sm text-white">${esc(operationLabel(job.jobType))}</div>
            <div class="text-xs text-gray-500 truncate">${esc(job.tenant?.name || job.context || job.tenantId || '—')} · ${esc(job.workspace?.name || '—')}</div>
          </div>
          <span class="shrink-0 text-[11px] rounded px-2 py-0.5 ${s.cls}">${esc(s.text)}</span>
        </div>
        ${job.errorLog ? `<div class="mt-2 text-xs text-red-300 bg-red-500/10 rounded-lg px-3 py-2 break-words">${esc(job.errorLog).slice(0, 500)}</div>` : ''}
        <div class="mt-2 text-[11px] text-gray-500">${dateTR(job.updatedAt)}</div>
      </div>`;
    }).join('')}
  </div>`;
}

function adminPayments(payments = []) {
  if (!payments.length) return '<div class="text-sm text-gray-500 py-6">İzlenecek başarısız/bekleyen ödeme yok.</div>';
  return `<div class="space-y-2">
    ${payments.map((p) => {
      const s = paymentStatus(p.status);
      return `<div class="rounded-xl border border-white/5 bg-white/5 p-3">
        <div class="flex items-start justify-between gap-3">
          <div class="min-w-0">
            <div class="text-sm text-white">${esc(p.workspace?.name || p.workspaceId)}</div>
            <div class="text-xs text-gray-500 truncate">${esc(p.packageId)} · ${esc(p.providerRef || p.id)}</div>
          </div>
          <span class="shrink-0 text-[11px] rounded px-2 py-0.5 ${s.cls}">${esc(s.text)}</span>
        </div>
        <div class="mt-2 flex flex-wrap gap-2 text-[11px] text-gray-400">
          <span>${tryPrice(p.amount, p.currency || 'TRY')}</span>
          ${p.planGranted ? `<span>${esc(p.planGranted)} plan</span>` : ''}
          <span>${dateTR(p.paidAt || p.createdAt)}</span>
        </div>
      </div>`;
    }).join('')}
  </div>`;
}

function adminScans(scans = []) {
  if (!scans.length) return '<div class="text-sm text-gray-500 py-6">Tarama kaydı yok.</div>';
  return `<div class="space-y-2">
    ${scans.slice(0, 12).map((scan) => `<div class="flex items-center justify-between gap-3 rounded-xl border border-white/5 bg-white/5 px-3 py-2">
      <div class="min-w-0">
        <div class="text-sm text-gray-200 truncate">${esc(scan.tenant?.name || scan.tenantId)}</div>
        <div class="text-[11px] text-gray-500 truncate">${esc(scan.tenant?.workspace?.name || '—')} · ${dateTR(scan.scannedAt)}</div>
      </div>
      <div class="text-sm font-semibold text-white">${pct(scan.score)}</div>
    </div>`).join('')}
  </div>`;
}

function adminUsageRows(logs = []) {
  if (!logs.length) return '<div class="text-sm text-gray-500 py-6">Kullanım hareketi yok.</div>';
  return `<div class="space-y-2">
    ${logs.slice(0, 12).map((log) => {
      return `<div class="flex items-center justify-between gap-3 rounded-xl border border-white/5 bg-white/5 px-3 py-2">
        <div class="min-w-0">
          <div class="text-sm text-gray-200 truncate">${esc(log.workspace?.name || log.workspaceId)}</div>
          <div class="text-[11px] text-gray-500 truncate">${esc(operationLabel(log.operation))} · ${esc(log.reason || '')} · ${dateTR(log.createdAt)}</div>
        </div>
        <div class="text-sm font-semibold text-emerald-300">${esc(log.amount)} kullanım</div>
      </div>`;
    }).join('')}
  </div>`;
}

const DLQ_ORIGIN_LABEL = {
  'onboarding-queue': 'Site ekleme',
  'citation-scanner-queue': 'Atıf taraması',
  'asset-generation-queue': 'Varlık üretimi',
  'comparison-queue': 'Rakip karşılaştırma',
};
function dlqOriginLabel(q) { return DLQ_ORIGIN_LABEL[q] || q || 'Bilinmeyen'; }

function adminDLQRows(jobs = []) {
  if (!jobs.length) return '<div class="text-sm text-gray-500 py-6">Park edilmiş (dead-letter) iş yok. 🎉</div>';
  return `<div class="space-y-2">
    ${jobs.map((job) => {
      const who = job.tenantId || job.url || job.workspaceId || '—';
      return `<div class="rounded-xl border border-white/5 bg-white/5 p-3" data-dlq-row="${esc(job.id)}">
        <div class="flex items-start justify-between gap-3">
          <div class="min-w-0">
            <div class="text-sm text-white">${esc(dlqOriginLabel(job.originQueue))}${job.scheduled ? ' <span class="text-[10px] align-middle rounded px-1.5 py-0.5 bg-cyan-500/10 text-cyan-300">zamanlanmış</span>' : ''}</div>
            <div class="text-xs text-gray-500 truncate">${esc(who)}${job.competitorId ? ` · rakip: ${esc(job.competitorId)}` : ''}</div>
          </div>
          <span class="shrink-0 text-[11px] text-gray-500">${dateTR(job.parkedAt || job.failedAt)}</span>
        </div>
        ${job.reason ? `<div class="mt-2 text-xs text-amber-300 bg-amber-500/10 rounded-lg px-3 py-2 break-words">${esc(String(job.reason).slice(0, 400))}</div>` : ''}
        <div class="mt-3 flex gap-2">
          <button data-dlq-replay="${esc(job.id)}" class="btn text-xs bg-emerald-500/10 hover:bg-emerald-500/20 border border-emerald-500/30 text-emerald-200 px-3 py-1.5 rounded-lg">Yeniden çalıştır</button>
          <button data-dlq-discard="${esc(job.id)}" class="btn text-xs bg-white/5 hover:bg-red-500/20 border border-white/10 hover:border-red-500/30 text-gray-300 hover:text-red-200 px-3 py-1.5 rounded-lg">Sil</button>
        </div>
      </div>`;
    }).join('')}
  </div>`;
}

function wireDLQButtons(host) {
  host.querySelectorAll('[data-dlq-replay]').forEach((btn) => {
    btn.onclick = async () => {
      const id = btn.getAttribute('data-dlq-replay');
      const old = btn.textContent;
      btn.disabled = true; btn.textContent = 'Çalıştırılıyor…';
      try {
        const r = await api(`/api/admin/dlq/${encodeURIComponent(id)}/replay`, { method: 'POST' });
        toast(`İş yeniden kuyruğa alındı${r.newJobId ? ` (#${esc(r.newJobId)})` : ''}.`, 'ok');
        await loadAdminDLQ();
      } catch (err) {
        toast(err.message, 'error');
        btn.disabled = false; btn.textContent = old;
      }
    };
  });
  host.querySelectorAll('[data-dlq-discard]').forEach((btn) => {
    btn.onclick = async () => {
      const id = btn.getAttribute('data-dlq-discard');
      if (!window.confirm('Bu park edilmiş iş kalıcı olarak silinsin mi? (replay yapılmaz)')) return;
      const old = btn.textContent;
      btn.disabled = true; btn.textContent = 'Siliniyor…';
      try {
        await api(`/api/admin/dlq/${encodeURIComponent(id)}`, { method: 'DELETE' });
        toast('İş silindi.', 'ok');
        await loadAdminDLQ();
      } catch (err) {
        toast(err.message, 'error');
        btn.disabled = false; btn.textContent = old;
      }
    };
  });
}

// DLQ Redis'e bağlı; ana DB overview'ını bloklamasın diye ayrı/tembel yüklenir.
async function loadAdminDLQ() {
  const host = $('#adminDLQ');
  if (!host) return;
  try {
    const data = await api('/api/admin/dlq');
    const jobs = data.jobs || [];
    const count = data.count ?? jobs.length;
    host.innerHTML = `<div class="text-[11px] text-gray-500 mb-2">${esc(String(count))} park edilmiş iş</div>${adminDLQRows(jobs)}`;
    wireDLQButtons(host);
  } catch (err) {
    host.innerHTML = `<div class="text-sm text-red-300 py-4">DLQ yüklenemedi: ${esc(err.message)}</div>`;
  }
}

// Güvenlik denetim izi — DB overview'ını bloklamasın diye ayrı/tembel yüklenir.
async function loadAdminAudit() {
  const host = $('#adminAudit');
  if (!host) return;
  try {
    const data = await api('/api/admin/audit-logs?limit=50');
    const logs = data.logs || [];
    if (!logs.length) { host.innerHTML = '<div class="text-sm text-gray-500 py-3">Henüz denetim kaydı yok.</div>'; return; }
    const danger = ['login_failed', 'account_delete', 'admin_user_delete', 'logout_all'];
    const badge = (a) => `<span class="text-[10px] rounded px-1.5 py-0.5 ${danger.includes(a) ? 'text-rose-300 bg-rose-500/10' : 'text-cyan-300 bg-cyan-500/10'}">${esc(a)}</span>`;
    host.innerHTML = `<div class="space-y-1">${logs.map((l) => `<div class="flex items-center justify-between gap-3 text-[11px] border-b border-white/5 last:border-0 py-1.5">
      <span class="flex items-center gap-2 min-w-0">${badge(l.action)}<span class="text-gray-400 truncate">${esc(l.meta?.email || l.userId || '—')}${l.ip ? ` · ${esc(l.ip)}` : ''}</span></span>
      <span class="text-gray-600 shrink-0">${esc(timeAgo(l.createdAt))}</span>
    </div>`).join('')}</div>`;
  } catch (err) {
    host.innerHTML = `<div class="text-sm text-red-300 py-3">Denetim kaydı yüklenemedi: ${esc(err.message)}</div>`;
  }
}

async function renderAdmin() {
  chrome(true); refreshPlan();
  setAppSidebar(workspaceSidebar('account'), 'Yönetim');
  if (store.role !== 'ADMIN') {
    view().innerHTML = '<div class="glass rounded-2xl p-6 text-red-300">Bu ekran yalnız ADMIN kullanıcılar içindir.</div>';
    return;
  }

  const q = routeParams().get('q') || '';
  view().innerHTML = `${spinner('Yönetim paneli yükleniyor…')}`;
  let data;
  try {
    data = await api(`/api/admin/overview${q ? `?q=${encodeURIComponent(q)}` : ''}`);
  } catch (err) {
    view().innerHTML = `<div class="text-red-300">${esc(err.message)}</div>`;
    return;
  }

  view().innerHTML = `
    <div class="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-4 mb-6">
      <div>
        <h1 class="h1">Production Admin</h1>
        <div class="text-sm text-gray-500 mt-1">Workspace, kullanıcı, tenant, plan ve operasyon izleme</div>
      </div>
      <form id="adminSearchForm" class="flex gap-2 w-full lg:w-auto">
        <input name="q" value="${esc(q)}" placeholder="Workspace, kullanıcı, tenant ara" class="w-full lg:w-80 bg-black/30 border border-white/10 rounded-lg px-3 py-2 text-sm outline-none focus:border-cyan-400">
        <button class="btn bg-white/5 hover:bg-white/10 border border-white/10 px-4 py-2 rounded-lg text-sm">Ara</button>
      </form>
    </div>

    <div class="grid sm:grid-cols-2 xl:grid-cols-6 gap-4 mb-6">
      ${adminStat('Workspace', data.stats?.workspaces ?? 0)}
      ${adminStat('Kullanıcı', data.stats?.users ?? 0)}
      ${adminStat('Tenant', data.stats?.tenants ?? 0)}
      ${adminStat('Hatalı job', data.stats?.failedJobs ?? 0)}
      ${adminStat('Ödeme takibi', data.stats?.attentionPayments ?? 0)}
      ${adminStat('Son kullanımlar', data.stats?.listedUsageEvents ?? 0)}
    </div>

    <div class="space-y-6">
      ${adminSection('Veri sağlığı', 'Retention/sweep birikimi + tutarlılık sinyalleri', adminDataHealth(data.dataHealth || {}))}
      ${adminSection('🔬 Teknik-bazlı A/B etki (GEO)', 'Hangi içerik tekniği ölçülen AI görünürlüğünü en çok artırdı — portföy geneli kanıt', adminTechniqueImpact(data.techniqueImpact || {}))}
      ${adminSection('Tüm workspace’ler', 'Plan değişikliği ve kullanım görünümü', adminWorkspaces(data.workspaces || []))}
      ${(data.duplicateUrlGroups || []).length ? adminSection('⚠️ Cross-workspace duplicate site', 'Aynı site birden fazla workspace’te onboard edilmiş — metrik/proof parçalanır', adminDuplicates(data.duplicateUrlGroups)) : ''}
      <div class="grid xl:grid-cols-2 gap-6">
        ${adminSection('Kullanıcılar', 'Son kayıtlar ve roller', adminUsers(data.users || [], currentUserId()))}
        ${adminSection('Tenant listesi', 'Son eklenen siteler ve son skor', adminTenants(data.tenants || []))}
      </div>
      <div class="grid xl:grid-cols-3 gap-6">
        ${adminSection('Hatalı job / tarama işleri', 'FAILED ve PAUSED job kayıtları', adminJobs(data.jobs || []))}
        ${adminSection('Ödeme izleme', 'FAILED ve PENDING ödemeler', adminPayments(data.payments || []))}
        ${adminSection('Son taramalar', 'En güncel citation metrikleri', adminScans(data.recentScans || []))}
      </div>
      ${adminSection(
        'Dead-letter kuyruğu (DLQ)',
        'Circuit breaker’ın park ettiği işler — yeniden çalıştır (replay) veya sil',
        `<div id="adminDLQ">${spinner('DLQ yükleniyor…')}</div>`
      )}
      ${adminSection('Kullanım hareketleri', 'Son tamamlanan plan kullanımları', adminUsageRows(data.recentUsage || []))}
      ${adminSection('Güvenlik denetim izi', 'Son login/parola/silme/admin olayları (forensik)', `<div id="adminAudit">${spinner('Denetim kaydı yükleniyor…')}</div>`)}
    </div>`;

  $('#adminSearchForm').onsubmit = (e) => {
    e.preventDefault();
    const nextQ = new FormData(e.target).get('q');
    navigate(`/admin${nextQ ? `?q=${encodeURIComponent(nextQ)}` : ''}`);
  };

  view().querySelectorAll('[data-admin-plan-form]').forEach((form) => {
    form.onsubmit = async (e) => {
      e.preventDefault();
      const plan = new FormData(form).get('plan');
      const btn = form.querySelector('button');
      btn.disabled = true;
      btn.textContent = 'Güncelleniyor…';
      try {
        await api(`/api/admin/workspaces/${form.dataset.workspaceId}/plan`, {
          method: 'PATCH',
          body: { plan },
        });
        toast('Plan güncellendi.', 'ok');
        await renderAdmin();
      } catch (err) {
        toast(err.message, 'error');
        btn.disabled = false;
        btn.textContent = 'Planı güncelle';
      }
    };
  });

  view().querySelectorAll('[data-admin-brand-form]').forEach((form) => {
    form.onsubmit = async (e) => {
      e.preventDefault();
      const fd = new FormData(form);
      const btn = form.querySelector('button');
      btn.disabled = true;
      btn.textContent = 'Kaydediliyor…';
      try {
        await api(`/api/admin/workspaces/${form.dataset.workspaceId}/brand`, {
          method: 'PATCH',
          body: { brandName: fd.get('brandName'), brandLogoUrl: fd.get('brandLogoUrl') },
        });
        toast('Marka kaydedildi.', 'ok');
        await renderAdmin();
      } catch (err) {
        toast(err.message, 'error');
        btn.disabled = false;
        btn.textContent = 'Markayı kaydet';
      }
    };
  });

  view().querySelectorAll('[data-user-delete]').forEach((btn) => {
    btn.onclick = async () => {
      const userId = btn.dataset.userDelete;
      const email = btn.dataset.userEmail || userId;
      if (!confirm(`"${email}" hesabı kalıcı olarak silinecek. Bu işlem geri alınamaz.\n\nDevam edilsin mi?`)) return;
      btn.disabled = true;
      btn.textContent = 'Siliniyor…';
      try {
        await api(`/api/admin/users/${userId}`, { method: 'DELETE' });
        toast('Kullanıcı silindi.', 'ok');
        await renderAdmin();
      } catch (err) {
        toast(err.message, 'error');
        btn.disabled = false;
        btn.textContent = 'Sil';
      }
    };
  });

  // DLQ Redis'e bağlı; ana panel render edildikten sonra tembel yükle.
  loadAdminDLQ();
  loadAdminAudit();
}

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
  // tone mapping: neutral→(boş dot), accent→is-pos, positive→is-good, warning→is-warn
  // "Yükselen" KPI'sinde improving>0 ise ▲ delta rozeti (yalnızca burada renk).
  return metrics.map((metric) => {
    const dotCls = metric.tone === 'accent' ? 'is-pos'
      : metric.tone === 'positive' ? 'is-good'
      : metric.tone === 'warning' ? 'is-warn' : '';
    const isRising = metric.label === 'Yükselen' && Number(metric.value) > 0;
    return `
      <div class="gv2pf-kpi metric-${metric.tone}">
        <div class="gv2pf-kpi-top">
          <span class="gv2pf-kpi-lab">${esc(metric.label)}</span>
          <span class="gv2pf-kpi-dot ${dotCls}"></span>
        </div>
        <div class="gv2pf-kpi-num tnum">${esc(metric.value)}${isRising ? ' <span class="d up">▲</span>' : ''}</div>
        <div class="gv2pf-kpi-foot">${esc(metric.note)}</div>
      </div>`;
  }).join('');
}

function operationLabel(operation) {
  const labels = {
    ONBOARDING: 'Site ekleme',
    MANUAL_SCAN: 'Manuel atıf taraması',
    SCHEDULED_SCAN: 'Zamanlanmış atıf taraması',
    CITATION_SCAN: 'Atıf taraması',
    COMPARISON: 'Rakip karşılaştırma',
  };
  return labels[operation] || operation || 'İşlem';
}

function reservationStatus(status) {
  if (status === 'CONSUMED') return { text: 'Tamamlandı', cls: 'text-emerald-300 bg-emerald-500/10' };
  if (status === 'RELEASED') return { text: 'İade edildi', cls: 'text-amber-300 bg-amber-500/10' };
  return { text: 'Kuyrukta', cls: 'text-cyan-300 bg-cyan-500/10' };
}

const JOB_TYPE_LABEL = {
  ONBOARDING: 'Site ekleme',
  CITATION_SCAN: 'Atıf taraması',
  ASSET_GEN: 'Varlık üretimi',
  COMPARISON: 'Rakip karşılaştırma',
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
  if (/ETIMEDOUT|timeout|zaman aşımı/i.test(r)) return 'Zaman aşımı — hedef sistem zamanında yanıt vermedi.';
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

// Onboarding asenkron: yeni tenant görünene kadar birkaç kez yokla.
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
  const deltaLabel = delta === null ? 'Karşılaştırma yok' : `${delta > 0 ? '↑ +' : delta < 0 ? '↓ ' : '→ '}${delta} puan`;
  const badges = [];
  if (t.deployNeeded) badges.push('<span class="gv2pf-tag is-critical">Kurulum tamamlanmalı</span>');
  if (t.driftWarning) badges.push('<span class="gv2pf-tag">Sorgu seti değişti</span>');
  if (t.hasAlert) badges.push('<span class="gv2pf-tag">Yeni uyarı</span>');
  const state = t.deployNeeded
    ? { label: 'Kurulum gerekli', cls: 'needs-setup' }
    : numericScore === null
      ? { label: 'Tarama bekliyor', cls: 'waiting' }
      : { label: 'Aktif', cls: 'active' };
  const name = t.name || domainLabel(t.url) || 'İsimsiz site';
  const initial = name.trim().charAt(0).toLocaleUpperCase('tr-TR') || 'G';
  const tenantKey = encodeURIComponent(t.slug || t.id);
  const deltaDir = delta === null ? 'flat' : delta > 0 ? 'up' : delta < 0 ? 'down' : 'flat';
  const r = 27, c = 2 * Math.PI * r, off = c * (1 - (numericScore || 0) / 100);
  const ringSvg = `<svg class="gv2pf-ring" viewBox="0 0 74 74" aria-hidden="true">
      <circle cx="37" cy="37" r="${r}" fill="none" stroke="var(--gv2soft)" stroke-width="7"/>
      <circle cx="37" cy="37" r="${r}" fill="none" stroke="var(--ink)" stroke-width="7" stroke-linecap="round"
        stroke-dasharray="${c.toFixed(1)}" stroke-dashoffset="${off.toFixed(1)}" transform="rotate(-90 37 37)"/>
      <text class="val" x="37" y="36" text-anchor="middle">${esc(score)}</text>
      <text class="lab" x="37" y="48" text-anchor="middle">GÖRÜNÜRLÜK</text></svg>`;
  const statCls = state.cls === 'active' ? 'is-active' : state.cls === 'needs-setup' ? 'is-setup' : 'is-wait';
  return `
      <a href="/tenant/${tenantKey}" class="gv2pf-card">
        <div class="gv2pf-card-head">
          <span class="gv2pf-logo">${esc(initial)}</span>
          <div class="gv2pf-id">
            <div class="gv2pf-nm">${esc(name)}</div>
            <div class="gv2pf-dm">${esc(domainLabel(t.url))}</div>
          </div>
          <span class="gv2pf-stat ${statCls}"><span class="sd"></span>${esc(state.label)}</span>
        </div>
        <hr class="gv2pf-hr">
        <div class="gv2pf-body">
          ${ringSvg}
          <div class="gv2pf-metrics">
            <div>
              <div class="l">Değişim</div>
              <div class="v gv2pf-delta ${deltaDir}">${esc(deltaLabel)}</div>
            </div>
            <div>
              <div class="l">Son tarama</div>
              <div class="v tnum">${t.lastScanAt ? esc(dateShortTR(t.lastScanAt)) : 'Henüz yok'}</div>
            </div>
          </div>
        </div>
        <div class="gv2pf-foot">
          ${badges.length ? badges.join('') : `<span class="gv2pf-tag">${esc(t.businessType || 'Web sitesi')}</span>`}
          <span class="gv2pf-open">Analizi aç <b aria-hidden="true">→</b></span>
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

function visibilityTimelineChart(weeks) {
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
  const competitorDots = points.map((point, index) =>
    `<circle cx="${xFor(index).toFixed(1)}" cy="${yFor(point.avgCompetitorScore).toFixed(1)}" r="3.5" fill="#f59e0b" stroke="#071014" stroke-width="2"><title>${esc(point.label || '')}: ${pct(point.avgCompetitorScore)}</title></circle>`).join('');

  return `<div class="rounded-xl border border-white/5 bg-white/[0.03] p-3 overflow-x-auto">
    <svg class="min-w-[620px] w-full h-[260px]" viewBox="0 0 ${width} ${height}" role="img" aria-label="Haftalık AI görünürlük grafiği">
      ${grid}
      <polyline points="${pathFor('avgCompetitorScore')}" fill="none" stroke="#f59e0b" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" opacity=".9" />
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

function visibilityTimelinePanel(timeline) {
  const weeks = Array.isArray(timeline?.weeks) ? timeline.weeks : [];
  const latest = weeks[weeks.length - 1] || null;
  const previous = weeks.length > 1 ? weeks[weeks.length - 2] : null;
  const scoreDelta = latest && previous ? latest.clientScore - previous.clientScore : null;
  const gap = latest ? latest.clientGap : null;

  return `<section class="card mb-6">
    <div class="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-3 mb-4">
      <div>
        <div class="text-sm font-semibold text-white">AI Visibility Timeline</div>
        <div class="text-xs text-gray-500 mt-1">Haftalık marka görünürlüğü ve rakip ortalaması</div>
      </div>
      <div class="flex flex-wrap gap-2 text-[11px]">
        <span class="rounded bg-cyan-500/10 text-cyan-300 px-2 py-1">Marka ${latest ? pct(latest.clientScore) : '—'}</span>
        <span class="rounded bg-amber-500/10 text-amber-300 px-2 py-1">Rakip ${latest ? pct(latest.avgCompetitorScore) : '—'}</span>
        <span class="rounded bg-white/5 text-gray-300 px-2 py-1">Fark ${typeof gap === 'number' ? signedPoints(gap) : '—'} puan</span>
        <span class="rounded bg-white/5 text-gray-300 px-2 py-1">Hafta ${typeof scoreDelta === 'number' ? signedPoints(scoreDelta) : '—'} puan</span>
      </div>
    </div>
    <div class="grid xl:grid-cols-[1.35fr_.65fr] gap-5">
      <div>
        ${visibilityTimelineChart(weeks)}
        <div class="flex flex-wrap gap-4 text-[11px] text-gray-400 mt-3">
          <span class="inline-flex items-center gap-2"><span class="w-3 h-1 rounded bg-cyan-400"></span> Marka görünürlüğü</span>
          <span class="inline-flex items-center gap-2"><span class="w-3 h-1 rounded bg-amber-500"></span> Rakip ortalaması</span>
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
        Motor seti bu taramada değişti — <b>havuz %'si</b> (tüm motorlar: ${pct(vis.baseline)} → ${pct(vis.current)}) önceki taramayla doğrudan kıyaslanamaz; yukarıdaki rakamlar ortak motorlardan. ${ce.dropped && ce.dropped.length ? `Bu taramada ölçülemeyen: <b>${ce.dropped.map((d) => esc(d.label)).join(', ')}</b> (kota/limit olabilir).` : ''}
      </div>` : '';

  return `
    <section class="card" style="margin-bottom:18px;">
      <div style="display:flex; align-items:center; justify-content:space-between; gap:12px; flex-wrap:wrap; margin-bottom:18px;">
        <div class="kicker"><span class="mk"></span> Önce / Sonra — kurulumun etkisi</div>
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
  setAppSidebar(workspaceSidebar('sites'), 'Sorgu yönetimi');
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

// Ses Payı (SoV) tablosu (Visby fikri): tenant + rakipler AYNI marka-nötr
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
/* ============================================================
   (A) tenantSidebar() — TAMAMEN değiştir (app.js ~3020-3036).
   tenantNavItem() de v2'ye uyarlanır (aşağıda). İmza KORUNUR:
   tenantSidebar(visibilityScore, competitorGap). #tenantTabs + data-tenant-tab
   anahtarları (overview/visibility/seo/content/setup) + is-active class AYNI →
   wireTenantTabs() değişmeden çalışır. Ekstra etiketler ('Atıf taraması',
   'Yapısal sinyaller') mevcut sekmelere map'lenir (görsel ayrım, badge).
   tenant adı/domain ve kullanıcı için renderTenant scope'undaki
   tenant + (store.user) erişilir → tenantSidebar imzası genişletilir:
   tenantSidebar(visibilityScore, competitorGap, tenant). */

function tenantNavItem(key, label, active, { icon = '·', badge = '' } = {}) {
  return `<button type="button" data-tenant-tab="${key}" class="gv2pf-nav-item${active ? ' is-active' : ''}" aria-current="${active ? 'page' : 'false'}">
    <span class="ic" aria-hidden="true">${icon}</span>
    <span class="nm">${esc(label)}</span>
    ${badge ? `<span class="bdg tnum">${esc(badge)}</span>` : ''}
  </button>`;
}

function tenantSidebar(visibilityScore, competitorGap, tenant = {}) {
  const wsName = esc(tenant.name || domainLabel(tenant.url) || 'Site');
  const wsDomain = esc(domainLabel(tenant.url) || '');
  const wsInitial = (tenant.name || domainLabel(tenant.url) || 'S').trim().charAt(0).toLocaleUpperCase('tr-TR');
  const u = (typeof store !== 'undefined' && store.user) ? store.user : {};
  const uName = esc(u.name || u.email || 'Hesap');
  const uRole = esc(((typeof store !== 'undefined' && store.role) || u.role || '').toString());
  const uInitial = (u.name || u.email || 'H').trim().charAt(0).toLocaleUpperCase('tr-TR');
  const visBadge = visibilityScore === null || visibilityScore === undefined ? '' : pct(visibilityScore);

  return `<aside class="tenant-sidebar">
    <div class="gv2pf-side" id="gv2pfSide">
      <div class="gv2pf-brand">
        <span class="mk" aria-hidden="true">◧</span>
        <span class="nm">geo-saas</span>
        <button type="button" class="collapse" id="gv2pfCollapse" title="Kenar çubuğunu daralt" aria-label="Daralt">‹</button>
      </div>
      <div class="gv2pf-ws" title="${wsName}">
        <span class="av" aria-hidden="true">${esc(wsInitial)}</span>
        <span class="meta"><span class="n">${wsName}</span>${wsDomain ? `<span class="d">${wsDomain}</span>` : ''}</span>
        <span class="ar" aria-hidden="true">▾</span>
      </div>
      <button type="button" class="gv2pf-search" id="gv2pfSearch" aria-label="Ara">
        <span aria-hidden="true">⌕</span><span class="t">Ara…</span><span class="kbd">⌘K</span>
      </button>
      <nav class="gv2pf-nav" id="tenantTabs" aria-label="Site bölümleri">
        <div class="gv2pf-grp">Genel</div>
        ${tenantNavItem('overview', 'Genel bakış', true, { icon: '▦' })}
        ${tenantNavItem('visibility', 'AI görünürlük', false, { icon: '◉', badge: visBadge })}
        ${tenantNavItem('visibility', 'Atıf taraması', false, { icon: '⟳' })}
        <div class="gv2pf-grp">Optimizasyon</div>
        ${tenantNavItem('seo', 'SEO', false, { icon: '↗' })}
        ${tenantNavItem('content', 'İçerik', false, { icon: '◇' })}
        ${tenantNavItem('seo', 'Yapısal sinyaller', false, { icon: '⧉' })}
        <div class="gv2pf-grp">Hesap</div>
        ${tenantNavItem('setup', 'Kurulum', false, { icon: '⌁' })}
      </nav>
      <div class="gv2pf-user" id="gv2pfUser" title="${uName}">
        <span class="av" aria-hidden="true">${esc(uInitial)}</span>
        <span class="meta"><span class="n">${uName}</span>${uRole ? `<span class="r">${uRole}</span>` : ''}</span>
      </div>
    </div>
  </aside>`;
}

/* NOT: competitorGap parametresi artık sidebar'da rozet olarak GÖSTERİLMİYOR
   (gap KPI satırında "Rakip açığı" kartına taşındı). İmzada KALIR ki çağrı
   yeri (renderTenant) değişmesin; istenirse tenantSidebar(visibilityScore,
   competitorGap, tenant) çağrısında 3. argüman tenant verilir. */


/* ============================================================
   (B) OVERVIEW dashboard bloğu — overview tab'ının (data-tab-panel="overview")
   EN ÜSTÜNE, mevcut <details class="performance-details"> ÜSTÜNE eklenir.
   Bu, renderTenant() içinde view().innerHTML template-literal'ında üretilir:
   gerçek değişkenler visibilityScore / competitorScore / competitorGap /
   insights / tenant scope'unda mevcut. Hazır yardımcı: pct(), sparkline(),
   esc(), dateShortTR(), signedPoints().
   Aşağıdaki JS, template'in HEMEN ÖNCESİNDE çalıştırılacak küçük IIFE'lerle
   string üretir (template-literal içine ${gv2OverviewBlock} olarak gömülür).
   ============================================================ */

/* --- B0: dashboard'tan ÖNCE, renderTenant içinde (view().innerHTML'den önce)
   şu değişkeni hesapla: --- */
// const gv2OverviewBlock = buildGv2Overview({ tenant, insights, visibilityScore, competitorScore, competitorGap });

function buildGv2Overview({ tenant, insights, visibilityScore, competitorScore, competitorGap }) {
  /* 1) KPI satırı — yalnız GERÇEK değerler. Sparkline timeline.weeks'ten (varsa). */
  const weeks = Array.isArray(insights?.timeline?.weeks) ? insights.timeline.weeks : [];
  const clientSeries = weeks.map((w) => (typeof w.clientScore === 'number' ? w.clientScore : null));
  const rivalSeries = weeks.map((w) => (typeof w.avgCompetitorScore === 'number' ? w.avgCompetitorScore : null));
  const engineTrends = Array.isArray(tenant?.engineTrends) ? tenant.engineTrends : [];
  const engineCount = engineTrends.length;
  // hafta-üstü skor değişimi (delta) — yalnız >=2 ölçülmüş hafta varsa
  const measuredWeeks = clientSeries.filter((v) => v !== null);
  const weekDelta = measuredWeeks.length >= 2 ? Math.round(measuredWeeks[measuredWeeks.length - 1] - measuredWeeks[0]) : null;

  const kpiCard = (label, icon, value, spark, deltaTxt, dir) => `<div class="gv2ov-kpi">
    <div class="l"><span class="i" aria-hidden="true">${icon}</span>${esc(label)}</div>
    <div class="v gv2ov-num">${value}</div>
    <div class="foot">
      <span class="spark">${spark || ''}</span>
      ${deltaTxt ? `<span class="gv2ov-delta ${dir === 'up' ? 'up' : dir === 'down' ? 'down' : ''}">${dir === 'up' ? '▲' : dir === 'down' ? '▼' : ''} ${esc(deltaTxt)}</span>` : ''}
    </div>
  </div>`;

  const kpis = [
    kpiCard('Görünürlük Skoru', '◎', pct(visibilityScore), sparkline(clientSeries),
      weekDelta !== null ? `${signedPoints(weekDelta)} puan` : '', weekDelta > 0 ? 'up' : weekDelta < 0 ? 'down' : ''),
    kpiCard('Rakip Ortalaması', '⚔', competitorScore !== null && competitorScore !== undefined ? pct(competitorScore) : '—', sparkline(rivalSeries), '', ''),
    kpiCard('Rakip Açığı', '◐', competitorGap !== null && competitorGap !== undefined ? `${competitorGap >= 0 ? '+' : ''}${competitorGap} puan` : '—', '',
      competitorGap !== null ? (competitorGap >= 0 ? 'önde' : 'geride') : '', competitorGap > 0 ? 'up' : competitorGap < 0 ? 'down' : ''),
    kpiCard('Taranan Motor', '⟳', engineCount ? String(engineCount) : '—', '', engineCount ? 'trend' : '', ''),
  ].join('');

  /* 2) Görünürlük hero bar-grafiği — timeline.weeks.clientScore; yoksa boş-durum.
     En yüksek skorlu hafta vurgulu (monokrom tek-vurgu). */
  let hero;
  if (measuredWeeks.length >= 2) {
    const max = Math.max(...measuredWeeks, 1);
    const peakVal = Math.max(...measuredWeeks);
    const bars = weeks.map((w) => {
      const v = typeof w.clientScore === 'number' ? w.clientScore : null;
      if (v === null) return `<div class="gv2ov-bar" style="height:4px"><span class="tip">${esc(w.label || '')}: ölçülmedi</span></div>`;
      const hl = v === peakVal;
      return `<div class="gv2ov-bar${hl ? ' hl' : ''}" style="height:${Math.max(4, (v / max) * 100).toFixed(0)}%"><span class="tip">${esc(w.label || '')}: ${pct(v)}</span></div>`;
    }).join('');
    const xl = weeks.map((w) => `<span>${esc(w.label || '')}</span>`).join('');
    hero = `<div class="gv2ov-hero-score">
        <span class="big gv2ov-num">${pct(visibilityScore)}</span>
        ${weekDelta !== null ? `<span class="gv2ov-delta ${weekDelta > 0 ? 'up' : weekDelta < 0 ? 'down' : ''}">${weekDelta > 0 ? '▲' : weekDelta < 0 ? '▼' : ''} ${signedPoints(weekDelta)} puan · seri</span>` : ''}
        <span class="meta">marka görünürlüğü · haftalık</span>
      </div>
      <div class="gv2ov-chart">${bars}</div>
      <div class="gv2ov-xlabels">${xl}</div>
      <div class="gv2ov-legend"><span aria-hidden="true">✦</span> Her sütun bir haftanın gerçek AI görünürlük skoru. En yüksek hafta koyu vurgulu.</div>`;
  } else {
    hero = `<div class="gv2ov-empty">Görünürlük trendi için en az 2 haftalık tamamlanmış tarama gerekir. İlk taramalar tamamlandığında bu grafik dolacak.</div>`;
  }

  /* 3) Motor Kırılımı — tenant.engineTrends (label/latest/delta); en yüksek motor vurgulu. */
  let engines;
  if (engineCount) {
    const maxLatest = Math.max(...engineTrends.map((t) => (typeof t.latest === 'number' ? t.latest : 0)), 1);
    engines = engineTrends.map((t, idx) => {
      const latest = typeof t.latest === 'number' ? t.latest : 0;
      const delta = typeof t.delta === 'number' ? Math.round(t.delta) : 0;
      const w = Math.max(2, (latest / maxLatest) * 100);
      return `<div class="gv2ov-eng">
        <span class="nm">${esc(t.label || t.engine || '—')}</span>
        <span class="track"><i class="${idx === 0 ? 'top' : ''}" style="width:${w.toFixed(0)}%"></i></span>
        <span class="v gv2ov-num">${pct(latest)}${delta ? `<span class="d ${delta > 0 ? 'up' : 'down'}">${delta > 0 ? '▲' : '▼'}${Math.abs(delta)}</span>` : ''}</span>
      </div>`;
    }).join('');
  } else {
    engines = `<div class="gv2ov-empty">Motor-bazlı trend için en az 2 tamamlanmış tarama gerekir.</div>`;
  }

  /* 4) Rakipler track — insights.competitors (name/score), sen=visibilityScore vurgulu. */
  let comps;
  const rivals = (insights?.competitors || []).filter((c) => typeof c.score === 'number');
  if (visibilityScore !== null && visibilityScore !== undefined && rivals.length) {
    const yourName = esc(tenant?.name || domainLabel(tenant?.url) || 'Siz');
    const all = [{ name: yourName, score: visibilityScore, you: true }, ...rivals.map((c) => ({ name: esc(c.name), score: c.score, you: false }))]
      .sort((a, b) => b.score - a.score);
    const maxScore = Math.max(...all.map((p) => p.score), 1);
    comps = all.map((p) => `<div class="gv2ov-comp${p.you ? ' you' : ''}">
      <span class="nm">${p.you ? '<span aria-hidden=\"true\">◧</span> ' : ''}${p.name}</span>
      <span class="track"><i style="width:${Math.max(2, (p.score / maxScore) * 100).toFixed(0)}%"></i></span>
      <span class="v gv2ov-num">${pct(p.score)}</span>
    </div>`).join('');
  } else {
    comps = `<div class="gv2ov-empty">Rakip karşılaştırması için skorlu rakip verisi gerekir. Kurulum sekmesinden rakip ekleyebilirsiniz.</div>`;
  }

  /* 5) Son Güncellemeler — tenant.anomalies (description/severity/createdAt) aktivite akışı. */
  let acts;
  const anomalies = Array.isArray(tenant?.anomalies) ? tenant.anomalies : [];
  if (anomalies.length) {
    acts = anomalies.map((a) => {
      const crit = a.severity === 'CRITICAL';
      return `<div class="gv2ov-act">
        <span class="ai ${crit ? 'crit' : 'warn'}" aria-hidden="true">${crit ? '⚠' : '◔'}</span>
        <div class="bd"><div class="at">${esc(a.description || 'Uyarı')}</div><div class="as">${crit ? 'Kritik' : 'Uyarı'}</div></div>
        <span class="tm">${dateShortTR(a.createdAt)}</span>
      </div>`;
    }).join('');
  } else {
    acts = `<div class="gv2ov-empty">Şu an çözülmemiş uyarı yok. Yeni tarama sonuçları ve anomaliler burada akışa düşer.</div>`;
  }

  /* 6) Atıf tablosu — overview insights'ta sorgu-bazlı atıf satırı YOK
     (gerçek veri /tenant/:id/queries route'unda). Burada zarif boş-durum +
     yönlendirme; mock satır UYDURULMAZ. */
  const citationTable = `<div class="gv2ov-empty">
    Sorgu-bazlı atıf sonuçlarını <a href="/tenant/${esc(tenant?.slug || tenant?.id || '')}/queries" class="lnk" style="text-decoration:underline">Sorguları yönet</a> ekranında inceleyin. Son tarama tamamlandığında prompt/motor/durum kırılımı burada özetlenecek.
  </div>`;

  return `<div class="gv2ov-wrap" id="gv2Overview">
    <div class="gv2ov-kpis">${kpis}</div>
    <div class="gv2ov-grid2">
      <div class="gv2ov-card">
        <div class="gv2ov-head"><span class="gv2ov-kicker"><span class="mk"></span>Görünürlük Trendi</span></div>
        ${hero}
      </div>
      <div class="gv2ov-card">
        <div class="gv2ov-head"><span class="gv2ov-kicker"><span class="mk"></span>Motor Kırılımı</span></div>
        ${engines}
      </div>
    </div>
    <div class="gv2ov-grid3">
      <div class="gv2ov-card">
        <div class="gv2ov-head"><span class="gv2ov-kicker"><span class="mk"></span>Rakipler · Görünürlük Açığı</span></div>
        ${comps}
      </div>
      <div class="gv2ov-card">
        <div class="gv2ov-head"><span class="gv2ov-kicker"><span class="mk"></span>Son Güncellemeler</span></div>
        ${acts}
      </div>
    </div>
    <div class="gv2ov-card">
      <div class="gv2ov-tbl-head"><span class="gv2ov-kicker"><span class="mk"></span>Son Atıf Sonuçları</span></div>
      ${citationTable}
    </div>
  </div>`;
}
// Sidebar kullanıcı bloğunu gerçek veriyle doldur (lazy; render bloklanmaz).
async function loadSidebarUser() {
  const host = document.getElementById('gv2pfUser');
  if (!host) return;
  try {
    const { user } = await api('/api/auth/me');
    if (!user) return;
    const nm = user.name || user.email || 'Hesabım';
    const initial = (String(nm).trim().charAt(0) || 'H').toLocaleUpperCase('tr-TR');
    const role = user.role || store.role || '';
    const plan = user.workspace && user.workspace.plan ? ' · ' + user.workspace.plan : '';
    const av = host.querySelector('.av'); if (av) av.textContent = initial;
    const n = host.querySelector('.n'); if (n) n.textContent = nm;
    const r = host.querySelector('.r'); if (r) r.textContent = String(role) + plan;
    host.title = nm;
  } catch { /* sessiz */ }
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

// Proof-loop ilerleme checklist'i (B1).
function proofLoopWidget(p) {
  if (!p || !Array.isArray(p.steps)) return '';
  const dot = (done) => done ? '<span class="text-emerald-400">●</span>' : '<span class="text-gray-600">○</span>';
  return `<div class="card mb-4">
    <div class="flex items-center justify-between mb-3">
      <div class="text-sm font-semibold text-white">Kanıta giden yol</div>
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
    <div class="text-[11px] text-gray-500 mt-3">Her motorun zaman içindeki görünürlük skoru. Genel skordan bağımsızdır — motor seti değişse de motor-bazlı trend güvenilir kalır.</div>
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
  const competitorScore = typeof insights?.avgCompetitorScore === 'number' ? insights.avgCompetitorScore : null;
  const competitorGap = visibilityScore !== null && competitorScore !== null
    ? Math.round(visibilityScore - competitorScore)
    : null;

  const gv2OverviewBlock = buildGv2Overview({ tenant, insights, visibilityScore, competitorScore, competitorGap });
  const compRows = (insights?.competitors || []).map((c) =>
    `<div class="flex justify-between text-sm py-1.5 border-b border-white/5"><span class="text-gray-300 truncate">${esc(c.name)}</span><span class="text-gray-400">${pct(c.score)}</span></div>`).join('') || '<div class="text-gray-500 text-sm">Rakip verisi yok</div>';

  // Tenant section-nav'ı sabit SOL app-sidebar'a (inline değil). wireTenantTabs #tenantTabs'i
  // ID ile bulduğundan nav'ın yeri değişse de section-değiştirme çalışır.
  setAppSidebar(tenantSidebar(visibilityScore, competitorGap, tenant), esc(tenant.name));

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
    ${proofLoopWidget(tenant.proofLoopProgress)}
    ${tenant.proof ? `<div class="mb-4 rounded-2xl border border-emerald-400/30 bg-emerald-500/10 px-5 py-4">
      <div class="text-[11px] font-semibold uppercase tracking-wide text-emerald-300">✓ Kanıtlanmış sonuç</div>
      <div class="text-2xl font-bold text-white mt-1">AI görünürlüğü %${esc(tenant.proof.beforePct)} → %${esc(tenant.proof.afterPct)}${tenant.proof.deltaPct > 0 ? ` <span class="text-emerald-300">(+${esc(tenant.proof.deltaPct)} puan)</span>` : ''}</div>
      <div class="text-xs text-emerald-200/80 mt-1">${esc(tenant.proof.measuredQueries)} hedef sorguda${tenant.proof.days ? `, ${esc(tenant.proof.days)} günde` : ''} ölçülen önce/sonra artışı. Paylaşılabilir rapora da yansır.</div>
      ${tenant.proof.significant === true
        ? `<div class="text-xs text-emerald-300 mt-2 font-semibold">✓ İstatistiksel olarak anlamlı (%95 Wilson${tenant.proof.sampleRuns ? `, ${esc(tenant.proof.sampleRuns)} koşu` : ''})</div>`
        : tenant.proof.significant === false
          ? `<div class="text-xs text-amber-300/90 mt-2">Eğilim olumlu; örneklem küçük olduğundan istatistiksel kesinlik henüz oluşmadı.</div>`
          : ''}
      ${tenant.guarantee ? `<div class="mt-2 text-xs ${tenant.guarantee.status === 'met' ? 'text-emerald-300' : tenant.guarantee.status === 'not_met' ? 'text-amber-300' : 'text-gray-400'}" title="${esc(tenant.guarantee.detail)}">🛡️ ${esc(tenant.guarantee.headline)}</div>` : ''}
      <button id="caseStudyBtn" class="btn mt-3 bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-400/30 text-emerald-100 text-xs px-3 py-1.5 rounded-lg" title="Bu kanıttan paylaşılır vaka çalışması (login'siz link) üret">🏅 Vaka çalışması oluştur</button>
      <div id="caseStudyResult" class="hidden mt-2"></div>
    </div>` : ''}
    ${tenant.querySetDrift?.drifted ? `<div class="mb-4 rounded-xl border border-amber-500/25 bg-amber-500/10 px-4 py-3 text-[13px] text-amber-200">
      ⚠️ <b>Sorgu seti değişti.</b> Takip sorgularınız ölçülen taramalardan farklı (${esc(tenant.querySetDrift.addedCount)} eklendi, ${esc(tenant.querySetDrift.removedCount)} çıkarıldı${tenant.querySetDrift.seriesChanged ? ', seri içinde de değişmiş' : ''}). Bu nedenle <b>genel skor zaman serisi (önce→sonra) bu noktada doğrudan kıyaslanamaz.</b> Boost önce/sonra kanıtı sabit hedef sorgular kullandığı için bundan etkilenmez.
    </div>` : ''}
    ${tenant.deployNudge?.needed ? `<div class="mb-4 rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-[13px] text-rose-200">
      🚀 <b>Injector henüz canlı değil.</b> ${esc(tenant.deployNudge.reason || '')} AI motorlarının sitenizi görüp atıf ölçümünün başlaması için yapısal sinyalleri (JSON-LD + llms.txt) <b>Kurulum</b> sekmesinden sitenize kurun.
    </div>` : ''}

    ${tenant.seoFirstWarning ? `<div class="mb-4 rounded-xl border border-orange-500/25 bg-orange-500/10 px-4 py-3 text-[13px] text-orange-200">
      📉 <b>Klasik SEO sıralamanız düşük.</b> Gemini ve Google AI Overviews güçlü organik sıralama ister; AI görünürlüğü için önce klasik SEO'yu (içerik + teknik) güçlendirin.
    </div>` : ''}

    <div class="tenant-shell tenant-shell-solo">
      <div class="tenant-main">
      <div class="tenant-tab tenant-panel-stack" data-tab-panel="overview">
    ${gv2OverviewBlock}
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
          ${performanceMetric('Güven sinyalleri', pct(trustSignalScore), 'Google yorum kanıtı ve bağlı marka profilleri')}
          ${performanceMetric('Rakip görünürlüğü', insights ? pct(insights.avgCompetitorScore) : '—', 'Rakiplerin AI cevaplarındaki ortalama görünürlüğü')}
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
      <div class="text-[11px] text-gray-500 mt-1">Bu GERÇEK bilgiler sonraki boost'ta JSON-LD'ye author (Person), hizmetler (OfferCatalog) ve kuruluş yılı olarak basılır — AI otorite/E-E-A-T sinyali. Uydurmayın.</div>
      <div class="mt-3 grid sm:grid-cols-2 gap-3">
        <input id="profGa4Id" value="${esc(tenant.ga4MeasurementId || '')}" maxlength="40" placeholder="GA4 Measurement ID (G-XXXX)" class="bg-black/30 border border-white/10 rounded-lg px-3 py-2 text-sm outline-none focus:border-cyan-400">
        <input id="profGa4Secret" type="password" autocomplete="new-password" value="" placeholder="${tenant.ga4ApiSecretSet ? 'GA4 API Secret (ayarlı — değiştirmek için yaz)' : 'GA4 API Secret'}" class="bg-black/30 border border-white/10 rounded-lg px-3 py-2 text-sm outline-none focus:border-cyan-400">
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
      ${visibilityTimelinePanel(insights?.timeline)}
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

  // Vaka çalışması (C): doğrulanmış boost önce/sonra → paylaşılır kanıt one-pager'ı.
  const caseBtn = $('#caseStudyBtn');
  if (caseBtn) caseBtn.onclick = async (e) => {
    const btn = e.currentTarget; btn.disabled = true; const old = btn.textContent; btn.textContent = 'Üretiliyor…';
    try {
      const res = await api(`/api/v1/insights/${id}/case-study`, { method: 'POST', body: {} });
      const box = $('#caseStudyResult');
      const embed = res.badgeUrl ? `<a href="${esc(res.url)}" target="_blank" rel="noopener"><img src="${esc(res.badgeUrl)}" alt="AI görünürlüğü doğrulandı" width="360" height="70"></a>` : '';
      box.className = 'mt-2 rounded-xl p-4 border border-emerald-400/20 bg-emerald-500/5';
      box.innerHTML = `<div class="text-sm text-emerald-200 font-semibold mb-1">🏅 Vaka çalışması hazır</div>
        <div class="text-xs text-gray-400 mb-2">Login'siz, paylaşılır kanıt sayfası (120 gün). Satış/aday görüşmelerinde gönder; "Yazdır → PDF" ile PDF al.</div>
        <div class="flex items-center gap-2 flex-wrap">
          <input readonly value="${esc(res.url)}" class="flex-1 min-w-0 bg-black/30 border border-white/10 rounded px-2 py-1 text-xs text-gray-200" />
          <button data-copy-value="${esc(res.url)}" class="btn text-xs bg-white/5 hover:bg-white/10 border border-white/10 px-3 py-1 rounded">Kopyala</button>
          <a href="${esc(res.url)}" target="_blank" rel="noopener" class="btn text-xs bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-200 border border-emerald-400/20 px-3 py-1 rounded">Aç</a>
        </div>
        ${embed ? `<div class="mt-3 pt-3 border-t border-white/5">
          <div class="text-xs text-gray-300 mb-2">Siteye gömülebilir rozet (kanıt + tanıtım):</div>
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
// — renderTenant() içinde, wireTenantTabs(); çağrısından HEMEN SONRA ekle —
// (Yeni v2 sidebar etkileşimi. Mevcut wireTenantTabs/wireAnomalyBanner DOKUNULMAZ.)
// CSP: inline onclick yok; tümü addEventListener. innerHTML zaten set edildi.

// 1) Sidebar daralt/genişlet — görsel; tab anahtarlarını/aria'yı bozmaz.
(() => {
  const side = document.getElementById('gv2pfSide');
  const btn = document.getElementById('gv2pfCollapse');
  if (!side || !btn) return;
  // tercih hatırla (localStorage engelliyse sessiz geç)
  try { if (localStorage.getItem('geo_v2_side_collapsed') === '1') side.classList.add('gv2pf-collapsed'); } catch { /* yok say */ }
  const sync = () => {
    const on = side.classList.contains('gv2pf-collapsed');
    btn.textContent = on ? '›' : '‹';
    btn.setAttribute('aria-label', on ? 'Genişlet' : 'Daralt');
    btn.title = on ? 'Kenar çubuğunu genişlet' : 'Kenar çubuğunu daralt';
  };
  btn.addEventListener('click', () => {
    const on = side.classList.toggle('gv2pf-collapsed');
    try { localStorage.setItem('geo_v2_side_collapsed', on ? '1' : '0'); } catch { /* yok say */ }
    sync();
  });
  sync();
})();

// 2) "Ara… ⌘K" kutusu — görsel; şu an Sorguları yönet ekranına götürür (gerçek hedef).
//    (Komut paleti yoksa zarif davranış: queries route. ⌘K/Ctrl+K kısayolu da bağlanır.)
(() => {
  const box = document.getElementById('gv2pfSearch');
  if (!box) return;
  const go = () => {
    const slug = (typeof tenant !== 'undefined' && (tenant.slug || tenant.id)) ? (tenant.slug || tenant.id) : id;
    if (slug) location.href = `/tenant/${encodeURIComponent(slug)}/queries`;
  };
  box.addEventListener('click', go);
  const onKey = (e) => {
    if ((e.metaKey || e.ctrlKey) && (e.key === 'k' || e.key === 'K')) { e.preventDefault(); document.getElementById('gv2pfSearch')?.click(); }
  };
  if (!window.__gv2kbd) { window.__gv2kbd = true; document.addEventListener('keydown', onKey); }
  // tekrar-render'da dinleyici sızmasın: bu render'a ait olduğunu işaretle (idempotent değilse zararsız).
})();
  loadSidebarUser();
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
  VERIFIED: { t: 'Kanıtlandı ✓', c: 'text-emerald-300 bg-emerald-500/10 border-emerald-500/30' },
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
        const msg = st === 'VERIFIED' ? 'Etki kanıtlandı ✓'
          : st === 'DEPLOYED' ? 'Canlı dağıtım doğrulandı.'
            : st === 'FAILED' ? 'Canlıda bulunamadı — injector (WP/Cloudflare) kurulu/güncel mi?'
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

// "AI'dan gelen trafik" paneli (ChatGPT/Perplexity/Gemini… → ziyaret = gelir kanıtı).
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
      <div class="text-[11px] text-gray-600 mt-1">Injector (WordPress eklentisi / Cloudflare Worker) kuruluysa, biri sizi bir AI motorunda bulup sitenize tıkladığında ziyaret burada görünür. Bu, "GEO bana ziyaretçi getiriyor mu?" sorusunun doğrudan kanıtıdır.</div>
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

  // A2 — dönüşüm/gelir bloğu: AI ziyaretinin form/arama/satın almaya dönüşmesi (ROI kanıtı).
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
        <div class="text-[11px] uppercase tracking-wide text-gray-500 mb-1">Tahmini değer <span class="text-gray-600 normal-case">(varsayım — düzeltilebilir)</span></div>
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
      <div class="text-[10px] text-gray-600 mt-2">AI motorundan gelen ziyaretçinin form/arama/e-posta/satın alma yapması — oturum içi atıfla AI'a bağlandı. AI trafiği klasik aramadan belirgin yüksek dönüşür.</div>
    </div>` : '';

  return `<div class="card mb-6 border border-violet-400/20">
    ${head}
    <div class="flex items-end gap-4 flex-wrap mb-4">
      <div>
        <div class="text-[11px] text-gray-500 uppercase tracking-wide">AI motorlarından ziyaret</div>
        <div class="text-3xl font-bold text-violet-200">${num(total)}</div>
      </div>
      <div class="text-[11px] text-gray-600 mb-1 max-w-xs">Gelir kanıtı: bu ziyaretler bir AI motorunun (ChatGPT/Perplexity/Gemini…) sizi önermesi ve kullanıcının tıklamasıyla geldi.</div>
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
    <div class="text-[10px] text-gray-600 mt-3">Not: bu sayı bir <strong class="text-gray-500">alt sınırdır</strong> — LiteSpeed/CDN önbelleği sayfayı PHP'siz sunduğunda o ziyaretin beacon'ı çalışmaz; gerçek AI trafiği daha yüksek olabilir.${s.sampleCapped ? ` Yüksek hacim: son ${num(total)} ziyaret üzerinden özetlendi.` : ''}</div>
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
    causal: ['✓ Nedensel kanıt', 'text-emerald-300', 'border-emerald-400/25'],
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
        <div class="text-xs text-gray-500 mt-1">Boost'lanan ${num(s.treatmentCount)} sorgu vs boost'lanmayan ${num(s.controlCount)} kontrol sorgusu — önce/sonra artış farkı.</div>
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
      ${corr.topOpportunity ? `<div class="text-[11px] text-amber-300 mt-2">➜ ${esc(corr.topOpportunity.label)} seni tarıyor ama alıntılamıyor — içeriği/otoriteyi güçlendir (şema + kaynak + off-site).</div>` : ''}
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
    <div class="text-[10px] text-gray-600 mt-3">Not: bot kimliği User-Agent beyanıdır (taklit edilebilir) — kesin kanıt değil, gösterge. Ayrıca bu sayı bir <strong class="text-gray-500">alt sınırdır</strong>: önbellek/CDN PHP'yi atladığında o çekimin beacon'ı çalışmaz, gerçek tarama daha yüksek olabilir.${s.sampleCapped ? ` Yüksek hacim: son ${num(total)} çekim üzerinden özetlendi.` : ''}</div>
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
      <div class="text-sm text-gray-400 mb-3">${esc(signal.detail || 'Search Console’u bağlayarak sayfalarının Google’da indexlenip indexlenmediğini gör — index dışı sayfa AI tarafından da alıntılanamaz.')}</div>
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
    ${wd ? `<div class="text-[11px] mb-2 ${wd.exists ? 'text-emerald-300' : 'text-gray-400'}">${wd.checked ? (wd.exists ? `✓ Wikidata kaydı bulundu${wd.id ? ` (${esc(wd.id)})` : ''}` : 'Wikidata kaydı yok — otorite çıpası fırsatı') : 'Wikidata kontrol edilemedi'}</div>` : ''}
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
      <div class="text-sm font-semibold text-white">robots.txt — AI erişimi <span class="text-emerald-300 text-[11px]">✓ açık</span></div>
      <div class="text-xs text-gray-500 mt-1">robots.txt yok/boş → tüm AI botlarına açık (sorun yok).</div>
    </section>`;
  }
  return `<section class="card mb-6 border ${issue ? 'border-rose-400/25' : 'border-emerald-400/15'}">
    <div class="flex items-start justify-between gap-3 mb-1">
      <div>
        <div class="text-sm font-semibold ${issue ? 'text-rose-200' : 'text-white'}">robots.txt — AI erişimi ${issue ? '⚠️ engel var' : '✓ açık'}</div>
        <div class="text-xs text-gray-500 mt-1">AI tarayıcıları (GPTBot/PerplexityBot/Google-Extended…) sayfanı çekemezse AI'da görünemezsin.</div>
      </div>
    </div>
    ${issue ? `<div class="text-xs text-rose-200/90 mt-1">Engellenen cevap-motoru botları: <b>${s.blocked.filter((b) => b.critical).map((b) => esc(b.label)).join(', ')}</b></div>
      <div class="text-[11px] text-gray-400 mt-1">${esc((s.recommendations || [])[0] || '')}</div>`
    : `<div class="text-[11px] text-gray-500 mt-1">Cevap-motoru AI botlarına tam-blok yok. ${(s.blocked || []).length ? `(Yalnız eğitim botları engelli: ${s.blocked.map((b) => esc(b.label)).join(', ')} — bu senin tercihin olabilir.)` : ''}</div>`}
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
    <div class="text-[10px] text-gray-600 mt-3">"Tespit edilemedi" kesin yokluk değildir — profilini kontrol et, yoksa oluştur. (Tespit: kendi sameAs beyanın + AI'ın alıntıladığı kaynaklar.)</div>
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
    : '<span class="text-amber-300">Eksik ölçüm — genel yüzde yayınlanmadı</span>';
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

// Görev önceliği (Visby fikri): payload'daki MEVCUT etki (action.priority) + efor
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
      text: `${observation.label || 'İlk tam tarama farkı hesaplandı.'} (${pct(observation.beforeScore)} -> ${pct(observation.afterScore)}${observation.scannedAt ? `, ${dateShortTR(observation.scannedAt)}` : ''}) ${observation.disclaimer || 'Bu fark nedensellik kanıtı değildir.'}`,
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
  // Vitrin (Visby fikri): AI'ın sizi göstermediği sorgularda alıntıladığı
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
        <div class="text-xs text-gray-500 mt-1">AI seni değil bunları gösteriyor — sizi göstermediği sorgularda alıntıladığı rakip, dizin ve otorite kaynakları.</div>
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
      <div class="text-[10px] text-gray-600 mt-2">Heuristik tespit — "kesin hata" değil, doğrulanması gereken olası tutarsızlık. Doğruysa sitende/yorumlarda doğru bilgiyi netleştir (schema + içerik).</div>`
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
        <div class="text-xs text-gray-500 mt-1">${num(fresh.staleDays)}+ gündür güncellenmemiş yayınlar. Çeyrekte güncellenmeyen sayfalar AI alıntısını ~3× hızlı kaybeder — güncel bilgiyle yenileyin (tarih + yeni veri, uydurmadan).</div>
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

// CTR fırsat radarı (#6, RoiGeo fikri): GSC'de zaten ilk sayfada sıradayken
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
        <div class="text-xs text-gray-500 mt-1">Zaten ilk sayfada sıradasınız ama beklenenin altında tıklanıyorsunuz — başlık/snippet/schema ile hızlı kazanım.</div>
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
            <span class="text-gray-300 truncate">${esc(item.query)}${funnelStageChip(item.funnelStage)}${item.estVolume != null ? ` <span class="text-[10px] text-cyan-300/80" title="GSC arama gösterimi — hacim proxy'si">~${num(item.estVolume)} gösterim</span>` : ''}</span>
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
        <div class="text-[11px] text-gray-600 mb-3">Skor farkı, aksiyonun değişime neden olduğunu kanıtlamaz.</div>
        <div class="space-y-3">${completedActions.map((action, index) => renderActionCard(action, actions.length + index)).join('')}</div>
      </div>`
    : '';

  return `${sourceGapPanel(coaching.sourceGap)}${offSitePanel(coaching.offSiteStrategy)}${factualityPanel(coaching.factuality)}${answerQualityPanel(coaching.answerQuality)}${fanOutPanel(coaching.fanOut)}${contentBriefPanel(coaching.contentBrief)}${personaPanel(coaching.personaCoverage)}<section class="grid2" style="margin-bottom:18px;">
    <div class="card">
      <div style="display:flex; align-items:flex-start; justify-content:space-between; gap:12px; margin-bottom:12px;">
        <div>
          <div class="kicker"><span class="mk"></span> ${esc(coaching.diagnosis?.title || 'Neden alıntılanmadınız?')}</div>
          <div class="sub" style="margin-top:8px;">${esc(coaching.diagnosis?.summary || '')}</div>
          ${coaching.proofPower ? `<div class="tiny" style="margin-top:4px;">Ölçüm gücü: n=${num(coaching.proofPower.currentN)}${coaching.proofPower.mdePct != null ? ` · saptanabilir en küçük fark ≈${num(coaching.proofPower.mdePct)} puan` : ''}${coaching.proofPower.requiredN != null ? ` · 15 puan fark için ~${num(coaching.proofPower.requiredN)} koşu` : ''}${coaching.proofPower.sufficient ? ' (yeterli)' : ''}</div>` : ''}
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

function injectorSetupPanel(tenant, assets) {
  if (!tenant.planAccess?.injectorAllowed) {
    return `
      <section class="card mt-6 border border-amber-400/20" id="injectorSetup">
        <div class="text-sm font-semibold text-white">Injector kurulumu</div>
        <div class="text-sm text-gray-400 mt-2">Injector dosyaları ve edge anahtarları FREE planda kullanılamaz. Kurulum için PRO veya AGENCY aboneliğine geçin.</div>
        <a href="/billing" class="btn inline-flex mt-4 bg-cyan-500 hover:bg-cyan-400 text-black font-semibold rounded-lg px-4 py-2 text-sm">Planları görüntüle</a>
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

function fileSlug(value) {
  return String(value || 'tenant')
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48) || 'tenant';
}

function cloudflareWorkerTemplate() {
  return `/**
 * GEO SaaS Cloudflare Worker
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

function wranglerTomlTemplate(tenant, apiBase) {
  const name = `geo-saas-${fileSlug(tenant.name || tenant.id)}`;
  return `name = "${name}"
main = "geo-saas-cloudflare-worker.js"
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
 * GEO SaaS manuel server-side enjeksiyon ornegi.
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
    echo "\\n<!-- GEO SaaS -->\\n";
    echo $assets['scriptBlock'];
    echo "\\n<link rel=\\"alternate\\" type=\\"text/markdown\\" href=\\"/llms.txt\\" title=\\"llms.txt\\">\\n";
    echo "<!-- /GEO SaaS -->\\n";
}
`;
}

function manualEndpointsTemplate(tenant, apiBase, latestRawKey) {
  const edgeKey = latestRawKey || '<panelden-olusturulan-edge-anahtari>';
  return [
    'GEO SaaS manuel kurulum notlari',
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
      filename: `geo-saas-cloudflare-worker-${slug}.js`,
      mime: 'text/javascript;charset=utf-8',
      content: cloudflareWorkerTemplate(),
    });
    items.push({
      key: `cloudflare-wrangler-${tenant.id}`,
      label: 'wrangler.toml indir',
      filename: `wrangler-${slug}.toml`,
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
    return [
      `ASSETS_API=${apiBase}`,
      `TENANT_ID=${tenant.id}`,
      'wrangler secret put EDGE_KEY',
      'wrangler deploy',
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
    'WordPress > Ayarlar > GEO SaaS alanlarına girin.',
  ].join('\n');
}

// GÜVENLİK: AI promptuna gerçek edge anahtarını GÖMME — üçüncü taraf bir AI'a
// (Claude/Cursor/ChatGPT) sır sızdırmamak için yer tutucu bırakılır.
const AI_PROMPT_EDGE_KEY_PLACEHOLDER = '<panelden-aldığın-edge-anahtarı>';

// "AI asistanına kurdur" (RoiGeo fikri): kullanıcının Claude/Cursor/ChatGPT'ye
// yapıştırıp injector kurulumunu yaptırabileceği, yönteme özel hazır Türkçe prompt.
function aiSetupPrompt(tab, tenant) {
  const apiBase = location.origin;
  const methodLabel = { wordpress: 'WordPress', cloudflare: 'Cloudflare Worker', manual: 'manuel (server-side)' }[tab] || 'manuel';
  const lines = [
    `Bir GEO SaaS "injector" kurulumunu ${methodLabel} yöntemiyle yapmana ihtiyacım var. Aşağıdaki bilgilerle adım adım rehberlik et ve gerektiğinde kod/komut yaz.`,
    '',
    '## Bağlantı bilgileri',
    `- API adresi: ${apiBase}`,
    `- Tenant ID: ${tenant.id}`,
    `- Edge anahtarı: ${AI_PROMPT_EDGE_KEY_PLACEHOLDER}`,
    '  (Bu bir yer tutucudur. Gerçek değeri GEO SaaS panelindeki "Edge anahtarları" bölümünden ben gireceğim. Anahtarı ASLA herkese açık HTML/JS içine yazma — yalnızca sunucu tarafında kullan.)',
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
      '1. GEO SaaS panelindeki "WordPress eklentisini indir (.zip)" ile geo-saas-injector.zip dosyasını indir.',
      '2. WordPress yönetimi > Eklentiler > Yeni Ekle > Eklenti Yükle ile zip\'i kur ve etkinleştir.',
      '3. Ayarlar > GEO SaaS sayfasını aç ve şu alanları doldur:',
      `   - API Adresi: ${apiBase}`,
      `   - Tenant ID: ${tenant.id}`,
      `   - Edge Anahtarı: ${AI_PROMPT_EDGE_KEY_PLACEHOLDER}`,
      '   - "Etkin" kutusunu işaretleyip kaydet.',
      '4. "Bağlantı Durumu" yeşile dönmeli. Eklenti <head>\'e JSON-LD ekler ve /llms.txt adresini sunar.',
      '5. Doğrula: sitenin /llms.txt adresini aç (markdown künye görünmeli) ve bir sayfanın kaynak kodunda (Sayfa Kaynağını Görüntüle) "GEO SaaS" içeren JSON-LD bloğunu ara.',
      'Not: Eklenti edge anahtarını sunucu tarafında tutar, HTML\'e sızdırmaz.',
    );
  } else if (tab === 'cloudflare') {
    lines.push(
      '## Yapılacaklar (Cloudflare Worker)',
      '1. GEO SaaS panelinden "Worker indir (.js)" ve "wrangler.toml indir" dosyalarını al; ikisini aynı klasöre koy.',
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
      '3. Edge yanıtlarını kısa süreli (ör. 300 sn) cache\'le; edge erişilemezse sayfayı BOZMA (scriptBlock yoksa hiçbir şey ekleme — graceful).',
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
      <div class="text-[11px] text-amber-300/90 mt-2">Güvenlik: prompt edge anahtarınızı İÇERMEZ — yer tutucu (<code>${esc(AI_PROMPT_EDGE_KEY_PLACEHOLDER)}</code>) bırakılır. Gerçek anahtarı üçüncü taraf bir AI'a yapıştırmaktan kaçının; tercihen kurulum sırasında siz girin.</div>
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
        <div class="text-[11px] text-gray-500 mt-2">Eklentiler &gt; Yeni Ekle &gt; Eklenti Yükle ile kurun; sonra Ayarlar &gt; GEO SaaS alanlarını aşağıdaki değerlerle doldurup "Kurulum Doğrulama" panelini kontrol edin.</div>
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
  if (path === '/profil') return renderProfile();
  if (path === '/admin') return renderAdmin();
  if (path === '/billing') {
    // Admin sınırsız; billing ekranı yok -> panele yönlendir.
    if (store.role === 'ADMIN') { navigate('/dashboard', { replace: true }); return; }
    return renderBilling();
  }
  const mq = path.match(/^\/tenant\/([^/]+)\/queries$/);
  if (mq) return renderQueryManager(decodeURIComponent(mq[1]));
  const m = path.match(/^\/tenant\/([^/]+)$/);
  if (m) return renderTenant(decodeURIComponent(m[1]));
  if (path === '/login' || path === '/register') { navigate('/dashboard', { replace: true }); return; }
  return renderDashboard();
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
window.addEventListener('popstate', route);
route();
