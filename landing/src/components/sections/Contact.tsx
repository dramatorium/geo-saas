"use client";

import { useState, type FormEvent } from "react";
import { motion } from "motion/react";
import { SectionHead, Reveal, RevealItem } from "@/components/ui/Reveal";
import { Mail, Phone, Pin, ArrowRight } from "@/components/ui/Icons";
import { ease, usePress } from "@/lib/motion";

/* Denetim düzeltmeleri:
   · Sol kolon 279px, form 627px → 348px boş kolon. Sol kolon artık kanalların altında
     "ne olur" listesiyle doluyor (uydurma vaat değil; sayfada zaten söylenenler).
   · KVKK onay kutusu 16×16 ve <label for> BAĞI YOKTU — metne tıklayınca işaretlenmiyor,
     ekran okuyucu etiketi okumuyordu. 24×24 ve gerçek label.
   · <select> yerel görünümdeydi (kare köşe + OS oku); diğer alanlarla aynı kabuğa alındı.
   ⚠️ Form gerçekten POST /api/contact'a gidiyor (controllers/contactController.js).

   ⚠️ "ŞİRKET" VE "SITE" ALANLARI KALDIRILDI (kullanıcı isteği). Backend'de
      ikisi de ZORUNLU DEĞİL — `company` ve `website` yalnız e-posta gövdesine
      satır olarak giriyor ve gelmezlerse `|| '—'` ile boş basılıyor; konu
      satırındaki şirket eki de koşullu. Yani kaldırmak hiçbir doğrulamayı
      kırmıyor, gelen kutusunda o iki satır artık "—" görünecek.
      ⚠️ HONEYPOT `website2` DURUYOR ve kalmalı — gerçek `website` alanıyla
         ilgisi yok, gizli tuzak alanı. Adı "website2" diye kalması sorun
         değil ama bir gün yeniden adlandırırsan controller'daki
         `data.website2` okumasını da güncelle.
      ⚠️ İŞLETME NOTU: site alanı operasyonel olarak işe yarıyordu —
         görüşmeden ÖNCE müşterinin sitesini tarayabiliyordunuz. Artık o bilgi
         yalnız serbest mesajdan gelirse gelecek. Geri istenirse bu bloğu
         git geçmişinden almak yeterli.

   ⚠️ "İLK GÖRÜŞMEDE" LİSTESİ DE KALDIRILDI (kullanıcı isteği). Üç madde şuydu:
      "Hangi sorgularda anılmak istediğinizi konuşuruz" · "Bugün nerede
      olduğunuza birlikte bakarız" · "Uygun değilsek bunu ilk görüşmede
      söyleriz".
      ⚠️ BUNUNLA BİRLİKTE BİR ŞEY TAMAMEN GİTTİ: "uygun değilsek söyleriz"
         sözü. Aynı söz `lede`de de vardı ve o kaldırılırken "listede zaten
         duruyor" diye geçilmişti; şimdi liste de gidince sayfada hiçbir
         karşılığı kalmadı. Beklenti yönetimi yapan tek cümleydi. Geri
         istenirse iki blok da git geçmişinde.

   ⚠️⚠️ "NE KONUŞMAK İSTİYORSUNUZ?" SEÇİMİ KALDIRILDI — kullanıcı isteği.
      Kaldırırken çıkan gerçek: O ALAN ZATEN ÇALIŞMIYORDU. Backend
      `TOPICS` Map'i ANAHTAR bekliyor ('durum-tespiti' · 'surekli' · 'ajans' ·
      'diger') ama `<option>`larda `value` YOKTU, yani form etiketin tamamını
      ("Ajans / white-label") gönderiyordu. `TOPICS.get(etiket)` → undefined →
      `|| TOPICS.get('diger')`. Sonuç: kullanıcı ne seçerse seçsin gelen
      e-postada "Konu: Diğer" yazıyordu.
      Yani bu alanın kaldırılması hiçbir veri kaybettirmiyor; bugünkü
      davranışın aynısı sürüyor (backend `topic` yokken de 'diger'e düşüyor,
      alan ZORUNLU DEĞİL — doğrulama yalnız ad, e-posta, mesaj ve KVKK
      onayını arıyor).
      ⚠️ Geri getirilecekse `<option value="ajans">Ajans / white-label</option>`
         biçiminde ANAHTARLI yaz, yoksa aynı sessiz hataya düşer.
      ⚠️ O seçimin işini artık MESAJ alanının yer tutucusu görüyor:
         "Ne hakkında konuşmak istersiniz?". Yani konu bilgisi hâlâ isteniyor,
         yalnız sabit küme yerine serbest metin olarak geliyor. */

