/* GEO SaaS landing — gövde script'leri (CSP script-src 'self' için harici, defer ile yüklenir).
   index.html'den birebir taşındı: tema toggle + reveal · CRT token-yağmuru · /api/audit tarama · preloader. */

// Tema toggle (monokrom invert) + scroll-reveal.
(() => {
  const root = document.documentElement, btn = document.getElementById('theme-toggle');
  const paint = () => { if (btn) btn.textContent = root.dataset.theme === 'dark' ? '☀ AÇIK' : '☾ KOYU'; };
  paint();
  if (btn) btn.addEventListener('click', () => { root.dataset.theme = root.dataset.theme === 'dark' ? 'light' : 'dark'; try { localStorage.setItem('geo_proto_theme', root.dataset.theme); } catch {} paint(); if (window.__rebuildRain) window.__rebuildRain(); });
  const reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (reduce || !('IntersectionObserver' in window)) { document.querySelectorAll('.reveal').forEach((e) => e.classList.add('in')); return; }
  const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } }), { threshold: 0.1, rootMargin: '0px 0px -40px 0px' });
  document.querySelectorAll('.reveal').forEach((e) => io.observe(e));
})();

// Oturum açıkken (panel token'ı varsa) landing nav'ı hesaba duyarlı yap:
// "Giriş" -> "Profil" (/profil), "Hesap aç" -> "Panelim" (/dashboard). Süresi dolmuş token = çıkış sayılır.
(() => {
  let loggedIn = false;
  try {
    const t = localStorage.getItem('geo_token');
    const part = t && t.split('.')[1];
    const payload = part ? JSON.parse(atob(part.replace(/-/g, '+').replace(/_/g, '/'))) : null;
    loggedIn = !!payload && (!payload.exp || payload.exp * 1000 > Date.now());
  } catch { loggedIn = false; }
  if (!loggedIn) return;
  document.querySelectorAll('a[href="/login"]').forEach((a) => { a.setAttribute('href', '/profil'); a.textContent = 'Profil'; });
  document.querySelectorAll('a[href="/register"]').forEach((a) => { a.setAttribute('href', '/dashboard'); a.textContent = 'Panelim'; });
  // Profil'in yanına "Çıkış": panel çıkışını aynalar (logout ucu + token temizliği), sonra landing'i yeniler.
  const profilLink = document.querySelector('.anav-right a[href="/profil"]');
  if (profilLink && !document.getElementById('landing-logout')) {
    const out = document.createElement('a');
    out.id = 'landing-logout';
    out.href = '#';
    out.textContent = 'Çıkış';
    out.addEventListener('click', async (e) => {
      e.preventDefault();
      out.textContent = '…';
      const token = localStorage.getItem('geo_token');
      const refreshToken = localStorage.getItem('geo_refresh');
      try {
        await fetch('/api/auth/logout', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
          body: JSON.stringify({ refreshToken }),
        });
      } catch { /* sunucu çağrısı başarısızsa da istemciyi çıkar */ }
      try { localStorage.removeItem('geo_token'); localStorage.removeItem('geo_role'); localStorage.removeItem('geo_refresh'); } catch {}
      window.location.reload();
    });
    profilLink.insertAdjacentElement('afterend', out);
  }
})();

