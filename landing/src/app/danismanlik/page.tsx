import type { Metadata } from "next";
import Link from "next/link";
import { YaziSayfasi } from "@/components/ui/YaziSayfasi";
import { kategoriRehberleri } from "@/lib/rehberler";

export const metadata: Metadata = {
  title: "Yapay zekâ danışmanlığı · Okami",
  description:
    "Danışmanlık kararı netleştirir, geliştirme onu inşa eder. Nereden başlanır, ne ölçülür, hangi işler yapay zekâya uygun değil.",
  /* ⚠️⚠️ CANONICAL BURADA OLMAK ZORUNDA. Kök `layout.tsx` `canonical: "/"`
     taşıyor ve tanımlamayan sayfa onu MİRAS ALIYOR, yani Google'a "bu sayfa
     ana sayfanın kopyası" deniyor. */
  alternates: { canonical: "/danismanlik" },
  /* ⚠️⚠️ `openGraph` NESNESİ BOŞ DA OLSA GEREKLİ. Sayfa metadata'sında bu
     anahtar YOKSA Next kök layout'un og bloğunu OLDUĞU GİBİ miras alıyor ve
     paylaşım kartı "Okami · Yapay Zekâ Görünürlüğü Ölçümü" diyor. Nesne var
     olduğu anda Next sayfanın kendi title/description'ını içine dolduruyor.
     08-11 denetiminde ölçüldü: 33 sayfanın 29'u bu yüzden aynı kartı basıyor. */
  openGraph: { type: "website" },
};

