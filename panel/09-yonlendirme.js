/* ═══════════ PANEL KAYNAĞI · PARÇA 9/10 · YÖNLENDİRME ═══════════
   Taslak/tarama aksiyonları, paylaşılabilir rapor, route(), form doğrulama ve AÇILIŞ bloğu.

   ⚠️⚠️ BU DOSYA TEK BAŞINA SERVİS EDİLMİYOR. `panel/` altındaki dokuz parça
      sunucu açılışında SIRAYLA birleştirilip tek adresten veriliyor:
      `/app.js`. Birleştirme `server.js` -> `PANEL_PARCALARI` listesinde.
      Tarayıcıya giden dosya bölünmeden önceki `public/app.js` ile birebir
      aynı; bölme yalnız KAYNAĞI okunur kılmak için.

   ⚠️⚠️ SIRA ANLAMLI, DOSYA ADINDAKİ NUMARA SÜS DEĞİL. Parçalar tek bir küresel
      kapsamı paylaşıyor (import/export YOK) ve dosyanın en sonundaki açılış
      bloğu (`route()`, `sadeDogrulamaKur()`) her şeyin tanımlı olmasına
      güveniyor. Yeni parça eklersen numarayı ve `server.js` listesini
      birlikte güncelle; nöbetçi test ikisinin eşleştiğini kolluyor.

   ⚠️ KLASÖR `public/` ALTINDA DEĞİL, BİLEREK: `express.static` orayı olduğu
      gibi yayınlıyor; parçalar public'te olsaydı aynı kaynak ikinci bir
      adresten de (robots'ta yasaklanmamış hâlde) okunabilirdi.
*/
async function generateDrafts(tid){
  toast('İçerik taslakları üretiliyor… (LLM, ~30 sn)','info');
  try { await api('/api/v1/insights/'+encodeURIComponent(tid)+'/content-drafts/generate',{method:'POST'}); toast('Taslaklar üretildi.','ok'); wireOverviewData(); }
  catch(err){
    if (err.code === 'PLAN_UPGRADE_REQUIRED'){
      toast('İçerik taslağı üretimi bu pakette kapalı; taslak kotası olan bir pakete geçince açılıyor.','info');
      return;
    }
    const kota = err.status === 402 && err.details && err.details.usage && err.details.usage.contentDrafts;
    if (kota){
      const kullanilan = (Number(kota.used)||0) + (Number(kota.reserved)||0);
      /* ⚠️ Birim yanıttan: sayaç ÜRETİM sayıyor, taslak değil (gerekçe
         `bindBilling` kullanım satırında). Eski sunucuda alan yoksa 'taslak'. */
      const birim = kota.unitLabel || 'taslak';
      /* ⚠️ "her ay yenilenir" TARİH VERMİYORDU: kullanıcı bugün mü yarın mı
         deneyeceğini bilemiyordu. Sunucu dönemi `periodKey` ile söylüyor
         ('2026-08'); yenilenme bir sonraki ayın 1'i. Ayrıştırılamazsa eski
         cümleye düşüyoruz, uydurma tarih basmıyoruz. */
      const yenilenme = kotaYenilenmeMetni(kota.periodKey);
      toast('Bu dönemin '+birim+' kotası doldu ('+kullanilan+' / '+(Number(kota.limit)||0)+'). '+yenilenme,'error');
      return;
    }
    toast(err.message,'error');
  }
}
/* Teknik SEO taramasını şimdi çalıştır → /technical-crawl/run.
   ⚠️⚠️ BAŞARISIZ TARAMAYA "TAMAMLANDI" DENİYORDU (08-14 denetim bulgusu). Site
      kapalı / DNS çözülmüyor / TLS bozuk / zaman aşımı olduğunda
      `services/seo/technicalCrawl.js` hatayı yutup `{skipped:true,
      reason:'error'}` döndürüyor ve controller 200 basıyor. Bu satır yanıtın
      GÖVDESİNE hiç bakmadan yeşil toast atıp `bindSeo`yu yeniden çiziyordu:
      kullanıcı "tamamlandı" görüp DEĞİŞMEMİŞ (bayat) veriye bakıyordu. Uç aynı
      turda ADMIN'den CLIENT'e açıldığı için bu yanlış "başarılı" ilk kez
      müşteri ekranındaydı; ürünün ana iddiası dürüst ölçüm.
   ⚠️⚠️ İKİ YANIT ŞEKLİ DE KARŞILANIYOR ve bu 08-14'te İŞE YARADI: sunucu aynı
      gün düzeltildi (`d0985b1`), artık 200 dönmüyor. Yeni sözleşme:
        201 = başarılı (`skipped:false`, `reason:null`, `checkId`)
        409 `TECHNICAL_CRAWL_NO_URL` · 404 tenant yok · 502
        `TECHNICAL_CRAWL_FAILED` · 429 `CRAWL_COOLDOWN` (artık BAŞARISIZ
        denemeden sonra da kuruluyor)
      Gövdedeki `skipped` kontrolü yine de duruyor: dağıtım sırası garanti değil
      ve eski sunucuya düşen bir istemci yine yalan söylememeli.
   ⚠️ BAŞARISIZLIKTA `bindSeo` ÇAĞRILMIYOR: çizilecek yeni bir şey yok ve
      yeniden çizim "bir şey güncellendi" izlenimi veriyor. Sebep, 4 saniyede
      kaybolan toast'ın yanında teknik kartın alt satırına (`#seoTechMeta`)
      yazılıyor.
   ⚠️⚠️ "KALICI" İDDİASI ÖNCE YANLIŞTI (08-14 denetim bulgusu): satır yalnız
      toast'a göre kalıcıydı. `bindSeo` her koştuğunda (tenant değiştirip dönmek,
      "Tekrar dene", ekranlar arası geçiş) aynı düğümün üzerine yazıyordu ve
      sebep kayboluyordu. Sebep artık `_teknikSonHata`da tenant kimliğiyle
      birlikte duruyor; `bindSeo` onu her çizimde geri koyuyor ve BAŞARILI bir
      tarama temizliyor. */
/* Son BAŞARISIZ teknik tarama denemesi: `{ tid, metin }`.
   ⚠️ Tenant kimliği ŞART: kimliksiz saklarsak A sitesinin hatası B sitesinin
      kartında görünür ve panel yalan söyler. */
