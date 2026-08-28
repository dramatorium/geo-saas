/* ═══════════ PANEL KAYNAĞI · PARÇA 8/10 · CONTENT STUDIO ═══════════
   Okami Cloud Content Studio: doküman listesi, arama gorunumu, sosyal, schema,
   AI Writer, önce/sonra farkı, connector hedefi, dağıtım durumu ve geri alma.

   ⚠️⚠️ BU DOSYA TEK BASINA SERVIS EDILMIYOR. `panel/` altindaki parcalar sunucu
      acilisinda SIRAYLA birlestirilip tek adresten veriliyor: `/app.js`.
      Birlestirme `server.js` -> `PANEL_PARCALARI` listesinde.

   ⚠️⚠️ BU PARCA ACILIS BLOGUNDAN ONCE GELMEK ZORUNDA. `09-yonlendirme.js`
      sonunda `route()` cagriliyor ve o an burada tanımlı her seyin hazır
      olmasi gerekiyor. Numara sus değil; nobetci test siralamayi kolluyor.

   ⚠️⚠️ UC DURUM UC AYRI YERDE GOSTERILIYOR ve BIRLESTIRILMIYOR:
      revision durumu (taslak/onayli) · dağıtım durumu (teslim/canlı) ·
      etki durumu (ölçüldü/ölçülmedi). Panelde tek bir yesil rozet altinda
      toplamak, kullanicinin "onayladim demek ki yayinda" sanmasina yol açar.

   ⚠️ YORUMLARDA EMOJI YOK, BILEREK: bu kaynak tarayiciya gidiyor.
*/

/* ⚠️⚠️⚠️ GOVDE `api()`YE NESNE OLARAK VERILIR, STRING OLARAK DEGIL (08-17).
   `api()` (panel/00-cekirdek.js) govdeyi KENDISI `JSON.stringify` ediyor.
   Bu dosyadaki 12 yazma çağrısı ona ZATEN stringlenmis govde veriyordu, yani
   sunucuya nesne yerine JSON METNI gidiyordu. `express.json()` varsayilan
   `strict` kipte ust duzey string kabul etmedigi için sonuc HTTP 400
   `entity.parse.failed` oluyordu: Studio'nun TUM yazma yuzeyi (doküman ekleme,
   keşif, schema dogrulamaSonucu, revision, AI taslak, önizleme, teslim, geri alma,
   marka profili, kilitler, hedef, kurulum) sessizce oluydu.
   ⚠️ Panelin geri kalani zaten `body: { ... }` yaziyor; yalnız bu dosya
      ayrilmisti. `test/studio-arayuz-wp.test.js` icindeki nobetci bunu
      tekrar etmeyi engelliyor.
   ⚠️ Duz `fetch(...)` cagrilarinda `JSON.stringify` DOGRUDUR; kural yalnız
      `api()` yardimcisi için geçerli. */

// ───────────────────────── Studio durumu ─────────────────────────

/* Acik dokumanin duzenlenmemis hali: "kaydedilmemis değişiklik" uyarisi bunun
   uzerinden hesaplaniyor. Kullanıcı sekme degistirdiginde kaybolmamali. */
/**
 * `background-image` ozniteligini GUVENLI uretir.
 *
 * ⚠️⚠️ `esc()` BU BAGLAMDA KORUMAZ (08-17 hata duzeltmesi). `esc` tek tirnagi
 *    `&#39;` yapiyor, ama HTML cozucusu onu oznitelik degerine yazarken GERI
 *    `'` haline getiriyor; yani deger CSS `url()` icinden KACABILIYORDU.
 *    Ölçüldü: "https://x/a');position:fixed;inset:0;z-index:99;background:%23000;--x:url('b"
 *    girdisi önizleme kutusunu tum ekrani kaplayan bir katmana ceviriyordu.
 *    Sunucu tarafi da bu adresi geciriyor (`seoShape` yalnızca `new URL()` ve
 *    http/https denetliyor, tek tirnagi yuzde-kodlamiyor).
 *    JS calistirma yok, yani XSS değil; ama ayni workspace'teki bir uye
 *    baskasinin ekranini bozabiliyor ve `background-image` ile disariya
 *    "bu kullanıcı bu dokumani acti" sinyali gonderebiliyordu.
 * ⚠️ Asil ders: `esc()` HER YERDE yetmez. HTML metni için yeterli, CSS `url()`
 *    ve JS baglami için DEGIL.
 */
