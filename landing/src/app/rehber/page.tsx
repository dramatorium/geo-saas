import type { Metadata } from "next";
import Link from "next/link";
import { YaziSayfasi } from "@/components/ui/YaziSayfasi";

export const metadata: Metadata = {
  title: "Kullanım rehberi · Okami",
  description:
    "Okami'yi en verimli kullanmanız için kısa kılavuz: kavramlar, kurulum ve haftalık döngü.",
  /* ⚠️⚠️ CANONICAL BURADA OLMAK ZORUNDA. Kök `layout.tsx` `canonical: "/"`
     taşıyor ve tanımlamayan sayfa onu MİRAS ALIYOR — yani Google'a "bu sayfa
     ana sayfanın kopyası" deniyor. 08-09'da beş sayfada birden ölçüldü
     (`/rehber`, `/blog`, `/basari-hikayeleri`, `/degisiklikler`,
     `/basari-hikayeleri/[dilim]`). Yeni sayfa eklerken ATLAMA. */
  alternates: { canonical: "/rehber" }
};

/* ——— KULLANIM REHBERİ ———
   Kullanıcı isteği (08-07): "rehber sayfası çok eski, onun tasarımını landing
   pagedeki gibi yapalım, navbar footer eklemeyi unutma."

   ⚠️⚠️ İÇERİK ESKİ SAYFADAN BİREBİR TAŞINDI, YENİDEN YAZILMADI.
      Kaynak: `public/app.js` → `renderGuide()` (~satır 1792). Metinler ürünün
      gerçek davranışını anlatıyor (site bağlantısı kurulumu, tarama akışı, plan
      sınırları); "tasarım tazeleme" turunda cümle uydurmak dokümanı yalancı
      yapardı. Değişen YALNIZ kabuk ve tipografi.

   ⚠️⚠️ ROTA TAŞINDI: `/rehber` artık Next'te. `next.config.ts`'teki
      `EXPRESS_YOLLARI` listesinde HÂLÂ duruyor ve DURMASI SORUN DEĞİL:
      yönlendirmeler `afterFiles` altında, yani dosya sistemi rotaları (bu
      sayfa) önce çalışıyor, yönlendirme hiç tetiklenmiyor. ÖLÇÜLDÜ: 3100'de
      `/rehber` 200 dönüyor ve gelen HTML Next'inki (footer + nav var).
      Listeden çıkarmak da güvenli, ama gerekli değil — `/login` maddesindeki
      nottaki gibi, listede durmak geçişi güvenli kılıyor.
      ⚠️ `renderGuide()` Express'te DURUYOR ama artık ULAŞILMAZ. Silmedim:
         dağıtım topolojisi hâlâ karara bağlı (Caddy'de Next rotası yok), Next
         devreye girmeden önce tek çalışan sürüm o.
      ⚠️ PANELİN İÇİNDEN GELEN BAĞLANTI: `public/app.js:1367` "Kurulum
         rehberi" düğmesi ve `app.html`'deki üç bağlantı buraya bakıyor.
         Eskiden rehber panel kabuğunun İÇİNDE açılıyordu ("← Panele dön"
         bağlantısıyla); artık pazarlama kabuğunda açılıyor. Rehber zaten
         giriş gerektirmeyen bir sayfaydı, ama panel içi bir rehber isteniyorsa
         ayrı bir iş.

   ⚠️ EMOJİLER (🤖 🚀 📊 🔄 🔌 ❓) KALDIRILDI — landing'de hiçbir başlıkta emoji
      yok; "landing gibi olsun" isteğinin doğrudan sonucu. Geri koyma.

   ⚠️ Başlık cümle düzeninde ("Kullanım rehberi"), Başlık Düzeninde değil —
      Blog / Değişiklikler / Başarı hikayeleri ile aynı kalıp.

   ⚠️ NAV + FOOTER `YaziSayfasi` → `AltSayfa` üzerinden geliyor; buraya elle
      ekleme, footer bindirmesi orada kapalı veriliyor (gerekçe AltSayfa.tsx).

   ⚠️⚠️ JSX BOŞLUK TUZAĞI — BU SAYFADA ÜÇ KEZ ISIRDI, YENİ PARAGRAF YAZARKEN BAK.
      Bir etiketin KAPANIŞINDAN sonra gelen metin düğümü BİRDEN FAZLA SATIRA
      yayılıyorsa, JSX o düğümün baştaki boşluğunu siler. Kaynakta boşluk
      görünür ama HTML'de yoktur:
        <V>…Perplexity</V> gibi yapay          →  "…Perplexity</strong>gibi yapay"
        zekâlara soruyor: …
      Kelimeler yapışık çıkar ve gözden kaçar (ölçüldü: SSR çıktısında da
      yapışık). Çözüm: kapanıştan hemen sonra AÇIK `{" "}` koy, metni sonraki
      satırdan başlat. Aynı satırda biten kısa metinlerde sorun yok — tuzak
      yalnız metin sarmalandığında kuruluyor. */

