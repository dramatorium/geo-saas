/**
 * BENTO TELEFON EKRANLARI: üç kartın cihaz içeriği.
 *
 * ⚠️ GERÇEK DOM, ekran görüntüsü DEĞİL. Basılan arayüz metni seçilemiyor,
 *    büyütülemiyor ve ekran okuyucuya görünmüyor; burası hepsini yapıyor.
 * ⚠️ BİÇİM PANELDEN: yüzey #1b1b1e/#232327/#2b2b30, metin f7f7f5/d4d0ca/9d988f,
 *    eylem #2f6ceb, onay `--color-pos`. Süreç bölümündeki telefonla aynı dil;
 *    iki yerde iki ayrı cihaz dili doğmasın.
 * ⚠️ ÖLÇÜLER cqw (kabuk konteyneri, 1cqw = telefon genişliği/100), mobil için
 *    `max()` tabanları: başlık 13 · gövde 11 · liste 10 · mono 9 px.
 *    330 px'te: nav başlığı 21,5 · gövde 13,9 · liste 12,5 · mono 11,2 · satır
 *    adımı 36 (iOS 44/393 oranı, 11cqw).
 * ⚠️ İÇERİK GÖRÜNEN ALANI AŞAR, son satır kart kenarında kesilir. `flex-1` boş
 *    kutu YOK, ana ekran çubuğu YOK: eski sürümde içerik ekranın üst %40'ında
 *    bitiyor, altı boş koyu gri kalıyordu ve cihaz tel çerçeve gibi okunuyordu.
 * ⚠️ ÜÇ KARTIN GÖRSEL ÖĞESİ ÜÇ AYRI ŞEY (2026-09-12 kullanıcı kararı:
 *    "sadece telefon olmamalı"). Mor kartta telefon (ürünün gerçek cevap
 *    ekranı), mavi kartta serbest duran KARŞILAŞTIRMA PANELİ, amber kartta
 *    ADIM YIĞINI. Üçü de aynı panel dilini konuşuyor ama kompozisyonları
 *    farklı; üç telefon yan yana durunca kartlar tek bir şablonun rengi
 *    değişmiş hali gibi okunuyordu.
 * ⚠️ İÇERİK SOL HİZALI, SAĞ ŞERİT BOŞ: karakter telefonun sağ kenarına
 *    genişliğinin %26'sı kadar biniyor; bezel + ekran dolgusu + iç kart dolgusu
 *    (2.8 + 5 + 4 = 11.8cqw) düşülünce içeriğin sağ ~14cqw'si örtülebilir.
 *    · cevap: motor satırı `grid-cols-[52%_1fr]`, durum kelimesi %52'de başlar,
 *      sağ %25 boş.
 *    · rakip: etiket ve değer solda, çubuk en fazla %71'e uzanıyor.
 *    · aksiyon: adım metni `pr-[12cqw]`; parmak 3. adımın sağ ucuna giriyor,
 *      orada yalnız '›' oku var. Adım metni 44 karakteri geçmesin, üçüncü
 *      satır parmağın altına girer.
 * ⚠️ "Örnek" pill'i META satırında solda, nav'ın sağında DEĞİL: karakterin
 *    kafası sağ üstü örtüyor. Tek dürüstlük taşıyıcısı bu; kart üstündeki
 *    "ÖRNEK GÖRÜNÜM" pill'i kaldırıldı, aynı bilgi iki kez yazılmıyor.
 * ⚠️ Motor listesi SUNUCUNUN etkin kümesi (8 motor). Google yüzeyleri kısa
 *    etiketle ("AI Overviews", "AI Mode"); uydurma motor yok.
 * ⚠️ "anılmadı" #9d988f (5,46:1); eski #6b6762 #232327 üstünde 2,79 ile AA
 *    altıydı. Nokta #6b6762 kalabilir (dekoratif).
 */

