import type { Metadata } from "next";
import { YasalSayfa, Madde, Liste, Ogr, V, Bag } from "@/components/ui/YasalSayfa";
import { guncellemeMetni } from "@/lib/sayfa-tarihleri";

export const metadata: Metadata = {
  title: "Gizlilik Politikası · Okami",
  description:
    "Hangi verileri neden topluyoruz, nasıl koruyoruz ve kontrolü nasıl sizde tutuyoruz.",
  alternates: { canonical: "/gizlilik" },
};

/* ——— GİZLİLİK POLİTİKASI ———
   ⚠️⚠️ İÇERİK `public/gizlilik.html`DEN BİREBİR — tek kelime değiştirilmedi.
      Gerekçeler `YasalSayfa.tsx`te.

   ⚠️ ROTA `/gizlilik.html` DEĞİL `/gizlilik`; eski yol `next.config.ts`te
      kalıcı (308) yönlendirmeyle buraya bağlı (o dosya `index, follow` idi ve
      kendi canonical'ını gösteriyordu, bağlantı kırılamaz).

   ⚠️ Madde başlıkları KAYNAKTAKİ GİBİ NUMARASIZ ve soru cümlesi ("Ne
      topluyoruz?"). KVKK'nınkiler numaralı — ikisini birbirine benzetme,
      farklı belgeler ve numara yasal metinde referanstır. */

