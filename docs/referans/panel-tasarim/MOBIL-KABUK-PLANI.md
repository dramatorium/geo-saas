# MOBİL KABUK · YENİDEN TASARIM PLANI

Tarih: 2026-10-04 · Durum: **PLAN, henüz uygulanmadı**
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

### 2.1 · Tek satırlık sayfa başlığı (üst çubuğun yerine)

```
┌──────────────────────────────┐
│ ⬤ lagantyapi.com ▾   Haftalık ▾  ⋯●│  52px
└──────────────────────────────┘
```

- **Sol:** site çipi (kimlik + değiştirici) — bugünkü `#tenantBtn`
- **Orta/sağ:** dönem çipi — üç parçalı hap yerine **tek çip + açılır**
- **Sağ uç:** `⋯` taşma menüsü; rozet okunmamış bildirim sayısını taşıyor

`⋯` çekmecesinin içi: ekranın eylemleri (Dışa Aktar, Rapor paylaş) ·
Bildirimler · Tema · Profil · Ayarlar · Faturalandırma · Çıkış

⚠️ **ÜST ÇUBUK SİLİNMİYOR, TELEFONDA GİZLENİYOR.** Tablet ve masaüstü
olduğu gibi kalıyor; bu satır yalnız ≤672px'te onun yerine geçiyor.
⚠️ **ÇIKIŞ KAYBOLMUYOR:** bugün telefondaki tek yolu üst çubuktaki profil
menüsü; o menü `⋯` çekmecesine taşınıyor, ikinci kopya açılmıyor.

### 2.2 · Alt sekmeler: ızgara yerine çip + çekmece

```
┌──────────────────────────────┐
│ Motorlar ▾           1 / 8    │  44px
└──────────────────────────────┘
```

Dokununca alttan çekmece: sekiz sekme tam liste, aktif olan işaretli.

⚠️ **KAYDIRMA DEĞİL, ÇEKMECE.** 08-29'da yatay kaydırma ölçülüp elenmişti:
sekiz sekmeden ikisi görünüyor, kalanının VAR OLDUĞU hiç belli olmuyordu.
Çip farklı: aktif sekmenin adı her zaman yazılı, sayaç kaçının olduğunu
söylüyor ve açılır oku listeyi vaat ediyor. Hiçbir şey görünmez olmuyor.
⚠️ Üç ya da daha az sekmesi olan ekranlarda (SEO, İçerik, Ayarlar) çip
yerine bugünkü ızgara kalıyor; tek sıra zaten 44px ve bir dokunuş daha
istemek gereksiz olurdu.

### 2.3 · Genel Bakış: renkli başlık bloğu (zaten yapıldı, korunuyor)

```
┌──────────────────────────────┐
│ ⬤ lagantyapi.com ▾  Haftalık ▾ ⋯│
│                               │
│ 38%                           │  renkli blok
│ görünürlük                    │
│ Bu dönem 38%   Geçen dönem 31%│
├───┬──────────────────────────┤
│   │ onay şeridi (alt kenara binen)│
└───┴──────────────────────────┘
```

### 2.4 · Ortak bileşen: alttan çekmece (`.cek`)

Dört yerde aynı bileşen: site değiştirici · dönem · alt sekmeler · `⋯` menüsü.
Tek kural seti, tek erişilebilirlik işi (odak tuzağı, Escape, `aria-modal`),
hareket azaltmada animasyonsuz.

---

## 3 · ÖLÇÜ BÜTÇESİ (hedef)

```
┌──────────────────────────────┐ 0
│ SAYFA BAŞLIĞI  çip · çip · ⋯ │ 52
├──────────────────────────────┤ 52
│ ALT SEKME ÇİPİ               │ 44
├──────────────────────────────┤ 96
│  (aralık 14)                 │
├──────────────────────────────┤ 110  ← İLK VERİ
│                              │
│  içerik                      │ 516 görünen
│                              │
├──────────────────────────────┤ 626
│ ALT ÇUBUK + güvenli alan     │ 88
└──────────────────────────────┘ 714
```

**353 → 110.** Görünen içerik 273 → 516, yani **%89 artış**.

---

## 4 · DOKUNULMAYACAKLAR (ölçülmüş kararlar)

1. **Alt çubukta sekiz bölüm, yatay kayıyor** (08-29 kullanıcı kararı:
   "tüm kısımlar alttaki şeylerde olsun"). Dörde indirilmiyor.
2. **Hamburger ve çekmece telefonda gizli** (aynı karar).
3. **`--tap` 44px** her dokunma hedefinde.
4. **Plan kilidi** (`navKilidiniUygula`) yeni yüzeyleri de kapsamalı: alt
   sekme çekmecesi **beşinci** yüzey olacak.
5. **Hiçbir yol kapanmıyor:** bugün telefondan ulaşılabilen her ekran yarın da
   ulaşılabilir olacak; `⋯` çekmecesi bunun kasası.

---

## 5 · SIRA

1. Alttan çekmece bileşeni (`.cek`) + erişilebilirlik
2. Sayfa başlığı satırı; üst çubuk telefonda gizleniyor
3. `⋯` çekmecesi: ekran eylemleri + hesap menüsü + bildirimler + tema
4. Dönem çipi
5. Alt sekme çipi (yalnız 4+ sekmeli ekranlarda)
6. Genel Bakış renkli bloğunun yeni başlık satırına uyarlanması
7. Nöbetçiler: ulaşılabilirlik (her ekran telefondan açılabiliyor mu),
   plan kilidinin beşinci yüzeyi, ölçü bütçesi

## 6 · AÇIK SORU (tek)

`⋯` çekmecesi hem **ekran eylemlerini** (Dışa Aktar, Rapor paylaş) hem
**hesap menüsünü** (Profil, Ayarlar, Çıkış) taşıyacak. İkisi farklı cins;
tek çekmecede iki bölüm hâlinde mi dursun, yoksa hesap menüsü sağdaki
avatara mı bağlansın (iki ayrı giriş)? Birincisi bir yüzey daha az,
ikincisi daha tanıdık.
