/**
 * Bağımsız ödeme sayfası (`/odeme`).
 *
 * ⚠️⚠️ NEDEN AYRI SAYFA: iyzico'nun kart formu IFRAME DEĞİL, bizim DOM'umuza
 *    çiziliyor. Panelin içinde denendiğinde panel CSS'i onun markup'ına düştü
 *    ve 08-13'te üç ayrı çakışma ölçüldü (boş kabın kenarlığı, `[hidden]`
 *    kuralının iyzico'nun ekran geçişlerini kilitlemesi, koyu tema
 *    override'ları). Burada Tailwind ve panel teması hiç yüklenmiyor, yani
 *    çakışacak kural yok. Detay `odeme.html` başındaki notta.
 *
 * ⚠️ AKIŞ: sihirbaz fatura bilgilerini toplar → `sessionStorage`a yazar →
 *    buraya YÖNLENDİRİR. Checkout isteğini BU SAYFA atıyor; böylece
 *    `checkoutFormContent` sayfalar arası taşınmıyor (uzun HTML'i
 *    sessionStorage'a koymak hem kırılgan hem gereksiz).
 *
 * ⚠️⚠️ ANAHTARIN ÖMRÜ (08-14, iki kez düzeltildi): eskiden okur okumaz
 *    siliniyordu ve "Tekrar dene" ile kip yedeği çalışmıyordu. Sonra 45 dakika
 *    yaşar hâle geldi ama bu sefer HER ziyarette yeni bir checkout isteği
 *    atılıyordu: ödemesi geçmiş kullanıcı geri tuşuna basınca sunucu 409
 *    "mevcut abonelik var" diyor, ekran da "Kartından para çekilmedi." yazıyordu.
 *    Bugünkü kural: anahtar 45 dakika yaşıyor AMA checkout oturumu açılınca
 *    `kullanildi` damgası alıyor. Damgalı anahtarla yeniden istek YALNIZ iki
 *    yolda atılıyor: adres `?tekrar=1` ile açıldıysa (hata kutusundaki düğme)
 *    ya da kip yedeği sayfayı kendi yenilediyse (tek kullanımlık bayrak).
 */

const ANAHTAR = 'okami:odeme-istegi';
/* ⚠️ İKİ SAYFA HİÇBİR MODÜL PAYLAŞMIYOR (gerekçe dosya başında): bu iki anahtar
   adı `public/app.js` içinde de yazılı (`ODEME_ISTEK_ANAHTARI`,
   `ODEME_DUZELT_ANAHTARI`, `ODEME_ANAHTARI`) ve elle senkron tutuluyor. Birini
   değiştirirsen diğerini de değiştir. */
const DUZELT_ANAHTARI = 'okami:odeme-duzelt';
const PAKET_ANAHTARI = 'okami:odeme-paketi';
/* ⚠️ DÖNÜŞ İŞARETİ: checkout oturumu açılınca `oturumAcildi` bırakıyor, panel
   (`app.js` → `odemeDonusIsareti`) okuyup tek kullanımlık siliyor. Adı orada da
   yazılı, elle senkron. `localStorage`, sessionStorage DEĞİL (gerekçe
   `oturumAcildi` başında: 3DS bazı bankalarda yeni bağlam açıyor). */
const DONUS_ANAHTARI = 'okami:odeme-donus';
/* ——— KİP YEDEĞİ (responsive → popup) ———
   ⚠️⚠️ `responsive` kipte iyzico formu bizim verdiğimiz kaba çiziyor; `popup`
      kipte kendi tam ekran katmanını açıyor. Panelde popup istenmiyordu
      ("bir yerden çıkmasın") ama BURASI zaten ödemeye ayrılmış boş bir sayfa:
      burada popup, ekranın kendisi demek, üstüne bindiği bir içerik yok.
   ⚠️ Bu yüzden responsive çizilmezse otomatik olarak popup'a düşüyoruz. Tek
      turda cevap alınsın diye: kullanıcıya "olmadı" deyip beklemek yerine
      ikinci kipi kendisi deniyor.
   ⚠️ NEDEN YENİDEN YÜKLEME GEREKİYOR: `window.iyziInit` bir kez tanımlandıktan
      sonra SIFIRLANAMIYOR, yani aynı sayfada ikinci bir kip denenemiyor.
      Kip `sessionStorage`da taşınıyor ve yeniden yüklemede okunuyor. */
const KIP_ANAHTARI = 'okami:odeme-kip';
/* ⚠️ TEK KULLANIMLIK YEDEK BAYRAĞI: `KIP_ANAHTARI` sekme boyunca 'popup'
   kalıyor, yani "kip popup mu" sorusu "bu yükleme yedek tur mu" sorusunun
   yerine GEÇMEZ. Geçseydi, popup'a düşmüş bir sekmede her `/odeme` ziyareti
   yeniden checkout isteği atardı ve 409 yalanı geri gelirdi. */
const YEDEK_TUR_ANAHTARI = 'okami:odeme-yedek-tur';
const yuva = document.getElementById('odemeYuva');
const durumEl = document.getElementById('odemeDurum');

function kipOku() {
  try { return sessionStorage.getItem(KIP_ANAHTARI) === 'popup' ? 'popup' : 'responsive'; }
  catch { return 'responsive'; }
}
function popupaDusVeYenile() {
  try {
    sessionStorage.setItem(KIP_ANAHTARI, 'popup');
    sessionStorage.setItem(YEDEK_TUR_ANAHTARI, '1');
  } catch { return false; }
  window.location.reload();
  return true;
}
/** Bu yükleme kip yedeğinin kendi yenilemesi mi? Okurken siliniyor. */
function yedekTurMu() {
  try {
    const v = sessionStorage.getItem(YEDEK_TUR_ANAHTARI);
    if (v) sessionStorage.removeItem(YEDEK_TUR_ANAHTARI);
    return v === '1';
  } catch { return false; }
}
/** Hata kutusundaki "Tekrar dene" bağlantısı `?tekrar=1` ile geliyor. */
function tekrarIstendiMi() {
  try { return new URLSearchParams(window.location.search).get('tekrar') === '1'; }
  catch { return false; }
}
/**
 * `?tekrar=1`i adres çubuğundan siler (okunduktan HEMEN sonra çağrılır).
 *
 * ⚠️⚠️ ÖLÇÜLEN KUSUR (08-14, üçüncü tur): parametre adreste kalıyordu, yani
 *    geçmiş kaydına her geri dönüş/yenileme damga kapısını ATLAYIP yeni bir
 *    checkout POST'u atıyordu. Ödeme geçmişse sunucu 409 veriyor ve mesaj
 *    doğru çıkıyor (yani yalan yok), ama istek gereksiz ve kapının tek
 *    kullanımlık olması gerekiyordu; bir URL parametresiyle süresiz
 *    aşılabiliyordu.
 * ⚠️ `replaceState`, `pushState` DEĞİL: yeni bir geçmiş kaydı yaratmak geri
 *    tuşunu kırar. Diğer parametreler korunuyor (bugün başkası yok, ileride
 *    eklenirse sessizce düşmesin).
 */
