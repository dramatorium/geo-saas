/**
 * Server Entry Point
 *
 * Boots the Express application:
 *   1. Validates configuration (throws on invalid env).
 *   2. Installs process-level error guards.
 *   3. Wires JSON parsing, static /public serving, and the API router.
 *   4. Appends the 404 + global error handlers LAST in the stack.
 *   5. Binds to PORT and logs a successful boot.
 */

import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import fs from 'node:fs';
import crypto from 'node:crypto';

import env, { reportConfig } from './config/env.js';
import apiRouter from './routes/api.js';
import edgeRouter from './routes/edge.js';
import tenantsRouter from './routes/tenants.js';
import dashboardRouter from './routes/dashboard.js';
import authRouter from './routes/auth.js';
import healthRouter from './routes/health.js';
import insightsRouter from './routes/insights.js';
import supportRouter from './routes/support.js';
import studioRouter from './routes/studio.js';
import agentsRouter from './routes/agents.js';
import strategyRouter from './routes/strategy.js';
import knowledgeRouter from './routes/knowledge.js';
import socialRouter from './routes/social.js';
import campaignsRouter from './routes/campaigns.js';
import skillsRouter from './routes/skills.js';
import chatRouter from './routes/chat.js';
import kodDegisikligiRouter from './routes/kodDegisikligi.js';
import agiRouter from './routes/agi.js';
import billingRouter from './routes/billing.js';
import adminRouter from './routes/admin.js';
import blogRouter from './routes/blog.js';
import guncellemeRouter from './routes/guncellemeler.js';
import gscRouter from './routes/gsc.js';
import mcpRouter from './routes/mcp.js';
import prisma from './services/db/prisma.js';
import { connection, cacheConnection } from './services/queue/connection.js';
import {
  AppError,
  errorHandler,
  notFoundHandler,
  registerProcessGuards,
} from './middleware/errorHandler.js';
import securityHeaders, { cspNonce } from './middleware/securityHeaders.js';
import izlemBaglami from './middleware/izlemBaglami.js';
import logger from './services/logger.js';
import { createCorsMiddleware } from './middleware/cors.js';
import { getSharedReport, renderHealthReportHtml } from './services/growth/sharedReport.js';
import { renderCaseStudyHtml, renderLiftBadgeSvg } from './services/growth/caseStudy.js';
import { initSentry } from './services/observability/sentry.js';
import { isGoogleLoginConfigured } from './services/auth/googleAuth.js';
import { getEnabledEngines } from './services/citation/engines/index.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// 1. Configuration validation already ran on import; report the result.
reportConfig();

// 1b. Hata izleme (Sentry) — DSN yoksa no-op.
initSentry('api');

// 2. Catch errors that escape Express entirely.
registerProcessGuards();

const app = express();

// Caddy reverse-proxy'sinin (1 hop) arkasındayız: gerçek istemci IP'sini
// X-Forwarded-For'dan al. Yoksa req.ip = Caddy IP olur → IP-tabanlı rate limit
// (login/audit brute-force) tüm istekleri tek anahtara toplar (bozuk/bypass).
app.set('trust proxy', 1);

/* ⚠️⚠️ İZLEM BAĞLAMI EN ÖNCE (08-21). Bundan ÖNCE çalışan hiçbir şey bağlam
   görmez: gövde ayrıştırma hatası, CORS reddi, güvenlik başlığı hepsi izlem
   kimliksiz loglanır ve tam da en çok arandıkları anda zincire bağlanamazlar.
   Gerekçenin tamamı `services/observability/izlem.js` başında. */
app.use(izlemBaglami);

// Güvenlik başlıkları (helmet): clickjacking/nosniff/CSP vb. EN ÖNCE uygula.
// ⚠️ HSTS BURADAN GELMİYOR (08-14): TLS'i Caddy sonlandırıyor, HSTS'i o yazıyor;
//    ikisi birden yazınca çakışan çift başlık oluyordu (securityHeaders.js'te not).
// ⚠️ `cspNonce` helmet'ten ÖNCE: script-src yönergesi res.locals.cspNonce'u okuyor.
app.use(cspNonce);
app.use(securityHeaders);

// CORS allowlist (bilinçli). Varsayılan boş → cross-origin yok (same-origin servis).
// securityHeaders'tan sonra, gövde parse'tan ÖNCE: preflight'ı body okumadan keser.
app.use(createCorsMiddleware(env.CORS_ALLOWED_ORIGINS));

// 3. Core middleware.
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true }));

/* ⚠️⚠️ GÖVDE AYRIŞTIRMA HATALARI TÜRKÇEYE ÇEVRİLİYOR (08-14 ölçümü).
   `curl -d '{bozuk'` gönderince istemci body-parser'ın İngilizce SyntaxError'ını
   AYNEN görüyordu: "Expected property name or '}' in JSON at position 1".
   Üründeki diğer tüm doğrulama mesajları Türkçe; tek sızıntı buydu.
   ⚠️ `errorHandler`daki "operasyonel olmayan 4xx mesajı korunur" kuralı
      BOZULMADI: o kural iç bilgi sızmasın diye var ve doğru; burada mesajı
      kaynağında değiştiriyoruz, aşağı akış aynı kalıyor.
   ⚠️ HATAYI YUTMUYORUZ: özgün metin sunucu log'una yazılıyor (hangi konumda
      bozuk olduğu hata ayıklamada tek ipucu; Sentry'ye de AppError olarak
      gitmez çünkü operasyonel 4xx, o yüzden log şart).
   ⚠️ KONUM ÖNEMLİ: Express hata middleware'i yalnız KENDİNDEN ÖNCE oluşan
      hataları görür. Gövde parse'ının hemen ardında olmalı; aşağı taşırsan
      sessizce devre dışı kalır. */
