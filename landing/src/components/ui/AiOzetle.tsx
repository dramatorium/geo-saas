"use client";

import { useEffect, useRef, useState } from "react";

/* ——— "YAPAY ZEKÂ İLE ÖZETLE" (2026-09-19) ———
   Kullanıcı isteği: "blog sayfalarına ai motorları ile özetle butonu ekle".

   ⚠️⚠️ NE YAPIYOR, NE YAPMIYOR. Düğme özet ÜRETMİYOR; seçilen motoru yazının
      adresiyle ve hazır bir istemle açıyor. Özeti motor üretiyor. Bunu
      kullanıcıya da söylüyoruz ("... açılır") çünkü "özetle" yazıp kendi
      modelimiz özetliyormuş gibi durmak, ürünün dürüstlük iddiasıyla çelişir.

   ⚠️⚠️ GEO AÇISINDAN BU BİR SİNYAL KAYNAĞI: ziyaretçi yazıyı bir motora
      taşıdığında o motor sayfayı gerçekten çekiyor. Ölçtüğümüz iş tam da bu.
      Yani düğme hem okuyucu kolaylığı hem de kendi ürünümüzün gösterimi.

   ⚠️⚠️ YALNIZ ADRES ÖN DOLDURMAYI GERÇEKTEN DESTEKLEYEN MOTORLAR LİSTEDE.
      Gemini ve Copilot BİLEREK YOK: ikisinin de kararlı bir `?q=` girişi yok,
      bağlantı boş sohbet açıyor ve ziyaretçi ne olduğunu anlamıyor. Motor
      şeridinde sekiz motor sayıyoruz ama o ÖLÇTÜĞÜMÜZ motorların listesi;
      burası AÇILABİLEN motorların listesi. İkisini eşitlemeye çalışma.
      ⚠️ Yeni motor eklerken önce adresi elle dene: parametre sessizce yok
         sayılıyorsa ekleme.

   ⚠️ `target="_blank"` + `rel="noopener noreferrer"`: yeni sekmede açılıyor,
      çünkü okuyucunun yazıdan kopmaması gerek. `noopener` güvenlik şartı,
      `noreferrer` ise bilerek: hangi yazıdan gidildiği bilgisini üçüncü
      tarafa göndermeye gerek yok, adres zaten istemin içinde.

   ⚠️ ADRES İSTEMCİDE OKUNUYOR (`location.href`), sunucudan geçirilmiyor:
      kanonik adresi prop olarak almak da olurdu ama sayfa ISR ile
      önbelleklendiği için istemcideki adres her zaman doğru olan.

   ⚠️ MENÜ `<details>` DEĞİL, DURUM + DIŞ TIK: `<details>` klavyeyle
      açılıyor ama dışarı tıklayınca kapanmıyor ve Esc'i dinlemiyor. İkisi de
      burada elle bağlandı. */

const ISTEM = "Bu yazıyı Türkçe olarak özetle ve ana başlıklarını maddeler hâlinde çıkar:";

const MOTORLAR: { ad: string; adres: (istem: string) => string }[] = [
  { ad: "ChatGPT", adres: (q) => `https://chatgpt.com/?q=${q}` },
  { ad: "Perplexity", adres: (q) => `https://www.perplexity.ai/search?q=${q}` },
  { ad: "Claude", adres: (q) => `https://claude.ai/new?q=${q}` },
  { ad: "Grok", adres: (q) => `https://grok.com/?q=${q}` },
];

export function AiOzetle() {
  const [acik, setAcik] = useState(false);
  const kapRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!acik) return;
    function disTik(e: MouseEvent) {
      if (kapRef.current && !kapRef.current.contains(e.target as Node)) setAcik(false);
    }
    function kacis(e: KeyboardEvent) {
      if (e.key === "Escape") setAcik(false);
    }
    document.addEventListener("mousedown", disTik);
    document.addEventListener("keydown", kacis);
    return () => {
      document.removeEventListener("mousedown", disTik);
      document.removeEventListener("keydown", kacis);
    };
  }, [acik]);

  function ac(motor: (typeof MOTORLAR)[number]) {
    const adres = typeof window === "undefined" ? "" : window.location.href;
    const q = encodeURIComponent(`${ISTEM} ${adres}`);
    window.open(motor.adres(q), "_blank", "noopener,noreferrer");
    setAcik(false);
  }

  return (
    <div ref={kapRef} className="relative inline-block">
      <button
        type="button"
        onClick={() => setAcik((o) => !o)}
        aria-expanded={acik}
        aria-haspopup="menu"
        className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-full border border-line-2 bg-raise px-4 text-sm font-medium text-t1 transition-colors duration-200 hover:bg-elev focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-mavi"
      >
        {/* Parıltı simgesi: yapay zekânın yerleşik işareti. `aria-hidden`,
            anlamı düğmenin metni taşıyor. */}
        <svg viewBox="0 0 24 24" className="size-4" fill="currentColor" aria-hidden>
          <path d="M12 2.5l1.6 4.6 4.6 1.6-4.6 1.6L12 15l-1.6-4.7L5.8 8.7l4.6-1.6L12 2.5zM18.5 14l.8 2.3 2.3.8-2.3.8-.8 2.3-.8-2.3-2.3-.8 2.3-.8.8-2.3zM5.5 15l.6 1.7 1.7.6-1.7.6-.6 1.7-.6-1.7-1.7-.6 1.7-.6.6-1.7z" />
        </svg>
        Yapay zekâ ile özetle
      </button>

      {acik && (
        <div
          role="menu"
          className="absolute left-0 top-[calc(100%+8px)] z-30 w-[15rem] overflow-hidden rounded-[12px] border border-line-2 bg-elev p-1 shadow-lg"
        >
          <p className="px-3 py-2 text-[0.75rem] leading-snug text-t3">
            Yazının adresi hazır istemle birlikte seçtiğiniz motorda açılır.
          </p>
          {MOTORLAR.map((m) => (
            <button
              key={m.ad}
              type="button"
              role="menuitem"
              onClick={() => ac(m)}
              /* ⚠️ `min-h-11` (44px) dokunma hedefi eşiği; ilk yazımda 40px idi. */
              className="flex min-h-11 w-full cursor-pointer items-center rounded-[8px] px-3 text-left text-sm text-t2 transition-colors duration-150 hover:bg-raise hover:text-t1"
            >
              {m.ad}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
