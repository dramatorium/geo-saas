/* ═══════════════════════════════════════════════════════════════════════
   KIMLERLE CALISIYORUZ — uc kitlenin TEK KAYNAGI.

   Metinler 08-08'de kullanici tarafindan yazildi, basliklar 08-28'de
   yeniden adlandirildi (PC tasarim geri bildirimi, s. 7-9). Eski basliklar:
   "Marka ve buyume ekipleri" / "Icerik ajanslari" / "Kurucular ve KOBI'ler".

   ⚠️⚠️ AYNI CUMLELER ONCE UC DOSYADA KOPYA DURUYORDU (`Buyume.tsx`,
      `Audiences.tsx` ve maket bolumu). Iki kopya bir kez zaten ayristi:
      `Audiences.tsx` 08-28 oncesi basliklari tasimaya devam etmisti.
      2026-10-02'de o dosya da BURAYA baglandi, yani kopya kalmadi; metni
      burada degistir, her yerde degissin.
   ⚠️ `Audiences.tsx` HALA SAYFADA DEGIL (bolum yayindan kaldirildi) ama
      artik eski metin tasimiyor: geri acilirsa dogru basliklarla acilir.

   ⚠️ SIRA BIR BUYUME SIRASI, keyfi degil: kurulus asamasi -> KOBI -> dev
      sirket. Gorseller de ayni yonde buyuyor (`olcek` 0,52 -> 0,74 -> 1).
      Sirayi bozarsan gorseller ile metin birbirini tutmaz.

   ⚠️ `dip` = kil cismin ALT KENARININ kare gorsel icindeki dikey konumu
      (oran). Uc gorselde farkli (0,755 / 0,862 / 0,868) cunku cisimlerin
      kare icindeki yerlesimi ayni degil. Maket bolumu uc cismi ORTAK bir
      zemin cizgisine oturtmak icin bunu kullaniyor; olcusuz bir alt hiza
      uc cismi farkli yuksekliklerde birakiyordu. Gorseli degistirirsen
      alfa kutusunu yeniden olc.
   ═══════════════════════════════════════════════════════════════════════ */

export type Kitle = {
  baslik: string;
  metin: string;
  gorsel: string;
  /** Uc gorselin birbirine gore boyu. En buyugu 1. */
  olcek: number;
  /** Cismin alt kenarinin kare icindeki dikey orani. */
  dip: number;
};

export const KITLELER: Kitle[] = [
  {
    baslik: "Startup ve kuruluş aşamasındaki ekipler",
    metin:
      "İşletmenizi büyütürken yapay zekâda da görünür olun. Nereden başlayacağınızı biz söyleyelim.",
    gorsel: "/img/buyume-1.webp",
    olcek: 0.52,
    dip: 0.755,
  },
  {
    baslik: "KOBİ'ler",
    metin:
      "Müşterileriniz artık yapay zekâya soruyor. O cevaplarda sizin de adınızın geçmesini sağlıyoruz.",
    gorsel: "/img/buyume-2.webp",
    olcek: 0.74,
    dip: 0.862,
  },
  {
    baslik: "Büyük ve kurumsal şirketler",
    metin:
      "Marka görünürlüğünüzü tek panelden takip edin, eksikleri biz bulalım, ekiplerinize kolayca raporlayın.",
    gorsel: "/img/buyume-3.webp",
    olcek: 1,
    dip: 0.868,
  },
];
