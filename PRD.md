# GEO SaaS — Ürün Gereksinim Dokümanı (PRD)

| | |
|---|---|
| **Ürün** | GEO SaaS — Generative Engine Optimization platformu |
| **Versiyon** | 0.3 (taslak — manuel kanal kapsam dışı; yalnız WP + proxy) |
| **Tarih** | 2026-05-30 |
| **Durum** | Demo/MVP → ürünleştirme planı |
| **Sahip** | — |

---

## 1. Özet

GEO SaaS, işletmelerin web içeriğini **üretken yapay zeka motorlarında** (ChatGPT Search, Perplexity, Google AI Overviews, Gemini, Copilot) daha görünür ve alıntılanabilir hale getirmesini sağlayan bir B2B SaaS platformudur. Klasik SEO arama sıralamasını hedeflerken, GEO yapay zekanın **cevap üretirken hangi kaynakları çektiğini ve hangi markaları andığını** hedefler.

Elimizde çalışan bir çekirdek var: deterministik bir **GEO skorlama motoru** ve **semantik varlık üreteci** (JSON-LD + `llms.txt`). Bu dokümanın amacı, bu çekirdeği satılabilir, çok kiracılı, ölçülebilir bir ürüne dönüştürmenin fazlı planını tanımlamaktır.

**Tek cümlelik değer önerisi:** *"Markanızın yapay zeka cevaplarında ne sıklıkla alıntılandığını ölçün, içeriğinizi optimize edin ve bu sayıyı büyütün."*

---

## 2. Problem ve Fırsat

### Problem
- Kullanıcılar bilgiye giderek arama motorları yerine **yapay zeka asistanları** üzerinden ulaşıyor. "B2B için en iyi analitik platformu nedir?" sorusunun cevabını AI veriyor — ve o cevapta marka ya **var** ya **yok**.
- İşletmelerin AI cevaplarındaki görünürlüğünü **ölçecek ve iyileştirecek** araçları yok. SEO araçları (Ahrefs, SEMrush) bu boşluğu henüz doldurmuyor.
- AI'ın bir markayı tanıması; yapısal veri, temiz/alıntılanabilir içerik ve site dışı otoriteye bağlı — çoğu işletme bunları nasıl optimize edeceğini bilmiyor.

### Neden şimdi?
- Üretken arama (AI Overviews, ChatGPT Search, Perplexity) 2024–2026 arasında ana akım oldu.
- GEO yeni doğan bir disiplin; erken, yerleşik bir araç olma fırsatı var (kategori liderliği).
- `llms.txt` gibi standartlar şekilleniyor — erken benimseyenler avantajlı.

### Pazar
- **Birincil:** B2B SaaS ve teknoloji şirketlerinin pazarlama/büyüme ekipleri.
- **İkincil:** Dijital pazarlama / SEO ajansları (çoklu müşteri, yeni hizmet kalemi).
- **Üçüncül:** KOBİ'ler ve yerel işletmeler (yapay zeka asistanlarında bulunmak isteyen).

---

## 3. Hedef Kullanıcılar (Personalar)

**Hedef = herkes.** Üç persona da hedeflenir; ürün tek olsa da ihtiyaçları **fiyat kademeleriyle** ayrıştırılır (bkz. §8). Ajanslar da hedefte olduğu için **white-label + çoklu-müşteri yönetimi** Faz 2'ye dahildir.

| Persona | İhtiyaç | Başarı tanımı |
|---|---|---|
| **Büyüme Pazarlamacısı** (B2B SaaS) | "İnsanlar AI'a sektörümü sorunca bizim ürün anılsın." | AI atıf oranı zamanla artar; rakiplerle kıyas görür. |
| **SEO/İçerik Ajansı** | Müşterilere yeni bir hizmet (GEO) sunmak; çok hesabı tek panelden yönetmek. | Müşteri başına ölçülebilir iyileşme raporu; white-label. |
| **Kurucu / KOBİ sahibi** | Teknik bilgi olmadan sitesini AI'a hazır hale getirmek. | Kopyala-yapıştır varlıklar; basit "skorun arttı" geri bildirimi. |

---

## 4. Değer Önerisi ve Farklılaşma (Moat)

Sadece schema/JSON-LD üreten bir araç **emtiadır** — birçok SEO eklentisi bunu yapar. Savunulabilir ve yinelenen gelir getiren çekirdek şudur:

> **Kanıt döngüsü:** Markanın AI motorlarında gerçekten alıntılanıp alıntılanmadığını ölç → varlıkları optimize et/dağıt → tekrar ölç → iyileşmeyi göster.

