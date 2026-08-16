#include "okami/similarity.hpp"

#include <algorithm>
#include <numeric>
#include <unordered_set>

#include "okami/fingerprint.hpp"

namespace okami {

namespace {

/// Birleşim-bul (union-find): yakın kopya kümelerinin geçişli kapanışı için.
class DisjointSet {
 public:
  explicit DisjointSet(std::size_t n) : parent_(n) {
    std::iota(parent_.begin(), parent_.end(), std::size_t{0});
  }

  std::size_t find(std::size_t x) {
    while (parent_[x] != x) {
      parent_[x] = parent_[parent_[x]];  // yol sıkıştırma
      x = parent_[x];
    }
    return x;
  }

  void unite(std::size_t a, std::size_t b) {
    const std::size_t ra = find(a);
    const std::size_t rb = find(b);
    if (ra == rb) return;
    // ⚠️ KÜÇÜK KÖK KAZANIR (rastgele/rank değil): kümelerin temsilcisi
    //    deterministik olsun. Rank'a göre birleştirmek daha hızlı ama
    //    girdi sırasına göre farklı temsilci seçer.
    if (ra < rb) parent_[rb] = ra; else parent_[ra] = rb;
  }

 private:
  std::vector<std::size_t> parent_;
};

/// İki sıralı dizinin kesişimi (kanonik sırada).
std::vector<std::string> intersectSorted(std::vector<std::string> a, std::vector<std::string> b) {
  std::sort(a.begin(), a.end());
  a.erase(std::unique(a.begin(), a.end()), a.end());
  std::sort(b.begin(), b.end());
  b.erase(std::unique(b.begin(), b.end()), b.end());

  std::vector<std::string> out;
  std::set_intersection(a.begin(), a.end(), b.begin(), b.end(), std::back_inserter(out));
  return out;
}

/// Jaccard benzerliği (konu kimlikleri üzerinden).
double topicJaccard(const std::vector<std::string>& a, const std::vector<std::string>& b) {
  if (a.empty() || b.empty()) return 0.0;
  std::vector<std::string> sa = a;
  std::vector<std::string> sb = b;
  std::sort(sa.begin(), sa.end());
  sa.erase(std::unique(sa.begin(), sa.end()), sa.end());
  std::sort(sb.begin(), sb.end());
  sb.erase(std::unique(sb.begin(), sb.end()), sb.end());

  std::vector<std::string> inter;
  std::set_intersection(sa.begin(), sa.end(), sb.begin(), sb.end(), std::back_inserter(inter));
  const std::size_t unionSize = sa.size() + sb.size() - inter.size();
  if (unionSize == 0) return 0.0;
  return static_cast<double>(inter.size()) / static_cast<double>(unionSize);
}

}  // namespace

std::vector<SimilarityCluster> findDuplicateClusters(const std::vector<DocumentFingerprint>& docs) {
  std::vector<SimilarityCluster> clusters;
  const std::size_t n = docs.size();
  if (n < 2) return clusters;

  DisjointSet sets(n);
  // Küme başına en kötü (en düşük) benzerlik ve en yüksek Hamming izleniyor:
  // kullanıcıya "bu küme ne kadar sıkı" bilgisini vermek için.
  std::vector<double> pairMinSimilarity(n, 1.0);
  std::vector<int> pairMaxHamming(n, 0);

  for (std::size_t i = 0; i < n; ++i) {
    for (std::size_t j = i + 1; j < n; ++j) {
      // ⚠️ BOŞ İÇERİK ASLA KOPYA SAYILMAZ. İki boş sayfanın SimHash'i de 0'dır
      //    ve Hamming uzaklıkları 0 çıkar; kontrol olmasaydı içeriği henüz
      //    yazılmamış her sayfa birbirinin kopyası diye raporlanırdı.
      if (docs[i].textLength == 0 || docs[j].textLength == 0) continue;

      const int hamming = hammingDistance(docs[i].simhash, docs[j].simhash);
      if (hamming > kNearDuplicateHamming) continue;

      // İKİNCİ KAPI: SimHash ucuz ama yanlış pozitif üretebilir; MinHash ile
      // doğruluyoruz. Tek kapı bırakmak "kopya" iddiasını zayıflatırdı.
      const double jaccard = minhashSimilarity(docs[i].minhash, docs[j].minhash);
      if (jaccard < kNearDuplicateJaccard) continue;

      sets.unite(i, j);
      const std::size_t root = sets.find(i);
      pairMinSimilarity[root] = std::min(pairMinSimilarity[root], jaccard);
      pairMaxHamming[root] = std::max(pairMaxHamming[root], hamming);
    }
  }

  // Kümeleri topla (kanonik sırada).
  std::vector<std::vector<std::size_t>> grouped(n);
  for (std::size_t i = 0; i < n; ++i) grouped[sets.find(i)].push_back(i);

  for (std::size_t root = 0; root < n; ++root) {
    if (grouped[root].size() < 2) continue;
    SimilarityCluster cluster;
    for (const std::size_t idx : grouped[root]) cluster.documentIds.push_back(docs[idx].documentId);
    std::sort(cluster.documentIds.begin(), cluster.documentIds.end());
    cluster.minSimilarity = pairMinSimilarity[root];
    cluster.maxHamming = pairMaxHamming[root];
    clusters.push_back(std::move(cluster));
  }

  std::sort(clusters.begin(), clusters.end(), [](const SimilarityCluster& a, const SimilarityCluster& b) {
    return a.documentIds.front() < b.documentIds.front();
  });
  return clusters;
}

std::vector<CannibalizationCandidate> findCannibalization(
    const std::vector<DocumentFingerprint>& docs,
    const std::vector<double>& pageRank) {
  std::vector<CannibalizationCandidate> out;
  const std::size_t n = docs.size();

  for (std::size_t i = 0; i < n; ++i) {
    for (std::size_t j = i + 1; j < n; ++j) {
      const std::vector<std::string> shared = intersectSorted(docs[i].queryIds, docs[j].queryIds);
      if (shared.size() < kMinSharedQueries) continue;

      // ⚠️ AYNI SORGUYU HEDEFLEMEK TEK BAŞINA CANNIBALIZATION DEĞİL. İki sayfa
      //    aynı sorguda görünüp farklı niyetlere hizmet ediyor olabilir
      //    (ürün sayfası vs rehber yazısı). İçerik benzerliği de aranıyor.
      const double similarity = minhashSimilarity(docs[i].minhash, docs[j].minhash);
      if (similarity < kMinLinkSimilarity) continue;

      CannibalizationCandidate candidate;
      candidate.documentIdA = docs[i].documentId;
      candidate.documentIdB = docs[j].documentId;
      candidate.sharedQueryIds = shared;
      candidate.contentSimilarity = similarity;

      const double rankA = i < pageRank.size() ? pageRank[i] : 0.0;
      const double rankB = j < pageRank.size() ? pageRank[j] : 0.0;
      // Eşitlikte kimlik sırası karar veriyor: determinizm için.
      candidate.strongerDocumentId = (rankA > rankB || (rankA == rankB && docs[i].documentId < docs[j].documentId))
                                         ? docs[i].documentId
                                         : docs[j].documentId;
      out.push_back(std::move(candidate));
    }
  }

  std::sort(out.begin(), out.end(), [](const CannibalizationCandidate& a, const CannibalizationCandidate& b) {
    if (a.documentIdA != b.documentIdA) return a.documentIdA < b.documentIdA;
    return a.documentIdB < b.documentIdB;
  });
  return out;
}

std::vector<InternalLinkOpportunity> findLinkOpportunities(
    const std::vector<DocumentFingerprint>& docs,
    const std::vector<std::vector<std::size_t>>& existingLinks,
    const std::vector<double>& pageRank,
    std::size_t maxResults) {
  std::vector<InternalLinkOpportunity> out;
  const std::size_t n = docs.size();

  // Var olan bağlantıları hızlı sorgu için kümeye al.
  std::vector<std::unordered_set<std::size_t>> linked(n);
  for (std::size_t i = 0; i < n && i < existingLinks.size(); ++i) {
    linked[i].insert(existingLinks[i].begin(), existingLinks[i].end());
  }

  // En yüksek PageRank: hedefin "otorite ihtiyacını" normalize etmek için.
  const double maxRank = pageRank.empty() ? 0.0 : *std::max_element(pageRank.begin(), pageRank.end());

  for (std::size_t from = 0; from < n; ++from) {
    for (std::size_t to = 0; to < n; ++to) {
      if (from == to) continue;
      if (linked[from].count(to)) continue;  // zaten bağlı: fırsat değil

      const double similarity = topicJaccard(docs[from].topicIds, docs[to].topicIds);
      if (similarity < kMinLinkSimilarity) continue;

      const double targetRank = to < pageRank.size() ? pageRank[to] : 0.0;
      // ⚠️ ÖNCELİK = konu yakınlığı x hedefin otorite EKSİKLİĞİ. Zaten en
      //    güçlü sayfaya bağlantı önermek, otoriteyi ihtiyacı olmayana taşımak
      //    olurdu; formül bilerek zayıf sayfaları öne alıyor.
      const double need = maxRank > 0.0 ? (1.0 - (targetRank / maxRank)) : 1.0;
      InternalLinkOpportunity opportunity;
      opportunity.fromDocumentId = docs[from].documentId;
      opportunity.toDocumentId = docs[to].documentId;
      opportunity.topicSimilarity = similarity;
      opportunity.targetPageRank = targetRank;
      opportunity.priority = similarity * need;
      opportunity.sharedTopicIds = intersectSorted(docs[from].topicIds, docs[to].topicIds);
      out.push_back(std::move(opportunity));
    }
  }

  // Önceliğe göre azalan; eşitlikte kimlik sırası (determinizm).
  std::sort(out.begin(), out.end(), [](const InternalLinkOpportunity& a, const InternalLinkOpportunity& b) {
    if (a.priority != b.priority) return a.priority > b.priority;
    if (a.fromDocumentId != b.fromDocumentId) return a.fromDocumentId < b.fromDocumentId;
    return a.toDocumentId < b.toDocumentId;
  });

  if (out.size() > maxResults) out.resize(maxResults);
  return out;
}

}  // namespace okami
