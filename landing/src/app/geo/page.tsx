import type { Metadata } from "next";
import Link from "next/link";
import { YaziSayfasi } from "@/components/ui/YaziSayfasi";
import { kategoriRehberleri } from "@/lib/rehberler";

export const metadata: Metadata = {
  title: "GEO ve yapay zekâ görünürlüğü · Okami",
  description:
    "Yapay zekâ cevaplarında görünmek, Google'da sıralanmaktan farklı çalışır. GEO ve AEO'nun ne olduğu, neden ölçüm gerektirdiği ve konuyla ilgili rehberler.",
  /* ⚠️⚠️ CANONICAL BURADA OLMAK ZORUNDA. Kök `layout.tsx` `canonical: "/"`
     taşıyor ve tanımlamayan sayfa onu MİRAS ALIYOR — yani Google'a "bu sayfa
     ana sayfanın kopyası" deniyor. */
  alternates: { canonical: "/geo" },
  /* ⚠️⚠️ `openGraph` NESNESİ BOŞ DA OLSA GEREKLİ. Sayfa metadata'sında bu
     anahtar YOKSA Next kök layout'un og bloğunu OLDUĞU GİBİ miras alıyor ve
     paylaşım kartı "Okami · Yapay Zekâ Görünürlüğü Ölçümü" diyor. Nesne var
     olduğu anda Next sayfanın kendi title/description'ını içine dolduruyor.
     08-11 denetiminde ölçüldü: 33 sayfanın 29'u bu yüzden aynı kartı basıyor.
     Yeni sayfa açarken ATLAMA. */
  openGraph: { type: "website" },
};

/* ——— GEO KATEGORİ SAYFASI ———
   Kullanıcı isteği (08-11): hazırladığı anlatı metni için bir yer seçildi ve
   kategori sayfası tercih edildi.

   ⚠️⚠️ NEDEN YENİ BİR "GEO NEDİR" SAYFASI DEĞİL: aynı arama niyeti için ikinci
      sayfa açmak kanibalizasyon üretir ve bu, `seo/topical-authority`
      rehberinde müşteriye anlattığımız hatanın aynısı olurdu. Konunun derin
      anlatımı ZATEN üç yerde: `geo/geo-nedir` (rehber), `blog/geo-nedir`
      (yazı) ve `seo/seo-ve-geo` (SEO ile fark + AEO bölümü). Bu sayfa onların
      RAKİBİ değil KAPISI: kısa bir çerçeve verip kategori rehberlerine dağıtır.
      Buraya rehber uzunluğunda içerik yazma, o zaman gerçekten kanibalize eder.

   ⚠️ 08-11 SEO denetimi bulgusu: `/geo`, `/seo` ve `/danismanlik` 404
      veriyordu, oysa 18 rehber bu üç dizine gruplanmış. Bu sayfa `/geo`
      ayağını kapatıyor; `/seo` ve `/danismanlik` HÂLÂ 404 ve aynı kalıpla
      açılmalı (`kategoriRehberleri("seo")` / `("danismanlik")`).

   ⚠️ Rehber listesi `kategoriRehberleri("geo")`den TÜRETİLİYOR, elle
      yazılmıyor. `rehberler.ts`e yeni GEO rehberi eklendiğinde burada
      kendiliğinden belirir — `sss.ts`teki `REHBER_VAR` kapısının 15 rehberi
      gizlediği hata (08-11'de düzeltildi) elle tutulan ikinci bir listeden
      çıkmıştı, o deseni tekrarlama.

   ⚠️ NAV + FOOTER `YaziSayfasi` → `AltSayfa` üzerinden geliyor; buraya elle
      ekleme.

   ⚠️⚠️ JSX BOŞLUK TUZAĞI: bir etiketin KAPANIŞINDAN sonra gelen metin düğümü
      birden fazla satıra yayılıyorsa JSX baştaki boşluğu siler ve kelimeler
      yapışık çıkar. Kapanıştan hemen sonra açık `{" "}` koy. */

/** Vurgu — gövde metni içinde tek kelimelik ton yükseltmesi. */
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

export default function GeoKategori() {
  const rehberler = kategoriRehberleri("geo");

  return (
    <YaziSayfasi
      baslik="GEO ve yapay zekâ görünürlüğü"
      ozet="Google'da görünmek başka, yapay zekânın cevabında yer almak başka."
      giris="Yapay zekâ cevaplarında görünmek, arama sonuçlarında sıralanmaktan farklı çalışır. Bu sayfa farkı kısaca anlatır ve konunun ayrıntısını işleyen rehberlere yönlendirir."
      bosluk="Bu kategoride henüz rehber yok."
    >
      <div className="flex flex-col gap-12">
        <Bolum baslik="Aramada liste var, yapay zekâda tek cevap">
          <p>
            Google&rsquo;da arama yaptığınızda bir liste çıkar. Onuncu
            sıradaysanız bile şansınız vardır; kullanıcı aşağı iner, sizi
            bulabilir.
          </p>
          <p>
            Yapay zekâda liste yok.{" "}
            <V>ChatGPT, Gemini ya da Perplexity</V> tek bir cevap verir ve o
            cevapta birkaç marka öne çıkar. Markanız orada değilse geride
            değilsiniz, <V>görünmüyorsunuz</V>. İkinci sayfa yok.
          </p>
          <p>
            Kullanıcı sizi görmediğini bile bilmiyor. Ölçmüyorsanız siz de
            bilmiyorsunuz.
          </p>
        </Bolum>

        <Bolum baslik="Her platformun cevabı farklı">
          <p>
            ChatGPT sizi önerirken Gemini hiç anmayabilir. Bir yerde görünür
            olmak, her yerde görünür olmak değil. Bu yüzden ölçüm tek bir
            motorda değil, motor setinin tamamında yapılır.
          </p>
        </Bolum>

        <Bolum baslik="SEO, GEO ve AEO">
          <p>
            SEO tek başına yetmiyor. <V>SEO</V> sizi arama motorlarında görünür
            kılar; <V>GEO</V>, yani Generative Engine Optimization ve{" "}
            <V>AEO</V>, yani Answer Engine Optimization, markanızın yapay zekâ
            cevaplarında yer almasını hedefler.
          </p>
          <p>
            Asıl soru artık &ldquo;Google&rsquo;da kaçıncı sıradayız?&rdquo;
            değil: &ldquo;Yapay zekâ bizi görüyor mu?&rdquo;
          </p>
          <p>
            Okami, SEO ve yapay zekâ danışmanlığını birlikte yürütür:
            markanızın yapay zekâ cevaplarındaki görünürlüğünü ölçer, yapısal
            sinyalleri yayına alır ve değişimi takip eder.
          </p>
        </Bolum>

        <Bolum baslik="GEO rehberleri">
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
