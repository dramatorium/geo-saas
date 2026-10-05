/**
 * PAKETE GÖRE NAVBAR: HANGİ PLAN HANGİ SEKMEYİ GÖRÜYOR.
 *
 * ⚠️⚠️ KULLANICI KARARLARI (08-18):
 *      · FREE      → yalnız Genel Bakış; diğer altı sekme HİÇ çizilmesin.
 *      · SEO paketi → İçerik, Studio ve Kurulum gizli; AI Görünürlük ve
 *        Rakipler AÇIK kalsın.
 *
 * ⚠️⚠️ SEO'DAKİ İKİ EKRAN NEDEN AÇIK. İlk istek "SEO'da yalnız Genel Bakış,
 *    Öncelikli Aksiyonlar ve SEO görünsün" idi ve ödenmiş iki hakkı
 *    ulaşılamaz kılıyordu: paket ayda 2 AI ölçümü veriyor (sonucu AI
 *    Görünürlük ekranında) ve 3 rakip veriyor ("Rakip ekle" düğmesi yalnız
 *    Rakipler ekranında). Üstelik `config/plans.js` SEO paketinin başında
 *    08-14'te kullanıcının birebir sözünü taşıyor: "SEO pakette ai ölçüm
 *    olmalı freedeki gibi". Çelişki gösterildi, karar ekranları açık bırakmak
 *    oldu. Bu dosya o kararı kilitliyor.
 *
 * ⚠️⚠️ EN ÖNEMLİ İDDİA "GİZLENİYOR" DEĞİL, "BİLİNMİYORKEN GİZLENMİYOR".
 *    Yetki yükü `/api/v1/billing/status`ten geliyor ve o uç tökezleyebilir.
 *    Plan bilinmiyorken gizleseydik, ödeme yapmış müşteri geçici bir hatada
 *    sekmelerini kaybederdi. Yanlış tarafta hata yapmanın bedeli asimetrik:
 *    fazla göstermek görünüm kusuru, fazla gizlemek müşteriyi ürününden
 *    kilitlemek.
 *
 * ⚠️ İDDİALAR DAVRANIŞSAL: gerçek fonksiyonlar kaynaktan çıkarılıp sahte DOM
 *    üstünde ÇALIŞTIRILIYOR ve DOM'un markup'ı da panelin KENDİ kaynağından
 *    okunuyor. Elle kopya markup yazsaydık, navbara yeni bir sekme eklendiğinde
 *    test onu hiç görmez ve yeşil kalırdı.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as cheerio from 'cheerio';
import { panelKaynagi, panelKodu, fonksiyonKaynagi } from './helpers/panelKaynak.js';
import { getBillingPackage, getOneTimePackage } from '../config/plans.js';

const KAYNAK = panelKaynagi();
const KOD = panelKodu();
/* ⚠️⚠️ BU DOSYADAKİ YEREL KOPYA 08-14 ÖNCESİ SÜRÜMDÜ: parametre listesini hiç
   geçmiyor, yani `function f(a = {})` gibi bir imzada gövde yerine parametre
   nesnesini alıp iddiayı yalancı-yeşile çeviriyordu. Bugün denetlediği üç
   imzada varsayılan parametre olmadığı için sonuç DEĞİŞMİYOR (ölçüldü), ama
   tuzak duruyordu. Ortak sürüme geçildi; ayrıntı `helpers/panelKaynak.js`. */

/* ─────────────── gerçek markup'ı kaynaktan çıkar ─────────────── */

function parcaCikar(baslangicDeseni, bitis) {
  const bas = KAYNAK.search(baslangicDeseni);
  assert.notEqual(bas, -1, `markup bulunamadi: ${baslangicDeseni}`);
  const son = KAYNAK.indexOf(bitis, bas);
  assert.notEqual(son, -1, `kapanis bulunamadi: ${bitis}`);
  return KAYNAK.slice(bas, son + bitis.length);
}

