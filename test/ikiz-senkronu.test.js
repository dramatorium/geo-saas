/**
 * ELLE SENKRON TUTULAN "İKİZ"LERİN NÖBETÇİSİ.
 *
 * ⚠️⚠️ NEDEN AYRI BİR DOSYA. Bu depoda aynı bilginin iki (bazen üç) yerde
 *    yazılı olduğu noktalar var: iki kopya betik, build-arg ile runtime-env,
 *    Caddy listesi ile Next listesi, C++ sabiti ile JS sabiti. Hiçbiri
 *    birbirini import etmiyor, hiçbiri derlenmiyor, yani AYRIŞMA SESSİZ:
 *    hata çıkmaz, test kırılmaz, yalnız bir şey çalışmayı bırakır.
 *    Ölçülmüş örnek: `REVALIDATE_SECRET` api konteynerinde 64 bayt, landing'de
 *    0 idi. Panelden yayınlanan yazı sitede görünmüyordu ve 5 dakikalık ISR
 *    süresi dolunca kendiliğinden ortaya çıktığı için hata gibi bile
 *    görünmüyordu.
 *
 * ⚠️⚠️ TESTLER DAVRANIŞSAL DEĞİL, METİN OKUYOR, ve bu bilinçli: denetlenen
 *    şeylerin çoğu yapılandırma dosyası (compose, Caddyfile, Dockerfile), yani
 *    çalıştırılabilir bir davranışları yok. Kural şu: okuma İKİ TARAFI
 *    BİRBİRİNE eşitlemeli, tek tarafa beklenen değeri sabit yazmamalı. Bir
 *    ikizin değeri değişirse test yeşil kalmalı, YALNIZ biri değişirse
 *    kırmızı vermeli.
 *
 * ⚠️ Her testin yorumunda "ayrışırsa NE bozulur, kullanıcı NE görür" yazılı.
 *    Kırmızı gören kişi buradan doğrudan belirtiye gidebilsin diye.
 *
 * ⚠️ İKİ İKİZİN ZATEN NÖBETÇİSİ VAR, burada TEKRARLANMIYOR:
 *      · `public/cerez.js` <-> `landing/public/cerez.js` içerik eşitliği
 *        -> `test/cerez-kopya.test.js` (birebir bayt, favicon dahil).
 *        Buradaki İKİZ 2 onun yerine O TESTİN LİSTESİNİ kolluyor: yeni bir
 *        kopya dosya doğduğunda liste sessizce eskiyor.
 *      · WP eklenti sürümünün başlık/readme ve başlık/sabit çiftleri
 *        -> `test/wordpress-plugin-package.test.js` (iki ayrı ikili test).
 *        Buradaki İKİZ 7 üç kopyayı TEK yerde kilitliyor; gerekçe o testin
 *        başında.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { panelKaynagi } from './helpers/panelKaynak.js';
import { trAboneNumarasiMi as sunucuAboneKurali } from '../services/payments/telefon.js';

const KOK = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const oku = (goreli) => readFileSync(path.join(KOK, goreli), 'utf8');

/* ═════════════════ docker-compose için küçük YAML okuyucu ═════════════════
   ⚠️ Depoda YAML ayrıştırıcı bağımlılığı YOK ve bu iş için eklemeye değmez;
      ihtiyacımız compose'un çok dar bir alt kümesi (iç içe haritalar ve
      `- ANAHTAR=deger` listeleri). Mevcut nöbetçi
      (`test/unit/guvenlik-sertlestirme.test.js`) düz `indexOf` ile servis
      bloğu kesiyor; burada girintiye bakan bir okuyucu var çünkü
      `build.args` ile `environment` İKİ FARKLI derinlikte ve düz metin
      araması ikisini ayırt edemiyor. */

const bosMu = (s) => s.trim() === '';
const yorumMu = (s) => /^\s*#/.test(s);
const girinti = (s) => s.match(/^ */)[0].length;

/**
 * `yol` boyunca inip son anahtarın ALTINDAKİ satırları döndürür.
 * Örn: composeDugumu(['services', 'landing', 'build', 'args'])
 * Bulunamazsa null.
 */
function composeDugumu(yol) {
  let pencere = oku('docker-compose.yml').split('\n');
  let taban = 0;
  for (const anahtar of yol) {
    const bas = pencere.findIndex(
      (s) => !bosMu(s) && !yorumMu(s) && girinti(s) === taban && s.trim().startsWith(`${anahtar}:`),
    );
    if (bas < 0) return null;
    const ic = [];
    for (let i = bas + 1; i < pencere.length; i += 1) {
      const s = pencere[i];
      /* Boş satır ve yorum blok sonunu BELİRLEMEZ: compose'da servisler arası
         yorum blokları var ve girintileri rastgele. Aşağıdaki okuyucular
         yorumu zaten eliyor, yani içeri sızmaları zararsız. */
      if (!bosMu(s) && !yorumMu(s) && girinti(s) <= taban) break;
      ic.push(s);
    }
    const ilk = ic.find((s) => !bosMu(s) && !yorumMu(s));
    if (ilk === undefined) return [];
    pencere = ic;
    taban = girinti(ilk);
  }
  return pencere;
}