let _teknikSonHata = null;
/** Teknik kartın alt satırı: temel bilgi + (varsa) o tenant'ın son hata sebebi. */
function seoTeknikNotuYaz(root, tid, temel){
  const el = (root || document).querySelector('#seoTechMeta');
  if (!el) return;
  const hata = (_teknikSonHata && _teknikSonHata.tid === tid) ? _teknikSonHata.metin : '';
  el.textContent = hata ? (temel + ' · ' + hata) : temel;
}
async function runCrawl(tid){
  toast('Teknik tarama başlatıldı…','info');
  const teknikNotu = function(metin){
    _teknikSonHata = { tid: tid, metin: metin };
    const el = document.getElementById('seoTechMeta'); if (el) el.textContent = metin;
  };
  const SEBEPLER = {
    no_tenant: 'Site kaydı bulunamadı.',
    // Yeni sunucuda bu iki hâl gövdede değil DURUM KODUNDA geliyor (409/502);
    // eşleme eski yanıt şekli için duruyor, ikisi de aynı cümleyi kullansın.
    no_url: 'Bu sitenin adresi tanımlı değil.',
    error: 'Siteye ulaşılamadı (bağlantı, DNS, sertifika ya da zaman aşımı).',
  };
  try {
    const r = await api('/api/v1/insights/'+encodeURIComponent(tid)+'/technical-crawl/run',{method:'POST'});
    /* ⚠️ `!r` de başarısızlık sayılıyor: gövdesiz bir 200'de taramanın koştuğunu
       DOĞRULAYAMIYORUZ, doğrulayamadığımız şeyi tamamlandı diye ilan etmiyoruz. */
    if (!r || r.skipped === true || r.error === true){
      const sebep = (r && SEBEPLER[r.reason]) || (r ? 'Tarama tamamlanamadı.' : 'Sunucu tarama sonucunu döndürmedi.');
      // `error` bugün hata METNİ (string), yarın bayrak (boolean) olabilir; ikisi de okunuyor.
      const ayrinti = (r && typeof r.error === 'string' && r.error) || (r && r.message) || '';
      toast('Teknik tarama tamamlanamadı: '+sebep+(ayrinti ? ' ('+ayrinti+')' : ''),'error');
      teknikNotu('Son deneme başarısız: '+sebep+(ayrinti ? ' · '+ayrinti : ''));
      return;
    }
    const sayfa = Number(r.pagesCrawled);
    const kirik = Array.isArray(r.brokenLinks) ? r.brokenLinks.length : null;
    const ozet = Number.isFinite(sayfa)
      ? ' '+sayfa+' sayfa tarandı'+(kirik === null ? '.' : ', '+kirik+' kırık link.')
      : '';
    toast('Teknik tarama tamamlandı.'+ozet,'ok');
    /* Başarılı tarama eski sebebi TEMİZLİYOR: aksi hâlde "son deneme başarısız"
       satırı taze ve başarılı bir taramanın yanında durmaya devam ederdi. */
    if (_teknikSonHata && _teknikSonHata.tid === tid) _teknikSonHata = null;
    /* ⚠️ `bindSeo` AWAIT EDİLMİYOR ve artık reddedebiliyor (eşik 5/5 → 1): kendi
       `.catch`i olmadan bu satır try/catch'in dışında bir "unhandled rejection"
       bırakırdı. Ekran zaten bölüm bazında "alınamadı" yazıyor. */
    bindSeo(view(), tid).catch(function(err){ console.error('[panel] SEO yeniden yükleme hatası', err); });
  }
  catch(err){
    /* ⚠️ 08-14: uç CLIENT'e açıldı ama tenant başına 10 dakikalık bekleme var
       (429 `CRAWL_COOLDOWN`). Sunucu kalan dakikayı `details.retryAfterMinutes`
       ile de veriyor.
       ⚠️⚠️ PANEL SUNUCUNUN CÜMLESİNİ EZİYORDU (08-14, ikinci tur). Burada sabit
          bir metin vardı ("Teknik tarama az önce çalıştı; N dakika sonra tekrar
          deneyebilirsin.") ve `err.message` bu dalda HİÇ kullanılmıyordu. Sunucu
          aynı gün o cümleyi bilerek KİŞİSİZLEŞTİRDİ (bekleme kullanıcıya değil
          SİTEYE ait; taramayı aynı workspace'teki başka biri ya da destek
          sırasında operatör de başlatmış olabilir), ama panel metni yuttuğu için
          ekranda değişen hiçbir şey olmadı: müşteriye hâlâ "sen az önce
          çalıştırdın" deniyordu. Artık sunucunun kendi cümlesi basılıyor.
       ⚠️ DAKİKA İKİ KEZ YAZILMASIN: sunucunun cümlesi kalan süreyi zaten
          söylüyor. Sayı ancak metinde geçmiyorsa ekleniyor (metin değişirse ya da
          eski bir sunucuya düşersek "ne zaman" sorusunun cevabı yine görünsün).
       ⚠️ KAPI ARTIK `bekleme`, `dk` DEĞİL: dakika alanı gelmese bile 429 bir
          ARIZA değil. `dk`ya bakan eski kapı, alan eksik geldiğinde hem kırmızı
          toast atıyor hem de kartın altına "Son deneme başarısız" yazıyordu. */
    const bekleme = err.code === 'CRAWL_COOLDOWN';
    const dkSayi = bekleme && err.details ? Number(err.details.retryAfterMinutes) : NaN;
    const dk = Number.isFinite(dkSayi) && dkSayi > 0 ? dkSayi : 0;
    const sunucuMetni = String(err.message || '').trim();
    // Sunucu metninde "…12 dakika…" zaten geçiyor mu? Geçiyorsa tekrar etme.
    const dkYazili = dk > 0 && new RegExp('(^|[^0-9])' + dk + '\\s*dakika').test(sunucuMetni);
    /* Sunucu susarsa (ağ hatası, gövdesiz yanıt) yedek cümle de KİŞİSİZ kalıyor;
       tek satırlık bir yedek için sunucunun düzelttiği hatayı geri getirmeyelim. */
    const beklemeMetni = sunucuMetni
      ? (sunucuMetni + (dk > 0 && !dkYazili ? ' (' + dk + ' dakika)' : ''))
      : ('Bu site için teknik tarama az önce çalıştı' + (dk > 0 ? '; ' + dk + ' dakika sonra tekrar denenebilir.' : '.'));
    /* Sunucunun kendi cümlesi zaten Türkçe ve yeterli; kod eşlemesi yalnız
       kullanıcının NE YAPACAĞINI söylemek için (adres yoksa çözüm tarama değil,
       site adresini girmek). */
    const yonlendirme = err.code === 'TECHNICAL_CRAWL_NO_URL'
      ? ' Site adresini Kurulum ekranından ekleyip tekrar dene.'
      : (err.code === 'TECHNICAL_CRAWL_FAILED' ? ' Site kapalı, DNS/sertifika bozuk ya da zaman aşımına uğramış olabilir.' : '');
    toast(bekleme ? beklemeMetni : ((sunucuMetni || 'Tarama başarısız.')+yonlendirme), bekleme ? 'info' : 'error');
    /* Bekleme (429) bir ARIZA değil, kartın altına "başarısız" yazmak yanlış
       olurdu; diğer hatalarda sebep toast'tan sonra da ekranda kalıyor. */
    if (!bekleme) teknikNotu('Son deneme başarısız: '+(sunucuMetni || 'Tarama başarısız.'));
  }
}
/* TARAMA TAKIBI

   Panel taramanin bittigini eskiden `lastScanAt` degisiminden okuyordu. O alan
   sunucuda `latestCompleteMetric()` ile suzuluyor, yani YALNIZ tam kapsamli
   olcumden geliyor: bir motor dustugunde metrik eksik yaziliyor, alan hic
   degismiyor ve panel biten taramayi "hala suruyor olabilir" saniyordu. Yani
   tamamlanma bildirimi yalniz kusursuz taramalarda calisiyordu; aciklanmaya en
   cok ihtiyac duyulan iki durum (eksik kapsam ve basarisizlik) sessizdi.

   Artik durum isin KENDISINDEN okunuyor: GET /api/tenants/:id/scan-durumu.
   Yuzde biliniyorsa cubuk, bilinmiyorsa donen halka; kalan sure ancak dayanagi
   varsa yaziliyor (sunucu dayanaksizken null donuyor, panel de sayi uydurmuyor). */

const TR_BASLIK = {
  SIRADA: 'Tarama sıraya alındı',
  OLCULUYOR: 'Ölçülüyor',
  BITTI: 'Tarama tamamlandı',
  /* ⚠️ EKSIK ARTIK BITTI ILE AYNI BASLIK (2026-10-04 urun karari): kismi
     kapsam musteri yuzeyinde bir olay degil. Anahtar duruyor cunku sunucu
     (`services/citation/taramaDurumu.js`) hala iki durumu ayiriyor ve
     yonetici yuzeyleri okuyor. */
  EKSIK: 'Tarama tamamlandı',
  BASARISIZ: 'Tarama tamamlanamadı',
  ATLANDI: 'Tarama yapılmadı',
};
const TR_SURUYOR = { SIRADA: 1, OLCULUYOR: 1 };

/** Kaba sure metni. Kesin dakika iddiasi yok, bilerek "~". */
function trSure(sn){
  if (sn == null) return '';
  if (sn < 90) return '~' + Math.max(5, Math.round(sn / 5) * 5) + ' sn';
  return '~' + Math.round(sn / 60) + ' dk';
}
function trGecen(sn){
  const d = Math.floor(sn / 60); const s = sn % 60;
  return d ? (d + ' dk ' + s + ' sn') : (s + ' sn');
}

/* Yoklama araligi zamanla aciliyor: ilk dakika sik, sonra seyrek. Eski kod
   sabit 8 saniyede bir yokluyor ve 24 denemede (192 sn) pes ediyordu; olculen
   is suresi bundan cok daha uzun. Ust sinir yine de var ki unutulmus bir sekme
   sonsuza kadar istek atmasin. */
const TR_YOKLAMA_UST_SINIR_MS = 40 * 60 * 1000;
function trAralik(gecenMs){
  if (gecenMs < 60000) return 5000;
  if (gecenMs < 300000) return 10000;
  return 20000;
}

function trSeritKabi(){ return document.getElementById('ovScanStatus'); }

