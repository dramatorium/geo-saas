import type { Metadata } from "next";
import Link from "next/link";
import { YaziSayfasi } from "@/components/ui/YaziSayfasi";
import { kategoriRehberleri } from "@/lib/rehberler";

export const metadata: Metadata = {
  title: "SEO ve içerik stratejisi · Okami",
  description:
    "SEO gitmedi, yapay zekâ cevabının altına girdi. Konu otoritesi, semantik SEO, arama niyeti ve varlık temelli SEO rehberleri.",
  /* ⚠️⚠️ CANONICAL BURADA OLMAK ZORUNDA. Kök `layout.tsx` `canonical: "/"`
     taşıyor ve tanımlamayan sayfa onu MİRAS ALIYOR, yani Google'a "bu sayfa
     ana sayfanın kopyası" deniyor. */
  alternates: { canonical: "/seo" },
  /* ⚠️⚠️ `openGraph` NESNESİ BOŞ DA OLSA GEREKLİ. Sayfa metadata'sında bu
     anahtar YOKSA Next kök layout'un og bloğunu OLDUĞU GİBİ miras alıyor ve
     paylaşım kartı "Okami · Yapay Zekâ Görünürlüğü Ölçümü" diyor. Nesne var
     olduğu anda Next sayfanın kendi title/description'ını içine dolduruyor.
     08-11 denetiminde ölçüldü: 33 sayfanın 29'u bu yüzden aynı kartı basıyor. */
  openGraph: { type: "website" },
};

/* ——— SEO KATEGORİ SAYFASI ———
   `geo/page.tsx`in ikizi. Aynı kabuk (`YaziSayfasi`), aynı `Bolum`/`V`
   yardımcıları, aynı `.baslik-duz` tipografisi; tek fark kategori ve metin.

   ⚠️ 08-11 SEO denetimi bulgusu KAPANDI: `/geo`, `/seo` ve `/danismanlik`
      404 veriyordu, oysa 18 rehber bu üç dizine gruplanmış. `/geo` o gün
      açılmıştı, `/seo` ve `/danismanlik` 08-19'da açıldı. Ölçüm: açılmadan
      önce üretim build'inde `/seo` 404, şimdi 200.

   ⚠️⚠️ NEDEN YENİ BİR "SEO NEDİR" SAYFASI DEĞİL: aynı arama niyeti için
      ikinci sayfa açmak kanibalizasyon üretir ve bu, `seo/topical-authority`
      rehberinde müşteriye anlattığımız hatanın aynısı olurdu. Konunun derin
      anlatımı ZATEN rehberlerde. Bu sayfa onların RAKİBİ değil KAPISI: kısa
      bir çerçeve verip kategori rehberlerine dağıtır. Buraya rehber
      uzunluğunda içerik yazma, o zaman gerçekten kanibalize eder.

   ⚠️⚠️ AŞAĞIDAKİ HİÇBİR CÜMLE YENİ İDDİA DEĞİL. Hepsi `src/lib/rehberler.ts`
      içindeki SEO rehberlerinin kendi metninden sıkıştırıldı; hangi bölüm
      hangi rehberden geldiği bölüm başlarında yazılı. Yeni bir cümle
      eklerken aynı kuralı uygula: kaynağı rehberde olmayan iddia buraya
      girmez, çünkü o zaman kategori sayfası rehberlerle çelişebilir hâle
      gelir.

   ⚠️ Rehber listesi `kategoriRehberleri("seo")`den TÜRETİLİYOR, elle
      yazılmıyor. `rehberler.ts`e yeni SEO rehberi eklendiğinde burada
      kendiliğinden belirir; `sss.ts`teki `REHBER_VAR` kapısının 15 rehberi
      gizlediği hata (08-11'de düzeltildi) elle tutulan ikinci bir listeden
      çıkmıştı, o deseni tekrarlama.

   ⚠️ NAV + FOOTER `YaziSayfasi` → `AltSayfa` üzerinden geliyor; buraya elle
      ekleme.

   ⚠️⚠️ JSX BOŞLUK TUZAĞI: bir etiketin KAPANIŞINDAN sonra gelen metin düğümü
      birden fazla satıra yayılıyorsa JSX baştaki boşluğu siler ve kelimeler
      yapışık çıkar. Kapanıştan hemen sonra açık `{" "}` koy. */

/** Vurgu, gövde metni içinde tek kelimelik ton yükseltmesi. */
function V({ children }: { children: React.ReactNode }) {
  return <strong className="text-t1 font-semibold">{children}</strong>;
}

function Bolum({
  baslik,
  children,
}: {
  baslik: string;
  children: React.ReactNode;
}) {
  return (
    <section className="border-line/60 border-t pt-8">
      <h2 className="baslik-duz text-h4 text-t1">{baslik}</h2>
      <div className="measure-wide text-t2 mt-4 flex flex-col gap-3 leading-relaxed">
        {children}
      </div>
    </section>
  );
}

