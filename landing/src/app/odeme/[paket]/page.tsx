import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AltSayfa } from "@/components/ui/AltSayfa";
import { ArrowRight, Check } from "@/components/ui/Icons";
import { PAKETLER, AY_CARPAN, AY_INDIRIM_AY } from "@/lib/paketler";

/* ——— ÖDEME ÖZETİ SAYFASI ———
   Kullanıcı: "müşteri fiyatlara tıklayıp hemen başlaya basınca ödeme
   sayfasına yönlendirilmeli." Fiyat kartlarındaki üç ücretli CTA artık
   `#iletisim` yerine buraya geliyor.

   ⚠️⚠️ BU SAYFA KART BİLGİSİ TOPLAMIYOR VE ASLA TOPLAMAMALI. Tahsilatı
      iyzico'nun kendi Checkout Form'u yapıyor; kart verisi hiçbir zaman
      bizim sunucumuza uğramıyor. Buraya kart alanı eklemek PCI kapsamına
      girmek demek — o yola girme.

   ⚠️⚠️ ÖDEME GİRİŞ İSTİYOR, TEKNİK ZORUNLULUK: `POST /api/v1/billing/checkout`
      `req.user.workspaceId` olmadan 403 dönüyor (`billingController.js`).
      Yani anonim ziyaretçi doğrudan ödeyemiyor. Bu sayfanın işi, ödemeden
      ÖNCE ne alındığını net göstermek ve kayıt adımına paketi taşımak.
      ⚠️⚠️ AKIŞ SIRASI KULLANICI KARARI (08-10): fiyat kartı → burası →
      `/register?paket=<id>` → HESAP → **ÖDEME** → Site · İşletme · Rakipler ·
      Kurulum · Tarama → panel. Ödeme hesabın hemen ardında, kurulumdan ÖNCE.
      ⚠️ Ücretsiz kaydolan bu adımı HİÇ görmüyor — iki akış bilerek ayrı.
      ⚠️ Misafir ödeme (hiç hesap yokken öde) elendi: ödeme başarılı olup
         hesap açma patlarsa müşterinin parası ortada kalıyor. Burada hesap
         paradan ÖNCE var, o durum hiç doğmuyor.
      Adım `public/app.js`te `odemeBekliyor` bayrağıyla çiziliyor.

   ⚠️⚠️ FİYAT BURADA YENİDEN YAZILMIYOR — `Pricing.tsx`ten import ediliyor.
      Bu projede fiyat sürüklenmesi İKİ KEZ oldu (07-26 ve 08-08) ve ikisi de
      "ikinci bir yere kopyalandığı" için sessizce ilerledi.
      `test/billing-landing-fiyat.test.js` `Pricing.tsx`i backend kataloğuyla
      karşılaştırıyor; buraya sabit rakam yazarsan o test seni yakalamaz.

   ⚠️ `AY_CARPAN` ve `AY_INDIRIM_AY` de aynı sebeple import ediliyor: indirim
      oranı değişirse burası da kendiliğinden değişsin. */

type Props = { params: Promise<{ paket: string }> };

/** Yalnız kimliği olan (yani self-servis satılan) paketler. */
const SATILANLAR = PAKETLER.filter(
  (p): p is typeof p & { id: string; ayl: number } =>
    typeof (p as { id?: string }).id === "string" && typeof p.ayl === "number",
);

const TL = (n: number) => "₺" + n.toLocaleString("tr-TR");

