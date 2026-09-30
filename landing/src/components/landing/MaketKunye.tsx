/* ═══════════════════════════════════════════════════════════════════════
   KUNYE — ana sayfa ve alt sayfalarin ORTAK footer'i.

   ⚠️⚠️ NEDEN AYRI DOSYA: navbarla ayni gerekce. Yeni tasarim yalniz ana
      sayfaya gelmisti; alt sayfalar (`AltSayfa.tsx`) eski `sections/Footer`i
      kullanmaya devam ediyordu. Ayni sitede iki ayri footer vardi ve ikisi
      FARKLI SAYIDA ic baglanti veriyordu (olculdu: ana sayfa 7, /blog 16).

   ⚠️⚠️ SITENIN IC BAGLANTI MIMARISI BU DOSYADA. Asagidaki gezinme satiri
      icerik merkezlerine giden tek genel yol; bag silmeden once o sayfanin
      baska nereden baglandigini OLC.

   ⚠️ Capalar `usePathname` ile yola gore uretiliyor: alt sayfada
      `/#fiyatlar`, ana sayfada `#fiyatlar`.
   ═══════════════════════════════════════════════════════════════════════ */
"use client";

import { usePathname } from "next/navigation";

export function MaketKunye() {
  const yol = usePathname();
  const anaSayfada = yol === "/";
  const capa = (id: string) => (anaSayfada ? `#${id}` : `/#${id}`);

  return (
    <footer className="kunye">

        {/* ⚠️ CAGRI BANDI: referansta footer bir "kapanis" degil, son bir
             davet.
             ⚠️ TEK HAP KALDI (kullanici karari): once dort kanal vardi
                (basla / e-posta / telefon / soru). Ucu de iletisim bolumunde
                ve kunyede zaten duruyor; footerde tek bir birincil eylem
                kaliyor. */}
        <div className="ic kunye-cagri">
                  <h2>İlk adımı şimdi atın</h2>
          <div className="kunye-haplar">
            <a className="kunye-hap" href="/register" data-ana-eylem>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12h14" /><path d="m12 5 7 7-7 7" /></svg>
              Ücretsiz başla
            </a>
          </div>
        </div>

        <div className="kunye-dev-kap">
          {/* ⚠️ 3B GORSEL DEGIL DUZ YAZI (kullanici karari): uretilmis 3B
               surum footerin en gurultulu ogesiydi ve marka yazisini bir
               "sahne ogesi" gibi gosteriyordu. Artik metin: Outfit, marka
               fontuyla ayni.
               ⚠️ `aria-hidden`: ad kunyede zaten metin olarak geciyor,
                  ekran okuyucuya iki kez okutmanin anlami yok. */}
          <span className="kunye-dev" aria-hidden="true">OKAMI</span>
        </div>

        <div className="ic kunye-alt-kat">
          {/* ⚠️ BES SUTUN TEK SATIRA INDI: referansta footer gezinmesi tek
               satir. Bolum basliklari (URUN / HESAP / KAYNAKLAR) kalkti;
               on bes bag icin kategori gerekmiyordu. */}
          <div className="kunye-satirbag">
            <nav className="kunye-gezinme" aria-label="Alt menü">
              <a href={capa("nasil")}>Nasıl çalışır</a>
              <a href={capa("fiyatlar")}>Fiyatlandırma</a>
              <a href={capa("kiyas")}>SEO ve GEO farkı</a>
              <a href={capa("iletisim")}>İletişim</a>
              {/* ⚠️⚠️ ICERIK MERKEZLERI, BU SEKIZ SATIRI SILME. Maket footeri
                  yalniz uc yasal bag tasiyordu ve tasima sonrasi OLCULDU: ana
                  sayfa /blog /geo /seo /rehber /danismanlik /basari-hikayeleri
                  /sss sayfalarinin HICBIRINE baglanmiyordu. Oksuz degillerdi
                  (45 URL'lik sitemap'te varlar, alt sayfalar birbirine bagliyor)
                  ama sitenin en guclu sayfasindan gelen ic baglanti payini
                  tamamen kaybetmislerdi. Eski `sections/Footer` bu rotalari
                  tasiyordu; yeni footer onun yerine gecince kayboldular. */}
              <a href="/blog">Blog</a>
              <a href="/geo">GEO rehberi</a>
              <a href="/seo">SEO rehberi</a>
              <a href="/rehber">Kullanım rehberi</a>
              <a href="/danismanlik">Danışmanlık</a>
              <a href="/basari-hikayeleri">Başarı hikayeleri</a>
              {/* ⚠️ Ust menudeki "SSS" ana sayfadaki BOLUME gidiyor (`#sss`);
                  burasi SAYFAYA. Ikisi ayri icerik ve /sss'in menuden hic
                  yolu yoktu. */}
              <a href="/sss">Sıkça sorulan sorular</a>
              <a href="/iade">İptal ve iade</a>
              <a href="/kvkk">KVKK</a>
              <a href="/gizlilik">Gizlilik</a>
              <a href="/sozlesme">Kullanım Şartları</a>
            </nav>
          </div>

          <div className="kunye-son">
            <div className="kunye-kunye">
              {/* ⚠️ Yasal kimlik MARKA ADI DEGIL: sahis sirketinde vergi
                   levhasindaki ad geciyor. KVKK md.10 kimlik bildirimini
                   "Okami" tek basina karsilamiyor. Kaldirma.
                   ⚠️ Marka tescilsiz: ® / ™ yazma.
                   ⚠️ Adres yalniz SEHIR duzeyinde: kayitli adres EV adresi. */}
              <p>© 2026 Okami<span className="kunye-ayrac" aria-hidden="true">·</span>Kadirhan Aydın<span className="kunye-ayrac" aria-hidden="true">·</span>VKN 1130913574<span className="kunye-ayrac" aria-hidden="true">·</span>Rize/Merkez, Türkiye</p>
              {/* ⚠️ Bu bag BILEREK `nofollow` DEGIL. */}
              <p>Okami Hub, <a href="https://www.okamiagency.com/">Okami Agency</a> tarafından geliştirilen bir yazılım platformudur.</p>
              <button type="button" className="kunye-cerez">Çerez tercihlerimi değiştir</button>
            </div>

            <div className="kunye-sag">
              <ul className="kunye-sosyal">
                <li><a href="https://x.com/okamigeo" aria-label="Okami X hesabı">
                  <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M17.5 3h3l-6.6 7.5L21.8 21h-6l-4.7-6.1L5.7 21h-3l7-8L2.5 3h6.2l4.2 5.6zm-1 16h1.7L7.6 4.7H5.8z" /></svg>
                </a></li>
                <li><a href="https://www.linkedin.com/showcase/okami-hub/" aria-label="Okami LinkedIn sayfası">
                  <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M4.98 3.5A2.5 2.5 0 1 1 5 8.5a2.5 2.5 0 0 1 0-5zM3 9.5h4V21H3zM9.5 9.5h3.8v1.6a4.2 4.2 0 0 1 3.7-2c3 0 4 2 4 5V21h-4v-5.5c0-1.4-.5-2.4-1.8-2.4-1 0-1.6.7-1.9 1.4-.1.2-.1.6-.1.9V21h-4z" /></svg>
                </a></li>
                <li><a href="https://www.instagram.com/okamihub.co/" aria-label="Okami Instagram hesabı">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="5" /><circle cx="12" cy="12" r="4" /><circle cx="17.2" cy="6.8" r="1.1" fill="currentColor" stroke="none" /></svg>
                </a></li>
                <li><a href="https://www.pinterest.com/okami_hub/" aria-label="Okami Pinterest hesabı">
                  <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2a10 10 0 0 0-3.6 19.3c-.1-.8-.2-2 0-2.9l1.2-5s-.3-.6-.3-1.5c0-1.4.8-2.5 1.8-2.5.9 0 1.3.6 1.3 1.4 0 .9-.5 2.2-.8 3.4-.2 1 .5 1.8 1.5 1.8 1.8 0 3.1-2.3 3.1-5.1 0-2.1-1.4-3.7-4-3.7-2.9 0-4.7 2.2-4.7 4.6 0 .8.2 1.4.6 1.9.2.2.2.3.1.5l-.2.8c-.1.3-.2.4-.5.2-1.3-.6-1.9-2.1-1.9-3.9 0-2.9 2.4-6.3 7.2-6.3 3.8 0 6.4 2.8 6.4 5.7 0 4-2.2 6.9-5.4 6.9-1.1 0-2.1-.6-2.5-1.3l-.7 2.6c-.2.8-.7 1.8-1.1 2.5A10 10 0 1 0 12 2z" /></svg>
                </a></li>
              </ul>
              {/* ⚠️ Odeme bandi beyaz cizilmis (svg icinde `fill="#FFFFFF"`):
                   zemin koyu oldugu surece kendi kutusuna gerek yok. */}
              <img className="kunye-iyzico" src="/img/maket/iyzico-logo-bandi.svg" alt="Kabul edilen ödeme yöntemleri: iyzico ile Öde, Mastercard, Visa, American Express, Troy" width="456" height="32" loading="lazy" />
            </div>
          </div>
        </div>
      </footer>
  );
}
