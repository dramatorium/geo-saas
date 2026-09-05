/**
 * PANEL: yeni ekranların GERÇEKTEN ULAŞILABİLİR olduğunu kilitleyen nöbetçiler.
 *
 * ⚠️⚠️ ASIL İDDİA: BACKEND UCU YAZMAK YETMEZ. Bu oturumda Faz 4/5/6/7 ve skill
 *    kütüphanesinde dokuz uç grubu yazıldı ve HİÇBİRİNİN panelde çağrısı yoktu;
 *    yani kullanıcı onlara ulaşamıyordu. Bu depoda "kod pakette var ama
 *    çağrılmıyor" sınıfı ÜÇ KEZ yakalandı. Bu dosya o sınıfı panel tarafında
 *    kilitliyor.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const KOK = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PANEL = path.join(KOK, 'panel');

function panelKaynagi() {
  return readdirSync(PANEL).filter((f) => f.endsWith('.js'))
    .map((f) => readFileSync(path.join(PANEL, f), 'utf8')).join('\n');
}

/* Yazılan ama panelde çağrısı olması gereken uçlar. */
const ULASILABILIR_OLMALI = Object.freeze([
  ['/api/v1/agents/cuzdan', 'harcama sınırı'],
  ['/api/v1/agents/performans', 'otomasyon performansı'],
  ['/api/v1/skills', 'yetenek kataloğu'],
  ['studio/{t}/takvim', 'içerik takvimi'],
  ['social/{t}', 'gönderi taslakları'],
  ['campaigns/{t}/ugc', 'kısa video'],
  ['campaigns/{t}/influencer', 'iş birlikleri'],
  ['studio/{t}/entegrasyonlar', 'bağlantı kataloğu'],
]);

test('⚠️⚠️ YAZILAN HER UÇ PANELDEN ÇAĞRILIYOR (backend yetmez)', () => {
  const kaynak = panelKaynagi();
  const ulasilamayan = ULASILABILIR_OLMALI
    .filter(([yol]) => !kaynak.includes(yol))
    .map(([yol, ad]) => `${ad} (${yol})`);
  assert.deepEqual(ulasilamayan, [],
    'Bu uçlara kullanıcı ulaşamıyor; backend yazmak tek başına teslim değildir:\n'
    + ulasilamayan.join('\n'));
});

test('⚠️⚠️ EKRAN YÜKLEYİCİSİ GERÇEKTEN ÇAĞRILIYOR (tanımlı olmak yetmez)', () => {
  /* `stratejiYukle` ve `komutaYukle` geçmişte tanımlıydı ama açılış kancası
     yoktu ve ekran boş açılıyordu. */
  const yonlendirme = readFileSync(path.join(PANEL, '05-genel-bakis.js'), 'utf8');
  for (const yukleyici of ['dagitimYukle', 'stratejiYukle', 'komutaYukle']) {
    assert.match(yonlendirme, new RegExp(`${yukleyici}\\s*\\(`),
      `${yukleyici} ekran açılışında çağrılmıyor; ekran boş açılır`);
  }
});

test('⚠️ dağıtım ekranı üç gezinme yüzeyinde de var', () => {
  /* Üst nav, yan çekmece ve alt tab çubuğu: birinde eksik kalırsa ekran o
     cihazda ulaşılamaz olur. */
  const src = readFileSync(path.join(PANEL, '05-genel-bakis.js'), 'utf8');
  const sayi = [...src.matchAll(/data-screen="dagitim"/g)].length;
  assert.ok(sayi >= 4, `dağıtım gezinmede eksik (${sayi} yer); nav + çekmece + tabbar + ekran gerekli`);
});

