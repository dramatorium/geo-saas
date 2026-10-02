"use client";

import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import {
  animate,
  motion,
  useInView,
  useMotionValue,
  useReducedMotion,
  useTransform,
} from "motion/react";
import { SectionHead, Reveal, RevealItem } from "@/components/ui/Reveal";
import { Button } from "@/components/ui/Button";
import { Check } from "@/components/ui/Icons";
import { useHoverLift } from "@/lib/motion";
/* ⚠️⚠️ PAKET VERİSİ BU DOSYADAN ÇIKARILDI — `lib/paketler.ts` tek kaynak.
   Sebep: `/odeme/[paket]` sunucu bileşeni ve `"use client"` modülünden
   import edilen dizi ona gerçek dizi olarak ulaşmıyor (RSC sınırı,
   `PAKETLER.filter is not a function`). Veriyi buraya geri taşıma. */
import { PAKETLER, YIL_CARPAN, AY_CARPAN, AY_INDIRIM_AY } from "@/lib/paketler";

/**
 * FİYATLANDIRMA — beş eşit kart + aylık/yıllık anahtarı.
 *
 * ⚠️ DÜZEN NOTION REFERANSINDAN, kullanıcı o ekran görüntüsünü verdi
 *    ("layoutu sevmedim, layout şunun gibi olsun"). Alınan altı şey:
 *      1 Ücretsiz kart (bugünkü adı "Test et") AYRI ŞERİT DEĞİL, diğerleriyle EŞİT.
 *      2 Kartın tepesinde ikon (burada kil kütle merdiveni).
 *      3 "X'teki her şey +" listenin İÇİNDE madde değil, ÜSTÜNDE kalın başlık.
 *      4 Tik yerine sade nokta — tik, her satırı eşit ağırlıkta gösterip
 *        kademeler arasındaki farkı okunmaz kılıyordu.
 *      5 Popüler rozeti kartın üstünde yüzmüyor, ADIN YANINDA.
 *      6 Popüler kartın butonu DOLU, diğerleri çerçeveli.
 *    ⚠️ "İÇERİR" etiketi KALDIRILDI: işini artık "X'teki her şey +" başlığı
 *       yapıyor, ikisi birlikte gereksiz tekrar.
 *
 * ⚠️⚠️ RAKAMLAR ARTIK `config/plans.js` İLE EŞLEŞİYOR (başlık bir tur boyunca
 *    "EŞLEŞMİYOR" diyordu, altındaki satır ise çözüldüğünü söylüyordu).
 *    ⚠️ 08-09'da ÇÖZÜLDÜ: katalog (`config/plans.js`) artık bu üç paketi
 *       birebir aynı ad ve fiyatla taşıyor (SEO ₺10.000 · Yapay Zeka ₺15.000 ·
 *       Kurumsal ₺20.000) ve `test/billing-landing-fiyat.test.js` eşitliği her
 *       koşuda doğruluyor. Fiyatı burada değiştirirsen katalogda da değiştir.
 *    ⚠️⚠️ CTA HEDEFLERİ 2026-08-28'DE DÜZELTİLDİ, BU NOT TERSİNİ ANLATIYORDU.
 *       Eski hâli "ETİKET 'Hemen başla', HEDEF `#iletisim`" ve "ÜCRETLİ
 *       KADEMELERİN CTA'SI `/register` DEĞİL `#iletisim`" diyordu; kodda
 *       ikisi de yanlıştı. Gerçek (`lib/paketler.ts` → `cta.href`):
 *         Test et                  → /register
 *         SEO Paketi               → /register?paket=seo-danismanlik
 *         SEO + AI SEO Paketi      → /register?paket=yapay-zeka-danismanlik
 *         SEO + AI SEO Paketi Pro  → /register?paket=kurumsal-danismanlik
 *         Ajans Ortaklığı          → #iletisim   (teklif usulü, tek istisna)
 *       Yani ücretli kademeler SELF-SERVİS: paket `?paket=` ile kayda
 *       taşınıyor ve ödeme adımı sihirbazın içinde açılıyor.
 *       ⚠️ Eski notun korktuğu şey (kartta ₺7.500 yazarken katalogda ₺2.990
 *          olması) 08-09'da kapandı; fiyat eşitliğini artık
 *          `test/billing-landing-fiyat.test.js` her koşuda doğruluyor.
 *    ⚠️ `test/landing-pricing.test.js` DİYE BİR DOSYA YOK (o da eski notun
 *       kalıntısı). Bu dosyayı denetleyen nöbetçiler:
 *       `test/landing-paket-matrisi.test.js` (matris ↔ katalog),
 *       `test/billing-landing-fiyat.test.js` (fiyat ↔ katalog).
 *    Tarihçe: 07-26'da landing ₺4.999 ilan ederken katalog ₺2.990'dı ve
 *    "500 tarama/ay" yazarken gerçek limit 30'du (16 kat). Aynı tuzak.
 *
 * ⚠️ BÖLÜM SABİTLENMİYOR (sticky/pin YOK), bilerek. Fiyat bir KARAR yüzeyi;
 *    kullanıcı ileri geri bakıp karşılaştırır, pin bunu kaydırma sırasına
 *    hapseder. Hareket burada gösteri değil okuma sırası kuruyor.
 */

/* ——— İNDİRİM MODELİ ———
   `PAKETLER[].ayl` LİSTE FİYATIDIR, ödenen fiyat DEĞİL. İki dönemin ikisi de
   listenin altında duruyor:
     liste                → `ayl`
     aylık  → %10 indirim → `ayl × AY_CARPAN`   (YALNIZ İLK 3 AY)
     yıllık → %20 indirim → aylık karşılık `ayl × YIL_CARPAN / 12` (12 ay
                            yerine 9,6 ay); kart notu yıllık toplamı
                            `Math.round(ayl × YIL_CARPAN)` ile yazıyor
   Kartlarda liste fiyatı ÜSTÜ ÇİZİLİ olarak görünüyor; görünmezse "%10
   indirim" rozeti neyin indirimi olduğunu söylemeyen boş bir iddia olur.
   BU NOTA RAKAM YAZMA (2026-09-14). Buradaki tablo "liste 10.000 / 15.000 /
      20.000 · aylık 9.000 / 13.500 / 18.000 · yıllık 8.000 / 12.000 / 16.000"
      yazıyordu; fiyat 2026-09-07'de düştü ve not bir hafta eski merdiveni
      anlattı. Gerçek rakamlar yalnız `lib/paketler.ts` fiyat alanlarında
      (oradaki kardeş not da aynı sebeple rakamsız).

   ⚠️ AYLIK EskiDEN TAM FİYATTI (rozetsiz, 7.500). Kullanıcı "aylıkta %10
      indirim olsun" dedi ve tabanı seçti: liste sabit kalsın, aylık insin.
      Alternatifler elendi — (a) aylık tabanın kendisini düşürüp yıllığı da
      onun %20 altına indirmek yıllıkta 5.400/7.200/10.800 gibi kırık
      rakamlar üretiyordu, (b) görünen fiyatı 7.500'de tutup listeyi 8.333'e
      çıkarmak kimsenin ödemediği uydurma bir liste fiyatı yaratıyordu.
   ⚠️ ARADAKİ FARK KORUNMALI: yıllık, aylıktan hâlâ %11 ucuz. İki oranı
      birbirine yaklaştırırsan yıllığa geçmenin sebebi kalmıyor.
   ⚠️ ORANLAR NEDEN BUNLAR: üçü de yuvarlak rakam veriyor. Yıllıkta "iki ay
      bedava" (×10) denenmişti, 6.250 / 8.333 / 12.500 çıkıyordu — ortadaki
      kırık rakam ucuz duruyor.
   KATALOG ARTIK İKİSİNİ DE TAŞIYOR (2026-09-14 düzeltmesi). Burada
      "Katalogda ne yıllık ne de indirim var; ikisi de benim koyduğum
      varsayılan" yazıyordu ve bayattı. Bugün: aylık indirim `config/plans.js`
      `indirimliTRY` + `indirimAySayisi` (:396-397, :418-419); yıllık çarpan
      `YILLIK_AY_CARPANI` (:631) ve yuvarlanmış yıllık tutar `tekCekimTuret`
      -> `priceTRY: Math.round(...)` (:656). Eşitliği
      `test/billing-landing-fiyat.test.js` kolluyor.
      Yıllık paket katalogda VAR ama SATIN ALINAMIYOR: iyzico işlem limiti
         20.000 TL (`config/plans.js:621-626`) ve panel yalnız aylık tek çekim
         kardeşlerini listeliyor (`controllers/billingController.js:88-96`).
         Ayrı bir karar, bu notun konusu değil. */


const TL = (n: number) => "₺" + n.toLocaleString("tr-TR");

/* ——— RAKİP SAYILARI KODLA EŞİT (08-14) ———
   ⚠️⚠️ BURADA "TÜM RAKİPLER HER KADEMEDE" YAZIYORDU ve o not kendi uyarısını
      gerçekleştirdi: "backend taşınırken o kapı kaldırılmalı, yoksa sayfa
      veremediğimiz bir şey vaat eder" deniyordu, kapı kaldırılmadı, sayfa
      aylarca veremediğimiz bir şey vaat etti. Ölçülen gerçek (`config/plans.js`):
      FREE 1 · seo-danismanlik 3 · yapay-zeka 25 · kurumsal 25 · AGENCY 25.
   ⚠️ "Hepsi"nin sonlu karşılığı 25 (`RAKIP_HEPSI`) ve sayfada SAYI yazıyor:
      "sınırsız" demek, kodda karşılığı olmayan ikinci bir vaat kurmak olurdu
      (25'in gerekçesi katalogda: rakip başına haftalık ~40 sağlayıcı çağrısı).
   ⚠️ Değiştirirken üç yer birlikte: aşağıdaki `MATRIS`, `lib/paketler.ts`
      kart maddeleri ve `config/plans.js`. `test/landing-paket-matrisi.test.js`
      üçünün ayrışmasını her koşuda yakalıyor. */


/* ——— DETAYLI KARŞILAŞTIRMA ———
   ⚠️ SATIRLAR KARTLARLA BİREBİR OLMAK ZORUNDA. Otomatik türetmeyi denedim ve
      BIRAKTIM: kartlar "X'deki her şey +" ile kümülatif, yani bir özelliği
      göründüğü kademeden itibaren ✓ saymak mantıklı görünüyor — ama tarama
      SIKLIĞI eklenen değil DEĞİŞEN bir eksen (tek seferlik → haftalık →
      günlük). Kümülatif türetince ücretsizin "tek seferlik"i üst kademelerde
      de ✓ çıkıyordu. O yüzden matris elle yazılı; kart listesini
      değiştirirsen buraya da bak.
   ⚠️ KOTA SATIRI (site sayısı, tarama adedi) BİLEREK YOK: o rakamlar
      kullanıcıdan gelmedi ve uydurmak 07-26 hatasını tekrarlamak olurdu
      (dosya başındaki nota bak). Kotalar netleşince buraya satır eklenir. */