export function generateStaticParams() {
  return SATILANLAR.map((p) => ({ paket: p.id }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { paket } = await params;
  const p = SATILANLAR.find((x) => x.id === paket);
  if (!p) return {};
  return {
    title: `${p.ad} — abonelik özeti · Okami`,
    description: `${p.ad} paketinin aylık tutarı, ilk ${AY_INDIRIM_AY} ay indirimi ve kapsamı. Ödeme iyzico ile güvenli biçimde alınır.`,
    /* ⚠️ Ödeme akışının ara adımı — arama sonucunda çıkmasının anlamı yok ve
       fiyat sayfasıyla yarışır. Kök layout'un canonical'ını da ezmesi
       gerekiyor, yoksa ana sayfanın kopyası sayılır. */
    robots: { index: false, follow: true },
    alternates: { canonical: `/odeme/${p.id}` },
  };
}

export default async function Odeme({ params }: Props) {
  const { paket } = await params;
  const p = SATILANLAR.find((x) => x.id === paket);
  if (!p) notFound();

  const indirimli = Math.round(p.ayl * AY_CARPAN);
  const IZ = [
    { ad: "Ana sayfa", href: "/" },
    { ad: "Fiyatlandırma", href: "/#fiyat" },
    { ad: p.ad, href: `/odeme/${p.id}` },
  ];

  return (
    <AltSayfa>
      <main id="main" className="band bg-bg izgara-hafif min-h-svh">
        <div className="wrap">
          <nav aria-label="Sayfa yolu" className="text-t3 text-sm">
            <ol className="flex flex-wrap items-center gap-2">
              {IZ.map((x, i) => (
                <li key={x.href} className="flex items-center gap-2">
                  {i > 0 && (
                    <span aria-hidden className="text-t3/60">
                      /
                    </span>
                  )}
                  {i === IZ.length - 1 ? (
                    <span aria-current="page" className="text-t2">
                      {x.ad}
                    </span>
                  ) : (
                    <Link
                      href={x.href}
                      className="hover:text-t1 inline-flex min-h-11 items-center transition-colors duration-200"
                    >
                      {x.ad}
                    </Link>
                  )}
                </li>
              ))}
            </ol>
          </nav>

          <div className="measure-wide mt-8">
            <p className="lab">Abonelik özeti</p>
            <h1 className="baslik-duz text-h2 text-t1 mt-3">{p.ad}</h1>

            {/* ——— TUTAR ———
                ⚠️ İKİ RAKAM DA GÖRÜNMELİ. Yalnız indirimli tutarı yazmak
                   4. aydan itibaren gelen artışı gizlemek olur; yalnız liste
                   fiyatını yazmak da kartta gördüğü rakamı inkâr etmek. */}
            <div className="border-line bg-panel mt-8 rounded-[14px] border p-6">
              <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                <span className="baslik-duz text-h2 text-t1 tabular-nums">
                  {TL(indirimli)}
                </span>
                <span className="text-t2 text-sm">/ ay</span>
                <span className="text-t3 text-sm line-through tabular-nums">
                  {TL(p.ayl)}
                </span>
              </div>
              <p className="text-t2 mt-3 text-sm leading-relaxed">
                İlk <strong className="text-t1">{AY_INDIRIM_AY} ay</strong> için
                geçerli indirimli tutar. {AY_INDIRIM_AY + 1}. aydan itibaren
                aylık {TL(p.ayl)} olarak devam eder. Abonelik istediğiniz zaman
                iptal edilebilir.
              </p>
            </div>

            {/* ——— KAPSAM ———
                ⚠️ `ozet` ve `devam` alanları fiyat kartındakiyle AYNI kaynaktan;
                   müşteri kartta gördüğü listeyi burada da görmeli. */}
            <section aria-labelledby="kapsam" className="mt-10">
              <h2 id="kapsam" className="baslik-duz text-h4 text-t1">
                Bu pakete dâhil
              </h2>
              {p.devam && (
                <p className="text-t2 mt-3 text-sm">{p.devam}, ayrıca:</p>
              )}
              <ul className="mt-4 flex flex-col gap-2">
                {p.ozet.map((o) => (
                  <li key={o} className="text-t2 flex items-start gap-2.5 text-sm leading-relaxed">
                    <Check className="text-ac mt-[0.15em] size-4 shrink-0" />
                    <span>{o}</span>
                  </li>
                ))}
              </ul>
              {/* ⚠️ NE OLMADIĞINI DA YAZ — fiyat kartındaki `yok` alanının
                  karşılığı. Kademeler arası farkın anlaşılması buna bağlı ve
                  ödeme öncesinde gizlemek yanlış beklenti kurar. */}
              {p.yok && (
                <p className="text-t3 mt-4 text-sm">
                  Bu pakete dâhil değil: {p.yok.replace(/ yok$/, "")}.
                </p>
              )}
            </section>

            {/* ——— SIRADAKİ ADIM ———
                ⚠️ Ödemenin giriş istediğini SAKLAMA. Müşteri "ödeme sayfası"
                   beklerken kayıt formu görürse bırakıyor; ne olacağını
                   önceden söylemek bırakmayı azaltıyor. */}
            <section aria-labelledby="adim" className="border-line-2 mt-12 border-t pt-8">
              <h2 id="adim" className="baslik-duz text-h4 text-t1">
                Sırada ne var
              </h2>
              <ol className="text-t2 mt-4 flex flex-col gap-3 text-sm leading-relaxed">
                <li>
                  <strong className="text-t1">1.</strong> Hesabınızı oluşturursunuz —
                  aboneliğin bağlanacağı çalışma alanı için gerekli.
                </li>
                <li>
                  <strong className="text-t1">2.</strong> Hemen ardından ödeme adımı gelir:
                  iyzico&rsquo;nun güvenli formu açılır, kart bilgileriniz bize hiçbir zaman
                  ulaşmaz.
                </li>
                <li>
                  <strong className="text-t1">3.</strong> Ödeme onaylanınca sitenizi bağlar,
                  rakiplerinizi seçer ve ilk taramanızı çalıştırırsınız.
                </li>
              </ol>

              <Link
                href={`/register?paket=${p.id}`}
                className="bg-ac hover:bg-ac-dim text-bg mt-8 inline-flex min-h-12 items-center gap-2 rounded-[6px] px-6 text-sm font-semibold transition-colors duration-200"
              >
                Hesap oluştur ve devam et
                <ArrowRight className="size-[18px]" />
              </Link>

              <p className="text-t3 mt-4 text-sm">
                Zaten hesabınız var mı?{" "}
                <Link href="/login" className="text-ac hover:text-ac-dim underline">
                  Giriş yapın
                </Link>
                , paketi panelden başlatabilirsiniz.
              </p>
            </section>

            {/* ——— YASAL ———
                ⚠️⚠️ CAYMA HAKKI BİLGİSİ BURADA GÖRÜNMEK ZORUNDA. Mesafeli
                   Sözleşmeler Yönetmeliği md.5 ön bilgilendirmeyi sözleşme
                   kurulmadan ÖNCE istiyor; ödeme adımına geçmeden bunu
                   göstermek o yükümlülüğün karşılığı. Kaldırma.
                ⚠️ Onay KUTUSU burada DEĞİL, ödeme adımında (panelde
                   `caymaOnayi`) — onay, sözleşmenin kurulduğu yerde alınmalı. */}
            <section className="border-line-2 mt-10 border-t pt-8">
              <p className="text-t3 text-sm leading-relaxed">
                Abonelik aylık olarak yenilenir ve dilediğiniz zaman iptal
                edilebilir. Dijital hizmet niteliği gereği cayma hakkı ve iade
                koşulları için{" "}
                <Link href="/iade" className="text-ac hover:text-ac-dim underline">
                  İptal ve İade Koşulları
                </Link>
                &rsquo;nı, sözleşme şartları için{" "}
                <Link href="/sozlesme" className="text-ac hover:text-ac-dim underline">
                  Kullanım Şartları
                </Link>
                &rsquo;nı inceleyin.
              </p>
            </section>
          </div>
        </div>
      </main>
    </AltSayfa>
  );
}
