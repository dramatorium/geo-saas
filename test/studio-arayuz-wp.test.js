/**
 * Kapı 7 — Studio paneli + WordPress yardımcı editörü (yapısal testler).
 *
 * ⚠️ NEDEN METİN ÜZERİNDEN: WordPress çalıştıramıyoruz ve panel tarayıcıda
 *    koşuyor. Bu depodaki yerleşik kalıp da bu (bkz. test/frontend-smoke.test.js,
 *    test/tenant-route-guard.test.js): kaynağı okuyup SÖZLEŞMEYİ kilitliyoruz.
 *
 * ⚠️⚠️ EN KRİTİK İKİ SÖZ:
 *    1) Panelde "teslim edildi" ile "canlida" AYRI cümleler.
 *    2) Eklenti, başka bir SEO eklentisi aktifken YİNELENEN etiket üretmiyor
 *       ve onların verisine DOKUNMUYOR.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { panelKaynagi } from './helpers/panelKaynak.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const oku = (p) => readFileSync(path.join(ROOT, p), 'utf8');

/**
 * Yorumları eler.
 *
 * ⚠️ KAYNAK TARAYAN HER NÖBETÇİ BUNU KULLANMALI. Bir düzeltmeyi AÇIKLAYAN yorum,
 *    düzelttiği hatalı deseni ANMAK zorunda ("eskiden X yazıyordu"); yorumu da
 *    tarayan bir nöbetçi kendi açıklamasını hata sanar. Bu tuzağa bu turda iki
 *    kez düşüldü (worker robots ve panel "üretim sürüyor" metni).
 */
function yorumsuz(kaynak) {
  return kaynak.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/(^|\s)\/\/[^\n]*/g, ' ');
}

const WP_STUDIO = 'wp-plugin/geo-saas-injector/includes/okami-studio.php';
const WP_MAIN = 'wp-plugin/geo-saas-injector/geo-saas-injector.php';

// ───────────────────────── Panel ─────────────────────────

