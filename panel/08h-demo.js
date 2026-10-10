/* ═══════════ PANEL KAYNAĞI · PARÇA 8h · DEMO KİPİ ═══════════
   `/demo` adresinde GERÇEK panelin kendisi çalışır; yalnızca veri katmanı
   kesilir. Ekran görüntüsü galerisi ya da ikinci bir tasarım YOK.

   ⚠️⚠️ TEK KESME NOKTASI `api()`. Panelin bütün veri trafiği (103 çağrı yeri)
      `00-cekirdek.js` içindeki o fonksiyondan geçiyor; demo oraya tek satırla
      giriyor. İkinci bir kesme noktası açarsan ikisi ayrışır.
      ⚠️ `api()` DIŞINDA İKİ HAM `fetch` VAR ve ikisi de demoda hiç
         çağrılmıyor: `/api/auth/refresh` (oturum yenileme, demoda oturum
         yok) ve `insights/.../export` (CSV indirme, demoda kapalı).
         Yeni bir ham `fetch` eklenirse demo onu KESEMEZ ve istek gerçek
         sunucuya gider; nöbetçi test bunu kolluyor.

   ⚠️⚠️ DEMO SUNUCUYA HİÇ İSTEK ATMAZ. Sahte jeton ağa çıkmaz; çıksa bile
      sunucu 401 döner. Yani demo bir yetki yüzeyi AÇMIYOR, istemci tarafında
      bir maket sürüyor.

   ⚠️ YAZMA EYLEMLERİ: ekranda çalışır, hiçbir şey kaydedilmez, sayfa
      yenilenince sıfırlanır. İKİ İSTİSNA salt okunur ve bu bilinçli:
        · siteye kod yayınlama (müşterinin sitesini değiştirir)
        · ödemeye geçme (iyzico)
      İkisi de demoda `DEMO_KAPALI` ile karşılanıyor.

   ⚠️ YÖNETİM (admin) ve KOMUTA ekranları demoda YOK: ilki operatör arka
      ofisi (kullanıcı listesi, DLQ, banlı IP), ikincisi yayından kaldırılmış
      ve parkta duran bir modül.
*/

/* Demo kipi adresten belirleniyor; sunucu `/demo` için panel kabuğunun
   aynısını serviyor (server.js). */
const DEMO_ADRESI = '/demo';
const DEMO_JETON = 'demo';
const demoKipi = typeof location !== 'undefined'
  && (location.pathname === DEMO_ADRESI || location.pathname.startsWith(DEMO_ADRESI + '/'));

/* ⚠️ Demoda yazılan hiçbir şey kalıcı değil ama AYNI OTURUM İÇİNDE tutarlı
   olmalı: kullanıcı bir aksiyonu "tamamlandı" işaretleyip başka ekrana geçip
   geri döndüğünde işaret duruyor. Sayfa yenilenince sıfırlanıyor (bellekte). */
const demoYazmalar = new Map();

function demoGecikme() {
  /* ⚠️ Yapay gecikme SÜS DEĞİL: anında dönen veri yükleme iskeletlerini
     (skeleton) hiç göstermiyor ve panel "hazır bir resim" gibi okunuyor.
     Gerçek p50'ye yakın bir değer, ölçülen aralığın alt ucu. */
  return new Promise((r) => setTimeout(r, 120 + Math.random() * 180));
}

/** Demoda kapalı eylemler için fırlatılan hata. */
function demoKapali(ne) {
  const e = new Error(ne || 'Bu işlem demoda kapalı. Ücretsiz hesapla deneyebilirsiniz.');
  e.code = 'DEMO_KAPALI';
  e.status = 403;
  return e;
}

/* ——— YOL EŞLEŞTİRME ———
   ⚠️ Kayıt anahtarları DESEN: `:id` herhangi bir segmenti, sorgu dizesi
      yok sayılıyor. Düz dize eşleştirmesi tenant kimliği değiştiği anda
      kırılırdı ve ekran sessizce boş kalırdı. */
function demoYolAnahtari(path) {
  return String(path).split('?')[0].replace(/\/+$/, '');
}

function demoDesenUyar(desen, yol) {
  const d = desen.split('/').filter(Boolean);
  const y = yol.split('/').filter(Boolean);
  if (d.length !== y.length) return false;
  return d.every((p, i) => p === ':id' || p === y[i]);
}

/* ⚠️⚠️ EŞLEŞMEYEN YOL SESSİZ KALMAZ. Kayıt eksikse ekran boş çiziliyor ve
   hiçbir yerde hata görünmüyor; demo "yazılım bozuk" izlenimi veriyor.
   Eksikler burada toplanıyor ve nöbetçi test panelin çağırdığı her yolun
   kaydı olduğunu kolluyor. */
const demoEksikler = [];
if (typeof window !== 'undefined') window.__demoEksik = demoEksikler;

function demoCoz(path, method) {
  const yol = demoYolAnahtari(path);
  const kayit = DEMO_KAYITLAR.find((k) => (k.method || 'GET') === method && demoDesenUyar(k.yol, yol));
  if (!kayit) {
    const iz = method + ' ' + yol;
    if (!demoEksikler.includes(iz)) demoEksikler.push(iz);
    return undefined;
  }
  return typeof kayit.veri === 'function' ? kayit.veri(yol) : kayit.veri;
}

/** `api()` bunu çağırıyor; `undefined` dönerse kayıt yok demektir. */
async function demoYanit(path, { method = 'GET', body } = {}) {
  await demoGecikme();
  const yol = demoYolAnahtari(path);

  /* Dışarı dokunan iki eylem: ekranı görünür, düğmesi kapalı. */
  if (DEMO_KAPALI_YOLLAR.some((d) => demoDesenUyar(d.yol, yol) && (d.method || 'POST') === method)) {
    throw demoKapali();
  }

  if (method !== 'GET') {
    /* Yazma: sahte başarı. Gövde bellekte tutuluyor ki aynı oturumda
       geri dönünce değişiklik görünsün. */
    demoYazmalar.set(method + ' ' + yol, body || {});
    const ozel = DEMO_YAZMALAR[method + ' ' + yol];
    return ozel ? (typeof ozel === 'function' ? ozel(body) : ozel) : { error: false, ok: true };
  }

  const veri = demoCoz(path, method);
  if (veri === undefined) return { error: false };
  return JSON.parse(JSON.stringify(veri));
}

/* ——— DEMODA KAPALI EYLEMLER ———
   ⚠️ İkisi de DIŞARI dokunuyor: biri müşterinin sitesini değiştiriyor,
      öteki ödeme sağlayıcısını açıyor. Listeye ekleme yaparken ölçüt bu
      olsun; "riskli görünüyor" değil, "panelin dışına çıkıyor". */
const DEMO_KAPALI_YOLLAR = [
  { yol: '/api/v1/edge/publish' },
  { yol: '/api/v1/billing/checkout' },
  { yol: '/api/v1/billing/subscribe' },
];

/* ——— YAZMA YANITLARI ———
   Çoğu yazma için `{ok:true}` yetiyor; burada yalnız çağıranın DÖNEN VERİYİ
   okuduğu uçlar var. */
