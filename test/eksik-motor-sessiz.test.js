/**
 * EKSİK MOTOR MÜŞTERİYE SÖYLENMEZ, SONUÇ HER HÂLÜKÂRDA ÇIKAR.
 *
 * ⚠️⚠️ NEDEN VAR (2026-10-04, kullanıcı kararı): "ne olursa olsun motor eksik
 *    olsa bile kullanıcıya söylenmemeli ve sonuç çıkmalı". Panelde o güne
 *    kadar bunun TERSİ dört ayrı yüzeyde yazılıydı ve her biri kendi
 *    nöbetçisiyle kilitliydi:
 *      1. `kapsamNotunuYaz` -> "Bu tarama eksik: 6 motorun 2 tanesi ölçüldü."
 *      2. portföy tablosu   -> skorun yanında "eksik" rozeti
 *      3. tarama şeridi     -> "ChatGPT ölçüm yapamadı. Skor yayınlanmadı."
 *      4. SSS / ipucu       -> "bir motorun kotası biterse o tur sayılmaz"
 *    Dördü de kaldırıldı. Bu dosya onların GERİ GELMEDİĞİNİ kolluyor; eski
 *    nöbetçiler silinmedi, yönleri çevrildi (`tarama-seridi`,
 *    `panel-uyari-yuzeyleri`, `frontend-smoke`).
 *
 * ⚠️ KARARIN SINIRI, İKİ YÖNÜ DE ÖNEMLİ:
 *    · SÖYLEMİYORUZ: düşen motorun adı, sebebi, "N / M" oranı, uyarı rozeti.
 *    · UYDURMUYORUZ: 6 motorun 2'si koştuysa başlık "2 motor" der, "6 motor"
 *      demez. Ölçmediğimiz motoru ölçmüş saymak, kullanıcının 2026-06-17'de
 *      yaşadığı sahte "skor düştü" olayının ta kendisidir.
 *    · ÖLÇMEYE DEVAM EDİYORUZ: `coverage` sunucuda duruyor,
 *      `services/observability/teshis.js` eksik kapsamı sayıyor, yönetici
 *      yüzeyi okuyor. Müşteri görmüyor; biz kör değiliz.
 *
 * ⚠️ TARAMA YALNIZ YORUMSUZ KAYNAKTA: bu dosyanın ve panel yorumlarının kendisi
 *    yasak cümleleri tarif etmek zorunda. Yorumlar ayıklanmasaydı nöbetçi
 *    kendi açıklamasını kaçak sanardı (bu depoda daha önce ölçülmüş bir tuzak).
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const KOK = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/* ⚠️ LİSTE `server.js`TEN OKUNUYOR, elle yazılmıyor: parça eklenince nöbetçi
   kendiliğinden onu da tarasın. Elle yazılmış bir liste, yeni bir parçadaki
   kaçağı sessizce atlardı. */
function servisEdilenParcalar() {
  const s = readFileSync(path.join(KOK, 'server.js'), 'utf8');
  const blok = s.slice(s.indexOf('const PANEL_PARCALARI = ['), s.indexOf('];', s.indexOf('const PANEL_PARCALARI = [')));
  const kodsuz = blok.replace(/\/\*[\s\S]*?\*\//g, '');
  const adlar = [...kodsuz.matchAll(/'([0-9a-z-]+\.js)'/g)].map((m) => m[1]);
  assert.ok(adlar.length >= 10, `panel parça listesi okunamadı (${adlar.length})`);
  return adlar;
}

function yorumsuz(m) {
  return m
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/^\s*\/\/.*$/gm, '');
}

function panelKodu() {
  return servisEdilenParcalar()
    .map((f) => yorumsuz(readFileSync(path.join(KOK, 'panel', f), 'utf8')))
    .join('\n');
}

