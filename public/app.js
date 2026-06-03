/* GEO SaaS — Panel (no-build, vanilla ES module). Mevcut JSON API'ye JWT ile konuşur. */

// ───────────────────────── Durum & depolama ─────────────────────────
const TOKEN_KEY = 'geo_token';
const ROLE_KEY = 'geo_role';
const THEME_KEY = 'geo_theme';
const store = {
  get token() { return localStorage.getItem(TOKEN_KEY); },
  set token(v) { v ? localStorage.setItem(TOKEN_KEY, v) : localStorage.removeItem(TOKEN_KEY); },
  get role() { return localStorage.getItem(ROLE_KEY); },
  set role(v) { v ? localStorage.setItem(ROLE_KEY, v) : localStorage.removeItem(ROLE_KEY); },
  clear() { localStorage.removeItem(TOKEN_KEY); localStorage.removeItem(ROLE_KEY); },
};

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
async function api(path, { method = 'GET', body, auth = true } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (auth && store.token) headers.Authorization = `Bearer ${store.token}`;
  const res = await fetch(path, { method, headers, body: body ? JSON.stringify(body) : undefined });
  let data = null;
  try { data = await res.json(); } catch { /* boş gövde olabilir */ }
  if (res.status === 401 && auth) { store.clear(); location.hash = '#/login'; throw new Error('Oturum süresi doldu, tekrar giriş yapın.'); }
  if (!res.ok) throw new Error(data?.message || `İstek başarısız (HTTP ${res.status})`);
  return data;
}

