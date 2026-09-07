/**
 * STRATEJİ EKRANI nöbetçileri.
 *
 * ⚠️⚠️ ASIL İDDİA: GRAF TEK YÜZEY DEĞİL. Yalnız tuval çizen bir ekran, klavye
 *    ve ekran okuyucu kullanıcısını strateji hafızasından TAMAMEN dışarı
 *    bırakır. Karar 2026-09-03'te verildi ve bu test onu kilitliyor.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { fonksiyonGovdesi } from './helpers/govde.js';

const KOK = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const KAYNAK = readFileSync(path.join(KOK, 'panel/08c-strateji.js'), 'utf8');

const yorumsuz = (s) => s
  .replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '))
  .replace(/(^|[^:])\/\/[^\n]*/g, (m, o) => o + ' '.repeat(m.length - o.length));

function parcayiCalistir() {
  const kapsam = {
    document: { getElementById: () => null, querySelector: () => null, documentElement: {} },
    getComputedStyle: () => ({ getPropertyValue: () => '' }),
    window: {},
    esc: (s) => String(s),
    /* Dört ekranın ortak gezinme şeridi (panel/00-cekirdek.js). Bu test tek
       parçayı yalıtılmış kapsamda koşturuyor, o yüzden sahtelemek gerekiyor. */
    otonomSeridi: () => '',
    api: async () => ({}),
    toast: () => {},
    Math,
    console,
  };
  vm.createContext(kapsam);
  vm.runInContext(KAYNAK, kapsam);
  return kapsam;
}

/* ───────────────── erişilebilirlik ───────────────── */

test('⚠️⚠️ GRAF TEK YÜZEY DEĞİL: aynı veri LİSTE olarak da var', () => {
  const { stratejiScreenHtml } = parcayiCalistir();
  const html = stratejiScreenHtml();
  assert.ok(html.includes('stratejiTuval'), 'tuval yok');
  assert.ok(html.includes('stratejiListe'), 'liste yüzeyi yok: klavye/ekran okuyucu kullanıcısı dışarıda kalır');
});

test('⚠️ tuval ekran okuyucuya kendini anlatıyor ve listeye yönlendiriyor', () => {
  const { stratejiScreenHtml } = parcayiCalistir();
  const html = stratejiScreenHtml();
  assert.match(html, /role="img"/);
  assert.match(html, /aria-label="[^"]*liste/i, 'tuval, aynı bilginin listede olduğunu söylemiyor');
});

test('liste düğümün bütün köken alanlarını gösteriyor', () => {
  const { stratejiListeHtml } = parcayiCalistir();
  const html = stratejiListeHtml({
    dugumler: [{
      id: 'a', tur: 'ICP', baslik: 'KOBİ', kaynakli: false, kaynakUrl: null,
      kilitli: true, surum: 3, derece: 0,
    }],
    yetimler: [{ id: 'a' }],
  });
  assert.match(html, /KOBİ/);
  assert.match(html, /Hedef müşteri/, 'tür adı Türkçeleştirilmemiş');
  assert.match(html, /hiçbir şeye bağlı değil/);
  assert.match(html, /kilitli/);
  assert.match(html, /kaynağı yok/);
  assert.match(html, /sürüm 3/);
});

/* ───────────────── dürüstlük ───────────────── */

test('⚠️⚠️ BOŞ hafıza ARIZA gibi anlatılmıyor', () => {
  /* Kural KELİMEYE değil NİYETE bağlı (2026-09-06'da güncellendi). Eskiden
     "Strateji hafızası henüz kurulmadı" cümlesinin birebir varlığı aranıyordu;
     o cümle boş TUVALE yazılıyordu ve tuval artık boşken hiç çizilmiyor (440
     piksellik ölü alan bırakıyordu). Cümle değişti, kural değişmedi: boş durum
     yapılmamış bir işi anlatır, bozulmuş bir şeyi değil. */
  const kod = yorumsuz(KAYNAK);
  assert.ok(!/kopuk|bozuk|arıza|başarısız/i.test(kod),
    'boş hafıza arıza sözcükleriyle sunulmuş');
  /* Boş durumda kullanıcı BİR ŞEY okumalı: sessiz boşluk da kabul değil. */
  assert.match(kod, /gösterilecek bağ yok/,
    'boş haritada kullanıcıya hiçbir şey söylenmiyor');
  assert.match(kod, /Henüz kayıt yok/,
    'boş listede kullanıcıya hiçbir şey söylenmiyor');
});

