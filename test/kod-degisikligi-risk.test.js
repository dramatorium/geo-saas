/**
 * RİSK KADEMELERİ nöbetçileri: `services/coding/risk.js` bir GÜVENLİK
 * SÖZLEŞMESİ, o yüzden burada test edilen şey davranış değil DEĞİŞMEZ.
 *
 * ⚠️⚠️ BU DOSYADAKİ İDDİALAR GEVŞETİLEMEZ. "Test geçmiyor" diye kademe 2'nin
 *    insan onayını kaldırmak, yazılımın müşterinin sayfasını habersiz
 *    bozabilmesi demektir.
 *
 * ⚠️⚠️ SON BÖLÜM (KANAL GÜCÜ) ÖLÇÜMÜ GERÇEĞE BAĞLIYOR. `risk.js` bir zamanlar
 *    "eklenti gövdeye yazamıyor" diyordu; gövde yazıcısı yazılınca sözleşme
 *    sessizce yalancı oldu. Burada iddia ile eklentinin GERÇEK içeriği
 *    karşılaştırılıyor, böylece ölçüm bir daha sessizce eskiyemez.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  KADEME, KADEMELER, POLITIKA, TURLER,
  turKademesi, turPolitikasi, KANAL_GUCU, kanaldaUygulanabilir,
} from '../services/coding/risk.js';

const KOK = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/* ───────────────── kademe politikaları ───────────────── */

test('⚠️⚠️ KADEME 2 İNSAN ONAYI ZORUNLU', () => {
  assert.equal(POLITIKA[KADEME.YURUTME].insanOnayi, true,
    'yürütmeye dokunan değişiklik onaysız uygulanabilir hâle gelmiş');
});

test('⚠️⚠️ KADEME 2 CANLI DOĞRULAMASI "ETİKET YERİNDE" DEĞİL', () => {
  /* Etiketin yerinde olması sayfanın çalıştığını göstermez; `defer` eklenmiş
     bir betik yerindedir ama sayfa hata veriyor olabilir. */
  assert.equal(POLITIKA[KADEME.YURUTME].canliDogrulama, 'SAYFA_CALISIYOR');
  assert.notEqual(POLITIKA[KADEME.YURUTME].canliDogrulama, 'ETIKET_YERINDE');
});

test('⚠️⚠️ HER KADEME GERİ ALINABİLİR (kademe 0 dahil)', () => {
  for (const k of KADEMELER) {
    assert.equal(POLITIKA[k].geriAlinabilir, true, `kademe ${k} geri alınamaz olmuş`);
  }
});

test('⚠️⚠️ YALNIZ KADEME 0 TOPLU UYGULANABİLİR', () => {
  assert.equal(POLITIKA[KADEME.EKLEYEN].topluUygulanabilir, true);
  assert.equal(POLITIKA[KADEME.OGE].topluUygulanabilir, false,
    'kırılabilir değişiklik toplu uygulanıyor; bozulanı bulmak imkânsızlaşır');
  assert.equal(POLITIKA[KADEME.YURUTME].topluUygulanabilir, false);
});

test('⚠️ onay gerekliliği kademeyle birlikte artıyor (gerileme yok)', () => {
  const onay = KADEMELER.map((k) => POLITIKA[k].insanOnayi ? 1 : 0);
  for (let i = 1; i < onay.length; i += 1) {
    assert.ok(onay[i] >= onay[i - 1], `kademe ${i} kendinden düşüğünden gevşek`);
  }
});

test('⚠️⚠️ TÜR NESNELERİ DE DONMUŞ (sığ dondurma yetmiyor)', () => {
  /* `Object.freeze` SIĞ. Dış tablo donmuşken tek bir
     `TURLER.SCRIPT_DEFER.kademe = 0` ataması hem insan onayını kaldırıyor hem
     türü toplu uygulanabilir yapıyordu; ölçüldü ve nöbetçi görmüyordu. */
  assert.ok(Object.isFrozen(TURLER));
  for (const [ad, t] of Object.entries(TURLER)) {
    assert.ok(Object.isFrozen(t), `${ad}: tür nesnesi donmamış`);
  }
  assert.throws(() => { TURLER.SCRIPT_DEFER.kademe = KADEME.EKLEYEN; }, TypeError);
  assert.equal(turKademesi('SCRIPT_DEFER'), KADEME.YURUTME, 'kademe değiştirilebilmiş');
  assert.equal(turPolitikasi('SCRIPT_DEFER').insanOnayi, true);
});

