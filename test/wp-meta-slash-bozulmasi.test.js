/**
 * WORDPRESS POST META'SINA YAZILAN JSON BOZULUYOR MU.
 *
 * ⚠️⚠️ ÖLÇÜLEN AÇIK (2026-08-28). `update_post_meta` -> `update_metadata`
 *    değeri yazmadan önce `wp_unslash()`ten geçiriyor; `wp_json_encode` ise
 *    ters bölülü kaçışlar üretiyor (`Ö`, `\"`, `\\`). İkisi arka arkaya
 *    gelince veritabanına giden metinden TÜM ters bölüler siliniyordu:
 *      · Türkçe karakterli müşteride  ->  "u00d6z u00c7agri"
 *      · bir alan çift tırnak içerince ->  JSON komple bozuk, `json_decode` null
 *    İkinci durumda schema bloğu müşterinin sayfasına SESSİZCE hiç basılmıyor,
 *    yani ürünün sattığı ana çıktı kayboluyordu. Aynı hata dört yazma yerinde
 *    birden vardı; en pahalısı `_okami_last_known_good`: eklentinin ÇEVRİMDIŞI
 *    geri dönüş kolu (müşteri Okami'ye erişemediğinde tek çaresi) kalıcı olarak
 *    ölüyordu ve editör kutusu buna rağmen "Geri donus noktasi: var" yazıp
 *    düğmeyi aktif gösteriyordu.
 *
 * ⚠️ BAYRAKLAR TEK BAŞINA YETMEZ. `JSON_UNESCAPED_UNICODE |
 *    JSON_UNESCAPED_SLASHES` yalnız `Ö` ve `\/` üretimini durduruyor;
 *    `\n`, `\"` ve `\\` hâlâ üretiliyor. Düzeltmenin taşıyıcı parçası
 *    `wp_slash`. Bu yüzden aşağıdaki senaryolar tırnak, ters bölü ve satır
 *    sonu İÇEREN veriyle koşuyor: yalnız Türkçe karakterle test etseydik
 *    bayrakları koyup `wp_slash`ı silen bir mutasyon YEŞİL geçerdi.
 *
 * ⚠️ NEDEN GERÇEK PHP: hata iki satırın BİRLEŞİMİNDE. Metin taraması
 *    "wp_slash var mı" diye bakabilirdi ama o, düzeltmenin doğru yerde
 *    olduğunu değil, dosyada geçtiğini ölçerdi.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';

import { HASH, phpYok, studioCalistir } from './helpers/wpPhp.js';

/** Bozulmayı görünür kılan içerik: Türkçe + çift tırnak + ters bölü + satır sonu. */
const ZOR_SEO = {
  title: 'Öz "Çağrı" Kombi Servisi',
  description: 'Çağrı merkezi: 7/24 açık.\nAdres: Bahçe\\Sokak No:3',
  canonical: 'https://example.com/kombi-servisi',
  schema: {
    '@context': 'https://schema.org',
    '@type': 'LocalBusiness',
    name: 'Öz "Çağrı" Kombi',
    description: 'Şişli ve çevresi.\nHafta içi 09:00-18:00',
    areaServed: ['Şişli', 'Beşiktaş'],
  },
};

/** `okami_rest_apply` çağıran senaryo. */
function teslimSenaryosu(postId = 11) {
  return `
$GLOBALS['META'][${postId}] = array(
    '_okami_title'  => 'Onceki baslik',
    '_okami_schema' => '{"@type":"Onceki"}',
);
$CIKTI['sonuc'] = calistir('okami_rest_apply', array(
    'postId' => ${postId}, 'tenantId' => 't1', 'documentId' => 'd1', 'revisionId' => 'r1',
    'manifestHash' => ${JSON.stringify(HASH)},
    'seo' => json_decode(${JSON.stringify(JSON.stringify(ZOR_SEO))}, true),
), 'nonce-slash-1');
$CIKTI['meta'] = $GLOBALS['META'][${postId}];
`;
}

