import Image from "next/image";
import { ENGINES } from "@/components/ui/EngineLogos";

/**
 * ANLAT · O1 — GİRİŞ
 *
 * Odak bölümünün yerini alan beş bölümün ilki. Odak kaydırmaya bağlı 18 satırlık
 * bir sahneydi; burada aynı argüman ortalanmış, sabit ve kısa bir girişe indi.
 *
 * ⚠️ METİN ODAK'TAN DEVRALINDI VE O METİN BİR DÜRÜSTLÜK FİLTRESİNDEN GEÇMİŞTİ.
 *    Odak.tsx'teki uzun yorumda elenen iddialar ve gerekçeleri tek tek yazılı:
 *    "sitende biz yayına alıyoruz" (fiyat tablosuyla çelişiyordu), "motorlar
 *    yeniden tarayınca tekrar sorarız" (otomatik yeniden ölçüm ima ediyordu),
 *    "sekiz motor sekiz ayrı cevap" (karşılığı olan ekran sayfadan çıkınca
 *    doğrulanmamış kaldı). Buraya vaat EKLEME; bu bölüm yalnız problemi kuruyor,
 *    ürün vaadi aşağıdaki bölümlerin işi.
 * ⚠️ MOTOR SAYISI İDDİA EDİLMİYOR. Sayı yalnız logo şeridinde ve o şerit
 *    `ENGINES` üzerinden `ALL_ENGINES`e bağlı, nöbetçi testi var. Metne
 *    "sekiz motor" yazma, şeritle metin ayrışır.
 */
