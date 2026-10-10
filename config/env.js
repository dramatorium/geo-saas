/**
 * Configuration Layer — Strict Environment Schema Validation
 *
 * Loads process.env via dotenv and validates every expected variable against
 * an explicit, vanilla-JavaScript schema. Any missing variable, wrong type,
 * or out-of-range value throws immediately at boot so the process never starts
 * in an invalid state.
 */

import dotenv from 'dotenv';

dotenv.config();

/**
 * Schema definition. Each key describes one environment variable.
 *  - type:     'number' | 'string' | 'enum'
 *  - required: throw if absent and no default is provided
 *  - default:  fallback value applied when the variable is undefined
 *  - values:   allowed members for 'enum' types
 *  - min/max:  inclusive numeric bounds for 'number' types
 *  - minLength: minimum string length
 *  - sensitive: mask when reporting
 *  - requiredInProduction: throw in production when absent
 *  - disallowInProduction: forbidden literal values in production
 */
const SCHEMA = {
  PORT: {
    type: 'number',
    required: false,
    default: 3000,
    min: 1,
    max: 65535,
  },
  NODE_ENV: {
    type: 'enum',
    required: false,
    default: 'development',
    values: ['development', 'production', 'test'],
  },
  DATABASE_URL: {
    type: 'string',
    required: false,
    requiredInProduction: true,
    sensitive: true,
  },
  REDIS_URL: {
    type: 'string',
    required: false,
    default: 'redis://127.0.0.1:6379',
    /* ⚠️⚠️ `sensitive` (2026-08-28 denetim bulgusu). Bu değer ÜRETİMDE parola
       taşımak ZORUNDA: `.env.production.example` ve `docker-compose.yml` ikisi
       de `redis://:<parola>@redis:6379` biçimini emrediyor ve
       `test/unit/guvenlik-sertlestirme.test.js` bu biçimi test ederek dayatıyor.
       Bayrak yokken `reportConfig()` her açılışta değeri DÜZ METİN olarak
       konteyner log'una yazıyordu; `DATABASE_URL` aynı biçimde ve maskeliydi,
       yani iki kardeşten biri sızıyordu. Parola oradan `docker compose logs`a
       ve konteynerin JSON log dosyasına düşüyor, api her
       yeniden başlatmada (deploy, crash-loop) tekrar yazıyordu.
       ⚠️ Redis erişimi bu üründe KOD ÇALIŞTIRMAYA eşdeğer: compose'un kendi
          notu tehdidi "kuyruğa iş enjekte edip worker üzerinde çalıştırma"
          diye tarif ediyor. */
    sensitive: true,
  },
  JWT_SECRET: {
    type: 'string',
    required: false,
    requiredInProduction: true,
    default: 'dev-insecure-secret-change-me',
    minLength: 24,
    sensitive: true,
    disallowInProduction: ['dev-insecure-secret-change-me'],
  },
  // Access token (kısa ömürlü). Refresh token sessiz yenilediği için kısa tutulur
  // → sızan access token'ın geçerlilik penceresi 12h yerine ~1h.
  JWT_TTL: {
    type: 'string',
    required: false,
    default: '1h',
  },
  // Refresh token ömrü (gün). Rotasyonlu + reuse-tespitli; logout/parola sıfırlama
  // / "tüm oturumları kapat" ile iptal edilir.
  REFRESH_TTL_DAYS: {
    type: 'number',
    required: false,
    default: 30,
    min: 1,
    max: 365,
  },
  AUTH_PUBLIC_BASE_URL: {
    type: 'string',
    required: false,
    default: 'http://localhost:3000',
  },
  // CORS allowlist (virgülle ayrılmış tam origin'ler). BOŞ (varsayılan) = cross-origin
  // YOK (same-origin servis; mevcut davranış). Ayrı frontend eklenince doldur, örn:
  // "https://app.okamihub.com,https://panel.okamihub.com".
  CORS_ALLOWED_ORIGINS: {
    type: 'string',
    required: false,
    default: '',
  },
  // bcrypt parola hash maliyeti (cost factor). 12 = makul-güçlü 2026 dengesi
  // (eski 10'dan sertleştirme). Mevcut düşük-cost hash'ler login'de şeffaf
  // yeniden hash'lenir. Testler hız için bunu düşürür (test/setup.js).
  BCRYPT_COST: {
    type: 'number',
    required: false,
    default: 12,
    min: 4,
    max: 15,
  },
  AUTH_VERIFY_TOKEN_TTL_MINUTES: {
    type: 'number',
    required: false,
    default: 60 * 24,
    min: 5,
    max: 60 * 24 * 7,
  },
  AUTH_RESET_TOKEN_TTL_MINUTES: {
    type: 'number',
    required: false,
    default: 60,
    min: 5,
    max: 60 * 24,
  },
  /* --- Hesap-bazlı brute-force kilidi (authController `login`) ---
     ⚠️⚠️ BU DÖRDÜ ŞEMADA OLMAK ZORUNDA. `env` nesnesi YALNIZ bu şemadan
        kuruluyor (`loadConfig`) ve `Object.freeze` ediliyor; şemada olmayan bir
        anahtar `.env`'de yazılı olsa bile `undefined` gelir. Dördü de
        `controllers/authController.js`te `Number(env.X) || sabit` ile
        okunuyordu, yani eşikler `.env`'den AYARLANAMIYORDU ve kodun kendi
        yorumu "env ile ayarlanabilir" diyerek operatörü yanıltıyordu.
        Varsayılanlar oradaki sabitlerin BİREBİR aynısı: davranış değişmiyor,
        yalnız düğme gerçekten bağlanıyor.
     ⚠️ İki eşik farklı işler yapıyor, birbirinin yerine geçmez:
        EMAIL_MAX yumuşak kilit (yalnız YANLIŞ parolayı reddeder),
        HARD_LOCK_MAX sert kilit (DOĞRU parolayı da reddeder). Sert eşiği
        yumuşağın altına indirmek, parolasını birkaç kez yanlış yazan gerçek
        kullanıcıyı dışarıda bırakır. */
  AUTH_LOCK_WINDOW_MIN: {
    type: 'number',
    required: false,
    default: 15,
    min: 1,
    max: 60 * 24,
  },
  AUTH_LOCK_EMAIL_MAX: {
    type: 'number',
    required: false,
    default: 5,
    min: 1,
    max: 1000,
  },
  AUTH_LOCK_IP_MAX: {
    type: 'number',
    required: false,
    default: 20,
    min: 1,
    max: 10000,
  },
  AUTH_HARD_LOCK_MAX: {
    type: 'number',
    required: false,
    default: 15,
    min: 1,
    max: 10000,
  },
  // --- Sahte/geçici e-posta savunması (kayıt guard'ı) ---
  // Bilinen tek-kullanımlık e-posta domainlerini kayıtta reddet (mailinator/yopmail…).
  BLOCK_DISPOSABLE_EMAILS: {
    type: 'enum',
    required: false,
    default: 'true',
    values: ['true', 'false'],
  },
  // Ek yasaklı domainler (virgülle ayrılmış) — kendi kara listeni ekle.
  EXTRA_BLOCKED_EMAIL_DOMAINS: {
    type: 'string',
    required: false,
    default: '',
  },
  // Kayıtta domain MX kaydını doğrula (mail alabiliyor mu). DNS gerektirir → VARSAYILAN
  // KAPALI (geçici DNS hatasında fail-open; açmak istersen 'true').
  REQUIRE_EMAIL_MX: {
    type: 'enum',
    required: false,
    default: 'false',
    values: ['true', 'false'],
  },
  // Gerçek-zamanlı disposable kontrolü (offline listenin KAÇIRDIĞI yeni domainler için).
  // VARSAYILAN AÇIK; FAIL-OPEN (API down/limit → meşru kullanıcı geçer). Yalnız offline
  // liste temizken çağrılır (bilinen disposable zaten anında reddedilir).
  EMAIL_DISPOSABLE_API: {
    type: 'enum',
    required: false,
    default: 'true',
    values: ['true', 'false'],
  },
  // Disposable kontrol API tabanı (anahtarsız). Boşaltılırsa kod varsayılanı kullanır.
  EMAIL_DISPOSABLE_API_URL: {
    type: 'string',
    required: false,
    default: 'https://www.validator.pizza/email',
  },
  // ——— ERİŞİM PROBU (services/probe) ———
  // "Site yurtdışı/tanınmayan çıkışlara kapalı mı" teşhisi. VARSAYILAN KAPALI:
  // ayrı tor konteynerleri gerektiriyor ve normal taramanın parçası değil.
  ACCESS_PROBE: {
    type: 'enum',
    required: false,
    default: 'false',
    values: ['true', 'false'],
  },
  // Ülke kodu → tor SOCKS adresi. "de=tor-eu:9050,us=tor-us:9050"
  // ⚠️ Her adres AYRI bir tor örneği olmalı; `ExitNodes` torrc'de global,
  //    istek başına ülke seçilemiyor. Boşsa prob kendini kapalı sayar.
  // ⚠️ TR ayağı BURAYA YAZILMAZ: Türkiye'de çıkış rölesi yok denecek kadar az.
  //    Referans örnek `safeGet` ile kendi sunucumuzdan alınıyor.
  TOR_EXITS: {
    type: 'string',
    required: false,
    default: '',
  },
  // Ülke başına örnek sayısı. ⚠️ 4'ün altına düşürme — karar motoru
  //    MIN_GECERLI=4 altında o ülkeyi "belirsiz" sayar ve prob hiçbir şey
  //    söyleyemez. Tor'un tek avantajı ucuz örneklem, azaltarak yok etme.
  ACCESS_PROBE_SAMPLES: {
    type: 'number',
    required: false,
    default: 8,
  },
  // Junk-hesap otomatik temizliği (haftalık): doğrulanmamış + disposable + grace'ten eski
  // hesapları sil + domainlerini kara listeye ekle. VARSAYILAN AÇIK.
  JUNK_ACCOUNT_CLEANUP: {
    type: 'enum',
    required: false,
    default: 'true',
    values: ['true', 'false'],
  },
  // Silmeden önce doğrulama için tanınan süre (gün). Meşru kullanıcı dakikalar içinde
  // doğrular → 7 gün fazlasıyla güvenli (yanlış-pozitif ~imkansız).
  JUNK_ACCOUNT_GRACE_DAYS: {
    type: 'number',
    required: false,
    default: 7,
    min: 1,
    max: 90,
  },
  // Güvenlik denetim izi (AuditLog) saklama süresi (gün). Bundan eski kayıtlar haftalık
  // retention'da silinir (KVKK süreli saklama + tablo şişmesin).
  AUDIT_LOG_RETENTION_DAYS: {
    type: 'number',
    required: false,
    default: 365,
    min: 30,
    max: 3650,
  },
  // Operasyonel /deep health endpoint'i için paylaşılan gizli token. Boşsa token
  // erişimi kapalıdır ve /deep yalnız ADMIN JWT ile görülebilir (asla public
  // değil). Ops monitör/script'leri X-Health-Token başlığıyla bunu gönderir.
  HEALTH_CHECK_TOKEN: {
    type: 'string',
    required: false,
    sensitive: true,
    minLength: 16,
  },
  // Opsiyonel: kod yoksa zarif degrade eder (checkout 503). Prod boot'u bloklamaz.
  IYZICO_API_KEY: {
    type: 'string',
    required: false,
    sensitive: true,
  },
  IYZICO_SECRET: {
    type: 'string',
    required: false,
    sensitive: true,
  },
  IYZICO_MERCHANT_ID: {
    type: 'string',
    required: false,
    sensitive: true,
  },
  IYZICO_BASE_URL: {
    type: 'string',
    required: false,
    default: 'https://sandbox-api.iyzipay.com',
  },
  BILLING_CALLBACK_URL: {
    type: 'string',
    required: false,
  },
  /* ⚠️⚠️ SEMBOLİK TEST PAKETİ ANAHTARI. 'true' iken katalogda ₺100'e PRO veren
     bir tek çekim paketi beliriyor. Amacı ödeme hattının GERÇEKTEN para alıp
     almadığını düşük tutarla denemek.
     ⚠️ VARSAYILAN KAPALI ve kapalıyken paket HİÇ VAR OLMUYOR (katalogda satır
        yok), yani uç bilinen bir id ile çağrılsa bile 400 döner. "Gizli ama
        var" bir paket, kaynağı gören herkes için ₺100'e PRO demek olurdu.
     ⚠️ Test bitince KAPAT. Açık kaldığını açılış logundaki uyarıdan görürsün. */
  BILLING_TEST_PAKETI: {
    type: 'string',
    required: false,
    default: 'false',
  },
  /* ⚠️ SEMBOLİK ABONELİK TEST PLANI referansları. `BILLING_TEST_PAKETI` açık VE
     ikisi de doluysa katalogda ₺100'lük bir ABONELİK paketi beliriyor.
     ⚠️ İKİSİ DE ŞART: yalnız giriş planı girilirse müşteri indirimli abone olur
        ama tekrar sayısı dolunca taşınacağı plan olmaz ve abonelik EXPIRED
        olur. Aynı kural gerçek paketlerde de geçerli.
     ⚠️ Bunlar sır değil, plan kimlikleri; anahtarlarla karıştırma. */
  IYZICO_TEST_GIRIS_PLAN_REFERENCE: {
    type: 'string',
    required: false,
  },
  IYZICO_TEST_LISTE_PLAN_REFERENCE: {
    type: 'string',
    required: false,
  },
  BILLING_RESULT_URL: {
    type: 'string',
    required: false,
  },
  /* ⚠️ HER SATILAN PAKET İÇİN AYRI REFERANS. Eskiden kademe başına ikiydi
     (PRO/AGENCY); 08-09'da katalog landing'e eşitlenince üç paketin de
     kademesi PRO oldu ve kademe başına referans yanlış tutar çekmeye yol
     açıyordu. Adlar `config/plans.js`teki `iyzicoPlanRefEnv` ile birebir. */
  IYZICO_SEO_GIRIS_PLAN_REFERENCE: {
    type: 'string',
    required: false,
    sensitive: true,
  },
  IYZICO_SEO_LISTE_PLAN_REFERENCE: {
    type: 'string',
    required: false,
    sensitive: true,
  },
  IYZICO_AI_GIRIS_PLAN_REFERENCE: {
    type: 'string',
    required: false,
    sensitive: true,
  },
  IYZICO_AI_LISTE_PLAN_REFERENCE: {
    type: 'string',
    required: false,
    sensitive: true,
  },
  IYZICO_KURUMSAL_GIRIS_PLAN_REFERENCE: {
    type: 'string',
    required: false,
    sensitive: true,
  },
  IYZICO_KURUMSAL_LISTE_PLAN_REFERENCE: {
    type: 'string',
    required: false,
    sensitive: true,
  },
  /* ⚠️⚠️ BAŞLANGIÇ PAKETİ BURAYA HIÇ EKLENMEMİŞTİ (2026-10-10 bulgusu).
     `config/plans.js` paketi `IYZICO_BASLANGIC_*` anahtarlarına bağlıyordu ama
     şema onları tanımıyordu; `env` nesnesi yalnız şemadaki anahtarları
     taşıdığı için değer `.env`e yazılsa bile `undefined` kalıyor ve
     `billingController` paketi "satın alınamaz" işaretliyordu. Yani paket
     katalogda görünüp ödeme adımında düşüyordu ve sebebi hiçbir yerde
     görünmüyordu: `.env` dolu, kod doğru, arada şema eksik.
     ⚠️ Nöbetçi: `test/plan-referans-semasi.test.js` artık `plans.js`teki her
        `iyzico*PlanRefEnv` adının burada tanımlı olduğunu şart koşuyor. */
  IYZICO_BASLANGIC_GIRIS_PLAN_REFERENCE: {
    type: 'string',
    required: false,
    sensitive: true,
  },
  IYZICO_BASLANGIC_LISTE_PLAN_REFERENCE: {
    type: 'string',
    required: false,
    sensitive: true,
  },
  // Opsiyonel: SMTP yoksa link log'a düşer (zarif). Prod boot'u bloklamaz.
  MAIL_HOST: {
    type: 'string',
    required: false,
  },
  MAIL_PORT: {
    type: 'number',
    required: false,
    default: 587,
    min: 1,
    max: 65535,
  },
  MAIL_SECURE: {
    type: 'enum',
    required: false,
    default: 'false',
    values: ['true', 'false'],
  },
  MAIL_USER: {
    type: 'string',
    required: false,
    sensitive: true,
  },
  MAIL_PASS: {
    type: 'string',
    required: false,
    sensitive: true,
  },
  MAIL_FROM: {
    type: 'string',
    required: false,
  },
  /* ⚠️ Varsayılan 09-15'e kadar "GEO SaaS"tı: prod env'de ad yazılı değilse
     müşteri gelen kutusunda eski ürün adını görüyordu. */
  MAIL_FROM_NAME: {
    type: 'string',
    required: false,
    default: 'Okami',
  },
  /* Yanıt adresi. Gönderen `noreply@` olsa da müşteri "Yanıtla" deyince mesaj
     okunan bir kutuya düşsün. Boşsa `CONTACT_INBOX` kullanılıyor
     (`services/mailer.js` -> `varsayilanYanitAdresi`). */
  MAIL_REPLY_TO: {
    type: 'string',
    required: false,
  },
  /* E-postadaki görsellerin (logo) tabanı. Yerelde de canlı alan adı, çünkü
     e-posta istemcisi localhost'a erişemez (`services/email/kabuk.js`). */
  MAIL_ASSET_BASE_URL: {
    type: 'string',
    required: false,
    default: 'https://www.okamihub.com',
  },
  /* Hoş geldin mektubunun otomatik gönderimi (kayıttan bir saat sonra, worker
     nöbeti, `services/scheduler/agentHeartbeat.js`). `false` acil durdurma:
     yeni kayıtlara mektup gitmez. Toplu betik etkilenmez, onu operatör elle
     çalıştırıyor. */
  HOSGELDIN_EPOSTASI: {
    type: 'enum',
    required: false,
    default: 'true',
    values: ['true', 'false'],
  },
  // Landing "Görüşme al" formunun düştüğü kutu. MAIL_FROM gönderen adresidir,
  // bu ise ALICI — ikisi ayrı olabilsin diye kendi anahtarı var. Varsayılan,
  // sayfada zaten yayınlanan adres (index.html .ct-list + footer .ft-soc).
  CONTACT_INBOX: {
    type: 'string',
    required: false,
    default: 'info@okamihub.com',
  },
  // --- Meta (Facebook/Instagram) Pixel + Conversions API ---
  // BİZİM pazarlama ölçümümüz. services/attribution/ga4Forward.js ile karıştırma:
  // o bir ürün özelliği (müşterinin GA4'üne yazar), bu bizim reklam hesabımız.
  //
  // ⚠️ ÜÇÜ DE İSTEĞE BAĞLI VE requiredInProduction DEĞİL, bilerek. Anahtar
  //    yoksa hem tarayıcı pikseli hem sunucu kanalı SESSİZCE uyuyor; ölçüm
  //    kapalı kalır ama iletişim formu, kayıt ve ödeme akışları aynen çalışır.
  //    Reklam ölçümü hiçbir zaman ödeme akışını düşürmemeli.
  // ⚠️ META_PIXEL_ID tarayıcıya da gidiyor (public/cerez.js içinde sabit).
  //    Piksel kimliği zaten herkese açık bir değer, gizli değil; buradaki kopya
  //    yalnız SUNUCU kanalı için. İkisi AYNI değeri taşımak zorunda, yoksa iki
  //    kanal iki ayrı piksele yazar ve tekilleştirme çalışmaz.
  META_PIXEL_ID: {
    type: 'string',
    required: false,
  },
  // ⚠️ Business Manager > Events Manager > Settings > Generate access token.
  //    KALICI jeton üret (kullanıcı jetonu 60 günde ölür ve ölçüm sessizce durur).
  META_CAPI_ACCESS_TOKEN: {
    type: 'string',
    required: false,
    sensitive: true,
  },
  // ⚠️ Meta sürümleri ~2 yıl destekliyor; sabit yazmak yerine env'den, çünkü
  //    sürüm düşünce Graph 400 döner ve fire-and-forget olduğu için SESSİZ kalır.
  META_CAPI_API_VERSION: {
    type: 'string',
    required: false,
    default: 'v21.0',
  },
  // ⚠️⚠️ YALNIZ TEST İÇİN. Events Manager > Test Events sekmesindeki kod.
  //    DOLUYKEN OLAYLAR GERÇEK RAPORLARA GİRMEZ, yalnız test panelinde görünür.
  //    Üretimde açık kalırsa dönüşüm ölçümü tamamen susar ve hiçbir hata basmaz;
  //    reportConfig() bu yüzden açıkken uyarı yazıyor.
  META_CAPI_TEST_EVENT_CODE: {
    type: 'string',
    required: false,
  },
  GEMINI_API_KEY: {
    type: 'string',
    required: false,
    requiredInProduction: true,
    sensitive: true,
  },
  GEMINI_MODEL: {
    type: 'string',
    required: false,
    default: 'gemini-2.5-flash',
  },
  // --- Çoklu motor atıf (multi-engine citation) ---
  // Anahtarı olmayan motor SESSİZCE atlanır (sahte skor yok). Gemini varsayılan.
  OPENAI_API_KEY: {
    type: 'string',
    required: false,
    sensitive: true,
  },
  /* ⚠️⚠️ ARAMA DESTEKLİ MODEL OLMAK ZORUNDA. Bu motor "marka AI cevabında
     anılıyor mu" sorusunu ölçüyor; web araması yapmayan bir model soruyu
     hafızasından cevaplar ve ölçüm anlamını kaybeder. Düz `gpt-4o` ya da
     `gpt-4.1` buraya YAZILAMAZ.
     ⚠️⚠️ `gpt-4o-search-preview` 09-03'te DEPRECATED oldu ve motor her taramada
     404 alıp atlanıyordu: panelde "1/8 motor ölçüm yapamadı" bildirimi bunun
     karşılığı. OpenAI'nin katkısı 0'a düşmüştü ama skor yine de yazılıyordu.
     ⚠️ `gpt-4o-mini-search-preview` de aynı gün deprecated; ikisi de model
     LİSTESİNDE görünmeye devam ediyor, yani listede olması çağrılabilir olduğu
     anlamına GELMİYOR. Değiştirmeden önce gerçek bir çağrı yap.
     ⚠️ Yeni varsayılan canlı uçtan doğrulandı (09-03). */
  OPENAI_MODEL: {
    type: 'string',
    required: false,
    default: 'gpt-5-search-api',
  },
  // Üretken (generative) fallback modeli — Gemini doluyken FAQ/rapor/llms.txt vb.
  // için ucuz, arama-gerektirmeyen model.
  OPENAI_GEN_MODEL: {
    type: 'string',
    required: false,
    default: 'gpt-4o-mini',
  },
  PERPLEXITY_API_KEY: {
    type: 'string',
    required: false,
    sensitive: true,
  },
  PERPLEXITY_MODEL: {
    type: 'string',
    required: false,
    default: 'sonar',
  },
  // Anthropic (Claude) atıf motoru — web_search server tool ile. Anahtar yoksa
  // motor SESSİZCE atlanır (sahte skor yok). Ölçüm ucuz olsun diye Haiku varsayılan.
  ANTHROPIC_API_KEY: {
    type: 'string',
    required: false,
    sensitive: true,
  },
  ANTHROPIC_MODEL: {
    type: 'string',
    required: false,
    default: 'claude-haiku-4-5-20251001',
  },
  // xAI (Grok) atıf motoru — OpenAI-uyumlu chat completions + canlı arama (citations).
  // Anahtar yoksa motor SESSİZCE atlanır (sahte skor yok).
  XAI_API_KEY: {
    type: 'string',
    required: false,
    sensitive: true,
  },
  XAI_MODEL: {
    type: 'string',
    required: false,
    default: 'grok-4.3',
  },
  /* ⚠️⚠️ xAI CANLI ARAMASI OPT-IN ve bu ürün için ZORUNLU (09-06 bulgusu).
     Gönderilmezse Grok web'e hiç bakmıyor, yanıtta `citations` dönmüyor ve
     `detect.js` içindeki `cited = sources.some(...)` yüzünden bu motorun atıf
     oranı YAPISAL olarak sıfır kalıyordu; motor "çalışıyor", cevap veriyor,
     skor üretiyor ve ölçtüğü şey modelin eğitim hafızası oluyordu.
     ⚠️ ÜCRETLİ: xAI canlı aramayı KAYNAK BAŞINA faturalandırıyor. Kapatmak
        mümkün, ama kapalıyken motorun atıf ölçümü anlamsız; o yüzden kapatan
        kişi `arama: 'kapali'` künyesini kayıtta görüyor ve eski/yeni skorlar
        kıyaslanamaz işaretleniyor. */
  XAI_LIVE_SEARCH: {
    type: 'boolean',
    required: false,
    default: true,
  },
  /* Sorgu başına en fazla kaynak. Maliyet tavanı; ölçüm için 8 fazlasıyla
     yeterli (marka ilk sayfada anılıyorsa zaten ilk kaynaklarda görünür). */
  XAI_MAX_SEARCH_RESULTS: {
    type: 'number',
    required: false,
    default: 8,
    min: 1,
    max: 30,
  },
  // Google AI Overviews (SGE) takibi — SerpApi üzerinden bir citation motoru.
  // Anahtar yoksa motor sessizce atlanır (sahte skor yok). ÜCRETLİ (her sorgu
  // bir SerpApi araması harcar) — bilinçli aç.
  SERPAPI_KEY: {
    type: 'string',
    required: false,
    sensitive: true,
  },
  SERPAPI_BASE_URL: {
    type: 'string',
    required: false,
    default: 'https://serpapi.com/search.json',
  },
  // Türkçe/Türkiye coğrafi hedefleme (AI Overviews ülke/dile göre değişir).
  SERPAPI_GOOGLE_DOMAIN: {
    type: 'string',
    required: false,
    default: 'google.com.tr',
  },
  SERPAPI_GL: {
    type: 'string',
    required: false,
    default: 'tr',
  },
  SERPAPI_HL: {
    type: 'string',
    required: false,
    default: 'tr',
  },
  // Hangi motorlar etkin: 'auto' (anahtarı olan tüm motorlar) veya virgüllü liste
  // (örn. 'gemini,perplexity'). Varsayılan 'auto'.
  CITATION_ENGINES: {
    type: 'string',
    required: false,
    default: 'auto',
  },
  // Google Places (yorum/puan sinyali). Anahtar yoksa özellik sessizce atlanır.
  GOOGLE_PLACES_API_KEY: {
    type: 'string',
    required: false,
    sensitive: true,
  },
  // --- Google Search Console entegrasyonu (crawl/index sinyali #7) ---
  // Hepsi opsiyonel: biri bile eksikse GSC "yapılandırılmamış" sayılır ve
  // bağlanma akışı 503 ile zarifçe reddedilir (boot'u bloklamaz).
  GOOGLE_OAUTH_CLIENT_ID: {
    type: 'string',
    required: false,
    sensitive: true,
  },
  GOOGLE_OAUTH_CLIENT_SECRET: {
    type: 'string',
    required: false,
    sensitive: true,
  },
  // OAuth redirect URI — Google Cloud konsolundakiyle BİREBİR aynı olmalı.
  // Boşsa kod AUTH_PUBLIC_BASE_URL'den türetir (/api/v1/gsc/oauth/callback).
  GOOGLE_OAUTH_REDIRECT_URI: {
    type: 'string',
    required: false,
  },
  /* Google ile GİRİŞ için AYRI redirect URI (08-19).
     ⚠️⚠️ GSC'ninkiyle AYNI OLAMAZ ve bu tesadüfi bir ayrım değil: Google
        `code`u yalnız isteği başlatan `redirect_uri`ye geri veriyor ve iki akış
        BAŞKA uçlara düşüyor (`/api/v1/gsc/oauth/callback` bir tenant'a Search
        Console bağlıyor, `/api/auth/google/callback` oturum açıyor). Tek URI
        kullanılsaydı giriş denemesi GSC callback'ine düşer, orada `state`
        `purpose:'gsc-oauth'` beklediği için 400 alırdı.
     ⚠️ İKİSİ DE Google Cloud konsolunda KAYITLI olmak zorunda; konsol tam
        eşleşme arıyor, kayıtsız URI `redirect_uri_mismatch` verir.
     Boşsa `AUTH_PUBLIC_BASE_URL`den türetiliyor. Aynı OAuth istemcisi
     (client id/secret) paylaşılıyor, ayrı bir uygulama gerekmiyor. */
  GOOGLE_LOGIN_REDIRECT_URI: {
    type: 'string',
    required: false,
  },
  // secretBox şifreleme anahtarı (AES-256-GCM; sha256 ile 32 bayta türetilir).
  // DB'de saklanan sırları şifreler: GSC refresh token VE WordPress Application
  // Password (WpConnection). Boşsa hem GSC bağlanma hem WP yayını kapalıdır
  // (sırrı güvenle saklayamayız). Üretimde uzun rastgele bir değer ata.
  GSC_TOKEN_ENC_KEY: {
    type: 'string',
    required: false,
    requiredInProduction: true, // üretimde sır şifreleme anahtarı ZORUNLU (GSC/WP sırları)
    sensitive: true,
    minLength: 32, // ≥256-bit entropi kaynağı (sha256 ile 32 bayta türetilir); 16 zayıftı
  },
  SEMANTIC_SERVICE_URL: {
    type: 'string',
    required: false,
    default: 'http://localhost:8000',
  },
  /* ⚠️ 5000 -> 20000 (08-16). Eski varsayılan, servisin SOĞUK başlangıcından
     kısaydı: modeller lazy yükleniyordu (`nlp.py`) ve ilk istek torch + iki
     BERT'i diskten yüklemeyi bekliyordu (ölçülen tipik 5-20 sn), yani ilk çağrı
     zaman aşımına düşüp `pythonBridge.js` üzerinden SESSİZCE boş skora
     dönebiliyordu. Servis artık açılışta ısınıyor, bu değer de ikinci emniyet.
     ⚠️ Sıcak yolda tipik maliyet ~1 sn (baskın kısım NER); 20 sn cömert ama
        bedeli yok, çünkü normalde hiç beklenmiyor. */
  SEMANTIC_TIMEOUT_MS: {
    type: 'number',
    required: false,
    default: 20000,
    min: 500,
    max: 120000,
  },
  /* ⚠️⚠️ WORKER KAPANIŞ TAVANI (2026-08-28). `services/queue/worker.js`
     kapanırken BullMQ `close()` aktif işin bitmesini bekliyor; bir
     `CITATION_SCAN` işi başına 120'ye varan sağlayıcı çağrısı düşüyor, yani
     dakikalar sürebiliyor. Tavan olmadan Docker'ın penceresi dolunca SIGKILL
     geliyor ve BullMQ işi BAŞTAN çalıştırıyor: ücretli çağrı ve yan etkiler
     tekrarlanıyor, belirtisi sessiz.
     ⚠️ `docker-compose.yml` -> `worker.stop_grace_period` BU DEĞERDEN BÜYÜK
        olmalı (bugün 30 sn), yoksa süreç kendi tavanına varmadan SIGKILL yer
        ve tavan hiç işe yaramaz. İkisi birlikte anlam taşıyor.
     ⚠️⚠️ ÜST SINIR 120 SN İDİ VE AYNI COMMIT'İN YAZDIĞI DEĞİŞMEZİ ÇİĞNİYORDU
        (2026-08-28 gerileme bulgusu). Şema 120 sn'ye izin veriyordu ama pencere
        30 sn; operatör `.env`e 60000 yazsa doğrulamadan geçiyor, uygulama
        açılıyor ve Docker 30 sn'de SIGKILL veriyor. Süreç kendi tavanına HİÇ
        VARMIYOR, yani tavan hiç işe yaramıyor ve düzeltmenin engellemek için
        yazıldığı şey (uçuştaki işin baştan koşması, 120'ye varan ücretli çağrı)
        aynen oluyordu. `.env.production.example` "pencereden KÜÇÜK olmalı"
        diyordu, bu şema "120 sn'ye kadar serbest" diyordu; ikisi aynı commit'te
        ve çelişiyorlardı.
        Üst sınır penceren(30 sn) altına, 25 sn'ye indirildi. Pencereyi
        büyütmeden bu sayıyı büyütme; ikisi birlikte anlam taşıyor. */
  WORKER_SHUTDOWN_TIMEOUT_MS: {
    type: 'number',
    required: false,
    default: 25000,
    min: 1000,
    max: 25000,
  },
  // İzole headless render servisi (geo-render-service). BOŞSA render kapalı:
  // tüm site çekimleri bugünkü gibi yalnız statik kalır (Faz 2 fallback devre dışı).
  // Compose'da iç URL: http://render:3000
  RENDER_SERVICE_URL: {
    type: 'string',
    required: false,
  },
  RENDER_TIMEOUT_MS: {
    type: 'number',
    required: false,
    default: 20000,
    min: 1000,
    max: 60000,
  },
  // Render servisinin JSON yanıtı için API/worker bellek tavanı. Render servisi
  // HTML'i daha düşük bir sınırda keser; JSON escaping payı için bu daha yüksektir.
  RENDER_MAX_RESPONSE_BYTES: {
    type: 'number',
    required: false,
    default: 32 * 1024 * 1024,
    min: 1024 * 1024,
    max: 64 * 1024 * 1024,
  },
  AGENT_CRON: {
    type: 'string',
    required: false,
    default: '0 3 * * 0',
  },
  /* Günlük tarama nöbeti (yalnız paketinde `taramaSikligi: 'GÜNLÜK'` yazan
     workspace'ler; bugün SEO + AI SEO Paketi Pro). Haftalık nöbet Pazar 03:00'te
     başlayıp dakikalarca sürebildiği için günlük 04:00'e alındı; çakışma olsa
     bile dedupe penceresi ikinci taramayı açmaz. `.env`e YAZMAK ZORUNLU DEĞİL;
     varsayılan yeterli, yalnız saati değiştirmek isteyen ekler. */
  AGENT_DAILY_CRON: {
    type: 'string',
    required: false,
    default: '0 4 * * *',
  },
  AGENT_TZ: {
    type: 'string',
    required: false,
    default: 'Europe/Istanbul',
  },
  CONTENT_GAP_THRESHOLD: {
    type: 'number',
    required: false,
    default: 0.45,
    min: 0,
    max: 1,
  },
  LOG_LEVEL: {
    type: 'enum',
    required: false,
    default: 'info',
    values: ['error', 'warn', 'info', 'http', 'verbose', 'debug', 'silly'],
  },
  /* Blog yayınlandığında Next'in sayfa önbelleğini tazelemek için paylaşılan
     anahtar. YOKSA tazeleme atlanıyor (hata değil): yerelde Next ayakta
     olmayabilir. Üretimde eksikse belirtisi "yazıyı yayınladım ama sitede
     görünmüyor" olur ve önbellek süresi dolana kadar sürer; bu yüzden
     `services/blog/nextYenile.js` eksikliği UYARI olarak logluyor.
     ⚠️ Aynı değer landing tarafında da tanımlı olmalı (`REVALIDATE_SECRET`),
        yoksa Next isteği reddeder. */
  REVALIDATE_SECRET: {
    type: 'string',
    required: false,
    sensitive: true,
  },

  // --- Observability (#9) — hepsi opsiyonel; yoksa zarif degrade (sadece log) ---
  // Sentry hata izleme. DSN yoksa SDK init edilmez (no-op).
  SENTRY_DSN: {
    type: 'string',
    required: false,
    sensitive: true,
  },
  SENTRY_TRACES_SAMPLE_RATE: {
    type: 'number',
    required: false,
    default: 0,
    min: 0,
    max: 1,
  },
  // Uyarı kanalı: Slack/Discord/genel webhook. Yoksa uyarılar yalnızca loglanır.
  ALERT_WEBHOOK_URL: {
    type: 'string',
    required: false,
    sensitive: true,
  },
  // Bu seviyenin altındaki uyarılar dışarı gönderilmez (yine loglanır).
  ALERT_MIN_LEVEL: {
    type: 'enum',
    required: false,
    default: 'warn',
    values: ['info', 'warn', 'error', 'critical'],
  },
  // Aynı uyarı anahtarı için tekrar-gönderim susturma süresi (alarm fırtınası önler).
  ALERT_COOLDOWN_SECONDS: {
    type: 'number',
    required: false,
    default: 900,
    min: 0,
    max: 86400,
  },
  // Kuyruk birikmesi: toplam bekleyen iş bu eşiği aşarsa uyarı.
  QUEUE_LAG_ALERT_THRESHOLD: {
    type: 'number',
    required: false,
    default: 50,
    min: 1,
    max: 100000,
  },
  QUEUE_LAG_CHECK_MS: {
    type: 'number',
    required: false,
    default: 60000,
    min: 10000,
    max: 3600000,
  },
  // Abonelik/ödeme anomali taraması cron + eşikleri.
  FINANCIAL_ANOMALY_CRON: {
    type: 'string',
    required: false,
    default: '0 * * * *', // saatlik
  },
  FINANCIAL_ANOMALY_WINDOW_HOURS: {
    type: 'number',
    required: false,
    default: 24,
    min: 1,
    max: 168,
  },
  FAILED_PAYMENT_ALERT_THRESHOLD: {
    type: 'number',
    required: false,
    default: 5,
    min: 1,
    max: 10000,
  },
  STUCK_RESERVATION_HOURS: {
    type: 'number',
    required: false,
    default: 6,
    min: 1,
    max: 720,
  },
  // --- Pilot / Growth (#10) ---
  // Haftalık pilot rapor e-postası (SMTP varsa gönderir, yoksa log'a düşer).
  PILOT_EMAILS_ENABLED: {
    type: 'enum',
    required: false,
    default: 'true',
    values: ['true', 'false'],
  },
  // Haftalık ajanda otomatik SERP rank takibi (#Faz 3). SerpApi ÜCRETLİ + AI
  // Overviews ile aynı kotayı paylaşır → VARSAYILAN KAPALI (kota sessiz yanmasın).
  // Açmak için 'true'; ayrıca SERPAPI_KEY gerekir.
  SERP_RANK_WEEKLY: {
    type: 'enum',
    required: false,
    default: 'false',
    values: ['true', 'false'],
  },
  // Beacon (AI-trafik/tarayıcı atfı) kötüye-kullanım + tablo şişme koruması.
  // Meşru beacon hacmi tenant başına tek hanelidir; tavan bolca üstünde tutulur.
  BEACON_RATE_MAX: {
    type: 'number',
    required: false,
    default: 60, // tenant başına /dk (visit + crawl ayrı kovalar)
    min: 1,
    max: 5000,
  },
  // Haftalık heartbeat bu günden eski AiReferralHit/AiCrawlHit satırlarını siler.
  BEACON_RETENTION_DAYS: {
    type: 'number',
    required: false,
    default: 180,
    min: 7,
    max: 3650,
  },
  // SerpRankCheck saklama penceresi (gün). Düşük hacim (manuel/opt-in haftalık).
  SERP_RETENTION_DAYS: {
    type: 'number',
    required: false,
    default: 365,
    min: 30,
    max: 3650,
  },
  // TechnicalCrawl saklama penceresi (gün). Düşük hacim (ADMIN tetikli).
  CRAWL_RETENTION_DAYS: {
    type: 'number',
    required: false,
    default: 365,
    min: 30,
    max: 3650,
  },
  /* CitationMetric YAŞ değil SAYI ile sınırlanır: tenant başına en yeni N tarama
     korunur (tüm okuyucular take≤100/7g-pencere kullanır → 200 hepsini kapsar +
     pilot baseline'ı korur). Yaş-bazlı silme baseline'ı kaydırabilirdi.
     ⚠️ 08-19: aynı düğme `BenchmarkingResult` ve `ComparisonMetric` için de
        geçerli. Ayrı anahtar BİLEREK açılmadı: üç tablo TEK zaman çizelgesini
        besliyor (`insightsController` → `buildVisibilityTimeline(metrics,
        benchmark, comparison)`, üçü de take 90). Farklı pencereler grafiğin
        rakip çizgisini müşteri çizgisinden önce bitirirdi. */
  METRIC_RETENTION_KEEP: {
    type: 'number',
    required: false,
    default: 200,
    min: 100,
    max: 100000,
  },
  // Usage muhasebesi geçmişi (gün): aylık usageEvent + terminal usageReservation
  // bundan eskileyse silinir. 'lifetime'/'sites' kalıcı kota markerleri ASLA silinmez.
  USAGE_RETENTION_DAYS: {
    type: 'number',
    required: false,
    default: 365,
    min: 60,
    max: 3650,
  },
  /* ⚠️ Bu ikisi `services/maintenance/retention.js`te ZATEN okunuyordu
     (`Number(env.X) || sabit`) ama şemada yoktu, yani `.env`'e yazmak hiçbir
     şey değiştirmiyordu. `AUTH_LOCK_*` ile aynı sınıf. Varsayılanlar oradaki
     sabitlerin birebir aynısı: davranış değişmiyor, düğme bağlanıyor. */
  // Studio analiz koşusu geçmişi: doküman başına en yeni N koşu korunur.
  // YAŞ değil SAYI, çünkü koşu başına site parmak izi megabaytlarca olabiliyor
  // ve az koşan bir doküman yaş kuralıyla tüm geçmişini kaybederdi.
  ANALYSIS_RUN_KEEP: {
    type: 'number',
    required: false,
    default: 5,
    min: 1,
    max: 1000,
  },
  // Park edilmiş (dead-letter) iş geçmişi (gün).
  // ⚠️ Kısaltmadan önce düşün: bu pencere, bir sağlayıcı kesintisinde park olan
  //    işlerin elle yeniden çalıştırılabildiği tek süre.
  DLQ_RETENTION_DAYS: {
    type: 'number',
    required: false,
    default: 30,
    min: 1,
    max: 3650,
  },

  /* ───── 08-19: hiç budanmayan 11 tablonun pencereleri ─────
     Gerekçelerin tamamı `services/maintenance/retention.js` içindeki budayıcı
     başlıklarında (kim okuyor, hangi pencereyle). Buradaki notlar YALNIZ
     "değeri değiştirirken neyi kırarsın" özeti. */

  // BoostRun: tenant başına en yeni N koşu. SAYI, çünkü satır pilot raporunun
  // "önce" fotoğrafını (`baselineQueries`) taşıyor; yaş kuralı müşteriye yanlış
  // lift gösterirdi. Ölçülen en geniş tenant penceresi 100 (trendEngine).
  // ⚠️ 100'ün ALTINA düşürme: boost cooldown/genişletme politikası son 100 koşuyu
  //    okuyor, altına inince aynı strateji tekrar tekrar boost edilmeye başlar.
  BOOST_RUN_RETENTION_KEEP: {
    type: 'number',
    required: false,
    default: 200,
    min: 100,
    max: 100000,
  },
  // ContentRevision: DOKÜMAN başına en yeni N revision. Panel doküman detayında
  // 20 revision gösteriyor; 50 onun 2,5 katı.
  // ⚠️ APPROVED ve dağıtımı olan revision'lar bu sayıdan bağımsız korunuyor.
  CONTENT_REVISION_KEEP: {
    type: 'number',
    required: false,
    default: 50,
    min: 20,
    max: 10000,
  },
  // ContentDeployment: DOKÜMAN başına en yeni N dağıtım.
  // ⚠️ 20'nin ALTINA düşürme: Edge canlı içeriği "en yeni 20 dağıtım içindeki
  //    ilk servis edilebilir kayıt"tan çözüyor (services/connectors/edgeConnector.js).
  CONTENT_DEPLOYMENT_KEEP: {
    type: 'number',
    required: false,
    default: 50,
    min: 20,
    max: 10000,
  },
  // WeeklyReport: tenant başına en yeni N haftalık rapor. Tek okuyucu yalnız EN
  // YENİ satırı istiyor; 104 ≈ iki yıllık arşiv. SAYI, çünkü yaş kuralı raporu
  // duran bir tenant'ın panelindeki kartı boşaltırdı.
  WEEKLY_REPORT_KEEP: {
    type: 'number',
    required: false,
    default: 104,
    min: 4,
    max: 10000,
  },
  // ContentDraft saklama penceresi (gün); YALNIZ ARCHIVED/FAILED taslaklara
  // uygulanır. DRAFT/APPROVED onay kuyruğu, PUBLISHED müşterinin canlı içeriği:
  // üçü de bu pencereden etkilenmez.
  CONTENT_DRAFT_RETENTION_DAYS: {
    type: 'number',
    required: false,
    default: 180,
    min: 30,
    max: 3650,
  },
  /* ActionProgress saklama penceresi (gün) = kullanıcının "yapıldı" işareti.
     ⚠️ ALT SINIR 90 KASITLI. Tamamlanan iş İKİ tam taramadan sonra listeden
        düşüyor (`insightsController` TAMAMLANAN_DUSME_TARAMASI) ve skor gözlemi
        tamamlamadan SONRAKİ İLK taramayı bekliyor. Haftalık temposu olan bir
        tenant'ta iki tarama ≈ 14 gün, aylık tarayanda ≈ 60 gün; 90 en seyrek
        temposu olan tenant'ta bile pencereyi kapatmıyor. Daha kısa bir değer,
        kullanıcının işaretini o gözlem tamamlanmadan siler ve iş görev
        listesine "yapılmadı" diye geri gelir. */
  ACTION_PROGRESS_RETENTION_DAYS: {
    type: 'number',
    required: false,
    default: 365,
    min: 90,
    max: 3650,
  },

  /* ⚠️⚠️ SAĞLAYICI FİYATI KODA GÖMÜLMÜYOR, ORTAMDAN GELİYOR (Faz 1, 09-03).
     `config/plans.js` deseni BİZİM fiyatlarımız için doğru: orada her sayının
     yanında ölçülmüş gerekçe duruyor ve fiyatı biz belirliyoruz. Sağlayıcı
     fiyatı bizim kontrolümüzde DEĞİL, sık değişiyor ve hesap kademesine göre
     farklı; koda gömmek bu deponun tekrar tekrar yakaladığı "bayat sayı"
     sınıfının aynısı olurdu (bkz. "8 motor" ayrışması, "3 rakip" beş yerde).
     ⚠️ TANIMSIZ MODELİN MALİYETİ 0 DEĞİL `null` YAZILIR ve panel bunu
        `FIYAT_YOK` diye söyler. Bilinmeyeni sıfır yazmak "bedavaya çalıştı"
        demek olurdu.
     Biçim, sağlayıcının ilan ettiği birimle AYNI (1 milyon jeton başına ABD
     doları), böylece fiyat sayfasından kopyalanabiliyor:
       {"gemini-2.5-flash":{"girdi":0.30,"cikti":2.50}}
     Bozuk JSON çağrıyı DÜŞÜRMEZ, boş tabloya düşer (services/llm/maliyet.js). */
  /* ⚠️⚠️ AGI BESLEME MÜHÜR ANAHTARI. Dışarıya verilen her olgunun "bunu Okami
     sundu" beyanını HMAC ile imzalar (`services/agi/muhur.js`).
     ⚠️ TANIMLI DEĞİLSE İMZA UYDURULMUYOR: besleme `muhurlu: false` diyor ve
        olgular `muhur: null` taşıyor. Sahte ya da anahtarsız bir imza,
        imzasız olmaktan KÖTÜDÜR; tüketici doğrulanmış sanır.
     ⚠️ Mühür "bu bilgi DOĞRUDUR" demiyor, "bu bilgiyi BİZ VERDİK" diyor.
        Doğruluk bilgisi olgunun kendi `dogrulama` alanında. */
  /* ⚠️⚠️ GENEL AJAN DURDURMA ANAHTARI. 'true' iken HİÇBİR ajan koşmuyor;
     tavan hesabına, cüzdan ayarına, manifeste BAKILMIYOR ve veritabanı
     okunmadan önce devreye giriyor (veritabanı erişilemezken de durdurabilmek
     gerekiyor). Bir durdurma anahtarının tek işlevi koşulsuz olmasıdır;
     "şu durumda geçerli" bir istisna, onu ihtiyaç anında işe yaramaz yapar.
     ⚠️ Çalışma alanı bazlı durdurma AYRI ve veritabanında (`AgentWallet`). */
  /* ⚠️⚠️ PAHALI İŞ EŞİĞİ (mikro-USD). Tahmini bu değeri aşan bir iş, manifesti
     "onay gerekmez" dese bile AÇIK KULLANICI ONAYI istiyor.
     ⚠️ Eşiğin işe yaraması TAHMİNİN VAR OLMASINA bağlı: geçmişi olmayan bir
        ajanda tahmin `null` ve eşik devreye giremez. O durumda kullanıcıya
        tavan gösteriliyor ve bunun tahmin OLMADIĞI söyleniyor; sessizce
        "ucuz" varsayılmıyor.
     Varsayılan 20000 = 0,02 USD. */
  /* ⚠️⚠️ KADEMELİ AÇILIŞ YÜZDELERİ. Biçim: `BAYRAK=yuzde,BAYRAK=yuzde`.
     Örn. `KIRMIZI_TAKIM=10,BILGI_KATMANI=100`. Tanımsız bayrak = 0 (KAPALI).
     ⚠️ Bozuk bir değer de 0 sayılıyor: yapılandırma hatasının güvenli tarafı
        "özellik açılmadı", "herkese açıldı" değil. */
  OZELLIK_YUZDELERI: {
    type: 'string',
    required: false,
    default: '',
  },

  PAHALI_IS_ESIGI_MIKRO_USD: {
    type: 'number',
    required: false,
    default: 20000,
  },

  AJANLAR_DURDURULDU: {
    type: 'string',
    required: false,
    default: 'false',
  },

  AGI_MUHUR_ANAHTARI: {
    type: 'string',
    required: false,
    default: '',
  },

  LLM_FIYAT_TABLOSU: {
    type: 'string',
    required: false,
    default: '',
  },

  /* LLM çağrı kaydının saklama süresi. Muhasebe kaydı olduğu için diğer
     ölçüm tablolarından UZUN: aylık maliyet karşılaştırması bir yıl geriye
     bakabilmeli. */
  LLM_CALL_RETENTION_DAYS: {
    type: 'number',
    required: false,
    default: 400,
    min: 30,
    max: 3650,
  },
};

