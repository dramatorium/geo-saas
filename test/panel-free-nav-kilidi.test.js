/**
 * FREE PLANDA NAVBAR: YALNIZ GENEL BAKIŞ.
 *
 * ⚠️⚠️ KULLANICI KARARI (08-18): ücretsiz hesapta üst menüde yalnız Genel Bakış
 *    görünsün, diğer altı sekme HİÇ ÇİZİLMESİN. Üç seçenek arasından
 *    (kilit rozeti + kilitli ekran / uyarı balonu / tamamen gizleme) bu seçildi.
 *
 * ⚠️⚠️ EN ÖNEMLİ İDDİA "GİZLENİYOR" DEĞİL, "BİLİNMİYORKEN GİZLENMİYOR".
 *    Yetki yükü `/api/v1/billing/status`ten geliyor ve o uç tökezleyebilir.
 *    Plan bilinmiyorken gizleseydik, ödeme yapmış müşteri geçici bir hatada
 *    kendi panelinde altı sekmesini birden kaybederdi. Yanlış tarafta hata
 *    yapmanın bedeli burada asimetrik: fazla göstermek bir görünüm kusuru,
 *    fazla gizlemek müşteriyi ürününden kilitlemek.
 *
 * ⚠️ İDDİALAR DAVRANIŞSAL: gerçek fonksiyonlar kaynaktan çıkarılıp sahte DOM
 *    üstünde ÇALIŞTIRILIYOR ve DOM'un markup'ı da panelin KENDİ kaynağından
 *    okunuyor. Elle kopya markup yazsaydık, navbara yeni bir sekme eklendiğinde
 *    test onu hiç görmez ve yeşil kalırdı.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as cheerio from 'cheerio';
import { panelKaynagi } from './helpers/panelKaynak.js';

const KAYNAK = panelKaynagi();

/* ─────────────── gerçek markup'ı kaynaktan çıkar ─────────────── */

function parcaCikar(baslangicDeseni, bitis) {
  const bas = KAYNAK.search(baslangicDeseni);
  assert.notEqual(bas, -1, `markup bulunamadi: ${baslangicDeseni}`);
  const son = KAYNAK.indexOf(bitis, bas);
  assert.notEqual(son, -1, `kapanis bulunamadi: ${bitis}`);
  return KAYNAK.slice(bas, son + bitis.length);
}

const NAV = parcaCikar(/<nav class="nav">/, '</nav>');
const DRAWER = parcaCikar(/<aside class="drawer"/, '</aside>');
const FOOTER = parcaCikar(/<div class="foot-col"><h4>Ürün<\/h4>/, '</div>');

/* ─────────────── minik DOM ─────────────── */

function domKur() {
  const $ = cheerio.load(`<div id="kok">${NAV}${DRAWER}${FOOTER}</div>`);
  const sar = (el) => ({
    getAttribute: (ad) => $(el).attr(ad) ?? null,
    remove: () => { $(el).remove(); },
  });
  return {
    $,
    kok: {
      querySelectorAll: (sel) => $('#kok').find(sel).toArray().map(sar),
    },
    /* Bir yüzeyde kalan ekran anahtarları. */
    kalanlar: (yuzey) => $('#kok').find(`${yuzey} a[data-screen]`).toArray().map((e) => $(e).attr('data-screen')),
  };
}

/* ─────────────── gerçek fonksiyonları çalıştır ─────────────── */

function fonksiyonKaynagi(imza) {
  const at = KAYNAK.indexOf(imza);
  assert.notEqual(at, -1, `fonksiyon bulunamadi: ${imza}`);
  let i = KAYNAK.indexOf('{', at);
  let derinlik = 0;
  for (; i < KAYNAK.length; i += 1) {
    if (KAYNAK[i] === '{') derinlik += 1;
    else if (KAYNAK[i] === '}') { derinlik -= 1; if (derinlik === 0) return KAYNAK.slice(at, i + 1); }
  }
  throw new Error(`kapanis bulunamadi: ${imza}`);
}

const LISTE_KAYNAGI = (() => {
  const m = KAYNAK.match(/const FREE_GIZLI_EKRANLAR = \[[^\]]*\];/);
  assert.ok(m, 'FREE_GIZLI_EKRANLAR tanimi bulunamadi');
  return m[0];
})();

/** Gerçek `ucretsizPlanMi` + `navKilidiniUygula`yı sahte ortamda kurar. */
function ortamKur({ plan, role = 'CLIENT' }) {
  const dom = domKur();
  const govde = [
    LISTE_KAYNAGI,
    fonksiyonKaynagi('function ucretsizPlanMi()'),
    fonksiyonKaynagi('function navKilidiniUygula()'),
    'return { ucretsizPlanMi, navKilidiniUygula, FREE_GIZLI_EKRANLAR };',
  ].join('\n');
  const fabrika = new Function('store', '_panelYetki', 'view', govde);
  const api = fabrika({ role }, plan === undefined ? null : { plan }, () => dom.kok);
  return { dom, ...api };
}

/* ─────────────── ön koşul ─────────────── */

test('ON KOSUL: navbar gercekten yedi ekran tasiyor', () => {
  /* Bu düşerse aşağıdaki testler yanlış markup üstünde koşuyor demektir. */
  const dom = domKur();
  const nav = dom.kalanlar('.nav');
  assert.equal(nav.length, 7, `navbar ${nav.length} sekme tasiyor, 7 bekleniyordu: ${nav.join(',')}`);
  assert.ok(nav.includes('overview'), 'overview navbarda yok');
});

