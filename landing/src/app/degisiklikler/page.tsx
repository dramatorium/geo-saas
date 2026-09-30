import type { Metadata } from "next";
import { YaziSayfasi } from "@/components/ui/YaziSayfasi";
import { YaziPaneliGirisi } from "@/components/ui/YaziPaneliGirisi";
import { guncellemeListesi } from "@/lib/guncellemeVerisi";

export const metadata: Metadata = {
  title: "Güncellemeler · Okami",
  description: "Okami'de neyin ne zaman değiştiği. Tarihli, kısa, abartısız.",
  /* ⚠️⚠️ CANONICAL BURADA OLMAK ZORUNDA. Kök `layout.tsx` `canonical: "/"`
     taşıyor ve tanımlamayan sayfa onu MİRAS ALIYOR — yani Google'a "bu sayfa
     ana sayfanın kopyası" deniyor. 08-09'da beş sayfada birden ölçüldü
     (`/rehber`, `/blog`, `/basari-hikayeleri`, `/degisiklikler`,
     `/basari-hikayeleri/[dilim]`). Yeni sayfa eklerken ATLAMA. */
  alternates: { canonical: "/degisiklikler" }
};

/* ——— DEĞİŞİKLİKLER ———
   ⚠️⚠️ LİSTE BİLEREK BOŞ. Buraya örnek/temsili girdi YAZILMADI: sürüm notu
      uydurmak, ürünün geçmişi hakkında sahte kayıt üretmektir ve "uydurma
      sonuç üretmiyoruz" diyen bir ürünün changelog'unda bunun yeri yok.
      İlk girdiyi ekleyen kişi GERÇEKTEN yayına alınmış bir değişikliği yazsın.

   ⚠️ GİRDİ FORMATI — dizide bir nesne yeterli:
        { tarih: "2026-08-07", baslik: "…", metin: "…" }
      `tarih` ISO (sıralama ve `<time dateTime>` için), gösterimde Türkçe
      biçimlendiriliyor. Yeniden eskiye sırala.

   ⚠️ NE YAZILIR, NE YAZILMAZ: müşterinin GÖRDÜĞÜ değişiklik yazılır (yeni
      özellik, düzeltilen hata, fiyat/kapsam değişikliği). İç refactor, yorum
      düzeltmesi, bağımlılık yükseltmesi YAZILMAZ — changelog sürüm kaydı
      değil, müşteriye verilen hesaptır. */
/* ⚠️⚠️ VERİ ARTIK VERİTABANINDAN (08-16 kullanıcı isteği: "aynı yazı olayını
   güncellemeler kısmı içinde yap, elle yazmak istiyorum"). Girdiler
   `/yazipaneli` içindeki Güncellemeler sekmesinden yazılıyor.
   ⚠️ Derleme anında API ayakta değil; veri katmanı ASLA throw etmiyor (yoksa
      `next build` ECONNREFUSED ile kırılır). Ama artık boş dönmüyor: hata ile
      "kayıt yok" AYRI dönüyor ve boş durum cümlesi ona göre değişiyor
      (2026-08-22 düzeltmesi). Gerekçe `lib/guncellemeVerisi.ts` başında. */
const TR = new Intl.DateTimeFormat("tr-TR", { day: "numeric", month: "long", year: "numeric" });

/* ⚠️ ISR: sayfa statik kalıyor, panelden yayınlanınca `/api/yenile`
   önbelleği anında düşürüyor. */
export const revalidate = 300;

export default async function Degisiklikler() {
  /* ⚠️⚠️ "GELMEDİ" İLE "YOK" AYRI (2026-08-22 denetim bulgusu). Veri katmanı üç
     ayrı başarısızlığı boş diziye indiriyordu ve sayfa "İlk kayıt henüz
     yazılmadı" basıyordu; Express konteyneri yeniden başlarken ISR yeniden
     üretimi tetiklenirse o BOŞ RENDER ÖNBELLEĞE giriyor ve changelog kendini
     "hiç yazılmamış" gösteriyor. Kardeş yüzey (blog) bu düzeltmeyi 08-20'de
     canlıda ölçüp almıştı; changelog aynı gün eklenmiş ama almamıştı. */
  const { kayitlar: GIRDILER, hata } = await guncellemeListesi();
  return (
    /* ⚠️ `ozet` ve `giris` BİLEREK YOK (08-15 kullanıcı isteği: "şuradaki
       yazılar kalksın"). Başlığın altında iki paragraf vardı, ikisi de
       kaldırıldı; sayfa doğrudan listeye (bugün boş durum cümlesine) giriyor.
       ⚠️ Meta açıklaması DURUYOR: o arama sonucunda görünüyor, sayfada değil.
          Sayfayı açıklamasız bırakmak SEO tarafında kayıp olurdu. */
    <YaziSayfasi
      goz="SÜRÜM NOTLARI"
      baslik="Güncellemeler"
      /* Panele giriş: blog sayfasındakinin aynısı, başlığın en sağında.
         Navbarda YOK, bilerek (kullanıcı kararı).
         ⚠️ Hedef GÜNCELLEMELER paneli, blog paneli DEĞİL (08-16 kullanıcı
            kararı: ikisi ayrı olacak, birbirine karışmayacak). */
      sagUst={<YaziPaneliGirisi hedef="/guncellemepaneli" etiket="Güncellemeler paneline giriş" />}
      bosluk={hata
        ? "Güncelleme listesi şu anda alınamadı. Birkaç saniye sonra sayfayı yenileyin."
        : "İlk kayıt henüz yazılmadı. Buraya yalnızca yayına alınmış, müşterinin gördüğü değişiklikler girilecek; iç düzenlemeler değil."}
    >
      {GIRDILER.length > 0 ? (
        <ol className="border-line/60 flex flex-col border-t">
          {GIRDILER.map((g) => (
            <li key={g.id} className="border-line/60 grid12 border-b py-7">
              <time
                dateTime={g.tarih}
                className="lab col-span-full lg:col-span-3"
                suppressHydrationWarning
              >
                {TR.format(new Date(g.tarih))}
              </time>
              <div className="col-span-full lg:col-span-9">
                <h2 className="text-t1 text-[0.95rem] font-medium">{g.baslik}</h2>
                <p className="text-t2 mt-2 max-w-prose text-sm leading-relaxed">{g.metin}</p>
              </div>
            </li>
          ))}
        </ol>
      ) : null}
    </YaziSayfasi>
  );
}
