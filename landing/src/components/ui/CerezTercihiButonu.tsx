"use client";

/* ——— ÇEREZ TERCİHİ AÇMA DÜĞMESİ ———
   ⚠️⚠️ KALICI ERİŞİM NOKTASI, SÜS DEĞİL. KVKK Çerez Rehberi (Temmuz 2025)
      rızanın "her zaman ve kolayca" geri alınabilmesini istiyor; kalıcı bir
      erişim noktası olmadan alınan rıza geçerli sayılmıyor. Bu düğme ve
      footer'daki eşi bu yüzden var. Kaldırma.

   ⚠️ Paneli açan mantık React'te DEĞİL: `public/cerez.js` hem Next hem Express
      tarafında çalışan tek bir vanilla dosya ve paneli o kuruyor. Burada
      yalnızca `window.okamiCerez.ac()` çağrılıyor.
      ⚠️ Bu yüzden `window.okamiCerez` yoksa (script henüz yüklenmediyse ya da
         bir engelleyici kestiyse) düğme sessizce hiçbir şey yapmamalı, hata
         fırlatmamalı.

   ⚠️ Gerçek `<button>`, tıklama dinleyicili `<div>` DEĞİL: klavye ve ekran
      okuyucu erişimi buna bağlı. */

/* ⚠️ `declare global` BURADAN ÇIKARILDI (09-02) -> `src/types/okami-cerez.d.ts`.
   Sebep gerekçesiyle orada: ikinci bir tüketici (iletişim formunun Meta olayı)
   çıkınca aynı özelliğin iki farklı tipi çakışma üretiyordu. */

export function CerezTercihiButonu({ className = "" }: { className?: string }) {
  return (
    <button
      type="button"
      onClick={() => window.okamiCerez?.ac()}
      className={
        className ||
        "border-line-2 text-t1 hover:bg-raise mt-2 inline-flex w-fit items-center rounded-lg border px-3.5 py-2 text-sm font-medium transition-colors duration-200"
      }
    >
      Çerez tercihlerimi değiştir
    </button>
  );
}
