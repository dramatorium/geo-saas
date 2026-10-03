/* ═══════════ PANEL KAYNAĞI · PARÇA 7/9 · AYARLAR ve ADMIN ═══════════
   Kurulum/2FA ayarları ve admin ekranı: istatistik, sağlık, workspace, kullanıcı, DLQ, denetim kaydı.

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
    kap.innerHTML = '<div class="note2" style="margin-top:0">Bu kanalın dosyaları site iyileştirmesi içeren paketlerde indirilebiliyor; '
      + 'bu pakette edge anahtarı üretilemediği için dosyalar çalışmaz. '
      + '<span class="seeall" data-screen="billing">Paketleri gör →</span></div>';
    return;
  }
  kap.innerHTML = '<div class="tiny" style="color:var(--sub);margin-bottom:8px">Yayınlanacak dosyalar</div>'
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
    wpNot.textContent = 'Site iyileştirmesi bu pakette yok; indirme sunucu tarafında reddedilir. İyileştirme içeren bir pakete geçince açılır.';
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
    stBadge.innerHTML = '<span class="pt"'+(canli?' style="background:var(--accent-bright)"':'')+'></span>Bağlantı: '+esc(d.etiket);
  }
  // bağlantı + edge anahtarı kartı (idempotent → en üste)
  const body = screen.querySelector('.screen-body');
  if (body && !screen.querySelector('#setupConnCard')){
    const card = document.createElement('div');
    card.className = 'card';
    card.id = 'setupConnCard';
    card.innerHTML = '<div class="card-h"><div><div class="t">Bağlantı Bilgileri</div><div class="s">Eklentinin panelle konuşabilmesi için gerekli değerler</div></div></div>'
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
      if (!c.querySelector('.setup-vnote')) c.insertAdjacentHTML('beforeend','<div class="note2 setup-vnote" style="margin-top:0">Site bağlantısı kurulunca JSON-LD/llms.txt canlı doğrulaması ve yapay zekâ ziyaret kayıtları burada görünür. Güncel ölçüm: Genel Bakış.</div>');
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
    ? '<div class="note2" style="margin-top:12px">Edge anahtarı üretmek site iyileştirmesi içeren paketlerde açık; bu pakette sunucu reddediyor. '
      + '<span class="seeall" data-screen="billing">Paketleri gör →</span></div>'
    : '<form id="setupKeyForm" style="display:flex;gap:8px;margin-top:12px;flex-wrap:wrap;align-items:flex-start">'
      /* ⚠️ Alan bir `.fld` kabına sarıldı: doğrulama hatası (`<p class="fhata">`)
         eskiden doğrudan flex satırına giriyor ve input ile düğmenin ARASINA
         sıkışıyordu (`alanHatasiGoster` kap bulamayınca `parentElement`e
         düşüyor). Şimdi hata kendi kabında, inputun altında. */
      + '<div class="fld" style="flex:1;min-width:180px"><label for="edgeKeyLabel" style="display:block;font-size:12.5px;font-weight:600;margin-bottom:6px">Anahtar etiketi</label>'
      + '<input class="input" id="edgeKeyLabel" name="label" maxlength="120" required placeholder="örn. WP canlı"></div>'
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
  if (!btn) return;
  /* ⚠️⚠️ `dataset.wired` KAPISI KALDIRILDI (08-17 hata düzeltmesi). Kapı, düğme
     METNİNİ ve `onclick`i de kilitliyordu: ilk bağlamadan sonra ikisi de bir
     daha güncellenmiyordu.
     Ölçüldü: 2FA açıkken kapatınca rozet "Kapalı" oluyor ama düğme hâlâ
     "2FA'yı devre dışı bırak" yazıyor ve hâlâ `/2fa/disable` çağırıyor; sunucu
     açık/kapalı ayrımı yapmadığı için 200 dönüyor ve panel ikinci kez
     "2FA kapatıldı." diyor. Kullanıcı OTURUM BOYUNCA 2FA'yı yeniden AÇAMIYOR.
     Ters yönde de bozuk: 2FA açıldıktan sonra kart tazelenmediği için rozet
     "Kapalı" kalıyor ve aynı düğme `/2fa/setup`tan 400 "2FA zaten etkin"
     alıyor: aynı kartın rozeti "kapalı", hatası "zaten açık" diyor.
     Kaçış yolu yok: panelin tüm bağlantıları `href="#"` + `data-screen`, yani
     `route()` yeniden koşmuyor ve `dataset.wired` sıfırlanmıyor. Tek çare F5.
     ⚠️ Kapı `addEventListener` birikmesini önlemek içindi; burada `onclick`
        ATAMASI zaten eziyor, yani birikme riski yok. Aynı gerekçe `bindBilling`
        için 08-14'te uygulanmıştı, bu karta taşınmamıştı. */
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
      card.insertAdjacentHTML('beforeend', '<div id="twoFaSetup" style="margin-top:14px;border-top:1px solid var(--hair);padding-top:14px"><img src="'+esc(s.qr)+'" alt="2FA QR" style="width:160px;height:160px;border-radius:8px;background:#fff;padding:6px"/><div class="tiny" style="color:var(--sub);margin:8px 0">Authenticator ile QR\'ı tara, sonra 6 haneli kodu gir.</div><div style="display:flex;gap:8px;max-width:320px"><input id="twoFaToken" inputmode="numeric" maxlength="6" placeholder="123456" style="flex:1;background:var(--inset);border:1px solid var(--rule);border-radius:8px;padding:8px 11px;color:var(--ink)"><button class="btn btn-ink" id="twoFaVerify" type="button">Doğrula</button></div></div>');
      const v = card.querySelector('#twoFaVerify');
      v.onclick = async function(){
        const token = (card.querySelector('#twoFaToken').value||'').trim();
        if (token.length < 6){ toast('6 haneli kodu gir.','error'); return; }
        v.disabled = true;
        try {
          const r = await api('/api/auth/2fa/enable', { method:'POST', body:{ token } });
          const codes = (r.backupCodes||[]).map(function(c){ return '<code style="background:var(--inset);padding:2px 7px;border-radius:5px">'+esc(c)+'</code>'; }).join(' ');
          card.querySelector('#twoFaSetup').innerHTML = '<div class="br-warn"><b>2FA açıldı.</b> Yedek kodlarını güvenli sakla (tekrar gösterilmez):<div style="margin-top:8px;display:flex;flex-wrap:wrap;gap:8px">'+codes+'</div></div>';
          /* ⚠️ Kart yeni duruma göre TAZELENİYOR: aksi hâlde rozet "Kapalı"
             kalıyor ve düğme hâlâ "2FA'yı etkinleştir" diyor. */
          bind2fa(card, { totpEnabled: true });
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
        <div><h1>Yönetim</h1><div class="sub">Hesap · kullanıcı · paket · operasyon (ADMIN)</div></div>
      </div>
      <!-- Arama alaninin etiketi YOKTU (ekran okuyucu "duzenleme alani" diyordu).
           Gorsel etiket bu hero satirina sigmiyor; aria-label dogru karsilik.
           UYARI: bu yoruma TERS TIRNAK koyma, sablon dizesi erken kapanir. -->
      <div class="greet-actions"><form id="admSearch" style="display:flex;gap:8px" role="search"><input class="input" id="admSearchInput" name="q" aria-label="Hesap, kullanıcı veya site ara" placeholder="Hesap / kullanıcı / site ara" style="min-width:200px"><button class="btn btn-ink" type="submit">Ara</button></form></div>
    </div></section>
    <div class="screen-body"><div class="vis-layout">
      <aside class="subnav">
        <button class="subnav-item active" data-sub="genel"><span class="sni"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="7" height="9"/><rect x="14" y="3" width="7" height="5"/><rect x="14" y="12" width="7" height="9"/><rect x="3" y="16" width="7" height="5"/></svg></span>Genel</button>
        <button class="subnav-item" data-sub="workspace"><span class="sni"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/></svg></span>Hesap ve Kullanıcı</button>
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
          <div class="card"><div class="card-h"><div><div class="t">Hesaplar</div><div class="s">Plan değişikliği + white-label rapor markası</div></div></div><div id="admWs">${spinner('Yükleniyor…')}</div></div>
          <div class="card"><div class="card-h"><div><div class="t">Kullanıcılar</div><div class="s">Son kayıtlar ve roller · ADMIN askıya alabilir veya silebilir</div></div></div><div id="admUsers"></div></div>
          <div class="card"><div class="card-h"><div><div class="t">Ağ yasakları</div><div class="s">Hesap askıya alınınca o hesabın IP'leri süreli kapanır · süresi dolanlar listede yok</div></div></div><div id="admIps">${spinner('Yükleniyor…')}</div></div>
          <div class="card"><div class="card-h"><div><div class="t">Site listesi</div><div class="s">Son eklenen siteler ve son skor</div></div></div><div id="admTenants"></div></div>
        </div>
        <div class="vis-sub" data-sub="operasyon" hidden>
          <div class="card"><div class="card-h"><div><div class="t">Dead-letter kuyruğu (DLQ)</div><div class="s">Circuit breaker'ın park ettiği işler: replay veya sil</div></div></div><div id="admDlq">${spinner('DLQ yükleniyor…')}</div></div>
          <div class="card"><div class="card-h"><div><div class="t">Hatalı job / tarama işleri</div><div class="s">FAILED ve PAUSED kayıtları</div></div></div><div id="admJobs"></div></div>
          <div class="card"><div class="card-h"><div><div class="t">Ödeme izleme</div><div class="s">FAILED ve PENDING ödemeler</div></div></div><div id="admPayments"></div></div>
          <!-- ⚠️⚠️ FATURASIZ ÖDEMELER (08-18). Fatura kesmek yasal yükümlülük
               ve GİB e-Arşiv Portal yolu SMS imzası istediği için elle
               kesiliyor; bu liste hiçbir tahsilatın faturasız kalmamasını
               sağlıyor. En uzun bekleyen en üstte. -->
          <div class="card"><div class="card-h"><div><div class="t">Faturası kesilmemiş ödemeler</div><div class="s">Faturayı kestikten sonra numarasıyla işaretle · en uzun bekleyen üstte</div></div></div><div id="admFatura">${spinner('Yükleniyor…')}</div></div>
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
  const items = [['Hesap', s.workspaces], ['Kullanıcı', s.users], ['Site', s.tenants], ['Hatalı job', s.failedJobs], ['Ödeme takibi', s.attentionPayments], ['Kullanım', s.listedUsageEvents]];
  /* ⚠️ EŞİK 118 DEĞİL 104 (08-30 ölçümü). Telefonda bu ızgaranın kabı 241 CSS
     px (390 device px / `.okp` zoom 1,2); iki sütun için 2×118+10 = 246px
     gerekiyor, yani BEŞ PİKSEL farkla `auto-fit` tek sütuna düşüyordu ve altı
     kutu 637px yer yiyordu. 104'te iki sütun sığıyor. Masaüstünde davranış
     değişmiyor: `auto-fit` altı öğeden fazla iz üretse de boş izler
     toplanıyor, altı kutu yine tek satırda. */
  return '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(104px,1fr));gap:10px">'
    + items.map(function(it){ return '<div style="border:1px solid var(--hair);border-radius:10px;padding:12px 14px"><div style="color:var(--sub);font-size:12px">'+esc(it[0])+'</div><div style="font-size:23px;font-weight:700;margin-top:2px">'+esc(it[1] ?? 0)+'</div></div>'; }).join('')
    + '</div>';
}
function admHealthHtml(h){
  h = h || {};
  const items = [['Stale rezervasyon (>6sa)', h.staleReservations], ['Süresi dolmuş davet', h.expiredInvites], ['Süresi dolmuş rapor', h.expiredReports], ['Cross-WS duplicate', h.duplicateGroups]];
  /* ⚠️ Kardeş ızgarayla aynı ölçüm ve aynı sebep (bkz. `admStatsHtml`): 128px
     eşiği telefonda tek sütuna düşürüyordu, dört kutu 341px yer yiyordu. */
  return '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(104px,1fr));gap:10px">'
    + items.map(function(it){ const n = it[1] || 0; const warn = n > 0; return '<div style="border-radius:10px;padding:10px 12px;background:'+(warn?'var(--warn-soft)':'var(--inset)')+';color:'+(warn?'var(--warn)':'var(--sub)')+'"><div style="font-size:18px;font-weight:700">'+esc(n)+'</div><div style="font-size:11px">'+esc(it[0])+'</div></div>'; }).join('')
    + '</div><div class="note2" style="margin-top:8px">Hepsi 0 = sağlıklı. Haftalık retention/sweep düşürür; sürekli yüksekse bakım gerekir.</div>';
}
function admTechHtml(ti){
  ti = ti || {};
  const techs = Array.isArray(ti.techniques) ? ti.techniques : [];
  if (!ti.analyzedRuns) return '<div class="note2" style="margin-top:0">Henüz ölçülmüş iyileştirme yok (yayın + 7 gün sonra etki). Yeterli önce/sonra verisi birikince hangi tekniğin görünürlüğü artırdığı burada çıkar.</div>';
  const vb = { helps:['Artırıyor','var(--pos)'], hurts:['Düşürüyor','var(--neg)'], neutral:['Nötr','var(--sub)'], insufficient:['Yetersiz','var(--sub)'] };
  const sign = function(n){ return n > 0 ? '+'+n : ''+n; };
  const top = ti.topTechnique;
  return '<div style="display:flex;flex-wrap:wrap;gap:6px 14px;font-size:12px;margin-bottom:10px"><span style="color:var(--sub)">'+esc(ti.analyzedRuns)+' ölçülmüş iyileştirme</span><span style="color:var(--sub)">Güven: '+esc(ti.confidence || '—')+'</span>'+(top ? '<span style="color:var(--pos)">En etkili: '+esc(top.label)+' ('+esc(sign(top.marginalLift))+' p)</span>' : '')+'</div>'
    + '<div style="overflow-x:auto"><table style="width:100%;font-size:13px;border-collapse:collapse"><thead><tr style="color:var(--sub);font-size:11px;text-align:left"><th style="padding:6px 8px 6px 0">Teknik</th><th style="padding:6px 8px">Etki</th><th style="padding:6px 8px;text-align:right">Ek artış</th><th style="padding:6px 0;text-align:right">Var / Yok</th></tr></thead><tbody>'
    + techs.map(function(t){ const v = vb[t.verdict] || vb.insufficient; const lc = t.marginalLift > 0 ? 'var(--pos)' : t.marginalLift < 0 ? 'var(--neg)' : 'var(--sub)'; return '<tr style="border-top:1px solid var(--hair)"><td style="padding:6px 8px 6px 0">'+esc(t.label)+'</td><td style="padding:6px 8px"><span style="font-size:11px;color:'+v[1]+'">'+v[0]+'</span></td><td style="padding:6px 8px;text-align:right;color:'+lc+'">'+(t.marginalLift == null ? '—' : esc(sign(t.marginalLift))+' p')+'</td><td style="padding:6px 0;text-align:right;color:var(--sub)">'+esc(t.withCount)+' / '+esc(t.withoutCount)+'</td></tr>'; }).join('')
    + '</tbody></table></div>'+(ti.note ? '<div class="note2" style="margin-top:8px">'+esc(ti.note)+'</div>' : '');
}
// TUR-2: Workspace & Kullanıcı sekmesi yardımcıları (yeni tasarım).
function admWsHtml(workspaces){
  workspaces = Array.isArray(workspaces) ? workspaces : [];
  if (!workspaces.length) return '<div class="note2" style="margin-top:0">Hesap yok.</div>';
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
        + '<div style="background:var(--inset);border-radius:6px;padding:5px 8px;font-size:11px;color:var(--sub)">'+esc(c.tenants||0)+' site</div>'
        + '<div style="background:var(--inset);border-radius:6px;padding:5px 8px;font-size:11px;color:var(--sub)">'+esc(c.payments||0)+' ödeme</div></div>'
        /* ⚠️ Üç alanın da etiketi yoktu; yalnız placeholder vardı ve placeholder
           ETİKET DEĞİLDİR (yazmaya başlayınca kayboluyor, ekran okuyucu her
           tarayıcıda okumuyor). Görsel düzen bozulmadan `aria-label` verildi. */
        + '<form data-admin-plan-form data-workspace-id="'+esc(ws.id)+'" style="display:flex;gap:8px;margin-top:12px"><select name="plan" aria-label="Hesap paketi" style="'+inp+'">'+opts+'</select><button class="btn" type="submit" style="'+btn+'">Planı güncelle</button></form>'
        + '<form data-admin-brand-form data-workspace-id="'+esc(ws.id)+'" style="display:grid;gap:8px;margin-top:8px"><div class="tiny" style="color:var(--sub)">White-label rapor markası: paylaşılabilir raporda görünür</div>'
        + '<input name="brandName" aria-label="White-label marka adı" value="'+esc(ws.brandName||'')+'" maxlength="80" placeholder="Marka adı (boş = Okami)" style="'+inp+'">'
        + '<input name="brandLogoUrl" aria-label="White-label logo adresi" value="'+esc(ws.brandLogoUrl||'')+'" maxlength="500" placeholder="Logo URL (https://...)" style="'+inp+'">'
        + '<button class="btn" type="submit" style="'+btn+';justify-self:start;padding:7px 14px">Markayı kaydet</button></form></div>';
    }).join('') + '</div>';
}
function admUsersHtml(users, selfId){
  users = Array.isArray(users) ? users : [];
  if (!users.length) return '<div class="note2" style="margin-top:0">Kullanıcı yok.</div>';
  return '<div style="overflow-x:auto"><table style="width:100%;font-size:13px;border-collapse:collapse"><thead><tr style="color:var(--sub);font-size:11px;text-align:left"><th style="padding:6px 8px 6px 0">Kullanıcı</th><th style="padding:6px 8px">Rol</th><th style="padding:6px 8px">Hesap</th><th style="padding:6px 8px">Doğrulama</th><th style="padding:6px 0;text-align:right">İşlem</th></tr></thead><tbody>'
    + users.map(function(u){
      const roleC = u.role==='ADMIN' ? 'var(--warn)' : 'var(--accent)';
      /* Askı durumu satırın kendisinde: operatör kimin kapalı olduğunu ayrı bir
         ekrana gitmeden görsün. Gerekçe de burada, çünkü aynı metin
         kullanıcıya giriş ekranında gösteriliyor. */
      const askida = Boolean(u.bannedAt);
      const askiRozeti = askida
        ? '<div class="tiny" style="color:var(--neg);margin-top:2px">Askıda'
          + (u.bannedAt ? ' · '+dateTR(u.bannedAt) : '')
          + (u.banReason ? ' · '+esc(u.banReason) : '')
          + '</div>'
        : '';
      const askiBtn = askida
        ? '<button data-user-unban="'+esc(u.id)+'" data-user-email="'+esc(u.email)+'" class="btn" style="font-size:11px;color:var(--pos);border:1px solid var(--rule);background:var(--card)">Askıyı kaldır</button>'
        : '<button data-user-ban="'+esc(u.id)+'" data-user-email="'+esc(u.email)+'" class="btn" style="font-size:11px;color:var(--warn);border:1px solid var(--rule);background:var(--card)">Askıya al</button>';
      /* Askıya alma SİLMEDEN ÖNCE duruyor: geri alınabilir olan önce görünsün,
         operatör kalıcı olanı refleksle seçmesin. */
      const action = u.id===selfId
        ? '<span class="tiny" style="color:var(--sub)">siz</span>'
        : askiBtn + ' <button data-user-delete="'+esc(u.id)+'" data-user-email="'+esc(u.email)+'" class="btn" style="font-size:11px;color:var(--neg);border:1px solid var(--rule);background:var(--card)">Sil</button>';
      return '<tr style="border-top:1px solid var(--hair)"><td style="padding:7px 8px 7px 0"><div style="white-space:nowrap">'+esc(u.email)+'</div><div class="tiny" style="color:var(--sub);font-family:monospace">'+esc(u.id)+'</div>'+askiRozeti+'</td>'
        + '<td style="padding:7px 8px"><span style="font-size:11px;color:'+roleC+'">'+esc(u.role)+'</span></td>'
        + '<td style="padding:7px 8px;color:var(--sub);white-space:nowrap">'+esc((u.workspace&&u.workspace.name)||'—')+'</td>'
        + '<td style="padding:7px 8px;color:var(--sub);white-space:nowrap">'+(u.emailVerifiedAt?dateTR(u.emailVerifiedAt):'Bekliyor')+'</td>'
        + '<td style="padding:7px 0;text-align:right;white-space:nowrap">'+action+'</td></tr>';
    }).join('') + '</tbody></table></div>';
}
/* Ağ yasakları tablosu. Yasak AĞA konuyor, kişiye değil: aynı IP'nin arkasında
   yasağı hak etmemiş biri olabilir (CGNAT, ofis). Bu yüzden kaldırma düğmesi
   listede duruyor ve bitiş tarihi her satırda yazılı. */