app.use((err, req, _res, next) => {
  if (err?.type === 'entity.parse.failed' || err?.type === 'entity.too.large') {
    /* ⚠️ MESAJDA SAYI YOK, BİLEREK: iki ayrı ayrıştırıcının iki ayrı tavanı var
       (`json` 1 MB, `urlencoded` body-parser varsayılanı 100 KB). "En fazla
       1 MB" yazmak isteklerin bir kısmında YANLIŞ bilgi olurdu; gerçek tavan
       log'da (`err.limit`) duruyor. */
    /* ⚠️ `logger`, `console.error` DEĞİL (08-14 denetim bulgusu): seviye kontrolü
       (LOG_LEVEL) ve prod'da JSON biçimi yalnız logger'dan geçince çalışıyor.
       ⚠️ URL QUERY'SİZ: `req.originalUrl` sorgu dizesini de taşıyor ve depoda
          sorgu içinde SIR taşıyan yollar var (`?token=…`: e-posta doğrulama,
          şifre sıfırlama, `/davet`, GSC iptali POST ile geliyor). Gövde ayrıştırma
          arızasında hangi parametrelerle çağrıldığı zaten bir şey anlatmıyor,
          o yüzden burada sorgu TAMAMEN atılıyor.
       ⚠️⚠️ BU SATIR TEK BAŞINA BİR SAVUNMA DEĞİLDİ (08-14 üçüncü tur, ölçüldü):
          40 satır aşağıdaki `middleware/errorHandler.js` aynı adresi HAM basıyor
          ve Sentry'ye gönderiyordu; `?token=…` taşıyan her 4xx/5xx'te token yine
          log'a düşüyordu. Buradaki yorum "log'a token yazmanın karşılığı yok"
          diyerek olmayan bir güvence anlatıyordu. Delik errorHandler'da kapatıldı;
          ortak yardımcı services/observability/urlMask.js (o taraf anahtarları
          tutup DEĞERLERİ maskeliyor, burası sorguyu komple atıyor: farkın gerekçesi
          bir üstteki not).
       ⚠️ SEVİYE `warn`: bu 4xx istemci hatası, sunucu arızası değil. `error`
          seviyesi uyarı gürültüsü üretir ve gerçek arızaları gölgeler.
          LOG_LEVEL varsayılanı 'info' olduğu için warn üretimde de görünür. */
    logger.warn('[body-parser] gövde ayrıştırılamadı', {
      method: req.method,
      path: String(req.originalUrl || '').split('?')[0],
      type: err.type,
      limit: err.limit ?? null,
      length: err.length ?? null,
      error: String(err.message || '').slice(0, 200),
    });
    return next(err.type === 'entity.too.large'
      ? new AppError('İstek gövdesi çok büyük.', 413)
      : new AppError('İstek gövdesi geçerli JSON değil.', 400));
  }
  return next(err);
});

// Statik asset cache-busting ("F5'te eski ekran" fix): first-party script/style
// src'lerine içerik-hash'li ?v= eklenir → app.js değişince URL değişir, tarayıcı
// eski kopyayı KULLANAMAZ (normal F5 yeter, hard-refresh gerekmez). HTML 'no-cache'
// ile hep revalidate olur ve yeni ?v='yi taşır. Hash + dönüştürülmüş HTML boot'ta bir
// kez hesaplanır (deploy = container restart → taze hash). Dış (https://) src dokunulmaz.
const PUBLIC_DIR = path.join(__dirname, 'public');

/* ══════════ PANEL KAYNAĞI: DOKUZ PARÇA, TEK ADRES ══════════
   Panel 13.719 satırlık tek bir `public/app.js`ti; okunması ve üzerinde
   çalışılması zordu (kullanıcı isteği: "app.js dosyasını daha sağlıklı olması
   için birkaç şeye bölelim"). Kaynak `panel/` altında dokuz parçaya bölündü,
   SERVİS EDİLEN ADRES DEĞİŞMEDİ: burada sırayla birleştirilip `/app.js`
   olarak veriliyor. Birleşim, bölmeden önceki dosyayla BAYT BAYT aynı.

   ⚠️⚠️ NEDEN AYRI DOSYA OLARAK SERVİS EDİLMİYOR: `/app.js` beş ayrı listede
      geçiyor (`public/robots.txt`, `landing/next.config.ts` EXPRESS_YOLLARI,
      `Caddyfile` @express, `scripts/build-js.mjs`, aşağıdaki noindex listesi).
      Dokuz dosyayı ayrı ayrı yayınlamak bu beş listeyi dokuza katlardı ve bu
      depo tam olarak o tuzağa tekrar tekrar düştü (`/tesekkur`, `/kurulum`,
      `/yazipaneli`). Tek adres = tek liste girdisi.
   ⚠️⚠️ SIRA ANLAMLI. Parçalar tek küresel kapsamı paylaşıyor (import/export
      yok) ve son parçadaki açılış bloğu her şeyin tanımlı olmasına güveniyor.
      Liste alfabetik SIRALANMIYOR, elle yazılı; dosya adlarındaki numara da
      aynı sırayı taşıyor. Nöbetçi test bu listeyle klasörün eşleştiğini
      kolluyor — yeni parça ekleyip listeye yazmazsan panel sessizce eksik
      çalışırdı.
   ⚠️ Birleştirme AÇILIŞTA bir kez: deploy = konteyner yeniden başlatma, yani
      taze içerik + taze hash. Dosya değişince sunucuyu yeniden başlat. */
