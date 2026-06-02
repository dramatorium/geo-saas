/* GEO SaaS — Panel (no-build, vanilla ES module). Mevcut JSON API'ye JWT ile konuşur. */

// ───────────────────────── Durum & depolama ─────────────────────────
const TOKEN_KEY = 'geo_token';
const ROLE_KEY = 'geo_role';
const store = {
  get token() { return localStorage.getItem(TOKEN_KEY); },
  set token(v) { v ? localStorage.setItem(TOKEN_KEY, v) : localStorage.removeItem(TOKEN_KEY); },
  get role() { return localStorage.getItem(ROLE_KEY); },
  set role(v) { v ? localStorage.setItem(ROLE_KEY, v) : localStorage.removeItem(ROLE_KEY); },
  clear() { localStorage.removeItem(TOKEN_KEY); localStorage.removeItem(ROLE_KEY); },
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
function toast(msg, kind = 'info') {
  const t = $('#toast');
  t.innerHTML = esc(msg);
  t.className = `fixed top-4 right-4 z-50 glass rounded-lg px-4 py-3 text-sm max-w-sm ${kind === 'error' ? 'text-red-300' : kind === 'ok' ? 'text-emerald-300' : 'text-gray-200'}`;
  t.classList.remove('hidden');
  clearTimeout(toast._t);
  toast._t = setTimeout(() => t.classList.add('hidden'), 4000);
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
      pollTenants();
    } catch (err) { toast(err.message, 'error'); }
    btn.disabled = false; refreshCredits();
  };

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

// Onboarding asenkron: yeni tenant görünene kadar birkaç kez yokla.
function pollTenants() {
  let n = 0;
  const tick = async () => {
    n += 1;
    await loadTenants();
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
    </div>`;

  $('#scanBtn').onclick = async (e) => {
    e.target.disabled = true; e.target.textContent = 'Kuyruğa alınıyor…';
    try { await api(`/api/tenants/${id}/scan`, { method: 'POST' }); toast('Atıf taraması kuyruğa alındı. Sonuçlar birkaç dakikada güncellenir.', 'ok'); }
    catch (err) { toast(err.message, 'error'); }
    e.target.disabled = false; e.target.textContent = 'Atıf taraması başlat'; refreshCredits();
  };
}

function metric(label, value, hint) {
  return `<div class="glass rounded-2xl p-5">
    <div class="text-xs text-gray-500">${esc(label)}</div>
    <div class="text-2xl font-bold text-white mt-1">${value}</div>
    <div class="text-[11px] text-gray-600 mt-1">${esc(hint)}</div>
  </div>`;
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
window.addEventListener('hashchange', route);
route();
