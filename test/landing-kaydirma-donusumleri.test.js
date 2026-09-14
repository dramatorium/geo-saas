/**
 * KAYDIRMAYA BAĞLI `useTransform`LAR İKİ UCUNDAN DA TUTULUYOR MU.
 *
 * ⚠️⚠️ NEDEN VAR (09-01, kullanıcı ekran görüntüsüyle bildirdi). "Kimlerle
 *    çalışıyoruz" bölümünde giriş başlığı ile içerik katmanı ÜST ÜSTE
 *    biniyordu: "01 / 03" sayacı ve aşama metni başlığın arkasından okunuyordu.
 *    ÖLÇÜLDÜ (1440px, gerçek sayfa): `ham=0`da içerik opaklığı 0,89 · %5'te
 *    0,63 · %10'da 0,38 · %15'te 0,12, yani AZALARAK geliyordu, oysa satır
 *    `[0.19, 0.27, 1] -> [0, 1, 1]` diyordu.
 *
 * ⚠️⚠️ SEBEP DOSYADA ZATEN YAZILIYDI, EKSİK UYGULANMIŞTI. Motion, doğrudan
 *    `scrollYProgress`e bağlı dönüşümü tarayıcının NATIVE ViewTimeline
 *    animasyonuna devrediyor ve KARE NOKTASI OLMAYAN yerleri elemanın TABAN
 *    stilinden uyduruyor. `clamp: true` yalnız JS yolunda geçerli, native
 *    yolda etkisiz. `Buyume.tsx` bunu bitiş ucu için not etmiş ve üç nokta
 *    yazmış; BAŞLANGIÇ ucuna nokta koymayı atlamıştı.
 *
 * ⚠️ AYNI SINIF BU DEPODA DÖRT KEZ ÇIKTI: `Statement.tsx`, `Buyume.tsx`in
 *    `zemin` satırı, `icerikOpak` (iki kez: bitiş sonra başlangıç). Bu dosya
 *    kuralı makine tarafından kollanabilir hâle getiriyor.
 *
 * ⚠️ KAPSAM DAR VE BİLİNÇLİ: yalnız DOĞRUDAN kaydırma ilerlemesine bağlı
 *    `useTransform` çağrıları. Spring'den geçenler (`useScrubSpring`) native
 *    yola devredilmiyor, onlarda bu tuzak yok.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const KOK = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const BOLUM = path.join(KOK, 'landing/src/components/sections');

/** Yorumları atar: iddialar yalnız GERÇEK kod üzerinde kurulsun. */
function kaynak(metin) {
  return metin.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\{\/\*[\s\S]*?\*\/\}/g, '');
}

const DOSYALAR = readdirSync(BOLUM).filter((f) => f.endsWith('.tsx'));

