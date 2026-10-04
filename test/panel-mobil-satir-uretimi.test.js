/**
 * M4 LİSTE SATIRI: GERÇEK FONKSİYON, GERÇEK TABLO MARKUP'I.
 *
 * ⚠️⚠️ NEDEN DAVRANIŞSAL. `test/panel-mobil-uyum.test.js` satır yazıcısının
 *    KURALLARINI metin olarak kolluyor (artan sütun başlıklı mı, eylem ayrı
 *    yuvada mı). Metin taraması "şu satır var mı" der; bu dosya "verilen
 *    tabloda hangi hücre nereye düşüyor" der. Sessiz kusur tam burada
 *    doğuyor: eşleme bir indeks kayarsa kural metni yerinde kalır, satır
 *    yanlış hücreyi baş değer sanar ve masaüstünde hiçbir belirti olmaz.
 *
 * ⚠️ TABLO MARKUP'I PANELİN KENDİSİNDEN okunuyor, elle yazılmıyor: elle
 *    yazılmış bir tablo, panelin sütunları değişince de yeşil kalırdı.
 *
 * ⚠️ DOM YERİNE cheerio + ince bir sarmalayıcı: `tabloSatirlari` yalnız
 *    `querySelectorAll`, `children`, `innerHTML` ve `textContent` kullanıyor.
 *    Tam bir DOM kurmak bu dört üyeyi doğrulamaya bir şey katmazdı.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as cheerio from 'cheerio';
import { panelKaynagi, panelKodu, fonksiyonKaynagi } from './helpers/panelKaynak.js';

/* ── cheerio düğümünü `tabloSatirlari`nin beklediği yüzeye sarar ── */
function sar($, el) {
  return {
    get children() { return $(el).children().toArray().map((c) => sar($, c)); },
    get innerHTML() { return $(el).html() || ''; },
    get textContent() { return $(el).text() || ''; },
    querySelector: (sel) => { const b = $(el).find(sel).first(); return b.length ? sar($, b[0]) : null; },
    querySelectorAll: (sel) => $(el).find(sel).toArray().map((c) => sar($, c)),
    get id() { return $(el).attr('id') || ''; },
  };
}

/** Panelden `tbody id` ile tabloyu bulur; sütunlar elle yazılmıyor. */
function panelTablosu(tbodyKimligi) {
  const kaynak = panelKaynagi();
  const i = kaynak.indexOf('<tbody id="' + tbodyKimligi + '"');
  assert.notEqual(i, -1, `panelde ${tbodyKimligi} tablosu yok`);
  const bas = kaynak.lastIndexOf('<table>', i);
  const son = kaynak.indexOf('</table>', i);
  assert.ok(bas !== -1 && son !== -1, `${tbodyKimligi}: tablo sınırları okunamadı`);
  /* Gövde, çağıranın verdiği satırlarla değiştiriliyor: şablondaki
     "Yükleniyor…" satırı veri satırı değil. */
  const thead = kaynak.slice(bas, kaynak.indexOf('</thead>', bas) + '</thead>'.length);
  return (satirlarHtml) => {
    const $ = cheerio.load(thead + '<tbody id="' + tbodyKimligi + '">' + satirlarHtml + '</tbody></table>');
    return sar($, $('table')[0]);
  };
}

const yazici = (() => {
  const kod = panelKodu();
  // eslint-disable-next-line no-new-func
  return new Function(
    'esc',
    `${fonksiyonKaynagi('const MOBIL_SUTUN_SIRASI = {', kod).replace(/^const /, 'const ')}\n`
    + `${fonksiyonKaynagi('function tabloSatirlari(', kod)}\nreturn tabloSatirlari;`,
  )((x) => String(x));
})();

/** Üretilen satırı parçalarına ayırır. */
function coz(html) {
  const $ = cheerio.load(html);
  return {
    sayi: $('.m-satir').length,
    solUst: $('.m-satir').first().find('.ms-sol b').text().trim(),
    solAlt: $('.m-satir').first().find('.ms-sol > span').text().trim(),
    sagUst: $('.m-satir').first().find('.ms-sag b').text().trim(),
    sagAlt: $('.m-satir').first().find('.ms-sag > span').text().trim(),
    ek: $('.m-satir').first().find('.ms-ek').text().trim(),
    eylem: $('.m-satir').first().find('.ms-eylem').text().trim(),
    bos: $('.m-bos').text().trim(),
    eylemSinifi: ($('.m-satir').first().attr('class') || '').includes('m-satir-eylem'),
  };
}

test('⚠️⚠️ PORTFÖY: baş değer görünürlük skoru, "Yayın" rozeti değil', () => {
  /* Genel kural "son veri sütunu baş değerdir" diyor ve burada o sütun
     yayın durumu rozeti. Satırın en büyük sayısı görünürlük skoru.
     ⚠️ SOL ALT BİLEREK BOŞ: kimlik hücresi zaten iki satırlı bir blok
        (`.qcell`), altına üçüncü bir satır koymak site adını kırpıyordu. */
  const tablo = panelTablosu('pfRows');
  const r = coz(yazici(tablo(
    '<tr><td><div class="qcell"><div><b>ornek-site.com</b><span>Prefabrik</span></div></div></td>'
    + '<td>%62</td><td>+4</td><td>—</td>'
    + '<td>28 Ağu</td><td>Yayında</td>'
    + '<td><button data-tenant-ac="x">Aç →</button></td></tr>',
  )));
  assert.equal(r.sayi, 1);
  assert.match(r.solUst, /ornek-site\.com/, 'kimlik sütunu sol üstte değil');
  assert.equal(r.sagUst, '%62', 'baş değer görünürlük skoru değil');
  assert.equal(r.solAlt, '', 'kimlik bloğunun altına fazladan satır konmuş');
  assert.equal(r.sagAlt, '+4', '30 günlük fark sağ altta değil');
  assert.match(r.ek, /28 Ağu/, 'son tarama üçüncü satıra inmemiş');
  assert.match(r.ek, /Yayında/, 'yayın durumu üçüncü satıra inmemiş');
  assert.ok(!/Yayın Yayında/.test(r.ek), 'etiket değerle birlikte iki kez yazılmış');
  assert.ok(!/Uyarı/.test(r.ek), '"—" değeri üçüncü satıra yazılmış (boş değer basılmamalı)');
  assert.equal(r.eylem, 'Aç →', 'eylem kendi yuvasına gitmemiş');
  assert.equal(r.eylemSinifi, true, 'tek denetimli eylem dört sütunlu şebekeye geçmemiş');
});