const PANEL_DIR = path.join(__dirname, 'panel');
const PANEL_PARCALARI = [
  '00-cekirdek.js',
  '01-sihirbaz.js',
  '02-hesap.js',
  /* `03` numarası 08-19'da boşalmıştı (silinen `03-tenant.js`); 09-01'de
     yeni bir parça (`03-kilavuz.js`, ekran kılavuzları) o boşluğu bilerek
     kullandı. Eski silme gerekçesi aşağıda tarih kaydı olarak duruyor. */
  '03-kilavuz.js',
  /* ⚠️ `03-tenant.js` 08-19'da SİLİNDİ (ölü kod temizliği).
     O parçanın tamamı (2.342 satır / 161 KB) `renderTenant` zinciriydi ve
     `route()` onu hiç çağırmıyordu; tek "çağrı"ları kendi içindeki geri
     dönüşlerdi. İçindeki iki CANLI yardımcı (`taskPriorityMeta`,
     `actionPayload`) `06-veri.js`e taşındı, dosya silindi.
     ⚠️ KALAN NUMARALAR KAYDIRILMADI: bu liste, `panel/` klasörünün alfabetik
        sırası ve `scripts/build-js.mjs` listesi BİREBİR eşleşmek zorunda
        (`test/panel-parca-butunlugu.test.js`); altı dosyayı yeniden
        numaralamak üç listeyi birden riske atardı, boşluğun bedeli ise sıfır. */
  '04-injector.js',
  '05-genel-bakis.js',
  '06-veri.js',
  '07-admin.js',
  /* ⚠️ STUDIO YÖNLENDİRMEDEN ÖNCE. `09-yonlendirme.js` sonunda `route()`
     çağrılıyor ve o an Studio fonksiyonlarının tanımlı olması gerekiyor.
     Bu yüzden eski `08-yonlendirme.js` 09'a kaydırıldı; numara süs değil. */
  '08-studio.js',
  /* ⚠️ "08b" ADI BİLEREK: yönlendirme (`09-…`) EN SONDA kalmak zorunda ve
     klasörün alfabetik sırası bu listeyle birebir eşleşmeli
     (`test/panel-parca-butunlugu.test.js`). "08b" üç listeyi de bozmadan
     araya giriyor; yeniden numaralamak üçünü birden riske atardı. */
  '08b-komuta.js',
  '08c-strateji.js',
  '08d-uretken.js',
  '08e-dagitim.js',
  /* ⚠️ "08g" ADI BİLEREK, "08f" DEĞİL: aynı turda başka bir iş kolu "08f"
     numarasını kullanabilir ve iki parça aynı adı alırsa üç liste birden
     çakışır. Boşluğun bedeli sıfır (bkz. `03` numarasının bilerek boş
     bırakılması); çakışmanın bedeli üç listenin birden ayrışması. */
  '08g-sohbet.js',
  /* ⚠️ "08h" ADI BİLEREK, aynı gerekçeyle: yönlendirme (`09-…`) en sonda
     kalmak zorunda ve klasörün alfabetik sırası bu listeyle birebir
     eşleşmeli. Demo parçası `api()`yi kesiyor, yani ÇAĞRILMADAN önce
     tanımlı olması yeter; `route()`tan önce olması şart değil ama bu
     konum ikisini birden karşılıyor. */
  '08h-demo.js',
  /* ⚠️ "08i" ADI BİLEREK, kardeşleriyle aynı gerekçeyle: yönlendirme (`09-…`)
     en sonda kalmak zorunda ve klasörün alfabetik sırası bu listeyle birebir
     eşleşmeli. Rapor ekranı `route()` çağrılmadan önce tanımlı olmalı. */
  '08i-rapor.js',
  '09-yonlendirme.js',
];
const PANEL_KAYNAGI = PANEL_PARCALARI
  .map((f) => fs.readFileSync(path.join(PANEL_DIR, f), 'utf8'))
  .join('');

const __assetVer = new Map();
/* ⚠️ `app.js` artık diskte yok; damgası birleşimin hash'i. Bu satır
   `serveVersionedHtml('app.html')` çağrısından ÖNCE çalışmak zorunda, çünkü o
   damgayı boot'ta bir kez okuyup HTML'e gömüyor. */
__assetVer.set('app.js', crypto.createHash('sha1').update(PANEL_KAYNAGI).digest('hex').slice(0, 8));

function assetVer(file) {
  if (__assetVer.has(file)) return __assetVer.get(file);
  let v = '0';
  try { v = crypto.createHash('sha1').update(fs.readFileSync(path.join(PUBLIC_DIR, file))).digest('hex').slice(0, 8); } catch { /* dosya yoksa damga yok */ }
  __assetVer.set(file, v);
  return v;
}
/* ⚠️⚠️ NONCE YER TUTUCUSU AÇILIŞTA, DEĞERİ İSTEK BAŞINA: sürümleme pahalı regex
   işi ve bir kez yapılıyor; nonce ise her istekte farklı olmak ZORUNDA (sabit
   nonce, nonce olmamakla aynı şey). Bu yüzden `<script src=…>` etiketlerine
   açılışta `nonce="__CSP_NONCE__"` yazılıyor, istek anında yalnız ucuz bir
   `replaceAll` yapılıyor.
   ⚠️ Bunun tek amacı iyzico DEĞİL: nonce'u istemciye ulaştırmanın güvenli yolu
      bu. Tarayıcı `nonce` içerik özniteliğini ayrıştırdıktan sonra SİLER
      (`[nonce]` seçicisi eşleşmez) ama IDL özelliği (`el.nonce`) okunabilir
      kalır — app.js nonce'u kardeş etiketten böyle alıyor. Meta etikete yazma:
      HTML enjeksiyonu olan saldırgana nonce'u hediye edersin. */
/** Kabuğa basılan etkin motor etiketleri (`|` ile ayrılmış). */
function aktifMotorEtiketleri() {
  try {
    return getEnabledEngines().map((e) => e.label).join('|');
  } catch {
    /* Motor kaydı okunamazsa panel sayı YAZMIYOR ("AI motorlarında" der);
       uydurma bir sayı basmaktansa sayısız cümle daha dürüst. */
    return '';
  }
}