/* ⚠️⚠️ DESEN KAPANIŞ `>` İÇERMİYOR (10-04). Gezinme yatay şeritten sol kenar
   çubuğuna taşındı ve `<nav class="nav">` artık `aria-label` taşıyor
   (`<nav class="nav" aria-label="Panel bölümleri">`): tam eşleşme arayan eski
   desen HİÇBİR ŞEY bulamıyor ve bu dosya ilk satırda patlıyordu.
   ⚠️ Bu tuzak bir kez daha yaşandı ve kaydı `test/cmo-sohbeti.test.js`te
      duruyor: oraya `style` özniteliği eklenmesi aynı sebeple bu nöbetçiyi
      kırmıştı. Desen o günden beri öznitelik kabul etmiyordu; artık ediyor. */
const NAV = parcaCikar(/<nav class="nav"[ >]/, '</nav>');
const DRAWER = parcaCikar(/<aside class="drawer"/, '</aside>');
/* ⚠️ TUTAMAK `data-foot="urun"` (08-30). Footer sütunlarına ad verildi çünkü
   telefonda "Ürün" ve "Hesap" sütunları GİZLENİYOR: ikisi alt gezinme
   çubuğunun ve profil menüsünün birebir kopyası ve footer'ı 905px yapıyorlardı
   (ölçüm ve gerekçe `public/app.html`, telefon bloğu). Bu iddia o adı da
   sabitliyor: ad değişirse hem CSS kuralı sessizce boşa düşer hem de bu
   nöbetçi footer'ı hiç göremez. */
const FOOTER = parcaCikar(/<div class="foot-col" data-foot="urun"><h4>Ürün<\/h4>/, '</div>');

/* ─────────────── minik DOM ─────────────── */

function domKur() {
  const $ = cheerio.load(`<div id="kok">${NAV}${DRAWER}${FOOTER}</div>`);
  const sar = (el) => ({
    getAttribute: (ad) => $(el).attr(ad) ?? null,
    remove: () => { $(el).remove(); },
  });
  return {
    kok: { querySelectorAll: (sel) => $('#kok').find(sel).toArray().map(sar) },
    /* ⚠️⚠️ ALT BAŞLIKLAR SAYIMA GİRMİYOR (10-04). Kenar çubuğuna bölüm
       ALTI başlıklar eklendi (`.nav-alt .nav-alt-item`, AI Görünürlük'ün
       sekiz alt ekranı gibi) ve onlar da ebeveyniyle AYNI `data-screen`
       değerini taşıyor: navigasyon `ovSwitch(ekran, sub)` üzerinden
       yürüyor ve alt başlığın da hangi ekrana ait olduğunu söylemesi
       gerekiyor.
       Eski seçici (`.nav a[data-screen]`) onları da sayıyordu ve ön koşul
       8 yerine 26 buluyordu; aşağıdaki FREE/paket iddiaları da aynı ekranı
       defalarca listeliyordu.
       ⚠️ KİLİT YİNE DE ALT BAŞLIKLARI SİLİYOR ve silmeli: `navKilidiniUygula`
          seçicisi `data-screen` üzerinden çalıştığı için kilitli bir bölümün
          alt başlıkları da kendiliğinden kalkıyor. Ayrı bir iddia bunu
          kolluyor (aşağıda). */
    kalanlar: (yuzey) => $('#kok').find(`${yuzey} a[data-screen]`).not('.nav-alt a').toArray().map((e) => $(e).attr('data-screen')),
    altKalanlar: () => $('#kok').find('.nav-alt a[data-screen]').toArray().map((e) => $(e).attr('data-screen')),
  };
}

/* ─────────────── gerçek fonksiyonları çalıştır ─────────────── */