const MONO = "font-mono text-[max(9px,3.4cqw)] tracking-[0.04em] text-[#9d988f] uppercase";
const SATIR =
  "flex h-[11cqw] items-center gap-[2cqw] border-t border-white/8 text-[max(10px,3.8cqw)] text-[#d4d0ca] first:border-t-0";
const IC_KART = "rounded-[4.7cqw] bg-[#232327] p-[4cqw]";

function Kabuk({ baslik, meta, children }: { baslik: string; meta: string; children: React.ReactNode }) {
  return (
    <div className="flex min-h-0 flex-1 flex-col px-[5cqw]">
      <div className="flex h-[14cqw] shrink-0 items-center gap-[2cqw]">
        <span aria-hidden className="text-[5cqw] leading-none text-[#d4d0ca]">
          &lsaquo;
        </span>
        <span className="text-[max(13px,6.5cqw)] font-semibold tracking-[-0.01em] whitespace-nowrap text-[#f7f7f5]">
          {baslik}
        </span>
      </div>
      <div className={`flex h-[8cqw] shrink-0 items-center gap-[2cqw] ${MONO}`}>
        <span className="shrink-0 rounded-full border border-white/8 bg-[#2b2b30] px-[2.4cqw] py-[0.6cqw] font-medium tracking-[0.06em]">
          Örnek
        </span>
        <span className="min-w-0 truncate">{meta}</span>
      </div>
      <div className={`${IC_KART} mt-[3cqw] shadow-[0_1px_2px_rgba(0,0,0,.35),0_8px_20px_rgba(0,0,0,.30)]`}>
        {children}
      </div>
    </div>
  );
}

/* İkinci bölüm kartı: içerik bununla görünen alanı aşıyor, kesim burada. */
function Bolum({ baslik, children }: { baslik: string; children: React.ReactNode }) {
  return (
    <div className={`${IC_KART} mt-[3cqw]`}>
      <p className={`${MONO} pb-[1.5cqw]`}>{baslik}</p>
      {children}
    </div>
  );
}

/* Sunucunun etkin motor kümesi (8 motor). */
const MOTORLAR = [
  ["ChatGPT", true],
  ["Gemini", false],
  ["Perplexity", true],
  ["Claude", false],
  ["AI Overviews", true],
  ["AI Mode", false],
  ["Copilot", true],
  ["Grok", false],
] as const;

/* MOR: bir sorunun cevabı, cevapta geçen markalar, motorlara göre durum. */
export function EkranCevap() {
  return (
    <Kabuk baslik="Tarama sonucu" meta="Soru 3/12 · 8 motor">
      <p className={`${MONO} tracking-[0.08em]`}>&ldquo;İstanbul&rsquo;da mimarlık ofisi&rdquo;</p>
      <p className="mt-[2cqw] text-[max(11px,4.2cqw)] leading-[1.45] text-[#d4d0ca]">
        Şehirde öne çıkan ofisler arasında{" "}
        <mark className="rounded bg-[#f7f7f5] px-[1.2cqw] py-px font-medium text-[#1b1b1e]">Markanız</mark>{" "}
        ve iki firma daha sayılabilir.
      </p>
      {/* Dekoratif eylem şeridi: düğme DEĞİL (span, aria-hidden). #fff / #2f6ceb 4,70:1. */}
      <span
        aria-hidden
        className="mt-[3cqw] grid h-[10.7cqw] w-full place-items-center rounded-ctl bg-[#2f6ceb] text-[max(10px,3.8cqw)] font-semibold text-white"
      >
        Cevabın tamamı
      </span>
      <Bolum baslik="Aynı cevapta anılanlar">
        <ul>
          {["Markanız", "Rakip A", "Rakip B"].map((ad) => (
            <li key={ad} className={SATIR}>
              {ad}
            </li>
          ))}
        </ul>
      </Bolum>
      <Bolum baslik="Motorlara göre">
        <ul>
          {MOTORLAR.map(([ad, anildi]) => (
            <li
              key={ad}
              className="grid h-[11cqw] grid-cols-[52%_1fr] items-center border-t border-white/8 text-[max(10px,3.8cqw)] first:border-t-0"
            >
              <span className="text-[#d4d0ca]">{ad}</span>
              <span className="flex items-center gap-[1.5cqw]">
                <span aria-hidden className={`size-[2cqw] shrink-0 rounded-full ${anildi ? "bg-pos" : "bg-[#6b6762]"}`} />
                <span className={anildi ? "font-medium text-[#f7f7f5]" : "text-[#9d988f]"}>
                  {anildi ? "anıldı" : "anılmadı"}
                </span>
              </span>
            </li>
          ))}
        </ul>
      </Bolum>
    </Kabuk>
  );
}

