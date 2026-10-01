/**
 * `/demo` — gerçek panelin kurgu veriyle çalışan sürümü.
 *
 * Kullanıcı isteği (2026-10-01): "yazılımın detaylı incelenecek tarzda bir
 * demo, tüm kısımlar".
 *
 * ⚠️⚠️ BU DOSYANIN VAR OLMA SEBEBİ: demonun kırılma biçimlerinin HEPSİ
 *    sessiz. Kayıt eksikse ekran boş çizilir ve hiçbir yerde hata görünmez;
 *    `api()` dışında bir `fetch` eklenirse istek GERÇEK sunucuya gider ve
 *    ziyaretçi 401 alır; rota ikizlerinden biri unutulursa adres 404 verir.
 *    Hiçbiri derlemeyi durdurmaz.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const oku = (p) => readFileSync(path.join(root, p), 'utf8');
const demo = oku('panel/08h-demo.js');
const cekirdek = oku('panel/00-cekirdek.js');

/* ——— KESME NOKTASI ——— */

test('⚠️⚠️ `api()` demo kipinde AĞA ÇIKMIYOR', () => {
  /* Kesme `fetch` çağrısından ÖNCE olmak zorunda; sonra olursa istek gider
     ve demo bir yetki yüzeyi açar. */
  const i = cekirdek.indexOf('async function api(path');
  assert.ok(i > 0, 'api() bulunamadı.');
  const govde = cekirdek.slice(i, cekirdek.indexOf('\n}\n', i));
  const kesme = govde.indexOf('demoYanit(');
  const istek = govde.indexOf('await fetch(');
  assert.ok(kesme > 0, 'api() demo kipini hiç kesmiyor.');
  assert.ok(istek < 0 || kesme < istek,
    'demo kesmesi fetch çağrısından SONRA: demo kipinde istek gerçek sunucuya gider.');
});

