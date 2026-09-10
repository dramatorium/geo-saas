/**
 * ERİŞİLEBİLİRLİK DENETİMİ (WCAG'in HTML'den ölçülebilen kısmı).
 *
 * ⚠️⚠️ NEDEN AYRI BOYUT (2026-09-10). Denetimde erişilebilirlik hiç yoktu;
 *    yalnız iki parçası başka bloklara dağılmıştı (`imageAlt` ve `lang`
 *    `onPageAudit`te, etiketsiz form `siteKusurlari`nda). Bu modül o ikisini
 *    TEKRARLAMIYOR, geri kalanını ölçüyor.
 *
 * ⚠️⚠️ RENK KONTRASTI BURADA YOK VE OLAMAZ: hesaplanmış stil gerektiriyor,
 *    yani tarayıcı. HTML'den "kontrast iyi" demek uydurma olurdu. Aynı sebep
 *    odak görünürlüğü ve dokunma hedefi ölçüsü için de geçerli.
 *
 * ⚠️ SAF: ağsız, DB'siz. Skor üretmiyor; bulgu listesi + sayım.
 */

import * as cheerio from 'cheerio';

const ENGEL = 'engel';
const UYARI = 'uyari';

const clean = (v) => String(v || '').replace(/\s+/g, ' ').trim();

/** Ne olduğunu söylemeyen bağlantı metinleri (ekran okuyucu listesinde işe yaramaz). */
const ANLAMSIZ_METIN = [
  'buraya tıkla', 'buraya tıklayın', 'tıkla', 'tıklayın', 'devamı', 'devamını oku',
  'daha fazla', 'detay', 'detaylar', 'oku', 'link', 'bağlantı', 'burada',
  'click here', 'read more', 'more', 'here', 'link',
];