/**
 * Assertion helper. Throws a descriptive Error when condition is falsy.
 * @param {boolean} condition
 * @param {string} message
 */
function assert(condition, message) {
  if (!condition) {
    throw new Error(`[CONFIG VALIDATION ERROR] ${message}`);
  }
}

/**
 * Coerce and validate a single raw value against its schema rule.
 * @param {string} key
 * @param {string|undefined} rawValue
 * @param {object} rule
 * @param {boolean} isProduction
 * @returns {number|string}
 */
function validateValue(key, rawValue, rule, isProduction) {
  const isMissing = rawValue === undefined || rawValue === null || rawValue === '';

  if (isMissing) {
    assert(
      !rule.required && !(isProduction && rule.requiredInProduction),
      `Environment variable "${key}" is required but was not provided.`
    );
    // Apply default when not required.
    return rule.default;
  }

  if (rule.type === 'number') {
    const num = Number(rawValue);
    assert(
      Number.isFinite(num),
      `Environment variable "${key}" must be a valid number, received "${rawValue}".`
    );
    if (typeof rule.min === 'number') {
      assert(
        num >= rule.min,
        `Environment variable "${key}" must be >= ${rule.min}, received ${num}.`
      );
    }
    if (typeof rule.max === 'number') {
      assert(
        num <= rule.max,
        `Environment variable "${key}" must be <= ${rule.max}, received ${num}.`
      );
    }
    return num;
  }

  if (rule.type === 'enum') {
    assert(
      Array.isArray(rule.values) && rule.values.includes(rawValue),
      `Environment variable "${key}" must be one of [${rule.values.join(', ')}], received "${rawValue}".`
    );
    return rawValue;
  }

  // Default: string type.
  assert(
    typeof rawValue === 'string',
    `Environment variable "${key}" must be a string.`
  );
  if (typeof rule.minLength === 'number') {
    assert(
      rawValue.length >= rule.minLength,
      `Environment variable "${key}" must be at least ${rule.minLength} characters long.`
    );
  }
  if (isProduction && Array.isArray(rule.disallowInProduction)) {
    assert(
      !rule.disallowInProduction.includes(rawValue),
      `Environment variable "${key}" uses an insecure production value.`
    );
  }
  return rawValue;
}