test('⚠️⚠️ POLİTİKA ARAMASI DA PROTOTİPE KAPALI (üçüncü kapı)', () => {
  /* Tür ve kanal aramaları kapatılmıştı, bu açık kalmıştı:
     `POLITIKA['constructor']` dolu dönüyor, `.insanOnayi` `undefined`, yani
     onay kapısı AÇILIYORDU. Aynı sınıfın üç kapısı vardı. */
  for (const uydurma of ['constructor', 'toString', '__proto__', 'hasOwnProperty']) {
    assert.throws(() => turPolitikasi(uydurma), /Bilinmeyen|Geçersiz|politikası yok/,
      `${uydurma} politika olarak dönüyor`);
  }
});

test('⚠️⚠️ KADEMESİ SÖZLÜK DIŞI OLAN TÜR SESSİZ GEÇMİYOR', () => {
  /* Tabloda bulunmak yetmiyor: politikası olmayan bir değişiklik, onay
     kapısını "kapı yok" diye geçerdi. */
  const sahte = Object.freeze({ ...TURLER, BOZUK: Object.freeze({ kod: 'BOZUK', kademe: 99, ad: 'Bozuk tür' }) });
  /* Gerçek tabloyu bozamadığımız için aynı mantığı politika üzerinden ölçüyoruz. */
  assert.ok(!KADEMELER.includes(sahte.BOZUK.kademe));
  assert.ok(!Object.hasOwn(POLITIKA, 99), 'kademe 99 için politika var; senaryo geçersiz');
});

test('politika tablosu donmuş (çalışma anında gevşetilemez)', () => {
  assert.ok(Object.isFrozen(POLITIKA));
  for (const k of KADEMELER) assert.ok(Object.isFrozen(POLITIKA[k]), `kademe ${k} donmamış`);
  assert.throws(() => { POLITIKA[KADEME.YURUTME].insanOnayi = false; }, TypeError);
});

/* ───────────────── türler ───────────────── */

test('⚠️ her türün geçerli bir kademesi var', () => {
  const turler = Object.entries(TURLER);
  assert.ok(turler.length >= 12, 'tür listesi beklenenden kısa');
  for (const [ad, t] of turler) {
    assert.equal(t.kod, ad, `${ad}: kod alanı anahtarla uyuşmuyor`);
    assert.ok(KADEMELER.includes(t.kademe), `${ad}: geçersiz kademe`);
    assert.ok(t.ad && t.ad.length > 3, `${ad}: insan okur adı yok`);
  }
});

test('⚠️⚠️ BİLİNMEYEN TÜR SESSİZCE GEÇMİYOR', () => {
  /* Sessizce `undefined` dönmek, tanımsız kademeli bir değişikliğin
     onay kapısını atlaması demekti. */
  assert.throws(() => turKademesi('BOYLE_BIR_TUR_YOK'), /Bilinmeyen değişiklik türü/);
  assert.throws(() => turKademesi(undefined), /Bilinmeyen/);
  /* ⚠️⚠️ PROTOTİP AÇIĞI: bu satır gerçek bir hatayı yakaladı. `TURLER` düz bir
     sözlük olduğu için `TURLER['constructor']` dolu bir değer dönüyor ve eski
     kod `undefined` kademe ile sessizce geçiyordu. */
  assert.throws(() => turKademesi('constructor'), /Bilinmeyen/, 'prototip alanı tür sanılıyor');
  assert.throws(() => turKademesi('toString'), /Bilinmeyen/);
  assert.throws(() => turKademesi('__proto__'), /Bilinmeyen/);
  assert.throws(() => turKademesi({ kademe: 0 }), /Bilinmeyen/, 'nesne tür adı olarak kabul ediliyor');
});

