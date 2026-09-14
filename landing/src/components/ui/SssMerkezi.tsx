"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { ArrowRight, Search } from "@/components/ui/Icons";
import { SSS, SSS_KATEGORILER, rehberVar, type SssGirdi } from "@/lib/sss";

/* ——— SSS / BİLGİ MERKEZİ — ETKİLEŞİMLİ KABUK ———

   ⚠️⚠️ AÇILIR BLOKLAR NATIVE `<details>` / `<summary>`, ELDE YAZILMIŞ ACCORDION
      DEĞİL. Sebep tek başına yeterli: ŞART OLAN "accordion kapalıyken de içerik
      HTML'de bulunmalı". Ana sayfadaki `Faq.tsx` `AnimatePresence` kullanıyor
      ve kapalı cevabı DOM'dan tamamen siliyor; o desen burada kullanılsaydı
      cevapların hiçbiri kaynak HTML'de olmazdı, yani ne arama motoru ne de AI
      tarayıcısı görebilirdi. `<details>` ayrıca klavye erişimini, açık/kapalı
      durumunun ekran okuyucuya bildirilmesini ve Ctrl+F ile sayfa içi aramayı
      bedelsiz getiriyor. `motion` ile değiştirme.
      ⚠️ Bu yüzden `aria-expanded`/`aria-controls` ELLE YAZILMADI: native
         `<details>` bu semantiği zaten taşıyor, elle eklemek çift bildirim
         üretir.

   ⚠️⚠️ BU BİLEŞEN İSTEMCİ, AMA İÇERİK YİNE DE SUNUCUDA BASILIYOR. Next
      istemci bileşenlerini de SSR ediyor; yani `view-source` çıktısında
      soruların ve cevapların tamamı var (2026-09-14'e kadar burada sabit bir
      sayı yazıyordu ve bayattı; güncel sayı SSS.length). İstemci olmasının
      tek sebebi ARAMA durumu.
      Veri prop olarak GEÇİLMİYOR, doğrudan `@/lib/sss`ten import ediliyor:
      prop olarak geçseydi aynı metin hem HTML'de hem RSC yükünde iki kez
      taşınırdı.

   ⚠️ ARAMA TÜRKÇE AKSANDAN BAĞIMSIZ: "gorunur" yazan da "görünür" yazan da
      aynı sonucu bulmalı. `normalize` fonksiyonu ı/i, ş/s, ğ/g, ü/u, ö/o, ç/c
      dönüşümünü yapıyor. Basit `toLowerCase()` yetmez, Türkçede I/ı ayrımı
      var. Bu boydaki bir liste için debounce gereksiz, ölçüldü.

   ⚠️ REHBER BAĞLANTISI `rehberVar()` KAPISINDAN GEÇİYOR. Slug yazılı olsa bile
      rehber yayında değilse bağlantı basılmaz. Gerekçe `lib/sss.ts`te. */

function normalize(s: string) {
  return s
    .replace(/İ/g, "i")
    .replace(/I/g, "i")
    .replace(/ı/g, "i")
    .toLowerCase()
    .replace(/ş/g, "s")
    .replace(/ğ/g, "g")
    .replace(/ü/g, "u")
    .replace(/ö/g, "o")
    .replace(/ç/g, "c")
    .replace(/â/g, "a")
    .replace(/î/g, "i")
    .replace(/û/g, "u");
}

function eslesir(g: SssGirdi, q: string) {
  if (!q) return true;
  const havuz = normalize([g.soru, ...g.cevap, ...g.anahtar].join(" "));
  /* Boşlukla ayrılmış her parça ayrı ayrı geçmeli: "chatgpt geo" ikisini de
     içeren girdileri bulsun. */
  return normalize(q)
    .split(/\s+/)
    .filter(Boolean)
    .every((p) => havuz.includes(p));
}

const OZET_CLS = "text-t2 text-sm leading-relaxed";