/* ⚠️ KART ADLARINDAN TÜRETİLMİYOR, elle yazılı — `PAKETLER[].ad` değişince
   burası sessizce eskiyor. İlk sütunun adı iki kez değişti: "Ücretsiz" →
   "Deneme" → "Test et". Üçüncüsünde `llms.txt` ve panelin kademe etiketi
   geride kalmıştı; 08-28'de eşitlendi ve nöbetçiye bağlandı
   (`test/landing-yeniden-adlandirma.test.js`). */
const SUTUNLAR = [
  "Test et",
  /* ⚠️ GİRİŞ BASAMAĞI 2026-10-02'de eklendi (kullanıcı: "ekstra plan ekle 4 bin
     liralık"). Her satırın İKİNCİ hücresi de aynı turda eklendi; biri
     unutulsaydı matris kayar ve her satır bir sonraki paketin değerini
     gösterirdi (2026-09-07'de sütun silinirken yaşanan sınıfın aynısı). */
  "Başlangıç Paketi",
  /* ⚠️⚠️ Kaldırılan paketin sütunu 2026-09-07'de buradan çıktı (paket satıştan
     kalktı). Aşağıdaki her satırın İKİNCİ hücresi de aynı turda düştü; biri
     kalsaydı matris kayardı ve her satır bir sonraki paketin değerini
     gösterirdi.
     ⚠️ BU YORUMA SÜTUN ADINI TIRNAK İÇİNDE YAZMA: nöbetçi
        (`test/landing-paket-matrisi.test.js`) sütunları dizi içindeki dize
        değişmezlerinden ayrıştırıyor ve yorumdaki tırnaklı adı da SÜTUN
        sanıyor. Bu depoda tekrar eden kusur: nöbetçinin kendi açıklamasına
        takılması. */
  "SEO + AI SEO Paketi",
  "SEO + AI SEO Paketi Pro",
  "Ajans Ortaklığı",
];
type Hucre = boolean | string;
const MATRIS: { ad: string; d: Hucre[] }[] = [
  /* ⚠️⚠️ AI ÖLÇÜMÜ ARTIK "VAR/YOK" DEĞİL, "KAÇ TANE VE OTOMATİK Mİ" (08-14,
     ikinci tur; kullanıcının sözü: "SEO pakette ai ölçüm olmalı freedeki gibi").
     Birinci turda bu satır SEO sütununda ✗ idi ve katalog da öyleydi
     (`aiVisibility:false`); karar reddedildi, çünkü ₺0 Deneme ölçerken
     ₺10.000'lik paketin hiç ölçmemesi merdiveni ters çeviriyordu.
     Sayılar `config/plans.js`ten: FREE `manualScans:1` + `LIFETIME`,
     `seo-danismanlik` övergüsü `manualScans:2`, PRO 30, AGENCY 300.
     ⚠️ "AI görünürlük skoru" AYRI SATIRDI ve beş sütunda da ✓ olduğu için hiçbir
        şey ayırt etmiyordu; bu satırın adına katıldı. */
  /* ⚠️⚠️ SİTE SATIRI 08-20'DE EKLENDİ. Bir zamanlar bilerek yoktu ("rakamlar
     kullanıcıdan gelmedi, uydurmak 07-26 hatasını tekrarlamak olurdu"); o
     gerekçe artık geçersiz: kotalar `config/plans.js`te net ve panelin Plan
     seç ekranı müşteriye ZATEN "3 site" gösteriyor. İki yüzeyde farklı bilgi
     vermek, hiç vermemekten kötü.
     Kaynak: `getPlanLimits`/`getPaketLimitleri` → sites. */
  { ad: "Takip edilen site", d: ["1", "1", "3", "3", "25"] },
  /* ⚠️⚠️ ETİKETTEN "(8 motor)" KALDIRILDI (09-03): motor sayısı artık pakete
     bağlı ve tek bir sayı yazmak dört sütunun üçünde yalan olurdu. Sayı kendi
     satırına taşındı. */
  /* ⚠️⚠️ SATIR KREDİYE DÖNDÜ (2026-10-02). Eskiden "Ayda 30" gibi sabit bir
     ölçüm kotası yazıyordu; o kovalar kapı olmaktan çıktı ve her iş tek bir
     kredi bakiyesinden yanıyor (`config/krediler.js`: ölçüm 10, içerik
     taslağı 5, iyileştirme koşusu 3). Sabit sayı yazmak artık YANLIŞ olurdu:
     müşteri kredisini istediği işe harcıyor.
     Kaynak: `config/plans.js` -> `aylikKredi` / `omurBoyuKredi`. */
  { ad: "Aylık kredi", d: ["15 (ömür boyu)", "150", "550", "1.100", "5.500"] },
  { ad: "Bir görünürlük ölçümünün bedeli", d: ["10 kredi", "10 kredi", "10 kredi", "10 kredi", "10 kredi"] },
  /* ⚠️⚠️ KATALOGLA BİREBİR (`config/plans.js` -> `motorTavani`). Ayrışırsa site
     satmadığı kapsamı vaat eder; `test/landing-motor-sayisi.test.js` kolluyor.
     ⚠️ Skorlar farklı motor sayılarıyla alındığında birebir karşılaştırılamaz;
        panel bunu "paketinizin kapsamı" notuyla söylüyor. */
  /* ⚠️⚠️ HER PAKETTE 8 (2026-10-02 kullanıcı kararı: "tüm paketlerde 8 motor
     olsun"). Eskiden ["3","4","8","8"] idi ve bu satır paketler arasındaki en
     büyük ayrımdı; artık ayrım kredide. Daraltma geri gelirse skorlar
     paketler arasında karşılaştırılamaz hâle gelir (depoda ölçülmüş tuzak,
     2026-06-17). */
  { ad: "Ölçümde kullanılan AI motoru", d: ["8", "8", "8", "8", "8"] },
  /* ⚠️⚠️ ASIL KADEME FARKI BU SATIR: ölçüm her pakette var, OTOMATİĞİ yok.
     `otomatikAiTaramasi` bayrağı (`seo-danismanlik` false); değeri de sıklık
     (`taramaSikligi`: Kurumsal GÜNLÜK, diğerleri HAFTALIK). SEO paketinde
     haftalık nöbet AI yerine teknik SEO taraması koşturuyor, o da alt satırda. */
  { ad: "Otomatik AI taraması", d: [false, "Haftalık", "Haftalık", "Günlük", "Haftalık"] },
  /* ⚠️ YALNIZ SEO SÜTUNUNDA ✓, ve bu bir eksiklik değil: üst paketlerin haftalık
     nöbeti AI taraması koşturuyor (ikisi aynı nöbette birlikte koşmuyor,
     `services/scheduler/agentHeartbeat.js` → mod SEO ya da AI). */
  /* ⚠️⚠️ SATIR TERSİNE DÖNDÜ (2026-09-07). Eskiden ✓ YALNIZ SEO Paketi
     sütunundaydı ve gerekçesi "üst paketlerin haftalık nöbeti AI taraması
     koşturuyor, ikisi aynı nöbette birlikte koşmuyor" idi. SEO Paketi
     kalkarken o ölçümün üründen düşmemesi için nöbet ikisini birden
     koşturur hâle geldi (`OLCUM_MODLARI.AI_VE_SEO`); artık `scheduledScans`
     açık olan her pakette var. Kaynak: `config/plans.js` ->
     `otomatikSeoTaramasi`. */
  { ad: "Otomatik SEO taraması (haftalık)", d: [false, true, true, true, true] },
  /* ⚠️ SAYI, ✓ DEĞİL: bu satır "var/yok" değil KAÇ TANE sorusunun cevabı ve
     kademeler arasındaki en somut fark. Gerekçe ve senkron kuralı yukarıda. */
  { ad: "Takip edilen rakip (site başına)", d: ["1", "5", "25", "25", "25"] },
  /* ⚠️ Rakip TAKİBİ ile rakip KEŞFİ ayrı satır: ücretsiz kademede 1 rakip
     takip edilebiliyor ama adayları biz bulmuyoruz (arama destekli LLM
     çağrısı = ücretli). Tek satırda birleştirilirse ücretsiz kullanıcı ya
     hakkını ya da elle girmesi gerektiğini öğrenemiyor. */
  { ad: "Rakipleri sizin yerinize bulma", d: [false, true, true, true, true] },
  { ad: "Genel SEO çalışması", d: [false, true, true, true, true] },
  /* "(JSON-LD · llms.txt)" EKİ 2026-09-14'te KALKTI; gerekçe, eski etiket ve
     dayanak `lib/paketler.ts` temel paket kartındaki aynı maddenin üstünde. */
  /* ⚠️ GİRİŞ BASAMAĞINDA ✗ ve bu bilinçli: o paket ölçüm ve içerik satıyor,
     müşterinin sitesine kod basmak kurulum desteği ve sorumluluk getiriyor.
     Kaynak: `config/plans.js` -> `baslangic-paketi` `injector: false`. */
  { ad: "Tanıtım kodlarını siteye yayınlama", d: [false, false, true, true, true] },
  { ad: "Öncesi ve sonrası", d: [false, true, true, true, true] },
  /* ⚠️ `contentDrafts` kotası: FREE 0, SEO 0, PRO 30, AGENCY 300. Ayırt edici
     ve matriste hiç yoktu; başarısız sorgular için içerik taslağı üretimi
     ücretli kademelerin somut bir çıktısı. */
  /* ⚠️ Kota değil FİYAT yazıyor: üretim artık kredi bakiyesinden yanıyor
     (üretim başına 5 kredi), yani "ayda kaç tane" sorusunun cevabı müşterinin
     krediyi nasıl böldüğüne bağlı. */
  { ad: "İçerik taslağı üretimi", d: [false, "5 kredi", "5 kredi", "5 kredi", "5 kredi"] },
  /* 2026-09-14: ÜÇ SATIR SİLİNDİ, BİRİ YENİDEN ADLANDI (kartlarla aynı tur;
     gerekçeler ve kod dayanakları `lib/paketler.ts` Pro ve Ajans kartlarının
     maddeleri arasında). Geri almak için silinen satırlar ve hücreleri:
       Daha geniş içerik kapsamı  -> false, false, true, true
       Çok kiracılı panel         -> false, false, false, true
       Ekip & roller              -> false, false, false, true
     Yeniden adlanan: White-label rapor. Kısaca: içerik kotası Pro ile temel
     pakette aynı (`config/plans.js:255`, `:432`); Ajans'a özel panel ya da rol
     yok (`panel/05-genel-bakis.js:1608`, `prisma/schema.prisma:92-95`); marka
     yalnız paylaşılan rapora işleniyor (`controllers/authController.js:497-503`,
     `services/growth/sharedReport.js:34-40`). */
  { ad: "Öncelikli destek", d: [false, false, false, true, true] },
  { ad: "Kendi markanızla paylaşılan rapor", d: [false, false, false, false, true] },
];

