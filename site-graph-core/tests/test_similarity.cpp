// Benzerlik testleri: kopya kümeleri, cannibalization, iç bağlantı fırsatları.

#include "okami/similarity.hpp"
#include "okami/fingerprint.hpp"
#include "test_support.hpp"

#include <sys/resource.h>

#include <algorithm>
#include <cstdint>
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

// ───────────────────── nöbetçi: birleşen kümenin istatistiği ─────────────────

/// 64 yuvalık MinHash imzası; verilen aralıklar "farklı" hâle getiriliyor.
/// Benzerlik = eşit yuva oranı olduğu için çift bazlı değerleri BİREBİR
/// kurabiliyoruz (gerçek metinle bu kadar hassas ayar mümkün değil).
std::vector<std::uint64_t> imza(std::vector<std::pair<std::size_t, std::size_t>> farkliAraliklar) {
  std::vector<std::uint64_t> v(kMinHashSignatures, 1000);
  for (const auto& [from, to] : farkliAraliklar) {
    for (std::size_t s = from; s < to; ++s) v[s] = 2000 + s;
  }
  return v;
}

DocumentFingerprint makeSignedDoc(const std::string& id, std::uint64_t simhashValue,
                                  std::vector<std::pair<std::size_t, std::size_t>> farkli) {
  DocumentFingerprint doc;
  doc.documentId = id;
  doc.simhash = simhashValue;
  doc.minhash = imza(std::move(farkli));
  doc.textLength = 512;  // boş değil (boş içerik asla kopya sayılmaz)
  return doc;
}

void testMergedClusterKeepsWorstStats() {
  /* ⚠️⚠️ NÖBETÇİ (08-28). İKİ KURULU KÜME BİRLEŞİNCE kaybeden kökün
     istatistiği düşüyordu ve küme kullanıcıya olduğundan DAHA SIKI görünüyordu.
     Kurgu (indeks sırası birleşme sırasını belirliyor):
       (0,1) benzerlik 0.90625 -> A kümesi kuruluyor (kök 0)
       (0,4) benzerlik 0.90625 -> A büyüyor
       (2,3) benzerlik 0.875, Hamming 2 -> B kümesi kuruluyor (kök 2)
       (3,4) benzerlik 0.90625 -> A ile B BİRLEŞİYOR, kaybeden kök 2
     Doğru sonuç: minSimilarity 0.875 ve maxHamming 2 (ikisi de B'den geliyor).
     Düzeltme geri alınırsa: 0.90625 ve 0. */
  const std::uint64_t s = 0xF0F0F0F0F0F0F0F0ull;
  const std::vector<DocumentFingerprint> docs{
      makeSignedDoc("a", s, {}),                              // taban
      makeSignedDoc("b", s, {{0, 6}}),                        // a'dan 6 yuva farklı
      makeSignedDoc("c", s ^ 0x3ull, {{6, 12}, {12, 18}, {18, 26}}),
      makeSignedDoc("d", s, {{6, 12}, {12, 18}}),
      makeSignedDoc("e", s, {{6, 12}}),
  };

  const auto clusters = findDuplicateClusters(docs);
  CHECK_EQ(clusters.size(), std::size_t{1});
  CHECK_EQ(clusters[0].documentIds.size(), std::size_t{5});
  CHECK_NEAR(clusters[0].minSimilarity, 0.875, 1e-9);
  CHECK_EQ(clusters[0].maxHamming, 2);
}

// ───────────────────── nöbetçi: tavansız birikim ─────────────────────────────

std::vector<DocumentFingerprint> topicDocs(std::size_t n) {
  std::vector<DocumentFingerprint> docs;
  docs.reserve(n);
  for (std::size_t i = 0; i < n; ++i) {
    char buf[32];
    std::snprintf(buf, sizeof(buf), "d%06zu", i);
    docs.push_back(makeDoc(buf, kText + std::to_string(i), {"t1"}, {"q1"}));
  }
  return docs;
}