const HARITA_KAYNAGI = (() => {
  const bas = KAYNAK.indexOf('const PAKET_GIZLI_EKRANLAR = Object.freeze({');
  assert.notEqual(bas, -1, 'PAKET_GIZLI_EKRANLAR tanimi bulunamadi');
  const son = KAYNAK.indexOf('});', bas);
  return KAYNAK.slice(bas, son + 3);
})();

/** Gerçek harita + `paketKoku` + `gizliEkranlar` + `navKilidiniUygula`. */
function ortamKur({ plan, packageId = null, role = 'CLIENT' } = {}) {
  const dom = domKur();
  const govde = [
    HARITA_KAYNAGI,
    fonksiyonKaynagi('function paketKoku(id){'),
    fonksiyonKaynagi('function gizliEkranlar(){'),
    fonksiyonKaynagi('function navKilidiniUygula(){'),
    'return { paketKoku, gizliEkranlar, navKilidiniUygula, PAKET_GIZLI_EKRANLAR };',
  ].join('\n');
  const fabrika = new Function('store', '_panelYetki', 'view', govde);
  const yetki = plan === undefined ? null : { plan, packageId };
  return { dom, ...fabrika({ role }, yetki, () => dom.kok) };
}

/** Bir plan/paket için navbarda kalanlar. */
function navSonucu(arg) {
  const o = ortamKur(arg);
  o.navKilidiniUygula();
  return o.dom.kalanlar('.nav');
}

/* ─────────────── ön koşul ─────────────── */

test('ON KOSUL: navbar sekme sayisi beklenen kadar', () => {
  /* ⚠️ SAYI ELLE PINLI, BILEREK. Bu bir ön koşul: aşağıdaki FREE/SEO kilit
     testleri "navbarda ne varsa doğru olan gizleniyor mu" diye ölçüyor ve
     navbar sessizce büyürse o testler yeni sekmeyi HİÇ görmeden yeşil kalır.
     Sekme eklendiğinde bu sayıyı artırmak ve yeni sekmeyi paket kapısına
     yazmak AYNI turda yapılmak zorunda; kırmızı vermesi tam da bunu
     hatırlatıyor.
     09-04: `komuta` eklendi (Komuta Merkezi), 7 -> 8.
     09-04: `strateji` eklendi (Strateji Hafızası), 8 -> 9.
     09-05: `dagitim` eklendi (takvim + gönderi taslakları + kampanyalar +
            bağlantılar), 9 -> 10. Dördü için dört ayrı ekran nav'ı şişirirdi
            ve hiçbiri tek başına bir ekranı doldurmuyor.
     09-06: `sohbet` eklendi, 10 -> 11. Ekran soruyu ölçülmüş veriye bağlıyor
            (onay/harcama/çalışma/takvim/yetenek/bağlantı) ve cevapları hesaba
            özel; o yüzden FREE listesine de aynı turda yazıldı. Sayının elle
            pinli olması tam bunun içindi: nav büyürken paket kapısı sessizce
            geride kalmasın.      09-06: DÖRT SEKME TEK GİRİŞE İNDİ, 11 -> 8. Komuta, Strateji, Dağıtım ve
            Sohbet üst menüde tek "Komuta" girişi; aralarındaki geçiş dört
            ekranın içindeki ortak şeritten (`otonomSeridi`). Menü 11 kalemde
            1280px altında ilk sekmeyi kırpıyordu ("AI Görünürlük" -> "lük").
     ⚠️ SEKME AZALDI AMA EKRAN AZALMADI: üçü hâlâ var ve hâlâ kilitlenebilir
        olmalı; aşağıdaki kapsam testinin notuna bak. */
  /* 2026-10-02: `rapor` eklendi (Site Raporu), 7 -> 8. ⚠️ Bu sekme FREE
     listesine YAZILMADI ve bu bilinçli: raporun TAMAMI ücretsiz pakette de
     görünüyor, kilitlenen şey bulguların AYRINTISI (gerekçesi
     `panel/08i-rapor.js` başında). Kilit ekranın içinde, kapının arkasında
     değil; aşağıdaki kapsam testinin istisna listesine bak. */
  const nav = domKur().kalanlar('.nav');
  assert.equal(nav.length, 8, `navbar ${nav.length} sekme tasiyor: ${nav.join(',')}`);
  assert.ok(nav.includes('overview'), 'overview navbarda yok');
  /* ⚠️⚠️ DÖRDÜ DE NAVBARDA DEĞİL (2026-09-07 kullanıcı kararı: "bunlar daha
     hazır değil"). Ekranlar duruyor ve derin bağlantıyla açılabiliyor, yani
     paket kapısında KALMAK ZORUNDALAR (aşağıdaki kapsam testine bak).
     Navbarda aranmaları eski yapının kalıntısı olurdu. */
  for (const ad of ['komuta', 'strateji', 'dagitim', 'sohbet']) {
    assert.ok(!nav.includes(ad), `${ad} navbara geri dönmüş: dördü de yayından kaldırılmıştı`);
  }
});


