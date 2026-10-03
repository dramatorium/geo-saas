/**
 * KREDİ CÜZDANI, TASARIM REFERANSININ DETAY KALIBINDA (B1 · B2 · B3).
 *
 * ⚠️⚠️ NEDEN BU EKRAN SEÇİLDİ. Referansın detay sayfası bir cüzdan: üstte
 *    renkli vurgu kartı (bakiye), altında ayar kartı (toggle + parametreler),
 *    altında defter tablosu (ne zaman / açıklama / tür / miktar / bakiye).
 *    Sunucu bu alanların HEPSİNİ zaten gönderiyor
 *    (`services/billing/krediCuzdani.js` → `krediDurumu`), yani eşleşme
 *    zorlama değil: `bakiye`, `yenilemeAt`, `otomatikAlim{acik,paketId,
 *    aylikTavan}`, `hareketler[{tur,miktar,sonrakiBakiye,aciklama,createdAt}]`.
 *
 * ⚠️⚠️ BU TURUN EN ÖNEMLİ BULGUSU: `PUT /api/billing/kredi/otomatik` ucu
 *    yazılmıştı ama PANELDE ONU ÇAĞIRAN TEK BİR DÜĞME YOKTU. Müşteri izni
 *    yalnız veritabanından değiştirilebiliyordu. Referansın "Auto top-up"
 *    kartı tam o ayarın şekliydi; yüzey o turda eklendi.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const KOK = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const oku = (p) => readFileSync(path.join(KOK, p), 'utf8');
const KOD = oku('panel/07-admin.js');
const CSS = oku('public/app.html');
const govde = (imza) => {
  const i = KOD.indexOf(imza);
  assert.notEqual(i, -1, `bulunamadı: ${imza}`);
  const son = KOD.indexOf('\n}\n', i);
  assert.notEqual(son, -1, `gövde sonu bulunamadı: ${imza}`);
  return KOD.slice(i, son);
};

test('⚠️⚠️ OTOMATİK ALIM AYARININ PANEL YÜZEYİ VAR (uç artık ölü değil)', () => {
  const g = govde('function billKrediKartiniDoldur(');
  assert.match(g, /id="krediOtoAnahtar"/, 'izin anahtarı yok: uç panelden hiç çağrılamıyor');
  assert.match(g, /'\/api\/billing\/kredi\/otomatik'/, 'anahtar gerçek uca bağlı değil');
  assert.match(g, /method:'PUT'/, 'uç yanlış yöntemle çağrılıyor');
  /* Sunucunun okuduğu alan `acik`; başka bir ad 400 döndürür. */
  assert.match(g, /body:\{ acik: yeniDurum \}/, 'gövde alanı sunucunun okuduğuyla aynı değil');
  const sunucu = oku('controllers/billingController.js');
  assert.match(sunucu, /g\.acik !== undefined/, 'ön koşul: sunucu `acik` alanını okumuyor, iddia geçersiz');
});

test('⚠️⚠️ ANAHTAR İYİMSER ÇEVRİLMİYOR (başarısız istekte yalan söylemiyor)', () => {
  const g = govde('function billKrediKartiniDoldur(');
  const i = g.indexOf("await api('/api/billing/kredi/otomatik'");
  const j = g.indexOf("anahtar.setAttribute('aria-checked'", i);
  assert.ok(i !== -1 && j > i,
    'anahtar sunucu cevabından ÖNCE çevriliyor: istek düşerse kullanıcı kapalı bir izni açık görür');
  assert.match(g, /finally \{ anahtar\.disabled = false; \}/, 'istek sürerken anahtar kilitlenmiyor ya da açılmıyor');
});

test('⚠️⚠️ "OTOMATİK ÇEKİLİR" DEMİYOR (saklı kart yok)', () => {
  /* iyzico yinelenen çekim için kart saklamıyor; izin AÇIKKEN olan tek şey,
     postanın tek tıklık ödeme bağlantısı taşıması. Aynı dürüstlüğü posta
     metninde bir nöbetçi zaten kolluyor (test/kredi-uyarisi.test.js). */
  const g = govde('function billKrediKartiniDoldur(');
  const metin = (g.match(/<span>[^<]*<\/span>/g) || []).join(' ');
  assert.ok(!/otomatik çek|kendiliğinden çek|tahsil edil(ir|ecek)/i.test(metin),
    'kart kendiliğinden tahsilat vaat ediyor; saklı kart yok');
  assert.match(g, /Saklı kart yok/, 'sınır açıkça yazılmamış');
});