/** Değerden satır sonu yorumunu ve tırnakları temizler. */
function composeDegeri(ham) {
  let v = ham.trim();
  /* YAML'da `#` ancak boşluktan sonra yorum başlatır; tırnaklı değerde ise
     hiç başlatmaz. Tırnaksızsa boşluk+# sonrasını atıyoruz. */
  if (!v.startsWith('"') && !v.startsWith("'")) v = v.replace(/\s+#.*$/, '').trim();
  if (v.length > 1 && ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'")))) {
    v = v.slice(1, -1);
  }
  return v;
}

/** Blok içindeki DOĞRUDAN çocukların anahtar -> değer haritası. */
function composeHaritasi(blok) {
  const cikti = new Map();
  if (!blok) return cikti;
  const anlamli = blok.filter((s) => !bosMu(s) && !yorumMu(s));
  if (!anlamli.length) return cikti;
  const taban = girinti(anlamli[0]);
  for (const s of anlamli) {
    if (girinti(s) !== taban) continue;
    const govde = s.trim();
    /* İki biçim de kabul: `ANAHTAR: deger` ve `- ANAHTAR=deger`. compose ikisini
       de destekliyor ve bir gün biçim değişirse nöbetçi sahte kırmızı vermesin. */
    const liste = govde.match(/^-\s*([A-Za-z_][A-Za-z0-9_]*)=(.*)$/);
    if (liste) { cikti.set(liste[1], composeDegeri(liste[2])); continue; }
    const cift = govde.match(/^([A-Za-z_][A-Za-z0-9_.-]*):\s*(.*)$/);
    if (cift) cikti.set(cift[1], composeDegeri(cift[2]));
  }
  return cikti;
}

/* ═══════════════════════════════ İKİZ 1 ═══════════════════════════════
   `EXPRESS_ORIGIN`: docker-compose'da `landing` servisinin `build.args`ı ile
   `environment`ı. */

test('İKİZ 1: landing EXPRESS_ORIGIN hem build arg hem runtime env, AYNI değerle', () => {
  /* ⚠️⚠️ AYRIŞIRSA NE OLUR: Next `rewrites()`i BUILD ZAMANINDA çözüp
     `.next/routes-manifest.json`a gömüyor. Build arg yoksa (ya da farklı bir
     adresse) manifest'e varsayılan `http://localhost:3000` giriyor ve konteyner
     içinde localhost KENDİSİ demek. Sonuç: Express'e devredilen HER yol 500
     veriyor, yani /login, /dashboard, /api/*, /robots.txt, /app.js hepsi.
     KULLANICI NE GÖRÜR: site açılır (Next sayfaları çalışır) ama giriş, panel
     ve ödeme tamamen ölüdür.
     ⚠️ BELİRTİSİ YANILTICI: `docker compose exec landing env` DOĞRU değeri
        gösterir, çünkü runtime env yerindedir; hatalı olan imajın içindeki
        manifest. Doğrulama yeri:
          grep -o 'http://[a-z0-9.:]*' .next/routes-manifest.json
     Gerekçenin uzun hâli `landing/Dockerfile` ve `docker-compose.yml`de yazılı. */
  const args = composeHaritasi(composeDugumu(['services', 'landing', 'build', 'args']));
  const env = composeHaritasi(composeDugumu(['services', 'landing', 'environment']));

  assert.ok(
    args.has('EXPRESS_ORIGIN'),
    'landing servisinde `build.args.EXPRESS_ORIGIN` YOK: rewrite hedefi imaja localhost olarak gömülür',
  );
  assert.ok(
    env.has('EXPRESS_ORIGIN'),
    'landing servisinde `environment.EXPRESS_ORIGIN` YOK: build arg tek başına runtime davranışını sürmüyor',
  );
  assert.equal(
    args.get('EXPRESS_ORIGIN'),
    env.get('EXPRESS_ORIGIN'),
    `build arg (${args.get('EXPRESS_ORIGIN')}) ile runtime env (${env.get('EXPRESS_ORIGIN')}) AYRIŞMIŞ. `
      + 'Rewrite hedefi build argınınkine gömülü kalır; ikisini birlikte değiştir.',
  );
});

test('İKİZ 1b: build arg imaja gerçekten ULAŞIYOR (Dockerfile ARG + build sırası)', () => {
  /* ⚠️ Yukarıdaki testin ÖN KOŞULU. compose'a `args:` yazmak tek başına hiçbir
     şey yapmaz: Dockerfile `ARG EXPRESS_ORIGIN` bildirmezse Docker değeri
     GÖRMEZDEN gelir (yalnız bir uyarı basar, build başarılı olur) ve manifest'e
     yine localhost gömülür. Aynı şekilde `ARG`/`ENV` satırları `npm run build`
     ÇAĞRISINDAN SONRA gelirse değer build sırasında tanımsızdır.
     KULLANICI NE GÖRÜR: İKİZ 1 ile aynı, Express'e giden her yol 500. */
  const dockerfile = oku('landing/Dockerfile');
  const argSatiri = dockerfile.search(/^ARG EXPRESS_ORIGIN/m);
  const envSatiri = dockerfile.search(/^ENV EXPRESS_ORIGIN=\$\{EXPRESS_ORIGIN\}/m);
  const buildSatiri = dockerfile.search(/^RUN npm run build$/m);

  assert.ok(argSatiri >= 0, 'landing/Dockerfile `ARG EXPRESS_ORIGIN` bildirmiyor: compose args sessizce yok sayılır');
  assert.ok(envSatiri >= 0, 'ARG değeri ENV`e aktarılmıyor: `next build` onu process.env`de göremez');
  assert.ok(buildSatiri >= 0, '`RUN npm run build` satırı bulunamadı, bu nöbetçi güncellenmeli');
  assert.ok(
    argSatiri < buildSatiri && envSatiri < buildSatiri,
    'ARG/ENV satırları `RUN npm run build`ten SONRA: build sırasında değişken tanımsız kalır',
  );

  /* Üçüncü ayak: config gerçekten bu değişkeni okuyor mu. Adı değişirse
     (ör. NEXT_PUBLIC_ önekine geçilirse) compose ile Dockerfile eşleşmeye
     devam eder ama ikisi de ölü değişkeni taşır. */
  assert.match(
    oku('landing/next.config.ts'),
    /process\.env\.EXPRESS_ORIGIN/,
    'next.config.ts EXPRESS_ORIGIN okumuyor: compose ve Dockerfile ölü bir değişkeni taşıyor olabilir',
  );
});

/* ═══════════════════════════════ İKİZ 2 ═══════════════════════════════
   `public/` ile `landing/public/` arasındaki kopya dosyalar.
   ⚠️ İÇERİK EŞİTLİĞİ BURADA DEĞİL: onu `test/cerez-kopya.test.js` yapıyor
      (cerez.js + favicon.svg, birebir bayt karşılaştırması). Buradaki test o
      testin LİSTESİNİ kolluyor, çünkü liste de bir ikiz. */

test('İKİZ 2: iki `public/` altındaki her kopya dosya cerez-kopya nöbetçisinin listesinde', () => {
  /* ⚠️⚠️ NÖBETÇİNİN KENDİ LİSTESİ DE SESSİZCE ESKİYOR. `test/cerez-kopya.test.js`
     elle yazılmış bir çift listesi tutuyor. Yarın `theme-init.js` de
     `landing/public/`e kopyalanırsa o test HİÇBİR ŞEY söylemez: yeni kopya
     korumasız doğar ve ilk ayrışmasında kimse görmez.
     KULLANICI NE GÖRÜR: 2026-08-10'da ölçülenin aynısı. Çerez şeridi düzeltmesi
     `public/cerez.js`e yazıldı, dağıtım yeşil geçti, canlıda hiçbir şey
     değişmedi; çünkü ön kapı Next ve `/cerez.js` `landing/public/`ten servis
     ediliyor. Geliştirici doğru dosyayı düzelttiğine emin, kullanıcı eski
     davranışı görüyor.
     ⚠️ Bu test İÇERİĞE bakmıyor, yalnız "her kopya bir nöbetçiye bağlı mı"
        diye soruyor. Kırmızı verirse çözüm `cerez-kopya.test.js`teki KOPYALAR
        dizisine yeni çifti eklemek. */
  const dosyalar = (kok, onek = '') => {
    const cikti = [];
    for (const giris of readdirSync(path.join(KOK, kok, onek), { withFileTypes: true })) {
      /* ⚠️ `.DS_Store` ELENİYOR: macOS her klasöre kendi kendine yazıyor, depoda
         izlenmiyor ve iki tarafta da belirebiliyor. Sahte bir "kopya" olurdu. */
      if (giris.name === '.DS_Store') continue;
      const goreli = onek ? `${onek}/${giris.name}` : giris.name;
      if (giris.isDirectory()) cikti.push(...dosyalar(kok, goreli));
      else cikti.push(goreli);
    }
    return cikti;
  };
  const express = new Set(dosyalar('public'));
  const ortak = dosyalar('landing/public').filter((f) => express.has(f)).sort();

  /* Mevcut nöbetçinin kapsadığı yollar, KENDİ kaynağından okunuyor: listeyi
     buraya kopyalasaydık üçüncü bir ikiz üretmiş olurduk. */
  const nobetci = oku('test/cerez-kopya.test.js');
  const kapsanan = new Set(
    (nobetci.match(/'landing\/public\/[^']+'/g) || []).map((s) => s.slice(1, -1).replace('landing/public/', '')),
  );
  const korumasiz = ortak.filter((f) => !kapsanan.has(f));

  assert.deepEqual(
    korumasiz,
    [],
    `Bu dosyalar hem public/ hem landing/public/ altında duruyor ama içerik nöbetçisi yok: ${korumasiz.join(', ')}. `
      + 'test/cerez-kopya.test.js -> KOPYALAR dizisine ekle, yoksa ayrışması sessiz kalır.',
  );

  /* Ters yön: nöbetçi artık var olmayan bir çifti kolluyorsa (dosya silinmiş)
     test kendi kendine kırılır, ama sebebi "eksik kopya" sanılır. Burada
     doğrudan söylüyoruz. */
  const olu = [...kapsanan].filter((f) => !ortak.includes(f));
  assert.deepEqual(
    olu,
    [],
    `test/cerez-kopya.test.js artık kopya OLMAYAN dosyaları kolluyor: ${olu.join(', ')}. `
      + 'Kopyalardan biri silinmişse çifti listeden de çıkar.',
  );
});

/* ═══════════════════════════════ İKİZ 3 ═══════════════════════════════
   `REVALIDATE_SECRET`: `api` ve `landing` konteynerlerinin İKİSİ de almalı. */

test('İKİZ 3: REVALIDATE_SECRET İKİ konteynere de veriliyor', () => {
  /* ⚠️⚠️ AYRIŞIRSA NE OLUR: Express bir yazı yayınlayınca Next'in `/api/yenile`
     ucunu bu anahtarla çağırıyor (`services/blog/nextYenile.js`). Landing'de
     anahtar yoksa uç 503 döner, api'de yoksa çağrı hiç yapılmaz.
     KULLANICI NE GÖRÜR: panel "yayınlandı" der, site GÖSTERMEZ. Üstelik ISR
     süresi (5 dk) dolunca yazı kendiliğinden belirir, yani hata bir hata gibi
     bile görünmez. Canlıda tam olarak bu ölçüldü: api'de 64 karakter,
     landing'de 0.
     ⚠️ `landing` bilerek `env_file: .env` KULLANMIYOR (sır yüzeyini daraltmak
        için: o dosyada veritabanı bağlantısı, iyzico anahtarları ve altı motorun
        API anahtarı var, landing'in hiçbirine ihtiyacı yok). Bu yüzden AÇIK bir
        `environment:` girdisi ŞART. */
  const landingEnv = composeHaritasi(composeDugumu(['services', 'landing', 'environment']));
  const landingHam = composeHaritasi(composeDugumu(['services', 'landing']));

  assert.ok(
    landingEnv.has('REVALIDATE_SECRET'),
    'landing servisinde REVALIDATE_SECRET YOK: /api/yenile 503 döner, yayınlanan yazı sitede görünmez',
  );
  assert.ok(
    !landingHam.has('env_file'),
    'landing servisine `env_file` geri konmuş: tüm sır seti (DB, iyzico, motor anahtarları) landing konteynerine taşınır. '
      + 'Tek değişken lazımsa `environment:` ile geç.',
  );

  /* İKİ TARAFI EŞİTLEYEN ASIL KONTROL: landing'in değeri AYNI değişkenin
     compose interpolasyonu olmalı. Elle bir dize yazılırsa (`REVALIDATE_SECRET:
     abc123`) compose yeşil, konteyner ayakta, ve api'nin `.env`den okuduğu
     değerle SESSİZCE farklı olur; belirtisi 401 ve yine "yayınladım
     görünmüyor". Varsayılan (`:-`) bilerek serbest: anahtar yokken dağıtım
     kırılmasın diye. */
  assert.match(
    landingEnv.get('REVALIDATE_SECRET'),
    /^\$\{REVALIDATE_SECRET(:-[^}]*)?\}$/,
    `landing REVALIDATE_SECRET değeri '${landingEnv.get('REVALIDATE_SECRET')}': aynı değişkenin interpolasyonu değil, `
      + 'yani api ile aynı değeri taşıdığı garanti değil',
  );

  /* api tarafı: ya `.env` bütünüyle veriliyor ya da açık bir girdi var. */
  const apiHam = composeHaritasi(composeDugumu(['services', 'api']));
  const apiEnv = composeHaritasi(composeDugumu(['services', 'api', 'environment']));
  assert.ok(
    apiHam.get('env_file') === '.env' || apiEnv.has('REVALIDATE_SECRET'),
    'api servisi REVALIDATE_SECRET`i hiçbir yoldan almıyor: Express tazeleme çağrısını hiç yapmaz',
  );

  /* Değişken `config/env.js` şemasında tanımlı olmalı, yoksa Express tarafında
     `env.REVALIDATE_SECRET` sessizce undefined kalır. */
  assert.match(
    oku('config/env.js'),
    /^\s*REVALIDATE_SECRET:\s*\{/m,
    'REVALIDATE_SECRET `config/env.js` şemasında yok: Express onu env nesnesinden okuyamaz',
  );
});

/* ═══════════════════════════════ İKİZ 4 ═══════════════════════════════
   Ödeme akışının depolama anahtarları: `public/odeme.js` <-> panel. */

/** Panelin tarayıcıya giden tam kaynağı (dokuz parça birleşik). */
const PANEL = panelKaynagi();
const ODEME_JS = oku('public/odeme.js');

/* ⚠️ İKİ SAYFA HİÇBİR MODÜL PAYLAŞMIYOR. `/odeme` çıplak bir belge (panel
   CSS'i iyzico formunu bozduğu için bilerek ayrıldı), panel ise `panel/*.js`
   parçalarından servis ediliyor. Anahtar adları iki tarafta AYRI dize olarak
   yazılı ve elle senkron tutuluyor.
   ⚠️ `okami:odeme-donus` panelde `panel/00-cekirdek.js`te, diğer üçü
      `panel/02-hesap.js`te; bu yüzden panel tarafı tek dosyadan değil
      `panelKaynak.js` üzerinden okunuyor. */
const ORTAK_ANAHTARLAR = [
  /* Fatura profili: sihirbaz doldurur, `/odeme` okuyup checkout isteğini atar. */
  'okami:odeme-istegi',
  /* Checkout oturumu açıldı işareti: `/odeme` bırakır, panel okuyup siler. */
  'okami:odeme-donus',
  /* Seçilen paket: panel yazar, ödeme sonrası sihirbaz oradan devam eder. */
  'okami:odeme-paketi',
  /* `/odeme` 400 alınca panele bıraktığı düzeltme notu. */
  'okami:odeme-duzelt',
];

/* Yalnız `/odeme` sayfasının kendi içinde yaşayan anahtarlar; panelde
   KARŞILIĞI YOK ve olmamalı (kip yedeği tek sayfanın iç durumu). */
const SAYFA_YEREL_ANAHTARLAR = ['okami:odeme-kip', 'okami:odeme-yedek-tur'];

test('İKİZ 4: ödeme depolama anahtarları iki tarafta da AYNI dizeyle geçiyor', () => {
  /* ⚠️⚠️ AYRIŞIRSA NE OLUR: bir taraf yazar, diğeri okuyamaz. Hata YOK, istisna
     YOK, yalnız veri kaybolur.
     KULLANICI NE GÖRÜR (anahtara göre):
       · `-istegi` ayrışırsa: sihirbazda fatura bilgilerini doldurur, `/odeme`
         boş kayıt bulur ve "ödeme isteği bulunamadı" ekranına düşer.
       · `-donus` ayrışırsa: 3DS'ten dönen kullanıcı ödeme adımına değil boş
         panele düşer, planı hâlâ FREE görünür.
       · `-paketi` ayrışırsa: ödemeden sonra sihirbaz hangi paketi seçtiğini
         unutur, kullanıcı baştan seçer.
       · `-duzelt` ayrışırsa: 400 dönen faturada kullanıcı forma geri gelir ama
         NEDEN geldiğini söyleyen not hiç görünmez. */
  for (const anahtar of ORTAK_ANAHTARLAR) {
    assert.ok(
      ODEME_JS.includes(`'${anahtar}'`),
      `public/odeme.js '${anahtar}' anahtarını artık taşımıyor (yeniden adlandırıldıysa panelde de değişmeli)`,
    );
    assert.ok(
      PANEL.includes(`'${anahtar}'`),
      `panel kaynağında '${anahtar}' YOK: /odeme yazıyor, panel okumuyor. Ayrışan taraf panel.`,
    );
  }
});

test('İKİZ 4b: paneldeki her `okami:odeme-*` anahtarının /odeme tarafında karşılığı var', () => {
  /* ⚠️ Yukarıdaki test sabit listeyi kolluyor; bu test LİSTENİN KENDİSİNİ
     kolluyor. Panelde yeni bir ödeme anahtarı doğarsa ve `/odeme` onu
     tanımıyorsa, sabit liste hâlâ yeşil kalır ama yeni anahtar tek taraflı
     kalır (panel yazar, ödeme sayfası hiç okumaz).
     ⚠️ Yön TEK: `/odeme`nin kendi iç anahtarları (kip yedeği) panelde
        aranmıyor, gerekçe SAYFA_YEREL_ANAHTARLAR listesinde. */
  const panelAnahtarlari = new Set((PANEL.match(/'okami:odeme-[a-z0-9-]+'/g) || []).map((s) => s.slice(1, -1)));
  for (const anahtar of panelAnahtarlari) {
    assert.ok(
      ODEME_JS.includes(`'${anahtar}'`),
      `panel '${anahtar}' anahtarını kullanıyor ama public/odeme.js onu tanımıyor: tek taraflı yazılan ölü veri`,
    );
  }

  /* Ters yön, sabit listeye karşı: `/odeme`de doğan yeni bir anahtar bilinçli
     olarak sınıflandırılsın. Yeşil kalması için ya ORTAK_ANAHTARLAR'a ya da
     SAYFA_YEREL_ANAHTARLAR'a yazılmalı. */
  const odemeAnahtarlari = new Set((ODEME_JS.match(/'okami:odeme-[a-z0-9-]+'/g) || []).map((s) => s.slice(1, -1)));
  const bilinen = new Set([...ORTAK_ANAHTARLAR, ...SAYFA_YEREL_ANAHTARLAR]);
  const siniflandirilmamis = [...odemeAnahtarlari].filter((a) => !bilinen.has(a));
  assert.deepEqual(
    siniflandirilmamis,
    [],
    `public/odeme.js sınıflandırılmamış anahtar taşıyor: ${siniflandirilmamis.join(', ')}. `
      + 'Panelle paylaşılıyorsa ORTAK_ANAHTARLAR`a, sayfanın kendi iç durumuysa SAYFA_YEREL_ANAHTARLAR`a yaz.',
  );
});

/**
 * Bir anahtarın hangi depoda (session/local) kullanıldığını kaynak metninden
 * çıkarır. Anahtar doğrudan dize olarak da, ona bağlanmış bir değişken adıyla
 * da kullanılabiliyor; ikisini de izliyoruz.
 *
 * ⚠️ Değişken adı kalıbı BÜYÜK HARFLE SINIRLI DEĞİL: iki tarafta da bugün
 *    `const BUYUK_HARF` var, ama camelCase'e çeviren zararsız bir düzenleme
 *    nöbetçiyi sahte kırmızıya düşürürdü.
 */
function depoTurleri(kaynak, anahtar) {
  const jetonlar = [`'${anahtar}'`];
  const sabitKalibi = new RegExp(`(?:const|let|var)\\s+([A-Za-z_$][A-Za-z0-9_$]*)\\s*=\\s*'${anahtar}'`, 'g');
  for (const eslesme of kaynak.matchAll(sabitKalibi)) jetonlar.push(eslesme[1]);

  const bulunan = new Set();
  for (const jeton of jetonlar) {
    const kacirilmis = jeton.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const kullanim = new RegExp(`(session|local)Storage\\.\\w+\\(\\s*${kacirilmis}\\s*[,)]`, 'g');
    for (const eslesme of kaynak.matchAll(kullanim)) bulunan.add(`${eslesme[1]}Storage`);
  }
  return [...bulunan].sort();
}

test('İKİZ 4c: aynı anahtar iki tarafta da AYNI depoda (session <-> local)', () => {
  /* ⚠️⚠️ ANAHTAR ADI AYNI OLUP DEPO FARKLI OLABİLİR ve bu ayrışma yukarıdaki
     testlerden KAÇAR: iki taraf da doğru dizeyi taşır, yine de biri
     `sessionStorage`a yazarken diğeri `localStorage`dan okur ve her zaman boş
     bulur.
     KULLANICI NE GÖRÜR: İKİZ 4 ile birebir aynı belirtiler, ama arama yanlış
     yerde başlar (anahtar adları "aynı" göründüğü için kimse depoya bakmaz).
     ⚠️ `okami:odeme-donus` BİLEREK localStorage: 3DS bazı bankalarda yeni bir
        tarayıcı bağlamı açıyor ve sessionStorage taşınmıyor. Diğer üçü
        sessionStorage (sekme ömrü kadar yaşasınlar, sonraki kayıtta yanlış
        paket önerilmesin). Bu test hangisinin doğru olduğunu söylemiyor,
        yalnız İKİSİNİN AYNI olmasını istiyor. */
  for (const anahtar of ORTAK_ANAHTARLAR) {
    const odeme = depoTurleri(ODEME_JS, anahtar);
    const panel = depoTurleri(PANEL, anahtar);
    /* ⚠️ Boş küme iki şey demek olabilir: sabit ölü kalmış, ya da erişim bir
       sarmalayıcı fonksiyona taşınmış (`depoyaYaz(ANAHTAR, ...)`). İkincisinde
       bu nöbetçi artık ölçemez, o zaman doğru hamle burayı güncellemek. */
    assert.ok(
      odeme.length > 0,
      `public/odeme.js '${anahtar}' anahtarını session/localStorage ile doğrudan kullanmıyor `
        + '(ölü sabit ya da erişim bir sarmalayıcıya taşınmış olabilir)',
    );
    assert.ok(
      panel.length > 0,
      `panel '${anahtar}' anahtarını session/localStorage ile doğrudan kullanmıyor `
        + '(ölü sabit ya da erişim bir sarmalayıcıya taşınmış olabilir)',
    );
    assert.deepEqual(
      panel,
      odeme,
      `'${anahtar}' iki tarafta FARKLI depoda: /odeme -> ${odeme.join('+')}, panel -> ${panel.join('+')}. `
        + 'Yazan taraf ile okuyan taraf hiç buluşmaz.',
    );
  }
});

/* ═══════════════════════════════ İKİZ 5 ═══════════════════════════════
   Sihirbaz adımları: `public/odeme.js` SIHIRBAZ_ADIMLARI <-> panel
   WIZARD_STEPS (ödemeli akış). */

/** `['a', 'b']` biçimli bir dizi sabitinin dize üyelerini sırayla döndürür. */
function diziUyeleri(metin) {
  return (metin.match(/'([^']*)'/g) || []).map((s) => s.slice(1, -1));
}

test('İKİZ 5: /odeme sihirbaz çubuğu ile panel sihirbazı AYNI adımları AYNI sırada sayıyor', () => {
  /* ⚠️⚠️ AYRIŞIRSA NE OLUR: kullanıcı ödeme sayfasına panelden geliyor ve geri
     dönüyor. İki ekran aynı ilerleme çubuğunu çiziyor ama listeyi ayrı ayrı
     tutuyor. Biri değişirse çubuk ödeme sayfasında 6, panelde 5 adım gösterir.
     KULLANICI NE GÖRÜR: adım sayısı ve "Adım n / m" ifadesi sayfa değiştirince
     ZIPLAR; ödeme sırasında akışın uzunluğu değişiyormuş gibi görünür. Hiçbir
     hata çıkmaz, yalnız güven kaybı.
     ⚠️ EŞİTLİK "ödemeli akış" üzerinden kuruluyor: `/odeme` yalnız paket
        seçilmiş kullanıcıya açık, panelde bunun karşılığı
        `odemeli ? ['Hesap', 'Ödeme', ...WIZARD_STEPS]`. Ücretsiz akışta panel
        'Ödeme' adımını hiç göstermiyor ve bu bilinçli. */
  const odemeDizi = ODEME_JS.match(/const SIHIRBAZ_ADIMLARI\s*=\s*\[([^\]]*)\]/);
  assert.ok(odemeDizi, 'public/odeme.js içinde SIHIRBAZ_ADIMLARI bulunamadı, bu nöbetçi güncellenmeli');

  const panelDizi = PANEL.match(/const WIZARD_STEPS\s*=\s*\[([^\]]*)\]/);
  assert.ok(panelDizi, 'panel kaynağında WIZARD_STEPS bulunamadı, bu nöbetçi güncellenmeli');

  /* Panelin ödemeli akışta çubuğa bastığı önek de PANELDEN okunuyor; testin
     içine 'Hesap', 'Ödeme' diye sabit yazsaydık tek tarafı sabitlemiş olurduk
     ve panel öneki değişince nöbetçi yanlış tarafı suçlardı. */
  const onekIfadesi = PANEL.match(/odemeli\s*\?\s*\[([^\]]*)\]/);
  assert.ok(onekIfadesi, 'panelde ödemeli akışın etiket listesi bulunamadı, bu nöbetçi güncellenmeli');
  assert.match(
    onekIfadesi[1],
    /\.\.\.WIZARD_STEPS\s*$/,
    'panelde ödemeli etiket listesi WIZARD_STEPS`i yaymıyor: iki liste artık aynı kaynaktan türemiyor',
  );

  const beklenen = [...diziUyeleri(onekIfadesi[1]), ...diziUyeleri(panelDizi[1])];
  assert.deepEqual(
    diziUyeleri(odemeDizi[1]),
    beklenen,
    'sihirbaz adımları ayrışmış. /odeme -> ' + JSON.stringify(diziUyeleri(odemeDizi[1]))
      + ', panel (ödemeli akış) -> ' + JSON.stringify(beklenen),
  );

  /* Ödeme sayfası çubukta 'Ödeme' adımını aktif işaretliyor; indeks elle
     yazılı. Liste başına yeni bir adım eklenirse bu sayı sessizce yanlış
     adımı vurgular. */
  const aktif = ODEME_JS.match(/const AKTIF = (\d+);/);
  assert.ok(aktif, 'public/odeme.js içinde AKTIF indeksi bulunamadı, bu nöbetçi güncellenmeli');
  assert.equal(
    diziUyeleri(odemeDizi[1])[Number(aktif[1])],
    'Ödeme',
    'AKTIF indeksi artık `Ödeme` adımını göstermiyor: ödeme sayfası çubukta yanlış adımı vurgular',
  );
});