function studioArkaplanStili(url) {
  const ham = String(url || '').trim();
  if (!ham) return '';
  // Yalnız http/https ve CSS/oznitelik kacisina yarayan karakter YOK.
  if (!/^https?:\/\//i.test(ham)) return '';
  if (/["'()\\;<>\s]/.test(ham)) return '';
  return ` style="background-image:url(&quot;${esc(encodeURI(ham))}&quot;)"`;
}

const studioDurum = {
  tenantId: null,
  documentId: null,
  temizForm: null,   // sunucudan gelen hal (JSON dize)
  hedefler: [],
  sonRevision: null,
};

/**
 * AI üretim yoklamasi için NESIL sayaci.
 *
 * ⚠️⚠️ 08-17'de ölçüldü: yoklama dongusu 60 saniye boyunca (20 tur x 3 sn)
 *    caliisiyor ve bittiginde `#st-diff` kabini TAZE arayip iceriye "Onayla"
 *    dugmesi basiyordu. Kullanıcı bu sure icinde BASKA bir dokumana gecerse o
 *    kap artik YENI dokumanin kabi oluyor: A sayfasinin farkı ve onay dugmesi
 *    B sayfasinin ekranina basiliyor, dinleyici de A'nin revision'ini
 *    onayliyordu. Yani kullanıcı B'ye bakarken A'yi dağıtım kapisindan
 *    geciriyordu. Panelin başka yerindeki tarama dongusu (`runScan`) bu kaliba
 *    zaten sahip; Studio'ya kopyalanmamisti.
 */
let studioAiNesil = 0;

/**
 * Ust cubuktan SITE DEGISTIRILDIGINDE cagrilir.
 *
 * ⚠️⚠️ CAGRILMAK ZORUNDA (08-17 hata duzeltmesi). Site degistirmek yalnızca
 *    `wireOverviewData()` cagiriyordu ve o fonksiyonun yeniden bagladigi
 *    ekranlar listesinde STUDIO YOKTU. `wireStudio` ise SADECE
 *    `ovSwitch('studio')` icinden cagriliyor, tenant degisiminde kosmuyordu.
 *    Sonuç iki katmanliydi:
 *      • Bes kutu da ONCEKI musterinin verisiyle ekranda kaliyor, ust cubukta
 *        YENI site yaziyordu. Studio ekraninda site adini gosteren başka bir
 *        isaret yok, yani ekrandaki tek referans ust cubuk ve o yalan
 *        soyluyordu: bir musterinin sayfa basliklari, meta metinleri, analiz
 *        bulgulari ve dağıtım geçmişi digerinin adı altinda gorunuyordu.
 *      • Daha agiri: acik dokumanin dugmeleri closure'daki ESKI tenant kimligine
 *        bagliydi. Kullanıcı B'de oldugunu sanip "Hedefe teslim et"e basinca
 *        istek A'ya gidiyor, A musterisinin WordPress'ine icerik basiliyordu.
 *
 * ⚠️ Ekran GORUNUR DEGILSE yeniden cekmiyoruz: dort gereksiz istek olurdu.
 *    Sifirlama yine de yapiliyor, boylece Studio'ya sonradan girildiginde bayat
 *    veri bir an bile gorunmuyor; `tenantId` null birakildigi için `ovSwitch`
 *    ekrani yeniden kuruyor.
 */
function studioTenantDegisti(yeniTenantId) {
  studioSifirla();
  studioDurum.tenantId = null;

  const ekran = document.querySelector('.screen[data-screen="studio"]');
  const gorunur = ekran && ekran.style.display !== 'none';
  if (gorunur && yeniTenantId) wireStudio(yeniTenantId);
}

/**
 * Studio ekranini KOKTEN sifirlar.
 *
 * ⚠️⚠️ TENANT DEGISINCE CAGRILMAK ZORUNDA (08-17 hata duzeltmesi). Ust cubuktan
 *    site degistirmek yalnızca `wireOverviewData()` cagiriyordu ve o fonksiyonun
 *    yeniden bagladigi ekranlar listesinde STUDIO YOKTU. Sonuç:
 *      • Bes kutunun (`overview`, `docs`, `brand`, `install`, `detail`) hepsi
 *        ONCEKI musterinin verisiyle ekranda kaliyor, ust cubukta YENI site
 *        yaziyordu. Bir musterinin sayfa basliklari, meta metinleri, analiz
 *        bulgulari ve dağıtım geçmişi digerinin adı altinda gosteriliyordu.
 *      • Daha agiri: acik dokumanin dugmeleri closure'daki ESKI tenant kimligine
 *        bagliydi. Kullanıcı B'de oldugunu sanip "Hedefe teslim et"e basinca
 *        istek A'ya gidiyor, yani A musterisinin WordPress'ine icerik
 *        basiliyordu.
 */
function studioSifirla() {
  studioDurum.documentId = null;
  studioDurum.temizForm = null;
  studioDurum.hedefler = [];
  studioDurum.sonRevision = null;
  studioAiNesil += 1;   // ucusan yoklama donguleri kendini iptal etsin
  for (const id of ['studio-overview', 'studio-docs', 'studio-brand', 'studio-install', 'studio-detail']) {
    const kap = document.getElementById(id);
    if (kap) kap.innerHTML = '';
  }
}

/** Formun su anki hali (karsilastirilabilir, kararli anahtar sirasi). */
function studioFormOku() {
  const al = (id) => document.getElementById(id)?.value ?? '';
  const isaretliAlanlar = (id) => Boolean(document.getElementById(id)?.checked);
  return {
    title: al('st-title').trim(),
    metaDescription: al('st-desc').trim(),
    canonicalUrl: al('st-canonical').trim(),
    robotsIndex: isaretliAlanlar('st-index'),
    robotsFollow: isaretliAlanlar('st-follow'),
    ogTitle: al('st-og-title').trim(),
    ogDescription: al('st-og-desc').trim(),
    ogImageUrl: al('st-og-image').trim(),
    twitterCard: al('st-twitter').trim() || null,
    schemaJson: al('st-schema').trim(),
  };
}

function studioKirliMi() {
  if (!studioDurum.temizForm) return false;
  /* ⚠️⚠️ FORM DOM'DA MI (08-17 hata duzeltmesi). Panel yeniden cizilince
     (tarayici GERI dugmesi -> `renderOverview()`, ya da "Yeni site ekle" ->
     `onboardingWizardShell()`) `#st-title` ve kardesleri yok oluyor ama
     `studioDurum.temizForm` eski JSON'u tutmaya devam ediyordu. `studioFormOku`
     artik tumu bos bir nesne donduruyor, karsilastirma hep FARKLI cikiyor ve
     bayrak KALICI olarak takili kaliyordu:
       • Sekme kapatilirken/yenilenirken tarayici "değişiklikleriniz kaybolabilir"
         uyarisi cikariyordu, kullanıcı hiçbir sey degistirmemisken.
       • Sonraki her "Aç" tıklamasında yanlış "Kaydedilmemiş değişiklikleriniz
         var" onayi cikiyor, İptal denirse doküman HIC acilmiyordu.
     Form yoksa karsilastiracak bir sey de yok: bayrak temizleniyor. */
  if (!document.getElementById('st-title')) {
    studioDurum.temizForm = null;
    return false;
  }
  try { return JSON.stringify(studioFormOku()) !== studioDurum.temizForm; }
  catch { return false; }
}

/* Sekme/pencere kapatilirken uyari. Tarayici kendi metnini gosteriyor;
   ozel metin cogu tarayicida yok sayiliyor, o yuzden denemiyoruz. */
window.addEventListener('beforeunload', (e) => {
  if (!studioKirliMi()) return;
  e.preventDefault();
  e.returnValue = '';
});

// ───────────────────────── Yardimcilar ─────────────────────────

/* Tarih bicimi. Panelde global bir tarih yardimcisi YOK; buraya yerel bir
   tane koyuyoruz. Global eklemek, ayni adı bir gun başka bir parcada tanimlayan
   birinin sessizce ustune yazmasina acik olurdu (parcalar tek kapsam
   paylasiyor). */
function studioTarih(value) {
  if (!value) return '-';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '-';
  return d.toLocaleString('tr-TR', { dateStyle: 'short', timeStyle: 'short' });
}

/** Karakter sayaci rozeti: kisa/uygun/uzun. Hicbiri onayi ENGELLEMEZ. */
function studioSayacRozeti(uzunluk, min, max) {
  if (!uzunluk) return '<span class="tiny">bos</span>';
  if (uzunluk < min) return `<span class="text-[10px] text-amber-300">${uzunluk} · kisa (önerilen ${min}-${max})</span>`;
  if (uzunluk > max) return `<span class="text-[10px] text-amber-300">${uzunluk} · uzun (önerilen ${min}-${max})</span>`;
  return `<span class="text-[10px] text-emerald-300">${uzunluk} · uygun</span>`;
}

/** Revision durumu rozeti. Kaynak (AI mi insan mi) AYRI gosteriliyor. */
function studioRevisionRozeti(revision) {
  if (!revision) return '<span class="tiny">Revision yok</span>';
  const durum = {
    DRAFT: ['Taslak', 'badge no'],
    REVIEW_REQUIRED: ['İncelemede', 'badge wr'],
    APPROVED: ['Onaylandı', 'badge ok'],
    SUPERSEDED: ['Geçmiş', 'badge no'],
  }[revision.state] || ['Bilinmiyor', 'badge no'];

  const kaynak = revision.origin === 'GENERATED_DRAFT'
    ? '<span class="badge ai" title="Bu metni Okami AI Writer üretti. Onaylamadan yayınlanmaz.">AI üretimi</span>'
    : '';

  const dogrulamaSonucu = {
    PASSED: '<span class="text-[10px] text-emerald-300">Doğrulama geçti</span>',
    FAILED: '<span class="text-[10px] text-red-300">Doğrulama başarısız</span>',
    PENDING: '<span class="tiny">Doğrulanmadı</span>',
  }[revision.validationState] || '';

  return `<span class="inline-flex flex-wrap items-center gap-1.5">
    <span class="text-[10px] rounded border px-1.5 py-0.5 ${durum[1]}">${durum[0]}</span>
    ${kaynak}
    ${dogrulamaSonucu}
  </span>`;
}

/**
 * Dağıtım durumu rozeti.
 *
 * ⚠️ "Teslim edildi" ile "Canlıda" AYRI cumleler. Makbuz gelmis olmasi
 *    icerigin sayfada göründüğü anlamina gelmiyor; kullanicinin bunu
 *    panelden ayirt edebilmesi gerekiyor.
 */
function studioDagitimRozeti(deployment) {
  if (!deployment) return '<span class="tiny">Dağıtım yok</span>';
  const harita = {
    PENDING: ['Hazırlandı', 'badge no', 'Hedefe henüz gonderilmedi.'],
    DELIVERED: ['Teslim edildi', 'badge inf', 'Hedef aldığını bildirdi. Canlıda göründüğü HENÜZ doğrulanmadı.'],
    LIVE: ['Canlıda', 'badge ok', 'Sayfa bağımsız olarak cekildi ve alanlar eslesti.'],
    VERIFIED: ['Ölçüldü', 'badge ok', 'Canlıda ve etkisi ölçüldü. Ölçüm nedensellik iddiası taşımaz.'],
    FAILED: ['Başarısız', 'badge ng', ''],
    ROLLED_BACK: ['Geri alındı', 'badge wr', ''],
    CANCELLED: ['İptal', 'badge no', ''],
  };
  const [etiket, sinif, açıklama] = harita[deployment.state] || ['Bilinmiyor', 'badge no', ''];

  /* ETKI AYRI ROZET. Dağıtım durumuyla ayni kutuya koymak "canlı = ise yaradi"
     yanilgisini uretirdi. */
  const etki = {
    UNMEASURED: '<span class="text-[10px] rounded border border-white/10 bg-white/5 px-1.5 py-0.5 text-gray-400" title="Bu dağıtımın görünürlüğe etkisi ölçülmedi. Ölçüm için dağıtım anindaki baslangic olcumu ve ayni motor setiyle takip taramasi gerekiyor.">Etki ölçülmedi</span>',
    PENDING: '<span class="badge inf" title="Başlangıç ölçümü alındı, takip taraması bekleniyor.">Etki bekliyor</span>',
    MEASURED: '<span class="badge ok">Etki ölçüldü</span>',
  }[deployment.impactState] || '';

  return `<span class="inline-flex flex-wrap items-center gap-1.5">
    <span class="text-[10px] rounded border px-1.5 py-0.5 ${sinif}"${açıklama ? ` title="${esc(açıklama)}"` : ''}>${etiket}</span>
    ${etki}
  </span>`;
}

/** Analiz motorunun sağlığı. Bozuk motor SESSİZ kalmamalı. */
function studioMotorSagligi(health) {
  if (!health) return '';
  if (health.state === 'healthy') return '';
  const sinif = health.state === 'unhealthy'
    ? 'st-not st-not-ng'
    : 'st-not st-not-wr';
  return `<div class="rounded-xl border ${sinif} p-3 text-xs" role="status">
    <div class="font-semibold">Analiz motoru: ${esc(health.state === 'unhealthy' ? 'sorunlu' : health.state === 'unknown' ? 'henüz çalışmadı' : 'kısmi')}</div>
    <div class="mt-1 opacity-90">${esc(health.message || '')}</div>
  </div>`;
}

/**
 * Panelin KENDI KPI bileseni (`.kpis` > `.kpi`).
 *
 * ⚠️⚠️ NEDEN TAILWIND IZGARASI DEGIL (08-17'de olculdu). Once
 *    `<div class="grid gap-3 lg:grid-cols-4">` icine dort `.card` konmustu ve
 *    kartlar YAN YANA ama HIZASIZ ciziliyordu: ilki 135px, digerleri 115px ve
 *    20px asagida. Sebep panelin kendi tasarim sisteminde duran
 *    `.card + .card { margin-top: 20px }` kurali (app.html:549). O kural DIKEY
 *    yigin icin yazilmis; izgarada yan yana duran kardes kartlara da uyuyor ve
 *    her hucreye ust bosluk ekliyor. Panelin dort-kutu satirlari icin zaten
 *    `.kpis`/`.kpi` bileseni var, `.card` degil; dogru cozum kurali ezmek degil
 *    var olan bileseni kullanmak.
 *
 * @param {string} etiket  ust satir
 * @param {string} deger   buyuk sayi (HTML olabilir, cagiran kacisliyor)
 * @param {string} alt     alt aciklama
 * @param {string} ikonYol SVG path govdesi
 * @param {string} renk    degere eklenecek durum sinifi
 * @param {boolean} kucuk  deger uzun metinse (tarih) kucuk punto
 */
function studioKpi(etiket, deger, alt, ikonYol, renk = '', kucuk = false) {
  return `<div class="kpi">
    <div class="top">
      <span class="lbl">${esc(etiket)}</span>
      <span class="ic"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">${ikonYol}</svg></span>
    </div>
    <div class="num ${kucuk ? 'st-num-kucuk' : ''} ${renk}">${deger}</div>
    ${alt ? `<div class="foot"><span class="tiny">${esc(alt)}</span></div>` : ''}
  </div>`;
}

/** Bos durum karti. */
function studioBosDurum(başlık, açıklama, eylemHtml = '') {
  return `<div class="rounded-2xl border border-white/10 bg-white/5 p-8 text-center">
    <div class="st-baslik">${esc(başlık)}</div>
    <div class="mt-2 text-xs text-gray-400 max-w-md mx-auto">${esc(açıklama)}</div>
    ${eylemHtml ? `<div class="mt-4">${eylemHtml}</div>` : ''}
  </div>`;
}

/** Hata durumu (tekrar dene dugmesiyle). */
function studioHataDurumu(mesaj, tekrarId) {
  return `<div class="rounded-2xl border border-red-500/20 bg-red-500/5 p-6 text-center" role="alert">
    <div class="text-sm font-semibold text-red-200">Yüklenemedi</div>
    <div class="mt-2 text-xs text-red-300/80">${esc(mesaj)}</div>
    <button id="${tekrarId}" class="btn btn-ghost-d" style="margin-top:16px">Tekrar dene</button>
  </div>`;
}

function studioYukleniyor(satir = 3) {
  const bar = '<div class="h-3 rounded bg-white/5 animate-pulse"></div>';
  return `<div class="space-y-2" aria-busy="true" aria-live="polite">${bar.repeat(satir)}</div>`;
}

// ───────────────────────── Genel bakis ─────────────────────────

async function studioGenelBakis(tid) {
  const kap = document.getElementById('studio-overview');
  if (!kap) return;
  kap.innerHTML = studioYukleniyor(2);

  try {
    const { overview } = await api(`/api/v1/studio/${encodeURIComponent(tid)}/overview`);
    const marka = overview.brandProfile || {};
    const eksikler = overview.criticalIssues || [];

    /* ⚠️ ORTALAMA SKOR `null` ise "0" YAZMIYORUZ. Hic analiz kosmamis bir
       hesaba "skorunuz 0" demek yalan olurdu; dogru cumle "henüz ölçülmedi". */
    const skor = overview.averageScore == null
      ? '<span class="text-gray-500 text-base">Henüz ölçülmedi</span>'
      : `${overview.averageScore}<span class="text-sm text-gray-500">/100</span>`;

    kap.innerHTML = `
      <div class="kpis st-kpis">
        ${studioKpi(
          'SEO/GEO puanı', skor,
          `${overview.analyzedCount}/${overview.documentCount} sayfa analiz edildi`,
          '<path d="M3 3v18h18"/><path d="m19 9-5 5-4-4-3 3"/>',
        )}
        ${studioKpi(
          'Kritik eksik', String(eksikler.reduce((s, i) => s + i.count, 0)),
          `${eksikler.length} farklı tip`,
          '<path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h16.9a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/><path d="M12 9v4M12 17h.01"/>',
          eksikler.length ? 'text-amber-300' : 'text-emerald-300',
        )}
        ${studioKpi(
          'Marka profili', `%${marka.completeness?.percent ?? 0}`,
          `${(marka.lockedFields || []).length} alan kilitli`,
          '<path d="M12 3 4 6v6c0 4.4 3.2 8.2 8 9 4.8-.8 8-4.6 8-9V6z"/><path d="m9 12 2 2 4-4"/>',
        )}
        ${studioKpi(
          'Son analiz',
          overview.lastAnalysisAt ? esc(studioTarih(overview.lastAnalysisAt)) : 'Yok',
          '', '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>', '', true,
        )}
      </div>

      ${studioMotorSagligi(overview.engineHealth)}

      <div class="card">
        <div class="tiny st-etiket">Bu motorun ÖLÇMEDİĞİ şeyler</div>
        <div class="mt-2 flex flex-wrap gap-1.5">
          ${(overview.notMeasured || []).map((s) => `<span class="text-[10px] rounded border border-white/10 bg-white/5 px-2 py-0.5 text-gray-400">${esc(s)}</span>`).join('')}
        </div>
        <div class="mt-2 text-[10px] text-gray-500">Puan yalnızca sayfa üzerinde ölçülebilen alanları kapsar.</div>
      </div>
    `;
  } catch (err) {
    kap.innerHTML = studioHataDurumu(err.message || 'Bilinmeyen hata', 'studio-overview-retry');
    document.getElementById('studio-overview-retry')?.addEventListener('click', () => studioGenelBakis(tid));
  }
}

// ───────────────────────── Doküman listesi ─────────────────────────

async function studioDokumanlar(tid) {
  const kap = document.getElementById('studio-docs');
  if (!kap) return;
  kap.innerHTML = studioYukleniyor(4);

  try {
    const { documents } = await api(`/api/v1/studio/${encodeURIComponent(tid)}/documents`);

    /* ⚠️⚠️ KESIF ARAC CUBUGU LISTEDEN BAGIMSIZ (08-17 hata duzeltmesi).
       Eskiden "Site haritasından bul", "WordPress'ten bul" ve "Site grafiğini
       çıkar" dugmeleri YALNIZ dolu listenin başlık satirinda basiliyordu; bos
       durumda tek dugme "Sayfa ekle" (elle bir adres soran prompt) idi. Oysa
       bos durum metni aynen "WordPress bağlantınızdan keşfedin" diyordu:
       kullaniciya YAPAMAYACAGI bir is tarif ediliyordu. Studio'nun toplu
       kurulum yolu, kullanıcı en az bir sayfayi ELLE yazana kadar erisilemez
       durumdaydi ve bu her musterinin ILK gordugu ekran. */
    const aracCubugu = `
      <div class="flex flex-wrap items-center justify-between gap-3 mb-3">
        <div class="sub">${documents.length} sayfa</div>
        <div class="flex flex-wrap gap-2">
          <button id="studio-kesif-sitemap" class="btn btn-ghost-d">Site haritasından bul</button>
          <button id="studio-kesif-connector" class="btn btn-ghost-d">WordPress&#39;ten bul</button>
          <button id="studio-sitegraph" class="btn btn-ghost-d">Site grafiğini çıkar</button>
          <button id="studio-doc-ekle" class="btn btn-ink">Sayfa ekle</button>
        </div>
      </div>
      <div id="studio-kesif-sonuc" class="mb-3"></div>`;

    /** Arac cubugu her iki dalda da ayni; dinleyiciler tek yerden baglaniyor. */
    const araclariBagla = () => {
      document.getElementById('studio-doc-ekle')?.addEventListener('click', () => studioDokumanEkle(tid));
      document.getElementById('studio-kesif-sitemap')?.addEventListener('click', () => studioKesif(tid, 'sitemap'));
      document.getElementById('studio-kesif-connector')?.addEventListener('click', () => studioKesif(tid, 'connector'));
      document.getElementById('studio-sitegraph')?.addEventListener('click', () => studioSiteGrafik(tid));
    };

    if (!documents.length) {
      kap.innerHTML = aracCubugu + studioBosDurum(
        'Henüz doküman yok',
        'Studio sayfa bazinda calisir. Yukarıdaki düğmelerle site haritanizdan ya da WordPress bağlantınızdan toplu keşif yapabilir, tek bir adresi elle de ekleyebilirsiniz.'
      );
      araclariBagla();
      return;
    }

    kap.innerHTML = aracCubugu + `
      <div class="card overflow-x-auto">
        <table class="w-full text-left text-xs">
          <thead class="text-gray-500">
            <tr>
              <th scope="col" class="py-2 pr-3 font-medium">Sayfa</th>
              <th scope="col" class="py-2 pr-3 font-medium">Puan</th>
              <th scope="col" class="py-2 pr-3 font-medium">Analiz</th>
              <th scope="col" class="py-2 font-medium"><span class="sr-only">İşlem</span></th>
            </tr>
          </thead>
          <tbody class="divide-y divide-white/5">
            ${documents.map((doc) => {
              const a = doc.analysis;
              /* Bozuk/eksik analiz ile dusuk puan AYRI gosteriliyor. */
              const puan = !a ? '<span class="text-gray-500">-</span>'
                : a.degraded ? '<span class="text-amber-300" title="Analiz eksik tamamlandı; puan güvenilir değil.">eksik</span>'
                : a.score == null ? '<span class="text-gray-500">-</span>'
                : `<span class="${a.score >= 80 ? 'text-emerald-300' : a.score >= 50 ? 'text-amber-300' : 'text-red-300'}">${a.score}</span>`;
              const tazelik = a?.fresh === false ? '<span class="tiny">bayat</span>' : '';
              return `<tr>
                <td class="py-2 pr-3">
                  <div class="text-white truncate max-w-[22rem]">${esc(doc.title || doc.canonicalUrl)}</div>
                  <div class="text-[10px] text-gray-500 truncate max-w-[22rem]">${esc(doc.canonicalUrl)}</div>
                </td>
                <td class="py-2 pr-3">${puan}</td>
                <td class="py-2 pr-3">${a ? `${esc(studioTarih(a.completedAt))} ${tazelik}` : '<span class="text-gray-500">Hiç</span>'}</td>
                <td class="py-2 text-right">
                  <button data-studio-ac="${esc(doc.id)}" class="btn btn-ghost-d st-btn-mini">Aç</button>
                </td>
              </tr>`;
            }).join('')}
          </tbody>
        </table>
      </div>`;

    araclariBagla();
    kap.querySelectorAll('[data-studio-ac]').forEach((btn) => {
      btn.addEventListener('click', () => studioDokumanAc(tid, btn.getAttribute('data-studio-ac')));
    });
  } catch (err) {
    kap.innerHTML = studioHataDurumu(err.message || 'Bilinmeyen hata', 'studio-docs-retry');
    document.getElementById('studio-docs-retry')?.addEventListener('click', () => studioDokumanlar(tid));
  }
}

/** Otomatik doküman keşfi (site haritası ya da bagli connector). */
async function studioKesif(tid, kaynak) {
  const kutu = document.getElementById('studio-kesif-sonuc');
  if (kutu) kutu.innerHTML = studioYukleniyor(1);
  const uc = kaynak === 'sitemap' ? 'discover-sitemap' : 'discover';

  try {
    const apiYaniti = await api(`/api/v1/studio/${encodeURIComponent(tid)}/${uc}`, {
      method: 'POST',
      body: kaynak === 'connector' ? { connectorType: 'WORDPRESS' } : {},
    });
    const r = apiYaniti.result || {};
    /* ⚠️⚠️ OZET LISTEDEN SONRA BASILIYOR (08-17 hata duzeltmesi). Eskiden ozet
       önce yaziliyor, hemen ardindan `studioDokumanlar(tid)` ILK `await`inden
       ONCE, senkron olarak `#studio-docs`u komple eziyordu. `#studio-kesif-sonuc`
       o kabin cocugu oldugu için ozet TEK KARE BILE boyanmadan yok oluyordu:
       sunucu "Site haritasinda sayfa bulunamadı" dese bile kullanıcı HICBIR SEY
       gormuyor ve dugmenin bozuk oldugunu dusunuyordu. Hata dali `studioDokumanlar`
       cagirmadigi için gorunuyordu, yani basari sessiz hata görünür: tam tersi. */
    await studioDokumanlar(tid);
    const tazeKutu = document.getElementById('studio-kesif-sonuc');
    if (tazeKutu) {
      tazeKutu.innerHTML = `<div class="rounded-lg border border-white/10 bg-white/5 p-2.5 text-[11px] text-gray-300">
        ${r.created || 0} yeni sayfa, ${r.updated || 0} guncellendi${r.skipped ? `, ${r.skipped} atlandı` : ''}.
        ${apiYaniti.note ? `<div class="mt-1 text-gray-500">${esc(apiYaniti.note)}</div>` : ''}
        ${(r.errors || []).length ? `<div class="mt-1 text-amber-300">${esc(r.errors[0].message || '')}</div>` : ''}
      </div>`;
    }
  } catch (err) {
    if (kutu) {
      /* ⚠️ "Bulunamadi" ile "hata" AYRI: site haritası olmayan site normaldir,
         kullaniciya kirmizi bir ariza gostermek yanlış olurdu. */
      const bulunamadi = /bulunamadı|desteklemiyor/i.test(err.message || '');
      kutu.innerHTML = `<div class="rounded-lg border ${bulunamadi ? 'border-white/10 bg-white/5 text-gray-400' : 'st-not st-not-ng'} p-2.5 text-[11px]">
        ${esc(err.message || 'Keşif yapılamadı.')}
      </div>`;
    }
  }
}

/** Site grafiği (C++ motoru). */
async function studioSiteGrafik(tid) {
  const kutu = document.getElementById('studio-kesif-sonuc');
  if (kutu) kutu.innerHTML = studioYukleniyor(1);
  try {
    const { analysis, degraded, degradedReason } = await api(
      `/api/v1/studio/${encodeURIComponent(tid)}/site-graph`, { method: 'POST' }
    );
    if (!kutu) return;

    if (degraded) {
      /* ⚠️ Motor yoksa "sonuc 0" DEMIYORUZ. Kullanıcı olcumun yapilamadigini
         bilmeli, yoksa sitesinde sorun olmadigini saniyor. */
      kutu.innerHTML = `<div class="rounded-lg border border-amber-500/30 bg-amber-500/5 p-2.5 text-[11px] text-amber-200">
        Site grafiği CIKARILAMADI (${esc(degradedReason || 'bilinmeyen')}). Bu bir ölçüm sonucu değil, ölçüm yapilamadigi anlamina gelir.
      </div>`;
      return;
    }

    const m = analysis.metrics || {};
    /* ⚠️⚠️ "OLCEMEDIK" ILE "SIFIR" AYRI CUMLELER (2026-08-28 gerileme bulgusu).
       Servis tarafi bagalanti verisi yokken `orphanCount`/`deadEndCount` alanlarini
       bilerek `null` yaziyor; bu satir `|| 0` ile onlari geri SIFIRA ceviriyordu.
       Sonuc eskisinden KOTUYDU: eski hal "5 yetim" diyordu (uydurma teshis), yeni
       hal "0 yetim" diyor, yani "olctuk, siteniz temiz". Kullanici gercek bir
       sorunu olmadigini sanir.
       ⚠️ `|| 0` DEGIL `??` kullaniliyor: gercekten olculmus sifir ile olculmemis
          arasindaki farki koruyan tek yazim bu.
       ⚠️ Kapsam da yaziliyor: baglantilar sayfa GOVDESINDEN cikariliyor, menu ve
          footer bu olcume girmiyor. */
    const baglantiOlculdu = m.linkDataAvailable !== false;
    const sayi = (v) => (v === null || v === undefined ? '—' : v);
    const grafikSatiri = baglantiOlculdu
      ? `${sayi(m.orphanCount)} yetim · ${sayi(m.deadEndCount)} cikissiz ·`
      : '';
    const uyari = baglantiOlculdu
      ? ''
      : '<div class="mt-1 text-amber-300">Ic baglanti verisi toplanamadi; bu kosuda yetim ve '
        + 'cikmaz analizi YAPILMADI. Sayfa govdelerinden baglanti cikarilamayan bir kaynaktan '
        + '(sitemap kesfi, elle eklenen sayfa) geliyorsa bu beklenen bir durum.</div>';
    kutu.innerHTML = `<div class="rounded-lg border border-white/10 bg-white/5 p-2.5 text-[11px] text-gray-300">
      ${m.pageCount || 0} sayfa, ${sayi(m.edgeCount)} ic bağlantı ·
      ${grafikSatiri}
      ${m.duplicateClusterCount || 0} kopya grubu · ${m.cannibalizationCount || 0} cakisan sorgu
      ${uyari}
      <div class="mt-1 text-gray-500">Site grafiği tek bir puan üretmez; bulgular sayilabilir.</div>
    </div>`;
  } catch (err) {
    if (kutu) kutu.innerHTML = `<div class="text-[11px] text-red-300">${esc(err.message || 'Çıkarılamadı.')}</div>`;
  }
}

async function studioDokumanEkle(tid) {
  const adres = prompt('Eklenecek sayfanin tam adresi:');
  if (!adres) return;
  try {
    await api(`/api/v1/studio/${encodeURIComponent(tid)}/documents`, {
      method: 'POST',
      body: { documents: [{ canonicalUrl: adres }] },
    });
    toast('Sayfa eklendi.', 'ok');
    studioDokumanlar(tid);
  } catch (err) {
    toast(err.message || 'Sayfa eklenemedi.', 'error');
  }
}

// ───────────────────────── Doküman detayi ─────────────────────────

async function studioDokumanAc(tid, documentId) {
  if (studioKirliMi() && !confirm('Kaydedilmemiş değişiklikleriniz var. Yine de başka sayfaya geçilsin mi?')) return;

  studioDurum.tenantId = tid;
  studioDurum.documentId = documentId;

  const kap = document.getElementById('studio-detail');
  if (!kap) return;
  kap.innerHTML = studioYukleniyor(6);
  kap.scrollIntoView({ behavior: 'smooth', block: 'start' });

  try {
    const [detay, hedefler] = await Promise.all([
      api(`/api/v1/studio/${encodeURIComponent(tid)}/documents/${encodeURIComponent(documentId)}`),
      api(`/api/v1/studio/${encodeURIComponent(tid)}/targets`).catch(() => ({ targets: [] })),
    ]);
    studioDurum.hedefler = hedefler.targets || [];
    studioDetayCiz(tid, detay);
  } catch (err) {
    kap.innerHTML = studioHataDurumu(err.message || 'Bilinmeyen hata', 'studio-detail-retry');
    document.getElementById('studio-detail-retry')?.addEventListener('click', () => studioDokumanAc(tid, documentId));
  }
}

function studioDetayCiz(tid, detay) {
  const kap = document.getElementById('studio-detail');
  const doc = detay.document;
  const live = detay.liveConfiguration || {};
  const analiz = detay.analysis;
  const revisions = detay.revisions || [];
  const deployments = detay.deployments || [];
  studioDurum.sonRevision = revisions[0] || null;

  const bulgular = Array.isArray(analiz?.findings) ? analiz.findings : [];

  kap.innerHTML = `
    <div class="card space-y-4">
      <div class="flex flex-wrap items-start justify-between gap-3">
        <div class="min-w-0">
          <div class="text-sm font-semibold text-white truncate">${esc(doc.title || doc.canonicalUrl)}</div>
          <a href="${esc(doc.canonicalUrl)}" target="_blank" rel="noopener noreferrer" class="text-[11px] text-cyan-300 hover:underline break-all">${esc(doc.canonicalUrl)}</a>
        </div>
        <div class="flex flex-wrap items-center gap-2">
          ${studioRevisionRozeti(studioDurum.sonRevision)}
          ${studioDagitimRozeti(deployments[0])}
        </div>
      </div>

      ${analiz?.degraded ? `<div class="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-200" role="status">
        Bu sayfanin analizi EKSİK tamamlandı (${esc(analiz.degradedReason || 'bilinmeyen')}). Puan güvenilir değil.
      </div>` : ''}

      ${bulgular.length ? `<div>
        <div class="tiny st-etiket mb-2">Tespit edilen bulgular</div>
        <div class="space-y-1.5">
          ${bulgular.slice(0, 8).map((f) => `<div class="rounded-lg border border-white/5 bg-white/5 p-2.5">
            <div class="text-xs text-white">${esc(f.message)}</div>
            ${f.suggestion ? `<div class="text-[10px] text-gray-400 mt-0.5">Öneri: ${esc(f.suggestion)}</div>` : ''}
          </div>`).join('')}
        </div>
      </div>` : ''}

      <!-- Sekmeler -->
      <div role="tablist" aria-label="Studio bolumleri" class="flex flex-wrap gap-1 border-b border-white/10">
        ${[['arama', 'Arama görünümü'], ['sosyal', 'Sosyal medya'], ['schema', 'Schema'], ['writer', 'AI Writer'], ['dağıtım', 'Dağıtım']]
          .map(([id, ad], i) => `<button role="tab" id="st-tab-${id}" aria-controls="st-panel-${id}" aria-selected="${i === 0}"
            class="st-tab rounded-t-lg px-3 py-1.5 text-xs ${i === 0 ? 'bg-white/10 text-white' : 'text-gray-400 hover:text-white'}"
            data-st-tab="${id}">${ad}</button>`).join('')}
      </div>

      <div id="st-panel-arama" role="tabpanel" aria-labelledby="st-tab-arama" class="st-panel space-y-3">
        ${studioAramaFormu(live)}
      </div>
      <div id="st-panel-sosyal" role="tabpanel" aria-labelledby="st-tab-sosyal" class="st-panel space-y-3 hidden">
        ${studioSosyalFormu(live)}
      </div>
      <div id="st-panel-schema" role="tabpanel" aria-labelledby="st-tab-schema" class="st-panel space-y-3 hidden">
        ${studioSchemaFormu(live, detay.schemaSuggestion)}
      </div>
      <div id="st-panel-writer" role="tabpanel" aria-labelledby="st-tab-writer" class="st-panel space-y-3 hidden">
        ${studioWriterPaneli()}
      </div>
      <div id="st-panel-dagitim" role="tabpanel" aria-labelledby="st-tab-dağıtım" class="st-panel space-y-3 hidden">
        ${studioDagitimPaneli(deployments)}
      </div>

      <div id="st-diff" class="hidden"></div>

      <div class="flex flex-wrap items-center gap-2 border-t border-white/10 pt-3">
        <button id="st-kaydet" class="btn btn-ink">Revision oluştur</button>
        <button id="st-analiz" class="btn btn-ghost-d">Yeniden analiz et</button>
        <span id="st-kirli" class="text-[10px] text-amber-300 hidden">Kaydedilmemiş değişiklik var</span>
      </div>
    </div>`;

  studioDurum.temizForm = JSON.stringify(studioFormOku());
  studioOlaylariBagla(tid, doc.id);
}

function studioAramaFormu(live) {
  const t = live.title || '';
  const d = live.metaDescription || '';
  return `
    <div class="grid gap-3 lg:grid-cols-2">
      <div class="space-y-3">
        <label class="block">
          <span class="tiny">SEO başlığı <span class="text-gray-600">· arama sonucunda görünen başlık</span></span>
          <input id="st-title" type="text" value="${esc(t)}" class="mt-1 field">
          <span id="st-title-sayac" class="mt-1 block">${studioSayacRozeti([...t].length, 30, 60)}</span>
        </label>
        <label class="block">
          <span class="tiny">Meta açıklaması <span class="text-gray-600">· arama sonucundaki iki satırlık özet</span></span>
          <textarea id="st-desc" rows="3" class="mt-1 field">${esc(d)}</textarea>
          <span id="st-desc-sayac" class="mt-1 block">${studioSayacRozeti([...d].length, 70, 155)}</span>
        </label>
        <label class="block">
          <span class="tiny">Kanonik adres <span class="text-gray-600">· aynı içerik birden fazla adreste varsa asıl olan</span></span>
          <input id="st-canonical" type="url" value="${esc(live.canonicalUrl || '')}" class="mt-1 field">
        </label>
        <div class="flex flex-wrap gap-4">
          <label class="inline-flex items-center gap-2 text-xs text-gray-300">
            <input id="st-index" type="checkbox" ${live.robotsIndex === false ? '' : 'checked'} class="rounded border-white/20 bg-black/30">
            Arama motorları dizine alsın <span class="text-gray-600">(index)</span>
          </label>
          <label class="inline-flex items-center gap-2 text-xs text-gray-300">
            <input id="st-follow" type="checkbox" ${live.robotsFollow === false ? '' : 'checked'} class="rounded border-white/20 bg-black/30">
            Bağlantıları izlesin <span class="text-gray-600">(follow)</span>
          </label>
        </div>
      </div>

      <div>
        <div class="tiny st-etiket mb-2">Arama sonucu önizlemesi</div>
        <div class="st-serp">
          <div id="st-preview-url" class="text-[11px] text-[#4d5156] truncate">${esc(live.canonicalUrl || '')}</div>
          <div id="st-preview-title" class="text-[15px] leading-snug text-[#1a0dab] truncate">${esc(t || 'Başlık girilmedi')}</div>
          <div id="st-preview-desc" class="text-[12px] leading-snug text-[#4d5156] line-clamp-2">${esc(d || 'Meta açıklaması girilmedi.')}</div>
        </div>
        <div class="mt-2 text-[10px] text-gray-500">Önizleme yaklasiktir; arama motorları başlığı kendi kurallarina göre degistirebilir.</div>
      </div>
    </div>`;
}

function studioSosyalFormu(live) {
  const kartlar = ['summary', 'summary_large_image', 'app', 'player'];
  return `
    <div class="grid gap-3 lg:grid-cols-2">
      <div class="space-y-3">
        <label class="block">
          <span class="tiny">Paylasim başlığı <span class="text-gray-600">· Open Graph</span></span>
          <input id="st-og-title" type="text" value="${esc(live.ogTitle || '')}" class="mt-1 field">
        </label>
        <label class="block">
          <span class="tiny">Paylasim açıklaması</span>
          <textarea id="st-og-desc" rows="2" class="mt-1 field">${esc(live.ogDescription || '')}</textarea>
        </label>
        <label class="block">
          <span class="tiny">Paylasim görseli (adres)</span>
          <input id="st-og-image" type="url" value="${esc(live.ogImageUrl || '')}" class="mt-1 field">
        </label>
        <label class="block">
          <span class="tiny">Kart turu <span class="text-gray-600">· X/Twitter</span></span>
          <select id="st-twitter" class="mt-1 field">
            <option value="">Seçilmedi</option>
            ${kartlar.map((k) => `<option value="${k}"${live.twitterCard === k ? ' selected' : ''}>${k}</option>`).join('')}
          </select>
        </label>
      </div>
      <div>
        <div class="tiny st-etiket mb-2">Paylasim önizlemesi</div>
        <div class="overflow-hidden rounded-xl border border-white/10 bg-black/30">
          <div id="st-og-preview-img" class="aspect-[1.91/1] bg-white/5 bg-cover bg-center"${studioArkaplanStili(live.ogImageUrl)}></div>
          <div class="p-3">
            <div id="st-og-preview-title" class="text-sm text-white truncate">${esc(live.ogTitle || 'Başlık yok')}</div>
            <div id="st-og-preview-desc" class="text-[11px] text-gray-400 line-clamp-2">${esc(live.ogDescription || '')}</div>
          </div>
        </div>
      </div>
    </div>`;
}

function studioSchemaFormu(live, öneri) {
  const mevcut = live.schemaJson ? JSON.stringify(live.schemaJson, null, 2) : '';
  return `
    <div class="space-y-3">
      ${öneri ? `<div class="rounded-lg border border-white/10 bg-white/5 p-2.5 text-[11px]">
        <span class="text-gray-400">Bu sayfa için önerilen tip:</span>
        <span class="text-white font-semibold">${esc(öneri.type)}</span>
        <span class="text-gray-500">· guven %${Math.round((öneri.confidence || 0) * 100)}</span>
        <div class="mt-0.5 text-gray-500">${esc(öneri.reason || '')} Bu bir TAHMIN; dogrusunu siz secersiniz.</div>
      </div>` : ''}
      <div class="flex flex-wrap items-center gap-2">
        <span class="tiny">Şablon ekle:</span>
        ${['Article', 'WebPage', 'FAQPage', 'HowTo', 'Product', 'LocalBusiness']
          .map((t) => `<button data-st-schema="${t}" class="btn btn-ghost-d st-btn-mini">${t}</button>`).join('')}
      </div>
      <label class="block">
        <span class="tiny">JSON-LD <span class="text-gray-600">· yapılandırılmış veri</span></span>
        <textarea id="st-schema" rows="12" spellcheck="false" class="mt-1 field st-mono">${esc(mevcut)}</textarea>
      </label>
      <div id="st-schema-sonuc" class="text-xs"></div>
      <div class="tiny">Geçersiz schema ile revision ONAYLANAMAZ. Boş bırakabilirsiniz.</div>
    </div>`;
}

function studioWriterPaneli() {
  const gorevler = [
    ['TITLE_META', 'Başlık ve meta üret'],
    ['INTRO', 'Giris paragrafi yaz'],
    ['SECTION', 'Yeni bolum yaz'],
    ['FAQ', 'Sik sorulanlar üret'],
    ['EXPAND', 'İçeriği genislet'],
    ['REWRITE', 'Kontrollu yeniden yaz'],
    ['INTERNAL_LINKS', 'Ic bağlantı oner'],
  ];
  return `
    <div class="space-y-3">
      <div class="rounded-lg border border-violet-500/20 bg-violet-500/5 p-3 text-[11px] text-violet-200">
        AI Writer'in urettigi her metin TASLAK olarak kaydedilir, marka dogrulamasindan gecer ve
        siz onaylamadan hiçbir yere yayınlanmaz.
      </div>
      <div class="flex flex-wrap gap-2">
        ${gorevler.map(([id, ad]) => `<button data-st-writer="${id}" class="btn btn-ghost-d">${ad}</button>`).join('')}
      </div>
      <div id="st-writer-sonuc"></div>
    </div>`;
}

function studioDagitimPaneli(deployments) {
  const hedefler = studioDurum.hedefler;
  return `
    <div class="space-y-3">
      <div class="flex flex-wrap items-end gap-2">
        <label class="block">
          <span class="tiny">Dağıtım hedefi</span>
          <select id="st-hedef" class="mt-1 field">
            ${hedefler.length
              ? hedefler.map((h) => `<option value="${esc(h.id)}">${esc(h.label)} (${esc(h.connectorType)})</option>`).join('')
              : '<option value="">Hedef tanımlanmadı</option>'}
          </select>
        </label>
        <button id="st-onizle" class="btn btn-ghost-d">Onizle</button>
        <button id="st-teslim" class="btn btn-ink">Hedefe teslim et</button>
      </div>
      <div class="tiny">
        Teslim, iceriginizin sayfada göründüğü anlamina gelmez. Teslimden sonra "Canlıda doğrula"
        adimi sayfayi bağımsız olarak ceker ve alanları karsilastirir.
      </div>

      ${deployments.length ? `<div class="space-y-2">
        <div class="tiny st-etiket">Dağıtım geçmişi</div>
        ${deployments.slice(0, 8).map((d) => `<div class="rounded-lg border border-white/5 bg-white/5 p-2.5">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div class="tiny">${esc(d.connectorType)} · ${esc(studioTarih(d.createdAt))}</div>
            ${studioDagitimRozeti(d)}
          </div>
          ${d.failureReason ? `<div class="mt-1 text-[10px] text-red-300">${esc(d.failureReason)}</div>` : ''}
          <div class="mt-2 flex flex-wrap gap-1.5">
            ${d.state === 'DELIVERED' ? `<button data-st-dogrula="${esc(d.id)}" class="chip">Canlıda doğrula</button>` : ''}
            ${d.state === 'LIVE' ? `<button data-st-etki="${esc(d.id)}" class="chip">Etkiyi olc</button>` : ''}
            ${['DELIVERED', 'LIVE', 'VERIFIED'].includes(d.state) ? `<button data-st-geri="${esc(d.id)}" class="chip st-uyar">Geri al</button>` : ''}
          </div>
        </div>`).join('')}
      </div>` : '<div class="tiny">Bu sayfa için henüz dağıtım yok.</div>'}
    </div>`;
}

// ───────────────────────── Olaylar ─────────────────────────

function studioOlaylariBagla(tid, documentId) {
  const kap = document.getElementById('studio-detail');
  if (!kap) return;

  // Sekmeler (klavye ile de gezilebilir: dugmeler zaten odaklanabilir).
  kap.querySelectorAll('[data-st-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const hedef = btn.getAttribute('data-st-tab');
      kap.querySelectorAll('.st-tab').forEach((b) => {
        const aktif = b.getAttribute('data-st-tab') === hedef;
        b.setAttribute('aria-selected', String(aktif));
        b.classList.toggle('bg-white/10', aktif);
        b.classList.toggle('text-white', aktif);
        b.classList.toggle('text-gray-400', !aktif);
      });
      kap.querySelectorAll('.st-panel').forEach((p) => {
        p.classList.toggle('hidden', p.id !== `st-panel-${hedef}`);
      });
    });
  });

  // Canlı önizleme + sayaclar.
  const baglaCanli = (id, isle) => document.getElementById(id)?.addEventListener('input', isle);
  baglaCanli('st-title', () => {
    const v = document.getElementById('st-title').value;
    document.getElementById('st-preview-title').textContent = v || 'Başlık girilmedi';
    document.getElementById('st-title-sayac').innerHTML = studioSayacRozeti([...v].length, 30, 60);
    studioKirliGoster();
  });
  baglaCanli('st-desc', () => {
    const v = document.getElementById('st-desc').value;
    document.getElementById('st-preview-desc').textContent = v || 'Meta açıklaması girilmedi.';
    document.getElementById('st-desc-sayac').innerHTML = studioSayacRozeti([...v].length, 70, 155);
    studioKirliGoster();
  });
  baglaCanli('st-canonical', () => {
    document.getElementById('st-preview-url').textContent = document.getElementById('st-canonical').value;
    studioKirliGoster();
  });
  ['st-og-title', 'st-og-desc', 'st-og-image', 'st-schema'].forEach((id) => baglaCanli(id, studioKirliGoster));
  ['st-index', 'st-follow', 'st-twitter'].forEach((id) => {
    document.getElementById(id)?.addEventListener('change', studioKirliGoster);
  });

  /* Schema sablonlari: SUNUCUDAN aliniyor.
     ⚠️ Panelde elle `{'@context','@type'}` uretmek zorunlu alanları ATLIYORDU
        ve kullanıcı "şablon aldim" sanip dogrulamadan gecemeyen bir schema ile
        kaliyordu. Sablonun tek kaynagi sunucudaki REQUIRED_FIELDS listesi. */
  kap.querySelectorAll('[data-st-schema]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const tip = btn.getAttribute('data-st-schema');
      const alan = document.getElementById('st-schema');
      if (alan.value.trim() && !confirm('Mevcut schema degistirilsin mi?')) return;
      try {
        const { template } = await api(`/api/v1/studio/${encodeURIComponent(tid)}/schema/template/${encodeURIComponent(tip)}`);
        alan.value = JSON.stringify(template, null, 2);
        studioKirliGoster();
        studioSchemaDogrula(tid);
      } catch (err) {
        toast(err.message || 'Şablon alınamadı.', 'error');
      }
    });
  });

  // Schema alani odaktan cikinca doğrula (her tus vurusunda değil).
  document.getElementById('st-schema')?.addEventListener('blur', () => studioSchemaDogrula(tid));

  document.getElementById('st-kaydet')?.addEventListener('click', () => studioRevisionOlustur(tid, documentId));
  document.getElementById('st-analiz')?.addEventListener('click', () => studioAnalizEt(tid, documentId));
  document.getElementById('st-onizle')?.addEventListener('click', () => studioOnizle(tid));
  document.getElementById('st-teslim')?.addEventListener('click', () => studioTeslimEt(tid));

  kap.querySelectorAll('[data-st-writer]').forEach((btn) => {
    btn.addEventListener('click', () => studioAiUret(tid, documentId, btn.getAttribute('data-st-writer')));
  });
  kap.querySelectorAll('[data-st-dogrula]').forEach((btn) => {
    btn.addEventListener('click', () => studioCanliDogrula(tid, btn.getAttribute('data-st-dogrula')));
  });
  kap.querySelectorAll('[data-st-etki]').forEach((btn) => {
    btn.addEventListener('click', () => studioEtkiOlc(tid, btn.getAttribute('data-st-etki')));
  });
  kap.querySelectorAll('[data-st-geri]').forEach((btn) => {
    btn.addEventListener('click', () => studioGeriAl(tid, btn.getAttribute('data-st-geri')));
  });
}