// CRT token-yağmuru (monokrom, pencere içi, tema-duyarlı)
(() => {
  const canvas = document.getElementById('rain'); if (!canvas) return;
  const ctx = canvas.getContext('2d');
  const reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const ENGINES = ['ChatGPT','Gemini','Perplexity','Copilot','Claude','Grok','AI Overviews'];
  const TECH = ['@type','JSON-LD','FAQPage','sameAs','llms.txt','schema.org'];
  const QUERIES = ['"en iyi ... firması"','"tavsiye eder misin?"','"güvenilir mi?"'];
  const CHARS = 'abcçdefgğhıijklmnoöprsştuüvyz0123456789{}<>/;:.,"#@'.split('');
  let tokens = [], w = 0, h = 0, dpr = 1, cx = 0, cy = 0;
  const SWIRL = 0.18, R0 = 200, R_MIN = 26, BARREL = 0.14;
  const MO = 1; // her platformda TAM hız (reduce'tan bağımsız; kullanıcı tercihi)
  const rnd = (a, b) => a + Math.random() * (b - a), pick = (a) => a[(Math.random() * a.length) | 0];
  const tokenColor = () => document.documentElement.dataset.theme === 'dark' ? '235,235,235' : '20,20,20';
  function build() {
    dpr = Math.min(window.devicePixelRatio || 1, 2); w = canvas.clientWidth; h = canvas.clientHeight;
    if (!w || !h) { requestAnimationFrame(build); return; } // layout hazır değilse (Windows zamanlama) tekrar dene
    canvas.width = Math.floor(w * dpr); canvas.height = Math.floor(h * dpr); ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    cx = w / 2; cy = h * 0.32; const col = tokenColor();
    let maxR = 0; for (const [px, py] of [[0,0],[w,0],[0,h],[w,h]]) maxR = Math.max(maxR, Math.hypot(px - cx, py - cy));
    const total = Math.min(Math.round((1100 / (w * h)) * Math.PI * maxR * maxR), 1400);
    tokens = [];
    for (let i = 0; i < total; i++) {
      const rho = maxR * Math.sqrt(Math.random()); if (rho < R_MIN) continue;
      const theta = Math.random() * Math.PI * 2, r = Math.random();
      let pool, size, base, flick;
      if (r > 0.96) { pool = ENGINES; size = rnd(10.5, 12.5); base = rnd(0.32, 0.55); flick = rnd(2, 4); }
      else if (r > 0.9) { pool = QUERIES; size = rnd(9, 10.5); base = rnd(0.16, 0.3); flick = rnd(3, 5); }
      else if (r > 0.8) { pool = TECH; size = rnd(9, 11); base = rnd(0.18, 0.32); flick = rnd(2, 4); }
      else { pool = CHARS; size = rnd(9, 11); base = rnd(0.06, 0.18); flick = rnd(0.4, 1.1); }
      tokens.push({ rho, theta, text: pick(pool), col, size: Math.round(size), base, pool, flick, tNext: rnd(0, flick) });
    }
    start();
  }
  function draw(el) { ctx.clearRect(0, 0, w, h); ctx.textBaseline = 'top'; let cf = '';
    for (let i = 0; i < tokens.length; i++) { const t = tokens[i], om = SWIRL / (1 + t.rho / R0), a = t.theta + om * el;
      let x = cx + t.rho * Math.cos(a), y = cy + t.rho * Math.sin(a); const nx = (x-w/2)/(w/2), ny = (y-h/2)/(h/2), bf = 1 + BARREL*(nx*nx+ny*ny);
      x = w/2 + (x-w/2)*bf; y = h/2 + (y-h/2)*bf; if (x < -20 || x > w+20 || y < -20 || y > h+20) continue;
      const f = t.size + "px Inter, sans-serif"; if (f !== cf) { ctx.font = f; cf = f; } ctx.fillStyle = 'rgba('+t.col+','+t.base.toFixed(3)+')'; ctx.fillText(t.text, x, y);
    }
  }
  function cycle(el) { for (let i = 0; i < tokens.length; i++) { const t = tokens[i]; if (el >= t.tNext) { t.text = pick(t.pool); t.tNext = el + t.flick * rnd(0.6, 1.4); } } }
  let raf = 0, last = 0, t0 = 0;
  function loop(ts) { raf = requestAnimationFrame(loop); if (ts - last < 33) return; last = ts; const e = ((ts - t0)/1000) * MO; cycle(e); draw(e); }
  function start() { if (raf) cancelAnimationFrame(raf); raf = 0; t0 = performance.now(); raf = requestAnimationFrame(loop); }
  window.__rebuildRain = build; build();
  let to; window.addEventListener('resize', () => { clearTimeout(to); to = setTimeout(build, 200); });
  document.addEventListener('visibilitychange', () => { if (document.hidden) { if (raf) { cancelAnimationFrame(raf); raf = 0; } } else if (!raf) { t0 = performance.now() - (last||0); raf = requestAnimationFrame(loop); } });
})();