/* ═══════════════════════════════ İKİZ 6 ═══════════════════════════════
   Sözleşme sürümü: `services/sitegraph/engineClient.js` <-> C++ başlığı. */

test('İKİZ 6: JS SCHEMA_VERSION ile C++ kSchemaVersion aynı, ve C++ çıktısı SABİTİ yazıyor', () => {
  /* ⚠️ Bu çiftin bir nöbetçisi zaten var: `test/studio-sitegraph-sozlesme.test.js`
     modülü IMPORT edip C++ başlığıyla karşılaştırıyor. Buradaki test iki
     tarafı da METİNDEN okuyor (yani modül yüklenemese de çalışır) ve üstüne
     ÜÇÜNCÜ ayağı denetliyor: motorun çıktıya bastığı sürümün sabitten gelmesi.
     ⚠️⚠️ AYRIŞIRSA NE OLUR: `engineClient.js` gelen anlık görüntünün
        `schemaVersion`ını kendi sabitiyle karşılaştırıyor; tutmazsa sonuç
        `schema_version_mismatch` ile reddediliyor.
        KULLANICI NE GÖRÜR: Content Studio'da site grafiği hiç üretilmez, ekran
        boş/DEGRADED kalır. Hata mesajı motorun kendisini değil sözleşmeyi
        işaret ettiği için arama yanlış katmanda başlar. */
  const jsKaynak = oku('services/sitegraph/engineClient.js');
  const jsEslesme = jsKaynak.match(/^export const SCHEMA_VERSION = (\d+);/m);
  assert.ok(jsEslesme, 'engineClient.js içinde SCHEMA_VERSION bulunamadı, bu nöbetçi güncellenmeli');

  const hppKaynak = oku('site-graph-core/include/okami/engine.hpp');
  const hppEslesme = hppKaynak.match(/^inline constexpr int kSchemaVersion = (\d+);/m);
  assert.ok(hppEslesme, 'engine.hpp içinde kSchemaVersion bulunamadı, bu nöbetçi güncellenmeli');

  assert.equal(
    Number(hppEslesme[1]),
    Number(jsEslesme[1]),
    `sözleşme sürümleri ayrışmış: JS ${jsEslesme[1]}, C++ ${hppEslesme[1]}. `
      + 'Motorun her çıktısı schema_version_mismatch ile reddedilir.',
  );

  /* C++ tarafı çıktıya sabiti yazmalı, elle bir sayı değil: elle yazılan sayı
     sabit yükseltilince eskirdi ve JS tarafı yine reddederdi. */
  const engineCpp = oku('site-graph-core/src/engine.cpp');
  assert.match(
    engineCpp,
    /set\("schemaVersion",\s*Value::makeNumber\(kSchemaVersion\)\)/,
    'engine.cpp çıktıya kSchemaVersion yerine elle bir sayı yazıyor: sabit yükselince sessizce eskir',
  );
});

