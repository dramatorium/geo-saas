#include "okami/similarity.hpp"

#include <algorithm>
#include <numeric>
#include <unordered_set>
#include <utility>

#include "okami/fingerprint.hpp"

namespace okami {

namespace {

/// Birleşim-bul (union-find): yakın kopya kümelerinin geçişli kapanışı için.
class DisjointSet {
 public:
  /// `unite` sonucu: yeni kök ve birleşmede KAYBEDEN kök.
  /// Zaten aynı kümedeyseler ikisi de aynı değeri taşır.
  struct UniteResult {
    std::size_t root = 0;
    std::size_t merged = 0;
  };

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

  /* ⚠️⚠️ KAYBEDEN KÖK ÇAĞIRANA BİLDİRİLİYOR (08-28 hata düzeltmesi). Eskiden
     `unite` void'di; çağıran istatistikleri (`minSimilarity`/`maxHamming`)
     yalnız YENİ köke yazıyordu. İki KURULU küme birleşince kaybeden kökte
     birikmiş olan en düşük benzerlik ve en yüksek Hamming sessizce düşüyordu:
     küme kullanıcıya olduğundan DAHA SIKI görünüyordu (ölçüldü: gerçek en
     düşük benzerlik %80 iken %95 raporlanıyordu). Kullanıcı tam da bu sayıya
     bakıp "bu sayfaları birleştireyim mi" kararını veriyor, yani kayıp
     istatistik doğrudan yanlış karar üretiyor.
     ⚠️ Alternatif (çift bazında saklayıp gruplamadan sonra yeniden hesaplamak)
        bilerek SEÇİLMEDİ: o yol çift sayısı kadar, yani O(n^2) bellek ister ve
        bu dosyanın diğer düzeltmesi (tavansız birikim) tam olarak onu
        kapatıyor. */
  UniteResult unite(std::size_t a, std::size_t b) {
    const std::size_t ra = find(a);
    const std::size_t rb = find(b);
    if (ra == rb) return {ra, ra};
    // ⚠️ KÜÇÜK KÖK KAZANIR (rastgele/rank değil): kümelerin temsilcisi
    //    deterministik olsun. Rank'a göre birleştirmek daha hızlı ama
    //    girdi sırasına göre farklı temsilci seçer.
    if (ra < rb) {
      parent_[rb] = ra;
      return {ra, rb};
    }
    parent_[ra] = rb;
    return {rb, ra};
  }

 private:
  std::vector<std::size_t> parent_;
};

/* ⚠️⚠️ SABİT TAVANLI "EN İYİ N" TOPLAYICI (08-28 bellek düzeltmesi). Fırsat ve
   cannibalization aramaları ara sonucu TAVANSIZ biriktirip kırpmayı ancak
   SIRALAMADAN SONRA yapıyordu, yani en kötü hâlde n^2 kayıt bellekte
   duruyordu. Ölçüldü (/usr/bin/time -l, tek konu etiketi, düzeltmeden önce):
   N=1000 -> 234 MB, N=2000 -> 924 MB, N=3000 -> 2.269 MB; `kMaxPages` sınırı
   ile aynı eğri gigabaytlara gidiyor. Kutu 2 çekirdek / 8 GB ve motor api
   sürecinin çocuğu, yani OOM tek bir kiracının verisiyle tetiklenebilirdi.
   ⚠️ Yığın (heap) tepesinde ELDE TUTULANLARIN EN KÖTÜSÜ duruyor: yeni aday
      ondan iyiyse tepe atılıp aday konuyor. Böylece bellek her zaman `limit`
      kadar; tam liste HİÇ kurulmuyor.
   ⚠️ Sonuç determinist: `Better` tam sıralama (eşitlik kimliklerle
      kırılıyor), o yüzden hangi adayın hangi sırada geldiği seçilen kümeyi
      değiştirmiyor. */
template <typename T, typename Better>
class TopN {
 public:
  TopN(std::size_t limit, Better better) : limit_(limit), better_(better) {
    items_.reserve(limit_ < 1024 ? limit_ : 1024);
  }