test('⚠️⚠️ DEFTER TABLOSU BEŞ SÜTUN ve bakiye sunucudan', () => {
  const g = govde('function billKrediKartiniDoldur(');
  for (const baslik of ['Ne zaman', 'Açıklama', 'Tür', 'Miktar', 'Bakiye']) {
    assert.ok(g.includes('<th'), 'tablo başlığı yok');
    assert.ok(g.includes(baslik), `sütun eksik: ${baslik}`);
  }
  /* ⚠️ BAKİYE HESAPLANMIYOR, OKUNUYOR: `sonrakiBakiye` defterin kendi
     kaydı. Panelde yeniden hesaplamak, defter ile bakiyenin ayrışmasını
     GÖRÜNMEZ kılardı (sunucuda ayrı bir mutabakat aracı var). */
  assert.match(g, /h\.sonrakiBakiye/, 'bakiye sütunu defterden okunmuyor');
  assert.ok(!/bakiye -= |bakiye \+= /.test(g), 'bakiye panelde yeniden hesaplanıyor: defterle ayrışma görünmez olur');
});

test('⚠️⚠️ HER TÜRÜN ROZET SINIFI VAR ve sınıflar GERÇEKTEN tanımlı', () => {
  /* Boş bırakılan tür `class="badge "` üretir: o satır zeminsiz düz metin
     olur ve tablodaki tek biçimsiz hücre olarak kalır (karede görüldü). */
  const g = govde('function billKrediKartiniDoldur(');
  const m = g.match(/const turSinif = \{([^}]*)\}/);
  assert.ok(m, 'tür-rozet eşlemesi yok');
  const ciftler = [...m[1].matchAll(/([A-Z_]+):'([a-z]*)'/g)];
  assert.ok(ciftler.length >= 5, `eşlemede ${ciftler.length} tür var, beklenen en az 5`);
  for (const [, tur, sinif] of ciftler) {
    assert.notEqual(sinif, '', `${tur} rozetsiz: zeminsiz düz metin olarak çizilir`);
    /* ⚠️ OLMAYAN BİR SINIF DA SESSİZCE ZEMİNSİZ ROZET ÜRETİR. */
    assert.ok(CSS.includes(`.okp .badge.${sinif}{`), `badge varyantı CSS'te yok: ${sinif} (${tur})`);
  }
});

test('⚠️ AÇIKLAMA SÜTUNU TÜRÜ TEKRARLAMIYOR', () => {
  /* İlk yazımda üst satır tür adıydı ve hemen sağdaki Tür sütunuyla birebir
     aynı şeyi söylüyordu. Referansın düzeni: üstte insan okunur ad, altında
     monospace makine kimliği. */
  const g = govde('function billKrediKartiniDoldur(');
  const hucre = g.slice(g.indexOf('<td class="kd-ac">'), g.indexOf('</td>', g.indexOf('<td class="kd-ac">')));
  assert.match(hucre, /h\.aciklama/, 'açıklama hücresi açıklamayı basmıyor');
  assert.match(hucre, /kd-kod/, 'makine kimliği satırı yok');
});

test('⚠️⚠️ TABLO SABİT SÜTUN DÜZENİNDE (metin taşmıyor, kesiliyor)', () => {
  /* ÖLÇÜLDÜ: `table-layout:auto` düzende tarayıcı hücre `max-width`ini yok
     sayıyor ve uzun açıklama iki satıra sarıyordu. Referansın kuralı sabit
     sütun + kesilen metin (B3-ek). */
  const i = CSS.indexOf('.okp .kredi-defter .kd-tablo{');
  const kural = CSS.slice(i, CSS.indexOf('}', i));
  assert.match(kural, /table-layout:fixed/, 'tablo sabit düzende değil: uzun açıklama sütunu genişletir');
  /* Rozet sarmıyor: sütun genişletildi VE rozet tek satıra kilitlendi,
     ikisi birlikte gerekli. */
  assert.match(CSS, /\.okp \.kredi-defter \.badge\{ white-space:nowrap/, 'tür rozeti iki satıra inebiliyor');
});

test('⚠️ LİSTE KIRPILIYORSA KAÇ TANESİ GÖSTERİLDİĞİ YAZILIYOR', () => {
  /* Sessizce kırpmak "toplam bu kadar" demenin başka bir yolu olurdu. */
  const g = govde('function billKrediKartiniDoldur(');
  assert.match(g, /gosterilen\.length \+ ' \/ ' \+ tumu\.length/, 'kaç hareketin gösterildiği yazılmıyor');
});

test('⚠️ VURGU KARTI KOYU ZEMİNLİ, METİN TOKENLARI ORADA KULLANILMIYOR', () => {
  /* `--ink` açık temada koyu ve gradyanlı kartın üstünde okunmaz. */
  const i = CSS.indexOf('.okp .kredi-vurgu{');
  const blok = CSS.slice(i, CSS.indexOf('.okp .kredi-ayar{'));
  assert.match(blok, /linear-gradient/, 'vurgu kartı düz renk: referansta gradyan');
  assert.ok(!/color:var\(--ink\)/.test(blok), 'koyu kartta --ink kullanılmış: açık temada okunmaz');
});