/* ═══════════════════════════════ İKİZ 7 ═══════════════════════════════
   WP eklenti sürümü: başlık `Version:` <-> `GEO_SAAS_VERSION` <-> readme
   `Stable tag`. */

test('İKİZ 7: WP eklenti sürümü ÜÇ kopyada da aynı', () => {
  /* ⚠️ `test/wordpress-plugin-package.test.js` bu üçlüyü İKİ ayrı ikili test
     olarak kolluyor (başlık<->readme ve başlık<->sabit). Buradaki test üçünü
     TEK yerde kilitliyor; farkı, kırmızı verdiğinde hangi kopyanın ayrıştığını
     tek mesajda göstermesi.
     ⚠️⚠️ 2026-08-19 sabahı bu ikiz GERÇEKTEN AYRIŞIK ölçüldü: başlık 1.14.1,
        sabit 1.14.0 (readme 1.14.1). Ayrışan kopya SESSİZ olanıydı: sabit
        yalnız yerel bir etiket değil, `class-okami-connector-manifest.php`
        onu makbuzda `plugin.version` olarak gönderiyor ve sunucu
        `WordPressInstallation.pluginVersion` kolonuna yazıyor.
        KULLANICI/OPERATÖR NE GÖRÜR: hiçbir hata. Sunucu her müşterinin bir
        ESKİ sürüm çalıştırdığını sanır; sürüme bakan her teşhis ("bu müşteride
        yeni connector var mı") yanlış cevap verir. */
  const eklenti = oku('wp-plugin/geo-saas-injector/geo-saas-injector.php');
  const readme = oku('wp-plugin/geo-saas-injector/readme.txt');

  const baslik = eklenti.match(/^\s*\*\s*Version:\s*([^\s]+)\s*$/m)?.[1];
  const sabit = eklenti.match(/^define\('GEO_SAAS_VERSION',\s*'([^']+)'\);/m)?.[1];
  const stable = readme.match(/^Stable tag:\s*([^\s]+)\s*$/m)?.[1];

  assert.ok(baslik, 'eklenti başlığında `Version:` bulunamadı');
  assert.ok(sabit, 'GEO_SAAS_VERSION sabiti bulunamadı');
  assert.ok(stable, 'readme.txt içinde `Stable tag` bulunamadı');

  const benzersiz = [...new Set([baslik, sabit, stable])];
  assert.equal(
    benzersiz.length,
    1,
    `WP eklenti sürümü ayrışmış: başlık ${baslik}, GEO_SAAS_VERSION ${sabit}, readme Stable tag ${stable}. `
      + 'Sunucuya GİDEN kopya GEO_SAAS_VERSION`dır.',
  );
});

