/* ——— GÜNCELLEMELER PANELİ ———
   Changelog girdisi yazma, düzenleme ve yayınlama.

   ⚠️⚠️ BLOG PANELİNDEN AYRI, BİLEREK (08-16 kullanıcı kararı: "güncellemeler
      paneli blog panelinden ayrı olmalı, birbirleri ile karışmamalılar").
      Önce tek panelde iki sekmeydi; `api()` taban yolu parametresi doğru
      geçilmezse ikinci sekme sessizce blog uçlarına gidiyordu ve iki içerik
      türü aynı ekranda birbirine karışıyordu. Artık iki ayrı sayfa, iki ayrı
      betik, iki ayrı taban yolu var; karışma yüzeyi ortadan kalktı.
      ⚠️ Buraya blog işlevi EKLEME. Blog `/yazipaneli`de.

   ⚠️⚠️ BU DOSYA DA DERLENMEDEN SERVİS EDİLİYOR (panelin app.js'i gibi), ama
      dağıtımda `npm run build:js` yorumları siliyor. Yine de buraya sır,
      kişisel veri ya da iç mimari haritası YAZMA.

   ⚠️⚠️ GERÇEK YETKİ KAPISI SUNUCUDA. Buradaki rol kontrolü yalnız GÖRÜNÜM:
      yanlış rolle giren kişi arayüzü görmesin diye. Uçlar
      (`/api/guncellemeler/panel/*`) `authenticate` + ADMIN istiyor; bu dosyayı
      değiştiren biri hiçbir şey kazanmıyor.

   ⚠️ OTURUM ANA PANELLE ORTAK (`geo_token`). Ayrı bir giriş sistemi kurulmadı,
      bilerek: ikinci bir parola deposu ikinci bir saldırı yüzeyi demek ve
      kullanıcı zaten ADMIN hesabına sahip. Yani paneller ayrı, oturum tek.

   ⚠️ AŞAĞIDAKİ YARDIMCILAR `yazipaneli.js` İLE İKİZ (jeton, esc, api, bilgi,
      girisEkrani, tarihYaz). Ortak bir modüle çıkarılmadı çünkü panelin derleme
      adımı yok ve her betik `server.js` içindeki `?v=` damgasıyla ayrı ayrı
      sürümleniyor; damgasız bir import eski dosyada takılı kalma riski
      taşıyordu. Birini düzeltirsen diğerine de bak. */

const JETON_ANAHTARI = 'geo_token';
const ROL_ANAHTARI = 'geo_role';

const $ = (s, k = document) => k.querySelector(s);
const ekran = () => document.getElementById('ekran');

function jeton() {
  try { return localStorage.getItem(JETON_ANAHTARI); } catch { return null; }
}

/* HTML kaçışı. Panelde kullanıcının kendi yazdığı metin ekrana geri basılıyor;
   kaçış olmadan kendi tarayıcısında script çalıştırabilirdi. */
function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
  ));
}

/* ⚠️ TEK TABAN YOLU. Blog paneliyle karışmasın diye burada blog ucu YOK ve
   `api()` taban parametresi ALMIYOR: yanlışlıkla blog ucuna istek atmanın yolu
   kapalı. */
const TABAN = '/api/guncellemeler/panel';

async function api(yol, secenek = {}) {
  const t = jeton();
  const yanit = await fetch(`${TABAN}${yol}`, {
    ...secenek,
    headers: {
      'Content-Type': 'application/json',
      ...(t ? { Authorization: `Bearer ${t}` } : {}),
      ...(secenek.headers || {}),
    },
  });
  let govde = null;
  try { govde = await yanit.json(); } catch { /* gövdesiz yanıt */ }
  if (!yanit.ok) {
    /* ⚠️ 401/403 ayrı ele alınıyor: oturum düşmüşse kullanıcıyı giriş ekranına
       almak, ona "bir şeyler ters gitti" demekten daha yararlı. */
    if (yanit.status === 401 || yanit.status === 403) {
      throw Object.assign(new Error(govde?.message || 'Bu işlem için yetkin yok.'), { yetki: true });
    }
    throw new Error(govde?.message || `İstek başarısız (HTTP ${yanit.status})`);
  }
  return govde;
}

