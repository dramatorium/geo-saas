// Parmak izi testleri: determinizm, Türkçe içerik, boş içerik.

#include "okami/fingerprint.hpp"
#include "test_support.hpp"

#include <set>

using namespace okami;

namespace {

void testHashStability() {
  // ⚠️ SABİT DEĞERLER: FNV-1a 64'ün bilinen çıktıları. Karma fonksiyonu
  //    değişirse (ya da biri std::hash'e dönerse) bu test DÜŞER — ki amaç bu:
  //    parmak izleri sürümler arasında sabit kalmalı, yoksa eski snapshot'larla
  //    karşılaştırma anlamsızlaşır.
  CHECK_EQ(fnv1a64(""), 14695981039346656037ULL);
  CHECK_EQ(fnv1a64("a"), 12638187200555641996ULL);
  CHECK_EQ(fnv1a64("okami"), fnv1a64("okami"));
  CHECK(fnv1a64("okami") != fnv1a64("okamj"));
}

void testTokenizeTurkish() {
  const auto tokens = tokenize("Çatı yalıtımı, İstanbul'da!");
  // Türkçe harfler (çok baytlı UTF-8) belirteç İÇİNDE kalmalı ve
  // küçültme YERELDEN BAĞIMSIZ olarak uygulanmalı.
  CHECK_EQ(tokens.size(), std::size_t{4});
  CHECK_EQ(tokens[0], std::string("çatı"));
  CHECK_EQ(tokens[1], std::string("yalıtımı"));
  // İ (U+0130) → i: Unicode varsayılanı. Latin Extended-A'nın çift/tek kuralı
  // burada YANLIŞ sonuç (ı) verirdi; özel durum bilerek yazıldı.
  CHECK_EQ(tokens[2], std::string("istanbul"));

  // ASCII küçültme yapılıyor.
  const auto ascii = tokenize("Hello WORLD");
  CHECK_EQ(ascii[0], std::string("hello"));
  CHECK_EQ(ascii[1], std::string("world"));

  // Diğer Türkçe büyük harfler.
  const auto more = tokenize("ĞÜŞÖÇ");
  CHECK_EQ(more.size(), std::size_t{1});
  CHECK_EQ(more[0], std::string("ğüşöç"));
}

void testCaseFoldingIsLocaleIndependent() {
  // ⚠️ Aynı metnin büyük ve küçük yazımı AYNI parmak izini vermeli; yoksa
  //    başlığı büyük harfe çevrilmiş bir sayfa "yeni içerik" sanılırdı.
  CHECK_EQ(simhash("Çatı Yalıtımı İstanbul Hizmeti Profesyonel"),
           simhash("çatı yalıtımı istanbul hizmeti profesyonel"));
}

void testTruncatedUtf8DoesNotOverread() {
  // Kesik çok baytlı dizi: taşma olmadan işlenmeli.
  std::string truncated = "abc";
  truncated.push_back(static_cast<char>(0xC3));
  const auto tokens = tokenize(truncated);
  CHECK(!tokens.empty());
}

void testTokenizeEmpty() {
  CHECK(tokenize("").empty());
  CHECK(tokenize("   ,.;  ").empty());
}

void testShinglesShortText() {
  // Metin n'den kısaysa BOŞ küme dönmemeli: boş küme, kısa sayfaların hepsini
  // birbirine benzer gösterirdi.
  const auto tokens = tokenize("iki kelime");
  const auto grams = shingles(tokens, 3);
  CHECK_EQ(grams.size(), std::size_t{1});
  CHECK_EQ(grams[0], std::string("iki kelime"));
}

void testShinglesNormal() {
  const auto tokens = tokenize("bir iki uc dort");
  const auto grams = shingles(tokens, 3);
  CHECK_EQ(grams.size(), std::size_t{2});
  CHECK_EQ(grams[0], std::string("bir iki uc"));
  CHECK_EQ(grams[1], std::string("iki uc dort"));
}

void testSimhashDeterminism() {
  const std::string text = "Çatı yalıtımı ile ısı kaybını azaltın ve faturanızı düşürün.";
  const std::uint64_t a = simhash(text);
  const std::uint64_t b = simhash(text);
  CHECK_EQ(a, b);
  CHECK(a != 0);
}

void testSimhashEmptyIsZero() {
  CHECK_EQ(simhash(""), std::uint64_t{0});
}

void testSimhashSimilarTextsClose() {
  const std::string base =
      "Çatı yalıtımı ile ısı kaybını azaltın. Isı yalıtımı faturanızı düşürür. "
      "İstanbul ve çevresinde profesyonel hizmet veriyoruz. Uzman ekibimizle çalışın.";
  // Tek kelime farkı: Hamming uzaklığı KÜÇÜK olmalı.
  const std::string similar =
      "Çatı yalıtımı ile ısı kaybını azaltın. Isı yalıtımı faturanızı düşürür. "
      "İstanbul ve çevresinde profesyonel hizmet sunuyoruz. Uzman ekibimizle çalışın.";
  const std::string different =
      "Otomobil lastiği değişimi ve rot balans ayarı. Ankara servisimizde randevu alın. "
      "Kış lastiği kampanyası devam ediyor. Yedek parça garantisi sunuyoruz.";

  const int closeDistance = hammingDistance(simhash(base), simhash(similar));
  const int farDistance = hammingDistance(simhash(base), simhash(different));
  CHECK(closeDistance < farDistance);
}

void testMinhashDeterminismAndSize() {
  const auto a = minhash("çatı yalıtımı hizmeti istanbul bölgesinde");
  const auto b = minhash("çatı yalıtımı hizmeti istanbul bölgesinde");
  CHECK_EQ(a.size(), kMinHashSignatures);
  CHECK(a == b);
}

void testMinhashSimilarity() {
  const std::string base = "bir iki uc dort bes alti yedi sekiz dokuz on";
  const auto same = minhashSimilarity(minhash(base), minhash(base));
  CHECK_NEAR(same, 1.0, 1e-9);

  const auto different = minhashSimilarity(
      minhash("bir iki uc dort bes"),
      minhash("dokuz yuz elli alti yetmis"));
  CHECK(different < 0.5);
}

void testMinhashEmptyNotSimilar() {
  // İki boş metnin imzası da "boş"tur; %100 benzer SAYILMAMALI, yoksa içeriği
  // henüz yazılmamış sayfalar birbirinin kopyası diye raporlanır.
  const auto a = minhash("");
  const auto b = minhash("");
  CHECK_NEAR(minhashSimilarity(a, b), 0.0, 1e-9);
}

void testHexFormatting() {
  CHECK_EQ(toHex64(0), std::string("0000000000000000"));
  CHECK_EQ(toHex64(255), std::string("00000000000000ff"));
  CHECK_EQ(toHex64(0xdeadbeefULL).size(), std::size_t{16});
}

void testTokenOrderMattersForContent() {
  // Farklı sıradaki aynı kelimeler farklı shingle üretir (n-gram doğası).
  const std::set<std::uint64_t> hashes{
      simhash("bir iki uc dort bes"),
      simhash("bes dort uc iki bir"),
  };
  CHECK_EQ(hashes.size(), std::size_t{2});
}

}  // namespace

int main() {
  testHashStability();
  testTokenizeTurkish();
  testCaseFoldingIsLocaleIndependent();
  testTruncatedUtf8DoesNotOverread();
  testTokenizeEmpty();
  testShinglesShortText();
  testShinglesNormal();
  testSimhashDeterminism();
  testSimhashEmptyIsZero();
  testSimhashSimilarTextsClose();
  testMinhashDeterminismAndSize();
  testMinhashSimilarity();
  testMinhashEmptyNotSimilar();
  testHexFormatting();
  testTokenOrderMattersForContent();
  return okami::test::finish("test_fingerprint");
}
