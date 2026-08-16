// Motor: sürümlü JSON sözleşmesi girer, sürümlü JSON sözleşmesi çıkar.
//
// ⚠️⚠️ ÇIKIŞ KODLARI SÖZLEŞMENİN PARÇASI. Node orkestrasyon katmanı bunlara
//    göre karar veriyor; değiştirmek çağıranı sessizce bozar.
//
// ⚠️ BU MOTOR NE YAPMAZ: URL çekmez, DNS çözmez, dosya açmaz, ağa çıkmaz.
//    Yalnız stdin okur, stdout yazar. SSRF, yönlendirme ve kimlik doğrulama
//    güvenliği Node/render katmanında KALIYOR; buraya yalnız ÖNCEDEN NORMALİZE
//    EDİLMİŞ veri geliyor.

#pragma once

#include <cstddef>
#include <string>

namespace okami {

/// Girdi/çıktı sözleşme sürümü.
inline constexpr int kSchemaVersion = 1;
inline constexpr const char* kEngineVersion = "1.0.0";

/// Girdi üst sınırı (bayt). Node tarafı da aynı sınırı uyguluyor.
inline constexpr std::size_t kMaxInputBytes = 64u * 1024u * 1024u;
/// Çıktı üst sınırı (bayt).
inline constexpr std::size_t kMaxOutputBytes = 32u * 1024u * 1024u;
/// En fazla sayfa sayısı.
inline constexpr std::size_t kMaxPages = 200'000u;
/// Sayfa başına en fazla giden bağlantı.
inline constexpr std::size_t kMaxLinksPerPage = 5'000u;
/// Üretilecek en fazla iç bağlantı fırsatı.
inline constexpr std::size_t kMaxLinkOpportunities = 500u;

/// Çıkış kodu sözleşmesi.
enum ExitCode : int {
  kOk = 0,
  kMalformedInput = 1,   // JSON ayrıştırılamadı ya da şema ihlali
  kInputTooLarge = 2,    // girdi sınırı aşıldı
  kOutputTooLarge = 3,   // çıktı sınırı aşıldı
  kInternalError = 4,    // beklenmeyen iç hata
};

struct RunResult {
  int exitCode = kOk;
  std::string output;   // stdout'a yazılacak (yalnız makine-okur JSON)
  std::string logLine;  // stderr'e yazılacak (insan-okur, SIR İÇERMEZ)
};

/// Snapshot JSON'ını işler ve sonuç JSON'ı üretir.
RunResult run(const std::string& inputJson);

}  // namespace okami
