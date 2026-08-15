# Panel placeholder envanteri

**Son ölçüm:** 2026-08-14 (üçüncü tur, düzeltmeler sonrası) · **Kapsam:** `public/app.js` içindeki panel (`.okp`), 13 ekran + Yönetim.

## Nasıl ölçüldü

Üç kaynak birleştirildi, çünkü hiçbiri tek başına doğru sonuç vermiyor:

1. **Markup taraması** (`data-screen` bölümleri içindeki `<button>` / `<input>` / `<textarea>` / tıklanabilir `[data-*]`).
2. **Çalışma zamanı ölçümü:** headless Chrome + CDP; panel gerçek DOM'da açıldı, `fetch` sahte yanıtlarla beslendi ve düğmelere basıldı. Oturumsuz statik analiz yanıltıcı, çünkü bağlama fonksiyonları o an henüz koşmamış oluyor.
3. **Kod okuma:** bağlama noktaları (`wirePanelActions`, `bind*`, delegasyon).

> ⚠️ 08-12'deki envanterde "bağlı" görünen satırların çoğu `wirePanelActions`ın **METİN EŞLEŞMELİ** bağlamasına dayanıyordu (düğmenin yazısını değiştiren kişi işlevini de koparıyordu). O mekanizma kaldırıldı; sözleşme artık `data-panel-action="export|scan|crawl|drafts|competitor"`.

## Özet

Aşağıdaki 08-14 sayıları **tarayıcıda, oturum açılmış ve veri yüklenmiş panelde** sayıldı (`#screens` altındaki `button/input/textarea/select`). 08-12 sütunu farklı bir yöntemle (statik markup taraması, bağlayıcılar koşmadan) ölçülmüştü; ikisi birebir kıyaslanabilir değil, o yüzden toplam artmış görünüyor (bağlayıcılar artık gerçekten kontrol üretiyor: fatura alanları, WP bağlantı formu, GSC düğmeleri, taslak işlemleri).

| Kategori | 08-12 | 08-14 (ölçüldü) | Anlamı |
|---|---:|---:|---|
| Etkileşimli öğe (toplam) | 95 | **103** | 82 düğme + 21 alan |
| Gezinme düğmesi (ekran/sekme/geri) | 30 | **35** | Zaten işlevsel |
| Eylem düğmesi | — | **47** | 82 − 35 |
| A. Bağlı, gerçek uç/eylem var | 18 | **43** | Çalışıyor |
| B. Dürüst placeholder | 2 | **4** | Tıklayınca sebebini söylüyor |
| **C. Sessiz placeholder** | 21 | **0** | Tıklayınca hiçbir şey olmuyor |
| **D. Ucu var, bağlı değil** | 3 | **0** | — |
| Koşullu kapalı (pakete bağlı) | — | **8** | Paket kapatmışsa gizli / dürüst uyarı |

> Ölçüm: `button/input/textarea/select` düğümlerinin hepsinde ya `onclick` ya bir delegasyon özniteliği (`data-screen`, `data-sub`, `data-aksiyon-kutu`, `data-panel-action`, `data-taslak-*`, `data-tenant-*`, `data-switch`, `data-revoke`, `data-protected-download`, …) ya da bir `onsubmit` formu var. **Hiçbiri boşta değil.**

**C ve D artık sıfır.** Bu turda kapatılan D grubu (ucu hazır olduğu hâlde bağlanmamış olanlar):

| Ne | Ekran | Uç |
|---|---|---|
| D1 · Aksiyon kutucukları (tamamlandı işaretle / geri al) | Genel Bakış · Görünürlük · Aksiyonlar | `PATCH /api/v1/insights/:tid/actions/:actionKey` |
| D2 · Taslak onayla + WordPress'e yayınla + bağlantı kur/kes | İçerik | `PATCH …/approve` · `POST …/publish` · `GET/POST/DELETE …/wordpress` |
| D3 · Kota, kullanım ve ödeme geçmişi | Faturalandırma | `GET /api/v1/billing/status` (`usage`, `recentPayments`) |
| D4 · Search Console durumu / senkron / bağlantıyı kes | SEO | `GET /gsc/:id/status` · `POST /gsc/:id/sync` · `DELETE /gsc/:id` |

