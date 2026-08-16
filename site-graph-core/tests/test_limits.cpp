// Sınır ve kötü girdi testleri.
//
// ⚠️ Bu motor Node'un normalize ettiği veriyi alıyor AMA tek başına da güvenli
//    olmalı: çağıran katman bir gün bozulursa motor çökmemeli, sessizce yanlış
//    hesaplamamalı ve belleği tüketmemeli.

#include "okami/engine.hpp"
#include "okami/json.hpp"
#include "test_support.hpp"

#include <string>

using namespace okami;

namespace {

std::string wrap(const std::string& pages) {
  return R"({"schemaVersion":1,"tenantId":"t1","rootDocumentIds":["a"],"pages":)" + pages + "}";
}

void testHugeInputRejected() {
  // Sınırı aşan girdi HESAPLANMADAN reddedilmeli.
  std::string huge(kMaxInputBytes + 1024, 'x');
  const auto result = run(huge);
  CHECK_EQ(result.exitCode, static_cast<int>(kInputTooLarge));
  CHECK(result.output.empty());
}

void testVeryLongTextHandled() {
  // 2 MB'lık tek sayfa metni: çökmemeli, sonuç üretmeli.
  const std::string longText(2u * 1024u * 1024u, 'a');
  const auto result = run(wrap(R"([{"documentId":"a","normalizedText":")" + longText + R"("}])"));
  CHECK_EQ(result.exitCode, static_cast<int>(kOk));
}

void testManyLinksHandled() {
  // Sayfa başına çok sayıda bağlantı: sınır uygulanmalı ama çökmemeli.
  std::string links = "[";
  for (int i = 0; i < 20000; ++i) {
    if (i) links += ",";
    links += "\"d" + std::to_string(i) + "\"";
  }
  links += "]";
  const auto result = run(wrap(R"([{"documentId":"a","normalizedText":"x","outgoingInternalLinks":)" + links + "}]"));
  CHECK_EQ(result.exitCode, static_cast<int>(kOk));
}

void testEmptyStringInput() {
  const auto result = run("");
  CHECK_EQ(result.exitCode, static_cast<int>(kMalformedInput));
}

void testNonObjectRoot() {
  CHECK_EQ(run("[]").exitCode, static_cast<int>(kMalformedInput));
  CHECK_EQ(run("42").exitCode, static_cast<int>(kMalformedInput));
  CHECK_EQ(run("\"metin\"").exitCode, static_cast<int>(kMalformedInput));
  CHECK_EQ(run("null").exitCode, static_cast<int>(kMalformedInput));
}

void testWrongTypesRejected() {
  // pages bir dizi değil.
  CHECK_EQ(run(R"({"schemaVersion":1,"tenantId":"t","pages":{}})").exitCode,
           static_cast<int>(kMalformedInput));
  // pages içindeki eleman nesne değil.
  CHECK_EQ(run(R"({"schemaVersion":1,"tenantId":"t","pages":["metin"]})").exitCode,
           static_cast<int>(kMalformedInput));
}

void testNonStringLinksIgnored() {
  // Bağlantı dizisinde sayı/nesne varsa ATLANMALI, çökmemeli.
  const auto result = run(wrap(R"([
    {"documentId":"a","normalizedText":"x","outgoingInternalLinks":[1,{"a":1},null,"b"]},
    {"documentId":"b","normalizedText":"y","outgoingInternalLinks":[]}
  ])"));
  CHECK_EQ(result.exitCode, static_cast<int>(kOk));

  json::ParseError err;
  const auto out = json::parse(result.output, err);
  CHECK_NEAR(out->find("metrics")->find("edgeCount")->number, 1.0, 1e-9);
}

void testEmptyTextPagesDoNotCrash() {
  const auto result = run(wrap(R"([
    {"documentId":"a","normalizedText":"","outgoingInternalLinks":[]},
    {"documentId":"b","normalizedText":"","outgoingInternalLinks":[]}
  ])"));
  CHECK_EQ(result.exitCode, static_cast<int>(kOk));

  json::ParseError err;
  const auto out = json::parse(result.output, err);
  // Boş sayfalar birbirinin kopyası SAYILMAMALI.
  CHECK_NEAR(out->find("metrics")->find("duplicateClusterCount")->number, 0.0, 1e-9);
}

void testDeeplyNestedJsonRejected() {
  std::string deep = R"({"schemaVersion":1,"tenantId":"t","pages":)";
  for (int i = 0; i < 200; ++i) deep += "[";
  for (int i = 0; i < 200; ++i) deep += "]";
  deep += "}";
  CHECK_EQ(run(deep).exitCode, static_cast<int>(kMalformedInput));
}

void testUnknownFieldsIgnored() {
  // İleri uyumluluk: tanımadığımız alan girdiyi düşürmemeli.
  const auto result = run(R"({"schemaVersion":1,"tenantId":"t","gelecekAlan":{"x":1},
    "pages":[{"documentId":"a","normalizedText":"x","yeniAlan":123}]})");
  CHECK_EQ(result.exitCode, static_cast<int>(kOk));
}

void testSelfReferentialLinksHandled() {
  const auto result = run(wrap(R"([{"documentId":"a","normalizedText":"x","outgoingInternalLinks":["a","a"]}])"));
  CHECK_EQ(result.exitCode, static_cast<int>(kOk));
  json::ParseError err;
  const auto out = json::parse(result.output, err);
  CHECK_NEAR(out->find("metrics")->find("edgeCount")->number, 0.0, 1e-9);
}

void testInvalidUtf8DoesNotCrash() {
  // Geçersiz UTF-8 baytları: ayrıştırıcı bunları ham bayt olarak taşır,
  // hesaplama çökmemeli.
  std::string pages = R"([{"documentId":"a","normalizedText":")";
  pages.push_back(static_cast<char>(0xC3));  // yarım kalmış çok baytlı dizi
  pages += R"("}])";
  const auto result = run(wrap(pages));
  CHECK(result.exitCode == static_cast<int>(kOk)
        || result.exitCode == static_cast<int>(kMalformedInput));
}

}  // namespace

int main() {
  testHugeInputRejected();
  testVeryLongTextHandled();
  testManyLinksHandled();
  testEmptyStringInput();
  testNonObjectRoot();
  testWrongTypesRejected();
  testNonStringLinksIgnored();
  testEmptyTextPagesDoNotCrash();
  testDeeplyNestedJsonRejected();
  testUnknownFieldsIgnored();
  testSelfReferentialLinksHandled();
  testInvalidUtf8DoesNotCrash();
  return okami::test::finish("test_limits");
}