test('Studio ekranı panele bağlı (nav + ekran + wire)', () => {
  const app = panelKaynagi();
  assert.match(app, /data-screen="studio"/, 'gezinme bağlantısı yok');
  assert.match(app, /class="screen" data-screen="studio"/, 'ekran bölümü yok');
  assert.match(app, /function wireStudio\(/, 'kurulum fonksiyonu yok');
  assert.match(app, /wireStudio\(selectedTenantId\)/, 'ekran açılınca veri yüklenmiyor');
});

test('Studio uçları panelden çağrılıyor', () => {
  const app = panelKaynagi();
  for (const uc of [
    '/overview', '/documents', '/analyze', '/revisions', '/ai-draft',
    '/validate', '/submit', '/approve', '/deliver', '/verify', '/rollback', '/measure-impact',
  ]) {
    assert.ok(app.includes(uc), `Studio ucu panelde yok: ${uc}`);
  }
});

test('PANEL "TESLIM EDILDI" ile "CANLIDA"yı AYRI gösteriyor', () => {
  const app = panelKaynagi();
  assert.match(app, /Teslim edildi/, 'teslim durumu etiketi yok');
  assert.match(app, /Canlıda/, 'canlı durumu etiketi yok');
  // Teslim rozetinin açıklaması, canlı olmadığını AÇIKÇA söylemeli.
  assert.match(app, /Canlıda göründüğü HENÜZ doğrulanmadı/,
    'teslim ile canlı arasındaki fark kullanıcıya açıklanmıyor');
  // Teslim sonrası mesajda "yayınlandı" DENMEMELİ.
  assert.ok(!/Teslim edildi[^`'"]{0,40}yayinlandi/i.test(app), '"teslim = yayınlandı" ifadesi var');
});

test('PANEL etki durumunu dağıtım durumundan AYRI gösteriyor', () => {
  const app = panelKaynagi();
  assert.match(app, /Etki ölçülmedi/, 'ölçülmemiş etki rozeti yok');
  assert.match(app, /Etki bekliyor/);
  assert.match(app, /Etki ölçüldü/);
  // "Canlı = işe yaradı" yanılgısına karşı açıklama.
  assert.match(app, /nedensellik iddiası/i, 'nedensellik reddi panelde görünmüyor');
});

test('PANEL AI çıktısının onaysız yayınlanmadığını söylüyor', () => {
  const app = panelKaynagi();
  assert.match(app, /siz onaylamadan hiçbir yere yayınlanmaz/i);
  assert.match(app, /AI uretimi/, 'AI kaynaklı revision rozeti yok');
});

test('PANEL ölçülmemiş skoru "0" diye göstermiyor', () => {
  const app = panelKaynagi();
  assert.match(app, /Henüz ölçülmedi/, 'null skor için dürüst metin yok');
});

test('PANEL analiz motorunun bozuk olduğunu SESSİZCE geçmiyor', () => {
  const app = panelKaynagi();
  assert.match(app, /function studioMotorSagligi/);
  assert.match(app, /güvenilir değil/i);
  assert.match(app, /EKSİK tamamlandı/i);
});

test('PANEL kaydedilmemiş değişikliği uyarıyor', () => {
  const app = panelKaynagi();
  assert.match(app, /beforeunload/);
  assert.match(app, /Kaydedilmemiş değişiklik/);
});

test('PANEL boş ve hata durumlarını ayrı ele alıyor', () => {
  const app = panelKaynagi();
  assert.match(app, /function studioBosDurum/);
  assert.match(app, /function studioHataDurumu/);
  assert.match(app, /Tekrar dene/);
});

test('PANEL erişilebilirlik: sekmeler role/aria taşıyor', () => {
  const app = panelKaynagi();
  assert.match(app, /role="tablist"/);
  assert.match(app, /role="tabpanel"/);
  assert.match(app, /aria-selected=/);
  assert.match(app, /aria-busy="true"/, 'yükleniyor durumu okuyucuya bildirilmiyor');
});

test('PANEL kaynağında SÜS EMOJİSİ yok (tarayıcıya gidiyor)', () => {
  /* Kullanıcının kuralı: panel kaynağındaki yorumlar tarayıcıdan okunabiliyor,
     oraya emoji koyulmasın.
     ⚠️ KURAL "SÜS" EMOJİSİNE UYGULANIYOR, uyarı işaretine DEĞİL. `⚠` (U+26A0)
        bu depoda yerleşik bir işaret: mevcut panel parçalarında 237 kez
        geçiyor (00-cekirdek 79, 05-genel-bakis 113, 09-yonlendirme 45) ve
        backend dosyalarında da aynı kalıp var. Onu da yasaklayan bir nöbetçi,
        yeni dosyayı deponun geri kalanıyla ÇELİŞKİLİ bir kurala tabi tutar ve
        ilk çarptığında devre dışı bırakılır. Yakalamak istediğimiz şey
        kutlama/dekorasyon emojileri. */
  const kaynak = oku('panel/08-studio.js');
  const susEmoji = kaynak.match(/[\u{1F300}-\u{1FAFF}\u{1F900}-\u{1F9FF}\u{2705}\u{274C}\u{2728}]/gu);
  assert.equal(susEmoji, null, `panel kaynağında süs emojisi var: ${susEmoji && susEmoji.join(' ')}`);
});

// ───────────────────────── WordPress eklentisi ─────────────────────────

test('Studio yüzeyi ayrı dosyada ve ana dosyadan yükleniyor', () => {
  assert.ok(existsSync(path.join(ROOT, WP_STUDIO)), 'Studio dosyası yok');
  const main = oku(WP_MAIN);
  assert.match(main, /require_once plugin_dir_path\(__FILE__\) \. 'includes\/okami-studio\.php'/);
});

test('eklenti sürümü semver ile ARTTI', () => {
  const main = oku(WP_MAIN);
  const m = main.match(/Version:\s*([0-9]+)\.([0-9]+)\.([0-9]+)/);
  assert.ok(m, 'sürüm okunamadı');
  const [, major, minor] = m.map(Number);
  assert.equal(major, 1);
  assert.ok(minor >= 14, `minor sürüm artmamış: ${m[1]}.${m[2]}.${m[3]}`);
});

test('REST uçları PERMISSION CALLBACK taşıyor (public değil)', () => {
  const php = oku(WP_STUDIO);
  const rotalar = [...php.matchAll(/register_rest_route\('okami\/v1',\s*'([^']+)'/g)].map((m) => m[1]);
  assert.deepEqual(rotalar.sort(), ['/apply', '/health', '/rollback']);

  // Her register_rest_route bloğunda permission_callback olmalı ve
  // __return_true OLMAMALI.
  assert.equal((php.match(/'permission_callback'/g) || []).length, rotalar.length);
  assert.ok(!php.includes('__return_true'), 'permission_callback açık bırakılmış');
});

test('YAZMA uçları HMAC İMZASI doğruluyor', () => {
  const php = oku(WP_STUDIO);
  assert.match(php, /function okami_verify_signature/);
  // apply ve rollback imzayı doğrulamalı.
  for (const fn of ['okami_rest_apply', 'okami_rest_rollback']) {
    const govde = php.slice(php.indexOf(`function ${fn}`), php.indexOf(`function ${fn}`) + 2000);
    assert.match(govde, /okami_verify_signature/, `${fn} imza doğrulamıyor`);
  }
});

test('İMZA karşılaştırması SABİT ZAMANLI', () => {
  const php = oku(WP_STUDIO);
  assert.match(php, /hash_equals\(\$expected, \$signature\)/, 'imza === ile karşılaştırılıyor olabilir');
  assert.match(php, /hash_equals\(\$manifest_hash, \$hash\)/);
});

test('REPLAY koruması var ve nonce EN SONDA tüketiliyor', () => {
  const php = oku(WP_STUDIO);
  assert.match(php, /function okami_consume_nonce/);
  assert.match(php, /add_option\(\$key/, 'nonce tüketimi atomik değil');

  // Sıra denetimi: imza doğrulaması nonce tüketiminden ÖNCE gelmeli.
  const govde = php.slice(php.indexOf('function okami_verify_signature'));
  const imzaKonum = govde.indexOf('hash_equals($expected, $signature)');
  const nonceKonum = govde.indexOf('okami_consume_nonce($nonce)');
  assert.ok(imzaKonum > -1 && nonceKonum > -1);
  assert.ok(imzaKonum < nonceKonum,
    'nonce imzadan ÖNCE tüketiliyor; geçersiz istek meşru nonce yakabilir');
});

test('ZAMAN PENCERESİ uygulanıyor', () => {
  const php = oku(WP_STUDIO);
  assert.match(php, /OKAMI_TIMESTAMP_WINDOW/);
  assert.match(php, /abs\(time\(\) - \$timestamp\) > OKAMI_TIMESTAMP_WINDOW/);
});

test('ÇAKIŞMA: başka SEO eklentisi aktifken YİNELENEN etiket üretilmiyor', () => {
  const php = oku(WP_STUDIO);
  assert.match(php, /function okami_detect_seo_conflicts/);
  // wp_head çıktısı çakışmada erken dönmeli.
  const head = php.slice(php.indexOf("add_action('wp_head'"));
  // Çakışma kapısı ile `return;` arasında yorum + iz bırakan echo satırı var;
  // pencere ona göre.
  assert.match(head.slice(0, 1200), /if \(okami_detect_seo_conflicts\(\)\) \{[\s\S]{0,400}return;/,
    'çakışmada çıktı durdurulmuyor');
  // Başlık filtresi de aynı kapıyı uygulamalı.
  assert.match(php, /pre_get_document_title[\s\S]{0,300}okami_detect_seo_conflicts/);
});

test('ÇAKIŞMA: diğer eklentinin verisi SİLİNMİYOR/DEĞİŞTİRİLMİYOR', () => {
  const php = oku(WP_STUDIO);
  // Yalnız kendi `_okami_` önekli alanlarımıza yazıyoruz.
  const yazmalar = [...php.matchAll(/update_post_meta\([^,]+,\s*([^,]+),/g)].map((m) => m[1].trim());
  for (const hedef in yazmalar) {
    void hedef;
  }
  for (const hedef of yazmalar) {
    assert.ok(
      hedef.includes('OKAMI_META_PREFIX'),
      `Okami dışı post meta yazılıyor: ${hedef}`
    );
  }
  // Başka eklentinin seçeneklerine dokunulmamalı.
  assert.ok(!/delete_option\('(wpseo|rank_math|aioseo|seopress)/.test(php));
  assert.ok(!/deactivate_plugins\(/.test(php), 'başka eklentiyi devre dışı bırakma girişimi');
});

test('ÇAKIŞMA durumu kullanıcıya AÇIKÇA bildiriliyor', () => {
  const php = oku(WP_STUDIO);
  assert.match(php, /Baska bir SEO eklentisi aktif/);
  assert.match(php, /Okami su ciktilari DURDURDU/);
  assert.match(php, /Diger eklentinin verisine dokunulmadi/);
  assert.match(php, /function okami_suppressed_outputs/);
});

test('EDİTÖR PANELİ: nonce + yetki + autosave kapıları birlikte', () => {
  const php = oku(WP_STUDIO);
  assert.match(php, /wp_nonce_field\('okami_studio_save', 'okami_studio_nonce'\)/);
  const kaydet = php.slice(php.indexOf("add_action('save_post'"));
  assert.match(kaydet, /wp_verify_nonce/);
  assert.match(kaydet, /DOING_AUTOSAVE/);
  assert.match(kaydet, /current_user_can\('edit_post', \$post_id\)/);
});

test('EDİTÖR PANELİ Gutenberg ve klasik editörde görünür', () => {
  const php = oku(WP_STUDIO);
  assert.match(php, /add_meta_box\(\s*'okami_studio_box'/);
  assert.match(php, /array\('post', 'page'\)/);
});

test('ÇIKTI KAÇIŞLANIYOR (XSS)', () => {
  const php = oku(WP_STUDIO);
  // Ham echo edilen kullanıcı verisi olmamalı: esc_* kullanımı bekleniyor.
  assert.match(php, /esc_attr\(/);
  assert.match(php, /esc_html\(/);
  assert.match(php, /esc_url\(/);
  assert.match(php, /esc_textarea\(/);
  // JSON-LD çıktısında </script> kırılması ŞART.
  assert.match(php, /JSON_HEX_TAG/, 'JSON-LD içindeki </script> kırılmıyor');
});

test('⚠️⚠️ JSON-LD YAZAN HER YER kaçış kullanıyor (tek dosyaya bakmak yetmiyor)', () => {
  /* ⚠️⚠️ NÖBETÇİNİN KÖR NOKTASI (2026-08-22 denetim bulgusu). Üstteki test
     YALNIZ `okami-studio.php`ye bakıyordu ve "dosyada JSON_HEX_TAG geçiyor mu"
     diye soruyordu. Ana eklenti dosyasındaki `geo_saas_emit_nodes` bayraksızdı
     ve SUNUCUNUN KAÇIŞINI GERİ ALIYORDU: sunucu `<` `>` `&` karakterlerini
     `\u003c` diye saklıyor, eklenti `json_decode` ile geri açıp HAM basıyordu.
     Ölçüldü: şirket adında `</script>` geçen bir tenant'ın sayfasına
     `<img src=x onerror=...>` düşüyor, yani MÜŞTERİNİN alan adında saklı XSS.
     Doğru soru "dosyada bayrak geçiyor mu" değil, "JSON-LD yazan HER ÇAĞRI
     kaçış kullanıyor mu". */
  for (const dosya of [WP_STUDIO, WP_MAIN]) {
    const php = yorumsuz(oku(dosya));
    /* JSON-LD script bloğu yazan her `wp_json_encode` çağrısı kontrol ediliyor. */
    if (!php.includes('application/ld+json')) continue;
    /* ⚠️ YALNIZ JSON-LD BLOĞUNU KURAN ÇAĞRILAR. Naif bir "dosyadaki her
       `wp_json_encode`" taraması, Cloudflare hata gövdesini loglayan çağrıyı da
       yakalayıp sahte alarm veriyor (ölçüldü). Ölçüt: çağrı, `application/ld+json`
       dizgesinin 400 karakterlik komşuluğunda olsun. */
    for (const m of php.matchAll(/wp_json_encode\(([^;]*?)\)/g)) {
      const bayraklar = m[1];
      if (!/JSON_/.test(bayraklar)) continue;
      const pencere = php.slice(Math.max(0, m.index - 400), m.index + 400);
      if (!pencere.includes('application/ld+json')) continue;
      assert.ok(bayraklar.includes('JSON_HEX_TAG'),
        `${dosya}: JSON-LD kodlayan bir çağrıda JSON_HEX_TAG yok -> "</script>" kırılmıyor, `
        + `müşterinin sitesinde saklı XSS. Çağrı: wp_json_encode(${bayraklar.slice(0, 120)})`);
    }
  }
});

test('GEÇERSİZ JSON-LD yazılmıyor', () => {
  const php = oku(WP_STUDIO);
  assert.match(php, /json_decode\(\$seo\['schema'\][\s\S]{0,200}is_array\(\$decoded\)/,
    'schema JSON doğrulanmadan yazılıyor');
});

test('YAZI GÖVDESİNE dokunulmuyor', () => {
  const php = oku(WP_STUDIO);
  // wp_update_post / wp_insert_post ile içerik değiştirme YOK.
  assert.ok(!/wp_update_post\(/.test(php), 'connector yazı gövdesini değiştiriyor');
  assert.ok(!/wp_insert_post\(/.test(php));
});

test('SIR loga ya da çıktıya yazılmıyor', () => {
  const php = oku(WP_STUDIO);
  assert.ok(!/error_log\(/.test(php), 'connector loga yazıyor; sır sızma yüzeyi');

  /* ⚠️ SIRRIN DEĞERİ çıktıya girmemeli. Sırrın VAR OLUP OLMADIĞINI söylemek
     (yapılandırıldı / yapılandırılmadı) güvenli ve gerekli; sızdıran şey
     değerin kendisini basmaktır. Bu yüzden yasak kalıp "sırrı bir dizeye
     BİRLEŞTİRMEK" ya da "kaçışlayıp basmak". */
  assert.ok(!/\.\s*okami_shared_secret\(\)/.test(php), 'sır çıktıya birleştiriliyor');
  assert.ok(!/esc_(html|attr)\(\s*okami_shared_secret\(\)/.test(php), 'sır ekrana basılıyor');
  assert.ok(!/okami_shared_secret\(\)\s*\./.test(php), 'sır çıktıya birleştiriliyor');

  // Sağlık yanıtı yalnız BOOLEAN veriyor olmalı.
  assert.match(php, /'configured'\s*=>\s*okami_shared_secret\(\) !== ''/,
    'sağlık yanıtı sırrın kendisini taşıyor olabilir');
});

test('EDİTÖR EYLEMLERİ: diff ve geri alma düğmeleri var', () => {
  const php = oku(WP_STUDIO);
  assert.match(php, /data-okami-action="diff"/);
  assert.match(php, /data-okami-action="rollback"/);
  assert.match(php, /id="okami-studio-sonuc"/, 'sonuç kabı yok');
});

test('EDİTÖR AJAX ucu nonce + yetki denetliyor', () => {
  const php = oku(WP_STUDIO);
  assert.match(php, /add_action\('wp_ajax_okami_studio_action'/);
  const govde = php.slice(php.indexOf('function okami_ajax_studio_action'));
  assert.match(govde, /check_ajax_referer\('okami_studio_action', 'nonce'\)/);
  assert.match(govde, /current_user_can\('edit_post', \$post_id\)/);
  // `wp_ajax_nopriv_` KAYDI OLMAMALI: bu uç oturum açmamış kullanıcıya kapalı.
  assert.ok(!php.includes('wp_ajax_nopriv_okami_studio_action'),
    'editör eylemi oturumsuz kullanıcıya açık');
});

test('EDİTÖRDE ÇALIŞMAYAN DÜĞME YOK (Okami tarafı işler panele yönlendiriliyor)', () => {
  /* ⚠️ Eklentinin Okami'ye giden bir yolu yok; analiz/AI/onay burada taklit
     edilirse kullanıcı basar ve hiçbir şey olmaz. Çalışmayan düğme,
     olmayan düğmeden kötüdür. */
  const php = oku(WP_STUDIO);
  const eylemler = [...php.matchAll(/data-okami-action="([^"]+)"/g)].map((m) => m[1]);
  const yerelUygulanan = ['diff', 'rollback'];
  for (const eylem of eylemler) {
    assert.ok(yerelUygulanan.includes(eylem), `yerel karşılığı olmayan eylem düğmesi: ${eylem}`);
  }
  // Okami tarafı işler için panele bağlantı olmalı.
  assert.match(php, /Okami Studio panelini ac/);
  assert.match(php, /Bu ekranda taklit edilmiyor/);
});

test('EDİTÖR BETİĞİ yalnız yazı ekranlarında yükleniyor', () => {
  const php = oku(WP_STUDIO);
  assert.match(php, /admin_enqueue_scripts/);
  assert.match(php, /\$hook !== 'post\.php' && \$hook !== 'post-new\.php'/,
    'betik her admin sayfasında yükleniyor');
});

test('EDİTÖR BETİĞİ çıktıyı KAÇIŞLIYOR (AJAX yanıtı innerHTML"e gidiyor)', () => {
  const php = oku(WP_STUDIO);
  const js = php.slice(php.indexOf('function okami_editor_script'));
  assert.match(js, /function kacis\(/, 'istemci tarafı kaçış yok');
  // Alan adları ve değerler kaçışlanarak basılmalı.
  assert.match(js, /kacis\(x\.field\)/);
  assert.match(js, /kacis\(x\.before/);
  assert.match(js, /kacis\(x\.after/);
  assert.match(js, /kacis\(\(res && res\.data && res\.data\.message\)/);
});

test('LAST-KNOWN-GOOD saklanıyor ve rollback onu kullanıyor', () => {
  const php = oku(WP_STUDIO);
  assert.match(php, /last_known_good/);
  const rollback = php.slice(php.indexOf('function okami_rest_rollback'));
  assert.match(rollback, /last_known_good/);
  assert.match(rollback, /okami_no_lkg/, 'geri dönüş noktası yokken sessizce boş içerik basılabilir');
});

/* ═══════════ 08-17 CANLI HATA DUZELTMELERI ═══════════
   Uc hata da "hic calismadigi icin gorunmeyen" siniftandi: birim testleri
   geciyordu, lint temizdi, kod okununca dogru duruyordu. Kullanici panelde
   acinca ciktilar. Asagidakiler ucunu de kilitliyor. */

test("selectedTenantId ilk yuklemede atanmali (yan etkiye birakilmamali)", () => {
  /* ⚠️ CANLIDA OLCULDU: `primary` yalniz `wireOverviewData` icinde hesaplanip
     ekrana basiliyordu; `selectedTenantId` ise kullanici site secicisini ELLE
     degistirene kadar null kaliyordu. Ust cubukta site gorunurken Studio
     "Once bir site secin" basiyordu. */
  const veri = oku("panel/06-veri.js");
  assert.match(
    veri,
    /selectedTenantId = primary\.id/,
    "primary cozuldukten sonra selectedTenantId yazilmiyor; baska ekranlar site secilmedi sanir",
  );
});

test("wireStudio tenant kimligini kendisi cozebilmeli (sira bagimliligi yok)", () => {
  /* ⚠️ `selectedTenantId` baska bir ekranin ASENKRON yan etkisiyle doluyor.
     Derin baglantiyla /studio acilirsa ya da portfolyo henuz yuklenmemisse
     null gelir. Studio, baska ekranin ne zaman bittigine bagimli olmamali. */
  const app = panelKaynagi();
  assert.match(app, /async function wireStudio\(/, "wireStudio async olmali (portfolyo cekiyor)");
  const govde = app.slice(app.indexOf("async function wireStudio("), app.indexOf("async function wireStudio(") + 1500);
  assert.match(
    govde,
    /api\('\/api\/dashboard\/portfolio'\)/,
    "wireStudio, tid null geldiginde tenant kimligini kendisi cozmuyor",
  );
});

test("fark kutusu AI yolunda da acilmali ve blok ust uste binmemeli", () => {
  /* ⚠️ `#st-diff` varsayilan olarak `hidden`; onu kaldiran tek yer
     `studioDogrulamaGoster`di. AI Writer yolunda dogrulama GECTIGINDE o
     cagrilmiyordu; fark ve "Onayla" dugmesi DOM'a giriyor ama gorunmuyordu.
     ⚠️ Ayrica `insertAdjacentHTML` ust uste ekledigi icin ikinci calistirmada
        iki "Onayla" dugmesi olusuyordu. */
  const app = panelKaynagi();
  const bas = app.indexOf("async function studioIncelemeAkisi(");
  assert.ok(bas > -1, "studioIncelemeAkisi bulunamadi");
  const govde = app.slice(bas, bas + 1600);
  assert.match(
    govde,
    /classList\.remove\('hidden'\)/,
    "studioIncelemeAkisi fark kutusunu acmiyor; icerik DOM'da ama gorunmez",
  );
  assert.match(
    govde,
    /\[data-st-diff-blok\]'\)\?\.remove\(\)/,
    "onceki fark blogu silinmiyor; ikinci calistirmada dugmeler ikileniyor",
  );
  assert.match(app, /data-st-diff-blok/, "fark blogu isaretlenmemis");
});

test("api() govdesi CIFT stringlenmemeli (panelin tamami)", () => {
  /* ⚠️⚠️ CANLIDA OLCULDU (08-17). `api()` govdeyi KENDISI JSON.stringify ediyor.
     `panel/08-studio.js` ona zaten stringlenmis govde veriyordu; sunucuya nesne
     yerine JSON METNI gidiyor, `express.json()` strict kipte ust duzey string
     kabul etmedigi icin HTTP 400 `entity.parse.failed` donuyordu. Studio'nun
     TUM yazma yuzeyi (12 cagri) bu yuzden sessizce oluydu.
     ⚠️ Kural yalniz `api()` icin: duz `fetch(...)` cagrilarinda JSON.stringify
        DOGRUDUR, cunku fetch ham govde bekler. Nobetci ikisini ayirt ediyor. */
  const app = panelKaynagi();
  const ihlaller = [];
  const isaret = "body: JSON.stringify";
  let i = app.indexOf(isaret);
  while (i !== -1) {
    // Geriye dogru bakip bu govdenin hangi cagriya ait oldugunu bul.
    const onceki = app.slice(Math.max(0, i - 600), i);
    const sonApi = onceki.search(/\bapi\((?![\s\S]*\bapi\()/);
    const sonFetch = onceki.search(/\bfetch\((?![\s\S]*\bfetch\()/);
    if (sonApi > sonFetch) {
      const satir = app.slice(0, i).split("\n").length;
      ihlaller.push(`app.js:${satir} -> ${app.slice(i, i + 70).split("\n")[0]}`);
    }
    i = app.indexOf(isaret, i + 1);
  }
  assert.deepEqual(
    ihlaller,
    [],
    "api() govdeyi kendisi stringliyor; nesne verilmeli. Ihlaller:\n" + ihlaller.join("\n"),
  );
});

test("OKUNAN her eklenti secenegi YAZILABILIR de olmali", () => {
  /* CANLIDA OLCULDU (08-17). `includes/okami-studio.php` paylasilan sirri
     `okami_connector_secret` secenegindEN OKUYORDU ama o secenegi YAZAN hicbir
     yer, ayar ekraninda da karsiligi yoktu. `okami_shared_secret()` her zaman
     bos donuyor, `okami_verify_signature` 403 `okami_not_configured` veriyordu:
     Studio'nun WordPress'e icerik basma yolu HIC yapilandirilamiyordu.
     Kod kendi aciklamasinda "panelden kopyalanip ayarlara yapistiriliyor"
     diyordu; yapistirilacak alan yoktu.
     Bu nobetci sinifi kapatiyor: eklentinin OKUDUGU her kendi secenegi, bir
     yerde YAZILABILIR olmali. Yazilamayan secenek = hic calismayan ozellik. */
  const dosyalar = [
    "wp-plugin/geo-saas-injector/geo-saas-injector.php",
    "wp-plugin/geo-saas-injector/includes/okami-studio.php",
    "wp-plugin/geo-saas-injector/includes/connector-v2/functions.php",
    "wp-plugin/geo-saas-injector/includes/connector-v2/class-okami-connector-client.php",
    "wp-plugin/geo-saas-injector/includes/connector-v2/class-okami-connector-manifest.php",
  ].filter((f) => existsSync(path.join(ROOT, f)));
  const tumu = dosyalar.map(oku).join("\n");

  // Sabit adlarin degerlerini coz: const AD = 'deger';  /  const AD = 'deger';
  const sabit = new Map();
  for (const m of tumu.matchAll(/(?:^|\s)const\s+([A-Z_][A-Z0-9_]*)\s*=\s*'([a-z0-9_]+)'\s*;/gm)) {
    sabit.set(m[1], m[2]);
  }
  for (const m of tumu.matchAll(/const\s+([A-Z_][A-Z0-9_]*)\s*=\s*'([a-z0-9_]+)'\s*;/g)) {
    sabit.set(m[1], m[2]);
  }

  const cozumle = (ham) => {
    const t = ham.trim();
    const duz = t.match(/^'([^']+)'$/);
    if (duz) return duz[1];
    const nitelikli = t.match(/^(?:self::|static::)?([A-Z_][A-Z0-9_]*)$/);
    if (nitelikli) return sabit.get(nitelikli[1]) || null;
    return null;
  };

  const topla = (re) => {
    const kume = new Set();
    for (const m of tumu.matchAll(re)) {
      const ad = cozumle(m[1]);
      if (ad) kume.add(ad);
    }
    return kume;
  };

  const okunan = topla(/get_option\(\s*([^,)]+)/g);
  const yazilan = new Set([
    ...topla(/update_option\(\s*([^,)]+)/g),
    ...topla(/add_option\(\s*([^,)]+)/g),
    ...topla(/delete_option\(\s*([^,)]+)/g),
  ]);

  // WordPress cekirdek secenekleri eklenti tarafindan yazilmaz, dogal olarak muaf.
  const CEKIRDEK = new Set([
    "blogname", "blogdescription", "siteurl", "home", "admin_email", "timezone_string",
    "date_format", "time_format", "start_of_week", "permalink_structure", "template",
    "stylesheet", "gmt_offset", "page_on_front", "show_on_front", "posts_per_page",
    "users_can_register", "default_role", "active_plugins",
  ]);

  const yazilamayan = [...okunan].filter((ad) => !CEKIRDEK.has(ad) && !yazilan.has(ad)).sort();

  assert.deepEqual(
    yazilamayan,
    [],
    "Eklenti bu secenekleri OKUYOR ama hicbir yerde YAZMIYOR; yapilandirilamayan ozellik demek:\n  " +
      yazilamayan.join("\n  "),
  );
});

test("Studio baglanti anahtari ayar ekranindan girilebiliyor", () => {
  /* Yukaridaki yapisal nobetcinin somut karsiligi: alan gercekten formda mi,
     sir ekrana BASILMIYOR mu, bos gonderim yanlislikla SILMIYOR mu. */
  const ana = oku("wp-plugin/geo-saas-injector/geo-saas-injector.php");

  assert.match(ana, /name="okami_studio_secret"/, "ayar alani formda yok");
  assert.match(ana, /update_option\(OKAMI_SECRET_OPTION/, "girilen anahtar kaydedilmiyor");

  // Sir ekrana basilmamali: alanin value"su SABIT bos olmali.
  const alan = ana.slice(ana.indexOf('name="okami_studio_secret"'));
  const ilkSatirlar = alan.slice(0, 400);
  assert.ok(
    !/value="<\?php[^>]*okami_shared_secret/.test(ilkSatirlar),
    "HMAC sirri sayfa kaynagina basiliyor; yalniz kayitli mi bilgisi gosterilmeli",
  );

  // Bos gonderim silmemeli: silme AYRI onay kutusuna bagli olmali.
  assert.match(ana, /okami_studio_secret_clear/, "silme icin ayri onay kutusu yok");
  const kayit = ana.slice(ana.indexOf("okami_studio_secret_clear"));
  assert.match(
    kayit.slice(0, 2000),
    /\$okami_secret_in !== ''/,
    "bos gonderim anahtari siliyor olabilir; yalniz dolu deger yazmali",
  );

  // Bicim denetimi olmali, yoksa sessizce budanmis sir imzayi hic tutturmaz.
  assert.match(kayit.slice(0, 2000), /preg_match\(/, "anahtar bicimi denetlenmiyor");
});

/* ═══════════ IMZA SOZLESMESI: NODE <-> PHP ═══════════
   Ayni sozlesme IKI DILDE iki kez yazilmis. Metin olarak esleyen bir test
   olmadan ayrisma sessizdir: her teslim 401 alir, belirti yalniz "auth_failed"
   olur ve arizanin imza dizisinde oldugu hicbir yerden anlasilmaz.
   08-17'de tam bu oldu: teslim govdesi tenantId/documentId/revisionId'yi
   MANIFEST ICINDE gonderiyordu, PHP ise UST DUZEY parametre okuyordu
   (`WP_REST_Request::get_param` ic ice bakmaz), ucu de bos dize sanildi ve
   WordPress teslim yolunun tamami olu kaldi. */

test("IMZA SOZLESMESI iki dilde ayni alan sirasini kullaniyor", () => {
  const js = oku("services/connectors/manifest.js");
  const php = oku(WP_STUDIO);

  // Node tarafi: canonicalString'in dondurdugu dizi.
  const jsBlok = js.slice(js.indexOf("export function canonicalString"));
  const jsDizi = jsBlok.slice(jsBlok.indexOf("return ["), jsBlok.indexOf("].join("));
  const jsAlanlar = [...jsDizi.matchAll(/String\((\w+)\s*\|\||`v\$\{(\w+)\}`/g)]
    .map((m) => m[1] || m[2])
    .filter(Boolean);

  // PHP tarafi: okami_verify_signature icindeki implode("\n", array(...)).
  const phpBlok = php.slice(php.indexOf("function okami_verify_signature"));
  // ⚠️ Kapanisi implode KONUMUNDAN SONRA ara: `));` bu bloktan ONCE de geciyor
  //    ve bastan aranirsa dilim bos kaliyor (once bu hataya dustum).
  const phpBas = phpBlok.indexOf('implode("\\n", array(');
  assert.notEqual(phpBas, -1, "php kanonik blogu bulunamadi (implode deseni degismis olabilir)");
  const phpDizi = phpBlok.slice(phpBas, phpBlok.indexOf("));", phpBas));
  const phpAlanlar = [...phpDizi.matchAll(/get_param\('(\w+)'\)|\$(\w+)|'(WORDPRESS)'|'(v1)'/g)]
    .map((m) => m[1] || m[2] || m[3] || m[4])
    .filter((a) => a !== "request");

  assert.equal(
    jsAlanlar.length,
    phpAlanlar.length,
    `kanonik dize alan SAYISI ayrismis: node=${jsAlanlar.length} php=${phpAlanlar.length}\n` +
      `  node: ${jsAlanlar.join(", ")}\n  php : ${phpAlanlar.join(", ")}`,
  );

  // Adlar birebir ayni yazilmiyor (MANIFEST_VERSION <-> 'v1', connectorType <-> 'WORDPRESS'),
  // ama SIRA ve KONUM ayni olmali. Ortak adlari konumlariyla kilitliyoruz.
  const ORTAK = ["tenantId", "documentId", "revisionId", "manifestHash", "timestamp", "nonce"];
  for (const ad of ORTAK) {
    const i = jsAlanlar.indexOf(ad);
    const j = phpAlanlar.findIndex((a) => a === ad || a === ad.replace(/([A-Z])/g, "_$1").toLowerCase());
    assert.notEqual(i, -1, `node kanonik dizesinde ${ad} yok`);
    assert.notEqual(j, -1, `php kanonik dizesinde ${ad} yok`);
    assert.equal(i, j, `${ad} iki dilde FARKLI konumda (node=${i}, php=${j}); imza asla tutmaz`);
  }
});

test("WP teslim ve geri alma govdeleri PHP'nin OKUDUGU alanlari UST DUZEYDE tasiyor", () => {
  /* `WP_REST_Request::get_param` IC ICE BAKMAZ. Bu alanlar yalniz `manifest`
     nesnesinin icinde giderse PHP bos dize imzalar ve her istek 401 alir. */
  const php = oku(WP_STUDIO);
  const conn = oku("services/connectors/wordpressConnector.js");

  const phpBlok = php.slice(php.indexOf("function okami_verify_signature"));
  const okunanlar = [...phpBlok.slice(0, 1600).matchAll(/\$request->get_param\('(\w+)'\)/g)].map((m) => m[1]);
  assert.ok(okunanlar.length >= 3, "php imza dogrulamasi parametre okumuyor gorunuyor");

  for (const uc of ["deliver", "rollback"]) {
    const bas = conn.indexOf(`async ${uc}(`);
    assert.ok(bas > -1, `${uc} bulunamadi`);
    const govde = conn.slice(bas, bas + 2200);
    const eksik = okunanlar.filter((ad) => !new RegExp(`\\b${ad}[,:]`).test(govde));
    assert.deepEqual(
      eksik,
      [],
      `${uc} govdesi PHP'nin imza icin okudugu su alanlari UST DUZEYDE gondermiyor: ${eksik.join(", ")}`,
    );
  }
});

/* ═══════════ 08-17 PANEL DUZELTMELERI (karsit inceleme turu) ═══════════ */

test("SITE DEGISINCE Studio sifirlaniyor ve yeniden baglaniyor", () => {
  /* ⚠️ Site degistirmek yalniz `wireOverviewData()` cagiriyordu ve o
     fonksiyonun yeniden bagladigi ekranlar listesinde STUDIO YOKTU. Bes kutu da
     ONCEKI musterinin verisiyle ekranda kaliyor, ust cubukta YENI site
     yaziyordu; acik dokumanin dugmeleri de closure'daki ESKI tenant kimligine
     bagliydi, yani "Hedefe teslim et" onceki musterinin sitesine basiyordu. */
  const app = panelKaynagi();
  assert.match(app, /function studioTenantDegisti\(/, "tenant degisimi yardimcisi yok");
  assert.match(app, /function studioSifirla\(/, "sifirlayici yok");

  // Iki tenant degisim noktasinin IKISI de haber vermeli.
  const veri = oku("panel/06-veri.js");
  const genel = oku("panel/05-genel-bakis.js");
  assert.match(veri, /studioTenantDegisti\(id\)/, "portfolyo satirindan haber verilmiyor");
  assert.match(genel, /studioTenantDegisti\(yeni\)/, "site secicisinden haber verilmiyor");

  // Sifirlayici bes kabin HEPSINI temizlemeli; biri unutulursa bayat veri kalir.
  const govde = app.slice(app.indexOf("function studioSifirla("), app.indexOf("function studioSifirla(") + 900);
  for (const id of ["studio-overview", "studio-docs", "studio-brand", "studio-install", "studio-detail"]) {
    assert.ok(govde.includes(id), `sifirlayici ${id} kabini temizlemiyor`);
  }
});

test("AI yoklamasi NESIL kontrollu (yanlis dokumana onay dugmesi basmiyor)", () => {
  /* ⚠️ Dongu 60 saniye boyunca calisip bittiginde `#st-diff` kabini TAZE ariyor.
     Kullanici bu sure icinde baska bir dokumana gecerse A'nin farki ve onay
     dugmesi B'nin ekranina basiliyor, dinleyici de A'nin revision'ini
     onayliyordu: kullanici B'ye bakarken A'yi dagitim kapisindan geciriyordu. */
  const app = panelKaynagi();
  const bas = app.indexOf("async function studioAiUret(");
  assert.ok(bas > -1, "studioAiUret bulunamadi");
  /* ⚠️ Pencere SABİT DEĞİL, fonksiyon SINIRINA göre: sabit karakter penceresi,
     fonksiyona bir yorum eklenince doğru kodu "eksik" sanıyor (bugün iki kez
     oldu). Sonraki `async function` bildirimine kadar okuyoruz. */
  const sonrakiFn = app.indexOf('\nasync function ', bas + 10);
  const govde = app.slice(bas, sonrakiFn === -1 ? bas + 6000 : sonrakiFn);
  assert.match(govde, /studioAiNesil/, "nesil sayaci kullanilmiyor");
  assert.match(govde, /studioDurum\.documentId === documentId/, "acik dokuman kontrolu yok");
  assert.ok(
    (govde.match(/gecerliMi\(\)/g) || []).length >= 2,
    "gecerlilik en az iki yerde (tur basinda ve yazimdan once) sorulmali",
  );
});

test("KESIF dugmeleri BOS DURUMDA da basiliyor", () => {
  /* ⚠️ Kesif dugmeleri yalniz DOLU listenin baslik satirinda basiliyordu; bos
     durumda tek secenek elle adres yazmakti. Oysa bos durum metni "WordPress
     baglantinizdan kesfedin" diyordu: kullaniciya yapamayacagi is tarif
     ediliyordu. Ustelik bu her musterinin ILK gordugu ekran. */
  const app = panelKaynagi();
  const bas = app.indexOf("async function studioDokumanlar(");
  const govde = app.slice(bas, app.indexOf("async function studioKesif("));
  const bosDal = govde.slice(govde.indexOf("if (!documents.length)"));
  assert.match(bosDal.slice(0, 600), /aracCubugu/, "bos durumda kesif arac cubugu basilmiyor");
  assert.match(govde, /const aracCubugu = /, "arac cubugu tek yerden uretilmiyor");
  assert.match(govde, /studio-kesif-sitemap/, "sitemap kesif dugmesi yok");
});

test("KESIF ozeti liste cizildikten SONRA basiliyor", () => {
  /* ⚠️ Ozet once yaziliyor, hemen ardindan `studioDokumanlar` ilk `await`inden
     ONCE senkron olarak kabin tamamini eziyordu. Ozet tek kare boyanmadan yok
     oluyor, kullanici hicbir sey gormuyor ve dugmenin bozuk oldugunu
     dusunuyordu. Basari sessiz, hata gorunur: tam tersi. */
  const app = panelKaynagi();
  const bas = app.indexOf("async function studioKesif(");
  const govde = app.slice(bas, bas + 2000);
  assert.match(govde, /await studioDokumanlar\(tid\)/, "liste beklenmeden ozet basiliyor");
  const sira = govde.indexOf("await studioDokumanlar(tid)") < govde.indexOf("tazeKutu");
  assert.ok(sira, "ozet listeden ONCE basiliyor; tek kare bile gorunmez");
});

test("YENI HEDEF acik dokumanin teslim secicisine dusuyor", () => {
  /* ⚠️ `studioDurum.hedefler` yalniz `studioDokumanAc` icinde doluyor. Hedef
     eklendikten sonra sadece kurulum listesi tazeleniyordu: secici bos kaliyor
     ve "Hedefe teslim et" her seferinde "Dagitim hedefi secin." diyordu. */
  const app = panelKaynagi();
  const bas = app.indexOf("async function studioHedefEkle(");
  const govde = app.slice(bas, bas + 1400);
  assert.match(govde, /studioDokumanAc\(tid, studioDurum\.documentId\)/, "acik dokuman tazelenmiyor");
});

test("HATA bildirimleri toast'in BILDIGI turu kullaniyor", () => {
  /* ⚠️ `toast()` yalniz 'error' ve 'ok' biliyor; Studio 20 yerde 'err'
     yaziyordu ve hepsi notr griye dusuyordu. Yani Studio'da kirmizi hata
     sinyali diye bir sey yoktu: "teslim edilemedi" ile "kuyruga alindi" ayni
     renkte gorunuyordu. */
  const app = panelKaynagi();
  const cekirdek = oku("panel/00-cekirdek.js");
  const bilinen = [...cekirdek.matchAll(/kind === '(\w+)'/g)].map((m) => m[1]);
  assert.ok(bilinen.length >= 2, "toast() tur listesi okunamadi");

  const kullanilan = new Set();
  for (const m of app.matchAll(/toast\([^;]*?,\s*'(\w+)'\s*\)/g)) kullanilan.add(m[1]);
  const tanimsiz = [...kullanilan].filter((t) => t !== "info" && !bilinen.includes(t));
  assert.deepEqual(
    tanimsiz,
    [],
    `toast() bu turleri BILMIYOR, sessizce notr griye duserler: ${tanimsiz.join(", ")}`,
  );
});

test("KIRLI FORM bayragi panel yeniden cizilince takilmiyor", () => {
  /* ⚠️ Panel yeniden cizilince (`Geri` dugmesi, "Yeni site ekle") form dugumleri
     yok oluyor ama `temizForm` eski JSON'u tutuyordu: karsilastirma hep FARKLI
     cikip bayrak KALICI takiliyordu. Sonuc: hicbir sey degistirmemis kullaniciya
     "degisiklikleriniz kaybolabilir" uyarisi ve her "Ac" tiklamasinda yanlis
     onay istemi (Iptal denirse dokuman hic acilmiyor). */
  const app = panelKaynagi();
  const bas = app.indexOf("function studioKirliMi(");
  const govde = app.slice(bas, bas + 1400);
  assert.match(govde, /getElementById\('st-title'\)/, "form DOM'da mi diye bakilmiyor");
  assert.match(govde, /studioDurum\.temizForm = null/, "bayrak temizlenmiyor");
});

test("OG GORSEL adresi CSS url() icine ham gitmiyor", () => {
  /* ⚠️ `esc()` bu baglamda KORUMAZ: tek tirnagi `&#39;` yapiyor, HTML cozucusu
     onu geri `'` haline getiriyor ve deger CSS `url()` icinden kacabiliyor.
     Olculdu: hazirlanmis bir adres onizleme kutusunu tum ekrani kaplayan bir
     katmana ceviriyordu. XSS degil ama ayni workspace'teki bir uye baskasinin
     ekranini bozabiliyor ve disariya "bu kullanici bu dokumani acti" sinyali
     gonderebiliyordu. Ders: esc() HER YERDE yetmez. */
  const app = panelKaynagi();
  assert.ok(
    !/background-image:url\('\$\{esc\(/.test(app),
    "og gorsel adresi yalniz esc() ile CSS url() icine yaziliyor",
  );
  assert.match(app, /function studioArkaplanStili\(/, "guvenli arkaplan yardimcisi yok");
  const govde = app.slice(app.indexOf("function studioArkaplanStili("), app.indexOf("function studioArkaplanStili(") + 900);
  assert.match(govde, /\^https\?:/, "protokol beyaz listesi yok");
  assert.match(govde, /encodeURI\(/, "adres kodlanmiyor");
});

test("ATLANAN IS kullaniciya bildiriliyor (sonsuz 'uretim suruyor' yok)", () => {
  /* ⚠️ Panel yalniz revision listesini yokluyordu. Is kota dolu diye ATLANIRSA
     kuyrukta `{skipped}` ile BASARIYLA bitiyor ve yeni revision HIC olusmuyor;
     panel 20 tur bosa bakip "Uretim hala suruyor" yaziyordu, yani asla
     gorunmeyecek bir sey icin. Izleyici kaydinda `skipCode`/`skipReason` zaten
     yaziliydi, panel onlari hic okumuyordu. */
  const app = panelKaynagi();
  const bas = app.indexOf("async function studioAiUret(");
  const govde = app.slice(bas, bas + 5000);

  assert.match(govde, /trackerId/, "kuyruk yanitindaki izleyici kimligi alinmiyor");
  assert.match(govde, /\/jobs\/\$\{encodeURIComponent\(izleyiciId\)\}/, "is durumu ucu yoklanmiyor");
  assert.match(govde, /'SKIPPED'/, "atlanan is durumu okunmuyor");
  assert.match(govde, /skipReason/, "atlama gerekcesi kullaniciya gosterilmiyor");

  // Sure dolumunda ARTIK kesin konusmuyoruz: "hala suruyor" bir iddiaydi.
  assert.ok(
    !/Uretim hala suruyor/.test(yorumsuz(app)),
    "sure dolunca hala 'uretim suruyor' deniyor; bilmedigimiz seyi iddia etmemeliyiz",
  );

  // Uc gercekten var mi (rota + denetleyici).
  const rt = oku("routes/studio.js");
  assert.match(rt, /jobs\/:trackerId/, "is durumu rotasi yok");
  const ctrl = oku("controllers/studioController.js");
  assert.match(ctrl, /export async function getStudioJobStatus/, "is durumu denetleyicisi yok");
  const fn = ctrl.slice(ctrl.indexOf("export async function getStudioJobStatus"));
  assert.ok(
    !/errorLog/.test(fn.slice(0, 800)),
    "errorLog istemciye veriliyor; o kolon hata kanali, dahili ayrinti tasiyabilir",
  );
});

test("BASLIGA AYNI CUMLE ust uste eklenmiyor (textContent += yasak)", () => {
  /* ⚠️ Olculdu: `olcumKapsami()` NULL dondugunde ust dallarin hicbiri
     `textContent`i ATMIYOR ve `+=` her turda bir kez daha ekliyordu. Dorduncu
     turda baslik "... · otomatik tarama yok ... (×4)" oluyordu. `kapsam === null`
     iki halde: insights ucu patladi (429 en sik sebep) ya da eski metrikte
     per-engine kirilimi yok. `otomatikAiTaramasi: false` FREE planin KENDISINDE,
     yani en kalabalik segment.
     ⚠️ Panelin TAMAMINDA `textContent +=` / `innerHTML +=` yasak: bu desen
        idempotan degil ve her yeniden cizimde birikiyor. */
  const app = panelKaynagi();
  const kod = yorumsuz(app);
  const birikenler = [...kod.matchAll(/(\w+(?:\.\w+)*)\.(textContent|innerHTML)\s*\+=/g)].map((m) => m[0]);
  assert.deepEqual(
    birikenler,
    [],
    'bu yazimlar her yeniden cizimde birikiyor, tek yazima cevrilmeli:\n  ' + birikenler.join('\n  '),
  );
});

test("STUDIO panelin TASARIM DILINI kullaniyor (sol menu + sistem siniflari)", () => {
  /* ⚠️⚠️ 08-17'de kullanici bildirdi: "Studio layoutu cok kotu, panelin tasarim
     dili ile uyusmuyor". Olculdu ve haklıydi: ekranin 1333 sinifindan yalniz
     2'si panelin 191 sinifllik bilesen sistemindendi (%0), oysa Ayarlar ekrani
     %41 kullaniyor. Ustelik Studio KOYU tema icin sabit renklerle yazilmisti
     (`text-white`, `bg-white/5`) ama panelin VARSAYILAN temasi ACIK: 53 renk
     sinifindan 36'sinin acik tema karsiligi yoktu.
     Bu nobetci uc seyi kilitliyor: yapinin AI Gorunurluk ile ayni olmasi,
     sistem sinifi oraninin dusmemesi ve karsiligi olmayan renk eklenmemesi. */
  const genel = oku("panel/05-genel-bakis.js");

  // 1) Yapi: sol menu + sag icerik, AI Gorunurluk ile AYNI sozlesme.
  /* ⚠️ Capa EKRAN BOLUMU olmali: `data-screen="studio"` once NAV baglantilarinda
     geciyor (ust cubuk ve kenar cubugu), yani duz `indexOf` yanlis yerden
     kesiyor ve nobetci dogru kodu "eksik" saniyor. */
  const studioBas = genel.indexOf('<section class="screen" data-screen="studio"');
  assert.notEqual(studioBas, -1, "Studio ekran bolumu bulunamadi");
  const studioEkran = genel.slice(studioBas, genel.indexOf('<section class="screen" data-screen="visibility"'));
  assert.match(studioEkran, /vis-layout/, "Studio sol menu duzenini kullanmiyor");
  assert.match(studioEkran, /aside class="subnav"/, "sol menu yok");
  assert.ok(
    (studioEkran.match(/class="vis-sub"/g) || []).length >= 3,
    "sag icerik panellere ayrilmamis",
  );
  // Ilk panel acik, kalanlar hidden olmali; aksi halde ekran bos acilir.
  const ilkPanel = studioEkran.slice(studioEkran.indexOf('class="vis-sub"'), studioEkran.indexOf('class="vis-sub"') + 60);
  assert.ok(!/hidden/.test(ilkPanel), "ilk vis-sub hidden; ekran bos acilir");

  // 2) Sistem sinifi orani dusmesin.
  const app = panelKaynagi();
  const bas = app.indexOf("async function wireStudio(");
  const studioKaynak = oku("panel/08-studio.js");
  const SISTEM = ["card", "card-h", "badge", "chip", "field", "btn", "tiny", "sub"];
  const sistemKullanimi = SISTEM.reduce(
    (t, k) => t + (studioKaynak.match(new RegExp(`class="[^"]*\\b${k}\\b`, "g")) || []).length, 0);
  assert.ok(
    sistemKullanimi >= 60,
    `Studio sistem siniflarini yeterince kullanmiyor (${sistemKullanimi} kullanim); tasarim dili yeniden ayrisiyor`,
  );

  // 3) Acik tema karsiligi OLMAYAN sabit renk eklenmesin.
  const kabuk = oku("public/app.html");
  /* Kapsam SECICI bazinda cikariliyor, kural bazinda degil. Iki tuzak var:
       1) `.bg-white\/5` gibi KACISLI adlar. Karakter sinifina ters bolu
          eklenmezse desen adin ortasinda durur ve sinif "tanimsiz" sanilir.
       2) VIRGULLU secici listesi: `.a, .b { }` icinde yalnizca `{`'in hemen
          solundaki ad yakalanir, oncekiler kacar. Bu yuzden once `{`'a gore
          bolunup SECICI parcasinin tamami taraniyor. */
  const tanimli = new Set();
  for (const parca of kabuk.split("{")) {
    const secici = parca.slice(parca.lastIndexOf("}") + 1);
    for (const [, ad] of secici.matchAll(/\.((?:[a-z0-9_-]|\\.)+)/gi)) tanimli.add(ad.replace(/\\/g, ""));
  }
  /* ⚠️ Studio-kapsamli DESEN kurallari da kapsam sayilir. `app.html` icinde
     `.screen[data-screen="studio"] [class*="bg-amber-500/"]` gibi kurallar,
     sablon dizesi icinde kosullu kurulan ve tam-dize degisimiyle sokulemeyen
     renkleri tema jetonuna BAGLIYOR. Onlari "kapsamsiz" saymak, gercekte dogru
     calisan kodu hata gostermek olurdu.
     ⚠️ Ama bu bir MUAFIYET degil kapsam tanimi: yeni bir renk AILESI eklenirse
        (ornegin `bg-lime-500/10`) desen kurali olmadigi icin test yine kirilir. */
  const desenKapsami = [...kabuk.matchAll(/\[class\*="([a-z-]+-(?:\d+\/)?)"\]/g)].map((m) => m[1]);
  /* ⚠️ BATTANIYE MUAFIYET YOK. Once `/^(border|divide|bg)-(white|black)\//`
     yazilmisti; kapsam GERCEKTEN vardi ama kural sinif adini degil AILESINI
     muaf tutuyordu, yani yarin eklenecek karsiliksiz bir `bg-white/40` sessizce
     gecerdi. Kapsam artik yalnizca iki kaynaktan gelir: stil sayfasindaki
     gercek secici (`tanimli`) ya da Studio kapsamli DESEN kurali. */
  const desenliMi = (k) => desenKapsami.some((d) => k.startsWith(d));
  /* ⚠️ AILE LISTESI SABIT DEGIL. Once elle sayilmisti (gray|slate|emerald|...)
     ve o yuzden `text-lime-500` gibi LISTEDE OLMAYAN bir aile sessizce
     geciyordu; yani "yeni renk ailesi testi kirar" iddiasi yanlisti.
     Simdi sekle bakiliyor: <onek>-<ad>-<ton> her zaman renktir, artı adsiz
     `white`/`black`. Renk olmayan ama ayni sekle uyan uc yardimci disarida. */
  const RENK_DISI = new Set(["opacity", "x", "y"]);
  const RENK = (k) => {
    const m = /^(?:text|bg|border|divide|ring)-([a-z]+)(?:-\d{2,3})?(?:\/\d+)?$/.exec(k);
    if (!m) return false;
    if (RENK_DISI.has(m[1])) return false;
    return /-\d{2,3}(?:\/\d+)?$/.test(k) || m[1] === "white" || m[1] === "black";
  };
  const kapsamsiz = new Set();
  for (const m of studioKaynak.matchAll(/class="([^"]*)"/g)) {
    for (const k of m[1].split(/\s+/)) {
      if (!k || k.includes("$") || k.includes("{")) continue;
      const temiz = k.replace(/['"`]+$/, "");
      if (RENK(temiz) && !tanimli.has(temiz) && !desenliMi(temiz)) kapsamsiz.add(temiz);
    }
  }
  assert.deepEqual(
    [...kapsamsiz].sort(),
    [],
    "acik tema karsiligi OLMAYAN sabit renk sinifi:\n  " + [...kapsamsiz].sort().join("\n  ")
      + "\nTema jetonu kullan (--ink/--sub/--pos/--neg/--warn) ya da app.html'e tanim ekle.",
  );
});

test('STUDIO: SECICI ADLARI ASCII kaliyor (sinif/id Turkcelestirme kacagi)', () => {
  /* ⚠️⚠️ 08-17'de olculdu. Studio metinlerini Turkcelestiren toplu gecis, METIN
     sanip bir CSS SINIF adini da degistirmisti: `st-baslik` -> `st-başlık`.
     Stil sayfasi ASCII adi tanimladigi icin o sinif TAMAMEN STILSIZ kaldi;
     hicbir hata vermeden, sadece o baslik yanlis gorunuyordu. Ayni kaza bir
     `id` uzerinde olsaydi `getElementById` null donerdi ve ekranin o parcasi
     hic cizilmezdi.
     ⚠️ Kural dar tutuluyor: yalnizca SECICI adlari (class/id). Gorunen METIN
        elbette Turkce diakritikle yazilir, o zaten baska bir nobetci ile
        olculuyor. */
  const kaynak = oku('panel/08-studio.js');
  const TR = /[çğıöşüÇĞİÖŞÜ]/;

  const siniflar = new Set();
  for (const [, deger] of kaynak.matchAll(/class="([^"$]+)"/g)) {
    for (const k of deger.split(/\s+/)) if (k && TR.test(k)) siniflar.add(k);
  }
  assert.deepEqual([...siniflar], [], 'sinif adinda Turkce karakter var, stil sayfasi ASCII adi tanimliyor');

  const idler = new Set();
  for (const [, deger] of kaynak.matchAll(/id="([^"$]+)"/g)) if (TR.test(deger)) idler.add(deger);
  for (const [, deger] of kaynak.matchAll(/getElementById\(['"]([^'"]+)/g)) if (TR.test(deger)) idler.add(deger);
  assert.deepEqual([...idler], [], 'id adinda Turkce karakter var, getElementById null doner ve o parca hic cizilmez');

  /* ⚠️ `data-*` OZNITELIK ADLARI da secici. Bunlar yazarken ve `querySelectorAll`
     ile ararken AYRI AYRI yaziliyor; biri Turkcelesip digeri kalirsa dinleyici
     hicbir dugmeye baglanmaz ve buton sessizce olu olur. Ikisi birden Turkcelesse
     bile depodaki diger tum `data-*` adlari ASCII, tek istisna birakmiyoruz. */
  const oznitelikler = new Set();
  for (const [, ad] of kaynak.matchAll(/\bdata-([\w\u00c0-\u024f-]+)\s*=/g)) if (TR.test(ad)) oznitelikler.add('data-' + ad);
  for (const [, ad] of kaynak.matchAll(/\[data-([\w\u00c0-\u024f-]+)\]/g)) if (TR.test(ad)) oznitelikler.add('data-' + ad);
  assert.deepEqual([...oznitelikler], [], 'data-* oznitelik adinda Turkce karakter var, yazan ve arayan taraf kolayca ayrisir');
});

test('STUDIO: DUGME VARYANTLARI gercekten tanimli (gorunmez dugme yok)', () => {
  /* ⚠️⚠️ 08-17'de EKRANDA olculdu. Studio dort dugmede `btn btn-solid`
     kullaniyordu ve `.okp` altinda BOYLE BIR SINIF YOK: dugmeler duz metin
     gibi ciziliyordu. Ayrica dokuz dugme ciplak `.btn` idi; `.okp .btn` yalniz
     OLCU veriyor (padding/radius/font), gorunumu varyant veriyor:
       .okp .btn-ink      koyu birincil
       .okp .btn-ghost-d  cerceveli ikincil
       .okp .btn-danger   tehlike
     Yani arka plani ve cercevesi olmayan, tiklanabilir oldugu anlasilmayan
     dugmeler uretiliyordu. Hicbir test kirilmiyordu cunku sinif ADI gecerliydi,
     yalnizca KARSILIGI yoktu.
     ⚠️ Nobetci varyantlari elle saymiyor, stil sayfasindan CIKARIYOR: yeni bir
        varyant eklenince liste kendiliginden buyur. */
  const kabuk = oku('public/app.html');
  const kaynak = oku('panel/08-studio.js');

  const tanimliVaryant = new Set(
    [...kabuk.matchAll(/\.okp\s+\.(btn-[a-z-]+)/g)].map((m) => m[1]),
  );
  assert.ok(tanimliVaryant.size >= 3, 'stil sayfasindan hic btn varyanti cikarilamadi, desen bozulmus');

  const gecersiz = new Set();
  const ciplak = [];
  for (const [, deger] of kaynak.matchAll(/<button[^>]*class="([^"$]*)"/g)) {
    const siniflar = deger.split(/\s+/).filter(Boolean);
    if (!siniflar.includes('btn')) continue;
    const varyantlar = siniflar.filter((k) => k.startsWith('btn-'));
    for (const v of varyantlar) if (!tanimliVaryant.has(v)) gecersiz.add(v);
    if (!varyantlar.length) ciplak.push(deger);
  }

  assert.deepEqual(
    [...gecersiz].sort(), [],
    'app.html .okp altinda KARSILIGI OLMAYAN dugme varyanti: ' + [...gecersiz].join(', '),
  );
  assert.deepEqual(
    ciplak, [],
    'varyantsiz .btn gorunmez olur (arka plan/cerceve yok). btn-ink / btn-ghost-d / btn-danger sec:\n  '
      + ciplak.join('\n  '),
  );
});

/* ═══════ "TEMIZ FORM" ANLIK GORUNTUSU: GONDERILEN GOVDE, TAZE OKUMA DEGIL ═══════
   ⚠️⚠️ OLCULMUS KUSUR. `studioRevisionOlustur` govdeyi `await`ten ONCE okuyor
      ama `temizForm`a `await`ten SONRA DOM'dan IKINCI bir taze okuma
      yaziyordu. Istek ucarken yazilan metin boylece "kaydedilmis" sayiliyordu:
      `beforeunload` uyarisi cikmiyor, sekme kapaninca son cumle sessizce
      gidiyor ve sunucudaki revision onu zaten icermiyor.
   ⚠️ Test DAVRANISSAL: sahte `api` cagrisi tam da `await` suresince kullanicinin
      yazmaya devam ettigini benzetiyor. Metin taramasi bu farki goremezdi. */
test("KIRLI FORM: kaydedilen anlik goruntu UCA GIDEN govde", async () => {
  const { calistir } = await import('./helpers/panelKaynak.js');
  let dom = { title: 'gonderilen', metaDescription: '' };
  const studioDurum = { temizForm: null };
  const izler = { govde: null, kirliGosterildi: 0 };

  const fn = calistir('async function studioRevisionOlustur(tid, documentId)', {
    studioFormOku: () => ({ ...dom }),
    studioDurum,
    api: async (_yol, secenek) => {
      izler.govde = secenek.body;
      // Istek ucarken kullanici yazmaya devam ediyor:
      dom = { title: 'gonderilen ve bir cumle daha', metaDescription: 'await sirasinda yazildi' };
      return { revision: { id: 'r1' }, validation: { passed: false, issues: [] } };
    },
    toast: () => {},
    studioKirliGoster: () => { izler.kirliGosterildi += 1; },
    studioDogrulamaGoster: () => {},
    studioIncelemeAkisi: () => {},
  });

  await fn('t1', 'd1');

  assert.equal(
    studioDurum.temizForm,
    JSON.stringify({ title: 'gonderilen', metaDescription: '' }),
    'temizForm DOM`dan taze okunuyor: istek ucarken yazilan metin "kaydedilmis" sayiliyor ve sessizce kayboluyor',
  );
  assert.equal(izler.kirliGosterildi, 1, 'kirli rozeti guncellenmiyor');
  assert.equal(izler.govde.seo.title, 'gonderilen', 'uca giden govde ile anlik goruntu ayristi');
});

test("KIRLI FORM: gonderimden sonra yazilan metin KIRLI sayiliyor (ters yon)", async () => {
  /* Duzeltmenin ikinci yarisi: anlik goruntu gonderilen govde oldugu icin,
     `await` sirasinda yazilan metin `studioKirliMi()` icin FARKLI cikmali,
     yoksa `beforeunload` uyarisi yine cikmaz. */
  const { calistir, fonksiyonKaynagi, panelKodu } = await import('./helpers/panelKaynak.js');
  let dom = { title: 'gonderilen' };
  const studioDurum = { temizForm: null };
  const fn = calistir('async function studioRevisionOlustur(tid, documentId)', {
    studioFormOku: () => ({ ...dom }),
    studioDurum,
    api: async () => { dom = { title: 'gonderilen + yeni' }; return { revision: { id: 'r1' }, validation: { passed: false } }; },
    toast: () => {},
    studioKirliGoster: () => {},
    studioDogrulamaGoster: () => {},
    studioIncelemeAkisi: () => {},
  });
  await fn('t1', 'd1');
  assert.notEqual(JSON.stringify(dom), studioDurum.temizForm,
    'ekrandaki metin "kaydedilmis" sayiliyor: sekme kapaninca son cumle sessizce gider');
  /* `studioKirliMi` bu karsilastirmayi gercekten yapiyor olmali; yapmasa
     yukaridaki iddia bir sey korumazdi. */
  const kirli = fonksiyonKaynagi('function studioKirliMi()', panelKodu());
  assert.match(kirli, /JSON\.stringify\(studioFormOku\(\)\) !== studioDurum\.temizForm/,
    'kirli karsilastirmasi degismis; bu testin dayanagi da gozden gecirilmeli');
});
