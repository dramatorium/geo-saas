/**
 * PANEL PARÇALARI: KLASÖR, SUNUCU LİSTESİ VE DERLEME LİSTESİ AYNI OLMALI.
 *
 * 08-16 kullanıcı isteği: "app.js dosyasını daha sağlıklı olması için birkaç
 * şeye bölelim". 13.719 satırlık `public/app.js` dokuz parçaya bölündü
 * (`panel/00-…` … `panel/08-…`) ve sunucu açılışta SIRAYLA birleştirip tek
 * adresten veriyor: `/app.js`.
 *
 * ⚠️⚠️ BÖLME YENİ BİR SESSİZ KIRILMA SINIFI AÇTI ve bu dosya tam olarak onu
 *    kolluyor: parça klasörde var ama `server.js` listesinde YOKSA, o parçanın
 *    fonksiyonları tarayıcıya hiç gitmez. Belirti "panel açılıyor ama şu ekran
 *    boş" olur; hiçbir test, hiçbir lint bunu görmez çünkü kaynak dosya
 *    yerinde durur. Tersi de aynı: listede olup klasörde olmayan parça sunucuyu
 *    açılışta düşürür.
 *
 * ⚠️ Yorum temizliği (`scripts/build-js.mjs`) da parça parça çalışıyor; oradaki
 *    liste eksik kalırsa o parçanın iç muhakemesi canlıda okunabilir kalır.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import vm from 'node:vm';
import { panelKaynagi, panelParcalari } from './helpers/panelKaynak.js';

const KOK = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const oku = (p) => readFileSync(path.join(KOK, p), 'utf8');

/** `server.js` içindeki elle yazılmış sıra. */
function sunucuListesi() {
  const s = oku('server.js');
  const blok = s.slice(s.indexOf('const PANEL_PARCALARI = ['), s.indexOf('];', s.indexOf('const PANEL_PARCALARI = [')));
  return [...blok.matchAll(/'([^']+\.js)'/g)].map((m) => m[1]);
}

test('sunucu listesi ile panel/ klasörü BİREBİR aynı', () => {
  const klasor = panelParcalari();
  const sunucu = sunucuListesi();
  assert.deepEqual(sunucu, klasor,
    `server.js PANEL_PARCALARI ile panel/ klasörü ayrışmış.\n  klasör: ${klasor.join(', ')}\n  sunucu: ${sunucu.join(', ')}`);
  assert.ok(klasor.length >= 2, 'panel bölünmemiş görünüyor.');
});

test('sıra dosya adındaki numarayla aynı (açılış bloğu en sonda)', () => {
  /* Parçalar tek küresel kapsamı paylaşıyor ve son parçadaki `route()` çağrısı
     her şeyin tanımlı olmasına güveniyor. Sıra bozulursa panel açılışta
     ReferenceError verir. */
  const sunucu = sunucuListesi();
  assert.deepEqual(sunucu, [...sunucu].sort(), 'liste numara sırasında değil.');
  const son = sunucu[sunucu.length - 1];
  const kaynak = readFileSync(path.join(KOK, 'panel', son), 'utf8');
  /* ⚠️⚠️ ARANAN ŞEY ÇAĞRININ TAM METNİ DEĞİL, DEĞİŞMEZİN KENDİSİ (08-19).
     Eski hâli `/\nroute\(\);\s*$/` idi, yani "dosya tam olarak `route();` ile
     bitmeli". Google dönüşü eklenince açılış `googleDonusunuIsle().then(route)`
     oldu; değişmez korunuyor (route hâlâ EN SON ve her şey tanımlandıktan
     sonra koşuyor) ama nöbetçi kırmızı verdi. Metin arayan nöbetçi, kodu değil
     kendi desenini kolluyor; bu deponun defalarca yaşadığı sınıf.
     Yeni kural: son ANLAMLI satır `route`u çağırıyor olmalı. Çağrının doğrudan
     mı yoksa bir söz zincirinin sonunda mı olduğu serbest. */
  const anlamliSatirlar = kaynak.split('\n')
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith('//') && !l.startsWith('*') && !l.startsWith('/*'));
  const sonSatir = anlamliSatirlar[anlamliSatirlar.length - 1] || '';
  assert.match(
    sonSatir, /\broute\b/,
    `açılış bloğu son parçada (${son}) değil; son anlamlı satır: ${sonSatir}`,
  );
});

test('yorum temizliği her parçayı kapsıyor', () => {
  const betik = oku('scripts/build-js.mjs');
  for (const p of panelParcalari()) {
    assert.ok(betik.includes(`'panel/${p}'`),
      `build-js.mjs '${p}' parçasını atlıyor: o parçanın yorumları canlıda okunabilir kalır.`);
  }
  assert.ok(!betik.includes("'public/app.js'"),
    'build-js.mjs artık var olmayan public/app.js dosyasını hedefliyor.');
});

test('birleşim ayrışıyor ve tek parça hâlindeki dosya kalmadı', () => {
  /* ⚠️ Parçalar tek tek geçerli olup birleşimde bozulabilir (bir parça yarım
     bir ifadeyle bittiyse). Tarayıcıya giden metnin aynısı sınanıyor. */
  assert.doesNotThrow(() => new vm.Script(panelKaynagi(), { filename: 'app.js' }));
  assert.throws(() => readFileSync(path.join(KOK, 'public', 'app.js')),
    'public/app.js hâlâ duruyor: iki kaynak birden olursa hangisinin servis edildiği belirsizleşir.');
});

test('sunucu /app.js adresini birleşimden veriyor (statik dosyadan değil)', () => {
  const s = oku('server.js');
  assert.match(s, /app\.get\('\/app\.js',/, "server.js '/app.js' adresini açmıyor: statik katman 404 verir.");
  /* ⚠️ `express.static` metni yorumlarda da geçiyor; karşılaştırma GERÇEK
     çağrıyla yapılmalı, yoksa nöbetçi yanlış sebeple kırmızı verir. */
  assert.ok(s.indexOf("app.get('/app.js',") < s.indexOf('app.use(express.static('),
    "'/app.js' rotası express.static'ten SONRA tanımlı; statik katman önce 404 verir.");
  assert.match(s, /__assetVer\.set\('app\.js'/,
    'app.js damgası birleşimden hesaplanmıyor: `?v=` sabit kalır ve tarayıcı eski panelde takılır.');
});