/* SERBEST PANELLER (telefon çerçevesi YOK)
   Mavi ve amber kartın görsel öğesi. Kendi `@container`ları var, yani ölçüler
   yine cqw ama bu sefer 1cqw = PANEL genişliğinin %1'i.
   ⚠️ Panel yüzeyi telefon ekranıyla AYNI dili konuşuyor (#1b1b1e kap, #232327
      iç kart, #2b2b30 satır). Renkli kartın üstünde koyu bir yüzey duruyor;
      ürünün kendisi koyu olduğu için bu doğru, açık bir panel yalan söylerdi.
   ⚠️ "Örnek" işareti her panelde görünür kalmak zorunda: bunlar bir müşterinin
      gerçek ölçümü değil. */

const PANEL_KAP =
  "@container w-full rounded-[5cqw] bg-[#1b1b1e] p-[5cqw] ring-1 ring-white/10 shadow-[0_30px_60px_-24px_rgba(0,0,0,0.7)]";

function PanelBaslik({ baslik }: { baslik: string }) {
  return (
    <div className="flex items-center gap-[2.5cqw]">
      <span className="text-[max(12px,5.4cqw)] font-semibold tracking-[-0.01em] whitespace-nowrap text-[#f7f7f5]">
        {baslik}
      </span>
      <span
        className={`shrink-0 rounded-full border border-white/8 bg-[#2b2b30] px-[2.4cqw] py-[0.8cqw] font-mono text-[max(9px,3cqw)] font-medium tracking-[0.06em] whitespace-nowrap text-[#9d988f] uppercase`}
      >
        Örnek
      </span>
    </div>
  );
}

/* MAVİ: aynı soruda kim ne kadar anılıyor. Rakip A-D örnek veri.
   ⚠️ Çubuklar panelin yalnız sol %72'sine uzanıyor: karakter panelin sağ
      kenarına biniyor ve kalan şerit onun altında kalıyor. */
