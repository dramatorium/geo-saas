"use client";

import { Button } from "@/components/ui/Button";
import { ADIMLAR } from "./surecAdimlari";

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
 *    sunucu bileşeni oradan değer içe aktaramaz. Bu bileşende kanca yok, maliyet
 *    yalnız paket boyutu. 2026-09-13'ten beri içe aktarılan `Button` da
 *    istemci bileşeni.
 * ⚠️⚠️ SOLA YASLI (2026-09-13 hizalama kuralı; kuralın metni globals.css'te
 *    başlık jetonlarının yanında). Başlık ve lede ortalıydı, altındaki adım
 *    listesi sola yaslıydı; ekranda iki ayrı eksen okunuyordu. Kolon ortada
 *    KALDI (`mx-auto max-w-[40rem]`), içindeki metin sola alındı.
 *    ⚠️ Lede'nin `mx-auto`su da bu yüzden kalktı: 34rem'lik paragraf 40rem'lik
 *       kolonda ortalanınca sol kenarı başlığın 3rem içinde kalıyordu.
 *    Geri almak için başlık kabına `text-center`, lede'ye `mx-auto`.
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
  return (
    <section aria-labelledby="anlat-surec-baslik" className="band-genis">
      <div className="wrap">
        <div className="mx-auto max-w-[40rem]">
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

        <ol className="mx-auto mt-14 max-w-[40rem]" aria-label="Kurulum adımları">
          {ADIMLAR.map((a, i) => (
            <li
              key={a.ad}
              className="flex items-start gap-4 border-t border-line-2 py-5 first:border-0"
            >
              <span className="mt-1 font-mono text-mini tabular-nums text-t4">{i + 1}</span>
              <span className="min-w-0 flex-1">
                <span className="block font-display text-h4 leading-snug font-semibold tracking-[-0.015em] text-t1">
                  {a.ad}
                </span>
                <span className="mt-2 block max-w-[42ch] text-sm leading-relaxed text-t3">
                  {a.not}
                </span>
              </span>
            </li>
          ))}
        </ol>

        {/* Teklif satırı ve düğme. Gerekçe ve satırın kaynağı dosya başında
            (lib/paketler.ts:57 ve :99, Pricing.tsx `p.ayl === 0` dalı). */}
        <div className="mx-auto mt-10 max-w-[40rem]">
          <p className="text-sm leading-relaxed text-t2">İlk ölçümünüz ücretsiz.</p>
          <Button href="/register" arrow size="lg" className="mt-4" data-ana-eylem>
            Ücretsiz başla
          </Button>
        </div>
      </div>
    </section>
  );
}
