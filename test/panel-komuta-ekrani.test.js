/**
 * KOMUTA MERKEZİ EKRANI nöbetçileri.
 *
 * ⚠️⚠️ ASIL İDDİA GÖRSEL DEĞİL, DÜRÜSTLÜK. Bu ekranda üç ayrı "bilinmiyor"
 *    hâli var ve üçünü tek rozete indirmek ürünün kendi iddiasını çürütürdü:
 *      · ücreti HESAPLANAMAYAN çağrı   ("0 harcandı" DEĞİL)
 *      · EKSİK tamamlanan koşum        (yeşil "tamamlandı" DEĞİL)
 *      · veri GELMEYEN ekran           ("hiç iş yok" DEĞİL)
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const KOK = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const KAYNAK = readFileSync(path.join(KOK, 'panel/08b-komuta.js'), 'utf8');

/** Parçayı kendi kapsamında çalıştırıp yardımcıları alır. */
function parcayiCalistir() {
  const kapsam = {
    document: { getElementById: () => null, querySelector: () => null },
    window: {},
    esc: (s) => String(s),
    api: async () => ({}),
    toast: () => {},
    /* Dört ekranın ortak gezinme şeridi (panel/00-cekirdek.js). Bu test tek
       parçayı yalıtılmış kapsamda koşturuyor, o yüzden sahteleniyor; şeridin
       kendi nöbetçisi test/otonom-serit.test.js içinde. */
    otonomSeridi: () => '<nav class="oto-serit"></nav>',
    console,
  };
  vm.createContext(kapsam);
  vm.runInContext(KAYNAK, kapsam);
  return kapsam;
}

const yorumsuz = (s) => s
  .replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '))
  .replace(/(^|[^:])\/\/[^\n]*/g, (m, o) => o + ' '.repeat(m.length - o.length));

/* ───────────────── para dürüstlüğü ───────────────── */

test('⚠️⚠️ ÖLÇÜLEMEYEN maliyet "0" DEĞİL, null dönüyor', () => {
  const { komutaPara } = parcayiCalistir();
  assert.equal(komutaPara(null), null, 'null 0,00 $ gösterilirse "bedavaya çalıştı" yalanı olur');
  assert.equal(komutaPara(undefined), null);
});

test('mikro-dolar okunur paraya çevriliyor', () => {
  const { komutaPara } = parcayiCalistir();
  assert.equal(komutaPara(0), '0,00 $');
  assert.equal(komutaPara(1_500_000), '1,50 $');
  assert.equal(komutaPara(2_340_000), '2,34 $');
});

test('⚠️ çok küçük tutar "0,00 $" diye YUVARLANMIYOR', () => {
  const { komutaPara } = parcayiCalistir();
  /* 300 mikro-dolar = 0,0003 $. "0,00 $" yazmak "bedava" diye okunur;
     harcama var ve gösterilmeli. */
  assert.equal(komutaPara(300), '0,01 $ altı');
});

/* ───────────────── durum dürüstlüğü ───────────────── */

test('⚠️⚠️ EKSİK tamamlanan koşum YEŞİL gösterilmiyor', () => {
  const { komutaDurumRozeti } = parcayiCalistir();
  const tamam = komutaDurumRozeti({ durum: 'COMPLETED' });
  const eksik = komutaDurumRozeti({ durum: 'DEGRADED' });
  assert.match(tamam, /var\(--pos\)/, 'tamamlanan yeşil değil');
  assert.match(eksik, /var\(--warn\)/, 'eksik tamamlanan yeşil gösterilirse tavan anlamsızlaşır');
  assert.notEqual(tamam, eksik);
});

test('başarısız koşum olumsuz renkte, çalışan nötr', () => {
  const { komutaDurumRozeti } = parcayiCalistir();
  assert.match(komutaDurumRozeti({ durum: 'FAILED' }), /var\(--neg\)/);
  assert.match(komutaDurumRozeti({ durum: 'RUNNING' }), /muted/);
  assert.match(komutaDurumRozeti({ durum: 'PENDING' }), /muted/);
});

/* ───────────────── ekran iskeleti ───────────────── */