function bilgi(tur, metin) {
  const sinif = tur === 'hata' ? 'hata-kutu' : tur === 'uyari' ? 'uyari-kutu' : 'ok-kutu';
  return `<div class="${sinif}">${esc(metin)}</div>`;
}

/* Giriş kartının kabı: `#kabuk`un DIŞINDAKİ öğe.
   ⚠️⚠️ `getElementById` KULLANILMIYOR. İkiz dosyada (`yazipaneli.js`) ölçülen
      kırılma şuydu: form ekranı da `id="girisKap"` taşıyan bir kap basıyordu ve
      o kap `#kabuk` > `#ekran` içinde, yani belge sırasında daha önce
      geliyordu. Oturum düşünce giriş kartı, az önce gizlenen kabuğun içine
      basılıyor ve ekran bembeyaz kalıyordu. Bu panelin formunda şu an öyle bir
      kimlik yok; seçici yine de kabuğun dışına sabitlendi, çünkü iki dosya elle
      senkron tutuluyor ve o kap buraya da kopyalanabilir. */
function girisKabi() {
  return document.querySelector('body > #girisKap');
}

/* Rol rozeti için tek yazma noktası.
   ⚠️ Yeni rol yoksa eski anahtar SİLİNİYOR: aynı tarayıcıda başka hesapla
      açılmış oturumdan kalan bayat rol, aksi halde yeni kullanıcının rozetinde
      görünmeye devam ediyordu. */
function rolYaz(rol) {
  try {
    if (rol) localStorage.setItem(ROL_ANAHTARI, rol);
    else localStorage.removeItem(ROL_ANAHTARI);
  } catch { /* özel mod: rozet rolsüz görünür */ }
}

/* ——— GİRİŞ ———
   ⚠️ Yalnız e-posta ve parola (kullanıcı kararı): şifre sıfırlama YOK, kayıt
      YOK. Ana panelin giriş kartıyla aynı jetonları kullanıyor. */