void testLinkOpportunityCapKeepsTheBestOnes() {
  /* Tavan SIRALAMADAN ÖNCE uygulanıyor; sonuç yine de tam listenin ilk k'sı
     ile AYNI olmak zorunda. Yığın yanlış ucu atarsa (en iyiyi eleyip en kötüyü
     tutarsa) bu karşılaştırma düşer. */
  const auto docs = topicDocs(12);
  std::vector<std::vector<std::size_t>> links(docs.size());
  std::vector<double> ranks;
  for (std::size_t i = 0; i < docs.size(); ++i) ranks.push_back(0.01 * static_cast<double>(i + 1));

  std::size_t tamToplam = 0;
  const auto tam = findLinkOpportunities(docs, links, ranks, 10'000, &tamToplam);
  std::size_t kirpikToplam = 0;
  const auto kirpik = findLinkOpportunities(docs, links, ranks, 7, &kirpikToplam);

  CHECK_EQ(kirpik.size(), std::size_t{7});
  CHECK_EQ(tamToplam, kirpikToplam);              // aday sayısı tavandan bağımsız
  CHECK_EQ(tamToplam, tam.size());                // tavan yokken kesme de yok
  for (std::size_t i = 0; i < kirpik.size(); ++i) {
    CHECK_EQ(kirpik[i].fromDocumentId, tam[i].fromDocumentId);
    CHECK_EQ(kirpik[i].toDocumentId, tam[i].toDocumentId);
    CHECK_NEAR(kirpik[i].priority, tam[i].priority, 1e-12);
    CHECK_EQ(kirpik[i].sharedTopicIds.size(), tam[i].sharedTopicIds.size());
  }
}

void testCannibalizationCapKeepsTheBestOnes() {
  const auto docs = topicDocs(10);
  const std::vector<double> ranks(docs.size(), 0.1);

  std::size_t tamToplam = 0;
  auto tam = findCannibalization(docs, ranks, 10'000, &tamToplam);
  std::size_t kirpikToplam = 0;
  const auto kirpik = findCannibalization(docs, ranks, 6, &kirpikToplam);

  CHECK_EQ(kirpik.size(), std::size_t{6});
  CHECK_EQ(tamToplam, kirpikToplam);
  CHECK(tamToplam > kirpik.size());  // gerçekten kesildi

  // Beklenen: tam listeyi "en yüksek benzerlik" sırasına dizip ilk 6'yı almak,
  // sonra çıktı sırasına (kimlik) geri dönmek.
  std::sort(tam.begin(), tam.end(), [](const CannibalizationCandidate& a, const CannibalizationCandidate& b) {
    if (a.contentSimilarity != b.contentSimilarity) return a.contentSimilarity > b.contentSimilarity;
    if (a.documentIdA != b.documentIdA) return a.documentIdA < b.documentIdA;
    return a.documentIdB < b.documentIdB;
  });
  tam.resize(6);
  std::sort(tam.begin(), tam.end(), [](const CannibalizationCandidate& a, const CannibalizationCandidate& b) {
    if (a.documentIdA != b.documentIdA) return a.documentIdA < b.documentIdA;
    return a.documentIdB < b.documentIdB;
  });
  for (std::size_t i = 0; i < kirpik.size(); ++i) {
    CHECK_EQ(kirpik[i].documentIdA, tam[i].documentIdA);
    CHECK_EQ(kirpik[i].documentIdB, tam[i].documentIdB);
  }
}

/// Sürecin tepe bellek kullanımı (bayt).
std::size_t tepeBellekBayt() {
  rusage usage{};
  if (getrusage(RUSAGE_SELF, &usage) != 0) return 0;
#ifdef __APPLE__
  return static_cast<std::size_t>(usage.ru_maxrss);  // macOS: bayt
#else
  return static_cast<std::size_t>(usage.ru_maxrss) * 1024u;  // Linux: kilobayt
#endif
}

void testPairSearchesAreMemoryBounded() {
  /* ⚠️⚠️ NÖBETÇİ (08-28 bellek düzeltmesi). İki arama da ara sonucu TAVANSIZ
     biriktiriyordu; kırpma ancak sıralamadan SONRA yapılıyordu. Ölçüldü
     (motor ikilisi, /usr/bin/time -l, tek konu etiketi): N=1000 -> 234 MB,
     N=2000 -> 924 MB, N=3000 -> 2.269 MB. Düzeltmeden sonra aynı girdiler
     7 / 11 / 15 MB. Kutu 2 çekirdek / 8 GB, yani eski eğri tek kiracıyla OOM
     üretebiliyordu.
     ⚠️ Eşik ÖLÇÜLEREK seçildi, tahminle değil: düzeltilmiş hâlde bu testin
        tüm süreci 3,4 MB'ta kalıyor; "hepsini biriktir, sonunda kırp"
        mutasyonu aynı girdide 257 MB'a çıkıyor. 48 MB ikisinin arasında
        geniş bir bant bırakıyor (ASan altında tahsisler şişiyor).
     ⚠️ Ölçüm mutlak değil FARK üzerinden: `ru_maxrss` süreç TEPESİ, yani
        doküman verisi ayrıldıktan SONRA okunuyor. */
  const std::size_t n = 1500;
  const auto docs = topicDocs(n);
  const std::vector<std::vector<std::size_t>> links(n);
  const std::vector<double> ranks(n, 0.1);

  const std::size_t once = tepeBellekBayt();
  std::size_t toplam = 0;
  const auto opportunities = findLinkOpportunities(docs, links, ranks, 500, &toplam);
  const auto candidates = findCannibalization(docs, ranks, 500, nullptr);
  const std::size_t sonra = tepeBellekBayt();

  CHECK_EQ(opportunities.size(), std::size_t{500});
  CHECK_EQ(candidates.size(), std::size_t{500});
  CHECK_EQ(toplam, n * (n - 1));  // her yön ayrı aday (from != to)

  if (once == 0 || sonra == 0) return;  // getrusage yoksa sessizce geç
  const std::size_t artis = sonra > once ? sonra - once : 0;
  std::fprintf(stderr, "  [bellek] N=%zu icin tepe artis: %zu KB\n", n, artis / 1024);
  CHECK(artis < 48u * 1024u * 1024u);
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
  testMergedClusterKeepsWorstStats();
  testLinkOpportunityCapKeepsTheBestOnes();
  testCannibalizationCapKeepsTheBestOnes();
  testPairSearchesAreMemoryBounded();
  return okami::test::finish("test_similarity");
}