Ayrıca **panelden ödeme başlatılamıyordu** (kategori dışı, gelir kaybı): "Aboneliği Onayla" `#billingProfileForm` arıyordu ve o form yalnız kayıt sihirbazında vardı. Fatura alanları Faturalandırma ekranına taşındı.

---

## A. Bağlı ve çalışıyor (43)

| Düğme / kontrol | Ekran | Uç |
|---|---|---|
| Yeni Tarama · İlk taramayı başlat | Genel Bakış | `POST /api/tenants/:id/scan` |
| Dışa Aktar ×3 | Genel Bakış · Görünürlük · Portföy | `GET /insights/:id/export` |
| Haftalık / Aylık · Günlük / Haftalık / Aylık | Genel Bakış · Görünürlük | `/kpis?days` · `/ai-traffic?days` · `/ai-crawlers?days` |
| Tenant seçici + satır seçimi | üst çubuk (her ekran) | `/dashboard/portfolio` |
| Aç → (satır) · Sil (satır) | Portföy | tenant seçimi · `DELETE /api/tenants/:id` |
| Yeni tenant / Yeni site ekle | Portföy · seçici | onboarding sihirbazı |
| Aksiyon kutucukları (açık + tamamlanan) | Genel Bakış · Görünürlük · Aksiyonlar | `PATCH …/actions/:key` |
| Yeniden tara | SEO | `POST …/technical-crawl/run` (429 bekleme süresi gösteriliyor) |
| Search Console bağla · Şimdi senkronla · Bağlantıyı kes | SEO | `/gsc/:id/connect` · `/sync` · `DELETE` |
| Toplu taslak ×2 · Grounded taslak üret | İçerik · Aksiyonlar | `POST …/content-drafts/generate` (403/402 ayrıştırılıyor) |
| Onayla · WordPress'e yayınla · Sayfayı aç | İçerik | `…/approve` · `…/publish` · `wpUrl` |
| WordPress bağlan / bağlantıyı kes | İçerik | `POST …/wordpress/connect` · `DELETE …/wordpress` |
| Eklentiyi indir (.zip) | Kurulum | `GET /api/v1/edge/injector/wordpress` |
| Kanal seçimi (WordPress / Cloudflare / Edge API) + Kopyala | Kurulum | istemci snippet + pano |
| Edge anahtarı oluştur / iptal | Kurulum | `POST` / `DELETE …/edge/tenants/:id/keys` |
| Aboneliği Onayla + fatura formu + paket seçimi | Faturalandırma | `POST /billing/checkout` (→ `/odeme`) |
| Hesabı sil · Değişiklikleri kaydet · İptal · avatar | Profil | `DELETE` / `PATCH /api/auth/me` |
| Doğrulama bağlantısını gönder | Ayarlar | `POST /auth/resend-verification` |
| Şifreyi güncelle | Ayarlar | `POST /auth/change-password` |
| 2FA etkinleştir / doğrula / kapat | Ayarlar | `/auth/2fa/*` |
| Tüm oturumları kapat | Ayarlar | `POST /auth/logout-all` |
| Üye davet et | Ayarlar | `POST /auth/invite` |
| Bildirim anahtarları ×4 | Ayarlar | `PATCH /api/auth/me` |
| Kaydet (white-label) | Ayarlar | `PATCH /auth/workspace/brand` |
| Tümünü okundu işaretle | zil | `POST /dashboard/notifications/read` |
| Yönetim: ara · planı güncelle · markayı kaydet · kullanıcı sil · tenant sil · DLQ replay/sil | Yönetim | `/api/admin/*` |
| 13 × "Tekrar dene" | tüm ekranlar | ilgili turu yeniden çalıştırıyor |

## B. Dürüst placeholder (4)

| Düğme | Ekran | Davranış |
|---|---|---|
| Rakip ekle | Rakipler | Rakipler sihirbazda keşfediliyor; pakette kapalıysa onu söylüyor |
| E-postayı güncelle | Ayarlar | Doğrulanmışsa gizleniyor, değilse "doğrulama gönder"e dönüşüyor |
| Logo yükle | Ayarlar | Dosya yükleme altyapısı yok → URL alanına dönüşüyor |
| Kaydet (white-label, Ajans dışı) | Ayarlar | "Ajans Ortaklığı paketinde açılıyor, teklif usulü" |

