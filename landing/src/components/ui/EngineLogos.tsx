import { useId } from "react";

/* ——— GEMINI İKONU: KİMLİĞİ ÖRNEĞE ÖZEL ———
   ⚠️⚠️ GRADYAN KİMLİĞİ SABİT OLAMAZ, `useId()` ŞART.
      Önce `id="okami-gem"` sabitti ve canlıda ÇİFTLENDİ (erişilebilirlik
      denetimi yakaladı: aynı belgede `id="okami-gem"` iki kez). Sebep
      `Odak.tsx`: metin bloğu BİLEREK iki kez render ediliyor — bir bulanık
      katman (`aria-hidden`, arka plan) + bir keskin katman (gerçek metin) —
      ve motor şeridi ikisinin de içinde.
   ⚠️ Bugün görünür bir bozulma YOK çünkü iki tanım birebir aynı. Tehlike
      şurada: `url(#okami-gem)` DAİMA belgedeki BİRİNCİ tanımı çözüyor, o da
      `aria-hidden` bulanık katmanınki. Bulanık katman kaldırılır, sırası
      değişir ya da farklı bir gradyan alırsa GÖRÜNEN ikon sessizce bozulur.
      Ayrıca yinelenen id geçersiz HTML.
   ⚠️ `useId()` React'in SSR ile istemciyi eşleyen kimliği; elle sayaç ya da
      Math.random KULLANMA — hidrasyon uyuşmazlığı üretir.
   ⚠️ Aynı ikonun hero'daki kopyası `Hero.tsx` içinde AYRI duruyor ve orada
      kimlik `okami-gem-hero` diye elle ayrılmış. Orayı da `useId()`e
      çevirirsen bu notu güncelle.

   Motor logoları — eski landing'in `.hero-strip .lg .dot` ikonlarından birebir
   taşındı (marka renkleri korunuyor: OpenAI #10a37f, Gemini gradyanı, Perplexity
   #3fb9c7, Claude #d97757; Grok ve Copilot currentColor ile metin rengini alıyor).
   Denetim notu: gece sürümünde yalnız isimler kalmıştı, ikonlar geri geldi.

   ⚠️⚠️ LİSTE MOTOR KAYDIYLA AYNI UZUNLUKTA OLMAK ZORUNDA (`ALL_ENGINES`, 8).
      2026-08-28'de ölçüldü: şerit 6 logo taşıyordu, eksik ikisi GOOGLE AI
      OVERVIEWS ve GOOGLE AI MODE idi; aynı sayfa metinde "8 yapay zekâ motoru"
      diyordu. Bu, bu deponun ÜÇÜNCÜ "6 yazıyor, 8 var" kaçağı (ilki 08-20
      panelde, ikincisi llms.txt'te).
      Nöbetçi: `test/motor-sayisi-iddiasi.test.js` artık bu dizinin uzunluğunu
      da sayıyor, yani yeni bir motor eklendiğinde burası KIRMIZI verir.

   ⚠️⚠️ İKİ GOOGLE YÜZEYİ AYNI MARKA İŞARETİNİ PAYLAŞIYOR, UYDURMA LOGO YOK.
      AI Overviews ve AI Mode Google Arama'nın iki ayrı yüzeyi; ikisinin de
      ayrı bir kamuya açık logosu yok. Uydurmak yerine Google'ın KENDİ dört
      renkli "G" işareti kullanılıyor; işaretin yol verisi bu depoda zaten
      canlı (`panel/00-cekirdek.js` → "Google ile devam et" düğmesi), yani
      yeniden çizilmedi, kopyalandı.
      ⚠️ Bu yüzden bu iki satırda `kisa` alanı var: dar ekranda şerit yalnız
         ikon gösteriyor ve TEK BAŞINA "G" bu ikisini birbirinden ayıramaz.
         Diğer altı motorun işareti markayı tek başına anlatıyor, onlarda
         `kisa` yok. Alanı silersen dar ekranda iki özdeş G kalır. */
