/* ═══════════ PANEL KAYNAĞI · PARÇA 8/10 · CONTENT STUDIO ═══════════
   Okami Cloud Content Studio: dokuman listesi, arama gorunumu, sosyal, schema,
   AI Writer, once/sonra farki, connector hedefi, dagitim durumu ve geri alma.

   ⚠️⚠️ BU DOSYA TEK BASINA SERVIS EDILMIYOR. `panel/` altindaki parcalar sunucu
      acilisinda SIRAYLA birlestirilip tek adresten veriliyor: `/app.js`.
      Birlestirme `server.js` -> `PANEL_PARCALARI` listesinde.

   ⚠️⚠️ BU PARCA ACILIS BLOGUNDAN ONCE GELMEK ZORUNDA. `09-yonlendirme.js`
      sonunda `route()` cagriliyor ve o an burada tanimli her seyin hazir
      olmasi gerekiyor. Numara sus degil; nobetci test siralamayi kolluyor.

   ⚠️⚠️ UC DURUM UC AYRI YERDE GOSTERILIYOR ve BIRLESTIRILMIYOR:
      revision durumu (taslak/onayli) · dagitim durumu (teslim/canli) ·
      etki durumu (olculdu/olculmedi). Panelde tek bir yesil rozet altinda
      toplamak, kullanicinin "onayladim demek ki yayinda" sanmasina yol acar.

   ⚠️ YORUMLARDA EMOJI YOK, BILEREK: bu kaynak tarayiciya gidiyor.
*/

/* ⚠️⚠️⚠️ GOVDE `api()`YE NESNE OLARAK VERILIR, STRING OLARAK DEGIL (08-17).
   `api()` (panel/00-cekirdek.js) govdeyi KENDISI `JSON.stringify` ediyor.
   Bu dosyadaki 12 yazma cagrisi ona ZATEN stringlenmis govde veriyordu, yani
   sunucuya nesne yerine JSON METNI gidiyordu. `express.json()` varsayilan
   `strict` kipte ust duzey string kabul etmedigi icin sonuc HTTP 400
   `entity.parse.failed` oluyordu: Studio'nun TUM yazma yuzeyi (dokuman ekleme,
   kesif, schema dogrulama, revision, AI taslak, onizleme, teslim, geri alma,
   marka profili, kilitler, hedef, kurulum) sessizce oluydu.
   ⚠️ Panelin geri kalani zaten `body: { ... }` yaziyor; yalniz bu dosya
      ayrilmisti. `test/studio-arayuz-wp.test.js` icindeki nobetci bunu
      tekrar etmeyi engelliyor.
   ⚠️ Duz `fetch(...)` cagrilarinda `JSON.stringify` DOGRUDUR; kural yalniz
      `api()` yardimcisi icin gecerli. */

// ───────────────────────── Studio durumu ─────────────────────────

/* Acik dokumanin duzenlenmemis hali: "kaydedilmemis degisiklik" uyarisi bunun
   uzerinden hesaplaniyor. Kullanici sekme degistirdiginde kaybolmamali. */
/**
 * `background-image` ozniteligini GUVENLI uretir.
 *
 * ⚠️⚠️ `esc()` BU BAGLAMDA KORUMAZ (08-17 hata duzeltmesi). `esc` tek tirnagi
 *    `&#39;` yapiyor, ama HTML cozucusu onu oznitelik degerine yazarken GERI
 *    `'` haline getiriyor; yani deger CSS `url()` icinden KACABILIYORDU.
 *    Olculdu: "https://x/a');position:fixed;inset:0;z-index:99;background:%23000;--x:url('b"
 *    girdisi onizleme kutusunu tum ekrani kaplayan bir katmana ceviriyordu.
 *    Sunucu tarafi da bu adresi geciriyor (`seoShape` yalnizca `new URL()` ve
 *    http/https denetliyor, tek tirnagi yuzde-kodlamiyor).
 *    JS calistirma yok, yani XSS degil; ama ayni workspace'teki bir uye
 *    baskasinin ekranini bozabiliyor ve `background-image` ile disariya
 *    "bu kullanici bu dokumani acti" sinyali gonderebiliyordu.
 * ⚠️ Asil ders: `esc()` HER YERDE yetmez. HTML metni icin yeterli, CSS `url()`
 *    ve JS baglami icin DEGIL.
 */
