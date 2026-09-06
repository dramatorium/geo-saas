/**
 * KOMUTA MERKEZİ: yükleme başarısız olduğunda ekran ne diyor.
 *
 * ⚠️⚠️ ÖLÇÜLMÜŞ ARIZA (2026-09-06, canlı ekran görüntüsü). Özet ucu 409
 *    (`WORKSPACE_REQUIRED`) dönünce hata dalı yalnız DÖRT kartı yazıyordu;
 *    kalan beşi ("Harcama sınırı", "Otomasyon performansı", "Yetenekler",
 *    "Planlananlar", "Bağlantılar") SONSUZA KADAR "Yükleniyor…" kalıyordu.
 *    Dosyanın kendi kuralı "gelmeyen veriyi yokmuş gibi okutma" diyor; kural
 *    doğruydu, uygulaması eksikti.
 *
 * ⚠️ Nöbetçi listeyi ELLE saymıyor: markup'taki her `komuta*Govde` kabını
 *    bulup listeyle karşılaştırıyor. Yeni bir kart eklendiğinde bu test,
 *    hata dalına eklenmediyse kırmızıya döner.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const KOD = readFileSync(path.join(process.cwd(), 'panel/08b-komuta.js'), 'utf8');

/** Yorumları eleyip kaynağı döndür (nöbetçi kendi açıklamasına takılmasın). */
const KODSUZ = KOD.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

function listeyiOku() {
  const m = KODSUZ.match(/const KOMUTA_GOVDELERI = \[([\s\S]*?)\];/);
  assert.ok(m, 'KOMUTA_GOVDELERI listesi bulunamadı');
  return m[1].match(/'([^']+)'/g).map((x) => x.replace(/'/g, ''));
}

test('⚠️⚠️ "Yükleniyor…" yazan HER kart hata dalında da yazılıyor', () => {
  /* Markup'ta acilista "Yukleniyor" gosteren kaplar. */
  const yukleyenler = [...KOD.matchAll(/id="(komuta[A-Za-z]+Govde)"[^>]*>Yükleniyor/g)].map((m) => m[1]);
  assert.ok(yukleyenler.length >= 8, `beklenenden az kap bulundu: ${yukleyenler.length}`);

  const liste = listeyiOku();
  const eksik = yukleyenler.filter((id) => !liste.includes(id));
  assert.deepEqual(eksik, [],
    `bu kartlar yükleme hatasında "Yükleniyor…" olarak KALIR: ${eksik.join(', ')}`);
});

test('⚠️ elle tetiklenen onarım kartı listede DEĞİL (denenmemiş tarama başarısız gösterilemez)', () => {
  assert.ok(!listeyiOku().includes('komutaOnarimGovde'),
    'onarım kartı elle tetikleniyor; oraya hata yazmak yapılmamış bir işi başarısız gösterirdi');
});