function studioKirliGoster() {
  const el = document.getElementById('st-kirli');
  if (el) el.classList.toggle('hidden', !studioKirliMi());
}

/**
 * Schema alanini sunucuda dogrular ve sonucu gosterir.
 *
 * ⚠️ ENGELLEYEN ve UYARI ayri gosteriliyor: geçersiz schema onayi ENGELLER,
 *    önerilen alan eksikligi ENGELLEMEZ. Ikisini ayni renkte gostermek,
 *    kullaniciyi engellemeyen bir uyari yüzünden ugrastirirdi.
 */
async function studioSchemaDogrula(tid) {
  const alan = document.getElementById('st-schema');
  const kutu = document.getElementById('st-schema-sonuc');
  if (!alan || !kutu) return;

  const ham = alan.value.trim();
  if (!ham) { kutu.innerHTML = '<span class="text-gray-500">Schema bos (bu bir hata değil).</span>'; return; }

  let govde;
  try { govde = JSON.parse(ham); }
  catch {
    kutu.innerHTML = '<span class="text-red-300">Geçerli JSON değil. Bu haliyle revision ONAYLANAMAZ.</span>';
    return;
  }

  try {
    const sonuc = await api(`/api/v1/studio/${encodeURIComponent(tid)}/schema/validate`, {
      method: 'POST', body: { schemaJson: govde },
    });
    const engelleyen = (sonuc.issues || []).filter((i) => i.severity === 'error');
    const uyarilar = (sonuc.issues || []).filter((i) => i.severity !== 'error');

    kutu.innerHTML = `
      <div class="${sonuc.valid ? 'text-emerald-300' : 'text-red-300'} font-semibold">
        ${sonuc.valid ? 'Schema geçerli' : `Schema geçersiz (${engelleyen.length} engelleyici)`}
        ${sonuc.types?.length ? `<span class="text-gray-500 font-normal">· ${sonuc.types.map(esc).join(', ')}</span>` : ''}
      </div>
      ${engelleyen.map((i) => `<div class="text-red-300">${esc(i.message)}</div>`).join('')}
      ${uyarilar.map((i) => `<div class="text-amber-300">${esc(i.message)}</div>`).join('')}
      ${!sonuc.valid ? '<div class="text-gray-500 mt-1">Geçersiz schema ile revision onaylanamaz.</div>' : ''}`;
  } catch (err) {
    kutu.innerHTML = `<span class="text-gray-400">Dogrulanamadi: ${esc(err.message || '')}</span>`;
  }
}

