import type { Metadata } from "next";
import { YasalSayfa, Madde, Kimlik, V, Bag } from "@/components/ui/YasalSayfa";
import { guncellemeMetni } from "@/lib/sayfa-tarihleri";

export const metadata: Metadata = {
  title: "Kullanım Şartları · Okami",
  description:
    "Okami hizmetinin kullanım şartları: hizmet tanımı, hesap sorumluluğu, ücretlendirme, sorumluluk reddi ve fesih.",
  alternates: { canonical: "/sozlesme" },
};

/* ——— KULLANIM ŞARTLARI ———
   ⚠️⚠️ İÇERİK `public/app.js` → `renderTerms()` (~satır 1884) İÇİNDEN BİREBİR —
      tek kelime değiştirilmedi. Gerekçeler `YasalSayfa.tsx`te.

   ⚠️ ROTA AYNI KALDI (`/sozlesme`), yönlendirmeye gerek yok. `EXPRESS_YOLLARI`
      listesinde hâlâ duruyor ve durması sorun değil: yönlendirmeler
      `afterFiles` altında, dosya sistemi rotası (bu sayfa) önce çalışıyor.
      ⚠️ `renderTerms()` Express'te DURUYOR ama artık ulaşılmaz. Silmedim:
         Caddy'de Next rotası yok, dağıtım kararı verilene kadar tek çalışan
         sürüm o.

   ⚠️⚠️ İKİ İÇERİK TUTARSIZLIĞI TESPİT EDİLDİ, METNE DOKUNULMADI — bunlar
      hukuk/ürün kararı, tasarım turunda düzeltilmez ama kayıt altında olsun:
        (a) TARİH ÇÖZÜLDÜ: madde 1'e kimlik bloğu eklenince içerik gerçekten
            değişti, tarih "Haziran 2026" → 7 Ağustos 2026 oldu (KVKK da aynı
            gün güncellendi, ikisi artık aynı tarihte).
        (b) MADDE 5 SATILAN PAKET ADLARIYLA ÖRTÜŞMÜYOR: "PRO ve AGENCY
            planları Iyzico üzerinden aylık tekrarlayan abonelik olarak tahsil
            edilir" diyor. PRO/AGENCY İÇ KADEME adları (`Plan` enum'u);
            müşterinin satın aldığı paketler Test et / SEO Paketi / SEO + AI SEO
            Paketi / SEO + AI SEO Paketi Pro / Ajans Ortaklığı.
            ⚠️ NOTUN ESKİ İKİ İDDİASI ARTIK YANLIŞTI, DÜZELTİLDİ (2026-08-28):
               (1) "ücretli kademelerde self-servis checkout YOK, CTA `#iletisim`"
                   demişti; bugün üç ücretli kartın CTA'sı `/register?paket=<id>`
                   ve ödeme adımı sihirbazın içinde. `#iletisim`e giden tek kart
                   teklif usulü Ajans Ortaklığı.
               (2) "katalog hâlâ eski PRO/AGENCY fiyatlarında" demişti; katalog
                   08-09'da eşitlendi ve `test/billing-landing-fiyat.test.js`
                   her koşuda `lib/paketler.ts` ile `config/plans.js` tutarını
                   karşılaştırıyor.
            Kalan iş METNİN KENDİSİNDE: madde 5 iç kademe adlarını kullanıyor.
            Hukuk metni olduğu için tasarım turunda değiştirilmedi. */

