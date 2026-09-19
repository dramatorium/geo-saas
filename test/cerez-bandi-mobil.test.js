/**
 * ÇEREZ BANDI — MOBİL BOY VE ZORUNLU İÇERİK.
 *
 * ⚠️⚠️ NEDEN VAR: BU İKİNCİ KAYIŞ. 08-11'de bant mobilde hero'nun dönüşüm
 *    butonunu örttüğü için küçültülmüştü (butonlar alt alta yerine yan yana).
 *    2026-08-24'te ölçüldüğünde koruma ARTIK TUTMUYORDU:
 *      iPhone 13 (664px): bant 284px = %43 · hero CTA y=456..504 · bant üstü 364
 *      iPhone SE (568px): bant 343px = %60 · hero CTA y=525..573 · bant üstü 209
 *    Yani sayfanın ilk ekranındaki TEK dönüşüm yolu yine bandın altındaydı.
 *    Kayışın sebebi düzen değil METİN uzamasıydı (424 karakter ≈ 175px) ve
 *    "Çerez Ayarlarını Yapılandır" etiketinin üç satıra sarması (71px/buton).
 *
 * ⚠️⚠️ BU DOSYA İKİ ŞEYİ AYNI ANDA KOLLUYOR VE İKİSİ BİRBİRİNİ ÇEKİYOR:
 *      1. BOY — bant küçük kalmalı (mobilde ekranı yutmasın)
 *      2. İÇERİK — Çerez Rehberi'nin 1. katman asgari içeriği DÜŞMEMELİ
 *    Küçültme turunda ikisi de tek tek kırıldı: önce "site kullanım ölçümü"
 *    "ölçüm"e indirildi (GA4 rıza kategorisi belirsizleşti, iki nöbetçi
 *    kırmızıya döndü), sonra punto/dolgu kısılınca butonlar 36px'e düştü
 *    (dokunma hedefi kuralı kırıldı). İkisi de bu dosyada kilitli.
 *
 * ⚠️ Ölçümün kendisi tarayıcı istiyor (süit hermetik, bkz. test/setup.js), o
 *    yüzden burada KURALIN VARLIĞI kollanıyor. Sayılar gerçek iPhone Safari'de
 *    ölçüldü: bant %43 → %30, butonlar 71px → 44px ve tek satır.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const IKIZLER = ['public/cerez.js', 'landing/public/cerez.js'];
const oku = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

/** Bitişik dize sabitlerini birleştirip kullanıcının GÖRDÜĞÜ metne yaklaşır. */
const metinBirlestir = (s) => s.replace(/'\s*\+\s*'/g, '');

/** `@media (max-width:520px)` bloğunun gövdesi. */
function mobilBlok(kaynak) {
  const at = kaynak.indexOf("'@media (max-width:520px){'");
  assert.notEqual(at, -1, 'bandın mobil bloğu bulunamadı');
  const son = kaynak.indexOf("'}' +", at);
  return metinBirlestir(kaynak.slice(at, son));
}