test('⚠️⚠️ SAYFAYI BOZABİLEN TÜRLER KADEME 2\'DE', () => {
  /* Bu ikisi betik yürütmesini ve belge yapısını değiştiriyor. */
  assert.equal(turKademesi('SCRIPT_DEFER'), KADEME.YURUTME);
  assert.equal(turKademesi('OGE_TASIMA'), KADEME.YURUTME);
  assert.equal(turPolitikasi('SCRIPT_DEFER').insanOnayi, true);
  assert.equal(turPolitikasi('OGE_TASIMA').insanOnayi, true);
});

test('⚠️ yalnız ekleyen türler gerçekten hiçbir şeyi değiştirmiyor', () => {
  /* Kademe 0'ın tek gerekçesi bu; listeye "değiştiren" bir tür sızarsa
     onaysız ve TOPLU uygulanır. */
  for (const kod of ['IC_BAGLANTI', 'ALT_METIN', 'PRECONNECT', 'LCP_PRELOAD']) {
    assert.equal(turKademesi(kod), KADEME.EKLEYEN, `${kod} kademe 0'da değil`);
  }
  const kademeSifir = Object.values(TURLER).filter((t) => t.kademe === KADEME.EKLEYEN).map((t) => t.kod);
  assert.deepEqual(kademeSifir.sort(), ['ALT_METIN', 'IC_BAGLANTI', 'LCP_PRELOAD', 'PRECONNECT'],
    'kademe 0 listesine yeni tür eklenmiş; onaysız + toplu uygulanacak, bilerek mi?');
});

/* ───────────────── kanal gücü ───────────────── */

test('⚠️⚠️ MANUEL KANAL HİÇBİR YERE YAZAMIYOR', () => {
  for (const hedef of ['head', 'govde']) {
    const s = kanaldaUygulanabilir({ tur: 'ALT_METIN', hedef, kanal: 'MANUAL' });
    assert.equal(s.uygulanabilir, false, `MANUAL ${hedef} bölümüne yazabiliyor görünüyor`);
    assert.equal(s.bilinmiyor, false);
    assert.ok(s.sebep, 'sebep söylenmiyor; kullanıcı uygulandı sanır');
  }
});

test('⚠️⚠️ WORDPRESS GÖVDESİ: BİLGİ YOKSA CEVAP "EVET" DEĞİL', () => {
  /* Eklenti `apply_body` ayarını sunucuya bildirmiyor. Bilmemek "açık"
     saymaya dönerse, sunucu uyguladığını sandığı değişikliği hiç
     uygulamamış olur. */
  const s = kanaldaUygulanabilir({ tur: 'GORSEL_LAZY', hedef: 'govde', kanal: 'WORDPRESS' });
  assert.equal(s.uygulanabilir, false);
  assert.equal(s.bilinmiyor, true, 'bilinmezlik ayrı bir durum olarak bildirilmiyor');
  assert.match(s.sebep, /apply_body/);
});

test('⚠️ WORDPRESS gövdesi: açıkça açık/kapalı bilgisi verilince kesin cevap', () => {
  const acik = kanaldaUygulanabilir({ tur: 'GORSEL_LAZY', hedef: 'govde', kanal: 'WORDPRESS', govdeAcik: true });
  assert.deepEqual(acik, { uygulanabilir: true, bilinmiyor: false, sebep: null });

  const kapali = kanaldaUygulanabilir({ tur: 'GORSEL_LAZY', hedef: 'govde', kanal: 'WORDPRESS', govdeAcik: false });
  assert.equal(kapali.uygulanabilir, false);
  assert.equal(kapali.bilinmiyor, false, 'kapalı olduğunu biliyoruz; bilinmiyor demek yanlış');
});

test('⚠️ WORDPRESS head yazımı ayara bağlı değil', () => {
  /* `wp_head` kurulumdan beri var; onu koşullu göstermek gereksiz bir kapı olurdu. */
  const s = kanaldaUygulanabilir({ tur: 'PRECONNECT', hedef: 'head', kanal: 'WORDPRESS' });
  assert.equal(s.uygulanabilir, true);
  assert.equal(s.bilinmiyor, false);
});

