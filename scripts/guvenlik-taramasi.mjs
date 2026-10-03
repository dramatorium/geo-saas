/**
 * GÜVENLİK TARAMASI — bağımlılık açıkları + işlenmiş sır kontrolü.
 *
 * ⚠️⚠️ NEDEN VAR. CI'da hiç güvenlik adımı yoktu (ölçüldü 2026-08-21: checkout,
 *    kurulum, prisma, sözdizimi, test — hepsi bu). Bağımlılık açıkları yalnız
 *    biri elle `npm audit` çalıştırırsa görülüyordu, yani pratikte hiç.
 *
 * ⚠️⚠️ POLİTİKA "SIFIR AÇIK" DEĞİL, ve bu bilinçli. Sıfır hedefi koyan kapılar
 *    ilk düzeltilemez açıkta ya devre dışı bırakılıyor ya da `--force` ile
 *    kırıcı sürüm yükseltmesine zorluyor. Burada politika şu:
 *      · KRİTİK          -> her zaman kırmızı
 *      · YÜKSEK          -> gerekçeli kabul listesinde değilse kırmızı
 *      · ORTA/DÜŞÜK      -> raporlanır, kırmaz
 *    Kabul listesindeki her satır, açığın bu kod tabanında neden ULAŞILAMAZ
 *    olduğunu söylemek zorunda; "sonra bakarız" bir gerekçe değil.
 *
 * Kullanım:
 *   node scripts/guvenlik-taramasi.mjs            # tam tarama
 *   node scripts/guvenlik-taramasi.mjs --sadece-sir
 */
