/* ═══════════ PANEL KAYNAĞI · PARÇA 0/9 · ÇEKİRDEK ═══════════
   Jeton/rota/api katmanı, biçim yardımcıları, tema, toast, "e-postanı doğrula" şeridi, paket etiketi.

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
/* `studio` EKLENDİ: Content Studio'nun derin bağlantısı. Desende olmazsa panel
   içinden `/studio`ya giden bağlantı SPA rotası sayılmaz ve tam sayfa gezinme
   yapar; ikizleri `server.js` appShell listesi ve `landing/next.config.ts`. */
const APP_ROUTE_PATTERN = /^\/(?:login|register|forgot-password|resend-verification|verify-email|reset-password|dashboard|admin|billing|tenant|kurulum|studio)(?:\/|$)/;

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

async function api(path, { method = 'GET', body, auth = true, credentials = 'same-origin', _retry = false } = {}) {
  /* ⚠️⚠️ DEMO KİPİ: `/demo` adresinde istek AĞA HİÇ ÇIKMIYOR, kurgu veriyle
     karşılanıyor (`08h-demo.js`). Kesme noktası bilerek TEK: panelin bütün
     veri trafiği buradan geçiyor, ikinci bir nokta açılırsa ikisi ayrışır.
     ⚠️ `typeof` ile korunuyor, çünkü bu dosya parça sırasında demo
        parçasından ÖNCE geliyor ve tanımsız bir ada doğrudan erişmek
        ReferenceError verir. */
  if (typeof demoKipi !== 'undefined' && demoKipi) {
    return demoYanit(path, { method, body });
  }
  const headers = { 'Content-Type': 'application/json' };
  if (auth && store.token) headers.Authorization = `Bearer ${store.token}`;
  /* ⚠️ `credentials` AÇIKÇA YAZILI, varsayılana güvenilmiyor. Uygulama Bearer
     JWT kullanıyor; çereze bağlı olan yalnız iki OAuth akışı var ve ikisinde de
     akışın TAMAMI çerezin gönderilip alınmasına bağlı: Google bilet takası
     (çerez isteğe GİDİYOR) ve Search Console bağlantısı (çerez cevaptan
     ALINIYOR, sonra Google dönüşünde okunuyor). `same-origin` zaten `fetch`in
     varsayılanı; yazılı olması, ileride bir kütüphane/politika değişikliğinin
     ikisini birden sessizce kırmasını engelliyor. */
  const res = await fetch(path, { method, headers, credentials, body: body ? JSON.stringify(body) : undefined });
  let data = null;
  try { data = await res.json(); } catch { /* boş gövde olabilir */ }
  /* ⚠️ KOD İKİ YERDE OLABİLİR: errorHandler kodu `trace.details.code` altına
     yazıyor, düz `data.code` DEĞİL. Yalnız `data.code` okunduğu sürece
     `err.code` her zaman null kalıyordu ve arayan taraf 403'ün sebebini
     (doğrulanmamış e-posta mı, yetki reddi mi) ayırt edemiyordu.
     ⚠️ 401 DALINDAN ÖNCE okunuyor, gerekçesi hemen aşağıda. */
  const hataKodu = data?.code || data?.trace?.details?.code || null;
  /* ⚠️⚠️ HER 401 "OTURUM SÜRESİ DOLDU" DEĞİL. Parola/kod isteyen üç uç
     (`POST /auth/change-password`, `POST /auth/2fa/disable`, `DELETE /auth/me`)
     YANLIŞ GİRDİDE de 401 dönüyor ve sebebi ayırt edilebilir bir kodla
     söylüyor; `routes/auth.js` bunu bilinçli bir özellik olarak anlatıyor.
     Kod okunmadan `store.clear()` çalıştığı için ölçülen sonuç şuydu:
       • Mevcut parolasını yanlış yazan kullanıcı oturumundan TAMAMEN atılıyor
         ve gerçek sebebi ("mevcut parola hatalı") hiç görmüyordu.
       • Hesabını silmek isteyen kullanıcı hem silemiyor hem atılıyordu.
     Bu kodlarda kimlik GEÇERLİ, yanlış olan GİRDİ: oturum temizlenmiyor, hata
     normal hata yoluna bırakılıyor ve çağıran kendi `toast`unu basıyor.
     ⚠️ `PASSWORD_NOT_SET` bugün 409 dönüyor, yani buraya hiç düşmüyor; listede
        durması ileride durum kodu değişirse aynı tuzağın geri gelmemesi için. */
  const girdiHatasi = hataKodu === 'PASSWORD_REQUIRED'
    || hataKodu === 'INVALID_2FA'
    || hataKodu === 'PASSWORD_NOT_SET';
  if (res.status === 401 && auth && !girdiHatasi) {
    // Süresi dolan access token'ı bir kez sessizce yenile + isteği tekrar dene.
    if (!_retry && store.refreshToken && await tryRefreshToken()) {
      return api(path, { method, body, auth, credentials, _retry: true });
    }
    store.clear(); navigate('/login', { replace: true }); throw new Error('Oturum süresi doldu, tekrar giriş yapın.');
  }
  if (!res.ok) {
    const error = new Error(data?.message || `İstek başarısız (HTTP ${res.status})`);
    error.status = res.status;
    error.code = hataKodu;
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
/**
 * PAKET SÜRESİ DOLDU ŞERİDİ.
 *
 * ⚠️⚠️ NEDEN VAR (08-20). Banka kartı yinelenen çekim için saklanamıyor, yani
 *    tek çekimle ödeyen müşteride otomatik yenileme YOK. Süre dolduğunda plan
 *    sessizce FREE'ye düşüyordu: kısıtlar devreye giriyor ama panelde
 *    HİÇBİR YERDE sebebi yazmıyordu. Müşteri "panel bozuldu" sanıyordu.
 *
 * ⚠️ ŞERİT DOĞRULAMA ŞERİDİYLE AYNI KALIPTA (zeminsiz, `pointer-events:none`,
 *    yalnız bağlantı tıklanabilir). Gerekçelerin tamamı `dogrulamaUyarisi`
 *    başlığında; ikisi ayrışırsa aynı ekranda iki farklı görsel dil çıkar.
 * ⚠️ İKİSİ AYNI ANDA ÇIKABİLİR ve alt alta binmemeleri gerekiyor: bu şerit
 *    doğrulama şeridi varsa onun ÜSTÜNE oturuyor.
 * ⚠️ YALNIZ `ONE_TIME` + süresi dolmuş: abonelikte durumu iyzico yürütüyor,
 *    elle atanmış planda süre yok. Yanlış hesaba "süren doldu" demek,
 *    ödemesi devam eden müşteriyi paniğe sokardı.
 */
function paketSuresiUyarisi(ws) {
  if (document.getElementById('paketSuresiSeridi')) return;
  if (!ws || ws.planSource !== 'ONE_TIME' || !ws.planPaidUntil) return;
  if (new Date(ws.planPaidUntil).getTime() > Date.now()) return;

  const s = document.createElement('div');
  s.id = 'paketSuresiSeridi';
  s.setAttribute('role', 'status');
  const alt = document.getElementById('dogrulamaSeridi') ? 44 : 0;
  s.style.cssText = 'position:fixed;left:0;right:0;bottom:' + alt + 'px;z-index:60;pointer-events:none;'
    + 'display:flex;flex-wrap:wrap;gap:10px;align-items:center;justify-content:center;'
    + 'padding:12px 16px;color:#ff6b6b;font-size:13px;';
  s.innerHTML = 'Paketinin süresi doldu, hesabın ücretsiz kademede. Otomatik tarama, rakip takibi ve yapısal sinyal yayını kapalı.'
    + ' <a href="#" data-screen="billing" style="pointer-events:auto;color:#ff6b6b;text-decoration:underline;font-weight:600">Paketi yenile</a>';
  document.body.appendChild(s);
}

/** Şerit gereksizse kaldırır (yenileme sonrası aynı turda). */
function paketSuresiUyarisiniKaldir() {
  const s = document.getElementById('paketSuresiSeridi');
  if (s) s.remove();
}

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
/* ═══ ADRESI TAMAMLA (2026-09-21, Postel yasasi turu) ═══
   "Gonderirken muhafazakar, alirken hosgorulu ol." Musteri adres alanina
   dogal olarak "siteniz.com" yaziyor; sema yazmak bir kullanici isi degil,
   bizim isimiz.

   UYARI BU YARDIMCI VARDI VE TEK KOPYA OLMALI. `panel/06-veri.js` icinde
      `sdAdresiTamamla` diye ayni is ikinci kez yazilmisti; bu depoda
      "tek kural iki yerde" sinifi defalarca soruna donustu. Yeni bir
      adres alani eklerken BUNU cagir.
   UYARI `type="url"` KULLANMA. Tarayicinin kendi dogrulamasi semasiz girdiyi
      reddediyor ve kullaniciya "Lutfen bir URL girin" diye anlamsiz bir
      balon gosteriyor; kisi neyin yanlis oldugunu anlamiyor. Bunun yerine
      `type="text" inputmode="url"` + bu yardimci.
   UYARI Protokol-goreli adres ("//site.com") de kabul ediliyor; kopyala
      yapistirda cikiyor.
   UYARI bu yoruma ters tirnak koyma. */
function adresiTamamla(ham) {
  const v = String(ham || '').trim();
  if (!v) return '';
  if (/^https?:\/\//i.test(v)) return v;
  if (/^\/\//.test(v)) return 'https:' + v;
  return 'https://' + v.replace(/^\/+/, '');
}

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
  /* ⚠️⚠️ DEMO KİPİ: bu `api()` DEĞİL, ham `fetch`. Demo katmanı yalnız
     `api()`yi kesiyor, yani burası kesilmeseydi istek GERÇEK sunucuya gider
     ve ziyaretçi 401 alırdı (nöbetçi testin bulduğu açık, 2026-10-01).
     İndirme demoda kapalı: dosya gerçek hesabın verisi olurdu. */
  if (typeof demoKipi !== 'undefined' && demoKipi) throw demoKapali('İndirme demoda kapalı.');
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
      DURUYOR: "yeni site ekle" akışında panel içinden açılabiliyor.
      Kaldırılan tek şey KAYIT akışının sonundaki bekleme ekranı.
   ⚠️⚠️ `pollOnboardingStatus` 08-19'da SİLİNDİ ve bu satır o gün düzeltildi.
      Yukarıdaki eski not onu "hâlâ kullanılıyor" diye koruyordu; ölçüm bunun
      tersini söyledi: fonksiyona TEK referans kendi `setTimeout` kuyruğuydu,
      yani yoklamayı başlatan hiçbir çağrı yoktu. Zincirdeki `loadTenants` /
      `loadOperations` da aynı gün silinen eski dashboard'a aitti.
      Yoklama geri istenirse `kurulumIzleyicisiniYaz` hattına bağlanmalı.
   ⚠️ İKİZ: bu liste `public/odeme.js` -> `SIHIRBAZ_ADIMLARI` ile elle senkron
      tutuluyor (iki sayfa hiçbir modül paylaşmıyor). Birini değiştiren
      diğerini de değiştirmek zorunda. */
const WIZARD_STEPS = ['Site', 'İşletme', 'Rakipler', 'Kurulum'];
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
  /* 'kredi' | 'banka' — ödeme adımındaki kart tipi seçimi. Varsayılan kredi
     kartı: abonelik yenilemeyi iyzico üstleniyor, müşteri her ay elle
     yenilemek zorunda kalmıyor. Banka kartı bilinçli bir tercih. */
  kartTipi: 'kredi',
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
  'signup', 'step', 'odendi', 'paket', 'odemeBekliyor', 'kartTipi',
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

/* UYARI SEMA TAMAMLAMA BURADA TEKRARLANMIYOR: `adresiTamamla` tek kaynak.
   Bu islev ondan FARKLI bir is yapiyor (hash temizleme + sondaki egik cizgiyi
   atma); ikisi ayri katman, ama sema mantigi tek yerde. */
function normalizeWizardUrl(value) {
  const url = adresiTamamla(value);
  if (!url) return '';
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

/* ═══════════ HİZMET KAPSAMI ═══════════
   ⚠️⚠️ "ANA KONUM" ARTIK İL ZORUNLU DEĞİL (2026-09-08 kullanıcı isteği:
      "işletme Türkiye geneli de olabilir, il il olmamalı"). Alan serbest metin
      ve ZORUNLUYDU; ülke geneli çalışan bir marka sahip olmadığı bir il yazmak
      zorunda kalıyordu. Sonuç kozmetik değildi: girilen il sorgu şablonlarına
      giriyor ve marka, kimsenin o şekilde aramadığı yerel sorgularla
      ölçülüyordu.
   ⚠️ ALAN ZORUNLU KALDI, seçenek eklendi. İsteğe bağlı yapmak "ülke geneli"
      ile "boş bıraktım" ayrımını yine yok ederdi; kullanıcı bilinçli bir seçim
      yapmalı. Sunucu iki değeri ayrı tutuyor
      (`services/geo/hizmetKapsami.js`).
   ⚠️ SEÇENEK LİSTEDE İLK SIRADA: en sık atlanan durum o ve datalist sıraya
      göre öneriyor.
   ⚠️ Liste KAPALI DEĞİL (`datalist`): 81 ilin hepsini yazmak yerine sık
      kullanılanlar öneriliyor, kullanıcı kendi ilini yazabiliyor. Sektör
      alanıyla aynı desen. */
const ULKE_GENELI_ETIKETI = 'Türkiye geneli';
const KONUM_ONERILERI = [
  ULKE_GENELI_ETIKETI,
  'İstanbul', 'Ankara', 'İzmir', 'Bursa', 'Antalya', 'Adana', 'Konya',
  'Gaziantep', 'Mersin', 'Kayseri', 'Eskişehir', 'Samsun', 'Trabzon',
  'Denizli', 'Kocaeli', 'Sakarya', 'Diyarbakır', 'Malatya', 'Van', 'Aydın',
];

function wizardKonumField() {
  return `<div class="frow"><label class="fl">Hizmet kapsamı</label>
    <input name="city" type="text" list="wizardKonumOptions" required value="${esc(onboardingWizard.city)}" placeholder="Türkiye geneli veya bir il" autocomplete="off" class="input">
    <datalist id="wizardKonumOptions">${KONUM_ONERILERI.map((k) => `<option value="${esc(k)}"></option>`).join('')}</datalist>
    <div class="hint">Belirli bir ilde hizmet vermiyorsanız "Türkiye geneli" seçin; sorgularınız o zaman yerel değil ulusal ölçülür.</div></div>`;
}

function wizardSectorField() {
  return `<div class="frow"><label class="fl">Sektör</label>
    <input name="sector" type="text" list="businessSectorOptions" required value="${esc(onboardingWizard.sector)}" placeholder="Seçin veya sektörünüzü yazın" autocomplete="off" class="input">
    <datalist id="businessSectorOptions">${BUSINESS_SECTORS.map((sector) => `<option value="${esc(sector)}"></option>`).join('')}</datalist>
    <div class="hint">Listede yoksa kendi sektörünüzü yazabilirsiniz.</div></div>`;
}

// Hesap adımı (signup mode — register = onboarding'in 1. adımı, step 0). prototype-onboarding step 1.
/* ═══════════ GOOGLE İLE DEVAM ET ═══════════
   ⚠️⚠️ ANAHTAR YOKSA DÜĞME HİÇ ÇİZİLMİYOR. Bayrak `document.body`nin
      `data-google-auth` özniteliğinden geliyor; sunucu açılışta "1"/"0"
      basıyor (`server.js` → `serveVersionedHtml`). Düğmeyi koşulsuz çizip
      tıklanınca 503 göstermek, bu deponun defalarca temizlediği "çalışmayan
      düğme" sınıfına yeni bir örnek eklerdi.
   ⚠️ Bayrak SIR DEĞİL: yalnız "bu kurulumda Google girişi açık mı" diyor.
      İstemci kimliği ve redirect URI istemciye HİÇ gitmiyor. */
function googleGirisiAcik() {
  return document.body?.dataset?.googleAuth === '1';
}

/* ═══════════ ETKİN AI MOTORLARI ═══════════
   ⚠️⚠️ SAYIYI PANEL BİLMİYOR, SUNUCU BİLDİRİYOR. Panel yedi ayrı yerde "6
      motor" yazıyordu; canlıda ölçülen gerçek sayı 8'di ve SSS'teki motor
      LİSTESİ de yanlıştı (Copilot vardı, iki Google yüzeyi yoktu). Etkin küme
      anahtarlara bağlı (`getEnabledEngines`), yani istemcide sabitlenemez:
      bir anahtar çekilince motor sessizce düşüyor ve sabit sayı o anda YALAN
      oluyor. Bayrak `<body data-motorlar>` üzerinden geliyor
      (`server.js` → `serveVersionedHtml`), Google bayrağıyla aynı kanal.
   ⚠️ Liste BOŞSA sayı hiç yazılmıyor: "0 motorda ölçüyoruz" demektense
      sayısız cümle kurmak dürüst olan. */
function aktifMotorlar() {
  const ham = document.body?.dataset?.motorlar || '';
  return ham ? ham.split('|').filter(Boolean) : [];
}

/** "8 motor" · liste boşsa "AI motorları". */
function motorSayisiMetni() {
  const n = aktifMotorlar().length;
  return n ? `${n} motor` : 'AI motorları';
}

/** "8 AI motorunda" · liste boşsa "AI motorlarında". */
function motorlardaMetni() {
  const n = aktifMotorlar().length;
  return n ? `${n} AI motorunda` : 'AI motorlarında';
}

/* OTONOM SERIT: Komuta, Strateji, Dagitim ve Sohbet ekranlarinin ortak
   alt-sekmesi.

   UYARI: BU DORTLU UST MENUDE ARTIK TEK GIRIS. Menude 11 kalem vardi ve
   1280px altinda ilki kirpiliyordu ("AI Gorunurluk" -> "luk"). Dordu birden
   ayni ise bakiyor: sistemin senin adina ne yaptigi ve onu nasil yonlendirdigin.

   UYARI 2: DORT BOLUM TEK <section> ICINDE BIRLESTIRILMEDI, bilerek. Her ekran
   kendi dosyasinda kendi markup'ini uretiyor ve kendi `data-screen` anahtarina
   sahip; birlestirmek dort dosyayi da yeniden yazmak VE mevcut derin baglantilari
   (adres yolu, tarayici gecmisi, ekran ici kisayollar) kirmak demekti.
   `ovSwitch` basindaki uyari tam bu tuzagi anlatiyor. Serit ayri bir gezinme
   katmani; anahtarlar oldugu gibi duruyor.

   UYARI 3: Tiklama icin YENI dinleyici yok. Baglantilar `data-screen` tasiyor
   ve panelin var olan delege dinleyicisi onlari zaten isliyor. */
function otonomSeridi(aktif){
  var sekmeler = [
    ['komuta',   'Komuta',   '<path d="M12 3v3"/><circle cx="12" cy="12" r="4"/><path d="M12 18v3M3 12h3M18 12h3"/>'],
    ['strateji', 'Strateji', '<circle cx="6" cy="7" r="2.5"/><circle cx="18" cy="7" r="2.5"/><circle cx="12" cy="17" r="2.5"/><path d="M7.6 8.9 11 15M16.4 8.9 13 15M8.5 7h7"/>'],
    ['dagitim',  'Dağıtım',  '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 9h18M8 2.5v3M16 2.5v3"/>'],
    ['sohbet',   'Sohbet',   '<path d="M20.5 12.5c0 4-3.8 7-8.5 7-1 0-2-.15-2.9-.42L4 20.5l1.5-3.6C4.05 15.7 3.5 14.2 3.5 12.5c0-4 3.8-7 8.5-7s8.5 3 8.5 7z"/>'],
  ];
  return '<nav class="oto-serit" aria-label="Komuta bölümleri">'
    + sekmeler.map(function(t){
      var seciliMi = t[0] === aktif;
      return '<a href="#" class="oto-sekme' + (seciliMi ? ' active' : '') + '"'
        + ' data-screen="' + t[0] + '"' + (seciliMi ? ' aria-current="page"' : '') + '>'
        + '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" aria-hidden="true">'
        + t[2] + '</svg>' + t[1] + '</a>';
    }).join('')
    + '</nav>';
}

/* Marka kuralı: Google'ın kendi işareti ve "Google ile devam et" metni.
   ⚠️ Düğme bir `<a>`, `<button>` DEĞİL: akış tam sayfa yönlendirme
      (`GET /api/auth/google` → Google). Form içindeki bir `<button>` yanlışlıkla
      formu gönderirdi. */
function googleDugmesi() {
  if (!googleGirisiAcik()) return '';
  return `
    <a class="btn btn-ghost gbtn" href="/api/auth/google" data-google-giris>
      <svg width="19" height="19" viewBox="0 0 48 48" aria-hidden="true"><path fill="#4285F4" d="M45 24c0-1.6-.1-2.7-.4-4H24v7.5h12c-.2 2-1.5 5-4.4 7l6.8 5.3C42.4 36.2 45 30.6 45 24z"/><path fill="#34A853" d="M24 46c5.9 0 10.9-2 14.5-5.3l-6.8-5.3c-1.9 1.3-4.4 2.2-7.7 2.2-5.9 0-10.9-3.9-12.7-9.2l-7 5.4C7.9 41 15.4 46 24 46z"/><path fill="#FBBC05" d="M11.3 28.4c-.5-1.4-.8-2.9-.8-4.4s.3-3 .7-4.4l-7-5.4C2.8 17.2 2 20.5 2 24s.8 6.8 2.3 9.8l7-5.4z"/><path fill="#EA4335" d="M24 10.5c3.3 0 5.5 1.4 6.8 2.6l5.9-5.8C33.1 4 28.9 2 24 2 15.4 2 7.9 7 4.3 14.2l7 5.4C13.1 14.4 18.1 10.5 24 10.5z"/></svg>
      Google ile devam et
    </a>
    <div class="gsep" aria-hidden="true"><span>ya da</span></div>`;
}

function accountStepContent() {
  return `<div class="whead"><h1>Hesabını oluştur</h1><p>2 dakikada işletmenin AI motorlarındaki görünürlüğünü ölçmeye başla.</p></div>
  ${googleDugmesi()}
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
    <!-- DOKUNMA HEDEFI: kutu 13x13 piksel cizuliyordu (tarayici varsayilani) ve
         kaydolmak icin ZORUNLU. iPhone 13'te olculdu; kilavuz 44px.
         Kutu 20px'e cikarildi, etiketin dikey dolgusu satiri 44px'e tasiyor.
         Etiketin tamami tiklanabilir oldugu icin gercek hedef alan satirin
         kendisi; buyuten sey dolgu, kutunun boyu degil. -->
    <label style="display:flex;align-items:flex-start;gap:10px;font-size:12px;color:var(--sub);margin:4px 0 0;padding:9px 0;line-height:1.45;cursor:pointer;min-height:44px;box-sizing:border-box;"><input type="checkbox" name="consent" style="width:20px;height:20px;margin-top:0;flex-shrink:0;accent-color:var(--accent);"> <span><a href="/sozlesme" target="_blank" class="flink">Kullanım Şartları</a>'nı okudum, kabul ediyorum.</span></label>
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

  /* ═══════════ ADIM RAYI (tasarım referansı C) ═══════════
     Referansın sihirbazı üç sütun: adım listesi · içerik · önizleme. Liste
     DİKEY ve her adım daire + başlık + ALT DEĞER taşıyor (seçilen şey), yani
     kullanıcı geri dönmeden ne girdiğini görüyor.

     ⚠️⚠️ ÖNİZLEME SÜTUNU YAPILMADI, BİLEREK. Referansta o panel ajanın
        kurallarının canlı özetini gösteriyor; bizim sihirbazımızda kurulan şey
        bir kural seti değil, bir site kaydı. Özetlenecek bir şey uydurmak
        ekrana boş bir kutu koymak olurdu. Kapsam dışı bırakma kaydı
        docs/referans/panel-tasarim/README.md bölüm G'de.
     ⚠️ ALT DEĞERLER GERÇEK DURUMDAN, metin uydurulmuyor: girilmemiş bir adımın
        alt satırı HİÇ çizilmiyor (boş bir satır "girildi ama boş" izlenimi
        verirdi).
     ⚠️ SINIFLAR DEĞİŞMEDİ (`.onb-stepper` / `.stp` / `.sd` / `.sl`): mevcut
        kurallar ve nöbetçiler bu adlara bakıyor; değişen düzen, sözleşme
        değil. Eklenen tek sınıf alt değer (`.sv`) ve grup başlığı. */
  const altDeger = (label) => {
    const w = onboardingWizard;
    if (label === 'Site') return w.normalizedUrl || w.url || '';
    if (label === 'İşletme') return [w.businessName, w.sector].filter(Boolean).join(' · ');
    if (label === 'Rakipler') {
      const n = Array.isArray(w.selectedCompetitorUrls) ? w.selectedCompetitorUrls.length : 0;
      return n ? `${n} rakip seçildi` : '';
    }
    if (label === 'Ödeme') return w.odendi ? 'Ödendi' : (w.paket ? String(w.paket) : '');
    return '';
  };

  const aktifSira = labels.findIndex((_, i) => durumHesapla(i) === 'active');
  return `<div class="onb-ray">
    <div class="onb-ray-bas">Kurulum</div>
    <div class="onb-stepper">
    ${labels.map((label, idx) => {
      const durum = durumHesapla(idx);
      const cls = durum ? ` ${durum}` : '';
      const inner = durum === 'done' ? '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"><path d="m5 12 5 5 9-11"/></svg>' : (idx + 1);
      const deger = durum === 'done' ? altDeger(label) : '';
      return `<div class="stp${cls}"><span class="sd">${inner}</span><span class="stx"><span class="sl">${esc(label)}</span>${
        deger ? `<span class="sv">${esc(deger)}</span>` : ''
      }</span></div>`;
    }).join('')}
    </div>
    <div class="onb-ray-dip">Adım ${aktifSira >= 0 ? aktifSira + 1 : 1} / ${labels.length}</div>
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

/**
 * Kullanıcı ÜCRETSİZ kademede mi? (`/api/auth/me` yanıtından)
 *
 * ⚠️⚠️ YALNIZ KESİN OLARAK `FREE` GÖRÜNCE TRUE. Plan okunamadıysa (uç patladı,
 *    alan yok, henüz yüklenmedi) FALSE dönüyor, yani kapı KAPANMIYOR.
 *    Yön bilerek böyle seçildi ve iki hatanın bedeli asimetrik: ödeyen
 *    müşteriye satın aldığı yüzeyi göstermemek gerçek bir zarar ve destek
 *    çağrısı üretir; ücretsiz kullanıcının geçici bir veri arızasında
 *    kullanamayacağı bir kartı görmesi ise yalnız gürültü.
 * ⚠️ `plan` İÇ KADEME (FREE/PRO/AGENCY), müşteriye gösterilen paket adı DEĞİL
 *    (`paketEtiketi` notuna bak). Kapı için doğru alan bu.
 */
function ucretsizPlanMi(me) {
  const u = (me && me.user) || me || null;
  const ws = (u && u.workspace) || (me && me.workspace) || null;
  const plan = String((ws && ws.plan) || '').toUpperCase();
  return plan === 'FREE';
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

/**
 * Sihirbaz üst çubuğundaki logonun adresi.
 *
 * ⚠️⚠️ TEK KAYNAK, BİLEREK. Bu değer İKİ YERDE kullanılıyor: `onboardingWizardShell`
 *    (kabuğun ilk boyaması) ve `wireOnboardingWizard` (her adım geçişinde
 *    tazeleme). Kabuk BİR KEZ basılıyor, adım geçişleri yalnız
 *    `#onboardingWizard` içeriğini çiziyor; yani iki yer de gerekli. İfade
 *    kopyalanırsa biri güncellenip diğeri unutulur ve logo adımlara göre
 *    yanlış yere gider, üstelik sessizce.
 *
 * İKİ HÂL, AYRIM AKIŞ TÜRÜNDE (adım numarasında DEĞİL):
 *   `/`          KAYIT AKIŞI (`signup`): tüm adımlar, ödeme ekranı dahil.
 *   `/dashboard` PANELDEN AÇILAN "Siteni ekle" akışı (`signup=false`).
 *
 * ⚠️⚠️ KAYIT AKIŞI NEDEN ANA SAYFA (09-03 kullanıcı kararı, iki turda oluştu:
 *    önce "ödeme ekranından okamiye tıklayınca dashboarda atıyor bu olmasın",
 *    sonra "diğer kısımlarda da olmamalı"). Marka logosuna basan kişi ana
 *    sayfayı bekliyor; kurulumun ortasında panele fırlamak sürpriz. Bu, 08-14
 *    kararının (koşulsuz `/dashboard`) BİLİNÇLİ olarak geri alınmasıdır.
 *
 * ⚠️⚠️ "SİTENİ EKLE" AKIŞI NEDEN AYRIK VE NEDEN DEĞİŞTİRİLMEMELİ. O akışı
 *    panelden açan kullanıcı ZATEN uygulamanın içinde; logoyu `/`ye
 *    yollamak onu pazarlama sitesine atıp geri getirtmek olurdu. Üstelik
 *    08-15'te ölçüldü: o akışta adımlarda çıkış düğmesi yok (kullanıcı
 *    kaldırttı) ve logo panele dönmenin TEK yolu; sihirbaz kendi adresine
 *    taşındıktan sonra F5 de kaçış olmaktan çıktı. `test/sihirbaz-kendi-adresi.js`
 *    KAFES KORUMASI testleri bunun karşılığı.
 *
 * ⚠️⚠️ LOGO HER İKİ AKIŞTA DA BAĞLANTI KALMAK ZORUNDA, tıklanamaz yapılamaz.
 *    Ödeme ekranında 09-03'te "Sonra ödeyeceğim" çıkışı eklendi, yani orada
 *    artık ikinci bir kapı var; ama "Siteni ekle" akışında hâlâ tek kapı bu.
 *
 * ⚠️ Hesap adımında (step 0) da `/`: henüz token yok, `/dashboard` zaten girişe
 *    düşerdi. Kural akış türüne bağlandığı için bu kendiliğinden doğru çıkıyor;
 *    ayrı bir `step` kontrolü GEREKMİYOR, eklemeyin.
 */
function onbLogoAdresi() {
  return onboardingWizard.signup ? '/' : '/dashboard';
}

function onboardingWizardShell() {
  /* Signup (tam sayfa) → üst bar (Okami + Giriş yap + tema). Tenant (dashboard içi) → bar yok.
     ⚠️ LOGO ADRESİNİN ÜÇ HÂLİ VE GEREKÇELERİ `onbLogoAdresi()` İÇİNDE (09-03'te
        oraya taşındı; ifade burada ve `wireOnboardingWizard` içinde kopya
        duruyordu, ayrışma riskiydi).
     ⚠️⚠️ KABUK BİR KEZ BASILIYOR (adım geçişleri yalnız #onboardingWizard
        içeriğini çiziyor), o yüzden buradaki değer YALNIZ ilk boyama için
        doğru; her turda tazeleyen kod wireOnboardingWizard içinde. Kimlik
        (onbLogo) o yüzden var. */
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
  const logo = `<a id="onbLogo" href="${onbLogoAdresi()}" aria-label="Okami" style="display:flex;align-items:center;"><img src="/img/logo-okami-light.svg" alt="Okami" width="79" height="30" style="height:30px;width:auto;display:block;"></a>`;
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

