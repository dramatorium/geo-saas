# MOBİL PANEL · iOS GRUPLANMIŞ LİSTE DİLİ (2026-10-05)

**Kullanıcı kararı:** "mobil paneli de modernize et layout" → sunulan dört
yönden **iOS yerel uygulama dili** seçildi: büyük başlık, bölüm etiketleri,
kart yerine **gruplanmış liste bloğu**.

---

## 0 · ÖNCE ÖLÇÜLDÜ (iPhone 17, 402×714)

Ortada düzeltilecek bir kusur YOKTU; sayılar sağlıklıydı:

| Ölçü | Değer |
|---|---|
| hero | 87px |
| ilk ölçü kartı | y=125 |
| grafik kartı | 268px |
| sayfa boyu | 2086px (2,9 ekran) |
| yatay taşma | yok (`doc == vp == 402`) |

Yani bu tur bir **yön kararı**, bir onarım değil. Ölçüm, "mevcut düzen bozuk"
diye yanlış bir gerekçe yazmamak için kayda geçiyor.

---

## 1 · DİLİN ÜÇ PARÇASI

### A · Büyük başlık
Ekran adı telefonda yeniden görünür ve **büyük** (iOS large title).

⚠️ **BU, 08-31 KARARINI TERSİNE ÇEVİRİYOR.** O gün başlık telefonda
gizlenmişti, gerekçesi ölçülmüştü: "alt gezinme çubuğu açık bölümü zaten
vurguluyor, hemen üstünde 44 piksellik bir başlık aynı şeyi ikinci kez
söylüyor". Gerekçe hâlâ doğru ama **iOS'un kendi kuralı bunun tersi**: yerel
uygulamalarda sekme çubuğu ekranı adlandırsa da büyük başlık durur, çünkü
başlık kaydırmayla küçülüp çubuğa dönüşen bir **konum göstergesi**. Kullanıcı
bu dili seçtiği için karar bilerek çevrildi; alt yazı (ne ölçtüğümüz + aktif
site) başlığın altında kalıyor.

### B · Bölüm etiketi
Her kartın başlığı (`.card-h .t`) telefonda **grubun DIŞINDA**, küçük,
büyük harfli ve soluk bir bölüm etiketine dönüşüyor.

⚠️ Yeni markup YOK: etiket zaten orada duran başlıktan geliyor. İkinci bir
başlık yazmak, aynı metni iki yerde bakımı gereken bir şeye çevirirdi.

### C · Gruplanmış blok
Kartın gövdesi yuvarlak köşeli, `--card` zeminli tek bir blok; satırlar
**içeriden başlayan saç teli** ayraçlarla bölünüyor (iOS'ta ayraç metin
hizasından başlar, kenardan değil).

⚠️ Kartın kendi çerçevesi/gölgesi/dolgusu telefonda kalkıyor: iki katmanlı
bir yüzey (kart + içindeki blok) iOS dilinde yok.

---

## 2 · ÖLÇÜ KARTLARI SATIRA DÖNÜYOR

`.kpi` kartı telefonda satır oluyor: `[ikon] Etiket ....... Değer Δ`

- Dönüşüm **CSS ile**, markup'a dokunulmadan: `.top` `display:contents` ile
  çözülüyor, `.lbl` ve `.ic` doğrudan satırın şebekesine giriyor.
- ⚠️ **SPARKLINE TELEFONDA GİZLİ**: 96px'lik bir çizgi satırda değerle
  yarışıyor ve iOS liste satırlarında grafik yok. Delta rozeti KALIYOR,
  çünkü o bir sayı, süs değil.

⚠️⚠️ **BU, E3 YATAY ŞERİT KARARINI DEĞİŞTİRİYOR.** Ölçü kartları telefonda
yatay kaydırmalı bir şeritti (`display:flex` + `scroll-snap`, renkli bloğun
kenarına binen kartlar). Gruplanmış liste onun yerine geçiyor: üç ölçü artık
AYNI ANDA görünüyor, kaydırma gerekmiyor. Şeridin kazancı "kartlar renkli
bloğa biniyor" idi; iOS dilinde o bindirme yok.

---

## 3 · KURALLAR

1. **Masaüstü DEĞİŞMİYOR**: bütün kurallar `@media (max-width:672px)` içinde.
2. **Markup değişmiyor**: dönüşüm sunum katmanında. Binder'lara dokunulmuyor.
3. **Uydurma veri yok**: boş değer boş kalıyor, satır yine de duruyor.
4. **Mobil kabuk duruyor**: alt sekme çubuğu, yuvarlak düğme, üst çubuk
   çipleri ve alt sayfa aynen kalıyor.

---

## 4 · SIRA

1. Genel Bakış (ölçü satırları + grafik + aksiyonlar) — **ilk**
2. Doğrulama (iPhone 17 + dar telefon), sonra öteki ekranlara yayma
3. Nöbetçi: masaüstü kart dili duruyor mu, satır dönüşümü markup'sız mı