function studioArkaplanStili(url) {
  const ham = String(url || '').trim();
  if (!ham) return '';
  // Yalniz http/https ve CSS/oznitelik kacisina yarayan karakter YOK.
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
 * AI uretim yoklamasi icin NESIL sayaci.
 *
 * ⚠️⚠️ 08-17'de olculdu: yoklama dongusu 60 saniye boyunca (20 tur x 3 sn)
 *    caliisiyor ve bittiginde `#st-diff` kabini TAZE arayip iceriye "Onayla"
 *    dugmesi basiyordu. Kullanici bu sure icinde BASKA bir dokumana gecerse o
 *    kap artik YENI dokumanin kabi oluyor: A sayfasinin farki ve onay dugmesi
 *    B sayfasinin ekranina basiliyor, dinleyici de A'nin revision'ini
 *    onayliyordu. Yani kullanici B'ye bakarken A'yi dagitim kapisindan
 *    geciriyordu. Panelin baska yerindeki tarama dongusu (`runScan`) bu kaliba
 *    zaten sahip; Studio'ya kopyalanmamisti.
 */
let studioAiNesil = 0;

/**
 * Ust cubuktan SITE DEGISTIRILDIGINDE cagrilir.
 *
 * ⚠️⚠️ CAGRILMAK ZORUNDA (08-17 hata duzeltmesi). Site degistirmek yalnizca
 *    `wireOverviewData()` cagiriyordu ve o fonksiyonun yeniden bagladigi
 *    ekranlar listesinde STUDIO YOKTU. `wireStudio` ise SADECE
 *    `ovSwitch('studio')` icinden cagriliyor, tenant degisiminde kosmuyordu.
 *    Sonuc iki katmanliydi:
 *      • Bes kutu da ONCEKI musterinin verisiyle ekranda kaliyor, ust cubukta
 *        YENI site yaziyordu. Studio ekraninda site adini gosteren baska bir
 *        isaret yok, yani ekrandaki tek referans ust cubuk ve o yalan
 *        soyluyordu: bir musterinin sayfa basliklari, meta metinleri, analiz
 *        bulgulari ve dagitim gecmisi digerinin adi altinda gorunuyordu.
 *      • Daha agiri: acik dokumanin dugmeleri closure'daki ESKI tenant kimligine
 *        bagliydi. Kullanici B'de oldugunu sanip "Hedefe teslim et"e basinca
 *        istek A'ya gidiyor, A musterisinin WordPress'ine icerik basiliyordu.
 *
 * ⚠️ Ekran GORUNUR DEGILSE yeniden cekmiyoruz: dort gereksiz istek olurdu.
 *    Sifirlama yine de yapiliyor, boylece Studio'ya sonradan girildiginde bayat
 *    veri bir an bile gorunmuyor; `tenantId` null birakildigi icin `ovSwitch`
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
 *    site degistirmek yalnizca `wireOverviewData()` cagiriyordu ve o fonksiyonun
 *    yeniden bagladigi ekranlar listesinde STUDIO YOKTU. Sonuc:
 *      • Bes kutunun (`overview`, `docs`, `brand`, `install`, `detail`) hepsi
 *        ONCEKI musterinin verisiyle ekranda kaliyor, ust cubukta YENI site
 *        yaziyordu. Bir musterinin sayfa basliklari, meta metinleri, analiz
 *        bulgulari ve dagitim gecmisi digerinin adi altinda gosteriliyordu.
 *      • Daha agiri: acik dokumanin dugmeleri closure'daki ESKI tenant kimligine
 *        bagliydi. Kullanici B'de oldugunu sanip "Hedefe teslim et"e basinca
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
  const isaretli = (id) => Boolean(document.getElementById(id)?.checked);
  return {
    title: al('st-title').trim(),
    metaDescription: al('st-desc').trim(),
    canonicalUrl: al('st-canonical').trim(),
    robotsIndex: isaretli('st-index'),
    robotsFollow: isaretli('st-follow'),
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
       • Sekme kapatilirken/yenilenirken tarayici "degisiklikleriniz kaybolabilir"
         uyarisi cikariyordu, kullanici hicbir sey degistirmemisken.
       • Sonraki her "Ac" tiklamasinda yanlis "Kaydedilmemis degisiklikleriniz
         var" onayi cikiyor, Iptal denirse dokuman HIC acilmiyordu.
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
   tane koyuyoruz. Global eklemek, ayni adi bir gun baska bir parcada tanimlayan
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
  if (!uzunluk) return '<span class="text-[10px] text-gray-500">bos</span>';
  if (uzunluk < min) return `<span class="text-[10px] text-amber-300">${uzunluk} · kisa (onerilen ${min}-${max})</span>`;
  if (uzunluk > max) return `<span class="text-[10px] text-amber-300">${uzunluk} · uzun (onerilen ${min}-${max})</span>`;
  return `<span class="text-[10px] text-emerald-300">${uzunluk} · uygun</span>`;
}

/** Revision durumu rozeti. Kaynak (AI mi insan mi) AYRI gosteriliyor. */
function studioRevisionRozeti(revision) {
  if (!revision) return '<span class="text-xs text-gray-500">Revision yok</span>';
  const durum = {
    DRAFT: ['Taslak', 'bg-slate-500/15 text-slate-300 border-slate-500/30'],
    REVIEW_REQUIRED: ['Incelemede', 'bg-amber-500/15 text-amber-300 border-amber-500/30'],
    APPROVED: ['Onaylandi', 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'],
    SUPERSEDED: ['Gecmis', 'bg-white/5 text-gray-400 border-white/10'],
  }[revision.state] || ['Bilinmiyor', 'bg-white/5 text-gray-400 border-white/10'];

  const kaynak = revision.origin === 'GENERATED_DRAFT'
    ? '<span class="text-[10px] rounded border border-violet-500/30 bg-violet-500/15 px-1.5 py-0.5 text-violet-300" title="Bu metni Okami AI Writer uretti. Onaylamadan yayinlanmaz.">AI uretimi</span>'
    : '';

  const dogrulama = {
    PASSED: '<span class="text-[10px] text-emerald-300">Dogrulama gecti</span>',
    FAILED: '<span class="text-[10px] text-red-300">Dogrulama basarisiz</span>',
    PENDING: '<span class="text-[10px] text-gray-400">Dogrulanmadi</span>',
  }[revision.validationState] || '';

  return `<span class="inline-flex flex-wrap items-center gap-1.5">
    <span class="text-[10px] rounded border px-1.5 py-0.5 ${durum[1]}">${durum[0]}</span>
    ${kaynak}
    ${dogrulama}
  </span>`;
}

/**
 * Dagitim durumu rozeti.
 *
 * ⚠️ "Teslim edildi" ile "Canlida" AYRI cumleler. Makbuz gelmis olmasi
 *    icerigin sayfada gorundugu anlamina gelmiyor; kullanicinin bunu
 *    panelden ayirt edebilmesi gerekiyor.
 */
function studioDagitimRozeti(deployment) {
  if (!deployment) return '<span class="text-xs text-gray-500">Dagitim yok</span>';
  const harita = {
    PENDING: ['Hazirlandi', 'bg-slate-500/15 text-slate-300 border-slate-500/30', 'Hedefe henuz gonderilmedi.'],
    DELIVERED: ['Teslim edildi', 'bg-sky-500/15 text-sky-300 border-sky-500/30', 'Hedef aldigini bildirdi. Canlida gorundugu HENUZ dogrulanmadi.'],
    LIVE: ['Canlida', 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30', 'Sayfa bagimsiz olarak cekildi ve alanlar eslesti.'],
    VERIFIED: ['Olculdu', 'bg-emerald-500/20 text-emerald-200 border-emerald-500/40', 'Canlida ve etkisi olculdu. Olcum nedensellik iddiasi tasimaz.'],
    FAILED: ['Basarisiz', 'bg-red-500/15 text-red-300 border-red-500/30', ''],
    ROLLED_BACK: ['Geri alindi', 'bg-amber-500/15 text-amber-300 border-amber-500/30', ''],
    CANCELLED: ['Iptal', 'bg-white/5 text-gray-400 border-white/10', ''],
  };
  const [etiket, sinif, aciklama] = harita[deployment.state] || ['Bilinmiyor', 'bg-white/5 text-gray-400 border-white/10', ''];

  /* ETKI AYRI ROZET. Dagitim durumuyla ayni kutuya koymak "canli = ise yaradi"
     yanilgisini uretirdi. */
  const etki = {
    UNMEASURED: '<span class="text-[10px] rounded border border-white/10 bg-white/5 px-1.5 py-0.5 text-gray-400" title="Bu dagitimin gorunurluge etkisi olculmedi. Olcum icin dagitim anindaki baslangic olcumu ve ayni motor setiyle takip taramasi gerekiyor.">Etki olculmedi</span>',
    PENDING: '<span class="text-[10px] rounded border border-sky-500/30 bg-sky-500/10 px-1.5 py-0.5 text-sky-300" title="Baslangic olcumu alindi, takip taramasi bekleniyor.">Etki bekliyor</span>',
    MEASURED: '<span class="text-[10px] rounded border border-emerald-500/30 bg-emerald-500/10 px-1.5 py-0.5 text-emerald-300">Etki olculdu</span>',
  }[deployment.impactState] || '';

  return `<span class="inline-flex flex-wrap items-center gap-1.5">
    <span class="text-[10px] rounded border px-1.5 py-0.5 ${sinif}"${aciklama ? ` title="${esc(aciklama)}"` : ''}>${etiket}</span>
    ${etki}
  </span>`;
}

/** Analiz motorunun sagligi. Bozuk motor SESSIZ kalmamali. */
function studioMotorSagligi(health) {
  if (!health) return '';
  if (health.state === 'healthy') return '';
  const sinif = health.state === 'unhealthy'
    ? 'border-red-500/30 bg-red-500/10 text-red-200'
    : 'border-amber-500/30 bg-amber-500/10 text-amber-200';
  return `<div class="rounded-xl border ${sinif} p-3 text-xs" role="status">
    <div class="font-semibold">Analiz motoru: ${esc(health.state === 'unhealthy' ? 'sorunlu' : health.state === 'unknown' ? 'henuz calismadi' : 'kismi')}</div>
    <div class="mt-1 opacity-90">${esc(health.message || '')}</div>
  </div>`;
}

/** Bos durum karti. */
function studioBosDurum(baslik, aciklama, eylemHtml = '') {
  return `<div class="rounded-2xl border border-white/10 bg-white/5 p-8 text-center">
    <div class="text-sm font-semibold text-white">${esc(baslik)}</div>
    <div class="mt-2 text-xs text-gray-400 max-w-md mx-auto">${esc(aciklama)}</div>
    ${eylemHtml ? `<div class="mt-4">${eylemHtml}</div>` : ''}
  </div>`;
}

/** Hata durumu (tekrar dene dugmesiyle). */
function studioHataDurumu(mesaj, tekrarId) {
  return `<div class="rounded-2xl border border-red-500/20 bg-red-500/5 p-6 text-center" role="alert">
    <div class="text-sm font-semibold text-red-200">Yuklenemedi</div>
    <div class="mt-2 text-xs text-red-300/80">${esc(mesaj)}</div>
    <button id="${tekrarId}" class="mt-4 rounded-lg border border-white/10 px-3 py-1.5 text-xs text-white hover:bg-white/10">Tekrar dene</button>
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
       hesaba "skorunuz 0" demek yalan olurdu; dogru cumle "henuz olculmedi". */
    const skor = overview.averageScore == null
      ? '<span class="text-gray-500 text-base">Henuz olculmedi</span>'
      : `${overview.averageScore}<span class="text-sm text-gray-500">/100</span>`;

    kap.innerHTML = `
      <div class="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div class="rounded-xl border border-white/10 bg-white/5 p-4">
          <div class="text-[11px] uppercase tracking-wide text-gray-500">Ortalama SEO/GEO puani</div>
          <div class="mt-1 text-2xl font-semibold text-white">${skor}</div>
          <div class="mt-1 text-[10px] text-gray-500">${overview.analyzedCount}/${overview.documentCount} sayfa analiz edildi</div>
        </div>
        <div class="rounded-xl border border-white/10 bg-white/5 p-4">
          <div class="text-[11px] uppercase tracking-wide text-gray-500">Kritik eksik</div>
          <div class="mt-1 text-2xl font-semibold ${eksikler.length ? 'text-amber-300' : 'text-emerald-300'}">${eksikler.reduce((s, i) => s + i.count, 0)}</div>
          <div class="mt-1 text-[10px] text-gray-500">${eksikler.length} farkli tur</div>
        </div>
        <div class="rounded-xl border border-white/10 bg-white/5 p-4">
          <div class="text-[11px] uppercase tracking-wide text-gray-500">Marka profili</div>
          <div class="mt-1 text-2xl font-semibold text-white">%${marka.completeness?.percent ?? 0}</div>
          <div class="mt-1 text-[10px] text-gray-500">${(marka.lockedFields || []).length} alan kilitli</div>
        </div>
        <div class="rounded-xl border border-white/10 bg-white/5 p-4">
          <div class="text-[11px] uppercase tracking-wide text-gray-500">Son analiz</div>
          <div class="mt-1 text-sm font-semibold text-white">${overview.lastAnalysisAt ? esc(studioTarih(overview.lastAnalysisAt)) : 'Yok'}</div>
        </div>
      </div>

      ${studioMotorSagligi(overview.engineHealth)}

      <div class="rounded-xl border border-white/10 bg-white/5 p-4">
        <div class="text-[11px] uppercase tracking-wide text-gray-500">Bu motorun OLCMEDIGI seyler</div>
        <div class="mt-2 flex flex-wrap gap-1.5">
          ${(overview.notMeasured || []).map((s) => `<span class="text-[10px] rounded border border-white/10 bg-white/5 px-2 py-0.5 text-gray-400">${esc(s)}</span>`).join('')}
        </div>
        <div class="mt-2 text-[10px] text-gray-500">Puan yalnizca sayfa uzerinde olculebilen alanlari kapsar.</div>
      </div>
    `;
  } catch (err) {
    kap.innerHTML = studioHataDurumu(err.message || 'Bilinmeyen hata', 'studio-overview-retry');
    document.getElementById('studio-overview-retry')?.addEventListener('click', () => studioGenelBakis(tid));
  }
}

// ───────────────────────── Dokuman listesi ─────────────────────────

async function studioDokumanlar(tid) {
  const kap = document.getElementById('studio-docs');
  if (!kap) return;
  kap.innerHTML = studioYukleniyor(4);

  try {
    const { documents } = await api(`/api/v1/studio/${encodeURIComponent(tid)}/documents`);

    /* ⚠️⚠️ KESIF ARAC CUBUGU LISTEDEN BAGIMSIZ (08-17 hata duzeltmesi).
       Eskiden "Site haritasindan bul", "WordPress'ten bul" ve "Site grafigini
       cikar" dugmeleri YALNIZ dolu listenin baslik satirinda basiliyordu; bos
       durumda tek dugme "Sayfa ekle" (elle bir adres soran prompt) idi. Oysa
       bos durum metni aynen "WordPress baglantinizdan kesfedin" diyordu:
       kullaniciya YAPAMAYACAGI bir is tarif ediliyordu. Studio'nun toplu
       kurulum yolu, kullanici en az bir sayfayi ELLE yazana kadar erisilemez
       durumdaydi ve bu her musterinin ILK gordugu ekran. */
    const aracCubugu = `
      <div class="flex flex-wrap items-center justify-between gap-3 mb-3">
        <div class="text-xs text-gray-400">${documents.length} sayfa</div>
        <div class="flex flex-wrap gap-2">
          <button id="studio-kesif-sitemap" class="rounded-lg border border-white/10 px-3 py-1.5 text-xs text-white hover:bg-white/10">Site haritasindan bul</button>
          <button id="studio-kesif-connector" class="rounded-lg border border-white/10 px-3 py-1.5 text-xs text-white hover:bg-white/10">WordPress"ten bul</button>
          <button id="studio-sitegraph" class="rounded-lg border border-white/10 px-3 py-1.5 text-xs text-white hover:bg-white/10">Site grafigini cikar</button>
          <button id="studio-doc-ekle" class="rounded-lg bg-emerald-500/90 px-3 py-1.5 text-xs font-semibold text-black hover:bg-emerald-400">Sayfa ekle</button>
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
        'Henuz dokuman yok',
        'Studio sayfa bazinda calisir. Yukaridaki dugmelerle site haritanizdan ya da WordPress baglantinizdan toplu kesif yapabilir, tek bir adresi elle de ekleyebilirsiniz.'
      );
      araclariBagla();
      return;
    }

    kap.innerHTML = aracCubugu + `
      <div class="overflow-x-auto">
        <table class="w-full text-left text-xs">
          <thead class="text-gray-500">
            <tr>
              <th scope="col" class="py-2 pr-3 font-medium">Sayfa</th>
              <th scope="col" class="py-2 pr-3 font-medium">Puan</th>
              <th scope="col" class="py-2 pr-3 font-medium">Analiz</th>
              <th scope="col" class="py-2 font-medium"><span class="sr-only">Islem</span></th>
            </tr>
          </thead>
          <tbody class="divide-y divide-white/5">
            ${documents.map((doc) => {
              const a = doc.analysis;
              /* Bozuk/eksik analiz ile dusuk puan AYRI gosteriliyor. */
              const puan = !a ? '<span class="text-gray-500">-</span>'
                : a.degraded ? '<span class="text-amber-300" title="Analiz eksik tamamlandi; puan guvenilir degil.">eksik</span>'
                : a.score == null ? '<span class="text-gray-500">-</span>'
                : `<span class="${a.score >= 80 ? 'text-emerald-300' : a.score >= 50 ? 'text-amber-300' : 'text-red-300'}">${a.score}</span>`;
              const tazelik = a?.fresh === false ? '<span class="text-[10px] text-gray-500">bayat</span>' : '';
              return `<tr>
                <td class="py-2 pr-3">
                  <div class="text-white truncate max-w-[22rem]">${esc(doc.title || doc.canonicalUrl)}</div>
                  <div class="text-[10px] text-gray-500 truncate max-w-[22rem]">${esc(doc.canonicalUrl)}</div>
                </td>
                <td class="py-2 pr-3">${puan}</td>
                <td class="py-2 pr-3">${a ? `${esc(studioTarih(a.completedAt))} ${tazelik}` : '<span class="text-gray-500">Hic</span>'}</td>
                <td class="py-2 text-right">
                  <button data-studio-ac="${esc(doc.id)}" class="rounded-lg border border-white/10 px-2.5 py-1 text-[11px] text-white hover:bg-white/10">Ac</button>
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

/** Otomatik dokuman kesfi (site haritasi ya da bagli connector). */
async function studioKesif(tid, kaynak) {
  const kutu = document.getElementById('studio-kesif-sonuc');
  if (kutu) kutu.innerHTML = studioYukleniyor(1);
  const uc = kaynak === 'sitemap' ? 'discover-sitemap' : 'discover';

  try {
    const yanit = await api(`/api/v1/studio/${encodeURIComponent(tid)}/${uc}`, {
      method: 'POST',
      body: kaynak === 'connector' ? { connectorType: 'WORDPRESS' } : {},
    });
    const r = yanit.result || {};
    /* ⚠️⚠️ OZET LISTEDEN SONRA BASILIYOR (08-17 hata duzeltmesi). Eskiden ozet
       once yaziliyor, hemen ardindan `studioDokumanlar(tid)` ILK `await`inden
       ONCE, senkron olarak `#studio-docs`u komple eziyordu. `#studio-kesif-sonuc`
       o kabin cocugu oldugu icin ozet TEK KARE BILE boyanmadan yok oluyordu:
       sunucu "Site haritasinda sayfa bulunamadi" dese bile kullanici HICBIR SEY
       gormuyor ve dugmenin bozuk oldugunu dusunuyordu. Hata dali `studioDokumanlar`
       cagirmadigi icin gorunuyordu, yani basari sessiz hata gorunur: tam tersi. */
    await studioDokumanlar(tid);
    const tazeKutu = document.getElementById('studio-kesif-sonuc');
    if (tazeKutu) {
      tazeKutu.innerHTML = `<div class="rounded-lg border border-white/10 bg-white/5 p-2.5 text-[11px] text-gray-300">
        ${r.created || 0} yeni sayfa, ${r.updated || 0} guncellendi${r.skipped ? `, ${r.skipped} atlandi` : ''}.
        ${yanit.note ? `<div class="mt-1 text-gray-500">${esc(yanit.note)}</div>` : ''}
        ${(r.errors || []).length ? `<div class="mt-1 text-amber-300">${esc(r.errors[0].message || '')}</div>` : ''}
      </div>`;
    }
  } catch (err) {
    if (kutu) {
      /* ⚠️ "Bulunamadi" ile "hata" AYRI: site haritasi olmayan site normaldir,
         kullaniciya kirmizi bir ariza gostermek yanlis olurdu. */
      const bulunamadi = /bulunamadi|desteklemiyor/i.test(err.message || '');
      kutu.innerHTML = `<div class="rounded-lg border ${bulunamadi ? 'border-white/10 bg-white/5 text-gray-400' : 'border-red-500/20 bg-red-500/5 text-red-300'} p-2.5 text-[11px]">
        ${esc(err.message || 'Kesif yapilamadi.')}
      </div>`;
    }
  }
}

/** Site grafigi (C++ motoru). */
async function studioSiteGrafik(tid) {
  const kutu = document.getElementById('studio-kesif-sonuc');
  if (kutu) kutu.innerHTML = studioYukleniyor(1);
  try {
    const { analysis, degraded, degradedReason } = await api(
      `/api/v1/studio/${encodeURIComponent(tid)}/site-graph`, { method: 'POST' }
    );
    if (!kutu) return;

    if (degraded) {
      /* ⚠️ Motor yoksa "sonuc 0" DEMIYORUZ. Kullanici olcumun yapilamadigini
         bilmeli, yoksa sitesinde sorun olmadigini saniyor. */
      kutu.innerHTML = `<div class="rounded-lg border border-amber-500/30 bg-amber-500/5 p-2.5 text-[11px] text-amber-200">
        Site grafigi CIKARILAMADI (${esc(degradedReason || 'bilinmeyen')}). Bu bir olcum sonucu degil, olcum yapilamadigi anlamina gelir.
      </div>`;
      return;
    }

    const m = analysis.metrics || {};
    kutu.innerHTML = `<div class="rounded-lg border border-white/10 bg-white/5 p-2.5 text-[11px] text-gray-300">
      ${m.pageCount || 0} sayfa, ${m.edgeCount || 0} ic baglanti ·
      ${m.orphanCount || 0} yetim · ${m.deadEndCount || 0} cikissiz ·
      ${m.duplicateClusterCount || 0} kopya grubu · ${m.cannibalizationCount || 0} cakisan sorgu
      <div class="mt-1 text-gray-500">Site grafigi tek bir puan uretmez; bulgular sayilabilir.</div>
    </div>`;
  } catch (err) {
    if (kutu) kutu.innerHTML = `<div class="text-[11px] text-red-300">${esc(err.message || 'Cikarilamadi.')}</div>`;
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

// ───────────────────────── Dokuman detayi ─────────────────────────

async function studioDokumanAc(tid, documentId) {
  if (studioKirliMi() && !confirm('Kaydedilmemis degisiklikleriniz var. Yine de baska sayfaya gecilsin mi?')) return;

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
    <div class="rounded-2xl border border-white/10 bg-white/5 p-4 space-y-4">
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
        Bu sayfanin analizi EKSIK tamamlandi (${esc(analiz.degradedReason || 'bilinmeyen')}). Puan guvenilir degil.
      </div>` : ''}

      ${bulgular.length ? `<div>
        <div class="text-[11px] uppercase tracking-wide text-gray-500 mb-2">Tespit edilen bulgular</div>
        <div class="space-y-1.5">
          ${bulgular.slice(0, 8).map((f) => `<div class="rounded-lg border border-white/5 bg-white/5 p-2.5">
            <div class="text-xs text-white">${esc(f.message)}</div>
            ${f.suggestion ? `<div class="text-[10px] text-gray-400 mt-0.5">Oneri: ${esc(f.suggestion)}</div>` : ''}
          </div>`).join('')}
        </div>
      </div>` : ''}

      <!-- Sekmeler -->
      <div role="tablist" aria-label="Studio bolumleri" class="flex flex-wrap gap-1 border-b border-white/10">
        ${[['arama', 'Arama gorunumu'], ['sosyal', 'Sosyal medya'], ['schema', 'Schema'], ['writer', 'AI Writer'], ['dagitim', 'Dagitim']]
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
      <div id="st-panel-dagitim" role="tabpanel" aria-labelledby="st-tab-dagitim" class="st-panel space-y-3 hidden">
        ${studioDagitimPaneli(deployments)}
      </div>

      <div id="st-diff" class="hidden"></div>

      <div class="flex flex-wrap items-center gap-2 border-t border-white/10 pt-3">
        <button id="st-kaydet" class="rounded-lg bg-emerald-500/90 px-3 py-1.5 text-xs font-semibold text-black hover:bg-emerald-400">Revision olustur</button>
        <button id="st-analiz" class="rounded-lg border border-white/10 px-3 py-1.5 text-xs text-white hover:bg-white/10">Yeniden analiz et</button>
        <span id="st-kirli" class="text-[10px] text-amber-300 hidden">Kaydedilmemis degisiklik var</span>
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
          <span class="text-[11px] text-gray-400">SEO baslgi <span class="text-gray-600">· arama sonucunda gorunen basluk</span></span>
          <input id="st-title" type="text" value="${esc(t)}" class="mt-1 w-full rounded-lg border border-white/10 bg-black/30 px-3 py-2 text-sm text-white focus:border-emerald-500/50 focus:outline-none">
          <span id="st-title-sayac" class="mt-1 block">${studioSayacRozeti([...t].length, 30, 60)}</span>
        </label>
        <label class="block">
          <span class="text-[11px] text-gray-400">Meta aciklamasi <span class="text-gray-600">· arama sonucundaki iki satirlik ozet</span></span>
          <textarea id="st-desc" rows="3" class="mt-1 w-full rounded-lg border border-white/10 bg-black/30 px-3 py-2 text-sm text-white focus:border-emerald-500/50 focus:outline-none">${esc(d)}</textarea>
          <span id="st-desc-sayac" class="mt-1 block">${studioSayacRozeti([...d].length, 70, 155)}</span>
        </label>
        <label class="block">
          <span class="text-[11px] text-gray-400">Kanonik adres <span class="text-gray-600">· ayni icerik birden fazla adreste varsa asil olan</span></span>
          <input id="st-canonical" type="url" value="${esc(live.canonicalUrl || '')}" class="mt-1 w-full rounded-lg border border-white/10 bg-black/30 px-3 py-2 text-sm text-white focus:border-emerald-500/50 focus:outline-none">
        </label>
        <div class="flex flex-wrap gap-4">
          <label class="inline-flex items-center gap-2 text-xs text-gray-300">
            <input id="st-index" type="checkbox" ${live.robotsIndex === false ? '' : 'checked'} class="rounded border-white/20 bg-black/30">
            Arama motorlari dizine alsin <span class="text-gray-600">(index)</span>
          </label>
          <label class="inline-flex items-center gap-2 text-xs text-gray-300">
            <input id="st-follow" type="checkbox" ${live.robotsFollow === false ? '' : 'checked'} class="rounded border-white/20 bg-black/30">
            Baglantilari izlesin <span class="text-gray-600">(follow)</span>
          </label>
        </div>
      </div>

      <div>
        <div class="text-[11px] uppercase tracking-wide text-gray-500 mb-2">Arama sonucu onizlemesi</div>
        <div class="rounded-xl border border-white/10 bg-white p-3">
          <div id="st-preview-url" class="text-[11px] text-[#4d5156] truncate">${esc(live.canonicalUrl || '')}</div>
          <div id="st-preview-title" class="text-[15px] leading-snug text-[#1a0dab] truncate">${esc(t || 'Baslik girilmedi')}</div>
          <div id="st-preview-desc" class="text-[12px] leading-snug text-[#4d5156] line-clamp-2">${esc(d || 'Meta aciklamasi girilmedi.')}</div>
        </div>
        <div class="mt-2 text-[10px] text-gray-500">Onizleme yaklasiktir; arama motorlari basligi kendi kurallarina gore degistirebilir.</div>
      </div>
    </div>`;
}

function studioSosyalFormu(live) {
  const kartlar = ['summary', 'summary_large_image', 'app', 'player'];
  return `
    <div class="grid gap-3 lg:grid-cols-2">
      <div class="space-y-3">
        <label class="block">
          <span class="text-[11px] text-gray-400">Paylasim basligi <span class="text-gray-600">· Open Graph</span></span>
          <input id="st-og-title" type="text" value="${esc(live.ogTitle || '')}" class="mt-1 w-full rounded-lg border border-white/10 bg-black/30 px-3 py-2 text-sm text-white">
        </label>
        <label class="block">
          <span class="text-[11px] text-gray-400">Paylasim aciklamasi</span>
          <textarea id="st-og-desc" rows="2" class="mt-1 w-full rounded-lg border border-white/10 bg-black/30 px-3 py-2 text-sm text-white">${esc(live.ogDescription || '')}</textarea>
        </label>
        <label class="block">
          <span class="text-[11px] text-gray-400">Paylasim gorseli (adres)</span>
          <input id="st-og-image" type="url" value="${esc(live.ogImageUrl || '')}" class="mt-1 w-full rounded-lg border border-white/10 bg-black/30 px-3 py-2 text-sm text-white">
        </label>
        <label class="block">
          <span class="text-[11px] text-gray-400">Kart turu <span class="text-gray-600">· X/Twitter</span></span>
          <select id="st-twitter" class="mt-1 w-full rounded-lg border border-white/10 bg-black/30 px-3 py-2 text-sm text-white">
            <option value="">Secilmedi</option>
            ${kartlar.map((k) => `<option value="${k}"${live.twitterCard === k ? ' selected' : ''}>${k}</option>`).join('')}
          </select>
        </label>
      </div>
      <div>
        <div class="text-[11px] uppercase tracking-wide text-gray-500 mb-2">Paylasim onizlemesi</div>
        <div class="overflow-hidden rounded-xl border border-white/10 bg-black/30">
          <div id="st-og-preview-img" class="aspect-[1.91/1] bg-white/5 bg-cover bg-center"${studioArkaplanStili(live.ogImageUrl)}></div>
          <div class="p-3">
            <div id="st-og-preview-title" class="text-sm text-white truncate">${esc(live.ogTitle || 'Baslik yok')}</div>
            <div id="st-og-preview-desc" class="text-[11px] text-gray-400 line-clamp-2">${esc(live.ogDescription || '')}</div>
          </div>
        </div>
      </div>
    </div>`;
}

function studioSchemaFormu(live, oneri) {
  const mevcut = live.schemaJson ? JSON.stringify(live.schemaJson, null, 2) : '';
  return `
    <div class="space-y-3">
      ${oneri ? `<div class="rounded-lg border border-white/10 bg-white/5 p-2.5 text-[11px]">
        <span class="text-gray-400">Bu sayfa icin onerilen tur:</span>
        <span class="text-white font-semibold">${esc(oneri.type)}</span>
        <span class="text-gray-500">· guven %${Math.round((oneri.confidence || 0) * 100)}</span>
        <div class="mt-0.5 text-gray-500">${esc(oneri.reason || '')} Bu bir TAHMIN; dogrusunu siz secersiniz.</div>
      </div>` : ''}
      <div class="flex flex-wrap items-center gap-2">
        <span class="text-[11px] text-gray-400">Sablon ekle:</span>
        ${['Article', 'WebPage', 'FAQPage', 'HowTo', 'Product', 'LocalBusiness']
          .map((t) => `<button data-st-schema="${t}" class="rounded-lg border border-white/10 px-2 py-1 text-[11px] text-gray-300 hover:bg-white/10">${t}</button>`).join('')}
      </div>
      <label class="block">
        <span class="text-[11px] text-gray-400">JSON-LD <span class="text-gray-600">· yapilandirilmis veri</span></span>
        <textarea id="st-schema" rows="12" spellcheck="false" class="mt-1 w-full rounded-lg border border-white/10 bg-black/30 px-3 py-2 font-mono text-xs text-white">${esc(mevcut)}</textarea>
      </label>
      <div id="st-schema-sonuc" class="text-xs"></div>
      <div class="text-[10px] text-gray-500">Gecersiz schema ile revision ONAYLANAMAZ. Bos birakabilirsiniz.</div>
    </div>`;
}

function studioWriterPaneli() {
  const gorevler = [
    ['TITLE_META', 'Baslik ve meta uret'],
    ['INTRO', 'Giris paragrafi yaz'],
    ['SECTION', 'Yeni bolum yaz'],
    ['FAQ', 'Sik sorulanlar uret'],
    ['EXPAND', 'Icerigi genislet'],
    ['REWRITE', 'Kontrollu yeniden yaz'],
    ['INTERNAL_LINKS', 'Ic baglanti oner'],
  ];
  return `
    <div class="space-y-3">
      <div class="rounded-lg border border-violet-500/20 bg-violet-500/5 p-3 text-[11px] text-violet-200">
        AI Writer'in urettigi her metin TASLAK olarak kaydedilir, marka dogrulamasindan gecer ve
        siz onaylamadan hicbir yere yayinlanmaz.
      </div>
      <div class="flex flex-wrap gap-2">
        ${gorevler.map(([id, ad]) => `<button data-st-writer="${id}" class="rounded-lg border border-white/10 px-3 py-1.5 text-xs text-white hover:bg-white/10">${ad}</button>`).join('')}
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
          <span class="text-[11px] text-gray-400">Dagitim hedefi</span>
          <select id="st-hedef" class="mt-1 rounded-lg border border-white/10 bg-black/30 px-3 py-2 text-sm text-white">
            ${hedefler.length
              ? hedefler.map((h) => `<option value="${esc(h.id)}">${esc(h.label)} (${esc(h.connectorType)})</option>`).join('')
              : '<option value="">Hedef tanimlanmadi</option>'}
          </select>
        </label>
        <button id="st-onizle" class="rounded-lg border border-white/10 px-3 py-1.5 text-xs text-white hover:bg-white/10">Onizle</button>
        <button id="st-teslim" class="rounded-lg bg-sky-500/90 px-3 py-1.5 text-xs font-semibold text-black hover:bg-sky-400">Hedefe teslim et</button>
      </div>
      <div class="text-[10px] text-gray-500">
        Teslim, iceriginizin sayfada gorundugu anlamina gelmez. Teslimden sonra "Canlida dogrula"
        adimi sayfayi bagimsiz olarak ceker ve alanlari karsilastirir.
      </div>

      ${deployments.length ? `<div class="space-y-2">
        <div class="text-[11px] uppercase tracking-wide text-gray-500">Dagitim gecmisi</div>
        ${deployments.slice(0, 8).map((d) => `<div class="rounded-lg border border-white/5 bg-white/5 p-2.5">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div class="text-[11px] text-gray-400">${esc(d.connectorType)} · ${esc(studioTarih(d.createdAt))}</div>
            ${studioDagitimRozeti(d)}
          </div>
          ${d.failureReason ? `<div class="mt-1 text-[10px] text-red-300">${esc(d.failureReason)}</div>` : ''}
          <div class="mt-2 flex flex-wrap gap-1.5">
            ${d.state === 'DELIVERED' ? `<button data-st-dogrula="${esc(d.id)}" class="rounded border border-white/10 px-2 py-0.5 text-[10px] text-white hover:bg-white/10">Canlida dogrula</button>` : ''}
            ${d.state === 'LIVE' ? `<button data-st-etki="${esc(d.id)}" class="rounded border border-white/10 px-2 py-0.5 text-[10px] text-white hover:bg-white/10">Etkiyi olc</button>` : ''}
            ${['DELIVERED', 'LIVE', 'VERIFIED'].includes(d.state) ? `<button data-st-geri="${esc(d.id)}" class="rounded border border-amber-500/30 px-2 py-0.5 text-[10px] text-amber-300 hover:bg-amber-500/10">Geri al</button>` : ''}
          </div>
        </div>`).join('')}
      </div>` : '<div class="text-xs text-gray-500">Bu sayfa icin henuz dagitim yok.</div>'}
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

  // Canli onizleme + sayaclar.
  const baglaCanli = (id, isle) => document.getElementById(id)?.addEventListener('input', isle);
  baglaCanli('st-title', () => {
    const v = document.getElementById('st-title').value;
    document.getElementById('st-preview-title').textContent = v || 'Baslik girilmedi';
    document.getElementById('st-title-sayac').innerHTML = studioSayacRozeti([...v].length, 30, 60);
    studioKirliGoster();
  });
  baglaCanli('st-desc', () => {
    const v = document.getElementById('st-desc').value;
    document.getElementById('st-preview-desc').textContent = v || 'Meta aciklamasi girilmedi.';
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
     ⚠️ Panelde elle `{'@context','@type'}` uretmek zorunlu alanlari ATLIYORDU
        ve kullanici "sablon aldim" sanip dogrulamadan gecemeyen bir schema ile
        kaliyordu. Sablonun tek kaynagi sunucudaki REQUIRED_FIELDS listesi. */
  kap.querySelectorAll('[data-st-schema]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const tur = btn.getAttribute('data-st-schema');
      const alan = document.getElementById('st-schema');
      if (alan.value.trim() && !confirm('Mevcut schema degistirilsin mi?')) return;
      try {
        const { template } = await api(`/api/v1/studio/${encodeURIComponent(tid)}/schema/template/${encodeURIComponent(tur)}`);
        alan.value = JSON.stringify(template, null, 2);
        studioKirliGoster();
        studioSchemaDogrula(tid);
      } catch (err) {
        toast(err.message || 'Sablon alinamadi.', 'error');
      }
    });
  });

  // Schema alani odaktan cikinca dogrula (her tus vurusunda degil).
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
 * ⚠️ ENGELLEYEN ve UYARI ayri gosteriliyor: gecersiz schema onayi ENGELLER,
 *    onerilen alan eksikligi ENGELLEMEZ. Ikisini ayni renkte gostermek,
 *    kullaniciyi engellemeyen bir uyari yuzunden ugrastirirdi.
 */
async function studioSchemaDogrula(tid) {
  const alan = document.getElementById('st-schema');
  const kutu = document.getElementById('st-schema-sonuc');
  if (!alan || !kutu) return;

  const ham = alan.value.trim();
  if (!ham) { kutu.innerHTML = '<span class="text-gray-500">Schema bos (bu bir hata degil).</span>'; return; }

  let govde;
  try { govde = JSON.parse(ham); }
  catch {
    kutu.innerHTML = '<span class="text-red-300">Gecerli JSON degil. Bu haliyle revision ONAYLANAMAZ.</span>';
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
        ${sonuc.valid ? 'Schema gecerli' : `Schema gecersiz (${engelleyen.length} engelleyici)`}
        ${sonuc.types?.length ? `<span class="text-gray-500 font-normal">· ${sonuc.types.map(esc).join(', ')}</span>` : ''}
      </div>
      ${engelleyen.map((i) => `<div class="text-red-300">${esc(i.message)}</div>`).join('')}
      ${uyarilar.map((i) => `<div class="text-amber-300">${esc(i.message)}</div>`).join('')}
      ${!sonuc.valid ? '<div class="text-gray-500 mt-1">Gecersiz schema ile revision onaylanamaz.</div>' : ''}`;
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
    catch { toast('Schema gecerli JSON degil.', 'error'); return; }
  }

  try {
    const { revision, validation } = await api(
      `/api/v1/studio/${encodeURIComponent(tid)}/documents/${encodeURIComponent(documentId)}/revisions`,
      { method: 'POST', body: { seo: { ...form, schemaJson } } }
    );
    studioDurum.temizForm = JSON.stringify(studioFormOku());
    studioKirliGoster();
    studioDogrulamaGoster(validation);
    if (validation?.passed) {
      toast('Revision olusturuldu ve dogrulamayi gecti.', 'ok');
      studioIncelemeAkisi(tid, revision.id);
    } else {
      toast('Revision olusturuldu ama dogrulamayi GECEMEDI.', 'info');
    }
  } catch (err) {
    toast(err.message || 'Revision olusturulamadi.', 'error');
  }
}

/** Dogrulama bulgularini gosterir. Engelleyen ve uyari AYRI. */
function studioDogrulamaGoster(validation) {
  const kap = document.getElementById('st-diff');
  if (!kap || !validation) return;
  const engelleyen = (validation.issues || []).filter((i) => i.severity === 'error');
  const uyarilar = (validation.issues || []).filter((i) => i.severity !== 'error');

  kap.classList.remove('hidden');
  kap.innerHTML = `
    <div class="rounded-xl border ${engelleyen.length ? 'border-red-500/30 bg-red-500/5' : 'border-emerald-500/30 bg-emerald-500/5'} p-3">
      <div class="text-xs font-semibold ${engelleyen.length ? 'text-red-200' : 'text-emerald-200'}">
        ${engelleyen.length ? `Dogrulama basarisiz (${engelleyen.length} engelleyici bulgu)` : 'Dogrulama gecti'}
      </div>
      ${engelleyen.length ? `<ul class="mt-2 space-y-1">
        ${engelleyen.map((i) => `<li class="text-[11px] text-red-300">${esc(i.message)}</li>`).join('')}
      </ul>` : ''}
      ${uyarilar.length ? `<ul class="mt-2 space-y-1">
        ${uyarilar.map((i) => `<li class="text-[11px] text-amber-300">${esc(i.message)}</li>`).join('')}
      </ul>` : ''}
    </div>`;
}

/** Onaya goturen akis: once/sonra farki, sonra incele ve onayla. */
async function studioIncelemeAkisi(tid, revisionId) {
  try {
    const { diff, scorePreview } = await api(`/api/v1/studio/${encodeURIComponent(tid)}/revisions/${encodeURIComponent(revisionId)}`);
    const kap = document.getElementById('st-diff');
    if (!kap) return;

    /* ⚠️⚠️ KUTUYU BURADA ACIYORUZ (08-17 hata duzeltmesi). `#st-diff` varsayilan
       olarak `hidden`; onu kaldiran tek yer `studioDogrulamaGoster`di. AI Writer
       yolunda dogrulama GECTIGINDE o fonksiyon cagrilmiyordu, dolayisiyla fark
       ve "Onayla" dugmesi DOM'a giriyor ama GORUNMUYORDU. Iceriği ekleyen
       fonksiyon gorunurlugu de garanti etmeli.
       ⚠️ Onceki blok da siliniyor: `insertAdjacentHTML` ust uste eklediginden
          ikinci calistirmada iki tane "Onayla" dugmesi olusuyordu. */
    kap.classList.remove('hidden');
    kap.querySelector('[data-st-diff-blok]')?.remove();

    const temel = { live: 'canli sayfa', previous_revision: 'onceki revision', empty: 'bos' }[diff.baseline] || diff.baseline;
    const satirlar = (diff.changes || []).map((c) => `
      <div class="rounded-lg border border-white/5 bg-white/5 p-2">
        <div class="text-[10px] uppercase tracking-wide text-gray-500">${esc(c.field)}</div>
        <div class="mt-1 grid gap-1 sm:grid-cols-2">
          <div class="rounded bg-red-500/10 px-2 py-1 text-[11px] text-red-200 break-words"><span class="text-red-400/70">once:</span> ${esc(String(c.before ?? '(bos)').slice(0, 300))}</div>
          <div class="rounded bg-emerald-500/10 px-2 py-1 text-[11px] text-emerald-200 break-words"><span class="text-emerald-400/70">sonra:</span> ${esc(String(c.after ?? '(bos)').slice(0, 300))}</div>
        </div>
      </div>`).join('');

    kap.insertAdjacentHTML('beforeend', `
      <div data-st-diff-blok class="mt-3 rounded-xl border border-white/10 bg-white/5 p-3">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div class="text-xs font-semibold text-white">Once/sonra farki <span class="text-gray-500 font-normal">· karsilastirma temeli: ${esc(temel)}</span></div>
          ${typeof scorePreview?.scoreDelta === 'number'
            ? `<span class="text-[11px] ${scorePreview.scoreDelta >= 0 ? 'text-emerald-300' : 'text-red-300'}">Puan ${scorePreview.scoreDelta >= 0 ? '+' : ''}${scorePreview.scoreDelta}</span>`
            : ''}
        </div>
        ${satirlar || '<div class="mt-2 text-[11px] text-gray-500">Degisiklik yok.</div>'}
        ${(scorePreview?.introduced || []).length
          ? `<div class="mt-2 text-[11px] text-amber-300">Bu degisiklik yeni sorun getiriyor: ${(scorePreview.introduced).map(esc).join(', ')}</div>`
          : ''}
        <div class="mt-3 flex flex-wrap gap-2">
          <button id="st-incele" class="rounded-lg border border-white/10 px-3 py-1.5 text-xs text-white hover:bg-white/10">Incelemeye gonder</button>
          <button id="st-onayla" class="rounded-lg bg-emerald-500/90 px-3 py-1.5 text-xs font-semibold text-black hover:bg-emerald-400">Onayla</button>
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
        toast('Revision onaylandi. Dagitim icin hedef secin.', 'ok');
        studioDokumanAc(tid, studioDurum.documentId);
      } catch (err) { toast(err.message || 'Onaylanamadi.', 'error'); }
    });
  } catch (err) {
    toast(err.message || 'Fark alinamadi.', 'error');
  }
}

async function studioAnalizEt(tid, documentId) {
  toast('Sayfa analiz ediliyor...', 'info');
  try {
    const { analysis, degraded, degradedReason } = await api(
      `/api/v1/studio/${encodeURIComponent(tid)}/documents/${encodeURIComponent(documentId)}/analyze`,
      { method: 'POST' }
    );
    if (degraded) toast(`Analiz EKSIK tamamlandi (${degradedReason}). Sonuc guvenilir degil.`, 'info');
    else toast(`Analiz tamamlandi. Puan: ${analysis.score}`, 'ok');
    studioDokumanAc(tid, documentId);
  } catch (err) {
    toast(err.message || 'Analiz basarisiz.', 'error');
  }
}

/**
 * AI uretimini KUYRUGA alir ve sonucu bekler.
 *
 * ⚠️⚠️ UC ARTIK 202 DONUYOR, revision DEGIL. Uretim istek icinde degil
 *    kuyrukta calisiyor (gerekce controllers/studioController.js icinde:
 *    LLM zaman asiminda kullanici tekrar basip IKINCI fatura yazdiriyordu).
 *    Panel bu yuzden "kuyruga alindi" diyor ve revision listesini yoklayarak
 *    sonucu yakaliyor.
 *
 * ⚠️ YOKLAMA SINIRLI: 20 tur x 3 sn = 60 sn. Sonsuz yoklama, sekmeyi acik
 *    birakan kullanicida sonsuza dek istek uretirdi. Sure dolunca "hazir
 *    oldugunda listede gorunecek" diyoruz; is kuyrukta yasamaya devam ediyor.
 */
async function studioAiUret(tid, documentId, task) {
  /* ⚠️⚠️ NESIL KORUMASI (08-17 hata duzeltmesi). Bu dongu 60 saniye boyunca
     (20 tur x 3 sn) calisiyor ve bittiginde `#st-diff` kabini TAZE arayip
     iceriye "Onayla" dugmesi basiyor. Kullanici bu sure icinde BASKA bir
     dokumana gecerse o kap artik YENI dokumanin kabi oluyordu: A sayfasinin
     farki ve onay dugmesi B sayfasinin ekranina basiliyor, dinleyici de A'nin
     revision'ini onayliyordu. Yani kullanici B'ye bakarken A'yi dagitim
     kapisindan geciriyordu; yanlis sayfa yayina aliniyordu.
     Ayrica `kap` yeniden cizim sonrasi DOM'dan kopmus bir dugum oldugu icin
     "Uretilen taslak" kutusu hicbir yere yazilmiyor, uretim kullanici icin
     sessizce kayboluyordu.
     Cozum, panelin tarama dongusunde (`runScan`) zaten kullanilan kalip:
     her turda neslin ve acik dokumanin hala ayni oldugunu dogrula. */
  const nesil = ++studioAiNesil;
  const gecerliMi = () => nesil === studioAiNesil && studioDurum.documentId === documentId;

  const kap = document.getElementById('st-writer-sonuc');
  if (kap) kap.innerHTML = studioYukleniyor(2);

  // Uretim oncesi en yuksek revision numarasi: yenisini bundan ayirt edecegiz.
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
    toast(err.message || 'Uretim kuyruga alinamadi.', 'error');
    return;
  }

  if (kap) {
    kap.innerHTML = `<div class="rounded-xl border border-white/10 bg-white/5 p-3 text-xs text-gray-300" aria-busy="true" aria-live="polite">
      Icerik uretiliyor... Bu islem yapay zeka cagrisi icerdigi icin yarim dakikayi bulabilir.
    </div>`;
  }

  for (let tur = 0; tur < 20; tur += 1) {
    await new Promise((r) => setTimeout(r, 3000));
    // ⚠️ Kullanici baska bir dokumana ya da siteye gectiyse SESSIZCE cik.
    if (!gecerliMi()) return;
    let detay;
    try {
      detay = await api(`/api/v1/studio/${encodeURIComponent(tid)}/documents/${encodeURIComponent(documentId)}`);
    } catch { continue; }

    const yeni = (detay.revisions || []).find((r) => (r.revisionNumber || 0) > oncekiEnYuksek);
    if (!yeni) {
      /* ⚠️⚠️ ISIN DURUMUNU DA SORUYORUZ (08-17 hata duzeltmesi). Eskiden yalniz
         revision listesi yoklaniyordu; is kota dolu diye ATLANIRSA kuyrukta
         `{skipped}` ile BASARIYLA bitiyor ve yeni revision HIC olusmuyor. Panel
         20 tur boyunca bosa bakip "Uretim hala suruyor" yaziyordu: asla
         gorunmeyecek bir sey icin. Kullanici kotasinin doldugunu bu ekranda hic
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
              || (job.status === 'SKIPPED' ? 'Islem atlandi.'
                : job.status === 'PAUSED' ? 'Bu is gecici bir saglayici arizasi yuzunden duraklatildi; operatore bildirildi.'
                : 'Uretim basarisiz oldu.');
            if (kap) {
              kap.innerHTML = `<div class="rounded-xl border border-amber-500/20 bg-amber-500/5 p-3 text-xs text-amber-200">
                ${esc(sebep)}
              </div>`;
            }
            toast(sebep, 'error');
            return;
          }
        } catch { /* izleyici okunamadi: dongu revision beklemeye devam etsin */ }
      }
      continue;
    }

    if (kap) {
      kap.innerHTML = `
        <div class="rounded-xl border border-white/10 bg-white/5 p-3">
          <div class="flex items-center justify-between gap-2">
            <div class="text-xs font-semibold text-white">Uretilen taslak</div>
            ${studioRevisionRozeti(yeni)}
          </div>
          ${yeni.rationale ? `<div class="mt-2 text-[11px] text-gray-400"><span class="text-gray-500">Neden:</span> ${esc(yeni.rationale)}</div>` : ''}
          ${yeni.seo?.title ? `<div class="mt-2 text-xs text-white">${esc(yeni.seo.title)}</div>` : ''}
          ${yeni.seo?.metaDescription ? `<div class="text-[11px] text-gray-400">${esc(yeni.seo.metaDescription)}</div>` : ''}
        </div>`;
    }

    // ⚠️ Yaziya BASMADAN once son bir kez dogrula: iki `await` arasinda
    //    kullanici dokuman degistirmis olabilir.
    if (!gecerliMi()) return;
    if (yeni.validationState === 'PASSED') {
      studioIncelemeAkisi(tid, yeni.id);
    } else {
      /* Dogrulama raporu revision uzerinde duruyor; ayrica cagirmiyoruz. */
      studioDogrulamaGoster(yeni.validationReport ? { issues: yeni.validationReport.issues || [], passed: false } : null);
      toast('Uretilen icerik dogrulamayi gecemedi; incelemeniz gerekiyor.', 'info');
    }
    return;
  }

  if (kap) {
    kap.innerHTML = `<div class="rounded-xl border border-white/10 bg-white/5 p-3 text-xs text-gray-400">
      Uretimin sonucunu bu sure icinde goremedik. Is hala kuyrukta olabilir; sayfayi
      birazdan yenileyip revision listesine bakin.
    </div>`;
  }
}

async function studioOnizle(tid) {
  const revisionId = studioDurum.sonRevision?.id;
  const targetId = document.getElementById('st-hedef')?.value;
  if (!revisionId) { toast('Once bir revision olusturun.', 'info'); return; }
  if (!targetId) { toast('Dagitim hedefi secin.', 'info'); return; }
  try {
    const { preview } = await api(`/api/v1/studio/${encodeURIComponent(tid)}/revisions/${encodeURIComponent(revisionId)}/preview`,
      { method: 'POST', body: { targetId } });
    const dosyalar = Object.keys(preview.artifacts || {});
    toast(dosyalar.length ? `Onizleme hazir: ${dosyalar.join(', ')}` : 'Onizleme hazir.', 'ok');
  } catch (err) {
    toast(err.message || 'Onizlenemedi.', 'error');
  }
}

async function studioTeslimEt(tid) {
  const revisionId = studioDurum.sonRevision?.id;
  const targetId = document.getElementById('st-hedef')?.value;
  if (!revisionId) { toast('Once bir revision olusturun.', 'info'); return; }
  if (!targetId) { toast('Dagitim hedefi secin.', 'info'); return; }

  try {
    const sonuc = await api(`/api/v1/studio/${encodeURIComponent(tid)}/revisions/${encodeURIComponent(revisionId)}/deliver`,
      { method: 'POST', body: { targetId } });
    if (sonuc.deployment.state === 'FAILED') {
      toast(`Teslim basarisiz: ${sonuc.deployment.failureReason || 'bilinmeyen'}`, 'error');
    } else {
      /* ⚠️ "Yayinlandi" DEMIYORUZ. Teslim edilmis olmak canlida gorunmek degil. */
      toast('Teslim edildi. Canlida gorundugunu dogrulamak icin "Canlida dogrula" adimini calistirin.', 'ok');
    }
    if (sonuc.conflicts?.length) {
      toast(`Sitede baska SEO eklentisi aktif: ${sonuc.conflicts.join(', ')}. Okami yinelenen etiket uretmiyor.`, 'info');
    }
    studioDokumanAc(tid, studioDurum.documentId);
  } catch (err) {
    toast(err.message || 'Teslim edilemedi.', 'error');
  }
}

async function studioCanliDogrula(tid, deploymentId) {
  toast('Canli sayfa cekiliyor...', 'info');
  try {
    const { deployment, verification } = await api(
      `/api/v1/studio/${encodeURIComponent(tid)}/deployments/${encodeURIComponent(deploymentId)}/verify`, { method: 'POST' });
    if (deployment.state === 'LIVE') toast('Canlida dogrulandi.', 'ok');
    else toast(verification?.note || 'Canlida dogrulanamadi.', 'info');
    studioDokumanAc(tid, studioDurum.documentId);
  } catch (err) {
    toast(err.message || 'Dogrulanamadi.', 'error');
  }
}

async function studioEtkiOlc(tid, deploymentId) {
  try {
    const { verdict } = await api(
      `/api/v1/studio/${encodeURIComponent(tid)}/deployments/${encodeURIComponent(deploymentId)}/measure-impact`, { method: 'POST' });
    if (!verdict.measured) {
      /* Olculememek bir ARIZA DEGIL; sebebi kullaniciya aynen soyluyoruz. */
      toast(verdict.message || 'Etki olculemedi.', 'info');
    } else {
      toast(`Etki olculdu: ${verdict.delta >= 0 ? '+' : ''}${verdict.delta} puan (nedensellik iddiasi yok).`, 'ok');
    }
    studioDokumanAc(tid, studioDurum.documentId);
  } catch (err) {
    toast(err.message || 'Olculemedi.', 'error');
  }
}

async function studioGeriAl(tid, deploymentId) {
  if (!confirm('Bu dagitim geri alinacak ve onceki bilinen iyi hal hedefe yeniden teslim edilecek. Devam edilsin mi?')) return;
  try {
    await api(`/api/v1/studio/${encodeURIComponent(tid)}/deployments/${encodeURIComponent(deploymentId)}/rollback`,
      { method: 'POST', body: { reason: 'Panelden geri alindi' } });
    toast('Geri alma teslim edildi. Canlida dogrulamayi unutmayin.', 'ok');
    studioDokumanAc(tid, studioDurum.documentId);
  } catch (err) {
    toast(err.message || 'Geri alinamadi.', 'error');
  }
}

// ═══════════════════════ Marka Profili ═══════════════════════

/* Kilitlenebilir alanlar. Sunucudaki LOCKABLE_FIELDS ile AYNI olmak zorunda;
   ayrisirsa kullanici burada kilitler, sunucu 400 doner. */
const STUDIO_KILITLENEBILIR = [
  ['phone', 'Telefon'],
  ['email', 'E-posta'],
  ['address', 'Adres'],
  ['legalName', 'Resmi ad'],
  ['foundingYear', 'Kurulus yili'],
  ['offerings', 'Hizmet/urunler'],
  ['warrantyTerms', 'Garanti kosullari'],
  ['deliveryTerms', 'Teslimat kosullari'],
  ['certifications', 'Sertifikalar'],
];

async function studioMarkaProfili(tid) {
  const kap = document.getElementById('studio-brand');
  if (!kap) return;
  kap.innerHTML = studioYukleniyor(4);

  try {
    const { profile, completeness } = await api(`/api/v1/studio/${encodeURIComponent(tid)}/brand-profile`);
    const p = profile || {};
    const kilitli = Array.isArray(p.lockedFields) ? p.lockedFields : [];
    const liste = (v) => (Array.isArray(v) ? v.join(', ') : '');
    const satirlar = (v) => (Array.isArray(v) ? v.map((x) => `${x.name || ''}${x.price ? ` | ${x.price}` : ''}`).join('\n') : '');

    kap.innerHTML = `
      <div class="rounded-2xl border border-white/10 bg-white/5 p-4 space-y-4">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div class="text-sm font-semibold text-white">Marka Profili</div>
            <div class="text-[11px] text-gray-400">AI yalnizca buradaki bilgileri kullanabilir. Burada olmayan bir olguyu YAZAMAZ.</div>
          </div>
          <div class="text-xs ${completeness.percent >= 70 ? 'text-emerald-300' : 'text-amber-300'}">Doluluk: %${completeness.percent}</div>
        </div>

        ${completeness.missing.length ? `<div class="rounded-lg border border-amber-500/20 bg-amber-500/5 p-2.5 text-[11px] text-amber-200">
          Eksik alanlar: ${completeness.missing.map(esc).join(', ')}. Eksik bilgi, AI ciktisinin reddedilmesine yol acar.
        </div>` : ''}

        <div class="grid gap-3 sm:grid-cols-2">
          ${[
            ['bp-legalName', 'Resmi isletme adi', p.legalName || '', 'text'],
            ['bp-phone', 'Telefon', p.phone || '', 'text'],
            ['bp-email', 'E-posta', p.email || '', 'email'],
            ['bp-address', 'Adres', p.address || '', 'text'],
            ['bp-foundingYear', 'Kurulus yili', p.foundingYear || '', 'number'],
          ].map(([id, etiket, deger, tur]) => `<label class="block">
            <span class="text-[11px] text-gray-400">${etiket}</span>
            <input id="${id}" type="${tur}" value="${esc(String(deger))}" class="mt-1 w-full rounded-lg border border-white/10 bg-black/30 px-3 py-2 text-sm text-white">
          </label>`).join('')}
          <label class="block">
            <span class="text-[11px] text-gray-400">Hizmet verilen bolgeler <span class="text-gray-600">· virgulle ayirin</span></span>
            <input id="bp-serviceAreas" type="text" value="${esc(liste(p.serviceAreas))}" class="mt-1 w-full rounded-lg border border-white/10 bg-black/30 px-3 py-2 text-sm text-white">
          </label>
        </div>

        <label class="block">
          <span class="text-[11px] text-gray-400">Hizmet / urunler <span class="text-gray-600">· her satir: ad | fiyat</span></span>
          <textarea id="bp-offerings" rows="4" class="mt-1 w-full rounded-lg border border-white/10 bg-black/30 px-3 py-2 text-sm text-white">${esc(satirlar(p.offerings))}</textarea>
          <span class="mt-1 block text-[10px] text-gray-500">Burada olmayan bir hizmet ya da fiyat iceriklerde GECEMEZ.</span>
        </label>

        <div class="grid gap-3 sm:grid-cols-2">
          <label class="block">
            <span class="text-[11px] text-gray-400">Garanti kosullari</span>
            <textarea id="bp-warrantyTerms" rows="2" class="mt-1 w-full rounded-lg border border-white/10 bg-black/30 px-3 py-2 text-sm text-white">${esc(p.warrantyTerms || '')}</textarea>
          </label>
          <label class="block">
            <span class="text-[11px] text-gray-400">Teslimat kosullari</span>
            <textarea id="bp-deliveryTerms" rows="2" class="mt-1 w-full rounded-lg border border-white/10 bg-black/30 px-3 py-2 text-sm text-white">${esc(p.deliveryTerms || '')}</textarea>
          </label>
          <label class="block">
            <span class="text-[11px] text-gray-400">Sertifikalar <span class="text-gray-600">· her satir: ad | veren | yil</span></span>
            <textarea id="bp-certifications" rows="2" class="mt-1 w-full rounded-lg border border-white/10 bg-black/30 px-3 py-2 text-sm text-white">${esc(Array.isArray(p.certifications) ? p.certifications.map((c) => [c.name, c.issuer, c.year].filter(Boolean).join(' | ')).join('\n') : '')}</textarea>
          </label>
          <label class="block">
            <span class="text-[11px] text-gray-400">Marka dili</span>
            <textarea id="bp-toneOfVoice" rows="2" class="mt-1 w-full rounded-lg border border-white/10 bg-black/30 px-3 py-2 text-sm text-white">${esc(p.toneOfVoice || '')}</textarea>
          </label>
          <label class="block">
            <span class="text-[11px] text-gray-400">Yasak ifadeler <span class="text-gray-600">· virgulle</span></span>
            <input id="bp-bannedPhrases" type="text" value="${esc(liste(p.bannedPhrases))}" class="mt-1 w-full rounded-lg border border-white/10 bg-black/30 px-3 py-2 text-sm text-white">
          </label>
          <label class="block">
            <span class="text-[11px] text-gray-400">Onaylanmayan iddialar <span class="text-gray-600">· virgulle</span></span>
            <input id="bp-disallowedClaims" type="text" value="${esc(liste(p.disallowedClaims))}" class="mt-1 w-full rounded-lg border border-white/10 bg-black/30 px-3 py-2 text-sm text-white">
          </label>
        </div>

        <div>
          <div class="text-[11px] uppercase tracking-wide text-gray-500 mb-1">Kilitli alanlar</div>
          <div class="text-[10px] text-gray-500 mb-2">Kilitli bir alanin degerini AI YAZAMAZ; yalnizca yer tutucu kullanir ve gercek deger sonradan konur.</div>
          <div class="flex flex-wrap gap-2">
            ${STUDIO_KILITLENEBILIR.map(([alan, etiket]) => `<label class="inline-flex items-center gap-1.5 rounded-lg border border-white/10 px-2 py-1 text-[11px] text-gray-300">
              <input type="checkbox" data-bp-lock="${alan}" ${kilitli.includes(alan) ? 'checked' : ''} class="rounded border-white/20 bg-black/30">
              ${etiket}
            </label>`).join('')}
          </div>
        </div>

        <div class="flex flex-wrap gap-2 border-t border-white/10 pt-3">
          <button id="bp-kaydet" class="rounded-lg bg-emerald-500/90 px-3 py-1.5 text-xs font-semibold text-black hover:bg-emerald-400">Profili kaydet</button>
          <button id="bp-kilit" class="rounded-lg border border-white/10 px-3 py-1.5 text-xs text-white hover:bg-white/10">Kilitleri kaydet</button>
        </div>
      </div>`;

    document.getElementById('bp-kaydet')?.addEventListener('click', () => studioMarkaKaydet(tid));
    document.getElementById('bp-kilit')?.addEventListener('click', () => studioKilitKaydet(tid));
  } catch (err) {
    kap.innerHTML = studioHataDurumu(err.message || 'Bilinmeyen hata', 'studio-brand-retry');
    document.getElementById('studio-brand-retry')?.addEventListener('click', () => studioMarkaProfili(tid));
  }
}

/** "ad | fiyat" satirlarini yapilandirilmis listeye cevirir. */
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
    /* ⚠️ Bos yil `null` gonderiliyor, 0 DEGIL: sunucu 0'i gecersiz yil sayip
       400 doner ve kullanici "kaydedemiyorum" der. */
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
  const secili = [...document.querySelectorAll('[data-bp-lock]')]
    .filter((el) => el.checked)
    .map((el) => el.getAttribute('data-bp-lock'));
  try {
    await api(`/api/v1/studio/${encodeURIComponent(tid)}/brand-profile/locks`, {
      method: 'PUT', body: { lockedFields: secili },
    });
    toast(`${secili.length} alan kilitlendi.`, 'ok');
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
      <div class="rounded-2xl border border-white/10 bg-white/5 p-4 space-y-4">
        <div>
          <div class="text-sm font-semibold text-white">Dagitim hedefleri ve baglantilar</div>
          <div class="text-[11px] text-gray-400">Icerigi nereye teslim edecegimizi burada tanimlarsiniz.</div>
        </div>

        <div class="flex flex-wrap items-end gap-2">
          <label class="block">
            <span class="text-[11px] text-gray-400">Hedef turu</span>
            <select id="ins-tur" class="mt-1 rounded-lg border border-white/10 bg-black/30 px-3 py-2 text-sm text-white">
              ${connectors.map((c) => `<option value="${esc(c.connectorType)}">${esc(c.connectorType)}</option>`).join('')}
            </select>
          </label>
          <label class="block">
            <span class="text-[11px] text-gray-400">Etiket</span>
            <input id="ins-etiket" type="text" placeholder="Ana site" class="mt-1 rounded-lg border border-white/10 bg-black/30 px-3 py-2 text-sm text-white">
          </label>
          <button id="ins-hedef-ekle" class="rounded-lg border border-white/10 px-3 py-1.5 text-xs text-white hover:bg-white/10">Hedef ekle</button>
          <button id="ins-sir-uret" class="rounded-lg bg-sky-500/90 px-3 py-1.5 text-xs font-semibold text-black hover:bg-sky-400">Baglanti anahtari uret</button>
        </div>

        <div id="ins-sir-kutu"></div>

        <div>
          <div class="text-[11px] uppercase tracking-wide text-gray-500 mb-2">Hedefler</div>
          ${targets.length ? `<div class="space-y-1.5">
            ${targets.map((t) => `<div class="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-white/5 bg-white/5 p-2.5 text-xs">
              <span class="text-white">${esc(t.label)} <span class="text-gray-500">(${esc(t.connectorType)})</span></span>
              <button data-ins-saglik="${esc(t.id)}" class="rounded border border-white/10 px-2 py-0.5 text-[10px] text-white hover:bg-white/10">Baglantiyi sina</button>
            </div>`).join('')}
          </div>` : '<div class="text-xs text-gray-500">Henuz hedef yok.</div>'}
        </div>

        <div>
          <div class="text-[11px] uppercase tracking-wide text-gray-500 mb-2">Baglanti anahtarlari</div>
          ${installations.length ? `<div class="space-y-1.5">
            ${installations.map((i) => `<div class="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-white/5 bg-white/5 p-2.5 text-xs">
              <span class="${i.status === 'ACTIVE' ? 'text-white' : 'text-gray-500 line-through'}">
                ${esc(i.connectorType)} · son 4 hane: ${esc(i.secretHint || '----')} · ${esc(studioTarih(i.createdAt))}
              </span>
              ${i.status === 'ACTIVE'
                ? `<button data-ins-iptal="${esc(i.id)}" class="rounded border border-red-500/30 px-2 py-0.5 text-[10px] text-red-300 hover:bg-red-500/10">Iptal et</button>`
                : '<span class="text-[10px] text-gray-500">iptal edildi</span>'}
            </div>`).join('')}
          </div>` : '<div class="text-xs text-gray-500">Henuz anahtar uretilmedi. WordPress teslimi icin anahtar gerekli.</div>'}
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
       (`#st-hedef`) o besliyor. Hedef ekledikten sonra yalnizca kurulum listesi
       tazeleniyordu: hedef orada beliriyor ama secici bos kaliyor, "Hedefe teslim
       et" her seferinde "Dagitim hedefi secin." diyordu. Kullanici hedefi
       ekledigi halde teslim edemiyor ve cikis yolu (dokumani kapatip yeniden
       acmak) hicbir yerde yazmiyordu. Bu, ilk kurulumun DOGAL sirasi: teslime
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
         kopyalamayi kacirana "yeniden goster" arayisi yasatirdi; boyle bir uc
         YOK ve olmamali. */
      kutu.innerHTML = `<div class="rounded-lg border border-amber-500/30 bg-amber-500/5 p-3">
        <div class="text-xs font-semibold text-amber-200">Baglanti anahtari (yalnizca simdi gorunur)</div>
        <div class="mt-2 flex flex-wrap items-center gap-2">
          <code class="select-all break-all rounded bg-black/40 px-2 py-1 text-[11px] text-emerald-200">${esc(secret)}</code>
          <button id="ins-kopyala" class="rounded border border-white/10 px-2 py-0.5 text-[10px] text-white hover:bg-white/10">Kopyala</button>
        </div>
        <div class="mt-2 text-[10px] text-amber-200/80">${esc(note || '')}</div>
        <div class="mt-1 text-[10px] text-gray-400">WordPress: Okami eklentisi ayarlarinda "Baglanti anahtari" alanina yapistirin.</div>
      </div>`;
      document.getElementById('ins-kopyala')?.addEventListener('click', async () => {
        try { await navigator.clipboard.writeText(secret); toast('Kopyalandi.', 'ok'); }
        catch { toast('Kopyalanamadi; elle secip kopyalayin.', 'info'); }
      });
    }
    studioKurulumlar(tid);
  } catch (err) {
    toast(err.message || 'Anahtar uretilemedi.', 'error');
  }
}

