// İçerik parmak izleri: SimHash (64 bit) + MinHash (k imza).
//
// ⚠️⚠️ std::hash KULLANILMIYOR. Standart, `std::hash` çıktısının uygulamaya
//    özgü olmasına izin veriyor: aynı kaynak libstdc++ ve libc++ altında FARKLI
//    parmak izleri üretir, hatta aynı kütüphanenin iki sürümü arasında
//    değişebilir. Bu motorun tek sözü determinizm olduğu için karma
//    fonksiyonunu kendimiz sabitliyoruz (FNV-1a 64, açıkça yazılmış sabitler).
//
// ⚠️ TÜRKÇE İÇİN BAYT SEVİYESİNDE ÇALIŞIYORUZ. Küçük harfe çevirme yalnız ASCII
//    üzerinde yapılıyor; "İ"/"ı" gibi Türkçe eşlemeleri burada YAPMIYORUZ çünkü
//    normalizasyon Node katmanının işi (sözleşme "normalizedText" diyor). C++
//    tarafında yerel-duyarlı bir dönüşüm yapmak, aynı metnin farklı sunucularda
//    farklı parmak izi almasına yol açardı.

#pragma once

#include <cstdint>
#include <string>
#include <vector>

namespace okami {

// MinHash imza sayısı. Sabit: değişirse eski snapshot'larla karşılaştırma bozulur.
inline constexpr std::size_t kMinHashSignatures = 64;

// Shingle (kelime n-gram) boyu.
inline constexpr std::size_t kShingleSize = 3;

/// FNV-1a 64 — sabitleri açıkça yazılmış, platformdan bağımsız.
std::uint64_t fnv1a64(const std::string& data);
std::uint64_t fnv1a64Seeded(const std::string& data, std::uint64_t seed);

/// Metni belirteçlere ayırır (ASCII küçük harf + alfanümerik olmayan ayırıcı).
std::vector<std::string> tokenize(const std::string& text);

/// Kelime n-gramları (shingle). Metin n'den kısaysa tek shingle üretir.
std::vector<std::string> shingles(const std::vector<std::string>& tokens, std::size_t n = kShingleSize);

/// 64 bit SimHash.
std::uint64_t simhash(const std::string& text);

/// MinHash imzası (kMinHashSignatures adet).
std::vector<std::uint64_t> minhash(const std::string& text);

/// İki SimHash arasındaki Hamming uzaklığı (0-64).
int hammingDistance(std::uint64_t a, std::uint64_t b);

/// MinHash imzalarından tahmini Jaccard benzerliği (0.0-1.0).
double minhashSimilarity(const std::vector<std::uint64_t>& a, const std::vector<std::uint64_t>& b);

/// 64 bitlik değeri sabit 16 haneli küçük harf hex olarak yazar.
std::string toHex64(std::uint64_t value);

}  // namespace okami
