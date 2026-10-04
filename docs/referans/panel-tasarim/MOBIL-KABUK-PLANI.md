# MOBİL KABUK · YENİDEN TASARIM PLANI

Tarih: 2026-10-04 · Durum: **UYGULANDI** (1-5. maddeler). Ölçüm: ilk veri 378 → **192**, görünen içerik 273 → **434**.
Kaynak: `gorseller/06-mobil-uclu.png`, `gorseller/05-mobil-formlar.png` + iPhone 17
simülatöründe alınan ölçümler.

---

## 1 · BUGÜN NE VAR (ölçüldü, iPhone 17, görüntü 402×714)

```
┌──────────────────────────────┐ 0
│ ÜST ÇUBUK  logo · tema zil kişi│ 44
├──────────────────────────────┤ 44
│ HERO                          │
│  alt yazı                     │ 138
│  [Günlük|Haftalık|Aylık] [Dışa]│
├──────────────────────────────┤ 182
│ ALT SEKME ŞERİDİ              │
│  3 sütun × 3 sıra, 8 sekme    │ 146
├──────────────────────────────┤ 329
│  (aralık 24)                  │
├──────────────────────────────┤ 353  ← İLK VERİ BURADA
│                               │
│  içerik                       │ 273 görünen
│                               │
├──────────────────────────────┤ 626
│ ALT ÇUBUK 8 bölüm + güvenli alan│ 88
└──────────────────────────────┘ 714
```

**Veri görünmeden 353px, ekranın %49'u.** Görünen içerik 273px.

### Teşhis: telefonda DÖRT gezinme yüzeyi var

| Yüzey | Ne söylüyor | Maliyet |
|---|---|---|
| Üst çubuk | marka + tema + bildirim + hesap | 44 |
| Alt çubuk | hangi bölümdeyim | 54 + güvenli alan |
| Alt sekme şeridi | bölümün hangi alt ekranı | 146 |
| Hero eylem şeridi | dönem + ekran eylemleri | 58 |

Referansın mobilinde **İKİ** yüzey var: alt çubuk (4 öğe + yuvarlak düğme) ve
ekran içi segmented control (2 öğe). Fark burada; kalan her şey sonuç.

⚠️ **ÜST ÇUBUK ALT ÇUBUĞU TEKRARLIYOR.** İkisi de "neredesin" sorusuna
çalışıyor; üstteki marka dışında bilgi taşımıyor ve üç kontrol (tema, zil,
hesap) referansın mobilinde hiç yok.

---

## 2 · NE OLACAK

> **Kullanıcı kararı (10-04): "üst çubuk olmayacak, her şey tamamen bu olacak."**
> Üst çubuk telefonda TAMAMEN gidiyor. Referansın üç ekranında da tek bir
> başlık satırı var ve o satır her ekranda aynı: solda avatar + iki satır,
> sağda dönem kapsülü. Başka hiçbir çubuk yok.

### 2.1 · Başlık satırı — referansın birebir karşılığı

```
┌──────────────────────────────┐
│ ⬤  lagantyapi.com    ‹ Haftalık ›│  52px
│    izlenen site                 │
└──────────────────────────────┘
```

Üç dokunma hedefi, hepsi ≥44px:

| Hedef | Açılan | İçinde |
|---|---|---|
| **Avatar** (sol, yuvarlak) | hesap çekmecesi | **Bu ekran:** ekranın eylemleri (Dışa Aktar, Rapor paylaş…) · **Hesap:** Profil, Ayarlar, Faturalandırma, Rehber, Bildirimler, Tema, Çıkış |
| **Ad + alt satır** | site çekmecesi | site listesi + "Yeni site ekle" |
| **Dönem kapsülü** (sağ) | dönem çekmecesi | Günlük / Haftalık / Aylık |

