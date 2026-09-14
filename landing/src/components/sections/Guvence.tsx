import { ArrowRight } from "@/components/ui/Icons";
import { Reveal, RevealItem } from "@/components/ui/Reveal";

/**
 * GÜVENCE ŞERİDİ · fiyat bölümünün hemen öncesi
 *
 * ⚠️⚠️ NEDEN VAR (2026-09-13, kullanıcının onayladığı plan: "fiyattan hemen
 *    önce uydurmasız bir güven şeridi"). Fiyat tablosuna gelen ziyaretçinin
 *    üç sorusu var: ödemeden deneyebilir miyim, sonucu nasıl ölçüyorsunuz,
 *    parayı kime veriyorum. Cevapların hepsi sitede yazılıydı ama dağınıktı
 *    (SSS merkezi, footer künyesi, sözleşme); burada dört maddede toplandı.
 *
 * ⚠️⚠️ 2026-09-08'DE KALDIRILAN LOGO BANDIYLA AYNI ŞEY DEĞİL. O bant
 *    (`TrustBand`: "Lokal markalar Okami'ye güveniyor." ve iki müşteri logosu)
 *    kullanıcı kararıyla gitti, markalar görünmesin diye (not `Sonuc.tsx:15`).
 *    Burada İŞLETME ADI YOK, LOGO YOK, MÜŞTERİ RAKAMI YOK; yalnız bizim nasıl
 *    çalıştığımız anlatılıyor. Buraya logo, isim, "N müşteri", yıldız puanı ya
 *    da yorum EKLEME: ya uydurma olur ya da kullanıcının kaldırttığı bandı
 *    geri getirir.
 *
 * ⚠️⚠️ HER MADDENİN KAYNAĞI `MADDELER` dizisinde, maddenin hemen üstünde.
 *    Satır numaraları 2026-09-13'te okundu; dosyalar değiştikçe kayabilir.
 *    Metni değiştirmeden önce kaynağı oku; kaynak değişirse metin de değişmeli.
 *
 * ⚠️ MOTOR SAYISI YAZMA. Sayı pakete bağlı (`Pricing.tsx` matrisi, 3 / 4 / 8)
 *    ve `test/motor-sayisi-iddiasi.test.js` landing'deki her sayılı motor
 *    iddiasını katalogla karşılaştırıyor; niteliksiz bir sayı alt paketler
 *    için yanlış olurdu.
 * ⚠️ İKON YOK, bilerek: dört madde kısa bir metin şeridi. İkon eklemek onu
 *    özellik kartı ızgarasına çevirir ve hemen altındaki fiyat kartlarıyla
 *    yarışır.
 * ⚠️ ZEMİN `bg-bg` (sayfa gövdesi). Üstündeki panel sahnesi masaüstünde
 *    `#1c1c1f` ile bitiyor (gövde renginden 1 basamak, ölçümü
 *    `Capabilities.tsx:340` çevresindeki notta), mobilde zaten `bg-bg`.
 *    Altındaki fiyat bölümü `bg-panel` başlıyor; yani fiyatın üst kenarı
 *    eskisiyle aynı: koyu gövde, sonra panel. Ek yerleri 1440 ve 390'da
 *    piksel kesitiyle ölçüldü (27,27,30 ile 28,28,31; 27,27,30 ile 35,35,39).
 * ⚠️ BAŞLIK KADEMESİ `text-bolum` (bölüm başlığı) ve üstünde `.lab`: bu şerit
 *    kendi başına bir bölüm. `AraCagri` gibi iki sahne arasındaki kısa bir
 *    durak değil, o yüzden onun kart kademesini (`text-bolum-2`) kullanmıyor.
 * ⚠️ HAREKET: `Reveal` kalıbı; reduce-motion açıkken öğeler son hâlinde
 *    basılıyor (`lib/motion.ts`, `useReveal`), burada ayrıca koşul yazma.
 *    Ölçüldü: reduce açıkken sayfa tepesindeyken dört madde opaklık 1,
 *    dönüşüm yok; normal kipte aynı anda 0 ve 16px aşağıda bekliyor.
 */