function girisEkrani(mesaj) {
  document.getElementById('kabuk').classList.add('gizle');
  /* ⚠️ Panel gövdesi boşaltılıyor: gizlenmiş kabuğun içinde eski form durursa
     çakışma yüzeyi açık kalıyor ve çıkıştan sonra bir an önceki oturumun
     içeriği görünüyordu. */
  const govdeEl = ekran();
  if (govdeEl) govdeEl.innerHTML = '';
  const kap = girisKabi();
  kap.classList.remove('gizle');
  kap.innerHTML = `
    <div class="fcard">
      <div class="fbody">
        <div class="f-brand">
          <img class="f-logo" src="/img/logo-okami-light.svg" alt="Okami" width="79" height="30" />
        </div>
        <div class="f-head">
          <h1>Güncellemeler paneli</h1>
          <p>Güncelleme yazmak için hesabına giriş yap.</p>
        </div>
        <form id="girisForm" novalidate>
          <div class="frow">
            <label class="fl" for="gEposta">E-posta</label>
            <input class="input" id="gEposta" type="email" autocomplete="username"
                   placeholder="adiniz@eposta.com" required />
          </div>
          <div class="frow">
            <label class="fl" for="gParola">Şifre</label>
            <div class="sifre-kap">
              <input class="input" id="gParola" type="password" autocomplete="current-password"
                     placeholder="Şifren" required />
              <button type="button" class="goz" id="gozBtn" aria-label="Şifreyi göster">
                <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8">
                  <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7-10-7-10-7Z" />
                  <circle cx="12" cy="12" r="3" />
                </svg>
              </button>
            </div>
          </div>
          ${mesaj ? `<p class="fhata">${esc(mesaj)}</p>` : ''}
          <button class="btn tam" type="submit" id="girisBtn" style="margin-top:18px">Giriş yap</button>
        </form>
      </div>
    </div>
    <div class="fmeta">
      <span>© ${new Date().getFullYear()} Okami</span>
      <a href="/kvkk">KVKK</a>
      <a href="/gizlilik">Gizlilik</a>
      <a href="/sozlesme">Kullanım Şartları</a>
    </div>`;

  const goz = kap.querySelector('#gozBtn');
  goz.addEventListener('click', () => {
    const alan = kap.querySelector('#gParola');
    const gizliMi = alan.type === 'password';
    alan.type = gizliMi ? 'text' : 'password';
    goz.setAttribute('aria-label', gizliMi ? 'Şifreyi gizle' : 'Şifreyi göster');
    alan.focus();
  });

  kap.querySelector('#girisForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = $('#girisBtn');
    btn.disabled = true;
    btn.textContent = 'Giriş yapılıyor…';
    try {
      const yanit = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: $('#gEposta').value.trim(), password: $('#gParola').value }),
      });
      const govde = await yanit.json().catch(() => null);
      if (!yanit.ok) throw new Error(govde?.message || 'Giriş başarısız.');
      /* ⚠️⚠️ İKİ ADIMLI DOĞRULAMADA SUNUCU 200 DÖNÜYOR AMA JETON YOK.
         Gövde `{ error:false, totpRequired:true }`, yani `yanit.ok` DOĞRU ve
         hata fırlatılmıyor. Eski satır bu durumda depoya `"undefined"`
         DİZESİNİ yazıyordu; `jeton()` onu dolu okuyup ilk isteğe
         `Bearer undefined` koyuyor, kullanıcı "Bu işlem için yetkin yok."
         mesajıyla giriş ekranına dönüyordu. Bu sayfada TOTP alanı olmadığı
         için döngü kapalıydı. Üstüne jeton ANA PANELLE ORTAK, yani aynı
         tarayıcının /dashboard sekmesinin oturumu da bozuluyordu.
         ⚠️ İkinci adımı BURAYA EKLEMİYORUZ: bu kart bilerek yalnız e-posta ve
            parola (kullanıcı kararı). Çıkış yolu söyleniyor ve depoya HİÇBİR
            ŞEY yazılmıyor. */
      if (govde?.totpRequired) {
        throw new Error('Hesabında iki adımlı doğrulama açık. Ana panelden giriş yapıp bu sayfaya dön.');
      }
      if (!govde?.token) throw new Error('Sunucu oturum jetonu döndürmedi.');
      localStorage.setItem(JETON_ANAHTARI, govde.token);
      /* ⚠️ ROL KÖKTE GELİYOR. `govde.user.role` diye bir alan HİÇ YOK; eski
         okuma her zaman `undefined` kalıyordu ve rozet ya boş kalıyor ya da
         aynı tarayıcıda başka hesapla açılmış oturumdan kalan BAYAT rolü
         gösteriyordu. */
      rolYaz(govde.role);
      basla();
    } catch (err) {
      btn.disabled = false;
      btn.textContent = 'Giriş yap';
      girisEkrani(err.message);
    }
  });
}

/* ——— TARİH ——— */

function tarihYaz(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return new Intl.DateTimeFormat('tr-TR', { day: 'numeric', month: 'long', year: 'numeric' }).format(d);
}

function bugununTarihi() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

