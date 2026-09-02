import type { Metadata } from "next";
import { YasalSayfa, Madde, Kimlik, Liste, Ogr, V, Bag } from "@/components/ui/YasalSayfa";
import { guncellemeMetni } from "@/lib/sayfa-tarihleri";

export const metadata: Metadata = {
  title: "KVKK Aydınlatma Metni · Okami",
  description:
    "6698 sayılı KVKK uyarınca veri sorumlusu Okami tarafından hazırlanan aydınlatma metni: hangi veriler, hangi amaçla işlenir ve haklarınız nelerdir.",
  alternates: { canonical: "/kvkk" },
};

/* ——— KVKK AYDINLATMA METNİ ———
   ⚠️⚠️ İÇERİK `public/kvkk.html`DEN BİREBİR — tek kelime değiştirilmedi.
      Değişen yalnız kabuk (krem/statik sayfa → landing koyu teması + nav +
      footer) ve tipografi. Gerekçeler `YasalSayfa.tsx`te.

   ⚠️⚠️ 08-07: "1. VERİ SORUMLUSU" MADDESİ EKLENDİ ve eski 1–7 maddeleri 2–8'e
      kaydı. Taşındığında bu belgede veri sorumlusunun kimliği HİÇ YOKTU
      (yalnız "Okami" geçiyordu) — KVKK md.10 kimliği, 6563 s. E-Ticaret K.
      md.3 ayrıca adres/VKN'yi zorunlu kılıyor. Kullanıcı şahıs şirketi; yasal
      kimlik ad soyadı, kayıtlı adres kendi evi (bilinçli karar, `kunye.ts`).
      Bu değişiklikle "son güncelleme" tarihi de 2 Temmuz → 7 Ağustos 2026
      oldu: içerik gerçekten değişti, eski tarihi korumak yanlış olurdu.

   ⚠️ ROTA `/kvkk.html` DEĞİL `/kvkk`. Eski yol `next.config.ts`te KALICI
      (308) yönlendirmeyle buraya bağlandı: o dosyanın `<link rel=canonical>`ı
      kendini gösteriyordu ve `robots: index, follow` idi — yani dizine girmiş
      olabilir, bağlantı kırılamaz. Footer'daki bağlantı da `/kvkk`ya çevrildi.

   ⚠️⚠️ `public/app.js`TE İKİNCİ BİR KVKK METNİ VAR (`renderKvkk()`, ~satır
      1871) ve BU SAYFAYLA AYNI DEĞİL: tarihi "Haziran 2026", içinde
      "[kayıtlı adres — eklenecek]" / "[vergi kimlik no — eklenecek]"
      doldurulmamış alanlar ve farklı bir tedarikçi listesi (Hostinger,
      OpenAI, Google) var. O fonksiyon HİÇBİR ROTADAN ÇAĞRILMIYOR (app.js'in
      yönlendiricisinde yalnız `/sozlesme` var) — yani ölü kod. Yayındaki
      metin `public/kvkk.html` idi, buraya taşınan da o. İki metni
      birleştirmek/temizlemek HUKUK işi, tasarım turunda yapılmadı. */