// ───────────────────────── Islemler ─────────────────────────

async function studioRevisionOlustur(tid, documentId) {
  const form = studioFormOku();
  let schemaJson = null;
  if (form.schemaJson) {
    try { schemaJson = JSON.parse(form.schemaJson); }
    catch { toast('Schema geçerli JSON değil.', 'error'); return; }
  }

  try {
    const { revision, validation } = await api(
      `/api/v1/studio/${encodeURIComponent(tid)}/documents/${encodeURIComponent(documentId)}/revisions`,
      { method: 'POST', body: { seo: { ...form, schemaJson } } }
    );
    /* ⚠️⚠️ GONDERILEN ANLIK GORUNTU YAZILIYOR, DOM'DAN TAZE OKUMA DEGIL.
       Burada `studioFormOku()` ikinci kez cagriliyordu ve arada bir `await`
       var: istek ucarken kullanicinin yazdigi metin de "kaydedilmis" sayiliyor,
       `beforeunload` uyarisi cikmiyor, sekme kapaninca son cumle sessizce
       gidiyordu; sunucudaki revision ise onu zaten icermiyor. Dogru referans
       985. satirda alinan `form`: uca giden govde ile karsilastirma tabani ayni
       olmak zorunda. */
    studioDurum.temizForm = JSON.stringify(form);
    studioKirliGoster();
    studioDogrulamaGoster(validation);
    if (validation?.passed) {
      toast('Revision oluşturuldu ve doğrulamayı geçti.', 'ok');
      studioIncelemeAkisi(tid, revision.id);
    } else {
      toast('Revision oluşturuldu ama doğrulamayı GEÇEMEDİ.', 'info');
    }
  } catch (err) {
    toast(err.message || 'Revision oluşturulamadı.', 'error');
  }
}