/* ⚠️ ÇİZGİ-ALTI ALANLAR — kutu YOK, yalnız alt kural. Sayfanın geri kalanı
   (fiyat karşılaştırma tablosu, SSS) satır ritmine oturmuş durumda; form
   kutu-içinde-kutuyken tek başına başka bir sistemden gelmiş gibi duruyordu.
   ⚠️ KUTU GİDİNCE ODAK GÖSTERGESİ KRİTİK OLUYOR. Kenarlık yokken klavye
      kullanıcısının nerede olduğunu gösteren tek şey bu; `focus-visible`
      halkasını SİLME. Alt kural da odakta accent'e dönüp kalınlaşıyor —
      fare kullanıcısı için de görünür.
   ⚠️ `bg-transparent` şart: `bg-panel` kalırsa alanın arkası yine kutu gibi
      okunuyor ve alt çizginin anlamı kalmıyor.
   ⚠️⚠️ ALT KURALIN TONU ÖLÇÜMLE SEÇİLDİ, TOKEN'DAN DEĞİL. Kutu gidince bu
      çizgi alanın TEK sınırı oluyor ve WCAG 1.4.11 arayüz sınırları için
      3:1 istiyor. Önce `border-line-3` (#3f3f47) yazılmıştı ve ÖLÇÜLDÜ:
      bölüm zeminine (#141416) karşı yalnız 1,76:1 — kaldı. Denenenler:
        #3f3f47 (line-3) 1,76 ✗ · #5a5a63 2,70 ✗
        #70707a          3,76 ✓ · #9d988f (t3) 6,41 ✓ ama saç çizgisi için
                                   fazla güçlü, form tablo gibi okunuyor
      #70707a seçildi: eşiği payla geçiyor, sessiz kalıyor. Tonu koyultursan
      yeniden ölç.
   ⚠️⚠️ `focus:outline-none` KALDIRILDI (2026-09-13), GERİ EKLEME. globals.css'teki
      genel odak kuralı o gün `@layer base`e alındı. Tailwind v4'te
      `outline-none` `--tw-outline-style` değişkenini de `none` yapıyor; aynı
      öğedeki `focus-visible:outline-2` artık çizgi çizemeyecekti ve alanlar
      klavye odağında halkasız kalacaktı. Metin alanında fareyle odakta da
      `:focus-visible` eşleşiyor, yani o sınıf hiçbir durumu halkasız
      bırakmıyordu; kaldırmak yalnız halkayı korudu. Halka rengi aynı
      (terrakota), ofset artık alanın kendi sınıfından (4px); önce genel
      kuraldan 3px geliyordu. */
const field =
  "w-full min-h-11 rounded-none border-0 border-b border-[#70707a] bg-transparent px-0 py-2.5 text-body text-t1 " +
  "placeholder:text-t3 transition-colors duration-200 hover:border-t2 " +
  "focus:border-mavi focus:border-b-2 " +
  "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ac";