## C. Sessiz placeholder: **0**

08-12'deki 21 maddenin akıbeti: 5'i gerçek uca bağlandı (dönem seçicileri, Oluştur, Kopyala, Ara), 6'sı dürüst placeholder'a çevrildi, 10'u markup'tan kaldırıldı (sahte kart/indirim kodu, "Sonra hatırlat", "İncele →", kart kapatma ✕, ısı haritası, Yıllık dönem düğmesi, uydurma aksiyon düğmeleri).

## Koşullu kapalı (8) — paket kapatmışsa

Kapı **kademe değil, satın alınan paket** (`services/billing/planLimits.js`; üç self-servis paketin de kademesi PRO ama `seo-danismanlik` injector'ı kapatıyor):

| Kontrol | Kapatan limit | Kapalıyken |
|---|---|---|
| Edge anahtarı oluştur | `injector` | Form basılmıyor, sebebi + "Paketleri gör →" |
| Eklentiyi indir (.zip) | `injector` | Düğme duruyor, notu sebebi söylüyor |
| Toplu taslak ×2 · Grounded taslak üret | `contentDrafts` | Tıklayınca sebebini söylüyor |
| Rakip ekle · rakip kartları · SoV | `competitorsPerSite` | "bu pakette kapalı" |

---

## Bu turda ölçülen ve düzeltilen kusurlar (özet)

Kritik 3 · yüksek 5 · orta 12 · hafif 12 = **32 madde**. Ayrıntı ve gerekçeler `public/app.js` içindeki yorumlarda; nöbetçiler `test/panel-olu-kontroller.test.js` (30 test) ve `test/panel-no-prototype-data.test.js` (33 test).

## Tarayıcıda ölçülen sonuçlar (headless Chrome, 08-14)

- 13 ekran çiziliyor, **konsol hatası 0**, yakalanmamış istisna 0.
- `#screens` altında 103 etkileşimli öğe; **bağlanmamış (sessiz) öğe 0**.
- Yatay taşma **0**: 13 ekranın hepsi × {1512, 1400, 1024, 390}.
- `pointer:coarse` altında 44px'ten küçük dokunma hedefi **0** (öncesinde footer linki 23px, "Sil" 27px, dönem çipi ~37px).
- Aksiyon kutucuğuna tıklama gerçekten `PATCH /api/v1/insights/t1/actions/a1` atıyor; ilerleme "1 / 2" yazıyor.
- Tablo başlığı rengi ölçüldü: `rgb(107,114,128)` = `--sub` (beyaz üstünde **4,83**); önceki `--faint` **2,60** idi (AA eşiği 4,5).
- `/api/auth/me` 500 senaryosunda: Profil'de 9, Ayarlar'da 16 kontrol kapanıyor, iki ekranda da "Hesap bilgileri alınamadı" kutusu ve "Bazı bölümler yüklenemedi. Profil ve Ayarlar." bandı çıkıyor.
- Sıfır siteli senaryoda: boş durum + her ekranın kendi dürüst boş metni, bant yok, fatura formu (tenant'a bağlı değil) yerinde.

### Portföy ucu 500 senaryosu (regresyon turu)

- Kalıcı "Yükleniyor…" kabı **0** (ara ölçümde 1'di: yeni eklenen Search Console kartı hata dolgusu listesine yazılmamıştı).
- `#seoGsc` ve `#contentWp` → "Veriler alınamadı.", rozetleri "Bilinmiyor".
- Tenant'a bağlı olmayan üç bağlayıcı bu dalda da koşuyor: kota kartı, ödeme geçmişi ve plan kartları dolu, **"Aboneliği Onayla" bağlı** (öncesinde görünür ama ölüydü), Yönetim ekranındaki dört bölüm de dönen halkada kalmıyor.

> ⚠️ Ölçüm sahte `fetch` yanıtlarıyla yapıldı (gerçek sunucu/veritabanı değil). Uç sözleşmeleri değişirse bu tur tekrarlanmalı.
> ⚠️ **Yeni bir kap eklerken** `ekranlariHataylaDoldur` listesine de ekle; nöbetçi `test/panel-olu-kontroller.test.js` → "hata dalında hiçbir kap kalıcı Yükleniyor metninde donmuyor".
