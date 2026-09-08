/**
 * HABER / MAKALE SAYFA DENETİMİ.
 *
 * ⚠️⚠️ NEDEN VAR (2026-09-08 kullanıcı sorusu: "geo audit haber siteleri için
 *    de çalışıyor mu"). Ölçüldü: koşuyordu ama HABER OLARAK değil. Ana
 *    puanlayıcının üç KPI'ı site türünden bağımsız, sektör profillerinin
 *    16'sının hepsi işletme odaklıydı ve içlerinde `NewsArticle` YOKTU. Yani
 *    kusursuz haber işaretlemesi olan bir yayın bunun için hiç puan almıyordu.
 *
 * ⚠️ Bu dosya iki katmanı birden kolluyor: ayrıntılı denetim
 *    (`haberSayfasiDenetle`) ve ana denetim adaptörü (`analyzeNewsReadiness`).
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { haberSayfasiDenetle, analyzeNewsReadiness } from '../services/seo/haberSayfasi.js';

const sema = (o) => `<html><head><script type="application/ld+json">${JSON.stringify(o)}</script></head><body><article>x</article></body></html>`;

const TAM = {
  '@context': 'https://schema.org',
  '@type': 'NewsArticle',
  headline: 'Ankara\'da yeni konut projesi açıldı',
  author: { '@type': 'Person', name: 'Ayşe Yılmaz' },
  datePublished: '2026-09-08T09:00:00+03:00',
  dateModified: '2026-09-08T11:30:00+03:00',
  publisher: { '@type': 'NewsMediaOrganization', name: 'Örnek Gazete' },
  image: 'https://x.test/a.jpg',
  articleSection: 'Ekonomi',
};

/* ══════════════ ayrıntılı denetim ══════════════ */

test('⚠️⚠️ ALANLAR YALNIZ ŞEMADAN OKUNUYOR (metinden çıkarım yok)', () => {
  /* Ürün denetimindeki fiyat kuralının kardeşi: sayfa metninden regex ile
     yakalanan bir tarih "yayın tarihi" sayılmaz; yanlış tarih, yanlış
     tazelik demek. */
  const html = `<html><body><article>
      <p>Yayın tarihi: 1 Ocak 2020</p><p>Yazan: Mehmet Demir</p>
    </article></body></html>`;
  const d = haberSayfasiDenetle(html);
  assert.equal(d.haberVar, false, 'şema yokken metинden haber uydurulmamalı');
  assert.equal(d.haber, null);
  assert.match(d.not, /okunamıyor|bulunmadı/, '"sorun yok" denmemeli');
});

test('tam künyede bütün alanlar çözülüyor ve bulgu kalmıyor', () => {
  const d = haberSayfasiDenetle(sema(TAM));
  assert.equal(d.haberVar, true);
  assert.equal(d.tip, 'NewsArticle');
  assert.equal(d.haber.yazar, 'Ayşe Yılmaz');
  assert.equal(d.haber.yayinci, 'Örnek Gazete');
  assert.equal(d.haber.bolum, 'Ekonomi');
  assert.equal(d.haber.kaynak, 'YAPILANDIRILMIS_VERI');
  assert.deepEqual(d.bulgular, [], `beklenmeyen bulgu: ${JSON.stringify(d.bulgular)}`);
});

test('⚠️⚠️ YAZAR VE YAYIN TARİHİ ENGEL SEVİYESİ (uyarı değil)', () => {
  /* Kime ait olduğu bilinmeyen ve ne zaman yazıldığı belirsiz metin alıntı
     almıyor; bu ikisi "eksik" değil "kapı kapalı". */
  const { author, datePublished, ...eksik } = TAM;
  const d = haberSayfasiDenetle(sema(eksik));
  const kodlar = d.bulgular.filter((b) => b.onem === 'engel').map((b) => b.kod);
  assert.ok(kodlar.includes('YAZAR_YOK'), `yazar engeli yok: ${kodlar.join(',')}`);
  assert.ok(kodlar.includes('YAYIN_TARIHI_YOK'), `yayın tarihi engeli yok: ${kodlar.join(',')}`);
});

test('⚠️ ISO OLMAYAN TARİH "var" sayılmıyor', () => {
  const d = haberSayfasiDenetle(sema({ ...TAM, datePublished: 'dün' }));
  assert.equal(d.haber.yayinTarihi, null, 'okunamayan tarih alana yazılmamalı');
  assert.ok(d.bulgular.some((b) => b.kod === 'YAYIN_TARIHI_YOK' && /ISO/.test(b.mesaj)),
    'okunamayan tarih ile hiç olmayan tarih aynı cümleyle geçiştirilmemeli');
});

