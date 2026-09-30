/**
 * Tam ekran "söz" bölümünün vuruş tablosu (`landing/public/maket/soz.js`).
 *
 * ⚠️⚠️ ÜST ETİKETİN VURUŞU YOKTU: bölümün her öğesi kaydırmaya bağlı
 *    sahnelenirken `.soz-goz` baştan opaklık 1 ile duruyordu. ÖLÇÜLDÜ
 *    (10-01, üretim derlemesi): p=0'da zemin hâlâ rgb(27,27,30), yani sayfa
 *    koyusu, etiket tam görünür. Kullanıcı: "bu turuncuda çıkması lazımdı
 *    ama erken çıkıyor".
 *
 * ⚠️ Burada kırılan şey SESSİZ: etikete opaklık verilmezse tarayıcı
 *    varsayılanı 1'dir, hiçbir hata çıkmaz, yalnız koreografi bozulur.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const kaynak = readFileSync(path.join(root, 'landing/public/maket/soz.js'), 'utf8');

/** `var AD = [a, b];` biçimindeki vuruş aralığını okur. */
function aralik(ad) {
  const m = new RegExp(`var ${ad} = \\[([0-9.]+), ([0-9.]+)\\]`).exec(kaynak);
  assert.ok(m, `${ad} vuruş aralığı bulunamadı.`);
  return [Number(m[1]), Number(m[2])];
}

/* soz.js'teki `yumusak` ve `oran` fonksiyonlarının aynısı. Değiştirilirse
   buradaki de değişmeli; aksi hâlde test yanlış şeyi doğrular. */
const kelepce = (v, a, b) => Math.min(b, Math.max(a, v));
const oran = (v, a, b) => (b === a ? 1 : kelepce((v - a) / (b - a), 0, 1));
const yumusak = (t) => 1 - Math.pow(1 - t, 3);

test('üst etiket kaydırmaya BAĞLI, sabit değil', () => {
  assert.match(kaynak, /querySelector\('\.soz-goz'\)/,
    'üst etiket hiç seçilmiyor: opaklığı hep 1 kalır ve koyu zeminde görünür.');
  assert.match(kaynak, /goz\.style\.opacity = String\(gt\)/,
    'üst etiketin opaklığı ilerlemeden sürülmüyor.');
});

test("⚠️⚠️ üst etiket sıfır ilerlemede GÖRÜNMEZ", () => {
  const [a] = aralik('GOZ');
  assert.ok(a > 0,
    'üst etiket sıfır ilerlemede açılıyor: bölüm daha koyu zeminde iken görünür.');
});

test('üst etiket ancak zemin TERRAKOTA okunurken beliriyor', () => {
  /* Zemin yıkaması [0, GIRIS[1]] boyunca #1b1b1e'den #bf4d24'e gidiyor.
     ⚠️ EŞİK OPAKLIĞI 0,5: daha düşük bir değerde yazı zaten okunmuyor, yani
        "göründü" saymak yanlış olur. Ölçülen hâl: etiket 0,5 opaklığa
        p=0,121'de ulaşıyor ve yıkama orada %50. Kırılan hâl bunun çok
        uzağındaydı (yıkama %0 iken opaklık 1).
     ⚠️ Etiketin BAŞLANGICI ilk başlık satırından geri çekilemiyor (aşağıdaki
        sıralama testi), o yüzden burada alan kalan tek pay: etiketin ne
        kadar HIZLI açıldığı. */
  const [ga, gb] = aralik('GOZ');
  const [, yikamaSonu] = aralik('GIRIS');
  let bulundu = false;
  for (let p = 0; p <= 1.0001; p += 0.002) {
    const opaklik = yumusak(oran(p, ga, gb));
    if (opaklik < 0.5) continue;
    const yikama = kelepce(p / yikamaSonu, 0, 1);
    assert.ok(yikama >= 0.45,
      `p=${p.toFixed(3)} noktasında etiket ${opaklik.toFixed(2)} opaklıkta ama ` +
      `zemin yıkaması yalnız %${Math.round(yikama * 100)}: yazı koyu zeminde çıkıyor.`);
    bulundu = true;
    break;
  }
  assert.ok(bulundu, 'üst etiket hiçbir noktada okunur opaklığa ulaşmıyor.');
});

test('⚠️ üst etiket İLK BAŞLIK SATIRININ ÖNÜNDE gidiyor', () => {
  /* Etiket bir kicker; başlık belirdikten sonra ortaya çıkarsa sıralama
     ters okunuyor. Bir tur [0,12 - 0,22] denendi ve ÖLÇÜLDÜ: p=0,12'de
     etiket 0 iken ilk satır 0,33 opaklıktaydı. */
  const [ga, gb] = aralik('GOZ');
  /* Satır tablosu: `0.1 + i*0.14` / `0.26 + i*0.14`, i = 0 ilk satır. */
  const m = /var a = ([0-9.]+) \+ i \* ([0-9.]+), b = ([0-9.]+) \+ i \* [0-9.]+;/.exec(kaynak);
  assert.ok(m, 'başlık satırı vuruş tablosu bulunamadı.');
  const [sa, sb] = [Number(m[1]), Number(m[3])];

  for (let p = 0; p <= 1.0001; p += 0.005) {
    const g = yumusak(oran(p, ga, gb));
    const s = yumusak(oran(p, sa, sb));
    assert.ok(g + 1e-9 >= s,
      `p=${p.toFixed(3)}: başlık ${s.toFixed(2)} opaklıkta ama etiket ${g.toFixed(2)}; ` +
      'başlık üst etiketin önüne geçmiş.');
  }
});

test('üst etiket zemin yıkaması BİTMEDEN tamamlanıyor', () => {
  /* Yıkama bitince bölümün ikinci hareketi (satırlar) devralıyor; etiket
     o noktada çoktan yerine oturmuş olmalı. */
  const [, gb] = aralik('GOZ');
  const [, yikamaSonu] = aralik('GIRIS');
  assert.ok(gb <= yikamaSonu, 'üst etiket yıkamadan sonra açılıyor: geç kalıyor.');
});
