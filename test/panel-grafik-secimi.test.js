/**
 * GRAFİKTE NOKTA SEÇİMİ: GERÇEK YAZICI, SAHTE DÜĞÜMLER.
 *
 * ⚠️⚠️ NEDEN VAR. Bu etkileşim 10-05'e kadar HİÇ BAĞLI DEĞİLDİ: markup'ta
 *    vuruş dikdörtgeni (`#chartHit`, `cursor:crosshair`), kesik çizgi, işaret
 *    noktası ve ipucu kutusu vardı ama hiçbirini bağlayan tek satır kod yoktu.
 *    Kullanıcı grafiğin üstünde artı imleci görüp tıklıyor, hiçbir şey
 *    olmuyordu. Aynı sınıf (markup var, kod yok) bu depoda birkaç kez çıktı ve
 *    belirtisi her seferinde sessiz oldu.
 *
 * ⚠️⚠️ İNDEKS HİZASI BU DOSYANIN ASIL İŞİ. İlk yazımda X ekseni etiketleri
 *    SEYRELTİLİYOR (6 etiket üst sınırı) ama seçili kapsül listedeki SIRAYA
 *    göre işaretleniyordu; seri indeksiyle liste sırası aynı olmadığı için
 *    "03 Şub" seçiliyken kapsül "24 Şub"un üstünde çıktı. Metin taraması bunu
 *    göremez, davranış görür.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { panelKodu, fonksiyonKaynagi } from './helpers/panelKaynak.js';

/* ── en küçük DOM: yalnız yazıcıların dokunduğu üyeler ── */
function sahteDugum(id) {
  const d = {
    id,
    hidden: false,
    textContent: '',
    innerHTML: '',
    style: {},
    dataset: {},
    _sinif: new Set(),
    _ozn: {},
    classList: {
      toggle(ad, acik) { if (acik) d._sinif.add(ad); else d._sinif.delete(ad); },
      contains(ad) { return d._sinif.has(ad); },
    },
    setAttribute(k, v) { d._ozn[k] = String(v); },
    getAttribute(k) { return d._ozn[k] ?? null; },
    querySelectorAll(sel) {
      if (sel !== 'span') return [];
      /* ⚠️⚠️ SPAN'LAR ÖNBELLEKLENİYOR, her çağrıda YENİDEN ÜRETİLMİYOR. İlk
         yazımda her `querySelectorAll` yeni nesneler döndürüyordu ve yazıcının
         koyduğu `secili` sınıfı testin okuduğu nesnelerde HİÇ GÖRÜNMÜYORDU;
         nöbetçi kendi düzeneği yüzünden kırmızı yandı. Gerçek DOM'da düğümler
         kalıcı; taklit de kalıcı olmak zorunda. `innerHTML` değişince liste
         yeniden kuruluyor (gerçekte de öyle). */
      if (d._kaynak !== d.innerHTML) {
        d._kaynak = d.innerHTML;
        d._spanlar = [];
        for (const m of String(d.innerHTML).matchAll(/<span data-i="(\d+)"[^>]*>([^<]*)<\/span>/g)) {
          const sp = sahteDugum('span');
          sp.dataset.i = m[1];
          sp.textContent = m[2];
          d._spanlar.push(sp);
        }
      }
      return d._spanlar;
    },
  };
  return d;
}

/**
 * ⚠️⚠️ BU DÜZENEK 10-05'TE DEĞİŞTİ VE SEBEBİ CANLIDA ÖLÇÜLDÜ.
 *
 * İlk yazım `new Function('byId','setTxt','esc', ...)` ile üç bağımlılığı
 * ENJEKTE ediyordu. Gerçek kodda `byId` ve `setTxt` `wireOverviewData`nın
 * İÇİNDE tanımlı yerel kapalılar; modül kapsamındaki grafik fonksiyonları
 * onları GÖREMİYOR. Yani test, kodun bulamadığı şeyi kendisi veriyordu ve
 * dokuz iddianın dokuzu yeşilken panel canlıda iskelet ekranında TAKILI
 * KALDI (ReferenceError, veri bağlaması komple düştü).
 *
 * Artık yalnız bir KÖK düğüm veriliyor (gerçekte `view()` ne veriyorsa o) ve
 * fonksiyonlar düğümlerini kendileri buluyor. Enjekte edilen tek şey `esc`:
 * o GERÇEKTEN modül kapsamında (`panel/00-cekirdek.js`), yani taklit değil.
 */
