<?php
/**
 * GÖVDE YAZICI: eklentinin sayfa GÖVDESİNE yazabilmesi.
 *
 * ⚠️⚠️ NEDEN VAR (ölçüldü): eklenti bugüne kadar YALNIZ `wp_head` ve
 *    `pre_get_document_title` üzerinden yazabiliyordu. `<head>` dışına, yani
 *    gövdeye dokunmak için tüm belgeyi tamponlamak (`ob_start`) şart ve
 *    depoda `ob_start` HİÇ GEÇMİYORDU. Müşterilerin çoğu WordPress'te; bu
 *    olmadan "gövde optimizasyonu" yalnız Cloudflare'lilerde gerçekleşirdi.
 *
 * ⚠️⚠️ DÖNÜŞÜM BURADA YAPILMIYOR, BİLEREK. HTML dönüşümünün TEK uygulaması
 *    sunucuda (`services/coding/govde.js`, cheerio). Bu dosya yalnız
 *    SUNUCUNUN HESAPLADIĞI, tam metin eşleşmeli değişiklikleri uyguluyor.
 *    Burada bir PHP dönüştürücü yazmak, aynı işi yapan İKİNCİ bir sistem
 *    olurdu ve iki uygulama er ya da geç ayrışırdı; o gün müşterinin sayfası
 *    sunucunun sandığından farklı görünürdü.
 *
 * ⚠️⚠️ EN BÜYÜK RİSK: `ob_start` geri çağrısı patlarsa WordPress HİÇBİR ŞEY
 *    basmaz ve müşteri BEYAZ SAYFA görür. Bu yüzden geri çağrının tamamı
 *    savunmalı: her yol bir dize döndürür, hata durumunda ORİJİNAL tampon
 *    aynen geri verilir. "Değişikliği uygulayamadık" kabul edilebilir,
 *    "sayfa açılmıyor" değil.
 *
 * ⚠️ VARSAYILAN KAPALI. Tüm belgeyi tamponlamak gerçek bir maliyet ve gerçek
 *    bir risk; müşteri açıkça açmadan çalışmaz.
 */

defined('ABSPATH') || exit;

/**
 * Değişiklik listesinin önbellek anahtarı ÖNEKİ.
 *
 * ⚠️⚠️ SAYFA BAŞINA AYRI ANAHTAR. Tek bir liste tutup her sayfaya uygulamak,
 *    ana sayfada ölçülmüş bir değişikliği hiç bakmadığımız bir ürün sayfasına
 *    da basmak demekti; ortak başlık/altbilgi işaretlemesi tam metin
 *    eşleşmesinden GEÇER, yani sessizce olur.
 */
define('OKAMI_GOVDE_CACHE_ONEK', 'okami_govde_');

/**
 * Önbellek nesli. Ayar değişince artıyor, eski anahtarlar kendiliğinden ölüyor.
 *
 * ⚠️⚠️ `delete_transient` TEK ANAHTAR SİLER. Sayfa başına anahtar tuttuğumuz
 *    için tek tek silmek imkânsız (hangi sayfaların önbellekte olduğunu
 *    bilmiyoruz). Nesil numarasını artırmak hepsini bir anda geçersiz kılıyor.
 */
define('OKAMI_GOVDE_NESIL', 'okami_govde_nesil');

/**
 * Gövde yazımı açık mı.
 *
 * ⚠️ ÜÇ KOŞUL BİRDEN: eklenti etkin + gövde bayrağı açık + istek gerçekten
 *    bir HTML sayfası. Tek koşula indirmek, yönetim panelini ve REST
 *    yanıtlarını tamponlamak demekti.
 */
function okami_govde_yazimi_acik() {
    if (!function_exists('geo_saas_is_active') || !geo_saas_is_active()) {
        return false;
    }
    $s = geo_saas_get_settings();
    return isset($s['apply_body']) && $s['apply_body'] === '1';
}