type Madde = {
  baslik: string;
  govde: string;
  /** Yalnız vaka maddesinde. Bağlantı JSX'te sabit yazılı, gerekçe aşağıda. */
  vakaBaglantisi?: true;
};

const MADDELER: Madde[] = [
  /* KAYNAK: `lib/paketler.ts` "Test et" paketi: `ayl: 0` (:57), özet satırı
     "Ömür boyu 1 ölçüm" (:99), CTA `/register` (:62). Fiyat kartının notu
     "Ödeme gerekmez" (`Pricing.tsx:634`, `p.ayl === 0` dalı; numara
     2026-09-13'te iki kez kaydı, tutmazsa dizeyle ara).
     "Paket seçmeden önce" de doğru: ücretsiz kayıtta paket ya da ödeme adımı
     yok, adımlar Hesap, Site, İşletme, Rakipler, Kurulum
     (`panel/00-cekirdek.js:681` `WIZARD_STEPS` ve :1081-1083; Ödeme adımı
     yalnız `?paket=` ile gelen kayıtta açılıyor).
     ⚠️ Kota ÖMÜR BOYU 1 ölçüm: "her ay ücretsiz" gibi okunacak bir cümle
        yazma. */
  {
    baslik: "Önce ölçüm, sonra karar",
    govde:
      "İlk ölçümünüz ücretsiz, ödeme gerekmez. Paket seçmeden önce yapay zekâ cevaplarında nerede durduğunuzu görürsünüz.",
  },
  /* KAYNAK: `lib/sss.ts:353` ("Etki genelde bir hafta sonraki önce-sonra
     karşılaştırmasıyla değerlendirilir; yönü garanti edilemez"), :316 ("aynı
     soruya farklı cevaplar gelebiliyor"), :533 ("Çıktılar olasılıklı").
     Kodda karşılığı var: `services/boost/boostVerifier.js:30`
     `VERIFY_AFTER_DAYS = 7`. "Sonra" ölçümü, değişiklik yayına girdikten EN
     AZ 7 gün sonra alınan İLK TAM tarama (aynı dosya :344); öyle bir tarama
     yoksa değerlendirme bekliyor (`no_post_scan_yet`, :345). Tarama çoğu
     pakette haftalık, Kurumsal pakette günlük (`config/plans.js:23` notu ve
     :432); yani karşılaştırma pratikte 7 ile 14 gün arasında, tarama
     aksarsa daha geç. Sözleşme de belirli bir sonucu garanti etmiyor
     (`app/sozlesme/page.tsx:105`).
     ⚠️⚠️ "EN AZ" BİLEREK (2026-09-13 denetim bulgusu). Madde ilk yazımda
        "öncesini ve bir hafta sonrasını" diyordu: SSS'teki "genelde" payını
        düşürüp kaynağından güçlü bir cümle kuruyordu; bu şeridin işi tam
        tersi. "Tam bir hafta", "yedinci gün" gibi kesin bir süre yazma.
     ⚠️ "Garanti değil" başlığı bu maddeye yaslanıyor. Bir gün sonuç garantisi
        verilirse başlık ve madde birlikte değişmeli; `Hero.tsx:45-46` notu
        garanti yazmayı zaten yasaklıyor. */
  {
    baslik: "Öncesi ve sonrası",
    govde:
      "Bir değişikliğin etkisini, öncesini ve en az bir hafta sonrasını karşılaştırarak değerlendiriyoruz. Yapay zekâ cevapları değişken olduğu için sonucun yönünü garanti etmiyoruz.",
  },
  /* KAYNAK: ödeme altyapısında yalnız iyzico var
     (`services/payments/paymentService.js:2`; kodda başka ödeme sağlayıcısı
     yok, 2026-09-13'te tarandı). Footer'daki iyzico logo bandı
     (`Footer.tsx:425`) ve `VKN {KUNYE.vkn}` satırı (`Footer.tsx:390`) her
     sayfanın dibinde. KDV cümlesi fiyat bölümündekiyle aynı: "Fiyatlara KDV
     dahildir." (`Pricing.tsx:478`).
     ⚠️ "Kayıtlı" VERGİ KAYDI anlamında (10 haneli VKN, `lib/kunye.ts:49`).
        "Tescilli", ®, ™ YAZMA: marka tescili yok (`lib/kunye.ts:25-27`).
        ADRES YAZMA: kayıtlı adres ev adresi (`lib/kunye.ts:10-19`).
     ⚠️ VKN NUMARASINI BURAYA KOPYALAMA. Tek kaynak `KUNYE`; bu madde yalnız
        numaranın nerede yazdığını söylüyor. */
  {
    baslik: "Kayıtlı işletme, güvenli ödeme",
    govde:
      "Ödemeler iyzico üzerinden alınır, fiyatlara KDV dahildir. Vergi kimlik numaramız sayfanın en altında yazılı.",
  },
  /* KAYNAK: `app/basari-hikayeleri/vakalar.ts`. Dört metriğin her birinde
     `kaynak` alanı (araç ve dönem, :119-126) var ve detay sayfasında rakamın
     hemen altında basılıyor (`app/basari-hikayeleri/[dilim]/page.tsx:125`);
     metindeki diğer rakamların (480 gösterim, 38 tıklama) kaynağı Search
     Console ekran görüntüsünün açıklamasında (`vakalar.ts:216`).
     İki numara 2026-09-14'te kaydı (:81-88 ve :145 idi): vaka metnindeki
        "lider" iddiası kaldırılırken dosyaya kaynak yorumları eklendi. Madde
        metni etkilenmedi; vaka sayfası artık rakamın Google verisi olduğunu
        etiketin kendisinde de söylüyor.
     ⚠️ Taslak "her rakamın kaynağını yanına yazarak" diyordu. Yanında kaynak
        satırı olan yalnız dört metrik, gerisinin kaynağı görsel açıklaması;
        cümle ikisini birlikte kapsayacak biçimde kaynağa uyduruldu.
     ⚠️⚠️ BAĞLANTININ HEDEFİ DE DENETLENDİ (2026-09-13 denetim bulgusu).
        `/basari-hikayeleri` girişi "sayılar panelin kendi kayıtlarından
        geliyor" diyordu; dört metriğin kaynağı ise Search Console ve Google
        İşletme Profili (`vakalar.ts` `kaynak` alanları). Ziyaretçi "kaynağı
        yazılı" diye gönderildiği sayfanın ilk cümlesinde yanlış kaynak
        okuyordu. Giriş cümlesi kaynağa uyduruldu
        (`app/basari-hikayeleri/page.tsx`, `giris`); bu maddeyi değiştirirken
        o cümleyi de oku.
     ⚠️ İŞLETME ADI, LOGO VE RAKAM BURAYA GELMEZ (dosya başındaki not). */
  {
    baslik: "Yayımlanan vaka",
    govde:
      "Bir işletmeyle yaptığımız çalışmayı, rakamların kaynağını ve ekran görüntülerini ekleyerek yayımladık.",
    vakaBaglantisi: true,
  },
];

