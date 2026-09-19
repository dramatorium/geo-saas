import { Giris } from "./anlat/Giris";
import { MasaSahnesi } from "./anlat/MasaSahnesi";
import { PanelSonuc } from "./Sonuc";
import { Bento } from "./anlat/Bento";

/**
 * ANLAT · Odak bölümünün yerine gelen anlatım bloğu.
 *
 * Odak tek bir kaydırma sahnesiydi (833 satır, sabitlenmiş metin + netlik bandı
 * + kurt videosu). Yerine ürünü adım adım anlatan bölümler geldi:
 *   O1 Giriş · O3 Masa sahnesi · Panel turu · O4 Bento · Yöntem · O5 Süreç
 *
 * ⚠️⚠️ O6 ÇAĞRI KARTI BLOKTAN ÇIKTI (2026-09-13, kullanıcının onayladığı plan:
 *    kapanış kartını SSS'nin sonrasına taşımak). Kart artık `page.tsx`te SSS
 *    ile İletişim arasında; bileşen yine `anlat/Cagri.tsx`, dosya adı ve O6
 *    numarası değişmedi.
 *    Gerekçe: kart bloğun kapanışıydı ama blok sayfanın ilk üçte birinde
 *    bitiyor, ardından Kimler, panel sahnesi, fiyat ve SSS geliyor. Kapanış
 *    kartı ziyaretçinin sorularını cevapladıktan SONRA daha doğru yerde.
 *    Kartın bıraktığı eylem boşluğunu iki düğme dolduruyor: bloğun içinde
 *    Süreç listesinin altındaki düğme (`anlat/Surec.tsx`, aynı gün eklendi)
 *    ve Kimler ile panel sahnesi arasındaki `AraCagri` bandı. Ölçüm
 *    `AraCagri.tsx` başında; Süreç düğmesi kalkarsa hero ile ilk eylem arası
 *    10 ekranı aşıyor (1440x900'de 10,58 ekran ölçüldü).
 *    2026-09-14'ten beri Bento ile Süreç arasında Yöntem bloğu da var;
 *       Süreç düğmesi kalkarsa aralık o ölçümden de uzun olur. Güncel sayılar
 *       `Yontem.tsx` başında.
 *    ⚠️ Geri almak: `import { Cagri } from "./anlat/Cagri";` ekle, Bento +
 *       Süreç kabının hemen altına `<Cagri />` koy, `page.tsx`teki satırı ve
 *       notunu sil. Aşağıdaki zemin notlarını da eski hâline çevir: Süreç
 *       kabının alt geçişi yeniden çağrı bandına iner.
 *
 * ⚠️⚠️ PANEL TURU BLOĞUN İÇİNE ALINDI (2026-09-13). Önceden hero ile bu blok
 *    arasındaydı; kullanıcı masa sahnesini gösterip "bu panel şeyini buranın
 *    altına getir" dedi. Bileşen yine `Sonuc.tsx`, `#nasil` çapası onunla
 *    birlikte taşındı (menüdeki "Nasıl çalışır" buraya iniyor).
 *
 * ⚠️⚠️ O2 REHBER GALERİSİ ÇIKARILDI (2026-09-13). Beş kartının dördü sayfada
 *    zaten vardı: üçü Bento'nun kartlarıyla aynı vaat, biri Capabilities'teki
 *    cümlenin harfi harfine aynısı. Yerine yeni bölüm konmadı; aday bölümler
 *    (kurulum güvencesi, ölçüm döngüsü şeridi) jüride kaldırmanın gerisinde
 *    kaldı, çünkü düğmesiz aralığı yeniden uzatıyor ve bazı cümleleri koddan
 *    fazlasını vaat ediyordu.
 *    2026-09-14: BENTO İLE SÜREÇ ARASINA "NASIL ÖLÇÜYORUZ" GELDİ
 *       (`Yontem.tsx`; ziyaretçi değerlendirmesinin 4.2 ve 5. bulguları:
 *       ölçüm yöntemi sayfada hiç tanımlı değildi). Elenen şerit DEĞİL ve
 *       jürinin iki gerekçesi ölçülerek karşılandı: her cümle bir dosya:satıra
 *       bağlı, düğmesiz aralık önce ve sonra ölçüldü (sayılar ve yazılmayan
 *       cümlelerin listesi `Yontem.tsx` başında). Bloğun O numarası yok,
 *       mevcut numaralar kaymasın diye.
 *       Geri almak: import ve `<Yontem />` satırı; dosya kalabilir.
 *    ⚠️ Aynı gün fiyattan hemen önce AYRI bir güven şeridi eklendi
 *       (`Guvence.tsx`). O bu bloğun içinde değil ve her maddesinin kaynağı
 *       dosyasında yazılı; buradaki jüri kararıyla çelişmiyor.
 *    ⚠️ `Galeri.tsx` SİLİNMEDİ, parkta. Geri almak: import ve `<Galeri />`
 *       satırı. O2 numarası bilerek boş bırakıldı; dosya başlıkları O3..O6.
 *
 * ⚠️ ZEMİN İKİ KADEMELİ (2026-09-12; kap listesi 2026-09-13'te güncellendi).
 *    Bloğun geneli sayfanın gövde rengi (`--color-bg`, #1b1b1e); ÜÇ kap
 *    sipsiyah (`--color-gece`, #050505):
 *      1. GİRİŞ: üstündeki hero'nun dip sönümü aynı renkle bitiyor
 *         (`.hero-dip-sonum`), aralarında kenar yok
 *      2. PANEL TURU (`bg-gece`)
 *      3. BENTO + YÖNTEM + SÜREÇ: renkli kartlar ve cihaz o zeminde patlıyor
 *         (Yöntem 2026-09-14'te bu kaba girdi; kendi zemini ve dikey dolgusu
 *         yok, yani kabın iki ucundaki geçiş kuralları değişmedi)
 *    2 ile 3 yan yana, tek siyah zemin gibi okunuyor. Gövde renginde kalan tek
 *    bölüm aradaki masa sahnesi.
 *    ⚠️ BLOĞUN SONU ARTIK 3. KAP (2026-09-13, çağrı kartı çıkınca). Kabın
 *       48px'lik alt geçişi (`.anlat-gece`) `--color-bg`de bitiyor ve altına
 *       doğrudan Kimler (`Buyume`) geliyor:
 *         · masaüstünde Kimler sahnesi #1b1b1e ile başlıyor, ekranı
 *           kapladıktan SONRA kreme açılıyor (`Buyume.tsx` dosya başı); ek
 *           yerinin iki yanı aynı renk, kenar yok
 *         · mobilde (`lg` altı) Kimler baştan krem ve bu kabın alt geçişi
 *           orada KAPALI (`max-lg:bg-none`). Kart taşınınca 48px'lik geçiş
 *           doğrudan kremin üstüne düştü: siyah, gri şerit, krem art arda
 *           geliyordu (390'da görüldü; ek yerinin hemen üstü 26,26,29, altı
 *           krem). Artık siyah doğrudan kreme kesiliyor, girişteki kapla aynı
 *           çözüm. Kart buradayken de gövde renginden kreme keskin bir kenar
 *           vardı; kenar yeni değil, üst yanının rengi değişti
 *         · `max-lg` sınırı Kimler'in dal seçimiyle aynı yerde: `Buyume.tsx`
 *           masaüstü dalını `(min-width: 1024px)` ile seçiyor, Tailwind `lg`
 *           de 1024px. Biri değişirse ikisi ayrışır ve 1024 civarında ya
 *           geçiş kreme düşer ya siyah koyu griye sert kesilir
 * ⚠️ Odak.tsx SİLİNMEDİ, yalnız `page.tsx`ten çıkarıldı. Geri almak tek satır.
 */