⚠️⚠️ **ÜST ÇUBUĞUN TAŞIDIĞI HİÇBİR ŞEY KAYBOLMUYOR**, hepsi avatarın
çekmecesine giriyor: marka (telefonda gereksiz, referansta da yok), tema,
bildirim (okunmamış sayısı **avatarın rozetinde**), profil menüsü ve çıkış.
⚠️⚠️ **EKRAN EYLEMLERİ DE ORAYA.** Referansın mobil ekranlarında sayfa
düzeyinde eylem düğmesi YOK; tek eylem yuvarlak düğme ve kart içindeki
"Show all ›" bağlantıları. Bizdeki "Dışa Aktar" ve "Rapor paylaş" gerçek
özellikler, silinemez; çekmecenin "Bu ekran" bölümüne giriyorlar. Böylece
hero'daki 58px'lik eylem şeridi telefonda tamamen kalkıyor.
⚠️ Alt satır ekranın adını değil **"izlenen site"** gibi sabit bir
niteleyiciyi taşıyor (referansta "Current budget"). Ekranın adını alt çubuk
söylüyor.

### 2.2 · Alt sekmeler

- **4 ve üstü sekme** (Görünürlük 8, Studio 4, Rehber 5, Yönetim 4):
  tek satır çip + çekmece → `Motorlar ▾   1 / 8`, 44px
- **3 ve altı** (SEO, İçerik, Ayarlar): referanstaki gibi **kart içi
  segmented control** (`Categories | Nature`), sayfa düzeyinde şerit yok

⚠️ **KAYDIRMA DEĞİL, ÇEKMECE.** 08-29'da yatay kaydırma ölçülüp elenmişti:
sekiz sekmeden ikisi görünüyor, kalanının VAR OLDUĞU hiç belli olmuyordu.
Çipte aktif sekmenin adı her zaman yazılı, sayaç kaçının olduğunu söylüyor.

### 2.3 · Genel Bakış: renkli blok (yapıldı, başlık satırına uyarlanacak)

Renkli blok artık üst çubukla değil, **başlık satırıyla** birleşiyor:

```
┌──────────────────────────────┐
│ ⬤ lagantyapi.com  ‹ Haftalık ›│
│   izlenen site                │   renkli blok
│                               │
│ 38%                           │
│ görünürlük                    │
├───┬──────────────────────────┤
│   │ ölçü şeridi (alt kenara binen)│
└───┴──────────────────────────┘
```

### 2.4 · Ortak bileşen: alttan çekmece (`.cek`)

Dört yerde aynı bileşen: hesap · site · dönem · alt sekmeler. Tek kural
seti, tek erişilebilirlik işi (odak tuzağı, Escape, `aria-modal`, perde),
hareket azaltmada animasyonsuz.

---

## 3 · ÖLÇÜ BÜTÇESİ

```
┌──────────────────────────────┐ 0
│ BAŞLIK SATIRI  avatar·ad·dönem│ 52
├──────────────────────────────┤ 52
│ ALT SEKME ÇİPİ (4+ sekmede)  │ 44
├──────────────────────────────┤ 96
│  (aralık 14)                 │
├──────────────────────────────┤ 110  ← İLK VERİ
│  içerik                      │ 516 görünen
├──────────────────────────────┤ 626
│ ALT ÇUBUK + güvenli alan     │ 88
└──────────────────────────────┘ 714
```

**353 → 110.** Görünen içerik 273 → 516, **%89 artış**.
Üç ve altı sekmeli ekranlarda çip de yok: **ilk veri 66px'de**.

---

## 4 · DOKUNULMAYACAKLAR (ölçülmüş kararlar)

1. **Alt çubukta sekiz bölüm, yatay kayıyor** (08-29 kullanıcı kararı:
   "tüm kısımlar alttaki şeylerde olsun"). Dörde indirilmiyor.
2. **Hamburger ve çekmece telefonda gizli** (aynı karar).
3. **`--tap` 44px** her dokunma hedefinde.
4. **Plan kilidi** (`navKilidiniUygula`) yeni yüzeyleri de kapsamalı: alt
   sekme çekmecesi **beşinci** yüzey olacak.
5. **Hiçbir yol kapanmıyor:** bugün telefondan ulaşılabilen her ekran yarın da
   ulaşılabilir olacak; avatarın çekmecesi bunun kasası.

### ✅ Alt çubuk da referansa geçti (10-04, kullanıcı: "onu da yap")

08-29 kararı ("menü kısmı olmasın, tüm kısımlar alttaki şeylerde olsun")
kullanıcı isteğiyle geri alındı. Çubuk artık referanstaki gibi:

```
  Genel    Görünürlük    ( + )    Rapor    Daha fazla
```

- **Dört bölüm + ortada yuvarlak düğme.** Düğme çubuğun sınırını aşıyor
  (negatif üst pay), referansta da öyle.
- **Beş ikincil bölüm** (SEO · İçerik · Studio · Rakipler · Kurulum)
  "Daha fazla" çekmecesinde. Markup'tan SİLİNMEDİLER, yalnız gizlendiler.
- ⚠️⚠️ **ÇEKMECE LİSTEYİ ÇUBUĞUN KENDİSİNDEN OKUYOR.** Plan kilidi
  (`navKilidiniUygula`) kilitli bölümü `.tabbar`dan siliyor; çekmece oradan
  okuduğu için kilit kendiliğinden geçerli. Ayrı bir liste yazılsaydı kilidin
  bir yüzeyi daha olurdu.
- ⚠️ **Hepsi kilitliyse düğme de gizli:** ücretsiz kademede beş ikincil bölüm
  kapalı ve tıklanınca boş çekmece açan bir düğme kalırdı.
- ⚠️ **Yuvarlak düğme artık her ekranda** ve önce Genel Bakış'a geçip sonra
  taramayı başlatıyor: ilerleme şeridi (`#ovScanStatus`) o ekranda, geçiş
  olmasa kullanıcı başka ekranda tarama başlatıp hiçbir şey göremezdi.
- **Rapor neden çubukta kaldı:** ücretsiz kademede yalnız Genel Bakış ve Rapor
  açık; Rapor "Daha fazla"ya girseydi o kademenin tek çıktısı bir dokunuş
  derine inerdi.

---

## 5 · SIRA

1. ✅ Alttan çekmece bileşeni (`.cek`) + odak tuzağı, Escape, perde
2. ✅ Başlık satırı; üst çubuk telefonda gizlendi
3. ✅ Avatar çekmecesi: "Bu ekran" (ekran eylemleri) + "Hesap" (profil menüsü,
   bildirimler, tema, çıkış). Okunmamış sayısı avatarın rozetinde.
4. ✅ Dönem çipi (ekranın kendi hap düğmelerinden okuyor)
5. ✅ Alt sekme çipi (yalnız 4+ sekmeli ekranlarda; 3 ve altında ızgara kalıyor)
6. ✅ Genel Bakış renkli bloğu başlık satırıyla birleşti. Satır da aynı
   zemini aldı (metin beyazdı ama zemin gri kalmıştı, başlık okunmuyordu) ve
   güvenli alan payı oraya taşındı. Hero'daki site çipi telefonda gizlendi:
   adı artık başlık satırı taşıyor ve çip altında ikinci bir kimlik olarak,
   üstelik veri gelmeden "—" yazan boş bir kapsül olarak duruyordu.
7. ✅ Plan kilidinin "beşinci yüzeyi" GEREKMEDİ ve bu ölçüldü: hesap çekmecesi
   ekranlarını profil menüsünden okuyor, oradaki dört ekran (Faturalandırma,
   Profil, Ayarlar, Rehber) kilit listelerinin hiçbirinde yok. Yük taşıyan bir
   tesadüf olduğu için bir nöbetçi kesişimi kolluyor; menüye kilitlenebilir bir
   ekran eklenirse kırılıyor.

**Yapılan nöbetçiler** (`test/panel-mobil-kabuk.test.js`, 7 iddia + `panel-mobil-uyum` içinde yeniden yazılan 2 iddia): üst çubuk
gizli ama silinmemiş · üst çubuğun taşıdığı dört şeyin dördü de çekmecede ·
başlık satırının üç hedefi de 44px · çekmece tek düğüm ve odak tuzaklı ·
çip eşiği dörtte · çekmece satırları asıl düğmeye vekil.

## 6 · ÇÖZÜLEN SORU

Önceki planda "ekran eylemleri ve hesap menüsü ayrı mı dursun" diye sorulmuştu.
Üst çubuk kalkınca cevap kendiliğinden geldi: **tek giriş, avatar**. Çekmece iki
bölümlü — üstte "Bu ekran", altta "Hesap". Referansta da mobil başlıkta
avatardan başka giriş yok.
