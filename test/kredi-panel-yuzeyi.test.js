/* ═══════════ KREDİNİN PANELDEKİ YÜZEYİ ═══════════
 *
 * ⚠️⚠️ İKİ ÖLÇÜLMÜŞ KUSUR BURADA KAPANIYOR:
 *   1. Kullanım kartı `limit` değerini HAM basıyordu. Kredi sistemine geçişte
 *      sunucu kapısı kredide olan kovalar için `Number.MAX_SAFE_INTEGER`
 *      göndermeye başladı, yani ekranda "12 / 9007199254740991 tarama"
 *      çıkacaktı. Sözleşmedeki `kapiKredide` tam bunun için var.
 *   2. İşi durduran sayı (kredi) panelde HİÇBİR YERDE yoktu. Müşteri kotasının
 *      bittiğini ancak bir işlem 402 verince görecekti; bu depoda aynı sınıf
 *      08-14'te bir kez kapatıldı ("kullanıcı kotasının bittiğini 'Yeni Tarama'
 *      402 verene kadar göremiyordu").
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { panelKaynagi } from './helpers/panelKaynak.js';
import { krediFiyati } from '../config/krediler.js';

const APP_JS = panelKaynagi();
const yorumsuz = (kod) => kod.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/^\s*\/\/.*$/gm, ' ');

test('⚠️⚠️ kapısı kredide olan kovada LİMİT BASILMIYOR (MAX_SAFE_INTEGER sızmasın)', () => {
  const kod = yorumsuz(APP_JS);
  assert.match(kod, /kapiKredide === true/,
    'kullanım kartı `kapiKredide` sözleşmesini okumuyor: ekranda 9007199254740991 çıkar');
  const i = kod.indexOf('const satir = function(baslik, k, birim)');
  assert.notEqual(i, -1, 'kullanım satırı çizici bulunamadı');
  const govde = kod.slice(i, i + 1600);
  const kapiDali = govde.indexOf('kapiKredide === true');
  const oranHesabi = govde.indexOf('Math.min(100');
  assert.ok(kapiDali !== -1 && kapiDali < oranHesabi,
    'kredi dalı oran hesabından SONRA: çubuk yine çiziliyor ve ya hep boş ya hep dolu görünür');
});

test('⚠️ kredi kartı panelde VAR ve bakiyeyi yazıyor', () => {
  /* ⚠️⚠️ İDDİA 10-04'TE DÜZELTİLDİ, KOLLADIĞI ŞEY DEĞİŞMEDİ. Eskiden
     "kredi kaldı" DİZESİNİ arıyordu; kart tasarım referansının vurgu kartına
     geçince (büyük rakam + üstünde "Kullanılabilir" etiketi) o cümle kalktı
     ve nöbetçi, SAYI hâlâ ekranda olmasına rağmen kırdı. Yani iddia yüzeyin
     metnine bağlıydı, işin kendisine değil.
     Kollanan şey: işi durduran sayının GERÇEK VERİDEN basılıyor olması. */
  const kod = yorumsuz(APP_JS);
  assert.match(kod, /id="billKredi"/, 'kredi kartı markup\'ta yok');
  assert.match(kod, /status\.usage\.kredi/, 'kart sunucudan gelen kredi alanını okumuyor');
  assert.match(kod, /const bakiye = Number\(kredi\.bakiye\)/, 'bakiye sunucudan okunmuyor');
  /* Sayı ekrana YAZILIYOR mu: değişkeni okuyup basmamak sessiz bir kayıp olurdu. */
  assert.match(kod, /kv-tutar[^>]*>'\s*\+ bakiye/, 'bakiye ekrana basılmıyor: işi durduran sayı görünmüyor');
  /* Rakam markup'a elle yazılmamalı; bu depoda prototip rakamı iki kez canlıya çıktı. */
  assert.ok(!/class="kv-tutar[^"]*"[^>]*>\d/.test(kod), 'vurgu kartına sabit bir rakam yazılmış');
});

test('⚠️⚠️ PANELDEKİ ÖLÇÜM FİYATI KATALOGLA AYNI', () => {
  /* Panel sayıyı elle taşıyor (ayrı bir uç açmamak için); ayrışırsa müşteriye
     yanlış bir "kaç ölçüme yeter" cümlesi kurulur. */
  const kod = yorumsuz(APP_JS);
  const m = kod.match(/const OLCUM_KREDISI = (\d+);/);
  assert.ok(m, 'panelde ölçüm kredisi sabiti yok');
  assert.equal(
    Number(m[1]), krediFiyati('MANUAL_SCAN'),
    `panel ${m[1]} kredi diyor, katalog ${krediFiyati('MANUAL_SCAN')} (config/krediler.js ile birlikte güncellenmeli)`,
  );
});

test('⚠️ kredi yetmediğinde cümle AÇIKÇA söylüyor (sessiz durma yok)', () => {
  const kod = yorumsuz(APP_JS);
  assert.match(kod, /yetmiyor/, 'kredi yetersizliği panelde söylenmiyor');
});

test('⚠️ yenileme tarihi YOKSA sebebi yazılıyor (ücretsiz kademe)', () => {
  const kod = yorumsuz(APP_JS);
  assert.match(kod, /ay başında yenilenmiyor/,
    'tarih yokluğu sessiz: müşteri ay başında kredi bekler');
});

test('⚠️ hareket dökümü var ("kredim nereye gitti" cevapsız kalmasın)', () => {
  const kod = yorumsuz(APP_JS);
  assert.match(kod, /kredi\.hareketler/, 'hareket dökümü basılmıyor');
});

test('⚠️⚠️ EK KREDİ SATIN ALMA YOLU PANELDE VAR', () => {
  /* Katalog ve uç hazırken yüzey olmazsa kredi satışı ölü kod olur: müşteri
     kredisi bitince yalnız "paket yükselt" görür, oysa ürün kararı tam tersi
     (kredisi biten müşteri paket değiştirmeden devam edebilmeli). */
  const kod = yorumsuz(APP_JS);
  assert.match(kod, /id="billKrediPaketleri"/, 'kredi paketi kabı markup\'ta yok');
  assert.match(kod, /status\.krediPaketleri/, 'paket listesi sunucudan okunmuyor');
  assert.match(kod, /data-kredi-paket/, 'satın alma düğmesi basılmıyor');
  assert.match(kod, /startCheckout\(b\.getAttribute\('data-kredi-paket'\)/,
    'düğme checkout\'a bağlı değil: tıklayan hiçbir şey olmadığını görür');
});

test('⚠️ kredi paketi düğmesi FİYATI katalogdan basıyor (markup\'ta rakam yok)', () => {
  const kod = yorumsuz(APP_JS);
  const i = kod.indexOf('function billKrediPaketleriniDoldur');
  assert.notEqual(i, -1);
  const govde = kod.slice(i, i + 1800);
  assert.match(govde, /p\.priceTRY/, 'fiyat katalogtan okunmuyor');
  assert.ok(!/2500|6000|18000/.test(govde), 'panele fiyat sabitlenmiş: tek kaynak config/plans.js');
});

test('⚠️ rezerve cümlesi KREDİ diyor (eski "hak" dili kalmadı)', () => {
  const kod = yorumsuz(APP_JS);
  assert.match(kod, /iş düşerse kredi geri verilir/,
    'rezerve açıklaması hâlâ kota dilinde: iki yüzey iki ayrı şey anlatır');
});
