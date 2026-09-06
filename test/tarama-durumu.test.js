/**
 * TARAMA DURUMU + KALAN SÜRE nöbetçisi.
 *
 * ⚠️⚠️ BU DOSYANIN ASIL KONUSU "BİLMİYORUM" DİYEBİLMEK. Kullanıcı çubuk ve
 *    "kaç dakika kaldı" istedi; bir süre göstergesinin en kolay hatası, dayanağı
 *    yokken bir sayı uydurmaktır. Uydurulmuş bir dakika, kullanıcının bir daha
 *    hiçbir dakikaya inanmamasına yeter. Aşağıdaki testlerin çoğu bir SAYININ
 *    doğruluğunu değil, sayı YAZILMAMASI gerektiğini kilitliyor.
 *
 * ⚠️ Saf fonksiyonlar sınanıyor: `config/env.js` yükte donduğu için testler
 *    ortam kuramıyor ve bu depoda saf fonksiyon + enjeksiyon yerleşik çözüm.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  DURUM, GUVENILIR_KOSU_ESIGI,
  gecmisOrtancaSuresi, durumCoz, kalanSure, taramaDurumu,
} from '../services/citation/taramaDurumu.js';

const AN = new Date('2026-09-06T12:00:00Z');
const oncesi = (sn) => new Date(AN.getTime() - sn * 1000);

/* ══════════════ geçmiş süre ══════════════ */

test('geçmiş ortancası: ORTALAMA değil ORTANCA (tek uzun tarama tahmini şişirmesin)', () => {
  const kayitlar = [
    { startedAt: oncesi(1000), updatedAt: oncesi(700) },   // 300 sn
    { startedAt: oncesi(1000), updatedAt: oncesi(640) },   // 360 sn
    { startedAt: oncesi(3000), updatedAt: oncesi(416) },   // 2584 sn (aykırı)
  ];
  assert.equal(gecmisOrtancaSuresi(kayitlar), 360,
    'ortalama 1081 sn olurdu; tek sıkışma her kullanıcıya 18 dakika fazla gösterirdi');
});

test('⚠️ `startedAt` YOKSA o satır sayılmıyor (kuyruk beklemesi çalışma süresi değil)', () => {
  const kayitlar = [
    { startedAt: null, updatedAt: oncesi(100) },
    { startedAt: oncesi(500), updatedAt: oncesi(200) }, // 300
  ];
  assert.equal(gecmisOrtancaSuresi(kayitlar), 300);
});

test('geçmiş yoksa null (sıfır değil): "0 saniye sürer" diye bir iddia yok', () => {
  assert.equal(gecmisOrtancaSuresi([]), null);
  assert.equal(gecmisOrtancaSuresi(null), null);
  assert.equal(gecmisOrtancaSuresi([{ startedAt: null, updatedAt: null }]), null);
});

test('negatif ya da sıfır süre elenir (saat kayması bozuk veri üretebilir)', () => {
  assert.equal(gecmisOrtancaSuresi([{ startedAt: oncesi(100), updatedAt: oncesi(200) }]), null);
});

/* ══════════════ durum çözümü ══════════════ */

test('⚠️⚠️ COMPLETED + eksik kapsam = BİTTİ DEĞİL, EKSİK', () => {
  assert.equal(durumCoz({ status: 'COMPLETED' }, true), DURUM.BITTI);
  assert.equal(durumCoz({ status: 'COMPLETED' }, false), DURUM.EKSIK,
    'bir motor düştüyse "tamamlandı, skor güncellendi" yanlış cümle');
});

test('⚠️ kapsam BİLİNMİYORSA eksik İDDİA EDİLMİYOR', () => {
  assert.equal(durumCoz({ status: 'COMPLETED' }, null), DURUM.BITTI,
    'metrik yoksa ya da eski biçimdeyse suçlama yapılamaz');
});

test('durum eşlemesi tam', () => {
  assert.equal(durumCoz({ status: 'PENDING' }), DURUM.SIRADA);
  assert.equal(durumCoz({ status: 'ACTIVE' }), DURUM.OLCULUYOR);
  assert.equal(durumCoz({ status: 'FAILED' }), DURUM.BASARISIZ);
  assert.equal(durumCoz({ status: 'PAUSED' }), DURUM.BASARISIZ);
  assert.equal(durumCoz({ status: 'SKIPPED' }), DURUM.ATLANDI,
    'ATLANDI hata DEĞİL: plan/kota kararı kırmızı gösterilemez');
  assert.equal(durumCoz(null), DURUM.YOK);
});

/* ══════════════ kalan süre ══════════════ */