/**
 * Run validation across the whole schema and build a frozen config object.
 * @returns {Readonly<{PORT:number, NODE_ENV:string}>}
 */
function loadConfig() {
  const config = {};
  const keys = Object.keys(SCHEMA);
  const nodeEnv = process.env.NODE_ENV || SCHEMA.NODE_ENV.default;
  const isProduction = nodeEnv === 'production';

  for (let i = 0; i < keys.length; i += 1) {
    const key = keys[i];
    const rule = SCHEMA[key];
    config[key] = validateValue(key, process.env[key], rule, isProduction);
  }

  return Object.freeze(config);
}

const env = loadConfig();

function reportValue(key) {
  const value = env[key];
  if (SCHEMA[key]?.sensitive) {
    return value ? '[set]' : '[not set]';
  }
  return value;
}

/**
 * Emit a human-readable summary of the validated configuration. Called during
 * server boot to prove that validation succeeded.
 */
export function reportConfig() {
  /* eslint-disable no-console */
  console.log('────────────────────────────────────────────');
  console.log(' GEO SaaS — Configuration Validation PASSED');
  console.log('────────────────────────────────────────────');
  Object.keys(env).forEach((key) => {
    console.log(`   ${key.padEnd(22)} = ${reportValue(key)}`);
  });
  /* ⚠️⚠️ SESSİZ SANDBOX TUZAĞI: `IYZICO_BASE_URL` varsayılanı bilerek sandbox
     (yanlış tarafa düşmek para çekmekten iyidir), ama üretimde bu varsayılanda
     kalırsa site tamamen çalışır görünür — checkout 201 döner, form açılır,
     kart bile girilir — ve HİÇBİR gerçek tahsilat olmaz. 08-10'da canlıda tam
     olarak bu durumdaydı ("Sandbox Merchant Name" ile). Tek satır uyarı, sessiz
     gelir kaybından ucuz. */
  if (env.NODE_ENV === 'production' && /sandbox/i.test(env.IYZICO_BASE_URL || '')) {
    console.warn('   ⚠️  DİKKAT: IYZICO_BASE_URL sandbox — üretimde GERÇEK TAHSİLAT YAPILMIYOR.');
  }
  /* ⚠️⚠️ AÇIK KALMIŞ TEST PAKETİ = ₺100'E PRO. Sandbox uyarısıyla aynı sınıf:
     sistem tamamen çalışır görünür ve kimse fark etmez. */
  if (String(env.BILLING_TEST_PAKETI) === 'true') {
    console.warn('   ⚠️  DİKKAT: BILLING_TEST_PAKETI AÇIK — ₺100 sembolik paket satın alınabilir. Test bitince kapat.');
  }
  /* ⚠️⚠️ AÇIK KALMIŞ TEST OLAY KODU = SIFIR DÖNÜŞÜM. Yukarıdaki iki uyarıyla
     aynı sınıf: piksel de CAPI de çalışır görünür, Events Manager'ın Test
     sekmesinde olaylar akar, ama GERÇEK raporlara ve teklif optimizasyonuna
     hiçbir şey girmez. Hata basılmaz. */
  if (env.META_CAPI_TEST_EVENT_CODE) {
    console.warn('   ⚠️  DİKKAT: META_CAPI_TEST_EVENT_CODE dolu; Meta olayları YALNIZ test panelinde görünür, gerçek raporlara girmez.');
  }
  console.log('────────────────────────────────────────────');
  /* eslint-enable no-console */
}

export default env;