test('⚠️ güncelleme yayından ÖNCEYSE söyleniyor (şablon hatası)', () => {
  const d = haberSayfasiDenetle(sema({ ...TAM, dateModified: '2026-09-07T00:00:00+03:00' }));
  assert.ok(d.bulgular.some((b) => b.kod === 'TARIH_TUTARSIZ'));
});

test('⚠️ Article kabul ediliyor ama zayıf sinyal olarak işaretleniyor', () => {
  /* Yalnız `NewsArticle` kabul etmek, doğru işaretlenmiş siteleri haksız yere
     düşürürdü; ikisi aynı şey de değil. */
  const d = haberSayfasiDenetle(sema({ ...TAM, '@type': 'Article' }));
  assert.equal(d.haberVar, true, 'Article reddedilmemeli');
  assert.ok(d.bulgular.some((b) => b.kod === 'HABER_TIPI_GENEL'));
});

test('⚠️ @graph içine gömülü haber de bulunuyor', () => {
  const html = sema({ '@context': 'https://schema.org', '@graph': [{ '@type': 'WebSite' }, TAM] });
  assert.equal(haberSayfasiDenetle(html).haberVar, true, '@graph düzleştirilmiyor');
});

test('⚠️ bozuk JSON-LD sessizce yutulmuyor', () => {
  const html = '<html><head><script type="application/ld+json">{bozuk</script></head><body><article>x</article></body></html>';
  const d = haberSayfasiDenetle(html);
  assert.equal(d.bozukSema, 1);
  assert.ok(d.bulgular.some((b) => b.kod === 'BOZUK_SEMA' && b.onem === 'engel'));
});

/* ══════════════ ana denetim adaptörü ══════════════ */

test('⚠️⚠️ HİZMET SİTESİ KAPSAM DIŞI (olmayan kusur rapora girmiyor)', () => {
  const html = '<html><body><h1>Avukatlık hizmetleri</h1><p>Danışmanlık veriyoruz.</p></body></html>';
  const r = analyzeNewsReadiness(html);
  assert.equal(r.applicable, false,
    'haberle ilgisi olmayan sayfaya "haber şeman yok" demek olmayan bir kusuru rapora sokar');
  assert.equal(r.score, undefined);
});

test('⚠️⚠️ ŞEMASIZ AMA HABER OLAN SAYFA KAPSAMA GİRİYOR', () => {
  /* Asıl kazanç bu dal: şeması olmayan haber sayfası "uygulanamaz" diye
     atlanırsa, düzeltilmesi gereken tek durum hiç raporlanmaz. */
  const html = `<html><body><article><h1>Bir haber</h1>
    <meta property="article:published_time" content="2026-09-08"></article></body></html>`;
  const r = analyzeNewsReadiness(html);
  assert.equal(r.applicable, true);
  assert.equal(r.score, 0);
  assert.equal(r.grade, 'critical');
  assert.ok(r.recommendations.some((x) => /NewsArticle/.test(x)));
});

test('tam künye 100 puan ve öneri bırakmıyor', () => {
  const r = analyzeNewsReadiness(sema(TAM));
  assert.equal(r.score, 100);
  assert.equal(r.grade, 'good');
  assert.deepEqual(r.recommendations, []);
});

test('⚠️ ağırlıklar toplamı 100 (puan tavanı kaçak vermiyor)', () => {
  /* Ağırlık eklenip toplam 1'i aşarsa skor 100'ü geçer ve rapor anlamsızlaşır. */
  const r = analyzeNewsReadiness(sema(TAM));
  assert.ok(r.score <= 100, `skor tavanı aşıldı: ${r.score}`);
});

test('⚠️ Article künyesi tam olsa da NewsArticle önerisi çıkıyor', () => {
  const r = analyzeNewsReadiness(sema({ ...TAM, '@type': 'Article' }));
  assert.equal(r.signals.haberTuruKesin, false);
  assert.ok(r.recommendations.some((x) => /NewsArticle/.test(x)));
  /* ⚠️ Puanı DÜŞÜRMÜYOR: tür ağırlıklarda yok, yalnız öneri tetikliyor. */
  assert.equal(r.score, 100, 'genel Article puanı düşürmemeli, yalnız öneri vermeli');
});

/* ══════════════ sektör katmanı: profil + sorgu paketi ══════════════ */