test('⚠️⚠️ ÇALIŞMA ALANI YOKSA TEK BİLDİRİM, dokuz kart dolusu tekrar değil', () => {
  /* ⚠️⚠️ BU TEST BİR AŞIRI DÜZELTMENİN KARŞILIĞI. Hata dalı önce yalnız DÖRT
     karta yazıyordu ve kalan beş kart sonsuza kadar "Yükleniyor" kalıyordu;
     dokuza çıkarıldı ve bu sefer AYNI iki satırlık paragraf DOKUZ KEZ basıldı.
     Canlı ekranda ölçüldü. Kural doğruydu (gelmeyen veriyi yokmuş gibi
     okutma), uygulaması aşırıya kaçtı: ekranın tamamı için geçerli bir durum
     bir kez söylenir. */
  const govde = KODSUZ.slice(KODSUZ.indexOf('async function komutaYukle'), KODSUZ.indexOf('async function ozOnarimTara'));
  const dal = govde.slice(govde.indexOf('WORKSPACE_REQUIRED'), govde.indexOf('} else {'));
  assert.match(dal, /komutaTekBildirim\(/, 'durum hâlâ her karta ayrı ayrı yazılıyor');
  assert.ok(!/komutaHata\(/.test(dal), 'kartlara tek tek yazan yol geri gelmiş');
  assert.ok(!/bilgi:\s*true/.test(dal), 'eski toplu yazma seçeneği hâlâ kullanılıyor');
});

test('⚠️⚠️ tek bildirim KARTLARI GİZLİYOR ve durum düzelince GERİ AÇIYOR', () => {
  /* Geri açma olmadan, alan bağlandıktan sonra ekran boş kalırdı. */
  /* Sınır SONRAKİ fonksiyona göre alınıyor, ada göre DEĞİL: `komutaOnayKarti`
     dosyada `komutaBildirimiKaldir`dan ÖNCE tanımlı ve ada göre dilimlemek ters
     (boş) bir dilim veriyordu. Bu oturumda aynı hata birkaç kez yapıldı. */
  const govdeAl = (ad) => {
    const bas = KODSUZ.indexOf(`function ${ad}`);
    assert.ok(bas > 0, `${ad} bulunamadı`);
    const son = KODSUZ.indexOf('\nfunction ', bas + 10);
    return KODSUZ.slice(bas, son > 0 ? son : undefined);
  };
  const tek = govdeAl('komutaTekBildirim');
  assert.match(tek, /k\.hidden = true/, 'kartlar gizlenmiyor: paragraf yine tekrar eder');
  assert.match(tek, /\.screen\[data-screen="komuta"\]/, 'ekran seçicisi kapsamsız');
  const kaldir = govdeAl('komutaBildirimiKaldir');
  assert.match(kaldir, /k\.hidden = false/, 'kartlar geri açılmıyor');
  assert.match(kaldir, /kap\.remove\(\)/, 'bildirim kaldırılmıyor');
  const yukle = KODSUZ.slice(KODSUZ.indexOf('async function komutaYukle'));
  assert.match(yukle, /komutaBildirimiKaldir\(\);\s*\n\s*komutaCiz\(ozet\)/,
    'başarılı yükleme bildirimi kaldırmıyor: veri gelse de ekran boş kalır');
});

test('⚠️ çalışma alanı mesajı NE OLDUĞUNU açıklıyor, yalnız "yok" demiyor', () => {
  const govde = KODSUZ.slice(KODSUZ.indexOf('async function komutaYukle'), KODSUZ.indexOf('async function ozOnarimTara'));
  assert.match(govde, /onay kuyruğu/, 'ekranın ne işe yaradığı söylenmeli');
  assert.match(govde, /harcama sınırı/i);
  /* Açıklama TEK YERDE: kaynakta iki kez geçmesi, ekranda iki kez basılmasının
     ilk adımı olurdu. */
  const kac = (govde.match(/çalışma alanına \(ekip\) bağlı çalışır/g) || []).length;
  assert.equal(kac, 1, `açıklama kaynakta ${kac} kez geçiyor`);
});

test('gerçek hata (ağ/500) HÂLÂ kırmızı: iki durum karıştırılmıyor', () => {
  const govde = KODSUZ.slice(KODSUZ.indexOf('async function komutaYukle'), KODSUZ.indexOf('async function ozOnarimTara'));
  const baskaDal = govde.slice(govde.indexOf('} else {'));
  assert.match(baskaDal, /komutaHata\(/);
  assert.ok(!/bilgi:\s*true/.test(baskaDal),
    'gerçek yükleme hatası bilgi tonunda gösterilirse kullanıcı arızayı fark etmez');
});

/* ══════════════ onay kartında tahmini maliyet ══════════════ */

test('⚠️⚠️ onay kartı TAHMİNİ MALİYET yazmıyor (2026-09-06 kullanıcı kararı)', () => {
  /* Satır çoğu zaman "hesaplanamıyor (fiyat listesi girilmemiş)" yazıyordu:
     `LLM_FIYAT_TABLOSU` hâlâ girilmedi, yani karar ekranında karara katkısı
     olmayan bir uyarı duruyordu. Sayı çıktığı durumlarda da TAHMİNDİ; gerçek
     harcama koşum bitince ölçülüyor ve "Harcama" kartında zaten görünüyor. */
  const kart = KODSUZ.slice(KODSUZ.indexOf('function komutaOnayKarti'), KODSUZ.indexOf('function komutaCiz'));
  assert.ok(kart.length > 0, 'komutaOnayKarti bulunamadı');
  assert.ok(!/Tahmini maliyet/i.test(kart), 'tahmini maliyet satırı geri gelmiş');
  assert.ok(!/tahminiMaliyetMikroUsd/.test(kart), 'kart hâlâ tahmini maliyeti okuyor');
});

test('⚠️ kartın KARARA KATKISI OLAN satırları duruyor (aşırı silme yok)', () => {
  const kart = KODSUZ.slice(KODSUZ.indexOf('function komutaOnayKarti'), KODSUZ.indexOf('function komutaCiz'));
  assert.match(kart, /riskNotu/, 'risk notu kaldırılmamalı: onay kararının asıl girdisi');
  assert.match(kart, /gerekce/, 'gerekçe kaldırılmamalı');
  assert.match(kart, /sonKullanma/, 'geçerlilik bitişi kaldırılmamalı');
  assert.match(kart, /data-komuta-onayla/, 'onayla düğmesi durmalı');
  assert.match(kart, /data-komuta-reddet/, 'reddet düğmesi durmalı');
});

test('⚠️ sohbet ekranındaki onay listesi de yazmıyor (iki yüzey tutarlı)', () => {
  const sohbet = readFileSync(path.join(process.cwd(), 'panel/08g-sohbet.js'), 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
  assert.ok(!/Tahmini maliyet/i.test(sohbet),
    'aynı veriyi gösteren ikinci yüzeyde satır kalmış: tutarsızlık');
});

test('⚠️ sunucu ALANI göndermeye devam ediyor (bütçe mantığı ona bağlı)', () => {
  const ozet = readFileSync(path.join(process.cwd(), 'services/agents/komutaOzeti.js'), 'utf8');
  assert.match(ozet, /tahminiMaliyetMikroUsd/,
    'alan sunucudan da silinmiş: kaldırılan şey GÖSTERİM olmalıydı, veri değil');
});
