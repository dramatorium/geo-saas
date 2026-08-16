// DETERMİNİZM — bu motorun tek sözü.
//
// ⚠️⚠️ EN KRİTİK TEST: GİRDİ SIRASI ÇIKTIYI DEĞİŞTİRMEZ. Kayan nokta toplaması
//    birleşmeli olmadığı için (a+b)+c ile a+(b+c) farklı sonuç verebilir;
//    düğümler kanonik sıraya (documentId) sokulmasaydı aynı site iki farklı
//    keşif sırasında iki farklı PageRank alırdı ve "skorun değişti" diye
//    raporlanırdı — hiçbir şey değişmemişken.

#include "okami/engine.hpp"
#include "okami/json.hpp"
#include "test_support.hpp"

#include <algorithm>
#include <string>
#include <vector>

using namespace okami;

namespace {

/// `timings` alanı hariç çıktıyı karşılaştırır (süre her koşuda farklı).
std::string withoutTimings(const std::string& output) {
  json::ParseError err;
  auto parsed = json::parse(output, err);
  if (!parsed) return output;

  auto clean = json::Value::makeObject();
  for (auto& entry : parsed->object) {
    if (entry.first == "timings") continue;
    clean->set(entry.first, std::move(entry.second));
  }
  return json::serialize(*clean);
}

std::string pageJson(const std::string& id, const std::string& text,
                     const std::vector<std::string>& links,
                     const std::string& topic, const std::string& query) {
  std::string linksJson = "[";
  for (std::size_t i = 0; i < links.size(); ++i) {
    if (i) linksJson += ",";
    linksJson += "\"" + links[i] + "\"";
  }
  linksJson += "]";
  return R"({"documentId":")" + id + R"(","canonicalUrl":"https://a.example/)" + id
       + R"(","normalizedText":")" + text + R"(","outgoingInternalLinks":)" + linksJson
       + R"(,"topicIds":[")" + topic + R"("],"queryIds":[")" + query + R"("]})";
}

std::string buildSnapshot(const std::vector<std::string>& pages) {
  std::string body = "[";
  for (std::size_t i = 0; i < pages.size(); ++i) {
    if (i) body += ",";
    body += pages[i];
  }
  body += "]";
  return R"({"schemaVersion":1,"tenantId":"t1","siteOrigin":"https://a.example",)"
         R"("rootDocumentIds":["a"],"pages":)" + body + "}";
}

void testSameInputSameOutput() {
  const std::vector<std::string> pages{
      pageJson("a", "ana sayfa cati yalitimi", {"b", "c"}, "t1", "q1"),
      pageJson("b", "detay sayfasi yalitim bilgi", {"c"}, "t1", "q1"),
      pageJson("c", "iletisim adres telefon", {}, "t2", "q2"),
  };
  const std::string snapshot = buildSnapshot(pages);

  const auto first = run(snapshot);
  const auto second = run(snapshot);
  CHECK_EQ(first.exitCode, static_cast<int>(kOk));
  CHECK_EQ(withoutTimings(first.output), withoutTimings(second.output));
}

void testInputOrderDoesNotMatter() {
  const std::string a = pageJson("a", "ana sayfa cati yalitimi", {"b", "c"}, "t1", "q1");
  const std::string b = pageJson("b", "detay sayfasi yalitim bilgi", {"c"}, "t1", "q1");
  const std::string c = pageJson("c", "iletisim adres telefon", {}, "t2", "q2");

  const auto forward = run(buildSnapshot({a, b, c}));
  const auto reversed = run(buildSnapshot({c, b, a}));
  const auto shuffled = run(buildSnapshot({b, c, a}));

  CHECK_EQ(forward.exitCode, static_cast<int>(kOk));
  CHECK_EQ(withoutTimings(forward.output), withoutTimings(reversed.output));
  CHECK_EQ(withoutTimings(forward.output), withoutTimings(shuffled.output));
}

void testLinkOrderDoesNotMatter() {
  const auto one = run(buildSnapshot({
      pageJson("a", "ana sayfa cati yalitimi", {"b", "c", "d"}, "t1", "q1"),
      pageJson("b", "ikinci sayfa metni", {}, "t1", "q1"),
      pageJson("c", "ucuncu sayfa metni", {}, "t1", "q1"),
      pageJson("d", "dorduncu sayfa metni", {}, "t1", "q1"),
  }));
  const auto two = run(buildSnapshot({
      pageJson("a", "ana sayfa cati yalitimi", {"d", "c", "b"}, "t1", "q1"),
      pageJson("b", "ikinci sayfa metni", {}, "t1", "q1"),
      pageJson("c", "ucuncu sayfa metni", {}, "t1", "q1"),
      pageJson("d", "dorduncu sayfa metni", {}, "t1", "q1"),
  }));
  CHECK_EQ(withoutTimings(one.output), withoutTimings(two.output));
}

void testDuplicateLinksDoNotChangeResult() {
  const auto plain = run(buildSnapshot({
      pageJson("a", "ana sayfa", {"b"}, "t1", "q1"),
      pageJson("b", "ikinci sayfa", {}, "t1", "q1"),
  }));
  const auto duplicated = run(buildSnapshot({
      pageJson("a", "ana sayfa", {"b", "b", "b"}, "t1", "q1"),
      pageJson("b", "ikinci sayfa", {}, "t1", "q1"),
  }));
  CHECK_EQ(withoutTimings(plain.output), withoutTimings(duplicated.output));
}

void testLargerGraphDeterminism() {
  // 200 sayfa, düzenli bağlantılar; sırayı tersine çevirip aynı çıktıyı bekliyoruz.
  std::vector<std::string> pages;
  pages.reserve(200);
  for (int i = 0; i < 200; ++i) {
    std::string id = std::to_string(i);
    id = std::string(4 - std::min<std::size_t>(4, id.size()), '0') + id;
    const std::string next = (i + 1 < 200)
        ? "d" + [&]{ std::string s = std::to_string(i + 1); return std::string(4 - std::min<std::size_t>(4, s.size()), '0') + s; }()
        : std::string{};
    std::vector<std::string> links;
    if (!next.empty()) links.push_back(next);
    pages.push_back(pageJson("d" + id, "sayfa icerigi numara " + id, links,
                             "t" + std::to_string(i % 5), "q" + std::to_string(i % 7)));
  }

  const auto forward = run(buildSnapshot(pages));
  std::reverse(pages.begin(), pages.end());
  const auto reversed = run(buildSnapshot(pages));

  CHECK_EQ(forward.exitCode, static_cast<int>(kOk));
  CHECK_EQ(withoutTimings(forward.output), withoutTimings(reversed.output));
}

void testFingerprintsStableAcrossRuns() {
  const std::string snapshot = buildSnapshot({
      pageJson("a", "cati yalitimi ile isi kaybini azaltin istanbul", {}, "t1", "q1"),
  });
  json::ParseError err;
  const auto first = json::parse(run(snapshot).output, err);
  const auto second = json::parse(run(snapshot).output, err);
  CHECK_EQ(first->find("documentFingerprints")->find("a")->string,
           second->find("documentFingerprints")->find("a")->string);
}

}  // namespace

int main() {
  testSameInputSameOutput();
  testInputOrderDoesNotMatter();
  testLinkOrderDoesNotMatter();
  testDuplicateLinksDoNotChangeResult();
  testLargerGraphDeterminism();
  testFingerprintsStableAcrossRuns();
  return okami::test::finish("test_determinism");
}