const DEMO_YAZMALAR = {
  /* ⚠️⚠️ RAPOR EKRANI DEMODA DA DOLU OLMAK ZORUNDA (2026-10-02). `/api/audit`
     bir POST ve demo her POST'a `{ok:true}` döndürüyor; rapor ekranı o yanıtta
     hiçbir bulgu bulamayıp "bulgu çıkmadı" yazıyordu, yani demoyu gezen
     ziyaretçi ürünün en görünür çıktısını BOŞ görüyordu.
     ⚠️ KURGU BULGULAR GERÇEKÇİ AMA GERÇEK DEĞİL: hiçbiri gerçek bir müşteri
        sitesinden alınmadı (deponun kuralı, kardeş kayıtların notuna bak).
     ⚠️ SKOR 61: demo tenant'ın görünürlük skoruyla (%47) KARIŞTIRILMAMALI,
        bu site HAZIRLIK skoru. İkisini eşitlemek, iki ayrı ölçümü tek sayı
        sanmaya yol açardı. */
  'POST /api/audit': {
    error: false,
    type: 'audit',
    /* ⚠️ `company` alanı YOK, bilerek: `D_MARKA` bu satırdan SONRA tanımlı
       (TDZ) ve adı ikinci kez yazmak kurgu markayı iki kaynağa bölerdi. Rapor
       ekranı bu alanı zaten göstermiyor; alt başlık seçili sitenin adresinden
       geliyor. */
    fetched: true,
    report: { score: 61 },
    kusurlar: { bulgular: [
      { seviye: 'critical', baslik: 'Ana sayfa arama motorlarına kapalı', aciklama: 'Sayfada noindex etiketi var; yapay zekâ motorları sayfayı dizine alamıyor.' },
      { seviye: 'critical', baslik: 'Üç bağlantı ölü', aciklama: 'Hizmetler sayfasındaki üç bağlantı 404 veriyor.' },
      { seviye: 'warning', baslik: 'Görsellerin yarısında alternatif metin yok', aciklama: '18 görselden 9 tanesinde alt metni boş.' },
    ] },
    teknik: { bulgular: [
      { seviye: 'critical', baslik: 'Karışık içerik', aciklama: 'Güvenli sayfada http üzerinden kaynak yükleniyor.' },
      { seviye: 'warning', baslik: 'Sıkıştırma kapalı', aciklama: 'HTML sıkıştırılmadan gönderiliyor; sayfa 2,1 MB.' },
      { seviye: 'warning', baslik: 'Engelleyici betik', aciklama: 'İki betik sayfanın çizilmesini geciktiriyor.' },
      { seviye: 'ok', baslik: 'HTTPS ve HSTS açık', aciklama: '' },
      { seviye: 'ok', baslik: 'Karakter kümesi doğru bildiriliyor', aciklama: '' },
    ] },
    erisilebilirlik: { bulgular: [
      { seviye: 'warning', baslik: 'Etiketsiz form alanı', aciklama: 'İletişim formundaki iki alanın etiketi yok.' },
      { seviye: 'ok', baslik: 'Sayfa dili bildirilmiş', aciklama: '' },
      { seviye: 'ok', baslik: 'Başlık hiyerarşisi tutarlı', aciklama: '' },
    ] },
    seo: { bulgular: [
      { seviye: 'warning', baslik: 'Sayfa açıklaması yok', aciklama: 'Meta açıklama alanı boş; arama sonucunda metni motor seçiyor.' },
      { seviye: 'ok', baslik: 'Başlık uzunluğu uygun', aciklama: '' },
      { seviye: 'ok', baslik: 'Site haritası bulundu', aciklama: '' },
      { seviye: 'ok', baslik: 'Yapısal veri bulundu', aciklama: '' },
    ] },
    erisim: { bulgular: [
      { seviye: 'ok', baslik: 'robots.txt yapay zekâ botlarını engellemiyor', aciklama: '' },
    ] },
  },
};

/* ——— KURGU VERİ KAYITLARI ———
   ⚠️ Şekiller sunucunun KENDİ sözleşmelerinden türetildi
      (`controllers/insightsController.js`, `dashboardController.js`), göz
      kararı değil. Sözleşmeler yer yer "bu ölçüm koşmadıysa alan `null`
      olmalı, `0` DEĞİL" diyor ve panel buna bakıp "bu pakette ölçülmüyor"
      yazıyor; kurgu veri o kuralları çiğnerse demo tam da ürünün karşı
      durduğu şeyi yapar: ölçülmemişi ölçülmüş gibi göstermek.
   ⚠️⚠️ BU YÜZDEN DEMO TENANT'I "TAM ÖLÇÜM KOŞMUŞ" bir müşteri: sekiz motor,
      sorgu başına üç tekrar, rakip atıf ölçümü AÇIK. Böylece hiçbir alan
      "ölçülmedi" demek zorunda kalmıyor ve ekranlar ürünün tam hâlini
      gösteriyor. Daraltılmış ölçümü göstermek isteyen bir demo yapılacaksa
      `measurementScope` alanlarını birlikte değiştir, tek tek değil. */
/* ——— KURGU MARKA ———
   ⚠️⚠️ GERÇEK MÜŞTERİ VERİSİ KULLANILMADI. Depoda yayımlanmış tek vaka
      gerçek bir müşteriye ait; demoya onu koymak o müşterinin ölçümlerini
      herkese açmak olurdu. Buradaki marka, rakipler, sorgular ve rakamların
      tamamı kurgu. (Vakanın kendisi `app/basari-hikayeleri/vakalar.ts`te
      ve orada KALMALI; adı buraya yazılmıyor ki nöbetçi test ham metinde
      arayabilsin.)
   ⚠️ Marka ADI VE ALAN ADI bilerek "örnek" okunacak biçimde: ziyaretçi
      bunu gerçek bir şirket sanıp aramasın. */
const D_MARKA = 'Meridyen Mobilya';
const D_SITE = 'ornek-meridyen.com';
const D_TENANT = 'demo-tenant';
const D_WS = 'demo-workspace';

/* Son sekiz haftanın skoru: yükselen ama düz olmayan bir eğri. Sahte bir
   "her hafta artıyor" çizgisi ürünün iddiasını abartırdı. */
/* ⚠️⚠️ ALAN ADI `clientScore`, `score` DEĞİL. Panel trend eğrisini
   `w.clientScore` üzerinden çiziyor ve sayı gelmeyen haftaları atıyor;
   ilk turda `score` yazılmıştı, sekiz hafta da süzülüp gitti ve kart
   "en az iki FARKLI hafta gerekiyor" diyordu (yani kurgu veri ürünün
   dürüst boş-durum cümlesini tetikliyordu). */
const D_HAFTALAR = [
  { week: '2026-08-11', clientScore: 21, avgCompetitorScore: 34, clientGap: -13 },
  { week: '2026-08-18', clientScore: 24, avgCompetitorScore: 34, clientGap: -10 },
  { week: '2026-08-25', clientScore: 23, avgCompetitorScore: 35, clientGap: -12 },
  { week: '2026-09-01', clientScore: 28, avgCompetitorScore: 35, clientGap: -7 },
  { week: '2026-09-08', clientScore: 31, avgCompetitorScore: 36, clientGap: -5 },
  { week: '2026-09-15', clientScore: 30, avgCompetitorScore: 36, clientGap: -6 },
  { week: '2026-09-22', clientScore: 35, avgCompetitorScore: 36, clientGap: -1 },
  { week: '2026-09-29', clientScore: 38, avgCompetitorScore: 36, clientGap: 2 },
];

const D_MOTORLAR = [
  { engine: 'openai', label: 'ChatGPT', score: 44, runs: 36, mentions: 16 },
  { engine: 'gemini', label: 'Gemini', score: 41, runs: 36, mentions: 15 },
  { engine: 'perplexity', label: 'Perplexity', score: 36, runs: 36, mentions: 13 },
  { engine: 'claude', label: 'Claude', score: 38, runs: 36, mentions: 14 },
  { engine: 'grok', label: 'Grok', score: 33, runs: 36, mentions: 12 },
  { engine: 'copilot', label: 'Copilot', score: 35, runs: 36, mentions: 13 },
  { engine: 'deepseek', label: 'DeepSeek', score: 31, runs: 36, mentions: 11 },
  { engine: 'mistral', label: 'Mistral', score: 29, runs: 36, mentions: 10 },
];

const D_RAKIPLER = [
  { name: 'Kavra Ev', url: 'ornek-kavraev.com', score: 46 },
  { name: 'Nord Konsept', url: 'ornek-nordkonsept.com', score: 34 },
  { name: 'Dalyan Dekor', url: 'ornek-dalyandekor.com', score: 29 },
];

