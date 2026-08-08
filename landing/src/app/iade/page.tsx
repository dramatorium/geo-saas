import type { Metadata } from "next";
import { YasalSayfa, Madde, Liste, Ogr, V, Bag } from "@/components/ui/YasalSayfa";
import { guncellemeMetni } from "@/lib/sayfa-tarihleri";

export const metadata: Metadata = {
  title: "İptal ve İade Koşulları · Okami",
  description:
    "Okami aboneliğini nasıl iptal edersiniz, iptalden sonra erişim ne kadar sürer, hangi durumlarda iade yapılır ve cayma hakkı nasıl işler.",
  alternates: { canonical: "/iade" },
};

/* ——— İPTAL VE İADE KOŞULLARI ———
   ⚠️⚠️ BU SAYFA İYZİCO ÜYE İŞYERİ BAŞVURUSUNUN KOŞULU: "iade şartlarınız web
      sitenizde yer almalıdır." Başvuru incelemesinde siteye giriliyor.
      Footer'daki "İptal ve İade" bağlantısı ve `/sozlesme` madde 5'teki atıf
      buraya bakıyor; sayfayı kaldırırsan ikisi de kırılır ve koşul düşer.

   ⚠️⚠️ POLİTİKA KULLANICI KARARI (2026-08-08), UYDURULMADI. Üç seçenek
      sunuldu (dönem sonuna kadar kullanım / 14 gün koşulsuz iade / gün bazlı
      kısmi iade) ve kullanıcı BİRİNCİSİNİ seçti. Metni değiştirmeden önce
      kullanıcıya sor — burası pazarlama metni değil, taahhüt.

   ⚠️⚠️ CAYMA HAKKI DA KULLANICI KARARI: ödeme ekranında açık rıza alınarak
      cayma hakkının sona ereceği kabul ettiriliyor (Mesafeli Sözleşmeler
      Yönetmeliği md.15/1-ğ, "elektronik ortamda anında ifa edilen hizmetler").
      ⚠️ BU METNİN GEÇERLİ OLMASI İÇİN ONAY KUTUSU CHECKOUT'TA GERÇEKTEN
         BULUNMALI. Rıza alınmadan bu istisnaya dayanılamaz — sayfada yazıyor
         olması tek başına yetmez.

   ⚠️⚠️ BU SAYFADA FİYAT YOK VE OLMAMALI — eski not "rakamlar
      `config/plans.js` ile birebir" diyordu ve YANILTICIYDI: katalog ile
      SİTEDE GÖRÜNEN fiyatlar aynı şey değil. Ayrıntı 2. maddedeki notta.

   ⚠️ SÜRE VAADİ VERİLMEDİ: "3 iş günü içinde hesabınızda" gibi bir cümle
      bankaya bağlı ve tutulamayabilir. Yalnız mevzuattaki üst sınır (14 gün)
      ve "bankanıza bağlı" ifadesi kullanıldı. Somut gün sayısı ekleme. */