test('⚠️ dağıtım ekranı kılavuzlu', () => {
  const kilavuz = readFileSync(path.join(PANEL, '03-kilavuz.js'), 'utf8');
  assert.match(kilavuz, /^\s+dagitim:\s*\{/m, 'dağıtım ekranının kılavuzu yok');
});

/* ───────────────── dürüstlük panelde de ───────────────── */

test('⚠️⚠️ PANEL "HAZIR DEĞİL"İ GİZLEMİYOR', () => {
  /* ⚠️ BU TESTİ MUTASYON DARALTTI: önce yalnız `/Planlanan/` diye kaynakta
     arıyordu ve kelime yorumda da geçtiği için, listeyi çizen kodu silen
     mutasyon YEŞİL kalıyordu. Artık listenin GERÇEKTEN çizildiği ve eksiğin
     GERÇEKTEN gösterildiği aranıyor. */
  const dag = readFileSync(path.join(PANEL, '08e-dagitim.js'), 'utf8');
  const kod = dag.replace(/\/\*[\s\S]*?\*\//g, '');
  assert.match(kod, /k\.planlanan\s*\|\|\s*\[\]\)\.map/,
    'planlanan bağlantı listesi çizilmiyor; ürünün sınırı görünmez oluyor');
  assert.match(kod, /title="'\s*\+\s*esc\(p\.eksik\)/,
    'planlanan bağlantıda neyin eksik olduğu gösterilmiyor');

  const komuta = readFileSync(path.join(PANEL, '08b-komuta.js'), 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '');
  assert.match(komuta, /Henüz hazır değil/, 'hazır olmayan yetenekler gizlenmiş');
  assert.match(komuta, /title="'\s*\+\s*esc\(s\.eksik/,
    'hazır olmayan yetenekte sebebi gösterilmiyor');
});

test('⚠️⚠️ PANEL "SİZ PAYLAŞIYORSUNUZ"U SÖYLÜYOR (yayın iddiası yok)', () => {
  const dag = readFileSync(path.join(PANEL, '08e-dagitim.js'), 'utf8');
  assert.match(dag, /siz paylaşıyorsunuz/i, 'panel yayın yapıyormuş gibi görünüyor');
  assert.ok(!/Yayınlandı['"<]/.test(dag), 'ürünün yapmadığı bir eylem "yayınlandı" diye gösteriliyor');
});

test('⚠️⚠️ "GÖNDERİLDİ" İLE "SİTEDE DOĞRULANDI" AYRI ETİKET', () => {
  /* Görev tanımının değişmez cümlesi: teslim edildi, canlıya çıktı ve fayda
     sağladı aynı durum değildir. */
  const dag = readFileSync(path.join(PANEL, '08e-dagitim.js'), 'utf8');
  assert.match(dag, /TESLIM_EDILDI: 'Gönderildi'/);
  assert.match(dag, /CANLI_DOGRULANDI: 'Sitede doğrulandı'/);
});

test('⚠️⚠️ ORANSIZ VERİ "%0" DİYE GÖSTERİLMİYOR', () => {
  /* Sunucu yeterli örnek yoksa `null` dönüyor; panel de uydurmamalı. */
  const komuta = readFileSync(path.join(PANEL, '08b-komuta.js'), 'utf8');
  assert.match(komuta, /yeterli veri yok/, 'ölçülemeyen oran yüzde olarak gösteriliyor');
});

test('⚠️⚠️ TAVANSIZ CÜZDAN "0" DEĞİL "sınır yok" YAZIYOR', () => {
  /* 0 yazmak "hakkınız bitti" diye okunur. */
  const komuta = readFileSync(path.join(PANEL, '08b-komuta.js'), 'utf8');
  assert.match(komuta, /sınır yok/);
});

test('⚠️ eksik ölçüm panelde de söyleniyor', () => {
  const komuta = readFileSync(path.join(PANEL, '08b-komuta.js'), 'utf8');
  assert.match(komuta, /toplam eksik/, 'ölçülemeyen maliyet kullanıcıya söylenmiyor');
  assert.match(komuta, /ölçülemedi/, 'ölçülemeyen çağrı sayısı gizlenmiş');
});

/* ───────────────── tek uç düşerse ekran kararmasın ───────────────── */

test('⚠️⚠️ BİR UÇ DÜŞERSE DİĞERLERİ ÇİZİLİYOR', () => {
  /* Tek bir `Promise.all` hepsini birden karartırdı ve kullanıcı çalışan
     kısımları da göremezdi. */
  for (const [dosya, sayi] of [['08e-dagitim.js', 5], ['08b-komuta.js', 3]]) {
    const src = readFileSync(path.join(PANEL, dosya), 'utf8');
    const yakalar = [...src.matchAll(/\.catch\(/g)].length;
    assert.ok(yakalar >= sayi, `${dosya}: uçlar tek tek korunmuyor (${yakalar} catch)`);
  }
});
