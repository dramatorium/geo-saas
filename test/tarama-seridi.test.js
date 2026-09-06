/**
 * TARAMA ŞERİDİ: panelin çizdiği şey doğru mu.
 *
 * ⚠️⚠️ ÇİZİM DAVRANIŞLA SINANIYOR. `taramaSeridiCiz` panel kaynağından
 *    çıkarılıp GERÇEKTEN çalıştırılıyor (sahte DOM ile); kaynakta metin arayan
 *    bir nöbetçi, fonksiyon hiç çağrılmasa da yeşil kalırdı. Bu depoda
 *    "kod pakette var, kod çağrılıyor, çağrılan şey var" ayrımı defalarca
 *    yakalandı.
 *
 * ⚠️ Panel tek küresel kapsamda birleştirilip servis ediliyor (server.js →
 *    PANEL_PARCALARI), yani parça tek başına içe aktarılamıyor. Fonksiyonlar
 *    kaynaktan alınıp yalıtılmış bir kapsamda değerlendiriliyor.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const KOD = fs.readFileSync(path.join(process.cwd(), 'panel/09-yonlendirme.js'), 'utf8');

/** Panelden çizim fonksiyonlarını yalıtılmış kapsamda kur. */
function kurulum() {
  const parcalar = ['TR_BASLIK', 'TR_SURUYOR', 'trSure', 'trGecen', 'trSeritKabi', 'taramaSeridiCiz'];
  const bas = KOD.indexOf('const TR_BASLIK');
  const son = KOD.indexOf('let _taramaNesli');
  assert.ok(bas > 0 && son > bas, 'çizim bloğu bulunamadı: dosya yeniden düzenlenmiş olabilir');
  const govde = KOD.slice(bas, son);
  for (const ad of parcalar) {
    assert.ok(govde.includes(ad), `${ad} çizim bloğunda yok`);
  }

  const kap = {
    hidden: true,
    innerHTML: '',
    querySelector() { return null; },
  };
  const belge = { getElementById: (id) => (id === 'ovScanStatus' ? kap : null) };
  const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));

  // eslint-disable-next-line no-new-func
  const fabrika = new Function('document', 'esc', `${govde}; return { taramaSeridiCiz, trSure, trGecen };`);
  return { kap, ...fabrika(belge, esc) };
}

function ciz(durum) {
  const o = kurulum();
  o.taramaSeridiCiz(durum);
  return { html: o.kap.innerHTML, gizli: o.kap.hidden };
}

/* ══════════════ hangi gösterge ══════════════ */

test('⚠️⚠️ yüzde BİLİNİYORSA çubuk, o yüzdeyle', () => {
  const { html } = ciz({ durum: 'OLCULUYOR', yuzde: 45, tamamlanan: 9, toplam: 20, gecenSaniye: 180, kalanSaniye: 220 });
  assert.match(html, /tr-bar/);
  assert.match(html, /width:45%/, 'çubuk gerçek yüzdeyi göstermeli');
  assert.ok(!/belirsiz/.test(html), 'yüzde varken belirsiz hareket gösterilmemeli');
  assert.match(html, /tr-halka/, 'ölçülürken dönen halka da olmalı');
});

