// Benzerlik testleri: kopya kümeleri, cannibalization, iç bağlantı fırsatları.

#include "okami/similarity.hpp"
#include "okami/fingerprint.hpp"
#include "test_support.hpp"

#include <string>

using namespace okami;

namespace {

DocumentFingerprint makeDoc(const std::string& id, const std::string& text,
                            std::vector<std::string> topics = {},
                            std::vector<std::string> queries = {}) {
  DocumentFingerprint doc;
  doc.documentId = id;
  doc.simhash = simhash(text);
  doc.minhash = minhash(text);
  doc.topicIds = std::move(topics);
  doc.queryIds = std::move(queries);
  doc.textLength = text.size();
  return doc;
}

const std::string kText =
    "Çatı yalıtımı ile ısı kaybını azaltın. İstanbul ve çevresinde profesyonel "
    "yalıtım hizmeti veriyoruz. Uzman ekibimiz binanızı inceler ve uygun çözümü sunar. "
    "Isı yalıtımı faturanızı düşürür ve konforunuzu artırır.";

const std::string kOtherText =
    "Otomobil lastiği değişimi ve rot balans ayarı yapıyoruz. Ankara servisimizde "
    "randevu alabilirsiniz. Kış lastiği kampanyamız devam ediyor. Yedek parça "
    "garantisi ile güvenle çalışın.";

void testIdenticalDocumentsCluster() {
  const std::vector<DocumentFingerprint> docs{
      makeDoc("a", kText),
      makeDoc("b", kText),
      makeDoc("c", kOtherText),
  };
  const auto clusters = findDuplicateClusters(docs);
  CHECK_EQ(clusters.size(), std::size_t{1});
  CHECK_EQ(clusters[0].documentIds.size(), std::size_t{2});
  CHECK_EQ(clusters[0].documentIds[0], std::string("a"));
  CHECK_EQ(clusters[0].documentIds[1], std::string("b"));
}

void testEmptyDocumentsNeverCluster() {
  // ⚠️ İki boş sayfanın SimHash'i de 0'dır; kontrol olmasaydı içeriği henüz
  //    yazılmamış TÜM sayfalar birbirinin kopyası diye raporlanırdı.
  const std::vector<DocumentFingerprint> docs{
      makeDoc("a", ""),
      makeDoc("b", ""),
      makeDoc("c", ""),
  };
  CHECK(findDuplicateClusters(docs).empty());
}

void testDifferentDocumentsDoNotCluster() {
  const std::vector<DocumentFingerprint> docs{
      makeDoc("a", kText),
      makeDoc("b", kOtherText),
  };
  CHECK(findDuplicateClusters(docs).empty());
}

void testTransitiveClustering() {
  // a=b, b=c → hepsi TEK kümede olmalı (geçişli kapanış).
  const std::vector<DocumentFingerprint> docs{
      makeDoc("a", kText),
      makeDoc("b", kText),
      makeDoc("c", kText),
  };
  const auto clusters = findDuplicateClusters(docs);
  CHECK_EQ(clusters.size(), std::size_t{1});
  CHECK_EQ(clusters[0].documentIds.size(), std::size_t{3});
}

void testCannibalizationRequiresSharedQuery() {
  // Aynı içerik ama ORTAK SORGU YOK → cannibalization değil.
  const std::vector<DocumentFingerprint> docs{
      makeDoc("a", kText, {}, {"q1"}),
      makeDoc("b", kText, {}, {"q2"}),
  };
  CHECK(findCannibalization(docs, {0.5, 0.5}).empty());
}

void testCannibalizationRequiresSimilarity() {
  // ⚠️ Aynı sorguyu hedeflemek TEK BAŞINA cannibalization değil: ürün sayfası
  //    ile rehber yazısı aynı sorguda görünüp farklı niyetlere hizmet edebilir.
  const std::vector<DocumentFingerprint> docs{
      makeDoc("a", kText, {}, {"q1"}),
      makeDoc("b", kOtherText, {}, {"q1"}),
  };
  CHECK(findCannibalization(docs, {0.5, 0.5}).empty());
}

void testCannibalizationDetected() {
  const std::vector<DocumentFingerprint> docs{
      makeDoc("a", kText, {}, {"q1", "q2"}),
      makeDoc("b", kText, {}, {"q2", "q3"}),
  };
  const auto candidates = findCannibalization(docs, {0.7, 0.3});
  CHECK_EQ(candidates.size(), std::size_t{1});
  CHECK_EQ(candidates[0].sharedQueryIds.size(), std::size_t{1});
  CHECK_EQ(candidates[0].sharedQueryIds[0], std::string("q2"));
  // PageRank'i yüksek olan "daha güçlü" işaretlenir.
  CHECK_EQ(candidates[0].strongerDocumentId, std::string("a"));
}

void testCannibalizationTieBreakIsDeterministic() {
  const std::vector<DocumentFingerprint> docs{
      makeDoc("b", kText, {}, {"q1"}),
      makeDoc("a", kText, {}, {"q1"}),
  };
  // Eşit PageRank: kimlik sırası karar verir (determinizm).
  const auto candidates = findCannibalization(docs, {0.5, 0.5});
  CHECK_EQ(candidates.size(), std::size_t{1});
  CHECK_EQ(candidates[0].strongerDocumentId, std::string("a"));
}

void testLinkOpportunitySkipsExistingLinks() {
  const std::vector<DocumentFingerprint> docs{
      makeDoc("a", kText, {"t1", "t2"}),
      makeDoc("b", kText, {"t1", "t2"}),
  };
  // a zaten b'ye bağlı → o yön fırsat DEĞİL.
  const auto opportunities = findLinkOpportunities(docs, {{1}, {}}, {0.5, 0.5}, 10);
  for (const auto& opportunity : opportunities) {
    CHECK(!(opportunity.fromDocumentId == "a" && opportunity.toDocumentId == "b"));
  }
  // Ters yön hâlâ fırsat.
  CHECK_EQ(opportunities.size(), std::size_t{1});
  CHECK_EQ(opportunities[0].fromDocumentId, std::string("b"));
}

void testLinkOpportunityPrefersWeakTargets() {
  // ⚠️ Zaten en güçlü sayfaya bağlantı önermek, otoriteyi ihtiyacı olmayana
  //    taşımak olurdu. Zayıf hedef ÖNCE gelmeli.
  const std::vector<DocumentFingerprint> docs{
      makeDoc("a", kText, {"t1"}),
      makeDoc("guclu", kText, {"t1"}),
      makeDoc("zayif", kText, {"t1"}),
  };
  const auto opportunities = findLinkOpportunities(docs, {{}, {}, {}}, {0.5, 0.9, 0.05}, 10);
  CHECK(!opportunities.empty());
  // En yüksek öncelikli fırsatın hedefi zayıf sayfa olmalı.
  CHECK_EQ(opportunities[0].toDocumentId, std::string("zayif"));
}

void testLinkOpportunityRequiresTopicOverlap() {
  const std::vector<DocumentFingerprint> docs{
      makeDoc("a", kText, {"t1"}),
      makeDoc("b", kText, {"t9"}),
  };
  CHECK(findLinkOpportunities(docs, {{}, {}}, {0.5, 0.5}, 10).empty());
}

void testLinkOpportunityRespectsLimit() {
  std::vector<DocumentFingerprint> docs;
  for (int i = 0; i < 10; ++i) {
    docs.push_back(makeDoc("d" + std::to_string(i), kText, {"t1"}));
  }
  std::vector<std::vector<std::size_t>> links(docs.size());
  std::vector<double> ranks(docs.size(), 0.1);
  const auto opportunities = findLinkOpportunities(docs, links, ranks, 5);
  CHECK_EQ(opportunities.size(), std::size_t{5});
}

}  // namespace

int main() {
  testIdenticalDocumentsCluster();
  testEmptyDocumentsNeverCluster();
  testDifferentDocumentsDoNotCluster();
  testTransitiveClustering();
  testCannibalizationRequiresSharedQuery();
  testCannibalizationRequiresSimilarity();
  testCannibalizationDetected();
  testCannibalizationTieBreakIsDeterministic();
  testLinkOpportunitySkipsExistingLinks();
  testLinkOpportunityPrefersWeakTargets();
  testLinkOpportunityRequiresTopicOverlap();
  testLinkOpportunityRespectsLimit();
  return okami::test::finish("test_similarity");
}