/* ═══════════════════════════════ İKİZ 8 ═══════════════════════════════
   `Caddyfile` @express listesi ile `landing/next.config.ts` EXPRESS_YOLLARI:
   ALT KÜME ilişkisi (eşitlik DEĞİL). */

/** Caddy `path` girdisi -> {onek, joker}. */
function caddyKalibi(yol) {
  return yol.endsWith('/*') ? { onek: yol.slice(0, -2), joker: true } : { onek: yol, joker: false };
}

/** Next rewrite kaynağı (`/api/:path*`) -> {onek, joker}. */
function nextKalibi(kaynak) {
  const m = kaynak.match(/^(.*?)\/:[A-Za-z_][A-Za-z0-9_]*\*$/);
  return m ? { onek: m[1], joker: true } : { onek: kaynak, joker: false };
}

/** Caddyfile'daki `@express path ...` listesi. */
function caddyYollari() {
  const satir = oku('Caddyfile').split('\n').find((s) => /^\s*@express\s+path\s+/.test(s));
  assert.ok(satir, 'Caddyfile içinde `@express path` satırı bulunamadı, bu nöbetçi güncellenmeli');
  return satir.trim().replace(/^@express\s+path\s+/, '').split(/\s+/).filter(Boolean);
}

/** next.config.ts EXPRESS_YOLLARI dizisinin üyeleri. */
function nextYollari() {
  const kaynak = oku('landing/next.config.ts');
  const bas = kaynak.indexOf('const EXPRESS_YOLLARI = [');
  assert.ok(bas >= 0, 'next.config.ts içinde EXPRESS_YOLLARI bulunamadı, bu nöbetçi güncellenmeli');
  const son = kaynak.indexOf('\n];', bas);
  assert.ok(son > bas, 'EXPRESS_YOLLARI dizisinin sonu bulunamadı, bu nöbetçi güncellenmeli');
  /* ⚠️ Yorum satırları ELENİYOR: bu dizinin içinde onlarca satırlık gerekçe
     yorumu var ve orada geçen `"/sss.html"` gibi ÖLÜ yollar listeye ait
     sayılırsa nöbetçi olmayan bir kapsamı var sanır. */
  const govde = kaynak.slice(bas, son)
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|\s)\/\/[^\n]*/g, '');
  return (govde.match(/"([^"]+)"/g) || []).map((s) => s.slice(1, -1));
}