test('⚠️⚠️ kaydırmaya bağlı her `useTransform` SIFIRDAN başlıyor', () => {
  const kacaklar = [];
  let taranan = 0;
  let ilerlemeliDosya = 0;

  for (const ad of DOSYALAR) {
    const kod = kaynak(readFileSync(path.join(BOLUM, ad), 'utf8'));
    /* Kaydırma ilerlemesini taşıyan değişkenler: `useScroll`un döndürdüğü
       `scrollYProgress` ve ona verilen yerel adlar. */
    const ilerlemeler = new Set(['scrollYProgress']);
    for (const m of kod.matchAll(/scrollYProgress:\s*(\w+)/g)) ilerlemeler.add(m[1]);
    if (!kod.includes('scrollYProgress:')) continue;
    if (ilerlemeler.size > 1) ilerlemeliDosya += 1;

    /* ⚠️⚠️ ÖLÇÜT "İLK KARE > 0" DEĞİL, "BAŞTA GÖRÜNMEZ OLMASI GEREKEN".
       İlk yazımda her `ilk > 0` işaretlendi ve `Sonuc.tsx`in çıkış opaklığını
       (`[0.3, 0.7] -> [1, 0]`; o dönüşüm 2026-09-13'te tur kaydırmadan çıkınca
       kalktı, ders geçerli) haksız yere kırmızı verdi. TARAYICIDA ÖLÇÜLDÜ:
       o satır yedi kaydırma noktasında da 1,00 çiziyor, yani orada kusur YOK.
       Fark yönde: kusur, elemanın başta GÖRÜNMEZ olması gerekirken tarayıcının
       araya bir değer uydurmasıydı (Buyume: ham=0'da 0,89 çizildi). Çıktısı
       1'den başlayan bir sönme dönüşümünde uydurulacak değer zaten 1 ve
       görünen sonuç doğru.
       ⚠️ Bu yüzden yalnız İLK ÇIKTISI 0 olan aralıklar kolleniyor. */
    for (const m of kod.matchAll(/useTransform\(\s*(\w+)\s*,\s*\[([^\]]*)\]\s*,\s*\[([^\]]*)\]/g)) {
      const [tam, degisken, noktalar, ciktilar] = m;
      if (!ilerlemeler.has(degisken)) continue;
      taranan += 1;
      const ilk = parseFloat(noktalar.split(',')[0]);
      const ilkCikti = parseFloat(ciktilar.split(',')[0]);
      if (Number.isNaN(ilk) || Number.isNaN(ilkCikti)) continue;
      if (ilk > 0 && ilkCikti === 0) {
        const satir = kod.slice(0, m.index).split('\n').length;
        kacaklar.push(`${ad}:${satir}  ilk kare ${ilk}, ilk çıktı 0: ${tam.slice(0, 72)}`);
      }
    }
  }

  /* ⚠️⚠️ SESSİZ YEŞİL KORUMASI, VE SAYI ÖLÇÜLDÜ. Desen bozulursa hiç eşleşme
     olmaz, hiç kaçak bulunmaz ve test sessizce yeşil kalır.
     ⚠️⚠️ EŞİK 3 (2026-09-13'te 4'ten indi). `Sonuc.tsx`in panel turu o gün
        kaydırmadan çıktı (kullanıcı: "aşağı kaydırınca değişmesin biz
        değiştirelim"); tur artık düğmelerle ilerliyor ve dosyada
        `scrollYProgress` kalmadı. Taranan dördüncü dönüşüm onun çıkış
        opaklığıydı. SAYILDI (2026-09-13): kalan üçünün üçü de `Buyume.tsx`te;
        Capabilities, Odak ve Statement `scrollYProgress` yıkıyor ama
        dönüşümleri bu desene girmiyor.
        ⚠️ Eşiği bir daha düşürmeden önce SAY: düşüş gerçekten bir dönüşümün
           kalkmasından mı geliyor, desenin körleşmesinden mi.
     ⚠️ İLK EŞİK 8 İDİ ve haksız kırmızı verdi. Ölçüldü, sekiz bölüm
        dosyasında 38 `useTransform` vardı ama yalnız 4'ü bu tuzağa açıktı.
        Kapsam dışı kalan ikisi ve SEBEPLERİ:
          · girdisi `useScrubSpring`ten gelen bir spring olanlar (`p`):
            SPRING NATIVE YOLA DEVREDİLMİYOR, tuzak yok
          · ikinci argümanı DİZİ değil FONKSİYON olanlar
            (`useTransform(ham, (v) => …)`): kare noktası yok, native yola
            devredilmiyor
        Kapsamın dar olması kusur değil, doğru olması. */
  assert.ok(taranan >= 3, `beklenenden az kaydırma dönüşümü tarandı (${taranan}); desen bozulmuş olabilir`);

  /* ⚠️ İkinci koruma: `scrollYProgress` YIKAN her dosyada bir ilerleme
     değişkeni bulunabilmeli. Adlandırma değişirse (yıkım yerine `.` erişimi)
     yukarıdaki sayı düşmeden desen körleşebilir.
     ⚠️ ÖLÇÜT `useScroll(` DEĞİL `scrollYProgress`: ilk yazımda `useScroll(`
        sayıldı ve haksız kırmızı verdi. Ölçüldü, sekiz dosyanın üçü
        (`HeroFon`, `HeroSahne`, `Nav`) `useScroll()`tan `scrollY` alıyor,
        yani 0-1 ORANI değil PİKSEL. Bu kuralın konusu oran tabanlı
        dönüşümler; piksel tabanlıların kare noktaları piksel cinsinden ve
        "sıfırdan başla" ölçütü onlara uygulanmaz. */
  const oranliDosya = DOSYALAR.filter((ad) =>
    kaynak(readFileSync(path.join(BOLUM, ad), 'utf8')).includes('scrollYProgress:')).length;
  assert.ok(
    ilerlemeliDosya >= oranliDosya,
    `${oranliDosya} dosya \`scrollYProgress\` yıkıyor ama yalnız ${ilerlemeliDosya}'inde ilerleme `
    + 'değişkeni bulunabildi; desen körleşmiş olabilir',
  );

  assert.deepEqual(
    kacaklar,
    [],
    'Kaydırmaya bağlı dönüşüm(ler) sıfırdan başlamıyor:\n  ' + kacaklar.join('\n  ') + '\n\n'
    + 'Motion bu dönüşümleri NATIVE ViewTimeline animasyonuna devrediyor ve kare noktası\n'
    + 'olmayan aralığı elemanın TABAN stilinden UYDURUYOR. `clamp: true` yalnız JS yolunda\n'
    + 'geçerli, native yolda etkisiz.\n'
    + 'ÖLÇÜLMÜŞ SONUÇ (Buyume.tsx, 09-01): içerik katmanı ham=0\'da 0,89 opaklıkta çizildi ve\n'
    + 'giriş başlığının üstüne bindi.\n'
    + 'Düzeltme: aralığın başına açık bir nokta ekle, örn. [0, 0.19, 0.27, 1] -> [0, 0, 1, 1].',
  );
});