test('⚠️⚠️ panelin HER ham `fetch`i demo kipinde kapalı', () => {
  /* Demo yalnız `api()`yi kesiyor. `api()` dışında kalan her `fetch` demo
     kipinde GERÇEK sunucuya gider ve ziyaretçi 401 alır.
     ⚠️ BU TEST İKİ AÇIK BULDU (2026-10-01): `downloadProtectedFile` ve
        `exportTenantCsv`. İkisi de dosya indiriyor, ikisi de ham `fetch`
        kullanıyor ve demo katmanı ikisini de görmüyordu.
     ⚠️ `04-injector.js` HARİÇ: oradaki beş `fetch` müşterinin dağıtacağı
        Cloudflare Worker KAYNAK METNİNİN içinde (`cloudflareWorkerTemplate`
        şablon dizesi), tarayıcıda hiç çalışmıyorlar. */
  const parcalar = ['00-cekirdek', '01-sihirbaz', '02-hesap', '03-kilavuz',
    '05-genel-bakis', '06-veri', '07-admin', '08-studio', '08b-komuta', '08c-strateji',
    '08d-uretken', '08e-dagitim', '08g-sohbet', '08h-demo', '09-yonlendirme'];
  const korumasiz = [];
  for (const ad of parcalar) {
    const ham = oku(`panel/${ad}.js`)
      .replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
    const satirlar = ham.split('\n');
    satirlar.forEach((satir, i) => {
      if (!/(?<![a-zA-Z.])fetch\s*\(/.test(satir)) return;
      /* `api()`nin kendi `fetch`i zaten kesmenin ARKASINDA; onu sayma. */
      if (ad === '00-cekirdek' && /path, \{ method, headers, credentials/.test(satir)) return;
      /* Oturum yenileme: demoda oturum yok, hiç çağrılmıyor. */
      if (/\/api\/auth\/refresh/.test(satir)) return;
      /* Önceki 12 satırda demo kapısı var mı? */
      const once = satirlar.slice(Math.max(0, i - 12), i).join('\n');
      if (!/demoKipi/.test(once)) korumasiz.push(`${ad}:${i + 1}`);
    });
  }
  assert.deepEqual(korumasiz, [],
    `Bu ham fetch çağrıları demo kipinde KESİLMİYOR ve gerçek sunucuya gider: ${korumasiz.join(', ')}`);
});

/* ——— ROTA İKİZLERİ ——— */

test('⚠️⚠️ `/demo` rotası İKİ listede birden tanımlı', () => {
  /* Yalnız biri eklenirse istek öteki kapıya düşer ve ziyaretçi 404 görür.
     Aynı tuzak `/kurulum` ve `/studio` için de notlanmış. */
  assert.match(oku('server.js'), /^\s*'\/demo',$/m,
    "server.js appShell listesinde '/demo' yok: adres Next'e düşer ve 404 verir.");
  assert.match(oku('landing/next.config.ts'), /^\s*"\/demo",$/m,
    "next.config.ts EXPRESS_YOLLARI içinde '/demo' yok: adres Next'in 404'üne düşer.");
});

test('demo parçası üç listede birden kayıtlı', () => {
  /* `panel/` klasörü, server.js PANEL_PARCALARI ve scripts/build-js.mjs
     birebir eşleşmek zorunda (`panel-parca-butunlugu.test.js`). */
  assert.match(oku('server.js'), /'08h-demo\.js',/, 'server.js parça listesinde yok.');
  assert.match(oku('scripts/build-js.mjs'), /'panel\/08h-demo\.js',/, 'build-js.mjs listesinde yok.');
});

/* ——— KAYIT KAPSAMI ——— */

/** Demo kayıtlarındaki yol desenleri. */
function kayitliYollar() {
  const bas = demo.indexOf('const DEMO_KAYITLAR = [');
  assert.ok(bas > 0, 'DEMO_KAYITLAR bulunamadı.');
  return [...demo.slice(bas).matchAll(/yol:\s*'([^']+)'/g)].map((m) => m[1]);
}

test('⚠️⚠️ panelin çağırdığı HER uç için kayıt var', () => {
  /* Kayıt eksikse `demoYanit` boş gövde döndürüyor, ekran boş çiziliyor ve
     HİÇBİR hata görünmüyor. Bu test o sessizliği kapatıyor.
     ⚠️ Ölçüm yöntemi: panelin `api(...)` çağrılarındaki sabit yolları
        çıkarıp desenlerle eşliyoruz. Şablon dizesindeki değişken segment
        (`${tid}`) `:id` sayılıyor. */
  const parcalar = ['00-cekirdek', '01-sihirbaz', '02-hesap', '05-genel-bakis', '06-veri',
    '08-studio', '08c-strateji', '08d-uretken', '08e-dagitim', '08g-sohbet', '09-yonlendirme'];
  const desenler = kayitliYollar();
  const uyar = (yol) => desenler.some((d) => {
    const a = d.split('/').filter(Boolean);
    const b = yol.split('/').filter(Boolean);
    return a.length === b.length && a.every((p, i) => p === ':id' || p === b[i]);
  });

  /* ⚠️ YALNIZ GET: yazma uçları `demoYanit` içinde tek yerden sahte başarı
     dönüyor, kayıt gerektirmiyor. */
  const eksik = new Set();
  for (const ad of parcalar) {
    const s = oku(`panel/${ad}.js`);
    for (const m of s.matchAll(/api\(\s*`([^`]+)`\s*\)/g)) {
      const yol = m[1].replace(/\$\{[^}]*\}/g, ':id').split('?')[0].replace(/\/+$/, '');
      if (yol.startsWith('/api/') && !yol.includes(':id/:id') && !uyar(yol)) eksik.add(yol);
    }
  }
  assert.deepEqual([...eksik], [],
    `Demo kaydı olmayan uçlar: ${[...eksik].join(', ')}. Panel bunları çağırıyor; ` +
    'kayıt yokken ekran sessizce boş kalır.');
});

/* ——— DIŞARI DOKUNAN EYLEMLER ——— */

test('⚠️⚠️ siteye yayınlama ve ödeme demoda KAPALI', () => {
  /* Ölçüt "riskli görünüyor" değil, "panelin dışına çıkıyor": biri
     müşterinin sitesini değiştirir, öteki ödeme sağlayıcısını açar. */
  const bas = demo.indexOf('const DEMO_KAPALI_YOLLAR = [');
  assert.ok(bas > 0, 'DEMO_KAPALI_YOLLAR bulunamadı.');
  const blok = demo.slice(bas, demo.indexOf('];', bas));
  for (const yol of ['/api/v1/edge/publish', '/api/v1/billing/checkout']) {
    assert.ok(blok.includes(yol), `${yol} demoda açık kalmış.`);
  }
});

test('yönetim ekranı demoda YOK', () => {
  /* Operatör arka ofisi (kullanıcı listesi, DLQ, banlı IP): müşterinin
     satın aldığı şey değil ve kendi işleyişimizi anlatıyor. */
  const desenler = kayitliYollar();
  assert.ok(!desenler.some((d) => d.startsWith('/api/admin')),
    'demo kayıtlarında admin ucu var: yönetim ekranı demoya girmemeli.');
});

/* ——— ŞERİT ——— */

test('⚠️⚠️ demo şeridi kaldırılmamış', () => {
  /* Ziyaretçi bunu gerçek bir hesap sanarsa rakamları kendi markasının
     ölçümü zanneder; bu, ürünün "uydurma sonuç üretmiyoruz" iddiasını
     doğrudan çürütür. */
  assert.match(demo, /id = 'demoSerit'/, 'demo şeridi kaldırılmış.');
  assert.match(demo, /Değişiklikler kaydedilmez/, 'şerit verinin kurgu olduğunu söylemiyor.');
  assert.match(demo, /href="\/register"/, 'şeritte çıkış yolu (ücretsiz başla) yok.');
});

test('demo verisi GERÇEK müşteri adı taşımıyor', () => {
  /* Depoda yayımlanmış tek vaka gerçek bir müşteriye ait; demoya onu
     koymak o müşterinin ölçümlerini herkese açmak olurdu.
     ⚠️ Arama HAM METİNDE, yorumlar dâhil: demo dosyasında gerçek müşterinin
        adı hiç geçmemeli, açıklama cümlesinde bile. İlk turda yorumda
        geçiyordu ve bu test onu yakaladı; cümle adı anmadan yeniden yazıldı. */
  const gercekVaka = oku('landing/src/app/basari-hikayeleri/vakalar.ts');
  const ad = (gercekVaka.match(/musteriKisa:\s*"([^"]+)"/) || [])[1];
  assert.ok(ad, 'vakalar.ts içinde musteriKisa bulunamadı, bu nöbetçi güncellenmeli.');
  const ilkKelime = ad.split(' ')[0];
  assert.ok(!demo.includes(ilkKelime),
    `demo dosyasında gerçek müşteri adı geçiyor: ${ilkKelime}`);
});

/* ——— LANDING BAĞLANTISI ——— */

test('landing demoya bağlanıyor', () => {
  assert.match(oku('landing/src/components/landing/MaketNav.tsx'), /href="\/demo"/,
    'üst menüde demo bağlantısı yok.');
  assert.match(oku('landing/src/components/landing/YeniLanding.tsx'), /href="\/demo"/,
    'ana sayfada demo bağlantısı yok.');
});