export function analyzeAccessibility(html) {
  const ham = String(html || '');
  if (!ham.trim()) return { applicable: false, bulgular: [], sayim: { engel: 0, uyari: 0 }, olculenler: {}, source: 'html-yok' };
  const $ = cheerio.load(ham);
  const bulgular = [];
  const ekle = (kod, seviye, baslik, detay, duzeltme = null) => bulgular.push({ kod, seviye, baslik, detay, duzeltme });

  /* ——— 1) Başlık sırası ———
     ⚠️ ATLAMA ölçülüyor (h1'den h3'e), "h2 kullanılmamış" DEĞİL. Ekran
        okuyucu başlıkları liste gibi geziyor; atlanan seviye o listede
        kayıp bir dal demek. */
  const basliklar = $('h1,h2,h3,h4,h5,h6').toArray().map((el) => Number(el.tagName.slice(1)));
  const atlamalar = [];
  for (let i = 1; i < basliklar.length; i += 1) {
    if (basliklar[i] - basliklar[i - 1] > 1) atlamalar.push(`h${basliklar[i - 1]} → h${basliklar[i]}`);
  }
  if (atlamalar.length) {
    ekle('baslikSirasi', UYARI, 'Başlık seviyesi atlanmış',
      `${atlamalar.length} yerde seviye atlanıyor (${atlamalar.slice(0, 3).join(', ')}). Ekran okuyucu başlık listesinde kopukluk görüyor.`,
      'Seviyeleri sırayla kullanın: h2\'den sonra h3, h3\'ten sonra h4.');
  }

  /* ——— 2) Boş başlık ——— */
  const bosBaslik = $('h1,h2,h3,h4,h5,h6').toArray().filter((el) => !clean($(el).text())).length;
  if (bosBaslik) {
    ekle('bosBaslik', UYARI, 'Boş başlık etiketi',
      `${bosBaslik} başlık etiketinin içi boş. Ekran okuyucu boş bir başlık duyuruyor.`,
      'İçi boş başlıkları kaldırın ya da metin verin.');
  }

  /* ——— 3) Yinelenen id ———
     ⚠️⚠️ SESSİZ AMA AĞIR: `label[for]`, `aria-labelledby` ve çapa bağlantıları
        id'ye göre çözülüyor; iki aynı id varsa tarayıcı İLKİNİ alıyor ve
        etiket yanlış alana bağlanıyor. */
  const idler = $('[id]').toArray().map((el) => clean($(el).attr('id'))).filter(Boolean);
  const yinelenen = [...new Set(idler.filter((v, i) => idler.indexOf(v) !== i))];
  if (yinelenen.length) {
    ekle('yinelenenId', ENGEL, 'Aynı id birden fazla öğede',
      `${yinelenen.length} id tekrar ediyor (${yinelenen.slice(0, 3).join(', ')}). Etiket bağlama ve sayfa içi çapalar yanlış öğeye gidiyor.`,
      'Her id sayfada tek olmalı.');
  }

  /* ——— 4) Anlamsız bağlantı metni ———
     ⚠️ `aria-label`/`title` taşıyan bağlantı MUAF: erişilebilir adı oradan
        geliyor, görünen metnin kısa olması sorun değil. */
  const anlamsiz = $('a[href]').toArray().filter((el) => {
    const $el = $(el);
    if (clean($el.attr('aria-label')) || clean($el.attr('title'))) return false;
    const metin = clean($el.text()).toLowerCase().replace(/[.!?…»→]/g, '').trim();
    return metin.length > 0 && ANLAMSIZ_METIN.includes(metin);
  });
  if (anlamsiz.length) {
    ekle('anlamsizBaglanti', UYARI, 'Ne olduğunu söylemeyen bağlantı',
      `${anlamsiz.length} bağlantının metni "tıkla / devamı / daha fazla" gibi. Ekran okuyucu bağlantıları liste hâlinde okuyunca hiçbiri ayırt edilemiyor.`,
      'Bağlantı metnini hedefi anlatacak şekilde yazın ("Fiyatlandırmayı gör").');
  }

  /* ——— 5) Yalnız görselden oluşan bağlantı, alt metni yok ——— */
  const gorselBaglanti = $('a[href]').toArray().filter((el) => {
    const $el = $(el);
    if (clean($el.text())) return false;
    if (clean($el.attr('aria-label')) || clean($el.attr('title'))) return false;
    const imgs = $el.find('img').toArray();
    return imgs.length > 0 && imgs.every((im) => !clean($(im).attr('alt')));
  }).length;
  if (gorselBaglanti) {
    ekle('gorselBaglanti', ENGEL, 'Alt metni olmayan görsel bağlantı',
      `${gorselBaglanti} bağlantı yalnız görselden oluşuyor ve görselin alt metni yok. Ekran okuyucu kullanıcısı bu bağlantının nereye gittiğini bilemiyor.`,
      'Görsele açıklayıcı alt metni verin ya da bağlantıya `aria-label` ekleyin.');
  }

  /* ——— 6) Başlıksız iframe ——— */
  const iframeler = $('iframe').toArray();
  const basliksizIframe = iframeler.filter((el) => !clean($(el).attr('title')) && !clean($(el).attr('aria-label'))).length;
  if (basliksizIframe) {
    ekle('iframeBaslik', UYARI, 'Başlıksız iframe',
      `${basliksizIframe} iframe'in \`title\`ı yok (harita, video, form gömmesi). Ekran okuyucu "çerçeve" diyip geçiyor.`,
      'Her iframe\'e ne olduğunu söyleyen bir `title` ekleyin.');
  }

  /* ——— 7) Başlıksız veri tablosu ———
     ⚠️ `th` YOKSA sorun; `role="presentation"` taşıyan düzen tablosu MUAF
        (o zaten veri tablosu olmadığını beyan ediyor). */
  const tablolar = $('table').toArray().filter((el) => clean($(el).attr('role')).toLowerCase() !== 'presentation');
  const basliksizTablo = tablolar.filter((el) => $(el).find('th').length === 0).length;
  if (basliksizTablo) {
    ekle('tabloBaslik', UYARI, 'Başlık satırı olmayan tablo',
      `${basliksizTablo} tabloda \`<th>\` yok. Ekran okuyucu hücreyi okurken hangi kolona ait olduğunu söyleyemiyor.`,
      'Başlık hücrelerini `<th>` yapın ya da düzen tablosuysa `role="presentation"` verin.');
  }

  /* ——— 8) Odaklanabilir öğe aria-hidden ———
     ⚠️⚠️ KLAVYE TUZAĞI: öğe odak sırasında ama ekran okuyucudan gizli;
        kullanıcı bir yere odaklanıyor ve orada ne olduğu söylenmiyor. */
  const gizliOdak = $('[aria-hidden="true"]').toArray().filter((el) => {
    const $el = $(el);
    if ($el.is('a[href], button, input, select, textarea')) return true;
    return $el.find('a[href], button, input:not([type="hidden"]), select, textarea').length > 0;
  }).length;
  if (gizliOdak) {
    ekle('gizliOdak', ENGEL, 'Gizlenmiş ama odaklanabilir öğe',
      `${gizliOdak} öğe \`aria-hidden="true"\` taşıyor ama içinde odaklanabilir bir öğe var. Klavye oraya gidiyor, ekran okuyucu hiçbir şey söylemiyor.`,
      'Gizlenecek öğeyi odak sırasından da çıkarın (`tabindex="-1"` ya da gerçekten gizleyin).');
  }

  /* ——— 9) Pozitif tabindex ——— */
  const pozitifTab = $('[tabindex]').toArray().filter((el) => Number(clean($(el).attr('tabindex'))) > 0).length;
  if (pozitifTab) {
    ekle('pozitifTabindex', UYARI, 'Pozitif `tabindex`',
      `${pozitifTab} öğede \`tabindex\` sıfırdan büyük. Odak sırası DOM sırasından kopuyor ve klavye gezinmesi öngörülemez oluyor.`,
      '`tabindex="0"` kullanın; sırayı DOM düzeniyle kurun.');
  }

  const sayim = {
    engel: bulgular.filter((b) => b.seviye === ENGEL).length,
    uyari: bulgular.filter((b) => b.seviye === UYARI).length,
  };
  bulgular.sort((a, b) => (a.seviye === ENGEL ? -1 : 0) - (b.seviye === ENGEL ? -1 : 0));
  return {
    applicable: true,
    bulgular,
    sayim,
    olculenler: {
      baslikSayisi: basliklar.length,
      baslikAtlamasi: atlamalar.length,
      iframeSayisi: iframeler.length,
      tabloSayisi: tablolar.length,
      yinelenenIdSayisi: yinelenen.length,
    },
    /* ⚠️ Neyin ölçülmediğini AÇIKÇA söylüyoruz: renk kontrastı, odak
       görünürlüğü ve dokunma hedefi tarayıcı gerektiriyor. */
    olculemeyen: ['renk kontrastı', 'odak görünürlüğü', 'dokunma hedefi ölçüsü'],
    source: 'html',
  };
}

export default { analyzeAccessibility };
