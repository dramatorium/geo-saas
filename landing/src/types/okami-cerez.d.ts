/* ——— `window.okamiCerez` GLOBAL SÖZLEŞMESİ ———

   ⚠️⚠️ TEK KAYNAK, BİLEREK. Bu tanım 09-02'ye kadar
      `components/ui/CerezTercihiButonu.tsx` içinde `declare global` olarak
      duruyordu ve yalnız o dosyanın kullandığı iki alanı (`ac`, `durum`)
      tanıyordu. İkinci bir tüketici (iletişim formunun Meta olayı) çıkınca
      iki seçenek vardı: ya orada da bir `declare global` yazmak, ki TypeScript
      aynı özelliğin iki farklı tipini çakışma sayar, ya da tanımı buraya
      almak. İkincisi yapıldı.

   ⚠️ HEPSİ İSTEĞE BAĞLI (`?`) VE BU BİR TİP İNCELİĞİ DEĞİL, GERÇEK DURUM:
      `public/cerez.js` reklam engelleyicilerin kestiği bir yol değil (kendi
      alan adımızdan geliyor) ama `beforeInteractive` bile olsa React kodu
      ondan ÖNCE koşabiliyor ve dosya hiç yüklenmemiş olabiliyor. Çağıran taraf
      her zaman `?.` ile çağırmak zorunda; ölçüm hiçbir koşulda arayüzü
      bozmamalı.

   ⚠️ GERÇEK UYGULAMA `public/cerez.js` (ve birebir kopyası
      `landing/public/cerez.js`). Buradaki imza oradaki `window.okamiCerez`
      nesnesiyle elle senkron tutuluyor; derleyici o vanilla dosyayı görmüyor,
      yani ayrışma SESSİZ olur. Orada alan ekleyip burayı unutma. */

interface OkamiCerezKarari {
  /** Rıza damgası sürümü (`public/cerez.js` -> `SURUM`). */
  v: number;
  /** Reklam, pazarlama ve ölçüm kategorisi kabul edildi mi. */
  reklam: boolean;
  /** Kararın ISO zaman damgası. */
  t: string;
}

interface OkamiCerez {
  /** Çerez ayarları penceresini açar. */
  ac: () => void;
  /** Kayıtlı rıza kararı; hiç karar verilmemişse null. */
  durum: () => OkamiCerezKarari | null;
  /** Pazarlama rızası var mı (çağıranın okuması gereken TEK bayrak). */
  rizaVar: () => boolean;
  /** Google Ads dönüşümü gönderir. Rıza kapısı fonksiyonun İÇİNDE. */
  donusum: (
    ad: "abonelik",
    secenekler?: { deger?: number; paraBirimi?: string; islemKimligi?: string },
  ) => boolean;
  /**
   * Meta olayı gönderir. Rıza kapısı fonksiyonun İÇİNDE.
   *
   * ⚠️ `olayKimligi` YALNIZ sunucudan da gönderilen olaylarda verilir ve
   *    sunucuya giden değerle BİREBİR aynı olmak zorunda; ayrışırsa Meta iki
   *    ayrı dönüşüm sayar. Bugün böyle olan tek olay `ilgi` (Lead).
   */
  metaOlay: (
    ad: "ilgi" | "kayit" | "odemeBasladi" | "abonelik",
    secenekler?: {
      deger?: number;
      paraBirimi?: string;
      olayKimligi?: string;
      icerikAdi?: string;
    },
  ) => boolean;
  /** Sunucuyla paylaşılacak tekilleştirme kimliği üretir. */
  olayKimligi: () => string;
}

declare global {
  interface Window {
    okamiCerez?: OkamiCerez;
  }
}

export {};
