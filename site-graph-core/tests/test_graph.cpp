// Grafik testleri: PageRank golden değerleri, derinlik, orphan/dead-end.

#include "okami/graph.hpp"
#include "test_support.hpp"

#include <algorithm>
#include <numeric>

using namespace okami;

namespace {

void testEmptyGraph() {
  const SiteGraph graph({}, {});
  const auto result = graph.analyze({});
  CHECK(result.pageRank.empty());
  CHECK(result.orphanIds.empty());
  CHECK(result.deadEndIds.empty());
}

void testPageRankSumsToOne() {
  // A -> B, B -> C, C -> A (döngü)
  const SiteGraph graph({"a", "b", "c"}, {{"b"}, {"c"}, {"a"}});
  const auto result = graph.analyze({"a"});
  const double total = std::accumulate(result.pageRank.begin(), result.pageRank.end(), 0.0);
  CHECK_NEAR(total, 1.0, 1e-9);
  // Simetrik döngüde herkes eşit.
  CHECK_NEAR(result.pageRank[0], 1.0 / 3.0, 1e-6);
  CHECK_NEAR(result.pageRank[1], 1.0 / 3.0, 1e-6);
  CHECK_NEAR(result.pageRank[2], 1.0 / 3.0, 1e-6);
}

void testPageRankGoldenValues() {
  // BİLİNEN KÜÇÜK GRAF (golden): a -> b, a -> c, b -> c, c -> a
  // Bu, PageRank literatüründe klasik bir örnek; damping 0.85 ile analitik
  // çözümü aşağıdaki değerlere yakınsar.
  const SiteGraph graph({"a", "b", "c"}, {{"b", "c"}, {"c"}, {"a"}});
  const auto result = graph.analyze({"a"});

  const double total = std::accumulate(result.pageRank.begin(), result.pageRank.end(), 0.0);
  CHECK_NEAR(total, 1.0, 1e-9);

  // c en çok gelen bağlantıya sahip → en yüksek.
  CHECK(result.pageRank[2] > result.pageRank[0]);
  CHECK(result.pageRank[0] > result.pageRank[1]);

  // Golden: bu değerler kural seti değişirse DÜŞER (kasıtlı).
  CHECK_NEAR(result.pageRank[0], 0.387, 0.002);  // a
  CHECK_NEAR(result.pageRank[1], 0.214, 0.002);  // b
  CHECK_NEAR(result.pageRank[2], 0.399, 0.002);  // c
  CHECK(result.converged);
}

void testDanglingNodeMassPreserved() {
  // ⚠️ b çıkışsız (dangling). Kütlesi dağıtılmazsa toplam 1'in ALTINA düşer ve
  //    sonuçlar kıyaslanamaz hâle gelir.
  const SiteGraph graph({"a", "b"}, {{"b"}, {}});
  const auto result = graph.analyze({"a"});
  const double total = std::accumulate(result.pageRank.begin(), result.pageRank.end(), 0.0);
  CHECK_NEAR(total, 1.0, 1e-9);
}

void testSelfLinkIgnored() {
  // Kendine bağlantı otorite üretmemeli.
  const SiteGraph withSelf({"a", "b"}, {{"a", "b"}, {"a"}});
  const SiteGraph without({"a", "b"}, {{"b"}, {"a"}});
  const auto r1 = withSelf.analyze({"a"});
  const auto r2 = without.analyze({"a"});
  CHECK_NEAR(r1.pageRank[0], r2.pageRank[0], 1e-9);
  CHECK_NEAR(r1.pageRank[1], r2.pageRank[1], 1e-9);
}

void testUnknownTargetsIgnored() {
  // Site dışı hedefler grafiğe girmemeli.
  const SiteGraph graph({"a", "b"}, {{"b", "https://baska.example/x", "yok"}, {}});
  CHECK_EQ(graph.edgeCount(), std::size_t{1});
}

void testDuplicateLinksCountOnce() {
  const SiteGraph graph({"a", "b"}, {{"b", "b", "b"}, {}});
  CHECK_EQ(graph.edgeCount(), std::size_t{1});
}

void testClickDepth() {
  // a -> b -> c ; d bağlantısız
  const SiteGraph graph({"a", "b", "c", "d"}, {{"b"}, {"c"}, {}, {}});
  const auto result = graph.analyze({"a"});
  CHECK_EQ(result.clickDepth[0], 0);
  CHECK_EQ(result.clickDepth[1], 1);
  CHECK_EQ(result.clickDepth[2], 2);
  CHECK_EQ(result.clickDepth[3], kUnreachableDepth);
}

void testMultipleRoots() {
  const SiteGraph graph({"a", "b", "c"}, {{"c"}, {"c"}, {}});
  const auto result = graph.analyze({"a", "b"});
  CHECK_EQ(result.clickDepth[0], 0);
  CHECK_EQ(result.clickDepth[1], 0);
  CHECK_EQ(result.clickDepth[2], 1);
}

void testOrphanExcludesRoot() {
  // ⚠️ Ana sayfaya kimse iç bağlantı vermeyebilir ama o YETİM DEĞİLDİR.
  //    Kökü dışlamasaydık her sitede ana sayfa "orphan" diye raporlanırdı.
  const SiteGraph graph({"a", "b", "c"}, {{"b"}, {}, {}});
  const auto result = graph.analyze({"a"});
  CHECK_EQ(result.orphanIds.size(), std::size_t{1});
  CHECK_EQ(result.orphanIds[0], std::string("c"));
}

void testDeadEnds() {
  const SiteGraph graph({"a", "b", "c"}, {{"b", "c"}, {}, {}});
  const auto result = graph.analyze({"a"});
  CHECK_EQ(result.deadEndIds.size(), std::size_t{2});
  CHECK_EQ(result.deadEndIds[0], std::string("b"));
  CHECK_EQ(result.deadEndIds[1], std::string("c"));
}

void testLargeGraphTerminates() {
  // 5000 düğümlü zincir: makul sürede bitmeli ve kütle korunmalı.
  constexpr std::size_t n = 5000;
  std::vector<std::string> ids;
  std::vector<std::vector<std::string>> links;
  ids.reserve(n);
  links.reserve(n);
  for (std::size_t i = 0; i < n; ++i) {
    // Sıfır dolgulu kimlik: kanonik sıralama sayısal sırayla aynı olsun.
    std::string id = std::to_string(i);
    id = std::string(6 - std::min<std::size_t>(6, id.size()), '0') + id;
    ids.push_back("d" + id);
  }
  for (std::size_t i = 0; i < n; ++i) {
    links.push_back(i + 1 < n ? std::vector<std::string>{ids[i + 1]} : std::vector<std::string>{});
  }

  const SiteGraph graph(ids, links);
  const auto result = graph.analyze({ids[0]});
  const double total = std::accumulate(result.pageRank.begin(), result.pageRank.end(), 0.0);
  CHECK_NEAR(total, 1.0, 1e-6);
  CHECK_EQ(result.deadEndIds.size(), std::size_t{1});
}

}  // namespace

int main() {
  testEmptyGraph();
  testPageRankSumsToOne();
  testPageRankGoldenValues();
  testDanglingNodeMassPreserved();
  testSelfLinkIgnored();
  testUnknownTargetsIgnored();
  testDuplicateLinksCountOnce();
  testClickDepth();
  testMultipleRoots();
  testOrphanExcludesRoot();
  testDeadEnds();
  testLargeGraphTerminates();
  return okami::test::finish("test_graph");
}