export const ENGINES: { name: string; kisa?: string; icon: React.ReactNode }[] = [
  { name: "ChatGPT", icon: (
    <svg viewBox="0 0 24 24" className="size-[22px]" fill="#10a37f"><path d="M22.2819 9.8211a5.9847 5.9847 0 0 0-.5157-4.9108 6.0462 6.0462 0 0 0-6.5098-2.9A6.0651 6.0651 0 0 0 4.9807 4.1818a5.9847 5.9847 0 0 0-3.9977 2.9 6.0462 6.0462 0 0 0 .7427 7.0966 5.98 5.98 0 0 0 .511 4.9107 6.051 6.051 0 0 0 6.5146 2.9001A5.9847 5.9847 0 0 0 13.2599 24a6.0557 6.0557 0 0 0 5.7718-4.2058 5.9894 5.9894 0 0 0 3.9977-2.9001 6.0557 6.0557 0 0 0-.7475-7.0729zm-9.022 12.6081a4.4755 4.4755 0 0 1-2.8764-1.0408l.1419-.0804 4.7783-2.7582a.7948.7948 0 0 0 .3927-.6813v-6.7369l2.02 1.1686a.071.071 0 0 1 .038.052v5.5826a4.504 4.504 0 0 1-4.4945 4.4944zm-9.6607-4.1254a4.4708 4.4708 0 0 1-.5346-3.0137l.142.0852 4.783 2.7582a.7712.7712 0 0 0 .7806 0l5.8428-3.3685v2.3324a.0804.0804 0 0 1-.0332.0615L9.74 19.9502a4.4992 4.4992 0 0 1-6.1408-1.6464zM2.3408 7.8956a4.485 4.485 0 0 1 2.3655-1.9728V11.6a.7664.7664 0 0 0 .3879.6765l5.8144 3.3543-2.0201 1.1685a.0757.0757 0 0 1-.071 0l-4.8303-2.7865A4.504 4.504 0 0 1 2.3408 7.872zm16.5963 3.8558L13.1038 8.364 15.1192 7.2a.0757.0757 0 0 1 .071 0l4.8303 2.7913a4.4944 4.4944 0 0 1-.6765 8.1042v-5.6772a.79.79 0 0 0-.407-.667zm2.0107-3.0231l-.142-.0852-4.7735-2.7818a.7759.7759 0 0 0-.7854 0L9.409 9.2297V6.8974a.0662.0662 0 0 1 .0284-.0615l4.8303-2.7866a4.4992 4.4992 0 0 1 6.6802 4.66zM8.3065 12.863l-2.02-1.1638a.0804.0804 0 0 1-.038-.0567V6.0742a4.4992 4.4992 0 0 1 7.3757-3.4537l-.142.0805L8.704 5.459a.7948.7948 0 0 0-.3927.6813zm1.0976-2.3654l2.602-1.4998 2.6069 1.4998v2.9994l-2.5974 1.4997-2.6067-1.4997Z"/></svg>
  ) },
  { name: "Gemini", icon: <GeminiIkon /> },
  { name: "Perplexity", icon: (
    <svg viewBox="0 0 24 24" className="size-[22px]" fill="none" stroke="#3fb9c7" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d="M12 3.6v16.8"/><path d="M12 8 5.6 4.3v7.7H8"/><path d="M12 8l6.4-3.7v7.7H16"/><path d="M8 12H5.6v7.7L12 16.3"/><path d="M16 12h2.4v7.7L12 16.3"/></svg>
  ) },
  { name: "Claude", icon: (
    <svg viewBox="0 0 24 24" className="size-[22px]" fill="#d97757"><path d="M17.3041 3.541h-3.6718l6.696 16.918H24Zm-10.6082 0L0 20.459h3.7442l1.3693-3.5527h7.0052l1.3693 3.5528h3.7442L10.5363 3.541Zm-.3712 10.2232 2.2914-5.9456 2.2914 5.9456Z"/></svg>
  ) },
  { name: "Grok", icon: (
    <svg viewBox="0 0 24 24" className="size-[22px]" fill="currentColor"><path d="M6.1 21 17.4 3h-3.25L2.85 21zM18 21l-4.7-7 1.65-2.6L21.2 21z"/></svg>
  ) },
  { name: "Copilot", icon: (
    <svg viewBox="0 0 24 24" className="size-[22px]" fill="none" stroke="currentColor" strokeWidth="1.7"><path d="M5 12.6A2.6 2.6 0 0 1 7.6 10h8.8a2.6 2.6 0 0 1 2.6 2.6V15a4 4 0 0 1-4 4H9a4 4 0 0 1-4-4z"/><path d="M12 10V7.4"/><circle cx="9.4" cy="14.4" r="1.1" fill="currentColor" stroke="none"/><circle cx="14.6" cy="14.4" r="1.1" fill="currentColor" stroke="none"/></svg>
  ) },
  { name: "Google AI Overviews", kisa: "AI Overviews", icon: <GoogleIsareti /> },
  { name: "Google AI Mode", kisa: "AI Mode", icon: <GoogleIsareti /> },
];

/* Google'ın dört renkli "G" işareti. Yol verisi `panel/00-cekirdek.js`teki
   "Google ile devam et" düğmesinden birebir kopyalandı (48x48 viewBox), yani
   yeniden çizilmiş bir taklit değil.
   ⚠️ `useId` GEREKMİYOR: gradyan/filtre yok, yalnız düz dolgular. Gemini
      ikonundaki kimlik sorunu (dosyanın başındaki not) burada YOK. */
function GoogleIsareti() {
  return (
    <svg viewBox="0 0 48 48" className="size-[22px]" aria-hidden>
      <path fill="#4285F4" d="M45 24c0-1.6-.1-2.7-.4-4H24v7.5h12c-.2 2-1.5 5-4.4 7l6.8 5.3C42.4 36.2 45 30.6 45 24z" />
      <path fill="#34A853" d="M24 46c5.9 0 10.9-2 14.5-5.3l-6.8-5.3c-1.9 1.3-4.4 2.2-7.7 2.2-5.9 0-10.9-3.9-12.7-9.2l-7 5.4C7.9 41 15.4 46 24 46z" />
      <path fill="#FBBC05" d="M11.3 28.4c-.5-1.4-.8-2.9-.8-4.4s.3-3 .7-4.4l-7-5.4C2.8 17.2 2 20.5 2 24s.8 6.8 2.3 9.8l7-5.4z" />
      <path fill="#EA4335" d="M24 10.5c3.3 0 5.5 1.4 6.8 2.6l5.9-5.8C33.1 4 28.9 2 24 2 15.4 2 7.9 7 4.3 14.2l7 5.4C13.1 14.4 18.1 10.5 24 10.5z" />
    </svg>
  );
}

function GeminiIkon() {
  /* Her render örneği kendi kimliğini alıyor — gerekçe dosyanın başında. */
  const kimlik = useId();
  return (
    <svg viewBox="0 0 24 24" className="size-[22px]">
      <defs>
        <linearGradient id={kimlik} x1="2" y1="2" x2="22" y2="22" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#4285f4" />
          <stop offset=".5" stopColor="#9b72cb" />
          <stop offset="1" stopColor="#d96570" />
        </linearGradient>
      </defs>
      <path
        d="M12 24A14.304 14.304 0 0 0 0 12 14.304 14.304 0 0 0 12 0a14.305 14.305 0 0 0 12 12 14.305 14.305 0 0 0-12 12"
        fill={`url(#${kimlik})`}
      />
    </svg>
  );
}