/* ─────────────── plan tespiti ─────────────── */

test('PLAN: FREE true, PRO false, bilinmiyorsa null', () => {
  assert.equal(ortamKur({ plan: 'FREE' }).ucretsizPlanMi(), true);
  assert.equal(ortamKur({ plan: 'PRO' }).ucretsizPlanMi(), false);
  assert.equal(ortamKur({ plan: 'AGENCY' }).ucretsizPlanMi(), false);
  assert.equal(ortamKur({ plan: undefined }).ucretsizPlanMi(), null, 'yetki yoksa null donmeli');
});

test('PLAN: ADMIN hicbir zaman kisitlanmiyor', () => {
  /* Operatör kendi panelinde her ekranı görmek zorunda; aksi hâlde destek
     verirken müşterinin şikâyet ettiği ekrana bakamaz. */
  assert.equal(ortamKur({ plan: 'FREE', role: 'ADMIN' }).ucretsizPlanMi(), false);
});

/* ─────────────── asıl davranış ─────────────── */

test('⚠️⚠️ FREE: navbarda YALNIZ Genel Bakis kaliyor', () => {
  const o = ortamKur({ plan: 'FREE' });
  o.navKilidiniUygula();
  assert.deepEqual(o.dom.kalanlar('.nav'), ['overview']);
});

test('⚠️ FREE: MOBIL CEKMECE de temizleniyor', () => {
  /* Yalnız üst çubuğu temizlemek, telefonda kullanıcıya ikinci bir kapı
     bırakırdı; iki liste ayrı markup. */
  const o = ortamKur({ plan: 'FREE' });
  o.navKilidiniUygula();
  assert.deepEqual(o.dom.kalanlar('.drawer'), ['overview']);
});

test('⚠️ FREE: FOOTER baglantilari da temizleniyor', () => {
  /* Footer'daki "Ürün" sütunu aynı `data-screen` bağlantılarını taşıyor. */
  const o = ortamKur({ plan: 'FREE' });
  o.navKilidiniUygula();
  assert.deepEqual(o.dom.kalanlar('.foot-col'), ['overview']);
});

test('PRO: hicbir sekme kaldirilmiyor', () => {
  const o = ortamKur({ plan: 'PRO' });
  const once = o.dom.kalanlar('.nav');
  o.navKilidiniUygula();
  assert.deepEqual(o.dom.kalanlar('.nav'), once);
});

test('⚠️⚠️ PLAN BILINMIYORKEN HICBIR SEY GIZLENMIYOR', () => {
  /* Bu dosyanın en önemli testi. `/api/v1/billing/status` tökezlerse plan
     `null` kalıyor; gizleseydik ödeme yapmış müşteri geçici bir hatada altı
     sekmesini birden kaybederdi. */
  const o = ortamKur({ plan: undefined });
  const once = o.dom.kalanlar('.nav');
  o.navKilidiniUygula();
  assert.deepEqual(o.dom.kalanlar('.nav'), once, 'plan bilinmiyorken sekme silinmis');
});

/* ─────────────── liste doğruluğu ─────────────── */

test('⚠️ FATURALANDIRMA ve PROFIL kilit listesinde DEGIL', () => {
  /* FREE kullanıcının plan yükseltebileceği tek yer Faturalandırma. Onu da
     gizleseydik ürünün satın alma yolunu kapatırdık. */
  const { FREE_GIZLI_EKRANLAR } = ortamKur({ plan: 'FREE' });
  assert.ok(!FREE_GIZLI_EKRANLAR.includes('billing'), 'billing gizleniyor; satin alma yolu kapanir');
  assert.ok(!FREE_GIZLI_EKRANLAR.includes('profil'), 'profil gizleniyor');
  assert.ok(!FREE_GIZLI_EKRANLAR.includes('overview'), 'overview gizleniyor');
});

test('KAPSAM: navbardaki overview disi HER sekme listede', () => {
  /* Navbara yeni bir sekme eklenirse ve kilit listesine yazılmazsa, FREE
     kullanıcı onu görmeye devam eder ve kusur sessiz olur. */
  const { FREE_GIZLI_EKRANLAR } = ortamKur({ plan: 'FREE' });
  const navdakiler = domKur().kalanlar('.nav').filter((k) => k !== 'overview');
  const eksik = navdakiler.filter((k) => !FREE_GIZLI_EKRANLAR.includes(k));
  assert.deepEqual(eksik, [], `navbarda olup kilit listesinde OLMAYAN sekme: ${eksik.join(',')}`);
});

/* ─────────────── derin bağlantı kapısı ─────────────── */

test('⚠️⚠️ DERIN BAGLANTI: ovSwitch kilitli ekrani Genel Bakis a dusuruyor', () => {
  /* Nav'dan bağlantı silmek yetmiyor: ekran içi kısayollar, adres yolu ve
     tarayıcı geçmişi aynı ekrana götürebiliyor. */
  const kod = KAYNAK.slice(KAYNAK.indexOf('function ovSwitch(key, sub){'));
  const kapi = kod.slice(0, kod.indexOf('const r=view();'));
  assert.match(kapi, /ucretsizPlanMi\(\)\s*===\s*true/, 'ovSwitch te FREE kapisi yok');
  assert.match(kapi, /FREE_GIZLI_EKRANLAR\.indexOf\(key\)/, 'kapi kilit listesine bakmiyor');
  assert.match(kapi, /key\s*=\s*'overview'/, 'kilitli ekran Genel Bakis a dusurulmuyor');
});