function admIpsHtml(ips){
  ips = Array.isArray(ips) ? ips : [];
  if (!ips.length) return '<div class="note2" style="margin-top:0">Geçerli ağ yasağı yok.</div>';
  return '<div style="overflow-x:auto"><table style="width:100%;font-size:13px;border-collapse:collapse"><thead><tr style="color:var(--sub);font-size:11px;text-align:left"><th style="padding:6px 8px 6px 0">IP</th><th style="padding:6px 8px">Bitiş</th><th style="padding:6px 8px">Gerekçe</th><th style="padding:6px 0;text-align:right">İşlem</th></tr></thead><tbody>'
    + ips.map(function(x){
      return '<tr style="border-top:1px solid var(--hair)"><td style="padding:7px 8px 7px 0;font-family:monospace;white-space:nowrap">'+esc(x.ip)+'</td>'
        + '<td style="padding:7px 8px;color:var(--sub);white-space:nowrap">'+(x.expiresAt?dateTR(x.expiresAt):'—')+'</td>'
        + '<td style="padding:7px 8px;color:var(--sub)">'+esc(x.reason||'—')+'</td>'
        + '<td style="padding:7px 0;text-align:right"><button data-ip-unban="'+esc(x.id)+'" data-ip="'+esc(x.ip)+'" class="btn" style="font-size:11px;color:var(--pos);border:1px solid var(--rule);background:var(--card)">Kaldır</button></td></tr>';
    }).join('') + '</tbody></table></div>';
}
function admTenantsHtml(tenants){
  tenants = Array.isArray(tenants) ? tenants : [];
  if (!tenants.length) return '<div class="note2" style="margin-top:0">Site yok.</div>';
  return '<div style="overflow-x:auto"><table style="width:100%;font-size:13px;border-collapse:collapse"><thead><tr style="color:var(--sub);font-size:11px;text-align:left"><th style="padding:6px 8px 6px 0">Site</th><th style="padding:6px 8px">Hesap</th><th style="padding:6px 8px">Sektör</th><th style="padding:6px 8px">Skor</th><th style="padding:6px 0">Durum</th></tr></thead><tbody>'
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
  return '<div class="card"><div class="card-h"><div><div class="t">⚠️ Aynı site birden fazla hesapta</div><div class="s">Aynı site birden fazla hesaba eklenmiş; ölçümler bölünür</div></div></div><div style="display:flex;flex-direction:column;gap:8px">'
    + groups.map(function(g){
      return '<div style="border:1px solid var(--warn);border-radius:10px;padding:10px 12px;background:var(--warn-soft)"><div style="display:flex;justify-content:space-between;gap:10px"><div style="font-weight:600;color:var(--warn)">'+esc(g.host)+'</div><div class="tiny" style="color:var(--warn);flex-shrink:0">'+esc(g.count)+' site · '+esc(g.workspaceCount)+' hesap</div></div><div style="margin-top:6px;display:flex;flex-direction:column;gap:3px">'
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
  screen.querySelectorAll('[data-user-ban]').forEach(function(b){
    b.onclick = async function(){ const email = b.dataset.userEmail || b.dataset.userBan;
      /* Gerekçe kullanıcıya GÖSTERİLİYOR (giriş ekranında), operatör bunu bilerek
         yazsın diye metinde de söyleniyor. Boş bırakılabilir. */
      const sebep = prompt('"'+email+'" hesabı askıya alınacak.\nHesabın son kullandığı IP\'ler de 7 gün kapatılacak (paylaşımlı olanlar atlanır).\n\nGerekçe (kullanıcıya gösterilir, boş bırakılabilir):', '');
      if (sebep === null) return;
      b.disabled = true;
      try {
        const r = await api('/api/admin/users/'+b.dataset.userBan+'/ban', { method:'POST', body:{ reason: sebep } });
        /* ⚠️ IP sonucu AYRICA söyleniyor: "hesap askıya alındı" demek, operatöre
           ağın da kapandığını düşündürüyor. Atlananlar (paylaşımlı IP) sessiz
           kalırsa yasak yapıldı sanılır. */
        const y = (r && r.ipBan) || { yasaklanan: [], atlanan: [] };
        const n = (y.yasaklanan||[]).length, a = (y.atlanan||[]).length;
        toast('Hesap askıya alındı.'+(n? ' '+n+' IP kapatıldı.':' IP kapatılmadı.')+(a? ' '+a+' IP atlandı (paylaşımlı).':''), 'ok');
        loadAdminOverview(root, q);
      }
      catch(err){ toast(err.message,'error'); b.disabled = false; } };
  });
  screen.querySelectorAll('[data-user-unban]').forEach(function(b){
    b.onclick = async function(){ const email = b.dataset.userEmail || b.dataset.userUnban;
      if (!confirm('"'+email+'" hesabının askısı kaldırılacak.\n\nKullanıcı yeniden giriş yapabilecek (eski oturumları geri gelmez).\n\nDevam?')) return;
      b.disabled = true;
      try { await api('/api/admin/users/'+b.dataset.userUnban+'/unban', { method:'POST' }); toast('Askı kaldırıldı.','ok'); loadAdminOverview(root, q); }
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
/* ——— FATURASI KESİLMEMİŞ ÖDEMELER (08-18) ———
   ⚠️⚠️ NEDEN VAR. Fatura kesmek yasal yükümlülük ve GİB e-Arşiv Portal yolu
      SMS imzası istediği için elle kesiliyor. Bu liste hiçbir tahsilatın
      faturasız kalmamasını sağlıyor; operatör faturayı kestikten sonra
      numarasıyla işaretliyor.
   ⚠️⚠️ BELGE TÜRÜ SEÇTİRİLİYOR, VARSAYILMIYOR. Sunucu şirket müşterilerde türü
      `BELIRSIZ` bırakıyor (10 haneli VKN o şirketin e-Fatura sistemine kayıtlı
      olduğunu söylemiyor). Burada bir varsayılan seçseydik, "önerilen" tür
      farkında olmadan onaylanır ve yanlış belge kesilirdi; yanlış tür geçerli
      belge üretmez. Belirsizde seçim BOŞ başlıyor ve operatör bilinçli olarak
      seçmek zorunda. */
function admFaturaHtml(list){
  list = Array.isArray(list) ? list : [];
  if (!list.length) return '<div class="note2" style="margin-top:0">Faturası bekleyen ödeme yok.</div>';

  return '<div style="display:flex;flex-direction:column;gap:10px">'+list.map(function(f){
    const m = f.musteri || {};
    const kimlik = String(m.identityNumber||'');
    const kimlikEtiket = kimlik.length === 11 ? 'TCKN' : kimlik.length === 10 ? 'VKN' : 'Kimlik';
    /* Uzun bekleyen faturayı görünür kıl: gecikme arttıkça uyarı rengi. */
    const gun = Number(f.bekleyenGun);
    const gunRenk = gun >= 14 ? 'var(--neg)' : gun >= 7 ? 'var(--warn)' : 'var(--sub)';
    const secili = function(deger){ return f.belgeTuru === deger ? ' selected' : ''; };

    return '<div style="border:1px solid var(--hair);border-radius:10px;padding:11px 13px">'
      + '<div style="display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap">'
      +   '<div style="min-width:0"><div style="font-size:13px;font-weight:600">'+esc(m.contactName||'—')+'</div>'
      +   '<div class="tiny" style="color:var(--sub)">'+esc(kimlikEtiket)+' '+esc(kimlik||'—')+' · '+esc(m.city||'')+'</div></div>'
      +   '<div style="text-align:right;flex-shrink:0"><div style="font-weight:600">'+tryPrice(f.tutar, f.paraBirimi||'TRY')+'</div>'
      +   '<div class="tiny" style="color:'+gunRenk+'">'+esc(dateTR(f.odemeTarihi))+(Number.isFinite(gun)?' · '+gun+' gün':'')+'</div></div>'
      + '</div>'
      + '<div class="tiny" style="color:var(--sub);margin-top:4px">'+esc(m.address||'')+'</div>'
      + '<div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-top:9px">'
      +   '<select data-fatura-tur="'+esc(f.faturaId)+'" aria-label="Belge türü" style="background:var(--inset);border:1px solid var(--rule);border-radius:8px;padding:7px 9px;font-size:12px;color:var(--ink)">'
      +     '<option value="">Belge türü seç…</option>'
      +     '<option value="E_ARSIV"'+secili('E_ARSIV')+'>e-Arşiv</option>'
      +     '<option value="E_FATURA"'+secili('E_FATURA')+'>e-Fatura</option>'
      +   '</select>'
      /* ⚠️ `class="input"` — elle yazılmış stil değil (08-29). Satır içi
         `font-size:12px` ekranda 14,4px çiziyordu (`.okp` zoom:1,2) ve iOS
         sınırı 16; satır içi stil `@media (pointer:coarse)` kuralıyla
         ezilemediği için alan korumanın DIŞINDA kalıyordu. */
      +   '<input class="input" data-fatura-no="'+esc(f.faturaId)+'" placeholder="Fatura numarası" aria-label="Fatura numarası" style="min-width:190px">'
      +   '<button class="btn btn-ink" data-fatura-kesildi="'+esc(f.faturaId)+'" style="padding:7px 12px;font-size:12px">Kesildi</button>'
      +   '<button class="btn btn-ghost-d" data-fatura-basarisiz="'+esc(f.faturaId)+'" style="padding:7px 12px;font-size:12px">Kesilemedi</button>'
      + '</div></div>';
  }).join('')+'</div>';
}

async function loadAdminFaturalar(root){
  const host = root.querySelector('#admFatura'); if (!host) return;
  try {
    const data = await api('/api/admin/invoices/pending');
    const liste = data.invoices || [];
    host.innerHTML = '<div class="tiny" style="color:var(--sub);margin-bottom:8px">'+esc(String(liste.length))+' ödeme faturasını bekliyor</div>'+admFaturaHtml(liste);

    host.querySelectorAll('[data-fatura-kesildi]').forEach(function(b){
      b.onclick = async function(){
        const id = b.dataset.faturaKesildi;
        const tur = host.querySelector('[data-fatura-tur="'+id+'"]');
        const no = host.querySelector('[data-fatura-no="'+id+'"]');
        /* ⚠️ İstemci tarafı kontrol YALNIZ kullanıcıyı gereksiz istekten
           korumak için; asıl kural sunucuda (`faturaKesildi` ikisini de
           zorunlu tutuyor). */
        if (!tur || !tur.value) { toast('Belge türünü seç.', 'error'); return; }
        if (!no || !no.value.trim()) { toast('Fatura numarasını gir.', 'error'); return; }
        b.disabled = true;
        try {
          await api('/api/admin/invoices/'+encodeURIComponent(id)+'/issued', {
            method: 'POST', body: { invoiceNumber: no.value.trim(), belgeTuru: tur.value },
          });
          toast('Fatura kesildi olarak işaretlendi.', 'ok');
          loadAdminFaturalar(root);
        } catch(err){ toast(err.message, 'error'); b.disabled = false; }
      };
    });

    host.querySelectorAll('[data-fatura-basarisiz]').forEach(function(b){
      b.onclick = async function(){
        const sebep = prompt('Fatura neden kesilemedi?');
        if (!sebep) return;
        b.disabled = true;
        try {
          await api('/api/admin/invoices/'+encodeURIComponent(b.dataset.faturaBasarisiz)+'/failed', {
            method: 'POST', body: { hataMesaji: sebep },
          });
          toast('Kesilemedi olarak işaretlendi.', 'info');
          loadAdminFaturalar(root);
        } catch(err){ toast(err.message, 'error'); b.disabled = false; }
      };
    });
  } catch(err){
    host.innerHTML = '<div class="note2" style="margin-top:0;color:var(--warn)">Fatura listesi yüklenemedi: '+esc(err.message)+'</div>';
  }
}

/* Ağ yasakları: ayrı uç, tembel. Kart yüklenemezse SESSİZ KALMIYOR, çünkü boş
   bir liste "yasak yok" anlamına geliyor ve operatör yanlış karar verir. */
async function loadAdminIps(root){
  const host = root.querySelector('#admIps'); if (!host) return;
  try {
    const data = await api('/api/admin/banned-ips');
    host.innerHTML = admIpsHtml(data.ips);
  } catch(err){
    host.innerHTML = '<div class="note2" style="margin-top:0;color:var(--warn)">Ağ yasakları okunamadı: '+esc(err.message||'')+'</div>';
    return;
  }
  host.querySelectorAll('[data-ip-unban]').forEach(function(b){
    b.onclick = async function(){
      if (!confirm('"'+(b.dataset.ip||'')+'" adresindeki ağ yasağı kaldırılacak.\n\nDevam?')) return;
      b.disabled = true;
      try { await api('/api/admin/banned-ips/'+b.dataset.ipUnban, { method:'DELETE' }); toast('Ağ yasağı kaldırıldı.','ok'); loadAdminIps(root); }
      catch(e){ toast(e.message,'error'); b.disabled = false; } };
  });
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
  catch(err){
    if (stHost) stHost.innerHTML = '<div class="note2" style="margin-top:0;color:var(--warn)">'+esc(err.message || 'Yüklenemedi')+'</div>';
    /* ⚠️⚠️ GENEL BAKIŞ UCU PATLASA DA BAĞIMSIZ UÇLAR KOŞUYOR (2026-09-09).
       Önce burada düz `return` vardı ve /api/admin/overview 500 dönünce
       DLQ, denetim kaydı, fatura ve ağ yasakları kartlarının dördü de KALICI
       "Yükleniyor..."da donuyordu; oysa dördü de AYRI uçtan besleniyor ve o
       uçların arızayla ilgisi yok. Aynı sınıf 08-14'te portföy ucunda
       ölçülmüştü (`ekranlariHataylaDoldur` notu); orada düzeltilirken burası
       atlanmış. Her biri kendi hata cümlesini basıyor, sessiz kalmıyor. */
    loadAdminIps(root);
    loadAdminDlqNew(root);
    loadAdminAuditNew(root);
    loadAdminFaturalar(root);
    return;
  }
  if (stHost) stHost.innerHTML = admStatsHtml(data.stats);
  const hHost = screen.querySelector('#admHealth'); if (hHost) hHost.innerHTML = admHealthHtml(data.dataHealth);
  const tHost = screen.querySelector('#admTech'); if (tHost) tHost.innerHTML = admTechHtml(data.techniqueImpact);
  // TUR-2: Workspace & Kullanıcı
  const dupHost = screen.querySelector('#admDupWrap'); if (dupHost) dupHost.innerHTML = admDupHtml(data.duplicateUrlGroups);
  const wsHost = screen.querySelector('#admWs'); if (wsHost) wsHost.innerHTML = admWsHtml(data.workspaces);
  const usHost = screen.querySelector('#admUsers'); if (usHost) usHost.innerHTML = admUsersHtml(data.users, currentUserId());
  const tnHost = screen.querySelector('#admTenants'); if (tnHost) tnHost.innerHTML = admTenantsHtml(data.tenants);
  /* Ayrı uç: ağ yasakları genel bakış yükünün parçası değil (DLQ/audit ile
     aynı desen). Hata durumu kartta gösteriliyor, sessizce boş kalmıyor. */
  loadAdminIps(root);
  // TUR-3: Operasyon (overview verisi) + DLQ/audit (ayrı uçlar, tembel)
  const jHost = screen.querySelector('#admJobs'); if (jHost) jHost.innerHTML = admJobsHtml(data.jobs);
  const pHost = screen.querySelector('#admPayments'); if (pHost) pHost.innerHTML = admPaymentsHtml(data.payments);
  const scHost = screen.querySelector('#admScans'); if (scHost) scHost.innerHTML = admScansHtml(data.recentScans);
  const uHost = screen.querySelector('#admUsage'); if (uHost) uHost.innerHTML = admUsageHtml(data.recentUsage);
  wireAdminActions(root, q);
  loadAdminDlqNew(root);
  loadAdminAuditNew(root);
  /* ⚠️ Ayrı uç, tembel yükleniyor (DLQ/audit ile aynı desen): fatura listesi
     genel bakış yükünün parçası değil ve her admin açılışında çekilmesi
     gerekmiyor. */
  loadAdminFaturalar(root);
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
    /* ⚠️⚠️ "İptal" BAYAT KAPANIŞA BAĞLIYDI (08-17 hata düzeltmesi). `parts`
       ekran açılışındaki addan türetiliyor ve kayıt yanıtında GÜNCELLENMİYORDU;
       `cancelBtn` de `dataset.wired` yüzünden tazelenmiyordu. Sonuç: kullanıcı
       adı değiştirip kaydediyor, sonra "İptal"e basınca alan KAYDEDİLMİŞ ada
       değil sayfa açılışındaki eski ada dönüyordu. Fark edilmeden tekrar
       "Kaydet"e basılırsa sunucudaki yeni ad sessizce ESKİSİYLE eziliyordu.
       Aynı işleyicide `bio` ve `username` doğru davranıyor (`user.bio` /
       `user.username` okunuyor); yalnız ad/soyad bayat kapanışa bağlıydı. */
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
      /* ⚠️⚠️ AD `user.name`DEN CANLI TÜRETİLİYOR (08-17 hata düzeltmesi).
         Eskiden ekran açılışında hesaplanan `parts` kapanışı kullanılıyordu ve
         kayıt yanıtında güncellenmiyordu; `cancelBtn` de `dataset.wired`
         yüzünden tazelenmiyordu. Sonuç: adı değiştirip kaydeden kullanıcı
         "İptal"e basınca KAYDEDİLMİŞ ada değil sayfa açılışındaki eski ada
         dönüyordu; fark edilmeden tekrar "Kaydet"e basılırsa sunucudaki yeni ad
         sessizce eskisiyle eziliyordu.
         Aynı işleyicide `bio` ve `username` zaten `user.*`ten okuyor; yalnız
         ad/soyad bayat kapanışa bağlıydı. */
      const guncelParcalar = String(user.name || '').trim().split(/\s+/).filter(Boolean);
      if (inputs[0]) inputs[0].value = guncelParcalar[0]||'';
      if (inputs[1]) inputs[1].value = guncelParcalar.slice(1).join(' ');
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
    if (cards[0]){
      /* ⚠️⚠️ `dataset.wired` KAPISI ROZETİ DE DONDURUYORDU (08-17). E-postasını
         BAŞKA SEKMEDE doğrulayıp panele dönen kullanıcı, `/api/auth/me` yeniden
         çekilse bile kırmızı "Doğrulanmadı" rozetini görmeye devam ediyordu.
         2FA kartındaki hatanın hafif hâli: kapı yalnız DİNLEYİCİ bağlamayı
         sarmalı, DURUM YAZIMINI değil. */
      cards[0].dataset.wired='1';
      const dogrulandi = Boolean(user.emailVerifiedAt);
      const bas = cards[0].querySelector('.card-h .t');
      /* ⚠️ ESKİ ROZET SİLİNİYOR: "zaten varsa ekleme" koşulu tek başına yetmiyordu,
         çünkü var olan rozet ESKİ durumu gösteriyor. Durum yazımı her turda
         GERÇEĞE göre yeniden kurulmalı. */
      bas?.querySelector('.eposta-rozet')?.remove();
      if (bas){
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
        /* ⚠️⚠️ YANIT OKUNMAK ZORUNDA. Sunucu parola değişiminde `sessionVersion`ı
           artırıp TÜM refresh token'ları iptal ediyor, ve bu oturumu ayakta
           tutmak için ÖZELLİKLE taze `token` + `refreshToken` döndürüyor
           (gerekçesi `controllers/authController.js` içinde yazılı). Bu satır
           yanıtı değişkene bile almıyordu: bir sonraki istek 401 alıyor,
           yenileme de iptal edilmiş token'la başarısız oluyor, kullanıcı
           "Oturum süresi doldu" ile /login'e düşüyordu. Yani şifresini
           değiştiren HER kullanıcı panelden atılıyordu.
           ⚠️ Diğer dört akış (giriş, kayıt, davet, Google) bu kalıbı zaten
              kullanıyor; buradaki yazım da onlarla aynı. */
        try {
          const yanit = await api('/api/auth/change-password', { method:'POST', body:{ currentPassword:cur, newPassword:nw } });
          if (yanit && yanit.token) store.token = yanit.token;
          if (yanit && yanit.refreshToken) store.refreshToken = yanit.refreshToken;
          toast('Şifre güncellendi.','ok'); pws.forEach(function(p){ p.value=''; });
        }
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
      if (inv) inv.onclick = async function(){ const email = prompt('Davet edilecek e-posta adresi:'); if (!email) return; try {
        /* ⚠️⚠️ ARTIK GERÇEKTEN GÖNDERİLİYOR (08-28). Bu blok 08-17'de
           "sunucu e-posta göndermiyor, linki siz iletin" diye yazılmıştı ve o
           gün doğruydu. 08-28 güvenlik düzeltmesinde davet postası sunucuya
           taşındı ve ham jeton üretimde yanıttan ÇIKARILDI (gerekçe:
           `controllers/authController.js` -> `createWorkspaceInvite`; kısaca,
           jetonu daveti ÜRETEN kişinin eline vermek hesap ön-ele geçirmeye
           açıktı).
           ⚠️ BU BLOK O DEĞİŞİKLİKTEN SONRA BİR TUR BOYUNCA BOZUK KALDI ve
              gerileme denetimi yakaladı: `r.link` üretimde `undefined` olduğu
              için ekrana BOŞ bir kod kutusu ve üstünde "linki siz iletin"
              yazısı çıkıyordu. Sözleşme değişince onu okuyan yüzeyi de
              değiştirmek gerekiyordu.
           ⚠️ İKİ DAL ŞART: SMTP kapalı ya da arızalıysa `sendEmail` FIRLATMIYOR,
              `{delivered:false}` dönüyor. Tek dal yazsaydık "gönderildi" deyip
              kimseye hiçbir şey gitmeyebilirdi; bu, 08-17'de kapatılan hatanın
              aynısı olurdu. */
        const r = await api('/api/auth/invite', { method:'POST', body:{ email } });
        const kutu = document.createElement('div');
        kutu.className = 'br-warn';
        kutu.style.marginTop = '12px';
        if (r && r.davetGonderildi) {
          kutu.innerHTML = '<b>Davet gönderildi.</b> ' + esc(email)
            + ' adresine katılma bağlantısı yollandı. Bağlantı tek kullanımlık ve süreli.';
          toast('Davet e-posta ile gönderildi.','ok');
        } else {
          /* ⚠️ Jeton BİLEREK gösterilmiyor: bu ekranda göstermek, düzeltilen
             güvenlik açığını geri açardı. Kullanıcının yapabileceği şey
             e-posta yapılandırmasını düzeltip yeniden davet etmek. */
          kutu.innerHTML = '<b>Davet oluşturuldu ama e-posta GÖNDERİLEMEDİ.</b>'
            + '<div style="margin-top:6px">' + esc(email) + ' adresine hiçbir şey ulaşmadı. '
            + 'Sunucudaki e-posta (SMTP) yapılandırmasını kontrol edip yeniden davet edin.</div>';
          toast('Davet e-postası gönderilemedi.','error');
        }
        inv.closest('.card')?.appendChild(kutu);
      } catch(err){ toast(err.message,'error'); } };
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
/**
 * Panel içi iletişim ekranı.
 *
 * ⚠️⚠️ AD/E-POSTA ALANI YOK VE OLMAYACAK. Kimlik oturumdan geliyor; uç
 *    (`POST /api/v1/support`) e-postayı gövdeden OKUMUYOR. Alan koymak hem
 *    gereksiz sürtünme hem de kullanıcının başkasının adresiyle talep açmasına
 *    açık kapı olurdu.
 * ⚠️⚠️ KVKK ONAY KUTUSU DA YOK: landing formunda rıza var çünkü orada anonim
 *    ziyaretçi ilk kez veri bırakıyor; burada ad/e-posta zaten hesapta ve
 *    işleme sebebi sözleşmenin ifası. Gerekçe `controllers/supportController.js`
 *    başında.
 * ⚠️ KONU LİSTESİ SUNUCUDAN: tek kaynak orada. Panele sabit liste yazmak, iki
 *    tarafın ayrışması demekti (gelen kutusunda tanınmayan konu "Diğer"e
 *    düşer ve neden düştüğü anlaşılmaz).
 * ⚠️ Liste alınamazsa form YİNE ÇALIŞIR: konu boş gider, sunucu "Diğer" yazar.
 *    Ölçüm ucu bir tur patladı diye destek talebini düşürmek en kötü sonuç.
 */
async function bindIletisim(root){
  const screen = root.querySelector('.screen[data-screen="iletisim"]');
  if (!screen) return;
  const form = screen.querySelector('#iletisimForm');
  const konuSec = screen.querySelector('#ilt-konu');
  const mesaj = screen.querySelector('#ilt-mesaj');
  const durum = screen.querySelector('#iltDurum');
  const gonder = screen.querySelector('#iltGonder');
  const kimden = screen.querySelector('#iltKimden');
  if (!form || !konuSec || !mesaj) return;

  const notYaz = function(metin, tur){
    if (!durum) return;
    durum.textContent = metin || '';
    durum.hidden = !metin;
    durum.style.color = tur === 'error' ? 'var(--neg)' : 'var(--sub)';
  };

  /* Kimden gittiğini göster: kullanıcı ne gönderdiğini görmeden onaylamamalı.
     ⚠️ Adres alınamazsa cümle genel kalıyor, uydurma adres yazılmıyor. */
  try {
    /* ⚠️ ADRES `/api/auth/me` (09-06 duzeltmesi). Burada `/api/v1/auth/me`
       yaziliydi ve auth router `/api/auth` altina mount edilmis; cagri HER
       ZAMAN 404 aliyordu. Asagidaki sessiz `catch` yuzunden hicbir yerde
       gorunmuyordu: "Mesajiniz X adresiyle iletilecek" cumlesi hic
       cikmiyordu ve kimse fark etmedi. Ayni dosyanin diger on cagrisi dogru
       adresi kullaniyor, yani tek harflik bir sapma. */
    const me = await api('/api/auth/me');
    const adres = me && (me.email || (me.user && me.user.email));
    if (adres && kimden) kimden.textContent = 'Mesajınız ' + adres + ' adresiyle iletilecek; yanıt da oraya gelir.';
  } catch (err) { /* sessiz: form yine çalışıyor */ }

  try {
    const r = await api('/api/v1/support/konular');
    const konular = (r && r.konular) || [];
    konuSec.innerHTML = konular.map(function(k){
      return '<option value="' + esc(k.deger) + '">' + esc(k.etiket) + '</option>';
    }).join('');
  } catch (err) {
    konuSec.innerHTML = '<option value="diger">Diğer</option>';
  }

  form.onsubmit = async function(e){
    e.preventDefault();
    const metin = String(mesaj.value || '').trim();
    /* ⚠️ İstemci kontrolü sunucununkiyle AYNI eşik (10 karakter): kullanıcı
       ağ turu beklemeden görsün. Sunucu yine de kendi kapısını koşuyor. */
    if (metin.length < 10){
      notYaz('Mesaj çok kısa, birkaç cümle yazar mısın?', 'error');
      mesaj.focus();
      return;
    }
    if (gonder){ gonder.disabled = true; gonder.textContent = 'Gönderiliyor…'; }
    notYaz('');
    try {
      /* ⚠️ `body` NESNE OLARAK GEÇİYOR: `api()` kendisi `JSON.stringify`
         uyguluyor, burada da sarmak gövdeyi iki kez stringler ve sunucu
         `"{...}"` biçiminde bir dize alır. Nöbetçi bunu kolluyor. */
      const r = await api('/api/v1/support', {
        method: 'POST',
        body: { topic: konuSec.value, message: metin },
      });
      /* ⚠️ `delivered:false` = SMTP yapılandırılmamış; mesaj loglandı ama
         gitmedi. Bunu "gönderildi" diye göstermek kullanıcıyı bekletirdi. */
      if (r && r.delivered === false){
        notYaz('Mesajın alındı ama e-posta gönderimi şu an kapalı. Acilse info@okamihub.com adresine de yazabilirsin.');
      } else {
        notYaz('Mesajın iletildi. En kısa sürede dönüş yapacağız.');
        form.reset();
      }
    } catch (err) {
      notYaz(err.message || 'Gönderilemedi. Doğrudan info@okamihub.com adresine yazabilirsin.', 'error');
    } finally {
      if (gonder){ gonder.disabled = false; gonder.textContent = 'Gönder'; }
    }
  };
}

/* ══════════ KREDİ KARTI ══════════
     ⚠️⚠️ İŞİ DURDURAN TEK SAYI BURADA. Kredi sistemine geçişte kullanım
        kartındaki "kalan hak" sayıları anlamını kaybetti (kapı artık kredide);
        müşterinin "daha kaç ölçüm yapabilirim" sorusunun tek cevabı bu kart.
     ⚠️ FİYAT LİSTESİ DE YAZILIYOR: bakiye tek başına "ne kadar iş" sorusunu
        cevaplamıyor. Sayılar sunucudan gelen `kredi.fiyatlar` alanından değil,
        bakiyeden türetilen bir ÖRNEKTEN geliyor; ikinci bir fiyat kaynağı
        açmamak için tek tek yazılmıyor, "kaç ölçüme yeter" olarak söyleniyor.
     ⚠️ HAREKET DÖKÜMÜ KISA: son beş satır. Tamamı için ayrı bir ekran
        gerekirdi ve bugün o soru sorulmadı; beş satır "kredim nereye gitti"
        sorusunun ilk cevabını veriyor. */
/* ══════════ EK KREDİ PAKETLERİ ══════════
   ⚠️⚠️ AYNI KARTIN İÇİNDE, AYRI BİR KART DEĞİL. Kredisi biten müşterinin
      istediği şey paket değiştirmek değil DEVAM ETMEK; ayrı bir kart "plan
      al" ile "kredi al" arasında ikinci bir karar noktası üretirdi.
   ⚠️⚠️ `startCheckout` AYNEN KULLANILIYOR. Ödeme ürününü istemci seçmiyor:
      sunucu `getAnyPackage(packageId).krediPaketi` bayrağına bakıp kredi
      dalına gidiyor (`controllers/billingController.js`). İstemciye bayrak
      sordurmak, ödeme ürününü kullanıcının seçebilmesi demek olurdu ve o
      dosyanın başındaki uyarının tam karşıtı.
   ⚠️ FATURA FORMU ŞART: `startCheckout` `#billingProfileForm` arıyor ve o form
      bu ekranda zaten basılıyor (`faturaAlanlariPanel`). Form yoksa fonksiyon
      kendi hata cümlesini veriyor, sessiz kalmıyor.
   ⚠️ FİYAT KATALOGTAN: buraya rakam yazma. Bu depoda prototip rakamları iki kez
      canlıya çıktı. */
function billKrediPaketleriniDoldur(screen, status){
  const kap = screen.querySelector('#billKrediPaketleri');
  if (!kap) return;
  const paketler = (status && Array.isArray(status.krediPaketleri)) ? status.krediPaketleri : [];
  if (!paketler.length){ kap.innerHTML = ''; return; }
  const fmtTL = function(n){ return '₺' + Number(n || 0).toLocaleString('tr-TR'); };
  kap.innerHTML = '<div class="note2" style="margin:0 0 8px">Kredi eklemek için paket yükseltmeniz gerekmiyor:</div>'
    + '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,150px),1fr));gap:8px">'
    + paketler.map(function(p){
        return '<button type="button" class="btn" data-kredi-paket="' + esc(p.id) + '"'
          + ' style="display:flex;flex-direction:column;gap:2px;align-items:flex-start;padding:10px 12px;'
          + 'border:1px solid var(--rule);background:var(--card);color:var(--ink);text-align:left">'
          + '<b style="font-size:14px">' + esc(p.name) + '</b>'
          + '<span style="font-size:12px;color:var(--sub)">' + esc(fmtTL(p.priceTRY)) + ' · tek seferlik</span>'
          + '</button>';
      }).join('')
    + '</div>';
  kap.querySelectorAll('[data-kredi-paket]').forEach(function(b){
    b.onclick = function(){ startCheckout(b.getAttribute('data-kredi-paket'), b); };
  });
}

function billKrediKartiniDoldur(screen, status, statusHatasi){
  const krediEl = screen.querySelector('#billKredi');
  if (!krediEl) return;
  const kredi = status && status.usage && status.usage.kredi;
  if (!kredi){
    krediEl.innerHTML = '<div class="s" style="padding:10px 2px;color:var(--sub)">'
      + (statusHatasi ? 'Kredi bilgisi alınamadı.' : 'Kredi bilgisi bu hesap için gelmedi.') + '</div>';
    return;
  }
  /* ⚠️ BİR ÖLÇÜM 10 KREDİ: sayı `config/krediler.js`ten geliyor ama panele
     ayrı bir uçla taşınmıyor. Değişirse BURAYI da değiştir; nöbetçi
     (test/kredi-panel-yuzeyi.test.js) iki tarafı karşılaştırıyor. */
  const OLCUM_KREDISI = 10;
  const bakiye = Number(kredi.bakiye) || 0;
  const olcumAdedi = Math.floor(bakiye / OLCUM_KREDISI);
  const az = bakiye < OLCUM_KREDISI;

  /* ═══════════ B1 · VURGU KARTI (tasarım referansı) ═══════════
     Referansın ilk KPI kartı dolu renkli zeminli ve kredi kartı gibi
     kurulmuş: üstte marka + tür rozeti, ortada büyük tutar, altta iki satır
     iki sütun küçük versal bilgi. Bizim karşılığımız kredi cüzdanı.
     ⚠️ ALT BLOK İKİ SATIR × İKİ SÜTUN (referans F2-1): solda ne olduğu,
        sağda ne zaman yenileneceği.
     ⚠️ "Yenilenmiyor" DURUMU SÖYLENİYOR: ücretsiz kademede yenileme yok ve
        tarih yokluğunu sessiz bırakmak müşterinin ay başında kredi
        beklemesine yol açardı. */
  const vurgu = '<div class="kredi-vurgu' + (az ? ' az' : '') + '">'
    + '<div class="kv-ust"><span class="kv-marka">Okami kredi</span>'
      + '<span class="kv-rozet">' + (az ? 'Yetersiz' : 'Cüzdan') + '</span></div>'
    + '<div class="kv-etiket">Kullanılabilir</div>'
    + '<div class="kv-tutar tnum">' + bakiye + '</div>'
    + '<div class="kv-alt">'
      + '<div><span>KALAN ÖLÇÜM</span><b class="tnum">' + olcumAdedi + '</b></div>'
      + '<div class="sag"><span>YENİLENME</span><b>'
        + (kredi.yenilemeAt ? esc(dateTR(kredi.yenilemeAt)) : 'Yok') + '</b></div>'
    + '</div></div>';

  /* ═══════════ B2 · AYAR KARTI (toggle + parametreler) ═══════════
     ⚠️⚠️ BU YÜZEY HİÇ YOKTU VE UÇ VARDI. `PUT /api/billing/kredi/otomatik`
        yazılmıştı (controllers/billingController.js `krediOtomatikAyar`) ama
        panelde onu çağıran tek bir düğme bile yoktu: müşteri izni yalnız
        veritabanından değiştirilebiliyordu. Referansın "Auto top-up" kartı
        tam bu ayarın şekli.
     ⚠️⚠️ "OTOMATİK ÇEKİLİR" DEMİYOR, DİYEMEZ. Saklı kart yok (iyzico
        yinelenen çekim için kart saklamıyor, gerekçe billingController'da);
        izin AÇIKKEN olan tek şey, kredi bitince gönderilen postanın tek
        tıklık ödeme bağlantısı taşıması. Bir nöbetçi posta metninde
        "çekildi" denmemesini zaten kolluyor; aynı dürüstlük bu kartta da
        geçerli.
     ⚠️ PARAMETRE SATIRI DÖRT SÜTUN ve değerler monospace (referans B2). */
  const oto = (kredi.otomatikAlim && typeof kredi.otomatikAlim === 'object') ? kredi.otomatikAlim : null;
  const ayar = oto ? ('<div class="kredi-ayar">'
    + '<div class="ka-ust">'
      + '<span class="ka-ikon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M4 17.5h16"/><path d="M4 12h16"/><path d="M4 6.5h16"/></svg></span>'
      + '<div class="ka-metin"><b>Kredi azalınca haber ver</b>'
        + '<span>İzin verirsen kredin bitmeye yakınken tek tıkla ödeme bağlantısı içeren bir posta gönderiyoruz. Saklı kart yok, kendiliğinden tahsilat YAPILMIYOR.</span></div>'
      + '<button type="button" class="anahtar' + (oto.acik ? ' acik' : '') + '" id="krediOtoAnahtar" role="switch" aria-checked="'
        + (oto.acik ? 'true' : 'false') + '" aria-label="Kredi azalınca haber ver"><span class="top"></span></button>'
    + '</div>'
    + '<div class="ka-satir">'
      + '<div><span>Eşik</span><b class="tnum">' + OLCUM_KREDISI + ' kredi</b></div>'
      + '<div><span>Önerilen paket</span><b>' + (oto.paketId ? esc(oto.paketId) : 'Seçilmedi') + '</b></div>'
      + '<div><span>Aylık tavan</span><b class="tnum">' + (Number(oto.aylikTavan) || 0) + '</b></div>'
      + '<div class="sag"><span>Durum</span><b>' + (oto.acik ? 'İzin verildi' : 'Kapalı') + '</b></div>'
    + '</div></div>') : '';

  /* ═══════════ B3 · DEFTER TABLOSU ═══════════
     Referansın tablosu birebir uyuyor çünkü alanlar zaten var: "When"
     (createdAt), "Description" (aciklama), "Type" (tur), "Amount" (miktar),
     "Balance" (sonrakiBakiye).
     ⚠️ "WHEN" SÜTUNU İKİ PARÇA (referans B3-ek): üstte tarih, altında saat,
        ikisi de monospace ve soluk.
     ⚠️ TÜR ROZETİ RENKLİ NOKTA + METİN ve renk anlamlı: yükleme/iade
        olumlu, harcama nötr, elle düzeltme uyarı. Referansta da dört tür
        dört ayrı renk taşıyordu.
     ⚠️ TUTAR VE BAKİYE MONOSPACE VE SAĞA YASLI; artı değerler yeşil.
     ⚠️ Liste SINIRLI (sunucu 20 gönderiyor, tabloda 8): altta kaç tanesinin
        gösterilmediği YAZILIYOR. Sessizce kırpmak "toplam bu kadar" demenin
        başka bir yolu olurdu. */
  const turAdi = { PAKET_YENILEME:'Paket kredisi', SATIN_ALMA:'Satın alma', HARCAMA:'Harcama', IADE:'İade', ELLE:'Elle düzeltme' };
  /* ⚠️ HER TÜRÜN BİR ROZET SINIFI VAR, BOŞ BIRAKILAN YOK (karede ölçüldü).
     İlk yazımda HARCAMA boştu ve `class="badge "` üretiyordu: o satır
     rozetsiz, zeminsiz düz metin olarak çiziliyordu ve tablodaki tek
     biçimsiz hücreydi. Referansta dört türün dördü de rozet taşıyor, ayrımı
     RENK yapıyor, rozetin varlığı değil.
     ⚠️ `mid` KULLANILIYOR, `warn` DİYE BİR SINIF YOK: badge varyantları
        `ok` / `mid` / `no`. Olmayan bir sınıf yazmak sessizce zeminsiz bir
        rozet üretir. */
  const turSinif = { PAKET_YENILEME:'ok', SATIN_ALMA:'ok', HARCAMA:'no', IADE:'ok', ELLE:'mid' };
  const tumu = Array.isArray(kredi.hareketler) ? kredi.hareketler : [];
  const gosterilen = tumu.slice(0, 8);
  const satirlar = gosterilen.map(function(h){
    const art = Number(h.miktar) > 0;
    const d = h.createdAt ? new Date(h.createdAt) : null;
    const tarih = d ? d.toLocaleDateString('tr-TR', { day:'2-digit', month:'short' }) : '—';
    const saat = d ? d.toLocaleTimeString('tr-TR', { hour:'2-digit', minute:'2-digit' }) : '';
    const bak = (h.sonrakiBakiye === null || h.sonrakiBakiye === undefined) ? '—' : Number(h.sonrakiBakiye);
    return '<tr>'
      + '<td class="kd-ne"><b>' + esc(tarih) + '</b><span>' + esc(saat) + '</span></td>'
      /* ⚠️ AÇIKLAMA HÜCRESİ TÜRÜ TEKRARLAMIYOR (karede görüldü): ilk yazımda
         üst satır tür adıydı ve hemen sağdaki Tür sütunuyla birebir aynı şeyi
         söylüyordu. Referansın düzeni: üstte insan okunur ad, altında
         monospace makine kimliği. Bizde üst satır `aciklama` (ör. "Görünürlük
         ölçümü (elle başlatıldı)"), alt satır `operation` kodu. */
      + '<td class="kd-ac"><b>' + esc(h.aciklama || turAdi[h.tur] || h.tur || '—') + '</b>'
        + (h.operation ? '<span class="kd-kod">' + esc(h.operation) + '</span>' : '') + '</td>'
      + '<td><span class="badge ' + (turSinif[h.tur] || '') + '"><span class="pt"></span>'
        + esc(turAdi[h.tur] || h.tur || '—') + '</span></td>'
      + '<td class="kd-sayi tnum' + (art ? ' arti' : '') + '">' + (art ? '+' : '') + Number(h.miktar) + '</td>'
      + '<td class="kd-sayi tnum kd-bakiye">' + bak + '</td>'
      + '</tr>';
  }).join('');
  const defter = tumu.length ? ('<div class="kredi-defter">'
    + '<div class="kd-bas"><div><b>Kredi defteri</b><span>Cüzdana giren ve çıkan her hareket</span></div></div>'
    + '<div class="kd-kaydir"><table class="kd-tablo"><thead><tr>'
      + '<th>Ne zaman</th><th>Açıklama</th><th>Tür</th><th class="kd-sayi">Miktar</th><th class="kd-sayi">Bakiye</th>'
    + '</tr></thead><tbody>' + satirlar + '</tbody></table></div>'
    + '<div class="kd-dip">' + gosterilen.length + ' / ' + tumu.length + ' hareket gösteriliyor'
      + (tumu.length > gosterilen.length ? ' · en yenisi üstte' : '') + '</div>'
    + '</div>') : '<div class="note2" style="margin-top:14px">Henüz kredi hareketi yok.</div>';

  const not = '<div class="note2" style="margin-top:12px">'
    + (az
      ? 'Kalan kredi bir görünürlük ölçümüne (' + OLCUM_KREDISI + ' kredi) yetmiyor. Yeni ölçüm ve içerik üretimi şu anda açılmıyor.'
      : 'Bir ölçüm ' + OLCUM_KREDISI + ', bir içerik taslağı üretimi 5, bir site iyileştirmesi 3 kredi.')
    + '</div>'
    + (kredi.yenilemeAt ? '' : '<div class="note2" style="margin-top:6px">Bu kademede kredi ay başında yenilenmiyor.</div>');

  krediEl.innerHTML = vurgu + not + ayar + defter;

  /* ⚠️⚠️ ANAHTAR HER TURDA YENİDEN BAĞLANIYOR ÇÜNKÜ DÜĞÜM YENİ: `innerHTML`
     üstüne yazıldığı için eski dinleyici zaten ölü. `dataset.wired` kullanmak
     burada YANLIŞ olurdu, yeni düğümde o bayrak hiç yok ve kontrol sessizce
     ölü kalırdı. */
  const anahtar = krediEl.querySelector('#krediOtoAnahtar');
  if (anahtar){
    anahtar.addEventListener('click', async function(){
      const yeniDurum = anahtar.getAttribute('aria-checked') !== 'true';
      anahtar.disabled = true;
      try {
        await api('/api/billing/kredi/otomatik', { method:'PUT', body:{ acik: yeniDurum } });
        anahtar.setAttribute('aria-checked', yeniDurum ? 'true' : 'false');
        anahtar.classList.toggle('acik', yeniDurum);
        toast(yeniDurum ? 'Kredi azalınca haber vereceğiz.' : 'Kredi uyarısı kapatıldı.', 'ok');
      } catch (err){
        /* ⚠️ GÖRÜNÜM GERİ ALINMIYOR ÇÜNKÜ HİÇ DEĞİŞMEDİ: anahtar yalnız
           sunucu onayladıktan sonra çevriliyor. İyimser çevirme, başarısız
           istekte kullanıcıya kapanmış bir izni açık gösterirdi. */
        toast(err.message, 'error');
      } finally { anahtar.disabled = false; }
    });
  }
}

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
     GERÇEK KATALOGLA ALAKASIZDI: güncel paketler SEO Paketi 10.000,
     SEO + AI SEO Paketi 15.000, SEO + AI SEO Paketi Pro 20.000. Yani panel,
     müşteriye gerçeğin ~1/4'ü olan bir fiyat gösteriyordu. Aynı sürüklenme
     08-08'de JSON-LD'de, 08-11'de llms-full.txt'te de yakalandı; üçüncü yer
     burasıydı. Buraya bir daha rakam YAZMA. */
  const tumPaketler = (status && Array.isArray(status.packages)) ? status.packages : [];
  /* ⚠️⚠️ PLAN SEÇ LİSTESİ YALNIZ ABONELİKLERİ GÖSTERİYOR (08-19 gerilemesi).
     `/billing/status` o gün tek çekim kardeşlerini de döndürmeye başladı
     (banka kartı yolu için şart) ve bu liste hepsini basınca ekranda AYNI ÜÇ
     HİZMET İKİŞER KEZ çıktı. Üstelik kardeşler dizinin başında olduğu için
     varsayılan seçili plan da tek çekim oluyordu. Kullanıcı bildirdi.
     ⚠️ DOĞRU MODEL: burada HİZMET seçiliyor, ödeme adımında ise o hizmetin
        NASIL ödeneceği (kredi kartı = abonelik / banka kartı = tek çekim).
        İkisini aynı listeye koymak, kart tipini plan kararının içine
        karıştırmak olurdu.
     ⚠️ `billingPaketleri` TAM listeyi almaya devam ediyor (aşağıda): ödeme
        adımı kardeş paketin adını ve tutarını oradan buluyor. */
  const paketler = tumPaketler.filter(function(p){ return p && p.billingType !== 'ONE_TIME'; });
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
  if (tumPaketler.length) billingPaketleri = tumPaketler;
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
  /* ══════════ PAKET SÜRESİ (yalnız TEK ÇEKİM) ══════════
     ⚠️⚠️ NEDEN VAR (08-20). Banka kartı yinelenen çekim için saklanamıyor, yani
        banka kartıyla ödeyen müşteride otomatik yenileme YOK. Akışın kalanı
        sağlamdı ama panelde bitiş tarihi HİÇBİR YERDE yazmıyordu: müşteri 30
        gün sonra bir sabah panelin kısıtlandığını görüp sebebini kendisi
        çıkarıyordu. Otomatik yenilemenin olmaması sorun değil, haber vermemek
        sorundu.
     ⚠️ YALNIZ `ONE_TIME`: abonelikte süreyi iyzico yürütüyor ve orada "şimdi
        yenile" demek yanlış olurdu (çekim zaten otomatik). Elle atanmış plan
        (`MANUAL`) süre taşımıyor.
     ⚠️ SÜRE DOLMUŞSA CÜMLE DEĞİŞİYOR ve NE KAYBEDİLDİĞİ yazılıyor; bugüne
        kadar kısıtlar sessizce devreye giriyordu. */
  const sureKart = screen.querySelector('#billSureKart');
  const sureKap = screen.querySelector('#billSure');
  if (sureKart && sureKap){
    const ws = (status && status.workspace) || null;
    const tekCekim = ws && ws.planSource === 'ONE_TIME' && ws.planPaidUntil;
    /* DENEME SURESI (2026-09-19). Kart alindi ama para cekilmedi; musteri ilk
       cekimin NE ZAMAN olacagini gorebilmeli. Tek cekim kartiyla ayni yuzeyi
       paylasiyor cunku ikisi de "su tarihte bir sey olacak" diyor, ama
       cumleler bilerek AYRI: tek cekimde musteri elle yenilemek zorunda,
       denemede hicbir sey yapmazsa para KENDILIGINDEN cekilecek. Ikisini tek
       cumleye indirme.
       UYARI: Deneme tek cekimden ONCE bakiliyor; ikisi ayni anda olamaz ama
       sira yine de belirli olsun. */
    const abonelik = (status && status.workspace && status.workspace.billingSubscription) || null;
    const denemeBitis = abonelik && abonelik.trialEndsAt ? new Date(abonelik.trialEndsAt) : null;
    const denemede = Boolean(denemeBitis && denemeBitis.getTime() > Date.now());
    if (denemede){
      sureKart.hidden = false;
      /* Yukari yuvarlama: bitise 6 saat kalana "0 gun" demek yanlis okunuyor
         (tek cekim kartindaki kuralla ayni). */
      const kalanGun = Math.max(1, Math.ceil((denemeBitis.getTime() - Date.now()) / 86400000));
      const paketAdiD = (function(){
        const k = billingPaketleri.find(function(p){ return p && p.id === abonelik.packageId; });
        return (k && k.name) ? k.name : 'Paketin';
      })();
      const altD = screen.querySelector('#billSureAlt');
      if (altD) altD.textContent = 'Deneme suresi';
      sureKap.innerHTML = '<div class="earow"><span><b>' + esc(paketAdiD) + '</b> deneme surende · '
        + '<b>' + kalanGun + ' gun</b> kaldi. Ilk cekim ' + esc(dateTR(abonelik.trialEndsAt)) + ' tarihinde yapilacak.</span></div>'
        + '<div class="note2" style="margin-top:10px">Deneme suresi dolmadan iptal edersen hicbir ucret alinmaz. Iptal etmezsen abonelik kendiliginden baslar.</div>';
    } else if (!tekCekim){
      sureKart.hidden = true;
    } else {
      sureKart.hidden = false;
      const bitis = new Date(ws.planPaidUntil);
      /* ⚠️ `Math.ceil`: bitişe 6 saat kalana "0 gün" demek süresi dolmuş gibi
         okunuyor. Sunucudaki `kalanGunSayisi` ile aynı kural. */
      const kalan = Math.max(0, Math.ceil((bitis.getTime() - Date.now()) / 86400000));
      const doldu = bitis.getTime() <= Date.now();
      const paketAdi = (function(){
        const k = billingPaketleri.find(function(p){ return p && p.id === ws.planPackageId; });
        return (k && k.name) ? k.name : 'Paketin';
      })();
      const altBaslik = screen.querySelector('#billSureAlt');
      if (altBaslik) altBaslik.textContent = doldu ? 'Süre doldu' : 'Tek çekim paketlerde otomatik yenileme yok';
      /* ⚠️ YENİLEME DÜĞMESİ AYNI PAKETİ AÇIYOR: müşteri neyi yenilediğini
         seçmek zorunda kalmasın. Kimlik yoksa düğme basılmıyor (ölü düğme
         yerine sebep yazılıyor). */
      const dugme = ws.planPackageId
        ? '<button type="button" class="btn btn-ink" data-checkout-package="' + esc(ws.planPackageId) + '" style="margin-top:12px">'
          + (doldu ? 'Paketi yenile' : 'Şimdi yenile') + '</button>'
        : '<div class="note2" style="margin-top:12px">Yenileme için Plan seç listesinden paketini seç.</div>';
      sureKap.innerHTML = doldu
        ? '<div class="earow" style="color:var(--neg)"><span>' + esc(paketAdi) + ' ' + esc(dateTR(ws.planPaidUntil))
          + ' tarihinde sona erdi; hesabın ücretsiz kademede. Otomatik tarama, rakip takibi ve yapısal sinyal yayını şu anda kapalı.</span></div>'
          + '<div class="note2" style="margin-top:10px">Yenilediğinde her şey kaldığı yerden devam ediyor; verilerin duruyor.</div>'
          + dugme
        : '<div class="earow"><span><b>' + esc(paketAdi) + '</b> ' + esc(dateTR(ws.planPaidUntil)) + ' tarihine kadar geçerli · '
          + '<b>' + kalan + ' gün</b> kaldı.</span></div>'
          + '<div class="note2" style="margin-top:10px">Banka kartıyla alınan paketler otomatik yenilenmiyor. Süre dolmadan yenilersen kalan günlerin kaybolmuyor, yeni süre üzerine ekleniyor. Kredi kartın varsa otomatik yenilemeli aboneliğe de geçebilirsin.</div>'
          + dugme;
      /* Düğme `wirePanelActions` çizilmeden önce basıldığı için bağlayıcı
         burada; aynı desen `bindSeo`daki GSC kartında da yazılı. */
      sureKap.querySelectorAll('[data-checkout-package]').forEach(function(b){
        b.onclick = function(){ startCheckout(b.getAttribute('data-checkout-package'), b); };
      });
    }
  }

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
        const rez = (Number(k.reserved)||0) > 0 ? ' (' + k.reserved + ' rezerve)' : '';
        /* ⚠️⚠️ KAPISI KREDİDE OLAN İŞTE LİMİT BASILMIYOR (2026-10-02). Sunucu
           o kovalar için `limit` olarak `Number.MAX_SAFE_INTEGER` gönderiyor
           (kapı artık kredi bakiyesinde) ve bu satır onu ham basıyordu: ekranda
           "12 / 9007199254740991 tarama" çıkıyordu. Sözleşmedeki `kapiKredide`
           tam bunun için var; alan gelmeyen eski sunucuda eski davranış sürüyor.
           ⚠️ ÇUBUK DA ÇİZİLMİYOR: oranı olmayan bir ilerleme çubuğu ya hep boş
              ya hep dolu görünür, ikisi de yalan söyler. Yerine YAPILAN İŞ
              sayısı yazılıyor; kalan hak tek bir yerde (kredi kartı) duruyor. */
        if (k.kapiKredide === true) {
          return '<div style="display:flex;justify-content:space-between;font-size:13px;margin-bottom:14px">'
            + '<span style="color:var(--sub)">' + esc(baslik) + '</span>'
            + '<b>' + kullanilan + ' ' + esc(birim) + esc(rez) + '</b></div>';
        }
        const oran = limit > 0 ? Math.min(100, Math.round(kullanilan/limit*100)) : 0;
        const bitti = limit > 0 && kullanilan >= limit;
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
      /* ⚠️ "Bu pakette kapalı" KARARI ARTIK `kapiKredide` İLE BİRLİKTE: kapısı
         kredide olan bir kovanın limiti MAX_SAFE_INTEGER, yani `> 0` kontrolü
         her zaman doğru. Sıfır limit hâlâ "kapalı" demek (ücretsiz kademede
         `contentDrafts: 0`) ve o ayrım korunuyor. */
      const taslakVar = u.contentDrafts && (u.contentDrafts.kapiKredide === true || Number(u.contentDrafts.limit) > 0);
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
          ? ((boost.kapiKredide === true || Number(boost.limit) > 0)
            ? satir('Site iyileştirmesi üretimi (ay)', boost, boostBirim)
              + '<div class="note2" style="margin:-6px 0 14px">Bir koşu JSON-LD, llms.txt ve meta etiketlerini birlikte yeniler; İyileştirme geçmişinde tek satır olarak görünür.</div>'
            : '<div style="display:flex;justify-content:space-between;font-size:13px;margin-bottom:14px"><span style="color:var(--sub)">Yapısal sinyal üretimi</span><b>bu pakette kapalı</b></div>')
          : '')
        + (sikligi ? '<div style="display:flex;justify-content:space-between;font-size:13px;margin-bottom:14px"><span style="color:var(--sub)">Otomatik tarama</span><b>' + esc(String(sikligi).toLocaleLowerCase('tr')) + '</b></div>' : '')
        + '<div class="note2" style="margin-top:0">Rezerve edilenler başlamış ama bitmemiş işlerdir; iş düşerse kredi geri verilir.</div>';
    }
  }
  /* ⚠️⚠️ KREDİ KARTI AYRI FONKSİYONDA, `bindBilling` GÖVDESİNDE DEĞİL
     (2026-10-02). Blok burada yazılıyordu ve `bindBilling`i 17.000 karakterlik
     nöbetçi penceresinin dışına taşırdı: `test/panel-olu-kontroller.test.js`
     o pencerede `faturaFormunuDoldur(` çağrısını arıyor ve bulamayınca
     "formu geri doldurmuyor" diye kırmızı verdi. Nöbetçiyi gevşetmek yerine
     fonksiyonu bölmek doğru olanı: blok zaten kendi başına bir iş. */
  billKrediKartiniDoldur(screen, status, statusHatasi);
  billKrediPaketleriniDoldur(screen, status);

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
    if (L.injector) out.push('Otomatik ekleme (JSON-LD + llms.txt)');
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
           için anlamsız ve paket adıyla çelişiyor ("SEO Paketi" ama
           altında "PRO plan" yazıyordu). Katalogda müşteriye dönük bir
           açıklama alanı olursa buraya o gelmeli. */
        + '<div><div class="pname">' + esc(p.name) + '</div></div>'
        /* ⚠️ "+ KDV" DEĞİL "KDV dahil" (08-18): fiyatlar KDV içeriyor, karttan
           çekilen tutar bu sayının kendisi. "+ KDV" yazmak müşteriye üstüne
           %20 daha bineceğini söylemekti. */
        + '<div class="pprice"><b>' + esc(fmt(p.priceTRY)) + '</b><span>/ay · KDV dahil</span>' + ind + '</div>'
        + '</div><ul class="feat">' + feats + '</ul></div>';
    }).join('') : '<div class="note2">Paket listesi alınamadı. Sayfayı yenileyin.</div>';
  }
  const planCards = screen.querySelectorAll('.plan[data-plan]');
  const sumPlan = screen.querySelector('#sumPlan'), sumKdv = screen.querySelector('#sumKdv'), sumTotal = screen.querySelector('#sumTotal');
  const sumDisc = screen.querySelector('#sumDisc'), sumNote = screen.querySelector('#sumNote');
  let secili = paketler.length ? paketler[0] : null;
  const sumPlanEt = sumPlan && sumPlan.parentElement;
  const kartTipiKutu = screen.querySelector('#sumKartTipi');
  /* ═══════════ KART TİPİ: KREDİ (abonelik) / BANKA (tek çekim) ═══════════
     ⚠️⚠️ 09-03 kullanıcı isteği: "faturalandırma kısmına debit kartı
        seçeneğini de ekleyelim çünkü eksik". Panelden ödemeye giden yolda kart
        tipi HİÇ sorulmuyordu; `startCheckout` doğrudan abonelik paketiyle
        çağrılıyordu, yani banka kartı yolu sihirbazda vardı panelde yoktu.
     ⚠️⚠️ BU BİR AYAR DEĞİL, İKİ AYRI İYZİCO ÜRÜNÜ (aynı gerekçe sihirbazda da
        yazılı): abonelik yinelenen çekim, tek çekim değil. Kartın tipini bizim
        kodumuz seçmiyor; hangi kartın kabul edildiğini kullanılan ürün
        belirliyor. Banka kartı yinelenen çekim için saklanamıyor.
     ⚠️ 08-19 KARARI KORUNUYOR: yukarıdaki `paketler` listesi hâlâ yalnız
        abonelikleri gösteriyor. Orada HİZMET seçiliyor, burada o hizmetin
        NASIL ödeneceği. Tek çekim kardeşlerini plan listesine koymak aynı
        hizmeti ikişer kez göstermişti ve kullanıcı bildirmişti. */
  let kartTipi = 'kredi';

  /** Seçili hizmetin tek çekim kardeşi (varsa). Kardeş kimliği sözleşme:
      `<abonelikId>-tek-aylik` (`billingController.tekCekimKardesleri`). */
  const tekCekimKardesi = function(p){
    if (!p || !p.id) return null;
    return tumPaketler.find(function(x){ return x && x.id === p.id + '-tek-aylik'; }) || null;
  };
  const alinir = function(x){ return Boolean(x) && x.available !== false; };
  /* ⚠️ SEÇİCİ YALNIZ GERÇEK SEÇİM VARKEN ÇİZİLİYOR (sihirbazdaki
     `secimSunulsun` kuralının aynısı): tek yol açıkken radyo göstermek
     ötekini ölü düğme yapar. */
  const secimSunulsun = function(){
    return alinir(secili) && alinir(tekCekimKardesi(secili));
  };
  /** Checkout'a gidecek paket: banka kartı seçiliyse tek çekim kardeşi. */
  const odemePaketi = function(){
    if (kartTipi === 'banka'){
      const k = tekCekimKardesi(secili);
      if (alinir(k)) return k;
    }
    return secili;
  };
  /* ⚠️⚠️ İLERİ BİLDİRİM, TDZ YÜZÜNDEN. `updateSummary` onay düğmesinin
     etiketini ve alt notunu da tazelemek zorunda, ama `confirmBtn`/`not` bu
     fonksiyondan ÇOK SONRA tanımlanıyor (`const`, yani erişim TDZ'ye takılır)
     ve `updateSummary` ilk kez o satırlardan önce çağrılıyor. Değişkenleri
     yukarı taşımak da olmaz: dosyanın kendi notu "`paketler`den SONRA olmak
     zorunda" diyor. Çözüm bu kanca: başta no-op, düğme kurulduktan sonra
     gerçek işlevle değiştiriliyor. */
  let onayYuzeyiniTazele = function(){};

  /** Seçiciyi çizer ve dinleyicisini takar. Koşul sağlanmazsa kutuyu boşaltır. */
  const kartTipiniCiz = function(){
    if (!kartTipiKutu) return;
    if (!secimSunulsun()){
      /* ⚠️ Tek yol kaldıysa seçim de sıfırlanmalı: kullanıcı banka kartını
         seçip sonra o yol kapanırsa (`available:false`), bayrak "banka"da
         kalıp checkout'a alınamayan bir paket gönderirdi. */
      kartTipi = 'kredi';
      kartTipiKutu.innerHTML = '';
      return;
    }
    const kardes = tekCekimKardesi(secili);
    const banka = kartTipi === 'banka';
    const indirimVar = secili && secili.indirimliTRY && Number(secili.indirimliTRY) < Number(secili.priceTRY);
    kartTipiKutu.innerHTML =
      '<div class="kart-tipi" role="radiogroup" aria-label="Ödeme yöntemi" style="margin:14px 0 0">'
      + '<label class="kt-sec' + (banka ? '' : ' is-secili') + '">'
      + '<input type="radio" name="odemeKartTipi" value="kredi"' + (banka ? '' : ' checked') + '>'
      + '<span class="kt-ad">Kredi kartı</span>'
      /* ⚠️ İndirim cümlesi KOŞULLU: indirimsiz pakette "giriş indirimi
         geçerli" yazmak olmayan bir avantajı vaat etmek olurdu. */
      + '<span class="kt-alt">Her ay otomatik yenilenir' + (indirimVar ? ', giriş indirimi geçerli' : '') + '</span>'
      + '</label>'
      + '<label class="kt-sec' + (banka ? ' is-secili' : '') + '">'
      + '<input type="radio" name="odemeKartTipi" value="banka"' + (banka ? ' checked' : '') + '>'
      + '<span class="kt-ad">Banka kartı</span>'
      + '<span class="kt-alt">Tek seferlik, 1 ay. Otomatik yenileme yok</span>'
      + '</label></div>'
      /* ⚠️⚠️ FARK AÇIKÇA YAZILIYOR (sihirbazdaki kuralın aynısı): banka kartı
         giriş indirimini düşürüyor. Gizleyip sepette sürpriz tutar göstermek
         olmazdı; özet zaten yukarıda güncelleniyor, bu cümle SEBEBİNİ söylüyor. */
      + (indirimVar
        ? '<p class="qs-note" style="margin:8px 0 0">Banka kartı tek çekimdir; giriş indirimi aboneliğe özeldir ve bu yolda uygulanmaz.</p>'
        : '');
    kartTipiKutu.querySelectorAll('input[name="odemeKartTipi"]').forEach(function(r){
      r.onchange = function(){
        kartTipi = r.value === 'banka' && alinir(kardes) ? 'banka' : 'kredi';
        updateSummary();
      };
    });
  };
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
      /* Paket yokken seçici de çizilmemeli; aksi hâlde veri yokluğunda ekranda
         seçilebilir ama hiçbir şeye bağlanmayan iki kutu kalır. */
      if (kartTipiKutu) kartTipiKutu.innerHTML = '';
      onayYuzeyiniTazele();
      return;
    }
    /* ⚠️⚠️ HESAP `secili`DEN DEĞİL `odemePaketi()`DEN (09-03). Banka kartı
       seçiliyken çekilen tutar tek çekim kardeşinin fiyatı; abonelik
       rakamlarını gösterip kardeşin tutarını çekmek, deponun 08-18'de
       kapattığı "ekran bir sayı diyor, karttan başkası çekiliyor" hatasının
       aynısı olurdu.
       ⚠️ Tek çekimde `indirimliTRY` YOK (giriş indirimi aboneliğin 3 ay
          kurgusuna bağlı), yani `indirimli` kendiliğinden null çıkıyor ve
          indirim satırı gizleniyor. Kardeşe indirim UYDURMA. */
    const odemeP = odemePaketi();
    const liste = odemeP ? Number(odemeP.priceTRY) || 0 : 0;
    const indirimli = odemeP && odemeP.indirimliTRY && Number(odemeP.indirimliTRY) < liste
      ? Number(odemeP.indirimliTRY) : null;
    const odenecek = indirimli !== null ? indirimli : liste;
    /* ⚠️⚠️ FİYATLAR KDV DAHİL (08-18, kullanıcı kararı). Burada `odenecek * 0.2`
       ile KDV ÜSTÜNE EKLENİYORDU ve sonuç canlıda ölçülen bir uyuşmazlıktı:
       ekran "Toplam ₺10.800" diyor, karttan ₺9.000 çekiliyordu. iyzico planı
       `indirimliTRY` tutarıyla kurulu ve KDV eklemiyor, yani çekilen tutar
       gösterilenin ₺1.800 altındaydı.
       ⚠️ DOĞRU HESAP: KDV tutarın İÇİNDE. 9.000 KDV dahilse matrah 9.000/1,2 =
          7.500 ve içindeki KDV 1.500. Toplam = ödenecek tutarın KENDİSİ.
       ⚠️ `Math.round` bilerek: kuruş göstermiyoruz, satırlar tam TL. */
    const kdv = Math.round(odenecek - odenecek / 1.2);
    /* ⚠️ ETİKET ÖDEME BİÇİMİNİ SÖYLÜYOR: "aylık" abonelikte doğru, tek
       çekimde yalan olurdu (o ürün bir kez tahsil ediliyor, yenilenmiyor). */
    if (sumPlanEt && secili) {
      sumPlanEt.childNodes[0].nodeValue = 'Plan (' + secili.name + ', '
        + (kartTipi === 'banka' ? 'tek seferlik' : 'aylık') + ')';
    }
    if (sumPlan) sumPlan.textContent = fmt(liste);
    /* ⚠️⚠️ İNDİRİM SATIRI YOKKEN GİZLENİYOR, "—" BASILMIYOR (09-03). Banka
       kartında indirim hiç yok; satırı "—" ile bırakmak kullanıcıya "bir
       indirim vardı ama hesaplanamadı" hissi veriyordu. Aynı kural indirimsiz
       aboneliklerde de geçerli, tek koşula bağlı. */
    if (sumDisc) {
      sumDisc.textContent = indirimli !== null ? '−' + fmt(liste - indirimli) : '';
      const satir = sumDisc.parentElement;
      if (satir) satir.hidden = indirimli === null;
    }
    if (sumKdv) sumKdv.textContent = fmt(kdv);
    /* ⚠️⚠️ TOPLAM = ÖDENECEK TUTARIN KENDİSİ. `odenecek + kdv` yazmak KDV'yi
       iki kez saymaktı: fiyat zaten KDV dahil. Bu satırın çekilen tutarla
       birebir uyması şart; ayrışırsa müşteri ödeme ekranında bir sayı görüp
       ekstresinde başkasını bulur. */
    if (sumTotal) sumTotal.textContent = fmt(odenecek);
    if (sumNote){
      if (indirimli !== null){
        const ay = secili.indirimAySayisi || 3;
        /* ⚠️ "KDV dahil" (08-18): eskiden "KDV hariç" yazıyordu ve müşteriye
           bu tutarların üstüne %20 daha bineceğini söylüyordu. Fiyatlar KDV
           dahil; çekilen tutar tam olarak burada yazan sayı. */
        sumNote.textContent = ay + ' ay boyunca ' + fmt(indirimli) + '/ay, sonra ' + fmt(liste) + '/ay (KDV dahil).';
        sumNote.hidden = false;
      } else { sumNote.hidden = true; sumNote.textContent = ''; }
    }
    kartTipiniCiz();
    onayYuzeyiniTazele();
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
  /* ⚠️⚠️ ETİKET VE NOT SEÇİME BAĞLI (09-03). "Aboneliği Onayla" ve "istediğin
     zaman iptal et" banka kartı yolunda YALAN: o ürün tek çekim, ortada iptal
     edilecek bir abonelik yok. Sihirbazda da aynı ayrım var. */
  const onayEtiketi = function(){ return kartTipi === 'banka' ? 'Ödemeyi Onayla' : 'Aboneliği Onayla'; };
  const onayNotu = function(){
    return kartTipi === 'banka'
      ? 'Güvenli ödeme · Iyzico · tek çekim, otomatik yenileme yok'
      : 'Güvenli ödeme · Iyzico · istediğin zaman iptal et';
  };
  const ac = function(){
    if (!confirmBtn) return;
    confirmBtn.disabled = false;
    confirmBtn.style.opacity = '';
    confirmBtn.style.cursor = '';
    confirmBtn.textContent = onayEtiketi();
    if (not) not.textContent = onayNotu();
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
      /* ⚠️⚠️ CHECKOUT'A `odemePaketi()` GİDİYOR, `secili` DEĞİL. Banka kartı
         seçiliyken tek çekim kardeşinin kimliği gönderiliyor; sunucu
         `billingType === 'ONE_TIME'` görüp `createOneTimeCheckout`a
         dallanıyor. `secili.id` bırakılsaydı seçici ekranda çalışır görünür,
         ödeme yine abonelik olarak açılırdı: sessiz ve pahalı bir yalan. */
      confirmBtn.onclick = function(){
        const p = odemePaketi();
        if (p && p.id) startCheckout(p.id, confirmBtn);
      };
    }
  }
  /* ⚠️ KANCA BURADA GERÇEK İŞLEVİNİ ALIYOR (yukarıdaki TDZ notuna bak) ve
     hemen bir kez koşuyor: `updateSummary` ilk çağrıldığında kanca hâlâ no-op
     olduğu için düğme etiketi ilk boyamada tazelenmemiş olurdu. */
  onayYuzeyiniTazele = function(){
    if (!confirmBtn || confirmBtn.disabled) return;
    confirmBtn.textContent = onayEtiketi();
    if (not) not.textContent = onayNotu();
  };
  onayYuzeyiniTazele();
  /* ═══════════ ABONELİK İPTALİ ═══════════
     ⚠️⚠️ 08-18'DE YAYINA ALINAN ÖZELLİĞİN PANEL YÜZEYİ YOKTU (08-19'da ölçüldü).
        `abonelikIptalBlogu` yazılmıştı ve `test/abonelik-iptali.test.js` onu
        çalıştırıyordu, ama TEK çağıranı artık `route()`tan hiç çağrılmayan
        `renderBilling`di. Yani sunucu ucu (`POST /api/v1/billing/subscription/
        cancel`) canlıyken müşteri aboneliğini PANELDEN İPTAL EDEMİYORDU.
        Ölçüm: `abonelikIptalBlogu` için canlı çizim yolunda 0 çağrı.
     ⚠️ Bu yalnız ürün eksiği değil: Abonelik Yönetmeliği md.23/3 feshin
        kayıttan zor olmamasını şart koşuyor ve kayıt panelden yapılıyor.
     ⚠️ KAP JS'TE ÜRETİLİYOR, `app.html`e markup EKLENMEDİ: o dosya bu turda
        başka bir işin kapsamında ve HTML değişince sunucunun yeniden
        başlatılması gerekiyor (deponun belgelenmiş tuzağı). Kap boş kalırsa
        hiçbir şey çizilmiyor, yani FREE ve tek çekim müşterisinde görünmüyor. */
  const abonelik = status && status.workspace && status.workspace.billingSubscription;
  let iptalKap = screen.querySelector('#abonelikIptalKap');
  if (!iptalKap){
    iptalKap = document.createElement('div');
    iptalKap.id = 'abonelikIptalKap';
    const wrap = screen.querySelector('.wrap') || screen;
    wrap.appendChild(iptalKap);
  }
  iptalKap.innerHTML = abonelikIptalBlogu(abonelik);

  const iptalBtn = iptalKap.querySelector('#abonelikIptalBtn');
  if (iptalBtn){
    iptalBtn.onclick = async function(){
      /* ⚠️ GERİ ALINAMAZ DEĞİL ama para akışını durduruyor: onay isteniyor.
         Metin ne KAYBEDİLECEĞİNİ söylüyor, "emin misin" demiyor. */
      if (!confirm('Abonelik yenilemesi durdurulacak. Ödediğiniz dönemin sonuna kadar tüm özellikler açık kalır. Devam edilsin mi?')) return;
      if (iptalBtn.disabled) return;
      iptalBtn.disabled = true;
      const eskiMetin = iptalBtn.textContent;
      iptalBtn.textContent = 'İptal ediliyor…';
      try {
        const sonuc = await api('/api/v1/billing/subscription/cancel', { method: 'POST' });
        toast(sonuc && sonuc.message ? sonuc.message : 'Aboneliğiniz iptal edildi.');
        /* ⚠️ EKRANI YENİDEN ÇİZMİYORUZ, DURUMU YENİDEN ÇEKİYORUZ: iptal
           sonrası blok "iptal edildi" bilgi satırına dönmeli ve o karar
           sunucunun döndürdüğü abonelik satırına bağlı. */
        const taze = await api('/api/v1/billing/status');
        await bindBilling(root, taze, null);
      } catch (err) {
        /* ⚠️ SAĞLAYICI HATASI YUTULMUYOR: `abonelikIptalEt` önce iyzico'yu
           arıyor, hata fırlarsa yerel kayıt DEĞİŞMEDEN kalıyor. Kullanıcıya
           "iptal edildi" demek burada yalan olurdu. */
        iptalBtn.disabled = false;
        iptalBtn.textContent = eskiMetin;
        toast(err && err.message ? err.message : 'Abonelik iptal edilemedi.');
      }
    };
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
        /* ⚠️ `class="input"`: satır içi `font-size:12.5px` ekranda 15px
           çiziyordu ve iOS sınırı 16. Alan `readonly` ama yine de odaklanabilir,
           yani dokununca sayfa yakınlaşıyordu. */
        + '<input class="input" readonly id="ovShareUrl" value="'+esc(adres)+'" aria-label="Rapor bağlantısı" '
        + 'style="min-width:220px">'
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
    /* ⚠️⚠️ DEMO KİPİ: ham `fetch`, `api()` değil; demo katmanı burayı
       kesmiyordu ve istek gerçek sunucuya gidip 401 dönüyordu (nöbetçi
       testin bulduğu açık, 2026-10-01). */
    if (typeof demoKipi !== 'undefined' && demoKipi) throw demoKapali('Dışa aktarma demoda kapalı.');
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