  void offer(T value) {
    ++seen_;
    if (limit_ == 0) return;
    if (items_.size() < limit_) {
      items_.push_back(std::move(value));
      std::push_heap(items_.begin(), items_.end(), better_);
      return;
    }
    // items_.front(): elde tutulanların EN KÖTÜSÜ (yığının tepesi).
    if (!better_(value, items_.front())) return;
    std::pop_heap(items_.begin(), items_.end(), better_);
    items_.back() = std::move(value);
    std::push_heap(items_.begin(), items_.end(), better_);
  }

  /// Elde tutulanları `Better` sırasında döndürür (yığın sırası anlamsızdır).
  std::vector<T> take() {
    std::sort(items_.begin(), items_.end(), better_);
    return std::move(items_);
  }

  /// Tavan uygulanmadan önce eşiği geçen toplam aday sayısı.
  std::size_t seen() const { return seen_; }

  /// Tavan yüzünden aday düştü mü (çağıran bunu kullanıcıya söylemek zorunda).
  bool truncated() const { return seen_ > limit_; }

 private:
  /* ⚠️⚠️ YIĞIN KARŞILAŞTIRICISI `Better`IN KENDİSİ, TERSİ DEĞİL (ilk yazımda
     ters kondu, nöbetçi test yakaladı). `std::push_heap` verilen ölçüte göre
     EN BÜYÜĞÜ tepeye koyar; ölçüt "a önce gelir" olduğunda en büyük, hiçbir
     şeyden önce gelmeyen, yani ELDE TUTULANLARIN EN KÖTÜSÜdür. Eleme tam
     oradan yapılıyor. Ters karşılaştırıcı tepeye EN İYİYİ koyuyordu ve her
     yeni aday en iyiyi atıyordu; sonuç sessizce yanlış bir "ilk N" listesi. */
  std::size_t limit_;
  Better better_;
  std::vector<T> items_;
  std::size_t seen_ = 0;
};

/// İki SIRALI-TEKİL dizinin ortak eleman sayısı (materyalize etmeden).
std::size_t sharedCount(const std::vector<std::string>& a, const std::vector<std::string>& b) {
  std::size_t count = 0;
  auto ia = a.begin();
  auto ib = b.begin();
  while (ia != a.end() && ib != b.end()) {
    if (*ia < *ib) {
      ++ia;
    } else if (*ib < *ia) {
      ++ib;
    } else {
      ++count;
      ++ia;
      ++ib;
    }
  }
  return count;
}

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

/* ⚠️ SIRALAMA ÇİFT BAŞINA DEĞİL, DOKÜMAN BAŞINA BİR KEZ. Eski `topicJaccard`
   her çift için iki kopya alıp sıralıyordu; n^2 çiftte bu n^2 sıralama
   demekti. Sonuç aynı, maliyet değil. */
std::vector<std::vector<std::string>> normalizeIdLists(
    const std::vector<DocumentFingerprint>& docs,
    std::vector<std::string> DocumentFingerprint::*field) {
  std::vector<std::vector<std::string>> out;
  out.reserve(docs.size());
  for (const DocumentFingerprint& doc : docs) {
    std::vector<std::string> ids = doc.*field;
    std::sort(ids.begin(), ids.end());
    ids.erase(std::unique(ids.begin(), ids.end()), ids.end());
    out.push_back(std::move(ids));
  }
  return out;
}

/// Jaccard benzerliği (SIRALI-TEKİL konu kimlikleri üzerinden).
double topicJaccardSorted(const std::vector<std::string>& a, const std::vector<std::string>& b) {
  if (a.empty() || b.empty()) return 0.0;
  const std::size_t inter = sharedCount(a, b);
  const std::size_t unionSize = a.size() + b.size() - inter;
  if (unionSize == 0) return 0.0;
  return static_cast<double>(inter) / static_cast<double>(unionSize);
}

/// Fırsat adayının SADECE karar için gereken kısmı (paylaşılan konular
/// yalnız hayatta kalanlar için üretiliyor: n^2 dize kopyası yok).
struct LinkCandidate {
  std::size_t from = 0;
  std::size_t to = 0;
  double similarity = 0.0;
  double targetRank = 0.0;
  double priority = 0.0;
};

/// Cannibalization adayının karar kısmı (ortak sorgular sonra üretiliyor).
struct CannibalCandidate {
  std::size_t a = 0;
  std::size_t b = 0;
  double similarity = 0.0;
};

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