function serveVersionedHtml(fileName, { cacheControl = 'no-cache' } = {}) {
  let html;
  try { html = fs.readFileSync(path.join(PUBLIC_DIR, fileName), 'utf8'); } catch { html = ''; }
  const versioned = html
    .replace(/(src|href)="\/([\w.-]+\.(?:js|css))"/g, (_m, attr, f) => `${attr}="/${f}?v=${assetVer(f)}"`)
    .replace(/<script(?=[\s>])/g, '<script nonce="__CSP_NONCE__"')
    /* ⚠️ GOOGLE BAYRAĞI AÇILIŞTA BASILIYOR, İSTEK BAŞINA DEĞİL: değeri
       `config/env.js`ten geliyor ve env süreç ömrü boyunca donmuş durumda,
       yani istek başına yeniden hesaplamanın hiçbir karşılığı yok (nonce'un
       tersi; o her istekte farklı olmak ZORUNDA).
       ⚠️ Bayrak SIR DEĞİL: yalnız "bu kurulumda Google girişi açık mı" diyor.
          İstemci anahtarı ya da redirect URI HTML'e girmiyor. */
    .replaceAll('__GOOGLE_AUTH__', isGoogleLoginConfigured() ? '1' : '0')
    /* ⚠️⚠️ MOTOR LİSTESİ SUNUCUDAN GELİYOR, PANELDE SABİT DEĞİL (08-20).
       Panel yedi ayrı yerde "6 motor" yazıyordu ve bu sayı hiçbir yerde
       tanımlı değildi. Canlıda ölçüldü: `getEnabledEngines()` **8** motor
       döndürüyor (Gemini, ChatGPT, Perplexity, Claude, Google AI Overviews,
       Google AI Mode, Microsoft Copilot, Grok). Yani ürün olduğundan AZ
       gösteriliyordu ve panelin SSS'i motorları YANLIŞ sayıyordu (Copilot
       vardı, iki Google yüzeyi yoktu).
       Etkin küme ANAHTARLARA bağlı: bir anahtar çekilirse motor sessizce
       düşüyor. O yüzden sayı istemciye sabitlenemez, sunucunun bildiği şey.
       ⚠️ SIR DEĞİL: yalnız etiketler gidiyor, anahtar ya da model adı değil.
       ⚠️ Ayırıcı `|`: etiketlerde virgül ve parantez var
          ("Microsoft Copilot (Bing)"), virgülle bölmek onları parçalardı. */
    .replaceAll('__MOTORLAR__', aktifMotorEtiketleri());
  return (_req, res) => {
    res.set('Cache-Control', cacheControl).type('html')
      .send(versioned.replaceAll('__CSP_NONCE__', res.locals.cspNonce || ''));
  };
}

const appShell = serveVersionedHtml('app.html');

/* ⚠️⚠️ ÖDEME KENDİ BELGESİNDE, PANEL KABUĞUNDA DEĞİL (08-13).
   iyzico'nun kart formu iframe değil, bizim DOM'umuza çiziliyor; panelin
   içinde çizilince panel CSS'i onun markup'ına düşüyor ve üç ayrı çakışma
   ölçüldü (gerekçe `public/odeme.html` başında ve `app.js` startCheckout
   notunda). `/odeme` ayrı bir HTML: Tailwind ve panel teması yüklenmiyor.
   ⚠️ `appShell` KULLANMA — kabuğu paylaştığın anda sorun geri gelir. */
const odemeShell = serveVersionedHtml('odeme.html');

/* ⚠️⚠️ TEŞEKKÜR SAYFASI DA KENDİ ÇIPLAK BELGESİNDE (08-14), `appShell` DEĞİL.
   Google Ads dönüşüm etiketi "onay sayfasının <head>'inde, sayfa yüklenince
   ateşlenir" diye kuruluyor. Panel kabuğunu paylaşsaydı aynı belge her panel
   açılışında yüklenir ve dönüşüm defalarca sayılırdı; ayrı sayfa yapmanın
   sebebi tam olarak bu. `/odeme` ile aynı gerekçe zinciri (bkz. yukarısı).
   ⚠️ Adres `/tesekkur`: ödeme dönüşü buraya `controllers/billingController.js`
      → `tesekkurAdresi()` ile geliyor ve tek kullanımlık `?jeton=` taşıyor.
   ⚠️⚠️ CADDY + NEXT: bu yol `Caddyfile`daki `@express` listesine eklendi, ama
      O DOSYA DEPLOY İLE GİTMİYOR (`deploy.sh --exclude='Caddyfile'`), VPS'te
      elle eklenmeli (DEPLOY.md). Gerçekten dağıtılan ağ `landing/next.config.ts`
      → `EXPRESS_YOLLARI`; orada yoksa istek Next'e düşer ve 404 verir.
   ⚠️⚠️ `no-store`, `no-cache` DEĞİL: sayfa TEK KULLANIMLIK bir jetonla açılıyor
      ve tarayıcının geri/ileri önbelleğinden yeniden çalıştırılması dönüşüm
      betiğini de yeniden çalıştırır. `no-cache` "her seferinde doğrula" demek,
      "saklama" demek DEĞİL. Sayfanın kendi damgası (localStorage) ikinci
      savunma; birincisi bu başlık. Belge ödeme verisi taşımıyor (makbuz ayrı
      bir POST ile alınıyor), yani sebep sır değil, tekrarlanan dönüşüm.
   ⚠️⚠️ DOSYA YOKSA BOŞ SAYFA BASMA. `serveVersionedHtml` okuyamadığı dosya için
      BOŞ GÖVDEYLE 200 dönüyor (app.html/odeme.html her zaman var olduğu için bu
      dal hiç görülmemişti). `public/tesekkur.html` bu işte paralel yazıldı;
      sunucu tarafı o dosya olmadan commit'lenirse ödeme yapan HER müşteri
      bembeyaz ekran görürdü, üstelik 200 döndüğü için hiçbir izleme kırmızıya
      dönmezdi. Yedek belge dönüşüm etiketi TAŞIMIYOR, bilerek: ölçüm eksik
      kalır, yanlış ölçüm oluşmaz (deponun her yerindeki tercih). */
