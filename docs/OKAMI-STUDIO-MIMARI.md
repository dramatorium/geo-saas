# Okami SEO/GEO Studio — Mimari

Bu belge ilk üretim dikey diliminin GERÇEK durumunu anlatır. Yazılmamış bir şey
burada "yapılacak" diye geçmez; yapılmayanlar en sonda ayrı bir başlıkta.

---

## 1. Platform katmanları

Okami dört bağımsız katman. WordPress bunlardan yalnız **biri** ve yalnız
**connector** seviyesinde.

```
┌──────────────────────────────────────────────────────────────┐
│ 1. CONTROL PLANE                                             │
│    Tenant/site yönetimi · panel · roller · onay akışı ·      │
│    revision geçmişi · dağıtım yönetimi · raporlama           │
│    → routes/studio.js · controllers/studioController.js      │
│      panel/08-studio.js                                      │
├──────────────────────────────────────────────────────────────┤
│ 2. INTELLIGENCE LAYER                                        │
│    AI Writer · Marka Profili · öneriler · görünürlük ölçümü  │
│    → services/studio/aiWriter.js · services/brand/*          │
│      services/studio/writerService.js                        │
├──────────────────────────────────────────────────────────────┤
│ 3. SITE GRAPH & SIMILARITY CORE (C++20)                      │
│    PageRank · tıklama derinliği · orphan/dead-end ·          │
│    SimHash/MinHash · kopya kümeleri · cannibalization ·      │
│    iç bağlantı fırsatları · snapshot diff                    │
│    → site-graph-core/ (CLI) + services/sitegraph/ (Node)     │
├──────────────────────────────────────────────────────────────┤
│ 4. CONNECTOR & EXECUTION                                     │
│    WordPress v2 · Cloudflare/Edge · manuel export            │
│    → services/connectors/*                                   │
└──────────────────────────────────────────────────────────────┘
```

**Katman kuralı:** üsttekiler alttakileri çağırır, tersi olmaz. Connector
katmanı merkezî iş kurallarını bilmez; yalnız sözleşmeyi uygular.

---

## 2. Veri sahipliği

| Veri | Sahibi | Neden |
|---|---|---|
| Revision geçmişi, onay, dağıtım | **Okami veritabanı** | Tek gerçek kaynak; çoklu hedefe aynı revision gönderilebiliyor |
| Yazı gövdesi (`post_content`) | **WordPress** | Çoğaltmak iki kaynağı ayrıştırır; er ya da geç biri diğerini ezer |
| Canlı SEO alanları | **Her iki taraf** | Okami'de `SeoConfiguration` (yürürlükteki hal), WordPress'te `_okami_` post meta (yerel kopya + last-known-good) |
| Paylaşılan sır | **Okami (şifreli) + site (ayar)** | HMAC iki taraflı; hash yetmez (bkz. §6) |
| Marka gerçeği | **Okami** | Kapalı dünya kuralının kaynağı tek olmak zorunda |

WordPress tarafında **özel tablo yok**. Veriler `_okami_` önekli post meta ve
`okami_` ad alanlı seçeneklerde.

---

## 3. Veri modeli

Merkezî modellerin **hiçbirinde WordPress alanı zorunlu değil**.

| Model | Rol |
|---|---|
| `ContentDocument` | Platform bağımsız sayfa. Tekillik `(tenantId, canonicalUrlKey)` |
| `ContentRevision` | Önerilen hal. `seo` + `bodyHtml` + `claims` + `contentHash` |
| `SeoConfiguration` | Yürürlükteki canlı hal + `lastKnownGood` |
| `AnalysisRun` | Analiz koşusu (`DOCUMENT` ya da `SITE` kapsamı) |
| `DeploymentTarget` | Hedef + **dondurulmuş** yetenek fotoğrafı |
| `ContentDeployment` | Bir revision'ın bir hedefe dağıtımı |
| `DeploymentVerification` | Canlı çıktı / etki denetim kaydı |
| `ConnectorInstallation` | Kurulum + şifreli paylaşılan sır |
| `ConnectorNonce` | Replay koruması `@@unique([installationId, nonce])` |
| `BrandProfile` | Marka gerçeği + kilitli alanlar |

CMS kimlikleri: `externalDocumentId` (String?), `externalSiteId` (String?),
`connectorMetadata` (Json?). Üçü de **nullable**.

