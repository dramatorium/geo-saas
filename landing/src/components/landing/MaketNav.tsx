/* ═══════════════════════════════════════════════════════════════════════
   UST MENU — ana sayfa ve alt sayfalarin ORTAK navbar'i.

   ⚠️⚠️ NEDEN AYRI DOSYA: 2026-09-30'da yeni tasarim yalniz ana sayfaya
      gelmisti; alt sayfalar (`AltSayfa.tsx` -> `sections/Nav.tsx`) acik
      gri kapsullu, mavi dugmeli ESKI navbar'i kullanmaya devam ediyordu.
      Ayni sitede iki ayri ust menu vardi. Bu bilesen ikisini birlestiriyor.

   ⚠️⚠️ CAPALAR SAYFAYA GORE DEGISIYOR ve bu SART. `#nasil` gibi ciplak bir
      capa YALNIZ ana sayfada calisir; /blog'dan tiklandiginda tarayici o
      sayfada bir `#nasil` arar, bulamaz ve hicbir sey olmaz. Alt sayfada
      `/#nasil` gerekiyor. Tersi de dogru: ana sayfada `/#nasil` yazilirsa
      duz bir `<a>` tam sayfa gezinme tetikler, yani ayni sayfayi bastan
      yukler. O yuzden yol `usePathname` ile okunuyor.

   ⚠️ Stil `styles/maket/taban.css` icinde (`.ustmenu-sarmal`, `.ustmenu`,
      `.baglar`, `.menu-dugme`). O dosya layout'ta genel olarak yukleniyor,
      yani alt sayfalarda da hazir.

   ⚠️ Dar ekran menusunu `public/maket/menu.js` acip kapatiyor ve o betik
      layout'tan yukleniyor (her sayfada lazim, yalniz ana sayfada degil).
   ═══════════════════════════════════════════════════════════════════════ */
"use client";

import { usePathname } from "next/navigation";

export function MaketNav() {
  const yol = usePathname();
  const anaSayfada = yol === "/";
  const capa = (id: string) => (anaSayfada ? `#${id}` : `/#${id}`);

  return (
    <div className="ustmenu-sarmal" id="ustmenu-sarmal">
      <div className="ic">
        <nav className="ustmenu">
          <a className="marka" href="/" aria-label="Okami ana sayfa">
            <div className="marka-isaret"></div>
            <div className="marka-ad">Okami</div>
          </a>
          <div className="baglar" id="ustmenu-baglar">
            <a href={capa("nasil")}>Nasıl çalışır</a>
            <a href={capa("fiyatlar")}>Fiyatlar</a>
            <a href="/basari-hikayeleri">Başarı hikayeleri</a>
            {/* ⚠️⚠️ DEMO (2026-10-01): `/demo` gercek panelin kendisi, veri
                katmani kesilmis halde (`panel/08h-demo.js`). Menude
                duruyor cunku urunun en ikna edici parcasi ve kayit
                istemiyor.
                ⚠️ Adres Express'e gidiyor, Next'e DEGIL; iki listede birden
                   tanimli olmak zorunda (server.js appShell +
                   next.config.ts EXPRESS_YOLLARI). */}
            <a href="/demo">Demo</a>
            {/* ⚠️ 2026-09-30 kullanici istegi: blog ust menuye alindi. Onceden
                yalniz footerdan erisiliyordu. */}
            <a href="/blog">Blog</a>
            <a href={capa("sss")}>SSS</a>
          </div>
          {/* ⚠️ IKI EYLEM TEK KUTUDA: ust menu `1fr auto 1fr` izgara, saga
              iki oge birden konmasi icin sarmal sart; dogrudan konsaydi
              izgara dorduncu sutun acip baglari ortadan kaydirirdi. */}
          <div className="ustmenu-eylem">
            <a className="nav-giris" href="/login">Giriş yap</a>
            <a className="dugme dugme-dolu" href="/register">Ücretsiz başla</a>
          </div>
          {/* ⚠️ YALNIZ DAR EKRANDA GORUNUR (CSS). Baglantilar KOPYALANMADI:
              acilan menu, kapsulun kendisinin buyumus hali. Ikinci bir liste
              yazilsaydi ekran okuyucu her bagi iki kez okurdu. */}
          <button
            className="menu-dugme"
            type="button"
            aria-expanded="false"
            aria-controls="ustmenu-baglar"
            aria-label="Menüyü aç"
          >
            <span className="menu-cizgi" aria-hidden="true"></span>
            <span className="menu-cizgi" aria-hidden="true"></span>
          </button>
        </nav>
      </div>
    </div>
  );
}
