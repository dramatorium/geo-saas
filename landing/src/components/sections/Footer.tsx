import { ArrowRight, Mail, Phone, Pin } from "@/components/ui/Icons";
import { KurtIsaret } from "@/components/sections/KurtIsaret";
import { KUNYE } from "@/lib/kunye";
import { CerezTercihiButonu } from "@/components/ui/CerezTercihiButonu";

/* ——— FOOTER ———
   Referans: Nortera'nın alt bilgisi (kullanıcı gösterdi) — tepede kabı boydan
   boya dolduran dev kelime markası, altında kolonlar, ilk kolonda iletişim
   bilgisi + sosyal, en altta ince bir künye şeridi.

   ⚠️ BİNDİRME MEKANİĞİ AYRI BİR İŞ, BOZMA: `-mt` + `min-h` + page.tsx'teki
      boş div aynı `--footer-bindirme` değişkenini okuyor ve footer bu sayede
      #iletisim'in üzerine biniyor. Gerekçesi globals.css'te yazılı.
      ⚠️⚠️ BİNDİRME ARTIK OPSİYONEL (`bindirme` prop'u, varsayılan açık).
         Footer alt sayfalara da girdi (blog, değişiklikler, vakalar) ve orada
         KAPALI olmak zorunda: negatif marjın tutunacağı 92svh'lik bir bölüm
         yok, açık bırakılırsa footer sayfanın son ekranını yiyor. Ana sayfa
         dışında bir yere koyarken `bindirme={false}` ver — ya da `AltSayfa`
         kabuğunu kullan, o zaten veriyor.

   ⚠️ ESKİ GEOMETRİ (public/index.html'den ölçülmüştü: 1200px kap, 34px
      yarıçap, 56px iç dolgu, 4 kolon) ARTIK GEÇERLİ DEĞİL. Kart tam genişlik,
      içerik `wrap` ile sayfa ızgarasında; kullanıcı yan boşlukları kaldırttı.

   ⚠️ DÖRDÜNCÜ KOLON ("Başla") ESKİDEN VARDI — geri eklemeden önce oku.
      İki beyaz buton (Görüşme al + Giriş yap) vardı; kullanıcı "footerda
      bunlar buton olmasın" dedi. Düz bağlantıya çevrilince ikisi de birer
      kopyaya dönüştü: "Giriş yap" ile Hesap'taki "Giriş" aynı /login'e,
      "Görüşme al" ile Şirket'teki "İletişim" aynı #iletisim'e gidiyor.
      Buraya bir şey koymak istersen KOPYA OLMAYAN bir hedef gerekir
      (changelog, durum sayfası, blog) — bugün böyle bir sayfa yok.

   ⚠️ Gece sahnesi (ay + yıldız) DENENDİ ve KALDIRILDI. Varlık diskte:
      public/img/footer-scene-night.webp. */

/* ⚠️⚠️ BÖLÜM ÇAPALARI `/#x` BİÇİMİNDE, ÇIPLAK `#x` DEĞİL. Footer artık alt
   sayfalarda da var; oralarda `#fiyat` diye bir bölüm YOK, çıplak çapa
   hiçbir yere gitmez ve bağlantı sessizce ölür. `/#fiyat` her sayfadan ana
   sayfaya gidip bölüme iniyor.
   ⚠️ Ana sayfada bu bağlantılar YİNE YUMUŞAK kayıyor: `YumusakKaydirma`
      aynı pathname'e bakan mutlak çapaları da yakalıyor (oradaki `tik`
      işleyicisine bak). Motoru değiştirirsen bu bağlantılar sert zıplar.
   ⚠️ "Başa dön" oku ÇIPLAK `#` KALDI ve öyle kalmalı: o sayfa-göreli, hangi
      sayfadaysan onun tepesine gitmeli. */