for (const dosya of IKIZLER) {
  test(`${dosya}: ⚠️⚠️ mobilde buton dokunma hedefi 44px ALTINA düşemiyor`, () => {
    /* Bandı küçültmenin en kolay yolu punto ve dolgu kısmaktır ve ilk denemede
       tam bu yapıldı: butonlar 36px'e düştü, yani bir kusur düzeltilirken
       ötekisi açıldı. Sınır burada açıkça yazılı. */
    const b = mobilBlok(oku(dosya));
    assert.match(b, /min-height:44px/,
      'mobil butonlarda 44px alt sınırı yok: küçültme dokunma hedefini kırabilir');
  });

  test(`${dosya}: ⚠️ metin puntosu 13px'in ALTINA inmiyor`, () => {
    /* 12,5px denendi, bant 7px kısaldı. Ama bu YASAL METİN: okunurluğu boy
       için feda etmek "daha kolay" hedefinin tersi. */
    const b = mobilBlok(oku(dosya));
    const m = b.match(/\.okc p\{font-size:([\d.]+)px/);
    assert.ok(m, 'mobil metin puntosu kuralı yok');
    assert.ok(parseFloat(m[1]) >= 13,
      `yasal metin ${m[1]}px'e düşürülmüş; 13px alt sınır`);
  });

  test(`${dosya}: ⚠️⚠️ Çerez Rehberi 1. katman asgari içeriği duruyor`, () => {
    /* Beş unsur: (a) çerezle kişisel veri işlendiği, (b) zorunluların hizmet
       için olduğu, (c) diğerlerinin amacı, (d) açık rızaya tabi olduğu,
       (e) tercihin değiştirilebileceği + aydınlatma metnine bağlantı.
       Kısaltma turunda (c) daraltılıp "ölçüm"e indirilmişti; GA4 kategorisi
       1. sürümde yalnız "reklam" diye anlatıldığı ve SURUM tam bu yüzden
       yükseltildiği için o daraltma rızayı belirsizleştiriyordu. */
    const kaynak = oku(dosya);
    const bant = metinBirlestir(
      kaynak.slice(kaynak.indexOf('bant.innerHTML ='), kaynak.indexOf('document.body.appendChild(bant)')),
    );
    for (const [unsur, desen] of [
      ['(a) kişisel veri işlendiği', /kişisel veri\S* işlenir/i],
      ['(b) zorunlu çerezlerin amacı', /[Zz]orunlu çerezler/],
      ['(c) diğer çerezlerin amacı', /site kullanım ölçümü çerezleri/],
      ['(d) açık rızaya tabi olduğu', /açık rızanızla/],
      ['(e) tercihin değiştirilebilmesi', /sonradan değiştirebilirsiniz/],
      ['aydınlatma metnine bağlantı', /Çerez Aydınlatma Metni<\/a>/],
      ['yurt dışı aktarımı', /yurt dışına aktarılır/],
      /* ⚠️⚠️ 09-19: "ödeme onay istisnası" unsuru KALDIRILDI, yerine rıza
         öncesi aktarımın olmadığı bilgisi geldi. Eski desen
         `/[Öö]deme onay sayfas\S*[^.]*bağımsız/` idi ve o sayfanın Google
         etiketini rızasız yüklediği döneme aitti (08-14 -> 09-19). */
      ['rıza öncesi istek gitmediği', /hiçbir istek gönderilmez/],
    ]) {
      assert.match(bant, desen, `bant metninden DÜŞMÜŞ: ${unsur}`);
    }
  });

  test(`${dosya}: ⚠️⚠️ üç buton EŞİT (Kurul 2023/1645)`, () => {
    /* Rehber EK-5 "reddet"i soluk/ikincil yapmayı koyu desen sayıyor. Bandı
       küçültürken tek bir butonu farklılaştırmak en kolay kısayol; kapalı. */
    const kaynak = oku(dosya);
    const bant = metinBirlestir(
      kaynak.slice(kaynak.indexOf('bant.innerHTML ='), kaynak.indexOf('document.body.appendChild(bant)')),
    );
    const butonlar = [...bant.matchAll(/<button[^>]*class="([^"]*)"[^>]*data-okc="(\w+)"/g)];
    assert.equal(butonlar.length, 3, 'bantta üç buton yok');
    const siniflar = new Set(butonlar.map((m) => m[1].trim()));
    assert.equal(siniflar.size, 1,
      `butonlar farklı sınıf taşıyor (${[...siniflar].join(' | ')}): biri öne çıkarılmış olabilir`);
    /* Mobil blokta da tek tek buton hedefleyen kural olmamalı. */
    assert.doesNotMatch(mobilBlok(kaynak), /data-okc=/,
      'mobil blokta butonlardan biri ayrıca hedeflenmiş: eşitlik bozulur');
  });
}

test('⚠️ iki kopya birebir aynı (bant metni ayrışmasın)', () => {
  /* Yasal metnin iki dosyada ayrışması, birinde doğru ötekinde yanlış beyan
     demek. Ayrı bir nöbetçi (`cerez-kopya`) bunu zaten kolluyor; burada bant
     metni özelinde tekrar sınanıyor çünkü bu turda ikisi elle güncellendi. */
  const [a, b] = IKIZLER.map(oku);
  assert.equal(a, b, 'public/cerez.js ile landing/public/cerez.js ayrışmış');
});