function ortam() {
  const dugumler = {};
  const kok = {
    querySelector(sel) {
      const m = /^#([\w-]+)$/.exec(sel);
      if (!m) return null;
      if (!dugumler[m[1]]) dugumler[m[1]] = sahteDugum(m[1]);
      return dugumler[m[1]];
    },
  };
  const byId = (x) => kok.querySelector('#' + x);
  const esc = (x) => String(x).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const kod = panelKodu();
  // eslint-disable-next-line no-new-func
  const fab = new Function('esc',
    'let _grafik = null;\n'
    + `${fonksiyonKaynagi('function grafikDugumu(', kod)}\n`
    + `${fonksiyonKaynagi('function grafikMetni(', kod)}\n`
    + `${fonksiyonKaynagi('function grafikSecimiYaz(', kod)}\n`
    + `${fonksiyonKaynagi('function grafikEkseniYaz(', kod)}\n`
    + 'return { grafikSecimiYaz, grafikEkseniYaz, kur(kok, seri, olcu){ _grafik = { kok, seri, X0:olcu.X0, X1:olcu.X1, Y0:olcu.Y0, Y1:olcu.Y1, secili:null }; grafikEkseniYaz(); } };');
  const api = fab(esc);
  return { ...api, kur: (seri, olcu) => api.kur(kok, seri, olcu), dugumler, byId };
}

const OLCU = { X0: 40, X1: 720, Y0: 40, Y1: 230 };
const SEKIZ = [31, 38, 36, 44, 49, 47, 55, 62].map((v, i) => ({
  deger: v,
  etiket: ['06 Oca', '13 Oca', '20 Oca', '27 Oca', '03 Şub', '10 Şub', '17 Şub', '24 Şub'][i],
}));

test('⚠️⚠️ SEÇİLİ KAPSÜL SERİ İNDEKSİYLE eşleşiyor, listedeki sırayla DEĞİL', () => {
  /* ÖLÇÜLMÜŞ KUSUR (10-05, iPhone 17): etiketler seyreltildiği için listedeki
     sıra (0,1,2,3) seri indeksine (0,2,4,7) eşit değil. İlk yazım sırayı
     kullanıyordu ve "03 Şub" seçiliyken dolgulu kapsül "24 Şub"un üstünde
     çıkıyordu, yani seçim YANLIŞ HAFTAYI gösteriyordu. */
  const o = ortam();
  o.kur(SEKIZ, OLCU);
  o.grafikSecimiYaz(4);
  const spanlar = o.byId('chartX').querySelectorAll('span');
  const secililer = spanlar.filter((s) => s.classList.contains('secili'));
  assert.equal(secililer.length, 1, 'tam olarak bir etiket seçili olmalı');
  assert.equal(secililer[0].dataset.i, '4', 'kapsül yanlış haftanın üstünde');
  assert.equal(secililer[0].textContent, '03 Şub');
});

test('⚠️ X etiketleri seyreltiliyor ve SON etiket komşusunu EZİYOR', () => {
  /* Sekiz noktada adım 2 ve sonuncu koşulsuz eklenseydi 6 ile 7 yan yana
     düşerdi; simülatörde "17 Şub" ile "24 Şub" üst üste bindi. */
  const o = ortam();
  o.kur(SEKIZ, OLCU);
  const idx = o.byId('chartX').querySelectorAll('span').map((s) => Number(s.dataset.i));
  assert.deepEqual(idx, [0, 2, 4, 7], 'etiket seyreltmesi değişmiş');
  assert.ok(idx[idx.length - 1] === SEKIZ.length - 1, 'son hafta eksende yok');
  for (let i = 1; i < idx.length; i += 1) {
    assert.ok(idx[i] - idx[i - 1] >= 2, `etiketler çok yakın: ${idx[i - 1]} ve ${idx[i]}`);
  }
});

