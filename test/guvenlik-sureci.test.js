/**
 * GÜVENLİK SÜRECİ — bağımlılık politikası, sır taraması, yetki matrisi.
 *
 * ⚠️⚠️ NEDEN VAR. CI'da hiç güvenlik adımı yoktu (ölçüldü 2026-08-21). Bağımlılık
 *    açıkları yalnız biri elle `npm audit` çalıştırırsa görülüyordu, yani
 *    pratikte hiç. Kökte 6 yüksek açık birikmişti.
 *
 * ⚠️ BU DOSYA `npm audit` ÇALIŞTIRMIYOR: ağ istiyor ve yavaş. Politika mantığı
 *    sentetik raporlarla sınanıyor; gerçek audit CI adımında koşuyor.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { sirTara, auditPolitikasi, izlenenDosyalar, KABUL_EDILEN_YUKSEK } from '../scripts/guvenlik-taramasi.mjs';

const KOK = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const oku = (p) => readFileSync(path.join(KOK, p), 'utf8');

/* ═══════════ undici kabul gerekçesini AYAKTA TUTAN nöbetçi ═══════════ */

test('⚠️⚠️ cheerio `fromURL` KULLANILMIYOR (undici kabul gerekçesinin dayanağı)', () => {
  /* ⚠️⚠️ undici'nin on yüksek açığı (WebSocket DoS, RetryHandler, Set-Cookie
     önbelleği, TLS doğrulama, chunked yanıt) yalnız HTTP İSTEMCİ yollarında.
     Bu depo undici'yi doğrudan hiç çağırmıyor; tek getiren cheerio ve cheerio
     onu YALNIZ `fromURL()` içinde kullanıyor. Kabul gerekçemizin tamamı bu:
     `fromURL` çağrılmadığı sürece o yollara hiç girilmiyor.
     `fromURL` bir gün eklenirse kabul SESSİZCE YALANA döner ve açıklar
     gerçekten ulaşılabilir hâle gelir. */
  const bakilan = ['services', 'controllers', 'workers', 'middleware', 'scripts', 'lib'];
  const suclu = [];
  for (const dizin of bakilan) {
    let varMi = true;
    try { readdirSync(path.join(KOK, dizin)); } catch { varMi = false; }
    if (!varMi) continue;
    gez(path.join(KOK, dizin), (yol) => {
      if (!/\.(js|mjs|cjs)$/.test(yol)) return;
      const kod = readFileSync(yol, 'utf8');
      if (/\bfromURL\s*\(/.test(kod) || /from\s+['"]undici['"]|require\(\s*['"]undici['"]\s*\)/.test(kod)) {
        suclu.push(path.relative(KOK, yol));
      }
    });
  }
  assert.deepEqual(suclu, [],
    'cheerio `fromURL` ya da doğrudan undici importu eklenmiş: undici açıkları ARTIK ULAŞILABİLİR. '
    + 'Ya çağrıyı kaldır, ya cheerio aralığını undici@8 alacak şekilde genişletip kabul listesinden çıkar. '
    + 'Bulunan: ' + suclu.join(', '));
});

/* ═══════════ tailwind zinciri kabul gerekçesini AYAKTA TUTAN nöbetçi ═══════════ */

test('⚠️⚠️ tailwind zinciri ÇALIŞMA ZAMANINDA import edilmiyor (kabul gerekçesinin dayanağı)', () => {
  /* ⚠️⚠️ GHSA-vfj7-8cjw-p6xm (`braces` yığın tüketimi) için DÜZELTME SÜRÜMÜ
     YOK (`npm audit`: `braces *`) ve npm'in önerdiği tek yol tailwindcss@4,
     yani kırıcı bir major. Kabulün tamamı şuna dayanıyor: zincir
     (tailwindcss -> fast-glob/chokidar -> micromatch -> braces) YALNIZ
     `build:css` derleme adımında koşuyor ve açığın girdisi olan glob
     desenlerini `tailwind.config.cjs` -> `content` veriyor, yani bizim
     sabitlerimiz.
     Çalışma zamanı kodu bu paketlerden birini import ederse gerekçe SESSİZCE
     YALANA döner: o zaman desen kaynağı değişebilir ve açık ulaşılabilir hâle
     gelir.
     ⚠️ `scripts/` BİLEREK LİSTE DIŞI: derleme ve operatör betikleri orada ve
        `build:css` zaten tailwind'i çağırıyor. Ölçülen şey İSTEK YOLU. */
  const bakilan = ['services', 'controllers', 'workers', 'middleware', 'routes', 'config'];
  const zincir = ['tailwindcss', 'fast-glob', 'chokidar', 'micromatch', 'braces'];
  const desen = new RegExp(
    `from\\s+['"](${zincir.join('|')})['"]|require\\(\\s*['"](${zincir.join('|')})['"]\\s*\\)`,
  );
  const suclu = [];
  for (const dizin of bakilan) {
    let varMi = true;
    try { readdirSync(path.join(KOK, dizin)); } catch { varMi = false; }
    if (!varMi) continue;
    gez(path.join(KOK, dizin), (yol) => {
      if (!/\.(js|mjs|cjs)$/.test(yol)) return;
      if (desen.test(readFileSync(yol, 'utf8'))) suclu.push(path.relative(KOK, yol));
    });
  }
  assert.deepEqual(suclu, [],
    'tailwind zincirinden bir paket çalışma zamanına girmiş: `braces` açığı ARTIK ULAŞILABİLİR olabilir. '
    + 'Ya importu kaldır, ya kabul gerekçesini yeniden ölç. Bulunan: ' + suclu.join(', '));
});

test('⚠️ tailwindcss DEVDEPENDENCY olarak kalıyor (kabul gerekçesinin ikinci ayağı)', () => {
  /* `dependencies`e taşınırsa paket üretim kurulumunun parçası olur ve
     "yalnız derleme zamanı" gerekçesi zayıflar. */
  const pkg = JSON.parse(readFileSync(path.join(KOK, 'package.json'), 'utf8'));
  assert.ok(!pkg.dependencies?.tailwindcss,
    'tailwindcss `dependencies`e taşınmış: kabul gerekçesi "derleme zamanı aracı" demesine rağmen '
    + 'paket üretim bağımlılığı olmuş.');
  assert.ok(pkg.devDependencies?.tailwindcss, 'tailwindcss devDependencies\'de değil: zincir nereden geliyor?');
});

/* ═══════════ nodemailer kabul gerekçesini AYAKTA TUTAN nöbetçi ═══════════ */

test('⚠️⚠️ nodemailer `raw` seçeneği KULLANILMIYOR (kabul gerekçesinin dayanağı)', () => {
  /* ⚠️⚠️ GHSA-p6gq-j5cr-w38f: mesaj seviyesindeki `raw` seçeneği
     `disableFileAccess`/`disableUrlAccess` korumasını atlatıyor ve keyfi dosya
     okuma + SSRF açıyor. Düzeltmesi nodemailer@9 MAJOR sürüm.
     Açığı KABUL ETMEMİZİN tek gerekçesi `raw`ı hiç kullanmamamız. O gerekçe
     bu test ayakta durduğu sürece doğru; `raw` bir gün eklenirse kabul
     SESSİZCE YALANA döner ve gerçekten sömürülebilir hâle geliriz. */
  const mailer = oku('services/mailer.js');
  const kod = mailer.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
  assert.doesNotMatch(kod, /\braw\s*:/,
    'services/mailer.js `raw` alanı geçiyor: nodemailer açığı ARTIK ULAŞILABİLİR. '
    + 'Ya `raw`ı kaldır, ya nodemailer@9\'a yükselt ve kabul listesinden çıkar.');
  /* Gönderim yolunun tek dosyada kaldığını da kolluyoruz; ikinci bir çağrı
     yeri açılırsa yukarıdaki tarama onu görmez. */
  const digerCagrilar = [];
  for (const dizin of ['services', 'controllers', 'workers', 'middleware']) {
    gez(path.join(KOK, dizin), (yol) => {
      const rel = path.relative(KOK, yol);
      if (rel === 'services/mailer.js') return;
      if (/sendMail\s*\(/.test(readFileSync(yol, 'utf8'))) digerCagrilar.push(rel);
    });
  }
  assert.deepEqual(digerCagrilar, [],
    `sendMail başka dosyalarda da çağrılıyor (${digerCagrilar.join(', ')}); \`raw\` taraması onları kapsamıyor.`);
});

function gez(dizin, fn) {
  let girisler;
  try { girisler = readdirSync(dizin, { withFileTypes: true }); } catch { return; }
  for (const g of girisler) {
    const p = path.join(dizin, g.name);
    if (g.isDirectory()) gez(p, fn);
    else if (g.name.endsWith('.js')) fn(p);
  }
}

/* ═══════════ Bağımlılık politikası ═══════════ */

test('⚠️⚠️ KRİTİK açık her zaman kırmızı (kabul listesi kritiği kapsamaz)', () => {
  const p = auditPolitikasi({ vulnerabilities: { nodemailer: { severity: 'critical' } } });
  assert.deepEqual(p.kritik, ['nodemailer'],
    'kabul listesindeki paket KRİTİK açıkta bile geçirildi');
});

test('gerekçesiz YÜKSEK açık kırmızı', () => {
  const p = auditPolitikasi({ vulnerabilities: { 'bilinmeyen-paket': { severity: 'high' } } });
  assert.deepEqual(p.kabulDisiYuksek, ['bilinmeyen-paket']);
});

test('gerekçeli YÜKSEK açık geçiyor ama SAYILIYOR', () => {
  const p = auditPolitikasi({ vulnerabilities: { nodemailer: { severity: 'high' } } });
  assert.deepEqual(p.kabulDisiYuksek, []);
  assert.deepEqual(p.kabulEdilen, ['nodemailer'], 'kabul edilen açık raporda görünmüyor: sessizce kayboluyor');
});

test('ORTA/DÜŞÜK açık kırmızı yapmıyor', () => {
  const p = auditPolitikasi({ vulnerabilities: { x: { severity: 'moderate' }, y: { severity: 'low' } } });
  assert.deepEqual(p.kritik, []);
  assert.deepEqual(p.kabulDisiYuksek, []);
});

test('⚠️ audit çalışmadıysa SESSİZ geçilmiyor, işaretleniyor', () => {
  const p = auditPolitikasi(null);
  assert.equal(p.calisti, false,
    'audit çalışmadığında bunu bildirmeyen bir politika, ağ kesintisini "temiz" sayar');
});

test('⚠️ her kabul edilen açık GEREKÇE ve DÜZELTME planı taşıyor', () => {
  /* Gerekçesiz kabul, kapatılmış bir kapıdır. Düzeltme planı olmadan da kabul
     kalıcılaşır ve liste zamanla "her şeye izin veren" bir dosyaya döner. */
  for (const [ad, k] of Object.entries(KABUL_EDILEN_YUKSEK)) {
    assert.ok(k.gerekce && k.gerekce.length > 40, `${ad}: gerekçe yok ya da çok kısa`);
    assert.ok(k.duzeltme && k.duzeltme.length > 10, `${ad}: düzeltme planı yok`);
    assert.ok('nobetci' in k, `${ad}: gerekçeyi ayakta tutan nöbetçi alanı yok`);
  }
});

/* ═══════════ Sır taraması ═══════════ */

test('⚠️⚠️ SIR TARAMASI HÂLÂ ATEŞLENİYOR (nöbetçi sessizce ölmesin)', () => {
  /* Bir regex bozulursa tarama hiçbir bulgu üretmez ve CI adımı SESSİZCE
     yeşil kalır: koruma gitmiş, gösterge yeşil. Bu depoda en pahalı nöbetçi
     arızası bu sınıftan ve bu oturumda iki kez yaşandı. */
  const ornekler = {
    'AWS erişim anahtarı': 'AKIAIOSFODNN7EXAMPLE', // guvenlik-izin: taramanin hala atesledigini kanitlayan SENTETIK ornek deger
    'Google API anahtarı': 'AIzaSyD-1234567890abcdefghijklmnopqrstu', // guvenlik-izin: taramanin hala atesledigini kanitlayan SENTETIK ornek deger
    'Özel anahtar bloğu': '-----BEGIN RSA PRIVATE KEY-----', // guvenlik-izin: taramanin hala atesledigini kanitlayan SENTETIK ornek deger
  };
  for (const [ad, deger] of Object.entries(ornekler)) {
    const bulgular = sahteDosyaTara(`const x = "${deger}";`);
    assert.ok(bulgular.some((b) => b.tur === ad), `'${ad}' deseni artık ateşlenmiyor`);
  }
});

test('⚠️ TEST/ÖRNEK değerleri elenmiyor olsa tarama kapatılırdı', () => {
  assert.deepEqual(sahteDosyaTara(`const token = "test-abcdefghijklmnop";`), [],
    'test öneki tanınmıyor: tarama her koşuda kırmızı verir ve kapatılır');
});

test('⚠️⚠️ GEREKÇESİZ izin işareti kabul edilmiyor', () => {
  /* ⚠️ Bu satır İKİ desene birden uyuyor (Google anahtarı + gizli atama), o
     yüzden sayı değil VARLIK sınanıyor. */
  const kisa = sahteDosyaTara('// guvenlik-izin: kisa\nconst apiKey = "AIzaSyD-1234567890abcdefghijklmnopqrstu";');
  assert.ok(kisa.length > 0, 'gerekçesiz izin taramayı kapattı');
  const uzun = sahteDosyaTara('// guvenlik-izin: bu ornek anahtar dokumantasyon icin duruyor\nconst apiKey = "AIzaSyD-1234567890abcdefghijklmnopqrstu";');
  assert.deepEqual(uzun, [], 'gerekçeli izin çalışmıyor');
});

test('⚠️ bulgu DEĞERİ log\'a basılmıyor, yalnız kırpılmış ipucu', () => {
  /* Bulguyu CI çıktısına tam basmak, sırrı ikinci bir yere (build log'una)
     kopyalamak olurdu. */
  const [b] = sahteDosyaTara('const k = "AKIAIOSFODNN7EXAMPLE";'); // guvenlik-izin: taramanin hala atesledigini kanitlayan SENTETIK ornek deger
  assert.ok(b.ipucu.includes('…'), 'ipucu kırpılmamış');
  assert.ok(!b.ipucu.includes('AKIAIOSFODNN7EXAMPLE'), 'sır tam hâliyle raporlandı'); // guvenlik-izin: taramanin hala atesledigini kanitlayan SENTETIK ornek deger
});

test('depoda işlenmiş sır YOK', () => {
  assert.deepEqual(sirTara(), [],
    'İzlenen dosyalarda olası sır var. Gerçekse ÖNCE ANAHTARI DÖNDÜR, sonra geçmişten temizle.');
});

/** Geçici dosyayla tarama (gerçek depoya dokunmadan). */
function sahteDosyaTara(icerik) {
  const kok = mkdtempSync(path.join(tmpdir(), 'sir-'));
  try {
    const ad = 'ornek.js';
    writeFileSync(path.join(kok, ad), icerik, 'utf8');
    /* ⚠️ `kok` enjekte ediliyor: `sirTara` yolları köke göre çözüyor ve
       `path.join` mutlak yolu korumadığı için dosya aksi hâlde bulunamıyordu. */
    return sirTara({ dosyalar: [ad], kok });
  } finally {
    rmSync(kok, { recursive: true, force: true });
  }
}


test('⚠️⚠️ tarama İZLENMEYEN dosyaları da kapsıyor (commit ÖNCESİ yakalasın)', () => {
  /* ⚠️⚠️ BU DERS PAHALIYA ÖĞRENİLDİ (08-21). Yalnız `git ls-files` (izlenen)
     tarayan bir kontrol, yeni yazılmış bir dosyadaki sırrı ancak COMMIT
     EDİLDİKTEN sonra görüyor; oysa sır taramasının bütün amacı sırrın commit'e
     girmesini ENGELLEMEK. Ölçüldü: bu dosyanın kendisi yerelde "temiz" geçti,
     commit edilince CI'da beş bulgu verdi. */
  const dosyalar = izlenenDosyalar();
  assert.ok(dosyalar.length > 100, `yalnız ${dosyalar.length} dosya taranıyor; kapsam daralmış`);
  /* ⚠️ `.gitignore`daki dosyalar KAPSAM DIŞI ve bu DOĞRU: `.env` gerçek sır
     taşıyor ama zaten commit'e giremiyor. Kapsama alınsaydı tarama her koşuda
     kırmızı verir ve kapatılırdı. */
  assert.ok(!dosyalar.includes('.env'), '.env taranıyor: gitignore\'daki dosya kapsama girmiş');
  assert.ok(!dosyalar.some((d) => d.startsWith('brain/')), 'brain/ (untracked kasa) kapsama girmiş');
});

/* ═══════════ Yetki matrisi ═══════════ */

const KORUMA = /\b(authenticate|authenticateOnboarding|checkRole|requireTenantAccess|healthAuth|assertEdgeAccess)\b/;

/**
 * ⚠️⚠️ GENEL (kimlik doğrulamasız) ROTALAR AÇIKÇA LİSTELENİYOR. Asıl korunan
 *    şey bu: yarın `api.js`e hassas bir uç eklenirse ve kimlik doğrulaması
 *    unutulursa, bu liste onu yakalar. Liste olmadan "bazı rotalar genel"
 *    demek, her yeni genel rotayı sessizce meşrulaştırmak olurdu.
 * ⚠️ `edge.js` LİSTEDE AMA SEBEBİ FARKLI: koruma rotada değil HANDLER içinde
 *    (`assertEdgeAccess`, API anahtarı tabanlı). `test/tenant-route-guard.test.js`
 *    o yüzeyi ayrıca kolluyor.
 */
const GENEL_ROTALAR = Object.freeze({
  /* ⚠️⚠️ AGI VERİ KÖPRÜSÜ (09-05). Kamuya açıklık BİLEREK ve gerekçesi dar:
     beslemenin içeriği müşterinin KENDİ SİTESİNDE ZATEN YAYINLANMIŞ bilgi
     (kimlik, hizmet, fiyat, şart, SSS). Dışarıdaki bir AI ajanının markayla iş
     yapabilmesi için onu okuyabilmesi gerekiyor; anahtar arkasına koymak ucun
     varlık sebebini ortadan kaldırırdı.
     ⚠️ Aynı gerekçe STRATEJİ HAFIZASI için GEÇERLİ DEĞİL ve o veri beslemeye
        hiç girmiyor (`services/agi/ragBesleme.js` beyaz listesi + nöbetçisi).
     ⚠️ Yalnız GET: köprü dışarıya okutuyor, dışarıdan yazdırmıyor. */
  'agi.js': ['GET /rag-feed/:tenantId'],
  'api.js': ['GET /health', 'POST /audit', 'POST /contact'],
  'auth.js': [
    'POST /register', 'POST /verify-email', 'POST /resend-verification',
    'POST /forgot-password', 'POST /reset-password', 'POST /login',
    'GET /google', 'GET /google/callback', 'POST /google/exchange', 'POST /google/2fa',
    'POST /infer-site', 'POST /refresh', 'POST /accept-invite',
  ],
  'blog.js': ['GET /', 'GET /:dilim'],
  'guncellemeler.js': ['GET /'],
  'health.js': ['GET /', 'GET /live', 'GET /ready'],
  'mcp.js': ['POST /', 'GET /'],
  'edge.js': [
    'GET /assets/:tenantId', 'GET /llms-txt/:tenantId', 'GET /page/:tenantId',
    'GET /coaching/:tenantId', 'GET /content-drafts/:tenantId',
    /* ⚠️⚠️ `govde` KARDEŞLERİNDEN DAHA TEHLİKELİ ve listeye girmesinin sebebi
       aynı: bu yüzey JWT değil tenant-scoped `x-edge-key` ile korunuyor ve
       kapı handler'ın İLK satırında (`assertEdgeAccess`). Fark şu: kardeşleri
       müşterinin sayfasına EKLENEN malzeme veriyor (JSON-LD, meta, içerik);
       bu uç var olan işaretlemenin bir PARÇASINI DEĞİŞTİREN liste veriyor.
       Yani buradaki bir yetki hatasının bedeli "fazladan bir etiket" değil,
       "müşterinin sayfası bozuldu". Uçun kendi nöbetçileri anahtarsız ve
       başka kiracının anahtarıyla erişimi ayrıca kapatıyor
       (`test/edge-govde-ucu.test.js`). */
    'GET /govde/:tenantId',
    /* ⚠️ Makbuz YAZAN bir uç ama yazdığı şey yalnız KENDİ kiracısının
       satırlarının durumu ve kapı handler'ın ilk satırında (`assertEdgeAccess`).
       Durum geçişi `durumGecir` üzerinden gidiyor, yani kademe 2 onayı ve
       kanal kapısı aynen koşuyor: eklenti "uyguladım" dese bile onaysız bir
       kademe 2 satırı UYGULANDI olamıyor. */
    'POST /govde/:tenantId/makbuz',
    'POST /content-drafts/:tenantId/:draftId/published', 'POST /visit/:tenantId',
    'POST /crawl/:tenantId', 'POST /conversion/:tenantId',
    'GET /connector/:tenantId/manifest',
    'POST /connector/:tenantId/deployments/:boostRunId/receipt',
  ],
});

/** Bir rota dosyasındaki korumasız rotaları döndürür. */
function korumasizRotalar(dosya) {
  const ham = oku(path.join('routes', dosya));
  const kod = ham.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
  const dosyaSeviyesi = /router\.use\(\s*(authenticate|authenticateOnboarding)/.test(kod);
  if (dosyaSeviyesi) return [];
  const cikti = [];
  for (const m of kod.matchAll(/router\.(get|post|put|patch|delete)\s*\(/g)) {
    let i = m.index + m[0].length - 1;
    let d = 0;
    for (; i < kod.length; i += 1) {
      if (kod[i] === '(') d += 1;
      else if (kod[i] === ')') { d -= 1; if (d === 0) break; }
    }
    const blok = kod.slice(m.index, i + 1);
    if (KORUMA.test(blok)) continue;
    const yol = (blok.match(/['"]([^'"]*)['"]/) || [null, '?'])[1];
    cikti.push(`${m[1].toUpperCase()} ${yol}`);
  }
  return cikti;
}

test('⚠️⚠️ YETKİ MATRİSİ: kimlik doğrulamasız rota yalnız açık listede olabilir', () => {
  const ihlaller = [];
  const rotaDosyalari = readdirSync(path.join(KOK, 'routes')).filter((f) => f.endsWith('.js'));
  /* ⚠️⚠️ TABAN SAYI İDDİASI. Bu döngü sıfır dosya gezerse `ihlaller` boş kalır
     ve nöbetçi HER ZAMAN YEŞİL döner: taranan hiçbir şey yokken "ihlal yok"
     demek, güvenlik kontrolünün sessizce kapanması demektir. Klasör yolu
     değişse, filtre bozulsa ya da dosyalar taşınsa bu satır fark eder. */
  assert.ok(rotaDosyalari.length >= 20,
    `rota dosyası bulunamadı (${rotaDosyalari.length}); yetki matrisi boşa dönüyor`);
  for (const dosya of rotaDosyalari) {
    const izinli = new Set(GENEL_ROTALAR[dosya] || []);
    for (const rota of korumasizRotalar(dosya)) {
      if (!izinli.has(rota)) ihlaller.push(`${dosya}: ${rota}`);
    }
  }
  assert.deepEqual(ihlaller, [],
    'Kimlik doğrulaması olmayan YENİ rota(lar) var. Gerçekten genel olmalıysa '
    + 'GENEL_ROTALAR listesine ekle; değilse `authenticate` + `checkRole` koy.\n  '
    + ihlaller.join('\n  '));
});

test('⚠️ genel rota listesi eskimemiş (silinen rota listede kalmasın)', () => {
  /* Ölü giriş, listeyi zamanla "her şeye izin veren" bir dosyaya çevirir. */
  const olu = [];
  for (const [dosya, rotalar] of Object.entries(GENEL_ROTALAR)) {
    const mevcut = new Set(korumasizRotalar(dosya));
    for (const r of rotalar) if (!mevcut.has(r)) olu.push(`${dosya}: ${r}`);
  }
  assert.deepEqual(olu, [], `Artık var olmayan genel rota girişleri: ${olu.join(', ')}`);
});

test('⚠️⚠️ admin rotalarının TAMAMI ADMIN rolünde', () => {
  const kod = oku('routes/admin.js');
  assert.match(kod, /router\.use\(\s*authenticate\s*\)/, 'admin dosyası kimlik doğrulaması uygulamıyor');
  assert.match(kod, /router\.use\(\s*checkRole\(\s*\[\s*['"]ADMIN['"]\s*\]\s*\)\s*\)/,
    'admin dosyası dosya geneline ADMIN rolü uygulamıyor');
});

test('⚠️ korumalı /deep sağlık ucu jeton istiyor', () => {
  /* `/live` ve `/ready` bilerek genel (dış monitör), `/deep` iç bilgi veriyor. */
  const kod = oku('routes/health.js').replace(/\/\*[\s\S]*?\*\//g, '');
  const satir = kod.split('\n').find((s) => /router\.get\(\s*['"]\/deep['"]/.test(s));
  assert.ok(satir, '/deep rotası bulunamadı');
  assert.match(satir, /healthAuth/, '/deep artık jeton istemiyor: iç bilgi genele açıldı');
});