/* ─────────────── FREE ─────────────── */

/* ⚠️⚠️ BEKLENEN LİSTE 2026-10-02'DE İKİYE ÇIKTI (`overview` + `rapor`).
   Rapor ekranı ücretsiz pakette BİLEREK açık: kullanıcının kararı "çok
   detaylı ücretsiz pakette raporda kilitli kısım olsun", yani kilit ekranın
   İÇİNDE (bulgu ayrıntıları), kapının arkasında değil. Raporu da gizlemek
   ücretsiz kullanıcıya hiçbir çıktı vermemek olurdu ve o kademenin tek işi
   ürünün ne yaptığını göstermek.

   ⚠️⚠️ 2026-10-05'TE DÖRDE ÇIKTI: `visibility` ve `competitors` açıldı
   (kullanıcı kararı: "ücretsiz pakete daha fazla özellik ekleyelim ki
   insanlar daha fazla vakit geçirsin"). Ücretsiz hesap önceden tek bir sayı
   görüp çıkıyordu.
   ⚠️ İKİSİNİN DE EK MALİYETİ SIFIR: ücretsiz tarama zaten 8 motor × 5 sorgu ×
      3 tekrar koşuyor ve rakip karşılaştırmasını da yapıyor
      (`rakipAiOlcumu:true`, `competitorsPerSite:1`). Veri ÜRETİLİYOR ve uçtan
      dönüyor; panel yalnız göstermiyordu. Açılan şey yeni bir sağlayıcı
      çağrısı değil, ödenmiş bir ölçümün görünür hâli.
   ⚠️ RAKİP KEŞFİ AYRI VE KAPALI KALIYOR (`competitorDiscovery:false`):
      o uç her çağrıda arama kotası yakıyor, ekranın kendisi yakmıyor. */
const FREE_ACIK = ['overview', 'visibility', 'competitors', 'rapor'];

test('⚠️⚠️ KİLİTLİ BÖLÜMÜN ALT BAŞLIKLARI DA SİLİNİYOR', () => {
  /* Alt başlıklar ebeveyniyle aynı `data-screen` taşıyor, yani `navKilidiniUygula`
     onları kendiliğinden siliyor. Bu iddia o "kendiliğinden"i kilitliyor:
     seçici bir gün `.nav > a` yapılırsa FREE hesapta kilitli bölümün sekiz
     alt başlığı çubukta ASILI KALIR ve tıklanınca Genel Bakış'a düşer. */
  const o = ortamKur({ plan: 'FREE' });
  const once = o.dom.altKalanlar();
  assert.ok(once.length > 0, 'ön koşul: alt başlık hiç yok');
  o.navKilidiniUygula();
  const sonra = o.dom.altKalanlar();
  const kalanUst = o.dom.kalanlar('.nav');
  for (const ekran of sonra) {
    assert.ok(kalanUst.includes(ekran), `kilitli bölümün alt başlığı çubukta kalmış: ${ekran}`);
  }
});