export default function SeoKategori() {
  const rehberler = kategoriRehberleri("seo");

  return (
    <YaziSayfasi
      baslik="SEO ve içerik stratejisi"
      ozet="SEO sizi sonuç listesine sokar, GEO cevabın içine. İkisi rakip değil."
      giris="Bu sayfa SEO'nun yapay zekâ görünürlüğüyle nerede kesiştiğini kısaca anlatır ve konunun ayrıntısını işleyen rehberlere yönlendirir."
      bosluk="Bu kategoride henüz rehber yok."
    >
      <div className="flex flex-col gap-12">
        {/* Kaynak: seo/seo-ve-geo, "Neden birbirinin yerine geçmiyorlar" ve
            "Hangisine önce başlanmalı" bölümleri. */}
        <Bolum baslik="GEO, SEO'nun yerini almıyor">
          <p>
            Yapay zekâ motorları cevaplarını sıfırdan uydurmuyor; büyük ölçüde
            taranmış ve dizine girmiş içerikten kuruyorlar. Yani SEO&rsquo;nun
            ürettiği altyapı, <V>GEO&rsquo;nun hammaddesi</V>.
          </p>
          <p>
            Tersi de geçerli: teknik olarak kusursuz ama hiçbir soruyu net
            cevaplamayan bir site, arama sonuçlarında görünüp yanıtlarda
            anılmayabiliyor.
          </p>
          <p>
            Sıra da buradan çıkıyor. Siteniz dizine girmiyorsa ya da
            tarayıcılar engelliyse önce o; temel sağlamsa ikisi paralel yürür.
          </p>
        </Bolum>

        {/* Kaynak: seo/topical-authority ("Neden tek tek anahtar kelime
            yetmiyor" + "Kanibalizasyon tuzağı") ve seo/semantik-seo ("SEO
            uyumlu içerik ile GEO uyumlu içeriğin farkı"). */}
        <Bolum baslik="Anahtar kelime değil, konu ve anlam">
          <p>
            Bir konunun tek sorusunu cevaplayan sayfa orada kalıyor. Aynı
            konunun on sorusunu birbirine bağlı biçimde cevaplayan site ise o
            konunun tamamında kaynak hâline geliyor.
          </p>
          <p>
            Ama sayfa sayısını artırmak çözüm değil: aynı arama niyetine
            hizmet eden ikinci bir sayfa açmak iki tarafı da zayıflatıyor,
            motor hangisini göstereceğine karar veremiyor. Kural basit,{" "}
            <V>aynı niyet tek sayfa</V>.
          </p>
          <p>
            İçeriğin kendisinde de ölçü değişiyor. Cevabı sona saklayan bir
            yazı alıntılanma ihtimalini düşürüyor; bölümleri bağlamdan
            koparıldığında da anlaşılan bir sayfa yükseltiyor.
          </p>
        </Bolum>

        {/* Kaynak: seo/arama-niyeti ("Niyet üretken motorlarda nasıl
            değişiyor") ve seo/entity-based-seo ("En yavaş ama en kalıcı
            parça"). */}
        <Bolum baslik="Başarı ölçüsü tıklama olmaktan çıkıyor">
          <p>
            Bilgi arayan sorguların büyük kısmı artık cevabı üretken motorda
            alıp siteye hiç gelmiyor. Bu, o içeriğin değersizleştiği anlamına
            gelmiyor; ölçü tıklama olmaktan çıkıp <V>anılma</V> oluyor.
          </p>
          <p>
            Ticari araştırma sorguları ise tersine daha kritik hâle geliyor:
            &ldquo;en iyi X&rdquo; sorusuna verilen üretilmiş cevapta anılmak,
            bir listede onuncu sırada olmaktan değerli.
          </p>
          <p>
            Bu tarafın en yavaş ama en kalıcı parçası, markanın bir kelime
            değil bir varlık olarak tanınması. Kısayolu yok; bir kez
            kurulduğunda da tek bir algoritma değişikliğiyle kaybolmuyor.
          </p>
        </Bolum>

        <Bolum baslik="SEO rehberleri">
          <ul className="flex list-none flex-col gap-4 p-0">
            {rehberler.map((r) => (
              <li key={r.slug}>
                <Link
                  href={`/${r.slug}`}
                  className="text-t1 hover:text-ac focus-visible:text-ac font-semibold underline-offset-4 transition-colors hover:underline"
                >
                  {r.baslik}
                </Link>
                <p className="text-t3 mt-1 text-sm">{r.ozet}</p>
              </li>
            ))}
          </ul>
        </Bolum>
      </div>
    </YaziSayfasi>
  );
}
