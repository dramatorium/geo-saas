// Motor sözleşmesi testleri: girdi doğrulama, çıktı şekli, snapshot farkı.

#include "okami/engine.hpp"
#include "okami/json.hpp"
#include "test_support.hpp"

#include <string>

using namespace okami;

namespace {

std::string snapshotJson(const std::string& pages,
                         const std::string& extra = "",
                         int schemaVersion = kSchemaVersion) {
  return R"({"schemaVersion":)" + std::to_string(schemaVersion)
       + R"(,"tenantId":"t1","siteOrigin":"https://a.example","rootDocumentIds":["a"])"
       + extra + R"(,"pages":)" + pages + "}";
}

const char* kThreePages = R"([
  {"documentId":"a","canonicalUrl":"https://a.example/","normalizedText":"ana sayfa cati yalitimi hizmeti","outgoingInternalLinks":["b","c"],"topicIds":["t1"],"queryIds":["q1"]},
  {"documentId":"b","canonicalUrl":"https://a.example/b","normalizedText":"cati yalitimi detay sayfasi icerik","outgoingInternalLinks":["c"],"topicIds":["t1"],"queryIds":["q1"]},
  {"documentId":"c","canonicalUrl":"https://a.example/c","normalizedText":"iletisim sayfasi adres telefon","outgoingInternalLinks":[],"topicIds":["t2"],"queryIds":["q2"]}
])";

json::ValuePtr parseOutput(const std::string& text) {
  json::ParseError err;
  return json::parse(text, err);
}

void testHappyPath() {
  const auto result = run(snapshotJson(kThreePages));
  CHECK_EQ(result.exitCode, static_cast<int>(kOk));
  CHECK(!result.output.empty());

  const auto out = parseOutput(result.output);
  CHECK(out != nullptr);
  CHECK(out->isObject());

  // Sözleşmenin ZORUNLU alanları.
  for (const char* field : {"schemaVersion", "engineVersion", "graphVersion",
                            "documentFingerprints", "pageRanks", "clickDepths",
                            "orphanDocumentIds", "deadEndDocumentIds",
                            "similarityClusters", "cannibalizationCandidates",
                            "internalLinkOpportunities", "snapshotDiff",
                            "metrics", "timings", "degraded"}) {
    CHECK(out->find(field) != nullptr);
  }

  const json::Value* degraded = out->find("degraded");
  CHECK(degraded && degraded->isBool() && degraded->boolean == false);
}

void testClickDepthNullForUnreachable() {
  const char* pages = R"([
    {"documentId":"a","canonicalUrl":"u","normalizedText":"x","outgoingInternalLinks":[]},
    {"documentId":"z","canonicalUrl":"u","normalizedText":"y","outgoingInternalLinks":[]}
  ])";
  const auto result = run(snapshotJson(pages));
  CHECK_EQ(result.exitCode, static_cast<int>(kOk));

  const auto out = parseOutput(result.output);
  const json::Value* depths = out->find("clickDepths");
  CHECK(depths && depths->isObject());
  // ⚠️ Erişilemez sayfa `null`; -1 olsaydı tüketici onu sayısal işleme sokabilirdi.
  const json::Value* z = depths->find("z");
  CHECK(z && z->isNull());
  const json::Value* a = depths->find("a");
  CHECK(a && a->isNumber());
}

void testMalformedJsonRejected() {
  const auto result = run("{bozuk");
  CHECK_EQ(result.exitCode, static_cast<int>(kMalformedInput));
  CHECK(result.output.empty());
  CHECK(result.logLine.find("malformed_json") != std::string::npos);
}

void testSchemaVersionMismatchRejected() {
  const auto result = run(snapshotJson(kThreePages, "", 99));
  CHECK_EQ(result.exitCode, static_cast<int>(kMalformedInput));
  CHECK(result.logLine.find("schema_version_unsupported") != std::string::npos);
}

void testMissingTenantRejected() {
  const auto result = run(R"({"schemaVersion":1,"pages":[]})");
  CHECK_EQ(result.exitCode, static_cast<int>(kMalformedInput));
  CHECK(result.logLine.find("tenant_id_missing") != std::string::npos);
}

void testMissingPagesRejected() {
  const auto result = run(R"({"schemaVersion":1,"tenantId":"t1"})");
  CHECK_EQ(result.exitCode, static_cast<int>(kMalformedInput));
  CHECK(result.logLine.find("pages_missing") != std::string::npos);
}

void testDuplicateDocumentIdRejected() {
  // ⚠️ Sessizce kabul edilseydi grafik indeksleri çakışır ve PageRank kütlesi
  //    yanlış dağılırdı.
  const char* pages = R"([
    {"documentId":"a","normalizedText":"x","outgoingInternalLinks":[]},
    {"documentId":"a","normalizedText":"y","outgoingInternalLinks":[]}
  ])";
  const auto result = run(snapshotJson(pages));
  CHECK_EQ(result.exitCode, static_cast<int>(kMalformedInput));
  CHECK(result.logLine.find("duplicate_document_id") != std::string::npos);
}

void testMissingDocumentIdRejected() {
  const char* pages = R"([{"normalizedText":"x"}])";
  const auto result = run(snapshotJson(pages));
  CHECK_EQ(result.exitCode, static_cast<int>(kMalformedInput));
  CHECK(result.logLine.find("document_id_missing") != std::string::npos);
}