      const DisjointSet::UniteResult birlesme = sets.unite(i, j);
      /* ⚠️⚠️ KAYBEDEN KÖKÜN İSTATİSTİĞİ TAŞINIYOR (08-28 düzeltmesi). İki
         kurulu küme birleştiğinde kaybeden kökte biriken en kötü değerler
         yeni köke aktarılmazsa küme olduğundan sıkı görünür. Aynı kümedeki
         çiftte `merged == root` gelir ve bu blok işlemsiz kalır. */
      if (birlesme.merged != birlesme.root) {
        pairMinSimilarity[birlesme.root] =
            std::min(pairMinSimilarity[birlesme.root], pairMinSimilarity[birlesme.merged]);
        pairMaxHamming[birlesme.root] =
            std::max(pairMaxHamming[birlesme.root], pairMaxHamming[birlesme.merged]);
      }
      pairMinSimilarity[birlesme.root] = std::min(pairMinSimilarity[birlesme.root], jaccard);
      pairMaxHamming[birlesme.root] = std::max(pairMaxHamming[birlesme.root], hamming);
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
    const std::vector<double>& pageRank,
    std::size_t maxResults,
    std::size_t* totalFound) {
  const std::size_t n = docs.size();
  if (totalFound) *totalFound = 0;
  if (n < 2 || maxResults == 0) return {};

  const std::vector<std::vector<std::string>> queries =
      normalizeIdLists(docs, &DocumentFingerprint::queryIds);

  /* ⚠️ Tavan SIRALAMADAN ÖNCE uygulanıyor: en yüksek içerik benzerliği olan
     çiftler tutuluyor, çünkü kullanıcı için en pahalı çakışma o. Eşitlik
     kimliklerle kırılıyor (determinizm). */
  const auto dahaIyi = [&docs](const CannibalCandidate& a, const CannibalCandidate& b) {
    if (a.similarity != b.similarity) return a.similarity > b.similarity;
    if (docs[a.a].documentId != docs[b.a].documentId) return docs[a.a].documentId < docs[b.a].documentId;
    return docs[a.b].documentId < docs[b.b].documentId;
  };
  TopN<CannibalCandidate, decltype(dahaIyi)> enIyiler(maxResults, dahaIyi);

  for (std::size_t i = 0; i < n; ++i) {
    for (std::size_t j = i + 1; j < n; ++j) {
      if (sharedCount(queries[i], queries[j]) < kMinSharedQueries) continue;

      // ⚠️ AYNI SORGUYU HEDEFLEMEK TEK BAŞINA CANNIBALIZATION DEĞİL. İki sayfa
      //    aynı sorguda görünüp farklı niyetlere hizmet ediyor olabilir
      //    (ürün sayfası vs rehber yazısı). İçerik benzerliği de aranıyor.
      const double similarity = minhashSimilarity(docs[i].minhash, docs[j].minhash);
      if (similarity < kMinLinkSimilarity) continue;

      enIyiler.offer(CannibalCandidate{i, j, similarity});
    }
  }

  if (totalFound) *totalFound = enIyiler.seen();

  std::vector<CannibalizationCandidate> out;
  for (const CannibalCandidate& aday : enIyiler.take()) {
    CannibalizationCandidate candidate;
    candidate.documentIdA = docs[aday.a].documentId;
    candidate.documentIdB = docs[aday.b].documentId;
    candidate.sharedQueryIds = intersectSorted(queries[aday.a], queries[aday.b]);
    candidate.contentSimilarity = aday.similarity;

    const double rankA = aday.a < pageRank.size() ? pageRank[aday.a] : 0.0;
    const double rankB = aday.b < pageRank.size() ? pageRank[aday.b] : 0.0;
    // Eşitlikte kimlik sırası karar veriyor: determinizm için.
    candidate.strongerDocumentId = (rankA > rankB || (rankA == rankB && candidate.documentIdA < candidate.documentIdB))
                                       ? candidate.documentIdA
                                       : candidate.documentIdB;
    out.push_back(std::move(candidate));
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
    std::size_t maxResults,
    std::size_t* totalFound) {
  const std::size_t n = docs.size();
  if (totalFound) *totalFound = 0;
  if (n < 2 || maxResults == 0) return {};

  // Var olan bağlantıları hızlı sorgu için kümeye al.
  std::vector<std::unordered_set<std::size_t>> linked(n);
  for (std::size_t i = 0; i < n && i < existingLinks.size(); ++i) {
    linked[i].insert(existingLinks[i].begin(), existingLinks[i].end());
  }

  const std::vector<std::vector<std::string>> topics =
      normalizeIdLists(docs, &DocumentFingerprint::topicIds);

  // En yüksek PageRank: hedefin "otorite ihtiyacını" normalize etmek için.
  const double maxRank = pageRank.empty() ? 0.0 : *std::max_element(pageRank.begin(), pageRank.end());

  // Sıralama ölçütü tavanla AYNI olmak zorunda: yığın bu ölçüte göre eliyor.
  const auto dahaIyi = [&docs](const LinkCandidate& a, const LinkCandidate& b) {
    if (a.priority != b.priority) return a.priority > b.priority;
    if (docs[a.from].documentId != docs[b.from].documentId) {
      return docs[a.from].documentId < docs[b.from].documentId;
    }
    return docs[a.to].documentId < docs[b.to].documentId;
  };
  TopN<LinkCandidate, decltype(dahaIyi)> enIyiler(maxResults, dahaIyi);

  for (std::size_t from = 0; from < n; ++from) {
    for (std::size_t to = 0; to < n; ++to) {
      if (from == to) continue;
      if (linked[from].count(to)) continue;  // zaten bağlı: fırsat değil

      const double similarity = topicJaccardSorted(topics[from], topics[to]);
      if (similarity < kMinLinkSimilarity) continue;

      const double targetRank = to < pageRank.size() ? pageRank[to] : 0.0;
      // ⚠️ ÖNCELİK = konu yakınlığı x hedefin otorite EKSİKLİĞİ. Zaten en
      //    güçlü sayfaya bağlantı önermek, otoriteyi ihtiyacı olmayana taşımak
      //    olurdu; formül bilerek zayıf sayfaları öne alıyor.
      const double need = maxRank > 0.0 ? (1.0 - (targetRank / maxRank)) : 1.0;
      enIyiler.offer(LinkCandidate{from, to, similarity, targetRank, similarity * need});
    }
  }

  if (totalFound) *totalFound = enIyiler.seen();

  std::vector<InternalLinkOpportunity> out;
  for (const LinkCandidate& aday : enIyiler.take()) {
    InternalLinkOpportunity opportunity;
    opportunity.fromDocumentId = docs[aday.from].documentId;
    opportunity.toDocumentId = docs[aday.to].documentId;
    opportunity.topicSimilarity = aday.similarity;
    opportunity.targetPageRank = aday.targetRank;
    opportunity.priority = aday.priority;
    // Paylaşılan konular YALNIZ hayatta kalanlar için üretiliyor.
    opportunity.sharedTopicIds = intersectSorted(topics[aday.from], topics[aday.to]);
    out.push_back(std::move(opportunity));
  }
  return out;
}

}  // namespace okami