test('⚠️⚠️ SCHEMA POST META\'DA BOZULMADAN DURUYOR (json_decode geri veriyor)', { skip: phpYok }, () => {
  const cikti = studioCalistir(teslimSenaryosu());
  assert.ok(cikti.sonuc.yanit, `beklenmeyen hata: ${JSON.stringify(cikti.sonuc)}`);

  const ham = cikti.meta._okami_schema;
  assert.ok(typeof ham === 'string' && ham !== '', 'schema hiç yazılmamış');

  /* ⚠️ ASIL İDDİA: yazılan şey GERİ OKUNABİLİYOR. Eski kodda burası null
     dönüyordu ve ön yüz (`wp_head`) bloğu sessizce hiç basmıyordu. */
  let geri = null;
  try { geri = JSON.parse(ham); } catch { geri = null; }
  assert.notEqual(geri, null, `schema JSON olarak geri okunamıyor: ${ham}`);
  assert.deepEqual(geri, ZOR_SEO.schema, 'schema içeriği yazarken değişmiş');
});

test('⚠️ Türkçe karakterler `u00d6` biçimine dönüşmüyor', { skip: phpYok }, () => {
  const cikti = studioCalistir(teslimSenaryosu());
  const ham = cikti.meta._okami_schema;

  // ⚠️ Tırnaklar JSON içinde HAKLI OLARAK kaçışlı (`\"`); iddia Türkçe
  //    harflerin ham durduğu, kaçışın hiç olmadığı değil.
  assert.match(ham, /Şişli/, `Türkçe karakter kaybolmuş: ${ham}`);
  assert.match(ham, /Öz \\"Çağrı\\" Kombi/, `Türkçe karakter kaybolmuş: ${ham}`);
  // Ters bölüsü silinmiş bir `Ö` kaçışının imzası: düz "u00XX" dizisi.
  assert.doesNotMatch(ham, /u00[0-9a-f]{2}/i, `unicode kaçışının ters bölüsü silinmiş: ${ham}`);
});

test('⚠️ düz metin alanları da bozulmadan yazılıyor (ters bölü ve satır sonu)', { skip: phpYok }, () => {
  const cikti = studioCalistir(teslimSenaryosu());
  /* `sanitize_text_field` taklidi satır sonunu kırpmıyor; buradaki soru
     "yazma yolu ters bölüyü yiyor mu". Ters bölü giderse adres yanlış
     yayınlanır ve bunu kimse fark etmez. */
  assert.match(cikti.meta._okami_description, /Bahçe\\Sokak/,
    `ters bölü silinmiş: ${cikti.meta._okami_description}`);
});

test('⚠️⚠️ GERİ DÖNÜŞ NOKTASI (last-known-good) OKUNABİLİR KALIYOR', { skip: phpYok }, () => {
  /* Teslim sırasında yazılan yedek `json_decode` edilemezse eklentinin
     çevrimdışı geri alma kolu ÖLÜR: `okami_read_last_known_good` null döner,
     REST 409 verir, AJAX düğmesi hata basar. Ve bu, tam da müşterinin Okami'ye
     erişemediği anda ortaya çıkar. */
  const cikti = studioCalistir(`
$GLOBALS['META'][12] = array(
    '_okami_title'       => 'Öz "Çağrı" Kombi',
    '_okami_description' => 'Bahçe\\\\Sokak No:3',
);
$CIKTI['sonuc'] = calistir('okami_rest_apply', array(
    'postId' => 12, 'tenantId' => 't1', 'documentId' => 'd1', 'revisionId' => 'r1',
    'manifestHash' => ${JSON.stringify(HASH)},
    'seo' => array('title' => 'Yeni baslik'),
), 'nonce-slash-lkg');
$CIKTI['meta'] = $GLOBALS['META'][12];
$CIKTI['okunan'] = okami_read_last_known_good(12);
`);

  assert.ok(cikti.sonuc.yanit, `beklenmeyen hata: ${JSON.stringify(cikti.sonuc)}`);
  assert.ok(cikti.okunan && typeof cikti.okunan === 'object',
    `yedek geri okunamıyor, çevrimdışı geri alma ölü: ${cikti.meta._okami_last_known_good}`);
  assert.equal(cikti.okunan.title, 'Öz "Çağrı" Kombi', 'yedekteki başlık bozulmuş');
  assert.equal(cikti.okunan.description, 'Bahçe\\Sokak No:3', 'yedekteki ters bölü silinmiş');
});