const YEDEK_TESEKKUR_HTML = `<!doctype html><html lang="tr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>Ödemen alındı</title></head><body style="font-family:system-ui,Arial,sans-serif;padding:48px;color:#334155;max-width:640px;margin:0 auto;"><h1>Ödemen alındı</h1><p>Aboneliğin başladı ve plan hakların hesabına tanımlandı.</p><p><a href="/dashboard">Panele dön</a></p></body></html>`;
const tesekkurBelgesiVar = fs.existsSync(path.join(PUBLIC_DIR, 'tesekkur.html'));
if (!tesekkurBelgesiVar) {
  logger.warn('[tesekkur] public/tesekkur.html yok, yedek belge sunulacak (dönüşüm etiketi YOK)');
}
const tesekkurShell = tesekkurBelgesiVar
  ? serveVersionedHtml('tesekkur.html', { cacheControl: 'no-store' })
  : (_req, res) => res.set('Cache-Control', 'no-store').type('html').send(YEDEK_TESEKKUR_HTML);

/* ⚠️⚠️ KÖK ROTASI KALDIRILDI (08-12) — ESKİ LANDING SİLİNDİ.
   Burada `app.get('/', serveVersionedHtml('index.html'))` vardı ve
   `public/index.html`i, yani 08-08 cutover'ından ÖNCEKİ statik landing'i
   sunuyordu. Cutover'dan beri ön kapı Next (3100); kök isteği prod'da
   Nginx üzerinden oraya gidiyor, yani bu rota canlıda hiç çağrılmıyordu.
   Tek yaptığı YEREL geliştirmede yanıltmaktı: `localhost:3000` açan kişi
   eski tasarımı görüyor ve yayında sanıyordu (kullanıcı 08-12'de tam olarak
   bunu bildirdi). Artık kök `express.static`e düşüyor ve `index.html`
   olmadığı için 404 veriyor; doğru olan da bu.
   ⚠️ Yeniden landing eklemek istersen Express'e DEĞİL Next'e ekle. */
app.get([
  '/login',
  '/register',
  '/forgot-password',
  '/resend-verification',
  '/verify-email',
  '/reset-password',
  '/dashboard',
  /* Kurulum sihirbazının kendi adresi (08-15). Panel kabuğunun aynısını
     serviyor; ayrımı `public/app.js` içindeki `route()` yapıyor. Gerekçe:
     sihirbaz `/dashboard` üstünde çizilirken F5 kullanıcıyı panele düşürüyordu.
     UYARI: bu satırın ikizi `landing/next.config.ts` -> EXPRESS_YOLLARI. Yalnız
     biri eklenirse yol Next'e düşer ve kullanıcı 404 görür. */
  '/kurulum',
  '/admin',
  /* Content Studio'nun derin bağlantısı. Panel kabuğunun aynısını serviyor;
     ayrımı `route()` içindeki `deepMap` yapıyor.
     ⚠️ İKİZİ `landing/next.config.ts` -> EXPRESS_YOLLARI. Yalnız biri
        eklenirse istek Next'e düşer ve kullanıcı yenilemede 404 görür. */
  '/studio',
  '/billing',
  '/billing/result/:status',
  '/tenant/:tenantId',
  '/tenant/:tenantId/queries',
  /* ⚠️⚠️ DEMO (2026-10-01). Panel kabuğunun AYNISINI serviyor; ayrımı
     `panel/08h-demo.js` yapıyor: `/demo` adresinde `api()` ağa hiç
     çıkmıyor, kurgu veriyle karşılanıyor. Yani bu rota bir yetki yüzeyi
     AÇMIYOR, sunucudan veri gelmiyor.
     ⚠️ İKİZİ `landing/next.config.ts` -> EXPRESS_YOLLARI. Yalnız biri
        eklenirse istek Next'e düşer ve ziyaretçi 404 görür. */
  '/demo',
  '/sozlesme',
  '/rehber',
  '/profil',
  '/davet',
], appShell);
/* Yazı paneli: blog yazma/yayınlama yüzeyi, kendi çıplak belgesinde.
   ⚠️ NAVBARDA YOK, BİLEREK (kullanıcı kararı): girişi yalnız `/blog`
      sayfasının sağ üstünde. Adresi saklamak güvenlik sağlamıyor, gerçek kapı
      `/api/blog/panel/*` üzerindeki ADMIN rolü.
   ⚠️ Rotanın ikizleri: `landing/next.config.ts` -> EXPRESS_YOLLARI (`/yazipaneli`
      VE `/yazipaneli.js`). Yalnız biri eklenirse sayfa açılır ama betik Next'in
      404'ünü alır ve panel bomboş görünür; aynı tuzak `/tesekkur`ta yaşandı. */
app.get('/yazipaneli', serveVersionedHtml('yazipaneli.html', { cacheControl: 'no-store' }));
/* Güncellemeler paneli: changelog yazma yüzeyi, blog panelinden AYRI belge.
   ⚠️ 08-16 kullanıcı kararı: "güncellemeler paneli blog panelinden ayrı olmalı,
      birbirleri ile karışmamalılar". Önce tek panelde iki sekmeydi. Buraya blog
      işlevi taşıma, o `/yazipaneli`de.
   ⚠️ Bunun da ikizleri var: `landing/next.config.ts` -> EXPRESS_YOLLARI
      (`/guncellemepaneli` VE `/guncellemepaneli.js`) ve `public/robots.txt`. */
app.get('/guncellemepaneli', serveVersionedHtml('guncellemepaneli.html', { cacheControl: 'no-store' }));