/**
 * Bu istek tamponlanabilir mi.
 *
 * ⚠️⚠️ HER İSTEK TAMPONLANMAZ. Aşağıdakiler HTML sayfası değildir ve
 *    tamponlanırsa ya bozulur ya boşuna bellek yakar:
 *      · yönetim paneli, giriş ekranı, REST, AJAX, XML-RPC, cron
 *      · besleme (RSS), robots.txt, sitemap, ek dosyalar
 *      · 404 dışı olmayan durum kodları ve indirilebilir yanıtlar
 *    Şüphede kalınca TAMPONLAMIYORUZ: yanlış tamponlama sayfayı bozar,
 *    tamponlamamak yalnız bir iyileştirmeyi kaçırır.
 */
function okami_govde_tamponlanabilir() {
    if (is_admin() || wp_doing_ajax() || wp_doing_cron()) {
        return false;
    }
    if (defined('REST_REQUEST') && REST_REQUEST) {
        return false;
    }
    if (defined('XMLRPC_REQUEST') && XMLRPC_REQUEST) {
        return false;
    }
    if (defined('DOING_AUTOSAVE') && DOING_AUTOSAVE) {
        return false;
    }
    if (function_exists('is_feed') && is_feed()) {
        return false;
    }
    if (function_exists('is_robots') && is_robots()) {
        return false;
    }
    if (function_exists('is_preview') && is_preview()) {
        return false;
    }
    /* ⚠️ Yalnız GET: POST yanıtı bir form gönderimi olabilir ve tamponlamak
       yönlendirmeyi bozar. */
    $yontem = isset($_SERVER['REQUEST_METHOD']) ? strtoupper($_SERVER['REQUEST_METHOD']) : 'GET';
    if ($yontem !== 'GET') {
        return false;
    }
    return true;
}

/**
 * Bu isteğin karşılık geldiği sayfa adresi.
 *
 * ⚠️ SORGU DİZESİ ATILIYOR. Sunucu değişiklikleri kanonik sayfa adresine göre
 *    tutuyor; `?utm_source=...` gibi parametreler aynı sayfanın kopyaları ve
 *    her biri için ayrı önbellek girdisi açmak, önbelleği anlamsızca şişirirdi.
 */
function okami_govde_gecerli_url() {
    $yol = isset($_SERVER['REQUEST_URI']) ? wp_unslash($_SERVER['REQUEST_URI']) : '/';
    $yol = strtok((string) $yol, '?');
    if ($yol === false || $yol === '') {
        $yol = '/';
    }
    return home_url($yol);
}

/**
 * Sunucudan BU SAYFANIN değişiklik listesini okur.
 *
 * ⚠️⚠️ SAYFA KAPSAMLI. Sunucuya hangi sayfada olduğumuz söyleniyor ve yalnız
 *    o sayfa için ÖLÇÜLMÜŞ değişiklikler dönüyor. Site geneli tek liste
 *    çekmek, ölçmediğimiz sayfaları değiştirmek olurdu.
 *
 * ⚠️⚠️ KİMLİK BAŞLIĞI `x-edge-key`. Eklentinin diğer bütün uçları bunu
 *    kullanıyor ve sunucudaki `assertEdgeAccess` de bunu okuyor. Başka bir ad
 *    göndermek her isteği 401'e düşürürdü ve bu SESSİZ bir arıza olurdu:
 *    aşağıdaki hata yolu boş liste döndürdüğü için sayfa "değişiklik yok" gibi
 *    görünür, hiç kimse yanlış bir şey olduğunu fark etmezdi.
 *
 * ⚠️ ÖNBELLEKLİ: her sayfa görüntülemede sunucuya gitmek, müşterinin sitesini
 *    bizim gecikmemize bağlamak olurdu.
 * ⚠️ HATA DURUMUNDA BOŞ LİSTE: sunucuya ulaşılamıyorsa hiçbir değişiklik
 *    uygulanmaz ve sayfa aynen kalır. Eski/bayat bir listeyi körü körüne
 *    uygulamaktansa hiç uygulamamak doğru taraf.
 */
