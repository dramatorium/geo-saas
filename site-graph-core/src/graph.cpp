#include "okami/graph.hpp"

#include <algorithm>
#include <cmath>
#include <deque>

namespace okami {

SiteGraph::SiteGraph(std::vector<std::string> documentIds,
                     const std::vector<std::vector<std::string>>& links) {
  nodes_.reserve(documentIds.size());
  for (std::size_t i = 0; i < documentIds.size(); ++i) {
    index_.emplace(documentIds[i], i);
    nodes_.push_back(GraphNode{documentIds[i], {}});
  }
  incoming_.resize(nodes_.size());

  for (std::size_t i = 0; i < nodes_.size() && i < links.size(); ++i) {
    // Kanonik kenar listesi: bilinmeyen hedefler atılır, kendine bağlantı
    // atılır, yinelenenler tekilleştirilir, sonuç SIRALANIR.
    std::vector<std::size_t> targets;
    targets.reserve(links[i].size());
    for (const std::string& target : links[i]) {
      const auto it = index_.find(target);
      if (it == index_.end()) continue;   // site dışı ya da bilinmeyen hedef
      if (it->second == i) continue;      // kendine bağlantı otorite üretmez
      targets.push_back(it->second);
    }
    std::sort(targets.begin(), targets.end());
    targets.erase(std::unique(targets.begin(), targets.end()), targets.end());

    for (const std::size_t target : targets) incoming_[target].push_back(i);
    edgeCount_ += targets.size();
    nodes_[i].outgoing = std::move(targets);
  }

  // Gelen kenar listeleri de sıralanıyor: PageRank toplaması bu sırada yapılacak.
  for (auto& list : incoming_) {
    std::sort(list.begin(), list.end());
    list.erase(std::unique(list.begin(), list.end()), list.end());
  }
}

std::size_t SiteGraph::indexOf(const std::string& documentId) const {
  const auto it = index_.find(documentId);
  return it == index_.end() ? nodes_.size() : it->second;
}

std::vector<double> SiteGraph::computePageRank(int& iterations, bool& converged) const {
  const std::size_t n = nodes_.size();
  iterations = 0;
  converged = false;
  if (n == 0) return {};

  const double initial = 1.0 / static_cast<double>(n);
  std::vector<double> rank(n, initial);
  std::vector<double> next(n, 0.0);

  for (int iter = 0; iter < kMaxIterations; ++iter) {
    // ⚠️ ÇIKIŞSIZ DÜĞÜMLERİN (dangling) ağırlığı KAYBOLMAMALI. Toplamı ayrı
    //    biriktirip herkese eşit dağıtıyoruz; yoksa her turda toplam kütle
    //    azalır ve sonuçlar ne toplam 1 olur ne de kıyaslanabilir.
    double danglingMass = 0.0;
    for (std::size_t i = 0; i < n; ++i) {
      if (nodes_[i].outgoing.empty()) danglingMass += rank[i];
    }

    const double teleport = (1.0 - kDamping) / static_cast<double>(n);
    const double danglingShare = kDamping * danglingMass / static_cast<double>(n);

    for (std::size_t i = 0; i < n; ++i) {
      // Toplama KANONİK SIRADA (incoming_ sıralı): kayan nokta toplaması
      // birleşmeli olmadığı için sıra sonucu değiştirir.
      double sum = 0.0;
      for (const std::size_t from : incoming_[i]) {
        const std::size_t outDegree = nodes_[from].outgoing.size();
        if (outDegree == 0) continue;  // dangling zaten ayrı dağıtıldı
        sum += rank[from] / static_cast<double>(outDegree);
      }
      next[i] = teleport + danglingShare + kDamping * sum;
    }

    double delta = 0.0;
    for (std::size_t i = 0; i < n; ++i) delta += std::fabs(next[i] - rank[i]);

    rank.swap(next);
    iterations = iter + 1;
    if (delta < kConvergenceEpsilon) { converged = true; break; }
  }

  return rank;
}

std::vector<int> SiteGraph::computeClickDepth(const std::vector<std::string>& roots) const {
  std::vector<int> depth(nodes_.size(), kUnreachableDepth);
  if (nodes_.empty()) return depth;

  // Kökler kanonik sırada işleniyor (girdi sırası sonucu etkilemesin).
  std::vector<std::size_t> rootIndices;
  for (const std::string& root : roots) {
    const std::size_t idx = indexOf(root);
    if (idx < nodes_.size()) rootIndices.push_back(idx);
  }
  std::sort(rootIndices.begin(), rootIndices.end());
  rootIndices.erase(std::unique(rootIndices.begin(), rootIndices.end()), rootIndices.end());

  std::deque<std::size_t> queue;
  for (const std::size_t idx : rootIndices) {
    depth[idx] = 0;
    queue.push_back(idx);
  }

  // BFS: kenarlar zaten sıralı, yani gezinme sırası da deterministik.
  while (!queue.empty()) {
    const std::size_t current = queue.front();
    queue.pop_front();
    for (const std::size_t target : nodes_[current].outgoing) {
      if (depth[target] != kUnreachableDepth) continue;
      depth[target] = depth[current] + 1;
      queue.push_back(target);
    }
  }

  return depth;
}

GraphResult SiteGraph::analyze(const std::vector<std::string>& rootDocumentIds) const {
  GraphResult result;
  result.edgeCount = edgeCount_;
  result.pageRank = computePageRank(result.iterations, result.converged);
  result.clickDepth = computeClickDepth(rootDocumentIds);

  for (std::size_t i = 0; i < nodes_.size(); ++i) {
    // ORPHAN: hiç gelen iç bağlantısı olmayan sayfa.
    // ⚠️ KÖK SAYFALAR ORPHAN SAYILMAZ: ana sayfaya kimse iç bağlantı vermeyebilir
    //    ama o sayfa tanım gereği giriş noktasıdır. Kök listesini dışlamasaydık
    //    her sitede ana sayfa "yetim" diye raporlanır ve bulgu güvenilirliğini
    //    yitirirdi.
    const bool isRoot = result.clickDepth[i] == 0;
    if (incoming_[i].empty() && !isRoot) {
      result.orphanIds.push_back(nodes_[i].documentId);
    }
    // DEAD-END: hiç giden iç bağlantısı olmayan sayfa.
    if (nodes_[i].outgoing.empty()) {
      result.deadEndIds.push_back(nodes_[i].documentId);
    }
  }

  // Kimlikler zaten kanonik sırada geldiği için çıktı da sıralı.
  return result;
}

}  // namespace okami