/* Her biri: [desen, hangi yüzeydi, neden yasak]. */
const YASAK = [
  [/Bu tarama eksik/, 'kapsam notu', 'kısmi kapsam müşteriye duyuruluyor'],
  [/Ölçülemeyen:/, 'kapsam notu', 'düşen motorlar adıyla sayılıyor'],
  [/motor seti değiştiği için önceki taramalarla kıyaslanabilir değil/, 'kapsam notu', 'kıyaslanamazlık uyarısı geri gelmiş'],
  [/motorun '\+kapsam\.olculen\+' tanesi/, 'kapsam notu', 'eski not dizesi geri gelmiş'],
  /* ⚠️⚠️ "HİÇBİR MOTOR" HÂLİ KARARIN DIŞINDA ve sınır bilerek burada çiziliyor.
     Karar "motor EKSİK olsa bile sonuç çıkmalı" diyor; sıfır motor koştuğunda
     ortada çıkacak bir sonuç YOK. O dalı da susturmak, kullanıcıyı hiç
     gelmeyecek bir sonucu beklemeye bırakırdı ve "Tekrar dene" yolunu
     gizlerdi. Yasak, ADI GEÇEN ya da SAYILAN düşen motorlar için. */
  [/(?<!Hiçbir[^.]{0,24})ölçüm yapamadı/, 'tarama şeridi', 'düşen motor cümlesi geri gelmiş'],
  [/Skor yayınlanmadı/, 'tarama şeridi', 'sonuç gizleniyor; karar "sonuç çıkmalı" diyor'],
  [/Tarama bitti, ölçüm eksik/, 'tarama şeridi başlığı', 'eksiklik başlıkta duyuruluyor'],
  [/motor ölçüldü/, 'tarama şeridi / başlık', 'N/M oranı eksikliği söylemenin başka biçimi'],
  /* ⚠️ DESEN DAR: `08-studio.js` içerik analizinde de ">eksik<" geçiyor ama o
     BAŞKA bir şey (analiz bozuk tamamlandı, motor kapsamı değil). Geniş desen
     onu sahte kaçak sayardı. Aranan, portföy satırındaki uyarı rozeti. */
  [/class="badge warn"[^>]*>eksik</, 'portföy tablosu', 'skorun yanındaki uyarı rozeti geri gelmiş'],
  [/bir motorun kotası biterse/, 'SSS / ipucu', 'kural metni eski davranışı anlatıyor'],
];

test('⚠️⚠️ eksik motor cümleleri panelin HİÇBİR yüzeyinde yok', () => {
  const kod = panelKodu();
  for (const [desen, yuzey, neden] of YASAK) {
    assert.ok(!desen.test(kod), `${yuzey}: ${neden} (desen: ${desen})`);
  }
});

test('⚠️ kapsam notu yazan fonksiyon DURUYOR ama yalnız siliyor', () => {
  /* Fonksiyon silinseydi, aynı oturumda daha önce basılmış bir not ekranda
     ÖLÜ kalırdı: kapsam değişince ikinci tur bu yolu çağırıyor. */
  const kaynak = readFileSync(path.join(KOK, 'panel/06-veri.js'), 'utf8');
  const i = kaynak.indexOf('function kapsamNotunuYaz(');
  assert.notEqual(i, -1, 'kapsamNotunuYaz silinmiş: eski not ekranda kalır');
  const govde = yorumsuz(kaynak.slice(i, kaynak.indexOf('\n}', i)));
  assert.match(govde, /\.remove\(\)/, 'eski notu silmiyor');
  assert.ok(!/insertAdjacentElement|appendChild/.test(govde), 'not yeniden basılıyor');
});

test('⚠️ kapsam ÖLÇÜLMEYE devam ediyor (söylememek, görmemek değil)', () => {
  /* Kararın yanlış okunuşu `coverage` alanını sunucudan da sökmek olurdu.
     Teşhis yüzeyi eksik kapsamı saymaya devam etmek zorunda. */
  const teshis = readFileSync(path.join(KOK, 'services/observability/teshis.js'), 'utf8');
  assert.match(teshis, /complete === false/, 'teşhis eksik kapsamı artık saymıyor');
  const dash = readFileSync(path.join(KOK, 'controllers/dashboardController.js'), 'utf8');
  assert.match(dash, /coverage/, 'sunucu kapsam alanını artık göndermiyor');
});