export default function Sozlesme() {
  return (
    <YasalSayfa baslik="Kullanım Şartları" guncelleme={guncellemeMetni("/sozlesme")}>
      <Madde baslik="1. Taraflar ve Kabul">
        <p>
          Bu şartlar, <V>Okami</V>{" "}
          (&quot;Hizmet Sağlayıcı&quot;) ile hizmeti kullanan siz
          (&quot;Kullanıcı&quot;) arasındadır. Hesap oluşturarak bu şartları kabul etmiş olursunuz.
        </p>
        {/* ⚠️ KİMLİK BLOĞU EKLENDİ, ÜSTTEKİ CÜMLE DEĞİŞTİRİLMEDİ. 6563 s.
            E-Ticaret K. md.3 hizmet sağlayıcının adı/adresi/VKN/iletişimini
            sitede kolayca ulaşılabilir kılmayı zorunlu tutuyor; belgede bu
            bilgiler hiç yoktu. Kaynak cümleyi yeniden yazmak yerine ayrı blok
            olarak eklendi — yasal metinde mevcut ifadeye dokunmamak esas.
            ⚠️ Değerler `lib/kunye.ts`ten. */}
        <Kimlik />
      </Madde>

      <Madde baslik="2. Hizmet Tanımı">
        <p>
          Okami, işletmenizin yapay zekâ motorlarındaki görünürlüğünü ölçen, JSON-LD/llms.txt gibi
          varlıklar üreten ve içerik önerileri sunan bir yazılım hizmetidir.
        </p>
      </Madde>

      <Madde baslik="3. Hesap ve Güvenlik">
        <p>
          Doğru ve güncel bilgi vermekle ve hesap/parola güvenliğinizden yükümlüsünüz. Hesabınız
          altındaki etkinliklerden siz sorumlusunuz.
        </p>
      </Madde>

      <Madde baslik="4. Kabul Edilebilir Kullanım">
        <p>
          Yalnızca sahibi olduğunuz veya analiz için yetkili olduğunuz siteleri tarayın. Hizmeti
          yasa dışı amaçlarla, başkalarının haklarını ihlal edecek veya sistemi kötüye kullanacak
          şekilde kullanmak yasaktır.
        </p>
      </Madde>

      <Madde baslik="5. Ücretlendirme ve Ödeme">
        <p>
          PRO ve AGENCY planları Iyzico üzerinden aylık tekrarlayan abonelik olarak tahsil edilir.
          Her planın site, manuel tarama, rakip ve injector kullanım sınırları vardır. Abonelik
          tahsilatı başarısız olduğunda ücretli plan erişimi durdurulabilir.
        </p>
        {/* ⚠️ ESKİ CÜMLE ("İade talepleri yürürlükteki mevzuat ve hizmetin
            kullanım durumuna göre değerlendirilir") KALDIRILDI: hiçbir şey
            taahhüt etmiyordu ve iyzico üye işyeri koşulu somut iade şartı
            istiyor. Koşullar artık /iade sayfasında, tek kaynak orası. */}
        <p>
          Abonelik iptali, iptalden sonraki erişim süresi ve iade yapılan hâller ayrı bir metinde
          düzenlenmiştir: <Bag href="/iade">İptal ve İade Koşulları</Bag>.
        </p>
      </Madde>

      <Madde baslik="6. Sorumluluk Reddi">
        <p>
          Yapay zekâ motorlarındaki görünürlük; site otoritesi, harici bağlantılar, yorumlar gibi
          bu hizmetin tek başına kontrol edemediği birçok etkene bağlıdır. Bu nedenle belirli bir
          sıralama, atıf veya sonuç <V>garanti edilmez</V>. Hizmet &quot;olduğu gibi&quot; sunulur;
          dolaylı zararlardan Hizmet Sağlayıcı sorumlu tutulamaz.
        </p>
      </Madde>

      <Madde baslik="7. Fikri Mülkiyet">
        <p>
          Yazılım ve markalar Hizmet Sağlayıcıya aittir. Sizin sağladığınız içerik ve siteniz size
          aittir; hizmeti sunmak için gereken sınırlı işleme hakkını bize vermiş olursunuz.
        </p>
      </Madde>

      <Madde baslik="8. Askıya Alma ve Fesih">
        <p>
          Şartların ihlali hâlinde hesabınız askıya alınabilir veya kapatılabilir. Dilediğiniz
          zaman hesabınızı kapatma talebinde bulunabilirsiniz.
        </p>
      </Madde>

      <Madde baslik="9. Uygulanacak Hukuk ve Yetki">
        <p>
          Bu şartlar Türkiye Cumhuriyeti hukukuna tabidir. Uyuşmazlıklarda{" "}
          <V>Okami&apos;nin kayıtlı merkezinin bulunduğu yer</V> mahkemeleri ve icra daireleri
          yetkilidir.
        </p>
      </Madde>

      <Madde baslik="10. İletişim">
        <p>
          Sorularınız için: <Bag href="mailto:info@okamihub.com">info@okamihub.com</Bag>.
        </p>
      </Madde>
    </YasalSayfa>
  );
}