export default function Iade() {
  return (
    <YasalSayfa baslik="İptal ve İade Koşulları" guncelleme={guncellemeMetni("/iade")}>
      <p>
        Bu metin, <V>Okami</V> aboneliklerinin nasıl iptal edileceğini, iptalden sonra erişimin ne
        kadar süreceğini ve hangi hâllerde ücret iadesi yapılacağını açıklar. Aboneliğe ilişkin
        diğer koşullar için <Bag href="/sozlesme">Kullanım Şartları</Bag>&apos;na bakabilirsiniz.
      </p>

      <Madde baslik="1. Ücretsiz Kullanım">
        <p>
          Ücretsiz plan için herhangi bir ödeme alınmaz; dolayısıyla iptal ya da iade süreci de
          işlemez. Hesabınızı dilediğiniz zaman kapatabilirsiniz.
        </p>
      </Madde>

      <Madde baslik="2. Abonelik ve Tahsilat">
        {/* ⚠️⚠️ BURAYA FİYAT YAZMA. Önce "PRO ₺2.990/ay, Ajans ₺9.990/ay"
            yazıyordu; rakamlar `config/plans.js`ten alınmıştı ama SİTEDE
            GÖRÜNEN fiyatlar bambaşkaydı (Pricing.tsx: SEO Danışmanlığı
            ₺10.000, Yapay Zeka Danışmanlığı ₺15.000, Kurumsal ₺20.000).
            Yani ticari bir taahhüt sayfası, sayfanın kendisiyle çelişen
            rakamlar ilan ediyordu.
            İade politikası tutardan BAĞIMSIZ — hangi plan, ne kadar, fark
            etmiyor. Fiyatı buraya koymak hiçbir şey kazandırmıyor, kalıcı
            bir sapma kaynağı yaratıyor. Güncel fiyat tek yerde dursun:
            fiyat bölümü. */}
        <p>
          Ücretli planlar <V>aylık tekrarlayan</V> aboneliktir ve ödeme altyapısı olarak{" "}
          <V>iyzico</V> kullanılır. Ücret, her dönem başında kayıtlı kartınızdan otomatik tahsil
          edilir. <V>Taahhüt yoktur.</V> Güncel plan ve tutarlar için{" "}
          <Bag href="/#fiyat">fiyatlandırma bölümüne</Bag> bakabilirsiniz.
        </p>
      </Madde>

      <Madde baslik="3. İptal">
        <Liste>
          <Ogr>
            Aboneliğinizi <V>panelden, istediğiniz an</V> iptal edebilirsiniz; bunun için bizimle
            iletişime geçmeniz gerekmez.
          </Ogr>
          <Ogr>
            İptal, <V>bir sonraki tahsilatı durdurur</V>. Halihazırda ödemesi yapılmış dönem için
            erişiminiz <V>dönem sonuna kadar devam eder</V>.
          </Ogr>
          <Ogr>
            Dönem ortasında iptal ettiğinizde kalan günler için <V>kısmi iade yapılmaz</V>; hizmeti
            dönem sonuna kadar kullanmaya devam edersiniz.
          </Ogr>
        </Liste>
      </Madde>

      <Madde baslik="4. İade Yapılan Durumlar">
        <p>Aşağıdaki hâllerde ödediğiniz tutar tam olarak iade edilir:</p>
        <Liste>
          <Ogr>
            <V>Mükerrer tahsilat</V> — aynı dönem için birden fazla çekim yapılmışsa fazla tutar
            iade edilir.
          </Ogr>
          <Ogr>
            <V>Hatalı tutar</V> — planınızda yazandan farklı bir tutar tahsil edilmişse fark iade
            edilir.
          </Ogr>
          <Ogr>
            <V>Hizmetin sunulamaması</V> — bizden kaynaklanan ve makul sürede giderilemeyen teknik
            bir engel nedeniyle ödediğiniz dönemde hizmete erişemediyseniz, erişemediğiniz döneme
            karşılık gelen tutar iade edilir.
          </Ogr>
        </Liste>
        <p>
          İade, <V>ödemenin yapıldığı karta</V> ve aynı para biriminde yapılır. Talebiniz kabul
          edildikten sonra iade en geç <V>14 gün</V> içinde başlatılır; tutarın hesabınıza
          geçmesi bankanızın süreçlerine bağlıdır.
        </p>
      </Madde>

      <Madde baslik="5. Cayma Hakkı">
        <p>
          Okami, ödemenin ardından <V>anında erişime açılan dijital bir hizmettir</V>. Mesafeli
          Sözleşmeler Yönetmeliği&apos;nin 15/1-(ğ) maddesi uyarınca, elektronik ortamda anında ifa
          edilen hizmetlerde tüketicinin <V>açık onayı</V> alınarak hizmete hemen başlanması
          hâlinde cayma hakkı kullanılamaz.
        </p>
        <p>
          Bu nedenle ödeme adımında, hizmetin hemen başlamasını ve bununla birlikte cayma hakkınızın
          sona ereceğini <V>ayrıca onaylamanız</V> istenir. Bu onayı vermeden abonelik başlatılmaz.
          Onay vermeden önce iptal etmeniz hâlinde herhangi bir ücret tahsil edilmez.
        </p>
        <p>
          Cayma hakkının kullanılamaması, yukarıdaki <V>4. maddede</V> sayılan iade hâllerini
          ortadan kaldırmaz.
        </p>
      </Madde>

      <Madde baslik="6. İade Talebi ve Başvuru">
        <p>
          İade talebinizi <Bag href="mailto:info@okamihub.com">info@okamihub.com</Bag> adresine
          iletebilirsiniz. Başvurunuzda hesabınıza kayıtlı e-posta adresini, ödeme tarihini ve
          talebinizin gerekçesini belirtmeniz süreci hızlandırır. Talepler <V>ücretsizdir</V> ve
          en geç <V>30 gün</V> içinde sonuçlandırılır.
        </p>
        <p>
          Uyuşmazlık hâlinde, parasal sınırlar dâhilinde{" "}
          <V>Tüketici Hakem Heyetlerine ve Tüketici Mahkemelerine</V> başvurma hakkınız saklıdır.
        </p>
      </Madde>

      <Madde baslik="7. Değişiklikler">
        <p>
          Bu koşullar güncellenebilir. Güncel sürüm her zaman bu sayfada yayımlanır; sayfanın
          başındaki tarih son güncellemeyi gösterir. Değişiklikler, yürürlüğe girdikleri tarihten
          sonra başlayan dönemler için geçerlidir.
        </p>
      </Madde>
    </YasalSayfa>
  );
}