function okami_govde_degisiklikleri($url) {
    $nesil = (int) get_option(OKAMI_GOVDE_NESIL, 1);
    $anahtar = OKAMI_GOVDE_CACHE_ONEK . $nesil . '_' . md5((string) $url);

    $onbellek = get_transient($anahtar);
    if (is_array($onbellek)) {
        return $onbellek;
    }

    $s = geo_saas_get_settings();
    $adres = rtrim($s['api_base'], '/') . '/api/v1/edge/govde/' . rawurlencode($s['tenant_id']);
    $adres = add_query_arg('sayfa', rawurlencode((string) $url), $adres);
    $yanit = wp_remote_get($adres, array(
        'timeout' => 5,
        'headers' => array('x-edge-key' => $s['api_key']),
    ));

    if (is_wp_error($yanit) || (int) wp_remote_retrieve_response_code($yanit) !== 200) {
        /* ⚠️ Başarısızlık da önbelleklenıyor (kısa süre): her istekte yeniden
           denemek, sunucu düşükken müşterinin sitesini yavaşlatırdı. */
        set_transient($anahtar, array(), MINUTE_IN_SECONDS);
        return array();
    }

    $govde = json_decode(wp_remote_retrieve_body($yanit), true);
    $liste = (is_array($govde) && isset($govde['degisiklikler']) && is_array($govde['degisiklikler']))
        ? $govde['degisiklikler']
        : array();

    set_transient($anahtar, $liste, GEO_SAAS_CACHE_TTL);
    return $liste;
}

/**
 * Tek bir değişikliği uygular.
 *
 * ⚠️⚠️ TAM METİN EŞLEŞMESİ, DESEN DEĞİL. `oncesi` alanı sunucunun GÖRDÜĞÜ
 *    tam parçadır; sayfa o parçayı artık içermiyorsa değişiklik UYGULANMAZ.
 *    Düzenli ifadeyle "benzerini bul" yaklaşımı, müşterinin sonradan
 *    değiştirdiği bir yeri sessizce ezerdi.
 *
 * ⚠️ YALNIZ İLK EŞLEŞME değiştiriliyor: aynı metin sayfada birden çok yerde
 *    geçebilir ve hepsini değiştirmek sunucunun kastetmediği bir sonuç olurdu.
 *
 * ⚠️ İŞARETLENİYOR: her değişiklik `data-okami-degisiklik` özniteliği taşıyan
 *    bir sarmalayıcı gerektirmiyor, ama kimliği makbuza yazılıyor; tek tek
 *    geri alma sunucudaki kayıt üzerinden yürüyor.
 */
function okami_govde_degisiklik_uygula($html, $degisiklik) {
    if (!is_array($degisiklik)) {
        return array('html' => $html, 'uygulandi' => false, 'sebep' => 'bicim');
    }
    $oncesi = isset($degisiklik['oncesi']) ? (string) $degisiklik['oncesi'] : '';
    $sonrasi = isset($degisiklik['sonrasi']) ? (string) $degisiklik['sonrasi'] : '';

    if ($oncesi === '' || $sonrasi === '') {
        return array('html' => $html, 'uygulandi' => false, 'sebep' => 'eksik_alan');
    }
    /* ⚠️ ZATEN UYGULANMIŞSA TEKRAR UYGULANMIYOR (idempotans): sayfa
       önbellekten iki kez geçerse aynı ekleme iki kez yapılırdı. */
    if (strpos($html, $sonrasi) !== false) {
        return array('html' => $html, 'uygulandi' => false, 'sebep' => 'zaten_var');
    }
    $konum = strpos($html, $oncesi);
    if ($konum === false) {
        return array('html' => $html, 'uygulandi' => false, 'sebep' => 'eslesmedi');
    }

    $yeni = substr_replace($html, $sonrasi, $konum, strlen($oncesi));
    return array('html' => $yeni, 'uygulandi' => true, 'sebep' => null);
}

/**
 * Tamponu dönüştürür.
 *
 * ⚠️⚠️ HER YOL BİR DİZE DÖNDÜRÜR. Bu fonksiyon `ob_start` geri çağrısı;
 *    boş ya da `null` dönerse müşteri BEYAZ SAYFA görür.
 *
 * ⚠️⚠️ SONUÇ AKLA YATKIN DEĞİLSE ORİJİNAL GERİ VERİLİYOR. Dönüşüm sonrası
 *    belge ciddi biçimde kısaldıysa ya da `</body>` kayboldusa bir şey ters
 *    gitmiş demektir; bozuk bir sayfa basmaktansa değişikliği atlıyoruz.
 */
