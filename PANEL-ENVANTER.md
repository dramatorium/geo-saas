# Panel placeholder envanteri

**Tarih:** 2026-08-12 · **Kapsam:** `public/app.js` içindeki yeni panel (`.okp`), 13 ekran + admin.

## Nasıl ölçüldü

Üç kaynağı birleştirdim, çünkü hiçbiri tek başına doğru sonuç vermiyor:

1. **Markup taraması** (`data-screen` bölümleri içindeki `<button>` / `<input>` / `<textarea>`): 95 etkileşimli öğe.
2. **Runtime ölçümü** (tarayıcıda `onclick` atanmış mı): tek başına yanıltıcı, çünkü ölçüm oturumsuz yapıldığında bağlama fonksiyonları henüz çalışmamış oluyor.
3. **Kod okuma:** kilit nokta `wirePanelActions()`. Bu fonksiyon düğmeleri **id ile değil, METİN EŞLEŞMESİYLE** bağlıyor. Statik analiz bu yüzden "bağlı değil" diyordu.

> ⚠️ Metin eşleşmeli bağlama kırılgan: bir düğmenin yazısını değiştiren kişi, farkında olmadan işlevini de koparır. Envanterdeki "bağlı" satırların çoğu bu mekanizmaya dayanıyor.

## Özet

| Kategori | Adet | Anlamı |
|---|---|---|
| A. Bağlı, gerçek uç var | 18 | Çalışıyor |
| B. Dürüst placeholder | 2 | Tıklayınca "yakında" diyor |
| C. Sessiz placeholder | 21 | **Tıklayınca hiçbir şey olmuyor** |
| D. Ucu var, bağlı değil | 3 | En hızlı kazanç |
| Gezinme / sekme | 30 | Zaten işlevsel |

---

## A. Bağlı ve çalışıyor

| Düğme | Ekran | Uç |
|---|---|---|
| Yeni Tarama | Genel Bakış | `POST /api/tenants/:id/scan` |
| İlk taramayı başlat | Genel Bakış | aynı |
| Dışa Aktar | Genel Bakış, Görünürlük, Portföy | `GET /insights/:id/export` |
| Yeniden tara | SEO | `POST /technical-crawl/run` |
| Search Console bağla | SEO | `GET /gsc/:id/connect` |
| Grounded taslak üret · Toplu taslak · İçerik üret | İçerik, Aksiyonlar | `POST /content-drafts/generate` |
| Yeni tenant · Sil | Portföy | `POST /tenants`, `DELETE /:tenantId` |
| Kopyala | Kurulum | pano |
| Aboneliği Onayla | Faturalandırma | `POST /billing/checkout` |
| Hesabı sil | Profil | `DELETE /auth/me` |
| Değişiklikleri kaydet · İptal | Profil | `PATCH /auth/me` |
| Şifreyi güncelle | Ayarlar | `POST /auth/change-password` |
| 2FA'yı etkinleştir | Ayarlar | `POST /auth/2fa/*` |
| Tüm oturumları kapat | Ayarlar | `POST /auth/logout-all` |
| Üye davet et | Ayarlar | `POST /auth/invite` |
| Kaydet (white-label) | Ayarlar | `PATCH /auth/workspace/brand` |
| Bildirim anahtarları | Ayarlar | `PATCH /auth/me` |

## B. Dürüst placeholder (yanıltmıyor)

| Düğme | Ekran | Davranış |
|---|---|---|
| Rakip ekle | Rakipler | "Rakipler onboarding'de otomatik keşfedilir, tekil ekleme yakında" |
| E-postayı güncelle | Ayarlar | "E-posta değiştirme yakında" |

## C. Sessiz placeholder (tıklayınca hiçbir şey olmuyor)

Kullanıcının bozuk sandığı asıl grup burası.

| Düğme / alan | Ekran | Backend | Not |
|---|---|---|---|
| Haftalık · Aylık (dönem) | Genel Bakış | yok | Grafik aralığı seçici, hiçbir şeye bağlı değil |
| Günlük · Haftalık · Aylık | Görünürlük | yok | aynı |
| Sonra hatırlat | Genel Bakış | yok | Bildirim kartı |
| İncele → | Genel Bakış | yok | |
| ✕ (kart kapat) | Genel Bakış | yok | |
| Tekrar dene | Genel Bakış, Yakında | yok | Hata durumunda yeniden yükleme yapmıyor |
| Aylık · Yıllık | Faturalandırma | yok | Yıllık paket olmadığı için Yıllık zaten gizleniyor |
| Şimdi doğrula | İçerik | yok | |
| Öncesine dön | İçerik | yok | |
| Taslak oluştur · Düzenle | Aksiyonlar | kısmi | Üretim ucu var, tekil taslak akışı yok |
| Hizmet ekle · Yazar ekle | Aksiyonlar | yok | |
| Logo yükle | Ayarlar | yok | Dosya yükleme altyapısı yok (URL alanı var) |
| Oluştur (anahtar) | Kurulum, Yakında | kısmi | Anahtar üretme ucu var, düğme bağlı değil |
| Kopyala | Yakında | yok | |
| Ara | Admin | yok | Arama kutusu ve düğmesi ölü |

## D. Ucu hazır, yalnız bağlanmayı bekliyor

En düşük maliyetli üç iş:

| Düğme | Ekran | Hazır uç |
|---|---|---|
| Planı güncelle | Admin | `PATCH /admin/workspaces/:id/plan` |
| Markayı kaydet | Admin | `PATCH /admin/workspaces/:id/brand` |
| Oluştur (edge anahtarı) | Kurulum | edge key üretimi mevcut |

---

## Önerilen sıra

1. **D grubu** (3 düğme): ucu hazır, bağlamak kısa iş.
2. **C grubundaki dönem seçicileri** (Genel Bakış + Görünürlük, 5 düğme): kullanıcının en sık dokunacağı yer ve şu an sessiz.
3. **Geri kalan C grubu:** her biri için önce backend kararı gerekiyor. Ucu olmayanlar ya B grubuna çekilmeli (dürüst "yakında") ya da markup'tan kaldırılmalı.

> ⚠️ Ara çözüm olarak sessiz düğmeleri **gizlemek** cazip görünüyor ama 08-12'de öğrenildi: gizleme JS ile yapılınca oturumsuz iskelette görünmeye devam ediyor. Kaldırılacaksa markup'tan kaldırılmalı.