const COLS = [
  {
    head: "Ürün",
    links: [
      { t: "Nasıl çalışır", h: "/#nasil" },
      { t: "Fiyatlandırma", h: "/#fiyat" },
      { t: "SSS", h: "/sss" },
    ],
  },
  {
    head: "Hesap",
    links: [
      { t: "Giriş", h: "/login" },
      { t: "Ücretsiz dene", h: "/register" },
    ],
  },
  /* ⚠️ DÖRDÜNCÜ KOLON GERİ GELDİ — ama eskisi gibi değil. Eski "Başla" kolonu
     iki BUTON içeriyordu ve düz bağlantıya çevrilince ikisi de kopyaya
     dönüşmüştü (aynı /login, aynı #iletisim). Kaldırılırken düşülen not
     "kopya olmayan bir hedef gerekir (changelog, durum sayfası, blog)"
     diyordu; bu kolon tam onu karşılıyor, üç hedefin üçü de sayfada başka
     hiçbir yerden bağlanmıyor.
     ⚠️ `/rehber` ZATEN VARDI ve footer'da bağlantısı yoktu (Express serviyor,
        200 dönüyor) — bedava kazanç.
     ⚠️ `/blog` ve `/degisiklikler` BUGÜN BOŞ. Sayfalar gerçek, içerik yok.
        İlk girdiler yazılana kadar bu kolon ürünü genç gösterir; bilinçli bir
        risk, ama ilk kaydı geciktirme. */
  {
    head: "Kaynaklar",
    links: [
      { t: "Rehber", h: "/rehber" },
      { t: "Blog", h: "/blog" },
      { t: "Değişiklikler", h: "/degisiklikler" },
      /* ⚠️ Vaka sayfası bu kolonda, "Şirket"te DEĞİL: ziyaretçi için bu bir
         kaynak (karar verirken okunur), kurumsal bilgi değil. */
      { t: "Başarı hikayeleri", h: "/basari-hikayeleri" },
    ],
  },
  {
    head: "Şirket",
    links: [
      { t: "İletişim", h: "/#iletisim" },
      /* ⚠️ `.html` UZANTISI KALKTI — üç yasal belge de Next'e taşındı
         (`/kvkk`, `/gizlilik`, `/sozlesme`). Eski `.html` adresleri
         `next.config.ts`te kalıcı yönlendirmeyle bağlı, yani dışarıdan gelen
         bağlantı kırılmadı; ama SİTE İÇİNDEN artık yeni adres verilmeli,
         yoksa her tıklamada gereksiz bir yönlendirme sıçraması oluyor. */
      { t: "KVKK Aydınlatma", h: "/kvkk" },
      { t: "Gizlilik", h: "/gizlilik" },
      /* ⚠️ Çerez aydınlatma metni AYRI bir belge olmak zorunda, KVKK metninin
         içine gömülemez (Çerez Rehberi Temmuz 2025). Bağlantısı da ayrı. */
      { t: "Çerez Aydınlatma", h: "/cerezler" },
      { t: "Kullanım Şartları", h: "/sozlesme" },
      /* ⚠️ İYZİCO ÜYE İŞYERİ KOŞULU: "iade şartlarınız web sitenizde yer
         almalıdır." Başvuru incelemesinde siteye bakılıyor; bu bağlantı
         kaldırılırsa koşul düşer. */
      { t: "İptal ve İade", h: "/iade" },
    ],
  },
];

/* ⚠️ İletişim bilgisi #iletisim bölümündekiyle AYNI — orada da e-posta,
   telefon ve konum var. Tekrar bilinçli: footer'daki hâli doğrudan eyleme
   geçiriyor (mailto/tel), bölümdeki hâli formun yanında duruyor.
   ⚠️ DEĞERLER İKİ DOSYADA: burayı değiştirirsen Contact.tsx'e de bak,
      ortak bir kaynaktan okumuyorlar. */
const ILETISIM = [
  { Ikon: Mail, t: "info@okamihub.com", h: "mailto:info@okamihub.com" },
  { Ikon: Phone, t: "+90 531 318 20 05", h: "tel:+905313182005" },
  { Ikon: Pin, t: "Rize/Merkez, Türkiye", h: null },
];

const SOCIAL_CLS =
  "grid size-11 place-items-center rounded-[10px] text-t2 transition-colors duration-200 hover:bg-raise hover:text-t1";

const LINK_CLS =
  "inline-flex min-h-11 items-center text-t2 transition-colors duration-200 hover:text-t1";