test('⚠️⚠️ TEK KOŞUDAN HIZ ÇIKARILMIYOR (eşiğin altında geçmişe düşer)', () => {
  const az = kalanSure({ tamamlanan: 1, toplam: 20, gecenSaniye: 60, gecmisOrtanca: 400 });
  assert.equal(az.kaynak, 'GECMIS',
    '1 koşudan çıkarılan hız 20 ile çarpılır; sağlayıcı o an yavaşsa tahmin dakikalarca şişer');
  assert.equal(az.kalanSaniye, 340);
});

test('eşiğe ulaşınca ÖLÇÜLEN hız kullanılıyor', () => {
  const r = kalanSure({ tamamlanan: GUVENILIR_KOSU_ESIGI, toplam: 20, gecenSaniye: 60, gecmisOrtanca: 9999 });
  assert.equal(r.kaynak, 'OLCUM', 'artık bu taramanın kendi hızı var, geçmişe gerek yok');
  assert.equal(r.kalanSaniye, 340); // 20sn/koşu × 17 koşu
});

test('⚠️⚠️ DAYANAK YOKSA null: geçmiş de yok, yeterli koşu da yok', () => {
  const r = kalanSure({ tamamlanan: 1, toplam: 20, gecenSaniye: 30, gecmisOrtanca: null });
  assert.equal(r.kalanSaniye, null, 'ilk taramada dakika UYDURULAMAZ');
  assert.equal(r.kaynak, null);
});

test('⚠️ geçmiş tahmini AŞILDIYSA null, "0 dakika" değil', () => {
  const r = kalanSure({ tamamlanan: 1, toplam: 20, gecenSaniye: 900, gecmisOrtanca: 400 });
  assert.equal(r.kalanSaniye, null,
    '"0 dakika kaldı" deyip sürmeye devam etmek hiç söylememekten kötü');
});

test('bütün koşular bittiyse ölçüm yolu kapanıyor (0 ile bölme / anlamsız tahmin yok)', () => {
  const r = kalanSure({ tamamlanan: 20, toplam: 20, gecenSaniye: 400, gecmisOrtanca: null });
  assert.equal(r.kalanSaniye, null);
});

/* ══════════════ bütün durum nesnesi ══════════════ */

test('⚠️⚠️ SIRADAKİ İŞTE YÜZDE YOK: `0` "başladı ve hiçbir şey yapmadı" demektir', () => {
  const d = taramaDurumu({
    tracker: { status: 'PENDING', createdAt: oncesi(30), startedAt: null },
    gecmisOrtanca: 400, simdi: AN,
  });
  assert.equal(d.durum, DURUM.SIRADA);
  assert.equal(d.yuzde, null, 'sıfır ile boş arasındaki fark bu üründe her yerde korunuyor');
  assert.equal(d.kalanSaniye, null, 'iş başlamadan KALAN süre söylenemez, henüz başlamadı');
  assert.equal(d.beklenenSure, 400, 'söylenebilecek dürüst şey: başlayınca ne kadar sürer');
});

test('⚠️⚠️ SIRA UZUNLUĞU HİÇBİR ZAMAN DIŞARI ÇIKMIYOR (yanlış + sızıntı)', () => {
  /* Kuyruk öncelikli (`taramaOnceligi`), FIFO değil: elle başlatılan tarama
     haftalık partinin önüne geçiyor, yani "önünde N iş var" gerçek dışı olurdu.
     Ayrıca platform genelindeki bekleyen sayısı zamanla müşteri sayısı
     tahminine dönüşür ve bu depo o bilgiyi rakip istihbaratı sayıyor. */
  const d = taramaDurumu({
    tracker: { status: 'PENDING', createdAt: oncesi(30), startedAt: null },
    gecmisOrtanca: 400, simdi: AN,
  });
  assert.equal(d.siradakiIs, undefined, 'sıra uzunluğu alanı hiç var olmamalı');
  assert.ok(!('siradakiIs' in d));
});

test('⚠️ geçmişi olmayan İLK taramada beklenen süre de null (uydurma yok)', () => {
  const d = taramaDurumu({
    tracker: { status: 'PENDING', createdAt: oncesi(30), startedAt: null },
    gecmisOrtanca: null, simdi: AN,
  });
  assert.equal(d.beklenenSure, null);
});

test('ölçülürken yüzde + kalan süre birlikte geliyor', () => {
  const d = taramaDurumu({
    tracker: { status: 'ACTIVE', startedAt: oncesi(120) },
    isIlerlemesi: { tamamlanan: 6, toplam: 20 },
    gecmisOrtanca: 400, simdi: AN,
  });
  assert.equal(d.durum, DURUM.OLCULUYOR);
  assert.equal(d.yuzde, 30);
  assert.equal(d.gecenSaniye, 120);
  assert.equal(d.kaynak, 'OLCUM');
  assert.equal(d.kalanSaniye, 280); // 20sn/koşu × 14
});