// Tarama (/api/audit)
const els = { form: document.getElementById('scan-form'), url: document.getElementById('websiteUrl'), btn: document.getElementById('scan-btn'), status: document.getElementById('status'), result: document.getElementById('result'), ring: document.getElementById('score-ring'), scoreValue: document.getElementById('score-value'), scoreGrade: document.getElementById('score-grade'), auditMeta: document.getElementById('audit-meta'), shareLink: document.getElementById('share-link') };
const RING = 2 * Math.PI * 64;
function setStatus(msg) { els.status.textContent = msg; els.status.classList.remove('hidden'); }
function normalizeUrl(v) { const s = (v||'').trim(); if (!s) return ''; return /^https?:\/\//i.test(s) ? s : 'https://' + s; }
function deriveName(u) { try { const h = new URL(u).hostname.replace(/^www\./, ''); const b = h.split('.')[0]||h; return b ? b.charAt(0).toUpperCase()+b.slice(1) : 'Site'; } catch { return 'Site'; } }
function setKpi(k, v) { const n = document.querySelector('.kpi[data-kpi="'+k+'"]'); if (!n) return; const x = Number(v)||0; n.querySelector('.kpi-val').textContent = x.toFixed(1); n.querySelector('.kpi-bar').style.width = Math.max(0, Math.min(100, x))+'%'; }
function renderScore(report, fetched) {
  els.result.classList.remove('hidden');
  if (!fetched) { if (els.ring) els.ring.style.strokeDashoffset = String(RING); els.scoreValue.textContent = '—'; els.scoreGrade.textContent = 'Erişilemedi'; setKpi('schema',0); setKpi('scan',0); setKpi('fluff',0); return; }
  const sc = Number(report.globalScore)||0; if (els.ring) els.ring.style.strokeDashoffset = String(RING*(1 - sc/100));
  const tg = Math.round(sc); let cur = 0; const st = Math.max(1, Math.round(tg/30)); const t = setInterval(() => { cur = Math.min(tg, cur+st); els.scoreValue.textContent = cur; if (cur >= tg) clearInterval(t); }, 22);
  els.scoreGrade.textContent = 'Not ' + report.grade; setKpi('schema', report.kpis.jsonLdSchemaDepth); setKpi('scan', report.kpis.llmScannabilityIndex); setKpi('fluff', report.kpis.semanticFluffDensity);
}
function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[c])); }
function renderSeo(seo) {
  const block = document.getElementById('seo-block'); if (!block) return;
  if (!seo || !Array.isArray(seo.checks) || !seo.checks.length) { block.classList.add('hidden'); return; }
  const icon = { good:'✓', warning:'!', critical:'✕', info:'·' };
  document.getElementById('seo-score').textContent = 'SEO ' + Math.round(Number(seo.score)||0) + '/100';
  document.getElementById('seo-checks').innerHTML = seo.checks.map((c) => {
    const fix = (c.status==='warning'||c.status==='critical') && c.fix ? '<div class="label pl-5" style="color:var(--sub);text-transform:none;letter-spacing:0;">→ '+esc(c.fix)+'</div>' : '';
    return '<div class="text-[14px]"><div class="flex items-start gap-2"><span class="font-bold w-3">'+(icon[c.status]||'·')+'</span><span>'+esc(c.label)+'</span><span class="ml-auto label" style="color:var(--sub);">'+esc(c.detail||'')+'</span></div>'+fix+'</div>';
  }).join('');
  block.classList.remove('hidden');
}
async function runScan() {
  if (location.protocol === 'file:') { setStatus('Bu bir görünüm prototipidir — gerçek tarama sunucuda çalışır.'); return; }
  const url = normalizeUrl(els.url.value); if (!url) { setStatus('Lütfen site adresini gir.'); return; }
  els.btn.disabled = true; const label = els.btn.textContent; els.btn.innerHTML = '<span class="inline-block spin">◠</span> TARANIYOR'; setStatus('Sayfan çekiliyor ve puanlanıyor…');
  try {
    const res = await fetch('/api/audit', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ websiteUrl: url, companyName: deriveName(url), industryKeywords: [], share: true }) });
    const data = await res.json(); if (!res.ok || data.error) throw new Error(data.message || 'İstek başarısız ('+res.status+')');
    renderScore(data.report, data.fetched); renderSeo(data.seo);
    els.auditMeta.textContent = data.report.url + ' • ' + (data.fetched ? 'Canlı sayfa analiz edildi.' : (data.note || 'Sayfa çekilemedi.'));
    els.shareLink.innerHTML = '';
    if (data.shared && data.shared.url) { const a = document.createElement('a'); a.href = data.shared.url; a.target='_blank'; a.rel='noopener'; a.style.textDecoration='underline'; a.textContent='Paylaşılabilir rapor →'; els.shareLink.appendChild(a); els.shareLink.classList.remove('hidden'); }
    setStatus(data.fetched ? 'Tamam — skor '+data.report.globalScore+'/100.' : 'Canlı sayfaya erişilemedi.');
    document.getElementById('result').scrollIntoView({ behavior:'smooth', block:'start' });
  } catch (err) { setStatus(err.message); } finally { els.btn.disabled = false; els.btn.textContent = label; }
}
if (els.form) els.form.addEventListener('submit', (e) => { e.preventDefault(); runScan(); });

