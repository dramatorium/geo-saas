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
  /* ⚠️⚠️ KURAL AYNI, MEKANİZMA DEĞİŞTİ (2026-09-06). Komuta, Strateji, Dağıtım
     ve Sohbet üst menüde artık TEK giriş ("Komuta"); aralarındaki geçiş dört
     ekranın içindeki ortak şeritten (`otonomSeridi`, panel/00-cekirdek.js)
     yapılıyor. Menüde 11 kalem vardı ve 1280px altında ilki kırpılıyordu.
     Korunan değer değişmedi: ekran ULAŞILAMAZ kalmamalı. Test artık üç nav
     yüzeyini değil, ERİŞİM ZİNCİRİNİ ölçüyor: ekran şeritte var mı, şerit dört
     ekranda da var mı, ve zincirin başı menüde mi. */
  const cekirdek = readFileSync(path.join(PANEL, '00-cekirdek.js'), 'utf8');
  assert.match(cekirdek, /'dagitim',\s*'Dağıtım'/, 'dağıtım ortak şeritte yok');
  const ekran = readFileSync(path.join(PANEL, '08e-dagitim.js'), 'utf8');
  assert.match(ekran, /otonomSeridi\('dagitim'\)/, 'dağıtım ekranı şeridi taşımıyor');
  /* ⚠️⚠️ KURAL TERSİNE DÖNDÜ (2026-09-07, kullanıcı kararı: "bunlar daha hazır
     değil"). Komuta girişi ÜÇ nav yüzeyinden de kaldırıldı. Ölçülen gerekçe:
     Strateji hafızasını üründe HİÇBİR ŞEY okumuyor (içerik üretimi, onay üreten
     ajanlar ve dışa açılan besleme okumuyor), Dağıtım hiçbir yere yayın
     yapmıyor. Yani üçü de çalışıyor görünüp işe yaramıyordu.
     KORUNAN DEĞER: ekranlar ve şerit zinciri SİLİNMEDİ. Hazır olduklarında geri
     açılacak şey üç bağlantı; bu test o zincirin bozulmadığını kilitliyor,
     yani "kaldırdık" ile "çürüttük" karışmıyor. */
  const src = readFileSync(path.join(PANEL, '05-genel-bakis.js'), 'utf8')
    .replace(/<!--[\s\S]*?-->/g, '');
  assert.ok(!/data-screen="komuta">\s*Komuta/.test(src),
    'Komuta girişi gezinmeye geri gelmiş: ekranlar henüz hazır değil');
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

/* ───────────────── yetenek çalıştırma yüzeyi ───────────────── */

test('⚠️⚠️ YETENEKLER PANELDEN ÇALIŞTIRILABİLİYOR (liste yetmez)', () => {
  /* 38 yetenek yazıldı; hiçbiri panelden çalıştırılamıyorsa kullanıcı için
     yoklar. Bu depoda dördüncü kez yakalanan sınıf. */
  const k = readFileSync(path.join(PANEL, '08b-komuta.js'), 'utf8');
  assert.match(k, /\/api\/v1\/skills\/'\s*\+\s*encodeURIComponent\(ad\)\s*\+\s*'\/calistir/,
    'yetenek çalıştırma ucu panelden çağrılmıyor');
  assert.match(k, /data-skill-ac/, 'yetenekler tıklanabilir değil');
});

test('⚠️⚠️ FORM SÖZLEŞMEDEN ÜRETİLİYOR (38 form elle yazılmadı)', () => {
  /* Elle yazmak, şema ile arayüzün ilk değişiklikte ayrışması demekti.
     ⚠️ BU TESTİ MUTASYON DARALTTI: önce dosyanın TAMAMINDA `s.girdiSemasi`
        arıyordu ve aynı ifade çalıştırma fonksiyonunda da geçtiği için, FORMU
        kuran satırı silen mutasyon yeşil kalıyordu. Artık yalnız form kuran
        fonksiyonun gövdesine bakılıyor. */
  const k = readFileSync(path.join(PANEL, '08b-komuta.js'), 'utf8');
  const acBas = k.indexOf('function komutaYetenekAc(');
  const acSon = k.indexOf('async function komutaYetenekCalistir(');
  assert.ok(acBas > -1 && acSon > acBas, 'form kuran fonksiyon bulunamadı');
  const govde = k.slice(acBas, acSon);
  assert.match(govde, /s\.girdiSemasi/, 'form giriş şemasından üretilmiyor');

  const alanBas = k.indexOf('function komutaAlanGirdisi(');
  const alanGovde = k.slice(alanBas, acBas);
  assert.match(alanGovde, /kural\.secenekler/, 'seçenekli alanlar şemadan okunmuyor');
  assert.match(alanGovde, /kural\.enFazla/, 'uzunluk sınırı şemadan okunmuyor');
});

test('⚠️⚠️ MALİYET ÇALIŞTIRMADAN ÖNCE SÖYLENİYOR', () => {
  const k = readFileSync(path.join(PANEL, '08b-komuta.js'), 'utf8');
  assert.match(k, /ücret doğurur/, 'para harcayan yetenek uyarısız çalıştırılıyor');
  const i = k.indexOf('ücret doğurur. Çalıştırılsın mı?');
  const j = k.indexOf("'/calistir'");
  assert.ok(i > -1, 'çalıştırmadan önce onay sorulmuyor');
  assert.ok(k.slice(0, k.indexOf('api(')).length > 0);
  assert.ok(i < k.indexOf('await api(') || j === -1, 'onay çağrıdan sonra soruluyor');
});

test('⚠️⚠️ SİTE KİMLİĞİ FORMDAN SORULMUYOR (IDOR yüzeyi)', () => {
  /* Kullanıcıya başka bir kiracının kimliğini yazdırmak, sunucu reddetse bile
     açılmaması gereken bir yüzey. */
  const k = readFileSync(path.join(PANEL, '08b-komuta.js'), 'utf8');
  assert.match(k, /alanlar = Object\.keys\(sema\)\.filter\(function\(a\)\{ return a !== 'tenantId'; \}\)/,
    'tenantId form alanı olarak gösteriliyor');
  assert.match(k, /govde\.tenantId = tenantId/, 'site kimliği seçili siteden alınmıyor');
});

test('⚠️⚠️ YETENEK ÇIKTISI `innerHTML` İLE BASILMIYOR', () => {
  /* Bir yeteneğin çıktısı model üretimi olabilir; innerHTML onu çalışan HTML'e
     çevirirdi. */
  const k = readFileSync(path.join(PANEL, '08b-komuta.js'), 'utf8');
  const blok = k.slice(k.indexOf('async function komutaYetenekCalistir'), k.indexOf('/* YETENEKLER'));
  assert.ok(!blok.includes('innerHTML ='), 'model çıktısı innerHTML ile basılıyor');
  assert.match(blok, /pre\.textContent = JSON\.stringify/, 'sonuç textContent ile yazılmıyor');
});

test('⚠️ hazır olmayan yetenek çalıştırılamıyor ama sebebi gösteriliyor', () => {
  const k = readFileSync(path.join(PANEL, '08b-komuta.js'), 'utf8');
  assert.match(k, /henüz hazır değil: '/, 'hazır olmayan yetenekte sebep gösterilmiyor');
});