/** Doğrulama bulgularini gosterir. Engelleyen ve uyari AYRI. */
function studioDogrulamaGoster(validation) {
  const kap = document.getElementById('st-diff');
  if (!kap || !validation) return;
  const engelleyen = (validation.issues || []).filter((i) => i.severity === 'error');
  const uyarilar = (validation.issues || []).filter((i) => i.severity !== 'error');

  kap.classList.remove('hidden');
  kap.innerHTML = `
    <div class="rounded-xl border ${engelleyen.length ? 'border-red-500/30 bg-red-500/5' : 'st-not st-not-ok'} p-3">
      <div class="text-xs font-semibold ${engelleyen.length ? 'text-red-200' : 'text-emerald-200'}">
        ${engelleyen.length ? `Doğrulama başarısız (${engelleyen.length} engelleyici bulgu)` : 'Doğrulama geçti'}
      </div>
      ${engelleyen.length ? `<ul class="mt-2 space-y-1">
        ${engelleyen.map((i) => `<li class="text-[11px] text-red-300">${esc(i.message)}</li>`).join('')}
      </ul>` : ''}
      ${uyarilar.length ? `<ul class="mt-2 space-y-1">
        ${uyarilar.map((i) => `<li class="text-[11px] text-amber-300">${esc(i.message)}</li>`).join('')}
      </ul>` : ''}
    </div>`;
}

/** Onaya goturen akis: önce/sonra farkı, sonra incele ve onayla. */
async function studioIncelemeAkisi(tid, revisionId) {
  try {
    const { diff, scorePreview } = await api(`/api/v1/studio/${encodeURIComponent(tid)}/revisions/${encodeURIComponent(revisionId)}`);
    const kap = document.getElementById('st-diff');
    if (!kap) return;

    /* ⚠️⚠️ KUTUYU BURADA ACIYORUZ (08-17 hata duzeltmesi). `#st-diff` varsayilan
       olarak `hidden`; onu kaldiran tek yer `studioDogrulamaGoster`di. AI Writer
       yolunda dogrulamaSonucu GECTIGINDE o fonksiyon cagrilmiyordu, dolayisiyla fark
       ve "Onayla" dugmesi DOM'a giriyor ama GORUNMUYORDU. Iceriği ekleyen
       fonksiyon gorunurlugu de garanti etmeli.
       ⚠️ Önceki blok da siliniyor: `insertAdjacentHTML` ust uste eklediginden
          ikinci calistirmada iki tane "Onayla" dugmesi olusuyordu. */
    kap.classList.remove('hidden');
    kap.querySelector('[data-st-diff-blok]')?.remove();

    const temel = { live: 'canlı sayfa', previous_revision: 'önceki revision', empty: 'bos' }[diff.baseline] || diff.baseline;
    const satirlar = (diff.changes || []).map((c) => `
      <div class="rounded-lg border border-white/5 bg-white/5 p-2">
        <div class="text-[10px] uppercase tracking-wide text-gray-500">${esc(c.field)}</div>
        <div class="mt-1 grid gap-1 sm:grid-cols-2">
          <div class="rounded bg-red-500/10 px-2 py-1 text-[11px] text-red-200 break-words"><span class="text-red-400/70">önce:</span> ${esc(String(c.before ?? '(bos)').slice(0, 300))}</div>
          <div class="rounded bg-emerald-500/10 px-2 py-1 text-[11px] text-emerald-200 break-words"><span class="text-emerald-400/70">sonra:</span> ${esc(String(c.after ?? '(bos)').slice(0, 300))}</div>
        </div>
      </div>`).join('');

    kap.insertAdjacentHTML('beforeend', `
      <div data-st-diff-blok class="mt-3 rounded-xl border border-white/10 bg-white/5 p-3">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div class="text-xs font-semibold text-white">Önce/sonra farkı <span class="text-gray-500 font-normal">· karsilastirma temeli: ${esc(temel)}</span></div>
          ${typeof scorePreview?.scoreDelta === 'number'
            ? `<span class="text-[11px] ${scorePreview.scoreDelta >= 0 ? 'text-emerald-300' : 'text-red-300'}">Puan ${scorePreview.scoreDelta >= 0 ? '+' : ''}${scorePreview.scoreDelta}</span>`
            : ''}
        </div>
        ${satirlar || '<div class="mt-2 text-[11px] text-gray-500">Değişiklik yok.</div>'}
        ${(scorePreview?.introduced || []).length
          ? `<div class="mt-2 text-[11px] text-amber-300">Bu değişiklik yeni sorun getiriyor: ${(scorePreview.introduced).map(esc).join(', ')}</div>`
          : ''}
        <div class="mt-3 flex flex-wrap gap-2">
          <button id="st-incele" class="btn btn-ghost-d">Incelemeye gonder</button>
          <button id="st-onayla" class="btn btn-ink">Onayla</button>
        </div>
      </div>`);

    document.getElementById('st-incele')?.addEventListener('click', async () => {
      try {
        await api(`/api/v1/studio/${encodeURIComponent(tid)}/revisions/${encodeURIComponent(revisionId)}/submit`, { method: 'POST' });
        toast('Revision incelemeye gonderildi.', 'ok');
      } catch (err) { toast(err.message || 'Gonderilemedi.', 'error'); }
    });
    document.getElementById('st-onayla')?.addEventListener('click', async () => {
      try {
        await api(`/api/v1/studio/${encodeURIComponent(tid)}/revisions/${encodeURIComponent(revisionId)}/approve`, { method: 'POST' });
        toast('Revision onaylandı. Dağıtım için hedef seçin.', 'ok');
        studioDokumanAc(tid, studioDurum.documentId);
      } catch (err) { toast(err.message || 'Onaylanamadı.', 'error'); }
    });
  } catch (err) {
    toast(err.message || 'Fark alınamadı.', 'error');
  }
}