function Fiyat({ ayl, yillik }: { ayl: number | null; yillik: boolean }) {
  const reduce = useReducedMotion();
  const ref = useRef<HTMLSpanElement>(null);
  /* ⚠️ `once: false` DEĞİL: sayaç her kaydırışta baştan saymamalı, bir kez
     dolup orada kalmalı. `amount` düşük tutuldu (0,4) çünkü fiyat satırı
     kartın üst kısmında ve yüksek eşikte kart ekrana girse bile tetiklenmiyor. */
  const gorunur = useInView(ref, { once: true, amount: 0.4 });

  const sayi = ayl ?? 0;
  /* ⚠️ 100 TL ALTINDA İNDİRİM UYGULANMIYOR. Çarpanlar (aylık 0,9 · yıllık
     9,6/12) binlik fiyatlar için tasarlandı; 1 TL'lik test fiyatında "₺0,90"
     gibi anlamsız bir rakam ve "indirim" iddiası üretiyorlardı. Kullanıcı
     08-12'de "tam 1 TL olsun, indirim de olmasın" dedi. Gerçek fiyatlar
     (7.500 / 10.000 / 15.000 / 20.000) bu eşiğin çok üstünde, yani onlarda
     davranış birebir aynı kalıyor. */
  const hedef = sayi > 0 && sayi < 100
    ? sayi
    : Math.round(yillik ? (sayi * YIL_CARPAN) / 12 : sayi * AY_CARPAN);

  /* ⚠️⚠️ BAŞLANGIÇ DEĞERİ `reduce`'a BAĞLANAMAZ — `useMotionValue(reduce ?
     hedef : 0)` yazılmıştı ve bu SUNUCU/İSTEMCİ UYUŞMAZLIĞI üretiyor:
     `useReducedMotion()` sunucuda her zaman false (matchMedia yok), reduce
     açık bir istemcide true. Sunucu "₺0" basıp istemci "₺7.500" basınca
     React hydration hatası veriyor.
     Doğrusu: her iki tarafta da 0'dan başla, reduce'ta değeri EFFECT'te
     ata — effect yalnız istemcide çalışıyor. Bedeli tek karelik "₺0". */
  const mv = useMotionValue(0);
  /* ⚠️⚠️ ADIM 50, 100 DEĞİL. Sayarken yuvarlanıyor çünkü ham değer her karede
     altı basamağı birden değiştirip okunmaz bir titreşim üretiyor. Ama adım
     100 İKEN AYLIK %10 İNDİRİM YANLIŞ RAKAMDA BİTİYORDU: eski ₺7.500'lük
     kademede 6.750 / 100 = 67,5 → yuvarlanıp ₺6.800 basıyordu, yani sayfa
     ödenmeyecek bir fiyat gösteriyordu. Bugünkü altı hedef (9.000 · 13.500 ·
     18.000 · 8.000 · 12.000 · 16.000) 50'ye de 100'e de tam bölünüyor ama
     adımı 100'e ÇEVİRME: liste fiyatları değişince yine yarım yüzlük
     çıkabilir, 50 güvenli taraf.
     ⚠️ ORAN/FİYAT DEĞİŞTİRİRKEN BUNU DOĞRULA: yeni hedeflerin hepsi adıma tam
        bölünmeli, yoksa sayaç sessizce komşu rakamda durur. */
  /* ⚠️ 100 TL ALTINDA ADIM YOK. 50'lik adım binlik fiyatlar için doğru ama
     küçük tutarları YUTUYOR: 1 TL'de `Math.round(1/50)*50` = 0, yani kart
     "₺0" gösteriyordu (08-12, 1 TL'lik test fiyatında görüldü). Küçük
     değerlerde titreşim zaten olmuyor çünkü sayaç birkaç birim ilerliyor. */
  /* ⚠️⚠️ SON KARE TAM SAYIYA OTURUYOR (2026-09-07). 50'lik adım sayarken
     titreşimi engelliyor ama DURDUĞU yerde de yuvarlıyordu: fiyat 9.999'a
     inince %10 indirim 8.999 oldu ve kart ₺9.000 gösterdi, yani ödenecek
     tutardan 1 TL fazlası. Yukarıdaki not tam bunu uyarıyordu ("yeni
     hedeflerin hepsi adıma tam bölünmeli, yoksa sayaç sessizce komşu rakamda
     durur") ve fiyat kararı o koşulu bozdu.
     Çözüm hedefi değiştirmek DEĞİL, son kareyi kesinleştirmek: sayaç hedefin
     bir adım yakınına gelince tam değeri basıyor. Titreşim koruması
     animasyonun ortasında aynen duruyor. */
  const metin = useTransform(mv, (v) => {
    if (Math.abs(hedef - v) < 50) return TL(hedef);
    return TL(v < 100 ? Math.round(v) : Math.round(v / 50) * 50);
  });

  useEffect(() => {
    if (reduce) {
      mv.set(hedef);
      return;
    }
    if (!gorunur) return;
    const k = animate(mv, hedef, { duration: 0.75, ease: [0.22, 0.61, 0.36, 1] });
    return () => k.stop();
  }, [hedef, gorunur, mv, reduce]);

  const buyuk =
    "font-display text-kart leading-none font-bold tracking-tight";

  /* ⚠️ "Teklif" İDİ, "Özel fiyat" OLDU (kullanıcı kararı). Butondaki "Teklif
     al" AYNEN KALIYOR: rakamın yeri fiyatın NE OLDUĞUNU söylüyor (sana özel),
     buton NE YAPACAĞINI söylüyor (teklif iste). İkisini eşitleme.
     ⚠️ Diğer dördünden uzun bir metin: `buyuk` içindeki `clamp` üst sınırı
        2rem ve kart xl'de ~240px. Punto büyütürsen bu kartta taşar. */
  if (ayl === null) return <span className={buyuk}>Özel fiyat</span>;
  if (ayl === 0) return <span className={buyuk}>₺0</span>;

  /* ⚠️ `tabular-nums` ŞART: orantılı rakamlarda sayarken genişlik her karede
     değişiyor ve fiyatın yanındaki "/ay" sağa sola zıplıyor. */
  return (
    <motion.span ref={ref} className={`inline-block tabular-nums ${buyuk}`}>
      {metin}
    </motion.span>
  );
}

/* ⚠️⚠️ #fiyat YÜZEYİ `deep` DEĞİL `panel`: TEK RENK OLAYI DEĞİL, KADEME.
   Sorun sayfada renk azlığı değildi (Statement terrakota, Büyüme krem — iki
   güçlü olay var); sorun DAĞILIM: ikisi de %15-55 arasında sıkışmış, son %45
   (fiyat + SSS + iletişim) tek parça `deep` idi ve bölüm sınırları
   görünmüyordu.
   Yeni renk EKLENMEDİ; zaten tanımlı beş kademeli yüzey rampası
   (deep→bg→panel→raise→elev) kullanıldı — bölüm düzeyinde yalnız ikisi
   kullanılıyordu. `deep`ten `panel`e 15 basamak: bu oturumda 1-2 basamağın
   görünmez, 5-7'nin zar zor seçildiği ölçüldü, 15 net.
   ⚠️ NEDEN TAM BU BÖLÜM: son üçlü içinde sakinleşmesi GEREKMEYEN tek yer
      burası, karar anı. SSS ve iletişim denouement.
   ⚠️ 2026-09-13 SIRASI: güven şeridi (`Guvence`, `bg`) · fiyat (`panel`) ·
      SSS (`deep`) · kapanış kartı (`anlat/Cagri.tsx`, zeminsiz, gövde rengi)
      · İletişim (`bg`). O gün fiyatın önüne şerit, SSS ile İletişim arasına
      kart girdi; kademe mantığı değişmedi.
   ⚠️ Terrakotaya ya da yeni bir renge ÇEVİRME: Statement panelinin gücü
      sayfadaki tek renk olayı olmasından geliyor; ikincisi ikisini de
      zayıflatır.
   ⚠️ Kartlar `bg-panel` idi — bölüm de panel olunca kart/zemin ayrımı
      kalktı, kartlar `bg-raise`e çıkarıldı. */