const DEMO_KAYITLAR = [
  /* ——— HESAP ———
     ⚠️ `emailVerifiedAt` DOLU: boş bırakılırsa panel her ekranda
        "e-postanı doğrula" şeridini basıyor ve demo bozuk görünüyor. */
  { yol: '/api/auth/me', veri: {
    error: false,
    user: {
      id: 'demo-user', email: 'ornek@' + D_SITE, name: 'Demo Kullanıcı',
      username: 'demo', bio: null, avatarUrl: null, role: 'USER',
      emailVerifiedAt: '2026-08-04T09:12:00.000Z', totpEnabled: false,
      workspaceId: D_WS,
      notificationPrefs: { weeklyReport: true, anomalyAlerts: true, boostVerified: true, productUpdates: false },
      workspace: {
        id: D_WS, name: D_MARKA, plan: 'BUYUME',
        /* `paketAdi` sunucuda `kunyeliWorkspace` tarafından türetiliyor;
           ham `billingSubscription` istemciye GİTMİYOR, o yüzden burada
           da yok. */
        paketAdi: 'Büyüme',
      },
    },
  } },

  /* ——— PORTFÖY ———
     ⚠️ Alan şekli `dashboardController.getPortfolio` ile birebir.
        `comparableDelta` yalnız KARŞILAŞTIRILABİLİR ölçümlerden geliyor;
        sunucu bunu ayrı süzüyor, o yüzden skorla aynı kaynaktan
        türetilmiş gibi yazma. */
  { yol: '/api/dashboard/portfolio', veri: {
    error: false, count: 1,
    tenants: [{
      id: D_TENANT, slug: 'meridyen', name: D_MARKA, url: D_SITE,
      businessType: 'Mobilya ve ev dekorasyonu',
      score: 38, lastScanAt: '2026-09-29T06:10:00.000Z',
      comparableDelta: 5,
      coverage: { complete: true, missingEngines: [], enabledEngines: D_MOTORLAR.map((m) => m.engine) },
      deployNeeded: false, deployStatus: 'LIVE',
      driftWarning: false, hasAlert: true,
      contentBlock: null,
    }],
  } },
  { yol: '/api/tenants/:id/logo-candidates', veri: {
    error: false, siteUrl: D_SITE, currentLogoUrl: null, candidates: [],
  } },

  /* ——— BİLDİRİMLER ———
     ⚠️ `unread` liste uzunluğu DEĞİL gerçek toplam (sunucu notu): rozet
        listeyle kilitlenirse "tümünü okundu" görünmeyen kayıtları da siler. */
  { yol: '/api/dashboard/notifications', veri: {
    error: false,
    notifications: [
      { title: 'Kavra Ev, "ofis koltuğu önerisi" sorgusunda sizi geçti', tenant: D_MARKA, tone: 'warn', at: '2026-09-29T07:40:00.000Z' },
      { title: 'ChatGPT atıflarınız bir haftada 12 → 16 çıktı', tenant: D_MARKA, tone: 'accent', at: '2026-09-29T06:15:00.000Z' },
      { title: 'Site içeriği değişti, yeniden tarama sıraya alındı', tenant: D_MARKA, tone: 'accent', at: '2026-09-26T14:02:00.000Z' },
    ],
    unread: 3, listed: 3, hasMore: false,
  } },

  /* ——— SON İŞLEMLER ———
     ⚠️⚠️ "ATLANDI" SATIRI BİLEREK VAR. Sunucunun kendi notu diyor ki plan
        kapısı kapalıyken iş başarıyla biter ve bu bir HATA DEĞİL; panel onu
        kırmızı hata satırı olarak basmamalı. Demoda bu hâli göstermek, sadece
        yeşil satırlar göstermekten dürüst. */
  { yol: '/api/dashboard/operations', veri: {
    error: false,
    operations: [
      { id: 'op-1', jobType: 'VISIBILITY_SCAN', status: 'COMPLETED', outcome: 'OK', skipped: false,
        skipCode: null, skipReason: null, skipLabel: null, context: { engines: 8, queries: 12 },
        tenantId: D_TENANT, tenantName: D_MARKA, hasError: false, error: null,
        createdAt: '2026-09-29T06:00:00.000Z', updatedAt: '2026-09-29T06:10:00.000Z' },
      { id: 'op-2', jobType: 'COMPETITOR_CRAWL', status: 'COMPLETED', outcome: 'OK', skipped: false,
        skipCode: null, skipReason: null, skipLabel: null, context: { competitors: 3 },
        tenantId: D_TENANT, tenantName: D_MARKA, hasError: false, error: null,
        createdAt: '2026-09-29T05:40:00.000Z', updatedAt: '2026-09-29T05:52:00.000Z' },
      { id: 'op-3', jobType: 'CONTENT_BOOST', status: 'COMPLETED', outcome: 'SKIPPED', skipped: true,
        skipCode: 'PLAN_LIMIT', skipReason: 'Bu paketin aylık içerik üretimi doldu.',
        skipLabel: 'Atlandı', context: null,
        tenantId: D_TENANT, tenantName: D_MARKA, hasError: false, error: null,
        createdAt: '2026-09-28T03:00:00.000Z', updatedAt: '2026-09-28T03:00:12.000Z' },
    ],
  } },

  /* ——— FATURALANDIRMA DURUMU ———
     ⚠️ Ödeme sağlayıcısına çıkan düğmeler demoda kapalı
        (`DEMO_KAPALI_YOLLAR`); bu uç yalnız EKRANI dolduruyor. */
  /* ⚠️⚠️ PAKET KATALOĞU BU UCUN İÇİNDE (`status.packages`), ayrı bir uçta
     DEĞİL. İlk turda atlanmıştı ve Faturalandırma ekranı "Paket listesi
     alınamadı" diyordu.
     ⚠️ Panel `billingType !== 'ONE_TIME'` olanları süzüyor: tek çekim
        kardeşler ödeme adımı için geliyor, plan listesinde GÖRÜNMEMELİ
        (08-19'da aynı üç hizmet ekranda ikişer kez çıkmıştı). Demoda tek
        çekim kardeş yok, o yüzden süzgeç boşa çalışıyor; eklersen listede
        ikiye katlanmadığını kontrol et.
     ⚠️ Fiyatlar `config/plans.js`teki GERÇEK katalogla aynı: demoda farklı
        bir rakam göstermek fiyat sürüklenmesinin yeni bir kaynağı olurdu
        (o dosyada iki kez yaşanmış ve ikisi de sessizmiş). */
  { yol: '/api/v1/billing/status', veri: {
    error: false,
    plan: 'PRO',
    workspace: { id: D_WS, name: D_MARKA },
    subscription: {
      status: 'ACTIVE', packageId: 'ai-gorunurluk', packageName: 'SEO + AI SEO Paketi',
      period: 'MONTHLY', startedAt: '2026-08-04T09:20:00.000Z',
      renewsAt: '2026-11-04T09:20:00.000Z', cancelAtPeriodEnd: false,
    },
    packages: [
      { id: 'ai-gorunurluk', name: 'SEO + AI SEO Paketi', billingType: 'SUBSCRIPTION',
        interval: 'MONTHLY', plan: 'PRO', priceTRY: 10000, indirimliTRY: 9000, indirimAySayisi: 3 },
      { id: 'kurumsal-danismanlik', name: 'SEO + AI SEO Paketi Pro', billingType: 'SUBSCRIPTION',
        interval: 'MONTHLY', plan: 'PRO', priceTRY: 15000, indirimliTRY: 13500, indirimAySayisi: 3 },
    ],
    /* ⚠️ Panel `used + reserved` topluyor ve `limit` ile kıyaslıyor; alan
       adlarını kısaltma. "Rezerve" gerçek bir kavram: başlamış ama
       bitmemiş iş; düşerse geri veriliyor. */
    usage: {
      sites: { used: 1, reserved: 0, limit: 3 },
      manualScans: { used: 2, reserved: 0, limit: 8, period: 'dönem' },
      contentDrafts: { used: 6, reserved: 0, limit: 20, unitLabel: 'taslak', draftsPerRun: 2 },
      boostRuns: { used: 3, reserved: 1, limit: 4, unitLabel: 'üretim koşusu' },
      limits: { taramaSikligi: 'HAFTALIK' },
    },
    recentPayments: [
      { id: 'pay-1', amount: 9000, status: 'SUCCESS', createdAt: '2026-09-04T09:20:00.000Z', packageName: 'SEO + AI SEO Paketi' },
      { id: 'pay-2', amount: 9000, status: 'SUCCESS', createdAt: '2026-08-04T09:20:00.000Z', packageName: 'SEO + AI SEO Paketi' },
    ],
  } },

  /* ——— DESTEK / SOHBET KONULARI ———
     İkisi de yalnız liste bekliyor; demoda boş ama GEÇERLİ bir liste. */

  /* ——— ANA VERİ YIĞINI (GET /api/v1/insights/:id) ———
     ⚠️⚠️ SUNUCU SÖZLEŞMESİNE UYUYOR. `insightsController.getInsights`
        başındaki notlar şunu söylüyor: rakip ATIF ölçümü koşmadıysa
        `avgCompetitorScore`, `clientGap`, `competitors[].score` ve
        `timeline.weeks[].*` alanları `null` olmalı, `0` DEĞİL; panel
        `typeof === 'number'` ile süzüp "bu pakette ölçülmüyor" yazıyor.
        Demo tenant'ı TAM ÖLÇÜM koşmuş bir müşteri (8 motor, sorgu başına
        3 tekrar, rakip atıf ölçümü açık), o yüzden bu alanlar SAYI.
        Daraltılmış ölçümü gösteren bir demo istenirse `measurementScope`
        alanlarını topluca değiştir, tek tek değil. */
  { yol: '/api/v1/insights/:id', veri: {
    error: false,
    tenant: { id: D_TENANT, name: D_MARKA, businessType: 'Mobilya ve ev dekorasyonu' },
    clientScore: 38,
    weightedScore: 36,
    weightsCustomized: false,
    trustSignalScore: 61,
    performanceScoreConfig: {
      weights: { visibility: 0.5, trust: 0.3, freshness: 0.2 },
      requiresCompleteVisibilityScan: true,
      requiresLiveReadinessAudit: true,
    },
    avgCompetitorScore: 36,
    clientGap: 2,
    measurement: { scannedAt: '2026-09-29T06:10:00.000Z', totalRuns: 288, queries: 12, engines: 8 },
    competitors: D_RAKIPLER,
    aiVisibilityLocked: false,
    aiVisibilityLock: null,
    measurementScope: {
      runsPerQuery: 3, planRunsPerQuery: 3, narrowedByPlan: false,
      competitorAiMeasured: true,
      engineCap: 8, enginesNarrowedByPlan: false, measuredEngines: 8,
    },
    headline: 'Sekiz motorda 12 sorgu tarandı; 16 yanıtta adınız geçti.',
    recommendation: 'Karar aşamasındaki sorgularda geridesiniz. Önce fiyat ve teslim süresi sorularını yanıtlayan bir sayfa ekleyin.',
    /* ⚠️ Güven bandı gerçek bir ölçüm ürünü: n küçükse bant geniş olur ve
       panel bunu SÖYLEMEK zorunda. Burada n=288, bant dar ama sıfır değil. */
    confidence: { low: 33, high: 43, level: 0.95, n: 288, method: 'wilson' },
    engines: D_MOTORLAR,
    coaching: {
      diagnosis: {
        title: 'Neden alıntılanmadınız?',
        summary: 'Karar sorgularında kaynak yok + fiyat bilgisi sitede geçmiyor',
        scoreTone: 'warn',
        confidence: { low: 33, high: 43, level: 0.95, n: 288 },
        reasons: [
          { title: 'Karar sorgularında kaynak yok', detail: '"ofis koltuğu fiyatları" gibi altı sorguda yapay zeka sizi hiç kaynak göstermedi; rakiplerin ikisi gösterildi.' },
          { title: 'Fiyat bilgisi sitede geçmiyor', detail: 'Ürün sayfalarında aralık ya da başlangıç fiyatı yok; motorlar fiyat sorularında fiyat yazan kaynakları seçiyor.' },
          { title: 'Teslim ve iade koşulları dağınık', detail: 'Bilgi üç ayrı sayfada parça parça; tek bir yerde toplanmış kaynak daha sık alıntılanıyor.' },
        ],
      },
      actions: [
        { code: 'SSS_EKLE', priority: 'high', title: 'Fiyat ve teslim sorularını yanıtlayan bir SSS bölümü ekleyin',
          why: 'Karar aşamasındaki altı sorguda hiç alıntılanmıyorsunuz; bu soruların cevabı sitede düz metin olarak yok.',
          how: 'Ürün kategorisi sayfalarının altına soru-cevap bloğu ekleyin ve FAQPage şeması verin.',
          targetQueries: ['ofis koltuğu fiyatları', 'mobilya teslim süresi', 'kanepe iade koşulları'],
          suggestedSections: ['Fiyat aralıkları', 'Teslim süresi', 'İade ve değişim'],
          expectedImpact: 'Bir sonraki taramada anılma ihtimalini artırır; garanti edilmez.',
          effort: 'medium' },
        { code: 'FIYAT_YAZ', priority: 'high', title: 'Ürün sayfalarına başlangıç fiyatı yazın',
          why: 'Fiyat sorgularında alıntılanan dört kaynağın dördünde de sayı geçiyor, sizde geçmiyor.',
          how: 'Her kategori sayfasına "… TL’den başlayan fiyatlarla" satırı ve Product şeması ekleyin.',
          targetQueries: ['ofis koltuğu fiyatları', 'çalışma masası ne kadar'],
          suggestedSections: ['Fiyat aralığı'],
          expectedImpact: 'Fiyat sorgularında kaynak olarak seçilme ihtimalini artırır.',
          effort: 'low' },
        { code: 'DIZIN_KAYIT', priority: 'medium', title: 'Üç sektör dizinine kayıt olun',
          why: 'Rakiplerin alıntılandığı kaynakların üçü sektör dizini; o dizinlerde kaydınız yok.',
          how: 'Dizin sayfalarında marka adı, adres ve kategori bilgisini aynı yazımla verin.',
          targetQueries: ['İstanbul mobilya mağazaları'],
          suggestedSections: [],
          expectedImpact: 'Marka adının motorlarca tanınma ihtimalini artırır.',
          effort: 'medium' },
        { code: 'ICERIK_TAZELE', priority: 'low', title: 'İki bayat rehberi güncelleyin',
          why: 'Son güncellemeleri sekiz ayı geçti; tazelik sinyali düşük.',
          how: 'İçeriği gözden geçirip güncelleme tarihini ve değişen bilgileri yazın.',
          targetQueries: [], suggestedSections: [],
          expectedImpact: 'Tazelik sinyalini yükseltir.',
          effort: 'low' },
      ],
      failingQueries: [
        { query: 'ofis koltuğu fiyatları', score: 0, totalRuns: 24, topCompetitors: ['Kavra Ev', 'Nord Konsept'], funnelStage: 'decision', estVolume: 2400 },
        { query: 'kanepe iade koşulları', score: 0, totalRuns: 24, topCompetitors: ['Kavra Ev'], funnelStage: 'decision', estVolume: 880 },
        { query: 'çalışma masası ne kadar', score: 4, totalRuns: 24, topCompetitors: ['Kavra Ev', 'Dalyan Dekor'], funnelStage: 'decision', estVolume: 1300 },
        { query: 'mobilya teslim süresi', score: 8, totalRuns: 24, topCompetitors: ['Nord Konsept'], funnelStage: 'evaluation', estVolume: 590 },
      ],
      winningQueries: [
        { query: 'ahşap yemek masası bakımı', score: 71, totalRuns: 24 },
        { query: 'küçük salon için kanepe önerisi', score: 63, totalRuns: 24 },
        { query: 'ergonomik ofis koltuğu nasıl seçilir', score: 54, totalRuns: 24 },
      ],
      roiPriority: 'decision',
      queryCount: 12,
      citedQueryCount: 7,
      funnel: {
        stages: [
          { stage: 'discovery', avgVisibility: 58, queryCount: 4, failingCount: 0 },
          { stage: 'evaluation', avgVisibility: 37, queryCount: 4, failingCount: 1 },
          { stage: 'decision', avgVisibility: 9, queryCount: 4, failingCount: 3 },
        ],
        stageByQuery: {},
      },
      sourceGap: {
        sourceDomains: [
          { domain: 'ornek-kavraev.com', competitorName: 'Kavra Ev', type: 'competitor', gapCount: 9, gapQueries: ['ofis koltuğu fiyatları', 'kanepe iade koşulları'] },
          { domain: 'ornek-mobilyarehberi.com', competitorName: 'Mobilya Rehberi', type: 'authority', gapCount: 6, gapQueries: ['çalışma masası ne kadar'] },
          { domain: 'ornek-sektordizini.com', competitorName: 'Sektör Dizini', type: 'directory', gapCount: 4, gapQueries: ['İstanbul mobilya mağazaları'] },
        ],
        gaps: [
          { query: 'ofis koltuğu fiyatları', missingFrom: ['ornek-kavraev.com'] },
          { query: 'kanepe iade koşulları', missingFrom: ['ornek-kavraev.com'] },
        ],
      },
      offSiteStrategy: {
        summary: 'Alıntılanan kaynakların yarısı dizin ve editoryal site; üçünde kaydınız yok.',
        targets: [
          { domain: 'ornek-sektordizini.com', type: 'directory', present: false },
          { domain: 'ornek-mobilyarehberi.com', type: 'authority', present: false },
          { domain: 'ornek-yorumlar.com', type: 'review', present: true },
        ],
      },
      answerQuality: {
        measured: true, totalRuns: 288, mentionedRuns: 104,
        avgPosition: 2.4, positiveShare: 0.68, neutralShare: 0.27, negativeShare: 0.05,
        firstMentionShare: 0.21,
      },
      factuality: { checked: 6, conflicts: 1, items: [{ claim: 'Mağaza sayısı', said: '12 mağaza', actual: '7 mağaza' }] },
      fanOut: { query: 'ofis koltuğu fiyatları', subQuestions: 8, covered: 2 },
      contentBrief: {
        title: 'Ofis koltuğu fiyatları: aralıklar ve neyin ne kadar ettiği',
        sections: ['Fiyat aralıkları', 'Neye göre değişir', 'Teslim süresi', 'İade koşulları', 'Sık sorulanlar'],
      },
      personaCoverage: {
        personas: [
          { persona: 'Ev taşıyan aile', covered: 3, total: 4 },
          { persona: 'Ofis yöneticisi', covered: 1, total: 4 },
          { persona: 'İlk evini kuran', covered: 2, total: 4 },
        ],
      },
      measurementPower: { detectableDiff: 11, runsNeededFor15: 212, currentRuns: 288 },
      googleOpportunity: { queries: 3, note: 'Search Console bağlı değil; bağlanınca gerçek hacimle güncellenir.' },
    },
    contentDrafts: [],
    freshnessAlerts: [
      { url: 'https://' + D_SITE + '/rehber/kanepe-secimi', title: 'Kanepe seçimi rehberi', lastUpdatedAt: '2026-01-18T00:00:00.000Z', ageDays: 254 },
      { url: 'https://' + D_SITE + '/rehber/ahsap-bakimi', title: 'Ahşap bakım rehberi', lastUpdatedAt: '2026-02-02T00:00:00.000Z', ageDays: 239 },
    ],
    contentBlock: null,
    timeline: { weeks: D_HAFTALAR },
  } },


  /* ——— DÖNEM PENCERELİ KPI'LAR (overview üstündeki üç kart) ———
     ⚠️ `series` kronolojik (eski → yeni); panel sparkline'ı bu sırayla
        çiziyor. Ters verirsen eğri sessizce ters akıyor. */
  { yol: '/api/v1/insights/:id/kpis', veri: {
    error: false, days: 7, scans: 8,
    queryCount: 12, citedQueryCount: 7, gap: 2,
    series: D_HAFTALAR.map((h, i) => ({ queryCount: 12, citedQueryCount: [4, 4, 5, 5, 6, 6, 7, 7][i], gap: h.clientGap })),
    aiVisibilityLocked: false, aiVisibilityLock: null,
  } },

  /* ——— DOĞRULANMIŞ ARTIŞ (pilot: önce/sonra ölçümü) ———
     ⚠️⚠️ BU EKRAN ÜRÜNÜN EN HASSAS İDDİASI: bir iyileştirme yayına alındıktan
        7 gün sonra önce/sonra ölçümü. Kurgu veride bile "doğrulandı" demek
        için iki tarafın da ölçülmüş olması gerekir; `verdict` alanı yoksa
        panel haklı olarak boş gösteriyor. */
  /* ⚠️⚠️ ALAN ADLARI `beforePct` / `afterPct`, iç içe nesne DEĞİL. Panel
     ikisini de `typeof === 'number'` ile süzüyor; `{before:{score}}` gibi
     bir şekil sessizce elenir ve kart boş kalır (ilk turda öyle oldu).
     ⚠️ Rozet STATİK DEĞİL: panel farkın işaretine bakıp "Doğrulandı" ya da
        "Ölçüldü · düşüş" yazıyor. Demo verisinde artış var, ama bu kartın
        düşüşü de gösterebildiğini bilerek not ediyorum: ürünün duruşu
        "ölçtüğümüzü yazarız", her zaman iyi haber değil. */
  { yol: '/api/v1/insights/:id/pilot', veri: {
    error: false,
    pilot: {
      beforePct: 30, afterPct: 35, engineCount: 8,
      deployedAt: '2026-09-15T10:00:00.000Z',
      verifiedAt: '2026-09-22T10:00:00.000Z',
      note: 'SSS bloğu yayına alındıktan sonra karar sorgularında üç yeni atıf.',
    },
  } },

  /* ——— AI TRAFİĞİ ve TARAYICILAR ———
     ⚠️ İkisi ayrı şey: biri yapay zekadan SİTENE gelen ziyaretçi, öteki
        yapay zekanın siteni OKUMAYA gelen tarayıcısı. Panel ikisini ayrı
        kartta gösteriyor, veriyi karıştırma. */
  { yol: '/api/v1/insights/:id/ai-traffic', veri: {
    error: false, tenant: { id: D_TENANT, name: D_MARKA },
    connected: true, days: 30, totalSessions: 412,
    sources: [
      { source: 'ChatGPT', sessions: 186, delta: 34 },
      { source: 'Perplexity', sessions: 112, delta: 18 },
      { source: 'Gemini', sessions: 74, delta: -6 },
      { source: 'Copilot', sessions: 40, delta: 9 },
    ],
    series: D_HAFTALAR.map((h, i) => ({ date: h.week, sessions: [31, 38, 36, 47, 52, 55, 71, 82][i] })),
  } },
  { yol: '/api/v1/insights/:id/ai-crawlers', veri: {
    error: false, tenant: { id: D_TENANT, name: D_MARKA },
    connected: true, days: 30, totalHits: 1894,
    crawlers: [
      { name: 'GPTBot', hits: 742, lastSeenAt: '2026-09-29T04:12:00.000Z', allowed: true },
      { name: 'PerplexityBot', hits: 468, lastSeenAt: '2026-09-29T02:40:00.000Z', allowed: true },
      { name: 'Google-Extended', hits: 401, lastSeenAt: '2026-09-28T21:05:00.000Z', allowed: true },
      { name: 'ClaudeBot', hits: 283, lastSeenAt: '2026-09-28T18:30:00.000Z', allowed: true },
    ],
    correlation: { coefficient: 0.62, note: 'Tarayıcı ziyareti arttıkça anılma da artıyor; nedensellik iddiası değil.' },
    crawlerAdvisory: { blocked: [], note: 'robots.txt hiçbir AI tarayıcısını engellemiyor.' },
  } },

  /* ——— SEO EKRANI ——— */
  { yol: '/api/v1/insights/:id/serp-rank', veri: {
    error: false, tracked: 6, updatedAt: '2026-09-29T05:00:00.000Z',
    rows: [
      { query: 'ofis koltuğu fiyatları', rank: 14, prevRank: 19, url: 'https://' + D_SITE + '/ofis' },
      { query: 'ergonomik ofis koltuğu nasıl seçilir', rank: 4, prevRank: 6, url: 'https://' + D_SITE + '/rehber/ofis-koltugu' },
      { query: 'küçük salon için kanepe önerisi', rank: 7, prevRank: 7, url: 'https://' + D_SITE + '/rehber/kanepe-secimi' },
      { query: 'ahşap yemek masası bakımı', rank: 3, prevRank: 5, url: 'https://' + D_SITE + '/rehber/ahsap-bakimi' },
      { query: 'çalışma masası ne kadar', rank: 22, prevRank: 21, url: 'https://' + D_SITE + '/masa' },
      { query: 'mobilya teslim süresi', rank: null, prevRank: null, url: null },
    ],
  } },
  { yol: '/api/v1/insights/:id/technical-crawl', veri: {
    error: false, crawledAt: '2026-09-28T23:10:00.000Z', pages: 148,
    issues: [
      { code: 'MISSING_SCHEMA', severity: 'high', count: 32, title: 'Ürün şeması yok', detail: '32 ürün sayfasında Product şeması bulunamadı.' },
      { code: 'THIN_CONTENT', severity: 'medium', count: 11, title: 'İnce içerik', detail: '11 sayfada 200 kelimeden az metin var.' },
      { code: 'SLOW_LCP', severity: 'medium', count: 7, title: 'Yavaş yükleme', detail: '7 sayfada LCP 2,5 saniyeyi aşıyor.' },
      { code: 'NO_H1', severity: 'low', count: 3, title: 'H1 eksik', detail: '3 sayfada ana başlık yok.' },
    ],
  } },
  { yol: '/api/v1/insights/:id/robots-audit', veri: {
    error: false, fetchedAt: '2026-09-29T05:02:00.000Z',
    robotsFound: true, llmsTxtFound: false,
    aiAgents: [
      { agent: 'GPTBot', allowed: true },
      { agent: 'Google-Extended', allowed: true },
      { agent: 'PerplexityBot', allowed: true },
      { agent: 'ClaudeBot', allowed: true },
      { agent: 'CCBot', allowed: false },
    ],
    conflicts: [],
    advice: 'llms.txt yok. Eklenirse motorlara sitenin ne anlattığını düz metinle söylemiş olursunuz.',
  } },
  { yol: '/api/v1/insights/:id/entity-audit', veri: {
    error: false, checkedAt: '2026-09-29T05:05:00.000Z', score: 64,
    signals: [
      { key: 'organization', label: 'Organization şeması', present: true },
      { key: 'sameAs', label: 'sameAs bağlantıları', present: true, count: 4 },
      { key: 'logo', label: 'Logo tanımı', present: true },
      { key: 'address', label: 'Adres bilgisi', present: false },
      { key: 'founder', label: 'Kurucu bilgisi', present: false },
    ],
    advice: 'Adres ve kurucu alanları eksik; ikisi de markayı bir varlık olarak tanımlamaya yarıyor.',
  } },
  { yol: '/api/v1/insights/:id/directory-presence', veri: {
    error: false, checkedAt: '2026-09-28T20:00:00.000Z',
    directories: [
      { name: 'Google İşletme Profili', present: true, url: null },
      { name: 'Sektör Dizini', present: false, url: 'https://ornek-sektordizini.com' },
      { name: 'Mobilya Rehberi', present: false, url: 'https://ornek-mobilyarehberi.com' },
      { name: 'Yorum Platformu', present: true, url: 'https://ornek-yorumlar.com' },
    ],
  } },
  { yol: '/api/v1/insights/:id/sector-queries', veri: {
    error: false,
    sector: 'Mobilya ve ev dekorasyonu',
    queries: [
      { query: 'ofis koltuğu fiyatları', tracked: true, stage: 'decision' },
      { query: 'kanepe iade koşulları', tracked: true, stage: 'decision' },
      { query: 'ev ofis kurulumu önerileri', tracked: false, stage: 'discovery' },
      { query: 'mobilya montaj hizmeti var mı', tracked: false, stage: 'evaluation' },
      { query: 'sürdürülebilir ahşap mobilya', tracked: false, stage: 'discovery' },
    ],
  } },
  /* ⚠️⚠️ ÜÇ ALT BLOĞUN DA ŞEKLİ AYRI, karıştırma (panel üçünü AYRI
     `Map`lerde eşliyor ve hepsi `Competitor.id` uzayında):
       onPage   -> { tenant, competitors[] }, her satırda `ok` + `score`
       serpRank -> { tenant, competitors[] }, `avgPosition`
       crawl    -> { tenant, competitors[] }, `competitorId` + `brokenCount`
     İlk turda `crawl.competitors` SAYI yazılmıştı ve panel `.map is not a
     function` ile düştü; ekran boş kaldı. */
  { yol: '/api/v1/insights/:id/competitor-seo', veri: {
    error: false, tenant: { id: D_TENANT, name: D_MARKA },
    onPage: {
      skipped: false,
      tenant: { name: D_MARKA, ok: true, score: 64 },
      competitors: D_RAKIPLER.map((r, i) => ({ id: 'c' + (i + 1), name: r.name, url: r.url, ok: true, score: [72, 58, 49][i] })),
    },
    serpRank: {
      tenant: { avgPosition: 9.4 },
      competitors: D_RAKIPLER.map((r, i) => ({ id: 'c' + (i + 1), name: r.name, avgPosition: [6.2, 11.4, 15.8][i] })),
    },
    crawl: {
      crawledAt: '2026-09-29T05:40:00.000Z',
      tenant: { brokenCount: 2 },
      competitors: D_RAKIPLER.map((r, i) => ({ competitorId: 'c' + (i + 1), brokenCount: [0, 4, 9][i] })),
    },
  } },
  { yol: '/api/v1/insights/:id/wordpress', veri: { error: false, connection: null } },

  /* ——— TENANT YARDIMCI UÇLARI ——— */
  { yol: '/api/tenants/:id/queries', veri: {
    error: false,
    queries: [
      'ofis koltuğu fiyatları', 'kanepe iade koşulları', 'çalışma masası ne kadar',
      'mobilya teslim süresi', 'ahşap yemek masası bakımı', 'küçük salon için kanepe önerisi',
      'ergonomik ofis koltuğu nasıl seçilir', 'İstanbul mobilya mağazaları',
      'yatak odası takımı önerisi', 'ev ofis masası boyutları',
      'mobilya montaj hizmeti', 'kumaş kanepe temizliği',
    ],
  } },
  { yol: '/api/tenants/:id/boost-runs', veri: { error: false, runs: [] } },
  { yol: '/api/tenants/:id/scan-durumu', veri: {
    error: false, durum: 'IDLE', sonTarama: '2026-09-29T06:10:00.000Z', kuyrukta: 0,
  } },
  { yol: '/api/v1/gsc/:id/status', veri: { error: false, connected: false } },
  { yol: '/api/v1/edge/tenants/:id/keys', veri: { error: false, keys: [] } },


  /* ——— CONTENT STUDIO ———
     ⚠️ `averageScore` null ise panel "0" DEĞİL "Henüz ölçülmedi" yazıyor
        (kendi notu: hiç analiz koşmamış hesaba "skorunuz 0" demek yalan
        olurdu). Demo tenant'ında analiz koştu, o yüzden sayı. */
  { yol: '/api/v1/studio/:id/overview', veri: {
    error: false,
    overview: {
      documentCount: 18, analyzedCount: 14,
      /* ⚠️ `notMeasured` DİZİ, sayı DEĞİL: panel onu rozetlere çeviriyor
         ("bu motorun ÖLÇMEDİĞİ şeyler"). İlk turda sayı yazılmıştı ve
         Studio ekranı `.map is not a function` ile komple düştü.
         ⚠️ Kart ürünün dürüstlük duruşunun parçası: puanın NEYİ kapsamadığını
            söylüyor. Boş dizi vermek o cümleyi ekrandan siler. */
      notMeasured: ['marka itibarı', 'sayfa dışı bağlantılar', 'reklam performansı'],
      averageScore: 62, lastAnalysisAt: '2026-09-28T22:40:00.000Z',
      /* ⚠️ `state: 'healthy'` iken panel bu kartı HİÇ basmıyor (uyarı kutusu
         yalnız sorun varken çıkıyor); alan yine de doğru şekilde veriliyor. */
      engineHealth: { state: 'healthy', message: '' },
      brandProfile: { completeness: { percent: 72 }, lockedFields: ['marka adı', 'sektör'] },
      criticalIssues: [
        { code: 'MISSING_SCHEMA', title: 'Ürün şeması eksik', count: 32 },
        { code: 'THIN_CONTENT', title: 'İnce içerik', count: 11 },
      ],
    },
  } },
  { yol: '/api/v1/studio/:id/documents', veri: {
    error: false,
    documents: [
      { id: 'd1', title: 'Ofis koltukları', canonicalUrl: 'https://' + D_SITE + '/ofis',
        analysis: { score: 48, degraded: false, fresh: true } },
      { id: 'd2', title: 'Ergonomik ofis koltuğu nasıl seçilir', canonicalUrl: 'https://' + D_SITE + '/rehber/ofis-koltugu',
        analysis: { score: 81, degraded: false, fresh: true } },
      { id: 'd3', title: 'Kanepe seçimi rehberi', canonicalUrl: 'https://' + D_SITE + '/rehber/kanepe-secimi',
        analysis: { score: 66, degraded: false, fresh: false } },
      { id: 'd4', title: 'Ahşap bakım rehberi', canonicalUrl: 'https://' + D_SITE + '/rehber/ahsap-bakimi',
        analysis: { score: 74, degraded: false, fresh: false } },
      { id: 'd5', title: 'Çalışma masaları', canonicalUrl: 'https://' + D_SITE + '/masa',
        analysis: { score: 39, degraded: false, fresh: true } },
      /* ⚠️ "eksik" hâli BİLEREK var: panel bozuk/eksik analizi düşük puandan
         AYRI gösteriyor ve demo yalnız temiz satır gösterirse o ayrım
         görünmez kalırdı. */
      { id: 'd6', title: 'Yatak odası takımları', canonicalUrl: 'https://' + D_SITE + '/yatak-odasi',
        analysis: { score: null, degraded: true, fresh: true } },
      { id: 'd7', title: 'Mağazalarımız', canonicalUrl: 'https://' + D_SITE + '/magazalar', analysis: null },
    ],
  } },
  /* ⚠️ Panel bu uçtan `{ profile, completeness }` OKUYOR, `brandProfile`
     DEĞİL; `completeness` da bir nesne (`percent`, `missing`), oran değil.
     İlk turda `0.72` yazılmıştı ve Studio kartı "%0" gösteriyordu. */
  { yol: '/api/v1/studio/:id/brand-profile', veri: {
    error: false,
    profile: {
      name: D_MARKA, sector: 'Mobilya ve ev dekorasyonu',
      tone: 'Sade, bilgilendirici', audience: 'Ev ve ofis kuranlar',
      claims: ['7 mağaza', '2 yıl garanti', 'Türkiye geneli teslimat'],
    },
    completeness: { percent: 72, missing: ['kurucu', 'adres'] },
  } },
  { yol: '/api/v1/studio/:id/targets', veri: {
    error: false,
    targets: [
      { id: 't1', query: 'ofis koltuğu fiyatları', documentId: 'd1', stage: 'decision' },
      { id: 't2', query: 'çalışma masası ne kadar', documentId: 'd5', stage: 'decision' },
      { id: 't3', query: 'ergonomik ofis koltuğu nasıl seçilir', documentId: 'd2', stage: 'evaluation' },
    ],
  } },
  { yol: '/api/v1/studio/:id/installations', veri: { error: false, installations: [] } },
  { yol: '/api/v1/studio/:id/connectors', veri: { error: false, connectors: [] } },
  /* ⚠️⚠️ YANITIN KENDİSİ `k`, SARMALAYICI YOK. Panel bu ucun dönüşünü
     doğrudan `dagBaglantiCiz(k)`ye veriyor ve `k.ozet.mevcut` okuyor.
     İlk turda `{katalog:[...]}` yazılmıştı: fonksiyon `k.ozet` üzerinde
     patladı ve ARDINDAN gelen "Sayfa düzeltmeleri" çizimi hiç çalışmadı,
     iki kart birden "Yükleniyor…" kaldı. Tek bir şekil hatası iki kartı
     birden karartıyor; Dağıtım ekranında bu zincire dikkat. */
  { yol: '/api/v1/studio/:id/entegrasyonlar', veri: {
    error: false,
    ozet: { mevcut: 1, planlanan: 2 },
    mevcut: [{ etiket: 'Edge (Cloudflare)' }],
    planlanan: [
      { etiket: 'WordPress', eksik: 'Eklenti kurulmadı' },
      { etiket: 'Google Search Console', eksik: 'Hesap bağlanmadı' },
    ],
  } },
  { yol: '/api/v1/studio/:id/takvim', veri: {
    error: false,
    gunler: [
      { gun: '2026-10-02', ogeler: [{ etiket: 'SSS bloğu yayına alınacak' }] },
      { gun: '2026-10-06', ogeler: [{ etiket: 'Haftalık tarama' }, { etiket: 'Fiyat satırı eklenecek' }] },
      { gun: '2026-10-13', ogeler: [{ etiket: 'Haftalık tarama' }] },
    ],
    zamanlanan: 4, canliDogrulanan: 1,
  } },

  /* ——— STRATEJİ GRAFI ——— */
  { yol: '/api/v1/strategy/:id/graf', veri: {
    error: false,
    graf: {
      dugumler: [
        { id: 'n1', ad: 'Ofis koltukları', tur: 'kategori' },
        { id: 'n2', ad: 'Ergonomi rehberi', tur: 'rehber' },
        { id: 'n3', ad: 'Çalışma masaları', tur: 'kategori' },
        { id: 'n4', ad: 'Teslim ve iade', tur: 'bilgi' },
        { id: 'n5', ad: 'Kanepe rehberi', tur: 'rehber' },
      ],
      kenarlar: [
        { kaynak: 'n2', hedef: 'n1' },
        { kaynak: 'n2', hedef: 'n3' },
        { kaynak: 'n5', hedef: 'n1' },
      ],
      /* ⚠️ "Yetim" = hiçbir sayfadan bağlantı almayan sayfa. Demo verisinde
         bilerek bir tane var: boş bir liste bu ekranın ne işe yaradığını
         anlatmıyor. */
      yetimler: [{ id: 'n4', ad: 'Teslim ve iade' }],
      bulgular: [
        { baslik: 'Karar sayfaları rehberlerden bağlantı almıyor', detay: '"Teslim ve iade" sayfasına hiçbir rehberden bağlantı yok.' },
      ],
    },
  } },

  /* ——— DAĞITIM ——— */
  { yol: '/api/v1/social/:id', veri: {
    error: false, mevcut: false, planlanan: 0, zamanlanan: 0, canliDogrulanan: 0,
    not: 'Sosyal hesap bağlanmadı.',
  } },
  { yol: '/api/v1/campaigns/:id/ugc', veri: {
    error: false, gercekSaglayiciVar: false, istekler: [],
    not: 'Kullanıcı içeriği kampanyası için bir sağlayıcı bağlı değil.',
  } },
  { yol: '/api/v1/campaigns/:id/influencer', veri: {
    error: false, kampanyalar: [],
    not: 'Yürüyen bir iş birliği kampanyası yok.',
  } },
  { yol: '/api/v1/kod-degisikligi/:id/gorunum', veri: {
    error: false,
    ozet: 'Son 30 günde 3 yapısal sinyal yayına alındı, 1 tanesi doğrulandı.',
    /* ⚠️⚠️ BU ALAN SERBEST BİR LİSTE DEĞİL, "üretken görünüm" DÜĞÜM DİLİ
       (`08d-uretken.js` -> `ugDugum`). Her öğenin `tur` alanı olmak zorunda
       ve tanınan türler sınırlı: baslik, paragraf, rozet, uyari, liste,
       kart, tablo, sutunGrafik, zamanSerisi, karsilastirma, olcum, dugme,
       bosDurum. Tanınmayan öğe SESSİZCE atılıyor; ilk turda düz bir
       {ad,durum,tarih} dizisi yazılmıştı ve kart "Gösterilecek bir şey yok"
       diyordu. */
    gorunum: [
      { tur: 'paragraf', metin: 'Son 30 günde üç yapısal sinyal yayına alındı.' },
      { tur: 'tablo',
        basliklar: ['Sinyal', 'Durum', 'Yayın tarihi'],
        satirlar: [
          ['FAQPage şeması', 'Canlı', '15.09.2026'],
          ['Organization sameAs', 'Canlı', '08.09.2026'],
          ['Product fiyat alanı', 'Bekliyor', '—'],
        ] },
    ],
    gorunumAtilan: 0, gorunumKirpildi: false,
  } },


  /* ——— STUDIO DERİN YOLLARI ———
     ⚠️ Bunlar bir SAYFAYA TIKLAYINCA açılıyor; üst ekranlar taranırken
        çağrılmadıkları için ilk ölçümde görünmemişlerdi. Nöbetçi test
        (`demo-kipi.test.js`) panelin çağırdığı her yolu kolluyor ve bu
        beşini o yakaladı. */
  { yol: '/api/v1/studio/:id/documents/:id', veri: (yol) => ({
    error: false,
    document: {
      id: yol.split('/').pop(), title: 'Ofis koltukları',
      canonicalUrl: 'https://' + D_SITE + '/ofis',
      fields: {
        title: 'Ofis koltukları | ' + D_MARKA,
        description: 'Ergonomik ofis koltukları, fiyat aralıkları ve teslim süreleri.',
        jsonLd: '{"@context":"https://schema.org","@type":"CollectionPage"}',
      },
      analysis: {
        score: 48, degraded: false, fresh: true,
        issues: [
          { code: 'MISSING_PRICE', severity: 'high', title: 'Fiyat bilgisi yok' },
          { code: 'MISSING_FAQ', severity: 'medium', title: 'Soru-cevap bloğu yok' },
        ],
      },
    },
  }) },
  { yol: '/api/v1/studio/:id/schema/template/:id', veri: {
    error: false,
    template: '{"@context":"https://schema.org","@type":"FAQPage","mainEntity":[]}',
  } },
  { yol: '/api/v1/studio/:id/revisions/:id', veri: {
    error: false,
    diff: [
      { alan: 'description', eski: 'Ofis koltukları.', yeni: 'Ergonomik ofis koltukları, fiyat aralıkları ve teslim süreleri.' },
      { alan: 'jsonLd', eski: null, yeni: 'FAQPage şeması eklendi' },
    ],
    /* ⚠️ `scorePreview` bir TAHMİN, ölçüm değil; panel bunu "önizleme"
       diye yazıyor. Kesin bir artış vaadi gibi sunma. */
    scorePreview: { before: 48, after: 64 },
  } },
  { yol: '/api/v1/studio/:id/jobs/:id', veri: { error: false, job: { status: 'COMPLETED', progress: 100 } } },
  { yol: '/api/v1/studio/:id/targets/:id/health', veri: {
    error: false,
    health: { state: 'ok', lastCheckedAt: '2026-09-29T06:10:00.000Z', note: 'Hedef sorgu izleniyor.' },
  } },

  { yol: '/api/v1/support/konular', veri: { error: false, konular: [] } },
  { yol: '/api/v1/chat/konular', veri: { error: false, konular: [] } },
];