---

## 4. Üç ayrı state machine

**Bunlar birleştirilemez.** Tek bir `status` kolonu ürünün en tehlikeli
yalanını üretir: "onaylandı = canlıda = işe yaradı".

### Revision — `services/studio/revisionState.js`

```
DRAFT → REVIEW_REQUIRED → APPROVED → SUPERSEDED
```

- `DELIVERED`/`LIVE`/`VERIFIED` bu enum'da **yoktur ve eklenmeyecek**.
- Atlama yok: `DRAFT → APPROVED` reddedilir (insan onayı adımı atlanamaz).
- Geri dönüş yok: beğenilmeyen öneri düzenlenmez, **yeni revision** açılır.
- Onay kapısı: `state === REVIEW_REQUIRED` **VE** `validationState === PASSED`.

### Validation — `services/studio/validationState.js`

```
PENDING → PASSED | FAILED
PASSED  → PENDING   (profil değişti, yeniden doğrula)
FAILED  → PENDING   (içerik düzeltildi, yeniden doğrula)
```

- `FAILED → PASSED` **doğrudan geçilemez**: denetim yeniden koşmak zorunda.
- `FAILED` revision **APPROVED olamaz** ve onun için **ContentDeployment açılamaz**.

### Deployment — `services/studio/deploymentState.js`

```
PENDING → DELIVERED → LIVE → VERIFIED
        ↘ FAILED / CANCELLED      ↘ ROLLED_BACK
```

Her geçişin **kanıtı** var:

| Geçiş | Kanıt |
|---|---|
| → `DELIVERED` | İmzalı makbuz (`appliedHash === manifestHash`) |
| → `LIVE` | **Bağımsız** canlı sayfa çekimi + alan eşleşmesi |
| → `VERIFIED` | Baseline + **aynı motor setiyle** takip ölçümü |

- Makbuz **yalnız** `DELIVERED`'a taşır. Makbuz bir beyandır, ölçüm değildir.
- `CANCELLED` yalnız `PENDING`'ten. Teslim edilmiş şey iptal edilmez, geri alınır.
- Durum adları **hedef taşımaz**: `DELIVERED_TO_WP` gibi bir değer yok.

### Etki — AYRI EKSEN

`ImpactState: UNMEASURED | PENDING | MEASURED`

Bir dağıtım `LIVE` olup etkisi `UNMEASURED` kalabilir. Ölçüm için üç şart:
baseline **ve** takip ölçümü **ve** aynı motor seti. Biri eksikse cevap
"ölçülmedi"dir. `VERIFIED` **"işe yaradı" demek değil, "ölçüldü" demek**;
düşüş de `VERIFIED` üretir.

---

## 5. Connector sözleşmesi

`services/connectors/contract.js`

```
connectorType · version · capabilities
discoverDocuments · fetchDocument · preview
deliver · rollback · verify · healthCheck
```

- Beyan edilen yetenek **uygulanmak zorunda**; uygulanan yetenek **beyan
  edilmek zorunda**. İkisi de import anında denetleniyor.
- Desteklenmeyen yetenek çağrısı **409** döner, sessiz no-op değil.
- Yetenekler hedef oluşturulurken `DeploymentTarget.capabilities`'e **dondurulur**.

### Yeni connector ekleme

1. `ConnectorType` enum'una değer ekle (Prisma migration).
2. `services/connectors/<ad>Connector.js` yaz, sözleşmeyi uygula.
3. `services/connectors/registry.js` haritasına kaydet.

Başka **hiçbir yer değişmez**. Durum makinesi, panel, raporlar ve doğrulama
akışı aynı kalır.

---

## 6. Güven sınırları

### Okami ↔ Connector (HMAC)

Üç koruma, üç farklı saldırı:

| Koruma | Neyi engeller |
|---|---|
| İmza (HMAC-SHA256) | Paketi **değiştirmeyi** |
| Zaman penceresi (300 sn) | **Eski** paketi kullanmayı |
| Tek kullanımlık nonce | Aynı paketi **tekrar oynatmayı** |