/** Bölüm başlığı + gövde. Kartlar YOK: içerik sayfaları (blog, vakalar) ince
    ayraç çizgisiyle ayrılıyor, rehber de onların kardeşi. */
function Bolum({ baslik, children }: { baslik: string; children: React.ReactNode }) {
  return (
    <section className="border-line/60 border-t pt-8">
      <h2 className="baslik-duz text-h4 text-t1">{baslik}</h2>
      <div className="measure-wide text-t2 mt-4 flex flex-col gap-3 leading-relaxed">
        {children}
      </div>
    </section>
  );
}

/** Numaralı adım. Rakam dairesi aksan renginde — panodaki metrik rakamlarıyla
    aynı ses, sayfadaki tek renk olayı orada kalsın diye gövde nötr. */
function Adim({ n, baslik, children }: { n: number; baslik: string; children: React.ReactNode }) {
  return (
    <div className="flex gap-4">
      <span
        aria-hidden
        className="border-line-2 text-mavi grid size-7 shrink-0 place-items-center rounded-full border text-[0.78rem] font-semibold tabular-nums"
      >
        {n}
      </span>
      <div>
        <p className="text-t1 text-sm font-semibold">{baslik}</p>
        <p className="text-t2 mt-1 text-sm leading-relaxed">{children}</p>
      </div>
    </div>
  );
}

/** Terim — açıklama. Panodaki metrikleri ve SSS'i aynı kalıpla veriyor. */
function Terim({ ad, children }: { ad: string; children: React.ReactNode }) {
  return (
    <div>
      <p className="text-t1 text-sm font-semibold">{ad}</p>
      <p className="text-t2 mt-1 text-sm leading-relaxed">{children}</p>
    </div>
  );
}

/** Satır içi dosya/kod adı. `robots.txt`, `llms.txt` gibi. */
function Kod({ children }: { children: React.ReactNode }) {
  return (
    <code className="text-t1 bg-raise border-line-2 rounded-[5px] border px-1.5 py-0.5 font-mono text-[0.82em]">
      {children}
    </code>
  );
}

const V = ({ children }: { children: React.ReactNode }) => (
  <strong className="text-t1 font-semibold">{children}</strong>
);