test('⚠️ uçtaki etiketler ortalanmıyor (kartın dışına taşmasınlar)', () => {
  const o = ortam();
  o.kur(SEKIZ, OLCU);
  const h = o.byId('chartX').innerHTML;
  assert.match(h, /data-i="0"[^>]*translateX\(0\)/, 'ilk etiket sola yaslanmıyor');
  assert.match(h, /data-i="7"[^>]*translateX\(-100%\)/, 'son etiket sağa yaslanmıyor');
  assert.match(h, /data-i="2"[^>]*translateX\(-50%\)/, 'aradaki etiket noktanın altında değil');
});

test('⚠️⚠️ SEÇİM KARTIN TAMAMINI değiştiriyor (yol + sayı + rozet + kıyas)', () => {
  /* Yalnız ipucu gösterseydi başlıktaki kırılım yolu bir şey anlatmayan süs
     olurdu; referansın yolu kartın seçime göre okunduğunu söylüyor. */
  const o = ortam();
  o.kur(SEKIZ, OLCU);
  o.grafikSecimiYaz(4);
  assert.equal(o.byId('actBig').textContent, '%49', 'büyük sayı seçili haftaya dönmüyor');
  assert.equal(o.byId('actYol').hidden, false, 'kırılım yolu gizli kalmış');
  assert.match(o.byId('actYol').textContent, /03 Şub/, 'yol seçili haftayı yazmıyor');
  /* Rozetin anlamı KORUNDU: "seçili hafta eksi İLK hafta" (49 - 31 = 18). */
  assert.match(o.byId('actDelta').innerHTML, /18%/, 'rozet ilk haftaya göre hesaplanmıyor');
  /* ⚠️ `className` OKUNUYOR, `classList` DEĞİL: yazıcı sınıfı tek atamayla
     veriyor (`adEl.className = 'delta up'`) ve `classList.contains` o yolda
     hiçbir şey görmez. İlk yazımda bu iddia `contains(...) === false` diyordu,
     yani her hâlükârda geçiyordu: hiçbir şey ölçmeyen bir satırdı. */
  assert.equal(o.byId('actDelta').className, 'delta up', 'yükseliş rozeti yanlış yönde');
  o.grafikSecimiYaz(2);
  assert.equal(o.byId('actDelta').className, 'delta up', '36 > 31, rozet yine yukarı olmalı');
  o.grafikSecimiYaz(4);
  assert.match(o.byId('actKiyas').innerHTML, /4<\/b> hafta önce/, 'kıyas seçili indeksi kullanmıyor');
  assert.match(o.byId('actKiyas').innerHTML, /%31/, 'kıyas değeri ilk haftadan okunmuyor');
});

test('⚠️ SEÇİM TEMİZLENİNCE kart SON haftaya dönüyor ve yol kapanıyor', () => {
  const o = ortam();
  o.kur(SEKIZ, OLCU);
  o.grafikSecimiYaz(2);
  o.grafikSecimiYaz(null);
  assert.equal(o.byId('actBig').textContent, '%62', 'seçim bırakılınca son haftaya dönmüyor');
  assert.equal(o.byId('actYol').hidden, true, 'yol açık kalmış');
  assert.equal(o.byId('actYol').textContent, '', 'yol metni temizlenmemiş');
  assert.equal(o.byId('chartTip').style.display, 'none', 'ipucu kutusu açık kalmış');
  assert.equal(o.byId('chartCross').getAttribute('opacity'), '0', 'kesik çizgi görünür kalmış');
  assert.equal(o.byId('chartHot').getAttribute('opacity'), '0', 'işaret noktası görünür kalmış');
  const secililer = o.byId('chartX').querySelectorAll('span').filter((s) => s.classList.contains('secili'));
  assert.equal(secililer.length, 0, 'dolgulu kapsül kalmış');
});

test('⚠️⚠️ İLK NOKTA SEÇİLİYKEN KIYAS GİZLENİYOR ("0 hafta önce" demiyor)', () => {
  const o = ortam();
  o.kur(SEKIZ, OLCU);
  o.grafikSecimiYaz(0);
  assert.equal(o.byId('actKiyas').hidden, true, 'kendisiyle kıyaslanan bir satır basılmış');
  assert.equal(o.byId('actBig').textContent, '%31');
});

