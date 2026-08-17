/* ═══════════ PANEL KAYNAĞI · PARÇA 3/9 · SİTE EKRANI ═══════════
   Tek site ekranı ve panelleri: pilot, sorgu yöneticisi, SoV, teknik crawl, anomali bandı, boost geçmişi.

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