// ───────────────────────── UI yardımcıları ─────────────────────────
const $ = (sel) => document.querySelector(sel);
const view = () => $('#view');
function esc(s) { return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
function pct(v) { return typeof v === 'number' ? `%${Math.round(v)}` : '—'; }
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
function bindCopyButtons(root = document) {
  root.querySelectorAll('[data-copy-value]').forEach((btn) => {
    btn.onclick = () => copyText(btn.dataset.copyValue);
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
function chrome(show) {
  $('#topbar').classList.toggle('hidden', !show);
}

// ───────────────────────── Kredi rozeti ─────────────────────────
async function refreshCredits() {
  try {
    const { workspace } = await api('/api/v1/billing/status');
    $('#creditBadge').innerHTML = `<span class="text-cyan-300 font-semibold">${workspace.credits}</span> kredi · ${esc(workspace.plan)}`;
  } catch { /* sessiz */ }
}

// ───────────────────────── Görünüm: Giriş / Kayıt ─────────────────────────
function renderAuth(mode = 'login') {
  chrome(false);
  const isLogin = mode === 'login';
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
      <div class="glass rounded-2xl p-6">
        <div class="flex gap-2 mb-6 text-sm">
          <button data-mode="login" class="authtab flex-1 py-2 rounded-lg ${isLogin ? 'bg-cyan-500/20 text-cyan-300' : 'text-gray-400'}">Giriş</button>
          <button data-mode="register" class="authtab flex-1 py-2 rounded-lg ${!isLogin ? 'bg-cyan-500/20 text-cyan-300' : 'text-gray-400'}">Kayıt ol</button>
        </div>
        <form id="authForm" class="space-y-4">
          ${isLogin ? '' : `<div><label class="block text-xs text-gray-400 mb-1">Çalışma alanı adı (opsiyonel)</label><input name="workspaceName" class="w-full bg-black/30 border border-white/10 rounded-lg px-3 py-2 text-sm focus:border-cyan-400 outline-none" placeholder="Acme Ajans"></div>`}
          <div><label class="block text-xs text-gray-400 mb-1">E-posta</label><input name="email" type="email" required class="w-full bg-black/30 border border-white/10 rounded-lg px-3 py-2 text-sm focus:border-cyan-400 outline-none"></div>
          <div><label class="block text-xs text-gray-400 mb-1">Parola ${isLogin ? '' : '<span class="text-gray-600">(en az 8 karakter)</span>'}</label><input name="password" type="password" required minlength="${isLogin ? 1 : 8}" class="w-full bg-black/30 border border-white/10 rounded-lg px-3 py-2 text-sm focus:border-cyan-400 outline-none"></div>
          <button type="submit" class="btn w-full bg-cyan-500 hover:bg-cyan-400 text-black font-semibold py-2.5 rounded-lg">${isLogin ? 'Giriş yap' : 'Hesap oluştur'}</button>
        </form>
      </div>
    </div>`;

  view().querySelectorAll('.authtab').forEach((b) => b.onclick = () => renderAuth(b.dataset.mode));
  $('#authForm').onsubmit = async (e) => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.target));
    const btn = e.target.querySelector('button[type=submit]');
    btn.disabled = true; btn.textContent = '…';
    try {
      if (isLogin) {
        const { token, role } = await api('/api/auth/login', { method: 'POST', auth: false, body: { email: f.email, password: f.password } });
        store.token = token; store.role = role;
      } else {
        await api('/api/auth/register', { method: 'POST', auth: false, body: { email: f.email, password: f.password, workspaceName: f.workspaceName } });
        const { token, role } = await api('/api/auth/login', { method: 'POST', auth: false, body: { email: f.email, password: f.password } });
        store.token = token; store.role = role;
        toast('Hesap oluşturuldu. E-posta doğrulama bağlantısı gönderildi.', 'ok');
      }
      location.hash = '#/dashboard';
    } catch (err) {
      toast(err.message, 'error');
      btn.disabled = false; btn.textContent = isLogin ? 'Giriş yap' : 'Hesap oluştur';
    }
  };
  bindThemeControls(view());
}

// ───────────────────────── Görünüm: Dashboard ─────────────────────────
async function renderDashboard() {
  chrome(true); refreshCredits();
  view().innerHTML = `
    <div class="flex items-center justify-between mb-6">
      <h1 class="text-xl font-bold text-white">Siteleriniz</h1>
    </div>
    <div class="glass rounded-2xl p-5 mb-6">
      <label class="block text-sm text-gray-300 mb-2">Yeni site ekle (GEO optimizasyonu başlat)</label>
      <form id="onboardForm" class="flex gap-2">
        <input name="url" type="url" required placeholder="https://ornek-isletme.com" class="flex-1 bg-black/30 border border-white/10 rounded-lg px-3 py-2 text-sm focus:border-cyan-400 outline-none">
        <button class="btn bg-cyan-500 hover:bg-cyan-400 text-black font-semibold px-5 rounded-lg text-sm">Ekle</button>
      </form>
      <p class="text-xs text-gray-500 mt-2">Onboarding asenkrondur — site tipi belirlenir, JSON-LD + llms.txt üretilir, rakipler keşfedilir. Birkaç dakika sürebilir (5 kredi).</p>
    </div>
    <div id="operationList" class="mb-6">${spinner('Son işlemler yükleniyor…')}</div>
    <div id="tenantList">${spinner()}</div>`;

  $('#onboardForm').onsubmit = async (e) => {
    e.preventDefault();
    const url = new FormData(e.target).get('url');
    const btn = e.target.querySelector('button');
    btn.disabled = true;
    try {
      await api('/api/tenants', { method: 'POST', body: { url } });
      toast('Onboarding kuyruğa alındı. Liste birkaç dakika içinde güncellenecek.', 'ok');
      e.target.reset();
      loadOperations();
      pollTenants();
    } catch (err) { toast(err.message, 'error'); }
    btn.disabled = false; refreshCredits();
  };

  loadOperations();
  loadTenants();
}

async function loadTenants() {
  try {
    const { tenants } = await api('/api/tenants');
    const el = $('#tenantList');
    if (!el) return;
    if (!tenants.length) {
      el.innerHTML = `<div class="text-center text-gray-500 py-12 glass rounded-2xl">Henüz site yok. Yukarıdan ilk sitenizi ekleyin.</div>`;
      return;
    }
    el.innerHTML = `<div class="grid sm:grid-cols-2 gap-4">${tenants.map(tenantCard).join('')}</div>`;
  } catch (err) {
    const el = $('#tenantList'); if (el) el.innerHTML = `<div class="text-red-300 text-sm">${esc(err.message)}</div>`;
  }
}

function operationLabel(operation) {
  const labels = {
    ONBOARDING: 'Site ekleme',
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

async function loadOperations() {
  const el = $('#operationList');
  if (!el) return;
  try {
    const { recentReservations = [] } = await api('/api/v1/billing/status');
    if (!recentReservations.length) {
      el.innerHTML = '';
      return;
    }
    el.innerHTML = `
      <div class="glass rounded-2xl p-5">
        <div class="flex items-center justify-between mb-3">
          <div class="text-sm font-semibold text-white">Son işlemler</div>
          <div class="text-xs text-gray-500">Kredi rezervasyonları</div>
        </div>
        <div class="space-y-2">
          ${recentReservations.slice(0, 5).map((r) => {
            const s = reservationStatus(r.status);
            return `<div class="flex items-center justify-between gap-3 text-sm border-b border-white/5 last:border-0 py-2">
              <div class="min-w-0">
                <div class="text-gray-200 truncate">${esc(operationLabel(r.operation))}</div>
                <div class="text-xs text-gray-500 truncate">${esc(r.reason || '')}</div>
              </div>
              <div class="flex items-center gap-2 shrink-0">
                <span class="text-xs text-gray-400">${r.amount} kredi</span>
                <span class="text-[11px] rounded px-2 py-0.5 ${s.cls}">${s.text}</span>
              </div>
            </div>`;
          }).join('')}
        </div>
      </div>`;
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

function tenantCard(t) {
  const kws = (t.industryKeywords || []).slice(0, 3).join(', ');
  const rating = typeof t.googleRating === 'number' ? `⭐ ${t.googleRating} (${t.googleReviewCount || 0})` : '';
  return `
    <a href="#/tenant/${t.id}" class="btn glass rounded-2xl p-5 block hover:border-cyan-400/40">
      <div class="flex items-start justify-between gap-2">
        <div class="font-semibold text-white truncate">${esc(t.name)}</div>
        <span class="text-[10px] uppercase tracking-wide text-cyan-300 bg-cyan-500/10 rounded px-2 py-0.5 whitespace-nowrap">${esc(t.businessType)}</span>
      </div>
      <div class="text-xs text-gray-500 mt-1 truncate">${esc(t.url)}</div>
      <div class="text-xs text-gray-400 mt-3">${esc(kws)}</div>
      <div class="text-xs text-amber-300/80 mt-1">${rating}</div>
    </a>`;
}

// ───────────────────────── Görünüm: Site detayı ─────────────────────────
async function renderTenant(id) {
  chrome(true); refreshCredits();
  view().innerHTML = `<a href="#/dashboard" class="text-sm text-gray-400 hover:text-white">← Panele dön</a><div class="mt-4">${spinner()}</div>`;

  let tenant; let insights = null;
  try {
    ({ tenant } = await api(`/api/tenants/${id}`));
  } catch (err) { view().innerHTML = `<div class="text-red-300">${esc(err.message)}</div>`; return; }
  try { insights = await api(`/api/v1/insights/${id}`); } catch { /* tarama yoksa olabilir */ }

  const sim = typeof tenant.semanticSimilarityScore === 'number' ? Math.round(tenant.semanticSimilarityScore * 100) : null;
  const senti = typeof tenant.sentimentScore === 'number' ? tenant.sentimentScore.toFixed(2) : '—';
  const faqCount = Array.isArray(tenant.faqItems) ? tenant.faqItems.length : 0;
  const sameAs = Array.isArray(tenant.sameAsLinks) ? tenant.sameAsLinks : [];
  const assets = tenant.assets || [];

  const compRows = (insights?.competitors || []).map((c) =>
    `<div class="flex justify-between text-sm py-1.5 border-b border-white/5"><span class="text-gray-300 truncate">${esc(c.name)}</span><span class="text-gray-400">${pct(c.score)}</span></div>`).join('') || '<div class="text-gray-500 text-sm">Rakip verisi yok</div>';

  view().innerHTML = `
    <a href="#/dashboard" class="text-sm text-gray-400 hover:text-white">← Panele dön</a>
    <div class="flex items-center justify-between mt-3 mb-6">
      <div>
        <h1 class="text-xl font-bold text-white">${esc(tenant.name)}</h1>
        <a href="${esc(tenant.url)}" target="_blank" class="text-xs text-cyan-400 hover:underline">${esc(tenant.url)} ↗</a>
      </div>
      <button id="scanBtn" class="btn bg-white/5 hover:bg-white/10 border border-white/10 text-sm px-4 py-2 rounded-lg">Atıf taraması başlat</button>
    </div>

    <div class="grid sm:grid-cols-3 gap-4 mb-6">
      ${metric('AI görünürlük', insights ? pct(insights.clientScore) : '—', 'Bu markanın AI cevaplarında anılma oranı')}
      ${metric('Rakip ortalaması', insights ? pct(insights.avgCompetitorScore) : '—', 'Rakiplerin ortalama görünürlüğü')}
      ${metric('İçerik örtüşmesi', sim !== null ? `%${sim}` : '—', 'Rakiplerle anlamsal örtüşme (düşük = boşluk)')}
    </div>

    ${insights?.headline ? `<div class="glass rounded-2xl p-5 mb-6"><div class="text-sm font-semibold text-white mb-1">${esc(insights.headline)}</div><div class="text-sm text-gray-400">${esc(insights.recommendation || '')}</div></div>` : ''}

    ${coachingPanel(insights?.coaching)}

    <div class="grid sm:grid-cols-2 gap-4">
      <div class="glass rounded-2xl p-5">
        <div class="text-sm font-semibold text-white mb-3">Rakipler</div>
        ${compRows}
      </div>
      <div class="glass rounded-2xl p-5">
        <div class="text-sm font-semibold text-white mb-3">Sinyaller</div>
        <div class="space-y-2 text-sm">
          <div class="flex justify-between"><span class="text-gray-400">Google puanı</span><span class="text-amber-300">${typeof tenant.googleRating === 'number' ? `${tenant.googleRating} ⭐ (${tenant.googleReviewCount || 0})` : '—'}</span></div>
          <div class="flex justify-between"><span class="text-gray-400">Duygu skoru</span><span class="text-gray-200">${senti}</span></div>
          <div class="flex justify-between"><span class="text-gray-400">SSS (FAQ) sayısı</span><span class="text-gray-200">${faqCount}</span></div>
          <div class="flex justify-between"><span class="text-gray-400">Bağlı profiller (sameAs)</span><span class="text-gray-200">${sameAs.length}</span></div>
          <div class="flex justify-between"><span class="text-gray-400">Üretilen varlıklar</span><span class="text-gray-200">${assets.map((a) => `${esc(a.assetType)} v${a.version}`).join(', ') || '—'}</span></div>
        </div>
        ${sameAs.length ? `<div class="mt-3 flex flex-wrap gap-1.5">${sameAs.map((u) => `<a href="${esc(u)}" target="_blank" class="text-[11px] bg-white/5 rounded px-2 py-0.5 text-cyan-300 hover:bg-white/10 truncate max-w-[140px]">${esc(u.replace(/^https?:\/\//, ''))}</a>`).join('')}</div>` : ''}
      </div>
    </div>

    ${injectorSetupPanel(tenant, assets)}`;

  $('#scanBtn').onclick = async (e) => {
    e.target.disabled = true; e.target.textContent = 'Kuyruğa alınıyor…';
    try { await api(`/api/tenants/${id}/scan`, { method: 'POST' }); toast('Atıf taraması kuyruğa alındı. Sonuçlar birkaç dakikada güncellenir.', 'ok'); }
    catch (err) { toast(err.message, 'error'); }
    e.target.disabled = false; e.target.textContent = 'Atıf taraması başlat'; refreshCredits();
  };
  wireInjectorSetup(tenant);
}

function metric(label, value, hint) {
  return `<div class="glass rounded-2xl p-5">
    <div class="text-xs text-gray-500">${esc(label)}</div>
    <div class="text-2xl font-bold text-white mt-1">${value}</div>
    <div class="text-[11px] text-gray-600 mt-1">${esc(hint)}</div>
  </div>`;
}

function severityMeta(severity) {
  if (severity === 'critical') return { label: 'Kritik', cls: 'text-red-300 bg-red-500/10 border-red-400/20' };
  if (severity === 'warning') return { label: 'Uyarı', cls: 'text-amber-300 bg-amber-500/10 border-amber-400/20' };
  return { label: 'Bilgi', cls: 'text-cyan-300 bg-cyan-500/10 border-cyan-400/20' };
}

function priorityMeta(priority) {
  if (priority === 'high') return { label: 'Yüksek', cls: 'text-red-300 bg-red-500/10 border-red-400/20' };
  if (priority === 'medium') return { label: 'Orta', cls: 'text-amber-300 bg-amber-500/10 border-amber-400/20' };
  return { label: 'Düşük', cls: 'text-emerald-300 bg-emerald-500/10 border-emerald-400/20' };
}

function effortLabel(effort) {
  return effort === 'high' ? 'yüksek efor' : effort === 'low' ? 'düşük efor' : 'orta efor';
}

function coachingPanel(coaching) {
  if (!coaching) return '';

  const reasons = coaching.diagnosis?.reasons || [];
  const actions = coaching.actions || [];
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
            <span class="text-gray-300 truncate">${esc(item.query)}</span>
            <span class="text-red-300 shrink-0">%${Math.round(item.score || 0)}</span>
          </div>`).join('')}
        </div>
      </div>`
    : '';

  const actionCards = actions.map((action, index) => {
    const meta = priorityMeta(action.priority);
    const queries = (action.targetQueries || []).slice(0, 3);
    const sections = (action.suggestedSections || []).slice(0, 4);
    return `<div class="rounded-xl border border-white/5 bg-white/5 p-4">
      <div class="flex items-start justify-between gap-3">
        <div>
          <div class="text-[11px] text-gray-500">Aksiyon ${index + 1} · ${esc(effortLabel(action.effort))}</div>
          <div class="text-sm font-semibold text-white mt-0.5">${esc(action.title)}</div>
        </div>
        <span class="shrink-0 text-[10px] rounded border px-2 py-0.5 ${meta.cls}">${meta.label}</span>
      </div>
      <div class="text-xs text-gray-400 mt-2">${esc(action.why || '')}</div>
      <div class="text-xs text-gray-300 mt-2">${esc(action.how || '')}</div>
      ${queries.length ? `<div class="mt-3 flex flex-wrap gap-1.5">${queries.map((q) => `<span class="text-[11px] rounded bg-cyan-500/10 text-cyan-300 px-2 py-0.5">${esc(q)}</span>`).join('')}</div>` : ''}
      ${sections.length ? `<div class="mt-3 grid sm:grid-cols-2 gap-1.5">${sections.map((s) => `<div class="text-[11px] rounded bg-black/25 border border-white/5 px-2 py-1 text-gray-400">${esc(s)}</div>`).join('')}</div>` : ''}
      <div class="text-[11px] text-emerald-300 mt-3">${esc(action.expectedImpact || '')}</div>
    </div>`;
  }).join('') || '<div class="text-sm text-gray-500">Şimdilik aksiyon önerisi yok.</div>';

  return `<section class="grid lg:grid-cols-[0.95fr_1.05fr] gap-4 mb-6">
    <div class="glass rounded-2xl p-5">
      <div class="flex items-start justify-between gap-3 mb-3">
        <div>
          <div class="text-sm font-semibold text-white">${esc(coaching.diagnosis?.title || 'Neden alıntılanmadınız?')}</div>
          <div class="text-xs text-gray-500 mt-1">${esc(coaching.diagnosis?.summary || '')}</div>
        </div>
        <span class="text-[11px] rounded bg-white/5 px-2 py-1 text-gray-400 whitespace-nowrap">${esc(confidenceText)}</span>
      </div>
      <div class="space-y-2">${reasonCards}</div>
      ${failingRows}
    </div>
    <div class="glass rounded-2xl p-5">
      <div class="text-sm font-semibold text-white mb-3">Somut içerik aksiyonları</div>
      <div class="space-y-3">${actionCards}</div>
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
  const badge = assetBadge(assets);
  return `
    <section class="glass rounded-2xl p-5 mt-6" id="injectorSetup">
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

function installPanel(tab, tenant, latestRawKey) {
  const apiBase = location.origin;
  const snippet = installSnippet(tab, tenant, latestRawKey);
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

  return `
    <div class="bg-black/25 border border-white/5 rounded-xl p-4">
      <div class="flex items-center justify-between gap-3 mb-3">
        <div class="text-sm font-semibold text-white">${esc(tabTitles[tab])}</div>
        <button type="button" class="btn text-[11px] text-cyan-300 hover:text-cyan-200" data-copy-value="${esc(snippet)}">Tümünü kopyala</button>
      </div>
      <div class="mb-3">${rows}</div>
      <pre class="text-xs leading-5 whitespace-pre-wrap break-words bg-black/30 rounded-lg p-3 text-gray-300 border border-white/5">${esc(snippet)}</pre>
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
}

function wireInjectorSetup(tenant) {
  let activeTab = 'wordpress';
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
  const h = location.hash || '';
  if (!store.token) { renderAuth('login'); return; }
  const m = h.match(/^#\/tenant\/(.+)$/);
  if (m) return renderTenant(m[1]);
  if (h.startsWith('#/login')) { location.hash = '#/dashboard'; return; }
  return renderDashboard();
}

$('#logoutBtn').onclick = () => { store.clear(); location.hash = '#/login'; renderAuth('login'); };
applyTheme(themeStore.value);
bindThemeControls();
window.addEventListener('hashchange', route);
route();
