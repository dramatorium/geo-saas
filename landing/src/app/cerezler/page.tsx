import type { Metadata } from "next";
import { YasalSayfa, Madde, Liste, Ogr, V, Bag } from "@/components/ui/YasalSayfa";
import { guncellemeMetni } from "@/lib/sayfa-tarihleri";
import { CerezTercihiButonu } from "@/components/ui/CerezTercihiButonu";

export const metadata: Metadata = {
  title: "Çerez Aydınlatma Metni · Okami",
  description:
    "Sitemizde hangi çerezler kullanılıyor, hangi amaçla, ne kadar süreyle ve tercihlerinizi nasıl değiştirebilirsiniz.",
  alternates: { canonical: "/cerezler" },
};

/* ——— ÇEREZ AYDINLATMA METNİ ———
   ⚠️⚠️ BU SAYFA AYRI OLMAK ZORUNDA, KVKK metninin içine gömülemez.
      KVKK Çerez Uygulamaları Hakkında Rehber (Yayın No: 69, Temmuz 2025):
      "Karmaşık ve çok konulu bir Gizlilik Bildirimi'nin varlığı aydınlatma
      yükümlülüğünün yerine getirildiği anlamına gelmez." Çerez bandındaki ve
      tercih panelindeki bağlantı buraya bakıyor; kaldırırsan rıza akışı
      aydınlatmasız kalır.

   ⚠️ BÖLÜM SIRASI REHBERİN EK-4 ŞABLONUNDAN: dayanak, amaç, tercih değiştirme,
      çerez çeşitleri, çerez tablosu, haklar ve başvuru. Sırayı bozma.

   ⚠️⚠️ TABLO SÜTUNLARI EK-4'TEKİ DÖRTLÜ: Çerezin İsmi, Amacı, Tipi, Saklama
      Süresi. Süre ZORUNLU ve gün cinsinden somut. Rehberin örnek tablosunda
      "yurt dışına aktarım" ayrı sütun DEĞİL, o yüzden burada da amaç metnine
      yedirildi; ama yurt dışı unsuru ayrı bir yükümlülük, KVKK metninin 5.
      maddesinde alıcı grubu olarak duruyor.

   ⚠️⚠️ TABLODAKİ DEĞERLER ÖLÇÜLDÜ, TAHMİN DEĞİL: temiz profilde sayfa açılıp
      yazılan çerezler ve ömürleri okundu (_gcl_au 90 gün, test_cookie oturum).
      Çerez seti değişirse ÖNCE yeniden ölç, sonra buraya yaz.

   ⚠️ Depolama anahtarlarının adları koddan alındı: geo_theme (tema),
      geo_token / geo_refresh / geo_role (oturum, yalnız panelde),
      okami_cerez (rıza tercihi). Ad değişirse burası da değişmeli. */

type Satir = { ad: string; amac: string; tip: string; sure: string };

