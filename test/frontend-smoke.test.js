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
  assert.match(html, /\.card::before,\s*\.card::after\s*\{\s*display:\s*none/, 'dashboard cards should not render terminal window dots');
  /* ⚠️⚠️ BEŞ CSS İDDİASI 08-19'DA KALDIRILDI (.dashboard-metric-grid, .site-card,
     .tenant-hero, .tenant-performance, .tenant-nav; .auth-layout de aynı sepette).
     Bu sınıfları ÜRETEN tek yer eski dashboard/tenant ekranlarıydı ve o ekranlar
     `route()`tan hiç çağrılmıyordu. Ekranlar silinince kurallar `app.html`de
     ÖKSÜZ kaldı; ölçüm: panel kaynağında geçiş sayıları 1/7/0/7/3 -> 0.
     Nöbetçi burada dursaydı CSS temizliğini BLOKLARDI, yani ölü kodu koruyan
     testin aynısı olurdu. `public/app.html` bu turun kapsamında değildi;
     kuralların kendisi hâlâ orada duruyor ve ayrı bir turda silinmeli. */
  assert.match(js, /class="okami-auth"/, 'auth renderer should use the Okami split-screen auth shell');
  /* ⚠️⚠️ "Sürünün önünde ol" İDDİASI 08-10'da KALDIRILDI — marka paneliyle
     birlikte gitti. Panel kaldırıldı çünkü sınıflarının HİÇBİRİNİN CSS'i
     yoktu (.auth-brand/.b-wolf/.b-loop → 0 kural) ve 818px'lik kurt görseli
     11 auth ekranının hepsinde formu ekran dışına itiyordu.
     ⚠️ Alt satırdaki `okami-auth` ve `fcard` iddiaları DURUYOR: kabuk ve
        form kartı hâlâ var, asıl korunması gereken onlar. */
  assert.match(js, /class="fcard"/, 'login and registration should use the focused form card');
  /* ⚠️ ALTI İDDİA 08-19'DA GÜNCELLENDİ. Eskiden `portfolioSummaryHtml`,
     `site-grid`, `tenant-page`, `l-hero-stat`, `performanceScoreRing` aranıyordu;
     hepsi `renderDashboard`/`renderTenant` markup'ıydı ve o iki ekran hiç
     çizilmiyordu. Yerine bugün GERÇEKTEN çizilen kabuk ölçülüyor. */
  assert.match(js, /class="okp"/, 'panel kabuğu (.okp) çizilmiyor: tüm ekran CSS kapsamı buna bağlı');
  assert.match(js, /id="screens"/, 'ekran kabı yok: ovSwitch hiçbir ekranı gösteremez');
  assert.match(js, /function renderOverview\(\)/, 'panel girişi tanımlı olmalı');
  assert.match(js, /function bindPortfolio\(/, 'portföy metrikleri tenant verisinden türetilmeli');
  assert.match(js, /data-screen="portfolio"/, 'portföy ekranı navigasyonda olmalı');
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
  /* ⚠️ İDDİA DEĞİŞKENİN ADINA DEĞİL, DAYANDIĞI BAYRAĞA BAKIYOR. Eskiden tam
     satır metni sabitlenmişti (`const alinabilir = Boolean(p) && p.available
     !== false`) ve satır bir yardımcıya çıkarılınca test, davranış hiç
     bozulmadığı hâlde kırmızıya döndü. Nöbetçi kaynağa değil kurala bağlı
     olmalı; davranışsal karşılığı `test/banka-karti-yolu.test.js`te. */
  assert.match(app, /const alinir = \(x\) => Boolean\(x\) && x\.available !== false/,
    'satın alınabilirlik `available` bayrağından türetilmeli');
  assert.match(app, /const alinabilir = alinir\(p\)/, 'çıkış yolu kararı satın alınabilirliğe bağlı değil');

  /* ⚠️⚠️ KURAL 09-03'TE DEĞİŞTİ (kullanıcı: "ödeme ekranında geri dönme butonu
     ekle"). Eskiden burada "atlama düğmesi YALNIZ satın alınamıyorken
     basılmalı" yazıyordu; artık düğme HER durumda basılıyor, değişen ETİKET.
     Gerekçe: alınabilir durumda ekranın tek çıkışı üst çubuktaki marka
     logosuydu ve kullanıcı vazgeçtiğinde ne yapacağını bulamıyordu.
     ⚠️ ÖDEME DUVARI KORUNUYOR ve asıl kilit o: bu adımda "İleri" yok, yani
        ödeme atlanıp SONRAKİ ADIMA geçilemiyor. Düğme sihirbazı ilerletmiyor,
        ödeme niyetini düşürüp site kurulumuna alıyor.
     ⚠️ Etiketin duruma göre ayrışması ŞART: alınabilirken mesele vazgeçmek,
        alınamazken ödemenin teknik olarak mümkün olmaması. Davranışsal
        karşılığı `test/banka-karti-yolu.test.js`te. */
  assert.match(app, /id="odemeAtla"[^>]*>\$\{alinabilir \? 'Sonra ödeyeceğim' : 'Ücretsiz kademeyle devam et'\}/,
    'çıkış düğmesi koşullu basılıyor ya da etiket ayrımı düşmüş');
  assert.doesNotMatch(app, /alinabilir \? '' : [\s\S]{0,200}id="odemeAtla"/,
    'düğme yine "yalnız satın alınamıyorken" koşuluna alınmış: alınabilir durumda ekranın tek çıkışı logoya kalır');
  assert.doesNotMatch(app, /<button type="button" id="odemeAtla" class="btn btn-ghost">Şimdilik ücretsiz devam et<\/button>/, 'eski koşulsuz atlama metni geri gelmemeli');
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
    /* ⚠️ `/api/v1/billing/checkout` BU LİSTEDEN 08-19'DA ÇIKTI ve bu bir kayıp
       değil: panelin gömülü checkout'u (`eskiGomuluCheckout`) ölüydü, ödeme
       akışını `public/odeme.js` devraldı ve ucu O çağırıyor. Panelin tek işi
       `window.location.href = '/odeme'`. Buraya geri eklersen panel içine
       ikinci bir kart formu koymuş olursun; 08-13'te tam bu ayrıştı. */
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
  /* ⚠️⚠️ İDDİA 08-19'DA YENİDEN YAZILDI, KURAL AYNI KALDI. Eski metin etiketleri
     ("Gerçek AI görünürlüğü", "Teknik AI hazırlığı", "AI Performans Skoru",
     `.performance-details`) ölü `renderTenant` ekranındaydı. Ayrım bugün İKİ
     AYRI EKRAN olarak duruyor: AI Görünürlük (atıf ölçümü) ve SEO (teknik
     hazırlık). Kural değişmedi: teknik hazırlık, gerçek AI görünürlüğü yerine
     geçirilemez; ikisi tek bir yüzdeye karıştırılamaz. */
  assert.match(app, /data-screen="visibility"/, 'AI görünürlük ekranı yok');
  assert.match(app, /data-screen="seo"/, 'teknik SEO ekranı yok: hazırlık görünürlükle aynı yüzeye karışmış olur');
  assert.match(app, /function bindVisibility\(/, 'görünürlük ekranı atıf ölçümünden beslenmiyor');
  assert.match(app, /function bindSeo\(/, 'SEO ekranı teknik uçlardan beslenmiyor');
  /* ⚠️ NOKTALAMA DEĞİŞTİ, METİN DEĞİL: uzun tire (—) yerine iki nokta.
     Kullanıcının site geneli kuralı "tüm yazılarda — bu olmasın" (08-08);
     `app.js` buna uyduruldu, test eski noktalamayı arıyordu ve kırmızı yandı.
     Uzun tireyi buraya geri yazma — kaynaktaki dizeyi de geri getirmiş olursun. */
  /* ⚠️⚠️ ESKİ İDDİA TERSİNE ÇEVRİLDİ (2026-10-04 ÜRÜN KARARI, kullanıcı):
     "ne olursa olsun motor eksik olsa bile kullanıcıya söylenmemeli ve sonuç
     çıkmalı". Burada 08-19'dan beri TAM TERSİ kilitliydi: "Bu tarama eksik:
     N motorun M tanesi ölçüldü" dizesi panelde ARANIYORDU.
     Karar değişti, nöbetçi de değişti; iddia silinmedi, YÖNÜ çevrildi, yoksa
     o cümle bir gün geri gelir ve kimse görmez.
     ⚠️ Yasak olan MÜŞTERİYE SÖYLEMEK; ÖLÇMEK değil. Kapsam sunucuda
        (`coverage`) ve yönetici teşhisinde duruyor, orada aranıyor. */
  assert.ok(!/Bu tarama eksik:/.test(app),
    'eksik kapsam notu panele geri gelmiş: ürün kararı bunu müşteriye söylemiyor');
  assert.ok(!/motor seti değiştiği için önceki taramalarla kıyaslanabilir değil/.test(app),
    'motor seti uyarısı panele geri gelmiş: ürün kararı bunu müşteriye söylemiyor');
  assert.match(app, /tenant\.businessType/, 'sektör bilgisi panelde hiç okunmuyor');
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

/* ⚠️⚠️ "SERP rank paneli + ADMIN ölçüm düğmesi (maliyet açıklamalı)" TESTİ
   08-19'DA KALDIRILDI ve sebebi ölçümdür, tercih değil. Panelin tamamı
   (`serpRankPanelHtml`, `serpRankTrendChip`, `serp-rank/track` düğmesi,
   "SerpApi araması harcar" uyarısı) `renderTenant` ekranındaydı ve o ekran
   `route()`tan HİÇ çağrılmıyordu, yani kullanıcı bu düğmeyi hiç göremedi.
   BUGÜN NE VAR: yeni SEO ekranı `serp-rank` ucunu OKUYOR (`bindSeo`), ama
   ölçüm TETİKLEMİYOR. Yani maliyet açıklama kuralının uygulanacağı bir düğme
   panelde yok; kuralı boş yere kollamak yerine düğme geri gelirse test de
   geri gelir. Sunucu tarafı kapı yerinde: `routes/insights.js` -> serp-rank
   track ADMIN + kota kontrolü (`test/seo-serp-rank.test.js`). */
test('SEO ekranı serp-rank ucunu okuyor (ölçüm tetiklemeden)', () => {
  const app = panelKaynagi();
  assert.match(app, /get\('serp-rank'\)/, 'SEO ekranı serp-rank ucunu çekmiyor');
  assert.doesNotMatch(app, /serp-rank\/track/,
    'panelde SERP ölçümü tetikleyen bir düğme var: maliyet açıklaması ve ADMIN kapısı da geri gelmeli.');
});

/* ⚠️ Eski "tenant detayı sol kenar çubuğuna göre düzenlenir" testi 08-19'da
   kaldırıldı: `tenantSidebar`/`tenantNavItem`/`wireTenantTabs` ölü
   `renderTenant` ekranına aitti. BÖLÜM ADLARI KAYBOLMADI, taşındılar: aynı
   başlıklar bugün panelin üst navigasyonunda birer EKRAN. Aşağıdaki nöbetçi
   onu ölçüyor, yani "kullanıcı bu beş bölüme ulaşabiliyor mu" sorusu hâlâ
   kollanıyor. */
test('panel navigasyonu beş temel bölümü açıyor (Genel Bakış / AI Görünürlük / SEO / İçerik / Kurulum)', () => {
  const app = panelKaynagi();
  for (const key of ['overview', 'visibility', 'seo', 'content', 'setup']) {
    assert.match(app, new RegExp(`data-screen="${key}"`), `"${key}" ekranı navigasyonda yok`);
    assert.match(app, new RegExp(`class="screen[^"]*" data-screen="${key}"|data-screen="${key}"[^>]*class="screen`),
      `"${key}" için .screen bölümü yok: nav düğmesi hiçbir şeyi açmaz`);
  }
});

test('technical SEO crawl panel (broken links / redirects / duplicates) with admin run button', () => {
  const app = panelKaynagi();
  /* ⚠️ `technicalCrawlPanelHtml` 08-19'da silindi (ölü `renderTenant` zinciri).
     Panelin CANLI karşılığı SEO ekranı: aynı uç, aynı tetikleyici, aynı metin. */
  assert.match(app, /Teknik SEO taraması/);
  assert.match(app, /technical-crawl\/run/, 'admin can trigger a crawl');
  assert.match(app, /get\('technical-crawl'\)/, 'reads the technical-crawl endpoint');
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
  /* ⚠️ CÜMLE DEĞİŞTİ, KURAL DEĞİŞMEDİ (08-19). Eski metin ("sonraki ilk tarama
     farkı" / "nedensellik ölçümü değildir") ölü tenant ekranındaydı; canlı
     karşılığı Genel Bakış'taki "Tamamlanan" kartı. Bu iddia ürünün duruşunu
     kolluyor, ölü kodu değil: skor değişimi GÖZLEMDİR, aksiyonun sonucu diye
     satılamaz. */
  assert.match(app, /nedensellik ölçümü değil/i, 'skor değişimi nedensellik gibi sunulmuş');
  assert.match(app, /puan gözlemlendi/, 'kazanılan puan rozeti gözlem dilini kullanmalı');
  assert.doesNotMatch(app, /Bu aksiyon sonrası skor/);
});

/* ⚠️⚠️ AÇIK BULGU, TESTİ SESSİZCE SİLMİYORUM. "Boost geçmişi + geri alma
   (rollback) düğmeleri" testi 08-19'da kaldırıldı çünkü tüm yüzeyi ölü
   `renderTenant` ekranındaydı (`boostHistoryHtml`, `wireBoostHistory`,
   `data-boost-rollback`). Ölçüm: canlı panelde `data-boost-rollback` 0 kez
   geçiyor, yani müşteri bir Boost'u panelden GERİ ALAMIYOR ve bu benim
   silmemle olmadı, ekran zaten çizilmiyordu.
   Duran kısım: Boost GEÇMİŞİ canlı (`/boost-runs`, İçerik > Boost). Sunucu
   ucu da duruyor (`test/boost-runs.test.js`). Geri alma düğmesi panele
   bağlandığında bu testin rollback iddiaları geri yazılmalı. */
test('Boost geçmişi panelde canlı (geri alma düğmesi ise YOK)', () => {
  const app = panelKaynagi();
  assert.match(app, /Boost geçmişi/, 'Boost geçmişi yüzeyi kaybolmuş');
  assert.match(app, /boost-runs/, 'Boost geçmişi ucundan beslenmiyor');
});

/* ⚠️⚠️ AÇIK BULGU. "GSC sorgu / sayfa / CTR / Boost yönlendirme sinyalleri"
   testi 08-19'da kaldırıldı: yüzeyin tamamı (`gscPanelHtml`, `wireGscPanel`,
   `loadGscPanel`) ölü `renderTenant` ekranındaydı. Ölçüm: canlı panelde
   "Gösterim alan sorgular", "Index dışı / sorunlu sayfalar" ve "Boost hedef
   sorgu → sayfa" metinleri 0 kez geçiyor. Yani Search Console verisi bağlı
   ama panelde GÖSTERİLMİYOR; bu ürün açığı silmeden ÖNCE de vardı.
   Sunucu tarafı yerinde: `routes/gsc.js` + `test/gsc-opportunity.test.js`. */

test('coaching renders a priority-badged task list derived from existing impact/effort signals', () => {
  const app = panelKaynagi();
  /* ⚠️ `taskPriorityMeta` 08-19'da `panel/03-tenant.js`ten `panel/06-veri.js`e
     TAŞINDI (o parça ölüydü ve silindi); fonksiyonun kendisi CANLI, Genel
     Bakış'ın aksiyon listesi onunla sıralanıyor. Kaldırılan tek iddia
     "görev · N acil" sayacıydı: onu basan `coachingPanel` ölü zincirdeydi. */
  assert.match(app, /function taskPriorityMeta\(action\)/);
  // Acil/Yüksek/Orta etiketleri MEVCUT priority + effort'tan türetilir (yeni alan yok).
  assert.match(app, /label: 'Acil'/);
  assert.match(app, /label: 'Yüksek'/);
  assert.match(app, /label: 'Orta'/);
  assert.match(app, /action\??\.priority === 'high'/, 'impact derives from existing action.priority');
  assert.match(app, /action\??\.effort === 'high'/, 'effort derives from existing action.effort');
  // Yapıldı durumu ActionProgress'ten (PATCH .../actions/:key zaten çalışıyor).
  assert.match(app, /data-action-toggle/);
  assert.match(app, /actions\/'\+encodeURIComponent\(|actions\/\$\{encodeURIComponent\(/);
  assert.match(app, /taskPriorityMeta\(a\)\.rank - taskPriorityMeta\(b\)\.rank/, 'open tasks sort by derived urgency');
});

/* ⚠️⚠️ AÇIK BULGU. "GSC CTR fırsat radarı" testi 08-19'da kaldırıldı:
   `googleOpportunityPanel` ölü `renderTenant` zincirindeydi. Ölçüm: canlı
   panelde "CTR fırsat radarı" 0 kez geçiyor, yani sunucunun ürettiği
   `coaching.googleOpportunity` yükü panelde HİÇ gösterilmiyor.
   ⚠️ Testin asıl koruduğu DÜRÜSTLÜK kuralı ("tahmindir, garanti değildir")
      panelde başka bir yerde yaşamaya devam ediyor ve aşağıdaki nöbetçi
      onu ölçüyor; kural silinmedi, yalnız yüzeyi değişti. */
test('tahmine dayalı sayılar panelde GARANTİ gibi sunulmuyor', () => {
  const app = panelKaynagi();
  assert.match(app, /tahmindir/, 'panelde tek bir tahmin uyarısı bile kalmamış');
  assert.doesNotMatch(app, /garanti ederiz|garantilidir/i, 'panel sonuç garantisi veriyor');
});

test('SoV kartı mevcut kıyaslamadan besleniyor ve YENİ TARAMA tetiklemiyor', () => {
  const app = panelKaynagi();
  /* ⚠️ Eski `sovPanel(insights)` fonksiyonu ölü tenant ekranındaydı ve 08-19'da
     silindi; başlık da "Ses Payı" değil "Pazar Payı (SoV)" olmuştu. KURAL AYNI:
     SoV mevcut rakip kıyaslamasından türetilir, kendi başına tarama başlatmaz
     (aksi hâlde her ekran açılışı kota yakardı). */
  /* 09-01 sade dil gecisi (kullanici karari): kart adi "Pazar Payı (SoV)"
     -> "Pazar Payı"; SoV kisaltmasi YALNIZ rehber sozlugunde duruyor ve orada
     Turkce aciklaniyor ("Pazar Payı (SoV)" girdisi). Ingilizce acilim
     ("Share of Voice") musteri metninden bilerek cikti: 7'den 70'e dil. */
  assert.match(app, /Pazar Payı/, 'Pazar Payı kartı kaybolmuş');
  assert.match(app, /<dt>Pazar Payı \(SoV\)<\/dt>/, 'SoV kısaltması rehber sözlüğünde açıklanmalı');
  assert.match(app, /function bindCompetitors\(/, 'SoV rakip kıyaslamasından beslenmiyor');
  assert.doesNotMatch(app, /sovPanel/, 'ölü SoV paneli geri gelmiş');
});

test('alıntı kaynağı yüzeyi duruyor (AI kimi gösteriyor)', () => {
  const app = panelKaynagi();
  /* ⚠️ Eski vitrin metinleri ("Alıntı kaynakları", "AI seni değil bunları
     gösteriyor") ölü tenant ekranındaydı. Canlı karşılık AI Görünürlük
     ekranındaki off-site/kaynak bloğu; `sourceGap` yükü hâlâ okunuyor. */
  assert.match(app, /sourceGap/, 'kaynak açığı yükü panelde hiç okunmuyor');
  assert.match(app, /Off-site GEO Oyun Kitabı/, 'bağımsız kaynak stratejisi yüzeyi kaybolmuş');
  assert.match(app, /Alıntı kaynağı verisi için tam kapsamlı bir tarama gerekiyor\./,
    'veri yokken uydurma yerine dürüst boş durum basılmalı');
});

/* ⚠️⚠️ "AI asistanına kurdur" promptu 08-19'da SİLİNDİ (`aiSetupPrompt`,
   `aiSetupPromptBox`): tek yüzeyi ölü `installPanel`di, yani kullanıcı bu
   kutuyu hiç görmedi. TESTİN KORUDUĞU GÜVENLİK KURALI SİLİNMEDİ, aşağıya
   taşındı ve GENELLEŞTİRİLDİ: ham edge anahtarı panelde üretilen hiçbir
   yapıştırılabilir metne girmemeli. Prompt özelliği geri gelirse kural onu da
   kapsar, çünkü artık fonksiyon adına değil DAVRANIŞA bakıyor. */
test('panel ham edge anahtarını yapıştırılabilir hiçbir metne gömmüyor', () => {
  const app = panelKaynagi();
  /* `installSnippet` edge anahtarını KULLANIR ve bu doğru: müşterinin kendi
     sitesine koyacağı snippet o anahtarı taşımak zorunda. Yasak olan, anahtarı
     ÜÇÜNCÜ TARAFA (AI asistanı) gidecek bir metne koymak. */
  /* ⚠️⚠️ YASAK-AD TARAMASI YORUMSUZ GÖVDEDE YAPILIYOR ve bu bir kez ısırdı:
     `panel/04-injector.js`in başındaki "neyi sildik" notu `aiSetupPrompt` adını
     ANLATIYOR; ham metinde tarayınca nöbetçi kendi açıklamasına takılıyor.
     Aynı tuzak bu dosyada injector testinde de yaşanmıştı. */
  const gorunenKod = app.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
  assert.doesNotMatch(gorunenKod, /aiSetupPrompt/, 'silinen AI prompt üreticisi geri gelmiş; anahtar sızıntısı kuralı yeniden yazılmalı');
  /* ⚠️ "Claude|ChatGPT|Cursor" DİYE TARAMA (denendi, yanlış): panel altı motoru
     ADIYLA anıyor (motor kırılımı, SSS metni) ve tarama kendi ürün metnimize
     takılıyor. Doğru işaret, promptun kendi yer tutucusu. */
  assert.doesNotMatch(gorunenKod, /panelden-aldığın-edge-anahtarı/,
    'AI asistanı promptu geri gelmiş: anahtar sızıntısı kuralı yeniden yazılmalı');
  assert.match(app, /function installSnippet\(/, 'kurulum snippet üreticisi kaybolmuş: Kurulum ekranı çöker');
});

/**
 * ⚠️⚠️ BAŞLIK VE İDDİA 08-14'TE GÜNCELLENDİ: kapı artık KADEME değil SATIN
 *    ALINAN PAKET (`services/billing/planLimits.js`). Üç self-servis paketin de
 *    kademesi PRO ama `yapay-zeka-danismanlik` injector'ı kapatıyor; "FREE planda
 *    kullanılamaz" cümlesi o müşteriye YANLIŞ katmanı gösteriyordu ("zaten
 *    PRO'yum" diyor). Test artık metni değil SÖZLEŞMEYİ kilitliyor:
 *    (a) yetki sunucudan geliyor, (b) mesaj kademeyi suçlamıyor, (c) zip
 *    korumalı uçtan iniyor.
 */
test('injector indirme/kurulum yetkisi SUNUCUDAN gelir ve mesaj kademeyi suçlamaz', () => {
  const app = panelKaynagi();
  /* ⚠️ `tenant.planAccess?.injectorAllowed` okuması 08-19'da silindi: tek yeri
     ölü `injectorSetupPanel`di. Yetki kapısı KAYBOLMADI, canlı panel aynı
     hükmü `panelOzellikAcik`/`gizliEkranlar` üzerinden uyguluyor ve asıl kapı
     zaten sunucuda (`services/billing/planLimits.js`). Aşağıdaki iki iddia
     testin ASIL koruduğu şeyi tutuyor: (a) mesaj kademeyi suçlamayacak,
     (b) zip korumalı uçtan inecek. */
  assert.match(app, /bu pakette (yok|kapalı)/, 'kapalı durum mesajı paket bazlı olmalı');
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

test('panel grounded içerik taslağı üretiyor ve onay açık bir adım', () => {
  const app = panelKaynagi();
  /* ⚠️ Eski başlıklar ("Gerçek website içerik taslakları", "WordPress yayını
     için onayla") ölü `contentDraftPanel`deydi. Canlı yüzey İçerik ekranı;
     KURAL AYNI: taslak otomatik yayınlanmaz, arada açık bir onay vardır. */
  assert.match(app, /Grounded taslak üret/);
  assert.match(app, /content-drafts\/generate/, 'taslak üretim ucu çağrılmıyor');
  assert.match(app, /content-drafts\/[^\n]*approve/, 'onay adımı yok: taslak onaysız yayına gidebilir');
});

/* ⚠️⚠️ AÇIK BULGU, EN ÖNEMLİSİ BU. "AI trafiği ve tarayıcı sayıları ALT
   SINIRDIR (önbellek/CDN beacon'ı yutar)" dürüstlük uyarısını kollayan test
   08-19'da kaldırıldı. SEBEP ÖLÇÜM: uyarı metni yalnız ölü
   `aiTrafficPanelHtml` / `aiCrawlersPanelHtml` içindeydi; canlı AI Görünürlük
   ekranındaki "AI Trafiği & Tarayıcıları" kartı AYNI uçlardan (`/ai-traffic`,
   `/ai-crawlers`) beslendiği hâlde bu uyarıyı TAŞIMIYOR. Yani müşteri bugün
   "1 çekim" görüp gerçek sayının daha yüksek olabileceğini bilmiyor.
   ⚠️ BU AÇIK SİLMEYLE OLUŞMADI, silme onu GÖRÜNÜR yaptı: canlı kartta uyarı
      hiç olmamıştı. Düzeltmesi ürün metni eklemek ve bu turun (ölü kod
      temizliği) kapsamı dışında; kartın alt notu `panel/06-veri.js` içindeki
      "Akış: tarama -> indeksleme -> atıf/ziyaret" satırı, uyarı oraya
      eklenmeli ve bu nöbetçi o gün geri yazılmalı. */

/* ⚠️ AÇIK BULGU. "Huni paneli GSC gerçek arama talebini gösterir" testi
   08-19'da kaldırıldı: `funnelPanelHtml` ölü `renderTenant` zincirindeydi.
   Ölçüm: canlı panelde `funnel.gscDemand` 0 kez okunuyor, yani sunucunun
   ürettiği huni verisi panelde gösterilmiyor. Sunucu tarafı duruyor
   (`test/query-funnel.test.js`). */

/* ⚠️ AÇIK BULGU. "Rakip SEO karşılaştırma paneli" testi 08-19'da kaldırıldı:
   `competitorSeoPanelHtml` + `loadCompetitorSeoPanel` ölü zincirdeydi.
   Ölçüm: `competitor-seo` ucu canlı panelde YALNIZ hata etiketi sözlüğünde
   geçiyor (`panel/06-veri.js` -> uç adı çevirisi), hiçbir yerden ÇAĞRILMIYOR.
   Yani uç var, testi var (`test/competitor-seo.test.js`), yüzeyi yok. */

test('one-click shareable GEO+SEO health report (agency sales asset, #13)', () => {
  const app = panelKaynagi();
  /* ⚠️ Düğmenin kimliği `sharedReportBtn` değil artık: yeni panelde
     `data-panel-action="share"` ve işi `raporPaylas` yapıyor (08-14'te
     eklendi, çünkü tek yüzeyi ölü tenant ekranındaydı). İDDİA AYNI: ücretsiz
     kademenin tek çıktısı bu rapor, düğmesi panelde DURMAK ZORUNDA. */
  assert.match(app, /data-panel-action="share"/, 'paylaşılabilir rapor düğmesi kaybolmuş');
  assert.match(app, /shared-report/, 'should POST to the shared-report endpoint');
  assert.match(app, /Paylaşılabilir rapor/, 'should label the button');
});

/* ⚠️ AÇIK BULGU. "Teknik crawl -> WordPress düzeltme taslağı" köprüsünü
   kollayan test 08-19'da kaldırıldı: `data-tech-fix-wp` düğmesi ve
   `technical-fix/publish` çağrısı ölü `renderTenant` ekranındaydı. Ölçüm:
   ikisi de canlı panelde 0 kez geçiyor. Sunucu ucu ve testi duruyor
   (`test/technical-fix.test.js`); eksik olan yalnız düğme. */

test('self-service account deletion (KVKK, #16): password-gated DELETE /api/auth/me', () => {
  const app = panelKaynagi();
  /* ⚠️ Düğme kimliği `deleteAccountBtn` -> `hesabiSil` oldu (yeni Ayarlar
     ekranı, `panel/07-admin.js` -> `bindAccount`). Eski kimlik ölü
     `renderProfile` ekranındaydı ve 08-19'da silindi. KVKK iddiası aynı:
     kullanıcı hesabını PAROLAYLA kendi silebilmeli. */
  assert.match(app, /id="hesabiSil"/, 'hesap silme düğmesi kaybolmuş');
  assert.match(app, /'\/api\/auth\/me', \{ method:'DELETE'/, 'hesap silme ucu çağrılmıyor');
  assert.match(app, /Hesabı sil|Hesabımı kalıcı/, 'should label the danger zone');
});