test('⚠️ bilinmeyen kanal ve hedef sessizce geçmiyor', () => {
  const k = kanaldaUygulanabilir({ tur: 'ALT_METIN', hedef: 'head', kanal: 'FTP' });
  assert.equal(k.uygulanabilir, false);
  assert.match(k.sebep, /Bilinmeyen kanal/);

  /* ⚠️ Kanal aramasında da aynı prototip açığı vardı. */
  for (const uydurma of ['constructor', 'toString', '__proto__']) {
    const p = kanaldaUygulanabilir({ tur: 'ALT_METIN', hedef: 'head', kanal: uydurma });
    assert.equal(p.uygulanabilir, false, `${uydurma} kanal sanılıyor`);
    assert.match(p.sebep, /Bilinmeyen kanal/);
  }

  const h = kanaldaUygulanabilir({ tur: 'ALT_METIN', hedef: 'ayak', kanal: 'EDGE' });
  assert.equal(h.uygulanabilir, false);
  assert.match(h.sebep, /Bilinmeyen hedef/);
});

test('⚠️ kanal sorgusu geçersiz türü de yakalıyor', () => {
  assert.throws(() => kanaldaUygulanabilir({ tur: 'UYDURMA', hedef: 'head', kanal: 'EDGE' }), /Bilinmeyen/);
});

/* ───────────────── sözleşme ile gerçek ───────────────── */

test('⚠️⚠️ "EKLENTİ GÖVDEYE YAZABİLİYOR" İDDİASI GERÇEKTEN DOĞRU', () => {
  /* Bu, sözleşmenin bir daha sessizce eskimesini engelleyen nöbetçi. */
  const yazici = readFileSync(path.join(KOK, 'wp-plugin/geo-saas-injector/includes/govde-yazici.php'), 'utf8');
  assert.ok(KANAL_GUCU.WORDPRESS.govdeKosullu, 'sözleşme gövdeyi koşullu saymıyor');
  assert.match(yazici, /ob_start\(/, 'sözleşme gövde yazımı var diyor ama eklentide tamponlama yok');
  assert.match(yazici, /add_action\('template_redirect'/, 'tamponlama hiçbir kancaya bağlı değil');
});

test('⚠️⚠️ NOTTAKİ SÜRÜM EKLENTİNİN GERÇEK SÜRÜMÜNDEN BÜYÜK OLAMAZ', () => {
  /* "1.15.0+" diyorsak eklenti en az 1.15.0 olmalı; yoksa sözleşme,
     müşteride bulunmayan bir yeteneği varsayar. */
  const ana = readFileSync(path.join(KOK, 'wp-plugin/geo-saas-injector/geo-saas-injector.php'), 'utf8');
  const gercek = ana.match(/define\('GEO_SAAS_VERSION',\s*'([\d.]+)'\)/);
  assert.ok(gercek, 'eklenti sürümü okunamadı');

  const iddia = KANAL_GUCU.WORDPRESS.not.match(/(\d+\.\d+\.\d+)\+/);
  assert.ok(iddia, 'sözleşme hangi sürümden itibaren geçerli olduğunu söylemiyor');

  const say = (s) => s.split('.').map(Number);
  const [ai, bi, ci] = say(iddia[1]);
  const [ag, bg, cg] = say(gercek[1]);
  assert.ok(ag * 1e6 + bg * 1e3 + cg >= ai * 1e6 + bi * 1e3 + ci,
    `sözleşme ${iddia[1]}+ diyor ama eklenti ${gercek[1]}`);
});

test('⚠️⚠️ VARSAYILAN KAPALI İDDİASI EKLENTİDE DE KAPALI', () => {
  const ana = readFileSync(path.join(KOK, 'wp-plugin/geo-saas-injector/geo-saas-injector.php'), 'utf8');
  assert.equal(KANAL_GUCU.WORDPRESS.govde, false, 'sözleşme varsayılanı açık gösteriyor');
  assert.match(ana, /'apply_body'\s*=>\s*'0'/, 'eklentide varsayılan açık');
});

test('⚠️ EDGE kanalı gövdeye yazabildiğini iddia ediyorsa HTMLRewriter gerçekten var', () => {
  const worker = readFileSync(path.join(KOK, 'workers/geo-inject-worker.js'), 'utf8');
  assert.equal(KANAL_GUCU.EDGE.govde, true);
  assert.match(worker, /HTMLRewriter/, 'EDGE gövde iddiası worker tarafından karşılanmıyor');
});