test('⚠️ YÜKLENİYOR ile BOŞ ayrı: ilk çizimde "iş yok" yazmıyor', () => {
  const { komutaScreenHtml } = parcayiCalistir();
  const html = komutaScreenHtml();
  assert.match(html, /Yükleniyor/, 'ilk hâl yükleniyor demiyor');
  assert.ok(
    !/iş yok|çalışma yok/.test(html),
    'veri gelmeden "yok" yazmak, gelmeyen veriyi yok diye okutur'
  );
});

test('ekranın dört bölümü de var', () => {
  const { komutaScreenHtml } = parcayiCalistir();
  const html = komutaScreenHtml();
  for (const id of ['komutaOnayGovde', 'komutaMaliyetGovde', 'komutaKosumGovde', 'komutaAjanGovde']) {
    assert.ok(html.includes(id), `bölüm eksik: ${id}`);
  }
  assert.match(html, /data-screen="komuta"/);
});

/* ───────────────── dil ve güvenlik ───────────────── */

test('⚠️ görünür metinde yasak jargon yok', () => {
  const kod = yorumsuz(KAYNAK);
  for (const re of [/\binjector\b/i, /\bboost\b/i, /\bdeploy\b/i, /\bworkspace\b/i, /\btenant\b/i, /atıf/i]) {
    assert.ok(!re.test(kod), `görünür metne jargon sızmış: ${re}`);
  }
});

test('⚠️⚠️ kullanıcı verisi HTML\'e kaçışsız yazılmıyor', () => {
  const kod = yorumsuz(KAYNAK);
  /* Sunucudan gelen her alan (özet, gerekçe, ajan adı, hata kodu) `esc()`den
     geçmeli; onay özetini kullanıcı ya da ajan yazıyor. */
  for (const alan of ['o.ozet', 'o.gerekce', 'o.riskNotu', 'k.ajanAdi', 'k.hataKodu', 'a.amac']) {
    const re = new RegExp('esc\\(\\s*' + alan.replace('.', '\\.'));
    assert.ok(re.test(kod), `kaçışsız yazılan alan: ${alan}`);
  }
});

