// Yönlendirilmiş site bağlantı grafiği: PageRank, tıklama derinliği,
// orphan ve dead-end tespiti.
//
// ⚠️⚠️ DETERMİNİZM BU DOSYANIN TEK SÖZÜ. Kayan nokta toplaması BİRLEŞMELİ
//    DEĞİLDİR: (a+b)+c ile a+(b+c) farklı sonuç verebilir. Bu yüzden
//    düğümler documentId'ye göre SIRALANIYOR ve tüm toplamalar bu kanonik
//    sırada yapılıyor. Girdi sırası değişse bile çıktı bit-bit aynı kalır;
//    testte kilitli.
//
// ⚠️ SABİT PARAMETRE: damping 0.85, en fazla 100 tur, epsilon 1e-10. "Yakınsayana
//    kadar" demek yeterli değil; iki koşu farklı sayıda tur atarsa sonuç
//    mikroskobik ama ÖLÇÜLEBİLİR biçimde farklılaşır.

#pragma once

#include <cstdint>
#include <string>
#include <unordered_map>
#include <vector>

namespace okami {

inline constexpr double kDamping = 0.85;
inline constexpr int kMaxIterations = 100;
inline constexpr double kConvergenceEpsilon = 1e-10;

/// Tıklama derinliği hesaplanamayan (köke bağlı olmayan) sayfalar için işaret.
inline constexpr int kUnreachableDepth = -1;

struct GraphNode {
  std::string documentId;
  std::vector<std::size_t> outgoing;  // kanonik indeks listesi (tekilleştirilmiş)
};

struct GraphResult {
  std::vector<double> pageRank;       // node indeksine göre
  std::vector<int> clickDepth;        // kUnreachableDepth = erişilemez
  std::vector<std::string> orphanIds;
  std::vector<std::string> deadEndIds;
  std::size_t edgeCount = 0;
  int iterations = 0;
  bool converged = false;
};

/// Grafiği kurar. `nodes` documentId'ye göre SIRALI olmalıdır (kanonik sıra).
class SiteGraph {
 public:
  /// @param documentIds  kanonik (sıralı) doküman kimlikleri
  /// @param links        her doküman için giden bağlantı hedefleri (documentId)
  SiteGraph(std::vector<std::string> documentIds,
            const std::vector<std::vector<std::string>>& links);

  [[nodiscard]] std::size_t size() const { return nodes_.size(); }
  [[nodiscard]] const std::vector<GraphNode>& nodes() const { return nodes_; }
  [[nodiscard]] std::size_t edgeCount() const { return edgeCount_; }

  /// Bilinen bir documentId'nin indeksi; yoksa `size()`.
  [[nodiscard]] std::size_t indexOf(const std::string& documentId) const;

  /// Deterministik PageRank + derinlik + orphan/dead-end.
  [[nodiscard]] GraphResult analyze(const std::vector<std::string>& rootDocumentIds) const;

 private:
  std::vector<GraphNode> nodes_;
  std::unordered_map<std::string, std::size_t> index_;
  std::vector<std::vector<std::size_t>> incoming_;
  std::size_t edgeCount_ = 0;

  [[nodiscard]] std::vector<double> computePageRank(int& iterations, bool& converged) const;
  [[nodiscard]] std::vector<int> computeClickDepth(const std::vector<std::string>& roots) const;
};

}  // namespace okami