/** Seridi yazar. Sunucudan gelen her metin kacisla basiliyor. */
function taramaSeridiCiz(d){
  const kap = trSeritKabi();
  if (!kap) return;
  if (!d || d.durum === 'YOK'){ kap.hidden = true; kap.innerHTML = ''; return; }

  const durum = d.durum;
  let ikon = '<span class="tr-halka durgun"></span>';
  let alt = '';
  let kalan = '';
  let bar = '';

  if (durum === 'SIRADA'){
    alt = d.beklenenSure
      ? 'Sırada bekliyor. Başladığında yaklaşık ' + Math.max(1, Math.round(d.beklenenSure / 60)) + ' dakika sürer.'
      : 'Sırada bekliyor. İlk taraman olduğu için ne kadar süreceğini <b>henüz bilmiyoruz</b>.';
  } else if (durum === 'OLCULUYOR'){
    ikon = '<span class="tr-halka"></span>';
    const yuzdeVar = d.yuzde != null;
    bar = '<div class="tr-bar' + (yuzdeVar ? '' : ' belirsiz') + '"><i'
        + (yuzdeVar ? ' style="width:' + d.yuzde + '%"' : '') + '></i></div>';
    /* ⚠️⚠️ "ÖLÇÜM BİTTİ" FAZLA ŞEY İDDİA EDİYORDU. Sayaç KOŞU başına artıyor
       (`engines/index.js` -> `kosuBitti`), ama bir motor sonradan düşerse o
       motorun koşuları skora HİÇ katılmıyor (`stat.totalRuns = 0`). Yani
       çubuk %67 gösterirken kayda geçen ölçüm sıfır olabiliyordu. Sorulan
       soru sayısı ise her hâlükârda doğru: sorduk. Kaç ölçümün SAYILDIĞI
       tarama bitince kapsam cümlesinde söyleniyor. */
    alt = yuzdeVar
      ? (d.tamamlanan + '/' + d.toplam + ' soru soruldu. ' + trGecen(d.gecenSaniye || 0) + ' sürdü.')
      : ('Tarama sürüyor. İlerleme şu an okunamıyor, ' + trGecen(d.gecenSaniye || 0) + ' sürdü.');
    if (d.kalanSaniye == null && !yuzdeVar) alt += ' Kalan süre için <b>dayanak yok</b>.';
    kalan = d.kalanSaniye != null ? (trSure(d.kalanSaniye) + ' kaldı') : '';
  } else if (durum === 'BITTI' || durum === 'EKSIK'){
    /* ⚠️⚠️ IKI DURUM AYNI SERIDI CIZIYOR (2026-10-04 urun karari, kullanici):
       "ne olursa olsun motor eksik olsa bile kullaniciya soylenmemeli ve
       sonuc cikmali". Eski `EKSIK` dali dusen motorun ADINI yaziyor, cubugu
       uyari rengiyle yarim dolduruyor ve "Skor yayinlanmadi" diyordu.
       ⚠️ "N/M MOTOR OLCULDU" ORANI DA KALKTI, tam kapsamda bile: oran
          yazildigi anda eksik turda kendiliginden "1/2" olup karari
          delerdi. Olculen motor sayisi zaten AI Gorunurluk basliginda
          yaziyor (`motorKapsaminiYaz`).
       ⚠️ Skorun GERCEKTEN yayinlanmasi sunucu tarafinda saglandi (09-19,
          `controllers/dashboardController.js` -> `sonOlcumOzeti`): panel en
          son taramayi okuyor, tam olmasa da. Yani bu dal artik var olan bir
          sonucu anlatiyor, olmayan bir sonucu ilan etmiyor. */
    ikon = '<span class="tr-isaret ok">&#10003;</span>';
    const k = d.kapsam;
    /* KAPSAM YOKSA SKOR IDDIASI DA YOK. Bu dal `kapsam` null iken de "Skor
       guncellendi." yaziyordu; oysa null tam olarak "bu taramaya ait olcum
       kaydini okuyamadik" demek (sunucu kaydi izleyicinin zaman penceresinden
       ariyor). Modulun kendi kurali burada da gecerli: olcemedik ile sonuc yok
       ayni cumle degil. Bu AYRIM EKSIK MOTORLA ILGILI DEGIL, kayit okunamamasi
       ile ilgili; urun karari onu kapsamiyor. */
    alt = k
      ? 'Skor güncellendi.'
      : 'Tarama bitti. Bu taramanın ölçüm kaydını <b>okuyamadık</b>; skorun '
        + 'güncellenip güncellenmediğini söyleyemiyoruz.';
  } else if (durum === 'BASARISIZ'){
    ikon = '<span class="tr-isaret kotu">!</span>';
    /* "OTOMATIK YENIDEN DENENIYOR" YANLISTI ve iki yolda birden yanlisti.
       `BASARISIZ` iki ham durumdan geliyor:
         FAILED  -> `services/queue/worker.js` bunu YALNIZ `isFinalFailure`
                    dogruyken yaziyor, yani deneme haklari zaten tukendikten
                    sonra (kuyruga hic eklenemeyen is de dogrudan FAILED).
         PAUSED  -> devre kesici isi park ediyor; dosyanin kendi basligi
                    "tekrar denenmez" diyor, `services/queue/dlq.js` uzerinden
                    ADMIN elle kuyruga aliyor.
       Yani panel, olmayacak bir kurtarmayi bekletiyordu: kullanici tarama
       dugmesine basmak yerine bosuna bekliyordu. */
    alt = 'Hiçbir motor ölçüm yapamadı. Deneme hakları tükendi, tarama '
        + '<b>kendiliğinden tekrarlanmayacak</b>; sebebi uyarılar listesinde '
        + 'yazıyor, hazır olduğunda taramayı yeniden başlatabilirsin.';
  } else if (durum === 'ATLANDI'){
    ikon = '<span class="tr-isaret notr">&#8211;</span>';
    alt = d.skipReason ? esc(d.skipReason) : 'Bu tarama plan ya da kota kararıyla yapılmadı.';
    if (d.skipCode === 'PLAN') alt += ' <a data-screen="billing">Paketleri gör</a>';
  }

  kap.hidden = false;
  kap.innerHTML = '<div class="tr-serit">' + ikon
    + '<div class="tr-govde"><div class="tr-ust"><span class="tr-baslik">'
    + esc(TR_BASLIK[durum] || 'Tarama') + '</span><span class="tr-kalan">' + esc(kalan) + '</span></div>'
    + '<div class="tr-alt">' + alt + '</div>' + bar + '</div></div>';

  /* Ekran gecisi icin ayrica dinleyici BAGLANMIYOR: `[data-screen]` icin
     delege dinleyici zaten var (panel/05-genel-bakis.js). Ikincisini kurmak
     ayni tiklamayi iki kez isletirdi. */
}

/* Nesil sayaci: iki tarama turu ayni anda yoklamasin ve tenant degisince eski
   dongu yeni ekrani ezmesin. Ayni desen kurulum bandinda da var. */
let _taramaNesli = 0;

/* YASAYAN TAKIP. Nesil sayaci tek basina yetmiyordu; gerekcesi asagida. */
let _taramaTakip = null;

/** Tarama dugmesini eski haline dondurur. */
function trDugmeAc(btn){
  if (!btn) return;
  btn.disabled = false;
  if (btn.dataset.scanOld) btn.innerHTML = btn.dataset.scanOld;
}

