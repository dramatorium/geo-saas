/**
 * "AI ÖNERİLİ İÇERİK BLOKLARI" NE ÜRETİYOR VE NEREYE KOYUYOR.
 *
 * ⚠️⚠️ ÖLÇÜLEN AÇIK (2026-08-28). Karttaki "Hemen yayınla (opsiyonel)" kutusu
 *    şablon sayfayı `post_status: 'publish'` ile CANLIYA çıkarıyordu ve o
 *    şablonun gövdesi site sahibine yazılmış TALİMATTI. Yayınlanan gerçek
 *    cümlelerden ikisi:
 *      "Bu bloğu yayınlamadan önce gerçek Google yorumlarından kısa alıntılar
 *       ekleyin. Uydurma yorum veya puan yazmayın."
 *      "Buraya gerçek müşteri yorumu veya doğrulanabilir referans özeti ekleyin."
 *    Kartın KENDİ açıklaması aynı ekranda "WordPress'e TASLAK sayfa olarak
 *    ekleyin" diyordu: metin ile kod ayrışmıştı. Ürünün ilkesi "veri yoksa
 *    basma"; bu çıktı onun tam tersiydi ve müşterinin alan adında yayınlanıyordu.
 *
 * ⚠️ İKİ AYRI İDDİA, İKİSİ DE GEREKLİ:
 *      1) Durum: yalnız `draft` yazılabiliyor (yayın yolu imzadan silindi).
 *      2) İçerik: gövdede site sahibine hitap eden talimat yok.
 *    Yalnız (1) kalsaydı talimat metni taslakta durur, kullanıcı yayınlayınca
 *    aynı hata geri gelirdi; yalnız (2) kalsaydı boş iskelet tek tıkla canlıya
 *    çıkardı.
 *
 * ⚠️ GERÇEK PHP KOŞUYOR: soru "kodda publish geçiyor mu" değil, "wp_insert_post
 *    hangi durumla çağrıldı". Metin taraması ikisini ayırt edemez.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { eklentiCalistir, eklentiKurulumu, phpYok } from './helpers/wpPhp.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PLUGIN = path.join(ROOT, 'wp-plugin/geo-saas-injector/geo-saas-injector.php');

const KOCLUK = {
  tenant: { name: 'Öz Çağrı Kombi', businessType: 'kombi servisi' },
  coaching: {
    actions: [{
      targetQueries: ['ankara kombi servisi', 'kombi bakımı fiyat'],
      suggestedSections: ['Kombi bakım süreci', 'Acil arıza müdahalesi'],
    }],
  },
};

/**
 * Site sahibine hitap eden emir kipleri.
 *
 * ⚠️ SONDAKİ "-in/-ın/-un/-ün" EKİ ARANIYOR, kökü değil: "destek verir" ve
 *    "hizmet verdiğimiz" meşru sayfa metni, "ekleyin" ve "yazmayın" değil.
 *    Kök arasaydık bu nöbetçi doğru metinleri de kırar, sonra gevşetilirdi.
 */
const TALIMAT_KALIPLARI = [
  /\b\w*(ekleyin|yazın|yazmayın|listeleyin|anlatın|belirtin|güçlendirin|düzeltin|silin|bırakmayın|inceleyin|yapıştırın|kazanın|verin)\b/i,
  /\bBuraya\b/i,
  /yayınlamadan önce/i,
  /hizmet verdiğiniz/i,
];

function bloklariGetir() {
  return eklentiCalistir(`${eklentiKurulumu(KOCLUK)}
$CIKTI['bloklar'] = geo_saas_content_block_specs(json_decode($GLOBALS['TRANSIENT']['geo_saas_coaching'], true));
`);
}

test('⚠️⚠️ ŞABLON GÖVDESİNDE SİTE SAHİBİNE TALİMAT YOK', { skip: phpYok }, () => {
  const { bloklar } = bloklariGetir();
  assert.ok(Array.isArray(bloklar) && bloklar.length >= 5, 'bloklar üretilmedi');

  for (const blok of bloklar) {
    for (const kalip of TALIMAT_KALIPLARI) {
      assert.doesNotMatch(
        blok.content, kalip,
        `"${blok.key}" bloğunun YAYINLANABİLİR gövdesinde editör talimatı var (${kalip}): ${blok.content}`,
      );
    }
  }
});

