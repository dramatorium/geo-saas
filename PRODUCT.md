# Product

> Okami (teknik slug: `geo-saas`) — Türkiye pazarı için Generative Engine Optimization (GEO) SaaS.
> Bu dosya **stratejik** kayıttır (kim/ne/neden). Görsel sistem (renk, tipografi, komponent) → DESIGN.md.

## Register

brand

<!--
Varsayılan register = brand: aktif tasarım işi landing (pazarlama yüzeyi).
Proje bölünmüş — panel/uygulama (app.html) bir "product" yüzeyidir; panel işi geldiğinde
o task için register'ı product'a çevir. PRODUCT.md varsayılanı brand taşır.
-->

## Users

**Birincil pazar: Türkiye.** GEO'da first-mover / erken-olma tezi (Türkçe kaması + ajans kanalı).

Üç persona, tek ürün — ihtiyaçlar fiyat kademeleriyle ayrışır:

- **Büyüme Pazarlamacısı** (B2B SaaS/teknoloji) — "İnsanlar AI'a sektörümü sorunca markamız anılsın." Bağlam: masabaşı, rakiple kıyas ister, ROI kanıtı ister. Başarı = AI atıf oranı zamanla artar.
- **SEO / İçerik Ajansı** — GEO'yu yeni bir hizmet kalemi olarak müşteriye satmak; çok müşteriyi tek panelden yönetmek (white-label + multi-tenant). Başarı = müşteri başına ölçülebilir iyileşme raporu.
- **Kurucu / KOBİ sahibi** — teknik bilgi olmadan sitesini AI'a hazır etmek. Başarı = kopyala-yapıştır varlıklar + "skorun arttı" gibi basit geri bildirim.

Landing'in işi bu üç kitleyi tek anlatıda buluşturmak: **ölç → optimize et/dağıt → kanıtla.**

## Product Purpose

Klasik SEO arama sıralamasını hedefler; GEO ise AI motorlarının (ChatGPT Search, Perplexity, Google AI Overviews, Gemini, Copilot) **cevap üretirken hangi kaynakları çektiğini ve hangi markaları andığını** hedefler.

**Tek cümlelik değer:** "Markanızın AI cevaplarında ne sıklıkla alıntılandığını ölç, içeriğini optimize et, bu sayıyı büyüt."

**Moat = kanıt döngüsü:** ölç → yapısal varlıkları (JSON-LD, `llms.txt`) optimize et ve **deploy et** → tekrar ölç → iyileşmeyi göster. Farkımız rakiplerden (Profound/Otterly/Peec global; Visby/RoiGeo TR): sadece ölçmüyoruz, **deploy ediyoruz ve kanıtlıyoruz** — TR-önce ve dürüst ölçümle.

Landing'in başarısı = doğru personayı ikna edip demo/deneme başlatmak; kategori (GEO) yeni olduğu için landing aynı zamanda kategoriyi **anlatmak** zorunda.

## Brand Personality

**Okami** — kurt. Görünen ad Okami, teknik slug geo-saas.

Üç kelime: **sıcak · özgüvenli · kanıt-odaklı.**

Ton: erişilebilir ve dostane ama uzman özgüveniyle. Boş iddia değil, "kanıtla" duruşu — ölçtüğünü gösterir, abartmaz. Görsel yön: **Clay-benzeri** (sıcak, yuvarlak, oyunbaz-özgüvenli), krem/pastel his — ancak (bkz. Anti-references) sıcaklık near-white krem bg'den değil, **aksan + tipografi + imgeden** gelir.

Kategori yeni; marka güven + kolaylık taşımalı: "GEO karmaşık ama biz bunu okunur, ölçülür, kanıtlanır kıldık."

## Anti-references

Landing NE gibi görünmemeli (kullanıcı 4'ünü de işaretledi):

1. **Krem "AI slop" landing.** Sıcak-nötr near-white bg (OKLCH L 0.84–0.97, düşük chroma), her section üstünde küçük tracked eyebrow, aynı boy ikon+başlık+metin kart ızgaraları. 2026'nın doygun AI varsayılanı. → Sıcaklığı bg'den değil aksan/tipografi/imgeden taşı.
2. **Generic koyu "teknik SaaS."** Vercel/Linear klonu: siyah #0A0A0A + mono + bento + keskin 2px köşe. (Eski `Prototype_Design/PRD.md` bu yöndeydi; **bugün görsel olarak geçersiz sayıldı.**)
3. **Kurumsal SEO-aracı sönüklüğü.** Semrush/Ahrefs tarzı yoğun, kişiliksiz, mavi-kurumsal dashboard estetiği.
4. **Aşırı gradient / glassmorphism.** Her yerde mor gradient, gradient-text, cam kartlar (2021–2023 efektleri). Not: mevcut canlı `index.html` bu tuzağa yakın (mor radial gradient yığını + cam nav) — yeniden tasarımda **ölçülü** kullan ya da at.

## Design Principles

1. **Kanıtla, iddia etme.** Her ana anlatı somut bir ölçüme bağlansın (atıf oranı, kıyas, önce/sonra). "Show, don't tell" — hero'da bile boş süperlatif değil, gerçek sayı/görsel.
2. **Sıcaklık aksandan gelir, bg'den değil.** Clay hissi yuvarlaklık + tipografi + imge/Okami motifiyle taşınır; body bg kreme kaçmaz (anti-ref #1).
3. **Kategoriyi öğret.** GEO yeni; landing SEO≠GEO farkını ve "AI seni anıyor mu?" sorusunu net kursun — jargon değil, sezgi.
4. **Dürüst ölçüm estetiği.** Rakip abartısına karşı duruş: sayılar tabular, kıyas adil, motor-seti şeffaf. Görsel de bu dürüstlüğü yansıtsın (temiz veri blokları, sahte parlaklık yok).
5. **TR-önce, ajans-hazır.** Türkçe birincil dil; anlatı ve komponentler white-label/çoklu-müşteriyi baştan varsayar.

## Accessibility & Inclusion

- **WCAG AA** hedef. Gövde metni ≥4.5:1, büyük/başlık ≥3:1. Anti-ref #1'in doğal riski: krem bg üstünde soluk gri metin — kaçın.
- **Türkçe birincil** (`lang="tr"`); diakritikler (ç ş ğ ı İ ö ü) tipografi seçiminde test edilmeli.
- **prefers-reduced-motion** zorunlu — mevcut landing'de roket/screen-shake/dalga efektlerinin reduced-motion alternatifi var; korunmalı.
- **Light + dark** ikisi de birinci sınıf (mevcut `data-theme` sistemi); her ikisinde de kontrast doğrulanmalı.
- Renk-körü: durum sinyalleri (pozitif/negatif atıf) sadece renkle değil ikon/işaretle de ayrışsın.