/* ——— DEMO ŞERİDİ ———
   ⚠️⚠️ KALDIRILAMAZ. Ziyaretçi bunu gerçek bir hesap sanarsa rakamları
      kendi markasının ölçümü zanneder; bu, ürünün "uydurma sonuç
      üretmiyoruz" iddiasını doğrudan çürütür. Şerit hem veriyi hem çıkış
      yolunu (ücretsiz başla) söylüyor. */
function demoSeridiKur() {
  if (!demoKipi || document.getElementById('demoSerit')) return;
  const bicim = document.createElement('style');
  bicim.textContent = DEMO_BICIM;
  document.head.appendChild(bicim);
  const el = document.createElement('div');
  el.id = 'demoSerit';
  el.setAttribute('role', 'status');
  /* ⚠️ Metin KISA tutuluyor: şerit sabit ve panelin üzerinde duruyor,
     uzadıkça ekranı yiyor. İki şeyi söylemek zorunda: veri gerçek değil,
     değişiklik kaydedilmiyor. */
  el.innerHTML = '<span><b>Demo</b> &middot; örnek veri, gerçek panel.'
    + ' Değişiklikler kaydedilmez.</span>'
    + '<a href="/register">Ücretsiz başla</a>';
  document.body.appendChild(el);
  document.documentElement.classList.add('demo-kipi');
}

