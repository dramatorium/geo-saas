# MOBİL İÇERİK · YENİDEN TASARIM PLANI

Tarih: 2026-10-04 · Durum: **PLAN**
Kaynak: `gorseller/06-mobil-uclu.png`, `gorseller/05-mobil-formlar.png`

---

## 0 · DÜRÜST DURUM: KABUK OTURDU, İÇERİK OTURMADI

Kabuk turu bitti (bkz. `MOBIL-KABUK-PLANI.md`): üst çubuk yok, tek başlık
satırı, dört bölüm + ortada yuvarlak düğme, çekmeceler. **Kabuk referansla
örtüşüyor.**

**Kartların İÇİ örtüşmüyor.** Sayıldı:

| | Bizde | Referansın mobilinde |
|---|---|---|
| Kart | **130** | ~3-4 / ekran |
| Tablo | **12** (7'si ana ekranlarda) | **0** |
| İlerleme çubuğu | **2** | neredeyse her kartta |
| Yuvarlak ikon kutulu liste satırı | 0 | ana kalıp |

Yani içerik hâlâ **masaüstü düzeninin küçültülmüş hâli**: tablo başlıkları,
ince ayraçlar, yan yana sütunlar. Referansın mobilinde bilgi **satır** ve
**kart** olarak duruyor, tablo olarak değil.

---

## 1 · MOBİL İÇERİK DİLİ (yedi bileşen)

Referanstan çıkarılan kalıplar. Hepsi tek bir dil kurar; her ekran bunlardan
birleşir, kendi özel düzenini kurmaz.

### M1 · Kart
```
┌──────────────────────────────┐
│ Budget overview           ⟨›⟩│  başlık solda, sağda yuvarlak gidiş
│ ──────────────────────────── │
│ (içerik)                     │
└──────────────────────────────┘
```
- Beyaz, köşe 18, dolgu 16, **gölge** (telefonda çerçeve değil)
- Başlık 15px/700; sağda **yuvarlak `›` düğmesi** ya da `Tümü ›`
- ⚠️ Bizde bugün `card-h` + alt başlık + `seeall` metin bağlantısı var;
  telefonda alt başlık düşüyor, bağlantı yuvarlak düğmeye dönüyor

### M2 · Üçlü ölçü satırı
```
Budgeted    Spent      Left
$3 500      $1 400     $2 100
```
- Üç eşit sütun; etiket 11px soluk ÜSTTE, değer 15px/700 ALTTA
- ⚠️ Bizde aynı bilgi tabloda yan yana; telefonda sığmıyor

### M3 · İlerleme çubuğu + durum satırı
```
████████░░░░░░░░░░░░░░░░░░░░░░
✓ You are on track!
```
- Yükseklik 8px, tamamen yuvarlak, ray + dolgu
- Altında **ikonlu durum cümlesi**
- ⚠️ Bizde iki tane var ve ikisi de ince

### M4 · Liste satırı (TABLONUN YERİNE GEÇEN KALIP)
```
◍  Fruits & Vegetables          −$100 ●
   Groceries                   Account
```
- Solda **yuvarlak ikon kutusu 36px** + iki satır (ad 13.5/650, alt 11.5 soluk)
- Sağda iki satır (değer 13.5/700, alt 11.5 soluk), sağa yaslı
- ⚠️⚠️ **YEDİ TABLO BUNA DÖNÜŞECEK**: portföy · rakipler · SEO sayfa denetimi
  · SEO teknik · içerik fırsatları · faturalandırma geçmişi · kredi defteri
  (kredi defteri masaüstünde tablo KALIYOR, telefonda satır olacak)

### M5 · Yüzdeli çubuk listesi
```
20% Groceries                     ↗
████████████████████████░░░░░░
Spent $583 of $610
```
- Yüzde + ad aynı satırda, sağda trend işareti
- Altında kalın renkli çubuk, altında açıklama
- ⚠️ Bizdeki pay listeleri (`#visMotorSov`, `#compSov`, `#sovBody`) bu kalıba
  birebir uyuyor

### M6 · Segmented control
```
┌────────────────────────────┐
│ ⟨ Categories ⟩   Nature    │
└────────────────────────────┘
```
- Tek kapsül kap, seçili olan dolgulu beyaz + gölge
- ⚠️ Bizde `.seg` var ama telefonda referansınki gibi değil

### M7 · Özet cümlesi
```
$89 spent in 31 transaction   ⟨−$3 | 3.4% ↗⟩
$91 spent in 20 transaction in Nov 13
```
- Sayılar cümlenin içinde RENKLİ, sonunda değişim rozeti
- Altında soluk kıyas satırı
- ⚠️ Rozet (`.delta`) ve kıyas satırı (`#actKiyas`) zaten var; eksik olan
  sayıların cümle içinde renklenmesi

---

## 2 · EKRAN EKRAN NE OLACAK

| Ekran | Bugün | Olacak |
|---|---|---|
| Genel Bakış | renkli blok + ölçü şeridi + kartlar | ✅ kabuk bitti; kartlar M1, grafik M7 |
| AI Görünürlük | 5 kart, pay listeleri | M5 (pay) + M7 (grafik) + M4 (sorgular) |
| Rakipler | 1 tablo + 3 kart | M4 + M5 |
| SEO | 2 tablo | M4 ×2 |
| İçerik | 1 tablo + onay listesi | M4 (fırsatlar); onay listesi zaten uygun |
| Rapor | kilitli bölümler | M1 + M4 |
| Faturalandırma | plan + kredi + 1 tablo | M2 (kullanım) + M3 (kota) + M4 (geçmiş) |
| Portföy | 1 tablo | M4 |
| Kurulum / Ayarlar | form kartları | M1 + etiket→değer→`›` satırı (mobil form referansı) |

---

## 3 · ÖLÇÜ BÜTÇESİ (telefon)

| | Bugün | Hedef |
|---|---|---|
| Kart köşe | 20 | 18 |
| Kart dolgu | 18-22 | 16 |
| Kart arası | 14 | 12 |
| Kart kenarı | çerçeve | **gölge** |
| Başlık | 15/700 + alt başlık | 15/700, alt başlık yok |
| Liste satırı | tablo hücresi | 56px, ikon 36px |
| İlerleme çubuğu | 4-6px | **8px, yuvarlak** |

---

## 4 · KURALLAR (bu tur boyunca)

1. **Masaüstü DEĞİŞMİYOR.** Her kural `@media (max-width:672px)` içinde;
   tablolar masaüstünde tablo kalıyor.
2. **Tablo silinmiyor, telefonda gizleniyor.** Satır kalıbı aynı veriden
   ÜRETİLİYOR (aynı bağlayıcı), ikinci bir veri yolu açılmıyor.
3. **Hiçbir sütun kaybolmuyor.** Tablo dört sütunsa satırda dört parça var
   (sol üst/alt, sağ üst/alt). Sığmayan sütun varsa o satırda ÜÇÜNCÜ satır
   olur, sessizce düşmez.
4. **Uydurma görsel yok:** ilerleme çubuğu ancak gerçek bir oran varsa
   çizilir; yüzde yoksa çubuk da yok.
5. Her tur sonunda iPhone 17 simülatöründe ölçüm + `doc == vp`.

---

## 5 · SIRA

1. ✅ **M1 kart + M4 liste satırı** (CSS dili + ortak yazıcı yardımcısı) — 10-04.
   `tabloSatirlari` / `tabloyuSatirlaraCevir` / `tabloListeleriniKur`
   (`panel/05-genel-bakis.js`) + `@media (max-width:672px)` blokları
   (`public/app.html`). Her `.tblwrap` kardeşine bir `.m-liste` yazılıyor,
   `tbody` üzerinde `MutationObserver` var (bağlayıcı yeniden yazınca
   satırlar da tazeleniyor).
   **Simülatörde ölçüldü (iPhone 17, Rakipler):** eylem ayrı sütuna
   alınınca liste yüksekliği **394px → 237px**, üç satır ekrana sığdı,
   `doc == vp == 402` (yatay taşma yok).
   ⚠️ İlk yazımda eylem `grid-column:2 / -1` ile ÜÇÜNCÜ satıra düşüyordu ve
   her satır üç satır yüksekliğindeydi; dört sütunlu şebeke yalnız eylemi
   olan satırda (`.m-satir-eylem`) açılıyor, yoksa eylemsiz satırların
   sağında 11px boş sütun arası kalırdı.
2. ✅ **Altı tablonun telefonda M4'e geçişi** — 10-04. Dönüşüm tek
   yardımcıdan geçtiği için tabloların kendisine dokunulmadı; yapılan iş
   **sütun eşlemelerini tek tek gözden geçirmek** oldu.
   - Genel kural ("son veri sütunu satırın baş değeridir") dört tabloda
     doğru: `billPayments`, `compBeat`, `seoSerp`, `contentOpps`.
   - İkisinde anlamsız satır üretiyordu ve `MOBIL_SUTUN_SIRASI` ile elle
     sıra verildi:
     `pfRows` baş değer olarak "Yayın" rozetini seçiyordu (satırın en büyük
     sayısı görünürlük skoru olduğu hâlde); `seoRakip` "Kırık link"i
     seçiyordu (rakip karşılaştırmasının baş sayısı ortalama sıra).
   - **08-29'daki kart düzeneği kaldırıldı** (CSS + `tabloEtiketleriniYaz`
     damgalayıcısı + gözlemcisi). `.tblwrap` telefonda komple gizlenince o
     düzenek ulaşılamaz olmuştu; bırakılsaydı ölü bir düzeneği besleyen
     canlı bir `MutationObserver` kalırdı.
   - Portföy satırında ölçülen üç kusur düzeltildi: iki düğmeli eylem
     hücresi kendi satırına indi (ad kırpılıyordu), kimlik bloğunun altı
     boş bırakıldı (`null` yuva), etiket tekrarı yutuldu ("Yayın Yayında"
     → "Yayında").
   - Davranışsal nöbetçi: `test/panel-mobil-satir-uretimi.test.js`
     (gerçek yazıcı + panelin kendi tablo markup'ı).
3. ✅ **M5 pay listeleri** — 10-04. Telefonda satır iki katlı: yüzde (büyük)
   + ad aynı hizada, sağda "▲ önde", ALTINDA tam genişlikte çubuk.
   - Ölçüldü (iPhone 17): çubuk **59px → 302px**, uzun rakip alan adı artık
     kırpılmıyor. Masaüstü şebekesi `118px | 1fr | 60px` ve telefonda kart içi
     genişlik 335 CSS px; sabit sütunlar artı boşluklar 202px alıyordu.
   - Dört yüzeyde kopyalanan satır dizesi tek yazıcıda toplandı
     (`sovSatiriHtml`): `sovBody`, `visMotorSov`, `compSov`, `engBarHtml`.
     "▲ önde" `.sv` içindeki `<small>`tan çıkıp kendi öğesine taşındı,
     yoksa telefonda satırın sağ ucuna gidemiyordu.
   - ⚠️ Çubuk tabanı (`enAz`) çağıranın kararı: motor çubuklarında %3 vardı
     ve kaldı, rakip paylarında yoktu ve eklenmedi (sıfır skoru sıfırdan
     büyük göstermemek için).
   - ⚠️ SIRA TUZAĞI YEDİNCİ KEZ: telefon kuralı önce M4 bloğunun yanına
     konmuştu ve hiç çalışmadı; temel `.sovrow` tanımı ~900 satır sonra
     geliyor ve aynı özgüllükte sonra gelen kazanıyor.
4. ✅ **M2 + M3 Faturalandırma ve kota yüzeyleri** — 10-05.
   - **M2:** kredi ayar satırı (`.ka-satir`) telefonda dört sütundan ikiye
     indi. Ölçüldü (iPhone 17): dört sütun 300px'lik satırda 1fr başına 55px
     düşürüyor ama `1fr` = `minmax(auto,1fr)` ve sütun en-az içeriğinin
     altına inmiyor; ölçülen genişlik 123px kaldı, dördü kabı aşıp
     kırpılıyordu. İki sütunda `scrollWidth == clientWidth` (250 = 250).
     Panelin diğer altı ölçü şebekesinde (`kpis`, `psum`, `eng-grid`,
     `funnel`, `comp`, `chan`) mobil karşılık zaten vardı; eksik olan tek
     şebeke buydu.
   - **M3:** ilerleme çubukları telefonda 8px ve tamamen yuvarlak.
     ⚠️ İlk yazım ÖLÜ KURALDI: `.okp .bar, .okp .track` yazılmıştı ve
     panelde o sınıfları taşıyan hiçbir düğüm yok. Gerçek üçlü: `.aprog`
     (zaten 8px), `.sd-bar` (4px), `.tr-bar` (5px).
   - ⚠️ Kredi kartının `.kv-alt` bloğu zaten M2 kalıbında (etiket üstte,
     değer altta) ve dokunulmadı.
   - ⚠️ Referansın "✓ You are on track!" durum cümlesi EKLENMEDİ: elimizde o
     cümleyi kuracak bir ölçüm yok, yazılsaydı uydurma olurdu.
5. ⛔ **M6 segmented control — UYGULANMADI, GEREKÇELİ.** 10-05 ölçümü:
   telefonda `.seg` HİÇ çizilmiyor. İki örneğinin ikisi de (`#ovSeg`,
   `#visSeg`) `.greet-actions` içinde ve o blok ≤672px'te gizli; dönem
   seçimi mobil kabuk turunda üst çubuktaki çipe ve alt sayfaya taşınmıştı.
   Ekran içi alt sekmeler de referansın tek-kapsül kalıbında değil, ölçülmüş
   bir kararla üç sütunlu ızgara (sekiz sekme yatay kaydırmada ikisi
   görünüyordu).
   - Masaüstünde `.seg` zaten referans kalıbında: kapsül kap, seçili olan
     dolgulu beyaz + gölge.
   - Bu turda bulunan gerçek kusur: `.billtoggle` kuralının markup'ı yok
     (yıllık paket kaldırılınca düğme de kaldırılmıştı). Silinmedi, çünkü
     markup "yıllık paket gerçekten eklenirse anahtar da geri gelir" diyor;
     kuralın başına ölü-kod sanılmaması için not düşüldü.
6. ✅ **M7 grafik özet cümlesi** — 10-05. Kıyas satırındaki sayılar artık
   cümlenin içinde vurgulu ("**3** hafta önce **%48** ölçülmüştü"); satırın
   tamamı soluk olunca okuyan göz sayıyı aramak zorunda kalıyordu.
   - ⚠️ YÖN RENGİ KULLANILMADI (yeşil/kırmızı): bu satır yön değil TABAN
     söylüyor, yani "neye göre değişti". Yön zaten rozette.
   - ⚠️ Satır `textContent`ten `innerHTML`e çevrildi; basılan iki değer de
     sayı ve `Number()` ile zorlanıyor. Buraya bir gün metin eklenirse
     `esc()` şart; bir nöbetçi o günü kolluyor.
7. ✅ **Nöbetçiler** — 10-04/05, `test/panel-mobil-uyum.test.js` ve
   `test/panel-mobil-satir-uretimi.test.js`:
   masaüstü tablosu duruyor mu · satırda sütun kaybı var mı · artan sütun
   başlık etiketini taşıyor mu · eylem ayrı yuvada mı · uydurma ikon var mı ·
   özel sütun sırası gerçek tabloyla uyuşuyor mu · gözlemci kurulu mu ·
   08-29 kart düzeneği geri geldi mi · M5/M2/M3 kuralları temel tanımdan
   sonra mı · M3 kuralı gerçekten kullanılan bir sınıfı mı hedefliyor.
   ⚠️ `doc == vp` iddiası nöbetçiye YAZILMADI: dosya taraması yatay taşmayı
   göremez, o ölçüm simülatörde yapılıyor (her turda `doc=402 vp=402`).


---

## 6 · BİTİŞ TARAMASI (10-05, iPhone 17)

Yedi adım bittikten sonra 15 ekranın hepsi sırayla açılıp
`documentElement.scrollWidth` ile `clientWidth` karşılaştırıldı.

**Üç bulgu, biri gerçek sayfa taşması:**

1. **SEO ekranı 409px (vp 402).** `1fr` tuzağı: `1fr` = `minmax(auto,1fr)`
   ve sütun kendi en-az içeriğinin altına inmiyor. `.subnav-item` temel
   kuraldan `white-space:nowrap` miras alıyor, "Teknik & Sıralama" tek
   satırda 101 CSS px istiyor, sütuna 90 düşüyordu. Düzeltme
   `minmax(0,1fr)` + `white-space:normal`, **ikisi birlikte**.
2. **Profil eylem satırı 4px kırpılıyordu** (239 isteniyor, 237 var);
   `flex-wrap:wrap` eklendi.
3. **Genel Bakış `.col` taşması gerçek değil:** oradaki `.kpis` bilerek
   yatay kaydırmalı şerit (E3).

**Sonuç: 15 ekranın 15'inde `doc == vp == 402`.**

⚠️ `1fr` tuzağı bu turda ÜÇ ayrı yerde çıktı (`.subnav`, `.ka-satir`,
`.kpis`). Yeni bir telefon ızgarası yazarken düz `1fr` KULLANMA; bir
nöbetçi üçünü de `minmax(0,1fr)` yazımına kilitliyor.

⚠️ Ölçüm koşumu tuzağı: Safari koşum betiğini önbellekten servis ediyor ve
`?v=` yalnız HTML'e uygulanıyordu; bir tur eski ekranın görüntüsü alınıp
"değişiklik uygulanmadı" sanıldı. Koşum kurucusu artık betiğe de damga basıyor.