export default function Gizlilik() {
  return (
    <YasalSayfa baslik="Gizlilik Politikası" guncelleme={guncellemeMetni("/gizlilik")}>
      <p className="text-t2 text-sm leading-relaxed">
        Okami (&quot;biz&quot;), işletmenizin yapay zeka motorlarındaki görünürlüğünü ölçen ve
        iyileştiren bir hizmettir. Bu politika, hangi verileri neden topladığımızı ve nasıl
        koruduğumuzu açıklar. İlkemiz ürünle aynıdır:{" "}
        <V>ölçemediğimizi söylemeyiz, gerekmeyeni toplamayız.</V>
      </p>

      <Madde baslik="Ne topluyoruz?">
        <Liste>
          <Ogr>
            <V>Hesap bilgileri:</V> ad soyad, e-posta, telefon, şirket adı, web sitesi adresi,
            sektör
          </Ogr>
          <Ogr>
            <V>Hizmet verisi:</V> siteniz için üretilen tarama sonuçları, skorlar ve raporlar
          </Ogr>
          <Ogr>
            <V>Güvenlik kayıtları:</V> IP adresi ve giriş denetim izleri (hesabınızı korumak için)
          </Ogr>
        </Liste>
      </Madde>

      <Madde baslik="Ne için kullanıyoruz?">
        <p>
          Verilerinizi yalnızca hizmeti sunmak (görünürlük ölçümü, raporlar, optimizasyon
          önerileri), hesabınızı güvende tutmak ve sizinle hizmete dair iletişim kurmak için
          kullanırız. <V>Verileriniz üçüncü taraflara satılmaz</V> ve hesap verileriniz reklam
          amacıyla kullanılmaz.
        </p>
        {/* ⚠️⚠️ 08-07 DENETİMİ: ESKİ CÜMLE "reklam amacıyla paylaşılmaz" DİYORDU VE
            YANLIŞTI — sitede Google Ads dönüşüm ölçüm etiketi yüklü ve ziyaretçi
            verisini Google ile paylaşıyor. Ayrım netleştirildi: HESAP verileri
            reklamda kullanılmıyor (bu doğru), ama SİTE ZİYARETİ ölçülüyor.
            ⚠️ İhlal sürüyor (rıza yok) — gerekçe KVKK sayfasının 8. maddesinde. */}
        {/* KRİTİK: 08-15 DENETİMİ: BU PARAGRAF GERÇEĞE AYKIRIYDI. "Rıza vermezseniz
            etiket hiç yüklenmez" cümlesi ödeme onay sayfası (`public/tesekkur.html`)
            eklendikten sonra yanlış hâle geldi: o sayfa cerez.js'i bilerek
            yüklemiyor ve Google etiketini koşulsuz çağırıyor. İstisna cümlesi
            /cerezler sayfasındakiyle (2. madde) AYNI OLGUYU anlatıyor; birini
            değiştirirsen üçünü birden değiştir (gizlilik + kvkk + cerezler).
            Bağı `test/yasal-cerez-istisnasi.test.js` tutuyor. */}
        <p>
          Bunun dışında, sitemizde reklam performansımızı ölçmek amacıyla Google Ads dönüşüm ölçüm
          etiketi ve site kullanımını ölçmek amacıyla Google Analytics 4 kullanılmaktadır; bu
          etiketler site ziyaretine ilişkin verileri Google ile
          paylaşır. <V>Çerez ve kimliğe bağlı işleme yalnızca açık rızanızla olur:</V> rıza
          vermediğiniz sürece cihazınıza çerez yazılmaz ve ziyaretiniz bir kimliğe bağlanmaz.
          Etiketin kendisi ise sayfa açılırken her hâlükârda yüklenir ve bu sırada
          Google&rsquo;a IP adresinizi, tarayıcı bilginizi ve sayfa adresini içeren bir istek
          gider.
          Tek istisna <V>ödeme onay sayfasıdır</V>: satın alma tamamlandığında Google Ads dönüşüm
          etiketi orada rızadan bağımsız yüklenir. Reklam tercihiniz kapalıysa etiket çerezsiz
          çalışır ve cihazınıza reklam çerezi yazılmaz. Kullanılan çerezlerin tam listesi ve tercih
          paneli <Bag href="/cerezler">Çerez Aydınlatma Metnindedir</Bag>.
        </p>
      </Madde>

      <Madde baslik="Nasıl koruyoruz?">
        <Liste>
          <Ogr>
            Tüm trafik TLS ile şifrelenir; parolalar geri döndürülemez şekilde (bcrypt) saklanır
          </Ogr>
          <Ogr>Hassas bağlantı anahtarları veritabanında şifreli tutulur</Ogr>
          <Ogr>
            İki faktörlü doğrulama (2FA) desteklenir; hesap işlemleri denetim loguna yazılır
          </Ogr>
          <Ogr>Giriş denemeleri hız sınırına ve hesap kilidine tabidir</Ogr>
        </Liste>
      </Madde>

      <Madde baslik="Üçüncü taraflar">
        {/* ⚠️⚠️ 08-07 DENETİMİ — YENİDEN YAZILDI. Eski hâli sağlayıcıları
            adlandırmıyor, verinin NEREDE durduğunu söylemiyor ve "yurt dışı"
            kelimesini hiç kullanmıyordu. Kullanıcının sorusu tam da buydu.
            ⚠️ AI cümlesi daraltıldı: ölçüm sorguları için doğru, ama içerik
               analizinde sitenin ham metni sağlayıcılara gidiyor ve o metin
               kişisel veri içerebilir. Eski hâli yanıltıcıydı.
            ⚠️ Aynı liste KVKK metninin 5. maddesinde daha ayrıntılı; ikisi
               ayrışmamalı. */}
        <p>
          Verileriniz (veritabanı, önbellek ve yedekler) <V>Hostinger</V> altyapısında{" "}
          <V>Almanya, Frankfurt</V> veri merkezinde barındırılmaktadır. E-posta gönderimi de aynı
          sağlayıcı üzerinden yapılır. Ödeme altyapısı <V>iyzico</V>&apos;dur (Türkiye).
        </p>
        <p>
          Görünürlük ölçümü ve içerik analizi için yapay zekâ ile arama veri sağlayıcılarını
          kullanıyoruz: <V>OpenAI, Google (Gemini, Search Console, Haritalar), Anthropic,
          Perplexity, xAI</V> ve <V>SerpApi</V>. Motorlara gönderilen ölçüm sorguları marka ve
          sektör bazlıdır; bu sorgulara kimlik ve iletişim bilgileriniz eklenmez. Buna karşılık
          içerik analizinde sitenizin kamuya açık metni sağlayıcılara iletilir ve bu metin kişisel
          veri içerebilir.
        </p>
        <p>
          Bu sağlayıcıların büyük kısmı yurt dışında yerleşiktir; dolayısıyla verileriniz{" "}
          <V>yurt dışına aktarılmaktadır</V>. Alıcı grupları ve aktarım amaçlarının tam listesi{" "}
          <Bag href="/kvkk">KVKK aydınlatma metninin 5. maddesindedir</Bag>.
        </p>
      </Madde>

      <Madde baslik="Kontrol sizde">
        <p>
          E-posta bildirim tercihlerinizi panelden yönetebilir, hesabınızı ve bağlı tüm verileri
          istediğiniz an kendiniz silebilirsiniz. KVKK kapsamındaki haklarınız için{" "}
          <Bag href="/kvkk">aydınlatma metnine</Bag> bakın veya{" "}
          <Bag href="mailto:info@okamihub.com">info@okamihub.com</Bag>
          &apos;a yazın.
        </p>
      </Madde>
    </YasalSayfa>
  );
}
