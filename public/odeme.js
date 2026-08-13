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
    const kart = document.createElement('div');
    kart.className = 'sf-kart';
    kart.appendChild(kap);
    yuva.appendChild(kart);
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
 * Form ÇİZİLDİKTEN SONRA çalışan kozmetik adımlar.
 *
 * ⚠️⚠️ SIRA HAYATİ: koyu kaplama ve şerit gizleme ancak form gerçekten
 *    çizildikten SONRA uygulanıyor. Bugün (08-13) formu öldüren şey, çizimden
 *    ÖNCE devrede olan bir CSS kuralıydı (`[hidden]{display:none !important}`).
 *    Buradan uygulanan hiçbir şey çizimi engelleyemez, çünkü çizim çoktan oldu.
 * ⚠️ Koyu kaplamanın kuralları YALNIZ RENK; gerekçesi `odeme.html` içindeki
 *    ".koyu" bloğunda yazılı. Oraya layout özelliği ekleme.
 */
function cizildikSonrasi(kap) {
  const kart = kap.closest('.sf-kart');
  if (kart && !kart.classList.contains('koyu')) kart.classList.add('koyu');
  sandboxSeridiniGizle(kap);
}

/**
 * iyzico'nun sarı "Sandbox" şeridini gizler.
 *
 * ⚠️ CSS DEĞİL, DOM: şeridin kalıcı bir kimliği/sınıfı yok, yalnız METNİNDEN
 *    tanınıyor. CSS ile denemek hash'li bir sınıfa kural yazmak demek olurdu
 *    ve iyzico sürüm geçince sessizce kırılırdı.
 * ⚠️ Çizimden SONRA çalışıyor ve bulamazsa hiçbir şey yapmıyor; yani formu
 *    bozma ihtimali yok. Bulana kadar yarım saniyede bir, en fazla 12 kez.
 * ⚠️ Canlıya geçince şerit ZATEN kaybolur; bu yalnız sandbox kozmetiği.
 */
function sandboxSeridiniGizle(kap) {
  let kalan = 12;
  const dene = () => {
    const hedef = [...kap.querySelectorAll('div,span')].find(
      (e) => e.children.length === 0 && (e.textContent || '').trim() === 'Sandbox',
    );
    if (hedef) {
      const kutu = hedef.parentElement && hedef.parentElement !== kap ? hedef.parentElement : hedef;
      kutu.style.display = 'none';
      return;
    }
    if (--kalan > 0) setTimeout(dene, 500);
  };
  dene();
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
    if (kap.getBoundingClientRect().height > 90) { cizildikSonrasi(kap); return; }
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
