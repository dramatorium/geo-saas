// Benzerlik kümeleri, cannibalization adayları ve iç bağlantı fırsatları.
//
// ⚠️⚠️ BU MOTOR "NE YAPILMALI" DEMEZ, "NE BENZİYOR" DER. Kümeleri birleştirme,
//    sayfa silme ya da yönlendirme kararı ÜRÜN katmanının ve kullanıcının işi.
//    Buradan çıkan her şey ADAY'dır; adı da öyle (`candidates`, `opportunities`).
//
// ⚠️ EŞİKLER AÇIKÇA YAZILI VE ÇIKTIYA KONUYOR. "Bu iki sayfa kopya" demek bir
//    eşik kararıdır; eşiği gizlemek, kullanıcının sonucu değerlendirmesini
//    imkânsız kılardı.

#pragma once

#include <cstdint>
#include <string>
#include <vector>

namespace okami {

/// SimHash Hamming uzaklığı bu değerin ALTINDA ise "yakın kopya" adayı.
/// 64 bitin 3'ü = %95 bit örtüşmesi; sektörde yaygın ve tutucu bir eşik.
inline constexpr int kNearDuplicateHamming = 3;

/// MinHash tahmini Jaccard bu değerin ÜSTÜNDE ise kopya adayı doğrulanır.
inline constexpr double kNearDuplicateJaccard = 0.85;

/// Cannibalization için asgari ortak sorgu sayısı.
inline constexpr std::size_t kMinSharedQueries = 1;

/// İç bağlantı fırsatı için asgari konu benzerliği.
inline constexpr double kMinLinkSimilarity = 0.25;

/* ⚠️⚠️ CANNIBALIZATION ÇIKTI TAVANI (08-28). Bu arama da çift bazlı, yani
   en kötü hâlde n^2 aday üretir; tavansız biriktirmek `kMaxPages` ölçeğinde
   gigabaytlara çıkıyordu (ölçüldü). Tavan `kMaxLinkOpportunities` ile aynı
   büyüklükte tutuldu: iki liste de aynı ekranda, aynı amaçla okunuyor.
   ⚠️ Tavana takılan koşu SESSİZ KALMIYOR: motor çıktısında
      `metrics.cannibalizationTruncated` var. Bu depoda sessiz kesme ölçülmüş
      bir hata sınıfı ("yanlış" değil, "yanlış olduğu görünmez"). */
inline constexpr std::size_t kMaxCannibalizationCandidates = 500u;

struct DocumentFingerprint {
  std::string documentId;
  std::uint64_t simhash = 0;
  std::vector<std::uint64_t> minhash;
  std::vector<std::string> topicIds;
  std::vector<std::string> queryIds;
  std::size_t textLength = 0;
};

struct SimilarityCluster {
  std::vector<std::string> documentIds;  // kanonik sırada
  double minSimilarity = 0.0;
  int maxHamming = 0;
};

struct CannibalizationCandidate {
  std::string documentIdA;
  std::string documentIdB;
  std::vector<std::string> sharedQueryIds;
  double contentSimilarity = 0.0;
  /// Hangi sayfanın daha otoriter olduğu (PageRank karşılaştırması).
  std::string strongerDocumentId;
};

struct InternalLinkOpportunity {
  std::string fromDocumentId;
  std::string toDocumentId;
  double topicSimilarity = 0.0;
  double targetPageRank = 0.0;
  /// Öncelik = konu benzerliği x hedefin otorite ihtiyacı.
  double priority = 0.0;
  std::vector<std::string> sharedTopicIds;
};

/// Yakın kopya kümeleri (birleşim-bul ile geçişli kapanış).
std::vector<SimilarityCluster> findDuplicateClusters(const std::vector<DocumentFingerprint>& docs);

/* ⚠️ `totalFound` = tavan uygulanmadan ÖNCE eşiği geçen aday sayısı. Çağıran
   bunu "kesildi mi" sorusunu yanıtlamak için kullanıyor; nullptr geçilebilir. */

/// Aynı sorguyu hedefleyen benzer sayfalar (en fazla `maxResults` kayıt).
std::vector<CannibalizationCandidate> findCannibalization(
    const std::vector<DocumentFingerprint>& docs,
    const std::vector<double>& pageRank,
    std::size_t maxResults = kMaxCannibalizationCandidates,
    std::size_t* totalFound = nullptr);

/// İç bağlantı fırsatları: konu olarak yakın ama HENÜZ BAĞLI OLMAYAN çiftler.
std::vector<InternalLinkOpportunity> findLinkOpportunities(
    const std::vector<DocumentFingerprint>& docs,
    const std::vector<std::vector<std::size_t>>& existingLinks,
    const std::vector<double>& pageRank,
    std::size_t maxResults,
    std::size_t* totalFound = nullptr);

}  // namespace okami
