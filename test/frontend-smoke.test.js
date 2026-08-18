/**
 * Frontend smoke test (public/app.html + public/app.js).
 *
 * The dashboard is a no-build vanilla ES module served statically, so there is
 * no bundler to catch breakage. This is a fast guard that the shell loads the
 * script as a module, that app.js parses cleanly (syntax check), and that the
 * API contract it calls still matches the routes the server mounts.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import vm from 'node:vm';
import { panelKaynagi, panelParcalari } from './helpers/panelKaynak.js';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const htmlPath = path.join(ROOT, 'public', 'app.html');
/* ⚠️ Panel kaynağı artık `panel/` altında dokuz parça; tarayıcıya giden metin
   onların sıralı birleşimi (gerekçe `test/helpers/panelKaynak.js`). */
const serverPath = path.join(ROOT, 'server.js');

test('dashboard files exist', () => {
  assert.ok(existsSync(htmlPath), 'public/app.html missing');
  assert.ok(panelParcalari().length > 0, 'panel/ içinde parça yok');
  assert.ok(panelKaynagi().length > 100000, 'panel kaynağı beklenenden küçük: bir parça birleşime girmemiş olabilir');
});

test('app.html is a Turkish document loading app.js as an ES module', () => {
  const html = readFileSync(htmlPath, 'utf8');
  assert.match(html, /<html[^>]*lang="tr"/, 'should declare Turkish locale');
  assert.match(html, /<script[^>]*src="\/app\.js"[^>]*type="module"/, 'app.js must load as a module');
});

