import { Mail, Phone, Pin } from "@/components/ui/Icons";
import { KUNYE } from "@/lib/kunye";
import { CerezTercihiButonu } from "@/components/ui/CerezTercihiButonu";
import { BasaDon } from "@/components/ui/BasaDon";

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
      /* ⚠️ "Güncellemeler" girişi 2026-09-07'de kullanıcı kararıyla kaldırıldı;
         sayfa duruyor, ziyaretçiye tanıtılmıyor. Hero'daki eşi de aynı turda
         kaldırıldı (gerekçe Hero.tsx içinde). */
      /* ⚠️ Vaka sayfası bu kolonda, "Şirket"te DEĞİL: ziyaretçi için bu bir
         kaynak (karar verirken okunur), kurumsal bilgi değil. */
      { t: "Başarı hikayeleri", h: "/basari-hikayeleri" },
      /* ——— ÜÇ KATEGORİ KAPISI (08-19) ———
         ⚠️⚠️ NEDEN FOOTER, NEDEN NAV DEĞİL: ölçüldü. Nav hapı `w-fit` ve
            bugünkü beş bağlantıyla 747px; üç kategori daha eklenince 963px
            oluyor. 1024px'te ekranda toplam 61px pay kalıyor (kenar başına
            30px), 768px'te ise hap viewport'u 65px AŞIYOR, yani masaüstü
            menüsünün açıldığı ilk genişlikte yatay taşma başlıyor. Nav.tsx
            zaten "bağlantı eklerken hapın taşmadığını ÖLÇ" diyor; ölçüm
            eklememeyi söylüyor.
         ⚠️ Ayrı kolon olarak da eklenemez: `grid12` toplamı tam 12
            (İletişim 4 + dört bağlantı kolonu 2'şer). Beşinci bağlantı
            kolonu toplamı 14'e çıkarır ve bir kolon sessizce alt satıra
            düşer; aynı sınıf hata 08-08'de zaten ölçülmüştü (aşağıdaki
            ızgara notuna bak).
         ⚠️ ETİKETLER 1024px'E GÖRE SEÇİLDİ: orada bu hücre 140px (1200px+ ta
            170px). Ölçüm: "GEO görünürlüğü" 129px, "SEO ve içerik" 95px,
            "AI danışmanlığı" 108px, hepsi tek satıra sığıyor. "Danışmanlık
            rehberleri" 161px ölçüldü ve 1024-1150px bandında iki satıra
            kırılıyordu, o yüzden kullanılmadı.
         ⚠️ "Rehber" (üstteki satır) ÜRÜNÜN KULLANIM REHBERİ, bunlar konu
            rehberi kapısı. Etiketlerde bilerek "rehber" kelimesi geçmiyor,
            yoksa aynı kolonda iki farklı şeye aynı ad verilmiş olurdu. */
      { t: "GEO görünürlüğü", h: "/geo" },
      { t: "SEO ve içerik", h: "/seo" },
      { t: "AI danışmanlığı", h: "/danismanlik" },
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
          {/* ⚠️ 09-20 (PDF çalışması: "yazı tipi belirlemiştik, onu kullan"):
              `font-display` (Archivo) -> `font-marka` (Outfit). Marka kelimesi
              nav'da zaten Outfit + bold; dev markanın ondan farklı bir ailede
              olması iki ayrı marka yazımı üretiyordu.
              ⚠️ ÖLÇÜ DEĞİŞTİ SAYILIR: `30.82cqw` Archivo'nun harf enine göre
                 hesaplanmıştı (yukarıdaki nota bak). Outfit daha dar; sayı
                 aynı bırakıldı, yani yazı kabı tam doldurmayabilir. Canlıda
                 dar görünürse cqw değerini yeniden ÖLÇ, göz kararı büyütme. */}
          <span
            aria-hidden
            className="block font-marka text-[30.82cqw] leading-[0.75] font-bold tracking-[-0.03em] text-t3"
          >
            OKAMI
          </span>

          <div className="grid12 mt-14 gap-y-10 lg:mt-20">
            {/* ⚠️ GENİŞLİKLER 12'YE TAM OTURMALI: İletişim 4 + dört bağlantı
                kolonu 2'şer = 12. Kaynaklar kolonu eklendiğinde beş blok 3'er
                kalmıştı, toplam 15 ediyordu ve "Şirket" sessizce alt satıra
                düşüyordu (ölçüldü: y51 vs y304). Kolon eklersen/çıkarırsan bu
                toplamı yeniden hesapla.
                ⚠️ 2 kolon = 170px (1140px kap, 24px boşluk) AMA YALNIZ
                   1200px'in üstünde. 1024px'te (lg'nin ilk genişliği) aynı
                   hücre 140px ölçüldü ve asıl sınır orası. En uzun iki
                   etiket: "GEO görünürlüğü" 129px, "KVKK Aydınlatma" 126px;
                   ikisi de 140'a sığıyor. Yeni etiket eklerken 1024px'te
                   ölç, 1512'de değil. */}
            <div className="col-span-full sm:col-span-3 lg:col-span-4">
              <h2 className="lab">İletişim</h2>
              <ul className="mt-4 flex flex-col gap-1">
                {ILETISIM.map(({ Ikon, t, h }) => (
                  <li key={t} className="flex items-center gap-3">
                    <Ikon className="size-[17px] shrink-0 text-t3" />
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
                {/* ⚠️ SIRA BİLİNÇLİ: sosyal profiller önce, e-posta EN SONDA.
                    E-posta bir iletişim kanalı, sosyal hesap bir varlık
                    sinyali; ikisini karıştırmamak için ayrı gruplar hâlinde
                    duruyorlar. */}
                <li>
                  <a
                    href="https://www.linkedin.com/showcase/okami-hub/"
                    aria-label="Okami LinkedIn sayfası"
                    className={SOCIAL_CLS}
                  >
                    <svg
                      viewBox="0 0 24 24"
                      width="17"
                      height="17"
                      fill="currentColor"
                      aria-hidden
                    >
                      <path d="M20.447 20.452h-3.554v-5.569c0-1.328-.027-3.037-1.852-3.037-1.853 0-2.136 1.445-2.136 2.939v5.667H9.351V9h3.414v1.561h.046c.477-.9 1.637-1.85 3.37-1.85 3.601 0 4.267 2.37 4.267 5.455v6.286zM5.337 7.433a2.062 2.062 0 0 1-2.063-2.065 2.064 2.064 0 1 1 2.063 2.065zm1.782 13.019H3.555V9h3.564v11.452zM22.225 0H1.771C.792 0 0 .774 0 1.729v20.542C0 23.227.792 24 1.771 24h20.451C23.2 24 24 23.227 24 22.271V1.729C24 .774 23.2 0 22.222 0h.003z" />
                    </svg>
                  </a>
                </li>
                <li>
                  <a
                    href="https://www.instagram.com/okamihub.co/"
                    aria-label="Okami Instagram hesabı"
                    className={SOCIAL_CLS}
                  >
                    <svg
                      viewBox="0 0 24 24"
                      width="17"
                      height="17"
                      fill="currentColor"
                      aria-hidden
                    >
                      <path d="M12 2.163c3.204 0 3.584.012 4.85.07 3.252.148 4.771 1.691 4.919 4.919.058 1.265.069 1.645.069 4.849 0 3.205-.012 3.584-.069 4.849-.149 3.225-1.664 4.771-4.919 4.919-1.266.058-1.644.07-4.85.07-3.204 0-3.584-.012-4.849-.07-3.26-.149-4.771-1.699-4.919-4.92-.058-1.265-.07-1.644-.07-4.849 0-3.204.013-3.583.07-4.849.149-3.227 1.664-4.771 4.919-4.919 1.266-.057 1.645-.069 4.849-.069zM12 0C8.741 0 8.333.014 7.053.072 2.695.272.273 2.69.073 7.052.014 8.333 0 8.741 0 12c0 3.259.014 3.668.072 4.948.2 4.358 2.618 6.78 6.98 6.98C8.333 23.986 8.741 24 12 24c3.259 0 3.668-.014 4.948-.072 4.354-.2 6.782-2.618 6.979-6.98.059-1.28.073-1.689.073-4.948 0-3.259-.014-3.667-.072-4.947-.196-4.354-2.617-6.78-6.979-6.98C15.668.014 15.259 0 12 0zm0 5.838a6.162 6.162 0 1 0 0 12.324 6.162 6.162 0 0 0 0-12.324zM12 16a4 4 0 1 1 0-8 4 4 0 0 1 0 8zm6.406-11.845a1.44 1.44 0 1 0 0 2.881 1.44 1.44 0 0 0 0-2.881z" />
                    </svg>
                  </a>
                </li>
                {/* ⚠️ 2026-09-19 Pinterest. Kullanıcı `pin.it/1mIZv5bLS` kısa
                    bağlantısını verdi; burada KANONİK profil adresi duruyor.
                    ⚠️⚠️ Kısa bağlantıyı ya da çözülen adresteki
                       `?invite_code=...&sender=...` parametrelerini YAZMA:
                       ikisi de kişisel davet izi, yayımlanmamalı. Ayrıca
                       `sameAs` (layout.tsx) kanonik adresi şart koşuyor ve
                       nöbetçi ikisinin AYNI olmasını istiyor
                       (`test/landing-sosyal-profil.test.js`).
                    ⚠️ Simge Pinterest'in resmî "P" işareti, tek yol, diğer
                       sosyal simgelerle aynı 17px kutuda. */}
                <li>
                  <a
                    href="https://www.pinterest.com/okami_hub/"
                    aria-label="Okami Pinterest hesabı"
                    className={SOCIAL_CLS}
                  >
                    <svg
                      viewBox="0 0 24 24"
                      width="17"
                      height="17"
                      fill="currentColor"
                      aria-hidden
                    >
                      <path d="M12 0C5.373 0 0 5.372 0 12c0 5.084 3.163 9.426 7.627 11.174-.105-.949-.2-2.405.042-3.441.218-.937 1.407-5.965 1.407-5.965s-.359-.719-.359-1.782c0-1.668.967-2.914 2.171-2.914 1.023 0 1.518.769 1.518 1.69 0 1.029-.655 2.568-.994 3.995-.283 1.194.599 2.169 1.777 2.169 2.133 0 3.772-2.249 3.772-5.495 0-2.873-2.064-4.882-5.012-4.882-3.414 0-5.418 2.561-5.418 5.207 0 1.031.397 2.138.893 2.738a.36.36 0 0 1 .083.345l-.333 1.36c-.053.22-.174.267-.402.161-1.499-.698-2.436-2.889-2.436-4.649 0-3.785 2.75-7.262 7.929-7.262 4.163 0 7.398 2.967 7.398 6.931 0 4.136-2.607 7.464-6.227 7.464-1.216 0-2.359-.632-2.75-1.378l-.748 2.853c-.271 1.043-1.002 2.35-1.492 3.146C9.57 23.812 10.763 24 12 24c6.627 0 12-5.373 12-12S18.627 0 12 0z" />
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
                /* ⚠️ 560px ALTINDA İKİŞERLİ. Ölçüldü (iPhone 13): footer
                   mobilde 2.169px = 3,3 EKRAN, 24 bağlantı tek sütunda alt
                   alta. `grid12` zaten ≤560px'te 2 SÜTUNA düşüyor ama
                   kolonlar `col-span-full` ile ikisini birden kaplıyordu.
                   ⚠️ Kırılım `max-[560px]` — Tailwind'in `sm:`i (640px)
                      DEĞİL. İkisi farklı: 561-639px arasında ızgara 6
                      sütun ve orada tam genişlik doğru davranış, öyle kaldı.
                   ⚠️ İletişim bloğu tam genişlik KALDI: içinde ikon+metin
                      satırları ve sosyal ikon şeridi var, yarım sütunda
                      sarıyor. */
                className="col-span-full max-[560px]:col-span-1 sm:col-span-3 lg:col-span-2"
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
          {/* ⚠️⚠️ `hidden` GERİ KONDU (2026-08-25). Yukarıdaki not zaten
              "MOBİLDE YOK (`hidden sm:flex`)" diyordu ama sınıf
              `flex justify-center` idi — `hidden` bir noktada düşmüş ve kurt
              mobilde GÖRÜNÜYORDU (ölçüldü: 210x281, sayfa y=10.097).
              Yani belgelenen niyet ile kod ayrışmıştı; kod niyete döndü.
              ⚠️ `justify-center` de gitti: yalnız `sm:` üstünde render
                 edildiği için ortalamanın karşılığı yok, sağa yaslı doğru
                 (parmak dev OKAMI markasını gösteriyor). */}
          {/* ⚠️ 09-20 (PDF çalışması: "burada maskota gerek yok"). Kurt
              footer'dan kaldırıldı; `KurtIsaret` bileşeni DURUYOR ve başka
              yerlerde kullanılıyor.
              ⚠️⚠️ `mt-auto` BU BLOKTAYDI ve işlevi vardı: artan boşluğu kurdun
                 ÜSTÜNDE toplayıp künye şeridini dibe oturtuyordu. Blok gidince
                 o iş künye şeridine taşındı (aşağıdaki `mt-auto`), yoksa
                 footer'ın alt boşluğu dağılıyor.
              Geri istenirse: `<div className="mt-auto hidden justify-end pt-10
              sm:flex"><KurtIsaret /></div>` buraya döner ve künyedeki
              `mt-auto` kalkar. */}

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
          <div className="mt-auto flex flex-col items-start justify-between gap-6 border-t border-line-2 pt-8 sm:flex-row sm:items-center">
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
              {/* ——— GELİŞTİRİCİ SATIRI (Okami Agency bağlantısı) ———
                  ⚠️ 09-19 kullanıcı isteği: footer'ın en altından Okami
                     Agency'ye bağlantı verilecek.
                  ⚠️⚠️ `rel` YOK, BİLEREK: bu bağlantının amacı ajansa bağlantı
                     değeri geçirmek. `nofollow` ya da `sponsored` yazarsan
                     bağlantı SEO açısından ölür ve isteğin tamamı boşa gider.
                     Dış bağlantılara refleksle `nofollow` ekleme.
                  ⚠️ `target="_blank"` DE YOK: aynı sekmede açılıyor. Ayrı
                     sekme açarsan `rel="noopener"` zorunlu hâle gelir ve
                     tarayıcılar `noopener`ı bağlantı değeriyle birlikte
                     anmasa da, kural karmaşıklaşır. Basit tut.
                  ⚠️ İki marka AYRI tüzel yapı değil ama AYRI iş: Okami Hub
                     yazılım, Okami Agency hizmet. Cümle bunu söylüyor. */}
              <p className="mt-1.5 text-[0.8rem] text-t3">
                Okami Hub,{" "}
                <a
                  href="https://www.okamiagency.com/"
                  className="text-t2 underline underline-offset-2 transition-colors duration-200 hover:text-t1"
                >
                  Okami Agency
                </a>{" "}
                tarafından geliştirilen bir yazılım platformudur.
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

            {/* ⚠️ 08-14: `<a href="#">` idi, `<button>` oldu. Gerekçenin tamamı
                BasaDon bileşeninin başında: `#` adres çubuğunu ve tarayıcı
                geçmişini kirletiyordu, üstelik 38 sayfanın hepsinde. */}
            <BasaDon />
          </div>
        </div>
      </div>
    </footer>
  );
}