export function Anlat() {
  return (
    <div className="anlat-blok">
      {/* ⚠️ GİRİŞ SİYAH KABIN İÇİNDE (2026-09-12 kullanıcı: panel bölümünü
          gösterip "siyah olsun ... buraya kadar" dedi, sınır bu bölümün
          sonu). O gün üstünde panel bölümü vardı; 2026-09-13'ten beri üstünde
          hero var ve hero'nun dip sönümü de aynı siyahla bitiyor, yani
          aralarında yine kenar yok. Galeri çıkmadan önce altında galeri
          duruyordu; o da gövde rengindeydi.
          ⚠️⚠️ BU KAPTA ALT GEÇİŞ KAPALI (2026-09-13, galeri çıkınca). Kabın
             48px'lik geçişi gövde grisine iniyordu ve hemen altında koyu masa
             görseli başlıyordu: siyah, gri şerit, koyu görsel art arda gelince
             görselin üstünde açık bir çizgi okunuyordu (1440 ve 390'da
             görüldü). Artık siyah kesintisiz iniyor, geçişi masa sahnesinin
             kendi TEPE SÖNÜMÜ yapıyor (`MasaSahnesi.tsx`).
          ⚠️ `.anlat-gece` sınıfına DOKUNULMADI: Bento + Süreç kabı
             masaüstünde hâlâ o geçişe muhtaç (mobilde kapalı). Altında
             2026-09-13'e kadar gövde renkli çağrı bandı vardı, bugün Kimler
             var (zemin notu dosya başında). */}
      <div className="anlat-gece" style={{ backgroundImage: "none" }}>
        <Giris />
      </div>
      <MasaSahnesi />
      {/* ⚠️ PANEL TURU SİYAH KABIN İÇİNDE. Üstündeki masa sahnesinin görseline
          PİŞMİŞ alt sönüm `--color-gece` ile bitiyor, altındaki Bento + Süreç
          kabı da aynı renk; yani üç bölüm tek siyah zeminde, arada kenar yok.
          ⚠️ `bg-gece` ŞART: turun yapışkan sahnesi saydam; kap zeminsiz olursa
             blok zemini (gövde grisi) arkadan görünür ve iki siyah bölümün
             arasında gri bir şerit çıkar. */}
      <div className="relative bg-gece">
        <PanelSonuc />
      </div>
      {/* ⚠️ SİPSİYAH ARA BÖLGE (2026-09-12 kullanıcı: "bundan sonrası sip
          siyah olabilir şu diğer yere kadar", o gün masa sahnesini ve çağrı
          bandını sınır gösterdi). Blok geneli gövde rengi (#1b1b1e); bento ve
          süreç `--color-gece` (#050505) üstünde duruyor: renkli bento kartları
          ve cihaz o zeminde patlıyor.
          ⚠️ İKİ UCU DA BAĞLI, birini değiştirirsen ikisine de bak:
             · ÜST: hemen üstünde panel turunun `bg-gece` kabı var, iki siyah
               yan yana (2026-09-13'e kadar orada masa sahnesinin görseline
               pişmiş alt sönüm vardı, o da bu renkle bitiyordu).
             · ALT: bu kap BLOĞUN SONU (2026-09-13, çağrı kartı SSS'nin altına
               taşındı) ve altına doğrudan Kimler geliyor.
               MASAÜSTÜ: kabın kendi 48px alt geçişi gövde rengine dönüyor;
               Kimler sahnesi #1b1b1e başladığı için ek yeri temiz (ölçüldü,
               1440: geçişin son pikseli ile Kimler'in ilk pikseli ikisi de
               27,27,30). Geçişi masaüstünde kapatırsan siyahtan koyu griye
               sert bir çizgi çıkar.
               MOBİL (`max-lg:bg-none`): Kimler krem başlıyor, geçiş KAPALI;
               gerekçe dosya başındaki zemin notunda. Sınıf `.anlat-gece`yi
               yenebiliyor çünkü o kural `@layer base` içinde.
          2026-09-14: kabın içinde artık üç bölüm var, Bento ile Süreç
             arasında Yöntem ("Nasıl ölçüyoruz"). Kendi zemini yok; üst ve alt
             boşluğunu Bento'nun ve Süreç'in dolgusu veriyor (`Yontem.tsx`). */}
      {/* ⚠️⚠️ 2026-09-19: `Yontem` ("Nasıl ölçüyoruz") ve `Surec` ("Kurulumdan
          ilk ölçüme, dört adım") SAYFADAN ÇIKARILDI (kullanıcı: "zaten
          dashboard ve 3'lü renkli kart kısmında hepsini basitçe anlatıcaz").
          İkisinin işini artık `GeoAnlatim` içindeki dört adımlı panel bloğu
          ve Bento'nun kartları görüyor.
          ⚠️ DOSYALAR SİLİNMEDİ (`Yontem.tsx`, `anlat/Surec.tsx`,
             `anlat/surecAdimlari.tsx`, `anlat/SurecSimgeleri.tsx` duruyor);
             geri almak importları ve iki satırı geri koymak.
          ⚠️⚠️ ZEMİN BOŞLUĞU: Yöntem'in kendi zemini yoktu, üst ve alt boşluğunu
             Bento'nun ve Süreç'in dolgusu veriyordu. İkisi birden gidince bu
             kabın altında yalnız Bento kaldı; kabın alt kenarı artık Bento'nun
             kendi alt dolgusuyla bitiyor. Buraya yeni bir bölüm koyacaksan
             önce o dolguyu ölç. */}
      <div className="anlat-gece max-lg:bg-none">
        <Bento />
      </div>
    </div>
  );
}