test('panel uses the professional product UI and the auth screen shares the landing brand language', () => {
  const html = readFileSync(htmlPath, 'utf8');
  const js = panelKaynagi();
  assert.match(html, /PROFESSIONAL PRODUCT UI/, 'panel shell should keep the professional product design layer');
  assert.match(html, /\.auth-layout\s*\{/, 'auth screen should use the responsive product layout');
  assert.match(html, /\.card::before,\s*\.card::after\s*\{\s*display:\s*none/, 'dashboard cards should not render terminal window dots');
  assert.match(html, /\.dashboard-metric-grid\s*\{/, 'dashboard should expose a responsive portfolio summary');
  assert.match(html, /\.site-card\s*\{/, 'dashboard should use the professional site card component');
  assert.match(html, /\.tenant-hero\s*\{/, 'tenant detail should use the professional workspace hero');
  assert.match(html, /\.tenant-performance\s*\{/, 'tenant detail should expose the redesigned performance summary');
  assert.match(html, /\.tenant-nav\s*\{/, 'tenant detail should use the sticky left sidebar navigation');
  assert.match(js, /class="okami-auth"/, 'auth renderer should use the Okami split-screen auth shell');
  /* ⚠️⚠️ "Sürünün önünde ol" İDDİASI 08-10'da KALDIRILDI — marka paneliyle
     birlikte gitti. Panel kaldırıldı çünkü sınıflarının HİÇBİRİNİN CSS'i
     yoktu (.auth-brand/.b-wolf/.b-loop → 0 kural) ve 818px'lik kurt görseli
     11 auth ekranının hepsinde formu ekran dışına itiyordu.
     ⚠️ Alt satırdaki `okami-auth` ve `fcard` iddiaları DURUYOR: kabuk ve
        form kartı hâlâ var, asıl korunması gereken onlar. */
  assert.match(js, /class="fcard"/, 'login and registration should use the focused form card');
  assert.match(js, /AI görünürlüğünüz,<br>tek bir merkezde\./, 'dashboard should lead with the portfolio value proposition');
  assert.match(js, /function portfolioSummaryHtml\(tenants = \[\]\)/, 'dashboard should derive portfolio metrics from tenant data');
  assert.match(js, /class="site-grid"/, 'dashboard should render tenants in the new site grid');
  assert.match(js, /class="tenant-page"/, 'tenant renderer should use the redesigned detail shell');
  assert.match(js, /class="l-hero-stat"/, 'tenant hero should expose the landing-style visibility stat');
  assert.match(js, /id="performanceScoreRing"/, 'tenant performance score should use the visual score ring');
});

/* ⚠️ 08-12: BU TEST ARTIK YALNIZ PANELİ (`app.html`) DENETLİYOR. Eskiden
   `index.html`i de okuyordu; o dosya eski landing'di ve silindi. */
test('Tailwind Play CDN kaldırıldı → statik derleme (CSP script-src self için)', () => {
  // CSP'yi sıkmak için (middleware/securityHeaders.js script-src 'self') panel kabuğu
  // runtime-eval'li Play CDN yerine derlenmiş /tailwind.css yüklemeli; inline script kalmamalı.
  const src = readFileSync(htmlPath, 'utf8');
  assert.doesNotMatch(src, /cdn\.tailwindcss\.com/, 'app.html Tailwind Play CDN yüklememeli');
  assert.match(src, /href="\/tailwind\.css"/, 'app.html statik derlenmiş CSS\'i bağlamalı');
  // Çıplak <script> = inline çalıştırılabilir kod (CSP'de bloklu). JSON-LD (<script type=…>)
  // ve harici (<script src=…>) bunu tetiklemez; yalnız eski inline blok eşleşir.
  assert.doesNotMatch(src, /<script>/, 'app.html çıplak inline <script> içermemeli (CSP script-src \'self\')');
});

/* ⚠️⚠️ 08-12: FİYAT TUTARSIZLIĞI REGRESYON KİLİDİ.
   Panel `/billing` özeti indirimi yok sayıyordu: plan kartı "ilk 3 ay ₺9.000"
   derken özet liste fiyatından "Toplam ₺12.000" yazıyor, indirim satırı da
   sabit "—" duruyordu. Aynı üründe iki ödeme yüzeyi (panel + onboarding
   sihirbazı) müşteriye FARKLI rakam gösteriyordu. */
test('billing özeti indirimi hesaba katıyor ve KDV ödenecek tutarın İÇİNDEN ayrışıyor', () => {
  /* ⚠️⚠️ KURAL 08-18'DE DEĞİŞTİ (kullanıcı kararı: fiyatlar KDV DAHİL).
     Bu test eskiden `Math.round(odenecek * 0.2)` bekliyordu, yani KDV'nin
     tutarın ÜSTÜNE eklenmesini kilitliyordu. Canlıda ölçülen sonuç şuydu:
     ekran "Toplam ₺10.800" diyor, karttan ₺9.000 çekiliyordu; iyzico planı
     `indirimliTRY` ile kurulu ve KDV eklemiyor. Aradaki ₺1.800 müşterinin
     ödeme ekranında gördüğü ile ekstresinde bulduğu sayı arasındaki farktı.
     ⚠️ Yeni kural: KDV tutarın İÇİNDE (9.000 → matrah 7.500, KDV 1.500) ve
        toplam ödenecek tutarın KENDİSİ. */
  const app = panelKaynagi();
  assert.match(app, /secili\.indirimliTRY/, 'özet paketin indirimli tutarını okumalı');
  assert.ok(
    !/Math\.round\(odenecek \* 0\.2\)/.test(app),
    'KDV hâlâ tutarın ÜSTÜNE ekleniyor; fiyatlar KDV dahil',
  );
  assert.match(
    app,
    /Math\.round\(odenecek - odenecek \/ 1\.2\)/,
    'KDV ödenecek tutarın içinden ayrıştırılmalı',
  );
  assert.doesNotMatch(app, /<div class="srow disc-row">İndirim<b>—<\/b><\/div>/, 'indirim satırı sabit "—" olmamalı');
  assert.match(app, /id="sumDisc"/, 'indirim satırının kimliği olmalı ki güncellenebilsin');
});

/* ⚠️⚠️ 08-12: ÖDEME DUVARI + KİLİTLENME KORUMASI.
   Kullanıcı "ödeme yapılmadan hesap açılmasın" dedi; ücretli paket seçen
   kişi onboarding'de koşulsuz bir "Şimdilik ücretsiz devam et" düğmesiyle
   ödemeyi atlayabiliyordu. Duvar KOŞULLU olmak zorunda: paket satın
   alınamıyorken (iyzico abonelik modülü kapalı → available:false) atlama
   yolu da kapatılırsa kayıt olmuş kullanıcı hiçbir yere gidemez. */
test('ödeme atlanamaz, ama paket satın alınamıyorsa çıkış yolu açık kalır', () => {
  const app = panelKaynagi();
  assert.match(app, /const alinabilir = Boolean\(p\) && p\.available !== false/, 'satın alınabilirlik available bayrağından türetilmeli');
  assert.match(app, /alinabilir \? '' : [\s\S]{0,200}id="odemeAtla"/, 'atlama düğmesi YALNIZ satın alınamıyorken basılmalı');
  assert.doesNotMatch(app, /<button type="button" id="odemeAtla" class="btn btn-ghost">Şimdilik ücretsiz devam et<\/button>\s*\n\s*<button/, 'koşulsuz atlama düğmesi geri gelmemeli');
});

/* ⚠️⚠️ REGRESYON KİLİDİ (08-12): eski landing geri sızmasın.
   `public/index.html` 08-08 cutover'ından önceki statik landing'di ve
   cutover'dan sonra dört gün boyunca Express'in kökünde durmaya devam etti.
   Canlıda erişilemiyordu ama YEREL geliştirmede `localhost:3000` açan kişiye
   eski tasarımı gösteriyordu; kullanıcı bunu "eski tasarım bu ne" diye
   bildirdi. Dosyalar silindi, kök rotası kaldırıldı. Bu test birinin
   yanlışlıkla geri koymasını yakalar. Landing'in yeri Next (`landing/`). */
test('eski statik landing geri gelmemeli (ön kapı Next)', () => {
  for (const olu of ['index.html', 'landing.js', 'landing-theme.js', 'scrolly.js', 'anim-gate.js', 'thread-gate.js', 'sss.html']) {
    assert.ok(!existsSync(path.join(ROOT, 'public', olu)), `public/${olu} silinmişti, geri eklenmiş`);
  }
  /* ⚠️ SATIR BAŞINA BAKIYOR, düz metne DEĞİL: kaldırılan rotanın gerekçesi
     `server.js`te bir yorum bloğunda duruyor ve o yorum ifadenin kendisini
     alıntılıyor. Düz `doesNotMatch` yorumu da yakalayıp testi kırıyordu. */
  const server = readFileSync(serverPath, 'utf8');
  assert.doesNotMatch(server, /^\s*app\.get\('\/',\s*serveVersionedHtml/m, 'Express kökü eski landing\'i sunmamalı');
});

test('app.js parses without syntax errors', () => {
  /* Ayrıştırma yapılır, ÇALIŞTIRILMAZ; tarayıcı globalleri gerekmiyor.
     ⚠️ Denetlenen şey BİRLEŞİM: parçalar tek tek geçerli olup birleşimde
        bozulabilir (bir parça yarım ifadeyle bitmişse). Tarayıcıya giden
        metnin aynısı sınanmalı. */
  assert.doesNotThrow(() => new vm.Script(panelKaynagi(), { filename: 'app.js' }));
});

test('app.js calls the auth + core API endpoints the server exposes', () => {
  const js = panelKaynagi();
  for (const endpoint of [
    '/api/auth/login',
    '/api/auth/register',
    '/api/auth/verify-email',
    '/api/auth/resend-verification',
    '/api/auth/forgot-password',
    '/api/auth/reset-password',
    '/api/tenants',
    '/boost-runs',
    '/api/v1/billing/status',
    '/api/v1/billing/checkout',
    '/api/v1/edge/tenants/',
    '/api/v1/insights/',
  ]) {
    assert.ok(js.includes(endpoint), `app.js no longer references ${endpoint}`);
  }
});

test('app.js stores the JWT and sends it as a Bearer header', () => {
  const js = panelKaynagi();
  assert.match(js, /Bearer \$\{[^}]*token[^}]*\}/, 'should send Authorization: Bearer <token>');
  assert.match(js, /localStorage/, 'should persist the session token');
});

test('session security: silent refresh on 401 + logout-all kill-switch wired', () => {
  const js = panelKaynagi();
  const html = readFileSync(htmlPath, 'utf8');
  // Kısa access token → 401'de refresh token ile sessiz yenileme.
  assert.match(js, /tryRefreshToken/, 'should define silent-refresh helper');
  assert.match(js, /\/api\/auth\/refresh/, 'should call the refresh endpoint');
  assert.match(js, /refreshToken/, 'login should store the refresh token');
  // "Tüm oturumları kapat" kill-switch butonu + endpoint.
  assert.match(html, /id="logoutAllBtn"/, 'topbar should expose logout-all button');
  assert.match(js, /\/api\/auth\/logout-all/, 'should call the logout-all endpoint');
});

test('dashboard uses clean URLs and keeps legacy hash links compatible', () => {
  const html = readFileSync(htmlPath, 'utf8');
  const js = panelKaynagi();
  const server = readFileSync(serverPath, 'utf8');

  assert.doesNotMatch(html, /href="#\//, 'dashboard shell must not publish hash routes');
  /* ⚠️ 08-12: burada bir de `landing` (eski `index.html`) denetimi vardı
     ("landing must not publish legacy panel URLs"); dosya silindiği için
     kaldırıldı. Next tarafındaki karşılığı `landing/`de yazılmalı. */
  assert.doesNotMatch(js, /href=["']#\//, 'rendered dashboard links must use clean URLs');
  assert.match(js, /normalizeLegacyRoute/, 'legacy app.html hash links must be upgraded in-browser');
  assert.match(js, /window\.addEventListener\('popstate', route\)/, 'browser back/forward must route clean URLs');
  assert.match(server, /'\/tenant\/:tenantId'/, 'direct tenant URLs must serve the app shell');
  assert.match(server, /'\/dashboard'/, 'direct dashboard URLs must serve the app shell');
});

test('technical readiness and real AI visibility are presented as separate metrics', () => {
  const app = panelKaynagi();
  /* NOT: buradaki landing assert'leri (Teknik AI Hazırlık / Gerçek AI
     Görünürlüğü / birleşik skor / sektöre uygun schema) eski `index.html`i
     denetliyordu. Landing 08-08'de Next'e taşındı, eski dosya 08-12'de
     silindi; o assert'ler geri gelmeyecek, karşılığı Next tarafında yazılmalı.
     Panelin kendi ayrımı aşağıda korunuyor. */
  assert.match(app, /Gerçek AI görünürlüğü/, 'dashboard must label citation score as real visibility');
  assert.match(app, /Teknik AI hazırlığı/, 'dashboard must show technical readiness separately');
  assert.match(app, /AI Performans Skoru/, 'dashboard must show the combined performance score');
  assert.match(app, /<details class="performance-details/, 'performance score must expand to reveal its components');
  assert.match(app, /Skoru oluşturan ölçümleri görmek için tıklayın/, 'expand interaction must be discoverable');
  /* ⚠️ NOKTALAMA DEĞİŞTİ, METİN DEĞİL: uzun tire (—) yerine iki nokta.
     Kullanıcının site geneli kuralı "tüm yazılarda — bu olmasın" (08-08);
     `app.js` buna uyduruldu, test eski noktalamayı arıyordu ve kırmızı yandı.
     Uzun tireyi buraya geri yazma — kaynaktaki dizeyi de geri getirmiş olursun. */
  assert.match(app, /Eksik ölçüm: genel yüzde yayınlanmadı/, 'dashboard must flag incomplete engine coverage');
  assert.match(app, /businessType: tenant\.businessType/, 'tenant readiness audit must include the expected sector schema');
});

test('onboarding offers a broad sector catalog while allowing custom sectors', () => {
  const app = panelKaynagi();
  assert.match(app, /const BUSINESS_SECTORS = \[/, 'sector catalog must exist');
  assert.match(app, /Yönetim danışmanlığı/, 'consulting must be offered');
  assert.match(app, /list="businessSectorOptions"/, 'sector input must expose suggestions');
  assert.match(app, /Listede yoksa kendi sektörünüzü yazabilirsiniz/, 'custom sectors must remain supported');
});

/* ⚠️ 08-12: BURADA `test.skip` ile bekletilen bir landing testi vardı ("yeni
   landing gelince geri açılacak"). Yeni landing GELDİ ama Next'te
   (`landing/`), yani bu dosyanın kapsamı dışında; eski `index.html` de
   silindi. Boş bir skip'i taşımanın anlamı yok, kaldırıldı. Landing'in
   denetimi Next tarafında yapılmalı. */

test('paid WordPress injector download serves the tracked, deployed zip (not the gitignored stale copy)', () => {
  const ctrl = readFileSync(path.join(ROOT, 'controllers', 'edgeKeyController.js'), 'utf8');
  const server = readFileSync(path.join(ROOT, 'server.js'), 'utf8');
  // Servis edilen zip git-tracked + deploy edilen public/downloads olmalı.
  assert.match(ctrl, /'public',\s*'downloads',\s*'geo-saas-injector\.zip'/);
  assert.doesNotMatch(ctrl, /'wp-plugin',\s*'geo-saas-injector\.zip'/, 'must not serve the gitignored wp-plugin zip');
  // Dosya gerçekten depoda var (deploy git archive ile taşır).
  assert.ok(existsSync(path.join(ROOT, 'public', 'downloads', 'geo-saas-injector.zip')), 'served zip must exist in repo');
  assert.match(server, /app\.use\('\/downloads'/, 'entire static download tree must be denied before express.static');
  assert.doesNotMatch(server, /app\.get\('\/downloads\/geo-saas-injector\.zip'/, 'exact-only deny is encoding-bypass prone');
});

test('tenant dashboard shows a SERP rank panel with trend + admin track button (cost-gated)', () => {
  const app = panelKaynagi();
  assert.match(app, /function serpRankPanelHtml\(s\)/);
  assert.match(app, /SERP rank/);
  assert.match(app, /insights\/\$\{encodeURIComponent\(id\)\}\/serp-rank/, 'reads the serp-rank endpoint');
  assert.match(app, /serp-rank\/track/, 'admin can trigger a measurement');
  assert.match(app, /store\.role === 'ADMIN'/, 'track button gated to ADMIN');
  assert.match(app, /SerpApi araması harcar/, 'cost is disclosed before triggering');
  assert.match(app, /function serpRankTrendChip/, 'per-query trend vs previous check');
});

test('tenant detail is organised into a left sidebar (Genel bakış / AI görünürlük / SEO / İçerik / Kurulum)', () => {
  const app = panelKaynagi();
  assert.match(app, /id="tenantTabs"/);
  assert.match(app, /function wireTenantTabs\(\)/);
  assert.match(app, /function tenantSidebar\(/, 'tenant detail uses a left sidebar shell');
  assert.match(app, /function tenantNavItem\(/, 'sidebar renders section nav items');
  for (const label of ['Genel bakış', 'AI görünürlük', 'SEO', 'İçerik', 'Kurulum']) {
    assert.match(app, new RegExp(`tenantNavItem\\('[a-z]+', '${label}'`), `section "${label}" must exist`);
  }
  assert.match(app, /data-tab-panel="overview"/, 'overview (Genel bakış) section exists');
  assert.match(app, /data-tab-panel="seo"/);
  // SEO bölümü arama-ilişkili panelleri bir arada tutar.
  assert.match(app, /data-tab-panel="seo"[\s\S]*?id="gscPanel"[\s\S]*?id="serpRankPanel"[\s\S]*?id="technicalCrawlPanel"/);
});

test('technical SEO crawl panel (broken links / redirects / duplicates) with admin run button', () => {
  const app = panelKaynagi();
  assert.match(app, /function technicalCrawlPanelHtml\(s\)/);
  assert.match(app, /Teknik SEO taraması/);
  assert.match(app, /technical-crawl\/run/, 'admin can trigger a crawl');
  assert.match(app, /technical-crawl`\)/, 'reads the technical-crawl endpoint');
  assert.match(app, /kırık link/);
});

test('cloudflare worker template injects SEO meta only on the homepage (no duplicate titles)', () => {
  const app = panelKaynagi();
  // Meta yalnız ana sayfada uygulanır (site-düzeyi tek meta → iç sayfada yinelenme yok).
  assert.match(app, /const isHome = url\.pathname === '\/' \|\| url\.pathname === ''/);
  assert.match(app, /isHome && assets\.meta/, 'meta gated to homepage');
  assert.match(app, /el\.setInnerContent\(meta\.title\)/, 'title replaced when present');
  assert.match(app, /setAttribute\('content', meta\.description\)/, 'existing description rewritten');
  assert.match(app, /og:|metaBlock|ogBlock/, 'Open Graph block appended');
});

test('action score comparison is presented as observational, not causal', () => {
  const app = panelKaynagi();
  assert.match(app, /sonraki ilk tarama farkı/i);
  assert.match(app, /nedensellik ölçümü değildir/i);
  assert.doesNotMatch(app, /Bu aksiyon sonrası skor/);
});

test('tenant dashboard exposes Boost history and rollback controls', () => {
  const app = panelKaynagi();
  assert.match(app, /Boost geçmişi/);
  assert.match(app, /data-boost-rollback/);
  assert.match(app, /Website içerik değişikliği/);
  assert.match(app, /Başarılı strateji genişletildi/);
  assert.match(app, /Önceki etkisiz strateji tekrar kullanılmadı/);
  assert.match(app, /boost-runs\/\$\{encodeURIComponent\(button\.dataset\.boostRollback\)\}\/rollback/);
});

test('tenant dashboard exposes GSC query, page, CTR and Boost routing signals', () => {
  const app = panelKaynagi();
  assert.match(app, /Gösterim alan sorgular/);
  assert.match(app, /Sayfa performansı/);
  assert.match(app, /Index dışı \/ sorunlu sayfalar/);
  assert.match(app, /Gösterim var, tıklama düşük/);
  assert.match(app, /Boost hedef sorgu → sayfa/);
  assert.match(app, /Önce index sorununu çöz; Boost bu sayfaya yönlendirilmez/);
});

test('coaching renders a priority-badged task list derived from existing impact/effort signals', () => {
  const app = panelKaynagi();
  assert.match(app, /function taskPriorityMeta\(action\)/);
  // Acil/Yüksek/Orta etiketleri MEVCUT priority + effort'tan türetilir (yeni alan yok).
  assert.match(app, /label: 'Acil'/);
  assert.match(app, /label: 'Yüksek'/);
  assert.match(app, /label: 'Orta'/);
  assert.match(app, /action\??\.priority === 'high'/, 'impact derives from existing action.priority');
  assert.match(app, /action\??\.effort === 'high'/, 'effort derives from existing action.effort');
  // Yapıldı durumu ActionProgress'ten (PATCH .../actions/:key zaten çalışıyor).
  assert.match(app, /data-action-toggle/);
  assert.match(app, /actions\/\$\{encodeURIComponent\(key\)\}/);
  // Görev listesi çerçevesi: acil sayacı + aciliyet sıralaması.
  assert.match(app, /görev · \$\{urgentOpen\} acil/);
  assert.match(app, /taskPriorityMeta\(a\)\.rank - taskPriorityMeta\(b\)\.rank/, 'open tasks sort by derived urgency');
});

test('tenant dashboard shows the GSC CTR opportunity radar, silent when GSC absent', () => {
  const app = panelKaynagi();
  assert.match(app, /function googleOpportunityPanel\(opp\)/);
  assert.match(app, /CTR fırsat radarı/);
  assert.match(app, /coaching\??\.googleOpportunity/, 'panel reads the coaching payload field');
  // GSC bağlı değilse blok sessiz: fırsat yoksa boş string döner.
  assert.match(app, /if \(!items\.length\) return '';/);
  // Tahmin olduğu dürüstçe etiketli (garanti değil).
  assert.match(app, /tahmindir, garanti değildir/);
});

test('tenant dashboard shows a Share-of-Voice table from the existing fair benchmark (no new scan)', () => {
  const app = panelKaynagi();
  assert.match(app, /Ses Payı \(SoV\)/, 'SoV table must exist');
  assert.match(app, /Öndesiniz/, 'leading tenant gets a green "Öndesiniz" badge');
  assert.match(app, /sıradasınız/, 'non-leading tenant shows its rank');
  assert.match(app, /ses payı %\$\{share\}/, 'each row shows its share of voice');
  // Fair benchmark verisi: clientScore + competitors[].score (aynı marka-nötr sorgular).
  assert.match(app, /function sovPanel\(insights\)/);
  assert.match(app, /insights\??\.competitors/, 'SoV must reuse the benchmark competitor scores');
  assert.match(app, /AYNI marka-nötr sorgularda/, 'SoV must state the fair-benchmark basis');
  assert.match(app, /bu tablo yeni tarama yapmaz/, 'SoV must not trigger a new scan');
  // SoV paneli kendi başına tarama tetiklemez (yalnız scanBtn /scan çağırır).
  assert.doesNotMatch(app, /sovPanel[\s\S]{0,400}\/scan/, 'SoV panel must not call the scan endpoint');
});

test('tenant dashboard showcases citation sources (AI shows these, not you) + query gaps', () => {
  const app = panelKaynagi();
  assert.match(app, /Alıntı kaynakları/);
  assert.match(app, /AI seni değil bunları gösteriyor/, 'showcase must carry the Visby framing');
  assert.match(app, /AI bunları gösteriyor · alıntı sıralaması/, 'showcase column lists the cited-domain leaderboard');
  assert.match(app, /\$\{item\.gapCount\}× alıntı/, 'showcase must show per-domain citation count');
  // Vitrin rakipleri DAHİL eder (sourceDomains, sadece opportunities değil).
  assert.match(app, /sourceGap\.sourceDomains/, 'showcase must rank from sourceDomains incl. competitors');
  assert.match(app, /Sorgu bazlı boşluklar/);
  assert.match(app, /kaynaklı başarısız koşuda gözlendi/);
  assert.match(app, /koşu kaynaklı/);
});

test('injector setup offers a paste-ready AI assistant prompt per method without leaking the edge key', () => {
  const app = panelKaynagi();
  // Kutu + her sekmeye eklenmiş (installPanel render'ında).
  assert.match(app, /AI asistanına kurdur/, 'AI setup prompt box must exist');
  assert.match(app, /\$\{aiSetupPromptBox\(tab, tenant\)\}/, 'install panel must render the AI prompt box for every tab');
  // Prompt yönteme özel olmalı (WP/Cloudflare/Manuel dallanması).
  assert.match(app, /Yapılacaklar \(WordPress\)/);
  assert.match(app, /Yapılacaklar \(Cloudflare Worker\)/);
  assert.match(app, /Yapılacaklar \(Manuel \/ server-side\)/);
  // Edge API sözleşmesi prompta gömülü olmalı.
  assert.match(app, /api\/v1\/edge\/assets\/\$\{tenant\.id\}/);
  assert.match(app, /api\/v1\/edge\/llms-txt\/\$\{tenant\.id\}/);
  assert.match(app, /x-edge-key/);
  // GÜVENLİK: prompt gerçek anahtarı GÖMMEZ — yalnız yer tutucu; ve prompt
  // üreticisi latestRawKey ALMAZ (imza tab+tenant), böylece sır sızamaz.
  assert.match(app, /<panelden-aldığın-edge-anahtarı>/, 'prompt must use a placeholder, not a real key');
  assert.match(app, /function aiSetupPrompt\(tab, tenant\) \{/, 'prompt builder must not receive the raw edge key');
  assert.doesNotMatch(app, /aiSetupPrompt(?:Box)?\([^)]*latestRawKey/, 'edge key must never be passed into the AI prompt');
});

/**
 * ⚠️⚠️ BAŞLIK VE İDDİA 08-14'TE GÜNCELLENDİ: kapı artık KADEME değil SATIN
 *    ALINAN PAKET (`services/billing/planLimits.js`). Üç self-servis paketin de
 *    kademesi PRO ama `seo-danismanlik` injector'ı kapatıyor; "FREE planda
 *    kullanılamaz" cümlesi o müşteriye YANLIŞ katmanı gösteriyordu ("zaten
 *    PRO'yum" diyor). Test artık metni değil SÖZLEŞMEYİ kilitliyor:
 *    (a) yetki sunucudan geliyor, (b) mesaj kademeyi suçlamıyor, (c) zip
 *    korumalı uçtan iniyor.
 */
test('injector indirme/kurulum yetkisi SUNUCUDAN gelir ve mesaj kademeyi suçlamaz', () => {
  const app = panelKaynagi();
  assert.match(app, /tenant\.planAccess\?\.injectorAllowed/, 'injector UI must use server-provided plan access');
  assert.match(app, /bu pakette yok/, 'kapalı durum mesajı paket bazlı olmalı');
  /* ⚠️ YASAK METİN TARAMASI YORUMSUZ GÖVDEDE: kaldırdığımız cümleyi "geri koyma"
     diye ANLATAN yorum da dosyada duruyor ve ham metinde taranırsa nöbetçi kendi
     açıklamasına takılıyor (bu testte bir kez oldu). */
  const gorunen = app.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
  assert.doesNotMatch(
    gorunen,
    /FREE planda kullanılamaz/,
    'kademeyi suçlayan eski metin geri gelmiş; PRO müşterisi de bu kartı görebiliyor'
  );
  assert.match(app, /data-protected-download="\/api\/v1\/edge\/injector\/wordpress"/);
  assert.doesNotMatch(app, /href="\/downloads\/geo-saas-injector\.zip"/, 'injector zip must not be a public static link');
});

test('tenant dashboard exposes grounded website content drafts and explicit approval', () => {
  const app = panelKaynagi();
  assert.match(app, /Gerçek website içerik taslakları/);
  assert.match(app, /Grounded taslak üret/);
  assert.match(app, /WordPress yayını için onayla/);
  assert.match(app, /Önerilen hedef sayfa/);
  assert.match(app, /content-drafts\/generate/);
  assert.match(app, /content-drafts\/\$\{encodeURIComponent\(button\.dataset\.contentDraftApprove\)\}\/approve/);
});

test('AI traffic + crawler panels label counts as a lower bound (cache-suppressed beacons honesty)', () => {
  const app = panelKaynagi();
  // Her iki panel de "alt sınır" + önbellek/CDN beacon'ı atlaması uyarısını taşımalı.
  const lowerBoundNotes = app.match(/alt sınırdır/g) || [];
  assert.ok(lowerBoundNotes.length >= 2, 'both AI traffic + crawler panels should carry the lower-bound note');
  assert.match(app, /önbelle/i, 'should explain cache/CDN suppresses the beacon');
});

test('funnel panel surfaces GSC real-search brand demand (closes empty decision-stage gap, #10)', () => {
  const app = panelKaynagi();
  assert.match(app, /funnel\.gscDemand/, 'funnel panel should read gscDemand');
  assert.match(app, /Gerçek arama talebi · Search Console/, 'should render the GSC demand section');
  assert.match(app, /marka talebi/, 'decision stage should be labelled as brand demand');
});

test('competitor SEO comparison panel (tenant vs rivals: on-page + SERP rank, #12)', () => {
  const app = panelKaynagi();
  assert.match(app, /competitor-seo/, 'should call the competitor-seo endpoint');
  assert.match(app, /Rakip karşılaştırması/, 'should render the competitor comparison panel');
  assert.match(app, /loadCompetitorSeoPanel/, 'should lazy-load the panel');
});

test('one-click shareable GEO+SEO health report (agency sales asset, #13)', () => {
  const app = panelKaynagi();
  assert.match(app, /sharedReportBtn/, 'should expose the shareable-report button');
  assert.match(app, /shared-report/, 'should POST to the shared-report endpoint');
  assert.match(app, /Paylaşılabilir rapor/, 'should label the button');
});

test('technical crawl → WP fix-draft bridge (auto-fix suggestion to WP draft, #14)', () => {
  const app = panelKaynagi();
  assert.match(app, /technical-fix\/publish/, 'should POST to the technical-fix publish endpoint');
  assert.match(app, /data-tech-fix-wp/, 'should expose the WP fix-draft button');
});

test('self-service account deletion (KVKK, #16): password-gated DELETE /api/auth/me', () => {
  const app = panelKaynagi();
  assert.match(app, /deleteAccountBtn/, 'should expose a delete-account button');
  assert.match(app, /\/api\/auth\/me/, 'should DELETE the self account endpoint');
  assert.match(app, /Hesabı sil|Hesabımı kalıcı/, 'should label the danger zone');
});