test('⚠️⚠️ koyu zeminde duran giriş paragrafı OKUNUR renkte', () => {
  /* ⚠️⚠️ ÖLÇÜLDÜ: paragraf `#4a423b` yazılıydı (krem zemin için doğru bir ton,
     8,73:1) ama `girisOpak` katmanında duruyor ve o aralıkta zemin KOYU.
     #4a423b üzerinde #1b1b1e = 1,75:1, eşik 4,5. Cümle ekrandaydı ama
     okunmuyordu.
     ⚠️ Bu iddia rengi DEĞİL, sabit koyu rengin o katmanda OLMAMASINI kolluyor:
        krem zemine geçen içerik katmanında aynı ton doğru. */
  const kod = kaynak(readFileSync(path.join(BOLUM, 'Buyume.tsx'), 'utf8'));
  const bas = kod.indexOf('opacity: girisOpak');
  assert.notEqual(bas, -1, 'giriş katmanı bulunamadı');
  const son = kod.indexOf('opacity: icerikOpak');
  assert.notEqual(son, -1, 'içerik katmanı bulunamadı');
  const girisKatmani = kod.slice(bas, son);

  const koyuRenkler = [...girisKatmani.matchAll(/color:\s*"(#[0-9a-fA-F]{6})"/g)].map((m) => m[1]);
  const kacak = koyuRenkler.filter((h) => {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
    const gam = (c) => { const v = c / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
    const isik = 0.2126 * gam(r) + 0.7152 * gam(g) + 0.0722 * gam(b);
    /* KOYU zemin #1b1b1e ışıklılığı ~0.0106; karşıtlık 4,5 için metin en az
       ~0.20 ışıklılıkta olmalı. */
    return isik < 0.20;
  });
  assert.deepEqual(
    kacak,
    [],
    `Giriş katmanında KOYU zemine düşen koyu renk(ler): ${kacak.join(', ')}\n`
    + 'Bu katman `zemin` KOYU iken görünüyor (0-0,10); sabit koyu bir renk okunmaz.\n'
    + 'Metin rampası jetonlarını kullan (`text-t1` / `text-t2`), sabit hex değil.',
  );
});