// Ödeme: panel kabuğunun DIŞINDA, kendi çıplak belgesinde (gerekçe yukarıda).
app.get('/odeme', odemeShell);
// Ödeme sonrası onay sayfası: aynı gerekçe, ayrıca dönüşüm etiketinin evi.
app.get('/tesekkur', tesekkurShell);
// Paylaşılabilir GEO+SEO sağlık raporu (#13) — PUBLIC, login'siz, token'lı (ajans kozu).
app.get('/r/:token', async (req, res) => {
  try {
    const snapshot = await getSharedReport(req.params.token);
    if (!snapshot) {
      return res.status(404).type('html').send('<!doctype html><meta charset="utf-8"><body style="font-family:Arial,sans-serif;padding:48px;color:#334155;">Rapor bulunamadı veya süresi dolmuş.</body>');
    }
    // Vaka çalışması (C): doğrulanmış boost önce/sonra one-pager'ı (ayrı render).
    if (snapshot.kind === 'case-study') {
      return res.type('html').send(renderCaseStudyHtml(snapshot, { appUrl: env.AUTH_PUBLIC_BASE_URL }));
    }
    // Marka snapshot'a donmuş (white-label); render onu kullanır, yoksa varsayılana düşer.
    return res.type('html').send(renderHealthReportHtml(snapshot, { appUrl: env.AUTH_PUBLIC_BASE_URL }));
  } catch {
    return res.status(500).type('html').send('Rapor yüklenemedi.');
  }
});

// Gömülebilir doğrulanmış-lift rozeti (C) — PUBLIC SVG; site sahibi kendi sitesine koyar.
// /badge/:token.svg (token'da '.' yok → :file'tan .svg soyulur; Express sürüm-güvenli).
app.get('/badge/:file', async (req, res) => {
  try {
    const token = String(req.params.file || '').replace(/\.svg$/i, '');
    const snapshot = await getSharedReport(token);
    if (!snapshot || typeof snapshot.beforePct !== 'number') {
      return res.status(404).type('image/svg+xml').send('<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1"></svg>');
    }
    return res.type('image/svg+xml').set('Cache-Control', 'public, max-age=3600').send(renderLiftBadgeSvg(snapshot));
  } catch {
    return res.status(500).end();
  }
});

// Injector paketleri yalnız ücretli planlarda authenticated API üzerinden
// indirilir. Tüm /downloads ağacını statik middleware'den ÖNCE kapatmak,
// dosya adındaki karakterlerin URL-encode edilerek exact rota korumasının
// aşılmasını da engeller.
app.use('/downloads', (_req, res) => res.status(404).end());

// Agentic web (Web 4.0): AI ajanları için keşif + araç yüzeyi.
app.get('/.well-known/ai-plugin.json', (_req, res) =>
  res.sendFile(path.join(__dirname, 'public', '.well-known', 'ai-plugin.json'), { dotfiles: 'allow' }));
app.get('/.well-known/llms.txt', (_req, res) =>
  res.sendFile(path.join(__dirname, 'public', 'llms.txt'), { dotfiles: 'allow' }));
/* ⚠️ Hız sınırı rotanın KENDİ İÇİNDE (`routes/mcp.js`), bu deponun düzenine
   uygun olarak. Kimliksiz ve maliyetli bir uç; gerekçe orada. */
app.use('/mcp', mcpRouter); // durumsuz MCP (geo_audit aracı)


/* ⚠️ `/cerezler` ROTASI KALDIRILDI (08-12) — `public/cerezler.html` eski
   landing'in sayfasıydı ve onunla birlikte silindi. Adresin karşılığı artık
   YALNIZ Next'te (`landing/src/app/cerezler`), ki zaten oraya gidiyordu:
   `/cerezler` `EXPRESS_YOLLARI` listesinde olmadığı için istek hiç Express'e
   düşmüyor. Yani bu rota ölü koddu.
   ⚠️ Çerez bandı (`cerez.js`, panelde de yüklü) hâlâ `/cerezler`e bağlanıyor
      ve bağlantı çalışıyor; kırılan bir şey yok. */

/* ⚠️⚠️ `redirect: false`: ÇIPLAK DİZİN YOLLARINDA SONSUZ YÖNLENDİRME DÖNGÜSÜ
   (08-14, canlıda ölçüldü). serve-static varsayılan olarak bir DİZİN adına
   gelen isteği sonuna eğik çizgi ekleyerek 301'liyordu; Next ise
   `trailingSlash: false` ile eğik çizgiyi 308 ile geri söküyordu:
     GET /img       → 301 /img/   (Express serve-static)
     GET /img/      → 308 /img    (Next)
   yani tarayıcıda ERR_TOO_MANY_REDIRECTS. Aynısı `/downloads` için de
   geçerliydi. Gerçek dosyalar (`/img/logo-okami-mark-moon.svg`) hiç
   etkilenmiyordu, yalnız çıplak dizin adı; bu yüzden fark edilmedi.
   Kapatınca dizin isteği statik katmandan DÜŞÜYOR ve `notFoundHandler`a
   gidiyor (404), doğrusu da bu: dizin listelemesi zaten hiç sunulmuyordu.
   ⚠️ Tek yola özel 404 yazmak yerine kaynağını kapattık; `/img` ve
      `/downloads` dışında ileride eklenecek her dizin de aynı tuzağa
      düşerdi (ana çalışma ağacında yalnız `/downloads` için 404 ekleyen bir
      yama vardı, `/img`i kapsamıyordu). */