const CEREZLER: Satir[] = [
  {
    ad: "okami_cerez",
    amac: "Çerez tercihinizi saklar, böylece her ziyarette tekrar sorulmazsınız.",
    tip: "Zorunlu, birinci taraf",
    sure: "365 gün",
  },
  {
    ad: "geo_theme",
    amac: "Seçtiğiniz açık veya koyu tema tercihini hatırlar.",
    tip: "Zorunlu, birinci taraf (yerel depolama)",
    sure: "Siz silene kadar",
  },
  {
    ad: "geo_token, geo_refresh, geo_role",
    amac:
      "Panele giriş yaptığınızda oturumunuzu sürdürür ve yetkinizi belirler. Yalnızca giriş yapan kullanıcılarda oluşur.",
    tip: "Zorunlu, birinci taraf (yerel depolama)",
    sure: "Çıkış yapana kadar",
  },
  {
    ad: "_gcl_au",
    amac:
      "Google Ads reklamlarımızın hangi ziyaretle sonuçlandığını ölçer. Yalnızca açık rızanızla yerleştirilir; rıza vermediğiniz sürece ödeme onay sayfası dâhil hiçbir sayfada etiket yüklenmez ve Google'a istek gönderilmez. Sağlayıcı Google Ireland Limited ve Google LLC olup veriler yurt dışına aktarılır.",
    tip: "Reklam ve pazarlama, birinci taraf",
    sure: "90 gün",
  },
  {
    ad: "test_cookie",
    amac:
      "Tarayıcınızın çerez desteklediğini sınar. Yalnızca açık rızanızla yerleştirilir; rıza vermediğiniz sürece ödeme onay sayfası dâhil hiçbir sayfada etiket yüklenmez. Sağlayıcı Google, alan adı doubleclick.net.",
    tip: "Reklam ve pazarlama, üçüncü taraf",
    sure: "Oturum süresince",
  },
  {
    ad: "_gcl_ls",
    amac:
      "Google Ads ölçümünün tıklama bilgisini tarayıcınızda tutar. Yalnızca açık rızanızla oluşur; rıza vermediğiniz sürece ödeme onay sayfası dâhil hiçbir sayfada etiket yüklenmez ve kayıt yazılmaz.",
    tip: "Reklam ve pazarlama, birinci taraf (yerel depolama)",
    sure: "Rızanızı geri çekene kadar",
  },
  /* ⚠️ GA4 (08-15). Bu iki satır eklenmeden Google Analytics kurulamaz: 3. madde
     "analitik çerez kullanılmamaktadır" diyordu ve tablo da onu doğruluyordu.
     Etiket eklenip metin güncellenmezse yasal metin yalan olur. */
  {
    ad: "_ga",
    amac:
      "Google Analytics 4 ile site kullanımını ölçer: ziyaretçiyi ayırt eden rastgele bir kimlik tutar, hangi sayfaların görüntülendiğini ve ziyaretin nereden geldiğini anlamamızı sağlar. Yalnızca açık rızanızla yerleştirilir; reklam ve ölçüm tercihi tek anahtarda toplanmıştır.",
    tip: "Ölçüm ve analiz, birinci taraf",
    sure: "2 yıl",
  },
  {
    ad: "_ga_CE74RCJY83",
    amac:
      "Google Analytics 4 oturum durumunu tutar (ölçüm kimliğine özel). Yalnızca açık rızanızla yerleştirilir.",
    tip: "Ölçüm ve analiz, birinci taraf",
    sure: "2 yıl",
  },
  /* ⚠️⚠️ META (09-02). Bu iki satır eklenmeden Meta pikseli kurulamaz: tablo
     alıcı olarak yalnız Google'ı sayıyordu ve Meta'yı eklemek metni yalan
     yapardı. `public/cerez.js` -> `SURUM` de aynı gün 2'den 3'e çıktı, çünkü
     2. sürümde rıza veren kullanıcı YALNIZ Google'a aktarımı onaylamıştı.
     ⚠️ İki çerez de BİRİNCİ TARAF (bizim alan adımıza yazılıyor), üçüncü taraf
        değil. Piksel `connect.facebook.net`ten iniyor ama çerezi kendi
        alan adımızda oluşturuyor; tabloda "üçüncü taraf" yazmak yanlış olurdu.
     ⚠️ 09-19: "Ödeme onay sayfası istisnası" diye bir şey ARTIK YOK; o sayfadaki
        koşulsuz Google etiketi kaldırıldı. Meta kanalı zaten hep rızaya tabiydi
        (gerekçe `services/attribution/metaCapi.js` -> `rizaVarMi`). */
  {
    ad: "_fbp",
    amac:
      "Meta (Facebook, Instagram) reklamlarımızın hangi ziyaretle sonuçlandığını ölçer; tarayıcınızı ayırt eden rastgele bir kimlik tutar. Yalnızca açık rızanızla yerleştirilir; rıza vermezseniz piksel hiçbir olay göndermez. Sağlayıcı Meta Platforms Ireland Limited olup veriler yurt dışına aktarılır.",
    tip: "Reklam ve pazarlama, birinci taraf",
    sure: "90 gün",
  },
  {
    ad: "_fbc",
    amac:
      "Meta reklamına tıklayarak geldiyseniz o tıklamanın kimliğini tutar; hangi reklamın sonuç getirdiğini ölçmemizi sağlar. Yalnızca açık rızanızla ve yalnızca reklam bağlantısıyla geldiğinizde oluşur. Sağlayıcı Meta Platforms Ireland Limited olup veriler yurt dışına aktarılır.",
    tip: "Reklam ve pazarlama, birinci taraf",
    sure: "90 gün",
  },
];