test('⚠️⚠️ İKİ DÜĞMELİ eylem hücresi KENDİ SATIRINA iniyor (ad kırpılmasın)', () => {
  /* Ölçüldü (iPhone 17, Portföy): "Aç →" + "Sil" sağdaki dar sütuna
     sıkışınca site adı son harfinden kesiliyordu. */
  const tablo = panelTablosu('pfRows');
  const r = coz(yazici(tablo(
    '<tr><td><div class="qcell"><div><b>ornek-site.com</b></div></div></td>'
    + '<td>%62</td><td>+4</td><td>—</td><td>28 Ağu</td><td>Yayında</td>'
    + '<td><button data-tenant-ac="x">Aç →</button> <button data-tenant-del="x">Sil</button></td></tr>',
  )));
  assert.match(r.eylem, /Aç →/);
  assert.match(r.eylem, /Sil/, 'ikinci düğme kaybolmuş');
  assert.equal(r.eylemSinifi, false,
    'iki düğmeli eylem hücresi hâlâ dar sağ sütuna sıkıştırılıyor');
});

test('⚠️⚠️ RAKİP SEO: baş değer ortalama sıra, "Kırık link" değil', () => {
  const tablo = panelTablosu('seoRakip');
  const r = coz(yazici(tablo('<tr><td>rakip.com</td><td>74</td><td>8,2</td><td>3</td></tr>')));
  assert.equal(r.solUst, 'rakip.com');
  assert.equal(r.sagUst, '8,2', 'baş değer ortalama sıra değil');
  assert.equal(r.solAlt, '74', 'on-page skoru alt satırda değil');
  assert.equal(r.sagAlt, '3', 'kırık link sayısı sağ altta değil');
  assert.equal(r.ek, '', 'dört sütunlu tabloda üçüncü satır oluşmamalı');
});

test('⚠️ GENEL KURAL (özel sırası olmayan tablo): son veri sütunu baş değer', () => {
  const tablo = panelTablosu('compBeat');
  const r = coz(yazici(tablo(
    '<tr><td>prefabrik ev fiyat</td><td>rakip.com</td><td>evet</td><td>hayır</td><td>Kaybedildi</td></tr>',
  )));
  assert.equal(r.solUst, 'prefabrik ev fiyat');
  assert.equal(r.sagUst, 'Kaybedildi');
  assert.equal(r.solAlt, 'rakip.com');
  assert.equal(r.sagAlt, 'evet');
  assert.match(r.ek, /Senin görünürlüğün hayır/, 'artan sütun başlığıyla inmemiş');
});

test('⚠️⚠️ HİÇBİR SÜTUN KAYBOLMUYOR (yedi sütunlu portföy satırı)', () => {
  /* Satırın tamamı okunduğunda her hücrenin değeri bir yerde geçmeli.
     Sessiz sütun kaybı bu üründe ölçülmüş bir sınıf: tablo telefonda
     gizlendiği için kaybolan sütunun hiçbir belirtisi kalmaz. */
  const tablo = panelTablosu('pfRows');
  const html = yazici(tablo(
    '<tr><td>a.com</td><td>%62</td><td>+4</td><td>2 uyarı</td>'
    + '<td>28 Ağu</td><td>Yayında</td><td><button>Aç →</button></td></tr>',
  ));
  const metin = cheerio.load(html).text();
  for (const deger of ['a.com', '%62', '+4', '2 uyarı', '28 Ağu', 'Yayında', 'Aç →']) {
    assert.ok(metin.includes(deger), `sütun kaybolmuş: ${deger}`);
  }
});

test('⚠️ boş-durum satırı CÜMLE olarak basılıyor, satır şebekesine girmiyor', () => {
  const tablo = panelTablosu('compBeat');
  const r = coz(yazici(tablo('<tr><td colspan="5">Henüz rakip ölçümü yok.</td></tr>')));
  assert.equal(r.sayi, 0, 'durum cümlesi veri satırı gibi basılmış');
  assert.equal(r.bos, 'Henüz rakip ölçümü yok.');
});

test('⚠️ UYDURMA İKON YOK: yuvarlak kutu ancak gerçek görsel varsa', () => {
  const tablo = panelTablosu('compBeat');
  const gorselsiz = yazici(tablo('<tr><td>soru</td><td>r.com</td><td>e</td><td>h</td><td>K</td></tr>'));
  assert.ok(!/ms-ik/.test(gorselsiz), 'görsel yokken boş ikon kutusu çizilmiş');
  const gorselli = yazici(tablo(
    '<tr><td><img src="/x.png" alt=""> soru</td><td>r.com</td><td>e</td><td>h</td><td>K</td></tr>',
  ));
  assert.match(gorselli, /ms-ik/, 'gerçek görsel varken ikon kutusu çizilmemiş');
});
