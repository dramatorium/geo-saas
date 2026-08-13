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
 * ⚠️ Anahtar TEK KULLANIMLIK okunuyor: kullanıcı ödemeden vazgeçip panele
 *    dönerse her yenilemede ödeme sayfasına düşmesin.
 */

const ANAHTAR = 'okami:odeme-istegi';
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
const yuva = document.getElementById('odemeYuva');
const durumEl = document.getElementById('odemeDurum');

function kipOku() {
  try { return sessionStorage.getItem(KIP_ANAHTARI) === 'popup' ? 'popup' : 'responsive'; }
  catch { return 'responsive'; }
}
function popupaDusVeYenile() {
  try { sessionStorage.setItem(KIP_ANAHTARI, 'popup'); } catch { return false; }
  window.location.reload();
  return true;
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

function hataGoster(mesaj, ayrinti) {
  yuva.innerHTML = `<div class="sf-hata">
    <b>Ödeme başlatılamadı.</b>
    ${esc(mesaj || 'Bilinmeyen hata')}
    <span class="sf-ayrinti">Kartından para çekilmedi.${ayrinti ? ` ${esc(ayrinti)}` : ''}</span>
    <a class="sf-btn" href="/odeme">Tekrar dene</a>
    <a class="sf-btn ghost" href="/dashboard" style="margin-left:8px">Panele dön</a>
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

function ozetiCiz(pkg) {
  if (!pkg) return;
  const kutu = document.getElementById('ozetKutu');
  document.getElementById('ozAd').textContent = pkg.name || '';
  const lim = pkg.limitler || {};
  const ozellikler = [
    lim.injector ? 'Yapısal sinyaller sitene yayınlanır' : 'Genel SEO danışmanlığı',
    lim.taramaSikligi ? `${String(lim.taramaSikligi).toLocaleLowerCase('tr')} otomatik tarama, 6 AI motoru` : '',
    'Öncesi ve sonrası ölçümü',
  ].filter(Boolean);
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

async function basla() {
  let istek = null;
  try {
    const ham = sessionStorage.getItem(ANAHTAR);
    if (ham) { sessionStorage.removeItem(ANAHTAR); istek = JSON.parse(ham); }
  } catch { /* bozuk kayıt: aşağıda yakalanır */ }

  const token = (() => { try { return localStorage.getItem('geo_token') || ''; } catch { return ''; } })();
  if (!token) { window.location.replace('/login'); return; }
  if (!istek?.packageId || !istek?.billingProfile) {
    hataGoster('Ödeme bilgileri bulunamadı.', 'Ödeme adımını sihirbazdan yeniden başlat.');
    return;
  }

  if (istek.sihirbaz) {
    adimlariCiz();
    /* ⚠️⚠️ ÖDEME DÖNÜŞ İŞARETİ. Ödeme bitince iyzico tarayıcıyı callback'e,
       sunucu da `BILLING_RESULT_URL`e (bugün `/dashboard`) yolluyor. Panel o
       noktada kullanıcıyı KURULUMUN ORTASINDA bırakıp bırakıyordu: sihirbaz
       bellekte olmadığı için doğrudan panele düşüyor ve e-postası henüz
       doğrulanmadığı için panel "Veriler yüklenemedi" diyordu (08-13, ekran
       görüntüsüyle bildirildi). Bu işaret `route()` tarafından okunuyor ve
       kullanıcı sihirbazın SİTE adımına döndürülüyor.
       ⚠️ `sessionStorage` DEĞİL `localStorage`: 3DS akışı bazı bankalarda
          yeni bir bağlam açıyor ve sessionStorage sekmeye bağlı; dönüşte
          kaybolabilirdi.
       ⚠️ Zaman damgalı ve TEK KULLANIMLIK okunuyor (bkz. app.js): aksi hâlde
          aylar sonra panele giren kullanıcı yine sihirbaza fırlardı. */
    try {
      localStorage.setItem('okami:odeme-donus', JSON.stringify({ t: Date.now(), paket: istek.packageId }));
    } catch { /* depolama kapalıysa dönüşte panele düşer, eski davranış */ }
  }
  ozetiCiz(istek.paket);
  durumEl.lastChild.textContent = ' Ödeme oturumu açılıyor…';

  let sonuc;
  try {
    const res = await fetch('/api/v1/billing/checkout', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ packageId: istek.packageId, billingProfile: istek.billingProfile }),
    });
    sonuc = await res.json().catch(() => null);
    if (!res.ok) {
      /* Sağlayıcının kendi mesajı `trace.details.providerMessage` altında gelir;
         onsuz ekranda hep genel metin kalıyordu (bkz. iyzicoClient notu). */
      const saglayici = sonuc?.trace?.details?.providerMessage;
      throw new Error([sonuc?.message || `İstek başarısız (HTTP ${res.status})`, saglayici].filter(Boolean).join(' · '));
    }
  } catch (err) {
    hataGoster(err.message);
    return;
  }

  if (sonuc?.checkoutUrl) { window.location.href = sonuc.checkoutUrl; return; }
  if (sonuc?.checkoutFormContent) { formuGom(sonuc.checkoutFormContent); return; }
  hataGoster(
    'Ödeme sağlayıcısı checkout formu döndürmedi.',
    'Abonelik planı referansı iyzico tarafında tanımlı olmayabilir.',
  );
}

basla();