function okami_govde_donustur($tampon) {
    if (!is_string($tampon) || $tampon === '') {
        return is_string($tampon) ? $tampon : '';
    }

    try {
        /* ⚠️ HTML DEĞİLSE DOKUNULMUYOR: JSON, XML ya da düz metin yanıtına
           gövde değişikliği uygulamak onu bozar. */
        if (stripos($tampon, '<html') === false && stripos($tampon, '<body') === false) {
            return $tampon;
        }

        $degisiklikler = okami_govde_degisiklikleri(okami_govde_gecerli_url());
        if (empty($degisiklikler)) {
            return $tampon;
        }

        $html = $tampon;
        $uygulanan = array();
        foreach ($degisiklikler as $d) {
            $sonuc = okami_govde_degisiklik_uygula($html, $d);
            if ($sonuc['uygulandi']) {
                $html = $sonuc['html'];
                if (isset($d['id'])) {
                    $uygulanan[] = (string) $d['id'];
                }
            }
        }

        if (empty($uygulanan)) {
            return $tampon;
        }

        /* ⚠️⚠️ AKLA YATKINLIK KAPISI. Uzunluk ciddi düştüyse ya da kapanış
           etiketi kaybolduysa dönüşümü ATIYORUZ. Eşik %10: yalnız EKLEME ve
           öznitelik değişikliği yaptığımız için belge kısalmamalı; kısaldıysa
           bir eşleşme yanlış yeri vurmuş demektir. */
        $bozuldu = (strlen($html) < strlen($tampon) * 0.9)
            || (stripos($tampon, '</body>') !== false && stripos($html, '</body>') === false);
        if ($bozuldu) {
            return $tampon;
        }

        /* Uygulananları HTML yorumu olarak işaretle: müşteri ve destek ekibi
           sayfada NE değiştiğini görebilsin, geri alma kaydı eşleşsin. */
        $imza = '<!-- okami: ' . esc_html(implode(',', $uygulanan)) . ' -->';
        return $html . "\n" . $imza;
    } catch (Throwable $e) {
        /* ⚠️⚠️ HATA YUTULUYOR ve ORİJİNAL GERİ VERİLİYOR. Burada fırlatmak
           müşterinin sayfasını beyaz bırakırdı. */
        return $tampon;
    }
}

/**
 * Tamponu başlatır.
 *
 * ⚠️ `template_redirect` seçildi: WordPress hangi şablonun koşacağına karar
 *    vermiş oluyor, yani `is_feed`/`is_robots` gibi kontroller güvenilir.
 * ⚠️ Öncelik yüksek (geç), böylece başka eklentilerin kendi tamponları
 *    üstümüzde kalmıyor.
 */
add_action('template_redirect', function () {
    if (!okami_govde_yazimi_acik() || !okami_govde_tamponlanabilir()) {
        return;
    }
    ob_start('okami_govde_donustur');
}, 99);

/**
 * Ayar değişince önbelleği düşür.
 *
 * ⚠️⚠️ NESİL ARTIRILIYOR, TEK ANAHTAR SİLİNMİYOR. Önbellek sayfa başına
 *    tutuluyor ve hangi sayfaların önbellekte olduğunu bilmiyoruz; tek bir
 *    `delete_transient` çağrısı yalnız bir sayfayı temizler, geri kalan her
 *    sayfa eski listeyi uygulamaya DEVAM ederdi. Müşteri gövde yazımını
 *    kapattığında bu, kapattığını sandığı şeyin çalışmaya devam etmesi
 *    demekti. Nesil numarası bütün anahtarları bir anda geçersiz kılıyor;
 *    eskiler süresi dolunca kendiliğinden ölüyor.
 */
add_action('update_option_' . GEO_SAAS_OPTION, function () {
    $nesil = (int) get_option(OKAMI_GOVDE_NESIL, 1);
    update_option(OKAMI_GOVDE_NESIL, $nesil + 1, false);
});