test('⚠️ ilerleme OKUNAMADIYSA durum yine dönüyor, yalnız yüzde boş', () => {
  const d = taramaDurumu({
    tracker: { status: 'ACTIVE', startedAt: oncesi(120) },
    isIlerlemesi: null, gecmisOrtanca: 400, simdi: AN,
  });
  assert.equal(d.durum, DURUM.OLCULUYOR, 'Redis arızası taramanın durumunu gizlememeli');
  assert.equal(d.yuzde, null);
  assert.equal(d.kalanSaniye, 280, 'yüzde olmasa da geçmişten süre söylenebilir');
  assert.equal(d.kaynak, 'GECMIS');
});

test('⚠️⚠️ EKSİK KAPSAMLA BİTEN TARAMA "BİTTİ" GÖRÜNMÜYOR', () => {
  const d = taramaDurumu({
    tracker: { status: 'COMPLETED', startedAt: oncesi(400) },
    kapsamTam: false, simdi: AN,
  });
  assert.equal(d.durum, DURUM.EKSIK);
  assert.equal(d.kalanSaniye, null, 'biten işte kalan süre yok');
  assert.equal(d.yuzde, null, 'biten işte yüzde bilgi taşımıyor, sonucun kendisi taşıyor');
});

test('atlanan işin gerekçesi dışarı çıkıyor (kullanıcı sebebini görmeli)', () => {
  const d = taramaDurumu({
    tracker: {
      status: 'SKIPPED', startedAt: oncesi(5),
      skipCode: 'PLAN', skipReason: 'Paketiniz AI ölçümü içermiyor.',
    },
    simdi: AN,
  });
  assert.equal(d.durum, DURUM.ATLANDI);
  assert.equal(d.skipCode, 'PLAN');
  assert.match(d.skipReason, /AI ölçümü/);
});

test('izleyici yoksa YOK (uydurma durum üretilmiyor)', () => {
  assert.equal(taramaDurumu({ tracker: null }).durum, DURUM.YOK);
  assert.equal(taramaDurumu({}).durum, DURUM.YOK);
});

test('⚠️ geçen süre `startedAt`ten sayılıyor, `createdAt`ten değil', () => {
  const d = taramaDurumu({
    tracker: { status: 'ACTIVE', createdAt: oncesi(3000), startedAt: oncesi(90) },
    isIlerlemesi: { tamamlanan: 5, toplam: 20 }, simdi: AN,
  });
  assert.equal(d.gecenSaniye, 90,
    'kuyrukta beklenen 48 dakika hıza katılsaydı tahmin sistematik olarak şişerdi');
  assert.equal(d.kalanSaniye, 270); // 18sn/koşu × 15
});

test('yüzde 100ü aşamıyor (frenli şeritte payda koşulardan büyük kalabilir)', () => {
  const d = taramaDurumu({
    tracker: { status: 'ACTIVE', startedAt: oncesi(10) },
    isIlerlemesi: { tamamlanan: 25, toplam: 20 }, simdi: AN,
  });
  assert.equal(d.yuzde, 100);
});

test('⚠️⚠️ `startedAt` BOŞSA geçen süre 0, `createdAt`e DÜŞÜLMÜYOR', () => {
  /* Kolon nullable: bu alandan önce yazılmış kayıtlarda ve hiç başlamamış
     işlerde yok. `createdAt`e düşmek, kuyrukta beklenen süreyi çalışma süresi
     saymak demek; 48 dakika bekleyip yeni başlamış bir tarama anında
     "süre doldu" görünür ve tahmin çöpe giderdi.
     ⚠️ Bu dal bir mutasyon kaçırdığı için eklendi: kardeş test iki alanı da
        dolu veriyordu, yani geri düşüş yolu HİÇ koşulmuyordu. */
  const d = taramaDurumu({
    tracker: { status: 'ACTIVE', createdAt: oncesi(2880), startedAt: null },
    isIlerlemesi: { tamamlanan: 5, toplam: 20 },
    gecmisOrtanca: 400, simdi: AN,
  });
  assert.equal(d.gecenSaniye, 0, 'kuyruk beklemesi çalışma süresi sayılamaz');
  assert.equal(d.kalanSaniye, 400, 'dayanak geçmişin tamamı olmalı, tükenmiş bir sayaç değil');
  assert.equal(d.kaynak, 'GECMIS');
});