test('⚠️⚠️ yüzde BİLİNMİYORSA sahte dolum YOK, belirsiz hareket var', () => {
  const { html } = ciz({ durum: 'OLCULUYOR', yuzde: null, gecenSaniye: 90, kalanSaniye: null });
  assert.match(html, /tr-bar belirsiz/, 'kaynağı olmayan bir dolum yanlış bilgi verir');
  assert.ok(!/style="width:/.test(html), 'belirsiz çubuğa yüzde yazılmamalı');
  assert.match(html, /dayanak yok/i, 'kullanıcıya neden süre yazmadığımız söylenmeli');
});

/* ══════════════ süre dürüstlüğü ══════════════ */

test('⚠️⚠️ kalan süre YOKSA hiçbir dakika yazılmıyor', () => {
  const { html } = ciz({ durum: 'OLCULUYOR', yuzde: 10, tamamlanan: 2, toplam: 20, gecenSaniye: 40, kalanSaniye: null });
  assert.ok(!/kaldı/.test(html), 'dayanak yokken kalan süre iddia edilemez');
  assert.match(html, /2\/20 ölçüm bitti/, 'bunun yerine ölçülen gerçek yazılmalı');
});

test('kalan süre varsa yazılıyor ve kaba (kesin dakika iddiası yok)', () => {
  const { html } = ciz({ durum: 'OLCULUYOR', yuzde: 50, tamamlanan: 10, toplam: 20, gecenSaniye: 200, kalanSaniye: 200 });
  assert.match(html, /~3 dk kaldı/);
});

test('trSure: 90 sn altı saniyeye yuvarlanıyor, üstü dakikaya', () => {
  const o = kurulum();
  assert.equal(o.trSure(42), '~40 sn');
  assert.equal(o.trSure(200), '~3 dk');
  assert.equal(o.trSure(null), '', 'null süre boş metin, "0" değil');
});

/* ══════════════ sırada ══════════════ */

test('⚠️ sıradaki işte çubuk YOK (henüz başlamadı)', () => {
  const { html } = ciz({ durum: 'SIRADA', beklenenSure: 420 });
  assert.ok(!/tr-bar/.test(html), 'başlamamış iş için ilerleme çubuğu gösterilemez');
  assert.match(html, /yaklaşık 7 dakika/, 'söylenebilecek dürüst şey: başlayınca ne kadar sürer');
  assert.match(html, /tr-halka durgun/, 'halka dönmemeli, iş çalışmıyor');
});

test('⚠️ geçmişi olmayan ilk taramada süre İDDİA EDİLMİYOR', () => {
  const { html } = ciz({ durum: 'SIRADA', beklenenSure: null });
  assert.match(html, /henüz bilmiyoruz/i);
  assert.ok(!/dakika sürer/.test(html), 'dayanak yokken dakika uydurulamaz');
});

/* ══════════════ biten durumlar ══════════════ */

test('tam kapsamda kaç motorun ölçüldüğü yazılıyor', () => {
  const { html } = ciz({ durum: 'BITTI', kapsam: { tam: true, olculen: 2, etkin: 2, dusenler: [] } });
  assert.match(html, /2\/2 motor ölçüldü/);
  assert.match(html, /tr-isaret ok/);
});

test('⚠️⚠️ EKSİK KAPSAM: düşen motor ADIYLA söyleniyor ve skorun neden yok olduğu yazılıyor', () => {
  const { html } = ciz({ durum: 'EKSIK', kapsam: { tam: false, olculen: 1, etkin: 2, dusenler: ['ChatGPT'] } });
  assert.match(html, /ChatGPT ölçüm yapamadı/, 'sayı tek başına eyleme dönüşmüyor');
  assert.match(html, /Skor yayınlanmadı/, 'skorun neden görünmediği söylenmeli');
  assert.match(html, /tr-bar uyari/, 'eksik dolum ölçümün eksik kaldığını gösteriyor');
  assert.match(html, /width:50%/, 'çubuk gerçek kapsamı göstermeli');
});

test('⚠️ düşen motor adı bilinmiyorsa da cümle kuruluyor (boş satır kalmıyor)', () => {
  const { html } = ciz({ durum: 'EKSIK', kapsam: { tam: false, olculen: 1, etkin: 2, dusenler: [] } });
  assert.match(html, /Motorlardan biri ölçüm yapamadı/);
});

test('başarısız tarama yeniden deneneceğini söylüyor', () => {
  const { html } = ciz({ durum: 'BASARISIZ' });
  assert.match(html, /tr-isaret kotu/);
  assert.match(html, /yeniden deneniyor/i);
});

test('⚠️ ATLANDI hata gibi GÖSTERİLMİYOR ve gerekçesi yazılıyor', () => {
  const { html } = ciz({ durum: 'ATLANDI', skipCode: 'PLAN', skipReason: 'Paketiniz AI ölçümü içermiyor.' });
  assert.ok(!/tr-isaret kotu/.test(html), 'plan kararı kırmızı gösterilemez');
  assert.match(html, /tr-isaret notr/);
  assert.match(html, /Paketiniz AI ölçümü içermiyor/);
  assert.match(html, /data-screen="billing"/, 'plan engelinde çıkış yolu gösterilmeli');
});

/* ══════════════ güvenlik ve boş durum ══════════════ */

test('⚠️⚠️ sunucudan gelen metin KAÇIŞLA basılıyor (HTML enjeksiyonu yok)', () => {
  const { html } = ciz({ durum: 'ATLANDI', skipReason: '<img src=x onerror=alert(1)>' });
  assert.ok(!/<img/.test(html), 'atlama gerekçesi ham HTML olarak basılmamalı');
  assert.match(html, /&lt;img/);
});

test('⚠️ düşen motor adları da kaçışlı', () => {
  const { html } = ciz({ durum: 'EKSIK', kapsam: { olculen: 0, etkin: 1, dusenler: ['<b>x</b>'] } });
  assert.ok(!/<b>x<\/b>/.test(html));
});

test('durum YOK ise şerit gizleniyor (boş kutu bırakmıyor)', () => {
  const a = ciz({ durum: 'YOK' });
  assert.equal(a.gizli, true);
  assert.equal(a.html, '');
  const b = ciz(null);
  assert.equal(b.gizli, true);
});