export function SssMerkezi() {
  const [q, setQ] = useState("");

  /* ——— ARAMA ARTIK ADRESLENEBİLİR (08-09) ———
     ⚠️⚠️ NEDEN: arama tamamen istemci tarafındaydı — `/sss?q=llms` HİÇBİR ŞEY
        yapmıyordu (ölçüldü: soruların hepsi duruyordu) ve elle yazınca da
        URL değişmiyordu. Sonucu üç yerden birden vuruyordu:
          · bir arama sonucu paylaşılamıyor / yer imine eklenemiyordu
          · geri tuşu aramayı temizlemiyordu
          · bir arama sonucu paylaşılamıyor / yer imine eklenemiyordu
     ⚠️ NOT (08-19): bu değişiklikle birlikte `WebSite` şemasına `SearchAction`
        da eklenmişti; ÖLÇÜMLE geri alındı. Sunucu HTML'i her `q` için aynı
        kalıyor (arama hidrasyondan sonra çalışıyor), yani hedef adres
        spesifikasyonun istediği "arama sonucu sayfası"nı döndürmüyordu.
        Gerekçenin tamamı `app/layout.tsx` içinde.

     ⚠️ `useSearchParams` YERİNE `window.location` — bilerek. Next App
        Router'da `useSearchParams` sayfayı bir `<Suspense>` sınırı istemeye
        zorluyor; burada istemci bileşeni zaten var ve tek ihtiyaç ilk
        değeri okumak.
     ⚠️ `replaceState`, `pushState` DEĞİL: her harfte geçmişe kayıt eklerse
        geri tuşu harf harf geri alıyor. Şimdi tek adım.
     ⚠️ İlk yüklemede yazma: `ilk` bayrağı olmadan boş `q` açılışta URL'deki
        parametreyi hemen siliyor. */
  const ilk = useRef(true);
  useEffect(() => {
    const p = new URLSearchParams(window.location.search).get("q");
    if (p) setQ(p);
  }, []);
  useEffect(() => {
    if (ilk.current) {
      ilk.current = false;
      return;
    }
    const u = new URL(window.location.href);
    if (q) u.searchParams.set("q", q);
    else u.searchParams.delete("q");
    /* ⚠️⚠️ ADRES GERÇEKTEN DEĞİŞMİYORSA YAZMA (08-19). `searchParams.set`
       değeri yüzde-kodluyor, yani okuduğu değeri aynen geri yazsa bile adres
       farklılaşabiliyor: `?q={x}` → `?q=%7Bx%7D`. Google oluşturma sırasındaki
       adres değişimini YÖNLENDİRME sayıyor ve Search Console doğrulaması
       bu yüzden başarısız oluyordu. Koşulsuz yazmanın bir faydası yok;
       değişmediğinde yazmamak hem gereksiz geçmiş işlemini hem o yanlış
       sinyali kaldırıyor. */
    if (u.href !== window.location.href) window.history.replaceState(null, "", u);
  }, [q]);
  const arama = q.trim();

  const gruplar = useMemo(
    () =>
      SSS_KATEGORILER.map((k) => ({
        kategori: k,
        girdiler: SSS.filter((s) => s.kategori === k.id && eslesir(s, arama)),
      })).filter((g) => g.girdiler.length > 0),
    [arama],
  );

  const toplam = gruplar.reduce((a, g) => a + g.girdiler.length, 0);

  return (
    <>
      {/* ——— ARAMA ———
          ⚠️ `type="search"` DEĞİL `type="text"`: Safari'nin arama alanına
             eklediği temizleme düğmesi kendi stilini getiriyor ve kutunun
             yüksekliğini değiştiriyor. Temizleme düğmesi aşağıda kendimiz.
          ⚠️ `<label>` görünmez değil, `sr-only`: alanın ne aradığı ekran
             okuyucuya söylenmeli, placeholder etiket yerine geçmez. */}
      <div className="measure-wide mt-10">
        <label htmlFor="sss-ara" className="sr-only">
          Sorularda ara
        </label>
        {/* ⚠️⚠️ DİKEY DOLGU SARMALAYICIDA DEĞİL `<input>`TE — GÖRÜNEN KUTU
            İLE DOKUNULABİLİR ALAN AYNI OLSUN DİYE. 08-08 mobil denetiminde
            (375px) ölçüldü: kutu ekranda 46px yüksekliğindeydi ama `<input>`in
            kendisi 20px; aradaki 26px ÖLÜ ALANDI — kullanıcı kutunun görünen
            kenarına dokunuyor, hiçbir şey olmuyor.
            ⚠️⚠️ SARMALAYICIYI `<label>` YAPMA — DENENDİ VE YANLIŞTI. Girdi
               zaten yukarıdaki `sr-only` label ile adlandırılıyor; sarmalayıcı
               da label olunca AYNI input'a bakan İKİ label oluyor ve
               erişilebilir ad hesabı belirsizleşiyor (üstelik kutunun içinde
               "Temizle" butonu var). Dolguyu input'a vermek hem tek label
               bırakıyor hem de tıklanabilir alanı kutunun tamamına eşitliyor.
            ⚠️ Yatay dolgu (`px-4`) sarmalayıcıda KALIYOR: ikon ile input
               arasındaki boşluğu o kuruyor. Dikey olan (`py-3`) input'a taşındı. */}
        <div className="border-line bg-panel focus-within:outline-ac flex items-center gap-3 rounded-[14px] border px-4 focus-within:outline focus-within:outline-2 focus-within:outline-offset-2">
          {/* ⚠️ İkon bileşeni yalnız `className` alıyor, `aria-hidden`i
              geçiremiyoruz; dekoratif olduğu için span ile gizleniyor. */}
          <span aria-hidden className="flex shrink-0">
            <Search className="text-t3 size-[18px]" />
          </span>
          <input
            id="sss-ara"
            type="text"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="ChatGPT, GEO, SEO, LLM, ROI…"
            autoComplete="off"
            /* ⚠️ `py-3` BURADA, sarmalayıcıda DEĞİL: dokunma alanı input'un
               kendi kutusu olsun. Gerekçe yukarıdaki notta. */
            className="text-t1 placeholder:text-t3 min-w-0 flex-1 bg-transparent py-3 text-sm outline-none"
          />
          {arama && (
            <button
              type="button"
              onClick={() => setQ("")}
              className="text-t3 hover:text-t1 shrink-0 cursor-pointer text-xs font-medium transition-colors duration-200"
            >
              Temizle
            </button>
          )}
        </div>

        {/* ⚠️ `aria-live="polite"`: arama sonucu sayısı ekran okuyucuya
            bildirilmeli, yoksa klavye kullanıcısı listenin daraldığını
            anlamıyor. `min-h` ile yer ayrıldı, yoksa sonuç satırı belirip
            kaybolurken sayfa zıplıyor. */}
        <p className="text-t3 mt-2 min-h-[1.25rem] text-xs" aria-live="polite">
          {arama ? `${toplam} soru eşleşti` : ""}
        </p>
      </div>

      {/* ——— KATEGORİ NAVİGASYONU ———
          ⚠️ Düğme değil BAĞLANTI: JavaScript olmadan da çalışıyor ve
             `YumusakKaydirma` motoru `href="#"` ile başlayanları yakalayıp
             yumuşak kaydırıyor. Düğme yapıp `scrollIntoView` çağırmak hem
             gereksiz JS hem de kopyalanabilir bağlantıyı öldürüyor.
          ⚠️ ARAMA AKTİFKEN GİZLENİYOR: filtre bazı kategorileri tamamen
             kaldırabiliyor, o zaman çapa hiçbir yere gitmiyor ve bağlantı
             bozuk görünüyor. */}
      {!arama && (
        <nav aria-label="Konu başlıkları" className="measure-wide mt-6">
          <ul className="flex flex-wrap gap-2">
            {gruplar.map(({ kategori, girdiler }) => (
              <li key={kategori.id}>
                <a
                  href={`#${kategori.id}`}
                  className="border-line-2 text-t2 hover:bg-raise hover:text-t1 inline-flex items-center gap-2 rounded-full border px-3.5 py-2 text-sm transition-colors duration-200"
                >
                  {kategori.ad}
                  <span className="text-t3 tabular-nums">{girdiler.length}</span>
                </a>
              </li>
            ))}
          </ul>
        </nav>
      )}

      {/* ——— BOŞ DURUM ——— */}
      {arama && toplam === 0 && (
        <p className={`measure-wide border-line-2 mt-10 border-t pt-8 ${OZET_CLS}`}>
          &ldquo;{arama}&rdquo; için sonuç bulunamadı. Farklı bir kelime deneyin ya da
          doğrudan bize sorun:{" "}
          <Link href="/#iletisim" className="text-t1 font-medium">
            iletişim formu
          </Link>
          .
        </p>
      )}

      <div className="mt-14 flex flex-col gap-16">
        {gruplar.map(({ kategori, girdiler }) => (
          <section key={kategori.id} id={kategori.id} aria-labelledby={`${kategori.id}-baslik`}>
            {/* ⚠️ H2 — sayfada tek H1 var (sayfa başlığı), kategoriler H2,
                sorular H3. Bu hiyerarşiyi bozma; hem erişilebilirlik hem
                arama motoru anlamı buna bağlı. */}
            <h2 id={`${kategori.id}-baslik`} className="baslik-duz text-h3 text-t1">
              {kategori.ad}
            </h2>
            <p className={`measure-wide mt-2 ${OZET_CLS}`}>{kategori.ozet}</p>

            <div className="border-line/60 mt-6 border-t">
              {girdiler.map((g) => (
                <details
                  key={g.id}
                  id={g.id}
                  className="border-line/60 group border-b"
                  /* ⚠️ ARAMA AKTİFKEN AÇIK GELİYOR: kullanıcı zaten ne
                     aradığını biliyor, bulduğu sonucu bir de tıklamak
                     zorunda kalmasın. `key` değişmediği için React durumu
                     korur; `open` niteliği kontrolsüz, yani kullanıcı
                     kapatabilir. */
                  open={!!arama}
                >
                  {/* ⚠️ `list-none` + `[&::-webkit-details-marker]:hidden`:
                      tarayıcının varsayılan üçgeni iki motorda iki farklı
                      yerden geliyor, ikisini de kapatmak gerekiyor. */}
                  <summary className="focus-visible:outline-ac flex w-full cursor-pointer list-none items-center justify-between gap-6 py-4 focus-visible:outline-2 focus-visible:outline-offset-2 [&::-webkit-details-marker]:hidden">
                    <h3 className="text-t1 text-[0.95rem] font-medium">{g.soru}</h3>
                    <ChevronKapali />
                  </summary>

                  <div className="measure-wide pb-5">
                    {g.cevap.map((p, i) => (
                      <p key={i} className={i ? `mt-3 ${OZET_CLS}` : OZET_CLS}>
                        {p}
                      </p>
                    ))}

                    {/* ⚠️ `min-h-11` DOKUNMA HEDEFİ İÇİN. 375px denetiminde bu
                        bağlantıların 12'si birden 177×20px ölçüldü — WCAG 2.5.8
                        eşiği 24px. `inline-flex` olduğu için satır içi bağlantı
                        muafiyeti geçmiyor; kalıbın `RehberSayfasi.tsx` ve
                        `Faq.tsx`teki kardeşleri de aynı kuralı taşıyor. */}
                    {rehberVar(g.rehber) && (
                      <Link
                        href={`/${g.rehber}`}
                        className="text-t1 mt-4 inline-flex min-h-11 items-center gap-2 text-sm font-medium transition-colors duration-200"
                      >
                        {g.rehberEt ?? "Detaylı rehberi inceleyin"}
                        <ArrowRight className="size-4" />
                      </Link>
                    )}
                  </div>
                </details>
              ))}
            </div>

            {kategori.hizmet && (
              <Link
                href={kategori.hizmet.href}
                /* ⚠️ `min-h-11`: 08-08 mobil denetiminde 150×20 ölçüldü,
                   WCAG 2.5.8 AA eşiği 24×24. Cümle İÇİNDE akan bir bağlantı
                   değil (atası `section`), yani satır içi istisna geçmiyor. */
                className="text-t2 hover:text-t1 mt-5 inline-flex min-h-11 items-center gap-2 text-sm transition-colors duration-200"
              >
                {kategori.hizmet.et}
                <ArrowRight className="size-4" />
              </Link>
            )}
          </section>
        ))}
      </div>
    </>
  );
}

/** Açılınca dönen ok. `group-open` ile sürülüyor, JS yok. */
function ChevronKapali() {
  return (
    <svg
      viewBox="0 0 24 24"
      className="text-mavi size-4 shrink-0 transition-transform duration-200 group-open:rotate-180 motion-reduce:transition-none"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d="m6 9 6 6 6-6" />
    </svg>
  );
}