// Loading ekranı kapanışı
(() => {
  const pl = document.getElementById('preloader'); if (!pl) return;
  const reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const minMs = reduce ? 0 : 850; const start = performance.now(); let done = false;
  const hide = () => { if (done) return; done = true; const wait = Math.max(0, minMs - (performance.now() - start)); setTimeout(() => { pl.classList.add('done'); setTimeout(() => pl.remove(), 600); }, wait); };
  window.addEventListener('load', hide); setTimeout(hide, 2500);
})();

// ════ FİYAT toggle (aylık/yıllık) — landing.js SONUNA ekle. CSP-güvenli, addEventListener. ════
// Mevcut tema/reveal/CRT/scan IIFE'lerinin HİÇBİRİNE dokunmaz; yalnız #gv2ld-billing-seg'i bağlar.
(() => {
  const seg = document.getElementById('gv2ld-billing-seg');
  if (!seg) return;
  const saveNote = document.getElementById('gv2ld-save-note');
  const amts = [document.getElementById('gv2ld-amt-pro'), document.getElementById('gv2ld-amt-agency')].filter(Boolean);
  const pers = [document.getElementById('gv2ld-per-pro'), document.getElementById('gv2ld-per-agency')].filter(Boolean);
  const apply = (cycle) => {
    seg.querySelectorAll('button').forEach((b) => {
      const on = b.dataset.cycle === cycle;
      b.classList.toggle('gv2ld-on', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    amts.forEach((el) => { const v = cycle === 'annual' ? el.dataset.annual : el.dataset.monthly; if (v) el.textContent = v; });
    pers.forEach((el) => { el.textContent = cycle === 'annual' ? '/ ay · yıllık' : '/ ay'; });
    if (saveNote) saveNote.hidden = cycle !== 'annual';
  };
  seg.addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-cycle]');
    if (!btn) return;
    apply(btn.dataset.cycle);
  });
})();
