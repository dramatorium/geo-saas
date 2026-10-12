import { Fragment } from "react";
import Link from "next/link";
import { AltSayfa } from "@/components/ui/AltSayfa";
import { KUNYE } from "@/lib/kunye";

/* ——— YASAL SAYFA KABUĞU (KVKK · Gizlilik · Kullanım Şartları) ———
   Kullanıcı isteği (08-07): rehberden sonra "gizlilik, kvkk, kullanım şartları
   içinde aynı şeyi yap" — landing tasarımı + nav + footer.

   ⚠️⚠️ METİNLER BİREBİR TAŞINDI, TEK KELİME DEĞİŞTİRİLMEDİ.
      Bunlar yasal metin; "tasarım tazeleme" turunda cümle düzeltmek, madde
      birleştirmek ya da tarih güncellemek YAPILMAZ. Kaynaklar:
        · KVKK      → `public/kvkk.html`
        · Gizlilik  → `public/gizlilik.html`
        · Şartlar   → `public/app.js` → `renderTerms()` (~satır 1884)
      Metnin kendisi değişecekse bu bir hukuk işi, tasarım işi değil.

   ⚠️ `YaziSayfasi` KULLANILMIYOR, bilerek: o kabuk zorunlu bir `ozet` (lede)
      istiyor. Yasal sayfalar için lede uydurmak metne benim cümlemi eklemek
      olurdu; burada başlığın altında yalnız GERÇEK "son güncelleme" tarihi var
      ve gövde kaynaktaki giriş paragrafıyla başlıyor.

   ⚠️ NAV + FOOTER `AltSayfa`dan; footer bindirmesi orada kapalı veriliyor.

   ⚠️⚠️ JSX BOŞLUK TUZAĞI (rehber sayfasında üç kez ısırdı): bir etiketin
      KAPANIŞINDAN sonra gelen metin düğümü birden fazla satıra yayılıyorsa JSX
      baştaki boşluğu siliyor — kaynakta boşluk görünür, HTML'de yoktur.
      Kapanıştan sonra açık `{" "}` koy. Yeni madde eklerken kontrol et. */

export function YasalSayfa({
  baslik,
  guncelleme,
  children,
}: {
  baslik: string;
  /** Kaynak belgedeki tarih — AYNEN. Kendiliğinden güncelleme. */
  guncelleme: string;
  children: React.ReactNode;
}) {
  return (
    <AltSayfa>
      {/* ⚠️ BASLIK BLOGU ARTIK ORTALI ve ana sayfanin olceginde
          (`.sayfa-ust`, `styles/maket/sayfa.css`): once Tailwind `text-h2`
          ile ayri bir olcekten geliyordu ve alt sayfalar ayni siteden
          gelmiyormus gibi duruyordu.
          ⚠️ Ust etiket BURADA YOK ve bu bilincli: yasal sayfada basligin
             ustune bir pazarlama etiketi koymak metnin tonunu bozuyor.
             Basligin altinda yalniz GERCEK tarih var. */}
      {/* ⚠️⚠️ IZGARA DOKUSU YOK (2026-10-11, kullanıcı isteği: "grid olmasın",
          "resmi bir metin gibi gözüksün"). Kardes alt sayfalar (blog, /sss,
          rehber, vaka) `izgara-hafif` KULLANMAYA DEVAM EDİYOR; burada
          kaldırılmasının sebebi yasal metnin belge gibi okunması, genel bir
          doku kararı değil. Geri isteyen `izgara-hafif` sınıfını geri koyar. */}
      <main id="main" className="bg-bg min-h-svh">
        <div className="ic">
          <div className="sayfa-ust">
            <h1>{baslik}</h1>
            {/* ⚠️ `.sayfa-ozet` DEGIL: o bir lede punto (17px) ve versal
                daktilo yuzuyle birlesince tarih satiri basliktan daha
                gurultulu okunuyordu. Bu bir kunye satiri. */}
            <p className="lab sayfa-kunye">Son güncelleme: {guncelleme}</p>
          </div>

          {/* ⚠️ GOVDE SOLA YASLI kaliyor: ortali yasal metin okunmuyor. */}
          {/* ⚠️ OKUMA KOLONU `--prose` (624px ≈ 70 karakter). Önce `measure-wide`
              (720px ≈ 90 karakter) idi; yasal metin zaten yoğun, uzun satır
              gözü yoruyor. Boşluk `gap-10` -> `gap-9`: ayraç çizgileri
              kalkınca bölümleri ayıran tek şey boşluk, ritmi o taşıyor. */}
          <div className="measure sayfa-govde flex flex-col gap-9">{children}</div>

          <YasalAlt />
        </div>
      </main>
    </AltSayfa>
  );
}

/** Numaralı ya da başlıklı madde. Başlıklar kaynaktaki numarayı TAŞIR
    ("1. İşlenen Kişisel Veriler") — yasal metinde madde numarası referanstır. */
export function Madde({ baslik, children }: { baslik: string; children: React.ReactNode }) {
  return (
    <section className="yasal-madde">
      <h2 className="baslik-duz text-h4 text-t1">{baslik}</h2>
      <div className="text-t2 yasal-govde mt-3 flex flex-col gap-4">{children}</div>
    </section>
  );
}