void testEmptyPagesAllowed() {
  // Boş site geçerli bir girdi: henüz hiç sayfa keşfedilmemiş olabilir.
  const auto result = run(snapshotJson("[]"));
  CHECK_EQ(result.exitCode, static_cast<int>(kOk));
  const auto out = parseOutput(result.output);
  const json::Value* metrics = out->find("metrics");
  CHECK(metrics != nullptr);
  CHECK_NEAR(metrics->find("pageCount")->number, 0.0, 1e-9);
}

void testSnapshotDiffNotComparableWithoutPrevious() {
  // ⚠️ Boş bir fark nesnesi "hiçbir şey değişmedi" diye okunurdu; doğru cevap
  //    "karşılaştıracak bir şey yok".
  const auto result = run(snapshotJson(kThreePages));
  const auto out = parseOutput(result.output);
  const json::Value* diff = out->find("snapshotDiff");
  CHECK(diff && diff->isObject());
  const json::Value* comparable = diff->find("comparable");
  CHECK(comparable && comparable->isBool() && comparable->boolean == false);
  CHECK_EQ(diff->find("reason")->string, std::string("no_previous_snapshot"));
}

void testSnapshotDiffDetectsChanges() {
  // İlk koşudan parmak izlerini al.
  const auto first = run(snapshotJson(kThreePages));
  const auto firstOut = parseOutput(first.output);
  const json::Value* fps = firstOut->find("documentFingerprints");
  CHECK(fps != nullptr);

  const std::string aHash = fps->find("a")->string;
  const std::string bHash = fps->find("b")->string;

  // b'nin metni DEĞİŞTİ, c SİLİNDİ, d EKLENDİ.
  const std::string pages = R"([
    {"documentId":"a","normalizedText":"ana sayfa cati yalitimi hizmeti","outgoingInternalLinks":["b"]},
    {"documentId":"b","normalizedText":"tamamen farkli bir icerik yazildi buraya","outgoingInternalLinks":[]},
    {"documentId":"d","normalizedText":"yeni sayfa","outgoingInternalLinks":[]}
  ])";
  const std::string extra = R"(,"previousSnapshotId":"snap-1","previousFingerprints":{"a":")"
                          + aHash + R"(","b":")" + bHash + R"(","c":"0000000000000000"})";

  const auto second = run(snapshotJson(pages, extra));
  CHECK_EQ(second.exitCode, static_cast<int>(kOk));

  const auto out = parseOutput(second.output);
  const json::Value* diff = out->find("snapshotDiff");
  CHECK(diff->find("comparable")->boolean == true);

  const json::Value* added = diff->find("addedDocumentIds");
  CHECK_EQ(added->array.size(), std::size_t{1});
  CHECK_EQ(added->array[0]->string, std::string("d"));

  const json::Value* removed = diff->find("removedDocumentIds");
  CHECK_EQ(removed->array.size(), std::size_t{1});
  CHECK_EQ(removed->array[0]->string, std::string("c"));

  const json::Value* changed = diff->find("changedDocumentIds");
  CHECK_EQ(changed->array.size(), std::size_t{1});
  CHECK_EQ(changed->array[0]->string, std::string("b"));
}

void testTurkishContentSurvives() {
  const char* pages = R"([
    {"documentId":"a","normalizedText":"çatı yalıtımı İstanbul şişli ğüö","outgoingInternalLinks":[]}
  ])";
  const auto result = run(snapshotJson(pages));
  CHECK_EQ(result.exitCode, static_cast<int>(kOk));
  const auto out = parseOutput(result.output);
  CHECK(out->find("documentFingerprints")->find("a") != nullptr);
}

void testLogNeverContainsPageText() {
  // ⚠️ Snapshot müşteri sayfa metni taşıyor; loga dökmek veri sızıntısı olurdu.
  const char* pages = R"([
    {"documentId":"a","normalizedText":"COKGIZLI-MUSTERI-METNI","outgoingInternalLinks":[]}
  ])";
  const auto result = run(snapshotJson(pages));
  CHECK(result.logLine.find("COKGIZLI") == std::string::npos);

  const auto bad = run("{\"schemaVersion\":1,\"tenantId\":\"t\",\"pages\":[{\"documentId\":\"a\",\"normalizedText\":\"COKGIZLI\"");
  CHECK(bad.logLine.find("COKGIZLI") == std::string::npos);
}

void testTooManyPagesRejected() {
  std::string pages = "[";
  for (std::size_t i = 0; i <= kMaxPages; ++i) {
    if (i) pages += ",";
    pages += R"({"documentId":"d)" + std::to_string(i) + R"(","normalizedText":"x"})";
  }
  pages += "]";
  const auto result = run(snapshotJson(pages));
  CHECK_EQ(result.exitCode, static_cast<int>(kMalformedInput));
  CHECK(result.logLine.find("too_many_pages") != std::string::npos);
}

}  // namespace

int main() {
  testHappyPath();
  testClickDepthNullForUnreachable();
  testMalformedJsonRejected();
  testSchemaVersionMismatchRejected();
  testMissingTenantRejected();
  testMissingPagesRejected();
  testDuplicateDocumentIdRejected();
  testMissingDocumentIdRejected();
  testEmptyPagesAllowed();
  testSnapshotDiffNotComparableWithoutPrevious();
  testSnapshotDiffDetectsChanges();
  testTurkishContentSurvives();
  testLogNeverContainsPageText();
  testTooManyPagesRejected();
  return okami::test::finish("test_engine");
}