test('⚠️⚠️ HABER ŞEMA PROFİLLERİ KATALOGDA (16 profilin hepsi işletmeydi)', async () => {
  const { SECTOR_SCHEMA_PROFILES } = await import('../services/geoScoringEngine.js');
  for (const ad of ['NewsMediaOrganization', 'NewsArticle']) {
    assert.ok(SECTOR_SCHEMA_PROFILES[ad], `${ad} profili yok: haber sitesi jenerik profile düşer`);
  }
  /* ⚠️ YAYINCI ile TEK HABER AYRI PROFİL, bilerek: ikisi tek profilde olsaydı
     ana sayfası doğru işaretlenmiş bir yayın, haber sayfaları çıplakken de
     tam puan alırdı. */
  assert.notDeepEqual(
    SECTOR_SCHEMA_PROFILES.NewsMediaOrganization.properties,
    SECTOR_SCHEMA_PROFILES.NewsArticle.properties,
    'yayıncı ve haber profilleri aynılaşmış: sayfa düzeyi ayrımı kaybolur',
  );
  assert.ok(SECTOR_SCHEMA_PROFILES.NewsArticle.properties.includes('author'));
  assert.ok(SECTOR_SCHEMA_PROFILES.NewsArticle.properties.includes('datePublished'));
});

test('⚠️ ürün sayfası profili de var (mağaza profili ürünün yerini tutmuyor)', async () => {
  const { SECTOR_SCHEMA_PROFILES } = await import('../services/geoScoringEngine.js');
  assert.ok(SECTOR_SCHEMA_PROFILES.Product, 'Product profili yok');
  assert.ok(SECTOR_SCHEMA_PROFILES.Product.properties.includes('offers'));
  assert.ok(SECTOR_SCHEMA_PROFILES.OnlineStore, 'mağaza profili kaybolmuş');
});

test('⚠️⚠️ HABER SORGU PAKETİ VAR ve BİLGİ niyetli (karar niyetli değil)', async () => {
  const { suggestSectorQueries } = await import('../services/citation/sectorQueryPacks.js');
  const r = suggestSectorQueries({ sector: 'Haber ajansı', city: 'Ankara', keywords: ['gazete'] });
  assert.equal(r.matched, true, 'haber sektörü hiçbir pakete eşleşmiyor');
  assert.equal(r.key, 'haber');
  assert.ok(r.queries.length >= 3);

  /* ⚠️⚠️ ASIL İDDİA BU. Diğer sektörlerde değerli sorgu KARAR niyetli ("en
     iyi", "tavsiye"); haberde kimse "en iyi haber sitesi" diye sormuyor,
     motorlar yayını bir OLAYI anlatırken kaynak gösteriyor. Paket karar
     kalıplarına kayarsa ölçüm yanlış soruyu ölçmeye başlar. */
  const hepsi = r.queries.join(' ').toLocaleLowerCase('tr');
  assert.ok(!/en iyi|tavsiye|nasıl seçilir/.test(hepsi),
    `haber paketi karar niyetli kalıba kaymış: ${r.queries.join(' | ')}`);
  assert.ok(/ne oldu|son durum|haberleri|açıklaması|kaynak/.test(hepsi),
    'haber paketi olay/konu ekseninde değil');
});

test('⚠️ haber paketi şehri olmayan yayında da çalışıyor', async () => {
  const { suggestSectorQueries } = await import('../services/citation/sectorQueryPacks.js');
  const r = suggestSectorQueries({ sector: 'haber', city: '', keywords: [] });
  assert.equal(r.matched, true);
  assert.ok(!r.queries.some((q) => /\{şehir\}/.test(q)), 'yer tutucu işlenmemiş');
});

test('⚠️⚠️ ANA DENETİM UCU `news` ALANINI DÖNDÜRÜYOR (bağlantı kopmasın)', () => {
  /* ⚠️ Modülü yazmak yetmiyor, ÇAĞRILMASI gerekiyor. Bu depoda tekrar eden
     arıza sınıfı tam bu: "kod pakette var ama çağrılmıyor". Ticaret kardeşi
     (`commerce`) yıllardır bağlı; haberin de aynı üç yerde geçmesi lazım:
     hesaplama, önbellek çözümü ve yanıt gövdesi. */
  const kaynak = readFileSync(new URL('../controllers/geoController.js', import.meta.url), 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^\s*\/\/.*$/gm, '');
  assert.match(kaynak, /analyzeNewsReadiness\(html\)/, 'haber modülü hiç çağrılmıyor');
  assert.match(kaynak, /news: newsComputed/, 'sonuç önbelleğe/çıktıya konmuyor');
  assert.match(kaynak, /const \{[^}]*\bnews\b[^}]*\} = computed/, 'önbellekten çözülmüyor');
  assert.match(kaynak, /^\s*news,$/m, 'yanıt gövdesinde `news` yok: panel alanı hiç görmez');
});