Bu döngü üç şeyi aynı anda sağlar: (1) müşteriye somut ROI kanıtı, (2) aboneliği haklı çıkaran tekrar eden değer, (3) zamanla biriken tarihsel veri (terk etmeyi zorlaştırır). **Ürün yatırımının ağırlığı bu döngüye verilmelidir.**

Tamamlayıcı değer katmanları:
1. **GEO Audit** — deterministik skor (zaten var, farklılaştırıcı IP).
2. **Varlık üretimi & dağıtımı** — JSON-LD + `llms.txt` + dağıtım (kısmen var).
3. **AI Atıf Takibi** — moat (henüz yok).

---

## 5. Mevcut Durum (Kod Tabanı Envanteri)

### Zaten gerçek ve çalışıyor
- **Skorlama motoru** (`services/geoScoringEngine.js`): 3 KPI (JSON-LD derinliği, LLM taranabilirliği, semantik temizlik) + ağırlıklı global skor. Deterministik, test edilebilir saf fonksiyonlar.
- **Varlık üreteci** (`services/boostEngine.js`): sektöre göre schema.org tipi seçimi, JSON-LD blokları, `llms.txt`.
- **API iskeleti** (Express 5): katmanlı mimari, hata yönetimi, rate limiting, env validasyonu.
- **Dashboard** (`public/index.html`): audit skoru görselleştirme + boost log görünümü.

### Teatral / sahte (ürün için gerçeğe çevrilmeli)
| Bileşen | Mevcut durum | Konum |
|---|---|---|
| Dağıtım | Webhook **simülasyonu**; gerçek bir yere bir şey göndermiyor | `boostEngine.js` `simulateWebhookDeploy` |
| Abonelik | JSON'daki bir bayrağa bakan **sahte kapı**; ödeme yok | `boostEngine.js` `subscriptionSyncValidator` |
| Veritabanı | Diske yazılan tek bir **JSON dosyası** | `config/mockStore.json` |
| Kimlik doğrulama | **Yok** (hesap/kullanıcı kavramı yok) | — |
| AI atıf takibi | **Yok** | — |

### Bilinen teknik borç / riskler
- **SSRF açığı:** `fetchHtml` kullanıcı URL'ini sunucudan çekiyor, iç/özel IP'leri engellemiyor (`controllers/geoController.js`).
- **Sadece statik HTML:** `axios` JS ile render edilen (SPA) siteleri göremez → boş kabuk skorlanır. Headless render gerekebilir.
- **Rate limiter atlatılabilir:** `X-Forwarded-For`'a güveniyor, `trust proxy` ayarsız.
- **Sınırsız büyüyen** `activeDeployments`; temizlik/tekilleştirme yok.
- **Test yok**, CI yok.

---

## 6. Ürün Kapsamı ve Özellikler

### 6.1 Faz 1 — Çekirdeği Gerçek + Kanıtlanabilir Yap (asıl ürün)

**F1.1 — Varlık Üretimi & Önizleme**
- Üretilen JSON-LD bloklarını ve `llms.txt`'i panelde **önizleme** olarak göster. Manuel kopyala-yapıştır gibi bir dağıtım **sunulmaz** (karar gereği; bkz. §12).
- **On-site dağıtım F2'ye taşındı** (WP eklentisi + edge-worker, bkz. F2.5). Dolayısıyla F1, ürünü **teşhis + temel atıf ölçümü** olarak konumlar; otomatik dağıtım F2'de devreye girer.
- Dağıtım sonrası **yeniden tarama ile doğrulama** F2 ile birlikte gelir.

**F1.2 — AI Atıf Takibi (moat)**
- Kullanıcı izlemek istediği **sorgu/prompt'ları** tanımlar (örn. "en iyi B2B analitik aracı", "X firması nedir").
- Sistem bu sorguları gerçek AI motorlarına/web aramasına atar; markanın **anılıp anılmadığını ve kaynak gösterilip gösterilmediğini** tespit eder.
- **Boost öncesi/sonrası** atıf oranını ve zaman serisini gösterir; mümkünse rakip kıyası.

**F1.3 — Gerçek Veritabanı**
- JSON dosyasını Postgres (veya başlangıç için SQLite) ile değiştir.
- Varlıklar: `users`, `organizations`, `sites`, `audits`, `deployments`, `tracked_queries`, `citation_checks`.

### 6.2 Faz 2 — SaaS'a Dönüştür (çok kiracılı, paraya çevrilebilir)