/* ——— ALAN HATASI ———
   ⚠️⚠️ KUTU DEĞİL, ÇIPLAK KIRMIZI SATIR (kullanıcı isteği 08-08). Tarayıcının
      kendi balonunu `noValidate` ile kapattık; buradaki karşılığı alanın hemen
      altında duran bir metin. Kutu, çerçeve ya da ikon EKLEME.
   ⚠️ `role="alert"`: mesaj gönderiye basıldıktan SONRA beliriyor, yani ekran
      okuyucunun canlı bölge olarak duyurması gerekiyor. `aria-live="polite"`
      yetmez, hata acil bir bildirim.
   ⚠️ `text-neg` (#ff6b6b) bölüm zemininde 6,19:1 ÖLÇÜLDÜ (piksel örneklemesi,
      08-08), AA üstü. Zemin gerçekte #1b1b1e çıktı — bir ara #141416 yazılıydı,
      o değer ölçülmemiş bir tahmindi. Rengi değiştirirsen yeniden ölç:
      kırmızının koyu zeminde AA'yı geçmesi kolay değil, panelin giriş
      ekranında `--neg` açık tema değerini miras alıp 2,76:1'e düşmüştü.
      Tonu koyultursan yeniden ölç; hata metni okunamazsa hiç yok gibidir. */
function Hata({ ad, metin }: { ad: string; metin?: string }) {
  if (!metin) return null;
  return (
    <p id={`${ad}-hata`} role="alert" className="text-neg text-sm font-medium">
      {metin}
    </p>
  );
}