test('⚠️⚠️ BULGULAR SUNUCUDAN, panelde YENİDEN HESAPLANMIYOR', () => {
  /* İki kaynak olsaydı er ya da geç ayrışırlardı; kullanıcı ekranda bir sayı,
     raporda başka bir sayı görürdü. */
  const kod = yorumsuz(KAYNAK);
  assert.match(kod, /graf\.bulgular/, 'bulgular sunucudan okunmuyor');
  assert.ok(!/yetim.*filter\(|filter\(.*derece === 0/.test(kod),
    'panel yetimliği kendi hesaplıyor: ikinci kaynak');
});

test('boş liste "kayıt yok" diyor, hata demiyor', () => {
  const { stratejiListeHtml } = parcayiCalistir();
  assert.match(stratejiListeHtml({ dugumler: [] }), /Henüz kayıt yok/);
});

test('bulgu yoksa olumlu ama TEMKİNLİ cümle', () => {
  const { stratejiBulguHtml } = parcayiCalistir();
  const html = stratejiBulguHtml({ bulgular: [] });
  assert.match(html, /açık bir boşluk görünmüyor/,
    '"strateji eksiksiz" gibi kesin bir iddia, ölçülmemiş bir şeyi doğrulamak olurdu');
});

/* ───────────────── çizim ───────────────── */

test('⚠️ yerleşim DETERMİNİST (her çizimde aynı yer)', () => {
  const { stratejiYerlesimHesapla } = parcayiCalistir();
  const dugumler = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
  const kenarlar = [{ kaynakId: 'a', hedefId: 'b' }];
  const bir = stratejiYerlesimHesapla(dugumler, kenarlar, 900, 440);
  const iki = stratejiYerlesimHesapla(dugumler, kenarlar, 900, 440);
  assert.deepEqual(bir, iki, 'zıplayan yerleşim, veriyi değişmiş gibi gösterir');
});

test('yerleşim tuval sınırları içinde kalıyor', () => {
  const { stratejiYerlesimHesapla } = parcayiCalistir();
  const dugumler = Array.from({ length: 12 }, (_, i) => ({ id: 'd' + i }));
  const yer = stratejiYerlesimHesapla(dugumler, [], 900, 440);
  for (const p of Object.values(yer)) {
    assert.ok(p.x >= 60 && p.x <= 840, `x taştı: ${p.x}`);
    assert.ok(p.y >= 40 && p.y <= 400, `y taştı: ${p.y}`);
  }
});

test('düğümsüz yerleşim boş dönüyor, patlamıyor', () => {
  /* ⚠️ `deepEqual(..., {})` KULLANILAMIYOR: parça `vm` bağlamında koşuyor ve
     oradaki nesne BAŞKA bir realm'in `Object.prototype`ını taşıyor; strict
     deepEqual prototip kimliğinde takılıp "same structure but not
     reference-equal" diyor. İddia yapıya değil DAVRANIŞA bağlandı. */
  const { stratejiYerlesimHesapla } = parcayiCalistir();
  const bos = stratejiYerlesimHesapla([], [], 900, 440);
  assert.equal(Object.keys(bos).length, 0);
});

/* ───────────────── dil ve güvenlik ───────────────── */

test('⚠️ görünür metinde yasak jargon yok', () => {
  const kod = yorumsuz(KAYNAK);
  for (const re of [/\binjector\b/i, /\bboost\b/i, /\bdeploy\b/i, /\bworkspace\b/i, /\btenant\b/i, /\bprompt\b/i, /atıf/i]) {
    assert.ok(!re.test(kod), `görünür metne jargon sızmış: ${re}`);
  }
});

test('⚠️⚠️ kullanıcı verisi kaçışsız yazılmıyor', () => {
  const kod = yorumsuz(KAYNAK);
  for (const alan of ['d.baslik', 'd.kaynakUrl', 'x.mesaj']) {
    const re = new RegExp('esc\\(\\s*' + alan.replace('.', '\\.'));
    assert.ok(re.test(kod), `kaçışsız yazılan alan: ${alan}`);
  }
});

test('⚠️ frontend bağımlılığı eklenmemiş (panelde hiç yok)', () => {
  const kod = yorumsuz(KAYNAK);
  assert.ok(!/\b(import|require)\s*\(/.test(kod), 'panel klasik betik; modül yükleyici eklenmiş');
  assert.ok(!/d3|cytoscape|vis-network/i.test(kod), 'dış grafik kütüphanesi eklenmiş');
});

/* ───────────────── panel sözleşmesi ───────────────── */

test('⚠️⚠️ parça ÜÇ listede birden kayıtlı', () => {
  const server = readFileSync(path.join(KOK, 'server.js'), 'utf8');
  const build = readFileSync(path.join(KOK, 'scripts/build-js.mjs'), 'utf8');
  assert.ok(server.includes("'08c-strateji.js'"), 'server.js listesinde yok');
  assert.ok(build.includes("'panel/08c-strateji.js'"), 'derleme listesinde yok');
});

test('ekranın kendi kılavuzu var', () => {
  const kilavuz = readFileSync(path.join(KOK, 'panel/03-kilavuz.js'), 'utf8');
  assert.match(kilavuz, /^\s{2}strateji:\s*\{/m);
});

test('⚠️⚠️ ekran açılınca veri yükleniyor ve SEÇİLİ SİTEYE bağlı', () => {
  /* Komuta ekranında bu kanca UNUTULMUŞTU ve ekran sonsuza kadar
     "Yükleniyor…" gösteriyordu; aynı hatayı ikinci kez yapmamak için
     nöbetçi bu parça için de yazıldı.
     ⚠️ Strateji hafızası kiracı başına: kanca `selectedTenantId` geçmezse
        ekran her sitede aynı şeyi gösterir. */
  /* ⚠️⚠️ SABİT PENCERE KALDIRILDI (2026-09-07). Sınır `bas + 7000` idi ve
     `ovSwitch` gövdesine tek bir yorum eklemek bu testi YANLIŞ KIRMIZIYA
     çevirdi: aranan satır pencerenin dışında kaldı. Aynı sınıf kardeş testte
     yanlış YEŞİL üretiyordu. Sınır artık fonksiyonun kendi kapanışı ve
     bulunamazsa yardımcı fırlatıyor. */
  const genel = readFileSync(path.join(KOK, 'panel/05-genel-bakis.js'), 'utf8');
  const govde = fonksiyonGovdesi(genel, 'ovSwitch', { girinti: 2 });
  assert.match(govde, /key === 'strateji'[\s\S]{0,200}stratejiYukle\(selectedTenantId\)/,
    'ekran açılışında seçili siteyle yükleme yok');
});