async function studioAnalizEt(tid, documentId) {
  toast('Sayfa analiz ediliyor...', 'info');
  try {
    const { analysis, degraded, degradedReason } = await api(
      `/api/v1/studio/${encodeURIComponent(tid)}/documents/${encodeURIComponent(documentId)}/analyze`,
      { method: 'POST' }
    );
    if (degraded) toast(`Analiz EKSİK tamamlandı (${degradedReason}). Sonuç güvenilir değil.`, 'info');
    else toast(`Analiz tamamlandi. Puan: ${analysis.score}`, 'ok');
    studioDokumanAc(tid, documentId);
  } catch (err) {
    toast(err.message || 'Analiz başarısız.', 'error');
  }
}

/**
 * AI uretimini KUYRUGA alir ve sonucu bekler.
 *
 * ⚠️⚠️ UC ARTIK 202 DONUYOR, revision DEGIL. Üretim istek icinde değil
 *    kuyrukta çalışıyor (gerekce controllers/studioController.js icinde:
 *    LLM zaman asiminda kullanıcı tekrar basip IKINCI fatura yazdiriyordu).
 *    Panel bu yuzden "kuyruga alındı" diyor ve revision listesini yoklayarak
 *    sonucu yakaliyor.
 *
 * ⚠️ YOKLAMA SINIRLI: 20 tur x 3 sn = 60 sn. Sonsuz yoklama, sekmeyi acik
 *    birakan kullanicida sonsuza dek istek uretirdi. Sure dolunca "hazır
 *    oldugunda listede gorunecek" diyoruz; is kuyrukta yasamaya devam ediyor.
 */
async function studioAiUret(tid, documentId, task) {
  /* ⚠️⚠️ NESIL KORUMASI (08-17 hata duzeltmesi). Bu dongu 60 saniye boyunca
     (20 tur x 3 sn) çalışıyor ve bittiginde `#st-diff` kabini TAZE arayip
     iceriye "Onayla" dugmesi basiyor. Kullanıcı bu sure icinde BASKA bir
     dokumana gecerse o kap artik YENI dokumanin kabi oluyordu: A sayfasinin
     farkı ve onay dugmesi B sayfasinin ekranina basiliyor, dinleyici de A'nin
     revision'ini onayliyordu. Yani kullanıcı B'ye bakarken A'yi dağıtım
     kapisindan geciriyordu; yanlış sayfa yayina aliniyordu.
     Ayrica `kap` yeniden cizim sonrası DOM'dan kopmus bir dugum oldugu için
     "Üretilen taslak" kutusu hiçbir yere yazilmiyor, üretim kullanıcı için
     sessizce kayboluyordu.
     Cozum, panelin tarama dongusunde (`runScan`) zaten kullanilan kalip:
     her turda neslin ve acik dokumanin hala ayni oldugunu doğrula. */
  const nesil = ++studioAiNesil;
  const gecerliMi = () => nesil === studioAiNesil && studioDurum.documentId === documentId;

  const kap = document.getElementById('st-writer-sonuc');
  if (kap) kap.innerHTML = studioYukleniyor(2);

  // Üretim oncesi en yuksek revision numarasi: yenisini bundan ayirt edecegiz.
  let oncekiEnYuksek = 0;
  try {
    const { revisions } = await api(`/api/v1/studio/${encodeURIComponent(tid)}/documents/${encodeURIComponent(documentId)}`);
    oncekiEnYuksek = (revisions || []).reduce((m, r) => Math.max(m, r.revisionNumber || 0), 0);
  } catch { /* okunamazsa 0 ile devam; en kotu ihtimalle mevcut revision"i gosteririz */ }

  let izleyiciId = null;
  try {
    const kuyruk = await api(
      `/api/v1/studio/${encodeURIComponent(tid)}/documents/${encodeURIComponent(documentId)}/ai-draft`,
      { method: 'POST', body: { task } }
    );
    izleyiciId = kuyruk?.trackerId || null;
  } catch (err) {
    if (kap) kap.innerHTML = '';
    toast(err.message || 'Üretim kuyruga alınamadı.', 'error');
    return;
  }

  if (kap) {
    kap.innerHTML = `<div class="rounded-xl border border-white/10 bg-white/5 p-3 text-xs text-gray-300" aria-busy="true" aria-live="polite">
      Icerik üretiliyor... Bu işlem yapay zeka çağrısı içerdiği için yarim dakikayi bulabilir.
    </div>`;
  }

  for (let tip = 0; tip < 20; tip += 1) {
    await new Promise((r) => setTimeout(r, 3000));
    // ⚠️ Kullanıcı başka bir dokumana ya da siteye gectiyse SESSIZCE cik.
    if (!gecerliMi()) return;
    let detay;
    try {
      detay = await api(`/api/v1/studio/${encodeURIComponent(tid)}/documents/${encodeURIComponent(documentId)}`);
    } catch { continue; }

    const yeni = (detay.revisions || []).find((r) => (r.revisionNumber || 0) > oncekiEnYuksek);
    if (!yeni) {
      /* ⚠️⚠️ ISIN DURUMUNU DA SORUYORUZ (08-17 hata duzeltmesi). Eskiden yalnız
         revision listesi yoklaniyordu; is kota dolu diye ATLANIRSA kuyrukta
         `{skipped}` ile BASARIYLA bitiyor ve yeni revision HIC olusmuyor. Panel
         20 tip boyunca bosa bakip "Üretim hala sürüyor" yaziyordu: asla
         gorunmeyecek bir sey için. Kullanıcı kotasinin doldugunu bu ekranda hic
         ogrenemiyordu. Izleyici kaydinda `skipCode` ve `skipReason` ZATEN
         yaziliydi, panel onlari hic okumuyordu. */
      if (izleyiciId) {
        try {
          const { job } = await api(`/api/v1/studio/${encodeURIComponent(tid)}/jobs/${encodeURIComponent(izleyiciId)}`);
          /* ⚠️⚠️ `PAUSED` DA SONLANDIRICI (08-17 hata düzeltmesi). Devre kesici
             üç ardışık altyapı hatasında bir saatliğine açılıyor ve o saatteki
             işler DLQ'ya park edilip izleyici `PAUSED` yazılıyor. Panel üç
             durumdan yalnız ikisini okuyordu, yani döngü boşa dönüp sonunda
             "iş hâlâ kuyrukta olabilir, birazdan yenileyin" diyordu. İş kuyrukta
             DEĞİL, DLQ'da. Olmayanı oluyor gibi göstermek bu depoda tekrarlayan
             bir sınıf. */
          if (job && (job.status === 'SKIPPED' || job.status === 'FAILED' || job.status === 'PAUSED')) {
            if (!gecerliMi()) return;
            const sebep = job.skipReason
              || (job.status === 'SKIPPED' ? 'İşlem atlandı.'
                : job.status === 'PAUSED' ? 'Bu is geçici bir sağlayıcı arızası yüzünden duraklatıldı; operatöre bildirildi.'
                : 'Üretim başarısız oldu.');
            if (kap) {
              kap.innerHTML = `<div class="rounded-xl border border-amber-500/20 bg-amber-500/5 p-3 text-xs text-amber-200">
                ${esc(sebep)}
              </div>`;
            }
            toast(sebep, 'error');
            return;
          }
        } catch { /* izleyici okunamadı: dongu revision beklemeye devam etsin */ }
      }
      continue;
    }

    if (kap) {
      kap.innerHTML = `
        <div class="card">
          <div class="flex items-center justify-between gap-2">
            <div class="text-xs font-semibold text-white">Üretilen taslak</div>
            ${studioRevisionRozeti(yeni)}
          </div>
          ${yeni.rationale ? `<div class="mt-2 text-[11px] text-gray-400"><span class="text-gray-500">Neden:</span> ${esc(yeni.rationale)}</div>` : ''}
          ${yeni.seo?.title ? `<div class="mt-2 text-xs text-white">${esc(yeni.seo.title)}</div>` : ''}
          ${yeni.seo?.metaDescription ? `<div class="tiny">${esc(yeni.seo.metaDescription)}</div>` : ''}
        </div>`;
    }

    // ⚠️ Yaziya BASMADAN önce son bir kez doğrula: iki `await` arasinda
    //    kullanıcı doküman degistirmis olabilir.
    if (!gecerliMi()) return;
    if (yeni.validationState === 'PASSED') {
      studioIncelemeAkisi(tid, yeni.id);
    } else {
      /* Doğrulama raporu revision uzerinde duruyor; ayrica cagirmiyoruz. */
      studioDogrulamaGoster(yeni.validationReport ? { issues: yeni.validationReport.issues || [], passed: false } : null);
      toast('Üretilen içerik doğrulamayı geçemedi; incelemeniz gerekiyor.', 'info');
    }
    return;
  }

  if (kap) {
    kap.innerHTML = `<div class="rounded-xl border border-white/10 bg-white/5 p-3 text-xs text-gray-400">
      Uretimin sonucunu bu sure icinde göremedik. Is hala kuyrukta olabilir; sayfayi
      birazdan yenileyip revision listesine bakın.
    </div>`;
  }
}

async function studioOnizle(tid) {
  const revisionId = studioDurum.sonRevision?.id;
  const targetId = document.getElementById('st-hedef')?.value;
  if (!revisionId) { toast('Önce bir revision oluşturun.', 'info'); return; }
  if (!targetId) { toast('Dağıtım hedefi seçin.', 'info'); return; }
  try {
    const { preview } = await api(`/api/v1/studio/${encodeURIComponent(tid)}/revisions/${encodeURIComponent(revisionId)}/preview`,
      { method: 'POST', body: { targetId } });
    const dosyalar = Object.keys(preview.artifacts || {});
    toast(dosyalar.length ? `Önizleme hazır: ${dosyalar.join(', ')}` : 'Önizleme hazır.', 'ok');
  } catch (err) {
    toast(err.message || 'Onizlenemedi.', 'error');
  }
}

async function studioTeslimEt(tid) {
  const revisionId = studioDurum.sonRevision?.id;
  const targetId = document.getElementById('st-hedef')?.value;
  if (!revisionId) { toast('Önce bir revision oluşturun.', 'info'); return; }
  if (!targetId) { toast('Dağıtım hedefi seçin.', 'info'); return; }

  try {
    const sonuc = await api(`/api/v1/studio/${encodeURIComponent(tid)}/revisions/${encodeURIComponent(revisionId)}/deliver`,
      { method: 'POST', body: { targetId } });
    if (sonuc.deployment.state === 'FAILED') {
      toast(`Teslim başarısız: ${sonuc.deployment.failureReason || 'bilinmeyen'}`, 'error');
    } else {
      /* ⚠️ "Yayinlandi" DEMIYORUZ. Teslim edilmis olmak canlıda gorunmek değil. */
      toast('Teslim edildi. Canlıda gorundugunu dogrulamak için "Canlıda doğrula" adimini calistirin.', 'ok');
    }
    if (sonuc.conflicts?.length) {
      toast(`Sitede başka SEO eklentisi aktif: ${sonuc.conflicts.join(', ')}. Okami yinelenen etiket uretmiyor.`, 'info');
    }
    studioDokumanAc(tid, studioDurum.documentId);
  } catch (err) {
    toast(err.message || 'Teslim edilemedi.', 'error');
  }
}

