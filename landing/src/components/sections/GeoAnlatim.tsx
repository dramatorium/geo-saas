import { Reveal, RevealItem } from "@/components/ui/Reveal";

/* ——— GEO ANLATIMI (2026-09-19) ———
   Kullanıcının SEO brief'indeki dört blok, tek bileşende ve tek tasarım
   dilinde: (1) geleneksel SEO'nun ötesi, (2) GEO tanımı, (3) GEO-SEO farkı +
   karşılaştırma tablosu, (4) dört adımlı panel anlatımı.

   ⚠️⚠️ BU BLOK KALDIRILAN İKİ BÖLÜMÜN YERİNE GELDİ: "Nasıl ölçüyoruz"
      (`Yontem.tsx`) ve "Kurulumdan ilk ölçüme, dört adım" (`anlat/Surec.tsx`)
      09-19'da sayfadan çıkarıldı. Dört adım anlatımı burada yaşıyor, yani
      bilgi kaybolmadı, yeri değişti. İkisini geri açarsan burada TEKRAR olur;
      önce hangisinin kalacağına karar ver.

   ⚠️ METİNLER KULLANICININ BRIEF'İNDEN BİREBİR. Cümleleri "iyileştirmek" için
      yeniden yazma; anahtar kelimeler (yapay zeka görünürlüğü, GEO, AI SEO,
      marka anılma, kaynak gösterimi, sorgu/prompt kapsaması) bilerek geçiyor.

   ⚠️ BAŞLIK HİYERARŞİSİ: sayfada tek `h1` hero'da. Buradaki dört başlık `h2`,
      panel adımları `h3`. Sırayı bozma; `h3`ü `h2` yaparsan sayfanın anahat
      yapısı düzleşir ve AI motorlarının bölüm çıkarımı bozulur.

   ⚠️ ZEMİN: bölüm kendi zeminini vermiyor, gövde rengini kullanıyor. Üstündeki
      `Anlat` bloğu koyu (`anlat-gece`) bitiyor; buraya zemin verirsen iki
      koyu yüzey arasında kenar çizgisi oluşur. */

type Satir = { olcut: string; seo: string; geo: string };

/* ⚠️ TABLO SATIRLARI BRIEF'TEKİ SIRAYLA. "Ölçüm" satırı sonda, bilerek:
   okuyucu önce amacı ve ortamı öğreniyor, en sonda neyin sayıldığını. */
const KARSILASTIRMA: Satir[] = [
  {
    olcut: "Temel amaç",
    seo: "Arama sonuçlarında organik görünürlüğü artırmak",
    geo: "Yapay zekâ tarafından oluşturulan cevaplarda görünürlüğü artırmak",
  },
  {
    olcut: "Ana ortam",
    seo: "Google ve diğer klasik arama motorları",
    geo: "ChatGPT, Gemini, Perplexity, Grok ve diğerleri",
  },
  {
    olcut: "Kullanıcı deneyimi",
    seo: "Sonuç listeleri ve web sayfaları",
    geo: "Yapay zekânın doğrudan oluşturduğu cevaplar",
  },
  {
    olcut: "Odak noktası",
    seo: "Sayfa, içerik, teknik yapı, bağlantılar ve arama niyeti",
    geo: "İçeriğin yapay zekâ tarafından anlaşılması, ilişkilendirilmesi ve cevaplarda kullanılabilmesi",
  },
  {
    olcut: "Ölçüm",
    seo: "Sıralama, organik trafik, tıklama, görünürlük",
    geo: "Görünürlük, marka anılma, kaynak gösterimi, sorgu ve prompt kapsaması",
  },
];

/* ⚠️ DÖRT ADIM: kaldırılan `Surec` bölümünün işini görüyor ama metinler
   brief'ten, eskisinin kopyası DEĞİL. Numara `<span>` içinde ve `aria-hidden`:
   ekran okuyucuya "1" diye okunması başlığı bozuyordu, sıra zaten `ol`de. */
const ADIMLAR = [
  {
    baslik: "Markanızı tanımlayın",
    metin: "Marka, sektör ve hedef sorgularınızı belirleyin.",
  },
  {
    baslik: "Görünürlüğünüzü ölçün",
    metin:
      "ChatGPT, Gemini ve diğer yapay zekâ motorlarında markanızın görünürlüğünü takip edin.",
  },
  {
    baslik: "Rakiplerinizle karşılaştırın",
    metin:
      "Rakiplerinizin hangi sorgularda öne çıktığını ve aradaki görünürlük farkını görün.",
  },
  {
    baslik: "Sonuçları analiz edin",
    metin:
      "Verileri inceleyerek görünürlüğünüzü artırmanız gereken alanları ve öncelikli fırsatları keşfedin.",
  },
];

const H2 =
  "font-display text-bolum leading-[1.15] font-semibold tracking-[-0.025em] text-balance text-t1";