export function Pricing() {
  const [yillik, setYillik] = useState(false);
  /* ⚠️ MOBİLDE AÇIK OLAN PAKET DETAYLARI. Sunucuda ve ilk render'da BOŞ:
     hidratlama uyuşmazlığı olmasın diye açık/kapalı kararı CSS'e değil duruma
     bağlı ve iki tarafta da aynı başlıyor. Masaüstünde bu durum HİÇ okunmuyor
     (`sm:flex` her zaman açıyor), yani davranış yalnız telefonda var.
     ⚠️ `Set`, tek `string` DEĞİL: iki paketi aynı anda açıp karşılaştırmak
        isteyen kullanıcıyı engellemek için sebep yok. */
  /* ⚠️⚠️ 2026-08-28: TABLO YENİDEN KATLANABİLİR (kullanıcı, PC tasarım
     geri bildirimi sayfa 11): "Tablo küçültülebilir olabilir, isteyen
     tıklayıp incelesin."
     ⚠️ BU, 08-04 KARARININ GERİ ALINMASI. O gün kullanıcı "detaylı
        karşılaştırma sürekli açık kalsın" demişti ve aç-kapa kaldırılmıştı.
        Karar yine kullanıcının; ikisi de kayıtlı.
     ⚠️ KAPALI BAŞLIYOR ama İÇERİK DOM'DA: `hidden` ile gizleniyor, koşullu
        render EDİLMİYOR. Tablo 13 satır × 4 paket karşılaştırma verisi
        (2026-09-14; bu not "15 satır × 6 sütun" diyordu), yani
        sayfanın en yoğun SEO içeriği; DOM'dan çıkarmak onu indekslenemez
        yapardı. Aynı gerekçe fiyat kartlarının katlanmasında da yazılı. */
  const [tabloAcik, setTabloAcik] = useState(false);

  const [acikOzellikler, setAcikOzellikler] = useState<ReadonlySet<string>>(
    () => new Set<string>(),
  );
  const ozellikAcKapa = (ad: string) =>
    setAcikOzellikler((onceki) => {
      const yeni = new Set(onceki);
      if (yeni.has(ad)) yeni.delete(ad);
      else yeni.add(ad);
      return yeni;
    });
  const lift = useHoverLift();
  const reduce = useReducedMotion();

  return (
    <section className="band bg-panel" id="fiyat">
      <div className="wrap">
        <Reveal>
          {/* ⚠️⚠️ TİRE (—) KULLANMA. Metin bir kez kaldırılıp geri istendi ve
              kullanıcı tek şartı bu koydu: "sakın — şunu kullanma". İki cümle
              nokta ile ayrılıyor, kısa çizgi/uzun çizgi hiç geçmiyor.
              ⚠️ SİZ dili: sayfanın geri kalanı (SSS "alırsınız", iletişim
                 "Adınız") sizli. Eski metin senli idi ("ölç/seç/görürsün") ve
                 tek başına ayrı bir sesten geliyor gibi duruyordu. */}
          {/* ⚠️ 2026-09-19 (kullanıcı: "fiyatlandırma başlığı ile paketler
              ortalanmalı"). Başlık ve lede ortalandı; kart ızgarası zaten dört
              sütunun tamamını kullanıyor, yani kartlar için ayrı bir ortalama
              gerekmiyor (paket sayısı 5, `xl:grid-cols-5` ile birebir;
              2026-10-02'de 4'ten 5'e çıktı, giriş basamağı eklendi ve ara
              kırılım `lg:grid-cols-3` o turda geldi).
              ⚠️ Lede `measure-wide` ile sınırlı ve `block`; ortalamak için
                 `mx-auto` ŞART, yalnız `text-center` metni ortalar ama kutuyu
                 solda bırakır.
              ⚠️ Paket sayısı değişirse ızgarayı yeniden ölç. Bu uyarı
                 2026-10-02'de karşılığını buldu: paket 5 oldu ve ızgara
                 `xl:grid-cols-5` yapıldı, yani son kart alt satıra tek başına
                 düşmüyor. 6. paket eklenirse aynı soru yeniden sorulmalı;
                 `test/landing-paket-matrisi.test.js` sütun sayısını kart
                 sayısıyla karşılaştırıyor. */}
          <SectionHead
            className="text-center"
            title="Fiyatlandırma"
            /* ⚠️ YALNIZ BU BÖLÜMDE 15px (varsayılan `text-lead` 17px). Kullanıcı
               "biraz küçült" dedi. Token'ı ya da SectionHead varsayılanını
               değiştirme; bileşeni kullanan her bölüm birden değişir. (Burada
               "yedi bölümde lede basıyor" yazıyordu; 2026-09-13 taramasında
               lede basan çağıranlar yalnız bu bölüm ve sayfada olmayan
               Audiences, `Reveal.tsx` notu.) */
            ledeClass="mx-auto text-[0.9375rem]"
            /* ⚠️⚠️ "Her pakette tüm rakiplerinizi görürsünüz" İDİ VE YANLIŞTI:
               kodda rakip sayısı pakete göre 1/25 (`config/plans.js`). Cümle
               artık bir vaat değil, tabloya yönlendirme; sayıyı tek yerde
               (matriste) tutmak sürüklenme yüzeyini de daraltıyor.
               İKİNCİ CÜMLE 2026-09-14'TE DEĞİŞTİ (ziyaretçi değerlendirmesi):
                  kartlardaki "Ayda 30 AI görünürlük ölçümü" maddesinin BİRİMİ
                  hiçbir yerde yazmıyordu (bir soru mu, bir tarama mı). Eski
                  ikinci cümle, geri almak için: "Takip edilen rakip sayısı ve
                  tarama sıklığı pakete göre değişir." O bilgi kartlarda ve
                  matriste zaten yazılı.
               BİRİM TANIMININ DAYANAĞI:
                  · 1 ölçüm = 1 tarama isteği = 1 hak: `routes/tenants.js:133-143`
                    (`usageGuard(USAGE_OPERATIONS.MANUAL_SCAN)`).
                  · Taramanın kapsamı sorular × tekrar × paketteki motorlar:
                    `services/queue/processors/citationScannerProcessor.js`
                    `motorlariTavanaKes` (:395-415), `tekrarSayisi` (:417-422)
                    ve `scanFn` çağrısı (:610-617).
                  · Otomatik taramalar bu haktan düşmüyor: SCHEDULED_SCAN ayrı
                    kova (`services/billing/usageService.js:183-188`).
               TANIM TEK YERDE, YÖNTEM BÖLÜMÜNDE (2026-09-14 denetimi): lede
                  ilk hâlinde tanımı kısaca yazıyordu, Yöntem'in "1 ölçüm ne
                  demek" maddesi de aynı cümleyle başlıyordu (`Yontem.tsx`).
                  Aynı sayfadaki kelimesi kelimesine iki kopya ziyaretçiye yeni
                  bilgi vermiyordu ve biri değişince öteki eskiyecekti. Tam
                  tanım Yöntem'de kaldı (kurulumdaki ilk ölçüm ve soruları
                  yeniden ürettirmek de orada), lede oraya bağlantı veriyor.
                  BAĞLANTI ŞART, düz "o bölümde yazıyor" yetmez: hero'nun
                  "Fiyatları incele" bağlantısı Yöntem'i atlayıp doğrudan
                  buraya iniyor. Sınıf `Contact.tsx`teki KVKK bağlantısının
                  aynısı; altı çizili, yalnız renkle ayırt edilmiyor.
                  Eski lede, geri almak için: "Ücretsiz ölçün, sonra kapsamınıza
                  göre paket seçin. 1 ölçüm, sorularınızın paketinizdeki bütün
                  yapay zekâlarda bir kez baştan sona taranmasıdır; otomatik
                  taramalar bu haktan düşmez."
               ÖLÇÜLDÜ (2026-09-14, düzeltme turu 2, yerel geliştirme sunucusu):
                  lede 1024, 1280, 1400, 1440, 1512px'te 2 satır, 390px'te 4
                  satır (tanımlı eski hâliyle aynı). "1" ile "ölçümün" arası ve
                  bağlantının iki kelimesi bölünmez boşlukla bağlı: 1440'ta "1"
                  satır sonunda yalnız kalıyordu. Kontrast bölüm zemininde
                  (rgb 35,35,39) metin 10,2:1, bağlantı 14,6:1 ve altı çizili.
                  Bağlantıya tıklayınca Yöntem başlığı görünümün 69px altına
                  iniyor (globals.css `scroll-padding-top`).
               Kart maddesi "Ayda 30 AI görünürlük ölçümü" DEĞİŞMEDİ:
                  `test/landing-paket-merdiveni.test.js:114` onu
                  `Ayda (\d+) AI görünürlük ölçümü` kalıbıyla katalogla
                  karşılaştırıyor. */
            lede={
              <>
                {/* ⚠️⚠️ ÇAPA `#olcum`DAN `#sss`E ÇEVRİLDİ (2026-09-19). "Nasıl
                    ölçüyoruz" bölümü (`Yontem.tsx`) sayfadan kaldırıldı ve bu
                    bağlantı hiçbir yere gitmeyen bir çapaya bakıyordu. "1 ölçüm
                    ne demek" cevabı SSS'ye taşındı, bağlantı oraya gidiyor.
                    ⚠️ Bölünmez boşluklar KORUNDU: "1" satır sonunda yalnız
                       kalıyordu (1440px'te ölçülmüştü) ve bağlantının son iki
                       kelimesi de bölünmemeli. */}
                {/* ⚠️⚠️ 09-20 (PDF çalışması): "İlk cümleden sonrası gereksiz, o
                    cümleler yerine neden her pakette SEO'nun dahil olduğunu
                    açıklayabilirsin."
                    Giden kısım: otomatik taramaların haktan düşmediği + "1
                    ölçüm" tanımına bağlantı. İkisi de kayıp DEĞİL: tanım ve
                    otomatik tarama kuralı SSS'de duruyor (09-19'da oraya
                    taşınmıştı) ve fiyat kartlarının altındaki matris de aynı
                    bilgiyi veriyor.
                    ⚠️ Yeni cümle bir VAAT değil, paket içeriğinin karşılığı:
                       dört paketin dördünde de "Genel SEO çalışması" yazıyor
                       (`lib/paketler.ts`). Bu satırı değiştirirken matrise bak,
                       ayrışmasın. */}
                {"Ücretsiz ölçün, sonra kapsamınıza göre paket seçin. Yapay zekâ görünürlüğü klasik SEO’nun üstüne kurulduğu için her pakette genel SEO çalışması da dahil; ikisini ayrı ayrı satın almanız gerekmiyor."}
              </>
            }
          />
        </Reveal>

        {/* ——— AYLIK / YILLIK ———
            ⚠️⚠️ KAYAN HAPA `-z-10` VERME. Öyle yazılmıştı ve ANAHTAR GÖRÜNMEZ
               OLMUŞTU: negatif z ile beyaz hap, kabın KENDİ arka planının
               (bg-panel, rgb(35,35,39)) ARKASINA düşüyor; seçili etiket de
               beyaz hap için `text-bg` (koyu) olduğundan koyu zemin üstünde
               koyu kalıyordu. Ölçüm: hap zemini beyaz, z-index −10, seçili
               metin rgb(27,27,30) — yani ikisi de vardı, ikisi de
               görünmüyordu. Kullanıcı "olmadı bu güzel değil" dedi.
               Doğrusu: hap normal akışta (z yok), ETİKET `relative z-10` ile
               onun üstüne alınıyor. Mutlak konumlu hap aksi hâlde metni örter.
            ⚠️ İndirim oranı seçeneğin İÇİNDE (referanstaki "save 20%" gibi):
               ayrı satıra yazılınca kimse okumuyor.
            ⚠️ İki durumda İKİ FARKLI vurgu rengi: beyaz hap üstünde #b8481f
               (beyazda 4,9:1), koyu zeminde --color-ac. Tek renk kullanırsan
               durumlardan birinde AA'nın altına düşüyor. */}
        <Reveal className="mt-9 flex justify-center">
          <div
            role="group"
            aria-label="Faturalandırma dönemi"
            className="inline-flex rounded-full border border-line bg-panel p-1"
          >
            {[
              /* ⚠️ 2026-08-28 (kullanıcı, sayfa 11): "'Öde' yerine 'Plan' yaz."
                 Anahtar bir ÖDEME EYLEMİ değil, bir plan seçimi; "öde"
                 kullanıcıyı henüz seçim yaparken ödemeye çağırıyordu. */
              { et: "Aylık plan", v: false, ek: `ilk ${AY_INDIRIM_AY} ay %10 indirim` },
              { et: "Yıllık plan", v: true, ek: "%20 indirim" },
            ].map(({ et, v, ek }) => {
              const secili = yillik === v;
              return (
                <button
                  key={et}
                  type="button"
                  onClick={() => setYillik(v)}
                  aria-pressed={secili}
                  /* ⚠️ `min-h-11` (2026-09-13): masaüstünde tek satırlık seçenek
                     40px ölçüldü (1512px), dokunma hedefi 44px'in altındaydı.
                     Mobilde rozet alt satıra indiği için düğme zaten 56px. */
                  /* ⚠️ 09-20 (PDF: "hover effect ekle"): SEÇİLİ OLMAYAN
                     seçeneğe hafif bir zemin geliyor, böylece anahtarın
                     tıklanabilir olduğu imleçle anlaşılıyor. Seçili olana
                     hover verilmiyor; onun zaten beyaz hapı var ve iki katman
                     üst üste binince hap kirli görünüyor. */
                  className={`relative min-h-11 cursor-pointer rounded-full px-3.5 py-2.5 text-sm font-semibold transition-colors duration-200 sm:px-5 ${
                    secili ? "text-bg" : "text-t2 hover:bg-white/5 hover:text-t1"
                  }`}
                >
                  {secili && (
                    <motion.span
                      layoutId="fiyat-donem"
                      transition={
                        reduce ? { duration: 0 } : { type: "spring", stiffness: 380, damping: 32 }
                      }
                      className="absolute inset-0 rounded-full bg-white shadow-[0_1px_2px_rgba(0,0,0,.35)]"
                    />
                  )}
                  <span className="relative z-10">
                    {et}
                    {/* ⚠️ MOBİLDE ROZET ALT SATIRDA, `block` İLE — bilinçli.
                        390px'te kap 342px, iki butona 167'şer düşüyor;
                        "Aylık öde" + "ilk 3 ay %10 indirim" tek satırda
                        ~249px istiyor. Sınıf yokken satır KENDİLİĞİNDEN
                        kırılıyordu ve "…%10 / indirim" diye ortasından
                        bölünüyordu — kaza gibi duruyordu. Şimdi kırılma
                        etiket ile rozet ARASINDA, ikisi de bütün kalıyor.
                        ⚠️ İki seçenekte de rozet var, yani ikisi de iki satır
                           → butonlar eşit yükseklikte. Birinin rozetini
                           kaldırırsan kayan hap yamuk oturur.
                        ⚠️ `sm:inline` OLMAZSA masaüstünde de alt satıra
                           düşer; oradaki yatay okuma kasıtlı. */}
                    {ek && (
                      <span
                        /* ⚠️ KIRMIZI `--color-neg` (#ff6b6b) DEĞİL, #b63d32.
                           Seçili hapın zemini BEYAZ (`bg-white`, hemen
                           yukarıda); `--color-neg` koyu yüzeyler için
                           kalibre edilmiş ve beyaz üstünde ~2,4:1 veriyor,
                           yani AA'nın çok altı. #b63d32 beyaz üstünde 5,7:1.
                           Zemini değiştirirsen bu rengi YENİDEN ölç. */
                        className={`block text-[0.7rem] sm:ml-1.5 sm:inline sm:text-sm ${
                          secili ? "text-[#b63d32]" : "text-t2"
                        }`}
                      >
                        {ek}
                      </span>
                    )}
                  </span>
                </button>
              );
            })}
          </div>
        </Reveal>
        {/* ⚠️ "KDV HARİÇ" İDİ, "KDV dahil" OLDU VE RAKAMLAR AYNI KALDI —
            yani ₺7.500 artık müşterinin ödediği TOPLAM, net karşılığı
            ₺6.250 (%20 KDV). Alternatif okuma rakamları %20 büyütmekti
            (9.000 / 12.000 / 18.000); kullanıcının seçtiği yuvarlak fiyat
            noktalarını bozmamak için bu yol seçildi.
            ⚠️ ESKİ NOT DÜZELTİLDİ (08-20): burada "katalog bugün ₺2.990/₺9.990
               yazıyor" diyordu; katalog artık ₺10.000/₺15.000/₺20.000 ve
               tutarlar KDV DAHİL, checkout üstüne bir şey eklemiyor. */}
        <Reveal className="mt-3 text-center">
          {/* ⚠️ ÖDEME YÖNTEMİ BURADA, MATRİSTE DEĞİL: her ücretli pakette aynı,
              yani karşılaştırma satırı olsa beş sütunda da ✓ çıkar ve hiçbir
              şey ayırt etmez. Ama Türkiye'de gerçek bir itiraz gidericisi:
              kredi kartı olmayan müşteri banka kartıyla ödeyebiliyor. Kart tipi
              seçimi ödeme adımında (`panel/01-sihirbaz.js`). */}
          <p className="text-sm text-t3">
            {/* ⚠️ 2026-08-28, kullanıcının kendi cümlesi (sayfa 11). Eskisi
                "Kredi kartıyla aylık abonelik, banka kartıyla tek çekim" idi;
                "tek çekim" ne anlama geldiği belirsizdi. Yenisi ödemenin
                OTOMATİK mi ELDE mi olduğunu söylüyor; müşterinin sorduğu şey bu.
                ⚠️ İÇERİK AYNI KALDI: kredi kartı yinelenen abonelik, banka
                   kartı yinelenmeyen. Yalnız anlatım değişti.
                2026-09-14: cümle aynı, yalnız sonuna nokta kondu; altına
                   ikinci satır geldi ve iki satır ayrı cümleler olarak okunmalı. */}
            Fiyatlara KDV dahildir. Kredi kartı ile otomatik, banka kartı ile manuel ödeme.
          </p>
          {/* TAAHHÜT VE İPTAL SATIRI (2026-09-14, ziyaretçi değerlendirmesi):
              koşul yalnız footer'daki /iade bağlantısındaydı ve karar anında
              görünmüyordu.
              DAYANAKLAR:
                · Taahhüt yok, panelden istediğiniz an iptal, ödenen dönemin
                  sonuna kadar kullanım: `landing/src/app/iade/page.tsx:66-86`;
                  panel düğmesi `panel/02-hesap.js:594-603`; iptal cevabı
                  `controllers/billingController.js:258`.
                · Banka kartı = 1 ay peşin, kendiliğinden yenilenmez:
                  `config/plans.js:604-607` (tek çekimde yenileme yok); banka
                  kartı yolu yalnız aylık tek çekim kardeşi
                  (`controllers/billingController.js:88-96`); sihirbaz metni
                  `panel/01-sihirbaz.js:214` ve `:251`.
                · Banka kartında ilk 3 ay indirimi yok: `config/plans.js:657-658`;
                  sihirbaz `panel/01-sihirbaz.js:105-108` ve `:217-219`.
              İNDİRİM YAN CÜMLESİNİ SİLME: kartın büyük rakamı ve notu
                 indirimli tutarı gösteriyor ("İlk 3 ay, sonra ..."). Banka
                 kartını anan cümle bunu söylemezse banka kartıyla ödeyen kişi
                 indirimli tutarı bekler, liste fiyatını öder.
              AYRINTI BURADA DEĞİL: kısmi iade /iade sayfasında yazılı;
                 hatırlatma e-postası ve paket değişikliği SSS'te,
                 `lib/sss.ts` `satin-alma-taahhut-ve-iptal` girdisinde. Burada
                 tekrar etme; iki yerde yazılan koşul zamanla ayrışır.
              DİKKAT, POLİTİKA METNİ KULLANICI KARARI BEKLİYOR (2026-09-14
                 denetimi): "ödediğiniz dönemin sonuna kadar kullanırsınız"
                 cümlesi Pro abonelikte tam doğru değil; günlük otomatik tarama
                 iptalle birlikte haftalığa iniyor, dönem sonunu beklemiyor
                 (kaynak zinciri o SSS girdisinin notunda). SSS cevabı koda göre
                 daraltıldı; bu cümle gevşek olduğu ve politika metni olduğu
                 için dokunulmadı.
              ÖLÇÜLDÜ (2026-09-14): 1024-1512px'te 2 satır, 390px'te 5 satır;
                 `text-t3` bölüm zemininde 5,46:1 (AA). Mobilde kartlar bu satır
                 ve ledenin fazladan satırı yüzünden 128px aşağı indi.
              `mt-1`: üstteki satıra yakın dursun, iki satır tek bilgi bloğu. */}
          <p className="mt-1 text-sm text-t3">
            Taahhüt yok: kredi kartıyla aboneliği panelden istediğiniz an iptal edersiniz, ödediğiniz dönemin sonuna kadar kullanırsınız. Banka kartıyla bir aylık peşin ödenir, kendiliğinden yenilenmez ve ilk 3 ay indirimi uygulanmaz.
          </p>
        </Reveal>

        {/* ——— BEŞ EŞİT KART ———
            ⚠️ 5 sütun yalnız xl'de; altında 2'ye, mobilde 1'e düşüyor.
               1512px'te sütun ~240px — referanstaki Notion kartlarıyla aynı
               bant. Daha dar bir kırılımda 5'te ısrar edersen fiyat taşıyor. */}
        {/* ⚠️⚠️ MOBİLDE YATAY RAY (2026-08-25, kullanıcı isteği: "fiyatlar
            kısmı da soldan sağa kaydırabilsin"). Beş kart alt alta 2.200px =
            3,3 EKRAN yer kaplıyordu; rayda tek ekranda duruyorlar ve paketler
            YAN YANA karşılaştırılabiliyor — fiyat bölümünün asıl işi bu.
            ⚠️ `sm:` VE ÜSTÜ DEĞİŞMEDİ: `sm:grid` ızgarayı geri açıyor, yani
               tablet ve masaüstü eski davranışta.
            ⚠️ Kart genişliği %82: sağdaki kartın kenarı görünüyor, rayın
               kaydırılabilir olduğu kendiliğinden okunuyor.
            ⚠️ `items-stretch` yerine rayda `items-start` GEREKMİYOR: kartlar
               `h-full` taşıyor ve ray `stretch` hizalıyor, yani beş kart eşit
               yükseklikte kalıyor (ızgaradaki davranışın aynısı).
            ⚠️ Negatif marj + iç dolgu: ray ekranın kenarına ulaşıyor ama ilk
               kart `wrap` hizasında başlıyor. */}
        <Reveal
          className="scroll-x -mx-[var(--gutter)] mt-10 flex snap-x snap-mandatory items-stretch gap-4 overscroll-x-contain px-[var(--gutter)] pb-2 sm:mx-0 sm:grid sm:grid-cols-2 sm:overflow-visible sm:px-0 sm:pb-0 lg:grid-cols-3 xl:grid-cols-5"
          stagger={0.07}
        >
          {PAKETLER.map((p, pi) => (
            <RevealItem key={p.ad} className="w-[82%] shrink-0 snap-center sm:w-auto">
              <motion.div
                {...lift}
                /* ⚠️ POPÜLER KARTIN TURUNCU HALKASI KALDIRILDI (2026-09-09
                   kullanıcı: "bunun çevresindeki çizgi olmasın"). Kart artık
                   diğerleriyle AYNI kenarlığı taşıyor; "popüler" ayrımını
                   yalnız sağ üstteki rozet söylüyor. Koşullu sınıf da silindi,
                   iki dalı aynı değeri döndüren ölü bir ternary bırakmamak
                   için. Halka geri istenirse rozetle birlikte düşün: ikisi
                   birden aynı şeyi iki kez söylüyordu. */
                /* ⚠️⚠️ YÜZEY DEĞİŞTİREN HOVER YOK (2026-09-20 kullanıcı:
                   "mouse gelince şu efekt olmamalı"). 09-19'da eklenmişti:
                   imleç kartın üstündeyken kenarlık belirginleşip yüzey bir
                   kademe yükseliyordu (`raise` -> `elev`). Kullanıcı ekran
                   görüntüsüyle gösterip kaldırttı.
                   ⚠️ `useHoverLift`in 3px kaldırması DURUYOR: o hareket bu
                      turda konu edilmedi ve kartların tamamında ortak.
                      Kaldırmak istersen `{...lift}` satırını sil, bu sınıf
                      dizesini değil.
                   ⚠️ Geri istenirse: sınıfın sonuna
                      `transition-[background-color,border-color] duration-200
                      ease-out` ve iki `hover:` sınıfı geri gelir. */
                className="relative flex h-full flex-col rounded-[var(--radius-card)] bg-raise p-5 border border-line"
              >
                {/* ikon — lego merdiveni: kademe büyüdükçe tuğla sayısı artıyor
                    ⚠️ DOSYA ADLARI `plan-lego-*` (eskiden `plan-*`). ADI
                       DEĞİŞTİRMEDEN görseli değiştirirsen SAYFADA ESKİSİ
                       KALIR: Next `_next/image` çıktısını (src, genişlik,
                       kalite) anahtarıyla önbelleğe alıyor, aynı yola yeni
                       dosya koymak onu geçersiz kılmıyor. Bir kez yaşandı —
                       diskteki dosya yeniyken sayfa eskisini gösterdi ve
                       "ham dosyayı" doğrulamak da yanılttı, çünkü ham dosya
                       optimizasyon yolundan geçmiyor. Görsel değişince
                       DOSYA ADINI da değiştir. */}
                <Image
                  src={p.ikon}
                  alt=""
                  aria-hidden
                  width={512}
                  height={512}
                  className="size-14 shrink-0 object-contain"
                  sizes="56px"
                />

                {/* ⚠️⚠️ POPÜLER ROZETİ KARTIN SAĞ ÜSTÜNDE, BAŞLIK SATIRINDA
                    DEĞİL. Başlıkla aynı satırdaydı ve adlar uzayınca
                    (`flex-wrap`) alt satıra düşüyordu: popüler kartın başlık
                    bloğu 81px, diğerlerininki 54px oluyordu ve o kartın
                    fiyatı 28px aşağıda, beş kartın rakamları hizasız
                    kalıyordu (ölçüldü). Mutlak konumda rozet başlığın
                    yüksekliğini hiç etkilemiyor.
                    ⚠️ Kart kabında `relative` VAR, kaldırma — rozet o
                       olmadan sayfaya göre konumlanıp uçar.
                    ⚠️ İkon sol üstte, rozet sağ üstte; ikisi çakışmıyor.

                    ⚠️ BAŞLIK BLOĞU `min-h` İLE SABİT: "SEO + AI SEO Paketi"
                       iki satır, "Deneme" tek satır. Ölçü olmazsa kısa
                       adlı kartlarda fiyat yukarı kayıyor. Ad değiştirirken
                       en uzun ad iki satırı AŞMAMALI, yoksa aynı hizasızlık
                       geri gelir. */}
                {p.populer && (
                  <span className="absolute top-4 right-4 rounded-full bg-mavi px-2 py-0.5 font-mono text-[0.62rem] font-bold tracking-[0.08em] text-white uppercase">
                    Popüler
                  </span>
                )}
                {/* ⚠️⚠️ `min-h` ŞART VE DEĞERİ ÖLÇÜLDÜ. Eski `min-h-[3.4rem]`
                    yalnız BAŞLIK içindi; altına `kitle` satırı girince yetmez
                    oldu ve kaldırdım — sonuç: kartların CTA'ları hizadan çıktı
                    (1440px'te ölçüldü, buton üstleri 740/740/788/766/740).
                    Blok boyları 51/51/99/78/51 px; en yükseği 99, o yüzden
                    6,25rem (100px).
                    ⚠️ Kartların eşit BOYU ızgaranın `items-stretch`inden
                       geliyor ama İÇ HİZA ondan gelmiyor: butonun nerede
                       başladığını üstündeki blokların toplamı belirliyor.
                    ⚠️ Yeni bir paket adı eklersen ya da adı uzatırsan bu
                       değeri YENİDEN ÖLÇ; gözle "yeterli görünüyor" deme. */}
                <div className="mt-4 flex min-h-[6.25rem] flex-col gap-1">
                  <h3 className="text-h4">{p.ad}</h3>
                  {/* ⚠️ 2026-08-28 (kullanıcı, sayfa 11): "Paketlerin altına
                      hangi tür kuruluşlar için uygun olduğunu yazabilirsin
                      (kobi vs)." Metin `paketler.ts`te, kartla tabloda tek
                      kaynak olsun diye.
                      ⚠️ PUNTO 13 YERİNE 14px (2026-09-13, onaylı plan: fiyat
                         kartlarındaki 12-13px metinler). Ölçüldü (390, 1024,
                         1280, 1400, 1512px): dört kartta da tek satır; satır
                         kutusu 20,8'den 20px'e indi (`text-sm` kendi satır
                         yüksekliğini taşıyor, `text-mini` gövdenin 1,6'sını
                         devralıyordu). Başlık bloğu 100px'te kaldı, `min-h`
                         yetiyor. Metni uzatırsan en dar kartta iki satıra
                         çıkıp çıkmadığını yeniden ölç. */}
                  <p className="text-sm text-t3">{p.kitle}</p>
                </div>

                {/* ⚠️ ÜSTÜ ÇİZİLİ LİSTE FİYATI — anahtardaki "%10/%20 indirim"
                    rozetinin karşılığı bu. Kaldırırsan rozet neye göre indirim
                    olduğunu söylemeyen bir iddiaya dönüşür.
                    ⚠️ Rakam DÖNEME GÖRE DEĞİŞMİYOR: liste iki durumda da aynı,
                       değişen ödenen fiyat. Buraya `yillik` sokma.
                    ⚠️ `min-h` boşken de yer tutuyor: Deneme ve Ajans
                       kartlarında çizili fiyat yok, ölçü olmazsa o iki kartın
                       büyük rakamı diğer üçünden yukarıda kalıyor.
                    ⚠️ `aria-hidden` DEĞİL: ekran okuyucu indirimli fiyatı
                       tek başına duyarsa listeyi hiç duymuyor.
                    ⚠️ PUNTO 12 YERİNE 13px, `min-h` 1,05rem YERİNE 1,3rem
                       (2026-09-13). `text-mini` satır yüksekliğini gövdeden
                       (1,6) alıyor, yani dolu satır 20,8px. `min-h` eski
                       değerde kalsaydı çizili fiyatı olmayan Test et ve Ajans
                       kartları bu satırda 4px kısa kalır, büyük rakam hizadan
                       çıkardı. Ölçüldü (beş genişlikte): dört kartta satır
                       20,8px, fiyat satırı ve düğme aynı hizada. */}
                <p className="mt-3 min-h-[1.3rem] text-mini text-t3">
                  {p.ayl !== null && p.ayl > 0 && (
                    <s className="tabular-nums">{TL(p.ayl)}</s>
                  )}
                </p>

                <p className="mt-0.5 flex items-baseline gap-1">
                  <Fiyat ayl={p.ayl} yillik={yillik} />
                  {p.ayl !== null && p.ayl > 0 && <span className="text-xs text-t2">/ay</span>}
                </p>
                {/* ⚠️⚠️ AYLIKTA SÜREYİ BURASI SÖYLÜYOR — "Aylık faturalandırılır"
                    İDİ ve indirim süresiz sanılıyordu. Aylık %10 yalnız ilk
                    3 ay geçerli; büyük rakam ₺6.750 iken alt not sussa kart
                    4. aydan sonra ödenecek fiyatı gizlemiş olur. Üstü çizili
                    ₺7.500 tek başına YETMİYOR: o "eski fiyat" diye okunuyor,
                    "3 ay sonra geri döneceğin fiyat" diye değil.
                    ⚠️ YILLIKTA SÜRE YOK: %20 dönem boyunca geçerli, o yüzden
                       not yıllık toplamı yazıyor. İkisini aynı metne bağlama.
                    ⚠️ PUNTO 12 YERİNE 13px (2026-09-13). Satır kutusu 20,8px
                       oldu; `min-h` de 1,3rem'e eşitlendi ki boş kalan bir dal
                       gelirse hiza yine bozulmasın. Bu iki satır yüzünden
                       düğme 7,2px aşağı indi, dört kartta eşit (ölçüldü). */}
                <p className="mt-1.5 min-h-[1.3rem] text-mini text-t3">
                  {/* ⚠️ 100 TL ALTINDA İNDİRİM NOTU YOK: fiyat sayacı da o
                      eşiğin altında indirim uygulamıyor (yukarıdaki `hedef`
                      notu), dolayısıyla "İlk 3 ay, sonra ₺1/ay" yazmak
                      olmayan bir indirimi ilan etmek olurdu. 1 TL'lik test
                      fiyatında görüldü; gerçek kademeler bu eşiğin çok
                      üstünde, onlarda not aynen duruyor. */}
                  {/* YILLIK TOPLAM YUVARLANIYOR (2026-09-14, ziyaretçi
                      değerlendirmesi). Eskisi `TL(p.ayl * YIL_CARPAN)` idi ve
                      Pro kartında "₺143.990,4" diye küsuratlı çıkıyordu (liste
                      fiyatı 9,6 ile tam sayı vermiyor). Katalog aynı tutarı
                      zaten yuvarlıyor (`config/plans.js:656`,
                      `priceTRY: Math.round(...)`); kart artık onunla aynı
                      sayıyı yazıyor.
                      Büyük rakam aylık karşılığı AYRICA yuvarlıyor (`hedef`);
                         onun 12 katı bu toplamdan birkaç lira sapabilir
                         (2026-09-14'te en büyük fark 2 TL). Fark sayfada
                         yazılmadığı sürece çelişki değil. Toplamı büyük
                         rakamdan türetme: katalog `ayl × YIL_CARPAN` üzerinden
                         yuvarlıyor.
                      Yıllık paket bugün satın alınamıyor (dosya başındaki
                         İNDİRİM MODELİ notu); bu satır yalnız tutarı düzeltir. */}
                  {p.ayl === null
                    ? "Kapsama göre"
                    : p.ayl === 0
                      ? "Ödeme gerekmez"
                      : p.ayl < 100
                        ? "Aylık abonelik"
                        : yillik
                          ? `Yıllık ${TL(Math.round(p.ayl * YIL_CARPAN))}`
                          : `İlk ${AY_INDIRIM_AY} ay, sonra ${TL(p.ayl)}/ay`}
                </p>

                {/* ⚠️⚠️ POPÜLER PAKET BİRİNCİL (MAVİ), DİĞER ÜÇÜ İKİNCİL (2026-09-13,
                    onaylı plan: "tek ana düğme rengi"). Button.tsx'te iki varyant
                    artık gerçekten ayrışıyor: birincil mavi dolgu, ikincil
                    dolgusuz ince halka. Ayrım `variant` ile kuruluyor, sınıf
                    ezmesi GEREKMİYOR. Popüler rozeti de mavi (`bg-mavi`), yani
                    rozet ile düğme aynı renkte.
                    ⚠️ ESKİ HÂL: popüler düğme `!` ezmeleriyle terrakota dolguya
                       boyanıyordu, çünkü o gün `primary` ile `secondary` birebir
                       aynı beyaz gradyanı taşıyordu ve `variant` hiçbir şey
                       değiştirmiyordu. Eski not "rozet ve kart çerçevesiyle aynı
                       renk" diyordu; ikisi de bayattı (rozet maviydi, turuncu
                       kart halkası 2026-09-09'da kalkmıştı).
                    ⚠️ Terrakota artık yalnız vurgu rengi (etiket, çizgi, rozet);
                       bu düğmeyi yeniden boyamadan önce sor. Renk ezmesi bir gün
                       yine gerekirse teknik ders geçerli: `Button` sınıfları düz
                       birleştiriyor, `!` şart (önemsiz yazıldığında kazananı
                       üretilen CSS'teki sıra belirledi ve yazı görünmez oldu). */}
                {/* ⚠️ Teklif satırı butonun HEMEN ÜSTÜNDE: kartın vaadi, tıklama
                    kararının verildiği yerde okunuyor. `text-t1` bilerek —
                    üstündeki fiyat notu `text-t3`, ikisi aynı tonda olursa
                    teklif not gibi okunuyor.

                    ⚠️⚠️ YUVA HER KARTTA AYRILIYOR (`min-h`), yalnız Deneme'de
                       DOLU. Koşullu render denendi ve BUTON HİZASINI BOZDU:
                       ölçüldü, Deneme'nin butonu diğer dördünden 55px aşağı
                       düştü (kartlar grid'de eşit yükseklikte ama butonun yeri
                       ÜSTÜNDEKİ içerikten geliyor, kart yüksekliğinden değil).
                       Aynı desen fiyat notunda da var (`min-h-[1.1rem]`), aynı
                       sebeple.
                    ⚠️ `min-h` İKİ SATIRA GÖRE: kart 1400px'te ~180px genişliğe
                       düşüyor, 14px puntoda satır başına ~25 karakter, cümle 41
                       karakter. Metni uzatırsan üç satıra çıkar ve hiza yine
                       bozulur; uzatmadan önce ÖLÇ. */}
                <p className="mt-4 min-h-[2.4rem] text-sm leading-snug font-medium text-t1">
                  {p.teklif ?? ""}
                </p>

                <Button
                  href={p.cta.href}
                  size="md"
                  variant={p.populer ? "primary" : "secondary"}
                  className="mt-5 w-full"
                >
                  {p.cta.et}
                </Button>

                {/* ⚠️ Bu satır referansın kilit parçası: kademeler ARASINDAKİ
                    farkı okutuyor. Olmadan her kart sıfırdan bir liste gibi
                    okunuyor ve müşteri neyin eklendiğini çıkaramıyor. */}
                {/* ⚠️ EK ŞABLONLA ÜRETİLMİYOR, pakete yazılı. `${ad}'daki` diye
                    üretilince Türkçe ünlü/ünsüz uyumu bozuluyordu:
                    "Ücretsiz'daki" (doğrusu 'deki) ve "üst'daki" (doğrusu
                    'teki). Yeni paket eklerken eki elle doğru yaz. */}
                {/* ⚠️⚠️ MOBİLDE ÖZELLİKLER KATLI (2026-08-24). Ölçüldü
                    (iPhone 13, 390x844): `#fiyat` bölümü 4.826px = 7,3 EKRAN ve
                    bunun 2.899px'i beş kartın özellik listeleri. Telefonda
                    fiyatları karşılaştırmak için yedi ekran kaydırmak gerekiyordu.
                    ⚠️ KATLANAN ŞEY CTA'NIN ALTINDA: ad, fiyat, teklif ve buton
                       her zaman açık; katlanan yalnız DETAY. Yani karar için
                       gereken bilgi görünür kalıyor, dönüşüm butonu YUKARI
                       çıkıyor.
                    ⚠️ İçerik DOM'DA KALIYOR (`display:none`), kaldırılmıyor:
                       arama motoru görmeye devam ediyor ve masaüstünde hiçbir
                       şey değişmiyor (`sm:` ve üstünde her zaman açık).
                    ⚠️ Durum kart bazında: iki paketi aynı anda açıp
                       karşılaştırmak isteyen kullanıcıyı engellememek için
                       `null | ad` yerine SET kullanılıyor. */}
                <button
                  type="button"
                  onClick={() => ozellikAcKapa(p.ad)}
                  aria-expanded={acikOzellikler.has(p.ad)}
                  aria-controls={`fiyat-ozellik-${pi}`}
                  className="mt-4 flex min-h-11 w-full cursor-pointer items-center justify-between gap-2 rounded-lg border border-line px-3 text-[0.9rem] font-semibold text-t1 sm:hidden"
                >
                  {acikOzellikler.has(p.ad) ? "Detayları gizle" : "Neler dahil?"}
                  <span aria-hidden>{acikOzellikler.has(p.ad) ? "−" : "+"}</span>
                </button>

                <div
                  id={`fiyat-ozellik-${pi}`}
                  data-acik={acikOzellikler.has(p.ad) ? "true" : "false"}
                  className="hidden flex-1 flex-col data-[acik=true]:flex sm:flex"
                >
                {/* ⚠️⚠️ MERDİVEN METNİ KALDIRILDI (2026-09-07 kullanıcı kararı:
                    "testteki her şey ya da seo geodaki her şey gibi şeyler
                    olmasın, tam özellikler yazsın hepsinde"). Kartlar artık
                    FARKI değil KAPSAMIN TAMAMINI yazıyor.
                    ⚠️ Bu değişikliğin bir sebebi de kırılganlıktı: bir paket
                       kaldırıldığında merdiven var olmayan bir pakete atıf
                       yapıyordu (canlıda görüldü). Tam liste böyle bir bağ
                       taşımıyor. */}
                <p className="mt-6 text-[0.9rem] font-semibold text-t1">Şunları içerir</p>
                <ul className="mt-3 flex flex-1 flex-col gap-2">
                  {p.ozet.map((f) => (
                    <li
                      key={f}
                      className="flex items-start gap-2 text-[0.9rem] leading-relaxed text-t2"
                    >
                      <span className="mt-[0.55em] size-1 shrink-0 rounded-full bg-t3" aria-hidden />
                      <span>{f}</span>
                    </li>
                  ))}
                  {/* ⚠️⚠️ `yok` ARTIK DİZİ, TEK DİZE DEĞİL (08-14). SEO kartının
                      iki şeyi birden söylemesi gerekiyor (AI ölçümü yok +
                      yapısal sinyal deploy yok) ve ikisini tek cümleye
                      sıkıştırmak ("… ve …") kartın en kritik satırını
                      okunmaz yapıyordu. Deneme kartı da aynı sebeple iki
                      madde taşıyor.
                      ⚠️ Ton `text-t3` ve nokta yarı saydam KALIYOR: bu satırlar
                         uyarı değil kapsam bilgisi; kırmızıya çekmek kartı
                         savunmacı gösterirdi. */}
                  {(p.yok ?? []).map((y) => (
                    <li
                      key={y}
                      className="flex items-start gap-2 text-[0.9rem] leading-relaxed text-t3"
                    >
                      <span
                        className="mt-[0.55em] size-1 shrink-0 rounded-full bg-t3/50"
                        aria-hidden
                      />
                      <span>{y}</span>
                    </li>
                  ))}
                </ul>
                </div>
              </motion.div>
            </RevealItem>
          ))}
        </Reveal>

        {/* ÖLÇÜLEN YAPAY ZEKÂLAR ADIYLA (2026-09-14, ziyaretçi değerlendirmesi):
            kartlar "3 AI motorunda", "4 AI motorunda" diyordu ama hangileri
            olduğu hiçbir yerde yazmıyordu.
            DAYANAKLAR:
              · Test et: açık liste `config/plans.js:211` (gemini, openai,
                ai_mode).
              · SEO + AI SEO Paketi: tavan 4 (`config/plans.js:407`), liste
                öncelik sırasının ilk 4'ü (`services/citation/engines/index.js:83`
                ALL_ENGINES; kesim
                `services/queue/processors/citationScannerProcessor.js`
                `motorlariTavanaKes`, tavanda `slice(0, tavan)`).
              · Pro ve Ajans: kademe tavanı 8, yani hepsi (`config/plans.js:243`,
                `:277`; Pro paketinde motor övergüsü yok, `:432`).
              · Adlar motor dosyalarının `label` alanından
                (`services/citation/engines/*.js`). Copilot'un etiketi
                "Microsoft Copilot (Bing)", burada kısaltıldı.
            BU CÜMLE SESSİZCE ESKİYEBİLİR, NÖBETÇİSİ YOK. Motor ADLARINI
               kilitleyen test yok (`test/motor-sayisi-iddiasi.test.js` ad
               listesini yalnız llms.txt ve outreach dosyalarında arıyor). Üç
               şey bu listeyi değiştirir:
                 1) ALL_ENGINES sırası (temel paket ilk 4'ü alıyor),
                 2) FREE paketinin açık motor listesi,
                 3) CANLI ORTAMIN ANAHTAR DURUMU: `getEnabledEngines`
                    (`services/citation/engines/index.js:101-108`) anahtarı
                    olmayan motoru eliyor ve tavan ELENMİŞ listeden kesiliyor.
                    Örnek: Perplexity anahtarı düşerse temel paketin 4. motoru
                    Google AI Overviews olur, bu cümle yine Perplexity der.
               Katalogda ya da sırada değişiklik yaparsan bu cümleyi de güncelle.
            Ücretsiz pakette Google AI Mode olup temel pakette olmaması bu
               cümleyle görünür oluyor; kullanıcı kararı (2026-09-07, FREE açık
               listesi), yazım hatası değil.
            Aynı liste SSS'te de yazılı: `lib/sss.ts`
               `satin-alma-hangi-yapay-zekalar` girdisi. İki yerden fazlasına
               yazma; biri değişirse öteki de değişmeli.
            Sayı YAZMA: `motor-sayisi-iddiasi` kalıbı ("N motor") bu cümlede
               eşleşmiyor ve sayılar kartlarda ile matriste katalogdan kolluyor.
            Metin JS dizesi olarak yazıldı: kesme işaretleri (Test et'te)
               JSX metninde kaçış istiyor, dize içinde istemiyor.
            ÖLÇÜLDÜ (2026-09-14): 1024-1512px'te 3 satır, 390px'te 6 satır;
               `text-t3` bölüm zemininde 5,46:1 (AA); sayfada yatay taşma yok
               (390, 1024, 1280, 1400, 1440, 1512px). */}
        <Reveal className="mt-8">
          <p className="mx-auto max-w-[46rem] text-center text-sm leading-relaxed text-t3">
            {"Ölçülen yapay zekâlar: Test et'te Gemini, ChatGPT ve Google AI Mode; SEO + AI SEO Paketi'nde Gemini, ChatGPT, Perplexity ve Claude; SEO + AI SEO Paketi Pro ve Ajans Ortaklığı'nda bunlara ek olarak Google AI Overviews, Google AI Mode, Microsoft Copilot ve Grok."}
          </p>
        </Reveal>

        {/* ——— DETAYLI KARŞILAŞTIRMA ———
            ⚠️⚠️ AÇ-KAPA BUTONU VAR VE TABLO KAPALI BAŞLIYOR. Bu not bir tur
               boyunca tersini ("SÜREKLİ AÇIK, aç-kapa butonu YOK") söyledi ve
               kodla çelişti; karar iki kez döndü:
                 · önce açılır bölümdü ("13 satır bölümü iki katına çıkarıyor")
                 · sonra kullanıcı "sürekli açık kalsın" dedi, düğme kaldırıldı
                 · sonra düğme geri geldi (`setTabloAcik`, aşağıda) ve
                   varsayılan KAPALI oldu
               Kararı yine değiştirirsen bu üç satırı da güncelle; bu bölümün
               tekrar eden hatası kodu değiştirip notu bırakmak.
            ⚠️ Tablo 6 sütun ve mobilde sığmıyor: `scroll-x` ile KENDİ İÇİNDE
               yatay kaydırılıyor. Sayfanın geri kalanında yatay taşma
               OLMAMALI; ölçüldü, taşma bu kabın içinde kalıyor. */}
        {/* ⚠️⚠️ MOBİLDE ÖZELLİK SÜTUNU YAPIŞIK (2026-08-25).
            ÖLÇÜLDÜ: tablo 770px, kap 342px — yatay sürüklerken özellik adı
            ekrandan çıkıyor ve geriye yalnız ✓/✗ işaretleri kalıyor, yani
            "hangi özellik" bilgisi kayboluyor. Aynı anda başlık satırı da
            yukarıda kalıp "hangi paket" bilgisini götürüyor.
            İki kilit birden kondu:
              · ilk sütun `sticky left-0` → özellik adı hep ekranda
              · başlık satırı `sticky top-0` → paket adı hep ekranda
            ⚠️ İKİSİNİN DE OPAK ZEMİNİ ŞART. Saydam kalırsa altından kayan
               hücreler yapışık sütunun İÇİNDEN okunuyor (bu turda başka bir
               yapışkan çubukta tam bu hata yapıldı).
            ⚠️ Köşe hücresi (`th` sol üst) İKİ yönde birden yapışık, o yüzden
               `z-20`; ötekiler `z-10`. Aksi hâlde kayarken köşe altta kalıyor.
            ⚠️ Mobilde `min-w` 46rem → 34rem: 6 sütun 770px yerine 544px, yani
               daha az sürükleme. Sütun adları zaten kısa. `sm:` üstünde eski
               genişlik duruyor. */}
        {/* ⚠️ Düğme tablonun ÜSTÜNDE ve tam genişlikte: kapalıyken tablonun
            yerini o tutuyor, yani "burada bir şey var" bilgisi kaybolmuyor.
            ⚠️ `aria-expanded` + `aria-controls`: ekran okuyucu neyin
               açıldığını bilmeli. */}
        <button
          type="button"
          onClick={() => setTabloAcik((a) => !a)}
          aria-expanded={tabloAcik}
          aria-controls="fiyat-karsilastirma"
          className="mt-12 flex min-h-12 w-full cursor-pointer items-center justify-between gap-3 rounded-xl border border-line bg-panel px-4 text-left transition-colors duration-200 hover:border-line-2"
        >
          <span className="flex flex-col">
            <span className="font-semibold text-t1">Paketleri tek tek karşılaştır</span>
            <span className="text-mini text-t3">
              {MATRIS.length} özellik, {SUTUNLAR.length} paket
            </span>
          </span>
          <span aria-hidden className="shrink-0 text-h4 leading-none text-t3">
            {tabloAcik ? "\u2212" : "+"}
          </span>
        </button>

        {/* ⚠️ `id` ve gizleme SARMALAYICIDA, `Reveal`de DEĞİL: `Reveal`
            `id` propunu kabul etmiyor (tsc yakaladı) ve prop eklemek onu
            kullanan yedi yeri birden etkilerdi. */}
        <div id="fiyat-karsilastirma" className={tabloAcik ? "" : "hidden"}>
          <Reveal className="scroll-x mt-4 max-h-[70svh] overscroll-x-contain sm:max-h-none">
            <table className="w-full min-w-[34rem] border-collapse text-left text-sm sm:min-w-[46rem]">
              <thead>
                <tr className="border-b border-line">
                  <th
                    scope="col"
                    className="sticky top-0 left-0 z-20 bg-bg py-3 pr-4 pl-1 font-semibold text-t2 sm:static sm:bg-transparent sm:pl-0"
                  >
                    Özellik
                  </th>
                  {SUTUNLAR.map((c) => (
                    <th
                      key={c}
                      scope="col"
                      className="sticky top-0 z-10 bg-bg px-3 py-3 text-center font-semibold text-t1 sm:static sm:bg-transparent sm:whitespace-nowrap"
                    >
                      {/* ⚠️ MOBİLDE `whitespace-nowrap` YOK ve başlık SARIYOR.
                          Ölçüldü: `nowrap` ile "SEO + AI SEO Paketi" tek
                          satırda 244px istiyor, sütun 116px — yatay kayarken
                          başlık kendi hücresinden TAŞIP komşunun üstüne
                          biniyordu ve ekranda "...apay Zeka Danışmanlığı" diye
                          kesik görünüyordu. Sararak hücrede kalıyor.
                          ⚠️ `sm:` üstünde nowrap GERİ GELİYOR: orada sütun geniş
                             ve tek satır daha derli toplu. */}
                      <span className="mx-auto block max-w-[7rem] leading-tight text-balance sm:max-w-none">
                        {c}
                      </span>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {MATRIS.map((r) => (
                  <tr key={r.ad} className="border-b border-line/60">
                    {/* ⚠️ Satır başlığı MOBİLDE YAPIŞIK, gerekçe thead'de yazılı.
                        ⚠️ `min-w-[8.5rem]`: özellik adları 342px'lik ekranda
                           dört-beş satıra bölünüyordu (ölçüldü, "Yapısal sinyal
                           deploy (schema · llms.txt)" beş satır). Sabit taban
                           genişlik satırları ikiye indiriyor.
                        ⚠️ Zemin OPAK (`bg-bg`): saydam kalırsa altından kayan
                           hücreler adın içinden okunuyor. */}
                    <th
                      scope="row"
                      className="sticky left-0 z-10 min-w-[8.5rem] bg-bg py-3 pr-4 pl-1 font-normal text-t2 sm:static sm:min-w-0 sm:bg-transparent sm:pl-0"
                    >
                      {r.ad}
                    </th>
                    {r.d.map((v, i) => (
                      <td key={SUTUNLAR[i]} className="px-3 py-3 text-center">
                        {typeof v === "string" ? (
                          <span className="text-t2">{v}</span>
                        ) : v ? (
                          <Check className="mx-auto size-4 text-mavi" aria-label="var" />
                        ) : (
                          /* ⚠️ "YOK" GÖSTERGESİ EM DASH İDİ, ÇARPIYA ÇEVRİLDİ (08-07,
                             kullanıcı: "tüm yazılarda — bu olmasın"). Tabloda 25 hücre
                             bu göstergeyi kullanıyordu ve sayfadaki em dash'lerin
                             tamamı buradan geliyordu.
                             ⚠️ Renk `text-t3` KALDI: çarpı "kötü" diye bağırmasın, var
                                olan ✓ ile aynı sakinlikte dursun. `aria-label` zaten
                                "yok" diyor, ekran okuyucu için değişen bir şey yok. */
                          <span className="text-t3" aria-label="yok">
                            ✕
                          </span>
                        )}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </Reveal>
        </div>
      </div>
    </section>
  );
}