export function Guvence() {
  return (
    <section id="guvence" aria-labelledby="guvence-baslik" className="band bg-bg">
      <div className="wrap">
        <Reveal>
          <RevealItem as="p" className="lab">
            Nasıl çalışıyoruz
          </RevealItem>
          {/* ⚠️ `h2` RevealItem'ın İÇİNDE, `as="h2"` ile DEĞİL: RevealItem
              `id` geçirmiyor ve bölümün erişilebilir adı bu kimliğe bağlı
              (`aria-labelledby`). */}
          <RevealItem>
            <h2
              id="guvence-baslik"
              className="mt-4 font-display text-bolum leading-[1.1] font-semibold tracking-[-0.03em] text-balance text-t1"
            >
              Garanti değil, ölçüm sunuyoruz.
            </h2>
          </RevealItem>
        </Reveal>

        {/* ⚠️ `leading-snug` (1,375) başlıkta bilerek: dar sütunda başlık iki
            satıra iniyor (ölçüldü: 1440'ta "Kayıtlı işletme, güvenli ödeme"
            55px, 1024'te iki başlık). Aynı başlık dizesi `anlat/Surec.tsx`
            adım adlarında da `leading-snug` taşıyor.
            ⚠️⚠️ `lg`de maddeler ALT IZGARA (`grid-rows-subgrid`, iki satır:
               başlık ve gövde). Dört sütun tek sırada; başlıklardan biri iki
               satıra inince gövde metinleri sütunlar arasında aynı hizada
               başlasın diye. Düz ızgarayla 1440'ta üçüncü sütunun gövdesi bir
               satır (27px) aşağıdan başlıyordu, ekran görüntüsünde görüldü;
               alt ızgarayla dört gövde aynı y'de (ölçüldü: 1512, 1440, 1400,
               1024). `md`de iki sütun var ve başlıklar tek satıra sığıyor
               (768'de ölçüldü), orada gerek yok. Alt ızgarayı tanımayan
               tarayıcıda maddeler düz akışa düşer, yalnız hiza kaybolur.
            ⚠️ BAĞLANTI GÖVDEYLE AYNI HÜCREDE, ayrı bir alt ızgara satırında
               DEĞİL. Önce üçüncü satır olarak denendi: satır en uzun gövdenin
               altından başladığı için bağlantı kendi metninden 60px kopuk
               kalıyordu (ölçüldü ve 1440 ekran görüntüsünde görüldü).
            ⚠️ `lg:gap-y-0` alt ızgarayla birlikte: alt ızgara satır boşluğunu
               üst ızgaradan alıyor, 40px kalsaydı başlık ile gövdenin arasına
               girerdi (CSS kuralı, tarayıcıda ayrıca denenmedi). Başlık ile
               gövde arasını gövdedeki `mt-3` veriyor. */}
        <Reveal
          as="ul"
          className="mt-12 grid gap-x-8 gap-y-10 md:mt-16 md:grid-cols-2 lg:grid-cols-4 lg:gap-y-0"
        >
          {MADDELER.map((m) => (
            <RevealItem
              as="li"
              key={m.baslik}
              className="border-t border-line-2 pt-6 lg:row-span-2 lg:grid lg:grid-rows-subgrid"
            >
              <h3 className="font-display text-h4 leading-snug font-semibold tracking-[-0.015em] text-t1">
                {m.baslik}
              </h3>
              <div>
                <p className="mt-3 text-body leading-relaxed text-t2">{m.govde}</p>
                {/* ⚠️ `href` JSX'te SABİT, veri dizisinden okunmuyor: robots
                    nöbetçisi (`test/robots-noindex-celiskisi.test.js`) yalnız
                    kaynakta düz yazılmış `href="/..."` yollarını görüyor.
                    Diziden okunsaydı bağlantı taramanın dışında kalırdı.
                    ⚠️ Sınıf Hero'daki "Fiyatları incele" bağlantısının
                       (`Hero.tsx`, 2026-09-13'te :634) BİREBİR aynısı; üst
                       boşluk sarmalayıcıda,
                       sınıf dizesine eklenmedi ki ikisi ayrışmasın. */}
                {m.vakaBaglantisi && (
                  <div className="mt-2">
                    <a
                      href="/basari-hikayeleri"
                      className="group inline-flex min-h-11 items-center gap-1.5 text-sm text-t2 transition-colors duration-200 hover:text-t1"
                    >
                      Başarı hikayelerini okuyun
                      <ArrowRight className="size-4 shrink-0 transition-transform duration-200 group-hover:translate-x-0.5" />
                    </a>
                  </div>
                )}
              </div>
            </RevealItem>
          ))}
        </Reveal>
      </div>
    </section>
  );
}
