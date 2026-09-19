"use client";

import { useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { SectionHead, Reveal, RevealItem } from "@/components/ui/Reveal";
import { ArrowRight, ChevronDown } from "@/components/ui/Icons";
import { ease } from "@/lib/motion";

/* ⚠️ DÜZEN: 12'li gridde 4+8 İKİ SÜTUN — solda sabitlenmiş başlık, sağda
   sorular. Bir ara tam genişliğe çevrilmişti, kullanıcı geri istedi
   ("layout eskisi gibi olsun sadece küçülsün").

   ⚠️ TİPOGRAFİ FİYAT BÖLÜMÜNDEKİ KARŞILAŞTIRMA TABLOSUNDAN ALINDI — kullanıcı
      "yazı tipleri falan üsteki gibi olsun, özellikler kısmındaki gibi" dedi.
      Tablodaki karşılıkları birebir:
        tablo `text-sm`                     → cevap `text-sm`, soru `0,95rem`
          (soru bir tık büyük: kullanıcı önce tabloyla eşitlenmesini, sonra
           "birazcık büyüt" dedi. 14 → 15,2px. Cevap 14'te KALIYOR, yoksa
           hiyerarşi yine düzleşiyor.)
        satır rengi `text-t2`               → soru da `text-t2`
          (kullanıcı tablo satırlarını gösterip "yazı rengi beyaz değil de
           şu renkler ile aynı olsun" dedi. Soru ARTIK `text-t1` DEĞİL.
           ⚠️ Soru ile cevap aynı renkte: ayrım yalnız punto ve ağırlıktan
              geliyor (15,2/500 vs 14/400). Cevabı `text-t3`e düşürüp ayrımı
              güçlendirmeyi denemedim çünkü paragraf için o ton fazla sönük.)
        satır başlığı `font-normal text-t2` → soru `font-medium`, rengi t1
          (kullanıcı "başlıklar bold olsun biraz" dedi: 400 → 500. Cevap
           400'de KALIYOR — ikisi de kalınlaşırsa soru/cevap ayrımı yalnız
           renge kalıyor ve liste okunmuyor.)
        hücre dolgusu `py-3`                → satır dolgusu `py-3.5`
      Soru `text-t1`, cevap `text-t2`: tabloda da birincil/ikincil ayrımı
      renkle yapılıyor, punto ve ağırlıkla değil.
      ⚠️ Soru eskiden `text-h4 font-semibold` (20px) idi. Büyütmeye kalkma:
         iki blok arka arkaya geliyor ve punto farkı ikisini ayrı sistemden
         gelmiş gibi gösteriyordu.
   ⚠️ Ayraç `border-line/60` — tablo da o tonu kullanıyor. */

/* ⚠️⚠️ DÖRT SORUNUN DÖRDÜ DE 08-08'de DEĞİŞTİ (kullanıcı isteği). Eskiler:
   "Uydurma sonuç üretiyor musunuz?", "Kod yazmam gerekiyor mu?", "Sonuçları ne
   kadar sürede görürüm?", "Mevcut SEO çalışmamın yerine mi geçiyor?".
   Yeni set kategoriyi ÖĞRETİYOR (GEO nedir, neden önemli, SEO'dan farkı);
   rakip taraması TR alıcısının hâlâ "GEO nedir" katmanında olduğunu gösterdi.

   ⚠️⚠️ İKİ ŞEY SESSİZCE KAYBOLDU, BİLEREK KAYIT ALTINA ALINIYOR:
     1) DÜRÜSTLÜK TAAHHÜDÜ. "Uydurma sonuç üretiyor musunuz? / Hayır. Tüm
        skorlar gerçek motor yanıtlarına dayanır; doğrulanmamış hiçbir şeyi
        sonuç diye göstermeyiz." Aynı cümle Statement bölümünden de 08-07'de
        çıkarılmıştı. Yani bu cümle artık SİTENİN HİÇBİR YERİNDE YOK, oysa
        ürünün konumlandırmasının çekirdeği o. Geri koyulacak yer burası.
     2) OPERASYONEL CEVAPLAR: kod gerekmiyor (WordPress eklentisi / Cloudflare
        Worker / Edge API) ve süre (~2 dakikada ilk skor). Bunlar satın alma
        önündeki gerçek engellerdi ve artık sayfada cevapsız.
   ⚠️ Beşinci ve altıncı soru olarak ikisini geri eklemek en ucuz çözüm; liste
      dört soruyla sınırlı değil, bölüm uzuyor o kadar.
   2026-09-14: 2) numaralı OPERASYONEL CEVAPLAR /sss'e girdi, bu bölüme
      DEĞİL: lib/sss.ts "Paketler, ödeme ve kurulum" kategorisi (iptal, kart
      bilgisi, sitem yoksa, siteye ne kuruluyor, ilk sonuç süresi, hangi yapay
      zekâlar). Oradaki süre cevabı "2 dakika" DEMİYOR, ölçülen ortanca ~8
      dakika (services/observability/slo.js:62); buraya taşınırsa o cümleyle
      taşı. Bu bölümün dört sorusu değişmedi.

   ⚠️ EM DASH YOK: kullanıcının açık kuralı (08-07). Cevaplarda tire ile cümle
      bölme yasak, virgül/noktalı virgül/iki nokta kullan.
   ⚠️ CEVAPLAR KODDA DOĞRULANDI: yapısal sinyal olarak JSON-LD ve llms.txt
      üretiliyor (Injector), ölçüm motor bazında ve soru bazında yapılıyor.
      Yeni cevap yazarken ürünün yapmadığı bir şeyi anlatma. */
const QA = [
  {
    q: "GEO nedir?",
    a: "GEO, Generative Engine Optimization'ın kısaltması; Türkçesi kabaca üretken arama motoru optimizasyonu. İşi şu: birisi ChatGPT'ye, Gemini'ye ya da Perplexity'ye bir soru sorduğunda gelen cevabın içinde sizin markanızın da geçmesini sağlamak. SEO sizi sonuç listesine sokar, GEO cevabın içine sokar.",
  },
  {
    q: "SEO hâlâ önemli mi?",
    a: "Evet, ve bunu size GEO satan biri söylüyor. İnsanların çoğu hâlâ Google'da arıyor; üstelik yapay zekâ da cevaplarını büyük ölçüde arama sonuçlarından besliyor. SEO'nuz zayıfsa GEO'nuz da zayıf olur. İkisi rakip değil, üst üste biniyor.",
  },
  {
    q: "GEO neden önemli?",
    a: "Çünkü yapay zekâ size ikinci sayfa vermiyor. Google'da onuncu sıradaysanız birileri yine de aşağı inip sizi bulabilir; bir AI cevabında geçmiyorsanız kullanıcı sizi hiç görmüyor ve görmediğini de bilmiyor. Üstelik her motor farklı cevap veriyor: birinde anılıyor olmanız hepsinde anıldığınız anlamına gelmiyor.",
  },
  {
    q: "GEO ile SEO arasındaki fark nedir?",
    a: "Ölçüleri farklı. SEO bir listede yukarı çıkmaya çalışır, başarısı sıralamayla ölçülür. GEO ise cevabın içinde kaynak gösterilmeye çalışır, başarısı kaç motorda ve hangi sorularda anıldığınızla ölçülür. Yöntemleri de kısmen ayrışıyor: SEO'da içerik ve bağlantı ağırlıklıdır, GEO'da makinenin okuyabileceği yapısal işaretler (schema, llms.txt gibi) belirleyici olur.",
  },
  /* ⚠️⚠️ 2026-09-19: LİSTE 4'TEN 11'E ÇIKTI (kullanıcı: "SSS en az 10 soru").
     Yedi sorunun hepsi ürünün GERÇEKTEN yaptığı işi anlatıyor; dosya başındaki
     kural aynen geçerli, yapmadığımız bir şeyi cevaba yazma.
     ⚠️ Yeni cevaplarda anahtar kelimeler bilerek geçiyor (yapay zeka
        görünürlüğü, AI SEO, GEO, marka anılma, kaynak gösterimi, sorgu
        kapsaması, görünürlük skoru), ama cümleler doğal; kelime tıkıştırma.
     ⚠️ SAYI VERMEK SERBEST DEĞİL: "8 motor" doğrulanabilir (EngineLogos.tsx'teki
        liste). Süre, yüzde ve sonuç vaadi YAZMA; ölçüm süresi müşterinin
        sitesine ve motorun o günkü davranışına bağlı. */
  {
    q: "AI SEO ile GEO aynı şey mi?",
    a: "Pratikte aynı işi anlatıyorlar, ikisi de yapay zeka görünürlüğünüzü artırmayı hedefliyor. GEO sektörün akademik tarafından çıkan ad (Generative Engine Optimization), AI SEO ise SEO tarafından gelenlerin aynı işe verdiği ad. Biz ikisini de kullanıyoruz çünkü müşterilerimizin yarısı birini, yarısı diğerini arıyor.",
  },
  {
    q: "Hangi yapay zeka motorlarında ölçüm yapıyorsunuz?",
    a: "Sekiz motor: ChatGPT, Gemini, Perplexity, Claude, Grok, Copilot, Google AI Overviews ve Google AI Mode. Her motor aynı soruya farklı cevap verdiği için ölçüm motor motor tutuluyor; birleşik bir ortalamanın arkasına saklanmıyor. Paketinize göre açık olan motor kümesi değişir, panelde hangilerinin tarandığı yazar.",
  },
  /* ⚠️⚠️ AŞAĞIDAKİ DÖRT CEVAP `Yontem.tsx`TEN TAŞINDI (2026-09-19). O bölüm
     ("Nasıl ölçüyoruz") sayfadan kaldırıldı; metinleri silmek olmazdı, çünkü
     dördü de KODA BAKILARAK yazılmıştı (kaynak satırları `Yontem.tsx`te
     maddelerin üstündeki yorumlarda duruyor, dosya diskte).
     ⚠️ Fiyat bölümünün lede'si "1 ölçümün neyi kapsadığını ... anlattık"
        diyerek buraya bağlanıyor. Bağlantı `#olcum`du, bölüm kalkınca kırıldı
        ve `#sss`e çevrildi. "1 ölçüm ne demek" cevabını buradan çıkarırsan o
        cümleyi de düzelt. */
  {
    q: "Hangi sorular soruluyor?",
    a: "İlk soruları yazılım hazırlar: iş türünüz, anahtar kelimeleriniz ve şehrinize göre, müşterinin öneri ararken soracağı en fazla 5 Türkçe soru; hiçbirinde işletmenizin adı geçmez. Listeyi panelden değiştirip en fazla 8 soruya çıkarabilirsiniz. Siz değiştirmedikçe her taramada aynı sorular sorulur.",
  },
  {
    q: "Her soru kaç kez soruluyor?",
    a: "Her soru, paketinizdeki her yapay zekâya üç kez sorulur; aynı soruya her seferinde aynı cevap gelmiyor. Rakiplerinizi aynı sorularla, her soruyu bir kez sorarak ölçeriz.",
  },
  {
    q: "Görünürlük skoru nasıl hesaplanıyor?",
    a: "Cevapta işletmenizin adı geçiyorsa ya da cevabın gösterdiği kaynaklarda siteniz varsa, o cevapta göründünüz sayılır. Görünürlük skoru, göründüğünüz cevapların bütün cevaplara oranıdır; rakip farkı, skorunuz ile rakiplerinizin ortalama skoru arasındaki farktır. Bir yapay zekâ o taramada cevap veremezse (örneğin sağlayıcı kotası dolduysa) ölçüm yine gösterilir, ama panelde \"eksik\" etiketiyle ve hangi motorun cevap veremediği yazılarak. Karşılaştırma ve trend grafiği ise yalnız bütün motorların cevap verdiği taramalardan hesaplanır: eksik bir ölçümü seriye katmak sahte bir düşüş üretirdi.",
  },
  {
    q: "1 ölçüm ne demek?",
    a: "Fiyat kartlarındaki 1 ölçüm, sorularınızın paketinizdeki bütün yapay zekâlarda bir kez baştan sona taranmasıdır. Sitenizi eklediğinizdeki ilk tarama ve soruları yeniden ürettirmek de bu haktan sayılır; ücretli paketlerdeki haftalık ya da günlük otomatik taramalar sayılmaz.",
  },
  {
    q: "Rakiplerimle karşılaştırma yapabiliyor muyum?",
    a: "Evet. Aynı sorgular rakipleriniz için de ölçülüyor, böylece hangi sorularda onların öne çıktığını ve aradaki görünürlük farkını görüyorsunuz. Bu, yapay zeka görünürlüğünde en hızlı yol gösteren veri: kendi skorunuz tek başına iyi mi kötü mü belli olmuyor, rakibin skoruyla yan yana gelince belli oluyor.",
  },
  {
    q: "Sitemde değişiklik yapmam gerekiyor mu?",
    a: "Ölçüm için hayır, sitenize hiç dokunmadan yapay zeka görünürlüğünüzü ölçebiliriz. Görünürlüğü artırmak için ise evet: eksik yapısal sinyalleri (schema, llms.txt gibi) sitenize eklemek gerekiyor. Bunu WordPress eklentisiyle ya da tek satırlık bir bağlantı koduyla biz yapıyoruz; siteyi baştan kurmanız gerekmiyor.",
  },
  {
    q: "Sonuçları ne kadar sürede görürüm?",
    a: "Ölçümü hemen görürsünüz: sitenizi ekledikten sonraki ilk tarama mevcut durumunuzu çıkarır. Görünürlüğün artması ise motorların sitenizi yeniden okumasına bağlı ve bu süre motordan motora değişiyor. Kimseye \"şu kadar günde şu kadar artar\" demiyoruz; onun yerine yaptığımız değişikliğin öncesini ve sonrasını ölçüp önünüze koyuyoruz.",
  },
  {
    q: "Ölçümü bir kez yaptırmak yeterli mi?",
    a: "Yeterli değil, çünkü ölçtüğünüz şey sabit durmuyor. Motorlar modellerini güncelliyor, rakipleriniz kendi içeriklerini değiştiriyor ve aynı soruya birkaç hafta sonra farklı cevap gelebiliyor. Tek seferlik ölçüm size o günün fotoğrafını verir; ücretli paketlerdeki otomatik taramalar değişimi takip eder.",
  },
];

export function Faq() {
  const [open, setOpen] = useState<number | null>(null);

  return (
    <section className="band bg-deep" id="sss">
      <div className="wrap grid12 items-start">
        <div className="col-span-full lg:sticky lg:top-24 lg:col-span-4 lg:self-start">
          <Reveal>
            {/* ⚠️ Tek satır: eskiden `eyebrow="Sık sorulanlar." title="Kısa cevaplar."`
                idi, kullanıcı "sıkça sorulan sorular olsun bu" dedi. `eyebrow`
                isteğe bağlı, verilmeyince ikinci satır hiç basılmıyor. */}
            <SectionHead title="Sıkça sorulan sorular" />
            <RevealItem>
              {/* ⚠️ `/sss.html` İDİ, `/sss` OLDU (08-08). Eski adres kalıcı
                  yönlendirmeyle yeni sayfaya bağlı, yani kırılmıyordu; ama site
                  içinden yönlendirme sıçraması yaptırmanın anlamı yok.
                  ⚠️ Bu bölüm ANA SAYFADAKİ TANITIM (dört soru); tam liste
                     `/sss` bilgi merkezinde. İkisini birleştirme. */}
              {/* ⚠️ `min-h-11` DOKUNMA HEDEFİ İÇİN, SÜS DEĞİL. 375px denetiminde
                  ölçüldü: bu bağlantı 127×20px idi, WCAG 2.5.8'in 24px eşiğinin
                  altında. Satır içi metin bağlantısı olsa muaf olurdu ama bu
                  `inline-flex`, yani bağımsız bir CTA — muafiyet geçmiyor.
                  ⚠️ Aynı kalıp `RehberSayfasi.tsx`te zaten `min-h-11` taşıyor;
                     burası ve `SssMerkezi.tsx` o kuralı atlamıştı. Yeni bir
                     "devamını gör" bağlantısı eklerken üçüne birden bak. */}
              <a
                href="/sss"
                className="mt-6 inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-t1"
              >
                Tüm soruları gör
                <ArrowRight className="size-4" />
              </a>
            </RevealItem>
          </Reveal>
        </div>

        <div className="col-span-full lg:col-span-8">
          <Reveal className="flex flex-col" stagger={0.05}>
            {QA.map((item, i) => (
              <RevealItem
                key={item.q}
                className="border-b border-line/60 first:border-t first:border-line/60"
              >
                <h3>
                  <button
                    type="button"
                    onClick={() => setOpen(open === i ? null : i)}
                    aria-expanded={open === i}
                    aria-controls={`faq-a-${i}`}
                    className="flex w-full cursor-pointer items-center justify-between gap-4 py-3.5 text-left text-[0.95rem] font-medium text-t2"
                  >
                    {item.q}
                    <motion.span
                      animate={{ rotate: open === i ? 180 : 0 }}
                      transition={ease}
                      /* ⚠️ GRİ, MAVİ DEĞİL (2026-09-13 kullanıcı: "ssslerdeki mavi ya
                         onu değiştir gri falan yap"). Mavi artık yalnız ana eylem
                         rengi; ok bir eylem değil, açılır satırın işareti.
                         `text-t3` bg-deep üstünde ~6:1, simge için 3:1 yeterli. */
                      className="grid shrink-0 text-t3"
                    >
                      <ChevronDown className="size-4" />
                    </motion.span>
                  </button>
                </h3>
                <AnimatePresence initial={false}>
                  {open === i && (
                    <motion.div
                      id={`faq-a-${i}`}
                      initial={{ height: 0, opacity: 0 }}
                      animate={{ height: "auto", opacity: 1 }}
                      exit={{ height: 0, opacity: 0 }}
                      transition={ease}
                      className="overflow-hidden"
                    >
                      <p className="max-w-prose pb-4 text-sm leading-relaxed text-t2">{item.a}</p>
                    </motion.div>
                  )}
                </AnimatePresence>
              </RevealItem>
            ))}
          </Reveal>
        </div>
      </div>
    </section>
  );
}
