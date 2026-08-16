/**
 * PANELİN RAKİP YÜZEYLERİ + KURULUM DOSYALARI + AI KİLİDİ HAZIRLIĞI.
 *
 * ⚠️⚠️ TETİKLEYİCİ (08-14 sunucu değişikliği): rakip TAKİBİ ile rakip KEŞFİ
 *    ayrıldı ve ücretsiz kademenin hakkı 0'dan 1'e çıktı. Panelin üç yüzeyi bu
 *    yüzden SESSİZCE yanlışa döndü:
 *      · sihirbazın 3. adımı "otomatik keşif kapalı, bu adımı atlıyoruz" diyor
 *        ve manuel alanı hiç basmıyordu → kullanıcı HAKKI OLAN 1 rakibi
 *        giremiyordu,
 *      · "Rakip ekle" düğmesi "rakipler otomatik keşfediliyor" diyordu → keşif
 *        o pakette ücretli,
 *      · `panelOzellikAcik('competitorsPerSite') === false` dalları artık hiç
 *        koşmuyor (1 > 0), yani yanlarındaki cümleler tek başına kaldı.
 *
 * ⚠️⚠️ İDDİALAR DAVRANIŞSAL: gerçek fonksiyonlar kaynaktan çıkarılıp SAHTE
 *    ORTAMDA ÇALIŞTIRILIYOR. Bu dosyadaki testlerin çoğu ESKİ KODDA DÜŞER
 *    (mutasyonla sınandı; ör. manuel formu gizleyen eski kural geri konduğunda
 *    "hakkı olan rakibi girebiliyor" testi kırmızı veriyor).
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { getPaketLimitleri, getPlanLimits } from '../config/plans.js';
import { panelKaynagi } from './helpers/panelKaynak.js';

const ROOT = path.dirname(fileURLToPath(new URL('../package.json', import.meta.url)));
const APP_JS = panelKaynagi();

/** Yorumsuz kaynak: nöbetçi kendi açıklamasına takılmasın. */
const KOD = APP_JS
  .replace(/\/\*[\s\S]*?\*\//g, '')
  .replace(/^\s*\/\/.*$/gm, '')
  .replace(/<!--[\s\S]*?-->/g, '');

/** Bir fonksiyonun TAM kaynağı: imzadan DENGELİ kapanış parantezine kadar. */
function fonksiyonKaynagi(imza) {
  const at = KOD.indexOf(imza);
  assert.notEqual(at, -1, `fonksiyon bulunamadı: ${imza}`);
  let i = KOD.indexOf('(', at);
  let pd = 0;
  for (; i < KOD.length; i += 1) {
    if (KOD[i] === '(') pd += 1;
    else if (KOD[i] === ')') { pd -= 1; if (pd === 0) { i += 1; break; } }
  }
  i = KOD.indexOf('{', i) + 1;
  let derinlik = 1;
  while (i < KOD.length && derinlik > 0) {
    if (KOD[i] === '{') derinlik += 1;
    else if (KOD[i] === '}') derinlik -= 1;
    i += 1;
  }
  return KOD.slice(at, i);
}

/** İki bilinen sınır arasındaki kaynak dilimi (sabit blokları için). */
function parcaKaynagi(bas, son) {
  const a = KOD.indexOf(bas);
  assert.notEqual(a, -1, `blok bulunamadı: ${bas}`);
  const b = KOD.indexOf(son, a + 1);
  assert.ok(b > a, `blok sonu bulunamadı: ${son}`);
  return KOD.slice(a, b);
}

/** Gerçek fonksiyonu verilen bağlamla çalıştırılabilir hâle getirir. */
function calistir(imza, baglam = {}, ek = '') {
  const ad = imza.replace(/^async\s+/, '').replace(/^function\s+/, '').replace(/\(.*$/, '');
  const adlar = Object.keys(baglam);
  // eslint-disable-next-line no-new-func
  return new Function(...adlar, `${ek}\n${fonksiyonKaynagi(imza)}\nreturn ${ad};`)(
    ...adlar.map((k) => baglam[k]),
  );
}

const ESC = fonksiyonKaynagi('function esc(');

/* ═════════════ 1. SİHİRBAZ 3. ADIM: KEŞİF KAPALI ≠ ADIM KAPALI ═════════════ */

/** 3. adımı gerçek `wizardStepContent` ile çizer (rakip üçlüsü de gerçek). */
function adim3(durum) {
  const onboardingWizard = {
    signup: false, step: 3, odemeBekliyor: false, odendi: false, paket: '',
    url: 'https://ornek.test', normalizedUrl: 'https://ornek.test', reachable: true,
    businessName: 'Ornek', sector: 'Sektor', city: 'Istanbul',
    competitors: [], selectedCompetitorUrls: [], rakipKapali: false, rakipHakki: null,
    installMethod: 'wordpress', loading: false, loadingCompetitors: false, status: null,
    ...durum,
  };
  const govde = [
    ESC,
    fonksiyonKaynagi('function selectedCompetitors()'),
    fonksiyonKaynagi('function rakipHakkiSayisi()'),
    fonksiyonKaynagi('function rakipHakkiDoldu()'),
    fonksiyonKaynagi('function rakipSayacMetni()'),
    fonksiyonKaynagi('function competitorRows()'),
    fonksiyonKaynagi('function wizardStepContent()'),
    'return wizardStepContent;',
  ].join('\n');
  // eslint-disable-next-line no-new-func
  const fabrika = new Function(
    'onboardingWizard', 'wizardField', 'wizardSectorField', 'validationNote',
    'domainLabel', 'WIZARD_STEPS', 'INSTALL_METHODS', 'accountStepContent',
    'billingPaketleri', 'tryPrice', 'faturaAlanlariSihirbaz', 'pct', 'dateTR',
    govde,
  );
  return fabrika(
    onboardingWizard,
    () => '<div class="frow"></div>',
    () => '<div class="frow"></div>',
    () => '',
    (u) => String(u || ''),
    ['Site', 'İşletme', 'Rakipler', 'Kurulum'],
    { wordpress: 'WordPress', cloudflare: 'Cloudflare', manual: 'Manuel' },
    () => '<form id="wizardAccountForm"></form>',
    [], (n) => String(n), () => '', (v) => String(v), (v) => String(v),
  )();
}

test('ücretsiz pakette 3. adım KAPALI DEĞİL: hak yazıyor ve manuel alan açık', () => {
  const html = adim3({ rakipKapali: true, rakipHakki: 1 });
  assert.match(html, /1 rakibi takip edebilirsiniz/,
    'Kullanıcı kaç rakip girebileceğini göremiyor.');
  assert.match(html, /ücretli paketlerde/,
    'Neyin ücretli olduğu (keşif) söylenmiyor.');
  assert.match(html, /id="manualCompetitorForm"/,
    'ESKİ DAVRANIŞ GERİ GELMİŞ: manuel alan basılmıyor, yani ücretsiz kullanıcı '
    + 'hakkı olan 1 rakibi HİÇ giremiyor.');
  assert.ok(!/bu adımı atlıyoruz/.test(html), 'Adım hâlâ "atlanıyor" diye anlatılıyor.');
});

test('hak dolunca form GİZLENİYOR ama DOM\'dan silinmiyor (işaret kaldırılabilsin)', () => {
  const dolu = adim3({
    rakipKapali: true, rakipHakki: 1,
    competitors: [{ name: 'r', url: 'https://r.test' }],
    selectedCompetitorUrls: ['https://r.test'],
  });
  assert.match(dolu, /1 \/ 1 rakip seçili/, 'Sayaç yok.');
  assert.match(dolu, /hakkı doldu/, 'Hak dolduğu söylenmiyor.');
  assert.match(dolu, /id="manualCompetitorForm"[^>]*style="display:none"/,
    'Form ya hiç basılmıyor ya da gizlenmiyor; ikisi de yanlış (silinirse işaret '
    + 'kaldırıldığında geri gelmez, açık kalırsa sunucu keser).');
});

test('hak 0 olan pakette form HİÇ basılmıyor (boşuna veri girdirme)', () => {
  const html = adim3({ rakipKapali: true, rakipHakki: 0 });
  assert.ok(!/id="manualCompetitorForm"/.test(html), 'Hak yokken alan basılıyor.');
  assert.match(html, /rakip takibi yok/, 'Sebep yazılmıyor.');
});

test('hak BİLİNMİYORSA sayı uydurulmuyor ama alan açık kalıyor', () => {
  const html = adim3({ rakipKapali: true, rakipHakki: null });
  assert.match(html, /id="manualCompetitorForm"/, 'Bilmediğimiz için kapatmak yanlış.');
  assert.ok(!/\d+ rakip seçili/.test(html), 'Bilinmeyen hak için sayaç basılıyor.');
  assert.ok(!/\d+ rakibi takip/.test(html), 'Bilinmeyen hak için sayı uyduruluyor.');
});

test('4. adım özeti elle eklenen rakibi GÖSTERİYOR (eski hâli "keşif kapalı" diyordu)', () => {
  const html = adim3({
    step: 4, rakipKapali: true, rakipHakki: 1,
    competitors: [{ name: 'r', url: 'https://r.test' }],
    selectedCompetitorUrls: ['https://r.test'],
  });
  assert.match(html, /1 \/ 1 seçili/,
    'Özet, kullanıcının girdiği rakibi saymıyor; eski metin "otomatik keşif kapalı" idi.');
});

/* ═════════════ 2. 403 GÖVDESİNDEN HAK OKUMA ═════════════ */

test('403 PLAN_UPGRADE_REQUIRED: hak yanıttan okunuyor, istemcide sabit değil', async () => {
  const onboardingWizard = { competitors: [], selectedCompetitorUrls: [], rakipKapali: false, rakipHakki: null, loadingCompetitors: false, normalizedUrl: 'https://x.test', url: '', businessName: '', sector: '', city: '' };
  const hata = Object.assign(new Error('Plan yükseltmesi gerekiyor.'), {
    code: 'PLAN_UPGRADE_REQUIRED',
    /* Sunucunun gerçek gövdesi (test/rakip-limiti.test.js ile birebir):
       reddedilen özellik keşif, kalan hak 1. */
    details: { feature: 'competitorDiscovery', limits: { competitorsPerSite: 1 } },
  });
  const fn = calistir('async function discoverWizardCompetitors()', {
    onboardingWizard,
    api: async () => { throw hata; },
    renderOnboardingWizard: () => {},
    toast: () => { throw new Error('plan sınırı için toast basılmamalı'); },
    normalizeWizardUrl: (u) => u,
    domainLabel: (u) => u,
  });
  await fn();
  assert.equal(onboardingWizard.rakipKapali, true);
  assert.equal(onboardingWizard.rakipHakki, 1, 'Hak 403 gövdesinden okunmuyor.');
});

test('403 gövdesi hakkı taşımıyorsa null kalıyor (uydurma sayı yok)', async () => {
  const onboardingWizard = { competitors: [], selectedCompetitorUrls: [], rakipKapali: false, rakipHakki: null, loadingCompetitors: false, normalizedUrl: 'https://x.test', url: '', businessName: '', sector: '', city: '' };
  const fn = calistir('async function discoverWizardCompetitors()', {
    onboardingWizard,
    api: async () => { throw Object.assign(new Error('x'), { code: 'PLAN_UPGRADE_REQUIRED', details: null }); },
    renderOnboardingWizard: () => {},
    toast: () => {},
    normalizeWizardUrl: (u) => u,
    domainLabel: (u) => u,
  });
  await fn();
  assert.equal(onboardingWizard.rakipHakki, null);
});

/* ═════════════ 3. KESİLEN RAKİP: SESSİZCE DÜŞMÜYOR ═════════════ */

function kurulumGonder(yanit) {
  const onboardingWizard = {
    normalizedUrl: 'https://x.test', url: '', businessName: 'X', sector: 's', city: 'c',
    competitors: [], selectedCompetitorUrls: [], installMethod: 'wordpress',
    loading: false, trackerId: '', status: null,
  };
  const cagrilar = { izleyici: [], toast: [] };
  const fn = calistir('async function submitOnboardingWizard()', {
    onboardingWizard,
    api: async () => yanit,
    renderOnboardingWizard: () => {},
    selectedCompetitors: () => [],
    kurulumIzleyicisiniYaz: (id, not) => cagrilar.izleyici.push([id, not]),
    sihirbazDurumunuSil: () => {},
    refreshPlan: () => {},
    navigate: () => {},
    toast: (m, k) => cagrilar.toast.push([m, k]),
  });
  return { fn, cagrilar };
}

test('plan kesmesi olduğunda sunucunun CÜMLESİ taşınıyor (panel kendi metnini kurmuyor)', async () => {
  const detay = 'Ücretsiz pakette site başına 1 rakip takip edilebiliyor. '
    + 'Gönderdiğin 3 rakipten 1 tanesi alındı, 2 tanesi eklenmedi.';
  const { fn, cagrilar } = kurulumGonder({
    trackerId: 'trk-1',
    competitorLimit: { plan: 'FREE', limit: 1, accepted: 1, dropped: 2, detail: detay },
  });
  await fn();
  assert.deepEqual(cagrilar.izleyici, [['trk-1', detay]],
    'Kesilen rakip bilgisi kalıcı yüzeye taşınmıyor; toast 4 saniyede kayboluyor ve '
    + 'tam o anda panele geçiliyor.');
});

test('kesme yokken satır BASILMIYOR (gürültü üretilmiyor)', async () => {
  const { fn, cagrilar } = kurulumGonder({
    trackerId: 'trk-2',
    competitorLimit: { plan: 'PRO', limit: 25, accepted: 2, dropped: 0, detail: null },
  });
  await fn();
  assert.deepEqual(cagrilar.izleyici, [['trk-2', '']]);
  assert.equal(cagrilar.toast[0][1], 'ok', 'Kesme yokken normal başarı toast\'ı bekleniyor.');
});

test('izleyici yoksa bilgi yutulmuyor, toast\'a düşüyor', async () => {
  const detay = 'Paketinde site başına 3 rakip takip edilebiliyor.';
  const { fn, cagrilar } = kurulumGonder({
    trackerId: '', competitorLimit: { dropped: 4, detail: detay },
  });
  await fn();
  assert.deepEqual(cagrilar.izleyici, [], 'trackerId yokken izleyici yazılmamalı');
  assert.equal(cagrilar.toast[0][0], detay);
});

/* ═════════════ 4. RAKİP KAPSAMI CÜMLESİ (üç anahtar, tek kaynak) ═════════════ */

function kapsamCumlesi(usage) {
  return calistir('function rakipKapsamCumlesi()', {
    _panelYetki: usage, store: { role: 'CLIENT' },
  }, [
    fonksiyonKaynagi('function panelLimiti('),
    fonksiyonKaynagi('function panelOzellikAcik('),
    fonksiyonKaynagi('function rakipSkoruTazeleniyorMu()'),
  ].join('\n'))();
}

test('ücretsiz pakette cümle ÜÇ gerçeği de söylüyor (hak · elle ekleme · tazelenmiyor)', () => {
  const c = kapsamCumlesi({ limits: getPlanLimits('FREE') });
  assert.match(c, /site başına 1 rakip/, 'Hak sayısı yok.');
  assert.match(c, /kendin yazıyorsun/, 'Rakibin elle girildiği söylenmiyor.');
  assert.match(c, /otomatik tazelenmiyor/,
    'ÖLÇÜLMÜŞ EKSİK: ücretsiz pakette rakip skoru yalnız kurulumda bir kez ölçülüyor; '
    + 'ekrandaki skor güncel sanılıyordu.');
});

/* ⚠️⚠️ SEO PAKETİ TUZAĞI (08-14 ikinci tur): `scheduledScans` bu pakette AÇIK
   (haftalık nöbet koşuyor) ama nöbet ATIF taraması yerine teknik SEO taraması
   yapıyor (`otomatikAiTaramasi:false`). Yalnız `scheduledScans`e bakan bir panel
   o müşteriye sessizce "rakiplerin haftalık takip ediliyor" demiş olur.
   KRİTİK: 08-15 DÜZELTMESİ, İDDİA DEĞİŞTİ: bu testin eski hâli "otomatik
      tazelenmiyor; YENİ ÖLÇÜMÜ SEN BAŞLATIYORSUN" cümlesini kilitliyordu ve o
      cümle bu pakette YAPILAMAYACAK bir eylem tarif ediyordu. Denetimde ölçüldü:
      `citationScannerProcessor` competitorId taşıyan her atıf işini reddediyor,
      `/scan` ucu competitorId almıyor, yani kullanıcının rakip ölçümünü
      başlatacak hiçbir yolu yok. Doğru cümle sebebi söylüyor. "Tazelenmiyor"
      cümlesi ölçümü AÇIK olan paketler için duruyor (bir alttaki test). */
test('SEO paketinde sayı 3, keşif cümlesi yok, "sen başlatıyorsun" YOK', () => {
  const limitler = getPaketLimitleri('PRO', 'seo-danismanlik');
  assert.equal(limitler.scheduledScans, true, 'katalog değişmiş: nöbet kapanmış');
  assert.equal(limitler.otomatikAiTaramasi, false, 'katalog değişmiş: otomatik AI taraması açılmış');
  assert.equal(limitler.rakipAiOlcumu, false, 'katalog değişmiş: rakip AI ölçümü açılmış');
  const c = kapsamCumlesi({ limits: limitler });
  assert.match(c, /site başına 3 rakip/);
  assert.ok(!/kendin yazıyorsun/.test(c), 'Keşif açıkken kapalı gibi anlatılıyor.');
  assert.match(c, /AI skoru bu pakette ölçülmüyor/,
    'Rakiplerin atıf skoru bu pakette HİÇ ölçülmüyor; panel bunu söylemiyor.');
  assert.ok(!/sen başlatıyorsun/.test(c),
    'Panel kullanıcıya yapamayacağı bir eylem tarif ediyor (rakip ölçümünü başlatma yolu yok).');
});

test('ölçümü AÇIK ama nöbeti kapalı pakette "tazelenmiyor" cümlesi DURUYOR', () => {
  const limitler = { ...getPaketLimitleri('PRO', 'seo-danismanlik'), rakipAiOlcumu: true };
  const c = kapsamCumlesi({ limits: limitler });
  assert.match(c, /otomatik tazelenmiyor/,
    'Düzeltme fazla geniş: ölçümü açık olan pakette haftalık tazeleme uyarısı da kayboldu.');
});

test('otomatik AI taraması AÇIK pakette tazeleme cümlesi basılmıyor', () => {
  const c = kapsamCumlesi({ limits: getPaketLimitleri('PRO', 'yapay-zeka-danismanlik') });
  assert.ok(!/tazelenmiyor/.test(c), 'Haftalık AI nöbeti açıkken kapalı gibi anlatılıyor.');
});

test('yetki yükü gelmediyse HİÇBİR HÜKÜM kurulmuyor', () => {
  assert.equal(kapsamCumlesi(null), '', 'Veri yokluğu "kapalı" gibi sunuluyor.');
});

/* ═════════════ 5. PORTFÖY: contentBlock ROZETİ NÖTR ═════════════ */

function blokRozeti(blok) {
  return calistir('function icerikBlokRozeti(blok)', {}, ESC)(blok);
}

test('bekleyen içerik bloğu portföy satırında NÖTR rozetle görünüyor', () => {
  const h = blokRozeti({ reason: 'PLAN_BLOCKED', detail: 'Paketin Boost üretimini kapsamıyor.', limit: 'boostRuns' });
  assert.match(h, /değişiklik bekliyor/);
  assert.match(h, /title="Paketin Boost üretimini kapsamıyor\."/, 'Sunucunun cümlesi taşınmıyor.');
  assert.ok(!/--neg/.test(h), 'Plan kararı KIRMIZI basılıyor; sunucu bunu hata saymıyor (hasError:false).');
});

test('bekleyen yokken rozet hiç basılmıyor', () => {
  assert.equal(blokRozeti(null), '');
  assert.equal(blokRozeti({ reason: null }), '');
});

test('sunucudan gelen metin markup olarak yorumlanmıyor', () => {
  const h = blokRozeti({ reason: 'PLAN_BLOCKED', detail: '<img src=x onerror=alert(1)>' });
  assert.ok(!/<img/.test(h), 'XSS yüzeyi: detay kaçırılmadan basılıyor.');
});

/* ═════════════ 6. İŞ BAĞLAMI VE SKIPPED DURUMU ═════════════ */

const BAGLAM = calistir('function isBaglamEtiketi(ham)', {}, parcaKaynagi('const IS_BAGLAM_ETIKETI = {', 'function isBaglamEtiketi('));

test('ham bağlam sabitleri Türkçeye çevriliyor', () => {
  assert.equal(BAGLAM('website-content-changed'), 'site içeriği değişti');
  assert.equal(BAGLAM('AUTO_REBOOST'), 'otomatik yeniden üretim');
  assert.equal(BAGLAM('visibility-gap-widening'), 'rakip açığı büyüyor');
  assert.equal(BAGLAM('ONBOARDING'), 'kurulum');
});

test('tanınmayan bağlam EKRANA HAM BASILMIYOR (boş dönüyor)', () => {
  assert.equal(BAGLAM('SOME_NEW_CONTEXT'), '');
  assert.equal(BAGLAM(null), '');
  assert.equal(BAGLAM('   '), '');
});

/* ⚠️ JobType enum'u panelde ÇEVRİLİ olmak zorunda: `jobTypeLabel` bilinmeyen
   değeri HAM basıyor ve "Son işlemler" kartı müşteri ekranında. `SEO_CRAWL`
   08-14'te eklendi ve o pakette HER HAFTA bu iş kuyruğa giriyor. */
test('JobType enum değerlerinin hepsi panelde Türkçe karşılık taşıyor', () => {
  const sema = readFileSync(path.join(ROOT, 'prisma', 'schema.prisma'), 'utf8');
  const blok = sema.match(/enum JobType \{([\s\S]*?)\}/);
  assert.ok(blok, 'prisma/schema.prisma içinde JobType enum bulunamadı');
  const degerler = blok[1]
    .split('\n')
    .map((s) => s.replace(/\/\/.*$/, '').trim())
    .filter((s) => /^[A-Z_]+$/.test(s));
  assert.ok(degerler.length >= 5, `JobType ayrıştırılamadı (${degerler.join(', ')})`);
  const etiketler = calistir('function jobTypeLabel(t)', {}, parcaKaynagi('const JOB_TYPE_LABEL = {', 'function jobTypeLabel('));
  for (const d of degerler) {
    assert.notEqual(etiketler(d), d, `"${d}" ham sabit olarak ekrana basılıyor (JOB_TYPE_LABEL eksik).`);
  }
});

const ROZET = calistir('function islemRozeti(o)', {}, [
  ESC, parcaKaynagi('const IS_DURUM_ARA = {', 'const IS_BAGLAM_ETIKETI'),
].join('\n'));

test('status SKIPPED tek başına gelse bile "Tamamlandı" DENMİYOR', () => {
  const h = ROZET({ status: 'SKIPPED', skipLabel: 'Atlandı (plan)' });
  assert.match(h, /Atlandı/);
  assert.ok(!/Tamamlandı/.test(h),
    'outcome gelmezse atlanan iş yeşil "Tamamlandı" oluyordu; iş hiç üretim yapmadı.');
});

test('gerçekten biten iş hâlâ "Tamamlandı"', () => {
  assert.match(ROZET({ status: 'COMPLETED', outcome: 'OK' }), /Tamamlandı/);
});

/* ═════════════ 7. AI ÖLÇÜMÜ KİLİDİ (sözleşme hazırlığı) ═════════════ */

function kilit(ins, usage) {
  return calistir('function aiOlcumuKilitli(ins)', {
    _panelYetki: usage || null,
  }, fonksiyonKaynagi('function panelLimiti('))(ins);
}

test('kilit İKİ sözleşme adından da okunuyor (insights alanı + plan limiti)', () => {
  assert.equal(kilit({ aiVisibilityLocked: true }, null), true, 'insights alanı okunmuyor');
  assert.equal(kilit({ aiVisibilityLocked: false }, null), false);
  assert.equal(kilit(null, { limits: { aiVisibility: false } }), true, 'plan limiti okunmuyor');
  assert.equal(kilit(null, { limits: { aiVisibility: true } }), false);
});

test('sözleşme alanı HİÇ gelmediyse kilit BİLİNMİYOR (kilit ilan edilmiyor)', () => {
  assert.equal(kilit(null, null), null);
  assert.equal(kilit({}, { limits: { competitorsPerSite: 1 } }), null);
});

test('kilitliyken bekleme cümlesi SEBEBE dönüşüyor, değilse aynen kalıyor', () => {
  const fn = calistir('function aiKilitliBeklemeCumlesi(ins, varsayilan)', { _panelYetki: null }, [
    fonksiyonKaynagi('function panelLimiti('),
    fonksiyonKaynagi('function aiOlcumuKilitli('),
    parcaKaynagi('const AI_KILIT_CUMLESI =', 'function aiKilitliBeklemeCumlesi('),
  ].join('\n'));
  const varsayilan = 'İlk tam tarama tamamlanınca burada görünür.';
  assert.match(fn({ aiVisibilityLocked: true }, varsayilan), /bu pakette kapalı/,
    'Kilitli pakette "ilk tarama tamamlanınca" denirse kullanıcı ASLA gelmeyecek '
    + 'bir taramayı bekler.');
  assert.equal(fn({ aiVisibilityLocked: false }, varsayilan), varsayilan);
  assert.equal(fn(null, varsayilan), varsayilan, 'Bilinmiyorken cümle değişmemeli.');
});

/* Sunucunun gerçek yükü (`controllers/insightsController.js` → `aiOlcumKilidi`).
   ⚠️ Sözleşme değişirse bu nesne de değişmeli; testin işi panelin o yükü
      GERÇEKTEN tükettiğini doğrulamak (alan adı sessizce ayrışmasın). */
const SUNUCU_KILIDI = {
  aiVisibilityLocked: true,
  aiVisibilityLock: {
    reason: 'PACKAGE_WITHOUT_AI_VISIBILITY',
    packageId: 'seo-danismanlik',
    packageName: 'SEO Danışmanlığı',
    message: 'SEO Danışmanlığı paketi AI motorlarında alıntılanma ölçümü içermiyor; bu ekranda SEO ölçümleri gösteriliyor.',
    seoSurfaces: ['technical-crawl', 'serp-rank', 'competitor-seo', 'robots-audit', 'entity-audit'],
  },
};

function kilitNotu(ins, yetki) {
  const kap = {
    html: '',
    querySelector: () => null,
    insertAdjacentHTML: (_konum, h) => { kap.html = h; },
  };
  const fn = calistir('function aiKilitNotunuYaz(kap, ins)', { _panelYetki: yetki || null }, [
    ESC,
    fonksiyonKaynagi('function panelLimiti('),
    fonksiyonKaynagi('function aiOlcumuKilitli('),
    parcaKaynagi('const AI_KILIT_CUMLESI =', 'function aiKilitliBeklemeCumlesi('),
    fonksiyonKaynagi('function aiKilitMesaji(ins)'),
    parcaKaynagi('const AI_KILIT_SEO_ETIKETI = {', 'function aiKilitSeoMetni('),
    fonksiyonKaynagi('function aiKilitSeoMetni(ins)'),
  ].join('\n'));
  fn(kap, ins);
  return kap.html;
}

test('kilit notu SUNUCUNUN cümlesini basıyor (paket adıyla) ve karşılığını gösteriyor', () => {
  const h = kilitNotu(SUNUCU_KILIDI, null);
  assert.match(h, /SEO Danışmanlığı paketi AI motorlarında alıntılanma ölçümü içermiyor/,
    'Sunucunun cümlesi yerine panelin genel cümlesi basılıyor; iki yüzey ayrışır.');
  assert.match(h, /teknik tarama/, 'Kilidin KARŞILIĞI (açık SEO ölçümleri) söylenmiyor.');
  assert.ok(!/robots-audit/.test(h), 'Ham uç adı (slug) ekrana basılıyor.');
  assert.match(h, /data-screen="seo"/, 'Dolu olan ekrana yol gösterilmiyor.');
});

test('ödeyen müşteriye ÖLÜ yol gösterilmiyor (panelde paket değiştirme akışı yok)', () => {
  const h = kilitNotu(SUNUCU_KILIDI, null);
  assert.match(h, /info@okamihub\.com/, 'Paket kilidinde gerçek bir çıkış yolu yok.');
  assert.ok(!/data-screen="billing"/.test(h),
    'Ödeyen müşteri "Paketleri gör"e yollanıyor; o ekranda paket DEĞİŞTİRME yok, '
    + 'yalnız yeni abonelik başlatma var.');
  const kademe = kilitNotu({
    aiVisibilityLocked: true,
    aiVisibilityLock: { reason: 'PLAN_WITHOUT_AI_VISIBILITY', message: 'Planınız …', seoSurfaces: [] },
  }, null);
  assert.match(kademe, /data-screen="billing"/, 'Ücretsiz kademede self-servis yükseltme gerçekten var.');
});

test('kilit yokken ya da bilinmiyorken not BASILMIYOR', () => {
  assert.equal(kilitNotu({ aiVisibilityLocked: false }, null), '');
  assert.equal(kilitNotu(null, null), '', 'Veri yokluğu kilit gibi sunuluyor.');
  assert.equal(kilitNotu(null, { limits: { aiVisibility: true } }), '');
});

test('insights gelmediğinde kilit PLAN LİMİTİNDEN okunuyor (ekran sessiz kalmıyor)', () => {
  const h = kilitNotu(null, { limits: { aiVisibility: false } });
  assert.match(h, /AI görünürlük ölçümü bu pakette kapalı/,
    'Insights patladığında kilit hiç görünmüyor ve ekran "veri yok" gibi duruyor.');
});

/* ═════════════ 8. KURULUM DOSYALARI: DEPLOY EDİLECEK ŞEY VERİLİYOR ═════════════ */

function kurulumDosyalari(kanal) {
  const harita = new Map();
  const fn = calistir('function registerInstallDownloads(tab, tenant, latestRawKey)', {
    location: { origin: 'https://www.okamihub.com' },
    installDownloadPayloads: harita,
  }, [
    parcaKaynagi('const SLUG_TR = {', 'function fileSlug(value)'),
    fonksiyonKaynagi('function fileSlug(value)'),
    fonksiyonKaynagi('function cloudflareWorkerDosyaAdi(tenant)'),
    fonksiyonKaynagi('function wranglerTomlDosyaAdi(tenant)'),
    fonksiyonKaynagi('function cloudflareWorkerTemplate()'),
    fonksiyonKaynagi('function wranglerTomlTemplate(tenant, apiBase)'),
    fonksiyonKaynagi('function manualPhpTemplate(tenant, apiBase)'),
    fonksiyonKaynagi('function manualEndpointsTemplate(tenant, apiBase, latestRawKey)'),
  ].join('\n'));
  const items = fn(kanal, { id: 'tnt-1', name: 'Lagant Yapı' }, null);
  return { items, harita };
}

test('Cloudflare kanalı deploy edilecek İKİ dosyayı da veriyor', () => {
  const { items, harita } = kurulumDosyalari('cloudflare');
  assert.equal(items.length, 2, 'Worker ve wrangler.toml birlikte olmalı; biri eksikse deploy edilemiyor.');
  assert.ok(items.every((i) => harita.has(i.key)), 'İçerik indirme haritasına yazılmıyor.');
  assert.match(items[0].content, /addEventListener|export default|fetch/, 'Worker kaynağı boş.');
});

test('wrangler.toml içindeki `main` indirilen worker DOSYA ADIYLA aynı', () => {
  const { items } = kurulumDosyalari('cloudflare');
  const worker = items.find((i) => i.filename.endsWith('.js'));
  const toml = items.find((i) => i.filename.endsWith('.toml'));
  const main = toml.content.match(/main = "([^"]+)"/);
  assert.ok(main, 'wrangler.toml `main` satırı yok.');
  assert.equal(
    main[1], worker.filename,
    'ÖLÇÜLMÜŞ KUSUR: indirilen worker adı ile .toml içindeki `main` farklıydı; '
    + '`wrangler deploy` "main module not found" veriyordu.',
  );
});

test('manuel kanal PHP örneği + endpoint notlarını veriyor, anahtarı SIZDIRMIYOR', () => {
  const { items } = kurulumDosyalari('manual');
  assert.equal(items.length, 2);
  const php = items.find((i) => i.filename.endsWith('.php'));
  assert.match(php.content, /x-edge-key/, 'PHP örneği edge anahtarını hiç kullanmıyor.');
  const notlar = items.find((i) => i.filename.endsWith('.txt'));
  assert.match(notlar.content, /panelden-olusturulan-edge-anahtari/,
    'Anahtar verilmediğinde yer tutucu yerine gerçek bir değer basılıyor olabilir.');
});

test('WordPress kanalında yerel dosya üretilmiyor (zip sunucudan geliyor)', () => {
  assert.equal(kurulumDosyalari('wordpress').items.length, 0);
});

test('Cloudflare snippet\'i indirilen dosyaların ADINI söylüyor', () => {
  const fn = calistir('function installSnippet(tab, tenant, latestRawKey)', {
    location: { origin: 'https://www.okamihub.com' },
  }, [
    parcaKaynagi('const SLUG_TR = {', 'function fileSlug(value)'),
    fonksiyonKaynagi('function fileSlug(value)'),
    fonksiyonKaynagi('function cloudflareWorkerDosyaAdi(tenant)'),
    fonksiyonKaynagi('function wranglerTomlDosyaAdi(tenant)'),
  ].join('\n'));
  const s = fn('cloudflare', { id: 'tnt-1', name: 'Lagant Yapı' }, null);
  assert.match(s, /geo-saas-cloudflare-worker-[a-z0-9-]+\.js/,
    'Snippet hangi dosyanın deploy edileceğini söylemiyor.');
  assert.match(s, /--config/, 'Slug\'lı .toml için --config verilmezse wrangler dosyayı bulamıyor.');
  /* ⚠️ Türkçe harf ELENMİYOR, LATİNLEŞTİRİLİYOR: eski `fileSlug` "Lagant Yapı"yı
     "lagant-yap"a çeviriyordu ve bu ad hem indirilen dosyada hem snippet'te
     müşteriye görünüyordu. */
  assert.match(s, /lagant-yapi/, 'Türkçe harfler sessizce siliniyor (bozuk dosya adı).');
});
