/* ——— YAZI PANELİ ———
   Blog yazısı yazma, düzenleme ve yayınlama. 08-15 kullanıcı isteği.

   ⚠️⚠️ BU DOSYA DA DERLENMEDEN SERVİS EDİLİYOR (panelin app.js'i gibi), ama
      dağıtımda `npm run build:js` yorumları siliyor. Yine de buraya sır,
      kişisel veri ya da iç mimari haritası YAZMA.

   ⚠️⚠️ GERÇEK YETKİ KAPISI SUNUCUDA. Buradaki rol kontrolü yalnız GÖRÜNÜM:
      yanlış rolle giren kişi arayüzü görmesin diye. Uçlar (`/api/blog/panel/*`)
      `authenticate` + ADMIN istiyor; bu dosyayı değiştiren biri hiçbir şey
      kazanmıyor.

   ⚠️ OTURUM ANA PANELLE ORTAK (`geo_token`). Ayrı bir giriş sistemi kurulmadı,
      bilerek: ikinci bir parola deposu ikinci bir saldırı yüzeyi demek ve
      kullanıcı zaten ADMIN hesabına sahip. */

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

/* ——— İKİ KAYNAK, TEK PANEL ———
   ⚠️ 08-16: panele Güncellemeler (changelog) sekmesi eklendi. İki kaynak da
      aynı yayın sözleşmesini paylaşıyor (taslak/yayında, yayınla, geri al, sil)
      ama uçları AYRI: `/api/blog/panel` ve `/api/guncellemeler/panel`.
      `api()` artık taban yolu parametre alıyor; sabit yazılırsa ikinci sekme
      sessizce blog uçlarına gider. */
const BLOG_TABANI = '/api/blog/panel';
const GUNCELLEME_TABANI = '/api/guncellemeler/panel';

