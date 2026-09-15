"use client";

import { useId } from "react";
import { Button } from "@/components/ui/Button";
import { ADIMLAR } from "./surecAdimlari";
import { SimgeKarosu, SimgeTanimlari } from "./SurecSimgeleri";

/**
 * ANLAT · O5 · DÖRT ADIM
 *
 * ⚠️⚠️ TELEFON KALDIRILDI (2026-09-13). Kullanıcı telefondaki kurulum ekranını
 *    gösterip "bu yer gerekli mi" diye sordu, ardından "kaldır" dedi.
 *    Kaldırma telefonla SINIRLI tutuldu: başlık ve dört adım kaldı, çünkü
 *    çağrı bandı "Kurulum dört adım" diyor (`Cagri.tsx`) ve bölüm tamamen
 *    gitseydi o cümle boşta kalırdı.
 *    ⚠️ Çağrı bandı o gün bu bölümün hemen altındaydı; 2026-09-13 iskelet
 *       planında SSS'nin arkasına taşındı. Cümle hâlâ bu listeye atıf
 *       yapıyor: bu bölümü kaldırırsan orayı da düzelt.
 *    ⚠️ Önceki sürüm (sabitlenmiş kaydırma pisti + telefon + adıma göre değişen
 *       ekran) SİLİNMEDİ: `SurecTelefonlu.tsx`. Klasör git'te henüz
 *       izlenmiyor, o dosya tek yedek. Geri almak için oradaki nota bak.
 * ⚠️ Kaydırma pisti ve seçili adım durumu da gitti: ikisi yalnız telefondaki
 *    ekranı sürmek içindi. Adımların hepsi AÇIK ve statik, tıklama yok;
 *    telefonsuz bir listede açılır kapanır satır yalnız metni saklıyordu.
 * ⚠️⚠️ DÖRT ADIM ÜRÜNÜN GERÇEK SİHİRBAZINDAN: `panel/01-sihirbaz.js`,
 *    `wizardStepContent()`. Liste onun aynası; adım eklemeden önce sihirbaza
 *    bak. `ADIMLAR[i].ekran` burada kullanılmıyor ama yedek dosya ve
 *    `anlat-test` sayfası kullanıyor, alanı silme.
 * ⚠️ "use client" KALDI: `surecAdimlari.tsx` istemci modülü olabilir ve bir
 *    sunucu bileşeni oradan değer içe aktaramaz. 2026-09-13'ten beri içe
 *    aktarılan `Button` da istemci bileşeni. 2026-09-14'ten beri bileşende bir
 *    kanca da var: `useId`, simge karolarının SVG kimlikleri için (aşağıda).
 *    Bu not o güne kadar "bu bileşende kanca yok" diyordu.
 * ⚠️⚠️ SOLA YASLI (2026-09-13 hizalama kuralı; kuralın metni globals.css'te
 *    başlık jetonlarının yanında). Başlık ve lede ortalıydı, altındaki adım
 *    listesi sola yaslıydı; ekranda iki ayrı eksen okunuyordu. Metin sola
 *    alındı.
 *    KOLON YALNIZ 768px ALTINDA ORTADA (2026-09-14, yatay şerit; aşağıda).
 *       Bu not "kolon ortada KALDI (`mx-auto max-w-[40rem]`)" diyordu. O
 *       sınıflar duruyor, ama `md:mx-0 md:max-w-none` onları 768px ve üstünde
 *       kaldırıyor: başlık, şerit ve teklif satırı `.wrap`in sol kenarında.
 *    ⚠️ Lede'nin `mx-auto`su da bu yüzden kalktı: 34rem'lik paragraf 40rem'lik
 *       kolonda ortalanınca sol kenarı başlığın 3rem içinde kalıyordu.
 *    Geri almak için başlık kabına `text-center`, lede'ye `mx-auto`.
 * YATAY ŞERİT (2026-09-14, kullanıcı kararı; iki bölümün önizlemesini
 *    görüp onayladı). Dört adım 40rem'lik tek kolonda alt alta duruyordu ve
 *    geniş ekranda kolonun iki yanı boştu. Şimdi:
 *      · 1024px ve üstü: dört adım yan yana, numaralar ince bir çizgiyle bağlı
 *      · 768-1023px: 2x2 (dört sütun 1024'te zaten 216px'e iniyor)
 *      · 768px altı: dikey liste, mobil sınıfların hiçbiri değişmedi; yalnız
 *        karolar geldi (aşağıda)
 *    Izgara bileşende Tailwind sınıflarıyla, HEPSİ md, lg ya da xl önekli.
 *    `li` 768 ve üstünde `ol`un dört satırını alt ızgarayla
 *    (`md:grid-rows-subgrid`) paylaşıyor: karo, numara, ad ve not yan
 *    sütunlarda aynı satırlarda, ad iki satıra bölünse de notlar aynı hizada
 *    başlıyor. İçerik `span`i `md:contents` ile açılıyor, ad ve not doğrudan
 *    ızgaranın öğesi oluyor. Ad ve not üst hizalı, bilerek (önizleme jürisi).
 *    Bağlantı çizgisi, 2x2'de ilk satırın alt payı ve karo ölçüleri sınıfla
 *    yazılamadı: `globals.css`, `.surec-serit` ve `.surec-karo`.
 *    SÜTUN ARALIĞI ÜÇ YERDE SENKRON: bu `ol` (`md:gap-x-8 xl:gap-x-10`),
 *       `Yontem.tsx` `dl`i ve `.surec-serit` çizgisinin sağ ucu. Yöntem'in 2.
 *       sütunu Süreç'in 3. adımıyla aynı x'te başlıyor.
 *    `li` İÇ SIRASI CSS'E BAĞLI: karo ilk çocuk, numara ilk `span`, not son
 *       `span`in son `span`i. Sıra değişirse `.surec-serit` seçicileri yanlış
 *       öğeyi tutar.
 *    Geri almak için (tek kolon): başlık kabından, `ol`dan, `li`den,
 *       numaradan, içerik ve not `span`inden ve teklif kabından md, lg ve xl
 *       önekli sınıfları sil, `ol`dan `surec-serit`i kaldır. Karolar da
 *       gidecekse aşağıdaki notu uygula.
 * SİMGE KAROLARI (2026-09-14, kullanıcı kararı: "Simge karoları",
 *    seçenek 1; önizlemesini görüp onayladı). Her adımın üstünde 88px'lik
 *    grafit karo ve iki tonlu simge; 768px altında 64px ve adımın adıyla aynı
 *    sol kenarda. Görünüm ve gerekçeler `SurecSimgeleri.tsx` başında; hangi
 *    adımın hangi simgeyi aldığı `surecAdimlari.tsx` `simge` alanında.
 *    · 768 ve üstü: karo `li` ızgarasının 1. satırı (`md:row-span-4`; karosuz
 *      şerit 3 satırdı); karonun altından numara satırının üstüne 28px.
 *    · 768 altı: `li` sarıyor, karo tam genişlikte kendi satırına geçiyor
 *      (`globals.css`, mobil karo kuralı ve katman notu).
 *    · SÜS: `aria-hidden`, erişilebilir ad adımın metni. Hareket yok.
 *    Geri almak için: `li` içindeki `SimgeKarosu`, bölümdeki `SimgeTanimlari`
 *       ve `useId` satırlarını sil; `md:row-span-4`ü `md:row-span-3` yap;
 *       globals.css'te `.surec-karo` kurallarını sil ve çizginin `top`
 *       değerini `calc(0.625rem - 0.5px)` yap.
 * ⚠️⚠️ LİSTENİN ALTINDAKİ DÜĞME (2026-09-13, kullanıcının onayladığı iskelet
 *    planı). Kapanış kartı (`Cagri.tsx`) SSS'nin arkasına taşınınca anlatı
 *    bölümünün sonunda bölüm içi bir eylem kalmıyordu; dört adımı okuyan kişi
 *    burada başlayabilsin.
 *    ⚠️ "İlk ölçümünüz ücretsiz." SATIRININ KAYNAĞI: `lib/paketler.ts`, "Test
 *       et" paketi `ayl: 0` (:57), özet "Ömür boyu 1 ölçüm" (:99), CTA
 *       `/register` ve o akışın gerçekten çalıştığı notu (:59-62);
 *       fiyat kartındaki "Ödeme gerekmez" (`Pricing.tsx:634`, `p.ayl === 0`
 *       dalı; numara 2026-09-13'te iki kez kaydı, tutmazsa dizeyle ara).
 *       Ücretsiz kademe değişirse bu satırı da değiştir.
 *    ⚠️ `variant` VERİLMEDİ, bilerek: ana düğmenin görünümü `Button.tsx`
 *       varsayılanından geliyor (aynı gün "tek ana düğme rengi" kalemi).
 *    ⚠️ `data-ana-eylem` (2026-09-13, denetim bulgusu): mobil alt çubuk
 *       (`MobilKabuk.tsx`) bu düğme ekrandayken çekiliyor, iki "Ücretsiz
 *       başla" aynı ekranda durmasın. `Button` özniteliği `rest` ile `a`ya
 *       geçiriyor. Düğmeyi taşırsan işareti yanında götür.
 */