/** Durumu yoklar; is bitene kadar surer. `yenile` bitince paneli tazeler. */
async function taramaTakibiBaslat(tid, { yenile = true, btn = null } = {}){
  /* AYNI KIRACI ICIN IKINCI DONGU ACILMIYOR, MEVCUDU ZENGINLESTIRIYOR.
     ⚠️⚠️ NESIL SAYACI TEK BASINA DUGMEYI SONSUZA KILITLIYORDU (2026-09-07).
        Akis su: `runScan` dongyu DUGMEYLE aciyor (nesil N). Panelin herhangi
        bir tazelemesi `wirePanelActions` -> `taramaSeridiKur` yolunu tekrar
        cagiriyor ve o yol dongyu DUGMESIZ + `yenile:false` aciyor (nesil N+1).
        Eski dongu bir sonraki turunda `guncelMi()` false gorup `return`
        ediyordu, yani `serbestBirak()` HIC KOSMUYORDU: "Tarama basladi..."
        yazan dugme kalici olarak kilitli kaliyor, tarama bitince de panel
        tazelenmiyordu (yeni donguda `yenile` false).
     ⚠️ Cozum dongyu oldurup yenisini kurmak DEGIL: canli takip dugmeyi ve
        tazeleme bayragini devraliyor. Boylece kac kez kurulursa kurulsun tek
        dongu koşuyor ve dugmenin sahibi kaybolmuyor. */
  if (_taramaTakip && _taramaTakip.canli && _taramaTakip.tid === tid){
    if (btn) _taramaTakip.btn = btn;
    if (yenile) _taramaTakip.yenile = true;
    return;
  }
  /* Kiraci DEGISTIYSE eski dongu birakiliyor, ama once dugmesi aciliyor:
     baska siteye gecmek onceki sitenin dugmesini kilitli birakmamali. */
  if (_taramaTakip && _taramaTakip.canli) trDugmeAc(_taramaTakip.btn);

  const nesil = ++_taramaNesli;
  const takip = { tid, btn, yenile, canli: true };
  _taramaTakip = takip;
  const guncelMi = function(){ return nesil === _taramaNesli; };
  const t0 = Date.now();
  const serbestBirak = function(){
    takip.canli = false;
    trDugmeAc(takip.btn);
  };

  const tur = async function(){
    if (!guncelMi()){ takip.canli = false; return; }
    let d = null;
    try {
      const r = await api('/api/tenants/' + encodeURIComponent(tid) + '/scan-durumu');
      d = r && r.tarama;
    } catch { /* gecici ag hatasi: bir sonraki turda yeniden denenir */ }
    if (!guncelMi()){ takip.canli = false; return; }
    if (d) taramaSeridiCiz(d);

    const suruyor = d && TR_SURUYOR[d.durum];
    const gecen = Date.now() - t0;
    if (!suruyor || gecen > TR_YOKLAMA_UST_SINIR_MS){
      serbestBirak();
      /* Panel yalniz is GERCEKTEN bittiginde tazeleniyor; atlanan ya da hala
         siradaki bir iste tazelemek kullanicinin bakti ekrani sifirlardi. */
      /* `takip.yenile`, yerel `yenile` DEGIL: dongu devralinmis olabilir. */
      if (takip.yenile && d && (d.durum === 'BITTI' || d.durum === 'EKSIK')) wireOverviewData();
      return;
    }
    setTimeout(tur, trAralik(gecen));
  };
  tur();
}

/* AI anilma taramasini baslatir, sonra durumu takip eder. */
async function runScan(tid, btn){
  if (btn){ btn.dataset.scanOld = btn.innerHTML; btn.disabled = true; btn.textContent = 'Tarama başladı...'; }
  try {
    await api('/api/tenants/' + encodeURIComponent(tid) + '/scan', { method:'POST' });
    toast('AI taraması başlatıldı.','ok');
    taramaSeridiCiz({ durum:'SIRADA', beklenenSure:null });
    taramaTakibiBaslat(tid, { btn });
  } catch(err){
    toast(err.message || 'Tarama başlatılamadı (kota dolmuş olabilir).','error');
    trDugmeAc(btn);
  }
}

/* Panel her acildiginda son taramanin durumunu geri kurar: sekmeyi kapatip
   acmak ya da baska ekrana gidip donmek takibi oldurmuyor. Biten tarama da
   gosteriliyor, cunku "neden skor yok" sorusunun cevabi orada. */
async function taramaSeridiKur(tid){
  if (!tid || !trSeritKabi()) return;
  let d = null;
  try {
    const r = await api('/api/tenants/' + encodeURIComponent(tid) + '/scan-durumu');
    d = r && r.tarama;
  } catch { return; }
  if (!d) return;
  taramaSeridiCiz(d);
  /* Tazeleme KAPALI: bu yol zaten panel kurulurken cagriliyor, tazelemek
     sonsuz donguye girerdi. */
  if (TR_SURUYOR[d.durum]) taramaTakibiBaslat(tid, { yenile:false });
}
/* ——— PANEL AKSİYON DÜĞMELERİ ———
   ⚠️⚠️ METİN EŞLEŞMESİ BIRAKILDI (08-14). Bu fonksiyon düğmeleri kimlikle değil
      YAZILARIYLA bağlıyordu (`textContent.indexOf('Dışa Aktar')`). Dokuz düğme
      bu kırılgan mekanizmaya asılıydı: bir düğmenin metnini değiştiren kişi
      farkında olmadan işlevini de koparıyordu ve hiçbir test bunu görmüyordu.
      Ölü desen de birikmişti: `İçerik üret` diye bir düğme artık yok ama desen
      duruyordu. Ayrıca metin eşleşmesi role/plan durumuna göre gizleme
      gerektiğinde çalışmaz (aynı yazıyı taşıyan iki düğmeyi ayıramaz).
      Sözleşme artık `data-panel-action="export|scan|crawl|drafts|competitor"`.
   ⚠️ `Search Console bağla` BU LİSTEDE YOK, bilerek: o kartın gövdesini `bindSeo`
      async olarak yeniden yazıyor, yani buradan atanan `onclick` siliniyordu.
      Bağlama artık `bindSeo` içinde, kartın çizildiği yerde.
   ⚠️ `.onclick` ATAMASI (addEventListener değil): tenant değişince fonksiyon
      yeniden koşuyor ve yeni `tid` ile eskisini eziyor; dinleyici birikmiyor. */
function wirePanelActions(root, tid){
  /* ⚠️⚠️ SIFIR SİTELİ KULLANICIDA DA KOŞUYOR (08-14). Bu fonksiyon YALNIZ dolu
     dalda çağrılıyordu; hero düğmeleri o dalda gizlendiği için sorun görünmüyordu
     ama İçerik ekranının KART İÇİNDEKİ "Grounded taslak üret" düğmesi
     `.greet-actions` dışında ve gizlenmiyor: sıfır siteli kullanıcıda görünür ve
     tamamen bağsız kalıyordu. Tenant yoksa düğme artık sebebini söylüyor. */
  if (!tid){
    root.querySelectorAll('[data-panel-action]').forEach(function(b){
      b.onclick = function(){ toast('Bu işlem için önce bir site eklemen gerekiyor.', 'info'); };
    });
    return;
  }
  /* Calisan ya da yeni bitmis taramanin seridi her kurulumda geri geliyor.
     Beklenmiyor: seridin gecikmesi panelin geri kalanini bekletmemeli. */
  taramaSeridiKur(tid);

  root.querySelectorAll('[data-panel-action]').forEach(function(b){
    const eylem = b.getAttribute('data-panel-action');
    if (eylem === 'export') b.onclick = function(){ exportTenantCsv(tid); };
    else if (eylem === 'share') b.onclick = function(){ raporPaylas(tid, b); };
    else if (eylem === 'drafts') b.onclick = function(){ generateDrafts(tid); };
    else if (eylem === 'crawl') b.onclick = function(){ runCrawl(tid); };
    else if (eylem === 'scan') b.onclick = function(){ runScan(tid, b); };
    else if (eylem === 'competitor') b.onclick = function(){
      /* ⚠️⚠️ İKİ CÜMLE DE ESKİMİŞTİ (08-14). (a) "Rakip takibi bu pakette
         kapalı" dalı `competitorsPerSite === false`a bakıyordu ve o değer
         FREE'de artık 1, yani dal hiç koşmuyor. (b) Kalan cümle "rakipler
         kurulum sihirbazında OTOMATİK KEŞFEDİLİYOR" diyordu; keşif ücretli
         (`competitorDiscovery`), ücretsiz kullanıcı adresi kendisi yazıyor.
         Yani düğme, paketinde olmayan bir mekanizmayı tarif ediyordu.
         ⚠️ Dürüst placeholder KALIYOR: panelden tekil rakip ekleme ucu GERÇEKTEN
            yok (`POST /:id/compare` var ama tenant'ın listesini komple
            değiştiriyor, "ekle" değil). Düğme kaldırılmadı çünkü rakip
            eklemenin bir yolu var (kurulum); düğme onu tarif ediyor. */
      const kesif = panelOzellikAcik('competitorDiscovery');
      const kapsam = rakipKapsamCumlesi();
      const yol = kesif === false
        ? 'Rakip adreslerini kurulum sihirbazında kendin yazıyorsun; panelden tekil rakip ekleme henüz yok.'
        : 'Rakipler kurulum sihirbazında keşfediliyor; panelden tekil rakip ekleme henüz yok.';
      toast(kapsam ? kapsam + ' ' + yol : yol, 'info');
    };
  });
  /* ——— İÇERİK TASLAĞI DÜĞMELERİ PAKETE BAĞLI (08-14 sunucu değişikliği) ———
     ⚠️⚠️ `POST /content-drafts/generate` artık plan kapılı + kotalı: kapalı
        pakette 403 `PLAN_UPGRADE_REQUIRED`, kota bitince 402. Üç düğme de
        (Toplu taslak ×2, Grounded taslak üret) hiçbir şey bilmeden çağırıyordu,
        yani kullanıcı ancak deneyip hata alarak öğreniyordu.
     ⚠️ Düğmeler GİZLENMİYOR, DÜRÜSTLEŞİYOR: gizlemek özelliğin varlığını da
        saklar; burada sorun özelliğin yokluğu değil paketin kapsamı. */
  if (panelOzellikAcik('contentDrafts') === false){
    root.querySelectorAll('[data-panel-action="drafts"]').forEach(function(b){
      b.title = 'İçerik taslağı üretimi bu pakette kapalı';
      b.onclick = function(){ toast('İçerik taslağı üretimi bu pakette kapalı; taslak kotası olan bir pakete geçince açılıyor.', 'info'); };
    });
  }
}

