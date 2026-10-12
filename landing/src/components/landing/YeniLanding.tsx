/* ═══════════════════════════════════════════════════════════════════════
   YENI LANDING — okami-maket/index.html govdesinden tasindi (2026-09-30).

   ⚠️⚠️ BU DOSYA MAKETTEN URETILDI, elle yazilmadi. Maket
      ~/Desktop/okami-maket/ altinda duruyor; olcum harness'i ve tasarim
      kararlarinin gerekcesi orada. Bir olcuyu burada degistirirsen
      MAKETTE DE degistir, yoksa iki kaynak birbirinden ayrilir.
   ⚠️ `use client`: bolum icindeki davranislar (panel turu, SSS akordiyonu,
      donem secici, dar ekran menusu, ASCII kurt) tarayici tarafinda
      calisiyor; betikler `public/maket/` altindan yukleniyor.
   ⚠️ Gelistirme artiklari TASINMADI: maketteki `.not` kutusu cikarildi.
   ═══════════════════════════════════════════════════════════════════════ */
"use client";

import { MaketNav } from "./MaketNav";
import { MaketKunye } from "./MaketKunye";
import { MaketKitle } from "./MaketKitle";

export function YeniLanding() {
  return (
    <>

{/* ⚠️ Kivilcimin gradyani BURADA, isaretin icinde degil: ayni gradyan
     baska bir yerde de lazim olursa tek tanimdan besleniyor. Gizli svg,
     ekran okuyucuya gorunmuyor. */}
<svg width="0" height="0" aria-hidden="true" focusable="false" style={{position: 'absolute'}}>
  <defs>
    <linearGradient id="kivilcim-gradyan" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stopColor="#4f8cff" />
      <stop offset="50%" stopColor="#8f7ce8" />
      <stop offset="100%" stopColor="#ff7ab8" />
    </linearGradient>
  </defs>
</svg>

<div className="cerceve">

  {/* UST MENU */}
  <MaketNav />

  {/* HERO */}
  <section className="hero">
    {/* ⚠️ REFERANSTAKI CIZGI IZGARASI: iki dikey sac cizgisi (sayfa
         kabinin kenarlarinda) ve bir yatay cizgi; kesisimlerde kucuk birer
         kivilcim. Tamami SUS, o yuzden `aria-hidden`.
         ⚠️ Dikeyler `.ic` genisligine (1366px) hizali: sayfanin oteki
            bolumleri de o kaba oturuyor, cizgi baska bir yerde dursaydi
            izgara yalan soylerdi.
         ⚠️ Yatay cizginin yeri OLCULDU: dugmelerin merkezi hero ustunden
            302px. Yuzdeyle verilseydi hero boyu (1132px) kart ve sahneyi
            de icerdigi icin cizgi cok asagi duserdi. */}
    <div className="hero-cizgiler" aria-hidden="true">
      <div className="hero-cizgi-kap">
        <span className="hero-dikey sol"></span>
        <span className="hero-dikey sag"></span>
        <span className="hero-yatay"></span>
        <span className="hero-kivilcim sol">
          <svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 2c.4 5 4.6 9.6 9.6 10-5 .4-9.2 5-9.6 10-.4-5-4.6-9.6-9.6-10 5-.4 9.2-5 9.6-10z" /></svg>
        </span>
        <span className="hero-kivilcim sag">
          <svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 2c.4 5 4.6 9.6 9.6 10-5 .4-9.2 5-9.6 10-.4-5-4.6-9.6-9.6-10 5-.4 9.2-5 9.6-10z" /></svg>
        </span>
      </div>
    </div>
    {/* ⚠️⚠️ SİS KATMANI KALDIRILDI (2026-10-11, kullanıcı: "arkaplanda sis
        falan olmasın"). Burada `hero-bulut` kabı ve içindeki duman videosu
        vardı. `maket/sayfa.js` o videoyu `getElementById` ile arıyor ve
        bulamazsa SESSİZCE çıkıyor (null kapısı 10-05'te eklenmişti), yani
        betik kırılmıyor.
        ⚠️ Bu, 09-10'daki "hero arka planı geri gelsin" kararını BİLEREK
           çeviriyor; kullanıcı 10-11'de tersini istedi. */}
    {/* ⚠️ VERSAL CSS'TEN, KAYNAKTA CUMLE DUZENI: ekran okuyucu BUYUK
         HARFLI yazilmis metni bazen harf harf heceliyor. Bu kural sayfada
         oteki ust etiketlerde de var (akis rozeti, kart gozleri). */}
    <p className="hero-goz">Yapay zeka görünürlüğü yazılımı</p>
    <div className="hero-baslik-katmani" id="hero-baslik-katmani">
      {/* ⚠️ ASCII KURT KAFASI KALDIRILDI (2026-10-11, kullanıcı: "kurt 3d
          kafa olmasın"). Buradaki boş `<pre>`yi `maket/hero-ascii-kurt.js`
          dolduruyordu; betik de sayfadan çıkarıldı. */}
      {/* ⚠️ Kivilcim `<span>`, `<button>` DEGIL: artik bir eylem degil sus.
           `aria-hidden` sart, yoksa ekran okuyucu basligin sonuna
           anlamsiz bir oge ekliyor.
           ⚠️⚠️ ASAGIDAKI BOS HTML YORUMU SUS DEGIL: baslik metni ile
           kivilcim arasindaki satir sonunu yutuyor, yoksa o satir sonu
           bosluga donusup kivilcimi metinden ayiriyor. Bu aciklamayi
           oraya YAZMA: icinde yorum kapatan dizi gectigi an yorum erken
           kapaniyor ve kalan metin sayfaya dokuluyor (bir kez oldu). */}
      <h1>Yapay zeka görünürlüğünüzü ölçün, analiz edin ve artırın{/*
        */}<span className="h1-kivilcim" aria-hidden="true">
          <svg viewBox="0 0 24 24" fill="currentColor">
            <path d="M12 2c.4 5 4.6 9.6 9.6 10-5 .4-9.2 5-9.6 10-.4-5-4.6-9.6-9.6-10 5-.4 9.2-5 9.6-10z" />
          </svg>
        </span></h1>
    </div>
    {/* ⚠️ "8 motor" burada da geciyor: bento Olcum karti ve is akisi
         rozetiyle ayni sayi (katalogdaki en genis paket). Birini
         degistirirsen ucunu birden degistir.
         ⚠️ Sapkasiz "zeka": sayfa genelinde duz a kullaniliyor. */}
    <p className="hero-alt">Okami ile markanızın ChatGPT, Gemini ve Perplexity dahil 8 yapay zeka motorundaki GEO ve AI SEO performansını anlık takip edin ve rakiplerinizin önüne geçin.</p>
    <div className="hero-dugmeler">
      {/* ⚠️⚠️ DUGME DEGIL FORM, ve bu BILEREK. Tiklayinca adres cubuguna
          aciliyor; girilen adres `/register?url=...` olarak on dolduruluyor.
          Bu islev eski hero'da bir arama kutusu olarak vardi, maket
          tasarimina gecerken kaybolmustu (gerekce `Hero.tsx`teki
          `id="hero-cta"` notunda).
          ⚠️⚠️ JAVASCRIPT YOKSA DA CALISIR: form `action="/register"` ve
             `method="get"`. Betik yuklenmezse dugmeye basmak dogrudan kayit
             sayfasina goturuyor, yalniz adres on dolmuyor. Girdi kapali
             haldeyken `disabled`, yani bos `?url=` parametresi de gitmiyor.
          ⚠️ `id="hero-cta"` FORMUN USTUNDE: `MobilKabuk` bu seciciyi izliyor
             ve hero'nun ana eylemi ekrandayken alt cubugu gizliyor. Eski
             hero'da da id formun ustundeydi, kalibi bozma. */}
      <form className="hero-cta" id="hero-cta" action="/register" method="get">
        <input
          className="hero-cta-girdi"
          type="text"
          name="url"
          disabled
          autoComplete="url"
          placeholder="sitenizin-adresi.com"
          aria-label="Web sitenizin adresi"
        />
        <button className="hero-cta-dugme" type="submit">
          <span className="hero-cta-etiket">Ücretsiz başla</span>
          <span className="hero-cta-ok" aria-hidden="true">→</span>
        </button>
      </form>
      {/* ⚠️⚠️ CANLI DEMO (2026-10-01). `/demo` GERÇEK panelin kendisi,
          ekran görüntüsü ya da ikinci bir tasarım DEĞİL: veri katmanı
          kesilmiş hâlde çalışıyor (`panel/08h-demo.js`). Hero'daki ikincil
          yol artık fiyat değil demo, çünkü ziyaretçinin ilk sorusu "ne
          kadar" değil "ne yapıyor". Fiyat bağlantısı menüde duruyor. */}
      <a className="dugme dugme-duz" href="/demo">Canlı demoyu açın</a>
    </div>
    <div className="hero-kart">
      <div className="hero-zemin" aria-hidden="true"></div>
      <div className="sahne-sekmeler" id="sahne-sekmeler" role="tablist" aria-label="Panel turu"></div>

    <div className="hero-panel">
      {/* ⚠️ UC KATMAN, SIRASI ONEMLI:
             .sahne-kap   perspective TASIR (animate edilen ogenin kendisine
                          verilirse donus duzlesir, LivePanel/Sonuc notu)
             .sahne-kare  rotateX/rotateY + overflow:hidden = KADRAJ
             .sahne-kamera scale + translate, transform-origin 0 0 = KAMERA */}
      <div className="sahne-kap">
        <div className="sahne-kare" id="sahne-kare">
          <div className="sahne-kamera" id="sahne-kamera">
      <div className="cp" id="cp">
        {/* ⚠️ AYRI BIR PENCERE CUBUGU: dugmeler uygulamanin kendi ust
             cubuguna degil, ONUN USTUNDEKI pencere seridine ait. macOS'ta da
             oyle; ayni satira konunca "uygulamanin bir parcasi" gibi okunuyor.
             Tamamen dekoratif, `aria-hidden`: gercekte kapatmiyor,
             kucultmuyor, buyutmuyor. */}
        <div className="cp-cubuk" aria-hidden="true">
          <div className="cp-trafik"><i></i><i></i><i></i></div>
        </div>
        <div className="cp-ust">
          <div className="cp-marka"><span className="cp-logo"></span> Okami</div>
          <nav className="cp-sekmeler" aria-hidden="true">
            <span className="etkin">Genel Bakış</span>
            <span>AI Görünürlülüğü</span>
            <span>SEO</span>
            <span>İçerik</span>
            <span>Rakipler</span>
          </nav>
          <div className="cp-hesap" aria-hidden="true">DH</div>
        </div>

        <div className="cp-govde">
          <div className="cp-sol">
            <div className="cp-kpiler"></div>

            <div className="cp-kart cp-aktivite">
              <div className="cp-akt-ust">
                <div>
                  <h4>AI Görünürlülüğü</h4>
                  <p>Görünürlük oranı · 8 yapay zeka motoru</p>
                </div>
                <div className="cp-donemler" role="tablist" aria-label="Dönem">
                  <button type="button" role="tab" aria-selected="false">Günlük</button>
                  <button type="button" role="tab" aria-selected="false">Haftalık</button>
                  <button type="button" role="tab" aria-selected="true">Aylık</button>
                </div>
              </div>
              <div className="cp-akt-deger">
                <span className="cp-akt-yuzde">%38</span>
                <span className="cp-rozet cp-akt-rozet art">▲ 20 puan</span>
              </div>
              <div className="cp-grafik">
                <svg role="img" aria-label="Görünürlük oranı grafiği"></svg>
                <div className="cp-balon"></div>
              </div>
              <div className="cp-eksen"></div>
              <p className="cp-sr sr-only"></p>
            </div>
          </div>

          <div className="cp-sag">
            <div className="cp-kart cp-skor">
              <div className="cp-skor-ust">
                <h4>Görünürlük Skoru</h4>
                <span className="cp-rozet art cp-skor-rozet">▲ 10</span>
              </div>
              <div className="cp-skor-govde">
                <div className="cp-halka"></div>
                <div className="cp-skor-liste"></div>
              </div>
            </div>

            <div className="cp-kart cp-sirada">
              <div className="cp-sirada-ust">
                <h4>Sırada ne var</h4>
                <span>Tümü</span>
              </div>
              <p>En çok işe yarayacak işler</p>
              <div className="cp-isler"></div>
            </div>
          </div>
        </div>
      </div>
          </div>
        </div>
      </div>

    </div>
    </div>

    {/* ⚠️ ALTYAZI VE KONTROLLER KARTIN DISINDA. Icerideyken kart panelden
         cok asagi tasiyor ve metin renkli zeminde kaliyordu; referansta
         kart panele oturuyor, anlatim sayfanin zemininde. */}
    <div className="ic sahne-alt-kap">
      {/* ⚠️ BOLUM BASLIGI PANELIN ALTINDA: panel once goruluyor, baslik
           onu adlandiriyor. Ustune alinirsa hero'nun h1'iyle ayni ekranda
           iki buyuk baslik oluyor. */}
      <header className="sahne-giris">
        <h2>Yapay zeka görünürlüğünüzü tek panelden yönetin</h2>
        <p>Okami, markanızın yapay zeka aramalarındaki görünürlüğünü ölçmenizi, rakiplerinizle karşılaştırmanızı ve performansınızı geliştirmeniz gereken alanları tek panelden görmenizi sağlar.</p>
      </header>

      <div className="sahne-altyazi">
        <div className="sahne-metin">
          {/* ⚠️ Durak adi artik H3: dort durak bolumun alt basliklari,
               sade bir etiket degil. Metni `sahne.js` yaziyor. */}
          <h3 className="sahne-lab" id="sahne-lab"></h3>
          <p className="sahne-p" id="sahne-p"></p>
        </div>

      </div>
      <p className="sr-only" id="sahne-duyuru" aria-live="polite"></p>
    </div>
  </section>

  {/* TAM EKRAN SOZ: hero'nun hemen altindaki bolum gecisi (Statement.tsx).
       Canli sayfada 2026-08-24'te kaldirilmisti, 09-26'da geri getirildi. */}
  <section className="soz" id="soz" aria-label="Okami ne yapar">
    <div className="soz-sahne">
      <div className="soz-doku" aria-hidden="true">
          {/* ⚠️ ARKA PLAN VIDEOSU: higgsfield ile uretildi, sonra
               GRIYE cevrilip TERSLENDI. Sebebi kontrast garantisi:
               katman `mix-blend-multiply` ve multiply yalniz karartir.
               Ham hali turuncu-siyah oldugu icin carpinca terrakota alan
               tamamen kararyordu; ters gri surumde acik alan alani
               oldugu gibi birakiyor, koyu duman ise karartiyor. */}
          <video className="soz-duman-video" autoPlay muted loop playsInline preload="metadata" poster="/img/maket/soz-duman-poster.jpg">
            <source src="/img/maket/soz-duman.webm" type="video/webm" />
            <source src="/img/maket/soz-duman.mp4" type="video/mp4" />
          </video>
        </div>
      <div className="soz-ic">
        {/* ⚠️ Versal CSS'ten, kaynak metin cumle duzeninde: ekran okuyucu
            BUYUK HARFLI metni harf harf heceleyebiliyor. */}
        <p className="soz-goz">Geleneksel SEO&rsquo;nun ötesine geçin</p>
        <h2 className="soz-baslik">
          <span className="soz-satir"><span>Google’da görünür olmak</span></span>
          <span className="soz-satir"><span>artık tek başına yeterli değil</span></span>
        </h2>
        <div className="soz-ayrac" aria-hidden="true"></div>
        <div className="soz-p">
        {/* ⚠️⚠️ KAYNAKSIZ "100 MILYON" RAKAMI BURADAN CIKTI (2026-09-30).
             Eski metin "Her gun <sayac> milyondan fazla insan yapay zeka ile
             arama yapiyor" diyordu; sayfanin geri kalani "kaynagi olmayan sayi
             yayimlamayiz" derken bu cumle bir olcum iddiasi gibi duruyordu.
             Yeni metin ayni seyi rakamsiz soyluyor.
             ⚠️ `.soz-sayac` ile birlikte `soz.js`teki sayac issiz kaldi;
                betikte `if (sayac)` korumasi var, kirilmiyor. */}
        <p>Kullanıcılar artık bir ürün veya hizmet ararken yalnızca Google sonuçlarına değil; ChatGPT, Gemini, Grok ve diğer yapay zeka motorlarının verdiği yanıtlara da bakıyor.</p>
        <p>Okami, yapay zeka görünürlüğünüzü ölçerek hangi sorularda öne çıktığınızı, nerelerde geride kaldığınızı ve görünürlüğünüzü artırmak için hangi adımlara öncelik vermeniz gerektiğini gösterir.</p>
        </div>
      </div>
    </div>
  </section>

  {/* ⚠️⚠️ ORTU KATI: turuncu sahnenin USTUNE kayan her sey burada.
       Once yalniz "Ne yapiyoruz" bolumune negatif pay vermistim ve BOZDU:
       o bolum bir ekrandan kisa, bittigi yerde `.soz` pisti hala suruyor
       ve arkadaki turuncu sahne sonraki bolumlerin ALTINDAN goruluyordu.
       Ortu tek bolume degil, sonrasinin TAMAMINA verilmeli. */}
  <div className="ustkat">

  {/* ⚠️ `.ic` DISINDA: bolum turuncu sahnenin USTUNE kayiyor ve bunun icin
       zemininin cerceve genisligini kaplamasi gerekiyor. `.ic` icinde
       kalsaydi zemin 1366px'te biter, kenarlardan alttaki turuncu
       gorunurdu. Icerik yine icteki `.ic`de hizali. */}
  <section className="akis">
   <div className="ic">
      {/* ⚠️ ROZET VE ALT CUMLE KALDIRILDI (kullanici: "o yer sadece Okami
           ne yapiyor olsun"). Rozet zaten baslikla ayni seyi soyluyordu
           ("Ne yapiyoruz" + "Olcuyoruz, izliyoruz, duzeltiyoruz"), alt
           cumle de asagidaki uc kartin ozetiydi. */}
      <div className="akis-ust">
        <h2>Okami ne yapıyor</h2>
      </div>

      <div className="akis-kartlar">
        <article className="akis-kart">
          <div className="akis-simge">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="M9 6 3 12l6 6M15 6l6 6-6 6" /></svg>
          </div>
          <h3>Değerlendirme</h3>
          <p>Birden fazla AI motoru ile markanızı araştırıyoruz.</p>
        </article>

        <article className="akis-kart">
          <div className="akis-simge">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></svg>
          </div>
          <h3>Haftalık otomatik tarama</h3>
          <p>Skorunuz ve rakip karşılaştırmanız her hafta yenilenir.</p>
        </article>

        <article className="akis-kart">
          <div className="akis-simge">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="M4 17.5 9.5 12l3.2 3.2L20 8" /><path d="M15 8h5v5" /></svg>
          </div>
          <h3>Eksikleri sitenizde düzeltiyoruz</h3>
          <p>Sitenizdeki eksikleri gösteriyor ve düzenliyoruz.</p>
        </article>
      </div>
   </div>
  </section>


  {/* ⚠️ TAM GENISLIKTE SERIT: `.ic` icinde kalsaydi zemin 1366px'te
       biter ve kenarlarda beyaz pay kalirdi. Serit cerceve genisligini
       kapliyor, ICINDE yeni bir `.ic` var. Sablonun ritmi de boyle:
       ilk uc satir gri, sonraki beyaz. */}
  <div className="serit">
    <div className="ic">
    {/* BENTO: eski "SATIR A" ve "SATIR B" yerine gecti */}
    <section className="bento">
      <article className="bento-kart bento-genis bento-gorselli">
        {/* ⚠️⚠️ `width`/`height` GORSELI BUYUTMUYOR: cizim olcusunu CSS
          veriyor ve o kazaniyor. Bu iki oznitelik tarayiciya EN-BOY
          ORANINI soyluyor, yani gorsel inmeden once yerini ayirtiyor.
          Olmadiginda sayfa gorseller geldikce oynuyordu (olculdu: CLS
          0,0369). Deger gorselin GERCEK piksel olcusu olmak zorunda.
          ⚠️ `loading="lazy"`: dordu de ilk ekranin altinda. */}
        <img src="/img/maket/panel-genel-bakis-acik.webp" alt="Okami panelinin Genel Bakış ekranı" width="1100" height="850" loading="lazy" decoding="async" />
        <div className="bento-ortu" aria-hidden="true"></div>
        <p className="bento-goz">Panel</p>
        <h3>Kullanımı kolay panelimiz ile skorunuzu gözlemleyin ve arttırın</h3>
        <p>Kaç soruda geçtiğiniz, aylık anılma sayınız ve rakiplerinizle aranızdaki puanı gözlemleyin ve markanızı iyileştirin.</p>
        {/* ⚠️ Panel kartının bağlantısı DEMOYA gidiyor, kayda değil: kart
            paneli anlatıyor ve ziyaretçi onu kayıt olmadan görebiliyor. */}
        <a className="satir-bag" href="/demo">Paneli canlı deneyin <span>→</span></a>
      </article>

      <article className="bento-kart bento-terrakota">
        {/* ⚠️ Kartin ust yarisindaki koyu gorsel: ic ice halkalar, yani
             her hafta tekrarlanan olcum. Maskot DEGIL (kullanici: "farkli
             koyu bir gorsel, maskot kullanma"). Sus oldugu icin `alt=""`. */}
        <img className="bento-gorsel-ust" src="/img/maket/olcum-halkalar.webp" alt="" aria-hidden="true" width="1000" height="1000" loading="lazy" decoding="async" />
        <p className="bento-goz">Entegre</p>
        <h3>Kolay kurulum</h3>
        <p>Okami yazılımını websitenize entegre edip değişimi görün ve Okami sizin için ilk adımı atsın.</p>
      </article>

      <article className="bento-kart bento-acik">
        {/* ⚠️ Maskot KALDIRILDI (kullanici: "arka plan icin, maskot
             olmadan"). Yerine terrakota kartla ayni ailedeki acik tonlu
             halka gorseli; ikisi yan yana ayni motifin koyu ve acik hali.
             Sus oldugu icin `alt=""`. */}
        <img className="bento-gorsel-ust" src="/img/maket/ucretsiz-halkalar.webp" alt="" aria-hidden="true" width="1000" height="1000" loading="lazy" decoding="async" />
        <p className="bento-goz">Ücretsiz</p>
        <h3>İlk skorunuzu ücretsiz gözlemleyin</h3>
        {/* ⚠️ `data-ana-eylem`: `MobilKabuk` bu isareti tasiyan dugmeler
            ekrandayken telefondaki yapiskan alt cubugu gizliyor. Iki ana
            eylem ayni ekranda durmasin diye. UST MENUDEKI dugmeye BU
            ISARETI VERME: menu yapiskan, yani o dugme sayfanin
            tamaminda ekranda ve cubuk hicbir zaman gorunmez olur. */}
        <a className="dugme dugme-dolu-b" href="/register" data-ana-eylem>Ücretsiz başla</a>
      </article>

      <article className="bento-kart bento-genis bento-gorselli">
        <img src="/img/maket/panel-aksiyon.webp" alt="Panelde öncelikli aksiyon listesi" width="760" height="850" loading="lazy" decoding="async" />
        <div className="bento-ortu" aria-hidden="true"></div>
        <p className="bento-goz">Sıradaki adım</p>
        <h3>Nereden başlayacağınızı birlikte bulalım</h3>
        <p>Sonuçları gördünüz. Peki, şimdi ne yapmalı? Okami, görünürlüğünüzü artırmak için yapabileceklerinizi öncelik sırasına koyar.</p>
        <a className="satir-bag" href="#nasil">Nasıl çalışır <span>→</span></a>
      </article>
    </section>

    </div>
  </div>

  <div className="ic">

    {/* SEO / GEO: metinler korunarak hizali editoryal karsilastirmaya cevrildi. */}
    {/* ⚠️⚠️ GERCEK BIR `<table>`, kutu yigini DEGIL. Bu icerik satir satir
         eslesen bir karsilastirma; div'lerle taklit edilirse ekran okuyucu
         "SEO'nun temel amaci su, GEO'nunki bu" iliskisini kuramiyor.
         `<th scope>` ve `<caption>` o iliskiyi tasiyor.
         ⚠️ ONCE IKI PANEL DOLUSU DAGILMIS ANAHTAR KELIME vardi ("Google",
            "Tiklama", "Marka anilma"...). Kelimeler yan yana duruyordu ama
            hicbiri otekiyle eslesmiyordu, yani karsilastirma degil listeydi.
            Bu yuzden "AI slop" gibi okunuyordu: simetrik, dolgu, savsiz.
         ⚠️ SADECE BIR SUTUN VURGULU (GEO). Ikisi de vurgulu olsaydi tablo
            bir sav degil bir katalog olurdu.
         ⚠️ SEO KOTULENMIYOR: SSS'te "SEO hala onemli mi?" sorusuna "Evet"
            deniyor. Sutun soluk, cunku konu disi; kotu oldugu icin degil. */}
    {/* ⚠️⚠️ GEO TANITIM BOLUMU (2026-09-30, kullanicinin metin planindan).
        Yeri KIYASIN ONU ve bu bilincli: ziyaretci once GEO'nun NE oldugunu
        okuyor, sonra SEO ile FARKINI goruyor. Ters sirada tablo, tanimini
        bilmedigi bir seyi karsilastiriyor.
        ⚠️ Kendi bolum kabi yok, `.akis-ust` ile ayni ortali kalip: bir
           eyebrow + h2 + paragraf. Yeni bir kart/izgara eklemek sayfadaki
           kart sayisini artirip ritmi bozuyordu. */}
    <section className="geo-tanit" id="geo">
     <div className="ic geo-tanit-ic">
      <p className="hero-goz">GEO ve AI SEO ile tanışın</p>
      <h2>GEO ile yapay zeka aramalarında görünürlüğünüzü artırın</h2>
      <p className="geo-tanit-metin">
        GEO (Generative Engine Optimization), markaların ChatGPT, Gemini, Google AI
        Overviews ve diğer yapay zeka sistemleri tarafından oluşturulan yanıtlarda daha
        doğru anlaşılmasını, kaynak olarak kullanılmasını ve ilgili sorgularda görünür
        olmasını hedefleyen optimizasyon çalışmalarının bütünüdür.
      </p>
     </div>
    </section>

    <section className="kiyas" id="kiyas">
      <header className="kiyas-ust">
        <h2><em>GEO</em> ve SEO farkı nedir?</h2>
        <p>SEO, web sitelerinin arama motorlarındaki organik görünürlüğünü artırmaya odaklanırken GEO (Generative Engine Optimization), markaların yapay zeka tarafından oluşturulan cevaplarda daha görünür ve doğru şekilde temsil edilmesine odaklanır. İki yaklaşım birbirinin alternatifi değil, farklı arama deneyimlerini kapsayan tamamlayıcı çalışmalardır.</p>
      </header>

      {/* ⚠️ `overflow-x: auto` sarmali: dar ekranda tablo sayfayi yatay
           kaydirtmasin, kendi icinde kaysin. */}
      <div className="kiyas-kaydir">
        <table className="kiyas-tablo">
          <caption className="sr-only">Klasik SEO ile Okami'nin yaptığı GEO çalışmasının beş başlıkta karşılaştırması</caption>
          <thead>
            <tr>
              <td></td>
              <th scope="col">Klasik SEO</th>
              <th scope="col" className="kiyas-geo">Okami ile GEO</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <th scope="row"><span className="kiyas-no">01</span>Temel amaç</th>
              <td>Arama sonuçlarında organik görünürlüğü artırmak</td>
              <td className="kiyas-geo">Yapay zeka tarafından oluşturulan cevaplarda görünürlüğü artırmak</td>
            </tr>
            <tr>
              <th scope="row"><span className="kiyas-no">02</span>Ana ortam</th>
              <td>Google ve diğer klasik arama motorları</td>
              <td className="kiyas-geo">ChatGPT, Gemini, Perplexity, Grok vb.</td>
            </tr>
            <tr>
              <th scope="row"><span className="kiyas-no">03</span>Kullanıcı deneyimi</th>
              <td>Sonuç listeleri ve web sayfaları</td>
              <td className="kiyas-geo">Yapay zekanın doğrudan oluşturduğu cevaplar</td>
            </tr>
            <tr>
              <th scope="row"><span className="kiyas-no">04</span>Odak noktası</th>
              <td>Sayfa, içerik, teknik yapı, bağlantılar ve arama niyeti</td>
              <td className="kiyas-geo">İçeriğin yapay zeka tarafından anlaşılması, ilişkilendirilmesi ve cevaplarda kullanılabilirliği</td>
            </tr>
            <tr>
              <th scope="row"><span className="kiyas-no">05</span>Ölçüm</th>
              <td>Sıralama, organik trafik, tıklama, görünürlük</td>
              <td className="kiyas-geo">Görünürlük, marka anılma, kaynak gösterimi, sorgu kapsama</td>
            </tr>
          </tbody>
        </table>
      </div>

      <a className="kiyas-bag" href="#fiyatlar">Paketleri görün <span aria-hidden="true">→</span></a>

      {/* ⚠️ Tablodan SONRA gelen kapanis cumlesi: tablo iki yaklasimi
          AYIRIYOR, bu cumle ikisini Okami'de BIRLESTIRIYOR. Tablonun
          ustune alinirsa okuyucu daha farki gormeden "ikisini birlikte
          yapiyoruz" cumlesini okuyor ve cumle bosa dusuyor. */}
      <p className="kiyas-kapanis">
        Okami, SEO ve GEO performansınızı tek bir platformda analiz ederek markanızın hem
        arama sonuçlarındaki hem de yapay zeka yanıtlarındaki görünürlüğünü birlikte
        değerlendirmenizi sağlar.
      </p>
    </section>
  </div>

  <div className="ic">

    {/* DORT KARTLI IS AKISI */}
    <section className="is-akisi" id="nasil" aria-labelledby="is-akisi-baslik">
      <header className="is-akisi-giris">
        <h2 id="is-akisi-baslik">Okami nasıl çalışır</h2>
      </header>
      <div className="is-akisi-kartlar">
        <article className="is-akisi-kart is-akisi-mor">
          <div className="is-akisi-gorsel is-akisi-yildiz" aria-hidden="true">
            {/* ⚠️ SAHNE TEK BIR NOKTA (1x1): butun parcalar ondan
                 `translate(-50%, -50%)` ile aciliyor, yani hepsi AYNI
                 merkezi paylasiyor. Once merkez izgara ogesi, halka ve
                 kollar mutlak konumdaydi; ikisi farkli referans noktasi
                 kullandigi icin "O" halkanin ustunde kaliyordu. */}
            <div className="yildiz-sahne">
              <span className="yildiz-halka"></span>
              <span className="yildiz-kol kol-1"></span><span className="yildiz-kol kol-2"></span>
              <span className="yildiz-kol kol-3"></span><span className="yildiz-kol kol-4"></span>
              {/* ⚠️⚠️ MOTOR ISARETLERI: simple-icons (CC0-1.0, surum 16.33)
                   `path` verileri. DOSYA lisansi CC0, ama MARKALAR
                   sahiplerinin; nominatif kullanim (hangi motorlarda olcum
                   yapildigini soylemek) icin duruyorlar.
                   ⚠️ Renk `currentColor`: tek renk basiliyor. Bazi marka
                      kilavuzlari tek renk kullanimi icin kosul koyuyor,
                      yayina almadan once ucunu de oku.
                   ⚠️ `title` var ama sema `aria-hidden`; adlar sayfada
                      metin olarak zaten geciyor. */}
              <span className="yildiz-yorunge">
                <span className="yildiz-uydu uydu-1" title="ChatGPT">
                  <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M22.2819 9.8211a5.9847 5.9847 0 0 0-.5157-4.9108 6.0462 6.0462 0 0 0-6.5098-2.9A6.0651 6.0651 0 0 0 4.9807 4.1818a5.9847 5.9847 0 0 0-3.9977 2.9 6.0462 6.0462 0 0 0 .7427 7.0966 5.98 5.98 0 0 0 .511 4.9107 6.051 6.051 0 0 0 6.5146 2.9001A5.9847 5.9847 0 0 0 13.2599 24a6.0557 6.0557 0 0 0 5.7718-4.2058 5.9894 5.9894 0 0 0 3.9977-2.9001 6.0557 6.0557 0 0 0-.7475-7.0729zm-9.022 12.6081a4.4755 4.4755 0 0 1-2.8764-1.0408l.1419-.0804 4.7783-2.7582a.7948.7948 0 0 0 .3927-.6813v-6.7369l2.02 1.1686a.071.071 0 0 1 .038.052v5.5826a4.504 4.504 0 0 1-4.4945 4.4944zm-9.6607-4.1254a4.4708 4.4708 0 0 1-.5346-3.0137l.142.0852 4.783 2.7582a.7712.7712 0 0 0 .7806 0l5.8428-3.3685v2.3324a.0804.0804 0 0 1-.0332.0615L9.74 19.9502a4.4992 4.4992 0 0 1-6.1408-1.6464zM2.3408 7.8956a4.485 4.485 0 0 1 2.3655-1.9728V11.6a.7664.7664 0 0 0 .3879.6765l5.8144 3.3543-2.0201 1.1685a.0757.0757 0 0 1-.071 0l-4.8303-2.7865A4.504 4.504 0 0 1 2.3408 7.872zm16.5963 3.8558L13.1038 8.364 15.1192 7.2a.0757.0757 0 0 1 .071 0l4.8303 2.7913a4.4944 4.4944 0 0 1-.6765 8.1042v-5.6772a.79.79 0 0 0-.407-.667zm2.0107-3.0231l-.142-.0852-4.7735-2.7818a.7759.7759 0 0 0-.7854 0L9.409 9.2297V6.8974a.0662.0662 0 0 1 .0284-.0615l4.8303-2.7866a4.4992 4.4992 0 0 1 6.6802 4.66zM8.3065 12.863l-2.02-1.1638a.0804.0804 0 0 1-.038-.0567V6.0742a4.4992 4.4992 0 0 1 7.3757-3.4537l-.142.0805L8.704 5.459a.7948.7948 0 0 0-.3927.6813zm1.0976-2.3654l2.602-1.4998 2.6069 1.4998v2.9994l-2.5974 1.4997-2.6067-1.4997Z" /></svg>
                </span>
                <span className="yildiz-uydu uydu-2" title="Gemini">
                  <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M11.04 19.32Q12 21.51 12 24q0-2.49.93-4.68.96-2.19 2.58-3.81t3.81-2.55Q21.51 12 24 12q-2.49 0-4.68-.93a12.3 12.3 0 0 1-3.81-2.58 12.3 12.3 0 0 1-2.58-3.81Q12 2.49 12 0q0 2.49-.96 4.68-.93 2.19-2.55 3.81a12.3 12.3 0 0 1-3.81 2.58Q2.49 12 0 12q2.49 0 4.68.96 2.19.93 3.81 2.55t2.55 3.81" /></svg>
                </span>
                <span className="yildiz-uydu uydu-3" title="Perplexity">
                  <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M22.3977 7.0896h-2.3106V.0676l-7.5094 6.3542V.1577h-1.1554v6.1966L4.4904 0v7.0896H1.6023v10.3976h2.8882V24l6.932-6.3591v6.2005h1.1554v-6.0469l6.9318 6.1807v-6.4879h2.8882V7.0896zm-3.4657-4.531v4.531h-5.355l5.355-4.531zm-13.2862.0676 4.8691 4.4634H5.6458V2.6262zM2.7576 16.332V8.245h7.8476l-6.1149 6.1147v1.9723H2.7576zm2.8882 5.0404v-3.8852h.0001v-2.6488l5.7763-5.7764v7.0111l-5.7764 5.2993zm12.7086.0248-5.7766-5.1509V9.0618l5.7766 5.7766v6.5588zm2.8882-5.0652h-1.733v-1.9723L13.3948 8.245h7.8478v8.087z" /></svg>
                </span>
                <span className="yildiz-uydu uydu-4" title="Claude">
                  <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="m4.7144 15.9555 4.7174-2.6471.079-.2307-.079-.1275h-.2307l-.7893-.0486-2.6956-.0729-2.3375-.0971-2.2646-.1214-.5707-.1215-.5343-.7042.0546-.3522.4797-.3218.686.0608 1.5179.1032 2.2767.1578 1.6514.0972 2.4468.255h.3886l.0546-.1579-.1336-.0971-.1032-.0972L6.973 9.8356l-2.55-1.6879-1.3356-.9714-.7225-.4918-.3643-.4614-.1578-1.0078.6557-.7225.8803.0607.2246.0607.8925.686 1.9064 1.4754 2.4893 1.8336.3643.3035.1457-.1032.0182-.0728-.164-.2733-1.3539-2.4467-1.445-2.4893-.6435-1.032-.17-.6194c-.0607-.255-.1032-.4674-.1032-.7285L6.287.1335 6.6997 0l.9957.1336.419.3642.6192 1.4147 1.0018 2.2282 1.5543 3.0296.4553.8985.2429.8318.091.255h.1579v-.1457l.1275-1.706.2368-2.0947.2307-2.6957.0789-.7589.3764-.9107.7468-.4918.5828.2793.4797.686-.0668.4433-.2853 1.8517-.5586 2.9021-.3643 1.9429h.2125l.2429-.2429.9835-1.3053 1.6514-2.0643.7286-.8196.85-.9046.5464-.4311h1.0321l.759 1.1293-.34 1.1657-1.0625 1.3478-.8804 1.1414-1.2628 1.7-.7893 1.36.0729.1093.1882-.0183 2.8535-.607 1.5421-.2794 1.8396-.3157.8318.3886.091.3946-.3278.8075-1.967.4857-2.3072.4614-3.4364.8136-.0425.0304.0486.0607 1.5482.1457.6618.0364h1.621l3.0175.2247.7892.522.4736.6376-.079.4857-1.2142.6193-1.6393-.3886-3.825-.9107-1.3113-.3279h-.1822v.1093l1.0929 1.0686 2.0035 1.8092 2.5075 2.3314.1275.5768-.3218.4554-.34-.0486-2.2039-1.6575-.85-.7468-1.9246-1.621h-.1275v.17l.4432.6496 2.3436 3.5214.1214 1.0807-.17.3521-.6071.2125-.6679-.1214-1.3721-1.9246L14.38 17.959l-1.1414-1.9428-.1397.079-.674 7.2552-.3156.3703-.7286.2793-.6071-.4614-.3218-.7468.3218-1.4753.3886-1.9246.3157-1.53.2853-1.9004.17-.6314-.0121-.0425-.1397.0182-1.4328 1.9672-2.1796 2.9446-1.7243 1.8456-.4128.164-.7164-.3704.0667-.6618.4008-.5889 2.386-3.0357 1.4389-1.882.929-1.0868-.0062-.1579h-.0546l-6.3385 4.1164-1.1293.1457-.4857-.4554.0608-.7467.2307-.2429 1.9064-1.3114Z" /></svg>
                </span>
              </span>
              {/* ⚠️ LOGONUN TAM HALI (`logo-okami-mark.svg`): kendi koyu
                   dairesiyle birlikte. Once saydam surume gecilmisti ama o
                   sirada kabin de dairesi vardi ve ikisi ust uste "cember
                   icinde cember" goruluyordu; kap kaldirilinca asil logo
                   geri geldi. `-saydam.svg` dosyasi duruyor, baska bir
                   yerde lazim olursa diye. */}
              <span className="yildiz-merkez"><img src="/img/maket/logo-okami-mark.svg" alt="" width="150" height="150" loading="lazy" decoding="async" /></span>
            </div>
          </div>
          <div className="is-akisi-kopya">
            <span className="is-akisi-no">01 / MARKA</span>
            <h3>Markanızı tanımlayın</h3>
          </div>
        </article>
        {/* ⚠️ ACIK KART (bento'daki krem kartin karsiligi): dort koyu kart
             arasinda bir acik yuzey ritmi kuruyor. Sema renkleri de
             ceviriliyor, koyu icin secilmis griler kremde okunmuyor. */}
        <article className="is-akisi-kart is-akisi-acik">
          <div className="is-akisi-gorsel is-akisi-sorgu" aria-hidden="true">
            <div className="sorgu-kutusu"><span>Markam yapay zekada nerede geçiyor?</span><b>↗</b></div>
            <div className="sorgu-hat"></div>
            <div className="sorgu-cevap">
              {/* ⚠️ Sohbet akisi: once "yaziyor" noktalari, sonra satirlar
                   tek tek beliriyor, en son motor etiketi. Oge sirasi
                   animasyonun sirasi; karistirma. */}
              <span className="sorgu-yaziyor"><i></i><i></i><i></i></span>
              <span className="sorgu-satir s1"></span><span className="sorgu-satir s2"></span>
              <span className="sorgu-satir s3"></span><span className="sorgu-satir s4"></span>
              <span className="sorgu-etiket">8 MOTORA KADAR</span>
            </div>
          </div>
          <div className="is-akisi-kopya">
            <span className="is-akisi-no">02 / DEĞERLENDİRME</span>
            <h3>Hangi cevapta geçtiğinizi görün</h3>
          </div>
        </article>
        {/* ⚠️ Bu kart RENKLI (bento'daki terrakota kartin karsiligi):
             dort koyu kart pespese durunca bolum tek blok gibi okunuyordu.
             Rengi tasiyan kart bilerek IYILESTIRME: semasi zaten sicak
             tonlu (Olcum -> Aksiyon), renkle ayni aileden. */}
        <article className="is-akisi-kart is-akisi-terrakota">
          <div className="is-akisi-gorsel is-akisi-yol" aria-hidden="true">
            <div className="yol-girdi"><span>Ölçüm</span><strong>38</strong></div>
            <div className="yol-cizgi"></div>
            <div className="yol-orta"><span>✦</span></div>
            <div className="yol-cizgi"></div>
            <div className="yol-cikti"><span>Aksiyon</span><strong>↗</strong></div>
          </div>
          <div className="is-akisi-kopya">
            <span className="is-akisi-no">03 / İYİLEŞTİRME</span>
            <h3>Eksikleri düzeltelim</h3>
          </div>
        </article>
        <article className="is-akisi-kart is-akisi-telefon is-akisi-lacivert">
          <div className="is-akisi-gorsel is-akisi-ekranlar" aria-hidden="true">
            {/* ⚠️ SEMA, EKRAN GORUNTUSU DEGIL: oteki uc kart da cizim.
                 ⚠️ Ilk hali soyut kutulardan ibaretti ve "telefon" diye
                    okunmuyordu; simdi cihaz belirgin (ada, tuslar, ana
                    ekran cizgisi) ve ekranda panelin tek cumlelik ozeti
                    var: skor + kucuk egri.
                 ⚠️ 38 rakami kart 3'teki "Olcum 38" ile AYNI bilerek: ayni
                    sonucun telefonda da gorundugunu soyluyor. Degistirirsen
                    ikisini birlikte degistir. */}
            <div className="tel-sema">
              <span className="tel-dugme ses"></span>
              <span className="tel-dugme kilit"></span>
              <span className="tel-ada"></span>
              <div className="tel-ekran">
                <span className="tel-satir kisa"></span>
                <strong className="tel-skor">38</strong>
                <span className="tel-satir orta"></span>
                <svg className="tel-egri" viewBox="0 0 100 34" fill="none" aria-hidden="true">
                  <path d="M2 28 L18 24 L34 26 L50 18 L66 14 L82 9 L98 5" stroke="#d8b996" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
                <div className="tel-kutular"><b></b><b></b></div>
              </div>
              <span className="tel-ana"></span>
            </div>
          </div>
          <div className="is-akisi-kopya">
            <span className="is-akisi-no">04 / TAKİP</span>
            <h3>Sonucu telefondan da izleyin</h3>
          </div>
        </article>
      </div>
    </section>


    {/* ⚠️ "Kimlerle calisiyoruz" is akisi ile fiyat arasinda ve yeri keyfi
        degil: fiyati onune almak ziyaretciye kime ne yaptigimizi
        anlatmadan rakam gosteriyor.
        ⚠️⚠️ BASARI HIKAYELERI BOLUMU BURADAN KALDIRILDI (2026-10-01,
           kullanici: "bunu landingden kaldir"). Bir sure burada `MaketVaka`
           duruyordu. Bilesen ve stilleri DISKTE DURUYOR ve `/basari-hikayeleri`
           sayfasi ayni karti (`VakaKart`) kullanmaya devam ediyor; olu kod
           sanip silme. Menu ile kunyedeki "Basari hikayeleri" baglantilari
           zaten o SAYFAYA gidiyor, capaya degil, yani kirilan yol yok. */}
    <MaketKitle />

  </div>

  {/* MOTOR MOTOR OLCUM */}

  {/* ⚠️ `.ustkat-2`: motor bolumu yapiskanken bu kat onun UZERINE
       kayiyordu; yapiskanlik kalkinca bindirme de kalkti, geriye yalniz
       koyu zemin kaldi. Ic `.ic` kabi bosaldigi icin kaldirildi. */}
  <div className="ustkat-2">

  {/* FIYATLAR */}
  <section className="fiyat" id="fiyatlar">
    <div className="fiyat-ust">
      <h2>Fiyatlandırma</h2>
    </div>

    <div className="fiyat-donem" role="group" aria-label="Faturalandırma dönemi">
      <button type="button" data-donem="ay" aria-pressed="true">Aylık plan<em>ilk 3 ay %10 indirim</em></button>
      <button type="button" data-donem="yil" aria-pressed="false">Yıllık plan<em>%20 indirim</em></button>
    </div>


    <div className="fiyat-kartlar">
      <article className="fkart">
        <div className="fkart-basliklar">
          <h3 className="fkart-ad">Ücretsiz</h3>
          <p className="fkart-kitle">Önce görmek isteyen herkes</p>
        </div>
        <p className="fkart-liste" data-liste="0"></p>
        <p className="fkart-fiyat"><span className="fkart-tutar" data-ayl="0">₺0</span></p>
        <p className="fkart-donem-not" data-ayl="0">Ödeme gerekmez</p>
        <p className="fkart-teklif">Yapay zekadaki durumunuzu ücretsiz görün</p>
        <a className="fkart-cta fkart-cta-ikincil" href="/register">Ücretsiz dene</a>
        <p className="fkart-icerir">Şunları içerir</p>
        <ul>
          <li>8 AI motorunda ölçüm</li>
          <li>AI görünürlük skoru</li>
          <li>1 site</li>
          <li>1 rakip takibi (kurulumda bir kez)</li>
          <li>Ayda 15 kredi</li>
          <li className="yok">Otomatik tarama yok</li>
          <li className="yok">Tanıtım kodlarını siteye yayınlama yok</li>
          <li className="yok">Rakipleri sizin yerinize bulma yok</li>
          <li className="yok">İçerik taslağı üretimi yok</li>
        </ul>
      </article>
      {/* ⚠️⚠️ GİRİŞ BASAMAĞI (2026-10-02 kullanıcı: "ekstra plan ekle 4 bin
          liralık"). Ücretsiz ile bir sonraki basamak arasında 10 katlık bir
          boşluk vardı; ücretsiz ölçümü beğenen tek siteli işletmenin gidecek
          yeri yoktu.
          ⚠️⚠️ AD ÇAKIŞMASI VARDI VE ÇÖZÜLDÜ: bu kartın doğal adı "Başlangıç"
             ve o ad ₺10.000'lik kartta duruyordu. Bu dosyadaki kart adları
             katalogdakilerle (`config/plans.js` → `name`) zaten AYRIŞIKTI
             (katalogda "SEO + AI SEO Paketi", burada "Başlangıç"), yani ad
             zaten serbestti. ₺10.000 kartı "Büyüme" oldu, merdiven artık
             Ücretsiz → Başlangıç → Büyüme → Profesyonel → Enterprise.
          ⚠️ FİYAT `config/plans.js` -> `baslangic-paketi` ile EŞİT olmak
             zorunda (`priceTRY: 4000`, `indirimliTRY: 3600`). Bu depoda fiyat
             sürüklenmesi iki kez oldu ve ikisi de "ikinci bir yere yazıldığı"
             için sessizce ilerledi.
          ⚠️⚠️ ARTIK NÖBETÇİSİ VAR: `test/landing-maket-fiyat.test.js` bu
             karttaki `data-liste` / `data-ayl` değerlerini ve görünen tutarı
             katalogla karşılaştırıyor; kartı pakete CTA'daki `?paket=`
             kimliğinden bağlıyor. Eski nöbetçi (`billing-landing-fiyat`)
             sayfada ARTIK ÇİZİLMEYEN `paketler.ts` + `Pricing.tsx`e bakıyordu,
             yani görünen rakamı hiçbir şey kollamıyordu (2026-10-10 bulgusu). */}
      <article className="fkart">
        <div className="fkart-basliklar">
          <h3 className="fkart-ad">Başlangıç</h3>
          <p className="fkart-kitle">Tek siteli işletmeler</p>
        </div>
        <p className="fkart-liste" data-liste="4000"><s>₺4.000</s></p>
        <p className="fkart-fiyat"><span className="fkart-tutar" data-ayl="4000">₺3.600</span><span className="fkart-birim">/ay</span></p>
        <p className="fkart-donem-not" data-ayl="4000">İlk 3 ay, sonra ₺4.000/ay</p>
        <p className="fkart-teklif"></p>
        <a className="fkart-cta fkart-cta-ikincil" href="/register?paket=baslangic-paketi">Hemen başla</a>
        <p className="fkart-icerir">Şunları içerir</p>
        <ul>
          <li>8 AI motorunda ölçüm</li>
          <li>AI görünürlük skoru</li>
          <li>1 site</li>
          <li>Site başına 5 rakip takibi</li>
          <li>Ayda 150 kredi</li>
          <li>Haftalık otomatik AI taraması</li>
          <li>Haftalık otomatik SEO taraması</li>
          <li>Genel SEO çalışması</li>
          <li>Rakipleri sizin yerinize bulma</li>
          <li>Öncesi ve sonrası</li>
          <li className="yok">Tanıtım kodlarını siteye yayınlama yok</li>
        </ul>
      </article>
      <article className="fkart">
        <span className="fkart-nisan">Popüler</span>
        <div className="fkart-basliklar">
          <h3 className="fkart-ad">Büyüme</h3>
          <p className="fkart-kitle">KOBİ&#x27;ler ve büyüyen markalar</p>
        </div>
        <p className="fkart-liste" data-liste="10000"><s>₺10.000</s></p>
        <p className="fkart-fiyat"><span className="fkart-tutar" data-ayl="10000">₺9.000</span><span className="fkart-birim">/ay</span></p>
        <p className="fkart-donem-not" data-ayl="10000">İlk 3 ay, sonra ₺10.000/ay</p>
        <p className="fkart-teklif"></p>
        <a className="fkart-cta fkart-cta-birincil" href="/register?paket=yapay-zeka-danismanlik" data-ana-eylem>Hemen başla</a>
        <p className="fkart-icerir">Şunları içerir</p>
        <ul>
          <li>8 AI motorunda ölçüm</li>
          <li>AI görünürlük skoru</li>
          <li>3 site</li>
          <li>Site başına 25 rakip takibi</li>
          <li>Ayda 550 kredi</li>
          <li>Haftalık otomatik AI taraması</li>
          <li>Haftalık otomatik SEO taraması</li>
          <li>Genel SEO çalışması</li>
          <li>Rakipleri sizin yerinize bulma</li>
          <li>Tanıtım kodlarını siteye yayınlama</li>
          <li>İçerik taslağı üretimi</li>
          <li>Öncesi ve sonrası</li>
        </ul>
      </article>
      <article className="fkart">
        <div className="fkart-basliklar">
          <h3 className="fkart-ad">Profesyonel</h3>
          <p className="fkart-kitle">Büyük ve kurumsal şirketler</p>
        </div>
        <p className="fkart-liste" data-liste="15000"><s>₺15.000</s></p>
        <p className="fkart-fiyat"><span className="fkart-tutar" data-ayl="15000">₺13.500</span><span className="fkart-birim">/ay</span></p>
        <p className="fkart-donem-not" data-ayl="15000">İlk 3 ay, sonra ₺15.000/ay</p>
        <p className="fkart-teklif"></p>
        <a className="fkart-cta fkart-cta-ikincil" href="/register?paket=kurumsal-danismanlik">Hemen başla</a>
        <p className="fkart-icerir">Şunları içerir</p>
        <ul>
          <li>8 AI motorunda ölçüm</li>
          <li>AI görünürlük skoru</li>
          <li>3 site</li>
          <li>Site başına 25 rakip takibi</li>
          <li>Ayda 1.100 kredi</li>
          <li>Günlük otomatik AI taraması</li>
          <li>Haftalık otomatik SEO taraması</li>
          <li>Genel SEO çalışması</li>
          <li>Rakipleri sizin yerinize bulma</li>
          <li>Tanıtım kodlarını siteye yayınlama</li>
          <li>İçerik taslağı üretimi</li>
          <li>Öncesi ve sonrası</li>
          <li>Öncelikli destek</li>
        </ul>
      </article>
      <article className="fkart">
        <div className="fkart-basliklar">
          <h3 className="fkart-ad">Enterprise</h3>
          <p className="fkart-kitle">Ajanslar ve dev kuruluşlar</p>
        </div>
        <p className="fkart-liste" data-liste=""></p>
        <p className="fkart-fiyat"><span className="fkart-tutar" data-ayl="">Özel fiyat</span></p>
        <p className="fkart-donem-not" data-ayl="">Kapsama göre</p>
        <p className="fkart-teklif"></p>
        <a className="fkart-cta fkart-cta-ikincil" href="#iletisim">Teklif al</a>
        <p className="fkart-icerir">Şunları içerir</p>
        <ul>
          <li>8 AI motorunda ölçüm</li>
          <li>AI görünürlük skoru</li>
          <li>25 site</li>
          <li>Site başına 25 rakip takibi</li>
          <li>Ayda 5.500 kredi</li>
          <li>Haftalık otomatik AI taraması</li>
          <li>Haftalık otomatik SEO taraması</li>
          <li>Genel SEO çalışması</li>
          <li>Rakipleri sizin yerinize bulma</li>
          <li>Tanıtım kodlarını siteye yayınlama</li>
          <li>İçerik taslağı üretimi</li>
          <li>Öncesi ve sonrası</li>
          <li>Öncelikli destek</li>
          <li>Kendi markanızla paylaşılan rapor</li>
        </ul>
      </article>
    </div>

    {/* ⚠️⚠️ BU IKI SATIRI SILME. Maket tasariminda YOKTULAR (gorsel
        sadelik icin cikarilmislardi) ve canliya alinirken GERI KONDULAR;
        ikisi de canli `Pricing.tsx`ten birebir.
        ⚠️⚠️ IKINCI SATIR PARA MESELESI, sus degil: banka kartiyla odeyen
           musteriye ilk 3 ay indirimi UYGULANMIYOR (`config/plans.js:657`).
           Kartin buyuk rakami indirimli tutari gosteriyor. Bu cumle
           olmazsa banka kartiyla odeyen kisi 9.000 bekleyip 10.000
           oduyor. Indirim yan cumlesini kisaltma.
        ⚠️ Dayanaklari `Pricing.tsx`teki ayni satirlarin ustunde zincir
           halinde yazili; metni degistirirsen once orayi oku. */}
    <p className="fiyat-not">
      Fiyatlara KDV dahildir. Kredi kartı ile otomatik, banka kartı ile manuel ödeme.
    </p>
    <p className="fiyat-not">
      Taahhüt yok: kredi kartıyla aboneliği panelden istediğiniz an iptal edersiniz,
      ödediğiniz dönemin sonuna kadar kullanırsınız. Banka kartıyla bir aylık peşin
      ödenir, kendiliğinden yenilenmez ve ilk 3 ay indirimi uygulanmaz.
    </p>

    <button type="button" className="fiyat-karsilastir" aria-expanded="false" aria-controls="fiyat-karsilastirma">
      <span><b>Paketleri tek tek karşılaştır</b><small>15 özellik, 5 paket</small></span>
      <i aria-hidden="true">+</i>
    </button>
    <div className="fiyat-tablo" id="fiyat-karsilastirma" hidden>
      <table>
        <thead>
          {/* ⚠️⚠️ SÜTUN SAYISI 4 -> 5 (2026-10-02). Sütun eklenirken HER satırın
              hücresi de eklendi; biri unutulsa tablo kayar ve her satır bir
              sonraki paketin değerini gösterir. Bu sınıf bu depoda bir kez
              yaşandı (2026-09-07, sütun silinirken). */}
          <tr><th scope="col">Özellik</th><th scope="col">Ücretsiz</th><th scope="col">Başlangıç</th><th scope="col">Büyüme</th><th scope="col">Profesyonel</th><th scope="col">Enterprise</th></tr>
        </thead>
        <tbody>
            <tr><th scope="row">Takip edilen site</th><td>1</td><td>1</td><td>3</td><td>3</td><td>25</td></tr>
            {/* ⚠️⚠️ SATIR KREDİYE DÖNDÜ (2026-10-02). Sabit ölçüm kotası
                 ("Ayda 30") artık yanlış olurdu: ölçüm, içerik ve iyileştirme
                 tek bir kredi bakiyesinden yanıyor ve müşteri krediyi istediği
                 işe bölüyor. Fiyatlar `config/krediler.js`. */}
            <tr><th scope="row">Aylık kredi</th><td>15</td><td>150</td><td>550</td><td>1.100</td><td>5.500</td></tr>
            <tr><th scope="row">Bir görünürlük ölçümünün bedeli</th><td>10 kredi</td><td>10 kredi</td><td>10 kredi</td><td>10 kredi</td><td>10 kredi</td></tr>
            <tr><th scope="row">Ölçümde kullanılan AI motoru</th><td>8</td><td>8</td><td>8</td><td>8</td><td>8</td></tr>
            <tr><th scope="row">Otomatik AI taraması</th><td className="yok" aria-label="yok">✕</td><td>Haftalık</td><td>Haftalık</td><td>Günlük</td><td>Haftalık</td></tr>
            <tr><th scope="row">Otomatik SEO taraması (haftalık)</th><td className="yok" aria-label="yok">✕</td><td className="var" aria-label="var">✓</td><td className="var" aria-label="var">✓</td><td className="var" aria-label="var">✓</td><td className="var" aria-label="var">✓</td></tr>
            <tr><th scope="row">Takip edilen rakip (site başına)</th><td>1</td><td>5</td><td>25</td><td>25</td><td>25</td></tr>
            <tr><th scope="row">Rakipleri sizin yerinize bulma</th><td className="yok" aria-label="yok">✕</td><td className="var" aria-label="var">✓</td><td className="var" aria-label="var">✓</td><td className="var" aria-label="var">✓</td><td className="var" aria-label="var">✓</td></tr>
            <tr><th scope="row">Genel SEO çalışması</th><td className="yok" aria-label="yok">✕</td><td className="var" aria-label="var">✓</td><td className="var" aria-label="var">✓</td><td className="var" aria-label="var">✓</td><td className="var" aria-label="var">✓</td></tr>
            <tr><th scope="row">Tanıtım kodlarını siteye yayınlama</th><td className="yok" aria-label="yok">✕</td><td className="yok" aria-label="yok">✕</td><td className="var" aria-label="var">✓</td><td className="var" aria-label="var">✓</td><td className="var" aria-label="var">✓</td></tr>
            <tr><th scope="row">Öncesi ve sonrası</th><td className="yok" aria-label="yok">✕</td><td className="var" aria-label="var">✓</td><td className="var" aria-label="var">✓</td><td className="var" aria-label="var">✓</td><td className="var" aria-label="var">✓</td></tr>
            <tr><th scope="row">İçerik taslağı üretimi</th><td className="yok" aria-label="yok">✕</td><td>5 kredi</td><td>5 kredi</td><td>5 kredi</td><td>5 kredi</td></tr>
            <tr><th scope="row">Öncelikli destek</th><td className="yok" aria-label="yok">✕</td><td className="yok" aria-label="yok">✕</td><td className="yok" aria-label="yok">✕</td><td className="var" aria-label="var">✓</td><td className="var" aria-label="var">✓</td></tr>
            <tr><th scope="row">Kendi markanızla paylaşılan rapor</th><td className="yok" aria-label="yok">✕</td><td className="yok" aria-label="yok">✕</td><td className="yok" aria-label="yok">✕</td><td className="yok" aria-label="yok">✕</td><td className="var" aria-label="var">✓</td></tr>
        </tbody>
      </table>
      {/* ⚠️⚠️ MOTOR ADLARI TABLODAN ÇIKIP NOTA İNDİ (2026-10-02). Satır
          tablodaydı ve beş sütunun BEŞİ DE aynı sekizliyi yazıyordu ("tüm
          paketlerde 8 motor" kararından sonra), yani hiçbir şey ayırt etmiyor
          ama tabloyu şişiriyordu: her hücre uzun bir liste, `max-width: 15rem`
          ile beş sütun ~1.200px ve dar ekranda yatay kaydırma uzayıp gidiyordu.
          ⚠️ BİLGİ KAYBOLMADI, TEKİLLEŞTİ. Adlar `services/citation/engines`
             kaydıyla birebir kalmak zorunda; nöbetçi
             (`test/motor-sayisi-iddiasi.test.js`) onu kolluyor. */}
      <p className="fiyat-not fiyat-motor-not">
        Her pakette aynı sekiz motor ölçülüyor: Gemini, ChatGPT, Perplexity, Claude,
        Google AI Overviews, Google AI Mode, Microsoft Copilot, Grok.
      </p>
    </div>
  </section>

  <div className="ic">

    {/* SSS */}
    <section className="sss" id="sss">
      <div className="sss-ust">
        <h2>Sıkça sorulan sorular</h2>
        <a href="#sss">Tüm soruları gör
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12h14" /><path d="m12 5 7 7-7 7" /></svg>
        </a>
        {/* ⚠️ SAYFA ICI BAG, dugme DEGIL: hedef zaten ayni sayfadaki
             iletisim bolumu. `<a href="#iletisim">` klavyeyle, yeni
             sekmede acmakla ve ekran okuyucuyla dogru calisiyor; JS'li bir
             dugme bunlarin ucunu de bozardi.
             ⚠️ Yumusak kaydirma sayfanin kendi `scroll-behavior: smooth`
                kuralindan geliyor, ayrica betik gerekmiyor. */}
        <a className="sss-iletisim" href="#iletisim">Bizimle iletişim kurun
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12h14" /><path d="m12 5 7 7-7 7" /></svg>
        </a>
      </div>

      <div className="sss-liste">
        <div className="sss-oge">
          <button type="button" className="sss-soru" aria-expanded="false" aria-controls="sss-c0">
            GEO nedir?
            <span className="sss-isaret" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m6 9 6 6 6-6" /></svg></span>
          </button>
          <div className="sss-cevap" id="sss-c0" role="region">
            <div><p>GEO, Generative Engine Optimization&#x27;ın kısaltması; Türkçesi kabaca üretken arama motoru optimizasyonu. İşi şu: birisi ChatGPT&#x27;ye, Gemini&#x27;ye ya da Perplexity&#x27;ye bir soru sorduğunda gelen cevabın içinde sizin markanızın da geçmesini sağlamak. SEO sizi sonuç listesine sokar, GEO cevabın içine sokar.</p></div>
          </div>
        </div>
        <div className="sss-oge">
          <button type="button" className="sss-soru" aria-expanded="false" aria-controls="sss-c1">
            SEO hala önemli mi?
            <span className="sss-isaret" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m6 9 6 6 6-6" /></svg></span>
          </button>
          <div className="sss-cevap" id="sss-c1" role="region">
            <div><p>Evet, ve bunu size GEO satan biri söylüyor. İnsanların çoğu hala Google&#x27;da arıyor; üstelik yapay zeka da cevaplarını büyük ölçüde arama sonuçlarından besliyor. SEO&#x27;nuz zayıfsa GEO&#x27;nuz da zayıf olur. İkisi rakip değil, üst üste biniyor.</p></div>
          </div>
        </div>
        <div className="sss-oge">
          <button type="button" className="sss-soru" aria-expanded="false" aria-controls="sss-c2">
            GEO neden önemli?
            <span className="sss-isaret" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m6 9 6 6 6-6" /></svg></span>
          </button>
          <div className="sss-cevap" id="sss-c2" role="region">
            <div><p>Çünkü yapay zeka size ikinci sayfa vermiyor. Google&#x27;da onuncu sıradaysanız birileri yine de aşağı inip sizi bulabilir; bir AI cevabında geçmiyorsanız kullanıcı sizi hiç görmüyor ve görmediğini de bilmiyor. Üstelik her motor farklı cevap veriyor: birinde anılıyor olmanız hepsinde anıldığınız anlamına gelmiyor.</p></div>
          </div>
        </div>
        <div className="sss-oge">
          <button type="button" className="sss-soru" aria-expanded="false" aria-controls="sss-c3">
            GEO ile SEO arasındaki fark nedir?
            <span className="sss-isaret" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m6 9 6 6 6-6" /></svg></span>
          </button>
          <div className="sss-cevap" id="sss-c3" role="region">
            <div><p>Ölçüleri farklı. SEO bir listede yukarı çıkmaya çalışır, başarısı sıralamayla ölçülür. GEO ise cevabın içinde kaynak gösterilmeye çalışır, başarısı kaç motorda ve hangi sorularda anıldığınızla ölçülür. Yöntemleri de kısmen ayrışıyor: SEO&#x27;da içerik ve bağlantı ağırlıklıdır, GEO&#x27;da makinenin okuyabileceği yapısal işaretler (schema, llms.txt gibi) belirleyici olur.</p></div>
          </div>
        </div>
        <div className="sss-oge">
          <button type="button" className="sss-soru" aria-expanded="false" aria-controls="sss-c4">
            AI SEO ile GEO aynı şey mi?
            <span className="sss-isaret" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m6 9 6 6 6-6" /></svg></span>
          </button>
          <div className="sss-cevap" id="sss-c4" role="region">
            <div><p>Pratikte aynı işi anlatıyorlar, ikisi de yapay zeka görünürlüğünüzü artırmayı hedefliyor. GEO sektörün akademik tarafından çıkan ad (Generative Engine Optimization), AI SEO ise SEO tarafından gelenlerin aynı işe verdiği ad. Biz ikisini de kullanıyoruz çünkü müşterilerimizin yarısı birini, yarısı diğerini arıyor.</p></div>
          </div>
        </div>
        <div className="sss-oge">
          <button type="button" className="sss-soru" aria-expanded="false" aria-controls="sss-c5">
            Hangi yapay zeka motorlarında ölçüm yapıyorsunuz?
            <span className="sss-isaret" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m6 9 6 6 6-6" /></svg></span>
          </button>
          <div className="sss-cevap" id="sss-c5" role="region">
            <div><p>Sekiz motor: ChatGPT, Gemini, Perplexity, Claude, Grok, Copilot, Google AI Overviews ve Google AI Mode. Her motor aynı soruya farklı cevap verdiği için ölçüm motor motor tutuluyor; birleşik bir ortalamanın arkasına saklanmıyor. Paketinize göre açık olan motor kümesi değişir, panelde hangilerinin tarandığı yazar.</p></div>
          </div>
        </div>
        <div className="sss-oge">
          <button type="button" className="sss-soru" aria-expanded="false" aria-controls="sss-c6">
            Hangi sorular soruluyor?
            <span className="sss-isaret" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m6 9 6 6 6-6" /></svg></span>
          </button>
          <div className="sss-cevap" id="sss-c6" role="region">
            <div><p>İlk soruları yazılım hazırlar: iş türünüz, anahtar kelimeleriniz ve şehrinize göre, müşterinin öneri ararken soracağı en fazla 5 Türkçe soru; hiçbirinde işletmenizin adı geçmez. Listeyi panelden değiştirip en fazla 8 soruya çıkarabilirsiniz. Siz değiştirmedikçe her taramada aynı sorular sorulur.</p></div>
          </div>
        </div>
        <div className="sss-oge">
          <button type="button" className="sss-soru" aria-expanded="false" aria-controls="sss-c7">
            Her soru kaç kez soruluyor?
            <span className="sss-isaret" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m6 9 6 6 6-6" /></svg></span>
          </button>
          <div className="sss-cevap" id="sss-c7" role="region">
            <div><p>Her soru, paketinizdeki her yapay zekaya üç kez sorulur; aynı soruya her seferinde aynı cevap gelmiyor. Rakiplerinizi aynı sorularla, her soruyu bir kez sorarak ölçeriz.</p></div>
          </div>
        </div>
        <div className="sss-oge">
          <button type="button" className="sss-soru" aria-expanded="false" aria-controls="sss-c8">
            Görünürlük skoru nasıl hesaplanıyor?
            <span className="sss-isaret" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m6 9 6 6 6-6" /></svg></span>
          </button>
          <div className="sss-cevap" id="sss-c8" role="region">
            <div><p>Cevapta işletmenizin adı geçiyorsa ya da cevabın gösterdiği kaynaklarda siteniz varsa, o cevapta göründünüz sayılır. Görünürlük skoru, göründüğünüz cevapların bütün cevaplara oranıdır; rakip farkı, skorunuz ile rakiplerinizin ortalama skoru arasındaki farktır. Bir yapay zeka o taramada cevap veremezse (örneğin sağlayıcı kotası dolduysa) ölçüm yine gösterilir, ama panelde &quot;eksik&quot; etiketiyle ve hangi motorun cevap veremediği yazılarak. Karşılaştırma ve trend grafiği ise yalnız bütün motorların cevap verdiği taramalardan hesaplanır: eksik bir ölçümü seriye katmak sahte bir düşüş üretirdi.</p></div>
          </div>
        </div>
        <div className="sss-oge">
          <button type="button" className="sss-soru" aria-expanded="false" aria-controls="sss-c9">
            1 ölçüm ne demek?
            <span className="sss-isaret" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m6 9 6 6 6-6" /></svg></span>
          </button>
          <div className="sss-cevap" id="sss-c9" role="region">
            <div><p>Fiyat kartlarındaki 1 ölçüm, sorularınızın paketinizdeki bütün yapay zekalarda bir kez baştan sona taranmasıdır. Sitenizi eklediğinizdeki ilk tarama ve soruları yeniden ürettirmek de bu haktan sayılır; ücretli paketlerdeki haftalık ya da günlük otomatik taramalar sayılmaz.</p></div>
          </div>
        </div>
        <div className="sss-oge">
          <button type="button" className="sss-soru" aria-expanded="false" aria-controls="sss-c10">
            Rakiplerimle karşılaştırma yapabiliyor muyum?
            <span className="sss-isaret" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m6 9 6 6 6-6" /></svg></span>
          </button>
          <div className="sss-cevap" id="sss-c10" role="region">
            <div><p>Evet. Aynı sorgular rakipleriniz için de ölçülüyor, böylece hangi sorularda onların öne çıktığını ve aradaki görünürlük farkını görüyorsunuz. Bu, yapay zeka görünürlüğünde en hızlı yol gösteren veri: kendi skorunuz tek başına iyi mi kötü mü belli olmuyor, rakibin skoruyla yan yana gelince belli oluyor.</p></div>
          </div>
        </div>
        <div className="sss-oge">
          <button type="button" className="sss-soru" aria-expanded="false" aria-controls="sss-c11">
            Sitemde değişiklik yapmam gerekiyor mu?
            <span className="sss-isaret" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m6 9 6 6 6-6" /></svg></span>
          </button>
          <div className="sss-cevap" id="sss-c11" role="region">
            <div><p>Ölçüm için hayır, sitenize hiç dokunmadan yapay zeka görünürlüğünüzü ölçebiliriz. Görünürlüğü artırmak için ise evet: eksik yapısal sinyalleri (schema, llms.txt gibi) sitenize eklemek gerekiyor. Bunu WordPress eklentisiyle ya da tek satırlık bir bağlantı koduyla biz yapıyoruz; siteyi baştan kurmanız gerekmiyor.</p></div>
          </div>
        </div>
        <div className="sss-oge">
          <button type="button" className="sss-soru" aria-expanded="false" aria-controls="sss-c12">
            Sonuçları ne kadar sürede görürüm?
            <span className="sss-isaret" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m6 9 6 6 6-6" /></svg></span>
          </button>
          <div className="sss-cevap" id="sss-c12" role="region">
            <div><p>Ölçümü hemen görürsünüz: sitenizi ekledikten sonraki ilk tarama mevcut durumunuzu çıkarır. Görünürlüğün artması ise motorların sitenizi yeniden okumasına bağlı ve bu süre motordan motora değişiyor. Kimseye &quot;şu kadar günde şu kadar artar&quot; demiyoruz; onun yerine yaptığımız değişikliğin öncesini ve sonrasını ölçüp önünüze koyuyoruz.</p></div>
          </div>
        </div>
        <div className="sss-oge">
          <button type="button" className="sss-soru" aria-expanded="false" aria-controls="sss-c13">
            Ölçümü bir kez yaptırmak yeterli mi?
            <span className="sss-isaret" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m6 9 6 6 6-6" /></svg></span>
          </button>
          <div className="sss-cevap" id="sss-c13" role="region">
            <div><p>Yeterli değil, çünkü ölçtüğünüz şey sabit durmuyor. Motorlar modellerini güncelliyor, rakipleriniz kendi içeriklerini değiştiriyor ve aynı soruya birkaç hafta sonra farklı cevap gelebiliyor. Tek seferlik ölçüm size o günün fotoğrafını verir; ücretli paketlerdeki otomatik taramalar değişimi takip eder.</p></div>
          </div>
        </div>
      </div>
    </section>

    {/* ILETISIM: canli landingdeki bolum (Contact.tsx), birebir */}

  </div>

  {/* ILETISIM: canli landingdeki bolum (Contact.tsx), birebir
       ⚠️ `.ic`in DISINDA: kendi yuzeyi sag ve sol kenara kadar gitsin
          istiyoruz (footer ile ayni kalip). Izgara ic sarmalda. */}
  <section className="iletisim" id="iletisim">
    <div className="iletisim-ic">
      <div className="iletisim-sol">
        <h2>İletişim</h2>
        <ul className="iletisim-kanallar">
          <li>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><rect x="2.5" y="5" width="19" height="14" rx="2" /><path d="m3 7 9 6 9-6" /></svg>
            <a href="mailto:info@okamihub.com">info@okamihub.com</a>
          </li>
          <li>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="M6.5 3h3l1.5 4-2 1.5a12 12 0 0 0 6.5 6.5L17 13l4 1.5v3a2 2 0 0 1-2.2 2A16.5 16.5 0 0 1 4 7.2 2 2 0 0 1 6 5z" /></svg>
            <a href="tel:+905313182005">+90 531 318 20 05</a>
          </li>
          <li>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="M12 21s7-5.6 7-11a7 7 0 1 0-14 0c0 5.4 7 11 7 11z" /><circle cx="12" cy="10" r="2.6" /></svg>
            <span>Rize/Merkez, Türkiye</span>
          </li>
        </ul>
      </div>

      <div className="iletisim-sag">
        {/* ⚠️ `novalidate`: tarayicinin kendi balonu yerine alanin altinda
             ciplak kirmizi satir (kaynakta 08-08 kullanici istegi). */}
        <form className="iletisim-form" noValidate>
          <div className="satirlar">
            <div className="iletisim-alan genis">
              <label htmlFor="cf-name">Ad soyad</label>
              <input id="cf-name" name="name" required autoComplete="name" placeholder="Adınız" />
              <p className="iletisim-hata" id="name-hata" role="alert"></p>
            </div>

            <div className="iletisim-alan">
              <label htmlFor="cf-kanal">Size nasıl dönelim?</label>
              <select id="cf-kanal">
                <option value="telefon">Telefon</option>
                <option value="eposta">E-posta</option>
              </select>
            </div>

            {/* ⚠️ E-postada `required` YOK (kaynakta 2026-08-28): kural
                 "ikisinden en az biri" ve secim yukaridaki kanalla yapiliyor. */}
            <div className="iletisim-alan" data-kanal="eposta" hidden>
              <label htmlFor="cf-email">E-posta</label>
              <input id="cf-email" name="email" type="email" autoComplete="email" placeholder="E-posta adresiniz" />
              <p className="iletisim-hata" id="email-hata" role="alert"></p>
            </div>

            <div className="iletisim-alan" data-kanal="telefon">
              <label htmlFor="cf-phone">Telefon <em>· WhatsApp&rsquo;tan da yazabiliriz</em></label>
              <input id="cf-phone" name="phone" type="tel" inputMode="tel" autoComplete="tel" placeholder="+90 5xx xxx xx xx" />
              <p className="iletisim-hata" id="phone-hata" role="alert"></p>
            </div>
          </div>

          <div className="iletisim-alan iletisim-mesaj">
            <label htmlFor="cf-msg">Mesaj</label>
            <textarea id="cf-msg" name="message" required rows={4} placeholder="Ne hakkında konuşmak istersiniz?"></textarea>
            <p className="iletisim-hata" id="message-hata" role="alert"></p>
          </div>

          {/* ⚠️ Tuzak alani: ekran DISINDA, gizli degil. */}
          <input className="iletisim-tuzak" type="text" name="website2" tabIndex={-1} autoComplete="off" aria-hidden="true" />

          <div className="iletisim-onay">
            <div className="satir">
              <input id="cf-consent" name="consent" type="checkbox" required />
              {/* ⚠️ KVKK ONAY METNI KAYNAKTAN BIREBIR: kisaltma, cunku
                   isleme amacini bu cumle bildiriyor. */}
              <label htmlFor="cf-consent"><a href="/kvkk">KVKK aydınlatma metnini</a> okudum; mesajımdaki bilgilerin bana dönüş yapılması amacıyla işlenmesini kabul ediyorum.</label>
            </div>
            <p className="iletisim-hata" id="consent-hata" role="alert"></p>
          </div>

          <button type="submit" className="iletisim-gonder"><span className="iletisim-gonder-etiket">Gönder</span>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12h14" /><path d="m12 5 7 7-7 7" /></svg>
          </button>
          <p className="iletisim-durum" role="status"></p>
        </form>
      </div>
    </div>
  </section>

  {/* ⚠️ BOSLUK, SUS DEGIL: `.iletisim` yapiskan ve son cocuk olsaydi
       kabin icinde kaydirilacak yol kalmazdi, yani hic yapismazdi. Bu
       kutu o yolu aciyor; footer ayni kadar NEGATIF marjla geri
       kapatiyor, yani sayfa boyu degismiyor. Ucu birden (bosluk boyu,
       bolum boyu, footer marji) ayni degere bagli: `--bindirme`. */}


  {/* KUNYE: canli landing'deki tasarim (Footer.tsx)
       ⚠️ `.ic`in DISINDA: koyu panel sag ve sol kenara kadar gitsin
          istiyoruz, 1366'lik kaba sigmasin. */}
  {/* ⚠️⚠️ FOOTER REFERANS DUZENINE GECTI (kullanici karari): ust tarafta
       cagri bandi + hap dugmeler, altinda isik yayi, sonra dev 3B marka
       yazisi, en altta tek satir gezinme ve kunye.
       ⚠️ YASAL SATIRLAR AYNEN DURUYOR: Kadirhan Aydin + VKN (KVKK md.10),
          Okami Agency bagi (bilerek `nofollow` DEGIL), sehir duzeyinde
          adres. Duzen degisti, kunye degismedi. */}
  <MaketKunye />

  </div>
  </div>
</div>

    </>
  );
}