import { execFileSync } from 'node:child_process';
import { readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const KOK = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/**
 * ⚠️⚠️ GEREKÇELİ KABUL LİSTESİ. Her satır şu soruya cevap veriyor: "bu açık bu
 *    kod tabanında sömürülebilir mi?" Cevap "hayır" ise NEDEN olmadığı ve o
 *    gerekçeyi AYAKTA TUTAN nöbetçi yazılı. Gerekçesi olmayan satır, kapatılmış
 *    bir kapıdır.
 */
export const KABUL_EDILEN_YUKSEK = Object.freeze({
  nodemailer: {
    gerekce: 'GHSA-p6gq-j5cr-w38f: mesaj seviyesindeki `raw` seçeneği disableFileAccess/disableUrlAccess korumasını atlatıyor. '
      + 'Bu kod tabanı `raw` KULLANMIYOR: tek gönderim yolu services/mailer.js ve iki çağrı da yalnız '
      + '{from,to,subject,text,html} geçiyor (buildMailOptions da aynısını döndürüyor). Yani açık ULAŞILAMAZ.',
    nobetci: 'test/guvenlik-sureci.test.js — `raw` sendMail çağrılarına girerse kırmızıya döner.',
    duzeltme: 'nodemailer@9 MAJOR sürüm; ulaşılamaz olduğu için acil değil, planlı yükseltmeye bırakıldı.',
  },
  undici: {
    gerekce: 'undici bu depoda DOGRUDAN kullanilmiyor; tek getiren `cheerio` (^7.19.0) ve cheerio onu '
      + 'YALNIZ `fromURL()` icinde cagiriyor (node_modules/cheerio/dist/commonjs/index.js:210, '
      + '`undici.Client` + redirect interceptor). Bu kod tabaninda `fromURL` HIC KULLANILMIYOR: iki '
      + 'calisma zamani cagri yeri de dize ayristiricisi -> services/connectors/liveVerifier.js:49 ve '
      + 'services/studio/pageAnalyzer.js:88, ikisi de `cheerio.load(String(html))`. Ayrica hicbir dosya '
      + 'undici\'yi dogrudan import etmiyor ve Node 24\'un global `fetch`i kendi gomulu undici\'sini '
      + 'kullaniyor, bu npm paketini DEGIL. Acik listesinin tamami (WebSocket DoS, RetryHandler, '
      + 'Set-Cookie onbellegi, TLS dogrulama, chunked yanit) yalnizca undici\'nin HTTP istemci '
      + 'yollarinda; hicbiri girilmiyor. Yani ULASILAMAZ.',
    nobetci: 'test/guvenlik-sureci.test.js - `fromURL` ya da dogrudan undici importu eklenirse kirmiziya doner.',
    duzeltme: 'Duzeltme undici@8, cheerio\'nun araligi (^7.19.0) kabul etmiyor. cheerio araligini '
      + 'genisletince kaldirilacak; `npm audit fix` bunu cozemiyor (olculdu).',
  },
  prisma: {
    gerekce: 'Zincir: prisma -> @prisma/config -> deepmerge-ts (özyinelemeli nesne grafiğinde yığın tüketimi). '
      + 'Girdi bizim KENDİ config dosyamız, saldırgan kontrolünde değil; ayrıca CLI yalnız açılışta '
      + '`migrate deploy` için koşuyor, istek yolunda hiç yok.',
    nobetci: 'Yok (yapısal: girdi saldırgan kontrolünde değil).',
    duzeltme: 'prisma 6 -> 7 MAJOR sürüm; ayrı ve planlı iş.',
  },
  '@prisma/config': { gerekce: 'Yukarıdaki `prisma` zincirinin ara halkası; aynı değerlendirme.', nobetci: 'Yok.', duzeltme: 'prisma ile birlikte.' },
  'deepmerge-ts': { gerekce: 'Yukarıdaki `prisma` zincirinin kök halkası; aynı değerlendirme.', nobetci: 'Yok.', duzeltme: 'prisma ile birlikte.' },

  /* ─── TAILWIND ZİNCİRİ (2026-10-03'te eklendi) ───
     GHSA-vfj7-8cjw-p6xm: `braces` derinlemesine iç içe desenlerde yığın
     tüketimiyle hizmet dışı bırakılabiliyor. ⚠️ DÜZELTME SÜRÜMÜ YOK
     (`npm audit` çıktısı `braces *`, yani tüm sürümler etkileniyor); npm'in
     önerdiği tek yol `tailwindcss@4`, MAJOR ve kırıcı.

     ÖLÇÜLDÜ (tahmin değil):
       · Zincirin tamamı tek kökten geliyor: `npm ls fast-glob` ->
         tailwindcss@3.4.19 -> fast-glob@3.3.3; chokidar/micromatch/braces de
         aynı ağacın altında.
       · `tailwindcss` **devDependencies** (package.json) ve tek kullanım yeri
         `build:css` betiği, yani DERLEME ZAMANI.
       · Açığın girdisi GLOB DESENİ. Bu kod tabanında desenleri
         `tailwind.config.cjs` -> `content` veriyor ve hepsi bizim yazdığımız
         sabitler (`./panel/*.js` gibi). Saldırgan kontrolünde DEĞİL.
       · Çalışma zamanında hiçbir dosya tailwind/fast-glob/chokidar/micromatch/
         braces import etmiyor; sunucu `node server.js` ile açılıyor.
     Paketler üretim imajında DİSKTE duruyor (tek aşamalı Dockerfile,
     devDependency'ler silinmiyor) ama hiçbir kod yolu onları ÇAĞIRMIYOR.
     Yani açık ULAŞILAMAZ. */
  tailwindcss: {
    gerekce: 'devDependency, yalnız `build:css` derleme adımında koşuyor. Açık (GHSA-vfj7-8cjw-p6xm) '
      + 'glob deseni işlemede; desenleri `tailwind.config.cjs` -> `content` veriyor ve hepsi bizim '
      + 'sabitlerimiz, saldırgan kontrolünde değil. Çalışma zamanında hiçbir import yok.',
    nobetci: 'test/guvenlik-sureci.test.js — çalışma zamanı kodu bu zincirden bir paketi import ederse kırmızıya döner.',
    duzeltme: 'tailwindcss@4 MAJOR ve kırıcı (panel + landing stillerinin tamamını etkiler); ayrı ve planlı iş.',
  },
  'fast-glob': { gerekce: 'Yukarıdaki `tailwindcss` zincirinin halkası; aynı değerlendirme (derleme zamanı, girdi bizim sabit desenlerimiz).', nobetci: 'Aynı nöbetçi.', duzeltme: 'tailwindcss ile birlikte.' },
  chokidar: { gerekce: 'Aynı zincir: tailwind dosya izleyicisi. Bu depoda izleme kipi hiç kullanılmıyor (`build:css` tek seferlik).', nobetci: 'Aynı nöbetçi.', duzeltme: 'tailwindcss ile birlikte.' },
  micromatch: { gerekce: 'Aynı zincirin ara halkası (fast-glob -> micromatch -> braces).', nobetci: 'Aynı nöbetçi.', duzeltme: 'tailwindcss ile birlikte.' },
  braces: { gerekce: 'Zincirin kök halkası ve açığın kendisi; değerlendirme `tailwindcss` satırında.', nobetci: 'Aynı nöbetçi.', duzeltme: 'Düzeltme sürümü YOK (`braces *`); tailwindcss@4 ile birlikte.' },
});

/* ─── Sır taraması ─── */

/**
 * ⚠️ DESENLER DAR TUTULDU. Geniş desenler (örn. "32 karakterlik herhangi bir
 *    dize") fonksiyon adlarını yakalıyor ve tarama gürültüden okunmaz oluyor;
 *    ölçüldü: gevşek bir iyzico deseni `retrieveIyzicoSubscriptionDetail`i
 *    sır sandı. Okunmayan tarama, olmayan taramadır.
 */
export const SIR_DESENLERI = Object.freeze([
  ['AWS erişim anahtarı', /\bAKIA[0-9A-Z]{16}\b/g],
  /* ⚠️⚠️ `sk-proj-` BİÇİMİ (2026-08-22 ikinci denetim bulgusu). Eski desen
     `sk-` sonrası YALNIZ alfanümerik istiyordu ve OpenAI'nin bugün ürettiği
     `sk-proj-...` anahtarları (tire içeriyor) HİÇ yakalanmıyordu. Ölçüldü:
       \bsk-[A-Za-z0-9]{40,}\b  ·  sk-proj-... eşleşti? false
     Kardeş Anthropic deseni `[-_]` içerdiği için doğru çalışıyordu, yani kusur
     tek desende ve sessizdi. */
  ['OpenAI anahtarı', /\bsk-(?:proj-)?[A-Za-z0-9_-]{20,}\b/g],
  ['Anthropic anahtarı', /\bsk-ant-[A-Za-z0-9\-_]{30,}\b/g],
  ['Google API anahtarı', /\bAIza[0-9A-Za-z\-_]{35}\b/g],
  ['Slack jetonu', /\bxox[baprs]-[0-9A-Za-z-]{10,}\b/g],
  ['Özel anahtar bloğu', /-----BEGIN (?:RSA |EC |OPENSSH |PGP )?PRIVATE KEY-----/g],
  ['JWT', /\beyJ[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{20,}\b/g],
  ['gizli atama', /(?:password|passwd|secret|api[_-]?key|token)\s*[:=]\s*['"]([A-Za-z0-9+/=_-]{16,})['"]/gi],
  /* ⚠️⚠️ TIRNAKSIZ ATAMALAR (2026-08-22 ikinci denetim bulgusu). Yukarıdaki
     desen değeri TIRNAK İÇİNDE arıyor, ama `.env` ve YAML'de yaygın biçim
     tırnaksız: `POSTGRES_PASSWORD: <parola>`, `OPENAI_API_KEY=sk-proj-...`.
     Ayrıca değer sınıfı `[A-Za-z0-9+/=_-]` idi, yani sembol içeren parolalar
     (`Xk9!mQ2#vLp8@wZ4`) tamamen kaçıyordu. */
  /* ⚠️ AD YALNIZ BÜYÜK_HARF, DEĞER İFADE OLAMAZ. İlk deneme büyük/küçük harf
     duyarsızdı ve JS nesne alanlarını (`refreshToken: prisma...`) sır sandı:
     43 yalancı pozitif. Bu dosyanın kendi kuralı bunu reddediyor, "okunmayan
     tarama olmayan taramadır". Env/YAML sözleşmesi BÜYÜK_HARF; tırnaklı JS
     atamaları zaten üstteki desende. Değerde `.`/`(`/`,` varsa bu bir kod
     ifadesidir, sır değil. */
  /* ⚠️ `[ \t]*`, `\s*` DEĞİL: `\s` satır sonunu da yiyor ve `TOKEN=` gibi BOŞ
     değerli bir satırda regex SONRAKİ satırın değişken adını "değer" sanıyordu
     (ölçüldü: `.env.example`te 5 yalancı pozitif, hepsi bir alt satırın adı). */
  ['tırnaksız gizli atama', /^[ \t]*(?:export[ \t]+)?[A-Z][A-Z0-9_]*(?:PASSWORD|PASSWD|SECRET|API_?KEY|TOKEN|PASSPHRASE)[ \t]*[:=][ \t]*([^\s'"(),.;]{12,})[ \t]*$/gm],
  /* ⚠️ BAĞLANTI DİZGESİNDE PAROLA: `postgresql://user:parola@host` biçimi
     hiçbir anahtar adı taşımıyor, yani ad tabanlı desenlerin hepsini atlıyor. */
  ['bağlantı dizgesinde parola', /\b[a-z][a-z0-9+.-]*:\/\/[^\s:@/]+:([^\s:@/]{8,})@/gi],
  /* ⚠️ BU DEPOYA ÖZGÜ ADLAR. Kaybı geri alınamaz olan ikisi (`GSC_TOKEN_ENC_KEY`
     şifreli sağlayıcı jetonlarını, `GEO_BACKUP_ENC_PASSPHRASE` yedekleri
     açıyor) ada göre de aranıyor; biçimleri serbest olduğu için genel
     desenlere güvenmek yeterli değil. */
  ['okami sırrı', /\b(?:GSC_TOKEN_ENC_KEY|GEO_BACKUP_ENC_PASSPHRASE|JWT_SECRET|IYZICO_(?:API_KEY|SECRET_KEY))[ \t]*[:=][ \t]*['"]?([^\s'";]{12,}?)['"]?[ \t]*;?[ \t]*$/gm],
]);

/* ⚠️ TEST/ÖRNEK DEĞERLERİ ELENİYOR. Bunlar bilerek depoda ve sır değil; elenmezse
   tarama her koşuda kırmızı verir ve kapatılır. Ayrım DEĞERİN KENDİSİNDE
   (`test-`, `ornek-`, `changeme` gibi), dosya yolunda değil: yol bazlı muafiyet
   `test/` altına konmuş GERÇEK bir sırrı da geçirirdi. */
const SAHTE_DEGER = /^(test|ornek|example|dummy|sample|fake|sahte|changeme|change-me|placeholder|your|xxx)[-_.]?/i;

/**
 * Değerin SIR OLAMAYACAĞINI gösteren biçimler.
 *
 * ⚠️⚠️ NEDEN AYRI BİR KAPI (2026-08-22). Tırnaksız atama desenleri eklendiğinde
 *    tarama 0'dan 23 bulguya çıktı ve YİRMİ ÜÇÜ DE yer tutucuydu:
 *      `__en_az_32_karakter_rastgele__`  (.env.production.example)
 *      `<uzun-rastgele>`                 (RUNBOOK.md)
 *      `${POSTGRES_PASSWORD}`            (docker-compose.yml — değer değil, REFERANS)
 *      `env.JWT_SECRET`                  (middleware/auth.js — kod, veri değil)
 *    Bu dosyanın kendi kuralı burada belirleyici: "Okunmayan tarama, olmayan
 *    taramadır". 23 sürekli yalancı pozitif, taramanın kapatılması demekti.
 * ⚠️ Ayrım YİNE DEĞERİN KENDİNDE, dosya yolunda değil: `.env.example` muaf
 *    tutulsaydı oraya kazara yazılmış GERÇEK bir sır da geçerdi.
 */
const DEGER_OLAMAZ = [
  /^\$\{/,            // ${DEGISKEN} — kabuk/compose referansi
  /^__.*__$/,          // __yer_tutucu__
  /^<.*>$/,            // <yer-tutucu>
  /^[A-Za-z_$][\w$]*(\.[\w$]+)+$/,  // env.JWT_SECRET — kod ifadesi
  /* ⚠️ "Değer aslında bir DEĞİŞKEN ADI" kuralı KALDIRILDI: AWS anahtarları
     (`AKIA...`) tamamı büyük harf ve o kural onları eliyordu, yani gerçek bir
     sır sessizce geçiyordu. Ad-değer karışması zaten kaynağında çözüldü
     (desendeki `\s*` satır sonunu geçiyordu, `[ \t]*` oldu). */
  /^["']?["']?$/,      // bos
  /* ⚠️ Bilinen GELİŞTİRME varsayılanları. `postgresql://postgres:postgres@localhost`
     her `.env.example`te var ve sır değil; elenmezse tarama her koşuda kırmızı. */
  /^(postgres|password|root|admin|secret|redis|geosaas|localhost)$/i,
];

/** Değer gerçekten sır adayı mı? */
function sirAdayiMi(deger) {
  const d = String(deger || '').trim();
  if (!d) return false;
  if (SAHTE_DEGER.test(d)) return false;
  return !DEGER_OLAMAZ.some((r) => r.test(d));
}

/**
 * ⚠️⚠️ SATIR İÇİ KAÇIŞ KAPISI. Ad kalıbına uymayan meşru test verileri var:
 *    ölçüldü, `log-url-maskeleme` testi maskelemenin çalıştığını kanıtlamak için
 *    KASTEN gerçekçi görünen 32 karakterlik bir jeton tutuyor. Böyle satırlara
 *    gerekçesiyle şu işaret konuyor (aynı satırda ya da bir üst satırda):
 *      // guvenlik-izin: <neden gerçek sır değil>
 *    ⚠️ Gerekçe zorunlu (en az 15 karakter): gerekçesiz izin, kapatılmış
 *       taramadır. `lint-izin` ile aynı sözleşme.
 */
const IZIN_ISARETI = /guvenlik-izin:\s*(.{15,})/;

/** Bulgunun satırında ya da bir üstünde gerekçeli izin var mı? */
function izinliMi(satirlar, satirNo) {
  for (const i of [satirNo - 1, satirNo - 2]) {
    if (i >= 0 && i < satirlar.length && IZIN_ISARETI.test(satirlar[i])) return true;
  }
  return false;
}

const ATLANAN_DOSYA = /(?:^|\/)(package-lock\.json|yarn\.lock)$|\.(png|jpe?g|webp|gif|mp4|webm|woff2?|ico|zip|pdf|svg)$/i;

/**
 * Taranacak dosyalar: izlenen + hazırlanmış + izlenmeyen (ama .gitignore'a
 * uyan dosyalar HARİÇ).
 *
 * ⚠️⚠️ SADECE `git ls-files` YETMİYOR, VE BU DERS PAHALIYA ÖĞRENİLDİ (08-21).
 *    Yalnız İZLENEN dosyalara bakan tarama, yeni yazılmış bir dosyadaki sırrı
 *    ancak COMMIT EDİLDİKTEN sonra görüyor — oysa sır taramasının bütün amacı
 *    sırrın commit'e girmesini ENGELLEMEK. Ölçüldü: bu betiğin kendi test
 *    dosyası yerelde "temiz" geçti, commit edilince CI'da beş bulgu verdi.
 * ⚠️ `--exclude-standard` ŞART: onsuz `.env`, `node_modules` ve `brain/` de
 *    taranır. `.env` GERÇEK sır taşıyor ve her koşuda kırmızı verirdi; ama o
 *    dosya .gitignore'da olduğu için zaten commit'e giremiyor, yani tarama
 *    kapsamı dışında olması DOĞRU.
 */
export function izlenenDosyalar() {
  const cikti = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard'], {
    cwd: KOK, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024,
  });
  return [...new Set(cikti.split('\n'))].filter((y) => y && !ATLANAN_DOSYA.test(y));
}

/**
 * İzlenen dosyalarda sır arar.
 * ⚠️ `kok` enjekte edilebilir: nöbetçi testi geçici bir dizinde sentetik sır
 *    kurup taramanın HÂLÂ ateşlendiğini sınıyor.
 * ⚠️ `path.resolve` kullanılıyor, `path.join` DEĞİL: join ikinci argümanın
 *    mutlaklığını KORUMUYOR ve mutlak yol verilince dosya sessizce bulunamıyor,
 *    tarama da boş dönüyor (bu tam olarak yaşandı).
 */
export function sirTara({ dosyalar = izlenenDosyalar(), kok = KOK } = {}) {
  const bulgular = [];
  for (const yol of dosyalar) {
    const tam = path.resolve(kok, yol);
    let icerik;
    try {
      if (!statSync(tam).isFile()) continue;
      icerik = readFileSync(tam, 'utf8');
    } catch { continue; }

    for (const [ad, desen] of SIR_DESENLERI) {
      desen.lastIndex = 0;
      for (const m of icerik.matchAll(desen)) {
        const deger = m[1] || m[0];
        if (!sirAdayiMi(deger)) continue;
        const satirNo = icerik.slice(0, m.index).split('\n').length;
        if (izinliMi(icerik.split('\n'), satirNo)) continue;
        bulgular.push({
          tur: ad,
          dosya: yol,
          satir: satirNo,
          /* ⚠️ DEĞER LOGLANMIYOR, yalnız kırpılmış ipucu: bulguyu CI çıktısına
             tam basmak sırrı ikinci bir yere (build log'una) kopyalamak olurdu. */
          ipucu: `${String(deger).slice(0, 6)}…(${String(deger).length} karakter)`,
        });
      }
    }
  }
  return bulgular;
}

/* ─── Bağımlılık taraması ─── */

/** `npm audit --json` çalıştırır; ağ yoksa `null` döner. */
export function auditOku({ cwd = KOK } = {}) {
  try {
    /* `npm audit` açık bulunca sıfır DIŞI çıkış kodu veriyor, o yüzden hata
       yakalanıp `stdout` yine okunuyor. */
    const cikti = execFileSync('npm', ['audit', '--json'], { cwd, encoding: 'utf8', maxBuffer: 32 * 1024 * 1024, stdio: ['ignore', 'pipe', 'ignore'] });
    return JSON.parse(cikti);
  } catch (err) {
    const ham = err?.stdout;
    /* ⚠️⚠️ AĞ HATASI İLE ÖTEKİLER AYRILIYOR (2026-08-22 ikinci denetim bulgusu).
       Eskiden HER hata `null`a çevriliyordu ve `null` "bu turda ATLANDI" demek,
       yani KRİTİK kapısı da sessizce kapanıyordu. Ağ kesintisi için bu bilinçli;
       ama bozuk `package-lock.json`, `maxBuffer` taşması ya da `npm`in hiç
       bulunamaması da AYNI yola düşüyordu. "Çalıştıramadım" ile "kurulum bozuk"
       aynı şey değil: ikincisi düzeltilmesi gereken bir arıza. */
    if (!ham) {
      const mesaj = String(err?.message || '');
      const agHatasi = /ENOTFOUND|EAI_AGAIN|ETIMEDOUT|ECONNRESET|ENETUNREACH|network/i.test(mesaj);
      return agHatasi ? null : { __hata: mesaj.slice(0, 300) };
    }
    try { return JSON.parse(ham); } catch { return { __hata: 'npm audit çıktısı JSON olarak ayrıştırılamadı' }; }
  }
}

/** Audit çıktısına politikayı uygular. */
export function auditPolitikasi(rapor) {
  if (!rapor) return { calisti: false, kritik: [], kabulDisiYuksek: [], kabulEdilen: [], sayim: null };
  /* ⚠️ Ağ dışı bir arıza: kapı ATLANMIYOR, açıkça hata veriliyor. */
  if (rapor.__hata) {
    return { calisti: false, bozuk: rapor.__hata, kritik: [], kabulDisiYuksek: [], kabulEdilen: [], sayim: null };
  }
  const v = rapor.vulnerabilities || {};
  const kritik = [];
  const kabulDisiYuksek = [];
  const kabulEdilen = [];
  for (const [ad, x] of Object.entries(v)) {
    if (x.severity === 'critical') kritik.push(ad);
    else if (x.severity === 'high') {
      if (KABUL_EDILEN_YUKSEK[ad]) kabulEdilen.push(ad);
      else kabulDisiYuksek.push(ad);
    }
  }
  return {
    calisti: true,
    kritik,
    kabulDisiYuksek,
    kabulEdilen,
    sayim: rapor.metadata?.vulnerabilities || null,
  };
}

/* ─── Çalıştırma ─── */

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  let hata = 0;

  console.log('── Sır taraması ──');
  const sirlar = sirTara();
  if (sirlar.length) {
    hata = 1;
    for (const b of sirlar) console.log(`  ⚠️  ${b.tur}  ${b.dosya}:${b.satir}  ${b.ipucu}`);
    console.log(`  ${sirlar.length} olası sır bulundu. Gerçekse ANAHTARI DÖNDÜR, sonra geçmişten temizle.`);
  } else {
    console.log('  temiz');
  }

  if (!process.argv.includes('--sadece-sir')) {
    console.log('\n── Bağımlılık taraması ──');
    const p = auditPolitikasi(auditOku());
    if (p.bozuk) {
      /* Ağ dışı arıza: bu düzeltilmesi gereken bir şey, atlanacak bir şey değil. */
      hata = 1;
      console.log(`  ⛔ npm audit ÇALIŞMADI (ağ sorunu değil): ${p.bozuk}`);
      console.log('     Bağımlılık kapısı doğrulanamadı; kurulumu düzeltmeden geçilmez.');
    } else if (!p.calisti) {
      /* ⚠️ AĞ YOKSA KIRMIZI VERİLMİYOR ama SESSİZ de geçilmiyor: `npm audit` ağ
         istiyor ve geçici bir kesinti yüzünden dağıtımı durdurmak, güvenlik
         kazancından çok operasyonel zarar üretir. */
      console.log('  ⚠️  npm audit çalıştırılamadı (ağ); bağımlılık kapısı bu turda ATLANDI.');
    } else {
      console.log(`  sayım: ${JSON.stringify(p.sayim)}`);
      if (p.kabulEdilen.length) {
        console.log(`  gerekçeli kabul (${p.kabulEdilen.length}): ${p.kabulEdilen.join(', ')}`);
      }
      if (p.kritik.length) {
        hata = 1;
        console.log(`  ⛔ KRİTİK açık: ${p.kritik.join(', ')} — kabul listesi kritiği kapsamaz.`);
      }
      if (p.kabulDisiYuksek.length) {
        hata = 1;
        console.log(`  ⛔ Gerekçesiz YÜKSEK açık: ${p.kabulDisiYuksek.join(', ')}`);
        console.log('     Ya düzelt, ya KABUL_EDILEN_YUKSEK listesine bu kod tabanında neden');
        console.log('     ULAŞILAMAZ olduğunu yazarak ekle. "Sonra bakarız" gerekçe değildir.');
      }
      if (!p.kritik.length && !p.kabulDisiYuksek.length) console.log('  politika: geçti');
    }
  }

  process.exit(hata);
}

export default { sirTara, auditOku, auditPolitikasi, KABUL_EDILEN_YUKSEK, SIR_DESENLERI };