export default function Kvkk() {
  return (
    <YasalSayfa
      baslik="Kişisel Verilerin Korunması Aydınlatma Metni"
      guncelleme={guncellemeMetni("/kvkk")}
    >
      <p className="text-t2 text-sm leading-relaxed">
        Bu aydınlatma metni, 6698 sayılı Kişisel Verilerin Korunması Kanunu (&quot;KVKK&quot;)
        uyarınca, veri sorumlusu sıfatıyla <V>Okami</V> tarafından kişisel verilerinizin
        işlenmesine ilişkin sizi bilgilendirmek amacıyla hazırlanmıştır.
      </p>

      {/* ⚠️⚠️ NUMARALAR KAYDI: bu madde eklenince eski 1–7, 2–8 oldu. Kaydırma
          bilinçli ve güvenli — belgenin KENDİ madde numaraları dışarıdan
          referans verilmiyor; metnin içindeki "KVKK m.5/2" ve "KVKK m.11"
          KANUN maddeleridir, onlara dokunulmadı.
          ⚠️ Kimlik değerleri `lib/kunye.ts`ten geliyor; buraya elle yazma. */}
      <Madde baslik="1. Veri Sorumlusu">
        <p>
          6698 sayılı Kanun uyarınca kişisel verileriniz, aşağıda kimliğine yer verilen veri
          sorumlusu tarafından işlenmektedir.
        </p>
        <Kimlik />
      </Madde>

      <Madde baslik="2. İşlenen Kişisel Veriler">
        <Liste>
          <Ogr>
            <V>Kimlik ve iletişim:</V> ad soyad, e-posta adresi, telefon numarası
          </Ogr>
          <Ogr>
            <V>Müşteri işlem:</V> şirket adı, web sitesi adresi, sektör bilgisi, hesap ve abonelik
            kayıtları
          </Ogr>
          <Ogr>
            <V>İşlem güvenliği:</V> IP adresi, giriş kayıtları (denetim logları), oturum bilgileri
          </Ogr>
          <Ogr>
            <V>Kullanım verisi:</V> panel içi kullanım ve tarama geçmişi
          </Ogr>
        </Liste>
      </Madde>

      <Madde baslik="3. İşleme Amaçları">
        <Liste>
          <Ogr>
            Hesabınızın oluşturulması ve hizmetin (AI görünürlük ölçümü, raporlama, optimizasyon)
            sunulması
          </Ogr>
          <Ogr>Abonelik ve ödeme süreçlerinin yürütülmesi</Ogr>
          <Ogr>Hesap güvenliğinin sağlanması (giriş koruması, denetim izi)</Ogr>
          <Ogr>
            Hizmete ilişkin bilgilendirme (doğrulama, şifre sıfırlama, haftalık rapor e-postaları)
          </Ogr>
          <Ogr>Yasal yükümlülüklerin yerine getirilmesi</Ogr>
        </Liste>
      </Madde>

      {/* ⚠️⚠️ BAŞLIK VE İLK CÜMLE 08-07 DENETİMİNDE EKLENDİ. Aydınlatma Tebliği
          md.4/1-ç "toplamanın YÖNTEMİ ve hukuki sebebi" ikisini birden asgari
          unsur sayıyor; md.5/i yöntemin (otomatik / kısmen otomatik / otomatik
          olmayan) AÇIKÇA yazılmasını istiyor. Metinde yalnız hukuki sebep
          vardı, yöntem hiçbir maddede geçmiyordu. Cümleyi kaldırma. */}
      <Madde baslik="4. Toplama Yöntemi ve Hukuki Sebepler">
        <p>
          Kişisel verileriniz; internet sitesindeki iletişim formu, hesap oluşturma ve panel
          kullanımı ile e-posta ve telefon yazışmaları aracılığıyla, tamamen veya kısmen otomatik
          yollarla elektronik ortamda toplanmaktadır.
        </p>
        <p>
          Verileriniz KVKK m.5/2 uyarınca; sözleşmenin kurulması ve ifası (b-c), hukuki
          yükümlülüğün yerine getirilmesi (ç) ve meşru menfaat (f) hukuki sebeplerine dayanılarak
          işlenir. Zorunlu olmayan ticari ileti gönderimi yalnızca açık rızanıza bağlıdır ve
          panelden dilediğiniz an kapatılabilir.
        </p>
      </Madde>

      {/* ⚠️⚠️ 08-07 DENETİMİ — BU MADDE TAMAMEN YENİDEN YAZILDI, ESKİ HÂLİNE DÖNME.
          Eski metin tek cümleydi: "barındırma, e-posta gönderimi ve ödeme altyapısı
          hizmeti aldığımız tedarikçilerle ... paylaşılabilir." Üç ayrı kusuru vardı:
            1) Aydınlatma Tebliği md.5/ı "aktarılma amacı ve aktarılacak ALICI GRUPLARI
               belirtilmelidir", md.5/g "genel nitelikte ve muğlak ifadelere yer
               verilmemelidir" diyor — alıcı grubu tanımsızdı, grup başına amaç yoktu.
            2) "YURT DIŞI" kelimesi hiç geçmiyordu. Oysa sunucu Almanya'da (kullanıcı
               08-07'de teyit etti: Hostinger VPS, Frankfurt) ve model sağlayıcılarının
               tamamı yurt dışı — yani TÜM müşteri verisinin barındırılması bile başlı
               başına md.9 aktarımı.
            3) "Sorgularda kişisel verileriniz kullanılmaz" cümlesi ÖLÇÜM tarafı için
               doğru (sorgu üreteci prompt'una tenant adı girmiyor) ama İÇERİK ANALİZİ
               tarafı için yanıltıcı: aynı sağlayıcılara sitenin ham metni gidiyor ve
               TR KOBİ sitelerinde bu metin tipik olarak ad-soyad, telefon, adres
               içeriyor. Tebliğ md.5/j "eksik, yanıltıcı ve yanlış bilgilere yer
               verilmemelidir" diyor. Cümle daraltıldı, kapsamı açıkça sınırlandı.

          ⚠️⚠️ BURADA md.9 DAYANAĞI İDDİA EDİLMİYOR, BİLEREK. "KVKK md.9'a uygun
             olarak aktarılmaktadır" gibi bir cümle bugün YALAN OLURDU: 1/9/2024'ten
             beri açık rıza rutin aktarım için geçerli yol değil, standart sözleşme de
             henüz imzalanmadı. Aydınlatma yükümlülüğü alıcıları ve amaçları BİLDİRMEYİ
             istiyor; hukuki mekanizmayı kurmak ayrı bir iş (Kurul'a 5 iş günü içinde
             bildirim dahil). Mekanizma kurulduğunda bu maddeye o cümle eklenebilir —
             ÖNCE KURULMADAN EKLEME.

          ⚠️ validator.pizza satırı, kodun BUGÜNKÜ hâlini anlatıyor: kayıt ve iletişim
             formunda kullanıcının TAM e-posta adresi bu servise URL yolunda gidiyor.
             Kod düzeltilip yalnız alan adı gönderilirse (önbellek zaten alan adı
             bazlı, işlev kaybı yok) bu satır metinden çıkabilir. */}
      <Madde baslik="5. Aktarım ve Yurt Dışına Aktarım">
        <p>
          Kişisel verileriniz, hizmetin sunulabilmesi için aşağıdaki alıcı gruplarına,
          karşılarında belirtilen amaçlarla aktarılmaktadır:
        </p>
        <Liste>
          <Ogr>
            <V>Barındırma ve altyapı</V>: hesap, panel ve tarama verilerinin saklanması ve
            işlenmesi. Sunucular Hostinger tarafından <V>Almanya (Frankfurt)</V> veri merkezinde
            işletilmekte; veritabanı, önbellek ve yedekler burada tutulmaktadır.{" "}
            <V>(Yurt dışı)</V>
          </Ogr>
          <Ogr>
            <V>E-posta altyapısı</V>: hesap doğrulama, şifre sıfırlama ve rapor e-postalarının
            iletilmesi (Hostinger). <V>(Yurt dışı)</V>
          </Ogr>
          <Ogr>
            <V>Yapay zekâ model sağlayıcıları</V>: görünürlük ölçümü ve içerik analizi (OpenAI,
            Google/Gemini, Anthropic, Perplexity, xAI). <V>(Yurt dışı)</V>
          </Ogr>
          <Ogr>
            <V>Arama ve sıralama veri sağlayıcıları</V>: arama sonuçlarında görünürlüğün ölçülmesi
            (SerpApi, Google Search Console, Google Haritalar). <V>(Yurt dışı)</V>
          </Ogr>
          <Ogr>
            <V>Reklam ve site kullanım ölçümü</V>: reklam performansının ölçülmesi (Google Ads
            dönüşüm ölçümü) ve site kullanımının ölçülmesi (Google Analytics 4).{" "}
            <V>(Yurt dışı)</V>
          </Ogr>
          {/* ⚠️⚠️ META AYRI SATIR, Google'ın yanına eklenmedi (09-02). İki
              sebep: (1) alıcı FARKLI bir tüzel kişi (Meta Platforms Ireland
              Limited) ve Tebliğ md.5/ı alıcı GRUBUNUN belirtilmesini istiyor;
              (2) aktarım YOLU farklı, çünkü Meta'ya veri yalnız tarayıcıdan
              değil SUNUCUMUZDAN da gidiyor (Dönüşüm API'si) ve o kanalda
              hash'lenmiş e-posta ile telefon aktarılıyor. Google satırındaki
              hiçbir kalem bunu anlatmıyor.
              ⚠️ "Hash'lenmiş" ifadesi verinin KİŞİSEL VERİ OLMAKTAN
                 ÇIKTIĞI anlamına gelmez ve metin de öyle demiyor; eşleştirmeye
                 yarayan bir takma addır. Buraya "anonimleştirilmiş" yazma. */}
          <Ogr>
            <V>Meta reklam ölçümü</V>: Facebook ve Instagram reklamlarımızın performansının
            ölçülmesi (Meta Platforms Ireland Limited). Aktarım iki kanaldan yapılır:
            tarayıcınızdaki piksel ve sunucumuzdan gönderilen dönüşüm olayları. İkinci kanalda
            e-posta ve telefon bilginiz <V>SHA-256 ile geri döndürülemez biçimde şifrelenerek</V>{" "}
            aktarılır; IP adresiniz ve tarayıcı bilginiz ham olarak iletilir. Bu aktarımın tamamı{" "}
            <V>açık rızanıza tabidir</V>. <V>(Yurt dışı)</V>
          </Ogr>
          <Ogr>
            <V>E-posta doğrulama servisi</V>: kayıt sırasında tek kullanımlık/geçici e-posta
            kontrolü (validator.pizza). <V>(Yurt dışı)</V>
          </Ogr>
          <Ogr>
            <V>Ödeme altyapısı</V>: abonelik bedelinin tahsili (iyzico). <V>(Yurt içi)</V>
          </Ogr>
        </Liste>
        <p>
          Yukarıdaki alıcıların bir kısmı yurt dışında yerleşiktir; bu nedenle kişisel verileriniz
          yurt dışına aktarılmaktadır.
        </p>
        <p>
          Görünürlük ölçümü için yapay zekâ motorlarına gönderilen sorgular marka ve sektör
          bazlıdır; bu sorgulara hesap sahibinin kimlik ve iletişim bilgileri eklenmez. Buna
          karşılık içerik analizi sırasında sitenizin <V>kamuya açık metni</V> model
          sağlayıcılarına iletilmekte olup, bu metin kişisel veri içerebilir.
        </p>
      </Madde>

      <Madde baslik="6. Saklama Süresi">
        <p>
          Verileriniz hesabınız aktif olduğu sürece ve ilgili mevzuatta öngörülen zamanaşımı
          süreleri boyunca saklanır. Hesabınızı panelden kendiniz silebilirsiniz; silme işleminde
          hesabınıza bağlı veriler kalıcı olarak kaldırılır.
        </p>
      </Madde>

      {/* ⚠️⚠️ 08-07 DENETİMİ: LİSTE EKSİKTİ. Eski metin m.11'in altı bendini
          anlatıyordu; ÜÇÜ YOKTU — (c) işlenme amacını ve amacına uygun
          kullanılıp kullanılmadığını öğrenme, (f) düzeltme/silmenin üçüncü
          kişilere bildirilmesini isteme, (g) MÜNHASIRAN OTOMATİK ANALİZ
          SONUCU ALEYHE SONUCA İTİRAZ. Aydınlatma Tebliği md.4/1-d bunları
          asgari unsur sayıyor.
          ⚠️ (g) BU ÜRÜNDE TESADÜFİ DEĞİL: ürünün kendisi otomatik skorlama ve
             öneri üretiyor. Kısaltma.
          ⚠️ (ç) bendinde "YURT İÇİNDE VEYA YURT DIŞINDA" ibaresi kanunun
             lafzıdır ve eski metinde düşürülmüştü — tam da örtülen konu.
          ⚠️ BAŞVURU KANALLARI: Başvuru Usul ve Esasları Tebliği md.5/1 altı
             kanal sayıyor. Eski metin tek e-postaya indirmişti; üstelik o
             kanalın koşulu var (adresin SİSTEMDE KAYITLI olması), yani
             rastgele bir ziyaretçi için geçerli değil. Kurul başvuru kanalını
             daraltmayı dürüstlük kuralına aykırı bulmuştur (2019/296). */}
      <Madde baslik="7. Haklarınız (KVKK m.11)">
        <p>Kanunun 11. maddesi uyarınca veri sorumlusuna başvurarak;</p>
        <Liste>
          <Ogr>Kişisel verilerinizin işlenip işlenmediğini öğrenme,</Ogr>
          <Ogr>Kişisel verileriniz işlenmişse buna ilişkin bilgi talep etme,</Ogr>
          <Ogr>
            Kişisel verilerinizin işlenme amacını ve bunların amacına uygun kullanılıp
            kullanılmadığını öğrenme,
          </Ogr>
          <Ogr>
            <V>Yurt içinde veya yurt dışında</V> kişisel verilerinizin aktarıldığı üçüncü kişileri
            bilme,
          </Ogr>
          <Ogr>
            Kişisel verilerinizin eksik veya yanlış işlenmiş olması hâlinde bunların düzeltilmesini
            isteme,
          </Ogr>
          <Ogr>
            Kanunun 7. maddesinde öngörülen şartlar çerçevesinde kişisel verilerinizin silinmesini
            veya yok edilmesini isteme,
          </Ogr>
          <Ogr>
            Düzeltme, silme ve yok etme işlemlerinin kişisel verilerinizin aktarıldığı üçüncü
            kişilere bildirilmesini isteme,
          </Ogr>
          <Ogr>
            İşlenen verilerinizin <V>münhasıran otomatik sistemler</V> vasıtasıyla analiz edilmesi
            suretiyle aleyhinize bir sonucun ortaya çıkmasına (örneğin panel içindeki otomatik
            görünürlük skorlaması ve önerilerine) itiraz etme,
          </Ogr>
          <Ogr>
            Kişisel verilerinizin kanuna aykırı olarak işlenmesi sebebiyle zarara uğramanız hâlinde
            zararın giderilmesini talep etme
          </Ogr>
        </Liste>
        <p>haklarına sahipsiniz.</p>

        <p>
          Başvurunuzu; <V>(i)</V> yukarıda 1. maddede belirtilen adrese ıslak imzalı yazılı olarak,{" "}
          <V>(ii)</V> kayıtlı elektronik posta (KEP) adresiniz üzerinden, <V>(iii)</V> güvenli
          elektronik imza veya mobil imza ile, ya da <V>(iv)</V> sistemimizde kayıtlı bulunan
          e-posta adresinizden{" "}
          <Bag href="mailto:info@okamihub.com">info@okamihub.com</Bag>{" "}
          adresine göndererek iletebilirsiniz.
        </p>
        <p>
          Başvurunuzda ad-soyadınızın ve yazılı başvurularda imzanızın, T.C. kimlik numaranızın
          (yabancılar için uyruğu, pasaport numarası veya varsa kimlik numarasının), tebligata esas
          adresinizin, varsa bildirime esas e-posta adresi ile telefon numaranızın ve talep
          konusunun bulunması gerekir. Talebiniz, niteliğine göre en kısa sürede ve{" "}
          <V>en geç otuz gün</V> içinde ücretsiz olarak sonuçlandırılır; işlemin ayrıca bir
          maliyet gerektirmesi hâlinde Kurulca belirlenen tarifedeki ücret talep edilebilir.
        </p>
      </Madde>

      {/* ⚠️⚠️ 08-07 DENETİMİ — ESKİ CÜMLE YANLIŞTI: "Okami üçüncü taraf
          pazarlama/izleme çerezi kullanmaz." Oysa Google Ads etiketi
          (AW-18344712328) landing'in TÜM rotalarında (layout.tsx), panelde
          (public/app.html) ve BU SAYFANIN KENDİSİNDE yükleniyor; _gcl_au gibi
          çerezler yazıyor. Beyan gerçeğe uyduruldu.

          ⚠️⚠️ METİN DÜZELDİ AMA İHLAL SÜRÜYOR — bunu bilerek kabul ettik.
             Kullanıcı 08-07'de üç seçenekten "şimdilik sadece metni gerçeğe
             uydur"u seçti. Pazarlama çerezi KVKK Çerez Rehberi uyarınca
             yerleştirilmeden ÖNCE açık rıza ister; sitede çerez bandı, tercih
             paneli ve gtag Consent Mode'un üçü de yok. Bu yüzden buraya
             "yalnızca açık rızanızla yerleştirilir" YAZILMADI — o cümle bugün
             yalan olurdu. Rıza kapısı kurulduğunda hem bu madde güncellenmeli
             hem de varsayılan `denied` ile Consent Mode kurulmalı. */}
      {/* ⚠️⚠️ 08-07 İKİNCİ TUR: ÇEREZ RIZA KAPISI KURULDU, METİN GÜNCELLENDİ.
          Bu maddenin bir önceki hâli "etiket kullanılıyor" diyordu ama rıza
          alınmadığı için "yalnızca açık rızanızla" YAZILAMIYORDU. Artık
          yazılabiliyor ÇÜNKÜ KODDA GERÇEKTEN ÖYLE: `public/cerez.js` rıza
          gelene kadar gtag.js'i hiç yüklemiyor.
          ⚠️ ÖLÇÜLDÜ: rıza öncesi üçüncü taraf isteği 0, çerez 0, localStorage 0.
             Kodu değiştirirsen ÖNCE bu ölçümü tekrarla, sonra metne dokun.
          ⚠️ Ayrıntılı çerez tablosu AYRI sayfada (/cerezler) olmak zorunda;
             Çerez Rehberi gizlilik metnine gömmeyi yeterli saymıyor. */}
      <Madde baslik="8. Çerezler ve Yerel Depolama">
        <p>
          Hizmetin çalışması için zorunlu yerel depolama kayıtları tutulur (tema tercihi, oturum
          anahtarı).
        </p>
        {/* KRİTİK: 08-15 DENETİMİ: "tercihinizi belirtmeden ne çerez yazılır ne de
            Google'a herhangi bir istek gönderilir" cümlesi ödeme onay sayfası
            eklendikten sonra gerçeğe aykırı hâle geldi. `public/tesekkur.html`
            cerez.js'i bilerek yüklemiyor; kararı olmayan kullanıcı oraya
            düştüğünde consent varsayılanı granted yazılıyor, yani hem
            googletagmanager'a istek gidiyor hem _gcl_au yazılabiliyor.
            İstisna cümlesi /cerezler ve /gizlilik ile AYNI olguyu anlatıyor;
            üçü birlikte güncellenmeli. Bağı `test/yasal-cerez-istisnasi.test.js`
            tutuyor: tesekkur.html cerez.js yüklemediği sürece üç sayfa da bu
            istisnayı taşımak zorunda. */}
        <p>
          Bunun yanında, reklam performansımızı ölçmek amacıyla sitemizde{" "}
          <V>Google Ads dönüşüm ölçüm etiketi</V>, site kullanımını ölçmek amacıyla da{" "}
          <V>Google Analytics 4</V> kullanılmaktadır. Bu etiketlerin yerleştirdiği
          çerezler (örneğin <V>_gcl_au</V> ve <V>_ga</V>) <V>yalnızca açık rızanızla</V> cihazınıza kaydedilir;
          tercihinizi belirtmediğiniz sürece çerez yazılmaz, reklam kimliğiniz ve kullanım
          veriniz işlenmez. Etiketler ise sayfa açılırken <V>rızadan bağımsız yüklenir</V> ve bu
          sırada Google&rsquo;a IP adresinizi, tarayıcı bilginizi ve görüntülediğiniz sayfanın
          adresini içeren bir istek gider; bu, açık rızanız olmadan gerçekleşen bir yurt dışı
          aktarımıdır. Ödeme onay sayfasında ayrıca dönüşüm ölçümü tercihinizden bağımsız
          çalışır. Reklam tercihiniz kapalıysa etiket çerezsiz çalışır ve cihazınıza reklam
          çerezi yazılmaz. Sağlayıcı Google Ireland Limited ve Google LLC olup,
          bu kapsamdaki veriler yurt dışına aktarılmaktadır.
        </p>
        {/* ⚠️⚠️ META AYRI PARAGRAF (09-02) ÇÜNKÜ ÜÇ NOKTADA GOOGLE'DAN AYRILIYOR
            ve üçü de kodun birebir karşılığı:
              1. Rıza yokken piksel HİÇBİR olay göndermiyor. Google'ın "çerezsiz
                 sinyal" ara kipinin Meta'da karşılığı yok
                 (`public/cerez.js` -> `fbq('consent','revoke')`).
              2. Ölçüm ayrıca SUNUCUDAN yapılıyor ve orada hash'lenmiş e-posta
                 ile telefon aktarılıyor (`services/attribution/metaCapi.js`).
                 Bu, çerez meselesinden AYRI bir aktarım ve söylenmezse madde
                 eksik kalır.
              3. Ödeme onay sayfası istisnası Meta'yı KAPSAMIYOR
                 (`metaCapi.rizaVarMi` orada da kapıyı kapatıyor).
            ⚠️ Bu paragrafı üstteki Google paragrafıyla BİRLEŞTİRME: birleşince
               üç fark da kaybolur ve metin uygulamadan geniş olur. */}
        <p>
          Ayrıca Facebook ve Instagram reklamlarımızın performansını ölçmek amacıyla{" "}
          <V>Meta pikseli</V> ve <V>Meta Dönüşüm API&rsquo;si</V> kullanılmaktadır. Piksel
          dosyası sayfa açılırken indirilir ve bu sırada Meta&rsquo;ya IP adresinizi, tarayıcı
          bilginizi ve sayfa adresini içeren bir istek gider; bu, açık rızanız olmadan
          gerçekleşen bir yurt dışı aktarımıdır. Buna karşılık{" "}
          <V>rıza vermediğiniz sürece piksel hiçbir olay göndermez</V> ve cihazınıza{" "}
          <V>_fbp</V> ile <V>_fbc</V> çerezleri yazılmaz. Ölçüm ayrıca sunucumuz üzerinden de
          yapılır: iletişim formu gönderimi, kayıt, ödeme başlatma ve satın alma olayları
          sunucumuzdan Meta&rsquo;ya iletilir; bu kanalda e-posta ve telefon bilginiz{" "}
          <V>SHA-256 ile geri döndürülemez biçimde şifrelenerek</V>, IP adresiniz ve tarayıcı
          bilginiz ise ham olarak aktarılır. Sunucu kanalı da{" "}
          <V>açık rızanıza tabidir</V> ve <V>ödeme onay sayfası istisnası Meta bakımından
          geçerli değildir</V>: reklam tercihiniz kapalıyken satın alma dahil hiçbir olay
          gönderilmez. Panele giriş yaptığınızda Meta pikseli hiç yüklenmez. Sağlayıcı{" "}
          Meta Platforms Ireland Limited olup, bu kapsamdaki veriler yurt dışına
          aktarılmaktadır.
        </p>
        <p>
          Rıza vermemeniz siteyi kullanmanıza engel değildir. Tercihinizi dilediğiniz zaman
          değiştirebilir, verdiğiniz rızayı geri çekebilirsiniz. Kullanılan çerezlerin adı, amacı,
          türü ve saklama süresini içeren tam liste{" "}
          <Bag href="/cerezler">Çerez Aydınlatma Metnindedir</Bag>.
        </p>
      </Madde>
    </YasalSayfa>
  );
}