/* ⚠️⚠️ HAM .html YOLLARI KAPALI (08-15 sağlamlaştırma). `express.static` altındaki
   üç belge (`app.html`, `odeme.html`, `tesekkur.html`) KENDİ ADLARIYLA da
   isteniyordu ve o yol `serveVersionedHtml`i ATLIYOR: ne `?v=` sürümlemesi ne de
   NONCE enjeksiyonu uygulanıyor. Sonuç sessiz ve pahalı: `middleware/
   securityHeaders.js` `script-src`i `'self' + nonce` ile kısıtladığı için
   `/tesekkur.html` üzerinden açılan sayfada satır içi bloklar bloklanır, makbuz
   görünür ama JETON YANAR ve dönüşüm hiç gitmez.
   ⚠️ ÜRETİMDE BUGÜN TETİKLENEMİYOR: bu üç yol ne `landing/next.config.ts`
      `EXPRESS_YOLLARI`nda ne `Caddyfile` `@express` listesinde, yani istek Next'e
      düşüp 404 alıyor. Açık kalan tek yüzey doğrudan `api:3000`e erişebilen
      (dışarı kapalı). Yine de kaynağı burada kapatıyoruz: o listelere ileride
      bir `.html` eklenmesi tek satırlık bir iş ve bu tuzağın belirtisi
      "sunucuda hiçbir hata yok, dönüşüm sıfır".
   ⚠️ SÜRÜMLÜ SERVİS YOLLARI ETKİLENMİYOR: panel `/dashboard` vb., ödeme `/odeme`,
      onay `/tesekkur` (hepsi yukarıda `serveVersionedHtml` ile bağlı). Yerelde
      `localhost:3000/app.html` açma alışkanlığı varsa `/dashboard` kullan;
      `public/app.js` → `normalizeLegacyRoute` zaten o adresi yeniden yazıyordu.
   ⚠️ YENİ BİR NONCE'LU HTML EKLERSEN ADINI BU LİSTEYE DE EKLE. */
/* ⚠️ `yazipaneli.html` ve `guncellemepaneli.html` 08-28'de bu listeye EKLENDİ.
   İkisi de `serveVersionedHtml` ile servis ediliyor (yukarıda, `no-store` ile)
   ama ham adları listede yoktu: `express.static`e düşüp damgasız ve nonce'suz
   servis ediliyorlardı, yani aynı belge iki farklı sözleşmeyle çıkıyordu.
   ⚠️ Bugün dışarıdan tetiklenemiyor (adresler Caddy'nin Express listesinde yok,
      Next'in 404'üne düşüyor) ve iki belgede satır içi `<script>` de yok, yani
      CSP kırılmıyor. Yine de bu satırın hemen üstündeki kural ihlal edilmişti;
      kuralı yazıp uymamak, kuralı hiç yazmamaktan kötü. */
app.get(['/tesekkur.html', '/odeme.html', '/app.html', '/yazipaneli.html', '/guncellemepaneli.html'], (_req, res) => res.status(404).end());

/* PANEL BETİKLERİ DİZİNE GİRMESİN (08-15 denetim bulgusu).
   Bu dört dosya derlenmeden servis ediliyor: yorumları, ölü kod blokları ve iç
   mimari notları dâhil tamamı okunabiliyor (`app.js` tek başına 904 KB).
   `robots.txt` artık yollarını disallow ediyor ama robots yalnız bir RİCA:
   uymayan tarayıcı yine indirir ve dizine koyabilir. Başlık yanıtın kendisinde
   olduğu için o tarayıcılarda da geçerli.
   ÖLÇÜM (08-15, düzeltmeden önce): GPTBot ajanıyla `/app.js` -> 200, 903.853
   bayt, `X-Robots-Tag` yok. CCBot da listedeydi, yani Common Crawl'a kalıcı
   kopya girebilirdi.
   UYARI: bu `express.static`ten ÖNCE olmak zorunda, sonra gelirse dosya çoktan
   gönderilmiş olur. */
/* `/cerez.js` BU LİSTEDE YOK: o dosya landing'in her sayfasında yükleniyor ve
   üretimde Next kendi kopyasını serviyor, yani buradaki başlık ona zaten
   ulaşmazdı. Gerekçenin tamamı `public/robots.txt` içinde. */
app.get(['/app.js', '/odeme.js', '/tesekkur.js', '/theme-init.js', '/yazipaneli.js', '/guncellemepaneli.js'], (_req, res, next) => {
  res.set('X-Robots-Tag', 'noindex, nofollow');
  next();
});

/* Panel betiği: diskte tek dosya olarak YOK, `panel/` parçalarının açılışta
   alınmış birleşimi (gerekçe `PANEL_PARCALARI` tanımında).
   ⚠️ `express.static`ten ÖNCE olmak zorunda; sonra gelseydi statik katman
      `public/app.js` bulamayıp 404 verirdi.
   ⚠️ `no-cache`: HTML zaten içerik-hash'li `?v=` taşıyor, ama betiğin kendisi
      de her istekte doğrulansın — ETag eşleşirse 304 döner, bayt inmez. */
app.get('/app.js', (_req, res) => {
  res.set('Cache-Control', 'no-cache').type('js').send(PANEL_KAYNAGI);
});

app.use(express.static(path.join(__dirname, 'public'), { redirect: false }));

// API routes (specific mounts first, generic /api last).
app.use('/api/v1/health', healthRouter);
app.use('/api/v1/insights', insightsRouter);
/* Panel içi destek formu. Landing'in `/api/contact` ucundan AYRI: orada rıza
   zorunlu, burada kimlik oturumdan geliyor (gerekçe supportController başında). */
app.use('/api/v1/support', supportRouter);
/* Okami Cloud Content Studio (sayfa seviyesinde içerik + revision + dağıtım).
   ⚠️ `/api` catch-all"undan ÖNCE mount ediliyor: aşağıdaki `app.use('/api', …)`
      daha genel ve önce eşleşseydi Studio rotaları hiç çalışmazdı. */
