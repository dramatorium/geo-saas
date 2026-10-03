# Blog kapak görselleri: kaynak ve lisans

Bu klasördeki kapakların tamamı **Pexels**ten alınmış telifsiz fotoğraflardır.

## Lisans

[Pexels Lisansı](https://www.pexels.com/license/): ücretsiz, **ticari kullanıma
açık**, atıf zorunlu değil. Bu dosya yine de her fotoğrafın sahibini kaydediyor:
atıf zorunlu olmasa da kaynağı bilmek, bir fotoğraf ileride kaldırılırsa ya da
lisansı değişirse hangi kapağın etkilendiğini bulmanın tek yolu.

⚠️ **Pexels lisansının yasakladıkları** (yeni kapak eklerken bunlara bak):
- Fotoğrafı değiştirmeden tek başına yeniden satmak ya da dağıtmak
- Fotoğraftaki kişilerin bir ürünü desteklediği izlenimi vermek
- Tanınabilir kişileri ya da markaları zarar verici bir bağlamda göstermek

## İşleme

Kaynak JPEG'ler `w=1600` ile çekildi, sonra:
- 1344x768'e kırpıldı (oran 1.75; kartların `object-fit: cover` kırpması buna
  göre ayarlı, gerekçe `landing/src/lib/blogKapaklari.ts` başında)
- Parlaklık 0.72'ye, doygunluk 0.9'a çekildi. Landing paleti koyu (`#1b1b1e`)
  ve parlak bir fotoğraf ızgarada tek başına sırıtıyor. Siyah katman
  BİNDİRMEK yerine parlaklık düşürülüyor; katman gri bir sis üretiyordu.
- Ortalama parlaklığı yüksek çıkan üç kapak ayrıca koyulaştırıldı (0.31-0.45).
  Hedef bant 15-40; ölçüm `sharp().stats()` ile yapıldı.
- İki genişlik (760 / 1200), WebP q84

## ⚠️ Dosya adındaki sürüm eki

Dosyalar `<dilim>-<genişlik>-p2.webp` biçiminde. Ek bir süs değil:
2026-10-03'te kapaklar değiştirildi ve **aynı adlara yazıldı**; dağıtım gitti
ama canlı eski görselleri servis etmeye devam etti.

```
cache-control: public, max-age=2592000, stale-while-revalidate=86400
last-modified: 30 Sep 2026        <- yeni dosya 3 Ekim'de üretilmişti
```

30 günlük önbellek hem aracılarda hem tarayıcıda eskiyi veriyordu. **İçerik
değişince adres de değişmek zorunda.**

Kapaklar bir daha değişirse ek de değişir (`-p3`...): hem buradaki dosyaları
yeniden adlandır hem `landing/src/lib/blogKapaklari.ts` → `SURUM` sabitini
güncelle. Nöbetçi ikisinin birlikte değişmesini kolluyor ve klasörde eski
sürüm kalmasını da yakalıyor.

⚠️ **ÖNCEKİ KAPAKLAR AI ÜRETİMİYDİ** (recraft_v4_1, commit `27459b2`).
2026-10-02'de kullanıcı kararıyla telifsiz fotoğraflara geçildi.

## Eşleme

| Dilim | Pexels | Fotoğrafçı | Konu |
|---|---|---|---|
| `ai-tarayicilarini-engelliyor-olabilirsiniz` | [8108683](https://www.pexels.com/photo/8108683/) | Mikhail Nilov | Tel org arkasinda devre karti |
| `chatgpt-optimizasyonu` | [16027815](https://www.pexels.com/photo/16027815/) | Bertellifotografia | Monitor ekraninin yakin cekimi |
| `chatgptte-markam-nasil-gorunur` | [27141313](https://www.pexels.com/photo/27141313/) | Egor Komarov | Dokunmatik ekranda secenekler |
| `geo-ai-seo-icin-icerik-nasil-yazilir` | [17486595](https://www.pexels.com/photo/17486595/) | Storybyphil | Karanlik odada bilgisayar basinda kisi |
| `geo-nedir` | [30820149](https://www.pexels.com/photo/30820149/) | Rostislav | Soyut geometrik isik tuneli |
| `geo-ve-seo-farki` | [11404176](https://www.pexels.com/photo/11404176/) | Markus Winkler | Farkli renklerde kablolar |
| `isletmeler-neden-geo-ve-aiseo-ya-ihtiyac-duyuyor` | [16058830](https://www.pexels.com/photo/16058830/) | Czapp Arpad | Karanlikta masada laptopla calisan kisi |
| `llms-txt-nedir-ne-ise-yarar` | [256502](https://www.pexels.com/photo/256502/) | Pixabay | Siyah zeminde metin yakin cekimi |
| `markam-chatgpt-de-neden-cikmiyor` | [10653941](https://www.pexels.com/photo/10653941/) | Aedrian | Karanlikta desenler |
| `robots-txt-ile-noindex-birbirini-iptal-eder` | [5935787](https://www.pexels.com/photo/5935787/) | Sora Shimazaki | Laptopta kod yazimi |
| `turkiye-de-yapay-zeka-motorlari-kullanim-arastirmasi` | [26822574](https://www.pexels.com/photo/26822574/) | Robert Clark | Koyu zeminde cizgi ve kare deseni |
| `yapay-zeka-markalari-nasil-degerlendiriyor` | [5833747](https://www.pexels.com/photo/5833747/) | Alpha Trade Zone | Monitorlerde grafikler |
| `yapay-zekalar-hangi-kaynaklari-oncelikli-kullaniyor` | [9572664](https://www.pexels.com/photo/9572664/) | Tima Miroshnichenko | Ahsap raflarda kitaplar |
| `yapay-zekalarda-marka-guveni-nasil-olusur` | [36713440](https://www.pexels.com/photo/36713440/) | Silverkblack | Gece ofisinde iki kisi |