export default function Cerezler() {
  return (
    <YasalSayfa baslik="Çerez Aydınlatma Metni" guncelleme={guncellemeMetni("/cerezler")}>
      <p className="text-t2 text-sm leading-relaxed">
        Bu metin, 6698 sayılı Kişisel Verilerin Korunması Kanunu&rsquo;nun 10. maddesi ve
        Aydınlatma Yükümlülüğünün Yerine Getirilmesinde Uyulacak Usul ve Esaslar Hakkında Tebliğ
        uyarınca, veri sorumlusu sıfatıyla <V>Kadirhan Aydın</V> (Okami markasıyla faaliyet
        gösteren şahıs işletmesi) tarafından hazırlanmıştır. Veri sorumlusunun kimlik ve iletişim
        bilgilerinin tamamı <Bag href="/kvkk">KVKK aydınlatma metninin 1. maddesindedir</Bag>.
      </p>

      <Madde baslik="1. Bu metnin amacı">
        <p>
          Çerezler, ziyaret ettiğiniz internet siteleri tarafından tarayıcınıza kaydedilen küçük
          metin dosyalarıdır. Bu metin; sitemizde hangi çerezlerin kullanıldığını, hangi amaçla ve
          ne kadar süreyle saklandığını, kimlerle paylaşıldığını ve tercihlerinizi nasıl
          yönetebileceğinizi açıklamak için hazırlanmıştır.
        </p>
      </Madde>

      <Madde baslik="2. Rızanız ve tercihlerinizi değiştirme">
        {/* ⚠️ BU MADDE RIZA AKIŞININ SÖZLÜ KARŞILIĞI. Kodda gerçekten böyle
            çalışıyor (public/cerez.js): Google etiketi yükleniyor ama
            `consent default` hepsini `denied` başlattığı için rıza gelene
            kadar ÇEREZ YAZILMIYOR ve reklam sinyali gitmiyor. Kodu
            değiştirirsen bu maddeyi de değiştir, yoksa metin yalan olur.
            ⚠️⚠️ 09-19: "RIZA GELENE KADAR ETİKET HİÇ YÜKLENMİYOR" YENİDEN DOĞRU.
            08-15 ile 09-19 arasında kod advanced kipteydi (etiket her sayfada
            yükleniyordu) ve ödeme onay sayfası kendi etiketini koşulsuz
            çağırıyordu; metin o dönemde bunu açıkça söylemek zorundaydı.
            İkisi de kaldırıldı, metin de geri alındı.
            ⚠️ Kodu oynatmadan metni oynatma: `public/cerez.js` -> `basla()` ve
               `public/tesekkur.html` head'i tek gerçek kaynak. */}
        <p>
          Sitenin çalışması için <V>zorunlu</V> olan kayıtlar, hizmeti sunabilmek amacıyla her
          hâlükârda kullanılır ve açık rızaya tabi değildir. Bunların dışındaki{" "}
          <V>reklam, pazarlama ve ölçüm</V> çerezleri ise <V>yalnızca açık rızanızla</V>{" "}
          yerleştirilir: tercihinizi belirtmeden bu çerezler cihazınıza kaydedilmez, reklam
          kimliğiniz ve kullanım veriniz işlenmez. Google etiketinin kendisi de{" "}
          <V>yalnızca açık rızanızdan sonra yüklenir</V>: rıza vermediğiniz sürece
          Google&rsquo;a <V>hiçbir istek gönderilmez</V>, yani IP adresiniz, tarayıcı bilginiz
          ve görüntülediğiniz sayfanın adresi de aktarılmaz. Bu kural{" "}
          <V>ödeme onay sayfası dâhil sitenin tamamında</V> geçerlidir.
        </p>
        {/* ⚠️⚠️ META PARAGRAFI AYRI DURUYOR (09-02) ÇÜNKÜ SUNUCU KANALI VAR.
            Yükleme kapısı 09-19'dan beri Google ile AYNI (rıza yoksa betik hiç
            inmiyor), ama Meta'da ölçüm ayrıca sunucudan da yapılıyor
            (`services/attribution/metaCapi.js`) ve o kanal söylenmezse madde
            eksik kalır. Sunucu kanalı da aynı rızaya bağlı, ödeme onay sayfası
            dahil. Cümleler kodun birebir karşılığı; birini değiştirmeden önce
            kodu değiştir. */}
        <p>
          <V>Meta (Facebook, Instagram) pikseli</V> de aynı kurala tabidir: piksel dosyası{" "}
          <V>yalnızca açık rızanızdan sonra indirilir</V>, rıza vermediğiniz sürece
          Meta&rsquo;ya hiçbir istek gitmez, hiçbir olay gönderilmez ve cihazınıza çerez
          yazılmaz. Meta tarafında ölçüm ayrıca <V>sunucumuz üzerinden</V> de yapılır (Dönüşüm
          API&rsquo;si): form gönderimi, kayıt ve satın alma gibi olaylar sunucumuzdan Meta&rsquo;ya
          iletilir ve e-posta adresiniz gönderilmeden önce geri döndürülemez biçimde şifrelenir.
          Bu kanal da <V>aynı rızaya tabidir</V>; ödeme onay sayfası dahil, reklam tercihiniz
          kapalıyken hiçbir olay gönderilmez. Panelde (giriş yaptıktan sonra) Meta pikseli hiç
          yüklenmez.
        </p>
        <p>
          Rıza vermemeniz siteyi kullanmanıza engel değildir. Tercihinizi dilediğiniz zaman
          değiştirebilir, verdiğiniz rızayı geri çekebilirsiniz. Rızanızı geri çektiğinizde daha
          önce yerleştirilmiş reklam çerezleri tarayıcınızdan silinir.
        </p>
        <CerezTercihiButonu />
      </Madde>

      <Madde baslik="3. Çerez çeşitleri">
        <p>Çerezler üç açıdan sınıflandırılır:</p>
        <Liste>
          <Ogr>
            <V>Saklanma süresine göre:</V> oturum çerezleri tarayıcınızı kapattığınızda silinir;
            kalıcı çerezler belirlenen süre dolana kadar cihazınızda kalır.
          </Ogr>
          <Ogr>
            <V>Tarafına göre:</V> birinci taraf çerezleri doğrudan bu site tarafından, üçüncü taraf
            çerezleri ise hizmet aldığımız kuruluşlar tarafından yerleştirilir.
          </Ogr>
          <Ogr>
            <V>Kullanım amacına göre:</V> sitenin çalışması için zorunlu olanlar ve reklam
            performansını ölçmeye yarayanlar.
          </Ogr>
        </Liste>
        {/* ⚠️⚠️ BU CÜMLE 08-15'TE TERSİNE DÖNDÜ. Eskiden "analitik amaçlı üçüncü
            taraf çerezi (örneğin Google Analytics) kullanılmamaktadır" yazıyordu;
            GA4 kurulduğu gün o cümle YALAN oldu. Metni etiketle birlikte
            değiştirmek zorunlu, ikisi ayrı zamanlarda değişirse sayfa gerçeği
            söylemez. Aynı bağ 4. maddedeki tabloda da var (`_ga`, `_ga_...`). */}
        <p>
          Sitemizde <V>analitik</V> amaçlı çerez kullanılmaktadır: Google Analytics 4
          (ölçüm kimliği <V>G-CE74RCJY83</V>) ile hangi sayfaların görüntülendiğini ve
          ziyaretin nereden geldiğini ölçüyoruz. Bu çerezler yalnızca açık rızanızla
          yerleştirilir; rıza vermediğiniz sürece cihazınıza analitik çerez yazılmaz ve
          ziyaretiniz bir kimliğe bağlanmaz. Ölçüm tercihi reklam tercihiyle aynı anahtarda
          toplanmıştır, yani ikisini birlikte kabul eder ya da birlikte reddedersiniz.
        </p>
      </Madde>

      <Madde baslik="4. Kullanılan çerezler">
        {/* ⚠️ `scroll-x`: tablo dar ekranda kendi içinde kayar, sayfada yatay
            taşma OLMAMALI. Fiyat karşılaştırma tablosuyla aynı desen.
            ⚠️ 08-14 DENETİMİ: 390px'te tablo (min-w 42rem = 672px) kabın
               dışına taşıyor ama BELGE kaymıyor, yani sarmalayıcı gerçekten
               kendi içinde kaydırılabiliyor. Eksik olan tek şey KLAVYE
               erişimiydi: Chrome kaydırılabilir bir div'i kendiliğinden
               odaklanabilir yapmıyor, yani fare/dokunmatik olmayan kullanıcı
               tablonun sağını göremiyordu. `tabIndex` + `role=region` +
               isim bunu kapatıyor (WCAG 2.1.1).
            ⚠️ `role="region"` isimSİZ kullanılmaz; `aria-label` ile birlikte
               durmak zorunda. */}
        <div
          className="scroll-x -mx-1 mt-2"
          tabIndex={0}
          role="region"
          aria-label="Kullanılan çerezler tablosu (yatay kaydırılabilir)"
        >
          <table className="w-full min-w-[42rem] border-collapse text-left text-sm">
            <thead>
              <tr className="border-line border-b">
                {["Çerezin ismi", "Çerezin amacı", "Çerez tipi", "Saklama süresi"].map((b) => (
                  <th key={b} scope="col" className="text-t1 px-2 py-3 font-semibold first:pl-1">
                    {b}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {CEREZLER.map((c) => (
                <tr key={c.ad} className="border-line/60 border-b align-top">
                  <th scope="row" className="text-t1 px-2 py-3 pl-1 font-mono text-[0.78rem] font-normal">
                    {c.ad}
                  </th>
                  <td className="text-t2 px-2 py-3">{c.amac}</td>
                  <td className="text-t2 px-2 py-3 whitespace-nowrap">{c.tip}</td>
                  <td className="text-t2 px-2 py-3 whitespace-nowrap">{c.sure}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Madde>

      <Madde baslik="5. Tarayıcı ayarlarınız">
        <p>
          Sitemizdeki tercih panelinin yanı sıra, tarayıcınızın ayarlarından da çerezleri
          silebilir veya engelleyebilirsiniz. Zorunlu çerezleri engellemeniz hâlinde sitenin bazı
          bölümleri düzgün çalışmayabilir.
        </p>
      </Madde>

      <Madde baslik="6. Haklarınız ve başvuru">
        <p>
          Kişisel verilerinize ilişkin olarak Kanunun 11. maddesinde sayılan haklara sahipsiniz.
          Bu hakların tam listesi ve başvuru kanalları{" "}
          <Bag href="/kvkk">KVKK aydınlatma metninin 7. maddesindedir</Bag>. Başvurularınızı{" "}
          <Bag href="mailto:info@okamihub.com">info@okamihub.com</Bag> adresine iletebilirsiniz.
        </p>
      </Madde>
    </YasalSayfa>
  );
}