app.use('/api/v1/studio', studioRouter);
/* ⚠️ `/api` catch-all'undan ÖNCE (server.js'in mount sırası kritik). */
app.use('/api/v1/agents', agentsRouter);
app.use('/api/v1/strategy', strategyRouter);
/* Vektörel bilgi katmanı: strateji hafızasının anlamsal arama yüzeyi. */
app.use('/api/v1/knowledge', knowledgeRouter);
/* Sosyal gönderi TASLAKLARI. ⚠️ Yayın yok: bkz. routes/social.js. */
app.use('/api/v1/social', socialRouter);
/* UGC + influencer: ikisi de dış dünyaya gönderim YAPMIYOR (routes/campaigns.js). */
app.use('/api/v1/campaigns', campaignsRouter);
/* Skill kütüphanesi: uygulanmamış yetenekler listeden GİZLENMİYOR. */
app.use('/api/v1/skills', skillsRouter);
/* Sohbet: soruyu ÖLÇÜLMÜŞ veriye bağlayan yüzey. Serbest bir model sohbeti
   DEĞİL; cevaplar veritabanından geliyor ve eşlenemeyen soruya cevap
   uydurulmuyor (gerekçe services/chat/cmoSohbeti.js başında).
   ⚠️ `/api` catch-all'undan ÖNCE; mount sırası kritik. */
app.use('/api/v1/chat', chatRouter);
/* Kod değişikliği defteri: müşterinin sayfasındaki değişikliklerin onayı,
   uygulanması ve GERİ ALINMASI. ⚠️ Bu yüzeyden onaylanan bir satır var olan
   işaretlemeyi DEĞİŞTİRİYOR; kardeş uçların aksine yanlışsa sayfa bozulur.
   Kapılar `services/coding/degisiklik.js` içinde, burada kopyası yok. */
app.use('/api/v1/kod-degisikligi', kodDegisikligiRouter);
/* AGI veri köprüsü: kamuya açık salt-okunur besleme (gerekçe controller'da). */
app.use('/api/v1', agiRouter);
app.use('/api/v1/billing', billingRouter);
/* ⚠️⚠️ `/api/billing` DE BAĞLI, `/api/edge` ile AYNI GEREKÇE: dış sistemlere
   verilmiş adresler yanlış sürüm ön ekiyle kaydedilmiş olabiliyor ve bunu
   fark etmenin tek yolu ödemenin düşmesi oluyor.
   ÖLÇÜLDÜ (08-13): `.env`deki `BILLING_CALLBACK_URL`
   `https://www.okamihub.com/api/billing/iyzico/callback` yazıyordu, yani
   `/v1` YOK. Test kartıyla ödeme iyzico tarafında GEÇTİ, iyzico callback'e
   POST etti ve bizden `Route not found` aldı; abonelik hiç sağlanmadı ve
   kullanıcı ham JSON hatası gördü.
   ⚠️ Güvenlik kaybı yok: callback gövdesindeki token `retrieveIyzico...` ile
      iyzico'ya SORULARAK doğrulanıyor, yani uç zaten kendi başına güvenilmez
      girdiyle çalışacak biçimde yazılmış.
   ⚠️ `.env`i düzeltmek yine de doğru olur; bu ikinci mount emniyet supabı,
      onun yerine geçmez. */
app.use('/api/billing', billingRouter);
app.use('/api/v1/gsc', gscRouter);
app.use('/api/admin', adminRouter);
/* Blog: panel uçları ADMIN korumalı, genel okuma uçları açık (gerekçe routes/blog.js). */
app.use('/api/blog', blogRouter);
/* Güncellemeler (changelog): aynı desen, gerekçe routes/guncellemeler.js. */
app.use('/api/guncellemeler', guncellemeRouter);
app.use('/api/auth', authRouter);
app.use('/api/edge', edgeRouter);
app.use('/api/v1/edge', edgeRouter);
app.use('/api/tenants', tenantsRouter);
app.use('/api/dashboard', dashboardRouter);
app.use('/api', apiRouter);

// 4. Terminal handlers — must be registered last.
app.use(notFoundHandler);
app.use(errorHandler);

// 5. Bind and listen.
let server;

/**
 * Graceful shutdown: yeni bağlantıyı durdur → Redis + Prisma'yı kapat → çık.
 * **10sn hard-timeout** ile sarmalı: asılı bir in-flight istek `server.close`
 * callback'ini hiç tetiklemezse süreç sonsuza dek takılır ve orkestratör SIGKILL'e
 * zorlanır (eski davranış). Timeout dolarsa zorla çıkılır. (Worker tarafı zaten
 * benzer biçimde kapanıyor — services/queue/worker.js.)
 */
async function shutdown(signal) {
  /* eslint-disable no-console */
  console.log(`\n[${signal}] Shutting down gracefully...`);
  const hard = setTimeout(() => {
    console.error('[shutdown] 10sn içinde kapanmadı → zorla çıkılıyor');
    process.exit(1);
  }, 10_000);
  hard.unref(); // timeout, normal çıkışı bekletmesin
  try {
    if (server) await new Promise((resolve) => server.close(resolve)); // yeni bağlantı kabul etme
    await Promise.allSettled([connection.quit(), cacheConnection.quit(), prisma.$disconnect()]);
  } finally {
    clearTimeout(hard);
    process.exit(0);
  }
  /* eslint-enable no-console */
}

function startServer() {
  server = app.listen(env.PORT, () => {
    /* eslint-disable no-console */
    console.log('────────────────────────────────────────────');
    console.log(` GEO SaaS server booted successfully`);
    console.log(`   Environment : ${env.NODE_ENV}`);
    console.log(`   Listening   : http://localhost:${env.PORT}`);
    console.log(`   Dashboard   : http://localhost:${env.PORT}/dashboard`);
    console.log(`   API base    : http://localhost:${env.PORT}/api`);
    console.log('────────────────────────────────────────────');
    /* eslint-enable no-console */
  });
  ['SIGINT', 'SIGTERM'].forEach((signal) => process.on(signal, () => shutdown(signal)));
  return server;
}

// Test ortamında OTOMATİK listen ETME — app, route-smoke testinde import edilip
// kendi efemeral portunda (`app.listen(0)`) koşulur (import yan-etkisi yok).
if (env.NODE_ENV !== 'test') startServer();

export default app;