/* ——— DANIŞMANLIK KATEGORİ SAYFASI ———
   `geo/page.tsx`in ikizi. Aynı kabuk (`YaziSayfasi`), aynı `Bolum`/`V`
   yardımcıları, aynı `.baslik-duz` tipografisi; tek fark kategori ve metin.

   ⚠️ 08-11 SEO denetimi bulgusu KAPANDI: `/geo`, `/seo` ve `/danismanlik`
      404 veriyordu, oysa 18 rehber bu üç dizine gruplanmış. `/geo` o gün
      açılmıştı, `/seo` ve `/danismanlik` 08-19'da açıldı. Ölçüm: açılmadan
      önce üretim build'inde `/danismanlik` 404, şimdi 200.

   ⚠️⚠️ BU SAYFA BİR HİZMET SAYFASI DEĞİL, KATEGORİ KAPISI. Üçüncü bölüm
      paketin kapsamını DARALTIYOR (yalnız görünürlük tarafı) çünkü
      `danismanlik/yapay-zeka-danismanligi` rehberi bunu açıkça yazıyor ve
      kategori sayfası rehberden geniş bir vaat kurarsa ikisi çelişir.
      Buraya "kurumsal yapay zekâ dönüşümü yapıyoruz" anlamına gelecek bir
      cümle EKLEME; öyle bir hizmet satılmıyor.

   ⚠️⚠️ AŞAĞIDAKİ HİÇBİR CÜMLE YENİ İDDİA DEĞİL. Hepsi `src/lib/rehberler.ts`
      içindeki danışmanlık rehberlerinin kendi metninden sıkıştırıldı; hangi
      bölüm hangi rehberden geldiği bölüm başlarında yazılı. Rakamlar da
      (üç hafta / altı ay) rehberin kendi cümlesinden, buraya sonradan
      eklenmedi. Yeni cümle yazarken aynı kuralı uygula.

   ⚠️ Rehber listesi `kategoriRehberleri("danismanlik")`ten TÜRETİLİYOR, elle
      yazılmıyor. `rehberler.ts`e yeni rehber eklendiğinde burada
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

export default function DanismanlikKategori() {
  const rehberler = kategoriRehberleri("danismanlik");

  return (
    <YaziSayfasi
      baslik="Yapay zekâ danışmanlığı"
      ozet="Danışmanlık kararı netleştirir, geliştirme onu inşa eder."
      giris="Bu sayfa danışmanlık başlığının kapsamını kısaca çerçeveler, Okami'nin bu addaki paketinin neyi kapsadığını söyler ve ayrıntıyı işleyen rehberlere yönlendirir."
      bosluk="Bu kategoride henüz rehber yok."
    >
      <div className="flex flex-col gap-12">
        {/* Kaynak: danismanlik/yapay-zeka-danismanligi, giriş +
            "Danışmanlık ile geliştirme aynı şey değil" + "Şirkete ne
            kazandırır" bölümleri. */}
        <Bolum baslik="Önce karar, sonra inşa">
          <p>
            Yapay zekâ danışmanlığı, bir şirketin hangi işlerinde yapay zekâdan
            fayda göreceğini belirleyip yol haritası çıkarmak demek. Model
            eğitmek ya da yazılım yazmak zorunlu bir parçası değil.
          </p>
          <p>
            Karar aşaması atlandığında en sık görülen sonuç şu: teknik olarak
            çalışan ama <V>kimsenin kullanmadığı</V> bir araç.
          </p>
          <p>
            En somut kazanç da yanlış yatırımı önlemek. Bir kullanım alanının
            işe yaramayacağını üç haftada anlamak, altı ay geliştirdikten sonra
            anlamaktan çok ucuz.
          </p>
        </Bolum>

        {/* Kaynak: danismanlik/yapay-zeka-stratejisi ("Nereden başlanmalı" +
            "Stratejide olması gereken üç şey") ve
            danismanlik/yapay-zeka-otomasyonu ("Otomasyona uygun olmayan
            işlerin ortak özelliği"). */}
        <Bolum baslik="Nereden başlanır, ne dışarıda kalır">
          <p>
            Araçtan değil, tekrarlayan işten başlanıyor: kuralları belli,
            çıktısı kontrol edilebilir, ekipte düzenli olarak süre yiyen bir
            iş. Kuralları belirsiz ve hatası pahalı işler (hukuki karar, tıbbi
            değerlendirme, finansal onay) ilk proje olmamalı.
          </p>
          <p>
            Kuralları yazılı olmayıp &ldquo;deneyimle bilinen&rdquo; işler de
            aynı kümede. Pratik ölçü şu: bir işi otomatikleştirmeden önce onu
            bir kez elle, adım adım yazın. Yazamıyorsanız otomatikleştirilemez.
          </p>
          <p>
            Stratejinin kapsam kadar önemli iki parçası var: neyin dışarıda
            kaldığını yazmak ve bir <V>durdurma kriteri</V> koymak. Bu
            yazılmazsa hiçbir proje ölmüyor, sadece unutuluyor.
          </p>
        </Bolum>

        {/* Kaynak: danismanlik/yapay-zeka-danismanligi ("Okami'nin bu addaki
            paketi neyi kapsıyor") ve danismanlik/yapay-zeka-roi (giriş). */}
        <Bolum baslik="Okami'nin bu addaki paketi neyi kapsıyor">
          <p>
            Okami&rsquo;nin &ldquo;Yapay Zeka Danışmanlığı&rdquo; paketi işin{" "}
            <V>görünürlük tarafını</V> kapsıyor: markanızın yapay zekâ
            cevaplarında nasıl temsil edildiğini ölçmek ve bunu iyileştirmek.
          </p>
          <p>
            Genel kurumsal yapay zekâ dönüşümü (süreç otomasyonu, iç
            asistanlar) ayrı bir kapsam. Bu ayrımı baştan söylüyoruz ki
            beklenti yanlış kurulmasın.
          </p>
          <p>
            Ölçüm tarafında da tek bir kural var: ölçüm yatırımdan önce
            kurulmak zorunda. Sonradan kurulan ölçüm karşılaştırma noktasını
            kaybediyor.
          </p>
        </Bolum>

        <Bolum baslik="Danışmanlık rehberleri">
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
