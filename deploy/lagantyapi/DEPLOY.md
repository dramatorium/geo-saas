# Lagant Yapı — GEO Boost Deploy (manuel)

Bu site WordPress değil ve API henüz public değil → en uygun yöntem **manuel sunucu-tarafı enjeksiyon**.
İki dosya, iki adım.

## 1) JSON-LD'yi `<head>`'e ekle
`schema-head.html` içeriğini (4 `<script type="application/ld+json">` bloğu)
sitenin **`</head>` etiketinden hemen önce** yapıştır.
- Statik HTML site ise: `index.html` (ve mümkünse diğer sayfalar) `<head>` içine.
- Site oluşturucu/panel ise: "Özel head kodu / embed / `<head>` script" alanına (tüm siteye uygulanır).
- AI botları JS çalıştırmaz → şema HAM HTML'de olmalı (bu yüzden head'e, server-side).

## 2) `llms.txt`'i kök dizine yükle
`llms.txt` dosyasını sitenin **kök dizinine** (public_html / www) yükle →
`https://lagantyapi.com/llms.txt` adresinden açılmalı.
(İsteğe bağlı: `/.well-known/llms.txt` olarak da.)

## 3) Doğrula
- `https://lagantyapi.com` → sayfada sağ tık → **Kaynağı Görüntüle** → `ld+json` ara → blokları gör.
- `https://lagantyapi.com/llms.txt` → markdown içerik açılmalı.

## Not
Bu manuel yöntem **statik**tir (içerik değişince elle güncellenir). Otomatik
güncellenen kanallar (Cloudflare Worker / WP eklentisi) **public bir API** gerektirir
(şu an localhost). Pilot için manuel yeterli.
