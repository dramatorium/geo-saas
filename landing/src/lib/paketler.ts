/* ——— SATILAN PAKETLER — TEK KAYNAK ———
 *
 * ⚠️⚠️ NEDEN AYRI DOSYA: bu veri hem `Pricing.tsx`ten (istemci bileşeni) hem
 *    `/odeme/[paket]` sayfasından (sunucu bileşeni) okunuyor. Önce veri
 *    `Pricing.tsx`in içindeydi ve oradan import edildi — ÇALIŞMADI: `"use
 *    client"` modülünden sunucu bileşenine import edilen şey gerçek dizi
 *    değil bir istemci-referans vekili oluyor ve `PAKETLER.filter is not a
 *    function` hatası veriyor (React Server Components sınırı). Veri saf,
 *    yönergesiz bir modülde durmak zorunda.
 *
 * ⚠️⚠️ FİYATI BAŞKA YERE KOPYALAMA. Bu projede fiyat sürüklenmesi İKİ KEZ
 *    oldu (07-26 ve 08-08) ve ikisi de "ikinci bir yere yazıldığı" için
 *    sessizce ilerledi. `test/billing-landing-fiyat.test.js` BU DOSYAYI
 *    backend kataloğuyla (`config/plans.js`) karşılaştırıyor; üçüncü bir
 *    kaynak açarsan test onu görmez.
 *
 * ⚠️⚠️ CTA DOĞRUDAN KAYDA GİDİYOR, ARA ÖZET SAYFASI YOK (kullanıcı kararı,
 *    08-10). Bir ara `/odeme/<paket>` özet sayfası vardı ve kaldırıldı:
 *    müşteri fiyat kartında zaten fiyatı ve kapsamı görüyor, aynı bilgiyi
 *    bir daha göstermek akışa adım ekliyordu. Paket `?paket=` ile kayda
 *    taşınıyor, ödeme adımı sihirbazın içinde (Hesap'tan hemen sonra).
 *
 * ⚠️ `id` alanı YALNIZ self-servis satılan üç pakette var. `Deneme` (₺0) ve
 *    `Ajans Ortaklığı` (teklif usulü) kimliksiz — ödeme sayfası kimliği
 *    olanları süzüyor.
 */

export const YIL_CARPAN = 9.6;
export const AY_CARPAN = 0.9;
/* ⚠️ AYLIK İNDİRİM SÜRELİ, YILLIK DEĞİL. 4. aydan itibaren liste fiyatı
   (₺7.500 / 10.000 / 15.000) işliyor. Yıllık %20 ise dönem boyunca geçerli. */
export const AY_INDIRIM_AY = 3;

/* ⚠️⚠️ DIŞA AKTARILDI — `/odeme/[paket]` sayfası BURADAN okuyor. Fiyatı
   ikinci bir yere kopyalama: bu projede fiyat sürüklenmesi iki kez oldu ve
   `test/billing-landing-fiyat.test.js` bu dosyayı katalogla karşılaştırıyor.
   Üçüncü bir kaynak açarsan test onu görmez. */