- İmza **kanonik dize** üzerinde (alan sırası sabit, `\n` ayırıcı).
- Karşılaştırma **sabit zamanlı** (`timingSafeEqual` / `hash_equals`).
- Nonce **en sonda** tüketilir: geçersiz imza meşru nonce yakmasın.
- Paylaşılan sır **AES-256-GCM ile şifreli** (`ConnectorInstallation.secretEnc`).
  Hash yetmez: HMAC imzayı **yeniden hesaplamayı** gerektiriyor.

### Node ↔ C++ (süreç sınırı)

| Kural | Uygulama |
|---|---|
| Shell yok | `spawn(bin, [], { shell: false })`, motor **argüman almıyor** |
| Ortam taşınmıyor | `env: { PATH: ... }` |
| Zaman aşımı | 30 sn, aşınca `SIGKILL` |
| Girdi/çıktı sınırı | 64 MB / 32 MB, aşınca süreç öldürülür |
| Çıkış kodu sözleşmesi | 0 ok · 1 bozuk girdi · 2 girdi büyük · 3 çıktı büyük · 4 iç hata |
| stdout | **yalnız** makine-okur JSON |
| stderr | insan-okur log, **sayfa metni içermez** |
| Çökme | Kuyruk işi düşmez; sonuç `degraded` |

**C++ ağ görmez.** URL çekme, DNS, yönlendirme ve SSRF güvenliği
`services/ssrfGuard.js` + render servisinde kalır.

**Algoritmalar JS'te ikinci kez uygulanmaz.** Motor yoksa doğru davranış
hesaplamak değil `engine_unavailable` işaretlemektir; yapısal bir nöbetçi test
(`test/studio-sitegraph-sozlesme.test.js`) bunu kolluyor.

---

## 7. Akışlar

### Dağıtım

```
revision APPROVED + validation PASSED
  → createDeployment            (PENDING, manifest + manifestHash + idempotencyKey)
  → buildSignedEnvelope         (imza + zaman + nonce)
  → connector.deliver
  → verifyReceipt               (imza + hash + zaman)
  → consumeNonce                (replay)
  → recordReceipt               (PENDING → DELIVERED)
```

### Doğrulama

```
connector.verify → verifyLiveOutput
  → canlı sayfa BAĞIMSIZ çekilir (SSRF korumalı)
  → readLiveSeo + compareLive
  → kritik alanların HEPSİ eşleşiyorsa passed
  → recordLiveVerification      (DELIVERED → LIVE, SeoConfiguration yansır)
```

Kritik alanlar: `title`, `metaDescription`. Diğer uyumsuzluklar **raporlanır
ama engellemez** (tema Open Graph basmıyor olabilir).

### Etki ölçümü

```
captureBaseline (teslim anında, otomatik)
  → 7 gün
  → measureDeploymentImpact
     → baseline yok        → UNMEASURED
     → süre dolmadı        → PENDING
     → takip ölçümü yok    → PENDING
     → motor seti farklı   → UNMEASURED
     → hepsi tamam         → MEASURED + VERIFIED
```

Çıktı `causalityDisclaimer` alanı taşır ve panelde gösterilir.

### Rollback

```
rollbackDeployment
  → eski kayıt ROLLED_BACK (DÜZENLENMEZ)
  → YENİ kayıt açılır (rollbackOfId + last-known-good manifesti)
  → yeni kayıt PENDING doğar
  → teslim + makbuz + canlı doğrulama YENİDEN koşar
```

"Geri aldık" demek geri alındığının ölçümü değildir.

---

## 8. Bozulma davranışları

| Durum | Davranış |
|---|---|
| Analiz motoru yok | `AnalysisRun.state = DEGRADED`, `score = null` (0 **değil**) |
| C++ motoru yok | `degradedReason = engine_unavailable` |
| C++ çöktü | `engine_crashed`, kuyruk işi düşmez |
| C++ zaman aşımı | `SIGKILL` + `timeout` |
| Sıfır çıkış + bozuk JSON | `malformed_output` (**başarılı sayılmaz**) |
| Sayfa çekilemedi | "doğrulanamadı" (≠ "doğrulama başarısız") |
| Baseline yok | Etki `UNMEASURED`, dağıtım `LIVE` kalır |
| Kota dolu | `429`, kuyrukta `SKIPPED` (hata değil) |
| Başka SEO eklentisi aktif | Kendi çıktımız durur, kullanıcıya bildirilir |

---

## 9. Marka doğrulaması (kapalı dünya)