export function PanelRakip() {
  return (
    <div className={PANEL_KAP}>
      <PanelBaslik baslik="Rakip karşılaştırması" />
      <p className="mt-[1.5cqw] font-mono text-[max(9px,3cqw)] tracking-[0.06em] text-[#9d988f] uppercase">
        12 soru · son 30 gün
      </p>
      <ul className="mt-[4.5cqw] space-y-[4.4cqw]">
        {(
          [
            ["Markanız", 34, true],
            ["Rakip A", 71, false],
            ["Rakip B", 52, false],
            ["Rakip C", 40, false],
            ["Rakip D", 18, false],
          ] as const
        ).map(([ad, oran, benim]) => (
          <li key={ad}>
            <div className="flex items-baseline gap-[2cqw] text-[max(11px,4.1cqw)]">
              <span className={benim ? "font-medium text-[#f7f7f5]" : "text-[#d4d0ca]"}>{ad}</span>
              <span className="font-mono text-[max(9px,3.4cqw)] text-[#9d988f]">{oran} / 100</span>
            </div>
            {/* ⚠️ Çubuk panelin yalnız sol %74'üne uzanıyor: sağ şeride karakter
                biniyor. Genişletirsen en uzun çubuğun ucu onun altında kalır. */}
            <div className="mt-[1.8cqw] h-[2.4cqw] w-[74%] overflow-hidden rounded-full bg-[#2b2b30]">
              <div
                className={`h-full rounded-full ${benim ? "bg-[#f7f7f5]" : "bg-[#4a4a52]"}`}
                style={{ width: `${oran}%` }}
              />
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

/* AMBER: ölçüme göre sıralanmış adımlar.
   ⚠️ TEK PANEL DEĞİL, KADEMELİ YIĞIN: her satır kendi yüzeyi ve soldan biraz
      daha içeride başlıyor. Böylece amber kart mavi kartın düz panelinden de,
      mor karttaki telefondan da ayrışıyor.
   ⚠️ Sıra numarası amber, üstünde KOYU metin (#0a0a0b, 8,95:1). Beyaz rakam
      amber üstünde 2,21:1 ile okunmuyor.
   ⚠️ Adım metni 40 karakteri geçmesin: üçüncü satır karakterin parmağına
      giriyor. */
/* ⚠️ BEŞ SATIR, DÖRT DEĞİL: dört satırda yığın 229 px kalıyordu ve amber kartta
   paragrafla yığın arasında 132 px boş bant oluşuyordu (1440'ta ölçüldü). Mavi
   kartın paneli 328 px; beş satır + daha rahat satır dolgusu ikisini aynı
   yüksekliğe getiriyor. */
const ADIM_YIGINI = [
  "Hizmet sayfasına yapısal veri ekleyin",
  "Sık sorulan sorular bölümünü genişletin",
  "Marka tanıtım dosyasını sitenize kurun",
  "Sayfa başlıklarını soruya göre yazın",
  "İletişim bilgilerini her sayfada aynı tutun",
] as const;

export function PanelAksiyon() {
  return (
    <div className="@container w-full">
      <div className="flex items-center gap-[2.5cqw]">
        <span className="text-[max(12px,5.4cqw)] font-semibold tracking-[-0.01em] whitespace-nowrap text-[#1b1b1e]">
          Sıradaki adımlar
        </span>
        {/* ⚠️ Pill başlığın HEMEN yanında, satırın sağ ucunda DEĞİL: sağ uçta
            karakterin kolunun altında kalıyordu. */}
        <span className="shrink-0 rounded-full border border-black/10 bg-black/12 px-[2.4cqw] py-[0.8cqw] font-mono text-[max(9px,3cqw)] font-medium tracking-[0.06em] whitespace-nowrap text-[#0a0a0b]/70 uppercase">
          Örnek
        </span>
      </div>
      <ol className="mt-[4cqw] space-y-[3cqw]">
        {ADIM_YIGINI.map((is, i) => (
          <li
            key={is}
            /* Kademe SAĞDAN daralıyor, soldan DEĞİL: karakter yığının sağ
               kenarına biniyor, satırlar sağa doğru kaysaydı altına girerlerdi.
               Sağdan daralınca yelpaze karakterden UZAKLAŞıyor ve en üstteki
               satır (parmağın gösterdiği) en geniş olan oluyor. */
            style={{ marginRight: `${i * 5}cqw`, opacity: 1 - i * 0.1 }}
            className="flex items-center gap-[3cqw] rounded-[4cqw] bg-[#1b1b1e] px-[3.4cqw] py-[4cqw] ring-1 ring-white/10 shadow-[0_16px_30px_-18px_rgba(0,0,0,0.8)]"
          >
            <span className="grid size-[6cqw] shrink-0 place-items-center rounded-full bg-[#e9a008] font-mono text-[max(9px,3.2cqw)] font-bold text-[#0a0a0b]">
              {i + 1}
            </span>
            {/* ⚠️ Sağda '›' oku YOK: yığının sağ kenarına karakter biniyor ve ok
                tam onun altında kalıyordu (1440'ta ölçüldü). */}
            <span className="text-[max(10px,3.5cqw)] leading-[1.3] text-[#d4d0ca]">{is}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}