async function studioCanliDogrula(tid, deploymentId) {
  toast('Canlı sayfa çekiliyor...', 'info');
  try {
    const { deployment, verification } = await api(
      `/api/v1/studio/${encodeURIComponent(tid)}/deployments/${encodeURIComponent(deploymentId)}/verify`, { method: 'POST' });
    if (deployment.state === 'LIVE') toast('Canlıda doğrulandı.', 'ok');
    else toast(verification?.note || 'Canlıda doğrulanamadı.', 'info');
    studioDokumanAc(tid, studioDurum.documentId);
  } catch (err) {
    toast(err.message || 'Doğrulanamadı.', 'error');
  }
}

async function studioEtkiOlc(tid, deploymentId) {
  try {
    const { verdict } = await api(
      `/api/v1/studio/${encodeURIComponent(tid)}/deployments/${encodeURIComponent(deploymentId)}/measure-impact`, { method: 'POST' });
    if (!verdict.measured) {
      /* Olculememek bir ARIZA DEGIL; sebebi kullaniciya aynen soyluyoruz. */
      toast(verdict.message || 'Etki ölçülemedi.', 'info');
    } else {
      toast(`Etki ölçüldü: ${verdict.delta >= 0 ? '+' : ''}${verdict.delta} puan (nedensellik iddiası yok).`, 'ok');
    }
    studioDokumanAc(tid, studioDurum.documentId);
  } catch (err) {
    toast(err.message || 'Ölçülemedi.', 'error');
  }
}

async function studioGeriAl(tid, deploymentId) {
  if (!confirm('Bu dağıtım geri alinacak ve önceki bilinen iyi hal hedefe yeniden teslim edilecek. Devam edilsin mi?')) return;
  try {
    await api(`/api/v1/studio/${encodeURIComponent(tid)}/deployments/${encodeURIComponent(deploymentId)}/rollback`,
      { method: 'POST', body: { reason: 'Panelden geri alındı' } });
    toast('Geri alma teslim edildi. Canlıda doğrulamayı unutmayin.', 'ok');
    studioDokumanAc(tid, studioDurum.documentId);
  } catch (err) {
    toast(err.message || 'Geri alınamadı.', 'error');
  }
}

// ═══════════════════════ Marka Profili ═══════════════════════

/* Kilitlenebilir alanlar. Sunucudaki LOCKABLE_FIELDS ile AYNI olmak zorunda;
   ayrisirsa kullanıcı burada kilitler, sunucu 400 doner. */
const STUDIO_KILITLENEBILIR = [
  ['phone', 'Telefon'],
  ['email', 'E-posta'],
  ['address', 'Adres'],
  ['legalName', 'Resmî ad'],
  ['foundingYear', 'Kuruluş yılı'],
  ['warrantyTerms', 'Garanti koşulları'],
  ['deliveryTerms', 'Teslimat koşulları'],
];
/* ⚠️⚠️ `offerings` VE `certifications` LİSTEDEN ÇIKARILDI (08-19). Sunucudaki
   `LOCKABLE_FIELDS` dokuz alandan yediye indi: o ikisinin yer tutucusu yok ve
   liste değerleri bir cümleye deterministik yerleştirilemiyor, yani kilit
   doğrulanamıyordu (uygulanmayan bir kilidi göstermek, olmayan bir korumayı
   satmaktı). Panel listesi güncellenmezse kutular görünmeye devam ediyor ve
   işaretlenince `setLockedFields` HTTP 400 dönüyor: o tenant, kutuları
   temizleyene kadar HİÇBİR kilidi kaydedemiyor.
   ⚠️ Bu iki alan korumasız kalmıyor; kapalı dünya doğrulaması onları zaten
      `BRAND_SERVICE_UNKNOWN` / `BRAND_CERTIFICATION_UNKNOWN` ile kolluyor. */

async function studioMarkaProfili(tid) {
  const kap = document.getElementById('studio-brand');
  if (!kap) return;
  kap.innerHTML = studioYukleniyor(4);

  try {
    const { profile, completeness } = await api(`/api/v1/studio/${encodeURIComponent(tid)}/brand-profile`);
    const p = profile || {};
    /* ⚠️⚠️ DOLULUK OZETI SAVUNMALI OKUNUYOR (08-17). Once `completeness.percent`
       ve `completeness.missing.length` dogrudan okunuyordu; sunucu bu alani
       atlarsa TypeError firliyor ve `catch` blogu marka profilinin TAMAMINI
       "Yüklenemedi" hata kartiyla degistiriyordu. Yani ikincil bir OZET alani
       eksik diye kullanici kendi telefonunu, kilitlerini, hizmetlerini hic
       goremiyordu. Ayni dosyanin KPI satiri bu dersi zaten almisti
       (`marka.completeness?.percent ?? 0`), marka ekrani almamisti. */
    const doluluk = completeness && typeof completeness === 'object' ? completeness : null;
    const eksikAlanlar = Array.isArray(doluluk?.missing) ? doluluk.missing : [];
    const kilitli = Array.isArray(p.lockedFields) ? p.lockedFields : [];
    const liste = (v) => (Array.isArray(v) ? v.join(', ') : '');
    const satirlar = (v) => (Array.isArray(v) ? v.map((x) => `${x.name || ''}${x.price ? ` | ${x.price}` : ''}`).join('\n') : '');

    kap.innerHTML = `
      <div class="card space-y-4">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div class="st-baslik">Marka Profili</div>
            <div class="tiny">AI yalnızca buradaki bilgileri kullanabilir. Burada olmayan bir olguyu YAZAMAZ.</div>
          </div>
          <div class="text-xs ${doluluk == null ? '' : doluluk.percent >= 70 ? 'text-emerald-300' : 'text-amber-300'}">${doluluk == null ? 'Doluluk: henüz hesaplanmadı' : `Doluluk: %${doluluk.percent}`}</div>
        </div>

        ${eksikAlanlar.length ? `<div class="rounded-lg border border-amber-500/20 bg-amber-500/5 p-2.5 text-[11px] text-amber-200">
          Eksik alanlar: ${eksikAlanlar.map(esc).join(', ')}. Eksik bilgi, AI çıktısının reddedilmesine yol açar.
        </div>` : ''}

        <div class="grid gap-3 sm:grid-cols-2">
          ${[
            ['bp-legalName', 'Resmî işletme adı', p.legalName || '', 'text'],
            ['bp-phone', 'Telefon', p.phone || '', 'text'],
            ['bp-email', 'E-posta', p.email || '', 'email'],
            ['bp-address', 'Adres', p.address || '', 'text'],
            ['bp-foundingYear', 'Kuruluş yılı', p.foundingYear || '', 'number'],
          ].map(([id, etiket, deger, tip]) => `<label class="block">
            <span class="tiny">${etiket}</span>
            <input id="${id}" type="${tip}" value="${esc(String(deger))}" class="mt-1 field">
          </label>`).join('')}
          <label class="block">
            <span class="tiny">Hizmet verilen bölgeler <span class="text-gray-600">· virgülle ayırın</span></span>
            <input id="bp-serviceAreas" type="text" value="${esc(liste(p.serviceAreas))}" class="mt-1 field">
          </label>
        </div>

        <label class="block">
          <span class="tiny">Hizmet / ürünler <span class="text-gray-600">· her satır: ad | fiyat</span></span>
          <textarea id="bp-offerings" rows="4" class="mt-1 field">${esc(satirlar(p.offerings))}</textarea>
          <span class="mt-1 block text-[10px] text-gray-500">Burada olmayan bir hizmet ya da fiyat içeriklerde GEÇEMEZ.</span>
        </label>

        <div class="grid gap-3 sm:grid-cols-2">
          <label class="block">
            <span class="tiny">Garanti koşulları</span>
            <textarea id="bp-warrantyTerms" rows="2" class="mt-1 field">${esc(p.warrantyTerms || '')}</textarea>
          </label>
          <label class="block">
            <span class="tiny">Teslimat koşulları</span>
            <textarea id="bp-deliveryTerms" rows="2" class="mt-1 field">${esc(p.deliveryTerms || '')}</textarea>
          </label>
          <label class="block">
            <span class="tiny">Sertifikalar <span class="text-gray-600">· her satır: ad | veren | yıl</span></span>
            <textarea id="bp-certifications" rows="2" class="mt-1 field">${esc(Array.isArray(p.certifications) ? p.certifications.map((c) => [c.name, c.issuer, c.year].filter(Boolean).join(' | ')).join('\n') : '')}</textarea>
          </label>
          <label class="block">
            <span class="tiny">Marka dili</span>
            <textarea id="bp-toneOfVoice" rows="2" class="mt-1 field">${esc(p.toneOfVoice || '')}</textarea>
          </label>
          <label class="block">
            <span class="tiny">Yasak ifadeler <span class="text-gray-600">· virgülle</span></span>
            <input id="bp-bannedPhrases" type="text" value="${esc(liste(p.bannedPhrases))}" class="mt-1 field">
          </label>
          <label class="block">
            <span class="tiny">Onaylanmayan iddialar <span class="text-gray-600">· virgülle</span></span>
            <input id="bp-disallowedClaims" type="text" value="${esc(liste(p.disallowedClaims))}" class="mt-1 field">
          </label>
        </div>

        <div>
          <div class="text-[11px] uppercase tracking-wide text-gray-500 mb-1">Kilitli alanlar</div>
          <div class="text-[10px] text-gray-500 mb-2">Kilitli bir alanın degerini AI YAZAMAZ; yalnızca yer tutucu kullanir ve gerçek deger sonradan konur.</div>
          <div class="flex flex-wrap gap-2">
            ${STUDIO_KILITLENEBILIR.map(([alan, etiket]) => `<label class="inline-flex items-center gap-1.5 rounded-lg border border-white/10 px-2 py-1 text-[11px] text-gray-300">
              <input type="checkbox" data-bp-lock="${alan}" ${kilitli.includes(alan) ? 'checked' : ''} class="rounded border-white/20 bg-black/30">
              ${etiket}
            </label>`).join('')}
          </div>
        </div>

        <div class="flex flex-wrap gap-2 border-t border-white/10 pt-3">
          <button id="bp-kaydet" class="btn btn-ink">Profili kaydet</button>
          <button id="bp-kilit" class="btn btn-ghost-d">Kilitleri kaydet</button>
        </div>
      </div>`;

    document.getElementById('bp-kaydet')?.addEventListener('click', () => studioMarkaKaydet(tid));
    document.getElementById('bp-kilit')?.addEventListener('click', () => studioKilitKaydet(tid));
  } catch (err) {
    kap.innerHTML = studioHataDurumu(err.message || 'Bilinmeyen hata', 'studio-brand-retry');
    document.getElementById('studio-brand-retry')?.addEventListener('click', () => studioMarkaProfili(tid));
  }
}

/** "ad | fiyat" satirlarini yapılandırılmış listeye cevirir. */
function studioSatirlariCoz(metin, alanlar) {
  return String(metin || '')
    .split('\n')
    .map((satir) => satir.split('|').map((p) => p.trim()))
    .filter((parcalar) => parcalar[0])
    .map((parcalar) => {
      const nesne = {};
      alanlar.forEach((ad, i) => { if (parcalar[i]) nesne[ad] = parcalar[i]; });
      return nesne;
    });
}