Doğrulama **LLM'e sorulmaz**; uyduran sistemin kendi uydurmasını denetlemesi
bir kontrol değildir.

**Deterministik çıkarım:** telefon, e-posta, para, yüzde, yıl, yasaklı ifade,
garanti kalıpları → profille karşılaştırılır.

**Beyan zorunlu:** prozadan güvenilir çıkarılamayan iddialar (hizmet,
sertifika, kişi, marka) üretici tarafından `claims` bloğunda **beyan edilmek
zorunda**. Beyan yoksa AI içeriği doğrulamayı geçemez.

**Kilitli alanlar:** AI doğru numarayı yazsa **bile** reddedilir; yalnız
`[TELEFON]` gibi yer tutucu kabul edilir, değer sonradan deterministik olarak
konur. Karşılığı olmayan yer tutucu **yayınlanmaz** (boş dizeye çevrilmez).

**Otomatik düzeltme sınırlı:** deterministik düzeltmeler (güvensiz HTML
temizliği, eşleşen değerin yer tutucuya çevrilmesi) tek turda; AI'a yeniden
yazdırma en fazla **2 tur**. Profilde olmayan bilgi için **hiç tur harcanmaz**
(model o bilgiyi bilmiyor; doğru davranış kullanıcıdan istemek).

---

## 10. Test ve doğrulama komutları

```bash
npm run check                 # tüm JS syntax
npm test                      # Node test suite
npx prisma validate           # şema
php -l wp-plugin/...          # PHP lint
npm run sitegraph:configure   # CMake
npm run sitegraph:build       # C++ derleme
npm run sitegraph:test        # CTest
npm run sitegraph:sanitize    # ASan + UBSan
npm run build:wp-plugin       # ZIP yeniden üret
git diff --check              # boşluk hataları
```

---

## 11. Ölü kod nöbetçisi

`test/studio-baglanti-nobetcisi.test.js`

**Bu nöbetçi gerçek bir hatadan doğdu.** İlk turda beş altsistem yazıldı, test
edildi, yeşil geçti ve hiçbiri ürüne bağlanmadı: AI üretim kuyruğu, C++ site
graph motoru, etki ölçümü nöbeti, nonce temizliği, connector tabanlı keşif.
Belirtisi yoktu: birim testleri geçiyor, lint temiz, kod "çalışıyor". Yalnızca
kimse çağırmıyordu.

Nöbetçi iki şeyi kolluyor:

1. Listedeki her sembolün, tanımlandığı dosya **dışında** kullanımı olmalı.
2. Controller'ın dışa verdiği her handler bir **rotaya bağlı** olmalı.

Bilerek bağlanmamış bir şey varsa listeye yazılmaz, ama aşağıdaki başlıkta
görünmesi gerekir.

---

## 12. Bu dilimde YAPILMAYANLAR

Dürüstlük için açıkça:

- **Otomatik canlı yayın yok** (ürün kararı): her dağıtım insan onayı ister.
- **Site graph tek sayılık skor üretmiyor**: grafik sağlığını tek sayıya
  indirmek uydurma bir ölçüt olurdu; bulgular sayılabilir, "skor" değil.
- **Gutenberg için ayrı React paneli yok**: meta kutusu her iki editörde de
  çalışıyor, aynı işlevi iki kez uygulamak iki kez bakım demek.
- **WordPress editöründe analiz/AI/onay yok**: eklentinin Okami'ye giden bir
  yolu yok, bu yüzden o eylemler panele yönlendiriliyor. Yerel olarak çalışan
  tek eylem geri almadır (last-known-good sitede duruyor).
- **Shopify/Webflow connector yok**: sözleşme hazır, uygulama yok.
- **WordPress entegrasyonu gerçek bir WP kurulumunda çalıştırılmadı**: PHP
  lint ve yapısal testler geçiyor, canlı duman testi yapılmadı. **Bu, kalan en
  büyük bilinmeyen.**
- **Docker imajı yerel olarak build edilmedi**: `Dockerfile` C++ motorunu
  derliyor ve testlerini koşuyor, ama bu makinede Docker yok; ilk gerçek
  doğrulama CI'da olacak.
- **Çok aşamalı Docker yapısı yok**: derleme araçları (cmake, g++) imajda
  kalıyor, yaklaşık 200 MB fazla. Boyut sorun olursa ilk optimizasyon burası.