test('İKİZ 8: Caddy`nin Express`e verdiği her ÖNEK Next listesinde de var', () => {
  /* ⚠️⚠️ İLİŞKİ ALT KÜME, EŞİTLİK DEĞİL. Caddy listesi bilerek KISA: yalnız
     "Next çökse de çalışmalı" olan yollar doğrudan Express'e gidiyor. Next
     listesi ise çok daha uzun (robots.txt, llms.txt, badge, downloads...) ve
     bunların Caddy'de olmaması bir kusur değil, çünkü listede olmayan yol
     Next'e düşüyor ve Next onları zaten Express'e iletiyor.
     ⚠️⚠️ TERSİ GERÇEK BİR HATA: Caddy'de olup Next'te olmayan bir yol, ön kapı
     Caddy'yken Express'e gider, Next'e düşen aynı istek ise Next'in 404'ünü
     alır. İki kapı aynı adrese FARKLI cevap verir.
     KULLANICI NE GÖRÜR: yerelde (3100 tek kapı) ya da Caddy yapılandırması
     eskidiğinde sayfa 404 verir, üretimde çalışır. "Bende çalışıyor" sınıfı bir
     hata, ve Caddyfile `deploy.sh`ta bilerek dışlandığı için VPS'teki kopya
     depodakinden ayrı yaşıyor. */
  const nextler = nextYollari().map(nextKalibi);
  const eksik = [];
  for (const yol of caddyYollari()) {
    const c = caddyKalibi(yol);
    if (!nextler.some((n) => n.onek === c.onek)) eksik.push(yol);
  }
  assert.deepEqual(
    eksik,
    [],
    `Caddy bu yolları Express'e veriyor ama landing/next.config.ts EXPRESS_YOLLARI onları tanımıyor: ${eksik.join(', ')}. `
      + 'Next ön kapıya geçtiğinde aynı adres 404 döner.',
  );
});

test('İKİZ 8b: Caddy`de JOKER olan yol Next`te de joker', () => {
  /* ⚠️ Yukarıdaki test önekin varlığına bakıyor; bu test genişliğe bakıyor.
     Caddy `/dashboard/*` yazıp Next yalnız `/dashboard` (tam eşleşme) yazarsa,
     `/dashboard/rapor` Caddy üzerinden Express'e gider, Next üzerinden gitmez.
     ⚠️ BUGÜNKÜ ETKİSİ SINIRLI: Express'in `/dashboard/*` ve `/admin/*` altında
        rotası yok, yani her iki kapı da 404 veriyor (yalnız 404 SAYFASI
        farklı: Express'in düz 404'ü, Next'in `not-found.tsx` sayfası).
        Tehlike gelecekte: Express bu öneklerin altına bir rota eklediği gün
        yol yalnız Caddy üzerinden çalışır ve yerelde 404 verir. Belirtisi
        klasik "prod'da var, yerelde yok".
     ⚠️ Tam eşleşmeli Caddy girdisi için jokerli Next girdisi KABUL EDİLİYOR
        (`/api` <- `/api/:path*`): o durumda istek yine Express'e ulaşıyor. */
  const nextler = nextYollari().map(nextKalibi);
  const dar = [];
  for (const yol of caddyYollari()) {
    const c = caddyKalibi(yol);
    if (!c.joker) continue;
    if (!nextler.some((n) => n.onek === c.onek && n.joker)) dar.push(yol);
  }
  assert.deepEqual(
    dar,
    [],
    `Caddy bu önekleri joker olarak Express'e veriyor, EXPRESS_YOLLARI ise yalnız tam eşleşme tanıyor: ${dar.join(', ')}. `
      + 'Next`te karşılığı `<onek>/:path*` olmalı.',
  );
});

/* ═══════════════════════════════ İKİZ 9 ═══════════════════════════════
   `docker-compose.yml`in beklediği her `${VAR}` ile `.env.production.example`.
   Üçüncü bir ikiz: compose bir değişken bekliyor ama örnek env onu hiç
   anmıyorsa, YENİ BİR KURULUM onu boş bırakır. */