const GOVDE = "mt-5 max-w-[68ch] text-base leading-relaxed text-t2";

export function GeoAnlatim() {
  return (
    <>
      {/* ——— 1) GELENEKSEL SEO'NUN ÖTESİNE GEÇİN ——— */}
      <section id="neden-geo" aria-labelledby="neden-geo-baslik" className="band">
        <div className="wrap">
          <Reveal>
            <RevealItem>
              <p className="lab">Geleneksel SEO&rsquo;nun ötesine geçin</p>
            </RevealItem>
            <RevealItem>
              <h2 id="neden-geo-baslik" className={`${H2} mt-4`}>
                Google&rsquo;da görünür olmak artık tek başına yeterli değil
              </h2>
            </RevealItem>
            <RevealItem>
              <p className={GOVDE}>
                Kullanıcılar artık bir ürün veya hizmet ararken yalnızca Google sonuçlarına
                değil; ChatGPT, Gemini, Grok ve diğer yapay zeka motorlarının verdiği
                yanıtlara da bakıyor. Okami, yapay zekâ görünürlüğünüzü ölçerek hangi
                sorularda öne çıktığınızı, nerelerde geride kaldığınızı ve görünürlüğünüzü
                artırmak için hangi adımlara öncelik vermeniz gerektiğini gösterir.
              </p>
            </RevealItem>
          </Reveal>
        </div>
      </section>

      {/* ——— 2) GEO VE AI SEO İLE TANIŞIN ——— */}
      <section id="geo-nedir" aria-labelledby="geo-nedir-baslik" className="band">
        <div className="wrap">
          <Reveal>
            <RevealItem>
              <p className="lab">GEO ve AI SEO ile tanışın</p>
            </RevealItem>
            {/* ⚠️⚠️ BAŞLIK 09-20'DE DEĞİŞTİ (PDF çalışması). Kullanıcı bu bölüme
                "AI SEO (GEO) nedir?" başlıklı bir yazı istedi ve metnini verdi.
                Eski başlık "GEO ile yapay zekâ aramalarında görünürlüğünüzü
                artırın" idi; bir fayda cümlesiydi, soru değil.
                ⚠️ SORU BİÇİMİ BİLEREK: bu başlık `Faq`taki gibi soru-cevap
                   eşleşmesi üretiyor ve AI motorları tam bu kalıbı alıntılıyor
                   (aynı gerekçe blog sayfasındaki `FAQPage` şemasının notunda).
                ⚠️ İKİ PARAGRAF, BİRİ SİLİNMEDİ: ilki kullanıcının yazdığı,
                   günlük dilde ve karşılaştırmalı ("SEO Google'da, AI SEO
                   ChatGPT'de"). İkincisi tanımın resmî hâli ve GEO'nun
                   açılımını taşıyor. Birini atarsan ya sokak dili ya da sözlük
                   tanımı kalır; ikisi birlikte hem anlaşılır hem eksiksiz. */}
            <RevealItem>
              <h2 id="geo-nedir-baslik" className={`${H2} mt-4`}>
                AI SEO (GEO) nedir?
              </h2>
            </RevealItem>
            <RevealItem>
              <p className={GOVDE}>
                AI SEO, geleneksel SEO&rsquo;ya benzer bir işleyişi olan ama farklı amaca
                hizmet eden bir sistemdir. SEO sizin Google gibi arama motorlarında üst
                sıralarda görünmenize olanak sağlarken, AI SEO ChatGPT gibi yapay zeka
                motorlarında görünmenizi sağlar. AI SEO hizmetinden yararlanmıyorsanız
                ChatGPT gibi yapay zeka motorlarına ait sıralamalarda aşağıda olmuyorsunuz,
                görünmüyorsunuz bile.
              </p>
            </RevealItem>
            <RevealItem>
              <p className={`${GOVDE} mt-5`}>
                GEO (Generative Engine Optimization), markaların ChatGPT, Gemini, Google AI
                Overviews ve diğer yapay zeka sistemleri tarafından oluşturulan yanıtlarda
                daha doğru anlaşılmasını, kaynak olarak kullanılmasını ve ilgili sorgularda
                görünür olmasını hedefleyen optimizasyon çalışmalarının bütünüdür.
              </p>
            </RevealItem>
          </Reveal>
        </div>
      </section>

      {/* ——— 3) GEO VE SEO FARKI + TABLO ——— */}
      <section id="geo-seo-farki" aria-labelledby="geo-seo-farki-baslik" className="band">
        <div className="wrap">
          <Reveal>
            <RevealItem>
              <h2 id="geo-seo-farki-baslik" className={H2}>
                GEO ve SEO farkı nedir?
              </h2>
            </RevealItem>
            <RevealItem>
              <p className={GOVDE}>
                SEO, web sitelerinin arama motorlarındaki organik görünürlüğünü artırmaya
                odaklanırken GEO (Generative Engine Optimization), markaların yapay zeka
                tarafından oluşturulan cevaplarda daha görünür ve doğru şekilde temsil
                edilmesine odaklanır. İki yaklaşım birbirinin alternatifi değil, farklı
                arama deneyimlerini kapsayan tamamlayıcı çalışmalardır.
              </p>
            </RevealItem>

            {/* ⚠️⚠️ TABLO DAR EKRANDA KENDİ İÇİNDE KAYIYOR (`overflow-x-auto` +
                `min-w`). Sayfanın gövdesi yatay kaymamalı; üç sütunu 360px'e
                sıkıştırmak yerine tabloyu kaydırmak doğru olan.
                ⚠️ `scope` öznitelikleri SÜS DEĞİL: ilk sütun satır başlığı,
                   üst satır sütun başlığı. Ekran okuyucu hücreyi ancak bunlarla
                   doğru okuyor ve AI motorları tabloyu bunlarla ayrıştırıyor.
                ⚠️ `<caption>` görsel olarak gizli (`sr-only`) ama DURUYOR:
                   tablonun neyi karşılaştırdığını bağlamsız okuyana söyleyen
                   tek şey o. */}
            <RevealItem>
              <div className="mt-10 overflow-x-auto md:mt-12">
                <table className="w-full min-w-[40rem] border-collapse text-left text-sm">
                  <caption className="sr-only">
                    SEO ile GEO arasındaki farkların karşılaştırması
                  </caption>
                  <thead>
                    <tr className="border-b border-line-2">
                      <th scope="col" className="w-[10rem] py-4 pr-4 font-medium text-t3">
                        <span className="sr-only">Ölçüt</span>
                      </th>
                      <th
                        scope="col"
                        className="py-4 pr-6 font-display text-h4 font-semibold tracking-[-0.015em] text-t1"
                      >
                        SEO
                      </th>
                      <th
                        scope="col"
                        className="py-4 font-display text-h4 font-semibold tracking-[-0.015em] text-t1"
                      >
                        GEO
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {KARSILASTIRMA.map((s) => (
                      <tr key={s.olcut} className="border-b border-line-2 align-top">
                        <th
                          scope="row"
                          className="py-5 pr-4 font-medium text-t2"
                        >
                          {s.olcut}
                        </th>
                        <td className="py-5 pr-6 leading-relaxed text-t3">{s.seo}</td>
                        <td className="py-5 leading-relaxed text-t3">{s.geo}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </RevealItem>

            <RevealItem>
              <p className={`${GOVDE} mt-10`}>
                Okami, SEO ve GEO performansınızı tek bir platformda analiz ederek markanızın
                hem arama sonuçlarındaki hem de yapay zekâ yanıtlarındaki görünürlüğünü
                birlikte değerlendirmenizi sağlar.
              </p>
            </RevealItem>
          </Reveal>
        </div>
      </section>

      {/* ——— 4) TEK PANELDEN YÖNETİN (dört adım) ——— */}
      <section id="panel" aria-labelledby="panel-baslik" className="band">
        <div className="wrap">
          <Reveal>
            <RevealItem>
              <h2 id="panel-baslik" className={H2}>
                Yapay zekâ görünürlüğünüzü tek panelden yönetin
              </h2>
            </RevealItem>
            <RevealItem>
              <p className={GOVDE}>
                Okami, markanızın yapay zekâ aramalarındaki görünürlüğünü ölçmenizi,
                rakiplerinizle karşılaştırmanızı ve performansınızı geliştirmeniz gereken
                alanları tek panelden görmenizi sağlar.
              </p>
            </RevealItem>

            {/* 768px ve üstünde 2x2; kalıp `Yontem`in ızgarasıyla aynı aileden
                (o bölüm kaldırıldı ama ölçüsü onaylıydı, tekrar ölçmeye gerek
                kalmasın diye aynı aralıklar kullanıldı). */}
            <RevealItem>
              <ol className="mt-10 md:mt-14 md:grid md:grid-cols-2 md:items-start md:gap-x-8 md:gap-y-10 xl:gap-x-10">
                {ADIMLAR.map((a, i) => (
                  <li
                    key={a.baslik}
                    className="border-t border-line-2 py-5 first:border-0 md:pb-0 md:first:border-t"
                  >
                    <span
                      aria-hidden
                      className="font-display text-sm font-semibold tabular-nums text-t3"
                    >
                      {String(i + 1).padStart(2, "0")}
                    </span>
                    <h3 className="mt-2 font-display text-h4 leading-snug font-semibold tracking-[-0.015em] text-t1">
                      {a.baslik}
                    </h3>
                    <p className="mt-2 text-sm leading-relaxed text-t3 md:max-w-[62ch]">
                      {a.metin}
                    </p>
                  </li>
                ))}
              </ol>
            </RevealItem>
          </Reveal>
        </div>
      </section>
    </>
  );
}