export function Contact() {
  const press = usePress();
  const [state, setState] = useState<"idle" | "sending" | "done" | "error">("idle");
  const [msg, setMsg] = useState("");
  /* ⚠️⚠️ KENDİ DOĞRULAMAMIZ, TARAYICININ BALONU DEĞİL. Form `noValidate`
     taşıyor; öyle olmasaydı Chrome kendi "Lütfen bu alanı doldurun." kutusunu
     basıyordu (kullanıcı 08-08'de o kutuyu gösterip "kutucuk içinde değil,
     kırmızı yazı olsun" dedi). `noValidate` kaldırılırsa balon geri gelir ve
     aşağıdaki mesajlarla ÇAKIŞIR, iki hata birden görünür.
     ⚠️ `required` nitelikleri DURUYOR ve durmalı: `noValidate` yalnız tarayıcı
        arayüzünü kapatıyor, semantiği değil. Ekran okuyucu alanın zorunlu
        olduğunu oradan öğreniyor. */
  const [hata, setHata] = useState<Record<string, string>>({});

  /* ——— İLETİŞİM KANALI SEÇİMİ (2026-09-20, PDF çalışması) ———
     Kullanıcı: "hem e-posta hem telefon gözükmesin, dropdown menü şeklinde
     müşteri ikisinden birini seçebilsin, default olarak telefon seçili olsun".

     ⚠️⚠️ SUNUCU SÖZLEŞMESİ DEĞİŞMEDİ VE DEĞİŞMEMELİ. `contactController`
        kuralı "ikisinden EN AZ BİRİ"; seçilmeyen alan DOM'a hiç basılmadığı
        için `FormData`ya da girmiyor ve sunucu tarafı olduğu gibi çalışıyor.
        Gizlemek için `hidden` input KULLANMA: boş bir `email` alanı
        gönderilirse geçici-e-posta guard'ı onu doğrulamaya kalkar.
     ⚠️ VARSAYILAN TELEFON: kullanıcının açık isteği. Dönüşüm açısından da
        tutarlı, çünkü yanındaki not WhatsApp'ı işaret ediyor. */
  const [kanal, setKanal] = useState<"telefon" | "eposta">("telefon");

  /* ⚠️ KULLANICI YAZMAYA BAŞLAYINCA O ALANIN HATASI SİLİNİYOR. Silinmezse
     kişi alanı düzeltirken kırmızı yazı ekranda kalıyor ve düzeltmenin işe
     yarayıp yaramadığı anlaşılmıyor. Yeniden doğrulama gönderide yapılıyor,
     her tuşta değil: yazarken sürekli hata göstermek rahatsız edici. */
  const temizle = (ad: string) =>
    setHata((h) => (h[ad] ? { ...h, [ad]: "" } : h));

  /* Alanın hata durumunu işaretleyen ortak nitelikler. `aria-invalid` ekran
     okuyucuya, `aria-describedby` mesajın kendisine bağlıyor. */
  const alanProps = (ad: string) => ({
    "aria-invalid": hata[ad] ? (true as const) : undefined,
    "aria-describedby": hata[ad] ? `${ad}-hata` : undefined,
    onInput: () => temizle(ad),
  });

  /* ⚠️ Hatalı alanın alt kuralı da kırmızıya dönüyor: mesaj tek başına hangi
     alandan bahsettiğini söylemiyor, özellikle e-posta ve telefon yan yanayken. */
  const alanCls = (ad: string) => (hata[ad] ? `${field} !border-neg` : field);

  /* ⚠️ Alan adları FormData anahtarlarıyla BİREBİR aynı; `id` ile değil `name`
     ile eşleşiyorlar çünkü doğrulama FormData üzerinden yürüyor. */
  function dogrula(d: Record<string, FormDataEntryValue>) {
    const h: Record<string, string> = {};
    const al = (k: string) => String(d[k] ?? "").trim();
    if (!al("name")) h.name = "Adınızı yazın.";
    const eposta = al("email");
    const telefon = al("phone");
    /* ⚠️⚠️ 2026-08-28: E-POSTA ARTIK ZORUNLU DEĞİL (kullanıcı, sayfa 12):
       "E-Posta zorunlu olmamalı. Ya telefon (whatsapp) yada email ile
       iletişime geçilebilmeli, isteğe bağlı."
       Kural İKİSİNDEN EN AZ BİRİ; ikisi de boşsa mesaja dönüş yapmanın yolu
       kalmıyor.
       ⚠️ BACKEND DE GÜNCELLENDİ (controllers/contactController.js). Yalnız
          burayı gevşetmek formu 400'e düşürürdü: controller `looksLikeEmail`
          ile zorunlu tutuyordu ve geçici-e-posta guard'ı boş adresi
          geçersiz sayıyordu. */
    /* ⚠️⚠️ HATA GÖRÜNEN ALANA YAZILIYOR (09-20). Kanal seçimi geldikten sonra
       hatayı koşulsuz `h.email`e yazmak sessiz bir kusur üretiyordu: telefon
       seçiliyken e-posta alanı DOM'da yok, yani ne kırmızı mesaj basılıyor ne
       de odak gidecek bir alan buluyor. Kullanıcı düğmeye basıyor ve hiçbir
       şey olmuyordu. */
    if (!eposta && !telefon) {
      h[kanal === "telefon" ? "phone" : "email"] =
        kanal === "telefon"
          ? "Telefon numaranızı yazın."
          : "E-posta adresinizi yazın.";
    }
    /* ⚠️ Kasten GEVŞEK desen: katı e-posta regex'leri geçerli adresleri
       (artı işareti, yeni uzantılar, unicode alan adları) eliyor. Asıl
       doğrulama backend'de; buradaki iş yalnız gözden kaçan yazım hatasını
       yakalamak.
       ⚠️ Yalnız DOLUYSA denetleniyor: boş e-posta artık geçerli bir durum. */
    else if (eposta && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(eposta)) h.email = "Geçerli bir e-posta adresi yazın.";
    if (!al("message")) h.message = "Mesajınızı yazın.";
    if (!d.consent) h.consent = "Devam etmek için aydınlatma metnini onaylayın.";
    return h;
  }

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const data = Object.fromEntries(new FormData(form));

    const h = dogrula(data);
    setHata(h);
    if (Object.keys(h).length) {
      /* ⚠️ İLK HATALI ALANA ODAK: hata mesajı ekranın dışında kalabilir,
         kullanıcı düğmeye basıp hiçbir şey olmadığını sanır. Odak hem
         kaydırıyor hem ekran okuyucuya alanı ve mesajını okutuyor. */
      const ilk = form.querySelector<HTMLElement>(`[name="${Object.keys(h)[0]}"]`);
      ilk?.focus();
      return;
    }
    setState("sending");
    /* ——— META TEKİLLEŞTİRME KİMLİĞİ ———
       ⚠️⚠️ AYNI DİZGE İKİ YERE GİDİYOR ve gitmek ZORUNDA: aşağıdaki gövdeye
          (`olayKimligi`) ve `fbq('track','Lead',…,{eventID})` çağrısına.
          Sunucu da aynı olayı Meta'ya iletiyor (`contactController`); iki
          kanal aynı kimliği taşımazsa Meta bunları AYRI dönüşüm sayar ve
          tek lead iki kez raporlanır. Bu doğrudan teklif optimizasyonuna
          girer, yani sessiz bir ölçüm hatası değil.
       ⚠️ `okamiCerez` YOKSA (script engellenmiş, henüz yüklenmemiş) kimlik
          boş kalıyor ve gövdeye `undefined` gitmiyor. Sunucu kanalı yine
          çalışıyor, yalnız tekilleştirecek ikinci olay olmadığı için gerek
          de kalmıyor. Ölçüm hiçbir koşulda formu bloklamıyor. */
    const okc = typeof window !== "undefined" ? window.okamiCerez : undefined;
    const olayKimligi = okc?.olayKimligi?.();

    try {
      const res = await fetch("/api/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(olayKimligi ? { ...data, olayKimligi } : data),
      });
      if (!res.ok) throw new Error();
      setState("done");
      setMsg("Aldık. En kısa sürede dönüş yapacağız.");
      /* ⚠️ PİKSEL YALNIZ BAŞARIDAN SONRA. `fetch`ten önce atılsaydı 400 alan
         (eksik alan, geçici e-posta) her denemede bir Lead yazardı.
         ⚠️ Rıza kapısı `metaOlay` İÇİNDE; burada ikinci bir kontrol yapma. */
      okc?.metaOlay?.("ilgi", { olayKimligi });
    } catch {
      setState("error");
      setMsg("Gönderilemedi. Doğrudan info@okamihub.com adresine yazabilirsiniz.");
    }
  }

  return (
    /* ⚠️ YÜZEY `deep` DEĞİL `bg`: fiyat `panel`, SSS `deep`, bu bölüm `bg`
       diye kademe geziliyor (gerekçe Pricing.tsx'te). 2026-09-13'ten beri
       SSS ile bu bölümün arasında kapanış kartı var (`anlat/Cagri.tsx`,
       zeminsiz, yani gövde rengi); kart ile İletişim aynı renk, aralarında
       kenar yok. Bu not o güne kadar "altındaki SSS bölümü" diyordu.
       ⚠️ `lg:sticky`: footer bunun üzerine biniyor (globals.css
       `--footer-bindirme`). Zemin OPAK KALMALI: yapışık dururken saydam olsa
       altından kayan içerik içinden okunur (yapışkan yüzey kuralı).
       ⚠️ `z-0` gerekli: footer `z-10`. İkisi de auto olsaydı DOM sırası
          kazanır, footer yine üste gelirdi ama iletişimdeki `sticky`
          kendi yığın bağlamını kurduğu için sıralama kırılgan olurdu. */
    <section className="band bg-bg lg:sticky lg:top-0 lg:z-0" id="iletisim">
      <div className="wrap grid12 items-start">
        <div className="col-span-full lg:sticky lg:top-24 lg:col-span-5 lg:self-start">
          <Reveal>
            {/* ⚠️ "Konuşalım" İDİ, kullanıcı "iletişim yap" dedi. Nav'daki ve
                footer'daki bağlantı da "İletişim" — üçü artık aynı adı
                kullanıyor, ziyaretçi nereye geldiğini biliyor.
                ⚠️ `lede` KALDIRILDI (kullanıcı isteği). Metin şuydu: "Sitenizi
                   tarayıp ne çıktığını birlikte okuyalım. Uygun olmadığımızı
                   düşünürsek bunu ilk görüşmede söyleriz — kimsenin vakti
                   boşa gitmesin." Söylediği şey kaybolmadı: altındaki "İlk
                   görüşmede" listesinin son maddesi zaten "Uygun değilsek
                   bunu ilk görüşmede söyleriz" diyor.
                ⚠️ JSX etiketinin İÇİNDE süslü-parantezli yorum YAZMA — bir kez
                   denendi ve derleme kırıldı (TS1005). Öznitelikler arasında
                   yalnız düz blok yorumu geçerli; en temizi yorumu elementin
                   ÜSTÜNE almak.
                ⚠️ Yorum metnine blok-yorum KAPATMA dizisi de yazma: bu satırlar
                   ilk yazıldığında içeride geçiyordu ve yorumu erken kapatıp
                   ikinci bir derleme hatası doğurdu (TS1381). */}
            <SectionHead title="İletişim" />
            <RevealItem>
              <ul className="mt-8 flex flex-col gap-4">
                <li className="flex items-center gap-3">
                  <Mail className="size-[18px] shrink-0 text-t3" />
                  <a
                    href="mailto:info@okamihub.com"
                    className="min-h-11 py-2.5 font-medium underline decoration-line-3 underline-offset-4"
                  >
                    info@okamihub.com
                  </a>
                </li>
                <li className="flex items-center gap-3">
                  <Phone className="size-[18px] shrink-0 text-t3" />
                  <a
                    href="tel:+905313182005"
                    className="min-h-11 py-2.5 font-medium underline decoration-line-3 underline-offset-4"
                  >
                    +90 531 318 20 05
                  </a>
                </li>
                <li className="flex items-center gap-3">
                  <Pin className="size-[18px] shrink-0 text-t3" />
                  {/* ⚠️⚠️ 2026-08-28 (kullanıcı, sayfa 12): "Boşluk eşit değil."
                      SEBEP: üstteki iki satır `<a>` ve o bağlantılar dokunma
                      hedefi için `min-h-11 py-2.5` taşıyor (44px). Bu satır
                      düz bir `<span>`di, yani ~24px. `gap-4` üçüne de eşit
                      uygulanıyordu ama SATIR YÜKSEKLİKLERİ farklı olduğu için
                      ikinci ve üçüncü arasındaki boşluk gözle daha dar
                      görünüyordu.
                      ⚠️ Çözüm gap'i oynatmak DEĞİL — o zaman ilk boşluk
                         bozulurdu. Satır yüksekliği eşitlendi.
                      ⚠️ `min-h-11` burada dokunma hedefi için değil (bu bir
                         bağlantı değil), yalnız HİZA için. */}
                  <span className="flex min-h-11 items-center py-2.5 font-medium">
                    Rize/Merkez, Türkiye
                  </span>
                </li>
              </ul>
            </RevealItem>
          </Reveal>
        </div>

        <div className="col-span-full lg:col-span-7">
          <motion.form
            onSubmit={onSubmit}
            noValidate
            initial={{ opacity: 0, y: 16 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.15 }}
            transition={ease}
            /* ⚠️ KART KABUĞU KALDIRILDI (border + bg-panel + radius). Çizgi-altı
               alanlarla birlikte kutu-içinde-kutu iki kat oluyordu; form artık
               doğrudan sayfa zeminine gömülü. */
            className=""
          >
            {/* ⚠️ Ad tam genişlik, e-posta ve telefon YAN YANA: ikisi de "sana
                nasıl dönelim" alanı, aynı satırda durunca öyle okunuyorlar.
                Telefonu tek başına alt satıra koymak sağda boş bir hücre
                bırakıyordu. */}
            <div className="grid gap-x-8 gap-y-7 sm:grid-cols-2">
              <div className="flex flex-col gap-2 sm:col-span-2">
                <label htmlFor="cf-name" className="text-sm font-medium text-t2">
                  Ad soyad
                </label>
                <input
                  id="cf-name"
                  name="name"
                  required
                  autoComplete="name"
                  placeholder="Adınız"
                  className={alanCls("name")}
                  {...alanProps("name")}
                />
                <Hata ad="name" metin={hata.name} />
              </div>
              {/* ——— KANAL SEÇİCİ ———
                  ⚠️ Gerçek `<select>`: PDF "dropdown menü" diyor ve yerel
                     seçim kontrolü mobilde işletim sisteminin kendi tekerini
                     açıyor. Özel bir menü yazmak burada hiçbir şey kazandırmaz
                     ve klavye/ekran okuyucu davranışını yeniden yazmak
                     zorunda bırakır.
                  ⚠️ Kanal değişince ilgili alanın hatası da siliniyor; yoksa
                     e-postada kalan kırmızı mesaj telefon alanının altında
                     asılı kalıyordu. */}
              <div className="flex flex-col gap-2">
                <label htmlFor="cf-kanal" className="text-sm font-medium text-t2">
                  Size nasıl dönelim?
                </label>
                <select
                  id="cf-kanal"
                  value={kanal}
                  onChange={(e) => {
                    setKanal(e.target.value as "telefon" | "eposta");
                    setHata((o) => {
                      const y = { ...o };
                      delete y.email;
                      delete y.phone;
                      return y;
                    });
                  }}
                  className={`${field} cursor-pointer`}
                >
                  <option value="telefon">Telefon</option>
                  <option value="eposta">E-posta</option>
                </select>
              </div>

              {kanal === "eposta" ? (
                <div className="flex flex-col gap-2">
                  {/* ⚠️ 2026-08-28: `required` KALKTI; kural "ikisinden en az
                      biri" ve seçim yukarıdaki kanalla yapılıyor. */}
                  <label htmlFor="cf-email" className="text-sm font-medium text-t2">
                    E-posta
                  </label>
                  <input
                    id="cf-email"
                    name="email"
                    type="email"
                    autoComplete="email"
                    placeholder="E-posta adresiniz"
                    className={alanCls("email")}
                    {...alanProps("email")}
                  />
                  <Hata ad="email" metin={hata.email} />
                </div>
              ) : null}
              {/* ⚠️ TELEFON İSTEĞE BAĞLI. Zorunlu yapmak dönüşümü düşürür;
                  zorunlu istenirse `required` eklemek yeterli ama backend
                  doğrulaması da güncellenmeli (şu an yalnız ad, e-posta,
                  mesaj ve KVKK onayı zorunlu).
                  ⚠️ BACKEND'E DE EKLENDİ (controllers/contactController.js):
                     LIMITS.phone, parse'ta okunuyor ve e-posta gövdesinde
                     "Telefon" satırı olarak basılıyor. Sadece forma eklemek
                     YETMEZ — controller tanımadığı alanı sessizce düşürür,
                     `topic` alanında tam olarak bu olmuştu. */}
              {kanal === "telefon" ? (
                <div className="flex flex-col gap-2">
                  <label htmlFor="cf-phone" className="text-sm font-medium text-t2">
                    Telefon{" "}
                    <span className="font-normal text-t3">· WhatsApp&rsquo;tan da yazabiliriz</span>
                  </label>
                  <input
                    id="cf-phone"
                    name="phone"
                    type="tel"
                    inputMode="tel"
                    autoComplete="tel"
                    placeholder="+90 5xx xxx xx xx"
                    className={alanCls("phone")}
                    {...alanProps("phone")}
                  />
                  {/* ⚠️ 09-20: telefonun da hata satırı VAR. Eskiden yoktu
                      çünkü "en az biri" hatası her zaman e-postaya yazılıyordu;
                      kanal seçimi gelince telefon da hata alabilir hâle geldi. */}
                  <Hata ad="phone" metin={hata.phone} />
                </div>
              ) : null}
            </div>

            <div className="mt-7 flex flex-col gap-2">
              <label htmlFor="cf-msg" className="text-sm font-medium text-t2">
                Mesaj
              </label>
              <textarea
                id="cf-msg"
                name="message"
                required
                rows={4}
                placeholder="Ne hakkında konuşmak istersiniz?"
                className={`${alanCls("message")} resize-y`}
                {...alanProps("message")}
              />
              <Hata ad="message" metin={hata.message} />
            </div>

            {/* bal kabı — Express tarafındaki mevcut alanla aynı ad */}
            <input
              type="text"
              name="website2"
              tabIndex={-1}
              autoComplete="off"
              aria-hidden
              className="absolute -left-[9999px] size-0"
            />

            {/* ⚠️ Onay kutusunun hatası satırın ALTINDA, yanında değil: uzun
                etiket metniyle aynı hizaya konunca ikisi tek paragraf gibi
                okunuyor. Bu yüzden sarmalayıcı `flex-col`. */}
            <div className="mt-6 flex flex-col gap-2">
              <div className="flex items-start gap-3">
              <input
                id="cf-consent"
                name="consent"
                type="checkbox"
                required
                onChange={() => temizle("consent")}
                aria-invalid={hata.consent ? true : undefined}
                aria-describedby={hata.consent ? "consent-hata" : undefined}
                /* ⚠️ HATA HALKASI KLAVYE ODAĞINDA TERRAKOTAYA DÖNÜYOR (2026-09-13).
                   Genel `:focus-visible` kuralı o gün `@layer base`e alındı ve
                   artık yardımcı sınıflar ona üstün geliyor. Bu satır olmasa
                   hata hâlindeki kırmızı halka odakta HİÇ değişmezdi, yani
                   kutunun odağı görünmezdi. Katman değişikliğinden önce genel
                   kural kırmızıyı eziyor ve odakta terrakota halka çiziyordu;
                   `focus-visible:outline-ac` o davranışı geri veriyor. Hatasız
                   kutu genel kuraldan aynı rengi alıyor. */
                className={`mt-0.5 size-6 shrink-0 cursor-pointer accent-[var(--color-mavi)] ${
                  hata.consent ? "outline outline-2 outline-offset-2 outline-neg focus-visible:outline-ac" : ""
                }`}
              />
              <label htmlFor="cf-consent" className="cursor-pointer text-sm leading-relaxed text-t2">
                {/* ⚠️ `.html` UZANTISI KALKTI — aydınlatma metni Next'e taşındı
                    (`/kvkk`). Eski adres kalıcı yönlendirmeyle bağlı ama SİTE
                    İÇİNDEN yeni adres verilmeli: rıza kutusundaki bağlantı
                    yönlendirme sıçramasıyla açılmamalı, kullanıcı onay
                    verirken metne en kısa yoldan ulaşmalı. */}
                <a href="/kvkk" className="font-medium text-t1 underline underline-offset-2">
                  KVKK aydınlatma metnini
                </a>{" "}
                okudum; mesajımdaki bilgilerin bana dönüş yapılması amacıyla işlenmesini kabul
                ediyorum.
              </label>
              </div>
              <Hata ad="consent" metin={hata.consent} />
            </div>

            {/* ⚠️ MAVİ HAP (2026-09-13, onaylı plan: "tek ana düğme rengi").
                Önceden `Button`ın beyaz gradyanlı 6px birincilinin elle
                kopyasıydı; `Button` maviye dönünce bu kopya geride kalıp
                sayfada ikinci bir birincil dil olarak duracaktı. Değerler
                Hero'daki ana düğmeyle aynı.
                ⚠️ `Button` KULLANILMIYOR, bilerek: bileşen `disabled` almıyor,
                   gönderim sürerken düğme kilitlenmeli. Basma efekti (`press`)
                   aynı kaynaktan (`usePress`) geliyor.
                ⚠️ Odak sınıfları 2026-09-13'e kadar globals.css'teki katmansız
                   genel odak kuralına yeniliyordu (halka terrakota, köşe
                   4px). Kural o gün `@layer base`e alındı; buradaki mavi
                   halka ve hap köşe artık uygulanıyor. Ölçüm `Button.tsx`
                   notunda. */}
            <motion.button
              type="submit"
              disabled={state === "sending"}
              {...press}
              className="mt-7 inline-flex min-h-12 w-full cursor-pointer items-center justify-center gap-2 rounded-full bg-mavi px-6 font-semibold text-white transition-colors duration-200 hover:bg-mavi-parlak focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-mavi disabled:cursor-wait disabled:opacity-70"
            >
              {state === "sending" ? "Gönderiliyor…" : "Gönder"}
              {state !== "sending" && <ArrowRight className="size-[18px]" />}
            </motion.button>

            {msg && (
              <p
                role="status"
                className={`mt-4 text-center text-sm font-medium ${state === "error" ? "text-neg" : "text-pos"}`}
              >
                {msg}
              </p>
            )}
          </motion.form>
        </div>
      </div>
    </section>
  );
}