test('İKİZ 9: compose`un beklediği her ${VAR} örnek env`de belgeli', () => {
  /* ⚠️⚠️ BU BOŞLUK GERÇEKTİ VE EN SİNSİ BİÇİMDE ARIZALANIYORDU.
     `REVALIDATE_SECRET` yalnız `docker-compose.yml`, `config/env.js`,
     `services/blog/nextYenile.js` ve landing'in yenileme ucunda geçiyordu;
     `.env.example` ve `.env.production.example` onu HİÇ ANMIYORDU. Yeni bir
     kurulumda boş kalır, yenileme ucu 503 döner ve yazı yalnız 5 dakikalık
     ISR süresi dolunca görünür. Yani belirti "çalışmıyor" değil "GEÇ
     çalışıyor"; kullanıcı yenileyip yenileyip vazgeçiyor, sonra kendiliğinden
     düzeliyor ve arıza hiç bildirilmiyor.

     ⚠️ Compose'un `${VAR:-}` varsayılanı olması belgesizliği mazur GÖSTERMEZ:
        varsayılan yalnız "konteyner ayağa kalksın" içindir, doğru davranış
        için yine değer gerekir (`REDIS_PASSWORD` boşken Redis parolasız,
        `REVALIDATE_SECRET` boşken yenileme kapalı).

     ⚠️ Yorum satırı olarak yazmak YETERLİ sayılıyor (`# VAR=`): örnek env'de
        opsiyonel anahtarlar bilerek yorumda duruyor, önemli olan operatörün
        varlığından HABERDAR olması. */
  const compose = oku('docker-compose.yml');
  const ornek = oku('.env.production.example');

  const beklenen = [...new Set(
    [...compose.matchAll(/\$\{([A-Z_][A-Z0-9_]*)/g)].map((m) => m[1]),
  )].sort();
  assert.ok(beklenen.length >= 3, `compose ayrıştırılamadı, yalnız ${beklenen.length} değişken bulundu`);

  const eksik = beklenen.filter((v) => !new RegExp(`^#? ?${v}=`, 'm').test(ornek));
  assert.deepEqual(
    eksik, [],
    'docker-compose bu değişkenleri bekliyor ama `.env.production.example` hiç anmıyor. '
    + 'Yeni kurulum onları boş bırakır ve arıza sessiz olur:\n' + eksik.map((v) => `  ${v}`).join('\n'),
  );
});

/* ═══════════════════════════════ İKİZ 10 ═══════════════════════════════
   Panelin kilit kutusu listesi ile sunucunun `LOCKABLE_FIELDS`i. */

test('İKİZ 10: panel kilit kutuları ile sunucu LOCKABLE_FIELDS aynı', () => {
  /* ⚠️⚠️ AYRIŞMANIN BEDELİ TEK BİR ALANLA SINIRLI DEĞİL. `setLockedFields`
     tanımadığı alanı görünce TÜM isteği HTTP 400 ile reddediyor. Yani panelde
     fazladan bir kutu varsa, onu işaretleyen tenant o kutuyu temizleyene kadar
     HİÇBİR kilidi kaydedemiyor: kullanıcı "kilitle" diyor, hiçbir şey olmuyor
     ve sebep ekranda yazmıyor.
     ⚠️ 08-19'da gerçekten ayrıştı: sunucu listesi dokuzdan yediye indi
        (`offerings`/`certifications` deterministik doğrulanamadığı için
        çıkarıldı), panel dokuz kutu göstermeye devam etti. */
  const sunucu = oku('services/brand/placeholders.js');
  const blok = sunucu.match(/export const LOCKABLE_FIELDS = Object\.freeze\(\[([\s\S]*?)\]\)/);
  assert.ok(blok, 'sunucudaki LOCKABLE_FIELDS ayrıştırılamadı');
  const sunucuAlanlari = [...blok[1].matchAll(/'([a-zA-Z]+)'/g)].map((m) => m[1]).sort();

  const panelKaynagiMetni = panelKaynagi();
  const panelBlok = panelKaynagiMetni.match(/const STUDIO_KILITLENEBILIR = \[([\s\S]*?)\n\];/);
  assert.ok(panelBlok, 'paneldeki STUDIO_KILITLENEBILIR ayrıştırılamadı');
  const panelAlanlari = [...panelBlok[1].matchAll(/\['([a-zA-Z]+)',/g)].map((m) => m[1]).sort();

  assert.ok(sunucuAlanlari.length >= 5, `sunucu listesi şüpheli kısa: ${sunucuAlanlari.length}`);
  assert.deepEqual(
    panelAlanlari, sunucuAlanlari,
    'Panelin gösterdiği kilit kutuları ile sunucunun kabul ettiği alanlar ayrıştı. '
    + 'Panelde fazla olan bir alan işaretlenirse setLockedFields TÜM isteği 400 ile reddeder.',
  );
});

/* ═══════════════════════════════ İKİZ 11 ═══════════════════════════════
   Sunucuda canlı olan abonelik iptali ucu ile panelin yüzeyi. */

test('İKİZ 11: abonelik iptali ucu canlıysa panelde de bir yüzeyi var', () => {
  /* ⚠️⚠️ ÖLÇÜLEN AÇIK (08-19). Uç 08-18'de yayına alındı
     (`POST /api/v1/billing/subscription/cancel`), panel tarafındaki tek
     uygulaması `abonelikIptalBlogu` idi ve onun TEK çağıranı artık hiç
     çizilmeyen `renderBilling`di. Yani sunucu hazırdı, müşteri aboneliğini
     panelden İPTAL EDEMİYORDU ve bunu hiçbir test görmüyordu: fonksiyon
     mevcut, testi de var, yalnız kimse çağırmıyor.
     ⚠️ Bu ayrıca Abonelik Yönetmeliği md.23/3 yükümlülüğü: fesih, kayıttan
        daha zor olamaz ve kayıt panelden yapılıyor. */
  const rota = oku('routes/billing.js');
  if (!/subscription\/cancel/.test(rota)) return; // uç kaldırıldıysa kural düşer

  const panel = panelKaynagi();
  assert.match(panel, /function abonelikIptalBlogu\(/, 'panelde iptal bloğu üreticisi yok');

  /* Tanım satırı düşülüp GERÇEK bir çağrı aranıyor: "yazılmış ama hiçbir
     yerden çağrılmamış" bu depoda yedi kez çıkmış bir sınıf. */
  const cagrilar = [...panel.matchAll(/abonelikIptalBlogu\(/g)].length;
  assert.ok(
    cagrilar >= 2,
    `abonelikIptalBlogu yalnız tanımlanmış, çağıranı yok (${cagrilar} geçiş): `
    + 'sunucu ucu canlı ama panelde iptal yüzeyi çizilmiyor',
  );
  assert.match(panel, /billing\/subscription\/cancel/, 'panel iptal ucunu hiç çağırmıyor');
});

/* ═══════════════════════════════ İKİZ 12 ═══════════════════════════════
   Panel kaynağını okuyan test yardımcıları. */

test('İKİZ 12: `fonksiyonKaynagi` yalnız ORTAK modülde tanımlı', () => {
  /* ⚠️⚠️ ÖLÇÜLEN AÇIK (08-19). Bu yardımcı ÜÇ test dosyasında birebir kopyaydı.
     08-14'te bir tanesinde gerçek bir hata düzeltildi (destructuring parametreli
     imzada fonksiyon gövdesi boş dönüyordu) ve diğer iki kopya sessizce eski
     hâliyle kaldı: aynı adı taşıyan üç nöbetçi farklı şey ölçüyordu. Bu, bu
     depodaki "elle ikiz" sınıfının tam kalıbı ve tam da testlerin kendisinde
     olması onu daha tehlikeli yapıyor: yalancı yeşili kimse görmüyor. */
  const kopyalar = readdirSync(path.join(KOK, 'test'))
    .filter((f) => f.endsWith('.test.js'))
    .filter((f) => /^\s*function fonksiyonKaynagi\s*\(/m.test(oku(path.join('test', f))));
  assert.deepEqual(
    kopyalar, [],
    `\`fonksiyonKaynagi\` yerel olarak yeniden tanımlanmış: ${kopyalar.join(', ')}. `
    + "Ortak sürümü kullan: import { fonksiyonKaynagi } from './helpers/panelKaynak.js'",
  );
  assert.match(oku('test/helpers/panelKaynak.js'), /export function fonksiyonKaynagi\(/);
});

/* ═══════════════════════════════ İKİZ 13 ═══════════════════════════════
   Telefon kuralı: panel (tarayıcı) ile sunucu (iyzico sınırı). */

test('İKİZ 13: TR alan kodu listesi panelde ve sunucuda AYNI', () => {
  /* ⚠️⚠️ NEDEN İKİZ. Panel derlenmeden servis ediliyor, yani ortak bir modül
     import edemiyor; liste iki yerde duruyor. Ayrışması sessiz ve pahalı:
     panelde olup sunucuda olmayan bir alan kodu, kullanıcının geçirdiği
     numarayı sunucuda 400'e düşürür ve ödeme ekranındaki "Tekrar dene" AYNI
     profili gönderdiği için hata asla düzelmez (08-14'te ölçülen çıkmaz).
     Ters yön daha da kötü: sunucuda olup panelde olmayan bir kod, o numaranın
     sahibini telefonunu +90'lı yazmaya zorlar.
     ⚠️ Liste ULUSAL PLANIN kendisi; kısaltmak "daha temiz" değil, o alan
        kodundaki işletmeyi dışarıda bırakmak demek. */
  const cikar = (metin) => {
    const m = metin.match(/TR_ALAN_KODLARI = new Set\(\(([\s\S]*?)\)\.split\(' '\)\)/);
    assert.ok(m, 'TR_ALAN_KODLARI bulunamadı');
    return [...m[1].matchAll(/\d{3}/g)].map((x) => x[0]).sort();
  };
  const panel = cikar(panelKaynagi());
  const sunucu = cikar(oku('services/payments/telefon.js'));
  /* Ayrıştırma gerçekten çalıştı mı: liste bugün 86 kod taşıyor, eşik onun
     altında bir sağlık kontrolü (kod eklenmesi/çıkması testi kırmamalı,
     ama regex boşa düşerse iki taraf da boş dizi olur ve test sahte yeşil
     verirdi). */
  assert.ok(panel.length >= 80, `panel listesi beklenenden kısa (${panel.length}): ayrıştırma bozulmuş olabilir`);
  assert.deepEqual(
    sunucu, panel,
    'panel ve sunucu alan kodu listeleri ayrışmış: bir numara bir tarafta kabul edilip '
    + 'diğerinde reddedilir ve ödeme "Tekrar dene" döngüsüne girer',
  );
});

test('İKİZ 13b: abone kuralı iki tarafta AYNI hükmü veriyor', () => {
  /* Liste eşit olsa bile kuralın kendisi ayrışabilir (mobil ön eki, hane
     sayısı). Metin karşılaştırmak yerine ikisi de ÇALIŞTIRILIP aynı girdilere
     aynı cevabı veriyor mu diye bakılıyor. */
  const panelKod = panelKaynagi().replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
  const listeM = panelKod.match(/const TR_ALAN_KODLARI = new Set\(\([\s\S]*?\.split\(' '\)\);/);
  const fnM = panelKod.match(/function trAboneNumarasiMi\(s\) \{[\s\S]*?\n\}/);
  assert.ok(listeM && fnM, 'panel telefon kuralı ayrıştırılamadı');
  // eslint-disable-next-line no-new-func
  const panelKural = new Function(`${listeM[0]}\n${fnM[0]}\nreturn trAboneNumarasiMi;`)();

  const ornekler = ['5551112233', '2125551234', '8501234567', '3921234567',
    '1701234567', '2025550123', '7911123456', '123', '55511122334', ''];
  for (const o of ornekler) {
    assert.equal(
      sunucuAboneKurali(o), panelKural(o),
      `"${o}" için panel ve sunucu farklı hüküm veriyor`,
    );
  }
});

/* ═══════════════════════════════ İKİZ 14 ═══════════════════════════════
   ÖDEME ÖZETİNDEKİ ÖZELLİK LİSTESİ (panel sihirbazı ↔ /odeme sayfası)

   NE: Kart girilmeden hemen önce gösterilen "bu pakette ne var" listesi iki
       yerde ayrı ayrı yazılı; panel derlenmeden servis edildiği için ortak
       modül import edilemiyor.
   NEDEN TEHLİKELİ: burası SATIŞ VAADİ. Ayrışırsa müşteri iki farklı yoldan
       (sihirbaz vs. bağımsız ödeme sayfası) iki farklı söz duyar ve biri
       yanlıştır. 08-20'de zaten bir kez yanlıştı: liste sabitti ve SEO
       Danışmanlığı paketine sahip olmadığı iki şeyi vaat ediyordu.
   NASIL: metin karşılaştırılmıyor; İKİ fonksiyon da kaynaktan çıkarılıp
       GERÇEK katalog limitleriyle çalıştırılıyor ve çıktılar karşılaştırılıyor. */

function ozellikFn(kaynak, ad) {
  const m = kaynak.match(/function paketOzellikleri\(lim\) \{[\s\S]*?\n\}/);
  assert.ok(m, `${ad}: paketOzellikleri bulunamadı`);
  // eslint-disable-next-line no-new-func
  return new Function(`${m[0]}\nreturn paketOzellikleri;`)();
}

test('İKİZ 14: ödeme özeti özellik listesi iki tarafta AYNI çıktıyı veriyor', async () => {
  const { getPaketLimitleri, BILLING_PACKAGES, ONE_TIME_PACKAGES } = await import('../config/plans.js');
  const panelFn = ozellikFn(panelKaynagi().replace(/\/\*[\s\S]*?\*\//g, ''), 'panel');
  const odemeFn = ozellikFn(oku('public/odeme.js').replace(/\/\*[\s\S]*?\*\//g, ''), '/odeme');

  const paketler = [...Object.values(BILLING_PACKAGES), ...Object.values(ONE_TIME_PACKAGES)];
  assert.ok(paketler.length >= 3, 'katalog boş okundu, test hiçbir şey ölçmüyor');
  for (const pkg of paketler) {
    const lim = getPaketLimitleri(pkg.plan, pkg.id);
    assert.deepEqual(panelFn(lim), odemeFn(lim), `${pkg.id}: iki ekran farklı vaat veriyor`);
  }
  assert.deepEqual(panelFn(null), odemeFn(null), 'limit yokken davranış ayrışıyor');
});

test('⚠️⚠️ İKİZ 14b: özet, paketin SAHİP OLMADIĞI hiçbir şeyi vaat etmiyor', async () => {
  /* 08-20 bulgusu: `yapay-zeka-danismanlik` için özet "haftalık otomatik tarama, 6 AI
     motoru" ve "Öncesi ve sonrası ölçümü" diyordu; oysa o pakette
     `otomatikAiTaramasi:false`, `boostRuns:0`, `injector:false`.
     ⚠️ İddia METNE değil, metin ile LİMİT arasındaki bağa bakıyor: cümleyi
        değiştirmek serbest, limitle çelişmesi değil. */
  const { getPaketLimitleri, BILLING_PACKAGES, ONE_TIME_PACKAGES } = await import('../config/plans.js');
  const fn = ozellikFn(panelKaynagi().replace(/\/\*[\s\S]*?\*\//g, ''), 'panel');

  for (const pkg of [...Object.values(BILLING_PACKAGES), ...Object.values(ONE_TIME_PACKAGES)]) {
    const lim = getPaketLimitleri(pkg.plan, pkg.id);
    const metin = fn(lim).join(' · ').toLocaleLowerCase('tr');

    if (!lim.otomatikAiTaramasi) {
      assert.ok(!/otomatik ai taraması/.test(metin),
        `${pkg.id}: otomatikAiTaramasi=false ama özet otomatik AI taraması vaat ediyor → "${metin}"`);
    }
    if (!lim.injector || !Number(lim.boostRuns)) {
      assert.ok(!/öncesi ve sonrası/.test(metin),
        `${pkg.id}: injector=${lim.injector} boostRuns=${lim.boostRuns} ama özet öncesi/sonrası ölçümü vaat ediyor → "${metin}"`);
    }
    if (!lim.injector) {
      assert.ok(!/yayınlanır/.test(metin),
        `${pkg.id}: injector=false ama özet yayın vaat ediyor → "${metin}"`);
    }
    /* ⚠️ MOTOR SAYISI ARTIK VAAT EDİLMİYOR: kaçının etkin olduğu anahtarlara
       bağlı (`services/citation/engines/index.js` sekiz motor tanımlıyor) ve
       ödeme ekranında doğrulanamayan bir sayı satmak olurdu. */
    assert.ok(!/\d+\s*(ai\s*)?motor/.test(metin),
      `${pkg.id}: özet sabit motor sayısı iddia ediyor → "${metin}"`);
  }
});

/* ═══════════════════════════════ İKİZ 15 ═══════════════════════════════
   `config/env.js` şeması ↔ `.env.production.example`.

   NE: Uygulamanın okuduğu HER ortam değişkeni, üretim örneğinde anılmalı.
   NEDEN: İKİZ 9 yalnız compose'un `${VAR}` ile enterpole ettiklerini kolluyor;
       `env_file` ile geçen anahtarlar o taramaya HİÇ girmiyor. 08-20'de
       ölçülen sonuç: şemadaki 112 anahtarın 35'i iki örnek dosyanın
       hiçbirinde yoktu, yani varlıkları ancak kaynağı okuyarak öğrenilebiliyordu.
       Aralarında sessiz ama pahalı olanlar vardı: altı iyzico plan referansı
       (yoksa ödeme yüzeyi kapalı geliyor ve ekranda yalnız "Online abonelik şu
       anda kapalı" yazıyor), `CONTACT_INBOX` (iletişim formunun düştüğü kutu),
       `JUNK_ACCOUNT_CLEANUP` (hesap SİLİYOR) ve tüm veri saklama süreleri.
   ⚠️ Yorum satırı yeterli (`# VAR=`): opsiyonel anahtarlar bilerek yorumda
      duruyor, önemli olan operatörün varlığından HABERDAR olması. */

test('İKİZ 15: `config/env.js` şemasındaki her anahtar üretim örneğinde anılıyor', () => {
  const src = oku('config/env.js');
  /* ⚠️ Yalnız ŞEMA bloğu taranıyor: dosyanın geri kalanında yardımcılar ve
     örnek/uyarı metinleri var, onları anahtar sanmak sahte eksik üretirdi. */
  const govde = src.slice(src.indexOf('const SCHEMA'), src.lastIndexOf('return Object.freeze'));
  const anahtarlar = [...new Set([...govde.matchAll(/^ {2}([A-Z][A-Z0-9_]*): \{/gm)].map((m) => m[1]))];
  assert.ok(anahtarlar.length > 50, `şema ayrıştırılamadı, yalnız ${anahtarlar.length} anahtar bulundu`);

  const ornek = oku('.env.production.example');
  const eksik = anahtarlar.filter((v) => !new RegExp(`^#? ?${v}=`, 'm').test(ornek));
  assert.deepEqual(
    eksik, [],
    'uygulama bu değişkenleri okuyor ama `.env.production.example` hiç anmıyor. '
    + 'Operatör varlıklarını bilemez; arıza sessiz olur:\n' + eksik.map((v) => `  ${v}`).join('\n'),
  );
});

test('⚠️ örnek env dosyalarında yapışık satır yok (değer yorumla birleşmiş)', () => {
  /* 08-20'de ölçüldü: `.env.example`te `BILLING_RESULT_URL=# Her paket için…`
     yazıyordu. Satır sonu unutulmuş, açıklama değerin içine girmişti; kopyalayan
     operatör anahtarı bozuk alır ve dotenv sessizce boş okur. */
  for (const dosya of ['.env.example', '.env.production.example']) {
    const satirlar = oku(dosya).split('\n');
    satirlar.forEach((satir, i) => {
      if (satir.startsWith('#')) return;
      const m = satir.match(/^([A-Z][A-Z0-9_]*)=(.*)$/);
      if (!m) return;
      assert.ok(!/^#/.test(m[2].trim()),
        `${dosya}:${i + 1} değerin yerine yorum yapışmış → ${satir}`);
    });
  }
});