/* ——— KİMLİK BLOĞU ———
   KVKK md.10 veri sorumlusunun kimliğini, 6563 s. E-Ticaret K. md.3 hizmet
   sağlayıcının tanıtıcı bilgilerini (ad, adres, VKN, iletişim) sitede kolayca
   ulaşılabilir kılmayı zorunlu tutuyor. İki belge de aynı bloğu kullanıyor.

   ⚠️⚠️ DEĞERLER `lib/kunye.ts`TEN — buraya elle yazma. Adres kullanıcının EV
      adresi; nereye konup nereye konmayacağı (JSON-LD/llms.txt YASAK) o dosyada
      yazılı, okumadan oynatma.
   ⚠️ ŞAHIS ŞİRKETİ: "Ltd. Şti."/"A.Ş." YOK, MERSİS YOK. Yasal kimlik ad soyad;
      "Okami" tescilsiz marka adı, ® / ™ ekleme. */
export function Kimlik() {
  return (
    <dl className="border-line/60 bg-raise/40 mt-2 grid gap-x-6 gap-y-2 rounded-[var(--radius-card)] border p-5 text-sm sm:grid-cols-[auto_1fr]">
      {[
        ["Veri sorumlusu", `${KUNYE.ad} (${KUNYE.marka} markasıyla faaliyet gösteren şahıs işletmesi)`],
        ["Vergi kimlik no", KUNYE.vkn],
        ["Adres", KUNYE.adres],
      ].map(([k, v]) => (
        <Fragment key={k}>
          <dt className="text-t3">{k}</dt>
          <dd className="text-t1">{v}</dd>
        </Fragment>
      ))}
      <dt className="text-t3">E-posta</dt>
      <dd>
        <Bag href={`mailto:${KUNYE.eposta}`}>{KUNYE.eposta}</Bag>
      </dd>
    </dl>
  );
}

/** Madde içi işaretli liste. */
export function Liste({ children }: { children: React.ReactNode }) {
  return <ul className="mt-1 flex flex-col gap-2">{children}</ul>;
}

export function Ogr({ children }: { children: React.ReactNode }) {
  return (
    <li className="flex gap-3">
      <span aria-hidden className="bg-t3/50 mt-[0.6em] size-1 shrink-0 rounded-full" />
      <span>{children}</span>
    </li>
  );
}

/** Vurgu — kaynaktaki <b> karşılığı. */
export function V({ children }: { children: React.ReactNode }) {
  return <strong className="text-t1 font-semibold">{children}</strong>;
}

/** Gövde içi bağlantı. */
export function Bag({ href, children }: { href: string; children: React.ReactNode }) {
  const dis = href.startsWith("mailto:");
  const cls = "text-t1 font-medium";
  return dis ? (
    <a href={href} className={cls}>
      {children}
    </a>
  ) : (
    <Link href={href} className={cls}>
      {children}
    </Link>
  );
}

/* ⚠️ ÜÇ BELGE BİRBİRİNE ATIF YAPIYOR (KVKK "gizlilik"e, gizlilik "aydınlatma
   metni"ne bakın diyor) — bu şerit kaynaktaki alt bağlantı satırının karşılığı.
   Site footer'ında da üçü var ama yasal metinde kardeş belgeye erişimin
   sayfanın kendi içinde olması gerekiyor. */
/* ——— DOKUNMA HEDEFİ ASGARİSİ ———
   ⚠️⚠️ 44px (`min-h-11`) — WCAG 2.5.8 AA eşiği 24×24, footer'ın kendi
      `LINK_CLS`i zaten 44 veriyor ve site içinde TEK bir ölçü olsun diye
      onunla eşitlendi. 08-08 mobil denetiminde (375px) ölçüldü: bu
      bağlantılar 20px yüksekliğindeydi, yani parmakla isabet ettirmek zordu.
   ⚠️ Cümle İÇİNDE akan bağlantılara (ör. yasal metindeki `info@okamihub.com`)
      UYGULANMAZ — WCAG'in satır içi istisnası oraya giriyor ve dolgu vermek
      paragrafın satır aralığını bozar. Yalnız navigasyon bağlantıları.
   ⚠️ `inline-flex items-center` şart: `min-h` tek başına `inline` bir öğede
      hiçbir şey yapmaz, yükseklik yine satır kutusundan gelir. */
const DOKUNMA_CLS =
  "hover:text-t1 inline-flex min-h-11 items-center transition-colors duration-200";

function YasalAlt() {
  const hepsi = [
    { t: "KVKK Aydınlatma", h: "/kvkk" },
    { t: "Gizlilik", h: "/gizlilik" },
    { t: "Kullanım Şartları", h: "/sozlesme" },
    { t: "Ana sayfa", h: "/" },
  ];
  return (
    <nav
      aria-label="Yasal belgeler"
      className="border-line/60 measure-wide text-t3 mt-14 flex flex-wrap items-center gap-x-3 gap-y-2 border-t pt-6 text-sm"
    >
      {hepsi.map((x, i) => (
        <span key={x.h} className="flex items-center gap-3">
          {i > 0 && (
            <span aria-hidden className="text-t3/60">
              ·
            </span>
          )}
          {/* dokunma hedefi notu için `DOKUNMA_CLS` tanımına bak */}
          <Link href={x.h} className={DOKUNMA_CLS}>
            {x.t}
          </Link>
        </span>
      ))}
    </nav>
  );
}