async function studioSirIptal(tid, installationId) {
  if (!confirm('Bu anahtar iptal edilecek. Bu anahtari kullanan siteler teslim alamaz. Devam edilsin mi?')) return;
  try {
    await api(`/api/v1/studio/${encodeURIComponent(tid)}/installations/${encodeURIComponent(installationId)}`, { method: 'DELETE' });
    toast('Anahtar iptal edildi.', 'ok');
    studioKurulumlar(tid);
  } catch (err) {
    toast(err.message || 'Iptal edilemedi.', 'error');
  }
}

async function studioHedefSina(tid, targetId) {
  const kap = document.getElementById('ins-saglik');
  if (kap) kap.innerHTML = studioYukleniyor(1);
  try {
    const { health } = await api(`/api/v1/studio/${encodeURIComponent(tid)}/targets/${encodeURIComponent(targetId)}/health`);
    if (!kap) return;
    kap.innerHTML = `<div class="rounded-lg border ${health.ok ? 'border-emerald-500/30 bg-emerald-500/5' : 'border-amber-500/30 bg-amber-500/5'} p-3 text-xs">
      <div class="${health.ok ? 'text-emerald-200' : 'text-amber-200'} font-semibold">${health.ok ? 'Baglanti calisiyor' : 'Baglanti sorunlu'}</div>
      ${health.notes ? `<div class="mt-1 text-gray-300">${esc(health.notes)}</div>` : ''}
      ${(health.conflicts || []).length ? `<div class="mt-1 text-amber-300">Cakisan eklentiler: ${health.conflicts.map(esc).join(', ')}</div>` : ''}
    </div>`;
  } catch (err) {
    if (kap) kap.innerHTML = `<div class="text-xs text-red-300">${esc(err.message || 'Sinanamadi.')}</div>`;
  }
}