export function Giris() {
  return (
    <section className="band-genis" aria-labelledby="anlat-giris-baslik">
      <div className="wrap">
        <div className="mx-auto max-w-[48rem] text-center">
          {/* ⚠️⚠️ MASKOT, BÜYÜTEÇLİ POZ (2026-09-13 kullanıcı: "bunun yukarısında
              kurt maskotumuz olsun poz versin", dört pozdan "büyüteçli olanı
              koy"). Elenenler: uzağa bakan, omuz silken, seslenen.
              ⚠️ ÜRETİM: `gpt_image_2`, markanın mat kurdunun üç görünüşlü
                 referans sayfasıyla (Bento ve masa sahnesiyle aynı kaynak),
                 düz gri stüdyo zemininde; arka plan Higgsfield'ın kaldırıcısıyla
                 alındı, saydam kenar kırpıldı, 355x720 webp.
              ⚠️ BU POZ BAŞKA YERDE KULLANILMIYOR ve kullanılmamalı. Kullanıcının
                 kalıcı şartı: her yerde ayrı poz. Yeni bir yere kurt gerekirse
                 yeni poz üret.
              ⚠️ DEKORATİF: `alt=""`. Bölümün anlamını başlık taşıyor; ekran
                 okuyucunun "büyüteçli kurt" duyması bir şey katmıyor.
              ⚠️ `style={{ width: "auto" }}` ŞART: yükseklik sınıfla veriliyor,
                 genişlik verilmezse Next tek boyutun değiştiği uyarısını basıyor.
              ⚠️ Görsel değişirse dosya adını da değiştir; aynı yola yazmak
                 `_next/image` önbelleğini geçersiz kılmıyor. */}
          <Image
            src="/img/anlat/kurt-buyutec.webp"
            alt=""
            width={355}
            height={720}
            sizes="(min-width: 1024px) 114px, 84px"
            className="mx-auto mb-7 h-[170px] lg:h-[230px]"
            style={{ width: "auto" }}
          />
          {/* ÜST ETİKET — sitenin kendi editoryal idiyomu (Capabilities'te de
              aynı mono/tracking değerleri). Yeni bir stil getirmiyor, mevcut
              olanı bu bloğa taşıyor. */}
          {/* ⚠️ ÜST ETİKET KALDIRILDI (2026-09-20, PDF çalışması: "bu yazı
              kaldırılabilir"). Metin "Yapay zekâ görünürlüğü" idi ve hemen
              altındaki başlık zaten aynı şeyi söylüyordu.
              ⚠️ `.etiket` sınıfı DURUYOR, aşağıdaki motor şeridi başlığı da
                 onu kullanıyor; sınıfı silme. Geri istenirse bu blok
                 `<p className="etiket">Yapay zekâ görünürlüğü</p>` olarak
                 döner ve başlığın `mt-6`sı yeniden anlamlı olur. */}
          <h2
            id="anlat-giris-baslik"
            /* ⚠️ `text-bolum` (2026-09-13, kullanıcının onayladığı "tek bölüm
               başlığı ölçeği" planı). Önce `text-bolum-2` (36px) idi ve iki
               gerekçesi vardı: bir tur `bolum` denenmiş, 1440px'te 68px'e
               çıkıp dört satıra yayılmış ve hemen altındaki imza cümlesiyle
               (`text-anlati`) yarışmıştı. İkisi de kalktı: imza cümlesi
               ("Görünmüyorsunuz.") aynı gün kullanıcı isteğiyle kaldırıldı ve
               `bolum` artık 1440px'te 56px. Ölçüldü (aynı gün, yerel sunucu):
               1440px'te 3 satır, 1024px'te 2 satır, 390px'te 28px ile 3 satır.
               Geri almak için `text-bolum-2`. */
            className="mt-6 font-display text-bolum leading-[1.12] font-semibold tracking-[-0.03em] text-balance text-t1"
          >
            {/* ⚠️ 09-20 (PDF çalışması): "yapay zekânın cevabında yer almak
                başka" -> "yapay zekâda görünmek başka". Kısaldı ve iki yarı
                birbirine simetrik oldu. */}
            Google&rsquo;da görünmek başka, yapay zekâda görünmek başka.
          </h2>

          {/* SON CÜMLE ONARILDI (2026-09-14, ziyaretçi değerlendirmesi, sentez 4.9).
              Eskisi: "Markanız orada değilse, geride değilsiniz." Devamı olan
              imza cümlesi ("Görünmüyorsunuz.") 09-13'te kaldırılınca cümle
              yarım kaldı ve dört personanın dördü onu "sorun yok" diye okudu.
              Yeni cümle ürün vaadi değil, problem cümlesi (dosya başındaki
              kural); motor sayısı da yok. Dayanak: aynı fikir SSS'de, Faq.tsx
              "GEO neden önemli?" cevabı (09-14 itibarıyla :72, "bir AI
              cevabında geçmiyorsanız kullanıcı sizi hiç görmüyor"). Burada
              bilerek daha temkinli: "görmeyebilir".
              Geri almak için eski cümleyi yaz; ama devamı olmadan ters okunur. */}
          {/* ⚠️ 09-20 (PDF çalışması): paragraf kullanıcının yazdığı cümleyle
              değişti. Yapı aynı kaldı (Google -> yapay zekâ karşıtlığı), ama
              "seçenek" metaforu geldi ve kapanış sertleşti: "görmediğini bile
              bilmiyor". 09-14'te bilerek temkinli yazılmış "görmeyebilir"in
              yerine geçiyor; karar kullanıcının. */}
          <p className="mx-auto mt-6 max-w-[38rem] text-lead leading-relaxed text-t3">
            Google size sayfalar verir, 10. sırada olsanız bile müşteri sizi
            bulabilir. Yapay zekâ ise müşteriye sadece birkaç tane seçenek sunar;
            eğer o seçenekler arasında yoksanız müşteri sizi görmediğini bile
            bilmiyor.
          </p>

          {/* ⚠️⚠️ İMZA ANI VE ARDINDAKİ PARAGRAF KALDIRILDI (2026-09-13 kullanıcı,
              bu bloğu gösterip "şunu kaldır"). Giden metin:
                "Görünmüyorsunuz." (text-anlati, sayfanın tek imza cümlesi)
                "İkinci sayfa yok; kullanıcı sizi görmediğini bile bilmiyor.
                 Üstelik her platformun cevabı aynı değil. ChatGPT sizi
                 önerebilir, Gemini önermeyebilir. Yani bir yerde görünür olmak,
                 her yerde görünür olduğunuz anlamına gelmiyor."
              Geri istenirse iki `<p>` buraya, ilk paragrafın altına döner
              (imza `mt-12 font-display text-anlati leading-[0.98] font-semibold
              tracking-[-0.045em] text-t1`, paragraf `mx-auto mt-8 max-w-[38rem]
              text-lead leading-relaxed text-t3`).
              ⚠️ Motor şeridi KALDI; "her platformun cevabı aynı değil" fikri
                 artık yalnız şeridin kendisiyle taşınıyor.
              NOT (2026-09-14): imza gidince ilk paragrafın son cümlesi yarım
                 kaldı ve ters okundu; yarım kalan cümle onarıldı (gerekçe
                 paragrafın üstündeki notta). */}
        </div>

        {/* MOTOR ŞERİDİ — Odak'tan taşındı, erişilebilirlik davranışı korunarak.
            ⚠️ ADLAR `sr-only sm:not-sr-only` İLE GİZLENİYOR, `hidden` İLE DEĞİL.
               `hidden` = `display:none`, yani dar ekranda motor adları
               erişilebilirlik ağacından da düşüyor ve ekran okuyucu şeritten
               hiçbir şey duymuyordu.
            ⚠️ `kisa` taşıyan iki satır (Google AI Overviews / AI Mode) dar
               ekranda da yazı gösteriyor: ikisi aynı Google işaretini paylaşıyor
               ve işaret tek başına hangisi olduğunu söylemiyor.
            ⚠️⚠️ `opacity-45` KALDIRILDI (2026-09-13, kullanıcının onayladığı cila
               planı: motor logolarının kontrastı). `text-t3` %45 opaklıkla
               #050505 zeminde 2,20:1 veriyordu, yazı da ikon da neredeyse
               görünmüyordu; %100'de 7,11:1 (WCAG formülüyle hesaplandı).
               `grayscale` KALDI: planda yalnız opaklık vardı.
               Geri almak için satır sınıfına `opacity-45` ekle. */}
        {/* ⚠️ 09-20 (PDF çalışması): "Ölçtüğümüz yüzeyler" -> "Ölçtüğümüz yapay
            zekâ motorları". "Yüzey" iç jargondu; ziyaretçiye ne ölçtüğümüzü
            söylemiyordu. */}
        <p id="giris-motorlar" className="etiket mt-20 block text-center">
          Ölçtüğümüz yapay zekâ motorları
        </p>

        {/* ——— OTOMATİK DÖNEN ŞERİT (2026-09-20, PDF: "otomatik dönen bar yap,
            böyle dikkat çekmiyor") ———
            ⚠️⚠️ RAY İKİ KEZ BASILIYOR ve ikincisi `aria-hidden`. Kusursuz
               döngü böyle kuruluyor: animasyon rayı tam yarısı kadar
               kaydırıyor (`-50%`), ikinci kopya boşluğu dolduruyor ve başa
               dönüş görünmüyor. İkinci kopya ekran okuyucuya okunursa sekiz
               motor on altı kez duyulur.
            ⚠️⚠️ ERİŞİLEBİLİRLİK AĞACI KORUNDU: adlar hâlâ `sr-only`; eski
               şeritte `hidden` denenip motor adlarının ağaçtan düştüğü
               ölçülmüştü, o tuzağa dönme.
            ⚠️ `prefers-reduced-motion` AÇIKKEN ANİMASYON YOK ve şerit eski
               sarmalı düzenine dönüyor (globals.css). Sonsuz yatay hareket
               vestibüler rahatsızlık üretir; bu, kapatılması gereken bir
               animasyon.
            ⚠️ İMLEÇ ÜSTÜNDEYKEN DURUYOR: okunamayan bir şeritte ad aramak
               sinir bozucu. Duraklatma CSS'te (`:hover`), JS yok.
            ⚠️ Kaptaki `mask-image` iki uçta yumuşak kesim veriyor; kaldırırsan
               logolar kenarda aniden kırpılır. */}
        <div
          className="okami-serit mt-7"
          role="group"
          aria-labelledby="giris-motorlar"
        >
          {[0, 1].map((kopya) => (
            <ul
              key={kopya}
              className="okami-serit-ray"
              aria-hidden={kopya === 1 ? true : undefined}
            >
              {ENGINES.map((e) => (
                <li
                  key={e.name}
                  /* Duruyorken renksiz ve soluk; imleç gelince kendi marka
                     rengine dönüp tam opaklığa çıkıyor. 09-19'da bu efekt
                     yanlışlıkla `Odak.tsx`e yazılmıştı ve o dosya sayfada
                     render EDİLMİYOR, yani hiç yayına çıkmadı. */
                  className="inline-flex shrink-0 items-center gap-2 text-sm font-normal text-t3 grayscale transition-[color,filter] duration-300 ease-out hover:text-t1 hover:grayscale-0"
                >
                  <span className="grid size-[20px] shrink-0 place-items-center">
                    {e.icon}
                  </span>
                  {/* ⚠️ Kısa etiket `aria-hidden`: tam ad hemen yanındaki
                      `sr-only` kalemde zaten okunuyor, ikisi birden okunsa
                      "AI Mode Google AI Mode" diye çift anons olurdu. */}
                  {e.kisa ? (
                    <span aria-hidden className="sm:hidden">
                      {e.kisa}
                    </span>
                  ) : null}
                  <span className="sr-only sm:not-sr-only">{e.name}</span>
                </li>
              ))}
            </ul>
          ))}
        </div>
      </div>
    </section>
  );
}