**F2.1 — Kimlik & Hesaplar:** kayıt/giriş, organizasyon, rol (sahip/üye), çoklu site.
**F2.2 — Faturalama:** Stripe ile gerçek abonelik; sahte kapıyı değiştir; plan limitlerini (site sayısı, audit/ay, izlenen sorgu) zorla.
**F2.3 — Müşteri Paneli:** audit geçmişi, **zamanlanmış yeniden tarama**, atıf trend grafikleri, varlık yönetimi.
**F2.4 — Ajans/White-label:** çoklu müşteri yönetimi, markalı raporlar.
**F2.5 — Dağıtım Kanalları (yalnız otomatik — manuel kanal yok):**
_Ürünün ilk gerçek on-site dağıtımı budur; F1'de manuel kanal sunulmadığı için "çalışan dağıtım" burada başlar._
- **WordPress eklentisi:** API anahtarıyla kimlik doğrular, `wp_head` ile JSON-LD'yi otomatik enjekte eder, `/llms.txt`'i rewrite ile sunar, varlık değişince senkron kalır. WordPress için tercih edilen yol.
- **Edge-worker (ör. Cloudflare Worker):** origin'in önünde sunucu tarafında enjeksiyon; platform-bağımsız, trafiği biz sahiplenmeyiz. Kullanıcının Cloudflare kullanmasını gerektirir.
- **Hosted proxy:** DNS yönlendirmesiyle tüm trafiği önümüzden geçirip sunucu tarafında enjekte eder; en platform-bağımsız ama altyapı + güven yükü en yüksek (§11 riskleri) → Faz 3'e konumlandırıldı.

### 6.3 Faz 3 — Sağlamlaştır & Ölçekle

**F3.1 — Güvenlik:** SSRF koruması (özel IP/DNS rebinding engeli), `trust proxy`, girdi sınırları, sır yönetimi.
**F3.2 — Kalite:** skorlama motoru için birim testleri, API için entegrasyon testleri, CI.
**F3.3 — Ölçek:** audit/crawl/atıf kontrolü için **arka plan iş kuyruğu**; JS-render için headless tarayıcı; gözlemlenebilirlik (log/metrik/uyarı).

---

## 7. Hedef Teknik Mimari

```
                         ┌────────────────────┐
                         │   Web Dashboard      │  (React/SPA veya mevcut statik geliştirilir)
                         └─────────┬───────────┘
                                   │ REST/JSON
                         ┌─────────▼───────────┐
   Auth (oturum/JWT) ────│   API (Express 5)    │──── Stripe (faturalama)
                         └─────────┬───────────┘
                                   │
              ┌────────────────────┼─────────────────────┐
              ▼                    ▼                      ▼
     ┌────────────────┐  ┌──────────────────┐  ┌──────────────────┐
     │ Scoring Engine │  │  Boost/Assets     │  │  İş Kuyruğu       │
     │ (deterministik)│  │  (JSON-LD/llms)   │  │  (crawl, atıf)    │
     └────────────────┘  └──────────────────┘  └────────┬─────────┘
                                                          │
                              ┌───────────────────────────┼──────────────┐
                              ▼                            ▼              ▼
                     ┌────────────────┐         ┌──────────────┐  ┌──────────────┐
                     │ Crawler        │         │ AI Motorları  │  │  Postgres     │
                     │ (SSRF-güvenli, │         │ (Claude/web,  │  │  (kalıcılık)  │
                     │  headless ops.)│         │  Perplexity…) │  └──────────────┘
                     └────────────────┘         └──────────────┘
```

**Notlar:**
- AI atıf kontrolü ve crawl gibi yavaş/dış işler **senkron istek yolundan çıkarılıp** arka plan kuyruğuna alınmalı.
- AI atıf katmanı için ilk adımda Claude API + web arama ile "bir AI bu soruya cevap verirken bu markayı anar/atıfta bulunur mu?" yaklaşımı uygulanabilir; sonradan Perplexity vb. eklenir.
- **Dağıtım kanalları (yalnız otomatik):** WordPress eklentisi + edge-worker (F2) → hosted proxy (F3). Manuel kopyala-yapıştır kapsam dışı. Hepsi şemayı **sunucu tarafında** HTML'e koyar (AI botları JS çalıştırmayabilir).

---

## 8. İş Modeli ve Fiyatlandırma (taslak)

| Plan | Hedef | İçerik (taslak) |
|---|---|---|
| **Free / Trial** | Deneme | 1 site, ayda birkaç audit, atıf takibi yok |
| **Starter** | Solo/KOBİ | Birkaç site, aylık yeniden tarama, temel atıf takibi |
| **Growth** | Büyüyen ekipler | Daha çok site, zamanlanmış takip, entegrasyonlar |
| **Enterprise / Agency** | Ajanslar | Çok müşteri, white-label, API erişimi, öncelikli destek |