test('⚠️⚠️ FREE: navbarda Genel Bakis ve Rapor kaliyor', () => {
  assert.deepEqual(navSonucu({ plan: 'FREE' }), FREE_ACIK);
});

test('⚠️ FREE: MOBIL CEKMECE ve FOOTER da temizleniyor', () => {
  /* Yalnız üst çubuğu temizlemek kullanıcıya ikinci bir kapı bırakırdı.
     ⚠️ Beklenen listeler ÜÇ YÜZEYDE AYRI, çünkü üç yüzey aynı bağlantıları
        taşımıyor: `rapor` nav ve çekmecede var, footer'da yok; `competitors`
        nav ve footer'da var, çekmecede yok. Liste elle yazılmıyor, açık
        ekranlarla KESİŞİM alınıyor; yoksa yüzeylerden birine bağlantı
        eklendiği gün bu test yanlış sebeple kırmızı yanar. */
  const o = ortamKur({ plan: 'FREE' });
  const oncekiCekmece = o.dom.kalanlar('.drawer');
  const oncekiFooter = o.dom.kalanlar('.foot-col');
  o.navKilidiniUygula();
  assert.deepEqual(o.dom.kalanlar('.drawer'), oncekiCekmece.filter((k) => FREE_ACIK.includes(k)),
    'cekmece temizlenmemis');
  assert.deepEqual(o.dom.kalanlar('.foot-col'), oncekiFooter.filter((k) => FREE_ACIK.includes(k)),
    'footer temizlenmemis');
});

/* ⚠️⚠️ SEO PAKETİ BÖLÜMÜ 2026-09-07'DE KALDIRILDI (kullanıcı kararı: paket
   satıştan kalktı ve katalogdan çıkarıldı). Buradaki dört test paketin nav
   kısıtını ölçüyordu: "İçerik/Studio/Kurulum gizli", "AI Görünürlük ve
   Rakipler açık kalıyor", "tek çekim kardeşi aynı kısıtı alıyor" ve katalog
   ön koşulu.
   KURAL KALKMADI: pakete göre nav gizleme mekanizması aynen duruyor ve FREE
   üzerinden ölçülmeye devam ediyor; kaldırılan yalnız ARTIK VAR OLMAYAN bir
   paketin örneği. Eski aboneler `HALEF_PAKETLER` ile AI SEO'ya çözülüyor ve
   o paket hiçbir ekranı gizlemiyor.
   ⚠️ Bir paket yeniden ekran gizlemeye başlarsa buraya kendi bölümü yazılmalı;
      `PAKET_GIZLI_EKRANLAR` boşaldığında sessiz kalmasın diye aşağıdaki
      kapsam testleri listeyi hâlâ kolluyor. */





test('PAKET KOKU: yalniz tek cekim ekini soyuyor', () => {
  const { paketKoku } = ortamKur({ plan: 'PRO' });
  assert.equal(paketKoku('seo-danismanlik-tek-aylik'), 'seo-danismanlik');
  assert.equal(paketKoku('seo-danismanlik-tek-yillik'), 'seo-danismanlik');
  assert.equal(paketKoku('seo-danismanlik'), 'seo-danismanlik');
  assert.equal(paketKoku(null), null);
});

/* ─────────────── kısıtsız durumlar ─────────────── */

test('UST PAKETLER: hicbir sekme kaldirilmiyor', () => {
  const tam = domKur().kalanlar('.nav');
  assert.deepEqual(navSonucu({ plan: 'PRO', packageId: 'yapay-zeka-danismanlik' }), tam);
  assert.deepEqual(navSonucu({ plan: 'PRO', packageId: 'kurumsal-danismanlik' }), tam);
});

