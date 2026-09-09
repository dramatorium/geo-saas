"use client";

import { useEffect, useState } from "react";

/**
 * KARARLI EKRAN YÜKSEKLİĞİ.
 *
 * ⚠️⚠️ NEDEN VAR (2026-09-09, iPhone'da bildirildi: "hero arka planı kendi
 *    kendine oynuyor"). iOS Safari'de adres çubuğu kaydırırken küçülüp
 *    büyüyor ve bu HER SEFERİNDE bir `resize` olayı + değişmiş bir
 *    `window.innerHeight` üretiyor. Yükseklik tabanlı bir aralık o değere
 *    bağlıysa (hero fonunun kare sürüklemesi, hero sahnesinin ölçek/opaklık
 *    dönüşümü) parmak hiç kıpırdamadan payda değişiyor, oran kayıyor ve
 *    görüntü KENDİ KENDİNE oynuyor.
 *
 * ⚠️ ÇÖZÜM: yükseklik YALNIZ genişlik değiştiğinde tazeleniyor. Adres çubuğu
 *    yalnız yüksekliği değiştiriyor, ekran döndürme ise ikisini birden; yani
 *    gerçek düzen değişiklikleri yakalanıyor, çubuğun nefes alması yoksayılıyor.
 *
 * ⚠️ BİLİNÇLİ BEDEL: masaüstünde pencereyi yalnız DİKEY sürükleyen kullanıcıda
 *    aralık eski değerde kalıyor. Karşılığında mobilde sürekli titreme gidiyor;
 *    dikey-yalnız pencere sürüklemesi nadir ve zararı bir sonraki yeniden
 *    boyutlandırmada kendiliğinden kapanıyor.
 *
 * ⚠️ `svh` ile ÇÖZÜLMEDİ: CSS tarafı zaten `svh` kullanıyor ama bu iki bileşen
 *    aralığı JS'te kuruyor ve `svh`yi okumak için ölçüm elemanı basmak
 *    gerekirdi; ikinci bir DOM düzeneği kurmadan aynı kararlılık bu kancayla
 *    sağlanıyor.
 *
 * @returns ilk render'da 0 (çağıran kendi yedeğini kullansın), sonrasında px.
 */
export function useSabitEkranY(): number {
  const [y, setY] = useState(0);

  useEffect(() => {
    let genislik = window.innerWidth;
    setY(window.innerHeight);

    const olc = () => {
      /* Yükseklik-yalnız değişim = adres çubuğu. Yoksay. */
      if (window.innerWidth === genislik) return;
      genislik = window.innerWidth;
      setY(window.innerHeight);
    };
    window.addEventListener("resize", olc);
    return () => window.removeEventListener("resize", olc);
  }, []);

  return y;
}