function isoGun(iso) {
  if (!iso) return bugununTarihi();
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return bugununTarihi();
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/* ——— LİSTE ——— */

async function listeEkrani(mesaj) {
  ekran().innerHTML = '<div class="kart">Yükleniyor…</div>';
  let kayitlar = [];
  try {
    const govde = await api('/');
    kayitlar = govde.kayitlar || [];
  } catch (err) {
    if (err.yetki) return girisEkrani(err.message);
    ekran().innerHTML = bilgi('hata', err.message);
    return;
  }

  const satirlar = kayitlar.map((k) => `
    <div class="yazi-satir">
      <div>
        <div class="ad">${esc(k.baslik)}</div>
        <div class="yol">${esc(tarihYaz(k.tarih))}</div>
      </div>
      <div class="bosluk"></div>
      <span class="rozet ${k.durum === 'YAYINDA' ? 'yayinda' : 'taslak'}">${k.durum === 'YAYINDA' ? 'Yayında' : 'Taslak'}</span>
      <button type="button" class="btn ikincil kucuk" data-gduzenle="${esc(k.id)}">Düzenle</button>
    </div>`).join('');

  ekran().innerHTML = `
    ${mesaj ? bilgi('ok', mesaj) : ''}
    <div class="btnler" style="margin-bottom:16px">
      <button type="button" class="btn" id="gYeniBtn">Yeni kayıt</button>
      <a class="btn ikincil" href="/degisiklikler" style="text-decoration:none">Sayfayı gör</a>
    </div>
    <div class="kart">
      ${kayitlar.length ? satirlar : '<p class="not" style="margin:0">Henüz kayıt yok. "Yeni kayıt" ile başla.</p>'}
    </div>`;

  $('#gYeniBtn').addEventListener('click', () => guncellemeFormu(null));
  ekran().querySelectorAll('[data-gduzenle]').forEach((b) => {
    b.addEventListener('click', () => guncellemeFormu(b.getAttribute('data-gduzenle')));
  });
}

/* ——— FORM ———
   ⚠️ Blogdan DAHA BASİT, bilerek: bölüm yapısı yok, girdi tarih + başlık +
      tek paragraf. Sayfanın kendi kuralı "tarihli, kısa, abartısız".
      Buraya bölüm/paragraf yapısı ekleme; o zaten blogun işi. */

let gTaslak = null;

function guncellemeFormCiz(mesaj, tur) {
  const k = gTaslak;
  const yayinda = k.durum === 'YAYINDA';
  ekran().innerHTML = `
    ${mesaj ? bilgi(tur || 'ok', mesaj) : ''}
    <div class="btnler" style="margin-bottom:16px">
      <button type="button" class="btn ikincil" id="gGeriBtn">Listeye dön</button>
      <div class="bosluk"></div>
      <span class="rozet ${yayinda ? 'yayinda' : 'taslak'}">${yayinda ? 'Yayında' : 'Taslak'}</span>
    </div>
    <div class="kart">
      <div class="satir">
        <div class="alan">
          <label for="gTarih">Tarih</label>
          <input id="gTarih" type="date" value="${esc(k.tarih)}" />
          <div class="not">Değişikliğin yayına alındığı gün.</div>
        </div>
        <div class="alan">
          <label for="gBaslik">Başlık</label>
          <input id="gBaslik" value="${esc(k.baslik)}" placeholder="Ne değişti?" />
        </div>
      </div>
      <div class="alan">
        <label for="gMetin">Metin</label>
        <textarea id="gMetin" rows="4">${esc(k.metin)}</textarea>
        <div class="not">Kısa tut. Müşterinin gördüğü değişiklik yazılır; iç düzenleme, yorum düzeltmesi ya da bağımlılık yükseltmesi yazılmaz.</div>
      </div>
    </div>
    <div class="kart">
      <div class="btnler">
        <button type="button" class="btn ikincil" id="gKaydetBtn">Taslak kaydet</button>
        <button type="button" class="btn" id="gYayinlaBtn">${yayinda ? 'Kaydet ve yayında tut' : 'Yayınla'}</button>
        ${k.id && yayinda ? '<button type="button" class="btn ikincil" id="gGeriAlBtn">Yayından kaldır</button>' : ''}
        ${k.id ? '<button type="button" class="btn tehlike" id="gSilBtn">Sil</button>' : ''}
      </div>
      <div class="not">Yayınladığında kayıt Güncellemeler sayfasında anında görünür.</div>
    </div>`;

  $('#gGeriBtn').addEventListener('click', () => listeEkrani());
  $('#gKaydetBtn').addEventListener('click', () => guncellemeKaydet(false));
  $('#gYayinlaBtn').addEventListener('click', () => guncellemeKaydet(true));
  $('#gGeriAlBtn')?.addEventListener('click', async () => {
    try {
      await api(`/${gTaslak.id}/geri-al`, { method: 'POST' });
      listeEkrani('Kayıt yayından kaldırıldı.');
    } catch (err) {
      if (err.yetki) return girisEkrani(err.message);
      guncellemeFormCiz(err.message, 'hata');
    }
  });
  $('#gSilBtn')?.addEventListener('click', async () => {
    /* ⚠️ Changelog girdisi kısa ve tek paragraf; blogdaki adres yazdırma
       onayı burada fazla ağır kalıyor. Yine de tek tıkla silinmesin diye
       düğme onay moduna geçiyor. */
    const btn = $('#gSilBtn');
    if (btn.dataset.onay !== '1') {
      btn.dataset.onay = '1';
      btn.textContent = 'Silmek için tekrar bas';
      return;
    }
    try {
      await api(`/${gTaslak.id}`, { method: 'DELETE' });
      listeEkrani('Kayıt silindi.');
    } catch (err) {
      if (err.yetki) return girisEkrani(err.message);
      guncellemeFormCiz(err.message, 'hata');
    }
  });
}

function guncellemeFormuOku() {
  gTaslak.tarih = $('#gTarih')?.value || gTaslak.tarih;
  gTaslak.baslik = $('#gBaslik')?.value ?? gTaslak.baslik;
  gTaslak.metin = $('#gMetin')?.value ?? gTaslak.metin;
}

async function guncellemeKaydet(yayinlaSonra) {
  guncellemeFormuOku();
  const btn = yayinlaSonra ? $('#gYayinlaBtn') : $('#gKaydetBtn');
  btn.disabled = true;
  const eski = btn.textContent;
  btn.textContent = 'Kaydediliyor…';
  try {
    const veri = { tarih: gTaslak.tarih, baslik: gTaslak.baslik, metin: gTaslak.metin };
    const yanit = gTaslak.id
      ? await api(`/${gTaslak.id}`, { method: 'PATCH', body: JSON.stringify(veri) })
      : await api('/', { method: 'POST', body: JSON.stringify(veri) });
    gTaslak.id = yanit.kayit.id;
    gTaslak.durum = yanit.kayit.durum;
    if (yayinlaSonra) {
      const y = await api(`/${gTaslak.id}/yayinla`, { method: 'POST' });
      gTaslak.durum = y.kayit.durum;
      return listeEkrani('Kayıt yayınlandı ve sayfada görünüyor.');
    }
    guncellemeFormCiz('Taslak kaydedildi.', 'ok');
  } catch (err) {
    if (err.yetki) return girisEkrani(err.message);
    btn.disabled = false;
    btn.textContent = eski;
    guncellemeFormCiz(err.message, 'hata');
  }
}

async function guncellemeFormu(id) {
  if (!id) {
    gTaslak = { id: null, tarih: bugununTarihi(), baslik: '', metin: '', durum: 'TASLAK' };
    return guncellemeFormCiz();
  }
  ekran().innerHTML = '<div class="kart">Yükleniyor…</div>';
  try {
    const govde = await api(`/${id}`);
    const k = govde.kayit;
    gTaslak = { id: k.id, tarih: isoGun(k.tarih), baslik: k.baslik, metin: k.metin, durum: k.durum };
    guncellemeFormCiz();
  } catch (err) {
    if (err.yetki) return girisEkrani(err.message);
    ekran().innerHTML = bilgi('hata', err.message);
  }
}

/* ——— AÇILIŞ ——— */

/* ⚠️ İKİ KABUK VAR VE AYNI ANDA GÖRÜNMEMELİ: `#girisKap` kartı ekranın
   ortasına alıyor (referans tasarım), `#kabuk` ise üst çubuklu panel düzeni.
   Biri açılırken diğeri kapanmak zorunda, yoksa giriş kartının üstünde boş bir
   panel şeridi kalıyor.
   ⚠️ Kap `girisKabi()` ile alınıyor, `getElementById` ile DEĞİL (gerekçesi o
      fonksiyonun tanımında). */
function basla() {
  const kabuk = document.getElementById('kabuk');
  const girisKap = girisKabi();
  const kimlikEl = document.getElementById('kimlik');
  const cikisBtn = document.getElementById('cikisBtn');

  if (!jeton()) return girisEkrani();

  girisKap.classList.add('gizle');
  girisKap.innerHTML = '';
  kabuk.classList.remove('gizle');

  const rol = (() => { try { return localStorage.getItem(ROL_ANAHTARI); } catch { return null; } })();
  kimlikEl.textContent = rol || 'Oturum açık';
  kimlikEl.classList.remove('gizle');
  cikisBtn.classList.remove('gizle');
  cikisBtn.onclick = () => {
    try { localStorage.removeItem(JETON_ANAHTARI); } catch { /* özel mod */ }
    rolYaz(null);
    girisEkrani();
  };
  listeEkrani();
}

basla();