test('⚠️ nokta ve kesik çizgi SEÇİLİ haftanın koordinatında', () => {
  const o = ortam();
  o.kur(SEKIZ, OLCU);
  o.grafikSecimiYaz(4);
  /* x = X0 + (4/7)*(X1-X0) = 40 + 0.5714*680 = 428.57 */
  const x = Number(o.byId('chartHot').getAttribute('cx'));
  assert.ok(Math.abs(x - 428.57) < 0.5, `nokta yanlış x'te: ${x}`);
  /* y = Y1 - (49/100)*(Y1-Y0) = 230 - 93.1 = 136.9 */
  const y = Number(o.byId('chartHot').getAttribute('cy'));
  assert.ok(Math.abs(y - 136.9) < 0.5, `nokta yanlış y'de: ${y}`);
  assert.equal(o.byId('chartCross').getAttribute('x1'), o.byId('chartHot').getAttribute('cx'),
    'kesik çizgi noktayla aynı sütunda değil');
});

test('⚠️ ipucu kutusu TARİHİ de yazıyor, yalnız yüzdeyi değil', () => {
  const o = ortam();
  o.kur(SEKIZ, OLCU);
  o.grafikSecimiYaz(6);
  const h = o.byId('chartTip').innerHTML;
  assert.match(h, /17 Şub/, 'ipucu hangi haftayı gösterdiğini söylemiyor');
  assert.match(h, /%55/, 'ipucu değeri yazmıyor');
});

test('⚠️ etiketi olmayan hafta için etiket UYDURULMUYOR', () => {
  const o = ortam();
  o.kur([{ deger: 10, etiket: '' }, { deger: 20, etiket: '' }, { deger: 30, etiket: '' }], OLCU);
  assert.equal(o.byId('chartX').innerHTML, '', 'etiketsiz seride eksen uydurulmuş');
  o.grafikSecimiYaz(1);
  assert.equal(o.byId('actYol').hidden, true, 'etiket yokken kırılım yolu açılmış');
});


test('⚠️⚠️ GRAFİK FONKSİYONLARI `wireOverviewData`NIN YERELLERİNİ ÇAĞIRMIYOR', () => {
  /* ⚠️⚠️ CANLIDA ÖLÇÜLEN KUSUR (10-05). `byId` ve `setTxt` o fonksiyonun
     İÇİNDE tanımlı (`const byId = (id) => root.querySelector('#'+id)`);
     modül kapsamındaki bir fonksiyon onları çağırırsa ReferenceError atar,
     veri bağlaması komple düşer ve panel İSKELET EKRANINDA TAKILI KALIR.
     Masaüstünde de telefonda da belirti aynı: hiç veri gelmiyor.
     ⚠️ Bu iddia KAYNAK METNE bakıyor, davranışa değil: davranış testi
        bağımlılığı enjekte edebilir (ilk yazımda tam bu oldu) ve eksiği
        gizler. */
  const kod = panelKodu();
  for (const imza of ['function grafikDugumu(', 'function grafikMetni(',
    'function grafikSecimiYaz(', 'function grafikEkseniYaz(', 'function grafigiKur(']) {
    const govde = fonksiyonKaynagi(imza, kod);
    assert.ok(!/\bbyId\s*\(/.test(govde), `${imza} içinde \`byId\` çağrısı var: o kapalı burada tanımlı değil`);
    assert.ok(!/\bsetTxt\s*\(/.test(govde), `${imza} içinde \`setTxt\` çağrısı var: o kapalı burada tanımlı değil`);
  }
  /* Düğümler kök üzerinden bulunmalı. */
  assert.match(fonksiyonKaynagi('function grafikDugumu(', kod), /kok\.querySelector/,
    'grafik düğümleri kök üzerinden aranmıyor');
  assert.match(fonksiyonKaynagi('function grafigiKur(', kod), /kok: root/,
    'kök `_grafik`e saklanmıyor: sonraki seçim çağrıları düğümleri bulamaz');
});
