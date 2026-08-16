#include "okami/fingerprint.hpp"

#include <algorithm>
#include <array>
#include <bit>
#include <cstdio>
#include <limits>

namespace okami {

namespace {
// FNV-1a 64 standart sabitleri.
// ⚠️ offset basis = 0xcbf29ce484222325. Bu sayı 20 haneli; bir hane düşürmek
//    (14695981039346656037 yerine 1469598103934665603 yazmak) derleyici hatası
//    VERMEZ, yalnız "standart FNV-1a" olma iddiasını sessizce bozar. Bu depoda
//    tam olarak o oldu ve testteki bilinen vektör yakaladı.
constexpr std::uint64_t kFnvOffset = 14695981039346656037ULL;  // 0xcbf29ce484222325
constexpr std::uint64_t kFnvPrime = 1099511628211ULL;          // 0x100000001b3
}  // namespace

std::uint64_t fnv1a64(const std::string& data) {
  std::uint64_t hash = kFnvOffset;
  for (const char c : data) {
    hash ^= static_cast<std::uint64_t>(static_cast<unsigned char>(c));
    hash *= kFnvPrime;
  }
  return hash;
}

std::uint64_t fnv1a64Seeded(const std::string& data, std::uint64_t seed) {
  // Tohum başlangıç değerine karıştırılıyor; böylece k farklı permütasyon
  // deterministik ve birbirinden bağımsız olur.
  std::uint64_t hash = kFnvOffset ^ (seed * kFnvPrime);
  for (const char c : data) {
    hash ^= static_cast<std::uint64_t>(static_cast<unsigned char>(c));
    hash *= kFnvPrime;
  }
  return hash;
}

namespace {

/// UTF-8 dizisini çözer. Geçersiz baytta tek bayt tüketip 0xFFFD döner.
std::uint32_t decodeUtf8(const std::string& text, std::size_t& pos) {
  const unsigned char first = static_cast<unsigned char>(text[pos]);
  std::size_t extra = 0;
  std::uint32_t cp = 0;

  if (first < 0x80) { ++pos; return first; }
  else if ((first & 0xE0) == 0xC0) { extra = 1; cp = first & 0x1Fu; }
  else if ((first & 0xF0) == 0xE0) { extra = 2; cp = first & 0x0Fu; }
  else if ((first & 0xF8) == 0xF0) { extra = 3; cp = first & 0x07u; }
  else { ++pos; return 0xFFFD; }

  // Devam baytları için yer var mı? Yoksa dizi KESİK: tek bayt tüketip
  // değiştirme karakteri döndürüyoruz (okuma taşması yerine).
  if (pos + extra >= text.size()) {
    ++pos;
    return 0xFFFD;
  }
  for (std::size_t i = 1; i <= extra; ++i) {
    const unsigned char next = static_cast<unsigned char>(text[pos + i]);
    if ((next & 0xC0) != 0x80) { ++pos; return 0xFFFD; }
    cp = (cp << 6) | (next & 0x3Fu);
  }
  pos += extra + 1;
  return cp;
}

void encodeUtf8(std::string& out, std::uint32_t cp) {
  if (cp <= 0x7F) {
    out.push_back(static_cast<char>(cp));
  } else if (cp <= 0x7FF) {
    out.push_back(static_cast<char>(0xC0 | (cp >> 6)));
    out.push_back(static_cast<char>(0x80 | (cp & 0x3F)));
  } else if (cp <= 0xFFFF) {
    out.push_back(static_cast<char>(0xE0 | (cp >> 12)));
    out.push_back(static_cast<char>(0x80 | ((cp >> 6) & 0x3F)));
    out.push_back(static_cast<char>(0x80 | (cp & 0x3F)));
  } else {
    out.push_back(static_cast<char>(0xF0 | (cp >> 18)));
    out.push_back(static_cast<char>(0x80 | ((cp >> 12) & 0x3F)));
    out.push_back(static_cast<char>(0x80 | ((cp >> 6) & 0x3F)));
    out.push_back(static_cast<char>(0x80 | (cp & 0x3F)));
  }
}

/**
 * Deterministik, YERELDEN BAĞIMSIZ küçük harfe çevirme.
 *
 * ⚠️⚠️ NEDEN `std::tolower` DEĞİL: o fonksiyon YEREL'e bağlı. Aynı kaynak, aynı
 *    girdi, farklı sunucu yereli → farklı parmak izi. Bu motorun tek sözü
 *    determinizm olduğu için eşleme tablosunu kendimiz sabitliyoruz.
 *
 * ⚠️⚠️ TÜRKÇE'YE ÖZGÜ `I → ı` EŞLEMESİ BİLEREK YAPILMIYOR. Unicode'un
 *    varsayılanı `I → i`dir ve Türkçe kuralı UYGULAMAK, aynı motoru kullanan
 *    Türkçe olmayan içerikte yanlış sonuç üretirdi. Dile özgü normalizasyon
 *    Node katmanının işi (sözleşme alanı adı zaten `normalizedText`).
 *    Buradaki tek istisna U+0130 (İ): Unicode'a göre `i`ye iner ve Latin
 *    Extended-A'nın çift/tek kuralı onu YANLIŞLIKLA `ı` yapardı.
 */
std::uint32_t simpleLower(std::uint32_t cp) {
  if (cp >= 'A' && cp <= 'Z') return cp + 32;

  // Latin-1 Supplement: À-Þ → à-þ (× ve ÷ çarpma/bölme işaretleri hariç).
  if (cp >= 0x00C0 && cp <= 0x00DE && cp != 0x00D7) return cp + 0x20;

  // Latin Extended-A: çoğu çift kod noktası büyük, tek olan küçük.
  if (cp >= 0x0100 && cp <= 0x017F) {
    if (cp == 0x0130) return 0x0069;  // İ → i (Unicode; çift/tek kuralı ı verirdi)
    if (cp == 0x0131) return 0x0131;  // ı zaten küçük
    if ((cp & 1u) == 0u) return cp + 1;
    return cp;
  }

  return cp;
}

/// Kelime karakteri mi? (harf/rakam sayılan her şey)
bool isWordCodepoint(std::uint32_t cp) {
  if (cp >= 'a' && cp <= 'z') return true;
  if (cp >= 'A' && cp <= 'Z') return true;
  if (cp >= '0' && cp <= '9') return true;
  // ⚠️ ASCII üstü kod noktaları KELİME SAYILIR: Türkçe harfler ayırıcı
  //    sayılsaydı "yalıtım" üç parçaya bölünür ve benzerlik anlamsızlaşırdı.
  return cp >= 0x80;
}

}  // namespace

std::vector<std::string> tokenize(const std::string& text) {
  std::vector<std::string> tokens;
  std::string current;
  current.reserve(32);

  std::size_t pos = 0;
  while (pos < text.size()) {
    const std::uint32_t cp = decodeUtf8(text, pos);
    if (isWordCodepoint(cp)) {
      encodeUtf8(current, simpleLower(cp));
    } else if (!current.empty()) {
      tokens.push_back(current);
      current.clear();
    }
  }
  if (!current.empty()) tokens.push_back(current);
  return tokens;
}

std::vector<std::string> shingles(const std::vector<std::string>& tokens, std::size_t n) {
  std::vector<std::string> out;
  if (tokens.empty()) return out;

  if (tokens.size() < n) {
    // Kısa metin: tek shingle. Boş küme döndürmek, kısa sayfaların HEPSİNİ
    // birbirine "benzer" göstermenin (imza kümesi boş = kesişim tanımsız) yolu
    // olurdu.
    std::string joined;
    for (std::size_t i = 0; i < tokens.size(); ++i) {
      if (i) joined.push_back(' ');
      joined += tokens[i];
    }
    out.push_back(std::move(joined));
    return out;
  }

  out.reserve(tokens.size() - n + 1);
  for (std::size_t i = 0; i + n <= tokens.size(); ++i) {
    std::string joined;
    for (std::size_t j = 0; j < n; ++j) {
      if (j) joined.push_back(' ');
      joined += tokens[i + j];
    }
    out.push_back(std::move(joined));
  }
  return out;
}

std::uint64_t simhash(const std::string& text) {
  const std::vector<std::string> tokens = tokenize(text);
  if (tokens.empty()) return 0;

  const std::vector<std::string> grams = shingles(tokens);
  std::array<std::int64_t, 64> weights{};

  for (const std::string& gram : grams) {
    const std::uint64_t hash = fnv1a64(gram);
    for (std::size_t bit = 0; bit < 64; ++bit) {
      const bool isSet = (hash >> bit) & 1ULL;
      weights[bit] += isSet ? 1 : -1;
    }
  }

  std::uint64_t result = 0;
  for (std::size_t bit = 0; bit < 64; ++bit) {
    if (weights[bit] > 0) result |= (1ULL << bit);
  }
  return result;
}

std::vector<std::uint64_t> minhash(const std::string& text) {
  std::vector<std::uint64_t> signature(kMinHashSignatures, std::numeric_limits<std::uint64_t>::max());
  const std::vector<std::string> tokens = tokenize(text);
  if (tokens.empty()) return signature;

  const std::vector<std::string> grams = shingles(tokens);
  for (const std::string& gram : grams) {
    for (std::size_t i = 0; i < kMinHashSignatures; ++i) {
      const std::uint64_t hash = fnv1a64Seeded(gram, static_cast<std::uint64_t>(i) + 1ULL);
      if (hash < signature[i]) signature[i] = hash;
    }
  }
  return signature;
}

int hammingDistance(std::uint64_t a, std::uint64_t b) {
  return std::popcount(a ^ b);
}

double minhashSimilarity(const std::vector<std::uint64_t>& a, const std::vector<std::uint64_t>& b) {
  if (a.empty() || a.size() != b.size()) return 0.0;

  constexpr std::uint64_t kEmpty = std::numeric_limits<std::uint64_t>::max();
  std::size_t matches = 0;
  std::size_t compared = 0;
  for (std::size_t i = 0; i < a.size(); ++i) {
    // İki taraf da boşsa bu konum bilgi taşımıyor; "eşleşti" saymak boş iki
    // sayfayı %100 benzer gösterirdi.
    if (a[i] == kEmpty && b[i] == kEmpty) continue;
    ++compared;
    if (a[i] == b[i]) ++matches;
  }
  if (compared == 0) return 0.0;
  return static_cast<double>(matches) / static_cast<double>(compared);
}

std::string toHex64(std::uint64_t value) {
  std::array<char, 32> buf{};
  std::snprintf(buf.data(), buf.size(), "%016llx", static_cast<unsigned long long>(value));
  return buf.data();
}

}  // namespace okami