**Persona → kademe:** KOBİ → Starter, B2B SaaS → Growth, Ajans → Enterprise/White-label. "Herkes" hedefi bu kademelerle karşılanır.

> `config/mockStore.json` zaten `enterprise` / `growth` / `expired` planlarını ima ediyor — bu kademelerle hizalanabilir.

---

## 9. Başarı Metrikleri

- **Aktivasyon:** kayıt olanların ilk audit'i çalıştırma + varlık dağıtma oranı.
- **Çekirdek değer (kuzey yıldızı):** boost öncesi→sonrası **AI atıf oranındaki ölçülebilir artış**. Ürünün tüm vaadi bu.
- **Tutundurma:** aylık aktif hesap, kayıp (churn) oranı, izlenen sorgu sayısı.
- **Gelir:** MRR, trial→ücretli dönüşüm, hesap başına gelir.

---

## 10. Yol Haritası (özet)

| Faz | Hedef | Ana çıktılar | Kategori |
|---|---|---|---|
| **1** | Çekirdek gerçek + kanıtlanabilir | Audit + varlık üretimi/önizleme, AI atıf takibi MVP, gerçek DB (**on-site dağıtım yok**) | Ürünün kalbi |
| **2** | Paraya çevrilebilir SaaS + ilk dağıtım | Auth, Stripe, müşteri paneli, zamanlanmış takip, **WP eklentisi + edge-worker (ilk gerçek dağıtım)** | Ticarileşme |
| **3** | Üretime hazır & ölçekli | SSRF/güvenlik, testler+CI, iş kuyruğu, headless render, **hosted proxy** | Sağlamlık |

*Zaman tahminleri ve kaynak ataması, ekip kapasitesi netleştikten sonra eklenecektir.*

---

## 11. Riskler ve Açık Sorular

- **AI atıf ölçümü zor:** AI Overviews'in resmi API'si yok; sonuçlar belirsiz (non-deterministik) ve bölgeye/zamana göre değişir. → Metodoloji (hangi motorlar, kaç tekrar, nasıl normalize) erkenden tanımlanmalı; "atıf skoru" dürüstçe tahmini olarak konumlandırılmalı.
- **Crawl gerçekliği:** JS-render edilen siteler statik fetch ile boş görünür. Headless tarayıcı maliyet ve karmaşıklık ekler.
- **`llms.txt` benimsenmesi** henüz kısmi; "geleceğe hazırlık" olarak konumlandır, garantili kaldıraç olarak değil.
- **Schema üretmek tek başına yetmez:** asıl içeriğin kalitesi belirleyici — ürün bunu nasıl yönlendirecek (öneriler/koçluk)?
- **✅ Karar:** Persona = **herkes** (üç persona da; fiyat kademeleriyle ayrıştırılır, ajanslar için white-label Faz 2).
- **✅ Karar:** Dağıtım = **yalnız otomatik kanallar** — **WordPress eklentisi** + edge-worker (F2) → **hosted proxy** (F3). **Manuel kopyala-yapıştır kapsam dışı.**
- **⚠️ Sonuç:** Manuel kanal kaldırıldığı için ürünün **ilk gerçek on-site dağıtımı F2'ye kaydı**; F1 yalnız teşhis + temel ölçüm sağlar (kullanıcı F1'de varlığı görür ama otomatik basamaz). "Çalışan dağıtım" haftalar/aylar ötelenir — kabul edildi.
- **⚠️ Erişim sonucu:** Adreslenebilir kitle pratikte **WordPress kullananlar + proxy/edge-worker'a razı olanlarla** sınırlanır (karar gereği kabul edildi).
- **Proxy riski:** hosted proxy müşterinin tüm trafiğini üstlenir → erişilebilirlik/gecikme/sorumluluk yükü; bu yüzden F3'e ve "sunucu tarafına erişilemeyen platformlar" senaryosuna konumlandırıldı. WordPress'te tercih **eklenti**dir.

---

## 12. Kapsam Dışı (şimdilik)

- Klasik SEO (anahtar kelime sıralaması, backlink analizi) — odak GEO.
- İçerik **üretimi** (AI ile makale yazma) — odak ölçüm + optimizasyon.
- Mobil uygulama.
- Çok dilli arayüz (ürün stabilleşene kadar).
- **Manuel kopyala-yapıştır dağıtım kanalı** — karar gereği yalnız WP eklentisi + proxy/edge-worker desteklenir.

---

*Bu doküman canlıdır; fazlar onaylandıkça her faz için ayrıntılı teknik tasarım ve görev kırılımı eklenecektir.*