function route() {
  const path = location.pathname;
  if (path === '/verify-email') return renderVerifyEmail();
  if (path === '/resend-verification') return renderResendVerification();
  if (path === '/reset-password') return renderResetPassword();
  if (path === '/forgot-password') return renderForgotPassword();
  if (path === '/rehber') return renderGuide();
  if (path === '/davet') return renderAcceptInvite();
  if (path === '/sozlesme') return renderTerms();
  const billingResult = path.match(/^\/billing\/result\/([^/?#]+)/);
  if (billingResult) return renderBillingResult(decodeURIComponent(billingResult[1]));
  if (!store.token && path === '/register') return renderAuth('register');
  if (!store.token && path === '/login') return renderAuth('login');
  if (!store.token) { navigate('/login', { replace: true }); return; }
  /* ⚠️⚠️ ÖDEME ADIMINA GERİ DÖN (08-12). `mountCheckoutForm` ikinci checkout
     denemesinde sayfayı yenilemek zorunda (`iyziInit` sıfırlanamıyor) ve
     yenileme bellekteki `onboardingWizard`ı siliyordu; geriye token kaldığı
     için kullanıcı doğruca PANELE düşüyordu. Kullanıcı bunu "ödemeye geç
     diyince oluşmamış hesabın panel kısmına atıyor" diye bildirdi.
     Yenilemeden önce paket sessionStorage'a yazılıyor; burada okunup sihirbaz
     doğrudan ödeme adımında yeniden kuruluyor.
     ⚠️ Okuma TEK KULLANIMLIK (`saklananOdemePaketi` okurken siliyor): aksi
        hâlde kullanıcı ödemeden vazgeçip panele gitse bile her yenilemede
        ödeme ekranına geri fırlardı. */
  /* ⚠️⚠️ ÖDEMEDEN DÖNEN KULLANICIYI PANELE DEĞİL SİHİRBAZA AL (08-13).
     Ödeme bitince iyzico callback'e, sunucu da `BILLING_RESULT_URL`e
     (bugün `/dashboard`) yolluyor. Sihirbaz bellekte olmadığı için kullanıcı
     kurulumun ORTASINDA panele düşüyordu: ne sitesini girmiş ne taraması
     başlamıştı, üstelik e-postası doğrulanmadığı için panel uçları 403
     dönüp "Veriler yüklenemedi" yazıyordu. Kullanıcı bunu ekran görüntüsüyle
     bildirdi ("diğer adımlara gidilmeli direkt panele atılmamalı").
     İşareti `/odeme` sayfası bırakıyor; gerekçesi orada.
     ⚠️⚠️ İŞARET "ÖDENDİ" DEMEK DEĞİL (08-14 düzeltmesi): burada doğrudan
        `odendi:true` veriliyordu ve kartı reddedilen kullanıcı da 'Ödeme ✓'
        görüyordu. Hüküm `odemeDonusunuIsle`ye taşındı; orası `?status`
        parametresini ve `/billing/status` abonelik kaydını okuyor. */
  const odemeDonusu = odemeDonusIsareti();
  if (odemeDonusu) {
    odemeDonusunuIsle(odemeDonusu);
    return;
  }
  const bekleyenOdeme = saklananOdemePaketi();
  if (bekleyenOdeme) {
    renderSignupOnboarding({ paket: bekleyenOdeme, odemeBekliyor: true });
    return;
  }
  /* YARIM KALAN SİHİRBAZI BIRAKTIĞI ADIMDA AÇ — SİHİRBAZIN KENDİ ADRESLERİNDE.
     Kullanıcının iki kez bildirdiği bug: "onboarding'de F5 yapınca panele
     atıyor". Liste 08-14'te yalnız `/register`di ve o gün eksikti: sihirbaz
     panelden "yeni site ekle" ile ve ödeme dönüşünde `/dashboard` üstünde de
     çiziliyor, orada F5 kullanıcıyı panele düşürüyordu (08-15'te ölçüldü).
     ARTIK `/kurulum` VAR ve sihirbaz oraya taşınıyor; gerekçesi
     `sihirbazAdresiniKoru()` üstünde.

     `/dashboard` VE KÖK LİSTEDE YOK, DEĞİŞMEDİ. Sihirbazda görünür çıkış
     düğmesi yok (08-14 kullanıcı kararı, "Panele dön" komple kaldırıldı); panel
     adresleri kaydı geri yükleseydi 2.-4. adımda bırakan kullanıcı her panel
     ziyaretinde sihirbaza fırlar ve panele hiç ulaşamazdı (denetimde ölçülen
     kafes). Panelin adresi kayda bakmıyor, sihirbazın adresi bakıyor: ikisi
     ayrı olduğu için artık birinden feragat etmek gerekmiyor.

     Kayıt iki yerde siliniyor: kurulum tamamlanınca ve `store.clear()` (çıkış /
     401). Bunun dışında 6 saatlik ömrüyle ya da sekme kapanınca sönümleniyor
     (`sessionStorage`). */
  const sihirbazYolu = path === '/register' || path === SIHIRBAZ_ADRESI;
  const yarimSihirbaz = sihirbazYolu ? sihirbazDurumunuOku() : null;
  if (yarimSihirbaz) {
    kayitliSihirbaziAc(yarimSihirbaz);
    return;
  }
  /* KAYITSIZ `/kurulum` PANELE GİDER (08-15). Bu adrese üç yoldan gelinebilir:
     yenileme (kayıt var, yukarıda yakalandı), adres çubuğuna elle yazma ve
     ödeme onay sayfasından dönüş. Son ikisinde kurulacak bir şey yoksa boş
     sihirbaz açmak yanlış olurdu: aboneliğini YENİLEYEN mevcut müşteri de
     ödeme sonrası buraya düşebiliyor ve ona "yeni site ekle" formu çıkardı.
     Kayıt yoksa hüküm net: kurulum yok, panele git. */
  if (path === SIHIRBAZ_ADRESI) {
    navigate('/dashboard', { replace: true });
    return;
  }
  /* ⚠️⚠️ OTURUMU OLAN KULLANICI `/login`DE KALMASIN (08-30, kullanıcı bildirimi:
     "paneldeki url'de login yazmamalı"). Yukarıdaki iki satır yalnız
     TOKENSİZ ziyaretçiyi giriş ekranına alıyor; tokenli kullanıcı aynı adreste
     panele düşüyor ama ADRES DEĞİŞMİYOR. Ölçüldü: `/login` -> panel çiziliyor,
     `location.pathname` hâlâ `/login`; `/register` de aynı.
     Buraya kadar gelinmesi zaten "oturum var" demek (tokensiz dal yukarıda
     döndü), o yüzden burada koşula gerek yok.
     ⚠️ `replace` ŞART: `push` olsaydı geri tuşu kullanıcıyı `/login`e
        döndürürdü ve orası yine panele çözülüp adresi tekrar bozardı.
     ⚠️⚠️ KONUM ANLAMLI, YUKARI TAŞIMA. `/register` sihirbazın da adresi:
        yarım kalmış kurulum kaydı bu satırdan ÖNCE geri yükleniyor
        (`yarimSihirbaz` dalı). Yönlendirme oraya taşınırsa kurulumun
        ortasında F5 yapan kullanıcı kaydını kaybedip panele düşer, yani
        08-14'te iki kez bildirilen hata geri gelir.
     ⚠️ Kardeş dal `/kurulum` için 08-15'te yazılmıştı; bu ikisi atlanmıştı. */
  if (path === '/login' || path === '/register') {
    navigate('/dashboard', { replace: true });
    return;
  }
  // PANEL YENİDEN TASARIM: yeni prototip overview = VARSAYILAN panel ekranı (/, /dashboard, vb.).
  // deep-link: panel URL'leri yeni overview-içi ekranlara açılır.
  // /admin → yeni tasarım admin ekranı (wireOverview ADMIN ise #screens'e ekler).
  /* ⚠️⚠️ 08-14: BURADAKİ ESKİ YORUM YALAN SÖYLÜYORDU. "(/tenant/* → overview =
     tenant görünümü)" yazıyordu ama `deepMap` içinde `/tenant` YOKTU ve
     `renderTenant` da `route()`tan çağrılmıyor. Sonuç: Yönetim ekranındaki
     tenant adlarına (ve duplicate listesindekilere) tıklayan ADMIN genel Genel
     Bakış'a düşüyor, adres çubuğunda `/tenant/:id` kalıyor ve BAŞKA bir
     tenant'ın verisi açılıyordu.
     ⚠️ Kimlik `selectedTenantId`e yazılıyor: `wireOverviewData` primary tenant'ı
        zaten bu değişkenden seçiyor, yani ayrı bir ekran yazmaya gerek yok.
     ⚠️ Yönetim ekranından gelen kimlik BAŞKA bir workspace'e ait olabilir; o
        durumda portföyde bulunmaz ve panel kendi ilk tenant'ını gösterir
        (uçlar zaten sahiplik kapısında, sızıntı yok). */
  const tenantYolu = path.match(/^\/tenant\/([^/?#]+)/);
  if (tenantYolu){
    selectedTenantId = decodeURIComponent(tenantYolu[1]);
    pendingPanelScreen = 'overview';
    return renderOverview();
  }
  const deepMap = { '/profil': 'profile', '/billing': 'billing', '/queries': 'visibility', '/admin': 'admin', '/studio': 'studio' };
  if (deepMap[path]) pendingPanelScreen = deepMap[path];
  return renderOverview();
}

$('#logoutBtn').onclick = async () => {
  /* Sunucuda refresh token ailesini iptal et (en iyi çaba; ağ hatası akışı bozmaz).
     ⚠️⚠️ SESSİZ BAŞARISIZLIK KAPATILDI (08-28). Yanıt hiç okunmuyordu ve uç
        doğrulanmamış kullanıcıda 403 döndürüyordu: tarayıcı deposu
        temizleniyor, ekranda çıkış yapılmış görünüyor, ama sunucudaki refresh
        token (30 gün) ayakta kalıp tek başına yeni access token üretebiliyordu.
        Sunucu kapısı da düzeltildi (`routes/auth.js`), ama istemcinin hatayı
        yutması AYRI bir kusur: bir daha olursa kimse göremezdi.
     ⚠️ Akış YİNE BOZULMUYOR: iptal edilemese bile yerel oturum kapanıyor ve
        kullanıcı `/login`e gidiyor. Değişen tek şey, iptalin başarısız olduğunu
        artık BİLİYOR olmamız. */
  /* ⚠️⚠️ HAM `fetch` DEĞİL `api()` (08-28, gerileme denetimi bulgusu). Ham
     `fetch` bayat access token'ı olduğu gibi gönderiyor ve 401'de PES EDİYOR;
     `api()` ise 401'de `tryRefreshToken()` ile yenileyip isteği tekrarlıyor.
     Panel sekmesi bir saatten uzun açık kaldığında (JWT_TTL varsayılanı 1 saat)
     EN SIK arıza tam buydu: kullanıcı çıkış yapıyor, ekranda çıkmış görünüyor,
     ama sunucudaki refresh token ailesi iptal EDİLMİYOR ve varsayılan 30 gün
     ayakta kalıyordu. Ortak bilgisayarda çıkış yapan kullanıcı için bu gerçek
     bir açık.
     ⚠️ İlk düzeltme yalnız UYARI eklemişti, yani arızayı görünür yaptı ama
        kapatmadı. Kardeş uç (`logout-all`, hemen aşağıda) `api()` kullanıyordu;
        iki uç ayrışıktı.
     ⚠️ Akış YİNE BOZULMUYOR: iptal edilemese bile yerel oturum kapanıyor ve
        kullanıcı `/login`e gidiyor. */
  let iptalEdildi = false;
  try {
    await api('/api/auth/logout', { method: 'POST', body: { refreshToken: store.refreshToken } });
    iptalEdildi = true;
  } catch (err) { console.warn('[cikis] sunucu oturumu iptal etmedi:', err && err.message); }
  /* ⚠️ Tavsiye ULAŞILABİLİR olmalı: eski metin "Tüm cihazlarda çıkış kullanın"
     diyordu ama o düğme `store.clear()` + yönlendirmeden sonra ekranda yok. */
  if (!iptalEdildi) toast('Çıkış yapıldı, ama sunucudaki oturum iptal edilemedi. Tekrar giriş yapıp Ayarlar > Güvenlik\'ten "Tüm cihazlarda çıkış" yapın.', 'error');
  store.clear(); navigate('/login', { replace: true });
};
// Tüm cihazlardaki oturumları kapat: sessionVersion bump (tüm access JWT'ler düşer)
// + tüm refresh token'lar iptal. Token sızıntısında kill-switch.
$('#logoutAllBtn').onclick = async () => {
  if (!confirm('Bu hesabın TÜM cihazlardaki oturumları kapatılacak (bu cihaz dâhil). Token sızdığını düşünüyorsan kullan.\n\nDevam edilsin mi?')) return;
  try {
    await api('/api/auth/logout-all', { method: 'POST' });
    toast('Tüm oturumlar kapatıldı. Tekrar giriş yapın.', 'ok');
  } catch (err) {
    toast(err.message, 'error');
  }
  store.clear(); navigate('/login', { replace: true });
};
applyTheme(themeStore.value);
bindThemeControls();
normalizeLegacyRoute();
document.addEventListener('click', (event) => {
  if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  const anchor = event.target.closest?.('a[href]');
  if (!anchor || anchor.target || anchor.hasAttribute('download')) return;
  const url = new URL(anchor.href, location.origin);
  if (url.origin !== location.origin || !isAppRoutePath(url.pathname)) return;
  event.preventDefault();
  navigate(`${url.pathname}${url.search}`);
});
// ───────────────────── Sade alan doğrulaması (native balon YOK) ─────────────────────
/* Kullanıcı isteği (08-08): "hata mesajı kutu içinde çıkmasın, daha sade olsun,
   kırmızı yazı olsun". Chrome'un kendi doğrulama baloncuğu (beyaz kutu +
   turuncu ünlem) kaldırıldı; yerine alanın altında düz kırmızı satır geliyor.

   ⚠️⚠️ İKİ PARÇA BİRLİKTE ÇALIŞIYOR, BİRİNİ KALDIRIRSAN DİĞERİ ÖLÜR:
     1. `form.noValidate` — bu OLMADAN tarayıcı formu kendisi durdurur,
        `submit` olayı HİÇ ateşlenmez ve aşağıdaki kod çalışmaz. Balon geri
        gelir.
     2. Yakalama evresindeki `submit` dinleyicisi — `capture:true` ŞART.
        Formların kendi işleyicileri `form.onsubmit = ...` şeklinde, yani hedef
        evresinde. Belge üzerinde yakalama evresi onlardan ÖNCE çalışıyor;
        `stopPropagation` ile geçersiz form asla kendi işleyicisine ulaşmıyor.
        `capture` olmadan istek yine de sunucuya giderdi.

   ⚠️⚠️ MutationObserver GEREKLİ, tek seferlik tarama YETMEZ. Bu bir SPA:
      formlar `view().innerHTML = ...` ile sonradan basılıyor. Boot anında
      taransaydı yalnız o an ekranda olan form korunurdu; login'e sonradan
      gidildiğinde balon geri gelirdi.

   ⚠️ Mesajlar `textContent` ile yazılıyor, `innerHTML` ile DEĞİL — metnin bir
      kısmı alan etiketinden (DOM'dan) geliyor.

   ⚠️ `checkValidity()` kullanılıyor, `reportValidity()` DEĞİL. İkincisi
      balonu geri getirir. */
let _hataSayaci = 0;

function alanHataMetni(el) {
  const v = el.validity;
  /* ⚠️⚠️ `.set-field` LİSTEYE EKLENDİ (08-14). Yeni panelin form dili bu sınıfı
     kullanıyor; kap listesinde olmadığı için hata mesajları hep genel
     "Bu alanı doldurun."a düşüyordu ve kullanıcı hangi alanın eksik olduğunu
     ancak kırmızı satırın konumundan anlıyordu. */
  const etiket = (el.closest('.frow, .fld, .set-field')?.querySelector('label')?.textContent || '').trim();
  if (v.valueMissing) {
    if (el.type === 'checkbox') return 'Devam etmek için bu kutuyu işaretleyin.';
    if (el.type === 'email') return 'E-posta adresinizi yazın.';
    if (el.type === 'password') return 'Şifrenizi yazın.';
    if (el.tagName === 'SELECT') return 'Bir seçim yapın.';
    return etiket ? etiket + ' alanını doldurun.' : 'Bu alanı doldurun.';
  }
  if (v.typeMismatch && el.type === 'email') return 'Geçerli bir e-posta adresi yazın.';
  if (v.typeMismatch && el.type === 'url') return 'Adres https:// ile başlamalı.';
  if (v.tooShort) return `En az ${el.minLength} karakter olmalı.`;
  /* ⚠️ `title` VARSA O KAZANIR (08-14): "Bu alanın biçimi uygun değil." cümlesi
     hangi biçimin beklendiğini söylemiyor ve fatura formunda tam bu yüzden
     çıkmaza dönüyordu (telefon/ad desenleri eklendi, kullanıcı neyi
     düzelteceğini göremiyordu). Alanlar beklenen biçimi `title` ile taşıyor. */
  if (v.patternMismatch) return String(el.title || '').trim() || 'Bu alanın biçimi uygun değil.';
  // Son çare: tarayıcının kendi metni (balon değil, sadece metin).
  return el.validationMessage || 'Bu alan geçersiz.';
}

function alanHatasiGoster(el, metin) {
  // ⚠️ `.set-field` burada da şart: yoksa hata satırı flex bir satırın içine
  //    girip input ile düğmenin arasına sıkışıyor (gerekçe `alanHataMetni`de).
  const kap = el.closest('.frow, .fld, .frow-flex, .set-field') || el.parentElement;
  if (!kap) return;
  const id = `fhata-${++_hataSayaci}`;
  const p = document.createElement('p');
  p.className = 'fhata';
  p.id = id;
  // rol=alert: ekran okuyucu satırı belirdiği anda okusun.
  p.setAttribute('role', 'alert');
  p.textContent = metin;
  kap.appendChild(p);
  el.setAttribute('aria-invalid', 'true');
  el.setAttribute('aria-describedby', id);
}

function alanHatasiTemizle(kok) {
  kok.querySelectorAll('.fhata').forEach((x) => x.remove());
  kok.querySelectorAll('[aria-invalid="true"]').forEach((x) => {
    x.removeAttribute('aria-invalid');
    x.removeAttribute('aria-describedby');
  });
}

/**
 * Bir formu SADE hata satırlarıyla doğrular; geçerliyse true döner.
 *
 * ⚠️⚠️ `form.reportValidity()` YERİNE BUNU KULLAN. `reportValidity()`
 *    `noValidate` bayrağını dinlemez ve TARAYICI BALONCUĞUNU yine gösterir —
 *    08-08'de fatura formunda tam bu oldu: bütün formlarda baloncuk
 *    kaldırılmıştı ama checkout yolunda geri geliyordu, çünkü orası submit
 *    olayından değil doğrudan `reportValidity()`den geçiyor.
 * ⚠️ Yakalama evresindeki submit dinleyicisi bu yolu GÖRMÜYOR (form hiç
 *    submit edilmiyor, buton `onclick` ile checkout'u başlatıyor).
 */
function formGecerliMi(form) {
  if (!form) return false;
  alanHatasiTemizle(form);
  const hatalilar = Array.from(form.elements).filter((el) => el.willValidate && !el.checkValidity());
  if (!hatalilar.length) return true;
  hatalilar.forEach((el) => alanHatasiGoster(el, alanHataMetni(el)));
  hatalilar[0].focus();
  hatalilar[0].scrollIntoView({ block: 'center', behavior: 'smooth' });
  return false;
}

function sadeDogrulamaKur() {
  const balonuKapat = (kok) => {
    if (kok.nodeType !== 1 && kok.nodeType !== 9) return;
    if (kok.tagName === 'FORM') kok.noValidate = true;
    kok.querySelectorAll?.('form').forEach((f) => { f.noValidate = true; });
  };
  balonuKapat(document);
  new MutationObserver((kayitlar) => {
    kayitlar.forEach((k) => k.addedNodes.forEach(balonuKapat));
  }).observe(document.documentElement, { childList: true, subtree: true });

  document.addEventListener('submit', (e) => {
    const f = e.target;
    if (!(f instanceof HTMLFormElement)) return;
    alanHatasiTemizle(f);
    const hatalilar = Array.from(f.elements).filter((el) => el.willValidate && !el.checkValidity());
    if (!hatalilar.length) return;
    e.preventDefault();
    e.stopPropagation();
    hatalilar.forEach((el) => alanHatasiGoster(el, alanHataMetni(el)));
    hatalilar[0].focus();
  }, true);

  /* ─── TELEFONU ODAKTAN ÇIKARKEN E.164'E ÇEVİR ───
     ⚠️⚠️ ARTIK HEDEF BİÇİM `0555…`, `+90555…` DEĞİL (08-19). Türkiye'de kimse
        telefonunu ülke koduyla yazmıyor; alanı kullanıcı adına `+90`lıya
        çevirmek yazdığı şeyin kabul edilmediği izlenimi veriyordu. E.164
        dönüşümü artık sunucuda, iyzico sınırında yapılıyor
        (`services/payments/telefon.js`). Burada yapılan iş yalnız ayırıcıları
        düşürmek ve `+90`/`90`/`00 90` ile yazılmışı Türk yazımına geri almak.
     ⚠️ `blur` KABARMAZ, yakalama evresi ŞART (`true`); `focusout` yerine blur
        seçildi ki dinleyici yalnız alanın kendisinde koşsun.
     ⚠️ TEK DİNLEYİCİ, BELGE ÜZERİNDE: fatura formu iki yüzeyde (panel +
        sihirbaz) ve her yeniden çizimde sıfırdan basılıyor; alana tek tek
        bağlamak hem birikirdi hem yeni yüzeyde unutulurdu. */
  /* ─── KART TİPİ SEÇİMİ ───
     ⚠️ Değişince sihirbaz yeniden çiziliyor: sipariş özetindeki tutar, alt
        satır ve düğmenin taşıdığı paket kimliği hep seçime bağlı. Yalnız
        değişkeni güncelleyip çizmemek, ekranda eski tutarı bırakırdı.
     ⚠️ `zorla: true` gerekmiyor: bu seçim kart formu gömülmeden ÖNCE yapılıyor
        (form varken sihirbaz zaten çizilmiyor, o koruma yerinde kalsın). */
  document.addEventListener('change', (e) => {
    const el = e.target;
    if (!el || el.name !== 'kartTipi') return;
    onboardingWizard.kartTipi = el.value === 'banka' ? 'banka' : 'kredi';
    renderOnboardingWizard();
  });

  document.addEventListener('blur', (e) => {
    const el = e.target;
    if (!el || el.tagName !== 'INPUT' || el.name !== 'gsmNumber') return;
    const yeni = telefonNormalize(el.value);
    if (yeni !== el.value) el.value = yeni;
    telefonKuraliniUygula(el);
  }, true);

  // Kullanıcı düzeltmeye başlayınca o alanın satırı hemen gitsin.
  const temizle = (e) => {
    const el = e.target;
    if (!el?.getAttribute || el.getAttribute('aria-invalid') !== 'true') return;
    el.removeAttribute('aria-invalid');
    const id = el.getAttribute('aria-describedby');
    if (id) document.getElementById(id)?.remove();
    el.removeAttribute('aria-describedby');
  };
  document.addEventListener('input', temizle, true);
  document.addEventListener('change', temizle, true);
}

sadeDogrulamaKur();

/* ═══════════ GOOGLE DÖNÜŞÜ ═══════════
   Callback adrese HİÇBİR SIR koymuyor; yalnız `?google=1` işareti bırakıyor.
   Oturumun kendisi `HttpOnly` çerezdeki tek kullanımlık bilette ve buradan
   POST ile takas ediliyor (gerekçesi `controllers/googleAuthController.js`
   başlığında: adreste taşınan jeton gtag'e, vekil log'una ve Referer'a sızıyor).

   ⚠️ İŞARET ADRESTEN HEMEN SİLİNİYOR: kullanıcı sayfayı yenilerse ikinci bir
      takas denemesi olmasın (bilet zaten tükendiği için "geçersiz" hatası
      verir ve sebepsiz görünürdü). */
const GOOGLE_HATA_METNI = {
  iptal: 'Google ile giriş iptal edildi.',
  state: 'Google giriş isteğinin süresi doldu. Tekrar deneyin.',
  profil: 'Google hesabı okunamadı. Tekrar deneyin.',
  dogrulanmamis: 'Google hesabınızın e-postası doğrulanmamış; bu adresle giriş yapılamıyor.',
  'baska-hesap': 'Bu e-posta başka bir Google hesabına bağlı. Parolanızla giriş yapın.',
  bilet: 'Giriş oturumu açılamadı. Birkaç saniye sonra tekrar deneyin.',
  kapali: 'Google ile giriş şu anda kapalı.',
  /* ⚠️ Gerekçe METNİ burada gösterilemiyor: geri dönüş bir 302 ve adreste
     yalnız kod taşınıyor; gerekçeyi adrese koymak onu tarayıcı geçmişine,
     Referer başlığına ve sunucu erişim kayıtlarına yazardı. Parola yolunda
     gerekçe yanıt gövdesinde geliyor. */
  yasakli: 'Bu hesap askıya alındı. Ayrıntı için destek ile iletişime geçin.',
  'ag-yasagi': 'Bu ağdan giriş ve kayıt geçici olarak kapalı. Destek ile iletişime geçin.',
};

function googleIsaretiniSil() {
  const u = new URL(location.href);
  u.searchParams.delete('google');
  u.searchParams.delete('google_hata');
  history.replaceState({}, '', u.pathname + (u.search || '') + u.hash);
}

/* ═══════════ SEARCH CONSOLE DÖNÜŞÜ ═══════════
   ⚠️⚠️ SUNUCU DÖRT YILDIR SONUÇ BİLDİRİYOR, PANEL HİÇ OKUMUYORDU (08-20
      denetiminde ölçüldü). `gscCallback` her dalda `…?gsc=<durum>` ile panele
      dönüyor (`connected`, `noproperty`, `norefresh`, `error`) ama hiçbir panel
      kodu bu parametreye bakmıyordu: kullanıcı Google'dan geri geliyor, ekranda
      HİÇBİR ŞEY değişmiyor ve bağlantının kurulup kurulmadığını ancak SEO
      ekranını açıp kartı okuyarak anlıyordu. Başarısızlıkta ise hiçbir sebep
      görünmüyordu.
   ⚠️ `state` durumu 08-20'de eklendi: state bu tarayıcıya ait değil. Meşru
      sebebi de var (consentUrl'i başka bir tarayıcı profilinde açmak), o yüzden
      cümle suçlayıcı değil yönlendirici.
   ⚠️ İşaret adresten SİLİNİYOR: yenilemede aynı mesaj tekrar çıkmasın. */
const GSC_DONUS_METNI = {
  connected: ['Search Console bağlandı. Veriler birkaç dakika içinde görünür.', 'ok'],
  noproperty: ['Google hesabında bu siteyle eşleşen bir Search Console property bulunamadı. Doğru hesapla bağlandığından emin ol.', 'error'],
  norefresh: ['Google kalıcı izin vermedi; bağlantı saklanamadı. Tekrar dene ve izin ekranında "İzin ver" de.', 'error'],
  error: ['Search Console bağlantısı tamamlanamadı. Tekrar dene.', 'error'],
  state: ['Bağlantı, başlattığın tarayıcıda tamamlanmalı. Aynı tarayıcıda "Search Console bağla"ya yeniden bas.', 'error'],
};

function gscDonusunuIsle() {
  const p = new URLSearchParams(location.search);
  const durum = p.get('gsc');
  if (!durum) return;
  const u = new URL(location.href);
  u.searchParams.delete('gsc');
  history.replaceState({}, '', u.pathname + (u.search || '') + u.hash);
  const m = GSC_DONUS_METNI[durum];
  if (m) toast(m[0], m[1]);
}

async function googleDonusunuIsle() {
  const p = new URLSearchParams(location.search);
  const hata = p.get('google_hata');
  if (hata) {
    googleIsaretiniSil();
    toast(GOOGLE_HATA_METNI[hata] || 'Google ile giriş tamamlanamadı.', 'error');
    return false;
  }
  if (p.get('google') !== '1') return false;
  googleIsaretiniSil();
  try {
    const resp = await api('/api/auth/google/exchange', { method: 'POST', auth: false });
    /* ⚠️⚠️ TOTP AÇIKSA BURADA HENÜZ OTURUM YOK. Sunucu bilerek token
       göndermiyor; elinde yalnız "şu kullanıcı ikinci adımı bekliyor" diyen
       tek kullanımlık bir bilet var. `route()` ÇAĞRILMAMALI, yoksa token
       olmadığı için kullanıcıyı `/login`e atar ve kod ekranı hiç görünmez;
       o yüzden burada `'ikiAsamali'` dönüyor (bkz. dosya sonu). */
    if (resp.totpRequired) {
      googleIkiAsamaliSor(resp.dogrulamaBileti);
      return 'ikiAsamali';
    }
    googleOturumunuKur(resp);
    return true;
  } catch (err) {
    toast(err.message || 'Google girişi tamamlanamadı.', 'error');
    return false;
  }
}

/**
 * Google dönüşünün oturum kurma adımı — iki yerden çağrılıyor: doğrudan takas
 * ve ikinci adım sonrası. İki sunucu cevabı da AYNI alanları taşıyor, o yüzden
 * tek yazıcı; ikizleyip birini güncellemek bu depodaki bilinen hata sınıfı.
 */
function googleOturumunuKur(resp) {
  store.token = resp.token;
  store.refreshToken = resp.refreshToken;
  store.role = resp.role;
  /* ⚠️⚠️ YENİ KULLANICI İÇİN SİHİRBAZ KAYDI BURADA AÇILIYOR, YOKSA BOŞ PANELE
       DÜŞÜYOR. Callback `/kurulum`a yönlendiriyor ama `route()` o adresi
       KAYITLI SİHİRBAZ VARSA açıyor; kayıt yoksa hüküm net ve doğru:
       "kurulum yok, panele git" (gerekçesi bu dosyada, `SIHIRBAZ_ADRESI`
       dalında). Google akışı hesabı sunucu tarafında açtığı için buradan
       geçmiyordu, yani kaydolan kullanıcı sitesini hiç girmeden, taraması hiç
       başlamadan boş bir panelde kalıyordu.
       `signup: true` üst çubukta "Hesap" adımını da gösteriyor (hesap gerçekten
       açıldı), `step: 1` ise SİTE adımı: `step: 0` `accountStepContent()`
       döndürür ve hesabı ZATEN olan kullanıcıya "Hesabını oluştur" formu
       çıkardı (aynı hata 08-14'te ödeme dalında ölçülmüştü). */
    if (resp.yeni) {
      onboardingWizard.signup = true;
      onboardingWizard.step = 1;
      onboardingWizard.odemeBekliyor = false;
      onboardingWizard.hesapAdi = String(resp.ad || '').trim();
      sihirbazDurumunuYaz();
    }
    /* ⚠️ Parola geçersiz kılındıysa SÖYLENİYOR. Sessiz geçmek, kullanıcının bir
       daha parolayla giremeyeceğini gizlemek olurdu; sebebi de yazılı
       (`services/auth/googleHesap.js` pre-hijacking savunması). */
    if (resp.parolaIptal) {
      toast('Güvenlik nedeniyle eski parolanız geçersiz kılındı. Parola ile de girmek isterseniz "Şifremi unuttum" ile yeni bir parola belirleyin.', 'error');
    }
}

window.addEventListener('popstate', route);
/* ⚠️ TAKAS `route()`TAN ÖNCE: token yerleşmeden yönlendirici koşarsa kullanıcıyı
   `/login`e atar ve Google akışı her seferinde başa döner. */
/* ⚠️ İkinci adım ekranı açıldıysa `route()` ÇAĞRILMIYOR: token henüz yok,
   yönlendirici kullanıcıyı `/login`e atıp kod ekranını siler. */
googleDonusunuIsle().then((sonuc) => { gscDonusunuIsle(); if (sonuc !== 'ikiAsamali') route(); }).catch(function(){ gscDonusunuIsle(); route(); });