test('ELLE VERILEN PLAN (paket yok): hicbir sekme kaldirilmiyor', () => {
  /* Operatörün elle PRO yaptığı workspace'te `packageId` boş; kısıt yok. */
  assert.deepEqual(navSonucu({ plan: 'PRO', packageId: null }), domKur().kalanlar('.nav'));
});

test('ADMIN: hicbir zaman kisitlanmiyor', () => {
  /* Operatör destek verirken müşterinin şikâyet ettiği ekrana bakabilmeli. */
  assert.deepEqual(navSonucu({ plan: 'FREE', role: 'ADMIN' }), domKur().kalanlar('.nav'));
});

test('⚠️⚠️ PLAN BILINMIYORKEN HICBIR SEY GIZLENMIYOR', () => {
  /* Bu dosyanın en önemli testi. `/api/v1/billing/status` tökezlerse plan
     `null` kalıyor; gizleseydik ödeme yapmış müşteri geçici bir hatada
     sekmelerini kaybederdi. */
  assert.deepEqual(navSonucu({ plan: undefined }), domKur().kalanlar('.nav'), 'plan bilinmiyorken sekme silinmis');
});

test('BILINMEYEN PAKET: hicbir sey gizlenmiyor (sessiz kisitlama yok)', () => {
  /* Yeni bir paket eklenip haritaya yazılmazsa davranış "her şey açık" olmalı;
     sessiz GENİŞLEME, sessiz KISITLAMA'dan güvenli, çünkü müşteriyi ödediği
     şeyden mahrum bırakmıyor. */
  assert.deepEqual(navSonucu({ plan: 'PRO', packageId: 'olmayan-paket' }), domKur().kalanlar('.nav'));
});

/* ─────────────── liste doğruluğu ─────────────── */

test('⚠️ FATURALANDIRMA, PROFIL ve AKSIYONLAR hicbir listede DEGIL', () => {
  /* `billing` → yükseltmenin tek yolu. `actions` → navbarda zaten yok, Genel
     Bakış içindeki "Tümü →" bağlantısından açılıyor (kullanıcı kararı). */
  const { PAKET_GIZLI_EKRANLAR } = ortamKur({ plan: 'FREE' });
  for (const [ad, liste] of Object.entries(PAKET_GIZLI_EKRANLAR)) {
    for (const yasak of ['billing', 'profil', 'actions', 'overview']) {
      assert.ok(!liste.includes(yasak), `${ad} listesinde ${yasak} var`);
    }
  }
});

test('KAPSAM: FREE listesi navbardaki ÜCRETLİ her sekmeyi kapsiyor', () => {
  /* Navbara yeni bir sekme eklenip FREE listesine yazılmazsa, ücretsiz
     kullanıcı onu görmeye devam eder ve kusur sessiz olur.
     ⚠️⚠️ İSTİSNA LİSTESİ (`FREE_ACIK`) ELLE TUTULUYOR ve kısa kalmalı. Her ad
        burada bir ÜRÜN KARARI: o ekran ücretsiz pakette bilerek açık. Listeye
        ad eklemek, "gizlemeyi unuttum" ile "bilerek açtım" arasındaki farkı
        kayda geçirmek demek; kapıyı zayıflatmak için kullanılırsa bu testin
        tamamı anlamını kaybeder. */
  const { PAKET_GIZLI_EKRANLAR } = ortamKur({ plan: 'FREE' });
  const navdakiler = domKur().kalanlar('.nav').filter((k) => !FREE_ACIK.includes(k));
  const eksik = navdakiler.filter((k) => !PAKET_GIZLI_EKRANLAR.FREE.includes(k));
  assert.deepEqual(eksik, [], `navbarda olup FREE listesinde OLMAYAN: ${eksik.join(',')}`);
  /* ⚠️ TAVAN 2 -> 4 (2026-10-05, kullanıcı kararı: ücretsiz pakette daha
     fazla özellik). Tavanın kendisi DURUYOR ve sebebi aynı: listeye ad eklemek
     bir ürün kararı olmalı, "gizlemeyi unuttum" sessizce buraya sızmamalı.
     Dördünün de gerekçesi `FREE_ACIK` tanımında yazılı. */
  assert.ok(FREE_ACIK.length <= 4, 'ücretsiz pakette açık ekran listesi büyümüş: her ad bir ürün kararı');
});