export default function Rehber() {
  return (
    <YaziSayfasi
      /* ⚠️ H1 "Kullanım rehberi" İDİ, 08-11'de marka adı eklendi (kullanıcı
         kararı). Sebep: tek başına "kullanım rehberi" hiçbir arama niyetini
         karşılamıyor — kimse öyle aramıyor; "Okami kullanım rehberi" hem
         marka aramasını hem sayfanın ne olduğunu karşılıyor.
         ⚠️ Diğer üç liste sayfasının H1'i BİLEREK OLDUĞU GİBİ BIRAKILDI
            (kullanıcı: "blog blog kalsın, başarı hikayesi başarı hikayesi
            kalsın", değişiklikler de aynı) — sadece bu sayfa değişti.
         ⚠️ `<title>` "Kullanım rehberi · Okami" olarak DURUYOR; H1 ile
            arasında marka tekrarı var ama title zaten şablonun parçası,
            ikisini eşitlemek gerekmiyor. */
      goz="KURULUMDAN İLK ÖLÇÜME"
      baslik="Okami kullanım rehberi"
      ozet="Okami'yi en verimli kullanmanız için kısa kılavuz: kavramlar, kurulum ve haftalık döngü."
      bosluk=""
    >
      <div className="flex flex-col gap-12">
        <Bolum baslik="GEO nedir, neden önemli?">
          <p>
            Müşterileriniz artık her şeyi Google&rsquo;da aramıyor; giderek daha çok{" "}
            <V>ChatGPT, Gemini, Perplexity</V>{" "}
            gibi yapay zekâlara soruyor:
            &ldquo;Rize&rsquo;de en iyi çiçekçi hangisi?&rdquo; gibi.
          </p>
          <p>
            <V>GEO (Generative Engine Optimization)</V>, işletmenizin bu yapay zekâ cevaplarında{" "}
            <V>önerilen / anılan</V> isim olmasıdır. Okami, işletmenizin AI cevaplarında ne kadar
            göründüğünü ölçer ve görünürlüğü artıracak somut adımları verir.
          </p>
        </Bolum>

        <Bolum baslik="3 adımda başlangıç">
          <div className="mt-1 flex flex-col gap-5">
            <Adim n={1} baslik="Site ekleyin">
              Panelden &ldquo;Yeni site ekle&rdquo; ile işletmenizin web sitesini girin; ücretli
              planlarda rakipler de otomatik analiz edilir.
            </Adim>
            <Adim n={2} baslik="Site bağlantısını kurun">
              WordPress eklentisini (veya Cloudflare) kurup panelin verdiği Edge anahtarını girin; sitenize yapay zekâ
              motorlarının okuduğu tanıtım kodları (JSON-LD + llms.txt) eklenir.
            </Adim>
            <Adim n={3} baslik="İlk taramayı başlatın">
              &ldquo;Anılma taraması başlat&rdquo; ile işletmenizin AI cevaplarındaki güncel
              görünürlüğünü ölçün; bu sizin <V>taban (baseline)</V> skorunuzdur.
            </Adim>
          </div>
        </Bolum>

        <Bolum baslik="Panodaki rakamlar ne demek?">
          <div className="mt-1 flex flex-col gap-4">
            <Terim ad="AI görünürlük %">
              Markanızın, test edilen müşteri sorularına verilen AI cevaplarında anılma oranı.
              Yüksek = iyi.
            </Terim>
            <Terim ad="Rakip farkı">
              Sizin görünürlüğünüz ile rakip ortalaması arasındaki fark. Pozitif (+) = öndesiniz.
            </Terim>
            <Terim ad="İçerik örtüşmesi">
              Rakiplerle anlamsal benzerlik; düşük olması içerik <em>boşluğu</em> (fırsat)
              demektir.
            </Terim>
            <Terim ad="Önce / Sonra paneli">
              Kurulumdan önceki taban skorunuzla sonraki skorunuzu, kazanılan ve hâlâ kaybedilen
              sorgularla birlikte gösterir. <V>Ticari değeri budur.</V>
            </Terim>
            {/* ⚠️ BU MADDE ÜRÜNÜN DÜRÜSTLÜK İDDİASI — kısaltma ya da çıkarma.
                Tek bir yüzde vermek yerine aralık vermek, "uydurma sonuç
                üretmiyoruz" konumlandırmasının sayfadaki karşılığı. */}
            <Terim ad="Güven aralığı">
              AI cevapları her seferinde birebir aynı olmaz; skor bir aralıkla verilir ki tek bir
              yanıltıcı yüzdeye aldanmayın.
            </Terim>
          </div>
        </Bolum>

        <Bolum baslik="Haftalık döngü: asıl değer burada">
          <p>GEO &ldquo;kur-unut&rdquo; işi değil, küçük bir döngüdür:</p>
          <div className="mt-2 flex flex-col gap-5">
            <Adim n={1} baslik="Tarayın">
              Güncel görünürlüğü ölçün.
            </Adim>
            <Adim n={2} baslik="Teşhisi okuyun">
              &ldquo;Neden alıntılanmadınız?&rdquo; paneli zayıf sorgularınızı ve nedenlerini
              gösterir.
            </Adim>
            <Adim n={3} baslik="Önerilen 3 içeriği ekleyin">
              Sistem en yüksek etkili 3 somut içerik adımını verir (FAQ, hizmet sayfası vb.).
            </Adim>
            <Adim n={4} baslik="Tekrar tarayın">
              Aynı sorgu setiyle yeniden ölçün; artışı Önce/Sonra panelinde görün.
            </Adim>
          </div>
          <p className="text-t3 mt-2 text-sm">
            Bu döngüyü tekrarladıkça görünürlüğünüz birikerek artar.
          </p>
        </Bolum>

        <Bolum baslik="Site bağlantısı kurulumu">
          <p>
            Site bağlantısı, yapay zekâ botlarının (JavaScript çalıştırmadan bile) gördüğü tanıtım kodlarını sitenize{" "}
            <V>sunucu tarafında</V> ekler:
          </p>
          <div className="mt-1 flex flex-col gap-4">
            <Terim ad="WordPress">
              Site detayındaki <V>Kurulum</V>{" "}
              sekmesinden eklenti .zip&rsquo;ini indirin, kurun,
              panelin verdiği API adresi / Tenant ID / Edge anahtarını girin. Ardından eklentideki{" "}
              <V>&ldquo;Kurulum Doğrulama&rdquo;</V> paneli API, anahtar, <Kod>/llms.txt</Kod>{" "}
              ve JSON-LD&rsquo;nin canlı çalıştığını yeşil/sarı/kırmızı gösterir.
            </Terim>
            <Terim ad="Cloudflare">
              Hazır Cloudflare dosyası ve ayarlarla aynı kodlar sunulur.
            </Terim>
          </div>
          <p className="text-t3 mt-2 text-sm">
            Kurulum değerlerinizi her zaman site detayındaki <V>Kurulum</V> sekmesinde bulursunuz.
          </p>
        </Bolum>

        <Bolum baslik="Sık sorulanlar">
          <div className="mt-1 flex flex-col gap-4">
            <Terim ad="Ne kadar sürede sonuç görürüm?">
              İçerik adımlarını uyguladıktan sonra genelde birkaç tarama içinde (1–2 hafta)
              görünürlükte hareket başlar; AI motorları içeriği zamanla işler.
            </Terim>
            <Terim ad="AI botları sitemi görüyor mu?">
              Bazı siteler farkında olmadan AI tarayıcılarını (GPTBot, ClaudeBot, Google-Extended){" "}
              <Kod>robots.txt</Kod> ile engeller. <Kod>siteniz.com/robots.txt</Kod> dosyanızda bu
              botlar için engel olmadığından emin olun.
            </Terim>
            <Terim ad="llms.txt nedir?">
              Sitenizin AI&rsquo;a yönelik sade bir &ldquo;künye&rdquo; dosyasıdır (
              <Kod>siteniz.com/llms.txt</Kod>); işletmenizi yapay zekânın kolay anlayacağı biçimde
              özetler.
            </Terim>
            <Terim ad="Verilerim güvende mi?">
              Bağlantı sitenizi asla bozmaz (panele erişilemezse kendini devre dışı bırakır) ve yalnızca
              sizin yapılandırdığınız sinyalleri yayınlar.
            </Terim>
          </div>
        </Bolum>

        {/* ⚠️ Eski sayfanın kapanışı "Takıldığınız yerde panelden bize ulaşın.
            Başarılar! 🚀" idi — panel içinde okunduğu için "panelden" diyordu.
            Sayfa artık herkese açık kabukta; kapanış gerçek bir hedefe
            bağlanıyor. */}
        <section className="border-line/60 border-t pt-8">
          <p className="text-t2 text-sm leading-relaxed">
            Takıldığınız bir yer mi var?{" "}
            <Link href="/#iletisim" className="text-t1 font-semibold">
              Bize yazın
            </Link>
            , kurulumu birlikte geçelim.
          </p>
        </section>
      </div>
    </YaziSayfasi>
  );
}