test('⚠️ engelleyici tarayıcı kutusu kullanılmıyor', () => {
  const kod = yorumsuz(KAYNAK);
  assert.ok(!/window\.(prompt|alert|confirm)\s*\(/.test(kod),
    'engelleyici kutu sayfayı kilitler ve kötü bir deneyimdir');
});

test('⚠️⚠️ tıklama DELEGASYONLA bağlanıyor, kart başına DEĞİL', () => {
  const kod = yorumsuz(KAYNAK);
  /* Liste her yenilemede yeniden çiziliyor; kart başına dinleyici her çizimde
     birikip aynı isteği birden fazla gönderirdi (onay TEK KULLANIMLIK). */
  assert.match(kod, /kap\.addEventListener\('click'/, 'delegasyon yok');
  assert.match(kod, /__komutaBagli/, 'ikinci kez bağlanmayı engelleyen bayrak yok');
});

test('⚠️ karar düğmesi anında kilitleniyor (çift tıklama)', () => {
  const kod = yorumsuz(KAYNAK);
  assert.match(kod, /b\.disabled = true/, 'çift tıklama ikinci isteği gönderir');
});

/* ───────────────── panel sözleşmesi ───────────────── */

test('⚠️⚠️ ekran ÜÇ listede birden kayıtlı (parça sessizce düşmesin)', () => {
  const server = readFileSync(path.join(KOK, 'server.js'), 'utf8');
  const build = readFileSync(path.join(KOK, 'scripts/build-js.mjs'), 'utf8');
  assert.ok(server.includes("'08b-komuta.js'"), 'server.js parça listesinde yok: panel sessizce eksik çalışır');
  assert.ok(build.includes("'panel/08b-komuta.js'"), 'derleme listesinde yok: yorumlar canlıda okunabilir kalır');
});

test('ekranın kendi kılavuzu var (09-01 kuralı)', () => {
  const kilavuz = readFileSync(path.join(KOK, 'panel/03-kilavuz.js'), 'utf8');
  assert.match(kilavuz, /^\s{2}komuta:\s*\{/m, 'komuta ekranının kılavuz kaydı yok');
});

test('⚠️ FREE kademesinde ekran gizli (o pakette otomatik iş hiç çalışmıyor)', () => {
  const genel = readFileSync(path.join(KOK, 'panel/05-genel-bakis.js'), 'utf8');
  const blok = genel.slice(genel.indexOf('PAKET_GIZLI_EKRANLAR'));
  const free = blok.slice(blok.indexOf('FREE:'), blok.indexOf('\n', blok.indexOf('FREE:')));
  assert.ok(free.includes("'komuta'"), 'FREE listesinde komuta yok: boş ekran gösterilir');
});

/* ───────────────── çağrı zinciri (canlıda yakalanan kusur) ───────────────── */

test('⚠️⚠️ EKRAN AÇILINCA VERİ YÜKLENİYOR (yoksa sonsuza kadar "Yükleniyor…")', () => {
  /* ⚠️ BU BİR GERİLEME TESTİ ve kusur CANLIYA ÇIKMIŞ paketten yakalandı.
     `komutaYukle` tanımlıydı ve onay/ret sonrası çağrılıyordu, ama ekran
     AÇILDIĞINDA çağıran hiçbir şey yoktu: kullanıcı ekranı açar, dört kart da
     "Yükleniyor…" der ve orada kalırdı. Bundle'da kodun BULUNMASI onun
     ÇAĞRILDIĞI anlamına gelmiyor; iki ayrı soru. */
  /* ⚠️ PENCERE SABİT DEĞİL, FONKSİYONUN SONUNA KADAR (2026-09-07). Önce
     `bas + 6000` karakterlik sabit bir dilim alınıyordu; `ovSwitch`e on satır
     eklenince çağrı pencerenin 60 karakter dışına düştü ve test ÜRÜN DOĞRUYKEN
     kırmızı verdi (ölçüldü: uzaklık 6060). Sabit pencere sessizce hem yanlış
     kırmızı hem yanlış yeşil üretebilir; sınır artık bir sonraki üst düzey
     fonksiyonda. */
  const genel = readFileSync(path.join(KOK, 'panel/05-genel-bakis.js'), 'utf8');
  const bas = genel.indexOf('function ovSwitch');
  assert.ok(bas > 0, 'ovSwitch bulunamadı, desen eskimiş');
  /* ⚠️⚠️ SINIR YİNE BOZUKTU (2026-09-07, ölçüldü). `ovSwitch`, bu dosyadaki SON
     iki boşluk girintili fonksiyon; `indexOf('\n  function ', bas+20)` bu
     yüzden HER ZAMAN -1 dönüyor ve yedek yol devreye giriyordu, yani sınır
     hiçbir zaman "bir sonraki fonksiyon" değil, sabit bir pencereydi.
     `govde.length` de her zaman tam 12000 çıkıyor, dolayısıyla `> 3000`
     bekçisi bu düşüşü ASLA göremiyordu. Gövde bugün 12.728 karakter, yani
     pencere fonksiyonun sonunu zaten kesiyordu.
     Sınır artık fonksiyonun KENDİ kapanış parantezi ve bulunamazsa test
     açıkça kırmızıya dönüyor (sessiz yedek yol yok). */
  const kapanis = genel.indexOf('\n  }\n', bas);
  assert.ok(kapanis > bas, 'ovSwitch gövdesinin kapanışı bulunamadı: girinti düzeni değişmiş');
  const govde = genel.slice(bas, kapanis);
  assert.ok(govde.length > 3000, 'ovSwitch gövdesi beklenenden kısa: dilim sınırı bozuk');
  assert.ok(govde.length < 40_000, `ovSwitch gövdesi beklenenden uzun (${govde.length}): sınır kaymış`);
  assert.match(
    govde,
    /key === 'komuta'[\s\S]{0,160}komutaYukle\(/,
    'ekran açılışında komutaYukle çağrılmıyor: ekran boş kalır'
  );
});

test('⚠️ yükleme kancası Studio/SEO ile AYNI yerde (panel açılışında değil)', () => {
  /* Panel açılışında çekmek, ekranı hiç kullanmayan müşteride her oturumda
     gereksiz istek demek; depo bu kararı Studio ve SEO için zaten vermiş. */
  const genel = readFileSync(path.join(KOK, 'panel/05-genel-bakis.js'), 'utf8');
  const wire = genel.slice(genel.indexOf('function wireOverview'), genel.indexOf('function ovSwitch'));
  assert.ok(
    !/komutaYukle\(/.test(wire),
    'veri panel açılışında çekiliyor: o ekranı kullanmayan müşteri boşuna istek yiyor'
  );
});