test('KAPSAM: her liste yalniz GERCEK navbar ekranlarini sayiyor', () => {
  /* Listeye HİÇBİR YERDE karşılığı olmayan bir ad yazmak sessiz ölü koddur:
     kimse bir şey gizlemez ama okuyan gizlendiğini sanır.
     ⚠️⚠️ ÖLÇÜT "NAVBARDA VAR MI" DEĞİL, "ULAŞILABİLİR EKRAN MI" (2026-09-06).
        Strateji, Dağıtım ve Sohbet navbardan çıkıp Komuta'nın altındaki ortak
        şeride taşındı; ama HÂLÂ EKRAN ve hâlâ derin bağlantıyla açılabilir,
        yani paket kapısında KALMAK ZORUNDALAR. Ölçütü navbara bağlı bırakmak
        "temizlik" adına o üç ekranı FREE hesaba açardı; kapı `ovSwitch` içinde
        `gizliEkranlar()` üzerinden çalışıyor ve navbarı hiç okumuyor. */
  /* ⚠️⚠️ DÖRTLÜ ARTIK ELLE YAZILMIYOR, ŞERİTTEN TÜRETİLİYOR (2026-09-07).
     Eskiden `['strateji','dagitim','sohbet']` elle sabitti ve mutasyon
     denetimi haklı olarak şüphelendi: o üç ad her koşulda "ulaşılabilir"
     sayıldığı için ekranlardan biri panelden tamamen silinse bile paket
     listesindeki ölü kayıt kırmızıya dönmezdi. Ölçüt artık gerçek yüzeye
     bağlı: `otonomSeridi` hangi ekranları taşıyorsa onlar ulaşılabilir. */
  const { PAKET_GIZLI_EKRANLAR } = ortamKur({ plan: 'FREE' });
  const dom = domKur();
  const serit = fonksiyonKaynagi('function otonomSeridi');
  const seritEkranlari = [...serit.matchAll(/\['([a-z]+)',/g)].map((m) => m[1]);
  assert.ok(seritEkranlari.length >= 4,
    `şeritte beklenenden az ekran (${seritEkranlari.length}): nöbetçi hedefini kaybetmiş olabilir`);
  const ulasilabilir = new Set([
    ...dom.kalanlar('.nav'),
    ...seritEkranlari,
  ]);
  for (const [ad, liste] of Object.entries(PAKET_GIZLI_EKRANLAR)) {
    const hayalet = liste.filter((k) => !ulasilabilir.has(k));
    assert.deepEqual(hayalet, [], `${ad} listesinde karşılığı OLMAYAN ad: ${hayalet.join(',')}`);
  }
});

/* ─────────────── derin bağlantı kapısı ─────────────── */

test('⚠️⚠️ DERIN BAGLANTI: ovSwitch kilitli ekrani Genel Bakis a dusuruyor', () => {
  /* Nav'dan bağlantı silmek yetmiyor: ekran içi kısayollar, adres yolu ve
     tarayıcı geçmişi aynı ekrana götürebiliyor. */
  const kod = KAYNAK.slice(KAYNAK.indexOf('function ovSwitch(key, sub){'));
  const kapi = kod.slice(0, kod.indexOf('const r=view();'));
  assert.match(kapi, /gizliEkranlar\(\)\.indexOf\(key\)/, 'ovSwitch te kilit kapisi yok');
  assert.match(kapi, /key\s*=\s*'overview'/, 'kilitli ekran Genel Bakis a dusurulmuyor');
});