/**
 * Studio ekranini kurar (ekran gorunur olunca cagriliyor).
 *
 * ⚠️ TENANT SECILI DEGILSE SESSIZ KALMIYORUZ. Eskiden `if (!tid) return;`
 *    yaziyordu; o durumda kullanici bos bir ekran gorup neyin eksik oldugunu
 *    anlayamazdi. Bos durum bir HATA degil, bir YONLENDIRME.
 */
async function wireStudio(tid) {
  /* ⚠️⚠️ SIRA BAGIMLILIGI KIRILDI (08-17). `selectedTenantId` BASKA bir
     ekranin (`wireOverviewData`) yan etkisiyle doluyor ve o istek ASENKRON.
     Studio'ya derin baglantiyla girildiginde ya da portfolyo daha yuklenmemisken
     sekme degistirildiginde tid `null` geliyor ve kullanici, site secili
     olmasina ragmen "once bir site secin" goruyordu.
     Cozum: Studio kendi tenant'ini KENDI cozebiliyor. Baska bir ekranin ne
     zaman bittigine bagimli kalmiyor. */
  if (!tid) {
    try {
      const { tenants } = await api('/api/dashboard/portfolio');
      const liste = Array.isArray(tenants) ? tenants : [];
      const secili = liste.find((t) => typeof t.score === 'number') || liste[0];
      if (secili) {
        tid = secili.id;
        // Ust cubuk ve diger ekranlar da ayni tenant'i gorsun.
        if (typeof selectedTenantId !== 'undefined') selectedTenantId = secili.id;
      }
    } catch { /* portfolyo alinamadi: asagidaki bos durum dogru cevap */ }
  }

  /* ⚠️ Tenant DEGISTIYSE her sey sifirlaniyor. Ilk kurulumda da zararsiz
     (kutular zaten bos), ama site degisiminde ZORUNLU: aksi halde onceki
     musterinin verisi ekranda kalir ve dugmeler eski tenant'a bagli olur. */
  if (studioDurum.tenantId !== (tid || null)) studioSifirla();
  studioDurum.tenantId = tid || null;

  if (!tid) {
    const ozet = document.getElementById('studio-overview');
    const liste = document.getElementById('studio-docs');
    if (ozet) ozet.innerHTML = '';
    if (liste) {
      liste.innerHTML = studioBosDurum(
        'Once bir site secin',
        'Content Studio sayfa bazinda calisir ve hangi siteyle calistigini bilmesi gerekir. Ust cubuktan bir site secin.'
      );
    }
    return;
  }

  studioGenelBakis(tid);
  studioDokumanlar(tid);
  studioMarkaProfili(tid);
  studioKurulumlar(tid);
}
