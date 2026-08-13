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
const yuva = document.getElementById('odemeYuva');
const durumEl = document.getElementById('odemeDurum');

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
  yuva.innerHTML = '';
  const kap = document.createElement('div');
  kap.id = 'iyzipay-checkout-form';
  kap.className = 'responsive';
  yuva.appendChild(kap);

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
    if (kap.getBoundingClientRect().height > 90) return; // çizildi
    gecen += ADIM;
    if (gecen < SURE) { setTimeout(bak, ADIM); return; }
    if (kap.childElementCount > 0) return; // çizmiş olabilir, dokunma
    const betikKostu = typeof window.iyziInit !== 'undefined';
    hataGoster(
      'Ödeme sağlayıcısının kart formu bu ekrana çizilemedi.',
      `Başlatma betiği ${betikKostu ? 'çalıştı ama form kaba çizilmedi' : 'hiç çalışmadı'}.`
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