export const PAKETLER = [
  {
    /* ⚠️ AD "Ücretsiz" İDİ, "Deneme" OLDU (kullanıcı kararı). Kart artık
       fiyatla (₺0) değil KAPSAMLA adlandırılıyor; "ücretsiz" bilgisi büyük
       ₺0 rakamında ve CTA'da zaten var, üç yerde tekrar ediyordu.
       ⚠️ Değiştirirsen ÜÇ YERİ birden değiştir: buradaki `ad`, SEO kartının
          `devam` metni ("Deneme'deki her şey") ve `SUTUNLAR` başlığı.
          Tablo başlığı kart adından TÜRETİLMİYOR, elle yazılı. */
    ad: "Deneme",
    ayl: 0,
    ikon: "/img/plan-lego-1.webp",
    /* ⚠️ Deneme kartının CTA'sı `/register` — o akış GERÇEKTEN çalışıyor (FREE
       planı katalogda var). Ücretli kademelerinki çalışmıyor, onlar görüşmeye
       gidiyor; gerekçe dosya başında. */
    cta: { et: "Ücretsiz dene", href: "/register" },
    /* ⚠️ TEKLİF SATIRI YALNIZ BU KARTTA (kullanıcı isteği, 08-08). Fiyat notu
       ile buton arasında duruyor; butonun etiketi kısa kalsın diye cümle
       butona değil üstüne konuldu ("Ücretsiz AEO ve GEO Raporunuzu bugün alın"
       41 karakter, dar kartta butonu üç satıra bölüyordu).
       ⚠️ Alan opsiyonel: diğer kartlarda `undefined`, o yüzden onlarda hiçbir
          şey render edilmiyor ve buton hizası bozulmuyor (kartlar `flex-col`
          + butonda `mt-auto` yok ama kart yüksekliği grid'den geliyor;
          ölçüldü, beş butonun üstü aynı hizada). Yeni bir karta eklersen
          hizayı YENİDEN ÖLÇ.
       ⚠️ "AEO ve GEO" ikilisi Odak bölümüyle tutarlı; orada da iki terim
          birlikte anlatılıyor. Birini kaldırırsan diğerine de bak. */
    teklif: "Ücretsiz AEO ve GEO Raporunuzu bugün alın",
    devam: null,
    ozet: ["6 AI motorunda ölçüm", "Görünürlük skoru", "Tüm rakipler", "Tek seferlik tarama"],
    yok: "Yapısal sinyal deploy yok",
  },
  {
    id: "seo-danismanlik",
    ad: "SEO Danışmanlığı",
    ayl: 10000,
    ikon: "/img/plan-lego-2.webp",
    cta: { et: "Hemen başla", href: "/register?paket=seo-danismanlik" },
    devam: "Deneme'deki her şey",
    ozet: ["Genel SEO çalışması", "Haftalık otomatik tarama", "Tüm rakipler"],
    /* ⚠️ DEPLOY YOK — kullanıcı açıkça belirtti. Bu kademe insan işi; yapısal
       sinyal deploy'u (injector) GEO tarafı ve üst kademelerde.
       ⚠️ NE OLMADIĞINI DA YAZ: yazmazsak ₺2.500'luk farkın nedeni anlaşılmıyor. */
    yok: "Yapısal sinyal deploy yok",
  },
  {
    id: "yapay-zeka-danismanlik",
    ad: "Yapay Zeka Danışmanlığı",
    /* ⚠️⚠️⚠️ GEÇİCİ TEST FİYATI (08-12) — GERÇEK FİYAT ₺15.000.
       Kullanıcı ödeme akışını gerçek bir tahsilatla denemek istedi.
       Katalog tarafı da (`config/plans.js` → `priceTRY`/`indirimliTRY`)
       aynı anda 1'e çekildi; `test/billing-landing-fiyat.test.js` ikisinin
       eşit olmasını şart koşuyor, tek taraflı değiştirilemez.
       ⚠️ BU HERKESE AÇIK: fiyat kartında ₺1 görünüyor. `AY_CARPAN` (0,9)
          bunun üstüne inince rakam daha da anlamsızlaşıyor; test biter
          bitmez geri al.
       GERİ ALIRKEN: burada 15000, katalogda 15000 / 13500. */
    ayl: 1,
    ikon: "/img/plan-lego-3.webp",
    cta: { et: "Hemen başla", href: "/register?paket=yapay-zeka-danismanlik" },
    devam: "SEO Danışmanlığı'ndaki her şey",
    populer: true,
    ozet: [
      "Yapısal sinyal deploy (schema · llms.txt)",
      "Öncesi ve sonrası",
      "AI motorlarında alıntılanma",
    ],
    yok: null,
  },
  {
    /* ⚠️ "Yapay Zeka Danışmanlığı Pro" İDİ. "Pro" bu kademenin ne kattığını
       söylemiyordu (geniş içerik kapsamı + günlük tarama + öncelikli destek)
       ve dört kelime kartta iki satıra sarıyordu. "Kurumsal" üçünü birden
       ima ediyor.
       ⚠️ 5. KADEMEDEN AYRIMI KORU: Kurumsal = kendi markası için yaptıran
          şirket, Ajans Ortaklığı = müşterisine satan ajans (çok kiracılı
          panel + white-label onda). İkisini "kurumsal" diye birleştirme. */
    id: "kurumsal-danismanlik",
    ad: "Kurumsal Danışmanlık",
    ayl: 20000,
    ikon: "/img/plan-lego-4.webp",
    cta: { et: "Hemen başla", href: "/register?paket=kurumsal-danismanlik" },
    devam: "Yapay Zeka Danışmanlığı'ndaki her şey",
    ozet: ["Daha geniş içerik kapsamı", "Günlük tarama", "Öncelikli destek"],
    yok: null,
  },
  {
    ad: "Ajans Ortaklığı",
    ayl: null,
    ikon: "/img/plan-lego-5.webp",
    cta: { et: "Teklif al", href: "#iletisim" },
    devam: "Kurumsal Danışmanlık'taki her şey",
    ozet: ["Çok kiracılı panel", "Ekip & roller", "White-label rapor", "Müşteri sayısına göre kapsam"],
    yok: null,
  },
];