function tekrarBayraginiSil() {
  try {
    const u = new URL(window.location.href);
    if (!u.searchParams.has('tekrar')) return;
    u.searchParams.delete('tekrar');
    const qs = u.searchParams.toString();
    window.history.replaceState(null, '', u.pathname + (qs ? `?${qs}` : '') + u.hash);
  } catch { /* history kapalı/eski tarayıcı: parametre kalır, davranış eski hâline döner */ }
}

/* CSP nonce: iyzico'nun satır içi başlatma betiğini yetkilendirmek için gerekli.
   ⚠️ `document.currentScript` modülde HER ZAMAN null; kardeş etiketten okunuyor.
   ⚠️ `[nonce]` öznitelik seçicisi işe yaramaz (tarayıcı içerik özniteliğini
      ayrıştırdıktan sonra siler); IDL özelliği `.nonce` okunabilir kalır. */
const CSP_NONCE = document.querySelector('script[src*="/odeme.js"]')?.nonce || '';

const cspIhlalleri = [];
document.addEventListener('securitypolicyviolation', (e) => {
  const u = e.blockedURI || '';
  if (u && !cspIhlalleri.includes(u)) cspIhlalleri.push(u);
});

function esc(v) {
  return String(v ?? '').replace(/[&<>"']/g, (c) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
  ));
}
function tl(n) {
  const s = Number(n);
  return Number.isFinite(s) ? `₺${s.toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : '';
}

/**
 * ÖDEME SAYFASINDAN ÇIKIŞ HEDEFİ, TEK KAYNAK.
 *
 * Kullanıcı ödemeden vazgeçtiğinde (üst çubuk) ya da fatura verisi reddedildiğinde
 * (400 dalı) aynı soruya cevap veriyoruz: bu kişi nereden geldi?
 *   · sihirbazdan (kayıt akışı) → `/dashboard` + `PAKET_ANAHTARI`; `route()` o
 *     anahtarı okuyup sihirbazı DOĞRUDAN fatura/ödeme adımında yeniden kuruyor
 *     (`saklananOdemePaketi`). Anahtar yazılmazsa kullanıcı panele düşer ve
 *     formu bir daha göremez.
 *   · panelden (mevcut müşteri, Faturalandırma ekranından checkout) → `/billing`;
 *     fatura formu ve paket kartları orada.
 *
 * ⚠️⚠️ 08-14 KULLANICI DÜZELTMESİ: üst çubuktaki bağlantı "Vazgeç ve panele dön"
 *    diyip koşulsuz `/dashboard`a gidiyordu. Ödemeden vazgeçen kullanıcı panelin
 *    genel bakışına düşünce akış bitmiş gibi görünüyordu ("bu kısım panele dön
 *    olmamalı hesap kısmına geri atmalı"). Artık geldiği yere dönüyor.
 * ⚠️ İKİ ÇAĞIRAN TEK MANTIK PAYLAŞIYOR: ayrı ayrı yazılsaydı biri düzeltilip
 *    diğeri unutulurdu (bu dosyada aynı sınıftan hata daha önce yaşandı).
 * ⚠️ ETİKET İKİ BAĞLAMDA DA DOĞRU: her iki hedefte de kullanıcıyı karşılayan
 *    şey fatura bilgileri formu.
 */
function donusHedefi(istek) {
  if (istek && istek.sihirbaz && istek.packageId) {
    return { yol: '/dashboard', etiket: 'Vazgeç, fatura bilgilerine dön', sihirbaz: true, packageId: String(istek.packageId) };
  }
  return { yol: '/billing', etiket: 'Vazgeç, fatura bilgilerine dön', sihirbaz: false, packageId: '' };
}

/**
 * Hedefe gitmeden HEMEN ÖNCE bırakılması gereken iz (yalnız sihirbaz bağlamı).
 *
 * ⚠️⚠️ NEDEN AYRI FONKSİYON, NEDEN SAYFA AÇILIŞINDA YAZILMIYOR: `PAKET_ANAHTARI`
 *    tek kullanımlık ama YAZILDIĞI andan itibaren yaşıyor; sayfa açılır açılmaz
 *    yazsaydık ödemesini TAMAMLAYAN kullanıcı bile bir sonraki panel ziyaretinde
 *    ödeme adımına fırlatılırdı (dönüş işareti okunduktan sonraki ilk ziyaret).
 *    Bu yüzden yalnız kullanıcı gerçekten vazgeçtiğinde (tıklama anında) yazılıyor.
 *
 * ⚠️⚠️ DÖNÜŞ İŞARETİ DE BURADA SİLİNİYOR (08-14, tarayıcıda ölçüldü). Kart formu
 *    çizilince `oturumAcildi` `DONUS_ANAHTARI`nı bırakıyor ("ödeme oturumu
 *    açıldı"). Kullanıcı VAZGEÇİP panele dönünce `route()` o işareti okuyup
 *    `odemeDonusunuIsle`ye giriyor ve ekrana *"Ödemen henüz doğrulanmadı. Banka
 *    onayı gecikmiş olabilir; birkaç dakika sonra bu ekranı yenile."* yazıyordu.
 *    Ortada bir ödeme YOK: kullanıcı kart bilgisi girmeden çıktı. Bu, bu turda
 *    ödeme işareti etrafında düzelttiğimiz sınıfın aynısı (işareti "ödendi"
 *    sanmak); burada da "ödeme denendi" sanılıyordu.
 * ⚠️ SİLME KOŞULSUZ: paket izi yalnız sihirbaz bağlamında yazılıyor ama dönüş
 *    işareti panelden gelen kullanıcıda da bırakılabiliyor (`oturumAcildi`
 *    `istek.sihirbaz` bakıyor, yine de gelecekte değişirse iz kalmasın).
 *    Vazgeçmek her bağlamda "bu turda ödeme yok" demek.
 * ⚠️ TAHSİLAT HÜKMÜ VERMİYORUZ: işaretin silinmesi "ödenmedi" demek değil,
 *    "bu ziyaret bir ödeme dönüşü değil" demek. Gerçek hüküm sunucuda
 *    (`?status=success` / `/billing/status` abonelik kaydı) ve o yol açık kalıyor.
 */
function donusIzleriniBirak(hedef) {
  try { localStorage.removeItem(DONUS_ANAHTARI); } catch { /* depo kapalı: eski davranış */ }
  if (!hedef || !hedef.sihirbaz || !hedef.packageId) return;
  try { sessionStorage.setItem(PAKET_ANAHTARI, hedef.packageId); } catch { /* depo kapalı: panele düşer, eski davranış */ }
}

/**
 * Üst çubuktaki "Vazgeç" bağlantısını bağlama göre yeniden yazar.
 *
 * ⚠️ Bağlantı KALDIRILMIYOR: kart formu çizilmişken koşulsuz tek çıkış o
 *    (08-14 kararı); kaldırmak kullanıcıyı ekranda kilitlerdi.
 * ⚠️ `href` yine de doğru adresi taşıyor (tıklama işleyicisi yalnız izi
 *    bırakıyor, gezinmeyi engellemiyor): JS hatası olsa bile bağlantı çalışır.
 */
function vazgecBaglantisiniKur(istek) {
  const a = document.getElementById('sfVazgec');
  if (!a) return;
  const hedef = donusHedefi(istek);
  a.setAttribute('href', hedef.yol);
  a.textContent = hedef.etiket;
  a.addEventListener('click', () => { donusIzleriniBirak(hedef); });
}

/**
 * Formu doldurduğu yere geri dönebilmesi için gereken izleri bırakır.
 *
 * ⚠️⚠️ 400 = "gönderdiğin veri hatalı". Aynı profili yeniden göndermenin başarı
 *    ihtimali SIFIR, o yüzden o durumda "Tekrar dene" gösterilmiyor; kullanıcı
 *    formun olduğu ekrana dönüyor. Sunucunun cümlesi de taşınıyor, yoksa geri
 *    dönmenin faydası olmaz (hangi alanı düzelteceğini bilemez).
 * ⚠️ Hedef `donusHedefi` ile ORTAK (gerekçe orada); burada iz HEMEN bırakılıyor
 *    çünkü ekrandaki tek anlamlı eylem o düğme ve düğme düz bir bağlantı.
 * ⚠️ İstek anahtarı SİLİNMİYOR: alanları geri dolduran `faturaFormunuDoldur`
 *    tam onu okuyor. Yeni deneme `startCheckout` içinde taze bir anahtar yazar.
 */
function duzeltmeYoluHazirla(istek, mesaj) {
  try {
    sessionStorage.setItem(DUZELT_ANAHTARI, JSON.stringify({ mesaj: String(mesaj || ''), t: Date.now() }));
  } catch { /* depo kapalı: not düşemeyiz, dönüş yolu yine de çalışır */ }
  const hedef = donusHedefi(istek);
  donusIzleriniBirak(hedef);
  return hedef.yol;
}

/**
 * @param secenek `{ durum, tekrar, duzeltYolu, duzeltEtiket }` (HTTP durumu,
 *    "Tekrar dene" gösterilsin mi, forma dönüş adresi ve düğme yazısı).
 *
 * ⚠️⚠️ "KARTINDAN PARA ÇEKİLMEDİ" HER HATADA DOĞRU DEĞİL (08-14 denetim
 *    bulgusu). Bu cümle koşulsuz basılıyordu; ödemesi GEÇMİŞ kullanıcı geri
 *    tuşuyla dönünce sunucu 409 "Bu workspace için mevcut bir abonelik var."
 *    diyor ve ekran onun üstüne "para çekilmedi" yazıyordu. Yani parası
 *    çekilmiş insana çekilmediğini söylüyorduk.
 * ⚠️ 409 = abonelik zaten var: burada tahsilat YAPILMIŞ olabilir, hüküm
 *    vermiyoruz; kullanıcıyı planını görebileceği yere yolluyoruz.
 * ⚠️⚠️ 400 = VERİ HATALI, "Tekrar dene" MATEMATİKSEL OLARAK ÇALIŞAMAZ (08-14
 *    denetim bulgusu). O düğme `sessionStorage`daki AYNI profili yeniden
 *    gönderiyordu; sunucu telefonu E.164 istediği (ya da ad tek kelime olduğu)
 *    için aynı 400 sonsuza kadar dönüyordu. Tek çıkış "Panele dön"dü ve form
 *    saklanmadığı için yedi alan baştan dolduruluyordu. Artık birincil düğme
 *    "Bilgileri düzelt" ve formun olduğu ekrana götürüyor.
 * ⚠️ Diğer hatalar checkout AÇILMADAN önce oluşuyor (istek reddedildi, plan
 *    referansı yok, form çizilemedi); orada cümle doğru ve "Tekrar dene" kalıyor.
 *
 * ⚠️⚠️ GENEL "PANELE DÖN" DÜĞMESİ KALDIRILDI (08-14 kullanıcı isteği). Her dal
 *    artık kendi ANLAMLI devam yolunu gösteriyor; hiçbir dal çıkışsız kalmıyor
 *    (aşağıdaki `eylemler` listesi boş kalırsa son çare basılıyor). Sayfanın üst
 *    çubuğundaki vazgeçme bağlantısı YERİNDE: kart formu açıkken tek koşulsuz
 *    çıkış o, kaldırmak kullanıcıyı ekranda kilitlerdi. Metni ve hedefi 08-14'te
 *    bağlama bağlandı (bkz. `donusHedefi`): panele değil, geldiği fatura
 *    ekranına götürüyor.
 */
function hataGoster(mesaj, ayrinti, secenek) {
  const durum = secenek && secenek.durum;
  const abonelikVar = durum === 409;
  /* ⚠️ İKİ AYRI SORU: (a) metin 400'e mi ait, (b) forma dönüş düğmesi var mı.
     "Ödeme bilgileri bulunamadı." dalında düğme VAR ama "girdiğin bilgileri
     koruduk" cümlesi YANLIŞ olurdu (ortada saklanmış bir şey yok). */
  const veriHatasi = durum === 400;
  const duzeltVar = Boolean(secenek && secenek.duzeltYolu);
  const tekrarGoster = !abonelikVar && !duzeltVar && (!secenek || secenek.tekrar !== false);
  const alt = abonelikVar
    ? 'Bu iş yerinde zaten bir abonelik kaydı var. Ödemen geçtiyse planın panelde görünür, görünmüyorsa bize yaz.'
    : veriHatasi
      ? 'Kartından para çekilmedi. Girdiğin bilgileri koruduk, düzeltmen gereken alanı işaretledik.'
      : 'Kartından para çekilmedi.';
  const baslik = abonelikVar
    ? 'Ödeme yeniden başlatılamadı.'
    : veriHatasi ? 'Fatura bilgileri kabul edilmedi.' : 'Ödeme başlatılamadı.';
  const eylemler = [];
  if (duzeltVar) {
    const etiket = (secenek && secenek.duzeltEtiket) || 'Bilgileri düzelt';
    eylemler.push(`<a class="sf-btn" href="${esc(secenek.duzeltYolu)}">${esc(etiket)}</a>`);
  }
  if (tekrarGoster) eylemler.push('<a class="sf-btn" href="/odeme?tekrar=1">Tekrar dene</a>');
  // 409: tahsilat yapılmış OLABİLİR; anlamlı devam "planını gör", genel panel değil.
  if (abonelikVar) eylemler.push('<a class="sf-btn" href="/billing">Planımı gör</a>');
  /* ⚠️ SON ÇARE: hiçbir dal eylemsiz kalmasın. Yeni bir çağrı biçimi eklenip
     buradaki koşullardan hiçbiri tutmazsa kullanıcı ekranda kilitli kalırdı. */
  if (!eylemler.length) eylemler.push('<a class="sf-btn" href="/billing">Faturalandırmaya git</a>');
  yuva.innerHTML = `<div class="sf-hata">
    <b>${baslik}</b>
    ${esc(mesaj || 'Bilinmeyen hata')}
    <span class="sf-ayrinti">${alt}${ayrinti ? ` ${esc(ayrinti)}` : ''}</span>
    ${/* İlk düğmeden sonrakiler ayrılsın: .sf-btn kendi boşluğunu taşımıyor,
         bugün her dalda tek eylem var ama iki eylemli bir dal eklenirse
         düğmeler bitişik çizilirdi. */
      eylemler.map((h, i) => (i === 0 ? h : h.replace('<a ', '<a style="margin-left:8px" '))).join('')}
  </div>`;
}

/**
 * Sihirbazın adım çubuğunu çizer: Hesap bitti, Ödeme aktif, kalanı bekliyor.
 *
 * ⚠️⚠️ ETİKETLER `app.js`teki `WIZARD_STEPS` + paketli akışın başındaki
 *    'Hesap' ve 'Ödeme' ile BİREBİR OLMALI. Orada bir adım eklenir/çıkarılırsa
 *    burası da güncellenmeli; iki liste ayrışırsa kullanıcı ödeme sayfasında
 *    farklı, sihirbazda farklı bir yol haritası görür.
 * ⚠️ Yalnız kayıt sihirbazından gelindiğinde çağrılıyor. Panelin
 *    faturalandırma ekranından gelen kullanıcının sihirbazı yok; ona 7 adımlık
 *    bir kurulum yolu göstermek yanlış olurdu.
 */
/* ⚠️ 'Tarama' 08-14'te KALDIRILDI: kurulum bitince kullanıcı doğrudan panele
   gidiyor, tarama arka planda koşuyor. `app.js`teki `WIZARD_STEPS` ile birebir
   kalmalı; bu satır o listeden türetilemiyor çünkü iki sayfa hiçbir modülü
   paylaşmıyor (gerekçe dosya başında). */
const SIHIRBAZ_ADIMLARI = ['Hesap', 'Ödeme', 'Site', 'İşletme', 'Rakipler', 'Kurulum'];
const TIK = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"><path d="m5 12 5 5 9-11"/></svg>';

function adimlariCiz() {
  const kap = document.getElementById('sfAdimlar');
  if (!kap) return;
  const AKTIF = 1; // 0 tabanlı: 'Ödeme'
  kap.innerHTML = SIHIRBAZ_ADIMLARI.map((etiket, i) => {
    const sinif = i < AKTIF ? ' bitti' : (i === AKTIF ? ' aktif' : '');
    const ic = i < AKTIF ? TIK : String(i + 1);
    return `<div class="sf-adim${sinif}"><span class="sd">${ic}</span><span class="sl">${esc(etiket)}</span></div>`;
  }).join('');
  kap.hidden = false;
}

/**
 * Ödeme özetindeki özellik listesi — PAKETİN GERÇEK LİMİTLERİNDEN türetiliyor.
 *
 * ⚠️⚠️ ESKİ HÂLİ SATIN ALMA ANINDA YANLIŞ VAAT VERİYORDU (08-20 bulgusu).
 *    Liste üç sabit satırdı ve yalnız `injector`a bakıyordu; sonuç, SEO
 *    Danışmanlığı paketini alan müşteriye kartını girmeden hemen önce iki
 *    olmayan şeyin söylenmesiydi:
 *      · "haftalık otomatik tarama, 6 AI motoru" → o pakette
 *        `otomatikAiTaramasi:false`. Nöbet koşuyor ama TEKNİK SEO taraması
 *        koşturuyor; AI ölçümü TALEP ÜZERİNE (ayda 2 manuel tarama).
 *      · "Öncesi ve sonrası ölçümü" → `boostRuns:0` + `injector:false`, yani
 *        yayınlanacak bir değişiklik yok, dolayısıyla öncesi/sonrası da yok.
 *    Bu deponun tekrar eden en pahalı hata sınıfı ("ölçülmemişi ölçülmüş gibi
 *    sunma") ve burada parayla birleşiyor: satış vaadi ile ürün ayrışıyor.
 *
 * ⚠️ MOTOR SAYISI ARTIK METİNDE SABİT DEĞİL. "6 AI motoru" katalogda hiçbir
 *    yerde yazmıyordu; `services/citation/engines/index.js` sekiz motor
 *    tanımlıyor ve kaçının ETKİN olduğu anahtarlara bağlı. Sayıyı ödeme
 *    ekranında iddia etmek, doğrulanamayan bir sayıyı satmaktı.
 *
 * ⚠️⚠️ BU FONKSİYON `panel/01-sihirbaz.js` İLE `public/odeme.js` ARASINDA İKİZ.
 *    Panel derlenmeden servis ediliyor, `/odeme` ise bağımsız bir sayfa; ortak
 *    modül import edilemiyor. `test/ikiz-senkronu.test.js` İKİZ 14 ikisini
 *    GERÇEK katalog üzerinde çalıştırıp çıktıları karşılaştırıyor. Burada
 *    değiştirirsen orada da değiştir.
 */
function paketOzellikleri(lim) {
  if (!lim) return [];
  const siklik = lim.taramaSikligi ? String(lim.taramaSikligi).toLocaleLowerCase('tr') : '';
  const sayi = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
  return [
    lim.injector ? 'Yapısal sinyaller sitene yayınlanır' : 'Genel SEO danışmanlığı',
    /* ⚠️ Nöbet AÇIKSA koşuyor ve koştuğu ŞEY pakete göre değişiyor: AI ölçümü
       kapalıysa nöbet teknik SEO taraması yapıyor. `scheduledScans` false ise
       (FREE) otonom döngü hiç yok, satır da yazılmıyor. */
    lim.scheduledScans === false ? ''
      : (lim.otomatikAiTaramasi
        ? (siklik ? siklik + ' otomatik AI taraması' : 'Otomatik AI taraması')
        : (siklik ? siklik + ' teknik SEO taraması' : '')),
    sayi(lim.manualScans) ? 'Ayda ' + sayi(lim.manualScans) + ' manuel AI taraması' : '',
    /* Öncesi/sonrası ancak bir değişiklik YAYINLANABİLİYORSA var. */
    (lim.injector && sayi(lim.boostRuns)) ? 'Öncesi ve sonrası ölçümü' : '',
  ].filter(Boolean);
}

function ozetiCiz(pkg) {
  if (!pkg) return;
  const kutu = document.getElementById('ozetKutu');
  document.getElementById('ozAd').textContent = pkg.name || '';
  const ozellikler = paketOzellikleri(pkg.limitler || null);
  document.getElementById('ozOzellik').innerHTML = ozellikler.map((o) => `<li>${esc(o)}</li>`).join('');

  const indirimli = Number(pkg.indirimliTRY);
  const liste = Number(pkg.priceTRY);
  const indirimVar = Number.isFinite(indirimli) && Number.isFinite(liste) && indirimli < liste;
  document.getElementById('ozSatirlar').innerHTML = indirimVar
    ? `<div class="oz-satir"><span>Liste fiyatı</span><span class="oz-cizik">${tl(liste)}</span></div>
       <div class="oz-satir"><span>İlk ${esc(pkg.indirimAySayisi)} ay indirimi</span><span class="oz-indirim">−${tl(liste - indirimli)}</span></div>`
    : '';
  document.getElementById('ozToplam').textContent = tl(indirimVar ? indirimli : liste);
  document.getElementById('ozNot').textContent = indirimVar
    ? `${pkg.indirimAySayisi} ay boyunca ${tl(indirimli)}/ay, sonra ${tl(liste)}/ay.`
    : `Her ay ${tl(liste)} tahsil edilir.`;
  kutu.hidden = false;
}

/**
 * iyzico form içeriğini kaba gömer.
 *
 * ⚠️ İçerik SAF BETİK (0 div, 3 script) ve kabı KİMLİĞİNDEN buluyor, o yüzden
 *    `#iyzipay-checkout-form` kabını BİZ yaratmak zorundayız.
 * ⚠️ `innerHTML` ile eklenen `<script>` ÇALIŞMAZ; yeniden yaratılıp nonce
 *    verilmeli. Nonce IDL özelliğiyle atanır, `setAttribute` ile değil.
 */
function formuGom(html) {
  const kip = kipOku();
  yuva.innerHTML = '';
  const kap = document.createElement('div');
  kap.id = 'iyzipay-checkout-form';
  kap.className = kip; // 'responsive' | 'popup' (yedek yol, gerekçe yukarıda)
  /* ⚠️ Beyaz formu kendi kartımızın içine al: uyum iyzico'nun markup'ına
     DOKUNMADAN, etrafını çerçeveleyerek kuruluyor (gerekçe .sf-kart CSS'inde).
     ⚠️ YALNIZ `responsive` kipte: popup kipinde kap boş kalıyor ve ekranda
        beyaz bir dilim asılı kalırdı. */
  if (kip === 'responsive') {
    /* ⚠️ İKİ KATMAN ŞART: dış çerçeve gölgeyi/ayırıcı halkayı taşıyor ve
       FİLTRESİZ; filtre yalnız iç kartta. Tek katman olsaydı koyu kipte
       gölge de ters çevrilip beyaz hâleye dönerdi (gerekçe .sf-cerceve). */
    const cerceve = document.createElement('div');
    cerceve.className = 'sf-cerceve';
    const kart = document.createElement('div');
    kart.className = 'sf-kart';
    /* Koyu kaplama VARSAYILAN; `?tema=acik` ile kapanıyor.
       ⚠️ Kaçış yolu bilerek duruyor: filtre iyzico'nun açılır listelerini ya da
          3DS katmanını bozarsa, deploy beklemeden adres çubuğundan beyaza
          dönülebilsin. Gerekçenin tamamı `.sf-kart.tema-koyu` CSS'inde. */
    try {
      if (new URLSearchParams(window.location.search).get('tema') !== 'acik') {
        kart.classList.add('tema-koyu');
      }
    } catch { kart.classList.add('tema-koyu'); }
    kart.appendChild(kap);
    cerceve.appendChild(kart);
    yuva.appendChild(cerceve);
  } else {
    yuva.appendChild(kap);
  }

  const gecici = document.createElement('div');
  gecici.innerHTML = html;
  gecici.querySelectorAll('script').forEach((eski) => {
    const betik = document.createElement('script');
    [...eski.attributes].forEach((a) => betik.setAttribute(a.name, a.value));
    if (CSP_NONCE) betik.nonce = CSP_NONCE;
    betik.text = eski.textContent || '';
    yuva.appendChild(betik);
  });

  gozcu(kap);
}

/**
 * iyzico'nun sarı "Sandbox" bandını gizler.
 *
 * ⚠️⚠️ BU BİR KEZ FORMU ÖLDÜRDÜ (08-13, `31e56b1` revert edildi). Eski sürüm
 *    metni bulup DOĞRUDAN EBEVEYNİNİ gizliyordu; sarmalama beklediğinden
 *    farklıysa o ebeveyn koca bir kap olabiliyor ve formun tamamı kayboluyor.
 *    Bu sürümde üç koruma var, üçü de KALMALI:
 *      1. Yukarı EN FAZLA BİR seviye çıkılır.
 *      2. Çıkılan öğenin görünür metni de tam olarak "Sandbox" olmalı, yani
 *         içinde bandın dışında bir şey yoksa. Aksi hâlde metnin kendisi
 *         gizlenir, ebeveyne DOKUNULMAZ.
 *      3. Hedef `kap`ın kendisiyse hiçbir şey yapılmaz (kabı gizlemek =
 *         formu gizlemek).
 * ⚠️ Çizimden SONRA çalışır ve bulamazsa hiçbir şey yapmaz.
 * ⚠️ CSS ile yapılamaz: bandın kalıcı bir kimliği/sınıfı yok, yalnız
 *    metninden tanınıyor. Hash'li sınıfa kural yazmak sürüm geçince kırılır.
 * ⚠️ Canlıya geçince band ZATEN kaybolur; bu sandbox kozmetiği.
 */
function sandboxGizle(kap) {
  let kalan = 12;
  const dene = () => {
    const metin = [...kap.querySelectorAll('div,span,p')].find(
      (e) => e.children.length === 0 && (e.textContent || '').trim() === 'Sandbox',
    );
    if (metin) {
      const ust = metin.parentElement;
      const bant = ust && ust !== kap && (ust.textContent || '').trim() === 'Sandbox' ? ust : metin;
      bant.style.display = 'none';
      return;
    }
    if (--kalan > 0) setTimeout(dene, 500);
  };
  dene();
}

/* ——— ÖDEME DÜĞMESİNİ TERRAKOTAYA BOYA ———
   ⚠️⚠️ RENK KODU HESAPLANDI, GÖZLE SEÇİLMEDİ. Kart `invert(.894)
      hue-rotate(180deg)` filtresinden geçtiği için düğmeye doğrudan `#bf4d24`
      vermek işe YARAMAZ; filtre onu bambaşka bir renge çevirir. Buradaki
      `#ff8545` filtreden GEÇTİKTEN SONRA `#ba5927`ye düşen girdidir (marka
      terrakotası `#bf4d24`e kanal başına ~7,7 sapma; filtre zinciri gamut'ta
      kalmak zorunda olduğu için tam nokta atışı mümkün değil).
   ⚠️ FİLTREYİ DEĞİŞTİRİRSEN BU RENK DE GEÇERSİZ OLUR. Yeniden hesapla:
      invert(a) → v*(1-a)+(255-v)*a, sonra hue-rotate(180) matrisi
      (cos=-1, sin=0). Kaba tarama + ince arama ile en yakın girdiyi bul.
   ⚠️ Metin `#000` veriliyor çünkü filtreden sonra `#e4e4e4` oluyor; beyaz
      istemek boşuna, bu filtrede erişilebilir en açık ton o.
   ⚠️ CSS DEĞİL DOM: düğmenin kalıcı bir sınıfı yok (hash'li), metninden
      bulunuyor. Yalnız RENK yazıyor, hiçbir şeyi gizleyemez/taşıyamaz.
   ⚠️ Tekrar tekrar uygulanıyor: iyzico doğrulama hatasında formu yeniden
      çiziyor ve satır içi stilimiz kayboluyor. 30 saniye boyunca yoklanıyor. */
const DUGME_ZEMIN = '#ff8545'; // filtreden sonra ≈ #ba5927 terrakota
const DUGME_METIN = '#000';    // filtreden sonra ≈ #e4e4e4

function odemeDugmesiniBoya(kap) {
  let kalan = 60; // 60 × 500ms = 30 sn
  const boya = () => {
    const adaylar = [...kap.querySelectorAll('button,[role="button"],a')];
    const dugme = adaylar.find((e) => {
      const t = (e.textContent || '').toLocaleUpperCase('tr');
      return t.includes('ÖDE') && e !== kap && e.querySelectorAll('input').length === 0;
    });
    if (dugme) {
      dugme.style.setProperty('background-color', DUGME_ZEMIN, 'important');
      dugme.style.setProperty('background-image', 'none', 'important');
      dugme.style.setProperty('color', DUGME_METIN, 'important');
    }
    if (--kalan > 0) setTimeout(boya, 500);
  };
  boya();
}

/**
 * Form gerçekten çizildi mi? Çizilmediyse sebebi ekrana yazar.
 * ⚠️ KAPTA ÇOCUK VARSA ÜSTÜNE YAZMAZ: 08-13'te gözcünün kendisi görünmez
 *    çizilmiş bir formu silip arızanın parçası olmuştu.
 */
function gozcu(kap) {
  const SURE = 12000;
  const ADIM = 500;
  let gecen = 0;
  const bak = () => {
    if (!kap.isConnected) return;
    if (kap.getBoundingClientRect().height > 90) { // çizildi
      sandboxGizle(kap);
      /* ⚠️ Boyama YALNIZ koyu kipte: `?tema=acik` ile beyaz forma dönüldüğünde
         filtre yok, `#ff8545` filtresiz uygulanınca parlak turuncu çıkar. */
      if (kap.closest('.tema-koyu')) odemeDugmesiniBoya(kap);
      return;
    }
    gecen += ADIM;
    if (gecen < SURE) { setTimeout(bak, ADIM); return; }
    /* ⚠️⚠️ SIRA ÖNEMLİ: ÖNCE "çizmiş mi" bak, SONRA yedek kipe düş.
       Ters sırada, kısa da olsa gerçekten çizilmiş bir formu yeniden
       yükletip kullanıcının girdiği kart bilgisini götürürdük. Kapta çocuk
       varsa iyzico bir şey çizmiş demektir; dokunmuyoruz. */
    if (kap.childElementCount > 0) return;
    /* YEDEK YOL: kap GERÇEKTEN boşsa popup kipini dene (gerekçe kip
       sabitlerinin yanında). Tek sefer; popup da çizmezse hata basılır. */
    if (kipOku() !== 'popup' && popupaDusVeYenile()) return;
    const betikKostu = typeof window.iyziInit !== 'undefined';
    hataGoster(
      'Ödeme sağlayıcısının kart formu bu ekrana çizilemedi.',
      `Her iki kip de denendi. Başlatma betiği ${betikKostu ? 'çalıştı ama form çizilmedi' : 'hiç çalışmadı'}.`
        + (cspIhlalleri.length ? ` Engellenen adresler: ${cspIhlalleri.join(', ')}` : ''),
    );
  };
  setTimeout(bak, ADIM);
}

/**
 * Checkout oturumu açıldı: İKİ kayıt birlikte güncelleniyor.
 *   1. dönüş işareti (localStorage)  → panel kullanıcıyı sihirbaza geri alır;
 *   2. istek anahtarına `kullanildi`  → aynı anahtarla ikinci bir checkout
 *      isteği kendiliğinden atılmaz.
 *
 * ⚠️⚠️ İŞARET "ÖDENDİ" DEMEK DEĞİL, "ÖDEME OTURUMU AÇILDI" DEMEK. 08-14
 *    denetiminde ölçülen kusur buydu: panel bu işareti görünce sihirbaza
 *    `odendi:true` veriyordu, yani kartı reddedilen kullanıcı da adım
 *    çubuğunda 'Ödeme ✓' görüyordu. İşaretin buradan daha erken yazılamayacağı
 *    da doğru (checkout formu elimize geçmeden dönüş diye bir şey yok), ama
 *    ÖDENDİ hükmü artık panelde ve sunucu gerçeğine dayanıyor:
 *    `?status=success` (billingController.billingResultRedirect) ya da
 *    `/api/v1/billing/status` abonelik kaydı. Bkz. app.js odemeDonusunuIsle.
 * ⚠️ İşaret `localStorage`, sessionStorage DEĞİL: 3DS bazı bankalarda yeni bir
 *    bağlam açıyor ve sekmeye bağlı depo dönüşte kayboluyor.
 * ⚠️ Zaman damgalı + tek kullanımlık okunuyor (app.js odemeDonusIsareti).
 * ⚠️ Damga anahtarın KENDİSİNE yazılıyor (ayrı bir bayrak değil): ikisi
 *    ayrışırsa "istek var ama damgası yok" gibi bir ara durum oluşur ve
 *    yeniden istek atılırdı.
 */
function oturumAcildi(istek) {
  if (istek && istek.sihirbaz) {
    try {
      // ⚠️ Anahtar adı sabitten: vazgeçme yolu (`donusIzleriniBirak`) AYNI anahtarı
      //    siliyor; iki yerde ayrı dize tutmak o ikiliyi sessizce ayırırdı.
      localStorage.setItem(DONUS_ANAHTARI, JSON.stringify({ t: Date.now(), paket: istek.packageId }));
    } catch { /* depolama kapalıysa dönüşte panele düşer, eski davranış */ }
  }
  try {
    const ham = sessionStorage.getItem(ANAHTAR);
    if (!ham) return;
    const v = JSON.parse(ham);
    if (!v) return;
    v.kullanildi = true;
    sessionStorage.setItem(ANAHTAR, JSON.stringify(v));
  } catch { /* depo kapalı: eski davranışa düşer, en kötü ihtimalle 409 mesajı */ }
}

/**
 * Damgalı anahtarla gelen kullanıcıya sessizce yeni istek atmak yerine ne
 * olduğunu söyler.
 *
 * ⚠️ ÖLÇÜLMÜŞ SENARYO: ödeme başarılı → sunucu `/dashboard`a yolluyor →
 *    kullanıcı GERİ tuşuna basıyor → `/odeme` yeniden açılıyordu. Anahtar 45
 *    dakika yaşadığı için sayfa yeni bir checkout isteği atıyor, sunucu 409
 *    veriyor, ekran "Kartından para çekilmedi." yazıyordu.
 * ⚠️ Burada ÖDENDİ Mİ diye hüküm VERMİYORUZ (bu sayfanın elinde o bilgi yok);
 *    yalnız oturumun açıldığını söyleyip planı görebileceği yere yolluyoruz.
 * ⚠️ "Panele dön" → "Planımı gör" (08-14 kullanıcı isteği): genel panel değil,
 *    kullanıcının sorusunun cevabının olduğu ekran (`/billing`; plan rozeti,
 *    kullanım ve ödeme geçmişi orada). İki eylem de kalıyor, dal çıkışsız değil.
 */
function oturumZatenAcildiEkrani() {
  yuva.innerHTML = `<div class="sf-hata">
    <b>Bu ödeme oturumu zaten açılmıştı.</b>
    Kart formunu bir kez açtık; ödemeni tamamladıysan planın panelde görünür.
    <span class="sf-ayrinti">Tamamlayamadıysan aşağıdan yeniden başlatabilirsin; yeni bir kart formu açılır.</span>
    <a class="sf-btn" href="/billing">Planımı gör</a>
    <a class="sf-btn ghost" href="/odeme?tekrar=1" style="margin-left:8px">Ödemeyi yeniden başlat</a>
  </div>`;
}

async function basla() {
  let istek = null;
  /* ⚠️⚠️ ANAHTAR OKURKEN SİLİNMİYOR (08-14 düzeltmesi). Eskiden ilk okumada
     `removeItem` yapılıyordu ve bunun İKİ ölçülmüş bedeli vardı:
       1. Hata kutusundaki "Tekrar dene" bağlantısı (href="/odeme") her
          seferinde "Ödeme bilgileri bulunamadı." veriyordu;
       2. Kip yedeği (responsive → popup) sayfayı YENİDEN YÜKLÜYOR, yeniden
          yüklenen sayfa da anahtarı bulamıyordu, yani yedek yol hiç
          çalışmıyordu.
     Anahtar artık 45 dakika yaşıyor ve süresi dolunca yok sayılıyor; bu,
     "aylar sonra panele giren kullanıcı ödeme ekranına fırlamasın" gerekçesini
     de karşılıyor (zaten oraya yalnız /odeme adresi açılırsa düşülüyor).
     ⚠️ AMA SERBEST DEĞİL: okunabilir olmak yeniden istek atılabilir demek
        değil; damga kontrolü birkaç satır aşağıda. */
  try {
    const ham = sessionStorage.getItem(ANAHTAR);
    if (ham) {
      const v = JSON.parse(ham);
      const yas = v && typeof v.t === 'number' ? Date.now() - v.t : 0;
      if (yas > 45 * 60 * 1000) sessionStorage.removeItem(ANAHTAR);
      else istek = v;
    }
  } catch { /* bozuk kayıt: aşağıda yakalanır */ }

  /* ⚠️ ÜST ÇUBUKTAKİ VAZGEÇME BAĞLANTISI EN ERKEN BURADA KURULUYOR: aşağıdaki
     erken dönüşler (token yok, istek yok, damgalı anahtar) de dâhil HER dalda
     doğru hedefi göstersin. İstek yoksa `donusHedefi` zaten Faturalandırma'ya
     düşüyor. */
  vazgecBaglantisiniKur(istek);

  const token = (() => { try { return localStorage.getItem('geo_token') || ''; } catch { return ''; } })();
  if (!token) { window.location.replace('/login'); return; }
  if (!istek?.packageId || !istek?.billingProfile) {
    /* ⚠️⚠️ BURADA "TEKRAR DENE" ÇALIŞAMAZ (08-14): anahtar YOK, `?tekrar=1` yalnız
       damga kapısını aşıyor, yok olan isteği geri getirmiyor; düğme her tıklamada
       aynı ekranı basıyordu. Anlamlı devam, formun ve paket kartlarının olduğu
       Faturalandırma ekranı: kullanıcı oradan checkout'u baştan başlatabiliyor. */
    hataGoster('Ödeme bilgileri bulunamadı.', 'Ödemeyi Faturalandırma ekranından yeniden başlatabilirsin.', {
      tekrar: false,
      duzeltYolu: '/billing',
      duzeltEtiket: 'Fatura bilgilerini gir',
    });
    return;
  }

  /* ⚠️⚠️ DAMGALI ANAHTARLA KENDİLİĞİNDEN İSTEK ATMA (08-14 denetim bulgusu).
     Anahtar 45 dakika yaşadığı için ödemesi geçmiş kullanıcı GERİ tuşuyla
     buraya dönünce sayfa yeni bir checkout isteği atıyordu; sunucu 409 "mevcut
     abonelik var" veriyor, ekran da "Kartından para çekilmedi." yazıyordu.
     İki meşru istisna var, ikisi de tek kullanımlık:
       · kullanıcının kendi "Tekrar dene" tıklaması (`?tekrar=1`),
       · kip yedeğinin kendi yenilemesi (yedekTurMu). */
  /* ⚠️ KISA DEVREYE BIRAKMA: `yedekTurMu()` bayrağı OKURKEN SİLİYOR. Koşulun
     sağında kalsaydı, adres `?tekrar=1` iken hiç çağrılmaz ve bayrak sonraki
     ziyarete sarkardı; o ziyaret de bir checkout isteği hakkı kazanırdı.
     ⚠️ Aynı gerekçe `?tekrar=1` için de geçerli: okunur okunmaz adresten
     siliniyor, yoksa geri tuşu/yenileme kapıyı süresiz aşardı (gerekçe
     `tekrarBayraginiSil` başında). */
  const yedekTur = yedekTurMu();
  const tekrarIstendi = tekrarIstendiMi();
  if (tekrarIstendi) tekrarBayraginiSil();
  const yenidenIzinli = tekrarIstendi || yedekTur;
  if (istek.kullanildi && !yenidenIzinli) { oturumZatenAcildiEkrani(); return; }

  /* ⚠️⚠️ DÖNÜŞ İŞARETİ ARTIK BURADA YAZILMIYOR. Ödeme bitince iyzico tarayıcıyı
     callback'e, sunucu da `BILLING_RESULT_URL`e (bugün `/dashboard`) yolluyor;
     panel oradaki işareti okuyup kullanıcıyı sihirbazın SİTE adımına
     döndürüyor. Ama işaret checkout isteğinden ÖNCE yazılıyordu ve hata
     dalında silinmiyordu: istek patlasa bile panel adım çubuğunda 'Ödeme'yi
     TİK gösteriyordu. Artık `oturumAcildi` yalnız checkout oturumu açıldığında
     (checkoutUrl / checkoutFormContent elimize geçtiğinde) çağrılıyor, ve
     işaretin kendisi de "ödendi" anlamına GELMİYOR (gerekçe orada). */
  if (istek.sihirbaz) adimlariCiz();
  ozetiCiz(istek.paket);
  durumEl.lastChild.textContent = ' Ödeme oturumu açılıyor…';

  let sonuc;
  /* HTTP durumu hata metnine sığmıyor; `hataGoster` 409'u ayırt edebilsin diye
     ayrı taşınıyor (gerekçe hataGoster başında). */
  let hataDurumu = 0;
  try {
    const res = await fetch('/api/v1/billing/checkout', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ packageId: istek.packageId, billingProfile: istek.billingProfile }),
    });
    sonuc = await res.json().catch(() => null);
    if (!res.ok) {
      hataDurumu = res.status;
      /* Sağlayıcının kendi mesajı `trace.details.providerMessage` altında gelir;
         onsuz ekranda hep genel metin kalıyordu (bkz. iyzicoClient notu). */
      const saglayici = sonuc?.trace?.details?.providerMessage;
      throw new Error([sonuc?.message || `İstek başarısız (HTTP ${res.status})`, saglayici].filter(Boolean).join(' · '));
    }
  } catch (err) {
    /* ⚠️ 400'de dönüş yolu ÖNCEDEN hazırlanıyor (not + sihirbaz paketi), çünkü
       düğme bir bağlantı: tıklandığında çalışacak bir JS kancası yok. */
    const duzeltYolu = hataDurumu === 400 ? duzeltmeYoluHazirla(istek, err.message) : '';
    hataGoster(err.message, '', { durum: hataDurumu, duzeltYolu });
    return;
  }

  /* Buradan itibaren ödeme oturumu GERÇEKTEN açıldı: dönüş işareti ve anahtar
     damgası ancak şimdi yazılıyor (gerekçe oturumAcildi notunda). */
  if (sonuc?.checkoutUrl) { oturumAcildi(istek); window.location.href = sonuc.checkoutUrl; return; }
  if (sonuc?.checkoutFormContent) { oturumAcildi(istek); formuGom(sonuc.checkoutFormContent); return; }
  hataGoster(
    'Ödeme sağlayıcısı checkout formu döndürmedi.',
    'Abonelik planı referansı iyzico tarafında tanımlı olmayabilir.',
  );
}

basla();