test('⚠️⚠️ GERİ ALMA yedeği BOZMADAN geri yazıyor', { skip: phpYok }, () => {
  /* Yedek doğru yazılsa bile geri yazma yolu `wp_slash` kullanmazsa aynı
     bozulma bu kez GERİ ALMA sırasında oluyordu: emniyet kolunun kendisi
     içeriği bozuyordu. */
  const yedek = { title: 'Öz "Çağrı" Kombi', schema: '{"@type":"LocalBusiness","name":"Öz \\"Çağrı\\""}' };
  const cikti = studioCalistir(`
$GLOBALS['META'][13] = array(
    '_okami_title'           => 'KOTU BASLIK',
    '_okami_last_known_good' => ${JSON.stringify(JSON.stringify(yedek))},
);
$CIKTI['sonuc'] = calistir('okami_rest_rollback', array(
    'postId' => 13, 'tenantId' => 't1', 'documentId' => 'd1', 'revisionId' => 'r1',
    'manifestHash' => ${JSON.stringify(HASH)},
), 'nonce-slash-rb');
$CIKTI['meta'] = $GLOBALS['META'][13];
`);

  assert.ok(cikti.sonuc.yanit, `beklenmeyen hata: ${JSON.stringify(cikti.sonuc)}`);
  assert.equal(cikti.sonuc.yanit.appliedSource, 'last_known_good');
  assert.equal(cikti.meta._okami_title, 'Öz "Çağrı" Kombi', 'geri yazılan başlık bozulmuş');

  let geri = null;
  try { geri = JSON.parse(cikti.meta._okami_schema); } catch { geri = null; }
  assert.notEqual(geri, null, `geri alma bozuk schema yazdı: ${cikti.meta._okami_schema}`);
  assert.equal(geri.name, 'Öz "Çağrı"');
});

test('⚠️ AJAX geri alma yolu REST ile AYNI sonucu veriyor (iki yol ayrışmasın)', { skip: phpYok }, () => {
  /* İki geri alma yolu var (imzalı REST ve yönetici AJAX'ı) ve ikisi de aynı
     yedeği yazıyor. Biri düzeltilip diğeri unutulsaydı belirti "bazen
     bozuluyor" olurdu; o da en zor bulunan belirti türü. */
  // ⚠️ Ters bölü ŞART: bozulmayı yalnız o görünür kılıyor (mutasyon denendi,
  //    ters bölüsüz metinde `stripslashes` kimlik fonksiyonu ve test yeşil kalıyordu).
  const yedek = { title: 'Öz "Çağrı" Kombi \\ Şişli' };
  const cikti = studioCalistir(`
$GLOBALS['META'][14] = array(
    '_okami_title'           => 'KOTU BASLIK',
    '_okami_last_known_good' => ${JSON.stringify(JSON.stringify(yedek))},
);
$_POST = array('post_id' => 14, 'okami_action' => 'rollback');
okami_ajax_studio_action();
$CIKTI['meta'] = $GLOBALS['META'][14];
`);

  assert.equal(cikti.meta._okami_title, 'Öz "Çağrı" Kombi \\ Şişli', 'AJAX yolu başlığı bozmuş');
});

test('⚠️⚠️ EDİTÖR GÖSTERGESİ ÇÖZÜLEBİLİR YEDEĞE BAKIYOR (bozuksa "yok" der)', { skip: phpYok }, () => {
  /* Ölçülen kusur: gösterge ham dizeye bakıyordu, uygulayan kod ise
     `json_decode` sonucuna. Bozuk yedekte ekran "var" diyor, düğme aktif
     görünüyor, basınca 409 geliyordu. Gösterge yalan söylememeli. */
  const cikti = studioCalistir(`
$GLOBALS['META'][15] = array('_okami_last_known_good' => '{"title":"yarim');
ob_start();
okami_studio_metabox((object) array('ID' => 15));
$CIKTI['bozuk_ekran'] = ob_get_clean();

$GLOBALS['META'][16] = array('_okami_last_known_good' => '{"title":"tam"}');
ob_start();
okami_studio_metabox((object) array('ID' => 16));
$CIKTI['saglam_ekran'] = ob_get_clean();
`);

  assert.match(cikti.bozuk_ekran, /Geri donus noktasi: yok/,
    'bozuk yedek "var" diye gösteriliyor');
  assert.match(cikti.bozuk_ekran, /disabled/,
    'çalışmayacak geri alma düğmesi aktif gösteriliyor');
  assert.match(cikti.saglam_ekran, /Geri donus noktasi: var/,
    'sağlam yedek "yok" diye gösteriliyor');
});