export function Surec() {
  /* SVG kimlikleri (gerekçe `SurecSimgeleri.tsx` başında). `useId` sunucuda ve
     istemcide aynı değeri veriyor; `url(#...)` içinde sorun çıkarabilecek
     karakterler (iki nokta gibi) iki tarafta da aynı biçimde ayıklanıyor, yani
     hidrasyon uyuşuyor. `LivePanel.tsx` de kimliği ayıklayarak kullanıyor. */
  const simgeKimligi = useId().replace(/[^a-zA-Z0-9_-]/g, "");

  return (
    <section aria-labelledby="anlat-surec-baslik" className="band-genis">
      <SimgeTanimlari kimlik={simgeKimligi} />
      <div className="wrap">
        <div className="mx-auto max-w-[40rem] md:mx-0 md:max-w-none">
          <h2
            id="anlat-surec-baslik"
            className="font-display text-bolum leading-[1.15] font-semibold tracking-[-0.025em] text-balance text-t1"
          >
            Kurulumdan ilk ölçüme, dört adım.
          </h2>
          <p className="mt-4 max-w-[34rem] text-lead leading-relaxed text-t3">
            Kurulum kasıtlı olarak kısa. Sitenizi bir kez tanıtıyorsunuz, geri
            kalanını Okami çıkarıyor.
          </p>
        </div>

        {/* Yatay şerit ve karolar: gerekçe, geri alma ve CSS'e bağlı iç sıra
            dosya başında. 768 ve üstünde lede'den karoya `md:mt-16` (4rem);
            Yöntem'de başlıktan ilk ayraca da 4rem. */}
        <ol
          className="surec-serit mx-auto mt-14 max-w-[40rem] md:mx-0 md:mt-16 md:grid md:max-w-none md:grid-cols-2 md:gap-x-8 lg:grid-cols-4 xl:gap-x-10"
          aria-label="Kurulum adımları"
        >
          {ADIMLAR.map((a, i) => (
            <li
              key={a.ad}
              className="flex items-start gap-4 border-t border-line-2 py-5 first:border-0 md:relative md:row-span-4 md:grid md:grid-rows-subgrid md:gap-0 md:border-t-0 md:p-0"
            >
              <SimgeKarosu simge={a.simge} kimlik={simgeKimligi} />
              <span className="mt-1 font-mono text-mini tabular-nums text-t4 md:mt-0 md:mb-5 md:block md:h-5 md:leading-5">
                {i + 1}
              </span>
              <span className="min-w-0 flex-1 md:contents">
                <span className="block font-display text-h4 leading-snug font-semibold tracking-[-0.015em] text-t1">
                  {a.ad}
                </span>
                <span className="mt-2 block max-w-[42ch] text-sm leading-relaxed text-t3 md:max-w-none">
                  {a.not}
                </span>
              </span>
            </li>
          ))}
        </ol>

        {/* Teklif satırı ve düğme. Gerekçe ve satırın kaynağı dosya başında
            (lib/paketler.ts:57 ve :99, Pricing.tsx `p.ayl === 0` dalı).
            768 ve üstünde `md:mt-15`: şeritte en uzun notun altından teklif
            satırına tek kolondaki mesafe korunuyor (önizleme ölçümü 65px). */}
        <div className="mx-auto mt-10 max-w-[40rem] md:mx-0 md:mt-15 md:max-w-none">
          <p className="text-sm leading-relaxed text-t2">İlk ölçümünüz ücretsiz.</p>
          <Button href="/register" arrow size="lg" className="mt-4" data-ana-eylem>
            Ücretsiz başla
          </Button>
        </div>
      </div>
    </section>
  );
}