function studioVirgulluListe(id) {
  return (document.getElementById(id)?.value || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

async function studioMarkaKaydet(tid) {
  const al = (id) => document.getElementById(id)?.value.trim() ?? '';
  const yil = al('bp-foundingYear');

  const govde = {
    legalName: al('bp-legalName') || null,
    phone: al('bp-phone') || null,
    email: al('bp-email') || null,
    address: al('bp-address') || null,
    /* ⚠️ Bos yil `null` gonderiliyor, 0 DEGIL: sunucu 0'i geçersiz yil sayip
       400 doner ve kullanıcı "kaydedemiyorum" der. */
    foundingYear: yil === '' ? null : Number(yil),
    serviceAreas: studioVirgulluListe('bp-serviceAreas'),
    bannedPhrases: studioVirgulluListe('bp-bannedPhrases'),
    disallowedClaims: studioVirgulluListe('bp-disallowedClaims'),
    offerings: studioSatirlariCoz(document.getElementById('bp-offerings')?.value, ['name', 'price']),
    certifications: studioSatirlariCoz(document.getElementById('bp-certifications')?.value, ['name', 'issuer', 'year'])
      .map((c) => (c.year ? { ...c, year: Number(c.year) } : c)),
    warrantyTerms: al('bp-warrantyTerms') || null,
    deliveryTerms: al('bp-deliveryTerms') || null,
    toneOfVoice: al('bp-toneOfVoice') || null,
  };

  try {
    await api(`/api/v1/studio/${encodeURIComponent(tid)}/brand-profile`, { method: 'PUT', body: govde });
    toast('Marka profili kaydedildi.', 'ok');
    studioMarkaProfili(tid);
    studioGenelBakis(tid);
  } catch (err) {
    toast(err.message || 'Kaydedilemedi.', 'error');
  }
}

async function studioKilitKaydet(tid) {
  const secilenTenant = [...document.querySelectorAll('[data-bp-lock]')]
    .filter((el) => el.checked)
    .map((el) => el.getAttribute('data-bp-lock'));
  try {
    await api(`/api/v1/studio/${encodeURIComponent(tid)}/brand-profile/locks`, {
      method: 'PUT', body: { lockedFields: secilenTenant },
    });
    toast(`${secilenTenant.length} alan kilitlendi.`, 'ok');
    studioGenelBakis(tid);
  } catch (err) {
    toast(err.message || 'Kilitler kaydedilemedi.', 'error');
  }
}

// ═══════════════════════ Connector kurulumu ═══════════════════════

async function studioKurulumlar(tid) {
  const kap = document.getElementById('studio-install');
  if (!kap) return;
  kap.innerHTML = studioYukleniyor(3);

  try {
    const [{ installations }, { connectors }, { targets }] = await Promise.all([
      api(`/api/v1/studio/${encodeURIComponent(tid)}/installations`),
      api(`/api/v1/studio/${encodeURIComponent(tid)}/connectors`),
      api(`/api/v1/studio/${encodeURIComponent(tid)}/targets`).catch(() => ({ targets: [] })),
    ]);

    kap.innerHTML = `
      <div class="card space-y-4">
        <div>
          <div class="st-baslik">Dağıtım hedefleri ve bağlantılar</div>
          <div class="tiny">İçeriği nereye teslim edeceğimizi burada tanımlarsınız.</div>
        </div>

        <div class="flex flex-wrap items-end gap-2">
          <label class="block">
            <span class="tiny">Hedef türü</span>
            <select id="ins-tur" class="mt-1 field">
              ${connectors.map((c) => `<option value="${esc(c.connectorType)}">${esc(c.connectorType)}</option>`).join('')}
            </select>
          </label>
          <label class="block">
            <span class="tiny">Etiket</span>
            <input id="ins-etiket" type="text" placeholder="Ana site" class="mt-1 field">
          </label>
          <button id="ins-hedef-ekle" class="btn btn-ghost-d">Hedef ekle</button>
          <button id="ins-sir-uret" class="btn btn-ink">Bağlantı anahtarı üret</button>
        </div>

        <div id="ins-sir-kutu"></div>

        <div>
          <div class="tiny st-etiket mb-2">Hedefler</div>
          ${targets.length ? `<div class="space-y-1.5">
            ${targets.map((t) => `<div class="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-white/5 bg-white/5 p-2.5 text-xs">
              <span class="text-white">${esc(t.label)} <span class="text-gray-500">(${esc(t.connectorType)})</span></span>
              <button data-ins-saglik="${esc(t.id)}" class="chip">Bağlantıyı sına</button>
            </div>`).join('')}
          </div>` : '<div class="tiny">Henüz hedef yok.</div>'}
        </div>

        <div>
          <div class="tiny st-etiket mb-2">Bağlantı anahtarları</div>
          ${installations.length ? `<div class="space-y-1.5">
            ${installations.map((i) => `<div class="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-white/5 bg-white/5 p-2.5 text-xs">
              <span class="${i.status === 'ACTIVE' ? 'text-white' : 'text-gray-500 line-through'}">
                ${esc(i.connectorType)} · son 4 hane: ${esc(i.secretHint || '----')} · ${esc(studioTarih(i.createdAt))}
              </span>
              ${i.status === 'ACTIVE'
                ? `<button data-ins-iptal="${esc(i.id)}" class="btn btn-danger st-btn-mini">İptal et</button>`
                : '<span class="tiny">iptal edildi</span>'}
            </div>`).join('')}
          </div>` : '<div class="tiny">Henüz anahtar üretilmedi. WordPress teslimi için anahtar gerekli.</div>'}
        </div>

        <div id="ins-saglik"></div>
      </div>`;

    document.getElementById('ins-hedef-ekle')?.addEventListener('click', () => studioHedefEkle(tid));
    document.getElementById('ins-sir-uret')?.addEventListener('click', () => studioSirUret(tid));
    kap.querySelectorAll('[data-ins-iptal]').forEach((btn) => {
      btn.addEventListener('click', () => studioSirIptal(tid, btn.getAttribute('data-ins-iptal')));
    });
    kap.querySelectorAll('[data-ins-saglik]').forEach((btn) => {
      btn.addEventListener('click', () => studioHedefSina(tid, btn.getAttribute('data-ins-saglik')));
    });
  } catch (err) {
    kap.innerHTML = studioHataDurumu(err.message || 'Bilinmeyen hata', 'studio-install-retry');
    document.getElementById('studio-install-retry')?.addEventListener('click', () => studioKurulumlar(tid));
  }
}

async function studioHedefEkle(tid) {
  const connectorType = document.getElementById('ins-tur')?.value;
  const label = document.getElementById('ins-etiket')?.value.trim() || connectorType;
  try {
    await api(`/api/v1/studio/${encodeURIComponent(tid)}/targets`, {
      method: 'POST', body: { connectorType, label },
    });
    toast('Hedef eklendi.', 'ok');
    studioKurulumlar(tid);
    /* ⚠️⚠️ ACIK DOKUMAN TAZELENIYOR (08-17 hata duzeltmesi). `studioDurum.hedefler`
       YALNIZ `studioDokumanAc` icinde dolduruluyor ve teslim secicisini
       (`#st-hedef`) o besliyor. Hedef ekledikten sonra yalnızca kurulum listesi
       tazeleniyordu: hedef orada beliriyor ama secici bos kaliyor, "Hedefe teslim
       et" her seferinde "Dağıtım hedefi seçin." diyordu. Kullanıcı hedefi
       ekledigi halde teslim edemiyor ve cikis yolu (dokumani kapatip yeniden
       acmak) hiçbir yerde yazmiyordu. Bu, ilk kurulumun DOGAL sirasi: teslime
       calisana kadar hedefe ihtiyacin oldugunu ogrenmiyorsun. */
    if (studioDurum.documentId) studioDokumanAc(tid, studioDurum.documentId);
  } catch (err) {
    toast(err.message || 'Hedef eklenemedi.', 'error');
  }
}

async function studioSirUret(tid) {
  const connectorType = document.getElementById('ins-tur')?.value;
  try {
    const { secret, note } = await api(`/api/v1/studio/${encodeURIComponent(tid)}/installations`, {
      method: 'POST', body: { connectorType },
    });
    const kutu = document.getElementById('ins-sir-kutu');
    if (kutu) {
      /* ⚠️ SIR BIR KEZ GOSTERILIYOR. Kullaniciyi uyarmadan ekrandan silmek,
         kopyalamayi kacirana "yeniden göster" arayisi yasatirdi; boyle bir uc
         YOK ve olmamali. */
      kutu.innerHTML = `<div class="rounded-lg border border-amber-500/30 bg-amber-500/5 p-3">
        <div class="text-xs font-semibold text-amber-200">Bağlantı anahtarı (yalnızca şimdi görünür)</div>
        <div class="mt-2 flex flex-wrap items-center gap-2">
          <code class="select-all break-all rounded bg-black/40 px-2 py-1 text-[11px] text-emerald-200">${esc(secret)}</code>
          <button id="ins-kopyala" class="chip">Kopyala</button>
        </div>
        <div class="mt-2 text-[10px] text-amber-200/80">${esc(note || '')}</div>
        <div class="mt-1 text-[10px] text-gray-400">WordPress: Okami eklentisi ayarlarinda "Bağlantı anahtarı" alanina yapistirin.</div>
      </div>`;
      document.getElementById('ins-kopyala')?.addEventListener('click', async () => {
        try { await navigator.clipboard.writeText(secret); toast('Kopyalandi.', 'ok'); }
        catch { toast('Kopyalanamadi; elle secip kopyalayin.', 'info'); }
      });
    }
    studioKurulumlar(tid);
  } catch (err) {
    toast(err.message || 'Anahtar üretilemedi.', 'error');
  }
}

async function studioSirIptal(tid, installationId) {
  if (!confirm('Bu anahtar iptal edilecek. Bu anahtarı kullanan siteler teslim alamaz. Devam edilsin mi?')) return;
  try {
    await api(`/api/v1/studio/${encodeURIComponent(tid)}/installations/${encodeURIComponent(installationId)}`, { method: 'DELETE' });
    toast('Anahtar iptal edildi.', 'ok');
    studioKurulumlar(tid);
  } catch (err) {
    toast(err.message || 'İptal edilemedi.', 'error');
  }
}

async function studioHedefSina(tid, targetId) {
  const kap = document.getElementById('ins-saglik');
  if (kap) kap.innerHTML = studioYukleniyor(1);
  try {
    const { health } = await api(`/api/v1/studio/${encodeURIComponent(tid)}/targets/${encodeURIComponent(targetId)}/health`);
    if (!kap) return;
    kap.innerHTML = `<div class="rounded-lg border ${health.ok ? 'st-not st-not-ok' : 'st-not st-not-wr'} p-3 text-xs">
      <div class="${health.ok ? 'text-emerald-200' : 'text-amber-200'} font-semibold">${health.ok ? 'Bağlantı çalışıyor' : 'Bağlantı sorunlu'}</div>
      ${health.notes ? `<div class="mt-1 text-gray-300">${esc(health.notes)}</div>` : ''}
      ${(health.conflicts || []).length ? `<div class="mt-1 text-amber-300">Cakisan eklentiler: ${health.conflicts.map(esc).join(', ')}</div>` : ''}
    </div>`;
  } catch (err) {
    if (kap) kap.innerHTML = `<div class="text-xs text-red-300">${esc(err.message || 'Sinanamadi.')}</div>`;
  }
}

/**
 * Studio ekranini kurar (ekran görünür olunca cagriliyor).
 *
 * ⚠️ TENANT SECILI DEGILSE SESSİZ KALMIYORUZ. Eskiden `if (!tid) return;`
 *    yaziyordu; o durumda kullanıcı bos bir ekran gorup neyin eksik oldugunu
 *    anlayamazdi. Bos durum bir HATA değil, bir YONLENDIRME.
 */
async function wireStudio(tid) {
  /* ⚠️⚠️ SIRA BAGIMLILIGI KIRILDI (08-17). `selectedTenantId` BASKA bir
     ekranin (`wireOverviewData`) yan etkisiyle doluyor ve o istek ASENKRON.
     Studio'ya derin baglantiyla girildiginde ya da portfolyo daha yuklenmemisken
     sekme degistirildiginde tid `null` geliyor ve kullanıcı, site secilenTenant
     olmasina ragmen "önce bir site seçin" goruyordu.
     Cozum: Studio kendi tenant'ini KENDI cozebiliyor. Başka bir ekranin ne
     zaman bittigine bagimli kalmiyor. */
  if (!tid) {
    try {
      const { tenants } = await api('/api/dashboard/portfolio');
      const liste = Array.isArray(tenants) ? tenants : [];
      const secilenTenant = liste.find((t) => typeof t.score === 'number') || liste[0];
      if (secilenTenant) {
        tid = secilenTenant.id;
        // Ust cubuk ve diger ekranlar da ayni tenant'i gorsun.
        if (typeof selectedTenantId !== 'undefined') selectedTenantId = secilenTenant.id;
      }
    } catch { /* portfolyo alınamadı: asagidaki bos durum dogru cevap */ }
  }

  /* ⚠️ Tenant DEGISTIYSE her sey sifirlaniyor. Ilk kurulumda da zararsiz
     (kutular zaten bos), ama site degisiminde ZORUNLU: aksi halde önceki
     musterinin verisi ekranda kalir ve dugmeler eski tenant'a bagli olur. */
  if (studioDurum.tenantId !== (tid || null)) studioSifirla();
  studioDurum.tenantId = tid || null;

  if (!tid) {
    const ozet = document.getElementById('studio-overview');
    const liste = document.getElementById('studio-docs');
    if (ozet) ozet.innerHTML = '';
    if (liste) {
      liste.innerHTML = studioBosDurum(
        'Önce bir site seçin',
        'Content Studio sayfa bazinda calisir ve hangi siteyle calistigini bilmesi gerekir. Ust cubuktan bir site seçin.'
      );
    }
    return;
  }

  studioGenelBakis(tid);
  studioDokumanlar(tid);
  studioMarkaProfili(tid);
  studioKurulumlar(tid);
}