/* ⚠️⚠️ MOTOR LİSTESİ DEMODA KURGU VERİDEN GELİYOR, sunucu ortamından
   DEĞİL. Panel etkin motor sayısını `document.body.dataset.motorlar`dan
   okuyor ve sunucu onu kendi ortam değişkeninden basıyor. Yerelde üç motor
   tanımlıyken ekranda "3 motor" yazıyordu, oysa kurgu veri sekiz motorun
   kırılımını gösteriyordu: demo kendi içinde çelişiyordu. Artık demo
   verisi neyi gösteriyorsa sayı da o. */
function demoMotorlariYaz() {
  if (!demoKipi || !document.body) return;
  document.body.dataset.motorlar = D_MOTORLAR.map((m) => m.engine).join('|');
}

/* ——— DEMO ŞERİDİNİN BİÇİMİ ———
   ⚠️ Panelin kendi CSS'i `app.html` içinde; şerit oraya girmiyor çünkü
      yalnız demoda var olan bir öge ve panel kaynağını kirletmemeli. */
const DEMO_BICIM = `
/* ⚠️⚠️ SOL ALT, ORTALANMIŞ DEĞİL. Ortada iken çerez bandıyla üst üste
   biniyordu (ikisi de alt-orta sabit) ve şerit bandın arkasında kalıyordu:
   demonun en önemli cümlesi ilk ziyarette hiç okunmuyordu. */
#demoSerit {
  position: fixed; left: 18px; bottom: 18px;
  z-index: 9999;
  /* ⚠️⚠️ DİKEY YIĞIN, YATAY HAP DEĞİL. Yatay hâlde genişliği çerez bandının
     sol kenarını aşıyordu (1440'ta band ~411px'te başlıyor) ve "Ücretsiz
     başla" düğmesi bandın arkasında kalıyordu: şeridin çıkış yolu ilk
     ziyarette hiç tıklanamıyordu. Dar ve dikey hâlde ikisi yan yana
     duruyor. */
  display: flex; flex-direction: column; align-items: flex-start; gap: 10px;
  width: min(300px, calc(100vw - 36px));
  padding: 14px 16px; border-radius: 16px;
  background: #17171a; color: #f2f1ee;
  font-size: 13px; line-height: 1.45;
  box-shadow: 0 18px 44px -18px rgba(0,0,0,.6);
}
#demoSerit b { font-weight: 600; }
#demoSerit a {
  flex: none; padding: 8px 16px; border-radius: 999px; min-height: 36px;
  display: inline-flex; align-items: center;
  background: #fff; color: #17171a; text-decoration: none; font-weight: 600;
}
#demoSerit a:hover { background: #e6e5e1; }
body.cek-acik #demoSerit { display: none; }
@media (max-width: 720px) {
  /* ⚠️ Dar ekranda çerez bandı tam eni kaplıyor ve alt-ortada duruyor;
     şerit onun ÜSTÜNE çıkıyor (bandın ölçülen boyu + nefes). Band
     kapatılınca boşluk kalıyor, bu kabul edilebilir bedel. */
  #demoSerit { left: 12px; right: 12px; bottom: 12px; width: auto;
    flex-direction: row; align-items: center; justify-content: space-between;
    border-radius: 18px; padding: 12px; gap: 10px; }
  #demoSerit span { flex: 1 1 auto; min-width: 0; }
  #demoSerit span { flex: 1 1 100%; }
}
@media (max-width: 672px) and (pointer: coarse) {
  /* Mobil gezinme şeridi altta görünür kalmalı. */
  #demoSerit {
    bottom: calc(88px + env(safe-area-inset-bottom, 0px));
    padding: 9px 11px; border-radius: 13px; font-size: 11px; line-height: 1.3;
    box-shadow: 0 8px 24px rgba(0,0,0,.18);
  }
  #demoSerit a { min-height: 32px; padding: 6px 10px; white-space: nowrap; }
}
`;

if (demoKipi) {
  /* ⚠️ Jeton SAHTE ve yalnız yönlendirmenin kimlik kapısını geçmek için:
     `route()` `store.token` yoksa `/login`e atıyor. Ağa hiç çıkmıyor. */
  try { store.token = DEMO_JETON; store.role = 'USER'; } catch { /* depolama kapalı olabilir */ }
  const kur = () => { demoMotorlariYaz(); demoSeridiKur(); };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', kur);
  else kur();
}