test('⚠️ TALİMATLAR KAYBOLMADI, KARTA TAŞINDI', { skip: phpYok }, () => {
  /* Talimatı gövdeden silip hiçbir yere koymamak, kullanıcıyı boş bir taslakla
     yalnız bırakırdı. Bilgi duruyor, yalnız yeri değişti: `guidance` yalnız
     yönetim ekranında gösteriliyor, WordPress'e hiç yazılmıyor. */
  const { bloklar } = bloklariGetir();
  for (const blok of bloklar) {
    assert.ok(Array.isArray(blok.guidance) && blok.guidance.length > 0,
      `"${blok.key}" bloğunun yönetici yönergesi yok`);
  }

  const tumYonerge = bloklar.flatMap((b) => b.guidance).join(' ');
  assert.match(tumYonerge, /Uydurma yorum veya puan yazmayın/,
    'uydurma içerik uyarısı tamamen kaybolmuş');
});

test('⚠️⚠️ BLOK YALNIZ TASLAK OLARAK YAZILIYOR (wp_insert_post çağrısı ölçüldü)', { skip: phpYok }, () => {
  const cikti = eklentiCalistir(`${eklentiKurulumu(KOCLUK)}
$CIKTI['sonuc'] = array();
foreach (array('faq', 'service_area', 'why_us', 'trust', 'local_service') as $anahtar) {
    $r = geo_saas_create_content_block_post($anahtar);
    $CIKTI['sonuc'][$anahtar] = is_wp_error($r) ? ('HATA:' . $r->code) : $r;
}
$CIKTI['yazilanlar'] = $GLOBALS['INSERTED'];
`);

  assert.equal(cikti.yazilanlar.length, 5, 'beş blok da yazılmalıydı');
  for (const yazilan of cikti.yazilanlar) {
    assert.equal(yazilan.post_status, 'draft',
      `blok TASLAK değil "${yazilan.post_status}" olarak yazılıyor: ${yazilan.post_title}`);
  }
});

test('⚠️⚠️ YAYIN YOLU İMZADAN SİLİNDİ (çağıran "publish" geçiremiyor)', { skip: phpYok }, () => {
  /* ⚠️ Varsayılanı `draft` bırakıp parametreyi korumak YETMEZDİ: hatayı yapan
     şey varsayılan değil, ÇAĞIRAN taraftı. Aşağıdaki çağrı fazladan argüman
     gönderiyor; PHP bunu yok sayar ve durum yine `draft` olmalı. */
  const cikti = eklentiCalistir(`${eklentiKurulumu(KOCLUK)}
geo_saas_create_content_block_post('trust', 'publish');
$CIKTI['yazilanlar'] = $GLOBALS['INSERTED'];
`);

  assert.equal(cikti.yazilanlar.length, 1);
  assert.equal(cikti.yazilanlar[0].post_status, 'draft',
    'ikinci argüman hâlâ yayın durumuna çevirebiliyor');
});

test('⚠️ AYAR EKRANINDA "hemen yayınla" KUTUSU YOK (yapısal)', { skip: false }, () => {
  /* Kutu geri eklenirse yukarıdaki koşum yolu görmez: form alanı ile fonksiyon
     imzası ayrı iki yüzey. İkisini birlikte kilitliyoruz. */
  const kaynak = readFileSync(PLUGIN, 'utf8');
  assert.ok(!kaynak.includes("name=\"geo_saas_publish_block\""),
    'yayınla kutusu ayar ekranına geri gelmiş');
  assert.ok(!kaynak.includes("$_POST['geo_saas_publish_block']"),
    'yayınla kutusunu okuyan kod geri gelmiş');
  assert.match(kaynak, /function geo_saas_create_content_block_post\(\$block_key\)/,
    'içerik bloğu üreticisi yine durum parametresi alıyor');
});

test('⚠️ KART METNİ İLE KOD AYNI ŞEYİ SÖYLÜYOR', { skip: false }, () => {
  /* Bulgunun kökü buydu: açıklama "taslak" diyor, kod yayınlıyordu. Bir daha
     ayrışmasın diye ikisi de kilitli. */
  const kaynak = readFileSync(PLUGIN, 'utf8');
  assert.match(kaynak, /taslak<\/strong> sayfa olarak ekleyin/,
    'kart açıklaması taslak sözünü vermiyor');
  assert.match(kaynak, /TASLAK olarak oluşturuldu \(yayınlanmadı\)/,
    'başarı mesajı ne yapıldığını söylemiyor');
});