export function Footer({ bindirme = true }: { bindirme?: boolean }) {
  return (
    /* ⚠️ `lg:min-h` HER İKİ DURUMDA DA VAR — footer'ın "neredeyse tam ekran"
       oranı bindirmeden bağımsız, alt sayfalarda da aynı görünmeli. Koşullu
       olan YALNIZ negatif marj. */
    <footer
      className={`relative z-10 flex flex-col bg-deep pt-24 md:pt-32 lg:min-h-[var(--footer-bindirme)] lg:pt-0 ${
        bindirme ? "-mt-[var(--footer-bindirme)]" : ""
      }`}
    >
      <div className="flex flex-1 flex-col overflow-hidden rounded-t-[34px] bg-[#242427]">
        {/* ⚠️ `@container` — dev kelime markası `cqw` ile ölçülüyor, `vw` ile
            DEĞİL. Fark önemli: `.wrap` 1204px'in üstünde 1140px'te sabitleniyor,
            yani viewport büyümeye devam ederken kap büyümüyor. `vw` kullanılsaydı
            marka geniş ekranlarda kaptan taşardı. `cqw` kabın kendi genişliğini
            ölçüyor, iki durumda da tam oturuyor. */}
        <div className="wrap @container flex flex-1 flex-col py-10 sm:py-12 lg:py-14">
          {/* ——— DEV KELİME MARKASI ———
              ⚠️ 30.82cqw RASTGELE DEĞİL, İKİ ADIMDA ÖLÇÜLDÜ: Archivo 700 /
                 -0.03em'de "OKAMI" 100px puntoda 326,5px → ilk hesap %30,63.
                 Sayfada ölçünce 1140px'lik kapta 1132px çıktı (8px eksik,
                 negatif tracking son harften sonra da uyguladığı için).
                 %0,7 düzeltmeyle 30,82 oldu; üç genişlikte de ±1px.
                 Punto, ağırlık, tracking ya da metnin kendisi değişirse bu
                 sayı da yeniden ölçülmeli — yoksa ya taşar ya sağda boşluk
                 kalır. (Kap `overflow-hidden`, taşma kırpılır ve fark edilmez.)
              ⚠️ `leading-[0.75]` — varsayılan satır yüksekliği bu puntoda
                 (~350px) markanın altında ve üstünde 80'er px hayalet boşluk
                 bırakıyor.
              ⚠️ RENK `text-t3` (#9d988f, panel üstünde 6,2:1) — `text-t1`
                 DEĞİL. Önce t1 (18,55:1) denendi ve 350px'lik bir beyaz blok
                 sayfadaki her şeyi bastırıyordu. Bu ölçekte okunurluk sorun
                 değil (WCAG'ın büyük metin eşiği 3:1), mesele hiyerarşi:
                 altındaki bağlantılar `text-t2`, yani markadan DAHA parlak.
                 İşi olan içerik önde, marka arkada bir doku olarak duruyor.
                 Referanstaki mark da zemininin bir tonu, saf beyaz değil.
              ⚠️ `aria-hidden`: marka adı künyede ("© Okami") zaten geçiyor,
                 ekran okuyucuya iki kez okutmanın anlamı yok. */}
          <span
            aria-hidden
            className="block font-display text-[30.82cqw] leading-[0.75] font-bold tracking-[-0.03em] text-t3"
          >
            OKAMI
          </span>

          <div className="grid12 mt-14 gap-y-10 lg:mt-20">
            {/* ⚠️ GENİŞLİKLER 12'YE TAM OTURMALI: İletişim 4 + dört bağlantı
                kolonu 2'şer = 12. Kaynaklar kolonu eklendiğinde beş blok 3'er
                kalmıştı, toplam 15 ediyordu ve "Şirket" sessizce alt satıra
                düşüyordu (ölçüldü: y51 vs y304). Kolon eklersen/çıkarırsan bu
                toplamı yeniden hesapla.
                ⚠️ 2 kolon ≈ 170px (1140px kap, 24px boşluk): en uzun etiket
                   "KVKK Aydınlatma" ~130px, sığıyor. Daha dar yapma. */}
            <div className="col-span-full sm:col-span-3 lg:col-span-4">
              <h2 className="lab">İletişim</h2>
              <ul className="mt-4 flex flex-col gap-1">
                {ILETISIM.map(({ Ikon, t, h }) => (
                  <li key={t} className="flex items-center gap-3">
                    <Ikon className="size-[17px] shrink-0 text-ac" />
                    {h ? (
                      <a href={h} className={LINK_CLS}>
                        {t}
                      </a>
                    ) : (
                      <span className="inline-flex min-h-11 items-center text-t2">
                        {t}
                      </span>
                    )}
                  </li>
                ))}
              </ul>

              <ul className="mt-4 -ml-2.5 flex items-center gap-1">
                <li>
                  <a
                    href="https://x.com/okamigeo"
                    aria-label="Okami X hesabı"
                    className={SOCIAL_CLS}
                  >
                    <svg
                      viewBox="0 0 24 24"
                      width="17"
                      height="17"
                      fill="currentColor"
                      aria-hidden
                    >
                      <path d="M18.24 2.25h3.31l-7.23 8.26 8.5 11.24h-6.66l-5.22-6.82-5.96 6.82H1.66l7.73-8.84L1.25 2.25h6.83l4.71 6.23 5.45-6.23Zm-1.16 17.52h1.83L7.01 4.13H5.05l12.03 15.64Z" />
                    </svg>
                  </a>
                </li>
                <li>
                  <a
                    href="mailto:info@okamihub.com"
                    aria-label="Okami e-posta adresi"
                    className={SOCIAL_CLS}
                  >
                    <svg
                      viewBox="0 0 24 24"
                      width="18"
                      height="18"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth={2}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden
                    >
                      <rect x="2" y="4" width="20" height="16" rx="2" />
                      <path d="m2 7 10 6 10-6" />
                    </svg>
                  </a>
                </li>
              </ul>
            </div>

            {COLS.map((c) => (
              <div
                key={c.head}
                className="col-span-full sm:col-span-3 lg:col-span-2"
              >
                <h2 className="lab">{c.head}</h2>
                <ul className="mt-4 flex flex-col gap-1">
                  {c.links.map((l) => (
                    <li key={l.t}>
                      <a href={l.h} className={LINK_CLS}>
                        {l.t}
                      </a>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>

          {/* ——— İŞARET EDEN KURT ———
              ⚠️ `mt-auto` BURADA, künyede DEĞİL: artan boşluk kurdun ÜSTÜNDE
                 birikiyor, kurt da künye şeridinin hemen üstüne oturuyor.
                 İkisine birden `mt-auto` verirsen boşluk ikiye bölünüyor ve
                 kurt havada kalıyor.
              ⚠️ Sağa yaslı ve künyeye bitişik olması kasıtlı: parmak yukarıyı,
                 yani dev OKAMI markasını gösteriyor. Sola alırsan ya da
                 ortalarsan işaret bir şeye denk gelmiyor ve şaka kayboluyor.
              ⚠️ MOBİLDE YOK (`hidden sm:flex`): orada bindirme kapalı ve
                 kolonlar alt alta diziliyor, kartta bu boşluk hiç oluşmuyor —
                 kurt eklenirse footer'ı 280px daha uzatmaktan başka bir şey
                 yapmıyor. */}
          <div className="mt-auto flex justify-center pt-10 sm:justify-end">
            <KurtIsaret />
          </div>

          {/* ——— KÜNYE ŞERİDİ ———
              ⚠️ Küçük logo + "Okami" kilidi BURADAN KALKTI — tepedeki dev
                 marka aynı işi zaten yapıyordu, ikisi bir arada tekrar.

              ⚠️⚠️ İKİNCİ SATIR YASAL KÜNYE, SÜS DEĞİL: 6563 s. E-Ticaret K.
                 md.3 hizmet sağlayıcının tanıtıcı bilgilerini sitede kolayca
                 ulaşılabilir tutmayı zorunlu kılıyor. Kaldırma.
              ⚠️ TAM ADRES BURADA YOK, BİLEREK. Kayıtlı adres kullanıcının EV
                 adresi; her sayfanın dibine basmak onu 10+ sayfaya birden
                 yayardı. Ad + VKN burada, tam adres bir tık ötedeki yasal
                 sayfada — "kolayca ulaşılabilir" bunu karşılıyor. Gerekçenin
                 tamamı `lib/kunye.ts`te, oynatmadan önce oku.
              ⚠️ Şahıs şirketi: "Ltd. Şti."/"A.Ş." YOK, ® / ™ YOK (isim tescili
                 yapılmadı). Değerler `KUNYE`den, elle yazma. */}
          <div className="mt-6 flex flex-col items-start justify-between gap-6 border-t border-line-2 pt-8 sm:flex-row sm:items-center">
            <div>
              <p className="text-sm text-t2">
                <span className="font-semibold text-t1">
                  Türkiye&rsquo;de doğdu
                </span>
                <span className="mx-2 text-t3" aria-hidden>
                  ·
                </span>
                © {new Date().getFullYear()} {KUNYE.marka}
              </p>
              <p className="mt-1.5 text-[0.8rem] text-t3">
                {KUNYE.ad}
                <span className="mx-2" aria-hidden>
                  ·
                </span>
                VKN {KUNYE.vkn}
              </p>
              {/* ⚠️⚠️ ÇEREZ TERCİHİ DÜĞMESİ ZORUNLU, SÜS DEĞİL. KVKK Çerez
                  Rehberi rızanın her zaman ve kolayca geri alınabilmesini
                  istiyor; kalıcı bir erişim noktası olmadan alınan rıza geçerli
                  sayılmıyor. Footer sitenin her sayfasında olduğu için doğru yer
                  burası. Kaldırma. */}
              {/* ⚠️ `inline-flex min-h-11`: 08-08 mobil denetiminde 147×20 ölçüldü,
                  WCAG 2.5.8 AA eşiği 24×24. Üstteki `LINK_CLS` ile aynı ölçü. */}
              <CerezTercihiButonu className="text-t3 hover:text-t1 mt-2 inline-flex min-h-11 cursor-pointer items-center text-[0.8rem] underline underline-offset-2 transition-colors duration-200" />

              {/* ——— ÖDEME YÖNTEMLERİ BANDI ———
                  ⚠️⚠️ İYZİCO ÜYE İŞYERİ KOŞULU, SÜS DEĞİL: "Visa ve MasterCard
                     logolarının web sitenizde yer alması gerekmektedir."
                     Başvuru incelemesinde siteye bakılıyor; kaldırırsan koşul
                     düşer.
                  ⚠️⚠️ DOSYA İYZİCO'NUN RESMİ LOGO PAKETİNDEN, elle çizim DEĞİL.
                     Kaynak: docs.iyzico.com → "iyzico Logo Paketi" →
                     `footer_iyzico_ile_ode/White/logo_band_white.svg`.
                     İçinde iyzico ile Öde · mastercard · VISA · AMERICAN
                     EXPRESS · troy var. Bunlar TESCİLLİ MARKA — yaklaşık
                     çizimle değiştirme, marka kılavuzuna aykırı olur ve
                     inceleme takılır.
                  ⚠️ BEYAZ SÜRÜM SEÇİLDİ çünkü footer zemini `--color-deep`
                     (#141416). Renkli sürüm de pakette var ama lacivert Visa
                     ve iyzico işareti bu zeminde kayboluyor (ikisi de koyu
                     zemine konup karşılaştırıldı).
                  ⚠️ `next/image` KULLANILMADI: tek renkli bir SVG, optimize
                     edilecek bir şey yok ve `_next/image` SVG'yi zaten
                     dokunmadan geçiriyor — araya girmesi gereksiz.
                  ⚠️ Yükseklik 32px, bandın kendi viewBox'ıyla (456×32) birebir;
                     büyütürsen 456px genişliğe ihtiyaç duyar, dar ekranda
                     taşar. */}
              <div className="mt-6">
                <img
                  src="/img/odeme/iyzico-logo-bandi.svg"
                  alt="Kabul edilen ödeme yöntemleri: iyzico ile Öde, Mastercard, Visa, American Express, Troy"
                  width={456}
                  height={32}
                  className="h-8 w-auto max-w-full opacity-90"
                  loading="lazy"
                />
              </div>
            </div>

            {/* ⚠️ `href="#"` sayfanın tepesine atıyor — nav'daki logo da aynı
                hedefi kullanıyor. Ayrı bir JS scroll'a gerek yok. */}
            <a
              href="#"
              aria-label="Sayfanın başına dön"
              className="grid size-11 shrink-0 place-items-center rounded-full border border-line-2 text-t2 transition-colors duration-200 hover:bg-raise hover:text-t1"
            >
              <ArrowRight className="size-4 -rotate-90" />
            </a>
          </div>
        </div>
      </div>
    </footer>
  );
}