async function api(yol, secenek = {}, taban = BLOG_TABANI) {
  const t = jeton();
  const yanit = await fetch(`${taban}${yol}`, {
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

/* ——— GİRİŞ ——— */

/* ——— GİRİŞ EKRANI ———
   ⚠️ TASARIM `/login` EKRANININ AYNISI (08-16 kullanıcı isteği). Kart ölçüleri,
      renkleri ve tipografisi `public/app.html` -> `.okami-auth` bloğundan
      alındı; jetonlar `yazipaneli.html` içinde.
   ⚠️⚠️ YALNIZ E-POSTA VE ŞİFRE (kullanıcı kararı: "şifre sıfırlama olmayacak
      tabii ki, sadece password ve email o kadar"). "Beni hatırla", "Şifremi
      unuttum" ve kayıt şeridi BİLEREK YOK. Buraya kayıt akışı ekleme.
   ⚠️ `noValidate`: tarayıcının kendi baloncuğu yerine alanın altında düz
      kırmızı satır gösteriyoruz; aynı karar giriş ekranında da alınmıştı.
      Kaldırırsan `submit` hiç ateşlenmez ve hata satırı HİÇ yazılmaz. */
function girisEkrani(mesaj) {
  document.getElementById('kabuk').classList.add('gizle');
  const kap = document.getElementById('girisKap');
  kap.classList.remove('gizle');
  kap.innerHTML = `
    <div class="fcard">
      <div class="fbody">
        <div class="f-brand">
          <img class="f-logo" src="/img/logo-okami-light.svg" alt="Okami" width="79" height="30" />
        </div>
        <div class="f-head">
          <h1>Yazı paneli</h1>
          <p>Yazı yazmak için hesabına giriş yap.</p>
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
      localStorage.setItem(JETON_ANAHTARI, govde.token);
      if (govde.user?.role) localStorage.setItem(ROL_ANAHTARI, govde.user.role);
      basla();
    } catch (err) {
      btn.disabled = false;
      btn.textContent = 'Giriş yap';
      girisEkrani(err.message);
    }
  });
}

/* ——— LİSTE ——— */

function tarihYaz(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return new Intl.DateTimeFormat('tr-TR', { day: 'numeric', month: 'long', year: 'numeric' }).format(d);
}

async function listeEkrani(mesaj) {
  ekran().innerHTML = '<div class="kart">Yükleniyor…</div>';
  let yazilar = [];
  try {
    const govde = await api('/');
    yazilar = govde.yazilar || [];
  } catch (err) {
    if (err.yetki) return girisEkrani(err.message);
    ekran().innerHTML = bilgi('hata', err.message);
    return;
  }

  const satirlar = yazilar.map((y) => `
    <div class="yazi-satir">
      <div>
        <div class="ad">${esc(y.baslik)}</div>
        <div class="yol">/blog/${esc(y.dilim)} · ${esc(tarihYaz(y.yayinTarihi))}${y.yazar ? ` · ${esc(y.yazar)}` : ''}</div>
      </div>
      <div class="bosluk"></div>
      <span class="rozet ${y.durum === 'YAYINDA' ? 'yayinda' : 'taslak'}">${y.durum === 'YAYINDA' ? 'Yayında' : 'Taslak'}</span>
      <button type="button" class="btn ikincil kucuk" data-duzenle="${esc(y.id)}">Düzenle</button>
    </div>`).join('');

  ekran().innerHTML = `
    ${sekmeler('blog')}
    ${mesaj ? bilgi('ok', mesaj) : ''}
    <div class="btnler" style="margin-bottom:16px">
      <button type="button" class="btn" id="yeniBtn">Yeni yazı</button>
      <a class="btn ikincil" href="/blog" style="text-decoration:none">Bloğu gör</a>
    </div>
    <div class="kart">
      ${yazilar.length ? satirlar : '<p class="not" style="margin:0">Henüz yazı yok. "Yeni yazı" ile başla.</p>'}
    </div>`;

  sekmeleriBagla();
  $('#yeniBtn').addEventListener('click', () => formEkrani(null));
  ekran().querySelectorAll('[data-duzenle]').forEach((b) => {
    b.addEventListener('click', () => formEkrani(b.getAttribute('data-duzenle')));
  });
}

/* ——— SEKMELER ——— */

function sekmeler(aktif) {
  const yap = (ad, etiket) => `<button type="button" class="btn ${aktif === ad ? '' : 'ikincil'} kucuk" data-sekme="${ad}">${etiket}</button>`;
  return `<div class="btnler" style="margin-bottom:18px">
    ${yap('blog', 'Blog yazıları')}
    ${yap('guncelleme', 'Güncellemeler')}
  </div>`;
}

function sekmeleriBagla() {
  ekran().querySelectorAll('[data-sekme]').forEach((b) => {
    b.addEventListener('click', () => {
      const ad = b.getAttribute('data-sekme');
      if (ad === 'blog') listeEkrani();
      else guncellemeListesiEkrani();
    });
  });
}

/* ——— GÜNCELLEMELER (changelog) ———
   ⚠️ Blogdan DAHA BASİT, bilerek: bölüm yapısı yok, girdi tarih + başlık +
      tek paragraf. Sayfanın kendi kuralı "tarihli, kısa, abartısız".
      Buraya bölüm/paragraf yapısı ekleme; o zaten blogun işi. */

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

async function guncellemeListesiEkrani(mesaj) {
  ekran().innerHTML = '<div class="kart">Yükleniyor…</div>';
  let kayitlar = [];
  try {
    const govde = await api('/', {}, GUNCELLEME_TABANI);
    kayitlar = govde.kayitlar || [];
  } catch (err) {
    if (err.yetki) return girisEkrani(err.message);
    ekran().innerHTML = sekmeler('guncelleme') + bilgi('hata', err.message);
    return sekmeleriBagla();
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
    ${sekmeler('guncelleme')}
    ${mesaj ? bilgi('ok', mesaj) : ''}
    <div class="btnler" style="margin-bottom:16px">
      <button type="button" class="btn" id="gYeniBtn">Yeni kayıt</button>
      <a class="btn ikincil" href="/degisiklikler" style="text-decoration:none">Sayfayı gör</a>
    </div>
    <div class="kart">
      ${kayitlar.length ? satirlar : '<p class="not" style="margin:0">Henüz kayıt yok. "Yeni kayıt" ile başla.</p>'}
    </div>`;

  sekmeleriBagla();
  $('#gYeniBtn').addEventListener('click', () => guncellemeFormu(null));
  ekran().querySelectorAll('[data-gduzenle]').forEach((b) => {
    b.addEventListener('click', () => guncellemeFormu(b.getAttribute('data-gduzenle')));
  });
}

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

  $('#gGeriBtn').addEventListener('click', () => guncellemeListesiEkrani());
  $('#gKaydetBtn').addEventListener('click', () => guncellemeKaydet(false));
  $('#gYayinlaBtn').addEventListener('click', () => guncellemeKaydet(true));
  $('#gGeriAlBtn')?.addEventListener('click', async () => {
    try {
      await api(`/${gTaslak.id}/geri-al`, { method: 'POST' }, GUNCELLEME_TABANI);
      guncellemeListesiEkrani('Kayıt yayından kaldırıldı.');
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
      await api(`/${gTaslak.id}`, { method: 'DELETE' }, GUNCELLEME_TABANI);
      guncellemeListesiEkrani('Kayıt silindi.');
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
      ? await api(`/${gTaslak.id}`, { method: 'PATCH', body: JSON.stringify(veri) }, GUNCELLEME_TABANI)
      : await api('/', { method: 'POST', body: JSON.stringify(veri) }, GUNCELLEME_TABANI);
    gTaslak.id = yanit.kayit.id;
    gTaslak.durum = yanit.kayit.durum;
    if (yayinlaSonra) {
      const y = await api(`/${gTaslak.id}/yayinla`, { method: 'POST' }, GUNCELLEME_TABANI);
      gTaslak.durum = y.kayit.durum;
      return guncellemeListesiEkrani('Kayıt yayınlandı ve sayfada görünüyor.');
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
    const govde = await api(`/${id}`, {}, GUNCELLEME_TABANI);
    const k = govde.kayit;
    gTaslak = { id: k.id, tarih: isoGun(k.tarih), baslik: k.baslik, metin: k.metin, durum: k.durum };
    guncellemeFormCiz();
  } catch (err) {
    if (err.yetki) return girisEkrani(err.message);
    ekran().innerHTML = bilgi('hata', err.message);
  }
}

/* ——— FORM ———
   ⚠️ Bölüm bölüm form (kullanıcı kararı). Alternatif Markdown kutusuydu;
      biçim yanlış yazılırsa sayfa bozuk çıkıyordu. Burada çıktı sitedeki
      yazılarla tıpatıp aynı yapıda üretiliyor. */

let taslak = null;

function bosBolum() {
  return { baslik: '', paragraflar: [''], liste: [] };
}

function bosTaslak() {
  return {
    id: null, dilim: '', baslik: '', ozet: '', yazar: '', yontemNotu: '',
    giris: [''], bolumler: [bosBolum()], rehberler: [], durum: 'TASLAK',
  };
}

function metinKutusu(deger, veri, satir = 3) {
  return `<textarea rows="${satir}" ${veri}>${esc(deger)}</textarea>`;
}

function bolumHtml(b, i) {
  const paragraflar = (b.paragraflar || []).map((p, j) => `
    <div class="liste-satir">
      ${metinKutusu(p, `data-bolum="${i}" data-paragraf="${j}"`)}
      <button type="button" class="btn ikincil kucuk" data-sil-paragraf="${i}:${j}">Sil</button>
    </div>`).join('');
  const maddeler = (b.liste || []).map((m, j) => `
    <div class="liste-satir">
      <input value="${esc(m)}" data-bolum="${i}" data-madde="${j}" />
      <button type="button" class="btn ikincil kucuk" data-sil-madde="${i}:${j}">Sil</button>
    </div>`).join('');
  return `
    <div class="bolum">
      <div class="bolum-ust">
        <span class="no">Bölüm ${i + 1}</span>
        <div class="bosluk"></div>
        <button type="button" class="btn ikincil kucuk" data-yukari="${i}">Yukarı</button>
        <button type="button" class="btn ikincil kucuk" data-asagi="${i}">Aşağı</button>
        <button type="button" class="btn tehlike kucuk" data-sil-bolum="${i}">Bölümü sil</button>
      </div>
      <div class="alan">
        <label>Bölüm başlığı</label>
        <input value="${esc(b.baslik)}" data-bolum="${i}" data-baslik="1" />
      </div>
      <div class="alan">
        <label>Paragraflar</label>
        ${paragraflar || '<p class="not" style="margin:0 0 8px">Paragraf yok.</p>'}
        <button type="button" class="btn ikincil kucuk" data-ekle-paragraf="${i}">+ Paragraf</button>
      </div>
      <div class="alan">
        <label>Madde listesi</label>
        ${maddeler || '<p class="not" style="margin:0 0 8px">Madde yok.</p>'}
        <button type="button" class="btn ikincil kucuk" data-ekle-madde="${i}">+ Madde</button>
      </div>
    </div>`;
}

function formCiz(mesaj, mesajTuru) {
  const t = taslak;
  const yayinda = t.durum === 'YAYINDA';
  ekran().innerHTML = `
    ${mesaj ? bilgi(mesajTuru || 'ok', mesaj) : ''}
    <div class="btnler" style="margin-bottom:16px">
      <button type="button" class="btn ikincil" id="geriBtn">Listeye dön</button>
      <div class="bosluk" style="margin-left:auto"></div>
      <span class="rozet ${yayinda ? 'yayinda' : 'taslak'}">${yayinda ? 'Yayında' : 'Taslak'}</span>
    </div>

    <div class="kart">
      <div class="satir">
        <div class="alan">
          <label for="fBaslik">Başlık</label>
          <input id="fBaslik" value="${esc(t.baslik)}" />
        </div>
        <div class="alan">
          <label for="fDilim">Adres (/blog/…)</label>
          <input id="fDilim" value="${esc(t.dilim)}" placeholder="yazinin-adresi" />
          <div class="not">Yalnız küçük harf, rakam ve tire.</div>
        </div>
      </div>
      <div class="alan">
        <label for="fOzet">Özet</label>
        <textarea id="fOzet" rows="2">${esc(t.ozet)}</textarea>
        <div class="sayac" id="ozetSayac"></div>
      </div>
      <div class="satir">
        <div class="alan">
          <label for="fYazar">Yazar (boşsa Okami)</label>
          <input id="fYazar" value="${esc(t.yazar || '')}" />
        </div>
        <div class="alan">
          <label for="fRehberler">İlgili rehberler (virgülle)</label>
          <input id="fRehberler" value="${esc((t.rehberler || []).join(', '))}" placeholder="geo/chatgptte-nasil-gorunulur" />
        </div>
      </div>
      <div class="alan">
        <label for="fYontem">Yöntem notu (yazının başında görünür)</label>
        <textarea id="fYontem" rows="2">${esc(t.yontemNotu || '')}</textarea>
      </div>
    </div>

    <div class="kart">
      <label style="margin-bottom:10px">Giriş paragrafları</label>
      <div id="girisKap">
        ${(t.giris || []).map((g, j) => `
          <div class="liste-satir">
            ${metinKutusu(g, `data-giris="${j}"`)}
            <button type="button" class="btn ikincil kucuk" data-sil-giris="${j}">Sil</button>
          </div>`).join('') || '<p class="not">Giriş paragrafı yok.</p>'}
      </div>
      <button type="button" class="btn ikincil kucuk" id="girisEkleBtn">+ Giriş paragrafı</button>
    </div>

    <div id="bolumKap">
      ${(t.bolumler || []).map(bolumHtml).join('')}
    </div>
    <button type="button" class="btn ikincil" id="bolumEkleBtn">+ Bölüm ekle</button>

    <div class="kart" style="margin-top:16px">
      <div class="btnler">
        <button type="button" class="btn ikincil" id="kaydetBtn">Taslak kaydet</button>
        <button type="button" class="btn" id="yayinlaBtn">${yayinda ? 'Kaydet ve yayında tut' : 'Yayınla'}</button>
        ${t.id && yayinda ? '<button type="button" class="btn ikincil" id="geriAlBtn">Yayından kaldır</button>' : ''}
        ${t.id ? '<button type="button" class="btn tehlike" id="silBtn">Sil</button>' : ''}
      </div>
      <div class="not">Yayınladığında yazı siteye anında çıkar.</div>
    </div>`;

  ozetSayaciniYaz();
  formuBagla();
}

function ozetSayaciniYaz() {
  const el = $('#ozetSayac');
  const uz = ($('#fOzet')?.value || '').trim().length;
  if (!el) return;
  el.textContent = `${uz} / 160`;
  el.className = `sayac${uz > 160 ? ' tasti' : ''}`;
}

/* Ekrandaki değerleri taslağa yazar. Her yeniden çizimden ÖNCE çağrılıyor,
   yoksa kullanıcının yazdığı metin çizim sırasında kaybolur. */
function formuOku() {
  const t = taslak;
  t.baslik = $('#fBaslik')?.value ?? t.baslik;
  t.dilim = ($('#fDilim')?.value ?? t.dilim).trim();
  t.ozet = $('#fOzet')?.value ?? t.ozet;
  t.yazar = $('#fYazar')?.value ?? t.yazar;
  t.yontemNotu = $('#fYontem')?.value ?? t.yontemNotu;
  t.rehberler = ($('#fRehberler')?.value || '')
    .split(',').map((x) => x.trim()).filter(Boolean);

  ekran().querySelectorAll('[data-giris]').forEach((el) => {
    t.giris[Number(el.getAttribute('data-giris'))] = el.value;
  });
  ekran().querySelectorAll('[data-bolum]').forEach((el) => {
    const i = Number(el.getAttribute('data-bolum'));
    const b = t.bolumler[i];
    if (!b) return;
    if (el.hasAttribute('data-baslik')) b.baslik = el.value;
    else if (el.hasAttribute('data-paragraf')) b.paragraflar[Number(el.getAttribute('data-paragraf'))] = el.value;
    else if (el.hasAttribute('data-madde')) b.liste[Number(el.getAttribute('data-madde'))] = el.value;
  });
}

function yenidenCiz(mesaj, tur) {
  formuOku();
  formCiz(mesaj, tur);
}

function formuBagla() {
  $('#fOzet')?.addEventListener('input', ozetSayaciniYaz);
  $('#geriBtn').addEventListener('click', () => listeEkrani());

  $('#girisEkleBtn').addEventListener('click', () => { formuOku(); taslak.giris.push(''); formCiz(); });
  $('#bolumEkleBtn').addEventListener('click', () => { formuOku(); taslak.bolumler.push(bosBolum()); formCiz(); });

  ekran().querySelectorAll('[data-sil-giris]').forEach((b) => b.addEventListener('click', () => {
    formuOku(); taslak.giris.splice(Number(b.getAttribute('data-sil-giris')), 1); formCiz();
  }));
  ekran().querySelectorAll('[data-ekle-paragraf]').forEach((b) => b.addEventListener('click', () => {
    formuOku(); taslak.bolumler[Number(b.getAttribute('data-ekle-paragraf'))].paragraflar.push(''); formCiz();
  }));
  ekran().querySelectorAll('[data-ekle-madde]').forEach((b) => b.addEventListener('click', () => {
    formuOku(); taslak.bolumler[Number(b.getAttribute('data-ekle-madde'))].liste.push(''); formCiz();
  }));
  ekran().querySelectorAll('[data-sil-paragraf]').forEach((b) => b.addEventListener('click', () => {
    const [i, j] = b.getAttribute('data-sil-paragraf').split(':').map(Number);
    formuOku(); taslak.bolumler[i].paragraflar.splice(j, 1); formCiz();
  }));
  ekran().querySelectorAll('[data-sil-madde]').forEach((b) => b.addEventListener('click', () => {
    const [i, j] = b.getAttribute('data-sil-madde').split(':').map(Number);
    formuOku(); taslak.bolumler[i].liste.splice(j, 1); formCiz();
  }));
  ekran().querySelectorAll('[data-sil-bolum]').forEach((b) => b.addEventListener('click', () => {
    formuOku(); taslak.bolumler.splice(Number(b.getAttribute('data-sil-bolum')), 1); formCiz();
  }));
  ekran().querySelectorAll('[data-yukari]').forEach((b) => b.addEventListener('click', () => {
    const i = Number(b.getAttribute('data-yukari'));
    if (i === 0) return;
    formuOku();
    const [x] = taslak.bolumler.splice(i, 1);
    taslak.bolumler.splice(i - 1, 0, x);
    formCiz();
  }));
  ekran().querySelectorAll('[data-asagi]').forEach((b) => b.addEventListener('click', () => {
    const i = Number(b.getAttribute('data-asagi'));
    if (i >= taslak.bolumler.length - 1) return;
    formuOku();
    const [x] = taslak.bolumler.splice(i, 1);
    taslak.bolumler.splice(i + 1, 0, x);
    formCiz();
  }));

  $('#kaydetBtn').addEventListener('click', () => kaydet(false));
  $('#yayinlaBtn').addEventListener('click', () => kaydet(true));
  $('#geriAlBtn')?.addEventListener('click', geriAl);
  $('#silBtn')?.addEventListener('click', sil);
}

function govde() {
  const t = taslak;
  return {
    dilim: t.dilim,
    baslik: t.baslik,
    ozet: t.ozet,
    yazar: t.yazar || null,
    yontemNotu: t.yontemNotu || null,
    giris: (t.giris || []).map((x) => String(x || '').trim()).filter(Boolean),
    rehberler: t.rehberler || [],
    bolumler: (t.bolumler || []).map((b) => ({
      baslik: String(b.baslik || '').trim(),
      paragraflar: (b.paragraflar || []).map((x) => String(x || '').trim()).filter(Boolean),
      liste: (b.liste || []).map((x) => String(x || '').trim()).filter(Boolean),
    })),
  };
}

async function kaydet(yayinlaSonra) {
  formuOku();
  const btn = yayinlaSonra ? $('#yayinlaBtn') : $('#kaydetBtn');
  btn.disabled = true;
  const eskiMetin = btn.textContent;
  btn.textContent = 'Kaydediliyor…';
  try {
    const veri = govde();
    let yanit;
    if (taslak.id) {
      yanit = await api(`/${taslak.id}`, { method: 'PATCH', body: JSON.stringify(veri) });
    } else {
      yanit = await api('/', { method: 'POST', body: JSON.stringify(veri) });
    }
    taslak.id = yanit.yazi.id;
    taslak.durum = yanit.yazi.durum;
    if (yayinlaSonra) {
      const y = await api(`/${taslak.id}/yayinla`, { method: 'POST' });
      taslak.durum = y.yazi.durum;
      return listeEkrani('Yazı yayınlandı ve sitede görünüyor.');
    }
    formCiz('Taslak kaydedildi.', 'ok');
  } catch (err) {
    if (err.yetki) return girisEkrani(err.message);
    btn.disabled = false;
    btn.textContent = eskiMetin;
    formCiz(err.message, 'hata');
  }
}

async function geriAl() {
  try {
    const y = await api(`/${taslak.id}/geri-al`, { method: 'POST' });
    taslak.durum = y.yazi.durum;
    listeEkrani('Yazı yayından kaldırıldı.');
  } catch (err) {
    if (err.yetki) return girisEkrani(err.message);
    formCiz(err.message, 'hata');
  }
}

async function sil() {
  /* ⚠️ Silme geri alınamaz, o yüzden adres yazdırarak onaylatıyoruz.
     `confirm()` KULLANILMIYOR: tarayıcı diyaloğu sayfayı bloke ediyor. */
  const onay = $('#silOnay');
  if (!onay) {
    const kap = $('#silBtn').parentElement;
    kap.insertAdjacentHTML('afterend', `
      <div class="uyari-kutu" style="margin-top:12px">
        Bu yazı kalıcı olarak silinecek. Onaylamak için adresini yaz:
        <div class="liste-satir" style="margin-top:8px">
          <input id="silOnay" placeholder="${esc(taslak.dilim)}" />
          <button type="button" class="btn tehlike kucuk" id="silKesinBtn">Sil</button>
        </div>
      </div>`);
    $('#silKesinBtn').addEventListener('click', async () => {
      if ($('#silOnay').value.trim() !== taslak.dilim) {
        return formCiz('Adres eşleşmedi, silme iptal edildi.', 'hata');
      }
      try {
        await api(`/${taslak.id}`, { method: 'DELETE' });
        listeEkrani('Yazı silindi.');
      } catch (err) {
        if (err.yetki) return girisEkrani(err.message);
        formCiz(err.message, 'hata');
      }
    });
  }
}

async function formEkrani(id) {
  if (!id) {
    taslak = bosTaslak();
    return formCiz();
  }
  ekran().innerHTML = '<div class="kart">Yükleniyor…</div>';
  try {
    const govdeYanit = await api(`/${id}`);
    const y = govdeYanit.yazi;
    taslak = {
      id: y.id, dilim: y.dilim, baslik: y.baslik, ozet: y.ozet,
      yazar: y.yazar || '', yontemNotu: y.yontemNotu || '',
      giris: Array.isArray(y.giris) && y.giris.length ? y.giris : [''],
      bolumler: Array.isArray(y.bolumler) && y.bolumler.length
        ? y.bolumler.map((b) => ({ baslik: b.baslik || '', paragraflar: b.paragraflar || [], liste: b.liste || [] }))
        : [bosBolum()],
      rehberler: Array.isArray(y.rehberler) ? y.rehberler : [],
      durum: y.durum,
    };
    formCiz();
  } catch (err) {
    if (err.yetki) return girisEkrani(err.message);
    ekran().innerHTML = bilgi('hata', err.message);
  }
}

/* ——— AÇILIŞ ——— */

/* ⚠️ İKİ KABUK VAR VE AYNI ANDA GÖRÜNMEMELİ: `#girisKap` kartı ekranın
   ortasına alıyor (referans tasarım), `#kabuk` ise üst çubuklu panel düzeni.
   Biri açılırken diğeri kapanmak zorunda, yoksa giriş kartının üstünde boş bir
   panel şeridi kalıyor. */
function basla() {
  const kabuk = document.getElementById('kabuk');
  const girisKap = document.getElementById('girisKap');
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
    try { localStorage.removeItem(JETON_ANAHTARI); localStorage.removeItem(ROL_ANAHTARI); } catch { /* özel mod */ }
    girisEkrani();
  };
  listeEkrani();
}

basla();
